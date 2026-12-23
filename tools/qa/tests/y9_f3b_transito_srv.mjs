// V9 (3.2e/f) — o trânsito num servidor REAL por WebSocket, sem navegador (não usa a trava do run.mjs).
//  Cyberpunk grande (14 carros) por entity.create, 60 s de relógio: traffic.stats ≤ 1,0 ms em média; 'traffic.v' a ~10 Hz;
//  os carros andam; o teto apaga excedentes e a reposição cria de novo; settings.traffic é validado; a trava de 'traffic.convert' com 2 mestres solta quando um cai.
// Uso (em tools/qa, com o servidor rodando): node tests/y9_f3b_transito_srv.mjs [porta=3571] [segundos=60] [mapa=cyberpunk]
//  Com outro mapa (city, japan-modern) mede só o custo e o movimento; reinicie o servidor entre medições (stats acumula).
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { G, entitiesOf } from './y9_f3b_transito_lib.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const TYPE = process.argv[4] || 'cyberpunk';
const PORT = +(process.argv[2] || 3571), SECS = +(process.argv[3] || 60), BASE = `http://localhost:${PORT}`;
const WebSocket = createRequire(path.join(REPO, 'package.json'))('ws');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const checks = [];
const ck = (n, ok, d) => { checks.push({ n, ok: !!ok }); console.log(ok ? 'ok  ' : 'FAIL', n, d === undefined ? '' : JSON.stringify(d)); };

async function connect(roomId, name, gm = true) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const pending = new Map(); let rid = 0;
  const c = { ws, welcome: null, frames: 0, last: null, first: null, bytes: 0, errors: [] };
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'welcome') c.welcome = m;
    else if (m.t === 'ack' && pending.has(m.rid)) { pending.get(m.rid)(m); pending.delete(m.rid); }
    else if (m.t === 'traffic.v') { c.frames++; c.bytes += raw.length; c.last = m; c.first ||= m; }
    else if (m.t === 'error') c.errors.push(m.error);
  });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', ...(gm ? { asGM: true, gmPassword: 'gm123' } : {}) }));
  for (let i = 0; !c.welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
  c.req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => resolve({ ok: false, error: 'timeout' }), 30000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
  c.close = () => new Promise(res => { if (ws.readyState === 3) return res(); ws.once('close', res); ws.close(); });
  return c;
}

const r = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F3B transito', gmPassword: 'gm123', system: 'ordem-paranormal' }) });
const { id: roomId } = await r.json();
const gm = await connect(roomId, 'Mestre QA');
const sid = gm.welcome.state.activeSceneId;
const map = G.generateMap(TYPE, { size: 'large', seed: 1 });
const list = Object.values(entitiesOf(map));
// ids de grupo do gerador ficam; o servidor troca ids repetidos
for (let i = 0; i < list.length; i += 400) {
  const out = await gm.req('entity.create', { sceneId: sid, entities: list.slice(i, i + 400) });
  if (!out.ok) { ck('criar o mapa', false, out.error); process.exit(1); }
}
gm.req('scene.update', { id: sid, changes: { traffic: map.scene.traffic, bounds: map.scene.bounds } });
await sleep(2500);
const s0 = (await gm.req('traffic.stats')).data;
const f0 = gm.frames, b0 = gm.bytes, start = gm.last;
await sleep(SECS * 1000);
const s1 = (await gm.req('traffic.stats')).data;
const hz = (gm.frames - f0) / SECS, kbps = (gm.bytes - b0) / SECS / 1024;
const rows = m => { const o = {}; for (let i = 0; m && i < m.c.length; i += 7) o[m.c[i]] = [m.c[i + 1], m.c[i + 2], m.c[i + 4]]; return o; };
const A = rows(start), B = rows(gm.last);
const moved = Object.keys(B).filter(id => A[id] && Math.hypot(A[id][0] - B[id][0], A[id][1] - B[id][1]) > 5).length;
const avg = (s1.avgMs * s1.ticks - s0.avgMs * s0.ticks) / (s1.ticks - s0.ticks);
console.log('stats', JSON.stringify(s1));
ck('14 carros na frota', Object.keys(B).length === 14, Object.keys(B).length);
ck('os carros andam (mais de 5 m)', moved >= 10, moved);
ck("'traffic.v' a ~10 Hz", hz > 8.5, { hz: +hz.toFixed(2), kBps: +kbps.toFixed(2) });
ck('traffic.stats ≤ 1,0 ms em média (janela medida)', avg <= 1.0, { avgMs: +avg.toFixed(3), avgTotal: s1.avgMs, maxMs: s1.maxMs, stepAvgMs: s1.stepAvgMs, scanAvgMs: s1.scanAvgMs, scanMaxMs: s1.scanMaxMs, ticks: s1.ticks - s0.ticks });
const finish = () => { const pass = checks.every(c => c.ok); console.log(JSON.stringify({ pass, map: TYPE, ok: checks.filter(c => c.ok).length, total: checks.length })); process.exit(pass ? 0 : 1); };
if (TYPE !== 'cyberpunk') finish();
// entidades gravadas na memória
const reader = await connect(roomId, 'Leitor');
const ents = reader.welcome.state.scenes[sid].entities;
const car = Object.keys(B)[0];
ck('posição do carro e do motorista na memória', !!ents[car] && Object.values(ents).some(t => t.vehicleId === car && Math.hypot(t.position[0] - ents[car].position[0], t.position[2] - ents[car].position[2]) < 0.01));
await reader.close();
// ajustes
await gm.req('room.settings', { changes: { 'traffic.max': 40, 'traffic.lights': 'flash', 'traffic.on': true, 'traffic.foo': 1 } });
const again = await connect(roomId, 'Leitor2');
const cfg = again.welcome.state.settings.traffic;
ck('settings.traffic validado', cfg?.max === 16 && cfg.lights === 'flash' && cfg.on === true && !('foo' in cfg), cfg);
// posição viva: um token gravado longe, arrastado ("foot") para a frente de um carro, faz o carro parar
await gm.req('entity.create', { sceneId: sid, entities: [{ kind: 'token', id: 'qaProbe', name: 'qaProbe', position: [5000, 0, 5000] }] });
await sleep(2500);
let live = null;
for (let tries = 0; tries < 6 && !live?.ok; tries++) {
  const m = gm.last;
  let i = 0;
  while (i < m.c.length && m.c[i + 4] < 5) i += 7;
  if (i >= m.c.length) { await sleep(1000); continue; }
  const [id, x, z, yaw] = m.c.slice(i, i + 4), p = [x + Math.sin(yaw) * 11, 0.06, z + Math.cos(yaw) * 11];
  let v = 9;
  for (let k = 0; k < 10; k++) {
    gm.ws.send(JSON.stringify({ t: 'drag', sceneId: sid, id: 'qaProbe', position: p, facing: 0, walk: true, hover: false, audit: true, foot: true }));
    await sleep(300);
    const j = gm.last.c.indexOf(id);
    v = gm.last.c[j + 4];
    live = { ok: v === 0 && Math.hypot(gm.last.c[j + 1] - p[0], gm.last.c[j + 2] - p[2]) > 2.5, v, dist: +Math.hypot(gm.last.c[j + 1] - p[0], gm.last.c[j + 2] - p[2]).toFixed(2), tries: tries + 1 };
  }
  gm.ws.send(JSON.stringify({ t: 'drag', sceneId: sid, id: 'qaProbe', position: [5000, 0, 5000], facing: 0, walk: true, hover: false, audit: true, foot: true }));
  await sleep(500);
}
ck('posição viva (api.livePos): o carro para diante de quem anda sem ter gravado a posição', live?.ok, live);
await gm.req('entity.delete', { sceneId: sid, ids: ['qaProbe'] });
// teto menor apaga excedentes e, subindo de novo, a reposição cria outro (entity.delete / entity.create reais)
await gm.req('room.settings', { changes: { 'traffic.max': 12, 'traffic.lights': 'auto' } });
await sleep(4000);
const t12 = Object.keys(rows(gm.last)).length;
await gm.req('room.settings', { changes: { 'traffic.max': 14 } });
await sleep(63000);
const t13 = Object.keys(rows(gm.last));
ck('teto 12 apaga 2; de volta a 14, a reposição cria um carro com motorista por minuto', t12 === 12 && t13.length === 13 && t13.some(id => id.startsWith('tv') && !(id in B)), { t12, t13: t13.length });
// trava da conversão (cena v1)
const made = await gm.req('scene.create', { scene: { name: 'V1', traffic: { v: 1, nodes: [[0, 0, 2, 0, 0], [60, 0, 2, 0, 0]], edges: [[0, 1, 0, -2.5, 1, 0, 60, 0, 0], [1, 0, 60, 2.5, -1, 0, 60, 0, 0]] } } });
const sid2 = made.data?.id || made.data?.sceneId;
const state2 = await connect(roomId, 'Leitor3');
const v1id = sid2 || Object.values(state2.welcome.state.scenes).find(s => s.name === 'V1')?.id;
await state2.close();
const b1 = (await gm.req('traffic.convert', { sceneId: v1id, op: 'begin' })).data;
const b2 = (await again.req('traffic.convert', { sceneId: v1id, op: 'begin' })).data;
await gm.close(); await sleep(300);
const b3 = (await again.req('traffic.convert', { sceneId: v1id, op: 'begin' })).data;
const done = (await again.req('traffic.convert', { sceneId: v1id, op: 'done' })).data;
const b4 = (await again.req('traffic.convert', { sceneId: v1id, op: 'begin' })).data;
ck('trava: um só mestre; solta quando ele cai; v2 não repete', b1?.granted && b2?.reason === 'busy' && b3?.granted && done?.granted && b4?.reason === 'done', { b1: b1?.granted, b2: b2?.reason, b3: b3?.granted, done: done?.granted, b4: b4?.reason });
await again.close();
const pass = checks.every(c => c.ok);
console.log(JSON.stringify({ pass, ok: checks.filter(c => c.ok).length, total: checks.length }));
process.exit(pass ? 0 : 1);
