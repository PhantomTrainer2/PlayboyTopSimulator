// V5 (pacote R) — sons sintetizados de gore (WebAudio, cadeia espacial do motor como os do pacote E):
// jorro de sangue, osso quebrando, pisão, golpe de execução (glory kill), corpo caindo, corpo deslizando.
// Ids no registro do mestre (sounds/catalog.js, ns 'gore'): o mestre troca por arquivo, volume, tom ou silencia.

let _noise = null;
function noiseBuf(ctx) {
  if (_noise && _noise.sampleRate === ctx.sampleRate) return _noise;
  const len = ctx.sampleRate * 2;
  _noise = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = _noise.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return _noise;
}

function out(app, position, volume, key, ref = 2.5) {
  const audio = app.audio;
  const ctx = audio?.context;
  if (!ctx || ctx.state !== 'running') return null;
  if (audio.sfxHook) {
    const k = audio.sfxHook('gore', key, { position: position || undefined, volume, bus: 'effects', refDistance: ref, maxDistance: 80 });
    if (!k) return null;
    volume *= k;
  }
  if (typeof audio.oneShotOutput === 'function') {
    try {
      const o = audio.oneShotOutput({ position: position || undefined, volume, bus: 'effects' }, { refDistance: ref, maxDistance: 80 });
      o.done(7);
      return { ctx, g: o.node, t: ctx.currentTime + 0.01 };
    } catch { /* cai no ganho simples */ }
  }
  const g = ctx.createGain();
  g.gain.value = volume;
  g.connect(audio.buses?.effects || ctx.destination);
  setTimeout(() => { try { g.disconnect(); } catch { /* ignora */ } }, 7000);
  return { ctx, g, t: ctx.currentTime + 0.01 };
}
function burst(o, { at = 0, len = 0.1, type = 'bandpass', f0 = 1000, f1 = null, q = 1, gain = 0.5, attack = 0.002 }) {
  const { ctx, g, t } = o;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx);
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t + at);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + at + len);
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t + at);
  e.gain.exponentialRampToValueAtTime(gain, t + at + attack);
  e.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
  s.connect(f); f.connect(e); e.connect(g);
  s.start(t + at, Math.random() * 1.5); s.stop(t + at + len + 0.05);
}
function tone(o, { at = 0, len = 0.1, type = 'sine', f0 = 200, f1 = null, gain = 0.4 }) {
  const { ctx, g, t } = o;
  const s = ctx.createOscillator(); s.type = type;
  s.frequency.setValueAtTime(f0, t + at);
  if (f1) s.frequency.exponentialRampToValueAtTime(f1, t + at + len);
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t + at);
  e.gain.exponentialRampToValueAtTime(gain, t + at + 0.004);
  e.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
  s.connect(e); e.connect(g);
  s.start(t + at); s.stop(t + at + len + 0.05);
}

/** Jorro de sangue (artéria/pescoço): pulsos úmidos e graves. */
export function playGush(app, pos, n = 1) {
  const o = out(app, pos, 0.75, 'gush');
  if (!o) return;
  const pulses = 3 + Math.round(3 * Math.min(1.5, n));
  for (let i = 0; i < pulses; i++) {
    const at = i * 0.36;
    burst(o, { at, len: 0.28, type: 'lowpass', f0: 900, f1: 260, q: 2.2, gain: 0.32 * (1 - i / (pulses + 1)), attack: 0.03 });
    burst(o, { at: at + 0.02, len: 0.18, f0: 1600, f1: 600, q: 1.5, gain: 0.12 });
    for (let k = 0; k < 3; k++) tone(o, { at: at + 0.15 + Math.random() * 0.25, len: 0.04, f0: 600 + Math.random() * 700, f1: 240, gain: 0.06 });
  }
}
/** Osso quebrando (estalo seco + estilhaços). */
export function playCrack(app, pos) {
  const o = out(app, pos, 0.9, 'crack');
  if (!o) return;
  burst(o, { len: 0.04, type: 'highpass', f0: 3000, q: 0.9, gain: 0.7, attack: 0.001 });
  burst(o, { at: 0.012, len: 0.05, f0: 1900, q: 7, gain: 0.4, attack: 0.001 });
  for (let i = 0; i < 4; i++) burst(o, { at: 0.03 + i * 0.022, len: 0.025, f0: 2200 + Math.random() * 1500, q: 6, gain: 0.18, attack: 0.001 });
  tone(o, { len: 0.08, f0: 190, f1: 70, gain: 0.45 });
  burst(o, { at: 0.03, len: 0.25, f0: 800, f1: 250, q: 1.3, gain: 0.3, attack: 0.01 });
}
/** Pisão (esmagar): pancada grave + carne + crânio. */
export function playStomp(app, pos) {
  const o = out(app, pos, 1, 'stomp', 3);
  if (!o) return;
  tone(o, { len: 0.22, f0: 95, f1: 38, gain: 0.85 });
  burst(o, { len: 0.12, type: 'lowpass', f0: 600, f1: 120, q: 1.2, gain: 0.6, attack: 0.002 });
  burst(o, { at: 0.01, len: 0.06, type: 'highpass', f0: 2600, q: 0.8, gain: 0.45, attack: 0.001 });
  burst(o, { at: 0.04, len: 0.35, f0: 700, f1: 200, q: 1.4, gain: 0.35, attack: 0.02 });
}
/** Golpe de execução: lâmina rasgando o ar e a carne. */
export function playGlorySlash(app, pos) {
  const o = out(app, pos, 0.95, 'gslash');
  if (!o) return;
  burst(o, { len: 0.22, f0: 600, f1: 4200, q: 0.9, gain: 0.35, attack: 0.05 });           // zunido
  burst(o, { at: 0.2, len: 0.07, type: 'highpass', f0: 2400, q: 0.8, gain: 0.5, attack: 0.001 });
  burst(o, { at: 0.21, len: 0.32, f0: 1000, f1: 280, q: 1.2, gain: 0.5, attack: 0.008 });  // carne
  tone(o, { at: 0.2, len: 0.1, f0: 160, f1: 60, gain: 0.4 });
}
/** Corpo caindo no chão (baque surdo + tecido). */
export function playBodyFall(app, pos, n = 1) {
  const o = out(app, pos, 0.9 * Math.min(1.3, n), 'bodyfall', 3);
  if (!o) return;
  tone(o, { len: 0.2, f0: 85, f1: 40, gain: 0.7 });
  burst(o, { len: 0.16, type: 'lowpass', f0: 500, f1: 120, q: 1, gain: 0.5, attack: 0.003 });
  burst(o, { at: 0.03, len: 0.25, f0: 900, f1: 300, q: 0.9, gain: 0.18, attack: 0.01 });
}
/** Corpo deslizando (arrasto úmido). */
export function playSlide(app, pos, n = 1) {
  const o = out(app, pos, 0.55 * Math.max(0.3, n), 'slide');
  if (!o) return;
  burst(o, { len: 0.9 * Math.max(0.4, n), type: 'bandpass', f0: 420, f1: 220, q: 0.8, gain: 0.3, attack: 0.08 });
  burst(o, { len: 0.7, type: 'highpass', f0: 1800, q: 0.6, gain: 0.07, attack: 0.1 });
}
