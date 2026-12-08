// Corpo: geometria projetada (tronco por seções, membros como tubos contínuos com perfil muscular,
// mãos com dedos articulados, pés com calcanhar/planta/dedos) e pele pintada (sombreamento de forma,
// oclusão nas juntas, luz de recorte, anatomia sutil).
import { app, add3, sub3, sc3, sectionEdges, FINGERS } from '../rig.js';
import { clamp, lerp, mix, shade, rgba, deepen, smoothPath, roundedPoly, tubePath, cylShade, rimLight, outline, castShadow, norm, innerShadow, TOON } from './util.js';
import { headPath } from './head.js'; // V7 (46): sombra da cabeça no pescoço (toon)

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const nrm3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

// ---------------------------------------------------------------- geometria do tronco
/** Bordas na tela de um nível do tronco, com inflação (roupa) e ajuste de largura. */
export function levelEdges(S, i, inf = 0, hwMul = 1) {
  const L = S.J.levels[i];
  const D = S.D;
  let hw = L.hw * hwMul;
  if (L.t === 'crotch' || L.t === 'hips') hw = Math.max(hw, D.hipJX + D.thighW * (L.t === 'crotch' ? 0.5 : 0.3)); // V8 P-BODY (A2b): quadril menos largo que a coxa (sem canto no quadril)
  if (L.t === 'chest' || L.t === 'shoulder') hw *= 1 + S.breath * 0.012;
  const zf = L.zf * (L.t === 'chest' || L.t === 'bust' ? 1 + S.breath * 0.03 : 1);
  const th = S.theta - S.J.yawAt[i];
  const e = sectionEdges(S.pr, L.c, hw + inf, zf + inf, L.zb + inf, th);
  const front = add3(L.c, app(L.R, [0, 0, zf + inf]));
  const fp = S.pr(front);
  e.cx = fp.x; e.fy = fp.y; e.vis = Math.cos(th); e.th = th; e.c = L.c; e.R = L.R; e.hw = hw; e.zf = zf; e.zb = L.zb;
  return e;
}

/** Ponto 3D na superfície do tronco: nível i, u (-1..1 lateral, +1 = esquerda do personagem), lado (1 frente, -1 costas). */
export function torsoSurf(S, i, u, side = 1, inf = 0, dy = 0) {
  const L = S.J.levels[i];
  const z = (side > 0 ? L.zf : L.zb) * Math.sqrt(Math.max(0, 1 - u * u)) * side;
  const p = add3(L.c, app(L.R, [u * (L.hw + inf), dy, z + Math.sign(side) * inf]));
  const q = S.pr(p);
  const nrm = app(L.R, [u / Math.max(0.01, L.hw), 0, side * Math.sqrt(Math.max(0, 1 - u * u)) / Math.max(0.01, side > 0 ? L.zf : L.zb)]);
  q.vis = (nrm[0] * S.pr.sin + nrm[2] * S.pr.cos) / (Math.hypot(nrm[0], nrm[2]) || 1);
  return q;
}

/** Interpola um ponto de superfície entre dois níveis (a, b) por t. */
export function torsoSurfLerp(S, a, b, t, u, side = 1, inf = 0) {
  const A = torsoSurf(S, a, u, side, inf), B = torsoSurf(S, b, u, side, inf);
  return { x: lerp(A.x, B.x, t), y: lerp(A.y, B.y, t), vis: lerp(A.vis, B.vis, t) };
}

/** Contorno do tronco entre níveis [from..to]: { L:[pts], R:[pts], C:[centro frontal], vis:[] }. */
export function torsoOutline(S, from, to, inf = 0, opts = {}) {
  const Lp = [], Rp = [], Cp = [], V = [];
  for (let i = from; i <= to; i++) {
    const e = levelEdges(S, i, inf + (opts.infAt?.[S.J.levels[i].t] || 0), opts.hwMul?.[S.J.levels[i].t] || 1);
    Lp.push({ x: e.l, y: e.y }); Rp.push({ x: e.r, y: e.y }); Cp.push({ x: e.cx, y: e.fy }); V.push(e.vis);
  }
  return { L: Lp, R: Rp, C: Cp, V };
}

// ---------------------------------------------------------------- membros
/** Amostras 3D ao longo do braço (f: 0 ombro → 1 pulso) com meia-largura e bojos (bíceps na frente, tríceps atrás). */
export function armSamples(S, A) {
  if (A._smp) return A._smp;
  const D = S.D, mu = D.mu, fa = D.fa;
  const fu = D.upper / (D.upper + D.fore);
  const front = app(A.Ra, [0, 0, 1]);
  const ffront = app(A.Rf, [0, 0, 1]);
  const S0 = A.S;
  const at = f => (f <= fu ? lerp3(S0, A.E, f / fu) : lerp3(A.E, A.W, (f - fu) / (1 - fu)));
  const w = D.armW, fw = D.foreW;
  const g = (f, ww, b = 0, bb = 0, fr = front) => ({ f, p: at(f), w: ww, b, bb, fr });
  const sh = D.toon ? 0.86 : 1; // V7 (46): ombro menos "bufante" no toon
  A._smp = [
    g(0, w * (0.6 + 0.05 * mu) * sh),
    g(fu * 0.14, w * (0.6 + 0.07 * mu) * sh, w * 0.03),
    g(fu * 0.36, w * (0.5 + 0.04 * mu), w * (0.04 + 0.06 * mu), w * 0.05),
    g(fu * 0.6, w * 0.47, w * (0.05 + 0.12 * mu), w * (0.06 + 0.04 * mu)),
    g(fu * 0.84, w * 0.42, w * 0.05 * mu, w * 0.03),
    g(fu, fw * 0.5, 0, fw * 0.04),
    g(fu + (1 - fu) * 0.16, fw * (0.56 + 0.04 * mu + 0.04 * fa), fw * (0.06 + 0.06 * mu), 0, ffront),
    g(fu + (1 - fu) * 0.42, fw * 0.48, fw * 0.02, 0, ffront),
    g(fu + (1 - fu) * 0.75, lerp(fw * 0.42, D.wristW * 0.5, 0.55), 0, 0, ffront),
    g(1, D.wristW * 0.5, 0, 0, ffront),
  ];
  return A._smp;
}
export function legSamples(S, Lg) {
  if (Lg._smp) return Lg._smp;
  const D = S.D, mu = D.mu;
  const fk = D.thigh / (D.thigh + D.shin);
  const at = f => (f <= fk ? lerp3(Lg.H, Lg.K, f / fk) : lerp3(Lg.K, Lg.A, (f - fk) / (1 - fk)));
  const tfront = app(Lg.Rl, [0, 0, 1]);
  const sfront = app(Lg.Rs, [0, 0, 1]);
  const sout = app(Lg.Rl, [Lg.side, 0, 0]);
  const g = (f, w, b = 0, bb = 0, fr = tfront, extra = {}) => ({ f, p: at(f), w, b, bb, fr, ...extra });
  Lg._smp = [
    g(0, D.thighW * 0.53),
    g(fk * 0.22, D.thighW * 0.5, D.thighW * 0.03 * (0.3 + mu), D.thighW * 0.03, tfront, { out: sout, ob: D.thighW * 0.04 * D.fem }),
    g(fk * 0.55, D.thighW * 0.42, D.thighW * 0.05 * (0.4 + mu), D.thighW * 0.02),
    g(fk * 0.85, D.kneeW * 0.6, D.kneeW * 0.04, 0),
    g(fk, D.kneeW * 0.53, D.kneeW * 0.06, 0),
    g(fk + (1 - fk) * 0.1, D.kneeW * 0.5, 0, D.calfW * 0.05, sfront),
    g(fk + (1 - fk) * 0.3, D.calfW * 0.46, 0, D.calfW * (0.12 + 0.08 * mu), sfront),
    g(fk + (1 - fk) * 0.62, lerp(D.calfW * 0.38, D.ankleW * 0.5, 0.45), 0, D.calfW * 0.03, sfront),
    g(fk + (1 - fk) * 0.88, D.ankleW * 0.5, 0, 0, sfront),
    g(1, D.ankleW * 0.52, 0, 0, sfront),
  ];
  return Lg._smp;
}

/** Converte amostras 3D em pontos de tubo 2D (com bojo muscular do lado certo), no intervalo [f0, f1]. */
export function tubeFrom(S, samples, f0 = 0, f1 = 1, inf = 0, widthMul = 1) {
  const pr = S.pr;
  const pts = [];
  const interp = f => {
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i], b = samples[i + 1];
      if (f <= b.f || i === samples.length - 2) {
        const t = clamp((f - a.f) / Math.max(1e-6, b.f - a.f), 0, 1);
        return { f, p: lerp3(a.p, b.p, t), w: lerp(a.w, b.w, t), b: lerp(a.b || 0, b.b || 0, t), bb: lerp(a.bb || 0, b.bb || 0, t), fr: t < 0.5 ? a.fr : b.fr, out: a.out, ob: lerp(a.ob || 0, b.ob || 0, t) };
      }
    }
    return samples[samples.length - 1];
  };
  const list = [interp(f0), ...samples.filter(s => s.f > f0 + 1e-4 && s.f < f1 - 1e-4), interp(f1)];
  const P2 = list.map(s => pr(s.p));
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const a = P2[Math.max(0, i - 1)], b = P2[Math.min(P2.length - 1, i + 1)];
    const d = norm(b.x - a.x, b.y - a.y);
    const nx = -d.y, ny = d.x;
    const fr = pr.dir(s.fr);
    const dot = nx * fr.x + ny * fr.y;
    let l = s.w * widthMul + inf, r = s.w * widthMul + inf;
    if (s.b) { if (dot > 0) l += s.b * Math.abs(dot); else r += s.b * Math.abs(dot); }
    if (s.bb) { if (dot > 0) r += s.bb * Math.abs(dot); else l += s.bb * Math.abs(dot); }
    if (s.ob && s.out) { const o = pr.dir(s.out); const od = nx * o.x + ny * o.y; if (od > 0) l += s.ob * od; else r -= s.ob * od; }
    pts.push({ x: P2[i].x, y: P2[i].y, l, r, d: P2[i].d });
  }
  return pts;
}

/** Pinta um tubo (membro/manga/perna de calça) com sombreamento de forma. */
export function paintTube(S, pts, color, { skin = false, gloss = 0, k = 1, line = 1, rim = true, capStart = true, capEnd = true, after = null, occl = 1 } = {}) {
  const ctx = S.ctx;
  const build = c => { tubePath(c, pts, { capStart, capEnd }); };
  build(ctx);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const a0 = pts[0], a1 = pts[pts.length - 1];
  let hw = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { hw += (p.l + p.r) / 2; x0 = Math.min(x0, p.x - p.l - p.r); x1 = Math.max(x1, p.x + p.r + p.l); y0 = Math.min(y0, p.y - p.l - p.r); y1 = Math.max(y1, p.y + p.r + p.l); }
  hw /= pts.length;
  // sombreamento de forma pela corda do membro (um gradiente só: sem emendas no joelho/cotovelo)
  // V8 P-PIPE: no toon a linha dura da sombra segue UMA corda; num membro dobrado (cotovelo no galope/corrida) ela cortava o antebraço em diagonal e deixava uma faixa
  // clara. Membro bem dobrado: um gradiente por metade, cada um recortado no plano da junta (bissetriz).
  const mid = pts[pts.length >> 1];
  const d1x = mid.x - a0.x, d1y = mid.y - a0.y, d2x = a1.x - mid.x, d2y = a1.y - mid.y, l1 = Math.hypot(d1x, d1y), l2 = Math.hypot(d2x, d2y);
  if (S.toon && pts.length >= 4 && l1 > hw * 0.5 && l2 > hw * 0.5 && (d1x * d2x + d1y * d2y) / (l1 * l2) < 0.94) {
    let bx = d1x / l1 + d2x / l2, by = d1y / l1 + d2y / l2; const bl = Math.hypot(bx, by) || 1; bx /= bl; by /= bl; // bissetriz (direção ao longo do membro)
    const nx = -by, ny = bx, BIG = (x1 - x0 + y1 - y0) * 2 + 1;
    for (const half of [0, 1]) {
      ctx.save();
      const sgn = half ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(mid.x + nx * BIG, mid.y + ny * BIG); ctx.lineTo(mid.x - nx * BIG, mid.y - ny * BIG);
      ctx.lineTo(mid.x - nx * BIG + bx * sgn * BIG, mid.y - ny * BIG + by * sgn * BIG); ctx.lineTo(mid.x + nx * BIG + bx * sgn * BIG, mid.y + ny * BIG + by * sgn * BIG);
      ctx.closePath(); ctx.clip();
      if (half) cylShade(ctx, S, mid, a1, hw, { skin, gloss, k: k * 0.8 }); else cylShade(ctx, S, a0, mid, hw, { skin, gloss, k: k * 0.8 });
      ctx.restore();
    }
  } else
  if (Math.hypot(a1.x - a0.x, a1.y - a0.y) > hw * 0.5) cylShade(ctx, S, a0, a1, hw, { skin, gloss, k: k * 0.8 });
  else cylShade(ctx, S, { x: (x0 + x1) / 2, y: y0 }, { x: (x0 + x1) / 2, y: y1 }, (x1 - x0) / 2, { skin, gloss, k: k * 0.8 });
  ctx.restore();
  if (occl > 0) innerShadow(ctx, S, build, { x0, x1, y0, y1 }, { blur: hw * 0.8, alpha: (skin ? 0.3 : 0.38) * S.L.contrast * k * occl, dx: -hw * 0.34, dy: hw * 0.1, color: skin ? S.L.skinShadow : S.L.shadow });
  ctx.save();
  build(ctx);
  ctx.clip();
  if (skin && S.skinFx) S.skinFx(ctx, { x0, x1, y0, y1 }); // V5: escamas/penas/pelo da raça
  if (after) after(ctx);
  if (rim) {
    build(ctx);
    rimLight(ctx, S, x0, x1, S.rimW, 0.9);
  }
  ctx.restore();
  if (line) { build(ctx); outline(ctx, S, color, line); }
}

// ---------------------------------------------------------------- pescoço
export function drawNeck(S) {
  const { ctx, D, J, pr } = S;
  const base = add3(J.neckBase, app(J.Rn, [0, -0.012, -0.002]));
  const top = add3(J.neckTop, app(J.Rh, [0, D.headH * 0.12, 0.0]));
  const a = pr(base), b = pr(top), m = pr(lerp3(base, top, 0.5));
  const w = D.neckW / 2;
  // a garganta fica à frente; a nuca atrás: alarga levemente na base (trapézio)
  const pts = [{ x: a.x, y: a.y + 0.006, l: w * 1.18, r: w * 1.18 }, { x: m.x, y: m.y, l: w * 0.98, r: w * 0.98 }, { x: b.x, y: b.y, l: w * 0.94, r: w * 0.94 }];
  paintTube(S, pts, S.skin, { skin: true, occl: 0.7, after: c => {
    // V7 (46): toon — sombra da cabeça no pescoço com borda dura (a própria silhueta da cabeça, deslocada para baixo)
    if (S.toon && S.HC) {
      c.save(); c.globalCompositeOperation = 'multiply';
      c.translate(D.headW * 0.04, D.headH * 0.075);
      headPath(S.HC)(c);
      c.fillStyle = rgba(TOON.skinShade, 0.95); c.fill();
      c.restore();
      return;
    }
    // sombra do queixo/cabeça no pescoço (oclusão forte e macia)
    const chin = pr(add3(J.head, app(J.Rh, [0, -D.headH * 0.42, D.headD * 0.18])));
    const g = c.createRadialGradient(chin.x, chin.y + D.headH * 0.05, 0, chin.x, chin.y + D.headH * 0.05, D.headW * 0.75);
    g.addColorStop(0, rgba(S.L.skinShadow, 0.62 * S.L.contrast));
    g.addColorStop(0.55, rgba(S.L.skinShadow, 0.3 * S.L.contrast));
    g.addColorStop(1, rgba(S.L.skinShadow, 0));
    c.fillStyle = g;
    c.fillRect(chin.x - D.headW, chin.y - D.headH * 0.3, D.headW * 2, D.headH * 1.4);
    // esternocleidomastoideo / pomo de adão (de frente)
    const vis = Math.cos(S.theta - S.J.yawAt[0]);
    if (S.detail > 0 && vis > 0.2) {
      c.strokeStyle = rgba(S.L.skinShadow, 0.2 * vis);
      c.lineWidth = S.px * 1.3;
      for (const s of [-1, 1]) { const p0 = pr(add3(top, app(J.Rh, [s * w * 0.7, -0.004, -w * 0.2]))), p1 = pr(add3(base, app(J.Rn, [s * w * 0.18, 0.004, w * 0.9]))); c.beginPath(); c.moveTo(p0.x, p0.y); c.quadraticCurveTo(lerp(p0.x, p1.x, 0.5) + s * w * 0.15 * pr.cos, lerp(p0.y, p1.y, 0.5), p1.x, p1.y); c.stroke(); }
      if (D.fem < 0.5 && S.detail > 1) { const ad = pr(add3(lerp3(base, top, 0.55), app(J.Rn, [0, 0, w * 0.95]))); c.fillStyle = rgba(S.L.light, 0.13 * vis); c.beginPath(); c.ellipse(ad.x, ad.y, w * 0.16, w * 0.24, 0, 0, Math.PI * 2); c.fill(); }
      // fúrcula
      const fn = pr(add3(base, app(J.Rn, [0, 0.004, w * 0.92])));
      c.fillStyle = rgba(S.L.skinShadow, 0.22 * vis); c.beginPath(); c.ellipse(fn.x, fn.y, w * 0.22, w * 0.12, 0, 0, Math.PI * 2); c.fill();
    }
    const back = -Math.cos(S.theta - S.J.yawAt[0]);
    if (S.detail > 0 && back > 0.3) {
      // nuca: sulco central
      c.strokeStyle = rgba(S.L.skinShadow, 0.18 * back); c.lineWidth = S.px * 1.4;
      c.beginPath(); c.moveTo(m.x, m.y - (m.y - b.y) * 0.4); c.lineTo(a.x, a.y); c.stroke();
    }
  } });
}

// ---------------------------------------------------------------- tronco (pele)
/**
 * Fundo da pelve: de frente/costas as coxas saem dos lados (contorno em "V" invertido até o gancho);
 * de perfil fica a curva do glúteo/virilha. o: contorno com o nível do gancho por último (V = visibilidades).
 */
export function pelvisBottom(o) {
  const { L, R, V } = o;
  const n = L.length;
  const lc = L[n - 1], rc = R[n - 1];
  const f = 0.62 * Math.abs(V?.[n - 1] ?? 1);
  const cx = (lc.x + rc.x) / 2, cy = Math.max(lc.y, rc.y);
  const w = rc.x - lc.x;
  return { l9: { x: lerp(lc.x, cx, f), y: lc.y + w * 0.02 * (1 - f) }, C: { x: cx, y: cy + w * (0.03 + 0.06 * (1 - f)) }, r9: { x: lerp(rc.x, cx, f), y: rc.y + w * 0.02 * (1 - f) } };
}
/**
 * V8 P-BODY (A2b): trecho de Catmull-Rom i0 -> i1 de uma lista, usando os vizinhos REAIS da lista inteira como tangentes
 * (smoothPath com a lista cortada gira a tangente da ponta e cria o "bico" no quadril). Continua o caminho (sem moveTo).
 */
export function smoothSeg(c, pts, i0, i1, tension = 0.5) {
  const n = pts.length, k = tension / 3;
  const P = i => pts[clamp(i, 0, n - 1)];
  for (let i = i0; i < i1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    c.bezierCurveTo(p1.x + (p2.x - p0.x) * k, p1.y + (p2.y - p0.y) * k, p2.x - (p3.x - p1.x) * k, p2.y - (p3.y - p1.y) * k, p2.x, p2.y);
  }
}
/** Lado esquerdo do tronco/calça até o quadril (nível n-2), com a tangente do quadril vinda do gancho (n-1). */
export function sideToHip(c, L) { smoothSeg(c, L, 0, L.length - 2); }
/** Lado direito subindo do quadril (n-2) até o topo; o gancho (n-1) só entra como vizinho da tangente. */
export function sideFromHip(c, R) { smoothSeg(c, R.slice().reverse(), 1, R.length - 1); }
/**
 * Desenha (continuando o caminho) do quadril esquerdo, pelo gancho, até o quadril direito. V8 P-BODY (A2b): curva Bézier
 * contínua (G1/C1) com os trechos que chegam e saem (tangentes de Catmull-Rom do contorno inteiro) e fundo arredondado:
 * sem vértice agudo no glúteo no perfil nem no 3/4.
 */
export function pelvisCurve(c, o) {
  const n = o.L.length;
  const { l9, C, r9 } = pelvisBottom(o);
  const lh = o.L[n - 2], rh = o.R[n - 2];
  const lp = o.L[n - 3] || lh, rp = o.R[n - 3] || rh, lc = o.L[n - 1], rc = o.R[n - 1];
  const P = [lp, lh, l9, C, r9, rh, rp];
  const kk = 0.36;
  for (let i = 1; i < 5; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    const t1 = i === 1 ? { x: lc.x - lp.x, y: lc.y - lp.y } : { x: p2.x - p0.x, y: p2.y - p0.y };
    const t2 = i === 4 ? { x: rp.x - rc.x, y: rp.y - rc.y } : { x: p3.x - p1.x, y: p3.y - p1.y };
    const d = Math.hypot(p2.x - p1.x, p2.y - p1.y), l1 = Math.hypot(t1.x, t1.y) || 1, l2 = Math.hypot(t2.x, t2.y) || 1; // alavancas proporcionais ao trecho (curva redonda, sem canto)
    c.bezierCurveTo(p1.x + t1.x / l1 * d * kk, p1.y + t1.y / l1 * d * kk, p2.x - t2.x / l2 * d * kk, p2.y - t2.y / l2 * d * kk, p2.x, p2.y);
  }
}
export function torsoPathFrom(o, bottom = 'crotch') {
  return c => {
    const { L, R } = o;
    c.beginPath();
    c.moveTo(L[0].x, L[0].y);
    if (bottom === 'crotch' && L.length > 3) {
      const n = L.length;
      sideToHip(c, L); // V8 P-BODY (A2b)
      pelvisCurve(c, o);
      sideFromHip(c, R);
      const lt = L[0], rt = R[0];
      c.quadraticCurveTo((lt.x + rt.x) / 2, Math.min(lt.y, rt.y) - (rt.x - lt.x) * 0.08, lt.x, lt.y);
      c.closePath();
      return;
    }
    smoothPath(c, L, false, 0.5, false);
    const lb = L[L.length - 1], rb = R[R.length - 1];
    if (bottom === 'crotch') {
      const my = Math.max(lb.y, rb.y) + (rb.x - lb.x) * 0.12;
      c.quadraticCurveTo(lerp(lb.x, rb.x, 0.25), my, (lb.x + rb.x) / 2, my);
      c.quadraticCurveTo(lerp(lb.x, rb.x, 0.75), my, rb.x, rb.y);
    } else if (bottom === 'flat') {
      c.quadraticCurveTo((lb.x + rb.x) / 2, Math.max(lb.y, rb.y) + (rb.x - lb.x) * 0.06, rb.x, rb.y);
    } else c.lineTo(rb.x, rb.y);
    const Rr = R.slice().reverse();
    smoothPath(c, Rr, false, 0.5, false);
    // ombros/pescoço: arco por cima
    const lt = L[0], rt = R[0];
    c.quadraticCurveTo((lt.x + rt.x) / 2, Math.min(lt.y, rt.y) - (rt.x - lt.x) * 0.08, lt.x, lt.y);
    c.closePath();
  };
}

/**
 * V8 P-BODY (A1, emenda do pescoço): contorno ABERTO do tronco (do nível 0 esquerdo, pela lateral e pelo gancho, até o nível 0 direito)
 * SEM a aresta de cima — a base do pescoço (onde a pele continua) não pode ganhar traço, sombra de borda nem luz de recorte.
 * lift > 0 fecha o caminho bem acima do pescoço (só para a sombra interna não escurecer a base do pescoço).
 */
export function torsoOpenPath(o, lift = 0) {
  return c => {
    const { L, R } = o;
    const n = L.length;
    c.beginPath();
    c.moveTo(L[0].x, L[0].y);
    sideToHip(c, L);
    pelvisCurve(c, o);
    sideFromHip(c, R);
    if (lift) { c.lineTo(R[0].x, R[0].y - lift); c.lineTo(L[0].x, L[0].y - lift); c.closePath(); }
  };
}

export function drawTorsoSkin(S) {
  const { ctx } = S;
  const o = torsoOutline(S, 0, S.J.levels.length - 1, 0);
  const build = torsoPathFrom(o, 'crotch');
  const open = torsoOpenPath(o); // V8 P-BODY: sem a aresta de cima (base do pescoço)
  build(ctx);
  ctx.fillStyle = S.skin;
  ctx.fill();
  ctx.save();
  ctx.clip();
  shadeTorso(S, o, true);
  { const bx = { x0: Math.min(...o.L.map(p => p.x)), x1: Math.max(...o.R.map(p => p.x)), y0: o.L[0].y - 0.2, y1: o.L[o.L.length - 1].y }; const bw = bx.x1 - bx.x0; innerShadow(ctx, S, torsoOpenPath(o, 0.12), bx, { blur: bw * 0.18, alpha: 0.32 * S.L.contrast, dx: -bw * 0.07, dy: bw * 0.02, color: S.L.skinShadow }); }
  anatomy(S);
  if (S.skinFx) S.skinFx(ctx, { x0: Math.min(...o.L.map(p => p.x)) - 0.02, x1: Math.max(...o.R.map(p => p.x)) + 0.02, y0: o.L[0].y - 0.04, y1: o.L[o.L.length - 1].y + 0.06 });
  open(ctx);
  rimLight(ctx, S, Math.min(...o.L.map(p => p.x)), Math.max(...o.R.map(p => p.x)), S.rimW);
  ctx.restore();
  open(ctx);
  outline(ctx, S, S.skin);
  return o;
}

/** Sombreamento genérico do tronco (pele ou roupa). */
export function shadeTorso(S, o, skin = false, k = 1, gloss = 0) {
  const ctx = S.ctx;
  const top = o.L[0].y, bot = o.L[o.L.length - 1].y;
  const xl = Math.min(...o.L.map(p => p.x)), xr = Math.max(...o.R.map(p => p.x));
  const cx = (xl + xr) / 2;
  cylShade(ctx, S, { x: cx, y: top }, { x: cx, y: bot }, (xr - xl) / 2, { skin, k: k * 0.95, gloss });
  // luz de cima (ombros) e oclusão embaixo
  const g = ctx.createLinearGradient(0, top, 0, bot);
  const sh = skin ? S.L.skinShadow : S.L.shadow;
  g.addColorStop(0, rgba(S.L.light, 0.1 * k));
  g.addColorStop(0.3, rgba(S.L.light, 0));
  g.addColorStop(0.75, rgba(sh, 0.06 * k));
  g.addColorStop(1, rgba(sh, 0.3 * k));
  ctx.fillStyle = g;
  ctx.fillRect(xl - 0.05, top - 0.05, xr - xl + 0.1, bot - top + 0.1);
  const D = S.D;
  // peitoral / seios: luz em cima, sombra embaixo (volume)
  if (D.breasts > 0.08 || D.mu > 0.4) {
    for (const u of [-0.44, 0.44]) {
      const p = torsoSurf(S, 3, u, 1);
      if (p.vis < 0.05) continue;
      const r = (0.024 + D.breasts * 0.036 + D.mu * 0.012) * (0.6 + 0.4 * p.vis);
      const q = torsoSurf(S, 4, u * 0.95, 1);
      const gg = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.25, r * 0.1, q.x, q.y - r * 0.15, r * 1.3);
      gg.addColorStop(0, rgba(S.L.light, 0.16 * k * p.vis));
      gg.addColorStop(0.55, rgba(sh, 0));
      gg.addColorStop(0.84, rgba(sh, (D.breasts > 0.2 ? 0.2 : 0.12) * k * p.vis));
      gg.addColorStop(1, rgba(sh, 0));
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.ellipse(q.x, q.y - r * 0.2, r * 1.35, r * 1.2, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // lado que vira para longe da luz (sombra de forma macia na lateral do tronco)
  const side = o.R;
  const g2 = ctx.createLinearGradient(xr - (xr - xl) * 0.32, 0, xr, 0);
  g2.addColorStop(0, rgba(sh, 0)); g2.addColorStop(1, rgba(sh, 0.18 * k * S.L.contrast));
  ctx.fillStyle = g2; ctx.fillRect(xr - (xr - xl) * 0.32, top - 0.05, (xr - xl) * 0.32 + 0.01, bot - top + 0.1);
  void side;
}

/** Traço macio (falso desfoque com 3 passadas): sulcos e dobras da pele sem cara de linha desenhada. */
function soft(ctx, S, path, color, alpha, width) {
  for (const [wm, am] of [[3.2, 0.22], [1.9, 0.4], [1, 0.7]]) { path(); ctx.strokeStyle = rgba(color, alpha * am); ctx.lineWidth = width * wm; ctx.stroke(); }
}
/** Anatomia sutil da pele (clavículas, peitoral, abdômen, umbigo, coluna, escápulas) — só sombra/luz macias. */
function anatomy(S) {
  const { ctx, D } = S;
  if (S.detail < 1) return;
  const sh = S.L.skinShadow, lt = S.L.light;
  const W = S.px * 1.4;
  ctx.lineCap = 'round';
  const front = torsoSurf(S, 3, 0, 1);
  if (front.vis > 0.15) {
    const v = front.vis;
    // clavículas: luz em cima, sombra embaixo
    for (const s of [-1, 1]) {
      // quase horizontais: da fúrcula (ponto mais baixo) subindo levemente até o ombro
      const a = torsoSurf(S, 2, s * 0.1, 1, 0, 0.002), m = torsoSurf(S, 2, s * 0.45, 1, 0, 0.003), b = torsoSurf(S, 2, s * 0.84, 1, 0, 0.011);
      if (a.vis > 0 && b.vis > -0.2) {
        soft(ctx, S, () => { ctx.beginPath(); ctx.moveTo(a.x, a.y + 0.005); ctx.quadraticCurveTo(m.x, m.y + 0.007, b.x, b.y + 0.004); }, sh, 0.1 * v, W);
        soft(ctx, S, () => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(m.x, m.y + 0.002, b.x, b.y - 0.001); }, lt, 0.08 * v, W);
      }
    }
    if (D.breasts < 0.12) {
      // peitoral: sombra macia embaixo, luz em cima
      const m = 0.4 + D.mu;
      for (const s of [-1, 1]) {
        const a = torsoSurf(S, 4, s * 0.06, 1, 0, -0.004), mm = torsoSurf(S, 4, s * 0.55, 1, 0, 0.012), b = torsoSurf(S, 3, s * 0.92, 1);
        if (mm.vis <= 0) continue;
        soft(ctx, S, () => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mm.x, mm.y, b.x, b.y); }, sh, 0.085 * m * v, W * (1.6 + D.mu));
        const hi = torsoSurf(S, 3, s * 0.42, 1, 0, 0.012);
        const g = ctx.createRadialGradient(hi.x, hi.y, 0, hi.x, hi.y, 0.04);
        g.addColorStop(0, rgba(lt, 0.1 * m * v)); g.addColorStop(1, rgba(lt, 0));
        ctx.fillStyle = g; ctx.fillRect(hi.x - 0.04, hi.y - 0.04, 0.08, 0.08);
      }
      const s0 = torsoSurf(S, 2, 0, 1), s1 = torsoSurf(S, 4, 0, 1);
      soft(ctx, S, () => { ctx.beginPath(); ctx.moveTo(s0.x, s0.y + 0.012); ctx.lineTo(s1.x, s1.y); }, sh, 0.08 * v, W);
    } else {
      const a = torsoSurf(S, 3, 0, 1, 0, 0.01), b = torsoSurf(S, 4, 0, 1);
      soft(ctx, S, () => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }, sh, 0.18 * v * D.breasts, W);
    }
    // abdômen (só em corpos musculosos e magros)
    if (D.mu > 0.42 && D.fa < 0.45) {
      const a = (D.mu - 0.42) * 1.8 * (1 - D.fa * 2) * v;
      const top = torsoSurf(S, 5, 0, 1), bot = torsoSurf(S, 7, 0, 1, 0, 0.01);
      soft(ctx, S, () => { ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bot.x, bot.y); }, sh, 0.12 * a, W);
      for (const t of [0.25, 0.6]) {
        const l = torsoSurfLerp(S, 5, 7, t, -0.32, 1), r = torsoSurfLerp(S, 5, 7, t, 0.32, 1);
        soft(ctx, S, () => { ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.quadraticCurveTo((l.x + r.x) / 2, (l.y + r.y) / 2 + 0.005, r.x, r.y); }, sh, 0.09 * a, W);
      }
      // oblíquos / cinturão de Adônis
      for (const s of [-1, 1]) { const p0 = torsoSurf(S, 7, s * 0.72, 1), p1 = torsoSurf(S, 9, s * 0.18, 1); if (p0.vis > 0.1) soft(ctx, S, () => { ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.quadraticCurveTo(lerp(p0.x, p1.x, 0.3), lerp(p0.y, p1.y, 0.7), p1.x, p1.y); }, sh, 0.1 * a, W); }
    }
    // umbigo
    const nb = torsoSurf(S, 7, 0, 1, 0, 0.012);
    if (nb.vis > 0.2) { ctx.fillStyle = rgba(sh, 0.42 * nb.vis); ctx.beginPath(); ctx.ellipse(nb.x, nb.y, 0.0032 * nb.vis, 0.005, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = rgba(lt, 0.14 * nb.vis); ctx.beginPath(); ctx.ellipse(nb.x, nb.y + 0.004, 0.004 * nb.vis, 0.002, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  const back = torsoSurf(S, 4, 0, -1);
  if (back.vis > 0.2) {
    const v = back.vis;
    // sulco da coluna (mais fundo na lombar)
    const a = torsoSurf(S, 1, 0, -1), m = torsoSurf(S, 5, 0, -1), b = torsoSurf(S, 8, 0, -1);
    soft(ctx, S, () => { ctx.beginPath(); ctx.moveTo(a.x, a.y + 0.01); ctx.quadraticCurveTo(m.x, m.y, b.x, b.y); }, sh, 0.14 * v, W);
    // borda interna das escápulas e volume dos dorsais
    for (const s of [-1, 1]) {
      const p0 = torsoSurf(S, 2, s * 0.32, -1), p1 = torsoSurf(S, 3, s * 0.3, -1, 0, 0.01), p2 = torsoSurf(S, 4, s * 0.48, -1, 0, 0.008);
      if (p1.vis < 0.1) continue;
      soft(ctx, S, () => { ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y); }, sh, 0.12 * v * (0.6 + D.mu), W);
      const hi = torsoSurf(S, 3, s * 0.55, -1, 0, -0.006);
      const g = ctx.createRadialGradient(hi.x, hi.y, 0, hi.x, hi.y, 0.035);
      g.addColorStop(0, rgba(lt, 0.09 * v)); g.addColorStop(1, rgba(lt, 0));
      ctx.fillStyle = g; ctx.fillRect(hi.x - 0.035, hi.y - 0.035, 0.07, 0.07);
    }
    // covinhas lombares
    for (const s of [-1, 1]) { const p = torsoSurf(S, 8, s * 0.3, -1); if (p.vis > 0.2) { const g = ctx.createRadialGradient(p.x, p.y - 0.006, 0, p.x, p.y - 0.006, 0.008); g.addColorStop(0, rgba(sh, 0.2 * v)); g.addColorStop(1, rgba(sh, 0)); ctx.fillStyle = g; ctx.fillRect(p.x - 0.01, p.y - 0.016, 0.02, 0.02); } }
  }
}

// ---------------------------------------------------------------- mãos com dedos
/**
 * Geometria 3D da mão: palma (caixa) e dedos/polegar articulados conforme curl/spread/thumb.
 * Referencial da mão (Rw): dedos para -y, polegar para +z, palma voltada para -side em x.
 */
export function handGeom(S, A) {
  if (A._hand) return A._hand;
  const D = S.D, s = A.side, R = A.Rw;
  const H = D.hand, pl = D.palmL, pw = D.palmW, th = pw * 0.42;
  const W = A.W;
  const P = v => add3(W, app(R, v));
  const palmN = [-s, 0, 0];
  const curl = clamp(A.curl ?? 0.3, 0, 1), spread = clamp(A.spread ?? 0.1, 0, 1), thumb = clamp(A.thumb ?? 0.3, 0, 1);
  const fingers = [];
  // V7 (46, C3b): no toon os dedos ficam mais finos e mais separados (antes se fundiam num bloco); sem arma na mão
  // o punho abre um pouco. A âncora da mão (punho W, ponta T = W + D.hand) não muda.
  const toon = !!S.toon, relaxed = toon && !A.hole && !A.point && !A.claw;
  // mão com arma/ferramenta (aperto) mantém quase o espaçamento antigo, para não ficar com vãos na empunhadura
  const spreadK = relaxed ? 1.32 : (toon ? 1.12 : 1.02), fwK = relaxed ? 0.8 : (toon ? 0.9 : 1);
  FINGERS.forEach((F, i) => {
    let c = relaxed ? curl * 0.8 : curl;
    if (A.point && i === 0) c = 0.02;
    const knuck = [s * th * 0.08, -pl * (1 - 0.1 * Math.abs(F.at - 0.08) * 2), F.at * pw * spreadK];
    const len = F.len * H * (1 - 0.02 * i);
    const segs = [0.46, 0.3, 0.24].map(k => k * len);
    const sa = (F.spread * 0.9 + 0.04) * spread * (A.claw ? 1.3 : 1) + F.spread * 0.15;
    let dir0 = [0, -Math.cos(sa), Math.sin(sa)];
    const ang = A.claw ? [c * 0.35, c * 1.9, c * 1.5] : A.hole ? [c * 1.15, c * 1.6, c * 1.0] : [c * 1.5, c * 1.75, c * 1.2];
    const pts = [P(knuck)];
    let cur = knuck, tot = 0;
    for (let j = 0; j < 3; j++) {
      tot += ang[j];
      const d = [dir0[0] * Math.cos(tot) + palmN[0] * Math.sin(tot), dir0[1] * Math.cos(tot), dir0[2] * Math.cos(tot)];
      cur = add3(cur, sc3(d, segs[j]));
      pts.push(P(cur));
    }
    fingers.push({ pts, w: D.fingerW * F.w * fwK, k: F.k, curl: c });
  });
  // polegar: base perto do pulso, do lado +z; "thumb" aproxima-o da palma (oposição)
  const tb = [-s * th * 0.25, -pl * 0.22, pw * 0.42];
  const open = nrm3([-s * 0.25, -0.72, 0.6]); // V8 P-BODY (4.1c): polegar relaxado desce junto ao indicador (antes saía quase reto para a frente: "palito" de perfil)
  const opp = nrm3([-s * 0.85, -0.45, -0.2]);
  let td = nrm3(lerp3(open, opp, thumb * 0.8));
  const tl = H * 0.45;
  const tsegs = [0.42, 0.32, 0.26].map(k => k * tl);
  const tpts = [P(tb)];
  let cur = tb;
  for (let j = 0; j < 3; j++) {
    const bend = j === 0 ? 0 : thumb * (j === 1 ? 0.5 : 0.7) + curl * 0.15 + (j === 1 ? 0.2 : 0.3); // curva natural das falanges
    td = nrm3(lerp3(td, [-s, -0.2, -0.3], clamp(bend, 0, 0.9) * 0.5));
    cur = add3(cur, sc3(td, tsegs[j]));
    tpts.push(P(cur));
  }
  const thumbF = { pts: tpts, w: D.fingerW * (toon ? 1.02 : 1.18), k: 'thumb' };
  // palma (caixa com a base mais estreita no pulso)
  const corners = [];
  for (const y of [0, -pl]) for (const z of y === 0 ? [-pw * 0.38, pw * 0.4] : [-pw * 0.5, pw * 0.5]) for (const x of [-th / 2, th / 2]) corners.push(P([x * (y === 0 ? 0.9 : 1), y, z]));
  // bojo da eminência tenar
  corners.push(P([-s * th * 0.5, -pl * 0.35, pw * 0.42]));
  const n = app(R, palmN);
  const palmFacing = n[0] * S.pr.sin + n[2] * S.pr.cos; // > 0: vemos a palma
  A._hand = { fingers, thumb: thumbF, corners, palmFacing, center: P([0, -pl * 0.5, 0]), knuckles: FINGERS.map((F, i) => fingers[i].pts[0]) };
  return A._hand;
}

// V7 (46, C3b): cor da unha por cor da pele (cache pequeno; evita string nova por quadro)
const nailCache = new Map();
function nailColor(color) {
  let c = nailCache.get(color);
  if (!c) { c = rgba(mix(color, '#fff6ee', 0.55), 0.9); if (nailCache.size > 64) nailCache.clear(); nailCache.set(color, c); }
  return c;
}

/** Desenha a mão (palma + dedos articulados). color = pele ou luva. */
export function drawHand(S, A, color, { glove = false, fingerColor = null, metal = false } = {}) {
  const { ctx, D, pr } = S;
  const G = handGeom(S, A);
  const fc = fingerColor || color;
  const lineC = rgba(deepen(color, 0.75), 0.7);
  const hullPts = hull(G.corners.map(p => pr(p)));
  const inf = glove ? S.px * 0.6 : 0;
  // nível de detalhe baixo: luva simples (palma + massa dos dedos + polegar)
  if (S.detail === 0 || S.pxInv * D.hand < (S.toon ? 30 : 14)) { // V7 (46): no toon, mão "luva" limpa até ~30 px
    const mass = hull([...G.corners.map(p => pr(p)), ...G.fingers.flatMap(f => [pr(f.pts[1]), pr(f.pts[2]), pr(f.pts[3])])]);
    ctx.beginPath(); roundedPoly(ctx, mass, true); ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = lineC; ctx.lineWidth = S.px * 0.9; ctx.stroke();
    strokeFinger(S, G.thumb.pts.map(p => pr(p)), G.thumb.w, fc, lineC);
    return;
  }
  const items = [];
  const cd = pr(G.center).d;
  items.push({ d: cd, draw: () => palm(S, hullPts, color, lineC, G, glove, metal) });
  for (const f of G.fingers) { const P2 = f.pts.map(p => pr(p)); const d = (P2[1].d + P2[2].d + P2[3].d) / 3; items.push({ d, draw: () => strokeFinger(S, P2, f.w + inf, fc, lineC, metal) }); }
  { const P2 = G.thumb.pts.map(p => pr(p)); const d = (P2[1].d * 0.5 + P2[2].d + P2[3].d) / 2.5; items.push({ d, draw: () => strokeFinger(S, P2, G.thumb.w + inf, fc, lineC, metal) }); }
  items.sort((a, b) => a.d - b.d);
  for (const it of items) it.draw();
  // V7 (46, C3b): unhas simples no dorso (só de perto, na pele; luva não tem)
  if (S.toon && S.detail > 1 && !glove && G.palmFacing < -0.2) {
    ctx.fillStyle = nailColor(color); // V7 (46, C3b): cache por cor (sem string nova a cada quadro)
    for (const f of G.fingers) {
      const a = pr(f.pts[2]), b = pr(f.pts[3]);
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
      const ux = dx / l, uy = dy / l, w = f.w;
      ctx.beginPath(); ctx.ellipse(b.x - ux * w * 0.35, b.y - uy * w * 0.35, w * 0.55, w * 0.38, Math.atan2(uy, ux), 0, Math.PI * 2); ctx.fill();
    }
  }
}
function palm(S, hp, color, lineC, G, glove, metal) {
  const ctx = S.ctx;
  ctx.beginPath(); roundedPoly(ctx, hp, true);
  ctx.fillStyle = color; ctx.fill();
  ctx.save(); ctx.clip();
  const b = hp.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), x1: Math.max(a.x1, p.x), y0: Math.min(a.y0, p.y), y1: Math.max(a.y1, p.y) }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });
  cylShade(ctx, S, { x: (b.x0 + b.x1) / 2, y: b.y0 }, { x: (b.x0 + b.x1) / 2, y: b.y1 }, Math.max(0.004, (b.x1 - b.x0) / 2), { skin: !glove, k: 0.8, gloss: metal ? 1 : 0 });
  // dorso: tendões/nós dos dedos; palma: linhas
  if (S.detail > 1 && !glove) {
    const sh = S.L.skinShadow;
    if (G.palmFacing < -0.2) {
      ctx.fillStyle = rgba(S.L.light, 0.16);
      for (const k of G.knuckles) { const p = S.pr(k); ctx.beginPath(); ctx.arc(p.x, p.y, S.D.fingerW * 0.42, 0, Math.PI * 2); ctx.fill(); }
    } else if (G.palmFacing > 0.2) {
      ctx.strokeStyle = rgba(sh, 0.3); ctx.lineWidth = S.px * 0.8;
      const c = S.pr(G.center); ctx.beginPath(); ctx.arc(c.x, c.y, (b.x1 - b.x0) * 0.3, 0.3, 2.2); ctx.stroke();
    }
  }
  ctx.restore();
  ctx.beginPath(); roundedPoly(ctx, hp, true);
  ctx.strokeStyle = lineC; ctx.lineWidth = S.px * 0.9; ctx.stroke();
}
/** Dedo como traço com contorno, cor e brilho (barato e nítido em qualquer resolução). */
function strokeFinger(S, P2, w, color, lineC, metal = false) {
  const ctx = S.ctx;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const path = () => { ctx.beginPath(); ctx.moveTo(P2[0].x, P2[0].y); for (let i = 1; i < P2.length; i++) ctx.lineTo(P2[i].x, P2[i].y); };
  path(); ctx.strokeStyle = lineC; ctx.lineWidth = w * 2 + S.px * 1.4; ctx.stroke();
  path(); ctx.strokeStyle = color; ctx.lineWidth = w * 2; ctx.stroke();
  // sombra no lado de baixo/direita e brilho no de cima/esquerda
  ctx.save(); ctx.translate(w * 0.32, w * 0.2); path(); ctx.strokeStyle = rgba(S.L.skinShadow, metal ? 0.35 : 0.22); ctx.lineWidth = w * 0.9; ctx.stroke(); ctx.restore();
  ctx.save(); ctx.translate(-w * 0.35, -w * 0.25); path(); ctx.strokeStyle = rgba(S.L.light, metal ? 0.55 : 0.2); ctx.lineWidth = w * 0.55; ctx.stroke(); ctx.restore();
  if (metal && S.detail > 0) { ctx.fillStyle = rgba('#000000', 0.45); for (let i = 1; i < P2.length - 1; i++) { ctx.beginPath(); ctx.arc(P2[i].x, P2[i].y, w * 0.35, 0, Math.PI * 2); ctx.fill(); } }
}

// ---------------------------------------------------------------- pés
/** Contorno do pé (casco convexo projetado de calcanhar + planta + dedos). inf infla (sapato), sole = sola. */
/**
 * V8 P-BODY (4.1c): projeção do PÉ com leve inclinação de câmera (só nos pés): o que está mais perto da câmera que o tornozelo
 * desce na tela e o que está mais longe sobe — de frente o bico do sapato/pé aparece com o peito do pé (antes um bloco reto sem
 * perspectiva). De perfil a profundidade quase não varia ao longo do pé, então nada muda.
 */
export function footProj(S, Lg, tilt = 0.3) {
  const pr = S.pr, dA = pr(Lg.A).d;
  return p3 => { const q = pr(p3); q.y += tilt * (q.d - dA); return q; };
}
export function footHull(S, Lg, inf = 0, sole = 0, opts = {}) {
  const { D } = S;
  const pr = footProj(S, Lg);
  const ah = D.ankleH, fl = D.footL, fw = D.footW / 2 + inf;
  const F = (x, y, z) => pr(add3(Lg.A, app(Lg.Rf, [x, y, z])));
  const T = (x, y, z) => pr(add3(Lg.ball, app(Lg.Rt, [x, y, z])));
  const top = opts.top ?? 0.15;
  const rear = [
    F(-D.ankleW * 0.55 - inf, ah * top, -0.01), F(D.ankleW * 0.55 + inf, ah * top, -0.01),
    F(0, -ah * 0.35, -fl * 0.24 - inf), F(-fw * 0.75, -ah * 0.92 - sole, -fl * 0.2), F(fw * 0.75, -ah * 0.92 - sole, -fl * 0.2),
    F(-fw, -ah * 0.96 - sole, fl * 0.5), F(fw, -ah * 0.96 - sole, fl * 0.5), F(0, -ah * 0.2 + inf, fl * 0.32),
    F(-fw * 0.9, -ah * 0.5, fl * 0.5), F(fw * 0.9, -ah * 0.5, fl * 0.5),
  ];
  // dedos: o dedão (lado de dentro = -side) é mais comprido
  const s = Lg.side;
  const toes = [
    T(-fw, -sole, 0), T(fw, -sole, 0), T(-fw * 0.9, ah * 0.5, 0), T(fw * 0.9, ah * 0.5, 0),
    T(-s * fw * 0.65, -sole * 0.5 + ah * 0.06, fl * 0.27 + inf), T(s * fw * 0.55, -sole * 0.5 + ah * 0.04, fl * 0.2 + inf), T(0, ah * 0.25, fl * 0.24 + inf * 0.5),
    T(-s * fw * 0.65, ah * 0.32, fl * 0.24 + inf),
  ];
  return opts.split ? { rear: hull(rear), toes: hull(toes), all: hull([...rear, ...toes]) } : hull([...rear, ...toes]);
}
export function hull(pts) {
  const p = pts.map(q => ({ x: q.x, y: q.y })).sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}
export function drawFootSkin(S, Lg) {
  const { ctx } = S;
  const H = footHull(S, Lg, 0, 0, { split: true });
  const build = c => { c.beginPath(); roundedPoly(c, H.rear, true); roundedPoly(c, H.toes, true); };
  build(ctx);
  ctx.fillStyle = S.skin; ctx.fill();
  ctx.save(); ctx.clip();
  const b = H.all.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), x1: Math.max(a.x1, p.x), y0: Math.min(a.y0, p.y), y1: Math.max(a.y1, p.y) }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });
  cylShade(ctx, S, { x: (b.x0 + b.x1) / 2, y: b.y0 }, { x: (b.x0 + b.x1) / 2, y: b.y1 }, (b.x1 - b.x0) / 2, { skin: true });
  // sola mais escura (oclusão no chão)
  const g = ctx.createLinearGradient(0, b.y1 - (b.y1 - b.y0) * 0.35, 0, b.y1);
  g.addColorStop(0, rgba(S.L.skinShadow, 0)); g.addColorStop(1, rgba(S.L.skinShadow, 0.35));
  ctx.fillStyle = g; ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  // tornozelo (maléolo)
  if (S.detail > 0) { const m = footProj(S, Lg)(add3(Lg.A, app(Lg.Rf, [0, 0, 0]))); ctx.fillStyle = rgba(S.L.light, 0.14); ctx.beginPath(); ctx.arc(m.x, m.y, S.D.ankleW * 0.32, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  ctx.beginPath(); roundedPoly(ctx, H.all, true); outline(ctx, S, S.skin);
  // dedos
  if (S.detail > 0) {
    const D = S.D;
    ctx.strokeStyle = rgba(S.L.skinShadow, 0.45); ctx.lineWidth = S.px * 0.9;
    for (const k of [-0.45, -0.1, 0.22, 0.5]) {
      const fp = footProj(S, Lg);
      const a = fp(add3(Lg.ball, app(Lg.Rt, [k * D.footW * 0.5, D.ankleH * 0.3, D.footL * 0.1]))), z = fp(add3(Lg.ball, app(Lg.Rt, [k * D.footW * 0.55, D.ankleH * 0.2, D.footL * 0.24])));
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(z.x, z.y); ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------- membros de pele
export function drawArmSkin(S, A, f0 = 0, f1 = 1) {
  const pts = tubeFrom(S, armSamples(S, A), f0, f1);
  paintTube(S, pts, S.skin, { skin: true, capStart: f0 === 0, after: c => armDetail(S, A, c) });
  return pts;
}
function armDetail(S, A, c) {
  if (S.detail < 1) return;
  const D = S.D;
  // dobra interna do cotovelo (só quando dobrado) e inserção do deltoide — sombras macias
  const bend = clamp((A.elbowBend || 0) / 1.6, 0, 1);
  if (bend > 0.15) {
    const e = S.pr(lerp3(A.E, A.W, 0.04)), fr = S.pr.dir(app(A.Rf, [0, 0, 1]));
    const p = { x: e.x + fr.x * D.foreW * 0.35, y: e.y + fr.y * D.foreW * 0.35 };
    const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, D.foreW * 0.6);
    g.addColorStop(0, rgba(S.L.skinShadow, 0.35 * bend)); g.addColorStop(1, rgba(S.L.skinShadow, 0));
    c.fillStyle = g; c.fillRect(p.x - D.foreW, p.y - D.foreW, D.foreW * 2, D.foreW * 2);
  }
  const dl = S.pr(lerp3(A.S, A.E, 0.45)), fr = S.pr.dir(app(A.Ra, [0, 0, 1]));
  const g2 = c.createRadialGradient(dl.x + fr.x * D.armW * 0.3, dl.y, 0, dl.x + fr.x * D.armW * 0.3, dl.y, D.armW * 0.45);
  g2.addColorStop(0, rgba(S.L.skinShadow, 0.08 + 0.1 * D.mu)); g2.addColorStop(1, rgba(S.L.skinShadow, 0));
  c.fillStyle = g2; c.fillRect(dl.x - D.armW, dl.y - D.armW, D.armW * 2, D.armW * 2);
  if (S.r.marks.includes(A.side > 0 ? 'tat_sleeve_l' : 'tat_sleeve_r')) {
    c.strokeStyle = rgba(S.r.markColor, 0.7); c.lineWidth = S.px * 1.4;
    const smp = armSamples(S, A);
    for (let i = 1; i < smp.length - 2; i++) { const p = S.pr(smp[i].p); c.beginPath(); c.arc(p.x, p.y, smp[i].w * 0.55, i * 0.7, i * 0.7 + 3.6); c.stroke(); }
  }
}
export function drawLegSkin(S, Lg, f0 = 0, f1 = 1) {
  const pts = tubeFrom(S, legSamples(S, Lg), f0, f1);
  paintTube(S, pts, S.skin, { skin: true, after: c => {
    if (S.detail < 1) return;
    // patela: leve luz na frente do joelho (sem "junta de boneco")
    const fr = S.pr.dir(app(Lg.Rl, [0, 0, 1]));
    if (fr.d > -0.2) {
      const k = S.pr(add3(Lg.K, app(Lg.Rl, [0, 0.01, S.D.kneeW * 0.35])));
      const g = c.createRadialGradient(k.x, k.y, 0, k.x, k.y, S.D.kneeW * 0.45);
      g.addColorStop(0, rgba(S.L.light, 0.12)); g.addColorStop(1, rgba(S.L.light, 0));
      c.fillStyle = g; c.fillRect(k.x - S.D.kneeW, k.y - S.D.kneeW, S.D.kneeW * 2, S.D.kneeW * 2);
    }
  } });
  return pts;
}

/** Sombra macia de um caminho sobre o que já foi pintado (oclusão de braço sobre tronco etc.). */
export function dropShadow(S, buildPath, o = {}) {
  castShadow(S.ctx, S, buildPath, { blur: 5, alpha: 0.38, dx: 1.5, dy: 2, color: S.L.shadow, ...o });
}
export { lerp3 };
export const skinTones = skin => ({ base: skin, dark: mix(shade(skin, -0.42), '#5a1a1e', 0.22), light: mix(skin, '#fff1e0', 0.3) });
export { shade, mix };
void sub3;
