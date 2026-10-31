// V5 — pacote W (pedido 115): sons dos monstros de terror.
//  - Sínteses próprias (pisada pesada, corrente arrastando, lâmina raspando, rosnados, gritos, guincho, urro, respiração
//    rouca/molhada, lamento fantasma, sussurros, estalos de mandíbula, gorgolejo, escamas, carne, coração). Cada uma é
//    renderizada UMA vez (3 variações, OfflineAudioContext — audio.playRendered) e depois só toca o buffer em cache, na
//    cadeia 3D do motor (HRTF, oclusão, reverb da sala). Registradas no 🔊 Sons do mestre como "terror.<id>" (ns 'terror').
//  - Por monstro (projeto do criador): cada espaço (passos, arrasto, rosnado, grito, respiração, ambiente) escolhe 'auto',
//    nenhum, uma síntese daqui, "outro som do jogo" (sintetizados do motor e das classes) ou um arquivo importado (/assets/).
import { autoSfx, SYNTHS } from './spec.js';

const _noise = new WeakMap();
function noiseBuf(ctx) {
  let b = _noise.get(ctx);
  if (b) return b;
  const len = Math.floor(ctx.sampleRate * 2.5);
  b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  _noise.set(ctx, b);
  return b;
}
const _curves = new Map();
function drive(ctx, k = 20) {
  const ws = ctx.createWaveShaper();
  let c = _curves.get(k);
  if (!c) { c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); } _curves.set(k, c); }
  ws.curve = c;
  return ws;
}
function env(ctx, t, pts) { // pts: [[tempo, ganho], …] (exponencial)
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  for (const [dt, v] of pts) g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v), t + dt);
  return g;
}
function noise(ctx, dest, t, { len, type = 'bandpass', f0 = 1000, f1 = null, q = 1, gain = 0.5, attack = 0.005, at = 0, curve = null }) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx);
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t + at);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + at + len);
  const g = env(ctx, t + at, curve || [[attack, gain], [len, 0.0001]]);
  s.connect(f); f.connect(g); g.connect(dest);
  s.start(t + at, Math.random() * 1.5); s.stop(t + at + len + 0.05);
  return f;
}
function tone(ctx, dest, t, { len, type = 'sine', f0 = 200, f1 = null, gain = 0.4, at = 0, attack = 0.005, vib = 0, vibF = 6, curve = null }) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t + at);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + at + len);
  if (vib) { const l = ctx.createOscillator(); l.frequency.value = vibF; const lg = ctx.createGain(); lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t + at); l.stop(t + at + len + 0.05); }
  const g = env(ctx, t + at, curve || [[attack, gain], [len, 0.0001]]);
  o.connect(g); g.connect(dest);
  o.start(t + at); o.stop(t + at + len + 0.05);
  return o;
}
const R = (a, b) => a + Math.random() * (b - a);

/** Sínteses: fn(ctx, destino, t) → duração (s). Funcionam no OfflineAudioContext. */
export const SYNTH_FNS = {
  stomp(c, d, t) {
    tone(c, d, t, { len: 0.42, f0: 78, f1: 32, gain: 0.95 });
    tone(c, d, t, { len: 0.2, type: 'triangle', f0: 140, f1: 50, gain: 0.35 });
    noise(c, d, t, { len: 0.22, type: 'lowpass', f0: 700, f1: 120, q: 1.1, gain: 0.7, attack: 0.003 });
    for (let i = 0; i < 4; i++) noise(c, d, t, { at: 0.03 + i * R(0.02, 0.05), len: 0.03, type: 'highpass', f0: R(2000, 4000), q: 0.8, gain: 0.08 });
    return 0.6;
  },
  step(c, d, t) {
    noise(c, d, t, { len: 0.07, type: 'bandpass', f0: 900, q: 1.4, gain: 0.55, attack: 0.002 });
    noise(c, d, t, { at: 0.02, len: 0.16, type: 'bandpass', f0: 380, f1: 220, q: 3, gain: 0.3, attack: 0.01 });
    tone(c, d, t, { len: 0.09, f0: 110, f1: 60, gain: 0.25 });
    return 0.3;
  },
  skitter(c, d, t) {
    let at = 0;
    for (let i = 0; i < 7; i++) { noise(c, d, t, { at, len: 0.012, type: 'highpass', f0: R(2500, 5200), q: 1.5, gain: R(0.25, 0.5), attack: 0.001 }); at += R(0.025, 0.05); }
    return at + 0.1;
  },
  chain(c, d, t) {
    noise(c, d, t, { len: 0.75, type: 'bandpass', f0: 650, f1: 420, q: 1.2, gain: 0.22, attack: 0.05 });
    let at = 0;
    for (let i = 0; i < 9; i++) {
      at += R(0.03, 0.09);
      for (const f of [R(1700, 1900), R(2500, 2800), R(3600, 4100)]) tone(c, d, t, { at, len: R(0.08, 0.2), f0: f, gain: R(0.04, 0.09), attack: 0.001 });
      noise(c, d, t, { at, len: 0.02, type: 'highpass', f0: 3000, q: 1, gain: 0.18, attack: 0.001 });
    }
    return 0.85;
  },
  scrape(c, d, t) {
    const f = noise(c, d, t, { len: 1.0, type: 'bandpass', f0: 1600, f1: 900, q: 4, gain: 0.45, curve: [[0.08, 0.45], [0.6, 0.3], [1.0, 0.0001]] });
    const l = c.createOscillator(); l.frequency.value = 13; const lg = c.createGain(); lg.gain.value = 300; l.connect(lg); lg.connect(f.frequency); l.start(t); l.stop(t + 1.05);
    tone(c, d, t, { len: 0.9, f0: 3150, gain: 0.04, vib: 40, vibF: 9, curve: [[0.2, 0.05], [0.9, 0.0001]] });
    noise(c, d, t, { len: 0.9, type: 'lowpass', f0: 300, q: 0.7, gain: 0.2, attack: 0.05 });
    return 1.05;
  },
  growl(c, d, t) { return growlish(c, d, t, 88, 1.4, 0.55, 12); },
  growl_deep(c, d, t) { return growlish(c, d, t, 46, 2.1, 0.75, 30); },
  scream(c, d, t) {
    const out = c.createGain(); out.gain.value = 0.55;
    const ds = drive(c, 18); const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 240; ds.connect(hp); hp.connect(out); out.connect(d); // sem ronco grave: o grito fica rasgado e agudo
    const bus = c.createGain(); bus.gain.value = 1;
    for (const [f, q, g] of [[900, 6, 0.9], [1750, 7, 0.7], [2950, 8, 0.5]]) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const gg = c.createGain(); gg.gain.value = g; bus.connect(bp); bp.connect(gg); gg.connect(ds); }
    const len = 1.7;
    for (const [m, g] of [[1, 0.8], [1.035, 0.5], [0.5, 0.25]]) tone(c, bus, t, { len, type: 'sawtooth', f0: 410 * m, f1: 560 * m, gain: g, vib: 28 * m, vibF: 7.5, curve: [[0.12, g], [1.2, g * 0.8], [len, 0.0001]] });
    noise(c, ds, t, { len, type: 'bandpass', f0: 2400, q: 0.8, gain: 0.25, curve: [[0.1, 0.25], [1.3, 0.18], [len, 0.0001]] });
    return len + 0.1;
  },
  shriek(c, d, t) {
    const out = c.createGain(); out.gain.value = 0.4; out.connect(d);
    const am = c.createGain(); am.gain.value = 0; am.connect(out);
    const ring = c.createOscillator(); ring.frequency.value = 63; ring.connect(am.gain); ring.start(t); ring.stop(t + 1.05);
    tone(c, am, t, { len: 0.95, type: 'square', f0: 1100, f1: 1950, gain: 0.7, vib: 90, vibF: 18, curve: [[0.05, 0.7], [0.7, 0.6], [0.95, 0.0001]] });
    noise(c, out, t, { len: 0.8, type: 'highpass', f0: 3500, q: 0.7, gain: 0.15 });
    return 1.05;
  },
  roar(c, d, t) {
    const len = 2.2;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(300, t); lp.frequency.exponentialRampToValueAtTime(1300, t + 0.5); lp.frequency.exponentialRampToValueAtTime(380, t + len);
    const ds = drive(c, 25); lp.connect(ds); const g = c.createGain(); g.gain.value = 0.6; ds.connect(g); g.connect(d);
    for (const [f, gg] of [[68, 0.9], [137, 0.6], [205, 0.3]]) tone(c, lp, t, { len, type: 'sawtooth', f0: f, f1: f * 0.8, gain: gg, vib: f * 0.12, vibF: 23, curve: [[0.25, gg], [1.5, gg * 0.85], [len, 0.0001]] });
    noise(c, lp, t, { len, type: 'bandpass', f0: 500, q: 0.6, gain: 0.7, curve: [[0.2, 0.7], [1.6, 0.5], [len, 0.0001]] });
    return len + 0.1;
  },
  breath(c, d, t) {
    noise(c, d, t, { len: 0.95, type: 'bandpass', f0: 900, f1: 1300, q: 1.1, gain: 0.32, curve: [[0.6, 0.32], [0.95, 0.0001]] });
    tone(c, d, t, { len: 0.9, type: 'sawtooth', f0: 70, gain: 0.05, vib: 6, vibF: 30, curve: [[0.5, 0.05], [0.9, 0.0001]] });
    noise(c, d, t, { at: 1.05, len: 1.1, type: 'bandpass', f0: 1400, f1: 700, q: 1, gain: 0.38, curve: [[0.12, 0.38], [1.1, 0.0001]] });
    tone(c, d, t, { at: 1.05, len: 1.0, type: 'sawtooth', f0: 62, gain: 0.08, vib: 8, vibF: 34, curve: [[0.1, 0.08], [1.0, 0.0001]] });
    return 2.25;
  },
  breath_wet(c, d, t) {
    const dur = SYNTH_FNS.breath(c, d, t);
    for (let i = 0; i < 14; i++) tone(c, d, t, { at: R(0.1, 2.0), len: R(0.02, 0.05), f0: R(180, 520), f1: R(500, 900), gain: R(0.05, 0.12), attack: 0.002 });
    return dur;
  },
  wail(c, d, t) {
    const len = 3.0;
    const dl = c.createDelay(1); dl.delayTime.value = 0.27; const fb = c.createGain(); fb.gain.value = 0.45; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    const out = c.createGain(); out.gain.value = 0.5; out.connect(d); out.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); fb.connect(d);
    tone(c, out, t, { len, f0: 640, f1: 360, gain: 0.5, vib: 38, vibF: 5, curve: [[0.6, 0.5], [2.2, 0.4], [len, 0.0001]] });
    tone(c, out, t, { len, f0: 960, f1: 545, gain: 0.18, vib: 50, vibF: 5.4, curve: [[0.8, 0.18], [2.4, 0.12], [len, 0.0001]] });
    noise(c, out, t, { len, type: 'highpass', f0: 3000, q: 0.5, gain: 0.08, curve: [[0.8, 0.08], [len, 0.0001]] });
    return len + 1.2;
  },
  whisper(c, d, t) {
    let at = 0;
    for (let i = 0; i < 9; i++) { const l = R(0.08, 0.22); noise(c, d, t, { at, len: l, type: 'bandpass', f0: R(1800, 4200), f1: R(1500, 5000), q: R(2, 5), gain: R(0.15, 0.32), attack: 0.02 }); at += l + R(0.02, 0.15); }
    return at + 0.2;
  },
  clicks(c, d, t) {
    let at = 0;
    for (let i = 0; i < 12; i++) { noise(c, d, t, { at, len: 0.015, type: 'bandpass', f0: R(900, 2100), q: 9, gain: R(0.5, 0.9), attack: 0.001 }); tone(c, d, t, { at, len: 0.03, f0: R(300, 600), gain: 0.08 }); at += i % 4 === 3 ? R(0.12, 0.2) : R(0.03, 0.06); }
    return at + 0.1;
  },
  gurgle(c, d, t) {
    noise(c, d, t, { len: 1.2, type: 'lowpass', f0: 420, q: 2, gain: 0.25, curve: [[0.2, 0.25], [1.2, 0.0001]] });
    for (let i = 0; i < 22; i++) tone(c, d, t, { at: R(0, 1.1), len: R(0.03, 0.07), f0: R(90, 300), f1: R(250, 520), gain: R(0.08, 0.2), attack: 0.003 });
    return 1.3;
  },
  slither(c, d, t) {
    noise(c, d, t, { len: 0.9, type: 'bandpass', f0: 2600, f1: 1800, q: 0.7, gain: 0.3, curve: [[0.35, 0.3], [0.9, 0.0001]] });
    noise(c, d, t, { len: 0.8, type: 'lowpass', f0: 350, q: 0.7, gain: 0.15, attack: 0.1 });
    return 0.95;
  },
  squelch(c, d, t) {
    const f = noise(c, d, t, { len: 0.55, type: 'lowpass', f0: 600, f1: 250, q: 4, gain: 0.45, attack: 0.01 });
    const l = c.createOscillator(); l.frequency.value = 17; const lg = c.createGain(); lg.gain.value = 200; l.connect(lg); lg.connect(f.frequency); l.start(t); l.stop(t + 0.6);
    for (let i = 0; i < 5; i++) tone(c, d, t, { at: R(0, 0.4), len: 0.04, f0: R(150, 300), f1: R(80, 140), gain: 0.12 });
    return 0.65;
  },
  heartbeat(c, d, t) {
    tone(c, d, t, { len: 0.18, f0: 58, f1: 42, gain: 0.9 });
    noise(c, d, t, { len: 0.08, type: 'lowpass', f0: 180, q: 1, gain: 0.4 });
    tone(c, d, t, { at: 0.26, len: 0.16, f0: 52, f1: 38, gain: 0.7 });
    return 0.9;
  },
};
function growlish(c, d, t, f, len, g, mod) {
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = f * 7; lp.Q.value = 3;
  const ds = drive(c, 12); lp.connect(ds); const out = c.createGain(); out.gain.value = g; ds.connect(out); out.connect(d);
  const o = tone(c, lp, t, { len, type: 'sawtooth', f0: f, f1: f * 0.85, gain: 0.8, curve: [[0.3, 0.8], [len * 0.7, 0.65], [len, 0.0001]] });
  const l = c.createOscillator(); l.frequency.value = mod; const lg = c.createGain(); lg.gain.value = f * 0.25; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + len + 0.05);
  noise(c, lp, t, { len, type: 'bandpass', f0: f * 3.5, q: 1.5, gain: 0.5, curve: [[0.3, 0.5], [len, 0.0001]] });
  return len + 0.1;
}

export const SYNTH_IDS = SYNTHS.map(s => s[0]);
const DIST = { stomp: [3, 60], roar: [4, 70], scream: [3, 60], shriek: [3, 60], wail: [3, 55], growl_deep: [2.5, 45], chain: [2, 40], scrape: [2, 40] };

/** Toca uma síntese do terror (o mestre pode trocá-la no 🔊 Sons: ns 'terror'). opts: { position, volume, rate } */
export function playHorrorSynth(app, name, { position = null, volume = 1, rate = 1 } = {}) {
  const audio = app.audio;
  const fn = SYNTH_FNS[name];
  if (!audio?.playRendered || !fn) return false;
  if (!audio.ctx || audio.ctx.state !== 'running') return false;
  const [ref, max] = DIST[name] || [1.6, 30];
  const opts = { position: position || undefined, volume, bus: 'effects', refDistance: ref, maxDistance: max };
  const k = audio.sfxHook ? audio.sfxHook('terror', name, opts) : 1;
  if (!k) return true;
  audio.playRendered('terror:' + name, fn, { ...opts, volume: volume * k }, rate);
  return true;
}

/**
 * Toca um espaço de som de um monstro. look = recipe.horror (+ height) — para o som "auto"; cfg = token.horror.sfx.
 * opts: { position, volume, rate }
 */
export function playSlot(app, look, cfg, slot, opts = {}) {
  const c = cfg?.[slot] || { src: 'auto', vol: 1, rate: 1 };
  if (!c || c.src === 'none') return false;
  const volume = (opts.volume ?? 1) * (c.vol ?? 1), rate = (opts.rate ?? 1) * (c.rate ?? 1);
  const audio = app.audio;
  if (!audio?.ctx || audio.ctx.state !== 'running') return false;
  const position = opts.position || null;
  if (c.src === 'auto') { const n = autoSfx(look || {}, slot); return n ? playHorrorSynth(app, n, { position, volume, rate }) : false; }
  if (c.src.startsWith('synth:')) return playHorrorSynth(app, c.src.slice(6), { position, volume, rate });
  const [ref, max] = slot === 'grito' ? [3, 60] : slot === 'passo' || slot === 'arrasto' ? [2, 40] : [1.6, 30];
  const o = { position: position || undefined, volume, rate, bus: 'effects', refDistance: ref, maxDistance: max };
  if (c.src.startsWith('game:')) { audio.sfxRoute?.({ synth: c.src.slice(5), volume: 1, rate: 1 }, o); return true; }
  if (c.src.startsWith('file:')) { audio.sfxRoute?.({ url: c.src.slice(5), volume: 1, rate: 1 }, o); return true; }
  return false;
}
