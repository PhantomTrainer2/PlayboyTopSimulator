// V7 X2-fix (diagnóstico): quais programas de shader nascem ao criar o 1º carro? Vila pequena como spawnhitch;
// registra o cacheKey de cada programa novo (resumido) e se usa vertexColors / motor (cor por vértice).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    let last = -1, still = 0; const t1 = performance.now();
    while (still < 8 && performance.now() - t1 < 120000) { await new Promise(r => setTimeout(r, 1000)); const n = app.engine.renderer.info.programs.length; still = n === last ? still + 1 : 0; last = n; }
    return 1;`, 120000);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    const P = app.engine.renderer.info.programs;
    const before = new Set(P);
    const p0 = P.length;
    const r = await st.createEntities([G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' })]);
    await new Promise(res => setTimeout(res, 3000));
    const fresh = app.engine.renderer.info.programs.filter(p => !before.has(p));
    const summ = fresh.map(p => ({ name: p.name, vc: 0, key: String(p.cacheKey || '').slice(0, 400) }));
    return { p0, n: fresh.length, vc: summ.filter(s => s.vc).length, progs: summ.slice(0, 60) };`, 90000);
  return r.ok ? r.r : r;
};
