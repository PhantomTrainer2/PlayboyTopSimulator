// K7: entrada 1 e entrada 2 (recarregar a página, mesmo navegador) — o cache de shaders do driver/ANGLE pode acelerar a 2ª.
import { mainEval, joinAsGM } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base }) => {
  const out = {};
  for (const k of ['entrada1', 'entrada2']) {
    if (k === 'entrada2') { await page.reload({ waitUntil: 'domcontentloaded' }); }
    await joinAsGM(page, base);
    const t0 = Date.now();
    await mainEval(page, `await new Promise(r => setTimeout(r, 300)); return 1;`, 30000);
    out[k] = { wait: await settleWarm(page), secTotal: Math.round((Date.now() - t0) / 1000) };
    const r = await mainEval(page, `const w = window.__vttWarm; return { overlayMs: w?.overlayMs, queueDoneMs: w?.queueDoneMs, programs: window.vtt.engine.renderer.info.programs.length, tokStat: window.vtt.scenes._tokStat };`, 30000);
    out[k].stats = r.r;
  }
  return out;
};
