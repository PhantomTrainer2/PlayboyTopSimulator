// V8 (V1) — medição "antes/depois" da flora: chamadas de desenho (com/sem a flora do terreno), triângulos, FPS (GPU/CPU),
// programas. ORIG=1 mede o código de antes do pacote. MAP=village|forest|japan-feudal, Q=alta|media|ultra. Prints: base-*.png
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup, measureGpu, routeOrigV1, genMap, cam, CALLS_JS } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const orig = await routeOrigV1(page);
  await joinAsGM(page, base);
  const Q = process.env.Q || 'alta', MAP = process.env.MAP || 'village';
  await setup(page, { Q });
  const out = { orig, Q, MAP };
  out.gen = await genMap(page, MAP, 7);
  out.wait = await settleWarm(page, 60000);
  const c = out.gen.bounds ? [out.gen.bounds.minX + out.gen.bounds.size / 2, out.gen.bounds.minZ + out.gen.bounds.size / 2] : [0, 0];
  out.views = {};
  const views = [['low', [c[0] + 8, 1.7, c[1] + 12], [c[0], 0.5, c[1]]], ['top', [c[0] + 0.1, 45, c[1] + 0.1], [c[0], 0, c[1]]], ['mid', [c[0] - 20, 9, c[1] + 25], [c[0], 0, c[1]]]];
  for (const [name, pos, tgt] of views) {
    await cam(page, pos, tgt, 2500);
    out.views[name] = { calls: await ev(page, CALLS_JS, 60000), gpu: await measureGpu(page, 3500) };
    await page.screenshot({ path: `${outDir}/base-${name}.png` });
  }
  out.stats = await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; return tv ? tv.stats() : null;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = !out.errors.length;
  return out;
};
