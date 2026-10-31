// V5 pacote T1 — diagnóstico: custo de montar a vista de cada objeto (buildRegistered × mergeStatic × warmObject).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  const out = (await mainEval(page, `
    const app = window.vtt;
    const P = await import('/js/engine/primitives.js');
    const { mergeStatic } = await import('/js/engine/optimize.js');
    const ids = ['pack:chair-modern', 'pack:dining-table', 'pack:sofa', 'pack:bookshelf-modern', 'pack:grocery-shelf', 'pack:light-switch', 'pack:ceiling-lamp', 'floor', 'fence', 'tree', 'roof', 'pack:streetlight', 'pack:bench-park', 'pack:school-desk', 'veh:sedan'];
    const params = { floor: { w: 4, d: 5, thickness: 0.1, material: 'parquet' }, fence: { length: 3, height: 1.1, style: 'wood' }, tree: { species: 'oak', height: 7, seed: 5 }, roof: { w: 9, d: 8, height: 2, style: 'gable', material: 'roof-tiles' } };
    const r = {};
    for (const id of ids) {
      if (!P.getPrimitive(id)) { r[id] = 'n/a'; continue; }
      const t = [], m = [];
      for (let k = 0; k < 6; k++) {
        const p = id === 'tree' ? { ...params.tree, seed: k + 1 } : id === 'floor' ? { ...params.floor, w: 3 + k } : (params[id] || {});
        const t0 = performance.now();
        const reg = P.buildPrimitive(id, p, { assets: app.scenes.ctx?.assets, entity: { id: 'x' + k, params: p, position: [0, 0, 0] }, isGM: true });
        const t1 = performance.now();
        if (!reg.tick) mergeStatic(reg.object);
        const t2 = performance.now();
        let meshes = 0; reg.object.traverse(o => { if (o.isMesh) meshes++; });
        t.push(+(t1 - t0).toFixed(2)); m.push(+(t2 - t1).toFixed(2));
        if (k === 5) r[id] = { build: t, merge: m, meshes, tick: !!reg.tick };
      }
    }
    return r;`, 120000)).r;
  return { out: out ?? null, pass: true, errors: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
