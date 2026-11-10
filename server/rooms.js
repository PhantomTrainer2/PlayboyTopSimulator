// Gerenciamento de salas: estado em memória + persistência em JSON.
import fs from 'node:fs';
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

const rooms = new Map(); // id → { state, clients:Set, saveTimer }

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
  const room = { state, clients: new Set(), saveTimer: null };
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
    const room = { state, clients: new Set(), saveTimer: null };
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
    rooms.delete(id);
  }
  try { fs.unlinkSync(roomFile(id)); } catch { }
}

export const saveListeners = new Set(); // fn(room) após cada gravação

export function saveRoomNow(room) {
  clearTimeout(room.saveTimer);
  room.saveTimer = null;
  const file = roomFile(room.state.id);
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(room.state));
  fs.renameSync(tmp, file);
  room.savedAt = Date.now();
  for (const fn of saveListeners) { try { fn(room); } catch { } }
}

export function scheduleSave(room) {
  if (room.saveTimer) return;
  room.saveTimer = setTimeout(() => {
    try { saveRoomNow(room); } catch (e) { console.error('[sala] erro ao salvar', e); }
  }, 600);
}

export function flushAll() {
  for (const room of rooms.values()) {
    if (room.saveTimer) try { saveRoomNow(room); } catch (e) { console.error(e); }
  }
}

export function allLiveRooms() { return rooms.values(); }
