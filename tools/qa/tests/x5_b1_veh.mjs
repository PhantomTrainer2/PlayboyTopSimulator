// V8 B1 (2.2c, 2.3a, 2.3b, 2.3c): lombada em cadáver, colisão real (40 m/s não atravessa), dano à estrutura, poste que tomba (e
// continua tombado após recarregar), atropelamento com arremesso (throwMul 0 × 1 × 3; a vítima viva levanta) e explosão de
// veículo (aviso, sair desvincula na hora, dano só no raio, sem detonação dupla).
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev } from './v5d_lib.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export default async (a) => { const out = { checks: {} }; try { return await body(a, out); } catch (e) { out.error = String(e && e.stack || e).slice(0, 600); out.pass = false; return out; } };
async function body({ page, browser, base, outDir, msgs }, out) {
  const ck = (k, ok, extra) => { out.checks[k] = !!ok; if (extra !== undefined) out[k] = extra; };
  const room = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, room, 'Motorista QA', msgs);
  const pp = P.page;

  // ------------------------------------------------------------------ montagem
  const ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const uid = Object.values(st.state.users).find(u => u.role === 'player')?.id;
    const hp = v => ({ hp: { value: v, max: v } });
    await st.createEntities([
      createEntity('prop', { name: 'CarroA', primitive: 'veh:sedan', position: [0, 0, -40], rotation: [0, 0, 0], interact: { type: 'none', state: 'closed', hp: 100000, maxHp: 100000 } }),
      createEntity('token', { name: 'Motorista', position: [2.5, 0, -40], ownerIds: [uid], size: [0.8, 1.7], stats: hp(100) }),
      ...[-24, -18, -12, -6, 0, 6, 12, 18].map((x, i) => createEntity('wall', { name: 'ParedeQA' + i, a: [x, 60], b: [x + 6, 60], height: 3, thickness: 0.3, material: 'brick' })),
      createEntity('token', { name: 'Cadaver', position: [0, 0, -22], pose: 'dead', stats: { hp: { value: 0, max: 10 } }, size: [0.8, 1.7] }),
      createEntity('prop', { name: 'PosteQA', primitive: 'pack:streetlight', position: [-30, 0, 10], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'CercaQA', primitive: 'fence', position: [-30, 0, 30], rotation: [0, 0, 0], params: { length: 3, height: 1.1, style: 'wood' } }),
    ]);
    await new Promise(r => setTimeout(r, 2500));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const V = app.vehicles;
    for (let i = 0; i < 120 && !V.manager.metaOf(E('CarroA')); i++) await new Promise(r => setTimeout(r, 250));
    return { uid, car: E('CarroA'), drv: E('Motorista'), wall: E('ParedeQA4'), walls: [0, 1, 2, 3, 4, 5, 6, 7].map(i => E('ParedeQA' + i)), corpse: E('Cadaver'), pole: E('PosteQA'), fence: E('CercaQA') };`, 120000);
  // o motorista (jogador) entra no carro A
  out.enter = await ev(pp, `
    const V = window.vtt.vehicles;
    for (let i = 0; i < 240 && !V.manager.metaOf(${JSON.stringify(ids.car)}); i++) await new Promise(r => setTimeout(r, 250));
    const r = await V.enter(${JSON.stringify(ids.drv)}, ${JSON.stringify(ids.car)}, 0).then(r => r?.result || 'ok', e => String(e));
    await new Promise(r => setTimeout(r, 3500));
    const rt = V.manager.rt.get(${JSON.stringify(ids.car)});
    const e = window.vtt.store.entity(${JSON.stringify(ids.car)}), t = window.vtt.store.entity(${JSON.stringify(ids.drv)});
    return { r, hasSim: !!rt?.sim, local: V.manager.isLocal(${JSON.stringify(ids.car)}), driverCid: e.vehicle?.driverCid, cid: window.vtt.store.cid, tokVeh: t.vehicleId, seat: t.seat, wreck: e.vehicle?.wreck || null, ew: e.wreck || null };`, 60000);
  ck('motorista entrou e simula', out.enter.local && out.enter.hasSim, out.enter);

  // ajudantes do lado do motorista
  const DRV = `
    const app = window.vtt, V = app.vehicles, st = app.store;
    const car = ${JSON.stringify(ids.car)};
    const rt = V.manager.rt.get(car), sim = rt.sim;
    const put = (x, z, yaw, speed) => { sim.x = x; sim.z = z; sim.yaw = yaw; sim.vx = Math.sin(yaw) * speed; sim.vz = Math.cos(yaw) * speed; sim.speed = speed; sim.yawRate = 0; sim.steer = 0; };
    const hpOf = () => st.entity(car).interact?.hp;
  `;

  // ------------------------------------------------------------------ 2.2c lombada: passa por cima do cadáver
  const bump = await ev(pp, DRV + `
    const hp0 = hpOf() ?? null;
    put(0, -34, 0, 9);
    let maxSusp = 0, maxPitch = 0, maxLift = 0, minZ = 1e9, samples = 0;
    const view = app.scenes.view(car), y0 = sim.y;
    const t0 = Date.now();
    while (Date.now() - t0 < 3200) {
      await new Promise(r => requestAnimationFrame(r));
      const ws = V.manager.rt.get(car).bump;
      const parts = view.content?.userData.veh?.parts?.wheels;
      if (parts) for (const s of parts.susp) maxSusp = Math.max(maxSusp, s || 0);
      maxPitch = Math.max(maxPitch, Math.abs(view.root.rotation.x - sim.pitch));
      maxLift = Math.max(maxLift, view.root.position.y - sim.y);
      samples++;
    }
    return { hp0, hp1: hpOf() ?? null, z: sim.z, speed: sim.speed, maxSusp: +maxSusp.toFixed(3), maxPitch: +maxPitch.toFixed(4), maxLift: +maxLift.toFixed(4), samples };`, 60000);
  out.bump = bump;
  ck('lombada: passou por cima (z > cadáver)', bump.z > -18, bump.z);
  ck('lombada: sem dano ao carro', bump.hp1 === bump.hp0, [bump.hp0, bump.hp1]);
  ck('lombada: suspensão e carroceria balançaram', bump.maxSusp > 0.05 && bump.maxLift > 0.01, { maxSusp: bump.maxSusp, maxLift: bump.maxLift, maxPitch: bump.maxPitch });

  // ------------------------------------------------------------------ 2.3a parede a 40 m/s (com lote estático)
  // lotes estáticos LIGADOS (padrão dos presets é desligado) nas duas páginas: as malhas das paredes somem no lote, mas os segmentos ficam
  const LOTS = `
    const app = window.vtt, sc = app.scenes, ids = ${JSON.stringify(ids.walls)};
    app.engine.settings.staticLots = true;
    await new Promise(r => setTimeout(r, 3500));
    const vs = ids.map(id => sc.view(id));
    return { on: !!sc._lots?.on, hidden: vs.filter(v => v?.mesh?.userData?.lotHidden).length, inSegs: ids.every(id => sc.segments.some(s => s.id === id)), n: vs.length };`;
  const lots = await ev(page, LOTS);
  const lotsP = await ev(pp, LOTS);
  out.lots = { gm: lots, player: lotsP };
  ck('lotes estáticos ligados: malhas escondidas mas paredes nos segmentos', lotsP.on && lotsP.hidden > 0 && lotsP.inSegs && lots.inSegs, out.lots);
  // simula o LOD de cidade na parede alvo: view fora do grafo + _lodHidden; os segmentos (por entidade) continuam
  const lod = await ev(pp, `
    const sc = window.vtt.scenes, id = ${JSON.stringify(ids.wall)}, v = sc.view(id);
    v._lodHidden = true; v.root.removeFromParent();
    sc.rebuildSegments();
    return { inSegs: sc.segments.some(s => s.id === id) };`);
  ck('LOD de cidade: parede escondida continua nos segmentos', lod.inSegs, lod);
  const crash = await ev(pp, DRV + `
    const wid = ${JSON.stringify(ids.wall)};
    const hpW0 = st.entity(wid).hp ?? null;
    const carHp0 = hpOf();
    put(3, 40, 0, 40);
    let maxZ = -1e9, maxSpeed = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 2600) { await new Promise(r => requestAnimationFrame(r)); maxZ = Math.max(maxZ, sim.z); maxSpeed = Math.max(maxSpeed, sim.speed); }
    const w = st.entity(wid);
    return { maxZ: +maxZ.toFixed(2), z: +sim.z.toFixed(2), maxSpeed: +maxSpeed.toFixed(1), wallHp0: hpW0, wallHp: w?.hp ?? null, wallState: w?.state ?? null, carHp0, carHp: hpOf() };`, 60000);
  out.crash = crash;
  ck('40 m/s: não atravessa a parede (z < 60)', crash.maxZ < 60.1, crash);
  ck('40 m/s: parede sofreu dano mas não caiu', crash.wallHp !== null && crash.wallHp < (crash.wallHp0 ?? 1e9) && crash.wallState !== 'destroyed', crash);
  ck('40 m/s: carro sofreu dano', (crash.carHp ?? 100) < (crash.carHp0 ?? 100), crash);
  // dt grande (quadro travado): ainda não atravessa
  const crash2 = await ev(pp, DRV + `
    put(3, 52, 0, 40);
    // simula um quadro de 120 ms: o gerenciador recebe um dt enorme
    const mgr = V.manager, view = app.scenes.view(car), h = view.content.userData.veh;
    let maxZ = -1e9;
    for (let i = 0; i < 6; i++) { mgr._simulate(rt, st.entity(car), view, h, 0.12, performance.now() / 1000); maxZ = Math.max(maxZ, sim.z); }
    return { maxZ: +maxZ.toFixed(2) };`, 30000);
  out.crash2 = crash2;
  ck('quadro de 120 ms a 40 m/s: não atravessa', crash2.maxZ < 60.1, crash2);

  // ------------------------------------------------------------------ 2.3a poste tomba (e continua tombado após recarregar)
  await page.screenshot({ path: outDir + '/poste-antes.png' });
  const pole = await ev(pp, DRV + `
    const pid = ${JSON.stringify(ids.pole)};
    put(-30, -10, 0, 20); // anda em +Z até o poste (z = 10)
    const t0 = Date.now();
    while (Date.now() - t0 < 2500) await new Promise(r => requestAnimationFrame(r));
    const p = st.entity(pid);
    return { wreck: p.wreck || null, collider: p.collider, hp: p.interact?.hp ?? null, z: +sim.z.toFixed(2) };`, 60000);
  out.pole = pole;
  ck('poste atingido tomba (wreck toppled + dir)', pole.wreck?.s === 'toppled' && Array.isArray(pole.wreck?.dir), pole);
  ck('poste tombado sem colisor', pole.collider === 'none');
  await sleep(1200);
  const topAngle = id => `
    const app = window.vtt, v = app.scenes.view(${JSON.stringify(id)});
    const q = v?.content?.quaternion; const ang = q ? 2 * Math.acos(Math.min(1, Math.abs(q.w))) : null;
    return { ang, w: v?.e?.wreck?.s || null, segs: app.scenes.segments.some(s => s.id === ${JSON.stringify(id)}), tk: v?._tk ?? null };`;
  const a1 = await ev(page, topAngle(ids.pole));
  out.poleView = a1;
  ck('poste deitado (~90°) para todos os clientes', a1.ang > 1.4 && a1.ang < 1.65 && !a1.segs, a1);
  await page.screenshot({ path: outDir + '/poste-depois.png' });
  await pp.screenshot({ path: outDir + '/poste-depois-motorista.png' });
  // recarrega o mestre: continua deitado
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.scene-canvas', { timeout: 60000 });
  await sleep(4000);
  let a2 = await ev(page, topAngle(ids.pole));
  for (let i = 0; i < 30 && a2.ang === null; i++) { await sleep(2000); a2 = await ev(page, topAngle(ids.pole)); }
  out.host = await ev(page, `return { host: !!window.vtt.store.isAutomationHost, gm: !!window.vtt.store.isGM }`);
  out.poleReload = a2;
  ck('poste continua tombado após recarregar', a2.ang > 1.4 && a2.ang < 1.65 && a2.w === 'toppled', a2);
  await page.screenshot({ path: outDir + '/poste-recarregado.png' });
  // cerca: golpe pesado direto (dano pelo servidor)
  const fence = await ev(page, `
    const app = window.vtt, st = app.store;
    await st.interact(${JSON.stringify(ids.fence)}, 'damage', { amount: 500, type: 'impacto', by: 'veículo', dir: [1, 0] });
    await new Promise(r => setTimeout(r, 1500));
    const e = st.entity(${JSON.stringify(ids.fence)});
    const v = app.scenes.view(e.id);
    const q = v?.content?.quaternion;
    return { wreck: e.wreck || null, ang: q ? 2 * Math.acos(Math.min(1, Math.abs(q.w))) : null };`);
  out.fence = fence;
  ck('cerca tomba para o lado (±normal)', fence.wreck?.s === 'toppled' && Math.abs(Math.abs(fence.wreck.dir[1]) - 1) < 0.01 && fence.ang > 1.4, fence);

  // ------------------------------------------------------------------ 2.3b atropelamento: throwMul 0 × 1 × 3
  const setMul = v => ev(page, `await window.vtt.socket.request('room.settings', { changes: { 'vehicles.throwMul': ${v} } }); await new Promise(r => setTimeout(r, 400)); return window.vtt.vehicles.throwMul;`);
  const victims = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const mk = (n, x) => createEntity('token', { name: n, position: [x, 0, 150], size: [0.8, 1.7] });
    await st.createEntities([mk('Vitima0', -60), mk('Vitima1', -20), mk('Vitima3', 20)]);
    await new Promise(r => setTimeout(r, 1500));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const setPv = async n => { const a = st.actor(st.entity(E(n)).actorId); await app.socket.request('actor.update', { id: a.id, changes: { 'data.pv': { value: 200, max: 200 } } }); };
    for (const n of ['Vitima0', 'Vitima1', 'Vitima3']) await setPv(n);
    await new Promise(r => setTimeout(r, 800));
    return { v0: E('Vitima0'), v1: E('Vitima1'), v3: E('Vitima3') };`);
  const runOver = async (mul, vid, x) => {
    const m = await setMul(mul);
    const hpG = () => ev(page, `const st = window.vtt.store; const e = st.entity(${JSON.stringify(vid)}); return st.actor(e.actorId)?.data?.pv?.value ?? e.stats?.hp?.value ?? null`);
    const hpB = await hpG();
    const r = await ev(pp, DRV + `
      const vid = ${JSON.stringify(vid)};
      window.__rag = []; if (!window.__ragWrapped) { window.__ragWrapped = true; const o = app.socket.request.bind(app.socket); app.socket.request = (t, p) => { const pr = o(t, p); if (t === 'gore.ragdoll' || t === 'veh.runover') pr.then(r => window.__rag.push([t, r]), e => window.__rag.push([t, 'ERR ' + e.message])); return pr; }; }
      const tk0 = st.entity(vid), p0 = tk0.position.slice(), hp0 = (st.actor(tk0.actorId)?.data?.pv?.value ?? null);
      put(${x}, 128, 0, 14);
      const t0 = Date.now(); let maxZ = -1e9, minV = 99; let lieSeen = false;
      while (Date.now() - t0 < 9500) {
        await new Promise(r => requestAnimationFrame(r)); maxZ = Math.max(maxZ, sim.z);
        if (Date.now() - t0 < 2200) minV = Math.min(minV, sim.speed);
        if (Date.now() - t0 > 2600) { sim.vx = 0; sim.vz = 0; sim.speed = 0; } // para o carro depois do atropelo (não passa de novo pela vítima)
        if (st.entity(vid).pose === 'lie') lieSeen = true;
      }
      const tk = st.entity(vid);
      return { p0, p: tk.position.slice(), d: Math.hypot(tk.position[0] - p0[0], tk.position[2] - p0[2]), hp0, hp: st.actor(tk.actorId)?.data?.pv?.value ?? null, pose: tk.pose || null, lieSeen, minV: +minV.toFixed(1), maxZ: +maxZ.toFixed(1), mul: ${m}, rag: window.__rag };`, 90000);
    r.hp0 = hpB; r.hp = await hpG();
    return r;
  };
  const r0 = await runOver(0, victims.v0, -60);
  out.run0 = r0;
  ck('throwMul 0: dano mas sem arremesso e o carro passa por cima', r0.hp < r0.hp0 && r0.d < 1 && !r0.lieSeen && r0.maxZ > 135 && r0.minV > 8, r0);
  const r1 = await runOver(1, victims.v1, -20);
  out.run1 = r1;
  const r3 = await runOver(3, victims.v3, 20);
  out.run3 = r3;
  ck('throwMul 1: arremessa e a vítima levanta', r1.lieSeen && r1.d > 2 && r1.pose === null && r1.hp < r1.hp0, r1);
  ck('throwMul 3 arremessa mais longe que 1', r3.lieSeen && r3.d > r1.d * 1.5 && r3.pose === null, [r1.d, r3.d]);
  await setMul(1);

  // ------------------------------------------------------------------ 2.3c explosão
  const D = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const hp = v => ({ hp: { value: v, max: v } });
    await st.createEntities([
      createEntity('prop', { name: 'CarroB', primitive: 'veh:sedan', position: [-100, 0, 0], rotation: [0, 0, 0], explosive: { radius: 6, power: 40, fuse: 5 } }),
      createEntity('token', { name: 'Piloto', position: [-98, 0, 0], size: [0.8, 1.7], stats: hp(100) }),
      createEntity('token', { name: 'Passageiro', position: [-102, 0, 0], size: [0.8, 1.7], stats: hp(100) }),
      createEntity('token', { name: 'Perto', position: [-100, 0, 4.5], size: [0.8, 1.7], stats: hp(100) }),
      createEntity('token', { name: 'Longe', position: [-100, 0, 20], size: [0.8, 1.7], stats: hp(100) }),
    ]);
    await new Promise(r => setTimeout(r, 2500));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    for (const n of ['Piloto', 'Passageiro', 'Perto', 'Longe']) { const a = st.actor(st.entity(E(n)).actorId); await app.socket.request('actor.update', { id: a.id, changes: { 'data.pv': { value: 100, max: 100 } } }); }
    await new Promise(r => setTimeout(r, 800));
    const V = app.vehicles, car = E('CarroB');
    for (let i = 0; i < 120 && !V.manager.metaOf(car); i++) await new Promise(r => setTimeout(r, 250));
    const a = await V.enter(E('Piloto'), car, 0).then(r => r?.result, e => String(e));
    const b = await V.enter(E('Passageiro'), car, 1).then(r => r?.result, e => String(e));
    await new Promise(r => setTimeout(r, 3500));
    window.__boom = 0; const hb = app.fxHandlers.get('destr.boom');
    app.registerFx('destr.boom', (fx, m) => { window.__boom++; return hb?.(fx, m); });
    return { car, pil: E('Piloto'), pas: E('Passageiro'), perto: E('Perto'), longe: E('Longe'), enter: [a, b] };`, 120000);
  out.D = D;
  const hpOfTok = id => `const st = window.vtt.store; return st.actor(st.entity(${JSON.stringify(id)})?.actorId)?.data?.pv?.value ?? null`;
  // PV do carro a 0
  const t0 = Date.now();
  await ev(page, `await window.vtt.store.interact(${JSON.stringify(D.car)}, 'damage', { amount: 5000, by: 'colisão' }); return true`);
  await sleep(1500);
  const doom = await ev(page, `
    const e = window.vtt.store.entity(${JSON.stringify(D.car)});
    return { doom: e.vehicle?.doom || null, wreck: !!e.vehicle?.wreck, burn: e.burn || null, riders: ['${D.pil}', '${D.pas}'].map(id => window.vtt.store.entity(id)?.vehicleId || null), banner: [...document.querySelectorAll('div')].some(d => /explode em/.test(d.textContent) && d.style.position === 'fixed' && d.style.display !== 'none') };`);
  out.doom = doom;
  ck('PV 0: prestes a explodir (pavio do mestre = 5 s), sem ejetar nem destruir', doom.doom && doom.doom.fuse === 5000 && !doom.wreck && doom.burn?.fuse === 5000 && doom.riders.every(r => r === D.car), doom);
  ck('aviso visível com contagem', doom.banner);
  await page.screenshot({ path: outDir + '/explosao-aviso.png' });
  // o piloto sai: desvincula na hora (sem animação) e se afasta; o "Perto" fica ao lado do carro; "Longe" a 20 m
  const tx = Date.now();
  const ex = await ev(page, `
    const app = window.vtt, st = app.store;
    const t0 = performance.now();
    const r = await app.vehicles.exit(${JSON.stringify(D.pil)});
    const e = st.entity(${JSON.stringify(D.pil)});
    const ms = Math.round(performance.now() - t0);
    return { ms, vehicleId: e.vehicleId || null, board: e.board || null, pos: e.position, result: r?.result };`);
  out.exit = ex;
  ck('sair do veículo em chamas desvincula na hora (sem board)', !ex.vehicleId && !ex.board && ex.ms < 1500, ex);
  // o piloto corre para longe (>= 15 m); o passageiro continua dentro (será ejetado deitado)
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(D.pil)}, { position: [-85, 0, 8] }); return true`);
  const hpBefore = {};
  for (const [k, id] of Object.entries({ pil: D.pil, pas: D.pas, perto: D.perto, longe: D.longe })) hpBefore[k] = await ev(page, hpOfTok(id));
  // espera a detonação (5 s de pavio a partir de PV 0) + folga
  await sleep(Math.max(0, 9000 - (Date.now() - t0)));
  await sleep(2500);
  const after = {};
  for (const [k, id] of Object.entries({ pil: D.pil, pas: D.pas, perto: D.perto, longe: D.longe })) after[k] = await ev(page, hpOfTok(id));
  const fin = await ev(page, `
    const st = window.vtt.store, e = st.entity(${JSON.stringify(D.car)}), pas = st.entity(${JSON.stringify(D.pas)});
    return { wreck: e.vehicle?.wreck || false, boom: e.wreck?.boom || false, ws: e.wreck?.s || null, doom: e.vehicle?.doom || null, pasVeh: pas.vehicleId || null, pasPose: pas.pose || null, pasPos: pas.position, booms: window.__boom };`);
  out.fin = fin; out.hp = { before: hpBefore, after };
  await page.screenshot({ path: outDir + '/explosao-depois.png' });
  ck('detonou uma vez só', fin.boom === true && fin.booms === 1, fin);
  ck('quem estava no raio levou dano (Perto e Passageiro)', after.perto < hpBefore.perto && after.pas < hpBefore.pas, { hpBefore, after });
  ck('fora do raio não levou dano (Piloto que saiu e Longe)', after.pil === hpBefore.pil && after.longe === hpBefore.longe, { hpBefore, after });
  ck('passageiro ejetado deitado', !fin.pasVeh && fin.pasPose === 'lie' || after.pas <= 0, fin);

  out.warns = msgs.filter(m => /destru|dano|runover|atrop|veh/i.test(m)).slice(0, 10);
  const errs = msgs.filter(m => /pageerror|\[P error\]/.test(m) && !/favicon|ERR_|Failed to load resource|WebGL|GPU/i.test(m));
  out.errors = errs.slice(0, 8);
  out.pass = Object.values(out.checks).every(Boolean) && errs.length === 0;
  await P.ctx.close();
  return out;
}
