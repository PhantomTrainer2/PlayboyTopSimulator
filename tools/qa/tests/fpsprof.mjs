// Perfil de CPU dos quadros do mestre numa vila gerada parada: FPS e funções que mais gastam (CDP Profiler).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, ctx, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap(${JSON.stringify(process.env.MAP || 'village')}, { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await new Promise(r => setTimeout(r, 12000));
    return 1;`, 180000);
  const fps = async () => (await mainEval(page, `let n = 0; const t0 = performance.now(); await new Promise(r => { const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); }); return Math.round(n / 3);`)).r;
  const fps0 = await fps();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  await page.waitForTimeout(4000);
  const { profile } = await cdp.send('Profiler.stop');
  const dt = profile.timeDeltas, samples = profile.samples, byId = new Map(profile.nodes.map(n => [n.id, n]));
  const self = new Map();
  for (let i = 0; i < samples.length; i++) self.set(samples[i], (self.get(samples[i]) || 0) + (dt[i] || 0));
  const fn = new Map(), file = new Map();
  for (const [id, us] of self) {
    const cf = byId.get(id).callFrame;
    const f = (cf.url || '').replace(/^.*\/js\//, '').replace(/^.*\/vendor\//, 'vendor/') || '(' + cf.functionName + ')';
    const k = (cf.functionName || '(anon)') + ' @ ' + f + ':' + cf.lineNumber;
    fn.set(k, (fn.get(k) || 0) + us); file.set(f, (file.get(f) || 0) + us);
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `${Math.round(us / 1000)} ms  ${k}`);
  const info = (await mainEval(page, `const app = window.vtt; return { views: app.scenes.views.size, calls: app.engine.renderer.info.render.calls, tris: app.engine.renderer.info.render.triangles, programs: app.engine.renderer.info.programs.length, preset: app.engine.settings?.preset };`)).r;
  return { fps0, info, topFiles: top(file, 15), topFns: top(fn, 25) };
};
