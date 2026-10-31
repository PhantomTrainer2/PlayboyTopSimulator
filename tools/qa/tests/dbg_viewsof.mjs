// Conta chamadas/reconstruções de viewsOf por tipo e quem chama (5 s, vila gerada parada).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  return (await mainEval(page, `
    const app = window.vtt, st = app.store, S = app.scenes;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await new Promise(r => setTimeout(r, 5000));
    const orig = S.viewsOf.bind(S), calls = {}, rebuild = {}, who = {};
    S.viewsOf = kind => {
      calls[kind] = (calls[kind] || 0) + 1;
      if (!S._kindCache.get(kind)) rebuild[kind] = (rebuild[kind] || 0) + 1;
      if (Math.random() < 0.02) { const l = (new Error().stack || '').split('\n')[2] || ''; const k = kind + ' <- ' + l.replace(/^.*\/js\//, '').replace(/\)$/, ''); who[k] = (who[k] || 0) + 1; }
      return orig(kind);
    };
    const t0 = performance.now(); let frames = 0;
    await new Promise(r => { const f = () => { frames++; if (performance.now() - t0 < 5000) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); });
    S.viewsOf = orig;
    const sizes = {}; for (const k of Object.keys(calls)) sizes[k] = orig(k).length;
    return { frames, calls, rebuild, sizes, who: Object.entries(who).sort((a, b) => b[1] - a[1]).slice(0, 15) };`, 120000)).r;
};
