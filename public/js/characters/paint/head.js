// Cabeça e rosto: silhueta por seções (crânio + mandíbula), traços do rosto posicionados em 3D sobre a
// superfície (vistas de frente, 3/4, perfil e costas saem do mesmo modelo), expressões, barba, marcas.
import { app, add3, sectionEdges } from '../rig.js';
import { clamp, lerp, mix, shade, rgba, deepen, sat, smoothPath, roundedPoly, cylShade, rimLight, outline, norm, lum, innerShadow } from './util.js';
import { shadeToonHead, drawToonFace } from './toonFace.js'; // V7 (46): rosto Anime/Toon
import { headLevelsV3, shadeHeadV3, drawFaceV3 } from './headV3.js'; // V8 fv 3: cabeça nova (só face.fv === 3)

// V7 Z (fv 2): ajuste por formato do rosto (mandíbula, queixo, maçãs e altura). Só a receita nova usa.
const FV2_SHAPE = {
  oval: {}, round: { cheek: 1.018, y: 0.991 }, square: { jaw: 1.042, chin: 1.03 }, heart: { jaw: 0.94, chin: 0.94, cheek: 1.015 },
  long: { y: 1.03 }, diamond: { cheek: 1.036, jaw: 0.934, chin: 0.958 }, triangle: { jaw: 1.066, cheek: 0.976 },
  pear: { jaw: 1.06, cheek: 0.97, chin: 1.015 }, vshape: { jaw: 0.916, chin: 0.898, cheek: 1.006 },
};
// níveis da cabeça: [y (×H a partir do centro), meia-largura (×W/2), frente (×D/2), costas (×D/2)]
// crânio arredondado (mais largo acima das orelhas), maçãs do rosto, ângulo da mandíbula e queixo
function headLevels(D, f) {
  const fs = D.fs;
  const v2 = f.fv === 2, K = v2 ? (FV2_SHAPE[f.shape] || {}) : {};
  const jaw = fs.jaw * (v2 ? 0.6 + 0.62 * f.jaw : 0.84 + 0.32 * f.jaw) * (K.jaw || 1) * (1 + D.fa * 0.14) * (1 + D.fem * -0.04);
  const chin = fs.chin * (v2 ? 0.6 + 0.8 * f.chin : 0.8 + 0.4 * f.chin) * (K.chin || 1) * (1 + D.fa * 0.25);
  const cheek = fs.cheek * (v2 ? 0.9 + 0.2 * f.cheekbones : 0.97 + 0.06 * f.cheekbones) * (K.cheek || 1) * (1 + D.fa * 0.05);
  // perfil: testa inclinada, arcada da sobrancelha, órbita recuada, maxila/lábios à frente, queixo, sob o queixo
  const lv = [
    [0.5, 0.18, 0.18, 0.3], [0.46, 0.56, 0.48, 0.72], [0.36, 0.84, 0.72, 0.95], [0.22, 0.96, 0.86, 1.02], [0.12, 0.99, 0.95, 1.0],
    [0.02, 1.0, 0.9, 0.97], [-0.08, 0.98 * cheek, 0.94, 0.88], [-0.18, lerp(0.95 * cheek, jaw, 0.35), 0.95, 0.7], [-0.29, lerp(0.92 * cheek, jaw, 0.85), 0.97, 0.42],
    [-0.37, jaw * 0.95, 0.93, 0.24], [-0.45, lerp(jaw, chin, 0.62), 0.9, 0.1], [-0.5, chin * 0.85, 0.68, 0.06],
  ];
  // V8 G2 (fv 2): mandíbula sem "aba" de sino — o degrau de maxila para queixo vira uma curva contínua (durão, rude e bruto saíam iguais)
  if (v2) {
    lv[7][1] = lerp(0.95 * cheek, jaw, 0.5);
    lv[8][1] = lerp(0.92 * cheek, jaw, 0.6) * 0.98 + (jaw - chin) * 0.04;
    lv[9][1] = lerp(jaw, chin, 0.2) * 0.97;
  }
  // V8 G8 (fv 2): silhueta — a largura máxima fica na altura das maçãs e diminui suavemente até um queixo menor que a maçã
  // (nada de sino). apple = largura da maçã; jawAng = mandíbula (0 suave → 1 angular); chinW = queixo (0 estreito → 1 largo).
  if (v2 && !f.silhouette) {
    // V8 G7 (fv 2, demais presets): afunila a parte de baixo do rosto (mesma forma de antes)
    const tp = { oval: 1, round: 0.7, square: 0.8, heart: 1.1, long: 1, diamond: 1.05, triangle: 0.9, pear: 0.55, vshape: 1.2 }[f.shape] ?? 1;
    for (const [i, t] of [[7, 0.97], [8, 0.92], [9, 0.8], [10, 0.66], [11, 0.5]]) lv[i][1] *= 1 - 0.35 * tp * (1 - t);
  } else if (v2) {
    // V8 H (fv 2): rosto oval. Maior largura nas maçãs/olhos; de lá para o queixo a meia-largura segue
    // sqrt(1 - u^m) (u = 0 nas maçãs, 1 no queixo). jawAng sobe m (mandíbula mais angular, a curva cai mais tarde);
    // chinW define o piso do queixo (estreito → largo), sempre abaixo da maçã.
    const apple = clamp(f.apple ?? 1, 0.7, 1.25), ja = clamp(f.jawAng ?? 0.5, 0, 1), cw = clamp(f.chinW ?? 0.5, 0, 1);
    const jw = clamp(f.jaw ?? 0.5, 0, 1);
    for (const i of [3, 4, 5]) lv[i][1] *= apple;
    const base = lv[4][1] * lerp(0.9, 1.04, jw);
    const m = 2 + 1.5 * ja, floor = base * lerp(0.04, 0.2, cw);
    const y0 = lv[6][0], y1 = lv[11][0];
    for (let j = 6; j <= 11; j++) {
      const u = clamp((lv[j][0] - y0) / (y1 - y0), 0, 1);
      const w = base * Math.sqrt(Math.max(0, 1 - Math.pow(u, m)));
      lv[j][1] = Math.max(w, floor * (1 - u) + floor * 0.6 * u);
    }
  }
  // V8 H (fv 2): testa e topo do crânio mais estreitos (tira a cúpula de sereno/bruto)
  if (v2) { lv[1][1] *= 0.92; lv[2][1] *= 0.88; }
  if (K.y) for (const row of lv) row[0] *= K.y; // V7 Z: rosto mais alto ou baixo por formato
  // V7 face4 (fv 2): contorno do preset — largura da cabeça (hw) e altura do rosto (fh); 1 = como antes
  if (v2 && (f.hw !== 1 || f.fh !== 1)) for (const row of lv) { row[0] *= f.fh || 1; row[1] *= f.hw || 1; row[3] *= f.hw || 1; }
  return lv;
}

/** V7 (46): cabeça toon — crânio mais cheio, rosto mais achatado na frente, mandíbula/queixo mais suaves e finos. */
function toonLevels(lv, D, v2 = false) {
  const soft = 0.9 + 0.07 * (1 - D.fem);
  for (const row of lv) {
    const y = row[0];
    if (y > 0.05) { row[1] *= 1.03; row[3] *= 1.03; }
    if (y <= -0.18) row[1] *= y <= -0.37 ? soft * 0.96 : soft;
    if (y < 0.15 && y > -0.42) row[2] *= 0.95;
  }
  // queixo mais curto (rosto de baixo menor = mais jovem/delicado)
  for (const row of lv) if (row[0] < -0.25) row[0] = -0.25 + (row[0] + 0.25) * 0.86;
  // V7 face11 (fv 2): quinas da mandíbula arredondadas — a largura (hw e costas) de cada nível da mandíbula vira média com
  // os vizinhos (1-2-1); os extremos (topo e queixo) ficam. Sem isso, Triângulo largo, Bruto, Durão e Rude tinham aba chapada.
  if (v2) {
    const hw = lv.map(r => r[1]), bk = lv.map(r => r[3]);
    for (let i = 6; i <= 10; i++) { lv[i][1] = 0.25 * hw[i - 1] + 0.5 * hw[i] + 0.25 * hw[i + 1]; lv[i][3] = 0.25 * bk[i - 1] + 0.5 * bk[i] + 0.25 * bk[i + 1]; }
  }
}

// V8 P-FACE (A1): razão largura/altura do crânio limitada a 0,76-0,94 (nada de cabeça de cone nem de batata).
// Largura = maior meia-largura dos níveis × headW; altura = distância coroa → queixo × headH (a escala toon da cabeça se cancela).
export const SKULL_RATIO_MIN = 0.76, SKULL_RATIO_MAX = 0.94;
export function skullRatio(lv, D) {
  let wmax = 0;
  for (const row of lv) if (row[1] > wmax) wmax = row[1];
  const span = Math.abs(lv[0][0] - lv[lv.length - 1][0]) || 1;
  return (wmax * D.headW) / (span * D.headH);
}
function skullGuard(lv, D) {
  const r = skullRatio(lv, D);
  const t = r < SKULL_RATIO_MIN ? SKULL_RATIO_MIN : r > SKULL_RATIO_MAX ? SKULL_RATIO_MAX : r;
  if (t !== r && r > 0) { const k = t / r; for (const row of lv) row[1] *= k; }
}
/** Níveis finais da cabeça (os mesmos de makeHead): perfil do estilo, toon e guarda do crânio. guard=false só para medir o antes. */
export function headLevelsFinal(D, f, toon, guard = true) {
  const lv = f.fv === 3 ? headLevelsV3(D, f) : headLevels(D, f);
  if (toon && f.fv !== 3) toonLevels(lv, D, f.fv === 2);
  if (guard && f.fv >= 2) skullGuard(lv, D);
  return lv;
}

/** Contexto geométrico da cabeça para o quadro atual. */
/** V7 face5 (fv 2, toon): cabeça ~12% maior na pintura. Escala em torno do ponto de encaixe do pescoço (J.neckTop),
 *  então o pescoço e os ombros (rig.js: shY) não mudam; só a malha e a pintura da cabeça crescem. headH não muda. */
export const HEAD_SCALE_V2 = 1.12;
export function makeHead(S) {
  const { D, J, pr, r } = S;
  const f = r.face;
  const v2Scale = f.fv === 2 && S.toon ? HEAD_SCALE_V2 : 1;
  const k = v2Scale;
  const H = D.headH * k, W = D.headW * k, Dp = D.headD * k;
  const Rh = J.Rh;
  const c = k === 1 ? J.head : J.neckTop.map((v, i) => v + k * (J.head[i] - v));
  const fwd = app(Rh, [0, 0, 1]);
  const yawH = Math.atan2(fwd[0], fwd[2]);
  const thh = S.theta - yawH;
  const lv = headLevelsFinal(D, f, S.toon); // V8 P-FACE (A1): inclui a guarda de proporção do crânio (fv 2 e 3)
  const HC = { c, Rh, H, W, Dp, yawH, thh, lv, f, cos: Math.cos(thh), sin: Math.sin(thh) };
  HC.P3 = (x, y, z) => add3(c, app(Rh, [x * W / 2, y * H, z * Dp / 2]));
  HC.P = (x, y, z) => pr(HC.P3(x, y, z));
  HC.at = y => {
    if (y >= lv[0][0]) return lv[0];
    for (let i = 0; i < lv.length - 1; i++) {
      const a = lv[i], b = lv[i + 1];
      if (y <= a[0] && y >= b[0]) { const t = (a[0] - y) / (a[0] - b[0]); return [y, lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; }
    }
    return lv[lv.length - 1];
  };
  /** Ponto na superfície: x (×W/2), y (×H), side 1 = frente, -1 = costas; zOff (×D/2). */
  HC.surf = (x, y, zOff = 0, side = 1, inf = 0) => {
    const [, hw, zf, zb] = HC.at(y);
    const hwi = hw + inf, zd = (side > 0 ? zf : zb) + inf;
    const u = clamp(x / hwi, -1, 1);
    const z = side * zd * Math.sqrt(Math.max(0, 1 - u * u)) + zOff;
    const p = HC.P(x, y, z);
    const nl = app(Rh, [u / Math.max(0.05, hwi) / (W / 2), 0, side * Math.sqrt(Math.max(0, 1 - u * u)) / Math.max(0.05, zd) / (Dp / 2)]);
    const nn = Math.hypot(nl[0], nl[2]) || 1;
    p.vis = (nl[0] * pr.sin + nl[2] * pr.cos) / nn;
    return p;
  };
  /** Fator de escorço horizontal no ponto (1 = de frente, ~0 = de lado). */
  HC.fx = (x, y) => { const a = HC.surf(x - 0.04, y), b = HC.surf(x + 0.04, y); return (b.x - a.x) / (0.08 * W / 2); };
  /** Contorno (bordas esquerda/direita por nível), inflado (cabelo/chapéu). */
  HC.outline = (inf = 0, fromY = 1, toY = -1) => {
    const L = [], R = [];
    for (const [y, hw, zf, zb] of lv) {
      if (y > fromY || y < toY) continue;
      const cc = HC.P3(0, y, 0);
      const e = sectionEdges(pr, cc, (hw + inf) * W / 2, (zf + inf) * Dp / 2, (Math.max(0.1, zb) + inf) * Dp / 2, thh);
      L.push({ x: e.l, y: e.y }); R.push({ x: e.r, y: e.y });
    }
    return { L, R };
  };
  // eixo local na tela (rolagem da cabeça)
  const ax = pr.dir(app(Rh, [1, 0, 0]));
  const ay = pr.dir(app(Rh, [0, -1, 0]));
  HC.ax = ax; HC.ay = ay;
  // V8 P-FACE (A2a): no perfil o eixo x local some na tela (|ax| ~ 0) e sobra só a rolagem da pose; normalizar isso dava um eixo
  // quase vertical e o olho/íris/sobrancelha colapsavam (det ~ 0), com sinal que dependia de ruído (esquerdo x direito).
  // fv >= 2: eixo = perpendicular de ay (sempre definido), misturado com o eixo real quando ele tem comprimento (ax.x >= 0,3 = igual a antes).
  // axs = lado da tela para onde aponta o +x local, estável (no perfil segue o sinal do giro). fv 1 fica pixel a pixel como antes.
  const axReal = norm(ax.x, ax.y);
  if (f.fv >= 2) {
    const alt = norm(ay.y, -ay.x), t = clamp(ax.x / 0.3, 0, 1);
    HC.axn = norm(lerp(alt.x, axReal.x, t), lerp(alt.y, axReal.y, t));
    HC.axs = Math.abs(ax.x) > 0.08 ? Math.sign(ax.x) : (HC.sin >= 0 ? 1 : -1);
    HC.rollAng = Math.atan2(HC.axn.y, HC.axn.x);
  } else {
    HC.axn = axReal;
    HC.axs = Math.sign(ax.x) || 1;
    HC.rollAng = Math.atan2(ax.y, ax.x === 0 ? 1e-6 : ax.x) * (ax.x < 0 ? 1 : 1);
  }
  HC.upAng = Math.atan2(ay.x, ay.y);
  return HC;
}

export function headPath(HC, inf = 0) {
  const o = HC.outline(inf);
  return c => {
    c.beginPath();
    const { L, R } = o;
    c.moveTo(L[0].x, L[0].y);
    smoothPath(c, L, false, 0.5, false);
    const lb = L[L.length - 1], rb = R[R.length - 1];
    c.quadraticCurveTo((lb.x + rb.x) / 2, Math.max(lb.y, rb.y) + Math.abs(rb.x - lb.x) * 0.22, rb.x, rb.y);
    smoothPath(c, R.slice().reverse(), false, 0.5, false);
    const lt = L[0], rt = R[0];
    c.bezierCurveTo(rt.x, rt.y - Math.abs(rt.x - lt.x) * 0.3, lt.x, lt.y - Math.abs(rt.x - lt.x) * 0.3, lt.x, lt.y);
    c.closePath();
  };
}

// ---------------------------------------------------------------- orelhas
function drawEar(S, HC, side) {
  const { ctx } = S;
  const f = HC.f;
  const kind = f.ears;
  // V8 P-FACE (A1): a orelha fica na lateral REAL do crânio redimensionado (meia-largura do nível, não 0,97 fixo) — fv >= 2
  const earY = -0.07, earX = f.fv >= 2 ? HC.at(earY)[1] * 0.99 : 0.97;
  const center = HC.P3(side * earX, earY, -0.12);
  const p = S.pr(center);
  // a orelha aponta para o lado (normal ±x, girada um pouco para a frente)
  const n = app(HC.Rh, [side * 0.92, 0, 0.38]);
  const facing = n[0] * S.pr.sin + n[2] * S.pr.cos;
  const back = S.pr.dir(app(HC.Rh, [0, 0, -1]));
  const down = HC.ay;
  const fx = Math.max(0.22, Math.abs(facing));
  const big = kind === 'big' ? 1.18 : kind === 'small' ? 0.85 : kind === 'elephant' ? 2.4 : kind === 'cow' ? 1.25 : 1;
  const h = HC.H * 0.27 * big, w = HC.H * 0.13 * big;
  const bx = { x: back.x * fx * w, y: back.y * fx * w }, dy = { x: down.x * h, y: down.y * h };
  const pt = (u, v) => ({ x: p.x + bx.x * u + dy.x * v, y: p.y + bx.y * u + dy.y * v });
  let shape = [pt(-0.15, -0.5), pt(0.55, -0.55), pt(0.85, -0.25), pt(0.7, 0.2), pt(0.35, 0.48), pt(0, 0.5), pt(-0.2, 0.15)];
  if (kind === 'pointed') shape = [pt(-0.15, -0.45), pt(0.6, -0.9), pt(0.9, -1.25), pt(0.85, -0.3), pt(0.7, 0.2), pt(0.35, 0.48), pt(0, 0.5), pt(-0.2, 0.15)];
  if (kind === 'long') shape = [pt(-0.15, -0.45), pt(0.9, -0.85), pt(2.2, -1.5), pt(1.2, -0.25), pt(0.7, 0.2), pt(0.35, 0.48), pt(0, 0.5), pt(-0.2, 0.15)];
  // V5 (63): orelhas de raças
  if (kind === 'goblin') shape = [pt(-0.15, -0.4), pt(1.2, -0.75), pt(3.1, -0.7), pt(1.6, 0.0), pt(0.7, 0.3), pt(0.3, 0.5), pt(0, 0.5), pt(-0.2, 0.15)];
  if (kind === 'fin') shape = [pt(-0.1, -0.55), pt(0.6, -0.9), pt(1.4, -1.0), pt(1.0, -0.5), pt(1.3, -0.15), pt(0.8, 0.15), pt(1.0, 0.45), pt(0.3, 0.45), pt(-0.15, 0.2)];
  if (kind === 'cow' || kind === 'elephant') shape = [pt(-0.1, -0.4), pt(0.7, -0.35), pt(1.5, 0.1), pt(1.5, 0.75), pt(0.9, 1.05), pt(0.3, 0.75), pt(-0.15, 0.25)];
  const build = c => { c.beginPath(); roundedPoly(c, shape, true); };
  build(ctx);
  ctx.fillStyle = S.skin; ctx.fill();
  ctx.save(); ctx.clip();
  const g = ctx.createRadialGradient(pt(0.35, 0).x, pt(0.35, 0).y, 0, pt(0.35, 0).x, pt(0.35, 0).y, h * 0.7);
  g.addColorStop(0, rgba(S.L.skinShadow, 0.5 * Math.abs(facing)));
  g.addColorStop(0.6, rgba(S.L.skinShadow, 0.15));
  g.addColorStop(1, rgba('#ff8060', 0.12));
  ctx.fillStyle = g; ctx.fillRect(p.x - h, p.y - h * 1.6, h * 2.4, h * 2.6);
  if (S.detail > 0 && Math.abs(facing) > 0.4) {
    ctx.strokeStyle = rgba(S.L.skinShadow, 0.55); ctx.lineWidth = S.px * 1.1;
    ctx.beginPath(); const a = pt(0.15, -0.3), b = pt(0.6, -0.3), cc = pt(0.6, 0.15), d = pt(0.3, 0.25);
    ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y, cc.x, cc.y); ctx.quadraticCurveTo(d.x, d.y, pt(0.15, 0.1).x, pt(0.15, 0.1).y); ctx.stroke();
  }
  ctx.restore();
  build(ctx); outline(ctx, S, S.skin, 0.8);
  return { p, facing, pt };
}

// ---------------------------------------------------------------- cabeça completa
export function drawHead(S, HC, { beforeFace, afterFace } = {}) {
  const { ctx, r } = S;
  const f = r.face;
  const E = S.expr;
  // orelha de trás (atrás da cabeça)
  const farSide = HC.sin > 0 ? -1 : 1;
  if (Math.abs(HC.sin) > 0.15 && !S.hideEars) S.earFar = drawEar(S, HC, farSide);
  const build = headPath(HC);
  build(ctx);
  ctx.fillStyle = S.skin; ctx.fill();
  ctx.save(); ctx.clip();
  if (S.toon && f.fv === 3) shadeHeadV3(S, HC); else if (S.toon) shadeToonHead(S, HC); else shadeHead(S, HC);
  if (S.skinFx) { const o = HC.outline(0.02); const b = [...o.L, ...o.R]; S.skinFx(ctx, { x0: Math.min(...b.map(q => q.x)), x1: Math.max(...b.map(q => q.x)), y0: Math.min(...b.map(q => q.y)) - HC.H * 0.1, y1: Math.max(...b.map(q => q.y)) + HC.H * 0.1 }); }
  ctx.restore();
  build(ctx); outline(ctx, S, S.skin);
  // orelha da frente (ou as duas, de frente)
  if (!S.hideEars) {
    if (Math.abs(HC.sin) > 0.15) S.earNear = drawEar(S, HC, -farSide);
    else { S.earL = drawEar(S, HC, 1); S.earR = drawEar(S, HC, -1); }
  }
  if (HC.cos > -0.25) {
    beforeFace?.(HC);
    if (!S.noFace) (S.toon && f.fv === 3 ? drawFaceV3 : S.toon ? drawToonFace : drawFace)(S, HC, f, E); // V5 (W): monstro sem rosto / caveira; V7 (46): toon
    afterFace?.(HC);
  }
}

function shadeHead(S, HC) {
  const { ctx } = S;
  const o = HC.outline(0);
  const xl = Math.min(...o.L.map(p => p.x)), xr = Math.max(...o.R.map(p => p.x));
  const top = o.L[0].y - HC.H * 0.1, bot = o.L[o.L.length - 1].y;
  const cx = (xl + xr) / 2;
  const W = HC.W, H = HC.H;
  const C = S.L.contrast;
  cylShade(ctx, S, { x: cx, y: top }, { x: cx, y: bot }, (xr - xl) / 2, { skin: true, k: 0.85 });
  innerShadow(ctx, S, headPath(HC), { x0: xl, x1: xr, y0: top, y1: bot }, { blur: W * 0.26, alpha: 0.38 * C, dx: -W * 0.08, dy: H * 0.03, color: S.L.skinShadow });
  const g = ctx.createLinearGradient(0, top, 0, bot);
  g.addColorStop(0, rgba(S.L.light, 0.1)); g.addColorStop(0.4, rgba(S.L.light, 0.02)); g.addColorStop(0.78, rgba(S.L.skinShadow, 0.05)); g.addColorStop(1, rgba(S.L.skinShadow, 0.24));
  ctx.fillStyle = g; ctx.fillRect(xl - 0.02, top - 0.02, xr - xl + 0.04, bot - top + 0.04);
  if (HC.cos < -0.3) return;
  const v = clamp(HC.cos + 0.3, 0, 1);
  // mancha (luz ou sombra) posicionada na superfície 3D do rosto
  const spot = (x, y, r, color, a, sy = 1, z = 0) => {
    const p = HC.surf(x, y, z);
    if (p.vis < 0.05) return;
    const fx = clamp(Math.abs(HC.fx(x, y)), 0.25, 1);
    const R = r * W;
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(HC.rollAng || 0); ctx.scale(fx, sy);
    const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    gg.addColorStop(0, rgba(color, a * p.vis * v)); gg.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = gg; ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();
  };
  const Lt = S.L.light, Sh = S.L.skinShadow;
  // plano lateral do rosto (o lado que vira para longe da luz escurece: têmpora → bochecha → mandíbula)
  for (const [y, a] of [[0.2, 0.26], [0.02, 0.3], [-0.18, 0.32], [-0.36, 0.3]]) spot(0.82, y, 0.34, Sh, a * C, 1.25);
  for (const [y, a] of [[0.15, 0.12], [-0.15, 0.12]]) spot(-0.86, y, 0.26, Sh, a * C, 1.3);
  // luzes: testa, ponte do nariz, maçã do lado iluminado, queixo, lábio superior
  spot(-0.15, 0.3, 0.42, Lt, 0.3 * C, 0.8);
  spot(-0.48, -0.1, 0.24, Lt, 0.26 * C);
  spot(0.5, -0.08, 0.18, Lt, 0.1 * C);
  spot(-0.05, -0.47, 0.15, Lt, 0.2 * C);
  spot(-0.02, -0.04, 0.1, Lt, 0.18 * C, 1.8, 0.1);
  // sombras: sob a maçã (côncavo da bochecha), sob o lábio, sob o queixo
  for (const s2 of [-1, 1]) spot(s2 * 0.62, -0.27, 0.2, Sh, (s2 > 0 ? 0.24 : 0.12) * (1 - S.D.fa * 0.6) * C, 1.3);
  spot(0, -0.41, 0.13, Sh, 0.2 * C, 0.6);
  spot(0, -0.62, 0.6, Sh, 0.4 * C, 0.45);
  // têmporas
  for (const s2 of [-1, 1]) spot(s2 * 0.88, 0.14, 0.2, Sh, (s2 > 0 ? 0.22 : 0.12) * C, 1.4);
  // calor subsuperficial (bochechas, nariz, orelhas) e maquiagem
  const blush = 0.1 + (HC.f.makeup.blush || 0) * 0.3 + (S.expr.blush || 0) * 0.35;
  for (const s2 of [-1, 1]) spot(s2 * 0.55, -0.15, 0.24, '#d8524c', blush * 0.8);
  spot(0, -0.15, 0.1, '#d8524c', 0.14 + (S.expr.blush || 0) * 0.25);
  // órbitas: sombra macia sob a arcada da sobrancelha (olhos fundos mais escuros)
  const deep = HC.f.eyes === 'deep' ? 1.5 : HC.f.eyes === 'tired' ? 1.25 : 1;
  for (const s2 of [-1, 1]) spot(s2 * eyeX(HC.f), 0.05, 0.24, Sh, 0.3 * deep * C, 0.75);
  // arcada (luz sobre a sobrancelha)
  for (const s2 of [-1, 1]) spot(s2 * 0.42, 0.2, 0.2, Lt, 0.12 * C, 0.55);
}

const eyeX = f => 0.4 + (f.eyeSpacing - 0.5) * 0.12;

// ---------------------------------------------------------------- rosto
function drawFace(S, HC, f, E) {
  const { ctx } = S;
  const sideFirst = HC.sin > 0 ? -1 : 1; // olho mais distante primeiro
  // marcas embaixo dos traços (sardas, tatuagem, queimadura)
  // traços recortados pela silhueta da cabeça (nada "vaza" para fora do rosto em 3/4)
  ctx.save();
  headPath(HC, 0.01)(ctx); ctx.clip();
  marksUnder(S, HC);
  for (const s of [sideFirst, -sideFirst]) drawEye(S, HC, s, f, E);
  for (const s of [sideFirst, -sideFirst]) drawBrow(S, HC, s, f, E);
  if (!S.noHumanNose) drawNose(S, HC, f, E); // V5: focinho/bico de raça cobre o nariz
  if (!S.noHumanMouth) drawMouth(S, HC, f, E);
  ageLines(S, HC, f, E);
  ctx.restore();
  if (!S.noHumanNose) drawNoseProfile(S, HC, f);
  facialHair(S, HC);
  marksOver(S, HC);
  exprExtras(S, HC, E);
  void ctx;
}

/** Transformação local do traço: origem p, eixo x com escorço fx e orientação da cabeça. */
function featureFrame(S, HC, p, fx, outSign) {
  const { ctx } = S;
  ctx.save();
  const ax = HC.axn || norm(HC.ax.x, HC.ax.y), ay = norm(HC.ay.x, HC.ay.y); // V8 P-FACE (A2a): eixo estável no perfil (fv >= 2)
  ctx.transform(ax.x * fx * outSign, ax.y * fx * outSign, ay.x, ay.y, p.x, p.y);
}

const EYE_SHAPES = {
  // [altura aberta, pico (x), inclinação do canto externo, altura da pálpebra de baixo, prega]
  almond: [0.5, -0.05, 0.12, 0.38, 1], round: [0.66, 0, 0, 0.5, 1], hooded: [0.44, 0.05, 0.05, 0.36, 0], monolid: [0.36, 0.1, 0.18, 0.3, -1],
  upturned: [0.48, 0.1, 0.32, 0.36, 1], downturned: [0.5, -0.15, -0.2, 0.42, 1], narrow: [0.36, 0, 0.1, 0.3, 1], big: [0.78, -0.02, 0.05, 0.56, 1],
  deep: [0.46, -0.05, 0.06, 0.38, 0], tired: [0.42, -0.1, -0.12, 0.42, 1],
};

function drawEye(S, HC, side, f, E) {
  const { ctx } = S;
  const ex = eyeX(f), ey = 0.0;
  const p = HC.surf(side * ex, ey, 0.02);
  if (p.vis < 0.08) return;
  const fx = HC.fx(side * ex, ey) * side; // positivo se o lado de fora aponta p/ +x da tela
  const afx = Math.abs(fx);
  if (afx < 0.12) return;
  const ew = HC.W / 2 * 0.2 * (0.86 + 0.28 * f.eyeSize);
  const shp = EYE_SHAPES[f.eyes] || EYE_SHAPES.almond;
  const patched = (S.r.acc.mask.id === 'eyepatch_r' && side < 0) || (S.r.acc.mask.id === 'eyepatch_l' && side > 0);
  let open = E.lid * (E.blink ? 1 - E.blink : 1);
  if (E.browAsym && side > 0) open *= 0.9;
  if (patched) return;
  featureFrame(S, HC, p, afx, Math.sign(fx) || 1);
  const h = ew * shp[0] * open;
  const tilt = ew * shp[2] * 0.5;
  const low = ew * shp[3] * (1 - E.low * 0.8);
  const pk = ew * shp[1];
  const inner = { x: -ew * 0.95, y: ew * 0.07 }, outer = { x: ew, y: -tilt };
  const det = S.detail;
  const lineC = mix(deepen(S.skin, 0.95), '#120a0a', 0.7);
  const sh = S.L.skinShadow;
  // cavidade: sombra macia acima e no canto interno
  { const g = ctx.createRadialGradient(-ew * 0.2, -h * 0.4, 0, -ew * 0.2, -h * 0.4, ew * 1.55); g.addColorStop(0, rgba(sh, 0.24)); g.addColorStop(1, rgba(sh, 0)); ctx.fillStyle = g; ctx.fillRect(-ew * 1.8, -ew * 1.8, ew * 3.6, ew * 3.2); }
  if (open < 0.08) {
    // olho fechado: pálpebra (pele) e linha de cílios curva
    const sleepy = E.closed === 'sleep' || E.blink;
    ctx.fillStyle = rgba(sh, 0.12);
    ctx.beginPath(); ctx.ellipse(0, 0, ew, ew * 0.42, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = lineC; ctx.lineWidth = Math.max(S.px * 1.3, ew * 0.17); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(inner.x, inner.y); ctx.quadraticCurveTo(pk, sleepy ? ew * 0.26 : -ew * 0.2, outer.x, outer.y + ew * 0.06); ctx.stroke();
    if (det > 1) { ctx.lineWidth = S.px * 0.8; for (let i = 0; i < 5; i++) { const t = 0.35 + i * 0.14; const x = lerp(inner.x, outer.x, t), y = (sleepy ? ew * 0.2 : -ew * 0.12) * Math.sin(t * Math.PI) + lerp(inner.y, outer.y, t); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ew * 0.06, y + ew * 0.14); ctx.stroke(); } }
    ctx.restore();
    return;
  }
  const topCurve = c => c.bezierCurveTo(-ew * 0.55, -h * 1.05, pk + ew * 0.35, -h * 1.12 - tilt * 0.3, outer.x, outer.y);
  const eyePath = c => {
    c.beginPath();
    c.moveTo(inner.x, inner.y);
    topCurve(c);
    c.bezierCurveTo(ew * 0.6, low * 0.75, -ew * 0.4, low * 1.0, inner.x, inner.y);
    c.closePath();
  };
  // esclera (com sombra nos cantos — nunca branco chapado)
  eyePath(ctx);
  const dead = E.dead;
  ctx.fillStyle = dead ? '#cbc3ba' : '#e9e2da';
  ctx.fill();
  ctx.save(); ctx.clip();
  const gs = ctx.createLinearGradient(-ew, 0, ew, 0);
  gs.addColorStop(0, 'rgba(150,80,80,0.45)'); gs.addColorStop(0.28, 'rgba(0,0,0,0)'); gs.addColorStop(0.72, 'rgba(0,0,0,0)'); gs.addColorStop(1, 'rgba(90,60,70,0.45)');
  ctx.fillStyle = gs; ctx.fillRect(-ew * 1.2, -ew, ew * 2.4, ew * 2);
  // íris (grande, com anel escuro), pupila, fibras
  const gaze = S.gaze || { x: 0, y: 0 };
  const cross = E.cross ? (side > 0 ? 0.35 : -0.35) : 0;
  const ir = ew * 0.53 * (1 + (f.eyes === 'big' ? 0.1 : 0));
  const ix = (gaze.x + cross) * ew * 0.35 * (Math.sign(fx) || 1) + ew * 0.03, iy = -h * 0.08 + gaze.y * ew * 0.2;
  const col = f.eyeColor;
  const gi = ctx.createRadialGradient(ix, iy + ir * 0.15, ir * 0.1, ix, iy, ir);
  gi.addColorStop(0, shade(col, 0.4)); gi.addColorStop(0.35, dead ? sat(col, -0.6) : shade(col, 0.15)); gi.addColorStop(0.75, col); gi.addColorStop(0.9, shade(col, -0.5)); gi.addColorStop(1, shade(col, -0.8));
  ctx.fillStyle = gi;
  ctx.beginPath(); ctx.arc(ix, iy, ir, 0, Math.PI * 2); ctx.fill();
  if (det > 0) {
    ctx.strokeStyle = rgba(shade(col, 0.45), 0.3); ctx.lineWidth = S.px * 0.6;
    for (let a = 0; a < 14; a++) { const an = a / 14 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(ix + Math.cos(an) * ir * 0.4, iy + Math.sin(an) * ir * 0.4); ctx.lineTo(ix + Math.cos(an) * ir * 0.82, iy + Math.sin(an) * ir * 0.82); ctx.stroke(); }
  }
  const pr = ir * 0.4 * (E.pupil || 1) * (dead ? 1.25 : 1);
  ctx.fillStyle = '#080505';
  ctx.beginPath(); ctx.arc(ix, iy, pr, 0, Math.PI * 2); ctx.fill();
  // sombra da pálpebra superior e dos cílios sobre o globo
  const gl = ctx.createLinearGradient(0, -h * 1.15, 0, -h * 0.05);
  gl.addColorStop(0, 'rgba(25,8,8,0.7)'); gl.addColorStop(0.55, 'rgba(25,8,8,0.25)'); gl.addColorStop(1, 'rgba(25,8,8,0)');
  ctx.fillStyle = gl; ctx.fillRect(-ew * 1.2, -h * 1.4, ew * 2.4, h * 1.4);
  // brilho (luz principal no alto-esquerda + reflexo fraco)
  if (!dead) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.ellipse(ix - ir * 0.34, iy - ir * 0.34, Math.max(S.px * 0.7, ir * 0.22), Math.max(S.px * 0.6, ir * 0.18), -0.5, 0, Math.PI * 2); ctx.fill();
    if (det > 0) { ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.arc(ix + ir * 0.38, iy + ir * 0.32, ir * 0.09, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
  // carúncula (canto interno rosado)
  if (det > 0) { ctx.fillStyle = rgba('#c87070', 0.55); ctx.beginPath(); ctx.ellipse(inner.x + ew * 0.1, inner.y - ew * 0.02, ew * 0.11, ew * 0.08, 0, 0, Math.PI * 2); ctx.fill(); }
  // linha dos cílios superiores (mais grossa no canto externo) + delineado
  const liner = f.makeup.eyeliner || 0;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = lineC;
  const lw = Math.max(S.px * 1.25, ew * (0.15 + 0.1 * S.D.fem + 0.12 * liner));
  ctx.lineWidth = lw;
  ctx.beginPath(); ctx.moveTo(inner.x + ew * 0.12, inner.y - h * 0.12);
  topCurve(ctx);
  if (liner > 0.3 || S.D.fem > 0.6) ctx.lineTo(outer.x + ew * (0.16 + 0.25 * liner), outer.y - ew * (0.1 + 0.18 * liner));
  ctx.stroke();
  // engrossa o terço externo
  ctx.lineWidth = lw * 1.5;
  ctx.beginPath(); ctx.moveTo(lerp(-ew * 0.1, outer.x, 0.2), -h * 1.02); ctx.quadraticCurveTo(pk + ew * 0.55, -h * 1.0 - tilt * 0.3, outer.x, outer.y); ctx.stroke();
  // cílios
  if (det > 1) {
    ctx.lineWidth = S.px * 0.85;
    for (let i = 0; i < 6; i++) {
      const t = 0.35 + i * 0.12;
      const x = lerp(-ew * 0.4, outer.x, t), y = lerp(-h * 1.02, outer.y, t * t) - h * 0.04;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + ew * 0.06, y - ew * 0.1, x + ew * 0.16, y - ew * (0.12 + 0.1 * S.D.fem)); ctx.stroke();
    }
  }
  // prega da pálpebra (sombra macia acima)
  if (shp[4] > 0 && det > 0) {
    ctx.strokeStyle = rgba(sh, 0.32); ctx.lineWidth = S.px * 1.4;
    ctx.beginPath(); ctx.moveTo(-ew * 0.62, -h * 1.05 - ew * 0.2); ctx.quadraticCurveTo(pk, -h * 1.3 - ew * 0.34, outer.x * 0.94, outer.y - ew * 0.3); ctx.stroke();
    ctx.strokeStyle = rgba(S.L.light, 0.16); ctx.lineWidth = S.px * 1.2;
    ctx.beginPath(); ctx.moveTo(-ew * 0.5, -h * 1.05 - ew * 0.42); ctx.quadraticCurveTo(pk, -h * 1.3 - ew * 0.58, outer.x * 0.85, outer.y - ew * 0.5); ctx.stroke();
  }
  // sombra/cor de pálpebra (maquiagem)
  if (f.makeup.shadow) {
    ctx.fillStyle = rgba(f.makeup.shadow, 0.45);
    ctx.beginPath(); ctx.moveTo(inner.x, inner.y - h * 0.4); ctx.bezierCurveTo(-ew * 0.5, -h - ew * 0.6, ew * 0.6, -h - ew * 0.6, outer.x + ew * 0.1, outer.y - ew * 0.1); ctx.bezierCurveTo(ew * 0.5, -h * 1.1, -ew * 0.5, -h * 1.1, inner.x, inner.y - h * 0.4); ctx.fill();
  }
  // pálpebra de baixo: linha d'água clara + sombra macia embaixo
  ctx.strokeStyle = rgba('#e8b0a0', 0.4); ctx.lineWidth = S.px * 0.9;
  ctx.beginPath(); ctx.moveTo(inner.x + ew * 0.1, inner.y + ew * 0.02); ctx.bezierCurveTo(-ew * 0.4, low * 0.98, ew * 0.6, low * 0.74, outer.x - ew * 0.05, outer.y + ew * 0.02); ctx.stroke();
  ctx.strokeStyle = rgba(sh, 0.32); ctx.lineWidth = S.px * 1.0;
  ctx.beginPath(); ctx.moveTo(inner.x, inner.y + ew * 0.06); ctx.bezierCurveTo(-ew * 0.4, low * 1.08 + ew * 0.06, ew * 0.6, low * 0.82 + ew * 0.06, outer.x, outer.y + ew * 0.06); ctx.stroke();
  // olheiras/bolsas
  const bags = (S.r.marks.includes('bags') ? 1 : 0) + Math.max(0, S.D.age - 0.55) * 1.5 + (f.eyes === 'tired' ? 0.6 : 0) + (E.blush > 0.6 ? 0.3 : 0);
  if (bags > 0.1) {
    ctx.strokeStyle = rgba(sh, 0.22 * Math.min(1, bags)); ctx.lineWidth = S.px * 1.3;
    ctx.beginPath(); ctx.moveTo(-ew * 0.7, low + ew * 0.28); ctx.quadraticCurveTo(0, low + ew * 0.58, ew * 0.75, low + ew * 0.18); ctx.stroke();
  }
  ctx.restore();
}

function drawBrow(S, HC, side, f, E) {
  const { ctx } = S;
  if (f.brows === 'none') return;
  const ex = eyeX(f);
  const style = f.brows;
  const thick = (style === 'thick' || style === 'bushy' ? 1.6 : style === 'thin' ? 0.55 : 1) * (0.7 + 0.6 * f.browThick) * (1 - S.D.fem * 0.25);
  const arch = style === 'arched' ? 0.045 : style === 'straight' ? 0.008 : style === 'angled' ? 0.035 : 0.025;
  const asym = (E.browAsym || 0) * (side > 0 ? 1 : -0.2);
  const lift = (E.brows || 0) * 0.055 + asym * 0.05;
  const innerLift = (E.inner || 0) * 0.065;
  const xs = [ex - 0.24, ex - 0.06, ex + 0.12, ex + 0.3];
  const base = 0.118 + lift;
  const ys = [base + innerLift - 0.004, base + innerLift * 0.5 + arch * 0.7, base + arch, base + arch * 0.3 - 0.022];
  if (style === 'angled') ys[2] += 0.012;
  const pts = xs.map((x, i) => HC.surf(side * x, ys[i], 0.03));
  if (pts.every(p => p.vis < 0.05)) return;
  const hw = [0.022, 0.026, 0.02, 0.01].map(v => v * thick * HC.H);
  // forma afilada: contorno de cima e de baixo
  const up = pts.map((p, i) => ({ x: p.x + HC.ay.x * -hw[i] * 0.6, y: p.y - hw[i] * 0.6 * Math.abs(HC.ay.y) }));
  const dn = pts.map((p, i) => ({ x: p.x, y: p.y + hw[i] * 0.55 }));
  const col = S.browColor;
  ctx.fillStyle = col;
  ctx.beginPath();
  smoothPath(ctx, up, false, 0.5, true);
  smoothPath(ctx, dn.slice().reverse(), false, 0.5, false);
  ctx.closePath();
  ctx.globalAlpha = 0.92;
  ctx.fill();
  ctx.globalAlpha = 1;
  if (S.detail > 0) {
    ctx.strokeStyle = rgba(shade(col, -0.3), 0.6); ctx.lineWidth = S.px * 0.7;
    for (let i = 0; i < 3; i++) {
      const a = pts[i], b = pts[i + 1];
      for (let k = 0; k < 3; k++) { const t = k / 3; const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t); ctx.beginPath(); ctx.moveTo(x, y + hw[i] * 0.4); ctx.lineTo(x + (b.x - a.x) * 0.5, y - hw[i] * 0.45); ctx.stroke(); }
    }
  }
  if (style === 'scarred' && side < 0) {
    const m = mid2(pts[1], pts[2]);
    ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = shade(S.skin, 0.12); ctx.lineWidth = HC.H * 0.012;
    ctx.beginPath(); ctx.moveTo(m.x - 0.002, m.y - 0.01); ctx.lineTo(m.x + 0.002, m.y + 0.012); ctx.stroke(); ctx.restore();
  }
}
const mid2 = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Perfil/quase perfil: o nariz sai da silhueta da cabeça (forma cheia, fora do recorte do rosto). */
function drawNoseProfile(S, HC, f) {
  const prof = Math.abs(HC.sin), vis = HC.cos;
  if (!(prof > 0.72 && vis > -0.2)) return;
  const { ctx } = S;
  const ns = 0.85 + 0.3 * f.noseSize;
  const len = 0.23 * ns * (f.nose === 'snub' ? 0.72 : f.nose === 'button' ? 0.85 : f.nose === 'broad' ? 0.8 : 1);
  const tipUp = f.nose === 'button' ? 0.025 : f.nose === 'aquiline' ? -0.02 : 0;
  const crook = f.nose === 'crooked' ? 0.06 : 0;
  const zf = HC.at(-0.12)[2];
  const B = HC.P(0, 0.04, zf * 0.92), M = HC.P(crook * 0.5, -0.07, zf + len * 0.55 + (f.nose === 'aquiline' ? 0.06 : 0));
  const T = HC.P(crook, -0.165 + tipUp, zf + len), C = HC.P(crook * 0.6, -0.205, zf + len * 0.45), base = HC.P(0, -0.215, zf * 0.92);
  const pts = [B, M, T, C, base];
  ctx.beginPath(); roundedPoly(ctx, pts, true);
  ctx.fillStyle = S.skin; ctx.fill();
  ctx.save(); ctx.clip();
  cylShade(ctx, S, { x: B.x, y: B.y }, { x: T.x, y: T.y }, Math.abs(T.x - B.x) + 0.004, { skin: true, k: 0.7 });
  const n = HC.surf((HC.sin > 0 ? 1 : -1) * 0.1, -0.19, len * 0.45);
  ctx.fillStyle = rgba('#2a0e0c', 0.5); ctx.beginPath(); ctx.ellipse(n.x, n.y, HC.W * 0.035, HC.H * 0.012, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = rgba(deepen(S.skin, 0.7), 0.4); ctx.lineWidth = S.px * 0.9;
  ctx.beginPath(); ctx.moveTo(M.x, M.y); ctx.quadraticCurveTo(T.x, T.y - 0.003, T.x, T.y); ctx.quadraticCurveTo(C.x, C.y + 0.002, base.x, base.y); ctx.stroke();
}

function drawNose(S, HC, f, E) {
  const { ctx } = S;
  const ns = 0.85 + 0.3 * f.noseSize;
  const nw = (0.85 + 0.35 * f.noseWidth) * (f.nose === 'wide' || f.nose === 'broad' ? 1.25 : f.nose === 'pointed' ? 0.8 : 1);
  const len = 0.23 * ns * (f.nose === 'snub' ? 0.72 : f.nose === 'button' ? 0.85 : f.nose === 'broad' ? 0.8 : 1);
  const tipUp = f.nose === 'button' ? 0.025 : f.nose === 'aquiline' ? -0.02 : 0;
  const crook = f.nose === 'crooked' ? 0.06 : 0;
  const zf = HC.at(-0.12)[2];
  const sneer = E.sneer || 0;
  const B = HC.P(0, 0.04, zf * 0.97);
  const M = HC.P(crook * 0.5, -0.07, zf + len * 0.55 + (f.nose === 'aquiline' ? 0.06 : 0));
  const T = HC.P(crook, -0.165 + tipUp, zf + len);
  const C = HC.P(crook * 0.6, -0.205, zf + len * 0.45);
  const base = HC.P(0, -0.215, zf * 0.96);
  const vis = HC.cos;
  const prof = Math.abs(HC.sin);
  const sh = S.L.skinShadow, lt = S.L.light, K = S.L.contrast;
  const away = HC.sin > 0 ? -1 : 1;
  ctx.save();
  ctx.lineCap = 'round';
  if (vis < 0.05) { ctx.restore(); return; }
  const side = HC.W / 2 * 0.11 * nw;
  // lateral do nariz no lado da sombra: faixa macia do canto do olho até a asa
  {
    const s0 = HC.surf(away * 0.13 * nw, 0.02, len * 0.2), s1 = HC.surf(away * 0.15 * nw, -0.13, len * 0.45), s2 = HC.surf(away * 0.17 * nw, -0.19, len * 0.25);
    for (const [wm, am] of [[3.4, 0.07], [2, 0.1], [1.1, 0.12]]) {
      ctx.strokeStyle = rgba(sh, am * K * (0.5 + 0.5 * vis) * (0.6 + prof));
      ctx.lineWidth = side * wm;
      ctx.beginPath(); ctx.moveTo(s0.x, s0.y); ctx.quadraticCurveTo(s1.x, s1.y, s2.x, s2.y); ctx.stroke();
    }
  }
  // dorso iluminado
  ctx.strokeStyle = rgba(lt, 0.22 * vis); ctx.lineWidth = side * 0.55;
  ctx.beginPath(); ctx.moveTo(lerp(B.x, M.x, 0.35) - away * side * 0.2, lerp(B.y, M.y, 0.35)); ctx.lineTo(lerp(M.x, T.x, 0.7) - away * side * 0.15, lerp(M.y, T.y, 0.7)); ctx.stroke();
  // ponta (bola com luz) e sombra embaixo dela
  { const g = ctx.createRadialGradient(T.x - away * side * 0.3, T.y - side * 0.3, 0, T.x, T.y, side * 1.5); g.addColorStop(0, rgba(lt, 0.3 * vis)); g.addColorStop(1, rgba(lt, 0)); ctx.fillStyle = g; ctx.fillRect(T.x - side * 2, T.y - side * 2, side * 4, side * 4); }
  // sombra projetada sob o nariz (no filtro do lábio)
  { const cy = base.y + HC.H * 0.022, cx2 = base.x + away * HC.W * 0.03; const g = ctx.createRadialGradient(cx2, cy, 0, cx2, cy, HC.W * 0.16 * nw); g.addColorStop(0, rgba(sh, 0.4 * vis * K)); g.addColorStop(1, rgba(sh, 0)); ctx.fillStyle = g; ctx.save(); ctx.translate(cx2, cy); ctx.scale(1, 0.35); ctx.translate(-cx2, -cy); ctx.fillRect(cx2 - HC.W * 0.2, cy - HC.W * 0.2, HC.W * 0.4, HC.W * 0.4); ctx.restore(); }
  // asas e narinas
  const nwid = HC.W / 2 * 0.17 * nw;
  for (const s of [-1, 1]) {
    const w = HC.surf(s * 0.15 * nw + crook, -0.18, len * 0.12);
    if (w.vis > 0.1 && S.detail > 0) {
      for (const [wm, am] of [[2.2, 0.16], [1, 0.4]]) { ctx.strokeStyle = rgba(sh, am * w.vis * (s === away ? 1.2 : 0.8)); ctx.lineWidth = S.px * (1 + sneer) * wm; ctx.beginPath(); ctx.arc(w.x, w.y, nwid * 0.45, s > 0 ? -2.3 : -0.8, s > 0 ? 0.8 : 2.3 + 0.2); ctx.stroke(); }
    }
    const n = HC.surf(s * 0.075 * nw + crook, -0.2, len * 0.32);
    if (n.vis < 0.1) continue;
    ctx.fillStyle = rgba('#2a0e0c', 0.62 * vis);
    ctx.beginPath(); ctx.ellipse(n.x, n.y, nwid * 0.3 * Math.abs(HC.fx(s * 0.08, -0.2)), nwid * 0.15, s * 0.35, 0, Math.PI * 2); ctx.fill();
  }
  // 3/4: linha do dorso contra a bochecha (perfil do nariz visto de lado)
  if (prof > 0.3 && prof <= 0.8) {
    ctx.strokeStyle = rgba(deepen(S.skin, 0.6), 0.22 * prof); ctx.lineWidth = S.px * 1.1;
    ctx.beginPath(); ctx.moveTo(lerp(B.x, M.x, 0.6), lerp(B.y, M.y, 0.6)); ctx.quadraticCurveTo(M.x, M.y, T.x, T.y); ctx.quadraticCurveTo(C.x, C.y + 0.002, base.x, base.y); ctx.stroke();
  }
  // nojo: rugas no nariz
  if (sneer > 0.3) {
    ctx.strokeStyle = rgba(sh, 0.4 * sneer); ctx.lineWidth = S.px;
    for (const k of [0.25, 0.45]) { const p = HC.surf(0, lerp(0.02, -0.08, k), zf * 0.02 + len * 0.3); ctx.beginPath(); ctx.moveTo(p.x - nwid * 0.6, p.y); ctx.quadraticCurveTo(p.x, p.y - 0.003, p.x + nwid * 0.6, p.y); ctx.stroke(); }
  }
  // filtro (sulco do lábio superior)
  if (S.detail > 0 && vis > 0.4) {
    for (const s of [-1, 1]) { const a = HC.surf(s * 0.05, -0.225, 0.04), b = HC.surf(s * 0.075, -0.285, 0.05); ctx.strokeStyle = rgba(s === away ? sh : lt, 0.14 * vis); ctx.lineWidth = S.px * 1.2; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  ctx.restore();
}

function drawMouth(S, HC, f, E) {
  const { ctx } = S;
  if (HC.cos < -0.05) return;
  const mw = 0.36 * (0.84 + 0.32 * f.mouthWidth) * (E.wide || 1) * ({ wide: 1.18, small: 0.82, thin: 1.02, heart: 0.9, full: 1.05 }[f.mouth] || 1);
  const lipsK = (0.7 + 0.8 * f.lips) * ({ full: 1.35, thin: 0.6, heart: 1.15, small: 0.95 }[f.mouth] || 1) * (S.D.fem > 0.6 ? 1.12 : 1);
  const my = -0.315;
  const smile = E.smile || 0, open = E.open || 0, asym = E.asym || 0;
  const cornerY = s => my + smile * 0.038 + (s > 0 ? asym * 0.03 : -asym * 0.008);
  const cornerX = () => mw * (1 + Math.max(0, smile) * 0.06);
  const upH = 0.032 * lipsK, loH = 0.046 * lipsK;
  const gap = open * 0.07;
  const zOff = 0.04;
  const L = HC.surf(-cornerX(-1), cornerY(-1), zOff * 0.5), R = HC.surf(cornerX(1), cornerY(1), zOff * 0.5);
  const top = HC.surf(0, my + upH - gap * 0.15, zOff + 0.02);
  const peakL = HC.surf(-mw * 0.3, my + upH * 1.1 - gap * 0.15, zOff + 0.02), peakR = HC.surf(mw * 0.3, my + upH * 1.1 - gap * 0.15, zOff + 0.02);
  const lineL = HC.surf(-mw * 0.5, my + smile * 0.012 - gap * 0.2, zOff + 0.03), lineR = HC.surf(mw * 0.5, my + smile * 0.012 - gap * 0.2 + asym * 0.01, zOff + 0.03);
  const lineC = HC.surf(0, my - gap * 0.25 - smile * 0.008, zOff + 0.035);
  const lowC = HC.surf(0, my - gap - loH, zOff + 0.035);
  const lowL = HC.surf(-mw * 0.45, my - gap * 0.85 - loH * 0.72 + smile * 0.012, zOff + 0.025), lowR = HC.surf(mw * 0.45, my - gap * 0.85 - loH * 0.72 + smile * 0.012, zOff + 0.025);
  const botLineC = HC.surf(0, my - gap * 0.85 - smile * 0.01, zOff + 0.035);
  const botLineL = HC.surf(-mw * 0.5, my - gap * 0.75 + smile * 0.012, zOff + 0.03), botLineR = HC.surf(mw * 0.5, my - gap * 0.75 + smile * 0.012, zOff + 0.03);
  const natural = mix(shade(S.skin, -0.18), '#b0505a', 0.42 + 0.1 * S.D.fem);
  const lipC = f.makeup.lipstick || f.lipColor || natural;
  const vis = clamp(HC.cos + 0.1, 0, 1);
  // boca aberta: interior, dentes, língua
  if (open > 0.06) {
    ctx.beginPath();
    ctx.moveTo(L.x, L.y);
    ctx.quadraticCurveTo(lineL.x, lineL.y, lineC.x, lineC.y); ctx.quadraticCurveTo(lineR.x, lineR.y, R.x, R.y);
    ctx.quadraticCurveTo(botLineR.x, botLineR.y, botLineC.x, botLineC.y); ctx.quadraticCurveTo(botLineL.x, botLineL.y, L.x, L.y);
    ctx.closePath();
    ctx.fillStyle = '#2a0c0e'; ctx.fill();
    ctx.save(); ctx.clip();
    if (E.teeth || open > 0.3) {
      const tH = Math.min(gap * 0.45, 0.022);
      ctx.fillStyle = '#ebe4da';
      ctx.beginPath(); ctx.moveTo(L.x, L.y - 0.01); ctx.lineTo(R.x, R.y - 0.01); ctx.lineTo(R.x, lineR.y + tH * 1.4); ctx.quadraticCurveTo(lineC.x, lineC.y + tH * 1.9, L.x, lineL.y + tH * 1.4); ctx.closePath(); ctx.fill();
      if (open > 0.35 && E.teeth) { ctx.beginPath(); ctx.moveTo(L.x, botLineL.y); ctx.quadraticCurveTo(botLineC.x, botLineC.y - tH * 1.2, R.x, botLineR.y); ctx.lineTo(R.x, R.y + 0.02); ctx.lineTo(L.x, L.y + 0.02); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(Math.min(L.x, R.x), lineC.y, Math.abs(R.x - L.x), tH * 0.5);
    }
    if (open > 0.3) { ctx.fillStyle = '#8a2a30'; ctx.beginPath(); ctx.ellipse(botLineC.x, botLineC.y - gap * HC.H * 0.2, Math.abs(R.x - L.x) * 0.3, gap * HC.H * 0.25, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  // lábio superior (mais escuro: virado para baixo)
  const upper = c => {
    c.beginPath();
    c.moveTo(L.x, L.y);
    c.quadraticCurveTo(lerp(L.x, peakL.x, 0.6), lerp(L.y, peakL.y, 0.9), peakL.x, peakL.y);
    c.quadraticCurveTo(lerp(peakL.x, top.x, 0.5), top.y - 0.001, top.x, top.y + upH * HC.H * 0.04);
    c.quadraticCurveTo(lerp(top.x, peakR.x, 0.5), top.y - 0.001, peakR.x, peakR.y);
    c.quadraticCurveTo(lerp(peakR.x, R.x, 0.4), lerp(peakR.y, R.y, 0.9), R.x, R.y);
    c.quadraticCurveTo(lineR.x, lineR.y, lineC.x, lineC.y);
    c.quadraticCurveTo(lineL.x, lineL.y, L.x, L.y);
    c.closePath();
  };
  upper(ctx);
  ctx.globalAlpha = 0.92 * vis;
  ctx.fillStyle = mix(shade(lipC, -0.22), S.skin, 0.18);
  ctx.fill();
  // lábio inferior (mais claro, com volume)
  const lower = c => {
    c.beginPath();
    c.moveTo(L.x, L.y);
    c.quadraticCurveTo(botLineL.x, botLineL.y, botLineC.x, botLineC.y);
    c.quadraticCurveTo(botLineR.x, botLineR.y, R.x, R.y);
    c.quadraticCurveTo(lowR.x, lowR.y, lowC.x, lowC.y);
    c.quadraticCurveTo(lowL.x, lowL.y, L.x, L.y);
    c.closePath();
  };
  lower(ctx);
  ctx.fillStyle = mix(lipC, S.skin, 0.12);
  ctx.fill();
  ctx.save(); ctx.clip();
  { const g = ctx.createLinearGradient(0, botLineC.y, 0, lowC.y); g.addColorStop(0, rgba(S.L.skinShadow, 0.25)); g.addColorStop(0.5, rgba(S.L.light, 0.12)); g.addColorStop(1, rgba(S.L.skinShadow, 0.12)); ctx.fillStyle = g; ctx.fillRect(Math.min(L.x, R.x) - 0.01, botLineC.y - 0.01, Math.abs(R.x - L.x) + 0.02, lowC.y - botLineC.y + 0.02); }
  ctx.restore();
  ctx.globalAlpha = 1;
  // borda do lábio superior (luz fina no "arco do cupido")
  if (S.detail > 0) { ctx.strokeStyle = rgba(S.L.light, 0.18 * vis); ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(peakL.x, peakL.y - 0.001); ctx.quadraticCurveTo(lerp(peakL.x, top.x, 0.5), top.y - 0.002, top.x, top.y); ctx.quadraticCurveTo(lerp(top.x, peakR.x, 0.5), top.y - 0.002, peakR.x, peakR.y - 0.001); ctx.stroke(); }
  // brilho do lábio inferior
  ctx.fillStyle = rgba('#ffffff', 0.2 * vis);
  ctx.beginPath(); ctx.ellipse(lerp(botLineC.x, lowC.x, 0.45) - 0.002, lerp(botLineC.y, lowC.y, 0.45), Math.abs(R.x - L.x) * 0.13, loH * HC.H * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  // sombra sob o lábio
  const g = ctx.createRadialGradient(lowC.x, lowC.y + HC.H * 0.024, 0, lowC.x, lowC.y + HC.H * 0.024, HC.W * 0.15);
  g.addColorStop(0, rgba(S.L.skinShadow, 0.32 * vis)); g.addColorStop(1, rgba(S.L.skinShadow, 0));
  ctx.fillStyle = g; ctx.save(); ctx.translate(lowC.x, lowC.y + HC.H * 0.024); ctx.scale(1, 0.4); ctx.beginPath(); ctx.arc(0, 0, HC.W * 0.15, 0, Math.PI * 2); ctx.restore(); ctx.fill();
  // linha da boca (escura no meio, some nos cantos)
  const gl = ctx.createLinearGradient(L.x, 0, R.x, 0);
  gl.addColorStop(0, 'rgba(42,12,14,0.35)'); gl.addColorStop(0.3, 'rgba(42,12,14,0.85)'); gl.addColorStop(0.7, 'rgba(42,12,14,0.85)'); gl.addColorStop(1, 'rgba(42,12,14,0.35)');
  ctx.strokeStyle = vis > 0.3 ? gl : rgba('#2a0c0e', 0.8 * vis); ctx.lineWidth = Math.max(S.px * 1.1, HC.H * 0.009); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo(lineL.x, lineL.y, lineC.x, lineC.y); ctx.quadraticCurveTo(lineR.x, lineR.y, R.x, R.y); ctx.stroke();
  // cantos (covinhas no sorriso)
  if (S.detail > 0) {
    ctx.strokeStyle = rgba(S.L.skinShadow, (Math.abs(smile) > 0.3 ? 0.35 : 0.18) * vis); ctx.lineWidth = S.px;
    for (const [p, s] of [[L, -1], [R, 1]]) { ctx.beginPath(); ctx.arc(p.x + s * 0.002, p.y, HC.H * 0.018, smile > 0 ? (s > 0 ? -1.2 : 1.9) : (s > 0 ? 0.6 : 2.0), smile > 0 ? (s > 0 ? 0.8 : 4.3) : (s > 0 ? 1.8 : 2.8)); ctx.stroke(); }
  }
}

function ageLines(S, HC, f, E) {
  const { ctx } = S;
  const age = S.D.age;
  if (S.detail < 1 || HC.cos < 0.1) return;
  ctx.lineCap = 'round';
  const a = clamp((age - 0.35) * 1.6 + (S.r.marks.includes('wrinkles') ? 0.5 : 0), 0, 1);
  // sulco nasolabial (aparece no sorriso também)
  const nl = Math.max(a * 0.8, (E.smile || 0) * 0.6, (E.sneer || 0) * 0.5);
  if (nl > 0.05) {
    ctx.strokeStyle = rgba(S.L.skinShadow, 0.32 * nl); ctx.lineWidth = S.px * 1.2;
    for (const s of [-1, 1]) {
      const a1 = HC.surf(s * 0.2, -0.17), a2 = HC.surf(s * 0.36, -0.25), a3 = HC.surf(s * 0.44, -0.33);
      if (a2.vis < 0.1) continue;
      ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.quadraticCurveTo(a2.x, a2.y, a3.x, a3.y); ctx.stroke();
    }
  }
  if (a > 0.3 || (E.brows || 0) > 0.6) {
    ctx.strokeStyle = rgba(S.L.skinShadow, 0.25 * Math.max(a, (E.brows || 0) - 0.4)); ctx.lineWidth = S.px;
    for (const y of [0.24, 0.29]) { const l = HC.surf(-0.4, y), m = HC.surf(0, y + 0.01), r = HC.surf(0.4, y); ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.quadraticCurveTo(m.x, m.y, r.x, r.y); ctx.stroke(); }
  }
  if (a > 0.45) {
    ctx.strokeStyle = rgba(S.L.skinShadow, 0.25 * a); ctx.lineWidth = S.px * 0.8;
    for (const s of [-1, 1]) { const p = HC.surf(s * 0.66, 0.0); if (p.vis < 0.2) continue; for (const k of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(p.x, p.y + k * 0.004); ctx.lineTo(p.x + s * 0.012 * Math.abs(HC.cos), p.y + k * 0.008); ctx.stroke(); } }
  }
  // franzir (raiva)
  if ((E.inner || 0) < -0.5) {
    ctx.strokeStyle = rgba(S.L.skinShadow, 0.4); ctx.lineWidth = S.px * 1.1;
    for (const s of [-1, 1]) { const p = HC.surf(s * 0.06, 0.1); ctx.beginPath(); ctx.moveTo(p.x, p.y - 0.006); ctx.lineTo(p.x + s * 0.002, p.y + 0.006); ctx.stroke(); }
  }
}

// ---------------------------------------------------------------- barba
const CLASSIC_FH = { stubble_light: 'stubble', handlebar: 'mustache', circle: 'goatee', soulpatch: 'goatee', beard_trim: 'short' };
function beardRegion(S, HC, kind) {
  // contorno da barba sobre o rosto (pontos de superfície) — lado esquerdo→direito
  const pts = [];
  const add = (x, y, z = 0.03) => { const p = HC.surf(x, y, z); pts.push(p); return p; };
  const full = { short: 1, full: 1, long: 1 }[kind];
  if (full || kind === 'muttonchops' || kind === 'chinstrap' || kind === 'stubble') {
    const jawL = kind === 'chinstrap' ? 0.03 : 0;
    add(-0.98, -0.02); add(-0.92, kind === 'muttonchops' ? -0.12 : -0.14);
    add(-0.62 - jawL, kind === 'chinstrap' ? -0.36 : -0.22); add(-0.42, -0.27);
    if (kind === 'muttonchops') { add(-0.6, -0.36); add(-0.85, -0.3); return pts; }
    if (kind === 'chinstrap') { add(-0.6, -0.4); add(-0.3, -0.46); add(0.3, -0.46); add(0.6, -0.4); add(0.62, -0.36); add(0.92, -0.14); add(0.98, -0.02); return pts; }
    add(-0.34, -0.25); add(0, -0.245); add(0.34, -0.25); add(0.42, -0.27); add(0.62, -0.22); add(0.92, -0.14); add(0.98, -0.02);
    return pts;
  }
  return pts;
}

function facialHair(S, HC) {
  const { ctx } = S;
  const kind = CLASSIC_FH[S.r.hair.facial] || S.r.hair.facial; // V7 (46): tipos novos → equivalente mais próximo
  if (!kind || kind === 'none') return;
  if (HC.cos < -0.4) return;
  const col = S.facialColor;
  const H = HC.H;
  ctx.save();
  const headClip = headPath(HC, 0.02);
  const mustache = (thick = 1) => {
    const pts = [HC.surf(-0.42, -0.3, 0.05), HC.surf(-0.2, -0.262, 0.07), HC.surf(0, -0.258, 0.08), HC.surf(0.2, -0.262, 0.07), HC.surf(0.42, -0.3, 0.05),
      HC.surf(0.38, -0.285 + 0.016 * thick, 0.05), HC.surf(0, -0.235 + 0.008 * thick, 0.09), HC.surf(-0.38, -0.285 + 0.016 * thick, 0.05)];
    if (pts.every(p => p.vis < 0)) return;
    ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.fillStyle = col; ctx.fill();
    hairStrokes(S, pts, col, 0.9);
  };
  const chin = (w = 0.3, low = -0.53) => {
    const pts = [HC.surf(-w, -0.37, 0.03), HC.surf(-w * 0.75, -0.47, 0.03), HC.surf(0, low, 0.03), HC.surf(w * 0.75, -0.47, 0.03), HC.surf(w, -0.37, 0.03), HC.surf(0, -0.36, 0.05)];
    ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.fillStyle = col; ctx.fill();
    hairStrokes(S, pts, col, 0.9);
  };
  if (kind === 'stubble') {
    headClip(ctx); ctx.clip();
    const rnd = S.randFixed(77);
    const n = 260 + S.detail * 260;
    for (let i = 0; i < n; i++) {
      const x = (rnd() * 2 - 1) * 0.98, y = -0.12 - rnd() * 0.4;
      // região: mandíbula, queixo e buço (evita bochecha alta e lábios)
      if (y > -0.2 && Math.abs(x) < 0.82) continue;
      if (y < -0.29 && y > -0.37 && Math.abs(x) < 0.34) continue;
      if (y > -0.27 && y < -0.24 + 0.0 && Math.abs(x) > 0.5) continue;
      const p = HC.surf(x, y, 0.02);
      if (p.vis < 0.05) continue;
      ctx.fillStyle = rgba(col, 0.16 + rnd() * 0.14);
      ctx.fillRect(p.x, p.y, H * 0.008, H * 0.008);
    }
    ctx.restore();
    return;
  }
  function mustacheShadow() { const pts = [HC.surf(-0.4, -0.3, 0.05), HC.surf(0, -0.25, 0.08), HC.surf(0.4, -0.3, 0.05), HC.surf(0, -0.29, 0.08)]; ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.fillStyle = rgba(col, 0.28); ctx.fill(); }
  if (kind === 'mustache') { mustache(1.2); ctx.restore(); return; }
  if (kind === 'goatee') { mustache(1); chin(0.32, -0.56); ctx.restore(); return; }
  if (kind === 'vandyke') { mustache(1); chin(0.22, -0.6); ctx.restore(); return; }
  // barba (curta/cheia/longa/costeletas/contorno)
  const pts = beardRegion(S, HC, kind);
  const vol = kind === 'full' ? 0.06 : kind === 'long' ? 0.07 : 0.02;
  const bottom = HC.outline(vol, -0.15, -1);
  const R = bottom.R.slice().reverse(), L = bottom.L;
  const lowY = Math.max(...R.map(p => p.y), ...L.map(p => p.y));
  const extra = kind === 'long' ? H * 0.42 : kind === 'full' ? H * 0.1 : H * 0.02;
  const swing = (S.hairSwing || 0) * H * 0.1;
  const rb = R[R.length - 1], lb = L[L.length - 1];
  const region = c => {
    c.beginPath();
    smoothPath(c, pts, false, 0.4, true);
    for (const p of R) c.lineTo(p.x, p.y);
    if (kind !== 'muttonchops' && kind !== 'chinstrap') {
      c.bezierCurveTo(rb.x, lowY + extra * 0.6, (rb.x + lb.x) / 2 + swing + (rb.x - lb.x) * 0.15, lowY + extra, (rb.x + lb.x) / 2 + swing, lowY + extra);
      c.bezierCurveTo((rb.x + lb.x) / 2 + swing - (rb.x - lb.x) * 0.15, lowY + extra, lb.x, lowY + extra * 0.6, lb.x, lb.y);
    }
    for (const p of L.slice().reverse()) c.lineTo(p.x, p.y);
    c.closePath();
  };
  if (kind !== 'long' && kind !== 'full') { headPath(HC, 0.03)(ctx); ctx.clip(); }
  // base com borda macia (filtro de desfoque quando disponível)
  const soft = S.pxInv * H * 0.025;
  if ('filter' in ctx) ctx.filter = `blur(${soft.toFixed(2)}px)`;
  region(ctx);
  ctx.fillStyle = rgba(col, 0.92);
  ctx.fill();
  if ('filter' in ctx) ctx.filter = 'none';
  ctx.save();
  region(ctx); ctx.clip();
  const b0 = { x0: Math.min(lb.x, rb.x) - 0.02, x1: Math.max(lb.x, rb.x) + 0.02 };
  cylShade(ctx, S, { x: (b0.x0 + b0.x1) / 2, y: pts[0].y }, { x: (b0.x0 + b0.x1) / 2, y: lowY + extra }, (b0.x1 - b0.x0) / 2, { k: 0.9 });
  // fios: traços curtos para baixo, escuros e claros
  {
    const rnd = S.randFixed(88);
    const bx = pts.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), x1: Math.max(a.x1, p.x), y0: Math.min(a.y0, p.y) }), { x0: 1e9, x1: -1e9, y0: 1e9 });
    const n = 70 + S.detail * 110;
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const x = lerp(bx.x0, bx.x1, rnd()), y = lerp(bx.y0, lowY + extra, rnd());
      const len = H * (0.025 + rnd() * 0.035) * (kind === 'long' ? 1.8 : 1);
      ctx.strokeStyle = rnd() < 0.55 ? rgba(shade(col, -0.5), 0.45) : rgba(shade(col, 0.38), 0.35);
      ctx.lineWidth = S.px * (0.7 + rnd() * 0.8);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + (rnd() - 0.5) * len * 0.4, y + len * 0.5, x + (rnd() - 0.5) * len * 0.3, y + len); ctx.stroke();
    }
  }
  ctx.restore();
  if (kind !== 'muttonchops' && kind !== 'chinstrap') mustache(1);
  // deixa a boca aparecendo
  if (kind !== 'muttonchops' && kind !== 'chinstrap' && HC.cos > 0.2) {
    const L2 = HC.surf(-0.3, -0.33, 0.06), R2 = HC.surf(0.3, -0.33, 0.06), Bm = HC.surf(0, -0.37, 0.07);
    ctx.fillStyle = mix(S.r.face.lipColor || mix(shade(S.skin, -0.12), '#a8484a', 0.35), S.skin, 0.25);
    ctx.beginPath(); ctx.moveTo(L2.x, L2.y); ctx.quadraticCurveTo(Bm.x, Bm.y + 0.004, R2.x, R2.y); ctx.quadraticCurveTo(Bm.x, Bm.y - 0.006, L2.x, L2.y); ctx.fill();
    ctx.strokeStyle = 'rgba(42,12,14,0.8)'; ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(L2.x, L2.y); ctx.quadraticCurveTo(Bm.x, Bm.y - 0.006, R2.x, R2.y); ctx.stroke();
  }
  ctx.restore();
}

/** Fios de pelo dentro de uma região (barba, bigode). */
export function hairStrokes(S, pts, col, k = 1) {
  const { ctx } = S;
  if (S.detail < 1) return;
  const b = pts.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), x1: Math.max(a.x1, p.x), y0: Math.min(a.y0, p.y), y1: Math.max(a.y1, p.y) }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });
  const rnd = S.rand;
  const n = Math.round(14 * k * (S.detail + 1));
  ctx.lineWidth = S.px * 0.8;
  for (let i = 0; i < n; i++) {
    const x = lerp(b.x0, b.x1, rnd()), y = lerp(b.y0, b.y1, rnd());
    ctx.strokeStyle = rnd() < 0.5 ? rgba(shade(col, 0.35), 0.35) : rgba(shade(col, -0.45), 0.4);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 0.004, y + 0.006 + rnd() * 0.006); ctx.stroke();
  }
}

// ---------------------------------------------------------------- marcas
function marksUnder(S, HC) {
  const { ctx, r } = S;
  const M = r.marks;
  if (r.face.freckles > 0.02 && HC.cos > 0.1) {
    const rnd = S.randFixed();
    // V8 G7 (fv 2): sardas menos densas e mais suaves (antes o pontilhado parecia ruído na pele)
    const v2 = r.face.fv === 2;
    const n = Math.round((10 + r.face.freckles * 40) * (v2 ? 0.45 : 1));
    for (let i = 0; i < n; i++) {
      const x = (rnd() - 0.5) * 1.3, y = -0.08 - rnd() * 0.12 + Math.abs(x) * 0.05;
      const p = HC.surf(x, y);
      if (p.vis < 0.2) continue;
      ctx.fillStyle = rgba(shade(S.skin, -0.35), (v2 ? 0.22 : 0.35) + rnd() * (v2 ? 0.2 : 0.3));
      ctx.beginPath(); ctx.arc(p.x, p.y, HC.H * (0.004 + rnd() * 0.004), 0, Math.PI * 2); ctx.fill();
    }
  }
  if (M.includes('vitiligo')) {
    const rnd = S.randFixed(7);
    for (let i = 0; i < 4; i++) { const p = HC.surf((rnd() - 0.5) * 1.4, 0.1 - rnd() * 0.45); if (p.vis < 0.2) continue; ctx.fillStyle = rgba(mix(S.skin, '#f4e2d4', 0.75), 0.85); ctx.beginPath(); ctx.ellipse(p.x, p.y, HC.W * (0.06 + rnd() * 0.08), HC.H * (0.04 + rnd() * 0.06), rnd() * 3, 0, Math.PI * 2); ctx.fill(); }
  }
  if (M.includes('burn')) {
    const p = HC.surf(-0.55, -0.1);
    if (p.vis > 0.1) { const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, HC.W * 0.3); g.addColorStop(0, rgba('#a8463c', 0.7)); g.addColorStop(0.6, rgba('#c86a5a', 0.45)); g.addColorStop(1, rgba('#c86a5a', 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, p.y, HC.W * 0.3, HC.H * 0.22, 0.3, 0, Math.PI * 2); ctx.fill(); }
  }
  if (M.includes('tat_face')) {
    ctx.strokeStyle = rgba(r.markColor, 0.85); ctx.lineWidth = Math.max(S.px, HC.H * 0.008);
    for (const s of [1]) { const a = HC.surf(s * 0.62, -0.02), b = HC.surf(s * 0.66, -0.2), c = HC.surf(s * 0.5, -0.3); if (b.vis > 0.1) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x + 0.006, b.y, c.x, c.y); ctx.stroke(); ctx.beginPath(); ctx.arc(b.x, b.y, HC.H * 0.02, 0, Math.PI * 2); ctx.stroke(); } }
  }
}
function marksOver(S, HC) {
  const { ctx, r } = S;
  const M = r.marks;
  const scar = (pts, w = 1) => {
    const P = pts.map(([x, y]) => HC.surf(x, y, 0.035));
    if (P.every(p => p.vis < 0.1)) return;
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(mix(S.skin, '#8a3a3a', 0.35), 0.8); ctx.lineWidth = Math.max(S.px * 1.4, HC.H * 0.016 * w);
    ctx.beginPath(); ctx.moveTo(P[0].x, P[0].y); for (const p of P.slice(1)) ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.strokeStyle = rgba(shade(S.skin, 0.25), 0.7); ctx.lineWidth = Math.max(S.px * 0.6, HC.H * 0.006 * w);
    ctx.beginPath(); ctx.moveTo(P[0].x, P[0].y); for (const p of P.slice(1)) ctx.lineTo(p.x, p.y); ctx.stroke();
  };
  if (M.includes('scar_eye_r')) scar([[-0.32, 0.17], [-0.42, 0.02], [-0.5, -0.16]]);
  if (M.includes('scar_eye_l')) scar([[0.32, 0.17], [0.42, 0.02], [0.5, -0.16]]);
  if (M.includes('scar_cheek')) scar([[-0.75, -0.08], [-0.45, -0.26]], 1.1);
  if (M.includes('scar_lip')) scar([[0.12, -0.24], [0.16, -0.36]], 0.8);
  if (M.includes('scar_nose')) scar([[-0.2, -0.06], [0.2, -0.1]], 0.9);
  if (M.includes('scar_forehead')) scar([[-0.1, 0.32], [0.25, 0.2]], 1);
  if (M.includes('stitches')) {
    scar([[0.55, 0.18], [0.7, -0.2]], 0.8);
    ctx.strokeStyle = 'rgba(30,20,20,0.85)'; ctx.lineWidth = S.px;
    for (let i = 0; i < 4; i++) { const p = HC.surf(lerp(0.55, 0.7, i / 3), lerp(0.18, -0.2, i / 3), 0.035); if (p.vis < 0.1) continue; ctx.beginPath(); ctx.moveTo(p.x - HC.W * 0.03, p.y - 0.002); ctx.lineTo(p.x + HC.W * 0.03, p.y + 0.002); ctx.stroke(); }
  }
  if (M.includes('mole')) { const p = HC.surf(0.38, -0.3, 0.035); if (p.vis > 0.1) { ctx.fillStyle = '#3a2218'; ctx.beginPath(); ctx.arc(p.x, p.y, HC.H * 0.009, 0, Math.PI * 2); ctx.fill(); } }
  if (M.includes('sigil')) {
    const p = HC.surf(0, 0.3, 0.03);
    if (p.vis > 0.1) {
      ctx.save();
      ctx.shadowColor = 'rgba(255,40,30,0.9)'; ctx.shadowBlur = 6 * S.pxInv * HC.H * 0.05;
      ctx.strokeStyle = 'rgba(255,60,40,0.95)'; ctx.lineWidth = Math.max(S.px * 1.2, HC.H * 0.01);
      const s = HC.H * 0.06;
      ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, Math.PI * 2); ctx.moveTo(p.x, p.y - s); ctx.lineTo(p.x, p.y + s); ctx.moveTo(p.x - s * 0.7, p.y - s * 0.3); ctx.lineTo(p.x + s * 0.7, p.y + s * 0.3); ctx.stroke();
      ctx.restore();
    }
  }
}
function exprExtras(S, HC, E) {
  const { ctx } = S;
  if (E.tears && HC.cos > 0.2 && S.r?.face?.fv === 2) {
    // V7 Z3 (fv 2): lágrima de verdade (gota azulada e grossa sob o olho) em vez de risco fino
    for (const s of [-1, 1]) {
      const a = HC.surf(s * 0.3, -0.07, 0.03);
      if (a.vis < 0.2) continue;
      const R = HC.H * 0.03 * (E.tears || 0.6);
      ctx.fillStyle = 'rgba(150,200,255,0.85)';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.bezierCurveTo(a.x + R, a.y + R * 1.2, a.x + R * 0.6, a.y + R * 4.5, a.x, a.y + R * 4.8); ctx.bezierCurveTo(a.x - R * 0.6, a.y + R * 4.5, a.x - R, a.y + R * 1.2, a.x, a.y); ctx.fill();
    }
  } else if (E.tears && HC.cos > 0.2) {
    for (const s of [-1, 1]) {
      const a = HC.surf(s * 0.3, -0.04, 0.03), b = HC.surf(s * 0.36, -0.22, 0.03);
      if (a.vis < 0.2) continue;
      ctx.strokeStyle = 'rgba(200,225,255,0.55)'; ctx.lineWidth = HC.H * 0.012;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(a.x + 0.002, (a.y + b.y) / 2, b.x, b.y); ctx.stroke();
    }
  }
  if (E.sweat && HC.cos > 0) {
    const p = HC.surf(0.55, 0.22, 0.04);
    if (p.vis > 0.1) {
      ctx.fillStyle = 'rgba(210,235,255,0.8)';
      ctx.beginPath(); ctx.moveTo(p.x, p.y - HC.H * 0.04); ctx.quadraticCurveTo(p.x + HC.H * 0.025, p.y + HC.H * 0.01, p.x, p.y + HC.H * 0.015); ctx.quadraticCurveTo(p.x - HC.H * 0.025, p.y + HC.H * 0.01, p.x, p.y - HC.H * 0.04); ctx.fill();
    }
  }
  if (E.dead && HC.cos > 0.2 && S.detail > 0) {
    const p = HC.surf(0, -0.1);
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, HC.W * 0.8);
    g.addColorStop(0, 'rgba(120,140,150,0.12)'); g.addColorStop(1, 'rgba(120,140,150,0)');
    ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = g; ctx.fillRect(p.x - HC.W, p.y - HC.H * 0.6, HC.W * 2, HC.H * 1.2); ctx.restore(); // V9 (3.3): só dentro da cabeça
  }
}

export { mix, shade, lum };
export { featureFrame, marksUnder, marksOver, exprExtras, beardRegion }; // V7 (46): usados pelo rosto toon
