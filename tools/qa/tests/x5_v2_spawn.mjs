// V8 (V2) — spawnhitch com A/B: ORIG=1 serve o código de antes do pacote V2 (mesmo teste, mesma máquina).
import spawn from './spawnhitch.mjs';
import { routeOrigV2 } from './x5_v2_lib.mjs';
export default async (ctx) => {
  const orig = await routeOrigV2(ctx.page);
  const r = await spawn(ctx);
  return { orig, ...r };
};
