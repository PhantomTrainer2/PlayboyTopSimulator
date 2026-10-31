// V5 pacote C — custo de CPU só do laço do passe de "metal" do SSR (antes × agora), sem desenhar: cidade com rio,
// 200 repetições de cada, alternadas. Saída: ms por quadro de cada versão do laço.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, THREE = await import('three');
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('city', { size: 'medium', seed: 3 });
    app.water.decorateMap(m, { kind: 'river', seed: 3 });
    for (let i = 0; i < m.entities.length; i += 200) await st.createEntities(m.entities.slice(i, i + 200));
    await new Promise(r => setTimeout(r, 10000));
    const scene = app.engine.scene, sel = new Set(), on = new THREE.MeshBasicMaterial(), off = new THREE.MeshBasicMaterial(), none = new THREE.MeshBasicMaterial({ visible: false });
    const alphaOff = new WeakMap(); const afor = s => { let a = alphaOff.get(s); if (!a) { a = new THREE.MeshBasicMaterial({ map: s.map, alphaTest: s.alphaTest }); alphaOff.set(s, a); } return a; };
    const swapped = [], skip = [], alpha = [];
    const oldLoop = () => { swapped.length = 0; scene.traverseVisible(child => { if (!child.material) return; swapped.push(child, child.material); child.material = sel.has(child) ? on : off; }); for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1]; };
    const classify = () => { const map = new Map(); scene.traverse(o => { const mm = o.material; if (!mm) return; if (!o.isMesh || o.userData.noDepth || !o.geometry?.attributes?.normal) map.set(o, 1); else if (mm.alphaTest > 0 && mm.map && !o.isInstancedMesh && !o.isSkinnedMesh && !o.isBatchedMesh) map.set(o, 2); }); return map; };
    let spec = null, age = 0;
    const newLoop = () => { swapped.length = 0; skip.length = 0; alpha.length = 0; if (!spec || ++age > 15) { age = 0; spec = classify(); }
      scene.traverseVisible(child => { const mm = child.material; if (!mm) return; swapped.push(child, mm);
      if (sel.has(child)) { child.material = on; return; }
      const k = spec.get(child);
      if (k === 1) { skip.push(child); child.material = none; }
      else if (k === 2 && mm.alphaTest > 0 && mm.map) { alpha.push(child); child.material = afor(mm); }
      else child.material = off; }); for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1]; };
    let n = 0; scene.traverseVisible(o => { if (o.material) n++; });
    const T = { old: 0, new: 0 };
    for (let w = 0; w < 20; w++) { oldLoop(); newLoop(); }
    for (let k = 0; k < 200; k++) { let t = performance.now(); oldLoop(); T.old += performance.now() - t; t = performance.now(); newLoop(); T.new += performance.now() - t; }
    return { drawables: n, oldMs: +(T.old / 200).toFixed(3), newMs: +(T.new / 200).toFixed(3), skip: skip.length, alpha: alpha.length };`, 300000);
  return { pass: r.ok && r.r.newMs - r.r.oldMs < 0.25, r: r.ok ? r.r : r.e, errors: msgs.filter(m => /pageerror/i.test(m)).slice(0, 5) };
};
