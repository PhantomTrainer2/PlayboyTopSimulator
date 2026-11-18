// K7 (item 5): no momento de cada deleteProgram, o programa já tinha terminado a compilação (KHR_parallel_shader_compile)?
import v5t from './v5t_city.mjs';
import { mainEval } from '../lib.mjs';
const hook = () => {
  Error.stackTraceLimit = 60; // a pilha padrão corta em 10 quadros
  const c = window.__dc = { n: 0, notDone: 0, done: 0, noExt: 0, samples: [] };
  const P = WebGL2RenderingContext.prototype;
  const od = P.deleteProgram;
  P.deleteProgram = function (p) {
    if (p) {
      c.n++;
      const ext = this.getExtension('KHR_parallel_shader_compile');
      if (!ext) c.noExt++;
      else { const done = this.getProgramParameter(p, ext.COMPLETION_STATUS_KHR); if (done) c.done++; else { c.notDone++; if (c.samples.length < 5) c.samples.push(new Error().stack.split('\n').slice(2, 16).map(s => s.trim()).join(' < ').slice(0, 1400)); } }
    }
    return od.call(this, p);
  };
};
export default async ({ page, base, outDir, msgs, ctx }) => {
  await ctx.addInitScript(`(${hook.toString()})();`);
  const res = await v5t({ page, base, outDir, msgs });
  const d = (await mainEval(page, 'return window.__dc;', 30000)).r;
  return { v5t: { pass: res.pass }, del: d };
};
