// Trava ao criar objetos no meio do jogo? Vila pequena (sem veículos), câmera parada; o mestre cria
// (1) o 1º carro da sessão, (2) um 2º carro igual, (3) uma montaria, (4) uma boate de luzes? não — só objetos soltos.
// Mede o pior quadro e os programas de shader novos em cada criação. Q=ultra para o preset ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
export default async ({ page, base, outDir }) => {
  // V7 (V4, 3): NOFUSE=1 serve o carro sem a fusão de peças estáticas (A/B na mesma rodada)
  if (process.env.NOFUSE === '1') await routeSwap(page, { 'vehicles/catalog.js': [['if (fuse) fuseCar(root, res.parts); // V7 (V4, 3)', '']] });
  await joinAsGM(page, base);
  const out = {};
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await new Promise(r => setTimeout(r, 8000));
    return { programs: app.engine.renderer.info.programs.length };`, 120000)).r;
  // K6: espera o assentamento real (overlay "Preparando gráficos" some) antes do 1º passo medido; NOWAIT=1 = modo antigo
  out.wait = await settleWarm(page);
  const spawn = (label, make) => mainEval(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const p0 = app.engine.renderer.info.programs.length;
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1000));
    const before = ts.length;
    const t0 = performance.now();
    const r = await st.createEntities([${make}]);
    const id = r.ids[0];
    let visibleAt = null;
    for (let i = 0; i < 80 && visibleAt == null; i++) { await new Promise(r => setTimeout(r, 100)); const v = app.scenes.view(id); if (v && v.root.visible && (v.content || v.root.children.length)) visibleAt = Math.round(performance.now() - t0); }
    await new Promise(r => setTimeout(r, 2500));
    stop = true;
    const pre = ts.slice(2, before), post = ts.slice(before);
    const mx = a => Math.round(Math.max(...a));
    return { label: ${JSON.stringify(label)}, preMax: mx(pre), postMax: mx(post), slow: post.filter(x => x > 100).length, newPrograms: app.engine.renderer.info.programs.length - p0, visibleAt };`, 90000).then(r => r.ok ? r.r : r);
  out.car1 = await spawn('1º carro', `G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' })`);
  out.car2 = await spawn('2º carro (mesmo tipo)', `G.vehicleEntity('sedan', [-3, 0, 3], 0.4, { color: '#3030c0' })`);
  out.truck = await spawn('caminhão', `G.vehicleEntity('truck', [6, 0, -4], 0, {})`);
  out.prop = await spawn('objeto (tocha)', `createEntity('prop', { name: 'Tocha', primitive: 'torch', position: [1, 0, -2] })`);
  await page.screenshot({ path: `${outDir}/spawnhitch.png` });
  // PASS (critério explícito): em CADA criação medida, zero programas de shader novos, nenhum quadro lento
  // (> 100 ms) depois da criação, e o objeto ficou visível. Sem 'pass' o regresso marcava sem-pass.
  out.pass = [out.car1, out.car2, out.truck, out.prop].every(s => s && s.newPrograms === 0 && s.slow === 0 && s.postMax <= 100 && s.visibleAt != null);
  return out;
};
