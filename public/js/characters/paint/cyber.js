// V7 (U-gente, 2): peças cyberpunk do boneco — perna cibernética (acc.cyberleg), olho-câmera, olhos de LED e
// androide (acc.implant), orelha-antena (acc.ears), circuitos no pescoço, nas têmporas e na pele (marks) e tatuagem neon (marks).
// Arquivo próprio: gear.js (drawImplants) e painter.js (drawLeg) só chamam daqui. Puro Canvas2D (vale no worker).
// Brilho = cor saturada + shadowBlur, com núcleo quase branco por cima (o bloom do cyberpunk, limiar 0.85, pega o núcleo).
// V7 (U-gente, bloco 1): peças maiores para aparecer na escala do token da mesa, não só em close.
import { tubePath, cylShade, outline, rgba, shade } from './util.js';
import { tubeFrom, legSamples, torsoSurf } from './body.js';

const glowOn = (S, ctx, col, k = 1) => { ctx.shadowColor = col; ctx.shadowBlur = Math.max(2, S.pxInv * 0.006 * k); };
const glowOff = ctx => { ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)'; };
const implantColor = S => { const c = S.r.acc?.implant?.color; return c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#3fe0ff'; };
/** Núcleo do brilho: a cor misturada 60% com branco (passa do limiar do bloom). */
const lite = c => {
  const n = parseInt(String(c).slice(1, 7), 16) || 0, m = v => Math.round(v + (255 - v) * 0.6);
  return `rgb(${m(n >> 16 & 255)},${m(n >> 8 & 255)},${m(n & 255)})`;
};
/** Traço de circuito: linha brilhante com um nó (ponto) no fim. */
function circuit(S, ctx, P, col, w, node) {
  const q = P.map(p => S.pr(p));
  if (q.length < 2) return;
  glowOn(S, ctx, col, 1.1); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(q[0].x, q[0].y); for (const p of q.slice(1)) ctx.lineTo(p.x, p.y); ctx.stroke();
  const e = q[q.length - 1]; ctx.fillStyle = lite(col); ctx.beginPath(); ctx.arc(e.x, e.y, node, 0, Math.PI * 2); ctx.fill();
  glowOff(ctx);
}

/** Perna cibernética: lado(s) do personagem (Lg.side > 0 = esquerda, como o braço). */
export function cyberLegSide(S, Lg) {
  const id = S.r.acc?.cyberleg?.id;
  if (!id || id === 'none') return false;
  return id === 'both' || (id === 'left' && Lg.side > 0) || (id === 'right' && Lg.side < 0);
}

/** Canela e joelho de metal (do joelho para baixo), com placas, fiação e uma linha de energia. Chamado depois da roupa da perna. */
export function drawCyberLeg(S, Lg) {
  if (!cyberLegSide(S, Lg)) return;
  const ctx = S.ctx, col = S.r.acc.cyberleg.color || '#8a8f97', glow = implantColor(S);
  const fk = S.D.thigh / (S.D.thigh + S.D.shin);
  const pts = tubeFrom(S, legSamples(S, Lg), fk * 0.9, 1, 0.002);
  if (pts.length < 2) return;
  ctx.save();
  tubePath(ctx, pts); ctx.fillStyle = col; ctx.fill();
  ctx.clip();
  const a0 = pts[0], a1 = pts[pts.length - 1];
  cylShade(ctx, S, a0, a1, (a0.l + a0.r) / 2, { gloss: 1.1, k: 1.25 });
  // placas: faixas escuras transversais
  ctx.strokeStyle = rgba('#000000', 0.45); ctx.lineWidth = S.px * 1.2;
  for (let i = 1; i < pts.length - 1; i += 2) { const p = pts[i]; ctx.beginPath(); ctx.moveTo(p.x - p.l, p.y); ctx.lineTo(p.x + p.r, p.y + 0.004); ctx.stroke(); }
  // fiação: linha de energia na frente da canela
  glowOn(S, ctx, glow); ctx.strokeStyle = glow; ctx.lineWidth = Math.max(S.px * 1.1, 0.002);
  ctx.beginPath(); ctx.moveTo(a0.x + (a0.r - a0.l) * 0.25, a0.y); ctx.lineTo(a1.x, a1.y); ctx.stroke(); glowOff(ctx);
  ctx.restore();
  tubePath(ctx, pts); outline(ctx, S, col, 1);
  // junta do joelho (disco com luz no centro)
  const k = pts[0];
  ctx.fillStyle = shade(col, -0.3); ctx.beginPath(); ctx.arc(k.x, k.y, S.D.kneeW * 0.4, 0, Math.PI * 2); ctx.fill();
  glowOn(S, ctx, glow); ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(k.x, k.y, S.D.kneeW * 0.13, 0, Math.PI * 2); ctx.fill(); glowOff(ctx);
}

/** Cabeça: olho-câmera, olhos de LED, juntas de androide, orelha-antena, circuitos (pescoço, têmporas, pele) — fase 'face' de drawImplants. */
export function drawCyberFace(S, HC) {
  const ctx = S.ctx, imp = S.r.acc?.implant?.id || 'none', glow = implantColor(S), H = HC.H, W = HC.W;
  const lw = k => Math.max(S.px * k, H * 0.014);
  const ex = 0.4 + (S.r.face.eyeSpacing - 0.5) * 0.12;
  if (imp === 'cam_eye' && HC.cos > 0) {
    // olho-câmera: anel de metal grande, lente escura e uma luz vermelha de gravação
    const p = HC.surf(-ex, 0.0, 0.05);
    if (p.vis > 0.1) {
      const fx = Math.max(0.45, Math.abs(HC.fx(-ex, 0)));
      ctx.fillStyle = '#50565f'; ctx.beginPath(); ctx.ellipse(p.x, p.y, W * 0.24 * fx, H * 0.15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0c0d10'; ctx.beginPath(); ctx.ellipse(p.x, p.y, W * 0.17 * fx, H * 0.1, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c4cad3'; ctx.lineWidth = H * 0.025; ctx.beginPath(); ctx.arc(p.x, p.y, H * 0.085, 0, Math.PI * 2); ctx.stroke();
      glowOn(S, ctx, '#ff3b30', 2.2); ctx.fillStyle = '#ff5a4e'; ctx.beginPath(); ctx.arc(p.x + H * 0.07, p.y - H * 0.07, H * 0.03, 0, Math.PI * 2); ctx.fill(); glowOff(ctx);
      ctx.fillStyle = '#fff1ee'; ctx.beginPath(); ctx.arc(p.x + H * 0.07, p.y - H * 0.07, H * 0.012, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (imp === 'led_eyes' && HC.cos > 0) {
    // olhos de LED: íris luminosa nos dois olhos (cor do implante, núcleo claro)
    for (const s of [-1, 1]) {
      const p = HC.surf(s * ex, 0, 0.05);
      if (p.vis < 0.1) continue;
      glowOn(S, ctx, glow, 2.4); ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, H * 0.065, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = lite(glow); ctx.beginPath(); ctx.arc(p.x, p.y, H * 0.03, 0, Math.PI * 2); ctx.fill(); glowOff(ctx);
    }
  }
  if (imp === 'android' && HC.cos > -0.4) {
    // androide: junta da mandíbula (grossa, escura, com fio de luz), juntas nas têmporas
    const seam = [[-0.95, -0.3], [-0.6, -0.44], [-0.2, -0.5], [0.2, -0.5], [0.6, -0.44], [0.95, -0.3]].map(([x, y]) => HC.surf(x, y, 0.03));
    if (seam.some(q => q.vis > 0.1)) {
      ctx.strokeStyle = 'rgba(18,20,26,0.95)'; ctx.lineWidth = lw(2.4); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(seam[0].x, seam[0].y); for (const q of seam.slice(1)) ctx.lineTo(q.x, q.y); ctx.stroke();
      glowOn(S, ctx, glow, 1); ctx.strokeStyle = glow; ctx.lineWidth = lw(1.1);
      ctx.beginPath(); ctx.moveTo(seam[1].x, seam[1].y); ctx.lineTo(seam[4].x, seam[4].y); ctx.stroke(); glowOff(ctx);
    }
    for (const s of [-1, 1]) {
      const a = HC.surf(s * 0.92, 0.22, 0.03), b = HC.surf(s * 0.96, -0.12, 0.03);
      if (a.vis < 0.1 || b.vis < 0.1) continue;
      ctx.strokeStyle = 'rgba(18,20,26,0.95)'; ctx.lineWidth = lw(2); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      glowOn(S, ctx, glow, 0.9); ctx.strokeStyle = glow; ctx.lineWidth = lw(0.9); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); glowOff(ctx);
    }
  }
  if (S.r.acc?.ears?.id === 'antenna') {
    // orelha-antena: haste mais grossa de cada lado, com bola luminosa na ponta
    for (const s of [-1, 1]) {
      const base = HC.surf(s * 0.96, 0.02, 0), mid = HC.surf(s * 1.02, 0.3, 0), tip = HC.surf(s * 1.08, 0.62, 0);
      if (base.vis < 0.1) continue;
      ctx.strokeStyle = '#8a8f97'; ctx.lineWidth = lw(2.2); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.quadraticCurveTo(mid.x, mid.y, tip.x, tip.y); ctx.stroke();
      glowOn(S, ctx, glow, 1.6); ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(tip.x, tip.y, H * 0.04, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = lite(glow); ctx.beginPath(); ctx.arc(tip.x, tip.y, H * 0.016, 0, Math.PI * 2); ctx.fill(); glowOff(ctx);
    }
  }
  if (S.r.marks?.includes('circuit_neck') && Math.abs(HC.sin) > -0.6) {
    // circuitos brilhantes no pescoço (traços que descem pela nuca)
    for (const [x0, x1, y0] of [[-0.3, -0.12, -0.62], [0.12, 0.32, -0.7], [-0.05, -0.05, -0.56], [0.22, 0.22, -0.82]]) {
      circuit(S, ctx, [HC.P3(x0, y0, -0.12), HC.P3(x0 + (x1 - x0) * 0.5, y0 - 0.06, -0.12), HC.P3(x1, y0 - 0.12, -0.12)], glow, lw(1.5), H * 0.024);
    }
  }
  if (HC.cos > -0.2) {
    if (S.r.marks?.includes('circuit_temple')) {
      // circuitos nas têmporas: ramos finos que sobem do lado da cabeça
      for (const s of [-1, 1]) {
        const P = [[0.92, 0.32], [0.8, 0.2], [0.82, 0.02], [0.7, -0.08]].map(([x, y]) => HC.surf(s * x, y, 0.03));
        if (P.every(p => p.vis < 0.1)) continue;
        circuit(S, ctx, P, glow, lw(1.2), H * 0.018);
        const B = [HC.surf(s * 0.8, 0.2, 0.03), HC.surf(s * 0.6, 0.26, 0.03)];
        if (B.every(p => p.vis > 0.1)) circuit(S, ctx, B, glow, lw(1), H * 0.014);
      }
    }
    if (S.r.marks?.includes('circuit_skin') && HC.cos > 0) {
      // circuitos na pele do rosto (bochechas): traços finos com nós
      for (const P of [[[-0.55, -0.1], [-0.42, -0.2], [-0.42, -0.32]], [[0.5, -0.05], [0.36, -0.15], [0.38, -0.3]]]) {
        const Q = P.map(([x, y]) => HC.surf(x, y, 0.03));
        if (Q.every(p => p.vis < 0.1)) continue;
        circuit(S, ctx, Q, glow, lw(1), H * 0.016);
      }
    }
  }
}

/** Tronco: tatuagem neon no peito (mark 'tat_neon'): dois arcos magenta-ciano com núcleo claro na frente do peito. */
export function drawCyberTorso(S) {
  if (!S.r.marks?.includes('tat_neon')) return;
  const ctx = S.ctx, n = S.J.levels?.length || 0;
  if (n < 5) return;
  const front = torsoSurf(S, 3, 0, 1, 0.004);
  if (front.vis < 0.1) return;
  const col = '#ff2bd6';
  ctx.lineCap = 'round';
  for (const u of [-0.35, 0.35]) {
    ctx.beginPath();
    for (let i = 0; i <= 2; i++) { // níveis inteiros do tronco (torsoSurf não aceita fração)
      const p = torsoSurf(S, 2 + i, u * (1 - 0.4 * Math.sin(i / 2 * Math.PI)), 1, 0.004);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    glowOn(S, ctx, col, 1.6); ctx.strokeStyle = col; ctx.lineWidth = Math.max(S.px * 2.2, 0.0045); ctx.stroke();
    glowOff(ctx); ctx.strokeStyle = lite(col); ctx.lineWidth = Math.max(S.px * 0.7, 0.0014); ctx.stroke();
  }
}
