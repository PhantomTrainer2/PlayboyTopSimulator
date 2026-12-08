// V8 (V2) — roda outro teste (WRAP=nome, sem .mjs) com ORIG=1 servindo o código de antes do pacote V2 (A/B de regressão).
import { routeOrigV2 } from './x5_v2_lib.mjs';
export default async (ctx) => {
  const orig = await routeOrigV2(ctx.page);
  const mod = await import('./' + process.env.WRAP + '.mjs');
  const r = await mod.default(ctx);
  return { orig, ...r };
};
