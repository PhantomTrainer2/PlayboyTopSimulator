// V7 (item 26) — A/B da lanterna: o mesmo roteiro de hitch.mjs, com e sem o módulo do tráfego (public/js/mods/cyberTraffic.js).
// NOTRAFFIC=1 → o pedido do módulo responde 404 (a árvore "sem o tráfego" no cliente; o servidor continua o mesmo).
import hitch from './hitch.mjs';
export default async (ctx) => {
  if (process.env.NOTRAFFIC === '1') {
    await ctx.page.route('**/js/mods/cyberTraffic.js*', r => r.fulfill({ status: 404, contentType: 'text/plain', body: 'sem trafego (A/B)' }));
  }
  return hitch(ctx);
};
