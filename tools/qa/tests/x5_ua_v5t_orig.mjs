// V8 (U-A) — A/B do v5t_city com a cidade de antes do pacote (ORIG=1 liga o roteamento de x5_ua_lib): serve para saber se uma falha já existia.
import { routeOrigUA } from './x5_ua_lib.mjs';
import city from './v5t_city.mjs';
export default async (ctx) => { await routeOrigUA(ctx.page); return city(ctx); };
