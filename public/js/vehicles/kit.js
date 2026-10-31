// Kit de modelagem procedural dos veículos: caches compartilhados, materiais, perfis extrudados,
// superfícies paramétricas, lofts e texturas de canvas. Tudo em metros; frente do veículo em +Z,
// esquerda em +X (motorista à esquerda, como no Brasil), chão em y = 0.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { sharedGeometry, sharedMaterial, mergeStatic } from '../engine/optimize.js';

export const PI = Math.PI;
export { mergeStatic, mergeGeometries };
export const geo = (key, make) => sharedGeometry('veh:' + key, make);
const MAT_BY_KEY = new Map();
export const mat = (key, make) => sharedMaterial('veh:' + key, () => { const m = make(); m.userData.vehKey = key; MAT_BY_KEY.set(key, m); return m; });
/** Material original de uma cópia (ex.: a "bola de raio-X" do núcleo clona o material com o userData). */
export const vehMaterial = key => MAT_BY_KEY.get(key) || null;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ texturas de canvas
const TEX = new Map();
export function ctex(key, w, h, draw, { srgb = true, repeat = null } = {}) {
  let t = TEX.get(key);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
    t.userData.shared = true;
    TEX.set(key, t);
  }
  return t;
}

// ------------------------------------------------------------------ materiais
const std = (key, o) => mat(key, () => new THREE.MeshStandardMaterial(o));
const LAMPS = {
  head0: ['#dfe6ea', '#fff3dc', 0.05], head1: ['#ffffff', '#fff3dc', 6],
  tail0: ['#5c0a0a', '#ff1408', 0.25], tail1: ['#7a0d0d', '#ff1408', 2.2], tail2: ['#a01010', '#ff2010', 7],
  sig0: ['#6e4300', '#ff9200', 0.15], sig1: ['#ffb02e', '#ff9a00', 7],
  rev0: ['#cfd3d6', '#ffffff', 0.02], rev1: ['#ffffff', '#ffffff', 4],
  red0: ['#4a0a0a', '#ff1010', 0.2], red1: ['#ff3030', '#ff1010', 9],
  blue0: ['#0a1650', '#1a40ff', 0.2], blue1: ['#4060ff', '#1a40ff', 9],
  lamp0: ['#e8e2c8', '#ffd890', 0.1], lamp1: ['#fff4d0', '#ffcf70', 5],
};
export const M = {
  paint: c => mat('paint' + c, () => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.4, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.07 })),
  matte: (c, r = 0.75, m = 0) => std(`matte${c},${r},${m}`, { color: c, roughness: r, metalness: m }),
  glass: () => mat('glass', () => new THREE.MeshStandardMaterial({ color: 0x8fa6b4, metalness: 0.15, roughness: 0.03, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.8 })),
  glassDark: () => mat('glassDark', () => new THREE.MeshStandardMaterial({ color: 0x1d262d, metalness: 0.2, roughness: 0.04, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.8 })),
  glassBroken: () => mat('glassBroken', () => new THREE.MeshStandardMaterial({ color: 0xc8d4dc, metalness: 0.1, roughness: 0.3, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, alphaMap: crackTex(), map: crackTex() })),
  mirror: () => std('mirror', { color: '#dfe6ee', metalness: 1, roughness: 0.02 }),
  chrome: () => std('chrome', { color: '#e3e7ec', metalness: 1, roughness: 0.12 }),
  alloy: () => std('alloy', { color: '#b7bcc2', metalness: 0.9, roughness: 0.28 }),
  steel: () => std('steel', { color: '#7d838a', metalness: 0.8, roughness: 0.4 }),
  trim: () => std('trim', { color: '#151619', roughness: 0.55, metalness: 0.1 }),
  plastic: (c = '#2a2c30') => std('plastic' + c, { color: c, roughness: 0.62, metalness: 0 }),
  rubber: () => std('rubber', { color: '#121212', roughness: 0.92, metalness: 0 }),
  tire: () => mat('tire', () => new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.9, metalness: 0, map: treadTex(), bumpMap: treadTex(), bumpScale: 0.6 })),
  fabric: c => std('fabric' + c, { color: c, roughness: 0.96, metalness: 0 }),
  leather: c => std('leather' + c, { color: c, roughness: 0.55, metalness: 0 }),
  wood: c => std('wood' + c, { color: c, roughness: 0.7, metalness: 0, map: woodTex() }),
  canvas: c => mat('canvas' + c, () => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, side: THREE.DoubleSide, map: clothTex() })),
  burnt: () => std('burnt', { color: '#1c1a19', roughness: 0.95, metalness: 0.3 }),
  lamp: k => { const [c, e, i] = LAMPS[k]; return std('lamp' + k, { color: c, emissive: e, emissiveIntensity: i, roughness: 0.15, metalness: 0.1 }); },
  tex: (key, tex, extra = {}) => std('tex' + key, { map: tex, roughness: 0.6, ...extra }),
  emissiveTex: (key, tex, intensity = 1.2) => std('etex' + key + intensity, { map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: intensity, roughness: 0.5 }),
};

function crackTex() {
  return ctex('crack', 256, 256, (g, w, h) => {
    g.fillStyle = '#5a5a5a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffffff'; g.lineWidth = 1.4;
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 3; k++) {
      const cx = w * (0.2 + r() * 0.6), cy = h * (0.2 + r() * 0.6);
      for (let i = 0; i < 14; i++) {
        let x = cx, y = cy; const a = r() * PI * 2;
        g.beginPath(); g.moveTo(x, y);
        for (let j = 0; j < 6; j++) { x += Math.cos(a + (r() - 0.5) * 0.8) * 22; y += Math.sin(a + (r() - 0.5) * 0.8) * 22; g.lineTo(x, y); }
        g.stroke();
      }
      for (let rr = 10; rr < 60; rr += 14) { g.beginPath(); g.arc(cx, cy, rr + r() * 6, 0, PI * 2); g.stroke(); }
    }
  }, { srgb: false });
}
function treadTex() {
  return ctex('tread', 64, 256, (g, w, h) => {
    g.fillStyle = '#2a2a2a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0c0c0c';
    for (let y = 0; y < h; y += 16) { g.fillRect(4, y, w / 2 - 8, 6); g.fillRect(w / 2 + 4, y + 8, w / 2 - 8, 6); }
    g.fillRect(w / 2 - 2, 0, 4, h);
  }, { srgb: false, repeat: [1, 6] });
}
function woodTex() {
  return ctex('wood', 256, 256, (g, w, h) => {
    g.fillStyle = '#b08458'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(60,35,15,${0.08 + Math.random() * 0.15})`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 6, w * 0.6, y - 6, w, y + Math.random() * 4); g.stroke(); }
    for (let x = 0; x < w; x += 64) { g.fillStyle = 'rgba(40,20,8,0.35)'; g.fillRect(x, 0, 2, h); }
  }, { repeat: [2, 2] });
}
function clothTex() {
  return ctex('cloth', 128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(0,0,0,${0.03 + (y % 4 ? 0.02 : 0)})`; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 2) { g.fillStyle = 'rgba(0,0,0,0.025)'; g.fillRect(x, 0, 1, h); }
  }, { repeat: [3, 3] });
}

/** Placa Mercosul. */
export function plateTex(text = 'VTT2D26') {
  return ctex('plate' + text, 256, 84, (g, w, h) => {
    g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b3fa0'; g.fillRect(0, 0, w, 20);
    g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center'; g.fillText('BRASIL', w / 2, 15);
    g.fillStyle = '#111'; g.font = 'bold 50px monospace'; g.fillText(text.slice(0, 3) + text.slice(3), w / 2, 72);
    g.strokeStyle = '#111'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3);
  });
}
/** Painel de instrumentos (velocímetro + conta-giros). */
export function gaugeTex() {
  return ctex('gauges', 512, 192, (g, w, h) => {
    g.fillStyle = '#060708'; g.fillRect(0, 0, w, h);
    const dial = (cx, max, label, red) => {
      const r = 80;
      g.strokeStyle = '#1e2a33'; g.lineWidth = 10; g.beginPath(); g.arc(cx, 100, r, PI * 0.75, PI * 2.25); g.stroke();
      for (let i = 0; i <= 10; i++) {
        const a = PI * 0.75 + (i / 10) * PI * 1.5;
        g.strokeStyle = i >= red ? '#ff4a3a' : '#e8f4ff'; g.lineWidth = i % 2 ? 2 : 4;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * (r - 4), 100 + Math.sin(a) * (r - 4)); g.lineTo(cx + Math.cos(a) * (r - (i % 2 ? 12 : 18)), 100 + Math.sin(a) * (r - (i % 2 ? 12 : 18))); g.stroke();
        if (i % 2 === 0) { g.fillStyle = '#cfe6ff'; g.font = '14px sans-serif'; g.textAlign = 'center'; g.fillText(String(Math.round(max * i / 10)), cx + Math.cos(a) * (r - 32), 105 + Math.sin(a) * (r - 32)); }
      }
      g.fillStyle = '#7fd0ff'; g.font = '12px sans-serif'; g.fillText(label, cx, 150);
      const a = PI * 0.75 + 0.18 * PI * 1.5;
      g.strokeStyle = '#ff6a2a'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, 100); g.lineTo(cx + Math.cos(a) * (r - 14), 100 + Math.sin(a) * (r - 14)); g.stroke();
      g.fillStyle = '#333'; g.beginPath(); g.arc(cx, 100, 8, 0, PI * 2); g.fill();
    };
    dial(120, 220, 'km/h', 9);
    dial(392, 8, 'x1000 rpm', 7);
    g.fillStyle = '#39ff8a'; g.font = 'bold 18px monospace'; g.textAlign = 'center'; g.fillText('D', w / 2, 70);
    g.fillStyle = '#9fd0ff'; g.font = '13px monospace'; g.fillText('⛽ ▮▮▮▮▯', w / 2, 120);
  });
}
/** Faixa de texto (letreiros, adesivos). */
export function textTex(key, text, { w = 512, h = 128, bg = null, color = '#ffffff', font = 'bold 72px sans-serif', stroke = null } = {}) {
  return ctex('txt' + key, w, h, (g) => {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } else g.clearRect(0, 0, w, h);
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 6; g.strokeText(text, w / 2, h / 2 + 4); }
    g.fillStyle = color; g.fillText(text, w / 2, h / 2 + 4);
  });
}
export function decalMat(key, tex, extra = {}) {
  return mat('decal' + key, () => new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false, ...extra }));
}

// ------------------------------------------------------------------ geometrias
/** Polígono (z, y) extrudado ao longo de X entre x0 e x1, com bisel e deformação opcional (v → v). */
export function extrude(key, pts, x0, x1, { bevel = 0.02, segs = 2, deform = null, crease = 0.62 } = {}) {
  return geo('ex:' + key, () => {
    const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const b = Math.min(bevel, (x1 - x0) * 0.3);
    const depth = Math.max(0.002, x1 - x0 - 2 * b);
    let g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: segs, curveSegments: 4 });
    g.translate(0, 0, -depth / 2);
    g.rotateY(-PI / 2);
    g.translate((x0 + x1) / 2, 0, 0);
    if (deform) applyDeform(g, deform);
    g.deleteAttribute('normal');
    g = toCreasedNormals(g, crease);
    g.computeBoundingSphere();
    return g;
  });
}
const _v = new THREE.Vector3();
export function applyDeform(g, fn) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); fn(_v); p.setXYZ(i, _v.x, _v.y, _v.z); }
  p.needsUpdate = true;
}

/** Superfície paramétrica fn(u, v, out) com nu × nv quadriláteros. side: 'front' | 'double'. */
export function surface(key, nu, nv, fn, { flip = false } = {}) {
  return geo('sf:' + key, () => {
    const pos = [], uv = [], idx = [];
    const v3 = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { fn(i / nu, j / nv, v3); pos.push(v3.x, v3.y, v3.z); uv.push(i / nu, j / nv); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Loft: anéis (mesma contagem) → tubo suave. rings: [[ [x,y,z], ... ], ...]. Fecha as pontas com leque. */
export function loftGeometry(rings, { closeRing = true, caps = true } = {}) {
  const n = rings[0].length, m = rings.length;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < m; j++) for (let i = 0; i <= (closeRing ? n : n - 1); i++) { const p = rings[j][i % n]; pos.push(p[0], p[1], p[2]); uv.push(i / n, j / (m - 1)); }
  const row = closeRing ? n + 1 : n;
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < row - 1; i++) {
    const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  if (caps) for (const [j, rev] of [[0, true], [m - 1, false]]) {
    const ring = rings[j];
    const c = ring.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
    const ci = pos.length / 3;
    pos.push(...c); uv.push(0.5, 0.5);
    for (let i = 0; i < n; i++) {
      const a = j * row + i, b = j * row + ((i + 1) % (closeRing ? row : n));
      if (rev) idx.push(ci, a, b); else idx.push(ci, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Elipse (anel) no plano XY em z, com centro (cx, cy), semi-eixos (rx, ry) e "quadratura" (1 = elipse, >1 = mais quadrado). */
export function ring(n, cx, cy, z, rx, ry, sq = 1, yz = false) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const x = Math.sign(c) * Math.abs(c) ** (1 / sq) * rx, y = Math.sign(s) * Math.abs(s) ** (1 / sq) * ry;
    out.push(yz ? [z, cy + y, cx + x] : [cx + x, cy + y, z]);
  }
  return out;
}

export const rbox = (w, h, d, r = 0.03, s = 2) => geo(`rb${w},${h},${d},${r},${s}`, () => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01)));
export const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cyl = (rt, rb, h, s = 16, open = false) => geo(`c${rt},${rb},${h},${s},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, s, 1, open));
export const sph = (r, ws = 16, hs = 12) => geo(`s${r},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
export const tor = (r, t, rs = 8, ts = 28, arc = PI * 2) => geo(`t${r},${t},${rs},${ts},${arc}`, () => new THREE.TorusGeometry(r, t, rs, ts, arc));
export const cone = (r, h, s = 16) => geo(`k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
export const plane = (w, h) => geo(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h));
export function lathe(key, pts, s = 24) { return geo('l' + key, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), s)); }
export function tubeGeo(key, pts, r, seg = 24, rs = 8, closed = false) {
  return geo('tb' + key, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed, 'catmullrom', 0.2), seg, r, rs, closed));
}
/** Painel plano a partir de polígono (u, v) mapeado para 3D por fn(u, v) → [x, y, z]; normal virada para `dir` ([x,y,z]). */
export function panel(key, pts, fn, dir = null) {
  return geo('pn:' + key, () => {
    const shape = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));
    const g = new THREE.ShapeGeometry(shape, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const q = fn(p.getX(i), p.getY(i)); p.setXYZ(i, q[0], q[1], q[2]); }
    g.computeVertexNormals();
    if (dir) {
      const n = g.attributes.normal;
      if (n.getX(0) * dir[0] + n.getY(0) * dir[1] + n.getZ(0) * dir[2] < 0) {
        const ix = g.index.array;
        for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
        g.computeVertexNormals();
      }
    }
    return g;
  });
}
/** Cilindro (haste) entre dois pontos. */
export function rod(parent, a, b, r, m, s = 8, cast = true) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const o = P(parent, cyl(r, r, 1, s), m);
  o.scale.set(1, va.distanceTo(vb), 1);
  o.position.copy(va).add(vb).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
  o.castShadow = cast;
  return o;
}
/** Mesh com sombra, adicionada ao pai. */
export function P(parent, g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  if (sx !== 1 || sy !== 1 || sz !== 1) o.scale.set(sx, sy, sz);
  o.castShadow = true;
  o.receiveShadow = true;
  if (parent) parent.add(o);
  return o;
}
/** Peça animada (não entra na junção estática do PropView). */
export function part(parent, name, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.name = name;
  g.userData.part = true;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
/** Junta tudo dentro de um grupo-peça por material (menos draw calls). */
export function mergePart(g) { mergeStatic(g, { minGroup: 2 }); return g; }
/** Sem sombra (peças internas). */
export function noShadow(o) { o.traverse(c => { if (c.isMesh) c.castShadow = false; }); return o; }

/** Pontos de arco (cz, cy, r) de a0 a a1 em n passos → [[z, y]...]. */
export function arc(cz, cy, r, a0, a1, n = 10) {
  const out = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cz + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}
/** Curva de Bézier quadrática/cúbica amostrada (pontos [z,y]). */
export function bez(p0, p1, p2, p3 = null, n = 8) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    if (p3) out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
    else out.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
  }
  return out;
}

// ------------------------------------------------------------------ rodas (instanciadas)
/** Pneu (eixo X) por perfil girado. */
export function tireGeo(r, w) {
  return geo(`tire${r},${w}`, () => {
    const h = w / 2, sw = r * 0.28;
    const pts = [[r - sw, -h * 0.92], [r - sw * 0.35, -h], [r - 0.012, -h * 0.9], [r, -h * 0.6], [r, h * 0.6], [r - 0.012, h * 0.9], [r - sw * 0.35, h], [r - sw, h * 0.92]];
    const g = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 28);
    g.rotateZ(PI / 2);
    return g;
  });
}
/** Aro com raios (face para +X). style: 'alloy' | 'steel' | 'spoke' (bicicleta) | 'wood' (carroça). */
export function rimGeo(r, w, style = 'alloy') {
  return geo(`rim${r},${w},${style}`, () => {
    const parts = [];
    const rr = r * 0.72;
    if (style === 'spoke' || style === 'wood') {
      const rimT = style === 'wood' ? r * 0.08 : 0.012;
      const t = new THREE.TorusGeometry(r - rimT, rimT, 6, 32); t.rotateY(PI / 2); parts.push(t);
      const n = style === 'wood' ? 12 : 28;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * PI * 2;
        const s = new THREE.CylinderGeometry(style === 'wood' ? r * 0.035 : 0.0025, style === 'wood' ? r * 0.035 : 0.0025, r - rimT, 4);
        s.translate(0, (r - rimT) / 2, 0); s.rotateX(a); s.translate((i % 2 ? 1 : -1) * (style === 'wood' ? 0 : w * 0.25), 0, 0); parts.push(s);
      }
      const hub = new THREE.CylinderGeometry(r * (style === 'wood' ? 0.18 : 0.06), r * (style === 'wood' ? 0.18 : 0.06), w * 0.9, 12); hub.rotateZ(PI / 2); parts.push(hub);
    } else {
      const dish = new THREE.LatheGeometry([[0.001, w * 0.12], [rr * 0.25, w * 0.16], [rr * 0.9, w * 0.3], [rr, w * 0.32], [rr * 1.02, w * 0.28], [rr * 1.02, -w * 0.4]].map(([a, b]) => new THREE.Vector2(a, b)), 24);
      dish.rotateZ(-PI / 2); parts.push(dish);
      const n = style === 'steel' ? 0 : 5;
      for (let i = 0; i < n; i++) {
        const s = new THREE.BoxGeometry(0.03, rr * 0.82, rr * 0.16);
        s.translate(w * 0.34, rr * 0.48, 0); s.rotateX((i / n) * PI * 2); parts.push(s);
      }
      const cap = new THREE.CylinderGeometry(rr * 0.2, rr * 0.22, 0.04, 14); cap.rotateZ(PI / 2); cap.translate(w * 0.34, 0, 0); parts.push(cap);
      const disc = new THREE.CylinderGeometry(rr * 0.85, rr * 0.85, 0.02, 20); disc.rotateZ(PI / 2); disc.translate(-w * 0.1, 0, 0); parts.push(disc);
    }
    const nonIdx = parts.map(g => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; });
    const g = mergeGeometries(nonIdx, false);
    return g;
  });
}
/** Rodas instanciadas: list = [{ x, y, z, r, w, steer, side, drive }] → { tires, rims, list }. */
export function wheelSet(parent, list, { tireMat = M.tire(), rimMat = M.alloy(), style = 'alloy', tire = true } = {}) {
  const r = list[0].r, w = list[0].w;
  const set = { list, spin: 0, steer: 0, susp: list.map(() => 0) };
  if (tire) {
    set.tires = new THREE.InstancedMesh(tireGeo(r, w), tireMat, list.length);
    set.tires.castShadow = true; set.tires.receiveShadow = true;
    parent.add(set.tires);
  }
  set.rims = new THREE.InstancedMesh(rimGeo(r, w, style), rimMat, list.length);
  set.rims.castShadow = true;
  parent.add(set.rims);
  for (const m of [set.tires, set.rims]) if (m) { m.userData.part = true; m.frustumCulled = false; }
  updateWheels(set);
  return set;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
export function updateWheels(set) {
  set.list.forEach((wh, i) => {
    const side = wh.x >= 0 ? 1 : -1;
    const steer = wh.steer ? set.steer * wh.steer : 0;
    _e.set(set.spin * (wh.r ? (list0r(set) / wh.r) : 1) * side * (wh.spinDir || 1), steer + (side < 0 ? PI : 0), 0, 'YXZ');
    _q.setFromEuler(_e);
    _p.set(wh.x, wh.y + (set.susp[i] || 0), wh.z);
    _s.setScalar(wh.r / set.list[0].r);
    _m.compose(_p, _q, _s);
    set.tires?.setMatrixAt(i, _m);
    set.rims.setMatrixAt(i, _m);
  });
  if (set.tires) set.tires.instanceMatrix.needsUpdate = true;
  set.rims.instanceMatrix.needsUpdate = true;
}
const list0r = set => set.list[0].r;
