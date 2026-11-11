// V7-K (diagnóstico): de onde vêm os programas de shader novos num 1º uso? Vila pequena (semente 7), espera a fila
// assentar (contagem de programas estável por 3 s), e depois registra, para cada gatilho, os programas novos e a
// diferença de flags da chave (cacheKey) em relação ao programa mais parecido com o mesmo nome já existente.
// Variáveis: Q=ultra|alta|media|baixa (preset gráfico). SCEN=token,car,light (ordem; padrão todos).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const out = { q: process.env.Q || '(padrão)' };
  const scen = (process.env.SCEN || 'token,token2,car,light,light2').split(',');
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = ${process.env.EMPTY ? '{ entities: [] }' : 'generateMap(\x27village\x27, { size: \x27small\x27, seed: 7 })'};
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22 });
    // assentamento: contagem de programas estável por 3 s (máx. 150 s)
    let last = -1, still = 0; const t1 = performance.now();
    while (still < 3 && performance.now() - t1 < 150000) { await new Promise(r => setTimeout(r, 1000)); const n = app.engine.renderer.info.programs.length; still = n === last ? still + 1 : 0; last = n; }
    window.__settleS = Math.round((performance.now() - t1) / 1000);
    return { programs: app.engine.renderer.info.programs.length, settleS: window.__settleS };`, 200000)).r;
  // compara um conjunto de programas novos com os existentes
  const diffFn = `
    window.__diff = (fresh, all) => fresh.map(p => {
      const toks = String(p.cacheKey || '').split(',');
      let best = null, bestD = null;
      for (const q of all) {
        if (q === p || q.name !== p.name) continue;
        const qt = String(q.cacheKey || '').split(',');
        const sa = new Set(qt), sb = new Set(toks);
        const onlyNew = toks.filter(t => !sa.has(t)), onlyOld = qt.filter(t => !sb.has(t));
        const d = onlyNew.length + onlyOld.length;
        if (bestD === null || d < bestD) { bestD = d; best = { onlyNew: onlyNew.slice(0, 10), onlyOld: onlyOld.slice(0, 10) }; }
      }
      return { name: p.name, nearestDiff: bestD, diff: best, hasNearest: best !== null };
    });`;
  const run = (label, action) => mainEval(page, `
    ${diffFn}
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const G = await import('/js/engine/generators.js');
    const P = app.engine.renderer.info.programs;
    const before = new Set(P), p0 = P.length;
    const t0 = performance.now();
    ${action}
    let last = -1, still = 0; const t1 = performance.now();
    while (still < 3 && performance.now() - t1 < 60000) { await new Promise(r => setTimeout(r, 1000)); const n = P.length; still = n === last ? still + 1 : 0; last = n; }
    const fresh = P.filter(p => !before.has(p));
    const d = window.__diff(fresh, P.filter(p => before.has(p)));
    return { label: ${JSON.stringify(label)}, newPrograms: fresh.length, settleS: Math.round((performance.now() - t1) / 1000), programs: d.slice(0, 40) };`, 200000).then(r => r.ok ? r.r : r);
  const tokAction = `const r = await st.createEntities([createEntity('token', { name: 'A', position: [0, 0, 0] })]); window.__tid = r.ids[0];`;
  for (const s of scen) {
    if (s === 'token') out.token = await run('1º token', tokAction);
    if (s === 'token2') out.token2 = await run('2º token', `const r = await st.createEntities([createEntity('token', { name: 'B', position: [2, 0, 0] })]); window.__tid2 = r.ids[0];`);
    if (s === 'car') out.car = await run('1º carro', `await st.createEntities([G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' })]);`);
    if (s === 'light' || s === 'light2') out[s] = await run(s === 'light' ? '1ª lanterna acesa' : '2ª lanterna acesa', `
      if (!window.__lt) { const r = await st.createEntities([createEntity('token', { name: 'Lanterna', position: [6, 0, 6], facing: 0,
        gear: { flashlight: { on: false, battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' } } })]); window.__lt = r.ids[0]; await new Promise(r => setTimeout(r, 6000)); }
      await st.updateEntity(window.__lt, { 'gear.flashlight.on': ${s === 'light' ? 'true' : 'false'} });
      ${s === 'light2' ? `await new Promise(r => setTimeout(r, 1500)); await st.updateEntity(window.__lt, { 'gear.flashlight.on': true });` : ''}`);
  }
  await page.screenshot({ path: `${outDir}/progdiff_${process.env.Q || 'padrao'}.png` });
  return out;
};
