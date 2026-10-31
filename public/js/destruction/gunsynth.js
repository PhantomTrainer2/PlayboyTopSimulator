// Síntese dos sons de armas (pedido 57) — JS puro, sem Web Audio: gera as amostras direto num
// Float32Array (mono), então roda igual no navegador e no Node (análise offline dos sons renderizados).
// Cada tiro é montado como na vida real:
//   estalo (onda N supersônica / pico do gás) → estouro do cano (ruído com filtro que fecha) → "boom" grave
//   (seno com queda de altura) → saturação → mecanismo (ferrolho/slide/bomba) → cápsula caindo no chão →
//   cauda do ambiente (eco em prédios/campo aberto ou reverberação de sala).
// Recargas são sequências de peças mecânicas (soltar pente, encaixar, puxar ferrolho, girar tambor...)
// distribuídas no tempo de recarga da arma.

// ---------------------------------------------------------------- utilidades de sinal
function rand(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Biquad (RBJ). type: lp | hp | bp | peak */
class Biquad {
  constructor(sr, type, f, q = 0.707, gainDb = 0) { this.sr = sr; this.type = type; this.q = q; this.g = gainDb; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(f); }
  set(f) {
    const w = 2 * Math.PI * Math.min(f, this.sr * 0.45) / this.sr, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * this.q);
    let b0, b1, b2, a0, a1, a2;
    if (this.type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (this.type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (this.type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else { const A = Math.pow(10, this.g / 40); b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  p(x) { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}

class Track {
  constructor(sr, sec) { this.sr = sr; this.d = new Float32Array(Math.ceil(sr * sec)); }
  get len() { return this.d.length; }
  i(t) { return Math.round(t * this.sr); }
}

/**
 * Ruído com envelope e filtros. o: { t, dur, a (ataque s), tau (decaimento s), gain, hp, lp, lp1 (lp final: varre lp→lp1),
 * bp:[f,q], bp1 (bp final), color ('white'|'pink'|'brown'), shape (fn(k 0..1) extra), rnd }
 */
function noise(tr, o) {
  const { sr } = tr, R = o.rnd;
  const n0 = tr.i(o.t), n = Math.min(tr.len - n0, Math.ceil((o.dur ?? (o.tau ? o.tau * 7 : 0.1)) * sr));
  if (n <= 0) return;
  const hp = o.hp ? new Biquad(sr, 'hp', o.hp, o.hpq || 0.707) : null;
  const lp = o.lp ? new Biquad(sr, 'lp', o.lp, o.lpq || 0.707) : null;
  const lp2 = o.lp && o.steep ? new Biquad(sr, 'lp', o.lp, 0.707) : null;
  const bp = o.bp ? new Biquad(sr, 'bp', o.bp[0], o.bp[1]) : null;
  let b1 = 0, b2 = 0, b3 = 0;
  const a = Math.max(1, (o.a ?? 0.001) * sr), tau = (o.tau ?? 0.05) * sr;
  for (let k = 0; k < n; k++) {
    let w = R() * 2 - 1;
    if (o.color === 'pink') { b1 = 0.99765 * b1 + w * 0.099046; b2 = 0.963 * b2 + w * 0.2965164; b3 = 0.57 * b3 + w * 1.0526913; w = (b1 + b2 + b3 + w * 0.1848) * 0.25; }
    else if (o.color === 'brown') { b1 = (b1 + 0.02 * w) / 1.02; w = b1 * 3.5; }
    if ((o.lp1 || o.bp1) && (k & 31) === 0) {
      const q = k / n;
      if (o.lp1 && lp) { const f = o.lp * Math.pow(o.lp1 / o.lp, q); lp.set(f); lp2?.set(f); }
      if (o.bp1 && bp) bp.set(o.bp[0] * Math.pow(o.bp1 / o.bp[0], q));
    }
    if (hp) w = hp.p(w);
    if (lp) { w = lp.p(w); if (lp2) w = lp2.p(w); }
    if (bp) w = bp.p(w);
    const env = (k < a ? k / a : Math.exp(-(k - a) / tau)) * (o.shape ? o.shape(k / n) : 1);
    tr.d[n0 + k] += w * env * (o.gain ?? 1);
  }
}

/** Seno com queda de frequência (f0 → f1) e decaimento exponencial. */
function tone(tr, o) {
  const { sr } = tr;
  const n0 = tr.i(o.t), n = Math.min(tr.len - n0, Math.ceil((o.dur ?? o.tau * 7) * sr));
  const a = Math.max(1, (o.a ?? 0.002) * sr), tau = o.tau * sr;
  let ph = o.ph || 0;
  const f1 = o.f1 ?? o.f0, ft = (o.ft ?? 0.05) * sr;
  for (let k = 0; k < n; k++) {
    const f = f1 + (o.f0 - f1) * Math.exp(-k / ft);
    ph += 2 * Math.PI * f / sr;
    const env = k < a ? k / a : Math.exp(-(k - a) / tau);
    tr.d[n0 + k] += Math.sin(ph) * env * o.gain;
  }
}

/** Ressonância metálica: parciais inarmônicas com decaimentos próprios (clique de metal, cápsula, mola). */
function ring(tr, o) {
  const R = o.rnd;
  for (let i = 0; i < o.f.length; i++) {
    const f = o.f[i] * (1 + (R() - 0.5) * (o.detune ?? 0.03));
    tone(tr, { t: o.t, f0: f, tau: (o.tau?.[i] ?? o.tau ?? 0.02) * (0.85 + R() * 0.3), gain: (o.g?.[i] ?? 1 / (i + 1)) * o.gain, a: 0.0003, ph: R() * 6.28 });
  }
}

/** Clique mecânico: transiente de ruído + ressonância metálica. */
function click(tr, t, { f = [2400, 3600, 5200], tau = 0.012, gain = 0.3, bp = 3500, nt = 0.0015, rnd, thump = 0 }) {
  noise(tr, { t, tau: nt, a: 0.0002, bp: [bp, 1.2], gain: gain * 1.4, rnd });
  ring(tr, { t, f, tau, gain: gain * 0.5, rnd });
  if (thump) tone(tr, { t, f0: thump, f1: thump * 0.7, tau: 0.012, gain: gain * 0.6 });
}

/** Raspar/deslizar de metal (pente saindo, ferrolho correndo, bomba da escopeta). */
function slide(tr, t, dur, { f = 2200, f1 = null, q = 2.2, gain = 0.12, rnd }) {
  noise(tr, { t, dur, a: dur * 0.25, tau: dur * 0.35, bp: [f, q], bp1: f1 || f * 0.8, gain, rnd, shape: k => 0.6 + 0.4 * Math.sin(k * 37) });
}

/** Cápsula de latão quicando no chão (ping-ping-ping). */
function casing(tr, t, rnd, gain = 0.05) {
  let tt = t, g = gain;
  for (let b = 0; b < 3 + (rnd() * 2 | 0); b++) {
    ring(tr, { t: tt, f: [4100 + rnd() * 600, 6900 + rnd() * 800, 9300 + rnd() * 900, 12100], tau: [0.05, 0.035, 0.025, 0.015], gain: g, rnd });
    tt += 0.09 + rnd() * 0.12 * (1 - b * 0.2); g *= 0.55;
  }
}

/** Satura (pressão do disparo "estoura" o microfone): tanh com ganho de entrada. */
function saturate(tr, t0, t1, drive) {
  const a = tr.i(t0), b = Math.min(tr.len, tr.i(t1)), norm = Math.tanh(drive);
  for (let k = a; k < b; k++) tr.d[k] = Math.tanh(tr.d[k] * drive) / norm;
}

/** Onda N do estampido supersônico (dois lóbulos de pressão ~0,2–0,4 ms). */
function nwave(tr, t, gain, ms = 0.3) {
  const n0 = tr.i(t), n = Math.max(4, Math.round(ms / 1000 * tr.sr));
  for (let k = 0; k < n * 2 && n0 + k < tr.len; k++) tr.d[n0 + k] += (k < n ? 1 - k / n : -(1 - (k - n) / n)) * gain;
}

// ---------------------------------------------------------------- caudas de ambiente
/** Ecos (campo aberto/rua): cópias atrasadas cada vez mais abafadas + ronco grave que rola. */
function echoTail(tr, dry, taps, rumble, rnd) {
  const { sr } = tr;
  for (const tp of taps) {
    const lp = new Biquad(sr, 'lp', tp.lp, 0.6), lp2 = new Biquad(sr, 'lp', tp.lp * 1.2, 0.6);
    const off = Math.round(tp.d * sr), smear = Math.round((tp.s || 0.004) * sr);
    for (let k = 0; k + off < tr.len && k < dry.length; k++) {
      let x = dry[k];
      if (smear > 1) x = (x + (dry[k - smear] || 0) * 0.6 + (dry[k - 2 * smear] || 0) * 0.35) / 1.95; // eco difuso (fachadas)
      tr.d[k + off] += lp2.p(lp.p(x)) * tp.g;
    }
  }
  if (rumble) noise(tr, { t: rumble.t ?? 0.02, dur: rumble.dur, a: 0.04, tau: rumble.tau, lp: rumble.lp, color: 'brown', gain: rumble.gain, rnd });
}

/** Reverberação de sala (Schroeder: 4 pentes em paralelo + 2 passa-tudo), só a parte molhada. */
function roomTail(tr, dry, { rt = 0.7, wet = 0.35, damp = 0.35, pre = 0.008 }) {
  const { sr } = tr;
  const combs = [0.0297, 0.0371, 0.0411, 0.0437].map(s => ({ n: Math.round(s * sr), b: null, i: 0, f: 0 }));
  for (const c of combs) { c.b = new Float32Array(c.n); c.g = Math.pow(10, (-3 * c.n / sr) / rt); }
  const aps = [0.005, 0.0017].map(s => ({ n: Math.round(s * sr), b: null, i: 0 }));
  for (const a of aps) a.b = new Float32Array(a.n);
  const off = Math.round(pre * sr);
  for (let k = 0; k + off < tr.len; k++) {
    const x = k < dry.length ? dry[k] : 0;
    let y = 0;
    for (const c of combs) { const o = c.b[c.i]; c.f = o * (1 - damp) + c.f * damp; c.b[c.i] = x + c.f * c.g; c.i = (c.i + 1) % c.n; y += o; }
    y *= 0.25;
    for (const a of aps) { const o = a.b[a.i]; const v = y + o * 0.5; a.b[a.i] = v; a.i = (a.i + 1) % a.n; y = o - v * 0.5; }
    tr.d[k + off] += y * wet;
  }
}

// ---------------------------------------------------------------- disparos
/**
 * Perfis: crack (estalo), sonic (onda N), blast { tau, lp, lp1 }, boom { f0, f1, tau, g }, drive,
 * mech (fn), casing (s), env { taps escala, rumble }, room (rt/wet de interior)
 */
const SHOTS = {
  pistol: { crack: 0.9, crackTau: 0.0011, blast: { tau: 0.02, lp: 5600, lp1: 1000, g: 1.05 }, boom: { f0: 190, f1: 78, tau: 0.04, g: 0.42 }, drive: 2.4,
    mech: (tr, R) => { click(tr, 0.034, { f: [2700, 4100, 6300], gain: 0.07, rnd: R }); click(tr, 0.072, { f: [2300, 3500, 5600], gain: 0.09, rnd: R }); }, casing: 0.5, tail: 1, len: 1.6 },
  revolver: { crack: 1, crackTau: 0.0014, blast: { tau: 0.03, lp: 4200, lp1: 650, g: 1 }, boom: { f0: 140, f1: 55, tau: 0.065, g: 0.62 }, drive: 3, gap: true, tail: 1.15, len: 1.9 },
  rifle: { crack: 0.8, sonic: 1, crackTau: 0.0008, blast: { tau: 0.022, lp: 6500, lp1: 1200, g: 0.9 }, boom: { f0: 150, f1: 60, tau: 0.045, g: 0.48 }, drive: 2.8,
    mech: (tr, R) => { slide(tr, 0.018, 0.03, { f: 2100, gain: 0.07, rnd: R }); click(tr, 0.05, { f: [1800, 2650, 3900, 5400], tau: 0.025, gain: 0.13, rnd: R }); }, casing: 0.55, tail: 1.3, len: 2.2 },
  smg: { crack: 0.85, crackTau: 0.0009, blast: { tau: 0.012, lp: 5600, lp1: 1100, g: 0.75 }, boom: { f0: 200, f1: 85, tau: 0.028, g: 0.38 }, drive: 2.2,
    mech: (tr, R) => { click(tr, 0.022, { f: [1500, 2400, 3300], tau: 0.02, gain: 0.16, rnd: R, thump: 160 }); }, casing: 0.45, tail: 0.85, len: 1.3 },
  shotgun: { crack: 0.9, crackTau: 0.002, blast: { tau: 0.045, lp: 3800, lp1: 480, g: 1 }, boom: { f0: 105, f1: 42, tau: 0.09, g: 0.75 }, drive: 3.4,
    mech: (tr, R) => { slide(tr, 0.42, 0.09, { f: 1300, f1: 900, q: 1.6, gain: 0.16, rnd: R }); click(tr, 0.5, { f: [900, 1500, 2300], tau: 0.03, gain: 0.2, rnd: R, thump: 120 }); slide(tr, 0.58, 0.08, { f: 1500, f1: 1900, q: 1.6, gain: 0.14, rnd: R }); click(tr, 0.66, { f: [1800, 2700, 4100], tau: 0.025, gain: 0.24, rnd: R }); casing(tr, 0.95, R, 0.035); }, tail: 1.35, len: 2.4 },
  sniper: { crack: 0.9, sonic: 1.25, crackTau: 0.001, blast: { tau: 0.036, lp: 6000, lp1: 700, g: 1 }, boom: { f0: 98, f1: 40, tau: 0.1, g: 0.72 }, drive: 3.2,
    mech: (tr, R) => { click(tr, 0.8, { f: [2000, 3100, 4600], gain: 0.1, rnd: R }); slide(tr, 0.86, 0.13, { f: 1700, f1: 1300, gain: 0.12, rnd: R }); casing(tr, 1.05, R, 0.04); slide(tr, 1.12, 0.12, { f: 1400, f1: 1900, gain: 0.12, rnd: R }); click(tr, 1.27, { f: [1600, 2500, 3800], tau: 0.03, gain: 0.18, rnd: R, thump: 140 }); }, tail: 1.8, len: 3.2 },
};

function renderShot(name, { sr = 48000, env = 'out', seed = 1 } = {}) {
  const S = SHOTS[name] || SHOTS.pistol;
  const R = rand(seed * 7919 + name.length * 131);
  const tr = new Track(sr, S.len + (env === 'out' ? 0.8 * S.tail : 0.3));
  const t0 = 0.004;
  const v = 0.92 + R() * 0.16; // variação entre tiros
  // 1) estalo / onda N
  if (S.sonic) nwave(tr, t0, 0.9 * S.sonic, 0.22 + R() * 0.08);
  noise(tr, { t: t0, tau: S.crackTau, a: 0.00015, hp: 1600, gain: S.crack * 1.6, rnd: R });
  // 2) estouro do cano: ruído largo cujo filtro fecha
  noise(tr, { t: t0 + 0.0004, dur: S.blast.tau * 8, tau: S.blast.tau * v, a: 0.0006, lp: S.blast.lp, lp1: S.blast.lp1, steep: true, gain: S.blast.g * 1.4, rnd: R, color: 'pink' });
  // 3) "boom" grave do gás
  tone(tr, { t: t0, f0: S.boom.f0 * v, f1: S.boom.f1, ft: S.boom.tau * 0.6, tau: S.boom.tau, a: 0.0015, gain: S.boom.g });
  if (S.gap) noise(tr, { t: t0, tau: 0.006, hp: 3200, gain: 0.35, rnd: R }); // vazamento de gás entre tambor e cano
  saturate(tr, 0, Math.min(S.len, 0.4), S.drive);
  // dry (para as caudas) = só o disparo, antes do mecanismo
  const dry = tr.d.slice(0, Math.round(0.35 * sr));
  // 4) mecanismo e cápsula
  S.mech?.(tr, R);
  if (S.casing) casing(tr, S.casing + R() * 0.15, R, 0.05);
  // 5) ambiente
  addTail(tr, dry, env, S.tail, R);
  return finish(tr);
}

function addTail(tr, dry, env, k, R) {
  if (env === 'in') roomTail(tr, dry, { rt: 0.55 + 0.25 * k, wet: 0.32, damp: 0.4 });
  else if (env === 'tunnel') roomTail(tr, dry, { rt: 1.6 * k, wet: 0.5, damp: 0.25, pre: 0.02 });
  else echoTail(tr, dry, [
    { d: 0.085 * k + R() * 0.03, g: 0.3, lp: 3000, s: 0.004 },
    { d: 0.21 * k + R() * 0.05, g: 0.2, lp: 1900, s: 0.007 },
    { d: 0.38 * k + R() * 0.07, g: 0.13, lp: 1200, s: 0.011 },
    { d: 0.62 * k + R() * 0.1, g: 0.08, lp: 800, s: 0.016 },
    { d: 0.95 * k + R() * 0.15, g: 0.045, lp: 520, s: 0.022 },
  ], { t: 0.03, dur: 1.4 * k, tau: 0.38 * k, lp: 260, gain: 0.09 }, R);
}

/** Normaliza (pico 0,9) e aplica fade final curto. */
function finish(tr, peak = 0.9) {
  const d = tr.d;
  let m = 0;
  for (let k = 0; k < d.length; k++) { const a = Math.abs(d[k]); if (a > m) m = a; }
  const g = m > 0 ? peak / m : 1;
  const fade = Math.min(d.length, Math.round(tr.sr * 0.05));
  for (let k = 0; k < d.length; k++) d[k] *= g * (k > d.length - fade ? (d.length - k) / fade : 1);
  return d;
}

// ---------------------------------------------------------------- arco, besta, lançador, arremesso
function renderBow(cross, { sr = 48000, seed = 1 } = {}) {
  const R = rand(seed * 31 + (cross ? 7 : 3));
  const tr = new Track(sr, 1.1);
  const f0 = cross ? 72 + R() * 6 : 104 + R() * 12;
  // tapa da corda + estalo da trava (besta)
  noise(tr, { t: 0.003, tau: cross ? 0.006 : 0.004, a: 0.0003, lp: cross ? 2600 : 3200, gain: cross ? 0.9 : 0.6, rnd: R });
  if (cross) click(tr, 0.002, { f: [1700, 2500, 3600], tau: 0.02, gain: 0.35, rnd: R, thump: 150 });
  // corda vibrando: série harmônica com decaimentos (mais agudos morrem antes)
  for (let k = 1; k <= 12; k++) tone(tr, { t: 0.004, f0: f0 * k * (1 + 0.0015 * k * k), tau: (cross ? 0.11 : 0.15) / Math.sqrt(k), gain: 0.5 / Math.pow(k, 0.9), a: 0.0006, ph: R() * 6 });
  // pancada dos braços do arco
  tone(tr, { t: 0.004, f0: cross ? 85 : 70, f1: 50, tau: 0.035, gain: 0.45 });
  // flecha/virote cortando o ar
  noise(tr, { t: 0.02, dur: 0.32, a: 0.03, tau: 0.09, bp: [900, 2.5], bp1: 520, gain: 0.25, rnd: R });
  addTail(tr, tr.d.slice(0, Math.round(0.08 * sr)), 'out', 0.35, R);
  return finish(tr, 0.85);
}

function renderLauncher({ sr = 48000, seed = 1, env = 'out' } = {}) {
  const R = rand(seed * 53 + 11);
  const tr = new Track(sr, 3);
  // estouro da carga de expulsão
  noise(tr, { t: 0.004, tau: 0.012, a: 0.0004, lp: 2600, lp1: 700, gain: 1.2, rnd: R, color: 'pink' });
  tone(tr, { t: 0.004, f0: 70, f1: 30, tau: 0.09, gain: 0.95 });
  saturate(tr, 0, 0.2, 2.6);
  const dry = tr.d.slice(0, Math.round(0.25 * sr));
  // motor do foguete: rugido que acende e se afasta (doppler para baixo)
  noise(tr, { t: 0.06, dur: 2.2, a: 0.08, tau: 0.7, bp: [780, 0.9], bp1: 360, gain: 0.55, rnd: R, shape: k => 0.75 + 0.25 * Math.sin(k * 120 + R() * 0.1) });
  noise(tr, { t: 0.06, dur: 1.9, a: 0.05, tau: 0.45, hp: 3200, gain: 0.1, rnd: R });
  addTail(tr, dry, env, 1.4, R);
  return finish(tr);
}

function renderThrow({ sr = 48000, seed = 1, pin = false } = {}) {
  const R = rand(seed * 17 + 5);
  const tr = new Track(sr, 0.9);
  if (pin) { // pino puxado + alavanca (colher) voando
    ring(tr, { t: 0.004, f: [3100, 4500, 6200, 8300], tau: [0.06, 0.04, 0.03, 0.02], gain: 0.25, rnd: R });
    noise(tr, { t: 0.004, tau: 0.002, bp: [5000, 2], gain: 0.4, rnd: R });
    ring(tr, { t: 0.2, f: [5300, 7100, 9800], tau: [0.04, 0.03, 0.02], gain: 0.18, rnd: R });
  }
  noise(tr, { t: pin ? 0.26 : 0.01, dur: 0.38, a: 0.12, tau: 0.08, bp: [620, 1.4], bp1: 1300, gain: 0.5, rnd: R });
  noise(tr, { t: pin ? 0.27 : 0.02, dur: 0.2, a: 0.03, tau: 0.05, hp: 2500, gain: 0.08, rnd: R, color: 'pink' }); // roupa
  return finish(tr, 0.6);
}

function renderDry({ sr = 48000, seed = 1 } = {}) {
  const R = rand(seed * 3 + 1);
  const tr = new Track(sr, 0.25);
  click(tr, 0.003, { f: [3200, 4700, 6900], tau: 0.01, gain: 0.5, rnd: R });
  return finish(tr, 0.4);
}

/** Explosão (granada, barril, foguete): estampido, bola de fogo, "boom" que rola, destroços caindo. */
function renderExplosion({ sr = 48000, seed = 1, size = 1, env = 'out' } = {}) {
  const R = rand(seed * 101 + 9);
  const tr = new Track(sr, 2.6 + size * 1.4);
  noise(tr, { t: 0.004, tau: 0.003, a: 0.0002, hp: 400, gain: 1.4, rnd: R });
  noise(tr, { t: 0.005, dur: 1.5, tau: 0.09 + size * 0.05, a: 0.002, lp: 4500, lp1: 260, steep: true, gain: 1.4, rnd: R, color: 'pink' });
  tone(tr, { t: 0.004, f0: 70, f1: 30, ft: 0.08, tau: 0.12 + size * 0.06, a: 0.003, gain: 0.7 });
  // pressão grave: ruído marrom filtrado (uma explosão não é um seno puro)
  noise(tr, { t: 0.004, dur: 2, a: 0.004, tau: 0.3 + size * 0.15, lp: 170, lp1: 90, color: 'brown', gain: 1.1, rnd: R });
  saturate(tr, 0, 0.6, 3.6);
  const dry = tr.d.slice(0, Math.round(0.5 * sr));
  noise(tr, { t: 0.08, dur: 2.2 + size, a: 0.2, tau: 0.9 + size * 0.4, lp: 160, color: 'brown', gain: 0.14, rnd: R }); // ronco
  for (let i = 0; i < 26 + size * 14; i++) { // destroços caindo
    const t = 0.35 + Math.pow(R(), 1.3) * (1.6 + size * 0.7);
    noise(tr, { t, tau: 0.004 + R() * 0.01, bp: [900 + R() * 3500, 2.5], gain: 0.06 + R() * 0.1, rnd: R });
  }
  addTail(tr, dry, env, 2 + size * 0.6, R);
  return finish(tr, 0.95);
}

// ---------------------------------------------------------------- recargas
const P = {
  release: (tr, t, R) => click(tr, t, { f: [3400, 5100], tau: 0.008, gain: 0.12, rnd: R }),
  magOut: (tr, t, R) => { slide(tr, t, 0.11, { f: 2100, f1: 1500, gain: 0.13, rnd: R }); ring(tr, { t: t + 0.09, f: [900, 1400, 2300], tau: 0.03, gain: 0.05, rnd: R }); },
  magIn: (tr, t, R) => { slide(tr, t, 0.08, { f: 1500, f1: 2000, gain: 0.12, rnd: R }); click(tr, t + 0.085, { f: [1200, 1900, 2900, 4300], tau: 0.025, gain: 0.42, bp: 2500, rnd: R, thump: 170 }); },
  rack: (tr, t, R) => { slide(tr, t, 0.07, { f: 2600, f1: 1900, gain: 0.14, rnd: R }); ring(tr, { t: t + 0.06, f: [2800, 4100], tau: 0.02, gain: 0.06, rnd: R }); click(tr, t + 0.13, { f: [1500, 2300, 3600, 5100], tau: 0.03, gain: 0.5, rnd: R, thump: 150 }); },
  charge: (tr, t, R) => { slide(tr, t, 0.1, { f: 2300, f1: 1600, gain: 0.15, rnd: R }); click(tr, t + 0.17, { f: [1300, 2100, 3300, 4800], tau: 0.035, gain: 0.55, rnd: R, thump: 130 }); },
  boltUp: (tr, t, R) => click(tr, t, { f: [2000, 3100, 4600], tau: 0.015, gain: 0.18, rnd: R }),
  boltBack: (tr, t, R) => slide(tr, t, 0.13, { f: 1700, f1: 1250, gain: 0.15, rnd: R }),
  boltFwd: (tr, t, R) => slide(tr, t, 0.12, { f: 1350, f1: 1900, gain: 0.15, rnd: R }),
  boltDown: (tr, t, R) => click(tr, t, { f: [1600, 2500, 3800], tau: 0.03, gain: 0.35, rnd: R, thump: 140 }),
  round: (tr, t, R) => { click(tr, t, { f: [2500, 3700, 5300], tau: 0.01, gain: 0.16, rnd: R }); slide(tr, t + 0.01, 0.04, { f: 3000, gain: 0.05, rnd: R }); },
  shell: (tr, t, R) => { slide(tr, t, 0.05, { f: 1500, f1: 1200, q: 1.3, gain: 0.16, rnd: R }); click(tr, t + 0.05, { f: [2800, 4000], tau: 0.012, gain: 0.22, rnd: R, thump: 200 }); },
  pump: (tr, t, R) => { slide(tr, t, 0.09, { f: 1300, f1: 900, q: 1.6, gain: 0.18, rnd: R }); click(tr, t + 0.08, { f: [900, 1500, 2300], tau: 0.03, gain: 0.3, rnd: R, thump: 120 }); slide(tr, t + 0.17, 0.08, { f: 1500, f1: 1900, q: 1.6, gain: 0.16, rnd: R }); click(tr, t + 0.25, { f: [1800, 2700, 4100], tau: 0.025, gain: 0.38, rnd: R }); },
  cylOpen: (tr, t, R) => { click(tr, t, { f: [2600, 3900], tau: 0.012, gain: 0.25, rnd: R }); slide(tr, t + 0.02, 0.06, { f: 2400, gain: 0.06, rnd: R }); },
  eject: (tr, t, R, n = 6) => { slide(tr, t, 0.05, { f: 2800, gain: 0.08, rnd: R }); for (let i = 0; i < n; i++) casing(tr, t + 0.12 + R() * 0.2, R, 0.04); },
  cylClose: (tr, t, R) => { click(tr, t, { f: [1700, 2600, 3900], tau: 0.02, gain: 0.4, rnd: R, thump: 160 }); for (let i = 0; i < 7; i++) click(tr, t + 0.05 + i * 0.028, { f: [4200, 6000], tau: 0.005, gain: 0.05 * (1 - i / 8), rnd: R }); },
  nock: (tr, t, R) => { click(tr, t, { f: [700, 1300, 2100], tau: 0.012, gain: 0.12, rnd: R, bp: 1400 }); noise(tr, { t: t + 0.12, dur: 0.45, a: 0.25, tau: 0.25, bp: [380, 3], bp1: 520, gain: 0.14, rnd: R, shape: k => 0.5 + 0.5 * Math.sin(k * 60) }); },
  crank: (tr, t, R, dur = 1.1) => { const n = 14; for (let i = 0; i < n; i++) click(tr, t + dur * Math.pow(i / n, 0.85), { f: [2100, 3200], tau: 0.008, gain: 0.12, rnd: R }); click(tr, t + dur + 0.05, { f: [900, 1400, 2200], tau: 0.03, gain: 0.4, rnd: R, thump: 110 }); },
  rocketIn: (tr, t, R) => { slide(tr, t, 0.35, { f: 900, f1: 700, q: 1.2, gain: 0.16, rnd: R }); click(tr, t + 0.36, { f: [600, 1100, 1700], tau: 0.05, gain: 0.45, rnd: R, thump: 90 }); click(tr, t + 0.55, { f: [2100, 3300], tau: 0.015, gain: 0.2, rnd: R }); },
  pin: (tr, t, R) => ring(tr, { t, f: [3100, 4500, 6200], tau: [0.05, 0.035, 0.025], gain: 0.2, rnd: R }),
};

/** Recarga: sequência por tipo, encaixada no tempo de recarga (dur). empty = pente estava vazio (puxa o ferrolho). */
function renderReload(kind, { sr = 48000, dur = 1.5, empty = true, rounds = 6, seed = 1 } = {}) {
  const R = rand(seed * 977 + kind.length);
  const tr = new Track(sr, dur + 0.6);
  const at = f => Math.max(0.01, f * dur);
  switch (kind) {
    case 'pistol': case 'smg':
      P.release(tr, at(0.03), R); P.magOut(tr, at(0.06), R); P.magIn(tr, at(0.5), R); if (empty) (kind === 'smg' ? P.charge : P.rack)(tr, at(0.78), R); break;
    case 'rifle':
      P.release(tr, at(0.03), R); P.magOut(tr, at(0.06), R); P.magIn(tr, at(0.45), R); if (empty) P.charge(tr, at(0.74), R); else click(tr, at(0.74), { f: [1900, 2800], tau: 0.015, gain: 0.2, rnd: R }); break;
    case 'sniper':
      P.boltUp(tr, at(0.02), R); P.boltBack(tr, at(0.07), R); P.magOut(tr, at(0.22), R); P.magIn(tr, at(0.5), R); P.boltFwd(tr, at(0.76), R); P.boltDown(tr, at(0.88), R); break;
    case 'revolver': {
      P.cylOpen(tr, at(0.03), R); P.eject(tr, at(0.12), R, Math.min(6, rounds));
      const n = Math.max(1, Math.min(6, rounds));
      for (let i = 0; i < n; i++) P.round(tr, at(0.36 + 0.42 * i / n), R);
      P.cylClose(tr, at(0.86), R); break;
    }
    case 'shotgun': {
      const n = Math.max(1, Math.min(8, rounds));
      for (let i = 0; i < n; i++) P.shell(tr, at(0.04 + 0.68 * i / n), R);
      if (empty) P.pump(tr, at(0.8), R); break;
    }
    case 'bow': P.nock(tr, at(0.05), R); break;
    case 'crossbow': P.crank(tr, at(0.05), R, dur * 0.65); P.nock(tr, at(0.82), R); break;
    case 'launcher': P.rocketIn(tr, at(0.15), R); break;
    case 'throwable': P.pin(tr, at(0.6), R); break;
    default: P.release(tr, at(0.05), R); P.magOut(tr, at(0.1), R); P.magIn(tr, at(0.55), R);
  }
  // reverberação curta de "perto do corpo" para não soar seco demais
  roomTail(tr, tr.d.slice(), { rt: 0.25, wet: 0.12, damp: 0.5, pre: 0.003 });
  return finish(tr, 0.7);
}

/** Estalos do fogo em loop (4 s, costura suave) — antes era gerado na thread principal no 1º incêndio (30 ms). */
function renderCrackle({ sr = 48000, seed = 1 } = {}) {
  const R = rand(seed * 13 + 3);
  const len = sr * 4, d = new Float32Array(len);
  let lp = 0;
  for (let i = 0; i < len; i++) { lp += (R() * 2 - 1 - lp) * 0.02; d[i] = lp * 0.9; }
  for (let k = 0; k < 420; k++) {
    const at = Math.floor(R() * (len - sr * 0.05)), amp = Math.pow(R(), 2.2) * 0.9, dec = 0.002 + R() * 0.012, n = Math.floor(sr * dec * 5);
    for (let i = 0; i < n; i++) d[at + i] += (R() * 2 - 1) * amp * Math.exp(-i / (sr * dec));
  }
  const fade = sr * 0.05;
  for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = d[i] * k + d[len - fade + i] * (1 - k); }
  return d;
}

// ---------------------------------------------------------------- API
export const SHOT_NAMES = Object.keys(SHOTS);
/** Nomes de som aceitos (o que fx.sound pode trazer). */
export const SYNTH_GUNS = ['pistol', 'revolver', 'rifle', 'smg', 'shotgun', 'sniper', 'bow', 'crossbow', 'launcher', 'throw', 'pin', 'dry', 'explosion', 'explosion-big'];
/** Tipo de recarga por modelo base da arma. */
export const RELOAD_KIND = { pistola: 'pistol', revolver: 'revolver', fuzil: 'rifle', escopeta: 'shotgun', submetralhadora: 'smg', sniper: 'sniper', arco: 'bow', besta: 'crossbow', bazuca: 'launcher', lancafoguetes: 'launcher', granada: 'throwable', molotov: 'throwable', dinamite: 'throwable', c4: 'throwable', fumaca: 'throwable' };

/**
 * Renderiza um som. name: perfil de tiro (pistol, rifle...), 'bow', 'crossbow', 'launcher', 'throw', 'pin', 'dry',
 * 'explosion', 'explosion-big', ou 'reload:<tipo>'. opts: { sr, env: 'out'|'in'|'tunnel', seed, dur, empty, rounds }
 * → Float32Array (mono, pico 0,4–0,95)
 */
export function renderSound(name, opts = {}) {
  if (name.startsWith('reload:')) return renderReload(name.slice(7), opts);
  if (SHOTS[name]) return renderShot(name, opts);
  switch (name) {
    case 'bow': return renderBow(false, opts);
    case 'crossbow': return renderBow(true, opts);
    case 'launcher': return renderLauncher(opts);
    case 'throw': return renderThrow(opts);
    case 'pin': return renderThrow({ ...opts, pin: true });
    case 'dry': return renderDry(opts);
    case 'explosion': return renderExplosion({ ...opts, size: 0.6 });
    case 'explosion-big': return renderExplosion({ ...opts, size: 1.6 });
    case 'fire-crackle': return renderCrackle(opts);
  }
  return renderShot('pistol', opts);
}
