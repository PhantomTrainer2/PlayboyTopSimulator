// V5 pacote T1 — prints da vila assombrada (61): visão geral e o cemitério/catacumbas de perto (aplica o céu do mapa).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const r = (await mainEval(page, `const t = window.__t, app = t.app, st = app.store;
    const g = await t.gen('${process.env.TYPE || 'horror-village'}', { size: 'small', seed: 21 });
    const sc = g.map.scene; await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 22.5, 'environment.timeSpeed': 0, 'environment.fog.enabled': true, 'environment.fog.density': 0.012, 'weather.type': sc.weather.type });
    const E = Object.values(st.scene.entities);
    const tomb = E.find(e => /tombstone/.test(e.primitive || '')), cat = E.find(e => e.kind === 'note' && /Catacumbas|Túneis/.test(e.title || '')), rit = E.find(e => /ritual-circle/.test(e.primitive || ''));
    window.__spots = { b: sc.bounds, tomb: tomb?.position, cat: cat?.position, rit: rit?.position };
    return window.__spots;`, 900000)).r;
  const b = r.b, cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
  const shots = { overview: [cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz] };
  for (const k of ['tomb', 'cat', 'rit']) if (r[k]) shots[k] = [r[k][0] + 12, 9, r[k][2] + 12, r[k][0], 0, r[k][2]];
  for (const [k, c] of Object.entries(shots)) { await mainEval(page, `window.__t.cam(${c.join(',')}); await window.__t.sleep(4000);`, 240000); await page.screenshot({ path: `${outDir}/t_horror_${k}.png` }); }
  return { r, pass: !msgs.some(m => /pageerror/.test(m)), errors: msgs.filter(m => /pageerror|\[error\]/.test(m)).slice(0, 5) };
};
