// V9 (3.2g) — o metrô num servidor REAL por WebSocket, sem navegador (não usa a trava do run.mjs).
//  Cidade de Tóquio média (semente 3: o trem chega a 10 m/s) gerada com o metrô ligado, mestre e jogadora. Recusas de embarque, andar/sentar, uma volta
//  inteira (posição do servidor x conta do cliente), movimentos ignorados a bordo, reconexão, cena duplicada, desembarque
//  noutra estação sem ser puxado, portas fechando com gente dentro, corpo carregado, atropelamento, parar/seguir, linha
//  apagada, custo (metro.stats).
// Uso (em tools/qa, com o servidor rodando): node tests/y9_f3b_metro_srv.mjs [porta=3631] [volta=1]
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { G, entitiesOf } from './y9_f3b_transito_lib.mjs';

const root = new URL('../../../public/js/', import.meta.url);
const { METRO } = await import(new URL('build/metroPlan.js', root));
const L = await import(new URL('shared/metroLine.js', root));
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PORT = +(process.argv[2] || 3631), LAP = process.argv[3] !== '0', BASE = `http://localhost:${PORT}`;
const WebSocket = createRequire(path.join(REPO, 'package.json'))('ws');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const checks = [];
const ck = (n, ok, d) => { checks.push({ n, ok: !!ok }); console.log(ok ? 'ok  ' : 'FAIL', n, d === undefined ? '' : JSON.stringify(d)); };

async function connect(roomId, name, { gm = false, resume = null } = {}) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const pending = new Map(); let rid = 0;
  const c = { ws, welcome: null, msgs: [] };
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'welcome') c.welcome = m;
    else if (m.t === 'ack' && pending.has(m.rid)) { pending.get(m.rid)(m); pending.delete(m.rid); }
    else c.msgs.push(m);
  });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', ...(resume || (gm ? { asGM: true, gmPassword: 'gm123' } : {})) }));
  for (let i = 0; !c.welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
  c.req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => resolve({ ok: false, error: 'timeout' }), 30000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
  c.tell = (t, p = {}) => ws.send(JSON.stringify({ t, ...p }));
  c.close = () => new Promise(res => { if (ws.readyState === 3) return res(); ws.once('close', res); ws.close(); });
  return c;
}

const r = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F3B metro', gmPassword: 'gm123', system: 'ordem-paranormal' }) });
const { id: roomId } = await r.json();
const gm = await connect(roomId, 'Mestre QA', { gm: true });
let pj = await connect(roomId, 'Jogadora');
const sid = gm.welcome.state.activeSceneId, pid = pj.welcome.user.id;

METRO.on = true;
const map = G.generateMap('japan-modern', { size: 'medium', seed: 3, night: false });
const all = entitiesOf(map);
const lineRaw = L.linesOf(all)[0];
// sem os passageiros NPC do gerador: o teste põe os dele
const list = Object.values(all).filter(e => !(e.kind === 'token' && e.ride) && e.npc?.role !== 'commuter' && e.npc?.role !== 'driver');
for (let i = 0; i < list.length; i += 400) {
  const out = await gm.req('entity.create', { sceneId: sid, entities: list.slice(i, i + 400) });
  if (!out.ok) { ck('criar o mapa', false, out.error); process.exit(1); }
}
await gm.req('scene.update', { id: sid, changes: { bounds: map.scene.bounds } });
const lineId = lineRaw.id, line = lineRaw.metro.line;
let run = lineRaw.metro.run;
console.log('linha', JSON.stringify({ st: line.st.length, len: line.len, trains: line.trains, T: Math.round(L.timetable(line).T) }));

// ---------------------------------------------------------------- ajudantes
/** Estado do servidor agora (um observador novo recebe tudo no welcome). */
async function snapshot() {
  const o = await connect(roomId, 'Observador', { gm: true });
  const s = { scenes: o.welcome.state.scenes, at: o.welcome.serverTime };
  await o.close();
  return s;
}
const ent = async (id, scene = sid) => (await snapshot()).scenes[scene].entities[id];
/** Espera um trem parado com a porta aberta há pouco: { t, st, T }. */
async function dwell(skipStation = -1, maxTau = 6) {
  for (let i = 0; i < 4000; i++) {
    for (let t = 0; t < line.trains; t++) {
      const T = L.trainAt(line, run, t, Date.now(), {});
      if (T.dwell && T.tau >= 1.2 && T.tau <= maxTau && T.station !== skipStation) return { t, st: T.station, T };
    }
    await sleep(100);
  }
  throw new Error('nenhum trem parou');
}
async function moving() {
  for (let i = 0; i < 4000; i++) {
    for (let t = 0; t < line.trains; t++) { const T = L.trainAt(line, run, t, Date.now(), {}); if (!T.dwell && T.v > 4 && T.left > 5) return { t, T }; }
    await sleep(100);
  }
  throw new Error('nenhum trem andando');
}
/** Ponto do mundo a partir de coordenadas locais do vagão. */
const at = (T, c, x, z, y = line.floor) => { const w = L.toWorld(L.carPose(line, T.s, c, {}), x, z); return [+w.x.toFixed(3), y, +w.z.toFixed(3)]; };
const platform = (d, x = L.SPEC.DOOR_X[1], off = 1.85) => at(d.T, 0, x, d.T.side * off);
async function token(name, owner, position, extra = {}) {
  const out = await gm.req('entity.create', { sceneId: sid, entity: { kind: 'token', name, position, ownerIds: owner ? [owner] : [], ...extra } });
  return out.data.ids[0];
}
const move = (c, id, position) => c.req('token.move', { sceneId: sid, id, position });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

// ---------------------------------------------------------------- recusas
const ana = await token('Ana', pid, [0, 0.06, 0]);
const outro = await token('Alheio', null, [2, 0.06, 0]);
{
  const m = await moving();
  await move(gm, ana, at(m.T, 0, 2.1, 1.85));
  const out = await pj.req('metro.board', { sceneId: sid, id: ana, line: lineId, train: m.t, car: 0 });
  ck('embarcar com a porta fechada é recusado', !out.ok && /fechadas/.test(out.error), out.error);
}
let d = await dwell(-1, 3);
await move(gm, ana, platform(d, 2.1, 8));
let out = await pj.req('metro.board', { sceneId: sid, id: ana, line: lineId, train: d.t, car: 0 });
ck('embarcar de longe é recusado', !out.ok && /perto/.test(out.error), out.error);
await move(gm, ana, at(d.T, 0, 2.1, d.T.side * 1.85, 0.06));
out = await pj.req('metro.board', { sceneId: sid, id: ana, line: lineId, train: d.t, car: 0 });
ck('embarcar do chão, embaixo da plataforma, é recusado', !out.ok && /plataforma/.test(out.error), out.error);
await move(gm, ana, platform(d));
await move(gm, outro, platform(d, -2.1));
out = await pj.req('metro.board', { sceneId: sid, id: outro, line: lineId, train: d.t, car: 0 });
ck('token alheio é recusado', !out.ok && /não é seu/.test(out.error), out.error);
await gm.req('entity.update', { sceneId: sid, id: ana, changes: { pose: 'dead' } });
out = await pj.req('metro.board', { sceneId: sid, id: ana, line: lineId, train: d.t, car: 0 });
ck('morto não embarca', !out.ok, out.error);
await gm.req('entity.update', { sceneId: sid, id: ana, changes: { pose: null } });

// ---------------------------------------------------------------- embarque
d = await dwell(-1, 4);
await move(gm, ana, platform(d));
out = await pj.req('metro.board', { sceneId: sid, id: ana, line: lineId, train: d.t, car: 0 });
let tk = await ent(ana);
ck('embarque com a porta aberta', out.ok && tk.ride?.line === lineId && tk.ride.t === d.t && L.innerFree(tk.ride.x, tk.ride.z, 0.15, d.T.side), out.ok ? tk.ride : out.error);
const startStation = d.st;
// mestre: o token.move que vinha a caminho (perto do ponto de embarque) não derruba
await move(gm, ana, platform(d));
ck('token.move atrasado do mestre logo após o embarque é ignorado', !!(await ent(ana)).ride);
await move(pj, ana, [0, 0.06, 0]);
pj.tell('drag', { sceneId: sid, id: ana, position: [0, 0.06, 0], facing: 0, foot: true });
await pj.req('entity.update', { sceneId: sid, id: ana, changes: { position: [1, 0.06, 1], facing: 1 } });
await sleep(200);
tk = await ent(ana);
ck('movimento do jogador a bordo é ignorado (token.move, drag, entity.update)', !!tk.ride && Math.abs(tk.position[1] - line.floor) < 0.01 && dist(tk.position, [0, 0, 0]) > 5, tk.position);
out = await pj.req('entity.update', { sceneId: sid, id: ana, changes: { ride: null } });
ck('jogador não escreve o ride direto', !out.ok, out.error);

// ---------------------------------------------------------------- andar e sentar
const walk = (c, id, x, z, final = false) => c.req('metro.walk', { sceneId: sid, id, x, z, f: 0.5, final });
gm.msgs.length = 0;
let ok = true, x = tk.ride.x, z = tk.ride.z;
for (const [nx, nz] of [[x, 0.4 * Math.sign(z)], [x - 0.7, 0.4 * Math.sign(z)], [x - 1.4, 0.3 * Math.sign(z)]]) { const q = await walk(pj, ana, +nx.toFixed(2), +nz.toFixed(2)); ok &&= q.ok && q.data.ok; await sleep(130); x = nx; z = nz; }
ck('andar dentro do vagão é aceito', ok);
ck('os outros recebem metro.walk', gm.msgs.filter(m => m.t === 'metro.walk' && m.id === ana).length === 3);
out = await walk(pj, ana, +x.toFixed(2), 1.3 * Math.sign(z));
ck('atravessar o banco/parede é recusado', out.ok && !out.data.ok && out.data.reason === 'parede', out.data);
out = await walk(pj, ana, 9, 0);
ck('fora do vagão é recusado', !out.data.ok);
await walk(pj, ana, 3.5, 0.4, true);
out = await walk(pj, ana, -3.5, 0.4); // 7 m no mesmo instante
ck('passo rápido demais é recusado', out.data.ok === false && out.data.reason === 'rápido demais', out.data);
await sleep(1100);
out = await pj.req('metro.sit', { sceneId: sid, id: ana, seat: 9 });
tk = await ent(ana);
if (!out.ok) { // longe do banco 9: chega perto e tenta de novo
  await sleep(1000);
  await walk(pj, ana, L.SEATS[9].x, 0.5 * Math.sign(L.SEATS[9].z), true);
  out = await pj.req('metro.sit', { sceneId: sid, id: ana, seat: 9 });
  tk = await ent(ana);
}
ck('sentar num lugar livre', out.ok && tk.ride.seat === 9 && tk.pose === 'sit', out.error || tk.ride);
const bia = await token('Bia', null, [0, 0.06, 3], { ride: { line: lineId, t: d.t, c: 0, x: 0.3, z: -0.4, f: 0, seat: null } });
out = await gm.req('metro.sit', { sceneId: sid, id: bia, seat: 9 });
ck('lugar ocupado é recusado', !out.ok && /ocupado/.test(out.error), out.error);
await gm.req('entity.delete', { sceneId: sid, ids: [bia] });
await pj.req('metro.sit', { sceneId: sid, id: ana, seat: null });
tk = await ent(ana);
ck('levantar', tk.ride.seat === null && !tk.pose && Math.abs(tk.ride.z) === 0.5, tk.ride);

// ---------------------------------------------------------------- reconexão e cena duplicada
const secret = pj.welcome.secret;
await pj.close();
await sleep(1500);
pj = await connect(roomId, 'Jogadora', { resume: { userId: pid, secret, resume: true } });
const rec = pj.welcome.state.scenes[sid].entities[ana];
ck('queda e volta a bordo: ainda no vagão', rec?.ride?.line === lineId && Math.abs(rec.position[1] - line.floor) < 0.01, rec?.ride);
const dup = await gm.req('scene.duplicate', { id: sid });
{
  const copy = (await snapshot()).scenes[dup.data.id].entities;
  const nl = Object.values(copy).find(e => e.metro), p = Object.values(copy).find(e => e.name === 'Ana');
  ck('cena duplicada: passageiro ligado à linha da cópia', !!nl && nl.id !== lineId && p.ride?.line === nl.id, { copia: nl?.id, ride: p.ride?.line });
  await gm.req('scene.delete', { id: dup.data.id });
}

// ---------------------------------------------------------------- uma volta inteira
if (LAP) {
  const T = L.timetable(line).T, t0 = Date.now(), errs = [], seen = new Set();
  while ((Date.now() - t0) / 1000 < T) {
    const s = await snapshot(), e = s.scenes[sid].entities[ana];
    let best = Infinity;
    for (let back = 0; back <= 650; back += 10) { const w = L.ridePose(line, run, e.ride, s.at - back, {}); best = Math.min(best, dist(e.position, [w.x, 0, w.z])); }
    errs.push(best);
    const q = L.trainAt(line, run, e.ride.t, s.at, {});
    if (q.dwell) seen.add(q.station);
    await sleep(3700);
  }
  const max = Math.max(...errs);
  ck('volta inteira: posição do servidor a ≤ 0,3 m da conta do cliente', max <= 0.3, { amostras: errs.length, maxM: +max.toFixed(3), paradasVistas: seen.size, voltaS: Math.round(T) });
}

// ---------------------------------------------------------------- desembarque
{
  const m = await (async () => { for (;;) { const T = L.trainAt(line, run, d.t, Date.now(), {}); if (!T.dwell && T.left > 4) return T; await sleep(200); } })();
  out = await pj.req('metro.leave', { sceneId: sid, id: ana, position: at(m, 0, 2.1, 1.85) });
  ck('desembarcar com a porta fechada é recusado', !out.ok && /fechadas/.test(out.error), out.error);
}
const waitTrain = async (t, skip) => { for (;;) { const T = L.trainAt(line, run, t, Date.now(), {}); if (T.dwell && T.tau >= 1.2 && T.tau < 10 && T.station !== skip) return { t, st: T.station, T }; await sleep(150); } };
const e2 = await waitTrain(d.t, startStation);
out = await pj.req('metro.leave', { sceneId: sid, id: ana, position: at(e2.T, 0, 2.1, -e2.T.side * 1.85) });
ck('desembarcar pelo lado sem plataforma é recusado', !out.ok, out.error);
const where = platform(e2);
out = await pj.req('metro.leave', { sceneId: sid, id: ana, position: where });
await sleep(1200);
tk = await ent(ana);
ck('desembarque noutra estação', out.ok && !tk.ride && dist(tk.position, where) < 0.05 && tk.position[1] === line.floor, out.error || { de: startStation, ate: e2.st, pos: tk.position });
const step = [where[0] + 0.6, line.floor, where[2] + 0.4];
out = await move(pj, ana, step);
await sleep(1200);
tk = await ent(ana);
ck('depois de descer anda normalmente, sem ser puxado', out.ok && !tk.ride && dist(tk.position, step) < 0.05, tk.position);

// ---------------------------------------------------------------- corpo carregado + mestre arrastando
{
  const q = await dwell(-1, 3);
  await move(gm, ana, platform(q));
  const caio = await token('Caio', null, platform(q, 2.9), { pose: 'dead' });
  const c1 = await pj.req('actions.carry', { sceneId: sid, carrierId: ana, targetId: caio });
  out = await pj.req('metro.board', { sceneId: sid, id: ana, line: lineId, train: q.t, car: 0 });
  let a = await ent(ana), c = await ent(caio);
  ck('quem carrega leva o corpo junto', c1.ok && out.ok && c.ride?.line === lineId && c.ride.x === a.ride.x && c.ride.z === a.ride.z, c1.error || out.error || c.ride);
  await walk(pj, ana, a.ride.x, +(0.4 * Math.sign(a.ride.z)).toFixed(2), true);
  a = await ent(ana); c = await ent(caio);
  ck('o corpo segue quem carrega (inclusive a posição)', c.ride.z === a.ride.z && dist(a.position, c.position) < 0.3, { a: a.position, c: c.position });
  // o mestre tira o corpo do trem arrastando: solta e move
  await pj.req('actions.release', { sceneId: sid, carrierId: ana, position: a.position });
  c = await ent(caio);
  ck('soltar o corpo a bordo: continua no trem', c.ride?.line === lineId, c.ride);
  await sleep(1600);
  await move(gm, caio, [0, 0.06, 0]);
  await sleep(700);
  c = await ent(caio);
  ck('mestre arrastando tira do trem', !c.ride && dist(c.position, [0, 0, 0]) < 0.05, c.position);
  gm.tell('drag', { sceneId: sid, id: ana, position: [0, 0.06, 1], facing: 0 });
  await sleep(300);
  ck('drag do mestre solta o passageiro', !(await ent(ana)).ride);
}

// ---------------------------------------------------------------- portas fecham com gente dentro
{
  const q = await dwell(-1, 5);
  const duda = await token('Duda', null, at(q.T, 1, 0.4, 0.3));
  const before = await ent(duda);
  await sleep((L.SPEC.DOOR_CLOSED - L.trainAt(line, run, q.t, Date.now(), {}).tau) * 1000 + 900);
  const e = await ent(duda);
  ck('quem está dentro quando a porta fecha vai junto', !before.ride && e.ride?.line === lineId && e.ride.t === q.t && e.ride.c === 1 && Math.abs(e.ride.x - 0.4) < 0.05, e.ride);
  await gm.req('entity.update', { sceneId: sid, id: duda, changes: { furniture: { id: 'x', slot: 0 } } });
  ck('sentar num móvel / entrar em veículo tira o vínculo', !(await ent(duda)).ride);
  await gm.req('entity.delete', { sceneId: sid, ids: [duda] });
}

// ---------------------------------------------------------------- atropelamento na via
{
  const m = await moving();
  // um ponto do trilho 4 s à frente
  const ahead = L.trainAt(line, run, m.t, Date.now() + 4000, {});
  const P = L.carPose(line, ahead.s, 1, {});
  gm.msgs.length = 0;
  const eva = await token('Eva', null, [+P.x.toFixed(2), line.floor, +P.z.toFixed(2)]);
  await sleep(7000);
  const hurt = gm.msgs.find(q => q.t === 'destr.hurt' && q.list.some(h => h.id === eva));
  ck('token parado na via é atropelado (dano pelo mestre + arremesso)', !!hurt && gm.msgs.some(q => q.t === 'fx' && q.fx.type === 'gore.fall' && q.fx.id === eva), hurt?.list);
  gm.msgs.length = 0;
  const q = await dwell(-1, 3);
  const fred = await token('Fred', null, platform(q, 0, 1.7));
  await sleep(2500);
  ck('quem está na plataforma não é atropelado', !gm.msgs.some(z => z.t === 'destr.hurt' && z.list.some(h => h.id === fred)));
  await gm.req('entity.delete', { sceneId: sid, ids: [eva, fred] });
}

// ---------------------------------------------------------------- parar e seguir
{
  out = await pj.req('metro.ctl', { sceneId: sid, line: lineId, op: 'stop' });
  ck('parar os trens é só do mestre', !out.ok, out.error);
  out = await gm.req('metro.ctl', { sceneId: sid, line: lineId, op: 'stop' });
  run = out.data.run;
  const a = L.trainAt(line, run, 0, Date.now(), {}).s;
  await sleep(1500);
  const b = L.trainAt(line, run, 0, Date.now(), {}).s;
  out = await gm.req('metro.ctl', { sceneId: sid, line: lineId, op: 'go' });
  run = out.data.run;
  const c = L.trainAt(line, run, 0, Date.now(), {}).s;
  ck('parar congela e seguir volta de onde estava', a === b && Math.min(Math.abs(c - a), line.len - Math.abs(c - a)) < 1, { a, b, c });
}

// ---------------------------------------------------------------- casos de borda a bordo
{
  const board = async (id, c = gm) => {
    const q = await dwell(-1, 3);
    await move(gm, id, platform(q));
    const o = await c.req('metro.board', { sceneId: sid, id, line: lineId, train: q.t, car: 0 });
    if (!o.ok) ck('embarcar para o caso de borda', false, o.error);
    return q;
  };
  // o mais rápido que esta linha chega (paradas próximas e curvas podem não deixar chegar a 10 m/s)
  const vmax = Math.max(...Array.from({ length: 3000 }, (_, i) => L.trainAt(line, run, 0, Date.now() + i * 100, {}).v));
  console.log('velocidade máxima na linha', vmax.toFixed(2));
  const fast = async t => { for (let i = 0; i < 3000; i++) { const T = L.trainAt(line, run, t, Date.now(), {}); if (!T.dwell && T.v > vmax * 0.9) return T; await sleep(100); } throw new Error('o trem não acelerou'); };
  const near = async id => { const s = await snapshot(), e = s.scenes[sid].entities[id]; if (!e.ride) return null; let best = Infinity; for (let back = 0; back <= 650; back += 10) { const w = L.ridePose(line, run, e.ride, s.at - back, {}); best = Math.min(best, dist(e.position, [w.x, 0, w.z])); } return best; };

  // morrer com o trem andando
  let q = await board(ana, pj);
  await fast(q.t);
  await gm.req('entity.update', { sceneId: sid, id: ana, changes: { pose: 'dead' } });
  await sleep(700);
  let e = await ent(ana);
  ck('morreu com o trem andando: continua no vagão', !!e.ride && (await near(ana)) <= 0.3, e.ride);
  const w1 = await walk(pj, ana, e.ride.x, 0.2), l1 = await pj.req('metro.leave', { sceneId: sid, id: ana, position: platform(q) });
  ck('morto não anda nem desembarca', !w1.ok && !l1.ok && /mexer/.test(w1.error) && /mexer/.test(l1.error), [w1.error, l1.error]);
  out = await gm.req('gore.ragdoll', { sceneId: sid, tokenId: ana, position: [e.position[0] + 3, e.position[1], e.position[2]] });
  await sleep(200);
  ck('o arremesso atrasado do corpo não mexe em quem está no trem', out.ok && out.data.riding === true && !!(await ent(ana)).ride, out.data || out.error);
  await gm.req('entity.update', { sceneId: sid, id: ana, changes: { pose: null } });

  // o jogador não sai "pendurando-se" em algo de fora
  await pj.req('entity.update', { sceneId: sid, id: ana, changes: { climbing: { id: lineId } } });
  await pj.req('entity.update', { sceneId: sid, id: ana, changes: { vehicleId: lineId, seat: 0 } });
  await pj.req('entity.update', { sceneId: sid, id: ana, changes: { furniture: { id: lineId, slot: 0 } } });
  e = await ent(ana);
  ck('jogador a bordo não escala, não dirige, não senta em móvel de fora', !!e.ride && !e.climbing && !e.vehicleId && !e.furniture, { c: e.climbing, v: e.vehicleId, f: e.furniture });
  out = await pj.req('interact', { sceneId: sid, entityId: lineId, action: 'enter', value: { tokenId: ana } });
  ck('jogador a bordo não entra em veículo pelo interact', !out.ok && /Saia do trem/.test(out.error), out.error);

  // outra cena ativa e volta
  const other = await gm.req('scene.create', { scene: { name: 'Outra' } });
  await gm.req('scene.activate', { id: other.data.id });
  await sleep(4000);
  await gm.req('scene.activate', { id: sid });
  await sleep(900);
  const off = await near(ana);
  ck('ativar outra cena e voltar: ainda no vagão, na posição certa', off !== null && off <= 0.3, { maxM: off });
  await gm.req('scene.delete', { id: other.data.id });

  // carregado vivo não sai andando; sentar carregando é recusado
  await gm.req('entity.update', { sceneId: sid, id: ana, changes: { furniture: { id: 'x', slot: 0 } } }); // mestre tira do trem
  await gm.req('entity.update', { sceneId: sid, id: ana, changes: { furniture: null } });
  const gil = await token('Gil', null, [0, 0.06, 5], { ride: { line: lineId, t: 0, c: 0, x: 0.3, z: 0.3, f: 0, seat: null } });
  const hugo = await token('Hugo', null, [0, 0.06, 6], { ride: { line: lineId, t: 0, c: 0, x: -0.3, z: 0.3, f: 0, seat: null }, ownerIds: [pid] });
  await sleep(700);
  e = await ent(gil);
  await gm.req('entity.update', { sceneId: sid, id: gil, changes: { ownerIds: [pid] } });
  const c2 = await gm.req('actions.carry', { sceneId: sid, carrierId: hugo, targetId: gil });
  const w2 = await walk(pj, gil, 0.6, 0.3);
  ck('quem é carregado não sai andando', c2.ok && !w2.ok && /carregado/.test(w2.error), c2.error || w2.error);
  out = await gm.req('metro.sit', { sceneId: sid, id: hugo, seat: 4 });
  ck('sentar carregando alguém é recusado', !out.ok && /carrega/.test(out.error), out.error);
  await gm.req('actions.release', { sceneId: sid, carrierId: hugo });
  await gm.req('entity.delete', { sceneId: sid, ids: [gil, hugo] });

  // soltar o corpo com o trem rápido (a posição gravada no servidor está atrasada)
  const iva = await token('Iva', null, [0, 0.06, 7], { pose: 'dead' });
  for (let k = 0; k < 3; k++) {
    q = await dwell(-1, 3);
    await move(gm, ana, platform(q));
    await move(gm, iva, platform(q, 2.9));
    const c3 = await pj.req('actions.carry', { sceneId: sid, carrierId: ana, targetId: iva });
    const b = await pj.req('metro.board', { sceneId: sid, id: ana, line: lineId, train: q.t, car: 0 });
    await fast(q.t);
    await sleep(120 * k);
    const p = (await ent(ana)).position;
    out = await pj.req('actions.release', { sceneId: sid, carrierId: ana, position: p });
    await sleep(700);
    const body = await ent(iva);
    ck(`soltar o corpo com o trem rápido: continua a bordo (${k + 1})`, c3.ok && b.ok && out.ok && body.ride?.line === lineId && !!(await ent(ana)).ride, c3.error || b.error || out.error || body.position);
    // e o mestre arrastando quem carrega leva os dois para fora
    if (k === 2) {
      await gm.req('actions.release', { sceneId: sid, carrierId: ana });
      const c4 = await gm.req('actions.carry', { sceneId: sid, carrierId: ana, targetId: iva });
      await move(gm, ana, [0, 0.06, 2]);
      await sleep(700);
      const a = await ent(ana), c = await ent(iva);
      ck('mestre arrasta quem carrega o corpo: os dois ficam sem ride', c4.ok && !a.ride && !c.ride, c4.error || { a: a.ride, c: c.ride });
    } else await gm.req('actions.release', { sceneId: sid, carrierId: ana });
    await gm.req('entity.update', { sceneId: sid, id: ana, changes: { furniture: { id: 'x', slot: 0 } } });
    await gm.req('entity.update', { sceneId: sid, id: ana, changes: { furniture: null } });
    await gm.req('entity.update', { sceneId: sid, id: iva, changes: { furniture: { id: 'x', slot: 0 } } });
    await gm.req('entity.update', { sceneId: sid, id: iva, changes: { furniture: null } });
  }

  // `ride` de uma linha que não existe: o jogador não fica congelado
  const jo = await token('Jo', pid, [0, 0.06, 0], { ride: { line: 'tvnaoexiste', t: 0, c: 0, x: 0, z: 0, f: 0, seat: null } });
  out = await move(pj, jo, [0.5, 0.06, 0.5]);
  e = await ent(jo);
  ck('ride órfão é limpo e o movimento passa', out.ok && !e.ride && dist(e.position, [0.5, 0, 0.5]) < 0.05, { err: out.error, pos: e.position });
  await gm.req('entity.delete', { sceneId: sid, ids: [iva, jo] });

  // carregar não atravessa porta fechada
  const kai = await token('Kai', null, [0, 0.06, 8]);
  q = await board(kai);
  await move(gm, ana, platform(q));
  for (;;) { const T = L.trainAt(line, run, q.t, Date.now(), {}); if (T.dwell && T.station === q.st && T.tau >= 16.65 && T.tau <= 17.6) break; await sleep(60); }
  out = await pj.req('actions.carry', { sceneId: sid, carrierId: ana, targetId: kai });
  e = await ent(kai);
  ck('da plataforma não se tira ninguém pela porta fechada', !out.ok && /fechadas/.test(out.error) && !!e.ride && !(await ent(ana)).carry, out.error || e.ride);
  await gm.req('entity.delete', { sceneId: sid, ids: [kai] });

  // desembarcar carregando: o corpo sai junto
  const lia = await token('Lia', null, [0, 0.06, 9], { pose: 'dead' });
  q = await dwell(-1, 3);
  await move(gm, ana, platform(q));
  await move(gm, lia, platform(q, 2.9));
  const c5 = await pj.req('actions.carry', { sceneId: sid, carrierId: ana, targetId: lia });
  const b5 = await pj.req('metro.board', { sceneId: sid, id: ana, line: lineId, train: q.t, car: 0 });
  const down5 = platform(q);
  out = await pj.req('metro.leave', { sceneId: sid, id: ana, position: down5 });
  await sleep(700);
  const a5 = await ent(ana), l5 = await ent(lia);
  ck('desembarcar carregando: os dois saem, no mesmo lugar', c5.ok && b5.ok && out.ok && !a5.ride && !l5.ride && dist(a5.position, down5) < 0.05 && dist(l5.position, down5) < 0.05, c5.error || b5.error || out.error || { a: a5.position, c: l5.position });
  await gm.req('actions.release', { sceneId: sid, carrierId: ana });
  await gm.req('entity.delete', { sceneId: sid, ids: [lia] });
}

// ---------------------------------------------------------------- linha apagada
{
  const q = await dwell(-1, 3);
  await move(gm, ana, platform(q));
  out = await pj.req('metro.board', { sceneId: sid, id: ana, line: lineId, train: q.t, car: 0 });
  const stats = (await gm.req('metro.stats')).data;
  console.log('metro.stats', JSON.stringify(stats));
  ck('custo do relógio do metrô (média ≤ 1 ms)', stats.ticks > 20 && stats.avgMs <= 1, stats);
  ck('metro.stats é só do mestre', !(await pj.req('metro.stats')).ok);
  await gm.req('entity.delete', { sceneId: sid, ids: [lineId] });
  const e = await ent(ana);
  ck('linha apagada: passageiro no chão, na rua', out.ok && !e.ride && Math.abs(e.position[1] - 0.06) < 0.01 && L.nearestS(line, e.position[0], e.position[2], true).d < 0.1, e.position);
}

await gm.close(); await pj.close();
const bad = checks.filter(c => !c.ok).length;
console.log(`${checks.length - bad}/${checks.length}`, bad ? 'FALHOU' : 'PASSOU');
process.exit(bad ? 1 : 0);
