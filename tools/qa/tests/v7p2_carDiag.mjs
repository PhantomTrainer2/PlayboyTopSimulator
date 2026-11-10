// V7-P2 diagnóstico: quais programas de shader nascem ao criar o 1º carro (e o 1º monstro) da sessão.
// Vila pequena, câmera parada. Lista nome, usedTimes e início da chave de cache. Q=ultra para o preset ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const out = {};
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await new Promise(r => setTimeout(r, 8000));
    return { programs: app.engine.renderer.info.programs.length };`, 120000)).r;
  const KIND = process.env.KIND || 'car';
  const make = KIND === 'car' ? `G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' })`
    : KIND === 'monster' ? `createEntity('token', { name: 'Monstro', kind: 'monster', position: [3, 0, 3], facing: 0 })`
    : `G.vehicleEntity('truck', [6, 0, -4], 0, {})`;
  out.diff = (await mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer;
    const G = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const keys0 = new Set(R.info.programs.map(p => p.cacheKey));
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push([n - last, n]); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1000));
    const t0 = performance.now();
    const r = await st.createEntities([${make}]);
    const id = r.ids[0];
    let visibleAt = null;
    for (let i = 0; i < 80 && visibleAt == null; i++) { await new Promise(r => setTimeout(r, 100)); const v = app.scenes.view(id); if (v && v.root.visible && (v.content || v.root.children.length)) visibleAt = Math.round(performance.now() - t0); }
    await new Promise(r => setTimeout(r, 2500));
    stop = true;
    const fresh = R.info.programs.filter(p => !keys0.has(p.cacheKey));
    const worst = ts.filter(([d, n]) => n >= t0).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([d]) => Math.round(d));
    return { n: fresh.length, visibleAt, worst,
      fresh: fresh.map(p => ({ name: p.name, usedTimes: p.usedTimes, key: String(p.cacheKey).slice(0, 260) })) };`, 90000)).r;
  return out;
};
