// V7 W1 — A/B da cidade (v5t_city) com os arquivos de estabelecimento do último commit (diagnóstico de regressão).
import { routeSwap } from './v6d_lib.mjs';
import city from './v5t_city.mjs';
const ORIG_FILES = ['build/establishments.js', 'places/gen.js', 'places/assets.js', 'mods/places.js'];
export default async (ctx) => { await routeSwap(ctx.page, {}, ORIG_FILES); return city(ctx); };
