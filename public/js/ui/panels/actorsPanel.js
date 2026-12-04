// Diretório de fichas (atores): criar, abrir, permissões, arrastar para a cena.
import { h, clear, contextMenu, modal, confirm } from '../dom.js';
import { createActorData } from '../sheet.js';
import { deepClone, deepMerge } from '../../core/util.js';

export function renderActorsPanel(app, el) {
  const st = app.store;
  const search = h('input.search', { type: 'search', placeholder: 'Buscar ficha…', oninput: () => draw() });
  const list = h('div.actor-list');
  el.append(
    h('div.panel-toolbar',
      !st.isSpectator ? h('button.primary', { onclick: () => createActorDialog(app) }, '➕ Nova ficha') : null,
      st.isGM ? h('button', { onclick: () => importSamples(app) }, '📥 Exemplos do sistema') : null,
    ),
    search, list,
    h('div.hint', 'Arraste uma ficha para a cena para criar o token. Clique para abrir.'),
  );
  function draw() {
    clear(list);
    const q = search.value.toLowerCase();
    // V5: fichas com pasta (ex.: '🎲 Automáticas' dos NPCs gerados) ficam num grupo próprio, no fim
    // V7 (8): o jogador só lista as fichas que pode abrir (as dele e as que o mestre liberou)
    const actors = Object.values(st.state.actors).filter(a => (st.isGM || !a.stub) && (!q || a.name.toLowerCase().includes(q))).sort((a, b) => (!!a.folder - !!b.folder) || a.name.localeCompare(b.name));
    const groups = new Map();
    for (const a of actors) {
      const sys = st.system(a.systemId);
      const key = (a.folder ? a.folder + ' · ' : '') + (sys?.name || a.systemId || '—');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(a);
    }
    for (const [name, arr] of groups) {
      list.append(h('div.group-title', name));
      for (const a of arr) {
        const owners = (a.ownerIds || []).map(id => st.userName(id)).join(', ');
        const sys = st.system(a.systemId);
        const typeLabel = sys?.actorTypes?.[a.type]?.label || a.type;
        const row = h('div.actor-row', { draggable: true },
          a.img ? h('img.actor-img', { src: a.img, alt: '' }) : h('div.actor-img.ph', (a.name || '?')[0]),
          h('div.actor-main', h('div.actor-name', a.name), h('div.actor-sub', `${typeLabel}${owners ? ' · ' + owners : ''}${a.visibility === 'public' ? ' · 👁️' : st.isGM ? ' · 🔒' : ''}${a.sheetLocked ? ' · ✋ edição travada' : ''}`)),
        );
        row.addEventListener('click', () => app.openSheet(a.id));
        row.addEventListener('dragstart', ev => { ev.dataTransfer.setData('application/x-vtt-actor', a.id); ev.dataTransfer.effectAllowed = 'copy'; });
        row.addEventListener('contextmenu', ev => { ev.preventDefault(); actorMenu(app, a, ev.clientX, ev.clientY); });
        list.append(row);
      }
    }
    if (!actors.length) list.append(h('div.empty', 'Nenhuma ficha ainda.'));
  }
  draw();
  st.on('actors', draw);
  st.on('systems', draw);
}

function actorMenu(app, a, x, y) {
  const st = app.store;
  const can = st.ownsActor(a);
  contextMenu(x, y, [
    { icon: '📄', label: 'Abrir ficha', action: () => app.openSheet(a.id) },
    can && !st.isSpectator ? { icon: '♟️', label: 'Criar token no centro da câmera', action: () => app.spawnActorToken(a.id, app.cameras.target.toArray()) } : null,
    st.isGM ? { icon: '📑', label: 'Duplicar', action: () => app.socket.request('actor.create', { actor: { ...deepClone(a), name: a.name + ' (cópia)', id: undefined } }) } : null,
    st.isGM ? { icon: '🔑', label: 'Permissões…', action: () => permissionsDialog(app, a) } : null,
    // V8 (1.1c): o mestre trava/libera a edição da ficha pelo dono (o servidor recusa as alterações enquanto travada)
    st.isGM ? { icon: a.sheetLocked ? '🔓' : '🔒', label: a.sheetLocked ? 'Liberar edição da ficha' : 'Travar edição da ficha', action: () => st.updateActor(a.id, { sheetLocked: !a.sheetLocked }).catch(e => app.toast(e.message, 'error')) } : null,
    can ? '-' : null,
    can ? { icon: '🗑', label: 'Excluir', danger: true, action: async () => { if (await confirm('Excluir ficha?', a.name)) app.socket.request('actor.delete', { id: a.id }); } } : null,
  ]);
}

export async function permissionsDialog(app, a) {
  const st = app.store;
  const users = Object.values(st.state.users).filter(u => u.role !== 'gm' && !u.stream);
  const checks = users.map(u => h('label.check-row', h('input', { type: 'checkbox', value: u.id, checked: (a.ownerIds || []).includes(u.id) }), u.name));
  // V7 (8): por padrão só o dono (e o mestre) vê a ficha; o mestre libera por ficha ('public') e/ou só as barras
  const vis = h('select', h('option', { value: 'owners', selected: a.visibility !== 'public' }, '🔒 Apenas donos e mestre'), h('option', { value: 'public', selected: a.visibility === 'public' }, '👁️ Visível para todos os jogadores'));
  const bars = h('input', { type: 'checkbox', checked: !!a.barsPublic });
  const ok = await modal({ title: `Permissões — ${a.name}`, content: h('div', h('div.form-section', 'Donos (controlam a ficha e os tokens)'), checks.length ? checks : h('p', 'Nenhum jogador entrou na mesa ainda.'), h('div.form-section', 'Quem vê a ficha'), vis, h('label.check-row', bars, 'Barras do token (PV, PM…) visíveis para todos'), h('p.hint', 'Os outros jogadores sempre veem o nome e o token; a ficha (atributos, inventário, anotações) só com a opção acima.')), buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar', primary: true, value: true }] });
  if (!ok) return;
  const ownerIds = checks.map(c => c.querySelector('input')).filter(i => i.checked).map(i => i.value);
  await st.updateActor(a.id, { ownerIds, visibility: vis.value, barsPublic: bars.checked });
}

export async function createActorDialog(app, preset = {}) {
  const st = app.store;
  const systems = Object.values(st.state.systems);
  const name = h('input', { type: 'text', value: preset.name || '', placeholder: 'Nome do personagem' });
  const sysSel = h('select', systems.map(s => h('option', { value: s.id, selected: s.id === (preset.systemId || st.state.settings.defaultSystem) }, s.name)));
  const typeSel = h('select');
  const fillTypes = () => {
    clear(typeSel);
    const sys = st.state.systems[sysSel.value];
    for (const [k, t] of Object.entries(sys?.actorTypes || {})) typeSel.append(h('option', { value: k, selected: k === (preset.type || sys.defaultActorType) }, t.label || k));
  };
  sysSel.addEventListener('change', fillTypes);
  fillTypes();
  const players = Object.values(st.state.users).filter(u => u.role === 'player');
  const ownerSel = st.isGM ? h('select', h('option', { value: '' }, '— NPC do mestre —'), players.map(u => h('option', { value: u.id }, u.name))) : null;
  const content = h('div.form',
    h('label.form-row', h('span.form-label', 'Nome'), name),
    h('label.form-row', h('span.form-label', 'Sistema'), sysSel),
    h('label.form-row', h('span.form-label', 'Tipo'), typeSel),
    ownerSel ? h('label.form-row', h('span.form-label', 'Jogador'), ownerSel) : null,
  );
  const ok = await modal({ title: 'Nova ficha', content, buttons: [{ label: 'Cancelar', value: false }, { label: 'Criar', primary: true, value: true }] });
  if (!ok) return null;
  const sys = st.state.systems[sysSel.value];
  const base = createActorData(sys, typeSel.value);
  const owner = ownerSel?.value;
  const r = await app.socket.request('actor.create', {
    actor: { name: name.value.trim() || 'Novo personagem', systemId: sys.id, type: base.type, data: base.data, ownerIds: owner ? [owner] : undefined, visibility: 'owners' }, // V7 (8): privada até o mestre liberar
  });
  app.openSheet(r.id);
  for (const fn of app.actorCreatedHooks || []) { try { await fn(r.id, { fromDialog: true }); } catch (err) { console.warn('[ficha nova]', err); } }
  return r.id;
}

async function importSamples(app) {
  const st = app.store;
  const sys = st.system(st.state.settings.defaultSystem);
  const systems = Object.values(st.state.systems).filter(s => s.sampleActors?.length);
  if (!systems.length) return app.toast('Nenhum sistema possui exemplos.', 'error');
  const sel = h('select', systems.map(s => h('option', { value: s.id, selected: s.id === sys?.id }, `${s.name} (${s.sampleActors.length})`)));
  const ok = await modal({ title: 'Importar fichas de exemplo', content: h('div', h('p', 'Cria cópias das fichas de exemplo do sistema escolhido.'), sel), buttons: [{ label: 'Cancelar', value: false }, { label: 'Importar', primary: true, value: true }] });
  if (!ok) return;
  const s = st.state.systems[sel.value];
  for (const a of s.sampleActors) {
    const base = createActorData(s, a.type);
    await app.socket.request('actor.create', { actor: { name: a.name, img: a.img || null, systemId: s.id, type: base.type, data: deepMerge(deepClone(base.data), deepClone(a.data || {})), visibility: 'owners' } });
  }
  app.toast(`${s.sampleActors.length} ficha(s) importada(s).`, 'ok');
}
