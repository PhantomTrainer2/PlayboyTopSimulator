// Montarias procedurais animadas: cavalo (pelagens e arreios), burro/mula, camelo, lobo gigante e
// elefante. Cada animal é UMA SkinnedMesh (cores por vértice, esqueleto próprio) — 1 draw call —
// com andadura por velocidade: passo (4 tempos), trote (diagonais), galope, marcha do camelo,
// ócio (respira, pasta, abana o rabo, mexe as orelhas) e pulo.
// V5 (29): o mamute (muita pelagem e peças) sai com menos segmentos onde não aparece, tem uma malha de LONGE (LOD,
// mesma ossada) e as montarias têm esfera de recorte fixa (antes frustumCulled = false: desenhadas em todo passe de
// sombra e mesmo fora da tela). V5 (35): montaria morta tomba de lado e fica deitada (deadRig).
import * as THREE from 'three';
import { mat, geo, ring, clamp, lerp, smooth, PI } from './kit.js';

// ------------------------------------------------------------------ espécies
// h: altura da cernelha · len: comprimento do tronco · leg: espessura das pernas · neck/head: forma
export const SPECIES = {
  horse: { label: 'Cavalo', h: 1.6, len: 1.75, girth: 1, leg: 1, neck: 1, head: 1, ears: 1, tail: 'horse', max: 13, accel: 5, turn: 1.9, jump: 4.8, hp: 60, stride: [1.7, 2.6, 4.6] },
  donkey: { label: 'Mula', h: 1.3, len: 1.45, girth: 1.05, leg: 0.95, neck: 0.85, head: 1.1, ears: 2.2, tail: 'tuft', max: 9, accel: 4, turn: 2.1, jump: 3.5, hp: 50, stride: [1.4, 2.1, 3.4], coat: 'cinza' },
  camel: { label: 'Camelo', h: 2.0, len: 1.9, girth: 0.95, leg: 0.85, neck: 1.5, head: 0.9, ears: 0.6, tail: 'tuft', hump: true, max: 11, accel: 3.5, turn: 1.6, jump: 2.5, hp: 70, stride: [2.0, 3.0, 4.6], pace: true, coat: 'areia' },
  wolf: { label: 'Lobo gigante', h: 1.45, len: 1.7, girth: 0.85, leg: 0.95, neck: 0.7, head: 1.0, ears: 1.3, tail: 'bushy', digit: true, max: 15, accel: 7, turn: 2.4, jump: 5.5, hp: 70, stride: [1.6, 2.6, 5.0], coat: 'lobo', snout: true },
  elephant: { label: 'Elefante', h: 2.9, len: 2.6, girth: 1.35, leg: 2.3, neck: 0.35, head: 1.6, ears: 1, tail: 'thin', trunk: true, max: 6, accel: 1.5, turn: 0.9, jump: 0, hp: 220, stride: [2.0, 2.8, 3.4], coat: 'elefante' },
  // elefante psíquico de guerra pré-histórico: mamute peludo, terceiro olho, armadura; flutua e atira lasers
  mammoth: { label: 'Elefante psíquico de guerra', h: 3.3, len: 2.75, girth: 1.42, leg: 2.4, neck: 0.32, head: 1.85, ears: 0.45, tail: 'thin', trunk: true, fur: true, max: 10, accel: 3, turn: 1.25, jump: 0, hp: 340, stride: [2.2, 3.0, 3.6], coat: 'mamute' },
};
export const COATS = {
  baio: ['#6e4124', '#17110d'], alazao: ['#94501f', '#6e3816'], preto: ['#1d1b1a', '#0f0e0d'], tordilho: ['#b5b2ac', '#77736e'],
  branco: ['#e6e1d8', '#cfc8bc'], malhado: ['#6e4124', '#17110d', 'pinto'], cinza: ['#77736c', '#3a3633'], areia: ['#c49a62', '#8a6a42'],
  lobo: ['#6d6a66', '#2f2d2b'], elefante: ['#8c857c', '#5f5952'], mamute: ['#8a4f2c', '#4e2a17'], 'mamute-roxo': ['#7a4a8c', '#3e2350'], 'mamute-azul': ['#3f6f9a', '#21384f'],
};
const TACK = {
  medieval: { blanket: '#7a1d1d', saddle: '#4a2c17' }, moderna: { blanket: '#2a3f6b', saddle: '#2b1b10' },
  guerra: { blanket: '#1f3a7a', saddle: '#3a2414', armor: true }, nenhum: null,
};

// ------------------------------------------------------------------ montagem da malha com pesos
class Skin {
  constructor() { this.p = []; this.n = []; this.c = []; this.si = []; this.sw = []; this.ix = []; }
  /** g: geometria em pose de ligação; color(v) → THREE.Color; weights(v, i) → [[osso, peso], ...]. */
  add(g, color, weights) {
    const pos = g.attributes.position, nor = g.attributes.normal;
    const base = this.p.length / 3;
    const v = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      this.p.push(v.x, v.y, v.z);
      this.n.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      const col = typeof color === 'function' ? color(v, c) : c.set(color);
      this.c.push(col.r, col.g, col.b);
      const w = weights(v).slice(0, 4);
      while (w.length < 4) w.push([0, 0]);
      const s = w.reduce((a, b) => a + b[1], 0) || 1;
      for (const [b, ww] of w) { this.si.push(b); this.sw.push(ww / s); }
    }
    if (g.index) for (const k of g.index.array) this.ix.push(base + k);
    else for (let i = 0; i < pos.count; i++) this.ix.push(base + i);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.ix);
    g.computeBoundingSphere();
    return g;
  }
}

function loft(rings) {
  const n = rings[0].length, m = rings.length, pos = [], idx = [];
  for (const r of rings) for (const p of r) pos.push(...p);
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  // tampas
  for (const [j, rev] of [[0, true], [m - 1, false]]) {
    const ci = pos.length / 3;
    const cc = rings[j].reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
    pos.push(...cc);
    for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; if (rev) idx.push(ci, a, b); else idx.push(ci, b, a); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// V5 (29): fator de detalhe da malha em construção (1 = como sempre; mamute 0,7; malha de longe 0,45).
// Só muda o número de segmentos das peças — silhueta e cores ficam iguais.
let DQ = 1;
const nq = (n, min = 3) => (DQ >= 1 ? n : Math.max(min, Math.round(n * DQ)));
/** Tronco cônico entre dois pontos (raios r0 → r1), segmentado. */
function seg(a, b, r0, r1, s = 10, h = 4) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const g = new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), nq(s, 5), nq(h, 1));
  g.translate(0, A.distanceTo(B) / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
  g.translate(A.x, A.y, A.z);
  return g;
}
function ellip(c, r, ws = 12, hs = 8) { const g = new THREE.SphereGeometry(1, nq(ws, 5), nq(hs, 4)); g.scale(...r); g.translate(...c); return g; }
/** Peso por projeção no segmento a→b: mistura com o osso pai no começo e com o filho no fim. */
function segW(a, b, bone, parent, child) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), AB = B.clone().sub(A), L2 = AB.lengthSq();
  return v => {
    const t = clamp(v.clone().sub(A).dot(AB) / L2, 0, 1);
    if (t < 0.22 && parent !== null) { const w = 0.5 + 0.5 * (t / 0.22); return [[bone, w], [parent, 1 - w]]; }
    if (t > 0.78 && child !== null) { const w = 0.5 + 0.5 * ((1 - t) / 0.22); return [[bone, w], [child, 1 - w]]; }
    return [[bone, 1]];
  };
}

// ------------------------------------------------------------------ construção
const _cache = new Map();
function rigDef(species, params) {
  const S = SPECIES[species] || SPECIES.horse;
  const k = S.h / 1.6;          // escala geral
  const L = S.len, G = S.girth;
  const by = S.h * 0.78;        // altura do dorso (linha das costas ~ cernelha)
  const cy = by - 0.33 * k * G;  // centro do tronco
  const zr = -L / 2, zf = L / 2;
  const legX = 0.2 * k * G;
  const legR = 0.05 * k * S.leg;
  const J = {};
  J.root = [0, cy, 0];
  J.pelvis = [0, cy + 0.05 * k, zr * 0.55];
  J.chest = [0, cy + 0.05 * k, zf * 0.55];
  const nb = [0, cy + 0.18 * k, zf * 0.85];
  const nl = 0.75 * k * S.neck;
  const neckDir = S.trunk ? [0, 0.3, 1] : species === 'wolf' ? [0, 0.55, 0.85] : [0, 0.78, 0.62];
  J.neck1 = nb;
  J.neck2 = [0, nb[1] + neckDir[1] * nl * 0.55, nb[2] + neckDir[2] * nl * 0.55];
  J.head = [0, nb[1] + neckDir[1] * nl, nb[2] + neckDir[2] * nl];
  if (species === 'camel') { J.neck2 = [0, nb[1] + 0.15 * k, nb[2] + 0.6 * k]; J.head = [0, nb[1] + 0.85 * k, nb[2] + 0.75 * k]; }
  if (S.trunk) {
    // crânio, tromba, orelhas e olhos (cabeça de elefante/mamute)
    const hs = S.head / 1.6, h = J.head;
    const C = [0, h[1] + 0.12 * k, h[2] + 0.18 * k * hs];
    J.cranium = C; J.hs = hs;
    const t0 = [0, C[1] - 0.2 * k * hs, C[2] + 0.31 * k * hs];
    const t1 = [0, t0[1] - 0.42 * k, t0[2] + 0.11 * k];
    const t2 = [0, t1[1] - 0.4 * k, t1[2] + 0.05 * k];
    const t3 = [0, Math.max(0.25 * k, t2[1] - 0.38 * k), t2[2] + 0.1 * k];
    J.trunkPts = [t0, t1, t2, t3];
    J.earPts = [[0.3 * k * hs, C[1] + 0.02 * k, C[2] - 0.1 * k * hs], [-0.3 * k * hs, C[1] + 0.02 * k, C[2] - 0.1 * k * hs]];
    J.eyes = [[0.265 * k * hs, C[1] + 0.02 * k * hs, C[2] + 0.17 * k * hs], [-0.265 * k * hs, C[1] + 0.02 * k * hs, C[2] + 0.17 * k * hs]];
    J.third = [0, C[1] + 0.17 * k * hs, C[2] + 0.3 * k * hs];
  }
  const legs = [];
  for (const [front, s] of [[1, 1], [1, -1], [0, 1], [0, -1]]) {
    const x = s * legX, z0 = front ? zf * 0.62 : zr * 0.68;
    const top = [x, cy - 0.02 * k, z0];
    let a, b, c, d;
    if (front) { a = [x, cy - 0.38 * k * G, z0 + 0.04 * k]; b = [x, S.h * 0.3, z0 + 0.02 * k]; c = [x, S.h * 0.08, z0 + 0.03 * k]; d = [x, 0, z0 + 0.06 * k]; }
    else if (S.digit) { a = [x, cy - 0.32 * k, z0 + 0.12 * k]; b = [x, S.h * 0.3, z0 - 0.16 * k]; c = [x, S.h * 0.07, z0 - 0.08 * k]; d = [x, 0, z0 - 0.02 * k]; }
    else { a = [x, cy - 0.38 * k * G, z0 + 0.14 * k]; b = [x, S.h * 0.36, z0 - 0.12 * k]; c = [x, S.h * 0.08, z0 - 0.06 * k]; d = [x, 0, z0 - 0.03 * k]; }
    if (S.trunk) { a = [x, cy - 0.45 * k, z0]; b = [x, S.h * 0.3, z0 + 0.02]; c = [x, S.h * 0.06, z0]; d = [x, 0, z0]; }
    legs.push({ front, s, top, a, b, c, d });
  }
  return { S, k, by, cy, zr, zf, J, legs, legR };
}

/** Cabeça de elefante / mamute: crânio em domo, face, olhos pequenos com pálpebra nas laterais, orelhas
 *  grandes (elefante) ou pequenas e peludas (mamute), tromba saindo da face e presas curvas. */
function trunkHead(sk, R, B, species, base, dark, belly, params) {
  const { k, J, S } = R;
  const hs = J.hs, C = J.cranium;
  const mam = species === 'mammoth';
  const skinC = (v, c) => { c.copy(base); c.multiplyScalar(0.94 + 0.06 * Math.sin(v.x * 23 + v.y * 17) * Math.cos(v.z * 19)); return c; };
  const H = () => [[B.head, 1]];
  // crânio + face (bochechas) + testa
  sk.add(ellip(C, [0.3 * k * hs, 0.35 * k * hs, 0.33 * k * hs], 20, 14), skinC, H);
  sk.add(ellip([0, C[1] - 0.12 * k * hs, C[2] + 0.17 * k * hs], [0.235 * k * hs, 0.25 * k * hs, 0.2 * k * hs], 18, 12), skinC, H);
  sk.add(ellip([0, C[1] + 0.1 * k * hs, C[2] + 0.18 * k * hs], [0.2 * k * hs, 0.18 * k * hs, 0.16 * k * hs], 16, 10), skinC, H);
  if (mam) sk.add(ellip([0, C[1] + 0.3 * k * hs, C[2] - 0.04 * k * hs], [0.2 * k * hs, 0.22 * k * hs, 0.22 * k * hs], 16, 10), dark, H); // domo peludo
  // boca
  sk.add(ellip([0, C[1] - 0.31 * k * hs, C[2] + 0.18 * k * hs], [0.11 * k * hs, 0.04 * k * hs, 0.08 * k * hs], 10, 6), '#3b2b28', H);
  // olhos: globo escuro + brilho + pálpebra/ruga por cima
  for (const e of J.eyes) {
    const sx = Math.sign(e[0]);
    sk.add(ellip([e[0] * 0.98, e[1], e[2]], [0.03 * k * hs, 0.034 * k * hs, 0.036 * k * hs], 10, 8), '#0d0b0a', H);
    if (DQ < 0.5) continue; // malha de longe: só o globo
    sk.add(ellip([e[0] * 1.02, e[1] + 0.012 * k, e[2] + 0.012 * k], [0.008 * k, 0.008 * k, 0.008 * k], 6, 4), '#e8e2d8', H);
    sk.add(ellip([e[0] * 0.99, e[1] + 0.035 * k * hs, e[2] - 0.004 * k], [0.05 * k * hs, 0.018 * k * hs, 0.05 * k * hs], 10, 6), (v, c) => c.copy(base).multiplyScalar(0.8), H);
    sk.add(ellip([e[0] * 0.97, e[1] - 0.03 * k * hs, e[2] - 0.02 * k], [0.045 * k * hs, 0.012 * k * hs, 0.045 * k * hs], 8, 5), (v, c) => c.copy(base).multiplyScalar(0.85), H);
    void sx;
  }
  // orelhas: abas grandes atrás dos olhos (elefante) / pequenas e peludas (mamute)
  J.earPts.forEach((ep, i) => {
    const s = i === 0 ? 1 : -1;
    const g = new THREE.CylinderGeometry(1, 1, 1, nq(22, 8), 1);
    const pos = g.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      // disco achatado com a borda de baixo afinando (formato de folha)
      const x = pos.getX(j), z = pos.getZ(j);
      const lower = x < 0 ? 1 - 0.35 * Math.abs(x) : 1;
      pos.setXYZ(j, x * lower, pos.getY(j), z);
    }
    g.computeVertexNormals();
    const sc = mam ? 0.45 : 1;
    g.scale(0.5 * k * sc * hs, 0.035 * k, 0.4 * k * sc * hs);   // x = altura, z = largura (antes de girar)
    g.rotateZ(PI / 2); g.rotateY(s * 0.42);
    g.translate(ep[0] + s * 0.06 * k, ep[1] - 0.16 * k * sc, ep[2] - 0.18 * k * sc);
    sk.add(g, (v, c) => c.copy(mam ? dark : base).multiplyScalar(0.9), () => [[i === 0 ? B.earL : B.earR, 1]]);
  });
  // tromba: 3 segmentos afinando, com anéis (rugas) e ponta
  const T = J.trunkPts;
  const ids = [B.trunk1, B.trunk2, B.trunk3];
  const rr = [0.15 * k * hs, 0.11 * k * hs, 0.08 * k * hs, 0.055 * k * hs];
  for (let i = 0; i < 3; i++) {
    sk.add(seg(T[i], T[i + 1], rr[i], rr[i + 1], 12, 4), skinC, segW(T[i], T[i + 1], ids[i], i === 0 ? B.head : ids[i - 1], i < 2 ? ids[i + 1] : null));
    // rugas: 3 anéis por segmento (mamute: 2; de longe: nenhum)
    const nr = DQ >= 1 ? 3 : DQ >= 0.5 ? 2 : 0;
    for (let j = 1; j <= nr; j++) {
      const t = j / (nr + 1), p = T[i].map((a, n) => a + (T[i + 1][n] - a) * t);
      const r = rr[i] + (rr[i + 1] - rr[i]) * t;
      const ring = new THREE.TorusGeometry(r * 1.02, r * 0.07, DQ >= 1 ? 4 : 3, nq(14, 8)); ring.rotateX(PI / 2 - 0.15); ring.translate(...p);
      sk.add(ring, (v, c) => c.copy(base).multiplyScalar(0.8), () => [[ids[i], 1]]);
    }
  }
  sk.add(ellip(T[3], [rr[3] * 1.1, rr[3] * 0.8, rr[3] * 1.1], 10, 6), (v, c) => c.copy(base).multiplyScalar(0.85), () => [[B.trunk3, 1]]);
  // presas
  for (const s of [1, -1]) {
    const a = [s * 0.13 * k * hs, C[1] - 0.27 * k * hs, C[2] + 0.24 * k * hs];
    const pts = mam
      ? [a, [s * 0.26 * k * hs, a[1] - 0.3 * k, a[2] + 0.36 * k], [s * 0.3 * k * hs, a[1] - 0.16 * k, a[2] + 0.78 * k], [s * 0.22 * k * hs, a[1] + 0.22 * k, a[2] + 0.98 * k], [s * 0.1 * k * hs, a[1] + 0.46 * k, a[2] + 0.84 * k]]
      : [a, [s * 0.17 * k * hs, a[1] - 0.2 * k, a[2] + 0.3 * k], [s * 0.16 * k * hs, a[1] - 0.16 * k, a[2] + 0.55 * k], [s * 0.12 * k * hs, a[1] + 0.02 * k, a[2] + 0.7 * k]];
    const r0 = (mam ? 0.07 : 0.05) * k * hs;
    for (let i = 0; i < pts.length - 1; i++) sk.add(seg(pts[i], pts[i + 1], r0 * (1 - i / pts.length), r0 * (1 - (i + 1) / pts.length) + 0.004, 10, 2), '#efe6cf', H);
  }
  if (mam) {
    // placa de guerra na testa (metal com borda dourada) e penacho
    const f = [0, C[1] + 0.1 * k * hs, C[2] + 0.28 * k * hs];
    const plate = new THREE.SphereGeometry(1, nq(16, 8), nq(10, 4), -PI * 0.4, PI * 0.8, PI * 0.25, PI * 0.45);
    plate.scale(0.26 * k * hs, 0.26 * k * hs, 0.14 * k * hs); plate.rotateX(-0.25); plate.translate(f[0], f[1] - 0.02 * k, f[2] - 0.1 * k * hs);
    sk.add(plate, '#8d949c', H);
    const rim = new THREE.TorusGeometry(0.2 * k * hs, 0.012 * k, nq(5, 3), nq(22, 8), PI); rim.rotateZ(PI); rim.translate(f[0], f[1] + 0.04 * k, f[2] + 0.015 * k);
    sk.add(rim, '#d6ad3c', H);
    for (const s of [1, -1]) { const c2 = new THREE.ConeGeometry(0.03 * k, 0.16 * k, 6); c2.rotateZ(-s * 0.5); c2.translate(s * 0.14 * k * hs, f[1] + 0.25 * k * hs, f[2] - 0.05 * k); sk.add(c2, '#d6ad3c', H); }
    // tufos na cabeça e "barba" nas bochechas
    furTufts(sk, R, B, [[C, [0.28 * k * hs, 0.36 * k * hs, 0.3 * k * hs], DQ < 0.5 ? 14 : 40, B.head, 0.6]], dark, base, 11);
  }
}

/** Tufos de pelo (cones apontando para fora e para baixo) espalhados em elipsoides. list: [[centro, raios, n, osso|fn, minY]] */
function furTufts(sk, R, B, list, dark, base, seed = 1) {
  const { k } = R;
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const c1 = new THREE.Color();
  for (const [c, r, n, bone, minDot = -1] of list) {
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1, th = rnd() * PI * 2;
      const nx = Math.sqrt(1 - u * u) * Math.cos(th), ny = u, nz = Math.sqrt(1 - u * u) * Math.sin(th);
      if (ny < minDot) continue;
      const p = [c[0] + nx * r[0], c[1] + ny * r[1], c[2] + nz * r[2]];
      const len = (0.12 + rnd() * 0.16) * k;
      const g = DQ >= 1 ? new THREE.ConeGeometry(0.035 * k, len, 4) : new THREE.ConeGeometry(0.04 * k, len, 3, 1, true); // base enterrada no corpo
      g.translate(0, -len / 2, 0);
      const dir = new THREE.Vector3(nx * 0.6, -1, nz * 0.6).normalize();
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir));
      g.translate(...p);
      const col = c1.copy(dark).lerp(base, rnd() * 0.5).clone();
      sk.add(g, col, typeof bone === 'function' ? bone : () => [[bone, 1]]);
    }
  }
}

function buildMesh(species, params) {
  const key = species + JSON.stringify(params || {});
  if (_cache.has(key)) return _cache.get(key);
  DQ = params?.lod ? 0.45 : species === 'mammoth' ? 0.7 : 1;
  try { return buildMeshQ(species, params, key); } finally { DQ = 1; }
}
function buildMeshQ(species, params, key) {
  const R = rigDef(species, params);
  const { S, k, J, legs, cy, zr, zf, legR } = R;
  const coat = COATS[params.coat] || COATS[S.coat] || COATS.baio;
  const base = new THREE.Color(coat[0]), dark = new THREE.Color(coat[1]);
  const belly = base.clone().lerp(new THREE.Color('#f0e6d6'), species === 'donkey' || species === 'wolf' ? 0.45 : 0.08);
  const hoof = new THREE.Color(S.digit ? '#2b2826' : '#2a221c');
  const pinto = coat[2] === 'pinto';
  const white = new THREE.Color('#ece7de');
  const noise = (v) => Math.sin(v.x * 7.1 + v.z * 3.3) * Math.cos(v.y * 5.2 - v.z * 2.1) + Math.sin(v.z * 9.7 + v.y * 2.2) * 0.5;
  const bodyCol = (v, c) => {
    const t = clamp((v.y - (cy - 0.45 * k)) / (0.8 * k), 0, 1);
    c.copy(belly).lerp(base, smooth(0.15, 0.7, t));
    if (pinto && noise(v) > 0.35) c.copy(white);
    c.multiplyScalar(0.92 + 0.08 * Math.sin(v.z * 13 + v.y * 7));
    return c;
  };
  // ossos: 0 root 1 pelvis 2 chest 3 neck1 4 neck2 5 head ; pernas 6..21 ; rabo 22..24 ; tromba/orelhas 25..
  const B = { root: 0, pelvis: 1, chest: 2, neck1: 3, neck2: 4, head: 5, tail1: 22, tail2: 23, tail3: 24, trunk1: 25, trunk2: 26, trunk3: 27, earL: 28, earR: 29 };
  const sk = new Skin();
  // tronco
  const rings = [];
  const st = [[-1.0, 0.04, 0.35, 0.3], [-0.92, 0.0, 0.62, 0.6], [-0.7, 0.03, 0.9, 0.92], [-0.4, 0.0, 0.94, 0.98], [0, -0.03, 0.96, 1.0], [0.35, -0.02, 0.95, 1.0], [0.62, 0.02, 0.9, 1.0], [0.85, 0.06, 0.72, 0.82], [1.0, 0.12, 0.42, 0.5]];
  const rx0 = 0.34 * k * S.girth, ry0 = 0.36 * k * S.girth;
  for (const [t, dy, sx, sy] of st) rings.push(ring(DQ < 0.5 ? 10 : 14, 0, cy + dy * k, t * zf * 1.02, rx0 * sx, ry0 * sy, 1.15));
  const torso = loft(rings);
  if (S.hump) { const p = torso.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); if (y > cy) p.setY(i, y + 0.45 * k * Math.exp(-((z + 0.05) ** 2) / 0.12) * clamp((y - cy) / (ry0), 0, 1)); } torso.computeVertexNormals(); }
  sk.add(torso, bodyCol, v => { const w = smooth(zr * 0.4, zf * 0.4, v.z); return [[B.chest, w], [B.pelvis, 1 - w]]; });
  // pescoço
  const nRings = [];
  const n0 = new THREE.Vector3(...J.neck1), n2 = new THREE.Vector3(...J.head), n1 = new THREE.Vector3(...J.neck2);
  const curve = new THREE.QuadraticBezierCurve3(n0.clone().add(new THREE.Vector3(0, -0.08 * k, -0.1 * k)), n1, n2);
  const neckR0 = (S.trunk ? 0.42 : species === 'wolf' ? 0.24 : 0.2) * k * S.girth;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6, p = curve.getPoint(t);
    const r = lerp(neckR0, neckR0 * (S.trunk ? 0.85 : 0.55), t);
    nRings.push(ring(DQ < 0.5 ? 8 : 12, 0, p.y, p.z, r * 0.62, r * (species === 'camel' ? 0.75 : 1.05), 1.1));
  }
  sk.add(loft(nRings), (v, c) => c.copy(base).lerp(belly, 0.2), v => {
    const t = clamp((v.y - n0.y) / Math.max(0.01, n2.y - n0.y), 0, 1);
    if (t < 0.3) { const w = t / 0.3; return [[B.neck1, 0.5 + w * 0.5], [B.chest, 0.5 - w * 0.5]]; }
    if (t < 0.7) { const w = (t - 0.3) / 0.4; return [[B.neck2, w], [B.neck1, 1 - w]]; }
    const w = (t - 0.7) / 0.3; return [[B.head, w * 0.5], [B.neck2, 1 - w * 0.5]];
  });
  // cabeça
  const hd = new THREE.Vector3(...J.head);
  let hl = 0.5 * k, hDir = new THREE.Vector3(0, -0.5, 1).normalize(), hw0 = 0.2 * k;
  if (S.trunk) trunkHead(sk, R, B, species, base, dark, belly, params);
  else {
    hl = 0.55 * k * S.head * (species === 'wolf' ? 0.85 : species === 'elephant' ? 0.55 : 1);
    hDir = species === 'camel' ? new THREE.Vector3(0, -0.25, 1).normalize() : species === 'wolf' ? new THREE.Vector3(0, -0.15, 1).normalize() : species === 'elephant' ? new THREE.Vector3(0, -0.5, 1).normalize() : new THREE.Vector3(0, -0.75, 0.66).normalize();
    const hRings = [];
    hw0 = (species === 'elephant' ? 0.55 : species === 'wolf' ? 0.15 : 0.12) * k * S.head;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6, p = hd.clone().addScaledVector(hDir, hl * t);
      const w = hw0 * lerp(1, S.snout ? 0.35 : species === 'elephant' ? 0.7 : 0.62, t ** 0.8) * (i === 0 ? 0.8 : 1);
      hRings.push(ring(12, 0, p.y, p.z, w * (species === 'elephant' ? 1 : 0.85), w * (S.snout ? 1.0 - t * 0.3 : 1.25), 1.2));
    }
    const muzzle = species === 'horse' || species === 'donkey' ? new THREE.Color('#2a2420').lerp(base, 0.35) : species === 'donkey' ? white : base;
    sk.add(loft(hRings), (v, c) => { const t = clamp(v.clone().sub(hd).dot(hDir) / hl, 0, 1); return c.copy(base).lerp(species === 'donkey' ? white : muzzle, smooth(0.6, 1, t)); }, () => [[B.head, 1]]);
    // olhos, orelhas, narinas
    const eyeY = hd.y + hDir.y * hl * 0.25 + 0.05 * k, eyeZ = hd.z + hDir.z * hl * 0.25;
    for (const s of [1, -1]) {
      sk.add(ellip([s * hw0 * 0.82, eyeY, eyeZ], [0.025 * k, 0.03 * k, 0.03 * k], 8, 6), '#0b0a09', () => [[B.head, 1]]);
      const eb = [s * hw0 * 0.5, hd.y + 0.1 * k, hd.z - 0.02 * k];
      if (species === 'elephant') {
        const ear = new THREE.SphereGeometry(1, 12, 8, 0, PI); ear.scale(0.08 * k, 0.55 * k, 0.45 * k); ear.rotateY(s > 0 ? -PI / 2 : PI / 2);
        ear.translate(s * hw0 * 1.05, hd.y - 0.15 * k, hd.z - 0.15 * k);
        sk.add(ear, (v, c) => c.copy(base).multiplyScalar(0.92), () => [[s > 0 ? B.earL : B.earR, 1]]);
      } else {
        const e = new THREE.ConeGeometry(0.045 * k * S.ears ** 0.5, 0.13 * k * S.ears, 6); e.translate(0, 0.065 * k * S.ears, 0); e.rotateZ(-s * 0.3); e.rotateX(species === 'wolf' ? 0.1 : -0.25); e.translate(...eb);
        sk.add(e, dark, () => [[s > 0 ? B.earL : B.earR, 1]]);
      }
    }
    // crina / tromba / presas
    if (species === 'horse' || species === 'donkey') {
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, p = curve.getPoint(t * 0.95);
        const g = new THREE.BoxGeometry(0.035 * k, (species === 'donkey' ? 0.07 : 0.12) * k, 0.1 * k);
        g.rotateX(-0.6); g.translate(0, p.y + neckR0 * 0.85 * (1 - t * 0.4) + 0.02, p.z - 0.04 * k);
        sk.add(g, dark, () => [[t < 0.5 ? B.neck1 : t < 0.85 ? B.neck2 : B.head, 1]]);
      }
      const fl = new THREE.BoxGeometry(0.03 * k, 0.1 * k, 0.12 * k); fl.rotateX(0.9); fl.translate(0, hd.y + 0.08 * k, hd.z + 0.08 * k);
      sk.add(fl, dark, () => [[B.head, 1]]);
    }
  }
  // pernas
  legs.forEach((g, i) => {
    const b0 = 6 + i * 4, par = g.front ? B.chest : B.pelvis;
    const thick = (g.front ? 1 : 1.2) * legR;
    const sock = (v, c) => { c.copy(base).lerp(dark, species === 'horse' || species === 'donkey' ? smooth(0.42 * k, 0.22 * k, v.y) : 0); if (pinto && noise(v) > 0.6) c.copy(white); return c; };
    sk.add(seg(g.top, g.a, thick * 2.6, thick * 1.7), bodyCol, segW(g.top, g.a, b0, par, b0 + 1));
    sk.add(seg(g.a, g.b, thick * 1.6, thick * 1.05), sock, segW(g.a, g.b, b0 + 1, b0, b0 + 2));
    sk.add(seg(g.b, g.c, thick * 0.95, thick * 0.85), sock, segW(g.b, g.c, b0 + 2, b0 + 1, b0 + 3));
    if (S.trunk) sk.add(seg(g.c, g.d, thick * 1.05, thick * 1.15, 12, 1), '#d8d0c2', () => [[b0 + 3, 1]]);
    else if (S.digit) { const p = ellip([g.d[0], 0.05 * k, g.d[2] + 0.05 * k], [thick * 1.3, 0.06 * k, thick * 2.2]); sk.add(p, base, () => [[b0 + 3, 1]]); sk.add(seg(g.c, [g.d[0], 0.06 * k, g.d[2]], thick * 0.9, thick * 1.1), base, segW(g.c, g.d, b0 + 3, b0 + 2, null)); }
    else { sk.add(seg(g.c, [g.d[0], 0.07 * k, g.d[2]], thick * 0.9, thick * 1.0), sock, segW(g.c, g.d, b0 + 3, b0 + 2, null)); sk.add(seg([g.d[0], 0.0, g.d[2]], [g.d[0], 0.08 * k, g.d[2] - 0.01], thick * 1.35, thick * 1.05, 10, 1), hoof, () => [[b0 + 3, 1]]); }
  });
  // rabo
  const tb = [0, cy + 0.12 * k, zr * 1.0];
  const tt = S.tail;
  const t1 = [0, tb[1] - (tt === 'bushy' ? 0.05 : 0.15) * k, tb[2] - 0.15 * k], t2 = [0, tb[1] - (tt === 'bushy' ? 0.25 : 0.5) * k, tb[2] - (tt === 'bushy' ? 0.45 : 0.25) * k], t3 = [0, tb[1] - (tt === 'bushy' ? 0.45 : 0.85) * k, tb[2] - (tt === 'bushy' ? 0.7 : 0.3) * k];
  const tr = tt === 'horse' ? 0.07 : tt === 'bushy' ? 0.1 : 0.03;
  const tailC = tt === 'bushy' ? base : dark;
  sk.add(seg(tb, t1, 0.05 * k, tr * k, 8, 2), tailC, segW(tb, t1, B.tail1, B.pelvis, B.tail2));
  sk.add(seg(t1, t2, tr * k * (tt === 'bushy' ? 1.4 : 1), tr * k * (tt === 'horse' ? 1.3 : 1.2), 8, 3), tailC, segW(t1, t2, B.tail2, B.tail1, B.tail3));
  sk.add(seg(t2, t3, tr * k * 1.25, tt === 'thin' || tt === 'tuft' ? 0.02 * k : tr * k * 0.6, 8, 3), tailC, segW(t2, t3, B.tail3, B.tail2, null));
  if (tt === 'tuft' || tt === 'thin') sk.add(ellip(t3, [0.04 * k, 0.09 * k, 0.04 * k], 6, 5), dark, () => [[B.tail3, 1]]);
  // arreios / sela / armadura / liteira (elefante)
  const tack = species === 'horse' || species === 'donkey' || species === 'camel' ? TACK[params.tack || (species === 'horse' ? 'medieval' : 'moderna')] : species === 'wolf' ? TACK[params.tack || 'moderna'] : null;
  const sz = (species === 'camel' ? -0.25 : 0.05) * k, sy = R.by + (S.hump ? 0.42 * k : 0.02);
  const W2 = v => { const w = smooth(zr * 0.4, zf * 0.4, v.z); return [[B.chest, w], [B.pelvis, 1 - w]]; };
  if (tack) {
    const bl = new THREE.CylinderGeometry(rx0 * 1.06, rx0 * 1.06, 0.62 * k, 16, 1, true, -PI * 0.75, PI * 1.5); bl.rotateX(PI / 2); bl.rotateZ(PI); bl.scale(1, 1.02, 1); bl.translate(0, cy + 0.02 * k, sz);
    sk.add(bl, tack.blanket, W2);
    const sd = ellip([0, sy + 0.02, sz], [rx0 * 0.62, 0.07 * k, 0.3 * k], 12, 6); sk.add(sd, tack.saddle, W2);
    sk.add(ellip([0, sy + 0.08, sz + 0.24 * k], [0.08 * k, 0.07 * k, 0.05 * k], 8, 5), tack.saddle, W2);
    for (const s of [1, -1]) {
      sk.add(seg([s * rx0 * 1.02, sy, sz], [s * rx0 * 1.08, cy - 0.25 * k, sz], 0.012, 0.012, 5, 1), '#20160e', W2);
      const st = new THREE.TorusGeometry(0.05 * k, 0.012, 5, 10); st.translate(s * rx0 * 1.08, cy - 0.3 * k, sz); sk.add(st, '#8a8f96', W2);
    }
    // cabeçada + rédeas
    const mz = hd.clone().addScaledVector(hDir, hl * 0.62);
    const nb2 = new THREE.TorusGeometry(hw0 * 0.75, 0.012, 5, 14); nb2.rotateX(PI / 2 + Math.atan2(hDir.z, -hDir.y) * 0); nb2.scale(1, 1, 1.25); nb2.rotateX(Math.atan2(hDir.z, hDir.y)); nb2.translate(mz.x, mz.y, mz.z);
    sk.add(nb2, '#20160e', () => [[B.head, 1]]);
    if (tack.armor) {
      const ch = ellip([0, hd.y + hDir.y * hl * 0.4 + 0.04, hd.z + hDir.z * hl * 0.4], [hw0 * 0.9, 0.05 * k, hl * 0.45], 10, 6); ch.rotateX(0); sk.add(ch, '#a0a6ad', () => [[B.head, 1]]);
      const sk2 = new THREE.CylinderGeometry(rx0 * 1.12, rx0 * 1.25, 0.6 * k, 18, 1, true); sk2.translate(0, cy - 0.32 * k, zr * 0.35); sk.add(sk2, tack.blanket, W2);
      const sk3 = new THREE.CylinderGeometry(rx0 * 1.12, rx0 * 1.25, 0.6 * k, 18, 1, true); sk3.translate(0, cy - 0.32 * k, zf * 0.4); sk.add(sk3, tack.blanket, W2);
    }
  }
  if (species === 'elephant') {
    const hw = new THREE.BoxGeometry(1.3 * k * 0.5, 0.12, 1.4 * k * 0.5); hw.translate(0, R.by + 0.08, 0); sk.add(hw, '#6a3a1c', W2);
    const cl = new THREE.CylinderGeometry(0.85, 0.95, 0.5, 20, 1, true); cl.scale(1, 1, 1.1); cl.translate(0, R.by - 0.15, 0); sk.add(cl, '#8a1f2a', W2);
    for (const [x, z] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) sk.add(seg([x, R.by + 0.12, z], [x, R.by + 1.05, z], 0.03, 0.03, 6, 1), '#c9a24a', W2);
    const roof = new THREE.ConeGeometry(0.95, 0.5, 4); roof.rotateY(PI / 4); roof.translate(0, R.by + 1.3, 0); sk.add(roof, '#b8862f', W2);
    for (const s of [1, -1]) { const rail = new THREE.BoxGeometry(1.2, 0.06, 0.06); rail.translate(0, R.by + 0.45, s * 0.6); sk.add(rail, '#c9a24a', W2); }
  }
  if (species === 'mammoth') {
    // pelagem: tufos no corpo todo e "saia" de pelo comprido na barriga
    const G = S.girth, rx = 0.34 * k * G, ry = 0.36 * k * G;
    const zW = v => { const w = smooth(zr * 0.4, zf * 0.4, v.z); return [[B.chest, w], [B.pelvis, 1 - w]]; };
    const far = DQ < 0.5;
    furTufts(sk, R, B, [[[0, cy + 0.02 * k, zf * 0.38], [rx * 1.0, ry * 1.0, zf * 0.62], far ? 40 : 120, zW, -0.35], [[0, cy, zr * 0.38], [rx * 0.98, ry * 0.98, -zr * 0.62], far ? 34 : 100, zW, -0.35]], dark, base, 3);
    let seed = 77; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let i = 0, nS = far ? 34 : 70; i < nS; i++) {
      const a = PI * (0.15 + 0.7 * rnd()) * (rnd() > 0.5 ? 1 : -1) + PI / 2, z = (rnd() * 2 - 1) * zf * 0.85;
      const x = Math.cos(a) * rx * 0.95, y = cy - Math.abs(Math.sin(a)) * ry * 0.85;
      const len = (0.35 + rnd() * 0.3) * k;
      const strand = DQ >= 1 ? new THREE.ConeGeometry(0.05 * k, len, 4) : new THREE.ConeGeometry(0.055 * k, len, 3, 1, true); strand.translate(x, y - len / 2 + 0.04 * k, z);
      sk.add(strand, new THREE.Color().copy(dark).lerp(base, rnd() * 0.4), zW);
    }
    // plataforma de guerra: assoalho, ameias, escudos e estandartes
    const by = R.by + 0.06;
    const deck = new THREE.BoxGeometry(1.25 * k * 0.55, 0.1, 1.5 * k * 0.55); deck.translate(0, by + 0.06, -0.05); sk.add(deck, '#5a3418', W2);
    const cl = new THREE.CylinderGeometry(rx * 1.05, rx * 1.12, 0.6 * k, nq(22, 12), 1, true); cl.scale(1, 1, 1.15); cl.translate(0, cy + 0.18 * k, -0.05); sk.add(cl, '#5e2580', W2);
    const trimR = new THREE.TorusGeometry(rx * 1.12, 0.02 * k, 3, nq(26, 12)); trimR.rotateX(PI / 2); trimR.scale(1, 1, 1.15); trimR.translate(0, cy - 0.12 * k, -0.05); sk.add(trimR, '#d6ad3c', W2);
    const hwx = 1.25 * k * 0.275, hwz = 1.5 * k * 0.275;
    for (const [x, z, w, d] of [[hwx, 0, 0.06, hwz * 2], [-hwx, 0, 0.06, hwz * 2], [0, hwz, hwx * 2, 0.06], [0, -hwz, hwx * 2, 0.06]]) {
      const r = new THREE.BoxGeometry(w, 0.32, d); r.translate(x, by + 0.27, z - 0.05); sk.add(r, '#6a3a1c', W2);
      const n = far ? 0 : Math.round(Math.max(w, d) / 0.22); // ameias: só de perto
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; const m = new THREE.BoxGeometry(w > d ? 0.11 : 0.08, 0.14, w > d ? 0.08 : 0.11); m.translate(x + (w > d ? t * w : 0), by + 0.49, z - 0.05 + (w > d ? 0 : t * d)); sk.add(m, '#6a3a1c', W2); }
    }
    for (const sx of [1, -1]) for (const z of [-0.35, 0.3]) { const sh = new THREE.CylinderGeometry(0.2, 0.2, 0.04, nq(14, 6)); sh.rotateZ(PI / 2); sh.translate(sx * (hwx + 0.04), by + 0.22, z); sk.add(sh, z > 0 ? '#c9a24a' : '#8d949c', W2); }
    for (const sx of [1, -1]) {
      sk.add(seg([sx * hwx, by + 0.1, -hwz - 0.05], [sx * hwx, by + 1.55, -hwz - 0.05], 0.025, 0.02, 6, 1), '#3b2412', W2);
      const fl = new THREE.BufferGeometry(); fl.setAttribute('position', new THREE.Float32BufferAttribute([sx * hwx, by + 1.5, -hwz - 0.05, sx * hwx, by + 1.05, -hwz - 0.05, sx * hwx, by + 1.28, -hwz - 0.75, sx * hwx + 0.001, by + 1.5, -hwz - 0.05, sx * hwx + 0.001, by + 1.28, -hwz - 0.75, sx * hwx + 0.001, by + 1.05, -hwz - 0.05], 3)); fl.setIndex([0, 1, 2, 3, 4, 5]); fl.computeVertexNormals();
      sk.add(fl, '#7a2fa0', W2);
    }
  }
  const g = sk.build();
  g.userData.shared = true;
  const out = { g, R, B };
  _cache.set(key, out);
  return out;
}

const _inv = new THREE.Matrix4(), _ray = new THREE.Ray(), _hit = new THREE.Vector3(), _sph = new THREE.Sphere();
/** Esfera de recorte (espaço da malha): a da pose de ligação com 35% de folga. */
function cullSphere(g) {
  if (!g.boundingSphere) g.computeBoundingSphere();
  const s = g.boundingSphere.clone();
  s.radius *= 1.35;
  return s;
}
/** Raycast da montaria pela caixa delimitadora (rápido; serve para clique, armas e o raio-X). */
function animalRaycast(raycaster, intersects) {
  const g = this.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  if (!g.boundingSphere) g.computeBoundingSphere();
  _sph.copy(g.boundingSphere).applyMatrix4(this.matrixWorld);
  if (!raycaster.ray.intersectsSphere(_sph)) return;
  _inv.copy(this.matrixWorld).invert();
  _ray.copy(raycaster.ray).applyMatrix4(_inv);
  if (!_ray.intersectBox(g.boundingBox, _hit)) return;
  _hit.applyMatrix4(this.matrixWorld);
  const distance = raycaster.ray.origin.distanceTo(_hit);
  if (distance < raycaster.near || distance > raycaster.far) return;
  intersects.push({ distance, point: _hit.clone(), object: this, face: null, faceIndex: null });
}

/** Cria esqueleto e malha de uma montaria. */
export function buildAnimal(species, params = {}) {
  const { g, R, B } = buildMesh(species, params);
  const { J, legs, S, k } = R;
  const bones = [];
  const mk = (name, pos, parent) => { const b = new THREE.Bone(); b.name = name; b.userData.world = pos; bones.push(b); if (parent) { b.position.set(pos[0] - parent.userData.world[0], pos[1] - parent.userData.world[1], pos[2] - parent.userData.world[2]); parent.add(b); } else b.position.set(...pos); return b; };
  const root = mk('root', J.root);
  const pelvis = mk('pelvis', J.pelvis, root), chest = mk('chest', J.chest, root);
  const neck1 = mk('neck1', J.neck1, chest), neck2 = mk('neck2', J.neck2, neck1), head = mk('head', J.head, neck2);
  const legB = [];
  for (const L of legs) {
    const par = L.front ? chest : pelvis;
    const a = mk('l0', L.top, par), b = mk('l1', L.a, a), c = mk('l2', L.b, b), d = mk('l3', L.c, c);
    legB.push([a, b, c, d]);
  }
  const tb = [0, R.cy + 0.12 * k, R.zr];
  const tail1 = mk('tail1', tb, pelvis);
  const tail2 = mk('tail2', [0, tb[1] - 0.15 * k, tb[2] - 0.15 * k], tail1);
  const tail3 = mk('tail3', [0, tb[1] - 0.5 * k, tb[2] - 0.25 * k], tail2);
  const hd = J.head;
  const TP = J.trunkPts || [[0, hd[1] - 0.2 * k, hd[2] + 0.35 * k], [0, hd[1] - 0.75 * k, hd[2] + 0.6 * k], [0, hd[1] - 1.25 * k, hd[2] + 0.65 * k]];
  const trunk1 = mk('trunk1', TP[0], head), trunk2 = mk('trunk2', TP[1], trunk1), trunk3 = mk('trunk3', TP[2], trunk2);
  const EP = J.earPts || [[0.1 * k, hd[1] + 0.05, hd[2]], [-0.1 * k, hd[1] + 0.05, hd[2]]];
  const earL = mk('earL', EP[0], head), earR = mk('earR', EP[1], head);
  const mesh = new THREE.SkinnedMesh(g, mat('animal', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 })));
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.add(root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.userData.part = true;
  // V5 (29): esfera de recorte FIXA (pose de ligação com folga para andar, flutuar e tombar morta). Antes era
  // frustumCulled = false: o animal entrava em todo passe (sombra do sol, cubos das tochas…) mesmo fora de vista;
  // e a esfera automática da SkinnedMesh aplicaria os ossos em cada vértice na CPU.
  mesh.boundingSphere = cullSphere(g);
  mesh.frustumCulled = true;
  // raio barato: o raycast padrão de SkinnedMesh aplica os ossos a CADA vértice (a "bola de raio-X" do núcleo
  // lança 5 raios a cada 0,08 s contra a montaria em que estou → travadas). Aqui: caixa da pose de ligação.
  mesh.raycast = animalRaycast;
  // V5 (29): malha de LONGE do mamute (menos pelo e segmentos), presa à MESMA ossada — troca por visibilidade
  let lod = null;
  if (species === 'mammoth' && !params.lod) {
    const L = buildMesh(species, { ...params, lod: 1 });
    lod = new THREE.SkinnedMesh(L.g, mesh.material);
    lod.castShadow = true; lod.receiveShadow = true;
    lod.bind(mesh.skeleton, mesh.bindMatrix);
    lod.userData.part = true;
    lod.boundingSphere = cullSphere(L.g);
    lod.raycast = animalRaycast;
    lod.visible = false;
  }
  const saddle = new THREE.Object3D();
  saddle.position.set(0, R.by + (S.hump ? 0.45 * k : 0.06) - J.root[1], (species === 'camel' ? -0.25 : 0.05) * k);
  root.add(saddle);
  const rig = { mesh, lod, root, pelvis, chest, neck1, neck2, head, legs: legB, tail: [tail1, tail2, tail3], trunk: [trunk1, trunk2, trunk3], ears: [earL, earR], R, S, k, phase: Math.random(), idle: 0, graze: 0, base: J.root[1], saddle };
  return rig;
}

/** Anima o esqueleto. st = { speed, steer, dt, t, air, ridden }. */
export function animateRig(rig, st) {
  const { S, k } = rig;
  if (st.float) return floatRig(rig, st);
  const sp = Math.abs(st.speed || 0);
  const [sw, st2, sg] = S.stride;
  const gait = sp < 0.15 ? 0 : sp < sw * 1.25 ? 1 : sp < sw * 3.2 ? 2 : 3; // 0 parado, 1 passo, 2 trote, 3 galope
  const stride = gait <= 1 ? sw : gait === 2 ? st2 : sg;
  rig.phase = (rig.phase + (gait ? sp / stride : 0) * st.dt * Math.sign(st.speed || 1)) % 1;
  rig.amp = (rig.amp || 0) + ((gait ? Math.min(1, 0.45 + sp / (sw * 2)) : 0) - (rig.amp || 0)) * Math.min(1, st.dt * 5);
  const A = rig.amp;
  const off = gait === 3 ? [0.55, 0.45, 0.1, 0] : gait === 2 ? (S.pace ? [0, 0.5, 0, 0.5] : [0, 0.5, 0.5, 0]) : (S.pace ? [0, 0.5, 0, 0.5] : [0.25, 0.75, 0, 0.5]);
  const swing = (gait === 3 ? 0.62 : gait === 2 ? 0.42 : 0.3) * (S.trunk ? 0.6 : 1);
  rig.legs.forEach((L, i) => {
    const front = i < 2;
    const th = (rig.phase + off[i]) * PI * 2;
    const s = Math.sin(th), c = Math.cos(th);
    const lift = Math.max(0, c);
    L[0].rotation.x = -s * swing * A + (st.air ? (front ? -0.7 : 0.6) : 0);
    if (front) { L[1].rotation.x = lift * 0.25 * A; L[2].rotation.x = lift * 1.1 * A * (S.trunk ? 0.4 : 1) + (st.air ? 1.3 : 0); L[3].rotation.x = -lift * 0.3 * A; }
    else { L[1].rotation.x = -lift * 0.35 * A; L[2].rotation.x = (S.digit ? -1 : 1) * lift * 0.55 * A + (st.air ? 0.9 : 0); L[3].rotation.x = -lift * 0.4 * A; }
  });
  const ph2 = rig.phase * PI * 2;
  const bob = gait === 3 ? Math.abs(Math.sin(ph2)) * 0.09 * k : gait === 2 ? Math.abs(Math.sin(ph2 * 2)) * 0.05 * k : gait === 1 ? Math.sin(ph2 * 2) * 0.015 * k : Math.sin(st.t * 1.6) * 0.006;
  rig.root.position.y = rig.base + bob * A - (st.air ? 0 : 0) + (gait === 0 ? 0 : -0.02 * k * A);
  rig.root.rotation.x = gait === 3 ? Math.sin(ph2) * 0.07 * A : 0;
  rig.chest.scale.setScalar(1 + Math.sin(st.t * (gait === 3 ? 6 : 1.4)) * (gait === 3 ? 0.012 : 0.008));
  // pescoço/cabeça: aceno no passo, estica no galope, pastar parado sem cavaleiro
  if (!gait && !st.ridden && !S.trunk) { rig.idle += st.dt; if (rig.idle > 9) { rig.graze = 1; if (rig.idle > 16) rig.idle = 0; } else rig.graze = rig.idle > 1 && rig.idle < 9 ? 0 : rig.graze; }
  else { rig.idle = 0; rig.graze = 0; }
  rig.g2 = (rig.g2 || 0) + ((rig.graze ? 1 : 0) - (rig.g2 || 0)) * Math.min(1, st.dt * 1.5);
  const nod = gait === 1 ? Math.sin(ph2 * 2) * 0.06 : gait === 2 ? Math.sin(ph2 * 2) * 0.04 : gait === 3 ? Math.sin(ph2) * 0.12 : Math.sin(st.t * 0.7) * 0.02;
  rig.neck1.rotation.x = nod + rig.g2 * 0.9 + (gait === 3 ? 0.25 : 0);
  rig.neck2.rotation.x = nod * 0.5 + rig.g2 * 0.5;
  rig.head.rotation.x = -nod * 0.5 + rig.g2 * 0.2 - (gait === 3 ? 0.15 : 0);
  rig.neck1.rotation.y = (st.steer || 0) * 0.3;
  rig.head.rotation.y = (st.steer || 0) * 0.2 + Math.sin(st.t * 0.31) * 0.08 * (gait ? 0 : 1);
  // orelhas e rabo
  rig.ears[0].rotation.z = Math.max(0, Math.sin(st.t * 0.9 + 1)) ** 8 * 0.4;
  rig.ears[1].rotation.z = -(Math.max(0, Math.sin(st.t * 0.77)) ** 8) * 0.4;
  if (S.trunk) { rig.ears[0].rotation.y = Math.sin(st.t * 1.2) * 0.25; rig.ears[1].rotation.y = -Math.sin(st.t * 1.2 + 0.4) * 0.25; rig.trunk.forEach((b, i) => { b.rotation.x = Math.sin(st.t * 0.8 + i * 0.7) * 0.15 + (gait ? Math.sin(ph2 * 2 + i) * 0.1 : 0); b.rotation.z = Math.sin(st.t * 0.5 + i) * 0.12; }); }
  const tailUp = gait === 3 ? 0.6 : gait === 2 ? 0.3 : 0;
  rig.tail.forEach((b, i) => { b.rotation.x = -tailUp * (i === 0 ? 1 : 0.3) + Math.sin(st.t * (gait ? 6 : 1.8) + i * 0.6) * 0.05 * (i + 1); b.rotation.z = Math.sin(st.t * (gait ? 3 : 1.3) + i * 0.8) * (gait ? 0.08 : 0.22) * (i + 1) * 0.6; });
  return gait;
}

/** V5 (35): montaria morta — tomba de lado (≈1 s) e fica deitada, pernas e pescoço moles. st.dead: true/false
 *  (volta a ficar de pé se o mestre reviver/reparar); st.snap: já começa deitada (cena carregada depois da morte). */
function deadRig(rig, st) {
  const { k, S } = rig;
  const want = st.dead ? 1 : 0;
  if (st.snap) rig.dk = want;
  rig.dk = rig.dk ?? 0;
  if (rig.dk === want && rig._dkDone === want) return;
  rig.dk = want ? Math.min(1, rig.dk + st.dt / 1.1) : Math.max(0, rig.dk - st.dt / 1.4);
  rig._dkDone = rig.dk === want ? want : null;
  const t = rig.dk, e = t * t * (3 - 2 * t);
  const fall = Math.min(1, t * 1.25), ef = fall * fall;            // a queda acelera (gravidade)
  rig.deadSide ??= Math.sin(rig.phase * 977) >= 0 ? 1 : -1;       // lado em que tomba (fixo por animal)
  const rx = 0.34 * k * S.girth * 0.96;                            // meia largura do tronco = altura deitado
  const drop = (st.hover || 0) + (rig.base - rx * 1.02);           // flutuante: desce também a levitação
  rig.root.position.y = rig.base - drop * ef;
  rig.root.rotation.set(0, 0, rig.deadSide * 1.42 * ef);
  rig.chest.scale.setScalar(1);
  rig.legs.forEach((L, i) => {
    const front = i < 2, up = (i % 2 === 0) === (rig.deadSide > 0); // pernas de cima caem um pouco por cima das de baixo
    L[0].rotation.set((front ? -0.22 : 0.3) * e, 0, (up ? -0.12 : 0.08) * rig.deadSide * e);
    L[1].rotation.x = (front ? 0.12 : -0.1) * e; L[2].rotation.x = (front ? 0.28 : 0.18) * e; L[3].rotation.x = -0.15 * e;
  });
  rig.neck1.rotation.set(0.25 * e, 0, rig.deadSide * 0.18 * e);
  rig.neck2.rotation.set(0.15 * e, 0, 0);
  rig.head.rotation.set(0.12 * e, 0, rig.deadSide * 0.25 * e);
  rig.ears.forEach(b => { b.rotation.y = 0; b.rotation.z = 0; });
  rig.trunk.forEach((b, i) => { b.rotation.set(0.12 * e * (i + 1), 0, rig.deadSide * 0.15 * e); });
  rig.tail.forEach((b, i) => { b.rotation.set(0.25 * e, 0, rig.deadSide * 0.1 * e * (i + 1)); });
}

/** Montaria flutuando (levitação psíquica): pernas penduradas "nadando" devagar, corpo balançando. */
function floatRig(rig, st) {
  const { k } = rig;
  const sp = Math.abs(st.speed || 0);
  rig.phase = (rig.phase + st.dt * (0.25 + sp * 0.08)) % 1;
  const ph = rig.phase * PI * 2;
  rig.legs.forEach((L, i) => {
    const front = i < 2;
    const sw = Math.sin(ph + i * 1.7) * (0.12 + Math.min(0.2, sp * 0.03));
    L[0].rotation.x = sw + (front ? -0.18 : 0.22) * Math.min(1, sp / 5);
    L[1].rotation.x = front ? 0.18 : -0.12;
    L[2].rotation.x = front ? 0.42 + Math.max(0, Math.sin(ph + i)) * 0.15 : 0.3;
    L[3].rotation.x = front ? -0.2 : -0.25;
  });
  rig.root.position.y = rig.base + Math.sin(st.t * 1.3) * 0.035 * k;
  rig.root.rotation.x = Math.sin(st.t * 0.9) * 0.025 - Math.min(0.08, sp * 0.008);
  rig.root.rotation.z = Math.sin(st.t * 0.7) * 0.02 - (st.steer || 0) * 0.06;
  rig.chest.scale.setScalar(1 + Math.sin(st.t * 1.2) * 0.008);
  rig.neck1.rotation.x = Math.sin(st.t * 0.6) * 0.04 + (st.aim || 0);
  rig.head.rotation.x = -Math.sin(st.t * 0.6) * 0.03;
  rig.neck1.rotation.y = (st.steer || 0) * 0.25 + (st.aimYaw || 0);
  rig.ears[0].rotation.y = Math.sin(st.t * 1.6) * 0.3; rig.ears[1].rotation.y = -Math.sin(st.t * 1.6 + 0.5) * 0.3;
  rig.trunk.forEach((b, i) => { b.rotation.x = (st.fire ? -0.55 : 0) + Math.sin(st.t * 0.9 + i * 0.8) * 0.18; b.rotation.z = Math.sin(st.t * 0.55 + i) * 0.14; });
  rig.tail.forEach((b, i) => { b.rotation.x = Math.sin(st.t * 1.4 + i) * 0.08; b.rotation.z = Math.sin(st.t * 1.1 + i * 0.8) * 0.18 * (i + 1) * 0.5; });
  return 0;
}

// ------------------------------------------------------------------ montaria como "veículo"
export function buildMount(species, params = {}) {
  const S = SPECIES[species] || SPECIES.horse;
  const root = new THREE.Group();
  const rig = buildAnimal(species, params);
  root.add(rig.mesh);
  if (rig.lod) root.add(rig.lod);
  const parts = { anchors: { saddle: rig.saddle }, rig };
  let stepPh = 0;
  const ast = { speed: 0, steer: 0, dt: 0, t: 0, air: false, ridden: false, float: false, fire: false, aim: 0, aimYaw: 0 };
  const dst = { dead: false, snap: false, dt: 0, hover: 0 };
  parts.animate = st => {
    // V5 (29): malha de longe (com folga para não ficar trocando na divisa)
    if (rig.lod) {
      const far = rig.far ? st.dist > 30 : st.dist > 34;
      if (far !== !!rig.far) { rig.far = far; rig.mesh.visible = !far; rig.lod.visible = far; }
    }
    // V5 (35): morta → tomba e fica deitada (longe demais: já aparece deitada)
    if (st.dead || rig.dk > 0) {
      dst.dead = !!st.dead; dst.snap = !!st.deadSnap || (!st.near && st.dist > 70); dst.dt = st.dt; dst.hover = parts.float ? (parts.hoverH || 0) : 0;
      deadRig(rig, dst);
      if (st.dead || rig.dk > 0) return;
    }
    if (!st.near && st.dist > 70) return;
    const prev = rig.phase;
    ast.speed = st.speed; ast.steer = st.steer; ast.dt = st.dt; ast.t = st.t; ast.air = st.extra?.air; ast.ridden = st.riders > 0;
    ast.float = !!parts.float; ast.fire = parts.firing; ast.aim = parts.aim || 0; ast.aimYaw = parts.aimYaw || 0;
    const gait = animateRig(rig, ast);
    // cascos: passos no chão (sons e rastros)
    if (gait && st.near && parts.onStep) {
      const n = gait === 3 ? 2 : 4;
      const a = Math.floor(prev * n), b = Math.floor(rig.phase * n);
      if (a !== b) parts.onStep(st.root);
    }
    stepPh = rig.phase;
  };
  const seats = [{ pos: [0, rig.saddle.position.y + rig.R.J.root[1] - 0.3, rig.saddle.position.z], anchor: 'saddle', dy: -0.3 * rig.k, pose: 'ride', scale: 0.88, label: 'Sela', exit: [rig.R.k * 0.9 + 0.4, 0, 0] }];
  if (species === 'elephant' || species === 'camel') seats.push({ pos: [0, rig.saddle.position.y + rig.R.J.root[1] - 0.3, rig.saddle.position.z - 0.5], pose: 'ride', scale: 0.88, label: 'Garupa', exit: [-1.4, 0, -0.4] });
  if (species === 'elephant') seats.push({ pos: [0.35, rig.R.by + 0.2, 0.3], pose: 'sit', scale: 0.8, label: 'Liteira (frente)', exit: [2, 0, 0.3] }, { pos: [-0.35, rig.R.by + 0.2, -0.3], pose: 'sit', scale: 0.8, label: 'Liteira (trás)', exit: [-2, 0, -0.3] });
  if (species === 'horse' && params.tack !== 'guerra') seats.push({ pos: [0, rig.saddle.position.y + rig.R.J.root[1] - 0.25, rig.saddle.position.z - 0.45 * rig.k], pose: 'ride', scale: 0.85, label: 'Garupa', exit: [-1.3, 0, -0.4] });
  const big = S.trunk;
  const w = 0.75 * rig.k * S.girth * (big ? 2 : 1), l = S.len + 0.9 * rig.k;
  const meta = {
    type: 'mount', seats, size: [w, S.h + 0.4, l],
    phys: { maxSpeed: S.max, accel: S.accel, brake: 8, turn: S.turn, jump: S.jump },
    cam: { dist: 4.5 + S.h * 1.6, height: S.h * 0.9, look: S.h * 0.9 },
    hp: S.hp, fuel: 0, sound: null, horn: null, species,
    key: false, lights: false, signals: false, noLid: true, trunkSlots: big ? 12 : 4, trunkLabel: 'alforje',
    // colisão: corpo (as pernas ficam embaixo dele)
    boxes: [[0, 0, w / 2 * 0.85, l / 2 * 0.8, big ? 0.3 : 0.5, S.h * 0.95]],
    boardTime: big ? 1.6 : 1.2, boardAnim: 'mount_up', exitAnim: 'dismount',
  };
  return { root, parts, meta };
}
