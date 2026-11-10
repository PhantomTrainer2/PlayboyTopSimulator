// Passos (pedido 31): ~20 amostras sintetizadas por piso (stepSynth.js), geradas aos poucos sob demanda,
// tocadas em 3D (oclusão/reverb do motor de áudio) sem repetição perceptível: sorteio sem repetir as últimas,
// tom, ganho, filtro e equalização aleatórios a cada passo, pé esquerdo/direito alternando, calçado do boneco
// (descalço, tênis, bota, salto, grevas). Modo de andar muda volume, brilho e alcance (furtivo quase não se ouve).
// Molhado são 3 coisas distintas: piso molhado (película fina), poça (respingo) e ESTAR molhado (roupa
// encharcada, raro e baixo). Andar dentro d'água (rio, lago) é outro banco (água rasa).
// O ritmo segue a animação do boneco (cruzamento das fases de apoio do ciclo) ou a passada pela velocidade.
import * as THREE from 'three';
import { renderVariant, BANK_INFO } from './stepSynth.js';
import { B } from './util.js';
import { getPrimitive } from '../engine/primitives.js';

const STORE = 'vtt:act:steps';
const F = {
  enabled: true, volume: 1,
  banks: new Map(),          // nome → { bufs: AudioBuffer[], gen, recent: [], busy }
  views: new WeakMap(),      // view → estado de cadência
  voices: 0, sr: 0, ctx: null,
  forceLand: false,
  stats: { played: 0, skipped: 0, layers: {} },
};
try { Object.assign(F, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { /* sem armazenamento */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ enabled: F.enabled, volume: F.volume })); } catch { } };

let ANIMS = null;
import('../characters/anims.js').then(m => { ANIMS = m.ANIMS || null; }).catch(() => { });
const GAIT_ANIMS = new Set(['walk', 'run', 'sneak', 'crouch_walk', 'drunk', 'carry']);

const HARD = new Set(['stone', 'tile', 'wood', 'metal']);
const PUDDLE_OK = new Set(['stone', 'dirt', 'grass', 'gravel', 'sand', 'mud']);
const ALIAS = { concrete: 'stone', asphalt: 'stone', cobble: 'stone', brick: 'stone', rock: 'stone', marble: 'tile', ceramic: 'tile', ice: 'tile', glass: 'tile', plank: 'wood', leaves: 'grass', moss: 'grass', soil: 'dirt', earth: 'dirt', rug: 'carpet', fabric: 'carpet' };
const NO_STEP_POSES = new Set(['swim', 'sit', 'sit_floor', 'lie', 'sleep', 'hidden', 'dead', 'drive', 'ride']);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const lrnd = (a, b) => a * Math.pow(b / a, Math.random());

// ---------------------------------------------------------------------------------------------- bancos
function genOne(name, b) {
  const data = renderVariant(name, b.gen++, F.sr);
  const buf = F.ctx.createBuffer(1, data.length, F.sr);
  buf.copyToChannel(data, 0);
  b.bufs.push(buf);
}
/** Banco pronto para uso: gera 2 amostras na hora (≈1 ms) e o resto em fatias de ≤4 ms fora do quadro. */
function bank(name) {
  let b = F.banks.get(name);
  if (!b) { b = { bufs: [], gen: 0, recent: [], busy: false }; F.banks.set(name, b); }
  const count = BANK_INFO[name]?.count || 12;
  if (b.gen < 2) { genOne(name, b); if (b.gen < count) genOne(name, b); }
  if (b.gen < count && !b.busy) {
    b.busy = true;
    const work = () => {
      if (!F.ctx) { b.busy = false; return; }
      const t0 = performance.now();
      while (b.gen < count && performance.now() - t0 < 4) genOne(name, b);
      if (b.gen < count) schedule(work); else b.busy = false;
    };
    schedule(work);
  }
  return b;
}
const schedule = fn => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 30));
/** Sorteia sem repetir as últimas (até 7) amostras. */
function pickBuf(b) {
  const n = b.bufs.length;
  if (n <= 1) return b.bufs[0];
  const keep = Math.min(7, n - 1);
  let i = 0;
  for (let k = 0; k < 16; k++) { i = Math.floor(Math.random() * n); if (!b.recent.includes(i)) break; }
  b.recent.push(i);
  while (b.recent.length > keep) b.recent.shift();
  return b.bufs[i];
}

// ---------------------------------------------------------------------------------------------- piso
let _hooksSrc = null, _hooksLen = -1, _hooksWrapped = null;
/** Superfície "seca" sob o ponto: roda os ganchos do núcleo ignorando os que trocam o piso por 'water' por causa
 *  de chão molhado/token encharcado (isso aqui é tratado à parte, como camadas). Água de verdade vem antes dos ganchos. */
export function rawSurface(app, x, y, z) {
  const sc = app.scenes;
  const hooks = sc.surfaceHooks || [];
  if (_hooksSrc !== hooks || _hooksLen !== hooks.length) {
    _hooksSrc = hooks; _hooksLen = hooks.length;
    _hooksWrapped = hooks.map(h => (a, b, c, cur) => { const r = h(a, b, c, cur); return r === 'water' ? null : r; });
  }
  sc.surfaceHooks = _hooksWrapped;
  let s;
  try { s = sc.surfaceTypeAt(x, y, z); } finally { sc.surfaceHooks = hooks; }
  // O núcleo dá prioridade ao campo `surface` da entidade, que o catálogo copia do padrão da primitiva: um "Piso"
  // de metal, carpete ou cerâmica soava como madeira. Se a entidade só tem o padrão, vale o material atingido.
  const ms = materialSurface(app, x, y, z);
  if (ms?.surf && ms.id) {
    const e = app.store.entity(ms.id);
    if (e?.surface && s === e.surface && ms.surf !== e.surface && getPrimitive(e.primitive)?.surface === e.surface) s = ms.surf;
  }
  return s;
}
const _rd = new THREE.Raycaster(), _od = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
function materialSurface(app, x, y, z) {
  const sc = app.scenes;
  _rd.set(_od.set(x, y + 0.6, z), _down); _rd.far = 2.5;
  for (const h of _rd.intersectObjects(sc.surfaces(null, [x, z]), true)) { // V7: só as superfícies sob o ponto
    if (h.object !== sc.ground && !sc.isVisibleObject(h.object)) continue;
    if (h.object === sc.ground || h.object === sc.mapPlane) return null;
    let o = h.object, surf = null, id = null;
    while (o) { const m = Array.isArray(o.material) ? o.material[0] : o.material; surf ||= o.userData?.surface || m?.userData?.surface || null; id ||= o.userData?.entityId; o = o.parent; }
    return { surf, id };
  }
  return null;
}

const _roof = new WeakMap();
const _rc = new THREE.Raycaster(), _o = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
/** Coberto (teto, telhado, andar de cima)? Usa o pacote D quando ele já calculou; senão um raio para cima (cache 2,5 s).
 *  Telhados escondidos pelo andar atual contam (o raio não exige visibilidade). */
export function sheltered(app, view, pos) {
  if (app.store.scene?.environment?.sky === false) return true;
  if (view && app.store.scene?.weather?.type === 'rain') {
    const w = app.water?.wetness?.(view);
    if (w && typeof w.sheltered === 'boolean') return w.sheltered;
  }
  const now = performance.now();
  const c = view && _roof.get(view);
  if (c && now - c.t < 2500 && Math.abs(c.x - pos[0]) + Math.abs(c.z - pos[2]) < 1.5) return c.v;
  let v = false;
  try {
    _o.set(pos[0], pos[1] + 1.9, pos[2]);
    _rc.set(_o, _up); _rc.far = 40;
    v = _rc.intersectObjects(app.scenes.surfaces(null, [pos[0], pos[2]]), true).some(h => h.object !== app.scenes.ground && h.object !== app.scenes.mapPlane);
  } catch { v = false; }
  if (view) _roof.set(view, { t: now, x: pos[0], z: pos[2], v });
  return v;
}

/** Classifica o passo: piso-base, água rasa, piso molhado, poça, encharcado, folhas. */
export function classify(app, view, pos) {
  const raw = rawSurface(app, pos[0], pos[1], pos[2]);
  let surface = ALIAS[raw] || (BANK_INFO[raw]?.kind === 'base' ? raw : 'stone');
  let wading = 0;
  if (raw === 'water') wading = 0.6;
  else {
    let s = null;
    try { s = app.water?.surfaceAt?.(pos[0], pos[2], { y: pos[1] }); } catch { s = null; }
    if (s && Number.isFinite(s.y) && s.y > pos[1] + 0.02 && (s.depth ?? 1) > 0.02) wading = clamp((s.y - pos[1]) / 0.6, 0.2, 1);
  }
  if (wading) surface = 'water';
  let ground = 0, puddle = 0;
  const gc = app.groundCover;
  if (!wading && gc && (gc.wetAmount || 0) > 0.05 && surface !== 'snow') {
    if (!sheltered(app, view, pos)) {
      ground = gc.wetAmount;
      if (!app.water?.puddleAt && PUDDLE_OK.has(surface) && ground > 0.15) { try { puddle = gc.puddleAt(pos[0], pos[2]) || 0; } catch { puddle = 0; } }
    }
  }
  // poças de verdade (pacote D): as da chuva, só ao ar livre, e as que o mestre põe — mesmo sem chuva
  if (!wading && surface !== 'snow' && app.water?.puddleAt) { try { puddle = app.water.puddleAt(pos[0], pos[2]) || 0; } catch { puddle = 0; } }
  let soaked = 0;
  if (view) {
    try { soaked = app.water?.wetness?.(view)?.wet ?? 0; } catch { soaked = 0; }
    if (!soaked && typeof view.e?.wet === 'number') soaked = view.e.wet;
  }
  const season = app.nature?.season?.();
  const leaves = (surface === 'grass' || surface === 'dirt') && typeof season === 'number' && season > 1.6 && season < 2.8;
  return { raw, surface, wading, ground, puddle, soaked, leaves };
}

// ---------------------------------------------------------------------------------------------- calçado
function shoesOf(e) {
  const pick = c => { const s = c?.shoes; return Array.isArray(s) ? s[0] : typeof s === 'object' ? s?.id : s; };
  const id = pick(e?.outfit?.clothes) || (e?.media?.type === 'doll' ? pick(e.media.recipe?.clothes) : null) || '';
  if (/barefoot|descal|none/i.test(id) && e?.media?.type === 'doll') return 'barefoot';
  if (/sabaton|greva|plate/i.test(id)) return 'metal';
  if (/heel|salto/i.test(id)) return 'heels';
  if (/sneaker|tenis|tênis|sandal|chinel|slipper/i.test(id)) return 'soft';
  return 'hard';
}

// ---------------------------------------------------------------------------------------------- tocar
const GAIT_P = {
  // volumes aferidos contra o passo antigo do núcleo (render offline): andar ≈ +1–2 dB, furtivo ≈ −7 dB
  sneak: { vol: 0.18, lp: [1700, 3000], atk: [0.022, 0.04], rate: [0.95, 1.02], ref: 0.6, max: 9 },
  walk: { vol: 0.42, lp: [5500, 11000], atk: [0, 0.004], rate: [0.94, 1.06], ref: 1, max: 24 },
  run: { vol: 0.6, lp: [9000, 16000], atk: [0, 0.002], rate: [0.96, 1.1], ref: 1.3, max: 34 },
  land: { vol: 0.7, lp: [8000, 14000], atk: [0, 0.001], rate: [0.9, 1.0], ref: 1.3, max: 34 },
};

function output(app, pos, vol, gp) {
  const audio = app.audio, ctx = audio.ctx || audio.context;
  if (typeof audio._oneShotOutput === 'function') {
    const L = audio._listenerPos || [0, 0, 0];
    const d = Math.hypot(pos[0] - L[0], pos[1] - L[1], pos[2] - L[2]);
    return audio._oneShotOutput({ position: pos, volume: vol, refDistance: gp.ref, maxDistance: gp.max, rolloff: 1.15, panningModel: d < 8 ? 'HRTF' : 'equalpower' }, { refDistance: 1, maxDistance: 25 });
  }
  const g = ctx.createGain(); g.gain.value = vol;
  const p = ctx.createPanner();
  p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = gp.ref; p.maxDistance = gp.max; p.rolloffFactor = 1.15;
  if (p.positionX) { p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2]; } else p.setPosition(...pos);
  g.connect(p); p.connect(audio.buses?.effects || ctx.destination);
  return { node: g, done: sec => setTimeout(() => { try { g.disconnect(); p.disconnect(); } catch { } }, sec * 1000 + 300) };
}

/** Uma camada (amostra) com tom/filtro/equalização aleatórios ligada à saída. */
function layer(ctx, out, name, t, gain, o) {
  // registro de sons do mestre (V5): arquivo próprio do piso/detalhe ("passos.<chave>"), volume, tom ou mudo
  const rec = F.au?.sfxAt ? F.au.sfxAt('passo', name) : null;
  if (rec && (rec.mute || rec.volume <= 0)) return 0;
  const fb = rec ? F.au.sfxBuffer(rec) : null;
  const buf = fb || pickBuf(bank(name));
  if (!buf) return 0;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const rate = clamp(rnd(o.rate[0], o.rate[1]) * (o.rateBias || 1), 0.7, 1.4) * (rec ? rec.rate : 1);
  src.playbackRate.value = rate;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 0.6;
  lp.frequency.value = clamp(lrnd(o.lp[0], o.lp[1]) * (o.lpMul || 1), 600, 18000);
  const pk = ctx.createBiquadFilter();
  pk.type = 'peaking'; pk.frequency.value = lrnd(300, 3500); pk.Q.value = rnd(0.7, 1.4); pk.gain.value = rnd(-4, 4);
  const g = ctx.createGain();
  const peak = gain * (BANK_INFO[name]?.gain ?? 0.5) * Math.pow(10, rnd(-1.6, 1.6) / 20) * (rec ? rec.volume : 1);
  const atk = o.atk ? rnd(o.atk[0], o.atk[1]) : 0;
  if (atk > 0.002) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + atk); }
  else g.gain.value = peak;
  src.connect(lp); lp.connect(pk); pk.connect(g); g.connect(out.node);
  src.start(t);
  F.stats.layers[name] = (F.stats.layers[name] || 0) + 1;
  return buf.duration / rate + (t - ctx.currentTime);
}

/**
 * Toca um passo. o: { gait: 'sneak'|'walk'|'run'|'land', foot, shoes, carry, drunk, h (altura), info: classify() }
 */
export function playFoot(app, view, pos, o) {
  const audio = app.audio, ctx = audio?.ctx || audio?.context;
  if (!F.enabled || !ctx || ctx.state !== 'running') return false;
  if (F.voices >= 18 || (audio._oneShots || 0) >= 44) { F.stats.skipped++; return false; }
  if (F.ctx !== ctx) { F.ctx = ctx; F.sr = ctx.sampleRate; F.banks.clear(); }
  const info = o.info || classify(app, view, pos);
  const gp = GAIT_P[o.gait] || GAIT_P.walk;
  const h = o.h || 1.7;
  const shoes = o.shoes || 'hard';
  const hard = HARD.has(info.surface);
  let vol = gp.vol * F.volume * clamp(Math.sqrt(h / 1.7), 0.6, 1.4) * (o.foot ? 0.93 : 1) * (o.carry ? 1.12 : 1);
  let lpMul = (o.foot ? 0.9 : 1) * (o.carry ? 0.85 : 1);
  if (shoes === 'barefoot') { lpMul *= hard ? 0.3 : 0.55; vol *= hard ? 0.55 : 0.8; }
  else if (shoes === 'soft') { lpMul *= 0.7; vol *= 0.85; }
  const rateBias = clamp(Math.pow(1.7 / h, 0.22), 0.85, 1.15);
  const L = { rate: gp.rate, lp: gp.lp, atk: gp.atk, lpMul, rateBias };
  const out = output(app, pos, vol, gp);
  F.voices++;
  const t = ctx.currentTime + 0.004;
  let dur = 0;
  const add = (name, tt, g, extra = {}) => { dur = Math.max(dur, layer(ctx, out, name, tt, g, { ...L, ...extra })); };
  let base = info.surface;
  // lama: terra/grama muito molhada às vezes vira lama (chupão)
  // lama: terra encharcada às vezes vira lama (chupão); grama segura mais (raízes) — só bem molhada
  if (base === 'dirt' && info.ground > 0.55 && Math.random() < Math.min(0.6, (info.ground - 0.55) * 1.8)) base = 'mud';
  else if (base === 'grass' && info.ground > 0.75 && Math.random() < Math.min(0.3, (info.ground - 0.75) * 1.2)) base = 'mud';
  let baseGain = 1;
  if (base === 'water') baseGain = 0.55 + 0.6 * (info.wading || 0.5);
  if (info.puddle > 0.5 && base !== 'water') baseGain = 0.55;
  if (base === 'sand' && info.ground > 0.3) L.lpMul *= 0.6; // areia molhada: mais abafada
  add(base, t, baseGain);
  if (o.gait === 'land') add(base, t + rnd(0.018, 0.035), 0.8);
  // poça (respingo) ≠ piso molhado (película) ≠ estar molhado (roupa)
  if (info.puddle > 0.5 && base !== 'water') add('puddle', t + 0.002, 0.7 + 0.5 * Math.min(1, (info.puddle - 0.5) * 2) * (o.gait === 'sneak' ? 0.6 : 1));
  else if (info.ground > 0.2 && base !== 'water' && base !== 'mud') {
    const k = Math.min(1, (info.ground - 0.2) / 0.6);
    if (hard || base === 'gravel') add('wetslap', t + 0.001, 0.45 + 0.75 * k);
    else if (base === 'grass' || base === 'dirt') add('wetslap', t + 0.001, 0.25 + 0.4 * k, { lpMul: lpMul * 0.45 });
  }
  if (info.soaked > 0.35 && Math.random() < 0.12 + 0.3 * info.soaked) add('soaked', t + rnd(0.03, 0.12), (0.6 + 0.6 * info.soaked) * (o.gait === 'sneak' ? 0.6 : 1));
  // detalhes do calçado e do jeito de andar
  if (shoes === 'heels' && hard) add('heelclick', t, o.gait === 'sneak' ? 0.4 : 1);
  if (shoes === 'metal') { if (Math.random() < 0.7) add('clank', t + rnd(0, 0.02), o.gait === 'sneak' ? 0.5 : 1); }
  if (shoes === 'soft' && (base === 'tile' || base === 'wood' || base === 'metal') && Math.random() < (o.gait === 'run' ? 0.12 : 0.04)) add('squeak', t + rnd(0.02, 0.07), 1);
  const scuffP = (o.gait === 'run' ? 0.18 : 0.02) + (o.drunk || 0) * 0.35;
  if ((hard || base === 'dirt' || base === 'sand' || base === 'gravel') && Math.random() < scuffP) add('scuff', t + rnd(0.0, 0.05), 1);
  if (base === 'wood' && Math.random() < 0.08) add('creak', t + rnd(0.02, 0.1), o.gait === 'sneak' ? 2.2 : 1); // rangido: no furtivo ele "aparece"
  if (info.leaves && Math.random() < 0.6) add('leaves', t, o.gait === 'sneak' ? 0.5 : 1);
  out.done(dur + 0.05);
  setTimeout(() => { F.voices = Math.max(0, F.voices - 1); }, (dur + 0.05) * 1000);
  F.stats.played++;
  return true;
}

// ---------------------------------------------------------------------------------------------- cadência
/** Modo de andar efetivo agora (o token pode estar correndo com Shift mesmo com gait 'walk'). */
export function effectiveGait(app, view, speed) {
  const e = view.e;
  if (e.pose === 'crouch') return 'sneak';
  const local = app.cameras?.mode === 'follow' && app.cameras.followTarget === view;
  const shift = local && app.keys?.isDown?.('move.run');
  if (e.gait === 'sneak' && !shift) return 'sneak';
  if (e.gait === 'run' || shift || speed > 4.4 || view.dragRun) return speed > 2.2 ? 'run' : 'walk';
  return 'walk';
}
function strideFor(gait, speed, h) {
  const k = Math.sqrt(clamp(h / 1.7, 0.4, 2.5));
  const base = gait === 'sneak' ? 0.42 + 0.22 * speed : gait === 'run' ? 0.7 + 0.16 * speed : 0.5 + 0.17 * speed;
  return clamp(base, 0.45, 2.2) * k;
}
const crossed = (a, b, x) => (b >= a ? a < x && x <= b : a < x || x <= b);
const LEFT_PH = 0.27, RIGHT_PH = 0.77;

function stateOf(v) {
  let S = F.views.get(v);
  if (!S) { S = { x: v.displayPos.x, z: v.displayPos.z, acc: 0, ph: null, anim: null, foot: false }; F.views.set(v, S); }
  return S;
}

function tick(app, dt) {
  const audio = app.audio, ctx = audio?.ctx || audio?.context;
  if (!F.enabled || !ctx || ctx.state !== 'running' || !app.store.state) return;
  if (F.ctx !== ctx) { F.ctx = ctx; F.sr = ctx.sampleRate; F.banks.clear(); }
  const Lp = audio._listenerPos || [app.engine.camera.position.x, app.engine.camera.position.y, app.engine.camera.position.z];
  for (const v of app.scenes.tokens()) {
    const S = stateOf(v), p = v.displayPos, e = v.e;
    const dx = p.x - S.x, dz = p.z - S.z;
    S.x = p.x; S.z = p.z;
    const d = Math.hypot(dx, dz);
    if (!v.root.visible || v.hovering || v.fall || e.vehicleId || e.mountId || e.climbing || B.carriers.has(e.id) || NO_STEP_POSES.has(e.pose || '') || d > 3 || B.jumps.has(e.id) || B.airborne?.has(e.id)) { S.acc = 0; S.ph = null; continue; }
    const speed = v.act?.speed ?? (dt > 0 ? d / dt : 0);
    const h = e.size?.[1] ?? 1.7;
    const gait = effectiveGait(app, v, speed);
    let fire = false;
    const ctl = v.custom?.controller;
    if (speed < 0.3) { S.acc = strideFor(gait, 1, h) * 0.55; S.ph = null; continue; }
    if (ANIMS && ctl && typeof ctl.clock === 'number' && GAIT_ANIMS.has(ctl.curAnim) && ANIMS[ctl.curAnim]?.loop) {
      const def = ANIMS[ctl.curAnim];
      const ph = (((ctl.clock * def.fps) / def.frames) % 1 + 1) % 1;
      if (S.anim === ctl.curAnim && S.ph != null) fire = crossed(S.ph, ph, LEFT_PH) || crossed(S.ph, ph, RIGHT_PH);
      else if (S.ph == null) fire = true; // primeiro passo ao começar a andar
      S.anim = ctl.curAnim; S.ph = ph; S.acc = 0;
    } else {
      S.anim = null; S.ph = null;
      S.acc += d;
      const st = strideFor(gait, speed, h);
      if (S.acc >= st) { S.acc = Math.min(S.acc - st, st * 0.5); fire = true; }
    }
    if (!fire) continue;
    const far = (p.x - Lp[0]) ** 2 + (p.y - Lp[1]) ** 2 + (p.z - Lp[2]) ** 2 > (gait === 'sneak' ? 14 : 42) ** 2;
    if (far) continue;
    S.foot = !S.foot;
    // pé esquerdo/direito: deslocado 12 cm para o lado
    const f = e.facing || 0, side = S.foot ? 0.12 : -0.12;
    const pos = [p.x - Math.sin(f) * side, p.y, p.z + Math.cos(f) * side];
    playFoot(app, v, pos, { gait, foot: S.foot, shoes: shoesOf(e), carry: !!e.carry?.id, drunk: e.drunk || 0, h });
    app.scenes.emit?.('actions.step', { view: v, gait });
  }
}

/** Uma amostra solta de um banco (ex.: 'scuff' das mãos na escalada), posicionada. */
export function playLayerAt(app, pos, name, gain = 1, gait = 'walk') {
  const audio = app.audio, ctx = audio?.ctx || audio?.context;
  if (!F.enabled || !ctx || ctx.state !== 'running' || F.voices >= 18) return false;
  if (F.ctx !== ctx) { F.ctx = ctx; F.sr = ctx.sampleRate; F.banks.clear(); }
  const gp = GAIT_P[gait] || GAIT_P.walk;
  const out = output(app, pos, gp.vol * F.volume, gp);
  F.voices++;
  const dur = layer(ctx, out, name, ctx.currentTime + 0.004, gain, { rate: gp.rate, lp: gp.lp, atk: gp.atk });
  out.done(dur + 0.05);
  setTimeout(() => { F.voices = Math.max(0, F.voices - 1); }, (dur + 0.05) * 1000);
  return true;
}

/** Passo de pouso (pulo, queda): os dois pés quase juntos. */
export function playLanding(app, view, pos, strength = 1) {
  const e = view?.e;
  return playFoot(app, view, pos, { gait: 'land', shoes: shoesOf(e), h: e?.size?.[1] ?? 1.7, carry: !!e?.carry?.id, info: null, foot: false, drunk: 0, strength });
}

// ---------------------------------------------------------------------------------------------- instalação
export function installFootsteps(app) {
  F.au = app.audio; // registro de sons do mestre (V5)
  // o núcleo chama os tratadores no ritmo dele (0,8 m): nós tocamos no nosso ritmo — exceto pousos
  app.scenes.stepHandlers?.push(({ view, position }) => {
    if (!F.enabled || !view || view.e?.kind !== 'token') return false;
    const land = F.forceLand || position === view.e.position;
    if (land) playLanding(app, view, position);
    return true;
  });
  // o modo ação (F) chama playFootstep sem superfície a cada 0,75 m: com os passos novos ativos, quem toca é a cadência
  const audio = app.audio;
  if (audio && typeof audio.playFootstep === 'function' && !audio._actStepsPatched) {
    const orig = audio.playFootstep.bind(audio);
    audio.playFootstep = (position, opts = {}) => {
      if (F.enabled && position && !opts?.surface) {
        for (const v of app.scenes.tokens()) if (Math.hypot(v.displayPos.x - position[0], v.displayPos.z - position[2]) < 0.9) return undefined;
      }
      return orig(position, opts);
    };
    audio._actStepsPatched = true;
  }
  app.frameHooks.push(dt => tick(app, dt));
  // pré-aquece os pisos mais comuns depois que o áudio destrava
  const warm = () => {
    const ctx = app.audio?.ctx || app.audio?.context;
    if (!ctx || ctx.state !== 'running') return setTimeout(warm, 1500);
    F.ctx = ctx; F.sr = ctx.sampleRate;
    const order = ['stone', 'wood', 'grass', 'dirt', 'tile', 'carpet'];
    let i = 0;
    const next = () => { if (i < order.length) { bank(order[i++]); setTimeout(next, 600); } };
    next();
  };
  setTimeout(warm, 2500);

  app.settingsSections.push({
    title: '👣 Passos',
    render(el) {
      const mk = (tag, css, txt) => { const x = document.createElement(tag); if (css) x.style.cssText = css; if (txt) x.textContent = txt; return x; };
      const row = mk('label', 'display:flex;gap:8px;align-items:center;margin:4px 0');
      const cb = mk('input'); cb.type = 'checkbox'; cb.checked = F.enabled;
      cb.onchange = () => { F.enabled = cb.checked; save(); };
      row.append(cb, mk('span', '', 'Passos variados por piso (≈20 sons por superfície, molhado, poças, calçado)'));
      const row2 = mk('label', 'display:flex;gap:8px;align-items:center;margin:4px 0');
      const vol = mk('input'); vol.type = 'range'; vol.min = 0; vol.max = 2; vol.step = 0.05; vol.value = F.volume; vol.style.flex = '1';
      vol.oninput = () => { F.volume = +vol.value; save(); };
      row2.append(mk('span', 'flex:0 0 140px', 'Volume dos passos'), vol);
      const row3 = mk('div', 'display:flex;flex-wrap:wrap;gap:4px;margin-top:6px');
      const LABEL = { stone: 'Pedra', tile: 'Piso', wood: 'Madeira', metal: 'Metal', carpet: 'Carpete', grass: 'Grama', dirt: 'Terra', gravel: 'Cascalho', sand: 'Areia', snow: 'Neve', water: 'Água rasa', mud: 'Lama' };
      for (const [k, l] of Object.entries(LABEL)) {
        const b = mk('button', 'font-size:11px;padding:2px 6px', '▶ ' + l);
        b.onclick = () => demo(app, k);
        row3.append(b);
      }
      el.append(row, row2, mk('div', 'font-size:12px;opacity:.7;margin-top:6px', 'Ouvir uma caminhada em cada piso:'), row3);
    },
  });
}

/** Demonstração: 8 passos alternados perto do ouvinte. */
export function demo(app, surface, { gait = 'walk', wet = null } = {}) {
  const L = app.audio?._listenerPos || [0, 0, 0];
  const gap = gait === 'run' ? 0.32 : gait === 'sneak' ? 0.62 : 0.45;
  for (let i = 0; i < 8; i++) {
    setTimeout(() => playFoot(app, null, [L[0] + 1.2, L[1] - 1.5, L[2] + (i % 2 ? 0.12 : -0.12)], {
      gait, foot: !!(i % 2), shoes: 'hard', h: 1.7,
      info: { surface, raw: surface, wading: surface === 'water' ? 0.6 : 0, ground: wet?.ground || 0, puddle: wet?.puddle || 0, soaked: wet?.soaked || 0, leaves: false },
    }), i * gap * 1000);
  }
}

export const footsteps = F;
