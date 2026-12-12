// diag temporário do P17: o piso do térreo/andar 2 do large some nas fotos da recepção/andar_meio?
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const size = process.env.SIZE || 'large';
  await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('hospital', { size: ${JSON.stringify(size)}, seed: 4, style: 'modern' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000); await f.frames(60);
    return true;`, 300000);
  await settleWarm(page);
  await mainEval(page, `await window.__f.hideRoofs(true); window.__f.cam(-22.1, 1.7, 14.9, -22.1, 1.2, 22.5); await window.__f.frames(50); window.vtt.cityLod.refresh?.();`, 60000);
  await page.waitForTimeout(8000);
  await page.screenshot({ path: `${outDir}/x8_p17_diag_recep.png` });
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, sm = app.scenes;
    const cp0 = app.engine.camera.position; const camp = [cp0.x, cp0.y, cp0.z];
    const E = Object.values(st.scene.entities);
    const fl = E.filter(e => e.kind === 'prop' && e.primitive === 'floor' && e.params);
    const rows = fl.map(e => { const v = sm.view(e.id); return { L: e.level || 0, y: +e.position[1].toFixed(2), x: +e.position[0].toFixed(1), z: +e.position[2].toFixed(1), w: e.params.w, d: e.params.d, par: !!v?.root?.parent, vis: v?.root?.visible, lod: v?._lodHidden, name: e.name }; });
    const byL = {}; for (const q of rows) { const k = q.L; (byL[k] ||= { n: 0, parented: 0, hidden: 0 }); byL[k].n++; if (q.par) byL[k].parented++; if (q.lod) byL[k].hidden++; }
    const lob = E.find(e => e.kind === 'prop' && /lobby/i.test(e.name || '') && e.primitive === 'floor');
    return { camp, fr: app.cameras?.followTarget?.displayPos, byL, lobby: lob && { x: lob.position, p: lob.params, L: lob.level }, lod: app.cityLod.stats, sample: rows.filter(q => q.L === 0).slice(0, 8) };`, 60000);
  return r;
};
