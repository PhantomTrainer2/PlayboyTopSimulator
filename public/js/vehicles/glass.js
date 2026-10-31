// Vidros quebráveis: cada janela (para-brisa, vidro traseiro, janelas fixas e das portas) é uma malha
// separada (o catálogo marca userData.glass e impede a junção). Estado sincronizado no veículo:
//   vehicle.glass = { [índice]: 1 (trincado) | 2 (estilhaçado) }
// Tiros (fx de impacto perto de um vidro), batidas fortes e explosões quebram; o mestre conserta com "Reparar".
import * as THREE from 'three';
import { M } from './kit.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _box = new THREE.Box3();

/** Lista os vidros na ordem determinística da construção (antes de criar a malha "fechada"). */
export function collectGlass(content) {
  const out = [];
  content.traverse(o => {
    if (!o.isMesh || !o.userData.glass) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    out.push({ mesh: o, mat: o.material, level: 0 });
  });
  return out;
}

/** Aplica o estado sincronizado; devolve as janelas que acabaram de quebrar (para efeito/som). */
export function applyGlass(list, state, wrecked = false) {
  const changed = [];
  list.forEach((g, i) => {
    const lv = wrecked ? 2 : Math.max(0, Math.min(2, Number(state?.[i]) || 0));
    if (lv === g.level) return;
    if (lv > g.level) changed.push({ g, lv });
    g.level = lv;
    g.mesh.material = lv >= 1 ? M.glassBroken() : g.mat;
    g.mesh.visible = lv < 2;
  });
  return changed;
}

/** Centro (mundo) de um vidro. */
export function glassCenter(g, out = new THREE.Vector3()) {
  g.mesh.geometry.boundingBox.getCenter(out);
  return g.mesh.localToWorld(out);
}

/** Vidro mais próximo do ponto (mundo) até `max` metros → índice ou -1. */
export function nearestGlass(list, p, max = 0.35) {
  let best = -1, bd = max;
  list.forEach((g, i) => {
    if (g.level >= 2 || !g.mesh.parent) return;
    // distância à caixa do vidro no espaço da própria malha
    _v.copy(p); g.mesh.worldToLocal(_v);
    _box.copy(g.mesh.geometry.boundingBox).expandByScalar(0.02);
    const d = _box.distanceToPoint(_v);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/** Vidro na direção de um impacto (batida): o mais próximo do ponto local [x, z] na altura do vidro. */
export function glassTowards(list, view, localPoint) {
  let best = -1, bd = Infinity;
  list.forEach((g, i) => {
    if (g.level >= 2) return;
    glassCenter(g, _w); view.root.worldToLocal(_w);
    const d = Math.hypot(_w.x - localPoint[0], _w.z - localPoint[2]);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}
