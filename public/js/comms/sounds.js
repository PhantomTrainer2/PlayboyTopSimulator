// Sons locais da comunicação (sintetizados, sem arquivos): clique/chiado do rádio, toque e bipes do
// celular. `pos` opcional = som 3D no mundo (ex.: celular tocando no bolso de outro token).
let noiseBuf = null;

// gancho do registro de sons do mestre (V5): arquivo/mudo/volume por som ("comms.<chave>")
let _k = 1;
function ctxOf(app, key = null, pos = null) { const c = app.audio?.ctx; if (!c || c.state === 'closed') return null; _k = key && app.audio.sfxHook ? app.audio.sfxHook('comms', key, { position: pos || undefined, volume: 0.5 }) : 1; return _k ? c : null; }

function output(app, ctx, pos, vol) {
  const g = ctx.createGain();
  g.gain.value = vol * _k;
  const bus = app.audio.buses?.effects || ctx.destination;
  if (pos) {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.2; p.maxDistance = 40; p.rolloffFactor = 1.3;
    if (p.positionX) { p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2]; } else p.setPosition(...pos);
    g.connect(p); p.connect(bus);
  } else g.connect(bus);
  return g;
}

function noise(ctx) {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** Clique do botão do rádio + rajada de chiado (squelch). kind: 'press' | 'release' | 'nosignal'. */
export function radioClick(app, kind = 'press', pos = null) {
  const ctx = ctxOf(app, 'radio-' + kind, pos);
  if (!ctx) return;
  const t = ctx.currentTime;
  const out = output(app, ctx, pos, kind === 'release' ? 0.32 : 0.22);
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = kind === 'release' ? 1400 : 2100;
  const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.4, t + 0.004); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.05);
  const dur = kind === 'nosignal' ? 0.6 : kind === 'release' ? 0.2 : 0.08;
  const s = ctx.createBufferSource(); s.buffer = noise(ctx);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.7;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, t + 0.01); ng.gain.exponentialRampToValueAtTime(kind === 'nosignal' ? 0.25 : 0.5, t + 0.02); ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(bp); bp.connect(ng); ng.connect(out); s.start(t + 0.01, Math.random() * 0.5); s.stop(t + dur + 0.05);
}

/** Um ciclo do toque do celular (≈1,2 s). */
export function ringOnce(app, pos = null, vol = 0.35) {
  const ctx = ctxOf(app, 'ring', pos);
  if (!ctx) return;
  const t = ctx.currentTime;
  const out = output(app, ctx, pos, vol);
  for (let k = 0; k < 2; k++) {
    const t0 = t + k * 0.5;
    for (const f of [880, 1320]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      for (let i = 0; i < 4; i++) { g.gain.setValueAtTime(0.18, t0 + i * 0.09); g.gain.setValueAtTime(0.0001, t0 + i * 0.09 + 0.06); }
      o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + 0.4);
    }
  }
}

/** Tom de chamada (quem liga ouve enquanto toca do outro lado). */
export function ringback(app, vol = 0.12) {
  const ctx = ctxOf(app, 'ringback');
  if (!ctx) return;
  const t = ctx.currentTime;
  const out = output(app, ctx, null, vol);
  for (const f of [425]) {
    const o = ctx.createOscillator(); o.frequency.value = f;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.02); g.gain.setValueAtTime(0.5, t + 1.0); g.gain.linearRampToValueAtTime(0.0001, t + 1.05);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.1);
  }
}

/** Bipe curto (mensagem recebida / fim de ligação / ocupado). */
export function beep(app, kind = 'msg', pos = null) {
  const ctx = ctxOf(app, 'beep-' + kind, pos);
  if (!ctx) return;
  const t = ctx.currentTime;
  const out = output(app, ctx, pos, 0.22);
  const seq = kind === 'end' ? [[480, 0, 0.18], [480, 0.25, 0.18], [480, 0.5, 0.18]] : kind === 'busy' ? [[425, 0, 0.25], [425, 0.5, 0.25]] : [[1046, 0, 0.08], [1568, 0.1, 0.12]];
  for (const [f, dt, len] of seq) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(0.5, t + dt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + len);
    o.connect(g); g.connect(out); o.start(t + dt); o.stop(t + dt + len + 0.02);
  }
}

/** Vibração do celular (zumbido grave curto). */
export function buzz(app, pos = null) {
  const ctx = ctxOf(app, 'buzz', pos);
  if (!ctx) return;
  const t = ctx.currentTime;
  const out = output(app, ctx, pos, 0.3);
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 160;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
  for (let i = 0; i < 2; i++) { g.gain.setValueAtTime(0.4, t + i * 0.3); g.gain.setValueAtTime(0.0001, t + i * 0.3 + 0.2); }
  o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + 0.6);
}
