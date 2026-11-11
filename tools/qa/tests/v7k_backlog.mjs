// V7-K (backlog): depois de trocar o preset gráfico (Q), registra a contagem de programas a cada 1 s por ~30 s e os NOMES
// dos programas que nascem depois do 1º segundo, em ordem de criação (info.programs é ordenado por criação).
// Serve para ver se o custo do 1º uso é backlog de compilação iniciado pela troca de gráficos (e não a variante do objeto).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const Q = process.env.Q || 'ultra';
  const secs = Number(process.env.SECS || 30);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const R = await import('/js/engine/renderer.js');
    const P = app.engine.renderer.info.programs;
    const base = P.length;
    const series = [];
    app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(Q)}], preset: ${JSON.stringify(Q)} });
    const t0 = performance.now();
    const snap = new Set();
    for (let s = 0; s < ${secs}; s++) {
      await new Promise(r => setTimeout(r, 1000));
      series.push({ t: s + 1, n: P.length - base });
    }
    const after = P.slice(base).map((p, i) => ({ i, name: p.name, key: String(p.cacheKey).slice(0, 60) }));
    const byName = {};
    for (const p of P.slice(base)) { const k = String(p.cacheKey).split(',').slice(0, 2).join(',') + '|' + (p.name || '-'); byName[k] = (byName[k] || 0) + 1; }
    return { base, series, byName, total: after.length, first: after.slice(0, 12), last: after.slice(-6) };`, 200000);
  return { Q, res: r.r ?? r };
};
