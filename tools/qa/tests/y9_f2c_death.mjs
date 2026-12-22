// V9 (2.3a/2.3b/2.3c) — morte: morto não se mexe; morrer escalando limpa a escalada e o corpo cai; morrer montado solta da montaria.
// Mestre + Jogadora (a jogadora é dona dos personagens, como no jogo). Muro de 9 m e dois cavalos.
//   B1) Escaladora sobe a ~2,6 m e morre → servidor: climbing null, corpo no chão (y ≤ 0,3); depois do reviver: sem animação de escalada.
//   B2) Escaladora2 sobe a ~5,5 m e morre → corpo no chão no servidor (queda > 4 m); revive → sem animação de escalada.
//   (o teste de Escalar é forçado a passar, como em v5d_climb: o dado rola, só o resultado é decidido pelo roteiro)
//   C1) Cavaleira (jogadora) monta e morre → vehicleId null, corpo ao lado do cavalo (0,4–2 m), no chão; o mestre arrasta o cavalo 5 m → o corpo fica.
//   C2) Cavaleiro (NPC do mestre) monta e o mestre mata → vehicleId null.
//   A1) Andarilha morre andando com W apertado → depois do deslize do ragdoll (5 s), mais 2 s de W apertado não mudam nada (≤ 0,05 m) e local = servidor.
//   A2) Andarilha2 morre no meio do pulo → corpo no chão no servidor e local ≈ servidor.
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
const ev = async (page, code, t = 120000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
export default async ({ page, browser, base, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const S = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.name === 'Jogadora').id;
    const R = C.DEFAULT_RECIPE, doll = { media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } };
    const T = (name, p, own = true, f = Math.PI / 2) => createEntity('token', { name, position: p, facing: f, ...(own ? { ownerIds: [pid] } : {}), ...doll });
    await st.createEntities([
      createEntity('wall', { name: 'Muro', a: [-6, 3], b: [3, 3], height: 9, thickness: 0.3 }),
      T('Escaladora', [-1, 0, 2.55]), T('Escaladora2', [-3.5, 0, 2.55]),
      T('Cavaleira', [7.6, 0, 0], true, 0), T('Cavaleiro', [12.6, 0, 6], false, 0),
      T('Andarilha', [-8, 0, -6], true, 0), T('Andarilha2', [-4, 0, -6], true, 0),
      createEntity('prop', { name: 'Cavalo', primitive: 'mount:horse', position: [8, 0, 0], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'Cavalo2', primitive: 'mount:horse', position: [13, 0, 6], rotation: [0, 0, 0] }),
    ]);
    await new Promise(r => setTimeout(r, 4000));
    const id = n => Object.values(st.scene.entities).find(e => e.name === n).id;
    return Object.fromEntries(['Muro', 'Escaladora', 'Escaladora2', 'Cavaleira', 'Cavaleiro', 'Andarilha', 'Andarilha2', 'Cavalo', 'Cavalo2'].map(n => [n, id(n)]));
  `);
  const J = JSON.stringify;
  const srv = id => ev(page, `const e = window.vtt.store.entity(${J(id)}); return { pose: e.pose || null, climbing: e.climbing || null, vehicleId: e.vehicleId || null, seat: e.seat ?? null, p: e.position.map(n => +(+n).toFixed(3)) };`);
  const loc = id => ev(P.page, `const app = window.vtt, v = app.scenes.view(${J(id)}), e = v.e;
    const B = (await import('/js/actions/util.js')).B;
    return { p: v.displayPos.toArray().map(n => +n.toFixed(3)), climbs: B.climbs.has(${J(id)}), jumps: B.jumps.has(${J(id)}), anim: v.animState || null, cur: v.custom?.controller?.curAnim || v.custom?.controller?.cur || null, climbing: !!e.climbing, pose: e.pose || null };`);
  // ---------------- B) escalada
  const climbTo = (id, x, target) => ev(P.page, `
    const app = window.vtt, st = app.store, id = ${J(id)};
    for (let i = 0; i < 40 && !app.scenes.view(id); i++) await new Promise(r => setTimeout(r, 250));
    const B = (await import('/js/actions/util.js')).B;
    if (!window.__forced) { window.__forced = true; const real = app.rules.check; app.rules.check = async (...a) => { const r = await real(...a); if (r && !r.skipped) r.ok = true; return r; }; }
    app.cameras.setMode('follow', { view: app.scenes.view(id) });
    await new Promise(r => setTimeout(r, 600));
    const face = app.actions.findClimbable([${x}, 0, 2.55], { dir: [0, 1], reach: 0.7, minFacing: 0.6 });
    if (!face) return { err: 'sem face' };
    app.actions.climbStart(id, face);
    const v = app.scenes.view(id);
    const t0 = performance.now();
    while (performance.now() - t0 < 15000) {
      const C = B.climbs.get(id); if (!C) return { err: 'soltou', y: v.displayPos.y };
      C.stamina = 1; if (!C.pending) C.source = 'auto';
      if (v.displayPos.y >= ${target}) { C.source = 'keys'; C.input = null; break; }
      await new Promise(r => setTimeout(r, 50));
    }
    await new Promise(r => setTimeout(r, 1600));
    return { y: +v.displayPos.y.toFixed(3), climbing: B.climbs.has(id) };`);
  const out = {};
  out.B1 = { climb: await climbTo(S.Escaladora, -1, 2.6) };
  out.B1.before = await srv(S.Escaladora);
  await ev(P.page, `await window.vtt.actions.kill(${J(S.Escaladora)}, { ask: false }); return true;`);
  await sleep(11000); // ragdoll + reserva do deathFall (9 s)
  out.B1.afterSrv = await srv(S.Escaladora); out.B1.afterLoc = await loc(S.Escaladora);
  await ev(page, `await window.vtt.actions.revive(${J(S.Escaladora)}); return true;`);
  await sleep(3000);
  out.B1.revSrv = await srv(S.Escaladora); out.B1.revLoc = await loc(S.Escaladora);
  out.B2 = { climb: await climbTo(S.Escaladora2, -3.5, 5.5) };
  out.B2.before = await srv(S.Escaladora2);
  await ev(P.page, `await window.vtt.actions.kill(${J(S.Escaladora2)}, { ask: false }); return true;`);
  await sleep(11000);
  out.B2.afterSrv = await srv(S.Escaladora2); out.B2.afterLoc = await loc(S.Escaladora2);
  await ev(page, `await window.vtt.actions.revive(${J(S.Escaladora2)}); return true;`);
  await sleep(3000);
  out.B2.revSrv = await srv(S.Escaladora2); out.B2.revLoc = await loc(S.Escaladora2);
  // ---------------- C) montaria
  out.C1 = { enter: await ev(P.page, `try { return await window.vtt.store.interact(${J(S.Cavalo)}, 'enter', { tokenId: ${J(S.Cavaleira)}, seat: 0, pose: 'ride' }); } catch (e) { return { err: e.message }; }`) };
  await sleep(2000);
  out.C1.before = await srv(S.Cavaleira);
  await ev(P.page, `await window.vtt.actions.kill(${J(S.Cavaleira)}, { ask: false }); return true;`);
  await sleep(4500);
  out.C1.afterSrv = await srv(S.Cavaleira);
  out.C1.horse = await srv(S.Cavalo);
  await ev(page, `const st = window.vtt.store, h = st.entity(${J(S.Cavalo)}); await st.updateEntity(h.id, { position: [h.position[0] + 5, h.position[1], h.position[2]] }); return true;`);
  await sleep(2500);
  out.C1.dragSrv = await srv(S.Cavaleira); out.C1.dragLoc = await loc(S.Cavaleira); out.C1.horse2 = await srv(S.Cavalo);
  out.C2 = { enter: await ev(page, `try { return await window.vtt.store.interact(${J(S.Cavalo2)}, 'enter', { tokenId: ${J(S.Cavaleiro)}, seat: 0, pose: 'ride' }); } catch (e) { return { err: e.message }; }`) };
  await sleep(2000);
  await ev(page, `await window.vtt.actions.kill(${J(S.Cavaleiro)}, { ask: false }); return true;`);
  await sleep(4500);
  out.C2.afterSrv = await srv(S.Cavaleiro); out.C2.horse = await srv(S.Cavalo2);
  // ---------------- A) morto não se mexe
  await ev(P.page, `const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view(${J(S.Andarilha)}) }); await new Promise(r => setTimeout(r, 800)); return true;`);
  await P.page.mouse.click(650, 300);
  await P.page.keyboard.down('KeyW');
  await sleep(900);
  await ev(P.page, `window.vtt.actions.kill(${J(S.Andarilha)}, { ask: false }); return true;`);
  await sleep(5000);
  const a0 = await srv(S.Andarilha); // 5 s depois da morte: o deslize do ragdoll (V5 83, de propósito) já terminou
  await sleep(2000); // W continua apertado
  await P.page.keyboard.up('KeyW');
  await sleep(1000);
  out.A1 = { atKillSrv: a0, srv: await srv(S.Andarilha), loc: await loc(S.Andarilha) };
  await ev(P.page, `const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view(${J(S.Andarilha2)}) }); await new Promise(r => setTimeout(r, 800)); return true;`);
  await P.page.keyboard.press('Space');
  await sleep(230);
  out.A2 = { atKill: await loc(S.Andarilha2) };
  await ev(P.page, `window.vtt.actions.kill(${J(S.Andarilha2)}, { ask: false }); return true;`);
  await sleep(5000);
  out.A2.srv = await srv(S.Andarilha2); out.A2.loc = await loc(S.Andarilha2);
  // ---------------- critérios
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const pass = {
    B1_clear: out.B1.afterSrv.climbing === null, B1_ground: out.B1.afterSrv.p[1] <= 0.3,
    B1_revive: out.B1.revSrv.climbing === null && !/climb|hang/i.test(String(out.B1.revLoc.anim) + String(out.B1.revLoc.cur)),
    B2_ground: out.B2.afterSrv.climbing === null && out.B2.afterSrv.p[1] <= 0.3,
    // o corpo também desce na tela do DONO (antes o `dragging` da escalada ficava ligado e ele via o corpo preso na parede)
    B1_local: out.B1.afterLoc.p[1] <= 0.3 && Math.abs(out.B1.afterLoc.p[1] - out.B1.afterSrv.p[1]) <= 0.05,
    B2_local: out.B2.afterLoc.p[1] <= 0.3 && Math.abs(out.B2.afterLoc.p[1] - out.B2.afterSrv.p[1]) <= 0.05,
    B2_revive: out.B2.revSrv.climbing === null && !/climb|hang/i.test(String(out.B2.revLoc.anim) + String(out.B2.revLoc.cur)),
    C1_unmount: out.C1.afterSrv.vehicleId === null && out.C1.afterSrv.p[1] <= out.C1.horse.p[1] + 0.3 && flat(out.C1.afterSrv.p, out.C1.horse.p) >= 0.4 && flat(out.C1.afterSrv.p, out.C1.horse.p) <= 2,
    C1_stays: flat(out.C1.dragSrv.p, out.C1.afterSrv.p) <= 0.05 && flat(out.C1.dragLoc.p, out.C1.dragSrv.p) <= 0.1,
    C2_unmount: out.C2.afterSrv.vehicleId === null,
    A1_still: flat(out.A1.srv.p, out.A1.atKillSrv.p) <= 0.05 && flat(out.A1.loc.p, out.A1.srv.p) <= 0.05,
    A2_ground: out.A2.srv.p[1] <= 0.3 && Math.abs(out.A2.loc.p[1] - out.A2.srv.p[1]) <= 0.05,
  };
  return { S, out, pass, PASS: Object.values(pass).every(Boolean) };
};
