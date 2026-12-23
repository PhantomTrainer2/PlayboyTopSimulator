// V9 (3.2, P1) — ajudantes dos testes de servidor do pacote "veículo": mestre e jogadora por WebSocket (sem navegador).
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const WebSocket = createRequire(path.join(REPO, 'package.json'))('ws');
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function checker() {
  const checks = [];
  const ck = (n, ok, d) => { checks.push({ n, ok: !!ok }); console.log(ok ? 'ok  ' : 'FAIL', n, d === undefined ? '' : JSON.stringify(d)); };
  const done = () => {
    const failed = checks.filter(x => !x.ok).map(x => x.n);
    console.log(JSON.stringify({ pass: !failed.length, total: checks.length, failed }));
    process.exit(failed.length ? 1 : 0);
  };
  return { ck, done };
}

export async function connect(port, roomId, { gm = false, name = 'Mestre QA' } = {}) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const pending = new Map(), events = [];
  let rid = 0, welcome = null;
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'welcome') welcome = m;
    else if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p(m); }
    else events.push(m);
  });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', ...(gm ? { asGM: true, gmPassword: 'gm123' } : {}) }));
  for (let i = 0; !welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
  const req = (t, p = {}) => new Promise(resolve => {
    const id = 'q' + (++rid);
    const tm = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 10000);
    pending.set(id, m => { clearTimeout(tm); resolve(m); });
    ws.send(JSON.stringify({ t, rid: id, ...p }));
  });
  const send = (t, p = {}) => ws.send(JSON.stringify({ t, ...p }));
  const close = () => new Promise(res => { if (ws.readyState === 3) return res(); ws.once('close', res); ws.close(); });
  return { ws, welcome, events, req, send, close };
}

/** Mesa nova com mestre (anfitrião da automação: recebe 'destr.hurt') e uma jogadora. */
export async function table(port) {
  const r = await fetch(`http://localhost:${port}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F3B P1', gmPassword: 'gm123', system: 'ordem-paranormal' }) });
  const { id: roomId } = await r.json();
  const G = await connect(port, roomId, { gm: true });
  const P = await connect(port, roomId, { name: 'Jogadora' });
  const sid = G.welcome.state.activeSceneId, pid = P.welcome.user.id;
  const state = async () => { const c = await connect(port, roomId, { gm: true, name: 'Leitor' }); const s = c.welcome.state; await c.close(); return s; };
  const ents = async () => (await state()).scenes[sid].entities;
  const create = (list, C = G) => C.req('entity.create', { sceneId: sid, entities: list });
  const interact = (C, entityId, action, value) => C.req('interact', { sceneId: sid, entityId, action, value });
  const drag = (C, id, position) => C.send('drag', { sceneId: sid, id, position, facing: 0, walk: false, hover: false, audit: true, foot: true });
  /** ids que tomaram dano do tipo `type` desde o evento de índice `from` (do anfitrião). */
  const hurtSince = (from, type) => new Set(G.events.slice(from).filter(m => m.t === 'destr.hurt').flatMap(m => m.list).filter(x => !type || x.type === type).map(x => x.id));
  const car = (id, x, z, extra = {}) => ({ kind: 'prop', id, name: id, primitive: 'veh:sedan', position: [x, 0, z], rotation: [0, 0, 0], interact: { type: 'vehicle', state: 'closed', hp: 100, maxHp: 100 }, ...extra });
  const tok = (id, x, z, extra = {}) => ({ kind: 'token', id, name: id, position: [x, 0, z], ownerIds: [pid], ...extra });
  return { roomId, sid, pid, G, P, state, ents, create, interact, drag, hurtSince, car, tok };
}
