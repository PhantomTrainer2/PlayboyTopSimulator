// W4 (estabelecimentos): entidades + draw calls (vista de cima) de um tipo de mapa. TYPE=medieval-city|garage|school|..., SIZE=medium, SEED=1,
// STYLE (opcional), HIDEROOF=1 (esconde telhados, como nos prints dos estabelecimentos). Mede renderer.info.render.calls em 8 quadros.
import { shot, sleep } from './v5l_lib.mjs';
import { ev } from './w4_vis_lib.mjs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium', TYPE = process.env.TYPE || 'medieval-city';
  const res = { SEED, SIZE, TYPE };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await ev(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); try { await import('/js/places/foodTypes.js'); } catch (e) {} try { await import('/js/build/medieval.js'); await import('/js/build/garage.js'); await import('/js/build/cyberGarage.js'); await import('/js/build/towers.js'); await import('/js/build/monsterCamp.js'); } catch (e) {} const app = window.vtt; const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000)); return 1;`, 120000);
  const r = await ev(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1200);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false });
    const g = await t.gen(${JSON.stringify(TYPE)}, Object.assign({ size: ${JSON.stringify(SIZE)}, seed: ${SEED} }, ${JSON.stringify(process.env.STYLE ? { style: process.env.STYLE } : {})}));
    const m = g.map; globalThis.__w4 = m;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['environment.timeOfDay'] = 14; flat['environment.skyPreset'] = 'afternoon'; flat['environment.timeSpeed'] = 0;
    await st.updateScene(st.viewSceneId, flat);
    await t.sleep(6000);
    const E = m.entities;
    const pts = E.filter(e => e.position && e.kind === 'prop' && e.primitive !== 'terrain' && e.primitive !== 'floor');
    const xs = pts.map(e => e.position[0]).sort((a, b) => a - b), zs = pts.map(e => e.position[2]).sort((a, b) => a - b);
    const q = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.floor(a.length * p)))];
    return { n: E.length, tokens: E.filter(e => e.kind === 'token').length, props: E.filter(e => e.kind === 'prop').length, lights: E.filter(e => e.kind === 'light').length,
      ext: { x0: q(xs, 0.02), x1: q(xs, 0.98), z0: q(zs, 0.02), z1: q(zs, 0.98) }, bounds: m.scene.bounds || null, genMs: g.genMs };`, 900000);
  res.inv = r;
  if (process.env.HIDEROOF) {
    await ev(page, `const st = window.vtt.store; const roofs = Object.values(st.scene.entities).filter(e => e.roof);
      if (roofs.length) await st.updateEntities(roofs.map(e => ({ id: e.id, changes: { roofHidden: true } })));
      const app = window.vtt; for (const e of roofs) { const v = app.scenes.view(e.id); if (v?.root) v.root.visible = false; }
      await new Promise(r => setTimeout(r, 1500)); return roofs.length;`, 60000);
  }
  const X = r.ext, cx = (X.x0 + X.x1) / 2, cz = (X.z0 + X.z1) / 2, big = Math.max(X.x1 - X.x0, X.z1 - X.z0);
  await ev(page, `const f = window.__t; f.cam(${cx}, ${big * 1.05 + 3}, ${cz + 0.8}, ${cx}, 0, ${cz}); await f.frames(60); await new Promise(r => setTimeout(r, 2500));`, 60000);
  res.dc = await ev(page, `
    const app = window.vtt, R = app.engine.renderer, calls = [], tris = [];
    R.info.autoReset = false;
    for (let k = 0; k < 8; k++) { R.info.reset(); await new Promise(r => requestAnimationFrame(r)); calls.push(R.info.render.calls); tris.push(R.info.render.triangles); }
    R.info.autoReset = true;
    const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
    return { calls, callsMed: med(calls), trisMed: med(tris) };`, 60000);
  res.shot = await shot(page, `${outDir}/w4_est_dc_${TYPE}_topo.png`, { frames: 3 });
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length;
  return res;
};
