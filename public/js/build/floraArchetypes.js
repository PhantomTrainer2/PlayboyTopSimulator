// V8 (V1): arquétipos de vegetação (geometria) + espécies e zonas cromáticas — usado pelo anel de flora do terreno
// (engine/floraRing.js), pelas manchas de flor (grass.flowerPatches) e pelo prop 'flowerfield' (build/flowerField.js).
//
// Geometria: cada arquétipo é UMA BufferGeometry (em metros, y para cima, altura de referência ~ a do tipo) com os atributos
//   position, normal, aVert = (t, part, fade, kind), aVert2 = (u, v, variante, extra), aCol = cor fixa (centro, semente, rocha…)
//   V9: variante -2 = todas menos a 3 (haste comum das miúdas; a centáurea tem a dela)
//   t = altura normalizada 0..1 (peso do vento e gradiente), part = PART.*, fade = fração do raio do anel onde some,
//   kind = KIND.*, variante = qual espécie mostra esta parte (-1 = todas; o shader esconde as outras → mesma malha,
//   várias espécies), extra = índice da lâmina no tufo (3 a 5 lâminas escolhidas por instância).
// Zonas: ruído fbm determinístico → faixas/tapetes de uma espécie que se fundem nas bordas (nunca confete).
import * as THREE from 'three';

export const PART = { LEAF: 0, PETAL: 1, CENTER: 2, PLUME: 3, BERRY: 4, ROCK: 5, STEM: 6, SEED: 7, STAMEN: 8 };
export const KIND = { GRASS: 0, FLOWER: 1, UNDER: 2, TALL: 3 };
/** Camadas do anel: cada uma é um InstancedMesh (um desenho). Ordem fixa (índice = layer). */
export const LAYERS = ['ground', 'tuft', 'tall', 'reed', 'fern', 'bush', 'weed', 'rock', 'cup', 'spike', 'bouquet', 'jp', 'small', 'cover'];
export const LAYER_INDEX = Object.fromEntries(LAYERS.map((n, i) => [n, i]));
/** Fração do raio do anel em que cada camada some (fade por distância no shader). */
export const LAYER_FADE = { ground: 0.55, tuft: 0.9, tall: 0.95, reed: 0.9, fern: 0.8, bush: 0.92, weed: 0.55, rock: 0.62, cup: 0.85, spike: 0.85, bouquet: 0.8, jp: 0.85, small: 0.7, cover: 0.4 };

// ---------------------------------------------------------------- números determinísticos
export function mulberry(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Hash inteiro (0..1) de 3 inteiros — igual em qualquer máquina (nada de sin()). */
export function hash3(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}
/** Ruído de valor suave 0..1. */
export function noise2(x, z, seed = 0) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash3(ix, iz, seed), b = hash3(ix + 1, iz, seed), c = hash3(ix, iz + 1, seed), d = hash3(ix + 1, iz + 1, seed);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
/** fbm de 3 oitavas (0..1, centrado em ~0.5). */
export function fbm2(x, z, seed = 0) {
  return noise2(x, z, seed) * 0.57 + noise2(x * 2.07 + 11.3, z * 2.07 - 7.1, seed + 1) * 0.29 + noise2(x * 4.13 - 5.7, z * 4.13 + 19.1, seed + 2) * 0.14;
}
export const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- construtor de geometria
class GB {
  constructor(kind, fade) { this.kind = kind; this.fade = fade; this.P = []; this.V = []; this.V2 = []; this.C = []; this.I = []; this.col = [1, 1, 1]; this.R = []; this.ref = 0; }   // V9: ref = altura própria da planta (0 = a da malha)
  v(x, y, z, part, u = 0, vv = 0, variant = -1, aux = 0, col = null) {
    const i = this.P.length / 3;
    this.P.push(x, y, z); this.V.push(0, part, this.fade, this.kind); this.V2.push(u, vv, variant, aux);
    const c = col || this.col; this.C.push(c[0], c[1], c[2]);
    this.R.push(this.ref);
    return i;
  }
  t(a, b, c) { this.I.push(a, b, c); }
  build() {
    const n = this.P.length / 3;
    // V9: partes com altura própria (espécies novas) não mudam o t (vento e degradê) das antigas
    let ymax = 1e-4; for (let i = 0; i < n; i++) if (!this.R[i]) ymax = Math.max(ymax, this.P[i * 3 + 1]);
    const V = this.V.slice(); for (let i = 0; i < n; i++) V[i * 4] = Math.max(0, Math.min(1, this.P[i * 3 + 1] / (this.R[i] || ymax)));
    // normais por vértice (faces acumuladas); folhagem fina vira "para cima" (dupla face), rocha/baga ficam como são
    const N = new Float32Array(n * 3);
    for (let k = 0; k < this.I.length; k += 3) {
      const a = this.I[k], b = this.I[k + 1], c = this.I[k + 2];
      const ax = this.P[b * 3] - this.P[a * 3], ay = this.P[b * 3 + 1] - this.P[a * 3 + 1], az = this.P[b * 3 + 2] - this.P[a * 3 + 2];
      const bx = this.P[c * 3] - this.P[a * 3], by = this.P[c * 3 + 1] - this.P[a * 3 + 1], bz = this.P[c * 3 + 2] - this.P[a * 3 + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const q of [a, b, c]) { const part = this.V[q * 4 + 1]; const flip = (part === PART.ROCK || part === PART.BERRY) ? 1 : (ny < 0 ? -1 : 1); N[q * 3] += nx * flip; N[q * 3 + 1] += ny * flip; N[q * 3 + 2] += nz * flip; }
    }
    for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; if (N[i * 3 + 1] === 0 && N[i * 3] === 0 && N[i * 3 + 2] === 0) N[i * 3 + 1] = 1; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('aVert', new THREE.Float32BufferAttribute(V, 4));
    g.setAttribute('aVert2', new THREE.Float32BufferAttribute(this.V2, 4));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.C, 3));
    g.setIndex(this.I.length < 65535 ? new THREE.BufferAttribute(new Uint16Array(this.I), 1) : new THREE.BufferAttribute(new Uint32Array(this.I), 1));
    g.userData.shared = true;
    g.userData.height = ymax;
    return g;
  }
}

/** Lâmina/haste curva: faixa de `rows` pontos (s em 0..1) com afunilamento; devolve a ponta { x, y, z, dx, dz }. */
function blade(gb, o) {
  const rows = o.rows || [0, 0.3, 0.6, 0.82], part = o.part ?? PART.LEAF;
  const cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), lx = -sy, lz = cy;
  const lean = o.lean ?? 0.4, h = o.h, tp = o.taper ?? 0.78;
  let prev = null, last = null;
  const at = s => { const reach = h * lean * s * s; return { x: (o.x || 0) + cy * reach, y: h * s * (1 - 0.22 * lean * s), z: (o.z || 0) + sy * reach }; };
  for (let r = 0; r < rows.length; r++) {
    const s = rows[r], p = at(s), w = (o.w * (1 - s * tp)) / 2;
    const a = gb.v(p.x - lx * w, p.y, p.z - lz * w, part, s, -1, o.variant ?? -1, o.aux ?? 0, o.col);
    const b = gb.v(p.x + lx * w, p.y, p.z + lz * w, part, s, 1, o.variant ?? -1, o.aux ?? 0, o.col);
    if (prev) { gb.t(prev[0], prev[1], a); gb.t(prev[1], b, a); }
    prev = [a, b]; last = p;
  }
  const tipP = at(1), tip = gb.v(tipP.x, tipP.y, tipP.z, part, 1, 0, o.variant ?? -1, o.aux ?? 0, o.col);
  gb.t(prev[0], prev[1], tip);
  return { x: tipP.x, y: tipP.y, z: tipP.z, dx: cy, dz: sy, last };
}

/** Pétala/folha em losango a partir de (ox,oy,oz): azimute a, elevação el, comprimento len, largura wid, queda `curl`. */
function leafQuad(gb, o) {
  const ca = Math.cos(o.a), sa = Math.sin(o.a), ce = Math.cos(o.el), se = Math.sin(o.el);
  const dx = ce * ca, dy = se, dz = ce * sa, sx = -sa, sz = ca, mid = o.mid ?? 0.45;
  const { ox, oy, oz, len, wid } = o, part = o.part ?? PART.PETAL, vr = o.variant ?? -1, col = o.col;
  const mx = ox + dx * len * mid, my = oy + dy * len * mid, mz = oz + dz * len * mid;
  const b = gb.v(ox, oy, oz, part, 0, 0, vr, 0, col);
  const l = gb.v(mx - sx * wid / 2, my, mz - sz * wid / 2, part, mid, -1, vr, 0, col);
  const r = gb.v(mx + sx * wid / 2, my, mz + sz * wid / 2, part, mid, 1, vr, 0, col);
  const droop = (o.curl ?? 0) * len;
  const t = gb.v(ox + dx * len, oy + dy * len - droop, oz + dz * len, part, 1, 0, vr, 0, col);
  gb.t(b, l, r); gb.t(l, t, r);
  return t;
}

/** Folíolo oval (6 vértices, 4 triângulos) a partir de (ox,oy,oz): mais redondo que o losango de leafQuad (trevo, musgo). */
function ovalLeaf(gb, o) {
  const ca = Math.cos(o.a), sa = Math.sin(o.a), ce = Math.cos(o.el), se = Math.sin(o.el);
  const dx = ce * ca, dy = se, dz = ce * sa, sx = -sa, sz = ca, { ox, oy, oz, len, wid } = o, part = o.part ?? PART.PETAL, vr = o.variant ?? -1, droop = (o.curl ?? 0) * len;
  const at = (t, w, u, dr) => gb.v(ox + dx * len * t + sx * wid * w, oy + dy * len * t - droop * dr, oz + dz * len * t + sz * wid * w, part, u, w < 0 ? -1 : (w > 0 ? 1 : 0), vr, 0, o.col);
  const b = at(0, 0, 0, 0), l1 = at(0.3, -0.46, 0.3, 0.1), r1 = at(0.3, 0.46, 0.3, 0.1), l2 = at(0.72, -0.4, 0.62, 0.5), r2 = at(0.72, 0.4, 0.62, 0.5), t = at(1, 0, 1, 1);
  gb.t(b, l1, r1); gb.t(l1, l2, r2); gb.t(l1, r2, r1); gb.t(l2, t, r2);
}

/** Disco/leque no plano (centro, raio) com `n` triângulos. */
function disc(gb, cx, cy, cz, rad, n, part, variant, col, lift = 0) {
  const c = gb.v(cx, cy + lift, cz, part, 0, 0, variant, 0, col);
  let first = -1, prev = -1;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, v = gb.v(cx + Math.cos(a) * rad, cy, cz + Math.sin(a) * rad, part, 1, 0, variant, 0, col);
    if (prev >= 0) gb.t(c, prev, v); else first = v;
    prev = v;
  }
  gb.t(c, prev, first);
}

/** Octaedro achatado (baga/botão). */
function bead(gb, x, y, z, r, part, variant, col) {
  const t = gb.v(x, y + r, z, part, 0, 0, variant, 0, col), b = gb.v(x, y - r * 0.8, z, part, 0, 0, variant, 0, col);
  const e = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dz]) => gb.v(x + dx * r, y, z + dz * r, part, 1, 0, variant, 0, col));
  for (let i = 0; i < 4; i++) { gb.t(t, e[i], e[(i + 1) % 4]); gb.t(b, e[(i + 1) % 4], e[i]); }
}

const TAU = Math.PI * 2;
const hexRGB = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

// ---------------------------------------------------------------- V9 (P2b): espécies novas (entram em 'bouquet' e 'small')
/** Fio fino (pedúnculo, estame): triângulo da base (vértice pronto) até a ponta. */
function thread(gb, base, x, y, z, w, part, variant, col) {
  const a = gb.v(x - w, y, z, part, 1, -1, variant, 0, col), b = gb.v(x + w, y, z + w, part, 1, 1, variant, 0, col);
  gb.t(base, a, b);
}

/** Lírio (bouquet/1): haste alta com 6 folhas lanceoladas em espiral e 3 trombetas de 6 tépalas recurvadas. */
function lily(gb) {
  const r = mulberry(211), V = 1;
  gb.ref = 0.86;
  const st = blade(gb, { x: 0, z: 0, yaw: 0.9, h: 0.75, w: 0.016, lean: 0.1, rows: [0], part: PART.STEM, variant: V, taper: 0.3 });
  for (let i = 0; i < 6; i++) leafQuad(gb, { ox: 0, oy: 0.08 + i * 0.085, oz: 0, a: i * 2.4 + r() * 0.3, el: 0.55, len: 0.19 - i * 0.012, wid: 0.035, part: PART.LEAF, curl: 0.3, mid: 0.45, variant: V });
  const anther = hexRGB('#b5561e');
  for (let k = 0; k < 3; k++) {
    const az = k * 2.09 + 0.4, hx = st.x + Math.cos(az) * 0.075, hz = st.z + Math.sin(az) * 0.075, hy = st.y + 0.015 + k * 0.022;
    const b = gb.v(hx, hy, hz, PART.PETAL, 0, 0, V);   // base única das 6 tépalas e dos 6 estames (paga os 3 estames a mais)
    for (let i = 0; i < 6; i++) {
      // tépala: sai quase em pé (trombeta) e a ponta curva para fora e para baixo
      const a = (i / 6) * TAU + az, ca = Math.cos(a), sa = Math.sin(a), w = i % 2 ? 0.02 : 0.026;
      const l = gb.v(hx + ca * 0.038 + sa * w, hy + 0.05, hz + sa * 0.038 - ca * w, PART.PETAL, 0.55, -1, V);
      const rr = gb.v(hx + ca * 0.038 - sa * w, hy + 0.05, hz + sa * 0.038 + ca * w, PART.PETAL, 0.55, 1, V);
      const tp = gb.v(hx + ca * 0.092, hy + 0.048, hz + sa * 0.092, PART.PETAL, 1, 0, V);
      gb.t(b, l, rr); gb.t(l, tp, rr);
    }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + k, sp = i % 2 ? 0.02 : 0.032; thread(gb, b, hx + Math.cos(a) * sp, hy + (i % 2 ? 0.098 : 0.086), hz + Math.sin(a) * sp, 0.004, PART.CENTER, V, anther); }
  }
  gb.ref = 0;
}

/** Milefólio (bouquet/2): haste média, folhas plumosas estreitas e umbela plana de 8 cachos de florzinhas. */
function yarrow(gb) {
  const r = mulberry(223), V = 2;
  gb.ref = 0.54;
  const st = blade(gb, { x: 0, z: 0, yaw: 3.4, h: 0.5, w: 0.012, lean: 0.1, rows: [0, 0.5], part: PART.STEM, variant: V, taper: 0.3 });
  for (let i = 0; i < 3; i++) leafQuad(gb, { ox: 0, oy: 0.04 + i * 0.1, oz: 0, a: i * 2.3 + r(), el: 0.6, len: 0.15, wid: 0.028, part: PART.LEAF, curl: 0.35, mid: 0.6, variant: V });
  const fork = gb.v(st.x, st.y - 0.06, st.z, PART.STEM, 0, 0, V);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, rad = i === 0 ? 0 : 0.028 + (i % 3) * 0.022 + r() * 0.008, x = st.x + Math.cos(a) * rad, z = st.z + Math.sin(a) * rad, y = st.y + 0.014 + r() * 0.012;
    if (i % 3 === 1) thread(gb, fork, x, y - 0.004, z, 0.003, PART.STEM, V, null);
    // cacho = estrela de seis pontas (dois triângulos cruzados, um um pouco mais claro): lê como florzinhas
    const s = 0.027, q = a + r();
    for (let t = 0; t < 2; t++) {
      const e = [0, 1, 2].map(k => gb.v(x + Math.cos(q + t * TAU / 6 + k * TAU / 3) * s, y + t * 0.003, z + Math.sin(q + t * TAU / 6 + k * TAU / 3) * s, PART.PETAL, t ? 0.9 : 0.25, 0, V));
      gb.t(e[0], e[1], e[2]);
    }
  }
  gb.ref = 0;
}

/** Tulipa (bouquet/3): 2 folhas largas azuladas e cálice ovado de 6 tépalas sobrepostas, com as pontas um pouco abertas. */
function tulip(gb) {
  const V = 3, leaf = hexRGB('#5f8f6a');
  gb.ref = 0.43;
  const st = blade(gb, { x: 0, z: 0, yaw: 1.3, h: 0.37, w: 0.016, lean: 0.08, rows: [0], part: PART.STEM, variant: V, taper: 0.1 });
  for (let i = 0; i < 2; i++) blade(gb, { x: 0, z: 0, yaw: 0.4 + i * 2.9, h: 0.27 - i * 0.04, w: 0.075, lean: 0.55, rows: [0, 0.55], part: PART.CENTER, variant: V, taper: 0.55, col: leaf });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU, ca = Math.cos(a), sa = Math.sin(a), out = i % 2 ? 0.019 : 0.023, w = 0.019, shade = i % 2 ? 0.12 : 0.55;
    const b = gb.v(st.x, st.y - 0.004, st.z, PART.PETAL, 0, 0, V);
    const l = gb.v(st.x + ca * out + sa * w, st.y + 0.036, st.z + sa * out - ca * w, PART.PETAL, shade, -1, V);
    const r = gb.v(st.x + ca * out - sa * w, st.y + 0.036, st.z + sa * out + ca * w, PART.PETAL, shade, 1, V);
    const open = i % 2 ? 1.15 : 1.6;   // as de fora abrem mais que as de dentro
    const t = gb.v(st.x + ca * out * open, st.y + (i % 2 ? 0.066 : 0.076), st.z + sa * out * open, PART.PETAL, i % 2 ? 0.5 : 1, 0, V);
    gb.t(b, l, r); gb.t(l, t, r);
  }
  gb.ref = 0;
}

/** Centáurea (small/3): haste própria, botão escamado e 8 florzinhas em funil dentado. */
function cornflower(gb) {
  const r = mulberry(227), V = 3;
  gb.ref = 0.49;
  const st = blade(gb, { x: 0, z: 0, yaw: 2.6, h: 0.45, w: 0.01, lean: 0.14, rows: [0, 0.5], part: PART.STEM, variant: V, taper: 0.3 });
  leafQuad(gb, { ox: 0, oy: 0.14, oz: 0, a: 4.1, el: 0.8, len: 0.11, wid: 0.016, part: PART.LEAF, curl: 0.2, mid: 0.5, variant: V });
  bead(gb, st.x, st.y + 0.006, st.z, 0.015, PART.STEM, V);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + r() * 0.3, el = i % 2 ? 0.95 : 0.45, ca = Math.cos(a), sa = Math.sin(a), len = 0.036 + r() * 0.006;
    const at = (d, turn) => [st.x + Math.cos(a + turn) * d * Math.cos(el), st.y + 0.012 + d * Math.sin(el), st.z + Math.sin(a + turn) * d * Math.cos(el)];
    const p0 = [st.x + ca * 0.006, st.y + 0.014, st.z + sa * 0.006], p1 = at(len, -0.36), p2 = at(len * 0.66, 0), p3 = at(len, 0.36);
    const b = gb.v(...p0, PART.PETAL, 0, 0, V), l = gb.v(...p1, PART.PETAL, 1, -1, V), m = gb.v(...p2, PART.PETAL, 0.6, 0, V), rt = gb.v(...p3, PART.PETAL, 1, 1, V);
    gb.t(b, l, m); gb.t(b, m, rt);
  }
  gb.ref = 0;
}

// ---------------------------------------------------------------- arquétipos
const BUILD = {
  // camada 1: rasteira (grama curta e densa): 3 lâminas baixas
  ground() {
    const gb = new GB(KIND.GRASS, LAYER_FADE.ground), r = mulberry(11);
    for (let i = 0; i < 3; i++) blade(gb, { x: (r() - 0.5) * 0.04, z: (r() - 0.5) * 0.04, yaw: (i / 3) * TAU + r() * 1.2, h: 0.17 + r() * 0.07, w: 0.05, lean: 0.25 + r() * 0.4, rows: [0, 0.55], aux: i });
    return gb.build();
  },
  // camada 2: tufo de 3 a 5 lâminas (a instância escolhe quantas) em ângulos variados
  tuft() {
    const gb = new GB(KIND.GRASS, LAYER_FADE.tuft), r = mulberry(23);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + (r() - 0.5) * 0.8, rad = 0.012 + r() * 0.02;
      blade(gb, { x: Math.cos(a) * rad, z: Math.sin(a) * rad, yaw: a + (r() - 0.5) * 0.9, h: 0.3 + r() * 0.16, w: 0.055, lean: 0.3 + r() * 0.6, rows: [0, 0.4, 0.75], aux: i });
    }
    return gb.build();
  },
  // camada 3: grama alta — variante 0 = susuki/capim-dos-pampas (pluma prateada), 1 = trigo/gramínea silvestre (espiga dourada)
  tall() {
    const gb = new GB(KIND.TALL, LAYER_FADE.tall), r = mulberry(37);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + r() * 0.6;
      blade(gb, { x: Math.cos(a) * 0.03, z: Math.sin(a) * 0.03, yaw: a + (r() - 0.5) * 0.7, h: 0.75 + r() * 0.3, w: 0.045, lean: 0.35 + r() * 0.55, rows: [0, 0.3, 0.6, 0.85], aux: i });
    }
    // haste central com pluma (susuki): 7 filamentos em leque arqueando para cima
    for (const [variant, ang] of [[0, 0.6], [1, 0.25]]) {
      const yaw = ang * 2, st = blade(gb, { x: 0, z: 0, yaw, h: 1.05, w: 0.012, lean: 0.35, rows: [0, 0.3, 0.6, 0.85], part: PART.STEM, variant, taper: 0.4 });
      if (variant === 0) {
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * TAU, up = 0.35 + 0.1 * ((k * 7) % 3);
          const p0 = [st.x, st.y - 0.02, st.z], dx = Math.cos(a), dz = Math.sin(a);
          const a0 = gb.v(p0[0] - dz * 0.012, p0[1], p0[2] + dx * 0.012, PART.PLUME, 0, -1, 0), a1 = gb.v(p0[0] + dz * 0.012, p0[1], p0[2] - dx * 0.012, PART.PLUME, 0, 1, 0);
          const m = gb.v(p0[0] + dx * 0.05, p0[1] + 0.09, p0[2] + dz * 0.05, PART.PLUME, 0.5, 0, 0);
          const tp = gb.v(p0[0] + dx * 0.09, p0[1] + 0.09 + up * 0.2, p0[2] + dz * 0.09, PART.PLUME, 1, 0, 0);
          gb.t(a0, a1, m); gb.t(a0, m, tp); gb.t(m, a1, tp);
        }
      } else {
        // espiga: 3 pares de losangos cruzados (grãos) ao longo de 0,16 m
        for (let k = 0; k < 3; k++) for (const ra of [0, Math.PI / 2]) {
          const y0 = st.y - 0.01 + k * 0.05, a = ra + k * 0.5, dx = Math.cos(a), dz = Math.sin(a);
          const b0 = gb.v(st.x, y0, st.z, PART.PLUME, 0, 0, 1), l = gb.v(st.x - dx * 0.02, y0 + 0.035, st.z - dz * 0.02, PART.PLUME, 0.5, -1, 1), rr = gb.v(st.x + dx * 0.02, y0 + 0.035, st.z + dz * 0.02, PART.PLUME, 0.5, 1, 1), tp = gb.v(st.x, y0 + 0.08, st.z, PART.PLUME, 1, 0, 1);
          gb.t(b0, l, rr); gb.t(l, tp, rr);
        }
      }
    }
    return gb.build();
  },
  // juncos (variante 0) e taboas (variante 1: com a espiga marrom em forma de salsicha)
  reed() {
    const gb = new GB(KIND.TALL, LAYER_FADE.reed), r = mulberry(41);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + r() * 0.6;
      blade(gb, { x: Math.cos(a) * 0.025, z: Math.sin(a) * 0.025, yaw: a + (r() - 0.5) * 0.6, h: 1.1 + r() * 0.45, w: 0.034, lean: 0.12 + r() * 0.3, rows: [0, 0.3, 0.6, 0.85], aux: i, taper: 0.7 });
    }
    const st = blade(gb, { x: 0, z: 0, yaw: 1.1, h: 1.45, w: 0.014, lean: 0.12, rows: [0, 0.4, 0.8], part: PART.STEM, variant: 1, taper: 0.2 });
    // espiga cilíndrica (6 faces) 0,16 m
    const col = [0.28, 0.15, 0.07], ring = (y, rad) => Array.from({ length: 6 }, (_, k) => gb.v(st.x + Math.cos(k / 6 * TAU) * rad, y, st.z + Math.sin(k / 6 * TAU) * rad, PART.SEED, 0, 0, 1, 0, col));
    const y0 = st.y - 0.1, A = ring(y0, 0.012), B = ring(y0 + 0.07, 0.019), C = ring(y0 + 0.14, 0.012), top = gb.v(st.x, y0 + 0.18, st.z, PART.SEED, 1, 0, 1, 0, col);
    for (let k = 0; k < 6; k++) { const n = (k + 1) % 6; gb.t(A[k], B[k], A[n]); gb.t(A[n], B[k], B[n]); gb.t(B[k], C[k], B[n]); gb.t(B[n], C[k], C[n]); gb.t(C[k], top, C[n]); }
    return gb.build();
  },
  // samambaia em roseta: 7 frondes arqueadas com a borda serrilhada
  fern() {
    const gb = new GB(KIND.UNDER, LAYER_FADE.fern), r = mulberry(53);
    const N = 7;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU + r() * 0.5, h = 0.4 + r() * 0.2, lean = 0.85 + r() * 0.5;
      const cy = Math.cos(a), sy = Math.sin(a), lx = -sy, lz = cy, rows = 7;
      let prev = null;
      for (let k = 0; k <= rows; k++) {
        const s = k / rows, reach = 0.5 * h * lean * Math.pow(s, 1.35), p = { x: cy * (reach + 0.02), y: h * s * (1 - 0.55 * s * lean) + 0.03, z: sy * (reach + 0.02) };
        const wv = (0.055 + 0.03 * ((k % 2) ? 1 : 0.35)) * Math.sin(Math.min(1, s * 1.05) * Math.PI * 0.8 + 0.25) * (1 - s * 0.3);
        if (k === rows) { const tp = gb.v(p.x, p.y, p.z, PART.LEAF, s, 0, -1, i); gb.t(prev[0], prev[1], tp); }
        else {
          const A = gb.v(p.x - lx * wv, p.y, p.z - lz * wv, PART.LEAF, s, -1, -1, i), B = gb.v(p.x + lx * wv, p.y, p.z + lz * wv, PART.LEAF, s, 1, -1, i);
          if (prev) { gb.t(prev[0], prev[1], A); gb.t(prev[1], B, A); }
          prev = [A, B];
        }
      }
    }
    return gb.build();
  },
  // arbusto volumoso: ~16 folhas em losango em camadas + bagas/flores (variante 0 = liso, 1 = bagas, 2 = flores)
  bush() {
    const gb = new GB(KIND.UNDER, LAYER_FADE.bush), r = mulberry(67);
    for (let i = 0; i < 18; i++) {
      const layer = i % 3, a = r() * TAU, rad = 0.05 + layer * 0.07 + r() * 0.08;
      leafQuad(gb, { ox: Math.cos(a) * rad, oy: 0.12 + layer * 0.2 + r() * 0.1, oz: Math.sin(a) * rad, a: a + (r() - 0.5) * 0.7, el: 0.15 + r() * 0.7, len: 0.2 + r() * 0.08, wid: 0.12 + r() * 0.05, part: PART.LEAF, curl: 0.25, mid: 0.5 });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + r(), rad = 0.18 + r() * 0.16, y = 0.28 + r() * 0.42;
      bead(gb, Math.cos(a) * rad, y, Math.sin(a) * rad, 0.022 + r() * 0.012, PART.BERRY, i % 2 ? 1 : 2);
    }
    return gb.build();
  },
  // ervas daninhas / trevo: variante 0 = roseta de folhas largas, 1 = trevo (folha de 3)
  weed() {
    const gb = new GB(KIND.UNDER, LAYER_FADE.weed), r = mulberry(79);
    for (let i = 0; i < 7; i++) leafQuad(gb, { ox: 0, oy: 0.02, oz: 0, a: (i / 7) * TAU + r() * 0.5, el: 0.35 + r() * 0.45, len: 0.15 + r() * 0.06, wid: 0.07 + r() * 0.03, part: PART.LEAF, curl: 0.4, mid: 0.55, variant: 0 });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + r(), rad = 0.04 + r() * 0.07, bx = Math.cos(a) * rad, bz = Math.sin(a) * rad;
      const st = blade(gb, { x: bx, z: bz, yaw: a, h: 0.07, w: 0.006, lean: 0.2, rows: [0, 0.6], part: PART.STEM, variant: 1, taper: 0.3 });
      for (let q = 0; q < 3; q++) leafQuad(gb, { ox: st.x, oy: st.y, oz: st.z, a: (q / 3) * TAU + k, el: 0.12, len: 0.05, wid: 0.045, part: PART.LEAF, curl: 0.1, mid: 0.6, variant: 1 });
    }
    return gb.build();
  },
  // pedra com musgo (a cor do musgo vem do ângulo da face no shader)
  rock() {
    const gb = new GB(KIND.UNDER, LAYER_FADE.rock), r = mulberry(83);
    const V = [], phi = (1 + Math.sqrt(5)) / 2;
    const base = [[-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]];
    for (const b of base) { const l = Math.hypot(...b), j = 0.78 + r() * 0.5; V.push([b[0] / l * 0.12 * j * 1.25, b[1] / l * 0.12 * j * 0.62 + 0.05, b[2] / l * 0.12 * j * 1.05]); }
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const col = [0.45, 0.43, 0.4];
    for (const f of F) { const ids = f.map(i => gb.v(V[i][0], Math.max(0, V[i][1]), V[i][2], PART.ROCK, 0, 0, -1, 0, col)); gb.t(ids[0], ids[1], ids[2]); }
    return gb.build();
  },

  // ---- flores ----
  // 1) cálice/pétalas abertas: variante 0 margarida, 1 papoula, 2 botão-de-ouro
  cup() {
    const gb = new GB(KIND.FLOWER, LAYER_FADE.cup), r = mulberry(91);
    const H = 0.36, st = blade(gb, { x: 0, z: 0, yaw: 0.7, h: H, w: 0.012, lean: 0.35, rows: [0, 0.35, 0.7], part: PART.STEM, taper: 0.25 });
    for (let i = 0; i < 3; i++) leafQuad(gb, { ox: 0, oy: 0.005, oz: 0, a: i * 2.1 + r(), el: 0.55, len: 0.12, wid: 0.04, part: PART.LEAF, curl: 0.35, mid: 0.5 });
    const hx = st.x, hy = st.y + 0.005, hz = st.z;
    const yellow = [0.98, 0.78, 0.12], dark = [0.1, 0.04, 0.12], gold = [0.96, 0.84, 0.2];
    for (let i = 0; i < 11; i++) leafQuad(gb, { ox: hx, oy: hy, oz: hz, a: (i / 11) * TAU, el: 0.2, len: 0.052, wid: 0.014, part: PART.PETAL, variant: 0, mid: 0.5 });
    for (let i = 0; i < 5; i++) leafQuad(gb, { ox: hx, oy: hy, oz: hz, a: (i / 5) * TAU + 0.3, el: 0.85, len: 0.05, wid: 0.045, part: PART.PETAL, variant: 1, mid: 0.55, curl: -0.05 });
    for (let i = 0; i < 5; i++) leafQuad(gb, { ox: hx, oy: hy, oz: hz, a: (i / 5) * TAU, el: 0.55, len: 0.03, wid: 0.03, part: PART.PETAL, variant: 2, mid: 0.6 });
    disc(gb, hx, hy + 0.003, hz, 0.013, 6, PART.CENTER, 0, yellow, 0.006);
    disc(gb, hx, hy + 0.003, hz, 0.012, 6, PART.CENTER, 1, dark, 0.008);
    disc(gb, hx, hy + 0.003, hz, 0.009, 6, PART.CENTER, 2, gold, 0.004);
    return gb.build();
  },
  // 2) espiga vertical: variante 0 lavanda, 1 tremoço, 2 dedaleira
  spike() {
    const gb = new GB(KIND.FLOWER, LAYER_FADE.spike), r = mulberry(97);
    const H = 0.62, st = blade(gb, { x: 0, z: 0, yaw: 0.4, h: H, w: 0.014, lean: 0.18, rows: [0, 0.3, 0.6, 0.85], part: PART.STEM, taper: 0.2 });
    for (let i = 0; i < 4; i++) leafQuad(gb, { ox: 0, oy: 0.005, oz: 0, a: i * 1.6 + r(), el: 0.7, len: 0.2, wid: 0.03, part: PART.LEAF, curl: 0.3, mid: 0.5 });
    const path = s => { const reach = H * 0.18 * s * s; return [Math.cos(0.4) * reach, H * s * (1 - 0.22 * 0.18 * s), Math.sin(0.4) * reach]; };
    const flo = (variant, n, s0, s1, size, drop) => {
      for (let i = 0; i < n; i++) {
        const s = s0 + (s1 - s0) * (i / (n - 1)), p = path(s), a = i * 2.4 + (variant === 2 ? 0 : 0), tt = 1 - (i / n) * 0.55;
        leafQuad(gb, { ox: p[0], oy: p[1], oz: p[2], a, el: variant === 2 ? -0.5 : 0.7, len: size * 1.4 * tt, wid: size * tt, part: PART.PETAL, variant, mid: 0.5, curl: drop });
      }
    };
    flo(0, 14, 0.62, 1.0, 0.03, 0.05);
    flo(1, 16, 0.5, 0.98, 0.05, 0.1);
    flo(2, 9, 0.55, 0.98, 0.075, 0.25);
    return gb.build();
  },
  // 3) buquê/cacho: hortênsia (domo de ~36 florzinhas em quadrados virados para fora)
  bouquet() {
    const gb = new GB(KIND.FLOWER, LAYER_FADE.bouquet), r = mulberry(101);
    const H = 0.3, st = blade(gb, { x: 0, z: 0, yaw: 2.2, h: H, w: 0.02, lean: 0.12, rows: [0, 0.4, 0.8], part: PART.STEM, taper: 0.1, variant: 0 });
    for (let i = 0; i < 6; i++) leafQuad(gb, { ox: 0, oy: 0.04 + (i % 3) * 0.08, oz: 0, a: i * 1.05 + r() * 0.3, el: 0.3, len: 0.17, wid: 0.1, part: PART.LEAF, curl: 0.3, mid: 0.5, variant: 0 });
    const cx = st.x, cy = st.y + 0.06, cz = st.z, R = 0.14, N = 38, ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 0.85, rad = Math.sqrt(Math.max(0, 1 - y * y)), th = i * ga;
      const nx = Math.cos(th) * rad, nz = Math.sin(th) * rad, ny = y;
      const px = cx + nx * R, py = cy + ny * R * 0.75, pz = cz + nz * R;
      const sx = -nz, sz = nx, s = 0.04, ux = -nx * ny, uy = 1 - ny * ny, uz = -nz * ny, ul = Math.hypot(ux, uy, uz) || 1;
      const a = gb.v(px - sx * s, py - (uy / ul) * s * 0.6, pz - sz * s, PART.PETAL, 0, -1, 0), b = gb.v(px + sx * s, py - (uy / ul) * s * 0.6, pz + sz * s, PART.PETAL, 0, 1, 0);
      const c = gb.v(px + (ux / ul) * s * 0.5 + sx * s * 0.5, py + (uy / ul) * s, pz + (uz / ul) * s * 0.5 + sz * s * 0.5, PART.PETAL, 1, 0, 0), d = gb.v(px + (ux / ul) * s * 0.5 - sx * s * 0.5, py + (uy / ul) * s, pz + (uz / ul) * s * 0.5 - sz * s * 0.5, PART.PETAL, 1, 0, 0);
      gb.t(a, b, c); gb.t(a, c, d);
    }
    lily(gb); yarrow(gb); tulip(gb);   // V9: variantes 1, 2 e 3
    return gb.build();
  },
  // 4) japonesas: variante 0 higanbana (lírio-aranha), 1 nanohana (canola), 2 íris, 3 lótus (na água)
  jp() {
    const gb = new GB(KIND.FLOWER, LAYER_FADE.jp), r = mulberry(103);
    // higanbana: haste nua + coroa de 6 pétalas recurvadas + 8 estames longos
    {
      const st = blade(gb, { x: 0, z: 0, yaw: 0.5, h: 0.46, w: 0.012, lean: 0.14, rows: [0, 0.4, 0.8], part: PART.STEM, variant: 0, taper: 0.1 });
      for (let i = 0; i < 6; i++) leafQuad(gb, { ox: st.x, oy: st.y, oz: st.z, a: (i / 6) * TAU, el: 0.55, len: 0.085, wid: 0.016, part: PART.PETAL, variant: 0, mid: 0.4, curl: 0.5 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.2, dx = Math.cos(a), dz = Math.sin(a), lx = -dz, lz = dx;
        const p0 = [st.x, st.y, st.z], p1 = [st.x + dx * 0.05, st.y + 0.07, st.z + dz * 0.05], p2 = [st.x + dx * 0.1, st.y + 0.115, st.z + dz * 0.1];
        const A = gb.v(p0[0] - lx * 0.003, p0[1], p0[2] - lz * 0.003, PART.STAMEN, 0, -1, 0), B = gb.v(p0[0] + lx * 0.003, p0[1], p0[2] + lz * 0.003, PART.STAMEN, 0, 1, 0);
        const C = gb.v(p1[0] - lx * 0.0022, p1[1], p1[2] - lz * 0.0022, PART.STAMEN, 0.5, -1, 0), D = gb.v(p1[0] + lx * 0.0022, p1[1], p1[2] + lz * 0.0022, PART.STAMEN, 0.5, 1, 0), T = gb.v(p2[0], p2[1], p2[2], PART.STAMEN, 1, 0, 0);
        gb.t(A, B, C); gb.t(B, D, C); gb.t(C, D, T);
      }
    }
    // nanohana: haste com 3 ramos, 11 florzinhas amarelas de 4 pétalas (quadrados girados)
    {
      const st = blade(gb, { x: 0, z: 0, yaw: 1.4, h: 0.52, w: 0.012, lean: 0.1, rows: [0, 0.4, 0.8], part: PART.STEM, variant: 1, taper: 0.1 });
      for (let i = 0; i < 2; i++) leafQuad(gb, { ox: 0, oy: 0.01, oz: 0, a: i * 3 + 0.5, el: 0.6, len: 0.14, wid: 0.05, part: PART.LEAF, curl: 0.3, mid: 0.5, variant: 1 });
      for (let i = 0; i < 11; i++) {
        const s = 0.55 + 0.45 * (i / 10), reach = 0.52 * 0.1 * s * s, py = 0.52 * s, a = i * 2.4, rad = 0.025 + 0.035 * (1 - i / 10);
        const px = Math.cos(1.4) * reach + Math.cos(a) * rad, pz = Math.sin(1.4) * reach + Math.sin(a) * rad, sz = 0.022;
        const A = gb.v(px - sz, py, pz, PART.PETAL, 1, 0, 1), B = gb.v(px, py + 0.004, pz - sz, PART.PETAL, 1, 0, 1), C = gb.v(px + sz, py, pz, PART.PETAL, 1, 0, 1), D = gb.v(px, py + 0.004, pz + sz, PART.PETAL, 1, 0, 1), M = gb.v(px, py + 0.008, pz, PART.CENTER, 0, 0, 1, 0, [0.85, 0.65, 0.1]);
        gb.t(A, B, M); gb.t(B, C, M); gb.t(C, D, M); gb.t(D, A, M);
      }
    }
    // íris: 3 pétalas eretas + 3 caídas com barba amarela + 3 folhas em espada
    {
      const st = blade(gb, { x: 0, z: 0, yaw: 0.9, h: 0.5, w: 0.014, lean: 0.12, rows: [0, 0.4, 0.8], part: PART.STEM, variant: 2, taper: 0.1 });
      for (let i = 0; i < 3; i++) {
        blade(gb, { x: (i - 1) * 0.02, z: 0, yaw: i * 2.1, h: 0.36 + i * 0.04, w: 0.032, lean: 0.35, rows: [0, 0.3, 0.6, 0.85], variant: 2, aux: 0 });
        leafQuad(gb, { ox: st.x, oy: st.y, oz: st.z, a: (i / 3) * TAU, el: 1.1, len: 0.075, wid: 0.045, part: PART.PETAL, variant: 2, mid: 0.5, curl: -0.1 });
        leafQuad(gb, { ox: st.x, oy: st.y, oz: st.z, a: (i / 3) * TAU + 1.05, el: -0.2, len: 0.08, wid: 0.05, part: PART.PETAL, variant: 2, mid: 0.5, curl: 0.35 });
        leafQuad(gb, { ox: st.x + Math.cos((i / 3) * TAU + 1.05) * 0.02, oy: st.y + 0.003, oz: st.z + Math.sin((i / 3) * TAU + 1.05) * 0.02, a: (i / 3) * TAU + 1.05, el: -0.05, len: 0.04, wid: 0.012, part: PART.CENTER, variant: 2, mid: 0.5, col: [0.95, 0.78, 0.15] });
      }
    }
    // lótus: folha-bóia (disco de 0,3 m) + flor de 10 pétalas em taça sobre haste curta
    {
      disc(gb, 0, 0.015, 0, 0.3, 14, PART.LEAF, 3, [0.18, 0.4, 0.2]);
      const st = blade(gb, { x: 0.05, z: 0.02, yaw: 2, h: 0.2, w: 0.016, lean: 0.1, rows: [0, 0.5], part: PART.STEM, variant: 3, taper: 0.1 });
      for (let i = 0; i < 10; i++) leafQuad(gb, { ox: st.x, oy: st.y, oz: st.z, a: (i / 10) * TAU, el: 0.95, len: 0.1, wid: 0.045, part: PART.PETAL, variant: 3, mid: 0.5, curl: -0.08 });
      for (let i = 0; i < 5; i++) leafQuad(gb, { ox: st.x, oy: st.y, oz: st.z, a: (i / 5) * TAU + 0.3, el: 1.25, len: 0.07, wid: 0.04, part: PART.PETAL, variant: 3, mid: 0.5 });
      disc(gb, st.x, st.y + 0.01, st.z, 0.02, 6, PART.CENTER, 3, [0.97, 0.8, 0.2], 0.012);
    }
    return gb.build();
  },
  // 5) miúdas silvestres: variante 0 dente-de-leão (flor), 1 dente-de-leão (bola de sementes), 2 miosótis
  small() {
    const gb = new GB(KIND.FLOWER, LAYER_FADE.small), r = mulberry(107);
    for (let i = 0; i < 5; i++) leafQuad(gb, { ox: 0, oy: 0.01, oz: 0, a: (i / 5) * TAU + r(), el: 0.3, len: 0.11, wid: 0.035, part: PART.LEAF, curl: 0.3, mid: 0.5, variant: i < 5 ? -1 : -1 });
    const st = blade(gb, { x: 0, z: 0, yaw: 0.8, h: 0.24, w: 0.008, lean: 0.35, rows: [0, 0.4, 0.75], part: PART.STEM, taper: 0.2, variant: -2 });
    // flor: disco de 12 agulhas amarelas
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU, dx = Math.cos(a), dz = Math.sin(a);
      const A = gb.v(st.x - dz * 0.004, st.y, st.z + dx * 0.004, PART.PETAL, 0, -1, 0), B = gb.v(st.x + dz * 0.004, st.y, st.z - dx * 0.004, PART.PETAL, 0, 1, 0), T = gb.v(st.x + dx * 0.034, st.y + 0.014, st.z + dz * 0.034, PART.PETAL, 1, 0, 0);
      gb.t(A, B, T);
    }
    // bola de sementes: 10 filamentos em todas as direções + miolo
    const seed = [0.93, 0.93, 0.9];
    for (let i = 0; i < 10; i++) {
      const th = i * 2.4, y = 1 - (i / 9) * 1.9, rad = Math.sqrt(Math.max(0, 1 - y * y)), dx = Math.cos(th) * rad, dz = Math.sin(th) * rad;
      const A = gb.v(st.x - dz * 0.004, st.y, st.z + dx * 0.004, PART.SEED, 0, -1, 1, 0, seed), B = gb.v(st.x + dz * 0.004, st.y, st.z - dx * 0.004, PART.SEED, 0, 1, 1, 0, seed), T = gb.v(st.x + dx * 0.04, st.y + y * 0.04 + 0.01, st.z + dz * 0.04, PART.SEED, 1, 0, 1, 0, seed);
      gb.t(A, B, T);
    }
    bead(gb, st.x, st.y + 0.005, st.z, 0.01, PART.SEED, 1, [0.7, 0.68, 0.6]);
    // miosótis: 3 ramos curtos com 5 florzinhas
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + 0.5, b = blade(gb, { x: 0, z: 0, yaw: a, h: 0.2 + k * 0.03, w: 0.006, lean: 0.55, rows: [0, 0.5], part: PART.STEM, variant: 2, taper: 0.2 });
      for (let q = 0; q < 2; q++) {
        const px = b.x + Math.cos(a + q * 3) * 0.015, pz = b.z + Math.sin(a + q * 3) * 0.015, py = b.y - q * 0.02, s = 0.016;
        const A = gb.v(px - s, py, pz, PART.PETAL, 1, 0, 2), B = gb.v(px, py + 0.003, pz - s, PART.PETAL, 1, 0, 2), C = gb.v(px + s, py, pz, PART.PETAL, 1, 0, 2), D = gb.v(px, py + 0.003, pz + s, PART.PETAL, 1, 0, 2), M = gb.v(px, py + 0.006, pz, PART.CENTER, 0, 0, 2, 0, [0.98, 0.85, 0.2]);
        gb.t(A, B, M); gb.t(B, C, M); gb.t(C, D, M); gb.t(D, A, M);
      }
    }
    cornflower(gb);   // V9: variante 3
    return gb.build();
  },

  // ---- P1: cobertura de solo (camada 1 estendida) — UMA malha, 4 variantes escolhidas por instância (aTint.a):
  //   0 = trevo em manta (6 folhas de 3 lóbulos), 1 = musgo de chão (almofadas baixas), 2 = folhas caídas, 3 = pétalas caídas.
  // Tudo KIND.UNDER (sem a regra de 3–5 lâminas do tufo), rente ao chão (≤ ~8 cm) e com ~140 vértices por instância.
  // Cores: tudo PART.PETAL (cor vem do tint da instância e ignora o gradiente de altura/raiz; u escurece a borda e clareia o topo).
  cover() {
    const gb = new GB(KIND.UNDER, LAYER_FADE.cover), r = mulberry(131);
    // 0) trevo: pecíolo (triângulo fino) + 3 folíolos arredondados quase planos, mais baixos no meio da manta
    for (let i = 0; i < 5; i++) {
      const a = r() * TAU, rad = Math.sqrt(r()) * 0.09, px = Math.cos(a) * rad, pz = Math.sin(a) * rad, h = 0.03 + r() * 0.04, ya = r() * TAU;
      const lx = -Math.sin(ya) * 0.003, lz = Math.cos(ya) * 0.003;
      const A = gb.v(px - lx, 0.002, pz - lz, PART.STEM, 0, -1, 0), B = gb.v(px + lx, 0.002, pz + lz, PART.STEM, 0, 1, 0), T = gb.v(px, h, pz, PART.STEM, 1, 0, 0);
      gb.t(A, B, T);
      for (let k = 0; k < 3; k++) ovalLeaf(gb, { ox: px, oy: h, oz: pz, a: ya + k * (TAU / 3), el: 0.08 + r() * 0.2, len: 0.05 + r() * 0.016, wid: 0.056 + r() * 0.014, part: PART.PETAL, variant: 0, curl: 0.12 });
    }
    // 1) musgo: 3 lóbulos sobrepostos (anel de base, anel do meio, topo), irregulares
    for (const [cx, cz, R, H] of [[0, 0, 0.12, 0.036], [0.09, 0.05, 0.085, 0.028], [-0.075, 0.06, 0.08, 0.026]]) {
      const N = 7;
      const base = [], mid = [], ph = r() * TAU;
      for (let i = 0; i < N; i++) {
        const an = ph + (i / N) * TAU + (r() - 0.5) * 0.35, rj = R * (0.82 + r() * 0.36);
        base.push(gb.v(cx + Math.cos(an) * rj, 0.004, cz + Math.sin(an) * rj, PART.PETAL, 0, 0, 1));
        mid.push(gb.v(cx + Math.cos(an) * rj * 0.68, H * (0.62 + r() * 0.2), cz + Math.sin(an) * rj * 0.68, PART.PETAL, 0.34, 0, 1));
      }
      const top = gb.v(cx + (r() - 0.5) * 0.02, H, cz + (r() - 0.5) * 0.02, PART.PETAL, 1, 0, 1);
      for (let i = 0; i < N; i++) {
        const n = (i + 1) % N;
        gb.t(base[i], mid[i], base[n]); gb.t(base[n], mid[i], mid[n]); gb.t(mid[i], top, mid[n]);
      }
    }
    // 2) folhas caídas: 4 folhas em losango deitadas (u = 0 na ponta do pecíolo → escurece; ponta clareia)
    for (let i = 0; i < 4; i++) {
      const a = r() * TAU, rad = Math.sqrt(r()) * 0.15;
      leafQuad(gb, { ox: Math.cos(a) * rad, oy: 0.012 + r() * 0.02, oz: Math.sin(a) * rad, a: r() * TAU, el: 0.02 + r() * (i === 3 ? 0.4 : 0.12), len: 0.085 + r() * 0.05, wid: 0.05 + r() * 0.03, part: PART.PETAL, variant: 2, mid: 0.48, curl: 0.04 });
    }
    // 3) pétalas caídas: 6 pétalas pequenas, algumas levemente curvadas
    for (let i = 0; i < 6; i++) {
      const a = r() * TAU, rad = Math.sqrt(r()) * 0.14;
      leafQuad(gb, { ox: Math.cos(a) * rad, oy: 0.008 + r() * 0.014, oz: Math.sin(a) * rad, a: r() * TAU, el: 0.04 + r() * 0.22, len: 0.034 + r() * 0.014, wid: 0.022 + r() * 0.01, part: PART.PETAL, variant: 3, mid: 0.5, curl: r() * 0.2 });
    }
    return gb.build();
  },
};

const _geo = {};
/** Geometria compartilhada do arquétipo (cache): 'ground'|'tuft'|'tall'|'reed'|'fern'|'bush'|'weed'|'rock'|'cup'|'spike'|'bouquet'|'jp'|'small'. */
export function archetypeGeometry(name) { return _geo[name] ||= BUILD[name](); }

// ---------------------------------------------------------------- espécies e zonas cromáticas
/** [id, rótulo, arquétipo, variante, cores (hex), altura relativa (min,max), habitat] — o índice é o código da espécie. */
export const SPECIES = [
  { id: 'daisy', label: 'Margarida', arch: 'cup', variant: 0, colors: ['#f7f4ec', '#fbf8f0', '#f2efe6'], h: [0.9, 1.25] },
  { id: 'poppy', label: 'Papoula', arch: 'cup', variant: 1, colors: ['#d9241a', '#e5321f', '#cf1d1a'], h: [0.9, 1.3] },
  { id: 'buttercup', label: 'Botão-de-ouro', arch: 'cup', variant: 2, colors: ['#f3c81a', '#f6d12a', '#efbe12'], h: [0.7, 1.0] },
  { id: 'lavender', label: 'Lavanda', arch: 'spike', variant: 0, colors: ['#8b62c9', '#7a58bd', '#9a72d2'], h: [0.8, 1.2] },
  { id: 'lupine', label: 'Tremoço', arch: 'spike', variant: 1, colors: ['#5668d8', '#8a63d6', '#c25fa6'], h: [0.9, 1.3] },
  { id: 'foxglove', label: 'Dedaleira', arch: 'spike', variant: 2, colors: ['#c86ab3', '#e3a0c8', '#b95aa6'], h: [1.1, 1.6] },
  { id: 'hydrangea', label: 'Hortênsia', arch: 'bouquet', variant: 0, colors: ['#78a8ea', '#9f8fe3', '#b9a0ea'], h: [0.85, 1.3] },
  { id: 'higanbana', label: 'Higanbana', arch: 'jp', variant: 0, colors: ['#d4202c', '#e0262e', '#c91a28'], h: [0.9, 1.25] },
  { id: 'nanohana', label: 'Nanohana', arch: 'jp', variant: 1, colors: ['#f3d21a', '#f7da2c', '#eec812'], h: [0.9, 1.3] },
  { id: 'iris', label: 'Íris', arch: 'jp', variant: 2, colors: ['#6c49c9', '#7d58d6', '#5f40bd'], h: [0.9, 1.25], wet: true },
  { id: 'lotus', label: 'Lótus', arch: 'jp', variant: 3, colors: ['#f6b8d4', '#fbd5e5', '#f2a6c8'], h: [0.9, 1.2], water: true },
  { id: 'dandelion', label: 'Dente-de-leão', arch: 'small', variant: 0, colors: ['#f4c20d', '#f7cc1a'], h: [0.8, 1.2], scatter: true },
  { id: 'dandelionSeeds', label: 'Dente-de-leão (sementes)', arch: 'small', variant: 1, colors: ['#ebeae4'], h: [0.8, 1.2], scatter: true },
  { id: 'forgetmenot', label: 'Miosótis', arch: 'small', variant: 2, colors: ['#7aa9ee', '#9bbcf2', '#6c9be6'], h: [0.8, 1.2], scatter: true },
  { id: 'cosmos', label: 'Cosmos', arch: 'cup', variant: 0, colors: ['#f06aa2', '#f58bb8', '#ee5a98'], h: [1.0, 1.4] },
  { id: 'wildwhite', label: 'Florzinha branca', arch: 'small', variant: 2, colors: ['#f7f7f2', '#fbfbf6'], h: [0.8, 1.1], scatter: true },
  // V9 (P2b): novas, sempre no fim (o índice é o código salvo/sorteado; BIOMES.zones não muda)
  { id: 'lily', label: 'Lírio', arch: 'bouquet', variant: 1, colors: ['#fbf3ea', '#f4b8c8', '#f08a3c'], h: [0.85, 1.15] },
  { id: 'yarrow', label: 'Milefólio', arch: 'bouquet', variant: 2, colors: ['#f5f1e4', '#e9c7d0'], h: [0.85, 1.2] },
  { id: 'tulip', label: 'Tulipa', arch: 'bouquet', variant: 3, colors: ['#d8262c', '#f2c230', '#e77fb0', '#6a2a6e'], h: [0.85, 1.15] },
  { id: 'cornflower', label: 'Centáurea', arch: 'small', variant: 3, colors: ['#3f63d8', '#5a7be6'], h: [0.85, 1.2] },
];
export const SPECIES_INDEX = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));
const SI = SPECIES_INDEX;
const _hexCache = new Map();
export const speciesColor = (sp, k) => { const h = sp.colors[k % sp.colors.length]; let c = _hexCache.get(h); if (!c) { c = hexRGB(h); _hexCache.set(h, c); } return c; };

/** P1: cores da cobertura de solo por bioma. clover = trevo; leaves = folhas caídas por grupo [peso, cores…] (secas outonais, oliva, ferrugem);
 *  petals = pétalas caídas; petalP = fração das instâncias de serapilheira que são pétalas (resto = folhas). */
const COVER_MEDIEVAL = {
  clover: ['#5aa83e', '#4d9a36', '#68b24a', '#78b84c', '#55a040'], moss: ['#5f9a38', '#6aa63e', '#4f8a34', '#74a840'],
  leaves: [[0.46, '#9a6a2c', '#8a5a24', '#b07a30', '#7a4a1e', '#a8762a'], [0.3, '#6a8a2e', '#587a28', '#7a9a34'], [0.24, '#b8581c', '#a84a18', '#c8781e']],
  petals: ['#f7f3e6', '#efe8d2'], petalP: 0,
};
const COVER_JAPAN = {
  clover: ['#5ba348', '#4e9a42', '#66ae52'], moss: ['#3f9a58', '#4aa862', '#58a868', '#3a8a50'],
  leaves: [[0.5, '#b3281c', '#c8401c', '#a02418', '#d0561e'], [0.25, '#e0b52a', '#d8a424'], [0.25, '#8a5a24', '#9a6a2c', '#7a4a1e']],
  petals: ['#f6bfd0', '#f9d3de', '#f2a9bf', '#fbe3ea', '#f4b2c6'], petalP: 0.62,
};
const COVER_CITY = {
  clover: ['#5ea646', '#68b24a'], moss: ['#5f9a38', '#4f8a34'],
  leaves: [[0.6, '#8a6a30', '#7a5a28', '#9a7a34'], [0.4, '#6a8a2e', '#587a28']],
  petals: ['#f7f3e6'], petalP: 0,
};

/** Bioma → mistura de camadas, ordem das zonas de flor e cores das plumas. */
export const BIOMES = {
  // vila medieval / Irlanda: verde rico, campos floridos, trigo silvestre, juncos
  medieval: {
    mix: { ground: 1, tuft: 1, tall: 0.85, reed: 1, fern: 1, bush: 1, weed: 1, rock: 1, flowers: 1, clover: 1, moss: 0.9, litter: 1 },
    zones: [SI.daisy, SI.buttercup, SI.poppy, SI.dandelion, SI.lavender, SI.daisy, SI.lupine, SI.buttercup, SI.poppy, SI.foxglove, SI.forgetmenot, SI.hydrangea],
    wetZone: SI.forgetmenot, tall: [[1, 0.8], [0, 0.2]], plume: { 0: ['#e8e4d4', '#d8d2b4'], 1: ['#d8b24a', '#caa23c', '#e0c060'] },
    cover: COVER_MEDIEVAL,
  },
  // Japão: susuki prateado, bambu baixo, higanbana, nanohana, íris
  japan: {
    mix: { ground: 1, tuft: 0.9, tall: 1.5, reed: 1, fern: 1.2, bush: 0.6, weed: 0.8, rock: 1, flowers: 1, clover: 0.35, moss: 1.5, litter: 1.2 },
    zones: [SI.higanbana, SI.higanbana, SI.nanohana, SI.cosmos, SI.nanohana, SI.higanbana, SI.lavender, SI.cosmos],
    wetZone: SI.iris, tall: [[0, 0.8], [1, 0.2]], plume: { 0: ['#ece9dc', '#ddd5b0', '#f4f0e4', '#d6c98f'], 1: ['#cdb95a', '#b9a24a'] },
    cover: COVER_JAPAN,
  },
  // cidade moderna: só canteiros e praças (pouca grama, sem mato alto)
  city: {
    mix: { ground: 0.9, tuft: 0.5, tall: 0, reed: 0, fern: 0, bush: 0.3, weed: 0.3, rock: 0, flowers: 0.35, clover: 0.25, moss: 0.1, litter: 0.35 },
    zones: [SI.daisy, SI.poppy, SI.buttercup, SI.cosmos], wetZone: SI.daisy, tall: [[1, 1]], plume: { 0: ['#e8e4d4'], 1: ['#d8b24a'] },
    cover: COVER_CITY,
  },
};
export function biomeOf(id) { return BIOMES[id] || BIOMES.medieval; }

// ---------------------------------------------------------------- V9 (P2b): catálogo do painel "Flora"
/** Flores (todas as SPECIES, na mesma ordem) + folhagens (leaf: true, fora de SPECIES). O lótus segue com water: true (só na água). */
export const FLORA_CATALOG = [
  ...SPECIES.map(s => ({ id: s.id, label: s.label, arch: s.arch, variant: s.variant, colors: s.colors, h: s.h, ...(s.water ? { water: true } : {}) })),
  { id: 'clover', label: 'Trevo em manta', arch: 'cover', variant: 0, colors: COVER_MEDIEVAL.clover, h: [1.1, 2.0], leaf: true },
  { id: 'fern', label: 'Samambaia', arch: 'fern', variant: 0, colors: ['#4c7a31'], h: [0.7, 1.3], leaf: true },
  { id: 'broadleaf', label: 'Erva de folha larga', arch: 'weed', variant: 0, colors: ['#4c7a31'], h: [0.7, 1.4], leaf: true },
  { id: 'sorrel', label: 'Trevo de três folhas', arch: 'weed', variant: 1, colors: ['#4c7a31'], h: [0.7, 1.4], leaf: true },
];
export const CATALOG_BY_ID = Object.fromEntries(FLORA_CATALOG.map(e => [e.id, e]));

const toSRGB = v => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));
/** Ícone da espécie desenhado da própria geometria (projeção ortográfica, de trás para a frente) num canvas 2D, em [0, size]². */
export function drawSpeciesIcon(ctx2d, id, size) {
  const e = CATALOG_BY_ID[id];
  if (!e) return false;
  const out = { pos: [], col: [], nor: [], idx: [] };
  bakeFlower(out, e, hexRGB(e.colors[0]), 0, 0, 0, 0.6, 1);
  const cp = Math.cos(0.62), sp = Math.sin(0.62), n = out.pos.length / 3, P = out.pos, sx = [], sy = [], sd = [];
  let ymax = 0;
  for (let i = 0; i < n; i++) { const y = P[i * 3 + 1], z = P[i * 3 + 2]; if (y > ymax) ymax = y; sx.push(P[i * 3]); sy.push(z * sp - y * cp); sd.push(y * sp + z * cp); }
  // enquadramento: na flor, a cabeça (parte de cima); na folhagem, a planta inteira
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    if (!e.leaf && P[i * 3 + 1] < ymax * 0.62) continue;
    x0 = Math.min(x0, sx[i]); x1 = Math.max(x1, sx[i]); y0 = Math.min(y0, sy[i]); y1 = Math.max(y1, sy[i]);
  }
  const span = Math.max(x1 - x0, y1 - y0, 0.02) * (e.leaf ? 1.08 : 1.3), k = size / span, ox = size / 2 - (x0 + x1) / 2 * k, oy = size / 2 - (y0 + y1) / 2 * k;
  const tris = [];
  for (let t = 0; t < out.idx.length; t += 6) { const a = out.idx[t], b = out.idx[t + 1], c = out.idx[t + 2]; tris.push([sd[a] + sd[b] + sd[c], a, b, c]); } // bakeFlower repete o triângulo invertido: um de cada par
  tris.sort((p, q) => p[0] - q[0]);
  ctx2d.save();
  ctx2d.beginPath(); ctx2d.rect(0, 0, size, size); ctx2d.clip();
  ctx2d.clearRect(0, 0, size, size);
  ctx2d.lineWidth = Math.max(0.5, size / 96); ctx2d.lineJoin = 'round';
  for (const [, a, b, c] of tris) {
    const light = 0.82 + 0.3 * Math.abs(out.nor[a * 3 + 1] * 0.8 + out.nor[a * 3 + 2] * 0.45);
    const rgb = [0, 1, 2].map(j => toSRGB((out.col[a * 3 + j] + out.col[b * 3 + j] + out.col[c * 3 + j]) / 3 * light));
    ctx2d.fillStyle = ctx2d.strokeStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    ctx2d.beginPath();
    ctx2d.moveTo(ox + sx[a] * k, oy + sy[a] * k); ctx2d.lineTo(ox + sx[b] * k, oy + sy[b] * k); ctx2d.lineTo(ox + sx[c] * k, oy + sy[c] * k);
    ctx2d.closePath(); ctx2d.fill(); ctx2d.stroke();
  }
  ctx2d.restore();
  return true;
}

/**
 * Zona cromática no ponto: tapetes/faixas por espécie que se fundem nas bordas (a fronteira sorteia a vizinha por flor).
 * Devolve o índice da espécie (SPECIES). u = número 0..1 determinístico da instância.
 */
export function zoneSpeciesAt(biome, x, z, seed, u) {
  const zs = biome.zones, K = zs.length;
  // domínio distorcido: faixas sinuosas em vez de manchas redondas
  const wx = x + (noise2(x * 0.021 + 3.1, z * 0.021, seed + 5) - 0.5) * 38, wz = z + (noise2(x * 0.021, z * 0.021 + 8.7, seed + 6) - 0.5) * 38;
  const n = sstep(0.18, 0.82, fbm2(wx * 0.031, wz * 0.031, seed + 3));
  let f = n * K + (u - 0.5) * 0.34;       // a faixa de fusão de ~0,34 zona
  const idx = Math.max(0, Math.min(K - 1, Math.floor(f)));
  return zs[idx];
}
/** Tapete: 0..1, onde há flor (manchas grandes e vazios entre elas). */
export function carpetAt(x, z, seed) {
  const wx = x + (noise2(x * 0.05 + 1.7, z * 0.05, seed + 15) - 0.5) * 14, wz = z + (noise2(x * 0.05, z * 0.05 + 4.1, seed + 16) - 0.5) * 14;
  return sstep(0.5, 0.74, fbm2(wx * 0.07 + 17, wz * 0.07 - 9, seed + 12));
}

// ---------------------------------------------------------------- V9 (P2b): regras dos campos (anel e malha sem anel)
export const fieldDepth = f => (f.shape === 'round' ? f.w : f.d);
export const fieldArea = f => (f.shape === 'round' ? Math.PI * f.w * f.w / 4 : f.shape === 'oval' ? Math.PI * f.w * f.d / 4 : f.w * f.d);
/** Largura da borda que se esfuma (m). */
export const fieldSoft = f => f.soft ?? Math.min(2, 0.12 * Math.min(f.w, fieldDepth(f)));
/** Distância com sinal (m) da borda do campo, negativa dentro (coordenadas locais). */
export function fieldSDF(f, lx, lz) {
  if (f.shape === 'round') return Math.hypot(lx, lz) - f.w / 2;
  if (f.shape === 'oval') return (Math.hypot(lx / (f.w / 2), lz / (f.d / 2)) - 1) * Math.min(f.w, f.d) / 2;
  return Math.max(Math.abs(lx) - f.w / 2, Math.abs(lz) - f.d / 2);
}
/** Borda irregular e rala. Decidida pela posição (não gasta sorteio): mudar a borda não mexe nas flores do miolo. */
export function fieldKeep(f, sdf, x, z) {
  const soft = fieldSoft(f);
  if (soft <= 0) return true;
  const d = sdf + (fbm2(x * 0.6, z * 0.6, 61) - 0.5) * soft;
  return hash3(Math.floor(x * 16), Math.floor(z * 16), (f.seed | 0) + 57) < 1 - sstep(-soft, 0, d);
}
/** Espécies (do catálogo), cores e distribuição de um campo: a mistura dele (f.mix) ou, sem ela, a paleta em faixas. */
export function fieldSpecies(f) {
  const m = f.mix && f.mix.mode !== 'auto' ? f.mix : null;
  const pal = () => (FIELD_PALETTES[f.palette] || FIELD_PALETTES.mix).map(i => CATALOG_BY_ID[SPECIES[i].id]);
  if (!m) return { list: pal(), hex: [], mono: false, even: false, carpet: false };
  if (m.mode === 'none') return { list: [], hex: [], mono: false, even: false, carpet: false };
  let list = (m.sp || []).map(id => CATALOG_BY_ID[id]).filter(e => e && !e.water);
  if (!list.length) list = pal();
  return { list, hex: m.mode === 'species' ? [] : m.cols || [], mono: m.mode === 'mono', even: m.spread === 'even', carpet: m.spread === 'carpet' };
}
/** Qual espécie da lista nasce em (x, z): faixas que se fundem (ou sorteio por planta, 'even'). r = gerador da varredura. */
export function fieldIndex(plan, f, x, z, seed, r) {
  const K = plan.list.length;
  const zn = plan.even ? r() : Math.max(0, Math.min(0.999, (fbm2(x * 0.16 + (f.seed || 1) * 3.1, z * 0.16, seed + 11) - 0.22) / 0.56 + (r() - 0.5) * 0.1)); // estica o ruído para usar a lista toda
  return Math.max(0, Math.min(K - 1, Math.floor(zn * K)));
}

// ---------------------------------------------------------------- flores "assadas" (prop flowerfield sem terreno)
/** Paletas do prop 'flowerfield' → espécies (em ordem de zona). */
export const FIELD_PALETTES = {
  mix: [SI.daisy, SI.poppy, SI.buttercup, SI.lupine, SI.cosmos, SI.lavender, SI.hydrangea, SI.forgetmenot],
  rosa: [SI.cosmos, SI.foxglove, SI.cosmos, SI.lupine],
  branco: [SI.daisy, SI.wildwhite, SI.daisy, SI.dandelionSeeds],
  amarelo: [SI.buttercup, SI.nanohana, SI.dandelion, SI.buttercup],
  azul: [SI.forgetmenot, SI.hydrangea, SI.lupine, SI.forgetmenot],
  vermelho: [SI.poppy, SI.higanbana, SI.poppy],
  roxo: [SI.lavender, SI.iris, SI.lupine, SI.lavender],
};

const PART_STEM = [0.2, 0.38, 0.15], PART_LEAF = [0.26, 0.45, 0.19];
/**
 * Acrescenta UMA flor (arquétipo + espécie) a listas de vértices para um mesh estático com cor por vértice:
 * out = { pos: [], col: [], nor: [], idx: [] } (índices nos dois sentidos: aparece de qualquer lado sem dupla face).
 * (x, y, z) = pé da planta, yaw, escala (altura), tint = [r,g,b] das pétalas.
 */
export function bakeFlower(out, sp, tint, x, y, z, yaw, scale) {
  const g = archetypeGeometry(sp.arch), P = g.attributes.position.array, N = g.attributes.normal.array, A = g.attributes.aVert.array, B = g.attributes.aVert2.array, C = g.attributes.aCol.array, I = g.index.array;
  const n = g.attributes.position.count, map = new Int32Array(n).fill(-1), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const sh = (Math.sin(x * 12.9 + z * 78.2) * 43758.5453) % 1;
  const jitter = 0.92 + 0.16 * (sh - Math.floor(sh));
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k], b = I[k + 1], c = I[k + 2];
    const show = q => { const v = B[q * 4 + 2]; return v === -2 ? sp.variant < 3 : v < 0 || v === sp.variant; };
    if (!(show(a) && show(b) && show(c))) continue;
    for (const q of [a, b, c]) {
      if (map[q] >= 0) continue;
      const lx = P[q * 3] * scale, ly = P[q * 3 + 1] * scale, lz = P[q * 3 + 2] * scale;
      const part = A[q * 4 + 1], t = A[q * 4];
      let col;
      if (part === PART.PETAL || part === PART.PLUME || part === PART.BERRY || part === PART.STAMEN) { const k2 = part === PART.STAMEN ? 1.15 : (0.78 + 0.3 * Math.min(1, B[q * 4] + 0.35)) * jitter; col = [Math.min(1, tint[0] * k2), Math.min(1, tint[1] * k2), Math.min(1, tint[2] * k2)]; }
      else if (part === PART.CENTER || part === PART.SEED || part === PART.ROCK) col = [C[q * 3], C[q * 3 + 1], C[q * 3 + 2]];
      else if (part === PART.STEM) col = PART_STEM;
      else col = [PART_LEAF[0] * (0.7 + 0.5 * t), PART_LEAF[1] * (0.7 + 0.5 * t), PART_LEAF[2] * (0.7 + 0.5 * t)];
      map[q] = out.pos.length / 3;
      out.pos.push(x + cy * lx - sy * lz, y + ly, z + sy * lx + cy * lz);
      out.col.push(col[0], col[1], col[2]);
      const nx = N[q * 3], nz = N[q * 3 + 2];
      out.nor.push(cy * nx - sy * nz, N[q * 3 + 1], sy * nx + cy * nz);
    }
    out.idx.push(map[a], map[b], map[c], map[a], map[c], map[b]);
  }
}

// ---------------------------------------------------------------- campos de flor do mestre (prop 'flowerfield') × anel do terreno
/** Registro ponte: o prop registra o campo (forma, paleta, posição); o anel de flora do terreno gera as flores dele (sem malha
 *  própria → o limite de ~14 desenhos vale também com campos do mestre). Sem terreno na cena o prop assa a própria malha. */
export const FIELD_REG = {
  fields: new Map(), rings: new Set(),
  active() { return this.rings.size > 0; },
  add(id, f) { this.fields.set(id, f); for (const r of this.rings) r.addField(id, f); },
  remove(id) { this.fields.delete(id); for (const r of this.rings) r.removeField(id); },
  attach(ring) { this.rings.add(ring); for (const [id, f] of this.fields) ring.addField(id, f); },
  detach(ring) { this.rings.delete(ring); },
};
