// Síntese procedural de passos (pedido 31). Módulo puro, sem dependências: roda no navegador (gera os bancos
// de amostras sob demanda) e no Node (análise offline do espectro e da variação entre amostras).
//
// Cada passo = calcanhar + rolagem/ponta do pé (40–120 ms depois) com o caráter do piso: baque, estalo,
// ressonâncias (madeira, metal, cerâmica), grãos (cascalho, neve, areia, grama), respingos (água, poça, lama).
// Camadas extras: chão molhado (película fina), roupa encharcada, raspão, rangido de tábua, salto alto,
// armadura metálica, chiado de borracha.
//
//   renderVariant('gravel', 7, 48000) → Float32Array (pico normalizado em ~0,89)
//   BANK_INFO.gravel → { count, gain, kind: 'base' | 'layer' }

const TAU = Math.PI * 2;

/** Gerador pseudoaleatório determinístico (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** Biquad (RBJ). type: lp | hp | bp | peak */
class Biquad {
  constructor(type, f, q, sr, gainDb = 0) { this.type = type; this.sr = sr; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(f, q, gainDb); }
  set(f, q, gainDb = 0) {
    const sr = this.sr;
    f = Math.max(10, Math.min(f, sr * 0.45));
    const w = TAU * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * Math.max(0.05, q));
    let b0, b1, b2, a0, a1, a2;
    if (this.type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (this.type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (this.type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else { const A = Math.pow(10, gainDb / 40); b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  p(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

let _tmp = new Float32Array(1 << 15);
const tmp = n => (_tmp.length >= n ? _tmp : (_tmp = new Float32Array(n * 2)));

/** Ajudante de síntese ligado a um buffer de saída. */
class Syn {
  constructor(sr, dur, r) { this.sr = sr; this.out = new Float32Array(Math.ceil(sr * dur)); this.r = r; }
  u(a, b) { return a + (b - a) * this.r(); }
  lu(a, b) { return a * Math.pow(b / a, this.r()); }
  chance(p) { return this.r() < p; }
  pick(list) { return list[Math.floor(this.r() * list.length) % list.length]; }
  /** Soma tmp[0..n) normalizado pelo pico (ganho g = pico da camada) a partir de i0. */
  _mix(n, i0, g) {
    const t = _tmp, o = this.out;
    let pk = 0;
    for (let i = 0; i < n; i++) { const v = Math.abs(t[i]); if (v > pk) pk = v; }
    if (pk < 1e-9) return;
    const k = g / pk;
    for (let i = 0; i < n && i0 + i < o.length; i++) o[i0 + i] += t[i] * k;
  }
  /** Rajada de ruído filtrada com envelope ataque/decaimento exponencial. f: [['lp', f, q], …] */
  noise({ t = 0, a = 0.001, d = 0.02, g = 1, f = [], len = null, hold = 0 }) {
    const sr = this.sr, r = this.r;
    const L = Math.min(Math.ceil(sr * (len ?? (a + hold + d * 7))), this.out.length - Math.floor(t * sr));
    if (L <= 0) return;
    const buf = tmp(L);
    const fl = f.map(([ty, fr, q, gd]) => new Biquad(ty, fr, q ?? 0.707, sr, gd || 0));
    for (let i = 0; i < L; i++) {
      const tt = i / sr;
      const e = (1 - Math.exp(-tt / a)) * (tt < a + hold ? 1 : Math.exp(-(tt - a - hold) / d));
      let x = (r() * 2 - 1);
      for (const b of fl) x = b.p(x);
      buf[i] = x * e;
    }
    this._mix(L, Math.floor(t * sr), g);
  }
  /** Ruído em passa-faixa com centro varrendo de f0 a f1 (exponencial). */
  sweep({ t = 0, a = 0.005, d = 0.06, g = 1, f0 = 900, f1 = 300, q = 3, len = null, pre = [] }) {
    const sr = this.sr, r = this.r;
    const L = Math.min(Math.ceil(sr * (len ?? (a + d * 6))), this.out.length - Math.floor(t * sr));
    if (L <= 0) return;
    const buf = tmp(L);
    const bp = new Biquad('bp', f0, q, sr);
    const fl = pre.map(([ty, fr, qq]) => new Biquad(ty, fr, qq ?? 0.707, sr));
    for (let i = 0; i < L; i++) {
      const tt = i / sr;
      if ((i & 31) === 0) bp.set(f0 * Math.pow(f1 / f0, Math.min(1, i / L)), q);
      const e = (1 - Math.exp(-tt / a)) * Math.exp(-tt / d);
      let x = r() * 2 - 1;
      for (const b of fl) x = b.p(x);
      buf[i] = bp.p(x) * e;
    }
    this._mix(L, Math.floor(t * sr), g);
  }
  /** Senoide com glissando exponencial (baque grave, bolhas, gotas, chiado de borracha). */
  tone({ t = 0, f0 = 100, f1 = null, a = 0.001, d = 0.03, g = 1, len = null, vib = 0, vibF = 30, h2 = 0 }) {
    const sr = this.sr;
    f1 ??= f0;
    const L = Math.min(Math.ceil(sr * (len ?? (a + d * 6))), this.out.length - Math.floor(t * sr));
    if (L <= 0) return;
    const buf = tmp(L);
    let ph = this.r() * TAU;
    for (let i = 0; i < L; i++) {
      const tt = i / sr, k = i / L;
      const f = f0 * Math.pow(f1 / f0, k) * (1 + vib * Math.sin(TAU * vibF * tt));
      ph += TAU * f / sr;
      const e = (1 - Math.exp(-tt / a)) * Math.exp(-tt / d);
      buf[i] = (Math.sin(ph) + h2 * Math.sin(2 * ph)) * e;
    }
    this._mix(L, Math.floor(t * sr), g);
  }
  /** Modos ressonantes (senoides amortecidas, por recorrência): [[freq, decaimento s, ganho], …] */
  modes({ t = 0, list = [], a = 0.0006, g = 1 }) {
    const sr = this.sr;
    const dmax = Math.max(...list.map(m => m[1]));
    const L = Math.min(Math.ceil(sr * (a + dmax * 6)), this.out.length - Math.floor(t * sr));
    if (L <= 0) return;
    const buf = tmp(L);
    buf.fill(0, 0, L);
    for (const [f, d, gm] of list) {
      if (f >= sr * 0.45) continue;
      const w = TAU * f / sr, ph0 = this.r() * TAU, rr = Math.exp(-1 / (d * sr)), c2 = 2 * rr * Math.cos(w), r2 = rr * rr;
      let y1 = gm * Math.sin(ph0 - w) / rr, y2 = gm * Math.sin(ph0 - 2 * w) / r2;
      const Lm = Math.min(L, Math.ceil(d * sr * 7));
      for (let i = 0; i < Lm; i++) { const y = c2 * y1 - r2 * y2; y2 = y1; y1 = y; buf[i] += y; }
    }
    const ka = 1 / (a * sr);
    for (let i = 0; i < L; i++) buf[i] *= 1 - Math.exp(-i * ka);
    this._mix(L, Math.floor(t * sr), g);
  }
  /** Grãos curtos (estalos de cascalho, neve, folhas, areia). */
  grains({ t = 0, span = 0.05, n = 20, dur = [0.0008, 0.003], f = [1500, 6000], q = 2.5, g = [0.2, 1], skew = 1.6, gain = 1 }) {
    const sr = this.sr, o = this.out;
    for (let k = 0; k < n; k++) {
      const tt = t + span * Math.pow(this.r(), skew);
      const L = Math.ceil(sr * this.u(dur[0], dur[1]) * 4);
      const i0 = Math.floor(tt * sr);
      if (i0 + L >= o.length) continue;
      const bp = new Biquad('bp', this.lu(f[0], f[1]), q, sr);
      const tau = L / 4 / sr, amp = gain * this.u(g[0], g[1]) * this.u(0.4, 1) ** 2;
      let pk = 0;
      const buf = tmp(L);
      for (let i = 0; i < L; i++) { const x = bp.p(this.r() * 2 - 1) * Math.exp(-(i / sr) / tau) * Math.min(1, i / 6); buf[i] = x; if (Math.abs(x) > pk) pk = Math.abs(x); }
      if (pk < 1e-9) continue;
      for (let i = 0; i < L; i++) o[i0 + i] += buf[i] * amp / pk;
    }
  }
  /** Trem de pulsos através de ressonância (rangido de madeira, estalido de neve compactando). */
  pulses({ t = 0, len = 0.2, rate0 = 60, rate1 = 40, f = 900, q = 6, g = 1, jitter = 0.25, shape = 'tri' }) {
    const sr = this.sr;
    const L = Math.min(Math.ceil(sr * len), this.out.length - Math.floor(t * sr));
    if (L <= 0) return;
    const buf = tmp(L);
    const bp = new Biquad('bp', f, q, sr), bp2 = new Biquad('bp', f * 1.9, q, sr);
    let next = 0;
    for (let i = 0; i < L; i++) {
      const k = i / L;
      let x = 0;
      if (i >= next) { x = 1; next = i + Math.max(8, Math.round(sr / (rate0 * Math.pow(rate1 / rate0, k)) * (1 + jitter * (this.r() - 0.5)))); }
      const e = shape === 'tri' ? Math.sin(Math.PI * k) ** 1.5 : Math.exp(-k * 4) * (1 - Math.exp(-k * 60));
      buf[i] = (bp.p(x) + 0.4 * bp2.p(x)) * e;
    }
    this._mix(L, Math.floor(t * sr), g);
  }
  /** Remove DC, suaviza bordas, corta o silêncio do fim e normaliza o pico. */
  finish(peak = 0.89) {
    const o = this.out, sr = this.sr;
    const hp = new Biquad('hp', 35, 0.707, sr);
    for (let i = 0; i < o.length; i++) o[i] = hp.p(o[i]);
    let pk = 0;
    for (let i = 0; i < o.length; i++) pk = Math.max(pk, Math.abs(o[i]));
    let end = o.length;
    const th = pk * 0.0012;
    while (end > sr * 0.03 && Math.abs(o[end - 1]) < th) end--;
    end = Math.min(o.length, end + Math.round(sr * 0.004));
    const fade = Math.min(Math.round(sr * 0.018), end >> 2);
    for (let i = 0; i < fade; i++) o[end - 1 - i] *= i / fade;
    const fin = Math.round(sr * 0.0003);
    for (let i = 0; i < fin; i++) o[i] *= i / fin;
    const k = pk > 0 ? peak / pk : 1;
    const res = new Float32Array(end);
    for (let i = 0; i < end; i++) res[i] = o[i] * k;
    return res;
  }
}

// ---------------------------------------------------------------------------------------------- receitas
// heel(S, t, g) / toe(S, t, g) ajudam a montar o calcanhar e a ponta em pisos duros.
function hardImpact(S, t, g, { thumpF, thumpG, thumpD = 0.015, clickHP, clickLP, clickD, bodyF, bodyQ, bodyG, bodyD }) {
  S.tone({ t, f0: thumpF, f1: thumpF * S.u(0.55, 0.7), a: 0.0012, d: thumpD, g: g * thumpG });
  S.noise({ t, a: 0.00025, d: clickD, g: g * S.u(0.75, 1), f: [['hp', clickHP, 0.7], ['lp', clickLP, 0.7]] });
  S.noise({ t: t + 0.0005, a: 0.0008, d: bodyD, g: g * bodyG, f: [['bp', bodyF, bodyQ]] });
}

const R = {};

// pedra / concreto / asfalto
R.stone = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.3));
  const toeT = S.u(0.05, 0.1);
  const p = { thumpF: S.u(80, 115), thumpG: S.u(0.14, 0.24), thumpD: S.u(0.01, 0.017), clickHP: S.u(700, 1200), clickLP: S.u(6000, 10000), clickD: S.u(0.006, 0.011), bodyF: S.lu(380, 900), bodyQ: S.u(0.9, 1.6), bodyG: S.u(0.45, 0.7), bodyD: S.u(0.012, 0.024) };
  hardImpact(S, 0.002, 1, p);
  S.grains({ t: 0.003, span: 0.035, n: Math.round(S.u(3, 9)), dur: [0.0006, 0.0018], f: [2500, 7000], q: 2, g: [0.04, 0.14] });
  hardImpact(S, toeT, S.u(0.35, 0.6), { ...p, thumpG: p.thumpG * 0.5, clickD: p.clickD * 0.8 });
  // a sola rolando no chão áspero
  S.noise({ t: toeT - 0.02, a: 0.006, d: S.u(0.014, 0.028), g: S.u(0.04, 0.09), f: [['bp', S.lu(1800, 4200), 1]] });
};

// cerâmica / porcelanato / mármore (mais duro e brilhante, um "tic" ressonante)
R.tile = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.26));
  const toeT = S.u(0.045, 0.09);
  const ring = S.lu(1700, 3400);
  const p = { thumpF: S.u(100, 150), thumpG: S.u(0.1, 0.18), thumpD: S.u(0.008, 0.014), clickHP: S.u(1200, 2000), clickLP: S.u(9000, 14000), clickD: S.u(0.004, 0.007), bodyF: S.lu(600, 1100), bodyQ: 1.2, bodyG: S.u(0.3, 0.5), bodyD: 0.01 };
  hardImpact(S, 0.002, 1, p);
  S.modes({ t: 0.002, list: [[ring, S.u(0.012, 0.03), 1], [ring * S.u(1.4, 1.7), S.u(0.008, 0.018), 0.6], [ring * S.u(0.45, 0.6), S.u(0.015, 0.03), 0.4]], g: S.u(0.12, 0.22) });
  hardImpact(S, toeT, S.u(0.3, 0.55), { ...p, thumpG: p.thumpG * 0.4 });
  S.modes({ t: toeT, list: [[ring * S.u(0.95, 1.05), 0.015, 1]], g: S.u(0.04, 0.09) });
};

// assoalho de madeira (oco, tábuas)
R.wood = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.36));
  const toeT = S.u(0.05, 0.11);
  const f1 = S.lu(150, 260), f2 = f1 * S.u(2.1, 2.8), f3 = S.lu(850, 1500);
  const md = (g) => [[f1, S.u(0.03, 0.055), 0.7], [f2, S.u(0.025, 0.045), 0.8], [f3, S.u(0.012, 0.025), 0.5], [S.lu(1900, 3200), 0.006, 0.25]].map(m => [m[0], m[1], m[2] * g]);
  S.tone({ t: 0.002, f0: S.u(95, 130), f1: S.u(60, 75), a: 0.0015, d: S.u(0.014, 0.024), g: S.u(0.18, 0.28) });
  S.noise({ t: 0.002, a: 0.0003, d: S.u(0.005, 0.009), g: S.u(0.6, 0.85), f: [['hp', S.u(800, 1400)], ['lp', S.u(5000, 8000)]] });
  S.noise({ t: 0.0025, a: 0.0006, d: S.u(0.01, 0.02), g: S.u(0.3, 0.45), f: [['bp', S.lu(500, 1000), 1.2]] });
  S.modes({ t: 0.0025, list: md(1), g: S.u(0.45, 0.6) });
  S.tone({ t: toeT, f0: S.u(110, 150), f1: 75, a: 0.0015, d: 0.014, g: S.u(0.08, 0.14) });
  S.noise({ t: toeT, a: 0.0003, d: 0.005, g: S.u(0.25, 0.45), f: [['hp', 1200], ['lp', 7000]] });
  S.modes({ t: toeT + 0.0005, list: md(0.6), g: S.u(0.15, 0.3) });
};

// chapa / grade / escada de metal
R.metal = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.6));
  const toeT = S.u(0.05, 0.1);
  const f0 = S.lu(230, 460);
  const ratios = [1, 2.32, 3.97, 5.41, 7.2, 9.6];
  const list = g => ratios.map((k, i) => [f0 * k * S.u(0.96, 1.04), S.u(0.06, 0.28) / (1 + i * 0.6), g * S.u(0.4, 1) / (1 + i * 0.35)]);
  S.tone({ t: 0.002, f0: S.u(75, 105), f1: 55, a: 0.0015, d: 0.018, g: S.u(0.14, 0.22) });
  S.noise({ t: 0.002, a: 0.0002, d: S.u(0.003, 0.006), g: S.u(0.6, 0.9), f: [['hp', 1500], ['lp', 12000]] });
  S.noise({ t: 0.002, a: 0.001, d: S.u(0.04, 0.07), g: S.u(0.15, 0.3), f: [['bp', S.u(170, 260), 3]] }); // caixa oca
  S.modes({ t: 0.0025, list: list(1), g: S.u(0.2, 0.35) });
  if (S.chance(0.45)) S.grains({ t: 0.01, span: 0.07, n: Math.round(S.u(3, 7)), dur: [0.001, 0.003], f: [1800, 4500], q: 6, g: [0.05, 0.15] }); // grade chacoalhando
  S.noise({ t: toeT, a: 0.0002, d: 0.004, g: S.u(0.3, 0.5), f: [['hp', 1800], ['lp', 12000]] });
  S.modes({ t: toeT, list: list(0.5), g: S.u(0.08, 0.16) });
};

// carpete / tapete (abafado, quase só o baque e o tecido)
R.carpet = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.25));
  const toeT = S.u(0.06, 0.11);
  S.noise({ t: 0.002, a: S.u(0.002, 0.004), d: S.u(0.025, 0.04), g: S.u(0.7, 0.9), f: [['lp', S.u(450, 800), 0.8]] });
  S.tone({ t: 0.002, f0: S.u(65, 90), f1: 50, a: 0.002, d: 0.016, g: S.u(0.16, 0.26) });
  S.noise({ t: 0.004, a: S.u(0.006, 0.012), d: S.u(0.03, 0.05), g: S.u(0.05, 0.1), f: [['bp', S.lu(1400, 2800), 0.8]] }); // fibras
  S.noise({ t: toeT, a: 0.004, d: 0.03, g: S.u(0.3, 0.45), f: [['lp', S.u(500, 900), 0.8]] });
  S.noise({ t: toeT, a: 0.008, d: S.u(0.035, 0.06), g: S.u(0.05, 0.1), f: [['bp', S.lu(1500, 3000), 0.8]] });
};

// grama (folhas roçando + terra fofa embaixo)
R.grass = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.34));
  const toeT = S.u(0.06, 0.11);
  S.noise({ t: 0.003, a: 0.002, d: S.u(0.025, 0.04), g: S.u(0.4, 0.6), f: [['lp', S.u(250, 420), 0.8]] });
  S.tone({ t: 0.003, f0: S.u(62, 82), f1: 48, a: 0.002, d: 0.016, g: S.u(0.08, 0.15) });
  // roçar das folhas: chiado suave + muitos grãos
  S.noise({ t: 0.0, a: S.u(0.012, 0.025), d: S.u(0.05, 0.09), g: S.u(0.18, 0.3), f: [['hp', S.u(2200, 3200), 0.7], ['lp', S.u(7000, 10000), 0.7]] });
  S.grains({ t: 0.0, span: S.u(0.1, 0.16), n: Math.round(S.u(25, 55)), dur: [0.002, 0.008], f: [2200, 7500], q: 1.4, g: [0.03, 0.13], skew: 1.3 });
  S.noise({ t: toeT, a: 0.012, d: S.u(0.04, 0.07), g: S.u(0.1, 0.2), f: [['hp', 2600], ['lp', 9000]] });
  S.grains({ t: toeT, span: 0.08, n: Math.round(S.u(10, 25)), dur: [0.002, 0.006], f: [2500, 8000], q: 1.4, g: [0.03, 0.1] });
};

// terra batida / trilha
R.dirt = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.28));
  const toeT = S.u(0.05, 0.1);
  S.noise({ t: 0.002, a: 0.0012, d: S.u(0.028, 0.045), g: S.u(0.7, 0.9), f: [['lp', S.u(320, 620), 0.8]] });
  S.tone({ t: 0.002, f0: S.u(70, 95), f1: 52, a: 0.0015, d: 0.016, g: S.u(0.14, 0.24) });
  S.noise({ t: 0.002, a: 0.0005, d: 0.006, g: S.u(0.08, 0.16), f: [['bp', S.lu(900, 1800), 1]] });
  S.grains({ t: 0.004, span: 0.06, n: Math.round(S.u(5, 14)), dur: [0.0006, 0.002], f: [1800, 5500], q: 2, g: [0.04, 0.12] });
  S.noise({ t: toeT, a: 0.0015, d: 0.03, g: S.u(0.3, 0.45), f: [['lp', S.u(350, 650), 0.8]] });
  S.noise({ t: toeT, a: S.u(0.006, 0.012), d: S.u(0.025, 0.045), g: S.u(0.06, 0.12), f: [['bp', S.lu(1200, 2600), 1]] }); // poeira arrastando
};

// cascalho / brita (estalos densos de pedrinhas)
R.gravel = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.32));
  const toeT = S.u(0.06, 0.1);
  S.noise({ t: 0.002, a: 0.0015, d: 0.03, g: S.u(0.35, 0.5), f: [['lp', S.u(350, 550), 0.8]] });
  S.grains({ t: 0.002, span: S.u(0.04, 0.07), n: Math.round(S.u(45, 90)), dur: [0.0005, 0.0028], f: [1100, 6500], q: 3, g: [0.08, 1], skew: 1.7 });
  S.noise({ t: 0.004, a: 0.005, d: S.u(0.04, 0.07), g: S.u(0.06, 0.12), f: [['bp', S.lu(1500, 3200), 1.2]] });
  S.grains({ t: toeT, span: S.u(0.05, 0.09), n: Math.round(S.u(25, 55)), dur: [0.0005, 0.0025], f: [1300, 6500], q: 3, g: [0.05, 0.7], skew: 1.4 });
};

// areia (chiado de grãos finos, pouco impacto)
R.sand = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.34));
  const toeT = S.u(0.06, 0.11);
  S.noise({ t: 0.003, a: S.u(0.008, 0.016), d: S.u(0.04, 0.07), g: S.u(0.35, 0.5), f: [['lp', S.u(600, 1000), 0.7]] });
  S.noise({ t: 0.003, a: S.u(0.01, 0.02), d: S.u(0.06, 0.11), g: S.u(0.2, 0.32), f: [['bp', S.lu(2500, 5500), 0.7]] });
  S.grains({ t: 0.004, span: 0.13, n: Math.round(S.u(40, 80)), dur: [0.0003, 0.001], f: [3500, 9000], q: 1.5, g: [0.02, 0.08], skew: 1.2 });
  S.noise({ t: toeT, a: 0.015, d: S.u(0.05, 0.08), g: S.u(0.12, 0.22), f: [['bp', S.lu(2800, 6000), 0.7]] });
};

// neve fofa (compactando: rangido granulado)
R.snow = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.34));
  const toeT = S.u(0.08, 0.13);
  S.noise({ t: 0.004, a: S.u(0.01, 0.02), d: S.u(0.03, 0.05), g: S.u(0.22, 0.32), f: [['lp', S.u(400, 650), 0.8]] });
  S.pulses({ t: 0.006, len: S.u(0.08, 0.13), rate0: S.u(80, 140), rate1: S.u(45, 80), f: S.lu(1000, 2200), q: S.u(1.4, 2.4), g: S.u(0.5, 0.7), jitter: 0.6 });
  S.grains({ t: 0.006, span: S.u(0.08, 0.13), n: Math.round(S.u(25, 45)), dur: [0.0008, 0.0035], f: [800, 3500], q: 2, g: [0.08, 0.45], skew: 1.1 });
  S.pulses({ t: toeT, len: S.u(0.06, 0.1), rate0: S.u(70, 110), rate1: 50, f: S.lu(1000, 2400), q: 2, g: S.u(0.25, 0.4), jitter: 0.6 });
  S.grains({ t: toeT, span: 0.07, n: Math.round(S.u(10, 20)), dur: [0.0008, 0.003], f: [900, 3500], q: 2, g: [0.05, 0.25] });
};

// água rasa (andando dentro d'água: respingo + bolhas + a perna saindo)
R.water = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.42));
  S.noise({ t: 0.003, a: 0.003, d: S.u(0.03, 0.05), g: S.u(0.3, 0.45), f: [['lp', S.u(450, 750), 0.7]] });
  S.noise({ t: 0.004, a: S.u(0.004, 0.008), d: S.u(0.05, 0.1), g: S.u(0.55, 0.75), f: [['bp', S.lu(700, 1600), 0.7]] });
  S.noise({ t: 0.006, a: 0.003, d: S.u(0.03, 0.06), g: S.u(0.15, 0.25), f: [['hp', S.u(2500, 4000), 0.7]] });
  const nb = Math.round(S.u(3, 8));
  for (let i = 0; i < nb; i++) { const f = S.lu(350, 950); S.tone({ t: S.u(0.02, 0.25), f0: f, f1: f * S.u(1.5, 2.4), a: 0.002, d: S.u(0.008, 0.02), g: S.u(0.06, 0.16) }); }
  // a perna saindo da água
  S.noise({ t: S.u(0.15, 0.24), a: S.u(0.015, 0.03), d: S.u(0.03, 0.06), g: S.u(0.12, 0.22), f: [['bp', S.lu(500, 1200), 0.8]] });
};

// lama / terra encharcada (chupão ao tirar o pé)
R.mud = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.42));
  const pop = S.u(0.14, 0.24);
  S.noise({ t: 0.003, a: 0.003, d: S.u(0.03, 0.05), g: S.u(0.35, 0.5), f: [['lp', S.u(280, 450), 0.8]] });
  S.sweep({ t: 0.004, a: S.u(0.006, 0.012), d: S.u(0.06, 0.1), g: S.u(0.45, 0.65), f0: S.lu(700, 1100), f1: S.lu(220, 350), q: S.u(3, 5), pre: [['lp', 1600]] });
  S.tone({ t: pop, f0: S.u(170, 320), f1: S.u(90, 140), a: 0.002, d: S.u(0.012, 0.025), g: S.u(0.12, 0.22) });
  S.noise({ t: pop, a: 0.001, d: S.u(0.012, 0.02), g: S.u(0.1, 0.18), f: [['bp', S.lu(500, 900), 2]] });
};

// ---- camadas
// poça (respingo raso sobre chão duro)
R.puddle = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.3));
  S.noise({ t: 0.002, a: 0.0015, d: S.u(0.035, 0.07), g: S.u(0.6, 0.8), f: [['bp', S.lu(1300, 3200), 0.8]] });
  S.noise({ t: 0.003, a: 0.002, d: S.u(0.03, 0.05), g: S.u(0.2, 0.32), f: [['hp', S.u(3800, 5500), 0.7]] });
  S.noise({ t: 0.002, a: 0.002, d: 0.03, g: S.u(0.15, 0.3), f: [['lp', 500, 0.7]] });
  const nd = Math.round(S.u(2, 5));
  for (let i = 0; i < nd; i++) { const f = S.lu(1100, 2800); S.tone({ t: S.u(0.02, 0.15), f0: f, f1: f * S.u(1.3, 1.9), a: 0.001, d: S.u(0.005, 0.012), g: S.u(0.05, 0.13) }); }
};
// piso molhado: película d'água — estalo "grudento" curtinho + chiado finíssimo + sola descolando
R.wetslap = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.2));
  S.noise({ t: 0.002, a: 0.0004, d: S.u(0.007, 0.013), g: S.u(0.7, 0.9), f: [['bp', S.lu(1900, 3600), 1.2]] });
  S.noise({ t: 0.003, a: 0.003, d: S.u(0.025, 0.045), g: S.u(0.2, 0.32), f: [['hp', S.u(5000, 7000), 0.7]] });
  S.noise({ t: S.u(0.06, 0.12), a: 0.0006, d: S.u(0.004, 0.008), g: S.u(0.3, 0.5), f: [['bp', S.lu(2800, 5000), 2]] });
};
// estar molhado: roupa/sapato encharcado (chape abafado, raro e baixo)
R.soaked = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.35));
  S.noise({ t: 0.002, a: S.u(0.02, 0.035), d: S.u(0.06, 0.11), g: S.u(0.6, 0.8), f: [['lp', 1400, 0.7], ['bp', S.lu(320, 750), 1.5]] });
  S.sweep({ t: S.u(0.01, 0.04), a: 0.006, d: S.u(0.03, 0.05), g: S.u(0.25, 0.4), f0: S.lu(1000, 1500), f1: S.lu(400, 600), q: 5 });
  if (S.chance(0.6)) { const f = S.lu(1500, 2800); S.tone({ t: S.u(0.1, 0.28), f0: f, f1: f * 1.5, a: 0.001, d: 0.006, g: S.u(0.06, 0.12) }); }
};
// raspão da sola (correndo, bêbado, virando)
R.scuff = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.28));
  S.sweep({ t: 0.002, a: S.u(0.008, 0.02), d: S.u(0.04, 0.08), g: 0.8, f0: S.lu(2200, 3800), f1: S.lu(1000, 1800), q: 0.9 });
  S.grains({ t: 0.01, span: 0.08, n: Math.round(S.u(4, 12)), dur: [0.0005, 0.0015], f: [2500, 7000], q: 2, g: [0.05, 0.2] });
};
// chiado de borracha (tênis em piso liso)
R.squeak = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.16));
  const f = S.lu(1600, 3300);
  S.tone({ t: 0.002, f0: f, f1: f * S.u(0.85, 1.15), a: S.u(0.005, 0.01), d: S.u(0.025, 0.05), g: 0.9, vib: S.u(0.02, 0.05), vibF: S.u(25, 45), h2: 0.3 });
};
// salto alto em piso duro
R.heelclick = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.12));
  const f = S.lu(2400, 4200);
  S.noise({ t: 0.001, a: 0.00015, d: S.u(0.0018, 0.003), g: 1, f: [['hp', 2000, 0.7]] });
  S.modes({ t: 0.0012, list: [[f, S.u(0.012, 0.025), 1], [f * S.u(1.4, 1.6), 0.01, 0.5], [S.lu(900, 1400), 0.015, 0.4]], g: S.u(0.25, 0.4) });
};
// armadura / grevas de aço
R.clank = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.36));
  const n = Math.round(S.u(2, 3));
  for (let k = 0; k < n; k++) {
    const f0 = S.lu(1100, 2300), t = k * S.u(0.008, 0.03);
    S.noise({ t, a: 0.0002, d: 0.002, g: 0.5 / (k + 1), f: [['hp', 2500]] });
    S.modes({ t, list: [1, 1.47, 2.09, 2.56, 3.1].map((r, i) => [f0 * r * S.u(0.97, 1.03), S.u(0.04, 0.12) / (1 + i * 0.4), 1 / (1 + i * 0.5)]), g: S.u(0.4, 0.6) / (k + 1) });
  }
};
// rangido de tábua
R.creak = S => {
  const len = S.u(0.16, 0.34);
  S.out = new Float32Array(Math.ceil(S.sr * (len + 0.06)));
  S.pulses({ t: 0.004, len, rate0: S.u(45, 90), rate1: S.u(25, 70), f: S.lu(550, 1400), q: S.u(5, 9), g: 1, jitter: 0.15 });
};
// folhas secas (outono)
R.leaves = S => {
  S.out = new Float32Array(Math.ceil(S.sr * 0.32));
  S.grains({ t: 0.002, span: S.u(0.1, 0.16), n: Math.round(S.u(25, 50)), dur: [0.0003, 0.0015], f: [2000, 8000], q: 2, g: [0.1, 1], skew: 1.3 });
  S.noise({ t: 0.0, a: S.u(0.01, 0.02), d: S.u(0.05, 0.09), g: S.u(0.2, 0.3), f: [['bp', S.lu(2500, 4500), 0.8]] });
};

/**
 * Metadados dos bancos. gain = ganho de reprodução relativo, aferido offline (energia ponderada em janelas de
 * 60 ms) para os pisos soarem coerentes: carpete e areia baixinhos, água/metal/madeira mais presentes, camadas
 * (molhado, roupa encharcada, raspão) bem abaixo do passo.
 */
export const BANK_INFO = {
  stone: { count: 20, gain: 0.46, kind: 'base' },
  tile: { count: 20, gain: 0.54, kind: 'base' },
  wood: { count: 20, gain: 0.47, kind: 'base' },
  metal: { count: 20, gain: 0.5, kind: 'base' },
  carpet: { count: 20, gain: 0.15, kind: 'base' },
  grass: { count: 20, gain: 0.28, kind: 'base' },
  dirt: { count: 20, gain: 0.27, kind: 'base' },
  gravel: { count: 20, gain: 0.32, kind: 'base' },
  sand: { count: 20, gain: 0.17, kind: 'base' },
  snow: { count: 20, gain: 0.33, kind: 'base' },
  water: { count: 20, gain: 0.32, kind: 'base' },
  mud: { count: 20, gain: 0.22, kind: 'base' },
  puddle: { count: 16, gain: 0.27, kind: 'layer' },
  wetslap: { count: 16, gain: 0.17, kind: 'layer' },
  soaked: { count: 14, gain: 0.07, kind: 'layer' },
  scuff: { count: 12, gain: 0.086, kind: 'layer' },
  squeak: { count: 10, gain: 0.042, kind: 'layer' },
  heelclick: { count: 12, gain: 0.6, kind: 'layer' },
  clank: { count: 12, gain: 0.13, kind: 'layer' },
  creak: { count: 10, gain: 0.16, kind: 'layer' },
  leaves: { count: 14, gain: 0.25, kind: 'layer' },
};
export const BANKS = Object.keys(BANK_INFO);

/** Uma amostra do banco (determinística por nome + índice). */
export function renderVariant(bank, index, sr = 48000) {
  const fn = R[bank] || R.stone;
  const S = new Syn(sr, 0.5, rng(hashStr(bank) ^ Math.imul(index + 1, 0x9E3779B1)));
  fn(S);
  return S.finish();
}
