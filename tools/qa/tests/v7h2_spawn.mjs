// V7 (H2): spawnhitch OFICIAL (sem espera de assentamento) com as variantes de v7h2_ab.mjs (VAR=cur|preH|noStat|tokSweep|gfxSweep).
import { routeSwap } from './v6d_lib.mjs';
import { SWAPS } from './v7h2_ab.mjs';
import spawnhitch from './spawnhitch.mjs';
export default async (ctx) => {
  const v = process.env.VAR || 'cur';
  if (SWAPS[v]) await routeSwap(ctx.page, SWAPS[v]);
  return spawnhitch(ctx);
};
