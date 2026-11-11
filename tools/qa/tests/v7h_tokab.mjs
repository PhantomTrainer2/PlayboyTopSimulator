// V7 (H): A/B do 1º token. HEAD=1 serve sceneManager.js do último commit (antes da V7-H); senão, a versão em disco.
import { routeSwap } from './v6d_lib.mjs';
import tokenhitch from './tokenhitch.mjs';
export default async (ctx) => {
  if (process.env.HEAD) await routeSwap(ctx.page, {}, ['engine/sceneManager.js']);
  return tokenhitch(ctx);
};
