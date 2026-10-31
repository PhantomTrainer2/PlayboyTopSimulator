// diagnóstico rápido (pacote P): gera um mapa e devolve dados/print. MAPTYPE, OPTS (JSON), EVAL (código extra)
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  await mainEval(page, `await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 13, 'environment.timeSpeed': 0 });`);
  const r = await mainEval(page, `
    const f = window.__f, st = window.vtt.store; await f.clear();
    const m = await f.gen('${process.env.MAPTYPE || 'nightclub'}', ${process.env.OPTS || '{ seed: 3 }'}); await f.hideRoofs(true); await f.ready();
    ${process.env.EVAL || ''}
  `, 180000);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/dbg.png` });
  return { r, msgs: msgs.filter(m => /error|pageerror/i.test(m)).slice(0, 8) };
};
