// Gerenciamento de salas: estado em memória + persistência em JSON.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { createScene } from '../public/js/shared/entities.js';

import { fileURLToPath } from 'node:url';
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// sempre na pasta do projeto, mesmo se o servidor for iniciado de outro diretório
export const DATA_DIR = process.env.VTT_DATA ? path.resolve(process.env.VTT_DATA) : path.join(PROJECT_ROOT, 'data');
export const ROOMS_DIR = path.join(DATA_DIR, 'rooms');
export const ASSETS_DIR = path.join(DATA_DIR, 'assets');
fs.mkdirSync(ROOMS_DIR, { recursive: true });
fs.mkdirSync(ASSETS_DIR, { recursive: true });
// restos de gravações interrompidas (<id>.json.<seq>.tmp): o arquivo oficial é sempre o .json inteiro
for (const f of fs.readdirSync(ROOMS_DIR)) if (f.endsWith('.tmp')) try { fs.unlinkSync(path.join(ROOMS_DIR, f)); } catch { }

export function newId(prefix = '') {
  return prefix + crypto.randomBytes(6).toString('base64url');
}

export function hashSecret(s) {
  return crypto.createHash('sha256').update('vtt:' + String(s ?? '')).digest('hex');
}

/** Sistemas embutidos carregados de server/systems/*.json */
export const BUILTIN_SYSTEMS = {};
export function loadBuiltinSystems(dir) {
  for (const k of Object.keys(BUILTIN_SYSTEMS)) delete BUILTIN_SYSTEMS[k];
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    try {
      const sys = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (sys && sys.id) { sys.builtin = true; BUILTIN_SYSTEMS[sys.id] = sys; }
    } catch (e) {
      console.warn(`[sistemas] Falha ao carregar ${f}:`, e.message);
    }
  }
}

const rooms = new Map(); // id → room (ver newRoom: estado, clientes e controle de gravação)

function newRoom(state) {
  return {
    state, clients: new Set(),
    saveTimer: null, // setTimeout da gravação adiada
    rev: 0, savedRev: 0, // rev sobe a cada alteração (scheduleSave); savedRev é a última revisão gravada
    firstDirtyAt: 0, // quando começou a alteração ainda não gravada (teto de espera)
    lastDirtyAt: 0, // última alteração (debounce conta a partir dela)
    saving: null, // promessa da gravação assíncrona em curso
    seq: 0, committedSeq: 0, // ordem das gravações: uma gravação mais antiga nunca sobrescreve uma mais nova
    savedAt: 0, failed: false, deleted: false, forceNext: false,
  };
}

function roomFile(id) {
  if (!/^[\w-]+$/.test(id)) throw new Error('id de sala inválido');
  return path.join(ROOMS_DIR, id + '.json');
}

export function listRooms() {
  const out = [];
  for (const f of fs.readdirSync(ROOMS_DIR)) {
    if (!f.endsWith('.json')) continue;
    const id = f.slice(0, -5);
    try {
      const live = rooms.get(id);
      const st = live ? live.state : JSON.parse(fs.readFileSync(path.join(ROOMS_DIR, f), 'utf8'));
      out.push({
        id,
        name: st.name,
        createdAt: st.createdAt,
        hasPassword: !!st.playerPasswordHash,
        online: live ? [...live.clients].filter(c => c.user).length : 0,
        system: st.settings?.defaultSystem,
      });
    } catch { /* arquivo corrompido: ignora */ }
  }
  return out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/**
 * V7 (Z): o endereço de um arquivo ainda é usado por alguma mesa? O ASSETS_DIR é compartilhado por todas as mesas
 * (o nome é o hash do conteúdo), então a contagem vale para a casa toda: mesas carregadas usam o estado em memória
 * (tem mudanças ainda não gravadas); as demais, o arquivo salvo. Qualquer dúvida (erro de leitura) conta como uso.
 */
export function assetUrlInUse(url) {
  if (!url) return true;
  for (const room of rooms.values()) if (JSON.stringify(room.state).includes(url)) return true;
  let files;
  try { files = fs.readdirSync(ROOMS_DIR); } catch { return true; }
  for (const f of files) {
    if (!f.endsWith('.json') || rooms.has(f.slice(0, -5))) continue;
    try { if (fs.readFileSync(path.join(ROOMS_DIR, f), 'utf8').includes(url)) return true; } catch { return true; }
  }
  return false;
}

export function createRoom({ name, gmPassword, playerPassword, system }) {
  const id = newId('r');
  const scene = createScene({ name: 'Cena inicial' });
  scene.id = newId('s');
  const state = {
    id,
    name: String(name || 'Mesa sem nome').slice(0, 80),
    createdAt: Date.now(),
    gmPasswordHash: hashSecret(gmPassword || ''),
    playerPasswordHash: playerPassword ? hashSecret(playerPassword) : null,
    settings: { defaultSystem: system || 'ordem-paranormal', allowPlayerUploads: true, physicsDice: true },
    users: {},
    systems: {},
    activeSceneId: scene.id,
    scenes: { [scene.id]: scene },
    actors: {},
    macros: {},
    scripts: {},
    chat: [],
    combat: { active: false, round: 0, turn: 0, combatants: [] },
    audio: { bgm: null, ambience: [], playlist: [] },
    assets: [],
    director: { shots: {}, rails: {}, auto: { turns: true, crits: true, dialogue: true }, streamKey: newId('k') },
    fogResetAt: {},
  };
  const room = newRoom(state);
  rooms.set(id, room);
  saveRoomNow(room);
  return room;
}

export function importRoom(json, { gmPassword }) {
  const room = createRoom({ name: json.name || 'Mesa importada', gmPassword });
  // + estado dos módulos: biblioteca, diário, celulares/rádios, receitas e destruição
  const keep = ['settings', 'systems', 'activeSceneId', 'scenes', 'actors', 'macros', 'scripts', 'audio', 'assets', 'director', 'combat', 'library', 'journal', 'comms', 'recipes', 'recipesKnown', 'destruction', 'sounds', 'books', 'calendar', 'horror', 'mapDrawings'];
  for (const k of keep) if (json[k] !== undefined) room.state[k] = json[k];
  room.state.users = {};
  room.state.chat = [];
  if (!room.state.scenes[room.state.activeSceneId]) room.state.activeSceneId = Object.keys(room.state.scenes)[0];
  saveRoomNow(room);
  return room;
}

export function getRoom(id) {
  if (rooms.has(id)) return rooms.get(id);
  let file;
  try { file = roomFile(id); } catch { return null; }
  if (!fs.existsSync(file)) return null;
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const u of Object.values(state.users || {})) u.online = false;
    state.fogResetAt ||= {};
    state.director ||= { shots: {}, rails: {}, auto: { turns: true, crits: true, dialogue: true }, streamKey: newId('k') };
    const room = newRoom(state);
    rooms.set(id, room);
    return room;
  } catch (e) {
    console.error('[sala] erro ao carregar', id, e);
    return null;
  }
}

export function deleteRoom(id) {
  const room = rooms.get(id);
  if (room) {
    for (const c of room.clients) try { c.ws.close(4000, 'Sala removida'); } catch { }
    clearTimeout(room.saveTimer);
    room.deleted = true; // uma gravação assíncrona em curso não pode recriar o arquivo
    rooms.delete(id);
  }
  try { fs.unlinkSync(roomFile(id)); } catch { }
}

export const saveListeners = new Set(); // fn(room) após cada gravação

// ---------------------------------------------------------------- gravação (V7 Z, desempenho)
// Formato do arquivo inalterado: é o JSON.stringify da sala inteira. Mudou só QUANDO e COMO é escrito:
//  - adiada: grava SAVE_DEBOUNCE_MS depois da última alteração; com edição contínua, no máximo a cada
//    SAVE_MAX_WAIT_MS (teto), para nunca ficar sem gravar;
//  - assíncrona: o texto sai em pedaços que cedem o event loop a cada ~4 ms (ver walkChunked) e o arquivo é
//    escrito com fs/promises em "<id>.json.<seq>.tmp" e renomeado. Quem lê vê sempre um arquivo inteiro;
//  - sem perda: flush no encerramento (flushAllAsync no SIGINT/SIGTERM, flushAll no 'exit') e ao sair da
//    última pessoa da sala (saveRoomIfDirty). saveRoomNow continua síncrono para criar/importar salas.
export const SAVE_DEBOUNCE_MS = 3000;
export const SAVE_MAX_WAIT_MS = 15000;
const YIELD_BUDGET_MS = 4;
const SPLIT_DEPTH = 3; // state(0) → scenes(1) → cena(2) → entities(3): cada entidade (nível 4) vai por JSON.stringify

const skipped = v => v === undefined || typeof v === 'function' || typeof v === 'symbol';
const isContainer = (v, depth) => {
  if (depth > SPLIT_DEPTH || v === null || typeof v !== 'object' || typeof v.toJSON === 'function') return false;
  if (Array.isArray(v)) return true;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};

/** Medidas da gravação (testes e diagnóstico): maior trecho síncrono entre duas cessões ao event loop, em ms. */
export const saveStats = { saves: 0, maxSliceMs: 0, lastMs: 0, lastBytes: 0 };
const FLUSH_CHARS = 1 << 18; // o texto é escrito no arquivo a cada ~256 KB (não fica todo na memória: menos GC)

// Mesmo texto que JSON.stringify(v) (mesma ordem das chaves, mesmas regras para undefined/função em objeto e array),
// mas cede o event loop quando o bloco atual passa de YIELD_BUDGET_MS.
async function walkChunked(v, sink, budget, depth) {
  if (Array.isArray(v)) {
    sink.buf += '[';
    for (let i = 0; i < v.length; i++) {
      if (i) sink.buf += ',';
      const x = v[i];
      if (isContainer(x, depth + 1)) await walkChunked(x, sink, budget, depth + 1);
      else sink.buf += skipped(x) ? 'null' : JSON.stringify(x);
      if (sink.buf.length >= FLUSH_CHARS || performance.now() - budget.t > YIELD_BUDGET_MS) await checkpoint(sink, budget);
    }
    sink.buf += ']';
  } else {
    sink.buf += '{';
    let first = true;
    for (const k of Object.keys(v)) {
      const x = v[k];
      if (skipped(x)) continue;
      if (!first) sink.buf += ',';
      first = false;
      sink.buf += JSON.stringify(k) + ':';
      if (isContainer(x, depth + 1)) await walkChunked(x, sink, budget, depth + 1);
      else sink.buf += JSON.stringify(x);
      if (sink.buf.length >= FLUSH_CHARS || performance.now() - budget.t > YIELD_BUDGET_MS) await checkpoint(sink, budget);
    }
    sink.buf += '}';
  }
}

async function checkpoint(sink, budget) {
  const slice = performance.now() - budget.t; // trabalho síncrono desde a última cessão
  if (slice > saveStats.maxSliceMs) saveStats.maxSliceMs = slice;
  if (sink.buf.length >= FLUSH_CHARS) { await sink.flush(); budget.t = performance.now(); } // a espera de E/S não conta como trabalho
  if (performance.now() - budget.t > YIELD_BUDGET_MS) {
    await new Promise(r => setImmediate(r));
    budget.t = performance.now();
  }
}

async function walkRoot(state, sink) {
  const budget = { t: performance.now() };
  if (isContainer(state, 0)) await walkChunked(state, sink, budget, 0);
  else sink.buf += JSON.stringify(state);
  await sink.flush();
}

/** Texto de uma sala (igual a JSON.stringify(state)), sem bloquear o event loop por muito tempo. Usado nos testes. */
export async function serializeRoomAsync(state) {
  const sink = { buf: '', parts: [], async flush() { this.parts.push(this.buf); this.buf = ''; } };
  await walkRoot(state, sink);
  return sink.parts.join('');
}

/** Renomeia tmp → arquivo. No Windows pode falhar um instante se outro processo estiver lendo o arquivo (antivírus,
 *  indexação): tenta de novo, e antes de cada tentativa confere se a gravação ainda vale (sala apagada ou gravação
 *  mais nova já gravada). Devolve false se desistiu. */
async function renameRetry(from, to, stale) {
  for (let i = 0; ; i++) {
    if (stale()) return false;
    try { await fsp.rename(from, to); return true; }
    catch (e) { if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; await new Promise(r => setTimeout(r, 30 * (i + 1))); }
  }
}

/** Escreve a sala em tmp (em pedaços) e renomeia. Devolve false (e apaga o tmp) se esta gravação já ficou para trás. */
async function writeTmpAndRename(room, file, seq) {
  const tmp = `${file}.${seq}.tmp`;
  const fh = await fsp.open(tmp, 'w');
  try {
    const sink = {
      buf: '',
      async flush() {
        if (!this.buf) return;
        const b = Buffer.from(this.buf, 'utf8');
        this.buf = '';
        for (let off = 0; off < b.length;) off += (await fh.write(b, off, b.length - off)).bytesWritten;
      },
    };
    await walkRoot(room.state, sink);
    saveStats.lastBytes = (await fh.stat()).size;
    await fh.sync();
  } finally {
    await fh.close();
  }
  const stale = () => room.deleted || seq < room.committedSeq;
  if (stale() || !(await renameRetry(tmp, file, stale))) { await fsp.rm(tmp, { force: true }); return false; }
  return true;
}

function commitMeta(room, seq, rev, startedAt) {
  room.committedSeq = Math.max(room.committedSeq, seq);
  room.savedRev = Math.max(room.savedRev, rev);
  room.savedAt = Date.now();
  saveStats.saves++;
  // alterações feitas durante a gravação continuam pendentes; o teto conta desde o início desta gravação (conservador)
  if (room.rev <= room.savedRev) room.firstDirtyAt = 0; else room.firstDirtyAt = startedAt;
  for (const fn of saveListeners) { try { fn(room); } catch { } }
}

/** Grava já, de forma síncrona (criar/importar sala, encerramento). */
export function saveRoomNow(room) {
  clearTimeout(room.saveTimer);
  room.saveTimer = null;
  if (room.deleted) return;
  const seq = ++room.seq, rev = room.rev;
  const file = roomFile(room.state.id);
  const tmp = `${file}.${seq}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(room.state));
  fs.renameSync(tmp, file);
  commitMeta(room, seq, rev, Date.now());
}

/** Grava em segundo plano (não bloqueia o event loop). Uma gravação por vez por sala; mudanças durante ela são
 *  pegas pela gravação seguinte (arm, no fim). */
export function saveRoomAsync(room) {
  if (room.saving) { room.forceNext = true; return room.saving; } // pedido durante uma gravação: sai logo depois dela
  clearTimeout(room.saveTimer);
  room.saveTimer = null;
  if (room.deleted) return Promise.resolve();
  const seq = ++room.seq, rev = room.rev, startedAt = Date.now();
  const file = roomFile(room.state.id);
  room.saving = (async () => {
    const t1 = performance.now();
    if (await writeTmpAndRename(room, file, seq)) { commitMeta(room, seq, rev, startedAt); saveStats.lastMs = performance.now() - t1; }
    room.failed = false;
  })()
    .catch(e => { room.failed = true; console.error('[sala] erro ao salvar', room.state.id, e); })
    .finally(() => {
      room.saving = null;
      if (room.forceNext) { room.forceNext = false; if (!room.deleted) saveRoomAsync(room); }
      else if (room.rev > room.savedRev && !room.failed) arm(room);
    });
  return room.saving;
}

/** Instante em que a gravação deve sair: 3 s depois da última alteração, no máximo 15 s depois da primeira. */
const dueAt = room => Math.min(room.lastDirtyAt + SAVE_DEBOUNCE_MS, room.firstDirtyAt + SAVE_MAX_WAIT_MS);

/** Garante uma temporização para a sala (sem recriar a que já existe: é o caminho quente de scheduleSave). */
function arm(room) {
  if (room.saveTimer || room.saving || room.deleted) return;
  room.saveTimer = setTimeout(onDue, Math.max(0, dueAt(room) - Date.now()), room);
}
function onDue(room) {
  room.saveTimer = null;
  if (room.saving || room.deleted) return;
  const wait = dueAt(room) - Date.now();
  if (wait > 0) { room.saveTimer = setTimeout(onDue, wait, room); return; } // houve alteração depois de agendar: adia
  saveRoomAsync(room);
}

/** Marca a sala como alterada e agenda a gravação (adiada, com teto). Custo constante: não mexe em temporizador. */
export function scheduleSave(room) {
  room.rev++;
  room.lastDirtyAt = Date.now();
  if (!room.firstDirtyAt) room.firstDirtyAt = room.lastDirtyAt;
  arm(room);
}

/** Grava se houver alteração ainda não gravada (ex.: a última pessoa saiu da sala). */
export function saveRoomIfDirty(room) {
  if (room.rev > room.savedRev && !room.saving) saveRoomAsync(room);
}

/** Encerramento síncrono (evento 'exit'): grava o que estiver pendente. */
export function flushAll() {
  for (const room of rooms.values()) {
    if (room.rev > room.savedRev) try { saveRoomNow(room); } catch (e) { console.error(e); }
  }
}

/** Encerramento (SIGINT/SIGTERM): espera a gravação em curso e grava o que estiver pendente. */
export async function flushAllAsync() {
  for (const room of [...rooms.values()]) {
    for (let i = 0; i < 3 && !room.deleted; i++) {
      if (room.saving) { await room.saving; continue; }
      if (room.rev <= room.savedRev) break;
      await saveRoomAsync(room);
    }
  }
}

export function allLiveRooms() { return rooms.values(); }
