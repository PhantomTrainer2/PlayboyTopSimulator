// V7 (C2b, item 46): acessórios novos do boneco — bolsa transversal, mochila-carteiro e pochete.
// Desenhados na frente do tronco (por cima da roupa, abaixo dos braços). Usam os mesmos pontos do tronco
// (torsoSurf) e a mesma pintura de tecido das roupas, sem shader novo.
import { shade, rgba, deepen, roundedPoly } from './util.js';
import { torsoSurf } from './body.js';
import { paintCloth, boxOf } from './clothes.js';

/** Bolsa / pochete na frente do tronco. Só desenha na fase 'front'. */
export function drawBag(S, phase) {
  const it = S.r.acc?.bag;
  if (phase !== 'front' || !it || it.id === 'none') return;
  const id = it.id, col = it.color || '#5a3a22';
  const fv = Math.cos(S.theta - S.J.yawAt[3]); // > 0: frente visível (mesma referência da mochila)
  if (fv < -0.2) return;
  const ctx = S.ctx;
  const side = fv >= 0 ? 1 : -1;
  if (id === 'fanny') {
    // pochete: caixinha no quadril, centro-frente, com zíper
    const p = torsoSurf(S, 7, 0.1 * side, side, 0.02);
    if (p.vis < 0.1) return;
    const w = 0.03 * Math.max(0.5, p.vis), h = 0.024;
    const pts = [{ x: p.x - w, y: p.y - h / 2 }, { x: p.x + w, y: p.y - h / 2 }, { x: p.x + w * 1.05, y: p.y + h / 2 }, { x: p.x - w * 1.05, y: p.y + h / 2 }];
    paintCloth(S, c => { c.beginPath(); roundedPoly(c, pts, true); }, col, 'nylon', boxOf(pts), { seed: 17 });
    ctx.strokeStyle = rgba('#ffffff', 0.28); ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(p.x - w * 0.8, p.y - h * 0.25); ctx.lineTo(p.x + w * 0.8, p.y - h * 0.25); ctx.stroke();
    ctx.fillStyle = '#c8c4bc'; ctx.beginPath(); ctx.arc(p.x, p.y - h * 0.25, Math.max(S.px, 0.0016), 0, Math.PI * 2); ctx.fill();
    return;
  }
  // alça diagonal: do ombro do lado oposto ao da bolsa até o quadril
  const a = torsoSurf(S, 1, -0.7 * side, side, 0.016), b = torsoSurf(S, 7, 0.45 * side, side, 0.018);
  const strap = id === 'messenger' ? shade(col, -0.1) : deepen(col, 0.3);
  ctx.strokeStyle = strap; ctx.lineWidth = id === 'messenger' ? 0.011 : 0.014; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo((a.x + b.x) / 2 + 0.01 * side, (a.y + b.y) / 2, b.x, b.y); ctx.stroke();
  // corpo da bolsa, pendurada no quadril do lado da alça
  const q = torsoSurf(S, 7, 0.6 * side, side, 0.02);
  if (q.vis < 0.1) return;
  const bw = (id === 'messenger' ? 0.04 : 0.034) * Math.max(0.5, q.vis), bh = id === 'messenger' ? 0.05 : 0.04;
  const top = q.y - bh * 0.25;
  const pts = [{ x: q.x - bw, y: top }, { x: q.x + bw, y: top }, { x: q.x + bw * 1.04, y: top + bh }, { x: q.x - bw * 1.04, y: top + bh }];
  paintCloth(S, c => { c.beginPath(); roundedPoly(c, pts, true); }, col, id === 'messenger' ? 'leather_hard' : 'canvas', boxOf(pts), { seed: 19 });
  // aba (tampa) da bolsa
  const flap = [{ x: q.x - bw * 1.02, y: top }, { x: q.x + bw * 1.02, y: top }, { x: q.x + bw * 0.9, y: top + bh * 0.45 }, { x: q.x - bw * 0.9, y: top + bh * 0.45 }];
  paintCloth(S, c => { c.beginPath(); roundedPoly(c, flap, true); }, shade(col, -0.12), 'leather_hard', boxOf(flap), { seed: 21, line: 1 });
  ctx.fillStyle = '#d9b04a'; ctx.beginPath(); ctx.arc(q.x, top + bh * 0.45, Math.max(S.px * 1.2, 0.0022), 0, Math.PI * 2); ctx.fill();
}
