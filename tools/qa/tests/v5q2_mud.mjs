// V5-Q2 (item 85): chuva sobre grama/terra → manchas de barro no chão; a jogadora corre na trilha de terra → pés e
// canelas sujos (uniform do token) + respingos + 🧼 sujeira sobe; NPC deitado no barro (anfitrião do mestre avisa) →
// corpo inteiro sujo; escorregar correndo (chance 100%) → tombo e corpo sujo; chuveiro e lago limpam; sem chuva o
// servidor recusa o aviso. Prints q2-mud-*.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, look, q2Scene, tryReq, waitFor, ent, fwCfg } from './v5q2_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  const roomId = await joinAsGM(page, base);
  const J = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  const P = J.page;
  const uid = await ev(P, `return window.vtt.store.user.id;`);
  const id = await q2Scene(page, {
    terrain: true, lake: [-16, 0, -14, 9, 8],
    props: [{ name: 'Chuveiro QA', prim: 'pack:shower', at: [14, 0, -10] }],
    tokens: [{ name: 'Bia', sex: 'f', at: [-12, 0, 8], owner: uid, facing: 0 }, { name: 'Zé', sex: 'm', at: [-6, 0, 8.4] }],
  });
  out.ids = id;
  await ev(page, `await window.vtt.socket.request('needs.set', { sceneId: window.vtt.store.viewSceneId, tokenIds: ['${id.Bia}', '${id['Zé']}'], values: { dirt: 5 }, quiet: true }); return true;`);
  // sem chuva: o aviso de barro é recusado
  const dry = await tryReq(P, 'fw.mud', { tokenId: id.Bia, k: 'run', s: 1, dt: 1 });
  S.dryRefused = { dry, ok: dry.ok && dry.r?.ok === false };
  // chuva forte há 10 min (chão encharcado)
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { weather: { type: 'rain', intensity: 0.6, wind: [0.2, 0], wetGround: { enabled: true, startedAt: Date.now() - 600000 } } }); return true;`);
  await sleep(16000);
  const lvl = await ev(page, `const R = window.vtt.firewater.render; return { level: +R.mudLevel().toFixed(2), patches: R.patches.count, visible: R.patches.visible, wet: +(window.vtt.groundCover.wetAmount || 0).toFixed(2) };`);
  await look(page, [-8, 0, 8], { yaw: 160, dist: 11, height: 5, wait: 1500 });
  await page.screenshot({ path: `${outDir}/q2-mud-ground.png` });
  S.ground = { lvl, ok: lvl.level > 0.5 && lvl.patches > 5 };

  // 1) a jogadora corre pela trilha de terra
  const m0 = await ent(page, id.Bia, 'e => ({ mud: e.mud || null, dirt: e.needs?.dirt })');
  const sp0 = await ev(page, `return window.vtt.firewater.mud.stats.splashes;`);
  await ev(P, `const st = window.vtt.store; await st.updateEntity('${id.Bia}', { gait: 'run' }); await st.moveToken('${id.Bia}', [12, 0, 8], 0); return true;`);
  await sleep(1300);
  const bp = await ent(page, id.Bia, 'e => e.position');
  await look(page, [bp[0] + 2, 0, 8], { yaw: 70, dist: 5, height: 1.4, wait: 150 });
  await page.screenshot({ path: `${outDir}/q2-mud-run.png` });
  await sleep(700);
  const bpb = await ent(page, id.Bia, 'e => e.position');
  await look(page, [bpb[0] + 1.5, 0, 8], { yaw: 80, dist: 4, height: 1.0, wait: 100 });
  await page.screenshot({ path: `${outDir}/q2-mud-run2.png` });
  await sleep(4200);
  await ev(P, `const st = window.vtt.store; await st.moveToken('${id.Bia}', [-10, 0, 8.2], Math.PI); return true;`);
  await sleep(6000);
  await ev(P, `await window.vtt.store.updateEntity('${id.Bia}', { gait: 'walk' }); return true;`);
  await sleep(2500);
  const m1 = await ent(page, id.Bia, 'e => ({ mud: e.mud || null, dirt: e.needs?.dirt })');
  const u1 = await ev(page, `const s = window.vtt.scenes.view('${id.Bia}')._md; return s ? [+s.U.value.x.toFixed(2), +s.U.value.y.toFixed(2)] : null;`);
  const bp2 = await ent(page, id.Bia, 'e => e.position');
  await look(page, [bp2[0], 0.1, bp2[2]], { yaw: 15, dist: 2.6, height: 0.6, wait: 1200 });
  await page.screenshot({ path: `${outDir}/q2-mud-feet.png` });
  const sp1 = await ev(page, `return window.vtt.firewater.mud.stats.splashes;`);
  S.run = { m0, m1, uniform: u1, splashes: sp1 - sp0, ok: sp1 > sp0 && (m1.mud?.f || 0) >= 0.3 && (m1.dirt || 0) > (m0.dirt || 0) + 1 && u1?.[0] >= 0.3 };

  // 2) NPC deitado no barro (o anfitrião do mestre avisa): corpo inteiro
  await ev(page, `await window.vtt.store.updateEntity('${id['Zé']}', { pose: 'lie' }); return true;`);
  await sleep(9000);
  const z1 = await ent(page, id['Zé'], 'e => e.mud || null');
  await look(page, [-6, 0.2, 8.4], { yaw: 30, dist: 3.2, height: 1.2, wait: 600 });
  await page.screenshot({ path: `${outDir}/q2-mud-lie.png` });
  await ev(page, `await window.vtt.store.updateEntity('${id['Zé']}', { pose: null }); return true;`);
  await sleep(2500);
  await look(page, [-6, 0.6, 8.4], { yaw: 20, dist: 3.4, height: 0.9, wait: 600 });
  await page.screenshot({ path: `${outDir}/q2-mud-body.png` });
  S.lie = { z1, ok: (z1?.b || 0) >= 0.5 };

  // 3) escorregar correndo (chance 100%/s) → tombo + corpo sujo
  await fwCfg(page, { mudSlip: 100 });
  await ev(P, `const st = window.vtt.store; await st.updateEntity('${id.Bia}', { gait: 'run' }); await st.moveToken('${id.Bia}', [10, 0, 8], 0); return true;`);
  await waitFor(page, `return (window.vtt.store.entity('${id.Bia}').mud?.b || 0) >= 0.8;`, 12000);
  const s1 = await ent(page, id.Bia, 'e => e.mud || null');
  const chat = await ev(page, `return window.vtt.store.state.chat.slice(-8).map(m => m.text).filter(t => /barro/.test(t));`);
  await sleep(600);
  const bp3 = await ent(page, id.Bia, 'e => e.position');
  await look(page, [bp3[0], 0.3, bp3[2]], { yaw: 30, dist: 3.5, height: 1.4, wait: 200 });
  await page.screenshot({ path: `${outDir}/q2-mud-slip.png` });
  await fwCfg(page, { mudSlip: 3 });
  await ev(P, `await window.vtt.store.updateEntity('${id.Bia}', { gait: 'walk' }); return true;`);
  S.slip = { s1, chat, ok: (s1?.b || 0) >= 0.8 && chat.length > 0 };

  // 4) chuveiro limpa (Bia) e lago fundo limpa (Zé)
  await ev(page, `const st = window.vtt.store; await st.updateEntity('${id.Bia}', { position: [14, 0.06, -10] });
    await window.vtt.socket.request('bath.shower', { sceneId: st.viewSceneId, id: '${id['Chuveiro QA']}', on: true });
    await st.updateEntity('${id['Zé']}', { position: [-16, -0.9, -14] }); return true;`);
  await sleep(7000);
  const c1 = await ent(page, id.Bia, 'e => e.mud || null'), c2 = await ent(page, id['Zé'], 'e => e.mud || null');
  await look(page, [14, 0.8, -10], { yaw: 20, dist: 3.4, height: 1.2, wait: 800 });
  await page.screenshot({ path: `${outDir}/q2-mud-clean.png` });
  S.clean = { shower: c1, lake: c2, ok: !c1 && (!c2 || (c2.b < 0.2 && c2.f < 0.2)) };
  out.pass = Object.values(S).every(s => s.ok !== false);
  await J.ctx.close();
  return out;
};
