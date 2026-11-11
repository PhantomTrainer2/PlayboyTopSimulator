// V7 pacote Z — A/B do hitch (lanterna) com os mods novos do shopping (elevador e escada animada) trocados por stub vazio.
// NOVO=0: mods desligados (stub). Padrão: mods como estão. Reusa tests/hitch.mjs.
import hitch from './hitch.mjs';
const STUB = 'export function install() {}';
export default async (ctx) => {
  if (process.env.NOVO === '0') {
    for (const f of ['mallEscalator', 'mallElevator']) {
      await ctx.page.route(`**/js/mods/${f}.js`, r => r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: STUB }));
    }
  }
  return hitch(ctx);
};
