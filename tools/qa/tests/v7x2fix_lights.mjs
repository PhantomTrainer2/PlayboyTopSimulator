// V7 X2-fix (diagnóstico de luzes): conta as luzes que o shader enxerga (visíveis e com o pai visível) antes e
// depois do 1º carro. Se a contagem não muda, a entrada de luz não explica os programas novos.
// VAR = cur | nolight (sem farol). Q = preset (ex.: ultra).
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const VAR = process.env.VAR || 'cur';
const SWAPS = { nolight: { 'vehicles/manager.js': [['if (m.headlight) {', 'if (false) {']] } };
export default async ({ page, base }) => {
  await routeSwap(page, SWAPS[VAR] || {}, []);
  await joinAsGM(page, base);
  const setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    let last = -1, still = 0; const t1 = performance.now();
    while (still < 8 && performance.now() - t1 < 120000) { await new Promise(r => setTimeout(r, 1000)); const n = app.engine.renderer.info.programs.length; still = n === last ? still + 1 : 0; last = n; }
    return { programs: last };`, 150000)).r;
  const count = `(() => { const app = window.vtt; let p = 0, s = 0, sh = 0, pv = 0, sv = 0;
      for (const l of app.scenes.lights) { let on = true; for (let q = l.parent; q; q = q.parent) if (!q.visible) { on = false; break; }
        if (!on || !l.visible) continue; if (l.isSpotLight) { s++; if (l.castShadow) sh++; } else if (l.isPointLight) p++; }
      return { points: p, spots: s, shadowCasters: sh, lightsTotal: app.scenes.lights.size }; })()`;
  const before = await mainEval(page, `return ${count};`, 30000);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    const P = app.engine.renderer.info.programs; const p0 = P.length;
    const r = await st.createEntities([G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' })]);
    const t0 = performance.now(); let attachAt = null;
    for (let i = 0; i < 300 && attachAt == null; i++) { await new Promise(r => setTimeout(r, 100)); if (app.vehicles.manager.rt.get(r.ids[0])?.handle) attachAt = Math.round(performance.now() - t0); }
    const nAtt = app.engine.renderer.info.programs.length - p0;
    await new Promise(r => setTimeout(r, 3000));
    return { newProgramsAtAttach: nAtt, newPrograms: app.engine.renderer.info.programs.length - p0, attachAt };`, 150000);
  const after = await mainEval(page, `return ${count};`, 30000);
  return { var: VAR, setupPrograms: setup, before: before.r, spawn: r.ok ? r.r : r, after: after.r };
};
