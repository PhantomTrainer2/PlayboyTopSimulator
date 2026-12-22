// V9 (2.3f) — ESPECIFICAÇÃO do servidor para "levantar/inclinar móvel pesado com teste de Força" (Node puro, sem navegador).
// Uso: node tests/y9_f2c_lift_node.mjs [porta=3440]. Falha hoje (não existe `lift.try`); passa depois de server/mods/lift.js.
//   f1) jogadora sem ficha (teste pulado: skipped) levanta um caixote com item escondido definido pelo mestre (`under`) → ok,
//       aparece um saquinho (pack:sack, inventory.dropped) a ≤ 1,2 m do caixote com exatamente esse item; o caixote fica `lifted`;
//   f2) levantar de novo → ok, mas sem item novo (nada embaixo);
//   f3) longe (4 m) → recusado;  f4) token morto → recusado;  f5) piso/telhado ou montaria → recusado;
//   f6) jogadora COM ficha sem rollId → recusado (exige o teste de Força no chat, como rules.unlock).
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
const r = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F2C lift', gmPassword: 'gm123', system: 'dnd5e' }) });
const { id: roomId } = await r.json();
const G = await connect(roomId, { gm: true });
const PL = await connect(roomId, { name: 'Jogadora' });
const sid = G.welcome.state.activeSceneId, pid = PL.welcome.user.id;
const snap = async () => { const c = await connect(roomId, { gm: true, name: 'Leitor' }); const ents = c.welcome.state.scenes[sid].entities; c.close(); return ents; };
const actor = (await G.req('actor.create', { actor: { name: 'Forte', systemId: 'dnd5e', type: 'personagem', ownerIds: [pid], data: {}, visibility: 'all' } })).data?.id;
// o servidor dá ficha automática a token criado pelo mestre (npcsheets.js): desligada aqui para termos um token SEM ficha (f1/f2)
await G.req('room.settings', { changes: { 'autoSheets.tokens': false } });
await G.req('entity.create', { sceneId: sid, entities: [
  { kind: 'prop', id: 'qaCrate', name: 'Caixote', primitive: 'pack:crate', position: [1.2, 0, 0], under: [{ name: 'Chave QA', icon: '🗝️', qty: 1, weight: 0.05 }] },
  { kind: 'prop', id: 'qaRock', name: 'Pedra', primitive: 'pack:rock', position: [-1.2, 0, 0] },
  { kind: 'prop', id: 'qaFloor', name: 'Piso', primitive: 'floor', position: [0, 0, 0] },
  { kind: 'prop', id: 'qaHorse', name: 'Cavalo', primitive: 'mount:horse', position: [0, 0, 1.5] },
  { kind: 'token', id: 'qaT', name: 'Jogadora', position: [0, 0, 0], ownerIds: [pid] },
  { kind: 'token', id: 'qaFar', name: 'Longe', position: [5.2, 0, 0], ownerIds: [pid] },
  { kind: 'token', id: 'qaDead', name: 'Morta', position: [0.4, 0, 0.4], ownerIds: [pid], pose: 'dead' },
  { kind: 'token', id: 'qaSheet', name: 'Com ficha', actorId: actor, position: [-0.4, 0, -0.4], ownerIds: [pid] },
] });
await sleep(300);
const L = (tokenId, propId, extra = {}) => PL.req('lift.try', { sceneId: sid, tokenId, propId, skipped: true, ...extra });
const res = m => ({ ok: !!m.ok, data: m.data ?? null, error: m.error ?? null });
const sacksNear = (E, p) => Object.values(E).filter(e => e.kind === 'prop' && e.primitive === 'pack:sack' && e.inventory?.dropped && Math.hypot(e.position[0] - p[0], e.position[2] - p[2]) <= 1.2);
const out = {};
out.f1 = res(await L('qaT', 'qaCrate'));
await sleep(200); let E = await snap();
const s1 = sacksNear(E, [1.2, 0, 0]);
out.f1.sacks = s1.map(s => (s.inventory.items || []).map(i => i.name));
out.f1.lifted = !!E.qaCrate.lifted;
await sleep(3200); // passa o intervalo entre tentativas
out.f2 = res(await L('qaT', 'qaCrate'));
await sleep(200); E = await snap();
out.f2.sacks = sacksNear(E, [1.2, 0, 0]).length;
out.f3 = res(await L('qaFar', 'qaRock'));
out.f4 = res(await L('qaDead', 'qaRock'));
out.f5a = res(await L('qaT', 'qaFloor'));
out.f5b = res(await L('qaT', 'qaHorse'));
out.f6 = res(await PL.req('lift.try', { sceneId: sid, tokenId: 'qaSheet', propId: 'qaRock' }));
const pass = {
  f1_reveal: out.f1.ok && s1.length === 1 && out.f1.sacks[0]?.length === 1 && out.f1.sacks[0][0] === 'Chave QA' && out.f1.lifted,
  f2_once: out.f2.ok && out.f2.sacks === 1,
  f3_far: !out.f3.ok, f4_dead: !out.f4.ok, f5_notLiftable: !out.f5a.ok && !out.f5b.ok, f6_needsRoll: !out.f6.ok,
};
console.log(JSON.stringify({ port: PORT, out, pass, PASS: Object.values(pass).every(Boolean) }, null, 1));
G.close(); PL.close();
setTimeout(() => process.exit(0), 300);
