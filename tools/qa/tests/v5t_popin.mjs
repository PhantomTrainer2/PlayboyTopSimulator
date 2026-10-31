// V5 pacote T1 — quanto tempo até TODOS os objetos aparecerem (shaders prontos) depois de criar o mapa.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const out = {};
  for (const [type, size] of [['village', 'small'], ['city', 'large']]) {
    out[type + '-' + size] = (await mainEval(page, `const t = window.__t, app = t.app, st = app.store;
      await t.clear();
      const t0 = performance.now();
      const g = await t.gen('${type}', { size: '${size}', seed: 31, night: false });
      const created = Math.round(performance.now() - t0);
      let pend = 0, k = 0;
      for (; k < 600; k++) { pend = app.scenes.viewsOf('prop').filter(v => !v.content).length; if (!pend) break; await t.sleep(250); }
      return { n: g.n, createMs: g.createMs, allVisibleMs: Math.round(performance.now() - t0), afterCreateMs: Math.round(performance.now() - t0) - created, stillPending: pend };`, 900000)).r;
  }
  return { out, pass: true, errors: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
