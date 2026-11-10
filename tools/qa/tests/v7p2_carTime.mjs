// V7-P2 diagnóstico de tempo: quando cada programa novo nasce (ms desde a criação), quem pediu (warmObject ou
// render), e quando o carro aparece. KIND=car|monster|truck. Q=ultra para o preset ultra.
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
    await new Promise(r => setTimeout(r, Number(process.env.WAIT || 8000)));
    return { programs: app.engine.renderer.info.programs.length };`, 120000)).r;
  const KIND = process.env.KIND || 'car';
  const make = KIND === 'car' ? `G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' })`
    : KIND === 'monster' ? `(await import('/js/build/monsterCamp.js')).monsterToken('${process.env.MON || 'lobo'}', [3, 0.02, 3], 0, { name: 'Monstro' })`
    : `G.vehicleEntity('truck', [6, 0, -4], 0, {})`;
  out.run = (await mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer;
    const G = await import('/js/engine/generators.js');
    const keys0 = new Set(R.info.programs.map(p => p.cacheKey));
    const seen = new Map(); // cacheKey -> {t, who}
    const t0 = performance.now();
    let who = 'idle';
    const ow = app.scenes.warmObject; const log = [];
    app.scenes.warmObject = function (obj, o) { const s = performance.now() - t0; const before = R.info.programs.length; const p = ow.call(this, obj, o); Promise.resolve(p).then(() => log.push({ s: Math.round(s), e: Math.round(performance.now() - t0), dp: R.info.programs.length - before, name: obj?.name || obj?.type || '' })); return p; };
    const syn = []; const oc = R.compileAsync, oi = R.initTexture;
    R.compileAsync = function (...a) { const s = performance.now(); try { return oc.apply(this, a); } finally { syn.push(['compileAsync', Math.round(s - t0), +(performance.now() - s).toFixed(1)]); } };
    if (oi) R.initTexture = function (...a) { const s = performance.now(); try { return oi.apply(this, a); } finally { syn.push(['initTexture', Math.round(s - t0), +(performance.now() - s).toFixed(1)]); } };
    const poll = setInterval(() => {
      for (const p of R.info.programs) if (!keys0.has(p.cacheKey) && !seen.has(p.cacheKey)) seen.set(p.cacheKey, { t: Math.round(performance.now() - t0), name: p.name, used: p.usedTimes, id: seen.size + 1 });
    }, 5);
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push([Math.round(n - last), Math.round(n - t0)]); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 800));
    const r = await st.createEntities([${make}]);
    const id = r.ids[0];
    let visibleAt = null;
    for (let i = 0; i < 150 && visibleAt == null; i++) { await new Promise(r => setTimeout(r, 100)); const v = app.scenes.view(id); if (v && v.root.visible && (v.content || v.root.children.length)) visibleAt = Math.round(performance.now() - t0); }
    await new Promise(r => setTimeout(r, 4000));
    stop = true; clearInterval(poll); app.scenes.warmObject = ow; R.compileAsync = oc; if (oi) R.initTexture = oi;
    const spikes = ts.filter(([d]) => d > 30).map(([d, at]) => [d, at]);
    return { visibleAt, nProg: seen.size, progs: [...seen.values()].sort((a, b) => a.t - b.t), warmCalls: log.sort((a, b) => a.s - b.s), spikes: spikes.slice(0, 25), syn: syn.filter(x => x[2] > 2).slice(0, 40), worst: Math.max(...ts.map(x => x[0])) };`, 150000)).r;
  return out;
};
