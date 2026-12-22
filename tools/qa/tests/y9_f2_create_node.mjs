// Tempo do SERVIDOR para criar um mapa inteiro (lotes de 400, como o gerador). Uso: node tests/y9_f2_create_node.mjs <sala.json com o mapa> <porta> [porta...]
import path from 'node:path'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), WebSocket = createRequire(path.join(ROOT, 'package.json'))('ws');
const room = JSON.parse(readFileSync(process.argv[2], 'utf8')), st = room.state || room;
const ents = Object.values(Object.values(st.scenes).sort((a, b) => Object.keys(b.entities).length - Object.keys(a.entities).length)[0].entities).filter(e => !(e.kind === 'token' && e.actorId));
for (const port of process.argv.slice(3)) for (let rep = 0; rep < 2; rep++) {
  const { id: roomId } = await (await fetch(`http://localhost:${port}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA criar', gmPassword: 'gm123', system: 'ordem-paranormal' }) })).json();
  const ws = new WebSocket(`ws://localhost:${port}/ws`), pend = new Map(); let wel = null, rid = 0;
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.t === 'welcome') wel = m; if (m.t === 'ack' && pend.has(m.rid)) { pend.get(m.rid)(m); pend.delete(m.rid); } });
  await new Promise(r => ws.once('open', r)); ws.send(JSON.stringify({ t: 'hello', roomId, name: 'Mestre QA', color: '#336699', asGM: true, gmPassword: 'gm123' }));
  while (!wel) await new Promise(r => setTimeout(r, 5));
  const lots = [];
  for (let i = 0; i < ents.length; i += 400) { const t = performance.now(), id = 'q' + ++rid; const a = await Promise.race([new Promise(r => { pend.set(id, r); ws.send(JSON.stringify({ t: 'entity.create', rid: id, sceneId: wel.state.activeSceneId, entities: ents.slice(i, i + 400).map(({ id, ...e }) => e) })); }), new Promise(r => setTimeout(() => r({ ok: false, error: 'timeout' }), 20000))]); lots.push([Math.round(performance.now() - t), a.ok ? 'ok' : a.error]); }
  console.log(port, 'rep', rep + 1, ents.length, 'entidades', JSON.stringify(lots)); ws.close();
}
process.exit(0);
