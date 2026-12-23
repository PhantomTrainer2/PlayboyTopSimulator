// V9 (3.2, P0) — posição viva no servidor (server/mods/livePos.js + moveLimit.js) e vínculos em cena copiada (server/handlers.js).
// Duas partes: (U) módulos em processo, com `api` de mentira; (S) servidor REAL por WebSocket, sem navegador (não usa a trava).
// Uso (em tools/qa): node tests/y9_f3b_livepos_srv.mjs [porta=3521] [raiz]
//   o servidor da porta precisa estar rodando o código da raiz (padrão: este repositório; antigo: cópia do 126c3ed fora dele).
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PORT = +(process.argv[2] || 3521), ROOT = path.resolve(process.argv[3] || REPO), BASE = `http://localhost:${PORT}`;
const WebSocket = createRequire(path.join(REPO, 'package.json'))('ws');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const checks = [];
const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); console.log(ok ? 'ok  ' : 'FAIL', n, d === undefined ? '' : JSON.stringify(d)); };
const at = (p, q, e = 0.01) => Array.isArray(p) && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < e;
const load = rel => import(pathToFileURL(path.join(ROOT, rel)).href);

// ------------------------------------------------------------------ U: módulos em processo
async function unit() {
  process.env.VTT_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'y9f3b-'));
  let mod;
  try { mod = await load('server/mods/livePos.js'); } catch (e) { ck('U0 server/mods/livePos.js existe', false, e.code || e.message); return; }
  const hooks = [];
  const api = { applyEntityChanges() { }, entityChangeHooks: hooks, isDeadToken: () => false };
  mod.register(api);
  const room = { state: { scenes: {} } };
  const tok = { id: 't1', kind: 'token', position: [0, 0, 0] };
  const get = (t = tok) => api.livePos(room, 's1', t);
  ck('U1 sem amostra → posição gravada', at(get(), [0, 0, 0]));
  api.livePosNote(room, 's1', tok, [5, 0, 1], true);
  ck('U2 amostra recente → amostra', at(get(), [5, 0, 1]), get());
  ck('U3 posição não finita é ignorada', (api.livePosNote(room, 's1', tok, [NaN, 0, 0], true), api.livePosNote(room, 's1', tok, [1, '2', 0], true), api.livePosNote(room, 's1', tok, null, true), at(get(), [5, 0, 1])), get());
  ck('U4 outra cena não herda a amostra', at(api.livePos(room, 's2', tok), [0, 0, 0]));
  const now = Date.now;
  Date.now = () => now() + 2500;
  ck('U5 amostra com mais de 2 s não vale', at(get(), [0, 0, 0]), get());
  Date.now = now;
  tok.position = [8, 0, 8]; // o servidor mexeu por fora dos ganchos (teleporte de área, veh.sync)
  ck('U6 posição mudada por fora dos ganchos derruba a amostra', at(get(), [8, 0, 8]), get());
  for (const k of ['position', 'vehicleId', 'mountId', 'ride']) {
    api.livePosNote(room, 's1', tok, [9, 0, 8], true);
    for (const h of hooks) h({}, room, 's1', tok, { [k]: k === 'position' ? tok.position : null });
    ck(`U7 mudança de "${k}" apaga a amostra`, at(get(), [8, 0, 8]), get());
  }
  api.livePosNote(room, 's1', tok, [9, 0, 8], true);
  for (const h of hooks) h({}, room, 's1', tok, { facing: 1 });
  ck('U8 mudança que não move não apaga', at(get(), [9, 0, 8]), get());
  api.livePosNote(room, 's1', { ...tok, id: 'v', vehicleId: 'c' }, [50, 0, 0], true);
  ck('U9 token em veículo → posição gravada, sem anotar', at(api.livePos(room, 's1', { ...tok, id: 'v', vehicleId: 'c' }), [8, 0, 8]) && at(api.livePos(room, 's1', { ...tok, id: 'v' }), [8, 0, 8]));
  api.metroPos = () => [1, 7, 2];
  ck('U10 `ride` → api.metroPos', at(get({ ...tok, ride: { line: 'l' } }), [1, 7, 2]));
  api.metroPos = () => { throw new Error('boom'); };
  const w = console.warn; console.warn = () => { };
  const safe = get({ ...tok, ride: { line: 'l' } }), none = api.livePos(room, 's1', null);
  console.warn = w;
  ck('U11 nunca lança e sempre devolve um vetor', at(safe, [8, 0, 8]) && Array.isArray(none) && none.length === 3, { safe, none });

  // moveLimit / posGuard: quem viaja no vagão não é limitado nem preso à borda
  const calls = [];
  const fake = () => { const h = {}; for (const n of ['drag', 'token.move', 'entity.update']) h[n] = (c, r, m) => { calls.push(m); }; return h; };
  const player = { user: { id: 'p', role: 'player' } };
  const base = { isGM: c => c.user.role === 'gm', ownsEntity: () => true, isDeadToken: () => false };
  const rider = { id: 't', kind: 'token', position: [0, 7, 0], ride: { line: 'l' } };
  const r2 = { state: { settings: {}, scenes: { s1: { bounds: { minX: -15, minZ: -15, size: 30 }, entities: { t: rider } } } } };
  for (const [rel, label] of [['server/mods/moveLimit.js', 'U12 moveLimit: token com `ride` não é limitado'], ['server/mods/posGuard.js', 'U13 posGuard: token com `ride` passa da borda']]) {
    const handlers = fake();
    (await load(rel)).register({ ...base, handlers });
    calls.length = 0;
    handlers['token.move'](player, r2, { sceneId: 's1', id: 't', position: [500, 7, 0] });
    ck(label, at(calls[0]?.position, [500, 7, 0]), calls[0]?.position);
  }
}

// ------------------------------------------------------------------ S: servidor real
async function connect(roomId, { gm = false, name = 'Mestre QA' } = {}) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const pending = new Map(), events = []; let rid = 0, welcome = null;
  ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m.t === 'welcome') welcome = m; else if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p(m); } else events.push(m); });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', ...(gm ? { asGM: true, gmPassword: 'gm123' } : {}) }));
  for (let i = 0; !welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
  const req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 10000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
  const send = (t, p = {}) => ws.send(JSON.stringify({ t, ...p }));
  const close = () => new Promise(res => { if (ws.readyState === 3) return res(); ws.once('close', res); ws.close(); });
  return { ws, welcome, events, req, send, close };
}

async function server() {
  const r = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F3B livepos', gmPassword: 'gm123', system: 'ordem-paranormal' }) });
  const { id: roomId } = await r.json();
  const G = await connect(roomId, { gm: true });
  let PL = await connect(roomId, { name: 'Jogadora' });
  const sid = G.welcome.state.activeSceneId, pid = PL.welcome.user.id;
  const state = async () => { const c = await connect(roomId, { gm: true, name: 'Leitor' }); const s = c.welcome.state; await c.close(); return s; };
  const ents = async (s = sid) => (await state()).scenes[s].entities;
  const tok = (id, x, z, extra = {}) => ({ kind: 'token', id, name: id, position: [x, 0, z], ownerIds: [pid], ...extra });
  const list = [
    tok('qaRun', 0, 0), tok('qaNoFoot', 0, 2), tok('qaCommit', 0, 4), tok('qaInCar', 0, 6, { vehicleId: 'qaCar', seat: 1, pose: 'sit' }),
    tok('qaLocked', 0, 8, { locked: true }), tok('qaDead', 0, 10, { pose: 'dead' }), tok('qaForeign', 0, 12, { ownerIds: [] }),
    tok('qaGmMove', 0, 14), tok('qaCombat', 0, 16), tok('qaArea', 30, 0), tok('qaNpc', 0, 18, { ownerIds: [] }), tok('qaDrop', 0, 20),
    { kind: 'gmarea', id: 'qaLock', name: 'Área travada', mode: 'lock', position: [30, 0, 0], pts: [[-3, -3], [3, -3], [3, 3], [-3, 3]], height: 4 },
    { kind: 'prop', id: 'qaCar', name: 'Carro', primitive: 'veh:sedan', position: [6, 0, 6], rotation: [0, 0, 0] },
  ];
  const cr = await G.req('entity.create', { sceneId: sid, entities: list });
  if (!cr.ok) { ck('S0 cenário criado', false, cr.error); return; }
  await sleep(300);
  const drag = (C, id, pos, extra = { audit: true, foot: true }) => C.send('drag', { sceneId: sid, id, position: pos, facing: 0, walk: false, hover: false, ...extra });

  drag(PL, 'qaRun', [3, 0, 0]);
  drag(G, 'qaNpc', [3, 0, 18]);
  drag(PL, 'qaNoFoot', [3, 0, 2], { audit: true });
  drag(PL, 'qaCommit', [3, 0, 4]);
  drag(PL, 'qaInCar', [3, 0, 6]);
  drag(PL, 'qaLocked', [3, 0, 8]);
  drag(PL, 'qaDead', [3, 0, 10]);
  drag(PL, 'qaForeign', [3, 0, 12]);
  drag(PL, 'qaGmMove', [3, 0, 14]);
  drag(PL, 'qaArea', [36, 0, 0]);
  await sleep(100);
  await PL.req('token.move', { sceneId: sid, id: 'qaCommit', position: [1, 0, 4], facing: 0 });
  await G.req('entity.update', { sceneId: sid, id: 'qaGmMove', changes: { position: [-4, 0, 14] } });
  await sleep(3200);
  let E = await ents();
  ck('S1 jogadora andando (amostra audit) e parada de mandar → posição gravada', at(E.qaRun.position, [3, 0, 0]), E.qaRun.position);
  ck('S2 o mestre também (NPC em 3ª pessoa)', at(E.qaNpc.position, [3, 0, 18]), E.qaNpc.position);
  ck('S2b o mestre é avisado da gravação (entity.updated)', G.events.some(m => m.t === 'entity.updated' && m.id === 'qaRun' && at(m.changes?.position, [3, 0, 0])));
  ck('S2c a amostra audit não é repassada a ninguém (controle)', !G.events.some(m => m.t === 'drag' && m.id === 'qaRun'));
  ck('S3 arrasto sem `foot` (mouse) não é gravado', at(E.qaNoFoot.position, [0, 0, 2]), E.qaNoFoot.position);
  ck('S4 token.move depois da amostra vence', at(E.qaCommit.position, [1, 0, 4]), E.qaCommit.position);
  ck('S5 quem está no veículo não é gravado', at(E.qaInCar.position, [0, 0, 6]), E.qaInCar.position);
  ck('S6 token travado não é gravado', at(E.qaLocked.position, [0, 0, 8]), E.qaLocked.position);
  ck('S7 token morto não é gravado', at(E.qaDead.position, [0, 0, 10]), E.qaDead.position);
  ck('S8 token de outro não é gravado', at(E.qaForeign.position, [0, 0, 12]), E.qaForeign.position);
  ck('S9 o mestre moveu depois da amostra: vale o mestre', at(E.qaGmMove.position, [-4, 0, 14]), E.qaGmMove.position);
  ck('S10 fora da área travada não é gravado', at(E.qaArea.position, [30, 0, 0]), E.qaArea.position);

  await G.req('combat.update', { combat: { active: true, round: 1, turn: 0, combatants: [{ id: 'c1', tokenId: 'qaGmMove', name: 'x' }], settings: { restrict: true } } });
  drag(PL, 'qaCombat', [3, 0, 16]);
  await sleep(3000);
  E = await ents();
  ck('S11 em combate ativo (fora da vez) não é gravado', at(E.qaCombat.position, [0, 0, 16]), E.qaCombat.position);
  await G.req('combat.update', { combat: { active: false, round: 0, turn: 0, combatants: [], settings: {} } });

  // `drag` ATRASADO (disparo pendente do throttle) que chega depois de uma gravação oficial: a `base` da amostra já é a nova
  await G.req('entity.create', { sceneId: sid, entities: [
    tok('qaSit', 0, 24), tok('qaClimb', 0, 26, { climbing: { id: 'qaLock', side: 1, h: 0 } }), tok('qaTp', -26, -20),
    { kind: 'gmarea', id: 'qaTpOut', name: 'Saída', mode: 'teleport', position: [20, 0, -20], pts: [[-2, -2], [2, -2], [2, 2], [-2, 2]], height: 4 },
  ] });
  await G.req('entity.create', { sceneId: sid, entities: [
    { kind: 'gmarea', id: 'qaTpIn', name: 'Entrada', mode: 'teleport', dest: 'qaTpOut', position: [-20, 0, -20], pts: [[-2, -2], [2, -2], [2, 2], [-2, 2]], height: 4 },
  ] });
  await sleep(300);
  await PL.req('entity.update', { sceneId: sid, id: 'qaSit', changes: { position: [1, 0, 24], pose: 'sit', furniture: { id: 'qaChair', slot: 0 } } });
  drag(PL, 'qaSit', [-2, 0, 24]);
  drag(PL, 'qaClimb', [3, 0, 26]);
  await PL.req('token.move', { sceneId: sid, id: 'qaTp', position: [-20, 0, -20], facing: 0 });
  await sleep(150);
  const arrived = (await ents()).qaTp.position;
  drag(PL, 'qaTp', [-20.5, 0, -20]);
  await sleep(3200);
  E = await ents();
  ck('S13 sentou e um `drag` atrasado chegou depois: continua na cadeira', at(E.qaSit.position, [1, 0, 24]) && E.qaSit.furniture?.id === 'qaChair', { p: E.qaSit.position, f: E.qaSit.furniture });
  ck('S13b quem está escalando não é gravado pelo relógio', at(E.qaClimb.position, [0, 0, 26]), E.qaClimb.position);
  ck('S14 teleporte de área e um `drag` atrasado: continua no destino', arrived[0] > 10 && at(E.qaTp.position, arrived), { destino: arrived, p: E.qaTp.position });

  // queda de conexão de quem corria, sem mais ninguém na sala
  drag(PL, 'qaDrop', [4, 0, 20]);
  await sleep(100);
  await PL.close(); await G.close();
  await sleep(3200);
  const G2 = await connect(roomId, { gm: true });
  E = G2.welcome.state.scenes[sid].entities;
  ck('S12 caiu a conexão correndo (sala ficou vazia) → posição gravada', at(E.qaDrop.position, [4, 0, 20]), E.qaDrop.position);

  // ---------------- vínculos em cena copiada
  const links = [
    { kind: 'prop', id: 'lkCar', name: 'Carro', primitive: 'veh:sedan', position: [40, 0, 40], rotation: [0, 0, 0] },
    { kind: 'prop', id: 'lkChair', name: 'Cadeira', primitive: 'chair', position: [42, 0, 40], rotation: [0, 0, 0] },
    { kind: 'token', id: 'lkDrv', name: 'lkDrv', position: [40, 0, 40], vehicleId: 'lkCar', seat: 0, pose: 'sit' },
    { kind: 'token', id: 'lkSit', name: 'lkSit', position: [42, 0, 40], furniture: { id: 'lkChair', slot: 0 }, pose: 'sit' },
    { kind: 'token', id: 'lkCarry', name: 'lkCarry', position: [43, 0, 40], carry: { id: 'lkSit', style: 'arms' } },
    { kind: 'token', id: 'lkLost', name: 'lkLost', position: [44, 0, 40], vehicleId: 'naoExiste', seat: 0, pose: 'sit' },
  ];
  await G2.req('entity.create', { sceneId: sid, entities: links });
  await sleep(300);
  const src = (await state()).scenes[sid];
  const verify = async (label, newSid) => {
    const sc = (await state()).scenes[newSid];
    const by = n => Object.values(sc?.entities || {}).find(e => e.name === n);
    const car = Object.values(sc?.entities || {}).find(e => e.primitive === 'veh:sedan' && at(e.position, [40, 0, 40]));
    const chair = by('Cadeira'), drv = by('lkDrv'), sit = by('lkSit'), carry = by('lkCarry'), lost = by('lkLost');
    ck(`${label}a motorista da cópia → carro da cópia`, car && car.id !== 'lkCar' && drv?.vehicleId === car.id && drv.seat === 0 && drv.pose === 'sit', { car: car?.id, vehicleId: drv?.vehicleId, seat: drv?.seat, pose: drv?.pose });
    ck(`${label}b móvel e quem é carregado → ids da cópia (resto do vínculo mantido)`, chair && chair.id !== 'lkChair' && sit?.furniture?.id === chair.id && sit.furniture.slot === 0 && carry?.carry?.id === sit.id && carry.carry.style === 'arms', { furniture: sit?.furniture, carry: carry?.carry });
    ck(`${label}c vínculo sem par é solto, com assento e pose`, lost && !lost.vehicleId && lost.seat == null && !lost.pose, { vehicleId: lost?.vehicleId, seat: lost?.seat, pose: lost?.pose });
  };
  const dup = await G2.req('scene.duplicate', { id: sid });
  await verify('L1', dup.data?.id);
  const imp = await G2.req('scene.create', { scene: { name: 'Importada', entities: src.entities } });
  await verify('L2', imp.data?.id);
  const orig = (await ents()).lkDrv;
  ck('L3 a cena original não muda (controle)', orig.vehicleId === 'lkCar', orig.vehicleId);
  await G2.close();
}

await unit();
await server();
const failed = checks.filter(x => !x.ok).map(x => x.n);
console.log(JSON.stringify({ pass: !failed.length, total: checks.length, failed }));
process.exit(failed.length ? 1 : 0);
