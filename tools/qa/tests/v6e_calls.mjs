// V6 pacote E (item 25) — diagnóstico: quantas malhas (≈ draw calls) cada tipo de objeto põe na cena e quantas fazem
// sombra, para achar o que pesa nos mapas temáticos. TYPE=japan-modern SIZE=medium SEED=4 NIGHT=0|1
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'japan-modern', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), NIGHT = process.env.NIGHT === '1';
  const r = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    await import('/js/build/themes.js'); await import('/js/build/themeCity.js');
    await t.quality('alta');
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: ${NIGHT} });
    await t.sleep(4000);
    const by = {};
    for (const v of app.scenes.views.values()) {
      const e = v.e; if (!e || !v.root) continue;
      const k = e.kind === 'prop' ? String(e.primitive) : e.kind;
      const o = by[k] ||= { n: 0, meshes: 0, shadow: 0, tris: 0 };
      o.n++;
      v.root.traverse(m => { if (m.isMesh && m.visible !== false) { o.meshes++; if (m.castShadow) o.shadow++; const gg = m.geometry; o.tris += Math.round((gg.index ? gg.index.count : (gg.attributes.position?.count || 0)) / 3) * (m.isInstancedMesh ? m.count : 1); } });
    }
    const rows = Object.entries(by).sort((a, b) => b[1].tris - a[1].tris).slice(0, 30).map(([k, o]) => k + ' n' + o.n + ' m' + o.meshes + ' s' + o.shadow + ' t' + o.tris);
    const tot = Object.values(by).reduce((a, o) => ({ meshes: a.meshes + o.meshes, shadow: a.shadow + o.shadow, tris: a.tris + o.tris }), { meshes: 0, shadow: 0, tris: 0 });
    return { tot, rows, batches: app.scenes.batcher?.groups?.size };`, 900000);
  return { r, pass: !!r.ok, errors: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
