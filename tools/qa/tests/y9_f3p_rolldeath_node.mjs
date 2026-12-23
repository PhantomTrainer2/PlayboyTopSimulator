// V9 (F3P-6a) — morrer em movimento (rolando, correndo): o corpo fica onde parou, não onde a queda começou.
// Contrato do SERVIDOR por WebSocket (Node puro, sem navegador; não usa a trava do run.mjs).
// Uso (em tools/qa): node tests/y9_f3p_rolldeath_node.mjs [porta=3541]   (o servidor da porta precisa estar com o código a testar)
// Mestre + Jogadora dona dos personagens. O andar em 3ª pessoa é imitado: `drag` com `foot: true`, 0,4 m a cada 100 ms até x = 6.
//   a) PV a −5 pela ficha, logo depois de andar → posição gravada a ≤ 0,5 m de x = 6 (no código antigo fica em x = 0);
//   b) a dona grava { pose: 'dead' } → idem;
//   c) controle: parado há 3 s (a posição já foi gravada pelo relógio) → a morte não muda;
//   c2) controle: parado há 1,7 s (amostra existe, mas velha para a morte) → fica na posição gravada;
//   d) controle: arrasto sem `foot` (mouse) → não muda;
//   e) controle: a própria mudança da morte traz `position` (a gravada) → vale a da mudança;
//   f) controle: montado → solta ao lado do cavalo, como antes.
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const WebSocket = createRequire(path.join(ROOT, 'package.json'))('ws');
const PORT = +(process.argv[2] || 3541), BASE = `http://localhost:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function connect(roomId, { gm = false, name = 'Mestre QA' } = {}) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const pending = new Map(); let rid = 0, welcome = null;
  ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m.t === 'welcome') welcome = m; if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p(m); } });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', ...(gm ? { asGM: true, gmPassword: 'gm123' } : {}) }));
  for (let i = 0; !welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
  const req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 10000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
  const send = (t, p = {}) => ws.send(JSON.stringify({ t, ...p }));
  return { welcome, req, send, close: () => ws.close() };
}

const r = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F3P rolldeath', gmPassword: 'gm123', system: 'ordem-paranormal' }) });
const { id: roomId } = await r.json();
const G = await connect(roomId, { gm: true });
const PL = await connect(roomId, { name: 'Jogadora' });
const sid = G.welcome.state.activeSceneId, pid = PL.welcome.user.id;
const snap = async () => { const c = await connect(roomId, { gm: true, name: 'Leitor' }); const ents = c.welcome.state.scenes[sid].entities; c.close(); return ents; };
const P3 = a => a.map(n => +(+n).toFixed(3));
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

const names = { qaSheet: -10, qaPose: -7, qaStill: -4, qaOld: -1, qaMouse: 2, qaOwn: 5, qaSitS: 11, qaSitP: 14 };
const actors = {};
for (const id of Object.keys(names))
  actors[id] = (await G.req('actor.create', { actor: { name: id, systemId: 'ordem-paranormal', type: 'agente', data: { pv: { value: 5, max: 10 } }, visibility: 'all', ownerIds: [pid] } })).data.id;
const ents = [
  ...Object.entries(names).map(([id, z]) => ({ kind: 'token', id, name: id, actorId: actors[id], position: [0, 0, z], ownerIds: [pid] })),
  { kind: 'prop', id: 'qaHorse', name: 'Cavalo', primitive: 'mount:horse', position: [-8, 0, 8], rotation: [0, 0, 0] },
  { kind: 'token', id: 'qaRider', name: 'Cavaleira', position: [-8, 1, 8], ownerIds: [pid], vehicleId: 'qaHorse', seat: 0, pose: 'ride' },
];
const cr = await G.req('entity.create', { sceneId: sid, entities: ents });
if (!cr.ok) { console.log(JSON.stringify({ setupError: cr.error })); process.exit(2); }
await sleep(300);

// andar em 3ª pessoa: o cliente só manda `drag` (a posição não é gravada enquanto anda)
async function walk(id, foot = true) {
  for (let k = 1; k <= 15; k++) {
    if (k > 1) await sleep(100);
    PL.send('drag', { sceneId: sid, id, position: [+(k * 0.4).toFixed(3), 0, names[id]], facing: 0, hover: false, walk: false, foot });
  }
}
const bySheet = id => G.req('actor.update', { id: actors[id], changes: { 'data.pv.value': -5 } });
const byPose = (C, id, extra = {}) => C.req('entity.update', { sceneId: sid, id, changes: { pose: 'dead', furniture: null, expression: null, ...extra } });
const read = async id => P3((await snap())[id].position);
const out = {};

await walk('qaSheet'); await sleep(50); await bySheet('qaSheet'); await sleep(300);
out.a = { p: await read('qaSheet') };
await walk('qaPose'); await sleep(50); const rb = await byPose(PL, 'qaPose'); await sleep(300);
out.b = { p: await read('qaPose'), ok: rb.ok };
await walk('qaStill'); await sleep(3000); out.c = { before: await read('qaStill') }; await bySheet('qaStill'); await sleep(300); out.c.p = await read('qaStill');
await walk('qaOld'); await sleep(1700); await bySheet('qaOld'); await sleep(300);
out.c2 = { p: await read('qaOld') };
await walk('qaMouse', false); await sleep(50); await bySheet('qaMouse'); await sleep(300);
out.d = { p: await read('qaMouse') };
await walk('qaOwn'); await sleep(50); const re = await byPose(G, 'qaOwn', { position: [0, 0, names.qaOwn] }); await sleep(300);
out.e = { p: await read('qaOwn'), ok: re.ok };
PL.send('drag', { sceneId: sid, id: 'qaRider', position: [-5, 0, 8], facing: 0, foot: true });
await sleep(100); const rf = await byPose(PL, 'qaRider'); await sleep(300);
// andou, sentou (a posição não muda) e ainda chegou um `drag` atrasado: morrer não tira o corpo do assento (pela ficha e pela pose)
for (const id of ['qaSitS', 'qaSitP']) {
  await walk(id);
  await G.req('entity.update', { sceneId: sid, id, changes: { furniture: { id: 'qaHorse', kind: 'seat', slot: id === 'qaSitS' ? 0 : 1 } } });
  PL.send('drag', { sceneId: sid, id, position: [6, 0, names[id]], facing: 0, hover: false, walk: false, foot: true });
  await sleep(100);
}
out.g = { sat: !!(await snap()).qaSitS.furniture && !!(await snap()).qaSitP.furniture };
await bySheet('qaSitS'); await byPose(PL, 'qaSitP'); await sleep(300);
out.g.s = await read('qaSitS'); out.g.p = await read('qaSitP');
{ const E = await snap(); out.f = { p: P3(E.qaRider.position), horse: P3(E.qaHorse.position), vehicleId: E.qaRider.vehicleId || null, ok: rf.ok }; }

const at6 = (p, z) => flat(p, [6, 0, z]) <= 0.5;
const pass = {
  a_sheetDeathStaysWhereStopped: at6(out.a.p, names.qaSheet),
  b_poseDeathStaysWhereStopped: out.b.ok && at6(out.b.p, names.qaPose),
  c_still3sUnchanged: flat(out.c.p, out.c.before) <= 0.01,
  c2_oldSampleIgnored: flat(out.c2.p, [0, 0, names.qaOld]) <= 0.01,
  d_mouseDragUnchanged: flat(out.d.p, [0, 0, names.qaMouse]) <= 0.01,
  e_ownPositionWins: out.e.ok && flat(out.e.p, [0, 0, names.qaOwn]) <= 0.01,
  f_mountedAsBefore: out.f.ok && out.f.vehicleId === null && flat(out.f.p, out.f.horse) >= 0.4 && flat(out.f.p, out.f.horse) <= 2,
  g_seatedStays: out.g.sat && flat(out.g.s, [0, 0, names.qaSitS]) <= 0.01 && flat(out.g.p, [0, 0, names.qaSitP]) <= 0.01,
};
const PASS = Object.values(pass).every(Boolean);
console.log(JSON.stringify({ port: PORT, roomId, out, pass, PASS }, null, 1));
G.close(); PL.close();
setTimeout(() => process.exit(PASS ? 0 : 1), 300);
