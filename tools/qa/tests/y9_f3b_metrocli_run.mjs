// V9 (3.2g) — várias partes numa só vez de navegador (a trava do run.mjs é disputada).
// Uso (em tools/qa): [PARTS=perf,e2e,img,smoke] GPU=1 node run.mjs http://localhost:3641 tests/y9_f3b_metrocli_run.mjs out/y9_f3b_metrocli
import perf from './y9_f3b_metrocli_perf.mjs';
import e2e from './y9_f3b_metrocli_e2e.mjs';
import img from './y9_f3b_metrocli_img.mjs';
import smoke from './smoke.mjs';

const ALL = { perf, e2e, img, smoke };
export default async ctx => {
  const out = {};
  for (const part of (process.env.PARTS || 'perf,e2e').split(',')) {
    try { out[part] = await ALL[part](ctx); } catch (e) { out[part] = { error: String(e.stack || e) }; }
    console.error(`[metro] ${part} ` + JSON.stringify(out[part]));
  }
  return out;
};
