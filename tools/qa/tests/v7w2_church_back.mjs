// V7 W2b (item 31) — confere o vão acima da parede divisória nave × sacristia: foto de dentro da sacristia olhando
// para a nave (teto) e foto da nave olhando a parede divisória. Sem pass forte: pass = fotos saíram.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('church', { size: 'medium', seed: 3, style: 'medieval' });
    await f.hideRoofs(false);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(30000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    const roof = ents.find(e => e.roof);
    const parts = ents.filter(e => e.kind === 'wall' && e.level === 0).map(w => ({ a: w.a, b: w.b, h: w.height }));
    return { fp: roof.footprint, parts };
  `, 240000);
  const fp = g.r.fp, cx = (fp.minX + fp.maxX) / 2, cz = (fp.minZ + fp.maxZ) / 2;
  const wallZ = fp.minZ + 4.5; // zb: divisória da nave com a sacristia (backD = 4.5)
  const shot = async (name, cam) => {
    await mainEval(page, `const f = window.__f; f.cam(${cam.join(',')}); await f.frames(40);`);
    await page.screenshot({ path: `${outDir}/${name}.png` });
  };
  await shot('sacristia_para_nave', [cx, 1.6, wallZ - 2.5, cx, 4.2, wallZ + 6]);
  await shot('nave_para_divisoria', [cx + 1.5, 1.8, wallZ + 6, cx - 2, 2.6, wallZ]);
  return { pass: true, wallZ, fp, nWalls: g.r.parts.length, errs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
