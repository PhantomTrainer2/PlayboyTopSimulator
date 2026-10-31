// Instanciamento automático: peças estáticas idênticas (mesma geometria + material), como janelas
// fechadas de um prédio, viram UMA InstancedMesh — um draw call para todas.
//   const h = batcher.add(geometry, material, matrixWorld, { entityId, receiveShadow })
//   h.setVisible(false) · h.setMatrix(m) · h.remove()
// O picking resolve o token/entidade pelo instanceId (userData.batch.owners).
import * as THREE from 'three';

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class InstanceBatcher {
  constructor(parent) {
    this.parent = parent;
    this.groups = new Map();
  }

  _group(geometry, material, flags) {
    const key = `${geometry.uuid}|${material.uuid}|${flags.castShadow ? 1 : 0}${flags.receiveShadow ? 1 : 0}|${flags.noAO ? 1 : 0}`;
    let g = this.groups.get(key);
    if (!g) {
      g = { key, geometry, material, flags, cap: 0, count: 0, free: [], owners: [], matrices: [], mesh: null };
      this._grow(g, 16);
      this.groups.set(key, g);
    }
    return g;
  }

  _grow(g, cap) {
    const mesh = new THREE.InstancedMesh(g.geometry, g.material, cap);
    mesh.castShadow = !!g.flags.castShadow;
    mesh.receiveShadow = !!g.flags.receiveShadow;
    mesh.frustumCulled = false; // instâncias espalhadas pelo mapa (a GPU descarta o que não aparece)
    mesh.userData = { batch: g, noAO: !!g.flags.noAO, glass: !!g.flags.glass };
    for (let i = 0; i < g.count; i++) mesh.setMatrixAt(i, g.matrices[i] || ZERO);
    for (let i = g.count; i < cap; i++) mesh.setMatrixAt(i, ZERO);
    mesh.count = g.count;
    mesh.instanceMatrix.needsUpdate = true;
    if (g.mesh) { g.mesh.removeFromParent(); g.mesh.dispose(); }
    g.mesh = mesh;
    g.cap = cap;
    this.parent.add(mesh);
  }

  add(geometry, material, matrix, flags = {}) {
    const g = this._group(geometry, material, flags);
    let i = g.free.pop();
    if (i === undefined) {
      i = g.count++;
      if (g.count > g.cap) this._grow(g, g.cap * 2);
      g.mesh.count = g.count;
    }
    g.owners[i] = flags.entityId || null;
    g.matrices[i] = matrix.clone();
    g.mesh.setMatrixAt(i, matrix);
    g.mesh.instanceMatrix.needsUpdate = true;
    let visible = true, alive = true;
    const self = this;
    return {
      setMatrix(m) { if (!alive) return; g.matrices[i].copy(m); if (visible) { g.mesh.setMatrixAt(i, m); g.mesh.instanceMatrix.needsUpdate = true; } },
      setVisible(v) {
        if (!alive || v === visible) return;
        visible = v;
        g.mesh.setMatrixAt(i, v ? g.matrices[i] : ZERO);
        g.mesh.instanceMatrix.needsUpdate = true;
      },
      remove() {
        if (!alive) return;
        alive = false;
        g.mesh.setMatrixAt(i, ZERO);
        g.mesh.instanceMatrix.needsUpdate = true;
        g.owners[i] = null;
        g.free.push(i);
        if (g.free.length === g.count) self._dropGroup(g);
      },
    };
  }

  _dropGroup(g) {
    g.mesh.removeFromParent();
    g.mesh.dispose();
    this.groups.delete(g.key);
  }

  /** Malhas instanciadas (para o picking). */
  meshes() { return [...this.groups.values()].map(g => g.mesh); }

  clear() { for (const g of [...this.groups.values()]) this._dropGroup(g); }
}
