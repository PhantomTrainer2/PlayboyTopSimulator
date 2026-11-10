// V7 (W1d) — peças de funcionário pintadas no boneco: gorro de cozinheiro (toque) e gorro de padeiro (chapéus, em
// gear.js/drawHat) e lenço no pescoço (gear.js/drawNeckAcc). Avental e colete de açougueiro são peças de tronco do
// catálogo (AR, catalog.js) e usam o desenho de tronco que já existe (clothes.js). Este módulo não importa gear.js
// (evita ciclo): quem chama passa os auxiliares que precisa.
import { rgba } from './util.js';

/** Chapéus deste módulo (gear.js desvia para cá). */
export const SERVICE_HATS = new Set(['chef_hat', 'baker_hat']);

/**
 * Desenha o chapéu de serviço no lado da frente. `h` = { crown, band, dome, boxOf, paintCloth } de gear.js.
 *  - chef_hat (toque): copa alta e franzida, com faixa baixa; a copa é uma sequência de anéis que cresce e se fecha.
 *  - baker_hat (gorro de padeiro): calota alta e macia, sem aba, com dobra na base.
 */
export function drawServiceHat(S, HC, id, col, h) {
  const { crown, band, dome, boxOf, paintCloth } = h;
  if (id === 'chef_hat') {
    crown([
      { y: 0.16, hw: 1.0, zf: 1.0, zb: 1.0 }, { y: 0.45, hw: 1.08, zf: 1.08, zb: 1.08 },
      { y: 0.8, hw: 1.2, zf: 1.2, zb: 1.2 }, { y: 1.05, hw: 1.24, zf: 1.24, zb: 1.24 },
      { y: 1.22, hw: 1.12, zf: 1.12, zb: 1.12 },
    ], col);
    band(0.1, 0.2, 0.2, '#e6e4de');
    return;
  }
  if (id === 'baker_hat') {
    const d = dome(S, HC, 0.2, 0.34);
    const o = HC.outline(0.2, 1, 0.3);
    paintCloth(S, d, col, 'cotton', boxOf([...o.L, ...o.R]), { seed: 7 });
    band(0.12, 0.2, 0.36, '#d9d6cc');
  }
}

/**
 * Lenço no pescoço: dois triângulos caindo sobre o peito (um nó no pescoço, pontas para baixo).
 * `torsoSurf` = o mesmo auxiliar de body.js que a gravata usa; `col` = cor do lenço.
 */
export function drawNeckerchief(S, col, torsoSurf) {
  const a = torsoSurf(S, 1, -0.5, 1, 0.012), b = torsoSurf(S, 1, 0.5, 1, 0.012), t = torsoSurf(S, 4, 0, 1, 0.02);
  if (Math.max(a.vis || 0, b.vis || 0, t.vis || 0) < 0.15) return;
  const ctx = S.ctx;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(t.x, t.y); ctx.closePath();
  ctx.fillStyle = col; ctx.fill();
  ctx.strokeStyle = rgba('#000', 0.25); ctx.lineWidth = S.px; ctx.stroke();
}
