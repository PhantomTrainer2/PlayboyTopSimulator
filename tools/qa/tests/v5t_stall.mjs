// V5 pacote T1 — diagnóstico: quais programas param o quadro no 1º uso (getProgramInfoLog bloqueando) ao criar a cidade.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4);
  const out = (await mainEval(page, `
    const t = window.__t, app = t.app, R = app.engine.renderer, gl = R.getContext();
    const calls = [];
    const orig = gl.getProgramInfoLog.bind(gl);
    gl.getProgramInfoLog = p => { const t0 = performance.now(); const r = orig(p); const d = performance.now() - t0; if (d > 5) calls.push({ p, d }); return r; };
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false });
    await t.sleep(3000);
    gl.getProgramInfoLog = orig;
    const map = new Map(R.info.programs.map(pr => [pr.program, pr]));
    const desc = pr => { if (!pr) return '?'; const k = String(pr.cacheKey || ''); const feats = ['isDepthMaterial'.slice(0,0)]; return (pr.name || '') + ' ' + k.slice(0, 60).replace(/\n/g, ' ') + ' len' + k.length; };
    const rows = calls.sort((a, b) => b.d - a.d).slice(0, 40).map(c => Math.round(c.d) + 'ms ' + desc(map.get(c.p)));
    return { n: calls.length, total: Math.round(calls.reduce((a, c) => a + c.d, 0)), rows, worstFrame: g.worstFrame, createMs: g.createMs, ext: !!gl.getExtension('KHR_parallel_shader_compile') };`, 900000)).r;
  return { out, pass: true, errors: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
