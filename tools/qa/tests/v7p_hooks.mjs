// V7 pacote P (diagnóstico): ms por quadro de cada gancho de quadro (app.frameHooks), atualizador do motor
// (engine.updaters) e tick de vista por tipo — jogadora parada e andando em 3ª pessoa. MAP=city SIZE=medium
import { mainEval, setupRoom, walkThird, inject } from './v7p_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const R = await setupRoom({ page, browser, base, msgs, map: process.env.MAP || 'city', size: process.env.SIZE || 'medium' });
  const P = R.P;
  await mainEval(P.page, `
    const app = window.vtt, T = (window.__hk = { t: new Map(), frames: 0 });
    const name = (fn, pre) => pre + ':' + String(fn).replace(/\\s+/g, ' ').slice(0, 90);
    const wrap = (fn, k) => function (...a) { const t0 = performance.now(); try { return fn.apply(this, a); } finally { T.t.set(k, (T.t.get(k) || 0) + performance.now() - t0); } };
    app.frameHooks.forEach((fn, i) => { app.frameHooks[i] = wrap(fn, name(fn, 'hook' + i)); });
    app.engine.updaters.forEach((u, i) => { u.fn = wrap(u.fn, name(u.fn, 'upd' + i + '@' + u.order)); });
    app.engine.preRender.forEach((fn, i) => { app.engine.preRender[i] = wrap(fn, name(fn, 'pre' + i)); });
    for (const v of app.scenes.views.values()) if (v.tick) { const k = 'tick:' + v.e?.kind; const f = v.tick; v.tick = wrap(f, k); }
    const r0 = app.engine.postfx.render; app.engine.postfx.render = wrap(r0, 'render');
    app.engine.on('rendered', () => T.frames++);
    T.seg = 0; app.scenes.on('segments', () => T.seg++);
    return 1;`);
  const snap = async (label) => (await mainEval(P.page, `const T = window.__hk; const out = [...T.t.entries()].map(([k, ms]) => [+(ms / Math.max(1, T.frames)).toFixed(3), k]).sort((a, b) => b[0] - a[0]).slice(0, 25); out.push([T.seg, 'segments events', T.frames]); T.t.clear(); T.frames = 0; T.seg = 0; return out;`)).r;
  await snap();
  await P.page.waitForTimeout(4000);
  const out = { idle: await snap() };
  await walkThird(P.page, R.tokenId, 4000);
  out.walk = await snap();
  await P.ctx.close();
  return out;
};
