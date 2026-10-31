// V5 (pacote Q1) — sons do banheiro: descarga, vaso entupido (gorgolejo/transbordando), desentupidor, "plop" (algo
// caindo na água do vaso), vômito, e os loops do xixi, do chuveiro e do jato do vaso quebrado. Sintetizados uma vez
// (OfflineAudioContext → WAV em cache; loops escritos à mão com período exato) e tocados em 3D pelo motor de áudio.
// Cada som tem id no registro editável (sounds/catalog.js, categoria "banheiro"): o mestre troca por arquivo, muda
// volume/tom ou silencia na aba 🔊 Sons (playOneShot/addSpot com `sid`).
const SR = 22050;
export const SFX = {
  flush: 'banheiro.descarga', clog: 'banheiro.entupido', plunge: 'banheiro.desentupidor', plop: 'banheiro.plop', vomit: 'banheiro.vomito',
  pee: 'banheiro.xixi', shower: 'banheiro.chuveiro', geyser: 'banheiro.jato',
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
function norm(d, level) {
  let p = 0;
  for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i]));
  const k = p > 1e-4 ? 0.92 * level / p : 1;
  for (let i = 0; i < d.length; i++) d[i] *= k;
  const fo = Math.min(d.length, Math.floor(SR * 0.03));
  for (let i = 0; i < fo; i++) d[d.length - 1 - i] *= i / fo;
  return d;
}
function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function kit(ctx, r) {
  const out = ctx.destination;
  const nb = ctx.createBuffer(1, SR * 2, SR), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
  const gain = (t, pts) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); for (const [dt, v] of pts) g.gain.linearRampToValueAtTime(Math.max(0.0001, v), t + dt); g.connect(out); return g; };
  const filt = (type, f, q, to) => { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; fl.connect(to); return fl; };
  const noise = (t, dur, to) => { const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(to); s.start(t, r() * 1.5); s.stop(t + dur + 0.02); return s; };
  const osc = (type, f, t, dur, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(to); o.start(t); o.stop(t + dur + 0.02); return o; };
  return {
    /** bolha: seno com a frequência subindo rápido (o "blub" da água) */
    bubble(t, f = 300, dur = 0.08, amp = 0.35) {
      const g = gain(t, [[0.005, amp], [dur, 0.0001]]);
      const o = osc('sine', f, t, dur, g); o.frequency.exponentialRampToValueAtTime(f * 2.4, t + dur);
    },
    /** "plop": gota grande caindo na água */
    plop(t, amp = 0.6) {
      const g = gain(t, [[0.004, amp], [0.18, 0.0001]]);
      const o = osc('sine', 700, t, 0.2, g); o.frequency.exponentialRampToValueAtTime(140, t + 0.12);
      noise(t, 0.12, filt('bandpass', 1800, 1.2, gain(t, [[0.003, amp * 0.5], [0.1, 0.0001]])));
    },
    /** água correndo: ruído filtrado com envelope */
    rush(t, dur, f0, f1, amp, pts) {
      const g = gain(t, pts || [[0.15, amp], [dur * 0.6, amp], [dur, 0.0001]]);
      const fl = filt('bandpass', f0, 0.7, g);
      fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
      noise(t, dur, fl);
    },
    click(t, f = 2200, amp = 0.5) { noise(t, 0.04, filt('bandpass', f, 4, gain(t, [[0.001, amp], [0.03, 0.0001]]))); },
    thump(t, f = 90, amp = 0.6) { const g = gain(t, [[0.005, amp], [0.14, 0.0001]]); const o = osc('sine', f, t, 0.15, g); o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.12); },
    /** voz rouca (ânsia): ruído com formantes + grave */
    retch(t, dur, amp = 0.5) {
      const g = gain(t, [[0.06, amp], [dur * 0.7, amp * 0.8], [dur, 0.0001]]);
      for (const [f, q] of [[550, 4], [1100, 5], [2400, 6]]) noise(t, dur, filt('bandpass', f, q, g));
      const gg = gain(t, [[0.05, amp * 0.6], [dur, 0.0001]]);
      const o = osc('sawtooth', 110, t, dur, filt('lowpass', 500, 1, gg)); o.frequency.linearRampToValueAtTime(80, t + dur);
    },
  };
}
const DEF = {
  flush: [3.4, 0.85, (k, r) => {
    k.click(0.02, 1800, 0.6); k.click(0.06, 3200, 0.3);
    k.rush(0.12, 2.2, 600, 1400, 0.55, [[0.25, 0.6], [1.0, 0.55], [2.2, 0.0001]]);
    for (let i = 0; i < 14; i++) k.bubble(0.9 + r() * 1.2, 180 + r() * 250, 0.07 + r() * 0.06, 0.25);
    k.rush(1.7, 1.6, 2500, 3200, 0.12, [[0.3, 0.14], [1.6, 0.0001]]); // enchendo a caixa
  }],
  clog: [3.0, 0.8, (k, r) => {
    for (let i = 0; i < 26; i++) k.bubble(0.05 + r() * 2.3, 90 + r() * 160, 0.09 + r() * 0.1, 0.35 + r() * 0.2);
    k.rush(0.6, 2.2, 300, 900, 0.3, [[0.5, 0.35], [1.4, 0.3], [2.2, 0.0001]]);
  }],
  plunge: [2.4, 0.8, (k, r) => {
    for (let i = 0; i < 3; i++) { const t = 0.1 + i * 0.75; k.thump(t, 85, 0.7); k.bubble(t + 0.1, 220 + r() * 80, 0.1, 0.35); k.click(t + 0.32, 900, 0.35); }
  }],
  plop: [0.5, 0.7, k => { k.plop(0.02); }],
  vomit: [2.6, 0.85, (k, r) => {
    k.retch(0.05, 0.55, 0.45); k.retch(0.85, 0.9, 0.6);
    k.rush(1.0, 0.9, 900, 400, 0.5, [[0.05, 0.55], [0.6, 0.35], [0.9, 0.0001]]);
    for (let i = 0; i < 10; i++) k.plop(1.2 + r() * 0.8, 0.15 + r() * 0.1);
  }],
};
const cache = new Map();
async function render(name) {
  const [dur, level, fn] = DEF[name];
  const ctx = new OfflineAudioContext(1, Math.ceil(dur * SR), SR);
  const r = rng(name.length * 7919 + name.charCodeAt(0));
  fn(kit(ctx, r), r);
  const b = await ctx.startRendering();
  return wavUrl(norm(b.getChannelData(0), level));
}
export function soundUrl(name) {
  let p = cache.get(name);
  if (!p) { p = render(name).catch(err => { console.warn('[banheiro] som', name, err); cache.delete(name); return null; }); cache.set(name, p); }
  return p;
}
const NAME = { [SFX.flush]: 'flush', [SFX.clog]: 'clog', [SFX.plunge]: 'plunge', [SFX.plop]: 'plop', [SFX.vomit]: 'vomit' };

/** Toca um som de uma vez (id do registro) em 3D. */
export function playBath(app, sid, position, volume = 0.9) {
  const audio = app.audio;
  if (!audio?.ctx || audio.ctx.state !== 'running' || !NAME[sid]) return;
  soundUrl(NAME[sid]).then(url => { if (url) audio.playOneShot(url, { sid, position, volume, refDistance: 1.5, maxDistance: 26 }); });
}

// ---------------------------------------------------------------- loops (amostras escritas à mão: período exato)
const loops = new Map();
/** 'pee' (fio d'água), 'shower' (chuveiro), 'geyser' (jato forte). */
export function loopUrl(kind) {
  let u = loops.get(kind);
  if (u) return u;
  const n = Math.round(2 * SR), d = new Float32Array(n), r = rng(kind === 'pee' ? 991 : kind === 'shower' ? 4243 : 7777);
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = r() * 2 - 1;
  const lp = (src, a) => { const o = new Float32Array(n); let y = 0; for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { y += a * (src[i] - y); o[i] = y; } return o; };
  const TAU = Math.PI * 2;
  if (kind === 'pee') {
    const lo = lp(raw, 0.35), lo2 = lp(raw, 0.08);
    for (let i = 0; i < n; i++) { const t = i / SR; const hp = raw[i] - lo[i]; d[i] = hp * (0.6 + 0.4 * Math.sin(TAU * 7 * t) * Math.sin(TAU * 3 * t)) * 0.7 + (lo[i] - lo2[i]) * 0.9; }
  } else if (kind === 'shower') {
    const lo = lp(raw, 0.6), lo2 = lp(raw, 0.15);
    for (let i = 0; i < n; i++) d[i] = (raw[i] - lo2[i]) * 0.55 + (lo[i] - lo2[i]) * 0.4;
    for (let k = 0; k < 160; k++) { const at = Math.floor(r() * (n - 400)), f = 900 + r() * 2500, a = 0.15 + r() * 0.2; for (let i = 0; i < 300; i++) d[at + i] += Math.sin(TAU * f * i / SR) * a * Math.exp(-i / 60); }
  } else {
    const lo = lp(raw, 0.25), lo2 = lp(raw, 0.03);
    for (let i = 0; i < n; i++) { const t = i / SR; d[i] = (raw[i] - lo[i]) * 0.35 + lo[i] * 1.1 + lo2[i] * 1.6 + 0.08 * Math.sin(TAU * 55 * t); }
  }
  let p = 0; for (let i = 0; i < n; i++) p = Math.max(p, Math.abs(d[i]));
  const k = p > 1e-4 ? 0.62 / p : 1;
  for (let i = 0; i < n; i++) d[i] *= k;
  u = wavUrl(d);
  loops.set(kind, u);
  return u;
}

/** Prévias da aba 🔊 Sons (app.sfxPreviews[id](original)). */
export function sfxPreviews(app) {
  const at = (dx = 1.2) => { const L = app.audio?._listenerPos || [0, 1.6, 0]; return [L[0] + dx, L[1], L[2]]; };
  const one = sid => original => { const run = fn => (original ? app.audio.sfxOriginal(fn) : fn()); soundUrl(NAME[sid]).then(url => url && run(() => app.audio.playOneShot(url, { sid: original ? null : sid, position: at(), volume: 0.9 }))); };
  const loop = (sid, kind) => original => {
    const id = '__sfx-pv-bath-' + kind;
    app.audio.addSpot(id, { url: loopUrl(kind), sid: original ? null : sid, position: at(1.5), loop: true, playing: true, volume: 0.6, refDistance: 1.5, maxDistance: 25 });
    setTimeout(() => app.audio.removeSpot(id), 4000);
  };
  return {
    [SFX.flush]: one(SFX.flush), [SFX.clog]: one(SFX.clog), [SFX.plunge]: one(SFX.plunge), [SFX.plop]: one(SFX.plop), [SFX.vomit]: one(SFX.vomit),
    [SFX.pee]: loop(SFX.pee, 'pee'), [SFX.shower]: loop(SFX.shower, 'shower'), [SFX.geyser]: loop(SFX.geyser, 'geyser'),
  };
}
