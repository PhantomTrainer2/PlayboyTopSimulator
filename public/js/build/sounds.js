// Sons sintetizados do pacote G: portas (um timbre por tipo), móveis que abrem, disjuntor, cilindros e
// gerador (partida, desligamento, falha e o ronco em loop). Cada som é renderizado UMA vez (por variação)
// num OfflineAudioContext, vira um WAV (blob URL) em cache e é tocado pelo motor de áudio do núcleo:
//   playG(app, nome, { position, volume })  → app.audio.playOneShot(url, …): 3D (HRTF), distância, oclusão
//   por paredes e reverb da zona — "quanto mais perto, mais alto".
//   loopUrl('gen-loop') → URL de um loop sem emenda para app.audio.addSpot(id, { url, position, loop }).
// Nada roda por quadro; a renderização é assíncrona (fora do quadro) e fica em cache.

const SR = 22050;
const cache = new Map(); // nome → Promise<string[]> (URLs das variações)

// ---------------------------------------------------------------- WAV
function wavUrl(samples) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true);
  v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
function normalize(d, level) {
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  const k = peak > 1e-4 ? (0.92 * level) / peak : 1;
  for (let i = 0; i < d.length; i++) d[i] *= k;
  const fo = Math.min(d.length, Math.floor(SR * 0.02)); // sem estalo no fim
  for (let i = 0; i < fo; i++) d[d.length - 1 - i] *= i / fo;
  return d;
}
function rngOf(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- blocos de síntese (Web Audio offline)
function kit(ctx, r) {
  const out = ctx.destination;
  const nb = ctx.createBuffer(1, SR * 2, SR);
  const nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
  const k = {
    ctx, r,
    env(t, a, peak, decay, hold = 0, to = out) {
      const g = ctx.createGain(), p = Math.max(0.0002, peak);
      g.gain.setValueAtTime(0.0001, Math.max(0, t));
      g.gain.exponentialRampToValueAtTime(p, t + Math.max(0.001, a));
      if (hold > 0) g.gain.setValueAtTime(p, t + a + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + Math.max(0.005, decay));
      g.connect(to);
      return g;
    },
    gain(v, to = out) { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; },
    osc(type, f, t, dur, to) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.connect(to); o.start(t); o.stop(t + dur + 0.02); return o; },
    noise(t, dur, to) { const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(to); s.start(t, r() * 1.5); s.stop(t + dur + 0.02); return s; },
    filt(type, f, q, to) { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; if (to) fl.connect(to); return fl; },
    bell(t, freqs, amps, decay, to = out) { freqs.forEach((f, i) => { const g = k.env(t, 0.002, amps[i] ?? amps[amps.length - 1], decay * (1 - i * 0.12), 0, to); k.osc('sine', f, t, decay + 0.1, g); }); },
    click(t, f = 3000, amp = 0.5, q = 5, dec = 0.02, to = out) { const g = k.env(t, 0.001, amp, dec, 0, to); k.noise(t, dec + 0.04, k.filt('bandpass', f, q, g)); },
    thud(t, f0 = 120, f1 = 45, amp = 0.8, dec = 0.25, to = out) {
      const g = k.env(t, 0.003, amp, dec, 0, to); k.osc('sine', f0, t, dec + 0.1, g).frequency.exponentialRampToValueAtTime(f1, t + dec * 0.8);
      const gn = k.env(t, 0.002, amp * 0.6, dec * 0.7, 0, to); k.noise(t, dec, k.filt('lowpass', 420, 0.8, gn));
    },
    /** Rangido (atrito "gruda-solta"): serra filtrada com pulsos irregulares e altura variando. */
    creak(t, dur, { f0 = 40, f1 = 75, f2 = 55, bands = [650, 1500], q = 8, amp = 0.5, stutter = 0.6 } = {}) {
      const g = k.env(t, 0.05, amp, dur * 0.35, dur * 0.55);
      const am = ctx.createGain(); am.gain.value = 1; am.connect(g);
      const o = k.osc('sawtooth', f0, t, dur);
      for (const b of bands) o.connect(k.filt('bandpass', b * (0.85 + r() * 0.3), q, am));
      o.frequency.setValueAtTime(f0 * (0.9 + r() * 0.2), t);
      o.frequency.linearRampToValueAtTime(f1 * (0.9 + r() * 0.2), t + dur * 0.45);
      o.frequency.linearRampToValueAtTime(f2 * (0.9 + r() * 0.2), t + dur);
      const lfo = k.osc('sine', 7 + r() * 9, t, dur); lfo.connect(k.gain(f0 * 0.3, o.frequency));
      // "trancos" do atrito
      let tt = t;
      while (tt < t + dur) { am.gain.setTargetAtTime(r() < stutter ? 0.25 + r() * 0.3 : 1, tt, 0.015); tt += 0.04 + r() * 0.12; }
      const gn = k.env(t, 0.05, amp * 0.07, dur * 0.8); k.noise(t, dur, k.filt('bandpass', 2600, 1.4, gn));
    },
    /** Rolamento (trilho/rodinhas): ruído grave com "tiques" periódicos. */
    roll(t, dur, { f = 320, amp = 0.35, tick = 18, tickF = 1800 } = {}) {
      const g = k.env(t, 0.06, amp, 0.15, Math.max(0, dur - 0.2)); k.noise(t, dur, k.filt('lowpass', f, 0.9, g));
      const g2 = k.env(t, 0.06, amp * 0.5, 0.15, Math.max(0, dur - 0.2)); k.noise(t, dur, k.filt('bandpass', f * 2.2, 2, g2));
      for (let tt = t + 0.03; tt < t + dur - 0.05; tt += 1 / tick * (0.8 + r() * 0.4)) k.click(tt, tickF * (0.8 + r() * 0.4), 0.06, 4, 0.012);
    },
    whoosh(t, dur, amp = 0.15, f0 = 500, f1 = 1800) {
      const g = k.env(t, dur * 0.4, amp, dur * 0.6); const fl = k.filt('bandpass', f0, 0.8, g);
      fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.5); fl.frequency.exponentialRampToValueAtTime(f0, t + dur);
      k.noise(t, dur, fl);
    },
    metal(t, base = 300, amp = 0.3, decay = 0.9) { k.bell(t, [base, base * 2.76, base * 5.4, base * 8.93].map(f => f * (0.97 + r() * 0.06)), [amp, amp * 0.6, amp * 0.4, amp * 0.25], decay); },
    rattle(t, dur, n = 10, f = 2500, amp = 0.12) { for (let i = 0; i < n; i++) k.click(t + r() * dur, f * (0.6 + r() * 0.9), amp * (0.4 + r() * 0.6), 6, 0.015 + r() * 0.02); },
  };
  return k;
}

// ---------------------------------------------------------------- definições
// fn(k, r) desenha a partir de t = 0.01; dur = duração total renderizada; level = volume relativo.
const D = {};
const def = (name, dur, level, fn, variants = 3) => { D[name] = { dur, level, fn, variants }; };

// portas — madeira comum
def('door-wood-open', 1.0, 0.7, (k, r) => { k.click(0.01, 2600, 0.45, 6); k.click(0.06, 3400, 0.3, 6); k.creak(0.08, 0.35 + r() * 0.2, { amp: 0.18, f0: 55, f1: 80, f2: 60 }); k.whoosh(0.05, 0.6, 0.06); });
def('door-wood-close', 0.8, 0.85, (k, r) => { k.whoosh(0.0, 0.25, 0.05); k.thud(0.2, 120 + r() * 20, 45, 0.9, 0.28); k.click(0.23, 3000, 0.35, 5); k.rattle(0.3, 0.15, 4, 1200, 0.06); });
// velha rangendo (abre devagar)
def('door-old-open', 3.2, 0.8, (k, r) => { k.click(0.01, 1800, 0.4, 4, 0.04); k.creak(0.15, 2.4 + r() * 0.5, { amp: 0.55, f0: 34, f1: 70, f2: 44, bands: [560, 1250, 2300], q: 9, stutter: 0.75 }); k.whoosh(0.2, 2.2, 0.05, 300, 900); });
def('door-old-close', 2.0, 0.85, (k, r) => { k.creak(0.0, 0.9 + r() * 0.3, { amp: 0.35, f0: 60, f1: 45, f2: 35, stutter: 0.8 }); k.thud(1.0, 100, 38, 0.95, 0.4); k.rattle(1.05, 0.35, 8, 900, 0.1); k.click(1.04, 2200, 0.3, 4); });
// metal
def('door-metal-open', 1.6, 0.75, (k, r) => { k.click(0.01, 2200, 0.6, 7, 0.03); k.metal(0.02, 520, 0.12, 0.4); k.creak(0.12, 0.9, { amp: 0.22, f0: 28, f1: 40, f2: 30, bands: [320, 760], q: 6, stutter: 0.4 }); });
def('door-metal-close', 2.0, 1.0, (k, r) => { k.thud(0.02, 90, 35, 1, 0.4); k.metal(0.02, 180 + r() * 40, 0.35, 1.6); k.click(0.05, 2400, 0.5, 6); k.rattle(0.1, 0.4, 6, 3000, 0.08); });
// vidro
def('door-glass-open', 0.9, 0.6, (k, r) => { k.click(0.01, 4200, 0.35, 8); k.whoosh(0.03, 0.55, 0.07, 800, 2400); k.bell(0.05, [2800, 4100, 5900], [0.03, 0.02, 0.015], 0.3); });
def('door-glass-close', 1.0, 0.7, (k, r) => { k.thud(0.05, 160, 70, 0.45, 0.15); k.bell(0.06, [2400 + r() * 300, 3700, 5200, 7100], [0.08, 0.05, 0.04, 0.03], 0.6); k.rattle(0.07, 0.25, 6, 5000, 0.05); });
// de correr (trilho)
def('door-slide-open', 1.2, 0.65, (k, r) => { k.click(0.01, 2400, 0.25, 5); k.roll(0.04, 0.8, { f: 380, amp: 0.35, tick: 16 }); k.thud(0.85, 140, 70, 0.35, 0.12); });
def('door-slide-close', 1.2, 0.7, (k, r) => { k.roll(0.01, 0.75, { f: 360, amp: 0.35, tick: 16 }); k.thud(0.78, 130, 55, 0.7, 0.2); k.click(0.8, 2800, 0.3, 5); });
// automática (shopping): motor + pneumático
def('door-auto-open', 1.3, 0.55, (k, r) => {
  const g = k.env(0.01, 0.08, 0.22, 0.35, 0.6); const o = k.osc('sawtooth', 95, 0.01, 1.1, k.filt('lowpass', 700, 1.5, g)); o.frequency.linearRampToValueAtTime(150, 0.4); o.frequency.linearRampToValueAtTime(110, 1.0);
  const gh = k.env(0.02, 0.05, 0.08, 0.5, 0.2); k.noise(0.02, 0.8, k.filt('highpass', 3500, 0.7, gh)); k.whoosh(0.1, 0.9, 0.05, 600, 1500); k.thud(1.0, 160, 90, 0.2, 0.1);
});
def('door-auto-close', 1.3, 0.55, (k, r) => {
  const g = k.env(0.01, 0.08, 0.2, 0.3, 0.6); const o = k.osc('sawtooth', 140, 0.01, 1.0, k.filt('lowpass', 650, 1.5, g)); o.frequency.linearRampToValueAtTime(90, 0.9);
  k.whoosh(0.05, 0.8, 0.05, 500, 1300); k.thud(0.95, 150, 70, 0.35, 0.12); k.click(0.97, 3800, 0.15, 6);
});
// shoji / fusuma (papel e madeira leve)
def('door-shoji-open', 0.9, 0.5, (k, r) => { const g = k.env(0.01, 0.08, 0.2, 0.25, 0.35); k.noise(0.01, 0.7, k.filt('bandpass', 2200 + r() * 600, 0.9, g)); k.roll(0.02, 0.6, { f: 900, amp: 0.08, tick: 30, tickF: 3500 }); k.click(0.68, 1600, 0.2, 3, 0.03); });
def('door-shoji-close', 0.9, 0.55, (k, r) => { const g = k.env(0.01, 0.08, 0.2, 0.2, 0.35); k.noise(0.01, 0.6, k.filt('bandpass', 2000 + r() * 600, 0.9, g)); k.click(0.6, 1300, 0.45, 3, 0.05); k.thud(0.6, 220, 120, 0.25, 0.08); });
// portão (grade de ferro)
def('door-gate-open', 2.0, 0.7, (k, r) => { k.click(0.01, 2000, 0.5, 6, 0.03); k.metal(0.02, 640, 0.1, 0.5); k.creak(0.1, 1.4, { amp: 0.4, f0: 52, f1: 95, f2: 70, bands: [900, 1900], q: 10, stutter: 0.7 }); k.rattle(0.15, 1.2, 12, 2600, 0.07); });
def('door-gate-close', 1.8, 0.85, (k, r) => { k.creak(0.0, 0.5, { amp: 0.25, f0: 80, f1: 60, f2: 50, bands: [900, 1900], q: 10 }); k.metal(0.5, 260, 0.35, 1.2); k.click(0.52, 2200, 0.5, 6); k.rattle(0.55, 0.5, 10, 2400, 0.08); });
// porta de cela (grades que correm)
def('door-cell-open', 1.8, 0.8, (k, r) => { k.click(0.01, 1900, 0.6, 5, 0.05); k.metal(0.02, 380, 0.15, 0.5); const g = k.env(0.08, 0.1, 0.25, 0.3, 0.9); const f = k.filt('bandpass', 1400, 3, g); k.noise(0.08, 1.2, f); k.roll(0.08, 1.2, { f: 260, amp: 0.3, tick: 22, tickF: 1500 }); k.metal(1.3, 300, 0.25, 0.9); });
def('door-cell-close', 2.4, 1.0, (k, r) => { k.roll(0.0, 0.7, { f: 280, amp: 0.3, tick: 24, tickF: 1500 }); k.thud(0.72, 85, 32, 1, 0.45); k.metal(0.72, 150 + r() * 30, 0.45, 2.0); k.click(0.75, 1800, 0.6, 5); });
// porta de enrolar (aço ondulado)
def('door-rollup-open', 2.2, 0.75, (k, r) => { let tt = 0.05; while (tt < 1.9) { k.click(tt, 1100 + r() * 900, 0.18, 3, 0.02); tt += 0.025 + r() * 0.02; } k.roll(0.05, 1.9, { f: 220, amp: 0.25, tick: 10, tickF: 900 }); k.metal(1.95, 420, 0.1, 0.4); });
def('door-rollup-close', 2.2, 0.85, (k, r) => { let tt = 0.02; while (tt < 1.6) { k.click(tt, 1100 + r() * 900, 0.2, 3, 0.02); tt += 0.022 + r() * 0.02; } k.thud(1.65, 90, 35, 1, 0.35); k.metal(1.65, 200, 0.3, 1.0); });
// vai-e-vem (dupla de abrir)
def('door-double-open', 1.2, 0.7, (k, r) => { k.click(0.01, 2600, 0.4, 6); k.creak(0.06, 0.4, { amp: 0.16 }); k.creak(0.2, 0.4, { amp: 0.14 }); k.whoosh(0.05, 0.7, 0.07); });
def('door-double-close', 1.0, 0.85, (k, r) => { k.thud(0.15, 120, 45, 0.8, 0.25); k.thud(0.24, 110, 42, 0.6, 0.22); k.click(0.27, 3000, 0.3, 5); });
// trancar / destrancar pesados
def('door-latch', 0.5, 0.6, (k, r) => { k.click(0.01, 2600, 0.5, 6); k.click(0.12, 3300, 0.4, 6); k.bell(0.12, [1950, 3170], [0.06, 0.03], 0.2); });

// móveis
def('furn-wardrobe-open', 1.1, 0.55, (k, r) => { k.click(0.01, 2800, 0.3, 6); k.creak(0.05, 0.5 + r() * 0.3, { amp: 0.2, f0: 70, f1: 110, f2: 85, bands: [900, 2000], q: 9 }); k.whoosh(0.05, 0.5, 0.04); });
def('furn-wardrobe-close', 0.6, 0.6, (k, r) => { k.thud(0.05, 170, 70, 0.6, 0.18); k.click(0.07, 3200, 0.3, 6); k.rattle(0.1, 0.15, 3, 1800, 0.05); });
def('furn-cabinet-open', 0.8, 0.5, (k, r) => { k.click(0.01, 3200, 0.35, 6); k.creak(0.04, 0.3, { amp: 0.12, f0: 90, f1: 130, f2: 100, bands: [1200, 2400], q: 9 }); });
def('furn-cabinet-close', 0.5, 0.55, (k, r) => { k.thud(0.02, 200, 90, 0.5, 0.12); k.click(0.03, 3500, 0.35, 6); });
def('furn-drawer-open', 0.7, 0.55, (k, r) => { k.roll(0.01, 0.35, { f: 500, amp: 0.3, tick: 25, tickF: 1500 }); k.rattle(0.15, 0.3, 6, 2600, 0.08); k.thud(0.37, 220, 120, 0.2, 0.06); });
def('furn-drawer-close', 0.6, 0.6, (k, r) => { k.roll(0.01, 0.28, { f: 500, amp: 0.3, tick: 25, tickF: 1500 }); k.thud(0.3, 190, 80, 0.55, 0.12); k.rattle(0.32, 0.15, 5, 2400, 0.06); });
def('furn-fridge-open', 1.2, 0.6, (k, r) => {
  const g = k.env(0.01, 0.005, 0.5, 0.08); const f = k.filt('lowpass', 900, 2, g); f.frequency.setValueAtTime(400, 0.01); f.frequency.exponentialRampToValueAtTime(2200, 0.09); k.noise(0.01, 0.12, f); // vedação "plóc"
  k.bell(0.12, [3100, 4700], [0.04, 0.03], 0.25); k.bell(0.18, [2600, 3900], [0.03, 0.02], 0.2); // garrafas tilintando
  const gh = k.env(0.15, 0.2, 0.05, 0.4, 0.4); k.osc('sine', 120, 0.15, 1, gh); k.osc('sine', 240, 0.15, 1, k.gain(0.3, gh));
});
def('furn-fridge-close', 0.7, 0.65, (k, r) => { k.thud(0.02, 140, 60, 0.6, 0.18); const g = k.env(0.03, 0.003, 0.25, 0.05); k.noise(0.03, 0.08, k.filt('lowpass', 600, 1, g)); k.bell(0.06, [2900, 4300], [0.03, 0.02], 0.2); });
def('furn-freezer-open', 1.2, 0.6, (k, r) => { const g = k.env(0.01, 0.01, 0.45, 0.15); const f = k.filt('lowpass', 500, 2, g); f.frequency.exponentialRampToValueAtTime(1800, 0.15); k.noise(0.01, 0.2, f); const gh = k.env(0.1, 0.3, 0.06, 0.6, 0.2); k.noise(0.1, 1, k.filt('highpass', 5000, 0.6, gh)); });
def('furn-freezer-close', 0.7, 0.7, (k, r) => { k.thud(0.02, 120, 45, 0.75, 0.22); const g = k.env(0.04, 0.003, 0.2, 0.05); k.noise(0.04, 0.08, k.filt('lowpass', 500, 1, g)); });
def('furn-locker-open', 0.9, 0.6, (k, r) => { k.click(0.01, 2400, 0.55, 7, 0.03); k.metal(0.03, 780 + r() * 120, 0.08, 0.35); k.bell(0.05, [410, 1130], [0.05, 0.03], 0.5); });
def('furn-locker-close', 1.0, 0.8, (k, r) => { k.thud(0.02, 160, 60, 0.6, 0.14); k.metal(0.02, 500 + r() * 100, 0.2, 0.7); k.click(0.04, 2600, 0.5, 6); k.rattle(0.06, 0.2, 5, 3200, 0.06); });
def('furn-coffin-open', 1.8, 0.75, (k, r) => { const g = k.env(0.02, 0.15, 0.4, 0.4, 0.9); const am = k.ctx.createGain(); am.connect(g); k.noise(0.02, 1.5, k.filt('lowpass', 350, 1.2, am)); let tt = 0.02; while (tt < 1.4) { am.gain.setTargetAtTime(0.4 + r() * 0.6, tt, 0.03); tt += 0.05 + r() * 0.1; } k.creak(0.1, 1.0, { amp: 0.12, f0: 30, f1: 45, f2: 35, bands: [400, 900] }); });
def('furn-coffin-close', 1.0, 0.9, (k, r) => { k.thud(0.05, 90, 30, 1, 0.45); const g = k.env(0.0, 0.05, 0.25, 0.15, 0.05); k.noise(0.0, 0.25, k.filt('lowpass', 400, 1, g)); });
def('furn-microwave-open', 0.6, 0.5, (k, r) => { k.click(0.01, 1800, 0.5, 4, 0.03); k.thud(0.03, 260, 140, 0.25, 0.08); k.bell(0.05, [1600], [0.03], 0.2); });
def('furn-microwave-close', 0.9, 0.55, (k, r) => { k.thud(0.01, 240, 110, 0.4, 0.08); k.click(0.02, 2400, 0.4, 5); const g = k.env(0.25, 0.005, 0.12, 0.08, 0.12); k.osc('square', 2000, 0.25, 0.25, k.filt('lowpass', 4000, 0.7, g)); });
def('furn-safe-open', 2.0, 0.75, (k, r) => { for (let i = 0; i < 7; i++) k.click(0.02 + i * 0.09 + r() * 0.03, 3600, 0.25, 9, 0.012); k.click(0.75, 1500, 0.6, 4, 0.05); k.metal(0.76, 260, 0.12, 0.5); k.creak(0.85, 0.9, { amp: 0.25, f0: 26, f1: 36, f2: 30, bands: [300, 700], q: 7 }); });
def('furn-safe-close', 1.4, 0.9, (k, r) => { k.thud(0.02, 80, 30, 1, 0.4); k.metal(0.02, 210, 0.25, 0.9); k.click(0.35, 1600, 0.6, 4, 0.04); k.click(0.45, 1900, 0.5, 4, 0.04); });
def('furn-crate-open', 1.0, 0.6, (k, r) => { k.creak(0.01, 0.5, { amp: 0.25, f0: 80, f1: 140, f2: 110, bands: [1400, 2800], q: 12, stutter: 0.8 }); k.thud(0.55, 180, 90, 0.35, 0.12); });
def('furn-crate-close', 0.6, 0.75, (k, r) => { k.thud(0.02, 150, 60, 0.85, 0.2); k.rattle(0.04, 0.2, 5, 1500, 0.08); });
def('furn-bin-open', 0.6, 0.55, (k, r) => { k.thud(0.02, 300, 160, 0.35, 0.08); k.rattle(0.03, 0.2, 5, 1100, 0.07); });
def('furn-bin-close', 0.6, 0.7, (k, r) => { k.thud(0.02, 260, 110, 0.7, 0.1); k.click(0.03, 1200, 0.4, 3, 0.04); });

// disjuntor, cilindros e gerador
def('breaker-flip', 0.6, 0.8, (k, r) => { k.click(0.01, 1700, 0.8, 4, 0.03); k.thud(0.02, 260, 110, 0.4, 0.06); k.metal(0.02, 900, 0.06, 0.25); });
def('fuse-insert', 1.0, 0.65, (k, r) => { k.click(0.01, 2600, 0.5, 6); k.click(0.1, 1900, 0.6, 5, 0.03); const gz = k.env(0.14, 0.003, 0.25, 0.12); k.noise(0.14, 0.18, k.filt('highpass', 4000, 0.8, gz)); const gh = k.env(0.16, 0.1, 0.12, 0.5, 0.1); k.osc('sawtooth', 120, 0.16, 0.8, k.filt('lowpass', 500, 1, gh)); });
def('fuse-remove', 0.6, 0.6, (k, r) => { k.click(0.01, 1900, 0.5, 5, 0.03); k.click(0.12, 2800, 0.35, 6); });
def('power-down', 1.0, 0.5, (k, r) => { const g = k.env(0.01, 0.01, 0.2, 0.7); const o = k.osc('sawtooth', 240, 0.01, 0.8, k.filt('lowpass', 900, 1, g)); o.frequency.exponentialRampToValueAtTime(40, 0.75); k.click(0.01, 1800, 0.4, 4); });

// V8 (2.4g): batida forte na porta/janela — UMA pancada grave (o cliente toca 3 em sequência, cada uma com variação própria)
def('knock-wood', 0.9, 1.0, (k, r) => { k.thud(0.01, 105 + r() * 25, 38, 1.0, 0.34); k.thud(0.012, 190, 70, 0.55, 0.12); k.click(0.012, 700, 0.55, 2, 0.05); const g = k.env(0.015, 0.004, 0.25, 0.28); k.noise(0.015, 0.3, k.filt('lowpass', 260, 1, g)); k.rattle(0.05, 0.12, 4, 1400, 0.05); });
def('knock-metal', 1.4, 1.0, (k, r) => { k.thud(0.01, 90 + r() * 20, 32, 1.0, 0.3); k.metal(0.012, 150 + r() * 40, 0.4, 1.1); k.metal(0.014, 340, 0.16, 0.6); k.click(0.012, 1800, 0.5, 4, 0.03); k.rattle(0.06, 0.25, 6, 3000, 0.06); });
def('knock-glass', 1.0, 0.85, (k, r) => { k.thud(0.01, 140, 60, 0.7, 0.2); k.bell(0.012, [2100 + r() * 300, 3300, 4700, 6400], [0.07, 0.05, 0.035, 0.025], 0.55); k.click(0.012, 3500, 0.35, 6, 0.02); k.rattle(0.03, 0.3, 8, 5200, 0.04); });
// V8 (2.4e): panela explodindo (estrondo grave + clangor de metal + chiado)
def('kitchen-boom', 2.2, 1.0, (k, r) => {
  k.thud(0.01, 150, 30, 1.0, 0.5); k.thud(0.02, 90, 28, 0.9, 0.7);
  const g = k.env(0.01, 0.01, 0.6, 0.7); k.noise(0.01, 0.8, k.filt('lowpass', 1400, 0.7, g));
  k.metal(0.05, 420 + r() * 60, 0.35, 1.2); k.metal(0.12, 640, 0.22, 0.9);
  k.rattle(0.15, 1.0, 14, 2200, 0.1);
  const gh = k.env(0.3, 0.1, 0.12, 1.2, 0.3); k.noise(0.3, 1.5, k.filt('highpass', 4200, 0.7, gh));
  k.thud(1.0, 180, 80, 0.35, 0.12); k.thud(1.2, 210, 90, 0.25, 0.1); // panela e talheres caindo no chão
}, 2);

/** Motor a diesel: fundamental + harmônicos com pulsação de explosão (rate = rotação). */
function engineTone(k, t, dur, { f = 28, amp = 0.4, rate = 14, a = 0.3, d = 0.3, hold = null, f1 = null } = {}) {
  const g = k.env(t, a, amp, d, hold ?? Math.max(0, dur - a - d));
  const am = k.ctx.createGain(); am.gain.value = 0.6; am.connect(g);
  const lfo = k.osc('square', rate, t, dur); lfo.connect(k.gain(0.4, am.gain));
  const lp = k.filt('lowpass', 520, 0.9, am);
  const o1 = k.osc('sawtooth', f, t, dur, lp), o2 = k.osc('square', f * 2, t, dur, k.gain(0.35, lp));
  if (f1) { o1.frequency.linearRampToValueAtTime(f1, t + dur); o2.frequency.linearRampToValueAtTime(f1 * 2, t + dur); lfo.frequency.linearRampToValueAtTime(rate * f1 / f, t + dur); }
  const gn = k.env(t, a, amp * 0.25, d, hold ?? Math.max(0, dur - a - d)); k.noise(t, dur, k.filt('bandpass', 180, 0.7, gn));
}
def('gen-start', 3.4, 0.9, (k, r) => {
  k.click(0.01, 1600, 0.6, 4, 0.04);
  // motor de arranque: "rrr-rrr-rrr"
  const g = k.env(0.05, 0.05, 0.3, 0.1, 1.15); const am = k.ctx.createGain(); am.gain.value = 0.5; am.connect(g);
  k.osc('square', 5.5, 0.05, 1.3).connect(k.gain(0.5, am.gain));
  const st = k.osc('sawtooth', 160, 0.05, 1.3, k.filt('bandpass', 700, 2, am)); st.frequency.linearRampToValueAtTime(220, 1.3);
  // pega no tranco: explosões irregulares que viram ronco
  for (let i = 0; i < 9; i++) { const tt = 1.05 + i * (0.11 - i * 0.006) + r() * 0.03; k.thud(tt, 95, 50, 0.35 + i * 0.03, 0.09); }
  engineTone(k, 1.35, 2.0, { f: 34, f1: 28, amp: 0.45, rate: 18, a: 0.4, d: 0.05, hold: 1.55 });
  k.metal(1.4, 700, 0.03, 0.4);
}, 2);
def('gen-stop', 3.0, 0.85, (k, r) => {
  k.click(0.01, 1600, 0.6, 4, 0.04);
  engineTone(k, 0.01, 2.2, { f: 28, f1: 9, amp: 0.45, rate: 14, a: 0.01, d: 1.0, hold: 1.1 });
  for (let i = 0; i < 5; i++) k.thud(1.4 + i * (0.16 + i * 0.06) + r() * 0.04, 80, 40, 0.3 - i * 0.04, 0.12);
  k.metal(2.6, 380, 0.06, 0.3); k.rattle(2.4, 0.4, 5, 1500, 0.06);
}, 2);
def('gen-fail', 2.0, 0.8, (k, r) => {
  k.click(0.01, 1600, 0.6, 4, 0.04);
  const g = k.env(0.05, 0.05, 0.28, 0.2, 1.1); const am = k.ctx.createGain(); am.gain.value = 0.5; am.connect(g);
  k.osc('square', 4.5, 0.05, 1.4).connect(k.gain(0.5, am.gain));
  const st = k.osc('sawtooth', 150, 0.05, 1.4, k.filt('bandpass', 650, 2, am)); st.frequency.linearRampToValueAtTime(110, 1.4);
  k.thud(0.7, 90, 50, 0.25, 0.1); k.click(1.5, 1400, 0.5, 4, 0.05);
}, 2);

// ---------------------------------------------------------------- renderização
async function renderOne(name, variant) {
  const d = D[name];
  const ctx = new OfflineAudioContext(1, Math.ceil(d.dur * SR), SR);
  const r = rngOf(((name.length * 7919) ^ (variant * 104729)) + name.charCodeAt(0) * 31 + name.charCodeAt(name.length - 1));
  d.fn(kit(ctx, r), r);
  const buf = await ctx.startRendering();
  return wavUrl(normalize(buf.getChannelData(0), d.level));
}

/** URLs (variações) de um som; renderiza na primeira vez. */
export function soundUrls(name) {
  if (!D[name]) return Promise.resolve([]);
  let p = cache.get(name);
  if (!p) {
    p = (async () => { const out = []; for (let v = 0; v < D[name].variants; v++) out.push(await renderOne(name, v)); return out; })().catch(err => { console.warn('[sons G]', name, err); cache.delete(name); return []; });
    cache.set(name, p);
  }
  return p;
}
export const hasSound = name => !!D[name];
export const SOUND_NAMES = Object.keys(D);

/** Toca um som do pacote G em 3D (posição opcional). Silencioso se o áudio não estiver liberado. */
export function playG(app, name, opts = {}) {
  const audio = app?.audio || app;
  if (!audio?.ctx || audio.ctx.state !== 'running' || !D[name]) return;
  // registro de sons do mestre (V5): arquivo importado, volume, tom ou mudo para este som
  const rec = audio.sfxAt?.('g', name);
  if (rec) {
    const o = { refDistance: 1.5, maxDistance: 35, ...opts };
    const k = audio.sfxRoute(rec, o);
    if (!k) return;
    opts = { ...o, volume: (opts.volume ?? 1) * k, rate: rec.rate };
  }
  soundUrls(name).then(urls => { if (urls.length) audio.playOneShot(urls[Math.floor(Math.random() * urls.length)], { refDistance: 1.5, maxDistance: 35, ...opts }); });
}

/** Pré-renderiza (ocioso, em pedaços) para o 1º toque não atrasar. */
export function warmSounds(names = SOUND_NAMES) {
  const list = names.filter(n => D[n] && !cache.has(n));
  const idle = globalThis.requestIdleCallback || (fn => setTimeout(fn, 200));
  const step = () => { const n = list.shift(); if (!n) return; soundUrls(n).then(() => idle(step)); };
  idle(step);
}

// ---------------------------------------------------------------- loops (amostras escritas à mão: período exato)
const loops = new Map();
/** Loop sem emenda: 'gen-loop' (gerador a diesel em marcha lenta) ou 'hum' (zumbido elétrico 60 Hz). */
export function loopUrl(name = 'gen-loop') {
  let u = loops.get(name);
  if (u) return u;
  const dur = 2.0, n = Math.round(dur * SR);
  const d = new Float32Array(n);
  const r = rngOf(name === 'hum' ? 77 : 1234);
  // ruído periódico filtrado (passa-baixas circular: 2 voltas para assentar)
  const raw = new Float32Array(n); for (let i = 0; i < n; i++) raw[i] = r() * 2 - 1;
  const lp = (src, a) => { const o = new Float32Array(n); let y = 0; for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { y += a * (src[i] - y); o[i] = y; } return o; };
  const TAU = Math.PI * 2;
  if (name === 'hum') {
    const nz = lp(raw, 0.3);
    for (let i = 0; i < n; i++) { const t = i / SR; d[i] = 0.5 * Math.sin(TAU * 60 * t) + 0.25 * Math.sin(TAU * 120 * t) + 0.12 * Math.sin(TAU * 180 * t) + 0.05 * nz[i]; }
  } else {
    // 25 Hz de explosões (múltiplo de 0,5 Hz = ciclos inteiros em 2 s) + harmônicos + chiado mecânico
    const nz = lp(raw, 0.08), hiss = lp(raw, 0.6);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const fire = Math.pow(0.5 + 0.5 * Math.sin(TAU * 12.5 * t), 3); // pulsação
      const wob = 1 + 0.08 * Math.sin(TAU * 0.5 * t) + 0.05 * Math.sin(TAU * 1.5 * t + 1);
      let s = 0;
      for (let h = 1; h <= 8; h++) s += Math.sin(TAU * 25 * h * t + h * 0.7) / (h * 0.9);
      d[i] = (0.32 * s * (0.45 + 0.55 * fire) + 0.6 * nz[i] * (0.5 + fire) + 0.05 * hiss[i]) * wob;
    }
  }
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < n; i++) d[i] *= 0.85 / (peak || 1);
  u = wavUrl(d);
  loops.set(name, u);
  return u;
}
