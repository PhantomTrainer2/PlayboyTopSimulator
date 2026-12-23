// V9 (3.2g): arte do metrô elevado — viaduto, estação, cobertura e o vagão. As medidas vêm de shared/metroLine.js
// (as mesmas do servidor). Tudo é geometria fundida de cor por vértice: poucas chamadas de desenho por peça.
//  - Peças (entidades geradas por build/metroPlan.js): 'metro-line' (vazia), 'metro-deck', 'metro-station', 'metro-cover'.
//  - buildWagonParts(estilo): geometrias de um vagão, separadas por material, para o mods/metro.js instanciar a frota.
// Nenhuma luz real: tudo que "acende" é material emissivo (o número de luzes do shader não muda).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive } from '../engine/primitives.js';
import { colored, mat, vcol, ctex, grp } from './kit3d.js';
import { hdrMat } from './glowKit.js';
import { SPEC, INNER, poseAt, nearestS, pieceLength, linesOf } from '../shared/metroLine.js';

const PI = Math.PI, HALF_L = 4.2, HW = SPEC.CAR_W / 2;
const HAS_DOM = typeof document !== 'undefined';

export const STYLES = {
  moderno: {
    deck: '#c6c3ba', deck2: '#a9a59b', girder: '#b5b2a9', metal: '#8d959e', rail: '#6d727a', plat: '#bfbcb3', platEdge: '#1d5aa6',
    body: '#c7ccd3', roof: '#8e97a2', band: '#1c569f', band2: '#1c569f', door: '#aebccd', trim: '#2b2f36', under: '#2c2f35',
    wall: '#dfe2e6', floor: '#545a63', seat: '#2557a8', seatSide: '#cfd5dd', pole: '#e3e7ec', ceil: '#eceef0', lamp: '#fff6e0',
    signBg: '#123a6b', signFg: '#ffffff', stair: '#a7a49b', roofTop: '#d7d9dc', roofEdge: '#1d5aa6',
  },
  toquio: {
    deck: '#b7b1a3', deck2: '#9a9486', girder: '#647863', metal: '#777d83', rail: '#63676d', plat: '#b5afa2', platEdge: '#2f9e44',
    body: '#d3d7da', roof: '#9da3a8', band: '#23893a', band2: '#8fd16a', door: '#d3d7da', trim: '#2c3033', under: '#303236',
    wall: '#eceadd', floor: '#8b7f6c', seat: '#2c7a48', seatSide: '#dcdccf', pole: '#e6e8ea', ceil: '#f1efe6', lamp: '#f6fbff',
    signBg: '#f4f4ee', signFg: '#14331d', stair: '#a19b8d', roofTop: '#7d8d86', roofEdge: '#2f9e44',
  },
  cyber: {
    deck: '#32363f', deck2: '#262a31', girder: '#23262d', metal: '#454c58', rail: '#596170', plat: '#3b3f49', platEdge: '#1cc8e6',
    body: '#2a2e37', roof: '#1d2027', band: '#11131a', band2: '#3a404c', door: '#353b47', trim: '#101115', under: '#14151a',
    wall: '#4a515f', floor: '#20232a', seat: '#4a2664', seatSide: '#2c303a', pole: '#8fa0b8', ceil: '#3a404c', lamp: '#9fe9ff',
    lift: '#1a2a46', // noite cerrada: um mínimo de claridade própria na plataforma (sem luz real)
    signBg: '#080a10', signFg: '#4ff2ff', stair: '#353944', roofTop: '#262a32', roofEdge: '#ff3fd0', neon: '#28e0ff', neon2: '#ff3fd0',
  },
  fantasma: {
    deck: '#8c887d', deck2: '#746f64', girder: '#6b675d', metal: '#625d52', rail: '#5a4d42', plat: '#858176', platEdge: '#7d7460',
    body: '#8b897f', roof: '#66645c', band: '#4d5a52', band2: '#6b5a48', door: '#7f7d73', trim: '#2b2924', under: '#27251f',
    wall: '#989487', floor: '#474238', seat: '#4b534c', seatSide: '#77736a', pole: '#8a857a', ceil: '#8e8a7e', lamp: '#d8d3a8',
    signBg: '#4a473d', signFg: '#cfc9b4', stair: '#746f64', roofTop: '#55524a', roofEdge: '#4d5a52', stain: true,
  },
};
export const styleOf = s => STYLES[s] || STYLES.moderno;

// ------------------------------------------------------------------ utilidades de geometria
const temp = g => { g.userData.temp = true; return g; };
const box3 = (w, h, d) => temp(new THREE.BoxGeometry(w, h, d));
function hash(x, y, z) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return n - Math.floor(n);
}
/** Mancha (cidade fantasma): escurece a cor dos vértices por região — determinístico. */
function stain(geo, strength = 0.35) {
  const p = geo.attributes.position, c = geo.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 - strength * (0.6 * hash(Math.floor(x * 1.3), Math.floor(y * 1.7), Math.floor(z * 1.3)) + 0.4 * hash(x, y, z));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k * 0.99, c.getZ(i) * k * 0.95);
  }
  return geo;
}
/** Geometria fundida em cache; `dirty` mancha a cópia final. */
function bake(key, fill, dirty = false) {
  const g = colored(key, fill);
  if (dirty && !g.userData.stained) { stain(g); g.userData.stained = true; }
  return g;
}

/** Malha não indexada a partir de triângulos [p0, p1, p2]. */
function triGeo(tris) {
  const pos = new Float32Array(tris.length * 9);
  let i = 0;
  for (const t of tris) for (const p of t) { pos[i++] = p[0]; pos[i++] = p[1]; pos[i++] = p[2]; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return temp(g);
}
/**
 * Varre um perfil fechado [[z, y]] (anti-horário: baixo de −z para +z) ao longo de quadros [{ x, z, dx, dz }].
 * z do perfil é o lado local (o mesmo `side` da linha); com tampas nas pontas.
 */
function sweep(profile, frames) {
  const P = (f, p) => [f.x - f.dz * p[0], p[1], f.z + f.dx * p[0]];
  const tris = [], n = profile.length;
  for (let k = 0; k + 1 < frames.length; k++) for (let i = 0; i < n; i++) {
    const a = frames[k], b = frames[k + 1], p = profile[i], q = profile[(i + 1) % n];
    tris.push([P(a, p), P(b, p), P(b, q)], [P(a, p), P(b, q), P(a, q)]);
  }
  const faces = THREE.ShapeUtils.triangulateShape(profile.map(p => new THREE.Vector2(p[0], p[1])), []);
  const first = frames[0], last = frames[frames.length - 1];
  for (const f of faces) {
    const [i, j, k] = f;
    // orientação da tampa: a triangulação é anti-horária em (z, y); no começo a normal é −x, no fim +x
    const ccw = (profile[j][0] - profile[i][0]) * (profile[k][1] - profile[i][1]) - (profile[j][1] - profile[i][1]) * (profile[k][0] - profile[i][0]) > 0;
    const t = ccw ? [i, j, k] : [i, k, j];
    tris.push([P(first, profile[t[0]]), P(first, profile[t[1]]), P(first, profile[t[2]])]);
    tris.push([P(last, profile[t[0]]), P(last, profile[t[2]]), P(last, profile[t[1]])]);
  }
  return triGeo(tris);
}
const rectP = (z0, z1, y0, y1) => [[z0, y0], [z1, y0], [z1, y1], [z0, y1]];
const straight = (x0, x1) => [{ x: x0, z: 0, dx: 1, dz: 0 }, { x: x1, z: 0, dx: 1, dz: 0 }];

/** Retângulo com cantos arredondados como Shape/Path em (x, y). */
function rrect(path, x0, y0, x1, y1, r) {
  path.moveTo(x0 + r, y0);
  path.lineTo(x1 - r, y0); path.quadraticCurveTo(x1, y0, x1, y0 + r);
  path.lineTo(x1, y1 - r); path.quadraticCurveTo(x1, y1, x1 - r, y1);
  path.lineTo(x0 + r, y1); path.quadraticCurveTo(x0, y1, x0, y1 - r);
  path.lineTo(x0, y0 + r); path.quadraticCurveTo(x0, y0, x0 + r, y0);
  return path;
}
/** Chapa (x, y) com furos arredondados; `depth` > 0 extruda em z de z0 a z0+depth; 0 = plana em z0. */
function sheet(x0, y0, x1, y1, holes, z0, depth = 0, radius = 0.14) {
  const s = new THREE.Shape();
  s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.lineTo(x0, y0);
  for (const h of holes) s.holes.push(rrect(new THREE.Path(), h[0], h[1], h[2], h[3], radius));
  const g = depth ? new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 3 }) : new THREE.ShapeGeometry(s, 3);
  g.translate(0, 0, z0);
  return temp(g);
}
/** Moldura contínua de uma janela (anel de cantos arredondados), extrudada a partir de z0. */
function frame(x0, y0, x1, y1, z0) {
  const s = rrect(new THREE.Shape(), x0 - 0.035, y0 - 0.035, x1 + 0.035, y1 + 0.035, 0.17);
  s.holes.push(rrect(new THREE.Path(), x0 + 0.012, y0 + 0.012, x1 - 0.012, y1 - 0.012, 0.128));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false, curveSegments: 3 });
  g.translate(0, 0, z0);
  return temp(g);
}
/** Vira a face para dentro: normal plana da ShapeGeometry é +z; para a parede do lado +z usa a espelhada. */
function flipZ(g, z) {
  g.translate(0, 0, -z);
  g.rotateY(PI);
  g.translate(0, 0, z);
  return g;
}

// ------------------------------------------------------------------ vagão
const PROFILE = [[-1.28, -0.28], [1.28, -0.28], [1.35, -0.02], [1.35, 1.95], [1.29, 2.19], [1.1, 2.38], [0.66, 2.49], [0, 2.53], [-0.66, 2.49], [-1.1, 2.38], [-1.29, 2.19], [-1.35, 1.95], [-1.35, -0.02]];
const ARC = [[1.35, 1.95], [1.29, 2.19], [1.1, 2.38], [0.66, 2.49], [0, 2.53], [-0.66, 2.49], [-1.1, 2.38], [-1.29, 2.19], [-1.35, 1.95]];
const DOOR_H = 1.93, WIN_Y0 = 0.93, WIN_Y1 = 1.7, hwd = SPEC.DOOR_W / 2;
const [D0, D1] = SPEC.DOOR_X;
const PANELS = [[-HALF_L, D0 - hwd], [D0 + hwd, D1 - hwd], [D1 + hwd, HALF_L]];
const WINDOWS = [[[-4.0, WIN_Y0, -2.93, WIN_Y1]], [[-1.27, WIN_Y0, -0.08, WIN_Y1], [0.08, WIN_Y0, 1.27, WIN_Y1]], [[2.93, WIN_Y0, 4.0, WIN_Y1]]];

/** Anel do perfil em x, encolhido (bico da cabine). */
const noseRing = (x, sz, top, bottom) => PROFILE.map(([z, y]) => [x, y < 0 ? y * bottom : y > 1.6 ? 1.6 + (y - 1.6) * top : y, z * sz]);
function loft(rings, center) {
  const tris = [], n = rings[0].length;
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < n; i++) {
    const a = rings[j][i], b = rings[j][(i + 1) % n], c = rings[j + 1][i], d = rings[j + 1][(i + 1) % n];
    tris.push([a, b, d], [a, d, c]);
  }
  const end = rings[rings.length - 1], m = end.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
  for (let i = 0; i < n; i++) tris.push([m, end[i], end[(i + 1) % n]]);
  // todas para fora
  for (const t of tris) {
    const [p, q, r] = t, u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const cx = (p[0] + q[0] + r[0]) / 3 - center[0], cy = (p[1] + q[1] + r[1]) / 3 - center[1], cz = (p[2] + q[2] + r[2]) / 3 - center[2];
    if (nx * cx + ny * cy + nz * cz < 0) { t[1] = r; t[2] = q; }
  }
  return triGeo(tris);
}

/** Cabine no extremo +x: bico, para-brisa, limpador, para-choque e engate. */
function cab(add, k, S, simple = false) {
  add(loft([noseRing(HALF_L, 1, 1, 1), noseRing(4.4, 0.97, 0.9, 0.95), noseRing(4.55, 0.87, 0.72, 0.8)], [4.25, 1.1, 0]), S.body);
  // para-brisa escuro em duas folhas, levemente inclinado
  for (const z of [-0.52, 0.52]) add(box3(0.05, 0.92, 0.96), '#0d1620', 4.545, 1.42, z, 0, 0, 0.07);
  k.box(0.03, 0.96, 0.05, S.trim, 4.56, 0.94, 0);
  k.box(0.05, 0.2, 2.24, S.band, 4.555, 0.52, 0);
  if (simple) return;
  k.box(0.07, 0.07, 2.2, S.trim, 4.56, 0.9, 0);
  k.rod([4.59, 0.97, -0.75], [4.6, 1.5, -0.38], 0.012, S.trim);
  k.rod([4.59, 0.97, 0.3], [4.6, 1.5, 0.66], 0.012, S.trim);
  k.box(0.2, 0.16, 2.0, S.under, 4.46, -0.3, 0);
  k.box(0.3, 0.1, 0.22, S.under, 4.55, -0.24, 0);
  for (const z of [-1.02, 1.02]) k.box(0.02, 0.34, 0.26, S.trim, 4.555, 0.1, z);
}

function bogies(add, k, S, simple) {
  for (const x of [-SPEC.BOGIE, SPEC.BOGIE]) {
    k.box(1.85, 0.16, 1.5, S.under, x, -0.46, 0);
    for (const z of [-0.72, 0.72]) {
      for (const dx of [-0.62, 0.62]) {
        add(temp(new THREE.CylinderGeometry(0.29, 0.29, 0.11, simple ? 8 : 16)), S.under, x + dx, -0.31, z, PI / 2);
        if (!simple) add(temp(new THREE.CylinderGeometry(0.13, 0.13, 0.13, 10)), S.rail, x + dx, -0.31, z, PI / 2);
      }
      if (!simple) {
        k.box(1.7, 0.13, 0.08, S.metal, x, -0.4, z * 1.16);
        k.cyl(0.09, 0.09, 0.16, S.under, x, -0.34, z * 1.02, 8);
      }
    }
  }
  k.box(2.1, 0.22, 1.9, S.under, 0, -0.5, 0);
  if (!simple) for (const x of [-0.6, 0.6]) k.box(0.7, 0.18, 2.12, S.trim, x, -0.47, 0);
}

function shellFill(S) {
  return (add, k) => {
    // paredes laterais com os vãos das janelas (os das portas ficam abertos entre as chapas)
    for (const side of [-1, 1]) {
      PANELS.forEach(([a, b], i) => add(sheet(a, -0.06, b, 1.97, WINDOWS[i], side > 0 ? 1.3 : -1.35, 0.05), S.body));
      for (const x of SPEC.DOOR_X) {
        k.box(SPEC.DOOR_W, 0.06, 0.06, S.body, x, DOOR_H - 0.01, side * 1.32);
        k.box(SPEC.DOOR_W + 0.06, 0.05, 0.09, S.trim, x, -0.05, side * 1.33);
        for (const dx of [-hwd - 0.02, hwd + 0.02]) k.box(0.05, DOOR_H, 0.016, S.trim, x + dx, 0, side * 1.34);
      }
      PANELS.forEach(([a, b], i) => {
        // faixa da linha abaixo das janelas, filete em cima e moldura das janelas
        k.box(b - a - 0.04, 0.26, 0.012, S.band, (a + b) / 2, 0.52, side * 1.353);
        k.box(b - a - 0.04, 0.06, 0.012, S.band2, (a + b) / 2, 0.44, side * 1.353);
        k.box(b - a - 0.04, 0.05, 0.012, S.band, (a + b) / 2, 1.82, side * 1.353);
        for (const [x0, y0, x1, y1] of WINDOWS[i]) add(frame(x0, y0, x1, y1, side > 0 ? 1.342 : -1.362), S.trim);
      });
    }
    // teto curvo (casca de 5 cm) e equipamentos
    const under = ARC.map(([z, y]) => [z * 0.962, y === 1.95 ? y : y - 0.05]).reverse();
    add(sweep([...ARC, ...under], straight(-HALF_L, HALF_L)), S.roof);
    for (const x of [-2.2, 1.9]) {
      k.box(1.7, 0.1, 1.36, S.metal, x, 2.5, 0);
      for (let i = -3; i <= 3; i++) k.box(0.08, 0.02, 1.2, S.under, x + i * 0.2, 2.6, 0);
    }
    k.box(0.5, 0.12, 0.5, S.metal, 0, 2.5, 0);
    // saia e estrado
    for (const side of [-1, 1]) add(sweep(rectP(side * 1.24 - 0.05, side * 1.24 + 0.05, -0.27, -0.04), straight(-HALF_L, HALF_L)), S.under);
    k.box(HALF_L * 2, 0.06, 2.52, S.under, 0, -0.1, 0);
    bogies(add, k, S, false);
    // ponta de ligação (−x): parede com porta e sanfona
    k.box(0.06, 2.0, 2.66, S.body, -4.17, -0.04, 0);
    add(sweep(ARC.map(([z, y]) => [z * 0.98, y === 1.95 ? y : y - 0.02]), straight(-4.2, -4.14)), S.body);
    for (let i = 0; i < 4; i++) {
      const x = -4.22 - i * 0.05, w = 1.5 - (i % 2) * 0.12;
      k.box(0.035, 2.05, 0.12, S.trim, x, 0, -w / 2);
      k.box(0.035, 2.05, 0.12, S.trim, x, 0, w / 2);
      k.box(0.035, 0.12, w, S.trim, x, 2.0, 0);
    }
    k.box(0.02, 1.9, 0.95, S.under, -4.21, 0, 0);
    cab(add, k, S);
  };
}

function glassFill() {
  return (add) => {
    for (const list of WINDOWS) for (const [x0, y0, x1, y1] of list) add(temp(new THREE.PlaneGeometry(x1 - x0, y1 - y0)), '#9fc4d6', (x0 + x1) / 2, (y0 + y1) / 2, 1.325);
  };
}

/** "Luz" assada nas cores do interior (material sem iluminação: aceso de dia e de noite, sem luz real). */
function litBake(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, c = geo.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), ny = n.getY(i), nz = Math.abs(n.getZ(i)), nx = Math.abs(n.getX(i));
    let f = 0.8 + 0.2 * Math.max(0, ny) - 0.12 * Math.max(0, -ny) - 0.1 * nx + 0.02 * nz;
    f *= 0.82 + 0.18 * Math.min(1, Math.max(0, y) / 1.9);
    if (y < 0.33 && Math.abs(p.getZ(i)) > 0.78) f *= 0.62; // embaixo do banco
    c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f);
  }
  return geo;
}

function innerFill(S) {
  return (add, k) => {
    // piso com faixa central e soleiras amarelas nas portas
    k.box(8.2, 0.02, 2.62, S.floor, 0, -0.016, 0);
    k.box(8.2, 0.004, 0.5, S.trim, 0, 0.004, 0);
    for (const side of [-1, 1]) for (const x of SPEC.DOOR_X) k.box(SPEC.DOOR_W, 0.005, 0.16, '#d9b21f', x, 0.004, side * 1.18);
    for (const side of [-1, 1]) {
      const z = side * 1.295, face = g => (side > 0 ? flipZ(g, z) : g);
      PANELS.forEach(([a, b], i) => {
        const x0 = Math.max(a, -4.1), x1 = Math.min(b, 4.1);
        // a face do lado +z é espelhada em x pela rotação: os furos e o intervalo vão com o sinal trocado
        const holes = WINDOWS[i].map(([h0, y0, h1, y1]) => (side > 0 ? [-h1, y0, -h0, y1] : [h0, y0, h1, y1]));
        add(face(side > 0 ? sheet(-x1, 0, -x0, 1.97, holes, z) : sheet(x0, 0, x1, 1.97, holes, z)), S.wall);
        k.box(x1 - x0, 0.14, 0.008, i === 1 ? S.band2 : S.band, (x0 + x1) / 2, 1.78, side * 1.289);
      });
      for (const x of SPEC.DOOR_X) {
        add(face(sheet(side > 0 ? -x - hwd : x - hwd, DOOR_H, side > 0 ? -x + hwd : x + hwd, 1.97, [], z)), S.wall);
        for (const dx of [-hwd, hwd]) k.box(0.05, DOOR_H, 0.05, S.pole, x + dx, 0, side * 1.28);
      }
      // bancos longitudinais nos trechos entre as portas
      for (const [a, b] of [[-4.1, D0 - hwd], [D0 + hwd, D1 - hwd], [D1 + hwd, 4.1]]) {
        const m = (a + b) / 2, L = b - a;
        k.box(L - 0.06, 0.08, 0.42, S.seat, m, 0.36, side * 1.02);
        k.box(L - 0.06, 0.34, 0.05, S.seatSide, m, 0.02, side * 1.0);
        k.box(L - 0.06, 0.4, 0.07, S.seat, m, 0.48, side * 1.235);
        k.box(L - 0.06, 0.03, 0.09, S.pole, m, 0.88, side * 1.23);
        const places = Math.max(1, Math.round(L / 0.66));
        for (let i = 1; i < places; i++) k.box(0.015, 0.005, 0.4, S.trim, a + i * L / places, 0.44, side * 1.02);
        for (const x of [a, b]) {
          if (Math.abs(x) > 4.05) continue;
          k.box(0.04, 0.9, 0.46, S.seatSide, x, 0, side * 1.03);
          k.cyl(0.018, 0.018, 1.45, S.pole, x, 0.9, side * 0.82, 8);
        }
      }
      // barra do teto com alças
      k.rod([-3.9, 2.0, side * 0.55], [3.9, 2.0, side * 0.55], 0.018, S.pole, 8);
      for (let x = -3.6; x <= 3.6; x += 0.55) {
        if (SPEC.DOOR_X.some(d => Math.abs(x - d) < 0.5)) continue;
        k.box(0.03, 0.2, 0.008, S.trim, x, 1.8, side * 0.55);
        k.torus(0.055, 0.011, S.pole, x, 1.76, side * 0.55, 0, 0);
      }
      for (const x of [-3.4, 0, 3.4]) k.rod([x, 2.0, side * 0.55], [x, 2.34, side * 0.62], 0.012, S.pole, 6);
    }
    for (const p of INNER.poles) {
      k.cyl(0.024, 0.024, 2.4, S.pole, p.x, 0, p.z, 10);
      k.cyl(0.05, 0.05, 0.03, S.trim, p.x, 0, p.z, 10);
    }
    // teto curvo visto por dentro
    const c = ARC.map(([z, y]) => [z * 0.958, y === 1.95 ? 1.96 : y - 0.07]), tris = [];
    for (let i = 0; i + 1 < c.length; i++) {
      const [z0, y0] = c[i], [z1, y1] = c[i + 1];
      tris.push([[-4.1, y0, z0], [4.1, y1, z1], [4.1, y0, z0]], [[-4.1, y0, z0], [-4.1, y1, z1], [4.1, y1, z1]]);
    }
    add(triGeo(tris), S.ceil);
    // paredes das pontas (viradas para dentro)
    for (const end of [-1, 1]) {
      const g = sheet(-1.3, 0, 1.3, 1.97, end > 0 ? [[-0.34, 1.05, 0.34, 1.7]] : [[-0.3, 1.0, 0.3, 1.75]], 0);
      g.rotateY(-end * PI / 2); g.translate(end * 4.1, 0, 0);
      add(g, S.wall);
      const t = triGeo(ARC.slice(0, -1).map((p, i) => {
        const q = ARC[i + 1], a = [end * 4.1, 1.96, 0], b = [end * 4.1, p[1] === 1.95 ? 1.96 : p[1] - 0.07, p[0] * 0.958], d = [end * 4.1, q[1] === 1.95 ? 1.96 : q[1] - 0.07, q[0] * 0.958];
        return end > 0 ? [a, b, d] : [a, d, b];
      }));
      add(t, S.wall);
      // porta da ponta: batente, folha e maçaneta
      k.box(0.012, 1.95, 0.86, S.seatSide, end * 4.09, 0, 0);
      k.box(0.008, 0.66, 0.6, end > 0 ? '#0f1a24' : '#1b2a36', end * 4.08, 1.04, 0);
      k.box(0.03, 0.04, 0.14, S.pole, end * 4.07, 0.96, 0.28);
      for (const z of [-0.95, 0.95]) k.box(0.01, 0.5, 0.42, S.band, end * 4.09, 1.15, z);
    }
  };
}

function innerGlowFill(S, style) {
  return (add, k) => {
    // luminárias só com a face de baixo: quem viaja vê o vagão de cima, por cima do teto, e não podem tapar o personagem
    for (const z of [-0.34, 0.34]) add(temp(new THREE.PlaneGeometry(7.6, 0.14)), S.lamp, 0, 2.405, z, PI / 2);
    for (const side of [-1, 1]) for (const x of SPEC.DOOR_X) k.box(0.3, 0.035, 0.01, style === 'cyber' ? S.neon2 : '#ffb02a', x, 1.945, side * 1.283);
    if (style === 'cyber') for (const side of [-1, 1]) {
      k.box(8.1, 0.025, 0.02, S.neon, 0, 0.012, side * 0.79);
      k.box(8.0, 0.02, 0.015, S.neon2, 0, 1.72, side * 1.286);
    }
  };
}

function extGlowFill(S) {
  return (add, k) => {
    for (const side of [-1, 1]) {
      for (const [a, b] of PANELS) {
        k.box(b - a - 0.06, 0.035, 0.012, S.neon, (a + b) / 2, 0.34, side * 1.36);
        k.box(b - a - 0.06, 0.02, 0.012, S.neon2, (a + b) / 2, 1.9, side * 1.36);
      }
      k.box(8.2, 0.02, 0.012, S.neon, 0, -0.16, side * 1.3);
    }
    for (const z of [-1.12, 1.12]) k.box(0.02, 1.1, 0.04, S.neon, 4.575, 0.75, z);
  };
}

/** Faróis do bico: branco; a instância traseira recebe cor vermelha (instanceColor). */
function lampsFill() {
  return (add) => {
    for (const z of [-0.82, 0.82]) add(temp(new THREE.CircleGeometry(0.105, 14)), '#ffffff', 4.572, 0.27, z, 0, PI / 2);
    for (const z of [-0.6, 0.6]) add(temp(new THREE.CircleGeometry(0.045, 10)), '#ffffff', 4.572, 0.27, z, 0, PI / 2);
  };
}

/** Folha de porta (origem no pé, no meio da folha). Face de fora +z. */
const LEAF_W = SPEC.DOOR_W / 2;
function leafOutFill(S) {
  return (add, k) => {
    // chapa 3 mm menor que os frisos da borda (faces coplanares serrilham)
    add(sheet(-LEAF_W / 2 + 0.003, 0.02, LEAF_W / 2 - 0.003, DOOR_H - 0.02, [[-0.22, 0.95, 0.22, 1.66]], -0.015, 0.035, 0.09), S.door);
    k.box(LEAF_W - 0.04, 0.2, 0.004, S.band, 0, 0.5, 0.022);
    k.box(0.022, DOOR_H - 0.06, 0.042, S.trim, -LEAF_W / 2 + 0.011, 0.03, 0.003);
    k.box(0.022, DOOR_H - 0.06, 0.042, S.trim, LEAF_W / 2 - 0.011, 0.03, 0.003);
  };
}
function leafInFill(S) {
  return (add) => {
    const g = sheet(-LEAF_W / 2 + 0.025, 0.03, LEAF_W / 2 - 0.025, DOOR_H - 0.03, [[-0.23, 0.94, 0.23, 1.67]], 0, 0, 0.09);
    g.rotateY(PI); g.translate(0, 0, -0.018);
    add(g, S.seatSide);
  };
}
function leafGlassFill() {
  return (add) => add(temp(new THREE.PlaneGeometry(0.45, 0.72)), '#9fc4d6', 0, 1.305, 0.002);
}

/** Vagão simplificado para longe: um sólido só, com a faixa de janelas pintada. */
function farFill(S) {
  return (add, k) => {
    add(sweep(PROFILE, straight(-HALF_L, HALF_L)), S.body);
    for (const side of [-1, 1]) {
      k.box(8.3, 0.78, 0.02, '#16222c', 0, WIN_Y0, side * 1.355);
      k.box(8.36, 0.28, 0.02, S.band, 0, 0.5, side * 1.36);
      for (const x of SPEC.DOOR_X) k.box(SPEC.DOOR_W, DOOR_H, 0.012, S.door, x, 0, side * 1.368);
    }
    bogies(add, k, S, true);
    k.box(1.7, 0.12, 1.36, S.metal, -2.2, 2.5, 0);
    k.box(1.7, 0.12, 1.36, S.metal, 1.9, 2.5, 0);
    cab(add, k, S, true);
  };
}

/** Letreiro do trem: dentro, nas duas pontas, e fora, em cima do para-brisa. UV 0..1 inteiro em cada face. */
function signGeometry() {
  const face = (w, h, x, y, ry) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(ry); g.translate(x, y, 0); return g; };
  const list = [face(1.5, 0.22, -4.07, 2.1, PI / 2), face(1.5, 0.22, 4.07, 2.1, -PI / 2), face(1.35, 0.2, 4.565, 2.0, PI / 2)];
  const g = mergeGeometries(list, false);
  list.forEach(x => x.dispose());
  g.userData.shared = true;
  return g;
}

// ------------------------------------------------------------------ anúncios internos (um atlas por estilo, uma malha por frota)
const AD_W = 0.72, AD_H = 0.24, AD_Y = 1.84, AD_TILES = 4;
const AD_PX = 384, AD_ROW = 128, AD_TALL = 228, AD_PY = AD_ROW * AD_TILES + AD_TALL; // atlas: 4 faixas + 2 cartazes em pé
/** Cartazes inventados de cada cidade: [título, linha de baixo, fundo, cor do texto, cor do desenho]. */
const ADS = {
  moderno: [['CAFÉ DA PRAÇA', 'torrado na hora', '#5b3423', '#fff2dc', '#e8a33d'], ['BIBLIOTECA ABERTA', 'sábados às 9h', '#eef3f8', '#173a63', '#2f7fc4'],
    ['FEIRA NO PARQUE', 'todo domingo', '#2f7d46', '#ffffff', '#f2d23c'], ['HOTEL AURORA', 'descanse perto de tudo', '#f4c542', '#2a2118', '#c8452f']],
  toquio: [['駅前らーめん', '一番亭 ・ 朝まで営業', '#b3262b', '#fff6e6', '#ffd23f'], ['温泉へ行こう', '春の旅キャンペーン', '#f3e9e2', '#5a2a4a', '#e8729a'],
    ['こども科学館', '夏まつり開催中', '#1d5aa6', '#ffffff', '#7fe0d0'], ['英会話サロン', 'はじめてでも安心', '#f7d94c', '#1c1c1c', '#2f9e44']],
  cyber: [['NEURO//SOL', 'durma em 4 horas', '#0b0d18', '#4ff2ff', '#ff3fd0'], ['NOODLE-9', 'sintético · 24/7', '#2a0a2e', '#ffd23f', '#28e0ff'],
    ['IMPLANTES KIRA', '2 anos de garantia', '#08211f', '#d8fff4', '#28e0a0'], ['ÁGUA PURA™', 'uma gota por crédito', '#101a3a', '#ffffff', '#4f8cff']],
  fantasma: [['VOCÊ VIU?', 'desaparecida desde outubro', '#b9b19c', '#2b2721', '#5d5446'], ['QUERMESSE 1987', 'traga a família', '#8f8468', '#2a1f16', '#7a4a34'],
    ['TÔNICO VITAL', 'para noites sem sono', '#6f7562', '#e4dfc8', '#c2b98f'], ['NÃO DESÇA', 'na última estação', '#3c3a34', '#cfc7ab', '#8a2f28']],
};
function drawAds(g, w, h, style) {
  const list = ADS[style] || ADS.moderno, th = h / AD_TILES;
  list.forEach(([title, sub, bg, fg, art], i) => {
    const y = i * th;
    g.fillStyle = bg; g.fillRect(0, y, w, th);
    // desenho à esquerda: sol, onda, folhas ou anel, um por cartaz
    g.fillStyle = art; g.strokeStyle = art; g.lineWidth = 9;
    const cx = 62, cy = y + th / 2;
    g.beginPath();
    if (i === 0) { g.arc(cx, cy, 34, 0, PI * 2); g.fill(); g.fillStyle = bg; g.fillRect(cx - 40, cy + 8, 80, 6); g.fillRect(cx - 40, cy + 22, 80, 6); }
    else if (i === 1) { for (const dy of [-22, 2, 26]) { g.moveTo(cx - 40, cy + dy); g.quadraticCurveTo(cx - 20, cy + dy - 22, cx, cy + dy); g.quadraticCurveTo(cx + 20, cy + dy + 22, cx + 40, cy + dy); } g.stroke(); }
    else if (i === 2) { g.moveTo(cx, cy - 40); g.lineTo(cx + 38, cy + 30); g.lineTo(cx - 38, cy + 30); g.closePath(); g.fill(); }
    else { g.arc(cx, cy, 32, 0, PI * 2); g.stroke(); g.beginPath(); g.arc(cx, cy, 12, 0, PI * 2); g.fill(); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const fit = (t, px, max, weight, yy) => { do g.font = `${weight} ${px}px "Segoe UI", "Yu Gothic", sans-serif`; while (g.measureText(t).width > max && (px -= 2) > 12); g.fillText(t, (w + 112) / 2, yy); };
    fit(title, 50, w - 128, 'bold', y + th * 0.38);
    fit(sub, 26, w - 128, 'normal', y + th * 0.76);
    g.globalAlpha = 0.5; g.lineWidth = 3; g.strokeStyle = fg; g.strokeRect(3, y + 3, w - 6, th - 6); g.globalAlpha = 1;
    if (style === 'fantasma') { // papel manchado e rasgado
      for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(30,24,16,${0.08 + 0.22 * hash(i, k, 1)})`; g.fillRect(hash(i, k, 2) * w, y + hash(i, k, 3) * th, 3 + 16 * hash(i, k, 4) ** 3, 2 + 9 * hash(i, k, 5) ** 3); }
    }
  });
}
/** Os dois cartazes em pé ao lado da porta da ponta: mapa da linha e um aviso. */
const TALL = {
  moderno: [['MAPA DA LINHA', '#f4f6f8', '#173a63', '#1c569f'], ['SEGURE-SE', 'nas curvas', '#f4c542', '#2a2118']],
  toquio: [['路線図', '#f6f4ec', '#14331d', '#23893a'], ['駆け込み', '乗車禁止', '#b3262b', '#fff6e6']],
  cyber: [['GRID MAP', '#0b0d18', '#4ff2ff', '#ff3fd0'], ['NÃO ENCOSTE', 'na porta', '#2a0a2e', '#ffd23f']],
  fantasma: [['LINHA', '#a9a28e', '#2b2721', '#6b3a30'], ['NÃO OLHE', 'para fora', '#3c3a34', '#cfc7ab']],
};
function drawTall(g, style) {
  const [map, note] = TALL[style] || TALL.moderno, w = AD_PX / 2, y = AD_ROW * AD_TILES, h = AD_TALL;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = (t, x, yy, px, color) => { g.fillStyle = color; do g.font = `bold ${px}px "Segoe UI", "Yu Gothic", sans-serif`; while (g.measureText(t).width > w - 20 && (px -= 2) > 12); g.fillText(t, x, yy); };
  // mapa: a linha em zigue-zague com as paradas
  const [title, bg, fg, line] = map;
  g.fillStyle = bg; g.fillRect(0, y, w, h);
  text(title, w / 2, y + 28, 28, fg);
  const pts = [[30, 70], [96, 70], [150, 112], [150, 160], [96, 196], [40, 196]];
  g.strokeStyle = line; g.lineWidth = 10; g.lineJoin = 'round';
  g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, y + py) : g.moveTo(px, y + py))); g.stroke();
  for (const [px, py] of pts) { g.fillStyle = bg; g.beginPath(); g.arc(px, y + py, 9, 0, PI * 2); g.fill(); g.strokeStyle = fg; g.lineWidth = 4; g.stroke(); }
  // aviso: triângulo e duas linhas
  const [top, bottom, nbg, nfg] = note, cx = w * 1.5;
  g.fillStyle = nbg; g.fillRect(w, y, w, h);
  g.strokeStyle = nfg; g.lineWidth = 9;
  g.beginPath(); g.moveTo(cx, y + 30); g.lineTo(cx + 52, y + 118); g.lineTo(cx - 52, y + 118); g.closePath(); g.stroke();
  text('!', cx, y + 90, 54, nfg);
  text(top, cx, y + 154, 30, nfg);
  text(bottom, cx, y + 192, 26, nfg);
}
/** Atlas dos cartazes do estilo (textura em cache). */
export const adsTexture = style => ctex('metro-ads:' + style, AD_PX, AD_PY, (g, w) => { drawAds(g, w, AD_ROW * AD_TILES, style); drawTall(g, style); });
/** Quadrados dos cartazes de um vagão, cada um lendo uma faixa do atlas; só a face de dentro (a câmera de fora os atravessa). */
function adsGeometry() {
  const list = [];
  for (const side of [-1, 1]) {
    let n = side > 0 ? 2 : 0;
    for (const [a, b] of PANELS) {
      const x0 = Math.max(a, -4.1), x1 = Math.min(b, 4.1), count = Math.max(1, Math.floor((x1 - x0) / 0.85)), step = (x1 - x0) / count;
      for (let i = 0; i < count; i++, n++) {
        const g = new THREE.PlaneGeometry(AD_W, AD_H), uv = g.attributes.uv, tile = n % AD_TILES;
        for (let j = 0; j < uv.count; j++) uv.setY(j, (AD_PY - AD_ROW * (tile + 1) + uv.getY(j) * AD_ROW) / AD_PY);
        if (side > 0) g.rotateY(PI);
        g.translate(x0 + step * (i + 0.5), AD_Y, side * 1.281);
        list.push(g);
      }
    }
  }
  // cartazes em pé ao lado da porta de cada ponta (sobre o painel da cor da linha, que fica de moldura)
  for (const end of [-1, 1]) [-0.95, 0.95].forEach((z, tall) => {
    const g = new THREE.PlaneGeometry(0.38, 0.45), uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++) uv.setXY(j, (tall + uv.getX(j)) / 2, uv.getY(j) * AD_TALL / AD_PY);
    g.rotateY(-end * PI / 2);
    g.translate(end * 4.081, 1.4, z);
    list.push(g);
  });
  const out = mergeGeometries(list, false);
  list.forEach(x => x.dispose());
  out.userData.shared = true;
  return out;
}

const PARTS = new Map();
/** Geometrias de um vagão do estilo (cache): { shell, glass, inner, innerGlow, extGlow, lamps, leafOut, leafIn, leafGlass, far, sign, ads }. */
export function buildWagonParts(style) {
  let p = PARTS.get(style);
  if (p) return p;
  const S = styleOf(style), key = 'metro-car:' + style + ':', dirty = !!S.stain;
  const g = (name, fill, d = dirty) => bake(key + name, fill, d);
  const inner = colored(key + 'inner', innerFill(S));
  if (!inner.userData.lit) { if (dirty) stain(inner, 0.3); litBake(inner); inner.userData.lit = true; }
  const leafIn = colored(key + 'leafIn', leafInFill(S));
  if (!leafIn.userData.lit) { litBake(leafIn); leafIn.userData.lit = true; }
  p = {
    shell: g('shell', shellFill(S)), glass: g('glass', glassFill(), false), inner, innerGlow: g('innerGlow', innerGlowFill(S, style), false),
    extGlow: style === 'cyber' ? g('extGlow', extGlowFill(S), false) : null, lamps: g('lamps', lampsFill(), false),
    leafOut: g('leafOut', leafOutFill(S)), leafIn, leafGlass: g('leafGlass', leafGlassFill(), false), far: g('far', farFill(S)), sign: signGeometry(), ads: adsGeometry(),
  };
  PARTS.set(style, p);
  return p;
}

/** Claridade dos cartazes (mesma régua do interior). */
export const adsLevel = style => (style === 'cyber' ? 1 : style === 'fantasma' ? 0.4 : 0.72);
/** Materiais PRÓPRIOS da frota (instâncias): dividir material com malha comum faria o three trocar de programa a cada desenho. */
export function wagonMaterials(style) {
  const k = 'metro-fleet:' + style + ':';
  const glow = (name, i) => mat(k + name, () => new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(i, i, i) }));
  return {
    paint: mat(k + 'paint', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 })),
    glass: mat(k + 'glass', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })),
    inner: glow('inner', style === 'cyber' ? 0.95 : style === 'fantasma' ? 0.36 : 0.62),
    innerGlow: glow('innerGlow', style === 'fantasma' ? 0.9 : 1.9),
    extGlow: glow('extGlow', 3.2),
    lamps: glow('lamps', style === 'fantasma' ? 1.4 : 4),
    ads: mat(k + 'ads', () => new THREE.MeshBasicMaterial({ map: adsTexture(style), color: new THREE.Color().setScalar(adsLevel(style)) })),
  };
}

// ------------------------------------------------------------------ textos (letreiros e painéis)
export function drawBoard(canvas, lines, bg, fg) {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.globalAlpha = 0.5; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10); g.globalAlpha = 1;
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const list = Array.isArray(lines) ? lines : [lines];
  list.forEach((t, i) => {
    let px = Math.floor(h / list.length * 0.68);
    g.font = `bold ${px}px "Segoe UI", "Yu Gothic", sans-serif`;
    while (px > 12 && g.measureText(t).width > w - 24) g.font = `bold ${(px -= 2)}px "Segoe UI", "Yu Gothic", sans-serif`;
    g.fillText(t, w / 2, h * (i + 0.5) / list.length + 2);
  });
}
function signTexture(style, name) {
  const S = styleOf(style);
  return ctex(`metro-name:${style}:${name}`, 512, 96, g => drawBoard(g.canvas, name, S.signBg, S.signFg));
}

// ------------------------------------------------------------------ estação: medidas (puras, usadas também pelos testes)
export const GATE_H = 1.2;
const POSTS_X = [-7.2, -2.3, 2.3, 7.2]; // apoios da cobertura, na borda de fora
const BENCH_X = [-4.6, 3.4];
/** Geometria derivada dos params de `pack:metro-station`, em coordenadas locais da estação. */
export function stationLayout(p) {
  const sd = p.side, end = p.len / 2, inner = p.edge, outer = p.edge + p.w, st = p.stair;
  const lat = Math.abs(st.z), near = lat - st.w / 2, far = lat + st.w / 2, dir = Math.sign(st.x0 - st.x1) || 1;
  return { sd, end, inner, outer, lat, near, far, dir, topX: dir * end, x0: st.x0, x1: st.x1 };
}
/**
 * Segmentos de colisão locais: [{ a: [x, z], b, bottom, top, gate?: k }] (y absoluto a partir da entidade). Os dos vãos
 * (gate) vêm fechados; o mods/metro.js baixa o `top` quando o trem abre as portas.
 */
export function stationLocalSegments(p) {
  const L = stationLayout(p), { sd, end, inner, outer, far, dir, topX, x0, x1 } = L, floor = p.floor, out = [];
  const near = Math.max(L.near, outer), rail = { bottom: floor - 0.2, top: floor + 1.1 };
  const add = (ax, az, bx, bz, extra) => out.push({ a: [ax, az * sd], b: [bx, bz * sd], ...rail, ...extra });
  // borda da via: painéis fixos e vãos
  const gaps = p.doors.map((x, k) => ({ x0: x - p.doorW / 2, x1: x + p.doorW / 2, k })).sort((a, b) => a.x0 - b.x0);
  let at = -end;
  for (const g of gaps) {
    add(at, inner + 0.06, g.x0, inner + 0.06, { top: floor + GATE_H });
    add(g.x0, inner + 0.06, g.x1, inner + 0.06, { top: floor + GATE_H, gate: g.k });
    at = g.x1;
  }
  add(at, inner + 0.06, end, inner + 0.06, { top: floor + GATE_H });
  // pontas da plataforma
  add(-end, inner, -end, outer);
  add(end, inner, end, outer);
  // borda de fora, com a passagem para a escada (entre o topo da escada e a ponta do lado dela)
  const lo = Math.min(x0, topX), hi = Math.max(x0, topX);
  if (lo > -end + 0.02) add(-end, outer, lo, outer);
  if (hi < end - 0.02) add(hi, outer, end, outer);
  // passarela
  if (p.walk) { add(x0, outer, x0, near); add(topX, outer, topX, near); }
  // patamar
  add(topX, near, topX, far);
  add(x0, far, topX, far);
  // laterais da escada (em trechos: o alto de cada um acompanha os degraus)
  const st = p.stair, chunk = 4;
  for (let i = 0; i < st.n; i += chunk) {
    const a = x1 + dir * i * st.tread, b = x1 + dir * Math.min(st.n, i + chunk) * st.tread, top = Math.min(st.n, i + chunk) * st.rise + 1.0;
    for (const z of [near, far]) add(a, z, b, z, { bottom: 0, top });
  }
  // fundo do vão embaixo da escada: onde o degrau fica abaixo da cabeça
  const hx = x1 + dir * 6 * st.tread;
  add(hx, near, hx, far, { bottom: 0, top: 6 * st.rise - 0.15 });
  // bancos e apoios da cobertura
  const block = (cx, cz, hw, hd, top) => {
    const s = { bottom: floor - 0.2, top: floor + top };
    add(cx - hw, cz - hd, cx + hw, cz - hd, s); add(cx + hw, cz - hd, cx + hw, cz + hd, s);
    add(cx + hw, cz + hd, cx - hw, cz + hd, s); add(cx - hw, cz + hd, cx - hw, cz - hd, s);
  };
  for (const x of BENCH_X) block(x, outer - 0.42, 0.9, 0.22, 0.9);
  for (const x of POSTS_X) block(x, outer - 0.12, 0.06, 0.06, 2.4);
  return out;
}

// ------------------------------------------------------------------ portões da estação
const LEAF_GATE = 0.65;
const _gm = new THREE.Matrix4();
/** Abre (1) ou fecha (0) as folhas dos portões da estação (duas InstancedMesh: quadro e vidro). */
export function setGates(content, open) {
  const G = content?.userData.metroGates;
  if (!G || G.open === open) return;
  G.open = open;
  let i = 0;
  for (const x of G.doors) for (const s of [-1, 1]) {
    _gm.makeTranslation(x + s * (LEAF_GATE / 2 + open * 0.6), G.floor, G.z);
    for (const m of G.meshes) m.setMatrixAt(i, _gm);
    i++;
  }
  for (const m of G.meshes) m.instanceMatrix.needsUpdate = true;
}

function mesh(parent, g, m, { shadow = true, receive = true } = {}) {
  const o = new THREE.Mesh(g, m);
  o.castShadow = shadow; o.receiveShadow = receive;
  parent.add(o);
  return o;
}

function buildStation(p) {
  const S = styleOf(p.style), L = stationLayout(p), { sd, end, inner, outer, far, dir, topX, x0, x1 } = L, floor = p.floor;
  const near = Math.max(L.near, outer), st = p.stair, dirty = !!S.stain;
  const key = 'metro-station:' + JSON.stringify([p.style, p.side, p.stair, p.walk, p.doors, p.floor]) + ':';
  const root = grp();
  const concrete = (add, k) => {
    const Z = z => z * sd;
    k.box(p.len, 0.24, p.w, S.plat, 0, floor - 0.24, Z(inner + p.w / 2));
    k.box(p.len, 0.06, 0.1, S.deck2, 0, floor - 0.06, Z(inner + 0.02));
    k.box(p.len, 0.09, 0.012, S.platEdge, 0, floor - 0.13, Z(inner - 0.004));
    // faixa amarela tátil
    k.box(p.len - 0.2, 0.008, 0.16, '#e5bd1c', 0, floor, Z(inner + 0.3));
    for (let x = -end + 0.3; x < end - 0.2; x += 0.28) k.box(0.1, 0.012, 0.1, '#c9a20e', x, floor, Z(inner + 0.3));
    for (let x = -end + 1.5; x < end; x += 1.5) k.box(0.02, 0.004, p.w - 0.5, S.deck2, x, floor, Z(inner + 0.45 + (p.w - 0.5) / 2));
    // viga de borda embaixo
    k.box(p.len, 0.3, 0.3, S.girder, 0, floor - 0.54, Z(outer - 0.2));
    // escada: degraus com espelho e piso, patamar e passarela
    for (let i = 0; i < st.n; i++) {
      const top = (i + 1) * st.rise, cx = x1 + dir * (i + 0.5) * st.tread;
      k.box(st.tread + 0.02, 0.09, st.w - 0.12, S.stair, cx, top - 0.09, Z(L.lat));
      k.box(0.05, st.rise, st.w - 0.12, S.deck2, cx - dir * (st.tread / 2 - 0.02), top - st.rise - 0.02, Z(L.lat));
      k.box(0.07, 0.008, st.w - 0.14, '#e5bd1c', cx - dir * (st.tread / 2 - 0.05), top, Z(L.lat));
    }
    const lx = Math.abs(topX - x0), mx = (topX + x0) / 2;
    k.box(lx, 0.24, st.w, S.stair, mx, floor - 0.24, Z(L.lat));
    if (p.walk) k.box(lx, 0.22, Math.abs(p.walk.z1 - p.walk.z0), S.plat, mx, floor - 0.22, (p.walk.z0 + p.walk.z1) / 2);
    // pé da escada e apoio do patamar
    k.box(0.9, 0.06, st.w + 0.1, S.deck2, x1 - dir * 0.45, 0, Z(L.lat));
    k.box(0.28, floor - 0.24, 0.28, S.girder, topX - dir * 0.18, 0, Z(far - 0.18));
    k.box(0.5, 0.2, 0.5, S.deck2, topX - dir * 0.18, 0, Z(far - 0.18));
  };
  const metal = (add, k) => {
    const Z = z => z * sd;
    const rail = (ax, az, bx, bz, y = floor, h = 1.05) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 1.4));
      for (let i = 0; i <= n; i++) k.cyl(0.022, 0.022, h, S.metal, ax + (bx - ax) * i / n, y, Z(az + (bz - az) * i / n), 6);
      k.rod([ax, y + h, Z(az)], [bx, y + h, Z(bz)], 0.032, S.metal, 8);
      k.rod([ax, y + h * 0.55, Z(az)], [bx, y + h * 0.55, Z(bz)], 0.014, S.metal, 6);
    };
    const lo = Math.min(x0, topX), hi = Math.max(x0, topX);
    if (lo > -end + 0.02) rail(-end, outer, lo, outer);
    if (hi < end - 0.02) rail(hi, outer, end, outer);
    rail(-end, inner + 0.12, -end, outer); rail(end, inner + 0.12, end, outer);
    if (p.walk) { rail(x0, outer, x0, near); rail(topX, outer, topX, near); }
    rail(topX, near, topX, far); rail(x0, far, topX, far);
    // corrimãos e longarinas da escada
    for (const z of [L.near + 0.03, far - 0.03]) {
      k.rod([x1, st.rise + 1.0, Z(z)], [x0, floor + 1.0, Z(z)], 0.035, S.metal, 8);
      k.rod([x1, st.rise + 0.55, Z(z)], [x0, floor + 0.55, Z(z)], 0.016, S.metal, 6);
      for (let i = 0; i <= st.n; i += 3) {
        const x = x1 + dir * i * st.tread, y = Math.max(st.rise, i * st.rise);
        k.cyl(0.022, 0.022, 1.0, S.metal, x, y, Z(z), 6);
      }
      add(temp(new THREE.BoxGeometry(Math.hypot(x0 - x1, floor), 0.24, 0.07)), S.girder, (x0 + x1) / 2, floor / 2 - 0.02, Z(z), 0, 0, Math.atan2(floor, x0 - x1) - (dir < 0 ? PI : 0));
    }
    // mãos-francesas: a plataforma fica em balanço sobre o viaduto
    for (let x = -end + 0.8; x <= end - 0.7; x += 3.7) {
      k.rod([x, SPEC.H + 0.05, Z(1.86)], [x, floor - 0.26, Z(outer - 0.25)], 0.075, S.girder, 8);
      k.box(0.16, 0.14, p.w - 0.4, S.girder, x, floor - 0.38, Z(inner + 0.3 + (p.w - 0.4) / 2));
    }
    // quadro fixo dos portões
    const gaps = p.doors.map(x => [x - p.doorW / 2, x + p.doorW / 2]).sort((a, b) => a[0] - b[0]);
    let at = -end;
    for (const [g0, g1] of [...gaps, [end, end]]) {
      if (g0 - at > 0.05) {
        k.box(g0 - at, 0.05, 0.06, S.metal, (at + g0) / 2, floor + GATE_H - 0.03, Z(inner + 0.06));
        k.box(g0 - at, 0.1, 0.06, S.metal, (at + g0) / 2, floor, Z(inner + 0.06));
      }
      for (const x of [at, g0]) k.box(0.07, GATE_H, 0.09, S.metal, x, floor, Z(inner + 0.06));
      at = g1;
    }
    // bancos
    for (const x of BENCH_X) {
      const z = outer - 0.42;
      for (let i = 0; i < 3; i++) k.box(1.8, 0.045, 0.1, i === 1 ? S.seatSide : S.seat, x, floor + 0.43, Z(z - 0.12 + i * 0.13));
      for (let i = 0; i < 2; i++) k.box(1.8, 0.11, 0.04, S.seat, x, floor + 0.6 + i * 0.16, Z(z + 0.22));
      for (const dx of [-0.8, 0, 0.8]) { k.box(0.06, 0.43, 0.36, S.trim, x + dx, floor, Z(z)); k.box(0.05, 0.46, 0.04, S.trim, x + dx, floor + 0.45, Z(z + 0.22)); }
    }
    // placas com o nome (quadro) e painel do próximo trem (caixa)
    for (const x of [-4.6, 5.6]) {
      for (const dx of [-1.2, 1.2]) k.cyl(0.03, 0.03, 2.5, S.metal, x + dx, floor, Z(outer - 0.14), 8);
      k.box(2.5, 0.52, 0.05, S.trim, x, floor + 1.9, Z(outer - 0.14));
    }
    k.cyl(0.035, 0.035, 2.75, S.metal, 1.0, floor, Z(outer - 0.5), 8);
    k.box(1.34, 0.52, 0.12, S.trim, 1.0, floor + 2.2, Z(outer - 0.5));
    // totem da rua, no pé da escada
    k.cyl(0.05, 0.05, 2.72, S.metal, x1 - dir * 0.5, 0, Z(far + 0.1), 8);
    k.box(1.7, 0.42, 0.07, S.trim, x1 - dir * 0.5, 2.72, Z(far + 0.1));
    // catracas (só visuais) nos lados da entrada
    for (const z of [L.near - 0.03, far + 0.03]) {
      k.box(0.55, 0.95, 0.16, S.metal, x1 - dir * 0.3, 0, Z(z));
      k.box(0.57, 0.06, 0.18, S.platEdge, x1 - dir * 0.3, 0.95, Z(z));
      const into = z < L.lat ? 1 : -1;
      for (const y of [0.78, 0.66]) k.rod([x1 - dir * 0.3, y, Z(z)], [x1 - dir * 0.3 + dir * 0.02, y - 0.04, Z(z + into * 0.34)], 0.022, S.rail, 6);
    }
  };
  mesh(root, bake(key + 's', (add, k) => { concrete(add, k); metal(add, k); }, dirty), vcol(0.7, 0.18, S.lift));
  // vidro dos painéis fixos
  const gaps = p.doors.map(x => [x - p.doorW / 2, x + p.doorW / 2]).sort((a, b) => a[0] - b[0]);
  const pane = bake(key + 'g', add => {
    let at = -end;
    for (const [g0, g1] of [...gaps, [end, end]]) {
      if (g0 - at > 0.1) add(temp(new THREE.BoxGeometry(g0 - at - 0.08, 0.98, 0.015)), '#bfe0ee', (at + g0) / 2, floor + 0.62, sd * (inner + 0.06));
      at = g1;
    }
  });
  mesh(root, pane, mat('metro-glass', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false })), { shadow: false });
  // folhas dos portões
  const frame = bake('metro-gate-frame:' + p.style, (add, k) => {
    for (const x of [-LEAF_GATE / 2 + 0.025, LEAF_GATE / 2 - 0.025]) k.box(0.045, GATE_H - 0.06, 0.04, S.platEdge, x, 0.02, 0);
    for (const y of [0.06, GATE_H - 0.09]) k.box(LEAF_GATE - 0.05, 0.05, 0.035, S.metal, 0, y, 0);
  });
  const leafPane = bake('metro-gate-pane', add => add(box3(LEAF_GATE - 0.08, GATE_H - 0.18, 0.012), '#bfe0ee', 0, GATE_H / 2, 0));
  const inst = (geo, m) => {
    const o = new THREE.InstancedMesh(geo, m, p.doors.length * 2);
    o.castShadow = false; o.receiveShadow = false;
    o.userData.noMerge = true; o.userData.shared = true;
    root.add(o);
    return o;
  };
  const gates = [
    inst(frame, mat('metro-gate-frame', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5 }))),
    inst(leafPane, mat('metro-gate-pane', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false }))),
  ];
  root.userData.metroGates = { meshes: gates, doors: p.doors, floor, z: sd * (inner + 0.105), open: -1 };
  setGates(root, 0);
  for (const o of gates) o.computeBoundingSphere();
  // cyber: filete de neon na borda da plataforma e no totem
  if (S.neon) {
    const neon = bake(key + 'n', (add, k) => {
      k.box(p.len, 0.07, 0.02, S.neon, 0, floor - 0.215, sd * (inner - 0.01));
      k.box(p.len, 0.06, 0.02, S.neon2, 0, floor - 0.51, sd * (outer - 0.03));
      for (const z of [L.near + 0.03, far - 0.03]) k.rod([x1, st.rise + 0.9, sd * z], [x0, floor + 0.9, sd * z], 0.014, S.neon, 6);
    });
    mesh(root, neon, hdrMat(4.5), { shadow: false, receive: false });
  }
  if (HAS_DOM) {
    // nome: duas faces viradas para a via e para a rua, mais o totem
    const boards = [];
    const face = (w, h, x, y, z, ry) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(ry); g.translate(x, y, z); boards.push(g); };
    const toTrack = sd > 0 ? PI : 0, toStreet = sd > 0 ? 0 : PI;
    for (const x of [-4.6, 5.6]) {
      face(2.4, 0.45, x, floor + 2.16, sd * (outer - 0.17), toTrack);
      face(2.4, 0.45, x, floor + 2.16, sd * (outer - 0.11), toStreet);
    }
    face(1.6, 0.32, x1 - dir * 0.5, 2.93, sd * (far + 0.14), toStreet);
    face(1.6, 0.32, x1 - dir * 0.5, 2.93, sd * (far + 0.06), toTrack);
    const g = mergeGeometries(boards, false);
    boards.forEach(b => b.dispose());
    const tex = signTexture(p.style, p.name);
    mesh(root, g, mat(`metro-sign:${p.style}:${p.name}`, () => new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.85, 0.85, 0.85) })), { shadow: false, receive: false });
    // painel do próximo trem (textura própria: o mods/metro.js redesenha quando o texto muda)
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 96;
    drawBoard(canvas, ['Próximo trem', '--:--'], '#05080c', '#ffc23a');
    const pt = new THREE.CanvasTexture(canvas);
    pt.colorSpace = THREE.SRGBColorSpace;
    const pg = new THREE.PlaneGeometry(1.26, 0.45), back = new THREE.PlaneGeometry(1.26, 0.45);
    pg.rotateY(toTrack); pg.translate(1.0, floor + 2.46, sd * (outer - 0.57));
    back.rotateY(toStreet); back.translate(1.0, floor + 2.46, sd * (outer - 0.43));
    const both = mergeGeometries([pg, back], false);
    pg.dispose(); back.dispose();
    const panel = mesh(root, both, new THREE.MeshBasicMaterial({ map: pt }), { shadow: false, receive: false });
    panel.name = 'metro-panel'; panel.userData.noMerge = true;
    root.userData.metroPanel = { canvas, tex: pt, text: '' };
  }
  return root;
}

// ------------------------------------------------------------------ cobertura
function buildCover(p) {
  const S = styleOf(p.style), sd = p.side, floor = p.floor, outer = p.edge + p.w, dirty = !!S.stain, y = floor + p.h;
  const key = 'metro-cover:' + JSON.stringify([p.style, p.side, p.len, floor]) + ':';
  const root = grp();
  const roof = bake(key + 'r', (add, k) => {
    // água curva: da borda da via (mais alta) até além dos apoios
    const top = [[1.2, 0.34], [2.0, 0.5], [3.0, 0.55], [4.0, 0.42], [4.95, 0.12]];
    const prof = [...top.map(([z, dy]) => [z, y + dy - 0.1]), ...top.slice().reverse().map(([z, dy]) => [z, y + dy])];
    const oriented = sd > 0 ? prof : prof.map(([z, yy]) => [-z, yy]).reverse();
    add(sweep(oriented, straight(-p.len / 2 - 0.3, p.len / 2 + 0.3)), S.roofTop);
    k.box(p.len + 0.6, 0.14, 0.06, S.roofEdge, 0, y + 0.2, sd * 1.18);
    k.box(p.len + 0.6, 0.14, 0.06, S.roofEdge, 0, y - 0.02, sd * 4.97);
    for (const x of POSTS_X) {
      k.cyl(0.06, 0.07, p.h + 0.3, S.metal, x, floor, sd * (outer - 0.12), 10);
      k.rod([x, y - 0.55, sd * (outer - 0.12)], [x, y + 0.34, sd * 1.5], 0.05, S.metal, 8);
      k.rod([x, y - 0.5, sd * (outer - 0.12)], [x, y + 0.05, sd * 4.8], 0.04, S.metal, 8);
    }
    for (const z of [1.5, 3.0, outer - 0.12]) k.box(p.len + 0.2, 0.08, 0.08, S.metal, 0, y + (z === 1.5 ? 0.24 : z === 3.0 ? 0.36 : 0.2), sd * z);
  }, dirty);
  mesh(root, roof, vcol(0.6, 0.3));
  if (p.style !== 'fantasma') {
    const lamps = bake(key + 'l', (add, k) => {
      for (let x = -p.len / 2 + 1.4; x < p.len / 2 - 1; x += 3.1) k.box(1.3, 0.04, 0.16, S.lamp, x, y + 0.3, sd * 3.0);
      if (S.neon) { k.box(p.len + 0.6, 0.08, 0.025, S.neon2, 0, y + 0.12, sd * 1.14); k.box(p.len + 0.6, 0.08, 0.025, S.neon, 0, y - 0.085, sd * 5.0); }
    });
    mesh(root, lamps, hdrMat(S.neon ? 4.2 : 2.6), { shadow: false, receive: false });
  }
  return root;
}

// ------------------------------------------------------------------ viaduto
/** Trechos sem guarda-corpo (onde há estação): a plataforma fica em balanço por cima. Devolve s → lado (±1) ou 0. */
function stationGaps(p, pos) {
  const ents = globalThis.vtt?.store?.scene?.entities;
  if (!ents) return null;
  const line = { path: p.path, loop: false }, m = {};
  poseAt(line, pieceLength(p.path[0]) / 2, m);
  for (const e of linesOf(ents)) {
    const L = e.metro.line, near = nearestS(L, m.x + pos[0], m.z + pos[2]);
    if (near.d > 1) continue;
    const q = {};
    return s => {
      poseAt(line, s, q);
      const n = nearestS(L, q.x + pos[0], q.z + pos[2]);
      for (const st of L.st) {
        let d = Math.abs(n.s - st.s);
        if (L.loop) d = Math.min(d, L.len - d);
        if (d <= SPEC.PLAT_LEN / 2 + 0.6) return st.side;
      }
      return 0;
    };
  }
  return null;
}
/** Quadros do trecho entre s0 e s1. */
function framesOf(path, s0, s1) {
  const line = { path, loop: false }, arc = path[0][0] === 'a', n = arc ? Math.max(1, Math.ceil((s1 - s0) / 1.1)) : 1, out = [];
  for (let i = 0; i <= n; i++) out.push(poseAt(line, s0 + (s1 - s0) * i / n, {}));
  return out;
}
/** Intervalos [s0, s1] do trecho com guarda-corpo no lado `side`. */
function railRanges(len, gaps, side) {
  if (!gaps) return [];
  const out = [];
  let from = null;
  const step = 0.5, n = Math.ceil(len / step);
  for (let i = 0; i <= n; i++) {
    const s = Math.min(len, i * step), open = gaps(s) === side;
    if (!open && from === null) from = s;
    if ((open || i === n) && from !== null) { if (s - from > 0.3) out.push([from, s]); from = null; }
  }
  return out;
}

function buildDeck(p, ctx) {
  const S = styleOf(p.style), h = p.h, floor = p.y, dirty = !!S.stain, len = pieceLength(p.path[0]);
  const pos = ctx?.entity?.position || [0, 0, 0];
  const gaps = stationGaps(p, pos);
  const rails = { [-1]: railRanges(len, gaps, -1), [1]: railRanges(len, gaps, 1) };
  const key = 'metro-deck:' + JSON.stringify([p, rails]) + ':';
  const root = grp();
  const all = framesOf(p.path, 0, len), line = { path: p.path, loop: false };
  const concrete = (add, k) => {
    add(sweep(rectP(-1.76, 1.76, h, h + 0.22), all), S.deck);
    for (const sd of [-1, 1]) {
      add(sweep(rectP(sd > 0 ? 1.74 : -1.9, sd > 0 ? 1.9 : -1.74, h - 0.06, h + 0.68), all), S.deck);
      add(sweep(rectP(sd > 0 ? 1.72 : -1.94, sd > 0 ? 1.94 : -1.72, h + 0.68, h + 0.74), all), S.deck2);
      add(sweep(rectP(sd > 0 ? 0.8 : -1.15, sd > 0 ? 1.15 : -0.8, h - 0.34, h), all), S.girder);
    }
    // pilares com travessa em cima
    for (const [x, z, yaw] of p.pillars) {
      k.cyl(0.27, 0.3, h - 0.7, S.deck, x, 0, z, 12);
      k.cyl(0.33, 0.33, 0.34, S.deck2, x, 0, z, 12);
      add(sweep([[-0.45, h - 0.82], [0.45, h - 0.82], [1.4, h - 0.5], [1.4, h - 0.32], [-1.4, h - 0.32], [-1.4, h - 0.5]],
        [{ x: x - Math.cos(yaw) * 0.26, z: z + Math.sin(yaw) * 0.26, dx: Math.cos(yaw), dz: -Math.sin(yaw) }, { x: x + Math.cos(yaw) * 0.26, z: z - Math.sin(yaw) * 0.26, dx: Math.cos(yaw), dz: -Math.sin(yaw) }]), S.deck2);
    }
  };
  const metal = (add, k) => {
    for (const sd of [-1, 1]) {
      add(sweep(rectP(sd * 0.72 - 0.035, sd * 0.72 + 0.035, h + 0.27, h + 0.35), all), S.rail);
      for (const [s0, s1] of rails[sd]) {
        const fr = framesOf(p.path, s0, s1);
        add(sweep(rectP(sd * 1.82 - 0.028, sd * 1.82 + 0.028, floor + 0.36, floor + 0.41), fr), S.metal);
        add(sweep(rectP(sd * 1.82 - 0.012, sd * 1.82 + 0.012, floor + 0.04, floor + 0.07), fr), S.metal);
        for (let s = s0; s <= s1; s += 1.8) {
          const q = poseAt(line, s, {});
          k.cyl(0.022, 0.022, floor + 0.4 - (h + 0.74), S.metal, q.x - q.dz * sd * 1.82, h + 0.74, q.z + q.dx * sd * 1.82, 6);
        }
      }
    }
    // terceiro trilho e dormentes
    add(sweep(rectP(1.2, 1.27, h + 0.27, h + 0.32), all), S.under);
    for (let s = 0.3; s < len; s += 0.66) {
      const q = poseAt(line, s, {});
      k.box(0.22, 0.06, 2.1, S.under, q.x, h + 0.21, q.z, Math.atan2(-q.dz, q.dx));
    }
  };
  // concreto, trilhos e guarda-corpo numa malha só: um desenho por trecho (mais o da sombra)
  mesh(root, bake(key + 's', (add, k) => { concrete(add, k); metal(add, k); }, dirty), vcol(0.72, 0.15));
  if (S.neon) {
    const neon = bake(key + 'n', (add, k) => {
      for (const sd of [-1, 1]) add(sweep(rectP(sd > 0 ? 1.9 : -1.93, sd > 0 ? 1.93 : -1.9, h + 0.14, h + 0.2), all), S.neon);
      for (const [x, z] of p.pillars) k.torus(0.31, 0.022, S.neon2, x, 3.4, z);
    });
    mesh(root, neon, hdrMat(3), { shadow: false, receive: false });
  }
  root.userData.metroRails = rails;
  return root;
}

/** Segmentos do viaduto: pilares (do chão) e guarda-corpo (só fora das estações). Coordenadas locais da peça. */
export function deckLocalSegments(p, rails) {
  const out = [];
  for (const [x, z, yaw] of p.pillars) {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [x + u * c + v * s, z - u * s + v * c], h = 0.29;
    const q = [P(-h, -h), P(h, -h), P(h, h), P(-h, h)];
    for (let i = 0; i < 4; i++) out.push({ a: q[i], b: q[(i + 1) % 4], bottom: 0, top: p.h - 0.4 });
  }
  if (rails) for (const sd of [-1, 1]) for (const [s0, s1] of rails[sd]) {
    const fr = framesOf(p.path, s0, s1), at = f => [f.x - f.dz * sd * 1.82, f.z + f.dx * sd * 1.82];
    for (let i = 0; i + 1 < fr.length; i++) out.push({ a: at(fr[i]), b: at(fr[i + 1]), bottom: p.y - 0.3, top: p.y + 0.4 });
  }
  return out;
}

/** Local da peça → mundo. */
function toWorldSegs(e, root, list) {
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.elements, y0 = m[13];
  const P = ([x, z]) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]];
  return list.map(s => ({ id: e.id, a: P(s.a), b: P(s.b), bottom: y0 + s.bottom, top: y0 + s.top, thickness: 0, move: true, vision: false, light: false, sound: false,
    ...(s.gate !== undefined ? { dyn: true, gate: { st: e.params.st, k: s.gate } } : {}) }));
}

const DEFS = {
  'metro-line': { label: 'Linha do metrô', icon: '🚇', build: () => grp() },
  'metro-deck': {
    label: 'Viaduto do metrô', icon: '🚇', build: (p, ctx) => buildDeck(p, ctx),
    segments: (e, root) => toWorldSegs(e, root, deckLocalSegments(e.params, root.children[0]?.userData.metroRails)),
  },
  'metro-station': { label: 'Estação do metrô', icon: '🚉', build: p => buildStation(p), segments: (e, root) => toWorldSegs(e, root, stationLocalSegments(e.params)) },
  'metro-cover': { label: 'Cobertura da estação', icon: '🚉', build: p => buildCover(p) },
};
for (const [id, d] of Object.entries(DEFS)) {
  const def = { category: 'Metrô', collider: 'none', hidden: true, ...d };
  registerPrimitive(id, def);
  registerPrimitive('pack:' + id, def);
}
