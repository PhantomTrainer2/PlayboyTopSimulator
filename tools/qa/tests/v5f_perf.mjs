// V5 pacote F — item 6 (desempenho): cidade grande gerada + terreno de 240 m (o máximo antigo) medida com o terreno
// NOVO e com o ANTIGO (ORIG=1 serve tests/v5f_orig/terrain.js no lugar de /js/engine/terrain.js), e — só no novo —
// o mesmo cenário num terreno de 1000 m. Mede quadro (CPU, rAF), GPU do PostFX inteiro (consulta de tempo) e o
// tempo de construção do terreno. Q=alta|ultra (padrão: alta).
import { mainEval, joinAsGM } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export default async ({ page, base, outDir, msgs }) => {
  const ORIG = !!process.env.ORIG;
  if (ORIG) {
    const body = fs.readFileSync(path.join(here, 'v5f_orig', 'terrain.js'), 'utf8');
    await page.route('**/js/engine/terrain.js', route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
  }
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS);
  const Q = process.env.Q || 'alta';
  const out = { ORIG, Q };
  out.setup = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    if (QUALITY_PRESETS?.['${Q}']) f.app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
    await f.gen('city', { size: 'large', seed: 4 });
    const { TERRAIN_DEFAULTS } = await import('/js/engine/terrain.js');
    const t0 = performance.now();
    await st.createEntities([{ kind: 'terrain', ...TERRAIN_DEFAULTS(), size: 240, res: 256, center: [0, 0] }]);
    for (let i = 0; i < 200 && !f.app.scenes.viewsOf('terrain')[0]; i++) await f.sleep(20);
    const build = Math.round(performance.now() - t0);
    await f.sleep(9000);
    return { ents: Object.keys(st.scene.entities).length, build };`, 240000)).r;
  const VIEWS = { overview: [0, 95, 120, 0, 0, 0], street: [-30, 2.2, -12, 10, 1.2, -12], high: [0, 160, 1, 0, 0, 0] };
  out.t240 = {};
  for (const [k, c] of Object.entries(VIEWS)) {
    out.t240[k] = (await mainEval(page, `const f = window.__f; f.cam(${c.join(',')}); await f.sleep(1800); return await f.measure(200);`, 120000)).r;
    await page.screenshot({ path: `${outDir}/v5f_perf_${ORIG ? 'orig' : 'new'}_${k}.png` });
  }
  if (!ORIG) {
    out.big = (await mainEval(page, `
      const f = window.__f, st = f.app.store, v = f.app.scenes.viewsOf('terrain')[0];
      const t0 = performance.now();
      await st.updateEntity(v.e.id, { size: 1000, res: 2001, tiles: {} });
      for (let i = 0; i < 200 && v.size !== 1000; i++) await f.sleep(20);
      return { build: Math.round(performance.now() - t0), stats: v.stats() };`, 120000)).r;
    out.t1000 = {};
    for (const [k, c] of Object.entries(VIEWS)) {
      out.t1000[k] = (await mainEval(page, `const f = window.__f; f.cam(${c.join(',')}); await f.sleep(2500); const m = await f.measure(200); m.stats = f.app.scenes.viewsOf('terrain')[0].stats(); return m;`, 120000)).r;
      await page.screenshot({ path: `${outDir}/v5f_perf_1000_${k}.png` });
    }
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length && !!out.t240?.overview?.frame;
  return out;
};
