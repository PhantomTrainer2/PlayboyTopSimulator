// V5 pacote T1 — desempenho da cidade grande: tempo de geração (dados), de criação (lotes de 80 como o diálogo),
// pior quadro durante a criação e ms/quadro em 3 vistas. Q=alta|ultra (padrão alta), TYPE=city, SIZE=large, SEED=4.
// Informativo (pass = sem erro de página e números medidos).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const Q = process.env.Q || 'alta', TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4);
  const out = { Q, TYPE, SIZE, SEED };
  out.setup = (await mainEval(page, `
    const t = window.__t, st = t.app.store;
    await t.quality('${Q}');
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false });
    const b = g.map.scene.bounds;
    window.__t.bounds = b;
    return { genMs: g.genMs, createMs: g.createMs, viewsMs: g.viewsMs, worstFrame: g.worstFrame, longFrames: g.longFrames, n: g.n, kinds: t.count(g.map.entities), bounds: b, views: t.app.scenes.views.size };`, 600000)).r;
  await page.waitForTimeout(6000);
  const b = out.setup?.bounds || { minX: -60, minZ: -60, size: 120 };
  const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2, S = b.size;
  const VIEWS = { overview: [cx, S * 0.75, cz + S * 0.95, cx, 0, cz], mid: [cx - S * 0.2, 28, cz + S * 0.2, cx, 0, cz - 10], street: [cx - 6, 2.2, cz + 4, cx + 20, 1.2, cz + 4] };
  out.views = {};
  for (const [k, c] of Object.entries(VIEWS)) {
    out.views[k] = (await mainEval(page, `const t = window.__t; t.cam(${c.join(',')}); await t.sleep(2500); return await t.measure(150);`, 120000)).r;
    await page.screenshot({ path: `${outDir}/t_perf_${TYPE}_${SIZE}_${Q}_${k}.png` });
  }
  // custo por quadro dos tokens (tick de todos) e do LOD; LOD desligado × ligado na vista geral
  out.tokens = (await mainEval(page, `
    const t = window.__t, app = t.app, tv = app.scenes.tokens();
    if (!tv.length) return null;
    const P = tv[0].constructor.prototype, orig = P.tick; let acc = 0, frames = 0;
    P.tick = function (...a) { const t0 = performance.now(); try { return orig.apply(this, a); } finally { acc += performance.now() - t0; } };
    const h = () => { frames++; }; app.frameHooks.push(h);
    await t.frames(120);
    P.tick = orig; app.frameHooks.splice(app.frameHooks.indexOf(h), 1);
    return { tokens: tv.length, msPerFrame: +(acc / Math.max(1, frames)).toFixed(2) };`, 60000)).r;
  if (process.env.LODAB !== '0') {
    const c = VIEWS.overview;
    out.lodAB = (await mainEval(page, `
      const t = window.__t, app = t.app; t.cam(${c.join(',')});
      if (!app.cityLod) return null;
      app.cityLod.set({ on: false }); await t.sleep(2500); const off = await t.measure(120);
      app.cityLod.set({ on: true }); await t.sleep(2500); const on = await t.measure(120);
      return { off, on, stats: app.cityLod.stats };`, 120000)).r;
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length && !!out.views?.overview?.frame;
  return out;
};
