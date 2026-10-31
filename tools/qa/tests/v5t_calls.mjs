// V5 pacote T1 — diagnóstico: malhas desenháveis (camada da câmera, visíveis) por tipo de entidade na cidade gerada.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const res = (await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false });
    const g = await t.gen('city', { size: '${process.env.SIZE || 'large'}', seed: 4, night: false });
    const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
    t.cam(cx, b.size * 0.75, cz + b.size * 0.95, cx, 0, cz);
    await t.sleep(6000);
    const cam = app.engine.camera; const by = {}, sh = {};
    app.engine.scene.traverseVisible(o => {
      if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine) || !o.layers.test(cam.layers)) return;
      let id = null; for (let q = o; q && !id; q = q.parent) id = q.userData?.entityId;
      const e = id && st.entity(id);
      const k = e ? (e.kind === 'prop' ? 'prop:' + String(e.primitive).replace(/^pack:/, '').split(':')[0] : e.kind) : (o.isInstancedMesh ? 'instanced' : (o.name || o.type));
      by[k] = (by[k] || 0) + 1; if (o.castShadow) sh[k] = (sh[k] || 0) + 1;
    });
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, n]) => k + ' ' + n + (sh[k] ? ' (sombra ' + sh[k] + ')' : ''));
    return { total: Object.values(by).reduce((a, b) => a + b, 0), top, lod: app.cityLod?.stats };`, 900000)); const out = res.r ?? res;
  return { out, pass: true, errors: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
