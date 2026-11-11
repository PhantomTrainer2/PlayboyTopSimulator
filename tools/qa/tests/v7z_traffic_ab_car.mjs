// V7 (item 26) — A/B do 1º carro (v7x2fix_ab, com espera de assentamento): com e sem o módulo do tráfego (404 quando NOTRAFFIC=1).
import car from './v7x2fix_ab.mjs';
export default async (ctx) => {
  if (process.env.NOTRAFFIC === '1') {
    await ctx.page.route('**/js/mods/cyberTraffic.js*', r => r.fulfill({ status: 404, contentType: 'text/plain', body: 'sem trafego (A/B)' }));
  }
  return car(ctx);
};
