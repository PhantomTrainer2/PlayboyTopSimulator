// [pacote L] variante do hitch.mjs do coordenador com FAROL de carro (vehicle.lights) além da lanterna.
// Trava ao acender lanterna no meio do jogo? Noite, vila pequena, token com lanterna desligada; mede o pior quadro
// e os programas de shader antes/depois de ligar (e de novo depois de desligar/religar). Preset: alta (padrão) ou Q=ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';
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
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22 });
    const r = await st.createEntities([createEntity('token', { name: 'Lanterna', position: [0, 0, 0], facing: 0,
      gear: { flashlight: { on: false, battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' } } })]);
    window.__tok = r.ids[0];
    const c = await st.createEntities([createEntity('prop', { name: 'Carro H', primitive: 'veh:sedan', position: [4, 0, 3], rotation: [0, 0.4, 0] })]);
    window.__car = c.ids[0];
    // V7-S2: espera o modelo do carro terminar (os materiais dele compilam ao carregar, não ao acender a lanterna)
    for (let i = 0; i < 150; i++) { const v = app.scenes.view(window.__car); if (v && v.root.children.length && v.root.visible) break; await new Promise(r => setTimeout(r, 200)); }
    await new Promise(r => setTimeout(r, 8000));
    return { programs: app.engine.renderer.info.programs.length, settings: { dof: app.engine.settings?.dof, volumetric: app.engine.settings?.volumetric, lightBeams: app.engine.settings?.lightBeams } };`, 120000)).r;
  // K6/K7: espera o aquecimento assentar antes de medir (o jogador só age depois do overlay sumir)
  out.settle = await settleWarm(page);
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
  out.car1 = await measure('farol 1ª vez', `await st.updateEntity(window.__car, { 'vehicle.lights': true });`);
  out.carOff = await measure('farol desliga', `await st.updateEntity(window.__car, { 'vehicle.lights': false });`);
  out.car2 = await measure('farol 2ª vez', `await st.updateEntity(window.__car, { 'vehicle.lights': true });`);
  // 1º golpe de katana (tinta sumi-e): arma equipada antes (a arma é do pacote D), só o golpe é medido
  await mainEval(page, `const app = window.vtt; const { createEntity } = await import('/js/shared/entities.js');
    const r = await app.store.createEntities([createEntity('token', { name: 'Alvo H', position: [1.6, 0, 0] })]); window.__alvo = r.ids[0];
    await app.arms.equip(window.__tok, 'tpl:katana'); await new Promise(r => setTimeout(r, 3000)); return 1;`, 60000);
  out.ink1 = await measure('1º golpe com tinta', `await app.arms.attackTarget(window.__tok, window.__alvo, { noDamage: true });`);
  await page.screenshot({ path: `${outDir}/hitch-farol.png` });
  // V7 (P3): ≤ 3 programas novos e pior quadro < 100 ms (zero estrito era sensível a ruído; ver hitch.mjs)
  out.pass = [out.on1, out.on2, out.car1, out.car2, out.ink1].every(r => r && r.newPrograms <= 3 && r.postMax < 100);
  return out;
};
