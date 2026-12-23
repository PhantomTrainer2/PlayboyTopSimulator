// Pacote de assets procedurais (sem arquivos): Moderno, Medieval, Natureza, Terror, Masmorra.
// Cada asset é registrado como primitiva "pack:<id>" (ver engine/primitives.js).
// Escala real em metros, origem no centro da base (y = 0 no chão), frente para +Z.
// Geometrias e materiais ficam em cache e marcados com userData.shared = true.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive } from './primitives.js';
import { surfaceMaterial } from './proceduralTextures.js';
import { registerPack2 } from './assetPack2.js';
import { droppedSackView } from '../inventory/groundView.js'; // V8 (2.4b)
import { PLANT_SWAY, windSwayMaterial } from './wind.js';
import { buildShrub } from './nature.js';
import { signFont } from './signFonts.js';
import { buildStatue } from './assetStatues.js'; // V7 (W2c, 24): estátuas modeladas
import { buildStall } from './assetStalls.js'; // V7 (W2c, 16): feirinhas (barraca de feira)
// V5 (93): lareiras/fogueiras novas (registra 'pack:fireplace'…) e o acende/apaga das brasas
import { fireToggle as emberToggle } from '../build/assetsFire.js';
import * as K from '../build/plantKit.js'; // V9 (4.1, P5a): plantas de verdade no lugar de primitivas
import { SPECIES, SPECIES_INDEX, bakeFlower } from '../build/floraArchetypes.js'; // V9 (4.1)

const PI = Math.PI;
const GEO = new Map();
const MATS = new Map();
const TEX = new Map();

// ------------------------------------------------------------------ cache e utilidades
function share(o) { o.userData.shared = true; return o; }
function geo(key, make) { let g = GEO.get(key); if (!g) { g = share(make()); GEO.set(key, g); } return g; }
function mat(key, make) { let m = MATS.get(key); if (!m) { m = share(make()); MATS.set(key, m); } return m; }

const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt, rb, h, s = 16, open = false) => geo(`c${rt},${rb},${h},${s},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, s, 1, open));
const sph = (r, ws = 16, hs = 12) => geo(`s${r},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
const tor = (r, t, rs = 8, ts = 24, arc = PI * 2) => geo(`t${r},${t},${rs},${ts},${arc}`, () => new THREE.TorusGeometry(r, t, rs, ts, arc));
const cone = (r, h, s = 16) => geo(`k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
const plane = (w, h) => geo(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h));
const lathe = (key, pts, s = 24) => geo('l' + key, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), s));
const capsule = (r, len, cs = 6, rs = 12) => geo(`cap${r},${len}`, () => new THREE.CapsuleGeometry(r, len, cs, rs));

/** Perfil 2D (x, y) extrudado em Z, centralizado. */
function ext(key, pts, depth, bevel = 0.02, curve = 6) {
  return geo(`e${key},${depth},${bevel}`, () => {
    const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: curve });
    g.translate(0, 0, -depth / 2);
    g.computeVertexNormals();
    return g;
  });
}
/** Tubo por pontos de controle. */
function tube(key, pts, r, seg = 24, rs = 8) {
  return geo('tb' + key, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, rs, false));
}

const std = (color, rough = 0.7, metal = 0, extra = null) => mat(`std${color},${rough},${metal},${extra ? JSON.stringify(extra) : ''}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(extra || {}) }));
const glow = (color, intensity = 3, base = '#111111') => mat(`glow${color},${intensity},${base}`, () => new THREE.MeshStandardMaterial({ color: base, emissive: new THREE.Color(color), emissiveIntensity: intensity, roughness: 0.6 }));
const surf = (id, rx = 1, ry = 1, color = null) => mat(`surf${id},${rx},${ry},${color}`, () => surfaceMaterial(id, { repeat: [rx, ry], color }));
const vcol = (rough = 0.7, metal = 0) => mat(`vcol${rough},${metal}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal }));

const M = {
  wood: () => surf('wood', 1, 1),
  woodDark: () => surf('wood', 1, 1, '#7d5f45'),
  woodLight: () => surf('planks', 1, 1, '#ffe6c8'),
  metal: () => std('#8d939b', 0.35, 0.85),
  steel: () => std('#b9bec5', 0.3, 0.9),
  iron: () => std('#34373c', 0.6, 0.8),
  rust: () => surf('rusty-metal', 1, 1),
  gold: () => std('#d8a93c', 0.28, 1),
  chrome: () => std('#e6e9ee', 0.12, 1),
  rubber: () => std('#161616', 0.92, 0),
  plastic: c => std(c, 0.5, 0),
  dark: () => std('#1e1f22', 0.55, 0),
  white: () => std('#ecebe6', 0.45, 0),
  ceramic: () => std('#f5f5f2', 0.12, 0),
  glass: () => std('#1b2733', 0.05, 0.4),
  stone: () => surf('stone', 1, 1),
  stoneSmooth: () => surf('concrete', 1, 1, '#c9c4bb'),
  rock: () => surf('rock', 1, 1),
  marble: () => surf('marble', 1, 1),
  fabric: c => std(c, 0.95, 0),
  leaf: c => std(c, 0.85, 0),
  bone: () => std('#e3dccb', 0.7, 0),
};

/** Cria mesh com sombra e adiciona ao pai. */
function P(parent, g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  if (sx !== 1 || sy !== 1 || sz !== 1) o.scale.set(sx, sy, sz);
  o.castShadow = true;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
/** Caixa com a base em y0. */
function B(parent, w, h, d, m, x, y0, z, ry = 0) { return P(parent, box(w, h, d), m, x, y0 + h / 2, z, 0, ry); }
/** Cilindro vertical com a base em y0. */
function C(parent, rt, rb, h, m, x, y0, z, s = 16) { return P(parent, cyl(rt, rb, h, s), m, x, y0 + h / 2, z); }
/** Cilindro (haste) entre dois pontos. */
function rod(parent, a, b, r, m, s = 8) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const o = P(parent, cyl(r, r, 1, s), m);
  o.scale.set(1, len, 1);
  o.position.copy(va).add(vb).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
  return o;
}
function grp() { return new THREE.Group(); }
/** Grupo interno girado: constrói com a frente em +X e vira para +Z. */
function forwardX(root) { const g = grp(); g.rotation.y = -PI / 2; root.add(g); return g; }

function rng(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Geometria única com cores por vértice (muitas peças pequenas = 1 draw call). */
function colored(key, fill) {
  return geo('mc' + key, () => {
    const list = [];
    const add = (g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
      const gg = g.index ? g.toNonIndexed() : g.clone();
      gg.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
      const c = new THREE.Color(color);
      const n = gg.attributes.position.count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      gg.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) gg.deleteAttribute(k);
      if (!gg.attributes.uv) gg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      list.push(gg);
    };
    fill(add);
    const merged = mergeGeometries(list, false);
    list.forEach(g => g.dispose());
    return merged;
  });
}

// ruído 3D de valor (para rochas e folhagens)
function hash3(x, y, z, seed) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1442695041) + Math.imul(seed | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise3(x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = t => t * t * (3 - 2 * t);
  const fx = s(x - xi), fy = s(y - yi), fz = s(z - zi);
  const l = (a, b, t) => a + (b - a) * t;
  const h = (i, j, k) => hash3(xi + i, yi + j, zi + k, seed);
  return l(l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy), l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
}
/** Bloco irregular (rocha/folhagem) facetado. */
function blob(seed, detail = 2, rough = 0.35, flatBottom = true) {
  return geo(`blob${seed},${detail},${rough},${flatBottom}`, () => {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const p = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = noise3(v.x * 1.7 + 10, v.y * 1.7, v.z * 1.7, seed) * 0.65 + noise3(v.x * 3.8, v.y * 3.8 + 5, v.z * 3.8, seed + 7) * 0.35;
      v.multiplyScalar(1 + (n - 0.5) * rough * 2);
      if (flatBottom && v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.25;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
}

/** Textura de canvas compartilhada. */
function ctex(key, w, h, draw, srgb = true) {
  let t = TEX.get(key);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    t.userData.shared = true;
    TEX.set(key, t);
  }
  return t;
}
/** Plano decalque no chão (ou parede) com textura transparente. */
function decal(parent, key, w, d, draw, { emissive = null, intensity = 1.5, y = 0.012, vertical = false, roughness = 0.9 } = {}) {
  const tex = ctex('decal' + key, 512, 512, draw);
  const m = mat('decal' + key, () => new THREE.MeshStandardMaterial({
    map: tex, transparent: true, depthWrite: false, roughness,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    emissive: emissive ? new THREE.Color(emissive) : new THREE.Color(0), emissiveMap: emissive ? tex : null, emissiveIntensity: emissive ? intensity : 0,
  }));
  const g = geo(`decalplane${w},${d},${vertical}`, () => { const pg = new THREE.PlaneGeometry(w, d); if (!vertical) pg.rotateX(-PI / 2); return pg; });
  const o = P(parent, g, m, 0, y, 0);
  o.castShadow = false;
  o.renderOrder = 1;
  o.userData.noAO = true;
  return o;
}

// ------------------------------------------------------------------ peças reutilizáveis
function wheel(parent, x, y, z, r = 0.34, w = 0.24, rimMat = M.chrome()) {
  P(parent, cyl(r, r, w, 22), M.rubber(), x, y, z, PI / 2);
  P(parent, cyl(r * 0.62, r * 0.62, w + 0.02, 14), rimMat, x, y, z, PI / 2);
  P(parent, cyl(r * 0.18, r * 0.18, w + 0.04, 10), M.dark(), x, y, z, PI / 2);
}
/** 4 pernas sob um tampo w×d. */
function legs4(parent, w, d, h, r, m, inset = 0.06, square = false) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (w / 2 - inset), z = sz * (d / 2 - inset);
    if (square) B(parent, r * 2, h, r * 2, m, x, 0, z);
    else C(parent, r, r * 0.8, h, m, x, 0, z, 8);
  }
}
function cushion(parent, w, h, d, m, x, y, z, rx = 0) {
  const g = geo(`cush${w},${h},${d}`, () => {
    const s = new THREE.Shape();
    const r = Math.min(h, d) * 0.35, hw = w / 2, hd = d / 2;
    s.moveTo(-hw + r, -hd); s.lineTo(hw - r, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + r); s.lineTo(hw, hd - r);
    s.quadraticCurveTo(hw, hd, hw - r, hd); s.lineTo(-hw + r, hd); s.quadraticCurveTo(-hw, hd, -hw, hd - r); s.lineTo(-hw, -hd + r); s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
    // V6 (19): chanfro de 2 cm com 2 faixas em vez de 3 (316 → 236 triângulos por almofada; sofá, poltrona, camas, cadeira)
    const e = new THREE.ExtrudeGeometry(s, { depth: h - 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 4 });
    e.rotateX(-PI / 2); e.translate(0, -(h - 0.04) / 2, 0);
    return e;
  });
  return P(parent, g, m, x, y, z, rx);
}
// V6 (19): o "miolo" da chama (esfera de 1,6 cm) ficava inteiro DENTRO da chama de fora (opaca) — nunca aparecia e custava
// 36 triângulos por vela/tocha/lustre; saiu.
function flame(parent, x, y, z, s = 1) {
  P(parent, sph(0.03 * s, 8, 6), glow('#ffb347', 6, '#ffaa33'), x, y + 0.03 * s, z, 0, 0, 0, 1, 1.8, 1);
}
/** V6 (19): caixa sem algumas faces (índices do BoxGeometry: 0 +x, 1 −x, 2 +y, 3 −y, 4 +z, 5 −z) — para faces que
 *  nunca aparecem (fundo apoiado na prateleira, costas contra o fundo do móvel). Devolve geometria não indexada. */
function trimBox(w, h, d, skip) {
  const b = new THREE.BoxGeometry(w, h, d), g = b.toNonIndexed(); b.dispose();
  const keep = [0, 1, 2, 3, 4, 5].filter(f => !skip.includes(f));
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k], n = a.itemSize, out = new Float32Array(keep.length * 6 * n);
    keep.forEach((f, i) => out.set(a.array.subarray(f * 6 * n, (f + 1) * 6 * n), i * 6 * n));
    g.setAttribute(k, new THREE.BufferAttribute(out, n));
  }
  g.clearGroups();
  return g;
}
/** V6 (19): aro de barril — só a parte de FORA do tubo do antigo toro (6 lados): a de dentro ficava enterrada no corpo.
 *  Mesmos vértices visíveis (−120°…120°), com s segmentos = os do corpo (o aro acompanha as faces do barril). */
const hoop = (r, t, s) => lathe(`hoop${r},${t},${s}`, [-120, -60, 0, 60, 120].map(a => [r + t * Math.cos(a * PI / 180), t * Math.sin(a * PI / 180)]), s);
function candleAt(parent, x, y, z, h = 0.18, r = 0.025) {
  C(parent, r, r, h, std('#efe6d2', 0.6), x, y, z, 10);
  flame(parent, x, y + h, z);
}
function books(parent, key, w, h, d, x, y, z, seed) {
  const g = colored(`books${key},${w},${h},${d},${seed}`, add => {
    const r = rng(seed);
    const palette = ['#7a1f1f', '#1f3b7a', '#2f5d2f', '#6b4a1f', '#4a2f5d', '#8c7a3a', '#3a3a3a', '#a04a2a', '#2a6a6a'];
    let cx = -w / 2;
    while (cx < w / 2 - 0.03) {
      const bw = 0.025 + r() * 0.04;
      const bh = h * (0.7 + r() * 0.3);
      const tilt = r() < 0.08 ? 0.25 : 0;
      // V6 (19): livro em pé sem o fundo (apoiado na prateleira) e sem as costas (viradas para o fundo da estante)
      add(tilt ? new THREE.BoxGeometry(bw, bh, d * (0.8 + r() * 0.2)) : trimBox(bw, bh, d * (0.8 + r() * 0.2), [3, 5]), palette[Math.floor(r() * palette.length)], cx + bw / 2, bh / 2, 0, 0, 0, tilt);
      cx += bw + 0.003;
      if (r() < 0.07) cx += 0.08;
    }
  });
  return P(parent, g, vcol(0.8), x, y, z);
}

// ------------------------------------------------------------------ veículos
function carBody(root, p, { wreck = false, police = false } = {}) {
  const inner = forwardX(root);
  const W = 1.76;
  const paint = wreck ? M.rust() : std(police ? '#f2f2f2' : p.color, 0.3, 0.55);
  P(inner, ext('car-low', [[-2.15, 0.3], [2.1, 0.3], [2.18, 0.45], [2.16, 0.72], [1.2, 0.88], [-1.65, 0.92], [-2.12, 0.86], [-2.2, 0.55]], W - 0.06, 0.03), paint);
  const glass = wreck ? M.dark() : M.glass();
  const roofY = wreck ? -0.18 : 0;
  P(inner, ext('car-glass' + wreck, [[1.15, 0.86], [0.52, 1.34 + roofY], [-0.95, 1.36 + roofY], [-1.6, 0.9]], W - 0.24, 0.0), glass);
  P(inner, ext('car-roof' + wreck, [[0.58, 1.31 + roofY], [0.52, 1.39 + roofY], [-0.98, 1.41 + roofY], [-0.93, 1.33 + roofY]], W - 0.2, 0.01), paint);
  P(inner, box(0.07, 0.46 + roofY, W - 0.18), paint, -0.22, 1.12 + roofY / 2, 0);
  if (police) {
    P(inner, box(1.8, 0.3, W + 0.005), M.dark(), 0, 0.62, 0);
    P(inner, box(0.25, 0.1, 1.1), M.dark(), -0.2, 1.47, 0);
    P(inner, box(0.22, 0.09, 0.45), glow('#ff2030', 5, '#661010'), -0.2, 1.53, 0.28);
    P(inner, box(0.22, 0.09, 0.45), glow('#2050ff', 5, '#101066'), -0.2, 1.53, -0.28);
  }
  // para-choques, grade, faróis e lanternas
  P(inner, box(0.16, 0.17, W + 0.02), M.dark(), 2.17, 0.42, 0);
  P(inner, box(0.16, 0.17, W + 0.02), M.dark(), -2.22, 0.42, 0);
  P(inner, box(0.04, 0.16, 0.9), M.dark(), 2.18, 0.63, 0);
  if (!wreck) {
    for (const s of [-1, 1]) {
      P(inner, box(0.05, 0.11, 0.32), glow('#fff4d6', 2.5, '#d8d0c0'), 2.16, 0.66, s * 0.62);
      P(inner, box(0.05, 0.11, 0.3), glow('#ff2a1a', 2, '#5a0f0a'), -2.2, 0.7, s * 0.66);
      P(inner, box(0.12, 0.08, 0.06), paint, 0.6, 1.0, s * (W / 2 + 0.03));
    }
  }
  const pos = [[1.35, 0.8], [1.35, -0.8], [-1.35, 0.8], [-1.35, -0.8]];
  pos.forEach(([x, z], i) => { if (!(wreck && i === 0)) wheel(inner, x, 0.34 - (wreck && i === 1 ? 0.08 : 0), z * (W / 2 - 0.08) / 0.8, 0.34, 0.24, wreck ? M.rust() : M.chrome()); });
  if (wreck) { inner.rotation.z = 0.04; inner.position.y = -0.02; }
  return inner;
}

function vanBody(root, p) {
  const inner = forwardX(root);
  const W = 1.95;
  const paint = std(p.color, 0.35, 0.4);
  P(inner, ext('van-body', [[-2.45, 0.32], [2.35, 0.32], [2.48, 0.5], [2.45, 0.98], [1.75, 1.18], [1.42, 2.0], [-2.45, 2.02]], W - 0.06, 0.04), paint);
  P(inner, box(0.03, 0.72, W - 0.3), M.glass(), 1.62, 1.6, 0, 0, 0, 0.38);
  P(inner, box(0.55, 0.45, W + 0.012), M.glass(), 1.2, 1.55, 0);
  P(inner, box(0.16, 0.18, W + 0.02), M.dark(), 2.47, 0.42, 0);
  P(inner, box(0.16, 0.18, W + 0.02), M.dark(), -2.5, 0.42, 0);
  for (const s of [-1, 1]) {
    P(inner, box(0.05, 0.13, 0.3), glow('#fff4d6', 2.5, '#d8d0c0'), 2.45, 0.72, s * 0.7);
    P(inner, box(0.05, 0.25, 0.14), glow('#ff2a1a', 2, '#5a0f0a'), -2.47, 0.9, s * 0.8);
  }
  for (const [x, z] of [[1.55, 1], [1.55, -1], [-1.6, 1], [-1.6, -1]]) wheel(inner, x, 0.36, z * (W / 2 - 0.1), 0.36, 0.26);
}

function pickupBody(root, p) {
  const inner = forwardX(root);
  const W = 1.85;
  const paint = std(p.color, 0.35, 0.5);
  P(inner, ext('pk-low', [[-2.6, 0.45], [2.4, 0.45], [2.5, 0.6], [2.48, 0.95], [1.4, 1.08], [-2.6, 1.08]], W - 0.06, 0.03), paint);
  P(inner, ext('pk-cab', [[1.38, 1.05], [0.75, 1.62], [-0.55, 1.65], [-0.62, 1.05]], W - 0.24, 0), M.glass());
  P(inner, ext('pk-roof', [[0.8, 1.6], [0.74, 1.68], [-0.58, 1.7], [-0.6, 1.6]], W - 0.2, 0.01), paint);
  P(inner, box(0.08, 0.6, W - 0.1), paint, -0.66, 1.34, 0);
  // caçamba
  P(inner, box(1.85, 0.42, 0.06), paint, -1.62, 1.29, W / 2 - 0.05);
  P(inner, box(1.85, 0.42, 0.06), paint, -1.62, 1.29, -(W / 2 - 0.05));
  P(inner, box(0.06, 0.42, W - 0.06), paint, -2.57, 1.29, 0);
  P(inner, box(0.17, 0.18, W + 0.02), M.chrome(), 2.5, 0.55, 0);
  for (const s of [-1, 1]) P(inner, box(0.05, 0.13, 0.3), glow('#fff4d6', 2.5, '#d8d0c0'), 2.48, 0.8, s * 0.65);
  for (const [x, z] of [[1.6, 1], [1.6, -1], [-1.7, 1], [-1.7, -1]]) wheel(inner, x, 0.42, z * (W / 2 - 0.1), 0.42, 0.3);
}

function motorcycle(root, p) {
  const inner = forwardX(root);
  const paint = std(p.color, 0.3, 0.6);
  for (const x of [0.72, -0.72]) {
    P(inner, tor(0.31, 0.07, 10, 24), M.rubber(), x, 0.33, 0);
    P(inner, cyl(0.2, 0.2, 0.04, 16), M.chrome(), x, 0.33, 0, PI / 2);
  }
  rod(inner, [-0.72, 0.33, 0], [-0.1, 0.55, 0], 0.035, M.chrome());
  rod(inner, [0.72, 0.33, 0], [0.5, 1.0, 0], 0.035, M.chrome());
  P(inner, ext('moto-tank', [[0.45, 0.62], [0.55, 0.92], [0.1, 0.98], [-0.2, 0.8], [-0.1, 0.6]], 0.3, 0.04), paint);
  P(inner, box(0.55, 0.08, 0.28), M.dark(), -0.4, 0.86, 0);
  P(inner, box(0.4, 0.28, 0.25), M.iron(), 0.05, 0.5, 0);
  rod(inner, [0.5, 1.02, -0.35], [0.5, 1.02, 0.35], 0.02, M.chrome());
  P(inner, sph(0.09, 10, 8), glow('#fff4d6', 2, '#ddd'), 0.6, 0.92, 0);
  rod(inner, [-0.4, 0.45, 0.14], [-0.95, 0.5, 0.14], 0.035, M.chrome());
}

function bicycle(root, p) {
  const inner = forwardX(root);
  const paint = std(p.color, 0.4, 0.5);
  for (const x of [0.55, -0.55]) {
    P(inner, tor(0.34, 0.02, 6, 32), M.rubber(), x, 0.35, 0);
    P(inner, tor(0.32, 0.008, 4, 32), M.chrome(), x, 0.35, 0);
  }
  rod(inner, [-0.55, 0.35, 0], [-0.05, 0.35, 0], 0.017, paint);
  rod(inner, [-0.05, 0.35, 0], [-0.15, 0.85, 0], 0.02, paint);
  rod(inner, [-0.55, 0.35, 0], [-0.15, 0.8, 0], 0.017, paint);
  rod(inner, [-0.15, 0.8, 0], [0.42, 0.85, 0], 0.02, paint);
  rod(inner, [-0.05, 0.35, 0], [0.42, 0.82, 0], 0.022, paint);
  rod(inner, [0.55, 0.35, 0], [0.42, 0.98, 0], 0.017, M.chrome());
  rod(inner, [0.42, 0.98, -0.25], [0.42, 0.98, 0.25], 0.015, M.chrome());
  P(inner, box(0.22, 0.04, 0.1), M.dark(), -0.17, 0.88, 0);
}

// ------------------------------------------------------------------ decalques (desenhos)
const drawRitual = (c, w, h) => {
  c.clearRect(0, 0, w, h);
  c.strokeStyle = 'rgba(200,20,30,0.95)'; c.lineWidth = 9;
  c.beginPath(); c.arc(w / 2, h / 2, w * 0.46, 0, PI * 2); c.stroke();
  c.lineWidth = 5; c.beginPath(); c.arc(w / 2, h / 2, w * 0.39, 0, PI * 2); c.stroke();
  c.lineWidth = 7; c.beginPath();
  for (let i = 0; i <= 5; i++) { const a = -PI / 2 + i * (4 * PI / 5); const x = w / 2 + Math.cos(a) * w * 0.38, y = h / 2 + Math.sin(a) * h * 0.38; i ? c.lineTo(x, y) : c.moveTo(x, y); }
  c.stroke();
  c.fillStyle = 'rgba(220,30,40,0.95)'; c.font = 'bold 34px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  const runes = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒ';
  for (let i = 0; i < 18; i++) { const a = i / 18 * PI * 2; c.save(); c.translate(w / 2 + Math.cos(a) * w * 0.425, h / 2 + Math.sin(a) * h * 0.425); c.rotate(a + PI / 2); c.fillText(runes[i % runes.length], 0, 0); c.restore(); }
};
const drawBlood = seed => (c, w, h) => {
  const r = rng(seed);
  c.clearRect(0, 0, w, h);
  const blob1 = (x, y, rad, a) => {
    c.fillStyle = `rgba(${90 + r() * 30 | 0},5,8,${a})`;
    c.beginPath();
    for (let i = 0; i <= 24; i++) { const ang = i / 24 * PI * 2; const rr = rad * (0.75 + r() * 0.4); const px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr; i ? c.lineTo(px, py) : c.moveTo(px, py); }
    c.closePath(); c.fill();
  };
  blob1(w / 2, h / 2, w * 0.3, 0.92);
  for (let i = 0; i < 14; i++) { const a = r() * PI * 2, d = w * (0.25 + r() * 0.2); blob1(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, w * (0.02 + r() * 0.06), 0.9); }
  const g = c.createRadialGradient(w * 0.45, h * 0.45, 2, w / 2, h / 2, w * 0.3);
  g.addColorStop(0, 'rgba(255,90,90,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
};
const drawSplatter = (c, w, h) => {
  const r = rng(77);
  c.clearRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) {
    const a = r() * PI * 2, d = r() * w * 0.45, rad = (1 - d / (w * 0.45)) * 18 + 2;
    c.fillStyle = `rgba(${100 + r() * 40 | 0},8,10,0.9)`;
    c.beginPath(); c.ellipse(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, rad, rad * (0.5 + r() * 0.5), a, 0, PI * 2); c.fill();
  }
  c.fillStyle = 'rgba(110,8,10,0.95)'; c.beginPath(); c.arc(w / 2, h / 2, w * 0.12, 0, PI * 2); c.fill();
};
const drawOccult = (c, w, h) => {
  c.clearRect(0, 0, w, h);
  c.strokeStyle = 'rgba(140,10,15,0.92)'; c.lineWidth = 12; c.lineCap = 'round';
  c.beginPath(); c.arc(w / 2, h * 0.45, w * 0.28, 0, PI * 2); c.stroke();
  c.beginPath(); c.moveTo(w / 2, h * 0.12); c.lineTo(w / 2, h * 0.92); c.stroke();
  c.beginPath(); c.moveTo(w * 0.22, h * 0.45); c.lineTo(w * 0.78, h * 0.45); c.stroke();
  c.beginPath(); c.arc(w / 2, h * 0.45, w * 0.1, 0, PI); c.stroke();
  for (let i = 0; i < 20; i++) { c.lineWidth = 3; c.beginPath(); const x = w * (0.3 + Math.random() * 0.4); c.moveTo(x, h * 0.6); c.lineTo(x + (Math.random() - 0.5) * 4, h * (0.65 + Math.random() * 0.3)); c.stroke(); }
};
const drawRug = color => (c, w, h) => {
  c.fillStyle = color; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(230,190,110,0.9)'; c.lineWidth = 14; c.strokeRect(22, 22, w - 44, h - 44);
  c.lineWidth = 5; c.strokeRect(48, 48, w - 96, h - 96);
  c.fillStyle = 'rgba(230,190,110,0.85)';
  for (let i = 0; i < 4; i++) { c.save(); c.translate(w / 2, h / 2); c.rotate(i * PI / 2); c.beginPath(); c.moveTo(0, -40); c.lineTo(40, 0); c.lineTo(0, 40); c.lineTo(-40, 0); c.closePath(); c.translate(0, -120); c.fill(); c.restore(); }
  c.beginPath(); c.moveTo(w / 2, h / 2 - 60); c.lineTo(w / 2 + 60, h / 2); c.lineTo(w / 2, h / 2 + 60); c.lineTo(w / 2 - 60, h / 2); c.closePath(); c.fill();
  const img = c.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 22; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
  c.putImageData(img, 0, 0);
};

// ------------------------------------------------------------------ definições
const DEFS = {};
function def(id, d) { DEFS[id] = d; }

// ======================== MODERNO
// V5 (56): os carros/motos/bicicleta/carroça "de enfeite" (caixas sem uso) ficam ocultos no catálogo — só para
// cenas antigas continuarem abrindo (mods/vehicleFix.js troca por veículos de verdade). Use 'veh:*' (vehicles/catalog.js).
def('modern-car', { label: 'Carro', hidden: true, category: 'Moderno', icon: '🚗', defaults: { color: '#a3202a' }, collider: 'box', surface: 'metal', build: p => { const g = grp(); carBody(g, p); return g; } });
def('police-car', { label: 'Viatura policial', hidden: true, category: 'Moderno', icon: '🚓', collider: 'box', surface: 'metal', build: p => { const g = grp(); carBody(g, p, { police: true }); return g; } });
def('car-wreck', { label: 'Carro abandonado', hidden: true, category: 'Moderno', icon: '🚙', collider: 'box', surface: 'metal', build: p => { const g = grp(); carBody(g, p, { wreck: true }); return g; } });
def('van', { label: 'Van', hidden: true, category: 'Moderno', icon: '🚐', defaults: { color: '#e8e8e4' }, collider: 'box', surface: 'metal', build: p => { const g = grp(); vanBody(g, p); return g; } });
def('pickup', { label: 'Caminhonete', hidden: true, category: 'Moderno', icon: '🛻', defaults: { color: '#2e4a6b' }, collider: 'box', surface: 'metal', build: p => { const g = grp(); pickupBody(g, p); return g; } });
def('motorcycle', { label: 'Moto', hidden: true, category: 'Moderno', icon: '🏍️', defaults: { color: '#202020' }, collider: 'box', build: p => { const g = grp(); motorcycle(g, p); return g; } });
def('bicycle', { label: 'Bicicleta', hidden: true, category: 'Moderno', icon: '🚲', defaults: { color: '#2a7a3a' }, collider: 'box', build: p => { const g = grp(); bicycle(g, p); return g; } });

def('streetlight', {
  label: 'Poste de luz', category: 'Moderno', icon: '🏮', collider: 'box',
  light: { color: '#ffd9a0', intensity: 8, distance: 16, offset: [1.05, 4.95, 0], animation: 'none' },
  build: () => {
    const g = grp(); const m = std('#3d4044', 0.5, 0.7);
    C(g, 0.16, 0.2, 0.3, m, 0, 0, 0, 12);
    C(g, 0.07, 0.1, 5.1, m, 0, 0.3, 0, 12);
    rod(g, [0, 5.25, 0], [1.05, 5.2, 0], 0.045, m);
    B(g, 0.55, 0.12, 0.26, m, 1.05, 5.05, 0);
    P(g, box(0.45, 0.02, 0.2), glow('#ffe2b0', 4, '#fff0d0'), 1.05, 5.045, 0);
    return g;
  },
});
def('traffic-light', {
  label: 'Semáforo', category: 'Moderno', icon: '🚦', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#2c2e31', 0.5, 0.6);
    C(g, 0.06, 0.08, 3.2, m, 0, 0, 0, 10);
    B(g, 0.3, 0.9, 0.25, m, 0, 3.0, 0.12);
    // V9 (3.2e): as 3 lentes apagadas; a acesa é desenhada por mods/trafficLights.js (signalHeads)
    const cols = ['#3a0e0b', '#3a2a08', '#0b3a16'];
    cols.forEach((c, i) => P(g, cyl(0.09, 0.09, 0.03, 14), std(c, 0.5), 0, 3.75 - i * 0.28, 0.25, PI / 2));
    return g;
  },
});
def('traffic-cone', {
  label: 'Cone', category: 'Moderno', icon: '⚠️', collider: 'box',
  build: () => {
    const g = grp(); const o = std('#ff6a10', 0.5);
    B(g, 0.38, 0.03, 0.38, M.dark(), 0, 0, 0);
    P(g, lathe('cone', [[0.16, 0], [0.035, 0.7], [0, 0.7]], 18), o, 0, 0.03, 0);
    P(g, lathe('coneband', [[0.112, 0.28], [0.08, 0.44], [0.0811, 0.44], [0.1131, 0.28]], 18), std('#f4f4f4', 0.4), 0, 0.03, 0, 0, 0, 0, 1.03, 1, 1.03);
    return g;
  },
});
def('road-barrier', {
  label: 'Barreira', category: 'Moderno', icon: '🚧', collider: 'box',
  build: () => {
    const g = grp();
    const stripes = mat('barrier', () => new THREE.MeshStandardMaterial({ roughness: 0.6, map: ctex('stripes', 256, 64, (c, w, h) => { for (let i = -2; i < 10; i++) { c.fillStyle = i % 2 ? '#f0f0f0' : '#e03020'; c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 + 32, 0); c.lineTo(i * 32 + 64, h); c.lineTo(i * 32 + 32, h); c.fill(); } }) }));
    for (const x of [-0.75, 0.75]) { rod(g, [x - 0.15, 0, 0.25], [x, 1.0, 0], 0.025, M.metal()); rod(g, [x + 0.15, 0, -0.25], [x, 1.0, 0], 0.025, M.metal()); }
    B(g, 1.9, 0.25, 0.04, stripes, 0, 0.75, 0);
    return g;
  },
});
def('bench-park', {
  label: 'Banco de praça', category: 'Moderno', icon: '🪑', collider: 'box',
  build: () => {
    const g = grp(); const wd = M.wood(); const iron = std('#2d3a2f', 0.5, 0.7);
    for (let i = 0; i < 4; i++) B(g, 1.8, 0.035, 0.1, wd, 0, 0.44, -0.18 + i * 0.12);
    for (let i = 0; i < 3; i++) P(g, box(1.8, 0.1, 0.035), wd, 0, 0.62 + i * 0.13, -0.27 - i * 0.02, -0.2);
    for (const x of [-0.75, 0.75]) {
      B(g, 0.05, 0.44, 0.06, iron, x, 0, 0.17);
      B(g, 0.05, 0.86, 0.06, iron, x, 0, -0.25);
      B(g, 0.05, 0.05, 0.48, iron, x, 0.4, -0.04);
      B(g, 0.05, 0.04, 0.4, iron, x, 0.62, -0.02);
    }
    return g;
  },
});
def('trash-can', {
  label: 'Lixeira', category: 'Moderno', icon: '🗑️', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#2f5a3a', 0.45, 0.5);
    P(g, lathe('trash', [[0, 0], [0.24, 0], [0.28, 0.85], [0.29, 0.86], [0.29, 0.88], [0, 0.88]], 20), m);
    P(g, lathe('trashlid', [[0.3, 0], [0.31, 0.02], [0.2, 0.09], [0, 0.11]], 20), m, 0, 0.88, 0);
    P(g, tor(0.285, 0.012, 6, 24), M.metal(), 0, 0.6, 0, PI / 2);
    return g;
  },
});
def('dumpster', {
  label: 'Caçamba de lixo', category: 'Moderno', icon: '🗑️', collider: 'box', surface: 'metal',
  build: () => {
    const g = grp(); const m = std('#2c5b3d', 0.55, 0.5);
    B(g, 1.9, 1.05, 1.15, m, 0, 0.15, 0);
    P(g, box(0.96, 0.04, 1.25), std('#1f3f2a', 0.6, 0.3), -0.48, 1.24, 0.02, 0.12);
    P(g, box(0.96, 0.04, 1.25), std('#1f3f2a', 0.6, 0.3), 0.48, 1.24, 0.02, 0.12);
    for (const y of [0.45, 0.9]) B(g, 1.94, 0.06, 1.19, std('#244d33', 0.5, 0.5), 0, y, 0);
    for (const x of [-0.8, 0.8]) for (const z of [-0.45, 0.45]) P(g, cyl(0.07, 0.07, 0.06, 12), M.rubber(), x, 0.08, z, PI / 2);
    return g;
  },
});
def('fire-hydrant', {
  label: 'Hidrante', category: 'Moderno', icon: '🧯', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#c8261d', 0.45, 0.3);
    C(g, 0.16, 0.18, 0.06, m, 0, 0, 0, 14);
    C(g, 0.12, 0.13, 0.55, m, 0, 0.06, 0, 14);
    P(g, lathe('hydcap', [[0.15, 0], [0.15, 0.06], [0.1, 0.13], [0.04, 0.16], [0, 0.17]], 14), m, 0, 0.6, 0);
    P(g, cyl(0.05, 0.05, 0.36, 10), m, 0, 0.42, 0, 0, 0, PI / 2);
    P(g, cyl(0.06, 0.06, 0.1, 10), m, 0, 0.42, 0.12, PI / 2);
    for (const x of [-0.19, 0.19]) P(g, cyl(0.035, 0.035, 0.05, 6), M.metal(), x, 0.42, 0, 0, 0, PI / 2);
    return g;
  },
});
def('mailbox', {
  label: 'Caixa de correio', category: 'Moderno', icon: '📮', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#2a4fa0', 0.45, 0.4);
    for (const x of [-0.2, 0.2]) B(g, 0.06, 0.7, 0.06, M.iron(), x, 0, 0);
    B(g, 0.5, 0.55, 0.4, m, 0, 0.7, 0);
    P(g, cyl(0.25, 0.25, 0.4, 20, false), m, 0, 1.25, 0, PI / 2, 0, 0, 1, 1, 1);
    B(g, 0.3, 0.03, 0.02, M.dark(), 0, 1.15, 0.21);
    return g;
  },
});
def('bus-stop', {
  label: 'Ponto de ônibus', category: 'Moderno', icon: '🚏', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#4a4f55', 0.4, 0.8);
    for (const x of [-1.3, 1.3]) for (const z of [-0.6, 0.4]) B(g, 0.07, 2.5, 0.07, m, x, 0, z);
    P(g, box(2.9, 0.08, 1.4), m, 0, 2.55, -0.08, -0.05);
    B(g, 2.6, 1.8, 0.03, std('#9ec2d6', 0.05, 0.1, { transparent: true, opacity: 0.35 }), 0, 0.5, -0.62);
    B(g, 2.2, 0.06, 0.4, M.wood(), 0, 0.45, -0.38);
    for (const x of [-0.9, 0.9]) B(g, 0.06, 0.45, 0.3, m, x, 0, -0.38);
    return g;
  },
});
def('phone-booth', {
  label: 'Orelhão / cabine', category: 'Moderno', icon: '☎️', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#b8231d', 0.45, 0.2);
    for (const x of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) B(g, 0.08, 2.3, 0.08, m, x, 0, z);
    B(g, 1.0, 0.25, 1.0, m, 0, 2.3, 0);
    B(g, 0.6, 0.12, 1.02, glow('#ffffff', 1.5, '#dddddd'), 0, 2.38, 0);
    for (const [x, z, ry] of [[0, -0.45, 0], [-0.45, 0, PI / 2], [0.45, 0, PI / 2], [0, 0.45, 0]]) B(g, 0.84, 1.9, 0.02, std('#b9d7e6', 0.05, 0.1, { transparent: true, opacity: 0.3 }), x, 0.25, z, ry);
    B(g, 0.25, 0.35, 0.1, M.dark(), 0, 1.3, -0.38);
    return g;
  },
});
def('vending-machine', {
  label: 'Máquina de lanches', category: 'Moderno', icon: '🥤', collider: 'box',
  light: { color: '#bfe4ff', intensity: 1.5, distance: 3.5, offset: [0, 1.3, 0.6], animation: 'none' },
  build: () => {
    const g = grp();
    B(g, 1.0, 1.9, 0.8, std('#c0262d', 0.4, 0.3), 0, 0, 0);
    const front = mat('vendfront', () => new THREE.MeshStandardMaterial({ roughness: 0.2, emissiveIntensity: 1.6, emissive: new THREE.Color('#ffffff'), color: '#222', emissiveMap: ctex('vend', 256, 384, (c, w, h) => {
      c.fillStyle = '#d8ecff'; c.fillRect(0, 0, w, h);
      const cols = ['#e33', '#3a3', '#33e', '#fb0', '#a3c', '#0aa'];
      for (let j = 0; j < 6; j++) for (let i = 0; i < 5; i++) { c.fillStyle = cols[(i + j) % 6]; c.fillRect(14 + i * 46, 14 + j * 60, 30, 44); }
      c.fillStyle = 'rgba(0,0,0,0.25)'; for (let j = 0; j < 6; j++) c.fillRect(0, 60 + j * 60, w, 4);
    }) }));
    B(g, 0.66, 1.4, 0.02, front, -0.1, 0.35, 0.41);
    B(g, 0.18, 0.5, 0.02, M.dark(), 0.38, 1.1, 0.41);
    B(g, 0.6, 0.15, 0.02, M.dark(), -0.1, 0.12, 0.41);
    return g;
  },
});
def('road-sign', {
  label: 'Placa PARE', category: 'Moderno', icon: '🛑', collider: 'box',
  build: () => {
    const g = grp();
    C(g, 0.03, 0.03, 2.2, M.metal(), 0, 0, 0, 8);
    const face = mat('stopsign', () => new THREE.MeshStandardMaterial({ roughness: 0.45, map: ctex('stop', 256, 256, (c, w, h) => {
      c.fillStyle = '#c4161c'; c.beginPath(); for (let i = 0; i < 8; i++) { const a = PI / 8 + i * PI / 4; const x = w / 2 + Math.cos(a) * 124, y = h / 2 + Math.sin(a) * 124; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 8; c.stroke(); c.fillStyle = '#fff'; c.font = 'bold 76px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('PARE', w / 2, h / 2 + 4);
    }), transparent: true, alphaTest: 0.5 }));
    P(g, cyl(0.38, 0.38, 0.02, 8), std('#888', 0.5, 0.6), 0, 2.15, -0.01, PI / 2, 0, PI / 8);
    const f = P(g, plane(0.78, 0.78), face, 0, 2.15, 0.012);
    f.castShadow = false;
    return g;
  },
});
def('fence-chainlink', {
  label: 'Alambrado', category: 'Moderno', icon: '🔗', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#9aa0a6', 0.4, 0.8);
    const mesh = mat('chainlink', () => new THREE.MeshStandardMaterial({ color: '#a8aeb4', metalness: 0.8, roughness: 0.4, side: THREE.DoubleSide, alphaTest: 0.5, map: (() => { const t = ctex('chain', 64, 64, (c, w, h) => { c.clearRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w / 2, 0); c.lineTo(w, h / 2); c.lineTo(w / 2, h); c.closePath(); c.stroke(); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 14); return t; })() }));
    for (const x of [-1, 1]) C(g, 0.03, 0.03, 2.0, m, x, 0, 0, 8);
    rod(g, [-1, 1.95, 0], [1, 1.95, 0], 0.02, m);
    const p = P(g, plane(2, 1.9), mesh, 0, 1.0, 0);
    p.castShadow = false;
    return g;
  },
});
def('sofa', {
  label: 'Sofá', category: 'Moderno', icon: '🛋️', defaults: { color: '#4a5f7a' }, collider: 'box', surface: 'carpet',
  build: p => {
    const g = grp(); const f = M.fabric(p.color); const f2 = M.fabric(new THREE.Color(p.color).multiplyScalar(0.8).getStyle());
    cushion(g, 2.1, 0.3, 0.9, f2, 0, 0.27, 0);
    for (const x of [-0.5, 0.5]) cushion(g, 0.98, 0.16, 0.66, f, x, 0.49, 0.08);
    cushion(g, 2.1, 0.55, 0.22, f2, 0, 0.62, -0.36, 0.08);
    for (const x of [-0.98, 0.98]) cushion(g, 0.2, 0.62, 0.9, f2, x, 0.4, 0);
    for (const x of [-0.5, 0.5]) cushion(g, 0.9, 0.38, 0.14, f, x, 0.7, -0.22, 0.15);
    for (const x of [-0.95, 0.95]) for (const z of [-0.38, 0.38]) C(g, 0.025, 0.02, 0.12, M.dark(), x, 0, z, 8);
    return g;
  },
});
def('armchair', {
  label: 'Poltrona', category: 'Moderno', icon: '💺', defaults: { color: '#7a4a3a' }, collider: 'box', surface: 'carpet',
  build: p => {
    const g = grp(); const f = M.fabric(p.color);
    cushion(g, 0.95, 0.3, 0.88, f, 0, 0.27, 0);
    cushion(g, 0.62, 0.16, 0.66, f, 0, 0.49, 0.08);
    cushion(g, 0.95, 0.6, 0.2, f, 0, 0.66, -0.36, 0.08);
    for (const x of [-0.4, 0.4]) cushion(g, 0.16, 0.6, 0.88, f, x, 0.42, 0);
    for (const x of [-0.38, 0.38]) for (const z of [-0.36, 0.36]) C(g, 0.025, 0.02, 0.12, M.wood(), x, 0, z, 8);
    return g;
  },
});
def('coffee-table', {
  label: 'Mesa de centro', category: 'Moderno', icon: '🟫', collider: 'box',
  build: () => { const g = grp(); B(g, 1.1, 0.05, 0.6, M.woodLight(), 0, 0.4, 0); B(g, 1.0, 0.02, 0.5, M.woodLight(), 0, 0.12, 0); legs4(g, 1.1, 0.6, 0.4, 0.025, M.dark(), 0.06, true); return g; },
});
def('tv-stand', {
  label: 'Rack com TV', category: 'Moderno', icon: '📺', collider: 'box',
  build: () => {
    const g = grp();
    B(g, 1.6, 0.5, 0.45, M.woodLight(), 0, 0.08, 0);
    for (const x of [-0.7, 0.7]) B(g, 0.06, 0.08, 0.4, M.dark(), x, 0, 0);
    B(g, 0.4, 0.02, 0.2, M.dark(), 0, 0.58, 0);
    B(g, 0.05, 0.12, 0.05, M.dark(), 0, 0.6, 0);
    B(g, 1.3, 0.76, 0.05, M.dark(), 0, 0.7, 0);
    B(g, 1.24, 0.7, 0.01, glow('#1c3550', 0.6, '#05070a'), 0, 0.73, 0.03);
    return g;
  },
});
def('desk-office', {
  label: 'Mesa de escritório', category: 'Moderno', icon: '🖥️', collider: 'box',
  build: () => {
    const g = grp(); const t = std('#d8d2c4', 0.5);
    B(g, 1.5, 0.04, 0.75, t, 0, 0.72, 0);
    B(g, 0.04, 0.72, 0.7, std('#5b5f66', 0.5, 0.6), -0.72, 0, 0);
    B(g, 0.42, 0.68, 0.7, std('#5b5f66', 0.5, 0.6), 0.52, 0, 0);
    for (let i = 0; i < 3; i++) B(g, 0.38, 0.2, 0.01, std('#4a4e55', 0.5, 0.6), 0.52, 0.06 + i * 0.22, 0.355);
    B(g, 0.55, 0.34, 0.03, M.dark(), -0.1, 0.92, -0.2);
    B(g, 0.52, 0.3, 0.005, glow('#5aa0ff', 1.2, '#0a1424'), -0.1, 0.94, -0.183);
    B(g, 0.05, 0.16, 0.05, M.dark(), -0.1, 0.76, -0.22);
    B(g, 0.45, 0.02, 0.15, M.dark(), -0.1, 0.76, 0.1);
    return g;
  },
});
def('computer', {
  label: 'Computador', category: 'Moderno', icon: '💻', collider: 'none',
  build: () => {
    const g = grp();
    B(g, 0.55, 0.34, 0.03, M.dark(), 0, 0.18, 0);
    B(g, 0.52, 0.3, 0.005, glow('#5aa0ff', 1.2, '#0a1424'), 0, 0.2, 0.017);
    B(g, 0.05, 0.16, 0.05, M.dark(), 0, 0, -0.02);
    B(g, 0.45, 0.02, 0.15, M.dark(), 0, 0, 0.25);
    B(g, 0.2, 0.42, 0.45, M.dark(), 0.45, 0, 0);
    return g;
  },
});
def('office-chair', {
  label: 'Cadeira de escritório', category: 'Moderno', icon: '🪑', collider: 'box',
  build: () => {
    const g = grp(); const d = M.dark();
    for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2; rod(g, [0, 0.08, 0], [Math.cos(a) * 0.3, 0.06, Math.sin(a) * 0.3], 0.02, d); P(g, sph(0.03, 8, 6), d, Math.cos(a) * 0.3, 0.03, Math.sin(a) * 0.3); }
    C(g, 0.025, 0.025, 0.35, M.chrome(), 0, 0.08, 0, 8);
    cushion(g, 0.5, 0.08, 0.48, std('#2a2d33', 0.8), 0, 0.47, 0);
    cushion(g, 0.46, 0.55, 0.06, std('#2a2d33', 0.8), 0, 0.82, -0.24, -0.1);
    return g;
  },
});
def('bookshelf-modern', {
  label: 'Estante moderna', category: 'Moderno', icon: '📚', defaults: { seed: 3 }, collider: 'box',
  build: p => {
    const g = grp(); const m = std('#e9e5dc', 0.6);
    for (const x of [-0.5, 0.5]) B(g, 0.03, 1.9, 0.35, m, x, 0, 0);
    B(g, 1.03, 1.9, 0.02, m, 0, 0, -0.17);
    for (let i = 0; i < 6; i++) B(g, 1.0, 0.025, 0.35, m, 0, i * 0.37, 0);
    for (let i = 0; i < 5; i++) books(g, 'm' + i, 0.92, 0.28, 0.24, 0, 0.025 + i * 0.37, 0.02, (p.seed || 1) * 13 + i);
    return g;
  },
});
const bed = (w, color) => p => {
  const g = grp(); const frame = M.woodLight();
  B(g, w + 0.1, 0.3, 2.1, frame, 0, 0.1, 0);
  B(g, w + 0.1, 0.9, 0.06, frame, 0, 0.1, -1.05);
  for (const x of [-w / 2, w / 2]) for (const z of [-1, 1]) B(g, 0.06, 0.1, 0.06, M.dark(), x, 0, z);
  cushion(g, w, 0.22, 1.98, M.white(), 0, 0.51, 0);
  cushion(g, w + 0.04, 0.08, 1.35, M.fabric(p.color || color), 0, 0.65, 0.33);
  const n = w > 1.2 ? 2 : 1;
  for (let i = 0; i < n; i++) cushion(g, n === 2 ? w / 2 - 0.12 : w - 0.25, 0.14, 0.42, std('#f4f2ec', 0.9), n === 2 ? (i - 0.5) * w / 2 : 0, 0.68, -0.72);
  return g;
};
def('bed-double', { label: 'Cama de casal', category: 'Moderno', icon: '🛏️', defaults: { color: '#5a7fa8' }, collider: 'box', surface: 'carpet', build: bed(1.6, '#5a7fa8') });
def('bed-single', { label: 'Cama de solteiro', category: 'Moderno', icon: '🛏️', defaults: { color: '#7a9a5a' }, collider: 'box', surface: 'carpet', build: bed(0.95, '#7a9a5a') });
def('nightstand', {
  label: 'Criado-mudo', category: 'Moderno', icon: '🗄️', collider: 'box',
  build: () => {
    const g = grp(); const w = M.woodLight();
    B(g, 0.45, 0.5, 0.4, w, 0, 0.05, 0); legs4(g, 0.45, 0.4, 0.05, 0.02, M.dark(), 0.04, true);
    B(g, 0.38, 0.18, 0.01, w, 0, 0.32, 0.2); P(g, sph(0.015, 6, 4), M.chrome(), 0, 0.41, 0.21);
    C(g, 0.06, 0.08, 0.04, M.ceramic(), 0, 0.55, 0, 12); C(g, 0.01, 0.01, 0.2, M.chrome(), 0, 0.59, 0, 6);
    P(g, cyl(0.07, 0.11, 0.14, 14, true), glow('#ffe2b0', 1.5, '#f0e6d0'), 0, 0.84, 0);
    return g;
  },
});
def('wardrobe-modern', {
  label: 'Guarda-roupa', category: 'Moderno', icon: '🚪', collider: 'box',
  build: () => {
    const g = grp(); const w = std('#ece7de', 0.5);
    B(g, 1.4, 2.1, 0.6, w, 0, 0.05, 0);
    B(g, 0.005, 2.0, 0.005, M.dark(), 0, 0.1, 0.302);
    for (const x of [-0.05, 0.05]) B(g, 0.015, 0.4, 0.03, M.chrome(), x, 0.9, 0.31);
    return g;
  },
});
def('dining-table', {
  label: 'Mesa de jantar', category: 'Moderno', icon: '🍽️', collider: 'box',
  build: () => { const g = grp(); B(g, 1.8, 0.05, 0.9, M.woodLight(), 0, 0.73, 0); legs4(g, 1.8, 0.9, 0.73, 0.03, M.woodLight(), 0.08, true); return g; },
});
def('chair-modern', {
  label: 'Cadeira', category: 'Moderno', icon: '🪑', collider: 'box',
  build: () => {
    const g = grp(); const w = M.woodLight();
    B(g, 0.44, 0.04, 0.44, w, 0, 0.44, 0); legs4(g, 0.44, 0.44, 0.44, 0.018, M.dark(), 0.04, true);
    for (const x of [-0.2, 0.2]) B(g, 0.03, 0.45, 0.03, M.dark(), x, 0.48, -0.2);
    B(g, 0.44, 0.18, 0.03, w, 0, 0.72, -0.2);
    return g;
  },
});
def('fridge', {
  label: 'Geladeira', category: 'Moderno', icon: '🧊', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#e9ecee', 0.3, 0.2);
    B(g, 0.75, 1.8, 0.7, m, 0, 0, 0);
    B(g, 0.74, 0.01, 0.01, M.dark(), 0, 1.25, 0.351);
    for (const [y, h] of [[0.4, 0.6], [1.4, 0.3]]) B(g, 0.03, h, 0.04, M.chrome(), 0.3, y, 0.37);
    return g;
  },
});
def('stove', {
  label: 'Fogão', category: 'Moderno', icon: '🍳', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#e9ecee', 0.3, 0.3);
    B(g, 0.75, 0.88, 0.62, m, 0, 0, 0);
    B(g, 0.75, 0.02, 0.62, M.dark(), 0, 0.88, 0);
    for (const x of [-0.18, 0.18]) for (const z of [-0.15, 0.15]) P(g, tor(0.07, 0.012, 6, 16), M.iron(), x, 0.9, z, PI / 2);
    B(g, 0.6, 0.45, 0.01, M.glass(), 0, 0.15, 0.31);
    B(g, 0.5, 0.03, 0.04, M.chrome(), 0, 0.66, 0.33);
    for (let i = 0; i < 4; i++) P(g, cyl(0.025, 0.025, 0.03, 10), M.dark(), -0.25 + i * 0.16, 0.78, 0.32, PI / 2);
    return g;
  },
});
def('kitchen-counter', {
  label: 'Balcão de cozinha', category: 'Moderno', icon: '🍽️', collider: 'box',
  build: () => {
    const g = grp(); const c = std('#d6d0c4', 0.5);
    B(g, 1.2, 0.85, 0.6, c, 0, 0.05, 0);
    B(g, 1.24, 0.04, 0.64, M.marble(), 0, 0.9, 0.01);
    B(g, 1.18, 0.05, 0.5, M.dark(), 0, 0, 0);
    for (let i = 0; i < 2; i++) { B(g, 0.57, 0.72, 0.01, std('#e8e2d6', 0.45), -0.3 + i * 0.6, 0.1, 0.302); B(g, 0.12, 0.015, 0.02, M.chrome(), -0.3 + i * 0.6, 0.75, 0.31); }
    return g;
  },
});
def('sink-kitchen', {
  label: 'Pia de cozinha', category: 'Moderno', icon: '🚰', collider: 'box',
  build: () => {
    const g = grp(); const c = std('#d6d0c4', 0.5);
    B(g, 1.2, 0.85, 0.6, c, 0, 0.05, 0);
    B(g, 1.24, 0.04, 0.64, M.marble(), 0, 0.9, 0.01);
    B(g, 0.6, 0.02, 0.42, M.steel(), 0, 0.925, 0.02);
    B(g, 0.54, 0.01, 0.36, M.dark(), 0, 0.93, 0.02);
    rod(g, [0, 0.94, -0.24], [0, 1.2, -0.24], 0.015, M.chrome()); rod(g, [0, 1.2, -0.24], [0, 1.2, -0.05], 0.015, M.chrome());
    return g;
  },
});
def('microwave', {
  label: 'Micro-ondas', category: 'Moderno', icon: '📟', collider: 'none',
  build: () => { const g = grp(); B(g, 0.5, 0.3, 0.38, std('#2d2f33', 0.4, 0.4), 0, 0, 0); B(g, 0.32, 0.22, 0.01, M.glass(), -0.06, 0.04, 0.19); B(g, 0.1, 0.05, 0.01, glow('#40ff80', 2), 0.17, 0.2, 0.19); return g; },
});
def('washing-machine', {
  label: 'Máquina de lavar', category: 'Moderno', icon: '🧺', collider: 'box',
  build: () => {
    const g = grp(); B(g, 0.6, 0.85, 0.6, std('#eef0f2', 0.3, 0.2), 0, 0, 0);
    P(g, tor(0.2, 0.03, 8, 24), M.chrome(), 0, 0.42, 0.3);
    P(g, cyl(0.18, 0.18, 0.02, 24), M.glass(), 0, 0.42, 0.3, PI / 2);
    B(g, 0.55, 0.1, 0.01, std('#ccd', 0.4), 0, 0.72, 0.302);
    return g;
  },
});
def('bathtub', {
  label: 'Banheira', category: 'Moderno', icon: '🛁', collider: 'box',
  build: () => {
    const g = grp(); const c = M.ceramic();
    B(g, 1.7, 0.08, 0.75, c, 0, 0, 0);
    B(g, 1.7, 0.5, 0.06, c, 0, 0.08, 0.345); B(g, 1.7, 0.5, 0.06, c, 0, 0.08, -0.345);
    B(g, 0.06, 0.5, 0.75, c, 0.82, 0.08, 0); B(g, 0.06, 0.5, 0.75, c, -0.82, 0.08, 0);
    B(g, 1.58, 0.01, 0.63, std('#9fc8e0', 0.05, 0, { transparent: true, opacity: 0.55 }), 0, 0.4, 0);
    rod(g, [-0.82, 0.58, 0], [-0.82, 0.75, 0], 0.02, M.chrome()); rod(g, [-0.82, 0.75, 0], [-0.68, 0.72, 0], 0.02, M.chrome());
    return g;
  },
});
def('toilet', {
  label: 'Vaso sanitário', category: 'Moderno', icon: '🚽', collider: 'box',
  build: () => {
    const g = grp(); const c = M.ceramic();
    P(g, lathe('toiletbase', [[0, 0], [0.13, 0], [0.11, 0.25], [0.2, 0.38], [0.2, 0.4], [0, 0.4]], 18), c, 0, 0, 0.05, 0, 0, 0, 1, 1, 1.25);
    P(g, tor(0.17, 0.025, 8, 20), c, 0, 0.42, 0.05, PI / 2, 0, 0, 1, 1.25, 1);
    B(g, 0.42, 0.38, 0.17, c, 0, 0.42, -0.25);
    B(g, 0.45, 0.04, 0.2, c, 0, 0.8, -0.25);
    return g;
  },
});
def('sink-bathroom', {
  label: 'Pia de banheiro', category: 'Moderno', icon: '🚿', collider: 'box',
  build: () => {
    const g = grp(); const c = M.ceramic();
    P(g, lathe('sinkped', [[0.08, 0], [0.06, 0.7], [0.0, 0.7]], 16), c);
    P(g, lathe('sinkbasin', [[0.0, 0.62], [0.2, 0.66], [0.27, 0.8], [0.27, 0.83], [0.24, 0.83], [0.17, 0.72], [0, 0.7]], 20), c, 0, 0, 0, 0, 0, 0, 1.2, 1, 0.9);
    rod(g, [0, 0.83, -0.2], [0, 0.95, -0.2], 0.015, M.chrome()); rod(g, [0, 0.95, -0.2], [0, 0.93, -0.08], 0.012, M.chrome());
    B(g, 0.5, 0.65, 0.02, std('#cfe0ea', 0.02, 0.9), 0, 1.15, -0.27);
    return g;
  },
});
def('shower', {
  label: 'Box de chuveiro', category: 'Moderno', icon: '🚿', collider: 'box',
  build: () => {
    const g = grp();
    B(g, 0.95, 0.06, 0.95, M.ceramic(), 0, 0, 0);
    const gl = std('#cfe6f2', 0.05, 0.1, { transparent: true, opacity: 0.28 });
    B(g, 0.95, 2.0, 0.01, gl, 0, 0.06, 0.47); B(g, 0.01, 2.0, 0.95, gl, 0.47, 0.06, 0);
    rod(g, [-0.4, 0.8, -0.45], [-0.4, 2.0, -0.45], 0.015, M.chrome()); rod(g, [-0.4, 2.0, -0.45], [-0.2, 2.0, -0.3], 0.015, M.chrome());
    P(g, cyl(0.09, 0.07, 0.03, 16), M.chrome(), -0.2, 1.98, -0.3);
    return g;
  },
});
def('floor-lamp', {
  label: 'Abajur de chão', category: 'Moderno', icon: '💡', collider: 'box',
  light: { color: '#ffd8a8', intensity: 3, distance: 7, offset: [0, 1.55, 0], animation: 'none' },
  build: () => {
    const g = grp();
    C(g, 0.16, 0.18, 0.03, M.dark(), 0, 0, 0, 20);
    C(g, 0.015, 0.015, 1.45, M.chrome(), 0, 0.03, 0, 8);
    P(g, cyl(0.16, 0.24, 0.32, 20, true), mat('lampshade', () => new THREE.MeshStandardMaterial({ color: '#f2e6cf', emissive: new THREE.Color('#ffcf90'), emissiveIntensity: 0.9, side: THREE.DoubleSide, roughness: 0.9 })), 0, 1.52, 0);
    return g;
  },
});
def('ceiling-lamp', {
  label: 'Luminária pendente (teto 3 m)', category: 'Moderno', icon: '💡', collider: 'none',
  light: { color: '#ffe6c4', intensity: 5, distance: 9, offset: [0, 2.5, 0], animation: 'none' },
  build: () => {
    const g = grp();
    C(g, 0.006, 0.006, 0.45, M.dark(), 0, 2.55, 0, 6);
    P(g, lathe('pendant', [[0.03, 0.18], [0.06, 0.15], [0.2, 0.0], [0.205, -0.01]], 20), std('#2d2f33', 0.4, 0.6, { side: THREE.DoubleSide }), 0, 2.4, 0);
    P(g, sph(0.06, 8, 6), glow('#fff1d6', 6, '#ffffff'), 0, 2.43, 0); // V6 (19): lâmpada de 6 cm quase toda dentro da cúpula (10×8 → 8×6)
    return g;
  },
});
/** V9 (4.1): folhagem da planta em vaso, saindo da terra (y = 0,38). */
function pottedLeaves(out, seed) {
  const R = K.prng(seed), N = 11;
  for (let i = 0; i < N; i++) {
    const a = PI - (i / N * PI * 2 * 3 + R() * 0.5), tall = (i + 0.5) / N, c = Math.cos(a), sn = Math.sin(a); // três voltas: as altas no meio
    const h = 0.12 + 0.36 * tall + R() * 0.05, spread = 0.07 - 0.04 * tall + R() * 0.015;
    const end = [c * spread, 0.38 + h, sn * spread];
    K.stem(out, { pts: K.curve([[c * 0.025, 0.37, sn * 0.025], [c * spread * 0.45, 0.38 + h * 0.62, sn * spread * 0.45], end], 3), r0: 0.009, r1: 0.005, sides: 3, color: '#4a7a30' });
    K.leafStrip(out, { base: end, yaw: a, el: 1.05 + 0.35 * tall, len: 0.25 + R() * 0.06, width: 0.11 + R() * 0.03, droop: 1.45 - 0.5 * tall + R() * 0.25, fold: 0.3, segs: 5, color: K.shade('#3f7a35', 0.85 + R() * 0.35), vein: '#86b85a', twist: (R() - 0.5) * 0.5 });
  }
}
def('potted-plant', {
  label: 'Planta em vaso', category: 'Moderno', icon: '🪴', defaults: { seed: 2 }, collider: 'box',
  build: p => {
    const g = grp();
    P(g, lathe('pot', [[0, 0], [0.16, 0], [0.2, 0.36], [0.22, 0.38], [0.22, 0.4], [0.19, 0.4], [0.18, 0.365], [0, 0.365]], 18), std('#b5653a', 0.8));
    // V9 (4.1): 11 folhas largas em faixa com vinco, cada uma no seu pecíolo (tipo lírio-da-paz), numa malha só
    P(g, K.plantGeometry('pack:potted:' + (p.seed || 2), out => {
      K.soilTop(out, { at: [0, 0.368, 0], r: 0.184, h: 0.026, clods: 7, seed: p.seed || 2 });   // V9 (4.1): terra afundada na boca do vaso
      pottedLeaves(out, p.seed || 2);
    }), vcol(0.8));
    return g;
  },
});
def('plastic-crate', {
  label: 'Caixote plástico', category: 'Moderno', icon: '🧺', defaults: { color: '#2a6ad1' }, collider: 'box',
  interact: { type: 'destructible', state: 'intact', hp: 4, maxHp: 4 },
  build: p => {
    const g = grp(); const m = M.plastic(p.color);
    B(g, 0.6, 0.03, 0.4, m, 0, 0, 0);
    for (const [w, d, x, z] of [[0.6, 0.03, 0, 0.185], [0.6, 0.03, 0, -0.185], [0.03, 0.4, 0.285, 0], [0.03, 0.4, -0.285, 0]]) for (let i = 0; i < 3; i++) B(g, w, 0.07, d, m, x, 0.03 + i * 0.1, z);
    return g;
  },
});
def('server-rack', {
  label: 'Rack de servidores', category: 'Moderno', icon: '🗄️', collider: 'box',
  build: () => {
    const g = grp(); B(g, 0.6, 2.0, 0.9, std('#1a1c1f', 0.4, 0.6), 0, 0, 0);
    const leds = mat('serverleds', () => new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.4, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 2.2, emissiveMap: ctex('leds', 128, 256, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); for (let j = 0; j < 30; j++) { c.fillStyle = '#222'; c.fillRect(6, 4 + j * 8.4, w - 12, 6); for (let i = 0; i < 6; i++) if (Math.random() < 0.5) { c.fillStyle = Math.random() < 0.7 ? '#30ff70' : '#ff9a20'; c.fillRect(10 + i * 7, 6 + j * 8.4, 3, 3); } } }) }));
    B(g, 0.54, 1.85, 0.01, leds, 0, 0.08, 0.45);
    return g;
  },
});
def('whiteboard', {
  label: 'Quadro branco', category: 'Moderno', icon: '📋', collider: 'box',
  build: () => {
    const g = grp(); const m = M.metal();
    for (const x of [-0.75, 0.75]) { B(g, 0.04, 1.8, 0.04, m, x, 0, 0); B(g, 0.06, 0.03, 0.5, m, x, 0, 0); }
    B(g, 1.5, 0.9, 0.03, std('#fbfbf8', 0.2), 0, 0.8, 0);
    B(g, 1.55, 0.95, 0.02, m, 0, 0.775, -0.012);
    return g;
  },
});
def('filing-cabinet', {
  label: 'Arquivo de aço', category: 'Moderno', icon: '🗃️', collider: 'box',
  build: () => { const g = grp(); B(g, 0.45, 1.3, 0.6, std('#7b8088', 0.45, 0.7), 0, 0, 0); for (let i = 0; i < 4; i++) { B(g, 0.41, 0.29, 0.01, std('#8a9098', 0.4, 0.7), 0, 0.03 + i * 0.32, 0.3); B(g, 0.14, 0.025, 0.03, M.chrome(), 0, 0.22 + i * 0.32, 0.31); } return g; },
});
def('locker', {
  label: 'Armário vestiário', category: 'Moderno', icon: '🔒', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#4a6a8a', 0.45, 0.6);
    for (let i = 0; i < 3; i++) {
      B(g, 0.38, 1.85, 0.5, m, -0.4 + i * 0.4, 0, 0);
      for (let k = 0; k < 4; k++) B(g, 0.22, 0.015, 0.01, M.dark(), -0.4 + i * 0.4, 1.5 + k * 0.05, 0.251);
      B(g, 0.03, 0.12, 0.03, M.chrome(), -0.26 + i * 0.4, 1.0, 0.26);
    }
    return g;
  },
});
def('hospital-bed', {
  label: 'Maca hospitalar', category: 'Moderno', icon: '🏥', collider: 'box',
  build: () => {
    const g = grp(); const m = M.steel();
    B(g, 0.95, 0.08, 2.0, m, 0, 0.55, 0);
    for (const x of [-0.4, 0.4]) for (const z of [-0.9, 0.9]) { C(g, 0.02, 0.02, 0.5, m, x, 0.08, z, 8); P(g, sph(0.05, 8, 6), M.rubber(), x, 0.05, z); }
    cushion(g, 0.9, 0.14, 1.95, std('#dfe8ec', 0.85), 0, 0.68, 0);
    cushion(g, 0.6, 0.12, 0.35, M.white(), 0, 0.8, -0.75);
    for (const x of [-0.49, 0.49]) { rod(g, [x, 0.75, -0.5], [x, 0.75, 0.5], 0.015, m); for (const z of [-0.5, 0, 0.5]) rod(g, [x, 0.63, z], [x, 0.75, z], 0.012, m); }
    B(g, 0.95, 0.5, 0.04, m, 0, 0.6, -1.0);
    return g;
  },
});
def('stretcher', {
  label: 'Maca dobrável', category: 'Moderno', icon: '🩼', collider: 'box',
  build: () => { const g = grp(); B(g, 0.6, 0.05, 1.9, std('#d94a2a', 0.7), 0, 0.85, 0); for (const z of [-0.8, 0.8]) { rod(g, [-0.25, 0.1, z], [-0.25, 0.85, z * 0.9], 0.02, M.steel()); rod(g, [0.25, 0.1, z], [0.25, 0.85, z * 0.9], 0.02, M.steel()); P(g, sph(0.06, 8, 6), M.rubber(), -0.25, 0.06, z); P(g, sph(0.06, 8, 6), M.rubber(), 0.25, 0.06, z); } return g; },
});
def('wheelchair', {
  label: 'Cadeira de rodas', category: 'Moderno', icon: '🦽', collider: 'box',
  build: () => {
    const g = grp(); const m = M.steel();
    for (const x of [-0.3, 0.3]) { P(g, tor(0.3, 0.02, 6, 28), M.rubber(), x, 0.3, -0.05, 0, PI / 2); P(g, tor(0.25, 0.008, 4, 28), m, x + Math.sign(x) * 0.02, 0.3, -0.05, 0, PI / 2); P(g, sph(0.05, 8, 6), M.rubber(), x * 0.85, 0.05, 0.35); }
    B(g, 0.5, 0.05, 0.45, std('#202326', 0.8), 0, 0.48, 0.05);
    P(g, box(0.5, 0.42, 0.04), std('#202326', 0.8), 0, 0.72, -0.18, -0.12);
    for (const x of [-0.27, 0.27]) { rod(g, [x, 0.48, -0.17], [x, 0.98, -0.25], 0.015, m); rod(g, [x, 0.48, 0.25], [x, 0.12, 0.4], 0.015, m); }
    return g;
  },
});

// ======================== MEDIEVAL
def('crate-wood', {
  label: 'Caixote de madeira', category: 'Medieval', icon: '📦', collider: 'box', surface: 'wood',
  interact: { type: 'destructible', state: 'intact', hp: 8, maxHp: 8 },
  build: () => {
    const g = grp(); const w = M.wood(); const f = M.woodDark();
    B(g, 0.76, 0.76, 0.76, w, 0, 0.02, 0);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) B(g, 0.08, 0.8, 0.08, f, sx * 0.36, 0, sz * 0.36);
    for (const y of [0.02, 0.74]) { for (const z of [-0.36, 0.36]) B(g, 0.8, 0.06, 0.08, f, 0, y, z); for (const x of [-0.36, 0.36]) B(g, 0.08, 0.06, 0.8, f, x, y, 0); }
    P(g, box(0.06, 1.0, 0.02), f, 0, 0.4, 0.385, 0, 0, 0.78);
    P(g, box(0.06, 1.0, 0.02), f, 0, 0.4, -0.385, 0, 0, -0.78);
    return g;
  },
});
const barrelProfile = [[0, 0], [0.28, 0], [0.33, 0.25], [0.35, 0.45], [0.33, 0.65], [0.28, 0.9], [0, 0.9]];
def('barrel-wine', {
  label: 'Barril de vinho', category: 'Medieval', icon: '🍷', collider: 'box', surface: 'wood',
  interact: { type: 'destructible', state: 'intact', hp: 10, maxHp: 10 },
  build: () => {
    const g = grp(); const w = M.woodDark();
    const inner = grp(); inner.rotation.z = PI / 2; inner.position.set(0.45, 0.42, 0); g.add(inner);
    P(inner, lathe('barrel', barrelProfile, 20), w);
    for (const y of [0.12, 0.3, 0.6, 0.78]) P(inner, hoop(barrelProfile[3][0] * (y < 0.2 || y > 0.7 ? 0.89 : 0.985), 0.015, 20), M.iron(), 0, y, 0); // V6 (19)
    for (const x of [-0.25, 0.25]) B(g, 0.1, 0.12, 0.8, M.wood(), x, 0, 0);
    P(g, cyl(0.02, 0.02, 0.1, 8), M.metal(), -0.48, 0.3, 0, 0, 0, PI / 2);
    return g;
  },
});
def('keg', {
  label: 'Barril de cerveja', category: 'Medieval', icon: '🍺', collider: 'box', surface: 'wood',
  interact: { type: 'destructible', state: 'intact', hp: 8, maxHp: 8 },
  build: () => {
    const g = grp(); const w = M.wood();
    P(g, lathe('keg', [[0, 0], [0.22, 0], [0.26, 0.2], [0.27, 0.32], [0.26, 0.45], [0.22, 0.64], [0, 0.64]], 18), w);
    for (const y of [0.08, 0.56]) P(g, hoop(0.235, 0.012, 18), M.iron(), 0, y, 0); // V6 (19): aros sem a metade enterrada
    for (const y of [0.22, 0.42]) P(g, hoop(0.27, 0.012, 18), M.iron(), 0, y, 0);
    P(g, cyl(0.015, 0.015, 0.08, 8), M.gold(), 0, 0.15, 0.27, PI / 2);
    return g;
  },
});
def('cart', {
  label: 'Carroça', hidden: true, category: 'Medieval', icon: '🛒', collider: 'box', surface: 'wood',
  build: () => {
    const g = grp(); const w = M.wood(); const d = M.woodDark();
    B(g, 1.3, 0.06, 2.0, w, 0, 0.6, 0);
    for (const x of [-0.64, 0.64]) B(g, 0.05, 0.35, 2.0, w, x, 0.66, 0);
    B(g, 1.3, 0.35, 0.05, w, 0, 0.66, -0.98);
    for (const x of [-0.72, 0.72]) {
      P(g, tor(0.48, 0.04, 6, 24), d, x, 0.5, -0.2, 0, PI / 2);
      for (let i = 0; i < 6; i++) { const a = i / 6 * PI; P(g, box(0.03, 0.9, 0.03), d, x, 0.5, -0.2, a, 0, 0); }
      P(g, cyl(0.07, 0.07, 0.08, 10), M.iron(), x, 0.5, -0.2, 0, 0, PI / 2);
    }
    rod(g, [-0.75, 0.5, -0.2], [0.75, 0.5, -0.2], 0.04, d);
    for (const x of [-0.4, 0.4]) rod(g, [x, 0.6, 1.0], [x * 0.7, 0.45, 2.3], 0.04, d);
    return g;
  },
});
def('well', {
  label: 'Poço', category: 'Medieval', icon: '⛲', collider: 'box', surface: 'stone',
  build: () => {
    const g = grp(); const st = M.stone();
    P(g, lathe('wellring', [[0.62, 0], [0.62, 0.8], [0.72, 0.8], [0.72, 0.9], [0.55, 0.9], [0.55, 0.05]], 20), st);
    C(g, 0.55, 0.55, 0.02, std('#0b1a22', 0.05, 0.2), 0, 0.3, 0, 20);
    for (const x of [-0.68, 0.68]) B(g, 0.12, 1.9, 0.12, M.woodDark(), x, 0.8, 0);
    rod(g, [-0.75, 2.2, 0], [0.75, 2.2, 0], 0.05, M.woodDark());
    for (const s of [-1, 1]) P(g, box(1.7, 0.05, 0.95), surf('roof-tiles', 1, 1), 0, 2.85, s * 0.33, s * 0.62);
    C(g, 0.006, 0.006, 0.9, std('#8a7a5a', 0.9), 0, 1.3, 0, 4);
    P(g, lathe('bucket', [[0, 0], [0.12, 0], [0.15, 0.22], [0.14, 0.22], [0.11, 0.02], [0, 0.02]], 14), M.wood(), 0, 1.1, 0);
    return g;
  },
});
def('campfire', {
  label: 'Fogueira', category: 'Medieval', icon: '🔥', collider: 'box',
  interact: { type: 'fire', state: 'on', cook: true }, // V5 (93): acende/apaga (server/mods/fires.js)
  light: { color: '#ff8a3d', intensity: 6, distance: 11, offset: [0, 0.6, 0], animation: 'flicker' },
  emitter: { effect: 'fire', offset: [0, 0.05, 0], size: [0.6, 1.0, 0.6], intensity: 0.8, color: '#ff8a3d' },
  build: (p, ctx) => {
    const g = grp();
    const r = rng(5);
    for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; P(g, blob(100 + i, 1, 0.3), M.rock(), Math.cos(a) * 0.5, 0.06, Math.sin(a) * 0.5, 0, r() * 3, 0, 0.13, 0.1, 0.12); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + 0.3; const o = P(g, cyl(0.06, 0.07, 0.75, 8), surf('wood', 1, 1, '#5a3a22'), Math.cos(a) * 0.15, 0.18, Math.sin(a) * 0.15); o.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9); }
    const tmp = grp();
    const lit = C(tmp, 0.32, 0.38, 0.03, glow('#ff5a10', 2.5, '#2a0a02'), 0, 0, 0, 14);
    const out = C(tmp, 0.32, 0.38, 0.03, std('#4a4744', 1, 0), 0, 0, 0, 14);
    return { object: g, tick: emberToggle(g, ctx, [lit], [out]) };
  },
});
def('anvil', {
  label: 'Bigorna', category: 'Medieval', icon: '⚒️', collider: 'box', surface: 'metal',
  build: () => {
    const g = grp();
    C(g, 0.28, 0.32, 0.55, surf('wood', 1, 1, '#6b4a30'), 0, 0, 0, 14);
    P(g, ext('anvil', [[-0.3, 0], [0.3, 0], [0.18, 0.12], [0.22, 0.2], [0.36, 0.22], [0.52, 0.3], [0.32, 0.36], [-0.32, 0.36], [-0.36, 0.26], [-0.18, 0.2], [-0.2, 0.12]], 0.2, 0.01), M.iron(), 0, 0.55, 0);
    return g;
  },
});
def('bookshelf-old', {
  label: 'Estante antiga', category: 'Medieval', icon: '📚', defaults: { seed: 7 }, collider: 'box', surface: 'wood',
  build: p => {
    const g = grp(); const w = M.woodDark();
    for (const x of [-0.58, 0.58]) B(g, 0.06, 2.1, 0.42, w, x, 0, 0);
    B(g, 1.22, 2.1, 0.03, w, 0, 0, -0.2);
    for (let i = 0; i < 6; i++) B(g, 1.16, 0.04, 0.4, w, 0, i * 0.4, 0);
    B(g, 1.3, 0.1, 0.46, w, 0, 2.05, 0);
    for (let i = 0; i < 5; i++) books(g, 'o' + i, 1.05, 0.3, 0.3, 0, 0.04 + i * 0.4, 0.02, (p.seed || 1) * 31 + i);
    return g;
  },
});
def('bed-medieval', {
  label: 'Cama medieval', category: 'Medieval', icon: '🛏️', defaults: { color: '#7a2a2a' }, collider: 'box', surface: 'wood',
  build: p => {
    const g = grp(); const w = M.woodDark();
    B(g, 1.5, 0.3, 2.1, w, 0, 0.15, 0);
    for (const x of [-0.72, 0.72]) for (const z of [-1.02, 1.02]) B(g, 0.1, z < 0 ? 1.6 : 0.9, 0.1, w, x, 0, z);
    B(g, 1.5, 0.6, 0.05, w, 0, 0.5, -1.03);
    cushion(g, 1.4, 0.2, 2.0, std('#d8c9a6', 0.95), 0, 0.55, 0);
    cushion(g, 1.44, 0.08, 1.3, M.fabric(p.color), 0, 0.68, 0.32);
    cushion(g, 1.0, 0.14, 0.4, std('#ece2c8', 0.95), 0, 0.72, -0.72);
    return g;
  },
});
def('wardrobe-old', {
  label: 'Armário antigo', category: 'Medieval', icon: '🚪', collider: 'box', surface: 'wood',
  build: () => {
    const g = grp(); const w = M.woodDark();
    B(g, 1.3, 2.0, 0.6, w, 0, 0.08, 0);
    B(g, 1.42, 0.12, 0.68, w, 0, 2.06, 0);
    B(g, 1.36, 0.08, 0.64, w, 0, 0, 0);
    for (const x of [-0.32, 0.32]) { B(g, 0.56, 1.75, 0.02, M.wood(), x, 0.2, 0.31); P(g, sph(0.025, 8, 6), M.gold(), x * 0.2, 1.05, 0.33); }
    return g;
  },
});
def('throne', {
  label: 'Trono', category: 'Medieval', icon: '👑', collider: 'box',
  build: () => {
    const g = grp(); const w = M.woodDark(); const gold = M.gold(); const red = M.fabric('#8a1520');
    B(g, 1.2, 0.2, 1.0, M.stone(), 0, 0, 0);
    B(g, 0.9, 0.45, 0.7, w, 0, 0.2, 0.05);
    cushion(g, 0.8, 0.12, 0.6, red, 0, 0.7, 0.07);
    B(g, 0.9, 1.9, 0.14, w, 0, 0.2, -0.3);
    cushion(g, 0.62, 1.2, 0.06, red, 0, 1.25, -0.2);
    for (const x of [-0.42, 0.42]) { B(g, 0.12, 0.42, 0.7, w, x, 0.65, 0.05); P(g, sph(0.08, 12, 8), gold, x, 1.1, 0.38); }
    for (const x of [-0.35, 0, 0.35]) P(g, cone(0.07, 0.25, 8), gold, x, 2.22, -0.3);
    B(g, 0.92, 0.06, 0.16, gold, 0, 2.06, -0.3);
    return g;
  },
});
def('table-long', {
  label: 'Mesa longa (taverna)', category: 'Medieval', icon: '🍖', collider: 'box', surface: 'wood',
  build: (p = {}) => {
    const g = grp(); const w = surf('wood', 2, 1);
    B(g, 2.8, 0.08, 1.0, w, 0, 0.72, 0);
    for (const x of [-1.1, 1.1]) { B(g, 0.1, 0.7, 0.8, M.woodDark(), x, 0, 0); B(g, 0.14, 0.06, 0.95, M.woodDark(), x, 0, 0); }
    rod(g, [-1.1, 0.3, 0], [1.1, 0.3, 0], 0.04, M.woodDark());
    const r = rng(11);
    // V6 (2): set:false = sem as canecas de enfeite (o gerador serve comida/cerveja de verdade na mesa)
    if (p.set !== false) for (let i = 0; i < 4; i++) { const x = -1 + i * 0.65; P(g, lathe('mug', [[0, 0], [0.05, 0], [0.055, 0.12], [0.05, 0.12], [0.045, 0.01], [0, 0.01]], 10), M.woodDark(), x, 0.8, (r() - 0.5) * 0.4); }
    return g;
  },
});
def('bench-wood', {
  label: 'Banco de madeira', category: 'Medieval', icon: '🪵', collider: 'box', surface: 'wood',
  build: () => { const g = grp(); B(g, 2.0, 0.07, 0.35, M.wood(), 0, 0.43, 0); for (const x of [-0.8, 0.8]) B(g, 0.08, 0.43, 0.3, M.woodDark(), x, 0, 0); rod(g, [-0.8, 0.15, 0], [0.8, 0.15, 0], 0.03, M.woodDark()); return g; },
});
def('stool', {
  label: 'Banquinho', category: 'Medieval', icon: '🪑', collider: 'box', surface: 'wood',
  build: () => { const g = grp(); C(g, 0.2, 0.2, 0.05, M.wood(), 0, 0.45, 0, 16); for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; rod(g, [Math.cos(a) * 0.12, 0.45, Math.sin(a) * 0.12], [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], 0.022, M.woodDark()); } return g; },
});
def('chair-wood', {
  label: 'Cadeira rústica', category: 'Medieval', icon: '🪑', collider: 'box', surface: 'wood',
  build: () => {
    const g = grp(); const w = M.wood(); const d = M.woodDark();
    B(g, 0.46, 0.05, 0.44, w, 0, 0.45, 0); legs4(g, 0.46, 0.44, 0.45, 0.025, d, 0.04, true);
    for (const x of [-0.2, 0.2]) B(g, 0.05, 0.6, 0.05, d, x, 0.45, -0.2);
    for (const y of [0.65, 0.85, 1.0]) B(g, 0.45, 0.06, 0.03, w, 0, y, -0.2);
    return g;
  },
});
def('candle', {
  label: 'Vela', category: 'Medieval', icon: '🕯️', collider: 'none',
  light: { color: '#ffb46b', intensity: 1.2, distance: 4, offset: [0, 0.3, 0], animation: 'flicker' },
  build: () => { const g = grp(); C(g, 0.06, 0.07, 0.02, M.gold(), 0, 0, 0, 12); candleAt(g, 0, 0.02, 0, 0.2, 0.03); return g; },
});
def('candelabra', {
  label: 'Candelabro de pé', category: 'Medieval', icon: '🕎', collider: 'box',
  light: { color: '#ffb46b', intensity: 3, distance: 7, offset: [0, 1.65, 0], animation: 'flicker' },
  build: () => {
    const g = grp(); const gold = M.gold();
    P(g, lathe('candbase', [[0, 0], [0.18, 0], [0.16, 0.05], [0.05, 0.1], [0.03, 0.2], [0, 0.2]], 16), gold);
    C(g, 0.022, 0.022, 1.3, gold, 0, 0.2, 0, 8);
    rod(g, [-0.25, 1.48, 0], [0.25, 1.48, 0], 0.016, gold);
    for (const x of [-0.25, 0, 0.25]) { C(g, 0.045, 0.03, 0.04, gold, x, x === 0 ? 1.5 : 1.48, 0, 10); candleAt(g, x, (x === 0 ? 1.54 : 1.52), 0, 0.16, 0.022); }
    for (const x of [-0.25, 0.25]) rod(g, [x, 1.48, 0], [x * 0.3, 1.3, 0], 0.012, gold);
    return g;
  },
});
def('torch-wall', {
  label: 'Tocha de parede', category: 'Medieval', icon: '🔥', collider: 'none',
  light: { color: '#ff9a4a', intensity: 4, distance: 9, offset: [0, 2.05, 0.28], animation: 'flicker' },
  emitter: { effect: 'fire', offset: [0, 1.95, 0.28], size: [0.14, 0.45, 0.14], intensity: 0.5, color: '#ff8a3d' },
  build: () => {
    const g = grp(); const iron = M.iron();
    B(g, 0.12, 0.25, 0.03, iron, 0, 1.55, 0);
    rod(g, [0, 1.62, 0.02], [0, 1.7, 0.22], 0.015, iron);
    P(g, tor(0.05, 0.012, 6, 14), iron, 0, 1.72, 0.25, PI / 2);
    const st = P(g, cyl(0.03, 0.02, 0.42, 8), surf('wood', 1, 1, '#5a3a22'), 0, 1.78, 0.27);
    st.rotation.x = 0.25;
    P(g, cyl(0.05, 0.035, 0.1, 10), std('#3a2a1a', 1), 0, 1.98, 0.31, 0.25);
    flame(g, 0, 2.02, 0.325, 1.7); // V6 (16): chama fixa (as tochas dos geradores não têm partículas; antes ficavam apagadas)
    return g;
  },
});
// V6 (16): poste de madeira com lampião pendurado — praças e ruas medievais (antes usavam a tocha de PAREDE solta no ar)
def('lantern-post', {
  label: 'Poste com lampião', category: 'Medieval', icon: '🏮', collider: 'box', surface: 'wood',
  light: { color: '#ffb46b', intensity: 4, distance: 10, offset: [0.42, 2.1, 0], animation: 'flicker' },
  build: () => {
    const g = grp(); const iron = M.iron();
    B(g, 0.34, 0.16, 0.34, M.stone(), 0, 0, 0);
    B(g, 0.13, 2.45, 0.13, surf('wood', 1, 1, '#5a3a22'), 0, 0.16, 0);
    B(g, 0.18, 0.05, 0.18, iron, 0, 2.6, 0);
    rod(g, [0, 2.5, 0], [0.46, 2.5, 0], 0.022, iron, 6);
    rod(g, [0.03, 2.22, 0], [0.32, 2.49, 0], 0.014, iron, 6);
    rod(g, [0.42, 2.49, 0], [0.42, 2.36, 0], 0.008, iron, 4);
    P(g, cone(0.12, 0.09, 4), iron, 0.42, 2.32, 0, 0, PI / 4);
    B(g, 0.15, 0.21, 0.15, glow('#ffc070', 2.2, '#ffd9a0'), 0.42, 2.07, 0);
    B(g, 0.17, 0.03, 0.17, iron, 0.42, 2.04, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(g, 0.016, 0.21, 0.016, iron, 0.42 + sx * 0.077, 2.07, sz * 0.077);
    return g;
  },
});
def('chandelier', {
  label: 'Lustre de velas (teto 3 m)', category: 'Medieval', icon: '🕯️', collider: 'none',
  light: { color: '#ffb46b', intensity: 6, distance: 11, offset: [0, 2.35, 0], animation: 'flicker' },
  build: () => {
    const g = grp(); const iron = M.iron();
    P(g, tor(0.55, 0.025, 6, 32), iron, 0, 2.3, 0, PI / 2);
    for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; rod(g, [Math.cos(a) * 0.55, 2.3, Math.sin(a) * 0.55], [0, 3.0, 0], 0.008, iron); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; C(g, 0.035, 0.025, 0.03, iron, Math.cos(a) * 0.55, 2.31, Math.sin(a) * 0.55, 8); candleAt(g, Math.cos(a) * 0.55, 2.34, Math.sin(a) * 0.55, 0.14, 0.02); }
    return g;
  },
});
def('banner', {
  label: 'Estandarte', category: 'Medieval', icon: '🚩', defaults: { color: '#7a1420' }, collider: 'box',
  build: p => {
    const g = grp(); const wd = M.woodDark();
    C(g, 0.03, 0.04, 2.6, wd, 0, 0, 0, 8);
    rod(g, [-0.45, 2.45, 0.03], [0.45, 2.45, 0.03], 0.02, wd);
    P(g, sph(0.05, 10, 8), M.gold(), 0, 2.62, 0);
    // V5 (53): letreiro de estabelecimento medieval — texto opcional (até 3 linhas) com fonte/cor editáveis
    const lines = p.text ? String(p.text).replace(/\r/g, '').split('\n').filter(l => l.trim()).map(l => l.slice(0, 12)).slice(0, 3) : [];
    const tc = p.textColor || '#d9b24a';
    const key = 'banner' + p.color + (lines.length ? `:${lines.join('|')}:${p.font || ''}:${tc}` : '');
    const cloth = mat(key, () => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.95, map: ctex(key, 256, 384, (c, w, h) => {
      c.fillStyle = p.color; c.fillRect(0, 0, w, h);
      c.fillStyle = '#d9b24a'; c.fillRect(0, 0, w, 14); c.fillRect(0, 0, 10, h); c.fillRect(w - 10, 0, 10, h);
      if (lines.length) {
        // brasão menor em cima, nome do lugar embaixo
        c.save(); c.translate(w / 2, 40); c.scale(0.55, 0.55); c.translate(-w / 2, -60);
      }
      c.beginPath(); c.moveTo(w / 2, 90); c.lineTo(w / 2 + 60, 150); c.lineTo(w / 2 + 40, 250); c.lineTo(w / 2, 290); c.lineTo(w / 2 - 40, 250); c.lineTo(w / 2 - 60, 150); c.closePath(); c.fill();
      c.fillStyle = p.color; c.beginPath(); c.arc(w / 2, 190, 26, 0, PI * 2); c.fill();
      if (lines.length) {
        c.restore();
        const fs = Math.max(26, Math.min(54, Math.floor(210 / Math.max(...lines.map(l => l.length), 3) * 1.6)));
        c.fillStyle = tc; c.font = `bold ${fs}px ${signFont(p.font || '', 'Georgia, "Times New Roman", serif')}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 4;
        lines.forEach((l, i) => c.fillText(l, w / 2, 230 + (i - (lines.length - 1) / 2) * (fs + 8), w - 30));
      }
    }) }));
    const geo2 = geo('bannercloth', () => {
      const pg = new THREE.PlaneGeometry(0.85, 1.4, 8, 12);
      const pos = pg.attributes.position;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); pos.setZ(i, Math.sin(x * 6 + y * 2) * 0.03); if (y < -0.6) pos.setY(i, y - Math.abs(x) * 0.25 + 0.1); }
      pg.computeVertexNormals();
      return pg;
    });
    P(g, geo2, cloth, 0, 1.75, 0.04);
    return g;
  },
});
def('weapon-rack', {
  label: 'Suporte de armas', category: 'Medieval', icon: '⚔️', collider: 'box',
  build: () => {
    const g = grp(); const wd = M.woodDark(); const st = M.steel();
    for (const x of [-0.6, 0.6]) B(g, 0.08, 1.6, 0.3, wd, x, 0, 0);
    B(g, 1.3, 0.06, 0.3, wd, 0, 0.15, 0); B(g, 1.3, 0.06, 0.12, wd, 0, 1.3, -0.08);
    for (let i = 0; i < 4; i++) {
      const x = -0.45 + i * 0.3;
      if (i % 2 === 0) { rod(g, [x, 0.21, 0.05], [x, 1.5, -0.05], 0.018, wd); P(g, cone(0.04, 0.25, 4), st, x, 1.6, -0.06); }
      else { B(g, 0.05, 0.9, 0.01, st, x, 0.45, 0.04); B(g, 0.2, 0.04, 0.04, M.gold(), x, 0.42, 0.04); B(g, 0.035, 0.22, 0.035, std('#4a2a1a', 0.8), x, 0.2, 0.04); }
    }
    return g;
  },
});
def('armor-stand', {
  label: 'Armadura em suporte', category: 'Medieval', icon: '🛡️', collider: 'box',
  build: () => {
    const g = grp(); const st = M.steel();
    C(g, 0.25, 0.28, 0.06, M.woodDark(), 0, 0, 0, 16);
    C(g, 0.03, 0.03, 1.1, M.woodDark(), 0, 0.06, 0, 8);
    P(g, lathe('cuirass', [[0.0, 0.0], [0.22, 0.02], [0.26, 0.25], [0.24, 0.5], [0.15, 0.55], [0, 0.56]], 18), st, 0, 1.05, 0, 0, 0, 0, 1, 1, 0.75);
    for (const x of [-0.3, 0.3]) P(g, sph(0.1, 12, 8), st, x, 1.55, 0, 0, 0, 0, 1, 0.8, 1);
    P(g, lathe('helm', [[0.0, 0], [0.13, 0], [0.14, 0.12], [0.11, 0.24], [0, 0.27]], 16), st, 0, 1.63, 0);
    B(g, 0.2, 0.02, 0.02, M.dark(), 0, 1.75, 0.12);
    P(g, lathe('skirt', [[0.2, 0], [0.26, -0.3], [0.25, -0.31], [0.19, -0.01]], 18), st, 0, 1.06, 0, 0, 0, 0, 1, 1, 0.8);
    return g;
  },
});
def('hay-bale', {
  label: 'Fardo de feno', category: 'Medieval', icon: '🌾', collider: 'box', surface: 'grass',
  build: () => { const g = grp(); B(g, 1.0, 0.5, 0.55, surf('thatch', 1, 1), 0, 0, 0); for (const x of [-0.25, 0.25]) B(g, 0.02, 0.52, 0.57, std('#6a5a3a', 1), x, -0.01, 0); return g; },
});
// V7 (W2c, 16): feirinhas — 17 tipos de mercadoria × 4 estilos (engine/assetStalls.js; params.kind / style / color)
def('market-stall', {
  label: 'Barraca de feira', category: 'Medieval', icon: '🏪', defaults: { color: '#b02a2a' }, collider: 'box',
  build: p => buildStall(p),
});
// V7 (W2c, 24): estátuas modeladas (16 tipos, `params.kind` / `params.material`) em engine/assetStatues.js
def('statue', {
  label: 'Estátua', category: 'Medieval', icon: '🗿', collider: 'box', surface: 'stone',
  build: p => buildStatue(p),
});
def('cauldron', {
  label: 'Caldeirão', category: 'Medieval', icon: '🧪', collider: 'box',
  light: { color: '#60ff70', intensity: 1.5, distance: 4, offset: [0, 0.8, 0], animation: 'pulse' },
  emitter: { effect: 'magic', offset: [0, 0.6, 0], size: [0.5, 0.8, 0.5], intensity: 0.4, color: '#7dff6a' },
  build: () => {
    const g = grp(); const iron = M.iron();
    P(g, lathe('cauldron', [[0.0, 0.08], [0.25, 0.1], [0.4, 0.3], [0.42, 0.45], [0.35, 0.62], [0.38, 0.66], [0.36, 0.68], [0.32, 0.64], [0.38, 0.45], [0.36, 0.3], [0.22, 0.14], [0, 0.12]], 22), std('#26282b', 0.55, 0.8, { side: THREE.DoubleSide }));
    C(g, 0.33, 0.33, 0.01, glow('#3cff4a', 2.2, '#0a3a0a'), 0, 0.58, 0, 22);
    for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; rod(g, [Math.cos(a) * 0.25, 0.15, Math.sin(a) * 0.25], [Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], 0.03, iron); }
    return g;
  },
});
const cageBars = (g, w, h, n = 7) => {
  const iron = M.iron();
  B(g, w + 0.06, 0.06, w + 0.06, iron, 0, 0, 0); B(g, w + 0.06, 0.06, w + 0.06, iron, 0, h, 0);
  for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) {
    const t = -w / 2 + (i + 0.5) * w / n;
    const [x, z] = [[t, w / 2], [w / 2, t], [t, -w / 2], [-w / 2, t]][s];
    C(g, 0.015, 0.015, h, iron, x, 0.03, z, 6);
  }
};
def('cage', { label: 'Jaula', category: 'Medieval', icon: '⛓️', collider: 'box', build: () => { const g = grp(); cageBars(g, 1.2, 1.8); return g; } });
def('cage-hanging', {
  label: 'Gaiola pendurada', category: 'Terror', icon: '⛓️', collider: 'none',
  build: () => { const g = grp(); const c = grp(); c.position.y = 1.0; g.add(c); cageBars(c, 0.8, 1.5, 6); P(c, cone(0.58, 0.3, 4), M.iron(), 0, 1.68, 0, 0, PI / 4); C(g, 0.01, 0.01, 0.35, M.iron(), 0, 2.85, 0, 4); return g; },
});
def('altar', {
  label: 'Altar', category: 'Medieval', icon: '🛐', collider: 'box', surface: 'stone',
  build: () => {
    const g = grp();
    B(g, 1.8, 0.15, 1.0, M.stone(), 0, 0, 0);
    B(g, 1.5, 0.85, 0.7, M.stone(), 0, 0.15, 0);
    B(g, 1.6, 0.08, 0.8, M.stoneSmooth(), 0, 1.0, 0);
    B(g, 0.5, 0.005, 0.82, M.fabric('#6a1a2a'), 0, 1.08, 0);
    P(g, box(0.5, 0.6, 0.005), M.fabric('#6a1a2a'), 0, 0.78, 0.41);
    for (const x of [-0.6, 0.6]) candleAt(g, x, 1.08, -0.2, 0.25, 0.035);
    return g;
  },
});
def('rug', {
  label: 'Tapete', category: 'Medieval', icon: '🟥', defaults: { color: '#7a1f24' }, collider: 'none', surface: 'carpet',
  build: p => { const g = grp(); decal(g, 'rug' + p.color, 2.0, 3.0, drawRug(p.color), { y: 0.006 }); return g; },
});
def('tent', {
  label: 'Tenda', category: 'Medieval', icon: '⛺', defaults: { color: '#b8a27a' }, collider: 'box',
  build: p => {
    const g = grp();
    const cloth = mat('tent' + p.color, () => new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.95, side: THREE.DoubleSide }));
    const tri = (k, pts) => geo('tri' + k, () => new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))));
    // lona em V ao longo de Z (frente +Z), fundo fechado, abas da porta abertas
    P(g, ext('tent', [[-1.25, 0], [0, 1.6], [1.25, 0], [1.2, 0], [0, 1.53], [-1.2, 0]], 2.8, 0), cloth, 0, 0, 0);
    P(g, tri('tentback', [[-1.22, 0], [0, 1.56], [1.22, 0]]), cloth, 0, 0, -1.39);
    P(g, tri('tentflapL', [[-1.22, 0], [0, 1.56], [-0.5, 0]]), cloth, 0, 0, 1.39);
    P(g, tri('tentflapR', [[0.5, 0], [0, 1.56], [1.22, 0]]), cloth, 0, 0, 1.39);
    P(g, tri('tentin', [[-0.55, 0], [0, 1.5], [0.55, 0]]), std('#140e0a', 1), 0, 0.005, 1.3);
    for (const z of [-1.45, 1.45]) rod(g, [0, 0, z], [0, 1.72, z], 0.03, M.woodDark());
    rod(g, [0, 1.61, -1.5], [0, 1.61, 1.5], 0.025, M.woodDark());
    for (const sx of [-1, 1]) for (const z of [-1.2, 1.2]) rod(g, [sx * 0.9, 0.42, z], [sx * 1.45, 0, z], 0.008, std('#cbbf9a', 1));
    return g;
  },
});
def('sack', {
  label: 'Saco', category: 'Medieval', icon: '💰', collider: 'box',
  // V8 (2.4b): saquinho de item largado (inventory.dropped) mostra o modelo real do item (inventory/groundView.js)
  build: (p, ctx) => {
    const plain = () => { const g = grp(); const m = std('#a68a5a', 0.95); P(g, blob(42, 2, 0.12, true), m, 0, 0.3, 0, 0, 0, 0, 0.32, 0.38, 0.28); P(g, cyl(0.05, 0.1, 0.15, 10), m, 0, 0.68, 0); P(g, tor(0.06, 0.012, 6, 12), std('#5a4a2a', 1), 0, 0.68, 0, PI / 2); return g; };
    return ctx?.entity?.inventory?.dropped ? droppedSackView(plain, ctx) : plain();
  },
});
def('tavern-bar', {
  label: 'Balcão de taverna', category: 'Medieval', icon: '🍻', collider: 'box', surface: 'wood',
  build: () => {
    const g = grp(); const w = surf('wood', 2, 1); const d = M.woodDark();
    B(g, 3.0, 1.0, 0.6, d, 0, 0, 0);
    B(g, 3.1, 0.07, 0.75, w, 0, 1.0, 0.05);
    for (let i = 0; i < 6; i++) B(g, 0.46, 0.8, 0.02, w, -1.25 + i * 0.5, 0.1, 0.301);
    const bottles = colored('barbottles', add => { const r = rng(17); for (let i = 0; i < 9; i++) { const c = ['#2a5a2a', '#5a2a1a', '#2a2a5a', '#7a6a2a'][i % 4]; const x = -1.3 + i * 0.32 + r() * 0.05; add(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 8), c, x, 1.17, -0.15); add(new THREE.CylinderGeometry(0.012, 0.03, 0.08, 8), c, x, 1.31, -0.15); } });
    P(g, bottles, vcol(0.15, 0.1));
    return g;
  },
});
def('pottery', {
  label: 'Ânfora / vaso', category: 'Medieval', icon: '🏺', defaults: { color: '#b0603a' }, collider: 'box',
  interact: { type: 'destructible', state: 'intact', hp: 2, maxHp: 2 },
  build: p => { const g = grp(); P(g, lathe('amphora', [[0, 0], [0.1, 0], [0.22, 0.2], [0.24, 0.38], [0.16, 0.6], [0.07, 0.7], [0.08, 0.78], [0.06, 0.79], [0, 0.75]], 18), std(p.color, 0.75)); for (const x of [-0.12, 0.12]) P(g, tor(0.06, 0.015, 6, 12, PI), std(p.color, 0.75), x, 0.66, 0, 0, 0, x > 0 ? -PI / 2 : PI / 2); return g; },
});
def('shelf-potions', {
  label: 'Prateleira de poções', category: 'Medieval', icon: '⚗️', collider: 'box',
  build: () => {
    const g = grp(); const w = M.woodDark();
    for (const x of [-0.6, 0.6]) B(g, 0.05, 1.5, 0.3, w, x, 0, 0);
    for (let i = 0; i < 4; i++) B(g, 1.25, 0.04, 0.3, w, 0, 0.1 + i * 0.45, 0);
    const cols = ['#ff3a5a', '#3affb0', '#5a8aff', '#ffcf3a', '#c05aff'];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) {
      const x = -0.45 + i * 0.22, y = 0.14 + j * 0.45, c = cols[(i + j) % 5];
      P(g, sph(0.06, 10, 8), glow(c, 1.4, c), x, y + 0.06, 0);
      C(g, 0.018, 0.022, 0.08, std('#cfe6ee', 0.05), x, y + 0.11, 0, 8);
    }
    return g;
  },
});

// ======================== NATUREZA
def('rock', { label: 'Pedra', category: 'Natureza', icon: '🪨', defaults: { seed: 1 }, collider: 'box', surface: 'stone', build: p => { const g = grp(); P(g, blob(p.seed || 1, 2, 0.35), M.rock(), 0, 0.16, 0, 0, (p.seed || 1) * 1.3, 0, 0.36, 0.3, 0.32); return g; } });
def('boulder', { label: 'Rochedo', category: 'Natureza', icon: '🪨', defaults: { seed: 4 }, collider: 'box', surface: 'stone', build: p => { const g = grp(); P(g, blob((p.seed || 4) + 50, 3, 0.4), M.rock(), 0, 0.5, 0, 0, (p.seed || 4), 0, 0.82, 0.85, 0.75); return g; } });
def('rock-cluster', {
  label: 'Grupo de pedras', category: 'Natureza', icon: '🪨', defaults: { seed: 9 }, collider: 'box', surface: 'stone',
  build: p => { const g = grp(); const r = rng(p.seed || 9); for (let i = 0; i < 6; i++) { const s = 0.14 + r() * 0.3; P(g, blob(200 + i + (p.seed || 0) * 10, 2, 0.35), M.rock(), (r() - 0.5) * 1.0, s * 0.35, (r() - 0.5) * 1.0, 0, r() * 6, 0, s, s * 0.75, s * 0.9); } return g; },
});
def('log', {
  label: 'Tronco caído', category: 'Natureza', icon: '🪵', collider: 'box', surface: 'wood',
  build: () => { const g = grp(); const bark = surf('wood', 1, 2, '#6a4a32'); P(g, cyl(0.22, 0.26, 2.4, 12), bark, 0, 0.24, 0, 0, 0, PI / 2); for (const x of [-1.2, 1.2]) P(g, cyl(x > 0 ? 0.22 : 0.26, x > 0 ? 0.22 : 0.26, 0.01, 12), std('#c49a6a', 0.8), x * 1.002, 0.24, 0, 0, 0, PI / 2); P(g, cyl(0.06, 0.08, 0.5, 6), bark, 0.4, 0.45, 0.1, 0.4, 0, 0.7); return g; },
});
def('stump', {
  label: 'Toco', category: 'Natureza', icon: '🪵', collider: 'box', surface: 'wood',
  build: () => { const g = grp(); const bark = surf('wood', 1, 1, '#6a4a32'); C(g, 0.26, 0.32, 0.5, bark, 0, 0, 0, 12); C(g, 0.26, 0.26, 0.01, std('#c49a6a', 0.8), 0, 0.5, 0, 12); for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + 0.4; const o = P(g, cone(0.08, 0.5, 6), bark, Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.3); o.scale.set(1, 0.55, 1); o.rotation.set(Math.sin(a) * 1.3, 0, -Math.cos(a) * 1.3); } return g; },
});
// V5 (106): o arbusto é desenhado pela floresta instanciada (engine/nature.js): folhas em cartões, vento, estação,
// neve e fogo como as árvores. params: seed, color, kind ('auto' | 'deciduous' | 'evergreen'), size.
def('bush', {
  label: 'Arbusto', category: 'Natureza', icon: '🌳', defaults: { seed: 3, color: '#3d6b2f' }, collider: 'box', surface: 'grass',
  build: (p, ctx) => buildShrub(p, ctx),
});
/** V9 (4.1): canteiro — terra com torrões, flores do bakeFlower nas 5 cores da peça e folhagem caindo na beirada. */
function flowerBed(out, seed) {
  const R = K.prng(seed), N = 14, rim = [], mid = [], soil = [], earth = '#4a3524';
  for (let i = 0; i < N; i++) {
    const a = i / N * PI * 2, k = 0.3 * (0.74 + R() * 0.4);
    rim.push([Math.cos(a) * k, 0.001, Math.sin(a) * k]); mid.push([Math.cos(a + 0.2) * k * 0.55, 0.028 + R() * 0.014, Math.sin(a + 0.2) * k * 0.55]);
  }
  soil.push([0, 0.05, 0], ...mid, ...rim);
  const T = [];
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; T.push([0, 1 + j, 1 + i], [1 + i, 1 + j, 1 + N + i], [1 + j, 1 + N + j, 1 + N + i]); }
  K.patch(out, soil, T, soil.map((_, i) => K.shade(earth, i > N ? 0.7 : 0.85 + R() * 0.4)), { up: [0, 1, 0] });
  for (let i = 0; i < 10; i++) {   // torrões
    const a = R() * PI * 2, d = 0.06 + R() * 0.22, x = Math.cos(a) * d, z = Math.sin(a) * d, w = 0.014 + R() * 0.014, y = 0.05 - d * 0.09;
    K.patch(out, [[x, y + w, z], [x + w, y, z + w * 0.3], [x - w * 0.6, y, z + w], [x - w * 0.5, y, z - w]], [[0, 2, 1], [0, 3, 2], [0, 1, 3]], [K.shade('#6a4c30', 1.1), K.rgb(earth), K.rgb(earth), K.rgb(earth)], { up: [0, 1, 0] });
  }
  const kinds = [['poppy', '#ff4a6a', 0.8], ['buttercup', '#ffd23a', 0.84], ['daisy', '#ffffff', 0.84], ['lavender', '#b05aff', 0.48], ['poppy', '#ff8a2a', 0.76]];
  for (let i = 0; i < 17; i++) {   // espiral: espalha sem amontoar
    const a = i * 2.39996 + R() * 0.4, d = 0.27 * Math.sqrt((i + 0.5) / 17) + (R() - 0.5) * 0.03, [sp, color, sc] = kinds[(i * 2) % 5];
    bakeFlower(out, SPECIES[SPECIES_INDEX[sp]], K.rgb(color), Math.cos(a) * d, 0.04 - d * 0.08, Math.sin(a) * d, R() * PI * 2, sc * (0.82 + R() * 0.3));
  }
  for (let i = 0; i < 28; i++) {   // folhagem: cobre a terra e cai sobre a beirada
    const a = i * 2.39996 + R() * 0.3, d = i < 20 ? 0.23 + R() * 0.06 : 0.07 + R() * 0.11;
    K.leafStrip(out, { base: [Math.cos(a) * d, 0.035, Math.sin(a) * d], yaw: a, el: 0.6 + R() * 0.55, len: 0.13 + R() * 0.07, width: 0.05, droop: 1.6 + R() * 0.5, segs: 3, cols: 2, color: K.shade('#3d7a2f', 0.85 + R() * 0.45) });
  }
}
def('flowers', {
  label: 'Canteiro de flores', category: 'Natureza', icon: '🌼', defaults: { seed: 5 }, collider: 'none', surface: 'grass',
  build: p => {
    const g = grp();
    P(g, K.plantGeometry('pack:flowers:' + (p.seed || 5), out => flowerBed(out, p.seed || 5)), vcol(0.8));
    return g;
  },
});
/**
 * V9 (4.1): chapéu de cogumelo em perfil curvo com a borda irregular (uv para a textura das pintas: v = 1 no alto).
 * r = raio; top/rim = alturas do alto e da borda.
 */
function mushCap(out, x, z, { r, top, rim, n = 16, seed = 1 }) {
  const R = K.prng(seed), ph = R() * PI * 2, h = top - rim;
  const prof = [[0, 1, 1], [0.42, 0.9, 0.9], [0.74, 0.66, 0.78], [0.95, 0.3, 0.66], [1, 0.02, 0.56], [0.92, -0.14, 0.5]];
  const edge = Array.from({ length: n }, (_, j) => 1 + 0.055 * Math.sin(j / n * PI * 6 + ph) + (R() - 0.5) * 0.05);
  const rows = prof.map(([k, y]) => Array.from({ length: n + 1 }, (_, j) => {
    const a = j / n * PI * 2, q = r * k * (1 + (edge[j % n] - 1) * k);
    return [x + Math.cos(a) * q, rim + h * y + h * 0.12 * k * k * Math.sin(a * 2 + ph), z + Math.sin(a) * q];
  }));
  K.grid(out, rows, K.rgb('#ffffff'), { uvs: prof.map(([, , v]) => Array.from({ length: n + 1 }, (_, j) => [j / n, v])) });
}
/** Lamelas por baixo do chapéu (dentes alternados) e pé torto, engrossado embaixo. */
function mushStem(out, x, z, { r, rim, h, foot, neck, color, gill, n = 24, sides = 9, segs = 5, seed = 1 }) {
  const ph = K.prng(seed + 7)() * PI * 2;
  const ring = (k, y, alt) => Array.from({ length: n }, (_, j) => { const a = j / n * PI * 2; return [x + Math.cos(a) * r * k, y - (j % 2 ? alt : 0), z + Math.sin(a) * r * k]; });
  const low = ring(0.92, rim - h * 0.14, r * 0.05), high = ring(0.24, rim + h * 0.2, r * 0.03);
  K.grid(out, [low, high], [0, 1].map(i => Array.from({ length: n }, (_, j) => K.shade(gill, (j % 2 ? 0.68 : 1.08) * (i ? 0.85 : 1)))), { closed: true });
  K.stem(out, { pts: K.curve([[x, 0, z], [x + Math.cos(ph) * foot * 0.3, rim * 0.5, z + Math.sin(ph) * foot * 0.3], [x, rim + h * 0.3, z]], segs), r0: foot, r1: neck, sides, flare: 0.35, color });
}
const MUSH = [[0, 0, 1], [0.2, 0.1, 0.6], [-0.15, 0.18, 0.45]];
def('mushroom', {
  label: 'Cogumelo', category: 'Natureza', icon: '🍄', collider: 'none',
  build: () => {
    const g = grp();
    const cap = mat('mushcap', () => new THREE.MeshStandardMaterial({ roughness: 0.6, map: ctex('mushcap', 128, 64, (c, w, h) => { c.fillStyle = '#c21a1a'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; for (let i = 0; i < 16; i++) { c.beginPath(); c.arc((i * 37) % w, 8 + (i * 13) % 30, 4, 0, PI * 2); c.fill(); } }) }));
    P(g, K.plantGeometry('pack:mushroom-cap', out => MUSH.forEach(([x, z, s], i) => mushCap(out, x, z, { r: 0.13 * s, top: 0.321 * s, rim: 0.238 * s, seed: i + 3 }))), cap);
    P(g, K.plantGeometry('pack:mushroom-stem', out => MUSH.forEach(([x, z, s], i) => mushStem(out, x, z, { r: 0.13 * s, rim: 0.238 * s, h: 0.083 * s, foot: 0.048 * s, neck: 0.032 * s, color: '#efe8d8', gill: '#d9cbb0', seed: i + 3 }))), vcol(0.7));
    return g;
  },
});
def('mushroom-glow', {
  label: 'Cogumelos luminosos', category: 'Natureza', icon: '🍄', defaults: { color: '#3ae8ff' }, collider: 'none',
  light: { color: '#3ae8ff', intensity: 1.6, distance: 4.5, offset: [0, 0.4, 0], animation: 'pulse' },
  build: p => {
    const g = grp(); const r = rng(8);
    const list = Array.from({ length: 7 }, () => { const s = 0.4 + r() * 0.7, x = (r() - 0.5) * 0.6, z = (r() - 0.5) * 0.6; return [x, z, s]; });
    P(g, K.plantGeometry('pack:mushglow-cap', out => list.forEach(([x, z, s], i) => mushCap(out, x, z, { r: 0.09 * s, top: 0.345 * s, rim: 0.29 * s, n: 11, seed: i + 11 }))), glow(p.color, 2.5, p.color));
    P(g, K.plantGeometry('pack:mushglow-stem', out => list.forEach(([x, z, s], i) => mushStem(out, x, z, { r: 0.09 * s, rim: 0.29 * s, h: 0.055 * s, foot: 0.033 * s, neck: 0.022 * s, color: '#d8e8e0', gill: '#b8d8d4', n: 12, sides: 6, segs: 3, seed: i + 11 }))), vcol(0.6));
    return g;
  },
});
def('crystal', {
  label: 'Cristais', category: 'Natureza', icon: '💎', defaults: { color: '#a46bff' }, collider: 'box',
  light: { color: '#b48aff', intensity: 2, distance: 5, offset: [0, 0.6, 0], animation: 'pulse' },
  build: p => {
    const g = grp(); const r = rng(13);
    const m = mat('crystal' + p.color, () => new THREE.MeshStandardMaterial({ color: p.color, emissive: new THREE.Color(p.color), emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88, flatShading: true }));
    for (let i = 0; i < 7; i++) {
      const h = 0.4 + r() * 0.9, rad = 0.07 + r() * 0.08;
      const c = grp();
      P(c, cyl(rad, rad * 1.1, h, 6), m, 0, h / 2, 0);
      P(c, cone(rad, rad * 2.2, 6), m, 0, h + rad * 1.1, 0);
      c.position.set((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5);
      c.rotation.set((r() - 0.5) * 0.8, r() * 3, (r() - 0.5) * 0.8);
      g.add(c);
    }
    P(g, blob(77, 1, 0.3), M.rock(), 0, 0.05, 0, 0, 0, 0, 0.4, 0.2, 0.4);
    return g;
  },
});
/**
 * V9 (4.1): 9 frondes arqueadas com pares de folíolos, abertas em leque para −z (a caixa da peça sempre foi quase toda
 * desse lado); as duas últimas são as novas, em pé. [desvio do −z (rad), elevação, comprimento, queda]
 */
const FERN = [[-1.2, 1.5, 0.52, 1.2], [-0.82, 1.32, 0.62, 1.45], [-0.45, 1.06, 0.68, 1.65], [0.0, 0.92, 0.68, 1.65], [0.45, 1.08, 0.68, 1.7], [0.82, 1.32, 0.62, 1.45], [1.2, 1.5, 0.52, 1.2], [-0.25, 1.48, 0.76, 0.8], [0.28, 1.54, 0.82, 0.9]];
function fernClump(out) {
  const R = K.prng(31);
  FERN.forEach(([off, el, len, droop], i) => K.frond(out, { base: [0, 0.01, 0], yaw: -PI / 2 + off + (R() - 0.5) * 0.15, el, len, droop, pairs: 12, sweep: 0.55, leaf: 0.118, leafW: 0.048, color: K.shade('#3d7a2f', 0.9 + R() * 0.3 + (i > 6 ? 0.2 : 0)), tip: '#79b04a' }));
}
def('fern', {
  label: 'Samambaia', category: 'Natureza', icon: '🌿', collider: 'none', surface: 'grass',
  build: () => {
    const g = grp();
    P(g, K.plantGeometry('pack:fern', fernClump), vcol(0.85)).castShadow = false;
    return g;
  },
});
/** V9 (4.1): saguaro — 12 costelas reais, braços em curva contínua, espinhos em cruz e flor no topo. */
function saguaro(out) {
  const green = '#4a8a3a', ridge = '#6aa84c', spine = { every: 1, len: 0.024, color: '#e8dcb0' };
  K.ribbed(out, { pts: [[0, -0.01, 0], [0.006, 0.6, 0], [-0.006, 1.2, 0], [0, 1.72, 0]], r: 0.142, r1: 0.128, ribs: 12, depth: 0.2, segs: 2, color: green, ridge, spines: spine });
  K.ribbed(out, { pts: [[0.1, 0.85, 0], [0.26, 0.87, 0], [0.31, 1.03, 0], [0.31, 1.34, 0]], r: 0.092, r1: 0.084, ribs: 8, depth: 0.2, segs: 2, color: green, ridge, spines: { ...spine, every: 3 } });
  K.ribbed(out, { pts: [[-0.1, 1.09, 0], [-0.24, 1.12, 0], [-0.285, 1.26, 0], [-0.285, 1.53, 0]], r: 0.082, r1: 0.075, ribs: 8, depth: 0.2, segs: 2, color: green, ridge, spines: { ...spine, every: 3 } });
  for (let i = 0; i < 7; i++) K.leafStrip(out, { base: [0, 1.822, 0], yaw: i / 7 * PI * 2, el: 0.75, len: 0.105, width: 0.055, droop: 0.2, segs: 2, color: '#ff5a8a', tip: '#ffc0d4', dark: 0.1 });
}
def('cactus', {
  label: 'Cacto', category: 'Natureza', icon: '🌵', collider: 'box', surface: 'sand',
  build: () => {
    const g = grp();
    P(g, K.plantGeometry('pack:cactus', saguaro), vcol(0.7));
    return g;
  },
});
/** V9 (4.1): juncos em lâminas e 8 taboas (espiga aveludada de perfil irregular com ponta fina). */
function reedBed(out) {
  const r = rng(21), spot = () => [(r() - 0.5) * 0.66, 0, (r() - 0.5) * 0.66 - 0.035];   // sorteio do canteiro (dentro da caixa de sempre)
  for (let i = 0; i < 30; i++) K.leafStrip(out, { base: spot(), yaw: r() * PI * 2, el: 1.46 + r() * 0.12, len: 0.82 + r() * 0.72, width: 0.026 + r() * 0.012, droop: 0.08 + r() * 0.3, fold: 0.3, segs: 5, cols: 2, twist: (r() - 0.5) * 1.8, color: K.shade('#7a8a3a', 0.8 + r() * 0.45), tip: '#b0a85a', profile: s => s >= 1 ? 0 : s <= 0 ? 0.7 : 1 - s * s * 0.65 });
  const prof = [[0.55, 0], [1, 0.1], [1.08, 0.4], [1.0, 0.7], [0.9, 0.9], [0.42, 1]];
  for (let i = 0; i < 8; i++) {
    const at = spot(), h = 0.92 + r() * 0.45, lean = [(r() - 0.5) * 0.14, (r() - 0.5) * 0.14];
    const top = [at[0] + lean[0], h, at[2] + lean[1]], dir = K.vec.norm([lean[0], h * 0.5, lean[1]]);
    K.stem(out, { pts: K.curve([at, [at[0] + lean[0] * 0.3, h * 0.55, at[2] + lean[1] * 0.3], top], 4), r0: 0.011, r1: 0.007, sides: 4, color: '#8a9246' });
    const F = K.frames([top, K.vec.add(top, dir, 0.16)]);
    const rows = prof.map(([k, t]) => Array.from({ length: 7 }, (_, j) => {
      const a = j / 7 * PI * 2, q = 0.022 * k * (1 + (((j * 3 + i) % 4) - 1.5) * 0.07), c = K.vec.add(top, dir, 0.16 * t);
      return K.vec.add(K.vec.add(c, F[0].a, Math.cos(a) * q), F[0].b, Math.sin(a) * q);
    }));
    K.grid(out, rows, rows.map((row, y) => row.map((_, j) => K.shade('#5a3a22', 0.85 + ((j * 5 + y * 3) % 7) * 0.07))), { closed: true });
    const tip = K.vec.add(top, dir, 0.16);
    K.stem(out, { pts: [tip, K.vec.add(tip, dir, 0.09)], r0: 0.005, r1: 0.001, sides: 3, color: '#c0ae6a' });
  }
}
def('reeds', {
  label: 'Juncos', category: 'Natureza', icon: '🌾', collider: 'none', surface: 'grass',
  build: () => {
    const g = grp();
    P(g, K.plantGeometry('pack:reeds', reedBed), vcol(0.9));
    return g;
  },
});

// ======================== TERROR
const tombShape = [[-0.3, 0], [0.3, 0], [0.3, 0.75], [0.25, 0.87], [0.12, 0.95], [0, 0.97], [-0.12, 0.95], [-0.25, 0.87], [-0.3, 0.75]];
def('tombstone', {
  label: 'Lápide', category: 'Terror', icon: '🪦', collider: 'box', surface: 'stone',
  build: () => { const g = grp(); P(g, ext('tomb', tombShape, 0.12, 0.02, 10), surf('concrete', 1, 1, '#a9a69c'), 0, 0, 0, 0, 0, 0.04); B(g, 0.75, 0.08, 0.3, M.stone(), 0, 0, 0); P(g, plane(0.4, 0.04), M.dark(), 0, 0.7, 0.083); P(g, plane(0.3, 0.03), M.dark(), 0, 0.6, 0.083); return g; },
});
def('tombstone-cross', {
  label: 'Lápide em cruz', category: 'Terror', icon: '✝️', collider: 'box', surface: 'stone',
  build: () => { const g = grp(); const m = surf('concrete', 1, 1, '#a9a69c'); B(g, 0.6, 0.15, 0.4, M.stone(), 0, 0, 0); B(g, 0.14, 1.15, 0.12, m, 0, 0.15, 0); B(g, 0.6, 0.13, 0.12, m, 0, 0.95, 0); return g; },
});
def('grave-dirt', {
  label: 'Cova (monte de terra)', category: 'Terror', icon: '⚰️', collider: 'none', surface: 'dirt',
  build: () => { const g = grp(); P(g, blob(66, 3, 0.12, true), surf('dirt', 1, 1), 0, 0, 0, 0, 0, 0, 0.55, 0.35, 1.1); return g; },
});
def('coffin', {
  label: 'Caixão', category: 'Terror', icon: '⚰️', collider: 'box', surface: 'wood',
  build: () => {
    const g = grp(); const w = surf('wood', 1, 1, '#4a2a1a');
    const pts = [[0, -1.0], [0.24, -1.0], [0.34, 0.45], [0.26, 1.0], [-0.26, 1.0], [-0.34, 0.45], [-0.24, -1.0]];
    const inner = grp(); inner.rotation.x = -PI / 2; g.add(inner);
    P(inner, ext('coffin', pts, 0.38, 0.02, 4), w, 0, 0, 0.19);
    P(inner, ext('coffinlid', pts.map(([x, y]) => [x * 1.05, y * 1.02]), 0.06, 0.02, 4), w, 0, 0, 0.43);
    for (const z of [0.6, -0.3]) P(g, box(0.05, 0.03, 0.04), M.gold(), 0.36, 0.25, z);
    P(g, box(0.25, 0.04, 0.015), M.gold(), 0, 0.47, -0.1, -PI / 2);
    P(g, box(0.04, 0.4, 0.015), M.gold(), 0, 0.475, -0.05, -PI / 2);
    return g;
  },
});
def('cross-wood', {
  label: 'Cruz de madeira', category: 'Terror', icon: '✝️', collider: 'box', surface: 'wood',
  build: () => { const g = grp(); const w = surf('wood', 1, 1, '#5a3a24'); B(g, 0.14, 2.2, 0.12, w, 0, 0, 0); B(g, 0.9, 0.12, 0.12, w, 0, 1.55, 0); return g; },
});
function skull(add, x, y, z, s, ry, rz = 0) {
  add(new THREE.SphereGeometry(0.11, 12, 10), '#e3dccb', x, y + 0.1 * s, z, 0, ry, rz, s, s * 0.95, s * 1.1);
  add(new THREE.BoxGeometry(0.12, 0.07, 0.1), '#d6cdb8', x + Math.sin(ry) * 0.05 * s, y + 0.035 * s, z + Math.cos(ry) * 0.05 * s, 0, ry, rz, s, s, s);
  for (const e of [-1, 1]) add(new THREE.SphereGeometry(0.03, 8, 6), '#1a1612', x + Math.sin(ry) * 0.095 * s + Math.cos(ry) * e * 0.04 * s, y + 0.11 * s, z + Math.cos(ry) * 0.095 * s - Math.sin(ry) * e * 0.04 * s);
}
def('skull-pile', {
  label: 'Pilha de crânios', category: 'Terror', icon: '💀', collider: 'box',
  build: () => {
    const g = grp();
    const gg = colored('skullpile', add => { const r = rng(4); let n = 0; for (let layer = 0; layer < 3; layer++) { const cnt = 7 - layer * 2; for (let i = 0; i < cnt; i++) { const a = i / cnt * PI * 2 + layer; const d = (2 - layer) * 0.16; skull(add, Math.cos(a) * d, layer * 0.17, Math.sin(a) * d, 0.9 + r() * 0.2, a + PI / 2 + (r() - 0.5)); n++; } } skull(add, 0, 0.5, 0, 1, 0.2); });
    P(g, gg, vcol(0.7));
    return g;
  },
});
def('bones', {
  label: 'Ossos espalhados', category: 'Terror', icon: '🦴', collider: 'none',
  build: () => {
    const g = grp();
    const gg = colored('bones', add => { const r = rng(12); skull(add, 0.2, 0, 0.1, 1, 0.8); for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * 1.2, z = (r() - 0.5) * 1.2, ry = r() * 6, l = 0.25 + r() * 0.2; add(new THREE.CylinderGeometry(0.015, 0.015, l, 6), '#e3dccb', x, 0.02, z, 0, ry, PI / 2); for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.03, 6, 4), '#e3dccb', x + Math.cos(ry) * s * l / 2, 0.025, z - Math.sin(ry) * s * l / 2); } });
    const o = P(g, gg, vcol(0.7)); o.castShadow = false;
    return g;
  },
});
def('chains-hanging', {
  label: 'Correntes penduradas', category: 'Terror', icon: '⛓️', collider: 'none',
  build: () => {
    const g = grp();
    const gg = colored('chains', add => { for (const [x, z, n] of [[0, 0, 14], [0.3, 0.15, 10], [-0.25, 0.1, 12]]) for (let i = 0; i < n; i++) add(new THREE.TorusGeometry(0.035, 0.009, 6, 12), '#45484c', x, 3 - i * 0.06, z, 0, i % 2 ? PI / 2 : 0, PI / 2); });
    P(g, gg, vcol(0.5, 0.85));
    P(g, cone(0.03, 0.12, 4), M.iron(), 0, 2.1, 0, PI);
    return g;
  },
});
def('body-bag', {
  label: 'Saco de cadáver', category: 'Terror', icon: '🧳', collider: 'box',
  build: () => { const g = grp(); const m = std('#151618', 0.35, 0.1); P(g, capsule(0.22, 1.4, 6, 12), m, 0, 0.17, 0, PI / 2, 0, 0, 1, 1, 0.75); P(g, box(0.02, 0.01, 1.5), M.metal(), 0.08, 0.33, 0); P(g, sph(0.12, 10, 8), m, 0, 0.22, -0.72, 0, 0, 0, 1, 0.8, 1); return g; },
});
def('iron-maiden', {
  label: 'Dama de ferro', category: 'Terror', icon: '⚰️', collider: 'box',
  build: () => {
    const g = grp(); const m = M.iron();
    P(g, lathe('maiden', [[0, 0], [0.32, 0], [0.38, 0.8], [0.3, 1.5], [0.18, 1.75], [0.2, 1.9], [0, 2.0]], 18), m, 0, 0, 0, 0, 0, 0, 1, 1, 0.8);
    P(g, sph(0.13, 12, 10), std('#4a4d52', 0.5, 0.8), 0, 1.86, 0.08);
    for (let i = 0; i < 12; i++) P(g, cone(0.02, 0.12, 6), M.steel(), (i % 3 - 1) * 0.15, 0.4 + Math.floor(i / 3) * 0.3, 0.33, PI / 2);
    return g;
  },
});
def('torture-table', {
  label: 'Mesa de tortura', category: 'Terror', icon: '🩸', collider: 'box',
  build: () => {
    const g = grp(); const w = surf('wood', 1, 1, '#4a3020');
    B(g, 0.9, 0.1, 2.1, w, 0, 0.75, 0); legs4(g, 0.9, 2.1, 0.75, 0.05, M.woodDark(), 0.08, true);
    for (const z of [-0.6, 0.3, 0.8]) B(g, 0.94, 0.02, 0.08, std('#2a1a12', 0.8), 0, 0.86, z);
    P(g, tor(0.25, 0.04, 6, 20), M.woodDark(), 0, 1.0, 1.1, 0, PI / 2);
    // V6 (19): os 4 raios eram a MESMA barra girada em volta do próprio eixo (2 pares idênticos, fora do plano da roda) →
    // raios de verdade, no plano da roda
    for (let i = 0; i < 4; i++) P(g, box(0.03, 0.03, 0.48), M.woodDark(), 0, 1.0, 1.1, i * PI / 4, 0, 0);
    decal(g, 'tortblood', 0.8, 1.2, drawBlood(31), { y: 0.86 });
    return g;
  },
});
def('old-tv-static', {
  label: 'TV antiga (chiado)', category: 'Terror', icon: '📺', collider: 'box',
  light: { color: '#c8d8ff', intensity: 1.2, distance: 4, offset: [0, 0.6, 0.45], animation: 'strobe' },
  build: () => {
    const g = grp();
    B(g, 0.7, 0.55, 0.55, surf('wood', 1, 1, '#5a3a24'), 0, 0.35, 0);
    legs4(g, 0.6, 0.45, 0.35, 0.02, M.dark(), 0.05);
    const st = mat('tvstatic', () => { const t = ctex('static', 128, 96, (c, w, h) => { const img = c.createImageData(w, h); for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; } c.putImageData(img, 0, 0); }); return new THREE.MeshStandardMaterial({ color: '#111', emissive: new THREE.Color('#ffffff'), emissiveMap: t, emissiveIntensity: 1.4, roughness: 0.2 }); });
    const screen = P(g, plane(0.48, 0.38), st, -0.06, 0.62, 0.277);
    screen.castShadow = false;
    for (const y of [0.72, 0.56]) P(g, cyl(0.03, 0.03, 0.03, 10), M.dark(), 0.27, y, 0.28, PI / 2);
    rod(g, [0, 0.9, -0.1], [-0.25, 1.25, -0.12], 0.006, M.chrome()); rod(g, [0, 0.9, -0.1], [0.25, 1.25, -0.12], 0.006, M.chrome());
    let acc = 0;
    return { object: g, tick: dt => { acc += dt; if (acc > 0.06) { acc = 0; const t = st.emissiveMap; if (t) { t.offset.set(Math.random(), Math.random()); t.wrapS = t.wrapT = THREE.RepeatWrapping; } } } };
  },
});
def('mannequin', {
  label: 'Manequim', category: 'Terror', icon: '🧍', collider: 'box',
  build: () => {
    const g = grp(); const m = std('#e6dccb', 0.4);
    C(g, 0.2, 0.22, 0.03, M.dark(), 0, 0, 0, 16); C(g, 0.015, 0.015, 0.8, M.chrome(), 0, 0.03, 0, 8);
    P(g, lathe('mannequin', [[0.0, 0], [0.16, 0.0], [0.13, 0.15], [0.12, 0.3], [0.17, 0.5], [0.2, 0.65], [0.12, 0.75], [0.05, 0.78], [0, 0.78]], 18), m, 0, 0.82, 0, 0, 0, 0, 1, 1, 0.7);
    C(g, 0.04, 0.05, 0.1, m, 0, 1.6, 0, 10);
    P(g, sph(0.1, 14, 10), m, 0, 1.78, 0, 0, 0, 0, 0.85, 1.1, 0.95);
    for (const s of [-1, 1]) rod(g, [s * 0.18, 1.45, 0], [s * 0.26, 0.98, 0.05], 0.035, m);
    return g;
  },
});
def('candles-ritual', {
  label: 'Círculo de velas', category: 'Terror', icon: '🕯️', collider: 'none',
  light: { color: '#ffa860', intensity: 3, distance: 6, offset: [0, 0.4, 0], animation: 'flicker' },
  build: () => { const g = grp(); for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; candleAt(g, Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9, 0.12 + (i % 3) * 0.06, 0.03); } return g; },
});
def('ritual-circle', {
  label: 'Círculo ritualístico', category: 'Terror', icon: '🔴', collider: 'none',
  light: { color: '#ff2a2a', intensity: 1.5, distance: 5, offset: [0, 0.3, 0], animation: 'pulse' },
  build: () => { const g = grp(); decal(g, 'ritual', 3.2, 3.2, drawRitual, { emissive: '#ff2020', intensity: 2.2 }); return g; },
});
def('blood-pool', {
  label: 'Poça de sangue', category: 'Terror', icon: '🩸', collider: 'none',
  build: () => { const g = grp(); decal(g, 'bloodpool', 1.4, 1.4, drawBlood(5), { roughness: 0.15 }); return g; },
});
def('blood-splatter', {
  label: 'Respingos de sangue', category: 'Terror', icon: '🩸', collider: 'none',
  build: () => { const g = grp(); decal(g, 'splatter', 1.6, 1.6, drawSplatter, { roughness: 0.2 }); return g; },
});
def('occult-symbol', {
  label: 'Símbolo na parede', category: 'Terror', icon: '🔣', collider: 'none',
  build: () => { const g = grp(); const o = decal(g, 'occult', 1.4, 1.4, drawOccult, { vertical: true, y: 1.5, roughness: 0.4 }); o.position.z = 0.02; return g; },
});

// ======================== MASMORRA
const column = (g, broken = false) => {
  const st = M.stone();
  B(g, 0.85, 0.25, 0.85, st, 0, 0, 0);
  const h = broken ? 1.4 : 3.0;
  P(g, cyl(0.3, 0.34, h, 16), surf('stone', 1, 2), 0, 0.25 + h / 2, 0);
  if (!broken) B(g, 0.85, 0.25, 0.85, st, 0, 3.25, 0);
  else {
    P(g, ext('colbreak', [[-0.3, 0], [0.3, 0], [0.3, 0.15], [0.1, 0.32], [-0.05, 0.2], [-0.3, 0.3]], 0.6, 0), surf('stone', 1, 1), 0, 1.65, 0, 0, 0.6, 0);
    P(g, cyl(0.26, 0.26, 0.55, 16), surf('stone', 1, 1), 0.55, 0.26, 0.45, 0, 0.9, PI / 2);
    for (let i = 0; i < 5; i++) P(g, blob(500 + i, 1, 0.4), M.rock(), -0.42 + i * 0.2, 0.05, 0.5 - (i % 2) * 0.12, 0, i, 0, 0.1, 0.08, 0.1);
  }
};
def('pillar-stone', { label: 'Coluna de pedra', category: 'Masmorra', icon: '🏛️', collider: 'box', surface: 'stone', build: () => { const g = grp(); column(g); return g; } });
def('pillar-broken', { label: 'Coluna quebrada', category: 'Masmorra', icon: '🏚️', collider: 'box', surface: 'stone', build: () => { const g = grp(); column(g, true); return g; } });
def('sarcophagus', {
  label: 'Sarcófago', category: 'Masmorra', icon: '⚰️', collider: 'box', surface: 'stone',
  build: () => {
    const g = grp(); const st = surf('concrete', 1, 1, '#b6ae9e');
    B(g, 1.0, 0.75, 2.2, st, 0, 0, 0);
    B(g, 1.1, 0.12, 2.3, M.stone(), 0, 0.75, 0);
    P(g, capsule(0.24, 1.2, 6, 10), st, 0, 0.95, 0.05, PI / 2, 0, 0, 1, 0.45, 1);
    P(g, sph(0.2, 12, 8), st, 0, 0.94, -0.78, 0, 0, 0, 1, 0.55, 1.1);
    for (const x of [-0.5, 0.5]) B(g, 0.02, 0.4, 1.8, M.stoneSmooth(), x, 0.15, 0);
    return g;
  },
});
def('treasure-pile', {
  label: 'Tesouro', category: 'Masmorra', icon: '💰', collider: 'box', surface: 'metal',
  build: () => {
    const g = grp();
    P(g, blob(88, 2, 0.15, true), M.gold(), 0, 0.05, 0, 0, 0, 0, 0.8, 0.32, 0.7);
    const coins = colored('coins', add => { const r = rng(3); for (let i = 0; i < 70; i++) { const a = r() * PI * 2, d = Math.sqrt(r()) * 0.85; add(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 10), r() < 0.8 ? '#e0b040' : '#c8c8c8', Math.cos(a) * d, Math.max(0.01, 0.28 * (1 - d) - 0.02) + r() * 0.04, Math.sin(a) * d * 0.85, r() - 0.5, r() * 3, r() - 0.5); } });
    P(g, coins, vcol(0.3, 1));
    for (const [c, x, z] of [['#ff2a4a', 0.2, 0.1], ['#2a8aff', -0.25, 0.2], ['#3aff6a', 0.05, -0.25]]) P(g, geo('gem', () => new THREE.OctahedronGeometry(0.06, 0)), glow(c, 1.5, c), x, 0.25, z);
    // baú aberto atrás da pilha
    const chest = grp(); chest.position.set(0.5, 0, -0.38); chest.rotation.y = -0.5; g.add(chest);
    const wood = surf('wood', 1, 1, '#6b4a30');
    B(chest, 0.6, 0.32, 0.38, wood, 0, 0, 0);
    for (const x of [-0.24, 0.24]) B(chest, 0.04, 0.33, 0.39, M.gold(), x, 0, 0);
    P(chest, blob(89, 1, 0.2, true), M.gold(), 0, 0.3, 0, 0, 0, 0, 0.27, 0.08, 0.16);
    const lid = grp(); lid.position.set(0, 0.32, -0.19); lid.rotation.x = -1.9; chest.add(lid);
    P(lid, geo('chestlid', () => new THREE.CylinderGeometry(0.19, 0.19, 0.6, 12, 1, false, 0, PI)), wood, 0, 0, 0.19, 0, 0, PI / 2);
    return g;
  },
});
def('brazier', {
  label: 'Braseiro', category: 'Masmorra', icon: '🔥', collider: 'box',
  interact: { type: 'fire', state: 'on', cook: true }, // V5 (93)
  light: { color: '#ff8a3d', intensity: 5, distance: 10, offset: [0, 1.3, 0], animation: 'flicker' },
  emitter: { effect: 'fire', offset: [0, 1.05, 0], size: [0.4, 0.8, 0.4], intensity: 0.65, color: '#ff8a3d' },
  build: (p, ctx) => {
    const g = grp(); const iron = M.iron();
    for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; rod(g, [Math.cos(a) * 0.12, 0.9, Math.sin(a) * 0.12], [Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35], 0.025, iron); }
    P(g, lathe('brazierbowl', [[0.0, 0], [0.18, 0.02], [0.32, 0.15], [0.34, 0.18], [0.3, 0.17], [0.17, 0.05], [0, 0.04]], 18), std('#2a2c2f', 0.5, 0.8, { side: THREE.DoubleSide }), 0, 0.88, 0);
    const tmp = grp();
    const lit = C(tmp, 0.27, 0.27, 0.03, glow('#ff6020', 2.5, '#300a02'), 0, 1.0, 0, 16);
    const out = C(tmp, 0.27, 0.27, 0.03, std('#3a3734', 1, 0), 0, 1.0, 0, 16);
    return { object: g, tick: emberToggle(g, ctx, [lit], [out]) };
  },
});
def('prison-bars', {
  label: 'Grade de cela', category: 'Masmorra', icon: '⛓️', collider: 'box', surface: 'metal',
  build: () => { const g = grp(); const iron = M.iron(); B(g, 2.0, 0.08, 0.1, iron, 0, 0, 0); B(g, 2.0, 0.08, 0.1, iron, 0, 2.6, 0); B(g, 2.0, 0.05, 0.06, iron, 0, 1.3, 0); for (let i = 0; i < 12; i++) C(g, 0.018, 0.018, 2.6, iron, -0.92 + i * (1.84 / 11), 0.04, 0, 8); return g; },
});
def('portcullis', {
  label: 'Grade levadiça', category: 'Masmorra', icon: '🏰', collider: 'box', surface: 'metal',
  build: () => { const g = grp(); const iron = M.iron(); for (let i = 0; i < 8; i++) { const x = -1.05 + i * 0.3; B(g, 0.06, 3.0, 0.06, iron, x, 0.2, 0); P(g, cone(0.04, 0.2, 4), iron, x, 0.1, 0, PI); } for (let j = 0; j < 6; j++) B(g, 2.2, 0.05, 0.08, iron, 0, 0.5 + j * 0.5, 0); return g; },
});
def('trapdoor', {
  label: 'Alçapão', category: 'Masmorra', icon: '🚪', collider: 'none', surface: 'wood',
  build: () => { const g = grp(); B(g, 1.1, 0.04, 1.1, M.iron(), 0, 0, 0); for (let i = 0; i < 5; i++) B(g, 0.19, 0.04, 1.0, M.wood(), -0.4 + i * 0.2, 0.02, 0); for (const z of [-0.3, 0.3]) B(g, 1.0, 0.02, 0.06, M.iron(), 0, 0.06, z); P(g, tor(0.06, 0.012, 6, 12), M.iron(), 0.35, 0.08, 0, PI / 2); return g; },
});
def('spike-trap', {
  label: 'Armadilha de espetos', category: 'Masmorra', icon: '📌', collider: 'none', surface: 'metal',
  build: () => {
    const g = grp(); B(g, 1.4, 0.04, 1.4, M.iron(), 0, 0, 0);
    const spikes = colored('spikes', add => { for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { add(new THREE.ConeGeometry(0.035, 0.22, 5), '#8a8f96', -0.55 + i * 0.22, 0.15, -0.55 + j * 0.22); add(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 6), '#2a2c30', -0.55 + i * 0.22, 0.04, -0.55 + j * 0.22); } });
    P(g, spikes, vcol(0.35, 0.85));
    return g;
  },
});
def('fence-iron', {
  label: 'Grade de ferro', category: 'Masmorra', icon: '🚧', collider: 'box', surface: 'metal',
  build: () => {
    const g = grp(); const iron = M.iron();
    for (const x of [-1, 1]) { B(g, 0.1, 1.6, 0.1, iron, x, 0, 0); P(g, sph(0.07, 10, 8), iron, x, 1.65, 0); }
    for (const y of [0.25, 1.3]) B(g, 2.0, 0.04, 0.04, iron, 0, y, 0);
    for (let i = 0; i < 10; i++) { const x = -0.82 + i * 0.182; C(g, 0.012, 0.012, 1.45, iron, x, 0.05, 0, 6); P(g, cone(0.03, 0.1, 4), iron, x, 1.55, 0); }
    return g;
  },
});

// ------------------------------------------------------------------ registro
export const PACK_IDS = Object.keys(DEFS);

for (const [id, d] of Object.entries(DEFS)) {
  const build = d.build;
  registerPrimitive('pack:' + id, {
    ...d,
    build(params, ctx) {
      const res = build({ ...(d.defaults || {}), ...(params || {}) }, ctx);
      const obj = res?.isObject3D ? res : res?.object;
      if (obj) obj.traverse(o => { if (o.isMesh) { o.userData.packId = id; } });
      // plantas soltas balançam com o vento (material próprio, criado antes do pré-aquecimento)
      if (obj && PLANT_SWAY[id]) obj.traverse(o => { if (o.isMesh && !Array.isArray(o.material) && o.material.visible !== false) o.material = windSwayMaterial(o.material, id); });
      return res;
    },
  });
}

// pacote 2 (construções/lojas/comidas): registra depois — os móveis que abrem substituem os estáticos
registerPack2();

/** Instalação do módulo (o registro acontece na importação). */
export function install() { /* nada além do registro */ }
