// V7 X2-fix (A/B): tokenhitch com o pré-aquecimento do modelo de carro DESLIGADO (VAR=notpl) ou ligado (VAR=cur).
// Só isso muda; o resto é o tokenhitch oficial.
import { routeSwap } from './v6d_lib.mjs';
import tokenhitch from './tokenhitch.mjs';
const VAR = process.env.VAR || 'cur';
const SWAPS = { notpl: { 'vehicles/manager.js': [['this._rescan(); this._warmTemplates(); });', 'this._rescan(); });']] } };
export default async (ctx) => {
  await routeSwap(ctx.page, SWAPS[VAR] || {}, []);
  const r = await tokenhitch(ctx);
  return { var: VAR, ...r };
};
