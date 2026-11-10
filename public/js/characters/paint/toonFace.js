// V7 (46): rosto estilo Anime/Toon — o padrão dos personagens. Mesma cabeça 3D (head.js: makeHead/surf/fx) e as
// mesmas opções da receita (formato do olho, cor, sobrancelha, nariz, boca, barba, maquiagem, expressões), mas
// desenhado como um personagem de anime/cartoon "bonito": olhos grandes com íris alta em degradê, pupila, dois
// brilhos e linha de cílios grossa; sobrancelha fina e afilada; nariz mínimo (cunha de sombra + brilho na ponta);
// boca pequena; blush; sombra da pele em 2 tons (borda dura) — referência de estilo e proporção: guias de rosto de
// anime (olhos na metade da cabeça, nariz na metade de baixo, boca a 1/3 abaixo do nariz) e o "toon shading" do
// Zelda BotW/Genshin. Nada copiado de arte de terceiros: tudo é desenhado aqui com Canvas2D.
import { clamp, lerp, mix, shade, rgba, deepen, sat, smoothPath, roundedPoly, TOON } from './util.js';
import { headPath, featureFrame, marksUnder, marksOver, exprExtras, beardRegion } from './head.js';

// [altura aberta, canto externo para cima, pálpebra de baixo, pico da pálpebra (x), prega]  (× meia-largura do olho)
// V7 (C3a4): cada família é uma forma própria — altura, canto externo, pálpebra, pico, prega, tamanho da
// íris (ir), tamanho total (fam), cobertura da pálpebra de cima sobre a íris (cov: 0 = aberto, 1 = fechado
// pela metade) e cílio longo na ponta (flick).
const EYES = {
  almond:     { s: [0.66, 0.2, 0.36, -0.15, 1], fam: 1.0,  ir: 1.0,  cov: 0,    flick: 0 },
  round:      { s: [0.92, 0.0, 0.52, 0, 1],     fam: 1.16, ir: 1.18, cov: 0,    flick: 0 },
  hooded:     { s: [0.52, 0.04, 0.34, 0.1, 0],  fam: 0.98, ir: 0.95, cov: 0.42, flick: 0 },
  monolid:    { s: [0.46, 0.16, 0.3, 0.1, -1],  fam: 0.98, ir: 0.96, cov: 0.12, flick: 0 },
  upturned:   { s: [0.6, 0.55, 0.32, 0.05, 1],  fam: 1.0,  ir: 0.98, cov: 0,    flick: 1 },
  downturned: { s: [0.66, -0.45, 0.4, -0.25, 1], fam: 1.0, ir: 1.0,  cov: 0.08, flick: 0 },
  narrow:     { s: [0.4, 0.1, 0.28, 0, 1],      fam: 0.82, ir: 0.68, cov: 0,    flick: 0 },
  big:        { s: [1.06, 0.06, 0.52, -0.1, 1], fam: 1.3,  ir: 1.28, cov: 0,    flick: 0 },
  deep:       { s: [0.54, 0.06, 0.34, -0.1, 0], fam: 0.92, ir: 0.9,  cov: 0.2,  flick: 0 },
  tired:      { s: [0.5, -0.12, 0.38, -0.2, 1], fam: 0.96, ir: 0.9,  cov: 0.38, flick: 0 },
};
export const toonEyeX = f => 0.42 + (f.eyeSpacing - 0.5) * 0.12;
const EYE_Y = -0.035;

/** Pele: sombra em 2 tons (lado oposto à luz e embaixo da mandíbula), brilho macio, blush. Dentro do recorte da cabeça. */
export function shadeToonHead(S, HC) {
  const { ctx } = S;
  const o = HC.outline(0);
  const xl = Math.min(...o.L.map(p => p.x)), xr = Math.max(...o.R.map(p => p.x));
  const top = o.L[0].y - HC.H * 0.1, bot = o.L[o.L.length - 1].y + HC.H * 0.05;
  const W = HC.W, H = HC.H;
  // V7 (46/C3a2): sombra suave do lado oposto à luz (gradiente curto e borda macia; antes o crescente de
  // borda dura deixava uma emenda vertical na testa e na bochecha)
  const sideSh = Math.sign(HC.ax?.x || 1) > 0 ? 1 : -1;
  const xa = sideSh > 0 ? xl : xr, xb = sideSh > 0 ? xr : xl;
  const gs = ctx.createLinearGradient(xa, 0, xb, 0);
  gs.addColorStop(0, rgba(TOON.skinShade, 0)); gs.addColorStop(0.5, rgba(TOON.skinShade, 0));
  gs.addColorStop(0.78, rgba(TOON.skinShade, 0.22)); gs.addColorStop(1, rgba(TOON.skinShade, 0.5));
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.beginPath();
  headSub(ctx, o, 0, 0);
  ctx.fillStyle = gs;
  ctx.fill();
  ctx.restore();
  // luz macia no alto (testa/maçã do lado iluminado)
  const g = ctx.createRadialGradient(lerp(xl, xr, 0.35), lerp(top, bot, 0.38), 0, lerp(xl, xr, 0.35), lerp(top, bot, 0.38), (xr - xl) * 0.6);
  g.addColorStop(0, rgba(S.L.light, 0.16)); g.addColorStop(1, rgba(S.L.light, 0));
  ctx.fillStyle = g; ctx.fillRect(xl - 0.01, top, xr - xl + 0.02, bot - top);
  if (HC.cos < -0.25) return;
  // blush (bochechas)
  const f = HC.f, E = S.expr;
  const bl = (S.D.fem > 0.6 ? 0.2 : S.D.fem > 0.3 ? 0.13 : 0.07) + (f.makeup.blush || 0) * 0.3 + (E.blush || 0) * 0.45;
  for (const s of [-1, 1]) {
    const p = HC.surf(s * 0.52, -0.17, 0.02);
    if (p.vis < 0.15) continue;
    const fx = clamp(Math.abs(HC.fx(s * 0.52, -0.17)), 0.3, 1);
    const R = W * 0.16;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(HC.rollAng || 0); ctx.scale(fx, 0.55);
    const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    gg.addColorStop(0, rgba('#ff7a7a', bl * p.vis)); gg.addColorStop(1, rgba('#ff7a7a', 0));
    ctx.fillStyle = gg; ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();
  }
}
/** Subcaminho do contorno da cabeça (sem beginPath), deslocado. */
function headSub(c, o, dx, dy) {
  const { L, R } = o;
  const sh = p => ({ x: p.x + dx, y: p.y + dy });
  const L2 = L.map(sh), R2 = R.map(sh);
  c.moveTo(L2[0].x, L2[0].y);
  smoothPath(c, L2, false, 0.5, false);
  const lb = L2[L2.length - 1], rb = R2[R2.length - 1];
  c.quadraticCurveTo((lb.x + rb.x) / 2, Math.max(lb.y, rb.y) + Math.abs(rb.x - lb.x) * 0.22, rb.x, rb.y);
  smoothPath(c, R2.slice().reverse(), false, 0.5, false);
  const lt = L2[0], rt = R2[0];
  c.bezierCurveTo(rt.x, rt.y - Math.abs(rt.x - lt.x) * 0.3, lt.x, lt.y - Math.abs(rt.x - lt.x) * 0.3, lt.x, lt.y);
  c.closePath();
}

/** Rosto toon completo (chamado por head.drawHead no lugar do rosto pintado). */
export function drawToonFace(S, HC, f, E) {
  const { ctx } = S;
  const sideFirst = HC.sin > 0 ? -1 : 1;
  ctx.save();
  headPath(HC, 0.01)(ctx); ctx.clip();
  marksUnder(S, HC);
  if (!S.noHumanNose) toonNose(S, HC, f);
  if (!S.noHumanMouth) toonMouth(S, HC, f, E);
  toonAge(S, HC, E);
  for (const s of [sideFirst, -sideFirst]) toonEye(S, HC, s, f, E);
  ctx.restore();
  if (!S.noHumanNose) toonNoseProfile(S, HC, f);
  toonFacialHair(S, HC);
  marksOver(S, HC);
  exprExtras(S, HC, E);
}

// ---------------------------------------------------------------- olhos e sobrancelhas
function toonEye(S, HC, side, f, E) {
  const { ctx } = S;
  const ex = toonEyeX(f);
  const p = HC.surf(side * ex, EYE_Y, 0.02);
  if (p.vis < 0.06) return;
  const fxs = HC.fx(side * ex, EYE_Y) * side;
  const afx = Math.abs(fxs);
  if (afx < 0.12) return;
  const fem = S.D.fem;
  const EF = EYES[f.eyes] || EYES.almond;
  const shp = EF.s;
  // V7 (C3a4): tamanho por família (grande de anime, redondo, estreito/pequeno de ponto) e tamanho da íris
  const famW = EF.fam;
  const ew = HC.W / 2 * 0.25 * (0.86 + 0.28 * f.eyeSize) * famW * (1 + 0.06 * fem) * (S.D.age > 0.7 ? 0.95 : 1);
  const patched = (S.r.acc.mask.id === 'eyepatch_r' && side < 0) || (S.r.acc.mask.id === 'eyepatch_l' && side > 0);
  const outSign = Math.sign(fxs) || 1;
  featureFrame(S, HC, p, afx, outSign);
  // lado da tela para onde aponta o -x local (os brilhos ficam sempre no alto-esquerda da tela)
  const sL = Math.sign(HC.ax.x * outSign) || 1;
  const sexH = 0.84 + 0.22 * fem;
  let open = clamp(E.lid, 0, 1.35) * (E.blink ? 1 - E.blink : 1);
  // V7 (C3a3): olhos arregalados de verdade (medo/surpresa) — antes lid 1.3 quase não se via
  if (E.lid > 1.2 && !E.blink) open *= 1 + (E.lid - 1.2) * 2;
  if (E.browAsym && side > 0) open *= 0.9;
  const h = ew * shp[0] * sexH * open;
  const tilt = ew * shp[1] * 0.6;
  const low = ew * shp[2] * (0.9 + 0.1 * fem) * (1 - (E.low || 0) * 0.55);
  const pk = ew * shp[3];
  const inner = { x: -ew, y: ew * 0.06 }, outer = { x: ew, y: -tilt };
  const lashC = mix('#1b0f16', deepen(S.r.hair.color, 0.6), 0.25);
  const liner = f.makeup.eyeliner || 0;
  const lw = Math.max(S.px * 1.3, ew * (0.17 + 0.09 * fem + 0.08 * liner) * (shp[4] <= 0 ? 1.2 : 1));
  if (!patched) {
    if (open < 0.12) {
      // fechado: arco de cílios (dormindo/piscando para baixo; sorriso de olhos fechados para cima)
      const happy = (E.smile || 0) > 0.5 && !E.blink && E.closed !== 'sleep';
      ctx.strokeStyle = lashC; ctx.lineCap = 'round'; ctx.lineWidth = lw * 0.9;
      ctx.beginPath(); ctx.moveTo(inner.x, inner.y); ctx.quadraticCurveTo(pk * 0.5, happy ? -ew * 0.45 : ew * 0.3, outer.x, outer.y + ew * 0.05); ctx.stroke();
      if (fem > 0.5) { ctx.lineWidth = lw * 0.5; ctx.beginPath(); ctx.moveTo(outer.x, outer.y + ew * 0.05); ctx.lineTo(outer.x + ew * 0.22, outer.y + (happy ? ew * 0.05 : ew * 0.18)); ctx.stroke(); }
    } else {
      const topCurve = c => c.bezierCurveTo(-ew * 0.62, -h * 1.12, pk + ew * 0.45, -h * 1.1 - tilt * 0.4, outer.x, outer.y);
      const eyePath = c => {
        c.beginPath(); c.moveTo(inner.x, inner.y); topCurve(c);
        c.bezierCurveTo(ew * 0.55, low * 0.95, -ew * 0.45, low * 1.08, inner.x, inner.y);
        c.closePath();
      };
      // esclera
      eyePath(ctx);
      ctx.fillStyle = E.dead ? '#d6d0ca' : '#fbf8f5'; ctx.fill();
      ctx.save(); ctx.clip();
      // íris alta (o topo some sob a pálpebra), degradê escuro em cima → claro embaixo, aro escuro
      const gaze = S.gaze || { x: 0, y: 0 };
      const cross = E.cross ? (side > 0 ? 0.35 : -0.35) : 0;
      const rx = ew * (0.5 + 0.06 * fem) * EF.ir * (E.dead ? 0.92 : 1);
      const ry = rx * 1.14;
      const ix = (gaze.x + cross) * ew * 0.32 * outSign + ew * 0.02;
      const iy = (-h * 0.92 + low) * 0.5 + ry * 0.1 + gaze.y * ew * 0.15;
      const col = E.dead ? sat(f.eyeColor, -0.6) : f.eyeColor;
      const gi = ctx.createLinearGradient(0, iy - ry, 0, iy + ry);
      gi.addColorStop(0, deepen(col, 0.8)); gi.addColorStop(0.42, shade(col, -0.12)); gi.addColorStop(0.75, col); gi.addColorStop(1, shade(sat(col, 0.15), 0.42));
      ctx.fillStyle = gi;
      ctx.beginPath(); ctx.ellipse(ix, iy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba(deepen(col, 0.9, '#120814'), 0.85); ctx.lineWidth = Math.max(S.px * 0.8, rx * 0.12);
      ctx.beginPath(); ctx.ellipse(ix, iy, rx * 0.95, ry * 0.95, 0, 0, Math.PI * 2); ctx.stroke();
      // pupila
      const pu = (E.pupil || 1) * (E.dead ? 1.2 : 1);
      ctx.fillStyle = mix(deepen(col, 0.95, '#0a0508'), '#0a0608', 0.6);
      ctx.beginPath(); ctx.ellipse(ix, iy + ry * 0.06, rx * 0.4 * pu, ry * 0.46 * pu, 0, 0, Math.PI * 2); ctx.fill();
      // sombra da pálpebra de cima sobre o olho
      const gl = ctx.createLinearGradient(0, -h * 1.15, 0, -h * 0.05 + low * 0.2);
      gl.addColorStop(0, rgba('#3a1830', 0.55)); gl.addColorStop(0.55, rgba('#3a1830', 0.18)); gl.addColorStop(1, rgba('#3a1830', 0));
      ctx.fillStyle = gl; ctx.fillRect(-ew * 1.2, -h * 1.3, ew * 2.4, h * 1.3 + low);
      // brilhos (grande no alto, pequeno embaixo, do mesmo lado da tela nos dois olhos)
      if (!E.dead) {
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        ctx.beginPath(); ctx.ellipse(ix - sL * rx * 0.34, iy - ry * 0.36, Math.max(S.px * 0.8, rx * 0.3), Math.max(S.px * 0.7, ry * 0.24), -0.45 * sL, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath(); ctx.arc(ix + sL * rx * 0.36, iy + ry * 0.36, Math.max(S.px * 0.5, rx * 0.12), 0, Math.PI * 2); ctx.fill();
      }
      // V7 (C3a4): pálpebra caída cobre a parte de cima da íris (encapuzado, cansado, fundo); linha da dobra
      if (EF.cov > 0) {
        const cutY = -h * 1.1 + (h * 1.1 + low) * EF.cov;
        const cg = ctx.createLinearGradient(0, cutY - ew * 0.2, 0, cutY + ew * 0.1);
        cg.addColorStop(0, rgba(deepen(S.skin, 0.9), 0.5)); cg.addColorStop(1, rgba(S.skin, 1));
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.moveTo(-ew * 1.4, -h * 1.8); ctx.lineTo(ew * 1.4, -h * 1.8); ctx.lineTo(ew * 1.4, cutY + tilt * 0.5);
        ctx.quadraticCurveTo(0, cutY + ew * 0.12, -ew * 1.4, cutY - ew * 0.02); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba(lashC, 0.7); ctx.lineWidth = Math.max(S.px * 1.1, lw * 0.5); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-ew * 0.9, cutY - ew * 0.02); ctx.quadraticCurveTo(0, cutY + ew * 0.12, ew * 1.1, cutY + tilt * 0.5); ctx.stroke();
      }
      ctx.restore();
      // linha dos cílios: fina no canto de dentro, grossa no terço de fora (+ "asinha" no feminino/delineado)
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = lashC;
      ctx.lineWidth = lw * 0.55;
      ctx.beginPath(); ctx.moveTo(inner.x, inner.y); topCurve(ctx); ctx.stroke();
      ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(-ew * 0.3, -h * 1.06); ctx.bezierCurveTo(pk * 0.5 + ew * 0.1, -h * 1.1, pk + ew * 0.55, -h * 1.02 - tilt * 0.4, outer.x, outer.y); ctx.stroke();
      if (fem > 0.5 || liner > 0.3 || EF.flick) {
        // V7 (C3a4): cílio longo na ponta (puxado/grande) além do "asinha" do feminino
        const fl = ew * (0.22 + 0.18 * liner + (EF.flick ? 0.34 : 0));
        ctx.fillStyle = lashC;
        ctx.beginPath(); ctx.moveTo(outer.x - ew * 0.25, outer.y - lw * 0.55); ctx.quadraticCurveTo(outer.x + fl * 0.4, outer.y - lw * 0.6, outer.x + fl, outer.y - fl * 0.55); ctx.quadraticCurveTo(outer.x + fl * 0.3, outer.y + lw * 0.3, outer.x - ew * 0.1, outer.y + lw * 0.45); ctx.closePath(); ctx.fill();
        if (S.detail > 0) { ctx.lineWidth = lw * 0.35; for (const t of [0.35, 0.62]) { const x = lerp(-ew * 0.2, outer.x, t), y = lerp(-h * 1.06, outer.y, t * t) - lw * 0.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + ew * 0.08, y - ew * 0.1, x + ew * 0.18, y - ew * 0.16); ctx.stroke(); } }
      }
      // cílios de baixo (só a metade de fora, finos)
      ctx.strokeStyle = rgba(lashC, 0.55); ctx.lineWidth = Math.max(S.px * 0.7, lw * 0.28);
      ctx.beginPath(); ctx.moveTo(ew * 0.05, low * 1.0); ctx.quadraticCurveTo(ew * 0.6, low * 0.92, outer.x * 0.98, outer.y + ew * 0.05); ctx.stroke();
      // prega da pálpebra
      if (shp[4] > 0 && S.detail > 0) {
        ctx.strokeStyle = rgba(deepen(S.skin, 0.55), 0.45); ctx.lineWidth = Math.max(S.px * 0.7, lw * 0.3);
        ctx.beginPath(); ctx.moveTo(-ew * 0.45, -h * 1.12 - ew * 0.24); ctx.quadraticCurveTo(pk + ew * 0.2, -h * 1.3 - ew * 0.3, outer.x * 0.85, outer.y - ew * 0.3); ctx.stroke();
      }
      if (f.makeup.shadow) {
        ctx.save(); ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = rgba(f.makeup.shadow, 0.55);
        ctx.beginPath(); ctx.moveTo(inner.x, inner.y - h * 0.5); ctx.bezierCurveTo(-ew * 0.5, -h - ew * 0.55, ew * 0.6, -h - ew * 0.55, outer.x + ew * 0.1, outer.y - ew * 0.1); ctx.bezierCurveTo(ew * 0.5, -h * 1.12, -ew * 0.5, -h * 1.12, inner.x, inner.y - h * 0.5); ctx.fill();
        ctx.restore();
      }
    }
    // olheiras (idade/cansaço)
    const bags = (S.r.marks.includes('bags') ? 1 : 0) + Math.max(0, S.D.age - 0.6) * 1.6 + (f.eyes === 'tired' ? 0.6 : 0);
    if (bags > 0.15 && S.detail > 0) {
      ctx.strokeStyle = rgba(deepen(S.skin, 0.5), 0.35 * Math.min(1, bags)); ctx.lineWidth = Math.max(S.px * 0.7, lw * 0.28);
      ctx.beginPath(); ctx.moveTo(-ew * 0.6, low + ew * 0.32); ctx.quadraticCurveTo(0, low + ew * 0.55, ew * 0.6, low + ew * 0.22); ctx.stroke();
    }
  }
  // sobrancelha (no mesmo referencial do olho; não acompanha o piscar)
  toonBrow(S, side, f, E, ew, shp, sexH, lw);
  ctx.restore();
}

function toonBrow(S, side, f, E, ew, shp, sexH, lw) {
  const { ctx } = S;
  if (f.brows === 'none') return;
  const style = f.brows;
  const fem = S.D.fem;
  // V7 (C3a4): formas bem distintas — grossa e reta, fina e arqueada, anguladas (cauda caindo), falhada, cerrada
  const thick = (style === 'thick' || style === 'bushy' ? 1.9 : style === 'thin' ? 0.42 : style === 'straight' ? 1.25 : 1) * (0.75 + 0.5 * f.browThick) * (1.22 - 0.4 * fem);
  const arch = (style === 'arched' ? 0.46 : style === 'straight' ? 0 : style === 'angled' ? 0.22 : 0.12) * ew;
  const asym = (E.browAsym || 0) * (side > 0 ? 1 : -0.2);
  const lift = -((E.brows || 0) * 0.32 + asym * 0.25) * ew;
  const innerL = -(E.inner || 0) * 0.34 * ew;
  const base = -(ew * shp[0] * sexH + ew * 0.62) + lift;
  const xs = [-ew * 1.02, -ew * 0.35, ew * 0.4, ew * 1.12];
  const ys = [base + ew * 0.08 + innerL, base - arch * 0.85 + innerL * 0.55, base - arch + innerL * 0.15, base + ew * 0.16 + (style === 'angled' ? ew * 0.3 : 0)];
  const hw = [0.1, 0.12, 0.085, 0.03].map(v => v * ew * thick);
  const up = xs.map((x, i) => ({ x, y: ys[i] - hw[i] }));
  const dn = xs.map((x, i) => ({ x, y: ys[i] + hw[i] * 0.8 }));
  ctx.fillStyle = S.browColor;
  ctx.beginPath();
  smoothPath(ctx, up, false, 0.5, true);
  smoothPath(ctx, dn.slice().reverse(), false, 0.5, false);
  ctx.closePath();
  ctx.fill();
  if (style === 'scarred' && side < 0) { ctx.strokeStyle = S.skin; ctx.lineWidth = ew * 0.12; ctx.beginPath(); ctx.moveTo(xs[1] + ew * 0.25, ys[1] - ew * 0.25); ctx.lineTo(xs[1] + ew * 0.32, ys[1] + ew * 0.25); ctx.stroke(); }
  void lw;
}

// ---------------------------------------------------------------- nariz e boca
function noseLen(f) { return 0.16 * (0.85 + 0.3 * f.noseSize) * (f.nose === 'snub' ? 0.72 : f.nose === 'button' ? 0.82 : f.nose === 'aquiline' ? 1.12 : f.nose === 'broad' ? 0.85 : 1); }
function toonNose(S, HC, f) {
  const { ctx } = S;
  if (HC.cos < 0.05) return;
  const len = noseLen(f);
  const nw = (0.85 + 0.35 * f.noseWidth) * (f.nose === 'wide' || f.nose === 'broad' ? 1.3 : f.nose === 'pointed' ? 0.8 : 1);
  const crook = f.nose === 'crooked' ? 0.05 : 0;
  const zf = HC.at(-0.12)[2];
  const sR = Math.sign(HC.ax.x) || 1; // lado da tela oposto à luz, em x local
  const ty = -0.165 + (f.nose === 'button' ? 0.02 : 0);
  const T = HC.P(crook, ty, zf + len);
  const B1 = HC.surf(sR * 0.1 * nw + crook, ty - 0.03, 0.02), B2 = HC.surf(sR * 0.035 + crook * 0.5, -0.04, 0.03);
  const vis = clamp(HC.cos, 0, 1);
  // cunha de sombra do lado oposto à luz (o "nariz de anime")
  ctx.save(); ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = rgba(TOON.skinShade, 0.95 * vis);
  ctx.beginPath(); ctx.moveTo(B2.x, B2.y); ctx.quadraticCurveTo(lerp(B2.x, T.x, 0.6) + (B1.x - T.x) * 0.15, lerp(B2.y, T.y, 0.6), T.x, T.y); ctx.quadraticCurveTo(lerp(T.x, B1.x, 0.5), lerp(T.y, B1.y, 0.5) + HC.H * 0.012, B1.x, B1.y); ctx.quadraticCurveTo(lerp(B1.x, B2.x, 0.5) + sR * HC.W * 0.02, lerp(B1.y, B2.y, 0.5), B2.x, B2.y); ctx.fill();
  ctx.restore();
  // linha de baixo da ponta (narinas sugeridas) e brilho na ponta
  const n0 = HC.surf(-sR * 0.05 * nw + crook, ty - 0.03, 0.03), n1 = HC.surf(sR * 0.08 * nw + crook, ty - 0.035, 0.03);
  ctx.strokeStyle = rgba(deepen(S.skin, 0.7), 0.45 * vis); ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.008); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(n0.x, n0.y); ctx.quadraticCurveTo(T.x, T.y + HC.H * 0.022, n1.x, n1.y); ctx.stroke();
  ctx.fillStyle = rgba('#ffffff', 0.35 * vis);
  ctx.beginPath(); ctx.ellipse(T.x - sR * HC.W * 0.03, T.y - HC.H * 0.008, HC.W * 0.03, HC.H * 0.012, 0, 0, Math.PI * 2); ctx.fill();
}
function toonNoseProfile(S, HC, f) {
  const prof = Math.abs(HC.sin);
  if (!(prof > 0.72 && HC.cos > -0.2)) return;
  const { ctx } = S;
  const len = noseLen(f) * 1.05;
  const zf = HC.at(-0.12)[2];
  const ty = -0.165 + (f.nose === 'button' ? 0.025 : 0);
  const B = HC.P(0, 0.0, zf * 0.93), M = HC.P(0, -0.09, zf + len * (f.nose === 'aquiline' ? 0.75 : 0.5)), T = HC.P(0, ty, zf + len), base = HC.P(0, ty - 0.04, zf * 0.94);
  ctx.beginPath(); ctx.moveTo(B.x, B.y); ctx.quadraticCurveTo(M.x, M.y, T.x, T.y); ctx.quadraticCurveTo(lerp(T.x, base.x, 0.4), base.y, base.x, base.y); ctx.closePath();
  ctx.fillStyle = S.skin; ctx.fill();
  ctx.strokeStyle = rgba(deepen(S.skin, 0.85, '#1a0e22'), 0.6); ctx.lineWidth = Math.max(S.px * 0.9, HC.H * 0.008);
  ctx.beginPath(); ctx.moveTo(lerp(B.x, M.x, 0.5), lerp(B.y, M.y, 0.5)); ctx.quadraticCurveTo(M.x, M.y, T.x, T.y); ctx.quadraticCurveTo(lerp(T.x, base.x, 0.4), base.y, base.x, base.y); ctx.stroke();
}

function toonMouth(S, HC, f, E) {
  const { ctx } = S;
  if (HC.cos < -0.05) return;
  const fem = S.D.fem;
  const my = -0.3;
  const mw = 0.25 * (0.84 + 0.32 * f.mouthWidth) * (E.wide || 1) * ({ wide: 1.2, small: 0.82, thin: 1, heart: 0.9, full: 1.06 }[f.mouth] || 1);
  const smile = E.smile || 0, open = E.open || 0, asym = E.asym || 0;
  const z = 0.045;
  const cy = s => my + smile * 0.04 + (s > 0 ? asym * 0.03 : -asym * 0.006);
  const L = HC.surf(-mw * (1 + Math.max(0, smile) * 0.08), cy(-1), z * 0.5), R = HC.surf(mw * (1 + Math.max(0, smile) * 0.08), cy(1), z * 0.5);
  const vis = clamp(HC.cos + 0.15, 0, 1);
  const lineC = mix(deepen(S.skin, 0.85, '#2a0c14'), '#5a1820', 0.45);
  const lipC = f.makeup.lipstick || f.lipColor || '';
  if (open > 0.08) {
    const gap = open * 0.085 + Math.max(0, smile) * 0.02;
    const Ct = HC.surf(0, my + 0.006 - smile * 0.004, z + 0.02), Cb = HC.surf(0, my - gap - Math.max(0, smile) * 0.02, z + 0.02);
    const build = c => { c.beginPath(); c.moveTo(L.x, L.y); c.quadraticCurveTo(Ct.x, Ct.y, R.x, R.y); c.quadraticCurveTo(Cb.x + (R.x - L.x) * 0.05, Cb.y + (Cb.y - Ct.y) * 0.35, L.x, L.y); c.closePath(); };
    build(ctx); ctx.fillStyle = '#6a1e26'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#d9666e'; ctx.beginPath(); ctx.ellipse(Cb.x, Cb.y, Math.abs(R.x - L.x) * 0.32, Math.abs(Cb.y - Ct.y) * 0.45 + HC.H * 0.01, 0, 0, Math.PI * 2); ctx.fill();
    if (E.teeth) { ctx.fillStyle = '#fbf6f0'; ctx.beginPath(); ctx.moveTo(L.x, L.y - HC.H * 0.02); ctx.lineTo(R.x, R.y - HC.H * 0.02); ctx.lineTo(R.x, R.y + HC.H * 0.004); ctx.quadraticCurveTo(Ct.x, Ct.y + Math.abs(Cb.y - Ct.y) * 0.32, L.x, L.y + HC.H * 0.004); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    build(ctx); ctx.strokeStyle = rgba(lineC, 0.85 * vis); ctx.lineWidth = Math.max(S.px * 0.9, HC.H * 0.009); ctx.lineJoin = 'round'; ctx.stroke();
  } else {
    const C = HC.surf(0, my - smile * 0.012, z + 0.02);
    const mL = HC.surf(-mw * 0.5, my + smile * 0.012, z + 0.015), mR = HC.surf(mw * 0.5, my + smile * 0.012 + asym * 0.012, z + 0.015);
    // lábios (batom ou leve tom no feminino)
    // V7 (C3a4): lábios cheios e de coração também pintados (sem batom: tom rosado mais forte)
    if (lipC || fem > 0.6 || f.mouth === 'full' || f.mouth === 'heart') {
      const lc = lipC || mix(S.skin, '#d0606a', f.mouth === 'full' || f.mouth === 'heart' ? 0.6 : 0.45);
      const fullK = f.mouth === 'full' ? 0.02 : f.mouth === 'heart' ? 0.006 : 0;
      const Lb = HC.surf(0, my - 0.05 - fullK, z + 0.02), Lt = HC.surf(0, my + 0.03 + (f.mouth === 'heart' ? 0.012 : 0), z + 0.02);
      const pkL = HC.surf(-mw * 0.32, my + 0.034, z + 0.02), pkR = HC.surf(mw * 0.32, my + 0.034, z + 0.02);
      ctx.fillStyle = rgba(lc, lipC ? 0.92 : 0.5);
      ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo(mL.x, mL.y, C.x, C.y); ctx.quadraticCurveTo(mR.x, mR.y, R.x, R.y); ctx.quadraticCurveTo(Lb.x + (R.x - L.x) * 0.35, Lb.y, Lb.x, Lb.y); ctx.quadraticCurveTo(Lb.x - (R.x - L.x) * 0.35, Lb.y, L.x, L.y); ctx.fill();
      ctx.fillStyle = rgba(shade(lc, -0.2), lipC ? 0.9 : 0.4);
      ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo(lerp(L.x, pkL.x, 0.6), pkL.y, pkL.x, pkL.y); ctx.quadraticCurveTo(lerp(pkL.x, Lt.x, 0.5), Lt.y, Lt.x, Lt.y + HC.H * 0.006); ctx.quadraticCurveTo(lerp(Lt.x, pkR.x, 0.5), Lt.y, pkR.x, pkR.y); ctx.quadraticCurveTo(lerp(pkR.x, R.x, 0.4), pkR.y, R.x, R.y); ctx.quadraticCurveTo(mR.x, mR.y, C.x, C.y); ctx.quadraticCurveTo(mL.x, mL.y, L.x, L.y); ctx.fill();
      ctx.fillStyle = rgba('#ffffff', 0.3 * vis); ctx.beginPath(); ctx.ellipse(lerp(C.x, Lb.x, 0.5) - HC.W * 0.03, lerp(C.y, Lb.y, 0.5), HC.W * 0.04, HC.H * 0.008, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      // lábio de baixo sugerido (sombra curta)
      const a = HC.surf(-mw * 0.32, my - 0.045, z), b = HC.surf(mw * 0.32, my - 0.045, z), c = HC.surf(0, my - 0.055, z + 0.01);
      ctx.save(); ctx.globalCompositeOperation = 'multiply';
      ctx.strokeStyle = rgba(TOON.skinShade, 0.9 * vis); ctx.lineWidth = Math.max(S.px * 0.9, HC.H * 0.012); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(c.x, c.y, b.x, b.y); ctx.stroke();
      ctx.restore();
    }
    // linha da boca (mais forte no meio)
    const g = ctx.createLinearGradient(L.x, L.y, R.x, R.y);
    g.addColorStop(0, rgba(lineC, 0.35 * vis)); g.addColorStop(0.3, rgba(lineC, 0.9 * vis)); g.addColorStop(0.7, rgba(lineC, 0.9 * vis)); g.addColorStop(1, rgba(lineC, 0.35 * vis));
    ctx.strokeStyle = vis > 0.3 ? g : rgba(lineC, 0.8 * vis); ctx.lineWidth = Math.max(S.px * 1.0, HC.H * 0.0105); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo(mL.x, mL.y, C.x, C.y); ctx.quadraticCurveTo(mR.x, mR.y, R.x, R.y); ctx.stroke();
  }
}

/** Linhas de expressão/idade bem leves (o toon envelhece pelo cabelo, olheiras e poucas linhas). */
function toonAge(S, HC, E) {
  const { ctx } = S;
  if (S.detail < 1 || HC.cos < 0.1) return;
  const M = S.r.marks;
  const a = clamp((S.D.age - 0.45) * 1.8 + (M.includes('wrinkles') ? 0.55 : 0), 0, 1);
  const lc = rgba(deepen(S.skin, 0.55), 0.35);
  if (M.includes('cleft')) { const p = HC.surf(0, -0.43, 0.04), q = HC.surf(0, -0.47, 0.03); if (p.vis > 0.2) { ctx.strokeStyle = lc; ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.007); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); } }
  if (M.includes('dimples') && (E.smile || 0) > 0.2) for (const s of [-1, 1]) { const p = HC.surf(s * 0.34, -0.31, 0.04); if (p.vis < 0.2) continue; ctx.strokeStyle = lc; ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.007); ctx.beginPath(); ctx.arc(p.x, p.y, HC.H * 0.018, s > 0 ? -0.6 : 2.2, s > 0 ? 0.9 : 3.7); ctx.stroke(); }
  ctx.lineCap = 'round';
  const nl = Math.max(a * 0.85, (E.sneer || 0) * 0.5);
  if (nl > 0.1) {
    ctx.strokeStyle = rgba(deepen(S.skin, 0.55), 0.38 * nl); ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.008);
    for (const s of [-1, 1]) { const a1 = HC.surf(s * 0.2, -0.18), a2 = HC.surf(s * 0.33, -0.25), a3 = HC.surf(s * 0.38, -0.32); if (a2.vis < 0.15) continue; ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.quadraticCurveTo(a2.x, a2.y, a3.x, a3.y); ctx.stroke(); }
  }
  if (a > 0.45) {
    ctx.strokeStyle = lc; ctx.lineWidth = Math.max(S.px * 0.7, HC.H * 0.006);
    const l = HC.surf(-0.32, 0.27), m = HC.surf(0, 0.285), r = HC.surf(0.32, 0.27);
    ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.quadraticCurveTo(m.x, m.y, r.x, r.y); ctx.stroke();
  }
  if ((E.inner || 0) < -0.5) {
    ctx.strokeStyle = rgba(deepen(S.skin, 0.6), 0.45); ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.007);
    for (const s of [-1, 1]) { const p = HC.surf(s * 0.07, 0.11); ctx.beginPath(); ctx.moveTo(p.x, p.y - HC.H * 0.015); ctx.lineTo(p.x + s * HC.H * 0.004, p.y + HC.H * 0.012); ctx.stroke(); }
  }
}

// ---------------------------------------------------------------- barba/bigode (formas chapadas com sombra em 2 tons)
function toonFacialHair(S, HC) {
  const { ctx } = S;
  const kind = S.r.hair.facial;
  if (!kind || kind === 'none' || HC.cos < -0.4) return;
  const col = S.facialColor;
  const H = HC.H;
  const lineC = rgba(deepen(col, 0.85, '#1a0e22'), 0.6);
  const fillShape = (pts, alpha = 1) => {
    ctx.beginPath(); roundedPoly(ctx, pts, true);
    ctx.fillStyle = rgba(col, alpha); ctx.fill();
    ctx.save(); ctx.clip();
    const b = pts.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), x1: Math.max(a.x1, p.x), y0: Math.min(a.y0, p.y), y1: Math.max(a.y1, p.y) }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });
    ctx.globalCompositeOperation = 'multiply';
    const g = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1);
    g.addColorStop(0, rgba(TOON.shade, 0)); g.addColorStop(0.55, rgba(TOON.shade, 0)); g.addColorStop(0.58, rgba(TOON.shade, 0.55)); g.addColorStop(1, rgba(TOON.shade, 0.55));
    ctx.fillStyle = g; ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    ctx.restore();
    if (alpha > 0.8) { ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.strokeStyle = lineC; ctx.lineWidth = Math.max(S.px * 0.8, H * 0.007); ctx.stroke(); }
  };
  const mustache = (thick = 1) => {
    const pts = [HC.surf(-0.36, -0.29, 0.05), HC.surf(-0.18, -0.245, 0.07), HC.surf(0, -0.24, 0.08), HC.surf(0.18, -0.245, 0.07), HC.surf(0.36, -0.29, 0.05),
      HC.surf(0.32, -0.272 + 0.014 * thick, 0.05), HC.surf(0, -0.225 + 0.008 * thick, 0.09), HC.surf(-0.32, -0.272 + 0.014 * thick, 0.05)];
    if (pts.every(p => p.vis < 0)) return;
    fillShape(pts);
  };
  const chin = (w = 0.26, low = -0.52) => fillShape([HC.surf(-w, -0.37, 0.03), HC.surf(-w * 0.75, -0.46, 0.03), HC.surf(0, low, 0.03), HC.surf(w * 0.75, -0.46, 0.03), HC.surf(w, -0.37, 0.03), HC.surf(0, -0.355, 0.05)]);
  ctx.save();
  if (kind === 'stubble' || kind === 'stubble_light') {
    // barba por fazer: tom chapado translúcido (estilo anime) na mandíbula, queixo e buço
    headPath(HC, 0.02)(ctx); ctx.clip();
    const tone = mix(mix(col, '#5a6478', 0.35), S.skin, 0.3);
    const reg = [[-0.97, -0.1], [-0.82, -0.27], [-0.5, -0.36], [-0.28, -0.355], [0, -0.365], [0.28, -0.355], [0.5, -0.36], [0.82, -0.27], [0.97, -0.1]].map(([x, y]) => HC.surf(x, y, 0.02));
    const bottom = HC.outline(0.01, -0.12, -1);
    ctx.beginPath(); smoothPath(ctx, reg, false, 0.5, true);
    for (const p of bottom.R) ctx.lineTo(p.x, p.y);
    for (const p of bottom.L.slice().reverse()) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    const sa = kind === 'stubble_light' ? 0.15 : 0.26;
    ctx.fillStyle = rgba(tone, sa); ctx.fill();
    const mu = [HC.surf(-0.34, -0.28, 0.05), HC.surf(0, -0.225, 0.08), HC.surf(0.34, -0.28, 0.05), HC.surf(0, -0.27, 0.08)];
    ctx.beginPath(); roundedPoly(ctx, mu, true); ctx.fillStyle = rgba(tone, sa * 0.92); ctx.fill();
    ctx.restore();
    return;
  }
  if (kind === 'mustache') { mustache(1.3); ctx.restore(); return; }
  if (kind === 'handlebar') {
    mustache(1.2);
    for (const s of [-1, 1]) { const a = HC.surf(s * 0.36, -0.29, 0.05), b = HC.surf(s * 0.5, -0.24, 0.04), c = HC.surf(s * 0.46, -0.2, 0.04); if (b.vis < 0.05) continue; ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(S.px * 1.2, H * 0.016); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y + H * 0.02, c.x, c.y); ctx.stroke(); }
    ctx.restore(); return;
  }
  if (kind === 'soulpatch') { fillShape([HC.surf(-0.07, -0.36, 0.05), HC.surf(0.07, -0.36, 0.05), HC.surf(0, -0.43, 0.04)]); ctx.restore(); return; }
  if (kind === 'circle') {
    mustache(1); chin(0.27, -0.5);
    for (const s of [-1, 1]) fillShape([HC.surf(s * 0.3, -0.27, 0.05), HC.surf(s * 0.37, -0.29, 0.05), HC.surf(s * 0.3, -0.39, 0.04), HC.surf(s * 0.23, -0.38, 0.04)]);
    ctx.restore(); return;
  }
  if (kind === 'goatee') { mustache(1); chin(0.28, -0.55); ctx.restore(); return; }
  if (kind === 'vandyke') { mustache(1); chin(0.2, -0.6); ctx.restore(); return; }
  // barbas (curta, cheia, longa, costeletas, contorno): região + volume embaixo do queixo
  const trim = kind === 'beard_trim';
  const pts = beardRegion(S, HC, trim ? 'short' : kind);
  const vol = kind === 'full' ? 0.06 : kind === 'long' ? 0.07 : trim ? 0.008 : 0.025;
  const bottom = HC.outline(vol, -0.15, -1);
  const R = bottom.R.slice().reverse(), L = bottom.L;
  const lowY = Math.max(...R.map(p => p.y), ...L.map(p => p.y));
  const extra = kind === 'long' ? H * 0.42 : kind === 'full' ? H * 0.1 : trim ? 0 : H * 0.02;
  const swing = (S.hairSwing || 0) * H * 0.1;
  const rb = R[R.length - 1], lb = L[L.length - 1];
  const region = c => {
    c.beginPath();
    smoothPath(c, pts, false, 0.4, true);
    for (const p of R) c.lineTo(p.x, p.y);
    if (kind !== 'muttonchops' && kind !== 'chinstrap') {
      // pontas em mechas (não uma borda lisa)
      const mx = (rb.x + lb.x) / 2 + swing, w = (rb.x - lb.x);
      c.bezierCurveTo(rb.x, lowY + extra * 0.6, mx + w * 0.22, lowY + extra * 0.95, mx + w * 0.1, lowY + extra * 0.9);
      c.lineTo(mx, lowY + extra);
      c.lineTo(mx - w * 0.1, lowY + extra * 0.9);
      c.bezierCurveTo(mx - w * 0.22, lowY + extra * 0.95, lb.x, lowY + extra * 0.6, lb.x, lb.y);
    }
    for (const p of L.slice().reverse()) c.lineTo(p.x, p.y);
    c.closePath();
  };
  if (kind !== 'long' && kind !== 'full') { headPath(HC, 0.03)(ctx); ctx.clip(); }
  region(ctx);
  ctx.fillStyle = trim ? rgba(col, 0.82) : col; ctx.fill();
  ctx.save(); region(ctx); ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  const b0 = { x0: Math.min(lb.x, rb.x) - 0.02, x1: Math.max(lb.x, rb.x) + 0.02 };
  const g = ctx.createLinearGradient(b0.x0, 0, b0.x1, 0);
  g.addColorStop(0, rgba(TOON.shade, 0)); g.addColorStop(0.6, rgba(TOON.shade, 0)); g.addColorStop(0.63, rgba(TOON.shade, 0.55)); g.addColorStop(1, rgba(TOON.shade, 0.55));
  ctx.fillStyle = g; ctx.fillRect(b0.x0, pts[0].y - H * 0.2, b0.x1 - b0.x0, lowY + extra - pts[0].y + H * 0.4);
  ctx.globalCompositeOperation = 'source-over';
  // poucas mechas limpas
  if (S.detail > 0) {
    const rnd = S.randFixed(88);
    ctx.strokeStyle = rgba(deepen(col, 0.6), 0.5); ctx.lineWidth = Math.max(S.px * 0.8, H * 0.006); ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) { const x = lerp(b0.x0 + 0.01, b0.x1 - 0.01, (i + 0.5) / 6 + (rnd() - 0.5) * 0.05), y = lerp(pts[0].y, lowY + extra, 0.55 + rnd() * 0.2); ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + (rnd() - 0.5) * H * 0.02, y + H * 0.05, x + (rnd() - 0.5) * H * 0.02, y + H * 0.08); ctx.stroke(); }
  }
  ctx.restore();
  region(ctx); ctx.strokeStyle = lineC; ctx.lineWidth = Math.max(S.px * 0.8, H * 0.007); ctx.stroke();
  if (kind !== 'muttonchops' && kind !== 'chinstrap') mustache(1);
  // boca aparecendo
  if (kind !== 'muttonchops' && kind !== 'chinstrap' && HC.cos > 0.2) {
    const L2 = HC.surf(-0.22, -0.31, 0.06), R2 = HC.surf(0.22, -0.31, 0.06), Bm = HC.surf(0, -0.345, 0.07);
    ctx.fillStyle = mix(S.r.face.lipColor || mix(shade(S.skin, -0.12), '#a8484a', 0.35), S.skin, 0.25);
    ctx.beginPath(); ctx.moveTo(L2.x, L2.y); ctx.quadraticCurveTo(Bm.x, Bm.y + 0.004, R2.x, R2.y); ctx.quadraticCurveTo(Bm.x, Bm.y - 0.006, L2.x, L2.y); ctx.fill();
    ctx.strokeStyle = 'rgba(42,12,14,0.8)'; ctx.lineWidth = Math.max(S.px, H * 0.009); ctx.beginPath(); ctx.moveTo(L2.x, L2.y); ctx.quadraticCurveTo(Bm.x, Bm.y - 0.006, R2.x, R2.y); ctx.stroke();
  }
  ctx.restore();
}
