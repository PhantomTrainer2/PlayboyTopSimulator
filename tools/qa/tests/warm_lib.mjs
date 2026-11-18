// K6: espera o aquecimento de shaders ASSENTAR antes de medir (como o jogador faz: o overlay "Preparando gráficos"
// some e só então ele age). Usa app.scenes.progressive.settle() (engine/progressiveWarm.js). Com NOWAIT=1 não espera
// (modo antigo, só informativo). Devolve { settled, waitedMs, programs, mode, skipped }.
import { mainEval } from '../lib.mjs';
export async function settleWarm(page, maxMs = 90000) {
  if (process.env.NOWAIT === '1') return { skipped: true, settled: null, waitedMs: 0 };
  const r = await mainEval(page, `
    const app = window.vtt, p = app.scenes?.progressive;
    if (!p) return { settled: null, waitedMs: 0, programs: app.engine.renderer.info.programs.length, mode: 'sem-progressive' };
    const r = await p.settle(${Number(maxMs)});
    return { ...r, mode: window.__vttWarm?.mode ?? null, skipped: false };`, maxMs + 30000);
  if (!r.ok) return { settled: false, waitedMs: null, error: r.e };
  return r.r;
}
