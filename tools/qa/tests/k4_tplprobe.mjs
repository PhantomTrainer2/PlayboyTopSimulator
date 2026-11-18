// K4 (A): o molde do token (_tokTemplate) recebe os remendos de molhado (ws2) e tingimento (tp1) ANTES do aquecimento?
// Assentado (ultra por padrão): lê o material do molde e do 1º token, e conta programas com ws2/tp1 na cacheKey.
// Depois cria o 1º token e registra programas novos (com a cacheKey) e quadros lentos.
import { mainEval, joinAsGM } from '../lib.mjs';
const settle = `
  const waitSettle = async (limit) => { const t0 = performance.now();
    while (performance.now() - t0 < limit) { await new Promise(r => setTimeout(r, 250));
      const w = window.__vttWarm; if (w && w.mode === 'idle' && w.pending === 0) { await new Promise(r => setTimeout(r, 2000)); if (window.__vttWarm.mode === 'idle' && window.__vttWarm.pending === 0) return Math.round(performance.now() - t0); } }
    return null; };`;
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const Q = process.env.Q || 'ultra';
  const out = {};
  out.settle = (await mainEval(page, `${settle}
    const app = window.vtt; const R = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...R.QUALITY_PRESETS[${JSON.stringify(Q)}], preset: ${JSON.stringify(Q)} });
    return { settledMs: await waitSettle(90000), programs: app.engine.renderer.info.programs.length };`, 120000)).r;
  out.tpl = (await mainEval(page, `
    const app = window.vtt; const t = app.scenes._tokTemplate; const m = t?.mesh?.material; const pr = app.engine.renderer.info.programs;
    const keys = pr.map(p => String(p.cacheKey));
    return { hasTemplate: !!t, hasMesh: !!t?.mesh, hasModel: !!t?.model, tplMatWs: !!m?.userData?.wsU, tplMatTp: !!m?.userData?.tpU,
      tplKeyTail: m && typeof m.customProgramCacheKey === 'function' ? m.customProgramCacheKey() : null,
      progWs: keys.filter(k => /ws2/.test(k)).length, progTp: keys.filter(k => /tp1/.test(k)).length, progTotal: keys.length,
      matType: m?.type };`, 60000)).r;
  out.tok1 = (await mainEval(page, `
    const app = window.vtt, st = app.store, rd = app.engine.renderer;
    const { createEntity } = await import('/js/shared/entities.js');
    const log = []; let last = performance.now(), stop = false, p = rd.info.programs.length;
    const loop = () => { const n = performance.now(); const dt = n - last; last = n; const pn = rd.info.programs.length;
      if (dt > 40 || pn !== p) log.push({ t: Math.round(n), dt: Math.round(dt), programs: pn, dp: pn - p });
      p = pn; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 800));
    const p0 = rd.info.programs.length; const k0 = rd.info.programs.map(x => String(x.cacheKey));
    const t0 = performance.now();
    const ent = createEntity('token', { name: 'A', position: [0, 0, 0] });
    const tc = performance.now();
    await st.createEntities([ent]);
    const createMs = Math.round(performance.now() - tc);
    await new Promise(r => setTimeout(r, 3000)); stop = true;
    const newK = rd.info.programs.slice(p0).map(x => String(x.cacheKey).slice(0, 200));
    return { createMs, newPrograms: rd.info.programs.length - p0, newKeys: newK, worst: Math.max(0, ...log.map(x => x.dt)), frames: log.slice(0, 20).map(x => ({ ...x, t: x.t - Math.round(t0) })) };`, 90000)).r;
  return out;
};
