// Arte dos monstros em billboard (V5, pedido 65) — puro Canvas2D (roda no worker com OffscreenCanvas).
//   paintMonster(ctx, m, W, H)  pinta o monstro (de frente/¾ ou de perfil) ocupando o quadro, pés na base.
// Humanoides (art.doll) usam o pintor do boneco 2.5D (mesma anatomia/roupas/traços de raça do criador);
// feras, dragões, gosmas, aberrações e elementais têm pintores próprios aqui. Uma textura por TIPO de monstro
// (todas as cópias compartilham), pintada uma vez.
import { paintFrame, prepare, solidify } from '../characters/painter.js';
import { normalize } from '../characters/catalog.js';
import { mix, shade, rgba, deepen, rng } from '../characters/paint/util.js';
import { dollRecipe } from './look.js';
import { idleSpec } from '../characters/framing.js'; // V8 (4.1a): mesmo enquadramento do boneco

/** Proporção (largura/altura) do quadro do monstro. */
const _dollAsp = new Map();
/** V8 (4.1a): quadro (aspecto, escala u/1,25 e folga dos pés g/1,25 em alturas do token) do monstro `art.doll`; null nos demais. */
export function artFrame(m) {
  if (!m?.art?.doll) return null;
  const key = (m.id || m.name || '') + '|' + JSON.stringify(m.art.doll);
  let a = _dollAsp.get(key);
  if (a == null) {
    try { const sp = idleSpec(prepare(normalize(dollRecipe(m.art.doll, m.name)))); a = { aspect: +sp.aspect.toFixed(4), s: sp.u / 1.25, g: sp.g / 1.25 }; }
    catch { a = { aspect: 0.72, s: 1, g: 0 }; }
    _dollAsp.set(key, a);
  }
  return a;
}
export function artAspect(m) {
  const k = m?.art?.kind;
  if (m?.art?.doll) return artFrame(m).aspect; // V8 (4.1a): humanoide pelo pintor do boneco — largura do quadro da receita (centauro e afins ficam mais largos)
  return { canine: 1.5, bear: 1.5, owlbear: 1.35, rat: 1.6, lizard: 1.7, dragon: 1.5, wyvern: 1.4, hydra: 1.3, spider: 1.6, bat: 1.6, eye: 1, mimic: 1.1, cube: 1, elemental: 0.8, skeleton: 0.72 }[k] || 1;
}

export function paintMonster(ctx, m, W, H) {
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (m.art?.doll) {
    const rec = normalize(dollRecipe(m.art.doll, m.name));
    const P = prepare(rec);
    paintFrame(ctx, P, { theta: -0.5, anim: 'idle', frame: 0, W, H, detail: 2, auto: true, spec: idleSpec(P), shadow: false }); // V8 (4.1a): mesmo quadro do boneco
    try { solidify(ctx, ctx.canvas); } catch { /* sem canvas de origem */ }
    ctx.restore();
    return;
  }
  const P = PAINTERS[m.art?.kind] || PAINTERS.blob;
  // unidades: 1 = altura do quadro; origem no chão, no meio; y para baixo (negativo = para cima)
  ctx.setTransform(H, 0, 0, H, W / 2, H * 0.975);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const A = { ...(m.art || {}), r: rng((m.id || 'x').length * 131 + 7), w: W / H, px: 1 / H };
  try { P(ctx, A); } catch (err) { console.warn('[bestiário] arte', m.id, err); }
  ctx.restore();
}

// ---------------------------------------------------------------- utilidades de pintura
function grad(g, col, y0, y1, k = 1) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, mix(col, '#ffffff', 0.22 * k)); gr.addColorStop(0.45, col); gr.addColorStop(1, shade(col, -0.38 * k));
  return gr;
}
/** Preenche o caminho com gradiente vertical + contorno escuro. */
function fillPath(g, build, col, { y0 = -1, y1 = 0, line = 0.007, k = 1, flat = false } = {}) {
  build(); g.fillStyle = flat ? col : grad(g, col, y0, y1, k); g.fill();
  if (line) { build(); g.strokeStyle = rgba(deepen(col, 0.75), 0.9); g.lineWidth = line; g.stroke(); }
}
const E = (g, x, y, rx, ry, rot = 0) => { g.beginPath(); g.ellipse(x, y, Math.max(1e-4, rx), Math.max(1e-4, ry), rot, 0, Math.PI * 2); };
function poly(g, pts, close = true) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); if (close) g.closePath(); }
/** Curva suave por pontos (Catmull-Rom → Bézier). */
function smooth(g, pts, close = true) {
  const n = pts.length;
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
  const get = i => pts[close ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < (close ? n : n - 1); i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    g.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
  if (close) g.closePath();
}
function eye(g, x, y, r, iris = '#e0c040', { glow = false, slit = false } = {}) {
  if (glow) { const gr = g.createRadialGradient(x, y, 0, x, y, r * 3); gr.addColorStop(0, rgba(iris, 0.8)); gr.addColorStop(1, rgba(iris, 0)); g.fillStyle = gr; E(g, x, y, r * 3, r * 3); g.fill(); }
  E(g, x, y, r, r * 0.85); g.fillStyle = iris; g.fill();
  E(g, x, y, slit ? r * 0.25 : r * 0.45, r * 0.75); g.fillStyle = '#0c0a0a'; g.fill();
  E(g, x - r * 0.3, y - r * 0.3, r * 0.22, r * 0.22); g.fillStyle = 'rgba(255,255,255,0.85)'; g.fill();
}
/** Pinceladas de pelo/escamas dentro do recorte atual. */
function strokes(g, A, box, col, n = 220, len = 0.03, ang = Math.PI / 2, spread = 0.8, alpha = 0.25) {
  const r = A.r;
  g.lineWidth = A.px * 1.6;
  for (let i = 0; i < n; i++) {
    const x = box[0] + r() * (box[2] - box[0]), y = box[1] + r() * (box[3] - box[1]), a = ang + (r() - 0.5) * spread, l = len * (0.5 + r());
    g.strokeStyle = rgba(r() < 0.5 ? shade(col, -0.35) : mix(col, '#ffffff', 0.3), alpha);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
}
function scales(g, A, box, col, s = 0.03) {
  g.lineWidth = A.px * 1.3; g.strokeStyle = rgba(deepen(col, 0.6), 0.45);
  for (let y = box[1], row = 0; y < box[3]; y += s * 0.6, row++) for (let x = box[0] + (row % 2) * s / 2; x < box[2]; x += s) { g.beginPath(); g.arc(x, y, s * 0.55, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
}
function leg(g, pts, w0, w1, col) {
  // tubo cônico pelos pontos
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < pts.length - 1; i++) {
    const t = i / Math.max(1, pts.length - 2);
    g.strokeStyle = rgba(deepen(col, 0.75), 0.9); g.lineWidth = (w0 + (w1 - w0) * t) + 0.012;
    g.beginPath(); g.moveTo(pts[i][0], pts[i][1]); g.lineTo(pts[i + 1][0], pts[i + 1][1]); g.stroke();
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const t = i / Math.max(1, pts.length - 2);
    g.strokeStyle = col; g.lineWidth = w0 + (w1 - w0) * t;
    g.beginPath(); g.moveTo(pts[i][0], pts[i][1]); g.lineTo(pts[i + 1][0], pts[i + 1][1]); g.stroke();
  }
}

// ---------------------------------------------------------------- pintores
const PAINTERS = {};

// quadrúpedes de perfil (olham para a direita): lobo, cão infernal, urso, urso-coruja, rato, basilisco
function quadruped(g, A, o) {
  const col = A.color, belly = A.belly || mix(col, '#ffffff', 0.3), far = shade(col, -0.3);
  const { len = 0.42, top = -0.66, bot = -0.4, legH = 0.4, neck = [0.28, -0.62], headAt: head = [0.5, -0.76], headR = 0.11, tail = null, thick = 0.075 } = o;
  const cx = -0.02;
  // pernas do lado de longe
  for (const [x, hind] of [[cx + len * 0.55, false], [cx - len * 0.62, true]]) {
    const kx = hind ? x - 0.06 : x + 0.01;
    leg(g, [[x + 0.04, bot + 0.02], [kx + 0.05, -legH * 0.45], [x + 0.06, -0.012]], thick, thick * 0.6, far);
  }
  // cauda
  if (tail) tail(g, cx - len, (top + bot) / 2);
  // corpo
  const body = () => smooth(g, [[cx - len, (top + bot) / 2], [cx - len * 0.7, top + 0.01], [cx, top - 0.02], [cx + len * 0.75, top - 0.02], [cx + len, (top + bot) / 2 - 0.04], [cx + len * 0.8, bot + 0.02], [cx, bot + 0.04], [cx - len * 0.8, bot]]);
  fillPath(g, body, col, { y0: top - 0.05, y1: bot + 0.05 });
  g.save(); body(); g.clip();
  E(g, cx + 0.05, bot + 0.02, len * 0.85, 0.07); g.fillStyle = rgba(belly, 0.75); g.fill();
  if (o.fur !== false) strokes(g, A, [cx - len, top - 0.04, cx + len, bot + 0.05], col, 260, 0.035, Math.PI * 0.62, 0.5, 0.3);
  if (o.scaly) scales(g, A, [cx - len, top - 0.04, cx + len, bot + 0.05], col, 0.035);
  g.restore();
  // pescoço e cabeça
  const nk = () => smooth(g, [[cx + len * 0.55, top + 0.02], [neck[0], neck[1] - 0.06], [head[0] - 0.02, head[1] - headR * 0.7], [head[0] + 0.02, head[1] + headR * 0.6], [neck[0] + 0.06, neck[1] + 0.12], [cx + len * 0.75, bot - 0.02]]);
  fillPath(g, nk, col, { y0: top - 0.15, y1: bot });
  o.head(g, head[0], head[1], headR, col, belly);
  // pernas da frente (lado de perto)
  for (const [x, hind] of [[cx + len * 0.68, false], [cx - len * 0.5, true]]) {
    const kx = hind ? x - 0.07 : x;
    leg(g, [[x, bot + 0.0], [kx, -legH * 0.42], [x + 0.02, -0.012]], thick * 1.15, thick * 0.65, col);
    if (o.paw) o.paw(g, x + 0.02, -0.01, thick);
  }
}
const pawDark = (g, x, y, t) => { E(g, x + t * 0.25, y - t * 0.15, t * 0.75, t * 0.35); g.fillStyle = '#2a2018'; g.fill(); };
const claws = (g, x, y, t) => { g.strokeStyle = '#efe6d0'; g.lineWidth = t * 0.18; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x + t * (0.2 + k * 0.25), y - t * 0.1); g.lineTo(x + t * (0.45 + k * 0.25), y + t * 0.05); g.stroke(); } };

PAINTERS.canine = (g, A) => {
  const s = A.size || 1;
  void s;
  quadruped(g, A, {
    len: 0.4, top: -0.62, bot: -0.4, legH: 0.42, neck: [0.32, -0.66], headAt: [0.5, -0.78], headR: 0.1, thick: 0.06, paw: pawDark,
    tail: (gg, x, y) => { const t = () => smooth(gg, [[x + 0.04, y - 0.06], [x - 0.14, y - 0.02], [x - 0.3, y + 0.14], [x - 0.27, y + 0.2], [x - 0.12, y + 0.08], [x + 0.04, y + 0.03]]); fillPath(gg, t, A.color, { y0: y - 0.1, y1: y + 0.2 }); },
    head: (gg, hx, hy, r, col, belly) => {
      // orelhas
      for (const dx of [-0.05, 0.02]) { poly(gg, [[hx + dx - 0.035, hy - r * 0.6], [hx + dx + 0.005, hy - r * 1.9], [hx + dx + 0.045, hy - r * 0.5]]); gg.fillStyle = grad(gg, col, hy - r * 2, hy); gg.fill(); gg.strokeStyle = rgba(deepen(col, 0.7), 0.9); gg.lineWidth = 0.006; gg.stroke(); }
      const hd = () => smooth(gg, [[hx - r * 1.0, hy], [hx - r * 0.5, hy - r * 0.95], [hx + r * 0.6, hy - r * 0.8], [hx + r * 2.3, hy + r * 0.05], [hx + r * 2.35, hy + r * 0.45], [hx + r * 0.8, hy + r * 0.85], [hx - r * 0.6, hy + r * 0.8]]);
      fillPath(gg, hd, col, { y0: hy - r, y1: hy + r });
      gg.save(); hd(); gg.clip(); E(gg, hx + r * 1.2, hy + r * 0.6, r * 1.3, r * 0.35); gg.fillStyle = rgba(belly, 0.8); gg.fill(); gg.restore();
      E(gg, hx + r * 2.3, hy + r * 0.1, r * 0.22, r * 0.18); gg.fillStyle = '#141010'; gg.fill();
      gg.strokeStyle = '#2a1414'; gg.lineWidth = 0.006; gg.beginPath(); gg.moveTo(hx + r * 2.25, hy + r * 0.45); gg.quadraticCurveTo(hx + r * 1.5, hy + r * 0.6, hx + r * 0.7, hy + r * 0.35); gg.stroke();
      gg.fillStyle = '#f1efe9'; for (const fx of [1.6, 2.0]) { poly(gg, [[hx + r * fx, hy + r * 0.5], [hx + r * (fx + 0.12), hy + r * 0.78], [hx + r * (fx + 0.24), hy + r * 0.5]]); gg.fill(); }
      eye(gg, hx + r * 0.75, hy - r * 0.25, r * 0.2, A.eye || '#e0c040', { glow: !!A.fire });
      if (A.fire) { for (let k = 0; k < 7; k++) { const fx = hx - r * 1.2 - k * 0.06, fy = hy - r * 0.2 + k * 0.03; const gr = gg.createRadialGradient(fx, fy, 0, fx, fy, 0.06); gr.addColorStop(0, 'rgba(255,230,120,0.95)'); gr.addColorStop(0.5, 'rgba(255,120,30,0.8)'); gr.addColorStop(1, 'rgba(200,30,10,0)'); gg.fillStyle = gr; poly(gg, [[fx - 0.035, fy + 0.02], [fx + 0.01, fy - 0.11 - (k % 2) * 0.03], [fx + 0.04, fy + 0.02]]); gg.fill(); } }
    },
  });
};
PAINTERS.bear = (g, A) => quadruped(g, A, {
  len: 0.44, top: -0.78, bot: -0.36, legH: 0.38, neck: [0.32, -0.62], headAt: [0.5, -0.6], headR: 0.11, thick: 0.1, paw: claws,
  tail: (gg, x, y) => { E(gg, x + 0.01, y - 0.05, 0.04, 0.035); gg.fillStyle = A.color; gg.fill(); },
  head: (gg, hx, hy, r, col, belly) => {
    for (const dx of [-0.6, 0.15]) { E(gg, hx + r * dx, hy - r * 0.95, r * 0.32, r * 0.3); gg.fillStyle = col; gg.fill(); gg.strokeStyle = rgba(deepen(col, 0.7), 0.9); gg.lineWidth = 0.006; gg.stroke(); }
    const hd = () => smooth(gg, [[hx - r * 1.0, hy], [hx - r * 0.4, hy - r * 0.95], [hx + r * 0.6, hy - r * 0.75], [hx + r * 1.7, hy - r * 0.05], [hx + r * 1.75, hy + r * 0.45], [hx + r * 0.6, hy + r * 0.9], [hx - r * 0.7, hy + r * 0.75]]);
    fillPath(gg, hd, col, { y0: hy - r, y1: hy + r });
    gg.save(); hd(); gg.clip(); E(gg, hx + r * 1.2, hy + r * 0.3, r * 0.7, r * 0.5); gg.fillStyle = rgba(belly, 0.85); gg.fill(); gg.restore();
    E(gg, hx + r * 1.68, hy + r * 0.05, r * 0.2, r * 0.16); gg.fillStyle = '#141010'; gg.fill();
    eye(gg, hx + r * 0.55, hy - r * 0.25, r * 0.13, A.eye || '#14161c');
  },
});
PAINTERS.owlbear = (g, A) => quadruped(g, A, {
  len: 0.36, top: -0.82, bot: -0.36, legH: 0.38, neck: [0.28, -0.7], headAt: [0.4, -0.78], headR: 0.15, thick: 0.1, paw: claws,
  tail: (gg, x, y) => { poly(gg, [[x + 0.02, y - 0.08], [x - 0.12, y - 0.14], [x - 0.08, y - 0.02], [x - 0.13, y + 0.04], [x + 0.02, y + 0.02]]); gg.fillStyle = shade(A.color, -0.1); gg.fill(); },
  head: (gg, hx, hy, r, col, belly) => {
    for (const s of [-1, 1]) { poly(gg, [[hx + s * r * 0.5, hy - r * 0.7], [hx + s * r * 0.85, hy - r * 1.45], [hx + s * r * 0.95, hy - r * 0.5]]); gg.fillStyle = shade(col, -0.15); gg.fill(); }
    E(gg, hx, hy, r * 1.05, r); gg.fillStyle = grad(gg, col, hy - r, hy + r); gg.fill(); gg.strokeStyle = rgba(deepen(col, 0.7), 0.9); gg.lineWidth = 0.007; gg.stroke();
    for (const s of [-1, 1]) { E(gg, hx + s * r * 0.42, hy - r * 0.05, r * 0.42, r * 0.45); gg.fillStyle = rgba(belly, 0.9); gg.fill(); eye(gg, hx + s * r * 0.42, hy - r * 0.08, r * 0.18, A.eye || '#e0c040'); }
    poly(gg, [[hx - r * 0.16, hy + r * 0.12], [hx + r * 0.16, hy + r * 0.12], [hx, hy + r * 0.6]]); gg.fillStyle = '#3a3028'; gg.fill();
    gg.save(); E(gg, hx, hy + r * 1.4, r * 1.1, r * 0.6); gg.clip(); strokes(gg, A, [hx - r, hy + r * 0.8, hx + r, hy + r * 2], belly, 60, 0.03, Math.PI / 2, 0.4, 0.4); gg.restore();
  },
});
PAINTERS.rat = (g, A) => quadruped(g, A, {
  len: 0.4, top: -0.58, bot: -0.3, legH: 0.3, neck: [0.32, -0.46], headAt: [0.5, -0.5], headR: 0.1, thick: 0.045,
  paw: (gg, x, y, t) => { E(gg, x + t * 0.3, y - t * 0.1, t * 0.6, t * 0.25); gg.fillStyle = '#d8a0a0'; gg.fill(); },
  tail: (gg, x, y) => { gg.strokeStyle = '#d8a0a0'; gg.lineWidth = 0.022; gg.beginPath(); gg.moveTo(x + 0.04, y + 0.02); gg.bezierCurveTo(x - 0.2, y + 0.05, x - 0.15, y + 0.22, x - 0.32, y + 0.25); gg.stroke(); },
  head: (gg, hx, hy, r, col) => {
    for (const dx of [-0.4, 0.2]) { E(gg, hx + r * dx, hy - r * 0.95, r * 0.42, r * 0.45); gg.fillStyle = '#c88a8a'; gg.fill(); gg.strokeStyle = rgba(deepen(col, 0.7), 0.9); gg.lineWidth = 0.005; gg.stroke(); }
    const hd = () => smooth(gg, [[hx - r * 0.9, hy], [hx - r * 0.3, hy - r * 0.8], [hx + r * 0.7, hy - r * 0.5], [hx + r * 2.0, hy + r * 0.2], [hx + r * 0.7, hy + r * 0.75], [hx - r * 0.6, hy + r * 0.7]]);
    fillPath(gg, hd, col, { y0: hy - r, y1: hy + r });
    E(gg, hx + r * 1.98, hy + r * 0.2, r * 0.15, r * 0.13); gg.fillStyle = '#e08a9a'; gg.fill();
    gg.fillStyle = '#f1efe9'; gg.fillRect(hx + r * 1.6, hy + r * 0.45, r * 0.12, r * 0.25);
    eye(gg, hx + r * 0.6, hy - r * 0.15, r * 0.17, A.eye || '#d41c2c');
    gg.strokeStyle = 'rgba(30,20,20,0.6)'; gg.lineWidth = 0.003; for (let k = 0; k < 3; k++) { gg.beginPath(); gg.moveTo(hx + r * 1.7, hy + r * 0.25); gg.lineTo(hx + r * 2.6, hy + r * (0.0 + k * 0.25)); gg.stroke(); }
  },
});
PAINTERS.lizard = (g, A) => {
  const col = A.color;
  quadruped(g, A, {
    len: 0.46, top: -0.46, bot: -0.24, legH: 0.24, neck: [0.4, -0.38], headAt: [0.56, -0.4], headR: 0.08, thick: 0.05, scaly: true, fur: false, paw: claws,
    tail: (gg, x, y) => { const t = () => smooth(gg, [[x + 0.05, y - 0.07], [x - 0.15, y - 0.03], [x - 0.3, y + 0.12], [x - 0.33, y + 0.16], [x - 0.12, y + 0.07], [x + 0.05, y + 0.06]]); fillPath(gg, t, col, { y0: y - 0.1, y1: y + 0.2 }); },
    head: (gg, hx, hy, r, c2) => {
      const hd = () => smooth(gg, [[hx - r, hy], [hx - r * 0.2, hy - r * 0.85], [hx + r * 1.4, hy - r * 0.5], [hx + r * 2.6, hy + r * 0.1], [hx + r * 1.4, hy + r * 0.85], [hx - r * 0.6, hy + r * 0.8]]);
      fillPath(gg, hd, c2, { y0: hy - r, y1: hy + r });
      eye(gg, hx + r * 0.6, hy - r * 0.3, r * 0.32, A.eye || '#39ff14', { glow: true, slit: true });
      gg.strokeStyle = '#1a1010'; gg.lineWidth = 0.005; gg.beginPath(); gg.moveTo(hx + r * 2.5, hy + r * 0.2); gg.lineTo(hx + r * 0.2, hy + r * 0.4); gg.stroke();
    },
  });
  // espinhos nas costas
  g.fillStyle = A.spikes || shade(col, -0.35);
  for (let k = 0; k < 9; k++) { const x = -0.42 + k * 0.09, y = -0.48 + Math.abs(k - 4) * 0.004; poly(g, [[x - 0.025, y + 0.02], [x, y - 0.06], [x + 0.025, y + 0.02]]); g.fill(); }
};

PAINTERS.spider = (g, A) => {
  const col = A.color, far = shade(col, -0.3);
  const legs = (side, c) => {
    for (let k = 0; k < 4; k++) {
      const bx = 0.05 + k * 0.04, by = -0.32;
      const kx = side * (0.22 + k * 0.08), ky = -0.62 + k * 0.05;
      const fx = side * (0.36 + k * 0.12), fy = -0.01;
      leg(g, [[side * bx, by], [kx, ky], [fx, fy]], 0.035, 0.016, c);
    }
  };
  legs(-1, far);
  // abdômen (atrás) e cefalotórax
  E(g, -0.02, -0.5, 0.26, 0.22); g.fillStyle = grad(g, col, -0.72, -0.28); g.fill(); g.strokeStyle = rgba(deepen(col, 0.8), 0.9); g.lineWidth = 0.007; g.stroke();
  g.save(); E(g, -0.02, -0.5, 0.26, 0.22); g.clip(); strokes(g, A, [-0.3, -0.75, 0.25, -0.25], col, 200, 0.02, Math.PI / 2, 2, 0.35); g.restore();
  poly(g, [[-0.04, -0.6], [0.04, -0.6], [0.0, -0.53], [0.04, -0.46], [-0.04, -0.46], [0.0, -0.53]]); g.fillStyle = A.mark || '#b3121b'; g.fill();
  legs(1, col);
  E(g, 0.02, -0.33, 0.14, 0.11); g.fillStyle = grad(g, shade(col, 0.05), -0.44, -0.22); g.fill(); g.strokeStyle = rgba(deepen(col, 0.8), 0.9); g.stroke();
  for (const [x, y, r] of [[-0.03, -0.38, 0.022], [0.04, -0.38, 0.022], [-0.06, -0.41, 0.012], [0.07, -0.41, 0.012], [0.0, -0.42, 0.012]]) eye(g, x, y, r, A.eye || '#d41c2c', { glow: true });
  g.fillStyle = '#1a1010'; for (const s of [-1, 1]) { poly(g, [[s * 0.03, -0.28], [s * 0.06, -0.28], [s * 0.02, -0.2]]); g.fill(); }
};

PAINTERS.bat = (g, A) => {
  const col = A.color, wing = A.wing || shade(col, 0.1);
  const y0 = -0.62;
  for (const s of [-1, 1]) {
    const pts = [[s * 0.08, y0 - 0.05], [s * 0.3, y0 - 0.3], [s * 0.62, y0 - 0.22], [s * 0.7, y0 + 0.08], [s * 0.55, y0 + 0.02], [s * 0.48, y0 + 0.2], [s * 0.36, y0 + 0.08], [s * 0.26, y0 + 0.26], [s * 0.1, y0 + 0.12]];
    fillPath(g, () => poly(g, pts), wing, { y0: y0 - 0.3, y1: y0 + 0.3 });
    g.strokeStyle = rgba(deepen(wing, 0.6), 0.8); g.lineWidth = 0.008;
    for (const k of [3, 5, 7]) { g.beginPath(); g.moveTo(s * 0.3, y0 - 0.3); g.lineTo(pts[k][0], pts[k][1]); g.stroke(); }
  }
  E(g, 0, y0 + 0.05, 0.1, 0.16); g.fillStyle = grad(g, col, y0 - 0.1, y0 + 0.2); g.fill(); g.strokeStyle = rgba(deepen(col, 0.8), 0.9); g.lineWidth = 0.007; g.stroke();
  for (const s of [-1, 1]) { poly(g, [[s * 0.03, y0 - 0.12], [s * 0.1, y0 - 0.3], [s * 0.1, y0 - 0.1]]); g.fillStyle = col; g.fill(); g.stroke(); }
  E(g, 0, y0 - 0.1, 0.07, 0.065); g.fillStyle = col; g.fill(); g.stroke();
  for (const s of [-1, 1]) eye(g, s * 0.03, y0 - 0.12, 0.012, A.eye || '#e0c040', { glow: true });
  g.fillStyle = '#f1efe9'; for (const s of [-1, 1]) { poly(g, [[s * 0.012, y0 - 0.07], [s * 0.022, y0 - 0.045], [s * 0.032, y0 - 0.07]]); g.fill(); }
  g.strokeStyle = '#2a2018'; g.lineWidth = 0.008; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 0.04, y0 + 0.2); g.lineTo(s * 0.05, y0 + 0.3); g.stroke(); }
};

function dragonHead(g, A, hx, hy, r, { horns = 2 } = {}) {
  const col = A.color;
  const hd = () => smooth(g, [[hx - r, hy], [hx - r * 0.3, hy - r * 0.9], [hx + r * 0.8, hy - r * 0.6], [hx + r * 2.2, hy - r * 0.15], [hx + r * 2.3, hy + r * 0.3], [hx + r * 1.2, hy + r * 0.75], [hx - r * 0.5, hy + r * 0.8]]);
  for (let k = 0; k < horns; k++) { poly(g, [[hx - r * (0.3 + k * 0.3), hy - r * 0.7], [hx - r * (1.6 + k * 0.4), hy - r * (1.5 - k * 0.3)], [hx - r * (0.1 + k * 0.3), hy - r * 0.35]]); g.fillStyle = A.horn || '#e2d6bc'; g.fill(); g.strokeStyle = rgba('#3a3020', 0.8); g.lineWidth = 0.005; g.stroke(); }
  fillPath(g, hd, col, { y0: hy - r, y1: hy + r });
  g.save(); hd(); g.clip(); scales(g, A, [hx - r, hy - r, hx + r * 2.4, hy + r], col, 0.025); g.restore();
  g.strokeStyle = '#1a0a08'; g.lineWidth = 0.006; g.beginPath(); g.moveTo(hx + r * 2.2, hy + r * 0.32); g.lineTo(hx + r * 0.3, hy + r * 0.45); g.stroke();
  g.fillStyle = '#f1efe9'; for (let k = 0; k < 4; k++) { const x = hx + r * (0.6 + k * 0.4); poly(g, [[x, hy + r * 0.36], [x + r * 0.1, hy + r * 0.55], [x + r * 0.2, hy + r * 0.38]]); g.fill(); }
  E(g, hx + r * 2.1, hy - r * 0.05, r * 0.12, r * 0.08); g.fillStyle = '#1a0a08'; g.fill();
  eye(g, hx + r * 0.6, hy - r * 0.35, r * 0.2, A.eye || '#ffcf6a', { glow: true, slit: true });
}
function dragonWing(g, A, x, y, span, up) {
  const wing = A.wing || shade(A.color, -0.2);
  const tip = [x - span * 0.2, y - up];
  const pts = [[x, y], tip, [x - span * 0.55, y - up * 0.55], [x - span * 0.62, y - up * 0.1], [x - span * 0.42, y - up * 0.05], [x - span * 0.4, y + up * 0.12], [x - span * 0.2, y + up * 0.06], [x - span * 0.1, y + up * 0.2]];
  fillPath(g, () => smooth(g, pts), wing, { y0: y - up, y1: y + up * 0.2 });
  g.strokeStyle = rgba(deepen(wing, 0.7), 0.85); g.lineWidth = 0.012;
  for (const k of [2, 3, 5, 7]) { g.beginPath(); g.moveTo(tip[0], tip[1]); g.lineTo(pts[k][0], pts[k][1]); g.stroke(); }
  g.beginPath(); g.moveTo(x, y); g.lineTo(tip[0], tip[1]); g.stroke();
}
PAINTERS.dragon = (g, A) => {
  const col = A.color, belly = A.belly || mix(col, '#e0c080', 0.5);
  dragonWing(g, A, -0.05, -0.58, 0.55, 0.42);
  quadruped(g, A, {
    len: 0.36, top: -0.6, bot: -0.34, legH: 0.34, neck: [0.32, -0.72], headAt: [0.42, -0.86], headR: 0.07, thick: 0.07, scaly: true, fur: false, paw: claws,
    tail: (gg, x, y) => { const t = () => smooth(gg, [[x + 0.06, y - 0.07], [x - 0.15, y - 0.02], [x - 0.33, y + 0.18], [x - 0.36, y + 0.22], [x - 0.13, y + 0.1], [x + 0.06, y + 0.06]]); fillPath(gg, t, col, { y0: y - 0.1, y1: y + 0.24 }); poly(gg, [[x - 0.36, y + 0.2], [x - 0.42, y + 0.14], [x - 0.42, y + 0.28]]); gg.fillStyle = shade(col, -0.2); gg.fill(); },
    head: (gg, hx, hy, r) => dragonHead(gg, A, hx, hy, r),
  });
  g.save(); g.globalAlpha = 0.7; g.strokeStyle = belly; g.lineWidth = 0.02; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(-0.25 + k * 0.08, -0.33); g.lineTo(-0.23 + k * 0.08, -0.38); g.stroke(); } g.restore();
  dragonWing(g, A, 0.05, -0.56, 0.6, 0.46);
};
PAINTERS.wyvern = (g, A) => {
  const col = A.color;
  dragonWing(g, A, 0.0, -0.62, 0.6, 0.36);
  // cauda com ferrão
  const t = () => smooth(g, [[-0.15, -0.5], [-0.42, -0.42], [-0.6, -0.2], [-0.62, -0.14], [-0.4, -0.3], [-0.15, -0.38]]);
  fillPath(g, t, col, { y0: -0.55, y1: -0.1 });
  poly(g, [[-0.6, -0.16], [-0.68, -0.05], [-0.56, -0.12]]); g.fillStyle = '#e2d6bc'; g.fill();
  for (const x of [-0.04, 0.08]) leg(g, [[x, -0.36], [x - 0.06, -0.2], [x + 0.03, -0.01]], 0.07, 0.04, x < 0 ? shade(col, -0.3) : col);
  const body = () => smooth(g, [[-0.2, -0.46], [0.0, -0.6], [0.2, -0.58], [0.22, -0.42], [0.05, -0.32], [-0.15, -0.36]]);
  fillPath(g, body, col, { y0: -0.62, y1: -0.3 });
  g.save(); body(); g.clip(); scales(g, A, [-0.25, -0.65, 0.25, -0.3], col, 0.03); g.restore();
  const nk = () => smooth(g, [[0.12, -0.55], [0.24, -0.72], [0.32, -0.8], [0.36, -0.74], [0.24, -0.6], [0.2, -0.46]]);
  fillPath(g, nk, col, { y0: -0.85, y1: -0.45 });
  dragonHead(g, A, 0.36, -0.82, 0.06, { horns: 1 });
  dragonWing(g, A, 0.08, -0.58, 0.62, 0.4);
};
PAINTERS.hydra = (g, A) => {
  const col = A.color, n = A.heads || 5;
  const body = () => smooth(g, [[-0.42, -0.25], [-0.3, -0.5], [0.05, -0.56], [0.36, -0.46], [0.42, -0.24], [0.2, -0.12], [-0.25, -0.12]]);
  for (const x of [-0.3, 0.25]) leg(g, [[x, -0.2], [x + 0.02, -0.01]], 0.1, 0.08, shade(col, -0.3));
  // pescoços (atrás → frente)
  const heads = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const bx = -0.15 + t * 0.35, hx = -0.5 + t * 1.0, hy = -0.82 - Math.sin(t * Math.PI) * 0.12;
    heads.push([bx, hx, hy]);
  }
  for (const [bx, hx, hy] of heads) {
    g.strokeStyle = rgba(deepen(col, 0.8), 0.9); g.lineWidth = 0.075; g.beginPath(); g.moveTo(bx, -0.45); g.quadraticCurveTo((bx + hx) / 2, hy + 0.25, hx, hy); g.stroke();
    g.strokeStyle = col; g.lineWidth = 0.06; g.stroke();
  }
  fillPath(g, body, col, { y0: -0.6, y1: -0.1 });
  g.save(); body(); g.clip(); scales(g, A, [-0.45, -0.6, 0.45, -0.1], col, 0.04); g.restore();
  for (const x of [-0.2, 0.32]) leg(g, [[x, -0.18], [x + 0.02, -0.01]], 0.11, 0.09, col);
  heads.forEach(([, hx, hy], i) => dragonHead(g, A, hx - 0.03, hy, 0.05, { horns: i % 2 ? 1 : 0 }));
};

PAINTERS.eye = (g, A) => {
  const col = A.color, y = -0.5, R = 0.3;
  // pedúnculos com olhinhos
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI * 0.95 + k * (Math.PI * 0.9 / 9);
    const bx = Math.cos(a) * R * 0.75, by = y + Math.sin(a) * R * 0.75;
    const tx = Math.cos(a) * R * 1.55 + Math.sin(k * 2.1) * 0.04, ty = y + Math.sin(a) * R * 1.45 - 0.04;
    g.strokeStyle = rgba(deepen(col, 0.7), 0.9); g.lineWidth = 0.032; g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo((bx + tx) / 2 + 0.04 * Math.cos(k), (by + ty) / 2, tx, ty); g.stroke();
    g.strokeStyle = col; g.lineWidth = 0.022; g.stroke();
    E(g, tx, ty, 0.032, 0.032); g.fillStyle = '#f4efe6'; g.fill(); g.strokeStyle = rgba(deepen(col, 0.7), 0.9); g.lineWidth = 0.005; g.stroke();
    eye(g, tx, ty, 0.016, A.iris || '#39c050');
  }
  E(g, 0, y, R, R * 0.95); g.fillStyle = grad(g, col, y - R, y + R); g.fill(); g.strokeStyle = rgba(deepen(col, 0.8), 0.9); g.lineWidth = 0.008; g.stroke();
  g.save(); E(g, 0, y, R, R * 0.95); g.clip(); strokes(g, A, [-R, y - R, R, y + R], col, 120, 0.02, 0, 3, 0.18); g.restore();
  // olho central e boca dentuça
  E(g, 0, y - 0.06, 0.12, 0.1); g.fillStyle = '#f8f4ea'; g.fill(); g.strokeStyle = '#2a1a1a'; g.lineWidth = 0.006; g.stroke();
  eye(g, 0.01, y - 0.06, 0.06, A.iris || '#39c050');
  g.fillStyle = rgba(shade(col, -0.4), 0.9); g.beginPath(); g.moveTo(-0.2, y + 0.08); g.quadraticCurveTo(-0.15, y + 0.12, 0, y + 0.13); g.quadraticCurveTo(0.15, y + 0.12, 0.2, y + 0.08); g.quadraticCurveTo(0.1, y + 0.26, 0, y + 0.26); g.quadraticCurveTo(-0.1, y + 0.26, -0.2, y + 0.08); g.fill();
  g.fillStyle = '#f1efe9'; for (let k = 0; k < 7; k++) { const x = -0.16 + k * 0.053; poly(g, [[x - 0.018, y + 0.11], [x, y + 0.16], [x + 0.018, y + 0.11]]); g.fill(); }
  // sobrancelha zangada (paródia)
  g.strokeStyle = '#2a1414'; g.lineWidth = 0.02; g.beginPath(); g.moveTo(-0.13, y - 0.2); g.lineTo(0.12, y - 0.15); g.stroke();
};

PAINTERS.mimic = (g, A) => {
  const col = A.color, metal = A.metal || '#b08d3c';
  const x0 = -0.38, x1 = 0.38, yb = -0.02, yt = -0.42;
  // tampa aberta (atrás)
  const lid = [[x0 + 0.02, yt], [x1 - 0.02, yt], [x1 - 0.06, yt - 0.42], [x0 + 0.06, yt - 0.42]];
  fillPath(g, () => poly(g, lid), shade(col, -0.15), { y0: yt - 0.45, y1: yt });
  g.fillStyle = '#2a0e10'; poly(g, [[x0 + 0.06, yt - 0.02], [x1 - 0.06, yt - 0.02], [x1 - 0.1, yt - 0.36], [x0 + 0.1, yt - 0.36]]); g.fill();
  for (const s of [-1, 1]) eye(g, s * 0.12, yt - 0.22, 0.04, '#e0c040', { glow: true, slit: true });
  g.fillStyle = '#efe6d0'; for (let k = 0; k < 9; k++) { const x = x0 + 0.08 + k * 0.075; poly(g, [[x - 0.025, yt - 0.03], [x, yt + 0.06], [x + 0.025, yt - 0.03]]); g.fill(); }
  // caixa
  fillPath(g, () => poly(g, [[x0, yt], [x1, yt], [x1, yb], [x0, yb]]), col, { y0: yt, y1: yb });
  g.strokeStyle = rgba(deepen(col, 0.7), 0.6); g.lineWidth = 0.005; for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(x0, yt + k * 0.1); g.lineTo(x1, yt + k * 0.1); g.stroke(); }
  g.fillStyle = metal; for (const x of [x0 + 0.04, x1 - 0.08]) g.fillRect(x, yt, 0.04, yb - yt); g.fillRect(-0.04, yt, 0.08, 0.1);
  g.fillStyle = '#efe6d0'; for (let k = 0; k < 9; k++) { const x = x0 + 0.08 + k * 0.075; poly(g, [[x - 0.025, yt + 0.01], [x, yt - 0.08], [x + 0.025, yt + 0.01]]); g.fill(); }
  // língua
  g.strokeStyle = A.tongue || '#c0405a'; g.lineWidth = 0.05; g.beginPath(); g.moveTo(0.05, yt - 0.05); g.bezierCurveTo(0.3, yt - 0.05, 0.45, yt + 0.15, 0.5, yt + 0.32); g.stroke();
};

PAINTERS.cube = (g, A) => {
  const col = A.color, s = 0.48, dx = 0.18, dy = 0.12;
  const front = [[-s + -dx * 0.5, -0.02], [s - dx * 0.5, -0.02], [s - dx * 0.5, -0.02 - s * 1.7], [-s - dx * 0.5, -0.02 - s * 1.7]];
  const fy = -0.02 - s * 1.7;
  // conteúdo engolido (visto através da gosma)
  fillPath(g, () => poly(g, front), mix(col, '#0e2a24', 0.15), { y0: fy, y1: 0, k: 0.6 });
  g.save(); poly(g, front); g.clip();
  g.fillStyle = rgba('#e8e0c8', 0.55); E(g, -0.1, -0.35, 0.07, 0.06); g.fill(); g.fillStyle = rgba('#14161c', 0.45); E(g, -0.13, -0.36, 0.015, 0.015); g.fill(); E(g, -0.07, -0.36, 0.015, 0.015); g.fill();
  g.strokeStyle = rgba('#c9ced6', 0.5); g.lineWidth = 0.015; g.beginPath(); g.moveTo(0.1, -0.6); g.lineTo(0.25, -0.25); g.stroke();
  for (let k = 0; k < 14; k++) { const x = -0.5 + A.r() * 0.8, y = fy + A.r() * s * 1.6; const gr = g.createRadialGradient(x, y, 0, x, y, 0.04); gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; E(g, x, y, 0.04, 0.04); g.fill(); }
  g.restore();
  const top = [[-s - dx * 0.5, fy], [s - dx * 0.5, fy], [s + dx * 0.5, fy - dy], [-s + dx * 0.5, fy - dy]];
  fillPath(g, () => poly(g, top), mix(col, '#ffffff', 0.35), { y0: fy - dy, y1: fy, flat: true });
  const side = [[s - dx * 0.5, -0.02], [s + dx * 0.5, -0.02 - dy], [s + dx * 0.5, fy - dy], [s - dx * 0.5, fy]];
  fillPath(g, () => poly(g, side), shade(col, -0.25), { y0: fy, y1: 0, flat: true });
  g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 0.01; g.beginPath(); g.moveTo(-s - dx * 0.5 + 0.03, fy + 0.05); g.lineTo(-s - dx * 0.5 + 0.03, -0.3); g.stroke();
};

PAINTERS.elemental = (g, A) => {
  const el = A.element, col = A.color, r = A.r;
  if (el === 'fogo' || el === 'agua' || el === 'ar') {
    const hi = el === 'fogo' ? '#ffe680' : el === 'agua' ? '#d8f4ff' : '#ffffff', lo = el === 'fogo' ? '#b0200a' : el === 'agua' ? '#1a4a8a' : '#7a9ab8';
    // coluna/torso (larga em cima, fina embaixo no ar; base larga na água; chamas no fogo)
    const shape = el === 'ar'
      ? [[-0.06, 0], [0.06, 0], [0.12, -0.25], [0.24, -0.55], [0.36, -0.8], [0.3, -0.95], [-0.3, -0.95], [-0.36, -0.8], [-0.24, -0.55], [-0.12, -0.25]]
      : el === 'agua'
        ? [[-0.36, 0], [0.36, 0], [0.26, -0.25], [0.24, -0.6], [0.3, -0.8], [0.12, -0.96], [-0.12, -0.96], [-0.3, -0.8], [-0.24, -0.6], [-0.26, -0.25]]
        : [[-0.26, 0], [0.26, 0], [0.3, -0.3], [0.22, -0.55], [0.3, -0.72], [0.12, -0.8], [0.18, -0.98], [0.0, -0.86], [-0.14, -0.99], [-0.12, -0.8], [-0.3, -0.7], [-0.22, -0.5], [-0.3, -0.28]];
    const gr = g.createLinearGradient(0, -1, 0, 0);
    gr.addColorStop(0, hi); gr.addColorStop(0.45, col); gr.addColorStop(1, lo);
    smooth(g, shape); g.fillStyle = gr; g.fill();
    g.strokeStyle = rgba(lo, 0.9); g.lineWidth = 0.008; g.stroke();
    // braços
    for (const s of [-1, 1]) { g.strokeStyle = col; g.lineWidth = 0.08; g.beginPath(); g.moveTo(s * 0.18, -0.72); g.quadraticCurveTo(s * 0.42, -0.62, s * 0.4, -0.42); g.stroke(); g.strokeStyle = rgba(hi, 0.5); g.lineWidth = 0.03; g.stroke(); }
    g.save(); smooth(g, shape); g.clip();
    g.strokeStyle = rgba(hi, 0.5); g.lineWidth = 0.012;
    for (let k = 0; k < 14; k++) { const y = -0.05 - k * 0.065; g.beginPath(); g.moveTo(-0.4, y); g.bezierCurveTo(-0.15, y - 0.06 * (k % 2 ? 1 : -1), 0.15, y + 0.05, 0.4, y - 0.02); g.stroke(); }
    if (el === 'fogo') for (let k = 0; k < 18; k++) { const x = (r() - 0.5) * 0.5, y = -r() * 0.95; const gg = g.createRadialGradient(x, y, 0, x, y, 0.08); gg.addColorStop(0, 'rgba(255,250,200,0.7)'); gg.addColorStop(1, 'rgba(255,160,40,0)'); g.fillStyle = gg; E(g, x, y, 0.08, 0.12); g.fill(); }
    g.restore();
    for (const s of [-1, 1]) eye(g, s * 0.07, -0.82, 0.03, el === 'fogo' ? '#fff8c0' : '#ffffff', { glow: true });
    return;
  }
  // terra: pedras empilhadas com rachaduras luminosas
  const rock = (x, y, rx, ry, c) => { const pts = []; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; pts.push([x + Math.cos(a) * rx * (0.8 + r() * 0.3), y + Math.sin(a) * ry * (0.8 + r() * 0.3)]); } fillPath(g, () => poly(g, pts), c, { y0: y - ry, y1: y + ry }); };
  for (const s of [-1, 1]) { rock(s * 0.12, -0.14, 0.1, 0.14, shade(col, -0.1)); rock(s * 0.36, -0.5, 0.11, 0.18, col); rock(s * 0.4, -0.3, 0.09, 0.1, shade(col, -0.05)); }
  rock(0, -0.45, 0.26, 0.24, col);
  rock(0, -0.78, 0.15, 0.13, mix(col, '#ffffff', 0.1));
  g.strokeStyle = 'rgba(255,170,60,0.75)'; g.lineWidth = 0.008;
  for (let k = 0; k < 5; k++) { let x = (r() - 0.5) * 0.3, y = -0.6 + r() * 0.3; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 3; j++) { x += (r() - 0.5) * 0.1; y += 0.05; g.lineTo(x, y); } g.stroke(); }
  for (const s of [-1, 1]) eye(g, s * 0.05, -0.8, 0.022, '#ffb040', { glow: true });
};

PAINTERS.skeleton = (g, A) => {
  const bone = A.color || '#e8e0c8', dark = deepen(bone, 0.7);
  const B = (x0, y0, x1, y1, w) => { g.strokeStyle = dark; g.lineWidth = w + 0.01; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.strokeStyle = bone; g.lineWidth = w; g.stroke(); for (const [x, y] of [[x0, y0], [x1, y1]]) { E(g, x, y, w * 0.75, w * 0.75); g.fillStyle = bone; g.fill(); } };
  // escudo (braço esquerdo do esqueleto = direita da tela)
  if (A.shield) { E(g, 0.2, -0.5, 0.13, 0.16); g.fillStyle = grad(g, '#6e4a2a', -0.66, -0.34); g.fill(); g.strokeStyle = '#8a8f97'; g.lineWidth = 0.015; g.stroke(); E(g, 0.2, -0.5, 0.025, 0.025); g.fillStyle = '#8a8f97'; g.fill(); }
  // pernas
  for (const s of [-1, 1]) { B(s * 0.05, -0.47, s * 0.07, -0.25, 0.026); B(s * 0.07, -0.25, s * 0.07, -0.04, 0.022); B(s * 0.07, -0.03, s * 0.07 + 0.05, -0.015, 0.02); }
  // pélvis
  smooth(g, [[-0.09, -0.5], [0.09, -0.5], [0.07, -0.44], [0, -0.42], [-0.07, -0.44]]); g.fillStyle = bone; g.fill(); g.strokeStyle = dark; g.lineWidth = 0.006; g.stroke();
  // coluna e costelas
  B(0, -0.5, 0, -0.78, 0.018);
  for (let k = 0; k < 5; k++) { const y = -0.76 + k * 0.045, w = 0.1 - k * 0.008; g.strokeStyle = dark; g.lineWidth = 0.022; g.beginPath(); g.ellipse(0, y, w, 0.03, 0, Math.PI * 0.05, Math.PI * 0.95); g.stroke(); g.strokeStyle = bone; g.lineWidth = 0.014; g.stroke(); }
  // clavículas e braços
  B(-0.11, -0.78, 0.11, -0.78, 0.016);
  B(-0.11, -0.78, -0.15, -0.6, 0.02); B(-0.15, -0.6, -0.16, -0.46, 0.017);
  B(0.11, -0.78, 0.16, -0.62, 0.02); B(0.16, -0.62, 0.18, -0.5, 0.017);
  // espada na mão direita
  if (A.weapon) { g.strokeStyle = '#c9ced6'; g.lineWidth = 0.02; g.beginPath(); g.moveTo(-0.16, -0.46); g.lineTo(-0.3, -0.85); g.stroke(); g.strokeStyle = '#b08d3c'; g.lineWidth = 0.014; g.beginPath(); g.moveTo(-0.2, -0.48); g.lineTo(-0.12, -0.5); g.stroke(); }
  // crânio
  E(g, 0, -0.88, 0.075, 0.08); g.fillStyle = grad(g, bone, -0.96, -0.8); g.fill(); g.strokeStyle = dark; g.lineWidth = 0.006; g.stroke();
  smooth(g, [[-0.045, -0.84], [0.045, -0.84], [0.04, -0.8], [-0.04, -0.8]]); g.fillStyle = bone; g.fill(); g.stroke();
  for (const s of [-1, 1]) { E(g, s * 0.03, -0.885, 0.022, 0.02); g.fillStyle = '#14100c'; g.fill(); E(g, s * 0.03, -0.885, 0.006, 0.006); g.fillStyle = '#ff5030'; g.fill(); }
  poly(g, [[-0.008, -0.86], [0.008, -0.86], [0, -0.845]]); g.fillStyle = '#14100c'; g.fill();
  g.strokeStyle = '#14100c'; g.lineWidth = 0.003; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(k * 0.012, -0.83); g.lineTo(k * 0.012, -0.805); g.stroke(); }
};

PAINTERS.blob = (g, A) => { E(g, 0, -0.4, 0.35, 0.38); g.fillStyle = grad(g, A.color || '#7a7a7a', -0.8, 0); g.fill(); };
