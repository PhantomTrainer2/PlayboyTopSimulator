// V9 (4.1, P5a passo 1): KIT DE PEÇAS DE PLANTA — folha em faixa com vinco, haste torta, fronde, raminhos, vaso/canteiro florido,
// cabeça (repolho, alface, acelga, capítulo, botão), musgo e tronco com costelas. Nada de esfera, caixa, cone ou cilindro do three:
// tudo é faixa curva ou tubo torto montado aqui, com cor por vértice.
//
// USO (materiais de cor por vértice que o jogo já tem — nenhum programa novo):
//   const g = plantGeometry('minha-chave', out => { leafStrip(out, {...}); stem(out, {...}); });   // cache pela chave
//   M(parent, g, vcol(0.9, 0));                                                                   // kit3d
// A geometria sai NÃO indexada com exatamente position/normal/uv/color (funde com as peças de kit3d.colored via mergeStatic).
// NÃO passe estas peças pelo add() do colored(): ele troca a cor por vértice por uma cor só.
//
// `out` = newOut() = { pos, col, nor, idx } (o mesmo formato do bakeFlower) + uv (esparso) + extra (atributos a mais).
// Cores: '#rrggbb' (convertidas para linear) ou [r, g, b] já linear. Ângulos em radianos; `yaw` = azimute no plano xz
// (0 = +X, π/2 = +Z), `el` = elevação (π/2 = para cima). `both: true` (padrão) duplica a face (vcol é FrontSide); use
// `both: false` com material DoubleSide (palha, pano) para não dobrar os triângulos.
//
// Assinaturas (todas `(out, opts)`; devolvem o que está descrito):
//   leafStrip  { base, yaw, el=0.8, len, width, droop=0.9, fold=0.25, segs=4, cols=3, color, tip?, vein?, twist=0, wave=0,
//                dark=0.35, profile?, both }                                → { tip: [x,y,z], mid: [x,y,z] }
//   stem       { pts: [[x,y,z]…], r0, r1=r0·0.6, sides=4, color, tip?, cap=false, jag=0, knots=0, smooth=0 (reamostra a
//                curva em N trechos), flare=0 (engrossa o pé) } → { end }
//   blades     { at, n, len: [a,b], width, el: [a,b], droop, color(s), spread=0, yaw?, arc?, segs=3, cols=2, both, seed }
//   frond      { base, yaw, el=1, len, droop=1.4, pairs=12, leaf, leafW, color, tip?, rachis?, sweep=0.55, both } → { tip }
//   twigCluster{ at, r, n=6, leaves=5, leafLen, leafW, color(s), twig?, up=0.5, both, seed }
//   flowerPot  { at=[0,0,0], shape='round'|'box', r=0.18, w, d, h=0.2, pot='#a85a38'|null, soil=true,
//                plants: [{ sp: id de floraArchetypes.SPECIES, color?, n=1, scale=1, r? }], trail=0, leaf?, both, seed }
//   heads      { at, kind='cabbage'|'lettuce'|'hakusai'|'capitulum'|'bud', r, color?, heart?, seed, both; capitulum: bracts, petals, rings }
//   mossPatch  { at, normal=[0,1,0], rx, rz=rx, n, color(s), h=0.025, mat=true, seed }
//   ribbed     { pts, r, r1=r, ribs=12, depth=0.18, color, ridge?, segs=1 (anéis por trecho), cap=true, spines: { every=1,
//                len, color }?, both }
//   curve(pts, n) → polilinha suavizada (Catmull-Rom) para stem/ribbed.
import * as THREE from 'three';
import { geo } from './kit3d.js';
import { SPECIES, SPECIES_INDEX, bakeFlower } from './floraArchetypes.js';

const TAU = Math.PI * 2;
export function prng(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- cores e vetores
const _cache = new Map(), _col = new THREE.Color();
export function rgb(c) {
  if (Array.isArray(c)) return c;
  let v = _cache.get(c);
  if (!v) { _col.set(c); v = [_col.r, _col.g, _col.b]; _cache.set(c, v); }
  return v;
}
export const shade = (c, k) => { const v = rgb(c); return [Math.min(1, v[0] * k), Math.min(1, v[1] * k), Math.min(1, v[2] * k)]; };
export const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]; };
const pick = (c, r) => (Array.isArray(c) && typeof c[0] !== 'number') ? c[Math.min(c.length - 1, (r * c.length) | 0)] : c;
/** ±8% de brilho por planta/folha. */
const jit = (c, r) => shade(c, 0.92 + 0.16 * r);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vec = { sub, add, cross, norm, dot };

// ---------------------------------------------------------------- acumulador
/** extra = { nome: itemSize } — atributos a mais (valem os de out.tag no momento de cada vértice; função (p, i) ou vetor). */
export function newOut(extra = null) {
  const out = { pos: [], col: [], nor: [], idx: [], uv: [], extra: null, tag: {}, tris: 0 };
  if (extra) { out.extra = {}; for (const k of Object.keys(extra)) out.extra[k] = { size: extra[k], data: [] }; }
  return out;
}

/** Acrescenta um vértice (com os atributos a mais de out.tag). Devolve o índice. */
export function vertex(out, p, n, c, uv = null) {
  const i = out.pos.length / 3;
  out.pos.push(p[0], p[1], p[2]); out.nor.push(n[0], n[1], n[2]); out.col.push(c[0], c[1], c[2]);
  if (uv) { out.uv[i * 2] = uv[0]; out.uv[i * 2 + 1] = uv[1]; }
  if (out.extra) for (const k in out.extra) {
    const e = out.extra[k], t = out.tag[k];
    if (t === undefined) continue;
    const v = typeof t === 'function' ? t(p) : t;
    if (e.size === 1) e.data[i] = typeof v === 'number' ? v : v[0];
    else for (let j = 0; j < e.size; j++) e.data[i * e.size + j] = v[j] || 0;
  }
  return i;
}

/**
 * Pedaço de superfície: P = pontos, T = [[a,b,c]…] (mesma orientação), C = cor única ou por ponto. Normais suaves pelo pedaço;
 * up = [x,y,z] orienta a normal para aquele lado; both duplica a face; uv = [[u,v]…] por ponto.
 */
export function patch(out, P, T, C, { both = false, up = null, uv = null } = {}) {
  const N = P.map(() => [0, 0, 0]);
  for (const [a, b, c] of T) {
    const n = cross(sub(P[b], P[a]), sub(P[c], P[a]));
    for (const q of [a, b, c]) { N[q][0] += n[0]; N[q][1] += n[1]; N[q][2] += n[2]; }
  }
  let flip = 1;
  if (up) { let s = 0; for (const n of N) s += dot(n, up); if (s < 0) flip = -1; }
  const single = typeof C === 'string' || typeof C[0] === 'number', one = single ? rgb(C) : null;
  const ids = P.map((p, i) => vertex(out, p, norm([N[i][0] * flip, N[i][1] * flip, N[i][2] * flip]), single ? one : rgb(C[i]), uv?.[i]));
  for (const [a, b, c] of T) {
    if (flip > 0) out.idx.push(ids[a], ids[b], ids[c]); else out.idx.push(ids[a], ids[c], ids[b]);
    if (both) { if (flip > 0) out.idx.push(ids[a], ids[c], ids[b]); else out.idx.push(ids[a], ids[b], ids[c]); }
  }
  return ids;
}

/**
 * Superfície em grade: rows[i] = lista de pontos (mesmo comprimento em todas); colors[i][j] ou cor única. closed = fecha em volta.
 * V9 (F4-P5c): LADO DA FACE = cross(dj, di), com dj = passo dentro do anel (j → j+1) e di = passo entre anéis (i → i+1).
 * Com os anéis subindo (+y), um anel que gira de +x para +z (x = cos a, z = sin a) sai com a normal PARA DENTRO; para fora, gire
 * de +x para -z (z = -sin a) ou monte o anel nos eixos de frames(), na ordem (a, b), como faz o ribbed(). `up` corrige a peça
 * inteira para um lado só (superfícies abertas). O comportamento não muda: várias peças já contam com esta ordem.
 */
export function grid(out, rows, colors, { closed = false, both = false, up = null, uvs = null } = {}) {
  const n = rows[0].length, P = [], C = [], U = [], T = [];
  for (let i = 0; i < rows.length; i++) for (let j = 0; j < n; j++) { P.push(rows[i][j]); C.push(Array.isArray(colors[0]) ? colors[i][j] : colors); if (uvs) U.push(uvs[i][j]); }
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < (closed ? n : n - 1); j++) {
    const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n;
    T.push([a, b, c], [b, d, c]);
  }
  return patch(out, P, T, C, { both, up, uv: uvs ? U : null });
}

// ---------------------------------------------------------------- folha em faixa com vinco central
const widthAt = s => s <= 0 || s >= 1 ? 0 : s < 0.4 ? Math.pow(Math.sin((s / 0.4) * Math.PI / 2), 0.8) : Math.pow(Math.cos(((s - 0.4) / 0.6) * Math.PI / 2), 0.85);
export function leafStrip(out, o) {
  const { base = [0, 0, 0], yaw = 0, el = 0.8, len = 0.3, width = 0.06, droop = 0.9, fold = 0.25, segs = 4, cols = 3, twist = 0, wave = 0, dark = 0.35, both = true } = o;
  const color = rgb(o.color || '#4f8a32'), tipC = o.tip ? rgb(o.tip) : color, vein = o.vein ? rgb(o.vein) : shade(color, 1.22);
  const prof = o.profile || widthAt;
  const spine = [base.slice()];
  let p = base.slice();
  for (let i = 0; i < segs; i++) {
    const e = el - droop * ((i + 0.5) / segs);
    p = add(p, [Math.cos(e) * Math.cos(yaw), Math.sin(e), Math.cos(e) * Math.sin(yaw)], len / segs);
    spine.push(p.slice());
  }
  const P = [], C = [], T = [], rows = [];
  for (let i = 0; i <= segs; i++) {
    const s = i / segs, w = prof(s) * width / 2;
    const tg = norm(sub(spine[Math.min(segs, i + 1)], spine[Math.max(0, i - 1)]));
    let side = norm([-Math.sin(yaw), 0, Math.cos(yaw)]);
    let nrm = norm(cross(side, tg)); if (nrm[1] < 0) nrm = [-nrm[0], -nrm[1], -nrm[2]];
    if (twist) { const a = twist * s; side = norm(add([side[0] * Math.cos(a), side[1] * Math.cos(a), side[2] * Math.cos(a)], nrm, Math.sin(a))); nrm = norm(cross(side, tg)); if (nrm[1] < 0) nrm = [-nrm[0], -nrm[1], -nrm[2]]; }
    const k = 1 - dark * Math.max(0, 1 - s * 2);
    const edge = mix(shade(color, k), tipC, Math.max(0, s - 0.4) / 0.6), mid = mix(shade(vein, k), tipC, Math.max(0, s - 0.55) / 0.45);
    const push = (q, c) => { P.push(q); C.push(c); return P.length - 1; };
    if (w < 1e-6) rows.push([push(spine[i], edge)]);
    else {
      const rip = wave ? Math.sin(s * 17 + yaw * 5) * wave * w : 0;
      const L = add(spine[i], side, -w), R = add(spine[i], side, w);
      if (cols === 3) rows.push([push(add(L, nrm, rip), edge), push(add(spine[i], nrm, -fold * w), mid), push(add(R, nrm, -rip), edge)]);
      else rows.push([push(L, edge), push(R, edge)]);
    }
  }
  for (let i = 0; i < segs; i++) {
    const a = rows[i], b = rows[i + 1];
    if (a.length === 1 && b.length === 1) continue;
    if (a.length === 1) { for (let j = 0; j + 1 < b.length; j++) T.push([a[0], b[j + 1], b[j]]); }
    else if (b.length === 1) { for (let j = 0; j + 1 < a.length; j++) T.push([a[j], a[j + 1], b[0]]); }
    else for (let j = 0; j + 1 < a.length; j++) T.push([a[j], a[j + 1], b[j]], [a[j + 1], b[j + 1], b[j]]);
  }
  patch(out, P, T, C, { both, up: [0, 1, 0] });
  return { tip: spine[segs], mid: spine[segs >> 1] };
}

// ---------------------------------------------------------------- haste / tronco torto (tubo afunilado)
export function curve(pts, n = 8) {
  if (pts.length < 3) return pts.length === 2 ? Array.from({ length: n + 1 }, (_, i) => add(pts[0], sub(pts[1], pts[0]), i / n)) : pts.slice();
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])), false, 'catmullrom', 0.5);
  return c.getPoints(n).map(v => [v.x, v.y, v.z]);
}
/** Quadro de transporte paralelo ao longo de uma polilinha: [{ t, a, b }]. */
export function frames(pts) {
  const out = [];
  let a = null;
  for (let i = 0; i < pts.length; i++) {
    const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
    if (!a) a = norm(cross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t));
    else a = norm(add(a, t, -dot(a, t)));
    out.push({ t, a, b: norm(cross(t, a)) });
  }
  return out;
}
export function stem(out, o) {
  const { r0 = 0.01, sides = 4, cap = false, jag = 0, knots = 0, flare = 0 } = o;
  const pts = o.smooth ? curve(o.pts, o.smooth) : o.pts;
  const r1 = o.r1 ?? r0 * 0.6, color = rgb(o.color || '#5f7a34'), tipC = o.tip ? rgb(o.tip) : color;
  const F = frames(pts), rows = [], C = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const s = n > 1 ? i / (n - 1) : 0, bump = knots && i > 0 && i < n - 1 && i % knots === 0 ? 1.14 : 1;
    const r = (r0 + (r1 - r0) * s) * bump * (1 + flare * Math.max(0, 1 - s / 0.18) ** 2), row = [], cr = [];
    for (let j = 0; j < sides; j++) {
      const g = j / sides * TAU, d = add([F[i].a[0] * Math.cos(g), F[i].a[1] * Math.cos(g), F[i].a[2] * Math.cos(g)], F[i].b, Math.sin(g));
      let q = add(pts[i], d, r * (1 + (((j * 7 + i * 3) % 5) - 2) * 0.012));
      if (jag && i === n - 1) q = add(q, F[i].t, jag * (((j * 5) % 4) / 3 - 0.3));      // topo lascado
      row.push(q); cr.push(shade(mix(color, tipC, s), 0.95 + 0.1 * (((j + i * 2) % 3) / 2)));
    }
    rows.push(row); C.push(cr);
  }
  // face para fora: a normal do transporte aponta radial quando a grade segue (a, b)
  const P = [], T = [], CC = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) { P.push(rows[i][j]); CC.push(C[i][j]); }
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < sides; j++) {
    const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
    T.push([a, b, c], [b, d, c]);
  }
  patch(out, P, T, CC);
  if (cap) {
    const e = n - 1, mid = add(pts[e], F[e].t, jag * 0.35);
    const Q = [mid, ...rows[e]], Tc = [];
    for (let j = 0; j < sides; j++) Tc.push([0, 1 + j, 1 + (j + 1) % sides]);
    patch(out, Q, Tc, shade(tipC, 0.7), { up: F[e].t });
  }
  return { end: pts[n - 1] };
}

// ---------------------------------------------------------------- tufo de lâminas (capim, palha, grama)
export function blades(out, o) {
  const { at = [0, 0, 0], n = 8, len = [0.2, 0.35], width = 0.012, el = [0.9, 1.45], droop = 0.6, spread = 0, segs = 3, cols = 2, both = true, seed = 1 } = o;
  const R = prng(seed), colors = o.colors || o.color || '#6a7a3a';
  for (let i = 0; i < n; i++) {
    const yaw = o.yaw !== undefined ? o.yaw + (R() - 0.5) * (o.arc ?? TAU) : i / n * TAU + (R() - 0.5) * 1.1;
    const a = R() * TAU, r = Math.sqrt(R()) * spread;
    leafStrip(out, {
      base: add(at, [Math.cos(a) * r, 0, Math.sin(a) * r]), yaw, el: el[0] + (el[1] - el[0]) * R(), len: len[0] + (len[1] - len[0]) * R(),
      width: width * (0.8 + 0.4 * R()), droop: droop * (0.5 + R()), fold: 0.3, segs, cols, both, twist: (R() - 0.5) * 1.6,
      color: jit(pick(colors, R()), R()), tip: o.tip, dark: o.dark ?? 0.3, profile: s => s >= 1 ? 0 : s <= 0 ? 0.6 : 1 - s * s * 0.6,
    });
  }
}

// ---------------------------------------------------------------- fronde (samambaia, palmeira)
export function frond(out, o) {
  const { base = [0, 0, 0], yaw = 0, el = 1.0, len = 0.5, droop = 1.4, pairs = 12, sweep = 0.55, both = true } = o;
  const leaf = o.leaf ?? len * 0.2, leafW = o.leafW ?? leaf * 0.32, color = rgb(o.color || '#4a8030'), tipC = o.tip ? rgb(o.tip) : shade(color, 1.2);
  const segs = 6, pts = [base.slice()];
  let p = base.slice();
  for (let i = 0; i < segs; i++) { const e = el - droop * Math.pow((i + 0.5) / segs, 1.4); p = add(p, [Math.cos(e) * Math.cos(yaw), Math.sin(e), Math.cos(e) * Math.sin(yaw)], len / segs); pts.push(p.slice()); }
  stem(out, { pts, r0: len * 0.014, r1: len * 0.003, sides: 3, color: o.rachis || shade(color, 0.75) });
  const side = [-Math.sin(yaw), 0, Math.cos(yaw)];
  const at = s => { const f = s * segs, i = Math.min(segs - 1, f | 0), t = f - i; return { p: add(pts[i], sub(pts[i + 1], pts[i]), t), t: norm(sub(pts[i + 1], pts[i])) }; };
  for (let k = 0; k < pairs; k++) {
    const s = 0.1 + 0.88 * (k / pairs), q = at(s), size = (1 - s * 0.72) * (k === 0 ? 0.8 : 1);
    for (const sd of [-1, 1]) {
      const d = norm(add(add([side[0] * sd, 0, side[2] * sd], q.t, sweep), [0, -1, 0], 0.18));
      const l = leaf * size, w = leafW * size, m = add(q.p, d, l * 0.45), wx = norm(cross(d, norm(cross(side, q.t))));
      const c = mix(color, tipC, s), P = [q.p, add(m, wx, -w / 2), add(m, wx, w / 2), add(q.p, d, l)];
      P[1][1] += w * 0.12; P[2][1] += w * 0.12;
      patch(out, P, [[0, 2, 1], [1, 2, 3]], [shade(c, 0.7), c, c, shade(c, 1.1)], { both, up: [0, 1, 0] });
    }
  }
  const tipQ = at(1);
  leafStrip(out, { base: tipQ.p, yaw, el: Math.asin(Math.max(-1, Math.min(1, tipQ.t[1]))), len: leaf * 0.45, width: leafW * 0.7, droop: 0.2, segs: 2, color: tipC, both, dark: 0 });
  return { tip: tipQ.p };
}

// ---------------------------------------------------------------- folha oval pequena (buxo, muda)
export function ovalLeaf(out, { base, dir, up = [0, 1, 0], len = 0.05, width = 0.028, color, both = true }) {
  const d = norm(dir), sd = norm(cross(d, up)), nr = norm(cross(sd, d)), c = rgb(color);
  const at = (t, w, dz) => add(add(add(base, d, len * t), sd, width * w), nr, len * dz);
  const P = [base, at(0.34, -0.5, 0.05), at(0.34, 0.5, 0.05), at(0.74, -0.38, 0.03), at(0.74, 0.38, 0.03), at(1, 0, -0.06)];
  patch(out, P, [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5]], [shade(c, 0.66), c, c, shade(c, 1.08), shade(c, 1.08), shade(c, 1.15)], { both, up: nr[1] < 0 ? [-nr[0], -nr[1], -nr[2]] : nr });
}

// ---------------------------------------------------------------- raminhos com folhas (sebe, bonsai, arbusto)
export function twigCluster(out, o) {
  const { at = [0, 0, 0], r = 0.12, n = 6, leaves = 5, up = 0.5, both = true, seed = 1 } = o;
  const leafLen = o.leafLen ?? r * 0.45, leafW = o.leafW ?? leafLen * 0.58, R = prng(seed), colors = o.colors || o.color || '#3a6b30';
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + (R() - 0.5) * 1.4, e = -0.35 + R() * 1.4 + up * 0.6;
    const d = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
    const l = r * (0.7 + R() * 0.45), end = add(at, d, l), mid = add(add(at, d, l * 0.5), [R() - 0.5, R() - 0.5, R() - 0.5], r * 0.18);
    stem(out, { pts: [at, mid, end], r0: r * 0.035, r1: r * 0.012, sides: 3, color: o.twig || '#4a3a24' });
    for (let k = 0; k < leaves; k++) {
      const t = k === leaves - 1 ? 1 : 0.3 + 0.7 * (k / leaves);
      const q = t < 0.5 ? add(at, sub(mid, at), t * 2) : add(mid, sub(end, mid), (t - 0.5) * 2);
      const la = a + (k % 2 ? 1 : -1) * (0.7 + R() * 0.8), le = e * 0.5 + (R() - 0.35) * 0.9;
      ovalLeaf(out, { base: q, dir: k === leaves - 1 ? d : [Math.cos(le) * Math.cos(la), Math.sin(le), Math.cos(le) * Math.sin(la)], len: leafLen * (0.8 + R() * 0.4), width: leafW, color: jit(pick(colors, R()), R()), both });
    }
  }
}

// ---------------------------------------------------------------- vaso / canteiro florido (flores do bakeFlower)
export function flowerPot(out, o) {
  const { at = [0, 0, 0], shape = 'round', r = 0.18, h = 0.2, soil = true, plants = [], trail = 0, both = true, seed = 1 } = o;
  const w = o.w ?? r * 2, d = o.d ?? r * 2, pot = o.pot === undefined ? '#a85a38' : o.pot, R = prng(seed);
  const box = shape === 'box', N = box ? 16 : 14;
  /** contorno no ângulo/passo j, com folga k (1 = boca) */
  const rim = (j, k, y) => {
    const a = j / N * TAU;
    let x, z;
    if (box) { const c = Math.cos(a), s = Math.sin(a), m = Math.max(Math.abs(c), Math.abs(s)); x = c / m * w / 2 * k; z = s / m * d / 2 * k; }
    else { x = Math.cos(a) * r * k; z = Math.sin(a) * r * k; }
    return [at[0] + x, at[1] + y, at[2] + z];
  };
  if (pot) {
    const base = rgb(pot);
    // perfil de barro/madeira: pé, barriga, gargalo e aba (levemente irregular)
    const prof = [[0.72, 0], [0.8, 0.06], [0.95, 0.55], [1.0, 0.82], [1.13, 0.86], [1.14, 1.0], [0.96, 1.02], [0.92, 0.9]];
    const rows = prof.map(([k, y], i) => Array.from({ length: N }, (_, j) => rim(j, k * (1 + (((j * 13 + i * 5 + seed) % 7) - 3) * 0.006), y * h)));
    const cols = prof.map(([, y], i) => Array.from({ length: N }, (_, j) => shade(base, (i >= 6 ? 0.6 : 0.78 + 0.26 * y) * (0.94 + 0.12 * (((j * 3 + i) % 5) / 4)))));
    // a grade anda no sentido +ângulo e para cima: a normal sai para fora com (c, b, a)
    const P = [], C = [], T = [];
    for (let i = 0; i < rows.length; i++) for (let j = 0; j < N; j++) { P.push(rows[i][j]); C.push(cols[i][j]); }
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < N; j++) {
      const a = i * N + j, b = i * N + (j + 1) % N, c = a + N, e = b + N;
      T.push([a, c, b], [b, c, e]);
    }
    patch(out, P, T, C);
  }
  const top = pot ? h * 0.9 : h;
  if (soil) {
    const mid = [at[0] + (R() - 0.5) * 0.02, at[1] + top + Math.min(w, d) * 0.07, at[2] + (R() - 0.5) * 0.02];
    const inner = Array.from({ length: N }, (_, j) => rim(j, 0.56, top + Math.min(w, d) * 0.04 * (0.4 + R())));
    const outer = Array.from({ length: N }, (_, j) => rim(j, pot ? 0.93 : 0.97, top - 0.005));
    const P = [mid, ...inner, ...outer], C = [shade('#3a2a1c', 1.1), ...inner.map(() => shade('#3a2a1c', 0.8 + R() * 0.5)), ...outer.map(() => shade('#3a2a1c', 0.7))], T = [];
    for (let j = 0; j < N; j++) { const k = (j + 1) % N; T.push([0, 1 + k, 1 + j], [1 + j, 1 + k, 1 + N + j], [1 + k, 1 + N + k, 1 + N + j]); }
    patch(out, P, T, C, { up: [0, 1, 0] });
    // torrões
    const nc = Math.min(18, Math.round((w * d) * 60));
    for (let i = 0; i < nc; i++) {
      const cx = at[0] + (R() - 0.5) * w * 0.72, cz = at[2] + (R() - 0.5) * d * 0.72, s = 0.012 + R() * 0.012, y = at[1] + top + 0.008;
      const P2 = [[cx, y + s, cz], [cx + s, y, cz + s * 0.3], [cx - s * 0.6, y, cz + s], [cx - s * 0.5, y, cz - s]];
      patch(out, P2, [[0, 2, 1], [0, 3, 2], [0, 1, 3]], [shade('#5a4028', 1.15), rgb('#3a2a1c'), rgb('#3a2a1c'), rgb('#3a2a1c')], { up: [0, 1, 0] });
    }
  }
  let pi = 0;
  for (const pl of plants) {
    const sp = SPECIES[SPECIES_INDEX[pl.sp] ?? 0], n = pl.n ?? 1;
    for (let i = 0; i < n; i++, pi++) {
      const rr = pl.r ?? 0.62, x = at[0] + (R() - 0.5) * w * rr, z = at[2] + (R() - 0.5) * d * rr;
      const tint = rgb(pl.color || sp.colors[pi % sp.colors.length]);
      const before = out.pos.length / 3;
      bakeFlower(out, sp, tint, x, at[1] + top, z, R() * TAU, (pl.scale ?? 1) * (0.85 + R() * 0.3));
      if (out.extra) for (let q = before; q < out.pos.length / 3; q++) for (const k in out.extra) { const e = out.extra[k], t = out.tag[k]; if (t === undefined) continue; const v = typeof t === 'function' ? t([out.pos[q * 3], out.pos[q * 3 + 1], out.pos[q * 3 + 2]]) : t; if (e.size === 1) e.data[q] = typeof v === 'number' ? v : v[0]; else for (let j = 0; j < e.size; j++) e.data[q * e.size + j] = v[j] || 0; }
    }
  }
  // folhagem de base e pendente sobre a borda
  for (let i = 0; i < trail; i++) {
    const j = (i / trail) * N + R(), q = rim(j, pot ? 0.88 : 0.9, top), yaw = Math.atan2(q[2] - at[2], q[0] - at[0]) + (R() - 0.5) * 0.7;
    leafStrip(out, { base: q, yaw, el: 0.5 + R() * 0.7, len: Math.min(w, d) * (0.3 + R() * 0.3) + 0.04, width: 0.035 + R() * 0.02, droop: 1.8 + R() * 0.9, segs: 4, cols: 2, color: jit(o.leaf || '#4a8030', R()), both });
  }
}

// ---------------------------------------------------------------- cabeças: repolho, alface, acelga, capítulo, botão
export function heads(out, o) {
  const { kind = 'cabbage', r = 0.22, seed = 1, both = true } = o, R = prng(seed);
  let at = o.at || [0, 0, 0];
  if (kind === 'capitulum') {
    const col = rgb(o.color || '#7a4a9a'), heart = rgb(o.heart || '#4a6a2c');
    const nb = o.bracts ?? 9, np = o.petals ?? 12, rings = o.rings ?? 2;
    for (let i = 0; i < nb; i++) leafStrip(out, { base: at, yaw: i / nb * TAU, el: 0.35 + R() * 0.3, len: r * 0.9, width: r * 0.32, droop: -0.5, segs: 3, cols: 2, color: heart, both });
    for (let ring = 0; ring < rings; ring++) for (let i = 0; i < np; i++) leafStrip(out, { base: add(at, [0, r * 0.35, 0]), yaw: i / np * TAU + ring * 0.26, el: 0.95 + ring * 0.4 + (R() - 0.5) * 0.25, len: r * (0.82 - ring * 0.16), width: r * 0.17, droop: 0.3 - ring * 0.3, segs: 2, cols: 2, color: jit(col, R()), tip: shade(col, 1.35), both, dark: 0.15 });
    return;
  }
  if (kind === 'bud') {
    const col = rgb(o.color || '#5f8f3a');
    for (let i = 0; i < 6; i++) leafStrip(out, { base: at, yaw: i / 6 * TAU + (i % 2) * 0.3, el: 0.7 + (i % 2) * 0.1, len: r * 1.7, width: r * 1.05, droop: -1.55, fold: 0.4, segs: 4, color: jit(col, R()), tip: o.heart || shade(col, 1.3), both });
    // sépalas abertas na base: o botão fechado não vira uma bolinha lisa
    for (let i = 0; i < 4; i++) leafStrip(out, { base: at, yaw: i / 4 * TAU + 0.4, el: 0.12 + R() * 0.2, len: r * (1.25 + R() * 0.35), width: r * 0.55, droop: 0.7, fold: 0.3, segs: 2, color: shade(col, 0.82), tip: shade(col, 1.15), both });
    return;
  }
  const hak = kind === 'hakusai', let_ = kind === 'lettuce';
  const col = rgb(o.color || (hak ? '#8fb85a' : let_ ? '#6aa83c' : '#57905a')), heart = rgb(o.heart || (hak ? '#eef0c4' : let_ ? '#d6e89a' : '#d5e4ae'));
  const rib = rgb(hak ? '#f6f5e6' : let_ ? '#e4f0b8' : '#e2eec6');
  at = add(at, [let_ ? -r * 0.025 : 0, 0, hak ? r * 0.045 : 0]);   // acerta a caixa de sempre de cada cabeça
  const rows = let_ ? 5 : 6, center = add(at, [0, r * 0.3, 0]);
  // folhas abertas (as duas faces: cada uma com a sua normal)
  const no = let_ ? 6 : hak ? 4 : 6;
  for (let i = 0; i < no; i++) cupLeaf(out, {
    base: add(at, [0, r * 0.08, 0]), yaw: i / no * TAU + R() * 0.45, el: (hak ? 1.0 : let_ ? 0.72 : 0.5) + R() * 0.22,
    len: r * (hak ? 1.5 : let_ ? 1.3 : 1.2) * (0.85 + R() * 0.3), width: r * (hak ? 1.05 : let_ ? 1.3 : 1.35),
    droop: hak ? 0.55 : 0.3 + R() * 0.35, cup: hak ? 0.42 : let_ ? 0.28 : 0.34, wave: let_ ? 0.24 : hak ? 0.16 : 0.13, phase: R() * TAU,
    inner: mix(col, heart, hak ? 0.75 : 0.5), outer: jit(col, R()), rib, rows: hak ? rows : 5, both, center,
  });
  // folhas do miolo: enrolam para dentro e formam a cabeça (só a face de fora aparece)
  const ni = let_ ? 4 : 5;
  for (let i = 0; i < ni; i++) {
    const yaw = i / ni * TAU + 0.5 + (R() - 0.5) * 0.3, k = i / ni, phase = R() * TAU;
    const q = hak ? 0.2 : let_ ? 0.12 : 0.22, b = add(at, [Math.cos(yaw) * r * q, r * (let_ ? 0.17 : hak ? 0.1 : 0.15) + k * r * 0.04, Math.sin(yaw) * r * q]);
    const inner = mix(col, heart, 0.8 + 0.2 * k), outer = mix(col, heart, 0.12 + 0.4 * k);   // pé claro, ponta verde
    cupLeaf(out, { center, ...(hak
      ? { base: b, yaw, el: 1.66, len: r * 2.03, width: r * 1.08, droop: 0.72, cup: 0.46, wave: 0.14, phase, inner, outer, rib, rows: 6, both: false, open: true }
      : let_ ? { base: b, yaw, el: 1.3, len: r * 0.95, width: r * 1.2, droop: 0.35, cup: 0.45, wave: 0.24, phase, inner, outer, rib, rows, both: false, open: true }
        // repolho: cada folha abraça o globo de um jeito (em espiral) e passa do alto em uma medida diferente
        : { base: b, yaw: yaw + Math.PI + 0.45, el: 2.72, len: r * (1.24 + 0.16 * k), width: r * 1.68, droop: 2.6 + 0.28 * k, cup: -0.46, wave: 0.07, phase, inner, outer, rib, rows, both: false, lining: true }) });
  }
  // miolo: uma folhinha dobrada por cima, que fecha o furo do alto
  if (!hak) cupLeaf(out, { base: add(at, [r * 0.3, r * (let_ ? 0.2 : 0.5), 0]), yaw: Math.PI, el: 1.2, len: r * (let_ ? 0.6 : 0.75), width: r * 0.95, droop: let_ ? 1.0 : 2.1, cup: 0.4, wave: let_ ? 0.3 : 0.05, phase: 2, inner: heart, outer: heart, rib, rows: 3, both: false, flip: true, center });
}

/**
 * Folha arredondada em concha: grade de 5 colunas curva no comprimento (droop) e na largura (cup > 0 levanta as bordas
 * para o lado de cima/de dentro; < 0 na folha que se curva por cima do miolo, para abraçá-lo), borda ondulada (wave), nervura clara no meio e cor do miolo claro
 * (inner) para a ponta verde (outer). both = emite a outra face com a normal ao contrário; `open` = só a face de dentro
 * e a de fora (folha em pé do miolo); flip = só a outra face. center = meio da cabeça: as normais puxam para fora dele,
 * para a luz não marcar cada face como papel dobrado.
 */
const CUP_T = [-1, -0.56, 0, 0.56, 1];
function cupLeaf(out, o) {
  const { base, yaw, el, len, width, droop = 0.4, cup = 0.3, wave = 0, phase = 0, rows = 6, both = true, open = false, flip = false } = o;
  const inner = rgb(o.inner), outer = rgb(o.outer), rib = rgb(o.rib);
  const h = [Math.cos(yaw), 0, Math.sin(yaw)], side = [-Math.sin(yaw), 0, Math.cos(yaw)];
  const spine = s => {   // ponto e direção da nervura na fração s do comprimento
    let p = base;
    for (let i = 0; i < 8; i++) { const e = el - droop * s * ((i + 0.5) / 8); p = add(p, [Math.cos(e) * h[0], Math.sin(e), Math.cos(e) * h[2]], len * s / 8); }
    const e = el - droop * s;
    return { p, t: [Math.cos(e) * h[0], Math.sin(e), Math.cos(e) * h[2]] };
  };
  // contorno arredondado: largo até quase o fim e ponta em arco (as linhas se juntam perto da ponta)
  const widthOf = s => s < 0.5 ? 0.22 + 0.78 * Math.sin(s / 0.5 * Math.PI / 2) : Math.sqrt(1 - ((s - 0.5) / 0.6) ** 2);
  const P = [], C = [], T = [], n = CUP_T.length;
  for (let i = 0; i < rows; i++) {
    const s = 1 - (1 - i / (rows - 1)) ** 1.35, k = Math.min(1, Math.max(0, (s - 0.12) / 0.75)), base_ = mix(inner, outer, k * k * (3 - 2 * k));
    for (let j = 0; j < n; j++) {
      const t = CUP_T[j], at2 = spine(s * (1 - 0.13 * t * t * s * s * s)), w = widthOf(s) * width / 2, nr = norm(cross(side, at2.t));
      const rip = s * (wave * w * t * t * Math.sin(s * 8.5 + phase + (t < 0 ? 0 : 2.4)) + (i === rows - 1 ? wave * w * 0.45 * Math.sin(t * 6 + phase) : 0));
      const lift = cup * w * t * t * Math.min(1, s * 2.5) - (t === 0 ? w * 0.09 * (1 - s) * Math.sign(cup || 1) : 0);
      P.push(add(add(at2.p, side, t * w), nr, lift + rip));
      C.push(t === 0 ? mix(rib, base_, (open || !both ? 0.6 : 0.25) + 0.35 * s) : Math.abs(t) === 1 ? shade(base_, 1.08) : base_);
    }
  }
  for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < n; j++) {
    const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
    // diagonais espelhadas dos dois lados da nervura
    if (j < (n - 1) / 2) T.push([a, b, d], [a, d, c]); else T.push([a, b, c], [b, d, c]);
  }
  const soften = ids => {
    if (!o.center) return;
    ids.forEach((id, i) => {
      const d = norm(sub(P[i], o.center)), q = id * 3, m = norm([out.nor[q] * 0.7 + d[0] * 0.32, out.nor[q + 1] * 0.7 + d[1] * 0.32 + 0.16, out.nor[q + 2] * 0.7 + d[2] * 0.32]);
      out.nor[q] = m[0]; out.nor[q + 1] = m[1]; out.nor[q + 2] = m[2];
    });
  };
  // T aponta para cross(lado, direção): o lado de cima da folha deitada (o de dentro da folha em pé; o de fora da que se
  // curva sobre o miolo)
  const back = () => patch(out, P, T.map(([a, b, c]) => [a, c, b]), C.map((c, i) => shade(c, open ? 1 : 0.86 + 0.1 * ((i / n) / (rows - 1)))));
  if (flip) { soften(back()); return; }
  const front = patch(out, P, T, C);
  if (!open) soften(front);   // folha em pé: a face de dentro fica com a normal dela
  // forro do pedaço que passa por cima do miolo (mesmos vértices e normais): sem ele o outro lado vira fiapo
  if (o.lining) for (const [a, b, c] of T.slice(-3 * (n - 1) * 2)) out.idx.push(front[a], front[c], front[b]);
  if (both || open) soften(back());
}

// ---------------------------------------------------------------- terra com torrões (topo de vaso e de canteiro)
/** Torrão: três faces saindo do chão em [x, y, z], largura w. */
export function clod(out, at, w, color = '#3a2618') {
  const [x, y, z] = at, c = rgb(color);
  patch(out, [[x, y + w, z], [x + w, y, z + w * 0.3], [x - w * 0.6, y, z + w], [x - w * 0.5, y, z - w]], [[0, 2, 1], [0, 3, 2], [0, 1, 3]], [shade(c, 1.4), c, c, c], { up: [0, 1, 0] });
}
/** Terra de vaso: monte irregular com a borda no raio r (na altura de `at`), o meio levantado h e torrões por cima. */
export function soilTop(out, o) {
  const { at = [0, 0, 0], r = 0.17, h = 0.025, n = 10, clods = 6, color = '#3a2618', seed = 1 } = o;
  const R = prng(seed), P = [[at[0], at[1] + h, at[2]]], C = [shade(color, 1.15)], T = [];
  const on = (a, k, y) => [at[0] + Math.cos(a) * k, at[1] + y, at[2] + Math.sin(a) * k];
  for (let i = 0; i < n; i++) { P.push(on(i / n * TAU + (R() - 0.5) * 0.3, r * (0.45 + R() * 0.2), h * (0.45 + R() * 0.65))); C.push(shade(color, 0.8 + R() * 0.6)); }
  for (let i = 0; i < n; i++) { P.push(on((i + 0.5) / n * TAU, r, 0)); C.push(shade(color, 0.65)); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; T.push([0, 1 + j, 1 + i], [1 + i, 1 + j, 1 + n + i], [1 + j, 1 + n + j, 1 + n + i]); }
  patch(out, P, T, C, { up: [0, 1, 0] });
  for (let i = 0; i < clods; i++) { const a = R() * TAU, d = r * (0.2 + R() * 0.65); clod(out, on(a, d, h * (1 - d / r) * 0.8), r * (0.05 + R() * 0.06), color); }
}

// ---------------------------------------------------------------- musgo: manta de tufinhos colada à superfície, contorno irregular
export function mossPatch(out, o) {
  const { at = [0, 0, 0], normal = [0, 1, 0], rx = 0.15, n = 26, h = 0.025, seed = 1, both = true } = o;
  const rz = o.rz ?? rx, colors = o.colors || o.color || ['#4d6b3a', '#3f5a30', '#5c7a40'], R = prng(seed);
  const nr = norm(normal), u = norm(cross(Math.abs(nr[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], nr)), v = norm(cross(nr, u));
  const ph = R() * TAU, edge = a => 0.76 + 0.17 * Math.sin(a * 2 + ph) + 0.11 * Math.sin(a * 5 - ph * 2.3);
  const on = (a, k, lift) => add(add(add(at, u, Math.cos(a) * rx * k), v, Math.sin(a) * rz * k), nr, lift);
  if (o.mat !== false) {
    // duas voltas irregulares (7 e 19 pontos): o miolo estofado e uma borda recortada, mais escura, que entra na superfície
    const M1 = 7, M2 = 19, P = [add(at, nr, h * 0.45)], C = [shade(pick(colors, 0.4), 0.9)], T = [], a1 = [], a2 = [];
    for (let i = 0; i < M1; i++) { const a = i / M1 * TAU + (R() - 0.5) * 0.35; a1.push(a); P.push(on(a, edge(a) * (0.45 + R() * 0.2), h * (0.18 + R() * 0.22))); C.push(shade(pick(colors, R()), 0.84)); }
    for (let i = 0; i < M2; i++) { const a = (i + 0.3) / M2 * TAU + (R() - 0.5) * 0.14; a2.push(a); P.push(on(a, Math.min(1.08, edge(a) * (i % 2 ? 0.78 + R() * 0.16 : 0.98 + R() * 0.22)), -h * 0.06)); C.push(shade(pick(colors, R()), 0.6)); }
    for (let i = 0; i < M1; i++) T.push([0, 1 + i, 1 + (i + 1) % M1]);
    for (let i = 0, j = 0; i < M1 || j < M2;) {   // costura as duas voltas andando na que está atrás no ângulo
      const next1 = i < M1 ? (i + 1 < M1 ? a1[i + 1] : a1[0] + TAU) : Infinity, next2 = j < M2 ? (j + 1 < M2 ? a2[j + 1] : a2[0] + TAU) : Infinity;
      if (next2 <= next1) { T.push([1 + i % M1, 1 + M1 + j % M2, 1 + M1 + (j + 1) % M2]); j++; }
      else { T.push([1 + i % M1, 1 + M1 + j % M2, 1 + (i + 1) % M1]); i++; }
    }
    patch(out, P, T, C, { up: nr });
    for (let i = 0; i < 6; i++) {   // salpicos soltos além da beirada: o musgo some aos poucos
      const a = (i + R() * 0.7) / 6 * TAU, k = edge(a) * 1.02, s = Math.min(rx, rz) * (0.045 + R() * 0.04), c = shade(pick(colors, R()), 0.66);
      const q = on(a, Math.min(1.06, k), h * 0.04), t = R() * TAU;
      patch(out, [0, 1, 2].map(j => add(add(q, u, Math.cos(t + j * 2.1) * s), v, Math.sin(t + j * 2.1) * s)), [[0, 1, 2]], c, { up: nr });
    }
  }
  for (let i = 0; i < n; i++) {
    // um tufo em cada sete se solta da manta; os da beirada são menores
    const a = R() * TAU, q = Math.sqrt(R()), k = q * edge(a) * (i % 7 === 6 ? 1.2 : 0.92), c = jit(pick(colors, R()), R()), base = on(a, Math.min(1, k), h * 0.3 * (1 - q * q));
    const s = h * (0.82 + R() * 0.9) * (1 - 0.45 * q * q), turn = R() * TAU;
    for (let j = 0; j < 3; j++) {
      const g = turn + j * TAU / 3, d = add([u[0] * Math.cos(g), u[1] * Math.cos(g), u[2] * Math.cos(g)], v, Math.sin(g));
      const side = norm(cross(nr, d));
      const tall = Math.min(s * 0.95, h * 1.48 - h * 0.3 * (1 - q * q));   // altura máxima de sempre (≈ 1,5·h)
      patch(out, [add(base, side, -s * 0.5), add(base, side, s * 0.5), add(add(base, d, s * 0.55), nr, tall)], [[0, 1, 2]], [shade(c, 0.8), shade(c, 0.8), shade(c, 1.18)], { both, up: nr });
    }
  }
}

// ---------------------------------------------------------------- tronco com costelas (cacto): perfil estrelado, braços contínuos, espinhos
export function ribbed(out, o) {
  const { r = 0.12, ribs = 12, depth = 0.18, segs = 3, cap = true, both = true } = o;
  const r1 = o.r1 ?? r, color = rgb(o.color || '#4a7a3a'), ridge = o.ridge ? rgb(o.ridge) : shade(color, 1.3);
  const pts = curve(o.pts, Math.max(2, (o.pts.length - 1) * segs));
  const F = frames(pts), n = pts.length, N = ribs * 2;
  const ring = (i, k) => Array.from({ length: N }, (_, j) => {
    const g = j / N * TAU, rr = (r + (r1 - r) * (i / (n - 1))) * k * (j % 2 ? 1 - depth : 1);
    return add(add(pts[i], F[i].a, Math.cos(g) * rr), F[i].b, Math.sin(g) * rr);
  });
  const rows = [], cols = [];
  const colorRow = k => Array.from({ length: N }, (_, j) => shade(j % 2 ? color : ridge, k));
  for (let i = 0; i < n; i++) { rows.push(ring(i, i === 0 ? 0.92 : 1)); cols.push(colorRow(0.72 + 0.28 * Math.min(1, i / (n * 0.4)))); }
  if (cap) {
    const rt = r1, t = F[n - 1].t;
    for (const [k, up] of [[0.86, 0.45], [0.55, 0.75]]) { rows.push(ring(n - 1, k).map(q => add(q, t, rt * up))); cols.push(colorRow(1.05)); }
    const tipP = add(pts[n - 1], t, rt * 0.86);
    rows.push(Array.from({ length: N }, () => tipP)); cols.push(colorRow(0.95));
  }
  grid(out, rows, cols, { closed: true });
  if (o.spines) {
    const every = o.spines.every ?? 1, len = o.spines.len ?? r * 0.28, sc = rgb(o.spines.color || '#e8dcb0');
    for (let i = 1; i < n; i += every) for (let j = (i % 2) * 2; j < N; j += 4) {
      const p = rows[i][j], d = norm(sub(p, pts[i])), s = norm(cross(F[i].t, d));
      for (const [a, b] of [[F[i].t, 0.09], [s, 0.09]]) patch(out, [add(p, a, -len * b), add(p, a, len * b), add(p, d, len)], [[0, 1, 2]], [shade(sc, 0.7), shade(sc, 0.7), sc], { both, up: d });
      for (const k of [-1, 1]) { const q = norm(add(d, s, k * 1.3)); patch(out, [add(p, F[i].t, -len * 0.07), add(p, F[i].t, len * 0.07), add(p, q, len * 0.8)], [[0, 1, 2]], sc, { both, up: d }); }
    }
  }
  return { top: pts[n - 1], frame: F[n - 1] };
}

// ---------------------------------------------------------------- finalização
/** `out` → BufferGeometry. indexed: false (padrão) = não indexada, para fundir com kit3d.colored. */
export function toGeometry(out, { indexed = false } = {}) {
  const n = out.pos.length / 3;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 2; i++) uv[i] = out.uv[i] || 0;
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  if (out.extra) for (const k in out.extra) {
    const e = out.extra[k], a = new Float32Array(n * e.size);
    for (let i = 0; i < n * e.size; i++) a[i] = e.data[i] || 0;
    g.setAttribute(k, new THREE.BufferAttribute(a, e.size));
  }
  g.setIndex(n < 65535 ? new THREE.Uint16BufferAttribute(out.idx, 1) : new THREE.Uint32BufferAttribute(out.idx, 1));
  if (indexed) { g.computeBoundingBox(); g.computeBoundingSphere(); return g; }
  const flat = g.toNonIndexed(); g.dispose();
  flat.computeBoundingBox(); flat.computeBoundingSphere();
  return flat;
}

/** Geometria de planta em cache pela chave: fill(out) monta as peças. */
export function plantGeometry(key, fill) {
  return geo('pk:' + key, () => { const out = newOut(); fill(out); return toGeometry(out); });
}
