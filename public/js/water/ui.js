// Interface do mestre para a água: janela "Água avançada" (profundidade, margem, correnteza,
// oceano infinito/ilha, predefinições), itens do botão direito, ferramenta 🏞️ Rio (desenha o
// caminho clicando) e seção em ⚙️ Ajustes (efeitos locais de cada jogador).
import * as THREE from 'three';
import { h, openWindow, closeWindow, buildForm } from '../ui/dom.js';
import { createEntity } from '../shared/entities.js';
import { riverGeometry, waterShape } from '../engine/water.js';
import { isFloatable } from './floaters.js';

export const WATER_PRESETS = [
  { id: 'poca', label: '💧 Poça / rasa', ch: { depth: 0, waterKind: 'lake', round: true, coast: 0.6, shallowColor: '#3b8f9a', deepColor: '#0d3340', waveHeight: 0.02, waveSpeed: 0.5, flowSpeed: 0, foam: true, opacity: 0.85 } },
  { id: 'lago', label: '🏞️ Lago fundo', ch: { depth: 3.5, shore: null, waterKind: 'lake', round: true, coast: 0.45, shallowColor: '#3a9fa8', deepColor: '#06283a', floorColor: '#7d6f52', waveHeight: 0.05, waveSpeed: 0.7, flowSpeed: 0, foam: true, opacity: 0.9 } },
  { id: 'piscina', label: '🏊 Piscina', ch: { depth: 2, shore: 0.05, waterKind: 'pool', round: null, shallowColor: '#5fd3e6', deepColor: '#0b5d8a', floorColor: '#9fd0e0', waveHeight: 0.015, waveSpeed: 0.6, flowSpeed: 0, foam: false, opacity: 0.85 } },
  { id: 'rio', label: '🌊 Rio fundo com correnteza', ch: { depth: 2.4, shore: null, waterKind: 'river', shallowColor: '#4a9a8e', deepColor: '#0f3536', floorColor: '#6f6448', waveHeight: 0.03, waveSpeed: 1, flowSpeed: 1.2, foam: true, opacity: 0.9 } },
  { id: 'pantano', label: '🐸 Pântano', ch: { depth: 1.4, shore: null, waterKind: 'swamp', round: true, coast: 0.6, shallowColor: '#56602e', deepColor: '#1b2210', floorColor: '#3d3522', waveHeight: 0.01, waveSpeed: 0.3, flowSpeed: 0, foam: false, opacity: 0.96 } },
  // V5 (S): caixa d'água — 1,5 m acima do chão e 1 m abaixo, paredes transparentes, água clara com peixes
  { id: 'volume', label: '🧊 Volume (caixa d’água)', ch: { depth: 2.5, shore: 0.3, waterKind: 'lake', round: null, clarity: 0.9, shallowColor: '#4fc3cf', deepColor: '#0a3346', floorColor: '#8a7a58', waveHeight: 0.03, waveSpeed: 0.7, flowSpeed: 0, foam: true, opacity: 0.85 } },
  { id: 'mar', label: '🌐 Mar aberto infinito', ch: { infinite: true, depth: 14, shore: null, waterKind: 'sea', island: { shape: 'none', size: [60, 46], coast: 0.6, beach: 9 }, shallowColor: '#2fa3b5', deepColor: '#021a30', floorColor: '#8a7a55', waveHeight: 0.16, waveSpeed: 0.9, flowSpeed: 0, foam: true, opacity: 0.92 } },
  { id: 'ilha', label: '🏝️ Ilha no oceano infinito', ch: { infinite: true, depth: 14, shore: null, waterKind: 'sea', island: { shape: 'ellipse', size: [60, 46], coast: 0.6, beach: 9 }, shallowColor: '#38c0c8', deepColor: '#021f38', floorColor: '#c9b47c', waveHeight: 0.13, waveSpeed: 0.9, flowSpeed: 0, foam: true, opacity: 0.92 } },
];

/** Mudanças coerentes ao trocar a forma (o núcleo usa `size` para o som de passos: 0 em rio/oceano). */
function shapeFix(e, ch) {
  const next = { ...e, ...ch };
  const out = { ...ch };
  if (next.infinite || (Array.isArray(next.path) && next.path.length >= 2)) out.size = [0, 0];
  else if (!e.size || e.size[0] < 0.5 || e.size[1] < 0.5) out.size = [14, 12];
  if (ch.infinite === false) out.infinite = null;
  // oceano: nível do mar um pouco acima do chão padrão (os vales das ondas não encostam nele)
  if (ch.infinite && e.position && e.position[1] < 0.45) out.position = [e.position[0], 0.5, e.position[2]];
  return out;
}

export function applyWaterPreset(app, id, presetId) {
  const e = app.store.entity(id);
  const p = WATER_PRESETS.find(x => x.id === presetId);
  if (!e || !p) return;
  const ch = { ...p.ch };
  if (!ch.infinite) ch.infinite = null;
  if (ch.infinite) ch.path = null;
  return app.store.updateEntity(id, shapeFix(e, ch)).then(r => { app.water?.autoCarve?.(id); return r; }).catch(err => app.toast(err.message, 'error')); // V8 (C3): lago/rio fundo de preset escava o leito sozinho
}

export function openWaterDialog(app, id) {
  const st = app.store;
  const e0 = st.entity(id);
  if (!e0) return;
  const winId = 'water-adv-' + id;
  const view = JSON.parse(JSON.stringify(e0));
  view.depth ??= 0; view.flowSpeed ??= 0; view.flowAngle ??= 0; view.floorColor ??= '#8c7b5a'; view.width ??= 4;
  view.island = { shape: 'ellipse', size: [60, 46], coast: 0.6, beach: 9, ...(view.island || {}) };
  if (!e0.island) view.island.shape = 'none';
  view.infinite = !!view.infinite;
  const isPath = waterShape(e0) === 'path';
  view.waterKind ??= 'auto'; view.round = !!view.round; view.coast ??= 0.45; view.clarity ??= 0.5;
  view.hole = view.hole !== false; view.body = view.body !== false; view.fish ??= 1; view.groundY ??= null;
  const fields = [
    { section: '🌊 Tipo e profundidade' },
    { path: 'waterKind', label: 'Tipo de água (fundo, vida e transparência)', type: 'select', options: [['auto', 'Automático'], ['lake', '🏞️ Lago'], ['river', '🌊 Rio'], ['sea', '🌐 Mar'], ['pool', '🏊 Piscina'], ['swamp', '🐸 Pântano']] },
    { path: 'depth', label: 'Profundidade (m) — 0 = rasa · cria a bacia real embaixo', type: 'number', step: 0.5, min: 0 },
    { path: 'shore', label: 'Rampa da margem (m) — vazio = automática · 0,05 = paredes retas', type: 'number', step: 0.25, min: 0 },
    { path: 'floorColor', label: 'Cor média do fundo', type: 'color' },
    { path: 'clarity', label: 'Transparência (turva ↔ cristalina)', type: 'range', min: 0, max: 1, step: 0.05 },
    // V5 (S): volume — corpo acima do chão, chão recortado (fundo real visível), vida aquática
    { section: '🧊 Volume (corpo da água)' },
    { path: 'groundY', label: 'Chão em volta (m) — acima dele a água tem paredes transparentes; abaixo, bacia de terra. Vazio = automático', type: 'number', step: 0.25, show: () => !view.infinite },
    { path: 'hole', label: 'Ver o fundo real (recorta o chão/terreno sob a água: plantas, peixes e itens à vista)', type: 'checkbox', show: () => !view.infinite },
    { path: 'body', label: 'Paredes d’água acima do chão (corpo visto de lado)', type: 'checkbox', show: () => !view.infinite },
    { path: 'fish', label: 'Peixes (0 = nenhum · 1 normal · 3 muitos)', type: 'range', min: 0, max: 3, step: 0.25, show: () => !view.infinite },
    { path: 'round', label: 'Margem orgânica (lago arredondado, costa irregular)', type: 'checkbox', show: () => !isPath && !view.infinite },
    { path: 'coast', label: 'Irregularidade da margem', type: 'range', min: 0, max: 1, step: 0.05, show: o => o.round && !isPath && !o.infinite },
    { section: '➡️ Correnteza' },
    { path: 'flowSpeed', label: isPath ? 'Velocidade ao longo do rio (m/s, negativo inverte)' : 'Velocidade (m/s)', type: 'range', min: isPath ? -3 : 0, max: 3, step: 0.05 },
    { path: 'flowAngle', label: 'Direção (°)', type: 'range', min: 0, max: 360, step: 5, show: () => !isPath },
    ...(isPath ? [{ section: '🏞️ Rio' }, { path: 'width', label: 'Largura (m)', type: 'number', step: 0.5, min: 0.5 }] : []),
    { section: '🏝️ Oceano' },
    { path: 'infinite', label: 'Oceano infinito (vai até o horizonte e segue a câmera)', type: 'checkbox', show: () => !isPath },
    { path: 'island.shape', label: 'Ilha', type: 'select', options: [['none', 'Sem ilha (mar aberto)'], ['organic', 'Orgânica (baías e cabos)'], ['ellipse', 'Elíptica'], ['rect', 'Retangular']], show: o => o.infinite },
    { path: 'island.size', label: 'Tamanho da ilha (L × P, m)', type: 'vec2', show: o => o.infinite && o.island.shape !== 'none' },
    { path: 'island.coast', label: 'Costa irregular', type: 'range', min: 0, max: 1, step: 0.05, show: o => o.infinite && o.island.shape !== 'none' },
    { path: 'island.beach', label: 'Praia submersa (m até ficar fundo)', type: 'number', step: 1, min: 1, show: o => o.infinite && o.island.shape !== 'none' },
  ];
  const pending = {};
  let timer = 0;
  const flush = () => {
    const e = st.entity(id);
    if (!e) return;
    const ch = { ...pending };
    for (const k of Object.keys(pending)) delete pending[k];
    if (Object.keys(ch).length) st.updateEntity(id, shapeFix(e, ch)).catch(err => app.toast(err.message, 'error'));
  };
  const onChange = (path, value) => {
    const top = path.split('.')[0];
    if (top === 'island') { const p = path.split('.')[1]; view.island[p] = value; pending.island = { ...view.island }; }
    else if (path === 'shore') pending.shore = value === null || value === '' ? null : Number(value);
    else if (path === 'infinite') {
      view.infinite = value;
      pending.infinite = value;
      if (value) {
        if (!(view.depth > 0)) { view.depth = 12; pending.depth = 12; }
        pending.island = view.island.shape === 'none' ? { ...view.island } : { ...view.island };
      }
    } else if (path === 'waterKind') { view.waterKind = value; pending.waterKind = value === 'auto' ? null : value; }
    else if (path === 'clarity') { view.clarity = value; pending.clarity = Math.abs(value - 0.5) < 0.01 ? null : value; }
    else if (path === 'groundY') { view.groundY = value; pending.groundY = value === null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value); }
    else if (path === 'hole' || path === 'body') { view[path] = value; pending[path] = value ? null : false; }
    else if (path === 'fish') { view.fish = value; pending.fish = Math.abs(value - 1) < 0.01 ? null : value; }
    else { view[path] = value; pending[path] = value; }
    form.refresh();
    clearTimeout(timer);
    timer = setTimeout(flush, 200);
  };
  const form = buildForm(view, fields, onChange);
  const presets = h('div.water-presets', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '6px 0' } },
    WATER_PRESETS.filter(p => !isPath || !p.ch.infinite).map(p => h('button.mini', { onclick: async () => { await applyWaterPreset(app, id, p.id); closeWindow(winId); setTimeout(() => openWaterDialog(app, id), 150); } }, p.label)));
  // V8 (C3): escavar o leito de verdade no terreno (heightfield), com margem suave; tokens, objetos e veículos usam esse fundo
  const carveState = h('span.hint', { style: { fontSize: '12px' } });
  const paintCarve = () => { const cur = st.entity(id); carveState.textContent = cur?.carved ? (app.water.isCarved(cur) ? ' ✔ leito escavado no terreno' : ' ⚠ a água mudou depois de escavar (escave de novo)') : ' (leito ainda virtual)'; };
  paintCarve();
  const carveBtn = h('button.mini', { title: 'Baixa o relevo do terreno dentro do contorno da água (margem em rampa, fundo com leve ruído) até o nível − profundidade. Mexer na água depois refaz a escavação sozinho.', onclick: async () => { carveBtn.disabled = true; try { await app.water.carve(id); } finally { carveBtn.disabled = false; paintCarve(); } } }, '⛏ Escavar leito');
  const carveRow = h('div', { style: { margin: '4px 0' } }, carveBtn, carveState);
  const offCarve = st.on('entity.updated', (sid, e) => { if (e?.id === id) paintCarve(); });
  const hint = h('p.hint', { style: { fontSize: '12px', opacity: 0.8 } },
    'Selecionada (ferramenta Selecionar), a água mostra a caixa do volume com alças: ▲ estica o topo, ▼ o fundo (até abaixo do chão). ' +
    'Com profundidade > 0 a água ganha uma BACIA REAL embaixo (fundo e paredes com a textura do tipo: pedras de rio, areia e corais do mar, azulejo de piscina, lama de pântano; plantas e cáusticas), vista de dentro da água e de lado; os tokens nadam onde passar do peito e objetos jogados afundam até o leito. ' +
    'No oceano infinito, a posição do objeto é o centro da ilha e a altura é o nível do mar; terreno/objetos acima do nível viram terra. ' +
    'Cores, ondas e opacidade ficam nas Propriedades.');
  openWindow(winId, { title: `🌊 Água avançada — ${e0.name || 'Água'}`, content: h('div.inspector', presets, carveRow, form, hint), width: 380, onClose: () => st.off?.('entity.updated', offCarve) });
  const off = st.on('entity.deleted', (sid, ids) => { if (ids.includes(id)) { closeWindow(winId); off(); } });
}

// ------------------------------------------------------------------ ferramenta 🏞️ Rio
function installRiverTool(app) {
  const it = app.interaction;
  const opt = { width: 5, depth: 2.4, flowSpeed: 1.1 };
  let pts = [], baseY = null, hover = null, preview = null, line = null;
  const mat = new THREE.MeshBasicMaterial({ color: 0x3bb3c3, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffd23f, depthTest: false, toneMapped: false });
  const clear = () => {
    if (preview) { preview.removeFromParent(); preview.geometry.dispose(); preview = null; }
    if (line) { line.removeFromParent(); line.geometry.dispose(); line = null; }
  };
  const draw = () => {
    clear();
    const all = hover ? [...pts, hover] : pts;
    if (!all.length) return;
    const y = (baseY ?? 0) + 0.06;
    line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(all.map(p => new THREE.Vector3(p[0], y + 0.02, p[1]))), lineMat);
    line.renderOrder = 40;
    it.preview.add(line);
    if (all.length >= 2) {
      preview = new THREE.Mesh(riverGeometry(all, opt.width), mat);
      preview.position.y = y;
      preview.renderOrder = 39;
      it.preview.add(preview);
    }
  };
  const finish = async () => {
    const P = pts.slice();
    pts = []; hover = null; clear();
    if (P.length < 2) { app.toast('O rio precisa de pelo menos 2 pontos.', 'error'); return; }
    const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cz = P.reduce((s, p) => s + p[1], 0) / P.length;
    const r3 = n => Math.round(n * 100) / 100;
    const ent = createEntity('water', {
      name: 'Rio', position: [r3(cx), r3((baseY ?? 0) + 0.15), r3(cz)], size: [0, 0],
      path: P.map(p => [r3(p[0] - cx), r3(p[1] - cz)]), width: opt.width, depth: opt.depth, flowSpeed: opt.flowSpeed,
      shallowColor: '#4a9a8e', deepColor: '#0f3536', floorColor: '#6f6448', waveHeight: 0.03, waveSpeed: 1, foam: true, opacity: 0.9,
    });
    baseY = null;
    try { const r = await app.store.createEntity(ent); app.toast('🏞️ Rio criado. Botão direito nele → "Água: profundidade, correnteza…" para ajustar.', 'ok', 5000); if (r?.ids?.[0]) app.water?.autoCarve?.(r.ids[0]); } // V8 (C3)
    catch (err) { app.toast(err.message, 'error'); }
  };
  const onKey = ev => {
    if (it.tool !== 'river') return;
    const a = document.activeElement;
    if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
    const stop = () => { ev.preventDefault(); ev.stopPropagation(); };
    if (ev.key === 'Enter') { stop(); finish(); }
    else if (ev.key === 'Escape' && pts.length) { stop(); pts = []; hover = null; baseY = null; clear(); }
    else if (ev.key === 'Backspace' || ev.key === 'Delete') { stop(); pts.pop(); draw(); } // (o núcleo apagaria a seleção)
  };
  window.addEventListener('keydown', onKey, true);
  app.engine.canvas.addEventListener('dblclick', () => { if (it.tool === 'river' && pts.length >= 2) finish(); });
  it.registerTool({
    id: 'river', icon: '🏞️', label: 'Rio: clique os pontos do caminho · Enter/duplo clique conclui · Backspace desfaz · Esc cancela', gm: true, cursor: 'crosshair',
    onActivate() { pts = []; hover = null; baseY = null; it.clearSelection(); },
    onDeactivate() { pts = []; hover = null; baseY = null; clear(); },
    onPointerDown(ev, ndc) {
      if (ev.button !== 0) return;
      const g = app.scenes.groundPoint(ndc);
      if (!g) return;
      const p = [g.point.x, g.point.z];
      const last = pts[pts.length - 1];
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.4) return; // duplo clique
      if (baseY === null) baseY = g.point.y;
      pts.push(p);
      draw();
    },
    onPointerMove(ev, ndc) {
      if (!pts.length) return;
      const g = app.scenes.groundPoint(ndc);
      if (!g) return;
      hover = [g.point.x, g.point.z];
      draw();
    },
    renderOptions(el) {
      const num = (key, label, step, min) => h('label', h('span', label), h('input', { type: 'number', step, min, value: opt[key], style: { width: '56px' }, onchange: e => { opt[key] = Number(e.target.value) || opt[key]; draw(); } }));
      el.append(num('width', 'Largura', 0.5, 0.5), num('depth', 'Fundo', 0.5, 0), num('flowSpeed', 'Correnteza', 0.1, -4),
        h('button.mini', { onclick: () => finish() }, '✔ Concluir'), h('span.hint', 'Clique os pontos · Enter conclui'));
    },
  });
}

// ------------------------------------------------------------------ menus e ajustes
export function installWaterUI(app) {
  const st = app.store;
  installRiverTool(app);

  app.contextMenuProviders.push(({ entity, point }) => {
    const gm = st.isGM;
    const items = [];
    if (entity?.kind === 'water' && gm) {
      items.push({ icon: '🌊', label: 'Água: profundidade, correnteza, oceano…', action: () => openWaterDialog(app, entity.id) });
      if (!entity.infinite) items.push({ icon: '⛏', label: 'Escavar leito (baixa o terreno de verdade)', action: () => app.water.carve(entity.id) }); // V8 (C3)
    } else if (entity?.kind === 'prop' && gm) {
      const f = isFloatable(entity);
      items.push({ icon: '🛟', label: f ? 'Não boiar na água' : 'Boiar na água', action: () => st.updateEntity(entity.id, { float: !f }) });
    } else if (entity?.kind === 'token' && (gm || app.interaction.canControl(entity))) {
      const w = app.water.wetness(entity.id);
      items.push({ icon: '💦', label: 'Molhar', action: () => app.water.makeWet(entity.id, 1) });
      if (w.wet > 0.05 || w.snowy > 0.05) items.push({ icon: '🧺', label: `Secar (molhado ${Math.round(w.wet * 100)}%${w.snowy > 0.05 ? `, neve ${Math.round(w.snowy * 100)}%` : ''})`, action: () => app.water.makeWet(entity.id, 0, { set: true, snow: 0 }) });
    } else if (!entity && point && gm) {
      const p = point.toArray ? point.toArray() : point;
      const mk = async (preset, extra) => {
        const ch = WATER_PRESETS.find(x => x.id === preset).ch;
        const data = { ...ch, ...extra };
        for (const k of Object.keys(data)) if (data[k] === null) delete data[k];
        try { const r = await st.createEntity(createEntity('water', data)); app.interaction.select(r.ids); if (preset !== 'volume' && r?.ids?.[0]) app.water?.autoCarve?.(r.ids[0]); } // V8 (C3): lago fundo escava o terreno
        catch (err) { app.toast(err.message, 'error'); }
      };
      items.push({ icon: '🏞️', label: 'Criar lago fundo aqui', action: () => mk('lago', { name: 'Lago', position: [p[0], p[1] + 0.15, p[2]], size: [16, 12] }) });
      items.push({ icon: '🧊', label: 'Criar volume de água aqui (estica com as alças ▲▼)', action: () => mk('volume', { name: 'Volume de água', position: [p[0], p[1] + 1.5, p[2]], size: [8, 6], groundY: Math.round(p[1] * 100) / 100 }) });
      items.push({ icon: '🏊', label: 'Criar piscina aqui', action: () => mk('piscina', { name: 'Piscina', position: [p[0], p[1] + 0.15, p[2]], size: [8, 4] }) });
      items.push({ icon: '💧', label: 'Criar poça de água aqui', action: async () => {
        try { const { primitiveEntities } = await import('../ui/objectCatalog.js'); const r = await st.createEntities(primitiveEntities('water:puddle', [p[0], p[1], p[2]], { data: { params: { radius: 0.9, seed: Math.round(Math.random() * 99) } } })); app.interaction.select(r.ids); }
        catch (err) { app.toast(err.message, 'error'); }
      } });
      items.push({ icon: '🏝️', label: 'Criar ilha com oceano infinito aqui', action: () => {
        if (Object.values(st.scene?.entities || {}).some(e => e.kind === 'water' && e.infinite)) app.toast('Já existe um oceano infinito nesta cena (ajuste-o pelo ícone 🌊).', 'info', 5000);
        mk('ilha', { name: 'Oceano', position: [p[0], p[1] + 0.5, p[2]], size: [0, 0] });
      } });
      items.push({ icon: '🌊', label: 'Desenhar rio (ferramenta 🏞️)', action: () => app.interaction.setTool('river') });
    }
    return items;
  });

  app.settingsSections.push({
    title: '🌊 Água e umidade',
    render(el) {
      const o = app.water.options;
      const save = () => { app.settings.water = o; app.saveSettings(); app.water.applyQuality(); };
      const chk = (key, label) => h('label.check-row', h('input', { type: 'checkbox', checked: o[key] !== false, onchange: e => { o[key] = e.target.checked; save(); } }), label);
      el.append(
        chk('underwater', 'Efeito de câmera debaixo d’água'),
        chk('drips', 'Gotas pingando de personagens molhados'),
        chk('caustics', 'Cáusticas (luz dançando no fundo) — desligue em PCs fracos'),
      );
      if (st.isGM) el.append(chk('autoCarve', 'Mestre: escavar o terreno sozinho ao criar lago/rio fundo (⛏)')); // V8 (C3)
      if (st.isGM) {
        const sw = st.scene?.water || {};
        const dry = h('input', { type: 'number', min: 5, max: 3600, step: 5, value: sw.dryTime ?? 90, style: { width: '70px' }, onchange: e => { const v = Math.max(5, Math.min(3600, Number(e.target.value) || 90)); st.updateScene(st.viewSceneId, { 'water.dryTime': v }).catch(err => app.toast(err.message, 'error')); } });
        const noRod = h('input', { type: 'checkbox', checked: !!sw.fishNoRod, onchange: e => st.updateScene(st.viewSceneId, { 'water.fishNoRod': e.target.checked }).catch(err => app.toast(err.message, 'error')) });
        el.append(
          h('p.hint', { style: { margin: '8px 0 2px' } }, 'Mestre (vale para esta cena):'),
          h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('span', 'Roupas secam em (segundos, depois que a chuva para):'), dry),
          h('label.check-row', noRod, 'Jogadores podem pescar sem vara de pesca'),
        );
        // V6 (item 6): água congelada (automático com a neve no máximo, congelar ou nunca congelar)
        if (app.water?.ice?.settingsRow) el.append(app.water.ice.settingsRow(h), h('p.hint', 'Gelo firme: dá para andar por cima (desliza e pode escorregar). Também no botão direito de qualquer água.'));
      }
    },
  });
}
