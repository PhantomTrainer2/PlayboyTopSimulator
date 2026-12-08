// Roupas: peças do tronco (gola, barra, abertura frontal, parte "saia" que acompanha as pernas),
// mangas, calças, saias, calçados, luvas e ombreiras, com materiais (algodão, couro, jeans, metal,
// malha de aço, tricô, xadrez…) e detalhes (botões, zíper, bolsos, cinto, gravata, lapelas…).
import { app, add3 } from '../rig.js';
import { clamp, lerp, mix, shade, rgba, deepen, smoothPath, roundedPoly, tubePath, cylShade, rimLight, outline, norm, rng, innerShadow, toonCrescent } from './util.js';
import { levelEdges, torsoSurf, torsoSurfLerp, armSamples, legSamples, tubeFrom, paintTube, footHull, footProj, drawHand, lerp3, shadeTorso, pelvisCurve, sideToHip, sideFromHip, hull } from './body.js';
import { outfitById, CLOTH_PATTERNS } from '../catalog.js';

// ---------------------------------------------------------------- materiais
const MAT = {
  cotton: { gloss: 0, k: 1 }, linen: { gloss: 0, k: 0.95 }, fleece: { gloss: 0, k: 0.9 }, wool: { gloss: 0.05, k: 1 }, knit: { gloss: 0, k: 0.95 },
  flannel: { gloss: 0, k: 1 }, canvas: { gloss: 0.05, k: 1.05 }, nylon: { gloss: 0.35, k: 1.05 }, denim: { gloss: 0.08, k: 1.05 }, silk: { gloss: 0.6, k: 1.1 },
  velvet: { gloss: 0.3, k: 1.2 }, leather: { gloss: 0.65, k: 1.15 }, leather_shiny: { gloss: 1, k: 1.2 }, leather_hard: { gloss: 0.45, k: 1.15 }, suede: { gloss: 0.05, k: 1 },
  latex: { gloss: 1, k: 1.15 }, metal: { gloss: 1.3, k: 1.45 }, chain: { gloss: 0.7, k: 1.2 }, fur: { gloss: 0, k: 0.8 },
  lacquer: { gloss: 0.95, k: 1.3 }, holo: { gloss: 0.9, k: 1.1 }, mesh: { gloss: 0.15, k: 0.9 }, wood: { gloss: 0.2, k: 1.1 },
};
/** Brilho (neon) para linhas: shadowBlur proporcional à resolução. */
export function neonStroke(S, ctx, color, width, draw) {
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = Math.max(2, S.pxInv * 0.008);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  draw(); ctx.stroke();
  ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = width * 0.35;
  draw(); ctx.stroke();
  ctx.restore();
}
const mat = m => MAT[m] || MAT.cotton;
// V7 (46): denim/canvas/couro também no toon (com pespontos e vincos suaves, sem ruído)
const TOON_TEX = new Set(['flannel', 'chain', 'mesh', 'holo', 'knit', 'denim', 'canvas', 'leather', 'leather_hard', 'leather_shiny']);

/** Textura do material dentro do recorte atual. box = {x0,x1,y0,y1} */
function texture(S, m, color, color2, box, seed = 1) {
  const { ctx } = S;
  if (S.detail < 1 && m !== 'flannel' && m !== 'chain') return;
  if (S.toon && !TOON_TEX.has(m)) return; // V7 (46): no toon só padrões (xadrez, malha, tela, holográfico) — sem "ruído"
  const r = rng(seed * 97 + 13);
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  ctx.lineCap = 'round';
  if (m === 'denim' || m === 'canvas') {
    if (S.toon) { // V7 (46): pesponto (costura de topo) acompanhando a peça, em tom de linha
      const ins = Math.min(w, h) * 0.08;
      ctx.strokeStyle = rgba('#f4e6c4', 0.5); ctx.lineWidth = S.px * 0.9; ctx.setLineDash([S.px * 3, S.px * 2]);
      ctx.strokeRect(box.x0 + ins, box.y0 + ins, w - ins * 2, h - ins * 2); ctx.setLineDash([]);
    }
    ctx.strokeStyle = rgba(shade(color, 0.3), 0.12); ctx.lineWidth = S.px * 0.7;
    for (let i = 0; i < 40 * S.detail; i++) { const x = box.x0 + r() * w, y = box.y0 + r() * h; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.004, y + 0.004); ctx.stroke(); }
  } else if (m === 'knit') {
    ctx.strokeStyle = rgba(deepen(color, 0.4), 0.22); ctx.lineWidth = S.px * 0.9;
    const step = 0.006;
    for (let x = box.x0; x < box.x1; x += step) { ctx.beginPath(); ctx.moveTo(x, box.y0); ctx.lineTo(x, box.y1); ctx.stroke(); }
  } else if (m === 'flannel') {
    const c2 = color2 || shade(color, -0.5);
    const step = 0.022;
    ctx.fillStyle = rgba(c2, 0.32);
    for (let x = box.x0; x < box.x1; x += step) ctx.fillRect(x, box.y0, step * 0.35, h);
    for (let y = box.y0; y < box.y1; y += step) ctx.fillRect(box.x0, y, w, step * 0.35);
    ctx.fillStyle = rgba(shade(color, 0.4), 0.12);
    for (let x = box.x0 + step * 0.6; x < box.x1; x += step) ctx.fillRect(x, box.y0, S.px, h);
  } else if (m === 'chain') {
    ctx.strokeStyle = rgba(shade(color, -0.55), 0.45); ctx.lineWidth = S.px * 0.8;
    const s = Math.max(0.005, S.px * 3.2);
    let row = 0;
    for (let y = box.y0; y < box.y1; y += s * 0.7, row++) for (let x = box.x0 + (row % 2) * s * 0.5; x < box.x1; x += s) { ctx.beginPath(); ctx.arc(x, y, s * 0.42, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = rgba('#ffffff', 0.08);
    for (let i = 0; i < 30; i++) ctx.fillRect(box.x0 + r() * w, box.y0 + r() * h, S.px * 1.5, S.px * 1.5);
  } else if (m === 'leather' || m === 'leather_hard' || m === 'leather_shiny') {
    ctx.strokeStyle = rgba(shade(color, 0.35), 0.1); ctx.lineWidth = S.px;
    for (let i = 0; i < 14 * S.detail; i++) { const x = box.x0 + r() * w, y = box.y0 + r() * h; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 0.006, y + 0.003, x + 0.012, y - 0.002); ctx.stroke(); }
  } else if (m === 'fur') {
    ctx.strokeStyle = rgba(shade(color, 0.3), 0.35); ctx.lineWidth = S.px;
    for (let i = 0; i < 90 * S.detail; i++) { const x = box.x0 + r() * w, y = box.y0 + r() * h; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 0.006, y + 0.006); ctx.stroke(); }
  } else if (m === 'mesh') {
    // tela/arrastão: trama em losangos
    ctx.strokeStyle = rgba(shade(color, 0.5), 0.35); ctx.lineWidth = S.px * 0.8;
    const st = Math.max(0.007, S.px * 4);
    for (let x = box.x0 - h; x < box.x1; x += st) { ctx.beginPath(); ctx.moveTo(x, box.y0); ctx.lineTo(x + h, box.y1); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + h, box.y0); ctx.lineTo(x, box.y1); ctx.stroke(); }
  } else if (m === 'holo') {
    // holográfico: faixas iridescentes
    const g = ctx.createLinearGradient(box.x0, box.y0, box.x1, box.y1);
    g.addColorStop(0, 'rgba(80,240,255,0.32)'); g.addColorStop(0.3, 'rgba(255,80,220,0.28)'); g.addColorStop(0.55, 'rgba(255,240,120,0.25)'); g.addColorStop(0.8, 'rgba(120,255,170,0.28)'); g.addColorStop(1, 'rgba(80,140,255,0.3)');
    ctx.fillStyle = g; ctx.fillRect(box.x0, box.y0, w, h);
  } else if (m === 'velvet' || m === 'silk') {
    const g = ctx.createLinearGradient(box.x0, box.y0, box.x1, box.y1);
    g.addColorStop(0, rgba('#ffffff', 0)); g.addColorStop(0.4, rgba('#ffffff', m === 'silk' ? 0.1 : 0.05)); g.addColorStop(0.5, rgba('#ffffff', 0)); g.addColorStop(1, rgba('#000000', 0.1));
    ctx.fillStyle = g; ctx.fillRect(box.x0, box.y0, w, h);
  }
}

// ---------------------------------------------------------------- padrões de tecido (V7 C2, item 46)
// Desenhos procedurais dentro do recorte da peça (cor2 = cor do desenho). A grade (xadrez, listras, bolinhas,
// giz) é ancorada na origem do boneco e não na peça: manga, tronco e perna da mesma roupa continuam alinhados.
// Poucas operações por peça e um caminho só por tipo (sem shader novo). A sombra toon entra depois, por cima.
export const PATTERNS = CLOTH_PATTERNS;
/** V7 (C2b): estampa da peça: a escolhida no criador (it.pat, 'none' = liso) ou a da definição (g.pat). */
export const patOf = (it, g) => (it && it.pat !== undefined ? (it.pat === 'none' ? null : it.pat) : (g?.pat || null));
export function patternFill(S, pat, c2, box, seed = 1) {
  if (!pat || pat === 'none') return;
  const { ctx } = S;
  const x0 = box.x0, x1 = box.x1, y0 = box.y0, y1 = box.y1;
  const w = x1 - x0, h = y1 - y0;
  if (!(w > 0 && h > 0)) return;
  const ink = c2 || (pat === 'camo' ? '#7b8a4a' : '#f1efe9');
  const r = rng(seed * 131 + 7);
  ctx.save();
  ctx.lineCap = 'round';
  if (pat === 'check') {
    const cs = 0.026, i0 = Math.floor(x0 / cs), j0 = Math.floor(y0 / cs);
    ctx.globalAlpha = 0.5; ctx.fillStyle = ink; ctx.beginPath();
    for (let i = i0; i * cs < x1; i++) for (let j = j0; j * cs < y1; j++) if ((i + j) & 1) ctx.rect(i * cs, j * cs, cs, cs);
    ctx.fill();
    // fio escuro da trama (uma linha por eixo, suave)
    ctx.globalAlpha = 0.16; ctx.fillStyle = '#000'; ctx.beginPath();
    for (let i = i0; i * cs < x1; i++) ctx.rect(i * cs, y0, S.px * 0.8, h);
    ctx.fill();
  } else if (pat === 'stripe') {
    const cs = 0.02;
    ctx.globalAlpha = 0.6; ctx.fillStyle = ink; ctx.beginPath();
    for (let i = Math.floor(x0 / cs); i * cs < x1; i++) if (i & 1) ctx.rect(i * cs, y0, cs * 0.5, h);
    ctx.fill();
  } else if (pat === 'chalk') {
    // risca de giz: linhas finas e claras, espaçadas (terno)
    const sp = 0.03;
    ctx.globalAlpha = 0.38; ctx.fillStyle = ink; ctx.beginPath();
    for (let x = Math.floor(x0 / sp) * sp; x < x1; x += sp) ctx.rect(x, y0, S.px * 1.4, h);
    ctx.fill();
  } else if (pat === 'dots') {
    const cs = 0.024, rr = cs * 0.22;
    ctx.globalAlpha = 0.7; ctx.fillStyle = ink; ctx.beginPath();
    for (let j = Math.floor(y0 / cs); j * cs < y1 + cs; j++) {
      const off = (j & 1) ? 0.5 : 0;
      for (let i = Math.floor(x0 / cs) - 1; i * cs < x1 + cs; i++) { const px = (i + off) * cs; ctx.moveTo(px + rr, j * cs); ctx.arc(px, j * cs, rr, 0, Math.PI * 2); }
    }
    ctx.fill();
  } else if (pat === 'floral') {
    const n = Math.max(4, Math.min(24, Math.round(w * h / 0.0022))), pr = 0.0075;
    ctx.globalAlpha = 0.9; ctx.fillStyle = ink; ctx.beginPath();
    const cen = [];
    for (let k = 0; k < n; k++) {
      const cx = x0 + r() * w, cy = y0 + r() * h, rot = r() * Math.PI;
      cen.push(cx, cy);
      for (let p = 0; p < 5; p++) { const a = rot + p / 5 * Math.PI * 2, px = cx + Math.cos(a) * pr * 1.3, py = cy + Math.sin(a) * pr * 1.3; ctx.moveTo(px + pr, py); ctx.arc(px, py, pr, 0, Math.PI * 2); }
    }
    ctx.fill();
    ctx.globalAlpha = 0.95; ctx.fillStyle = '#e0a32e'; ctx.beginPath();
    for (let k = 0; k < cen.length; k += 2) { ctx.moveTo(cen[k] + pr * 0.45, cen[k + 1]); ctx.arc(cen[k], cen[k + 1], pr * 0.45, 0, Math.PI * 2); }
    ctx.fill();
  } else if (pat === 'tweed') {
    // tweed: pintinhas claras e escuras espalhadas (lã cardada)
    const n = Math.min(240, Math.round(w * h / 0.00016)), s = S.px * 1.7;
    ctx.globalAlpha = 0.55; ctx.fillStyle = ink; ctx.beginPath();
    for (let k = 0; k < n; k += 2) ctx.rect(x0 + r() * w, y0 + r() * h, s, s);
    ctx.fill();
    ctx.globalAlpha = 0.4; ctx.fillStyle = '#23201c'; ctx.beginPath();
    for (let k = 1; k < n; k += 2) ctx.rect(x0 + r() * w, y0 + r() * h, s, s);
    ctx.fill();
  } else if (pat === 'camo') {
    // camuflagem: manchas irregulares em 4 tons (cor2 é o primeiro)
    const cols = [ink, '#3c4a2c', '#7a6a40', '#2a2a22'], n = Math.max(6, Math.min(24, Math.round(w * h / 0.0035)));
    for (let c = 0; c < cols.length; c++) {
      ctx.globalAlpha = 0.78; ctx.fillStyle = cols[c]; ctx.beginPath();
      for (let k = c; k < n; k += cols.length) { const cx = x0 + r() * w, cy = y0 + r() * h, rx = 0.012 + r() * 0.016, ry = 0.008 + r() * 0.01; ctx.moveTo(cx + rx, cy); ctx.ellipse(cx, cy, rx, ry, r() * Math.PI, 0, Math.PI * 2); }
      ctx.fill();
    }
  } else if (pat === 'tiedye') {
    // tie-dye: anéis radiais em degradê (cor2 e tons vivos)
    const cx = (x0 + x1) / 2 + (r() - 0.5) * w * 0.3, cy = (y0 + y1) / 2 + (r() - 0.5) * h * 0.2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.75);
    g.addColorStop(0, rgba(ink, 0.9)); g.addColorStop(0.25, rgba('#ffe066', 0.75)); g.addColorStop(0.5, rgba(ink, 0.25));
    g.addColorStop(0.7, rgba('#39c6ff', 0.65)); g.addColorStop(1, rgba('#ffffff', 0));
    ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(x0, y0, w, h);
  }
  ctx.restore();
}

/** Pinta um caminho de roupa: cor base, sombreamento cilíndrico, textura, extras e contorno. */
function paintCloth(S, build, color, m, box, { color2 = null, seed = 1, after = null, k = 1, line = 1, inner = 1, pat = null } = {}) {
  const { ctx } = S;
  const M = mat(m);
  build(ctx);
  ctx.fillStyle = color; ctx.fill();
  ctx.save(); ctx.clip();
  const cx = (box.x0 + box.x1) / 2;
  if (pat) patternFill(S, pat, color2, box, seed); // V7 (C2): desenho do tecido antes da sombra
  if (S.toon) toonCloth(S, build, box, M, k); // V7 (46): sombra em lua crescente que segue o contorno da peça
  else cylShade(ctx, S, { x: cx, y: box.y0 }, { x: cx, y: box.y1 }, (box.x1 - box.x0) / 2, { gloss: M.gloss, k: M.k * k });
  const bw = Math.min(box.x1 - box.x0, box.y1 - box.y0);
  if (inner > 0) innerShadow(ctx, S, build, box, { blur: bw * 0.22, alpha: 0.5 * inner * S.L.contrast * Math.min(1.2, M.k * k), dx: -bw * 0.07, dy: bw * 0.03 });
  if (m === 'metal') metalSheen(S, box, color);
  texture(S, m, color, color2, box, seed);
  if (after) after(ctx);
  build(ctx);
  rimLight(ctx, S, box.x0, box.x1, S.rimW, m === 'metal' ? 1.3 : 1);
  ctx.restore();
  if (line) { build(ctx); outline(ctx, S, color, line); }
}
function toonCloth(S, build, box, M, k) {
  const { ctx } = S;
  toonCrescent(ctx, S, build, box, { fx: 0.2, fy: 0.05, alpha: Math.min(0.85, 0.62 * M.k * k), minD: 0.012 });
  // brilho: faixa macia no lado da luz; materiais brilhantes ganham um risco especular estreito
  const w = box.x1 - box.x0;
  const g = ctx.createLinearGradient(box.x0, 0, box.x1, 0);
  const a = M.gloss >= 0.6 ? 0.1 + 0.12 * Math.min(1, M.gloss) : 0.06;
  g.addColorStop(0, rgba('#ffffff', 0)); g.addColorStop(0.12, rgba('#ffffff', a)); g.addColorStop(M.gloss >= 0.6 ? 0.2 : 0.3, rgba('#ffffff', M.gloss >= 0.6 ? a : 0)); g.addColorStop(M.gloss >= 0.6 ? 0.21 : 0.31, rgba('#ffffff', 0)); g.addColorStop(1, rgba('#ffffff', 0));
  ctx.fillStyle = g; ctx.fillRect(box.x0 - 0.01, box.y0 - 0.01, w + 0.02, box.y1 - box.y0 + 0.02);
}
function metalSheen(S, box, color) {
  const { ctx } = S;
  const g = ctx.createLinearGradient(box.x0, 0, box.x1, 0);
  g.addColorStop(0, rgba('#000', 0.25)); g.addColorStop(0.22, rgba('#fff', 0.45)); g.addColorStop(0.3, rgba('#fff', 0.05)); g.addColorStop(0.55, rgba('#000', 0.2)); g.addColorStop(0.7, rgba(shade(color, 0.3), 0.15)); g.addColorStop(1, rgba('#000', 0.35));
  ctx.fillStyle = g; ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
}
const boxOf = pts => pts.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), x1: Math.max(a.x1, p.x), y0: Math.min(a.y0, p.y), y1: Math.max(a.y1, p.y) }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });

// ---------------------------------------------------------------- peças do tronco
const HEM = { bra: 4, crop: 5, waist: 6, hip: 8, thigh: 0.25, knee: 0.5, calf: 0.72, ankle: 0.95 };
const NECK = {
  crew: { r: 1.05, dip: 0.012, k: 2, back: 0.004 }, rib: { r: 1.1, dip: 0.012, k: 2, back: 0.004 }, v: { r: 1.1, dip: 0.06, v: true }, v_lace: { r: 1.15, dip: 0.07, v: true },
  deepv: { r: 1.2, dip: 0.11, v: true }, scoop: { r: 1.55, dip: 0.05, k: 1 }, square: { r: 1.6, dip: 0.05, k: 0.3 }, sweetheart: { r: 1.9, dip: 0.07, k: 0.5, heart: true },
  tank: { r: 1.6, dip: 0.07, k: 1, straps: 0.62 }, strap: { r: 2.1, dip: 0.08, k: 0.6, straps: 0.42 }, collar: { r: 1.05, dip: 0.02, k: 2, back: 0.004 },
  collar_open: { r: 1.1, dip: 0.05, v: true }, collar_big: { r: 1.15, dip: 0.04, v: true }, polo: { r: 1.05, dip: 0.03, v: true }, turtle: { r: 1.0, dip: 0.0, k: 2, turtle: true },
  high: { r: 1.0, dip: 0.0, k: 2, turtle: 0.4 }, hood: { r: 1.15, dip: 0.03, v: true }, hood_fur: { r: 1.2, dip: 0.04, v: true }, lapels: { r: 1.1, dip: 0.1, v: true }, lapels_big: { r: 1.15, dip: 0.11, v: true },
  wrap: { r: 1.1, dip: 0.09, v: true, wrap: true }, plate: { r: 1.25, dip: 0.02, k: 2 }, tactical: { r: 1.45, dip: 0.04, k: 1, straps: 0.75 }, none: { r: 2.2, dip: 0.2, k: 1, straps: 0.3 },
};

/** Arco da gola visível (pontos 2D da esquerda para a direita). */
function necklineArc(S, nk, inf) {
  const L0 = S.J.levels[0];
  const D = S.D;
  const rx = D.neckW / 2 * nk.r + inf, rz = D.neckW / 2 * nk.r * 0.95 + inf;
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const deg = -180 + i * 10;
    const a = deg * Math.PI / 180;
    const c = Math.cos(a);
    let dip = 0;
    if (c > 0) dip = nk.v ? nk.dip * Math.max(0, 1 - Math.abs(deg) / 55) : nk.dip * Math.pow(c, nk.k || 1);
    else dip = (nk.back || 0) * -c;
    if (nk.heart && Math.abs(deg) < 20) dip -= nk.dip * 0.4 * (1 - Math.abs(deg) / 20);
    const p3 = add3(L0.c, app(L0.R, [Math.sin(a) * rx, -0.012 - dip, c * rz + (c > 0 ? dip * 0.4 : 0)]));
    const p = S.pr(p3);
    const n = app(L0.R, [Math.sin(a), 0, c]);
    p.vis = n[0] * S.pr.sin + n[2] * S.pr.cos;
    pts.push(p);
  }
  // trecho visível contínuo
  const N = pts.length - 1;
  let start = -1;
  for (let i = 0; i < N; i++) if (pts[i].vis > 0 && pts[(i - 1 + N) % N].vis <= 0) { start = i; break; }
  const run = [];
  if (start < 0) for (const p of pts.slice(0, N)) { if (p.vis > 0) run.push(p); }
  else for (let k = 0; k < N; k++) { const p = pts[(start + k) % N]; if (p.vis <= 0) break; run.push(p); }
  if (run.length > 1 && run[0].x > run[run.length - 1].x) run.reverse();
  return run;
}

/** Seções do "saia" (abaixo do quadril) que envolvem as duas pernas. s: 0 quadril → 1 tornozelo */
function skirtRows(S, sEnd, inf, flare, steps = 5) {
  const J = S.J, D = S.D;
  const sl = legSamples(S, J.legL), sr = legSamples(S, J.legR);
  const at = (smp, s) => { for (let i = 0; i < smp.length - 1; i++) { const a = smp[i], b = smp[i + 1]; if (s <= b.f || i === smp.length - 2) { const t = clamp((s - a.f) / (b.f - a.f), 0, 1); return { p: lerp3(a.p, b.p, t), w: lerp(a.w, b.w, t) }; } } return { p: smp[smp.length - 1].p, w: smp[smp.length - 1].w }; };
  const rows = [];
  const hipL = levelEdges(S, 8, inf);
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * sEnd;
    const a = at(sl, s), b = at(sr, s);
    const c = [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2, (a.p[2] + b.p[2]) / 2];
    const w = Math.max(a.w, b.w);
    const fl = flare * s * 0.09;
    let hw = Math.abs(a.p[0] - b.p[0]) / 2 + w + inf + fl;
    let zd = Math.abs(a.p[2] - b.p[2]) / 2 + w + inf + fl * 0.8;
    if (i === 0) { hw = Math.max(hw, hipL.hw + inf); zd = Math.max(zd, S.J.levels[8].zb + inf); }
    const e = sectionEdges2(S, c, hw, zd, zd * 1.05);
    rows.push({ ...e, c, s });
  }
  return rows;
}
function sectionEdges2(S, c, hw, zf, zb) {
  const th = S.theta - (S.J.yawAt?.[8] || 0);
  const co = Math.cos(th), si = Math.sin(th);
  const cx = c[0] * S.pr.cos - c[2] * S.pr.sin;
  const back = Math.sqrt((hw * co) ** 2 + (zb * si) ** 2), front = Math.sqrt((hw * co) ** 2 + (zf * si) ** 2);
  const fp = S.pr([c[0] + 0, c[1], c[2]]);
  const fcx = cx - zf * si; // centro frontal projetado
  return si >= 0 ? { l: cx - front, r: cx + back, y: -c[1], cx: fcx, fy: fp.y, vis: co } : { l: cx - back, r: cx + front, y: -c[1], cx: cx - zf * si, fy: fp.y, vis: co };
}

/** Desenha uma peça do tronco (camada top/outer/armor). */
export function drawTorsoGarment(S, slot) {
  const it = S.r.clothes[slot];
  if (!it || it.id === 'none') return null;
  const def = outfitById(slot, it.id);
  if (!def?.g) return null;
  const g = def.g;
  const { ctx, D } = S;
  const color = it.color || def.color, color2 = it.color2 || def.color2 || null;
  const layerInf = slot === 'top' ? 0.003 : slot === 'outer' ? 0.008 : 0.011;
  const inf = layerInf + (g.loose || 0) * 0.008;
  const nk = NECK[g.neck] || NECK.crew;
  const hem = HEM[g.len] ?? 8;
  const torsoEnd = hem >= 1 ? Math.min(9, hem) : 8;
  const skirtS = hem < 1 ? hem : 0;
  const loose = g.loose || 0;
  // largura nas laterais: roupa larga cai reta do peito
  const chestHw = S.J.levels[3].hw;
  const hwMul = {};
  for (const L of S.J.levels) if (['ribs', 'waist', 'belly'].includes(L.t)) hwMul[L.t] = lerp(1, Math.max(1, chestHw * 0.95 / L.hw), loose * 0.55);
  if (nk.straps) { hwMul.trap = nk.straps; hwMul.shoulder = lerp(nk.straps, 1, 0.55); }
  const startLev = 1;
  const Lp = [], Rp = [], Cp = [], V = [];
  for (let i = startLev; i <= torsoEnd; i++) {
    const t = S.J.levels[i].t;
    const e = levelEdges(S, i, inf + (t === 'chest' || t === 'bust' ? 0 : 0), hwMul[t] || 1);
    Lp.push({ x: e.l, y: e.y }); Rp.push({ x: e.r, y: e.y }); Cp.push({ x: e.cx, y: e.fy }); V.push(e.vis);
  }
  let rows = null;
  if (skirtS > 0) {
    rows = skirtRows(S, skirtS, inf + loose * 0.01, g.flare || 0);
    for (const rw of rows.slice(1)) { Lp.push({ x: rw.l, y: rw.y }); Rp.push({ x: rw.r, y: rw.y }); Cp.push({ x: rw.cx, y: rw.y }); V.push(rw.vis); }
  }
  const neck = necklineArc(S, nk, inf);
  const open = g.open || 0;
  const frontVis = V[2] ?? 0;
  const bottomCurve = (c, lb, rb) => { const sag = rows ? Math.abs(rb.x - lb.x) * 0.05 : Math.abs(rb.x - lb.x) * 0.06; c.quadraticCurveTo((lb.x + rb.x) / 2, Math.max(lb.y, rb.y) + sag, rb.x, rb.y); };
  const box = boxOf([...Lp, ...Rp, ...neck]);
  const panels = [];
  if (open > 0.02 && frontVis > 0.12) {
    // abertura frontal: dois painéis
    const gap = (i, n) => (0.006 + open * 0.03 * (0.6 + 0.4 * (1 - i / n))) * Math.max(0, V[i]);
    const n = Lp.length - 1;
    const Ci = Cp.map((c, i) => c.x);
    const startOpen = 1;
    const left = [], right = [];
    for (let i = startOpen; i <= n; i++) { left.push({ x: Math.max(Lp[i].x, Ci[i] - gap(i, n)), y: lerp(Lp[i].y, Cp[i].y, 0.3) }); right.push({ x: Math.min(Rp[i].x, Ci[i] + gap(i, n)), y: lerp(Rp[i].y, Cp[i].y, 0.3) }); }
    const nl = neck[0], nr = neck[neck.length - 1];
    panels.push(c => { c.beginPath(); c.moveTo(nl ? nl.x : Lp[0].x, nl ? nl.y : Lp[0].y); c.lineTo(Lp[0].x, Lp[0].y); smoothPath(c, Lp, false, 0.5, false); const lb = Lp[n], rb = left[left.length - 1]; bottomCurve(c, lb, rb); smoothPath(c, left.slice().reverse(), false, 0.5, false); c.closePath(); });
    panels.push(c => { c.beginPath(); c.moveTo(nr ? nr.x : Rp[0].x, nr ? nr.y : Rp[0].y); c.lineTo(Rp[0].x, Rp[0].y); smoothPath(c, Rp, false, 0.5, false); const rb = Rp[n], lb = right[right.length - 1]; bottomCurve(c, rb, lb); smoothPath(c, right.slice().reverse(), false, 0.5, false); c.closePath(); });
    S._open = { left, right, neck };
  } else {
    S._open = null;
    panels.push(c => {
      c.beginPath();
      c.moveTo(Lp[0].x, Lp[0].y);
      smoothPath(c, Lp, false, 0.5, false);
      bottomCurve(c, Lp[Lp.length - 1], Rp[Rp.length - 1]);
      smoothPath(c, Rp.slice().reverse(), false, 0.5, false);
      if (neck.length > 1) { const nr = neck[neck.length - 1]; c.lineTo(nr.x, nr.y); smoothPath(c, neck.slice().reverse(), false, 0.5, false); }
      c.closePath();
    });
  }
  const seed = (S.r.seed + slot.length * 7) | 0;
  for (const build of panels) {
    paintCloth(S, build, color, g.mat, box, { color2, seed, pat: patOf(it, g), after: c => {
      folds(S, c, g, Lp, Rp, Cp, V, rows);
      if (D.breasts > 0.1 || D.mu > 0.55) shadeTorso(S, { L: Lp, R: Rp }, false, 0.5, mat(g.mat).gloss);
    } });
  }
  // gola alta
  if (nk.turtle) {
    const a = S.pr(S.J.neckBase), b = S.pr(add3(S.J.neckTop, app(S.J.Rh, [0, D.headH * (nk.turtle === true ? 0.0 : -0.1), -D.headD * 0.05])));
    const w = D.neckW / 2 + 0.006;
    paintTube(S, [{ x: a.x, y: a.y, l: w * 1.15, r: w * 1.15 }, { x: b.x, y: b.y, l: w, r: w }], color, { gloss: mat(g.mat).gloss, capStart: false, after: c => texture(S, g.mat, color, color2, { x0: a.x - w * 2, x1: a.x + w * 2, y0: b.y - 0.01, y1: a.y + 0.01 }, seed) });
  }
  details(S, g, color, color2, { Lp, Rp, Cp, V, rows, neck, open, frontVis, box });
  return { Lp, Rp, box };
}

/** Dobras de tecido (cintura, axilas, saia). */
function folds(S, c, g, Lp, Rp, Cp, V, rows) {
  if (S.detail < 1 || g.mat === 'metal' || g.mat === 'latex') return;
  const loose = g.loose || 0;
  c.strokeStyle = rgba(S.L.shadow, 0.16 + loose * 0.1); c.lineWidth = S.px * (1.2 + loose);
  c.lineCap = 'round';
  const n = Lp.length;
  const wi = Math.min(n - 1, 5);
  // dobras diagonais das axilas para o centro
  for (const [P, s] of [[Lp, 1], [Rp, -1]]) {
    const a = P[1] || P[0], b = { x: lerp(P[Math.min(3, n - 1)].x, Cp[Math.min(3, n - 1)].x, 0.45), y: P[Math.min(3, n - 1)].y };
    c.beginPath(); c.moveTo(a.x + s * 0.004, a.y + 0.01); c.quadraticCurveTo((a.x + b.x) / 2 + s * 0.01, (a.y + b.y) / 2, b.x, b.y); c.stroke();
  }
  // franzido da cintura (roupa solta)
  if (loose > 0.2) {
    const L = Lp[wi], R = Rp[wi];
    for (const t of [0.25, 0.5, 0.75]) { const x = lerp(L.x, R.x, t); c.beginPath(); c.moveTo(x - 0.006, L.y - 0.02); c.quadraticCurveTo(x, L.y, x + 0.004, L.y + 0.02); c.stroke(); }
  }
  // pregas da saia
  if (rows) {
    c.strokeStyle = rgba(S.L.shadow, 0.2); c.lineWidth = S.px * 1.4;
    const top = rows[0], bot = rows[rows.length - 1];
    for (const t of [0.2, 0.42, 0.62, 0.82]) { c.beginPath(); c.moveTo(lerp(top.l, top.r, t), top.y + 0.01); c.quadraticCurveTo(lerp(top.l, top.r, t) + 0.004, (top.y + bot.y) / 2, lerp(bot.l, bot.r, t), bot.y); c.stroke(); }
  }
}

function details(S, g, color, color2, o) {
  const { ctx, D } = S;
  const det = g.det || [];
  const fv = o.frontVis;
  const dark = deepen(color, 0.55), light = shade(color, 0.25);
  ctx.lineCap = 'round';
  const C = o.Cp;
  const ci = i => C[Math.min(C.length - 1, i)];
  // lapelas / gola aberta (painéis virados)
  if ((g.neck === 'lapels' || g.neck === 'lapels_big' || g.neck === 'collar_big' || g.neck === 'collar_open' || g.neck === 'hood_fur') && fv > 0.15 && o.neck.length > 1) {
    const big = g.neck === 'lapels_big' || g.neck === 'collar_big' || g.neck === 'hood_fur' ? 1.4 : 1;
    const nl = o.neck[0], nr = o.neck[o.neck.length - 1];
    const tip = ci(g.neck.startsWith('lapels') ? 3 : 2);
    for (const [n, s] of [[nl, -1], [nr, 1]]) {
      const outer = { x: n.x + s * 0.03 * big * fv, y: lerp(n.y, tip.y, 0.45) };
      const pts = [n, outer, { x: tip.x + s * 0.004, y: tip.y }, { x: lerp(n.x, tip.x, 0.6), y: lerp(n.y, tip.y, 0.55) }];
      ctx.beginPath(); roundedPoly(ctx, pts, true);
      ctx.fillStyle = g.neck === 'hood_fur' ? mix(color2 || '#c8b08a', '#e8dcc8', 0.4) : shade(color, -0.08); ctx.fill();
      ctx.strokeStyle = rgba(dark, 0.8); ctx.lineWidth = S.px; ctx.stroke();
      ctx.strokeStyle = rgba(light, 0.4); ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(outer.x, outer.y); ctx.stroke();
      // V7 (C2b): acabamento de cetim na borda externa da lapela e entalhe (V) onde ela começa
      ctx.strokeStyle = rgba(light, 0.6); ctx.lineWidth = S.px * 1.1; ctx.beginPath(); ctx.moveTo(outer.x, outer.y); ctx.lineTo(tip.x + s * 0.004, tip.y); ctx.stroke();
      ctx.strokeStyle = rgba(dark, 0.7); ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(outer.x - s * 0.004, outer.y - 0.004); ctx.lineTo(n.x + s * 0.002, n.y + 0.002); ctx.stroke();
    }
  }
  // gola de camisa (fechada)
  if ((g.neck === 'collar' || g.neck === 'polo') && o.neck.length > 1) {
    const nl = o.neck[0], nr = o.neck[o.neck.length - 1], mid = o.neck[Math.floor(o.neck.length / 2)];
    for (const [n, s] of [[nl, -1], [nr, 1]]) {
      const pts = fv > 0.2 ? [{ x: n.x, y: n.y - 0.012 }, { x: mid.x + s * 0.004, y: mid.y + 0.018 }, { x: n.x + s * 0.012, y: n.y + 0.012 }] : [{ x: n.x, y: n.y - 0.012 }, { x: mid.x, y: mid.y - 0.014 }, { x: n.x, y: n.y + 0.004 }];
      ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.fillStyle = shade(color, 0.06); ctx.fill(); ctx.strokeStyle = rgba(dark, 0.8); ctx.lineWidth = S.px; ctx.stroke();
    }
  }
  if (fv > 0.15) {
    const n = C.length;
    const drawButtons = (from, to, count) => {
      ctx.fillStyle = mix(color, '#ece6dc', 0.6);
      for (let k = 0; k < count; k++) { const i = Math.round(lerp(from, to, k / Math.max(1, count - 1))); const p = ci(i); if (!p) continue; ctx.beginPath(); ctx.arc(p.x, p.y + 0.004, Math.max(S.px * 0.8, 0.0035), 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = rgba(dark, 0.6); ctx.lineWidth = S.px * 0.6; ctx.stroke(); }
    };
    if (det.includes('buttons') && !o.open) { ctx.strokeStyle = rgba(dark, 0.35); ctx.lineWidth = S.px; ctx.beginPath(); smoothPath(ctx, C.slice(1, Math.min(n, 9)), false, 0.5, true); ctx.stroke(); drawButtons(1, Math.min(n - 1, 7), 5); }
    if (det.includes('buttons1')) drawButtons(Math.min(n - 1, 5), Math.min(n - 1, 5), 1);
    if (det.includes('buttons2')) drawButtons(3, Math.min(n - 1, 8), 4);
    if (det.includes('zip') && !o.open) { ctx.strokeStyle = rgba(mix(color, '#c0c4cc', 0.5), 0.9); ctx.lineWidth = S.px * 1.5; ctx.beginPath(); smoothPath(ctx, C.slice(0, n), false, 0.5, true); ctx.stroke(); }
    if (det.includes('zip_open') && o.open && S._open) { ctx.strokeStyle = rgba(mix(color, '#c0c4cc', 0.5), 0.8); ctx.lineWidth = S.px * 1.3; for (const side of [S._open.left, S._open.right]) { ctx.beginPath(); smoothPath(ctx, side, false, 0.5, true); ctx.stroke(); } }
    if (det.includes('pocket') || det.includes('pockets2')) {
      for (const u of det.includes('pockets2') ? [-0.5, 0.5] : [0.5]) {
        const p = torsoSurf(S, 3, u, 1, 0.01);
        if (p.vis < 0.15) continue;
        patchPocket(S, p, 0.022 * p.vis, 0.026, color); // V7 (C2b): bolso aplicado com aba e pesponto
      }
    }
    if (det.includes('pockets')) {
      for (const u of [-0.6, 0.6]) {
        const p = torsoSurf(S, Math.min(8, S.J.levels.length - 2), u, 1, 0.012);
        if (p.vis < 0.15) continue;
        ctx.strokeStyle = rgba(dark, 0.55); ctx.lineWidth = S.px * 1.1;
        ctx.beginPath(); ctx.moveTo(p.x - 0.02 * p.vis, p.y - 0.012); ctx.lineTo(p.x + 0.02 * p.vis, p.y - 0.006); ctx.stroke();
      }
    }
    if (det.includes('pouch')) { const a = torsoSurf(S, 7, -0.55, 1, 0.012), b = torsoSurf(S, 7, 0.55, 1, 0.012), c2 = torsoSurf(S, 8, 0, 1, 0.012); if (c2.vis > 0.2) { ctx.strokeStyle = rgba(dark, 0.55); ctx.lineWidth = S.px * 1.1; ctx.beginPath(); ctx.moveTo(a.x, c2.y); ctx.lineTo(a.x + 0.01, a.y - 0.01); ctx.lineTo(b.x - 0.01, b.y - 0.01); ctx.lineTo(b.x, c2.y); ctx.stroke(); } }
    if (det.includes('strings') && o.neck.length > 1) { const m = o.neck[Math.floor(o.neck.length / 2)]; ctx.strokeStyle = rgba(light, 0.9); ctx.lineWidth = S.px * 1.1; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(m.x + s * 0.012, m.y); ctx.lineTo(m.x + s * 0.014, m.y + 0.05); ctx.stroke(); } }
    if (det.includes('badge')) { const p = torsoSurf(S, 3, 0.5, 1, 0.012); if (p.vis > 0.2) star(ctx, p.x, p.y - 0.012, 0.011, '#d9b04a'); }
    // V7 (C2b): lenço de bolso (dobra branca no bolso do paletó)
    if (det.includes('pocket_square')) { const p = torsoSurf(S, 3, -0.5, 1, 0.012); if (p.vis > 0.25) { const w = 0.011 * p.vis; ctx.beginPath(); ctx.moveTo(p.x - w, p.y - 0.006); ctx.lineTo(p.x - w * 0.3, p.y - 0.014); ctx.lineTo(p.x + w * 0.5, p.y - 0.008); ctx.lineTo(p.x + w, p.y - 0.012); ctx.lineTo(p.x, p.y + 0.008); ctx.closePath(); ctx.fillStyle = '#f1efe9'; ctx.fill(); ctx.strokeStyle = rgba('#000', 0.25); ctx.lineWidth = S.px; ctx.stroke(); } }
    if (det.includes('label_police')) { const p = torsoSurf(S, 3, 0, 1, 0.014); if (p.vis > 0.3) { ctx.fillStyle = rgba('#f1efe9', 0.85); ctx.fillRect(p.x - 0.03 * p.vis, p.y - 0.006, 0.06 * p.vis, 0.012); } }
    if (det.includes('tie')) {
      const top = o.neck[Math.floor(o.neck.length / 2)] || ci(0), bot = ci(Math.min(n - 1, 7));
      const tc = color2 || '#8e1d22';
      ctx.beginPath(); ctx.moveTo(top.x - 0.006, top.y); ctx.lineTo(top.x + 0.006, top.y); ctx.lineTo(bot.x + 0.011, bot.y - 0.01); ctx.lineTo(bot.x, bot.y + 0.004); ctx.lineTo(bot.x - 0.011, bot.y - 0.01); ctx.closePath();
      ctx.fillStyle = tc; ctx.fill(); ctx.strokeStyle = rgba(deepen(tc, 0.6), 0.8); ctx.lineWidth = S.px; ctx.stroke();
    }
    if (det.includes('laces')) { const a = ci(2), b = ci(Math.min(n - 1, 6)); ctx.strokeStyle = rgba(color2 || '#e2d6bc', 0.85); ctx.lineWidth = S.px; for (let k = 0; k < 5; k++) { const t = k / 5, t2 = (k + 1) / 5; const x0 = lerp(a.x, b.x, t), y0 = lerp(a.y, b.y, t), y1 = lerp(a.y, b.y, t2); ctx.beginPath(); ctx.moveTo(x0 - 0.008, y0); ctx.lineTo(x0 + 0.008, y1); ctx.moveTo(x0 + 0.008, y0); ctx.lineTo(x0 - 0.008, y1); ctx.stroke(); } }
    if (det.includes('obi') || det.includes('waistband') || det.includes('belt') || det.includes('belt_coat') || det.includes('cord')) {
      const i = Math.min(o.Lp.length - 1, det.includes('obi') ? 5 : 5);
      const L = o.Lp[i], R = o.Rp[i];
      const bc = det.includes('obi') ? (color2 || '#e7d36a') : det.includes('cord') ? (color2 || '#c8b08a') : det.includes('belt_coat') ? color : det.includes('waistband') ? shade(color, -0.15) : '#3a2418';
      const h = det.includes('obi') ? 0.045 : det.includes('cord') ? 0.008 : 0.018;
      ctx.beginPath(); ctx.moveTo(L.x, L.y - h / 2); ctx.quadraticCurveTo((L.x + R.x) / 2, L.y - h / 2 + 0.008, R.x, R.y - h / 2); ctx.lineTo(R.x, R.y + h / 2); ctx.quadraticCurveTo((L.x + R.x) / 2, L.y + h / 2 + 0.008, L.x, L.y + h / 2); ctx.closePath();
      ctx.fillStyle = bc; ctx.fill(); ctx.strokeStyle = rgba(deepen(bc, 0.6), 0.8); ctx.lineWidth = S.px; ctx.stroke();
      if (det.includes('belt') && fv > 0.2) { const c = ci(i); ctx.strokeStyle = '#d9b04a'; ctx.lineWidth = S.px * 1.5; ctx.strokeRect(c.x - 0.009, L.y - 0.008, 0.018, 0.016); }
      if (det.includes('cord') && fv > 0.2) { const c = ci(i); ctx.strokeStyle = bc; ctx.lineWidth = S.px * 2; ctx.beginPath(); ctx.moveTo(c.x + 0.01, L.y); ctx.lineTo(c.x + 0.016, L.y + 0.09); ctx.stroke(); }
    }
    if (det.includes('trim')) { const tc = color2 || '#e0a32e'; ctx.strokeStyle = tc; ctx.lineWidth = Math.max(S.px * 1.4, 0.004); ctx.beginPath(); smoothPath(ctx, o.neck, false, 0.5, true); ctx.stroke(); if (o.rows) { const b = o.rows[o.rows.length - 1]; ctx.beginPath(); ctx.moveTo(b.l, b.y); ctx.lineTo(b.r, b.y); ctx.stroke(); } }
    if (det.includes('pen')) { const p = torsoSurf(S, 3, 0.5, 1, 0.012); if (p.vis > 0.3) { ctx.strokeStyle = '#2d5f8e'; ctx.lineWidth = S.px * 2; ctx.beginPath(); ctx.moveTo(p.x, p.y - 0.02); ctx.lineTo(p.x, p.y + 0.01); ctx.stroke(); } }
    if (det.includes('stripes')) { ctx.strokeStyle = rgba(color2 || '#e0a32e', 0.8); ctx.lineWidth = 0.006; for (const t of [0.3, 0.55]) { const i = Math.round(lerp(0, o.Lp.length - 1, t)); const L = o.Lp[i], R = o.Rp[i]; ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.lineTo(R.x, R.y); ctx.stroke(); } }
  }
  if (det.includes('rivets') || det.includes('plates')) {
    ctx.strokeStyle = rgba(deepen(color, 0.7), 0.55); ctx.lineWidth = S.px * 1.1;
    for (const i of [3, 5, 7]) { if (i >= o.Lp.length) continue; const L = o.Lp[i], R = o.Rp[i]; ctx.beginPath(); ctx.moveTo(L.x + 0.004, L.y); ctx.quadraticCurveTo((L.x + R.x) / 2, L.y + 0.012, R.x - 0.004, R.y); ctx.stroke(); }
    if (det.includes('rivets')) { ctx.fillStyle = rgba(shade(color, 0.5), 0.9); for (const i of [2, 4, 6]) { if (i >= o.Lp.length) continue; const L = o.Lp[i], R = o.Rp[i]; for (const t of [0.12, 0.88]) { ctx.beginPath(); ctx.arc(lerp(L.x, R.x, t), L.y, Math.max(S.px, 0.0025), 0, Math.PI * 2); ctx.fill(); } } }
  }
  if (det.includes('straps') || det.includes('harness')) {
    const sc = det.includes('harness') ? color : deepen(color, 0.3);
    ctx.strokeStyle = sc; ctx.lineWidth = 0.012; ctx.lineCap = 'butt';
    const a = torsoSurf(S, 1, -0.55, fv > 0 ? 1 : -1, 0.014), b = torsoSurf(S, 7, 0.6, fv > 0 ? 1 : -1, 0.014);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    if (det.includes('harness')) { const c = torsoSurf(S, 1, 0.55, fv > 0 ? 1 : -1, 0.014), d = torsoSurf(S, 7, -0.6, fv > 0 ? 1 : -1, 0.014); ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke(); const m = torsoSurf(S, 4, 0, fv > 0 ? 1 : -1, 0.016); ctx.fillStyle = '#b8862f'; ctx.beginPath(); ctx.arc(m.x, m.y, 0.008, 0, Math.PI * 2); ctx.fill(); }
  }
  if (det.includes('pouches')) {
    for (const u of [-0.55, -0.15, 0.25, 0.6]) { const p = torsoSurf(S, 5, u, 1, 0.016); if (p.vis < 0.2) continue; ctx.fillStyle = shade(color, -0.12); ctx.fillRect(p.x - 0.011 * p.vis, p.y - 0.012, 0.022 * p.vis, 0.026); ctx.strokeStyle = rgba(deepen(color, 0.6), 0.8); ctx.lineWidth = S.px; ctx.strokeRect(p.x - 0.011 * p.vis, p.y - 0.012, 0.022 * p.vis, 0.026); }
  }
  // armadura lamelar (samurai): fileiras de placas laqueadas amarradas com cordão colorido
  if (det.includes('lamellar')) {
    const lace = color2 || '#8e1d22';
    const L = o.Lp, R = o.Rp;
    const all = [...L.map((p, i) => ({ l: p, r: R[i] }))];
    if (o.rows) for (const rw of o.rows.slice(1)) all.push({ l: { x: rw.l, y: rw.y }, r: { x: rw.r, y: rw.y } });
    const y0 = all[1]?.l.y ?? L[0].y, y1 = all[all.length - 1].l.y;
    const rowsN = Math.max(3, Math.round((y1 - y0) / 0.034));
    const at = y => { for (let i = 0; i < all.length - 1; i++) { const a = all[i], b = all[i + 1]; if (y <= b.l.y) { const t = clamp((y - a.l.y) / Math.max(1e-5, b.l.y - a.l.y), 0, 1); return { l: lerp(a.l.x, b.l.x, t), r: lerp(a.r.x, b.r.x, t) }; } } const z = all[all.length - 1]; return { l: z.l.x, r: z.r.x }; };
    ctx.save();
    for (let k = 0; k <= rowsN; k++) {
      const y = lerp(y0, y1, k / rowsN), e = at(y);
      // borda inferior da fileira (sombra) e reflexo em cima
      ctx.strokeStyle = rgba('#000000', 0.45); ctx.lineWidth = S.px * 1.4;
      ctx.beginPath(); ctx.moveTo(e.l, y); ctx.quadraticCurveTo((e.l + e.r) / 2, y + 0.004, e.r, y); ctx.stroke();
      ctx.strokeStyle = rgba('#ffffff', 0.16); ctx.lineWidth = S.px;
      ctx.beginPath(); ctx.moveTo(e.l, y + 0.003); ctx.quadraticCurveTo((e.l + e.r) / 2, y + 0.007, e.r, y + 0.003); ctx.stroke();
      // amarrações (odoshi)
      if (S.detail > 0 && k < rowsN) {
        ctx.strokeStyle = lace; ctx.lineWidth = Math.max(S.px * 1.2, 0.0025);
        const n2 = Math.max(3, Math.round((e.r - e.l) / 0.026));
        ctx.globalAlpha = 0.75;
        for (let j = 1; j < n2; j++) { const x = lerp(e.l, e.r, j / n2); ctx.beginPath(); ctx.moveTo(x, y + 0.006); ctx.lineTo(x, y + 0.017); ctx.stroke(); }
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }
  // brasão (mon) no peito e nas costas
  if (det.includes('mon')) {
    const p = fv > 0.15 ? torsoSurf(S, 3, 0.5, 1, 0.012) : torsoSurf(S, 2, 0, -1, 0.012);
    const vis = Math.abs(fv > 0.15 ? p.vis : -p.vis);
    if (vis > 0.15) {
      const r = 0.012 * Math.max(0.4, vis);
      ctx.strokeStyle = color2 || '#f1efe9'; ctx.lineWidth = S.px * 1.4;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 - Math.PI / 2; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r * 0.42, p.y + Math.sin(a) * r * 0.42, r * 0.4, 0, Math.PI * 2); ctx.stroke(); }
    }
  }
  // neon: bordas que brilham (gola, abertura da frente, barra) e linhas no tronco
  if (det.includes('neon') || det.includes('neon_lines')) {
    const nc = color2 || '#3fe0ff';
    const w = Math.max(S.px * 1.3, 0.0028);
    if (det.includes('neon')) {
      if (o.neck.length > 1) neonStroke(S, ctx, nc, w, () => { ctx.beginPath(); smoothPath(ctx, o.neck, false, 0.5, true); });
      if (o.open && S._open && fv > 0.12) for (const side of [S._open.left, S._open.right]) neonStroke(S, ctx, nc, w, () => { ctx.beginPath(); smoothPath(ctx, side, false, 0.5, true); });
      const lb = o.rows ? { x: o.rows[o.rows.length - 1].l, y: o.rows[o.rows.length - 1].y } : o.Lp[o.Lp.length - 1], rb = o.rows ? { x: o.rows[o.rows.length - 1].r, y: o.rows[o.rows.length - 1].y } : o.Rp[o.Rp.length - 1];
      neonStroke(S, ctx, nc, w, () => { ctx.beginPath(); ctx.moveTo(lb.x, lb.y - 0.004); ctx.quadraticCurveTo((lb.x + rb.x) / 2, Math.max(lb.y, rb.y) + Math.abs(rb.x - lb.x) * 0.05, rb.x, rb.y - 0.004); });
    }
    if (det.includes('neon_lines') && fv > -0.2) {
      for (const s of [-1, 1]) {
        const pts = [2, 3, 5, 7].map(i => torsoSurf(S, i, s * (i === 2 ? 0.55 : i === 3 ? 0.4 : 0.3), fv >= 0 ? 1 : -1, 0.006));
        if (pts.every(p => Math.abs(p.vis) < 0.1)) continue;
        neonStroke(S, ctx, nc, w * 0.9, () => { ctx.beginPath(); smoothPath(ctx, pts, false, 0.5, true); });
      }
    }
  }
  // capuz abaixado atrás do pescoço
  if (g.neck === 'hood' || g.neck === 'hood_fur') {
    const L0 = S.J.levels[1];
    const pts = [];
    for (let i = 0; i <= 10; i++) { const a = -Math.PI * 0.55 + Math.PI * 1.1 * i / 10; pts.push(S.pr(add3(L0.c, app(L0.R, [Math.sin(a + Math.PI) * D.neckW * 0.95, 0.012 + Math.cos(a) * 0.02, Math.cos(a + Math.PI) * D.neckW * 0.9 - 0.01])))); }
    if (Math.cos(S.theta - S.J.yawAt[1]) < 0.4) {
      const hb = boxOf(pts);
      paintCloth(S, c => { c.beginPath(); roundedPoly(c, pts, true); }, g.neck === 'hood_fur' ? color : shade(color, -0.05), g.mat, hb, { seed: 5 });
    }
  }
}
function star(ctx, x, y, r, col) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fillStyle = col; ctx.fill(); }
// V7 (C2b): bolso aplicado (retalho costurado sobre a roupa) com pesponto e aba opcional. p = centro do bolso.
function patchPocket(S, p, w, h, color, flap = true) {
  const { ctx } = S;
  const x0 = p.x - w, x1 = p.x + w, y0 = p.y - h * 0.3, y1 = y0 + h;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y1); ctx.quadraticCurveTo(p.x, y1 + h * 0.1, x0, y1); ctx.closePath();
  ctx.fillStyle = shade(color, -0.06); ctx.fill();
  ctx.strokeStyle = rgba(deepen(color, 0.6), 0.7); ctx.lineWidth = S.px; ctx.stroke();
  if (S.detail > 0) { ctx.strokeStyle = rgba('#f1efe9', 0.3); ctx.setLineDash([S.px * 2, S.px * 1.5]); ctx.strokeRect(x0 + w * 0.14, y1 - h * 0.62, w * 1.72, h * 0.5); ctx.setLineDash([]); }
  if (flap) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + h * 0.36); ctx.quadraticCurveTo(p.x, y0 + h * 0.5, x0, y0 + h * 0.36); ctx.closePath(); ctx.fillStyle = shade(color, -0.13); ctx.fill(); ctx.strokeStyle = rgba(deepen(color, 0.6), 0.7); ctx.stroke(); }
}

// ---------------------------------------------------------------- mangas
/** Desenha as mangas (top, outer, armadura de malha) sobre um braço já pintado. */
export function drawSleeves(S, A) {
  // braço mecânico fica à mostra (manga arrancada)
  const ca = S.r.acc?.cyberarm?.id;
  if (ca && ca !== 'none' && (ca === 'both' || (ca === 'left' && A.side > 0) || (ca === 'right' && A.side < 0))) return;
  for (const slot of ['top', 'outer', 'armor']) {
    const it = S.r.clothes[slot];
    if (!it || it.id === 'none') continue;
    const def = outfitById(slot, it.id);
    const g = def?.g;
    if (!g || !(g.sleeve > 0)) continue;
    const inf = (slot === 'top' ? 0.003 : slot === 'outer' ? 0.007 : 0.009) + (g.loose || 0) * 0.006;
    const end = g.sleeve;
    const smp = armSamples(S, A);
    const pts = tubeFrom(S, smp, 0, end, inf);
    const wide = (g.det || []).includes('wide_sleeves');
    if (wide) { const n = pts.length; for (let i = 0; i < n; i++) { const t = i / (n - 1); pts[i].l += t * t * 0.03; pts[i].r += t * t * 0.03; } }
    if (end < 0.9 && !wide) { const last = pts[pts.length - 1]; last.l += 0.003; last.r += 0.003; }
    const color = it.color || def.color;
    paintTube(S, pts, color, { gloss: mat(g.mat).gloss, k: mat(g.mat).k, capEnd: false, after: c => {
      const b = boxOf(pts.map(p => ({ x: p.x, y: p.y }))); b.x0 -= 0.03; b.x1 += 0.03; b.y0 -= 0.03; b.y1 += 0.03;
      if (g.mat === 'metal') metalSheen(S, b, color);
      if (patOf(it, g)) patternFill(S, patOf(it, g), it.color2 || def.color2, b, S.r.seed + 3); // V7 (C2): mesmo desenho do tronco
      texture(S, g.mat, color, it.color2 || def.color2, b, S.r.seed + 3);
      // dobras no cotovelo
      if (S.detail > 0 && A.elbowBend > 0.4 && end > 0.6) { const e = S.pr(A.E); c.strokeStyle = rgba(S.L.shadow, 0.25); c.lineWidth = S.px * 1.3; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(e.x - 0.01, e.y + k * 0.006); c.quadraticCurveTo(e.x, e.y + k * 0.002, e.x + 0.01, e.y + k * 0.008); c.stroke(); } }
    } });
    // punho / barra
    const last = pts[pts.length - 1], prev = pts[pts.length - 2];
    const d = norm(last.x - prev.x, last.y - prev.y);
    const ctx = S.ctx;
    const det = g.det || [];
    // V7 (C2b): punho com faixa mais escura (camisa social, moletom) — a faixa segue a última parte da manga
    if (det.includes('cuffs') && end > 0.9 && pts.length > 3) {
      const q = pts[pts.length - 3], dq = norm(last.x - q.x, last.y - q.y);
      ctx.fillStyle = shade(color, -0.2); ctx.beginPath();
      ctx.moveTo(q.x - dq.y * q.l, q.y + dq.x * q.l); ctx.lineTo(last.x - d.y * last.l, last.y + d.x * last.l); ctx.lineTo(last.x + d.y * last.r, last.y - d.x * last.r); ctx.lineTo(q.x + dq.y * q.r, q.y - dq.x * q.r); ctx.closePath(); ctx.fill();
    }
    if (det.includes('cuffs') || det.includes('rolled') || end < 0.9) {
      ctx.strokeStyle = rgba(deepen(color, 0.5), 0.7); ctx.lineWidth = det.includes('rolled') ? 0.008 : S.px * 1.2;
      ctx.beginPath(); ctx.moveTo(last.x - d.y * last.l - d.x * 0.004, last.y + d.x * last.l - d.y * 0.004); ctx.lineTo(last.x + d.y * last.r - d.x * 0.004, last.y - d.x * last.r - d.y * 0.004); ctx.stroke();
    }
    if (det.includes('trim') && end > 0.9) { ctx.strokeStyle = it.color2 || def.color2 || '#e0a32e'; ctx.lineWidth = 0.004; ctx.beginPath(); ctx.moveTo(last.x - d.y * last.l, last.y + d.x * last.l); ctx.lineTo(last.x + d.y * last.r, last.y - d.x * last.r); ctx.stroke(); }
    if (det.includes('neon')) neonStroke(S, ctx, it.color2 || def.color2 || '#3fe0ff', Math.max(S.px * 1.2, 0.0025), () => { ctx.beginPath(); ctx.moveTo(last.x - d.y * last.l - d.x * 0.006, last.y + d.x * last.l - d.y * 0.006); ctx.lineTo(last.x + d.y * last.r - d.x * 0.006, last.y - d.x * last.r - d.y * 0.006); });
  }
}

// ---------------------------------------------------------------- luvas e ombreiras
export function drawGloveAndHand(S, A) {
  const it = S.r.clothes.gloves;
  const def = it && it.id !== 'none' ? outfitById('gloves', it.id) : null;
  const g = def?.g;
  const skin = S.skin;
  if (g && g.len > 0.1) {
    const pts = tubeFrom(S, armSamples(S, A), 1 - g.len * 0.55, 1, 0.004);
    const color = it.color || def.color;
    paintTube(S, pts, color, { gloss: mat(g.mat).gloss, k: mat(g.mat).k, after: c => { if (g.mat === 'metal') metalSheen(S, boxOf(pts), color); if (g.bracer) { c.strokeStyle = rgba(deepen(color, 0.6), 0.7); c.lineWidth = S.px; for (let i = 1; i < 4; i++) { const p = pts[Math.min(pts.length - 1, i)]; c.beginPath(); c.arc(p.x, p.y, 0.004, 0, Math.PI * 2); c.stroke(); } } } });
  }
  // braço mecânico: mão de metal (sem luva por cima)
  const ca = S.r.acc?.cyberarm?.id;
  const cyber = ca && ca !== 'none' && (ca === 'both' || (ca === 'left' && A.side > 0) || (ca === 'right' && A.side < 0));
  if (cyber && (!g || g.bracer || g.fingerless || g.wraps)) { drawHand(S, A, S.r.acc.cyberarm.color || '#8a8f97', { glove: true, metal: true }); return; }
  if (!g || g.bracer) { drawHand(S, A, skin); return; }
  const color = it.color || def.color;
  if (g.wraps) { drawHand(S, A, skin); drawHandWrap(S, A, color, g.wraps); return; }
  if (g.fingerless) {
    drawHand(S, A, color, { glove: true, fingerColor: skin });
    if (g.neon) { const ctx = S.ctx, a = S.pr(lerp3(A.W, A.T, 0.04)), d = S.pr.dir(app(A.Rw, [1, 0, 0])), w = S.D.wristW * 0.75; neonStroke(S, ctx, it.color2 || def.color2 || '#3fe0ff', Math.max(S.px * 1.1, 0.002), () => { ctx.beginPath(); ctx.moveTo(a.x - d.x * w, a.y - d.y * w); ctx.lineTo(a.x + d.x * w, a.y + d.y * w); }); }
    return;
  }
  drawHand(S, A, color, { glove: true });
}
function drawHandWrap(S, A, color, wraps) {
  const ctx = S.ctx;
  const a = S.pr(A.W), b = S.pr(lerp3(A.W, A.T, 0.5));
  const d = norm(b.x - a.x, b.y - a.y);
  const w = S.D.wristW * 0.75;
  ctx.beginPath(); ctx.moveTo(a.x - d.y * w, a.y + d.x * w); ctx.lineTo(b.x - d.y * w, b.y + d.x * w); ctx.lineTo(b.x + d.y * w, b.y - d.x * w); ctx.lineTo(a.x + d.y * w, a.y - d.x * w); ctx.closePath();
  ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = rgba(deepen(color, 0.6), 0.6); ctx.lineWidth = S.px; ctx.stroke();
  if (wraps) for (let k = 1; k < 4; k++) { const t = k / 4; ctx.beginPath(); ctx.moveTo(lerp(a.x, b.x, t) - d.y * w, lerp(a.y, b.y, t) + d.x * w); ctx.lineTo(lerp(a.x, b.x, t + 0.1) + d.y * w, lerp(a.y, b.y, t + 0.1) - d.x * w); ctx.stroke(); }
}
export function drawPauldron(S, A) {
  const it = S.r.clothes.shoulders;
  if (!it || it.id === 'none') return;
  const def = outfitById('shoulders', it.id);
  const g = def?.g;
  if (!g) return;
  const color = it.color || def.color;
  const D = S.D;
  const size = g.size || 1;
  if (g.sode) { drawSode(S, A, color, it.color2 || def.color2 || '#8e1d22', size); return; }
  // ombreira: calota sobre o deltoide + lâminas sobrepostas descendo pelo braço (não um tubo inteiro)
  const fu = D.upper / (D.upper + D.fore);
  const smp = armSamples(S, A);
  const nPl = g.mantle ? 1 : 3;
  for (let k = 0; k < nPl; k++) {
    const f0 = k * 0.13 * fu, f1 = (g.mantle ? 0.42 : 0.3 + k * 0.1) * fu;
    const pts = tubeFrom(S, smp, f0, f1, 0.01 * size + (nPl - 1 - k) * 0.003, 1.08 * size);
    if (k === 0) {
      // topo arredondado acima do ombro
      const top = S.pr(add3(A.S, app(S.J.Rc, [0, 0.022 * size, 0])));
      pts.unshift({ x: top.x, y: top.y, l: D.armW * 0.5 * size, r: D.armW * 0.5 * size });
    }
    const b = boxOf(pts);
    paintCloth(S, c => tubePath(c, pts), k === 0 ? color : shade(color, -0.05 * k), g.mat, b, { seed: 9 + k });
    if (g.neon && k === nPl - 1) {
      const last = pts[pts.length - 1], prev = pts[pts.length - 2] || last;
      const dd = norm(last.x - prev.x, last.y - prev.y);
      neonStroke(S, S.ctx, it.color2 || def.color2 || '#3fe0ff', Math.max(S.px * 1.2, 0.0025), () => { S.ctx.beginPath(); S.ctx.moveTo(last.x - dd.y * last.l, last.y + dd.x * last.l); S.ctx.lineTo(last.x + dd.y * last.r, last.y - dd.x * last.r); });
    }
  }
  // V8 P-PIPE (P-WAR): ombreira extra-larga (Vanguarda) — calota que se abre para fora do ombro; só aparece quando o lado do ombro está de frente/3-4
  if (g.wide) {
    const out = S.pr.dir(app(S.J.Rc, [A.side, 0, 0]));
    const vis = Math.min(1, Math.abs(out.x)), ctr = S.pr(add3(A.S, app(S.J.Rc, [0, 0.014 * size, 0])));
    const rx = D.armW * size * 0.95 * (0.3 + 0.7 * vis) * g.wide, ry = D.armW * size * 0.8;
    const cx = ctr.x + Math.sign(out.x || 1) * D.armW * size * 0.55 * g.wide * vis, cy = ctr.y - ry * 0.1;
    paintCloth(S, c => { c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); }, color, g.mat, boxOf([{ x: cx - rx, y: cy - ry }, { x: cx + rx, y: cy + ry }]), { seed: 19 });
    if (g.neon) neonStroke(S, S.ctx, it.color2 || def.color2 || '#3fe0ff', Math.max(S.px * 1.2, 0.0025), () => { S.ctx.beginPath(); S.ctx.ellipse(cx, cy, rx * 0.92, ry * 0.92, 0, 0.15 * Math.PI, 0.85 * Math.PI); });
  }
}

/** Sode: placa lamelar retangular pendurada do ombro, por fora do braço (samurai). */
function drawSode(S, A, color, lace, size) {
  const { ctx, J } = S;
  const s = A.side;
  const Rc = J.Rc;
  const out = app(Rc, [s, 0, 0]);
  const down = app(A.Ra, [0, -1, 0]);
  const dn = [down[0] * 0.55 + 0, down[1] * 0.55 - 0.45, down[2] * 0.55];
  const L = Math.hypot(...dn) || 1;
  const d = [dn[0] / L, dn[1] / L, dn[2] / L];
  const fwd = app(Rc, [0, 0, 1]);
  const top = add3(A.S, add3(app(Rc, [s * 0.012, 0.026, 0]), [out[0] * 0.012, 0, out[2] * 0.012]));
  const len = 0.13 * size * 0.75, wTop = 0.05 * size * 0.75, wBot = 0.062 * size * 0.75;
  const P = (u, v) => { const w = lerp(wTop, wBot, v); return S.pr(add3(top, [fwd[0] * u * w + d[0] * len * v + out[0] * 0.02 * v, fwd[1] * u * w + d[1] * len * v, fwd[2] * u * w + d[2] * len * v + out[2] * 0.02 * v])); };
  const quad = [P(-1, 0), P(1, 0), P(1, 1), P(-1, 1)];
  const build = c => { c.beginPath(); c.moveTo(quad[0].x, quad[0].y); for (const q of quad.slice(1)) c.lineTo(q.x, q.y); c.closePath(); };
  paintCloth(S, build, color, 'lacquer', boxOf(quad), { seed: 11 + s, after: c => {
    const rows = 6;
    for (let k = 1; k <= rows; k++) {
      const v = k / rows, a = P(-1, v), b = P(1, v);
      c.strokeStyle = rgba('#000000', 0.5); c.lineWidth = S.px * 1.3; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      if (S.detail > 0) { c.strokeStyle = lace; c.lineWidth = Math.max(S.px * 1.1, 0.002); for (let j = 1; j < 5; j++) { const u = -1 + j * 0.4, p0 = P(u, v - 1 / rows + 0.03), p1 = P(u, v - 0.02); c.beginPath(); c.moveTo(p0.x, p0.y); c.lineTo(p1.x, p1.y); c.stroke(); } }
    }
  } });
}

// ---------------------------------------------------------------- calças, saias e calçados
export function drawLegWear(S, Lg) {
  const it = S.r.clothes.bottom;
  const def = it && it.id !== 'none' ? outfitById('bottom', it.id) : null;
  const g = def?.g;
  if (g && g.kind === 'pants') {
    const color = it.color || def.color;
    const inf = 0.003 + (g.fit || 0) * 0.011;
    const pts = tubeFrom(S, legSamples(S, Lg), 0, Math.min(1, g.len + 0.02), inf);
    // calça larga: boca da calça mais larga
    if (g.fit > 0.4) { const last = pts[pts.length - 1]; last.l += g.fit * 0.006; last.r += g.fit * 0.006; }
    const b = boxOf(pts); b.x0 -= 0.02; b.x1 += 0.02;
    paintTube(S, pts, color, { gloss: mat(g.mat).gloss, k: mat(g.mat).k, capEnd: g.len < 0.95 ? false : true, after: c => {
      if (g.mat === 'metal') metalSheen(S, b, color);
      if (patOf(it, g)) patternFill(S, patOf(it, g), it.color2 || def.color2, b, S.r.seed + 31); // V7 (C2): desenho da calça
      texture(S, g.mat, color, it.color2 || def.color2, b, S.r.seed + Lg.side * 5);
      legDetails(S, c, g, Lg, pts, color);
    } });
  }
  drawShoe(S, Lg);
}
function legDetails(S, c, g, Lg, pts, color) {
  const det = g.det || [];
  const K = S.pr(Lg.K), H = S.pr(Lg.H);
  c.lineCap = 'round';
  if (S.detail > 0 && g.mat !== 'metal' && g.mat !== 'latex') {
    // vincos atrás do joelho / virilha
    c.strokeStyle = rgba(S.L.shadow, 0.22); c.lineWidth = S.px * 1.2;
    c.beginPath(); c.moveTo(K.x - 0.012, K.y - 0.01); c.quadraticCurveTo(K.x, K.y + 0.004, K.x + 0.012, K.y - 0.006); c.stroke();
    c.beginPath(); c.moveTo(H.x, H.y + 0.01); c.quadraticCurveTo(lerp(H.x, K.x, 0.3) + 0.006, lerp(H.y, K.y, 0.3), lerp(H.x, K.x, 0.5), lerp(H.y, K.y, 0.5)); c.stroke();
  }
  if (det.includes('seams') && S.detail > 0) { c.strokeStyle = rgba('#d9a050', 0.35); c.lineWidth = S.px * 0.8; c.beginPath(); smoothPath(c, pts.map(p => ({ x: p.x + p.r * 0.8, y: p.y })), false, 0.5, true); c.stroke(); }
  if (det.includes('crease')) { c.strokeStyle = rgba(shade(color, 0.25), 0.35); c.lineWidth = S.px; c.beginPath(); smoothPath(c, pts.slice(1), false, 0.5, true); c.stroke(); }
  if (det.includes('rips')) { c.fillStyle = S.skin; c.beginPath(); c.ellipse(K.x, K.y + 0.004, 0.012, 0.008, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = rgba('#f1efe9', 0.8); c.lineWidth = S.px; for (const k of [-1, 0, 1]) { c.beginPath(); c.moveTo(K.x - 0.012, K.y + k * 0.004); c.lineTo(K.x + 0.012, K.y + k * 0.004); c.stroke(); } }
  if (det.includes('stripe')) { c.strokeStyle = rgba('#f1efe9', 0.75); c.lineWidth = 0.005; c.beginPath(); smoothPath(c, pts.map(p => ({ x: p.x - p.l * 0.85 * Lg.side * Math.sign(S.pr.cos || 1), y: p.y })), false, 0.5, true); c.stroke(); }
  if (det.includes('cargo')) { const p = { x: lerp(H.x, K.x, 0.55), y: lerp(H.y, K.y, 0.55) }; const s = -Lg.side * Math.sign(S.pr.cos || 1); c.fillStyle = shade(color, -0.1); c.fillRect(p.x + s * 0.01 - 0.012, p.y - 0.018, 0.024, 0.036); c.strokeStyle = rgba(deepen(color, 0.6), 0.7); c.lineWidth = S.px; c.strokeRect(p.x + s * 0.01 - 0.012, p.y - 0.018, 0.024, 0.036); }
  if (det.includes('kneecops') || det.includes('plates')) { c.fillStyle = shade(color, 0.15); c.beginPath(); c.ellipse(K.x, K.y, 0.022, 0.018, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = rgba(deepen(color, 0.6), 0.7); c.lineWidth = S.px; c.stroke(); }
  if (det.includes('wraps')) { const A = S.pr(Lg.A); c.strokeStyle = rgba(shade(color, 0.3), 0.6); c.lineWidth = S.px * 1.3; for (let k = 0; k < 5; k++) { const t = 0.15 + k * 0.15; c.beginPath(); c.moveTo(lerp(K.x, A.x, t) - 0.018, lerp(K.y, A.y, t)); c.lineTo(lerp(K.x, A.x, t + 0.08) + 0.018, lerp(K.y, A.y, t + 0.08)); c.stroke(); } }
  if (det.includes('cuffs')) { const last = pts[pts.length - 1]; c.fillStyle = shade(color, -0.15); c.fillRect(last.x - last.l, last.y - 0.012, last.l + last.r, 0.014); }
  if (det.includes('neon_side')) {
    const b = S.r.clothes.bottom, nc = b?.color2 || outfitById('bottom', b?.id)?.color2 || '#3fe0ff';
    const sgn = -Lg.side * Math.sign(S.pr.cos || 1);
    neonStroke(S, c, nc, Math.max(S.px * 1.2, 0.0026), () => { c.beginPath(); smoothPath(c, pts.map(p => ({ x: p.x + (sgn > 0 ? p.r : -p.l) * 0.78, y: p.y })), false, 0.5, true); });
  }
}

/** Peça da pelve (parte de cima da calça) — desenhada junto com o tronco. */
export function drawPelvisWear(S) {
  const it = S.r.clothes.bottom;
  const def = it && it.id !== 'none' ? outfitById('bottom', it.id) : null;
  const g = def?.g;
  if (!g) return;
  const color = it.color || def.color;
  if (g.kind === 'skirt') { drawSkirt(S, g, color, it.color2 || def.color2, patOf(it, g)); return; }
  const inf = 0.004 + (g.fit || 0) * 0.006;
  const Lp = [], Rp = [], Cp = [], V = [];
  for (let i = 6; i <= 9; i++) { const e = levelEdges(S, i, inf); Lp.push({ x: e.l, y: e.y }); Rp.push({ x: e.r, y: e.y }); Cp.push({ x: e.cx, y: e.fy }); V.push(e.vis); }
  const o = { L: Lp, R: Rp, V };
  const build = c => {
    c.beginPath(); c.moveTo(Lp[0].x, Lp[0].y);
    sideToHip(c, Lp); // V8 P-BODY (A2b): tangentes do quadril vindas do gancho (sem bico no glúteo)
    pelvisCurve(c, o);
    sideFromHip(c, Rp);
    c.quadraticCurveTo((Lp[0].x + Rp[0].x) / 2, Lp[0].y + 0.004, Lp[0].x, Lp[0].y);
    c.closePath();
  };
  const box = boxOf([...Lp, ...Rp]);
  box.y1 += 0.03;
  const det = g.det || [];
  paintCloth(S, build, color, g.mat, box, { color2: it.color2 || def.color2, seed: S.r.seed + 77, pat: patOf(it, g), line: 0, inner: 0.35, after: c => {
    if (g.mat === 'metal') return;
    const vis = Math.cos(S.theta - S.J.yawAt[7]);
    c.lineCap = 'round';
    // cós
    c.strokeStyle = rgba(deepen(color, 0.5), 0.6); c.lineWidth = S.px * 1.1;
    c.beginPath(); c.moveTo(Lp[0].x, Lp[0].y + 0.012); c.quadraticCurveTo((Lp[0].x + Rp[0].x) / 2, Lp[0].y + 0.016, Rp[0].x, Rp[0].y + 0.012); c.stroke();
    if (vis > 0.2) {
      // braguilha
      c.beginPath(); c.moveTo(Cp[0].x + 0.003, Cp[0].y + 0.012); c.quadraticCurveTo(Cp[2].x + 0.008, Cp[2].y, Cp[3].x, Cp[3].y + 0.012); c.stroke();
      if (det.includes('pockets')) for (const s of [-1, 1]) { const a = torsoSurf(S, 6, s * 0.75, 1, inf), b = torsoSurf(S, 8, s * 0.5, 1, inf); if (a.vis > 0.1) { c.beginPath(); c.moveTo(a.x, a.y + 0.012); c.quadraticCurveTo(b.x, a.y + 0.012, b.x + s * 0.004, b.y); c.stroke(); } }
      // V7 (C2b): bolsos aplicados de calça de sarja/bermuda (dois, na altura do quadril)
      if (det.includes('patch')) for (const s of [-1, 1]) { const p = torsoSurf(S, 7, s * 0.55, 1, inf + 0.004); if (p.vis > 0.1) patchPocket(S, p, 0.02 * p.vis, 0.03, color); }
    } else if (vis < -0.2 && det.includes('pockets')) {
      for (const s of [-1, 1]) { const p = torsoSurf(S, 8, s * 0.45, -1, inf); c.strokeRect(p.x - 0.016, p.y - 0.01, 0.032, 0.034); }
    }
  } });
}

function drawSkirt(S, g, color, color2, pat = null) {
  const rows = skirtRows(S, g.len, 0.006 + (g.flare || 0) * 0.004, (g.flare || 0) * 2.2, 5);
  const Lp = [], Rp = [];
  for (let i = 6; i <= 8; i++) { const e = levelEdges(S, i, 0.006); Lp.push({ x: e.l, y: e.y }); Rp.push({ x: e.r, y: e.y }); }
  for (const rw of rows.slice(1)) { Lp.push({ x: rw.l, y: rw.y }); Rp.push({ x: rw.r, y: rw.y }); }
  const build = c => {
    c.beginPath(); c.moveTo(Lp[0].x, Lp[0].y);
    smoothPath(c, Lp, false, 0.5, false);
    const lb = Lp[Lp.length - 1], rb = Rp[Rp.length - 1];
    c.quadraticCurveTo((lb.x + rb.x) / 2, Math.max(lb.y, rb.y) + Math.abs(rb.x - lb.x) * 0.06, rb.x, rb.y);
    smoothPath(c, Rp.slice().reverse(), false, 0.5, false);
    c.closePath();
  };
  const box = boxOf([...Lp, ...Rp]);
  paintCloth(S, build, color, g.mat || 'cotton', box, { color2, seed: S.r.seed + 31, pat, after: c => {
    if ((g.det || []).includes('pleats') || S.detail > 0) {
      c.strokeStyle = rgba(S.L.shadow, 0.25); c.lineWidth = S.px * 1.2;
      const top = { l: Lp[2].x, r: Rp[2].x, y: Lp[2].y }, bot = rows[rows.length - 1];
      const n = (g.det || []).includes('pleats') ? 9 : 4;
      for (let k = 1; k < n; k++) { const t = k / n; c.beginPath(); c.moveTo(lerp(top.l, top.r, t), top.y); c.lineTo(lerp(bot.l, bot.r, t), bot.y); c.stroke(); }
    }
    c.strokeStyle = rgba(deepen(color, 0.5), 0.6); c.lineWidth = S.px * 1.2;
    c.beginPath(); c.moveTo(Lp[0].x, Lp[0].y + 0.01); c.lineTo(Rp[0].x, Rp[0].y + 0.01); c.stroke();
  } });
}

export function drawShoe(S, Lg) {
  const it = S.r.clothes.shoes;
  const def = it && it.id !== 'barefoot' ? outfitById('shoes', it.id) : null;
  const g = def?.g;
  if (!g) return;
  const color = it.color || def.color;
  const M = mat(g.mat);
  // cano da bota
  if (g.h > 0.04) {
    const pts = tubeFrom(S, legSamples(S, Lg), 1 - g.h * 0.5, 1, 0.006);
    if (g.det?.includes('cuff')) { pts[0].l += 0.004; pts[0].r += 0.004; }
    paintTube(S, pts, color, { gloss: M.gloss, k: M.k, capStart: false, after: c => {
      if (g.mat === 'metal') metalSheen(S, boxOf(pts), color);
      if (g.det?.includes('laces') && Math.cos(S.theta) > -0.3) { c.strokeStyle = rgba(shade(color, 0.35), 0.7); c.lineWidth = S.px; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; for (let k = 0; k < 2; k++) { const t = k / 2; c.beginPath(); c.moveTo(lerp(a.x, b.x, t) - 0.006, lerp(a.y, b.y, t)); c.lineTo(lerp(a.x, b.x, t + 0.4) + 0.006, lerp(a.y, b.y, t + 0.4)); c.stroke(); } } }
      if (g.det?.includes('wraps') || g.det?.includes('plates')) { c.strokeStyle = rgba(deepen(color, 0.5), 0.6); c.lineWidth = S.px * 1.1; for (let i = 1; i < pts.length; i++) { const p = pts[i]; c.beginPath(); c.moveTo(p.x - p.l, p.y - 0.004); c.lineTo(p.x + p.r, p.y + 0.004); c.stroke(); } }
    } });
  }
  const D = S.D;
  const ctx = S.ctx;
  const sole = g.platform ? 0.02 : g.heel ? 0.01 : g.geta ? 0.004 : 0.006;
  const color2 = it.color2 || def.color2 || '#3fe0ff';
  // sola acompanhando o pé (calcanhar → planta → dedos dobrados), não uma faixa reta
  const ah = D.ankleH, fl = D.footL, fw = D.footW / 2 + 0.006;
  const fpr = footProj(S, Lg); // V8 P-BODY (4.1c): pé com inclinação (perspectiva de frente)
  const F = (x, y, z) => fpr(add3(Lg.A, app(Lg.Rf, [x, y, z])));
  const T = (x, y, z) => fpr(add3(Lg.ball, app(Lg.Rt, [x, y, z])));
  const solePts = (thick, ext = 0) => hull([
    F(-fw * 0.8, -ah * 0.92 + 0.002, -fl * 0.24 - ext), F(fw * 0.8, -ah * 0.92 + 0.002, -fl * 0.24 - ext), F(-fw * 0.8, -ah * 0.92 - thick, -fl * 0.24 - ext), F(fw * 0.8, -ah * 0.92 - thick, -fl * 0.24 - ext),
    F(-fw, -ah * 0.96 + 0.002, fl * 0.5), F(fw, -ah * 0.96 + 0.002, fl * 0.5), F(-fw, -ah * 0.96 - thick, fl * 0.5), F(fw, -ah * 0.96 - thick, fl * 0.5),
    T(-fw * 0.7, 0.002, fl * 0.27 + ext), T(fw * 0.6, 0.002, fl * 0.24 + ext), T(-fw * 0.7, -thick, fl * 0.27 + ext), T(fw * 0.6, -thick, fl * 0.24 + ext),
  ]);
  if (g.geta) {
    // tamanco de madeira: base com dois dentes + tira (o pé é de pele)
    const base = solePts(0.012, 0.004);
    ctx.beginPath(); roundedPoly(ctx, base, true); ctx.fillStyle = g.sole || '#6a4325'; ctx.fill(); ctx.strokeStyle = rgba('#000', 0.4); ctx.lineWidth = S.px; ctx.stroke();
    for (const z of [-fl * 0.1, fl * 0.42]) { const a = F(-fw * 0.75, -ah * 0.96 - 0.012, z), b2 = F(fw * 0.75, -ah * 0.96 - 0.012, z), c2 = F(0, -ah * 0.96 - 0.03, z); ctx.fillStyle = shade(g.sole || '#6a4325', -0.25); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.lineTo(c2.x + (b2.x - a.x) * 0.4, c2.y); ctx.lineTo(c2.x - (b2.x - a.x) * 0.4, c2.y); ctx.closePath(); ctx.fill(); }
    const s1 = T(-fw * 0.6, ah * 0.25, fl * 0.02), s2 = F(-fw * 0.95, -ah * 0.5, fl * 0.32), s3 = F(fw * 0.95, -ah * 0.5, fl * 0.32);
    ctx.strokeStyle = color; ctx.lineWidth = 0.005; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s2.x, s2.y); ctx.quadraticCurveTo(s1.x, s1.y - 0.004, s3.x, s3.y); ctx.stroke();
    return;
  }
  if (g.tabi) {
    // meia tabi (dedão separado) + sandália de palha amarrada
    const h = footHull(S, Lg, 0.003, 0);
    paintCloth(S, c => { c.beginPath(); roundedPoly(c, h, true); }, color, 'cotton', boxOf(h), { seed: 3 + Lg.side });
    const sp = T(-Lg.side * fw * 0.25, 0.002, fl * 0.1), se = T(-Lg.side * fw * 0.25, ah * 0.2, fl * 0.27);
    ctx.strokeStyle = rgba('#000', 0.35); ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(se.x, se.y); ctx.stroke();
    const base = solePts(0.006, 0.003);
    ctx.beginPath(); roundedPoly(ctx, base, true); ctx.fillStyle = g.sole || '#c8a868'; ctx.fill(); ctx.strokeStyle = rgba('#5a4020', 0.6); ctx.lineWidth = S.px; ctx.stroke();
    const a = F(-fw, -ah * 0.4, 0), a2 = F(fw, -ah * 0.4, 0), t0 = T(-Lg.side * fw * 0.25, ah * 0.1, fl * 0.05);
    ctx.strokeStyle = '#7a5233'; ctx.lineWidth = 0.004; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(t0.x, t0.y); ctx.lineTo(a2.x, a2.y); ctx.stroke();
    return;
  }
  const h = footHull(S, Lg, 0.006, sole * 0.5);
  const b = boxOf(h);
  if (g.straps) {
    // sandália: pé de pele + tiras + sola
    const base = solePts(0.006, 0.003);
    ctx.beginPath(); roundedPoly(ctx, base, true); ctx.fillStyle = g.sole || '#5a3a22'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 0.006; ctx.lineCap = 'round';
    const a1 = F(-fw, -ah * 0.3, -0.005), a2 = F(fw, -ah * 0.3, -0.005), b1 = F(-fw, -ah * 0.6, fl * 0.42), b2 = F(fw, -ah * 0.6, fl * 0.42), top = F(0, ah * 0.0, fl * 0.3);
    ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.moveTo(b1.x, b1.y); ctx.quadraticCurveTo(top.x, top.y, b2.x, b2.y); ctx.stroke();
    return;
  }
  // sola (segue o pé) e salto — V8 P-BODY (4.1c): a sola é pintada ANTES do cabedal (com a inclinação do pé, a planta cobriria o bico)
  const sp2 = solePts(sole, 0.004);
  ctx.beginPath(); roundedPoly(ctx, sp2, true);
  ctx.fillStyle = g.sole || '#1a1210'; ctx.fill();
  paintCloth(S, c => { c.beginPath(); roundedPoly(c, h, true); }, color, g.mat === 'metal' ? 'metal' : (g.mat === 'leather_shiny' ? 'leather_shiny' : g.mat), b, { seed: 3 + Lg.side, after: c => {
    if (g.det?.includes('stripe')) { const p0 = F(Lg.side * fw, -ah * 0.4, -fl * 0.05), p1 = F(Lg.side * fw, -ah * 0.65, fl * 0.38); c.strokeStyle = rgba('#2d5f8e', 0.8); c.lineWidth = 0.004; c.beginPath(); c.moveTo(p0.x, p0.y); c.lineTo(p1.x, p1.y); c.stroke(); }
    if (g.det?.includes('laces')) { const ball = fpr(Lg.ball), a = fpr(Lg.A); c.strokeStyle = rgba(g.mat === 'canvas' ? '#f1efe9' : shade(color, 0.4), 0.8); c.lineWidth = S.px; for (let k = 0; k < 3; k++) { const t = 0.2 + k * 0.25; c.beginPath(); c.moveTo(lerp(a.x, ball.x, t) - 0.008, lerp(a.y, ball.y, t)); c.lineTo(lerp(a.x, ball.x, t) + 0.008, lerp(a.y, ball.y, t) + 0.002); c.stroke(); } }
    if (g.det?.includes('split')) { const sp = T(-Lg.side * fw * 0.3, 0.004, fl * 0.05), se = T(-Lg.side * fw * 0.3, ah * 0.3, fl * 0.3); c.strokeStyle = rgba('#000', 0.5); c.lineWidth = S.px * 1.2; c.beginPath(); c.moveTo(sp.x, sp.y); c.lineTo(se.x, se.y); c.stroke(); }
  } });
  if (g.det?.includes('neon_sole')) neonStroke(S, ctx, color2, Math.max(S.px * 1.2, 0.0025), () => { const a = F(-fw * 0.2, -ah * 0.92 - sole * 0.5, -fl * 0.24), m = F(0, -ah * 0.96 - sole * 0.5, fl * 0.5), z = T(0, -sole * 0.5, fl * 0.26); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(m.x, m.y, z.x, z.y); });
  // W2 G3: salto mais legível — salto afunilado (topo largo na sola, ponta fina) com base de contato
  if (g.heel) { const hp = F(0, -ah * 0.92, -fl * 0.2), hb = { x: hp.x, y: hp.y + 0.036 }; ctx.fillStyle = shade(color, -0.3); ctx.beginPath(); ctx.moveTo(hp.x - 0.01, hp.y); ctx.lineTo(hp.x + 0.01, hp.y); ctx.lineTo(hb.x + 0.0045, Math.max(hb.y, -0.001)); ctx.lineTo(hb.x - 0.0045, Math.max(hb.y, -0.001)); ctx.closePath(); ctx.fill(); ctx.fillRect(hb.x - 0.0055, Math.max(hb.y, -0.001) - 0.002, 0.011, 0.002); }
}

// ---------------------------------------------------------------- utilidades exportadas
export { paintCloth, metalSheen, boxOf, texture, mat };
export function torsoGarmentOrder(S) {
  const under = ['chainmail', 'brigandine'].includes(S.r.clothes.armor?.id);
  return (under ? ['top', 'armor', 'outer'] : ['top', 'outer', 'armor']).filter(k => { const it = S.r.clothes[k]; return it && it.id !== 'none'; });
}
void torsoSurfLerp; void roundedPoly;
