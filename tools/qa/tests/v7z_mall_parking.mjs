// V7 pacote Z (item 33, bloco 1) — estacionamento na cobertura do shopping médio/grande (NF >= 3).
// Confere: carros estacionados existem (dirigíveis, no nível da cobertura); a mureta bloqueia a passagem (física do
// cliente, TokenPhysics.constrain) e um trajeto livre não; o token sobe pelo elevador até a cobertura (servidor
// elevator.ride), fica em cima da laje (não cai) e anda no terraço (token.move); um token entra num carro da vaga.
// Env: SIZE (medium), SEED (4), TAG. Saída: JSON com os passos. pass = todos os checks.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 4), TAG = process.env.TAG || 'park';
  const roomId = await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('mall', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000);
    await new Promise(r => setTimeout(r, 2500));
    const ents = Object.values(st.scene.entities);
    const cabs = ents.filter(e => e.kind === 'prop' && e.elevator).map(e => ({ id: e.id, level: e.elevator.level, roof: !!e.elevator.roof, x: e.position[0], y: e.position[1], z: e.position[2] }));
    const roof = cabs.find(c => c.roof);
    const NF = roof ? roof.level : 0;
    const top = ents.filter(e => e.level === NF && e.kind === 'prop');
    return {
      cabs, NF,
      // V8: o carro estacionado nao tem level numerico (derivado da altura, como levelOf em engine/levels.js)
      cars: ents.filter(e => e.kind === 'prop' && /^veh:/.test(e.primitive || '') && (typeof e.level === 'number' ? e.level : Math.max(0, Math.floor(((e.position?.[1] || 0) + 0.6) / 3))) === NF).map(e => ({ id: e.id, x: e.position[0], y: e.position[1], z: e.position[2], rot: e.rotation?.[1] ?? 0 })),
      rails: top.filter(e => e.name === 'Mureta da cobertura').length,
      slabs: top.filter(e => e.name === 'Piso da cobertura').length,
      rows: top.filter(e => e.primitive === 'pack:mall-park-row').length,
      booths: top.filter(e => e.primitive === 'pack:mall-booth').length,
      guards: ents.filter(e => e.kind === 'token' && e.npc?.role === 'security' && e.level === NF).length,
      stairs: ents.filter(e => e.name === 'Escada da cobertura').length,
    };`, 300000);
  if (!g.ok) return { pass: false, e: g.e };
  const d = g.r;
  const roof = d.cabs.find(c => c.roof), ground = d.cabs.find(c => c.level === 0);
  const out = { setup: { NF: d.NF, cars: d.cars.length, rails: d.rails, slabs: d.slabs, rows: d.rows, booths: d.booths, guards: d.guards, stairs: d.stairs, roof: roof && { x: roof.x, y: roof.y, z: roof.z } } };
  if (!roof || !ground) return { pass: false, out, why: 'sem cabine da cobertura' };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pid = (await mainEval(page, `
    const st = window.vtt.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const c0 = ${JSON.stringify(ground)};
    await st.createEntities([createEntity('token', { name: 'Heroína', position: [c0.x, 0.02, c0.z + 0.7], ownerIds: [pid] })]);
    return pid;`)).r;
  await P.page.waitForTimeout(1500);
  const tokId = (await mainEval(P.page, `return Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'token' && e.name === 'Heroína')?.id ?? null;`)).r;
  out.tokId = tokId;
  const tokPos = () => mainEval(P.page, `const e = window.vtt.store.entity(${JSON.stringify(tokId)}); return e ? e.position : null;`);
  const req = (type, body) => mainEval(P.page, `try { const r = await window.vtt.socket.request(${JSON.stringify(type)}, ${JSON.stringify(body)}); return { ok: true, r }; } catch (e) { return { ok: false, e: String(e.message || e) }; }`);
  const sceneId = (await mainEval(page, `return window.vtt.store.viewSceneId;`)).r;
  // 1) sobe pelo elevador até a cobertura
  out.steps = {};
  out.steps.up = await req('elevator.ride', { sceneId, cabinId: ground.id, tokenId: tokId, toLevel: roof.level });
  await P.page.waitForTimeout(500);
  out.posRoof = (await tokPos()).r;
  // 3) anda no terraço: trajeto livre pela aleia (x ~ 14, z ~ -6), na altura da cobertura
  const T = roof.y, walkTo = [14.0, T, -6.0];
  out.steps.walk = await req('token.move', { sceneId, id: tokId, position: walkTo });
  await P.page.waitForTimeout(400);
  out.posWalk = (await tokPos()).r;
  // 2) não cai: a superfície debaixo do token no terraço aberto é a laje da cobertura (fora da cabine)
  out.surfaceY = (await mainEval(P.page, `return window.vtt.scenes.surfaceHeightAt(${walkTo[0]}, ${walkTo[2]}, ${T + 2});`)).r;
  // 4) mureta: do meio da cobertura até além da beirada externa (direita); o trajeto livre (sem mureta) passa
  const tokEnt = `window.vtt.store.entity(${JSON.stringify(tokId)})`;
  const cross = (from, to) => mainEval(P.page, `const e = ${tokEnt}; const r = window.vtt.physics.constrain(e, ${JSON.stringify(from)}, ${JSON.stringify(to)}); return { blocked: r.blocked, pos: r.pos };`);
  out.wallCross = await cross([14.0, T, -16.0], [24.5, T, -16.0]);  // atravessa a mureta da beirada externa (x ≈ 22,25)
  out.freeCross = await cross([14.0, T, -6.0], [14.0, T, -2.0]);    // trajeto livre no corredor da cobertura
  // 5) entra num carro estacionado (dirigível, token do jogador ao lado da vaga)
  const car = d.cars[0];
  let carOk = null;
  if (car) {
    out.steps.toCar = await req('token.move', { sceneId, id: tokId, position: [car.x - 2.6, T, car.z] });
    await P.page.waitForTimeout(300);
    out.steps.enter = await req('interact', { sceneId, entityId: car.id, action: 'enter', value: { tokenId: tokId } });
    await P.page.waitForTimeout(600);
    carOk = (await mainEval(P.page, `const e = window.vtt.store.entity(${JSON.stringify(tokId)}); return e?.vehicleId ?? null;`)).r === car.id;
  }
  out.carEntered = carOk;
  // print: cobertura (para revisão)
  await mainEval(page, `const f = window.__f; f.look(window.vtt.store.entity(${JSON.stringify(roof.id)}), 6, 4, 0.8); await f.frames(20); return 1;`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/v7z_${TAG}_cobertura.png` });
  const near = (p, x, z, dd) => !!p && Math.hypot(p[0] - x, p[2] - z) < dd;
  const ok = out.steps.up?.r?.ok === true
    && near(out.posRoof, roof.x, roof.z, 0.05) && Math.abs(out.posRoof[1] - T) < 0.05
    && Math.abs((out.surfaceY ?? -1) - T) < 0.1
    && out.steps.walk?.r?.ok !== false && near(out.posWalk, walkTo[0], walkTo[2], 0.1)
    && d.cars.length >= 6 && d.cars.length <= 14 && d.rails >= 8 && d.slabs >= 4 && d.rows >= 1 && d.booths >= 1 && d.guards >= 1 && d.stairs >= 1
    && out.wallCross?.r?.blocked === true && out.freeCross?.r?.blocked === false
    && carOk === true;
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: ok && !bad.length, out, bad: bad.slice(0, 5) };
};
