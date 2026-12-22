// Perfil de CPU do cliente enquanto a vila é criada (funções mais caras por tempo próprio e bloqueios da tela).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, ctx, base }) => {
  await joinAsGM(page, base);
  const cdp = await ctx.newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 2000 }); await cdp.send('Profiler.start');
  const r = await mainEval(page, `
    const st = window.vtt.store, { generateMap } = await import('/js/engine/generators.js'); const m = generateMap('village', { size: 'small', seed: 7 }), log = []; let erro = null;
    const gaps = []; let last = performance.now(); const iv = setInterval(() => { const n = performance.now(); if (n - last > 1000) gaps.push(Math.round(n - last)); last = n; }, 50);
    const t0 = performance.now(); let t = t0;
    try { for (let i = 0; i < m.entities.length; i += 400) { await st.createEntities(m.entities.slice(i, i + 400)); log.push(Math.round(performance.now() - t)); t = performance.now(); } } catch (e) { erro = String(e); }
    await new Promise(r => setTimeout(r, 1000)); clearInterval(iv);
    return { log, erro, total: Math.round(performance.now() - t0), gaps };`, 100000);
  const { profile: p } = await cdp.send('Profiler.stop'); const self = {}, by = new Map(p.nodes.map(n => [n.id, n]));
  p.samples.forEach((id, i) => { const f = by.get(id).callFrame, k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; self[k] = (self[k] || 0) + p.timeDeltas[i] / 1000; });
  return { ...(r.r || r), pass: !!r.ok, top: Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${Math.round(v)} ms ${k}`) };
};
