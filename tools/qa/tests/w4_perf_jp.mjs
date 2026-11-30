// W4 (Japão): chamadas de desenho e programas de shader numa vista fixa de cima. TYPE=japan-modern|japan-feudal SEED=1 SIZE=medium OLD=1
// OLD=1 serve as versões do HEAD (tools/qa/out/w4_old/*.js) no lugar das editadas, para comparar antes/depois.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { look, sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
export default async ({ page, base }) => {
  const TYPE = process.env.TYPE || 'japan-modern', SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium', OLD = process.env.OLD === '1';
  if (OLD) for (const f of ['assetsAsia', 'themeFeudal', 'themeCity']) {
    const body = readFileSync(path.join(here, '..', 'out', 'w4_old', f + '.js'), 'utf8');
    await page.route(new RegExp('/js/build/' + f + '\.js'), r => r.fulfill({ status: 200, contentType: 'application/javascript', body }));
  }
  const res = { TYPE, SEED, SIZE, OLD };
  res.setup = await setup(page, base, TYPE, { size: SIZE, seed: SEED, day: TYPE === 'japan-feudal' });
  await sleep(6000);
  const b = res.setup.bounds || {}; const half = (b.size || 100) / 2;
  const T = [(b.minX ?? -half) + half, 0, (b.minZ ?? -half) + half];
  await look(page, T, { yaw: 0, dist: 1, height: 90, aim: 0, wait: 8000 });
  const calls = [];
  for (let i = 0; i < +(process.env.SAMPLES || 5); i++) { await sleep(800); calls.push(await ev(page, `const r = window.vtt.engine.renderer, i = r.info; const ar = i.autoReset; i.autoReset = false; i.reset(); await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res))); const o = { calls: i.render.calls, tris: i.render.triangles }; i.autoReset = ar; i.reset(); return o;`)); } // soma de um quadro inteiro (2 rAF = 1 a 2 quadros; medianas comparam antes/depois)
  res.calls = calls; res.callsMedian = calls.map(c => c.calls).sort((a, c) => a - c)[calls.length >> 1];
  res.programs = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  res.pachRows = await ev(page, `return globalThis.__w4.entities.filter(e => /pachinko-row$/.test(e.primitive || '')).length;`);
  res.emitters = await ev(page, `return globalThis.__w4.entities.filter(e => e.kind === 'emitter').map(e => e.effect + '@' + e.position.join(','));`);
  return res;
};
