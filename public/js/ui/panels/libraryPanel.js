// Biblioteca de assets: upload (arrastar/soltar), filtros, pré-visualização e spawn rápido na cena.
import { h, clear, contextMenu, prompt, confirm, modal } from '../dom.js';
import { assetTypeFromName } from '../../core/util.js';

const FILTERS = [['all', 'Todos'], ['image', 'Imagens'], ['video', 'Vídeos'], ['model', 'Modelos'], ['audio', 'Áudio']];
const QUICK = [
  { label: 'Baú', icon: '🧰', kind: 'prop', data: { primitive: 'chest', name: 'Baú', interact: { type: 'chest', state: 'closed' } } },
  { label: 'Alavanca', icon: '🕹️', kind: 'prop', data: { primitive: 'lever', name: 'Alavanca', interact: { type: 'lever', state: 'off' } } },
  { label: 'Botão', icon: '🔴', kind: 'prop', data: { primitive: 'button', name: 'Botão', interact: { type: 'button', state: 'idle' } } },
  { label: 'Barril', icon: '🛢️', kind: 'prop', data: { primitive: 'barrel', name: 'Barril', interact: { type: 'destructible', state: 'intact', hp: 8, maxHp: 8 } } },
  { label: 'Pilar', icon: '🏛️', kind: 'prop', data: { primitive: 'pillar', name: 'Pilar' } },
  { label: 'Mesa', icon: '🪑', kind: 'prop', data: { primitive: 'table', name: 'Mesa' } },
  { label: 'Caixa', icon: '📦', kind: 'prop', data: { primitive: 'box', name: 'Caixa' } },
  { label: 'Vidro', icon: '🔷', kind: 'prop', data: { primitive: 'box', name: 'Vitrine', scale: [1.2, 1, 0.5], material: { preset: 'glass', color: '#cfe8ff' } } },
  { label: 'Piso polido', icon: '✨', kind: 'prop', data: { primitive: 'plane', name: 'Piso polido', scale: [6, 1, 6], collider: 'none', material: { preset: 'polished', color: '#2a2a30' } } },
  { label: 'Fogueira', icon: '🔥', kind: 'emitter', data: { effect: 'fire', name: 'Fogueira' } },
  { label: 'Tocha', icon: '🕯️', kind: 'light', data: { name: 'Tocha', intensity: 5, distance: 9, kelvin: 2000, animation: 'flicker', offsetY: 2 } },
  { label: 'Orbe mágico', icon: '🔮', kind: 'light', data: { name: 'Orbe', useKelvin: false, color: '#8a5cff', intensity: 4, distance: 8, animation: 'pulse', offsetY: 1.5 } },
  { label: 'Lâmpada quebrada', icon: '💡', kind: 'light', data: { name: 'Lâmpada', kelvin: 6500, intensity: 8, distance: 10, animation: 'strobe', offsetY: 2.8 } },
  { label: 'Inimigo', icon: '👹', kind: 'token', data: { name: 'Inimigo', disposition: 'hostile', color: '#c0392b' } },
  { label: 'Aliado', icon: '🧝', kind: 'token', data: { name: 'Aliado', disposition: 'friendly', color: '#27ae60' } },
];

export function renderLibraryPanel(app, el) {
  const st = app.store;
  let filter = 'all';
  const fileInput = h('input', { type: 'file', multiple: true, style: { display: 'none' }, onchange: e => uploadMany(app, [...e.target.files]) });
  const search = h('input.search', { type: 'search', placeholder: 'Buscar arquivo…', oninput: () => draw() });
  const filterBar = h('div.chip-row', FILTERS.map(([id, label]) => h('button.chip' + (id === filter ? '.active' : ''), { onclick: e => { filter = id; [...filterBar.children].forEach(b => b.classList.toggle('active', b === e.currentTarget)); draw(); } }, label)));
  const grid = h('div.asset-grid');
  const drop = h('div.drop-zone', '⬆ Solte arquivos aqui ou ', h('a', { href: '#', onclick: e => { e.preventDefault(); fileInput.click(); } }, 'escolha'), h('div.hint', 'Imagens, vídeos WebM (alfa), GLB/GLTF/.vttmap/FBX/OBJ/STL, MP3/OGG/WAV'));
  for (const evn of ['dragover', 'dragenter']) drop.addEventListener(evn, e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); uploadMany(app, [...e.dataTransfer.files]); });

  const quick = st.isGM ? h('details.quick', { open: true }, h('summary', 'Spawn rápido (arraste para a cena)'), h('div.quick-grid', QUICK.map(q => {
    const b = h('div.quick-item', { draggable: true, title: q.label }, h('span', q.icon), h('small', q.label));
    b.addEventListener('dragstart', ev => ev.dataTransfer.setData('application/x-vtt-quick', JSON.stringify(q)));
    return b;
  }))) : null;

  // catálogo de objetos prontos (pacote moderno/medieval/terror/natureza, árvores, arquitetura)
  const catalog = st.isGM ? h('details.quick.catalog', { open: true }, h('summary', '📦 Objetos prontos (clique e depois clique no mapa, ou arraste)')) : null;
  if (catalog) import('../objectCatalog.js').then(m => m.renderObjectCatalog(app, catalog));
  const push = st.isGM ? h('div.panel-toolbar', h('button', { title: 'Mande cenas e objetos direto do Blender ou do Unity para esta mesa', onclick: () => app.openPushLink() }, '🔌 Conectar Blender / Unity')) : null;
  el.append(fileInput, push, catalog, quick, drop, search, filterBar, grid);

  function draw() {
    clear(grid);
    const q = search.value.toLowerCase();
    const list = st.state.assets.filter(a => (filter === 'all' || a.type === filter) && (!q || a.name.toLowerCase().includes(q))).slice().reverse();
    for (const a of list) grid.append(assetTile(app, a));
    if (!list.length) grid.append(h('div.empty', 'Nada aqui ainda.'));
  }
  draw();
  st.on('assets', draw);
}

function assetTile(app, a) {
  let thumb;
  if (a.type === 'image') thumb = h('img', { src: a.url, loading: 'lazy', alt: '' });
  else if (a.type === 'video') {
    thumb = h('video', { src: a.url, muted: true, loop: true, preload: 'metadata' });
    thumb.addEventListener('mouseenter', () => thumb.play().catch(() => { }));
    thumb.addEventListener('mouseleave', () => thumb.pause());
  } else thumb = h('div.asset-icon', a.type === 'model' ? '🧊' : a.type === 'audio' ? '🎵' : '📄');
  const tile = h('div.asset-tile', { draggable: true, title: a.name }, thumb, h('div.asset-name', a.name));
  tile.addEventListener('dragstart', ev => { ev.dataTransfer.setData('application/x-vtt-asset', JSON.stringify({ url: a.url, type: a.type, name: a.name })); ev.dataTransfer.effectAllowed = 'copy'; });
  tile.addEventListener('contextmenu', ev => { ev.preventDefault(); assetMenu(app, a, ev.clientX, ev.clientY); });
  tile.addEventListener('dblclick', () => assetMenu(app, a, tile.getBoundingClientRect().left + 20, tile.getBoundingClientRect().top + 20));
  return tile;
}

function assetMenu(app, a, x, y) {
  const st = app.store;
  const gm = st.isGM;
  const center = app.cameras.target.toArray();
  const items = [{ header: a.name }];
  if (a.type === 'image' || a.type === 'video') {
    if (!st.isSpectator) items.push({ icon: '♟️', label: 'Criar token no centro', action: () => app.spawnFromAsset(a, center) });
    if (gm && a.type === 'image') items.push({ icon: '🗺️', label: 'Usar como mapa de fundo da cena', action: () => app.setSceneBackground(a.url) });
  }
  if (a.type === 'model' && gm) {
    items.push({ icon: '🎬', label: 'Importar como cena completa…', action: () => app.importSceneDialog([a]) });
    items.push({ icon: '🏰', label: 'Adicionar como mapa (importa marcadores)', action: () => app.spawnModel(a, center, true) });
    items.push({ icon: '📦', label: 'Adicionar como objeto', action: () => app.spawnModel(a, center, false) });
    items.push({ icon: '♟️', label: 'Usar como token 3D', action: () => app.spawnFromAsset(a, center) });
  }
  if (a.type === 'audio' && gm) {
    items.push({ icon: '🎼', label: 'Tocar como trilha (BGM)', action: () => app.audioPanel.playBGM(a) });
    items.push({ icon: '🌧️', label: 'Adicionar como ambiência', action: () => app.audioPanel.addAmbience(a) });
    items.push({ icon: '📋', label: 'Adicionar à playlist', action: () => app.audioPanel.addToPlaylist(a) });
    items.push({ icon: '🔊', label: 'Som espacial no centro', action: () => app.spawnSound(a, center) });
  }
  if (a.type === 'audio') items.push({ icon: '▶', label: 'Pré-ouvir (só você)', action: () => app.audio.playOneShot(a.url, { volume: 0.8 }) });
  items.push({ icon: '🔗', label: 'Copiar URL', action: () => navigator.clipboard?.writeText(location.origin + a.url) });
  if (gm || a.ownerId === st.user.id) {
    items.push('-');
    items.push({ icon: '✏️', label: 'Renomear', action: async () => { const n = await prompt('Novo nome', a.name); if (n) app.socket.request('asset.update', { id: a.id, changes: { name: n } }); } });
    items.push({ icon: '🗑', label: 'Remover da biblioteca', danger: true, action: async () => { if (await confirm('Remover da biblioteca?', a.name)) app.socket.request('asset.delete', { id: a.id }); } });
  }
  contextMenu(x, y, items);
}

export async function uploadMany(app, files) {
  const out = [];
  for (const f of files) {
    try {
      app.toast(`Enviando ${f.name}…`, 'info', 1500);
      out.push(await app.uploadFile(f));
    } catch (e) {
      app.toast(`Falha ao enviar ${f.name}: ${e.message}`, 'error');
    }
  }
  if (out.length) app.toast(`${out.length} arquivo(s) enviado(s).`, 'ok');
  return out;
}

/** Seletor de asset em modal (resolve com URL ou null). */
export function pickAssetDialog(app, type = null) {
  return new Promise(resolve => {
    const st = app.store;
    let chosen = null;
    const grid = h('div.asset-grid.picker');
    const draw = () => {
      clear(grid);
      for (const a of st.state.assets.filter(x => !type || x.type === type || (type === 'image' && x.type === 'video')).slice().reverse()) {
        const t = assetTile(app, a);
        t.addEventListener('click', () => { chosen = a.url; [...grid.children].forEach(c => c.classList.remove('sel')); t.classList.add('sel'); });
        t.addEventListener('dblclick', () => { chosen = a.url; close(); });
        grid.append(t);
      }
      if (!grid.children.length) grid.append(h('div.empty', 'Nenhum arquivo. Envie um abaixo.'));
    };
    const up = h('input', { type: 'file', multiple: true, onchange: async e => { const r = await uploadMany(app, [...e.target.files]); if (r[0]) chosen = r[0].url; draw(); } });
    draw();
    const off = st.on('assets', draw);
    let close;
    const p = modal({ title: 'Escolher arquivo', width: 640, content: h('div', grid, h('div.form-row', h('span.form-label', 'Enviar novo'), up)), buttons: [{ label: 'Limpar', value: '' }, { label: 'Cancelar', value: null }, { label: 'Escolher', primary: true, value: () => chosen }] });
    close = () => { document.querySelector('.modal-back .modal-actions .primary')?.click(); };
    p.then(v => { off(); resolve(v === undefined ? null : v); });
  });
}

export { assetTypeFromName };
