// V5 — pacote W (pedido 115): criador de MONSTROS DE TERROR (só o mestre) — separado do criador de personagens.
// Prévia grande pintada no worker (mesmos quadros do token: o que se vê aqui é o que anda no mapa), gira nos 8 lados e
// toca parado/andar/correr/grito/espasmo/ataque com som. Abas: Corpo, Partes, Arma e correntes, Pele, Movimento,
// Sons (por espaço: automático, nenhum, síntese de terror, outro som do jogo, áudio da mesa ou arquivo importado),
// Ficha (ameaça/ND e bloco de estatísticas) e Presets (15 criaturas originais + os salvos na mesa). 🎲 aleatório com
// "bizarrice", 💾 salvar na mesa, ✅ criar no mapa (vários), 📍 escolher o lugar.
import { h, clear, openWindow, closeWindow, isWindowOpen, tabs, confirm } from '../ui/dom.js';
import { normalize } from '../characters/catalog.js';
import { FRAME, armedKind } from '../characters/painter.js';
import { ANIMS, resolveAnim } from '../characters/anims.js';
import { DIR_THETA, FrameService, blitFrame } from '../characters/frames.js';
import { service } from '../characters/dollMedia.js';
import { horrorAnimFor } from '../characters/horrorAnims.js';
import { GAME_SOUNDS } from '../sounds/catalog.js';
import { pickAssetDialog } from '../ui/panels/libraryPanel.js';
import {
  BODIES, BODY_DEF, HEADS, EYES, MOUTHS, FACES, HAIRS, WEAPONS, WINGS, CLOTHES, MATERIALS, IDLES, WALKS, RUNS, PALETTE, SYNTHS, SFX_SLOTS,
  normalizeDesign, designToRecipe, randomDesign, horrorStats, autoSfx, PRESETS, autoNd,
} from './spec.js';

const WIN = 'horror-creator';
const DIRS = ['Frente', 'Frente ¾', 'Lado', 'Costas ¾', 'Costas', 'Costas ¾ (dir.)', 'Lado direito', 'Frente ¾ (dir.)'];
const CSS = `
.hx { display: flex; gap: 12px; height: 100%; min-height: 0; padding: 10px; box-sizing: border-box; }
.hx-left { width: 430px; flex: none; display: flex; flex-direction: column; gap: 6px; min-height: 0; }
.hx-stage { position: relative; border: 1px solid #5a1a1e; border-radius: 12px; overflow: hidden; flex: 1; min-height: 380px; cursor: grab; user-select: none;
  background: radial-gradient(ellipse at 50% 35%, #3a0d10 0%, #160406 58%, #050102 100%); display: flex; align-items: flex-end; justify-content: center; }
.hx-stage canvas { display: block; max-width: 100%; max-height: 100%; }
.hx-stage .hx-tag { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); font-size: 11px; background: rgba(0,0,0,.55); padding: 2px 8px; border-radius: 99px; pointer-events: none; }
.hx-stage .hx-hint { position: absolute; top: 8px; left: 10px; font-size: 11px; opacity: .6; pointer-events: none; }
.hx-row { display: flex; gap: 5px; align-items: center; flex-wrap: wrap; }
.hx-row > input[type=text] { flex: 1; min-width: 0; }
.hx-right { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
.hx-right .tabs { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.hx-right .tabs-body { flex: 1; min-height: 0; overflow-y: auto; }
.hx .tab-pane { padding: 8px 12px; }
.hx-f { margin-bottom: 9px; }
.hx-l { font-size: 12px; opacity: .75; margin-bottom: 4px; display: flex; justify-content: space-between; gap: 8px; }
.hx-h { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; opacity: .55; margin: 12px 0 6px; border-bottom: 1px solid var(--border); padding-bottom: 3px; }
.hx .chip.active, .hx .chip.active:hover { background: #8e1d22; border-color: #b8282e; color: #fff; }
.hx-sw { width: 22px; height: 22px; min-width: 22px; border-radius: 50%; padding: 0; border: 2px solid rgba(255,255,255,.15); flex: none; }
.hx-sw.active { border-color: #fff; box-shadow: 0 0 0 2px #b8282e; }
.hx-sw.none { background: repeating-linear-gradient(45deg, #444 0 4px, #222 4px 8px) !important; }
.hx-range { display: flex; gap: 8px; align-items: center; }
.hx-range input { flex: 1; }
.hx-range span { width: 58px; text-align: right; font-size: 12px; opacity: .8; }
.hx-two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
.hx-slot { border: 1px solid var(--border); border-radius: 10px; padding: 8px; margin-bottom: 8px; }
.hx-slot select { max-width: 100%; }
.hx-card { display: flex; align-items: center; gap: 8px; padding: 4px; border: 1px solid var(--border); border-radius: 8px; margin-bottom: 6px; }
.hx-card canvas { width: 54px; height: 75px; border-radius: 6px; flex: none; background: #1a0608; }
.hx-card .grow { flex: 1; min-width: 0; }
.hx-card .sub { font-size: 11px; opacity: .65; }
.hx-actions { display: flex; gap: 6px; }
.hx-actions button { flex: 1; }
.hx-actions .primary { background: #8e1d22; border-color: #b8282e; color: #fff; }
.hx-stat { font-size: 12px; line-height: 1.45; background: rgba(120,20,24,.12); border: 1px solid rgba(180,40,46,.35); border-radius: 8px; padding: 8px; }
.hx-stat b { color: #e8a0a0; }
.hx-note { font-size: 12px; background: rgba(255,80,80,.08); border: 1px solid rgba(255,80,80,.3); border-radius: 8px; padding: 6px 8px; }
`;
const ensureCss = () => { if (!document.getElementById('hx-style')) document.head.appendChild(h('style#hx-style', CSS)); };
const clone = o => JSON.parse(JSON.stringify(o));

/** Abre o criador. opts: { design?, position?, tokenId? } — app.horror (mods/horror.js) cuida de salvar e criar no mapa. */
import { WAR_CREATURE_PRESETS, FACTION_CREATURE_PRESETS } from '../build/warCreatures.js'; // V8 W2 (H): criaturas alienígenas de guerra (criáveis)
const PRESET_IDS = id => [...PRESETS, ...WAR_CREATURE_PRESETS, ...FACTION_CREATURE_PRESETS].some(p => p.id === id);

export function openHorrorCreator(app, opts = {}) {
  const st = app.store;
  if (!st.isGM) { app.toast?.('🧟 Só o mestre cria monstros de terror.', 'error'); return null; }
  ensureCss();
  const S = { d: normalizeDesign(opts.design ? clone(opts.design) : { name: 'Nova criatura' }), dir: 1, auto: false, anim: 'idle', t0: performance.now(), ver: 0, tab: 0, sound: true, lastSnd: 0, oneShot: null, weird: 0.6 };
  const svc = service();
  let recipe = null, rk = null;
  const changed = () => { S.ver++; recipe = null; };
  const ensureRecipe = () => { if (!recipe) { recipe = normalize(designToRecipe(S.d)); rk = svc.register(recipe); } return recipe; };

  // ------------------------------------------------ prévia (quadros pintados no worker, como no mapa)
  const stage = h('div.hx-stage');
  const canvas = h('canvas');
  const tag = h('div.hx-tag', '');
  stage.append(canvas, h('div.hx-hint', 'Arraste para girar'), tag);
  const ctx = canvas.getContext('2d');
  let raf = 0, drawn = '';
  function size() {
    const r = stage.getBoundingClientRect();
    const Hc = Math.max(300, Math.min(r.height - 4, (r.width - 4) / FRAME.aspect));
    const W = Math.round(Hc * FRAME.aspect), H = Math.round(Hc);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; drawn = ''; }
  }
  const animName = () => {
    const r = ensureRecipe();
    if (S.oneShot) return S.oneShot.anim;
    return horrorAnimFor(r.horror, S.anim);
  };
  function loop(now) {
    if (!isWindowOpen(WIN)) return;
    size();
    const r = ensureRecipe();
    const an = resolveAnim(animName());
    const def = ANIMS[an];
    const t = (now - S.t0) / 1000;
    let frame;
    if (def.loop) frame = Math.floor(t * def.fps) % def.frames;
    else { frame = Math.min(def.frames - 1, Math.floor(t * def.fps)); if (S.oneShot && t > def.frames / def.fps + 0.6) { S.oneShot = null; S.t0 = now; } }
    const dir = S.auto ? Math.floor(t / 1.2) % 8 : S.dir;
    const lod = 768;
    const key = FrameService.key(rk, dir, an, frame, '', lod, 'hx');
    const job = { key, rk, theta: DIR_THETA[dir], anim: an, frame, expr: '', lod, armed: armedKind(r), noWeapons: false, limbs: '', flash: '' };
    let e = svc.get(key);
    if (!e) { svc.request(job, 0); for (let k = 1; k <= 3 && def.frames > 1; k++) { const nf = def.loop ? (frame + k) % def.frames : Math.min(def.frames - 1, frame + k); svc.request({ ...job, frame: nf, key: FrameService.key(rk, dir, an, nf, '', lod, 'hx') }, k); } }
    const dk = key + '|' + canvas.width;
    if (e && dk !== drawn) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
      const k = canvas.height / FRAME.units, gy = canvas.height - FRAME.ground * k;
      const g = ctx.createRadialGradient(canvas.width / 2, gy, 0, canvas.width / 2, gy, canvas.width * 0.35);
      g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.translate(canvas.width / 2, gy); ctx.scale(1, 0.22); ctx.translate(-canvas.width / 2, -gy); ctx.fillStyle = g; ctx.fillRect(0, gy - canvas.width * 0.4, canvas.width, canvas.width * 0.8); ctx.restore();
      blitFrame(ctx, e, canvas.width, canvas.height); // V9 (1.3): o quadro do cache pode vir recortado
      drawn = dk;
      tag.textContent = `${DIRS[dir]} · ${an}`;
    }
    previewSound(t, def, an);
    raf = requestAnimationFrame(loop);
  }
  // sons da prévia (no ouvinte; o monstro está "na sua frente")
  function previewSound(t, def, an) {
    if (!S.sound || !app.horror?.playSlot || !app.audio?.unlocked) return;
    const look = { ...ensureRecipe().horror, height: S.d.height };
    const now = performance.now();
    const L = app.audio._listenerPos || [0, 1.6, 0];
    const pos = [L[0], L[1], L[2] - 2.5];
    if (S.anim === 'walk' || S.anim === 'run') {
      const gap = (S.anim === 'run' ? 0.28 : 0.55) * 1000;
      if (now - S.lastSnd > gap) { S.lastSnd = now; app.horror.playSlot(look, S.d.sfx, 'passo', { position: pos, volume: 0.8 }); if (autoSfx(look, 'arrasto') || S.d.sfx.arrasto.src !== 'auto') app.horror.playSlot(look, S.d.sfx, 'arrasto', { position: pos, volume: 0.6 }); }
    } else if (!S.oneShot && now - S.lastSnd > 4200) { S.lastSnd = now; app.horror.playSlot(look, S.d.sfx, Math.random() < 0.5 ? 'respiracao' : 'rosnado', { position: pos, volume: 0.7 }); }
    void t; void def; void an;
  }
  let drag = null;
  stage.addEventListener('pointerdown', e => { drag = { x: e.clientX, dir: S.dir }; S.auto = false; autoBtn.classList.remove('active'); stage.setPointerCapture(e.pointerId); stage.style.cursor = 'grabbing'; app.audio?.unlock?.(); });
  stage.addEventListener('pointermove', e => { if (!drag) return; const steps = Math.round((e.clientX - drag.x) / 45); S.dir = ((drag.dir - steps) % 8 + 8) % 8; });
  stage.addEventListener('pointerup', () => { drag = null; stage.style.cursor = ''; });
  const rot = d => { S.dir = ((S.dir + d) % 8 + 8) % 8; S.auto = false; autoBtn.classList.remove('active'); };
  const autoBtn = h('button.chip', { title: 'Girar sozinho', onclick: () => { S.auto = !S.auto; autoBtn.classList.toggle('active', S.auto); } }, '🔄');
  const animBtns = h('div.hx-row');
  const ANIM_BTNS = [['idle', '🧍 Parado'], ['walk', '🚶 Andar'], ['run', '🏃 Correr'], ['scream', '😱 Grito'], ['spasm', '🌀 Espasmo'], ['attack', '🩸 Ataque']];
  const paintAnimBtns = () => { clear(animBtns); for (const [v, l] of ANIM_BTNS) animBtns.append(h('button.chip' + ((S.oneShot ? S.oneShot.k : S.anim) === v ? '.active' : ''), { 'data-anim': v, onclick: () => playAnim(v) }, l)); };
  function playAnim(v) {
    app.audio?.unlock?.();
    S.t0 = performance.now(); S.lastSnd = 0;
    if (v === 'scream' || v === 'spasm' || v === 'attack') {
      const r = ensureRecipe();
      const an = v === 'scream' ? horrorAnimFor(r.horror, 'hx_scream') : v === 'spasm' ? 'hx_spasm' : horrorAnimFor(r.horror, 'attack');
      S.oneShot = { anim: an, k: v };
      if (S.sound && app.horror?.playSlot) { const L = app.audio?._listenerPos || [0, 1.6, 0]; app.horror.playSlot({ ...r.horror, height: S.d.height }, S.d.sfx, v === 'attack' ? 'rosnado' : 'grito', { position: [L[0], L[1], L[2] - 2.5] }); }
    } else { S.oneShot = null; S.anim = v; }
    paintAnimBtns();
  }
  paintAnimBtns();
  const sndBtn = h('button.chip.active', { title: 'Tocar os sons do monstro na prévia', onclick: () => { S.sound = !S.sound; sndBtn.classList.toggle('active', S.sound); app.audio?.unlock?.(); } }, '🔊');
  const nameInput = h('input', { type: 'text', value: S.d.name, placeholder: 'Nome do monstro', oninput: e => { S.d.name = e.target.value; } });

  // ------------------------------------------------ controles
  const field = (label, ...ch) => h('div.hx-f', h('div.hx-l', label), ...ch);
  const set = (k, v) => { S.d[k] = v; changed(); };
  function chips(label, list, get, onSet, { after } = {}) {
    const row = h('div.hx-row');
    const paint = () => { clear(row); const cur = get(); for (const [v, l] of list) row.append(h('button.chip' + (cur === v ? '.active' : ''), { 'data-v': String(v), onclick: () => { onSet(v); changed(); paint(); after?.(); } }, l)); };
    paint();
    return label ? field(label, row) : row;
  }
  const pick = (label, key, list, o) => chips(label, list, () => S.d[key], v => { S.d[key] = v; }, o);
  const toggle = (label, key) => chips(label, [[false, 'Não'], [true, 'Sim']], () => !!S.d[key], v => { S.d[key] = v; });
  function slider(label, key, min, max, step, fmt = v => Math.round(v * 100) + '%') {
    const out = h('span', fmt(S.d[key]));
    const inp = h('input', { type: 'range', min, max, step, value: S.d[key], 'data-k': key, oninput: e => { S.d[key] = +e.target.value; out.textContent = fmt(+e.target.value); changed(); } });
    return field(label, h('div.hx-range', inp, out));
  }
  function colors(label, palette, key, { none = false } = {}) {
    const row = h('div.hx-row');
    const paint = () => {
      clear(row);
      const cur = (S.d[key] || '').toLowerCase();
      if (none) row.append(h('button.hx-sw.none' + (!cur ? '.active' : ''), { title: 'Nenhum', onclick: () => { set(key, ''); paint(); } }));
      for (const c of palette) row.append(h('button.hx-sw' + (cur === c ? '.active' : ''), { title: c, style: { background: c }, onclick: () => { set(key, c); paint(); } }));
      row.append(h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#888888', style: { width: '30px', height: '24px', padding: 0, border: 'none', background: 'none' }, oninput: e => set(key, e.target.value), onchange: () => paint() }));
    };
    paint();
    return label ? field(label, row) : row;
  }
  // corpo base muda as proporções e o movimento padrão
  const setBody = v => {
    const B = BODY_DEF[v];
    Object.assign(S.d, { body: v, height: B.height, muscle: B.muscle, fat: B.weight, limbs: B.limbs ?? S.d.limbs, hunch: B.hunch ?? 0.15 });
    if (!B.noLegs) { S.d.idle = IDLES.some(x => x[0] === B.idle) ? B.idle : 'espasmos'; S.d.walk = WALKS.some(x => x[0] === B.walk) ? B.walk : 'quebrado'; S.d.run = RUNS.some(x => x[0] === B.run) ? B.run : 'frenetico'; }
    if (v === 'fantasma') { S.d.ghost = Math.max(S.d.ghost, 0.45); if (S.d.clothes === 'nenhuma' || S.d.clothes === 'trapos') S.d.clothes = 'vestido'; }
  };
  const renderStat = el => {
    clear(el);
    const m = horrorStats(S.d);
    el.append(h('div.hx-stat',
      h('div', h('b', m.name), ` — ${m.type}, ${m.size}, ${m.align}`),
      h('div', `CA ${m.ac} (${m.acNote}) · PV ${m.hp} · Deslocamento ${m.speed.andar} m${m.speed.escalada ? `, escalada ${m.speed.escalada} m` : ''}${m.speed.voo ? `, voo ${m.speed.voo} m` : ''}`),
      h('div', `FOR ${m.at.for} · DES ${m.at.des} · CON ${m.at.con} · INT ${m.at.int} · SAB ${m.at.sab} · CAR ${m.at.car}`),
      h('div', `${m.senses} · ND ${m.nd}${S.d.nd ? '' : ' (automático)'}`),
      h('div', { style: { marginTop: '4px' } }, h('b', 'Ataques: '), m.attacks.map(a => `${a[0]} +${a[1]} (${a[2]} ${a[3]})`).join(' · ')),
      ...[...m.traits, ...m.actions].map(([n, d]) => h('div', h('b', n + '. '), d))));
  };
  const statBox = h('div');
  const SFX_OPTS = () => {
    const assets = (st.state?.assets || []).filter(a => a.type === 'audio');
    return [
      ['auto', null], ['none', '— Nenhum'],
      ...SYNTHS.map(([k, l]) => ['synth:' + k, '🧟 ' + l]),
      ...GAME_SOUNDS.map(g => ['game:' + g.name, '🎲 ' + g.label]),
      ...assets.map(a => ['file:' + a.url, '🎵 ' + (a.name || a.url.split('/').pop())]),
    ];
  };
  function sfxSlot(slot, label) {
    const box = h('div.hx-slot');
    const paint = () => {
      clear(box);
      const c = S.d.sfx[slot];
      const auto = autoSfx({ ...S.d }, slot);
      const sel = h('select', { 'data-slot': slot, onchange: e => { c.src = e.target.value; delete c.name; paint(); } });
      let found = false;
      for (const [v, l] of SFX_OPTS()) { const lab = v === 'auto' ? `⚙️ Automático (${auto ? SYNTHS.find(s => s[0] === auto)?.[1] : 'nenhum'})` : l; if (v === c.src) found = true; sel.append(h('option', { value: v, selected: v === c.src }, lab)); }
      if (!found && c.src.startsWith('file:')) sel.append(h('option', { value: c.src, selected: true }, '📁 ' + (c.name || c.src.split('/').pop())));
      const test = h('button.mini', { title: 'Ouvir', 'data-test': slot, onclick: () => { app.audio?.unlock?.(); const L = app.audio?._listenerPos || [0, 1.6, 0]; app.horror?.playSlot?.({ ...ensureRecipe().horror, height: S.d.height }, S.d.sfx, slot, { position: [L[0] + 1, L[1], L[2] - 2] }); } }, '▶');
      const file = h('input', { type: 'file', accept: 'audio/*,.mp3,.ogg,.wav,.m4a,.webm,.flac', style: { display: 'none' }, 'data-file': slot, onchange: async e => {
        const f = e.target.files?.[0]; if (!f) return;
        try { app.toast?.(`Enviando ${f.name}…`, 'info', 1500); const up = await app.uploadFile(f); c.src = 'file:' + up.url; c.name = f.name.slice(0, 80); app.toast?.(`🔊 ${label}: ${f.name}`, 'ok'); paint(); }
        catch (err) { app.toast?.('Falha ao enviar: ' + err.message, 'error'); }
      } });
      const imp = h('button.mini', { title: 'Importar um arquivo de áudio', onclick: () => file.click() }, '📁 Importar');
      const lib = h('button.mini', { title: 'Escolher um áudio já enviado na mesa', onclick: async () => { const url = await pickAssetDialog(app, 'audio'); if (url) { c.src = 'file:' + url; c.name = url.split('/').pop(); paint(); } } }, '🗂️');
      const vol = h('input', { type: 'range', min: 0, max: 2, step: 0.05, value: c.vol, oninput: e => { c.vol = +e.target.value; vo.textContent = Math.round(c.vol * 100) + '%'; } });
      const vo = h('span', Math.round(c.vol * 100) + '%');
      const rate = h('input', { type: 'range', min: 0.4, max: 2.5, step: 0.05, value: c.rate, oninput: e => { c.rate = +e.target.value; ro.textContent = c.rate.toFixed(2) + '×'; } });
      const ro = h('span', c.rate.toFixed(2) + '×');
      box.append(h('div.hx-l', h('b', label)), h('div.hx-row', sel, test, imp, lib, file), h('div.hx-two', field('Volume', h('div.hx-range', vol, vo)), field('Tom / velocidade', h('div.hx-range', rate, ro))));
    };
    paint();
    return box;
  }
  const presetsBox = h('div');
  function renderPresets() {
    clear(presetsBox);
    const saved = app.horror?.designs?.() || [];
    const card = (d, blurb, saved) => {
      const c = h('canvas', { width: 108, height: 150 });
      app.horror?.thumb?.(d, c);
      return h('div.hx-card', { 'data-preset': d.id || '' }, c, h('div.grow', h('div', d.name), h('div.sub', blurb || `${BODIES.find(b => b[0] === d.body)?.[1] || ''} · ${d.height.toFixed(1)} m`)),
        h('button.mini', { onclick: () => load(d) }, 'Usar'),
        saved ? h('button.mini', { title: 'Excluir da mesa', onclick: async () => { if (await confirm(`Excluir "${d.name}"?`)) app.horror.remove(d.id).then(renderPresets).catch(e => app.toast(e.message, 'error')); } }, '🗑') : null);
    };
    if (saved.length) { presetsBox.append(h('div.hx-h', `Salvos nesta mesa (${saved.length})`)); for (const d of saved) presetsBox.append(card(d, null, true)); }
    presetsBox.append(h('div.hx-h', 'Criaturas prontas'));
    for (const p of [...PRESETS, ...WAR_CREATURE_PRESETS, ...FACTION_CREATURE_PRESETS]) presetsBox.append(card(p.design, p.blurb, false)); // V8 W2 (H): criaturas de guerra
  }
  const TABS = [
    { icon: '🧬', label: 'Corpo', render: p => p.append(
      chips('Corpo base', BODIES, () => S.d.body, setBody, { after: rerender }),
      h('div.hx-two',
        slider('Altura', 'height', 0.6, 5, 0.05, v => (+v).toFixed(2) + ' m'),
        slider('Músculos', 'muscle', 0, 1, 0.01), slider('Gordura / inchaço', 'fat', 0, 1, 0.01),
        slider('Braços compridos demais', 'limbs', 0, 1, 0.01), slider('Corcunda', 'hunch', 0, 1, 0.01), slider('Pescoço esticado', 'neck', 0, 1, 0.01)),
      toggle('Corpo feminino', 'fem'),
      h('div.hx-note', '🕷️ Aracnídeo, serpente, massa e fantasma trocam as pernas por patas, cauda, carne ou mortalha (com animações próprias). O rastejante anda de quatro.')) },
    { icon: '🦴', label: 'Partes', render: p => p.append(
      chips('Braços', [[2, '2'], [4, '4'], [6, '6']], () => S.d.arms, v => { S.d.arms = v; }),
      pick('Cabeça', 'head', HEADS), pick('Olhos', 'eyes', EYES), pick('Boca', 'mouth', MOUTHS), pick('Cabelo', 'hair', HAIRS),
      h('div.hx-two', toggle('Garras', 'claws'), toggle('Costelas expostas', 'ribs'), toggle('Pele costurada', 'stitches'), toggle('Espinhos de osso', 'spikes'), toggle('Boca na barriga', 'bellyMouth'), toggle('Placas dorsais (quitina)', 'plates'), toggle('Lâminas orgânicas', 'blades')),
      slider('Tentáculos', 'tentacles', 0, 6, 1, v => String(v)), pick('Asas', 'wings', WINGS)) },
    { icon: '⛓️', label: 'Arma', render: p => p.append(
      pick('Arma gigante (mão direita)', 'weapon', WEAPONS), toggle('Arrasta a arma no chão ao andar', 'drag'),
      slider('Correntes arrastando', 'chains', 0, 3, 1, v => String(v)),
      h('div.hx-note', '⛓️ Arma e correntes arrastadas fazem barulho a cada passo (aba 🔊 Sons → Arrasto) — o monstro não consegue se esconder.')) },
    { icon: '🎨', label: 'Pele', render: p => p.append(
      colors('Cor da pele', PALETTE, 'skin'), pick('Material', 'material', MATERIALS),
      slider('Sangue', 'blood', 0, 1, 0.01), colors('Brilho nos olhos', ['#ff2a1a', '#ffb020', '#7aff60', '#60c8ff', '#e060ff', '#ffffff'], 'glow', { none: true }),
      slider('Translucidez fantasmagórica (no mapa)', 'ghost', 0, 1, 0.01), pick('Roupa', 'clothes', CLOTHES)) },
    { icon: '🏃', label: 'Movimento', render: p => p.append(
      pick('Parado', 'idle', IDLES), pick('Andar', 'walk', WALKS), pick('Correr', 'run', RUNS), pick('Expressão exagerada', 'face', FACES),
      h('div.hx-note', 'Corpos sem pernas (aracnídeo, serpente, massa, fantasma) usam as próprias animações. Grito, espasmo e ataque também podem ser disparados no mapa (botão direito no monstro).')) },
    { icon: '🔊', label: 'Sons', render: p => { p.append(h('div.hx-note', 'Cada som pode ser o automático do corpo, uma síntese de terror, outro som do jogo, um áudio da mesa ou um arquivo importado. As sínteses também aparecem no 🔊 Sons do mestre (categoria 🧟 Monstros de terror).')); for (const [k, l] of SFX_SLOTS) p.append(sfxSlot(k, l)); } },
    { icon: '📜', label: 'Ficha', render: p => { p.append(slider('Ameaça (ND; 0 = automático)', 'nd', 0, 20, 0.25, v => (+v ? String(+v) : `auto (${autoNd(S.d)})`)), field('Notas do mestre (vão para a ficha)', h('textarea', { rows: 3, style: { width: '100%' }, oninput: e => { S.d.notes = e.target.value; } }, S.d.notes || '')), statBox); renderStat(statBox); }, onShow: () => renderStat(statBox) },
    { icon: '📚', label: 'Presets', render: p => { p.append(presetsBox); renderPresets(); }, onShow: () => renderPresets() },
  ];
  const right = h('div.hx-right');
  let tabsEl = null;
  function rerender() { const i = S.tab; clear(right); tabsEl = tabs(TABS, i, k => { S.tab = k; }); right.append(tabsEl); }
  function load(d) { S.d = normalizeDesign(clone(d)); if (!opts.keepId && d.id && PRESET_IDS(d.id)) delete S.d.id; nameInput.value = S.d.name; changed(); rerender(); }
  const offDesigns = app.horror?.onDesigns?.(() => { if (TABS[S.tab]?.label === 'Presets') renderPresets(); });
  if (S.d.id && PRESET_IDS(S.d.id)) delete S.d.id; // editar um preset cria um monstro novo

  // ------------------------------------------------ ações
  const weird = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: S.weird, title: 'Do simples ao bizarro', style: { width: '80px' }, oninput: e => { S.weird = +e.target.value; } });
  const randBtn = h('button', { title: 'Monstro aleatório', onclick: () => { const d = randomDesign(Math.floor(Math.random() * 1e9), S.weird); load(d); } }, '🎲 Aleatório');
  const count = h('input', { type: 'number', min: 1, max: 30, value: 1, title: 'Quantos', style: { width: '52px' } });
  const saveBtn = h('button', { title: 'Salvar na mesa (só o mestre vê)', onclick: async () => {
    try { S.d.name = nameInput.value.trim() || S.d.name; const r = await app.horror.save(S.d); S.d.id = r.id; app.toast('💾 Monstro salvo na mesa.', 'ok'); renderPresets(); } catch (e) { app.toast(e.message, 'error'); }
  } }, '💾 Salvar');
  const spawn = async position => {
    S.d.name = nameInput.value.trim() || S.d.name;
    try {
      const ids = await app.horror.spawn(S.d, { position, count: Math.max(1, Math.min(30, +count.value || 1)) });
      app.toast(`🧟 ${ids.length} × ${S.d.name}`, 'ok');
      return ids;
    } catch (e) { app.toast(e.message, 'error'); return null; }
  };
  const createBtn = h('button.primary', { onclick: async () => { const ids = await spawn(opts.position || null); if (ids?.length) closeWindow(WIN); } }, '✅ Criar no mapa');
  const placeBtn = h('button', { title: 'Clicar no mapa para escolher o lugar', onclick: async () => { const p = await app.horror.pickPoint(); if (p) spawn(p); } }, '📍');

  const left = h('div.hx-left',
    stage,
    h('div.hx-row', h('button', { title: 'Girar', onclick: () => rot(-1) }, '⟲'), h('button', { title: 'Girar', onclick: () => rot(1) }, '⟳'), autoBtn, sndBtn, animBtns),
    h('div.hx-row', nameInput),
    h('div.hx-row', randBtn, h('span', { style: { fontSize: '11px', opacity: 0.7 } }, 'simples'), weird, h('span', { style: { fontSize: '11px', opacity: 0.7 } }, 'bizarro')),
    h('div.hx-actions', saveBtn, h('div.hx-row', { style: { flex: 'none' } }, count), createBtn, placeBtn, h('button', { onclick: () => closeWindow(WIN) }, 'Fechar')));
  rerender();
  openWindow(WIN, { title: '🧟 Criador de monstros de terror', content: h('div.hx', left, right), width: 1080, height: 790, onClose: () => { cancelAnimationFrame(raf); offDesigns?.(); } });
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(loop);
  return {
    get design() { return S.d; }, load, playAnim, setDir: d => { S.dir = d; S.auto = false; }, spawn, rerender,
    get frameReady() { return drawn !== ''; },
  };
}
