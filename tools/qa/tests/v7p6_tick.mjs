// V7-P6 (A/B do laço de views por quadro): MODE=before serve a versão anterior de engine/sceneManager.js (cópia
// salva antes da mudança, em SRC_BEFORE); MODE=after usa a do disco. Mede por quadro: chamadas de tick (determinístico)
// e o tempo do _tick (mediana de 300 chamadas; ms é ruidoso). Cidade média, semente 3, qualidade média.
import { readFileSync } from 'node:fs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  const MODE = process.env.MODE || 'after';
  const SRC_BEFORE = process.env.SRC_BEFORE || 'C:/Users/gallo/AppData/Local/Temp/claude/1743d0ecca51ceab/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/before/sceneManager.js';
  if (MODE === 'before') {
    const body = readFileSync(SRC_BEFORE, 'utf8');
    await page.route('**/js/engine/sceneManager.js*', route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
  }
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false }); const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz); await t.sleep(6000); return 1;`, 600000);
  const r = await mainEval(page, `const app = window.vtt, sm = app.scenes, cam = app.engine.camera;
    // 1 quadro de tick com dt de quadro real; conta quantas chamadas de tick de fato acontecem
    let calls = 0; const V = [...sm.views.values()]; const wrapped = [];
    for (const v of V) if (v.tick) { const o = v.tick; wrapped.push([v, o]); v.tick = function (...a) { calls++; return o.apply(this, a); }; }
    sm._tick(0.016, 0); const callsOneFrame = calls;
    for (const [v, o] of wrapped) v.tick = o;
    const ts = []; for (let k = 0; k < 300; k++) { const t0 = performance.now(); sm._tick(0.016, 0); ts.push(performance.now() - t0); }
    ts.sort((a, b) => a - b);
    const det = V.filter(v => v._lodDetached && v.e?.kind === 'prop').length;
    return { tickCallsPerFrame: callsOneFrame, detachedProps: det, tickMedianMs: +ts[150].toFixed(3), tickP25Ms: +ts[75].toFixed(3), tickP90Ms: +ts[270].toFixed(3), tickersTotal: V.filter(v => v.tick).length };`, 600000);
  return { mode: MODE, ...r.r };
};
