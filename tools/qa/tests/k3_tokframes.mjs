// K3: linha do tempo quadro a quadro ao criar o 1º token (e carro, se K3_CAR=1), depois de assentar (overlay fechado).
// Marca cada quadro > 40 ms com a contagem de programas, o que o três fez (renderer.info.render) e o tempo do createEntities.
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
    return { settledMs: await waitSettle(60000), programs: app.engine.renderer.info.programs.length };`, 90000)).r;
  const run = (label, make) => mainEval(page, `
    const app = window.vtt, st = app.store, rd = app.engine.renderer;
    const { createEntity } = await import('/js/shared/entities.js');
    const log = []; let last = performance.now(), stop = false, p = rd.info.programs.length;
    const loop = () => { const n = performance.now(); const dt = n - last; last = n; const pn = rd.info.programs.length;
      if (dt > 40 || pn !== p) log.push({ t: Math.round(n), dt: Math.round(dt), programs: pn, dp: pn - p, calls: rd.info.render.calls, tris: rd.info.render.triangles });
      p = pn; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 800));
    const t0 = performance.now(); const p0 = rd.info.programs.length;
    const ent = await (async () => { ${make} })();
    const tc = performance.now();
    const r = await st.createEntities([ent]);
    const createMs = Math.round(performance.now() - tc);
    await new Promise(r => setTimeout(r, 3000)); stop = true;
    const rel = log.map(x => ({ ...x, t: x.t - Math.round(t0) }));
    return { label: ${JSON.stringify(label)}, createMs, newPrograms: rd.info.programs.length - p0, worst: Math.max(...log.map(x => x.dt), 0), frames: rel.slice(0, 60) };`, 90000);
  out.tok1 = (await run('1º token', `return createEntity('token', { name: 'A', position: [0, 0, 0] });`)).r;
  out.tok2 = (await run('2º token', `return createEntity('token', { name: 'B', position: [2, 0, 0] });`)).r;
  await page.screenshot({ path: `${outDir}/tokframes.png` });
  return out;
};
