// V7 W3: campo de flores criado pelo MESTRE (menu de contexto do chão). Primitiva 'flowerfield' (prop).
// params: { shape: 'rect' | 'round' | 'oval', w, d (1..400 m), density (flores por m²), palette, seed, soft?, mix? }.
//  - rect: retângulo w × d; round: círculo de diâmetro w (d ignorado); oval: elipse w × d.
//  - V8 (V1): flores dos arquétipos por zonas cromáticas (faixas/tapetes por espécie que se fundem). Com TERRENO na cena o
//    campo é registrado no anel de flora (FIELD_REG: sem malha própria, entra nos desenhos da flora, vento e fade).
//  - V9 (P2b): sem anel (sem terreno, ou campo japonês sobre piso/terra nua), em vez da malha assada há uma malha
//    instanciada por camada com o MESMO material do anel (balança, é pisada), até FF_MAX plantas. 'mix' = FlowerMix
//    (shared/floraSpec.js; sem ele vale a paleta), 'soft' = largura da borda que se esfuma.
//    Também serve o 'pack:flower-field' (campos japoneses, build/assetsJpFlora.js → buildPack).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { makeFloraMaterial, FLORA_U, GRASS_SHARED } from '../engine/nature.js';
import { rng, grp } from './kit3d.js';
import { FIELD_REG, SPECIES, FIELD_PALETTES, LAYERS, bakeFlower, speciesColor, archetypeGeometry, fbm2, mulberry,
  fieldSDF, fieldKeep, fieldSpecies, fieldIndex, fieldArea } from './floraArchetypes.js';
import { normMix } from '../shared/floraSpec.js';

export const FF_MAX = 6000;       // plantas sem terreno (com anel o limite é por densidade: ring.densLimit)
export const FF_SIDE = 400;       // maior lado (m)
const FF_BAKE = 1600;             // buildFlowerFieldGeometry (malha assada, só ferramentas/testes)
export const FF_SHAPES = [['rect', 'Retângulo'], ['round', 'Redondo (círculo)'], ['oval', 'Oval (elipse)']];
export const FF_PALETTES = {
  mix: ['#ff5fa2', '#ffffff', '#ffe000', '#8f5cff', '#ff2a1a', '#3f5bff'],
  rosa: ['#ff5fa2', '#ff8fc0', '#ffc2d1'],
  branco: ['#ffffff', '#fff4ef', '#f7f2ff'],
  amarelo: ['#ffe000', '#fff13a', '#ffd21a'],
  azul: ['#3f5bff', '#7b4dff', '#2aa8ff'],
  vermelho: ['#ff2a1a', '#ff4d1f', '#d91e3a'],
  roxo: ['#8f5cff', '#b07bff', '#c9a2ff'],
};
export const FF_PALETTE_LABELS = [['mix', 'Mistura'], ['rosa', 'Rosa'], ['branco', 'Branco'], ['amarelo', 'Amarelo'], ['azul', 'Azul'], ['vermelho', 'Vermelho'], ['roxo', 'Roxo']];

const clamp = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
/** Área ocupada pela forma (m²). */
export function ffArea(shape, w, d) { return fieldArea({ shape, w, d }); }
/** Número de flores sem terreno: área × densidade, limitado a FF_MAX. */
export function ffCount(p) {
  const shape = p.shape || 'rect', w = clamp(p.w, 1, FF_SIDE, 8), d = clamp(p.d, 1, FF_SIDE, 8), dens = clamp(p.density, 0.5, 20, 3);
  return Math.min(FF_MAX, Math.max(1, Math.round(ffArea(shape, w, d) * dens)));
}

/** Descritor do campo (o mesmo para o anel e para a malha própria), a partir dos params e da entidade. */
export function ffDesc(p, e) {
  const o = e?.position, shape = p.shape === 'round' || p.shape === 'oval' ? p.shape : 'rect';
  const mix = normMix(p.mix);
  const f = { id: e?.id, shape, w: clamp(p.w, 1, FF_SIDE, 8), d: clamp(p.d, 1, FF_SIDE, 8), density: clamp(p.density, 0.5, 20, 3), palette: p.palette || 'mix',
    seed: (p.seed | 0) || 1, x: o ? (o[0] ?? o.x ?? 0) : 0, z: o ? (o[2] ?? o.z ?? 0) : 0, yaw: e?.rotation?.[1] || 0 };
  if (Number.isFinite(p.soft)) f.soft = clamp(p.soft, 0, 20, 0);
  if (mix && mix.mode !== 'auto') f.mix = mix;
  return f;
}

// Altura e cobertura de grama do terreno (mundo). Ajustadas pelo mod (mods/flowerfield.js).
let heightSource = null, coverSource = null;
export function setFlowerHeightSource(fn) { heightSource = typeof fn === 'function' ? fn : null; }
export function setFlowerCoverSource(fn) { coverSource = typeof fn === 'function' ? fn : null; }

// ---------------------------------------------------------------- malha própria (sem anel)
let _tex = null, _mat = null;
function makeBare() {
  if (!_tex) {
    const h = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat), s = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
    h.needsUpdate = s.needsUpdate = true;
    _tex = { heightTex: h, splatTex: s, tMin: new THREE.Vector2(), tSize: 1, hRange: 1, hOffset: 0 };
  }
  const m = makeFloraMaterial({ terrain: _tex }); // mesmo programa do anel
  m.userData.shared = true;
  // o clone() do three perde o onBeforeCompile (o "fantasma" do mestre sairia sem o shader): devolve outro material completo
  m.clone = () => { const c = makeBare(); c.userData.shared = false; return c; };
  return m;
}
export const bareMaterial = () => (_mat ||= makeBare());

/** Geometria instanciada de uma camada com n plantas. Os atributos são CÓPIAS do arquétipo (≤ 420 vértices): o dispose()
 *  daqui apagaria os buffers que o anel divide com o arquétipo, e vice-versa. */
export function layerGeometry(arch, n) {
  const base = archetypeGeometry(arch), g = new THREE.InstancedBufferGeometry();
  g.index = base.index.clone();
  for (const k of ['position', 'normal', 'aVert', 'aVert2', 'aCol']) g.setAttribute(k, base.getAttribute(k).clone());
  g.setAttribute('aOffset', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
  g.setAttribute('aRand', new THREE.InstancedBufferAttribute(new Uint8Array(n * 4), 4, true));
  g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Uint8Array(n * 4), 4, true));
  g.instanceCount = n;
  return g;
}
const u8 = v => Math.max(0, Math.min(255, Math.round(v * 255)));
const _col = new THREE.Color(), _ray = new THREE.Ray(), _inv = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
const rgbOf = hex => { _col.set(hex); return [_col.r, _col.g, _col.b]; };

/** Clique numa planta da malha própria (o raio padrão só testaria a planta-base na origem). */
function raycastPlants(raycaster, hits) {
  _inv.copy(this.matrixWorld).invert();
  _ray.copy(raycaster.ray).applyMatrix4(_inv);
  const g = this.geometry, A = g.attributes.aOffset.array;
  let best = null, bd = Infinity;
  for (let i = 0; i < g.instanceCount; i++) {
    _p.set(A[i * 4], A[i * 4 + 2] + 0.25, A[i * 4 + 1]);
    if (_ray.distanceSqToPoint(_p) > 0.06) continue;
    _q.copy(_p).applyMatrix4(this.matrixWorld);
    const d = raycaster.ray.origin.distanceTo(_q);
    if (d < bd && d >= raycaster.near && d <= raycaster.far) { bd = d; best = _q.clone(); }
  }
  if (best) hits.push({ distance: bd, point: best, object: this });
}

/**
 * Malhas do campo sem anel (uma por camada). f em metros de mundo; (sx, sz, sy) = escala da entidade (a matriz do objeto a
 * aplica às posições, então elas são guardadas divididas). aOffset = (x, z) locais e altura acima da origem.
 */
function buildBare(f, originY, scale, useHeight) {
  const group = new THREE.Group();
  const plan = fieldSpecies(f), K = plan.list.length;
  if (!K) return group;
  const [sx, sy, sz] = scale, w = f.w, d = f.shape === 'round' ? f.w : f.d;
  const dens = Math.min(12, f.density || 3, FF_MAX / Math.max(1, fieldArea(f)));
  const nx = Math.max(1, Math.round(w * Math.sqrt(dens))), nz = Math.max(1, Math.round(d * Math.sqrt(dens)));
  const r = mulberry(f.seed * 977 + 13), cy = Math.cos(f.yaw), sn = Math.sin(f.yaw), hex = plan.hex.map(rgbOf);
  const by = new Map();
  // refaz depois só se o terreno ainda não existe no CENTRO (campo que sai da borda do terreno não refaz para sempre)
  const missing = useHeight && !Number.isFinite(heightSource?.(f.x, f.z));
  let total = 0;
  for (let j = 0; j < nz && total < FF_MAX; j++) for (let i = 0; i < nx && total < FF_MAX; i++) {
    const u = (i + r()) / nx * w - w / 2, v = (j + r()) / nz * d - d / 2, sdf = fieldSDF(f, u, v);
    if (sdf > 0) continue;
    const x = f.x + cy * u + sn * v, z = f.z - sn * u + cy * v;
    if (plan.carpet && r() > fbm2(x * 0.3, z * 0.3, 12) * 1.6 - 0.3) continue;
    const e = plan.list[fieldIndex(plan, f, x, z, 0, r)];
    // folhagem sem cor pedida fica como no anel: trevo na cor dele; samambaia e ervas com a cor da própria malha
    const natural = e.leaf && e.arch !== 'cover' ? [0, 0, 0] : null;
    const c = natural || (hex.length ? hex[plan.mono ? 0 : (r() * hex.length) | 0] : rgbOf(e.colors[(r() * e.colors.length) | 0])), jit = 0.92 + 0.16 * r();
    const hm = (e.h[0] + r() * (e.h[1] - e.h[0])) * (e.leaf ? 1 : e.arch === 'small' ? 1.1 : 1.3) * sy;
    const rnd = [r(), r(), r()];
    if (!fieldKeep(f, sdf, x, z)) continue;
    let gy = originY;
    if (useHeight) { const h = heightSource?.(x, z); if (Number.isFinite(h)) gy = h; }
    let list = by.get(e.arch);
    if (!list) by.set(e.arch, list = []);
    list.push([u / sx, v / sz, gy - originY, hm, rnd, [c[0] * jit, c[1] * jit, c[2] * jit], e.variant]);
    total++;
  }
  const half = Math.hypot(w / sx, d / sz) / 2;   // raio do campo (a altura de cada flor entra por camada)
  for (const name of LAYERS) {
    const list = by.get(name);
    if (!list) continue;
    const g = layerGeometry(name, list.length), off = g.attributes.aOffset.array, rn = g.attributes.aRand.array, tin = g.attributes.aTint.array;
    list.forEach(([x, z, y, hm, rnd, c, variant], i) => {
      off.set([x, z, y, 1], i * 4);
      rn.set([u8(rnd[0]), u8(Math.max(0, Math.min(1, (hm - 0.5) / 2))), u8(rnd[1]), u8(rnd[2])], i * 4);
      tin.set([u8(c[0]), u8(c[1]), u8(c[2]), variant], i * 4);
    });
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(half, list.reduce((a, q) => Math.max(a, Math.abs(q[2])), 0)) + 2);
    // a caixa é a do campo (contorno de seleção, foco da câmera): a calculada pelo three seria a de uma planta só
    const box = new THREE.Box3();
    for (const q of list) box.expandByPoint(_p.set(q[0], q[2], q[1]));
    box.max.y += 1 / sy;
    g.computeBoundingBox = function () { this.boundingBox = box.clone(); };
    g.computeBoundingBox();
    const mesh = new THREE.Mesh(g, bareMaterial());
    mesh.name = 'flowerFieldBare';
    mesh.castShadow = false; mesh.receiveShadow = true; mesh.raycast = raycastPlants;
    Object.assign(mesh.userData, { noAO: true, noDepth: true, noMerge: true, flora: name });
    group.add(mesh);
  }
  group.userData.reliefMissing = missing;
  group.userData.count = total;
  return group;
}

// ---------------------------------------------------------------- anel × malha própria
const live = new Set();
/** Reavalia os campos vivos (terreno que chegou depois, piso novo, grama apagada). Devolve quantos mudaram. */
export function flushPendingFlowerFields() {
  let n = 0;
  for (const h of live) if (h.sync()) n++;
  return n;
}

/** O anel só planta em terreno gramado: campo alto do chão, sobre piso ou terra nua usa a malha própria. */
function onGround(f, originY) {
  const h = heightSource?.(f.x, f.z);
  if (!Number.isFinite(h) || Math.abs(originY - h) > 0.4) return false;
  if (!coverSource) return true;
  const R = f.w * 0.35;
  let sum = 0;
  for (const [dx, dz] of [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]]) sum += coverSource(f.x + dx, f.z + dz);
  return sum / 5 >= 0.3;
}

/** Objeto de um campo: registra no anel ou monta a malha própria, e troca sozinho quando a cena muda. */
function fieldObject(f, e, { needGround = false } = {}) {
  const object = grp(), originY = e?.position ? (e.position[1] ?? e.position.y ?? 0) : 0, scale = e?.scale || [1, 1, 1];
  let bare = null, registered = false;
  const drop = () => {
    if (!bare) return;
    bare.traverse(o => o.geometry?.dispose?.());
    bare.removeFromParent(); bare = null;
  };
  const h = {
    sync() {
      const ring = !!(f.id && e?.position) && FIELD_REG.active() && (!needGround || onGround(f, originY));
      if (ring) {
        if (registered) return false;
        FIELD_REG.add(f.id, f); registered = true; drop();
        return true;
      }
      let changed = false;
      if (registered) { FIELD_REG.remove(f.id); registered = false; changed = true; }
      // malha própria: monta, ou refaz quando o relevo que faltava aparece
      if (bare && !(bare.userData.reliefMissing && Number.isFinite(heightSource?.(f.x, f.z)))) return changed;
      drop();
      bare = buildBare(f, originY, scale, !needGround && !!e?.position);
      for (const m of bare.children) m.userData.entityId = e?.id;
      object.add(bare);
      return true;
    },
  };
  h.sync();
  if (e?.position) live.add(h);
  const tick = () => {
    if (FIELD_REG.active()) return;
    // sem anel ninguém atualiza o centro/raio do fade (tempo, frustum, sol e pisadas vêm do hook global do terreno)
    const c = GRASS_SHARED.uCamPos.value;
    FLORA_U.uRingC.value.set(c.x, c.z); FLORA_U.uRingR.value = 200; FLORA_U.uFlowerK.value = 1;
  };
  const dispose = () => { live.delete(h); if (registered) FIELD_REG.remove(f.id); registered = false; drop(); };
  return { object, tick, dispose };
}

// ---------------------------------------------------------------- campo japonês ('pack:flower-field')
const PACK_SPECIES = { cosmos: 'cosmos', higanbana: 'higanbana', nanohana: 'nanohana', lavanda: 'lavender', ajisai: 'hydrangea', hortensia: 'hydrangea', yuri: 'lily' };
/** kinds = FLOWER_KINDS de build/assetsAsia.js (tipo → cores). Um tipo: as cores dele; vários: as cores naturais de cada espécie. */
function buildPack(p, ctx, kinds) {
  const e = ctx?.entity, seed = (p.seed | 0) || 1, R0 = clamp(p.r, 4, 7.5, 5.5), sc = e?.scale || [1, 1, 1], s = (sc[0] + sc[2]) / 2;
  const names = Object.keys(kinds).filter((_, i) => (i + seed % 8) % 5 !== 0);
  const one = kinds[p.kind] ? p.kind : null;
  const mix = one
    ? { mode: 'mix', sp: [PACK_SPECIES[one] || 'cosmos'], cols: kinds[one], spread: 'even' }
    : { mode: 'species', sp: [...new Set(names.map(k => PACK_SPECIES[k] || 'cosmos'))], cols: [], spread: 'even' };
  const o = e?.position;
  const f = { id: e?.id, shape: 'round', w: 2 * R0 * s, d: 2 * R0 * s, density: 4.4, soft: 0.25 * R0 * s, palette: 'mix', seed, mix,
    x: o ? o[0] : 0, z: o ? o[2] : 0, yaw: e?.rotation?.[1] || 0, scale: sc[1] };
  const out = fieldObject(f, e, { needGround: true });
  // o anel não tem malha da entidade: alvo invisível para o mestre continuar podendo clicar no campo
  const pick = new THREE.Object3D();
  pick.name = 'flower-field-pick';
  pick.userData.entityId = e?.id;
  pick.raycast = (raycaster, hits) => {
    const m = pick.matrixWorld.elements, ray = raycaster.ray;
    if (Math.abs(ray.direction.y) < 1e-4) return;
    const t = (m[13] + 0.1 - ray.origin.y) / ray.direction.y;
    if (t < raycaster.near || t > raycaster.far) return;
    const point = ray.at(t, new THREE.Vector3());
    if (Math.hypot(point.x - m[12], point.z - m[14]) <= R0 * s) hits.push({ distance: t, point, object: pick });
  };
  out.object.add(pick);
  return out;
}

/** Ponto dentro da forma (coordenadas locais, centro na origem). */
function samplePoint(shape, w, d, r) {
  if (shape === 'round') { const R = w / 2, a = r() * Math.PI * 2, t = Math.sqrt(r()) * R; return [Math.cos(a) * t, Math.sin(a) * t]; }
  if (shape === 'oval') { const a = r() * Math.PI * 2, t = Math.sqrt(r()); return [Math.cos(a) * t * w / 2, Math.sin(a) * t * d / 2]; }
  return [(r() - 0.5) * w, (r() - 0.5) * d];
}

/** Malha assada (cor por vértice, índices nos dois sentidos): não é mais usada pelo jogo, só por ferramentas e testes.
 *  origin = posição da entidade (mundo): cada flor é amostrada no relevo e a base fica na altura do chão dela. */
export function buildFlowerFieldGeometry(p, origin, yaw = 0) {
  const shape = p.shape === 'round' || p.shape === 'oval' ? p.shape : 'rect';
  const w = clamp(p.w, 1, FF_SIDE, 8), d = clamp(p.d, 1, FF_SIDE, 8);
  const n = Math.min(FF_BAKE, ffCount({ ...p, shape, w, d }));
  const pal = FIELD_PALETTES[p.palette] || FIELD_PALETTES.mix;
  const out = { pos: [], col: [], nor: [], idx: [] };
  const r = rng((p.seed | 0) || 1), seed = (p.seed | 0) || 1;
  const ox = origin?.[0] ?? origin?.x ?? 0, oy = origin?.[1] ?? origin?.y ?? 0, oz = origin?.[2] ?? origin?.z ?? 0;
  // o grupo gira em Y pela rotação da entidade: o ponto local vai para o mundo por essa rotação antes de amostrar o relevo
  const cy = Math.cos(yaw || 0), sy = Math.sin(yaw || 0);
  let reliefMissing = false;
  for (let k = 0; k < n; k++) {
    const [x, z] = samplePoint(shape, w, d, r);
    const wx = cy * x + sy * z, wz = -sy * x + cy * z;
    const gy = heightSource ? heightSource(ox + wx, oz + wz) : null;
    if (!Number.isFinite(gy)) reliefMissing = true;
    const y0 = Number.isFinite(gy) ? gy - oy : 0;
    // zona cromática: faixas/tapetes por espécie (ruído no mundo local do campo), fusão nas bordas por sorteio curto
    const zn = Math.max(0, Math.min(0.999, (fbm2(x * 0.22 + seed * 3.1, z * 0.22, 5) - 0.22) / 0.56 + (r() - 0.5) * 0.1));
    const sp = SPECIES[pal[Math.max(0, Math.min(pal.length - 1, Math.floor(zn * pal.length)))]];
    const c = speciesColor(sp, (r() * sp.colors.length) | 0), j = 0.94 + r() * 0.12;
    bakeFlower(out, sp, [c[0] * j, c[1] * j, c[2] * j], x, y0, z, r() * Math.PI * 2, (sp.h[0] + r() * (sp.h[1] - sp.h[0])) * (0.9 + r() * 0.25));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
  g.setIndex(out.pos.length / 3 < 65535 ? new THREE.BufferAttribute(new Uint16Array(out.idx), 1) : new THREE.BufferAttribute(new Uint32Array(out.idx), 1));
  g.computeBoundingSphere();
  g.userData.reliefMissing = reliefMissing;
  return g;
}

registerPrimitive('flowerfield', {
  label: 'Campo de flores (mestre)', category: 'Natureza', icon: '🌸', hidden: true, collider: 'none',
  defaults: { shape: 'rect', w: 8, d: 8, density: 3, palette: 'mix', seed: 1 },
  build: (p, ctx) => fieldObject(ffDesc(p, ctx?.entity), ctx?.entity),
  buildPack,   // V9 (P2b): 'pack:flower-field' chega aqui por getPrimitive (sem importar este módulo nos geradores)
});
