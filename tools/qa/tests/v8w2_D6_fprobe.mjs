// V8 W2 D6 — sonda: malhas da fachada fundida (caixas e posições no mundo). Só medição.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const r = await mainEval(page, `
    const f = window.__f, app = window.vtt, st = app.store;
    await f.clear();
    await f.gen('library', { size: 'medium', seed: 4, style: 'modern' });
    await f.ready(60000); await f.frames(30);
    const t = Object.values(st.scene.entities).find(e => e.primitive === 'pack:facade-awning');
    const v = app.scenes.view(t.id);
    const out = [];
    const root = v.root || v.group || v.object;
    root.updateMatrixWorld(true);
    root.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; out.push({ vis: o.visible, mat: o.material?.type, map: !!o.material?.map, min: [b.min.x,b.min.y,b.min.z].map(n=>+n.toFixed(2)), max: [b.max.x,b.max.y,b.max.z].map(n=>+n.toFixed(2)), wp: o.getWorldPosition(o.position.clone()).toArray().map(n=>+n.toFixed(2)) }); } });
    return { rootKeys: Object.keys(v).filter(k => /root|group|object|content/.test(k)), n: out.length, meshes: out.slice(0, 12), pos: t.position };
  `, 300000);
  return { ok: r.ok, r: r.r, e: r.e };
};
