// Sons curtos dos itens (pacote I), gerados uma vez como WAV em memória e tocados pelo motor de áudio
// (app.audio.playOneShot aceita URL, com posição 3D): clique da lanterna, zumbido dos óculos, gole, chiado.
const SR = 22050;
const cache = new Map();

function wav(samples) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true);
  v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

const GEN = {
  // clique de interruptor: dois estalos curtos
  click(on = true) {
    const s = new Float32Array(Math.floor(SR * 0.09));
    for (const [t0, amp, f] of [[0, 0.9, on ? 3200 : 2400], [0.035, 0.5, on ? 1800 : 1500]]) {
      const i0 = Math.floor(t0 * SR);
      for (let i = 0; i < 260 && i0 + i < s.length; i++) {
        const e = Math.exp(-i / 40);
        s[i0 + i] += amp * e * (Math.sin(i / SR * f * 6.283) * 0.6 + (Math.random() * 2 - 1) * 0.5);
      }
    }
    return s;
  },
  // zumbido de ligar dos óculos (sobe de tom)
  whine() {
    const n = Math.floor(SR * 0.7), s = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      ph += (2000 + 5500 * t * t) / SR * 6.283;
      s[i] = Math.sin(ph) * 0.16 * Math.min(1, t * 8) * (1 - t) + Math.sin(ph * 0.5) * 0.05 * (1 - t);
    }
    return s;
  },
  // gole
  gulp() {
    const n = Math.floor(SR * 0.55), s = new Float32Array(n);
    for (const t0 of [0, 0.24]) {
      const i0 = Math.floor(t0 * SR);
      let ph = 0;
      for (let i = 0; i < SR * 0.18 && i0 + i < n; i++) {
        const t = i / (SR * 0.18);
        ph += (220 + 260 * Math.sin(t * 3.14)) / SR * 6.283;
        s[i0 + i] += Math.sin(ph) * 0.5 * Math.sin(t * 3.14) + (Math.random() * 2 - 1) * 0.04 * (1 - t);
      }
    }
    return s;
  },
  // mastigar
  crunch() {
    const n = Math.floor(SR * 0.5), s = new Float32Array(n);
    for (const t0 of [0, 0.17, 0.33]) {
      const i0 = Math.floor(t0 * SR);
      for (let i = 0; i < SR * 0.08 && i0 + i < n; i++) s[i0 + i] += (Math.random() * 2 - 1) * 0.5 * Math.exp(-i / (SR * 0.02));
    }
    return s;
  },
  // chiado de frigideira
  sizzle() {
    const n = Math.floor(SR * 1.6), s = new Float32Array(n);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const x = Math.random() * 2 - 1;
      lp = lp * 0.55 + x * 0.45;
      const crack = Math.random() < 0.002 ? 1 : 0;
      s[i] = (x - lp) * 0.32 * Math.min(1, t * 10) * (1 - t * 0.7) + crack * 0.6;
    }
    return s;
  },
  // bolhas (poção)
  bubble() {
    const n = Math.floor(SR * 0.6), s = new Float32Array(n);
    for (let b = 0; b < 6; b++) {
      const i0 = Math.floor(Math.random() * n * 0.8), f0 = 500 + Math.random() * 600;
      let ph = 0;
      for (let i = 0; i < SR * 0.06 && i0 + i < n; i++) { const t = i / (SR * 0.06); ph += f0 * (1 + t * 1.5) / SR * 6.283; s[i0 + i] += Math.sin(ph) * 0.35 * (1 - t); }
    }
    return s;
  },
};

/** URL (blob) do som — gerado na 1ª vez. */
export function itemSound(name, arg) {
  const key = name + (arg === undefined ? '' : ':' + arg);
  if (!cache.has(key)) { try { cache.set(key, wav(GEN[name](arg))); } catch { cache.set(key, null); } }
  return cache.get(key);
}

export function playItemSound(app, name, opts = {}, arg) {
  // registro de sons do mestre (V5): arquivo importado, volume, tom ou mudo
  const rec = app.audio?.sfxAt?.('item', name);
  if (rec) {
    const k = app.audio.sfxRoute(rec, opts);
    if (!k) return;
    opts = { ...opts, volume: (opts.volume ?? 1) * k, rate: rec.rate };
  }
  const url = itemSound(name, arg);
  if (url) app.audio?.playOneShot(url, opts);
}
