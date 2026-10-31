// Pacote S — natação e fôlego (mestre + jogadora):
//  - tokens "Boa" (nada bem, 90) e "Ruim" (não sabe nadar, 5) num lago fundo: os dois boiam (pose swim);
//  - quem não sabe nadar fica com a cabeça debaixo d'água e o fôlego cai sozinho; "Boa" mergulha (token.dive) e
//    perde fôlego bem mais devagar; sobe e recupera; fôlego zerado → perde PV (regra padrão 2 PV / 3 s);
//  - jogadora entra, vê os outros nadando (animação swim), segue o próprio token em 3ª pessoa, Ctrl mergulha,
//    o fôlego cai, Espaço sobe e recupera; mergulho sincronizado para o mestre.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, setup, errorsOf } from './v5s_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = {};
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const puid = await ev(P.page, `return window.vtt.store.user.id;`);
  out.make = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const L = app.water.presets.find(p => p.id === 'lago').ch;
    await st.createEntities([
      createEntity('water', { ...L, name: 'Lago fundo', position: [0, 0.15, 0], size: [18, 14], depth: 3.5, clarity: 0.9, round: null }),
      createEntity('token', { name: 'Boa', position: [-3, 0.15, 0], swim: 90 }),
      createEntity('token', { name: 'Ruim', position: [3, 0.15, 0], swim: 5 }),
      createEntity('token', { name: 'Nadadora', position: [0, 0.15, 3], ownerIds: ['${puid}'] }),
    ]);
    await new Promise(r => setTimeout(r, 1500));
    const T = n => Object.values(st.scene.entities).find(e => e.name === n);
    for (const n of ['Boa', 'Ruim', 'Nadadora']) app.water.settle(T(n));
    await new Promise(r => setTimeout(r, 2500));
    const s = n => { const e = T(n); return { id: e.id, y: e.position[1], pose: e.pose || null, breath: e.needs?.breath ?? null }; };
    return { boa: s('Boa'), ruim: s('Ruim'), nad: s('Nadadora') };`);
  const ids = { boa: out.make.boa.id, ruim: out.make.ruim.id, nad: out.make.nad.id };
  // Boa mergulha 2 m; Ruim já está com a cabeça debaixo d'água (não sabe nadar)
  await ev(page, `await window.vtt.water.dive('${ids.boa}', 2); return 1;`);
  await sleep(6500);
  out.after6 = await ev(page, `const st = window.vtt.store; const g = id => { const e = st.entity(id); return { y: e.position[1], dive: e.dive ?? null, breath: e.needs?.breath ?? null }; }; return { boa: g('${ids.boa}'), ruim: g('${ids.ruim}') };`);
  // a jogadora vê os dois nadando (animação de nado no cliente dela)
  out.playerSees = await ev(P.page, `const app = window.vtt; const v = app.scenes.view('${ids.boa}'); const r = app.scenes.view('${ids.ruim}');
    return { boaSwim: app.water.isSwimming('${ids.boa}'), ruimSwim: app.water.isSwimming('${ids.ruim}'), boaPose: v?.e.pose, boaDive: v?.e.dive ?? null };`);
  // Boa sobe e recupera
  await ev(page, `await window.vtt.water.dive('${ids.boa}', null); return 1;`);
  await sleep(5000);
  out.recover = await ev(page, `const e = window.vtt.store.entity('${ids.boa}'); return { breath: e.needs?.breath ?? null, dive: e.dive ?? null };`);
  // afogamento: Ruim quase sem ar → perde PV
  const hp0 = await ev(page, `const st = window.vtt.store; await window.vtt.socket.request('needs.set', { sceneId: st.viewSceneId, tokenIds: ['${ids.ruim}'], values: { breath: 2 }, quiet: true }); const e = st.entity('${ids.ruim}'); const a = e.actorId ? st.actor(e.actorId) : null; return a?.data?.pv?.value ?? a?.data?.hp?.value ?? e.stats?.hp?.value ?? 10;`);
  await sleep(6500);
  out.drown = await ev(page, `const st = window.vtt.store, e = st.entity('${ids.ruim}'); const a = e.actorId ? st.actor(e.actorId) : null; return { hp0: ${JSON.stringify(hp0)}, hp: a?.data?.pv?.value ?? a?.data?.hp?.value ?? e.stats?.hp?.value ?? null, breath: e.needs?.breath ?? null, actor: !!a };`);
  // jogadora em 3ª pessoa: Ctrl mergulha
  out.third = await ev(P.page, `
    const app = window.vtt, st = app.store;
    const v = app.scenes.view('${ids.nad}');
    app.interaction.select(['${ids.nad}']);
    app.cameras.setMode('follow', { view: v });
    await new Promise(r => setTimeout(r, 800));
    const y0 = v.displayPos.y;
    const kd = (code, key) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true }));
    const ku = (code, key) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true }));
    kd('ControlLeft', 'Control');
    await new Promise(r => setTimeout(r, 1800));
    ku('ControlLeft', 'Control');
    await new Promise(r => setTimeout(r, 2500));
    const y1 = v.displayPos.y, dive1 = st.entity('${ids.nad}').dive ?? null;
    return { y0, y1, dive1, under: app.water._uw?.amount ?? null, keys: !!app.keys?.isDown };`);
  await sleep(4000);
  out.thirdBreath = await ev(P.page, `return window.vtt.store.entity('${ids.nad}').needs?.breath ?? null;`);
  await P.page.screenshot({ path: `${outDir}/s-swim-player-under.png` });
  out.gmSeesDive = await ev(page, `const e = window.vtt.store.entity('${ids.nad}'); return { dive: e.dive ?? null, y: e.position[1], pose: e.pose || null };`);
  // Espaço sobe
  out.rise = await ev(P.page, `
    const app = window.vtt, st = app.store, v = app.scenes.view('${ids.nad}');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
    await new Promise(r => setTimeout(r, 2500));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ', bubbles: true }));
    await new Promise(r => setTimeout(r, 6000));
    return { y: v.displayPos.y, dive: st.entity('${ids.nad}').dive ?? null, breath: st.entity('${ids.nad}').needs?.breath ?? null };`);
  // print do mestre: lago de lado, nadadores
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(9, 1.2, 9); app.cameras.controls.target.set(0, -0.5, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 1500)); return 1;`);
  await page.screenshot({ path: `${outDir}/s-swim-gm.png` });
  await P.ctx.close();
  out.errors = errorsOf(msgs);
  const a = out.after6;
  out.checks = {
    floating: out.make.boa.pose === 'swim' && out.make.ruim.pose === 'swim',
    badSinksFaster: a.ruim.breath !== null && a.boa.breath !== null && a.ruim.breath < a.boa.breath - 10,
    goodDrains: a.boa.breath !== null && a.boa.breath < 99.5,
    recovers: (out.recover.breath ?? 0) >= 99,
    drowningHurts: out.drown.hp0 !== null && out.drown.hp !== null && out.drown.hp < out.drown.hp0,
    playerSeesSwim: out.playerSees.boaSwim && out.playerSees.ruimSwim,
    thirdDives: out.third.dive1 > 0.2 && out.third.y1 < out.third.y0 - 0.2,
    gmSeesDive: (out.gmSeesDive.dive ?? 0) > 0.2,
    thirdBreathDrops: out.thirdBreath !== null && out.thirdBreath < 99,
    rises: (out.rise.dive ?? 0) < 0.3 && (out.rise.breath ?? 0) > (out.thirdBreath ?? 0),
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
