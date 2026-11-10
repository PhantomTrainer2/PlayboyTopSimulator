// V7-P6: roda um teste existente com instanciamento LIGADO. Os predefinições de qualidade (renderer.js) trazem
// instancing:false e o teste costuma chamar t.quality(...): aqui o arquivo é servido com instancing:true (só no teste).
// Uso: TEST=v7r_shelf.mjs node run.mjs <base> tests/v7p6_wrap.mjs out/x
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export default async (ctx) => {
  const src = fileURLToPath(new URL('../../../public/js/engine/renderer.js', import.meta.url));
  const body = readFileSync(src, 'utf8').split('instancing: false').join('instancing: true');
  await ctx.page.route('**/js/engine/renderer.js*', route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
  const mod = await import(new URL(process.env.TEST, import.meta.url).href);
  return { instancing: true, ...(await mod.default(ctx)) };
};
