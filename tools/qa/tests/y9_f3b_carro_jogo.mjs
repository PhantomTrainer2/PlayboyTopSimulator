// V9 (F3b/P1) no jogo: (a) colisão com um carro que ANDOU por veh.sync: o token em 3ª pessoa para nele e a vaga antiga
// fica livre; (b) hidrante quebrado continua desenhado depois de "Detonar" e "Incendiar (forçar)"; (c) F num carro do
// trânsito com motorista NPC tira o motorista e entra.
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
    const car = createEntity('prop', { name: 'CarroAndou', primitive: 'veh:sedan', position: [0, 0, 0], rotation: [0, 0, 0] });
    const jack = createEntity('prop', { name: 'CarroTransito', primitive: 'veh:hatch', position: [20, 0, 0], rotation: [0, 0, 0], vehicle: { traffic: true } });
    await st.createEntities([car, jack,
      createEntity('token', { name: 'Anda1', position: [-4, 0, 20], size: [0.8, 1.7] }),
      createEntity('token', { name: 'Anda2', position: [-4, 0, 0], size: [0.8, 1.7] }),
      createEntity('token', { name: 'Ladra', position: [21.9, 0, 0], size: [0.8, 1.7] }),
      createEntity('prop', { name: 'Cano', primitive: 'pack:hydrant-pipe', position: [-20, 0, 6], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'Hidra', primitive: 'pack:fire-hydrant', position: [-20, 0, 0], rotation: [0, 0, 0], collider: 'box' }),
    ]);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    for (let i = 0; i < 160 && !(app.vehicles.manager.metaOf(E('CarroAndou')) && app.vehicles.manager.metaOf(E('CarroTransito'))); i++) await new Promise(r => setTimeout(r, 250));
    const npc = createEntity('token', { name: 'MotoristaNPC', position: [20, 0, 0], npc: true, vehicleId: E('CarroTransito'), seat: 0, size: [0.8, 1.7] });
    await st.createEntities([npc]);
    return { car: E('CarroAndou'), jack: E('CarroTransito'), a1: E('Anda1'), a2: E('Anda2'), thief: E('Ladra'), npc: E('MotoristaNPC'), hyd: E('Hidra'), pipe: E('Cano'), sid: st.viewSceneId };`, 90000);
  await sleep(5000);
  await look(page, [0, 0, 10], { yaw: 90, dist: 18, height: 9 });

  const walk = (id, dx = 1, ms = 2500) => ev(page, `
    const app = window.vtt, THREE = await import('three');
    const v = app.scenes.view('${id}');
    app.cameras.setMode('follow', { view: v });
    await new Promise(r => setTimeout(r, 400));
    app.cameras.followMoveInput = () => new THREE.Vector3(${dx}, 0, 0);
    await new Promise(r => setTimeout(r, ${ms}));
    delete app.cameras.followMoveInput;
    await new Promise(r => setTimeout(r, 600));
    const p = v.displayPos.toArray();
    app.cameras.setMode('orbit');
    return p;`, 30000);
  await walk(ids.a1, -1, 300); // monta a grade de colisão com o carro ainda na origem
  // ------------------------------------------------------------ (a) o carro anda 20 m
  let ts = 1000;
  for (let i = 1; i <= 40; i++) { W.send('veh.sync', { sceneId: ids.sid, id: ids.car, p: [0, 0, i * 0.5], r: [0, 0, 0], s: 7, ts: (ts += 75) }); await sleep(75); }
  W.send('veh.sync', { sceneId: ids.sid, id: ids.car, p: [0, 0, 20], r: [0, 0, 0], s: 0, ts: (ts += 75) });
  await sleep(1500);
  const carPos = await ev(page, `return window.vtt.scenes.view('${ids.car}').root.position.toArray();`);
  const w1 = await walk(ids.a1);
  ck('token andando para no carro que foi movido (~1,2 m do centro)', Math.abs(carPos[2] - 20) < 0.5 && w1[0] < -0.95 && w1[0] > -1.6, { carPos, parou: w1 });
  await look(page, [0, 0, 20], { yaw: 25, dist: 6, height: 2.5 });
  await page.screenshot({ path: outDir + '/colisao.png' });
  const w2 = await walk(ids.a2);
  ck('a vaga antiga fica livre', w2[0] > 2, w2);

  // ------------------------------------------------------------ (b) hidrante quebrado
  await W.req('destr.damage', { sceneId: ids.sid, id: ids.hyd, amount: 100000 });
  await sleep(2000);
  await W.req('destr.explode', { sceneId: ids.sid, id: ids.hyd });
  await W.req('destr.ignite', { sceneId: ids.sid, id: ids.hyd, force: true });
  await sleep(2500);
  out.hyd = await ev(page, `const app = window.vtt, e = app.store.entity('${ids.hyd}'), v = app.scenes.view('${ids.hyd}'); return { wreck: e?.wreck?.s ?? null, loose: !!e?.hydrant?.loose, burn: !!e?.burn, root: v?.root.visible, body: v?.content?.visible, pipe: !!v?.root.children.some(c => c !== v.content && c.userData.part && c.visible), owns: app.firewater?.ownsLook?.(e) };`);
  // o corpo arrancado fica escondido de propósito (firewater/render.js); o que tem de continuar na tela é o cano rasgado
  ck('hidrante quebrado continua desenhado depois de Detonar/Incendiar (forçar)', out.hyd.wreck === 'broken' && !out.hyd.burn && out.hyd.root && out.hyd.pipe && out.hyd.owns === true, out.hyd);
  await look(page, [-20, 0, 0], { yaw: 30, dist: 4.5, height: 2 });
  await page.screenshot({ path: outDir + '/hidrante-quebrado.png' });

  // o cano que fica no lugar de um hidrante levado (pack:hydrant-pipe)
  await W.req('destr.explode', { sceneId: ids.sid, id: ids.pipe });
  await W.req('destr.ignite', { sceneId: ids.sid, id: ids.pipe, force: true });
  await sleep(2500);
  out.pipe = await ev(page, `const app = window.vtt, e = app.store.entity('${ids.pipe}'), v = app.scenes.view('${ids.pipe}'); return { exists: !!e, wreck: e?.wreck?.s ?? null, burn: !!e?.burn, root: !!v?.root.visible, body: !!v?.content?.visible };`);
  ck('cano do hidrante não some nem vira destroço com Detonar/Incendiar (forçar)', out.pipe.exists && !out.pipe.wreck && !out.pipe.burn && out.pipe.root && out.pipe.body, out.pipe);
  await look(page, [-20, 0, 6], { yaw: 30, dist: 4, height: 2 });
  await page.screenshot({ path: outDir + '/cano.png' });

  // ------------------------------------------------------------ (c) F no carro do trânsito
  await look(page, [20, 0, 0], { yaw: 90, dist: 9, height: 3 });
  out.jack = await ev(page, `
    const app = window.vtt, st = app.store;
    let res, err = null;
    try { res = await app.vehicles.enter('${ids.thief}', '${ids.jack}'); } catch (e) { err = String(e.message || e); }
    await new Promise(r => setTimeout(r, 3000));
    const t = st.entity('${ids.thief}'), n = st.entity('${ids.npc}'), c = st.entity('${ids.jack}');
    return { res: res?.result ?? null, err, thief: [t.vehicleId || null, t.seat ?? null], npc: [n.vehicleId || null, n.position], driverCid: c.vehicle?.driverCid ?? null };`, 30000);
  ck('F num carro do trânsito: o NPC sai e o meu token assume o volante', out.jack.thief[0] === ids.jack && out.jack.thief[1] === 0 && !out.jack.npc[0], out.jack);
  await page.screenshot({ path: outDir + '/roubo.png' });

  out.errors = msgs.filter(m => /pageerror|\[error\]|\[update\]|\[veículos\]/.test(m)).slice(0, 10);
  ck('sem erros de página', !out.errors.length, out.errors);
  await W.close();
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
