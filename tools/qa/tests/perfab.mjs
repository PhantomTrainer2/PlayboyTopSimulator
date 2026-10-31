// A/B de desempenho na mesma sessão: vila gerada, câmera parada; mede ms por quadro (média e p95) alternando
// configurações gráficas em blocos. Uso: node run.mjs <base> tests/perfab.mjs out  (Q=ultra para o preset ultra)
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const out = {};
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap(${JSON.stringify(process.env.MAP || 'village')}, { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `app.engine.applyGraphics?.(Object.assign({}, (await import('/js/engine/renderer.js')).QUALITY_PRESETS?.[${JSON.stringify(process.env.Q)}] || {}));` : ''}
    await new Promise(r => setTimeout(r, 6000));
    return 1;`, 120000);
  const VARIANTS = {
    padrao: '{}',
    semDoF: '{ dof: false }',
    semVolumetrica: '{ volumetric: false, lightBeams: false }',
    semNovos: '{ dof: false, volumetric: false, lightBeams: false, inkTrails: false }',
  };
  const res = {};
  for (let round = 0; round < 3; round++) {
    for (const [name, cfg] of Object.entries(VARIANTS)) {
      const r = (await mainEval(page, `
        const app = window.vtt, g = app.engine;
        const base = { dof: true, volumetric: true, lightBeams: true, inkTrails: true, ...(window.__qaBase ||= Object.fromEntries(['dof','volumetric','lightBeams','inkTrails'].map(k => [k, g.settings?.[k] ?? app.settings.graphics?.[k]]))) };
        g.applyGraphics({ ...window.__qaBase, ...${cfg} });
        await new Promise(r => setTimeout(r, 700));
        const ts = []; let last = performance.now();
        await new Promise(r => { const f = () => { const n = performance.now(); ts.push(n - last); last = n; if (ts.length < 150) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); });
        ts.sort((a, b) => a - b);
        return { avg: ts.reduce((a, b) => a + b, 0) / ts.length, p95: ts[Math.floor(ts.length * 0.95)] };`, 60000)).r;
      (res[name] ||= []).push(r);
    }
  }
  for (const [k, arr] of Object.entries(res)) out[k] = { avgMs: +(arr.reduce((a, b) => a + b.avg, 0) / arr.length).toFixed(2), p95Ms: +(arr.reduce((a, b) => a + b.p95, 0) / arr.length).toFixed(2) };
  out.base = (await mainEval(page, `return window.__qaBase;`)).r;
  await page.screenshot({ path: `${outDir}/perfab.png` });
  return out;
};
