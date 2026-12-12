// V5 — pacote W (pedido 115): partes de monstro de terror no boneco 2,5D (r.horror — horror/spec.js).
// Tudo em 3D projetado pela vista θ (acompanha os 8 lados e as animações), Canvas2D puro (roda no worker):
//  - corpos sem pernas humanas: aracnídeo (abdômen + 8 patas que andam), cauda de serpente, massa amorfa, mortalha de
//    fantasma flutuando; braços extras (4/6), garras, tentáculos, asas rasgadas/de osso, espinhos de osso;
//  - cabeças: sem cabeça (toco), elmo de sino / de cunha (ferro), gaiola, caixa, saco costurado, cacho de olhos, cabeça que
//    se abre em 3 mandíbulas, duas cabeças, caveira, sem rosto; olhos (órbitas vazias escorrendo, olhos demais, ciclope,
//    costurados), bocas (rasgada de orelha a orelha, mandíbula deslocada, costurada, boca na barriga);
//  - costelas expostas, costuras, avental de açougueiro, sangue, materiais de pele (podre, queimada em brasa, retalhos,
//    mofo, veias), arma gigante na mão (cutelo, lâmina enorme, marreta, gancho) arrastando no chão e correntes.
// O pintor (painter.js) chama horrorPose antes de resolver o esqueleto e hx.paint(fase) nos pontos certos da ordem de pintura.
import { app, add3, sub3, sc3, lerp3, mul, rotX, rotY, rotZ, HAND_PRESETS } from '../rig.js';
import { clamp, lerp, mix, shade, rgba, deepen, tubePath, outline, rimLight, roundedPoly, rng, makeCanvas } from './util.js';
import { torsoSurf, torsoSurfLerp, torsoOutline, hull, paintTube, levelEdges } from './body.js';
import { BODY_DEF } from '../../horror/spec.js';

const TAU = Math.PI * 2;
const nrm3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const bbox = pts => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; } return { x0, x1, y0, y1 }; };
const IRON = '#4b4642', BONE = '#d6cab0', BLOOD = '#6a090b', BLOOD_D = '#2a0304';
const ATTACKS = /attack|punch|slap|grab|throw|smash|lunge|cast|shoot/;
const CRAWL = /^hx_(crawl|run4|spiderwalk)/;
const OWN_HEAD = new Set(['sem_cabeca', 'elmo_sino', 'elmo_cunha', 'caixa', 'saco', 'olhos', 'aberta']);

// ---------------------------------------------------------------- pose (antes do esqueleto)
/** Corcunda e arma arrastada (braço direito pendurado para trás) — vale para qualquer animação que não seja ataque. */
export function horrorPose(h, pose, fd) {
  if (!h || !pose || fd?.def?.lying || fd?.def?.seat) return;
  const name = fd?.name || '';
  const crawl = CRAWL.test(name);
  if (h.hunch > 0 && !crawl) {
    pose.spine = { ...(pose.spine || {}), pitch: (pose.spine?.pitch || 0) + 0.5 * h.hunch };
    pose.head = { ...(pose.head || {}), pitch: (pose.head?.pitch || 0) - 0.42 * h.hunch };
  }
  if (h.weapon !== 'nenhuma' && h.drag && !crawl && !ATTACKS.test(name) && !/scream|spasm/.test(name)) {
    const ph = (pose.hx?.ph ?? 0) * TAU;
    pose.armR = { pitch: -0.3 + 0.05 * Math.sin(ph), roll: 0.17, twist: 0.1, elbow: 0.1, wrist: 0.15, hand: 'grip', curl: 0.85, thumb: 0.85, spread: 0 };
    pose.hx = { ...(pose.hx || {}), drag: 1 };
  }
}

// ---------------------------------------------------------------- utilidades de desenho
function tube3(S, P3, W, color, o = {}) {
  const pts = P3.map((p, i) => { const q = S.pr(p); return { x: q.x, y: q.y, l: W[i], r: W[i] }; });
  paintTube(S, pts, color, { gloss: o.gloss ?? 0.25, k: o.k ?? 1, line: o.line ?? 1, rim: o.rim ?? true, skin: !!o.skin, occl: o.occl ?? 0.6, after: o.after, capStart: o.capStart ?? true, capEnd: o.capEnd ?? true });
  return pts;
}
function fillShaded(S, pts, color, { gloss = 0.3, after = null, line = 1, light = 0.22, dark = 0.55 } = {}) {
  const ctx = S.ctx;
  if (pts.length < 3) return;
  const b = bbox(pts);
  ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.fillStyle = color; ctx.fill();
  ctx.save(); ctx.clip();
  const cx = lerp(b.x0, b.x1, 0.36), cy = lerp(b.y0, b.y1, 0.3), R = Math.max(b.x1 - b.x0, b.y1 - b.y0, 0.01);
  const g = ctx.createRadialGradient(cx, cy, R * 0.04, cx, cy, R * 0.8);
  g.addColorStop(0, rgba(S.L.light, light + gloss * 0.25)); g.addColorStop(0.42, rgba(S.L.light, 0)); g.addColorStop(1, rgba(S.L.shadow, dark * S.L.contrast));
  ctx.fillStyle = g; ctx.fillRect(b.x0 - 0.02, b.y0 - 0.02, b.x1 - b.x0 + 0.04, b.y1 - b.y0 + 0.04);
  if (after) after(ctx, b);
  ctx.beginPath(); roundedPoly(ctx, pts, true); rimLight(ctx, S, b.x0, b.x1, S.rimW, 0.7);
  ctx.restore();
  if (line) { ctx.beginPath(); roundedPoly(ctx, pts, true); outline(ctx, S, color, line); }
}
/** Elipsoide (centro c, rotação R, raios) → contorno convexo projetado. */
function ellipsoid(S, c, R, rx, ry, rz) {
  const out = [];
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU;
    for (const b of [-1.25, -0.7, 0, 0.7, 1.25]) { const cb = Math.cos(b); out.push(S.pr(add3(c, app(R, [Math.cos(a) * rx * cb, Math.sin(b) * ry, Math.sin(a) * rz * cb])))); }
  }
  out.push(S.pr(add3(c, app(R, [0, ry, 0]))), S.pr(add3(c, app(R, [0, -ry, 0]))));
  return hull(out);
}
/** Direção da luz (frente-esquerda-cima da tela) no espaço do corpo. */
function lightDir(S) { const s = S.pr.sin, c = S.pr.cos; return nrm3([0.7 * s - 0.5 * c, 0.6, 0.7 * c + 0.5 * s]); }
/** Poliedro convexo (vértices 3D, faces CCW vistas de fora) com faces sombreadas e contorno. */
function poly(S, V, F, color, { rust = 0, seed = 1, spec = 0.35, edge = 0.6, after = null, smooth = false } = {}) {
  const ctx = S.ctx;
  const P = V.map(v => S.pr(v));
  const view = [S.pr.sin, 0, S.pr.cos];
  const L = lightDir(S);
  const faces = [];
  for (const f of F) {
    const n = nrm3(cross3(sub3(V[f[1]], V[f[0]]), sub3(V[f[2]], V[f[0]])));
    const fv = dot3(n, view);
    if (fv <= 0.002) continue;
    let d = 0; for (const i of f) d += P[i].d; d /= f.length;
    faces.push({ f, n, fv, d });
  }
  faces.sort((a, b) => a.d - b.d);
  const R = rng(seed * 31 + 7);
  for (const F0 of faces) {
    const lit = clamp(0.28 + 0.72 * Math.max(0, dot3(F0.n, L)), 0, 1);
    const base = mix(shade(color, -0.55), mix(color, '#ffffff', 0.18), lit);
    ctx.beginPath(); ctx.moveTo(P[F0.f[0]].x, P[F0.f[0]].y); for (const i of F0.f) ctx.lineTo(P[i].x, P[i].y); ctx.closePath();
    ctx.fillStyle = base; ctx.fill();
    ctx.save(); ctx.clip();
    const b = bbox(F0.f.map(i => P[i]));
    if (spec > 0) { const g = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1); g.addColorStop(0, rgba('#ffffff', spec * lit * 0.35)); g.addColorStop(0.5, rgba('#ffffff', 0)); g.addColorStop(1, rgba('#000000', 0.25)); ctx.fillStyle = g; ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
    if (rust > 0 && S.detail > 0) for (let k = 0; k < 6; k++) { const x = lerp(b.x0, b.x1, R()), y = lerp(b.y0, b.y1, R()), r = (b.x1 - b.x0 + b.y1 - b.y0) * (0.05 + R() * 0.12); const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(R() < 0.5 ? '#6a3418' : '#4a1a0a', 0.55 * rust)); g.addColorStop(1, rgba('#6a3418', 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
    if (after) after(ctx, F0, P);
    ctx.restore();
    if (!smooth) { ctx.strokeStyle = rgba(deepen(color, 0.8), edge); ctx.lineWidth = S.px * 1.3; ctx.stroke(); }
  }
  if (smooth && faces.length) { const H = hull(P); ctx.beginPath(); ctx.moveTo(H[0].x, H[0].y); for (const q of H) ctx.lineTo(q.x, q.y); ctx.closePath(); ctx.strokeStyle = rgba(deepen(color, 0.8), 0.8); ctx.lineWidth = S.px * 1.4; ctx.stroke(); }
  return { P, faces };
}
function eyeball(S, x, y, r, gx = 0, gy = 0, iris = '#a01414', lid = 0) {
  const ctx = S.ctx;
  if (r < S.px * 0.8) return;
  ctx.fillStyle = rgba('#1a0505', 0.85); ctx.beginPath(); ctx.ellipse(x, y, r * 1.3, r * 1.18, 0, 0, TAU); ctx.fill();
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, '#fffbe8'); g.addColorStop(0.7, '#e0d2b4'); g.addColorStop(1, '#9a7a62');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  if (S.detail > 0) { ctx.strokeStyle = rgba('#b01818', 0.6); ctx.lineWidth = Math.max(S.px * 0.7, r * 0.05); for (let k = 0; k < 4; k++) { const a = k * 1.7 + x * 50; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95); ctx.quadraticCurveTo(x + Math.cos(a + 0.3) * r * 0.6, y + Math.sin(a + 0.3) * r * 0.6, x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45); ctx.stroke(); } }
  const ix = x + gx * r * 0.42, iy = y + gy * r * 0.42;
  ctx.fillStyle = iris; ctx.beginPath(); ctx.arc(ix, iy, r * 0.46, 0, TAU); ctx.fill();
  ctx.fillStyle = '#050202'; ctx.beginPath(); ctx.arc(ix, iy, r * 0.17, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(ix - r * 0.16, iy - r * 0.18, r * 0.1, 0, TAU); ctx.fill();
  if (lid > 0) { ctx.fillStyle = S.skin; ctx.beginPath(); ctx.ellipse(x, y - r * (1 - lid), r * 1.05, r * lid, 0, 0, TAU); ctx.fill(); }
  ctx.strokeStyle = rgba('#140404', 0.8); ctx.lineWidth = S.px * 1.1; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
}
/** Dentes ao longo de uma polilinha 2D, apontando para dir (vetor unitário na tela). */
function teethAlong(ctx, pts, dir, len, R, col = '#e6dcc0') {
  ctx.fillStyle = col; ctx.strokeStyle = 'rgba(40,20,10,0.55)'; ctx.lineWidth = len * 0.06;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], l = len * (0.6 + R() * 0.8);
    const m = { x: (a.x + b.x) / 2 + dir.x * l, y: (a.y + b.y) / 2 + dir.y * l };
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(m.x, m.y); ctx.lineTo(b.x, b.y); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}
function drips(ctx, S, x, y, n, len, R, col = BLOOD) {
  ctx.strokeStyle = col; ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) { const l = len * (0.3 + R()), w = Math.max(S.px, len * 0.09 * (0.5 + R())); const dx = (R() - 0.5) * len * 0.5; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x + dx, y); ctx.lineTo(x + dx + (R() - 0.5) * w, y + l); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + dx, y + l, w * 0.75, 0, TAU); ctx.fill(); }
}
function splat(ctx, S, x, y, r, R, col = BLOOD) {
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.6 + R() * 0.4), R() * 3, 0, TAU); ctx.fill();
  for (let k = 0; k < 5; k++) { const a = R() * TAU, d = r * (0.9 + R() * 0.9); ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.12 + R() * 0.25), 0, TAU); ctx.fill(); }
  drips(ctx, S, x, y + r * 0.4, 1 + Math.floor(R() * 2), r * 2.2, R, col);
}
function stitchLine(ctx, S, pts, w) {
  if (pts.length < 2) return;
  ctx.strokeStyle = rgba('#3a1010', 0.75); ctx.lineWidth = Math.max(S.px, w * 0.5);
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts) ctx.lineTo(p.x, p.y); ctx.stroke();
  ctx.strokeStyle = rgba('#140808', 0.9); ctx.lineWidth = Math.max(S.px * 0.8, w * 0.35);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const n = Math.max(1, Math.round(l / (w * 3)));
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = a.x + dx * t, y = a.y + dy * t; ctx.beginPath(); ctx.moveTo(x - nx * w * 1.6 - dx / l * w * 0.5, y - ny * w * 1.6 - dy / l * w * 0.5); ctx.lineTo(x + nx * w * 1.6 + dx / l * w * 0.5, y + ny * w * 1.6 + dy / l * w * 0.5); ctx.stroke(); }
  }
}

// ---------------------------------------------------------------- padrões de pele (ladrilho em cache, como os da raça)
const TILE = 64;
const _tiles = new Map();
const TILE_UNITS = { veias: 0.2, podre: 0.24, queimada: 0.3, costurada: 0.34, mofo: 0.2, palida: 0.26, sangue: 0.22, metal: 0.22, quitina: 0.17 }; // V8 P-WAR: + metal, quitina
function tileFor(kind, base, amt = 1) {
  const key = kind + base + amt;
  let c = _tiles.get(key);
  if (c) return c;
  c = makeCanvas(TILE, TILE);
  const g = c.getContext('2d');
  const R = rng(kind.length * 131 + 17);
  const T = TILE;
  g.lineCap = 'round'; g.lineJoin = 'round';
  const wrap = fn => { for (const dx of [-T, 0, T]) for (const dy of [-T, 0, T]) { g.save(); g.translate(dx, dy); fn(); g.restore(); } };
  const vein = (col, a, w) => { for (let i = 0; i < 6; i++) { let x = R() * T, y = R() * T, ang = R() * TAU; const pts = [[x, y]]; for (let k = 0; k < 7; k++) { ang += (R() - 0.5) * 1.1; x += Math.cos(ang) * 6; y += Math.sin(ang) * 6; pts.push([x, y]); } wrap(() => { g.strokeStyle = rgba(col, a); g.lineWidth = w; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts) g.lineTo(p[0], p[1]); g.stroke(); g.lineWidth = w * 0.5; g.beginPath(); g.moveTo(pts[3][0], pts[3][1]); g.lineTo(pts[3][0] + (R() - 0.5) * 14, pts[3][1] + (R() - 0.5) * 14); g.stroke(); }); } };
  if (kind === 'veias') vein('#3a1240', 0.5, 1.6);
  else if (kind === 'palida') vein('#4a5a8a', 0.22, 1.1);
  else if (kind === 'podre') {
    for (let i = 0; i < 10; i++) { const x = R() * T, y = R() * T, r = 3 + R() * 9; const cc = R() < 0.5 ? '#2e3a1a' : '#4a2a20'; wrap(() => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(cc, 0.6)); gr.addColorStop(1, rgba(cc, 0)); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }); }
    vein('#1e2a10', 0.35, 1.2);
    for (let i = 0; i < 14; i++) { const x = R() * T, y = R() * T; wrap(() => { g.fillStyle = rgba('#1a1408', 0.5); g.beginPath(); g.arc(x, y, 0.8 + R() * 1.2, 0, TAU); g.fill(); }); }
  } else if (kind === 'queimada') {
    for (let i = 0; i < 9; i++) { const x = R() * T, y = R() * T, r = 5 + R() * 10; wrap(() => { g.fillStyle = rgba('#0c0806', 0.6); g.beginPath(); g.ellipse(x, y, r, r * (0.5 + R() * 0.5), R() * 3, 0, TAU); g.fill(); }); }
    for (let i = 0; i < 6; i++) { let x = R() * T, y = R() * T; const pts = [[x, y]]; for (let k = 0; k < 5; k++) { x += (R() - 0.5) * 16; y += (R() - 0.5) * 16; pts.push([x, y]); } wrap(() => { for (const [w, cc, a] of [[3.2, '#ff5a10', 0.35], [1.4, '#ffc040', 0.85]]) { g.strokeStyle = rgba(cc, a); g.lineWidth = w; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts) g.lineTo(p[0], p[1]); g.stroke(); } }); }
  } else if (kind === 'costurada') {
    const tones = [shade(base, 0.12), shade(base, -0.18), mix(base, '#c07070', 0.3), mix(base, '#e0d0b0', 0.25)];
    const cells = [[0, 0, 34, 30], [34, 0, 30, 38], [0, 30, 26, 34], [26, 38, 38, 26]];
    cells.forEach(([x, y, w, hh], i) => { g.fillStyle = rgba(tones[i], 0.55); g.beginPath(); g.moveTo(x + 2, y + 1); g.lineTo(x + w - 1, y + 3); g.lineTo(x + w - 2, y + hh - 1); g.lineTo(x + 1, y + hh - 2); g.closePath(); g.fill(); });
    g.strokeStyle = 'rgba(30,10,10,0.75)'; g.lineWidth = 1.2;
    for (const [x0, y0, x1, y1] of [[34, 0, 34, 38], [0, 30, 34, 30], [26, 30, 26, 64], [26, 38, 64, 38]]) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); const n = 6, dx = (x1 - x0) / n, dy = (y1 - y0) / n; for (let k = 0; k <= n; k++) { const x = x0 + dx * k, y = y0 + dy * k; g.beginPath(); g.moveTo(x - (dy ? 3 : 1), y - (dx ? 3 : 1)); g.lineTo(x + (dy ? 3 : 1), y + (dx ? 3 : 1)); g.stroke(); } }
  } else if (kind === 'mofo') {
    for (let i = 0; i < 12; i++) { const x = R() * T, y = R() * T, r = 2 + R() * 7; wrap(() => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(R() < 0.5 ? '#e8f0d8' : '#9ab070', 0.75)); gr.addColorStop(0.6, rgba('#6a8a4a', 0.35)); gr.addColorStop(1, rgba('#6a8a4a', 0)); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }); }
    for (let i = 0; i < 20; i++) { const x = R() * T, y = R() * T; wrap(() => { g.fillStyle = rgba('#20280e', 0.55); g.fillRect(x, y, 1.2, 1.2); }); }
  } else if (kind === 'metal') {
    // V8 P-WAR: metal negro desgastado — riscos claros, manchas de ferrugem e quinas gastas
    g.fillStyle = rgba('#07080a', 0.35); g.fillRect(0, 0, T, T);
    for (let i = 0; i < 22; i++) { const x = R() * T, y = R() * T, l = 4 + R() * 12, a = R() * 0.6 - 0.3; wrap(() => { g.strokeStyle = rgba('#a8aeb8', 0.1 + R() * 0.22); g.lineWidth = 0.7; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }); }
    for (let i = 0; i < 7; i++) { const x = R() * T, y = R() * T, r = 2 + R() * 6; wrap(() => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba('#6a3a1c', 0.55)); gr.addColorStop(1, rgba('#6a3a1c', 0)); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }); }
    for (const y of [20, 46]) { g.strokeStyle = rgba('#000', 0.55); g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, y); g.lineTo(T, y); g.stroke(); g.strokeStyle = rgba('#8a9098', 0.18); g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, y + 1.4); g.lineTo(T, y + 1.4); g.stroke(); }
  } else if (kind === 'quitina') {
    // V8 P-WAR: quitina lustrosa (rugosidade 0,25) — escamas em arco sobrepostas com brilho especular e frestas escuras
    const rows = 4, cols = 4, cw = T / cols, ch = T / rows;
    for (let r = rows; r >= 0; r--) for (let c = -1; c <= cols; c++) {
      const x = c * cw + (r % 2 ? cw / 2 : 0), y = r * ch;
      wrap(() => {
        const gr = g.createLinearGradient(x, y - ch * 0.4, x, y + ch * 1.1); gr.addColorStop(0, rgba('#ffffff', 0.34)); gr.addColorStop(0.25, rgba('#ffffff', 0.04)); gr.addColorStop(0.7, rgba('#000', 0.14)); gr.addColorStop(1, rgba('#000', 0.5));
        g.fillStyle = gr; g.beginPath(); g.moveTo(x - cw * 0.52, y); g.quadraticCurveTo(x, y - ch * 0.7, x + cw * 0.52, y); g.lineTo(x + cw * 0.46, y + ch * 0.95); g.quadraticCurveTo(x, y + ch * 1.15, x - cw * 0.46, y + ch * 0.95); g.closePath(); g.fill();
        g.strokeStyle = rgba('#05060a', 0.75); g.lineWidth = 1.1; g.stroke();
        g.strokeStyle = rgba('#ffffff', 0.5); g.lineWidth = 0.8; g.beginPath(); g.moveTo(x - cw * 0.3, y + ch * 0.12); g.quadraticCurveTo(x - cw * 0.05, y - ch * 0.15, x + cw * 0.18, y + ch * 0.08); g.stroke();
      });
    }
  } else if (kind === 'sangue') {
    for (let i = 0; i < 4; i++) { const x = R() * T, y = R() * T * 0.6, r = 2 + R() * 4; wrap(() => { g.fillStyle = rgba('#5a0608', 0.85 * amt); g.beginPath(); g.ellipse(x, y, r, r * 0.8, 0, 0, TAU); g.fill(); g.strokeStyle = rgba('#5a0608', 0.8 * amt); g.lineWidth = 1 + R() * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 2, y + 10 + R() * 22); g.stroke(); }); }
    for (let i = 0; i < 8; i++) { const x = R() * T, y = R() * T; wrap(() => { g.fillStyle = rgba('#7a0a0c', 0.7 * amt); g.beginPath(); g.arc(x, y, 0.6 + R() * 1.4, 0, TAU); g.fill(); }); }
  }
  if (_tiles.size > 40) _tiles.delete(_tiles.keys().next().value);
  _tiles.set(key, c);
  return c;
}
function fillTile(ctx, kind, base, box, amt = 1, alpha = 1) {
  const tile = tileFor(kind, base, amt);
  const pat = ctx.createPattern(tile, 'repeat');
  if (!pat) return;
  const s = (TILE_UNITS[kind] || 0.2) / TILE;
  try { if (typeof DOMMatrix === 'undefined') return; pat.setTransform(new DOMMatrix([s, 0, 0, s, 0, 0])); } catch { return; }
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = pat;
  ctx.fillRect(box.x0 - 0.02, box.y0 - 0.02, box.x1 - box.x0 + 0.04, box.y1 - box.y0 + 0.04);
  ctx.restore();
}

// ---------------------------------------------------------------- braços extras (cinemática igual à do rig.solve)
function armFK(D, J, s, A, drop, back, k) {
  const Rc = J.Rc, lev = J.levels[2];
  const pitch = A.pitch || 0, roll = A.roll || 0;
  const sx = s * (D.SW - D.armW * 0.44) * (1 - 0.1 * k);
  const S0 = add3(lev.c, app(Rc, [sx, -0.014 - drop, -0.012 - back]));
  const Ra = mul(mul(Rc, rotZ(s * (0.07 + roll))), rotX(-pitch));
  const Rt = mul(Ra, rotY(s * (A.twist || 0)));
  const E = add3(S0, app(Ra, [0, -D.upper * (1 - 0.06 * k), 0]));
  const Rf = mul(Rt, rotX(-(A.elbow || 0)));
  const W = add3(E, app(Rf, [0, -D.fore, 0]));
  const Rw = mul(Rf, rotX(-(A.wrist || 0)));
  const T = add3(W, app(Rw, [0, -D.hand, 0]));
  const hp = HAND_PRESETS[A.hand] || HAND_PRESETS.claw;
  return { S: S0, E, W, T, Ra, Rf, Rw, side: s, hand: A.hand || 'claw', up: 0, shrug: 0, curl: A.curl ?? hp.curl, spread: A.spread ?? hp.spread, thumb: A.thumb ?? hp.thumb, point: 0, hole: 0, claw: hp.claw || 0, elbowBend: A.elbow || 0, extra: k };
}

// ---------------------------------------------------------------- deslocamento do esqueleto (corpos sem pernas)
function shiftJ(J, dy) {
  if (!dy) return;
  const done = new Set();
  const sh = p => { if (!p || done.has(p)) return; done.add(p); p[1] += dy; };
  sh(J.P0); for (const l of J.levels) sh(l.c);
  sh(J.neckBase); sh(J.neckTop); sh(J.head);
  for (const k of ['armL', 'armR']) for (const p of ['S', 'E', 'W', 'T']) sh(J[k][p]);
  for (const k of ['legL', 'legR']) for (const p of ['H', 'K', 'A', 'heel', 'toe', 'ball']) sh(J[k][p]);
}

const EXPR_BOOST = {
  grito: { open: 0.62, lid: 1.35, brows: 0.95, inner: 1.05, pupil: 0.22, wide: 0.82, teeth: true },
  sorriso: { smile: 1, wide: 1.45, lid: 1.32, low: 0.15, pupil: 0.25, teeth: true, open: 0.14 },
  raiva: { brows: -1, inner: -1.3, lid: 1.2, pupil: 0.2, open: 0.55, teeth: true, sneer: 1, vein: 1 },
  vazio: { lid: 1.12, pupil: 0.12, smile: 0, open: 0.05, brows: 0, inner: 0 },
  dor: { brows: -0.3, inner: 1, lid: 0.5, open: 0.6, teeth: true, wide: 1.2 },
};

// ---------------------------------------------------------------- preparação (por quadro)
/** Cria o objeto de pintura do monstro (S.hx). api = { drawArm(S, A), makeHead(S), drawHead(S, HC, o) } do painter. */
export function horrorPrep(S, fd, api) {
  const h = S.r.horror;
  const B = BODY_DEF[h.body] || BODY_DEF.humano;
  const J = S.J, D = S.D;
  const hp = S.pose.hx || {};
  const ph = Number.isFinite(hp.ph) ? hp.ph : fd.t || 0;
  const mv = hp.mv || 0;
  const hx = { h, B, ph, mv, drag: !!hp.drag, noLegs: !!B.noLegs, ownHead: OWN_HEAD.has(h.head), extraArms: [], bb: [], api, seed: (S.r.seed | 0) + 7 };
  // corpo baixo (serpente/massa) ou flutuando (fantasma)
  if (B.drop && !fd.def.lying) shiftJ(J, -B.drop);
  if (B.lift && !fd.def.lying) shiftJ(J, B.lift + 0.03 * Math.sin(ph * TAU * 2));
  // duas cabeças: a original vai um pouco para o lado e inclina
  if (h.head === 'dupla') { J.head = add3(J.head, app(J.Rc, [0.045, -0.005, 0])); J.Rh = mul(J.Rh, rotZ(-0.22)); }
  // expressão exagerada (se a animação não manda outra)
  if (!fd.face?.expr) S.expr = { ...S.expr, ...(EXPR_BOOST[h.face] || {}), open: Math.max(S.expr.open || 0, EXPR_BOOST[h.face]?.open || 0) };
  if (h.mouth === 'costurada' || h.mouth === 'rasgada' || h.mouth === 'mandibula') { hx.mouthOpen = S.expr.open || 0; S.expr = { ...S.expr, open: h.mouth === 'costurada' ? 0 : Math.min(0.08, S.expr.open), smile: h.mouth === 'costurada' ? -0.1 : S.expr.smile, teeth: false }; }
  else hx.mouthOpen = S.expr.open || 0;
  if (h.head === 'sem_rosto' || h.head === 'caveira' || h.eyes === 'nenhum' && h.head === 'sem_rosto') S.noFace = true;
  // braços extras: pose do braço oposto (contrafase), mais abertos e com espasmos
  const pairs = (h.arms - 2) / 2;
  for (let k = 1; k <= pairs; k++) for (const s of [1, -1]) {
    const src = (s > 0 ? S.pose.armR : S.pose.armL) || {};
    const tw = Math.sin(ph * TAU * 3 + k * 1.7 + s) * 0.5 + Math.sin(ph * TAU * 7 + k) * 0.25;
    const A = { pitch: (src.pitch || 0) * 0.75 + 0.12 * k + 0.16 * tw, roll: Math.max(0.15, (src.roll || 0.1)) + 0.3 * k, twist: 0.25, elbow: (src.elbow || 0.3) * 0.7 + 0.45 + 0.2 * tw, wrist: 0.15, hand: 'claw' };
    hx.extraArms.push(armFK(D, J, s, A, 0.085 * k, 0.025 * k, k));
  }
  // pele: material e sangue por cima do padrão da raça
  const mat = h.material;
  const tileKind = ['veias', 'podre', 'queimada', 'costurada', 'mofo', 'palida', 'metal', 'quitina'].includes(mat) ? mat : null; // V8 P-WAR: + metal, quitina
  if (tileKind || h.blood > 0.05) {
    const prev = S.skinFx;
    S.skinFx = (c, box) => { prev?.(c, box); if (S.detail < 1 || !box) return; if (tileKind) fillTile(c, tileKind, S.skin, box, 1, tileKind === 'palida' ? 0.7 : tileKind === 'quitina' ? 0.95 : 0.9); if (h.blood > 0.05) fillTile(c, 'sangue', '', box, 1, clamp(h.blood * 1.1, 0, 1)); };
  }
  if (mat === 'queimada') S.L = { ...S.L, rim: '#ff6a20', rimA: 0.75 };
  if (mat === 'quitina') S.L = { ...S.L, rim: S.r.feat?.glow || '#9aff6a', rimA: 0.5 }; // V8 P-WAR: brilho de recorte lustroso (bio-luminescência)
  if (mat === 'metal') S.L = { ...S.L, rim: S.r.feat?.glow || '#39ff14', rimA: 0.55 }; // V8 P-WAR: recorte neon do autômato
  if (h.body === 'fantasma' || h.ghost > 0.3) S.L = { ...S.L, rim: '#b8e0ff', rimA: 0.8 };
  // caixa de acabamento (contorno) inclui patas, cauda, asas e arma
  const P0 = J.P0;
  if (h.body === 'aranha' || h.body === 'inseto') for (const s of [-1, 1]) hx.bb.push([P0[0] + s * 0.45, 0, P0[2]], [P0[0], 0.05, P0[2] - 0.5], [P0[0], 0.05, P0[2] + 0.4]); // V8 P4: o inseto cabe na mesma caixa da aranha
  if (h.body === 'serpente') hx.bb.push([P0[0] + 0.35, 0, P0[2] - 0.45], [P0[0] - 0.35, 0, P0[2] + 0.2]);
  if (h.body === 'massa') hx.bb.push([P0[0] + 0.4, 0, P0[2]], [P0[0] - 0.4, 0, P0[2]], [P0[0], 0, P0[2] + 0.35], [P0[0], 0, P0[2] - 0.35]);
  if (h.body === 'fantasma') hx.bb.push([P0[0], 0, P0[2]]);
  if (h.wings !== 'nenhuma') { const c = J.levels[2].c; hx.bb.push(add3(c, [0.5, 0.35, -0.2]), add3(c, [-0.5, 0.35, -0.2]), add3(c, [0, -0.4, -0.3])); }
  if (h.chains > 0) hx.bb.push([P0[0], 0, P0[2] - 0.5]);
  if (h.weapon !== 'nenhuma') { const W = J.armR.T; hx.bb.push([W[0] - 0.4, 0, W[2] - 0.6], [W[0] + 0.4, W[1] + 0.8, W[2] + 0.6]); }
  if (h.tentacles) { const c = J.levels[3].c; hx.bb.push(add3(c, [0.5, 0.3, -0.4]), add3(c, [-0.5, 0.3, -0.4])); }
  for (const A of hx.extraArms) hx.bb.push(A.T, A.E);
  // V8 P4: armação de quitina (Enxame) ou de metal esquelético (Sepulcro) — mesmas juntas, outro desenho; o pintor chama estes ganchos no lugar da pele
  if (h.frame === 'metal') { hx.frameArm = A => metalArm(S, hx, A); hx.frameLeg = Lg => metalLeg(S, hx, Lg); hx.frameNeck = () => metalNeck(S, hx); hx.frameTorso = () => metalTorso(S, hx); }
  else if (h.frame === 'quitina') { hx.frameArm = A => chitinArm(S, hx, A); if (!B.noLegs) hx.frameLeg = Lg => chitinLeg(S, hx, Lg); }
  hx.paint = (phase, HC) => paintPhase(S, hx, phase, HC);
  hx.held = A => held(S, hx, A);
  return hx;
}

function paintPhase(S, hx, phase, HC) {
  const h = hx.h;
  const facing = Math.cos(S.theta - S.J.yawAt[3]);
  if (phase === 'behind') {
    if (h.wings !== 'nenhuma') wings(S, hx, 'behind');
    if (h.tentacles) tentacles(S, hx, 'behind');
    if (h.spikes && facing > -0.2) spikes(S, hx);
    if (h.plates && facing > -0.2) dorsalPlates(S, hx); // V8 P-WAR
    if (h.body === 'aranha') spider(S, hx, 'behind');
    if (h.body === 'inseto') insect(S, hx, 'behind'); // V8 P4
    if (h.body === 'serpente') serpent(S, hx, 'behind');
    if (h.chains) chains(S, hx, 'behind');
    for (const A of hx.extraArms) { if (hx.frameArm) hx.frameArm(A); else hx.api.drawArm(S, A); held(S, hx, A); }
  } else if (phase === 'torso') {
    if (h.clothes === 'avental') apron(S, hx, facing);
    if (h.ribs && facing > 0.12 && h.frame !== 'metal') ribs(S, hx); // V8 P4: a armação de metal já tem as próprias costelas
    if (h.stitches) torsoStitches(S, hx, facing);
    if (h.bellyMouth && facing > 0.2) bellyMouth(S, hx);
    if (h.blood > 0.15) torsoBlood(S, hx, facing);
    if (h.body === 'massa') mass(S, hx);
    if (h.body === 'fantasma') shroud(S, hx);
    if (h.plates && facing > 0.12) bellyPlates(S, hx, facing); // V8 P-WAR
    if (h.core && facing > 0.12) chestCore(S, hx); // V8 P-WAR
  } else if (phase === 'front') {
    if (h.body === 'aranha') spider(S, hx, 'front');
    if (h.body === 'inseto') insect(S, hx, 'front'); // V8 P4
    if (h.body === 'serpente') serpent(S, hx, 'front');
    if (h.tentacles) tentacles(S, hx, 'front');
    if (h.wings !== 'nenhuma') wings(S, hx, 'front');
    if (h.spikes && facing <= -0.2) spikes(S, hx);
    if (h.plates && facing <= -0.2) dorsalPlates(S, hx); // V8 P-WAR
    if (h.chains) chains(S, hx, 'front');
  } else if (phase === 'head') ownHead(S, hx, HC);
  else if (phase === 'headBack') {
    if (h.head === 'caveira') { hx._skin = S.skin; S.skin = h.frame === 'metal' ? mix('#8a909c', S.skin, 0.22) : mix(h.material === 'metal' ? '#3a3d46' : h.material === 'quitina' ? '#566044' : BONE, S.skin, h.material === 'metal' || h.material === 'quitina' ? 0.4 : 0.22); } // V8 P4: caveira de aço desgastado na armação de metal
    if (h.head === 'gaiola') cage(S, hx, HC, 'back');
    if (h.head === 'dupla') twinHead(S, hx, HC, 'back');
  } else if (phase === 'face') {
    faceOverlays(S, hx, HC);
    if (hx._skin) { S.skin = hx._skin; hx._skin = null; }
    if (h.head === 'gaiola') cage(S, hx, HC, 'front');
    if (h.head === 'dupla') twinHead(S, hx, HC, 'front');
  }
}

// ---------------------------------------------------------------- mão: garras e arma
function held(S, hx, A) {
  const h = hx.h;
  if (h.blades) bladeArm(S, hx, A); // V8 P-WAR: lâmina orgânica no lugar das garras
  else if (h.claws || A.extra) claws(S, hx, A);
  if (A.side < 0 && !A.extra && h.weapon !== 'nenhuma') weapon(S, hx, A);
}
function claws(S, hx, A) {
  const ctx = S.ctx, D = S.D;
  const bone = app(A.Rw, [0, -1, 0]), side = app(A.Rw, [1, 0, 0]), fwd = app(A.Rw, [0, 0, 1]);
  const len = 0.05 * (1 + (hx.h.limbs || 0) * 0.6) * (A.extra ? 0.85 : 1);
  const col = mix(BONE, '#3a3028', 0.35);
  const curl = clamp(A.curl ?? 0.4, 0, 1);
  // pontas dos dedos (a mão dobrada fica mais perto da palma) e direção das garras
  const tipC = add3(A.W, add3(sc3(bone, D.hand * (0.95 - 0.4 * curl)), sc3(fwd, D.hand * 0.32 * curl)));
  const dir = nrm3(add3(sc3(bone, 1 - curl * 0.55), sc3(fwd, 0.25 + curl * 0.7)));
  for (let i = 0; i < 4; i++) {
    const f = (i - 1.5) / 1.5;
    const base = add3(tipC, sc3(side, f * D.palmW * 0.42 * A.side));
    const p1 = add3(base, add3(sc3(dir, len * 0.55), sc3(fwd, len * 0.06)));
    const p2 = add3(base, add3(sc3(dir, len), sc3(fwd, len * 0.3)));
    const P = [base, p1, p2].map(p => S.pr(p));
    ctx.fillStyle = col; ctx.beginPath();
    const w = D.fingerW * 0.55;
    ctx.moveTo(P[0].x - w, P[0].y); ctx.quadraticCurveTo(P[1].x - w * 0.6, P[1].y, P[2].x, P[2].y); ctx.quadraticCurveTo(P[1].x + w * 0.6, P[1].y, P[0].x + w, P[0].y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgba('#1a1410', 0.7); ctx.lineWidth = S.px; ctx.stroke();
  }
}
/** Arma gigante: cutelo, lâmina enorme, marreta ou gancho; arrastada (ponta no chão, atrás) quando pose.hx.drag. */
function weapon(S, hx, A) {
  const h = hx.h, ctx = S.ctx;
  const G = lerp3(A.W, A.T, 0.55);
  const L = { cutelo: 0.46, lamina: 0.82, marreta: 0.62, gancho: 0.3, bastao: 0.72 }[h.weapon] || 0.5;
  const bone = nrm3(sub3(A.T, A.W)), thumb = app(A.Rw, [0, 0, 1]);
  let d;
  if (hx.drag) {
    const gy = G[1] - 0.012;
    const back = Math.sqrt(Math.max(0.0004, L * L - gy * gy));
    const tip = [G[0] - 0.03 * A.side, 0.012, G[2] - back];
    d = nrm3(sub3(tip, G));
  } else d = nrm3(add3(sc3(thumb, 0.68), sc3(bone, 0.42)));
  const sideA = app(A.Rw, [1, 0, 0]);
  let w = nrm3(cross3(d, sideA));
  if (dot3(w, [0, 1, 0]) < 0 && hx.drag) w = sc3(w, -1); // gume para baixo quando arrasta
  const at = (t, u) => add3(G, add3(sc3(d, t), sc3(w, u)));
  const R = rng(hx.seed + 91);
  const metal = '#8a8e92';
  const blade = (pts3, col, thick = 0.006) => {
    const back3 = pts3.map(p => add3(p, sc3(sideA, thick)));
    const pb = back3.map(p => S.pr(p)), pf = pts3.map(p => S.pr(p));
    const view = [S.pr.sin, 0, S.pr.cos];
    const facing = dot3(sideA, view);
    const far = facing > 0 ? pb : pf, near = facing > 0 ? pf : pb;
    ctx.beginPath(); ctx.moveTo(far[0].x, far[0].y); for (const p of far) ctx.lineTo(p.x, p.y); ctx.closePath(); ctx.fillStyle = shade(col, -0.5); ctx.fill();
    // borda (espessura)
    for (let i = 0; i < near.length; i++) { const j = (i + 1) % near.length; ctx.beginPath(); ctx.moveTo(near[i].x, near[i].y); ctx.lineTo(near[j].x, near[j].y); ctx.lineTo(far[j].x, far[j].y); ctx.lineTo(far[i].x, far[i].y); ctx.closePath(); ctx.fillStyle = shade(col, -0.35); ctx.fill(); }
    ctx.beginPath(); ctx.moveTo(near[0].x, near[0].y); for (const p of near) ctx.lineTo(p.x, p.y); ctx.closePath();
    const b = bbox(near);
    const g = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1);
    const lit = 0.5 + 0.5 * Math.abs(facing);
    g.addColorStop(0, mix(col, '#ffffff', 0.3 * lit)); g.addColorStop(0.45, col); g.addColorStop(1, shade(col, -0.45));
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    for (let k = 0; k < 5; k++) { const x = lerp(b.x0, b.x1, R()), y = lerp(b.y0, b.y1, R()), r = (b.x1 - b.x0 + b.y1 - b.y0) * (0.04 + R() * 0.08); ctx.fillStyle = rgba(R() < 0.6 ? BLOOD : '#5a3018', 0.55 + R() * 0.3); ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, R() * 3, 0, TAU); ctx.fill(); }
    ctx.restore();
    ctx.strokeStyle = rgba('#1a1614', 0.85); ctx.lineWidth = S.px * 1.3; ctx.stroke();
    return near;
  };
  const handle = (t0, t1, r, col = '#3a2a1e') => tube3(S, [at(t0, 0), at(t1, 0)], [r, r], col, { gloss: 0.15, occl: 0.3 });
  if (h.weapon === 'cutelo') {
    handle(-0.12, 0.03, 0.014);
    const n = blade([at(0.03, -0.02), at(L, -0.03), at(L + 0.01, 0.2), at(0.12, 0.21), at(0.05, 0.12)], metal);
    ctx.strokeStyle = rgba('#e8eef4', 0.7); ctx.lineWidth = S.px * 1.6; ctx.beginPath(); ctx.moveTo(n[2].x, n[2].y); ctx.lineTo(n[3].x, n[3].y); ctx.stroke();
    const hole = S.pr(at(L * 0.82, 0.04)); ctx.fillStyle = '#0c0a0a'; ctx.beginPath(); ctx.arc(hole.x, hole.y, 0.012, 0, TAU); ctx.fill();
  } else if (h.weapon === 'lamina') {
    handle(-0.16, 0.04, 0.016, '#2a1e16');
    const pts = [at(0.04, -0.07)];
    for (let k = 1; k <= 6; k++) pts.push(at(0.04 + (L - 0.04) * k / 6, -0.07 + 0.03 * k / 6 + (k % 2 ? -0.012 : 0)));
    pts.push(at(L + 0.08, 0.0));
    for (let k = 6; k >= 1; k--) pts.push(at(0.04 + (L - 0.04) * k / 6, 0.075 - 0.04 * k / 6 + (k % 2 ? 0.01 : -0.006)));
    pts.push(at(0.04, 0.075));
    blade(pts, '#7a7a76', 0.014);
  } else if (h.weapon === 'marreta') {
    handle(-0.08, L, 0.012, '#4a3624');
    const c = at(L, 0), hs = 0.07, hl = 0.13;
    const V = [];
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const e of [-1, 1]) V.push(add3(c, add3(add3(sc3(w, a * hl), sc3(d, b * hs)), sc3(sideA, e * hs))));
    poly(S, V, [[0, 2, 6, 4], [1, 5, 7, 3], [0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6]], IRON, { rust: 0.8, seed: hx.seed });
  } else if (h.weapon === 'bastao') {
    // V8 P-WAR: rifle de bastão energético — haste escura com bobinas e ponta de emissão (cor do brilho)
    const gc = S.r.feat?.glow || '#39ff14';
    handle(-0.1, 0.05, 0.013, '#15171b');
    tube3(S, [at(0.05, 0), at(L * 0.55, 0), at(L, 0)], [0.017, 0.014, 0.011], '#2b2e33', { gloss: 0.6, occl: 0.3 });
    for (const t of [0.38, 0.56, 0.74]) { const q = S.pr(at(L * t, 0)); ctx.save(); ctx.shadowColor = gc; ctx.shadowBlur = 6; ctx.strokeStyle = gc; ctx.lineWidth = S.px * 2; ctx.beginPath(); ctx.arc(q.x, q.y, 0.012, 0, TAU); ctx.stroke(); ctx.restore(); }
    const tp = S.pr(at(L + 0.02, 0)); glowDot(ctx, tp.x, tp.y, 0.022, gc);
  } else if (h.weapon === 'gancho') {
    const top = at(0.0, 0);
    const pts = [top, at(0.1, 0), at(0.2, 0), at(0.27, 0.02), at(0.3, 0.07), at(0.27, 0.12), at(0.2, 0.13), at(0.17, 0.1)];
    tube3(S, pts, [0.012, 0.012, 0.012, 0.011, 0.01, 0.008, 0.005, 0.002], '#6a6660', { gloss: 0.5, occl: 0.3 });
    const tp = S.pr(pts[5]); splat(ctx, S, tp.x, tp.y, 0.012, R);
  }
}

// ---------------------------------------------------------------- correntes arrastando
function chainPath(S, hx, i) {
  const J = S.J, h = hx.h;
  const attach = h.chains === 1 ? ['waist'] : h.chains === 2 ? ['L', 'R'] : ['L', 'R', 'waist'];
  const k = attach[i];
  const L7 = J.levels[7];
  const p0 = k === 'L' ? lerp3(J.armL.E, J.armL.W, 0.9) : k === 'R' ? lerp3(J.armR.E, J.armR.W, 0.9) : add3(L7.c, app(L7.R, [0.04, -0.01, -(L7.zb + 0.005)]));
  const sw = Math.sin(hx.ph * TAU + i * 2.1) * 0.03 * (0.4 + hx.mv);
  const gz = p0[2] - 0.1 - 0.05 * i;
  const pts = [];
  for (let t = 0; t <= 1.0001; t += 0.08) { const sag = (1 - t) * (1 - t); pts.push([lerp(p0[0], p0[0] * 1.15 + sw, t), Math.max(0.012, p0[1] * sag - 0.02 * t * (1 - t)), lerp(p0[2], gz, t * t)]); }
  const tail = 0.28 + 0.06 * i;
  for (let t = 0.1; t <= 1.0001; t += 0.1) pts.push([p0[0] * 1.15 + sw + Math.sin(t * 5 + hx.ph * TAU + i) * 0.03, 0.012, gz - tail * t]);
  return pts;
}
function chains(S, hx, phase) {
  const ctx = S.ctx;
  const torsoD = S.pr(S.J.levels[5].c).d;
  for (let i = 0; i < hx.h.chains; i++) {
    const pts3 = chainPath(S, hx, i);
    const P = pts3.map(p => S.pr(p));
    const avg = P.slice(0, 6).reduce((a, p) => a + p.d, 0) / 6;
    if ((avg < torsoD) !== (phase === 'behind')) continue;
    // elos: alternam de frente (elipse) e de lado (traço), espaçados ao longo do caminho projetado
    const step = 0.026, cum = [0];
    for (let j = 0; j < P.length - 1; j++) cum.push(cum[j] + Math.hypot(P[j + 1].x - P[j].x, P[j + 1].y - P[j].y));
    const total = cum[cum.length - 1];
    let j = 0;
    for (let sd = 0, n = 0; sd < total; sd += step, n++) {
      while (j < P.length - 2 && cum[j + 1] < sd) j++;
      const a = P[j], b = P[j + 1], seg = Math.max(1e-6, cum[j + 1] - cum[j]), t = clamp((sd - cum[j]) / seg, 0, 1);
      const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), ang = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.strokeStyle = n % 2 ? '#2a2624' : '#6a6460'; ctx.lineWidth = n % 2 ? 0.006 : 0.0045;
      ctx.beginPath(); ctx.ellipse(x, y, step * 0.62, n % 2 ? step * 0.12 : step * 0.32, ang, 0, TAU); ctx.stroke();
      if (!(n % 2) && S.detail > 0) { ctx.strokeStyle = rgba('#c0b8b0', 0.45); ctx.lineWidth = 0.0015; ctx.beginPath(); ctx.ellipse(x, y, step * 0.6, step * 0.3, ang, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke(); }
    }
    // gancho pesado na ponta
    const e = P[P.length - 1];
    ctx.strokeStyle = '#4a4440'; ctx.lineWidth = 0.009; ctx.beginPath(); ctx.arc(e.x, e.y - 0.02, 0.025, -0.3, Math.PI * 1.2); ctx.stroke();
  }
}

// ---------------------------------------------------------------- tentáculos, espinhos, asas
function tentacles(S, hx, phase) {
  const J = S.J, h = hx.h;
  const chestD = S.pr(J.levels[3].c).d;
  const col = mix(S.skin, '#5a2a3a', 0.45);
  const n = h.tentacles;
  for (let i = 0; i < n; i++) {
    const lev = J.levels[h.body === 'massa' ? 6 : 3 + (i % 2)];
    const x = n === 1 ? 0 : (i / (n - 1) - 0.5) * 0.18;
    const root = add3(lev.c, app(lev.R, [x, 0, -lev.zb * 0.85]));
    const side = x === 0 ? (i % 2 ? 1 : -1) : Math.sign(x);
    const dir = nrm3(app(lev.R, [side * (0.7 + (i % 3) * 0.15) + x, 0.15, -0.7]));
    const up = app(lev.R, [0, 1, 0]), out = nrm3(app(lev.R, [side, 0, 0]));
    const len = 0.34 + (i % 2) * 0.08 + (h.body === 'massa' ? 0.1 : 0);
    const P3 = [], W = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const ww = hx.ph * TAU * (1 + hx.mv * 0.5) - k * 0.75 + i * 1.9;
      // sobe em arco, cai e enrola na ponta, ondulando
      const p = add3(root, add3(add3(sc3(dir, len * t), sc3(up, Math.sin(t * Math.PI) * (0.14 + (i % 2) * 0.05) - t * t * 0.2)), add3(sc3(out, Math.sin(ww) * 0.05 * t + Math.sin(t * 5 + i) * 0.03 * t * t), [0, Math.cos(ww) * 0.04 * t, 0])));
      P3.push(p); W.push(lerp(0.03, 0.003, Math.pow(t, 0.8)));
    }
    const avg = P3.reduce((a, p) => a + S.pr(p).d, 0) / P3.length;
    if ((avg < chestD) !== (phase === 'behind')) continue;
    const pts = tube3(S, P3, W, col, { gloss: 0.55, skin: false });
    if (S.detail > 0) { const ctx = S.ctx; ctx.fillStyle = rgba('#e8c0c8', 0.6); for (let k = 2; k < 7; k++) { const p = pts[k]; ctx.beginPath(); ctx.arc(p.x + p.l * 0.4, p.y, p.l * 0.32, 0, TAU); ctx.fill(); } }
  }
}
// ---------------------------------------------------------------- V8 P-WAR: placas de quitina, lâminas orgânicas e núcleo do autômato
const glowDot = (ctx, x, y, r, color) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, color); g.addColorStop(1, rgba(color, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };
/** Placas dorsais sobrepostas (de baixo para cima, como telhas) com fresta bio-luminescente sob cada uma. */
function dorsalPlates(S, hx) {
  const ctx = S.ctx, J = S.J, glow = S.r.feat?.glow || '#9aff6a';
  const base = mix(S.skin, '#0c0c0e', 0.25);
  for (let i = 6; i >= 1; i--) {
    const L = J.levels[i], hw = L.hw * (i === 1 ? 0.95 : 1.12);
    const c = add3(L.c, app(L.R, [0, 0, -L.zb * 0.9]));
    const lf = S.pr(add3(c, app(L.R, [-hw * 0.95, 0.008, 0]))), rt = S.pr(add3(c, app(L.R, [hw * 0.95, 0.008, 0])));
    const top = S.pr(add3(c, app(L.R, [0, 0.03, -0.05]))), bot = S.pr(add3(c, app(L.R, [0, -0.052, -0.04])));
    const g = ctx.createLinearGradient(0, top.y, 0, bot.y);
    g.addColorStop(0, shade(base, 0.4)); g.addColorStop(0.45, base); g.addColorStop(1, shade(base, -0.55));
    ctx.beginPath(); ctx.moveTo(lf.x, lf.y); ctx.quadraticCurveTo(top.x, top.y - 0.004, rt.x, rt.y); ctx.quadraticCurveTo(rt.x - (rt.x - bot.x) * 0.2, bot.y + 0.002, bot.x, bot.y); ctx.quadraticCurveTo(lf.x + (bot.x - lf.x) * 0.2, bot.y + 0.002, lf.x, lf.y); ctx.closePath();
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = rgba('#05060a', 0.92); ctx.lineWidth = Math.max(S.px * 1.6, 0.0025); ctx.stroke();
    ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 5; ctx.strokeStyle = rgba(glow, 0.85); ctx.lineWidth = Math.max(S.px * 1.1, 0.0022);
    ctx.beginPath(); ctx.moveTo(lf.x, lf.y + 0.002); ctx.quadraticCurveTo(bot.x, bot.y + 0.004, rt.x, rt.y + 0.002); ctx.stroke(); ctx.restore();
    ctx.strokeStyle = rgba('#ffffff', 0.5); ctx.lineWidth = Math.max(S.px, 0.002); ctx.beginPath(); ctx.moveTo(lerp(lf.x, top.x, 0.45), lerp(lf.y, top.y, 0.55) + 0.004); ctx.quadraticCurveTo(top.x, top.y + 0.004, lerp(rt.x, top.x, 0.45), lerp(rt.y, top.y, 0.55) + 0.004); ctx.stroke();
  }
}
/** Placas ventrais: faixas de quitina lustrosa sobrepostas no peito e na barriga, com frestas luminosas. */
function bellyPlates(S, hx, facing) {
  const ctx = S.ctx, glow = S.r.feat?.glow || '#9aff6a', base = mix(S.skin, '#0c0c0e', 0.2);
  for (let i = 3; i <= 6; i++) {
    const top = [], bot = [];
    for (let k = 0; k <= 6; k++) { const u = -0.86 + k * 0.2867; top.push(torsoSurf(S, i, u, 1, 0.012)); const q = torsoSurf(S, Math.min(9, i + 1), u, 1, 0.014); bot.push({ x: q.x, y: lerp(top[k].y, q.y, 0.92) + 0.006 }); }
    if (top.some(p => p.vis < -0.1)) continue;
    ctx.beginPath(); ctx.moveTo(top[0].x, top[0].y); for (const p of top) ctx.lineTo(p.x, p.y); for (const p of bot.slice().reverse()) ctx.lineTo(p.x, p.y); ctx.closePath();
    const y0 = Math.min(...top.map(p => p.y)), y1 = Math.max(...bot.map(p => p.y));
    const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, shade(base, 0.38)); g.addColorStop(0.5, base); g.addColorStop(1, shade(base, -0.5));
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = rgba('#05060a', 0.9); ctx.lineWidth = Math.max(S.px * 1.4, 0.0022); ctx.stroke();
    ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 4; ctx.strokeStyle = rgba(glow, 0.75 * clamp(facing, 0.3, 1)); ctx.lineWidth = Math.max(S.px, 0.002);
    ctx.beginPath(); ctx.moveTo(bot[0].x, bot[0].y); for (const p of bot) ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.restore();
  }
}
/** Lâmina orgânica curva saindo do antebraço (no lugar das garras): quitina lustrosa com fio luminoso. */
function bladeArm(S, hx, A) {
  const ctx = S.ctx, glow = S.r.feat?.glow || '#9aff6a';
  const bone = app(A.Rw, [0, -1, 0]), fwd = app(A.Rw, [0, 0, 1]);
  const len = 0.34 * (A.extra ? 0.85 : 1) * (1 + (hx.h.limbs || 0) * 0.3);
  const p0 = lerp3(A.W, A.T, 0.2);
  const P3 = [p0, add3(p0, add3(sc3(bone, len * 0.45), sc3(fwd, len * 0.02))), add3(p0, add3(sc3(bone, len * 0.8), sc3(fwd, len * 0.22))), add3(p0, add3(sc3(bone, len * 0.93), sc3(fwd, len * 0.5)))];
  const col = mix(S.skin, '#0c0c0e', 0.2);
  tube3(S, P3, [0.026, 0.021, 0.012, 0.002], col, { gloss: 0.9, occl: 0.3 });
  const pr = P3.map(p => S.pr(p));
  ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 5; ctx.strokeStyle = rgba(glow, 0.9); ctx.lineWidth = Math.max(S.px * 1.1, 0.002); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(pr[0].x, pr[0].y); ctx.quadraticCurveTo(pr[2].x, pr[2].y, pr[3].x, pr[3].y); ctx.stroke(); ctx.restore();
}
/** Núcleo torácico do autômato: soquete escuro com anéis e brilho (cor `core`). */
function chestCore(S, hx) {
  const ctx = S.ctx, c = torsoSurfLerp(S, 3, 4, 0.3, 0, 1, 0.02), col = hx.h.core || '#39ff14', pul = 1 + 0.12 * Math.sin(hx.ph * TAU * 2);
  ctx.fillStyle = '#050607'; ctx.beginPath(); ctx.arc(c.x, c.y, 0.034, 0, TAU); ctx.fill();
  ctx.strokeStyle = rgba('#5a5e68', 0.9); ctx.lineWidth = Math.max(S.px * 1.6, 0.003); ctx.stroke();
  if (hx.h.frame === 'metal') { ctx.save(); ctx.globalAlpha = 0.5; glowDot(ctx, c.x, c.y, 0.075 * pul, col); ctx.restore(); } // V8 P4: núcleo intenso, a luz banha as costelas
  glowDot(ctx, c.x, c.y, 0.03 * pul, col);
  ctx.strokeStyle = rgba('#0a0c0e', 0.8); ctx.lineWidth = S.px; for (const a of [0.5, 2.1, 3.7]) { ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + Math.cos(a) * 0.034, c.y + Math.sin(a) * 0.034); ctx.stroke(); }
}
function spikes(S, hx) {
  const J = S.J;
  for (const [i, x, up, len] of [[1, 0, 0.06, 0.08], [2, 0, 0.05, 0.11], [3, 0, 0.04, 0.12], [4, 0, 0.03, 0.1], [5, 0, 0.02, 0.09], [6, 0, 0.02, 0.07], [2, 0.7, 0.07, 0.1], [2, -0.7, 0.07, 0.1]]) {
    const L = J.levels[i];
    const base = add3(L.c, app(L.R, [x * L.hw, 0, -L.zb * 0.95]));
    const tip = add3(base, app(L.R, [x * 0.05, up, -len]));
    tube3(S, [base, lerp3(base, tip, 0.5), tip], [0.014, 0.008, 0.0015], BONE, { gloss: 0.4, occl: 0.4 });
  }
}
function wings(S, hx, phase) {
  const J = S.J, h = hx.h, ctx = S.ctx;
  const L2 = J.levels[2];
  const flap = 0.25 * Math.sin(hx.ph * TAU * (hx.mv > 1 ? 2 : 1)) + (h.body === 'fantasma' ? 0.15 : 0);
  const chestD = S.pr(L2.c).d;
  for (const s of [-1, 1]) {
    const root = add3(L2.c, app(L2.R, [s * 0.05, -0.02, -(L2.zb + 0.01)]));
    const W = v => add3(root, app(L2.R, [s * v[0] * (1 - flap * 0.4), v[1] + flap * v[0] * 0.5, v[2] - flap * v[0] * 0.3]));
    const elbow = W([0.2, 0.17, -0.1]), wrist = W([0.36, 0.26, -0.12]);
    const tips = [W([0.5, 0.36, -0.14]), W([0.56, 0.12, -0.12]), W([0.46, -0.12, -0.1]), W([0.3, -0.3, -0.08])];
    const back = add3(J.levels[6].c, app(J.levels[6].R, [s * 0.04, 0, -J.levels[6].zb]));
    const d = (S.pr(elbow).d + S.pr(wrist).d) / 2;
    if ((d < chestD) !== (phase === 'behind')) continue;
    const memCol = h.wings === 'ossos' ? null : mix(S.skin, '#2a1418', 0.55);
    if (memCol) {
      const R = rng(hx.seed + (s > 0 ? 3 : 4));
      const pts = [S.pr(root), S.pr(elbow), S.pr(wrist)];
      for (let k = 0; k < tips.length; k++) {
        const a = S.pr(tips[k]), b = S.pr(k < tips.length - 1 ? tips[k + 1] : back), w0 = S.pr(wrist);
        pts.push(a);
        for (let q = 1; q <= 3; q++) { const t = q / 4; const m = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }; const pull = 0.2 + R() * 0.35; pts.push({ x: lerp(m.x, w0.x, pull * (q % 2 ? 1 : 0.4)), y: lerp(m.y, w0.y, pull * (q % 2 ? 1 : 0.4)) }); }
      }
      pts.push(S.pr(back));
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts) ctx.lineTo(p.x, p.y); ctx.closePath();
      const b = bbox(pts);
      const g = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1);
      g.addColorStop(0, rgba(memCol, 0.95)); g.addColorStop(1, rgba(shade(memCol, -0.4), 0.88));
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = rgba('#120808', 0.6); ctx.lineWidth = S.px * 1.2; ctx.stroke();
      if (S.detail > 0) { ctx.strokeStyle = rgba('#3a1010', 0.5); ctx.lineWidth = S.px * 0.9; for (let k = 0; k < 5; k++) { const p = { x: lerp(b.x0, b.x1, R()), y: lerp(b.y0, b.y1, R()) }; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + (R() - 0.5) * 0.06, p.y + R() * 0.05); ctx.stroke(); } }
    }
    const boneCol = h.wings === 'ossos' ? BONE : mix(S.skin, '#2a1a14', 0.3);
    tube3(S, [root, elbow, wrist], [0.016, 0.012, 0.009], boneCol, { gloss: 0.3, occl: 0.4 });
    for (const t of tips) tube3(S, [wrist, lerp3(wrist, t, 0.5), t], [0.007, 0.005, 0.0015], boneCol, { gloss: 0.3, occl: 0.3, line: 0.8 });
    if (h.wings === 'ossos' && S.detail > 0) { ctx.strokeStyle = rgba('#2a2420', 0.7); ctx.lineWidth = S.px * 1.2; for (const t of tips) { const a = S.pr(t); for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (k - 1) * 0.012, a.y + 0.05 + k * 0.01); ctx.stroke(); } } }
  }
}

// ---------------------------------------------------------------- corpos sem pernas: aranha, serpente, massa, fantasma
function spiderGeom(S, hx) {
  if (hx._sp) return hx._sp;
  const J = S.J, R = J.Rp, P0 = J.P0;
  const mv = hx.mv, ph = hx.ph;
  const ceph = { c: add3(P0, app(R, [0, -0.06, -0.03])), rx: 0.14, ry: 0.09, rz: 0.15 };
  const abd = { c: add3(P0, app(R, [0, 0.02 + 0.015 * Math.sin(ph * TAU * 2), -0.29])), rx: 0.15, ry: 0.13, rz: 0.19 };
  const legs = [];
  const ANG = [0.95, 0.35, -0.3, -0.92];
  for (const s of [1, -1]) ANG.forEach((a, i) => {
    const dir = [s * Math.cos(a), 0, Math.sin(a)];
    const root = add3(ceph.c, app(R, [dir[0] * 0.11, 0.02, dir[2] * 0.12]));
    const g = (i + (s > 0 ? 0 : 1)) % 2;
    const lp = ph + g * 0.5;
    const stride = 0.09 * Math.min(1.5, mv);
    const fz = -Math.cos(lp * TAU) * stride, lift = Math.max(0, Math.sin(lp * TAU)) * 0.07 * Math.min(1.5, mv);
    const fp = add3(P0, app(R, [dir[0] * 0.44, 0, dir[2] * 0.36 + fz - 0.05]));
    const foot = [fp[0], 0.008 + lift, fp[2]];
    const knee = add3(root, app(R, [dir[0] * 0.27, 0.19 + 0.03 * Math.sin(ph * TAU + i) + lift * 0.5, dir[2] * 0.21]));
    const ankle = add3(lerp3(knee, foot, 0.8), app(R, [dir[0] * 0.025, 0.015, dir[2] * 0.02]));
    legs.push({ s, i, pts: [root, knee, ankle, foot] });
  });
  hx._sp = { ceph, abd, legs };
  return hx._sp;
}
function spider(S, hx, phase) {
  const G = spiderGeom(S, hx), R = S.J.Rp;
  const pd = S.pr(S.J.P0).d;
  const chit = mix(S.skin, '#0c0a08', 0.72);
  const drawLeg = L => {
    const P = L.pts;
    tube3(S, [P[0], lerp3(P[0], P[1], 0.5), P[1]], [0.024, 0.021, 0.017], chit, { gloss: 0.6, occl: 0.4 });
    tube3(S, [P[1], P[2], P[3]], [0.016, 0.01, 0.003], shade(chit, -0.1), { gloss: 0.6, occl: 0.4 });
    if (S.detail > 0) { const ctx = S.ctx, k = S.pr(P[1]); ctx.fillStyle = rgba('#a0201a', 0.6); ctx.beginPath(); ctx.arc(k.x, k.y, 0.01, 0, TAU); ctx.fill(); ctx.strokeStyle = rgba('#000', 0.55); ctx.lineWidth = S.px; const a = S.pr(P[1]), b = S.pr(P[2]); for (let q = 1; q < 6; q++) { const x = lerp(a.x, b.x, q / 6), y = lerp(a.y, b.y, q / 6); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.008, y - 0.01); ctx.stroke(); } }
  };
  const abdD = S.pr(G.abd.c).d;
  const legsSorted = G.legs.map(L => ({ L, d: (S.pr(L.pts[1]).d + S.pr(L.pts[2]).d) / 2 })).sort((a, b) => a.d - b.d);
  const body = (o, col, after) => fillShaded(S, ellipsoid(S, o.c, R, o.rx, o.ry, o.rz), col, { gloss: 0.6, after });
  const abdomen = () => body(G.abd, chit, (c, b) => {
    // marcas vermelhas (um "rosto" no abdômen) e cerdas
    const m = S.pr(add3(G.abd.c, app(R, [0, G.abd.ry * 0.75, -0.04])));
    if (Math.cos(S.theta - S.J.yawAt[8]) < 0.7) {
      c.fillStyle = rgba('#8a1010', 0.85);
      for (const sx of [-1, 1]) { c.beginPath(); c.ellipse(m.x + sx * 0.04, m.y - 0.02, 0.022, 0.014, sx * 0.4, 0, TAU); c.fill(); }
      c.beginPath(); c.ellipse(m.x, m.y + 0.035, 0.035, 0.012, 0, 0, TAU); c.fill();
    }
    fillTile(c, 'veias', chit, b, 1, 0.5);
  });
  if (phase === 'behind') {
    if (abdD <= pd) abdomen();
    for (const { L, d } of legsSorted) if (d < pd) drawLeg(L);
    body(G.ceph, shade(chit, 0.08));
  } else {
    for (const { L, d } of legsSorted) if (d >= pd) drawLeg(L);
    if (abdD > pd) abdomen();
  }
}
// ---------------------------------------------------------------- V8 P4: inseto de quitina e armações (quitina / metal esquelético)
// Inseto: tórax humanoide (o esqueleto de sempre) sobre 4 patas de quitina e um abdômen de 3 segmentos; mesma caixa e mesma fase da aranha.
// Armações: trocam só o DESENHO de braços, pernas, pescoço e tronco (painter.js chama hx.frameArm/frameLeg/frameNeck/frameTorso); as juntas
// vêm do mesmo esqueleto, então todas as animações e a caixa do quadro continuam como estavam.
const perp2 = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; return { x: -dy / l, y: dx / l, dx: dx / l, dy: dy / l }; };
/** Brilho (anel/costura) na cor do preset: traço luminoso; a névoa (shadowBlur) só com detalhe. */
function glowStroke(S, pts2, color, a = 0.85, w = 1.5) {
  const ctx = S.ctx;
  ctx.save();
  if (S.detail > 0) { ctx.shadowColor = color; ctx.shadowBlur = 5; }
  ctx.strokeStyle = rgba(color, a); ctx.lineWidth = Math.max(S.px * w, 0.0022); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(pts2[0].x, pts2[0].y);
  if (pts2.length === 3) ctx.quadraticCurveTo(pts2[1].x, pts2[1].y, pts2[2].x, pts2[2].y); else for (let i = 1; i < pts2.length; i++) ctx.lineTo(pts2[i].x, pts2[i].y);
  ctx.stroke(); ctx.restore();
}
/** Cinta em volta de um membro (placa sobreposta): arco de borda a borda, na largura w do tubo no ponto, com costura luminosa opcional. */
function limbBand(S, a3, b3, t, w, edge, glow = null) {
  const ctx = S.ctx, p = S.pr(lerp3(a3, b3, t)), q = S.pr(lerp3(a3, b3, Math.min(1, t + 0.03))), n = perp2(p, q);
  const l = { x: p.x - n.x * w, y: p.y - n.y * w }, r = { x: p.x + n.x * w, y: p.y + n.y * w }, c = { x: p.x + n.dx * w * 0.5, y: p.y + n.dy * w * 0.5 };
  ctx.strokeStyle = rgba(edge, 0.9); ctx.lineWidth = Math.max(S.px * 1.4, 0.0022); ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.quadraticCurveTo(c.x, c.y, r.x, r.y); ctx.stroke();
  if (glow) glowStroke(S, [{ x: l.x + n.dx * 0.003, y: l.y + n.dy * 0.003 }, { x: c.x + n.dx * 0.003, y: c.y + n.dy * 0.003 }, { x: r.x + n.dx * 0.003, y: r.y + n.dy * 0.003 }], glow, 0.8, 1.4);
}
/** Espinho/espora: tubo curto e afunilado de um ponto a outro. */
function spur(S, a3, b3, w, color) { return tube3(S, [a3, lerp3(a3, b3, 0.5), b3], [w, w * 0.55, w * 0.1], color, { gloss: 0.9, occl: 0.25, line: 0.9 }); }

function insectGeom(S, hx) {
  if (hx._in) return hx._in;
  const J = S.J, R = J.Rp, P0 = J.P0, mv = hx.mv, ph = hx.ph;
  const ceph = { c: add3(P0, app(R, [0, -0.06, -0.03])), rx: 0.14, ry: 0.09, rz: 0.12 };
  const abd = [];
  for (let k = 0; k < 3; k++) abd.push({ k, c: add3(P0, app(R, [0, 0.03 + 0.01 * Math.sin(ph * TAU * 2 + k), -0.15 - 0.10 * k])), rx: 0.13 - 0.02 * k, ry: 0.10 - 0.015 * k, rz: 0.10 - 0.015 * k });
  const legs = [];
  const ANG = [0.75, -0.7];
  for (const s of [1, -1]) ANG.forEach((a, i) => {
    const dir = [s * Math.cos(a), 0, Math.sin(a)];
    const root = add3(ceph.c, app(R, [dir[0] * 0.11, 0.02, dir[2] * 0.12]));
    const g = (i + (s > 0 ? 0 : 1)) % 2;
    const lp = ph + g * 0.5;
    const stride = 0.09 * Math.min(1.5, mv);
    const fz = -Math.cos(lp * TAU) * stride, lift = Math.max(0, Math.sin(lp * TAU)) * 0.07 * Math.min(1.5, mv);
    const fp = add3(P0, app(R, [dir[0] * 0.50, 0, dir[2] * 0.30 + fz - 0.05])); // pé bem aberto: as patas formam um Λ de inseto, não pilares
    const foot = [fp[0], 0.008 + lift, fp[2]];
    const knee = add3(root, app(R, [dir[0] * 0.24, 0.25 + 0.03 * Math.sin(ph * TAU + i) + lift * 0.5, dir[2] * 0.18]));
    const ankle = add3(lerp3(knee, foot, 0.8), app(R, [dir[0] * 0.025, 0.015, dir[2] * 0.02]));
    legs.push({ s, i, dir, pts: [root, knee, ankle, foot] });
  });
  hx._in = { ceph, abd, legs };
  return hx._in;
}
function insect(S, hx, phase) {
  const G = insectGeom(S, hx), R = S.J.Rp, ctx = S.ctx;
  const pd = S.pr(S.J.P0).d;
  const glow = S.r.feat?.glow || '#9aff6a';
  const chit = mix(S.skin, '#0c0c0e', 0.22), edge = shade(chit, -0.65);
  const view = [S.pr.sin, 0, S.pr.cos];
  const drawLeg = L => {
    const P = L.pts;
    tube3(S, [P[0], lerp3(P[0], P[1], 0.5), P[1]], [0.032, 0.026, 0.021], chit, { gloss: 0.9, occl: 0.4 });
    tube3(S, [P[1], P[2], P[3]], [0.021, 0.014, 0.006], shade(chit, -0.08), { gloss: 0.9, occl: 0.4 });
    // espora triangular no joelho (para cima e para fora)
    spur(S, P[1], add3(P[1], app(R, [L.dir[0] * 0.02, 0.06, L.dir[2] * 0.014])), 0.015, chit);
    // garra de 2 pontas no pé
    const f = P[3];
    for (const [dx, dz] of [[0.028, 0.03], [0.034, -0.01]]) { const q = app(R, [L.s * dx, 0, dz]); spur(S, f, [f[0] + q[0], 0.004, f[2] + q[2]], 0.007, '#14120f'); }
    const k = S.pr(P[1]);
    glowDot(ctx, k.x, k.y, 0.016, glow); // fresta luminosa no joelho
    if (S.detail > 0) { ctx.strokeStyle = rgba('#000', 0.5); ctx.lineWidth = S.px; const a = S.pr(P[1]), b = S.pr(P[2]); for (let q = 1; q < 5; q++) { const x = lerp(a.x, b.x, q / 5), y = lerp(a.y, b.y, q / 5); ctx.beginPath(); ctx.moveTo(x - 0.006, y); ctx.lineTo(x + 0.006, y - 0.004); ctx.stroke(); } }
  };
  /** Segmento do abdômen: elipsoide lustroso, arco de placa na borda da frente e costura luminosa. */
  const drawSeg = o => {
    fillShaded(S, ellipsoid(S, o.c, R, o.rx, o.ry, o.rz), o.k === 0 ? shade(chit, 0.06) : chit, { gloss: 1, light: 0.3 });
    const ring = (z, ry, a, col, w, blur) => {
      const sc = Math.sqrt(Math.max(0, 1 - (z / o.rz) * (z / o.rz)));
      let run = [];
      const flush = () => { if (run.length > 1) { ctx.save(); if (blur && S.detail > 0) { ctx.shadowColor = col; ctx.shadowBlur = 5; } ctx.strokeStyle = rgba(col, a); ctx.lineWidth = Math.max(S.px * w, 0.0022); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(run[0].x, run[0].y); for (const q of run) ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.restore(); } run = []; };
      for (let i = 0; i <= 16; i++) {
        const t = -1.35 + 2.7 * i / 16, lx = Math.sin(t) * o.rx * sc, ly = Math.cos(t) * o.ry * sc * ry;
        const n = nrm3(app(R, [lx / (o.rx * o.rx), ly / (o.ry * o.ry), z / (o.rz * o.rz)]));
        if (dot3(n, view) > 0.04) run.push(S.pr(add3(o.c, app(R, [lx, ly, z])))); else flush();
      }
      flush();
    };
    ring(o.rz * 0.55, 1, 0.55, edge, 1.6, false); // borda da placa de cima
    ring(o.rz * 0.5, 1, 0.8, glow, 1.5, true); // costura luminosa na fresta entre as placas
    ring(-o.rz * 0.2, 1, 0.35, edge, 1.2, false);
  };
  const thorax = () => fillShaded(S, ellipsoid(S, G.ceph.c, R, G.ceph.rx, G.ceph.ry, G.ceph.rz), shade(chit, 0.08), { gloss: 1, light: 0.3 });
  const segs = G.abd.map(o => ({ o, d: S.pr(o.c).d })).sort((a, b) => (Math.abs(a.d - b.d) < 0.004 ? b.o.k - a.o.k : a.d - b.d)); // empate (de lado): do fundo para a frente
  const legsSorted = G.legs.map(L => ({ L, d: (S.pr(L.pts[1]).d + S.pr(L.pts[2]).d) / 2 })).sort((a, b) => a.d - b.d);
  const EPS = 0.002; // de lado a profundidade empata: o abdômen inteiro fica atrás do tronco (sem trocar de lado quadro a quadro)
  if (phase === 'behind') {
    for (const { o, d } of segs) if (d <= pd + EPS) drawSeg(o);
    for (const { L, d } of legsSorted) if (d < pd) drawLeg(L);
    thorax();
  } else {
    for (const { L, d } of legsSorted) if (d >= pd) drawLeg(L);
    for (const { o, d } of segs) if (d > pd + EPS) drawSeg(o);
  }
}

// ---- armação de quitina: placa afunilada com cintas, costura luminosa nas juntas, antebraço e perna serrilhados
function chitinArm(S, hx, A) {
  const ctx = S.ctx, D = S.D, glow = S.r.feat?.glow || '#9aff6a';
  const base = mix(S.skin, '#0c0c0e', 0.2), edge = shade(base, -0.65), hi = shade(base, 0.35);
  const aw = D.armW * 0.62, fw = D.foreW * 0.52, ww = D.wristW * 0.5;
  const ffront = app(A.Rf, [0, 0, 1]);
  // braço (ombro largo → cotovelo) e cotovelo com espora
  tube3(S, [A.S, lerp3(A.S, A.E, 0.5), A.E], [aw, aw * 0.82, aw * 0.66], base, { gloss: 0.95, occl: 0.4 });
  limbBand(S, A.S, A.E, 0.34, aw * 0.9, edge); limbBand(S, A.S, A.E, 0.66, aw * 0.74, edge);
  spur(S, A.E, add3(A.E, add3(sc3(ffront, -0.042), sc3(nrm3(sub3(A.E, A.S)), 0.012))), 0.016, base);
  // antebraço: placa afunilada, serrilha na borda de trás, cintas; o pulso e a mão pequena (a lâmina/garra vem de held)
  const fp = [A.E, lerp3(A.E, A.W, 0.5), A.W];
  tube3(S, fp, [fw * 1.05, fw * 0.9, ww * 1.1], base, { gloss: 0.95, occl: 0.4 });
  limbBand(S, A.E, A.W, 0.3, fw * 0.95, edge); limbBand(S, A.E, A.W, 0.62, fw * 0.8, edge);
  tube3(S, [A.W, lerp3(A.W, A.T, 0.5), A.T], [ww * 0.95, ww * 0.8, ww * 0.55], shade(base, -0.12), { gloss: 0.8, occl: 0.3 });
  const fr = S.pr.dir(ffront);
  for (let i = 0; i < 5; i++) {
    const t = 0.22 + i * 0.14, p = S.pr(lerp3(A.E, A.W, t)), q = S.pr(lerp3(A.E, A.W, t + 0.04)), n = perp2(p, q);
    const side = (n.x * fr.x + n.y * fr.y) > 0 ? -1 : 1; // borda de trás do antebraço
    const w = lerp(fw * 0.9, ww, t) * 0.92, len = 0.02 - 0.0025 * i;
    const b0 = { x: p.x + n.x * side * w - n.dx * 0.007, y: p.y + n.y * side * w - n.dy * 0.007 }, b1 = { x: p.x + n.x * side * w + n.dx * 0.007, y: p.y + n.y * side * w + n.dy * 0.007 };
    const tip = { x: p.x + n.x * side * (w + len) + n.dx * 0.011, y: p.y + n.y * side * (w + len) + n.dy * 0.011 };
    ctx.beginPath(); ctx.moveTo(b0.x, b0.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(b1.x, b1.y); ctx.closePath();
    ctx.fillStyle = hi; ctx.fill(); ctx.strokeStyle = rgba(edge, 0.95); ctx.lineWidth = Math.max(S.px * 1.2, 0.002); ctx.stroke();
  }
  // frestas luminosas nas juntas (ombro, cotovelo, pulso)
  const j = (p3, w) => { const p = S.pr(p3); glowDot(ctx, p.x, p.y, w, glow); };
  j(A.E, 0.02); j(A.W, 0.014); limbBand(S, A.E, A.W, 0.08, fw * 1.0, edge, glow);
}
function chitinLeg(S, hx, Lg) {
  const ctx = S.ctx, D = S.D, glow = S.r.feat?.glow || '#9aff6a';
  const base = mix(S.skin, '#0c0c0e', 0.2), edge = shade(base, -0.65);
  const tw = D.thighW * 0.5, kw = D.kneeW * 0.5, cw = D.calfW * 0.42, aw = D.ankleW * 0.5;
  const front = app(Lg.Rl, [0, 0, 1]), lat = app(Lg.Rl, [Lg.side, 0, 0]);
  tube3(S, [Lg.H, lerp3(Lg.H, Lg.K, 0.5), Lg.K], [tw, tw * 0.86, kw], base, { gloss: 0.95, occl: 0.4 });
  limbBand(S, Lg.H, Lg.K, 0.4, tw * 0.85, edge);
  spur(S, Lg.K, add3(Lg.K, add3(sc3(front, 0.045), sc3(lat, 0.008))), 0.017, base); // espora no joelho
  tube3(S, [Lg.K, lerp3(Lg.K, Lg.A, 0.4), Lg.A], [kw * 0.92, cw, aw], base, { gloss: 0.95, occl: 0.4 });
  limbBand(S, Lg.K, Lg.A, 0.35, cw * 1.05, edge); limbBand(S, Lg.K, Lg.A, 0.68, cw * 0.8, edge);
  // metatarso alongado (tornozelo → bola do pé) e 3 garras no dedo
  tube3(S, [Lg.A, lerp3(Lg.A, Lg.ball, 0.5), Lg.ball], [aw * 0.85, aw * 0.72, aw * 0.6], shade(base, -0.1), { gloss: 0.8, occl: 0.3 });
  const fw = nrm3(sub3(Lg.toe, Lg.ball));
  tube3(S, [Lg.heel, lerp3(Lg.heel, Lg.ball, 0.5), Lg.ball, Lg.toe], [aw * 0.85, aw * 1.0, aw * 0.95, aw * 0.65], shade(base, -0.05), { gloss: 0.85, occl: 0.3 }); // pé: sola de placa
  for (let i = -1; i <= 1; i++) { const p0 = add3(Lg.toe, sc3(lat, i * 0.011)), p1 = add3(p0, add3(sc3(fw, 0.05), [0, -0.004, 0])); const a = S.pr(p0), b = S.pr(p1), n = perp2(a, b); ctx.beginPath(); ctx.moveTo(a.x - n.x * 0.007, a.y - n.y * 0.007); ctx.lineTo(b.x, b.y); ctx.lineTo(a.x + n.x * 0.007, a.y + n.y * 0.007); ctx.closePath(); ctx.fillStyle = shade(base, 0.45); ctx.fill(); ctx.strokeStyle = rgba(edge, 0.95); ctx.lineWidth = Math.max(S.px * 1.2, 0.002); ctx.stroke(); } // garras em ponta
  spur(S, Lg.heel, add3(Lg.heel, add3(sc3(fw, -0.03), [0, 0.008, 0])), 0.011, shade(base, 0.2));
  const k = S.pr(Lg.K), a = S.pr(Lg.A);
  glowDot(ctx, k.x, k.y, 0.018, glow); glowDot(ctx, a.x, a.y, 0.012, glow);
}

// ---- armação de metal esquelético (autômato do Sepulcro)
const metalCol = S => ({ bone: mix(S.skin, '#7d8490', 0.42), dark: '#16181c', worn: mix(S.skin, '#4a4f58', 0.4) });
function metalJoint(S, c, R, r, col) { fillShaded(S, ellipsoid(S, c, R, r, r, r), col, { gloss: 0.9, light: 0.3, line: 0.9 }); }
function neonRing(S, c3, r, glow, a = 0.9) {
  const ctx = S.ctx, p = S.pr(c3);
  ctx.save(); if (S.detail > 0) { ctx.shadowColor = glow; ctx.shadowBlur = 6; }
  ctx.strokeStyle = rgba(glow, a); ctx.lineWidth = Math.max(S.px * 1.8, 0.0028); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke(); ctx.restore();
  glowDot(ctx, p.x, p.y, r * 0.8, glow);
}
/** Osso duplo: dois tubos finos lado a lado de a até b (o de trás primeiro), com um pistão fino no meio. */
function twinBone(S, a, b, Rl, col, o = {}) {
  const off = sc3(nrm3(app(Rl, [1, 0, 0])), o.off ?? 0.013);
  const A1 = sub3(a, off), B1 = sub3(b, off), A2 = add3(a, off), B2 = add3(b, off);
  const pair = S.pr(lerp3(A1, B1, 0.5)).d <= S.pr(lerp3(A2, B2, 0.5)).d ? [[A1, B1], [A2, B2]] : [[A2, B2], [A1, B1]];
  const w = o.w ?? 0.011;
  for (const [p, q] of pair) tube3(S, [p, lerp3(p, q, 0.5), q], [w, w * 0.92, w * 0.84], col.bone, { gloss: 0.75, occl: 0.3 });
  if (o.piston) tube3(S, [lerp3(a, b, 0.22), lerp3(a, b, 0.62)], [0.0055, 0.0055], '#aab0ba', { gloss: 0.9, occl: 0.1, line: 0.8 });
}
function metalArm(S, hx, A) {
  const ctx = S.ctx, glow = S.r.feat?.glow || '#39ff14', col = metalCol(S);
  twinBone(S, A.S, A.E, A.Ra, col, { piston: true });
  twinBone(S, A.E, A.W, A.Rf, col, { piston: false, w: 0.01, off: 0.011 });
  metalJoint(S, A.S, A.Ra, 0.024, col.worn);
  metalJoint(S, A.E, A.Rf, 0.022, col.worn);
  metalJoint(S, A.W, A.Rw, 0.017, col.worn);
  neonRing(S, A.E, 0.026, glow);
  // mão esquelética (as garras/o rifle vêm de held)
  tube3(S, [A.W, lerp3(A.W, A.T, 0.55), A.T], [0.011, 0.009, 0.006], col.bone, { gloss: 0.7, occl: 0.3 });
  if (S.detail > 0) { ctx.strokeStyle = rgba('#05060a', 0.6); ctx.lineWidth = S.px; const a = S.pr(lerp3(A.E, A.W, 0.5)); ctx.beginPath(); ctx.arc(a.x, a.y, 0.012, 0, TAU); ctx.stroke(); }
}
function metalLeg(S, hx, Lg) {
  const glow = S.r.feat?.glow || '#39ff14', col = metalCol(S);
  twinBone(S, Lg.H, Lg.K, Lg.Rl, col, { piston: true, w: 0.013, off: 0.015 });
  twinBone(S, Lg.K, Lg.A, Lg.Rs, col, { piston: false, w: 0.011, off: 0.013 });
  metalJoint(S, Lg.H, Lg.Rl, 0.026, col.worn);
  metalJoint(S, Lg.K, Lg.Rl, 0.024, col.worn);
  metalJoint(S, Lg.A, Lg.Rf, 0.019, col.worn);
  neonRing(S, Lg.K, 0.028, glow);
  // pé em chapa de cunha: tornozelo → bola → ponta, com espora no calcanhar
  const fw = nrm3(sub3(Lg.toe, Lg.ball));
  tube3(S, [Lg.heel, lerp3(Lg.heel, Lg.ball, 0.5), Lg.ball, Lg.toe], [0.016, 0.017, 0.015, 0.009], col.worn, { gloss: 0.7, occl: 0.3 });
  tube3(S, [Lg.A, Lg.ball], [0.009, 0.009], col.bone, { gloss: 0.7, occl: 0.2 });
  spur(S, Lg.heel, add3(Lg.heel, add3(sc3(fw, -0.03), [0, 0.012, 0])), 0.011, col.dark);
}
function metalNeck(S, hx) {
  const J = S.J, D = S.D, col = metalCol(S);
  const base = add3(J.neckBase, app(J.Rn, [0, -0.012, -0.002])), top = add3(J.neckTop, app(J.Rh, [0, D.headH * 0.12, 0]));
  const w = D.neckW * 0.46;
  tube3(S, [lerp3(base, top, 0.03), lerp3(base, top, 0.2), lerp3(base, top, 0.44)], [w * 1.1, w, w], col.worn, { gloss: 0.7, occl: 0.5 });
  tube3(S, [lerp3(base, top, 0.46), lerp3(base, top, 0.54)], [w * 0.4, w * 0.4], col.dark, { gloss: 0.1, occl: 0.1, line: 0.6 }); // cabo entre os blocos
  tube3(S, [lerp3(base, top, 0.56), lerp3(base, top, 0.8), lerp3(base, top, 1)], [w * 0.95, w * 0.9, w * 0.85], col.worn, { gloss: 0.7, occl: 0.5 });
}
/** Tronco esquelético: cavidade escura, coluna de 5 vértebras, 4 costelas por lado em arco, esterno, travessa de ombro e placa de pelve (por profundidade). */
function metalTorso(S, hx) {
  const ctx = S.ctx, J = S.J, col = metalCol(S), glow = S.r.feat?.glow || '#39ff14';
  const dark = '#1b1d22', rib = mix(S.skin, '#5a6068', 0.5);
  // cavidade do tronco (atrás das costelas): o vazio escuro entre os ossos
  const o = torsoOutline(S, 2, 7, -0.01);
  ctx.beginPath(); ctx.moveTo(o.L[0].x, o.L[0].y); for (const p of o.L) ctx.lineTo(p.x, p.y); for (const p of o.R.slice().reverse()) ctx.lineTo(p.x, p.y); ctx.closePath();
  ctx.fillStyle = rgba('#07080a', 0.94); ctx.fill();
  const items = [];
  // costelas: 4 anéis (níveis 3..6), metade de trás e metade da frente, cada um com a sua profundidade
  for (let i = 3; i <= 6; i++) {
    const L = J.levels[i];
    const ring = (a0, a1) => {
      const P3 = [];
      for (let k = 0; k <= 8; k++) {
        const a = lerp(a0, a1, k / 8), sn = Math.sin(a), z = sn > 0 ? L.zf : L.zb;
        P3.push(add3(L.c, app(L.R, [Math.cos(a) * L.hw * 0.98, -0.012 * Math.max(0, sn), sn * z * 1.02])));
      }
      return P3;
    };
    const wid = i === 6 ? 0.0065 : 0.0085;
    for (const [a0, a1] of [[Math.PI, TAU], [0.18, Math.PI - 0.18]]) {
      const P3 = ring(a0, a1);
      items.push({ d: P3.reduce((s, p) => s + S.pr(p).d, 0) / P3.length, fn: () => tube3(S, P3, P3.map(() => wid), rib, { gloss: 0.8, occl: 0.3, line: 0.9 }) });
    }
  }
  // coluna: 5 vértebras do quadril ao pescoço (níveis 8, 6, 4, 2, 1), coladas nas costas
  const vert = [8, 6, 4, 2, 1].map(i => add3(J.levels[i].c, app(J.levels[i].R, [0, 0, -J.levels[i].zb * 0.55])));
  items.push({ d: S.pr(vert[2]).d, fn: () => {
    tube3(S, vert, vert.map(() => 0.006), col.dark, { gloss: 0.3, occl: 0.1, line: 0.7 });
    for (let k = 0; k < vert.length; k++) { const v = vert[k]; fillShaded(S, ellipsoid(S, v, J.levels[[8, 6, 4, 2, 1][k]].R, 0.018 - k * 0.001, 0.012, 0.016), col.bone, { gloss: 0.8, light: 0.3, line: 0.9 }); }
  } });
  // esterno e travessa de ombro (de frente)
  const st = [3, 4, 5, 6].map(i => add3(J.levels[i].c, app(J.levels[i].R, [0, -0.006, J.levels[i].zf * 0.97])));
  items.push({ d: S.pr(st[1]).d + 0.002, fn: () => tube3(S, st, [0.009, 0.008, 0.0075, 0.007], col.worn, { gloss: 0.8, occl: 0.2, line: 0.9 }) });
  const L2 = J.levels[2], sh = [add3(L2.c, app(L2.R, [-L2.hw * 0.95, 0.004, 0])), L2.c, add3(L2.c, app(L2.R, [L2.hw * 0.95, 0.004, 0]))];
  items.push({ d: S.pr(L2.c).d, fn: () => { tube3(S, sh, [0.011, 0.012, 0.011], col.bone, { gloss: 0.8, occl: 0.3 }); for (const s of [sh[0], sh[2]]) metalJoint(S, s, L2.R, 0.02, col.worn); } });
  items.sort((a, b) => a.d - b.d);
  for (const it of items) it.fn();
  // pelve: placa de chapa com travessa e as duas juntas dos quadris
  const pv = torsoOutline(S, 7, 9, 0.002);
  const pts = [...pv.L, ...pv.R.slice().reverse()];
  fillShaded(S, pts, col.dark, { gloss: 0.7, light: 0.25, line: 1 });
  const hip = J.levels[8];
  tube3(S, [add3(hip.c, app(hip.R, [-hip.hw * 0.9, 0.004, hip.zf * 0.5])), add3(hip.c, app(hip.R, [0, 0.004, hip.zf * 0.85])), add3(hip.c, app(hip.R, [hip.hw * 0.9, 0.004, hip.zf * 0.5]))], [0.008, 0.009, 0.008], col.bone, { gloss: 0.8, occl: 0.2 });
}

function serpentPts(S, hx) {
  if (hx._sn) return hx._sn;
  const J = S.J, P0 = J.P0, yaw = J.yawAt[8] || 0;
  const Ry = rotY(yaw);
  const ph = hx.ph, amp = 0.035 + 0.045 * Math.min(1.5, hx.mv);
  // desce do quadril até o chão e enrola em volta do corpo (a ponta levanta)
  const path = [[0, P0[1] - 0.02, 0.0], [0, P0[1] * 0.5, -0.02], [0.04, 0.075, -0.05], [0.19, 0.065, -0.01], [0.27, 0.06, 0.13], [0.15, 0.055, 0.25], [-0.06, 0.05, 0.27], [-0.24, 0.045, 0.15], [-0.29, 0.04, -0.06], [-0.18, 0.035, -0.25], [0.02, 0.035, -0.31], [0.16, 0.11, -0.26]];
  const W = [S.D.HW * 0.95, S.D.HW * 0.9, 0.08, 0.075, 0.07, 0.064, 0.057, 0.049, 0.04, 0.03, 0.018, 0.006];
  const pts = path.map(([x, y, z], k) => {
    const t = k / (path.length - 1);
    const sw = Math.sin(ph * TAU - k * 0.9) * amp * t;
    const p = app(Ry, [x + sw, 0, z + Math.cos(ph * TAU - k * 0.9) * amp * 0.5 * t]);
    return [P0[0] + p[0], k < 2 ? y : Math.max(y, W[k] * 0.9), P0[2] + p[2]];
  });
  hx._sn = { pts, W };
  return hx._sn;
}
function serpent(S, hx, phase) {
  const { pts, W } = serpentPts(S, hx);
  const pd = S.pr(S.J.P0).d;
  // trechos na frente do corpo (laço da cauda) e atrás: cada um na sua fase da pintura
  const front = pts.map((p, k) => k >= 2 && S.pr(p).d > pd + 0.03);
  let k = 0;
  while (k < pts.length) {
    const f = front[k];
    let e = k;
    while (e + 1 < pts.length && front[e + 1] === f) e++;
    const a = Math.max(0, k - 1), b = Math.min(pts.length - 1, e + (f ? 1 : 0));
    if (f === (phase === 'front') && b > a) {
      const sub = pts.slice(a, b + 1), sw = W.slice(a, b + 1);
      tube3(S, sub, sw, S.skin, { skin: true, gloss: 0.45, after: c => {
        if (S.detail < 1) return;
        c.strokeStyle = rgba(deepen(S.skin, 0.6), 0.45); c.lineWidth = S.px * 1.1;
        for (let q = 0; q < sub.length; q++) { const p = S.pr(sub[q]); for (let z = -1; z <= 1; z++) { c.beginPath(); c.arc(p.x + z * sw[q] * 0.5, p.y - sw[q] * 0.2, sw[q] * 0.32, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); } }
      } });
    }
    k = e + 1;
  }
}
function mass(S, hx) {
  const J = S.J, P0 = J.P0, R = J.Rp, h = hx.h;
  const rr = rng(hx.seed + 55);
  const ph = hx.ph;
  const col = mix(S.skin, '#8a3a3a', 0.25);
  const lumps = [{ c: [P0[0], 0.17, P0[2] - 0.01], r: [0.3, 0.19, 0.27] }];
  for (let i = 0; i < 7; i++) {
    const a = rr() * TAU, d = 0.12 + rr() * 0.14, pul = 1 + 0.08 * Math.sin(ph * TAU * 2 + i);
    const off = app(R, [Math.cos(a) * d, 0, Math.sin(a) * d]);
    lumps.push({ c: [P0[0] + off[0], 0.08 + rr() * 0.22, P0[2] + off[2]], r: [(0.07 + rr() * 0.07) * pul, (0.06 + rr() * 0.06) * pul, (0.07 + rr() * 0.07) * pul] });
  }
  const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  lumps.map(L => ({ L, d: S.pr(L.c).d })).sort((a, b) => a.d - b.d).forEach(({ L }, k) => {
    fillShaded(S, ellipsoid(S, L.c, I3, ...L.r), k ? shade(col, (k % 3 - 1) * 0.06) : col, { gloss: 0.5, dark: 0.6, after: (c, b) => { if (S.skinFx) S.skinFx(c, b); fillTile(c, 'veias', col, b, 1, 0.6); } });
  });
  // olhos e bocas na superfície virada para a câmera
  const ctx = S.ctx;
  const eyes = [[0.6, 0.18], [-0.5, 0.26], [0.15, 0.32], [-0.8, 0.1], [1.1, 0.12]];
  eyes.forEach(([a, y], i) => {
    const n = app(R, [Math.sin(a), 0, Math.cos(a)]);
    if (n[0] * S.pr.sin + n[2] * S.pr.cos < 0.25) return;
    const p = S.pr([P0[0] + n[0] * 0.27, y, P0[2] + n[2] * 0.25]);
    eyeball(S, p.x, p.y, 0.018 + (i % 3) * 0.008, Math.sin(ph * TAU + i) * 0.6, 0.2, i % 2 ? '#a01818' : '#c8a020', Math.max(0, Math.sin(ph * TAU * 3 + i * 2)) > 0.92 ? 0.9 : 0);
  });
  for (const [a, y] of [[-0.2, 0.12], [0.9, 0.22]]) {
    const n = app(R, [Math.sin(a), 0, Math.cos(a)]);
    if (n[0] * S.pr.sin + n[2] * S.pr.cos < 0.3) continue;
    const p = S.pr([P0[0] + n[0] * 0.28, y, P0[2] + n[2] * 0.26]);
    const o = 0.012 + 0.02 * Math.max(0, Math.sin(ph * TAU * 2 + a));
    mouthOval(S, p.x, p.y, 0.05, o, rr);
  }
  void h;
}
function mouthOval(S, x, y, w, o, R) {
  const ctx = S.ctx;
  ctx.fillStyle = '#5a1010'; ctx.beginPath(); ctx.ellipse(x, y, w * 1.12, o + 0.008, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#120202'; ctx.beginPath(); ctx.ellipse(x, y, w, o, 0, 0, TAU); ctx.fill();
  const top = [], bot = [];
  for (let k = 0; k <= 8; k++) { const t = k / 8, xx = x - w + 2 * w * t, yy = Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * o; top.push({ x: xx, y: y - yy }); bot.push({ x: xx, y: y + yy }); }
  teethAlong(ctx, top, { x: 0, y: 1 }, Math.max(0.006, o * 0.5 + 0.004), R);
  teethAlong(ctx, bot, { x: 0, y: -1 }, Math.max(0.005, o * 0.45 + 0.003), R);
}
function shroud(S, hx) {
  const J = S.J, ctx = S.ctx;
  const e6 = levelEdges(S, 6, 0.01), e8 = levelEdges(S, 8, 0.02);
  const dress = S.r.clothes?.top?.id && S.r.clothes.top.id !== 'none' ? S.r.clothes.top.color : '#d6dce0';
  const col = dress || '#d6dce0';
  const yEnd = -0.09; // fim da mortalha (tela; y para baixo): ~9 cm do chão, com farrapos
  const ph = hx.ph * TAU;
  const L = [], Rr = [];
  const n = 6;
  const hipW = Math.max(e8.r - e8.l, 0.15);
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const y = lerp(e6.y, yEnd, t);
    const flare = lerp((e6.r - e6.l) / 2, hipW * 0.78, Math.pow(t, 0.7));
    const cx = lerp((e6.l + e6.r) / 2, (e8.l + e8.r) / 2 + Math.sin(ph + 1) * 0.04, Math.min(1, t * 2)) + Math.sin(ph - t * 3) * 0.03 * t;
    L.push({ x: cx - flare, y }); Rr.push({ x: cx + flare, y });
  }
  const R = rng(hx.seed + 13);
  const last = L[L.length - 1], lastR = Rr[Rr.length - 1];
  const tat = [];
  for (let k = 0; k <= 9; k++) { const t = k / 9; tat.push({ x: lerp(last.x, lastR.x, t), y: last.y + (k % 2 ? -0.05 - R() * 0.06 : 0.02 + R() * 0.05) + Math.sin(ph * 2 + k) * 0.015 }); }
  ctx.beginPath(); ctx.moveTo(L[0].x, L[0].y);
  for (const p of L) ctx.lineTo(p.x, p.y);
  for (const p of tat) ctx.lineTo(p.x, p.y);
  for (let k = Rr.length - 1; k >= 0; k--) ctx.lineTo(Rr[k].x, Rr[k].y);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, e6.y, 0, last.y + 0.05);
  g.addColorStop(0, rgba(col, 0.97)); g.addColorStop(0.7, rgba(col, 0.86)); g.addColorStop(1, rgba(shade(col, -0.2), 0.62));
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = rgba(deepen(col, 0.6), 0.35); ctx.lineWidth = 0.008;
  for (let k = 1; k < 6; k++) { const x = lerp(L[2].x, Rr[2].x, k / 6); ctx.beginPath(); ctx.moveTo(x, L[1].y); ctx.quadraticCurveTo(x + Math.sin(ph + k) * 0.03, lerp(L[1].y, last.y, 0.5), x + (k - 3) * 0.02, last.y + 0.02); ctx.stroke(); }
  if (hx.h.blood > 0.1) for (let k = 0; k < 4; k++) splat(ctx, S, lerp(L[2].x, Rr[2].x, R()), lerp(L[1].y, last.y, R()), 0.012 + R() * 0.02, R);
  ctx.restore();
  ctx.strokeStyle = rgba(deepen(col, 0.7), 0.45); ctx.lineWidth = S.px * 1.2; ctx.stroke();
  void J;
}

// ---------------------------------------------------------------- tronco: avental, costelas, costuras, boca na barriga, sangue
function apron(S, hx, facing) {
  const ctx = S.ctx, J = S.J;
  const col = '#3a2a1e';
  const R = rng(hx.seed + 21);
  if (facing > -0.1) {
    const L8 = J.levels[8];
    const lo = (u) => S.pr(add3(L8.c, app(J.Rp, [u * (L8.hw * 1.15), -0.27, L8.zf + 0.02])));
    const pts = [torsoSurf(S, 3, 0.5, 1, 0.006), torsoSurf(S, 5, 0.8, 1, 0.008), torsoSurf(S, 8, 1, 1, 0.012), lo(1), lo(0), lo(-1), torsoSurf(S, 8, -1, 1, 0.012), torsoSurf(S, 5, -0.8, 1, 0.008), torsoSurf(S, 3, -0.5, 1, 0.006)];
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts) ctx.lineTo(p.x, p.y); ctx.closePath();
    ctx.fillStyle = col; ctx.fill();
    ctx.save(); ctx.clip();
    const b = bbox(pts);
    const g = ctx.createLinearGradient(b.x0, 0, b.x1, 0); g.addColorStop(0, rgba(S.L.light, 0.12)); g.addColorStop(0.5, rgba(S.L.light, 0)); g.addColorStop(1, rgba(S.L.shadow, 0.45)); ctx.fillStyle = g; ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    const n = 3 + Math.round(hx.h.blood * 7);
    for (let k = 0; k < n; k++) splat(ctx, S, lerp(b.x0, b.x1, R()), lerp(b.y0, b.y1 * 0.9 + b.y0 * 0.1, R()), 0.012 + R() * 0.025, R, R() < 0.5 ? BLOOD : '#4a0608');
    ctx.restore();
    ctx.strokeStyle = rgba('#120a06', 0.7); ctx.lineWidth = S.px * 1.3; ctx.stroke();
    // alças até o pescoço
    const n0 = S.pr(add3(J.levels[1].c, app(J.levels[1].R, [0.035, 0.01, 0.02]))), n1 = S.pr(add3(J.levels[1].c, app(J.levels[1].R, [-0.035, 0.01, 0.02])));
    ctx.strokeStyle = col; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(n0.x, n0.y); ctx.moveTo(pts[8].x, pts[8].y); ctx.lineTo(n1.x, n1.y); ctx.stroke();
  } else {
    const a = torsoSurf(S, 2, 0.6, -1, 0.006), b = torsoSurf(S, 6, -0.9, -1, 0.006), c = torsoSurf(S, 2, -0.6, -1, 0.006), d = torsoSurf(S, 6, 0.9, -1, 0.006);
    ctx.strokeStyle = col; ctx.lineWidth = 0.014; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
  }
}
function ribs(S, hx) {
  const ctx = S.ctx;
  const R = rng(hx.seed + 33);
  const edge = [];
  for (let i = 3; i <= 6; i++) edge.push(torsoSurf(S, i, 0.62 - (i - 3) * 0.05, 1, 0.002));
  for (let i = 6; i >= 3; i--) edge.push(torsoSurf(S, i, -0.62 + (i - 3) * 0.05, 1, 0.002));
  ctx.beginPath(); roundedPoly(ctx, edge, true);
  const b = bbox(edge);
  const g = ctx.createRadialGradient((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0.005, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.x1 - b.x0) * 0.7);
  const MET = hx.h.material === 'metal'; // V8 P-WAR: costelas de metal negro, cavidade escura
  g.addColorStop(0, MET ? '#030504' : '#120202'); g.addColorStop(0.6, MET ? '#0a1210' : '#3a0606'); g.addColorStop(1, MET ? '#1c2a22' : '#7a1a16');
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.clip();
  // órgãos escuros pulsando atrás das costelas
  const c = { x: (b.x0 + b.x1) / 2, y: lerp(b.y0, b.y1, 0.55) }, pul = 1 + 0.08 * Math.sin(hx.ph * TAU * 2);
  ctx.fillStyle = rgba('#5a0c12', 0.85); ctx.beginPath(); ctx.ellipse(c.x + 0.015, c.y - 0.01, 0.03 * pul, 0.035 * pul, 0.3, 0, TAU); ctx.fill();
  for (let k = 0; k < 5; k++) {
    const lv = 3 + k * 0.62;
    const i0 = Math.floor(lv), t = lv - i0;
    const row = [];
    for (let u = -0.6; u <= 0.601; u += 0.15) { const A = torsoSurf(S, i0, u, 1, 0.006), B2 = torsoSurf(S, Math.min(9, i0 + 1), u, 1, 0.006); row.push({ x: lerp(A.x, B2.x, t), y: lerp(A.y, B2.y, t) + Math.abs(u) * 0.02 }); }
    const vis = row;
    ctx.strokeStyle = MET ? '#4a4e58' : BONE; ctx.lineWidth = 0.011 - k * 0.0008; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(vis[0].x, vis[0].y); for (const p of vis) ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.strokeStyle = rgba('#fff8e8', 0.4); ctx.lineWidth = 0.003; ctx.beginPath(); ctx.moveTo(vis[0].x, vis[0].y - 0.003); for (const p of vis) ctx.lineTo(p.x, p.y - 0.003); ctx.stroke();
  }
  const s0 = torsoSurf(S, 3, 0, 1, 0.007), s1 = torsoSurf(S, 6, 0, 1, 0.007);
  ctx.strokeStyle = MET ? '#343740' : shade(BONE, -0.1); ctx.lineWidth = 0.014; ctx.beginPath(); ctx.moveTo(s0.x, s0.y); ctx.lineTo(s1.x, s1.y); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = MET ? rgba('#202226', 0.95) : rgba('#9a2a20', 0.85); ctx.lineWidth = 0.005; ctx.beginPath(); roundedPoly(ctx, edge, true); ctx.stroke();
  if (!MET) drips(ctx, S, (b.x0 + b.x1) / 2, b.y1 - 0.005, 3, 0.07, R);
}
function torsoStitches(S, hx, facing) {
  const ctx = S.ctx, side = facing > -0.1 ? 1 : -1;
  const lines = [[[1, 0.05], [2, 0.08], [3, 0.05], [4, 0.02], [5, 0.05], [6, 0.03], [7, 0.0]], [[2, 0.7], [3, 0.45], [4, 0.2], [5, -0.05], [6, -0.3], [7, -0.55]], [[6, -0.9], [6, -0.5], [6, -0.1], [6, 0.3], [6, 0.7], [6, 0.9]]];
  for (const L of lines) { const pts = L.map(([i, u]) => torsoSurf(S, i, u * side, side, 0.004)).filter(p => p.vis > 0.05); stitchLine(ctx, S, pts, 0.005); }
  void hx;
}
function bellyMouth(S, hx) {
  const p = torsoSurf(S, 7, 0, 1, 0.004);
  const a = torsoSurf(S, 7, 0.55, 1, 0.004), b = torsoSurf(S, 7, -0.55, 1, 0.004);
  const w = Math.abs(b.x - a.x) / 2;
  if (w < 0.01) return;
  const o = 0.012 + 0.035 * Math.max(0, Math.sin(hx.ph * TAU * 2)) + hx.mouthOpen * 0.04;
  mouthOval(S, p.x, p.y, w, o, rng(hx.seed + 44));
  drips(S.ctx, S, p.x, p.y + o, 2, 0.05, rng(hx.seed + 45));
}
function torsoBlood(S, hx, facing) {
  const R = rng(hx.seed + 66);
  const side = facing > -0.1 ? 1 : -1;
  const n = Math.round(hx.h.blood * (side > 0 ? 9 : 4));
  for (let k = 0; k < n; k++) {
    const i = 2 + Math.floor(R() * 6), u = (R() * 2 - 1) * 0.8;
    const p = torsoSurf(S, i, u, side, 0.008);
    if (p.vis < 0.15) continue;
    splat(S.ctx, S, p.x, p.y, 0.008 + R() * 0.018, R);
  }
}

// ---------------------------------------------------------------- cabeças
function ownHead(S, hx, HC) {
  const h = hx.h, J = S.J, D = S.D, ctx = S.ctx;
  const R = rng(hx.seed + 77);
  if (h.head === 'sem_cabeca') {
    const p = S.pr(J.neckTop), q = S.pr(lerp3(J.neckBase, J.neckTop, 0.85));
    const rx = D.neckW * 0.58, ry = rx * (0.22 + 0.12 * Math.abs(Math.cos(S.theta)));
    // carne irregular, traqueia e vértebra
    ctx.fillStyle = '#5a0a0c'; ctx.beginPath();
    for (let k = 0; k <= 14; k++) { const a = k / 14 * TAU, rr = 1 + (R() - 0.5) * 0.35; ctx[k ? 'lineTo' : 'moveTo'](p.x + Math.cos(a) * rx * rr * 1.08, p.y + Math.sin(a) * ry * rr * 1.15); }
    ctx.closePath(); ctx.fill();
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rx);
    g.addColorStop(0, '#b02a2a'); g.addColorStop(0.6, '#6a0a0a'); g.addColorStop(1, '#2a0303');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx * 0.92, ry * 0.9, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1a0202'; ctx.beginPath(); ctx.ellipse(p.x + rx * 0.25 * Math.cos(S.theta), p.y, rx * 0.16, ry * 0.32, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = BONE; ctx.beginPath(); ctx.ellipse(p.x - rx * 0.28 * Math.cos(S.theta), p.y, rx * 0.2, ry * 0.36, 0, 0, TAU); ctx.fill();
    drips(ctx, S, p.x, q.y, 4, 0.08, R);
    // jorro intermitente
    const pul = Math.max(0, Math.sin(hx.ph * TAU * 3));
    if (pul > 0.6) { ctx.fillStyle = rgba(BLOOD, 0.85); for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(p.x + (R() - 0.5) * rx * 1.5, p.y - pul * 0.03 - R() * 0.05, 0.004 + R() * 0.005, 0, TAU); ctx.fill(); } }
    return;
  }
  if (h.head === 'elmo_sino' || h.head === 'elmo_cunha') return helmet(S, hx, HC);
  if (h.head === 'caixa') return boxHead(S, hx, HC);
  if (h.head === 'saco') return sackHead(S, hx, HC);
  if (h.head === 'olhos') return eyeCluster(S, hx, HC);
  if (h.head === 'aberta') return splitHead(S, hx, HC);
}
function helmet(S, hx, HC) {
  const J = S.J, h = hx.h;
  const base = add3(J.neckTop, app(J.Rn, [0, -0.02, 0]));
  const Rh = J.Rh;
  const T = v => add3(base, app(Rh, v));
  const k = clamp(S.D.headH / 0.105, 0.85, 1.2); // acompanha o tamanho da cabeça
  if (h.head === 'elmo_sino') {
    const rings = [[0, 0.138], [0.06, 0.133], [0.16, 0.112], [0.25, 0.084], [0.31, 0.05], [0.335, 0.0]];
    const N = 12, V = [], F = [];
    for (const [y, r] of rings) for (let i = 0; i < N; i++) { const a = i / N * TAU; V.push(T([Math.sin(a) * r * k, y * k, Math.cos(a) * r * k * 0.92])); }
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N, c = (j + 1) * N + (i + 1) % N, d = (j + 1) * N + i; F.push([a, b, c, d]); }
    F.push([...Array(N).keys()].reverse());
    const { P } = poly(S, V, F, '#55504a', { rust: 1, seed: hx.seed, spec: 0.5, smooth: true });
    // fenda vertical (fora do centro) e rebites
    const view = [S.pr.sin, 0, S.pr.cos];
    const fwd = app(Rh, [0.25, 0, 1]);
    if (dot3(nrm3(fwd), view) > 0.1) {
      const s0 = S.pr(T([0.03 * k, 0.07 * k, 0.137 * k])), s1 = S.pr(T([0.025 * k, 0.24 * k, 0.093 * k])), s2 = S.pr(T([0.05 * k, 0.24 * k, 0.089 * k])), s3 = S.pr(T([0.055 * k, 0.07 * k, 0.133 * k]));
      const ctx = S.ctx; ctx.fillStyle = '#060404'; ctx.beginPath(); ctx.moveTo(s0.x, s0.y); ctx.lineTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.lineTo(s3.x, s3.y); ctx.closePath(); ctx.fill();
      if (S.r.feat?.glow) { const g = ctx.createRadialGradient((s0.x + s2.x) / 2, (s0.y + s2.y) / 2, 0, (s0.x + s2.x) / 2, (s0.y + s2.y) / 2, 0.03); g.addColorStop(0, rgba(S.r.feat.glow, 0.9)); g.addColorStop(1, rgba(S.r.feat.glow, 0)); ctx.fillStyle = g; ctx.fillRect(s0.x - 0.04, s1.y - 0.04, 0.08, s0.y - s1.y + 0.08); }
    }
    rivets(S, P.slice(N, 2 * N), 0.006);
    if (h.blood > 0.2) { const R = rng(hx.seed + 9); for (let i = 0; i < N; i += 3) { const p = P[i]; if (p.d > S.pr(base).d) drips(S.ctx, S, p.x, p.y, 1, 0.05 + R() * 0.05, R); } }
    // ganchos pendurados na borda
    for (const a of [0.8, 2.6, 4.2]) { const p0 = T([Math.sin(a) * 0.138 * k, 0, Math.cos(a) * 0.127 * k]), p1 = add3(p0, [0, -0.06, 0]); tube3(S, [p0, p1], [0.003, 0.003], '#3a3632', { line: 0.6, rim: false, occl: 0 }); const q = S.pr(p1); S.ctx.strokeStyle = '#3a3632'; S.ctx.lineWidth = 0.005; S.ctx.beginPath(); S.ctx.arc(q.x, q.y + 0.012, 0.012, -0.5, Math.PI); S.ctx.stroke(); }
  } else {
    const w = 0.13 * k, d = 0.13 * k;
    const V = [T([w, 0, d]), T([-w, 0, d]), T([-w, 0, -d]), T([w, 0, -d]), T([0, 0.38 * k, 0.33 * k]), T([0, 0.27 * k, -0.2 * k])];
    const F = [[0, 4, 5, 3], [1, 2, 5, 4], [0, 1, 4], [3, 5, 2], [0, 3, 2, 1]];
    const { P } = poly(S, V, F, '#5a5650', { rust: 0.9, seed: hx.seed, spec: 0.6 });
    const ctx = S.ctx;
    ctx.strokeStyle = rgba('#e8e4dc', 0.55); ctx.lineWidth = S.px * 1.8; ctx.beginPath(); ctx.moveTo(P[4].x, P[4].y); ctx.lineTo(P[5].x, P[5].y); ctx.stroke();
    rivets(S, [lerp2(P[0], P[4], 0.3), lerp2(P[1], P[4], 0.3), lerp2(P[3], P[5], 0.3), lerp2(P[2], P[5], 0.3), lerp2(P[0], P[3], 0.5), lerp2(P[1], P[2], 0.5)], 0.007);
    if (h.blood > 0.2) { const R = rng(hx.seed + 9); for (const i of [0, 1]) drips(ctx, S, P[i].x, P[i].y, 2, 0.06, R); }
  }
  void HC;
}
const lerp2 = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), d: lerp(a.d || 0, b.d || 0, t) });
function rivets(S, pts, r) {
  const ctx = S.ctx;
  for (const p of pts) { ctx.fillStyle = '#2a2622'; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill(); ctx.fillStyle = rgba('#d8d0c4', 0.55); ctx.beginPath(); ctx.arc(p.x - r * 0.3, p.y - r * 0.3, r * 0.35, 0, TAU); ctx.fill(); }
}
function boxHead(S, hx, HC) {
  const J = S.J;
  const s = Math.max(0.09, S.D.headW * 0.85);
  const Rb = mul(J.Rh, rotZ(0.09));
  const c = add3(J.head, app(J.Rh, [0, 0.01, 0]));
  const V = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const e of [-1, 1]) V.push(add3(c, app(Rb, [a * s, b * s * 1.05, e * s])));
  const F = [[0, 2, 6, 4], [1, 5, 7, 3], [0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6]];
  const front = [5, 1, 3, 7]; // e = +1 (frente)
  const R = rng(hx.seed + 3);
  poly(S, V, F, '#9a7a52', { rust: 0, spec: 0.1, seed: hx.seed, after: (ctx, F0, P) => {
    const isFront = F0.f.includes(1) && F0.f.includes(3) && F0.f.includes(5) && F0.f.includes(7);
    const b = bbox(F0.f.map(i => P[i]));
    // fita adesiva e manchas
    ctx.fillStyle = rgba('#c8b48a', 0.75); ctx.fillRect(b.x0, lerp(b.y0, b.y1, 0.12), b.x1 - b.x0, (b.y1 - b.y0) * 0.1);
    ctx.fillStyle = rgba('#5a3a1a', 0.35); for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(lerp(b.x0, b.x1, R()), lerp(b.y0, b.y1, R()), (b.x1 - b.x0) * 0.12, 0, TAU); ctx.fill(); }
    if (isFront) {
      const P3 = (u, v) => S.pr(add3(c, app(Rb, [u * s, v * s, s * 1.01])));
      ctx.fillStyle = '#080605';
      for (const sx of [-0.45, 0.4]) { const e = P3(sx, 0.2); ctx.beginPath(); ctx.ellipse(e.x, e.y, s * 0.2 * Math.abs(S.pr.cos), s * 0.16, (R() - 0.5) * 0.5, 0, TAU); ctx.fill(); }
      // sorriso desenhado à mão (marcador)
      ctx.strokeStyle = rgba('#1a0a0a', 0.85); ctx.lineWidth = s * 0.06; ctx.beginPath();
      for (let k = 0; k <= 8; k++) { const u = -0.6 + 1.2 * k / 8, p = P3(u, -0.35 - 0.25 * (1 - (u / 0.6) ** 2)); k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
      ctx.stroke();
      ctx.lineWidth = s * 0.03; for (let k = 1; k < 8; k++) { const u = -0.6 + 1.2 * k / 8, p = P3(u, -0.35 - 0.25 * (1 - (u / 0.6) ** 2)); ctx.beginPath(); ctx.moveTo(p.x, p.y - s * 0.08); ctx.lineTo(p.x, p.y + s * 0.08); ctx.stroke(); }
      if (hx.h.blood > 0.2) { const p = P3(0.4, 0.05); drips(ctx, S, p.x, p.y, 2, s * 0.6, R); }
    }
  } });
  void front; void HC;
}
function sackHead(S, hx, HC) {
  const ctx = S.ctx;
  const o = HC.outline(0.14, 1.3, -1);
  const pts = hull([...o.L, ...o.R, HC.P(0.18, 1.14, -0.15), HC.P(-0.2, 1.1, -0.3)].map(p => ({ x: p.x, y: p.y })));
  const col = '#8a7450';
  fillShaded(S, pts, col, { gloss: 0.05, after: (c, b) => {
    c.strokeStyle = rgba('#4a3a22', 0.35); c.lineWidth = S.px * 0.9;
    for (let y = b.y0; y < b.y1; y += 0.008) { c.beginPath(); c.moveTo(b.x0, y); c.lineTo(b.x1, y + 0.002); c.stroke(); }
    for (let x = b.x0; x < b.x1; x += 0.009) { c.beginPath(); c.moveTo(x, b.y0); c.lineTo(x + 0.002, b.y1); c.stroke(); }
    if (hx.h.blood > 0.1) { const R = rng(hx.seed + 2); for (let k = 0; k < 3; k++) splat(c, S, lerp(b.x0, b.x1, R()), lerp(b.y0, b.y1, R()), 0.012 + R() * 0.012, R, '#4a1208'); }
  } });
  // buracos dos olhos (costurados em volta) e boca
  if (HC.cos > -0.1) {
    const R = rng(hx.seed + 5);
    for (const s of [-1, 1]) {
      const e = HC.surf(s * 0.4, 0.05, 0.12);
      if (e.vis < 0.08) continue;
      const rx = HC.W * 0.12 * Math.max(0.3, Math.abs(HC.fx(s * 0.4, 0.05))), ry = HC.H * 0.06 * (s > 0 ? 1 : 0.8);
      ctx.fillStyle = '#050303'; ctx.beginPath(); ctx.ellipse(e.x, e.y, rx, ry, (R() - 0.5) * 0.4, 0, TAU); ctx.fill();
      if (hx.h.eyes === 'brilho' || S.r.feat?.glow) { ctx.fillStyle = rgba(S.r.feat.glow || '#ff2020', 0.9); ctx.beginPath(); ctx.arc(e.x, e.y, ry * 0.35, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = rgba('#2a1a0a', 0.9); ctx.lineWidth = S.px * 1.2;
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; ctx.beginPath(); ctx.moveTo(e.x + Math.cos(a) * rx * 0.9, e.y + Math.sin(a) * ry * 0.9); ctx.lineTo(e.x + Math.cos(a) * rx * 1.45, e.y + Math.sin(a) * ry * 1.45); ctx.stroke(); }
    }
    const m = HC.surf(0, -0.4, 0.12);
    if (m.vis > 0.1) { const w = HC.W * 0.22 * Math.abs(HC.cos); stitchLine(ctx, S, [{ x: m.x - w, y: m.y }, { x: m.x, y: m.y + 0.004 }, { x: m.x + w, y: m.y - 0.002 }], 0.004); }
  }
  // corda no pescoço
  const n0 = S.pr(lerp3(S.J.neckBase, S.J.neckTop, 0.55));
  ctx.strokeStyle = '#6a5432'; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.ellipse(n0.x, n0.y, S.D.neckW * 0.62, 0.012, 0, 0, Math.PI); ctx.stroke();
  ctx.strokeStyle = rgba('#2a2010', 0.6); ctx.lineWidth = S.px; ctx.stroke();
  const kn = { x: n0.x + S.D.neckW * 0.3 * HC.cos, y: n0.y + 0.012 }; ctx.fillStyle = '#6a5432'; ctx.beginPath(); ctx.arc(kn.x, kn.y, 0.012, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#6a5432'; ctx.lineWidth = 0.007; ctx.beginPath(); ctx.moveTo(kn.x, kn.y); ctx.lineTo(kn.x + 0.01, kn.y + 0.07); ctx.moveTo(kn.x, kn.y); ctx.lineTo(kn.x - 0.012, kn.y + 0.06); ctx.stroke();
}
function eyeCluster(S, hx, HC) {
  const J = S.J;
  const R = rng(hx.seed + 17);
  const base = J.neckTop;
  const list = [];
  for (let i = 0; i < 11; i++) {
    const a = R() * TAU, up = R();
    const off = [Math.cos(a) * (0.03 + R() * 0.07), up * 0.15 + 0.01, Math.sin(a) * (0.03 + R() * 0.06) + 0.02];
    const p = add3(base, app(J.Rh, off));
    list.push({ p, r: 0.016 + R() * 0.03, gx: (R() - 0.5) * 1.6, gy: (R() - 0.5) * 1.2, look: R() < 0.4, ph: R() });
  }
  // talos
  for (const e of list) tube3(S, [base, lerp3(base, e.p, 0.6), e.p], [0.014, 0.01, 0.008], mix(S.skin, '#7a2020', 0.4), { gloss: 0.5, occl: 0.3, line: 0.7 });
  const cd = S.pr(add3(base, app(J.Rh, [0, 0.07, 0.02]))).d;
  list.map(e => ({ e, q: S.pr(e.p) })).sort((a, b) => a.q.d - b.q.d).forEach(({ e, q }) => {
    if (q.d < cd - 0.012) { fillShaded(S, [0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ x: q.x + Math.cos(k / 8 * TAU) * e.r, y: q.y + Math.sin(k / 8 * TAU) * e.r })), mix('#d8b8a8', S.skin, 0.3), { gloss: 0.6, after: (c, b) => fillTile(c, 'veias', '#d8b8a8', b, 1, 0.8) }); return; }
    const blink = Math.max(0, Math.sin((hx.ph + e.ph) * TAU * 2)) > 0.985 ? 0.85 : 0;
    eyeball(S, q.x, q.y, e.r, e.look ? 0 : e.gx, e.look ? 0 : e.gy, e.r > 0.03 ? '#a01818' : '#d0a020', blink);
  });
  void HC;
}
function splitHead(S, hx, HC) {
  const J = S.J, ctx = S.ctx;
  const base = add3(J.neckTop, app(J.Rh, [0, 0.0, 0.0]));
  const open = clamp(0.55 + hx.mouthOpen * 0.8 + 0.12 * Math.sin(hx.ph * TAU * 2), 0.3, 1.35);
  const flaps = [];
  const H = Math.max(0.17, S.D.headH * 1.7);
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * TAU;
    const rd = [Math.sin(a), 0, Math.cos(a)], tg = [Math.cos(a), 0, -Math.sin(a)];
    const L = (u, v, o) => add3(base, app(J.Rh, add3(add3(sc3(rd, 0.035 * (1 - v) + Math.sin(open) * H * v * 0.85 + o), sc3(tg, u * 0.06 * (1 - v * 0.7))), [0, Math.cos(open) * H * v + 0.01, 0])));
    const pts3 = [L(-1, 0, 0), L(-1.1, 0.4, 0.01), L(-0.7, 0.8, 0.012), L(0, 1, 0.01), L(0.7, 0.8, 0.012), L(1.1, 0.4, 0.01), L(1, 0, 0)];
    const n = app(J.Rh, rd);
    const view = [S.pr.sin, 0, S.pr.cos];
    const outer = dot3(n, view) * Math.cos(open * 0.6) > -0.05;
    const P = pts3.map(p => S.pr(p));
    flaps.push({ P, outer, d: P.reduce((a, p) => a + p.d, 0) / P.length });
  }
  // garganta
  const t0 = S.pr(add3(base, app(J.Rh, [0, 0.012, 0])));
  ctx.fillStyle = '#1a0202'; ctx.beginPath(); ctx.ellipse(t0.x, t0.y, 0.04, 0.02, 0, 0, TAU); ctx.fill();
  const R = rng(hx.seed + 8);
  flaps.sort((a, b) => a.d - b.d).forEach(F => {
    if (F.outer) fillShaded(S, F.P, S.skin, { gloss: 0.3, after: (c, b) => { if (S.skinFx) S.skinFx(c, b); } });
    else {
      fillShaded(S, F.P, '#8a1a1e', { gloss: 0.7, light: 0.3, after: c => { c.strokeStyle = rgba('#3a0408', 0.6); c.lineWidth = S.px * 1.2; for (let k = 1; k < 6; k++) { const a = F.P[k], b = F.P[0]; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(lerp(a.x, b.x, 0.6), lerp(a.y, b.y, 0.6)); c.stroke(); } } });
      const edge = F.P.slice(0, 7);
      const cx = edge.reduce((a, p) => a + p.x, 0) / 7, cy = edge.reduce((a, p) => a + p.y, 0) / 7;
      for (let k = 0; k < edge.length - 1; k++) { const a = edge[k], b = edge[k + 1], dx = cx - (a.x + b.x) / 2, dy = cy - (a.y + b.y) / 2, l = Math.hypot(dx, dy) || 1; teethAlong(ctx, [a, lerp2(a, b, 0.5), b], { x: dx / l, y: dy / l }, 0.02, R); }
    }
  });
}

// ---------------------------------------------------------------- rosto: olhos, bocas, cabelo no rosto, caveira
function faceOverlays(S, hx, HC, second = false) {
  const h = hx.h, ctx = S.ctx;
  if (HC.cos < -0.15) return;
  const R = rng(hx.seed + (second ? 101 : 99));
  const f = S.r.face;
  const ex = 0.4 + ((f.eyeSpacing ?? 0.5) - 0.5) * 0.12;
  const patch = (x, y, rx, ry) => { const e = HC.surf(x, y, 0.03); if (e.vis < 0.05) return null; const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, rx); g.addColorStop(0, S.skin); g.addColorStop(0.75, S.skin); g.addColorStop(1, rgba(S.skin, 0)); ctx.save(); ctx.translate(e.x, e.y); ctx.scale(1, ry / rx); ctx.translate(-e.x, -e.y); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(e.x, e.y, rx, 0, TAU); ctx.fill(); ctx.restore(); return e; };
  if (h.head === 'caveira') skullFace(S, hx, HC, ex, R);
  else if (h.head === 'sem_rosto') {
    for (const s of [-1, 1]) { const e = HC.surf(s * ex, 0.0, 0.0); if (e.vis < 0.1) continue; const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, HC.W * 0.16); g.addColorStop(0, rgba(S.L.shadow, 0.5)); g.addColorStop(0.6, rgba(S.L.shadow, 0.18)); g.addColorStop(1, rgba(S.L.shadow, 0)); ctx.fillStyle = g; ctx.fillRect(e.x - HC.W * 0.2, e.y - HC.W * 0.2, HC.W * 0.4, HC.W * 0.4); }
    { const n0 = HC.surf(0, 0.05, 0.02), n1 = HC.surf(0, -0.2, 0.05); if (n1.vis > 0.2) { ctx.strokeStyle = rgba(S.L.light, 0.35); ctx.lineWidth = HC.W * 0.05; ctx.beginPath(); ctx.moveTo(n0.x, n0.y); ctx.lineTo(n1.x, n1.y); ctx.stroke(); } }
    const m = HC.surf(0, -0.36, 0.0); if (m.vis > 0.2) { ctx.strokeStyle = rgba(S.L.shadow, 0.25); ctx.lineWidth = S.px * 1.2; ctx.beginPath(); ctx.moveTo(m.x - HC.W * 0.15 * HC.cos, m.y); ctx.quadraticCurveTo(m.x, m.y + 0.004, m.x + HC.W * 0.15 * HC.cos, m.y); ctx.stroke(); }
  } else {
    // olhos
    if (h.eyes === 'vazios') for (const s of [-1, 1]) {
      const e = HC.surf(s * ex, 0.0, 0.02); if (e.vis < 0.05) continue;
      const fx = Math.max(0.25, Math.abs(HC.fx(s * ex, 0)));
      const rx = HC.W * 0.12 * fx, ry = HC.H * 0.065;
      const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, rx * 1.3); g.addColorStop(0, '#000000'); g.addColorStop(0.7, '#0a0204'); g.addColorStop(1, rgba('#3a0a10', 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(e.x, e.y, rx * 1.3, ry * 1.35, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(e.x, e.y, rx, ry, 0, 0, TAU); ctx.fill();
      drips(ctx, S, e.x, e.y + ry * 0.6, 2, HC.H * (0.35 + R() * 0.25), R, '#0c0204');
    } else if (h.eyes === 'muitos') {
      for (const [x, y, r] of [[0.22, 0.32, 0.07], [-0.3, 0.3, 0.06], [0.0, 0.18, 0.05], [0.65, 0.08, 0.05], [-0.68, 0.06, 0.055], [0.45, -0.2, 0.045], [-0.42, -0.22, 0.05], [0.05, 0.45, 0.04]]) {
        const e = HC.surf(x, y, 0.02); if (e.vis < 0.15) continue;
        eyeball(S, e.x, e.y, HC.W * r * (0.6 + 0.4 * e.vis), (R() - 0.5) * 1.4, (R() - 0.5), R() < 0.5 ? '#a01818' : '#c8a020', Math.max(0, Math.sin((hx.ph + x) * TAU * 3)) > 0.95 ? 0.9 : 0);
      }
    } else if (h.eyes === 'ciclope' || h.eyes === 'costurados' || h.eyes === 'nenhum') {
      for (const s of [-1, 1]) {
        const e = patch(s * ex, 0.02, HC.W * 0.2, HC.H * 0.11);
        if (!e) continue;
        if (h.eyes === 'costurados') { const w = HC.W * 0.11 * Math.max(0.3, Math.abs(HC.cos)); stitchLine(ctx, S, [{ x: e.x - w, y: e.y }, { x: e.x, y: e.y + 0.002 }, { x: e.x + w, y: e.y }], 0.0035); }
        else { ctx.strokeStyle = rgba(S.L.skinShadow, 0.3); ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(e.x - HC.W * 0.08, e.y); ctx.quadraticCurveTo(e.x, e.y + 0.004, e.x + HC.W * 0.08, e.y); ctx.stroke(); }
      }
      if (h.eyes === 'ciclope') { const e = HC.surf(0, 0.12, 0.05); if (e.vis > 0.1) eyeball(S, e.x, e.y, HC.W * 0.17, Math.sin(hx.ph * TAU) * 0.5, 0.1, '#c02010'); }
    }
    // bocas
    if (h.mouth === 'rasgada') tornMouth(S, hx, HC, R);
    else if (h.mouth === 'mandibula') jawDrop(S, hx, HC, R);
    else if (h.mouth === 'costurada') { const m = HC.surf(0, -0.34, 0.02); if (m.vis > 0.1) { const w = HC.W * 0.2 * Math.max(0.3, Math.abs(HC.cos)); stitchLine(ctx, S, [{ x: m.x - w, y: m.y }, { x: m.x - w * 0.3, y: m.y + 0.003 }, { x: m.x + w * 0.3, y: m.y + 0.003 }, { x: m.x + w, y: m.y }], 0.005); } }
  }
  if (S.r.feat?.glow && (h.head === 'caveira')) { for (const s of [-1, 1]) { const e = HC.surf(s * ex, 0.0, 0.05); if (e.vis < 0.1) continue; const er = HC.W * (h.frame === 'metal' ? 0.17 : 0.12); const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, er); g.addColorStop(0, rgba('#ffffff', 0.9)); g.addColorStop(0.3, rgba(S.r.feat.glow, 0.85)); g.addColorStop(1, rgba(S.r.feat.glow, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(e.x, e.y, er, 0, TAU); ctx.fill(); } }
  if (h.stitches && !second) { const pts = [[0.55, 0.62], [0.35, 0.3], [0.2, 0.0], [0.28, -0.3], [0.45, -0.55]].map(([x, y]) => HC.surf(x, y, 0.01)).filter(p => p.vis > 0.05); stitchLine(ctx, S, pts, 0.004); }
  if (h.blood > 0.35 && !second) { const m = HC.surf(0.1, -0.36, 0.02); if (m.vis > 0.1) drips(ctx, S, m.x, m.y, 2, HC.H * 0.4 * h.blood, R); }
  if (h.hair === 'longo') hairOverFace(S, hx, HC, R);
}
function tornMouth(S, hx, HC, R) {
  const ctx = S.ctx;
  const o = clamp(hx.mouthOpen, 0.12, 1);
  const xs = []; for (let k = 0; k <= 12; k++) xs.push(-0.8 + 1.6 * k / 12);
  const up = [], lo = [];
  for (const x of xs) {
    const a = Math.abs(x) / 0.8;
    const yb = -0.33 + 0.2 * a * a;
    const pu = HC.surf(x, yb + o * 0.04 * (1 - a * a), 0.015), pl = HC.surf(x, yb - o * 0.34 * (1 - a * a) - 0.012, 0.015);
    if (pu.vis > 0.02 && pl.vis > 0.02) { up.push(pu); lo.push(pl); }
  }
  if (up.length < 3) return;
  ctx.beginPath(); ctx.moveTo(up[0].x, up[0].y); for (const p of up) ctx.lineTo(p.x, p.y); for (let k = lo.length - 1; k >= 0; k--) ctx.lineTo(lo[k].x, lo[k].y); ctx.closePath();
  const b = bbox([...up, ...lo]);
  const g = ctx.createLinearGradient(0, b.y0, 0, b.y1); g.addColorStop(0, '#2a0204'); g.addColorStop(0.5, '#080102'); g.addColorStop(1, '#3a0606');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = rgba('#7a1014', 0.9); ctx.lineWidth = Math.max(S.px * 1.4, HC.H * 0.02); ctx.stroke();
  const tl = HC.H * (0.07 + o * 0.05);
  teethAlong(ctx, up, { x: 0, y: 1 }, tl, R);
  teethAlong(ctx, lo, { x: 0, y: -1 }, tl * 0.85, R);
  // cantos rasgados até as bochechas + sangue
  for (const p of [up[0], up[up.length - 1]]) { drips(ctx, S, p.x, p.y, 1, HC.H * 0.25, R); }
}
function jawDrop(S, hx, HC, R) {
  const ctx = S.ctx;
  const o = clamp(0.35 + hx.mouthOpen * 0.9, 0.3, 1.2);
  if (HC.cos < 0.05) return;
  const jaw = [];
  for (let k = 0; k <= 10; k++) { const a = Math.PI * k / 10; jaw.push(HC.P(Math.cos(a) * 0.5, -0.2 - Math.sin(a) * (0.42 + o * 0.62), 0.78 + Math.sin(a) * 0.12)); }
  fillShaded(S, jaw, S.skin, { gloss: 0.2, after: (c, b) => { if (S.skinFx) S.skinFx(c, b); } });
  const hole = [];
  for (let k = 0; k <= 16; k++) { const a = k / 16 * TAU; hole.push(HC.P(Math.cos(a) * 0.26, -0.36 - (0.16 + o * 0.42) * (0.5 - 0.5 * Math.sin(a)) - 0.02, 0.98)); }
  ctx.beginPath(); roundedPoly(ctx, hole, true);
  const b = bbox(hole);
  const g = ctx.createLinearGradient(0, b.y0, 0, b.y1); g.addColorStop(0, '#000000'); g.addColorStop(0.8, '#140204'); g.addColorStop(1, '#4a0a0a');
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = rgba('#6a1010', 0.8); ctx.lineWidth = S.px * 1.4; ctx.stroke();
  const top = hole.slice(8, 17).sort((a, b) => a.x - b.x), bot = hole.slice(0, 9).sort((a, b) => a.x - b.x);
  teethAlong(ctx, top, { x: 0, y: 1 }, HC.H * 0.06, R);
  teethAlong(ctx, bot, { x: 0, y: -1 }, HC.H * 0.05, R);
  const tg = HC.P(0.03, -0.4 - (0.16 + o * 0.42) * 0.85, 1.02);
  ctx.fillStyle = '#8a3040'; ctx.beginPath(); ctx.ellipse(tg.x, tg.y, HC.W * 0.09, HC.H * 0.05, 0.2, 0, TAU); ctx.fill();
}
function skullFace(S, hx, HC, ex, R) {
  const ctx = S.ctx;
  for (const s of [-1, 1]) {
    const e = HC.surf(s * ex, 0.02, 0.02); if (e.vis < 0.05) continue;
    const fx = Math.max(0.3, Math.abs(HC.fx(s * ex, 0)));
    ctx.fillStyle = '#060404'; ctx.beginPath(); ctx.moveTo(e.x - HC.W * 0.15 * fx, e.y - HC.H * 0.05); ctx.quadraticCurveTo(e.x, e.y - HC.H * 0.11, e.x + HC.W * 0.15 * fx, e.y - HC.H * 0.04); ctx.quadraticCurveTo(e.x + HC.W * 0.12 * fx, e.y + HC.H * 0.09, e.x, e.y + HC.H * 0.08); ctx.quadraticCurveTo(e.x - HC.W * 0.13 * fx, e.y + HC.H * 0.07, e.x - HC.W * 0.15 * fx, e.y - HC.H * 0.05); ctx.fill();
  }
  const n = HC.surf(0, -0.16, 0.03);
  if (n.vis > 0.1) { ctx.fillStyle = '#080404'; ctx.beginPath(); ctx.moveTo(n.x, n.y - HC.H * 0.06); ctx.lineTo(n.x - HC.W * 0.06 * HC.cos, n.y + HC.H * 0.03); ctx.lineTo(n.x + HC.W * 0.06 * HC.cos, n.y + HC.H * 0.03); ctx.closePath(); ctx.fill(); }
  const o = hx.mouthOpen * 0.18;
  for (const [y0, dir] of [[-0.32, 1], [-0.42 - o, -1]]) {
    const pts = []; for (let k = 0; k <= 8; k++) { const p = HC.surf(-0.32 + 0.64 * k / 8, y0, 0.02); if (p.vis > 0.05) pts.push(p); }
    if (pts.length < 2) continue;
    ctx.fillStyle = '#0a0606'; ctx.fillRect(Math.min(pts[0].x, pts[pts.length - 1].x), Math.min(...pts.map(p => p.y)) - (dir > 0 ? 0 : HC.H * 0.07), Math.abs(pts[pts.length - 1].x - pts[0].x), HC.H * 0.07);
    ctx.fillStyle = '#e6dcc4'; ctx.strokeStyle = rgba('#3a2a1a', 0.7); ctx.lineWidth = S.px;
    for (let k = 0; k < pts.length - 1; k++) { const a = pts[k], b = pts[k + 1]; ctx.fillRect(a.x, a.y - (dir > 0 ? 0 : HC.H * 0.06), b.x - a.x - S.px, HC.H * 0.06); ctx.strokeRect(a.x, a.y - (dir > 0 ? 0 : HC.H * 0.06), b.x - a.x - S.px, HC.H * 0.06); }
  }
  ctx.strokeStyle = rgba('#3a2a1a', 0.6); ctx.lineWidth = S.px * 1.2;
  const c0 = HC.surf(0.3, 0.6, 0.01), c1 = HC.surf(0.15, 0.35, 0.01), c2 = HC.surf(0.25, 0.2, 0.01);
  if (c0.vis > 0.1) { ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y); ctx.stroke(); }
  void R;
}
function hairOverFace(S, hx, HC, R) {
  if (HC.cos < 0.1) return;
  const ctx = S.ctx;
  const col = S.r.hair?.color || '#0c0b0d';
  ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const x = -0.85 + 1.7 * i / 25;
    if (x > 0.22 && x < 0.5) continue; // uma fresta: um olho aparece
    const t0 = HC.surf(x * 0.8, 0.55, 0.06);
    if (t0.vis < 0.05) continue;
    const len = HC.H * (1.1 + R() * 0.9);
    ctx.strokeStyle = rgba(R() < 0.3 ? shade(col, 0.25) : col, 0.85); ctx.lineWidth = HC.W * (0.025 + R() * 0.025);
    ctx.beginPath(); ctx.moveTo(t0.x, t0.y);
    const sw = Math.sin(hx.ph * TAU + i) * 0.006 + (S.hairSwing || 0) * 0.02;
    ctx.bezierCurveTo(t0.x + x * HC.W * 0.08, t0.y + len * 0.35, t0.x + sw - x * HC.W * 0.05, t0.y + len * 0.7, t0.x + sw * 2 + (R() - 0.5) * HC.W * 0.1, t0.y + len);
    ctx.stroke();
  }
}
function cage(S, hx, HC, phase) {
  const J = S.J;
  const c = J.head, Rh = J.Rh;
  const r = HC.W * 0.72, y0 = -HC.H * 0.85, y1 = HC.H * 0.68;
  const cd = S.pr(c).d;
  const col = '#3a3634';
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + 0.2;
    const p0 = add3(c, app(Rh, [Math.sin(a) * r, y0, Math.cos(a) * r * 1.1])), p1 = add3(c, app(Rh, [Math.sin(a) * r, y1, Math.cos(a) * r * 1.1])), top = add3(c, app(Rh, [0, y1 + HC.H * 0.25, 0]));
    const d = (S.pr(p0).d + S.pr(p1).d) / 2;
    if ((d < cd) !== (phase === 'back')) continue;
    tube3(S, [p0, p1, top], [0.006, 0.006, 0.004], col, { gloss: 0.6, occl: 0.2, line: 0.8 });
  }
  if (phase === 'front') {
    for (const y of [y0, y0 * 0.2 + y1 * 0.1]) { const ring = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU; const p = S.pr(add3(c, app(Rh, [Math.sin(a) * r, y, Math.cos(a) * r * 1.1]))); ring.push(p); } const ctx = S.ctx; ctx.strokeStyle = col; ctx.lineWidth = 0.009; ctx.beginPath(); for (let i = 0; i < ring.length; i++) { const p = ring[i]; if (p.d >= cd - 0.02) { i && ring[i - 1].d >= cd - 0.02 ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } } ctx.stroke(); }
    const lk = S.pr(add3(c, app(Rh, [0, y0 - 0.02, r * 1.12])));
    if (lk.d > cd) { const ctx = S.ctx; ctx.fillStyle = '#5a4a2a'; ctx.fillRect(lk.x - 0.015, lk.y, 0.03, 0.026); ctx.strokeStyle = '#5a4a2a'; ctx.lineWidth = 0.005; ctx.beginPath(); ctx.arc(lk.x, lk.y, 0.01, Math.PI, 0); ctx.stroke(); }
  }
}
function twinHead(S, hx, HC, phase) {
  const J0 = S.J;
  const head2 = add3(J0.neckTop, app(J0.Rc, [-0.1, S.D.headH * 0.22, 0.01]));
  const Rh2 = mul(mul(J0.Rc, rotY(-0.5 + 0.3 * Math.sin(hx.ph * TAU * 2))), rotZ(0.55 + 0.1 * Math.sin(hx.ph * TAU * 3)));
  const d2 = S.pr(head2).d, d1 = S.pr(J0.head).d;
  if ((d2 < d1) !== (phase === 'back')) return;
  // pescoço extra
  tube3(S, [add3(J0.levels[1].c, app(J0.Rc, [-0.05, 0, 0])), add3(J0.levels[1].c, app(J0.Rc, [-0.085, 0.04, 0])), head2], [S.D.neckW * 0.45, S.D.neckW * 0.4, S.D.neckW * 0.3], S.skin, { skin: true, gloss: 0.1 });
  S.J = { ...J0, head: head2, Rh: Rh2 };
  try {
    const HC2 = hx.api.makeHead(S);
    hx.api.drawHead(S, HC2);
    faceOverlays(S, hx, HC2, true);
  } finally { S.J = J0; }
}
