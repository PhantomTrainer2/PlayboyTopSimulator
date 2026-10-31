// V5-Q2 (item 78): caminhão de bombeiros (sirene/giroflex) dirigido pela jogadora até um incêndio de grama; a 2ª
// jogadora pega a mangueira do carretel, mira e abre o jato → as células do fogo apagam e o tanque esvazia; acopla a
// mangueira num hidrante (água sem fim), liga o caminhão ao hidrante (tanque enche); hidrante quebrado jorra e a água
// se espalha (grade do Q1), o mestre fecha o registro; mangueira esticada demais escapa; jogadora recusada nas ações
// do mestre. Prints: q2-truck-*, q2-jet-*, q2-hydrant-*.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, look, q2Scene, tryReq, waitFor, ent, wfState, fwCfg } from './v5q2_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  const roomId = await joinAsGM(page, base);
  const J = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  const P = J.page;
  const uid = await ev(P, `return window.vtt.store.user.id;`);
  const id = await q2Scene(page, {
    terrain: true, lake: null,
    props: [
      { name: 'Hidrante A', prim: 'pack:fire-hydrant', at: [7, 0, 2] }, { name: 'Hidrante B', prim: 'pack:fire-hydrant', at: [-22, 0, -12] },
      { name: 'Caminhão QA', prim: 'veh:firetruck', at: [0, 0, -16], extra: { noCompanions: true } },
    ],
    tokens: [{ name: 'Bia', sex: 'f', at: [2.2, 0, -16], owner: uid }, { name: 'Caio', sex: 'm', at: [-2.5, 0, -19], owner: uid }],
  });
  out.ids = id;
  await fwCfg(page, { jetFlow: 40 });
  await sleep(16000);
  const meta = await ev(page, `const m = window.vtt.vehicles.manager.metaOf('${id['Caminhão QA']}'); return m ? { siren: m.siren, sirenSound: m.sirenSound, seats: m.seats.length, fire: !!m.fire, size: m.size } : null;`);
  S.truck = { meta, ok: !!meta?.fire && meta.siren && meta.seats >= 4 };
  await look(page, [0, 1.2, -16], { yaw: 35, dist: 12, height: 3.5, wait: 1500 });
  await page.screenshot({ path: `${outDir}/q2-truck-model.png` });
  await look(page, [0, 1.2, -16], { yaw: 200, dist: 9, height: 2.5, wait: 800 });
  await page.screenshot({ path: `${outDir}/q2-truck-rear.png` });

  // 1) incêndio de grama à frente (z ≈ 15)
  await ev(page, `await window.vtt.socket.request('wildfire.ignite', { sceneId: window.vtt.store.viewSceneId, x: 0, z: 26, r: 3 }); return true;`);
  await sleep(4000);
  S.fireStart = await wfState(page, 0, 26, 10);

  // 2) a jogadora entra, liga o motor e a sirene e dirige (tecla W) até perto do fogo
  const ent0 = await ev(P, `const app = window.vtt; try { await app.vehicles.enter('${id.Bia}', '${id['Caminhão QA']}', 0); return 'ok'; } catch (e) { return String(e.message || e); }`);
  await sleep(2500);
  await ev(P, `const app = window.vtt; app.interaction.select(['${id.Bia}']); app.cameras.setMode('follow', { view: app.scenes.view('${id.Bia}') }); return true;`);
  await ev(P, `const st = window.vtt.store; if (!window.vtt.vehicles.manager.engineOn(st.entity('${id['Caminhão QA']}'), window.vtt.vehicles.manager.metaOf('${id['Caminhão QA']}'))) await st.interact('${id['Caminhão QA']}', 'engine').catch(() => {}); await st.interact('${id['Caminhão QA']}', 'siren', 'wail').catch(() => {}); return true;`);
  await sleep(1500);
  const p0 = await ent(page, id['Caminhão QA'], 'e => e.position');
  await P.bringToFront();
  await ev(P, `const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view('${id.Bia}') }); return true;`); // sem clique: clicar no mapa tira a câmera do motorista
  await P.keyboard.down('KeyW'); await sleep(3200); await P.keyboard.up('KeyW');
  await P.keyboard.down('KeyS'); await sleep(1500); await P.keyboard.up('KeyS');
  await sleep(1500);
  const p1 = await ent(page, id['Caminhão QA'], 'e => e.position');
  const siren = await ent(page, id['Caminhão QA'], 'e => !!e.vehicle?.siren');
  const sirenSpot = await ev(page, `return [...(window.vtt.audio._spotStates?.keys?.() || [])].some(k => k.startsWith('fwsir-'));`);
  const lamps = await ev(page, `const v = window.vtt.scenes.view('${id['Caminhão QA']}'); let red1 = 0; v?.content?.traverse(o => { if (o.isMesh && o.material?.userData?.vehKey === 'lampred1') red1++; }); return red1;`);
  let moved = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
  out.drive = { enter: ent0, p0, p1, moved: +moved.toFixed(1), siren, sirenSpot, lamps };
  await look(page, p1, { yaw: 20, dist: 13, height: 4, wait: 600 });
  await page.screenshot({ path: `${outDir}/q2-truck-siren.png` });
  if (moved < 5) { // sem física no headless: o mestre leva o caminhão (registrado no resultado)
    await ev(page, `await window.vtt.store.updateEntity('${id['Caminhão QA']}', { position: [0, 0, 0] }); return true;`);
    await sleep(1500);
  }
  S.drive = { ok: siren && sirenSpot && lamps >= 2 && ent0 === 'ok', drove: moved >= 5 };
  await ev(P, `await window.vtt.vehicles.exit('${id.Bia}'); return true;`);
  await sleep(2500);
  const truckPos = await ent(page, id['Caminhão QA'], 'e => e.position');

  // 3) Caio pega a mangueira do carretel, mira no fogo e abre o jato
  await ev(page, `await window.vtt.store.updateEntity('${id.Caio}', { position: [${truckPos[0] + 1.5}, 0, ${truckPos[2] - 5.4}] }); return true;`);
  await sleep(1200);
  const take = await ev(P, `const app = window.vtt; await app.firewater.takeHose(app.store.entity('${id.Caio}'), app.store.entity('${id['Caminhão QA']}')); return app.store.entity('${id.Caio}').nozzle;`);
  // anda para a frente do caminhão (a mangueira vem junto)
  await ev(P, `const app = window.vtt; await app.store.moveToken('${id.Caio}', [${truckPos[0] + 2.5}, 0, ${truckPos[2] + 4}], Math.PI / 2); return true;`);
  await sleep(4000);
  const tank0 = await ent(page, id['Caminhão QA'], 'e => e.ftruck?.water ?? null');
  // fogo novo à frente do caminhão e um igual longe (controle, sem água)
  await ev(page, `const r = (x, z) => window.vtt.socket.request('wildfire.ignite', { sceneId: window.vtt.store.viewSceneId, x, z, r: 2.2 }); await r(0, 12); await r(-24, -26); return true;`);
  await sleep(2500);
  const st0 = (await ev(page, `return (await window.vtt.socket.request('fw.state', {})).stats;`));
  const aims = [[0, 0, 11], [-2, 0, 12.5], [2, 0, 12.5], [0, 0, 14]];
  const before = await wfState(page, 0, 12, 6);
  await ev(P, `const app = window.vtt; await app.firewater.aimAt(app.store.entity('${id.Caio}'), ${JSON.stringify(aims[0])}, true); return true;`);
  await sleep(700);
  await look(page, [truckPos[0] + 2, 1, truckPos[2] + 9], { yaw: 75, dist: 12, height: 4, wait: 400 });
  await page.screenshot({ path: `${outDir}/q2-jet-truck.png` });
  for (const a of aims) { await ev(P, `const app = window.vtt; await app.firewater.aimAt(app.store.entity('${id.Caio}'), ${JSON.stringify(a)}, true); return true;`); await sleep(3000); }
  const after = await wfState(page, 0, 12, 6), control = await wfState(page, -24, -26, 6);
  const st1 = (await ev(page, `return (await window.vtt.socket.request('fw.state', {})).stats;`));
  const tank1 = await ent(page, id['Caminhão QA'], 'e => e.ftruck?.water ?? null');
  await P.screenshot({ path: `${outDir}/q2-jet-player.png` });
  S.jetTruck = { take, before, after, control, quenched: st1.cells - st0.cells, tank: [tank0, tank1], ok: !!take?.src && st1.cells - st0.cells >= 10 && after.burnt < control.burnt && after.burning <= control.burning && (tank1 ?? 3000) < (tank0 ?? 3000) };
  await ev(P, `const app = window.vtt; await app.firewater.jet(app.store.entity('${id.Caio}'), false); return true;`);

  // 4) acopla a mangueira no hidrante A (água sem fim) e liga o caminhão nele (tanque enche)
  const att = await ev(P, `const app = window.vtt; await app.firewater.attachHose(app.store.entity('${id.Caio}'), app.store.entity('${id['Hidrante A']}')); return { nz: app.store.entity('${id.Caio}').nozzle, hyd: app.store.entity('${id['Hidrante A']}').hydrant };`);
  await sleep(600);
  await ev(P, `const app = window.vtt; await app.firewater.aimAt(app.store.entity('${id.Caio}'), [5, 0, 13], true); return true;`);
  const tankA = await ent(page, id['Caminhão QA'], 'e => e.ftruck?.water ?? null');
  await sleep(2500);
  const tankB = await ent(page, id['Caminhão QA'], 'e => e.ftruck?.water ?? null');
  await look(page, [6, 1, 6], { yaw: 120, dist: 11, height: 4, wait: 400 });
  await page.screenshot({ path: `${outDir}/q2-hydrant-hose.png` });
  const lk = await ev(P, `const app = window.vtt; await app.firewater.link(app.store.entity('${id['Caminhão QA']}'), app.store.entity('${id['Hidrante A']}')); return app.store.entity('${id['Caminhão QA']}').ftruck;`);
  await sleep(3500);
  const tankC = await ent(page, id['Caminhão QA'], 'e => e.ftruck?.water ?? null');
  await page.screenshot({ path: `${outDir}/q2-hydrant-link.png` });
  S.hydrantHose = { att, tank: [tankA, tankB, tankC], link: lk, ok: att?.nz?.src === id['Hidrante A'] && !!att?.hyd?.hose && tankB === tankA && lk?.link === id['Hidrante A'] && tankC > tankB };
  await ev(P, `const app = window.vtt; await app.firewater.jet(app.store.entity('${id.Caio}'), false); return true;`);

  // 5) hidrante B quebrado: jorra e a água se espalha; o mestre fecha o registro geral
  await ev(page, `await window.vtt.socket.request('destr.damage', { sceneId: window.vtt.store.viewSceneId, id: '${id['Hidrante B']}', amount: 9999 }); return true;`);
  await waitFor(page, `return !!window.vtt.store.entity('${id['Hidrante B']}').wreck;`, 6000);
  await sleep(9000);
  const flood = await ev(page, `const L = Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'filth'); const f = L?.floods?.['${id['Hidrante B']}']; return f ? { a: f.a, w: f.w, h: f.h } : null;`);
  await look(page, [-22, 0.5, -12], { yaw: 40, dist: 9, height: 3.5, wait: 900 });
  await page.screenshot({ path: `${outDir}/q2-hydrant-broken.png` });
  await tryReq(page, 'fw.hydrant', { id: id['Hidrante B'], op: 'shut' });
  await sleep(2500);
  const fl2 = await ev(page, `const L = Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'filth'); return L?.floods?.['${id['Hidrante B']}']?.a ?? 0;`);
  await sleep(3000);
  const fl3 = await ev(page, `const L = Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'filth'); return L?.floods?.['${id['Hidrante B']}']?.a ?? 0;`);
  S.broken = { flood, afterShut: [fl2, fl3], ok: (flood?.a || 0) >= 5 && fl3 <= fl2 };
  // registro aberto pela jogadora no hidrante A (vazamento de propósito) e fechado
  const open = await tryReq(P, 'fw.hydrant', { id: id['Hidrante A'], op: 'open', tokenId: id.Caio });

  // 6) mangueira esticada demais escapa
  await ev(page, `await window.vtt.store.updateEntity('${id.Caio}', { position: [40, 0, 30] }); return true;`);
  await sleep(2000);
  const dropped = !(await ent(page, id.Caio, 'e => e.nozzle'));
  S.stretch = { dropped, open, ok: dropped };

  // 7) segurança
  const r1 = await tryReq(P, 'fw.truck', { id: id['Caminhão QA'], water: 0 });
  const r2 = await tryReq(P, 'fw.hydrant', { id: id['Hidrante B'], op: 'repair' });
  const r3 = await tryReq(P, 'entity.update', { id: id.Bia, changes: { nozzle: { src: id['Hidrante A'], on: true } } });
  S.refused = { r1, r2, r3, ok: !r1.ok && !r2.ok && !r3.ok };
  out.pass = Object.values(S).every(s => s.ok !== false);
  await J.ctx.close();
  return out;
};
