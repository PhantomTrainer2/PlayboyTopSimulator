// Protocolo WebSocket: autenticação, permissões, filtragem (camada do mestre) e difusão.
import { createEntity, createScene, ENTITY_KINDS, sceneDistance } from '../public/js/shared/entities.js';
import fs from 'node:fs';
import path from 'node:path';
import { getRoom, hashSecret, newId, scheduleSave, saveRoomAsync, saveRoomIfDirty, saveListeners, BUILTIN_SYSTEMS, ASSETS_DIR, assetUrlInUse } from './rooms.js';
import { isRoomModelUrl, MODEL_FOLDER } from './models3d.js'; // V7 (Z): jogador só usa modelo 3D da própria sala

// avisa os mestres conectados que a mesa foi gravada em disco
saveListeners.add(room => broadcast(room, null, c => (isGM(c) ? { t: 'room.saved', at: room.savedAt } : null)));

const MAX_CHAT = 500;
const ID_RE = /^[\w-]{3,64}$/;

// ---------------------------------------------------------------- utilidades
function setPath(obj, path, value) {
  const parts = String(path).split('.');
  if (parts.some(p => p === '__proto__' || p === 'constructor' || p === 'prototype')) return;
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (cur[p] == null || typeof cur[p] !== 'object') cur[p] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    cur = cur[p];
  }
  const last = parts[parts.length - 1];
  if (value === null || value === undefined) {
    if (Array.isArray(cur) && /^\d+$/.test(last)) cur.splice(Number(last), 1);
    else delete cur[last];
  } else cur[last] = value;
}
function applyChanges(obj, changes) {
  for (const [k, v] of Object.entries(changes || {})) setPath(obj, k, v);
  return obj;
}

// V7 (Z): a mídia pedida em `key` ('media', 'tokenMedia'), lendo também as chaves com ponto ('media.url'), que o
// setPath aceita. Assim o guarda de jogador não pode ser contornado por 'media.url' no lugar de 'media'.
function mediaIn(obj, key) {
  if (!obj || typeof obj !== 'object') return null;
  let out = obj[key] && typeof obj[key] === 'object' ? { ...obj[key] } : null;
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith(key + '.')) { out = out || {}; out[k.slice(key.length + 1).split('.')[0]] = v; }
  }
  return out;
}
/** Modelo 3D que não é da sala (jogador não pode usar). */
const foreignModel = (room, m) => !!m && m.type === 'model' && !isRoomModelUrl(room, m.url);
const FOREIGN_MSG = 'Jogador só usa modelo 3D importado nesta mesa';

/** Aparência procedural que volta quando o modelo some: a guardada ao aplicar o modelo, ou um boneco padrão. */
function proceduralFallback(media) {
  const f = media?.fallback;
  return f && f.type === 'doll' ? { type: 'doll', recipe: f.recipe && typeof f.recipe === 'object' ? f.recipe : {} } : { type: 'doll', recipe: {} };
}

/** Tokens e fichas que usavam o modelo removido voltam ao procedural (o cliente vê a mudança como qualquer outra). */
function releaseModel(client, room, url) {
  for (const [sceneId, scene] of Object.entries(room.state.scenes || {})) {
    for (const e of Object.values(scene.entities || {})) {
      if (e.kind !== 'token' || e.media?.type !== 'model' || e.media.url !== url) continue;
      const before = clone(e);
      e.media = proceduralFallback(e.media);
      scheduleSave(room);
      sendEntityUpdate(room, sceneId, before, e, { media: e.media }, { by: client.user.id });
    }
  }
  for (const a of Object.values(room.state.actors || {})) {
    if (a.tokenMedia?.type !== 'model' || a.tokenMedia.url !== url) continue;
    const before = clone(a);
    a.tokenMedia = proceduralFallback(a.tokenMedia);
    scheduleSave(room);
    sendActorChange(room, before, a, { tokenMedia: a.tokenMedia });
  }
}

/** Apaga o arquivo do modelo só se nenhuma mesa o referencia mais (o arquivo é compartilhado pelo hash). */
function dropModelFile(url) {
  if (!/^\/assets\/[0-9a-f]{24}\.glb$/.test(String(url || ''))) return;
  if (assetUrlInUse(url)) return;
  try { fs.unlinkSync(path.join(ASSETS_DIR, path.basename(url))); } catch { /* já não existe */ }
}
const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

function send(client, msg) {
  if (client.ws.readyState === 1) client.ws.send(JSON.stringify(msg));
}

/** Difunde para todos os clientes autenticados da sala. `fn(client)` pode retornar msg alternativa ou null. */
function broadcast(room, msg, fn = null, except = null) {
  const raw = fn ? null : JSON.stringify(msg);
  for (const c of room.clients) {
    if (!c.user || c === except) continue;
    if (fn) {
      const m = fn(c);
      if (m) send(c, m);
    } else if (c.ws.readyState === 1) c.ws.send(raw);
  }
}

const isGM = c => c.user?.role === 'gm';
const publicUser = u => ({ id: u.id, name: u.name, color: u.color, role: u.role, diceTheme: u.diceTheme, online: !!u.online, targets: u.targets || [], stream: !!u.stream });

// ---------------------------------------------------------------- pontos de extensão (server/mods/*.js)
/** fn(client, entity) → false esconde a entidade deste cliente (undefined = não opina). */
const visibilityHooks = [];
/** fn(client, room, entity, changes) → true/false decide se o JOGADOR pode alterar (undefined = segue a regra padrão). */
const permissionHooks = [];
/** tipo → fn(entity, action, value, gm, ctx{client, room, sceneId}) → { changes, result } — interações novas (veículos, cama, loja...). */
const interactHooks = {};
/** fn(client, room, msg) antes de QUALQUER handler: lança erro para recusar com aviso, ou devolve false para ignorar em
 *  silêncio (ex.: personagem morto não interage — V5). */
const messageGuards = [];
/** V7: fn(client, room, sceneId, entity, changes) depois de qualquer alteração de entidade (applyEntityChanges /
 *  entity.update) — ex.: inventário do token espelhado na ficha (server/mods/invlink.js). */
const entityChangeHooks = [];
/** V7: fn(room, before, actor, changes) depois de qualquer alteração de ficha (sendActorChange). */
const actorChangeHooks = [];
/** V7 Z: fn(room) antes de a primeira pessoa entrar na sala (onHello, antes do welcome). Trabalho que mexe em muitas
 *  entidades (migração do inventário, invlink.js) roda aqui, e não na primeira mensagem de jogo. */
const roomOpenHooks = [];
const runHooks = (list, ...args) => { for (const h of list) { try { h(...args); } catch (err) { console.warn('[gancho]', err?.message || err); } } };

// ---------------------------------------------------------------- visibilidade
function canSeeEntity(client, e) {
  if (isGM(client)) return true;
  if (e.hidden) return false;
  // token escondido (dentro do guarda-roupa, embaixo da cama...): só o dono e o mestre veem
  if (e.kind === 'token' && e.concealed && !ownsEntity(client, client.room, e)) return false;
  for (const h of visibilityHooks) { try { if (h(client, e) === false) return false; } catch { } }
  return true;
}

function ownsActor(client, actor) {
  return !!actor && (actor.ownerIds || []).includes(client.user.id);
}

function ownsEntity(client, room, e) {
  if (!e) return false;
  if ((e.ownerIds || []).includes(client.user.id)) return true;
  if (e.kind === 'token' && e.actorId) return ownsActor(client, room.state.actors[e.actorId]);
  return false;
}

// V7 (8): o jogador só vê a ficha inteira se for dono dela. 'all' era o padrão das fichas de jogador e deixava
// todos verem todas; agora só 'public' (o mestre libera de propósito, por ficha) abre a ficha para todos.
function canSeeActorFull(client, a) {
  return isGM(client) || a.visibility === 'public' || ownsActor(client, a);
}

function actorView(client, a) {
  if (canSeeActorFull(client, a)) return a;
  return { id: a.id, name: a.name, img: a.img, type: a.type, systemId: a.systemId, ownerIds: a.ownerIds, visibility: a.visibility, effects: a.effects || [], data: {}, stub: true, ...(a.pubBars ? { pubBars: a.pubBars } : {}) };
}

function filterScene(client, scene) {
  if (isGM(client)) return scene;
  const entities = {};
  for (const [id, e] of Object.entries(scene.entities || {})) if (canSeeEntity(client, e)) entities[id] = e;
  return { ...scene, entities };
}

function canSeeMessage(client, m) {
  if (isGM(client)) return true;
  const uid = client.user.id;
  if (m.rollMode === 'self') return m.userId === uid;
  if (m.rollMode === 'blind') return false;
  if (m.rollMode === 'gm') return m.userId === uid;
  if (m.whisper && m.whisper.length) return m.userId === uid || m.whisper.includes(uid);
  return true;
}

function messageView(client, m) {
  if (canSeeMessage(client, m)) return m;
  if (m.rollMode === 'blind' && m.userId === client.user.id) {
    return { id: m.id, ts: m.ts, userId: m.userId, speaker: m.speaker, type: 'text', text: '🎲 Rolagem às cegas enviada ao mestre.', placeholder: true };
  }
  return null;
}

function filterCombat(client, combat) {
  if (isGM(client)) return combat;
  return { ...combat, combatants: (combat.combatants || []).filter(c => !c.hidden) };
}

function filterDirector(client, d) {
  if (isGM(client)) return d;
  const { streamKey, pushKey, ...rest } = d || {};
  return rest;
}

function systemsFor(room) {
  return { ...BUILTIN_SYSTEMS, ...(room.state.systems || {}) };
}

function filteredState(client, room) {
  const s = room.state;
  const gm = isGM(client);
  const scenes = {};
  for (const [id, sc] of Object.entries(s.scenes)) {
    if (gm || id === s.activeSceneId) scenes[id] = filterScene(client, sc);
  }
  const actors = {};
  for (const [id, a] of Object.entries(s.actors)) actors[id] = actorView(client, a);
  const users = {};
  for (const [id, u] of Object.entries(s.users)) users[id] = publicUser(u);
  return {
    id: s.id,
    name: s.name,
    settings: s.settings,
    users,
    systems: systemsFor(room),
    activeSceneId: s.activeSceneId,
    scenes,
    actors,
    macros: s.macros,
    scripts: gm ? s.scripts : {},
    chat: s.chat.map(m => messageView(client, m)).filter(Boolean),
    combat: filterCombat(client, s.combat),
    audio: s.audio,
    assets: s.assets,
    director: filterDirector(client, s.director),
    fogResetAt: s.fogResetAt || {},
    library: s.library || {},
    sounds: s.sounds || {}, // sons editados pelo mestre (server/mods/sounds.js)
  };
}

function peersOf(room) {
  return [...room.clients].filter(c => c.user).map(c => ({ cid: c.cid, userId: c.user.id }));
}

function automationHost(room) {
  let best = null;
  for (const c of room.clients) if (isGM(c) && !c.isStream && (!best || c.joinedAt < best.joinedAt)) best = c;
  return best ? best.cid : null;
}

function announceHost(room) {
  const host = automationHost(room);
  if (room.hostCid !== host) {
    room.hostCid = host;
    broadcast(room, { t: 'host', cid: host });
  }
}

// ---------------------------------------------------------------- entidades
// chaves que o DONO do token pode alterar (módulos podem acrescentar)
const PLAYER_TOKEN_KEYS = ['position', 'rotation', 'facing', 'anim', 'light', 'effects', 'showName', 'equipped', 'media', 'size',
  'pose', 'expression', 'held', 'carry', 'wet', 'snowy', 'outfit', 'concealed', 'vehicleId', 'seat', 'mountId', 'emote', 'wounds', 'collider',
  'gait', 'stamina', 'climbing', 'gear']; // V4: modo de andar, escalada, lanterna/óculos (V5: embriaguez `drunk` é só do mestre/servidor)

/** Campos de aparência que o mestre pode travar para os jogadores. */
const CUSTOM_KEYS = ['media', 'size', 'outfit'];
const canCustomize = (room, e) => room.state.settings.playerCustomize !== false && !e.customLock;
/** Token morto: pose de morte ou PV zerado na ficha ligada. */
function isDeadToken(room, e) {
  if (e.pose === 'dead' || e.dead === true) return true;
  const a = e.actorId && room.state.actors[e.actorId];
  const hp = a?.data?.pv ?? a?.data?.hp ?? a?.data?.vida;
  const cur = hp && typeof hp === 'object' ? hp.value ?? hp.atual ?? hp.current : null;
  return typeof cur === 'number' && cur <= 0 && (hp.max ?? hp.maximo ?? 1) > 0;
}

// ---- V8 (1.1c): condições (efeitos) são só do mestre e das regras do servidor.
// Escritas de origem de regra que continuam passando pelo cliente do jogador (não dá para mover tudo para o servidor
// sem reescrever actionMode/death): SÓ acrescentar uma condição de MORTE/queda (morto, inconsciente, caído…) quando
// (a) o alvo está com PV zerado/morto (verificado aqui, ex.: golpe do modo ação que abate) ou (b) é o próprio token do
// jogador ("Morrer"). Nunca remover nem alterar condições; qualquer outra condição aplicada por jogador (habilidade,
// macro, botão do chat, edição na ficha) é recusada. Os módulos do servidor (fome, banheiro, itens, quedas…) usam
// applyEntityChanges/sendActorChange direto e não passam por aqui. `playersApplyEffects` deixa de valer para condições.
const DEATH_CONDS = new Set(['morto', 'dead', 'morte', 'inconsciente', 'morrendo', 'caido', 'caído', 'prone', 'unconscious', 'dying']);
const fxKey = f => `${f?.id}|${f?.conditionId}|${f?.rounds ?? ''}`;
function actorHpDead(a) {
  const hp = a?.data?.pv ?? a?.data?.hp ?? a?.data?.vida;
  const cur = hp && typeof hp === 'object' ? hp.value ?? hp.atual ?? hp.current : null;
  return typeof cur === 'number' && cur <= 0 && (hp.max ?? hp.maximo ?? 1) > 0;
}
/**
 * V8 (1.1c): contagem regressiva por rodada (ui/combat.js _tickEffects roda no cliente do DONO ao fim do turno): a lista nova é
 * EXATAMENTE um tique — cada efeito com `rounds` numérico vira rounds-1 (demais campos iguais) ou some se rounds <= 1; efeitos
 * sem `rounds` ficam intocados; nada é acrescentado. Só com combate ativo.
 */
function isRoundTick(oldList, nextList, room) {
  if (!room.state.combat?.active || !Array.isArray(nextList)) return false;
  const old = Array.isArray(oldList) ? oldList : [];
  const want = [];
  for (const f of old) {
    if (typeof f?.rounds !== 'number') { want.push(f); continue; }
    if (f.rounds - 1 > 0) want.push({ ...f, rounds: f.rounds - 1 });
  }
  return want.length === nextList.length && want.every((f, i) => JSON.stringify(sortKeys(f)) === JSON.stringify(sortKeys(nextList[i])));
}
const sortKeys = o => (o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]])) : o);
/** Jogador só pode ACRESCENTAR condição de morte/queda (ver acima) ou fazer o tique de rodada (dono, mesmo com a ficha travada). */
function playerEffectsOk(oldList, nextList, owns, dead, room = null, ownsRaw = owns) {
  if (!Array.isArray(nextList)) return false;
  const old = Array.isArray(oldList) ? oldList : [];
  if (room && ownsRaw && isRoundTick(old, nextList, room)) return true;
  const nextKeys = new Set(nextList.map(fxKey));
  if (old.some(f => !nextKeys.has(fxKey(f)))) return false; // nada removido nem alterado
  const oldKeys = new Set(old.map(fxKey));
  const added = nextList.filter(f => !oldKeys.has(fxKey(f)));
  if (!added.length) return true;
  if (!(owns || dead)) return false;
  return added.every(f => f && DEATH_CONDS.has(String(f.conditionId || '').toLowerCase()));
}
const isFxKey = k => k === 'effects' || k.startsWith('effects.') || k.startsWith('effects[');
const sheetLockedOf = (room, e) => !!(e?.actorId && room.state.actors[e.actorId]?.sheetLocked);
const NO_COND_MSG = 'Só o mestre aplica ou remove condições.';

function playerMayChange(client, room, e, changes) {
  const keys = Object.keys(changes);
  const top = k => k.split('.')[0];
  for (const h of permissionHooks) {
    let r;
    try { r = h(client, room, e, changes); } catch { r = undefined; }
    if (r !== undefined) return !!r;
  }
  if (e.kind === 'template' || e.kind === 'ping') {
    return ownsEntity(client, room, e) && keys.every(k => !['ownerIds', 'hidden', 'kind'].includes(top(k)));
  }
  if (e.kind === 'token') {
    if (e.locked && keys.some(k => ['position', 'rotation'].includes(top(k)))) return false;
    if (!(ownsEntity(client, room, e) && keys.every(k => PLAYER_TOKEN_KEYS.includes(top(k))))) return false;
    // token morto: só o mestre move
    if (isDeadToken(room, e) && keys.some(k => ['position', 'rotation', 'facing'].includes(top(k)))) return false;
    // aparência travada pelo mestre (padrão da mesa ou do token)
    if (keys.some(k => CUSTOM_KEYS.includes(top(k))) && !canCustomize(room, e)) return false;
    // V7 (Z): modelo 3D (GLB) só se for um dos modelos importados da mesa (nada de URL externa)
    if (foreignModel(room, mediaIn(changes, 'media'))) return false;
    // colisor do próprio token (criador de personagem): só tamanhos de corpo humano
    if (keys.some(k => k.startsWith('collider.'))) return false;
    if ('collider' in changes) {
      const c = changes.collider;
      if (!c || typeof c !== 'object') return false;
      const lim = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
      changes.collider = { ...(e.collider || {}), radius: lim(c.radius, 0.15, 0.45, 0.25), height: lim(c.height, 0.4, 3, 1.7) };
    }
    return true;
  }
  if (e.kind === 'door') {
    if (!keys.every(k => k === 'state')) return false;
    if (['locked', 'destroyed'].includes(e.state)) return false;
    return ['open', 'closed'].includes(changes.state);
  }
  if (e.kind === 'window') return keys.every(k => k === 'curtains');
  return false;
}

function sendEntityUpdate(room, sceneId, before, after, changes, extra = {}) {
  const isActiveOrGM = c => isGM(c) || sceneId === room.state.activeSceneId;
  broadcast(room, null, c => {
    if (!isActiveOrGM(c)) return null;
    const sawBefore = canSeeEntity(c, before);
    const seesAfter = canSeeEntity(c, after);
    if (sawBefore && seesAfter) return { t: 'entity.updated', sceneId, id: after.id, changes, ...extra };
    if (!sawBefore && seesAfter) return { t: 'entity.created', sceneId, entity: after };
    if (sawBefore && !seesAfter) return { t: 'entity.deleted', sceneId, ids: [after.id] };
    return null;
  });
}

// ---------------------------------------------------------------- combate: restrições por turno
/** Retorna mensagem de erro se o jogador não pode mover este token agora (ou null). */
function combatMoveCheck(client, room, tokenId, from = null, to = null, commit = false) {
  if (isGM(client)) return null;
  const c = room.state.combat;
  const s = c?.settings || {};
  if (!c?.active || !s.restrict || s.freeMove) return null;
  const cur = c.combatants?.[c.turn];
  if (!cur || cur.tokenId !== tokenId) return 'Aguarde o seu turno — o combate está em andamento.';
  if (s.limitDistance && from && to) {
    const scene = room.state.scenes[room.state.activeSceneId];
    const d = sceneDistance(scene, from[0], from[2], to[0], to[2]);
    const max = Number(cur.speed ?? s.speed ?? 9);
    const used = cur.moved || 0;
    if (used + d > max + 0.05) return `Deslocamento esgotado neste turno (${used.toFixed(1)} de ${max}).`;
    if (commit) { cur.moved = used + d; broadcastCombat(room); }
  }
  return null;
}

function sortCombat(c) {
  const curId = c.combatants[c.turn]?.id;
  c.combatants.sort((a, b) => (b.initiative ?? -999) - (a.initiative ?? -999) || String(a.name).localeCompare(String(b.name)));
  if (c.active && curId) c.turn = Math.max(0, c.combatants.findIndex(x => x.id === curId));
}

function resetTurnMovement(c) {
  const cur = c.combatants?.[c.turn];
  if (cur) { cur.moved = 0; cur.acted = 0; cur.bonus = 0; } // V8 (2.1b): nova vez = ação e ação bônus de volta
}

// ---------------------------------------------------------------- handlers
const handlers = {};

handlers['entity.create'] = (client, room, msg) => {
  const scene = room.state.scenes[msg.sceneId];
  if (!scene) throw new Error('Cena não encontrada');
  const list = msg.entities || [msg.entity];
  const created = [];
  for (const raw of list) {
    if (!raw || !ENTITY_KINDS.includes(raw.kind)) throw new Error('Entidade inválida');
    const e = createEntity(raw.kind, raw);
    e.id = raw.id && ID_RE.test(raw.id) && !scene.entities[raw.id] ? raw.id : newId('e');
    if (!isGM(client)) {
      const okTemplate = e.kind === 'template';
      const okToken = e.kind === 'token' && room.state.settings.allowPlayerTokens !== false && e.actorId && ownsActor(client, room.state.actors[e.actorId]);
      if (!okTemplate && !okToken) throw new Error('Sem permissão para criar este objeto');
      // V8 (1.3a): jogador não cria personagens novos — só COLOCA o token da própria ficha (o "♟️ Token" da ficha / arrastar a ficha para a cena),
      // uma vez por cena; se esta ficha já tem token NESTA cena, um segundo token só o mestre cria. Token sem ficha: só o mestre.
      if (okToken && Object.values(scene.entities).some(t => t.kind === 'token' && t.actorId === e.actorId)) {
        throw new Error('Só o mestre cria novos personagens/tokens — o seu já está nesta cena.');
      }
      if (okToken) e.effects = []; // V8 (1.1c): sem condições de nascença escolhidas pelo jogador
      if (foreignModel(room, mediaIn(raw, 'media'))) throw new Error(FOREIGN_MSG); // V7 (Z)
      e.hidden = false;
      e.ownerIds = [client.user.id];
    }
    scene.entities[e.id] = e;
    created.push(e);
  }
  scheduleSave(room);
  for (const e of created) {
    broadcast(room, null, c => ((isGM(c) || msg.sceneId === room.state.activeSceneId) && canSeeEntity(c, e) ? { t: 'entity.created', sceneId: msg.sceneId, entity: e, by: client.user.id } : null));
  }
  return { ids: created.map(e => e.id) };
};

function updateEntity(client, room, sceneId, id, changes, extra = {}) {
  const scene = room.state.scenes[sceneId];
  if (!scene) throw new Error('Cena não encontrada');
  const e = scene.entities[id];
  if (!e) return; // pode ter sido removida
  if (!changes || typeof changes !== 'object') throw new Error('Alterações inválidas');
  delete changes.id; delete changes.kind;
  if (!isGM(client) && e.kind === 'token') {
    // V8 (1.1c): condições do token só pelas regras acima; ficha travada também trava os efeitos do token
    const fxKeys = Object.keys(changes).filter(isFxKey);
    if (fxKeys.length) {
      const mine = ownsEntity(client, room, e);
      const ok = fxKeys.length === 1 && fxKeys[0] === 'effects' && playerEffectsOk(e.effects, changes.effects, mine && !sheetLockedOf(room, e), isDeadToken(room, e), room, mine);
      if (!ok) throw new Error(NO_COND_MSG);
    }
  }
  if (!isGM(client) && !playerMayChange(client, room, e, changes)) throw new Error('Sem permissão');
  const before = clone(e);
  applyChanges(e, changes);
  scheduleSave(room);
  sendEntityUpdate(room, sceneId, before, e, changes, { by: client.user.id, ...extra });
  if (entityChangeHooks.length) runHooks(entityChangeHooks, client, room, sceneId, e, changes);
  return { before, after: e };
}

handlers['entity.update'] = (client, room, msg) => {
  const list = msg.updates || [{ id: msg.id, changes: msg.changes }];
  for (const u of list) updateEntity(client, room, msg.sceneId, u.id, u.changes);
};

handlers['token.move'] = (client, room, msg) => {
  const scene = room.state.scenes[msg.sceneId];
  const e = scene?.entities[msg.id];
  if (!e) return;
  const from = e.position.slice();
  if (!isGM(client) && msg.sceneId === room.state.activeSceneId) {
    if (!playerMayChange(client, room, e, { position: msg.position })) throw new Error('Sem permissão para mover este token');
    const err = combatMoveCheck(client, room, e.id, from, msg.position, true);
    if (err) throw new Error(err);
  }
  const changes = { position: msg.position };
  if (typeof msg.facing === 'number') changes.facing = msg.facing;
  updateEntity(client, room, msg.sceneId, msg.id, changes, { moved: true, from });
};

handlers['entity.delete'] = (client, room, msg) => {
  const scene = room.state.scenes[msg.sceneId];
  if (!scene) throw new Error('Cena não encontrada');
  const ids = (msg.ids || [msg.id]).filter(id => scene.entities[id]);
  const removed = [];
  for (const id of ids) {
    const e = scene.entities[id];
    if (!isGM(client) && !(e.kind === 'template' && ownsEntity(client, room, e))) throw new Error('Sem permissão');
    removed.push(e);
    delete scene.entities[id];
  }
  scheduleSave(room);
  broadcast(room, null, c => {
    const vis = removed.filter(e => canSeeEntity(c, e)).map(e => e.id);
    return vis.length ? { t: 'entity.deleted', sceneId: msg.sceneId, ids: vis } : null;
  });
  clearRefsTo(client, room, msg.sceneId, removed.map(e => e.id));
};

/**
 * Campos de token que apontam para outra entidade (veículo, montaria, móvel, quem/oque carrega, item na mão…).
 * Ao apagar o alvo, o token volta ao normal (sem ficar "dirigindo" um carro que não existe). Mods: api.refKeys.push().
 */
const REF_KEYS = ['vehicleId', 'mountId', 'furniture.id', 'carry.id', 'held.entity', 'climbing.id'];
const getRef = (o, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), o);
function clearRefsTo(client, room, sceneId, ids) {
  const scene = room.state.scenes[sceneId];
  if (!scene || !ids.length) return;
  const gone = new Set(ids);
  for (const t of Object.values(scene.entities)) {
    if (t.kind !== 'token') continue;
    const ch = {};
    for (const k of REF_KEYS) { const v = getRef(t, k); if (typeof v === 'string' && gone.has(v)) ch[k.split('.')[0]] = null; }
    if (!Object.keys(ch).length) continue;
    if ('vehicleId' in ch) ch.seat = null;
    if (t.pose && t.pose !== 'dead') ch.pose = null;
    applyEntityChanges(client, room, sceneId, t, ch);
  }
}

/**
 * V9 (3.2): cena copiada ou importada ganha ids novos — os vínculos dos tokens (REF_KEYS) passam a apontar para os objetos
 * da cópia (`idMap`: id antigo → novo). Sem par, o vínculo é solto (com vehicleId, também o assento e a pose).
 */
function relinkRefs(entities, idMap) {
  for (const t of Object.values(entities)) {
    if (t.kind !== 'token') continue;
    for (const k of REF_KEYS) {
      const v = getRef(t, k);
      if (typeof v !== 'string' || !v) continue;
      const path = k.split('.'), leaf = path.pop();
      if (idMap.has(v)) { (path.length ? getRef(t, path.join('.')) : t)[leaf] = idMap.get(v); continue; }
      const top = k.split('.')[0];
      t[top] = null;
      if (top === 'vehicleId') { t.seat = null; if (t.pose && t.pose !== 'dead') t.pose = null; }
    }
  }
}

handlers['drag'] = (client, room, msg) => {
  const e = room.state.scenes[msg.sceneId]?.entities[msg.id];
  if (!e) return;
  if (!isGM(client) && !ownsEntity(client, room, e)) return;
  if (!isGM(client) && e.kind === 'token' && isDeadToken(room, e)) return;
  if (combatMoveCheck(client, room, e.id)) return;
  broadcast(room, null, c => (canSeeEntity(c, e) ? { t: 'drag', sceneId: msg.sceneId, id: msg.id, position: msg.position, facing: msg.facing, hover: !!msg.hover, walk: !!msg.walk, by: client.user.id } : null), client);
};

// HP padrão das paredes por material (para destruição por armas/ações)
const WALL_HP = { wood: 30, planks: 30, parquet: 30, plaster: 25, wallpaper: 25, tiles: 35, brick: 60, stone: 90, rock: 120, marble: 80, concrete: 100, metal: 120, 'rusty-metal': 90 };
const wallMaxHp = e => e.maxHp ?? WALL_HP[e.material || 'plaster'] ?? 40;

/** Calcula as mudanças de uma ação sobre uma entidade (sem checar permissão). */
function actionChanges(e, action, value, gm, ctx = {}) {
  let changes = null;
  let result = action;
  // interações registradas por módulos: pelo tipo de interação do objeto ou pelo tipo de entidade
  const hook = interactHooks[e.interact?.type] || interactHooks['kind:' + e.kind];
  if (hook) {
    const r = hook(e, action, value, gm, ctx);
    if (r) {
      // V8 (P11): destruir/reparar/trancar por módulo (destruction, trancas) também zera a entreaberta (`ajar`)
      if (e.kind === 'door' && e.ajar && r.changes && 'state' in r.changes && !('ajar' in r.changes)) r.changes.ajar = 0;
      return r;
    }
  }
  if (e.kind === 'door') {
    if (action === 'toggle') {
      if (e.state === 'locked') result = 'locked';
      else if (e.state === 'destroyed') result = 'destroyed';
      else changes = { state: e.state === 'open' ? 'closed' : 'open' };
    } else if (action === 'open' && !['locked', 'destroyed'].includes(e.state)) changes = { state: 'open' };
    else if (action === 'close' && (e.state === 'open' || (e.state === 'closed' && e.ajar > 0))) changes = { state: 'closed' }; // V8 (P11): "Fechar de vez" também age na porta entreaberta
    else if (['lock', 'unlock', 'destroy', 'repair'].includes(action)) {
      if (!gm) throw new Error('Apenas o mestre pode fazer isso');
      changes = { state: { lock: 'locked', unlock: 'closed', destroy: 'destroyed', repair: 'closed' }[action] };
    }
    if (changes && e.ajar) changes.ajar = 0; // V8 (P11): porta entreaberta (campo `ajar`) deixa de estar depois de qualquer mudança de estado
  } else if (e.kind === 'window') {
    if (action === 'curtains') changes = { curtains: !e.curtains };
    else if (action === 'open') changes = { open: true };
    else if (action === 'close') changes = { open: false };
    else changes = { open: !e.open };
  } else if (e.kind === 'wall') {
    if (action === 'damage') {
      if (e.indestructible) { result = 'indestructible'; }
      else if (e.state !== 'destroyed') {
        const max = wallMaxHp(e);
        const hp = Math.max(0, (e.hp ?? max) - Math.max(0, Number(value) || 1));
        changes = { hp, maxHp: max };
        if (hp <= 0) changes.state = 'destroyed';
        else if (hp <= max * 0.6 && e.state !== 'damaged') changes.state = 'damaged';
      }
    } else if (!gm && !value?.fromLink) throw new Error('Apenas o mestre pode fazer isso');
    else if (action === 'open') changes = { state: 'open' };
    else if (action === 'close' || action === 'repair') changes = { state: 'intact', hp: wallMaxHp(e) };
    else if (action === 'toggle') changes = { state: e.state === 'open' ? 'intact' : 'open' };
    else if (action === 'destroy') changes = { state: 'destroyed', hp: 0 };
    else if (action === 'shake') changes = { anim: { name: 'shake', t: Date.now() } };
    else if (action === 'reveal') changes = { hidden: false };
    else if (action === 'hide') changes = { hidden: true };
  } else if (e.kind === 'prop') {
    const it = e.interact || {};
    if (action === 'damage' && (it.type === 'destructible' || it.type === 'chest' || it.type === 'none' || !it.type) && it.destructible !== false) {
      const max = it.maxHp ?? 10;
      const hp = Math.max(0, (it.hp ?? max) - Math.max(0, Number(value) || 1));
      changes = { 'interact.hp': hp };
      if (hp <= 0 && it.type === 'destructible') changes['interact.state'] = 'destroyed';
    } else if (action === 'show') changes = { hidden: false };
    else if (action === 'hide') changes = { hidden: true };
    else if (it.type === 'chest') {
      if (action === 'open') changes = { 'interact.state': 'open' };
      else if (action === 'close') changes = { 'interact.state': 'closed' };
      else if (it.locked && !gm && it.state !== 'open') result = 'locked';
      else changes = { 'interact.state': it.state === 'open' ? 'closed' : 'open' };
    } else if (it.type === 'lever') {
      if (action === 'on') changes = { 'interact.state': 'on' };
      else if (action === 'off') changes = { 'interact.state': 'off' };
      else changes = { 'interact.state': it.state === 'on' ? 'off' : 'on' };
    } else if (it.type === 'button') result = 'press';
    else if (it.type === 'destructible') {
      if (action === 'destroy') changes = { 'interact.hp': 0, 'interact.state': 'destroyed' };
      else if (action === 'repair' && gm) changes = { 'interact.hp': it.maxHp ?? 10, 'interact.state': 'intact' };
    } else if (it.type === 'custom') result = action;
    else if (!gm) throw new Error('Nada acontece.');
  } else if (e.kind === 'zone') {
    if (action === 'arm') changes = { 'trap.armed': true };
    if (action === 'disarm') changes = { 'trap.armed': false };
    if (action === 'toggle') changes = { 'trap.armed': !e.trap?.armed };
  } else if (e.kind === 'light') {
    if (action === 'on') changes = { off: false };
    else if (action === 'off') changes = { off: true };
    else changes = { off: !e.off };
  } else if (e.kind === 'emitter') {
    if (action === 'on') changes = { off: false };
    else if (action === 'off') changes = { off: true };
    else changes = { off: !e.off };
  } else if (e.kind === 'sound') {
    const play = action === 'play' ? true : action === 'stop' ? false : !e.playing;
    changes = { playing: play, startedAt: Date.now() };
  } else if (e.kind === 'token') {
    if (action === 'show') changes = { hidden: false };
    else if (action === 'hide') changes = { hidden: true };
  }
  return { changes, result };
}

function applyEntityChanges(client, room, sceneId, e, changes) {
  const before = clone(e);
  applyChanges(e, changes);
  scheduleSave(room);
  sendEntityUpdate(room, sceneId, before, e, changes, { by: client.user.id });
  if (entityChangeHooks.length) runHooks(entityChangeHooks, client, room, sceneId, e, changes);
}

/** Executa os vínculos de um objeto (botão/alavanca/baú → portas, paredes, luzes…). */
function runLinks(client, room, sceneId, source, trigger, depth = 0) {
  if (depth > 3) return;
  const scene = room.state.scenes[sceneId];
  for (const L of source.interact?.links || []) {
    if (L.when && L.when !== 'any' && L.when !== trigger) continue;
    const t = scene?.entities[L.targetId];
    if (!t || t.id === source.id) continue;
    let res;
    try { res = actionChanges(t, L.action || 'toggle', { fromLink: true }, true, { client, room, sceneId, linked: true }); } catch { continue; }
    if (res.changes) {
      applyEntityChanges(client, room, sceneId, t, res.changes);
      broadcast(room, null, c => (canSeeEntity(c, t) || isGM(c) ? { t: 'interact', sceneId, entityId: t.id, action: L.action, result: L.action, by: client.user.id, linked: source.id } : null));
      // vínculos em cascata (ex.: alavanca que aciona outra alavanca)
      if (t.kind === 'prop' && t.interact?.links?.length) {
        const st = t.interact.state;
        runLinks(client, room, sceneId, t, st === 'on' ? 'on' : st === 'off' ? 'off' : st === 'open' ? 'open' : 'close', depth + 1);
      }
    }
    if (L.message) {
      const out = { id: newId('m'), ts: Date.now(), userId: client.user.id, type: 'system', text: String(L.message).slice(0, 500), speaker: { name: '⚙️' }, rollMode: 'public' };
      room.state.chat.push(out);
      broadcast(room, { t: 'chat.message', message: out });
    }
  }
}

handlers['interact'] = (client, room, msg) => {
  const scene = room.state.scenes[msg.sceneId];
  const e = scene?.entities[msg.entityId];
  if (!e) throw new Error('Objeto não encontrado');
  if (!isGM(client) && e.hidden) throw new Error('Objeto não encontrado');
  const gm = isGM(client);
  const action = msg.action || 'toggle';
  // jogadores: só ações "de mundo" (abrir, interagir, causar dano) — não trancar/destruir à força
  if (!gm && ['lock', 'unlock', 'destroy', 'repair', 'arm', 'disarm', 'show', 'hide', 'reveal', 'shake', 'on', 'off', 'play', 'stop'].includes(action) && !(e.kind === 'prop' && e.interact?.type === 'lever')) {
    throw new Error('Apenas o mestre pode fazer isso');
  }
  if (!gm && e.kind === 'wall' && action !== 'damage') throw new Error('Apenas o mestre pode fazer isso');
  if (!gm && ['light', 'sound', 'emitter', 'zone', 'token'].includes(e.kind)) throw new Error('Apenas o mestre pode fazer isso');
  const { changes, result } = actionChanges(e, action, msg.value, gm, { client, room, sceneId: msg.sceneId });
  if (changes) applyEntityChanges(client, room, msg.sceneId, e, changes);
  broadcast(room, null, c => (canSeeEntity(c, e) || isGM(c) ? { t: 'interact', sceneId: msg.sceneId, entityId: e.id, action, result, by: client.user.id, value: msg.value } : null));
  // vínculos: botão pressionado, alavanca ligada/desligada, baú aberto/fechado
  if (e.kind === 'prop' && e.interact?.links?.length && (changes || result === 'press')) {
    const st = e.interact.state;
    const trigger = result === 'press' ? 'press' : st === 'on' ? 'on' : st === 'off' ? 'off' : st === 'open' ? 'open' : st === 'closed' ? 'close' : 'any';
    runLinks(client, room, msg.sceneId, e, trigger);
  }
  return { result };
};

// ---------------------------------------------------------------- baú: pegar / guardar itens
function inventoryArray(actor, path) {
  const parts = String(path || 'inventario').split('.');
  if (parts.some(p => !/^[\w]+$/.test(p))) throw new Error('Caminho de inventário inválido');
  actor.data ||= {};
  let cur = actor.data;
  for (let i = 0; i < parts.length - 1; i++) cur = (cur[parts[i]] ||= {});
  const last = parts[parts.length - 1];
  if (!Array.isArray(cur[last])) cur[last] = [];
  return { arr: cur[last], dataPath: 'data.' + parts.join('.') };
}

handlers['chest.take'] = (client, room, msg) => {
  const scene = room.state.scenes[msg.sceneId];
  const e = scene?.entities[msg.entityId];
  if (!e || e.kind !== 'prop' || e.interact?.type !== 'chest') throw new Error('Baú não encontrado');
  if (!isGM(client) && (e.hidden || e.interact.state !== 'open')) throw new Error('O baú está fechado');
  const actor = room.state.actors[msg.actorId];
  if (!actor) throw new Error('Escolha uma ficha para receber o item');
  if (!isGM(client) && !ownsActor(client, actor)) throw new Error('Essa ficha não é sua');
  const items = e.interact.items || [];
  const i = items.findIndex(x => x.id === msg.itemId);
  if (i < 0) throw new Error('O item já não está no baú');
  const have = Number(items[i].qtd ?? items[i].qty ?? 1) || 1;
  const qtd = Math.max(1, Math.min(have, Number(msg.qtd) || have));
  const item = clone(items[i]);
  const beforeE = clone(e);
  if (have > qtd) items[i].qtd = have - qtd; else items.splice(i, 1);
  sendEntityUpdate(room, msg.sceneId, beforeE, e, { 'interact.items': items }, { by: client.user.id });
  const beforeA = clone(actor);
  const { arr, dataPath } = inventoryArray(actor, msg.path);
  const same = arr.find(x => x && x.name === item.name && typeof x.qtd === 'number');
  if (same) same.qtd += qtd;
  else { const { id, qty, ...rest } = item; arr.push({ ...rest, id: newId('i'), name: item.name, qtd }); }
  scheduleSave(room);
  sendActorChange(room, beforeA, actor, { [dataPath]: arr });
  const text = `🧰 ${actor.name} pegou ${qtd > 1 ? qtd + '× ' : ''}${item.icon ? item.icon + ' ' : ''}${item.name} de ${e.name || 'um baú'}.`;
  const out = { id: newId('m'), ts: Date.now(), userId: client.user.id, type: 'system', text, speaker: { name: client.user.name }, rollMode: 'public' };
  room.state.chat.push(out);
  broadcast(room, { t: 'chat.message', message: out });
  return { ok: true };
};

handlers['chest.put'] = (client, room, msg) => {
  const scene = room.state.scenes[msg.sceneId];
  const e = scene?.entities[msg.entityId];
  if (!e || e.kind !== 'prop' || e.interact?.type !== 'chest') throw new Error('Baú não encontrado');
  if (!isGM(client) && (e.hidden || e.interact.state !== 'open')) throw new Error('O baú está fechado');
  const actor = room.state.actors[msg.actorId];
  if (!actor || (!isGM(client) && !ownsActor(client, actor))) throw new Error('Essa ficha não é sua');
  const beforeA = clone(actor);
  const { arr, dataPath } = inventoryArray(actor, msg.path);
  const i = arr.findIndex(x => x && (x.id === msg.itemId));
  if (i < 0) throw new Error('Item não encontrado na ficha');
  const it = arr[i];
  const have = Number(it.qtd ?? 1) || 1;
  const qtd = Math.max(1, Math.min(have, Number(msg.qtd) || have));
  if (have > qtd) it.qtd = have - qtd; else arr.splice(i, 1);
  sendActorChange(room, beforeA, actor, { [dataPath]: arr });
  const beforeE = clone(e);
  e.interact.items ||= [];
  e.interact.items.push({ ...clone(it), id: newId('ci'), qtd });
  scheduleSave(room);
  sendEntityUpdate(room, msg.sceneId, beforeE, e, { 'interact.items': e.interact.items }, { by: client.user.id });
  return { ok: true };
};

// ---------------------------------------------------------------- cenas
handlers['scene.create'] = (client, room, msg) => {
  requireGM(client);
  const sc = createScene(msg.scene || {});
  sc.id = newId('s');
  sc.entities = {};
  const idMap = new Map(); // V9 (3.2): id antigo → novo, para refazer os vínculos (motorista → carro…)
  for (const [key, raw] of Object.entries(msg.scene?.entities || {})) {
    if (!ENTITY_KINDS.includes(raw.kind)) continue;
    const e = createEntity(raw.kind, raw);
    e.id = newId('e');
    sc.entities[e.id] = e;
    idMap.set(raw.id || key, e.id);
  }
  relinkRefs(sc.entities, idMap);
  room.state.scenes[sc.id] = sc;
  scheduleSave(room);
  broadcast(room, null, c => (isGM(c) ? { t: 'scene.created', scene: sc } : null));
  return { id: sc.id };
};

handlers['scene.update'] = (client, room, msg) => {
  requireGM(client);
  const sc = room.state.scenes[msg.id];
  if (!sc) throw new Error('Cena não encontrada');
  const changes = msg.changes || {};
  for (const k of Object.keys(changes)) if (k.startsWith('entities') || k === 'id') delete changes[k];
  applyChanges(sc, changes);
  scheduleSave(room);
  broadcast(room, null, c => (isGM(c) || msg.id === room.state.activeSceneId ? { t: 'scene.updated', id: msg.id, changes } : null));
};

handlers['scene.delete'] = (client, room, msg) => {
  requireGM(client);
  if (Object.keys(room.state.scenes).length <= 1) throw new Error('A mesa precisa de ao menos uma cena');
  if (!room.state.scenes[msg.id]) return;
  delete room.state.scenes[msg.id];
  if (room.state.activeSceneId === msg.id) {
    room.state.activeSceneId = Object.keys(room.state.scenes)[0];
    activateFor(room);
  }
  scheduleSave(room);
  broadcast(room, null, c => (isGM(c) ? { t: 'scene.deleted', id: msg.id } : null));
};

function activateFor(room) {
  const id = room.state.activeSceneId;
  const sc = room.state.scenes[id];
  broadcast(room, null, c => ({ t: 'scene.activated', sceneId: id, scene: isGM(c) ? undefined : filterScene(c, sc) }));
}

handlers['scene.activate'] = (client, room, msg) => {
  requireGM(client);
  if (!room.state.scenes[msg.id]) throw new Error('Cena não encontrada');
  room.state.activeSceneId = msg.id;
  scheduleSave(room);
  activateFor(room);
};

handlers['scene.duplicate'] = (client, room, msg) => {
  requireGM(client);
  const src = room.state.scenes[msg.id];
  if (!src) throw new Error('Cena não encontrada');
  const sc = clone(src);
  sc.id = newId('s');
  sc.name = src.name + ' (cópia)';
  const ents = {}, idMap = new Map();
  for (const e of Object.values(sc.entities)) { const old = e.id; e.id = newId('e'); ents[e.id] = e; idMap.set(old, e.id); }
  relinkRefs(ents, idMap); // V9 (3.2): os vínculos apontam para os objetos da cópia
  sc.entities = ents;
  room.state.scenes[sc.id] = sc;
  scheduleSave(room);
  broadcast(room, null, c => (isGM(c) ? { t: 'scene.created', scene: sc } : null));
  return { id: sc.id };
};

// ---------------------------------------------------------------- fichas (actors)
function sendActorChange(room, before, after, changes) {
  broadcast(room, null, c => {
    const a = canSeeActorFull(c, before), b = canSeeActorFull(c, after);
    if (a && b) return { t: 'actor.updated', id: after.id, changes };
    if (!a && !b) {
      const stubKeys = Object.keys(changes).filter(k => /^(name|img|type|effects|ownerIds|visibility|pubBars)(\.|$)/.test(k));
      if (!stubKeys.length) return null;
      const ch = {};
      for (const k of stubKeys) ch[k] = changes[k];
      return { t: 'actor.updated', id: after.id, changes: ch };
    }
    return { t: 'actor.replaced', actor: actorView(c, after) };
  });
  if (actorChangeHooks.length) runHooks(actorChangeHooks, room, before, after, changes);
}

handlers['actor.create'] = (client, room, msg) => {
  const raw = msg.actor || {};
  const a = {
    id: newId('a'),
    name: String(raw.name || 'Novo personagem').slice(0, 120),
    img: raw.img || null,
    type: raw.type || 'character',
    systemId: raw.systemId || room.state.settings.defaultSystem,
    ownerIds: isGM(client) ? (raw.ownerIds || []) : [client.user.id],
    visibility: isGM(client) ? (raw.visibility || 'owners') : 'owners', // V7 (8): ficha nova de jogador é privada
    data: raw.data || {},
    effects: isGM(client) ? raw.effects || [] : [], // V8 (1.1c): ficha nova de jogador nasce sem condições
    folder: raw.folder || '',
    createdAt: Date.now(),
  };
  if (!isGM(client) && room.state.settings.allowPlayerActors === false) throw new Error('O mestre desativou a criação de fichas por jogadores');
  room.state.actors[a.id] = a;
  scheduleSave(room);
  broadcast(room, null, c => ({ t: 'actor.created', actor: actorView(c, a), by: client.user.id }));
  return { id: a.id };
};

handlers['actor.update'] = (client, room, msg) => {
  const a = room.state.actors[msg.id];
  if (!a) throw new Error('Ficha não encontrada');
  if (!isGM(client)) {
    const owner = ownsActor(client, a);
    const keys = Object.keys(msg.changes || {});
    const fxKeys = keys.filter(isFxKey);
    const onlyFx = fxKeys.length > 0 && fxKeys.length === keys.length;
    // não-donos só podem alterar efeitos (V8: só a morte/queda por regra — ver playerEffectsOk)
    if (!owner && !onlyFx) throw new Error('Sem permissão para alterar esta ficha'); // (V8: `playersApplyEffects` não vale mais — playerEffectsOk é o guarda)
    // V8 (1.1c): condições só pelas regras; V8 (1.1c): ficha travada pelo mestre não aceita edição do jogador
    if (fxKeys.length) {
      const ok = fxKeys.length === 1 && fxKeys[0] === 'effects' && playerEffectsOk(a.effects, msg.changes.effects, owner && !a.sheetLocked, actorHpDead(a), room, owner);
      if (!ok) throw new Error(NO_COND_MSG);
    }
    if (a.sheetLocked && !onlyFx) throw new Error('🔒 O mestre travou esta ficha — peça para liberar a edição.');
  }
  const changes = msg.changes || {};
  delete changes.id;
  if (!isGM(client)) { delete changes.ownerIds; delete changes.visibility; delete changes.barsPublic; delete changes.pubBars; delete changes.sheetLocked; }
  if (!isGM(client) && foreignModel(room, mediaIn(changes, 'tokenMedia'))) throw new Error(FOREIGN_MSG); // V7 (Z)
  const before = clone(a);
  applyChanges(a, changes);
  scheduleSave(room);
  sendActorChange(room, before, a, changes);
};

handlers['actor.delete'] = (client, room, msg) => {
  const a = room.state.actors[msg.id];
  if (!a) return;
  if (!isGM(client) && !ownsActor(client, a)) throw new Error('Sem permissão');
  delete room.state.actors[msg.id];
  scheduleSave(room);
  broadcast(room, { t: 'actor.deleted', id: msg.id });
};

// Dano/cura/condição aplicados por jogadores em alvos (ex.: botão "aplicar dano" no chat)
handlers['actor.applyDelta'] = (client, room, msg) => {
  const a = room.state.actors[msg.id];
  if (!a) throw new Error('Ficha não encontrada');
  if (!isGM(client) && !ownsActor(client, a) && room.state.settings.playersApplyDamage === false) throw new Error('Sem permissão');
  // V8 (1.1c): ficha travada — o dono só gasta recursos (delta negativo, ex.: mana de magia); curar a si mesmo é do mestre.
  // Dano/cura de OUTROS jogadores (não-donos) segue a regra normal de playersApplyDamage.
  if (!isGM(client) && a.sheetLocked && ownsActor(client, a) && !(Number(msg.delta) < 0)) throw new Error('🔒 O mestre travou esta ficha.');
  const path = String(msg.path || '');
  if (!/^data\.[\w.]+$/.test(path)) throw new Error('Caminho inválido');
  const cur = Number(path.split('.').reduce((o, k) => (o == null ? o : o[k]), a)) || 0;
  let next = cur + Number(msg.delta || 0);
  if (typeof msg.min === 'number') next = Math.max(msg.min, next);
  if (typeof msg.max === 'number') next = Math.min(msg.max, next);
  const before = clone(a);
  const changes = { [path]: next };
  applyChanges(a, changes);
  scheduleSave(room);
  sendActorChange(room, before, a, changes);
  return { value: next, previous: cur };
};

// ---------------------------------------------------------------- chat & rolagens
handlers['chat'] = (client, room, msg) => {
  const m = msg.message || {};
  const out = {
    id: newId('m'),
    ts: Date.now(),
    userId: client.user.id,
    type: ['text', 'roll', 'emote', 'ooc', 'card', 'system'].includes(m.type) ? m.type : 'text',
    text: String(m.text ?? '').slice(0, 8000),
    speaker: m.speaker || { name: client.user.name },
    whisper: Array.isArray(m.whisper) ? m.whisper : null,
    rollMode: ['public', 'gm', 'blind', 'self'].includes(m.rollMode) ? m.rollMode : 'public',
    flavor: m.flavor ? String(m.flavor).slice(0, 300) : undefined,
    roll: m.roll || undefined,
    rolls: m.rolls || undefined,
    card: m.card || undefined,
    diceTheme: client.user.diceTheme,
  };
  if (out.type === 'system' && !isGM(client)) out.type = 'text';
  const anim = m.anim || null;
  room.state.chat.push(out);
  if (room.state.chat.length > MAX_CHAT) room.state.chat.splice(0, room.state.chat.length - MAX_CHAT);
  scheduleSave(room);
  broadcast(room, null, c => {
    const v = messageView(c, out);
    if (!v) return null;
    return { t: 'chat.message', message: v, anim: v === out ? anim : null };
  });
  return { id: out.id };
};

handlers['chat.delete'] = (client, room, msg) => {
  const i = room.state.chat.findIndex(m => m.id === msg.id);
  if (i < 0) return;
  if (!isGM(client) && room.state.chat[i].userId !== client.user.id) throw new Error('Sem permissão');
  room.state.chat.splice(i, 1);
  scheduleSave(room);
  broadcast(room, { t: 'chat.deleted', id: msg.id });
};

handlers['chat.clear'] = (client, room) => {
  requireGM(client);
  room.state.chat = [];
  scheduleSave(room);
  broadcast(room, { t: 'chat.cleared' });
};

handlers['chat.update'] = (client, room, msg) => {
  // usado p/ marcar cards (ex.: "dano aplicado"), apenas mestre ou autor
  const m = room.state.chat.find(x => x.id === msg.id);
  if (!m) return;
  if (!isGM(client) && m.userId !== client.user.id) throw new Error('Sem permissão');
  applyChanges(m, msg.changes || {});
  scheduleSave(room);
  broadcast(room, null, c => (canSeeMessage(c, m) ? { t: 'chat.updated', id: m.id, changes: msg.changes } : null));
};

// ---------------------------------------------------------------- combate
function ownsCombatant(client, room, cb) {
  const sc = room.state.scenes[room.state.activeSceneId];
  const tok = cb.tokenId ? sc?.entities[cb.tokenId] : null;
  if (tok && ownsEntity(client, room, tok)) return true;
  if (cb.actorId && ownsActor(client, room.state.actors[cb.actorId])) return true;
  return false;
}

function broadcastCombat(room, extra = {}) {
  broadcast(room, null, c => ({ t: 'combat', combat: filterCombat(c, room.state.combat), ...extra }));
}

handlers['combat.update'] = (client, room, msg) => {
  requireGM(client);
  const prev = { round: room.state.combat.round, turn: room.state.combat.turn };
  if (msg.combat) room.state.combat = msg.combat;
  else applyChanges(room.state.combat, msg.changes || {});
  scheduleSave(room);
  const c = room.state.combat;
  c.settings ||= {};
  const turnChanged = prev.round !== c.round || prev.turn !== c.turn;
  if (turnChanged) resetTurnMovement(c);
  broadcastCombat(room, { turnChanged, by: client.user.id });
};

handlers['combat.player'] = (client, room, msg) => {
  const combat = room.state.combat;
  const cb = combat.combatants.find(x => x.id === msg.combatantId);
  if (!cb) throw new Error('Combatente não encontrado');
  if (!isGM(client) && !ownsCombatant(client, room, cb)) throw new Error('Sem permissão');
  let turnChanged = false;
  if (msg.action === 'initiative') {
    cb.initiative = Number(msg.value) || 0;
    sortCombat(combat);
    // combate aguardando iniciativas: começa sozinho quando todos rolaram
    if (combat.awaitingInitiative && combat.combatants.every(x => x.initiative != null)) {
      combat.awaitingInitiative = false;
      combat.active = true; combat.round = 1; combat.turn = 0;
      turnChanged = true;
    }
  } else if (msg.action === 'endTurn') {
    const cur = combat.combatants[combat.turn];
    if (!cur || cur.id !== cb.id) throw new Error('Não é seu turno');
    let guard = 0;
    do {
      combat.turn++;
      if (combat.turn >= combat.combatants.length) { combat.turn = 0; combat.round++; }
    } while (combat.combatants[combat.turn]?.defeated && ++guard < combat.combatants.length);
    turnChanged = true;
  }
  if (turnChanged) resetTurnMovement(combat);
  scheduleSave(room);
  broadcastCombat(room, { turnChanged, by: client.user.id });
};

// V8 (2.1b): economia de ações do combate tático — 1 ação (settings.attacksPerAction, padrão 1) + 1 ação bônus por turno. Só conta com combate
// ativo e "restringir" ligado; só o dono do combatente da vez gasta (o mestre é isento e nunca é recusado). kind: 'action' | 'bonus'.
handlers['combat.spend'] = (client, room, msg) => {
  const combat = room.state.combat;
  if (!combat?.active || !combat.settings?.restrict || isGM(client)) return { ok: true, free: true };
  const cur = combat.combatants[combat.turn];
  const isCur = cur && cur.tokenId === msg.tokenId;
  if (!isCur) {
    // token de outro combatente: não é a vez dele; quem nem está no combate não tem economia
    if (combat.combatants.some(c => c.tokenId === msg.tokenId)) throw new Error('Aguarde o seu turno — o combate está em andamento.');
    return { ok: true, free: true };
  }
  if (!ownsCombatant(client, room, cur)) throw new Error('Sem permissão');
  if (msg.kind === 'bonus') {
    if ((cur.bonus || 0) >= 1) throw new Error('Ação bônus já usada neste turno');
    cur.bonus = 1;
  } else {
    const lim = Math.max(1, Math.min(10, Math.round(Number(combat.settings.attacksPerAction)) || 1));
    if ((cur.acted || 0) >= lim) throw new Error('Ação já usada neste turno');
    cur.acted = (cur.acted || 0) + 1;
  }
  scheduleSave(room);
  broadcastCombat(room);
  return { ok: true, acted: cur.acted || 0, bonus: cur.bonus || 0 };
};

handlers['combat.join'] = (client, room, msg) => {
  const sc = room.state.scenes[room.state.activeSceneId];
  const tok = sc?.entities[msg.tokenId];
  if (!tok) throw new Error('Token não encontrado');
  if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Sem permissão');
  const combat = room.state.combat;
  if (combat.combatants.some(c => c.tokenId === tok.id)) return;
  const actor = tok.actorId ? room.state.actors[tok.actorId] : null;
  combat.combatants.push({ id: newId('c'), tokenId: tok.id, actorId: tok.actorId || null, name: tok.name || actor?.name || 'Token', img: tok.media?.url || actor?.img || null, initiative: null, hidden: !!tok.hidden, defeated: false });
  scheduleSave(room);
  broadcastCombat(room);
};

// ---------------------------------------------------------------- áudio, macros, scripts, sistemas
handlers['audio.update'] = (client, room, msg) => {
  requireGM(client);
  if (msg.audio) room.state.audio = msg.audio;
  else applyChanges(room.state.audio, msg.changes || {});
  scheduleSave(room);
  broadcast(room, { t: 'audio', audio: room.state.audio });
};

// trilha principal: próxima/anterior da playlist. from = item que estava tocando (idempotente: se outro
// cliente do mestre já avançou, ignora). auto = fim da faixa (modo "tocar a lista uma vez" para no fim).
handlers['audio.next'] = (client, room, msg) => {
  requireGM(client);
  const a = room.state.audio || (room.state.audio = { bgm: null, ambience: [], playlist: [] });
  const pl = Array.isArray(a.playlist) ? a.playlist : [];
  if (!pl.length) return { ok: false };
  const cur = a.bgm ? (a.bgm.itemId ?? null) : null;
  if ('from' in msg && (msg.from ?? null) !== cur) return { ok: false, stale: true };
  let i = pl.findIndex(p => p.id === cur);
  if (i < 0 && a.bgm) i = pl.findIndex(p => (p.url && p.url === a.bgm.url) || (p.yt && p.yt === a.bgm.yt));
  i = i < 0 ? 0 : i + (msg.dir === -1 ? -1 : 1);
  if (i >= pl.length) {
    if (msg.auto && a.playMode === 'once') { a.bgm = null; scheduleSave(room); broadcast(room, { t: 'audio', audio: a }); return { ok: true, ended: true }; }
    i = 0;
  }
  if (i < 0) i = pl.length - 1;
  const it = pl[i];
  a.bgm = { itemId: it.id, url: it.url || null, yt: it.yt || null, name: it.name || '', playing: true, startedAt: Date.now(), offset: it.start || 0, volume: a.bgm?.volume ?? 0.6, loop: (a.playMode || 'list') === 'one' };
  scheduleSave(room);
  broadcast(room, { t: 'audio', audio: a });
  return { ok: true, itemId: it.id };
};

// soundboard: o mestre dispara um botão para todos (one-shot); loops tocando ficam no estado (audio.update)
handlers['audio.pad'] = (client, room, msg) => {
  requireGM(client);
  const action = ['play', 'stop', 'stopAll'].includes(msg.action) ? msg.action : 'play';
  const pad = (room.state.audio?.pads || []).find(p => p.id === msg.id);
  if (action !== 'stopAll' && !pad) throw new Error('Botão da soundboard não encontrado');
  broadcast(room, { t: 'audio.pad', id: pad?.id || null, action, at: Date.now(), by: client.user.id });
  return { ok: true };
};

handlers['macro.save'] = (client, room, msg) => {
  const m = msg.macro || {};
  const existing = m.id && room.state.macros[m.id];
  if (existing && !isGM(client) && existing.ownerId !== client.user.id) throw new Error('Sem permissão');
  const out = {
    id: existing ? existing.id : newId('mc'),
    name: String(m.name || 'Macro').slice(0, 80),
    icon: m.icon || '⚡',
    code: String(m.code || '').slice(0, 100000),
    ownerId: existing ? existing.ownerId : client.user.id,
    shared: !!m.shared,
    hotbar: m.hotbar ?? null,
  };
  room.state.macros[out.id] = out;
  scheduleSave(room);
  broadcast(room, { t: 'macro.saved', macro: out });
  return { id: out.id };
};

handlers['macro.delete'] = (client, room, msg) => {
  const m = room.state.macros[msg.id];
  if (!m) return;
  if (!isGM(client) && m.ownerId !== client.user.id) throw new Error('Sem permissão');
  delete room.state.macros[msg.id];
  scheduleSave(room);
  broadcast(room, { t: 'macro.deleted', id: msg.id });
};

handlers['script.save'] = (client, room, msg) => {
  requireGM(client);
  const s = msg.script || {};
  const out = {
    id: s.id && room.state.scripts[s.id] ? s.id : newId('sc'),
    name: String(s.name || 'Script').slice(0, 80),
    event: s.event || 'onTokenMove',
    entityId: s.entityId || null,
    code: String(s.code || '').slice(0, 100000),
    enabled: s.enabled !== false,
  };
  room.state.scripts[out.id] = out;
  scheduleSave(room);
  broadcast(room, null, c => (isGM(c) ? { t: 'script.saved', script: out } : null));
  return { id: out.id };
};

handlers['script.delete'] = (client, room, msg) => {
  requireGM(client);
  delete room.state.scripts[msg.id];
  scheduleSave(room);
  broadcast(room, null, c => (isGM(c) ? { t: 'script.deleted', id: msg.id } : null));
};

handlers['system.save'] = (client, room, msg) => {
  requireGM(client);
  const sys = msg.system;
  if (!sys || !sys.id || !/^[\w-]{2,64}$/.test(sys.id)) throw new Error('Sistema inválido: precisa de "id"');
  if (!sys.actorTypes || typeof sys.actorTypes !== 'object') throw new Error('Sistema inválido: precisa de "actorTypes"');
  delete sys.builtin;
  room.state.systems[sys.id] = sys;
  scheduleSave(room);
  broadcast(room, { t: 'system.saved', system: sys });
};

handlers['system.delete'] = (client, room, msg) => {
  requireGM(client);
  delete room.state.systems[msg.id];
  scheduleSave(room);
  const fallback = BUILTIN_SYSTEMS[msg.id];
  broadcast(room, fallback ? { t: 'system.saved', system: fallback } : { t: 'system.deleted', id: msg.id });
};

// ---------------------------------------------------------------- efêmeros (relay)
handlers['ping'] = (client, room, msg) => {
  broadcast(room, { t: 'ping', sceneId: msg.sceneId, position: msg.position, color: client.user.color, by: client.user.id, focus: !!msg.focus && isGM(client) });
};
handlers['ruler'] = (client, room, msg) => {
  broadcast(room, { t: 'ruler', sceneId: msg.sceneId, points: msg.points || null, label: msg.label || '', by: client.user.id, color: client.user.color }, null, client);
};
handlers['cursor'] = (client, room, msg) => {
  broadcast(room, { t: 'cursor', sceneId: msg.sceneId, position: msg.position, by: client.user.id }, null, client);
};
handlers['fx'] = (client, room, msg) => {
  broadcast(room, { t: 'fx', sceneId: msg.sceneId, fx: msg.fx, by: client.user.id }, null, client);
};
handlers['target'] = (client, room, msg) => {
  client.user.targets = Array.isArray(msg.tokenIds) ? msg.tokenIds.slice(0, 50) : [];
  broadcast(room, { t: 'user.updated', id: client.user.id, changes: { targets: client.user.targets } });
};
handlers['rtc.signal'] = (client, room, msg) => {
  for (const c of room.clients) {
    if (c.cid === msg.to) send(c, { t: 'rtc.signal', from: client.cid, fromUser: client.user.id, data: msg.data });
  }
};
// ---------------------------------------------------------------- relé de voz pelo servidor
// Quando a conexão P2P (WebRTC) entre dois navegadores não fecha — redes/NAT que bloqueiam, comum pela
// internet —, quem ouve pede a voz daquele par por aqui: 'voice.relay.want' { from: [cid…] }. Quem fala
// recebe 'voice.relay.need' { need, to } e manda quadros binários [1, seq(2 bytes), µ-law 16 kHz…]; o
// servidor repassa só para quem pediu, como [1, tamanho do cid, cid, seq, áudio…].
handlers['voice.relay.want'] = (client, room, msg) => {
  const from = Array.isArray(msg.from) ? msg.from.slice(0, 64).map(x => String(x).slice(0, 32)) : [];
  client.relayWant = new Set(from.filter(c => c !== client.cid));
  relayRecompute(room);
  return { ok: true };
};
function relayRecompute(room) {
  for (const c of room.clients) {
    const to = [...room.clients].filter(d => d !== c && d.relayWant?.has(c.cid)).map(d => d.cid);
    const key = to.sort().join(',');
    if (key === (c.relayKey || '')) continue;
    c.relayKey = key;
    send(c, { t: 'voice.relay.need', need: to.length > 0, to });
  }
}
function onVoiceRelay(client, raw) {
  const room = client.room;
  if (!room || !client.user || client.user.role === 'spectator' || client.isStream) return;
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(Array.isArray(raw) ? Buffer.concat(raw) : raw);
  if (buf.length < 4 || buf.length > 4096 || buf[0] !== 1) return;
  // limite: ~60 quadros/s por conexão (o normal são 25)
  const now = Date.now();
  if (now - (client.relayWin || 0) > 1000) { client.relayWin = now; client.relayN = 0; }
  if (++client.relayN > 60) return;
  const cid = Buffer.from(client.cid, 'latin1');
  const out = Buffer.allocUnsafe(2 + cid.length + buf.length - 1);
  out[0] = 1; out[1] = cid.length;
  cid.copy(out, 2);
  buf.copy(out, 2 + cid.length, 1);
  for (const d of room.clients) {
    if (d === client || !d.relayWant?.has(client.cid) || d.ws.readyState !== 1) continue;
    if (d.ws.bufferedAmount > 512 * 1024) continue; // ouvinte com rede lenta: perde o quadro em vez de acumular atraso
    d.ws.send(out, { binary: true });
  }
}

handlers['time.sync'] = (client, room, msg) => ({ serverTime: Date.now(), clientTime: msg.clientTime });

// ---------------------------------------------------------------- diretor (câmera do streamer)
handlers['director.update'] = (client, room, msg) => {
  requireGM(client);
  applyChanges(room.state.director, msg.changes || {});
  scheduleSave(room);
  broadcast(room, null, c => ({ t: 'director', director: filterDirector(c, room.state.director) }));
};
handlers['director.play'] = (client, room, msg) => {
  requireGM(client);
  broadcast(room, null, c => (msg.everyone || c.isStream || c.user?.stream ? { t: 'director.play', cmd: msg.cmd } : null));
};

// ---------------------------------------------------------------- usuários & sala
handlers['user.update'] = (client, room, msg) => {
  const targetId = msg.id || client.user.id;
  const u = room.state.users[targetId];
  if (!u) throw new Error('Usuário não encontrado');
  if (targetId !== client.user.id && !isGM(client)) throw new Error('Sem permissão');
  const ch = {};
  for (const k of ['name', 'color', 'diceTheme']) if (msg.changes?.[k] !== undefined) ch[k] = String(msg.changes[k]).slice(0, 60);
  Object.assign(u, ch);
  scheduleSave(room);
  broadcast(room, { t: 'user.updated', id: u.id, changes: ch });
};

handlers['user.role'] = (client, room, msg) => {
  requireGM(client);
  const u = room.state.users[msg.userId];
  if (!u || !['gm', 'player', 'spectator'].includes(msg.role)) throw new Error('Inválido');
  u.role = msg.role;
  scheduleSave(room);
  broadcast(room, { t: 'user.updated', id: u.id, changes: { role: u.role } });
  // os clientes desse usuário precisam de um estado refiltrado
  for (const c of room.clients) if (c.user?.id === u.id) {
    send(c, { t: 'resync', state: filteredState(c, room), user: publicUser(u) });
  }
  announceHost(room);
};

handlers['user.kick'] = (client, room, msg) => {
  requireGM(client);
  for (const c of room.clients) if (c.user?.id === msg.userId) try { c.ws.close(4001, 'Removido pelo mestre'); } catch { }
};

handlers['room.settings'] = (client, room, msg) => {
  requireGM(client);
  if (msg.name) room.state.name = String(msg.name).slice(0, 80);
  if (msg.changes) applyChanges(room.state.settings, msg.changes);
  if (msg.playerPassword !== undefined) room.state.playerPasswordHash = msg.playerPassword ? hashSecret(msg.playerPassword) : null;
  scheduleSave(room);
  broadcast(room, { t: 'room.updated', name: room.state.name, settings: room.state.settings });
};

handlers['fog.reset'] = (client, room, msg) => {
  requireGM(client);
  room.state.fogResetAt[msg.sceneId] = Date.now();
  scheduleSave(room);
  broadcast(room, { t: 'fog.reset', sceneId: msg.sceneId, at: room.state.fogResetAt[msg.sceneId] });
};

handlers['asset.update'] = (client, room, msg) => {
  const a = room.state.assets.find(x => x.id === msg.id);
  if (!a) return;
  if (!isGM(client) && a.ownerId !== client.user.id) throw new Error('Sem permissão');
  for (const k of ['name', 'folder', 'tags']) if (msg.changes?.[k] !== undefined) a[k] = msg.changes[k];
  scheduleSave(room);
  broadcast(room, { t: 'asset.updated', id: a.id, changes: msg.changes });
};

handlers['asset.delete'] = (client, room, msg) => {
  const i = room.state.assets.findIndex(x => x.id === msg.id);
  if (i < 0) return;
  if (!isGM(client) && room.state.assets[i].ownerId !== client.user.id) throw new Error('Sem permissão');
  const [gone] = room.state.assets.splice(i, 1);
  // V7 (Z): modelo 3D removido: os tokens que o usavam voltam ao procedural e, se nenhuma mesa mais o usa, o arquivo sai do disco
  const isModel = gone?.type === 'model' && gone.folder === MODEL_FOLDER;
  if (isModel) releaseModel(client, room, gone.url);
  scheduleSave(room);
  broadcast(room, { t: 'asset.deleted', id: msg.id });
  if (isModel) dropModelFile(gone.url);
};

// ---------------------------------------------------------------- biblioteca (armas, presets...)
// state.library = { [coleção]: { [id]: item } } — todos leem; só o mestre grava.
const LIB_COLLECTIONS = new Set(['weapons', 'prefabs', 'characters', 'presets']);
handlers['lib.save'] = (client, room, msg) => {
  const col = String(msg.collection || '');
  if (!LIB_COLLECTIONS.has(col)) throw new Error('Coleção inválida');
  const item = msg.item;
  if (!item || typeof item !== 'object') throw new Error('Item inválido');
  if (!isGM(client) && !(col === 'characters')) throw new Error('Apenas o mestre pode fazer isso');
  room.state.library ||= {};
  room.state.library[col] ||= {};
  const id = item.id && ID_RE.test(item.id) ? item.id : newId('l');
  const prev = room.state.library[col][id];
  if (prev && !isGM(client) && prev.ownerId !== client.user.id) throw new Error('Sem permissão');
  const out = { ...item, id, ownerId: prev?.ownerId || client.user.id, updatedAt: Date.now() };
  room.state.library[col][id] = out;
  scheduleSave(room);
  broadcast(room, { t: 'lib.saved', collection: col, item: out });
  return { id };
};
handlers['lib.delete'] = (client, room, msg) => {
  const col = String(msg.collection || '');
  const item = room.state.library?.[col]?.[msg.id];
  if (!item) return;
  if (!isGM(client) && item.ownerId !== client.user.id) throw new Error('Sem permissão');
  delete room.state.library[col][msg.id];
  scheduleSave(room);
  broadcast(room, { t: 'lib.deleted', collection: col, id: msg.id });
};

// salvar agora (botão "💾" do mestre) — o servidor já salva sozinho; aqui só antecipa a gravação em segundo plano
// (o aviso 'room.saved' chega quando o arquivo estiver no disco)
handlers['room.save'] = (client, room) => {
  requireGM(client);
  saveRoomAsync(room);
  return { savedAt: Date.now() };
};

function requireGM(client) {
  if (!isGM(client)) throw new Error('Apenas o mestre pode fazer isso');
}

// ---------------------------------------------------------------- conexão
let cidCounter = 1;

export function handleConnection(ws, sessions) {
  const client = { ws, cid: 'c' + (cidCounter++).toString(36) + Math.random().toString(36).slice(2, 6), user: null, room: null, joinedAt: Date.now(), isStream: false, session: null };

  ws.on('message', (raw, isBinary) => {
    if (isBinary) return onVoiceRelay(client, raw);
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'hello') return onHello(client, msg, sessions);
    if (!client.user) return send(client, { t: 'error', error: 'Não autenticado' });
    const h = handlers[msg.t];
    if (!h) {
      if (msg.rid) send(client, { t: 'ack', rid: msg.rid, ok: false, error: 'Mensagem desconhecida: ' + msg.t });
      return;
    }
    if (client.user.role === 'spectator' && !['time.sync', 'cursor'].includes(msg.t)) {
      if (msg.rid) send(client, { t: 'ack', rid: msg.rid, ok: false, error: 'Espectadores não podem interagir' });
      return;
    }
    try {
      for (const g of messageGuards) if (g(client, client.room, msg) === false) { if (msg.rid) send(client, { t: 'ack', rid: msg.rid, ok: false, error: 'Ação recusada' }); return; }
      const data = h(client, client.room, msg);
      if (msg.rid) send(client, { t: 'ack', rid: msg.rid, ok: true, data });
    } catch (e) {
      if (msg.rid) send(client, { t: 'ack', rid: msg.rid, ok: false, error: e.message });
      else send(client, { t: 'error', error: e.message });
    }
  });

  ws.on('close', () => {
    const room = client.room;
    if (!room) return;
    room.clients.delete(client);
    if (room.clients.size === 0) saveRoomIfDirty(room); // última pessoa saiu: não deixa alteração pendente
    if (client.session) sessions.delete(client.session);
    if (client.user) {
      const still = [...room.clients].some(c => c.user?.id === client.user.id);
      if (!still) {
        client.user.online = false;
        broadcast(room, { t: 'user.updated', id: client.user.id, changes: { online: false } });
      }
      broadcast(room, { t: 'peer.left', cid: client.cid });
      announceHost(room);
      relayRecompute(room);
    }
  });
}

function onHello(client, msg, sessions) {
  const room = getRoom(String(msg.roomId || ''));
  if (!room) return send(client, { t: 'error', fatal: true, error: 'Mesa não encontrada' });
  const st = room.state;
  let user = null;
  let secret = null;

  if (msg.streamKey) {
    if (msg.streamKey !== st.director?.streamKey) return send(client, { t: 'error', fatal: true, error: 'Chave de transmissão inválida' });
    client.isStream = true;
    user = { id: 'stream-' + client.cid, name: 'Transmissão', color: '#888888', role: 'spectator', stream: true, online: true };
  } else {
    const existing = msg.userId && st.users[msg.userId];
    const known = !!existing && existing.secretHash === hashSecret(msg.secret);
    if (msg.resume) {
      // reconexão automática após queda de rede: a sessão já foi validada no login
      if (!known) return send(client, { t: 'error', fatal: true, reauth: true, error: 'Sessão expirada — entre novamente na mesa.' });
      user = existing;
    } else {
      // entrada pelo formulário: SEMPRE valida senhas e o papel escolhido
      const wantsGM = !!msg.asGM;
      const gmOk = wantsGM && !!msg.gmPassword && hashSecret(msg.gmPassword) === st.gmPasswordHash;
      if (wantsGM && !gmOk) return send(client, { t: 'error', error: msg.gmPassword ? 'Senha do mestre incorreta' : 'Digite a senha do mestre' });
      if (!gmOk && st.playerPasswordHash && hashSecret(msg.password || '') !== st.playerPasswordHash) {
        return send(client, { t: 'error', error: msg.password ? 'Senha da mesa incorreta' : 'Esta mesa tem senha — digite a senha da mesa' });
      }
      if (known) {
        user = existing;
      } else {
        secret = newId('x') + newId();
        user = {
          id: newId('u'),
          name: String(msg.name || 'Jogador').slice(0, 40),
          color: msg.color || '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0'),
          role: 'player',
          diceTheme: msg.diceTheme || 'classic',
          secretHash: hashSecret(secret),
          createdAt: Date.now(),
        };
        st.users[user.id] = user;
      }
      // o papel vem da escolha no formulário (mestre só com a senha correta)
      user.role = gmOk ? 'gm' : (msg.spectator || user.role === 'spectator' ? 'spectator' : 'player');
      if (msg.name && msg.name !== user.name) user.name = String(msg.name).slice(0, 40);
      if (msg.color) user.color = String(msg.color).slice(0, 20);
    }
    user.online = true;
    scheduleSave(room);
  }

  if (roomOpenHooks.length) runHooks(roomOpenHooks, room);
  client.user = user;
  client.room = room;
  client.session = newId('t') + newId();
  sessions.set(client.session, { roomId: st.id, userId: user.id, client });
  room.clients.add(client);

  send(client, {
    t: 'welcome',
    cid: client.cid,
    user: publicUser(user),
    secret,
    session: client.session,
    serverTime: Date.now(),
    state: filteredState(client, room),
    peers: peersOf(room).filter(p => p.cid !== client.cid),
    hostCid: automationHost(room),
  });
  room.hostCid = automationHost(room);
  broadcast(room, { t: 'host', cid: room.hostCid }, null, client);
  if (!client.isStream) broadcast(room, { t: 'user.joined', user: publicUser(user) }, null, client);
  broadcast(room, { t: 'peer.joined', cid: client.cid, userId: user.id, stream: client.isStream }, null, client);
}

/** Usado pelo endpoint de upload para anunciar novos assets. */
export function announceAsset(room, asset) {
  broadcast(room, { t: 'asset.added', asset });
}

/** Envio direto do Blender/Unity: avisa os mestres conectados (eles decidem como importar). */
export function announcePush(room, data) {
  let n = 0;
  broadcast(room, null, c => (isGM(c) && !c.isStream ? (n++, { t: 'asset.pushed', ...data }) : null));
  return n;
}

// link de envio direto (Blender/Unity) — só o mestre vê/gera
handlers['push.key'] = (client, room, msg) => {
  if (!isGM(client)) throw new Error('Apenas o mestre');
  room.state.director ||= {};
  if (msg.regenerate || !room.state.director.pushKey) { room.state.director.pushKey = newId('p') + newId(''); scheduleSave(room); }
  return { key: room.state.director.pushKey };
};

// ---------------------------------------------------------------- módulos do servidor (server/mods/*.js)
/**
 * Cada arquivo em server/mods/ exporta `register(api)` e pode:
 *   - criar handlers novos: api.handlers['meu.evento'] = (client, room, msg) => {...}
 *   - permitir alterações de jogadores: api.permissionHooks.push(fn)
 *   - esconder entidades por cliente: api.visibilityHooks.push(fn)
 *   - novas interações: api.interactHooks['vehicle'] = (e, action, value, gm, ctx) => ({ changes, result })
 *   - liberar chaves do token para o dono: api.PLAYER_TOKEN_KEYS.push('minhaChave')
 */
export async function loadServerMods() {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const url = await import('node:url');
  const dir = path.join(path.dirname(url.fileURLToPath(import.meta.url)), 'mods');
  if (!fs.existsSync(dir)) return [];
  const api = {
    handlers, broadcast, send, isGM, canSeeEntity, ownsEntity, ownsActor, playerMayChange, requireGM,
    applyChanges, applyEntityChanges, sendEntityUpdate, sendActorChange, actionChanges, runLinks,
    scheduleSave, newId, clone, createEntity, PLAYER_TOKEN_KEYS, permissionHooks, visibilityHooks, interactHooks, refKeys: REF_KEYS, isDeadToken, messageGuards, roomOpenHooks, entityChangeHooks, actorChangeHooks, combatMoveCheck,
    scene: (room, sceneId) => room.state.scenes[sceneId] || null,
    postSystem: (room, text, userId = null) => {
      const out = { id: newId('m'), ts: Date.now(), userId, type: 'system', text: String(text).slice(0, 1000), speaker: { name: '⚙️' }, rollMode: 'public' };
      room.state.chat.push(out);
      broadcast(room, { t: 'chat.message', message: out });
      return out;
    },
  };
  const loaded = [];
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort()) {
    try {
      const m = await import(url.pathToFileURL(path.join(dir, f)).href);
      await m.register?.(api);
      loaded.push(f);
    } catch (e) { console.error(`[mod do servidor ${f}] falhou:`, e); }
  }
  if (loaded.length) console.log('Módulos do servidor:', loaded.join(', '));
  return loaded;
}
