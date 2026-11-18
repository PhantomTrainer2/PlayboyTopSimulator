// K5 (1): compara a cacheKey completa do programa que nasce no 1º token REAL com a do molde (_tokTemplate).
// Registra a ordem de eventos (token.media, model.loaded) e a chave do material do token na cena no momento do 1º quadro.
import { mainEval, joinAsGM } from '../lib.mjs';
const settle = `
  const waitSettle = async (limit) => { const t0 = performance.now();
    while (performance.now() - t0 < limit) { await new Promise(r => setTimeout(r, 250));
      const w = window.__vttWarm; if (w && w.mode === 'idle' && w.pending === 0) { await new Promise(r => setTimeout(r, 2000)); if (window.__vttWarm.mode === 'idle' && window.__vttWarm.pending === 0) return Math.round(performance.now() - t0); } }
    return null; };`;
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const Q = process.env.Q || 'alta';
  const out = {};
  out.settle = (await mainEval(page, `${settle}
    const app = window.vtt; const R = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...R.QUALITY_PRESETS[${JSON.stringify(Q)}], preset: ${JSON.stringify(Q)} });
    return { settledMs: await waitSettle(90000), programs: app.engine.renderer.info.programs.length };`, 120000)).r;
  out.before = (await mainEval(page, `
    const app = window.vtt; const pr = app.engine.renderer.info.programs;
    return pr.map(p => String(p.cacheKey));`, 60000)).r;
  out.tok1 = (await mainEval(page, `
    const app = window.vtt, st = app.store, rd = app.engine.renderer;
    const { createEntity } = await import('/js/shared/entities.js');
    const ev = []; const t00 = performance.now();
    const off1 = app.scenes.on('token.media', v => ev.push({ e: 'token.media', t: Math.round(performance.now() - t00), id: v?.e?.id }));
    const off2 = app.scenes.on('model.loaded', v => ev.push({ e: 'model.loaded', t: Math.round(performance.now() - t00) }));
    const p0 = rd.info.programs.length;
    const ent = createEntity('token', { name: 'A', position: [0, 0, 0] });
    await st.createEntities([ent]);
    const frames = [];
    for (let i = 0; i < 3; i++) { await new Promise(r => requestAnimationFrame(() => r())); frames.push({ t: Math.round(performance.now() - t00), programs: rd.info.programs.length }); }
    await new Promise(r => setTimeout(r, 1500));
    const newKeys = rd.info.programs.slice(p0).map(x => String(x.cacheKey));
    const views = [...app.scenes.views.values()].filter(v => v.e?.kind === 'token');
    const mats = views.map(v => { const m = v.mesh?.material; return m ? { type: m.type, tail: typeof m.customProgramCacheKey === 'function' ? m.customProgramCacheKey() : null, hasOBC: !!m.onBeforeCompile, mapOk: !!m.map, id: v.e.id } : null; });
    return { events: ev, frames, newKeys, mats, p0 };`, 90000)).r;
  out.tplKeys = (await mainEval(page, `
    const app = window.vtt; const t = app.scenes._tokTemplate; const m = t?.mesh?.material;
    return { tplTail: m && typeof m.customProgramCacheKey === 'function' ? m.customProgramCacheKey() : null, tplType: m?.type, tplKeysWithWs: app.engine.renderer.info.programs.map(p => String(p.cacheKey)).filter(k => /ws2b|tp1|vtt21/.test(k)) };`, 60000)).r;
  return out;
};
