// V9 (3.2e/f) no jogo — trânsito vivo e semáforos, numa cidade gerada (cidade moderna média de dia, por padrão):
//  frota (carros-entidade com motorista), lente acesa = stateOf em 2 clientes, carro parado antes da faixa no vermelho
//  com luz de freio, setas piscando, colisão com carro parado e andando (caminho 'dyn', sem refazer os segmentos),
//  carona pelo menu, roubo com F, 0 programas novos em 60 s, custo (desenhos e JS por quadro, trânsito x sem trânsito),
//  painel do mestre e prints. TYPE/SIZE/SEED por ambiente.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { writeFileSync } from 'node:fs';

const ONLY_COST = process.env.ONLY === 'custo'; // só monta a cidade e mede o custo
const NO_COST = process.env.ONLY === 'func';   // tudo menos o custo
const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4);

// utilidades na página (idempotente)
const LIB = `
  const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
  const TL = await import('/js/shared/trafficLights.js'), CG = await import('/js/build/cyberGraph.js');
  const rows = () => (app.trafficCyber.rows || []).filter(([, q]) => !q.fly);
  const nowS = () => app.socket.serverNow();
  /** Cruzamento com luz à frente do carro: { n, i, axis, along, gap (frente do carro até a borda de fora da faixa) }. */
  const ahead = (id, q) => {
    const e = st.entity(id), dx = Math.sin(q.yaw), dz = Math.cos(q.yaw), axis = Math.abs(dx) > Math.abs(dz) ? 0 : 1, L = CG.dimsOf(e.primitive)[0];
    let best = null;
    st.scene.traffic.nodes.forEach((n, i) => {
      if (!n[3]) return;
      const along = (n[0] - q.x) * dx + (n[1] - q.z) * dz, lat = Math.abs((n[0] - q.x) * -dz + (n[1] - q.z) * dx);
      if (along <= 0 || along > 30 || lat > 9 || (best && along >= best.along)) return;
      best = { n, i, axis, along, L, gap: along - ((axis ? n[6] : n[5]) + 2.7) - L / 2 };
    });
    return best;
  };
  const stoppedAtRed = () => {
    const out = [];
    for (const [id, q] of rows()) {
      if (q.v > 0.05) continue;
      const a = ahead(id, q); if (!a) continue;
      const s = TL.stateOf(a.n, a.axis, nowS());
      if (s !== 'G' && a.gap > -0.2 && a.gap < 1.2) out.push({ id, q, ...a, s, left: TL.leftMs(a.n, a.axis, nowS()) });
    }
    return out;
  };
`;
const run = (page, code, timeout = 120000) => mainEval(page, LIB + code, timeout).then(r => { if (!r.ok) throw new Error(r.e); return r.r; });

// lente acesa = stateOf (hora do servidor), fora da janela de 600 ms em volta de uma troca; e a cor gravada na malha
const LAMPS = `
  const out = { compared: 0, wrong: [], colors: 0, badColor: 0, seen: {} };
  const mode = TL.lightMode(st.state.settings, st.scene.traffic);
  for (let k = 0; k < 24; k++) {
    for (const h of app.trafficLights.heads) {
      const v = app.scenes.view(h.id);
      if (!v || v._lodHidden || !v.root.parent) continue;
      const t = nowS();
      const want = at => h.ped ? (mode === 'auto' ? (TL.canWalk(h.node, h.axis, at) ? 'G' : 'R') : 'OFF') : TL.stateOf(h.node, h.axis, at, mode);
      if (want(t - 450) !== want(t + 150)) continue;
      out.compared++; out.seen[(h.ped ? 'ped' : 'car') + h.state] = 1;
      if (h.state !== want(t)) { if (out.wrong.length < 5) out.wrong.push({ h: h.state, want: want(t), ped: h.ped }); else out.wrong.push(0); continue; }
      const i = app.trafficLights.instance(h.i);
      if (h.state !== 'OFF') { out.colors++; const [r, g] = i.color; const ok = h.state === 'G' ? g > r : h.state === 'R' ? r > g * 3 : r > g && g > r * 0.2; if (!ok || !i.scale) out.badColor++; }
    }
    await wait(500);
  }
  out.wrong = { n: out.wrong.length, ex: out.wrong.slice(0, 5) };
  return out;
`;

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {}, scene: { TYPE, SIZE, SEED } };
  const ck = (k, ok, extra) => { out.checks[k] = !!ok; if (extra !== undefined) out[k] = extra; writeFileSync(outDir + '/parcial.json', JSON.stringify(out, null, 1)); };
  // contadores de desenho e de JS por quadro (como em y9_f2_vila_custo)
  await page.addInitScript(() => {
    const c = window.__c = { draws: 0, js: [], per: [], on: false }, P = WebGL2RenderingContext.prototype, raf = window.requestAnimationFrame.bind(window);
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = P[k]; P[k] = function (...a) { c.draws++; return f.apply(this, a); }; }
    let fr = -1, acc = 0;
    window.requestAnimationFrame = cb => raf(t => { if (t !== fr) { if (c.on && fr >= 0) { c.js.push(acc); c.per.push(c.draws); } c.draws = 0; acc = 0; fr = t; } const s = performance.now(); try { cb(t); } finally { acc += performance.now() - s; } });
  });
  const room = await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const setup = await run(page, `
    const t = window.__t; await t.quality('alta');
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await wait(1500);
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false });
    const m = g.map, flat = {};
    for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false; flat['vision.globalLight'] = true; flat.traffic = m.scene.traffic; flat.bounds = m.scene.bounds;
    await st.updateScene(st.viewSceneId, flat);
    await app.socket.request('scene.activate', { id: st.viewSceneId }, 20000);
    let worst = 0, last = performance.now(), on = true;
    const fl = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (on) requestAnimationFrame(fl); }; requestAnimationFrame(fl);
    for (let i = 0; i < 60 && (rows().length < 1 || !app.trafficLights.stats.ready); i++) await wait(500);
    await wait(20000); on = false;
    return { sid: st.viewSceneId, target: m.scene.traffic.target, bounds: m.scene.bounds.size, nodes: m.scene.traffic.nodes.length, worstFrameLoadMs: Math.round(worst), lights: app.trafficLights.stats, createMs: g.createMs };
  `, 900000);
  out.setup = setup;
  const fleet = await run(page, `
    const r = rows();
    const bad = r.filter(([id]) => { const e = st.entity(id); return !e?.vehicle?.traffic || !app.vehicles.manager.driverOf(id)?.npc || !app.vehicles.manager.handleOf(id); }).length;
    const prog = app.engine.renderer.info.programs.map(p => p.cacheKey);
    let seg = 0; const o = app.scenes.rebuildSegments; app.scenes.rebuildSegments = function (...a) { seg++; return o.apply(this, a); };
    const A = new Map(r); await wait(10000);
    app.scenes.rebuildSegments = o;
    const moved = rows().filter(([id, q]) => A.has(id) && Math.hypot(q.x - A.get(id).x, q.z - A.get(id).z) > 2).length;
    // o desenho segue o último quadro do servidor
    let off = 0; for (const [id, q] of rows()) { const p = app.scenes.view(id).root.position; off = Math.max(off, Math.hypot(p.x - q.x, p.z - q.z) - q.v * 0.35); }
    return { cars: r.length, bad, moved, rebuilds10s: seg, drawOffM: +off.toFixed(2), programs: prog.length };
  `);
  ck('frota: carros-entidade com motorista, na quantidade do mapa', fleet.cars === setup.target && !fleet.bad && fleet.moved >= 2, fleet);
  ck('carro andando não refaz os segmentos de colisão', fleet.rebuilds10s <= 2);

  if (!ONLY_COST) {
  // ---------------------------------------------------------------- 2º cliente (jogadora) e lentes
  const P = await joinAsPlayer(browser, base, room, 'Jogadora', msgs);
  await P.page.waitForTimeout(20000);
  const [lg, lp] = await Promise.all([run(page, LAMPS), run(P.page, LAMPS)]);
  ck('lente acesa = stateOf (mestre)', lg.compared > 100 && !lg.wrong.n && lg.colors > 50 && !lg.badColor, lg);
  ck('lente acesa = stateOf (jogadora)', lp.compared > 100 && !lp.wrong.n && !lp.badColor, lp);

  // ---------------------------------------------------------------- 60 s: parados no vermelho, setas, colisão, programas
  const watch = await run(page, `
    const THREE = await import('three');
    const t0 = performance.now(), red = new Map(), over = [], sig = new Map(), col = { still: 0, moving: 0, crossed: [], stops: 0 };
    const prog0 = new Set(app.engine.renderer.info.programs.map(p => p.cacheKey));
    // regra do projeto: nenhum programa compilado DENTRO do desenho do jogo (o aquecimento assíncrono, compileAsync, não trava quadro)
    const inFrame = [], PF = app.engine.postfx, o0 = PF.render, R0 = app.engine.renderer;
    PF.render = function (...a) { const n = R0.info.programs.length, last = R0.info.programs[n - 1]; try { return o0.apply(this, a); } finally { if (R0.info.programs.length > n || R0.info.programs[R0.info.programs.length - 1] !== last) for (const p of R0.info.programs.slice(n)) inFrame.push(p.cacheKey.slice(0, 80)); } };
    const fake = { id: 'sonda', kind: 'token', size: [0.8, 1.7] };
    while (performance.now() - t0 < 60000) {
      for (const c of stoppedAtRed()) {
        if (red.has(c.id)) continue;
        const lamp = app.vehicles.manager.handleOf(c.id)?.parts.lamps.tail, m = Array.isArray(lamp) ? lamp[0] : lamp;
        red.set(c.id, { gap: +c.gap.toFixed(2), state: c.s, brakeBit: !!(c.q.bits & 1), rtBrake: !!app.vehicles.manager.rt.get(c.id)?.brake, mat: m?.material?.name || m?.material?.uuid });
      }
      for (const [id, q] of rows()) {
        // parado sobre a faixa com o sinal fechado (fora as conversões, que esperam dentro do cruzamento)
        const a = ahead(id, q);
        if (a && q.v < 0.05 && a.gap < -0.6 && a.along > (a.axis ? a.n[6] : a.n[5]) + 1 && TL.stateOf(a.n, a.axis, nowS()) === 'R' && !(q.bits & 6)) over.push({ id, gap: +a.gap.toFixed(2) });
        if (q.bits & 14) {
          const h = app.vehicles.manager.handleOf(id), side = q.bits & 2 ? h?.parts.lamps.sigL : h?.parts.lamps.sigR, m = Array.isArray(side) ? side[0] : side;
          if (m) { if (!sig.has(id)) sig.set(id, new Set()); sig.get(id).add(m.material.uuid); }
        }
        // sonda: uma pessoa vindo de 3,5 m ao lado tenta atravessar o carro (física do andar)
        const px = Math.cos(q.yaw), pz = -Math.sin(q.yaw), from = [q.x + px * 3.5, q.y, q.z + pz * 3.5], to = [q.x - px * 3.5, q.y, q.z - pz * 3.5];
        if (!app.scenes.view(id)) continue;
        const p = app.vehicles.manager.rt.get(id), v = app.scenes.view(id).root.position;
        const f2 = [v.x + px * 3.5, v.y, v.z + pz * 3.5], t2 = [v.x - px * 3.5, v.y, v.z - pz * 3.5];
        const r = app.physics.constrain(fake, f2, t2);
        const lat = (r[0] - v.x) * px + (r[2] - v.z) * pz;
        q.v < 0.05 ? col.still++ : col.moving++;
        if (lat < 0.5) col.crossed.push({ id, v: q.v, lat: +lat.toFixed(2) }); else col.stops++;
      }
      await wait(200);
    }
    PF.render = o0;
    const prog1 = app.engine.renderer.info.programs.map(p => p.cacheKey);
    return { inFrame, red: [...red.values()], over: { n: over.length, ex: over.slice(0, 3) }, blinking: [...sig.values()].filter(s => s.size > 1).length, signalled: sig.size, col: { still: col.still, moving: col.moving, crossed: col.crossed.length, ex: col.crossed.slice(0, 4) }, newPrograms: prog1.filter(k => !prog0.has(k)).map(k => k.slice(0, 120)) };
  `, 180000);
  ck('carro parado ANTES da faixa no vermelho, com freio', watch.red.length >= 1 && watch.red.every(r => r.brakeBit && r.rtBrake) && !watch.over.n, { red: watch.red.slice(0, 6), over: watch.over });
  ck('setas piscam no carro', watch.blinking >= 1, { blinking: watch.blinking, signalled: watch.signalled });
  ck('pessoa não atravessa carro parado nem andando', watch.col.still > 20 && watch.col.moving > 20 && !watch.col.crossed, watch.col);
  ck('0 programas compilados em quadro de jogo em 60 s', !watch.inFrame.length, { emQuadro: watch.inFrame.slice(0, 5), aquecidosForaDoQuadro: watch.newPrograms.length });

  // ---------------------------------------------------------------- prints: cruzamento com carros no vermelho e semáforo
  const shot = await run(page, `
    let best = null;
    for (let i = 0; i < 300 && !best; i++) {
      const s = stoppedAtRed().filter(c => c.left > 6000);
      if (s.length) { const per = {}; for (const c of s) (per[c.i] ||= []).push(c); best = Object.values(per).sort((a, b) => b.length - a.length)[0]; }
      if (!best) await wait(200);
    }
    if (!best) return null;
    const c = best[0], n = c.n, dx = Math.sin(c.q.yaw), dz = Math.cos(c.q.yaw);
    window.__shot = { n, dx, dz, axis: c.axis, id: c.id };
    window.__t.cam(c.q.x - dx * 9 + dz * 1.5, 4.2, c.q.z - dz * 9 - dx * 1.5, n[0], 1.6, n[1]); // atrás de quem espera: o carro, o freio e o sinal dele
    return { stopped: best.length, left: c.left };
  `);
  out.shot = shot;
  await page.waitForTimeout(1800);
  await page.screenshot({ path: outDir + '/cruzamento_dia.png' });
  await run(page, `
    const s = window.__shot || { n: st.scene.traffic.nodes.find(n => n[3]), axis: 0 };
    const h = app.trafficLights.heads.filter(h => !h.ped && h.axis === s.axis).sort((a, b) => Math.hypot(a.x - s.n[0], a.z - s.n[1]) - Math.hypot(b.x - s.n[0], b.z - s.n[1]))[0];
    window.__head = h;
    window.__t.cam(h.x + Math.sin(h.ry) * 4 + Math.cos(h.ry) * 0.8, 3.2, h.z + Math.cos(h.ry) * 4 - Math.sin(h.ry) * 0.8, h.x, 3.0, h.z);
    return 1;`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: outDir + '/semaforo_perto.png' });
  await run(page, `const n = (window.__shot || {}).n || st.scene.traffic.nodes.find(n => n[3]); window.__t.cam(n[0], 55, n[1] + 14, n[0], 0, n[1]); return 1;`);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: outDir + '/visao_de_cima.png' });

  // ---------------------------------------------------------------- andar de verdade contra um carro parado
  const walk = await run(page, `
    const { createEntity } = await import('/js/shared/entities.js'), THREE = await import('three');
    await app.socket.request('room.settings', { changes: { 'traffic.on': false } });
    let hit = null;
    for (let i = 0; i < 40 && !hit; i++) { await wait(250); hit = rows().find(([, q]) => q.v === 0); }
    if (!hit) return { lat: -99, vs: rows().map(([, q]) => q.v), cfg: st.state.settings.traffic };
    const [id, q] = hit;
    const px = Math.cos(q.yaw), pz = -Math.sin(q.yaw);
    const tok = createEntity('token', { name: 'Anda', position: [q.x + px * 4, q.y, q.z + pz * 4], size: [0.8, 1.7] });
    tok.id = 'qaAnda' + Date.now();
    await st.createEntities([tok]);
    await wait(2500);
    app.cameras.setMode('follow', { view: app.scenes.view(tok.id) }); await wait(800);
    app.cameras.followMoveInput = () => new THREE.Vector3(-px, 0, -pz);
    await wait(3500);
    delete app.cameras.followMoveInput;
    await wait(500);
    const p = app.scenes.view(tok.id).displayPos, c = app.scenes.view(id).root.position;
    const lat = (p.x - c.x) * px + (p.z - c.z) * pz;
    app.cameras.setMode('orbit');
    await st.deleteEntities([tok.id]);
    await app.socket.request('room.settings', { changes: { 'traffic.on': true } });
    return { lat: +lat.toFixed(2), start: 4 };
  `);
  ck('andando em 3ª pessoa, para na lataria do carro parado', walk.lat > 0.7 && walk.lat < 2.5, walk);

  // ---------------------------------------------------------------- carona (menu) e roubo (F)
  const pid = await run(P.page, `return st.user.id;`);
  const pick = (avoid = '') => run(page, `
    const { createEntity } = await import('/js/shared/entities.js');
    let c = null;
    for (let i = 0; i < 400 && !c; i++) { c = stoppedAtRed().filter(c => c.left > 7000 && c.id !== '${avoid}')[0]; if (!c) await wait(200); }
    if (!c) return null;
    const px = Math.cos(c.q.yaw), pz = -Math.sin(c.q.yaw);
    const tok = createEntity('token', { name: 'Heroína', position: [c.q.x + px * 2.1, c.q.y, c.q.z + pz * 2.1], size: [0.8, 1.7], ownerIds: ['${pid}'] });
    tok.id = 'qaHero' + Date.now();
    await st.createEntities([tok]);
    return { car: c.id, tok: tok.id, left: c.left };
  `);
  const ride = await pick();
  let rider = null;
  if (ride) {
    rider = await run(P.page, `
      for (let i = 0; i < 40 && !app.scenes.view('${ride.tok}'); i++) await wait(100);
      app.cameras.setMode('follow', { view: app.scenes.view('${ride.tok}') }); await wait(300);
      const car = st.entity('${ride.car}'), items = [];
      for (const fn of app.contextMenuProviders) { try { items.push(...(fn({ entity: car }) || [])); } catch { } }
      const seats = items.filter(i => i && /^Entrar — /.test(i.label || ''));
      const seat = seats[seats.length - 1];
      if (!seat) return { labels: items.map(i => i?.label) };
      seat.action();
      await wait(1500);
      const t = st.entity('${ride.tok}');
      const before = app.scenes.view('${ride.car}').root.position.clone();
      for (let i = 0; i < 80 && app.scenes.view('${ride.car}').root.position.distanceTo(before) < 4; i++) await wait(500); // espera o verde (até 40 s)
      await wait(2000);
      const after = app.scenes.view('${ride.car}').root.position, tp = app.scenes.view('${ride.tok}').displayPos;
      return { label: seat.label, vehicle: t.vehicleId === '${ride.car}', seat: t.seat, traffic: !!st.entity('${ride.car}').vehicle?.traffic, carMoved: +before.distanceTo(after).toFixed(1), tokToCar: +tp.distanceTo(after).toFixed(1) };
    `);
    await run(page, `await st.deleteEntities(['${ride.tok}']); return 1;`);
  }
  ck('carona: escolhe o banco no menu, o carro segue no trânsito e leva junto', rider?.vehicle && rider.seat > 0 && rider.traffic && rider.carMoved > 3 && rider.tokToCar < 3, rider);
  const rob = await pick(ride?.car);
  let robbed = null;
  if (rob) {
    await run(P.page, `
      for (let i = 0; i < 40 && !app.scenes.view('${rob.tok}'); i++) await wait(100);
      app.cameras.setMode('follow', { view: app.scenes.view('${rob.tok}') }); return 1;`);
    await P.page.waitForTimeout(500);
    await P.page.keyboard.press('f');
    await P.page.waitForTimeout(3500);
    robbed = await run(page, `
      const t = st.entity('${rob.tok}'), car = st.entity('${rob.car}');
      const riders = app.vehicles.manager.ridersOf('${rob.car}').map(r => ({ id: r.id, npc: r.npc?.role || null, seat: r.seat }));
      return { vehicle: t.vehicleId === '${rob.car}', seat: t.seat, traffic: !!car.vehicle?.traffic, riders, inRows: rows().some(([id]) => id === '${rob.car}') };`);
    await P.page.screenshot({ path: outDir + '/roubo_jogadora.png' });
  }
  ck('roubo com F: o motorista sai, o jogador assume, o carro deixa o trânsito', robbed?.vehicle && robbed.seat === 0 && !robbed.traffic && !robbed.inRows && robbed.riders.every(r => !r.npc), robbed);
  await P.ctx.close();

  // ---------------------------------------------------------------- painel do mestre
  await run(page, `app.cameras.setMode('orbit'); return 1;`);
  const tab = page.locator('[title="Trânsito"]').first();
  if (await tab.count()) await tab.click();
  await page.waitForTimeout(800);
  const panel = await page.evaluate(() => ({ controls: [...document.querySelectorAll('[data-tr]')].map(e => e.dataset.tr) })).catch(() => null);
  ck('painel do mestre com os controles', panel && ['on', 'max', 'lights', 'carjack'].every(k => panel.controls.includes(k)), panel);
  await page.screenshot({ path: outDir + '/painel.png' });

  // ---------------------------------------------------------------- noite
  await run(page, `await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22.5, 'environment.skyPreset': 'night', 'environment.ambient': 0.7 }); return 1;`);
  await page.waitForTimeout(6000);
  await run(page, `
    let c = null;
    for (let i = 0; i < 300 && !c; i++) { c = stoppedAtRed().filter(c => c.left > 6000)[0]; if (!c) await wait(200); }
    const s = c ? { n: c.n, x: c.q.x, z: c.q.z, dx: Math.sin(c.q.yaw), dz: Math.cos(c.q.yaw) } : { n: st.scene.traffic.nodes.find(n => n[3]), dx: 0, dz: 1 };
    s.x ??= s.n[0]; s.z ??= s.n[1];
    window.__t.cam(s.x - s.dx * 12 + s.dz * 6, 6.5, s.z - s.dz * 12 - s.dx * 6, s.n[0], 1.5, s.n[1]);
    return 1;`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: outDir + '/cruzamento_noite.png' });
  await run(page, `await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 15.5, 'environment.skyPreset': 'afternoon', 'environment.ambient': 1 }); return 1;`);

  }
  // ---------------------------------------------------------------- custo: trânsito ligado, desligado e sem os carros
  if (!NO_COST) {
  await page.waitForTimeout(8000);
  const COST = `
    const c = window.__c, q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * p)]; };
    const n = st.scene.traffic.nodes.filter(n => n[3]), mid = n[n.length >> 1];
    const views = { rua: [[mid[0] - 22, 4, mid[1] + 3], [mid[0], 1, mid[1]]], alto: [[mid[0] + 35, 40, mid[1] + 45], [mid[0], 0, mid[1]]], cruzamento: [[mid[0] + 12, 10, mid[1] + 18], [mid[0], 0, mid[1]]] };
    const measure = async () => {
      const o = {};
      for (const [k, [p, t]] of Object.entries(views)) {
        window.__t.cam(...p, ...t); await wait(2500);
        c.js.length = c.per.length = 0; c.on = true; const t0 = performance.now(); await wait(6000); c.on = false;
        o[k] = { fps: +(1000 * c.js.length / (performance.now() - t0)).toFixed(1), js_p10: +q(c.js, .1).toFixed(2), js_p50: +q(c.js, .5).toFixed(2), desenhos: q(c.per, .5) };
      }
      return o;
    };
  `;
  const onoff = await run(page, COST + `
    const out = { on: [], off: [] };
    for (let k = 0; k < ${ONLY_COST ? 4 : 2}; k++) {
      await app.socket.request('room.settings', { changes: { 'traffic.on': true } }); await wait(3000); out.on.push(await measure());
      await app.socket.request('room.settings', { changes: { 'traffic.on': false } }); await wait(2000); out.off.push(await measure());
    }
    out.server = await app.socket.request('traffic.stats', {});
    return out;`, 400000);
  const bare = await run(page, COST + `
    const ids = [];
    for (const e of Object.values(st.scene.entities)) if (e.vehicle?.traffic) { ids.push(e.id, ...app.vehicles.manager.ridersOf(e.id).map(t => t.id)); }
    await st.deleteEntities(ids); await wait(4000);
    return { removed: ids.length, a: await measure(), b: await measure() };`, 400000);
  const avg = (l, v, k) => l.reduce((s, m) => s + m[v][k], 0) / l.length;
  const cost = {};
  for (const v of ['rua', 'alto', 'cruzamento']) {
    cost[v] = {};
    for (const k of ['fps', 'js_p10', 'js_p50', 'desenhos']) cost[v][k] = { ligado: +avg(onoff.on, v, k).toFixed(2), desligado: +avg(onoff.off, v, k).toFixed(2), semCarros: +avg([bare.a, bare.b], v, k).toFixed(2) };
  }
  out.cost = { ...cost, server: onoff.server, removed: bare.removed };
  const vs = ref => Object.values(cost).every(c => c.desenhos.ligado <= c.desenhos[ref] * 1.15 && c.js_p50.ligado - c.js_p50[ref] <= 1.0 && c.fps.ligado >= c.fps[ref] * 0.95);
  ck('custo ligado x desligado dentro da meta (desenhos ≤ +15%, JS ≤ +1 ms, FPS ≥ -5%)', vs('desligado'));
  ck('custo ligado x sem os carros dentro da meta', vs('semCarros'));
  ck('servidor: trânsito ≤ 1,0 ms em média', onoff.server.avgMs <= 1.0);
  }

  out.errors = msgs.filter(m => /pageerror|\[error\]|\[veículos\]|\[trânsito\]|\[mod |\[cena\]/.test(m)).slice(0, 8);
  ck('sem erros de página', !out.errors.length);
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
