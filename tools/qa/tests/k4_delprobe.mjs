// K4 (D): origem dos GL_INVALID_VALUE "glGetProgramiv: Program object expected". Sonda LEVE (sem getError em cada
// chamada): marca quem criou cada programa (createProgram), quais foram apagados (deleteProgram), e conta
// getProgramParameter com programa nulo, apagado, desconhecido ou de OUTRO contexto, com a pilha da 1ª ocorrência.
// Instalada por addInitScript (vale em todo carregamento de página). Roda v5t_city (mesmo teste) e devolve o dele.
import v5t from './v5t_city.mjs';
import { mainEval } from '../lib.mjs';
const hook = () => {
  const dels = new WeakSet();
  const owner = new WeakMap();
  const P = WebGL2RenderingContext.prototype;
  const st = window.__delProbe = { deletes: 0, nulls: 0, unknown: 0, deleted: 0, cross: {}, hits: [] };
  const label = gl => { const c = gl.canvas; return (c?.className ? String(c.className) : (c?.tagName || '?')) + (c?.isConnected ? '' : '(fora-do-DOM)') + ' ' + (gl.__vttLabel || ''); };
  const hit = (kind, ctx, pname) => { if (st.hits.length < 12) st.hits.push({ kind, ctx, pname, stack: new Error().stack.split('\n').slice(3, 10).map(s => s.trim()) }); };
  const oc2 = P.createProgram;
  P.createProgram = function () { const p = oc2.call(this); if (p) owner.set(p, this); return p; };
  const od = P.deleteProgram;
  P.deleteProgram = function (p) { if (p) { dels.add(p); st.deletes++; } return od.call(this, p); };
  const og = P.getProgramParameter;
  P.getProgramParameter = function (p, pname) {
    if (this.__vttLost || this.isContextLost()) { st.onLost = (st.onLost || 0) + 1; hit('contexto-perdido ' + label(this), label(this), pname); }
    if (!p) { st.nulls++; hit('null', label(this), pname); }
    else if (dels.has(p)) { st.deleted++; hit('apagado', label(this), pname); }
    else if (!owner.has(p)) { st.unknown++; hit('desconhecido', label(this), pname); }
    else if (owner.get(p) !== this) { const k = 'outro-contexto ' + label(this) + ' <- ' + label(owner.get(p)); st.cross[k] = (st.cross[k] || 0) + 1; hit(k, label(this), pname); }
    return og.call(this, p, pname);
  };
  const ogx = P.getExtension;
  P.getExtension = function (name) {
    const ext = ogx.call(this, name);
    if (name === 'WEBGL_lose_context' && ext && !ext.__wrapped) { ext.__wrapped = true; const ol = ext.loseContext; ext.loseContext = function () { this.__ctxOwner = null; return ol.call(this); }; const gl = this; const olx = ext.loseContext; ext.loseContext = function () { gl.__vttLost = (gl.__vttLost || 0) + 1; st.lostCalls = (st.lostCalls || 0) + 1; st.lostLabels = (st.lostLabels || []).concat([label(gl)]).slice(0, 8); return olx.call(this); }; }
    return ext;
  };
  // mesmas verificações nas outras entradas de programa (linkProgram, useProgram, getProgramInfoLog, validateProgram, ...)
  for (const name of ['linkProgram', 'useProgram', 'getProgramInfoLog', 'validateProgram', 'getActiveUniform', 'getActiveAttrib', 'getUniformLocation', 'getAttribLocation']) {
    const o = P[name]; if (typeof o !== 'function') continue;
    P[name] = function (p, ...rest) {
      if (p === null || p === undefined) { st['null_' + name] = (st['null_' + name] || 0) + 1; if (st.hits.length < 12) hit('null em ' + name, label(this), name); }
      else if (dels.has(p)) { st['apagado_' + name] = (st['apagado_' + name] || 0) + 1; hit('apagado em ' + name, label(this), name); }
      else if (owner.has(p) && owner.get(p) !== this) { st['cross_' + name] = (st['cross_' + name] || 0) + 1; hit('outro contexto em ' + name, label(this), name); }
      return o.call(this, p, ...rest);
    };
  }
  const oc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...a) {
    const r = oc.call(this, t, ...a);
    if (r && /webgl/.test(t) && !r.__vttLabel) r.__vttLabel = new Error().stack.split('\n').slice(2, 4).map(s => s.trim().replace(/\(.*\//, '(')).join(' < ');
    return r;
  };
};
export default async ({ page, base, outDir, msgs, ctx }) => {
  await ctx.addInitScript(`(${hook.toString()})();`);
  const res = await v5t({ page, base, outDir, msgs });
  const d = (await mainEval(page, 'return window.__delProbe;', 30000).catch(e => ({ err: String(e) }))).r;
  return { v5t: { pass: res.pass, checks: res.checks, errors: res.errors }, delProbe: d };
};
