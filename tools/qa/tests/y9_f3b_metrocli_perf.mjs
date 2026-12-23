// V9 (3.2g) — custo do metrô: a mesma cidade média com e sem metrô, nas mesmas câmeras (rua embaixo do viaduto,
// órbita sobre a estação, na plataforma, visão tática). Limites: desenhos +10%, JS +1,0 ms por quadro.
// Uso (em tools/qa): CITY=city GPU=1 node run.mjs http://localhost:3641 tests/y9_f3b_metrocli_perf.mjs out/y9_f3b_metrocli
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { run, makeCity } from './y9_f3b_metrocli_img.mjs';
import { writeFileSync } from 'node:fs';

export default async ({ page, base, outDir }) => {
  const city = process.env.CITY || 'city', out = { city, views: {} };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await run(page, `await window.__t.quality('${process.env.Q || 'media'}'); return true;`);
  const on = await makeCity(page, city);
  // câmeras saem da estação 1 do mapa com metrô e são repetidas no mapa sem
  const views = await run(page, `
    const e = stationE(1), F = e.params.floor, s = e.params.side;
    return {
      rua: [local(e, -22, 1.7, s * 9), local(e, 6, 5.5, 0)],
      orbita: [local(e, -28, 30, s * 30), local(e, 0, 3, 0)],
      plataforma: [local(e, -8, F + 1.75, s * 4.3), local(e, 4, F + 1, s * 0.8)],
      tatica: [local(e, 0, 58, s * 14), local(e, 0, 0, 0)],
      longe: [local(e, -90, 40, s * 60), local(e, 0, 3, 0)],
    };`);
  const measure = (only = null) => run(page, `
    const res = {};
    for (const [name, [a, b]] of Object.entries(${JSON.stringify(views)}).filter(([n]) => !${JSON.stringify(only)} || ${JSON.stringify(only)}.includes(n))) {
      cam(a, b);
      await wait(2500);
      const m = await window.__t.measure(150);
      res[name] = { calls: m.calls, tris: m.tris, cpu: m.cpu, gpu: m.gpu, frame: m.frame, programs: m.programs, modJs: app.metro?.stats?.fleets ? +app.metro.stats.ms.toFixed(3) : 0 };
    }
    return res;`, 300000);
  await run(page, `await freeze(1, 8); return true;`);
  out.on = await measure();
  // com os trens ANDANDO (a sombra do sol é refeita enquanto há trem perto)
  await run(page, `await app.socket.request('metro.ctl', { sceneId: st.viewSceneId, line: lineE().id, op: 'go' }); return true;`);
  const live = await measure(['rua', 'plataforma', 'orbita']);
  out.onStats = await run(page, `return app.metro.stats;`);
  // só a frota escondida: quanto dos desenhos é do trem
  out.fleetOff = await run(page, `
    cam(${JSON.stringify(views.plataforma[0])}, ${JSON.stringify(views.plataforma[1])}); await wait(1500);
    const a = (await window.__t.measure(60)).calls;
    const groups = app.engine.scene.children.filter(o => o.name === 'metro-frota');
    for (const g of groups) for (const m of g.children) m.layers.set(31);
    const b = (await window.__t.measure(60)).calls;
    for (const g of groups) for (const m of g.children) m.layers.set(0);
    return { plataforma: a - b };`);
  await makeCity(page, city, ', metro: false');
  out.off = await measure();
  for (const k of Object.keys(views)) {
    const a = out.on[k], b = out.off[k];
    out.views[k] = { calls: [b.calls, a.calls, +(100 * (a.calls / b.calls - 1)).toFixed(1)], tris: [b.tris, a.tris], cpuMs: [b.cpu, a.cpu, +(a.cpu - b.cpu).toFixed(2)], gpuMs: [b.gpu, a.gpu], modJs: a.modJs };
  }
  for (const [k, a] of Object.entries(live)) {
    const b = out.off[k];
    out.views[k + ' (andando)'] = { calls: [b.calls, a.calls, +(100 * (a.calls / b.calls - 1)).toFixed(1)], cpuMs: [b.cpu, a.cpu, +(a.cpu - b.cpu).toFixed(2)], gpuMs: [b.gpu, a.gpu], modJs: a.modJs };
  }
  out.pass = Object.values(out.views).every(v => v.calls[2] <= 10 && v.cpuMs[2] + v.modJs <= 1.0);
  writeFileSync(outDir + `/perf_${city}.json`, JSON.stringify(out, null, 1));
  return { on: on.stats, views: out.views, fleetOff: out.fleetOff, pass: out.pass };
};
