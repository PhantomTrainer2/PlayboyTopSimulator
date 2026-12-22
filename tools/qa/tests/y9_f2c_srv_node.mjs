// V9 (2.3b/2.3c/2.3d) — contrato do SERVIDOR na morte (Node puro, sem navegador; não usa a trava do run.mjs).
// Uso: node tests/y9_f2c_srv_node.mjs [porta=3440]   (o servidor da porta precisa estar com o código a testar)
// Mestre + Jogadora por WebSocket. O que o cliente manda na morte é imitado (persistDeath: { pose: 'dead', ... }).
//   b1) escalando a 5,5 m, a dona grava a morte → o servidor limpa `climbing`;
//   b2) o ragdoll manda o corpo para o chão (queda de 5,5 m, > 4 m) → aceito (morreu escalando);
//   c1) montada, a dona grava a morte → vehicleId/seat limpos, corpo a 0,4–2 m do cavalo, na altura do chão do cavalo;
//   c2) depois disso o cavalo anda (veh.sync com o corpo na lista) → o corpo não vai junto;
//   c3) NPC montado com ficha: PV vai a 0 por dano (sem pose) → solta da montaria;
//   d1) compra em vendedor com pose 'dead' (morto pelo mestre) → recusada;
//   d2) vendedor com ficha automática morto pela JOGADORA (dano zera o PV; sem pose — é o caminho normal do jogo) → o servidor grava a
//       pose 'dead' (todos os clientes passam a vê-lo morto) e a compra é recusada;
//   d3) venda (npc.sell) para NPC com a condição de morte na FICHA ('morto') → recusada;  d4) vendedor vivo continua vendendo (controle).
// Obs.: token criado pelo mestre sem ficha ganha ficha automática (server/mods/npcsheets.js); condição de morte vale na ficha.
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const WebSocket = createRequire(path.join(ROOT, 'package.json'))('ws');
const PORT = +(process.argv[2] || 3440), BASE = `http://localhost:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function connect(roomId, { gm = false, name = 'Mestre QA' } = {}) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const pending = new Map(); let rid = 0, welcome = null;
  ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m.t === 'welcome') welcome = m; if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p(m); } });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', ...(gm ? { asGM: true, gmPassword: 'gm123' } : {}) }));
  for (let i = 0; !welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
  const req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 10000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
  return { ws, welcome, req, close: () => ws.close() };
}

const r = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F2C srv', gmPassword: 'gm123', system: 'ordem-paranormal' }) });
const { id: roomId } = await r.json();
const G = await connect(roomId, { gm: true });
const PL = await connect(roomId, { name: 'Jogadora' });
const sid = G.welcome.state.activeSceneId, pid = PL.welcome.user.id;
const snap = async () => { const c = await connect(roomId, { gm: true, name: 'Leitor' }); const ents = c.welcome.state.scenes[sid].entities; c.close(); return ents; };
const P3 = a => a.map(n => +(+n).toFixed(3));
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const ok = m => !!m?.ok && !(m.data && m.data.ok === false);

const npcActor = (await G.req('actor.create', { actor: { name: 'Cavaleiro NPC', systemId: 'ordem-paranormal', type: 'agente', data: { pv: { value: 2, max: 2 } }, visibility: 'all' } })).data.id;
const shop = { name: 'Loja QA', free: true, items: [{ id: 'i1', name: 'Pao', price: 0, service: true }] };
const ents = [
  { kind: 'wall', id: 'qaWall1', name: 'Muro', a: [-6, 3], b: [3, 3], height: 9, thickness: 0.3 },
  { kind: 'prop', id: 'qaHorse1', name: 'Cavalo', primitive: 'mount:horse', position: [8, 0, 0], rotation: [0, 0, 0] },
  { kind: 'prop', id: 'qaHorse2', name: 'Cavalo2', primitive: 'mount:horse', position: [14, 0, 6], rotation: [0, 0, 0] },
  { kind: 'token', id: 'qaEsc1', name: 'Escaladora', position: [0, 5.5, 2.55], ownerIds: [pid], climbing: { id: 'qaWall1', side: 1, h: 5.5 } },
  { kind: 'token', id: 'qaCav1', name: 'Cavaleira', position: [8, 1, 0], ownerIds: [pid], vehicleId: 'qaHorse1', seat: 0, pose: 'ride' },
  { kind: 'token', id: 'qaCav2', name: 'Cavaleiro NPC', actorId: npcActor, position: [14, 1, 6], vehicleId: 'qaHorse2', seat: 0, pose: 'ride' },
  { kind: 'token', id: 'qaHero', name: 'Heroi', position: [0, 0, -4], ownerIds: [pid], inventory: { slots: 6, items: [{ id: 'r1', name: 'Anel', qty: 1, data: { price: 100 } }] } },
  { kind: 'token', id: 'qaVend1', name: 'Vendedor morto', position: [1.2, 0, -4], disposition: 'neutral', shop, pose: 'dead' },
  { kind: 'token', id: 'qaMerc1', name: 'Mercador (condição)', position: [0, 0, -2.8], disposition: 'neutral', shop },
  { kind: 'token', id: 'qaVendPv', name: 'Vendedor PV', position: [0.8, 0, -5], disposition: 'neutral', shop },
  { kind: 'token', id: 'qaVend2', name: 'Vendedor vivo', position: [-1.2, 0, -4], disposition: 'neutral', shop },
];
const cr = await G.req('entity.create', { sceneId: sid, entities: ents });
if (!cr.ok) { console.log(JSON.stringify({ setupError: cr.error })); process.exit(2); }
await sleep(300);
const out = {};
{ const E0 = await snap(); out.sheets = { merc: E0.qaMerc1.actorId || null, pv: E0.qaVendPv.actorId || null };
  if (out.sheets.merc) await G.req('actor.update', { id: out.sheets.merc, changes: { effects: [{ id: 'fxqa', conditionId: 'morto', label: 'Morto' }] } });
  if (out.sheets.pv) await PL.req('actor.applyDelta', { id: out.sheets.pv, path: 'data.pv.value', delta: -999 });
  await sleep(300); }
// b1/b2
await PL.req('entity.update', { sceneId: sid, id: 'qaEsc1', changes: { pose: 'dead', furniture: null, expression: null } });
await sleep(300);
let E = await snap();
out.b1 = { climbing: E.qaEsc1.climbing || null, p: P3(E.qaEsc1.position) };
const rag = await PL.req('gore.ragdoll', { sceneId: sid, tokenId: 'qaEsc1', position: [0, 0, 2.4], facing: 0 });
await sleep(200); E = await snap();
out.b2 = { ack: rag.ok ? rag.data : rag.error, p: P3(E.qaEsc1.position) };
// c1/c2
await PL.req('entity.update', { sceneId: sid, id: 'qaCav1', changes: { pose: 'dead', furniture: null, expression: null } });
await sleep(300); E = await snap();
out.c1 = { vehicleId: E.qaCav1.vehicleId || null, seat: E.qaCav1.seat ?? null, p: P3(E.qaCav1.position), horse: P3(E.qaHorse1.position) };
await G.req('veh.sync', { sceneId: sid, id: 'qaHorse1', p: [13, 0, 0], r: [0, 0, 0], s: 2, riders: { qaCav1: [13, 1, 0] }, final: true });
await sleep(200); E = await snap();
out.c2 = { p: P3(E.qaCav1.position) };
// c3: dano zera o PV do NPC montado (a jogadora bate: actor.applyDelta)
await PL.req('actor.applyDelta', { id: npcActor, path: 'data.pv.value', delta: -5, min: 0 });
await sleep(300); E = await snap();
out.c3 = { vehicleId: E.qaCav2.vehicleId || null, pose: E.qaCav2.pose || null, p: P3(E.qaCav2.position) };
// d
const buy = id => PL.req('shop.buy', { sceneId: sid, entityId: id, itemId: 'i1', tokenId: 'qaHero', qtd: 1 });
E = await snap(); out.d2pose = E.qaVendPv.pose || null;
out.d1 = await buy('qaVend1'); out.d2 = await buy('qaVendPv');
out.d3 = await PL.req('npc.sell', { sceneId: sid, tokenId: 'qaHero', targetId: 'qaMerc1', itemId: 'r1', qty: 1 });
out.d4 = await buy('qaVend2');
for (const k of ['d1', 'd2', 'd3', 'd4']) out[k] = { ok: ok(out[k]), msg: String(out[k].error || JSON.stringify(out[k].data || '')).slice(0, 100) };
const pass = {
  b1_climbingCleared: out.b1.climbing === null,
  b2_bodyOnGround: out.b2.p[1] <= 0.3,
  c1_unmounted: out.c1.vehicleId === null && out.c1.seat === null && flat(out.c1.p, out.c1.horse) >= 0.4 && flat(out.c1.p, out.c1.horse) <= 2 && out.c1.p[1] <= out.c1.horse[1] + 0.3,
  c2_bodyStays: flat(out.c2.p, out.c1.p) <= 0.05,
  c3_npcUnmountedOnHp0: out.c3.vehicleId === null,
  d1_deadVendorRefuses: !out.d1.ok, d2_pvKilledVendorDead: out.d2pose === 'dead' && !out.d2.ok, d3_condNpcNoBuy: !out.d3.ok, d4_liveVendorSells: out.d4.ok,
};
console.log(JSON.stringify({ port: PORT, roomId, out, pass, PASS: Object.values(pass).every(Boolean) }, null, 1));
G.close(); PL.close();
setTimeout(() => process.exit(0), 300);
