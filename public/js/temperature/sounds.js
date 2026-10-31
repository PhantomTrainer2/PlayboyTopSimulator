// V5 (pacote O, item 107) — sons do ar-condicionado e do aquecedor: ligar, desligar, bipe do controle e o ruído
// funcionando (loop sem emenda). Sintetizados uma vez (OfflineAudioContext → WAV em cache) e tocados pelo motor de
// áudio do núcleo em 3D. Cada som tem id no registro editável (sounds/catalog.js, categoria "aparelhos"): o mestre
// troca por arquivo, muda volume/tom ou silencia na aba 🔊 Sons (playOneShot/addSpot com `sid`).
const SR = 22050;
export const SFX = {
  acOn: 'aparelho.ar.ligar', acOff: 'aparelho.ar.desligar', acLoop: 'aparelho.ar.funcionando', beep: 'aparelho.bipe',
  heatOn: 'aparelho.aquecedor.ligar', heatOff: 'aparelho.aquecedor.desligar', heatLoop: 'aparelho.aquecedor.funcionando',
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
  const fo = Math.min(d.length, Math.floor(SR * 0.02));
  for (let i = 0; i < fo; i++) d[d.length - 1 - i] *= i / fo;
  return d;
}
function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function kit(ctx, r) {
  const out = ctx.destination;
  const nb = ctx.createBuffer(1, SR * 2, SR), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
  const env = (t, a, peak, dec, hold = 0) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    if (hold > 0) g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + dec); g.connect(out); return g;
  };
  const osc = (type, f, t, dur, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(to); o.start(t); o.stop(t + dur + 0.02); return o; };
  const noise = (t, dur, to) => { const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(to); s.start(t, r() * 1.5); s.stop(t + dur + 0.02); return s; };
  const filt = (type, f, q, to) => { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; fl.connect(to); return fl; };
  return {
    beep(t, f = 2600, dur = 0.07, amp = 0.35) { osc('sine', f, t, dur + 0.05, env(t, 0.004, amp, 0.04, dur)); },
    click(t, f = 2800, amp = 0.5) { noise(t, 0.05, filt('bandpass', f, 5, env(t, 0.001, amp, 0.025))); },
    relay(t) { this.click(t, 1500, 0.45); this.click(t + 0.012, 3800, 0.25); },
    /** ventilador acelerando (up) ou parando: ruído filtrado com frequência e volume em rampa */
    fan(t, dur, up, amp = 0.35) {
      const g = ctx.createGain(); g.connect(out);
      g.gain.setValueAtTime(up ? 0.0001 : amp, t); g.gain.exponentialRampToValueAtTime(up ? amp : 0.0001, t + dur);
      const f = filt('bandpass', up ? 250 : 900, 0.9, g);
      f.frequency.setValueAtTime(up ? 250 : 900, t); f.frequency.exponentialRampToValueAtTime(up ? 900 : 220, t + dur);
      noise(t, dur + 0.05, f);
      const gh = ctx.createGain(); gh.connect(out);
      gh.gain.setValueAtTime(up ? 0.0001 : amp * 0.25, t); gh.gain.exponentialRampToValueAtTime(up ? amp * 0.25 : 0.0001, t + dur);
      const o = osc('sine', up ? 40 : 120, t, dur, gh); o.frequency.exponentialRampToValueAtTime(up ? 120 : 35, t + dur);
    },
    hum(t, dur, up, amp = 0.3) {
      const g = ctx.createGain(); g.connect(out);
      g.gain.setValueAtTime(up ? 0.0001 : amp, t); g.gain.exponentialRampToValueAtTime(up ? amp : 0.0001, t + dur);
      osc('sine', 100, t, dur, g); osc('sine', 200, t, dur, filt('lowpass', 400, 0.7, g));
    },
  };
}
const DEF = {
  'ac-on': [2.3, 0.8, k => { k.beep(0.02); k.beep(0.17); k.relay(0.35); k.fan(0.4, 1.8, true); }],
  'ac-off': [1.9, 0.8, k => { k.beep(0.02, 2100, 0.16); k.relay(0.25); k.fan(0.28, 1.5, false); }],
  'beep': [0.25, 0.6, k => { k.beep(0.01, 3000, 0.06, 0.4); }],
  'heat-on': [1.4, 0.7, k => { k.click(0.01, 2400, 0.6); k.relay(0.12); k.hum(0.15, 1.1, true, 0.25); }],
  'heat-off': [1.6, 0.7, k => { k.click(0.01, 2200, 0.6); k.hum(0.02, 0.6, false, 0.25); for (let i = 0; i < 3; i++) k.click(0.7 + i * 0.27, 4200, 0.12); }],
};
const cache = new Map();
async function render(name) {
  const [dur, level, fn] = DEF[name];
  const ctx = new OfflineAudioContext(1, Math.ceil(dur * SR), SR);
  const r = rng(name.length * 7919 + name.charCodeAt(0));
  fn(kit(ctx, r));
  const b = await ctx.startRendering();
  return wavUrl(norm(b.getChannelData(0), level));
}
export function soundUrl(name) {
  let p = cache.get(name);
  if (!p) { p = render(name).catch(err => { console.warn('[temperatura] som', name, err); cache.delete(name); return null; }); cache.set(name, p); }
  return p;
}
const NAME = { [SFX.acOn]: 'ac-on', [SFX.acOff]: 'ac-off', [SFX.beep]: 'beep', [SFX.heatOn]: 'heat-on', [SFX.heatOff]: 'heat-off' };

/** Toca um som de aparelho (id do registro) em 3D. */
export function playDevice(app, sid, position, volume = 0.9) {
  const audio = app.audio;
  if (!audio?.ctx || audio.ctx.state !== 'running' || !NAME[sid]) return;
  soundUrl(NAME[sid]).then(url => { if (url) audio.playOneShot(url, { sid, position, volume, refDistance: 1.5, maxDistance: 25 }); });
}

// ---------------------------------------------------------------- loops (amostras escritas à mão: período exato)
const loops = new Map();
/** 'ac' (ventilador + chiado de ar) ou 'heater' (zumbido baixinho). */
export function loopUrl(kind) {
  let u = loops.get(kind);
  if (u) return u;
  const n = Math.round(2 * SR), d = new Float32Array(n), r = rng(kind === 'ac' ? 4242 : 777);
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = r() * 2 - 1;
  const lp = (src, a) => { const o = new Float32Array(n); let y = 0; for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { y += a * (src[i] - y); o[i] = y; } return o; };
  const TAU = Math.PI * 2;
  if (kind === 'ac') {
    const air = lp(raw, 0.12), hiss = lp(raw, 0.5);
    for (let i = 0; i < n; i++) { const t = i / SR; d[i] = air[i] * 1.6 + hiss[i] * 0.12 + 0.05 * Math.sin(TAU * 120 * t) + 0.03 * Math.sin(TAU * 240 * t) + air[i] * 0.4 * Math.sin(TAU * 6 * t); }
  } else {
    const air = lp(raw, 0.04);
    for (let i = 0; i < n; i++) { const t = i / SR; d[i] = 0.35 * Math.sin(TAU * 100 * t) + 0.15 * Math.sin(TAU * 200 * t) + 0.05 * Math.sin(TAU * 300 * t) + air[i] * 0.8; }
  }
  // normaliza sem mexer no fim (o loop precisa casar)
  let p = 0; for (let i = 0; i < n; i++) p = Math.max(p, Math.abs(d[i]));
  const k = p > 1e-4 ? 0.6 / p : 1;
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
    const id = '__sfx-pv-' + kind;
    app.audio.addSpot(id, { url: loopUrl(kind), sid: original ? null : sid, position: at(1.5), loop: true, playing: true, volume: 0.6, refDistance: 1.5, maxDistance: 25 });
    setTimeout(() => app.audio.removeSpot(id), 4000);
  };
  return {
    [SFX.acOn]: one(SFX.acOn), [SFX.acOff]: one(SFX.acOff), [SFX.beep]: one(SFX.beep), [SFX.heatOn]: one(SFX.heatOn), [SFX.heatOff]: one(SFX.heatOff),
    [SFX.acLoop]: loop(SFX.acLoop, 'ac'), [SFX.heatLoop]: loop(SFX.heatLoop, 'heater'),
  };
}
