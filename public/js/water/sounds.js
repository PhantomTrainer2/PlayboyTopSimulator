// Sons da água e da pesca, sintetizados uma vez (OfflineAudioContext → WAV em memória) e tocados pelo
// áudio 3D do núcleo (app.audio.playOneShot com URL: posição, distância e reverb da zona funcionam).
// Cada som tem 3 variações para não repetir igual.
const SR = 22050;
const cache = new Map();   // nome#var → Promise<url>

function wavUrl(buf) {
  const ch = buf.getChannelData(0), n = ch.length;
  const ab = new ArrayBuffer(44 + n * 2), v = new DataView(ab);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true);
  v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, ch[i])) * 32767, true);
  return URL.createObjectURL(new Blob([ab], { type: 'audio/wav' }));
}

function noiseBuf(ctx, dur) {
  const b = ctx.createBuffer(1, Math.ceil(dur * SR), SR), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
/** Kit mínimo: ruído filtrado com envelope e osciladores com glissando. */
function kit(ctx) {
  const out = ctx.createGain(); out.connect(ctx.destination);
  const env = (t, a, peak, d) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(out); return g; };
  const noise = (t, dur, type, f, q, g) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx, dur); const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(g); s.start(t); return fl; };
  const tone = (t, dur, type, f0, f1, g) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); o.connect(g); o.start(t); o.stop(t + dur + 0.05); return o; };
  return { env, noise, tone };
}

const RECIPES = {
  // passo em poça: chapinhar curto + gotinhas
  puddle(k, r) {
    k.noise(0, 0.18, 'bandpass', 900 + r() * 500, 0.9, k.env(0, 0.004, 0.55, 0.12));
    k.noise(0.01, 0.25, 'highpass', 3500, 0.7, k.env(0.01, 0.01, 0.18, 0.2));
    for (let i = 0; i < 5; i++) { const t = 0.04 + r() * 0.22; k.tone(t, 0.05, 'sine', 900 + r() * 1400, 1800 + r() * 1600, k.env(t, 0.002, 0.08 + r() * 0.06, 0.04)); }
    return 0.45;
  },
  // respingo grande (algo caindo na água / peixe saindo)
  splash(k, r) {
    k.noise(0, 0.5, 'lowpass', 1200, 0.6, k.env(0, 0.005, 0.8, 0.35));
    k.noise(0.02, 0.7, 'bandpass', 2600, 0.6, k.env(0.02, 0.02, 0.35, 0.55));
    k.tone(0, 0.18, 'sine', 180, 60, k.env(0, 0.003, 0.4, 0.15));
    for (let i = 0; i < 10; i++) { const t = 0.08 + r() * 0.6; k.tone(t, 0.05, 'sine', 700 + r() * 1800, 1400 + r() * 2000, k.env(t, 0.002, 0.07, 0.05)); }
    return 0.95;
  },
  // lançar a linha: assobio da vara + carretilha soltando
  cast(k, r) {
    const g = k.env(0, 0.08, 0.35, 0.3);
    const f = k.noise(0, 0.45, 'bandpass', 1500, 2.5, g);
    f.frequency.setValueAtTime(800, 0); f.frequency.exponentialRampToValueAtTime(3200 + r() * 600, 0.3);
    for (let i = 0; i < 14; i++) { const t = 0.15 + i * 0.035; k.noise(t, 0.012, 'highpass', 5000, 1, k.env(t, 0.001, 0.12 * (1 - i / 16), 0.01)); }
    return 0.75;
  },
  // boia caindo na água
  plop(k, r) {
    k.tone(0, 0.12, 'sine', 420 + r() * 120, 160, k.env(0, 0.003, 0.45, 0.1));
    k.noise(0, 0.15, 'bandpass', 1800, 1.2, k.env(0, 0.003, 0.18, 0.1));
    return 0.3;
  },
  // fisgada: "bloop" + tranco na linha
  bite(k, r) {
    k.tone(0, 0.16, 'sine', 260, 520 + r() * 100, k.env(0, 0.004, 0.5, 0.13));
    k.tone(0.12, 0.12, 'triangle', 700, 300, k.env(0.12, 0.003, 0.25, 0.1));
    k.noise(0.05, 0.2, 'bandpass', 1300, 1, k.env(0.05, 0.004, 0.25, 0.15));
    return 0.4;
  },
  // carretilha (catraca) — tocado em sequência enquanto recolhe
  reel(k, r) {
    for (let i = 0; i < 6; i++) { const t = i * 0.045; k.noise(t, 0.015, 'bandpass', 4200 + r() * 600, 3, k.env(t, 0.001, 0.22, 0.012)); k.tone(t, 0.01, 'square', 1900, 1700, k.env(t, 0.001, 0.03, 0.008)); }
    return 0.3;
  },
  // linha arrebentando
  snap(k, r) {
    k.tone(0, 0.25, 'sawtooth', 1400, 140, k.env(0, 0.002, 0.3, 0.22));
    k.noise(0, 0.08, 'highpass', 3000, 0.8, k.env(0, 0.001, 0.5, 0.06));
    return 0.4;
  },
  // peixe pescado: respingo + "tchan"
  catch(k, r) {
    RECIPES.splash(k, r);
    for (const [i, f] of [[0, 660], [1, 880], [2, 1320]]) k.tone(0.25 + i * 0.09, 0.3, 'triangle', f, f, k.env(0.25 + i * 0.09, 0.005, 0.18, 0.28));
    return 1.1;
  },
};

function render(name, variant) {
  const key = name + '#' + variant;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const dur = 1.3;
    const ctx = new OfflineAudioContext(1, Math.ceil(dur * SR), SR);
    let s = 1 + variant * 7919 + name.length * 31;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    RECIPES[name](kit(ctx), r);
    const buf = await ctx.startRendering();
    return wavUrl(buf);
  })().catch(() => null);
  cache.set(key, p);
  return p;
}

/** Toca um som da água/pesca na posição (variação aleatória). */
export function playWaterSound(app, name, position = null, volume = 1) {
  if (!RECIPES[name] || !app.audio?.playOneShot) return;
  // registro de sons do mestre (V5): arquivo importado, volume, tom ou mudo
  let rate = 1;
  const rec = app.audio.sfxAt?.('agua', name);
  if (rec) {
    const k = app.audio.sfxRoute(rec, { position: position || undefined, volume, refDistance: 1.2, maxDistance: 30 });
    if (!k) return;
    volume *= k; rate = rec.rate;
  }
  render(name, Math.floor(Math.random() * 3)).then(url => {
    if (url) app.audio.playOneShot(url, { position, volume, rate, refDistance: 1.2, maxDistance: 30 });
  });
}

/** Pré-gera (em segundo plano) os sons mais usados. */
export function warmWaterSounds() {
  const go = () => { for (const n of ['puddle', 'plop', 'bite', 'reel', 'cast']) for (let v = 0; v < 3; v++) render(n, v); };
  if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 2000);
}
