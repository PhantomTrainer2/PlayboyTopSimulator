// K5: flags do material (transparent, blending, alphaToCoverage, alphaTest, side) do molde e do 1º token real, e chaves com ws2b.
import { mainEval, joinAsGM } from '../lib.mjs';
const settle = `
  const waitSettle = async (limit) => { const t0 = performance.now();
    while (performance.now() - t0 < limit) { await new Promise(r => setTimeout(r, 250));
      const w = window.__vttWarm; if (w && w.mode === 'idle' && w.pending === 0) { await new Promise(r => setTimeout(r, 2000)); if (window.__vttWarm.mode === 'idle' && window.__vttWarm.pending === 0) return Math.round(performance.now() - t0); } }
    return null; };`;
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const Q = process.env.Q || 'alta';
  const out = {};
  out.settle = (await mainEval(page, `${settle}
    const app = window.vtt; const R = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...R.QUALITY_PRESETS[${JSON.stringify(Q)}], preset: ${JSON.stringify(Q)} });
    return { settledMs: await waitSettle(90000) };`, 120000)).r;
  const flags = m => m ? { transparent: m.transparent, blending: m.blending, a2c: m.alphaToCoverage, alphaTest: m.alphaTest, side: m.side, forceSinglePass: !!m.forceSinglePass, depthWrite: m.depthWrite, uuid: m.uuid.slice(0, 6) } : null;
  out.tpl = (await mainEval(page, `
    const app = window.vtt; const t = app.scenes._tokTemplate; const m = t?.mesh?.material;
    const k = app.engine.renderer.info.programs.map(p => String(p.cacheKey)).filter(k => /ws2b/.test(k) && /^physical,STANDARD/.test(k)).map(k => k.split('function (sh')[0]);
    return { flags: ${JSON.stringify(null)} || { transparent: m?.transparent, blending: m?.blending, a2c: m?.alphaToCoverage, alphaTest: m?.alphaTest, side: m?.side, forceSinglePass: !!m?.forceSinglePass, uuid: m?.uuid?.slice(0,6) }, keys: k };`, 60000)).r;
  out.tok = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('token', { name: 'A', position: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 1500));
    const views = [...app.scenes.views.values()].filter(v => v.e?.kind === 'token');
    const v = views[views.length - 1]; const m = v?.mesh?.material;
    return { flags: { transparent: m?.transparent, blending: m?.blending, a2c: m?.alphaToCoverage, alphaTest: m?.alphaTest, side: m?.side, forceSinglePass: !!m?.forceSinglePass, uuid: m?.uuid?.slice(0,6) }, hasOBC: !!m?.onBeforeCompile, alphaMode: v?.e?.alphaMode ?? null, billboard: v?.e?.billboard ?? null };`, 60000)).r;
  return out;
};
