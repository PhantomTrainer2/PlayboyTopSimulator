// V5 pacote C — desempenho (CONTRACTS_V4 §4): cidade com rio (como o "citywater" da V4), mestre em Q (ultra/alta),
// tempo correndo e vento ligados. Abre a mesa alternando "antes" (ORIG=1: TODAS as edições do pacote C desfeitas)
// e "agora", ROUNDS vezes, e mede ms/quadro (p50/p95) em 3 vistas + programas compilados no meio.
// Env: Q (ultra), ROUNDS (2), MS (4000), SIZE (medium), TIMESPEED (1), VIEWS (away,water,waterlow). Saída: pass
// (mediu tudo e nenhum shader compilou no meio; os ms/quadro são informativos — ver v5c_micro.mjs).
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeOrig, KEEP_SSR, FRAMES } from './v5c_lib.mjs';
const Q = process.env.Q || 'ultra', MS = Number(process.env.MS || 4000);
const VIEWS = (process.env.VIEWS || 'away,water,waterlow').split(',');
async function run(browser, base, orig, k, outDir, msgs) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => msgs.push(`[pageerror] ${e.message}`));
  if (orig) await routeOrig(page, '1');
  await joinAsGM(page, base);
  const info = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    ${KEEP_SSR}
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('city', { size: '${process.env.SIZE || 'medium'}', seed: 3 });
    app.water.decorateMap(m, { kind: 'river', seed: 3 });
    for (let i = 0; i < m.entities.length; i += 200) await st.createEntities(m.entities.slice(i, i + 200));
    const w = Object.values(st.scene.entities).find(e => e.kind === 'water');
    let wp = [0, 0, 0];
    if (w?.path?.length) { const p = w.path[Math.floor(w.path.length / 2)]; wp = [p[0], 0, p[1]]; } else if (w) wp = w.position;
    window.__wp = wp;
    const toks = []; for (let i = 0; i < 4; i++) toks.push(createEntity('token', { name: 'T' + i, position: [wp[0] + 3 + i, 0, wp[2] + 4] }));
    await st.createEntities(toks);
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 15, 'environment.timeSpeed': ${Number(process.env.TIMESPEED ?? 1)}, 'weather.wind': [1.2, 0.5], 'weather.windRandom': 0.5 });
    await new Promise(r => setTimeout(r, 12000));
    app.scenes.captureProbes(true);
    let n = 0; app.engine.scene.traverse(() => n++);
    return { ents: m.entities.length, objs: n };`, 400000);
  const out = { orig, info: info.ok ? info.r : info.e };
  for (const view of VIEWS) {
    await mainEval(page, `
      const app = window.vtt, C = app.cameras, wp = window.__wp;
      C.setMode('orbit');
      if ('${view}' === 'away') C.focusOn([wp[0] + 60, 0, wp[2] + 60]); else C.focusOn(wp);
      await new Promise(r => setTimeout(r, 2500));
      if ('${view}' === 'waterlow') { app.engine.camera.position.set(wp[0] + 6, 2.5, wp[2] + 6); C.controls.target.set(wp[0], 0, wp[2]); C.controls.update(); }
      await new Promise(r => setTimeout(r, 1000));
      return 1;`, 60000);
    const r = await mainEval(page, FRAMES(MS), 120000);
    const ssr = (await mainEval(page, `return !!window.vtt.engine.postfx.ssrPass?.enabled;`)).r;
    out[view] = r.ok ? { ...r.r, ssr } : { error: r.e };
    if (k === 0) await page.screenshot({ path: `${outDir}/v5c_perf_${orig ? 'old' : 'new'}_${Q}_${view}.png` });
  }
  await ctx.close();
  return out;
}
export default async ({ browser, base, outDir, msgs }) => {
  const runs = [];
  for (let k = 0; k < Number(process.env.ROUNDS || 2); k++) for (const orig of (k % 2 ? [false, true] : [true, false])) runs.push(await run(browser, base, orig, k, outDir, msgs));
  const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  const sum = {};
  for (const side of ['old', 'new']) {
    const rs = runs.filter(r => r.orig === (side === 'old'));
    sum[side] = Object.fromEntries(VIEWS.map(v => [v, { p50: med(rs.map(r => r[v]?.p50)), p95: med(rs.map(r => r[v]?.p95)), newProgs: Math.max(...rs.map(r => r[v]?.newProgs ?? 0)) }]));
  }
  const a = med(VIEWS.map(v => sum.old[v].p50)), b = med(VIEWS.map(v => sum.new[v].p50));
  // ms/quadro aqui é informativo (abrir a mesa duas vezes numa GPU dividida varia ±30%; o custo exato está em
  // v5c_micro.mjs). Falha só se algo deixou de medir ou se compilou shader no meio do jogo.
  const pass = b != null && a != null && runs.every(r => VIEWS.every(v => r[v] && !r[v].error && r[v].newProgs === 0));
  return { pass, Q, medianOld: a, medianNew: b, sum, runs, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
