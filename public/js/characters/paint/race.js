// Traços de raça no boneco pintado (V5, pedido 63): chifres, cauda, focinho/bico, presas, orelhas no alto da cabeça,
// padrão de pele (escamas, penas, pelo, pedra, placas…), pernas de bode/cavalo/ave, casco de tartaruga e brilho nos olhos.
// Tudo em 3D (pontos no espaço da cabeça/corpo projetados pela vista θ) — acompanha os 8 lados e as animações.
// Puro Canvas2D (roda no worker). Lê r.feat (catalog.js → normalize).
import { app, add3, lerp3 } from '../rig.js';
import { clamp, lerp, mix, shade, rgba, deepen, tubePath, outline, cylShade, rimLight, roundedPoly, makeCanvas, rng, lum } from './util.js';
import { paintCloth, boxOf } from './clothes.js';
import { legSamples, tubeFrom, paintTube, hull } from './body.js';

const none = v => !v || v === 'none' || v === 'human';
export const hasFeat = r => { const f = r?.feat; return !!f && (!none(f.horns) || !none(f.tail) || !none(f.snout) || !none(f.tusks) || !none(f.topEars) || !none(f.pattern) || !none(f.legs) || !!f.shell || !!f.glow); };
/** O focinho/bico cobre o nariz e a boca humanos? */
export const hidesHumanNose = r => { const s = r?.feat?.snout; return !!s && !['none', 'rabbit', 'fish', 'mandibles'].includes(s); };

// ---------------------------------------------------------------- padrão de pele (ladrilho por padrão+cor, em cache)
const TILE = 64;
const _tiles = new Map();
const TILE_UNITS = { scales: 0.075, feathers: 0.16, fur: 0.07, spots: 0.22, stone: 0.3, plates: 0.24, chitin: 0.14, slime: 0.2, air: 0.3, wrinkles: 0.12, rot: 0.25, wraps: 0.16, bone: 0.18 };
function tileFor(kind, base, accent) {
  const key = kind + base + accent;
  let c = _tiles.get(key);
  if (c) return c;
  c = makeCanvas(TILE, TILE);
  const g = c.getContext('2d');
  const r = rng(kind.length * 977 + 13);
  const dark = accent || deepen(base, 0.55), light = mix(base, '#ffffff', 0.35);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const T = TILE;
  // cada desenho é repetido nas 4 bordas (ladrilho sem emenda)
  const wrap = fn => { for (const dx of [-T, 0, T]) for (const dy of [-T, 0, T]) { g.save(); g.translate(dx, dy); fn(); g.restore(); } };
  if (kind === 'scales' || kind === 'feathers') {
    const n = kind === 'scales' ? 6 : 4, s = T / n;
    for (let row = -1; row <= n; row++) for (let col = -1; col <= n; col++) {
      const x = col * s + (row % 2 ? s / 2 : 0), y = row * s * 0.62;
      g.beginPath();
      if (kind === 'scales') g.arc(x, y, s * 0.56, 0.05 * Math.PI, 0.95 * Math.PI);
      else { g.moveTo(x - s * 0.5, y - s * 0.2); g.quadraticCurveTo(x - s * 0.52, y + s * 0.75, x, y + s * 0.82); g.quadraticCurveTo(x + s * 0.52, y + s * 0.75, x + s * 0.5, y - s * 0.2); }
      g.strokeStyle = rgba(dark, kind === 'scales' ? 0.55 : 0.5); g.lineWidth = kind === 'scales' ? 1.6 : 1.4; g.stroke();
      g.beginPath(); g.arc(x - s * 0.12, y + s * 0.18, s * 0.16, 0, Math.PI * 2); g.fillStyle = rgba(light, 0.14); g.fill();
      if (kind === 'feathers') { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + s * 0.7); g.strokeStyle = rgba(dark, 0.3); g.lineWidth = 0.8; g.stroke(); }
    }
  } else if (kind === 'fur') {
    for (let i = 0; i < 260; i++) {
      const x = r() * T, y = r() * T, a = Math.PI / 2 + (r() - 0.5) * 0.9, l = 3 + r() * 5;
      wrap(() => { g.strokeStyle = rgba(r() < 0.5 ? dark : light, 0.22 + r() * 0.2); g.lineWidth = 0.8 + r() * 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); });
    }
  } else if (kind === 'spots' || kind === 'rot') {
    for (let i = 0; i < (kind === 'spots' ? 7 : 9); i++) {
      const x = r() * T, y = r() * T, rad = 3 + r() * (kind === 'spots' ? 6 : 9);
      wrap(() => { g.fillStyle = rgba(kind === 'rot' ? (r() < 0.5 ? '#3a4a2a' : '#5a3a3a') : dark, kind === 'rot' ? 0.35 : 0.55); g.beginPath(); g.ellipse(x, y, rad, rad * (0.6 + r() * 0.4), r() * 3, 0, Math.PI * 2); g.fill(); if (kind === 'spots' && r() < 0.6) { g.fillStyle = rgba(base, 0.7); g.beginPath(); g.ellipse(x, y, rad * 0.4, rad * 0.3, 0, 0, Math.PI * 2); g.fill(); } });
    }
  } else if (kind === 'stone') {
    for (let i = 0; i < 6; i++) { const x = r() * T, y = r() * T; wrap(() => { g.fillStyle = rgba(dark, 0.3); g.beginPath(); g.ellipse(x, y, 6 + r() * 10, 4 + r() * 6, r() * 3, 0, Math.PI * 2); g.fill(); }); }
    g.strokeStyle = rgba(dark, 0.55); g.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) { let x = r() * T, y = r() * T; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 16; y += (r() - 0.3) * 14; g.lineTo(x, y); } g.stroke(); }
  } else if (kind === 'plates') {
    g.strokeStyle = rgba(dark, 0.7); g.lineWidth = 2;
    g.strokeRect(2, 2, T / 2 - 4, T / 2 + 6); g.strokeRect(T / 2 + 2, 2, T / 2 - 4, T / 2 - 8); g.strokeRect(2, T / 2 + 10, T - 4, T / 2 - 12);
    g.fillStyle = rgba(light, 0.25); g.fillRect(4, 4, T / 2 - 8, 3); g.fillRect(T / 2 + 4, 4, T / 2 - 8, 3);
    g.fillStyle = rgba(dark, 0.8); for (const [x, y] of [[6, 8], [T / 2 - 6, 8], [T / 2 + 6, 8], [T - 6, 8], [6, T - 6], [T - 6, T - 6]]) { g.beginPath(); g.arc(x, y, 1.6, 0, Math.PI * 2); g.fill(); }
  } else if (kind === 'chitin') {
    for (let y = 0; y < T; y += 12) { g.fillStyle = rgba(dark, 0.35); g.fillRect(0, y + 9, T, 3); g.fillStyle = rgba(light, 0.2); g.fillRect(0, y + 1, T, 2); }
  } else if (kind === 'slime') {
    for (let i = 0; i < 10; i++) { const x = r() * T, y = r() * T, rad = 2 + r() * 6; wrap(() => { const gr = g.createRadialGradient(x - rad * 0.3, y - rad * 0.3, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill(); }); }
    g.strokeStyle = rgba(dark, 0.25); g.lineWidth = 1; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(r() * T, r() * T, 4 + r() * 8, 0, Math.PI * 2); g.stroke(); }
  } else if (kind === 'air') {
    g.strokeStyle = rgba('#ffffff', 0.45); g.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) { const x = r() * T, y = r() * T; wrap(() => { g.beginPath(); for (let a = 0; a < 9; a += 0.3) { const rr = a * 1.3; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.stroke(); }); }
  } else if (kind === 'wrinkles') {
    g.strokeStyle = rgba(dark, 0.45); g.lineWidth = 1.1;
    for (let y = 4; y < T; y += 9) { g.beginPath(); for (let x = 0; x <= T; x += 4) g.lineTo(x, y + Math.sin((x + y) * 0.25) * 2); g.stroke(); }
  } else if (kind === 'wraps') {
    for (let k = -T; k < T * 2; k += 13) { g.fillStyle = rgba(k % 26 ? '#e2d6bc' : '#c8b890', 0.92); g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 11, 0); g.lineTo(k + 11 - T * 0.35, T); g.lineTo(k - T * 0.35, T); g.closePath(); g.fill(); g.strokeStyle = rgba(dark, 0.5); g.lineWidth = 1; g.stroke(); }
  } else if (kind === 'bone') {
    g.strokeStyle = rgba(dark, 0.5); g.lineWidth = 2;
    for (let y = 6; y < T; y += 14) { g.beginPath(); g.moveTo(8, y); g.quadraticCurveTo(T / 2, y + 6, T - 8, y); g.stroke(); }
  }
  if (_tiles.size > 48) _tiles.delete(_tiles.keys().next().value);
  _tiles.set(key, c);
  return c;
}
/**
 * Pinta o padrão de pele dentro do recorte atual (chamado com o caminho da pele já recortado).
 * box = { x0, x1, y0, y1 } em unidades do corpo.
 */
export function skinPattern(S, ctx, box) {
  const f = S.r.feat;
  const kind = f?.pattern;
  if (none(kind) || S.detail < 1 || !box) return;
  const tile = tileFor(kind, S.skin, f.patternColor || '');
  const pat = ctx.createPattern(tile, 'repeat');
  if (!pat) return;
  const s = (TILE_UNITS[kind] || 0.1) / TILE;
  try { if (typeof DOMMatrix !== 'undefined') pat.setTransform(new DOMMatrix([s, 0, 0, s, 0, 0])); else return; } catch { return; }
  ctx.save();
  ctx.globalAlpha = kind === 'wraps' ? 1 : 0.85;
  ctx.fillStyle = pat;
  ctx.fillRect(box.x0 - 0.01, box.y0 - 0.01, box.x1 - box.x0 + 0.02, box.y1 - box.y0 + 0.02);
  ctx.restore();
}

// ---------------------------------------------------------------- utilidades
/** Tubo cônico pelos pontos 2D [{x,y,w}] com sombreado e contorno. */
function cone(S, pts, color, { gloss = 0.4, rings = 0, tuft = null } = {}) {
  const ctx = S.ctx;
  if (pts.length < 2) return;
  const tp = pts.map(p => ({ x: p.x, y: p.y, l: Math.max(p.w, 0.0008), r: Math.max(p.w, 0.0008) }));
  tubePath(ctx, tp);
  ctx.fillStyle = color; ctx.fill();
  ctx.save(); ctx.clip();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x - p.w); x1 = Math.max(x1, p.x + p.w); y0 = Math.min(y0, p.y - p.w); y1 = Math.max(y1, p.y + p.w); }
  const a = pts[0], b = pts[pts.length - 1];
  if (Math.hypot(b.x - a.x, b.y - a.y) > 0.004) cylShade(ctx, S, a, b, Math.max(0.004, pts[0].w), { gloss, k: 0.9 });
  if (rings > 0) {
    ctx.strokeStyle = rgba(deepen(color, 0.6), 0.45); ctx.lineWidth = S.px * 1.1;
    for (let i = 1; i < pts.length - 1; i++) for (let k = 0; k < rings; k++) {
      const t = k / rings, p = { x: lerp(pts[i - 1].x, pts[i].x, t), y: lerp(pts[i - 1].y, pts[i].y, t) }, q = pts[i];
      const dx = q.x - pts[i - 1].x, dy = q.y - pts[i - 1].y, l = Math.hypot(dx, dy) || 1, w = lerp(pts[i - 1].w, q.w, t);
      ctx.beginPath(); ctx.moveTo(p.x - dy / l * w, p.y + dx / l * w); ctx.lineTo(p.x + dy / l * w, p.y - dx / l * w); ctx.stroke();
    }
  }
  rimLight(ctx, S, x0, x1, S.rimW, 0.8);
  ctx.restore();
  tubePath(ctx, tp); outline(ctx, S, color, 0.9);
  if (tuft) { const t = pts[pts.length - 1]; ctx.fillStyle = tuft; ctx.beginPath(); ctx.ellipse(t.x, t.y, pts[0].w * 1.6, pts[0].w * 2.4, 0, 0, Math.PI * 2); ctx.fill(); outline(ctx, S, tuft, 0.8); }
}
const projH = (S, HC, pts, scale = 1) => pts.map(([x, y, z, w]) => { const p = HC.P(x, y, z); return { x: p.x, y: p.y, d: p.d, w: (w || 0) * HC.H * scale }; });

// ---------------------------------------------------------------- chifres
const HORNS = {
  tiefling: [[0.42, 0.4, 0.38, 0.075], [0.6, 0.58, 0.2, 0.06], [0.7, 0.72, -0.15, 0.045], [0.64, 0.74, -0.52, 0.028], [0.52, 0.6, -0.78, 0.008]],
  ram: [[0.5, 0.36, 0.25, 0.1], [0.85, 0.45, -0.18, 0.085], [1.08, 0.18, -0.42, 0.07], [1.1, -0.12, -0.12, 0.05], [1.0, -0.1, 0.32, 0.035], [0.95, 0.08, 0.45, 0.012]],
  goat: [[0.3, 0.44, 0.3, 0.055], [0.38, 0.64, 0.08, 0.045], [0.44, 0.76, -0.3, 0.03], [0.42, 0.72, -0.62, 0.008]],
  bull: [[0.62, 0.32, 0.22, 0.085], [1.0, 0.36, 0.26, 0.065], [1.34, 0.52, 0.3, 0.045], [1.44, 0.82, 0.36, 0.012]],
  dragon: [[0.36, 0.38, 0.18, 0.07], [0.5, 0.5, -0.3, 0.05], [0.55, 0.52, -0.82, 0.012]],
  small: [[0.36, 0.44, 0.42, 0.055], [0.4, 0.58, 0.38, 0.02]],
};
/** Chifres: side = -1/1 (um lado) ou 0 (os dois). */
function drawHorns(S, HC, side = 0) {
  const kind = S.r.feat.horns;
  const def = HORNS[kind];
  if (!def) return;
  const col = S.r.feat.hornColor || (kind === 'bull' ? '#e2d6bc' : kind === 'dragon' ? shade(S.skin, -0.25) : '#3a2a22');
  for (const s of side ? [side] : [-1, 1]) {
    const pts = projH(S, HC, def.map(([x, y, z, w]) => [s * x, y, z, w]));
    cone(S, pts, col, { gloss: 0.5, rings: kind === 'ram' || kind === 'goat' ? 3 : 0 });
    if (kind === 'dragon') {
      // espinhos menores atrás dos principais
      for (const k of [0.5, 0.85]) cone(S, projH(S, HC, [[s * 0.28, 0.3 - k * 0.3, -0.2 - k * 0.3, 0.04], [s * 0.42, 0.34 - k * 0.3, -0.55 - k * 0.3, 0.006]]), col, { gloss: 0.4 });
    }
  }
}

// ---------------------------------------------------------------- orelhas no alto da cabeça
function drawTopEars(S, HC, side = 0) {
  const kind = S.r.feat.topEars;
  if (none(kind)) return;
  const ctx = S.ctx;
  const fur = S.r.feat.patternColor && S.r.feat.pattern === 'fur' ? mix(S.skin, S.r.feat.patternColor, 0.25) : S.skin;
  for (const s of side ? [side] : [-1, 1]) {
    if (kind === 'antennae') {
      const pts = projH(S, HC, [[s * 0.22, 0.46, 0.45, 0.02], [s * 0.4, 0.8, 0.55, 0.014], [s * 0.7, 1.05, 0.4, 0.01]]);
      cone(S, pts, shade(S.skin, -0.2), { gloss: 0.3 });
      const t = pts[pts.length - 1]; ctx.fillStyle = shade(S.skin, -0.35); ctx.beginPath(); ctx.arc(t.x, t.y, HC.H * 0.035, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    if (kind === 'owl') {
      const pts = projH(S, HC, [[s * 0.5, 0.36, 0.3], [s * 0.85, 0.72, 0.1], [s * 0.62, 0.42, -0.05]]);
      ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.fillStyle = shade(S.skin, -0.15); ctx.fill(); outline(ctx, S, S.skin, 0.8);
      continue;
    }
    // triângulo (gato/lobo), arredondada (leão/urso) ou longa (coelho): base frente/trás + ponta
    const D = { cat: [0.62, 0.38, 0.75, 0.28, 0.32], wolf: [0.6, 0.36, 0.88, 0.3, 0.3], round: [0.68, 0.34, 0.6, 0.26, 0.24], rabbit: [0.32, 0.42, 1.55, 0.16, 0.3] }[kind] || [0.6, 0.38, 0.75, 0.28, 0.3];
    const [x, y, tip, half, fwd] = D;
    const base0 = [s * x, y, fwd], base1 = [s * (x + 0.06), y - 0.04, fwd - half * 2.2];
    const tip3 = [s * (x + (kind === 'rabbit' ? 0.12 : 0.18)), y + tip * 0.62, fwd - half * 0.9];
    const out = [base0, kind === 'round' ? [s * (x + 0.12), y + tip * 0.5, fwd] : null, tip3, kind === 'round' ? [s * (x + 0.14), y + tip * 0.48, fwd - half * 1.9] : null, base1].filter(Boolean).map(v => HC.P(...v));
    const build = c => { c.beginPath(); if (kind === 'rabbit' || kind === 'round') roundedPoly(c, out, true); else { c.moveTo(out[0].x, out[0].y); for (const p of out) c.lineTo(p.x, p.y); c.closePath(); } };
    paintCloth(S, build, fur, 'fur', boxOf(out), { seed: 31 + s, after: c => {
      // parte de dentro (rosada), só do lado que vê a câmera
      const n = app(HC.Rh, [s * 0.4, 0, 0.9]);
      if (n[0] * S.pr.sin + n[2] * S.pr.cos > -0.1) {
        const inner = [lerp3(base0, tip3, 0.15), lerp3(base1, base0, 0.5), lerp3(base1, tip3, 0.18), lerp3(base0, tip3, 0.78)].map(v => HC.P(...v));
        c.beginPath(); roundedPoly(c, [inner[0], inner[3], inner[2], inner[1]], true); c.fillStyle = rgba('#d88a8a', 0.75); c.fill();
      }
    } });
  }
}

// ---------------------------------------------------------------- focinho, bico, presas (depois do rosto)
const SNOUT_COL = { beak: '#2a2420', owl: '#3a3028', vulture: '#c8b890' };
export function drawSnout(S, HC) {
  const f = S.r.feat;
  const kind = f.snout;
  if (none(kind)) return;
  const ctx = S.ctx;
  const col = f.snoutColor || SNOUT_COL[kind] || (['cat', 'rabbit'].includes(kind) ? mix(S.skin, '#ffffff', 0.18) : kind === 'bull' || kind === 'hippo' ? mix(S.skin, '#c8a090', 0.25) : S.skin);
  const facing = HC.cos;
  if (kind === 'dragon' || kind === 'reptile' || kind === 'canine' || kind === 'bull' || kind === 'hippo' || kind === 'cat' || kind === 'turtle') {
    const L = { dragon: 1.85, reptile: 1.7, canine: 1.75, bull: 1.45, hippo: 1.5, cat: 1.18, turtle: 1.3 }[kind];
    const w0 = { dragon: 0.36, reptile: 0.32, canine: 0.3, bull: 0.44, hippo: 0.62, cat: 0.32, turtle: 0.38 }[kind];
    const w1 = { dragon: 0.24, reptile: 0.2, canine: 0.15, bull: 0.4, hippo: 0.62, cat: 0.24, turtle: 0.26 }[kind];
    const y0 = kind === 'cat' ? -0.2 : -0.14, y1 = kind === 'cat' ? -0.25 : kind === 'canine' ? -0.2 : -0.24;
    const pts = projH(S, HC, [[0, y0, 0.72, w0 * 0.5], [0, lerp(y0, y1, 0.5), lerp(0.72, L, 0.55), lerp(w0, w1, 0.5) * 0.5], [0, y1, L, w1 * 0.5]]);
    const wscale = HC.W / HC.H; // larguras medidas em W
    for (const p of pts) p.w *= wscale;
    cone(S, pts, col, { gloss: kind === 'dragon' || kind === 'reptile' ? 0.6 : 0.2 });
    if (!none(f.pattern) && S.detail > 0) { ctx.save(); tubePath(ctx, pts.map(p => ({ x: p.x, y: p.y, l: p.w, r: p.w }))); ctx.clip(); const b = boxOf(pts.map(p => ({ x: p.x, y: p.y }))); skinPattern(S, ctx, { x0: b.x0 - pts[0].w, x1: b.x1 + pts[0].w, y0: b.y0 - pts[0].w, y1: b.y1 + pts[0].w }); ctx.restore(); }
    // boca (linha embaixo) e narinas (em cima, na ponta)
    const mouthA = HC.P(0, y0 - w0 * 0.3, 0.75), mouthB = HC.P(0, y1 - w1 * 0.35, L * 0.98);
    ctx.strokeStyle = rgba(deepen(col, 0.75), 0.85); ctx.lineWidth = S.px * 1.6;
    if (Math.abs(HC.sin) > 0.25) { ctx.beginPath(); ctx.moveTo(mouthA.x, mouthA.y); ctx.quadraticCurveTo((mouthA.x + mouthB.x) / 2, Math.max(mouthA.y, mouthB.y) + HC.H * 0.01, mouthB.x, mouthB.y); ctx.stroke(); }
    if (facing > -0.2) {
      const tipX = kind === 'hippo' ? 0.24 : kind === 'bull' ? 0.15 : 0.07;
      for (const s of [-1, 1]) {
        const n = HC.P(s * tipX, y1 + w1 * (kind === 'hippo' ? 0.42 : 0.18), L * (kind === 'hippo' ? 0.97 : 0.995));
        ctx.fillStyle = rgba('#1a1010', 0.8); ctx.beginPath(); ctx.ellipse(n.x, n.y, HC.H * (kind === 'bull' || kind === 'hippo' ? 0.032 : 0.018), HC.H * 0.013, 0, 0, Math.PI * 2); ctx.fill();
      }
      if (kind === 'canine' || kind === 'cat') { // trufa
        const n = HC.P(0, y1 + w1 * 0.25, L * 1.01);
        ctx.fillStyle = kind === 'cat' ? '#c86a6a' : '#1a1416'; ctx.beginPath(); ctx.ellipse(n.x, n.y, HC.H * (kind === 'cat' ? 0.04 : 0.055), HC.H * 0.032, 0, 0, Math.PI * 2); ctx.fill();
      }
      if (kind === 'cat' && S.detail > 0) { // bigodes
        ctx.strokeStyle = 'rgba(245,240,230,0.75)'; ctx.lineWidth = S.px;
        for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const a = HC.P(s * 0.16, y1 - 0.02 * k, L * 0.9), b = HC.P(s * 0.75, y1 - 0.06 + 0.05 * k, L * 0.6); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
    }
    if (kind === 'dragon' || kind === 'reptile') { // dentinhos na linha da boca
      ctx.fillStyle = '#f1efe9';
      if (Math.abs(HC.sin) > 0.25) for (let k = 1; k < 5; k++) { const p = lerp3([0, y0 - w0 * 0.3, 0.75], [0, y1 - w1 * 0.35, L * 0.98], k / 5), q = HC.P(...p); ctx.beginPath(); ctx.moveTo(q.x - HC.H * 0.012, q.y); ctx.lineTo(q.x, q.y + HC.H * 0.025); ctx.lineTo(q.x + HC.H * 0.012, q.y); ctx.closePath(); ctx.fill(); }
    }
    return;
  }
  if (kind === 'beak' || kind === 'owl' || kind === 'vulture') {
    const L = kind === 'owl' ? 1.12 : kind === 'vulture' ? 1.65 : 1.75;
    const top = [0, 0.04, 0.82], lft = [0.2, -0.08, 0.8], rgt = [-0.2, -0.08, 0.8], bot = [0, -0.26, 0.82];
    const tip = [0, kind === 'owl' ? -0.34 : kind === 'vulture' ? -0.36 : -0.22, L];
    const hook = kind === 'beak' ? null : [0, kind === 'owl' ? -0.42 : -0.46, L * 0.94];
    const P = v => HC.P(...v);
    const up = hull([top, lft, rgt, tip, ...(hook ? [hook] : [])].map(P));
    const lo = hull([lft, rgt, bot, lerp3(tip, bot, 0.18)].map(P));
    if (kind === 'owl' && facing > 0) { // disco facial claro em volta dos olhos
      for (const s of [-1, 1]) { const e = HC.surf(s * 0.42, 0.02, 0.02); if (e.vis > 0.05) { const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, HC.W * 0.32); g.addColorStop(0, rgba(mix(S.skin, '#ffffff', 0.5), 0.7)); g.addColorStop(1, rgba(S.skin, 0)); ctx.fillStyle = g; ctx.fillRect(e.x - HC.W * 0.35, e.y - HC.W * 0.35, HC.W * 0.7, HC.W * 0.7); } }
    }
    paintCloth(S, c => { c.beginPath(); roundedPoly(c, lo, true); }, shade(col, -0.12), 'lacquer', boxOf(lo), { seed: 41 });
    paintCloth(S, c => { c.beginPath(); roundedPoly(c, up, true); }, col, 'lacquer', boxOf(up), { seed: 42 });
    if (Math.abs(HC.sin) > 0.2) { const a = P(lerp3(lft, rgt, 0.5)), b = P(lerp3(tip, bot, 0.2)); ctx.strokeStyle = rgba('#000', 0.5); ctx.lineWidth = S.px * 1.2; ctx.beginPath(); ctx.moveTo(a.x, a.y + HC.H * 0.05); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    return;
  }
  if (kind === 'rabbit') {
    const n = HC.surf(0, -0.16, 0.06);
    if (n.vis > 0.05) { ctx.fillStyle = '#d88a9a'; ctx.beginPath(); ctx.moveTo(n.x - HC.H * 0.045, n.y - HC.H * 0.02); ctx.lineTo(n.x + HC.H * 0.045, n.y - HC.H * 0.02); ctx.lineTo(n.x, n.y + HC.H * 0.03); ctx.closePath(); ctx.fill(); ctx.strokeStyle = rgba('#5a3a3a', 0.6); ctx.lineWidth = S.px * 1.2; ctx.beginPath(); ctx.moveTo(n.x, n.y + HC.H * 0.03); ctx.lineTo(n.x, n.y + HC.H * 0.08); ctx.stroke(); }
    return;
  }
  if (kind === 'fish') {
    const m = HC.surf(0, -0.32, 0.12);
    if (m.vis > 0.05) { ctx.fillStyle = shade(S.skin, -0.3); ctx.beginPath(); ctx.ellipse(m.x, m.y, HC.W * 0.2 * Math.max(0.3, Math.abs(HC.cos)), HC.H * 0.07, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#3a1a1a'; ctx.beginPath(); ctx.ellipse(m.x, m.y, HC.W * 0.12 * Math.max(0.3, Math.abs(HC.cos)), HC.H * 0.035, 0, 0, Math.PI * 2); ctx.fill(); }
    return;
  }
  if (kind === 'trunk') {
    const sw = S.hairSwing || 0;
    const pts = projH(S, HC, [[0, -0.05, 0.92, 0.17], [0, -0.45, 1.12, 0.14], [sw * 0.1, -0.85, 1.12, 0.11], [sw * 0.2, -1.15, 0.98, 0.08], [sw * 0.25, -1.28, 1.1, 0.06]]);
    cone(S, pts, col, { gloss: 0.15, rings: 3 });
    return;
  }
  if (kind === 'mandibles') {
    for (const s of [-1, 1]) cone(S, projH(S, HC, [[s * 0.26, -0.32, 0.82, 0.05], [s * 0.3, -0.48, 1.0, 0.035], [s * 0.1, -0.56, 1.12, 0.01]]), shade(S.skin, -0.3), { gloss: 0.6 });
  }
}
export function drawTusks(S, HC) {
  const kind = S.r.feat.tusks;
  if (none(kind)) return;
  const ctx = S.ctx;
  const snout = S.r.feat.snout;
  const zf = snout && !none(snout) ? 1.0 : 0.86;
  for (const s of [-1, 1]) {
    let pts;
    if (kind === 'fangs') pts = [[s * 0.1, -0.29, zf + 0.06, 0.016], [s * 0.095, -0.37, zf + 0.06, 0.002]];
    // V7 (46): presas saem da mandíbula inferior (lábio de baixo) e apontam para cima; antes subiam até a bochecha
    else if (kind === 'small') pts = [[s * 0.17, -0.4, zf, 0.03], [s * 0.2, -0.35, zf + 0.04, 0.018], [s * 0.21, -0.3, zf + 0.05, 0.004]];
    else pts = [[s * 0.18, -0.41, zf, 0.04], [s * 0.22, -0.33, zf + 0.06, 0.028], [s * 0.22, -0.25, zf + 0.09, 0.012], [s * 0.21, -0.22, zf + 0.09, 0.003]];
    const P = projH(S, HC, pts);
    if (HC.cos < -0.1 || P.some(p => !Number.isFinite(p.x))) continue;
    cone(S, P, '#efe6d0', { gloss: 0.6 });
  }
  void ctx;
}

// ---------------------------------------------------------------- brilho (olhos) — aasimar, genasi, forjado…
export function drawGlow(S, HC) {
  const c = S.r.feat.glow;
  if (!c || HC.cos < 0) return;
  const ctx = S.ctx;
  for (const s of [-1, 1]) {
    const e = HC.surf(s * 0.4, 0.0, 0.04);
    if (e.vis < 0.1) continue;
    const R = HC.W * 0.14;
    const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, R);
    g.addColorStop(0, rgba('#ffffff', 0.85)); g.addColorStop(0.3, rgba(c, 0.7)); g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(e.x, e.y, R, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------------------------------------------------------------- cabeça: chamado pelo pintor
/** Antes da cabeça: chifre/orelha do lado de longe (fica atrás do crânio). */
export function raceHeadBack(S, HC) {
  if (!S.r.feat) return;
  const far = HC.sin > 0 ? -1 : 1;
  if (Math.abs(HC.sin) > 0.15) { drawHorns(S, HC, far); drawTopEars(S, HC, far); }
}
/** Depois do cabelo (antes do chapéu): o resto dos chifres e orelhas. */
export function raceHeadFront(S, HC) {
  if (!S.r.feat) return;
  const far = HC.sin > 0 ? -1 : 1;
  if (Math.abs(HC.sin) > 0.15) { drawTopEars(S, HC, -far); drawHorns(S, HC, -far); }
  else { drawTopEars(S, HC, 0); drawHorns(S, HC, 0); }
}

// ---------------------------------------------------------------- cauda
const TAILS = {
  // [x, y, z, largura] no espaço do quadril (unidades do corpo); y para cima, z para trás negativo
  devil: [[0, 0, 0, 0.012], [0.01, -0.09, -0.09, 0.01], [0.04, -0.24, -0.16, 0.008], [0.08, -0.34, -0.28, 0.007], [0.1, -0.3, -0.42, 0.006]],
  reptile: [[0, 0.02, 0, 0.06], [0, -0.1, -0.12, 0.05], [0.01, -0.28, -0.28, 0.035], [0.03, -0.4, -0.46, 0.018], [0.05, -0.45, -0.62, 0.004]],
  cat: [[0, 0, 0, 0.016], [0, -0.1, -0.1, 0.015], [0.03, -0.18, -0.24, 0.014], [0.06, -0.06, -0.36, 0.013], [0.05, 0.1, -0.36, 0.011]],
  lion: [[0, 0, 0, 0.014], [0, -0.12, -0.1, 0.012], [0.03, -0.28, -0.22, 0.011], [0.05, -0.32, -0.36, 0.01]],
  wolf: [[0, 0, 0, 0.03], [0, -0.1, -0.12, 0.05], [0.02, -0.22, -0.22, 0.045], [0.03, -0.3, -0.26, 0.012]],
  cow: [[0, 0, 0, 0.012], [0, -0.14, -0.06, 0.01], [0.01, -0.32, -0.08, 0.009]],
  horse: [[0, 0, 0, 0.035], [0, -0.1, -0.1, 0.05], [0.01, -0.3, -0.16, 0.045], [0.02, -0.42, -0.17, 0.02]],
  rabbit: [[0, 0, 0, 0.035], [0, 0.01, -0.025, 0.03]],
  goat: [[0, 0, 0, 0.02], [0, 0.04, -0.05, 0.012]],
};
export function drawTail(S, phase) {
  const f = S.r.feat;
  const kind = f?.tail;
  const def = TAILS[kind];
  if (!def) return;
  const { J, pr } = S;
  const L8 = J.levels[8];
  const root = add3(L8.c, app(L8.R, [0, -0.012, -(L8.zb || 0.06) * 0.92]));
  const behind = pr(root).d < pr(L8.c).d;
  if ((phase === 'behind') !== behind) return;
  const sw = (S.hairSwing || 0) * 0.6 + (S.breath || 0) * 0.3;
  const scale = S.D.hm < 1.2 ? 1 : 1;
  const pts = def.map(([x, y, z, w], i) => { const t = i / (def.length - 1); const p = pr(add3(root, app(L8.R, [x + sw * 0.06 * t, y * scale, z * scale]))); return { x: p.x, y: p.y, d: p.d, w }; });
  const col = f.tailColor || (kind === 'horse' ? S.r.hair.color : kind === 'wolf' || kind === 'rabbit' ? mix(S.skin, f.patternColor || S.skin, 0.3) : S.skin);
  const tuft = kind === 'lion' || kind === 'cow' ? (S.r.hair.color || deepen(col, 0.5)) : null;
  if (kind === 'rabbit') { const p = pts[0]; const ctx = S.ctx; ctx.fillStyle = mix(col, '#ffffff', 0.5); ctx.beginPath(); ctx.arc(p.x, p.y, 0.035, 0, Math.PI * 2); ctx.fill(); outline(ctx, S, col, 0.8); return; }
  cone(S, pts, col, { gloss: kind === 'reptile' || kind === 'devil' ? 0.5 : 0.1, tuft });
  if (kind === 'devil') { // ponta em forma de pá
    const t = pts[pts.length - 1], b = pts[pts.length - 2];
    const dx = t.x - b.x, dy = t.y - b.y, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    const ctx = S.ctx; ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(t.x - uy * 0.025, t.y + ux * 0.025); ctx.lineTo(t.x + ux * 0.05, t.y + uy * 0.05); ctx.lineTo(t.x + uy * 0.025, t.y - ux * 0.025); ctx.lineTo(t.x - ux * 0.005, t.y - uy * 0.005); ctx.closePath(); ctx.fill(); outline(ctx, S, col, 0.9);
  }
  if ((kind === 'reptile' || kind === 'wolf') && !none(f.pattern) && S.detail > 0) {
    const ctx = S.ctx; ctx.save(); tubePath(ctx, pts.map(p => ({ x: p.x, y: p.y, l: p.w, r: p.w }))); ctx.clip();
    const b = boxOf(pts); skinPattern(S, ctx, { x0: b.x0 - 0.06, x1: b.x1 + 0.06, y0: b.y0 - 0.06, y1: b.y1 + 0.06 }); ctx.restore();
  }
}

// ---------------------------------------------------------------- casco (tortle)
export function drawShell(S, phase) {
  const col = S.r.feat?.shell;
  if (!col) return;
  const { J, pr } = S;
  const L3 = J.levels[3], L7 = J.levels[7];
  const fv = Math.cos(S.theta - J.yawAt[3]);
  const behind = fv > -0.1;
  if ((phase === 'behind') !== behind) return;
  const c = lerp3(L3.c, L7.c, 0.45);
  const R = L3.R;
  const zb = Math.max(L3.zb || 0.06, 0.06);
  const pts3 = [];
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; pts3.push(add3(c, app(R, [Math.cos(a) * S.D.SW * 1.15, Math.sin(a) * 0.2, -(zb + 0.02)]))); }
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; pts3.push(add3(c, app(R, [Math.cos(a) * S.D.SW * 0.7, Math.sin(a) * 0.12, -(zb + 0.1)]))); }
  const pts = hull(pts3.map(p => pr(p)));
  const ctr = pr(add3(c, app(R, [0, 0, -(zb + 0.12)])));
  paintCloth(S, cx => { cx.beginPath(); roundedPoly(cx, pts, true); }, col, 'lacquer', boxOf(pts), { seed: 51, after: cx => {
    if (fv > 0.2) return;
    cx.strokeStyle = rgba(deepen(col, 0.7), 0.6); cx.lineWidth = S.px * 1.6;
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; const p = pr(add3(c, app(R, [Math.cos(a) * S.D.SW * 0.5, Math.sin(a) * 0.09, -(zb + 0.11)]))); cx.beginPath(); cx.moveTo(ctr.x, ctr.y); cx.lineTo(p.x, p.y); cx.stroke(); cx.beginPath(); cx.arc(p.x, p.y, 0.025, 0, Math.PI * 2); cx.stroke(); }
    cx.beginPath(); cx.arc(ctr.x, ctr.y, 0.03, 0, Math.PI * 2); cx.stroke();
  } });
}

// ---------------------------------------------------------------- pernas de bode / ave e corpo de cavalo
/** Perna não humana (substitui pele/calça/sapato). true = tratada. */
export function drawRaceLeg(S, Lg) {
  const kind = S.r.feat?.legs;
  if (none(kind)) return false;
  const furC = kind === 'bird' ? '#c8a050' : S.r.feat.tailColor || mix(S.r.hair.color || S.skin, S.skin, 0.25);
  const smp = legSamples(S, Lg);
  if (kind === 'bird') {
    // coxa com penas/pele, canela fina e escamada, garras
    paintTube(S, tubeFrom(S, smp, 0, 0.55), S.skin, { skin: true, after: c => skinPattern(S, c, boxOf(smp.map(s => S.pr(s.p)))) });
    paintTube(S, tubeFrom(S, smp, 0.52, 1, 0, 0.45), furC, { k: 0.9 });
  } else {
    paintTube(S, tubeFrom(S, smp, 0, 1, 0.004, 1.08), furC, { after: c => { const t = tileFor('fur', furC, ''); const p = c.createPattern(t, 'repeat'); if (p && typeof DOMMatrix !== 'undefined') { try { p.setTransform(new DOMMatrix([0.07 / TILE, 0, 0, 0.07 / TILE, 0, 0])); c.fillStyle = p; const b = boxOf(smp.map(s => S.pr(s.p))); c.fillRect(b.x0 - 0.06, b.y0 - 0.06, b.x1 - b.x0 + 0.12, b.y1 - b.y0 + 0.12); } catch { } } } });
  }
  const ctx = S.ctx;
  const A = S.pr(Lg.A), toe = S.pr(Lg.toe), heel = S.pr(Lg.heel);
  if (kind === 'bird') {
    ctx.strokeStyle = '#2a2018'; ctx.lineWidth = 0.008;
    for (const k of [-0.5, 0, 0.5]) { const t = S.pr(add3(Lg.ball, app(Lg.Rt, [k * S.D.footW, 0, S.D.footL * 0.3]))); ctx.beginPath(); ctx.moveTo(A.x, A.y + 0.02); ctx.lineTo(t.x, t.y); ctx.stroke(); }
    return true;
  }
  // casco
  const hw = S.D.ankleW * 1.25;
  const hoof = hull([{ x: A.x - hw, y: A.y }, { x: A.x + hw, y: A.y }, { x: heel.x, y: heel.y + 0.004 }, { x: toe.x, y: toe.y + 0.004 }, { x: (heel.x + toe.x) / 2 - hw * 0.8, y: Math.max(heel.y, toe.y) + 0.006 }, { x: (heel.x + toe.x) / 2 + hw * 0.8, y: Math.max(heel.y, toe.y) + 0.006 }]);
  paintCloth(S, c => { c.beginPath(); roundedPoly(c, hoof, true); }, '#2a201a', 'lacquer', boxOf(hoof), { seed: 61 });
  return true;
}
/** Corpo de cavalo (centauro): barril e patas traseiras atrás da pelve. */
export function drawHorseBody(S, phase) {
  if (S.r.feat?.legs !== 'horse') return;
  const { J, pr, D } = S;
  const L8 = J.levels[8];
  const R = J.Rp;
  const c = add3(L8.c, app(R, [0, -0.04, -0.34]));
  const behind = pr(c).d < pr(L8.c).d + 0.02;
  if ((phase === 'behind') !== behind) return;
  const col = S.r.feat.tailColor || mix(S.r.hair.color || '#6e4a2a', '#7a5233', 0.5);
  const len = 0.34, rad = 0.13 + D.fa * 0.03;
  const pts3 = [];
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; for (const z of [-len, -len * 0.5, 0, len * 0.5, len]) { const k = Math.sqrt(Math.max(0, 1 - (z / (len * 1.05)) ** 2)); pts3.push(add3(c, app(R, [Math.cos(a) * rad * 0.95 * k, Math.sin(a) * rad * k, z]))); } }
  // patas traseiras (seguem o balanço das pernas da frente, em contrafase)
  const legs = [];
  for (const s of [-1, 1]) {
    const Lg = s > 0 ? J.legL : J.legR;
    const sw = (Lg.K[2] - Lg.H[2]) * -0.8;
    const top = add3(c, app(R, [s * rad * 0.55, -rad * 0.4, -len * 0.75]));
    const knee = [top[0], Math.max(0.2, top[1] - 0.2), top[2] - 0.04 + sw];
    const foot = [top[0], 0.03, top[2] + sw * 1.4];
    legs.push([top, knee, foot]);
  }
  const ctx = S.ctx;
  for (const [a, b, f] of legs) {
    const P = [a, b, f].map(p => pr(p));
    cone(S, [{ x: P[0].x, y: P[0].y, w: 0.05 }, { x: P[1].x, y: P[1].y, w: 0.032 }, { x: P[2].x, y: P[2].y, w: 0.022 }], shade(col, -0.08), { gloss: 0.1 });
    ctx.fillStyle = '#2a201a'; ctx.beginPath(); ctx.ellipse(P[2].x, P[2].y, 0.026, 0.016, 0, 0, Math.PI * 2); ctx.fill();
  }
  const hullPts = hull(pts3.map(p => pr(p)));
  paintCloth(S, cx => { cx.beginPath(); roundedPoly(cx, hullPts, true); }, col, 'fur', boxOf(hullPts), { seed: 71 });
}

// ---------------------------------------------------------------- asas de fada (costas)
export function drawFairyWings(S, col) {
  const { J } = S;
  const L2 = J.levels[2];
  const ctx = S.ctx;
  for (const s of [-1, 1]) {
    const root = add3(L2.c, app(L2.R, [s * 0.03, -0.04, -(L2.zb + 0.02)]));
    for (const [sp, up, len] of [[0.34, 0.22, 1], [0.24, -0.16, 0.7]]) {
      const pts3 = [[0, 0, 0], [s * sp * 0.4, up * 0.9 + 0.04, -0.05], [s * sp, up, -0.08], [s * sp * 0.9, up * 0.4, -0.08], [s * sp * 0.3, up * 0.15 - 0.02, -0.03]].map(v => S.pr(add3(root, app(L2.R, v.map(x => x * len)))));
      ctx.beginPath(); roundedPoly(ctx, pts3, true);
      const b = boxOf(pts3);
      const g = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1);
      g.addColorStop(0, rgba(col, 0.92)); g.addColorStop(1, rgba(mix(col, '#ffffff', 0.5), 0.8));
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = rgba(deepen(col, 0.5), 0.7); ctx.lineWidth = S.px * 1.2; ctx.stroke();
      for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(pts3[0].x, pts3[0].y); ctx.lineTo(pts3[k].x, pts3[k].y); ctx.stroke(); }
    }
  }
}
void clamp; void lum;
