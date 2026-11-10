// V7 W1 — A/B do hitch da lanterna: mesmo roteiro (hitch.mjs), com os arquivos de estabelecimento do último commit
// (ORIG=1) ou os atuais. Usado só para comparar o número de programas de shader e o pior quadro.
import { routeSwap } from './v6d_lib.mjs';
import hitch from './hitch.mjs';
const ORIG_FILES = ['build/establishments.js', 'places/gen.js', 'places/assets.js', 'mods/places.js'];
export default async (ctx) => {
  if (process.env.ORIG) await routeSwap(ctx.page, {}, ORIG_FILES);
  return hitch(ctx);
};
