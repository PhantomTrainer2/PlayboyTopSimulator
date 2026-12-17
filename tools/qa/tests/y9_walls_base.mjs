// V9 (1.1) — roda um teste existente com arquivos do ÚLTIMO COMMIT servidos no lugar dos atuais (routeSwap): confere se uma falha é da mudança.
// Env: TEST=v5d_mouselook HEAD=engine/cameras.js,mods/cityLod.js
import { routeSwap } from './v6d_lib.mjs';
export default async (ctx) => {
  const served = await routeSwap(ctx.page, {}, (process.env.HEAD || '').split(',').filter(Boolean));
  const mod = await import(`./${process.env.TEST}.mjs`);
  const r = await mod.default(ctx);
  return { servidosDoHEAD: served, ...r };
};
