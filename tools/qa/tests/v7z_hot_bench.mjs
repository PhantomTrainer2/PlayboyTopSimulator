// V7 Z (servidor quente): medição do custo por mensagem dos handlers quentes numa sala sintética de ~17 mil entidades.
// Node puro (sem navegador). Para cada tipo (token.move, entity.update pose, drag) e cada papel (mestre e jogadora
// dona do token) sobe o servidor real 3 vezes com o mesmo estado: (a) nenhuma mensagem, (b) 1 mensagem (a 1ª da sala
// depois de aberta), (c) 1 + N. Com --cpu-prof, o custo por mensagem = (perfil c − perfil a) / N e a 1ª mensagem =
// (perfil b − perfil a), por função. Também mede o tempo de cada ack (ms, do envio ao ack) e o tempo de abertura da
// sala (hello → welcome, que é onde roda a migração do inventário).
// Saída: tools/qa/out/v7z_hot/bench<TAG>.json. Env: PORT (3662), N (50), SEED (4), TAG (''), ROLES (gm,player).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { seedRoom, startServer, stopServer, connectGM, stats, ROOT } from './v7z_hot_lib.mjs';

const PORT = +(process.env.PORT || 3662), N = +(process.env.N || 50), SEED = +(process.env.SEED || 4);
const TAG = process.env.TAG || '';
const ROLES = (process.env.ROLES || 'gm,player').split(',');
const OUT = path.join(ROOT, 'tools', 'qa', 'out', 'v7z_hot');
const DATA = path.join(OUT, 'data' + PORT);
const PROF = path.join(OUT, 'prof' + TAG);
fs.rmSync(PROF, { recursive: true, force: true });
fs.mkdirSync(PROF, { recursive: true });

const seeded = await seedRoom(DATA, { seed: SEED, mode: 'old' });
const ORIG = fs.readFileSync(seeded.file, 'utf8');
const sceneId = seeded.sceneIds[0];
const tok = Object.values(JSON.parse(ORIG).scenes[sceneId].entities).find(e => e.kind === 'token');
const actorId = tok.actorId;

/** Uma execução: reinicia o servidor sobre o estado original; `count` mensagens do tipo `kind` pelo papel `role`. */
async function run(kind, role, count, tag) {
  fs.writeFileSync(seeded.file, ORIG);
  const dirProf = path.join(PROF, `${kind}-${role}-${tag}`);
  fs.mkdirSync(dirProf, { recursive: true });
  const srv = await startServer(PORT, DATA, { cpuProfDir: dirProf });
  const acks = [];
  let gm = null, pl = null, joinMs = null;
  try {
    gm = await connectGM(PORT, seeded.roomId, seeded.gmPassword);
    joinMs = +gm.joinMs.toFixed(1);
    // a jogadora já é dona do token (semeado na sala): nenhuma mensagem de preparo antes da medição
    pl = await connectPlayer();
    await new Promise(r => setTimeout(r, 300));
    const sender = role === 'player' ? pl : gm;
    for (let i = 0; i < count; i++) {
      const x = tok.position[0] + 0.05 * (i + 1), z = tok.position[2] + 0.03 * (i + 1);
      let msg;
      if (kind === 'token.move') msg = { t: 'token.move', sceneId, id: tok.id, position: [x, 0, z] };
      else if (kind === 'entity.update') msg = { t: 'entity.update', sceneId, id: tok.id, changes: { pose: i % 2 ? 'sit' : 'stand' } };
      else msg = { t: 'drag', sceneId, id: tok.id, position: [x, 0, z], facing: 0 };
      acks.push(await sender.timed(msg.t, msg));
    }
  } finally {
    if (pl) await pl.close();
    if (gm) await gm.close();
    await stopServer(srv);
  }
  const bad = acks.filter(a => !a.ok);
  return { joinMs, acks: acks.map(a => +a.ms.toFixed(2)), bad: bad.slice(0, 3).map(b => b.error) };
}

/** Jogadora (sem senha: a sala não tem senha de jogador). */
async function connectPlayer() {
  const WS = createRequire(path.join(ROOT, 'package.json'))('ws');
  const ws = new WS(`ws://localhost:${PORT}/ws`);
  let welcome = null;
  const pending = new Map(); let rid = 0;
  ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m.t === 'welcome') welcome = m; if (m.t === 'ack' && pending.has(m.rid)) { pending.get(m.rid)(m); pending.delete(m.rid); } });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', roomId: seeded.roomId, userId: seeded.player.id, secret: seeded.player.secret, name: 'Jogadora QA', color: '#aa3366' }));
  while (!welcome) await new Promise(r => setTimeout(r, 5));
  const timed = (t, payload) => new Promise(resolve => {
    const id = 'p' + (++rid); const a = process.hrtime.bigint();
    pending.set(id, m => resolve({ ms: Number(process.hrtime.bigint() - a) / 1e6, ok: m.ok, error: m.error || null }));
    ws.send(JSON.stringify({ t, rid: id, ...payload }));
  });
  const request = (t, payload) => timed(t, payload);
  const close = () => new Promise(r => { ws.once('close', r); ws.close(); setTimeout(r, 1500).unref(); });
  return { welcome, timed, request, close };
}

/** Soma de tempo por função (self e inclusivo) de um .cpuprofile. */
function profileTotals(dir) {
  const f = fs.readdirSync(dir).find(x => x.endsWith('.cpuprofile'));
  if (!f) return { self: new Map(), incl: new Map(), total: 0 };
  const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const byId = new Map(p.nodes.map(n => [n.id, n]));
  const parent = new Map();
  for (const n of p.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const key = n => {
    const cf = n.callFrame;
    const u = (cf.url || '').replace(/^file:\/\/\/?/, '').replace(/\\/g, '/');
    const short = u.includes('/server/') ? u.slice(u.indexOf('/server/') + 1) : u.includes('/public/') ? 'public/' + u.split('/public/')[1] : u.split('/').pop();
    return `${cf.functionName || '(anon)'} ${short}:${cf.lineNumber + 1}`;
  };
  const self = new Map(), incl = new Map();
  let total = 0;
  for (let i = 0; i < p.samples.length; i++) {
    const dt = (p.timeDeltas[i] || 0) / 1000;
    total += dt;
    let id = p.samples[i];
    const n0 = byId.get(id);
    if (n0) { const k = key(n0); self.set(k, (self.get(k) || 0) + dt); }
    const seen = new Set();
    while (id !== undefined) {
      const n = byId.get(id);
      if (!n) break;
      const k = key(n);
      if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + dt); }
      id = parent.get(id);
    }
  }
  return { self, incl, total };
}

/** Diferença de perfis (b − a) dividida por `div` mensagens: custo por mensagem por função. */
function diffPer(a, b, div, map = 'self') {
  const out = [];
  for (const [k, v] of b[map]) {
    const d = v - (a[map].get(k) || 0);
    if (d > 0) out.push({ fn: k, msPerMsg: +(d / div).toFixed(3) });
  }
  return out.sort((x, y) => y.msPerMsg - x.msPerMsg);
}

const result = { room: { counts: seeded.counts }, N, PORT, handlers: {} };
const T0 = Date.now();
for (const role of ROLES) for (const kind of ['token.move', 'entity.update', 'drag']) {
  const k = `${kind} (${role})`;
  const base = await run(kind, role, 0, 'base');
  const first = await run(kind, role, 1, 'one');
  const many = await run(kind, role, 1 + N, 'many');
  const pBase = profileTotals(path.join(PROF, `${kind}-${role}-base`));
  const pOne = profileTotals(path.join(PROF, `${kind}-${role}-one`));
  const pMany = profileTotals(path.join(PROF, `${kind}-${role}-many`));
  result.handlers[k] = {
    joinMsSalaAberta: first.joinMs,
    ackFirstMs: first.acks[0],
    ackNextMs: stats(many.acks.slice(1)),
    ackNextMaxIdx: many.acks.indexOf(Math.max(...many.acks.slice(1))),
    errors: [...base.bad, ...first.bad, ...many.bad].slice(0, 3),
    firstTopSelf: diffPer(pBase, pOne, 1, 'self').slice(0, 10),
    nextTopSelf: diffPer(pOne, pMany, N, 'self').slice(0, 10),
    nextTopInclServer: diffPer(pOne, pMany, N, 'incl').filter(x => /server\//.test(x.fn)).slice(0, 10),
  };
  console.error(k, 'join', first.joinMs, 'ack 1ª', first.acks[0], 'próx', JSON.stringify(stats(many.acks.slice(1))));
}
result.secs = Math.round((Date.now() - T0) / 1000);
// critério (brief V7 Z): 1º token.move < 50 ms; demais mensagens com p90 < 5 ms; nenhuma recusa
const H = result.handlers;
result.gate = {
  primeiroTokenMoveMenorQue50: Object.entries(H).filter(([k]) => k.startsWith('token.move')).every(([, h]) => h.ackFirstMs < 50),
  demaisP90MenorQue5: Object.values(H).every(h => h.ackNextMs.p90 < 5),
  semRecusa: Object.values(H).every(h => h.errors.length === 0),
};
result.pass = Object.values(result.gate).every(Boolean);
fs.writeFileSync(path.join(OUT, `bench${TAG}.json`), JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
