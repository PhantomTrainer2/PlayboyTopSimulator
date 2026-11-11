// V7 (H): custo do carregamento de cena vazia: depois de entrar como mestre, soma o tempo de quadro acima de 16 ms
// nos primeiros 15 s, pior quadro e programas por instante. HEAD=1 serve a versão do último commit de sceneManager.js
// e interaction.js (A/B na mesma máquina, sem mexer no arquivo).
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
export default async ({ page, base }) => {
  if (process.env.HEAD) await routeSwap(page, {}, ['engine/sceneManager.js', 'engine/interaction.js']);
  const t0 = Date.now();
  await joinAsGM(page, base);
  const joinMs = Date.now() - t0;
  const r = (await mainEval(page, `
    const app = window.vtt, R = app.engine.renderer;
    const frames = []; const progAt = [];
    let last = performance.now(), stop = false, t0 = performance.now();
    const loop = () => { const n = performance.now(); frames.push([n - t0, n - last]); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    const tick = setInterval(() => progAt.push([Math.round(performance.now() - t0), R.info.programs.length]), 1000);
    await new Promise(r => setTimeout(r, 15000));
    stop = true; clearInterval(tick);
    const over = frames.filter(f => f[1] > 16.7);
    const sumOver = Math.round(over.reduce((a, f) => a + f[1] - 16.7, 0));
    const worst = Math.round(Math.max(...frames.map(f => f[1])));
    return { busyMs: sumOver, worstFrame: worst, longFrames: over.length, progAt };`, 60000)).r;
  return { joinMs, ...r };
};
