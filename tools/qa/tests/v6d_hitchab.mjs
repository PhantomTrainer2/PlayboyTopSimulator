// V6 pacote D — A/B do spawnhitch/hitch: ORIG=1 serve do último commit os arquivos de ORIG_FILES (padrão: os de
// assets mexidos no item 19) e roda o teste TEST (spawnhitch) como está. Para separar o efeito dos assets da variação.
import { routeSwap } from './v6d_lib.mjs';
const FILES = 'engine/assetPack.js,engine/assetPack2.js,build/kit3d.js,places/assets.js,build/foodAssets.js';
export default async (ctx) => {
  const E = process.env;
  const orig = E.ORIG ? await routeSwap(ctx.page, {}, (E.ORIG_FILES || FILES).split(',')) : [];
  const t = (await import(`./${E.TEST || 'spawnhitch'}.mjs`)).default;
  const r = await t(ctx);
  return { orig, ...r };
};
