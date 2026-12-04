// V8 (S, 3.1a): anel de cenário distante. Para cada mapa: perfil escolhido ('auto' pelo tema), anel visível, 1 desenho, e
// prints do horizonte (câmera rasante), da borda vista de cima/de longe e à noite. OLHE os prints.
// MAPS=japan-feudal,city,... para escolher; SKIPSHOTS=1 só mede.
import { mainEval, joinAsGM } from '../lib.mjs';
const MAPS = (process.env.MAPS || 'japan-feudal,city,cyberpunk,forest,dungeon').split(',');
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const out = { maps: {} };
  for (const type of MAPS) {
    const r = { type };
    r.load = (await mainEval(page, `
      const app = window.vtt, st = app.store;
      const { generateMap } = await import('/js/engine/generators.js');
      const { createScene } = await import('/js/shared/entities.js');
      const m = generateMap(${JSON.stringify(type)}, { size: 'small', seed: 7 });
      const res = await app.socket.request('scene.create', { scene: createScene({ ...(m.scene || {}), name: m.scene?.name || ${JSON.stringify(type)} }) });
      st.viewScene(res.id);
      await new Promise(r => setTimeout(r, 800));
      for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
      await new Promise(r => setTimeout(r, 5000));
      const env = app.environment, v = env.vista;
      return { name: st.scene.name, vistaField: st.scene.environment.vista, kind: v.kind, visible: v.mesh.visible, verts: v.mesh.geometry.attributes.position?.count || 0,
        sky: st.scene.environment.sky, bounds: st.scene.bounds };`, 180000)).r;
    if (process.env.SKIPSHOTS) { out.maps[type] = r; continue; }
    const cam = (pos, tgt) => `
      const app = window.vtt; app.cameras.setMode?.('orbit');
      app.cameras.target.set(${tgt.join(',')}); app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.update(); app.engine.camera.updateMatrixWorld(true);
      await new Promise(r => setTimeout(r, 1500)); return 1;`;
    const hb = r.load.bounds || { minX: -50, size: 100 };
    const far = (hb.size || 100) * 0.5 + 25;
    await mainEval(page, cam([0, 7, far], [0, 9, 0]));
    await page.screenshot({ path: `${outDir}/${type}-horizonte.png` });
    await mainEval(page, cam([0, 95, far * 1.5], [0, 0, 0]));
    await page.screenshot({ path: `${outDir}/${type}-borda-alto.png` });
    await mainEval(page, `await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'environment.timeOfDay': 22 }); await new Promise(r => setTimeout(r, 1500)); return 1;`);
    await mainEval(page, cam([0, 7, far], [0, 9, 0]));
    await page.screenshot({ path: `${outDir}/${type}-noite.png` });
    r.draw = (await mainEval(page, `
      const R = window.vtt.engine.renderer; const info = R.info; const ring = window.vtt.environment.vista;
      return { tris: ring.mesh.geometry.index.count / 3, programs: info.programs.length };`)).r;
    out.maps[type] = r;
  }
  out.errors = (msgs || []).filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  const exp = { 'japan-feudal': 'mountains', city: 'skyline', cyberpunk: 'skyline', dungeon: 'none' };
  out.checks = {};
  for (const [t, k] of Object.entries(exp)) if (out.maps[t]) out.checks[t] = out.maps[t].load.kind === k;
  out.checks.forestHasRing = !out.maps.forest || out.maps.forest.load.visible;
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
