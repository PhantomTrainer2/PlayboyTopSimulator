// V7 pacote Z (item 33, bloco 2) — elevador do shopping. Um jogador leva o próprio token do térreo ao 1º andar e volta
// (servidor: elevator.ride). Confere: posição do token no andar certo, portas abrindo e fechando (interact.state e
// folhas animadas), e a recusa do servidor para token longe da cabine e para token de outro dono.
// Env: SIZE (medium), SEED (4), TAG. Saída: JSON com os passos.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 4), TAG = process.env.TAG || 'elev';
  const roomId = await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('mall', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000);
    await new Promise(r => setTimeout(r, 2500));
    const cabs = f.ents(e => e.kind === 'prop' && e.elevator).map(e => ({ id: e.id, level: e.elevator.level, x: e.position[0], y: e.position[1], z: e.position[2] }));
    return { cabs };`, 300000);
  if (!g.ok) return { pass: false, e: g.e };
  const cabs = g.r.cabs.sort((a, b) => a.level - b.level);
  const out = { cabs, steps: {} };
  if (cabs.length < 2) return { pass: false, out, why: 'poucas cabines' };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pid = (await mainEval(page, `
    const st = window.vtt.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const c0 = ${JSON.stringify(cabs[0])};
    await st.createEntities([createEntity('token', { name: 'Heroína', position: [c0.x, 0.02, c0.z + 0.7], ownerIds: [pid] })]);
    await st.createEntities([createEntity('token', { name: 'Longe', position: [c0.x + 12, 0.02, c0.z], ownerIds: [pid] })]);
    await st.createEntities([createEntity('token', { name: 'Vigia do GM', position: [c0.x + 1.5, 0.02, c0.z + 0.7] })]);
    return pid;`)).r;
  await P.page.waitForTimeout(1500);
  const tokId = (await mainEval(P.page, `return Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'token' && e.name === 'Heroína')?.id ?? null;`)).r;
  const farTokId = (await mainEval(P.page, `return Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'token' && e.name === 'Longe')?.id ?? null;`)).r;
  const gmTokId = (await mainEval(page, `return Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'token' && e.name === 'Vigia do GM')?.id ?? null;`)).r;
  out.tokId = tokId; out.gmTokId = gmTokId;
  const ride = (pg, cab, tok, to) => mainEval(pg, `
    try { const r = await window.vtt.socket.request('elevator.ride', { sceneId: window.vtt.store.viewSceneId, cabinId: ${JSON.stringify(cab)}, tokenId: ${JSON.stringify(tok)}, toLevel: ${to} }); return { ok: true, r }; }
    catch (e) { return { ok: false, e: String(e.message || e) }; }`);
  const tokPos = pg => mainEval(pg, `const e = window.vtt.store.entity(${JSON.stringify(tokId)}); return e ? e.position : null;`);
  const cabState = id => mainEval(page, `const e = window.vtt.store.entity(${JSON.stringify(id)}); return e?.interact?.state ?? null;`);
  // doors: folhas animadas (part) da cabine — x absoluto médio
  const leaves = id => mainEval(page, `
    const v = window.vtt.scenes.view(${JSON.stringify(id)}); const xs = [];
    v?.root?.traverse(o => { if (o.userData?.part && o.isMesh) xs.push(Math.abs(o.position.x)); });
    return xs;`);

  // 1) longe da cabine (10 m): o servidor recusa
  out.steps.far = await mainEval(P.page, `return await window.vtt.socket.request('elevator.ride', { sceneId: window.vtt.store.viewSceneId, cabinId: ${JSON.stringify(cabs[0].id)}, tokenId: ${JSON.stringify(farTokId)}, toLevel: 1 }).then(r => ({ ok: true }), e => ({ ok: false, e: String(e.message || e) }));`);
  // 2) token que não é meu (o do mestre) perto da cabine: recusado
  out.steps.notMine = await ride(P.page, cabs[0].id, gmTokId, 1);
  // 3) sobe: térreo → 1º andar
  // V8 (Shopping 5): a amostragem antiga lia o estado com 2 chamadas por amostra (~220 ms cada), grossa demais para medir
  // a porta. Agora o registro roda por quadro DENTRO da página (rAF), desde antes da subida: instante em que o estado
  // muda e a maior abertura das folhas (k = 0..1). O servidor deixa a porta aberta DOOR_MS (2,6 s).
  await mainEval(page, `
    window.__dl = []; window.__kmax = 0; const t0 = performance.now(), id = ${JSON.stringify(cabs[1].id)};
    const loop = () => {
      const e = window.vtt.store.entity(id), v = window.vtt.scenes.view(id), xs = [];
      v?.root?.traverse(o => { if (o.userData?.part && o.isMesh) xs.push(Math.abs(o.position.x)); });
      const s = e?.interact?.state ?? null, last = window.__dl[window.__dl.length - 1];
      if (!last || last[1] !== s) window.__dl.push([+(performance.now() - t0).toFixed(0), s]);
      if (s === 'open' && xs.length) window.__kmax = Math.max(window.__kmax, (Math.max(...xs) - 0.3) / 0.5);
      if (performance.now() - t0 < 4000) requestAnimationFrame(loop);
    };
    loop(); return 1;`);
  out.steps.up = await ride(P.page, cabs[0].id, tokId, 1);
  await P.page.waitForTimeout(400);
  out.posUp = (await tokPos(page)).r;
  out.doorOpenState = (await cabState(cabs[0].id)).r;
  out.leavesOpen = (await leaves(cabs[1].id)).r;
  // (o registro por quadro começou antes da subida, ver acima)
  await page.waitForTimeout(4100);
  const dl = (await mainEval(page, `return { log: window.__dl, kmax: window.__kmax };`)).r;
  const tOpen = dl.log.find(r => r[1] === 'open')?.[0] ?? null;
  const tClose = tOpen != null ? dl.log.find(r => r[1] === 'closed' && r[0] > tOpen)?.[0] ?? null : null;
  out.log = dl.log; out.openDur = tOpen != null && tClose != null ? +((tClose - tOpen) / 1000).toFixed(2) : null;
  out.openSeen = tOpen != null || out.doorOpenState === 'open';
  out.maxLeaf = 0.3 + 0.5 * Math.min(1, dl.kmax || 0);
  // 4) desce: 1º andar → térreo (o token agora está na cabine do 1º andar)
  out.steps.down = await ride(P.page, cabs[1].id, tokId, 0);
  await P.page.waitForTimeout(400);
  out.posDown = (await tokPos(page)).r;
  await page.waitForTimeout(3200);
  out.doorClosedState = (await cabState(cabs[1].id)).r;
  out.leavesClosed = (await leaves(cabs[1].id)).r;
  await mainEval(page, `const f = window.__f; f.look(window.vtt.store.entity(${JSON.stringify(cabs[1].id)}), 4.5, 1.6, 1.3); await f.frames(20); return 1;`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/v7z_${TAG}_cabina.png` });
  const near = (p, q, d) => !!p && Math.hypot(p[0] - q.x, p[2] - q.z) < d;
  const ok = out.steps.up?.r?.ok === true && out.steps.down?.r?.ok === true
    && near(out.posUp, cabs[1], 0.05) && Math.abs(out.posUp[1] - cabs[1].y) < 0.05
    && near(out.posDown, cabs[0], 0.05) && Math.abs(out.posDown[1] - cabs[0].y) < 0.05
    && out.steps.far?.r?.ok === false && out.steps.notMine?.r?.ok === false
    && out.openSeen && out.maxLeaf > 0.6 && out.doorClosedState === 'closed' && Math.max(...(out.leavesClosed || [9])) < 0.45
    // porta aberta pelo tempo do servidor (2,6 s) + latência; medido por quadro no cliente
    && out.openDur != null && out.openDur >= 2.3 && out.openDur <= 2.9;
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: ok && !bad.length, out, bad: bad.slice(0, 5) };
};
