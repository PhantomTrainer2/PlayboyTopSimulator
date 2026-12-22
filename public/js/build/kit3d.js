// Kit de modelagem procedural barata para os pacotes do construtor (assetPack2, comidas):
// geometrias/materiais em cache (userData.shared), peças com cor por vértice fundidas numa
// geometria só (1 draw call), texturas de canvas em cache e o animador de portas/gavetas.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeStatic } from '../engine/optimize.js';

export const PI = Math.PI;
const GEO = new Map(), MATS = new Map(), TEX = new Map();
const share = o => { o.userData.shared = true; return o; };
export function geo(key, make) { let g = GEO.get(key); if (!g) { g = share(make()); GEO.set(key, g); } return g; }
export function mat(key, make) { let m = MATS.get(key); if (!m) { m = share(make()); MATS.set(key, m); } return m; }

export const std = (color, rough = 0.7, metal = 0, extra = null) => mat(`std${color},${rough},${metal},${extra ? JSON.stringify(extra) : ''}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(extra || {}) }));
/** Brilho (emissivo) — desligado pelo módulo de energia quando o circuito cai. */
export const glow = (color, intensity = 2.5, base = '#111111') => mat(`glow${color},${intensity},${base}`, () => new THREE.MeshStandardMaterial({ color: base, emissive: new THREE.Color(color), emissiveIntensity: intensity, roughness: 0.6 }));
/** Cor por vértice (as peças "colored"). */
export const vcol = (rough = 0.7, metal = 0, emissive = null) => mat(`vcol${rough},${metal},${emissive}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, ...(emissive ? { emissive: new THREE.Color(emissive), emissiveIntensity: 1 } : {}) }));
/** Vidro barato (sem transmission): transparente e sem escrever profundidade. */
export const glass = (color = '#bcd6e2', opacity = 0.22) => mat(`glass${color},${opacity}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.06, metalness: 0.2, transparent: true, opacity, depthWrite: false }));
export const texMat = (key, tex, extra = {}) => mat('tm' + key, () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, ...extra }));

export const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cyl = (rt, rb, h, s = 16, open = false) => geo(`c${rt},${rb},${h},${s},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, s, 1, open));
export const sph = (r, ws = 16, hs = 12) => geo(`s${r},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
export const plane = (w, h) => geo(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h));
export const lathe = (key, pts, s = 24) => geo('l' + key, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), s));

/** Mesh com sombra (opcionalmente adicionada ao pai). */
export function M(parent, g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  if (sx !== 1 || sy !== 1 || sz !== 1) o.scale.set(sx, sy, sz);
  o.castShadow = true; o.receiveShadow = true;
  parent?.add(o);
  return o;
}
export const grp = () => new THREE.Group();

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
/**
 * Geometria única com cor por vértice (muitas peças = 1 draw call), em cache pela chave.
 * fill(add, k) — add(geometria, cor, x, y, z, rx, ry, rz, sx, sy, sz); k = atalhos (k.box com base no y0…)
 */
export function colored(key, fill) {
  return geo('mc' + key, () => {
    const list = [];
    const add = (g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
      const gg = g.index ? g.toNonIndexed() : g.clone();
      _m4.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
      gg.applyMatrix4(_m4);
      _c.set(color);
      const n = gg.attributes.position.count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
      gg.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) gg.deleteAttribute(k);
      if (!gg.attributes.uv) gg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      list.push(gg);
      g.userData?.temp && g.dispose();
    };
    const T = g => { g.userData.temp = true; return g; };
    const k = {
      /** caixa com a base em y0 */
      // V6 (19): skip = faces que nunca aparecem (0 +x, 1 −x, 2 +y, 3 −y, 4 +z, 5 −z) — ver trimBox
      box: (w, h, d, color, x = 0, y0 = 0, z = 0, ry = 0, rx = 0, rz = 0, skip = null) => add(T(skip ? trimBox(w, h, d, skip) : new THREE.BoxGeometry(w, h, d)), color, x, y0 + h / 2, z, rx, ry, rz),
      cyl: (rt, rb, h, color, x = 0, y0 = 0, z = 0, s = 12, rx = 0, rz = 0) => add(T(new THREE.CylinderGeometry(rt, rb, h, s)), color, x, y0 + h / 2, z, rx, 0, rz),
      sph: (r, color, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, ws = 10, hs = 8) => add(T(new THREE.SphereGeometry(r, ws, hs)), color, x, y, z, 0, 0, 0, sx, sy, sz),
      /** haste entre dois pontos */
      rod: (a, b, r, color, s = 6) => {
        const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
        const g = T(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), s));
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
        const eu = new THREE.Euler().setFromQuaternion(q);
        add(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, eu.x, eu.y, eu.z);
      },
      lathe: (pts, color, x = 0, y = 0, z = 0, s = 16, sc = 1) => add(T(new THREE.LatheGeometry(pts.map(([r, yy]) => new THREE.Vector2(r, yy)), s)), color, x, y, z, 0, 0, 0, sc, sc, sc),
      torus: (r, t, color, x = 0, y = 0, z = 0, rx = PI / 2, ry = 0, arc = PI * 2) => add(T(new THREE.TorusGeometry(r, t, 6, 18, arc)), color, x, y, z, rx, ry, 0),
      cone: (r, h, color, x = 0, y0 = 0, z = 0, s = 10, rx = 0, rz = 0) => add(T(new THREE.ConeGeometry(r, h, s)), color, x, y0 + h / 2, z, rx, 0, rz),
    };
    fill(add, k);
    const merged = mergeGeometries(list, false);
    list.forEach(g => g.dispose());
    return merged;
  });
}
/** V6 (19): caixa sem as faces de `skip` (índices do BoxGeometry: 0 +x, 1 −x, 2 +y, 3 −y, 4 +z, 5 −z), não indexada. */
export function trimBox(w, h, d, skip) {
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
/** Mesh de uma geometria "colored". */
export const CM = (parent, key, fill, rough = 0.7, metal = 0, x = 0, y = 0, z = 0) => M(parent, colored(key, fill), vcol(rough, metal), x, y, z);

/** Textura de canvas em cache. */
export function ctex(key, w, h, draw, { srgb = true, repeat = null } = {}) {
  let t = TEX.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  t.userData.shared = true;
  TEX.set(key, t);
  return t;
}

/** Gerador pseudoaleatório simples (determinístico). */
export function rng(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Entidade "viva" (o store altera no lugar; após recarregar a cena, busca pelo id). */
export function liveEntity(ctx) {
  const e = ctx?.entity;
  const st = globalThis.vtt?.store;
  return (e?.id && st?.entity?.(e.id)) || e || null;
}

/**
 * Animação aberto/fechado (portas, gavetas, tampas, interruptores) a partir de interact.state.
 * apply(k, entity) recebe 0..1. Retorna a função tick(dt).
 */
export function openAnimator(ctx, apply, speed = 5) {
  let a = null;
  return dt => {
    const e = liveEntity(ctx);
    const st = e?.interact?.state;
    const target = st === 'open' || st === 'on' ? 1 : 0;
    if (a === null) { a = target; apply(a, e); return; }
    if (a === target) return;
    a += (target - a) * Math.min(1, dt * speed);
    if (Math.abs(target - a) < 0.003) a = target;
    apply(a, e);
  };
}

/** Junta o que é estático (fora das peças animadas marcadas com userData.part). */
export function finishStatic(root) { mergeStatic(root); return root; }
/** Marca um grupo como peça animada (não é fundida nem congelada). */
export function part(g) { g.userData.part = true; return g; }
/**
 * V9 (2.2b): colisão de chafariz no lugar da caixa inteira (primitiva com `ownBox`): anel baixo na borda (o Espaço pula em cima; dá para
 * ficar em pé nela e na bacia) + coluna central sólida. rimR = raio do meio da borda, rimT = espessura, colR/colTop = coluna.
 */
export function basinSegments(e, root, { rimR, rimTop, rimT = 0.15, colR, colTop, n = 16 }) {
  if (e.interact?.type === 'destructible' && e.interact.state === 'destroyed') return [];
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.elements, sx = Math.hypot(m[0], m[1], m[2]) || 1, sy = Math.hypot(m[4], m[5], m[6]) || 1;
  const out = [], v = !!e.blocksVision;
  const ring = (r, sides, top, thickness) => {
    const P = i => { const a = (i % sides) / sides * PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r; return [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]]; };
    for (let i = 0; i < sides; i++) out.push({ id: e.id, a: P(i), b: P(i + 1), bottom: m[13], top: m[13] + top * sy, thickness: thickness * sx, move: true, vision: v, light: v, sound: false });
  };
  ring(rimR, n, rimTop, rimT);
  ring(colR, 8, colTop, 0);   // sem espessura e fechado, como o contorno de caixa: quem já está dentro consegue sair
  return out;
}
