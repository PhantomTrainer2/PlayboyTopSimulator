// Otimizações de renderização: junta malhas estáticas por material (menos draw calls) e
// caches de geometria/material compartilhados entre entidades iguais (janelas, portas...).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _inv = new THREE.Matrix4();
const _rel = new THREE.Matrix4();

/**
 * Junta as malhas estáticas de um objeto por material (e sombra). Não toca em malhas com
 * userData.noMerge, instanciadas, com skin/morph ou material múltiplo. Retorna quantas sobraram.
 */
export function mergeStatic(root, { minGroup = 2 } = {}) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const groups = new Map();
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.morphTargetInfluences || Array.isArray(o.material) || !o.geometry) return;
    for (let p = o; p && p !== root; p = p.parent) if (p.userData.noMerge || p.userData.part) return;
    if (!o.visible) return;
    const g = o.geometry;
    const attrs = Object.keys(g.attributes).filter(k => k === 'position' || k === 'normal' || k === 'uv' || k === 'color').sort().join(',');
    const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${attrs}|${o.renderOrder}`;
    let list = groups.get(key);
    if (!list) groups.set(key, list = []);
    list.push(o);
  });
  let merged = 0;
  for (const list of groups.values()) {
    if (list.length < minGroup) continue;
    const geos = [];
    for (const o of list) {
      _rel.multiplyMatrices(_inv, o.matrixWorld);
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(_rel);
      geos.push(g);
    }
    let geo;
    try { geo = mergeGeometries(geos, false); } catch { geo = null; }
    for (const g of geos) if (g !== geo) g.dispose();
    if (!geo) continue;
    const first = list[0];
    const mesh = new THREE.Mesh(geo, first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.userData = { ...first.userData, merged: true };
    for (const o of list) {
      o.removeFromParent();
      if (!o.geometry.userData?.shared) o.geometry.dispose();
    }
    root.add(mesh);
    merged += list.length - 1;
  }
  // grupos vazios que sobraram
  const empty = [];
  root.traverse(o => { if (o !== root && !o.isMesh && !o.isLight && o.children.length === 0 && o.type === 'Group') empty.push(o); });
  for (const o of empty) o.removeFromParent();
  return merged;
}

// ---------------------------------------------------------------- caches compartilhados
const geoCache = new Map();
const matCache = new Map();

/** Geometria compartilhada por chave (não descartar: userData.shared). */
export function sharedGeometry(key, build) {
  let g = geoCache.get(key);
  if (!g) {
    g = build();
    g.userData.shared = true;
    geoCache.set(key, g);
    if (geoCache.size > 4000) { const k0 = geoCache.keys().next().value; geoCache.delete(k0); }
  }
  return g;
}

/** Material compartilhado por chave (não descartar: userData.shared). */
export function sharedMaterial(key, build) {
  let m = matCache.get(key);
  if (!m) { m = build(); m.userData.shared = true; matCache.set(key, m); }
  return m;
}

/** Caixas (largura, altura, profundidade, x, y, z) juntas numa geometria só. */
export function boxesGeometry(boxes) {
  const parts = boxes.map(([w, h, d, x, y, z]) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; });
  const geo = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return geo;
}

/** Descarta só o que não é compartilhado. */
/**
 * Tira a malha das sombras de luzes pontuais/spot (continua projetando a sombra do sol/lua).
 * Malhas enormes (terreno, florestas e frutas instanciadas) entram nas 6 faces do cubo de sombra de
 * toda tocha: centenas de milhares de triângulos por quadro sem diferença visível.
 */
export function noPointShadow(mesh) {
  let saved = Infinity;
  mesh.onBeforeShadow = (r, o, cam, shadowCam, geo) => {
    if (!shadowCam.isPerspectiveCamera) return;
    saved = geo.drawRange.count;
    geo.drawRange.count = 0;
  };
  mesh.onAfterShadow = (r, o, cam, shadowCam, geo) => {
    if (shadowCam.isPerspectiveCamera) geo.drawRange.count = saved;
  };
  return mesh;
}

export function disposeObject(root) {
  root.traverse(o => {
    if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) if (m && !m.userData?.shared) m.dispose();
  });
}
