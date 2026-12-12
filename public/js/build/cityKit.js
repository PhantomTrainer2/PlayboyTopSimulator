// V8 (D3b) — ferramentas comuns das peças da cidade medieval monumental (cityAssets.js, cityBuildings.js, cityPort.js):
// materiais compartilhados (mesma chave de pedra do castelo: sem programa novo), prisma de telhado, arco, registro 'pack:city-*'
// e contornos de colisão próprios. Tudo é geometria FUNDIDA de cor por vértice (kit3d.colored), em cache pela chave.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import { registerFootprints } from '../engine/generators.js';
import { PI, mat, M, grp, colored, vcol, rng, part } from './kit3d.js';
import { hdrMat } from './glowKit.js';

export { PI, M, grp, colored, rng, part, THREE };
export const DEFS = {};
export const FOOT = {};
/** Registra uma peça (id sem prefixo) e sua pegada [w, d, altura-em-colisão (0/1), nome, 'none'?]. */
export const def = (id, d, foot = null) => { DEFS[id] = d; if (foot) FOOT[id] = foot; };

const texV = id => mat('castlev:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
/** Malha de pedra texturizada (cor por vértice). */
export const SM = (parent, key, fill, tex = 'stone') => M(parent, colored(key, fill), texV(tex));
/** Malha de cor por vértice (reboco, madeira, telhas, metal). */
export const CM = (parent, key, fill, rough = 0.8, metal = 0) => M(parent, colored(key, fill), vcol(rough, metal));
/** Malha emissiva (HDR para o bloom). */
export const GLOW = (parent, key, fill, intensity = 2.6) => { const m = M(parent, colored(key, fill), hdrMat(intensity)); m.castShadow = false; m.receiveShadow = false; return m; };

export const C = {
  stone: '#b4ab9c', stone2: '#9c9384', stone3: '#857c6e', ashlar: '#cfc6b0', ashlar2: '#bdb399', slate: '#3e4a5c', tile: '#8c4a32', tile2: '#7a3f2a',
  wood: '#6b4426', wood2: '#4e331d', timber: '#3f2c1c', gold: '#d8a93c', iron: '#3a3a3c', verd: '#5fa391', verd2: '#4a8a7a', verd3: '#6fb5a0',
  glass: '#1c2a3a', dark: '#17140f',
  plaster: ['#e8dcc0', '#e0c9a6', '#d6c9b3', '#ead6b8', '#cdd7c2', '#e3b9a0', '#d9d0bd'],
};

/** Prisma triangular (telhado de duas águas): largura w (x), altura h (y), comprimento len (z), base em y = 0, centrado. */
export function prism(w, h, len) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2);
  g.userData.temp = true;
  return g;
}
/** Telhado de 2 águas com a cumeeira ao longo de Z (ry = 0) ou de X (ry = PI/2). Base em y0, vão `span` e comprimento `len`. */
export const gable = (add, color, cx, y0, cz, span, h, len, ry = 0) => add(prism(span, h, len), color, cx, y0, cz, 0, ry, 0);
/** Pirâmide de base quadrada (ou cone de n lados) com a base em y0. */
export const pyr = (add, color, cx, y0, cz, r, h, n = 4, ry = PI / 4) => { const g = new THREE.ConeGeometry(r, h, n); g.userData.temp = true; add(g, color, cx, y0 + h / 2, cz, 0, ry, 0); };
/** Arco de meio círculo (nervura) no plano XY com raio r, espessura t, centro (x, y, z), eixo normal Z (ry gira). */
export const arch = (k, r, t, color, x, y, z, ry = 0) => k.torus(r, t, color, x, y, z, 0, ry, PI);

/** Segmentos de colisão de um retângulo local (x, z, hw, hd) de um objeto (root = Object3D da entidade).
 *  `top` e `bottom` são alturas LOCAIS (base da peça = 0): somam-se ao y da peça no mundo (P5 5.1: peça num platô). */
export function localRect(e, root, lx, lz, hw, hd, top, bottom = 0) {
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.elements;
  const y0 = m[13];
  const P = (x, z) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]];
  const c = [P(lx - hw, lz - hd), P(lx + hw, lz - hd), P(lx + hw, lz + hd), P(lx - hw, lz + hd)];
  const out = [];
  for (let i = 0; i < 4; i++) out.push({ id: e.id, a: c[i], b: c[(i + 1) % 4], bottom: bottom + y0, top: top + y0, thickness: 0.2, move: true, vision: false, light: false, sound: false });
  return out;
}

/** Registra todas as peças deste módulo como 'pack:<id>' (chamado no fim de cada arquivo de peças). */
export function registerCity() {
  for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
  registerFootprints(FOOT);
}
