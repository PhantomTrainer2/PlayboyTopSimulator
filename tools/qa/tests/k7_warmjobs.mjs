// K7 diagnostico: tempo por tarefa da fila de aquecimento na entrada (overlay) e no fim do assentamento.
import { mainEval, joinAsGM } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    await new Promise(r => setTimeout(r, 300));
    const w = window.__vttWarm; return { overlayMs: w?.overlayMs, mode: w?.mode, jobMs: w?.jobMs, programsAtDone: w?.programsAtDone, requests: w?.requests };`, 60000);
  const wait = await settleWarm(page);
  const r2 = await mainEval(page, `const w = window.__vttWarm; return { overlayMs: w?.overlayMs, queueDoneMs: w?.queueDoneMs, notReadyAtEnd: w?.notReadyAtEnd, settleLoops: w?.settleLoops, programsAtDone: w?.programsAtDone, jobMs: w?.jobMs, tokStat: window.vtt.scenes._tokStat, programs: window.vtt.engine.renderer.info.programs.length };`, 30000);
  return { entrada: r.r, depoisAssentar: r2.r, wait };
};
