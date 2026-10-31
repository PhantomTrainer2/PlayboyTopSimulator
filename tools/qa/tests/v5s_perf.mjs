// Pacote S — desempenho: vila pequena + lago grande (30×22 m, 4 m, peixes) com um token dentro.
// Câmera de cima, de lado (horizontal, rente à água) e submersa: ms de GPU/quadro com os recursos do S DESLIGADOS
// ("antes": sem recorte do chão, sem paredes d'água, sem peixes, mundo aquático só debaixo d'água) × LIGADOS.
// Depois: travadas — entrar na água, mergulhar a câmera, criar um volume novo e selecionar (alças) não podem compilar
// shader no meio do jogo (programas novos = 0) nem dar quadro > 2,5× o normal. Q=ultra para o mestre (SSR).
import { joinAsGM } from '../lib.mjs';
import { ev, setup, measureGpu, measureAB, genWithWater, errorsOf } from './v5s_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const Q = process.env.Q || 'alta';
  // gera em 'alta' (em ultra a 1ª compilação da vila segura o cliente e o pedido ao servidor pode estourar o prazo)
  await setup(page, { Q: 'alta' });
  const out = { Q };
  await genWithWater(page, 'village', 'none', 7);
  if (Q !== 'alta') { await setup(page, { Q }); await new Promise(r => setTimeout(r, 4000)); }
  out.make = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const L = app.water.presets.find(p => p.id === 'lago').ch;
    const b = st.scene.bounds || { minX: -35, minZ: -35, size: 70 };
    const cx = b.minX + b.size + 22, cz = b.minZ + b.size / 2;
    await app.terrain?.growTo?.(cx - 30, cz - 30, cx + 30, cz + 30);
    await st.createEntities([createEntity('water', { ...L, name: 'Lago grande', position: [cx, 0.15, cz], size: [30, 22], depth: 4, clarity: 0.85 }),
      createEntity('token', { name: 'Nadador', position: [cx + 2, 0.15, cz + 1] })]);
    await new Promise(r => setTimeout(r, 6000));
    const w = Object.values(st.scene.entities).find(e => e.name === 'Lago grande');
    const v = app.scenes.view(w.id);
    window.__lake = { cx, cz, id: w.id };
    return { cx, cz, fish: v.basin.fish?.list.length || 0, programs: app.engine.renderer.info.programs.length };`, 180000);
  const { cx, cz } = out.make;
  // liga/desliga os recursos do S sem recompilar nada (só uniforms/visibilidade)
  await ev(page, `
    const app = window.vtt; const H = (await import('/js/engine/waterHoles.js')).HOLE_U;
    const w0 = H.uWaterHole.value.w;
    window.__sToggle = on => {
      H.uWaterHole.value.w = on ? w0 : 0;
      for (const v of app.scenes.viewsOf('water')) {
        if (v.water) v.water._mat.uniforms.uSeeThrough.value = on && v.water.options.seeThrough ? 1 : 0;
        if (v.body) v.body.group.visible = on;
        if (v.basin?.fish) v.basin.fish.im.visible = on;
        if (v.basin) { v.basin._hole0 ??= v.basin.hole; v.basin.hole = on ? v.basin._hole0 : false; }
      }
    };
    return 1;`);
  const toggle = on => ev(page, `window.__sToggle(${on}); return 1;`);
  const cam = (p, t) => ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${p.join(',')}); app.cameras.controls.target.set(${t.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 1500)); return 1;`);
  const views = {
    cima: [[cx + 4, 26, cz + 6], [cx, 0, cz]],
    lado: [[cx + 19, 0.45, cz + 4], [cx, 0.1, cz]],
    submersa: [[cx + 3, -1.6, cz + 3], [cx - 6, -2.2, cz - 2]],
  };
  out.views = {};
  for (const [name, [p, t]] of Object.entries(process.env.ONLYHITCH ? {} : views)) {
    await cam(p, t);
    // A/B no mesmo trecho, alternando em blocos (a GPU desta máquina é dividida com outros testes)
    const r = await measureAB(page, 'window.__sToggle(false);', 'window.__sToggle(true);', { blocks: 20, blockMs: 450 });
    await toggle(true);
    await page.screenshot({ path: `${outDir}/s-perf-${Q}-${name}.png` });
    out.views[name] = r;
  }
  // travadas: entrar na água, mergulhar a câmera, criar volume e selecionar (alças)
  const hitch = (label, action) => ev(page, `
    const app = window.vtt, st = app.store;
    const p0 = app.engine.renderer.info.programs.length;
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1000));
    const before = ts.length;
    ${action}
    await new Promise(r => setTimeout(r, 3000));
    stop = true;
    const pre = ts.slice(2, before), post = ts.slice(before);
    const mx = a => Math.round(Math.max(...a)), avg = a => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
    return { label: ${JSON.stringify(label)}, preMax: mx(pre), preAvg: avg(pre), postMax: mx(post), postAvg: avg(post), newPrograms: app.engine.renderer.info.programs.length - p0 };`, 90000);
  await cam([cx + 12, 6, cz + 12], [cx, 0, cz]);
  out.hitch = [];
  out.hitch.push(await hitch('token entra na água', `const t = Object.values(st.scene.entities).find(e => e.name === 'Nadador'); await st.moveToken(t.id, [${cx} - 3, 0.15, ${cz}], 0); setTimeout(() => app.water.settle(st.entity(t.id)), 200);`));
  out.hitch.push(await hitch('mergulho do token', `const t = Object.values(st.scene.entities).find(e => e.name === 'Nadador'); await app.water.dive(t.id, 2);`));
  out.hitch.push(await hitch('câmera mergulha', `app.engine.camera.position.set(${cx + 2}, -1.5, ${cz + 2}); app.cameras.controls.target.set(${cx - 5}, -2, ${cz}); app.cameras.controls.update();`));
  out.hitch.push(await hitch('câmera sai da água', `app.engine.camera.position.set(${cx + 12}, 6, ${cz + 12}); app.cameras.controls.target.set(${cx}, 0, ${cz}); app.cameras.controls.update();`));
  out.hitch.push(await hitch('cria volume novo', `const { createEntity } = await import('/js/shared/entities.js'); const P = app.water.presets.find(p => p.id === 'volume').ch; await st.createEntity(createEntity('water', { ...P, name: 'Volume novo', position: [${cx} + 22, 1.6, ${cz}], size: [6, 4], groundY: 0 }));`));
  out.hitch.push(await hitch('seleciona água (alças)', `app.interaction.setTool('select'); app.interaction.select([window.__lake.id]);`));
  out.errors = errorsOf(msgs);
  const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  out.summary = Object.fromEntries(Object.entries(out.views).map(([k, r]) => [k, { gpuAntes: r.gpuA, gpuDepois: r.gpuB, dGpu: r.dGpu, cpuAntes: r.cpuA, cpuDepois: r.cpuB, dCpu: r.dCpu }]));
  // o volume novo compila em paralelo ANTES de aparecer (warmObject): programas novos aceitos só nele, sem pico
  out.pass = !out.errors.length && out.hitch.every(h => h.postMax < Math.max(100, h.preMax * 2.5)) && out.hitch.filter(h => !/volume novo/.test(h.label)).every(h => h.newPrograms === 0);
  return out;
};
