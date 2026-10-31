// Pacote J — sons sintetizados das classes (WebAudio puro, sem arquivos): grito de fúria, bufo de
// respiração, tiros, zumbido de hack, sinos, notas, teleporte… Saem pelo barramento de efeitos do
// AudioEngine (volume do jogador, espacialização e reverb da zona), como os sons do núcleo.
const BUILTIN = new Set(['dice', 'door-open', 'door-close', 'lock', 'unlock', 'trap', 'explosion', 'heal', 'lever', 'chest', 'footstep', 'ping', 'notify', 'hit', 'magic', 'whoosh', 'glass', 'thunder', 'thunder-far', 'stone-hit', 'wood-hit', 'metal-hit', 'wood-break', 'rubble', 'stone-slide', 'pickup', 'bell']);

const _noise = new WeakMap();
function noiseBuf(ctx) {
  let b = _noise.get(ctx);
  if (b) return b;
  b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  _noise.set(ctx, b);
  return b;
}
function env(ctx, g, t, a, peak, hold, rel) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.setValueAtTime(Math.max(0.0002, peak), t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
}
function noise(ctx, out, t, dur, { type = 'bandpass', f0 = 1000, f1 = null, q = 1, a = 0.01, peak = 0.5, hold = 0, rel = null } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf(ctx);
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  env(ctx, g, t, a, peak, hold, rel ?? Math.max(0.02, dur - a - hold));
  src.connect(f); f.connect(g); g.connect(out);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
  return g;
}
function tone(ctx, out, t, dur, { type = 'sine', f0 = 440, f1 = null, a = 0.01, peak = 0.3, hold = 0, rel = null, detune = 0 } = {}) {
  const o = ctx.createOscillator();
  o.type = type; o.detune.value = detune;
  o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  const g = ctx.createGain();
  env(ctx, g, t, a, peak, hold, rel ?? Math.max(0.02, dur - a - hold));
  o.connect(g); g.connect(out);
  o.start(t); o.stop(t + dur + 0.05);
  return o;
}
function drive(ctx, amount = 20) {
  const ws = ctx.createWaveShaper();
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / n * 2 - 1; c[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x)); }
  ws.curve = c;
  return ws;
}
function echo(ctx, out, time = 0.18, fb = 0.35) {
  const d = ctx.createDelay(1); d.delayTime.value = time;
  const g = ctx.createGain(); g.gain.value = fb;
  d.connect(g); g.connect(d); d.connect(out);
  return d;
}

const SYNTH = {
  // grito de fúria: voz serrilhada com formantes "AAAH" + rugido de ruído + distorção
  roar(ctx, out, t) {
    const D = 1.7;
    const sh = drive(ctx, 18); const mix = ctx.createGain(); mix.gain.value = 0.55; sh.connect(mix); mix.connect(out);
    for (const [fc, q, gn] of [[650, 6, 1], [1100, 8, 0.6], [2400, 10, 0.25]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(fc * 0.7, t); bp.frequency.linearRampToValueAtTime(fc, t + 0.25); bp.frequency.linearRampToValueAtTime(fc * 0.85, t + D);
      const g = ctx.createGain(); g.gain.value = gn; bp.connect(g); g.connect(sh);
      for (const det of [-12, 7]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = det;
        o.frequency.setValueAtTime(105, t); o.frequency.linearRampToValueAtTime(150, t + 0.3); o.frequency.linearRampToValueAtTime(118, t + D);
        const lfo = ctx.createOscillator(); lfo.frequency.value = 7.5; const lg = ctx.createGain(); lg.gain.value = 6; lfo.connect(lg); lg.connect(o.frequency);
        const og = ctx.createGain(); env(ctx, og, t, 0.09, 0.5, D - 0.6, 0.5);
        o.connect(og); og.connect(bp); o.start(t); lfo.start(t); o.stop(t + D + 0.1); lfo.stop(t + D + 0.1);
      }
    }
    noise(ctx, out, t, D, { type: 'bandpass', f0: 900, f1: 500, q: 0.8, a: 0.06, peak: 0.35, hold: D - 0.7 });
    tone(ctx, out, t, 0.6, { f0: 70, f1: 40, peak: 0.5 });
    return D;
  },
  // bufada pesada (vapor saindo pelo nariz)
  breath(ctx, out, t) { noise(ctx, out, t, 0.55, { type: 'bandpass', f0: 1400, f1: 600, q: 1.2, a: 0.05, peak: 0.25 }); noise(ctx, out, t, 0.4, { type: 'lowpass', f0: 400, q: 0.7, a: 0.04, peak: 0.2 }); return 0.6; },
  growl(ctx, out, t) { const o = tone(ctx, out, t, 0.9, { type: 'sawtooth', f0: 70, f1: 55, peak: 0.12, a: 0.1 }); return 0.9 || o; },
  zap(ctx, out, t) {
    for (let i = 0; i < 6; i++) tone(ctx, out, t + i * 0.04, 0.05, { type: 'square', f0: 600 + Math.random() * 2400, f1: 200, peak: 0.08 });
    noise(ctx, out, t, 0.4, { type: 'highpass', f0: 3000, q: 0.5, peak: 0.25 });
    return 0.45;
  },
  hack(ctx, out, t) {
    for (let i = 0; i < 8; i++) tone(ctx, out, t + i * 0.055, 0.045, { type: 'square', f0: [880, 1320, 1760, 2349, 660][(Math.random() * 5) | 0], peak: 0.06 });
    noise(ctx, out, t + 0.3, 0.25, { type: 'bandpass', f0: 4000, q: 4, peak: 0.12 });
    tone(ctx, out, t + 0.45, 0.25, { type: 'sawtooth', f0: 220, f1: 55, peak: 0.08 });
    return 0.75;
  },
  gun(ctx, out, t) {
    noise(ctx, out, t, 0.18, { type: 'highpass', f0: 500, q: 0.5, a: 0.002, peak: 0.9 });
    tone(ctx, out, t, 0.14, { f0: 140, f1: 40, a: 0.002, peak: 0.8 });
    noise(ctx, out, t + 0.02, 0.35, { type: 'lowpass', f0: 1200, f1: 300, q: 0.5, peak: 0.25 });
    return 0.4;
  },
  sniper(ctx, out, t) {
    const e = echo(ctx, out, 0.24, 0.4);
    noise(ctx, e, t, 0.3, { type: 'highpass', f0: 300, a: 0.002, peak: 1 });
    noise(ctx, out, t, 0.25, { type: 'highpass', f0: 300, a: 0.002, peak: 1 });
    tone(ctx, out, t, 0.25, { f0: 110, f1: 30, a: 0.002, peak: 1 });
    return 1.2;
  },
  silenced(ctx, out, t) { noise(ctx, out, t, 0.09, { type: 'bandpass', f0: 1800, q: 1.5, a: 0.002, peak: 0.6 }); tone(ctx, out, t, 0.05, { f0: 300, f1: 120, peak: 0.2 }); return 0.12; },
  shotgun(ctx, out, t) {
    noise(ctx, out, t, 0.45, { type: 'lowpass', f0: 3500, f1: 400, a: 0.002, peak: 1 });
    tone(ctx, out, t, 0.3, { f0: 90, f1: 30, a: 0.002, peak: 1 });
    return 0.5;
  },
  click(ctx, out, t) { for (const d of [0, 0.18, 0.42]) noise(ctx, out, t + d, 0.04, { type: 'highpass', f0: 2500, a: 0.001, peak: 0.5 }); tone(ctx, out, t + 0.42, 0.06, { type: 'square', f0: 900, peak: 0.08 }); return 0.5; },
  swish(ctx, out, t) { noise(ctx, out, t, 0.28, { type: 'bandpass', f0: 4200, f1: 500, q: 2.5, a: 0.02, peak: 0.6 }); return 0.3; },
  swishheavy(ctx, out, t) { noise(ctx, out, t, 0.45, { type: 'bandpass', f0: 2200, f1: 220, q: 1.8, a: 0.05, peak: 0.8 }); return 0.5; },
  punch(ctx, out, t) { tone(ctx, out, t, 0.12, { f0: 160, f1: 50, a: 0.002, peak: 0.7 }); noise(ctx, out, t, 0.08, { type: 'lowpass', f0: 1500, a: 0.002, peak: 0.5 }); return 0.15; },
  chime(ctx, out, t) { [1320, 1980, 2640, 3520].forEach((f, i) => tone(ctx, out, t + i * 0.03, 1.6, { f0: f, a: 0.005, peak: 0.1 / (i + 1) })); return 1.6; },
  bigbell(ctx, out, t) { [196, 470, 588, 882, 1058].forEach((f, i) => tone(ctx, out, t, 3.2 - i * 0.3, { f0: f, a: 0.004, peak: 0.25 / (i + 1) })); return 3.2; },
  heartbeat(ctx, out, t) { for (const d of [0, 0.22]) tone(ctx, out, t + d, 0.18, { f0: 70, f1: 40, a: 0.01, peak: 0.8 }); return 0.45; },
  notes(ctx, out, t) { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(ctx, out, t + i * 0.09, 0.5, { type: 'triangle', f0: f, a: 0.01, peak: 0.12 })); return 1; },
  teleport(ctx, out, t) { tone(ctx, out, t, 0.45, { f0: 300, f1: 2200, a: 0.02, peak: 0.12 }); noise(ctx, out, t, 0.4, { type: 'bandpass', f0: 800, f1: 5000, q: 3, peak: 0.15 }); return 0.5; },
  summon(ctx, out, t) {
    noise(ctx, out, t, 1.4, { type: 'lowpass', f0: 200, f1: 2500, q: 2, a: 1.1, peak: 0.3, hold: 0, rel: 0.3 });
    tone(ctx, out, t, 1.5, { type: 'sawtooth', f0: 55, f1: 110, a: 0.8, peak: 0.08 });
    tone(ctx, out, t + 1.1, 0.8, { f0: 880, a: 0.01, peak: 0.08 });
    return 1.9;
  },
  ice(ctx, out, t) { for (let i = 0; i < 10; i++) tone(ctx, out, t + Math.random() * 0.4, 0.4, { f0: 2500 + Math.random() * 3500, a: 0.002, peak: 0.04 }); noise(ctx, out, t, 0.6, { type: 'highpass', f0: 5000, peak: 0.12 }); return 0.8; },
  fireburst(ctx, out, t) { noise(ctx, out, t, 1.0, { type: 'lowpass', f0: 600, f1: 2500, q: 0.7, a: 0.08, peak: 0.6 }); return 1; },
  missile(ctx, out, t) { tone(ctx, out, t, 0.35, { type: 'triangle', f0: 700 + Math.random() * 300, f1: 1500, a: 0.01, peak: 0.07 }); return 0.4; },
  pop(ctx, out, t) { tone(ctx, out, t, 0.12, { f0: 900, f1: 200, a: 0.002, peak: 0.15 }); noise(ctx, out, t, 0.1, { type: 'bandpass', f0: 2500, peak: 0.12 }); return 0.15; },
  emp(ctx, out, t) { tone(ctx, out, t, 0.9, { f0: 1800, f1: 40, a: 0.005, peak: 0.25 }); tone(ctx, out, t, 0.8, { type: 'square', f0: 60, peak: 0.06 }); noise(ctx, out, t, 0.6, { type: 'highpass', f0: 2500, peak: 0.15 }); return 1; },
  chant(ctx, out, t) {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(out);
    for (const f of [110, 138.6, 164.8, 220]) tone(ctx, lp, t, 2.2, { type: 'sawtooth', f0: f, detune: (Math.random() - 0.5) * 14, a: 0.7, peak: 0.05, hold: 0.8, rel: 0.7 });
    return 2.3;
  },
  scream(ctx, out, t) {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 3; bp.connect(out);
    const o = tone(ctx, bp, t, 1.1, { type: 'sawtooth', f0: 900, f1: 1300, a: 0.05, peak: 0.25 });
    const l = ctx.createOscillator(); l.frequency.value = 11; const lg = ctx.createGain(); lg.gain.value = 40; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + 1.2);
    noise(ctx, out, t, 1.1, { type: 'highpass', f0: 2500, peak: 0.08 });
    return 1.2;
  },
  whisper(ctx, out, t) { for (let i = 0; i < 4; i++) noise(ctx, out, t + i * 0.25, 0.5, { type: 'bandpass', f0: 2000 + Math.random() * 2500, q: 6, a: 0.12, peak: 0.12 }); return 1.4; },
  radar(ctx, out, t) { const e = echo(ctx, out, 0.22, 0.45); tone(ctx, e, t, 0.15, { f0: 1250, a: 0.005, peak: 0.15 }); tone(ctx, out, t, 0.15, { f0: 1250, a: 0.005, peak: 0.15 }); return 1.2; },
  laser(ctx, out, t) { tone(ctx, out, t, 0.6, { type: 'sawtooth', f0: 1800, f1: 1600, a: 0.01, peak: 0.06 }); tone(ctx, out, t, 0.6, { f0: 3600, peak: 0.03 }); return 0.6; },
  beamhum(ctx, out, t) { tone(ctx, out, t, 0.9, { type: 'sawtooth', f0: 160, f1: 140, a: 0.05, peak: 0.08 }); noise(ctx, out, t, 0.9, { type: 'bandpass', f0: 3000, q: 2, a: 0.05, peak: 0.08 }); return 1; },
  holy(ctx, out, t) { SYNTH.chime(ctx, out, t); tone(ctx, out, t, 1.4, { type: 'triangle', f0: 523, a: 0.3, peak: 0.06 }); tone(ctx, out, t, 1.4, { type: 'triangle', f0: 784, a: 0.3, peak: 0.05 }); return 1.6; },
  slam(ctx, out, t) { tone(ctx, out, t, 0.5, { f0: 90, f1: 28, a: 0.002, peak: 1 }); noise(ctx, out, t, 0.6, { type: 'lowpass', f0: 900, f1: 150, a: 0.002, peak: 0.7 }); return 0.7; },
  smokepuff(ctx, out, t) { noise(ctx, out, t, 0.9, { type: 'lowpass', f0: 1500, f1: 300, a: 0.01, peak: 0.6 }); return 0.9; },
};

export const CLASS_SOUNDS = Object.keys(SYNTH);
export const isClassSynth = name => Object.prototype.hasOwnProperty.call(SYNTH, name);

/**
 * Toca um som (sintetizado aqui ou do núcleo). opts: { position:[x,y,z], volume, rate (tom/velocidade),
 * raw (ignora o registro de sons do mestre — usado quando o próprio registro pede "outro som do jogo") }
 */
export function playClassSound(app, name, { position = null, volume = 1, rate = 1, raw = false } = {}) {
  const au = app.audio;
  if (!name || !au) return;
  // registro de sons do mestre (V5): "classe.som.<nome>" — arquivo, outro som, volume, tom ou mudo
  const rec = raw ? null : au.sfxAt?.('classe', name);
  if (rec) {
    const k = au.sfxRoute(rec, { position: position || undefined, volume, rate, refDistance: 2, maxDistance: 55 });
    if (!k) return;
    volume *= k; rate *= rec.rate;
  }
  if (BUILTIN.has(name)) { au.playOneShot(name, { position: position || undefined, volume, rate }); return; }
  const fn = SYNTH[name];
  const ctx = au.ctx;
  if (!fn || !ctx || ctx.state !== 'running') return;
  if (Math.abs(rate - 1) > 0.01 && au.playRendered) { // tom/velocidade: síntese renderizada uma vez e tocada como buffer
    au.playRendered('cls:' + name, (c, d, t) => fn(c, d, t), { position: position || undefined, volume, refDistance: 2, maxDistance: 55 }, rate);
    return;
  }
  try {
    let out = null;
    if (typeof au._oneShotOutput === 'function') out = au._oneShotOutput({ position: position || undefined, volume }, { refDistance: 2, maxDistance: 55 });
    let node = out?.node;
    if (!node) { node = ctx.createGain(); node.gain.value = volume; node.connect(au.buses?.effects || ctx.destination); }
    const dur = fn(ctx, node, ctx.currentTime + 0.01) || 1;
    out?.done?.(dur + 0.2);
  } catch (err) { console.warn('[classes] som', name, err); }
}
