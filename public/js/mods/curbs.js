// V8 (V2, 3.3c) — Meio-fio nas cidades modernas: faixa levemente elevada onde a calçada encontra a rua (geometria em build/curbs.js).
// Uma única malha para o mapa inteiro, sem colisão e sem seleção (só visual), material único. Só se aplica a pisos "Calçada*"
// sem giro e a ruas "Rua/Avenida" (as cidades geradas). Refaz com pausa de 0,8 s quando eles mudam; nada por quadro.
import * as THREE from 'three';
import { curbBoxes, curbBuffers } from '../build/curbs.js';
import { logLimited } from '../core/util.js';

const WALK = /^cal[çc]ada/i;
const ROAD = /^(rua|avenida)/i;

export function install(app) {
  const st = app.store;
  const S = app.curbs = { mesh: null, mat: null, count: 0, ms: 0, rebuild: () => schedule(true) };
  let timer = 0, group = null;

  const rectOf = e => {
    if (e.kind !== 'prop' || e.primitive !== 'floor' || !e.position || e.rotation?.[1] || (e.level ?? 0) > 0) return null;
    if (e.scale && !e.scale.every(v => v === 1)) return null;
    const p = e.params || {}, hw = (+p.w || 0) / 2, hd = (+p.d || 0) / 2;
    if (hw <= 0 || hd <= 0) return null;
    return { x0: e.position[0] - hw, x1: e.position[0] + hw, z0: e.position[2] - hd, z1: e.position[2] + hd, y: e.position[1] };
  };

  function destroy() {
    if (S.mesh) { S.mesh.removeFromParent(); S.mesh.geometry.dispose(); S.mesh = null; }
    S.count = 0;
  }

  function build() {
    timer = 0;
    const walks = [], roads = [], gaps = [];
    for (const e of Object.values(st.scene?.entities || {})) {
      if (e.kind === 'prop' && e.primitive === 'pack:crosswalk' && e.position && Array.isArray(e.params?.list)) { // V8 (U-A): faixas de pedestres abrem o meio-fio
        for (const [x, z, ry, w, d] of e.params.list) {
          const q = Math.abs(Math.sin((+ry || 0) + (e.rotation?.[1] || 0))) > 0.7, hw = (q ? +d : +w) / 2, hd = (q ? +w : +d) / 2, cx = e.position[0] + (+x || 0), cz = e.position[2] + (+z || 0);
          if (hw > 0 && hd > 0) gaps.push({ x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd });
        }
        continue;
      }
      if (e.kind !== 'prop' || e.primitive !== 'floor') continue;
      const nm = String(e.name || '');
      const isW = WALK.test(nm), isR = ROAD.test(nm);
      if (!isW && !isR) continue;
      const r = rectOf(e);
      if (r) (isW ? walks : roads).push(r);
    }
    destroy();
    if (!walks.length || !roads.length) return;
    const t0 = performance.now();
    const boxes = curbBoxes(walks, roads, gaps);
    if (!boxes.length) return;
    const { pos, nor } = curbBuffers(boxes);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const mat = S.mat ||= new THREE.MeshStandardMaterial({ color: '#8c8e94', roughness: 0.92, metalness: 0 });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'meio-fio';
    mesh.castShadow = false; mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.raycast = () => { };
    mesh.userData.noAO = true; mesh.userData.noPick = true;
    if (!group) { group = new THREE.Group(); group.name = 'meio-fio-grupo'; app.engine.scene.add(group); }
    group.add(mesh);
    S.mesh = mesh; S.count = boxes.length; S.ms = +(performance.now() - t0).toFixed(1);
    app.scenes.warmObject?.(group).catch?.(err => logLimited('warn', '[meio-fio] warm', err));
  }

  function schedule(now = false) {
    clearTimeout(timer);
    timer = setTimeout(() => { try { build(); } catch (err) { logLimited('warn', '[meio-fio]', err); } }, now ? 30 : 800);
  }

  const touches = e => e && e.kind === 'prop' && ((e.primitive === 'floor' && (WALK.test(e.name || '') || ROAD.test(e.name || ''))) || e.primitive === 'pack:crosswalk');
  app.scenes.on?.('loaded', () => schedule());
  app.scenes.on?.('entity.added', e => { if (touches(e)) schedule(); });
  app.scenes.on?.('entity.changed', (e, ch) => { if (touches(e) && (!ch || 'position' in ch || 'params' in ch || 'scale' in ch || 'rotation' in ch)) schedule(); });
  app.scenes.on?.('entity.removed', (id, kind) => { if (kind === 'prop') schedule(); });
}
