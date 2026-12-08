// V8 W2 D5 — conjunto de salão fundido: várias almofadas (e outras peças decorativas sem colisor) de um ambiente viram
// UMA entidade 'pack:dining-set'. Cada item é [id, x, y, z, ry, params] (coordenadas locais ao conjunto); a geometria de
// cada peça é levada ao lugar e as malhas são fundidas por material e sombra (uma malha por grupo). Se as peças não
// puderem ser fundidas (atributos diferentes), cada uma fica como malha separada (mesmo efeito visual, sem perda).
// Só usa primitivas já registradas em 'pack:<id>' (não cria geometria nova). Oculta na biblioteca (uso do gerador).
// Quem monta a lista é establishments.js (fuseDecorSets): comida pegável, cadeiras com furniture.id e mesas ficam de fora.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive, buildPrimitive, getPrimitive } from '../engine/primitives.js';

registerPrimitive('pack:dining-set', {
  label: 'Conjunto de salão (fundido)', category: 'Restaurante', icon: '🟥', hidden: true, collider: 'none', defaults: { items: [] },
  build: (p) => {
    const g = new THREE.Group();
    const buckets = new Map();
    for (const it of (Array.isArray(p.items) ? p.items : [])) {
      const [id, x, y, z, ry, params] = it;
      if (!getPrimitive('pack:' + id)) continue;
      const built = buildPrimitive('pack:' + id, params || {});
      if (!built?.object) continue;
      const sub = built.object;
      sub.position.set(x, y, z); sub.rotation.set(0, ry || 0, 0); sub.updateMatrixWorld(true);
      sub.traverse(o => {
        if (!o.isMesh || !o.visible || !o.geometry || Array.isArray(o.material)) return;
        const key = o.material.uuid + (o.castShadow ? '|s' : '|n');
        const gg = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'uv'].includes(k)) gg.deleteAttribute(k);
        if (!gg.attributes.normal) gg.computeVertexNormals();
        gg.applyMatrix4(o.matrixWorld);
        if (!buckets.has(key)) buckets.set(key, { mat: o.material, shadow: o.castShadow, geos: [] });
        buckets.get(key).geos.push(gg);
      });
    }
    for (const b of buckets.values()) {
      let merged = null;
      try { merged = mergeGeometries(b.geos, false); } catch { merged = null; }
      if (merged) {
        b.geos.forEach(q => q.dispose());
        const m = new THREE.Mesh(merged, b.mat); m.castShadow = b.shadow; m.receiveShadow = true; g.add(m);
      } else for (const q of b.geos) { const m = new THREE.Mesh(q, b.mat); m.castShadow = b.shadow; m.receiveShadow = true; g.add(m); }
    }
    return g;
  },
});
