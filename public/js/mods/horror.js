// V5 — pacote W (pedido 115): monstros de terror do MESTRE.
//  - Aba 🧟 Terror (só mestre): criaturas prontas + as salvas na mesa (miniaturas pintadas), arrastar para o mapa,
//    📍 pôr no mapa, ✏️ editar no criador (horror/creator.js), ➕ novo, 🎲 aleatório no mapa.
//  - Token do monstro = boneco 2,5D (media 'doll' com recipe.horror): mesmo material/shader dos tokens, quadros pintados
//    nos workers e COMPARTILHADOS por projeto (10 cópias = os mesmos quadros); animações contorcidas pelo dollMedia.
//  - Sons no mapa (complemento de token): passos/arrasto a cada passada, respiração/rosnado/ambiente parado, grito ao
//    disparar a corrida e nas animações de grito — cada um pelo espaço escolhido no criador (token.horror.sfx).
//  - Fantasma: translucidez por uniform (pontilhado do token, sem trocar shader) que tremula.
//  - Botão direito no monstro (mestre): 😱 Gritar · 🌀 Espasmo · 🔄 Girar a cabeça · ✏️ Editar; no chão: 🧟 Monstro aqui.
//  - O servidor (server/mods/horror.js) recusa jogadores e cria a ficha (D&D: bloco de monstro; outros: criatura).
import * as THREE from 'three';
import { h, clear } from '../ui/dom.js';
import { createEntity } from '../shared/entities.js';
import { registerTokenAddon, litBillboard, TokenView } from '../engine/entities/tokenView.js';
import { normalize } from '../characters/catalog.js';
import { dollTokenSize, service } from '../characters/dollMedia.js';
import { FrameService, LODS, DIR_THETA } from '../characters/frames.js';
import { armedKind, paintFrame, prepare, FRAME } from '../characters/painter.js';
import { horrorAnimFor } from '../characters/horrorAnims.js';
import { PRESETS, presetById, normalizeDesign, designToRecipe, randomDesign, BODIES, horrorStats, HX_ZOOM } from '../horror/spec.js';
import { playSlot, playHorrorSynth } from '../horror/sounds.js';
import { logLimited } from '../core/util.js';

export const MIME = 'application/x-vtt-horror';
const CSS = `
.hxp-top { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
.hxp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 6px; }
.hxp-card { border: 1px solid #4a1a1e; border-radius: 8px; padding: 4px; background: rgba(60,8,12,.25); cursor: grab; text-align: center; font-size: 11px; position: relative; }
.hxp-card:hover { border-color: #b8282e; }
.hxp-card canvas { width: 100%; height: auto; display: block; border-radius: 6px; background: radial-gradient(ellipse at 50% 35%, #3a0d10, #0a0203); }
.hxp-card .nm { margin-top: 3px; line-height: 1.2; min-height: 2.4em; }
.hxp-card .bt { display: flex; gap: 3px; justify-content: center; margin-top: 3px; }
.hxp-card .bt button { padding: 1px 5px; font-size: 11px; }
.hxp-h { font-size: 11px; text-transform: uppercase; letter-spacing: .05em; opacity: .6; margin: 10px 0 5px; }
`;

// ---------------------------------------------------------------- miniaturas (thread principal, 1 por vez quando ocioso)
const _thumbs = new Map();
const _thumbQ = [];
let _thumbBusy = false;
function thumbInto(design, canvas) {
  const key = JSON.stringify(designToRecipe(design));
  const draw = src => { const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(src, 0, 0, canvas.width, canvas.height); };
  const have = _thumbs.get(key);
  if (have) { draw(have); return; }
  _thumbQ.push({ key, design, draw });
  pumpThumbs();
}
function pumpThumbs() {
  if (_thumbBusy || !_thumbQ.length) return;
  _thumbBusy = true;
  const run = () => {
    const job = _thumbQ.shift();
    try {
      let c = _thumbs.get(job.key);
      if (!c) {
        c = document.createElement('canvas'); c.width = 144; c.height = 200;
        const r = normalize(designToRecipe(job.design));
        paintFrame(c.getContext('2d'), prepare(r), { theta: -0.6, anim: horrorAnimFor(r.horror, 'idle'), frame: 0, W: 144, H: 200, detail: 1 });
        if (_thumbs.size > 80) _thumbs.delete(_thumbs.keys().next().value);
        _thumbs.set(job.key, c);
      }
      job.draw(c);
    } catch (err) { logLimited('warn', 'terror miniatura', err); }
    _thumbBusy = false;
    if (_thumbQ.length) pumpThumbs();
  };
  if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 400 }); else setTimeout(run, 16);
}

export function install(app) {
  const st = app.store;
  if (!document.getElementById('hxp-style')) document.head.appendChild(h('style#hxp-style', CSS));
  let designs = [];
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(designs); } catch (err) { logLimited('warn', 'terror', err); } } };
  async function refresh() {
    if (!st.isGM) return designs;
    try { const r = await app.socket.request('horror.list', {}); designs = r?.designs || []; emit(); } catch (err) { logLimited('warn', 'terror lista', err); }
    return designs;
  }
  app.socket.on?.('horror.designs', m => { designs = m.designs || []; emit(); });
  st.on?.('load', () => { if (st.isGM) refresh(); });
  setTimeout(() => { if (st.isGM) refresh(); }, 1500);

  const findDesign = id => designs.find(d => d.id === id) || presetById(id)?.design || null;

  // ---------------------------------------------------------------- pré-aquecimento (material do token + 1ºs quadros)
  let warmed = false;
  // V6 (22): fantasma nasce com mistura — um token-modelo COM mistura (mesmo caminho do token de verdade: os remendos
  // de molhado/neve/tingido entram quando a mídia fica pronta) fica fora da cena e é pré-compilado, como o
  // token-modelo do núcleo; sem isto o 1º fantasma da sessão compilava 3 programas no meio do jogo (3–4 s parado).
  let ghostTpl = null, ghostQ = null;
  const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4nGP4//9/AwgzwBgAgKAN9bWuqBwAAAAASUVORK5CYII=';
  async function warmGhost() {
    const q = app.engine?.settings?.preset || '';
    if (!app.scenes?.warmObject || !app.scenes.ctx || (ghostTpl && ghostQ === q)) return;
    ghostQ = q;
    try {
      if (!ghostTpl) {
        ghostTpl = new TokenView(app.scenes.ctx, createEntity('token', { id: '__warm_hx_ghost__', name: 'Fantasma', position: [0, -500, 0], alphaMode: 'blend', depthWrite: false, media: { type: 'image', url: PX } }));
        for (let i = 0; i < 30 && !ghostTpl.mesh; i++) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 300));
      }
      ghostTpl.root.updateMatrixWorld(true);
      await app.scenes.warmObject(ghostTpl.root);
    } catch (err) { logLimited('warn', 'terror aquecer fantasma', err); }
  }
  app.engine?.on?.('graphics', () => { if (ghostTpl) { ghostQ = null; setTimeout(warmGhost, 1500); } });
  // em segundo plano depois que a cena carrega (só o mestre cria monstros): a criação não espera por isso
  st.on?.('load', () => { if (st.isGM) setTimeout(warmGhost, 4000); });
  if (st.state && st.isGM) setTimeout(warmGhost, 4000);
  async function warmMaterial() {
    if (!ghostTpl) warmGhost();
    if (warmed || !app.scenes?.warmObject) return;
    warmed = true;
    try {
      const c = document.createElement('canvas'); c.width = c.height = 8;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      // V6 (22): também a variante com mistura (fantasmas translúcidos nascem com ela)
      for (const blend of [false, true]) {
        const mat = new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, transparent: blend, alphaTest: blend ? 0.02 : 0.5, depthWrite: !blend, emissive: 0xffffff, emissiveIntensity: 0 });
        mat.emissiveMap = tex;
        if (blend) mat.forceSinglePass = true; // igual ao token (tokenView)
        litBillboard(mat);
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
        mesh.customDistanceMaterial = new THREE.MeshDistanceMaterial({ map: tex, alphaTest: 0.5 });
        await app.scenes.warmObject(mesh);
        mesh.geometry.dispose(); mat.dispose(); mesh.customDepthMaterial.dispose(); mesh.customDistanceMaterial.dispose();
      }
      tex.dispose();
    } catch (err) { logLimited('warn', 'terror aquecer', err); }
  }
  /** Pede aos workers os quadros parados (8 lados, LOD pequeno e médio) antes do token existir: nada pinta na thread principal. */
  async function prepaint(recipe, ms = 2500) {
    const svc = service();
    const rk = svc.register(recipe);
    const an = horrorAnimFor(recipe.horror, 'idle');
    const armed = armedKind(recipe);
    const keys = [];
    for (const lod of [LODS[0], LODS[1]]) for (let dir = 0; dir < 8; dir++) {
      const key = FrameService.key(rk, dir, an, 0, recipe.face.expression || 'neutral', lod, armed || '-');
      keys.push(key);
      svc.request({ key, rk, theta: DIR_THETA[dir], anim: an, frame: 0, expr: recipe.face.expression || 'neutral', lod, armed, noWeapons: false, limbs: '', flash: '' }, 1);
    }
    const t0 = performance.now();
    while (performance.now() - t0 < ms && !keys.every(k => svc.has(k))) await new Promise(r => setTimeout(r, 60));
    return keys.filter(k => svc.has(k)).length;
  }

  // ---------------------------------------------------------------- token
  function tokenFields(design, position, i = 0, n = 1) {
    const d = normalizeDesign(design);
    const recipe = normalize(designToRecipe(d));
    const size = dollTokenSize(recipe);
    return {
      name: n > 1 ? `${d.name} ${i + 1}` : d.name, position,
      media: { type: 'doll', recipe }, size,
      collider: { radius: +Math.min(0.9, Math.max(0.22, d.height * (d.body === 'aranha' || d.body === 'inseto' || d.body === 'massa' ? 0.2 : 0.13))).toFixed(2), height: +Math.min(4, d.height).toFixed(2) },
      disposition: 'hostile', supernatural: d.body === 'fantasma',
      vision: { enabled: true, range: 40, mode: 'normal', darkRange: 36, thermalRange: 0, detectRange: 0 },
      horror: { id: d.id || null, sfx: d.sfx, nd: d.nd || 0, design: d }, // o servidor usa o projeto para a ficha e tira daqui
    };
  }
  async function spawn(design, { position = null, count = 1, spacing = null, select = true, exact = false } = {}) {
    if (!st.isGM) throw new Error('Só o mestre cria monstros de terror');
    const d = normalizeDesign(design);
    const n = Math.max(1, Math.min(30, Math.floor(count) || 1));
    const pos = position || app.cameras?.target?.toArray?.() || [0, 0, 0];
    const sp = spacing || Math.max(1.2, d.height * (d.body === 'aranha' || d.body === 'inseto' || d.body === 'massa' ? 0.6 : 0.4));
    await warmMaterial();
    await prepaint(normalize(designToRecipe(d)));
    const cols = Math.ceil(Math.sqrt(n));
    const ents = [];
    for (let i = 0; i < n; i++) {
      const x = pos[0] + ((i % cols) - (cols - 1) / 2) * sp, z = pos[2] + (Math.floor(i / cols) - (Math.ceil(n / cols) - 1) / 2) * sp;
      let y = pos[1];
      if (!exact) try { const sy = app.scenes.surfaceHeightAt?.(x, z, (pos[1] || 0) + 6); if (Number.isFinite(sy)) y = sy; } catch { /* chão */ } // V9: exact = a altura clicada (dentro de casa não sobe no telhado)
      ents.push(createEntity('token', tokenFields(d, [x, y, z], i, n)));
    }
    const ids = [];
    for (let i = 0; i < ents.length; i += 10) {
      const r = await st.createEntities(ents.slice(i, i + 10));
      if (r?.ids) ids.push(...r.ids);
    }
    if (select && ids.length) app.interaction?.select?.(ids);
    return ids;
  }
  function pickPoint() {
    return app.bestiary?.pickPoint?.() || new Promise(resolve => {
      const c = app.engine?.canvas;
      if (!c) return resolve(null);
      const done = p => { c.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onKey, true); c.style.cursor = ''; resolve(p); };
      const onDown = ev => { if (ev.button !== 0) return; ev.preventDefault(); ev.stopPropagation(); done(app._dropPoint?.(ev) || null); };
      const onKey = ev => { if (ev.key === 'Escape') done(null); };
      c.addEventListener('pointerdown', onDown, true); window.addEventListener('keydown', onKey, true); c.style.cursor = 'crosshair';
      app.toast?.('📍 Clique no mapa para posicionar (Esc cancela).', 'info');
    });
  }
  async function open(opts = {}) {
    if (!st.isGM) { app.toast?.('🧟 Só o mestre cria monstros de terror.', 'error'); return null; }
    const m = await import('../horror/creator.js');
    return m.openHorrorCreator(app, opts);
  }
  const lookOf = e => { const r = e?.media?.recipe; return r?.horror ? { ...r.horror, height: (r.body?.height || 2) * HX_ZOOM } : null; };
  const isHorror = e => e?.kind === 'token' && !!e.media?.recipe?.horror;
  function animate(tokenId, name) { return st.updateEntity(tokenId, { anim: { name, t: Date.now() } }).catch(err => app.toast?.(err.message, 'error')); }

  app.horror = {
    PRESETS, MIME,
    designs: () => designs, refresh, onDesigns: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    get: id => findDesign(id),
    save: async d => { const r = await app.socket.request('horror.save', { design: normalizeDesign(d) }); await refresh(); return r; },
    remove: async id => { await app.socket.request('horror.delete', { id }); await refresh(); },
    spawn, open, pickPoint, tokenFields, prepaint, warm: warmMaterial,
    random: (seed, level) => randomDesign(seed ?? Math.floor(Math.random() * 1e9), level ?? 0.6),
    stats: d => horrorStats(d),
    thumb: (d, canvas) => thumbInto(d, canvas),
    playSlot: (look, sfx, slot, o) => playSlot(app, look, sfx, slot, o),
    playSynth: (name, o) => playHorrorSynth(app, name, o),
    scream: id => animate(id, 'hx_scream'),
    isHorror,
  };

  // ---------------------------------------------------------------- prévias do 🔊 Sons (ids terror.*)
  const at = (dx = 1.2) => { const L = app.audio?._listenerPos || [0, 1.6, 0]; return [L[0] + dx, L[1], L[2]]; };
  const pv = {};
  for (const id of ['stomp', 'step', 'skitter', 'chain', 'scrape', 'growl', 'growl_deep', 'scream', 'shriek', 'roar', 'breath', 'breath_wet', 'wail', 'whisper', 'clicks', 'gurgle', 'slither', 'squelch', 'heartbeat']) {
    pv['terror.' + id] = original => { const run = fn => (original ? app.audio.sfxOriginal(fn) : fn()); run(() => playHorrorSynth(app, id, { position: at() })); };
  }
  app.sfxPreviews = { ...(app.sfxPreviews || {}), ...pv };

  // ---------------------------------------------------------------- no mapa: sons e fantasma (complemento de token)
  const _v = new THREE.Vector3();
  registerTokenAddon({
    create(view) { if (isHorror(view.e)) view._hx = { t: 0, step: 0, breath: 2 + Math.random() * 3, growl: 6 + Math.random() * 8, amb: 8 + Math.random() * 10, last: null, speed: 0, run: false, lastScream: -99, ph: Math.random() * 10 }; },
    update(view, e, changes) {
      if (!changes) return;
      if ('media' in changes) view._hx = isHorror(e) ? (view._hx || { t: 0, step: 0, breath: 3, growl: 8, amb: 10, last: null, speed: 0, run: false, lastScream: -99, ph: Math.random() * 10 }) : null;
      const H = view._hx;
      if (!H || !('anim' in changes)) return;
      const n = e.anim?.name || '';
      if (/hx_scream|rage|cheer/.test(n)) { H.lastScream = H.t; playSlot(app, lookOf(e), e.horror?.sfx, 'grito', { position: [view.displayPos.x, view.displayPos.y + 1.2, view.displayPos.z] }); }
      else if (/attack|punch|slap|grab|smash|lunge/.test(n)) playSlot(app, lookOf(e), e.horror?.sfx, 'rosnado', { position: [view.displayPos.x, view.displayPos.y + 1, view.displayPos.z], volume: 0.9 });
    },
    tick(view, dt) {
      const H = view._hx;
      if (!H) return;
      const e = view.e;
      H.t += dt;
      // fantasma: translucidez tremulando (uniform do token — sem shader novo)
      const r = e.media?.recipe;
      const ghost = r?.horror?.ghost || 0;
      const mat = view.mesh?.material;
      // V6 (22): material com mistura (nasce assim — tokenView): a translucidez é a opacidade; o pontilhado antigo
      // deixava buracos na profundidade e o contorno/GTAO riscava o corpo de linhas pretas
      if (ghost > 0.02 && mat) {
        const g = Math.min(0.85, ghost * 0.85 + 0.1 * Math.sin(H.t * 7.3 + H.ph) * Math.sin(H.t * 2.1));
        if (mat.transparent) { mat.opacity = Math.max(0.12, 1 - g); if (mat.userData?.tokGhost && !e.hidden) mat.userData.tokGhost.value = 0; }
        else if (mat.userData?.tokGhost && !e.hidden) mat.userData.tokGhost.value = g;
      }
      const audio = app.audio;
      if (!audio?.ctx || audio.ctx.state !== 'running') { H.last = null; return; }
      const p = view.displayPos;
      if (!p) return;
      if (H.last) {
        const sp = Math.hypot(p.x - H.last.x, p.z - H.last.z) / Math.max(dt, 1e-3);
        H.speed += (Math.min(sp, 20) - H.speed) * Math.min(1, dt * 8);
        H.last.set(p.x, p.y, p.z);
      } else H.last = new THREE.Vector3(p.x, p.y, p.z);
      const L = audio._listenerPos || [0, 1.6, 0];
      const far = (p.x - L[0]) ** 2 + (p.z - L[2]) ** 2 > 45 * 45;
      if (far || e.pose === 'dead' || view.animState === 'death') return;
      const look = lookOf(e);
      const sfx = e.horror?.sfx;
      const pos = _v.set(p.x, p.y + 0.3, p.z).toArray();
      const moving = H.speed > 0.3;
      if (moving) {
        const hgt = look?.height || 2;
        const body = look?.body;
        const stride = hgt * (body === 'aranha' || body === 'inseto' ? 0.16 : body === 'rastejante' || look?.walk === 'rastejar' ? 0.22 : body === 'serpente' || body === 'massa' ? 0.5 : 0.38);
        H.step -= dt;
        if (H.step <= 0) {
          H.step = Math.max(0.12, stride / Math.max(0.4, H.speed));
          playSlot(app, look, sfx, 'passo', { position: pos, volume: 0.85 });
          playSlot(app, look, sfx, 'arrasto', { position: pos, volume: 0.7 });
        }
        const running = H.speed > 3.0;
        if (running && !H.run && H.t - H.lastScream > 8 && Math.random() < 0.5) { H.lastScream = H.t; playSlot(app, look, sfx, 'grito', { position: [p.x, p.y + 1.2, p.z] }); }
        H.run = running;
      } else {
        H.run = false;
        H.breath -= dt; H.growl -= dt; H.amb -= dt;
        if (H.breath <= 0) { H.breath = 3.5 + Math.random() * 3; playSlot(app, look, sfx, 'respiracao', { position: [p.x, p.y + 1.2, p.z], volume: 0.7 }); }
        if (H.growl <= 0) { H.growl = 8 + Math.random() * 10; playSlot(app, look, sfx, 'rosnado', { position: [p.x, p.y + 1, p.z], volume: 0.8 }); }
        if (H.amb <= 0) { H.amb = 10 + Math.random() * 12; playSlot(app, look, sfx, 'ambiente', { position: [p.x, p.y + 1, p.z], volume: 0.6 }); }
      }
    },
    dispose(view) { view._hx = null; },
  });

  // ---------------------------------------------------------------- aba 🧟 Terror (mestre)
  let panelEl = null;
  function renderPanel(el) {
    panelEl = el;
    clear(el);
    el.append(h('div.hxp-top',
      h('button.primary', { onclick: () => open({ position: null }) }, '➕ Criar monstro'),
      h('button', { title: 'Um monstro aleatório no centro da câmera', onclick: async () => { const d = randomDesign(Math.floor(Math.random() * 1e9), 0.7); try { await spawn(d); app.toast(`🎲 ${d.name}`, 'ok'); } catch (e) { app.toast(e.message, 'error'); } } }, '🎲 Aleatório no mapa')),
      h('div.hint', { style: { fontSize: '12px', opacity: 0.7, marginBottom: '6px' } }, 'Arraste uma criatura para o mapa, ou use 📍. Só você (mestre) vê esta aba.'));
    const card = (d, blurb, saved) => {
      const c = h('canvas', { width: 144, height: 200 });
      thumbInto(d, c);
      const el2 = h('div.hxp-card', { draggable: 'true', title: blurb || d.name, 'data-id': d.id || '',
        ondragstart: ev => { ev.dataTransfer.setData(MIME, JSON.stringify({ id: d.id, design: saved || !presetById(d.id) ? d : null })); ev.dataTransfer.effectAllowed = 'copy'; } },
        c, h('div.nm', d.name),
        h('div.bt',
          h('button', { title: 'Pôr no mapa (clique no lugar)', onclick: async () => { const p = await pickPoint(); if (p) spawn(d, { position: p }).catch(e => app.toast(e.message, 'error')); } }, '📍'),
          h('button', { title: 'Editar no criador', onclick: () => open({ design: d }) }, '✏️')));
      return el2;
    };
    if (designs.length) {
      el.append(h('div.hxp-h', `Salvos nesta mesa (${designs.length})`));
      const g = h('div.hxp-grid'); for (const d of designs) g.append(card(d, null, true)); el.append(g);
    }
    el.append(h('div.hxp-h', 'Criaturas prontas'));
    const g2 = h('div.hxp-grid'); for (const p of PRESETS) g2.append(card(p.design, p.blurb, false)); el.append(g2);
  }
  app.extraPanels.push({ id: 'horror', icon: '🧟', label: 'Terror', gm: true, render: el => renderPanel(el) });
  listeners.add(() => { if (panelEl?.isConnected) renderPanel(panelEl); });

  // ---------------------------------------------------------------- arrastar para o mapa
  const canvas = app.engine?.canvas;
  canvas?.addEventListener('drop', ev => {
    const raw = ev.dataTransfer?.getData(MIME);
    if (!raw || !st.isGM) return;
    let d = null;
    try { d = JSON.parse(raw); } catch { return; }
    const pos = app._dropPoint?.(ev);
    const design = d?.design || findDesign(d?.id);
    if (!pos || !design) return;
    spawn(design, { position: pos }).then(ids => app.toast(`🧟 ${ids.length} × ${design.name}`, 'ok')).catch(err => app.toast(err.message, 'error'));
  });

  // ---------------------------------------------------------------- menus
  app.contextMenuProviders.push(({ entity, point }) => {
    if (!st.isGM) return [];
    if (!entity && point) return [{ icon: '🧟', label: 'Monstro de terror aqui…', action: () => open({ position: point.toArray() }) }];
    if (!isHorror(entity)) return [];
    const des = entity.horror?.id ? findDesign(entity.horror.id) : null;
    return [
      { icon: '😱', label: 'Gritar', action: () => animate(entity.id, 'hx_scream') },
      { icon: '🌀', label: 'Espasmo', action: () => animate(entity.id, 'hx_spasm') },
      { icon: '🔄', label: 'Girar a cabeça', action: () => animate(entity.id, 'hx_headspin') },
      ...(des ? [{ icon: '✏️', label: 'Editar este monstro (criador)', action: () => open({ design: des }) }] : []),
    ];
  });
  void BODIES; void FRAME;
}
