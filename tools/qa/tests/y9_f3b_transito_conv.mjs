// V9 (3.2e/f) no jogo — conversão de cena salva para o trânsito vivo (mods/trafficPanel.js):
//  A) cyberpunk salvo (grafo v1) aberto com 2 mestres → convertido sozinho UMA vez (uma frota só); carro com itens e
//     carro com ocupante não são tocados; reabrir → nada muda.
//  B) falha no meio (o 'done' não chega) → o que foi criado sai, o que foi tirado volta, grafo continua v1, trava solta.
//  C) cidade moderna salva sem grafo → botão "Ligar trânsito" (as ruas saem dos pisos com nome).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

const LIB = `
  const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
  const { createScene, createEntity } = await import('/js/shared/entities.js');
  const ents = sid => Object.values(st.state.scenes[sid].entities);
  const fleet = sid => ents(sid).filter(e => e.vehicle?.traffic);
  const drivers = sid => ents(sid).filter(e => e.kind === 'token' && e.npc?.role === 'driver');
  const snap = sid => ents(sid).map(e => e.id + '@' + JSON.stringify(e.position || e.a || 0)).sort().join('|');
  /** Cena nova com o mapa gerado, SEM o que o trânsito acrescentou (como um mapa salvo antigo). Não grava o grafo. */
  const oldScene = async (type, size, seed) => {
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await wait(800);
    const G = await import('/js/engine/generators.js'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js');
    const m = G.generateMap(type, { size, seed, night: false });
    const list = m.entities.filter(e => !e.vehicle?.traffic && e.npc?.role !== 'driver' && !(e.primitive === 'pack:street-corner' && !e.params?.sign));
    for (let i = 0; i < list.length; i += 150) await st.createEntities(list.slice(i, i + 150), sc.id);
    const flat = { name: m.scene.name, bounds: m.scene.bounds, 'vision.fogOfWar': false };
    for (const [s, v] of Object.entries(m.scene.environment || {})) flat['environment.' + s] = v;
    await st.updateScene(sc.id, flat);
    return { sid: sc.id, graph: m.scene.traffic };
  };
  /** O grafo de antes (v1): 5 campos por nó, 9 por aresta, faixas do eixo X espelhadas (normalizeGraph desfaz). */
  const v1 = g => ({ v: 1, nodes: g.nodes.map(n => n.slice(0, 5)), edges: g.edges.map(e => { const c = e.slice(0, 9); if (!e[7]) c[3] = 2 * g.nodes[e[0]][1] - e[3]; return c; }), ...(g.walks ? { walks: g.walks } : {}) });
  const spy = () => { if (window.__conv) return; window.__conv = []; const o = app.socket.request.bind(app.socket); app.socket.request = async (t, d, ...r) => { if (t === 'traffic.convert' && window.__failDone && d.op === 'done') { window.__conv.push({ op: 'done', forced: true }); throw new Error('falha forçada no meio'); } const res = await o(t, d, ...r); if (t === 'traffic.convert') window.__conv.push({ op: d.op, sid: d.sceneId, granted: res?.granted, reason: res?.reason }); return res; }; };
`;
const run = (page, code, timeout = 180000) => mainEval(page, LIB + code, timeout).then(r => { if (!r.ok) throw new Error(r.e); return r.r; });

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ck = (k, ok, extra) => { out.checks[k] = !!ok; if (extra !== undefined) out[k] = extra; };
  const room = await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await run(page, `await window.__t.quality('media'); spy(); return 1;`);

  // ---------------------------------------------------------------- A) v1 com 2 mestres
  const a = await run(page, `
    const s = await oldScene('cyberpunk', 'small', 4);
    window.__old = s;
    const g = s.graph, E = g.edges.find(e => e[6] > 30), mid = k => [E[2] + E[4] * E[6] * k, 0.04, E[3] + E[5] * E[6] * k];
    const withItems = createEntity('prop', { name: 'CarroComItens', primitive: 'veh:sedan', position: mid(0.35), rotation: [0, Math.atan2(E[4], E[5]), 0], vehicle: {}, inventory: { items: [{ id: 'i1', name: 'Mala', qty: 1 }] } });
    withItems.id = 'qaItens';
    const ridden = createEntity('prop', { name: 'CarroOcupado', primitive: 'veh:sedan', position: mid(0.7), rotation: [0, Math.atan2(E[4], E[5]), 0], vehicle: {} });
    ridden.id = 'qaOcupado';
    const rider = createEntity('token', { name: 'Passageira', position: mid(0.7), vehicleId: 'qaOcupado', seat: 0, pose: 'sit' });
    rider.id = 'qaPass';
    await st.createEntities([withItems, ridden, rider], s.sid);
    return { sid: s.sid, cars: fleet(s.sid).length, keep: [withItems.position, ridden.position] };
  `);
  // 2º mestre, já olhando a mesma cena antes de o grafo antigo ser gravado
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const gm2 = await ctx.newPage();
  gm2.on('pageerror', e => msgs.push('[G2 pageerror] ' + e.message));
  await gm2.goto(base + '/?room=' + room, { waitUntil: 'domcontentloaded' });
  await gm2.waitForSelector('.join-form');
  await gm2.fill('.join-form input[type=text]', 'Mestre 2');
  await gm2.check('.join-form input[type=checkbox]');
  await gm2.fill('.join-form input[type=password]:visible', 'gm123');
  await gm2.click('.join-form button[type=submit]');
  await gm2.waitForSelector('.scene-canvas', { timeout: 60000 });
  await gm2.waitForTimeout(3000);
  await run(gm2, `spy(); st.viewScene('${a.sid}'); return 1;`);
  await page.waitForTimeout(8000);
  await run(page, `await st.updateScene('${a.sid}', { traffic: v1(window.__old.graph) }); return 1;`);
  await page.waitForTimeout(30000);
  const conv = await run(page, `
    const sid = '${a.sid}', sc = st.state.scenes[sid], f = fleet(sid), d = drivers(sid);
    const byCar = d.map(t => t.vehicleId).sort().join(), cars = f.map(c => c.id).sort().join();
    const poles = {}; for (const e of ents(sid)) if (e.primitive === 'pack:street-corner') for (const s of e.params.sig || []) { const x = e.position[0] + s[0], z = e.position[2] + s[1]; let bi = -1, bd = 16; sc.traffic.nodes.forEach((n, i) => { const q = Math.hypot(n[0] - x, n[1] - z); if (q < bd) { bd = q; bi = i; } }); poles[bi] = (poles[bi] || 0) + 1; }
    const lit = sc.traffic.nodes.filter(n => n[3]).length;
    return { v: sc.traffic.v, target: sc.traffic.target, cars: f.length, drivers: d.length, matched: byCar === cars, lit, poleNodes: Object.keys(poles).length, poleMax: Math.max(0, ...Object.values(poles)),
      items: ents(sid).find(e => e.id === 'qaItens') ? st.state.scenes[sid].entities.qaItens.position : null, occupied: st.state.scenes[sid].entities.qaOcupado?.position || null, rider: st.state.scenes[sid].entities.qaPass?.vehicleId, occTraffic: !!st.state.scenes[sid].entities.qaOcupado?.vehicle?.traffic, log: window.__conv };
  `);
  const log2 = await run(gm2, `return window.__conv;`);
  const granted = conv.log.concat(log2).filter(l => l.op === 'begin' && l.granted).length;
  out.log = { gm1: conv.log, gm2: log2 };
  ck('A: cena v1 convertida uma vez só com 2 mestres (grafo v2, uma frota)', conv.v === 2 && granted === 1 && conv.cars === conv.target && conv.cars > 0 && conv.cars <= 6 && conv.drivers === conv.cars && conv.matched, { granted, ...conv, log: undefined });
  ck('A: 2 postes por cruzamento com luz, sem duplicar', conv.poleMax === 2 && conv.poleNodes === conv.lit);
  const near = (p, q) => p && Math.hypot(p[0] - q[0], p[2] - q[2]) < 0.01;
  ck('A: carro com itens e carro com ocupante intocados', near(conv.items, a.keep[0]) && near(conv.occupied, a.keep[1]) && conv.rider === 'qaOcupado' && !conv.occTraffic);
  // reabrir
  const again = await run(page, `
    const sid = '${a.sid}', ids = () => ents(sid).map(e => e.id).sort().join(), before = ids(), n = window.__conv.length;
    st.viewScene(st.state.activeSceneId); await wait(1500); st.viewScene(sid); await wait(7000);
    const r = await app.trafficPanel.convert(sid);
    return { same: ids() === before, asks: window.__conv.slice(n).map(l => l.op + ':' + (l.granted || l.reason)), r };
  `);
  await gm2.reload({ waitUntil: 'domcontentloaded' });
  await gm2.waitForTimeout(8000);
  const same2 = await run(page, `return ents('${a.sid}').filter(e => e.vehicle?.traffic).length;`);
  ck('A: reabrir não muda nada', again.same && again.r.reason === 'done' && same2 === conv.cars, { again, same2 });
  await page.screenshot({ path: outDir + '/convertida.png' });
  await ctx.close();

  // ---------------------------------------------------------------- B) falha no meio
  const b = await run(page, `
    await app.socket.request('room.settings', { changes: { 'cyberAtmos.traffic': false } });
    const s = await oldScene('cyberpunk', 'small', 7);
    await st.updateScene(s.sid, { traffic: v1(s.graph) });
    await wait(7000);
    const offStill = st.state.scenes[s.sid].traffic.v;
    const before = snap(s.sid), n = window.__conv.length, sheets = () => Object.keys(st.state.actors).length, actors0 = sheets();
    window.__failDone = true;
    await app.socket.request('room.settings', { changes: { 'cyberAtmos.traffic': true } });
    for (let i = 0; i < 60 && !window.__conv.slice(n).some(l => l.op === 'abort'); i++) await wait(500);
    await wait(2000);
    window.__failDone = false;
    const after = snap(s.sid), ops = window.__conv.slice(n).map(l => l.op + (l.forced ? ':forçada' : ':' + (l.granted || l.reason)));
    const lock = await app.socket.request('traffic.convert', { sceneId: s.sid, op: 'begin' });
    await app.socket.request('traffic.convert', { sceneId: s.sid, op: 'abort' });
    return { offStill, actors: [actors0, sheets()], same: before === after, diff: before.split('|').length - after.split('|').length, ops, v: st.state.scenes[s.sid].traffic.v, lockFree: !!lock.granted };
  `, 240000);
  ck('B: com o tráfego desligado não converte', b.offStill === 1);
  ck('B: falha no meio → desfeito, grafo continua v1 e a trava fica livre', b.same && b.v === 1 && b.actors[1] <= b.actors[0] && b.lockFree && b.ops.includes('done:forçada') && b.ops.some(o => o.startsWith('abort')), b);

  // ---------------------------------------------------------------- C) cidade sem grafo: botão
  const c = await run(page, `
    const s = await oldScene('city', 'small', 3);
    await app.socket.request('scene.activate', { id: s.sid }, 30000); // só a cena ativa é simulada
    await wait(2000);
    const r = await app.trafficPanel.convert(s.sid);
    await wait(12000);
    const rows = (app.trafficCyber.rows || []).filter(([, q]) => !q.fly);
    const A = new Map(rows); await wait(8000);
    const moved = app.trafficCyber.rows.filter(([id, q]) => A.has(id) && Math.hypot(q.x - A.get(id).x, q.z - A.get(id).z) > 2).length;
    const g = st.state.scenes[s.sid].traffic;
    return { r, v: g?.v, nodes: g?.nodes.length, edges: g?.edges.length, genEdges: s.graph.edges.length, cars: fleet(s.sid).length, drivers: drivers(s.sid).length, rows: rows.length, moved };
  `, 240000);
  ck('C: cidade salva sem grafo ganha trânsito pelo botão (carros andando)', c.r.ok && c.v === 2 && c.cars > 0 && c.drivers === c.cars && c.moved >= 1, c);

  // cidade fantasma renomeada: sem carros, semáforos piscando
  const ghost = await run(page, `
    const s = await oldScene('city', 'small', 3);
    const floors = ents(s.sid).filter(e => e.primitive === 'floor' && /^Rua/.test(e.name || '')).map(e => e.id);
    await st.updateScene(s.sid, { name: 'Vila sem nome', mood: 'horror' });
    const r = await app.trafficPanel.convert(s.sid);
    return { floors: floors.length, r, lights: st.state.scenes[s.sid].traffic?.lights, cars: fleet(s.sid).length, drivers: drivers(s.sid).length, mood: st.state.scenes[s.sid].mood };
  `, 240000);
  ck('cidade fantasma salva (mood da cena): 0 carros e semáforos piscando', ghost.r.ok && ghost.lights === 'flash' && !ghost.cars && !ghost.drivers, ghost);
  await run(page, `st.viewScene(st.state.activeSceneId); await wait(1500); return 1;`);

  // menu do veículo: tirar e pôr
  const menu = await run(page, `
    const sid = st.viewSceneId, car = fleet(sid)[0];
    const items = e => { const l = []; for (const fn of app.contextMenuProviders) { try { l.push(...(fn({ entity: e }) || [])); } catch { } } return l; };
    const out = items(st.entity(car.id)).find(i => i?.label === 'Tirar do trânsito');
    out.action(); await wait(2500);
    const off = { traffic: !!st.entity(car.id).vehicle.traffic, riders: app.vehicles.manager.ridersOf(car.id).length, inRows: app.trafficCyber.rows.some(([id, q]) => id === car.id && q.v > 0) };
    items(st.entity(car.id)).find(i => i?.label === 'Pôr no trânsito').action(); await wait(5000);
    const on = { traffic: !!st.entity(car.id).vehicle.traffic, driver: app.vehicles.manager.driverOf(car.id)?.npc?.role || null, inRows: app.trafficCyber.rows.some(([id]) => id === car.id) };
    return { off, on };
  `);
  ck('menu do veículo: tirar do trânsito e pôr de volta', !menu.off.traffic && !menu.off.riders && menu.on.traffic && menu.on.driver === 'driver' && menu.on.inRows, menu);

  out.errors = msgs.filter(m => /pageerror|\[veículos\]|\[mod |\[cena\]/.test(m)).slice(0, 8);
  ck('sem erros de página', !out.errors.length);
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
