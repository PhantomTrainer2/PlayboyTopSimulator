// V8 (D3b) — galeria das peças pack:city-* (fotos) e contagem de malhas/triângulos por peça. Env: ONLY=ids separados por vírgula
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
const ALL = [
  ['city-tower', { r: 3.4, h: 16, shape: 'round', roof: 'cone', seed: 1 }, 8], ['city-tower', { r: 3.4, h: 16, shape: 'square', roof: 'merlon', seed: 2 }, 8],
  ['city-rowhouse', { w: 7.5, d: 9, floors: 3, seed: 1, tone: 0 }, 10], ['city-rowhouse', { w: 8.5, d: 9, floors: 4, seed: 2, tone: 2 }, 10],
  ['city-tradehall', { w: 24, d: 11 }, 26], ['city-campanile', { w: 5.2, h: 28 }, 8], ['city-pillory', {}, 4], ['city-warehouse', { w: 12, d: 9 }, 14],
  ['city-mansion', { w: 13, d: 10, floors: 2 }, 15], ['city-crane', { h: 9 }, 6], ['city-boat', { len: 9 }, 5], ['city-pier', { length: 9, width: 2.6 }, 4], ['city-quay', { length: 12 }, 14],
  ['city-bridge', { L: 28, W: 8.6 }, 30], ['city-barbican', { w: 15, d: 5.2 }, 18], ['city-scaffold', { w: 8, d: 7 }, 12], ['city-signpost', { n: 3 }, 2], ['city-clothesline', { length: 6 }, 7],
  ['city-banner', {}, 2], ['city-cathedral-deco', {}, 30], ['city-cathedral-roof', {}, 30],
];
export default async ({ page, outDir, base, msgs }) => {
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const list = ALL.filter(a => !only || only.includes(a[0]));
  const out = { items: {} };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); await import('/js/build/cityAssets.js'); await import('/js/build/cityBuildings.js'); await import('/js/build/cityPort.js'); await __t2.clear(); return 1;`, 120000);
  for (let i = 0; i < list.length; i++) {
    const [id, params, w] = list[i];
    await ev(page, `await __t2.clear(); return 1;`, 60000);
    const r = await ev(page, `
      const st = window.vtt.store;
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
      const e = { kind: 'prop', name: ${JSON.stringify(id)}, primitive: 'pack:${id}', params: ${JSON.stringify(params)}, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true };
      const rr = await st.createEntities([e]);
      await __d2.settle(1200);
      const v = window.vtt.scenes.views.get(rr.ids[0]); let tris = 0, meshes = 0; (v?.content || v?.root)?.traverse?.(o => { if (o.isMesh) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
      return { tris: Math.round(tris), meshes, ok: !!v?.content };`, 120000);
    out.items[id + i] = r;
    const d = w * 2.3;
    for (const [nm, p, t] of [['a', [d * 0.8, w * 0.7, d * 0.9], [0, w * 0.5, 0]], ['b', [-d * 0.9, w * 0.6, -d * 0.7], [0, w * 0.5, 0]]]) {
      await ev(page, `__t2.cam(${p[0]}, ${p[1]}, ${p[2]}, ${t[0]}, ${t[1]}, ${t[2]}); await __t2.frames(30); return 1;`);
      await page.screenshot({ path: `${outDir}/${id}_${i}${nm}.png` });
    }
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m));
  out.pass = out.errors.length === 0 && Object.values(out.items).every(x => x.ok);
  return out;
};
