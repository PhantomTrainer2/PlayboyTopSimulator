// V9 (3.3): caneta das criaturas. As peças são massas e membros em 3D (cadeias de elipses) projetadas para o ângulo da câmera,
// ordenadas por profundidade e pintadas com contorno e 3 tons (luz fixa em cima à esquerda). Eixos do bicho: +x = lado ESQUERDO,
// +y = cima, +z = frente; 1 un = altura do corpo; chão em y = 0. Puro Canvas2D (roda no worker), sem sorteio nem relógio.
import { makeProjector, add3, sub3, sc3, len3, lerp3 } from '../rig.js';
import { mix, shade, rgba, deepen, clamp, lerp } from '../paint/util.js';
export { add3, sub3, sc3, len3, lerp3, mix, shade, rgba, deepen, clamp, lerp };

export const TAU = Math.PI * 2;
const HN = 16, CA = [], SA = [];
for (let i = 0; i < HN; i++) { CA.push(Math.cos(i / HN * TAU)); SA.push(Math.sin(i / HN * TAU)); }
export const INK = '#140c10';

export const unit = v => sc3(v, 1 / (len3(v) || 1));
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const smooth01 = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
/** Sino suave: 0 até `a`, 1 em `b`, 0 de `c` em diante (preparo e impacto dos golpes). */
export const bell = (t, a, b, c) => (t <= a || t >= c ? 0 : t < b ? smooth01((t - a) / (b - a)) : 1 - smooth01((t - b) / (c - b)));
/** Passada: o pé apoia recuando (duty) e volta pelo ar. t 0..1; devolve { z, y }. */
export function step(t, off, duty, stride, lift) {
  const u = (((t + off) % 1) + 1) % 1;
  if (u < duty) return { z: stride * (1 - 2 * u / duty), y: 0 };
  const s = (u - duty) / (1 - duty);
  return { z: stride * (-1 + 2 * smooth01(s)), y: lift * Math.sin(Math.PI * s) };
}
/** Gerador determinístico para manchas e verrugas (mesma semente = mesmo desenho em qualquer worker). */
export function seeded(n) { let h = (n * 7919 + 17) % 2147483647 || 1; return () => (h = (h * 16807) % 2147483647) / 2147483647; }

/** Amostra de massa: centro, meia-largura (x), meia-altura e meia-profundidade (z). */
export const S = (p, hw, hh = hw, hz = hw) => [p[0], p[1], p[2], hw, hh, hz];
/** Catmull-Rom sobre amostras [x, y, z, hw, hh, hz] em `n` pontos (volume variável ao longo do membro). */
export function spline(P, n) {
  const out = [], m = P.length;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1) * (m - 1), k = Math.min(m - 2, Math.floor(u)), f = u - k;
    const a = P[Math.max(0, k - 1)], b = P[k], c = P[k + 1], d = P[Math.min(m - 1, k + 2)];
    const q = [];
    for (let j = 0; j < 6; j++) q.push(j < 3
      ? 0.5 * (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f)
      : lerp(b[j], c[j], f));
    out.push(q);
  }
  return out;
}
/** IK de 2 ossos (bend = para onde a junta aponta). Devolve { k: junta, f: ponta alcançada }. */
export function ik(h, f, a, b, bend) {
  const v = sub3(f, h), d = len3(v) || 1e-6, D = clamp(d, Math.abs(a - b) + 1e-4, (a + b) * 0.999);
  const u = sc3(v, 1 / d), x = (a * a + D * D - b * b) / (2 * D), y = Math.sqrt(Math.max(0, a * a - x * x));
  const k = bend[0] * u[0] + bend[1] * u[1] + bend[2] * u[2];
  const n = unit(sub3(bend, sc3(u, k)));
  return { k: add3(add3(h, sc3(u, x)), sc3(n, y)), f: add3(h, sc3(u, D)) };
}
export const shadowOf = col => mix(shade(col, -0.4), '#1d1424', 0.24);
const lightOf = col => mix(col, '#fff3e2', 0.42);

export class Pen {
  constructor(ctx, { theta, W, H, spec }) {
    this.ctx = ctx; this.pr = makeProjector(theta); this.theta = theta; this.cos = Math.cos(theta); this.sin = Math.sin(theta);
    const k = Math.min(H / spec.u, W / spec.w);
    this.k = k; this.px = 1 / k; this.ox = W / 2; this.oy = H - spec.g * k;
    this.lw = Math.max(1.15 / k, 0.0062); // contorno
    this.view = this.pr.view;
    this.parts = [];
  }
  /** > 0 quando a normal aponta para a câmera. */
  facing(n) { return n[0] * this.view[0] + n[2] * this.view[2]; }
  /** Componente horizontal de tela de uma direção (< 0 = para a luz). */
  screenX(n) { return n[0] * this.cos - n[2] * this.sin; }
  depth(p) { return p[0] * this.sin + p[2] * this.cos; }
  /** Guarda uma peça; `p` = ponto 3D ou profundidade pronta. */
  add(p, fn, bias = 0) { this.parts.push({ d: (typeof p === 'number' ? p : this.depth(p)) + bias, fn, i: this.parts.length }); }

  // ------------------------------------------------------------ cadeias de elipses
  _ell(q, grow = 0, sc = 1, dx = 0, dy = 0) {
    const x = q[0] * this.cos - q[2] * this.sin, rx = Math.hypot(q[3] * this.cos, q[5] * this.sin), ry = q[4];
    return { x: x + dx * rx, y: -q[1] + dy * ry, rx: Math.max(1e-4, rx * sc + grow), ry: Math.max(1e-4, ry * sc + grow) };
  }
  _sub(E) {
    const c = this.ctx;
    for (let i = 0; i < E.length; i++) {
      const a = E[i];
      c.moveTo(a.x + a.rx, a.y); c.ellipse(a.x, a.y, a.rx, a.ry, 0, 0, TAU);
      if (i) hullPair(c, E[i - 1], a);
    }
  }
  _path(E) { this.ctx.beginPath(); this._sub(E); }

  /**
   * Corpo de várias massas/trechos com UMA silhueta: contorno de todas, sombra de todas e depois luz por massa (do fundo para a
   * frente), sem linha escura entre elas. chains: [{ Q, col?, tex?(c, box), rim?, bias?, flat? }].
   */
  blob(chains, col, o = {}) {
    const c = this.ctx, lw = this.lw * (o.line ?? 1);
    const list = chains.filter(Boolean).map((ch, i) => ({ ...ch, i, d: ch.Q.reduce((s, q) => s + this.depth(q), 0) / ch.Q.length + (ch.bias || 0) }));
    list.sort((a, b) => a.d - b.d || a.i - b.i);
    if (lw) { c.fillStyle = INK; for (const ch of list) { this._path(ch.Q.map(q => this._ell(q, lw))); c.fillStyle = rgba(deepen(ch.col || col, 0.82), 1); c.fill(); } }
    for (const ch of list) { this._path(ch.Q.map(q => this._ell(q))); c.fillStyle = shadowOf(ch.col || col); c.fill(); }
    let n = 0;
    for (const ch of list) {
      const cl = ch.col || col, base = ch.Q.map(q => this._ell(q));
      c.save(); this._path(base); c.clip();
      let x0 = 99, x1 = -99, y0 = 99, y1 = -99;
      for (const e of base) { x0 = Math.min(x0, e.x - e.rx); x1 = Math.max(x1, e.x + e.rx); y0 = Math.min(y0, e.y - e.ry); y1 = Math.max(y1, e.y + e.ry); }
      if (n++ && (ch.rim ?? 0.7)) { c.globalAlpha = ch.rim ?? 0.7; c.fillStyle = shadowOf(cl); c.fillRect(x0, y0, x1 - x0, y1 - y0); c.globalAlpha = 1; } // borda de sombra separa a massa das de trás
      this._path(ch.Q.map(q => this._ell(q, 0, 0.86, -0.12, -0.17))); c.fillStyle = cl; c.fill();
      // realce só nos bojos (bíceps, antebraço, coxa…): uma risca do começo ao fim faria o membro parecer um tubo
      let rm = 0; for (const q of ch.Q) rm = Math.max(rm, q[3]);
      const hi = []; c.fillStyle = rgba(lightOf(cl), 0.3 + (o.gloss || 0) * 0.3);
      const flush = () => { if (hi.length) { this._path(hi); c.fill(); hi.length = 0; } };
      for (const q of ch.Q) { if (q[3] < rm * 0.84) flush(); else hi.push(this._ell(q, 0, 0.44, -0.34, -0.44)); }
      flush();
      if (ch.tex) ch.tex(c, { x0, x1, y0, y1 });
      c.restore();
    }
  }
  /** Um volume solto. */
  chain(Q, col, o = {}) { this.blob([{ Q, col, tex: o.tex, rim: o.rim }], col, o); }

  // ------------------------------------------------------------ superfícies e detalhes
  _trace(P3, close = true) {
    const c = this.ctx; c.beginPath();
    P3.forEach((p, i) => { const q = this.pr(p); if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); });
    if (close) c.closePath();
  }
  /** Placa/pano/garra chapada. */
  poly(P3, col, { line = 0.8, light = 0, ink = null } = {}) {
    const c = this.ctx; this._trace(P3);
    c.fillStyle = light > 0 ? mix(col, '#fff3e2', light) : light < 0 ? mix(col, '#1d1424', -light) : col; c.fill();
    if (line) { c.strokeStyle = ink || rgba(deepen(col, 0.82), 1); c.lineWidth = this.lw * line; c.stroke(); }
  }
  /** Traço (dobra, cicatriz, rachadura) por pontos 3D. */
  stroke(P3, col, width, alpha = 1) {
    const c = this.ctx, P = P3.map(p => this.pr(p));
    c.beginPath(); c.moveTo(P[0].x, P[0].y);
    if (P.length === 3) c.quadraticCurveTo(P[1].x, P[1].y, P[2].x, P[2].y);
    else for (let i = 1; i < P.length; i++) c.lineTo(P[i].x, P[i].y);
    c.strokeStyle = alpha < 1 ? rgba(col, alpha) : col; c.lineWidth = Math.max(width, this.px); c.stroke();
  }
  /** Mancha elíptica num ponto de superfície com normal n (achata de lado, some por trás). */
  spot(p, n, r, col, { min = 0.12, squash = 1 } = {}) {
    const f = this.facing(n); if (f < min) return;
    const c = this.ctx, q = this.pr(p);
    c.beginPath(); c.ellipse(q.x, q.y, r * clamp(f, 0.3, 1), r * squash, 0, 0, TAU); c.fillStyle = col; c.fill();
  }
  /** Corno/garra/presa: cone curvo pelos pontos, afinando até a ponta. */
  cone(P3, r0, col, { n = 6, tip = 0.14, line = 0.8 } = {}) {
    const Q = spline(P3.map((p, i) => { const r = lerp(r0, r0 * tip, i / (P3.length - 1)); return [p[0], p[1], p[2], r, r, r]; }), n);
    this.blob([{ Q }], col, { gloss: 0.6, line });
  }
  /** Olho num ponto com normal: achata de lado e some por trás. */
  eye(p, nrm, r, iris, { slit = false, closed = 0, socket = null } = {}) {
    const f = this.facing(nrm); if (f < 0.14) return;
    const c = this.ctx, q = this.pr(p), sx = clamp(f * 1.15, 0.35, 1);
    if (socket && closed <= 0.6) { c.beginPath(); c.ellipse(q.x, q.y, r * 1.55 * sx, r * 1.35, 0, 0, TAU); c.fillStyle = socket; c.fill(); } // fechado: só a pálpebra (a órbita viraria uma bola preta)
    if (closed > 0.6) { c.beginPath(); c.moveTo(q.x - r * sx, q.y); c.quadraticCurveTo(q.x, q.y + r * 0.55, q.x + r * sx, q.y); c.strokeStyle = INK; c.lineWidth = this.lw * 1.4; c.stroke(); return; }
    c.beginPath(); c.ellipse(q.x, q.y, r * sx, r * 0.82, 0, 0, TAU); c.fillStyle = iris; c.fill(); c.strokeStyle = INK; c.lineWidth = this.lw * 0.9; c.stroke();
    c.beginPath(); c.ellipse(q.x, q.y, (slit ? 0.22 : 0.4) * r * sx, r * 0.68, 0, 0, TAU); c.fillStyle = '#0c0a0a'; c.fill();
    c.beginPath(); c.arc(q.x - r * 0.34 * sx, q.y - r * 0.3, r * 0.2, 0, TAU); c.fillStyle = '#fff8e8'; c.fill();
  }
  /** Membrana de asa: raiz → punho → pontas dos dedos (borda recortada) → costas, com os ossos por cima. */
  membrane(root, wrist, tips, back, col, bone, r) {
    const c = this.ctx, W = this.pr(wrist), R = this.pr(root);
    c.beginPath(); c.moveTo(R.x, R.y); c.lineTo(W.x, W.y);
    let last = null;
    [...tips, back].forEach((t, i) => {
      const p = this.pr(t);
      if (!i) c.lineTo(p.x, p.y);
      else { const mx = (p.x + last.x) / 2, my = (p.y + last.y) / 2; c.quadraticCurveTo(lerp(mx, W.x, 0.36), lerp(my, W.y, 0.36), p.x, p.y); }
      last = p;
    });
    c.closePath();
    const n = unit(cross3(sub3(tips[0], wrist), sub3(back, wrist)));
    const lit = Math.abs(n[1]) * 0.35 + 0.65 * Math.abs(n[0] * this.view[0] + n[2] * this.view[2]);
    const c1 = mix(shade(col, -0.34), col, clamp(lit, 0, 1)), L = this.pr(tips[tips.length >> 1]);
    const g = c.createLinearGradient(W.x, W.y, L.x, L.y + 1e-4);
    g.addColorStop(0, mix(c1, '#fff3e2', 0.14)); g.addColorStop(0.55, c1); g.addColorStop(1, mix(shade(c1, -0.3), '#1d1424', 0.2));
    c.fillStyle = g; c.fill(); c.strokeStyle = rgba(deepen(col, 0.85), 1); c.lineWidth = this.lw * 1.5; c.stroke();
    // dobras entre os dedos
    for (let i = 0; i < tips.length; i++) {
      const a = tips[i], b = i + 1 < tips.length ? tips[i + 1] : back;
      this.stroke([lerp3(wrist, lerp3(a, b, 0.5), 0.3), lerp3(wrist, lerp3(a, b, 0.5), 0.78)], shade(c1, -0.35), this.lw * 1.2, 0.55);
    }
    this.blob(tips.map(t => ({ Q: spline([S(wrist, r), S(add3(lerp3(wrist, t, 0.5), [0, 0.02, 0]), r * 0.55), S(t, r * 0.16)], 7), rim: 0 })), bone, { line: 0.8 });
  }
  /** Pinta tudo por profundidade. */
  flush() {
    const c = this.ctx;
    c.save(); c.setTransform(this.k, 0, 0, this.k, this.ox, this.oy); c.lineJoin = 'round'; c.lineCap = 'round';
    this.parts.sort((a, b) => a.d - b.d || a.i - b.i);
    for (const p of this.parts) p.fn();
    c.restore(); this.parts.length = 0;
  }
}

/** Casco convexo de duas elipses por amostragem (mesmo sentido sempre: união 'nonzero'). */
const _pts = [];
function hullPair(c, a, b) {
  const P = _pts; P.length = 0;
  for (let i = 0; i < HN; i++) P.push([a.x + CA[i] * a.rx, a.y + SA[i] * a.ry], [b.x + CA[i] * b.rx, b.y + SA[i] * b.ry]);
  P.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const H = [], cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  for (const p of P) { while (H.length > 1 && cr(H[H.length - 2], H[H.length - 1], p) <= 0) H.pop(); H.push(p); }
  const t = H.length + 1;
  for (let i = P.length - 2; i >= 0; i--) { const p = P[i]; while (H.length >= t && cr(H[H.length - 2], H[H.length - 1], p) <= 0) H.pop(); H.push(p); }
  H.pop();
  c.moveTo(H[0][0], H[0][1]); for (let i = 1; i < H.length; i++) c.lineTo(H[i][0], H[i][1]); c.closePath();
}
