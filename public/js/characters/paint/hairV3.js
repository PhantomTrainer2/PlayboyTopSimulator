// V8 W2 G10b (fv 3): cabelo anime. Só para face.fv === 3 no toon. Chamado por hair.js (drawHairBack / drawHairFront).
// Usa a geometria da cabeça nova (HC.lv denso, HC.P3, sectionEdges). Calota com volume além do crânio, mechas com
// pontas, franja em mechas com vãos, brilho em arco e sombra interna sob a franja. Sem shader novo e sem canvas extra.
// Retorna false quando o estilo não tem desenho V3 (o hair.js cai no caminho padrão). fv 1 e fv 2 não passam aqui.
import { clamp, lerp, mix, rgba, deepen, smoothPath, toonCrescent, outline, tubePath, TOON, norm } from './util.js';
import { headPath } from './head.js';
import { sectionEdges } from '../rig.js';

const DEG = Math.PI / 180;
const BRIM_HATS = new Set(['fedora', 'cowboy', 'straw', 'bucket', 'tophat', 'wizard', 'witch', 'panama']); // W4 (cabelo): chapéus com aba (gear.js)
const ss = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lum01 = c => { const n = parseInt(c.slice(1), 16); return ((n >> 16 & 255) * 0.299 + (n >> 8 & 255) * 0.587 + (n & 255) * 0.114) / 255; };
const boxOf = pts => pts.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), x1: Math.max(a.x1, p.x), y0: Math.min(a.y0, p.y), y1: Math.max(a.y1, p.y) }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });

/** Paleta anime do cabelo (tons 1 a 3 + brilho + sombra). */
function palette(H) {
  const glow = H.glow || H.light;
  return {
    tip: mix(H.col, H.light, 0.32), mid: H.col, root: mix(H.col, H.dark, 0.4),
    alt: mix(H.col, H.light, 0.14), hi: glow, dk: deepen(H.col, 0.6),
    tint: lum01(H.col) < 0.18 ? '#6a5a88' : '#7e6c9c',
  };
}

// altura da linha do cabelo por ângulo (mesma tabela do hair.js, sem as variações de fv 2)
function hairlineTable(p) {
  const f = { normal: 0.27, high: 0.32, low: 0.21, receding: 0.36, bald: 0.6 }[p.line] ?? 0.27;
  const tm = p.line === 'receding' ? 0.24 : 0;
  return [[0, f], [22, f - 0.005], [42, tm || f - 0.035], [62, 0.13], [84, 0.1], [102, 0.08], [118, -0.04], [145, -0.18], [180, -0.27]];
}
function hairlineY(deg, tab) {
  const a = Math.abs(deg), n = tab.length;
  for (let i = 0; i < n - 1; i++) {
    const [a0, y0] = tab[i], [a1, y1] = tab[i + 1];
    if (a <= a1) {
      const t = (a - a0) / (a1 - a0);
      const pm = tab[Math.max(0, i - 1)][1], pp = tab[Math.min(n - 1, i + 2)][1];
      const m0 = i > 0 ? (y1 - pm) / 2 : (y1 - y0), m1 = i + 2 < n ? (pp - y0) / 2 : (y1 - y0);
      const t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1;
    }
  }
  return tab[n - 1][1];
}

function sway(S, t) {
  const k = t * t;
  const sw = S.pose.hairSwing || 0, lift = S.pose.hairLift || 0;
  return { x: sw * 0.5 * k, z: -(Math.max(0, -sw) * 0.9 + lift * 0.7) * k, y: lift * 0.35 * k };
}

/** Contorno de um volume: largura por nível vem de infAt(y, idx) (inflação em unidades de W/2). */
function contourV3(S, HC, infAt, yTop = 0.5, yBot = -1) {
  const L = [], R = [];
  HC.lv.forEach(([y, hw, zf, zb], idx) => {
    if (y > yTop || y < yBot) return;
    const i = infAt(y, idx);
    const e = sectionEdges(S.pr, HC.P3(0, y, 0), (hw + i) * HC.W / 2, (zf + i) * HC.Dp / 2, (Math.max(0.1, zb) + i) * HC.Dp / 2, HC.thh);
    L.push({ x: e.l, y: e.y }); R.push({ x: e.r, y: e.y });
  });
  return { L, R };
}

function loftEdges(S, HC, rows) {
  const L = [], R = [];
  for (const rw of rows) {
    const c = HC.P3(rw.x || 0, rw.y, rw.z || 0);
    const e = sectionEdges(S.pr, c, rw.hw * HC.W / 2, rw.zf * HC.Dp / 2, rw.zb * HC.Dp / 2, HC.thh);
    L.push({ x: e.l, y: e.y }); R.push({ x: e.r, y: e.y });
  }
  return { L, R };
}
function loftPath(o, roundBottom = 0.5) {
  return c => {
    const { L, R } = o;
    c.beginPath();
    c.moveTo(L[0].x, L[0].y);
    smoothPath(c, L, false, 0.5, false);
    const lb = L[L.length - 1], rb = R[R.length - 1];
    c.quadraticCurveTo((lb.x + rb.x) / 2, Math.max(lb.y, rb.y) + Math.abs(rb.x - lb.x) * roundBottom, rb.x, rb.y);
    smoothPath(c, R.slice().reverse(), false, 0.5, false);
    const lt = L[0], rt = R[0];
    c.quadraticCurveTo((lt.x + rt.x) / 2, Math.min(lt.y, rt.y) - Math.abs(rt.x - lt.x) * 0.5, lt.x, lt.y);
    c.closePath();
  };
}

/** Preenche com gradiente raiz→ponta e sombra em lua crescente (dentro do próprio desenho). */
function paintMassV3(S, H, build, box, { top = null, bot = null, k = 1, shadeAlpha = 0.6 } = {}) {
  const { ctx } = S, P = palette(H);
  build(ctx);
  const g = ctx.createLinearGradient(0, box.y0, 0, box.y1);
  g.addColorStop(0, top || P.tip); g.addColorStop(0.5, P.mid); g.addColorStop(1, bot || P.root);
  ctx.fillStyle = g; ctx.fill();
  const w = box.x1 - box.x0, hgt = box.y1 - box.y0;
  ctx.save(); build(ctx); ctx.clip();
  toonCrescent(ctx, S, build, box, { fx: 0.2, fy: 0.12, tint: P.tint, alpha: shadeAlpha * k, minD: Math.max(0.004, w * 0.06) });
  ctx.restore();
  return { w, hgt, P };
}

/** Brilho anime: arcos claros curvos no lado iluminado (acima e à esquerda). */
function sheenV3(S, P, box, k = 1, amt = 1) {
  const { ctx } = S;
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  const lw = Math.max(S.px * 1.5, w * 0.026);
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(P.hi, 0.88 * k); ctx.lineWidth = lw;
  ctx.beginPath(); ctx.moveTo(box.x0 + w * 0.16, box.y0 + h * 0.46); ctx.quadraticCurveTo(box.x0 + w * 0.2, box.y0 + h * 0.12, box.x0 + w * 0.5, box.y0 + h * 0.1); ctx.stroke();
  if (amt > 0.5) {
    ctx.strokeStyle = rgba(P.hi, 0.6 * k); ctx.lineWidth = lw * 0.55;
    ctx.beginPath(); ctx.moveTo(box.x0 + w * 0.3, box.y0 + h * 0.3); ctx.quadraticCurveTo(box.x0 + w * 0.36, box.y0 + h * 0.2, box.x0 + w * 0.6, box.y0 + h * 0.19); ctx.stroke();
  }
}

/** Sombra projetada do cabelo sobre o rosto (multiply, recortada na cabeça). */
function castV3(S, HC, build, dx, dy, alpha = 0.95) {
  const { ctx } = S;
  ctx.save();
  headPath(HC, -0.005)(ctx); ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  ctx.translate(dx, dy);
  build(ctx);
  ctx.fillStyle = rgba(TOON.skinShade, alpha); ctx.fill();
  ctx.restore();
}

/** Contorno de desenho da mecha (linha escura fina). */
function strokeLine(S, color, w, pts, mode = 'smooth') {
  const { ctx } = S;
  ctx.lineCap = 'round'; ctx.strokeStyle = color; ctx.lineWidth = w;
  ctx.beginPath();
  if (mode === 'smooth') smoothPath(ctx, pts, false, 0.5, true); else { ctx.moveTo(pts[0].x, pts[0].y); for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y); }
  ctx.stroke();
}

// ---------------------------------------------------------------- calota (topo + laterais)
/** Calota: volume maior no topo, aba de hairline pelo ângulo, visível só onde a linha do cabelo aparece. */
function capV3(S, HC, infAt, tab) {
  const N = 48, pts = [];
  const inf0 = infAt(0.2, -1);
  for (let i = 0; i < N; i++) {
    const deg = -180 + i * 360 / N;
    const y = hairlineY(deg, tab);
    const at = HC.at(y);
    const sn = Math.sin(deg * DEG), cs = Math.cos(deg * DEG);
    const x = sn * (at[1] + inf0 * 0.15), z = cs * ((cs >= 0 ? at[2] : Math.max(0.1, at[3])) + inf0 * 0.15);
    const p = HC.P(x, y, z);
    const nl = [x / Math.max(0.05, at[1]), z / Math.max(0.05, cs >= 0 ? at[2] : Math.max(0.1, at[3]))];
    const wx = HC.Rh[0] * nl[0] + HC.Rh[2] * nl[1], wz = HC.Rh[6] * nl[0] + HC.Rh[8] * nl[1];
    p.vis = (wx * S.pr.sin + wz * S.pr.cos) / (Math.hypot(wx, wz) || 1);
    pts.push(p);
  }
  let start = -1;
  for (let i = 0; i < N; i++) if (pts[i].vis > 0 && pts[(i - 1 + N) % N].vis <= 0) { start = i; break; }
  const run = [];
  if (start < 0) { for (const p of pts) if (p.vis > 0) run.push(p); }
  else for (let k = 0; k < N; k++) { const p = pts[(start + k) % N]; if (p.vis <= 0) break; run.push(p); }
  const o = contourV3(S, HC, infAt);
  if (run.length < 2) return { build: c => { c.beginPath(); c.moveTo(o.L[0].x, o.L[0].y); smoothPath(c, o.L, false, 0.5, false); smoothPath(c, o.R.slice().reverse(), false, 0.5, false); c.closePath(); }, o, run, box: boxOf([...o.L, ...o.R]) };
  if (run[0].x > run[run.length - 1].x) run.reverse();
  const a = run[0], b = run[run.length - 1];
  const Lup = o.L.filter(p => p.y < a.y - 0.002), Rup = o.R.filter(p => p.y < b.y - 0.002);
  const build = c => {
    c.beginPath();
    c.moveTo(a.x, a.y);
    smoothPath(c, [a, ...Lup.slice().reverse()], false, 0.4, false);
    const lt = Lup[0] || a, rt = Rup[0] || b;
    c.bezierCurveTo(lt.x, lt.y - Math.abs(rt.x - lt.x) * 0.3, rt.x, rt.y - Math.abs(rt.x - lt.x) * 0.3, rt.x, rt.y);
    smoothPath(c, [...Rup, b], false, 0.4, false);
    smoothPath(c, run.slice().reverse(), false, 0.5, false);
    c.closePath();
  };
  return { build, o, run, a, b, box: boxOf([...o.L, ...o.R]) };
}

/** Função de inflação da calota: alta no topo, tufos anime em alguns níveis (cabelo com volume, não capacete). */
function capInfV3(S, base, tufts = 0.03) {
  const ph = (S.r.seed % 7) * 0.9;
  return (y, idx) => {
    const top = 0.72 + 0.5 * ss((y - 0.02) / 0.36);
    const tuft = idx < 0 ? 0 : tufts * Math.max(0, Math.sin(idx * 2.6 + ph)) * ss((y - 0.05) / 0.3);
    return base * top + tuft;
  };
}

function partV3(S, HC, H, inf, x0) {
  const { ctx } = S;
  const pts = [];
  for (let i = 0; i <= 5; i++) { const t = i / 5; const y = lerp(0.5, 0.3, t); pts.push(HC.surf(x0 * lerp(0.6, 1, t), y, 0, 1, inf * 0.95)); }
  if (pts.every(q => q.vis < 0.1)) return;
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(deepen(H.col, 0.65), 0.7); ctx.lineWidth = Math.max(S.px * 1.1, HC.W * 0.022);
  ctx.beginPath(); smoothPath(ctx, pts, false, 0.5, true); ctx.stroke();
}

/** Calota completa (cor em gradiente, sombra, brilho, contorno). */
function paintCapV3(S, HC, H, cap) {
  const { ctx } = S, P = palette(H), box = cap.box;
  cap.build(ctx);
  const g = ctx.createLinearGradient(0, box.y0, 0, box.y1);
  g.addColorStop(0, P.tip); g.addColorStop(0.45, P.mid); g.addColorStop(1, P.root);
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); cap.build(ctx); ctx.clip();
  toonCrescent(ctx, S, cap.build, box, { fx: 0.22, fy: 0.1, tint: P.tint, alpha: 0.6, minD: HC.W * 0.05 });
  if (S.detail > 0) sheenV3(S, P, box);
  ctx.restore();
  cap.build(ctx); outline(ctx, S, H.col, 1);
}

// ---------------------------------------------------------------- franja em mechas
/** Mechas da franja: x (unidades de hw), ponta y, meia-largura, desvio da ponta. */
function fringeLocksV3(kind, side) {
  const s = side;
  switch (kind) {
    case 'short': return [[-0.8, 0.14, 0.17, 0.1], [-0.46, 0.1, 0.16, -0.1], [-0.15, 0.17, 0.16, 0.1], [0.16, 0.11, 0.16, -0.12], [0.47, 0.16, 0.16, 0.1], [0.78, 0.1, 0.17, -0.1]];
    case 'straight': return [[-0.82, 0.1, 0.15, 0], [-0.55, 0.12, 0.14, 0], [-0.28, 0.1, 0.14, 0], [0, 0.12, 0.14, 0], [0.28, 0.1, 0.14, 0], [0.55, 0.12, 0.14, 0], [0.82, 0.1, 0.15, 0]];
    case 'side': return [[-0.8 * s, 0.04, 0.18, 0.2 * s], [-0.5 * s, 0.1, 0.18, 0.2 * s], [-0.2 * s, 0.16, 0.18, 0.2 * s], [0.12 * s, 0.22, 0.18, 0.2 * s], [0.42 * s, 0.24, 0.17, 0.2 * s], [0.7 * s, 0.2, 0.16, 0.2 * s]];
    case 'side_long': return [[-0.8 * s, -0.04, 0.18, 0.2 * s], [-0.5 * s, 0.04, 0.18, 0.2 * s], [-0.2 * s, 0.12, 0.18, 0.2 * s], [0.12 * s, 0.18, 0.18, 0.2 * s], [0.42 * s, 0.22, 0.17, 0.2 * s], [0.7 * s, 0.22, 0.16, 0.2 * s]];
    case 'eye': return [[-0.8 * s, -0.12, 0.2, 0.2 * s], [-0.45 * s, -0.04, 0.18, 0.2 * s], [-0.1 * s, 0.06, 0.18, 0.2 * s], [0.28 * s, 0.14, 0.18, 0.2 * s], [0.6 * s, 0.2, 0.16, 0.2 * s]];
    case 'curtain': return [[-0.82, -0.05, 0.2, 0.2], [-0.55, 0.06, 0.18, 0.15], [-0.28, 0.14, 0.16, 0.1], [0, 0.18, 0.14, 0], [0.28, 0.14, 0.16, -0.1], [0.55, 0.06, 0.18, -0.15], [0.82, -0.05, 0.2, -0.2]];
    case 'messy': return [[-0.84, 0.14, 0.15, 0.1], [-0.6, 0.2, 0.14, -0.1], [-0.36, 0.14, 0.14, 0.12], [-0.1, 0.22, 0.14, -0.1], [0.16, 0.15, 0.14, 0.12], [0.42, 0.21, 0.14, -0.1], [0.68, 0.14, 0.15, 0.1], [0.88, 0.2, 0.13, -0.1]];
    case 'spiky': return [[-0.84, 0.16, 0.14, -0.3], [-0.58, 0.26, 0.13, 0.2], [-0.32, 0.12, 0.14, -0.2], [-0.04, 0.25, 0.13, 0.2], [0.24, 0.12, 0.14, -0.2], [0.52, 0.24, 0.13, 0.2], [0.84, 0.14, 0.14, 0.3]];
    case 'curls': return [[-0.8, 0.16, 0.18, 0.1], [-0.5, 0.2, 0.18, -0.1], [-0.2, 0.15, 0.18, 0.1], [0.1, 0.21, 0.18, -0.1], [0.4, 0.15, 0.18, 0.1], [0.7, 0.19, 0.18, -0.1]];
    case 'swoop': return [[-0.8, 0.2, 0.2, 0.2 * s], [-0.42, 0.26, 0.2, 0.2 * s], [-0.04, 0.3, 0.2, 0.1 * s], [0.36, 0.28, 0.19, 0], [0.72, 0.2, 0.18, -0.1 * s]];
    default: return null;
  }
}

/** Franja: cada mecha é uma ponta com a base na linha do cabelo. Vãos entre elas deixam a pele aparecer. */
function drawFringeV3(S, HC, H, inf, tab) {
  const kind = H.p.fringe;
  if (!kind || kind === 'none' || kind === 'slick') return;
  if (HC.cos < 0.3) return;
  const side = S.r.seed % 2 ? 1 : -1;
  const specs = fringeLocksV3(kind, side);
  if (!specs) return;
  const lift = inf * 0.5 + 0.04, P = palette(H), { ctx } = S;
  const locks = specs.map(([x, yt, hw, bend], i) => {
    const deg = Math.asin(clamp(x, -1, 1)) / DEG;
    const yb = Math.max(hairlineY(deg, tab) + 0.05, yt + 0.02);
    const Lp = HC.surf(x - hw, yb, lift), Rp = HC.surf(x + hw, yb, lift);
    const T = HC.surf(x + bend * hw, yt, lift + 0.01);
    const Lc = HC.surf(x - hw * 0.85, lerp(yb, yt, 0.55), lift), Rc = HC.surf(x + hw * 0.85, lerp(yb, yt, 0.55), lift);
    return { Lp, Rp, T, Lc, Rc, yb, i };
  });
  const addLock = (c, l) => { c.moveTo(l.Lp.x, l.Lp.y); c.quadraticCurveTo(l.Lc.x, l.Lc.y, l.T.x, l.T.y); c.quadraticCurveTo(l.Rc.x, l.Rc.y, l.Rp.x, l.Rp.y); c.closePath(); };
  const all = c => { c.beginPath(); for (const l of locks) addLock(c, l); };
  // sombra da franja na testa
  castV3(S, HC, all, 0, HC.H * 0.035, 0.9);
  for (const l of locks) {
    const build = c => { c.beginPath(); addLock(c, l); };
    const alt = l.i % 2 === 1;
    const g = ctx.createLinearGradient(0, l.yb, 0, l.T.y);
    g.addColorStop(0, alt ? P.alt : P.tip); g.addColorStop(1, alt ? P.mid : mix(P.mid, P.tip, 0.25));
    build(ctx); ctx.fillStyle = g; ctx.fill();
    if (S.detail > 0) strokeLine(S, rgba(P.hi, 0.5), Math.max(S.px * 1.2, HC.W * 0.014), [l.Lc, { x: (l.Lc.x + l.T.x) / 2, y: (l.Lc.y + l.T.y) / 2 }], 'line');
    build(ctx); outline(ctx, S, H.col, 0.9);
  }
}

// ---------------------------------------------------------------- laterais, costeleta, massa de trás
/** Mechas laterais caindo na frente da orelha (costeleta quando curta). */
function sideLocksV3(S, HC, H, lenY, inf, { w = 1, from = 0.26, light = false, slim = false } = {}) {
  for (const s of [-1, 1]) {
    const near = HC.sin * s;
    // W4 (cabelo): bob_side e curly_medium em perfil: a mecha lateral (vista de frente, larga) cobria a bochecha. Mais fina (profundidade zf/zb, que é a
    // largura vista de lado) conforme a vista vira para o perfil. Só com slim; os outros estilos não mudam.
    const prof = slim ? ss((Math.abs(HC.sin) - 0.5) / 0.35) * (near > 0 ? 1 : 0) : 0;
    if (Math.abs(HC.sin) > 0.35 && near < 0) continue;
    // V8 P-PIPE: mecha curta (até a orelha) em ¾ forte/perfil virava uma placa clara retangular sobre o cabelo na altura da orelha; a calota já cobre a têmpora
    if (!light && lenY > -0.2 && near > 0 && Math.abs(HC.sin) > 0.5) continue;
    if (prof > 0.85) continue; // W4 (cabelo): perfil quase total: a calota já cobre a lateral; a mecha fina virava uma vareta na bochecha
    if (HC.cos < -0.3) continue;
    const rows = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = lerp(from, lenY, t);
      const sw = sway(S, t);
      let x, z, hw;
      if (y > -0.45) { const at = HC.at(Math.max(-0.4, y)); x = s * (Math.max(at[1], 0.9) + inf * 0.55 - 0.02); z = at[2] * 0.12; hw = lerp(0.2, 0.15, t) + inf * 0.22; }
      else { x = s * lerp(1.0 + inf * 0.5, 1.36, clamp((-0.45 - y) / 0.6, 0, 1)); z = lerp(0.25, 0.9, clamp((-0.45 - y) / 0.6, 0, 1)); hw = lerp(0.2, 0.08, clamp((-0.45 - y) / Math.max(0.1, -0.45 - lenY), 0, 1)) + inf * 0.12; }
      // curva: bojo para fora no meio e pontinha que arrebita (não barra reta)
      const bulge = s * 0.07 * Math.sin(Math.min(1, t * 1.3) * Math.PI) + s * 0.1 * t * t * (light ? 0 : 1);
      const taper = Math.pow(1 - t, 1.1) * 0.8 + 0.05;
      rows.push({ x: x + bulge + sw.x * 0.5, y: y + sw.y, z: z + sw.z * 0.3, hw: hw * w * taper, zf: 0.18 * (1 - 0.8 * prof), zb: 0.18 * (1 - 0.8 * prof) });
    }
    const o = loftEdges(S, HC, rows);
    const build = loftPath(o, light ? 0.14 : 0.0);
    const box = boxOf([...o.L, ...o.R]);
    // costeleta: tom claro e sem sombra forte (não vira barra escura na frente da orelha)
    paintMassV3(S, H, build, box, light ? { k: 0.9, top: palette(H).tip, bot: palette(H).mid, shadeAlpha: 0.2 } : { k: 0.9, top: palette(H).tip, bot: palette(H).mid });
    // segundo tom: faixa interna mais clara no lado da luz (duas tonalidades por mecha)
    if (!light && S.detail > 0) {
      const inner = rows.map(rw => ({ ...rw, x: rw.x - s * rw.hw * 0.25, hw: rw.hw * 0.42 }));
      const oi = loftEdges(S, HC, inner);
      const bi = loftPath(oi, 0.0);
      S.ctx.save(); bi(S.ctx); S.ctx.fillStyle = rgba(palette(H).tip, 0.45); S.ctx.fill(); S.ctx.restore();
    }
    if (S.detail > 0) {
      const mid = rows.map(rw => HC.P(rw.x, rw.y, rw.z + 0.12));
      strokeLine(S, rgba(palette(H).dk, 0.4), Math.max(S.px * 1.0, HC.W * 0.012), mid);
    }
    build(S.ctx); outline(S.ctx, S, H.col, 0.9);
  }
}

/** Massa de trás (costas): mechas em lóbulo, ponta em dentes (anime), sem cunha de pele. */
function backMassV3(S, HC, H, lenKey, inf) {
  const LEN = { ear: -0.12, neck: -0.42, jaw: -0.36, chin: -0.52, shoulder: -0.95, chest: -1.6, midback: -2.3, waist: -3.1 };
  const lenY = LEN[lenKey];
  if (lenY == null || lenY > -0.3) return;
  const curly = H.p.tex === 'curly' || H.p.tex === 'coily';
  const top = 0.32, steps = 7, rows = [];
  const I = inf * (curly ? 1.2 : 1), spread = curly ? 1.2 : 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, y = lerp(top, lenY, t), sw = sway(S, t);
    let hw, zc, zf, zb;
    if (y > -0.35) { const at = HC.at(y); hw = at[1] + I; zc = -Math.max(0.2, at[3]) * 0.25; zf = Math.max(0.2, at[3]) * 0.7 + I * 0.3; zb = Math.max(0.2, at[3]) * 0.75 + I; }
    else if (lenY > -0.65) { const at = HC.at(-0.3), kk = clamp((-0.35 - y) / 0.3, 0, 1); hw = (at[1] + I) * lerp(0.98, 0.78, kk); zc = -0.3 - 0.1 * kk; zf = 0.3; zb = 0.62 + I * 0.7; }
    else { hw = lerp(0.95 + I, (1.25 + I) * spread, clamp((-0.35 - y) / 0.8, 0, 1)); zc = -0.95 - I * 0.5; zf = 0.18; zb = 0.3 + I * 0.4; }
    rows.push({ x: sw.x, y: y + sw.y, z: zc + sw.z, hw, zf, zb });
  }
  const o = loftEdges(S, HC, rows);
  const build = loftPath(o, curly ? 0.3 : 0.16);
  const box = boxOf([...o.L, ...o.R]);
  paintMassV3(S, H, build, box, { k: 0.9 });
  const { ctx } = S, P = palette(H);
  // pontas: dentes de mecha na borda de baixo (sem serrilhado: triângulos em grupos de 3 a 6)
  const Lb = o.L[o.L.length - 1], Rb = o.R[o.R.length - 1];
  const n = curly ? 6 : 5, tl = HC.H * (curly ? 0.07 : 0.1);
  const bw = Math.hypot(Rb.x - Lb.x, Rb.y - Lb.y);
  for (let k = 0; k < n; k++) {
    const u0 = k / n, u1 = (k + 1) / n, um = (u0 + u1) / 2;
    const x0 = lerp(Lb.x, Rb.x, u0), x1 = lerp(Lb.x, Rb.x, u1), xm = lerp(Lb.x, Rb.x, um);
    const yb = lerp(Lb.y, Rb.y, um) - HC.H * 0.04;
    const len = tl * (0.7 + 0.3 * Math.sin(k * 2.3 + 0.7)) * (bw > 0 ? 1 : 0);
    ctx.beginPath(); ctx.moveTo(x0, yb - HC.H * 0.04); ctx.quadraticCurveTo(xm, yb + len * 0.5, xm, yb + len); ctx.quadraticCurveTo(xm + (x1 - x0) * 0.3, yb + len * 0.5, x1, yb - HC.H * 0.04); ctx.closePath();
    const g = ctx.createLinearGradient(0, yb, 0, yb + len); g.addColorStop(0, P.mid); g.addColorStop(1, P.root);
    ctx.fillStyle = g; ctx.fill(); outline(ctx, S, H.col, 0.8);
  }
  // fios de brilho nas costas (3 a 5 linhas claras, curvas)
  if (S.detail > 0) {
    const r = S.randFixed(11);
    for (let i = 0; i < 4; i++) {
      const u = -0.6 + i * 0.4 + (r() - 0.5) * 0.1;
      const pts = rows.map(rw => HC.P(rw.x + u * rw.hw * 0.9, rw.y, rw.z - rw.zb * 0.2));
      strokeLine(S, rgba(i % 2 ? P.dk : P.hi, i % 2 ? 0.35 : 0.5), Math.max(S.px * 1.0, HC.W * 0.012), pts);
    }
  }
  build(ctx); outline(ctx, S, H.col, 0.9);
}

// ---------------------------------------------------------------- tubos (rabos, tranças, dreads) e blobs (coques)
/** Corda/tubo com gradiente e brilho; braided = gomos (tranças). */
function tubeV3(S, HC, H, pts3, w, { braided = false, tone = 0 } = {}) {
  const { ctx } = S, P = palette(H);
  const Pp = pts3.map(([x, y, z]) => HC.P(x, y, z));
  const tw = w * HC.W / 2;
  const tp = Pp.map((p, i) => ({ x: p.x, y: p.y, l: tw * (i === Pp.length - 1 ? 0.6 : 1), r: tw * (i === Pp.length - 1 ? 0.6 : 1) }));
  const col = tone ? mix(H.col, tone > 0 ? H.light : H.dark, Math.abs(tone)) : H.col;
  tubePath(ctx, tp); ctx.fillStyle = col; ctx.fill();
  ctx.save(); ctx.clip();
  const g = ctx.createLinearGradient(tp[0].x, tp[0].y, tp[tp.length - 1].x, tp[tp.length - 1].y);
  g.addColorStop(0, mix(col, P.dk, 0.2)); g.addColorStop(1, mix(col, P.tip, 0.2));
  ctx.fillStyle = g; ctx.fill();
  if (braided && S.detail > 0) {
    ctx.strokeStyle = rgba(P.dk, 0.5); ctx.lineWidth = Math.max(S.px, tw * 0.25);
    for (let i = 0; i < tp.length - 1; i++) { const a = tp[i], b = tp[i + 1]; const d = norm(b.x - a.x, b.y - a.y); ctx.beginPath(); ctx.moveTo(a.x - d.y * tw, a.y + d.x * tw); ctx.quadraticCurveTo(a.x + d.x * tw * 0.6, a.y + d.y * tw * 0.6, a.x + d.y * tw, a.y - d.x * tw); ctx.stroke(); }
  }
  if (S.detail > 0) strokeLine(S, rgba(P.hi, 0.7), Math.max(S.px * 1.0, tw * 0.35), tp.slice(1, Math.max(3, tp.length - 2)).map(p => ({ x: p.x - tw * 0.35, y: p.y })), 'smooth');
  ctx.restore();
  tubePath(ctx, tp); outline(ctx, S, col, 0.8);
}

/** Coque/bola de cabelo (domo com brilho). */
function blobV3(S, HC, H, c, r, { lobes = 0 } = {}) {
  const { ctx } = S, P = palette(H);
  const rows = [];
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + Math.PI * i / 6; const y = c[1] + Math.sin(-a) * r; const hw = Math.max(0.02, Math.cos(a) * r); rows.push({ x: c[0], y, z: c[2], hw, zf: hw * 1.2, zb: hw * 1.2 }); }
  const o = loftEdges(S, HC, rows);
  const build = loftPath(o, 0.5);
  const box = boxOf([...o.L, ...o.R]);
  paintMassV3(S, H, build, box, { k: 0.95, top: P.tip, bot: P.root });
  if (S.detail > 0) { sheenV3(S, P, box, 0.9, 0); }
  if (lobes && S.detail > 0) { // fios em arco (cachos do afro / coque bagunçado)
    const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, R = (box.x1 - box.x0) / 2;
    ctx.strokeStyle = rgba(P.dk, 0.45); ctx.lineWidth = Math.max(S.px, R * 0.05);
    for (let i = 0; i < lobes; i++) { const a0 = i / lobes * 6.283; ctx.beginPath(); ctx.arc(cx, cy, R * 0.72, a0, a0 + 0.9); ctx.stroke(); }
  }
  build(ctx); outline(ctx, S, H.col, 0.9);
}

/** Afro: massa redonda com lóbulos de cacho (contorno em ondas) e arcos de cacho dentro. */
function afroV3(S, HC, H) {
  const { ctx } = S, P = palette(H);
  const c = HC.P(0, 0.3, -0.45);
  const rx = HC.W * 0.84, ry = HC.W * 0.74;
  const ph = S.randFixed(97)() * 6.283;
  const N = 64;
  const build = cx => {
    cx.beginPath();
    for (let i = 0; i <= N; i++) {
      const a = i / N * Math.PI * 2;
      const R = 1 + 0.012 * Math.sin(10 * a + ph) + 0.006 * Math.sin(17 * a + ph * 1.3);
      const x = c.x + Math.cos(a) * rx * R, y = c.y + Math.sin(a) * ry * R;
      i ? cx.lineTo(x, y) : cx.moveTo(x, y);
    }
    cx.closePath();
  };
  const box = { x0: c.x - rx, x1: c.x + rx, y0: c.y - ry, y1: c.y + ry };
  paintMassV3(S, H, build, box, { k: 0.95, top: P.tip, bot: P.root });
  if (S.detail > 0) {
    const r = S.randFixed(93);
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * 6.283 + r() * 0.2, R = 0.78 + r() * 0.12;
      if (Math.sin(a) > 0.6) continue; // sem cachos na parte de baixo da nuca
      const x = c.x + Math.cos(a) * rx * R, y = c.y + Math.sin(a) * ry * R, cr = HC.W * (0.05 + r() * 0.02);
      ctx.beginPath(); ctx.arc(x, y, cr, Math.PI * 0.1, Math.PI * 1.2); ctx.strokeStyle = rgba(P.dk, 0.5); ctx.lineWidth = Math.max(S.px, cr * 0.35); ctx.stroke();
    }
    // brilho nos lóbulos (arcos claros no lado da luz, um por lóbulo visível)
    ctx.lineCap = 'round'; ctx.strokeStyle = rgba(P.hi, 0.75); ctx.lineWidth = Math.max(S.px * 1.3, HC.W * 0.022);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 1.12 + i * 0.36, R = 0.9;
      ctx.beginPath(); ctx.arc(c.x, c.y, rx * R, a, a + 0.28); ctx.stroke();
    }
    sheenV3(S, P, box, 0.8, 0);
  }
  build(ctx); outline(ctx, S, H.col, 1);
}

/** Espetos (crista, moicano, espetado) em triângulos com gradiente. */
function spikesV3(S, HC, H, kind, which) {
  const { ctx } = S, P = palette(H);
  const list = [];
  // V8 w3: infAt da calota (o mesmo de drawHairV3Front: base H.inf*0.7, sem afro) para pôr a base dos espetos na superfície real
  const infAt = capInfV3(S, H.inf * 0.7, 0.025);
  if (kind === 'crest') {
    for (let i = 0; i <= 7; i++) { const a = -0.3 + i * 0.2; const y = Math.cos(a) * 0.5, z = Math.sin(a) * -0.95; list.push({ base: [0, y * 0.98, z * 0.98], dir: [0, Math.cos(a), -Math.sin(a)], len: 0.22 + 0.05 * Math.sin(i * 1.3), w: 0.13 }); }
  } else if (kind === 'mohawk') {
    for (let i = 0; i <= 9; i++) { const a = -0.35 + i * 0.27; const y = Math.cos(a) * 0.5, z = Math.sin(a) * -0.95; list.push({ base: [0, y * 0.98, z * 0.98], dir: [0, Math.cos(a), -Math.sin(a)], len: 0.72 + 0.16 * Math.sin(i), w: 0.2 }); }
  } else {
    // espetado: leque de espetos grandes sobre o topo (pontas para cima e para fora), legíveis de frente e ¾
    for (let i = 0; i < 9; i++) {
      const az = -1.2 + i * 0.3;
      const sn = Math.sin(az), cs = Math.cos(az);
      // base sobre a superfície da calota (HC.surf: x/hw, z = zona frontal ou de trás × sqrt(1-u²)), recuada 8% para ficar dentro do cabelo
      const yb = 0.4 + 0.03 * (i % 2), bx = sn * 0.5;
      const inf = infAt(yb, -1), [, hwb, zf, zb] = HC.at(yb);
      const u = Math.max(-1, Math.min(1, bx / Math.max(0.05, hwb + inf)));
      const zs = (cs >= 0 ? zf : zb) + inf;
      const bz = (cs >= 0 ? 1 : -1) * zs * Math.sqrt(Math.max(0, 1 - u * u)) * 0.92;
      list.push({ base: [bx, yb, bz], dir: [sn * 0.6, 1.0, cs * 0.3], len: 0.8 + 0.14 * (i % 3 === 1 ? 1 : 0), w: 0.27 });
    }
  }
  const dirW = d => { const w0 = HC.Rh[0] * d[0] + HC.Rh[1] * d[1] + HC.Rh[2] * d[2], w2 = HC.Rh[6] * d[0] + HC.Rh[7] * d[1] + HC.Rh[8] * d[2]; return w0 * S.pr.sin + w2 * S.pr.cos; };
  list.sort((a, b) => dirW(a.base) - dirW(b.base));
  for (const sp of list) {
    const facing = dirW(sp.base) >= -0.05;
    if (kind !== 'crest' && (which === 'front') !== facing) continue;
    const b = HC.P(...sp.base);
    const tip = HC.P(sp.base[0] + sp.dir[0] * sp.len, sp.base[1] + sp.dir[1] * sp.len * 0.6, sp.base[2] + sp.dir[2] * sp.len);
    const d = norm(tip.x - b.x, tip.y - b.y), w = sp.w * HC.W / 2;
    ctx.beginPath(); ctx.moveTo(b.x - d.y * w, b.y + d.x * w); ctx.quadraticCurveTo(lerp(b.x, tip.x, 0.6) - d.y * w * 0.5, lerp(b.y, tip.y, 0.6) + d.x * w * 0.5, tip.x, tip.y); ctx.quadraticCurveTo(lerp(b.x, tip.x, 0.6) + d.y * w * 0.5, lerp(b.y, tip.y, 0.6) - d.x * w * 0.5, b.x + d.y * w, b.y - d.x * w); ctx.closePath();
    const g = ctx.createLinearGradient(b.x, b.y, tip.x, tip.y);
    g.addColorStop(0, P.root); g.addColorStop(0.55, P.mid); g.addColorStop(1, P.tip);
    ctx.fillStyle = g; ctx.fill(); outline(ctx, S, H.col, 0.8);
  }
}

/** Raspado (buzz/undercut): textura de pontinhos sobre a calota. */
function buzzV3(S, HC, build, H, alpha) {
  const { ctx } = S;
  build(ctx); ctx.fillStyle = rgba(H.col, alpha); ctx.fill();
  if (S.detail < 1) return;
  ctx.save(); build(ctx); ctx.clip();
  const r = S.randFixed(3);
  const o = HC.outline(0);
  const bb = boxOf([...o.L, ...o.R]);
  ctx.fillStyle = rgba(H.dark, 0.4);
  for (let i = 0; i < 70 * S.detail; i++) ctx.fillRect(lerp(bb.x0, bb.x1, r()), lerp(bb.y0 - 0.02, bb.y1, r()), S.px * 1.1, S.px * 1.1);
  ctx.restore();
}

/** Dreads (mechas-corda) ou box braids (trancinhas finas) caindo das laterais e da nuca. */
function ropesV3(S, HC, H, lenKey, inf, front, { braided = false, n = 22, w = 0.14 } = {}) {
  const LEN = { chin: -0.52, shoulder: -0.95, chest: -1.6, midback: -2.3, waist: -3.1, neck: -0.42, jaw: -0.36 };
  const lenY = LEN[lenKey] ?? -1.6;
  const r = S.randFixed(17);
  const items = [];
  for (let i = 0; i < n; i++) {
    let deg = -165 + (330 * i) / (n - 1) + (r() - 0.5) * 8;
    if (Math.abs(deg) < 40) deg = Math.sign(deg || 1) * (40 + Math.abs(deg) * 0.5);
    const c = Math.cos(deg * DEG), sn = Math.sin(deg * DEG);
    const yTop = lerp(0.2, 0.32, r());
    const at = HC.at(yTop);
    const base = [sn * (at[1] + inf * 0.6), yTop, c * ((c >= 0 ? at[2] : at[3]) + inf * 0.6)];
    const isFront = Math.abs(deg) < 95;
    const myLen = lenY + (r() - 0.5) * 0.25;
    const ww = w * (0.85 + r() * 0.3);
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, sw = sway(S, t), y = lerp(yTop, myLen, t);
      let x = base[0], z = base[2];
      if (y < 0.15) {
        const hb = HC.at(Math.max(-0.5, y));
        const out = (Math.max(hb[1], 0.95) + inf * 0.5 + ww * 0.8) * (y < -0.5 ? 1.15 : 1) + (y < -0.6 ? 0.2 : 0);
        x = Math.sign(sn) * Math.max(Math.abs(base[0]), out * Math.max(0.55, Math.abs(sn)));
        z = isFront ? Math.min(Math.max(0.1, c * 0.45), 0.5) + (y < -0.6 ? 0.4 : 0) : Math.min(z, -0.7 - (y < -0.6 ? 0.45 : 0));
      }
      pts.push([x + sw.x, y + sw.y, z + sw.z]);
    }
    items.push({ pts, isFront, depth: sn * S.pr.sin + c * S.pr.cos, w: ww, tone: (r() - 0.5) * 0.4 });
  }
  const sel = items.filter(it => (front ? it.isFront && HC.cos > -0.3 : !it.isFront || HC.cos <= -0.3)).sort((a, b) => a.depth - b.depth);
  for (const it of sel) tubeV3(S, HC, H, it.pts, it.w, { braided, tone: it.tone });
}

/** Cachos/cornrows: linhas curvas sobre a calota seguindo a cabeça. */
function cornrowsV3(S, HC, H, build) {
  const { ctx } = S, P = palette(H);
  ctx.save(); build(ctx); ctx.clip();
  ctx.strokeStyle = rgba(P.mid, 0.95); ctx.lineWidth = HC.W * 0.04; ctx.lineCap = 'round';
  for (let i = -3; i <= 3; i++) {
    const pts = [];
    for (let k = 0; k <= 8; k++) { const a = -0.3 + k * 0.3; const y = Math.cos(a) * 0.48, z = -Math.sin(a) * 0.98; const at = HC.at(y); pts.push(HC.P(i * 0.13 * at[1] * 1.6, y, z)); }
    ctx.beginPath(); smoothPath(ctx, pts, false, 0.5, true); ctx.stroke();
    ctx.strokeStyle = rgba(P.hi, 0.5); ctx.lineWidth = HC.W * 0.012;
    ctx.beginPath(); smoothPath(ctx, pts.map(q => ({ x: q.x - HC.W * 0.012, y: q.y })), false, 0.5, true); ctx.stroke();
    ctx.strokeStyle = rgba(P.mid, 0.95); ctx.lineWidth = HC.W * 0.04;
  }
  ctx.restore();
}

// ---------------------------------------------------------------- API
/** Camada de trás do cabelo fv 3. Retorna false quando o estilo fica com o caminho padrão. */
export function drawHairV3Back(S, HC, H) {
  const p = H.p, ex = p.extra, inf = H.inf;
  const afro = p.tex === 'coily' && (ex === null || ex === 'afro');
  if (p.hidden) return true;
  if (p.line === 'bald' && !p.back) return true;
  if (ex === 'horseshoe') return true; // a coroa sem cabelo é desenhada na camada da frente
  if (ex === 'mohawk' || ex === 'spikes') spikesV3(S, HC, H, ex === 'mohawk' ? 'mohawk' : 'spikes', 'back');
  if (p.back && p.back !== 'none' && ex !== 'boxbraids' && ex !== 'dreads') backMassV3(S, HC, H, p.back, inf * (afro ? 1 : 0.9));
  if (ex === 'ponytail' || ex === 'highpony' || ex === 'braid') {
    const from = ex === 'highpony' ? [0, 0.42, -0.75] : [0, 0.12, -(HC.at(0.12)[3] + inf)];
    const pts = tail(S, HC, from, ex === 'braid' ? -1.9 : ex === 'highpony' ? -1.3 : -1.5);
    if (ex === 'braid') tubeV3(S, HC, H, pts, 0.24, { braided: true }); else tubeV3(S, HC, H, pts, 0.3);
  }
  if ((ex === 'pigtails' || ex === 'twinbraids') && HC.cos <= 0.3) {
    for (const s of [-1, 1]) {
      const pts = tail(S, HC, [s * 0.9, 0.05, -0.35], ex === 'twinbraids' ? -1.6 : -1.2, s, 7, 0.25);
      tubeV3(S, HC, H, pts, ex === 'twinbraids' ? 0.2 : 0.22, { braided: ex === 'twinbraids' });
    }
  }
  if (ex === 'bun' || ex === 'manbun') blobV3(S, HC, H, [0, ex === 'manbun' ? 0.4 : 0.25, -(0.95 + inf)], 0.36);
  if (ex === 'lowbun') blobV3(S, HC, H, [0, -0.2, -(0.9 + inf)], 0.3);
  if (afro) afroV3(S, HC, H);
  if (ex === 'puff') blobV3(S, HC, H, [0, 0.48, -0.55], 0.62, { lobes: 14 });
  if (ex === 'sidebraid' && HC.cos <= -0.2) sideBraidV3(S, HC, H, inf);
  if (ex === 'dreads' || ex === 'boxbraids') ropesV3(S, HC, H, p.back, inf, false, { braided: ex === 'boxbraids', n: ex === 'boxbraids' ? 30 : 22, w: ex === 'boxbraids' ? 0.09 : 0.14 });
  if (ex === 'dreads_tied') { const pts = tail(S, HC, [0, 0.2, -(HC.at(0.2)[3] + inf)], -1.4); for (let i = -2; i <= 2; i++) tubeV3(S, HC, H, pts.map(([x, y, z], k) => [x + i * 0.06 * (1 + k * 0.3), y, z]), 0.13, { tone: i * 0.05 }); }
  return true;
}

/** Caudas (rabo, trança): pontos 3D do topo ao final, caindo atrás. */
function tail(S, HC, from, lenY, side = 0, n = 7, out = 0) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, sw = sway(S, t * 0.9 + 0.1), y = lerp(from[1], lenY, t);
    const below = y < -0.35;
    const z = below ? lerp(from[2], -1.15, clamp(t * 2, 0, 1)) : lerp(from[2], from[2] - 0.1, t);
    const x = from[0] + side * out * Math.sin(t * Math.PI * 0.5);
    pts.push([x + sw.x, y + sw.y, z + sw.z]);
  }
  return pts;
}
function sideBraidV3(S, HC, H, inf) {
  const s = S.r.seed % 2 ? 1 : -1;
  const pts = tail(S, HC, [s * (1.0 + inf * 0.4), 0.05, -0.05], -1.75, s, 8, 0.2).map(([x, y, z]) => [x, y, y < -0.35 ? Math.max(z, 0.3) : z]);
  tubeV3(S, HC, H, pts, 0.13, { braided: true });
}

/** Camada da frente do cabelo fv 3 (calota, franja, laterais, enfeites). Retorna false se não há desenho V3. */
export function drawHairV3Front(S, HC, H) {
  const p = H.p, ex = p.extra;
  const afro = p.tex === 'coily' && (ex === null || ex === 'afro');
  if (p.hidden) return true;
  let inf = afro ? Math.min(H.inf, 0.22) : H.inf;
  inf *= 0.7;
  if (p.line === 'bald') { baldShineV3(S, HC); return true; }
  let tab = hairlineTable(p);
  // V7 cabelo curto sem mechas nas laterais: a orelha aparece (têmpora sobe um pouco, em rampa)
  if (!p.sides || p.sides === 'none') tab = tab.map(([a, y]) => [a, a >= 60 && a <= 110 ? y + 0.05 * Math.sin((a - 60) / 50 * Math.PI) : y]);
  // W4 (cabelo): curly_short com chapéu de aba: as mechas laterais (sideLocksV3) desciam como tiras escuras ao lado do rosto,
  // abaixo da aba. Isolado por camada (w4_cabelo_camadas): sumiam só sem 'side'. Com aba, as laterais ficam presas sob o chapéu.
  const tuckSides = H.st?.id === 'curly_short' && BRIM_HATS.has(S.r.acc?.hat?.id);
  const infAt = capInfV3(S, inf, 0.025);
  if (ex === 'horseshoe') {
    // calvície em ferradura (V3): a coroa fica de fora (recorte elíptico), só laterais e nuca têm cabelo
    const c = capV3(S, HC, infAt, tab);
    const { ctx } = S, cc = HC.P(0, 0.42, -0.02);
    ctx.save();
    ctx.beginPath(); ctx.rect(cc.x - HC.H * 4, cc.y - HC.H * 4, HC.H * 8, HC.H * 8);
    ctx.ellipse(cc.x, cc.y, HC.W * 0.42, HC.H * 0.16, 0, 0, Math.PI * 2);
    ctx.clip('evenodd');
    paintCapV3(S, HC, H, c);
    ctx.restore();
    baldShineV3(S, HC);
    return true;
  }
  if (ex === 'buzz' || ex === 'shaved') { const c = capV3(S, HC, infAt, tab); buzzV3(S, HC, c.build, H, ex === 'buzz' && p.vol < 0.01 ? 0.3 : 0.5); return true; }
  if (ex === 'cornrows') { const c = capV3(S, HC, infAt, tab); buzzV3(S, HC, c.build, H, 0.4); cornrowsV3(S, HC, H, c.build); return true; }
  if (ex === 'mohawk') { const c = capV3(S, HC, infAt, tab); buzzV3(S, HC, c.build, H, 0.4); spikesV3(S, HC, H, 'mohawk', 'front'); return true; }
  if (ex === 'undercut') {
    // laterais raspadas: calota sobe nas têmporas (sem capacete), topo com franja e moicano curto em cyber
    tab = tab.map(([a, y]) => [a, a > 40 ? Math.max(y, 0.2) : y]);
    const c = capV3(S, HC, infAt, tab);
    paintCapV3(S, HC, H, c);
    if (H.st?.id === 'cyber_undercut') spikesV3(S, HC, H, 'crest', 'front');
    drawFringeV3(S, HC, H, inf, tab);
    return true;
  }
  const cap = capV3(S, HC, infAt, tab);
  if (HC.cos > -0.2) castV3(S, HC, cap.build, 0, HC.H * 0.03, 0.9);
  paintCapV3(S, HC, H, cap);
  if ((p.part === 'center' || p.part === 'side') && HC.cos > 0.15 && S.detail > 0) partV3(S, HC, H, inf, p.part === 'center' ? 0 : (S.r.seed % 2 ? 1 : -1) * 0.38);
  if (ex === 'quiff' || p.fringe === 'swoop') blobV3(S, HC, H, [0.1, 0.48, 0.45], 0.42);
  if (ex === 'twinbuns' && HC.cos > -0.2) for (const s of [-1, 1]) blobV3(S, HC, H, [s * 0.62, 0.5, -0.15], 0.3);
  if (ex === 'topknot') blobV3(S, HC, H, [0, 0.62, -0.25], 0.24);
  if (ex === 'spikes') spikesV3(S, HC, H, 'spikes', 'front');
  if (ex === 'afro_puff' || ex === 'puff') { /* volume já na camada de trás */ }
  if (H.st?.id === 'cyber_undercut') spikesV3(S, HC, H, 'crest', 'front');
  drawFringeV3(S, HC, H, inf, tab);
  if (tuckSides) { /* W4 (cabelo): sem mechas laterais sob a aba */ }
  else if (p.sides && p.sides !== 'none' && ex !== 'dreads' && ex !== 'boxbraids') {
    const LEN = { ear: -0.12, neck: -0.42, jaw: -0.36, chin: -0.52, shoulder: -0.95, chest: -1.6, midback: -2.3, waist: -3.1 };
    sideLocksV3(S, HC, H, LEN[p.sides] ?? -0.4, inf, { slim: H.st?.id === 'bob_side' || H.st?.id === 'curly_medium' });
  } else if (!ex || !['undercut', 'mohawk', 'buzz', 'cornrows', 'afro', 'puff'].includes(ex)) {
    // costeleta: mechas curtas de têmpora (anime) em cabelo sem laterais
    if ((!p.back || p.back === 'none') && p.line !== 'receding' && HC.cos > 0.45 && Math.abs(HC.sin) < 0.4) sideLocksV3(S, HC, H, -0.16, inf * 0.8, { w: HC.cos > 0.75 ? 0.45 : 0.28, from: 0.2, light: true });
  }
  if (ex === 'dreads' || ex === 'boxbraids') ropesV3(S, HC, H, p.sides || 'chest', inf, true, { braided: ex === 'boxbraids', n: ex === 'boxbraids' ? 30 : 22, w: ex === 'boxbraids' ? 0.09 : 0.14 });
  if (ex === 'sidebraid' && HC.cos > -0.2) sideBraidV3(S, HC, H, inf);
  if ((ex === 'pigtails' || ex === 'twinbraids') && HC.cos > 0.3) {
    for (const s of [-1, 1]) {
      const pts = tail(S, HC, [s * 0.95, 0.05, -0.1], ex === 'twinbraids' ? -1.6 : -1.2, s, 7, 0.3).map(([x, y, z]) => [x, y, y < -0.45 ? Math.max(z, 0.5) : z]);
      tubeV3(S, HC, H, pts, ex === 'twinbraids' ? 0.2 : 0.22, { braided: ex === 'twinbraids' });
    }
  }
  return true;
}

function baldShineV3(S, HC) {
  const { ctx } = S;
  const p = HC.surf(-0.25, 0.38, 0.02);
  if (p.vis < 0) return;
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, HC.W * 0.25);
  g.addColorStop(0, rgba('#ffffff', 0.25)); g.addColorStop(1, rgba('#ffffff', 0));
  // V9 (3.3): só dentro da cabeça (vazava e o contorno virava uma mancha escura atrás dela)
  ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = g; ctx.fillRect(p.x - HC.W * 0.3, p.y - HC.W * 0.3, HC.W * 0.6, HC.W * 0.6); ctx.restore();
}
