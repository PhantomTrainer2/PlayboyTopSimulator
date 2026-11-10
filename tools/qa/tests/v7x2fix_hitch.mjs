// V7 X2-fix: como hitch.mjs, mas espera a compilação de fundo ASSENTAR (programas parados 8 s) antes de medir;
// sem isso a 1ª acendida pega o backlog do aquecimento da cena e o passo "desliga" fica sem dado.
// Trava ao acender lanterna no meio do jogo? Noite, vila pequena, token com lanterna desligada; mede o pior quadro
// e os programas de shader antes/depois de ligar (e de novo depois de desligar/religar). Preset: alta (padrão) ou Q=ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const out = {};
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)}${process.env.FX === '0' ? ', dof: false, volumetric: false, lightBeams: false, inkTrails: false' : ''} });` : ''}
    app.engine.settings.staticLots = ${process.env.LOTS === '1' ? 'true' : 'false'}; // V7 (P3): LOTS=1 liga o lote de paredes
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22 });
    const r = await st.createEntities([createEntity('token', { name: 'Lanterna', position: [0, 0, 0], facing: 0,
      gear: { flashlight: { on: false, battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' } } })]);
    window.__tok = r.ids[0];
    await new Promise(r => setTimeout(r, 2000));
    let last = -1, still = 0; const t1 = performance.now();
    while (still < 8 && performance.now() - t1 < 120000) { await new Promise(r => setTimeout(r, 1000)); const n = app.engine.renderer.info.programs.length; still = n === last ? still + 1 : 0; last = n; }
    return { settleS: Math.round((performance.now() - t1) / 1000), programs: app.engine.renderer.info.programs.length, settings: { dof: app.engine.settings?.dof, volumetric: app.engine.settings?.volumetric, lightBeams: app.engine.settings?.lightBeams } };`, 120000)).r;
  const measure = (label, action) => mainEval(page, `
    const app = window.vtt, st = app.store;
    const p0 = app.engine.renderer.info.programs.length;
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1000));
    const before = ts.length;
    ${action}
    await new Promise(r => setTimeout(r, 2500));
    stop = true;
    const pre = ts.slice(2, before), post = ts.slice(before);
    const mx = a => Math.round(Math.max(...a)), avg = a => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
    return { label: ${JSON.stringify(label)}, preMax: mx(pre), preAvg: avg(pre), postMax: mx(post), postAvg: avg(post), newPrograms: app.engine.renderer.info.programs.length - p0 };`, 60000).then(r => r.r);
  out.on1 = await measure('liga 1ª vez', `await st.updateEntity(window.__tok, { 'gear.flashlight.on': true, 'gear.flashlight.onAt': Date.now() });`);
  out.off = await measure('desliga', `await st.updateEntity(window.__tok, { 'gear.flashlight.on': false });`);
  out.on2 = await measure('liga 2ª vez', `await st.updateEntity(window.__tok, { 'gear.flashlight.on': true, 'gear.flashlight.onAt': Date.now() });`);
  // V7 (P3): critério ≤ 3 programas novos e pior quadro < 100 ms. Zero estrito era sensível a ruído (a 1ª acendida
  // compila 2 programas de volumétrica/primeiro uso; 36 numa rodada isolada não reproduziu). Pior quadro é o que importa.
  out.pass = [out.on1, out.on2].every(r => r && r.newPrograms <= 3 && r.postMax < 100);
  return out;
};
