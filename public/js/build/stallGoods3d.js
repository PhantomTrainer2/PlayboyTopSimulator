// V8 (D2, 5.2c) — MERCADORIAS 3D das barracas e tendas medievais: nada de bancada vazia. Cada tipo de loja ganha
//   - bancada INCLINADA (tábua com batente na frente) com a mercadoria principal expostas em caixotes/bandejas inclinados;
//   - prateleira(s) de fundo, fileira pendurada na viga da frente (cordas, ganchos) e volumes no chão dos lados
//     (barris, sacos, cestos, caixotes) — tudo geometria FUNDIDA numa malha só por tipo (cor por vértice, material
//     `vcol` compartilhado: nenhum programa de shader novo; o cache de `colored()` faz barracas iguais dividirem a malha).
// Quem desenha: build/castleAssets.js (market-tent com `tiers`) e engine/assetStalls.js (market-stall, estilos medieval e fantasia).
// Dados puros das lojas continuam em places/stallGoods.js (o servidor não carrega three.js).
import * as THREE from 'three';
import { rng, mat } from './kit3d.js';
import { newOut, toGeometry, leafStrip, patch, grid, prng, shade, mix } from './plantKit.js';
import { bakeFlower, SPECIES, SPECIES_INDEX } from './floraArchetypes.js';
import { WIND_U, WIND_GLSL, WAVE_GLSL, SWAY_GLSL, SWAY } from '../engine/wind.js';

const PI = Math.PI;
const tmp = g => { g.userData.temp = true; return g; };

// ---------------------------------------------------------------- paleta
const WOOD = ['#7a5230', '#6b4426', '#8a6038', '#5e3c22'], DARK = '#3d2a18', WICK = '#b88a50', HOOP = '#3a3a3a', IRONC = '#4a4d52', STEEL = '#b9bec6';
const mixc = (a, b, t) => { const A = new THREE.Color(a), B = new THREE.Color(b); return '#' + A.lerp(B, t).getHexString(); };
/** tipo da tenda (castleAssets) → tipo de barraca (places/stallGoods.js) */
export const TENT_KIND = { fruit: 'fruit', bread: 'bread', cloth: 'cloth', pots: 'pottery', apoth: 'herbs', fish: 'fish', meat: 'butcher', smith: 'smith', tavern: 'wine' };

/**
 * Quadro de referência (coordenadas locais da barraca; frente = +Z; y = chão).
 *  top: altura do tampo; hw: meia largura útil; zc/zd: centro e profundidade da bancada; zf: borda da frente;
 *  shelves: [{ y, z }] prateleiras de fundo; hang: { y, z } viga da frente (ponta das cordas); floor: { z, x } volumes no chão.
 */
export const STALL_FRAME = { top: 0.91, hw: 0.98, zc: 0.34, zd: 0.62, zf: 0.66, shelves: [{ y: 1.45, z: -0.2 }], hang: { y: 2.25, z: 0.9 }, floor: { z: 1.0, x: 1.2 }, slope: 0.3 };
export const TENT_FRAME = { top: 0.88, hw: 1.2, zc: 0.56, zd: 0.66, zf: 0.92, shelves: [{ y: 0.99, z: -1.05 }, { y: 1.54, z: -1.05 }], hang: { y: 1.95, z: 1.18 }, floor: { z: 1.6, x: 1.3 }, slope: 0.3 };

// ---------------------------------------------------------------- V9 (4.1, P5b): plantas de verdade (compartilhado com a vila, o cyber e os lugares)
// As plantas saem do build/plantKit.js com cor por vértice e entram na MESMA malha da peça (nenhum desenho a mais).
// uv.y >= 100 marca vértice de planta: uv.x = altura relativa (0 = preso) e uv.y - 100 = altura da haste em metros (0 = parada).
// uv (e não um atributo novo) porque o mergeStatic junta as malhas guardando só posição, normal, uv e cor.

/** Geometria cujo clone ignora a troca de cor: o add() de kit3d.colored pintaria a peça inteira de uma cor só. */
function keepColor(g) {
  g.userData.temp = true;
  g.clone = () => {
    const c = new THREE.BufferGeometry().copy(g);
    c.setAttribute = (name, attr) => name === 'color' ? c : THREE.BufferGeometry.prototype.setAttribute.call(c, name, attr);
    return c;
  };
  return g;
}
/**
 * Plantas dentro do fill de um colored(): fill(out, sway). sway(from, y0, h, k) faz balançar os vértices criados desde
 * `from` (= out.pos.length / 3 antes deles): presos em y0, ponta em y0 + h. Sem sway a planta fica parada.
 */
export function addPlants(add, fill) {
  const out = newOut();
  const sway = (from, y0, h, k = null) => {
    for (let i = from; i < out.pos.length / 3; i++) {
      out.uv[i * 2] = k ?? Math.max(0, Math.min(1.25, (out.pos[i * 3 + 1] - y0) / h));
      out.uv[i * 2 + 1] = 100 + h;
    }
  };
  fill(out, sway);
  const n = out.pos.length / 3;
  if (!n) return;
  for (let i = 0; i < n; i++) if (out.uv[i * 2 + 1] === undefined) { out.uv[i * 2] = 0; out.uv[i * 2 + 1] = 100; }
  add(keepColor(toGeometry(out)), '#ffffff');
}
/** Material de cor por vértice que balança os vértices marcados (mesma função de vento de toda a vegetação). Um programa só. */
export const swayMat = (rough, metal, kind) => mat(`vttplant${rough},${metal},${kind}`, () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal });
  const u = { uPlantK: { value: new THREE.Vector2(...SWAY[kind]) } };
  m.onBeforeCompile = (sh, r) => {
    THREE.Material.prototype.onBeforeCompile.call(m, sh, r); // remendos globais (chuva/neve, cel-shading)
    Object.assign(sh.uniforms, WIND_U, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uPlantK;\n' + WIND_GLSL + WAVE_GLSL + SWAY_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      if (uv.y > 100.001) {
        mat4 vpM = modelMatrix;
        #ifdef USE_BATCHING
        vpM = vpM * batchingMatrix;
        #endif
        #ifdef USE_INSTANCING
        vpM = vpM * instanceMatrix;
        #endif
        vec3 vpW = (vpM * vec4(transformed, 1.0)).xyz;
        mat3 vpR = mat3(vpM); float vpS = max(dot(vpR[1], vpR[1]), 1e-6);
        // fase contínua no espaço: vértices vizinhos andam juntos (folha não rasga), plantas distantes não
        vec2 vpL = vttLean(vpW.xz, dot(vpW.xz, vec2(0.49, 0.37)), uPlantK.x, uPlantK.y);
        transformed += transpose(vpR) * vttArc(vpL, (uv.y - 100.0) * sqrt(vpS), uv.x) / vpS;
      }`);
  };
  m.customProgramCacheKey = () => THREE.Material.prototype.customProgramCacheKey.call(m) + '|vttplant1';
  return m;
});
/** Encaixa o que foi criado desde `from` no envelope pedido (altura exata; lados só encolhem), para a caixa não mudar. */
export function fitPlants(out, from, { y0 = 0, top = null, x = null, z = null, cx = 0, cz = 0 }) {
  const n = out.pos.length / 3;
  let my = y0, ax = 0, bx = 0, az = 0, bz = 0;
  for (let i = from; i < n; i++) { const px = out.pos[i * 3] - cx, pz = out.pos[i * 3 + 2] - cz; my = Math.max(my, out.pos[i * 3 + 1]); ax = Math.min(ax, px); bx = Math.max(bx, px); az = Math.min(az, pz); bz = Math.max(bz, pz); }
  const sy = top != null && my > y0 ? (top - y0) / (my - y0) : 1;
  const k = (v, lo, hi, lim) => !lim ? 1 : v < 0 ? Math.min(1, (lim[0]) / lo || 1) : Math.min(1, lim[1] / hi || 1);
  for (let i = from; i < n; i++) {
    const px = out.pos[i * 3] - cx, pz = out.pos[i * 3 + 2] - cz, py = out.pos[i * 3 + 1];
    out.pos[i * 3] = cx + px * k(px, ax, bx, x);
    out.pos[i * 3 + 2] = cz + pz * k(pz, az, bz, z);
    if (py > y0) out.pos[i * 3 + 1] = y0 + (py - y0) * sy;
  }
}
/** Flor do bakeFlower com a haste inclinada (lean = deslocamento do topo, em metros) e a corola ampliada (spread). */
export function bloom(out, id, color, x, y, z, yaw, scale, lean = null, spread = 1) {
  const from = out.pos.length / 3, sp = SPECIES[SPECIES_INDEX[id] ?? 0], c = new THREE.Color(color);
  bakeFlower(out, sp, [c.r, c.g, c.b], x, y, z, yaw, scale);
  if (!lean && spread === 1) return;
  let h = 1e-3;
  for (let i = from; i < out.pos.length / 3; i++) h = Math.max(h, out.pos[i * 3 + 1] - y);
  // V9: só o quarto de cima (a flor) cresce, em volta do próprio centro; haste e folhas ficam como estavam
  if (spread !== 1) for (let i = from; i < out.pos.length / 3; i++) {
    if (out.pos[i * 3 + 1] - y < h * 0.75) continue;
    out.pos[i * 3] = x + (out.pos[i * 3] - x) * spread; out.pos[i * 3 + 2] = z + (out.pos[i * 3 + 2] - z) * spread;
    out.pos[i * 3 + 1] = y + h * 0.88 + (out.pos[i * 3 + 1] - y - h * 0.88) * spread;
  }
  if (!lean) return;
  for (let i = from; i < out.pos.length / 3; i++) { const s = Math.max(0, (out.pos[i * 3 + 1] - y) / h); out.pos[i * 3] += lean[0] * s; out.pos[i * 3 + 2] += lean[1] * s; }
}
/** Folha plumosa (rama de cenoura): raque em fita curva com pares de folíolos em ponta. */
export function plume(out, base, yaw, el, len, droop, color, pairs = 4, both = true) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), side = [-sy, 0, cy], pts = [base.slice()];
  for (let i = 0; i < 3; i++) { const e = el - droop * (i + 0.5) / 3, p = pts[i]; pts.push([p[0] + Math.cos(e) * cy * len / 3, p[1] + Math.sin(e) * len / 3, p[2] + Math.cos(e) * sy * len / 3]); }
  const at = t => { const f = t * 3, i = Math.min(2, f | 0), u = f - i; return pts[i].map((v, j) => v + (pts[i + 1][j] - v) * u); };
  const move = (p, s, k) => [p[0] + side[0] * s + cy * k, p[1] + k * 0.45, p[2] + side[2] * s + sy * k], w = len * 0.022;
  patch(out, [move(pts[0], -w, 0), move(pts[0], w, 0), move(pts[1], -w, 0), move(pts[1], w, 0), move(pts[2], -w * 0.7, 0), move(pts[2], w * 0.7, 0), pts[3]],
    [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4], [4, 5, 6]], shade(color, 0.75), { both, up: [0, 1, 0] });
  for (let i = 0; i < pairs; i++) {
    const t = 0.25 + 0.7 * i / pairs, a = at(t), b = at(Math.min(1, t + 1 / pairs)), l = len * 0.3 * (1 - t * 0.55);
    for (const s of [-1, 1]) patch(out, [a, b, move(a, s * l, l * 0.7)], [[0, 1, 2]], [shade(color, 0.8), shade(color, 0.95), shade(color, 1.3)], { both, up: [0, 1, 0] });
  }
  patch(out, [move(pts[2], -len * 0.06, 0), move(pts[2], len * 0.06, 0), move(pts[3], 0, len * 0.14)], [[0, 1, 2]], shade(color, 1.2), { both, up: [0, 1, 0] });
}
/** Repolho: folhas abertas com nervura clara e folhas enroladas formando a cabeça (≈130 triângulos). */
export function cabbageHead(out, at, r, seed, col = '#5f8f5a', heart = '#c3d79a') {
  const R = prng(seed), TAU = PI * 2;
  for (let i = 0; i < 3; i++) leafStrip(out, {
    base: [at[0], at[1] + r * 0.12, at[2]], yaw: i / 3 * TAU + R() * 0.8, el: 0.4 + R() * 0.35, len: r * (1.3 + R() * 0.2), width: r * 1.35,
    droop: 0.15 + R() * 0.3, fold: 0.3, wave: 0.28, segs: 3, color: shade(col, 0.9 + R() * 0.2), vein: heart, dark: 0.3, both: true,
    profile: s => s <= 0 ? 0 : s >= 1 ? 0.3 : Math.min(1, 0.2 + Math.sin(s * PI * 0.82) * 0.95),
  });
  const v0 = out.pos.length / 3, i0 = out.idx.length;
  for (let i = 0; i < 5; i++) {
    const yaw = i / 5 * TAU + 0.5 + (R() - 0.5) * 0.3, c = mix(col, heart, 0.35 + i / 5 * 0.65);
    leafStrip(out, {
      base: [at[0] + Math.cos(yaw) * r * 0.3, at[1] + r * 0.12, at[2] + Math.sin(yaw) * r * 0.3], yaw: yaw + PI, el: 2.45, len: r * 1.55, width: r * 1.5,
      droop: 2.3, fold: 0.42, wave: 0.1, segs: 4, color: c, vein: shade(c, 1.2), dark: 0.15, both: false,
      profile: s => s >= 1 ? 0.3 : Math.min(1, 0.35 + Math.sin(s * PI * 0.84)),
    });
  }
  faceOut(out, v0, i0, [at[0], at[1] + r * 0.7, at[2]]);
}
/** Vira para fora do centro as faces (de um lado só) criadas desde v0/i0: a cabeça é vista por fora. */
function faceOut(out, v0, i0, c) {
  const P = out.pos, N = out.nor, at = (v, j) => P[v * 3 + j] - c[j];
  for (let v = v0; v < P.length / 3; v++) if (N[v * 3] * at(v, 0) + N[v * 3 + 1] * at(v, 1) + N[v * 3 + 2] * at(v, 2) < 0) for (let j = 0; j < 3; j++) N[v * 3 + j] *= -1;
  for (let t = i0; t < out.idx.length; t += 3) {
    const [a, b, d] = [out.idx[t], out.idx[t + 1], out.idx[t + 2]];
    const u = [0, 1, 2].map(j => at(b, j) - at(a, j)), w = [0, 1, 2].map(j => at(d, j) - at(a, j)), m = [0, 1, 2].map(j => at(a, j) + at(b, j) + at(d, j));
    if ((u[1] * w[2] - u[2] * w[1]) * m[0] + (u[2] * w[0] - u[0] * w[2]) * m[1] + (u[0] * w[1] - u[1] * w[0]) * m[2] < 0) { out.idx[t + 1] = d; out.idx[t + 2] = b; }
  }
}
/** Cenoura de feira: raiz afilada com ombro, deitada ao longo de `d` (unitário no plano), rama plumosa no ombro. */
function carrotRoot(out, c, d, seed) {
  const R = prng(seed), side = [-d[2], 0, d[0]], rows = [], cols = [];
  [[-0.078, 0.001], [-0.035, 0.012], [0.02, 0.019], [0.062, 0.023], [0.078, 0.003]].forEach(([t, r], i) => {
    const bend = Math.sin((t + 0.078) * 16) * 0.006;
    rows.push(Array.from({ length: 5 }, (_, j) => { const g = -j / 5 * PI * 2; return [c[0] + d[0] * t + side[0] * (Math.cos(g) * r + bend), c[1] + Math.sin(g) * r, c[2] + d[2] * t + side[2] * (Math.cos(g) * r + bend)]; }));
    cols.push(Array.from({ length: 5 }, (_, j) => shade('#e8772a', (i % 2 ? 0.88 : 1.05) + 0.08 * ((j % 3) - 1))));
  });
  grid(out, rows, cols, { closed: true });
  const yaw = Math.atan2(d[2], d[0]);
  for (let i = -1; i <= 1; i++) plume(out, [c[0] + d[0] * 0.07, c[1] + 0.008, c[2] + d[2] * 0.07], yaw + i * 0.6 + (R() - 0.5) * 0.3, 0.3 + R() * 0.35, 0.065 + R() * 0.02, 0.5, '#4f8a3a', 2);
}
/** Maço de ervas pendurado pelo cabo: ramos finos abertos em leque com folhinhas. */
function herbBunch(out, x, y0, z, col, len, n, seed, up = -1) {
  const R = prng(seed), spread = up > 0 ? 2.6 : 1, tie = up > 0 ? 0 : 0.055;
  for (let i = 0; i < n; i++) {
    const a = (i - (n - 1) / 2) * 0.02 + (R() - 0.5) * 0.012, l = len * (0.82 + R() * 0.28);
    const P0 = [x, y0 - tie, z], P1 = [x + a * 1.2 * spread, y0 - tie + up * l * 0.45, z + (R() - 0.5) * 0.04 * spread], P2 = [x + a * 2.2 * spread, y0 - tie + up * l, z + (R() - 0.5) * 0.07 * spread];
    patch(out, [[P0[0] - 0.004, P0[1], P0[2]], [P0[0] + 0.004, P0[1], P0[2]], [P1[0] - 0.003, P1[1], P1[2]], [P1[0] + 0.003, P1[1], P1[2]], P2], [[0, 2, 1], [1, 2, 3], [2, 4, 3]], shade(col, 0.6), { both: true, up: [0, 0, 1] });
    for (let k = 0; k < 6; k++) {
      const t = 0.2 + 0.8 * k / 6, q = t < 0.5 ? P0.map((v, j) => v + (P1[j] - v) * t * 2) : P1.map((v, j) => v + (P2[j] - v) * (t * 2 - 1));
      const sd = k % 2 ? 1 : -1, tip = [q[0] + sd * (0.028 + R() * 0.022), q[1] + up * (0.035 + R() * 0.025), q[2] + (R() - 0.5) * 0.04];
      patch(out, [[q[0], q[1] + 0.012, q[2]], [q[0], q[1] - 0.016, q[2]], tip], [[0, 1, 2]], [shade(col, 0.75), shade(col, 0.85), shade(col, 0.95 + R() * 0.35)], { both: true, up: [0, 0, 1] });
    }
  }
}

/** Monte de raminhos soltos num cesto: folhas em ponta saindo do miolo. */
function herbHeap(out, x, y, z, r, cols, n, seed) {
  const R = prng(seed);
  for (let i = 0; i < n; i++) {
    const a = R() * PI * 2, d = r * Math.sqrt(R()), yaw = R() * PI * 2;
    leafStrip(out, { base: [x + Math.cos(a) * d, y + (1 - d / r) * r * 0.55 + R() * 0.04, z + Math.sin(a) * d], yaw, el: 0.25 + R() * 0.9, len: r * (0.75 + R() * 0.45), width: r * 0.48, droop: 0.7, segs: 2, color: shade(cols[i % cols.length], 0.8 + R() * 0.45), dark: 0.25, both: true });
  }
}

// ---------------------------------------------------------------- peças pequenas
function Ctx(k, add, F, seed) {
  const R = rng(seed);
  const E = (g, c, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => add(tmp(g), c, x, y, z, rx, ry, rz, sx, sy, sz);
  const c = {
    k, add, F, R, E,
    wood: () => WOOD[Math.floor(R() * WOOD.length)],
    jit: (col, a = 0.12) => mixc(col, R() < 0.5 ? '#000000' : '#ffffff', R() * a),
  };
  /** altura do tampo inclinado na profundidade z: baixo na frente (zf), alto no fundo */
  c.sy = z => F.top + 0.05 + (F.zf - z) * Math.tan(F.slope);
  return c;
}

// caixote aberto (ripas) — rx inclina junto com o tampo
function crate(c, x, y, z, w, h, d, ry = 0, rx = 0, col = null) {
  const { k } = c, wd = col || c.wood();
  k.box(w, 0.03, d, DARK, x, y, z, ry, rx);
  const S = Math.sin(ry), C = Math.cos(ry);
  const at = (lx, lz) => [x + lx * C + lz * S, z - lx * S + lz * C];
  for (const sz of [-1, 1]) { const [px, pz] = at(0, sz * (d / 2 - 0.015)); k.box(w, h, 0.03, wd, px, y, pz, ry, rx); k.box(w, 0.025, 0.036, DARK, px, y + h * 0.5, pz, ry, rx); }
  for (const sx of [-1, 1]) { const [px, pz] = at(sx * (w / 2 - 0.015), 0); k.box(0.03, h, d, wd, px, y, pz, ry, rx); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const [px, pz] = at(sx * (w / 2 - 0.02), sz * (d / 2 - 0.02)); k.box(0.045, h + 0.03, 0.045, DARK, px, y, pz, ry, rx); }
}
function basket(c, x, y, z, r, h, cols = null, n = 7, ry = 0) {
  const { k } = c;
  k.cyl(r * 1.04, r * 0.8, h, WICK, x, y, z, 10);
  k.torus(r * 1.04, 0.018, '#8a6430', x, y + h, z, PI / 2);
  for (let i = 0; i < 3; i++) k.torus(r * (0.98 - i * 0.07), 0.01, '#9a7440', x, y + h * (0.25 + i * 0.3), z, PI / 2);
  k.torus(r * 0.95, 0.016, '#8a6430', x, y + h, z, 0, ry, PI);   // alça
  if (cols) pile(c, x, y + h * 0.82, z, r * 0.8, n, cols, 0.16);
}
/** cesto de ervas: raminhos no lugar das bolas (gasta o mesmo sorteio do monte antigo: o resto da barraca não muda) */
function herbBasket(c, x, y, z, r, h, cols, n) {
  basket(c, x, y, z, r, h, null, 0);
  for (let i = 0; i < n * 4; i++) c.R();
  addPlants(c.add, out => herbHeap(out, x, y + h * 0.9, z, r, cols, n * 4, seedAt(x, y, z)));
}
/** monte de esferas em camadas (maçãs, ameixas, ovos…) */
function pile(c, x, y, z, rad, n, cols, rr = 0.07, sy = 1) {
  const { k, R } = c;
  for (let i = 0; i < n; i++) {
    const a = R() * PI * 2, d = rad * Math.sqrt(R()) * (i < n * 0.35 ? 0.45 : 1), layer = i < n * 0.35 ? 0.55 : 0.2;
    k.sph(rr, c.jit(cols[i % cols.length], 0.18), x + Math.cos(a) * d, y + rr * sy * (0.7 + layer * 1.6) - 0.01, z + Math.sin(a) * d, 1, sy, 1, 7, 5);
  }
}
function barrel(c, x, y, z, r = 0.27, h = 0.65, col = null, tap = false, lying = false) {
  const { k, E } = c, wd = col || c.wood();
  const prof = [[0.001, 0], [r * 0.86, 0], [r, h * 0.3], [r * 1.07, h * 0.5], [r, h * 0.7], [r * 0.86, h], [0.001, h]];
  if (lying) { E(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b - h / 2)), 12), wd, x, y + r * 1.05, z, 0, 0, PI / 2); }
  else k.lathe(prof, wd, x, y, z, 12);
  if (!lying) {
    for (const t of [0.14, 0.4, 0.62, 0.86]) { const rr = t > 0.3 && t < 0.7 ? r * 1.075 : r * 0.9; k.torus(rr, 0.013, HOOP, x, y + h * t, z, PI / 2); }
    k.cyl(r * 0.84, r * 0.84, 0.02, '#5a3e20', x, y + h, z, 12);
    if (tap) { k.cyl(0.025, 0.025, 0.14, '#c8a050', x, y + h * 0.28, z + r * 1.0 + 0.04, 6, PI / 2); k.sph(0.04, '#d8b060', x, y + h * 0.28, z + r * 1.0 + 0.1, 1, 1, 1, 6, 4); }
  } else {
    for (const t of [-0.28, -0.1, 0.1, 0.28]) E(new THREE.TorusGeometry(r * 1.02 + Math.abs(t) * -0.1, 0.013, 5, 14), HOOP, x + t * h, y + r * 1.05, z, 0, PI / 2, 0);
    if (tap) { k.cyl(0.025, 0.025, 0.13, '#c8a050', x, y + r * 0.7, z + r + 0.04, 6, PI / 2); }
  }
}
function sack(c, x, y, z, col, s = 1, open = null) {
  const { k } = c;
  k.sph(0.2 * s, col, x, y + 0.16 * s, z, 1, 0.95, 0.8, 8, 6);
  k.cyl(0.075 * s, 0.12 * s, 0.1 * s, col, x, y + 0.27 * s, z, 7);
  if (open) { k.cone(0.15 * s, 0.1 * s, open, x, y + 0.31 * s, z, 8); }
  else k.torus(0.075 * s, 0.01 * s, '#6a5030', x, y + 0.33 * s, z, PI / 2);
}
function loaf(c, x, y, z, kind, ry = 0) {
  const { k, E } = c;
  if (kind === 0) { k.sph(0.13, '#b87a3a', x, y + 0.07, z, 1.1, 0.62, 1, 9, 6); for (const d of [-0.05, 0.02, 0.09]) k.box(0.01, 0.012, 0.14, '#e6c58a', x + d, y + 0.125, z, 0.5); }       // broa com cortes
  else if (kind === 1) { E(new THREE.CapsuleGeometry(0.05, 0.3, 4, 8), '#c8883e', x, y + 0.055, z, 0, ry, PI / 2); for (const d of [-0.1, 0, 0.1]) k.box(0.1, 0.012, 0.012, '#e8cf94', x + d, y + 0.105, z, ry + 0.7); } // baguete
  else if (kind === 2) { for (let i = 0; i < 3; i++) k.sph(0.06, '#c58a45', x + (i - 1) * 0.11, y + 0.045, z + (i % 2) * 0.04, 1, 0.7, 1, 7, 5); }                               // pãezinhos
  else { k.cyl(0.14, 0.14, 0.05, '#c89a52', x, y, z, 12); k.cyl(0.12, 0.12, 0.02, '#e2b86c', x, y + 0.05, z, 12); for (let i = 0; i < 4; i++) k.box(0.008, 0.006, 0.2, '#a87a38', x, y + 0.07, z, ry + i * 0.78); }   // torta
}
function cheeseWheel(c, x, y, z, r = 0.13, h = 0.1, cut = false) {
  const { k, E } = c;
  k.cyl(r, r, h, '#e6c34e', x, y, z, 14);
  k.cyl(r * 1.01, r * 1.01, h * 0.18, '#c89a30', x, y, z, 14); k.cyl(r * 1.01, r * 1.01, h * 0.18, '#c89a30', x, y + h * 0.82, z, 14);
  k.cyl(r * 0.99, r * 0.99, 0.006, '#f0d870', x, y + h, z, 14);
  if (cut) E(new THREE.CylinderGeometry(r * 0.55, r * 0.55, h * 0.98, 3), '#f2d968', x + r * 1.45, y + h / 2, z + 0.02, 0, 0.4, 0);
}
function fish(c, x, y, z, len, col, ry = 0, belly = '#e6edf2') {
  const { k, E } = c, a = len / 2;
  E(new THREE.SphereGeometry(1, 9, 6), col, x, y + a * 0.32, z, 0, ry, 0, a, a * 0.3, a * 0.2);
  E(new THREE.SphereGeometry(1, 8, 5), belly, x, y + a * 0.2, z, 0, ry, 0, a * 0.92, a * 0.16, a * 0.16);
  const C = Math.cos(ry), S = Math.sin(ry);
  E(new THREE.ConeGeometry(a * 0.26, a * 0.5, 4), mixc(col, '#223344', 0.3), x - C * a * 1.08, y + a * 0.32, z + S * a * 1.08, 0, ry, -PI / 2);   // cauda
  E(new THREE.ConeGeometry(a * 0.14, a * 0.3, 3), mixc(col, '#223344', 0.35), x + C * a * 0.05, y + a * 0.58, z - S * a * 0.05, 0, ry, 0);             // nadadeira
  E(new THREE.SphereGeometry(a * 0.045, 5, 4), '#0a0a0a', x + C * a * 0.7, y + a * 0.38, z - S * a * 0.7 + 0.015, 0, 0, 0);                          // olho
}
function ham(c, x, y0, z, s = 1, col = '#b0584a') {
  const { k, E } = c;   // y0 = ponta de pendurar
  k.rod([x, y0, z], [x, y0 - 0.14 * s, z], 0.006, '#8a7048');
  k.sph(0.12 * s, col, x, y0 - 0.26 * s, z, 0.9, 1.35, 0.9, 8, 6);
  k.cyl(0.03 * s, 0.025 * s, 0.1 * s, '#e8dcc0', x, y0 - 0.5 * s, z, 6);
  k.cyl(0.125 * s, 0.1 * s, 0.025, '#f0d8c0', x, y0 - 0.24 * s, z, 8);
}
function sausages(c, x, y0, z, n = 4, col = '#9a3a2c') {
  const { k, E } = c;
  k.rod([x, y0, z], [x, y0 - 0.1, z], 0.006, '#8a7048');
  for (let i = 0; i < n; i++) E(new THREE.CapsuleGeometry(0.035, 0.1, 3, 6), i % 2 ? mixc(col, '#000', 0.15) : col, x + (i % 2 ? 0.045 : -0.045), y0 - 0.2 - i * 0.07, z, 0, 0, 0.12 * (i % 2 ? -1 : 1));
}
function jar(c, x, y, z, r, h, col, lid = '#8a6a3a') {
  const { k } = c;
  k.cyl(r, r, h, col, x, y, z, 9); k.cyl(r * 1.04, r * 1.04, 0.03, lid, x, y + h, z, 9);
  k.cyl(r * 1.01, r * 1.01, h * 0.34, '#e8dcc0', x, y + h * 0.3, z, 9);   // etiqueta
}
function bottle(c, x, y, z, col, s = 1, cork = '#c8a878') {
  const { k } = c;
  k.lathe([[0.001, 0], [0.05 * s, 0], [0.056 * s, 0.03 * s], [0.056 * s, 0.13 * s], [0.032 * s, 0.185 * s], [0.021 * s, 0.22 * s], [0.023 * s, 0.25 * s], [0.001, 0.25 * s]], col, x, y, z, 9);
  k.cyl(0.02 * s, 0.02 * s, 0.035 * s, cork, x, y + 0.245 * s, z, 6);
}
function flask(c, x, y, z, col, s = 1) {
  const { k } = c;
  k.lathe([[0.001, 0], [0.05 * s, 0.008 * s], [0.085 * s, 0.07 * s], [0.07 * s, 0.13 * s], [0.025 * s, 0.17 * s], [0.025 * s, 0.22 * s], [0.001, 0.22 * s]], col, x, y, z, 9);
  k.cyl(0.021 * s, 0.021 * s, 0.04 * s, '#c8a878', x, y + 0.22 * s, z, 6);
}
function pot(c, x, y, z, col, s = 1, kind = 0) {
  const { k, E } = c;
  const P = [[[0.001, 0], [0.11, 0.01], [0.16, 0.12], [0.1, 0.26], [0.12, 0.3], [0.001, 0.3]],           // jarra
    [[0.001, 0], [0.13, 0.01], [0.15, 0.08], [0.17, 0.11], [0.001, 0.11]],                                  // tigela larga
    [[0.001, 0], [0.07, 0.01], [0.17, 0.2], [0.13, 0.4], [0.07, 0.48], [0.09, 0.52], [0.001, 0.52]]][kind]; // ânfora
  k.lathe(P, col, x, y, z, 10, s);
  if (kind === 2) for (const sx of [-1, 1]) E(new THREE.TorusGeometry(0.07 * s, 0.012 * s, 5, 8, PI), mixc(col, '#000', 0.2), x + sx * 0.12 * s, y + 0.42 * s, z, 0, 0, sx > 0 ? -PI / 2 : PI / 2);
  if (kind === 0) E(new THREE.TorusGeometry(0.06 * s, 0.012 * s, 5, 8, PI), mixc(col, '#000', 0.2), x + 0.13 * s, y + 0.18 * s, z, 0, 0, -PI / 2);
}
function bolt(c, x, y, z, r, len, col, ry = 0) {
  const { k, E } = c;
  E(new THREE.CylinderGeometry(r, r, len, 10), col, x, y + r, z, PI / 2, 0, ry ? 0 : 0, 1, 1, 1);
  void ry;
  for (const s of [-1, 1]) E(new THREE.CylinderGeometry(r * 0.35, r * 0.35, 0.02, 8), '#d8c8a0', x, y + r, z + s * (len / 2 + 0.005), PI / 2, 0, 0);
  void k;
}
function foldedCloth(c, x, y, z, w, d, cols) {
  const { k } = c;
  for (let i = 0; i < cols.length; i++) k.box(w - (i % 2) * 0.02, 0.045, d - (i % 3) * 0.015, cols[i], x + (i % 2 ? 0.008 : -0.008), y + i * 0.045, z, (i % 3 - 1) * 0.05);
}
function sword(c, x, y, z, len, rz = 0, ry = 0) {
  const { k, E } = c;
  // lâmina deitada na vertical (y = cabo para cima); rz inclina
  const g = new THREE.Group(); void g;
  E(new THREE.BoxGeometry(0.035, len, 0.008), STEEL, x, y + len / 2, z, 0, ry, rz);
  E(new THREE.BoxGeometry(0.16, 0.025, 0.03), '#8a6a2c', x - Math.sin(rz) * 0.0, y - 0.01, z, 0, ry, rz);
  E(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 6), '#4a3220', x + Math.sin(rz) * 0.07, y - 0.07, z, 0, ry, rz);
  void k;
}
function axe(c, x, y, z, len, ry = 0) {
  const { k, E } = c;
  k.rod([x, y, z], [x, y + len, z], 0.017, '#6a4a2a');
  E(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 3), STEEL, x + Math.cos(ry) * 0.06, y + len - 0.08, z, 0, ry, PI / 2);
}
function helm(c, x, y, z, col = '#9aa0aa') {
  const { k } = c;
  k.sph(0.13, col, x, y + 0.1, z, 1, 0.95, 1, 9, 6);
  k.cyl(0.14, 0.15, 0.04, '#7a7f88', x, y + 0.01, z, 10);
  k.box(0.025, 0.1, 0.02, '#7a7f88', x, y + 0.04, z + 0.13);
}
function roundShield(c, x, y, z, r, col, ry = 0) {
  const { k, E } = c;
  E(new THREE.CylinderGeometry(r, r, 0.03, 14), col, x, y, z, PI / 2, ry, 0);
  E(new THREE.TorusGeometry(r, 0.014, 5, 16), '#5a5d62', x, y, z, 0, ry, 0);
  k.sph(r * 0.22, '#9aa0aa', x, y, z + 0.02, 1, 1, 0.55, 8, 5);
}
function book(c, x, y, z, cols, ry = 0) { const { k } = c; for (let j = 0; j < cols.length; j++) k.box(0.26 - j * 0.01, 0.045, 0.19, cols[j], x, y + j * 0.047, z, ry + j * 0.18); k.box(0.255, 0.03, 0.005, '#efe6cc', x, y + 0.012, z + 0.093, ry); }
function candle(c, x, y, z, h = 0.14) { const { k } = c; k.cyl(0.018, 0.02, h, '#f0e6c8', x, y, z, 6); k.cone(0.008, 0.03, '#ffd24a', x, y + h, z, 5); }
function flowers(c, x, y, z, cols, n = 7, h = 0.3) {
  const { k, R } = c;
  k.lathe([[0.001, 0], [0.06, 0.01], [0.075, 0.13], [0.05, 0.17], [0.001, 0.17]], '#a87a52', x, y, z, 9);
  addPlants(c.add, out => {
    for (let i = 0; i < n; i++) { const a = R() * PI * 2, d = R() * 0.06, hh = h * (0.8 + R() * 0.4); bloom(out, VASE[i % VASE.length], cols[i % cols.length], x, y + 0.12, z, a * 3, (hh + 0.02) / 0.36, [Math.cos(a) * d * 2.2, Math.abs(Math.sin(a)) * d * 0.7], 1.6); }
  });
}
const VASE = ['poppy', 'buttercup', 'daisy', 'poppy'];
function scale(c, x, y, z) {
  const { k } = c;
  k.cyl(0.015, 0.03, 0.34, '#4a4d52', x, y, z, 6); k.box(0.34, 0.012, 0.012, '#b08a30', x, y + 0.34, z);
  for (const s of [-1, 1]) { k.rod([x + s * 0.16, y + 0.34, z], [x + s * 0.16, y + 0.2, z], 0.004, '#8a7048'); k.cyl(0.07, 0.06, 0.012, '#c8a040', x + s * 0.16, y + 0.19, z, 10); }
}
function chili(c, x, y0, z, n = 6) {
  const { k, E } = c;
  k.rod([x, y0, z], [x, y0 - 0.06, z], 0.006, '#8a7048');
  for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; E(new THREE.ConeGeometry(0.018, 0.085, 5), i % 3 ? '#c0302a' : '#e8802a', x + s * 0.02, y0 - 0.1 - i * 0.05, z + (i % 3) * 0.008, 0, 0, PI + s * 0.15); }
}
function garlic(c, x, y0, z, n = 4) {
  const { k } = c;
  k.rod([x, y0, z], [x, y0 - 0.22, z], 0.006, '#8a7048');
  for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; k.sph(0.04, '#efe6d2', x + s * 0.02, y0 - 0.06 - i * 0.045, z, 1, 0.85, 1, 6, 4); }
}
function hangRope(c, x, y0, y1, z) { c.k.rod([x, y0, z], [x, y1, z], 0.005, '#8a7048'); }
function bunch(c, x, y0, z, col, len = 0.25, n = 5) {
  c.k.rod([x, y0, z], [x, y0 - 0.06, z], 0.005, '#8a7048');   // ervas secas penduradas pelo cabo
  addPlants(c.add, out => herbBunch(out, x, y0, z, col, len, n, seedAt(x, y0, z)));
}
const seedAt = (x, y, z) => (Math.round(x * 997) * 31 + Math.round(y * 991) * 17 + Math.round(z * 983)) | 0;   // sem gastar o sorteio da barraca
function carrot(c, x, y, z, ry = 0) { addPlants(c.add, out => carrotRoot(out, [x, y + 0.022, z], [-Math.cos(ry), 0, Math.sin(ry)], seedAt(x, y, z))); }
function cabbage(c, x, y, z, r = 0.11) { addPlants(c.add, out => cabbageHead(out, [x, y, z], r * 0.95, seedAt(x, y, z), '#6a9a4a', '#c3d79a')); }
function pear(c, x, y, z, col) { const { k } = c; k.lathe([[0.001, 0], [0.04, 0.008], [0.058, 0.05], [0.04, 0.1], [0.022, 0.14], [0.001, 0.15]], col, x, y, z, 8); k.rod([x, y + 0.15, z], [x + 0.01, y + 0.18, z], 0.004, '#5a3a20'); }
function apple(c, x, y, z, col, r = 0.05) { const { k } = c; k.sph(r, col, x, y + r * 0.85, z, 1, 0.92, 1, 7, 5); k.rod([x, y + r * 1.6, z], [x + 0.005, y + r * 1.95, z], 0.003, '#4a3220'); }
function toyHorse(c, x, y, z) { const { k } = c; k.box(0.3, 0.1, 0.1, '#a06a3a', x, y + 0.12, z); k.box(0.07, 0.14, 0.07, '#a06a3a', x + 0.17, y + 0.18, z); k.sph(0.05, '#a06a3a', x + 0.2, y + 0.3, z, 1.4, 1, 0.8, 7, 5); for (const sx of [-0.1, 0.1]) for (const sz of [-0.03, 0.03]) k.box(0.03, 0.12, 0.03, '#7a4a2a', x + sx, y, z + sz); for (const sx of [-0.1, 0.1]) k.cyl(0.04, 0.04, 0.012, '#4a3220', x + sx, y, z + 0.06, 8, PI / 2); }
function doll(c, x, y, z, col) { const { k } = c; k.cyl(0.05, 0.075, 0.16, col, x, y, z, 8); k.sph(0.05, '#f2d2b0', x, y + 0.21, z, 1, 1, 1, 8, 6); k.cone(0.052, 0.05, '#6a3a1a', x, y + 0.23, z, 8); k.box(0.2, 0.035, 0.035, col, x, y + 0.11, z); }
function topToy(c, x, y, z, col) { const { k } = c; k.cone(0.045, 0.1, col, x, y, z, 8, PI, 0); k.cyl(0.05, 0.05, 0.025, mixc(col, '#fff', 0.35), x, y + 0.1, z, 8); k.rod([x, y + 0.125, z], [x, y + 0.2, z], 0.007, '#6a4a2a'); }
function ball(c, x, y, z, col) { const { k } = c; k.sph(0.075, col, x, y + 0.075, z, 1, 1, 1, 9, 6); k.torus(0.075, 0.006, '#4a3220', x, y + 0.075, z, 0); }
function gem(c, x, y, z, col, r = 0.03) { const { k } = c; k.sph(r, col, x, y + r, z, 1, 1, 1, 5, 3); }
function ring(c, x, y, z, col = '#d8b25a') { c.k.torus(0.04, 0.009, col, x, y + 0.012, z, PI / 2 - 0.4); }
function scroll(c, x, y, z, ry = 0) { const { E } = c; E(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8), '#e8dcc0', x, y + 0.03, z, 0, ry, PI / 2); for (const s of [-1, 1]) E(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 6), '#8a5a2a', x + Math.cos(ry) * s * 0.135, y + 0.03, z - Math.sin(ry) * s * 0.135, 0, ry, PI / 2); }
function mortar(c, x, y, z) { const { k } = c; k.lathe([[0.001, 0], [0.06, 0.005], [0.085, 0.04], [0.09, 0.075], [0.07, 0.07], [0.001, 0.03]], '#8a8a8e', x, y, z, 9); k.rod([x - 0.02, y + 0.02, z], [x + 0.06, y + 0.15, z + 0.02], 0.012, '#7a7a7e'); }
function orb(c, x, y, z) { const { k } = c; k.cyl(0.07, 0.09, 0.05, '#3b2a52', x, y, z, 8); k.sph(0.11, '#6fd6f0', x, y + 0.16, z, 1, 1, 1, 10, 8); k.sph(0.045, '#c8f2ff', x - 0.03, y + 0.2, z + 0.05, 1, 1, 1, 6, 4); }
function cards(c, x, y, z) { const { k } = c; for (let i = 0; i < 5; i++) k.box(0.06, 0.004, 0.1, i % 2 ? '#e8d8a8' : '#d8c088', x + i * 0.035, y + i * 0.002, z, -0.5 + i * 0.25); }
function skullAmulet(c, x, y, z) { const { k } = c; k.sph(0.035, '#e8e0cc', x, y + 0.035, z, 1, 0.9, 1, 7, 5); k.box(0.04, 0.025, 0.04, '#e8e0cc', x, y + 0.012, z + 0.01); }
function teapot(c, x, y, z, col) { const { k } = c; k.lathe([[0.001, 0], [0.06, 0.005], [0.08, 0.06], [0.05, 0.11], [0.03, 0.12], [0.001, 0.14]], col, x, y, z, 9); k.rod([x + 0.08, y + 0.05, z], [x + 0.13, y + 0.1, z], 0.012, col); }
function rug(c, x, y, z, w, d, col, col2, ry = 0) { const { k } = c; k.box(w, 0.03, d, col, x, y, z, ry); k.box(w * 0.82, 0.034, d * 0.78, col2, x, y, z, ry); k.box(w * 0.5, 0.038, d * 0.45, col, x, y, z, ry); }
function crystal(c, x, y, z, col) { const { k } = c; k.cone(0.04, 0.2, col, x, y, z, 5); k.cone(0.03, 0.14, mixc(col, '#fff', 0.25), x + 0.06, y, z + 0.02, 5, 0, 0.2); }
function perfume(c, x, y, z, col) { const { k } = c; k.lathe([[0.001, 0], [0.045, 0.005], [0.05, 0.05], [0.03, 0.09], [0.015, 0.11], [0.001, 0.11]], col, x, y, z, 8); k.sph(0.022, '#d8b060', x, y + 0.13, z, 1, 1, 1, 6, 4); }
function incense(c, x, y, z) { const { k } = c; k.cyl(0.05, 0.06, 0.04, '#8a6a3a', x, y, z, 8); for (let i = 0; i < 3; i++) k.rod([x + (i - 1) * 0.02, y + 0.04, z], [x + (i - 1) * 0.04, y + 0.22, z], 0.003, '#6a4a2a'); }
function bandage(c, x, y, z) { const { E } = c; E(new THREE.CylinderGeometry(0.04, 0.04, 0.07, 9), '#f2efe6', x, y + 0.04, z, 0, 0, 0); E(new THREE.CylinderGeometry(0.041, 0.041, 0.015, 9), '#d8d0bc', x, y + 0.04, z, 0, 0, 0); }
function leechJar(c, x, y, z) { jar(c, x, y, z, 0.06, 0.13, '#8aa88a', '#7a6a3a'); }
function spiceBowl(c, x, y, z, col) { const { k } = c; k.lathe([[0.001, 0], [0.07, 0.005], [0.085, 0.05], [0.07, 0.05], [0.001, 0.02]], '#a8744a', x, y, z, 9); k.cone(0.065, 0.06, col, x, y + 0.02, z, 9); }

// ---------------------------------------------------------------- estrutura comum
/** bancada inclinada (tábua com batente e travessas) — vale para barracas e tendas */
function board(c) {
  const { k, F } = c, a = F.slope, w = F.hw * 2 + 0.1, d = F.zd / Math.cos(a), zc = F.zc, yc = (c.sy(F.zf) + c.sy(F.zf - F.zd)) / 2;
  for (let i = 0; i < 5; i++) { const z = zc - F.zd / 2 + (i + 0.5) * F.zd / 5; k.box(w, 0.016, d / 5 - 0.004, WOOD[i % 4], 0, c.sy(z) - 0.02, z, 0, a); }   // tábuas inclinadas
  k.box(w, 0.07, 0.035, WOOD[1], 0, c.sy(F.zf) - 0.03, F.zf + 0.012);                                                                             // batente da frente
  for (const s of [-1, 1]) k.box(0.035, 0.06, d, WOOD[2], s * (w / 2 - 0.012), yc - 0.03, zc, 0, a);                                              // laterais
  for (const x of [-0.7, 0.7]) k.box(0.05, 0.05, d * 0.96, DARK, x, yc - 0.075, zc, 0, a);                                                       // travessas
}
function frameHooks(c) {
  const { k, F } = c, hw = F.hw + 0.12;
  // ganchos/varão da frente onde as mercadorias penduradas se prendem
  k.box(hw * 2, 0.035, 0.035, '#4a3220', 0, F.hang.y - 0.02, F.hang.z);
  for (const s of [-1, 1]) k.box(0.03, 0.14, 0.03, '#4a3220', s * hw, F.hang.y - 0.14, F.hang.z);
}
const slots = (n, x0, x1, f) => { for (let i = 0; i < n; i++) f(n === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * i / (n - 1), i); };

// ---------------------------------------------------------------- mercadorias por tipo
// cada função: (c) com c.board(n, f), c.shelf(i, n, f), c.hang(n, f), c.floor(f)
const GOODS = {
  fruit(c) {
    const { F, R } = c, a = F.slope;
    slots(3, -F.hw * 0.66, F.hw * 0.66, (x, i) => { crate(c, x, c.sy(F.zc) + 0.005, F.zc, 0.5, 0.13, 0.5, 0, a); pile(c, x, c.sy(F.zc) + 0.02, F.zc, 0.17, 9, i === 0 ? ['#c8302a', '#d9572b'] : i === 1 ? ['#e0c040', '#c9d040', '#a8c050'] : ['#6fa04a', '#8ab04a'], 0.062); });
    slots(3, -0.75, 0.75, (x, i) => { for (let j = 0; j < 3; j++) pear(c, x + (j - 1) * 0.09, c.sy(F.zf - 0.05) + 0.02, F.zf - 0.05 + (j % 2) * 0.03, ['#c8d040', '#a8c050', '#d8c840'][(i + j) % 3]); });
    F.shelves.forEach((s, si) => slots(si ? 4 : 3, -F.hw * 0.8, F.hw * 0.8, (x, i) => { cabbage(c, x, s.y + 0.02, s.z, 0.1); if (i % 2) apple(c, x + 0.15, s.y + 0.02, s.z, '#c8302a', 0.055); }));
    slots(4, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.2, F.hang.z); if (i % 2) garlic(c, x, F.hang.y - 0.04, F.hang.z, 4); else { k_(c).sph(0.06, '#8a3a7a', x, F.hang.y - 0.25, F.hang.z, 1, 1.2, 1, 7, 5); k_(c).sph(0.055, '#8a3a7a', x + 0.06, F.hang.y - 0.3, F.hang.z + 0.02, 1, 1.2, 1, 7, 5); } });
    for (const s of [-1, 1]) {
      crate(c, s * F.floor.x, 0, F.floor.z, 0.55, 0.3, 0.45, s * 0.2); pile(c, s * F.floor.x, 0.2, F.floor.z, 0.18, 8, s < 0 ? ['#c8302a', '#e0a020'] : ['#e8772a'], 0.07);
      if (s < 0) { basket(c, s * (F.floor.x - 0.25), 0, F.floor.z + 0.08, 0.2, 0.26, ['#6a2a6a', '#7a3a7a'], 8); sack(c, s * (F.floor.x + 0.275), 0, F.floor.z - 0.05, '#c8b890', 1, '#a87a4a'); }
      else { basket(c, s * (F.floor.x - 0.25), 0, F.floor.z + 0.08, 0.2, 0.26, ['#c8d040', '#a8c050'], 8); for (let j = 0; j < 4; j++) carrot(c, s * (F.floor.x + 0.22), 0.02 + j * 0.03, F.floor.z + 0.1 + (j % 2) * 0.02, 0.3 * j); }
    }
    void R;
  },
  bread(c) {
    const { F } = c, a = F.slope;
    slots(3, -F.hw * 0.7, F.hw * 0.7, (x, i) => { basket(c, x, c.sy(F.zc) + 0.01, F.zc, 0.2, 0.12, null, 0); for (let j = 0; j < 3; j++) loaf(c, x + (j - 1) * 0.08, c.sy(F.zc) + 0.1, F.zc + (j % 2) * 0.05 - 0.02, (i + j) % 3, 0.2 * j); });
    slots(3, -0.7, 0.7, (x, i) => { cheeseWheel(c, x, c.sy(F.zf - 0.05) + 0.02, F.zf - 0.06, 0.12 - i * 0.01, 0.09, i === 1); });
    F.shelves.forEach((s, si) => slots(si ? 4 : 3, -F.hw * 0.8, F.hw * 0.8, (x, i) => { if (si ? i % 2 : 1) { cheeseWheel(c, x, s.y + 0.02, s.z, 0.14, 0.1); cheeseWheel(c, x, s.y + 0.12, s.z, 0.12, 0.09); } else loaf(c, x, s.y + 0.02, s.z, 3); }));
    slots(4, -F.hw * 0.8, F.hw * 0.8, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.22, F.hang.z); k_(c).sph(0.06, '#e8e0c8', x, F.hang.y - 0.26, F.hang.z, 1, 1.1, 1, 7, 5); });
    for (const s of [-1, 1]) { sack(c, s * F.floor.x, 0, F.floor.z, '#e8e0d0'); sack(c, s * (F.floor.x + 0.176), 0, F.floor.z + 0.05, '#d8d0c0', 0.9); basket(c, s * (F.floor.x - 0.25), 0, F.floor.z + 0.05, 0.22, 0.24, ['#c08a48', '#d8a860'], 7); }
    void a;
  },
  fish(c) {
    const { F } = c, a = F.slope, cols = ['#8aa6b8', '#6f8fa3', '#9bb9c9', '#7e9bb0'];
    crate(c, 0, c.sy(F.zc) + 0.005, F.zc, F.hw * 1.7, 0.1, 0.5, 0, a, '#6a4a2a'); k_(c).box(F.hw * 1.66, 0.025, 0.46, '#dff0f6', 0, c.sy(F.zc) + 0.07, F.zc, 0, a);
    slots(6, -F.hw * 0.78, F.hw * 0.78, (x, i) => fish(c, x, c.sy(F.zc + (i % 2 ? 0.08 : -0.06)) + 0.07, F.zc + (i % 2 ? 0.08 : -0.06), 0.3 - (i % 3) * 0.03, cols[i % 4], (i % 2 ? 0.25 : -0.2)));
    slots(3, -0.6, 0.6, (x, i) => { k_(c).sph(0.045, '#b8432a', x, c.sy(F.zf - 0.04) + 0.05, F.zf - 0.04, 1.3, 0.6, 1, 6, 4); k_(c).sph(0.04, '#c85a3a', x + 0.08, c.sy(F.zf - 0.04) + 0.045, F.zf - 0.02, 1.3, 0.6, 1, 6, 4); });
    F.shelves.forEach((s, si) => { scale(c, F.hw * 0.7, s.y + 0.02, s.z); slots(3, -F.hw * 0.7, F.hw * 0.2, (x, i) => fish(c, x, s.y + 0.03, s.z, 0.22, cols[(i + 1) % 4], 0.2 * i)); });
    slots(5, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.2, F.hang.z); k_(c).sph(0.1, '#a8845a', x, F.hang.y - 0.34, F.hang.z, 0.32, 1, 0.5, 7, 5); k_(c).cone(0.04, 0.07, '#8a6a42', x, F.hang.y - 0.5, F.hang.z, 5, PI, 0); });
    for (const s of [-1, 1]) { barrel(c, s * F.floor.x, 0, F.floor.z, 0.25, 0.55, '#6a5a44'); crate(c, s * (F.floor.x + 0.275), 0, F.floor.z + 0.1, 0.45, 0.2, 0.32, 0.3, 0, '#6a4a2a'); k_(c).box(0.42, 0.03, 0.3, '#dff0f6', s * (F.floor.x + 0.275), 0.18, F.floor.z + 0.1, 0.3); fish(c, s * (F.floor.x + 0.275), 0.2, F.floor.z + 0.1, 0.26, cols[s > 0 ? 0 : 2], 0.3); }
  },
  butcher(c) {
    const { F } = c, a = F.slope;
    k_(c).box(F.hw * 0.9, 0.12, 0.44, '#8a5a3a', -F.hw * 0.45, c.sy(F.zc) - 0.01, F.zc, 0, a);
    slots(3, -F.hw * 0.7, -F.hw * 0.15, (x, i) => { k_(c).sph(0.1, '#c86a5a', x, c.sy(F.zc) + 0.14, F.zc, 1.3, 0.8, 0.9, 8, 6); k_(c).box(0.06, 0.012, 0.02, '#e8d8c0', x + 0.02, c.sy(F.zc) + 0.2, F.zc + 0.02); });
    k_(c).box(0.04, 0.05, 0.36, '#c8c8c8', -F.hw * 0.3, c.sy(F.zc) + 0.13, F.zc + 0.2, 0.5); k_(c).box(0.07, 0.05, 0.1, '#4a3018', -F.hw * 0.3 + 0.08, c.sy(F.zc) + 0.13, F.zc + 0.32, 0.5);   // cutelo
    for (const s of [0.35, 0.7]) { crate(c, F.hw * s, c.sy(F.zc) - 0.0, F.zc, 0.34, 0.08, 0.5, 0, a, '#6a4a2a'); }
    slots(4, F.hw * 0.2, F.hw * 0.85, (x, i) => { for (let j = 0; j < 2; j++) c.E(new THREE.CapsuleGeometry(0.03, 0.17, 3, 6), j ? '#a8483a' : '#b85a4a', x + j * 0.05, c.sy(F.zc + 0.1) + 0.08, F.zc + 0.12 - j * 0.1, 0, 0.4 + i, PI / 2); });
    F.shelves.forEach((s, si) => slots(si ? 3 : 4, -F.hw * 0.8, F.hw * 0.8, (x, i) => { if ((i + si) % 2) { k_(c).cyl(0.1, 0.1, 0.12, '#e8d8a0', x, s.y + 0.02, s.z, 10); k_(c).cyl(0.07, 0.07, 0.14, '#d8c080', x + 0.18, s.y + 0.02, s.z, 8); } else { k_(c).box(0.28, 0.07, 0.18, '#a8483a', x, s.y + 0.02, s.z, 0.2); k_(c).box(0.2, 0.05, 0.14, '#c86a5a', x, s.y + 0.09, s.z, 0.4); } }));
    slots(5, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.14, F.hang.z); if (i % 3 === 0) ham(c, x, F.hang.y - 0.14, F.hang.z, 1, '#b0584a'); else if (i % 3 === 1) sausages(c, x, F.hang.y - 0.04, F.hang.z, 5); else { c.E(new THREE.SphereGeometry(1, 8, 6), '#e8c8a0', x, F.hang.y - 0.36, F.hang.z, 0, 0, 0, 0.1, 0.16, 0.1); k_(c).cyl(0.012, 0.012, 0.07, '#e8c8a0', x - 0.05, F.hang.y - 0.55, F.hang.z, 5); } });
    for (const s of [-1, 1]) { barrel(c, s * F.floor.x, 0, F.floor.z, 0.25, 0.55, '#6a4a2e'); crate(c, s * (F.floor.x + 0.264), 0, F.floor.z + 0.1, 0.45, 0.28, 0.36, 0.2); for (let j = 0; j < 3; j++) k_(c).box(0.2, 0.08, 0.14, '#9a2a22', s * (F.floor.x + 0.264) + (j - 1) * 0.05, 0.22 + (j % 2) * 0.07, F.floor.z + 0.1, 0.2 * j); }
  },
  flowers(c) {
    const { F } = c, cols = ['#e0457b', '#f4f4f2', '#f2c230', '#b44fd0', '#e8703a'];
    slots(4, -F.hw * 0.75, F.hw * 0.75, (x, i) => flowers(c, x, c.sy(F.zc - 0.06 + (i % 2) * 0.12) + 0.01, F.zc - 0.06 + (i % 2) * 0.12, [cols[i], cols[(i + 2) % 5], cols[(i + 3) % 5]], 8, 0.3));
    F.shelves.forEach((s, si) => slots(4, -F.hw * 0.85, F.hw * 0.85, (x, i) => flowers(c, x, s.y + 0.02, s.z, [cols[(i + si) % 5], cols[(i + 1) % 5]], 6, 0.26)));
    slots(5, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.12, F.hang.z); bunch(c, x, F.hang.y - 0.1, F.hang.z, cols[i % 5], 0.22, 6); });
    for (const s of [-1, 1]) { basket(c, s * F.floor.x, 0, F.floor.z, 0.24, 0.3, null, 0); addPlants(c.add, out => { for (let j = 0; j < 9; j++) { const q = j * 2.4; bloom(out, VASE[j % VASE.length], cols[j % 5], s * F.floor.x, 0.26, F.floor.z, q * 3, 0.72, [Math.cos(q) * 0.13, Math.sin(q) * 0.09], 2); } }); barrel(c, s * (F.floor.x + 0.275), 0, F.floor.z + 0.1, 0.17, 0.4, '#7a5a34'); flowers(c, s * (F.floor.x + 0.275), 0.4, F.floor.z + 0.1, [cols[2], cols[0]], 5, 0.2); }
  },
  smith(c) {
    const { F } = c, a = F.slope;
    slots(4, -F.hw * 0.75, F.hw * 0.75, (x, i) => { if (i % 2) { sword(c, x, c.sy(F.zc) + 0.02, F.zc, 0.46, 0.0); k_(c).box(0.05, 0.012, 0.3, '#4a3220', x, c.sy(F.zc) + 0.006, F.zc); } else { helm(c, x, c.sy(F.zc), F.zc, i ? '#8a909a' : '#9aa0aa'); } });
    // as lâminas ficam deitadas sobre a bancada inclinada
    slots(3, -0.65, 0.65, (x, i) => { k_(c).box(0.5, 0.024, 0.06, STEEL, x, c.sy(F.zf - 0.1) + 0.01, F.zf - 0.1, 0.12 * (i - 1), a); k_(c).box(0.09, 0.03, 0.08, '#8a6a2c', x - 0.27, c.sy(F.zf - 0.1) + 0.012, F.zf - 0.1, 0.12 * (i - 1), a); });
    F.shelves.forEach((s, si) => slots(si ? 4 : 3, -F.hw * 0.85, F.hw * 0.85, (x, i) => { if ((i + si) % 2) { k_(c).box(0.36, 0.14, 0.18, IRONC, x, s.y + 0.02, s.z); k_(c).box(0.46, 0.07, 0.22, '#3a3d42', x, s.y + 0.16, s.z); k_(c).cone(0.05, 0.14, '#3a3d42', x + 0.28, s.y + 0.17, s.z, 6, 0, PI / 2); } else { for (let j = 0; j < 4; j++) k_(c).torus(0.065, 0.014, '#5a5d62', x, s.y + 0.02 + j * 0.03, s.z, PI / 2); } }));
    slots(4, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.2, F.hang.z); if (i % 2) { k_(c).torus(0.07, 0.015, '#8a8e96', x, F.hang.y - 0.28, F.hang.z, 0); k_(c).torus(0.07, 0.015, '#8a8e96', x + 0.04, F.hang.y - 0.3, F.hang.z + 0.01, 0.3); } else { roundShield(c, x, F.hang.y - 0.42, F.hang.z + 0.02, 0.2, ['#7a1420', '#2a3f7a', '#3f6b2a', '#d8a93c'][i % 4]); } });
    for (const s of [-1, 1]) {
      if (s < 0) { barrel(c, s * F.floor.x, 0, F.floor.z, 0.24, 0.55, '#5a4a3a'); for (let j = 0; j < 5; j++) { const sw = j % 2; if (sw) axe(c, s * F.floor.x + (j - 2) * 0.03, 0.55, F.floor.z + (j - 2) * 0.03, 0.55); else sword(c, s * F.floor.x + (j - 2) * 0.03, 0.55, F.floor.z + (j - 2) * 0.03, 0.4, (j - 2) * 0.08); } k_(c).box(0.5, 0.3, 0.3, IRONC, s * (F.floor.x + 0.33), 0.22, F.floor.z + 0.1, 0.3); k_(c).box(0.7, 0.22, 0.4, '#5a4a3a', s * (F.floor.x + 0.33), 0, F.floor.z + 0.1, 0.3); }
      else { for (let j = 0; j < 4; j++) roundShield(c, s * F.floor.x, 0.3 + j * 0.0, F.floor.z + 0.05 - j * 0.04, 0.3 - j * 0.01, ['#7a1420', '#2a3f7a', '#d8a93c', '#3f6b2a'][j]); crate(c, s * (F.floor.x + 0.303), 0, F.floor.z + 0.2, 0.45, 0.3, 0.4, 0.2); for (let j = 0; j < 3; j++) k_(c).sph(0.11, '#9aa0aa', s * (F.floor.x + 0.303) + (j - 1) * 0.12, 0.38, F.floor.z + 0.2, 1, 0.8, 1, 7, 5); }
    }
  },
  spices(c) {
    const { F } = c, cols = ['#b8452a', '#e8a020', '#8a5a2a', '#c0302a', '#d8b050', '#6a7a2a'];
    slots(5, -F.hw * 0.8, F.hw * 0.8, (x, i) => spiceBowl(c, x, c.sy(F.zc + (i % 2 ? 0.1 : -0.08)) + 0.01, F.zc + (i % 2 ? 0.1 : -0.08), cols[i % 6]));
    slots(3, -0.55, 0.55, (x, i) => { k_(c).box(0.34, 0.035, 0.18, '#a8744a', x, c.sy(F.zf - 0.06) + 0.01, F.zf - 0.06, 0, a_(c)); k_(c).cone(0.07, 0.05, cols[(i + 3) % 6], x - 0.07, c.sy(F.zf - 0.06) + 0.045, F.zf - 0.06, 7); k_(c).cone(0.06, 0.04, cols[(i + 1) % 6], x + 0.08, c.sy(F.zf - 0.06) + 0.045, F.zf - 0.06, 7); });
    F.shelves.forEach((s, si) => slots(4, -F.hw * 0.85, F.hw * 0.85, (x, i) => jar(c, x, s.y + 0.02, s.z, 0.07, 0.15, cols[(i + si * 2) % 6], '#8a6a3a')));
    slots(5, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.1, F.hang.z); if (i % 2) chili(c, x, F.hang.y - 0.1, F.hang.z, 6); else garlic(c, x, F.hang.y - 0.1, F.hang.z, 5); });
    for (const s of [-1, 1]) { sack(c, s * F.floor.x, 0, F.floor.z, '#c8b890', 1.1, cols[s > 0 ? 0 : 1]); sack(c, s * (F.floor.x + 0.22), 0, F.floor.z + 0.05, '#b8a880', 0.95, cols[s > 0 ? 3 : 4]); basket(c, s * (F.floor.x - 0.225), 0, F.floor.z + 0.08, 0.2, 0.22, cols.slice(0, 3), 7); }
  },
  toys(c) {
    const { F } = c, cols = ['#c0402a', '#e8d040', '#4a7ac0', '#4aa05a'];
    toyHorse(c, -F.hw * 0.55, c.sy(F.zc) + 0.01, F.zc); doll(c, -0.15, c.sy(F.zc) + 0.01, F.zc, '#b0403a'); doll(c, 0.1, c.sy(F.zc + 0.05) + 0.01, F.zc + 0.05, '#3a5ab0'); toyHorse(c, F.hw * 0.55, c.sy(F.zc) + 0.01, F.zc);
    slots(5, -0.75, 0.75, (x, i) => { if (i % 2) topToy(c, x, c.sy(F.zf - 0.05) + 0.02, F.zf - 0.05, cols[i % 4]); else ball(c, x, c.sy(F.zf - 0.05) + 0.02, F.zf - 0.05, cols[(i + 1) % 4]); });
    F.shelves.forEach((s, si) => slots(4, -F.hw * 0.85, F.hw * 0.85, (x, i) => { if (i % 2) doll(c, x, s.y + 0.02, s.z, cols[(i + si) % 4]); else topToy(c, x, s.y + 0.02, s.z, cols[i % 4]); }));
    slots(4, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.2, F.hang.z); if (i % 2) ball(c, x, F.hang.y - 0.37, F.hang.z, cols[i % 4]); else { k_(c).cone(0.07, 0.14, cols[i % 4], x, F.hang.y - 0.34, F.hang.z, 8, PI, 0); k_(c).sph(0.015, '#fff', x, F.hang.y - 0.2, F.hang.z, 1, 1, 1, 4, 3); } });
    for (const s of [-1, 1]) { crate(c, s * F.floor.x, 0, F.floor.z, 0.5, 0.3, 0.4, 0.2); for (let j = 0; j < 4; j++) ball(c, s * F.floor.x + (j - 1.5) * 0.09, 0.28, F.floor.z, cols[j]); toyHorse(c, s * (F.floor.x + 0.275), 0, F.floor.z + 0.1); }
  },
  wine(c) {
    const { F } = c, gl = ['#2a4a2a', '#3a1a2a', '#4a2a10', '#2a3a4a'];
    slots(4, -F.hw * 0.75, F.hw * 0.75, (x, i) => { barrel(c, x, c.sy(F.zc) + 0.0, F.zc, 0.13, 0.22, WOOD[i % 4], false, true); k_(c).cyl(0.012, 0.012, 0.06, '#c8a050', x, c.sy(F.zc) + 0.06, F.zc + 0.14, 6, PI / 2); });
    slots(5, -0.75, 0.75, (x, i) => bottle(c, x, c.sy(F.zf - 0.06) + 0.012, F.zf - 0.06, gl[i % 4], 0.9));
    slots(2, -0.3, 0.3, (x, i) => k_(c).lathe([[0.001, 0], [0.04, 0.005], [0.03, 0.05], [0.005, 0.08], [0.005, 0.11], [0.04, 0.14], [0.05, 0.16]], '#d8d0b8', x + (i ? 0.25 : -0.25), c.sy(F.zc + 0.1) + 0.01, F.zc + 0.1, 8));
    F.shelves.forEach((s, si) => slots(si ? 5 : 4, -F.hw * 0.85, F.hw * 0.85, (x, i) => { if ((i + si) % 2) { bottle(c, x, s.y + 0.02, s.z, gl[(i + 1) % 4]); bottle(c, x + 0.09, s.y + 0.02, s.z + 0.03, gl[(i + 2) % 4]); } else { barrel(c, x, s.y + 0.02, s.z, 0.12, 0.26, WOOD[i % 4], true); } }));
    slots(5, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.18, F.hang.z); k_(c).lathe([[0.001, 0], [0.06, 0.003], [0.07, 0.07], [0.05, 0.13], [0.001, 0.14]], '#c8a050', x, F.hang.y - 0.32, F.hang.z, 8); });
    for (const s of [-1, 1]) { barrel(c, s * F.floor.x, 0, F.floor.z, 0.3, 0.75, '#7a5a34', true); barrel(c, s * (F.floor.x + 0.341), 0, F.floor.z + 0.12, 0.26, 0.62, '#6a4a2e', true); k_(c).cyl(0.18, 0.18, 0.4, '#7a5230', s * (F.floor.x - 0.25), 0, F.floor.z + 0.1, 8); k_(c).cyl(0.2, 0.2, 0.04, '#8a6a48', s * (F.floor.x - 0.25), 0.4, F.floor.z + 0.1, 8); }
  },
  pottery(c) {
    const { F } = c, cols = ['#b0583a', '#a0522d', '#c08050', '#8a6a48', '#d8c0a0'];
    slots(5, -F.hw * 0.8, F.hw * 0.8, (x, i) => pot(c, x, c.sy(F.zc + (i % 2 ? 0.08 : -0.06)) + 0.01, F.zc + (i % 2 ? 0.08 : -0.06), cols[i % 5], 1, i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : 0));
    slots(3, -0.6, 0.6, (x, i) => { for (let j = 0; j < 3; j++) pot(c, x, c.sy(F.zf - 0.06) + 0.012 + j * 0.05, F.zf - 0.06, cols[(i + j) % 5], 0.7, 1); });
    F.shelves.forEach((s, si) => slots(si ? 5 : 4, -F.hw * 0.88, F.hw * 0.88, (x, i) => { pot(c, x, s.y + 0.02, s.z, cols[(i + si) % 5], 0.8, (i + si) % 3 === 2 ? 2 : (i + si) % 3 === 0 ? 0 : 1); }));
    slots(4, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.2, F.hang.z); pot(c, x, F.hang.y - 0.36, F.hang.z, cols[i % 5], 0.6, 0); });
    for (const s of [-1, 1]) { pot(c, s * F.floor.x, 0, F.floor.z, cols[s > 0 ? 0 : 2], 1.5, 2); pot(c, s * (F.floor.x + 0.275), 0, F.floor.z + 0.12, cols[1], 1.2, 2); for (let j = 0; j < 3; j++) pot(c, s * (F.floor.x - 0.25), j * 0.07, F.floor.z + 0.1, cols[(j + 2) % 5], 1.4, 1); }
  },
  jeweler(c) {
    const { F } = c, a = F.slope;
    k_(c).box(F.hw * 1.7, 0.016, 0.5, '#5a1a2a', 0, c.sy(F.zc) + 0.005, F.zc, 0, a);
    slots(5, -F.hw * 0.7, F.hw * 0.7, (x, i) => { ring(c, x, c.sy(F.zc) + 0.02, F.zc - 0.05); gem(c, x + 0.06, c.sy(F.zc + 0.1) + 0.02, F.zc + 0.1, ['#8a4fd0', '#4fd0c0', '#d04f6a', '#f0d040', '#4f8ad0'][i], 0.034); });
    slots(3, -0.5, 0.5, (x, i) => { k_(c).torus(0.07, 0.007, '#c8a040', x, c.sy(F.zf - 0.05) + 0.02, F.zf - 0.05, PI / 2 - 0.4); for (let j = 0; j < 8; j++) { const q = j / 8 * PI * 2; gem(c, x + Math.cos(q) * 0.07, c.sy(F.zf - 0.05) + 0.02, F.zf - 0.05 + Math.sin(q) * 0.05, '#e8a0c0', 0.012); } });
    F.shelves.forEach((s, si) => slots(3, -F.hw * 0.7, F.hw * 0.7, (x, i) => { k_(c).box(0.28, 0.04, 0.18, '#3a1a22', x, s.y + 0.02, s.z); gem(c, x, s.y + 0.06, s.z, ['#8a4fd0', '#d04f6a', '#4fd0c0'][(i + si) % 3], 0.05); k_(c).torus(0.04, 0.008, '#d8b25a', x + 0.1, s.y + 0.06, s.z, PI / 2 - 0.3); }));
    slots(4, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.18, F.hang.z); for (let j = 0; j < 5; j++) gem(c, x + Math.sin(j) * 0.015, F.hang.y - 0.22 - j * 0.045, F.hang.z, ['#d8b25a', '#8a4fd0', '#d04f6a', '#4fd0c0', '#f0d040'][(i + j) % 5], 0.017); });
    for (const s of [-1, 1]) { crate(c, s * F.floor.x, 0, F.floor.z, 0.5, 0.35, 0.38, 0.2, 0, '#3a2a1a'); k_(c).box(0.46, 0.02, 0.34, '#7a2a3a', s * F.floor.x, 0.33, F.floor.z, 0.2); for (let j = 0; j < 3; j++) gem(c, s * F.floor.x + (j - 1) * 0.1, 0.34, F.floor.z, ['#8a4fd0', '#f0d040', '#d04f6a'][j], 0.035); sack(c, s * (F.floor.x + 0.275), 0, F.floor.z + 0.1, '#6a4a2a', 0.9); }
  },
  books(c) {
    const { F } = c, bc = [['#7a2a2a', '#2a4a7a', '#4a6a2a'], ['#5a3a1a', '#7a5a2a', '#2a3a5a', '#6a2a4a'], ['#2a5a5a', '#7a2a2a']];
    slots(3, -F.hw * 0.65, F.hw * 0.65, (x, i) => book(c, x, c.sy(F.zc) + 0.01, F.zc, bc[i], 0.15 * (i - 1)));
    slots(4, -0.7, 0.7, (x, i) => scroll(c, x, c.sy(F.zf - 0.05) + 0.01, F.zf - 0.06 + (i % 2) * 0.02, 0.2 * i));
    F.shelves.forEach((s, si) => slots(si ? 4 : 5, -F.hw * 0.85, F.hw * 0.85, (x, i) => { for (let j = 0; j < 3; j++) k_(c).box(0.05, 0.22 - (i % 2) * 0.03, 0.17, ['#7a2a2a', '#2a4a7a', '#4a6a2a', '#5a3a1a'][(i + j + si) % 4], x + j * 0.055 - 0.05, s.y + 0.02, s.z); }));
    slots(3, -F.hw * 0.85, F.hw * 0.85, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.2, F.hang.z); k_(c).box(0.22, 0.3, 0.012, '#e8dcc0', x, F.hang.y - 0.5, F.hang.z, 0, 0, (i - 1) * 0.04); });
    for (const s of [-1, 1]) { crate(c, s * F.floor.x, 0, F.floor.z, 0.5, 0.28, 0.4, 0.15); for (let j = 0; j < 3; j++) scroll(c, s * F.floor.x + (j - 1) * 0.1, 0.28, F.floor.z, 0.3 * j); book(c, s * (F.floor.x + 0.303), 0, F.floor.z + 0.1, bc[s > 0 ? 0 : 1], 0.3); }
  },
  herbs(c) {
    const { F } = c, liq = ['#3f8a2a', '#2a6fa8', '#c88a1a', '#8a3a7a', '#a02a2a', '#7dc0a0'];
    slots(6, -F.hw * 0.85, F.hw * 0.85, (x, i) => { if (i % 2) flask(c, x, c.sy(F.zc + (i % 3) * 0.05) + 0.01, F.zc + (i % 3) * 0.05, liq[i % 6], 1.1); else bottle(c, x, c.sy(F.zc - 0.04) + 0.01, F.zc - 0.04, liq[i % 6], 0.9, '#8a6a3a'); });
    mortar(c, -F.hw * 0.5, c.sy(F.zf - 0.1) + 0.012, F.zf - 0.1); scale(c, F.hw * 0.5, c.sy(F.zf - 0.14) + 0.01, F.zf - 0.14);
    slots(4, -0.25, 0.25, (x, i) => flask(c, x + (i - 1.5) * 0.12, c.sy(F.zf - 0.08) + 0.012, F.zf - 0.08, liq[(i + 2) % 6], 0.7));
    F.shelves.forEach((s, si) => slots(si ? 6 : 5, -F.hw * 0.88, F.hw * 0.88, (x, i) => { if ((i + si) % 2) jar(c, x, s.y + 0.02, s.z, 0.065, 0.14, '#a8a070', '#7a6a3a'); else flask(c, x, s.y + 0.02, s.z, liq[(i + si) % 6], 1); }));
    slots(6, -F.hw * 0.88, F.hw * 0.88, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.1, F.hang.z); bunch(c, x, F.hang.y - 0.08, F.hang.z, ['#4f8a3a', '#7a6aa8', '#8aa850'][i % 3], 0.28, 6); });
    for (const s of [-1, 1]) { barrel(c, s * F.floor.x, 0, F.floor.z, 0.24, 0.5, '#6a5a3a'); addPlants(c.add, out => { for (let j = 0; j < 3; j++) herbBunch(out, s * F.floor.x + (j - 1) * 0.1, 0.46, F.floor.z, ['#4f8a3a', '#7a6aa8', '#8aa850'][j], 0.36, 6, j * 31 + s + 5, 1); }); crate(c, s * (F.floor.x + 0.303), 0, F.floor.z + 0.12, 0.45, 0.28, 0.36); for (let j = 0; j < 3; j++) flask(c, s * (F.floor.x + 0.303) + (j - 1) * 0.12, 0.28, F.floor.z + 0.12, liq[(j + 1) % 6], 0.9); herbBasket(c, s * (F.floor.x - 0.25), 0, F.floor.z + 0.1, 0.2, 0.22, ['#4f8a3a', '#8aa850', '#7a6aa8'], 7); }
  },
  cloth(c) {
    const { F } = c, pal = ['#7a1420', '#2a3f7a', '#3f6b2a', '#d8a93c', '#6b1f5a', '#e8e0d0', '#2a6a6a'];
    slots(3, -F.hw * 0.66, F.hw * 0.66, (x, i) => foldedCloth(c, x, c.sy(F.zc) + 0.02, F.zc, 0.46, 0.4, [pal[i], pal[(i + 2) % 7], pal[(i + 4) % 7], pal[(i + 1) % 7], pal[(i + 5) % 7]]));
    slots(5, -0.8, 0.8, (x, i) => bolt(c, x, c.sy(F.zf - 0.06) + 0.01, F.zf - 0.06, 0.06, 0.4, pal[(i + 3) % 7]));
    F.shelves.forEach((s, si) => slots(si ? 6 : 5, -F.hw * 0.88, F.hw * 0.88, (x, i) => bolt(c, x, s.y + 0.02, s.z, 0.075, 0.5, pal[(i + si * 2) % 7])));
    slots(6, -F.hw * 0.9, F.hw * 0.9, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.14, F.hang.z); k_(c).box(0.3, 0.62, 0.018, pal[(i * 2) % 7], x, F.hang.y - 0.78, F.hang.z, 0, 0, (i % 2 - 0.5) * 0.04); k_(c).box(0.3, 0.05, 0.02, pal[(i * 2 + 3) % 7], x, F.hang.y - 0.76, F.hang.z); });
    for (const s of [-1, 1]) { for (let j = 0; j < 4; j++) k_(c).box(0.5, 0.07, 0.36, pal[(j + (s > 0 ? 3 : 0)) % 7], s * F.floor.x, j * 0.07, F.floor.z, 0.1 * j); crate(c, s * (F.floor.x + 0.303), 0, F.floor.z + 0.18, 0.4, 0.34, 0.4, 0.4); k_(c).sph(0.14, '#d8c090', s * (F.floor.x + 0.303), 0.44, F.floor.z + 0.18, 1, 0.8, 1, 7, 5); for (let j = 0; j < 3; j++) k_(c).cyl(0.025, 0.025, 0.12, pal[j], s * (F.floor.x - 0.225) + j * 0.05, 0, F.floor.z + 0.08, 6); }
  },
  curio(c) {
    const { F } = c;
    orb(c, -F.hw * 0.4, c.sy(F.zc) + 0.01, F.zc); cards(c, F.hw * 0.1, c.sy(F.zc + 0.04) + 0.01, F.zc + 0.04); crystal(c, F.hw * 0.6, c.sy(F.zc) + 0.01, F.zc, '#9a6af0');
    slots(5, -0.75, 0.75, (x, i) => { if (i % 2) candle(c, x, c.sy(F.zf - 0.05) + 0.01, F.zf - 0.05); else skullAmulet(c, x, c.sy(F.zf - 0.05) + 0.01, F.zf - 0.05); });
    F.shelves.forEach((s, si) => slots(si ? 5 : 4, -F.hw * 0.88, F.hw * 0.88, (x, i) => { if ((i + si) % 3 === 0) crystal(c, x, s.y + 0.02, s.z, ['#6fd6f0', '#d06af0', '#6af09a'][i % 3]); else if ((i + si) % 3 === 1) flask(c, x, s.y + 0.02, s.z, ['#6a3aa8', '#2aa88a'][i % 2], 1); else book(c, x, s.y + 0.02, s.z, ['#2a1a3a', '#5a2a4a'], 0.3); }));
    slots(5, -F.hw * 0.88, F.hw * 0.88, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.2, F.hang.z); if (i % 2) { k_(c).sph(0.06, '#e8e0cc', x, F.hang.y - 0.28, F.hang.z, 1, 1, 1, 6, 4); } else { k_(c).cone(0.05, 0.14, ['#9a6af0', '#6fd6f0'][i % 2 ? 0 : 1], x, F.hang.y - 0.4, F.hang.z, 5, PI, 0); } });
    for (const s of [-1, 1]) { rug(c, s * F.floor.x, 0.01, F.floor.z, 0.8, 0.5, '#4a1a5a', '#8a5a2a', 0.2); crate(c, s * (F.floor.x + 0.303), 0, F.floor.z + 0.1, 0.4, 0.3, 0.34, 0.3); orb(c, s * F.floor.x, 0.03, F.floor.z); }
  },
  healer(c) {
    const { F } = c, liq = ['#7fd0c0', '#e0a040', '#9ac07a', '#d07a8a'];
    slots(4, -F.hw * 0.75, F.hw * 0.75, (x, i) => { flask(c, x, c.sy(F.zc) + 0.01, F.zc, liq[i], 1.05); jar(c, x + 0.14, c.sy(F.zc + 0.08) + 0.01, F.zc + 0.08, 0.055, 0.1, '#e8e0d0', '#8a6a3a'); });
    slots(5, -0.75, 0.75, (x, i) => bandage(c, x, c.sy(F.zf - 0.06) + 0.012 + (i % 2) * 0.0, F.zf - 0.06));
    mortar(c, F.hw * 0.7, c.sy(F.zf - 0.12) + 0.012, F.zf - 0.12); leechJar(c, -F.hw * 0.7, c.sy(F.zf - 0.12) + 0.012, F.zf - 0.12);
    F.shelves.forEach((s, si) => slots(si ? 5 : 4, -F.hw * 0.85, F.hw * 0.85, (x, i) => { if ((i + si) % 2) leechJar(c, x, s.y + 0.02, s.z); else flask(c, x, s.y + 0.02, s.z, liq[(i + si) % 4], 1); }));
    slots(5, -F.hw * 0.88, F.hw * 0.88, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.1, F.hang.z); bunch(c, x, F.hang.y - 0.08, F.hang.z, ['#7aa850', '#c8a8d8', '#d8c850'][i % 3], 0.26, 5); });
    for (const s of [-1, 1]) { barrel(c, s * F.floor.x, 0, F.floor.z, 0.22, 0.45, '#6a5a3a'); crate(c, s * (F.floor.x + 0.275), 0, F.floor.z + 0.1, 0.42, 0.26, 0.34); for (let j = 0; j < 3; j++) bandage(c, s * (F.floor.x + 0.275) + (j - 1) * 0.1, 0.26, F.floor.z + 0.1); herbBasket(c, s * (F.floor.x - 0.24), 0, F.floor.z + 0.08, 0.2, 0.22, ['#7aa850', '#9ac07a'], 6); }
  },
  exotic(c) {
    const { F } = c, cols = ['#c0306a', '#2a8a8a', '#7a2a4a', '#3a5a2a'];
    slots(2, -F.hw * 0.5, F.hw * 0.5, (x, i) => foldedCloth(c, x, c.sy(F.zc) + 0.02, F.zc, 0.46, 0.4, [cols[i], cols[(i + 1) % 4], cols[(i + 2) % 4], cols[(i + 3) % 4]]));
    teapot(c, 0, c.sy(F.zc) + 0.02, F.zc, '#2e6b4a'); perfume(c, F.hw * 0.4, c.sy(F.zc + 0.1) + 0.02, F.zc + 0.1, '#e8a0c0'); perfume(c, -F.hw * 0.4, c.sy(F.zc + 0.1) + 0.02, F.zc + 0.1, '#6a9ae0');
    slots(4, -0.7, 0.7, (x, i) => { if (i % 2) incense(c, x, c.sy(F.zf - 0.06) + 0.01, F.zf - 0.06); else spiceBowl(c, x, c.sy(F.zf - 0.06) + 0.01, F.zf - 0.06, ['#c8a040', '#8a3a2a'][i % 2]); });
    F.shelves.forEach((s, si) => slots(si ? 5 : 4, -F.hw * 0.88, F.hw * 0.88, (x, i) => { if ((i + si) % 2) teapot(c, x, s.y + 0.02, s.z, cols[i % 4]); else pot(c, x, s.y + 0.02, s.z, ['#2e6b4a', '#c8a040', '#8a3a2a'][i % 3], 0.8, 0); }));
    slots(5, -F.hw * 0.88, F.hw * 0.88, (x, i) => { hangRope(c, x, F.hang.y - 0.04, F.hang.y - 0.2, F.hang.z); k_(c).sph(0.07, cols[i % 4], x, F.hang.y - 0.28, F.hang.z, 1, 1.2, 1, 8, 6); k_(c).box(0.1, 0.02, 0.1, '#d8b060', x, F.hang.y - 0.36, F.hang.z); });
    for (const s of [-1, 1]) { rug(c, s * F.floor.x, 0.01, F.floor.z, 0.9, 0.6, cols[s > 0 ? 0 : 1], '#d8b060', 0.2); pot(c, s * (F.floor.x + 0.275), 0, F.floor.z + 0.12, '#2e6b4a', 1.5, 2); crate(c, s * (F.floor.x - 0.25), 0, F.floor.z + 0.12, 0.4, 0.28, 0.34, 0.3); }
  },
};
const k_ = c => c.k;
const a_ = c => c.F.slope;

/**
 * Desenha a bancada inclinada, a mercadoria, a viga com ganchos e os volumes do chão (tudo no fill de um colored()).
 * k/add = argumentos do fill; kind = id de places/stallGoods.js; F = STALL_FRAME | TENT_FRAME.
 */
export function drawGoods(k, add, kind, F, seed = 1) {
  const fn = GOODS[kind] || GOODS.fruit;
  const c = Ctx(k, add, F, seed * 131 + 7);
  board(c);
  frameHooks(c);
  fn(c);
}
export const GOODS_KINDS = Object.keys(GOODS);
