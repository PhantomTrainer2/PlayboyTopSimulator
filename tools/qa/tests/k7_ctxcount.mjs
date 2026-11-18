// K7 (item 5): conta criações de contexto WebGL (getContext), perdas (loseContext/forceContextLoss) e o nº de avisos durante v5t_city.
import v5t from './v5t_city.mjs';
import { mainEval } from '../lib.mjs';
const hook = () => {
  const c = window.__ctx = { created: [], lose: [], forced: 0, restore: 0 };
  const oc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...a) {
    const had = !!this.__wctx; const r = oc.call(this, t, ...a);
    if (r && /webgl/.test(t) && !had) { this.__wctx = r; c.created.push({ t, stack: new Error().stack.split('\n').slice(2, 5).map(s => s.trim()).join(' < ').slice(0, 260) }); }
    return r;
  };
  const gx = WebGL2RenderingContext.prototype.getExtension;
  WebGL2RenderingContext.prototype.getExtension = function (n) {
    const e = gx.call(this, n);
    if (n === 'WEBGL_lose_context' && e && !e.__k7) { e.__k7 = 1; const l = e.loseContext; e.loseContext = function () { c.lose.push(new Error().stack.split('\n').slice(2, 4).map(s => s.trim()).join(' < ').slice(0, 200)); return l.call(this); }; }
    return e;
  };
};
export default async ({ page, base, outDir, msgs, ctx }) => {
  await ctx.addInitScript(`(${hook.toString()})();`);
  const res = await v5t({ page, base, outDir, msgs });
  const d = (await mainEval(page, 'return window.__ctx;', 30000)).r;
  return { v5t: { pass: res.pass, errors: res.errors }, created: d.created.length, createdStacks: d.created.map(x => x.stack), loseCalls: d.lose };
};
