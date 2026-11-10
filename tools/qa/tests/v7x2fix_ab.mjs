// V7 X2-fix: A/B do 1º carro (vila pequena, preset Q, câmera parada). VAR = cur | semmotor | novc | head.
//  cur      = código atual (X2 completo)
//  semmotor = sem o motor: cars.js não cria meta.engineBay e o aquecimento não inclui o material do motor (≈ antes do X2)
//  novc     = o material do motor sem vertexColors (diagnóstico: quanto custa a variante com cor por vértice)
//  head     = cars.js e manager.js do último commit (git HEAD), mais antigo que tudo que está em andamento
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const VAR = process.env.VAR || 'cur';
const SWAPS = {
  semmotor: {
    'vehicles/cars.js': [['const eng = engineOf(\'veh:\' + S.kind, {});', 'const eng = null;']],
    'vehicles/manager.js': [['engineWarmMaterial(), new THREE.MeshBasicMaterial', 'new THREE.MeshBasicMaterial']],
  },
  nolight: { 'vehicles/manager.js': [['if (m.headlight) {', 'if (false) {']] },
  novc: { 'vehicles/engine.js': [['new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62', 'new THREE.MeshStandardMaterial({ roughness: 0.62']] },
};
export default async ({ page, base }) => {
  const heads = VAR === 'head' ? ['vehicles/cars.js', 'vehicles/manager.js'] : [];
  await routeSwap(page, SWAPS[VAR] || {}, heads);
  await joinAsGM(page, base);
  const setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    // V7 X2-fix: espera a compilação de fundo ASSENTAR (contagem de programas parada por 8 s, até 120 s) antes do carro
    let last = -1, still = 0; const t1 = performance.now();
    while (still < 8 && performance.now() - t1 < 120000) { await new Promise(r => setTimeout(r, 1000)); const n = app.engine.renderer.info.programs.length; still = n === last ? still + 1 : 0; last = n; }
    return { programs: last, settleS: Math.round((performance.now() - t1) / 1000) };`, 150000)).r;
  const car = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    const p0 = app.engine.renderer.info.programs.length;
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1000));
    const before = ts.length;
    const t0 = performance.now();
    const r = await st.createEntities([G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' })]);
    const id = r.ids[0];
    let visibleAt = null;
    for (let i = 0; i < 80 && visibleAt == null; i++) { await new Promise(r => setTimeout(r, 100)); const v = app.scenes.view(id); if (v && v.root.visible && (v.content || v.root.children.length)) visibleAt = Math.round(performance.now() - t0); }
    await new Promise(r => setTimeout(r, 2500));
    stop = true;
    const post = ts.slice(before), pre = ts.slice(2, before);
    const mx = a => Math.round(Math.max(...a));
    return { preMax: mx(pre), postMax: mx(post), slow: post.filter(x => x > 100).length, newPrograms: app.engine.renderer.info.programs.length - p0, visibleAt };`, 90000);
  return { var: VAR, setupPrograms: setup, car: car.ok ? car.r : car };
};
