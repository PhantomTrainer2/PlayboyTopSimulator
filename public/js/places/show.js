// V5 (pacote P, item 103) — show de luzes da boate: moving heads, lasers, estrobo, globo espelhado, pista de LED,
// caixas de som com anel de LED e o painel do DJ. Tudo por MATERIAIS COMPARTILHADOS (cor/opacidade/textura de
// 16×16 mudam por quadro; nenhum shader troca) e cones aditivos baratos. Luzes de verdade: só as que o gerador
// criou (entidades 'light' com `show: 'stage'|'house'`) — muda cor e o multiplicador `userData.dim`, nunca a
// contagem (o orçamento fixo de luzes do núcleo, `_padLights`, continua igual).
// Estado (mestre, pelo scene.update — o servidor exige mestre): scene.club = { on, mode, speed, bpm, sync,
//   strobe, lasers, heads, ball, colors[4], intensity, house }.
import * as THREE from 'three';
import { h, clear, openWindow, isWindowOpen, closeWindow } from '../ui/dom.js';

import { MODES, DEFAULT_CLUB, clubCfg } from './showCfg.js';
export { MODES, DEFAULT_CLUB, clubCfg };

// ------------------------------------------------------------------ estado global lido pelos objetos (sem alocar)
export const SHOW = {
  on: false, t: 0, beat: 0, beatN: 0, flash: 0, speed: 1, mode: 'balada', lasers: true, heads: true, ball: true, strobe: true, intensity: 1,
  cols: [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()], fixtures: 0, energy: 0,
};
const N = 16;
const DOT = () => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.userData.shared = true; return t;
};
const FADE = () => {
  const c = document.createElement('canvas'); c.width = 4; c.height = 128; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.75, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,1)');
  x.fillStyle = g; x.fillRect(0, 0, 4, 128); const t = new THREE.CanvasTexture(c); t.userData.shared = true; return t;
};
const M = {};
const add = (o) => ({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...o });
/** Materiais compartilhados (criados uma vez). slot 0..3 = cor da paleta. */
export const mats = {
  beam: i => (M['b' + i] ||= share(new THREE.MeshBasicMaterial(add({ map: (M.fade ||= FADE()), opacity: 0.32, color: '#ffffff' })))),
  laser: i => (M['l' + i] ||= share(new THREE.MeshBasicMaterial(add({ opacity: 0.9, color: '#00ff66' })))),
  spot: () => (M.spot ||= share(new THREE.PointsMaterial(add({ map: (M.dot ||= DOT()), size: 0.13, sizeAttenuation: true, opacity: 0.9, color: '#ffffff', side: THREE.FrontSide })))),
  lens: i => (M['n' + i] ||= share(new THREE.MeshBasicMaterial({ color: '#ffffff' }))),
  strobe: () => (M.st ||= share(new THREE.MeshBasicMaterial({ color: '#202020' }))),
  ring: () => (M.ring ||= share(new THREE.MeshBasicMaterial({ color: '#ff2fb0' }))),
  led: () => (M.led ||= share(new THREE.MeshBasicMaterial({ map: ledTexture(), color: '#ffffff' }))),
  // V7 (W2e): luz quente das prateleiras de garrafas (basic = não depende de luz; visível de noite, sem shader novo)
  shelf: () => (M.shelf ||= share(new THREE.MeshBasicMaterial({ color: '#ffb866' }))),
  // V7 (W2e): neblina baixa (manchas suaves, aditivas); a opacidade é atualizada por quadro, sem trocar shader
  fog: () => (M.fog ||= share(new THREE.MeshBasicMaterial(add({ map: (M.fogt ||= FOG()), opacity: 0, color: '#b49bff' })))),
};
const FOG = () => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.clearRect(0, 0, 128, 128);
  for (const [px, py, r] of [[64, 64, 60], [40, 58, 36], [88, 52, 34], [60, 92, 30]]) {
    const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c); t.userData.shared = true; return t;
};
function share(m) { m.userData.shared = true; return m; }
let LED = null, ledData = null;
export function ledTexture() {
  if (LED) return LED;
  ledData = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { ledData[i * 4] = ledData[i * 4 + 1] = ledData[i * 4 + 2] = 40; ledData[i * 4 + 3] = 255; }
  LED = new THREE.DataTexture(ledData, N, N, THREE.RGBAFormat);
  LED.magFilter = LED.minFilter = THREE.NearestFilter; LED.colorSpace = THREE.SRGBColorSpace; LED.needsUpdate = true; LED.userData.shared = true;
  return LED;
}
/** UV do centro do quadradinho (i, j) do LED (pista e painel do DJ). */
export const ledUV = (i, j) => [((i % N) + 0.5) / N, ((j % N) + 0.5) / N];

// ------------------------------------------------------------------ batida (música do mestre ou BPM)
let an = null, anBuf = null, avg = 0, lastBeat = 0, lastSignal = -99;
function musicEnergy(app, t) {
  const A = app.audio;
  if (!A?.ctx || !A.buses?.music) return -1;
  if (!an) {
    try { an = A.ctx.createAnalyser(); an.fftSize = 256; an.smoothingTimeConstant = 0.5; A.buses.music.connect(an); const z = A.ctx.createGain(); z.gain.value = 0; an.connect(z); z.connect(A.ctx.destination); anBuf = new Uint8Array(an.frequencyBinCount); }
    catch { an = false; }
  }
  if (!an) return -1;
  an.getByteFrequencyData(anBuf);
  let s = 0; for (let i = 1; i < 7; i++) s += anBuf[i];
  const e = s / (6 * 255);
  if (e > 0.02) lastSignal = t;
  return t - lastSignal < 2 ? e : -1;
}

// ------------------------------------------------------------------ atualização por quadro
const _c = new THREE.Color(), _h = {};
let ledAcc = 0, ledOff = false;
const tagged = { stage: [], house: [] };
export function setTaggedLights(list) { tagged.stage = list.filter(x => x.show === 'stage').map(x => x.id); tagged.house = list.filter(x => x.show === 'house').map(x => x.id); }

/** Chamado 1×/quadro pelo mod (só quando há objetos de show na cena). */
export function updateShow(app, dt, cfg) {
  const S = SHOW;
  S.on = !!cfg.on && cfg.mode !== 'off';
  S.mode = cfg.mode; S.speed = Math.max(0.1, Math.min(4, +cfg.speed || 1)); S.intensity = Math.max(0, Math.min(2, cfg.intensity ?? 1));
  S.lasers = cfg.lasers !== false; S.heads = cfg.heads !== false; S.ball = cfg.ball !== false; S.strobe = cfg.strobe !== false;
  S.t += dt * (S.on ? S.speed : 0.2);
  const t = performance.now() / 1000;
  // batida: música (graves) se houver e "sincronizar" estiver ligado; senão o BPM
  let beatNow = false;
  const e = S.on && cfg.sync ? musicEnergy(app, t) : -1;
  if (e >= 0) {
    avg = avg * 0.94 + e * 0.06; S.energy = e;
    if (e > avg * 1.25 && e > 0.08 && t - lastBeat > 0.22) beatNow = true;
  } else {
    S.energy = 0;
    const per = 60 / Math.max(40, Math.min(220, +cfg.bpm || 128));
    if (S.on && Math.floor(t / per) !== Math.floor((t - dt) / per)) beatNow = true;
  }
  if (beatNow) { lastBeat = t; S.beatN++; S.beat = 1; } else S.beat = Math.max(0, S.beat - dt * 4.5);
  const heavy = S.mode === 'balada' || S.mode === 'strobe';
  S.flash = S.on && S.strobe && heavy && (S.beatN % (S.mode === 'strobe' ? 1 : 4) === 0) && t - lastBeat < 0.07 ? 1 : (S.on && S.mode === 'strobe' && Math.sin(t * 40) > 0.6 ? 0.6 : 0);
  // paleta do quadro (arco-íris gira o matiz; uma cor = só a 1ª)
  for (let i = 0; i < 4; i++) {
    const c = S.cols[i];
    if (S.mode === 'arcoiris') c.setHSL((S.t * 0.12 + i * 0.25) % 1, 1, 0.55);
    else if (S.mode === 'mono') c.set(cfg.colors[0] || '#ff2fb0');
    else if (S.mode === 'chill') { c.set(cfg.colors[i % cfg.colors.length]); c.getHSL(_h); c.setHSL(_h.h, _h.s * 0.8, 0.45); }
    else c.set(cfg.colors[(i + (heavy ? S.beatN : Math.floor(S.t * 0.5))) % cfg.colors.length]);
  }
  const k = S.on ? S.intensity : 0;
  const pulse = S.mode === 'chill' ? 0.75 + Math.sin(S.t * 1.5) * 0.25 : 0.55 + S.beat * 0.45;
  for (let i = 0; i < 4; i++) {
    const b = mats.beam(i); b.color.copy(S.cols[i]).multiplyScalar(k * (S.heads ? 1 : 0) * (0.7 + S.beat * 0.6)); b.visible = k > 0 && S.heads && S.mode !== 'strobe';
    const l = mats.laser(i); l.color.copy(S.cols[(i + 1) % 4]).multiplyScalar(k * 3 * (S.lasers ? 1 : 0)); l.visible = k > 0 && S.lasers && (S.mode === 'balada' || S.mode === 'arcoiris' || S.mode === 'disco');
    mats.lens(i).color.copy(S.cols[i]).multiplyScalar(S.on ? 3 * k : 0.15);
  }
  // V7 (W2e): neblina baixa segue o show (só opacidade e visibilidade: nenhum material novo)
  const fog = mats.fog(); fog.opacity = S.on ? (0.16 + S.beat * 0.08) * Math.min(1, k) : 0; fog.visible = S.on && k > 0;
  fog.color.copy(S.cols[0]).lerp(_c.set('#ffffff'), 0.6);
  mats.strobe().color.setScalar(S.flash ? 12 * Math.max(0.3, k) : 0.08);
  mats.ring().color.copy(S.cols[0]).multiplyScalar(S.on ? (1.2 + S.beat * 3) * k : 0.2);
  const sp = mats.spot(); sp.color.setScalar(S.on && S.ball ? 1.6 * k : 0); sp.visible = S.on && S.ball;
  // pista e painel do DJ: 16×16 quadradinhos (≈ 30 atualizações/s)
  ledAcc += dt;
  if (ledAcc > 0.033 && (S.on || !ledOff)) {
    ledOff = !S.on;
    ledAcc = 0;
    const L = mats.led(); L.color.setScalar(S.on ? 1.6 * k + 0.2 : 0.35);
    const d = ledData;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let r = 0.06, gg = 0.06, bb = 0.08;
      if (S.on) {
        const cx = i - 7.5, cy = j - 7.5, rr = Math.sqrt(cx * cx + cy * cy);
        let f, ci;
        if (S.mode === 'chill') { f = 0.5 + 0.5 * Math.sin(rr * 0.6 - S.t * 2); ci = (i + j) % 4; }
        else if (S.mode === 'arcoiris') { _c.setHSL(((i + j) * 0.04 + S.t * 0.2) % 1, 1, 0.5); r = _c.r; gg = _c.g; bb = _c.b; f = 0.7 + 0.3 * Math.sin(S.t * 3 + i); ci = -1; }
        else if (S.mode === 'disco') { f = ((i + j + S.beatN) % 2) ? 1 : 0.15; ci = (Math.floor(i / 2) + Math.floor(j / 2) + S.beatN) % 4; }
        else if (S.mode === 'strobe') { f = S.flash ? 1 : 0.05; ci = 0; }
        else { const w = Math.sin(rr * 0.9 - S.t * 6); f = (w > 0.3 ? 1 : 0.1) * (0.6 + S.beat * 0.4); ci = Math.floor(rr * 0.5 + S.beatN) % 4; if (((i * 7 + j * 13 + S.beatN * 5) % 23) === 0) f = 1.4; }
        if (ci >= 0) { const c = S.cols[ci]; r = c.r; gg = c.g; bb = c.b; }
        r *= f; gg *= f; bb *= f;
      }
      const o = (j * N + i) * 4;
      d[o] = Math.min(255, r * 255) | 0; d[o + 1] = Math.min(255, gg * 255) | 0; d[o + 2] = Math.min(255, bb * 255) | 0;
    }
    LED.needsUpdate = true;
  }
  // luzes de verdade (as do gerador): cor + multiplicador; nunca cria/apaga luz
  for (let n = 0; n < tagged.stage.length; n++) {
    const L = app.scenes.view(tagged.stage[n])?.light;
    if (!L) continue;
    const u = L.userData;
    if (!u.showCol0) u.showCol0 = L.color.clone();
    if (S.on) { L.color.copy(S.cols[(n + S.beatN) % 4]); u.dim = (S.flash ? 2.2 : pulse) * k; u.showLit = true; }
    else if (u.showLit) { L.color.copy(u.showCol0); u.dim = 1; u.showLit = false; }
  }
  for (const id of tagged.house) {
    const L = app.scenes.view(id)?.light;
    if (!L) continue;
    const u = L.userData;
    if (S.on) { u.dim = Math.max(0, Math.min(1, cfg.house ?? 0.12)) + (S.flash ? 0.6 : 0); u.showLit = true; }
    else if (u.showLit) { u.dim = 1; u.showLit = false; }
  }
}

// ------------------------------------------------------------------ janela do mestre
export function openShowWindow(app) {
  const st = app.store;
  const wid = 'club-show';
  if (isWindowOpen(wid)) { closeWindow(wid); }
  const body = h('div.club-show', { style: { display: 'grid', gap: '8px', minWidth: '300px' } });
  let pend = null, tmr = null;
  const send = (patch, delay = 120) => {
    pend = { ...(pend || {}), ...patch };
    clearTimeout(tmr);
    tmr = setTimeout(() => { const cur = clubCfg(st.scene); const next = { ...cur, ...pend }; pend = null; st.updateScene(st.viewSceneId, { club: next }).catch(err => app.toast(err.message, 'error')); }, delay);
  };
  const render = () => {
    const c = clubCfg(st.scene);
    clear(body);
    const row = (label, el) => h('label.form-row', h('span.form-label', label), el);
    const chk = (key, label) => h('label', { style: { marginRight: '12px', whiteSpace: 'nowrap', display: 'inline-block' } }, h('input', { type: 'checkbox', checked: c[key] !== false, onchange: ev => send({ [key]: ev.target.checked }, 0) }), ' ', label);
    const slider = (key, min, max, step, fmt) => { const out = h('span.hint', fmt(c[key])); return h('span', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('input', { type: 'range', min, max, step, value: c[key], oninput: ev => { out.textContent = fmt(+ev.target.value); send({ [key]: +ev.target.value }); } }), out); };
    body.append(
      h('div.panel-toolbar', h('button' + (c.on ? '.primary' : ''), { onclick: () => send({ on: !c.on }, 0) }, c.on ? '⏹ Desligar o show' : '▶ Ligar o show'), h('span.hint', SHOW.energy > 0 ? '🎵 seguindo a música' : c.on ? `🥁 ${c.bpm} BPM` : 'desligado')),
      row('Modo', h('select', { onchange: ev => send({ mode: ev.target.value }, 0) }, MODES.map(([v, l]) => h('option', { value: v, selected: v === c.mode }, l)))),
      row('Cores', h('span', { style: { display: 'flex', gap: '4px' } }, c.colors.map((col, i) => h('input', { type: 'color', value: col, onchange: ev => { const cols = clubCfg(st.scene).colors.slice(); cols[i] = ev.target.value; send({ colors: cols }, 0); } })))),
      row('Velocidade', slider('speed', 0.25, 3, 0.05, v => `${(+v).toFixed(2)}×`)),
      row('BPM', slider('bpm', 60, 180, 1, v => `${v}`)),
      row('Intensidade', slider('intensity', 0, 2, 0.05, v => `${Math.round(v * 100)}%`)),
      row('Luz da casa', slider('house', 0, 1, 0.05, v => `${Math.round(v * 100)}%`)),
      h('div', chk('sync', '🎵 Sincronizar com a música'), chk('strobe', '⚡ Estrobo'), chk('lasers', '🟢 Lasers'), chk('heads', '🔦 Moving heads'), chk('ball', '🪩 Globo')),
      h('p.hint', 'Só o mestre muda o show (todos veem igual). Com "sincronizar", as luzes seguem os graves da música tocada na aba Áudio; sem música, seguem o BPM.'),
    );
  };
  const onScene = () => render();
  st.on('scene.updated', onScene);
  openWindow(wid, { title: '🪩 Show de luzes', content: body, width: 380, onClose: () => st.off('scene.updated', onScene) });
  render();
}
