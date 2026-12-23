// V9 (3.2e/f) — o trânsito do servidor (server/mods/cyberTraffic.js) sobre mapas gerados, sem navegador.
//  A) 5 min com 14 carros (cyberpunk, cidade moderna e Tóquio grandes): 0 avanço no vermelho, 0 sobreposição, salto
//     por passo ≤ v × 0,1 s + 5 cm, giro ≤ 12° por passo, 0 carro que some, ninguém parado mais de 90 s.
//  B) pedestres atravessando nas faixas quando podem (canWalk) e gente parada nas faixas: 0 acertos; buzina.
//  C) carro largado na pista (desvia; com pilar no meio espera de pisca-alerta), batida, roubo, reposição, ajustes do
//     mestre e a trava da conversão de cena com 2 mestres.
// Uso: node tests/y9_f3b_transito_node.mjs [minutos]
import * as L from './y9_f3b_transito_lib.mjs';
import { register } from '../../../server/mods/cyberTraffic.js';
import { planTrafficFleet } from '../../../public/js/build/trafficSetup.js';

const { G, CG, TL } = L;
const MIN = +(process.argv[2] || 5);
const results = {};
const T0 = 1e12;

function setup(type, size, seed, extra = {}) {
  const m = G.generateMap(type, { size, seed });
  return { m, ents: L.entitiesOf(m), ...extra };
}
async function start(type, size, seed, opts = {}) {
  const { m, ents } = setup(type, size, seed);
  const srv = await L.makeServer(register);
  const room = L.makeRoom(ents, m.scene.traffic, { bounds: m.scene.bounds, ...opts });
  srv.T.tickRoom(room, T0);
  return { ...srv, m, ents, room, st: srv.T.sims.get(room), now: T0 };
}
const run = (S, secs, each) => { for (let k = 0; k < secs * 10; k++) { S.now += 100; each?.(k, 'before'); S.T.tickRoom(S.room, S.now); each?.(k, 'after'); } };
const boxOf = (e, c) => { const ry = c ? c.yaw : e.rotation?.[1] || 0, [l, w] = CG.dimsOf(e.primitive); return { x: c ? c.x : e.position[0], z: c ? c.z : e.position[2], ux: Math.sin(ry), uz: Math.cos(ry), hl: l / 2 - 0.02, hw: w / 2 - 0.02 }; };
const hit = (a, b) => CG.boxesOverlap(a.x, a.z, a.ux, a.uz, a.hl, a.hw, b.x, b.z, b.ux, b.uz, b.hl, b.hw);
const hurtsOf = S => S.sent.filter(m => m.msg?.t === 'destr.hurt').flatMap(m => m.msg.list);

/** Mede as invariantes a cada quadro. */
function watch(S) {
  const prev = new Map(), still = new Map();
  const parked = Object.values(S.ents).filter(e => /^veh:/.test(e.primitive || '') && !e.vehicle?.traffic && e.position[1] < 0.5);
  const R = { red: 0, yellow: 0, crossings: 0, overlaps: 0, worstJump: 0, worstYawDeg: 0, lost: 0, maxStill: 0, cars: S.st.cars.length, dist: 0 };
  const each = (k, when) => {
    if (when !== 'after') return;
    const st = S.st, boxes = [];
    if (st.cars.length < R.cars) R.lost = R.cars - st.cars.length;
    for (const c of st.cars) {
      const E = st.net.edges[c.e], p = prev.get(c.id);
      if (!S.ents[c.id] || Math.hypot(S.ents[c.id].position[0] - c.x, S.ents[c.id].position[2] - c.z) > 1e-6) R.lost++;
      if (p) {
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        R.dist += d;
        R.worstJump = Math.max(R.worstJump, d - Math.max(p.v, c.v) * 0.1);
        let a = c.yaw - p.yaw; a -= Math.PI * 2 * Math.round(a / (Math.PI * 2));
        R.worstYawDeg = Math.max(R.worstYawDeg, Math.abs(a) * 180 / Math.PI);
        // passou a linha de parada neste quadro? (antes dela na faixa p.e; agora depois, na curva ou já na outra)
        const P = st.net.edges[p.e], line = CG.stopS(st.net, p.e, c.L);
        if (!p.curve && p.s <= line + 1e-6 && (c.e !== p.e || !!c.curve || c.s > line + 1e-6)) {
          const nd = st.net.nodes[P.t];
          if (nd[3]) { R.crossings++; const s = TL.stateOf(nd, P.axis, S.now); if (s === 'R') R.red++; else if (s === 'Y') R.yellow++; }
        }
      }
      prev.set(c.id, { x: c.x, z: c.z, yaw: c.yaw, v: c.v, e: c.e, s: c.s, curve: !!c.curve });
      const t = c.v < 0.05 ? (still.get(c.id) || 0) + 0.1 : 0;
      still.set(c.id, t); R.maxStill = Math.max(R.maxStill, t);
      boxes.push(boxOf(S.ents[c.id], c));
      void E;
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) if (hit(boxes[i], boxes[j])) R.overlaps++;
      for (const e of parked) if (hit(boxes[i], boxOf(e))) R.overlaps++;
    }
  };
  return { R, each };
}
const round = R => ({ ...R, worstJump: +R.worstJump.toFixed(3), worstYawDeg: +R.worstYawDeg.toFixed(2), maxStill: +R.maxStill.toFixed(1), dist: Math.round(R.dist) });

// A) trânsito livre
for (const [type, seed] of [['cyberpunk', 1], ['cyberpunk', 5], ['city', 2], ['japan-modern', 3]]) {
  const S = await start(type, 'large', seed);
  const w = watch(S);
  const t = performance.now();
  run(S, MIN * 60, w.each);
  const msPerTick = +((performance.now() - t) / (MIN * 600)).toFixed(3);
  const R = round(w.R);
  results[`A_${type}_${seed}`] = { ...R, msPerTick, frames: S.sent.filter(m => m.msg?.t === 'traffic.v').length,
    pass: R.cars === 14 && R.lost === 0 && R.red === 0 && R.overlaps === 0 && R.worstJump <= 0.05 && R.worstYawDeg <= 12 && R.maxStill <= 90 && R.crossings > 100 };
}

// B) pedestres nas faixas
{
  const S = await start('cyberpunk', 'medium', 4);
  const net = S.st.net, peds = [];
  // um pedestre por braço de 12 cruzamentos com semáforo: atravessa quando canWalk deixa, a 1,4 m/s
  const lit = net.nodes.map((n, i) => i).filter(i => net.nodes[i][3]).slice(0, 12);
  for (const i of lit) {
    const n = net.nodes[i];
    for (const E of net.edges.filter(e => e.t === i)) {
      const ch = CG.crossHalf(net, E.i), half = E.axis ? n[5] : n[6], along = ch + 1.5;
      const cx = n[0] - E.ux * along, cz = n[1] - E.uz * along, px = -E.uz, pz = E.ux;
      if (peds.some(p => Math.hypot(p.cx - cx, p.cz - cz) < 3)) continue;
      peds.push({ id: 'ped' + peds.length, n, axis: E.axis, cx, cz, px, pz, half: half + 1, u: -(half + 1), dir: 1, moving: false });
    }
  }
  for (const p of peds) S.ents[p.id] = { id: p.id, kind: 'token', position: [p.cx + p.px * p.u, 0.06, p.cz + p.pz * p.u], npc: {} };
  S.st.dirty = true;
  const w = watch(S);
  run(S, MIN * 60, (k, when) => {
    if (when === 'after') return w.each(k, when);
    for (const p of peds) {
      if (!p.moving && TL.canWalk(p.n, p.axis, S.now + 100, (2 * p.half) / 1.4 * 1000)) p.moving = true;
      if (!p.moving) continue;
      p.u += p.dir * 0.14;
      if (Math.abs(p.u) >= p.half) { p.u = p.dir * p.half; p.dir = -p.dir; p.moving = false; }
      S.ents[p.id].position = [p.cx + p.px * p.u, 0.06, p.cz + p.pz * p.u];
    }
  });
  const R = round(w.R);
  results.B1_pedestres_atravessando = { peds: peds.length, hurts: hurtsOf(S).length, ...R, pass: peds.length > 10 && hurtsOf(S).length === 0 && R.red === 0 && R.overlaps === 0 && R.crossings > 50 };
}
{
  // gente parada no meio de 3 faixas: os carros param antes, buzinam, ninguém é atingido
  const S = await start('cyberpunk', 'small', 2);
  const net = S.st.net;
  const lanes = net.edges.filter(e => net.nodes[e.t][3]).filter((e, i) => i % 7 === 0).slice(0, 3);
  lanes.forEach((E, i) => {
    const d = CG.crossHalf(net, E.i) + 1.5, x = E.x0 + E.ux * (E.len - d), z = E.z0 + E.uz * (E.len - d);
    S.ents['p' + i] = { id: 'p' + i, kind: 'token', position: [x, 0.06, z], npc: {} };
  });
  S.st.dirty = true;
  const w = watch(S);
  run(S, 180, w.each);
  const horns = S.sent.filter(m => m.msg?.t === 'interact' && m.msg.action === 'horn');
  results.B2_parado_na_faixa = { hurts: hurtsOf(S).length, horns: horns.filter(h => h.msg.value.on).length, off: horns.filter(h => !h.msg.value.on).length, overlaps: w.R.overlaps,
    pass: hurtsOf(S).length === 0 && horns.some(h => h.msg.value.on) && horns.some(h => !h.msg.value.on) && w.R.overlaps === 0 };
}

// C1/C2) carro largado na pista
for (const [name, mid] of [['C1_largado_desvia', false], ['C2_largado_com_pilar_espera', true]]) {
  const S = await start('cyberpunk', 'medium', 3, {});
  S.st.sc.traffic.mid = mid || undefined;
  // só um carro, numa rua reta sem avenida, com um sedã largado 20 m à frente
  const keep = S.st.cars.find(c => !S.st.net.edges[c.e].av) || S.st.cars[0];
  for (const c of S.st.cars.slice()) if (c !== keep) { delete S.ents[c.id]; delete S.ents[c.drv]; }
  S.room.state.settings.traffic = { max: 1 };
  S.st.dirty = true; run(S, 0.2);
  const c = S.st.cars[0], net = S.st.net;
  const E = net.edges.find(e => !e.av && e.len >= 45 && !net.nodes[e.t][3]) || net.edges.find(e => !e.av && e.len >= 45);
  Object.assign(c, { e: E.i, s: 9, v: 0, curve: null, x: E.x0 + E.ux * 9, z: E.z0 + E.uz * 9, yaw: Math.atan2(E.ux, E.uz), next: -1, res: -1 });
  S.ents[c.id].position = [c.x, 0.04, c.z];
  S.ents.largado = { id: 'largado', kind: 'prop', primitive: 'veh:sedan', position: [E.x0 + E.ux * 24, 0.04, E.z0 + E.uz * 24], rotation: [0, Math.atan2(E.ux, E.uz), 0] };
  S.st.dirty = true;
  const w = watch(S);
  let passed = false, hazard = false;
  run(S, 60, (k, when) => { w.each(k, when); if (when === 'after') { const o = S.st.cars[0]; if (o.e !== E.i || o.s > 24 + 5) passed = true; if (o.bits & 8) hazard = true; } });
  results[name] = { passed, hazard, overlaps: w.R.overlaps, worstJump: +w.R.worstJump.toFixed(3), worstYawDeg: +w.R.worstYawDeg.toFixed(2),
    pass: w.R.overlaps === 0 && (mid ? !passed && hazard : passed) && w.R.worstJump <= 0.05 && w.R.worstYawDeg <= 12 };
}

// C3) batida, abandono, roubo, reposição, ajustes
{
  const S = await start('cyberpunk', 'medium', 6);
  const { T, room, ents } = S;
  run(S, 5);
  const [a, b, d] = S.st.cars.slice();
  ents[a.id].interact.hp -= 20;
  run(S, 1);
  const hitOk = a.v === 0 && !!(a.bits & 8);
  run(S, 3);
  const stillOk = a.v === 0;
  ents[b.id].interact.hp = 10;
  run(S, 0.3);
  const abandoned = !S.st.cars.some(c => c.id === b.id) && ents[b.id].vehicle.traffic === false && !ents[b.drv].vehicleId;
  const sp = T.speedOf(room, 's1', d.id), spNo = T.speedOf(room, 's1', 'nada');
  T.release(room, 's1', d.id, 'roubo');
  const stolen = !S.st.cars.some(c => c.id === d.id) && ents[d.id].vehicle.traffic === false;
  run(S, 3);
  const stays = !S.st.cars.some(c => c.id === d.id) && !!ents[d.id];
  const n0 = S.st.cars.length;
  run(S, 130);
  const respawned = S.st.cars.length - n0, clones = S.st.cars.filter(c => c.id.startsWith('tv')).length;
  const lastHorn = id => S.sent.filter(m => m.msg?.action === 'horn' && m.msg.entityId === id).at(-1)?.msg.value.on;
  results.C5_buzina_solta = { abandonado: lastHorn(b.id) ?? null, pass: lastHorn(b.id) === false };
  results.C3_batida_roubo_reposicao = { hitOk, stillOk, abandoned, speedOf: typeof sp, speedOfUnknown: spNo ?? null, stolen, stays, respawned, spawned: S.st.sc.traffic.spawned,
    pass: hitOk && stillOk && abandoned && typeof sp === 'number' && spNo === undefined && stolen && stays && respawned === 2 && S.st.sc.traffic.spawned === 2 };
  // ajustes: desligar para; baixar o teto apaga excedentes (sem jogador por perto); settings inválidos caem fora
  S.api.handlers['room.settings']({ user: { role: 'gm' } }, room, { changes: { 'traffic.on': false, 'traffic.max': 99, 'traffic.lights': 'xyz', 'traffic.foo': 1, traffic: { on: 1 } } });
  const cfg = JSON.stringify(room.state.settings.traffic);
  const before = S.st.cars.map(c => c.x);
  run(S, 3);
  const frozen = S.st.cars.every((c, i) => c.v === 0 && c.x === before[i]);
  room.state.settings.traffic = { on: true, max: 4 };
  run(S, 20);
  const trimmed = S.st.cars.length;
  room.state.settings = { cyberAtmos: { traffic: false } };
  run(S, 2);
  const offAll = S.st.cars.every(c => c.v === 0);
  results.C4_ajustes = { cfg, frozen, trimmed, offAll, vehiclesKept: !!ents[d.id], pass: cfg === '{"on":false,"max":16}' && frozen && trimmed === 4 && offAll };
}

// C6) buzina tocando quando o trânsito é desligado: solta
{
  const S = await start('cyberpunk', 'medium', 6);
  run(S, 3);
  const a = S.st.cars[0];
  S.ents[a.id].interact.hp -= 20;
  run(S, 0.1);
  S.room.state.settings.traffic = { on: false };
  run(S, 1);
  const list = S.sent.filter(m => m.msg?.action === 'horn' && m.msg.entityId === a.id).map(m => m.msg.value.on);
  results.C6_buzina_ao_desligar = { list, pass: list.join() === 'true,false' };
}

// C7) sem teto escolhido pelo mestre nada é apagado: "pôr no trânsito" numa frota cheia (e numa cena v1); com teto, só os
// carros criados pelo trânsito e sem carga; acima de 16 o excedente fica parado
{
  const add = (S, id, E, s) => {
    S.ents[id] = { id, kind: 'prop', primitive: 'veh:sedan', position: [E[2] + E[4] * s, 0.04, E[3] + E[5] * s], rotation: [0, Math.atan2(E[4], E[5]), 0], vehicle: { traffic: true }, interact: { type: 'vehicle', hp: 120, maxHp: 120 } };
    S.ents['d' + id] = { id: 'd' + id, kind: 'token', position: S.ents[id].position.slice(), npc: { role: 'driver' }, vehicleId: id, seat: 0, pose: 'sit' };
    S.st.dirty = true;
  };
  const S = await start('cyberpunk', 'large', 2);
  const E = S.st.sc.traffic.edges;
  add(S, 'mestre1', E[3], 20);
  const n0 = Object.keys(S.ents).length;
  run(S, 30);
  const noCap = { entities: Object.keys(S.ents).length === n0, fleet: S.st.cars.length };
  add(S, 'mestre2', E[40], 20); add(S, 'mestre3', E[80], 20);
  run(S, 3);
  const hard = { fleet: S.st.cars.length, kept: !!S.ents.mestre3 };
  const loaded = S.st.cars.find(c => c.id.startsWith('tv'));
  S.ents[loaded.id].inventory = { items: [{ id: 'x' }] };
  S.room.state.settings.traffic = { max: 0 };
  run(S, 40);
  const capped = { gmCars: ['mestre1', 'mestre2', 'mestre3'].every(id => !!S.ents[id]), cargo: !!S.ents[loaded.id], left: S.st.cars.map(c => c.id).filter(id => id.startsWith('tv')).length };
  // v1: cena ainda não convertida, sem frota
  const m = G.generateMap('cyberpunk', { size: 'medium', seed: 2 });
  const g = m.scene.traffic;
  const v1 = { v: 1, nodes: g.nodes.map(n => n.slice(0, 5)), edges: g.edges.map(e => { const o = e.slice(0, 9); if (o[7] === 0) o[3] = 2 * g.nodes[o[0]][1] - o[3]; return o; }) };
  const srv = await L.makeServer(register);
  const room = L.makeRoom({}, v1, { bounds: m.scene.bounds });
  const V = { ...srv, room, ents: room.state.scenes.s1.entities, now: T0 };
  srv.T.tickRoom(room, T0);
  V.st = srv.T.sims.get(room);
  add(V, 'mestre', g.edges[3], 20);
  run(V, 10);
  const old = { kept: !!V.ents.mestre && !!V.ents.dmestre, fleet: V.st.cars.length };
  results.C7_nada_apagado_sem_teto = { noCap, hard, capped, v1: old,
    pass: noCap.entities && noCap.fleet === 15 && hard.fleet === 16 && hard.kept && capped.gmCars && capped.cargo && capped.left === 1 && old.kept && old.fleet === 1 };
}

// D) voadores só no cyberpunk
{
  const a = await start('cyberpunk', 'medium', 1), b = await start('city', 'medium', 1);
  run(a, 10); run(b, 10);
  const fly = S => S.sent.filter(m => m.msg?.t === 'traffic.frame').length;
  results.D_voadores = { cyber: a.st.fly.length, moderna: b.st.fly.length, framesModerna: fly(b), pass: a.st.fly.length > 0 && fly(a) > 0 && fly(b) === 0 };
}

// E) conversão de cena salva (grafo v1, sem frota): trava com 2 mestres
{
  const m = G.generateMap('cyberpunk', { size: 'medium', seed: 7 });
  const g2 = m.scene.traffic;
  const v1 = { v: 1, walks: g2.walks, nodes: g2.nodes.map(n => n.slice(0, 5)), edges: g2.edges.map(e => { const o = e.slice(0, 9); if (o[7] === 0) o[3] = 2 * g2.nodes[o[0]][1] - o[3]; return o; }) };
  // cena salva de antes: os carros do meio-fio, sem motorista
  const ents = L.entitiesOf(m);
  for (const [id, e] of Object.entries(ents)) { if (e.npc?.role === 'driver') delete ents[id]; else if (e.vehicle?.traffic) delete e.vehicle.traffic; }
  const srv = await L.makeServer(register);
  const room = L.makeRoom(ents, v1, { bounds: m.scene.bounds });
  const gm1 = { user: { id: 'gm', role: 'gm' }, cid: 'gm1' }, gm2 = { user: { id: 'gm2', role: 'gm' }, cid: 'gm2' };
  room.clients = new Set([gm1, gm2]);
  const convert = (c, op, extra = {}) => srv.api.handlers['traffic.convert'](c, room, { sceneId: 's1', op, ...extra });
  const n1 = CG.normalizeGraph(v1);
  const rightSide = n1.edges.every(e => (e[2] - n1.nodes[e[0]][0]) * -e[5] + (e[3] - n1.nodes[e[0]][1]) * e[4] > 0);
  const a = convert(gm1, 'begin'), b = convert(gm2, 'begin');
  // o 1º mestre cria metade e cai: a trava solta e o resto é apagado no próximo 'begin'
  const scene = room.state.scenes.s1;
  const plan = () => planTrafficFleet({ entities: Object.values(scene.entities), graph: a.graph, rng: G.makeRng('conv-transito'), era: 'cyberpunk', night: true, cap: 10 });
  const apply = p => { for (const e of p.remove) delete scene.entities[e.id]; for (const e of p.create) scene.entities[e.id] = e; };
  apply(plan());
  room.clients = new Set([gm2]);
  const c = convert(gm2, 'begin');
  const leftovers = Object.values(scene.entities).filter(e => e.vehicle?.traffic || e.npc?.role === 'driver').length;
  const p = plan(); apply(p);
  srv.T.tickRoom(room, T0);
  const held = srv.T.sims.get(room).cars.every(o => o.v === 0);
  for (let k = 1; k < 20; k++) srv.T.tickRoom(room, T0 + k * 100);
  const frozenWhileLocked = held && srv.T.sims.get(room).cars.every(o => o.v === 0);
  const d = convert(gm2, 'done');
  for (let k = 20; k < 60; k++) srv.T.tickRoom(room, T0 + k * 100);
  const st = srv.T.sims.get(room);
  const fleet = st.cars.length, moving = st.cars.some(o => o.v > 0);
  const again = convert(gm2, 'begin');
  const p2 = plan();
  const cars = Object.values(scene.entities).filter(e => e.vehicle?.traffic).length, drivers = Object.values(scene.entities).filter(e => e.npc?.role === 'driver').length;
  results.E_conversao_2_mestres = { rightSide, first: a.granted, second: b.reason, afterDrop: c.granted, removed: c.removed, leftovers, created: p.count, frozenWhileLocked, done: d.granted, v: scene.traffic.v, walks: (scene.traffic.walks || []).length, fly: scene.traffic.fly, fleet, cars, drivers, moving, again: again.reason, secondPlanCreates: p2.create.length,
    pass: rightSide && a.granted && b.reason === 'busy' && c.granted && c.removed > 0 && leftovers === 0 && frozenWhileLocked && d.granted && scene.traffic.v === 2 && scene.traffic.walks.length > 0 && fleet === 10 && cars === 10 && drivers === 10 && moving && again.reason === 'done' && p2.create.length === 0 };
}

const pass = Object.values(results).every(x => x.pass);
console.log(JSON.stringify({ pass, results }));
for (const [k, v] of Object.entries(results)) console.log(v.pass ? 'ok   ' : 'FALHA', k, JSON.stringify(v));
process.exit(pass ? 0 : 1);
