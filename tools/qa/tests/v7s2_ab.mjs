// V7-S2: A/B por arquivo. Serve a versão do HEAD (git) só dos arquivos de HEAD=a,b (via page.route; o disco não muda)
// e roda o teste TEST=<nome> com o mesmo contexto. Sem HEAD, roda o código atual (linha de base na mesma rodada).
import { routeSwap } from './v6d_lib.mjs';
export default async (ctx) => {
  const heads = (process.env.HEAD || '').split(',').map(s => s.trim()).filter(Boolean);
  await routeSwap(ctx.page, {}, heads);
  const mod = await import(`./${process.env.TEST}.mjs`);
  const r = await mod.default(ctx);
  return { ab: { test: process.env.TEST, head: heads }, ...r };
};
