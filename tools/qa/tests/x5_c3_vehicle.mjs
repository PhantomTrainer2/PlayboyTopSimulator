// V8 C3 — veículo terrestre na água: o carro do motorista entra no lago escavado, afunda até o leito real em alguns segundos,
// o motor morre abaixo de ~1 m; respingo/ondas na entrada; carro estacionado dentro d'água afunda (servidor); ocupante sai nadando.
import { joinAsGM } from '../lib.mjs';
import { ev, mkScene, cam, sleep } from './x5_c3_lib.mjs';
import { useDnd, mkChar } from './x5_a2_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await useDnd(page);
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v; if (info !== undefined) out.checks[k + '_info'] = info; };
  out.scene = await mkScene(page, { carve: true });
  await ev(page, `const fx = window.vtt.water.fx; window.__spl = 0; window.__ring = 0; const o = fx.splash.bind(fx); fx.splash = (...a) => { window.__spl++; return o(...a); }; const r = fx.ring.bind(fx); fx.ring = (...a) => { window.__ring++; return r(...a); }; return 1;`);
  const car = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('prop', { name: 'Sedan do motorista', primitive: 'veh:sedan', position: [0, 0, -16], rotation: [0, 0, 0] })]);
    for (let i = 0; i < 80 && !app.vehicles.manager.metaOf(r.ids[0]); i++) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 1500)); return r.ids[0];`);
  const D = await mkChar(page, { name: 'Motorista', pos: [3, 0, -16], hp: 40 });
  await ev(page, `await window.vtt.vehicles.enter(${JSON.stringify(D.id)}, ${JSON.stringify(car)}, 0); await new Promise(r => setTimeout(r, 3500)); return 1;`);
  out.eng0 = await ev(page, `const e = window.vtt.store.entity(${JSON.stringify(car)}); return { engine: e.vehicle?.engine ?? null, y: e.position[1] };`);
  await cam(page, [8, 3, -9], [0, -1, -3]);
  // dirige para +z ATÉ entrar no lago (a margem fica em z ≈ −6), depois solta tudo
  out.run = await ev(page, `
    const app = window.vtt, V = app.vehicles, st = app.store, rt = V.manager.rt.get(${JSON.stringify(car)}), sim = rt.sim;
    const tv = app.scenes.viewsOf('terrain')[0]; const series = []; const t0 = Date.now(); let forced = true, tIn = null;
    while (Date.now() - t0 < 14000) {
      if (forced) { sim.vx = 0; sim.vz = 9; sim.speed = 9; sim.yaw = 0; if (sim.z > -3) { forced = false; tIn = Date.now() - t0; } }
      if ((Date.now() - t0) % 400 < 40 || series.length < 3) series.push({ t: Date.now() - t0, z: +sim.z.toFixed(2), y: +sim.y.toFixed(2), ty: +(tv.surfaceHeightAt(sim.x, sim.z) ?? 0).toFixed(2), sp: +sim.speed.toFixed(2), fl: !!rt.flooded, eng: st.entity(${JSON.stringify(car)}).vehicle?.engine ?? null });
      await new Promise(r => requestAnimationFrame(r));
    }
    return { tIn, series: series.filter((_, i) => i % 3 === 0), end: series[series.length - 1] };`, 60000);
  await page.screenshot({ path: `${outDir}/veh_sunk.png` });
  const end = out.run.end;
  ok('carro entrou no lago (z > −6)', end.z > -6, end);
  ok('afundou até o leito real do terreno (≤ 0,3 m acima dele)', end.y - end.ty <= 0.3 && end.y < -1.5, end);
  ok('motor morreu (flooded e vehicle.engine=false)', end.fl === true && end.eng === false, end);
  const ys = out.run.series.filter(s => s.z > -6).map(s => s.y);
  ok('afundou em alguns segundos (descida gradual, não instantânea)', new Set(ys).size >= 4 && ys[0] > ys[ys.length - 1] + 1, ys);
  out.fx = await ev(page, `return { spl: window.__spl, ring: window.__ring };`);
  ok('respingo e ondas na entrada', out.fx.spl >= 1 && out.fx.ring >= 2, out.fx);
  // ocupante sai: vira nadador
  await ev(page, `await window.vtt.vehicles.exit(${JSON.stringify(D.id)}); await new Promise(r => setTimeout(r, 6000)); return 1;`, 30000);
  out.exit = await ev(page, `const app = window.vtt; const e = app.store.entity(${JSON.stringify(D.id)}); return { pose: e.pose || null, y: +e.position[1].toFixed(2), swimming: app.water.isSwimming(e.id), vehicleId: e.vehicleId || null };`);
  ok('ocupante saiu e virou nadador', out.exit.vehicleId === null && (out.exit.pose === 'swim' || out.exit.swimming), out.exit);
  // carro estacionado dentro d'água (sem ocupantes): o servidor afunda e apaga o motor
  const car2 = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('prop', { name: 'Sedan estacionado', primitive: 'veh:sedan', position: [-3, 0, 3], rotation: [0, 1, 0], vehicle: { engine: true } })]);
    await new Promise(r => setTimeout(r, 4000)); return r.ids[0];`);
  out.car2 = await ev(page, `const app = window.vtt, e = app.store.entity(${JSON.stringify(car2)}), tv = app.scenes.viewsOf('terrain')[0]; return { y: +e.position[1].toFixed(2), ty: +tv.surfaceHeightAt(e.position[0], e.position[2]).toFixed(2), engine: e.vehicle?.engine ?? null };`);
  ok('carro parado na água afunda até o leito e o motor apaga (servidor)', Math.abs(out.car2.y - out.car2.ty) < 0.08 && out.car2.engine === false, out.car2);
  await cam(page, [6, 2, 8], [-2, -2.5, 1]);
  await page.screenshot({ path: `${outDir}/veh_parked.png` });
  out.errors = msgs.filter(m => !/favicon|WebGL|GPU stall/i.test(m)).slice(0, 8);
  out.pass = Object.entries(out.checks).filter(([k]) => !k.endsWith('_info')).every(([, v]) => v === true) && out.errors.length === 0;
  return out;
};
