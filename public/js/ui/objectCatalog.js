// Catálogo de objetos prontos (pacote de assets, árvores, arquitetura...): busca, categorias,
// clique para colocar com a ferramenta de objeto ou arraste direto para a cena.
// Objetos com luz/partículas próprias (tocha, fogueira, poste...) criam entidades "companheiras"
// (light/emitter com companionOf) que acompanham o objeto ao mover/girar/ocultar/excluir.
import { h, clear } from './dom.js';
import { listPrimitives, primitiveCategories, getPrimitive } from '../engine/primitives.js';
import { createEntity } from '../shared/entities.js';
import { uid, deepClone } from '../core/util.js';

/** Posição de mundo de um deslocamento local [x,y,z] girado pelo Y do objeto. */
export function companionPosition(pos, rotY, o = [0, 0, 0], scale = [1, 1, 1]) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const x = o[0] * scale[0], y = o[1] * scale[1], z = o[2] * scale[2];
  return [+(pos[0] + x * c + z * s).toFixed(3), +(pos[1] + y).toFixed(3), +(pos[2] - x * s + z * c).toFixed(3)];
}

/** Entidades para colocar uma primitiva registrada (objeto + luz/emissor companheiros). */
export function primitiveEntities(id, pos, { rotY = 0, data = {}, noCompanions = false } = {}) {
  const def = getPrimitive(id);
  if (!def) throw new Error('Objeto desconhecido: ' + id);
  const prop = createEntity('prop', {
    name: def.label, primitive: id, params: deepClone(def.defaults || {}),
    collider: def.collider || 'box', position: pos, rotation: [0, rotY, 0],
    ...(def.surface ? { surface: def.surface } : {}),
    ...(def.interact ? { interact: deepClone(def.interact) } : {}),
    ...(def.inventory ? { inventory: deepClone(def.inventory) } : {}), // V8 (2.4a): ex.: sacola de lixo nasce com 6 espaços
    ...data,
  });
  prop.id = uid('e');
  const out = [prop];
  if (noCompanions) return out;
  if (def.light) {
    const L = def.light;
    out.push(createEntity('light', {
      name: `${def.label} (luz)`, type: 'point', position: companionPosition(pos, rotY, L.offset),
      useKelvin: !!L.kelvin, kelvin: L.kelvin || 2700, color: L.color || '#ffb46b',
      intensity: L.intensity ?? 5, distance: L.distance ?? 8, animation: L.animation || 'none',
      castShadow: !!L.castShadow, companionOf: prop.id, companionOffset: L.offset || [0, 0, 0],
    }));
  }
  if (def.emitter) {
    const E = def.emitter;
    out.push(createEntity('emitter', {
      name: `${def.label} (efeito)`, effect: E.effect || 'fire', position: companionPosition(pos, rotY, E.offset),
      size: E.size || [0.6, 0.6, 0.6], intensity: E.intensity ?? 0.6, color: E.color || '#ff8a3d',
      companionOf: prop.id, companionOffset: E.offset || [0, 0, 0],
    }));
  }
  return out;
}

/** Mantém luz/efeito companheiros junto do objeto (só o cliente "anfitrião" do mestre aplica). */
export function bindCompanions(app) {
  const st = app.store;
  const companions = (sceneId, id) => Object.values(st.state.scenes[sceneId]?.entities || {}).filter(x => x.companionOf === id);
  st.on('entity.updated', (sceneId, e, changes) => {
    if (!st.isAutomationHost || e.kind !== 'prop' || !changes) return;
    const keys = Object.keys(changes);
    const moved = keys.some(k => /^(position|rotation|scale)/.test(k));
    const hid = keys.includes('hidden');
    if (!moved && !hid) return;
    const list = companions(sceneId, e.id);
    if (!list.length) return;
    st.updateEntities(list.map(c => ({
      id: c.id,
      changes: {
        ...(moved ? { position: companionPosition(e.position, e.rotation?.[1] || 0, c.companionOffset, e.scale) } : {}),
        ...(hid ? { hidden: !!e.hidden } : {}),
      },
    })), sceneId).catch(() => { });
  });
  st.on('entity.deleted', (sceneId, ids) => {
    if (!st.isAutomationHost) return;
    const gone = new Set(ids);
    const list = Object.values(st.state.scenes[sceneId]?.entities || {}).filter(x => x.companionOf && gone.has(x.companionOf));
    if (list.length) st.deleteEntities(list.map(x => x.id), sceneId).catch(() => { });
  });
}

/** Painel do catálogo (dentro da Biblioteca). */
export function renderObjectCatalog(app, el) {
  let cat = '';
  const search = h('input.search', { type: 'search', placeholder: 'Buscar objeto (sofá, tocha, carro, árvore…)', oninput: () => draw() });
  const chips = h('div.chip-row');
  const grid = h('div.catalog-grid');
  const drawChips = () => {
    clear(chips);
    for (const c of ['', ...primitiveCategories()]) {
      chips.append(h('button.chip' + (c === cat ? '.active' : ''), { onclick: () => { cat = c; drawChips(); draw(); } }, c || 'Todos'));
    }
  };
  const draw = () => {
    clear(grid);
    const q = search.value.trim().toLowerCase();
    const list = listPrimitives().filter(d => (!cat || d.category === cat) && (!q || `${d.label} ${d.id} ${d.category}`.toLowerCase().includes(q)));
    for (const d of list.slice(0, 400)) {
      const b = h('div.catalog-item', { draggable: true, title: `${d.label} — clique e depois clique no mapa (ou arraste)`, onclick: () => { app.interaction.options.primitive = d.id; app.interaction.setTool('prop'); app._renderToolOptions?.(); app.toast(`📦 ${d.label}: clique no mapa para colocar (Esc cancela).`, 'info'); } },
        h('span.ci-icon', d.icon || '📦'), h('small', d.label), d.light || d.emitter ? h('span.ci-badge', { title: 'Vem com luz/efeito' }, d.emitter ? '🔥' : '💡') : null);
      b.addEventListener('dragstart', ev => ev.dataTransfer.setData('application/x-vtt-prim', d.id));
      grid.append(b);
    }
    if (!list.length) grid.append(h('div.empty', 'Nada encontrado.'));
  };
  el.append(search, chips, grid);
  drawChips();
  draw();
}
