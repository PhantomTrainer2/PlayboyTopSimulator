// V7 Z (servidor quente): sala SINTÉTICA grande + servidor real + cliente WebSocket (Node puro, sem navegador).
// Usado por v7z_hot_bench.mjs (medição) e v7z_hot_equiv.mjs (equivalência). Não é teste sozinho.
// Sala: 3 cenas, ~17 mil entidades (props, paredes, portas, janelas, luzes, zonas, tokens), 300 personagens com ficha
// e mochila; a composição imita uma cidade/cyberpunk grande (o gerador do navegador não roda no Node).
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const here = path.dirname(url.fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..', '..');
const require = createRequire(path.join(ROOT, 'package.json'));
const WebSocket = require('ws');

export const COUNTS = { prop: 9000, wall: 3500, door: 500, window: 500, light: 1000, zone: 500, token: 1500 };
export const ACTORS = 300;

/** PRNG determinístico (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/**
 * Cria (ou recria) a sala sintética em `dataDir` (VTT_DATA). Devolve { roomId, gmPassword, counts, file }.
 * `mode`: 'old' = mesa antiga (tokens com mochila própria, sem espelho) | 'linked' = já ligada (invMirror).
 */
export async function seedRoom(dataDir, { seed = 4, mode = 'old', gmPassword = 'gm' } = {}) {
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dataDir, 'rooms'), { recursive: true });
  process.env.VTT_DATA = dataDir;
  const R = await import(url.pathToFileURL(path.join(ROOT, 'server/rooms.js')).href);
  const { createEntity, createScene } = await import(url.pathToFileURL(path.join(ROOT, 'public/js/shared/entities.js')).href);
  const room = R.createRoom({ name: 'Sala sintética grande', gmPassword, system: 'dnd5e' });
  const st = room.state;
  const rand = rng(seed);
  const R3 = (a, b) => a + (b - a) * rand();
  const pos = () => [R3(-300, 300), 0, R3(-300, 300)];
  // 3 cenas: 36% + 36% + 28% das entidades
  const split = [0.36, 0.36, 0.28];
  const sceneNames = ['Rua (cidade)', 'Shopping', 'Interior'];
  st.scenes = {};
  const scenes = [];
  for (let s = 0; s < 3; s++) {
    const sc = createScene({ name: sceneNames[s] });
    sc.id = R.newId('s');
    sc.entities = {};
    st.scenes[sc.id] = sc;
    scenes.push(sc);
  }
  st.activeSceneId = scenes[0].id;
  st.actors = {};
  const actorIds = [];
  for (let i = 0; i < ACTORS; i++) {
    const id = 'a' + i.toString(36) + 'x' + (1000 + i);
    actorIds.push(id);
    st.actors[id] = { id, name: 'Personagem ' + i, systemId: 'dnd5e', kind: 'character', ownerIds: [], data: { inventario: [{ id: 'row' + i, name: 'Corda', qtd: 1, peso: 1 }], moedas: { po: 10 } } };
  }
  const plan = [];
  for (const [kind, n] of Object.entries(COUNTS)) for (let i = 0; i < n; i++) plan.push(kind);
  for (let i = plan.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [plan[i], plan[j]] = [plan[j], plan[i]]; }
  const per = [Math.round(plan.length * split[0]), Math.round(plan.length * split[1])];
  const sceneOfIdx = i => (i < per[0] ? 0 : i < per[0] + per[1] ? 1 : 2);
  let tokIdx = 0;
  plan.forEach((kind, i) => {
    const sc = scenes[sceneOfIdx(i)];
    const id = R.newId('e');
    const base = { position: pos(), name: kind + ' ' + i };
    if (kind === 'token') {
      const actorId = actorIds[tokIdx % ACTORS];
      tokIdx++;
      const items = mode === 'linked' ? [] : [{ id: 'bag' + i, kind: 'item', name: 'Mochila ' + i, qty: 1, weight: 1 }];
      const e = createEntity('token', { ...base, actorId, inventory: { slots: 10, items } });
      if (mode === 'linked') e.invMirror = actorId;
      e.id = id; sc.entities[id] = e;
      return;
    }
    const e = createEntity(kind, base);
    e.id = id; sc.entities[id] = e;
  });
  st.users = {};
  // jogadora dona do primeiro token da cena 0 (a ficha também): entra com userId + secret, sem mensagem de preparo
  const PL = { id: 'u-qa-jogadora', secret: 's-qa-jogadora' };
  st.users[PL.id] = { id: PL.id, name: 'Jogadora QA', color: '#aa3366', role: 'player', diceTheme: 'classic', secretHash: R.hashSecret(PL.secret), createdAt: Date.now() };
  const firstTok = Object.values(scenes[0].entities).find(e => e.kind === 'token');
  if (firstTok) { firstTok.ownerIds = [PL.id]; st.actors[firstTok.actorId].ownerIds = [PL.id]; }
  R.saveRoomNow(room);
  const counts = {};
  for (const sc of scenes) for (const e of Object.values(sc.entities)) counts[e.kind] = (counts[e.kind] || 0) + 1;
  counts.total = plan.length;
  counts.scenes = scenes.map(s => Object.keys(s.entities).length);
  counts.actors = ACTORS;
  return { roomId: st.id, gmPassword, counts, sceneIds: scenes.map(s => s.id), file: path.join(dataDir, 'rooms', st.id + '.json'), player: PL };
}

/** Sobe o servidor real (server/index.js) na porta dada, com VTT_DATA = dataDir. Espera "Local:" no stdout. */
export function startServer(port, dataDir, { cpuProfDir = null } = {}) {
  // v7z_hot_boot.mjs importa server/index.js e sai (process.exit) quando recebe "exit" na entrada: no Windows o
  // SIGTERM mata o processo sem rodar o encerramento, e então o --cpu-prof não é gravado
  const args = [...(cpuProfDir ? ['--cpu-prof', '--cpu-prof-dir=' + cpuProfDir] : []), path.join(here, 'v7z_hot_boot.mjs')];
  const child = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, PORT: String(port), VTT_DATA: dataDir }, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('servidor não subiu: ' + out.slice(-500))), 60000);
    const iv = setInterval(() => { if (out.includes('Local:')) { clearInterval(iv); clearTimeout(t); resolve({ child, port, log: () => out }); } }, 50);
  });
}

/** Encerra o servidor pela entrada (process.exit: grava a sala e escreve o --cpu-prof). */
export function stopServer(srv) {
  return new Promise(resolve => {
    if (!srv?.child || srv.child.exitCode !== null) return resolve();
    srv.child.once('exit', () => resolve());
    try { srv.child.stdin.write('exit\n'); } catch { }
    setTimeout(() => { try { srv.child.kill('SIGKILL'); } catch { } }, 20000).unref();
  });
}

/** Cliente WebSocket mínimo: hello como mestre, request com rid e medição do tempo até o ack. */
export async function connectGM(port, roomId, gmPassword) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const pending = new Map();
  let rid = 0;
  let welcome = null;
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'welcome') welcome = m;
    if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p.resolve(m); }
  });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const tj = process.hrtime.bigint();
  ws.send(JSON.stringify({ t: 'hello', roomId, asGM: true, gmPassword, name: 'Mestre QA', color: '#336699' }));
  const t0 = Date.now();
  while (!welcome) { if (Date.now() - t0 > 30000) throw new Error('sem welcome'); await new Promise(r => setTimeout(r, 5)); }
  const request =(t, payload = {}, timeout = 120000) => new Promise((resolve, reject) => {
    const id = 'q' + (++rid);
    const tm = setTimeout(() => { pending.delete(id); reject(new Error('sem ack: ' + t)); }, timeout);
    pending.set(id, { resolve: m => { clearTimeout(tm); resolve(m); } });
    ws.send(JSON.stringify({ t, rid: id, ...payload }));
  });
  /** Mede o tempo de uma mensagem até o ack (ms). */
  const timed = async (t, payload) => {
    const a = process.hrtime.bigint();
    const m = await request(t, payload);
    return { ms: Number(process.hrtime.bigint() - a) / 1e6, ok: m.ok, error: m.error || null };
  };
  const close = () => new Promise(r => { ws.once('close', r); ws.close(); setTimeout(r, 2000).unref(); });
  const joinMs = Number(process.hrtime.bigint() - tj) / 1e6; // hello → welcome (inclui a abertura da sala)
  return { ws, welcome, joinMs, request, timed, close };
}

export const stats = xs => {
  const s = [...xs].sort((a, b) => a - b);
  const q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, min: +s[0].toFixed(2), p50: +q(0.5).toFixed(2), p90: +q(0.9).toFixed(2), max: +s[s.length - 1].toFixed(2) };
};
