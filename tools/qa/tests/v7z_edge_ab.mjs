// V7 (Z, item 2 bairros): A/B de desempenho dos prédios de região nas bordas (cyberBlocks.js, fase 0).
// NOEDGE=1 desliga os prédios de borda e a torre central vazia continua (linha de base "antes"); sem NOEDGE = "depois".
// Usa o mesmo medidor do v7ub_attr (callsFull por vista, entidades). TAG=nome da rodada.
// NOEDGE=1 TAG=antes SIZE=large SEED=4 node run.mjs http://localhost:3570 tests/v7z_edge_ab.mjs out/v7z_edge
import attr from './v7ub_attr.mjs';
export default async (ctx) => {
  if (process.env.NOEDGE) await ctx.page.addInitScript('globalThis.__cyNoEdge = true;');
  return attr(ctx);
};
