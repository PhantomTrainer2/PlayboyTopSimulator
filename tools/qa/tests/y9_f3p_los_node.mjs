// V9 (F3P-6b) — linha de visão do ataque conferida no SERVIDOR (server/mods/attackSight.js) e a recusa tratada no cliente (Node puro).
// Uso: node tests/y9_f3p_los_node.mjs [porta=3551] [raiz do CLIENTE a testar=este projeto]. No código antigo os casos de recusa falham.
// Cada caso usa a sua raia (x = 10·n): atacante em z = 0, alvo em z = -1,2, parede em z = -0,6.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const WebSocket = createRequire(path.join(ROOT, 'package.json'))('ws');
const PORT = +(process.argv[2] || 3551), BASE = `http://localhost:${PORT}`;
const CLIENT = path.resolve(process.argv[3] || ROOT);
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
const r = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F3P los', gmPassword: 'gm123', system: 'dnd5e' }) });
const { id: roomId } = await r.json();
const G = await connect(roomId, { gm: true });
const PL = await connect(roomId, { name: 'Jogadora' });
const PL2 = await connect(roomId, { name: 'Outro' });
const sid = G.welcome.state.activeSceneId, pid = PL.welcome.user.id;
const Q = id => 'qa_' + id; // o servidor só aceita id com 3+ caracteres
await G.req('room.settings', { changes: { 'autoSheets.tokens': false } });

const LANES = ['wall', 'open', 'doorC', 'doorO', 'win', 'corner', 'ride', 'live', 'carry'];
const X = k => LANES.indexOf(k) * 10 - 40;
const actors = {}, ents = [];
for (const k of LANES) {
  actors[k] = (await G.req('actor.create', { actor: { name: 'Alvo ' + k, systemId: 'dnd5e', type: 'personagem', data: { pv: { value: 100, max: 100 } }, visibility: 'private' } })).data.id;
  ents.push({ kind: 'token', id: Q('a_' + k), name: 'Atacante', position: [X(k), 0, 0], ownerIds: [pid] });
  ents.push({ kind: 'token', id: Q('t_' + k), name: 'Alvo', position: [X(k), 0, -1.2], ownerIds: [], actorId: actors[k], ...(k === 'ride' ? { mountId: Q('cavalo') } : {}) });
}
const wall = (k, x1 = 2) => ({ kind: 'wall', id: Q('w_' + k), name: 'Parede', a: [X(k) - 2, -0.6], b: [X(k) + x1, -0.6], height: 3, thickness: 0.2 });
const open = (kind, k, extra) => ({ kind, id: Q('o_' + k), name: kind, a: [X(k) - 0.5, -0.6], b: [X(k) + 0.5, -0.6], thickness: 0.1, ...extra });
ents.push(wall('wall'), wall('doorC'), open('door', 'doorC', { height: 2.2, state: 'closed' }), wall('doorO'), open('door', 'doorO', { height: 2.2, state: 'open' }),
  wall('win'), open('window', 'win', { sill: 0.9, height: 1.2, open: false }), wall('corner', 0.1), wall('ride'), wall('live'), wall('carry'),
  { kind: 'token', id: Q('c_carry'), name: 'Carregador', position: [X('carry'), 0, 1.2], ownerIds: [], carry: { id: Q('t_carry'), style: 'grab' } });
const made = await G.req('entity.create', { sceneId: sid, entities: ents });
await sleep(400);

const CR_FILE = path.join(CLIENT, 'public/js/engine/combatRules.js');
const reachUrl = pathToFileURL(path.join(CLIENT, 'public/js/shared/reach.js')).href;
// o módulo do cliente importa three/armas: troca essas duas importações por substitutos (o resto é o código real)
const src0 = fs.readFileSync(CR_FILE, 'utf8')
  .replace(/^import .*'\.\/weapons\.js';/m, 'const templateList = () => [], normalizeWeapon = w => w;')
  .replace(/^import .*'\.\.\/classes\/rules\.js';/m, 'const keyMod = () => 0, profBonus = () => 2, defenseOf = () => null;')
  .replace("'../shared/reach.js'", `'${reachUrl}'`);
const CR = await import('data:text/javascript;base64,' + Buffer.from(src0).toString('base64'));
const { LOS_MSG } = CR;

const src = (k, ranged = false) => ({ sceneId: sid, attackerId: Q('a_' + k), targetId: Q('t_' + k), ranged });
const res = m => ({ ok: !!m.ok, value: m.data?.value ?? null, error: m.error ?? null });
const hitRoll = async (who, k, s) => res(await who.req('combat.hitRoll', { sceneId: sid, targetId: Q('t_' + k), bonus: 0, ...(s ? { src: s } : {}) }));
const damage = async (who, k, s, delta = -1) => res(await who.req('actor.applyDelta', { id: actors[k], path: 'data.pv.value', delta, ...(s ? { src: s } : {}) }));
const pv = async k => res(await G.req('actor.applyDelta', { id: actors[k], path: 'data.pv.value', delta: 0 })).value;
const out = {}, pass = {};
const refused = (o, msg) => !o.ok && o.error === msg;
/** hitRoll + dano com `src` na raia k: os dois recusados com `msg` e PV igual; msg null = os dois passam e o PV cai 1. */
async function both(name, k, msg, { ranged = false, who = PL, s = src(k, ranged) } = {}) {
  const before = await pv(k), roll = await hitRoll(who, k, s), dmg = await damage(who, k, s), after = await pv(k);
  out[name] = { roll, dmg, before, after };
  pass[name] = msg ? refused(roll, msg) && refused(dmg, msg) && after === before : roll.ok && dmg.ok && after === before - 1;
}

await both('wall_refused', 'wall', LOS_MSG.wall);
await both('wall_refusedRanged', 'wall', LOS_MSG.wall, { ranged: true });
await both('open_passes', 'open', null);
await both('doorClosed_refused', 'doorC', LOS_MSG.door);
await both('doorOpen_passes', 'doorO', null);
await both('window_meleeRefused', 'win', LOS_MSG.window);
await both('window_shotPasses', 'win', null, { ranged: true });
await both('sideStep_passes', 'corner', null); // parede tapa o centro; a linha de 0,35 m de lado (cruza em +0,175) passa
await both('mounted_skipped', 'ride', null);
await both('gm_passes', 'wall', null, { who: G });
await both('noSrc_asToday', 'wall', null, { s: null });
await both('notOwner_refused', 'open', 'Você não controla este token', { who: PL2 });
await both('notMyAttacker_refused', 'open', 'Você não controla este token', { s: { ...src('open'), attackerId: Q('t_wall') } });
await both('badTarget_refused', 'open', 'Alvo inválido', { s: { ...src('open'), targetId: Q('t_doorO') } });
out.heal = await damage(PL, 'wall', src('wall'), 1); pass.heal_notChecked = out.heal.ok;
// posição viva: gravado atrás da parede, mas o alvo (andando, só `drag`) já saiu de lá
await G.req('drag', { sceneId: sid, id: Q('t_live'), position: [X('live'), 0, 1.2], facing: 0, walk: true });
await both('livePos_passes', 'live', null);
// corpo carregado: a posição gravada dele ficou atrás da parede, mas quem o carrega já está do lado de cá
await both('carried_passes', 'carry', null);

// ------------------------------------------------------------ cliente: rollToHit trata a recusa
const view = Object.fromEntries(ents.map(e => [e.id, e]));
let toasts = [], rolls = 0;
const app = request => ({
  store: { isGM: false, viewSceneId: sid, entity: id => view[id], state: {} }, socket: { request }, toast: m => toasts.push(m), postChat: async () => {},
  rollFormula: async () => { rolls++; return { total: 15 }; },
});
const real = async (t, p) => { const m = await PL.req(t, p); if (!m.ok) throw new Error(m.error); return m.data; };
async function client(name, request, k) {
  toasts = []; rolls = 0;
  const d = await CR.rollToHit(app(request), view[Q('a_' + k)], { kind: 'token', id: Q('t_' + k) }, { melee: true, src: src(k) });
  return (out[name] = { d, toasts, rolls });
}
let c = await client('client_refusal', async () => { throw new Error(LOS_MSG.wall); }, 'wall');
pass.client_blocked = c.d.blocked === true && c.d.hit === false && c.rolls === 0 && c.toasts[0] === LOS_MSG.wall;
c = await client('client_otherError', async () => { throw new Error('Tempo esgotado'); }, 'wall');
pass.client_otherErrorStillCA10 = !c.d.blocked && c.d.hit === true && c.rolls === 1;
c = await client('client_server', real, 'doorC'); // o `src` sai do cliente e o servidor recusa
pass.client_serverRefusal = c.d.blocked === true && c.rolls === 0 && c.toasts[0] === LOS_MSG.door;

console.log(JSON.stringify({ port: PORT, client: CLIENT, created: !!made.ok, out, pass, PASS: Object.values(pass).every(Boolean) }, null, 1));
G.close(); PL.close(); PL2.close();
setTimeout(() => process.exit(0), 300);
