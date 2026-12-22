// V9 (2.2d/2.3d) — NPC morto por queda ou rolamento fica MORTO (pose 'dead'), não "vivo e deitado" (contrato do servidor, Node puro,
// sem navegador; não usa a trava do run.mjs). Uso: node tests/y9_f2c_falldeath_node.mjs [porta=3440] (servidor com o código a testar)
//   q1) NPC neutro com 2 PV cai de 9 m (relato do anfitrião/mestre) → pose 'dead', sem animação 'lie';
//   q2) um segundo relato de queda para o morto é recusado e não muda nada;
//   r1) NPC morto pelo rolamento ('roll') → pose 'dead'; a queda da borda que viria depois é recusada;
//   v1) controle: NPC com muito PV cai → continua vivo, deitado ('lie').
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const WebSocket = createRequire(path.join(ROOT, 'package.json'))('ws');
const PORT = +(process.argv[2] || 3440), BASE = `http://localhost:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function connect(roomId, name = 'Mestre QA') {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const pending = new Map(); let rid = 0, welcome = null;
  ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m.t === 'welcome') welcome = m; if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p(m); } });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', asGM: true, gmPassword: 'gm123' }));
  for (let i = 0; !welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
  const req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 10000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
  return { ws, welcome, req, close: () => ws.close() };
}

const r = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA queda morte', gmPassword: 'gm123', system: 'ordem-paranormal' }) });
const { id: roomId } = await r.json();
const G = await connect(roomId);
const sid = G.welcome.state.activeSceneId;
const snap = async () => { const c = await connect(roomId, 'Leitor'); const st = c.welcome.state; c.close(); return st; };

const actor = async (name, hp) => (await G.req('actor.create', { actor: { name, systemId: 'ordem-paranormal', type: 'agente', data: { pv: { value: hp, max: hp } }, visibility: 'all' } })).data.id;
const npcs = { qaFall: await actor('Caidor', 2), qaRoll: await actor('Rolador', 2), qaLive: await actor('Duro', 500) };
const ents = Object.entries(npcs).map(([id, actorId], i) => ({ kind: 'token', id, name: id, actorId, position: [i * 3, 0, 0], disposition: 'neutral' }));
const cr = await G.req('entity.create', { sceneId: sid, entities: ents });
if (!cr.ok) { console.log(JSON.stringify({ setupError: cr.error })); process.exit(2); }
await sleep(300);

const checks = [];
const ck = (n, ok, d) => { checks.push({ n, ok: !!ok }); console.log(ok ? 'PASS' : 'FAIL', n, JSON.stringify(d)); };
const state = async id => { const st = await snap(), t = st.scenes[sid].entities[id]; return { pose: t.pose || null, anim: t.anim?.name || null, hp: st.actors[t.actorId].data.pv.value, pos: t.position }; };
const fall = (id, cause = 'fall', extra = {}) => G.req('climb.fall', { sceneId: sid, id, cause, height: 9, position: [1, 0, 1], facing: 0, ...extra });

const q1 = await fall('qaFall'); await sleep(300);
const s1 = await state('qaFall');
ck('q1 NPC morto pela queda fica morto', q1.data?.ok === true && s1.hp <= 0 && s1.pose === 'dead' && s1.anim !== 'lie', { q1: q1.data, s1 });
await sleep(1600);
const q2 = await fall('qaFall'); await sleep(300);
const s2 = await state('qaFall');
ck('q2 queda num morto é recusada e não muda nada', q2.data?.ok === false && s2.pose === 'dead' && s2.hp === s1.hp, { q2: q2.data, s2 });

const r1 = await fall('qaRoll', 'roll', { from: 'fall', rolled: 9, height: 4 }); await sleep(300);
const r2 = await fall('qaRoll'); await sleep(300);
const s3 = await state('qaRoll');
ck('r1 NPC morto pelo rolamento fica morto; a queda seguinte é recusada', r1.data?.ok === true && r2.data?.ok === false && s3.pose === 'dead' && s3.anim !== 'lie', { r1: r1.data, r2: r2.data, s3 });

const v1 = await fall('qaLive'); await sleep(300);
const s4 = await state('qaLive');
ck('v1 controle: NPC vivo cai e fica deitado', v1.data?.ok === true && s4.hp > 0 && s4.pose === 'lie', { v1: v1.data, s4 });

G.close();
const bad = checks.filter(c => !c.ok).length;
console.log(JSON.stringify({ total: checks.length, falhas: bad }));
console.log(bad ? 'FAIL' : 'PASS');
process.exit(bad ? 1 : 0);
