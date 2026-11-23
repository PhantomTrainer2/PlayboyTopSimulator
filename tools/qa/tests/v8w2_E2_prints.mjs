// V8 pacote E2: prints da visão do motor (moto de lado, caminhão, lancha com leme girado, avião).
// Prints: v8w2E2-{moto,truck,boat,boat-steer,plane}.png. Não tem critério de pass: a checagem é visual + números.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep } from './v5d_lib.mjs';

export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const list = [['Moto', 'veh:motorcycle', [-6, 0, 0]], ['Caminhao', 'veh:truck', [9, 0, 0]], ['Aviao', 'veh:plane', [0, 0, 14]], ['Lancha', 'veh:speedboat', [-14, 0, 0]]];
    await st.createEntities(list.map(([name, primitive, position]) => createEntity('prop', { name, primitive, position, rotation: [0, 0, 0] })));
    await new Promise(r => setTimeout(r, 2000));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const ids = { Moto: E('Moto'), Caminhao: E('Caminhao'), Aviao: E('Aviao'), Lancha: E('Lancha') };
    for (let i = 0; i < 160 && !Object.values(ids).every(id => app.vehicles.manager.metaOf(id)); i++) await new Promise(r => setTimeout(r, 250));
    return ids;`, 120000);
  const shot = async (name, id) => {
    await ev(page, `const app = window.vtt; await app.vehicles.inspectEngine(${JSON.stringify(id)}); return 1;`, 60000).catch(() => 0);
    await sleep(3000);
    await page.screenshot({ path: `${outDir}/${name}.png` });
    const info = await ev(page, `
      const app = window.vtt, mgr = app.vehicles.manager, id = ${JSON.stringify(id)}, rt = mgr.rt.get(id), c = app.cameras;
      const m = rt?.engMesh; return { cam: c.camera.position.toArray().map(v => +v.toFixed(2)), target: c.controls.target.toArray().map(v => +v.toFixed(2)),
        engRotY: m ? +m.rotation.y.toFixed(3) : null, engPos: m ? m.position.toArray().map(v => +v.toFixed(3)) : null, steer: rt?.steer ?? null };`, 30000);
    await ev(page, `window.vtt.vehicles.engineView.close(); return 1;`, 30000).catch(() => 0);
    await sleep(1500);
    return info;
  };
  const out = {};
  out.moto = await shot('v8w2E2-moto', ids.Moto);
  out.truck = await shot('v8w2E2-truck', ids.Caminhao);
  out.plane = await shot('v8w2E2-plane', ids.Aviao);
  out.boat = await shot('v8w2E2-boat', ids.Lancha);
  // lancha com leme girado: força o ângulo do leme no estado do veículo (o quadro seguinte usa rt.steer)
  await ev(page, `window.vtt.__e2steer = ${JSON.stringify(ids.Lancha)}; const rt = window.vtt.vehicles.manager.rt.get(window.vtt.__e2steer); rt.steer = 0.9; return 1;`, 30000);
  out.boatSteer = await shot('v8w2E2-boat-steer', ids.Lancha);
  return out;
};
