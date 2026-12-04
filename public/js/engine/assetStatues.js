// V7 (pacote W2c, item 24) — estátuas modeladas de verdade. Cada tipo é um corpo montado com
// sweep (seção elíptica que varia ao longo de um caminho: tronco, pescoço, membros, panejamento com dobras),
// lathe (cabeça, vasos, colunas), extrusão (asas) e primitivas simples (mãos, olhos, objetos).
// A malha inteira vira UMA geometria com cor por vértice (1 desenho) + 1 placa com nome (2 desenhos).
// Geometria e material ficam em cache por tipo+material (userData.shared). Sem shader novo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ctex } from '../build/kit3d.js';
import { WAR_KINDS, WAR_MATERIALS } from './assetStatuesWar.js'; // V8 P-WAR: estátuas das facções de guerra

const PI = Math.PI;
const Xa = new THREE.Vector3(1, 0, 0), Za = new THREE.Vector3(0, 0, 1);
const Ta = new THREE.Vector3(), Ua = new THREE.Vector3(), Wa = new THREE.Vector3();
const Q = new THREE.Quaternion(), EU = new THREE.Euler(), SC = new THREE.Vector3(), TR = new THREE.Vector3(), MX = new THREE.Matrix4();

/** Ruído determinístico barato por posição (variação de cor e manchas). */
function hash(x, y, z) {
  let h = Math.imul((x * 1000) | 0, 374761393) ^ Math.imul((y * 1000) | 0, 668265263) ^ Math.imul((z * 1000) | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Aplica p (posição), r (Euler XYZ) e s (escala) a uma geometria. */
function place(g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  Q.setFromEuler(EU.set(r[0], r[1], r[2]));
  MX.compose(TR.set(p[0], p[1], p[2]), Q, SC.set(s[0], s[1], s[2]));
  return g.applyMatrix4(MX);
}

/**
 * Sweep: seção elíptica (rx ao longo de U, rz ao longo de W) ao longo de um caminho de pontos.
 * Para caminhos verticais U = X e W = Z; para caminhos horizontais ao longo de Z, rx vira a altura.
 * opts: seg (lados), fold (amplitude das dobras de panejamento), n (nº de dobras), cap (fecha as pontas).
 */
function sweepGeo(path, rx, rz, o = {}) {
  const seg = o.seg ?? 10, n = path.length;
  const P = path.map(p => new THREE.Vector3(p[0], p[1], p[2]));
  const pos = [], idx = [];
  const fold = o.fold ?? 0, nf = o.n ?? 12;
  for (let i = 0; i < n; i++) {
    Ta.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
    Ua.crossVectors(Ta, Math.abs(Ta.z) < 0.9 ? Za : Xa).normalize();
    Wa.crossVectors(Ua, Ta).normalize();
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * PI * 2;
      const f = 1 + fold * Math.sin(th * nf + i * 0.5);
      const c = Math.cos(th) * rx[i] * f, s = Math.sin(th) * rz[i] * f;
      pos.push(P[i].x + Ua.x * c + Wa.x * s, P[i].y + Ua.y * c + Wa.y * s, P[i].z + Ua.z * c + Wa.z * s);
    }
  }
  const row = seg + 1;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * row + j, b = (i + 1) * row + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  if (o.cap) {
    const c0 = pos.length / 3; pos.push(P[0].x, P[0].y, P[0].z);
    for (let j = 0; j < seg; j++) idx.push(c0, j + 1, j);
    const last = (n - 1) * row, c1 = pos.length / 3; pos.push(P[n - 1].x, P[n - 1].y, P[n - 1].z);
    for (let j = 0; j < seg; j++) idx.push(c1, last + j, last + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Construtor de malha de uma estátua: cada parte vira geometria não indexada com cor por vértice. */
function builder(pal) {
  const L = [];
  let lift = 0, scl = 1; // scl: escala da figura (facções maiores que o humano comum)
  const colorOf = c => (typeof c === 'string' && c[0] === '#') ? c : (pal[c] || pal.stone);
  const add = (g, c) => {
    if (scl !== 1) g.scale(scl, scl, scl);
    if (lift) g.translate(0, lift, 0);
    const h = g.index ? g.toNonIndexed() : g;
    if (h !== g) g.dispose();
    const n = h.attributes.position.count;
    const col = new THREE.Color(colorOf(c)), arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    for (const k of Object.keys(h.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') h.deleteAttribute(k);
    if (!h.attributes.normal) h.computeVertexNormals();
    if (!h.attributes.uv) h.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    h.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    L.push(h);
  };
  const B = {
    setLift(y) { lift = y; },
    setScale(k) { scl = k; },
    sph(r, p, c, o = {}) { add(place(new THREE.SphereGeometry(r, o.w ?? 10, o.h ?? 8, 0, PI * 2, o.th?.[0] ?? 0, o.th?.[1] ?? PI), p, o.r, o.s), c); },
    box(w, h, d, p, c, o = {}) { add(place(new THREE.BoxGeometry(w, h, d), p, o.r, o.s), c); },
    cyl(rt, rb, h, p, c, o = {}) { add(place(new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 10, 1, !!o.open), p, o.r, o.s), c); },
    cone(r, h, p, c, o = {}) { add(place(new THREE.ConeGeometry(r, h, o.seg ?? 6), p, o.r, o.s), c); },
    tor(R, t, p, c, o = {}) { add(place(new THREE.TorusGeometry(R, t, 6, o.seg ?? 16, o.arc ?? PI * 2), p, o.r, o.s), c); },
    lathe(pts, p, c, o = {}) { add(place(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), o.seg ?? 12), p, o.r, o.s), c); },
    sweep(path, rx, rz, c, o = {}) { add(sweepGeo(path, rx, rz, o), c); },
    /** Osso reto entre dois pontos (cilindro com as pontas em a e b). */
    bone(a, b, r0, r1, c, seg = 6) { B.sweep([a, b], [r0, r1], [r0, r1], c, { seg }); },
    /** Extrusão de um perfil 2D (x, y) no plano XY, centrado em Z. */
    ext(pts, depth, p, c, o = {}) {
      const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
      const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 3 });
      g.translate(0, 0, -depth / 2);
      add(place(g, p, o.r, o.s), c);
    },
    merge() { const m = mergeGeometries(L, false); L.forEach(g => g.dispose()); return m; },
  };
  return B;
}

// ------------------------------------------------------------------ paletas (papel → cor) por material
const PAL_STONE = { skin: '#9e9b93', cloth: '#8d8982', cloth2: '#6f6c66', accent: '#6f7f8c', accent2: '#8c6f66', trim: '#b29a62', metal: '#7d7f84', hair: '#5e5b55', dark: '#4a4843', stone: '#9a968d', base: '#8e8a82', base2: '#7d7971', base3: '#a09c93', gold: '#b8a06a', wood: '#6e5a46', wing: '#8a8780', water: '#5f8796', mouth: '#4b3b35', white: '#b9b6ae', eye: '#222222', gem: '#5f9fb0' };
const PAL_MARBLE = { skin: '#eee4d6', cloth: '#f1eee7', cloth2: '#d4cfc4', accent: '#8ea7b8', accent2: '#a9575f', trim: '#c8a04a', metal: '#bdb6a8', hair: '#cfc4ae', dark: '#6e6a62', stone: '#e4dfd3', base: '#d9d3c6', base2: '#cfc8b8', base3: '#e6e1d6', gold: '#d8b25a', wood: '#8e6b4b', wing: '#f0ede6', water: '#7fb8d0', mouth: '#a06a60', white: '#faf8f3', eye: '#2e2a26', gem: '#6fc3d6' };
const PAL_BRONZE = { skin: '#8a6236', cloth: '#7a5630', cloth2: '#56694f', accent: '#4d7568', accent2: '#8d5b2c', trim: '#c09a52', metal: '#93703c', hair: '#5a3d20', dark: '#3c2a18', stone: '#8a6236', base: '#6f5a40', base2: '#5f4d37', base3: '#7d6747', gold: '#c09a52', wood: '#5d4329', wing: '#8a6236', water: '#4d7568', mouth: '#3a1f14', white: '#a9895a', eye: '#1d140a', gem: '#4d9a8a' };
const PAL_GOLD = { ...PAL_BRONZE, skin: '#d9b260', cloth: '#c9a050', cloth2: '#9a7d3a', accent: '#b98e3a', accent2: '#c98f3c', metal: '#d8b25a', hair: '#8a6a2c', dark: '#6b5024', stone: '#d9b260', base: '#c4a058', base2: '#b08f4c', base3: '#d4b26a', white: '#e8d3a0', wing: '#d9b260' };
const PAL_ICE = { skin: '#dff1fb', cloth: '#c9e7f6', cloth2: '#a9d6ee', accent: '#7fc4e8', accent2: '#a4dcf4', trim: '#eef9ff', metal: '#bfe3f5', hair: '#e5f5ff', dark: '#5f8ca8', stone: '#cbe9f7', base: '#bde0f0', base2: '#a9d3e8', base3: '#d8f0fb', gold: '#e8fbff', wood: '#86adc2', wing: '#e3f5ff', water: '#6fb5e0', mouth: '#4d7f9a', white: '#f2fbff', eye: '#1b3346', gem: '#9be6ff' };

/** Material: paleta, rugosidade/metal do material do Three e intensidade do desgaste (weather). */
const MATERIALS = {
  marble: { pal: PAL_MARBLE, rough: 0.42, metal: 0, weather: { dirt: 0.25, crack: 0.25, moss: 0 } },
  stone: { pal: PAL_STONE, rough: 0.92, metal: 0, weather: { dirt: 0.5, crack: 0.5, moss: 0.6 } },
  bronze: { pal: PAL_BRONZE, rough: 0.45, metal: 0.55, weather: { dirt: 0.2, crack: 0, moss: 0.2 } },
  gold: { pal: PAL_GOLD, rough: 0.3, metal: 0.9, weather: { dirt: 0.05, crack: 0, moss: 0 } },
  ice: { pal: PAL_ICE, rough: 0.12, metal: 0.05, weather: { dirt: 0.05, crack: 0, moss: 0 } },
};
const MATERIAL_ORDER = ['marble', 'stone', 'bronze', 'gold', 'ice'];

/** Desgaste por vértice: variação de tom, sujeira nos pés, manchas escuras, musgo nas partes baixas. */
function weather(geo, w) {
  const pos = geo.attributes.position, col = geo.attributes.color, nrm = geo.attributes.normal;
  const moss = new THREE.Color('#5f7a34');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let f = 0.9 + 0.2 * hash(x * 9.1, y * 9.1, z * 9.1);
    if (w.dirt && y < 0.3) f *= 1 - w.dirt * (0.3 - y) / 0.3;
    if (w.crack && hash(x * 23, y * 23 + 1, z * 23) > 0.99) f *= 0.55;
    let r = col.getX(i) * f, g = col.getY(i) * f, b = col.getZ(i) * f;
    if (w.moss && y < 0.45 && nrm.getY(i) > 0.4 && hash(x * 5 + 3, y * 5, z * 5) > 0.7) {
      r += (moss.r - r) * 0.7 * w.moss; g += (moss.g - g) * 0.7 * w.moss; b += (moss.b - b) * 0.7 * w.moss;
    }
    col.setXYZ(i, r, g, b);
  }
  col.needsUpdate = true;
}

// ------------------------------------------------------------------ corpo humano (estilizado)
const DEFAULT_ARMS = { L: { e: [-0.26, 1.12, 0.02], h: [-0.27, 0.92, 0.05] }, R: { e: [0.26, 1.12, 0.02], h: [0.27, 0.92, 0.05] } };

/** Rosto, cabeça e cabelo/capacete/coroa. c = centro da cabeça. */
function head(B, c, o) {
  const [x, y, z] = c, R = 0.135;
  B.sph(R, c, 'skin', { w: 12, h: 9, s: [0.92, 1.08, 1] });
  B.sph(0.085, [x, y - 0.085, z + 0.02], 'skin', { w: 8, h: 6, s: [1, 0.75, 0.95] }); // queixo
  for (const s of [-1, 1]) {
    B.sph(0.03, [x + s * 0.13, y, z], 'skin', { w: 5, h: 4, s: [0.6, 1, 0.8] });           // orelha
    B.sph(0.017, [x + s * 0.05, y + 0.015, z + 0.118], 'eye', { w: 5, h: 4, s: [1, 1, 0.45] }); // olho
    B.box(0.055, 0.011, 0.018, [x + s * 0.05, y + 0.045, z + 0.122], 'hair', { r: [0, 0, s * -0.12] }); // sobrancelha
  }
  B.cone(0.022, 0.06, [x, y - 0.02, z + 0.135], 'skin', { seg: 5, r: [PI / 2, 0, 0] });  // nariz
  B.box(0.045, 0.007, 0.01, [x, y - 0.05, z + 0.13], 'mouth');                           // boca
  const tops = Array.isArray(o.top) ? o.top : [o.top ?? 'hair'];
  for (const t of tops) {
    if (t === 'hair') {
      B.sph(R * 1.04, [x, y + 0.012, z - 0.008], 'hair', { w: 12, h: 8, th: [0, 1.2] });
      B.sph(R * 0.98, [x, y - 0.05, z - 0.07], 'hair', { w: 10, h: 8, s: [1, 1.2, 0.6] });
    } else if (t === 'long') {
      B.sph(R * 1.04, [x, y + 0.012, z - 0.008], 'hair', { w: 12, h: 8, th: [0, 1.2] });
      B.sweep([[x, y, z - 0.1], [x, y - 0.25, z - 0.13], [x, y - 0.5, z - 0.12]], [0.11, 0.12, 0.1], [0.06, 0.07, 0.06], 'hair', { seg: 8, cap: true });
    } else if (t === 'helm') {
      B.sph(R * 1.2, [x, y + 0.01, z], 'metal', { w: 14, h: 10, th: [0, 1.35], s: [1, 1.05, 1.05] });
      B.box(0.025, 0.07, 0.2, [x, y + 0.19, z - 0.02], 'accent');                          // cristas
      for (const s of [-1, 1]) B.box(0.04, 0.12, 0.09, [x + s * 0.12, y - 0.04, z + 0.05], 'metal'); // faces
    } else if (t === 'crown') {
      B.cyl(0.14, 0.14, 0.07, [x, y + 0.135, z], 'trim', { open: true, seg: 12 });
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * PI * 2;
        B.cone(0.024, 0.075, [x + Math.cos(a) * 0.14, y + 0.21, z + Math.sin(a) * 0.14], 'trim', { seg: 5 });
      }
      B.sph(0.016, [x, y + 0.13, z + 0.145], 'accent', { w: 6, h: 5 });
    } else if (t === 'hood') {
      B.sph(R * 1.2, [x, y + 0.01, z - 0.02], 'cloth', { w: 14, h: 10, th: [0, 1.15], s: [1, 1.1, 1.1] });
    } else if (t === 'veil') {
      B.sph(R * 1.25, [x, y - 0.01, z - 0.04], 'cloth2', { w: 14, h: 10, th: [0, 1.6], s: [1.05, 1.25, 1] });
    } else if (t === 'kabuto') {
      B.sph(R * 1.22, [x, y + 0.02, z], 'metal', { w: 14, h: 10, th: [0, 1.3], s: [1, 0.9, 1.05] });
      for (const s of [-1, 1]) B.box(0.02, 0.16, 0.09, [x + s * 0.04, y + 0.2, z - 0.09], 'accent', { r: [-0.4, 0, 0] });
      B.box(0.1, 0.1, 0.05, [x, y - 0.02, z + 0.12], 'metal');                              // menpo (máscara)
    } else if (t === 'nemes') {
      B.sph(R * 1.12, [x, y + 0.01, z], 'accent2', { w: 14, h: 10, th: [0, 1.5] });
      for (const s of [-1, 1]) B.box(0.05, 0.2, 0.07, [x + s * 0.13, y - 0.1, z - 0.01], 'accent2');
    }
  }
  if (o.beard) B.sph(R * 0.95, [x, y - 0.055, z + 0.035], 'hair', { w: 12, h: 8, th: [1.9, 1.2], s: [0.95, 1, 0.9] });
}

/**
 * Figura humana: tronco (ou saia de panejamento), pescoço, braços (ombro-cotovelo-mão), pernas (quadril-joelho-pé),
 * cabeça. Coordenadas locais: pés em y = 0 (ou quadril em o.hipY, para figuras sentadas).
 * o: { hipY, robe:{path,rx,rz,c,fold}, arms:{L:{e,h},R:{e,h}}, legs:{L:[k,a],R:[k,a]}, legC, feet, cloth, sleeve,
 *      top, beard, bow, brow }.
 */
function human(B, o) {
  const hy = o.hipY ?? 0.95, cloth = o.cloth ?? 'cloth';
  const bow = o.bow ?? 0;
  if (o.robe) {
    const rc = o.robe.c ?? cloth;
    B.sweep(o.robe.path, o.robe.rx, o.robe.rz, rc, { seg: 10, fold: o.robe.fold ?? 0.09, n: 10, cap: true });
    B.sweep([[0, hy - 0.1, 0], [0, hy + 0.2, 0], [0, hy + 0.42, 0], [0, hy + 0.5, 0]], [0.14, 0.12, 0.19, 0.21], [0.1, 0.08, 0.11, 0.11], rc, { seg: 8, cap: true });
  } else {
    B.sweep([[0, hy - 0.05, 0], [0, hy + 0.2, 0], [0, hy + 0.42, 0], [0, hy + 0.5, 0]], [0.14, 0.12, 0.19, 0.21], [0.09, 0.08, 0.11, 0.11], cloth, { seg: 8, cap: true });
    const legs = o.legs ?? { L: [[-0.11, hy - 0.45, 0.03], [-0.11, 0.08, 0]], R: [[0.11, hy - 0.45, 0.03], [0.11, 0.08, 0]] };
    for (const s of ['L', 'R']) {
      const x = s === 'L' ? -0.11 : 0.11, [k, a] = legs[s];
      B.sweep([[x, hy, 0], k, a], [0.095, 0.07, 0.055], [0.095, 0.07, 0.055], o.legC ?? 'dark', { seg: 6 });
      if (o.feet !== false) {
        B.box(0.13, 0.1, 0.26, [a[0], 0.05, a[2] + 0.06], o.shoe ?? 'dark');
      }
    }
  }
  const arms = o.arms ?? { L: { e: [-0.26, hy + 0.17, 0.02], h: [-0.27, hy - 0.03, 0.05] }, R: { e: [0.26, hy + 0.17, 0.02], h: [0.27, hy - 0.03, 0.05] } };
  for (const s of ['L', 'R']) {
    const sh = [s === 'L' ? -0.22 : 0.22, hy + 0.47, 0];
    const { e, h } = arms[s];
    B.sweep([sh, e, h], [0.058, 0.05, 0.042], [0.058, 0.05, 0.042], o.sleeve ?? cloth, { seg: 6 });
    B.sph(0.07, sh, o.sleeve ?? cloth, { w: 6, h: 5 });
    B.sph(0.048, h, 'skin', { w: 6, h: 5, s: [0.9, 1, 0.6] });
  }
  B.sweep([[0, hy + 0.45, 0], [0, hy + 0.62, 0]], [0.055, 0.05], [0.05, 0.045], 'skin', { seg: 6 });
  head(B, [0, hy + 0.71 - 0.05 * bow, 0.05 * bow], o);
}

/** Asa de penas (extrusão): s = +1 direita, -1 esquerda. */
function wing(B, s, p, o = {}) {
  const pts = [[0, 0], [0.12, 0.45], [0.38, 0.95], [0.66, 1.25], [0.8, 1.18], [0.74, 0.92], [0.58, 0.5], [0.34, 0.12]];
  const k = o.k ?? 1;
  B.ext(pts.map(([x, y]) => [s * x * k, y * k]), 0.035, p, 'wing', { r: [o.rx ?? 0, s * (o.ry ?? 0.25), o.rz ?? 0] });
}

/** Pedestal (base) e altura. Retorna a altura; o resto da figura fica acima dela. */
function pedestal(B, base, o) {
  const w = o.w ?? 0.98, d = o.d ?? w, h = o.h ?? 0.88;
  switch (base) {
    case 'none': return 0;
    case 'square':
      B.box(w, 0.16, d, [0, 0.08, 0], 'base');
      B.box(w * 0.84, h - 0.32, d * 0.84, [0, 0.16 + (h - 0.32) / 2, 0], 'base2');
      B.box(w * 0.96, 0.08, d * 0.96, [0, h - 0.04, 0], 'base3');
      return h;
    case 'block':
      B.box(w, h, d, [0, h / 2, 0], 'base2');
      B.box(w * 1.06, 0.06, d * 1.06, [0, h - 0.03, 0], 'base3');
      return h;
    case 'column':
      B.lathe([[0, 0], [w * 0.42, 0], [w * 0.42, 0.08], [w * 0.3, 0.14], [w * 0.26, 0.2], [w * 0.26, h - 0.22], [w * 0.32, h - 0.14], [w * 0.36, h - 0.1], [w * 0.36, h], [0, h]], [0, 0, 0], 'base', { seg: 12 });
      return h;
    case 'lotus':
      B.lathe([[0, 0], [0.55, 0], [0.6, 0.1], [0.5, 0.18], [0.3, 0.23], [0, 0.25]], [0, 0, 0], 'gold', { seg: 14 });
      return 0.25;
    default: return 0;
  }
}

// ------------------------------------------------------------------ tipos de estátua
const KINDS = {
  warrior: {
    label: 'Guerreiro', base: 'square', w: 0.98, h: 0.88, fig(B) {
      human(B, {
        top: 'helm', cloth: 'cloth2', legC: 'dark', beard: false,
        arms: { L: { e: [-0.36, 1.22, 0.1], h: [-0.24, 1.12, 0.26] }, R: { e: [0.3, 1.2, 0.06], h: [0.3, 1.0, 0.12] } },
      });
      B.box(0.3, 0.26, 0.19, [0, 1.25, 0.07], 'metal');                 // peitoral
      B.box(0.34, 0.14, 0.2, [0, 0.98, 0.02], 'metal');                 // saiote
      B.box(0.36, 0.05, 0.24, [0, 1.1, 0.02], 'dark');                  // cinto
      B.cyl(0.2, 0.2, 0.04, [-0.25, 1.14, 0.3], 'metal', { r: [PI / 2, 0, 0], seg: 14 }); // escudo
      B.sph(0.05, [-0.25, 1.14, 0.335], 'trim', { w: 6, h: 5 });
      B.box(0.13, 0.025, 0.035, [0.3, 0.99, 0.14], 'trim');             // guarda da espada
      B.box(0.03, 0.52, 0.012, [0.3, 0.72, 0.14], 'metal');             // lâmina (apontada para baixo)
    },
  },
  king: {
    label: 'Rei', base: 'square', w: 0.98, h: 0.88, fig(B) {
      human(B, {
        top: ['hair', 'crown'], beard: true, cloth: 'accent',
        robe: { path: [[0, 0.02, 0], [0, 0.4, 0], [0, 0.85, 0], [0, 1.12, 0], [0, 1.3, 0]], rx: [0.36, 0.31, 0.22, 0.17, 0.15], rz: [0.26, 0.22, 0.17, 0.13, 0.12], c: 'accent', fold: 0.1 },
        arms: { L: { e: [-0.3, 1.2, 0.12], h: [-0.12, 1.3, 0.2] }, R: { e: [0.32, 1.2, 0.12], h: [0.3, 1.08, 0.22] } },
      });
      B.tor(0.345, 0.018, [0, 0.03, 0], 'trim', { r: [PI / 2, 0, 0] });   // barra dourada da barra do manto
      B.tor(0.13, 0.022, [0, 1.42, 0.02], 'trim', { r: [PI / 2, 0, 0] }); // colar
      B.sweep([[0.3, 1.0, 0.22], [0.3, 1.95, 0.22]], [0.018, 0.018], [0.018, 0.018], 'trim', { seg: 6 }); // cetro
      B.sph(0.06, [0.3, 2.0, 0.22], 'trim', { w: 10, h: 8 });
      B.box(0.02, 0.1, 0.02, [0.3, 2.12, 0.22], 'trim');
    },
  },
  queen: {
    label: 'Rainha', base: 'square', w: 0.98, h: 0.88, fig(B) {
      human(B, {
        top: ['veil', 'crown'], cloth: 'accent2', legC: 'dark',
        robe: { path: [[0, 0.02, 0], [0, 0.45, 0], [0, 0.9, 0], [0, 1.15, 0], [0, 1.3, 0]], rx: [0.42, 0.36, 0.25, 0.18, 0.15], rz: [0.32, 0.27, 0.18, 0.14, 0.12], c: 'accent2', fold: 0.07 },
        arms: { L: { e: [-0.3, 1.1, 0.03], h: [-0.32, 0.93, 0.05] }, R: { e: [0.3, 1.2, 0.1], h: [0.28, 1.38, 0.18] } },
      });
      B.cyl(0.07, 0.05, 0.08, [0.28, 1.46, 0.18], 'trim', { open: true, seg: 12 }); // cálice
      B.cyl(0.012, 0.012, 0.08, [0.28, 1.38, 0.18], 'trim', { seg: 6 });
      B.sph(0.03, [-0.08, 0.25, 0.42], 'gem', { w: 6, h: 5 });
    },
  },
  angel: {
    label: 'Anjo', base: 'square', w: 0.98, h: 0.88, fig(B) {
      human(B, {
        top: 'hair', cloth: 'white', beard: false,
        robe: { path: [[0, 0.02, 0], [0, 0.5, 0], [0, 0.95, 0], [0, 1.3, 0]], rx: [0.3, 0.26, 0.2, 0.16], rz: [0.2, 0.18, 0.14, 0.11], c: 'white', fold: 0.05 },
        arms: { L: { e: [-0.16, 1.2, 0.16], h: [-0.04, 1.22, 0.22] }, R: { e: [0.16, 1.2, 0.16], h: [0.04, 1.22, 0.22] } },
      });
      wing(B, 1, [0.1, 1.15, -0.1], { k: 1.0, ry: -0.25 });
      wing(B, -1, [-0.1, 1.15, -0.1], { k: 1.0, ry: 0.25 });
      B.tor(0.15, 0.013, [0, 1.98, 0], 'trim', { r: [PI / 2, 0, 0], seg: 16 });     // auréola
    },
  },
  mage: {
    label: 'Mago', base: 'square', w: 0.98, h: 0.88, fig(B) {
      human(B, {
        top: 'hood', cloth: 'accent', beard: true, legC: 'accent',
        robe: { path: [[0, 0.02, 0], [0, 0.5, 0], [0, 0.95, 0], [0, 1.3, 0]], rx: [0.33, 0.28, 0.2, 0.16], rz: [0.24, 0.2, 0.15, 0.12], c: 'accent', fold: 0.1 },
        arms: { L: { e: [-0.3, 1.2, 0.1], h: [-0.2, 1.46, 0.16] }, R: { e: [0.32, 1.1, 0.1], h: [0.34, 1.12, 0.2] } },
      });
      B.sweep([[0.36, 0.02, 0.24], [0.36, 2.05, 0.24]], [0.022, 0.022], [0.022, 0.022], 'wood', { seg: 6 }); // cajado
      B.sph(0.075, [0.36, 2.2, 0.24], 'gem', { w: 10, h: 8 });
      B.tor(0.07, 0.012, [0.36, 2.2, 0.24], 'gold', { r: [PI / 2, 0, 0], seg: 12 });
    },
  },
  monk: {
    label: 'Buda', base: 'lotus', w: 0.9, h: 0.25, fig(B) {
      human(B, {
        hipY: 0.36, top: 'bald', cloth: 'accent', beard: false, feet: false,
        robe: { path: [[0, 0.12, 0], [0, 0.36, 0], [0, 0.7, 0]], rx: [0.28, 0.26, 0.2], rz: [0.22, 0.2, 0.16], c: 'accent', fold: 0.04 },
        arms: { L: { e: [-0.2, 0.44, 0.12], h: [-0.05, 0.38, 0.24] }, R: { e: [0.2, 0.44, 0.12], h: [0.05, 0.38, 0.24] } },
        legs: { L: [[-0.2, 0.14, 0.14], [-0.05, 0.1, 0.25]], R: [[0.2, 0.14, 0.14], [0.05, 0.1, 0.25]] },
      });
      B.sph(0.05, [0, 1.2, -0.01], 'skin', { w: 6, h: 5 }); // ushnisha
      B.sph(0.09, [-0.1, 0.14, 0.2], 'skin', { w: 8, h: 6, s: [1.2, 0.7, 0.8] }); // pés na coxa
      B.sph(0.09, [0.1, 0.14, 0.2], 'skin', { w: 8, h: 6, s: [1.2, 0.7, 0.8] });
    },
  },
  samurai: {
    label: 'Samurai', base: 'square', w: 0.98, h: 0.88, fig(B) {
      human(B, {
        top: 'kabuto', cloth: 'dark', beard: false,
        robe: { path: [[0, 0.02, 0], [0, 0.5, 0], [0, 0.92, 0]], rx: [0.3, 0.25, 0.2], rz: [0.2, 0.18, 0.16], c: 'dark', fold: 0.04 },
        arms: { L: { e: [-0.36, 1.1, 0.1], h: [-0.3, 1.18, -0.02] }, R: { e: [0.32, 1.1, 0.12], h: [0.2, 0.96, 0.22] } },
      });
      B.box(0.31, 0.27, 0.2, [0, 1.25, 0.05], 'metal');                  // peitoral laqueado
      for (const y of [1.14, 1.33]) B.box(0.32, 0.03, 0.21, [0, y, 0.05], 'accent');   // cordões vermelhos
      for (const s of [-1, 1]) B.box(0.16, 0.09, 0.2, [s * 0.26, 1.4, 0], 'accent');  // ombreiras (sode)
      for (let i = 0; i < 3; i++) B.box(0.36, 0.1, 0.05, [0, 0.98 - i * 0.1, 0.16], 'metal'); // kusazuri
      B.sweep([[-0.28, 1.1, -0.02], [-0.2, 0.9, 0.14], [-0.06, 0.5, 0.26]], [0.022, 0.02, 0.018], [0.022, 0.02, 0.018], 'dark', { seg: 6 }); // bainha
      B.box(0.03, 0.16, 0.035, [-0.3, 1.17, -0.05], 'dark');              // cabo da katana
    },
  },
  foo: {
    label: 'Guardião', base: 'block', w: 0.9, h: 0.45, fig(B) {
      B.sph(0.3, [0, 0.42, -0.05], 'stone', { w: 12, h: 10, s: [0.85, 1, 0.95] });   // quadril
      B.sph(0.25, [0, 0.58, 0.2], 'stone', { w: 12, h: 10, s: [0.9, 1.1, 0.9] });    // peito
      for (const s of [-1, 1]) {
        B.sweep([[s * 0.15, 0.6, 0.28], [s * 0.17, 0.25, 0.36], [s * 0.16, 0.02, 0.44]], [0.07, 0.06, 0.06], [0.07, 0.06, 0.06], 'stone', { seg: 6 });
        B.box(0.12, 0.05, 0.14, [s * 0.16, 0.025, 0.5], 'stone');
        B.cone(0.05, 0.12, [s * 0.12, 1.22, 0.26], 'stone', { seg: 4 });               // orelhas
      }
      B.sph(0.2, [0, 0.98, 0.3], 'stone', { w: 12, h: 10 });                          // cabeça
      B.sph(0.1, [0, 0.92, 0.5], 'stone', { w: 8, h: 6, s: [1, 0.8, 1.2] });          // focinho
      for (const s of [-1, 1]) B.sph(0.024, [s * 0.07, 1.02, 0.46], 'trim', { w: 6, h: 5 }); // olhos
      for (let k = 0; k < 12; k++) {                                                   // juba
        const a = (k / 12) * PI * 2;
        B.cone(0.035, 0.1, [Math.cos(a) * 0.24, 0.98 + Math.sin(a) * 0.24, 0.3], 'stone', { seg: 4, r: [0, 0, a - PI / 2] });
      }
      B.sweep([[0.26, 0.1, -0.15], [0.38, 0.06, -0.05], [0.3, 0.25, 0.02]], [0.05, 0.05, 0.05], [0.05, 0.05, 0.05], 'stone', { seg: 6 }); // cauda
      B.sph(0.07, [0, 0.82, 0.3], 'trim', { w: 6, h: 5 });                            // bola sob a pata
    },
  },
  gargoyle: {
    label: 'Gárgula', base: 'block', w: 0.8, h: 0.9, fig(B) {
      B.sweep([[0, 0.95, -0.05], [0, 1.08, 0.05], [0, 1.2, 0.15]], [0.2, 0.22, 0.18], [0.16, 0.18, 0.16], 'stone', { seg: 6 });
      B.sph(0.14, [0, 1.32, 0.3], 'stone', { w: 12, h: 10 });
      B.box(0.14, 0.1, 0.16, [0, 1.27, 0.44], 'stone');                                // focinho
      for (const s of [-1, 1]) {
        B.cone(0.03, 0.12, [s * 0.08, 1.45, 0.22], 'trim', { seg: 4, r: [-0.6, 0, 0] }); // chifres
        B.sph(0.03, [s * 0.07, 1.33, 0.4], 'trim', { w: 6, h: 5 });                     // olhos
        B.sweep([[s * 0.18, 1.1, 0.12], [s * 0.3, 0.6, 0.25], [s * 0.22, 0.15, 0.35]], [0.06, 0.05, 0.04], [0.06, 0.05, 0.04], 'stone', { seg: 6 }); // braços
        B.cone(0.02, 0.06, [s * 0.22, 0.06, 0.4], 'trim', { seg: 4, r: [PI, 0, 0] });   // garras
        B.cone(0.02, 0.06, [s * 0.2, 0.06, 0.36], 'trim', { seg: 4, r: [PI, 0, 0] });
      }
      wing(B, 1, [0.12, 1.1, -0.06], { k: 0.9, ry: 0.5, rz: -0.2 });
      wing(B, -1, [-0.12, 1.1, -0.06], { k: 0.9, ry: -0.5, rz: -0.2 });
    },
  },
  goddess: {
    label: 'Deusa', base: 'square', w: 0.98, h: 0.88, fig(B) {
      human(B, {
        top: 'long', cloth: 'cloth', beard: false,
        robe: { path: [[0, 0.02, 0], [0, 0.5, 0], [0, 0.95, 0], [0, 1.3, 0]], rx: [0.34, 0.3, 0.22, 0.16], rz: [0.24, 0.2, 0.16, 0.12], c: 'cloth', fold: 0.08 },
        arms: { L: { e: [-0.34, 1.3, 0.02], h: [-0.3, 1.5, 0.06] }, R: { e: [0.32, 1.12, 0.06], h: [0.3, 0.92, 0.14] } },
      });
      B.lathe([[0, 0], [0.1, 0.02], [0.15, 0.2], [0.19, 0.38], [0.12, 0.56], [0.07, 0.64], [0.1, 0.68], [0, 0.7]], [-0.36, 1.56, 0.05], 'accent2', { r: [0, 0, 0.5], seg: 12 }); // jarra no ombro
    },
  },
  bust: {
    label: 'Busto', base: 'column', w: 0.7, h: 1.0, fig(B) {
      B.sweep([[0, 0.02, 0], [0, 0.14, 0], [0, 0.28, 0]], [0.2, 0.25, 0.2], [0.12, 0.14, 0.11], 'base', { seg: 12, cap: true });
      B.sweep([[0, 0.25, 0], [0, 0.36, 0]], [0.06, 0.055], [0.05, 0.05], 'base', { seg: 6 });
      head(B, [0, 0.5, 0], { top: ['hair'], beard: false });
    },
  },
  hero: {
    label: 'Herói', base: 'square', w: 0.98, h: 0.88, fig(B) {
      human(B, {
        top: 'hair', cloth: 'dark', sleeve: 'dark', legC: 'accent2', shoe: 'white', beard: false,
        arms: { L: { e: [-0.3, 1.1, 0.06], h: [-0.22, 1.0, 0.14] }, R: { e: [0.3, 1.3, 0.06], h: [0.32, 1.58, 0.34] } },
      });
      B.box(0.04, 0.2, 0.02, [0, 1.3, 0.12], 'accent');                  // gravata
      B.box(0.12, 0.05, 0.08, [0, 1.09, 0.0], 'gold');                    // fivela
    },
  },
  fountain: {
    label: 'Chafariz', base: 'none', w: 1.0, h: 0.3, fig(B) {
      B.lathe([[0, 0], [0.95, 0], [1.0, 0.12], [1.0, 0.22], [0.92, 0.24], [0.9, 0.3], [0, 0.3]], [0, 0, 0], 'base', { seg: 20 });
      B.cyl(0.85, 0.85, 0.01, [0, 0.3, 0], 'water', { seg: 20 });
      B.lathe([[0, 0.3], [0.14, 0.3], [0.12, 0.45], [0.2, 0.58], [0.1, 0.66], [0, 0.7]], [0, 0, 0], 'base2', { seg: 12 });
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * PI * 2 + 0.4, x = Math.cos(a) * 0.45, z = Math.sin(a) * 0.45;
        B.sweep([[x, 0.3, z], [x, 0.5, z], [x, 0.62, z]], [0.07, 0.06, 0.05], [0.07, 0.06, 0.05], 'stone', { seg: 6 });
        B.sph(0.055, [x, 0.7, z], 'stone', { w: 6, h: 5 });
      }
      B.sph(0.07, [0, 0.74, 0], 'stone', { w: 6, h: 5 });
    },
  },
  sphinx: {
    label: 'Esfinge', base: 'block', w: 1.5, d: 1.9, h: 0.2, fig(B) {
      B.sweep([[0, 0.3, -0.45], [0, 0.36, 0], [0, 0.36, 0.42]], [0.25, 0.28, 0.25], [0.4, 0.42, 0.3], 'stone', { seg: 12, cap: true });
      B.sweep([[0, 0.5, 0.3], [0, 0.78, 0.3]], [0.18, 0.15], [0.16, 0.14], 'stone', { seg: 10 });
      head(B, [0, 0.86, 0.32], { top: 'nemes', beard: false });
      for (const s of [-1, 1]) B.box(0.16, 0.12, 0.36, [s * 0.13, 0.06, 0.6], 'stone'); // patas
      B.sweep([[0.2, 0.25, -0.5], [0.34, 0.14, -0.6], [0.3, 0.05, -0.75]], [0.05, 0.05, 0.05], [0.05, 0.05, 0.05], 'stone', { seg: 6 });
    },
  },
  saint: {
    label: 'Santo', base: 'square', w: 0.98, h: 0.88, fig(B) {
      human(B, {
        top: 'hood', cloth: 'cloth', beard: false, bow: 1,
        robe: { path: [[0, 0.02, 0], [0, 0.5, 0], [0, 0.95, 0], [0, 1.3, 0]], rx: [0.32, 0.28, 0.2, 0.16], rz: [0.22, 0.2, 0.15, 0.12], c: 'cloth', fold: 0.04 },
        arms: { L: { e: [-0.14, 1.18, 0.16], h: [-0.02, 1.26, 0.24] }, R: { e: [0.14, 1.18, 0.16], h: [0.02, 1.26, 0.24] } },
      });
    },
  },
  equestrian: {
    label: 'Cavaleiro', base: 'square', w: 1.1, d: 1.5, h: 0.9, fig(B) {
      // cavalo (rx = altura, rz = largura, pois o caminho segue Z)
      B.sweep([[0, 0.5, -0.45], [0, 0.5, 0], [0, 0.52, 0.4]], [0.22, 0.27, 0.25], [0.18, 0.2, 0.2], 'metal', { seg: 8, cap: true });
      B.sweep([[0, 0.5, 0.35], [0, 0.82, 0.5], [0, 0.95, 0.6]], [0.14, 0.12, 0.1], [0.11, 0.1, 0.09], 'metal', { seg: 6 });
      B.sph(0.13, [0, 0.98, 0.72], 'metal', { w: 10, h: 8, s: [0.75, 0.95, 1.7] });
      for (const s of [-1, 1]) B.cone(0.035, 0.07, [s * 0.05, 1.12, 0.66], 'metal', { seg: 4 });
      B.sweep([[0, 0.55, -0.5], [0, 0.42, -0.7], [0, 0.22, -0.76]], [0.04, 0.04, 0.035], [0.04, 0.04, 0.035], 'dark', { seg: 6 });
      for (const [x, z] of [[-0.12, 0.38], [0.12, 0.38], [-0.12, -0.36], [0.12, -0.36]]) {
        B.sweep([[x, 0.45, z], [x, 0.22, z + 0.02], [x, 0.03, z]], [0.06, 0.045, 0.05], [0.06, 0.045, 0.05], 'metal', { seg: 6 });
        B.cyl(0.055, 0.05, 0.04, [x, 0.02, z], 'dark', { seg: 6 });
      }
      // cavaleiro (pernas nas laterais da sela)
      human(B, {
        hipY: 0.82, top: 'helm', cloth: 'accent', feet: false, beard: false,
        legs: { L: [[-0.2, 0.62, 0.22], [-0.16, 0.46, 0.3]], R: [[0.2, 0.62, 0.22], [0.16, 0.46, 0.3]] },
        arms: { L: { e: [-0.22, 0.98, 0.16], h: [-0.1, 0.9, 0.36] }, R: { e: [0.22, 0.98, 0.16], h: [0.1, 0.9, 0.36] } },
      });
    },
  },
};
export const STATUE_KINDS = Object.keys(KINDS); // só os tipos de antes: o sorteio por posição (statueParams) não muda
// V8 P-WAR: tipos e materiais das facções (params.kind / params.material explícitos; não entram no sorteio)
const ALL_KINDS = { ...KINDS, ...WAR_KINDS }, ALL_MATERIALS = { ...MATERIALS, ...WAR_MATERIALS };
export const WAR_STATUE_KINDS = Object.keys(WAR_KINDS);

/** Placa de nome: textura de canvas em cache por nome. */
const PLATE_GEO = new THREE.PlaneGeometry(0.34, 0.14);
PLATE_GEO.userData.shared = true;
const PLATE_MATS = new Map();
function plateMat(label) {
  let m = PLATE_MATS.get(label);
  if (!m) {
    const tex = ctex('statue-plate-' + label, 256, 110, (c, w, h) => {
      c.fillStyle = '#3a3026'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#c9a24a'; c.lineWidth = 6; c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#ecd9a4'; c.font = 'bold 34px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(label, w / 2, h / 2 + 2);
    });
    m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.3 });
    m.userData.shared = true;
    PLATE_MATS.set(label, m);
  }
  return m;
}

const BODY_MATS = new Map();
function bodyMat(material) {
  let m = BODY_MATS.get(material);
  if (!m) {
    const md = ALL_MATERIALS[material];
    m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: md.rough, metalness: md.metal });
    m.userData.shared = true;
    BODY_MATS.set(material, m);
  }
  return m;
}

const MESH_CACHE = new Map();
/** Geometria da estátua (cache por tipo+material). */
function statueGeo(kind, material) {
  const key = kind + '|' + material;
  let c = MESH_CACHE.get(key);
  if (c) return c;
  const K = ALL_KINDS[kind], md = ALL_MATERIALS[material];
  const B = builder(md.pal);
  const H = pedestal(B, K.base, K);
  B.setLift(H);
  if (K.fs) B.setScale(K.fs);
  K.fig(B, H);
  const geo = B.merge();
  weather(geo, md.weather);
  geo.userData.shared = true;
  c = { geo, H, d: K.d ?? K.w ?? 0.98, label: K.label, base: K.base };
  MESH_CACHE.set(key, c);
  return c;
}

/** Escolhe um tipo a partir de uma semente (determinístico). */
export function statueKindFor(seed = 0) { return STATUE_KINDS[Math.abs(seed | 0) % STATUE_KINDS.length]; }
/** Parâmetros de estátua pela posição (não usa o gerador aleatório: não desloca a sequência da cidade). */
export function statueParams(x, z) {
  const MATS = ['marble', 'marble', 'stone', 'stone', 'bronze', 'gold', 'ice'];
  return { kind: STATUE_KINDS[Math.floor(hash(x, z, 1) * STATUE_KINDS.length)], material: MATS[Math.floor(hash(x, z, 2) * MATS.length)] };
}

/** Constrói a estátua (primitiva pack:statue): malha cacheada + placa com o nome. */
export function buildStatue(p = {}) {
  const seed = Number(p.seed) || 0;
  const kind = ALL_KINDS[p.kind] ? p.kind : statueKindFor(seed);
  const material = ALL_MATERIALS[p.material] ? p.material : (WAR_KINDS[kind]?.mat || MATERIAL_ORDER[Math.abs(seed) % 3]);
  const c = statueGeo(kind, material);
  const g = new THREE.Group();
  const body = new THREE.Mesh(c.geo, bodyMat(material));
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);
  if (c.base !== 'none') {
    const plate = new THREE.Mesh(PLATE_GEO, plateMat(c.label));
    const half = c.base === 'column' || c.base === 'lotus' ? 0.4 : c.d / 2;
    plate.position.set(0, Math.min(c.H * 0.5, 0.5), half + 0.004);
    if (c.base === 'lotus') plate.position.set(0, 0.12, 0.6);
    plate.receiveShadow = true;
    g.add(plate);
  }
  return g;
}

/** Tipos disponíveis para a interface e para os testes. */
export const STATUE_LABELS = Object.fromEntries(Object.keys(ALL_KINDS).map(k => [k, ALL_KINDS[k].label]));
