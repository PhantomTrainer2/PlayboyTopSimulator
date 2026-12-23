// V9 (3.2f) no jogo — colisão com carro EM MOVIMENTO: o token já está andando em 3ª pessoa quando o carro (veh.sync) entra
// no caminho dele; a grade de colisão nasceu com o carro longe e ninguém troca a lista de segmentos no meio do passo.
import { joinAsGM } from '../lib.mjs';
import { ev, look } from './v5d_lib.mjs';
import { connect, sleep } from './y9_f3b_p1_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ck = (k, ok, extra) => { out.checks[k] = !!ok; if (extra !== undefined) out[k] = extra; };
  const port = +new URL(base).port;
  const room = await joinAsGM(page, base);
  const W = await connect(port, room, { gm: true, name: 'Motor QA' });
  const ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([
      createEntity('prop', { name: 'CarroVem', primitive: 'veh:sedan', position: [0, 0, 0], rotation: [0, 0, 0] }),
      createEntity('token', { name: 'Anda', position: [-12, 0, 20], size: [0.8, 1.7] }),
    ]);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    for (let i = 0; i < 160 && !app.vehicles.manager.metaOf(E('CarroVem')); i++) await new Promise(r => setTimeout(r, 250));
    return { car: E('CarroVem'), tok: E('Anda'), sid: st.viewSceneId };`, 90000);
  await sleep(5000);
  await ev(page, `const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view('${ids.tok}') }); await new Promise(r => setTimeout(r, 600)); return 1;`);
  const walking = ev(page, `
    const app = window.vtt, THREE = await import('three');
    const v = app.scenes.view('${ids.tok}'), car = app.scenes.view('${ids.car}'), trail = [];
    app.cameras.followMoveInput = () => new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < 55; i++) { await new Promise(r => setTimeout(r, 100)); trail.push([+v.displayPos.x.toFixed(2), +car.root.position.z.toFixed(1)]); }
    delete app.cameras.followMoveInput;
    await new Promise(r => setTimeout(r, 500));
    return { x: v.displayPos.x, z: v.displayPos.z, carZ: car.root.position.z, trail: trail.filter((_, i) => i % 6 === 0) };`, 30000);
  await sleep(150);
  let ts = 1000;
  for (let i = 1; i <= 40; i++) { W.send('veh.sync', { sceneId: ids.sid, id: ids.car, p: [0, 0, i * 0.5], r: [0, 0, 0], s: 7, ts: (ts += 75) }); await sleep(75); }
  W.send('veh.sync', { sceneId: ids.sid, id: ids.car, p: [0, 0, 20], r: [0, 0, 0], s: 0, ts: (ts += 75) });
  out.walk = await walking;
  ck('o carro chegou antes de o token alcançá-lo', Math.abs(out.walk.carZ - 20) < 0.5, out.walk);
  ck('o token para no carro que entrou no caminho (~1,2 m do centro)', out.walk.x < -0.95 && out.walk.x > -1.6, out.walk);
  await ev(page, `window.vtt.cameras.setMode('orbit'); return 1;`);
  await look(page, [0, 0, 20], { yaw: 25, dist: 6, height: 2.5 });
  await page.screenshot({ path: outDir + '/movendo.png' });
  out.errors = msgs.filter(m => /pageerror|\[error\]|\[update\]|\[veículos\]|\[movimento\]/.test(m)).slice(0, 8);
  ck('sem erros de página', !out.errors.length, out.errors);
  await W.close();
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
