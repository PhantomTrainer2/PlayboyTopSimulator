// V5 (pacote Q2) — sons da água e dos bombeiros: torneira (loop), enchendo o recipiente, água jogada (splash), jato da
// mangueira (loop), hidrante vazando (loop), sirene do caminhão de bombeiros (loop) e engate da mangueira. Sintetizados
// uma vez (loops escritos à mão com período exato; o resto em OfflineAudioContext → WAV em cache) e tocados em 3D pelo
// motor de áudio. Ids no registro editável (sounds/catalog.js, categoria "bombeiros"): o mestre troca por arquivo,
// muda volume/tom ou silencia na aba 🔊 Sons (playOneShot/addSpot com `sid`).
import { loopUrl as bathLoop } from '../bathroom/sounds.js';

const SR = 22050;
export const SFX = {
  tap: 'agua.torneira', fill: 'agua.encher', throw: 'agua.jogar', jet: 'bombeiros.jato', leak: 'bombeiros.hidrante',
  siren: 'bombeiros.sirene', couple: 'bombeiros.mangueira',
};

function wavUrl(d) {
  const n = d.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true);
  v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normalize(d, level) {
  let p = 0;
  for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i]));
  const k = p > 1e-4 ? level / p : 1;
  for (let i = 0; i < d.length; i++) d[i] *= k;
  return d;
}

// ---------------------------------------------------------------- de uma vez (OfflineAudioContext)
const ONE = {
  // garrafa/balde enchendo: ruído com a ressonância subindo (o "glug-glug" que fica agudo)
  fill: [2.2, ctx => {
    const out = ctx.destination, t = 0;
    const nb = ctx.createBuffer(1, SR * 3, SR), nd = nb.getChannelData(0), r = rng(31);
    for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = nb;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(1900, t + 2.0);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.9, t + 0.08); g.gain.setValueAtTime(0.9, t + 1.8); g.gain.linearRampToValueAtTime(0.0001, t + 2.15);
    src.connect(bp); bp.connect(g); g.connect(out); src.start(t);
    for (let k = 0; k < 16; k++) {
      const tt = 0.1 + k * 0.12 + r() * 0.04, f = 220 + k * 70;
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * 1.8, tt + 0.06);
      og.gain.setValueAtTime(0.0001, tt); og.gain.linearRampToValueAtTime(0.25, tt + 0.006); og.gain.exponentialRampToValueAtTime(0.0001, tt + 0.08);
      o.connect(og); og.connect(out); o.start(tt); o.stop(tt + 0.1);
    }
  }],
  // água jogada: chuá + respingos
  throw: [1.6, ctx => {
    const out = ctx.destination, r = rng(77);
    const nb = ctx.createBuffer(1, SR * 2, SR), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
    const burst = (t, dur, f, amp) => {
      const s = ctx.createBufferSource(); s.buffer = nb;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 0.8;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(bp); bp.connect(g); g.connect(out); s.start(t, r()); s.stop(t + dur + 0.02);
    };
    burst(0.0, 0.35, 900, 0.5); burst(0.25, 0.9, 1500, 0.9); burst(0.3, 0.6, 3200, 0.5);
    for (let k = 0; k < 12; k++) burst(0.45 + r() * 0.8, 0.08 + r() * 0.1, 2000 + r() * 3000, 0.18 + r() * 0.15);
  }],
  // engate da mangueira / registro: clique metálico + baque
  couple: [0.7, ctx => {
    const out = ctx.destination;
    const ping = (t, f, amp, dur) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02); };
    ping(0.02, 1850, 0.5, 0.18); ping(0.02, 2730, 0.3, 0.12); ping(0.16, 1400, 0.45, 0.25); ping(0.17, 3100, 0.2, 0.15);
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(130, 0.16); o.frequency.exponentialRampToValueAtTime(60, 0.3);
    g.gain.setValueAtTime(0.0001, 0.16); g.gain.linearRampToValueAtTime(0.7, 0.165); g.gain.exponentialRampToValueAtTime(0.0001, 0.34); o.connect(g); g.connect(out); o.start(0.16); o.stop(0.36);
  }],
};
const cache = new Map();
async function renderOne(name) {
  const [dur, fn] = ONE[name];
  const ctx = new OfflineAudioContext(1, Math.ceil(dur * SR), SR);
  fn(ctx);
  const b = await ctx.startRendering();
  const d = normalize(b.getChannelData(0), 0.9);
  const fo = Math.min(d.length, Math.floor(SR * 0.03));
  for (let i = 0; i < fo; i++) d[d.length - 1 - i] *= i / fo;
  return wavUrl(d);
}
export function oneUrl(name) {
  let p = cache.get(name);
  if (!p) { p = renderOne(name).catch(err => { console.warn('[bombeiros] som', name, err); cache.delete(name); return null; }); cache.set(name, p); }
  return p;
}
const NAME = { [SFX.fill]: 'fill', [SFX.throw]: 'throw', [SFX.couple]: 'couple' };
/** Toca um som de uma vez (id do registro) em 3D. */
export function playFw(app, sid, position, volume = 0.9) {
  const audio = app.audio;
  if (!audio?.ctx || audio.ctx.state !== 'running' || !NAME[sid]) return;
  oneUrl(NAME[sid]).then(url => { if (url) audio.playOneShot(url, { sid, position, volume, refDistance: 1.5, maxDistance: 30 }); });
}

// ---------------------------------------------------------------- loops (período exato, sem estalo na emenda)
const loops = new Map();
/** 'tap' (torneira), 'jet' (jato forte da mangueira), 'leak' (hidrante jorrando), 'siren' (sirene de bombeiros). */
export function loopUrl(kind) {
  if (kind === 'tap') return bathLoop('pee');
  if (kind === 'leak') return bathLoop('geyser');
  let u = loops.get(kind);
  if (u) return u;
  const TAU = Math.PI * 2;
  let d;
  if (kind === 'jet') {
    const n = 2 * SR, r = rng(5150), raw = new Float32Array(n);
    d = new Float32Array(n);
    for (let i = 0; i < n; i++) raw[i] = r() * 2 - 1;
    let lo = 0, lo2 = 0, hi = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
      lo += 0.5 * (raw[i] - lo); lo2 += 0.02 * (raw[i] - lo2); hi = raw[i] - lo;
      if (pass) d[i] = hi * 0.45 + (lo - lo2) * 0.8 + lo2 * 1.4 + 0.05 * Math.sin(TAU * 70 * i / SR) * (0.8 + 0.2 * Math.sin(TAU * 3 * i / SR));
    }
  } else {
    // sirene mecânica: sobe e desce (ciclo de 5 s), fundamental + harmônicos, fase contínua na emenda
    const T = 5, n = T * SR;
    d = new Float32Array(n);
    const f = new Float32Array(n);
    let total = 0;
    for (let i = 0; i < n; i++) { const t = i / n; const s = t < 0.62 ? Math.sin((t / 0.62) * Math.PI / 2) : Math.cos(((t - 0.62) / 0.38) * Math.PI / 2); f[i] = 420 + 980 * s * s; total += f[i] / SR; }
    const k = Math.round(total) / total;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      ph += TAU * f[i] * k / SR;
      d[i] = Math.sin(ph) * 0.62 + Math.sin(ph * 2) * 0.22 + Math.sin(ph * 3) * 0.12 + Math.sin(ph * 4) * 0.05;
    }
  }
  normalize(d, 0.62);
  u = wavUrl(d);
  loops.set(kind, u);
  return u;
}

/** Prévias da aba 🔊 Sons (app.sfxPreviews[id](original)). */
export function sfxPreviews(app) {
  const at = (dx = 1.2) => { const L = app.audio?._listenerPos || [0, 1.6, 0]; return [L[0] + dx, L[1], L[2]]; };
  const one = sid => original => { const run = fn => (original ? app.audio.sfxOriginal(fn) : fn()); oneUrl(NAME[sid]).then(url => url && run(() => app.audio.playOneShot(url, { sid: original ? null : sid, position: at(), volume: 0.9 }))); };
  const loop = (sid, kind) => original => {
    const id = '__sfx-pv-fw-' + kind;
    app.audio.addSpot(id, { url: loopUrl(kind), sid: original ? null : sid, position: at(1.5), loop: true, playing: true, volume: 0.6, refDistance: 1.5, maxDistance: 30 });
    setTimeout(() => app.audio.removeSpot(id), 5000);
  };
  return {
    [SFX.fill]: one(SFX.fill), [SFX.throw]: one(SFX.throw), [SFX.couple]: one(SFX.couple),
    [SFX.tap]: loop(SFX.tap, 'tap'), [SFX.jet]: loop(SFX.jet, 'jet'), [SFX.leak]: loop(SFX.leak, 'leak'), [SFX.siren]: loop(SFX.siren, 'siren'),
  };
}
