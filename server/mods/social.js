// V5 (pacote K) — animações sociais e de postura (servidor): valida o estado sincronizado no token e cuida das
// conversas em grupo.
//   token.social = { k: 'dance'|'lean'|'talk', s, t, p, id?, g?, m?, n?, N?, c? }  (ver public/js/actions/social.js)
//   token.walkStyle / sitStyle / seatStyle = preferências do dono (estilo de andar, jeito de sentar no chão, postura
//   nos assentos).
// Regras: só o dono do token (ou o mestre) muda essas chaves (núcleo: PLAYER_TOKEN_KEYS + dono); valores fora das
// listas são recusados; morto ou caído de bêbado não dança/encosta/conversa (V5, pacote B). Andar para longe de onde
// começou, sentar/agachar/deitar, entrar em veículo, escalar ou morrer encerra a atividade (inclusive para o mestre).
// Conversa: 'social.talk' junta os tokens (os do próprio jogador e NPCs sem dono jogador perto dele; tokens de outro
// jogador recebem um convite — 'social.join' — e só entram se o dono aceitar). Quando sobra 1 participante, acaba.

const DANCES = ['groove', 'disco', 'samba', 'robot', 'club', 'ballet', 'macarena', 'slow'];
const WALKS = ['', 'delicate', 'feminine', 'swagger', 'brute', 'clumsy', 'elegant', 'upright', 'tired', 'cool'];
const FLOORS = ['', 'classic', 'cross', 'lotus', 'seiza', 'knee', 'hug', 'side', 'sprawl', 'squat', 'kneel'];
const SEATS = ['', 'upright', 'arms', 'cross', 'slouch', 'lean', 'back'];
const LEANS = ['wall', 'wall_foot', 'tree', 'tree_sit', 'tree_rest'];
const MOODS = ['pleasant', 'tense', 'unpleasant'];
const MOVE_STOP = 0.35;   // m andados a partir de onde começou → acabou
const TALK_REACH = 6;     // m entre quem puxa a conversa e os outros (jogador)
const JOIN_REACH = 8;
const NO_DEAD = '☠️ Personagem morto não interage com nada até ser revivido.';

export function register(api) {
  const { handlers, broadcast, isGM, ownsEntity, applyEntityChanges, PLAYER_TOKEN_KEYS, permissionHooks, refKeys, isDeadToken, newId } = api;
  for (const k of ['social', 'walkStyle', 'sitStyle', 'seatStyle']) if (!PLAYER_TOKEN_KEYS.includes(k)) PLAYER_TOKEN_KEYS.push(k);
  if (refKeys && !refKeys.includes('social.id')) refKeys.push('social.id'); // parede/árvore apagada → desencosta

  const r3 = n => Math.round(n * 1000) / 1000;
  const num3 = p => Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(Number(n)));
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const dead = (room, t) => (api.isDeadTok ? api.isDeadTok(room, t) : isDeadToken(room, t));
  const drunkDown = t => (Number(t?.drunk) || 0) >= 0.95;
  const busyPose = t => !!(t.pose && t.pose !== 'stand');
  // V6 (13): conversa continua sentado (cadeira/sofá/banco ou no chão); deitar, agachar etc. encerram
  const SEAT_TALK = new Set(['sit', 'sit_floor']);
  const busyFor = (t, s) => busyPose(t) && !(s?.k === 'talk' && SEAT_TALK.has(t.pose));
  const sceneOf = (room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    return sc;
  };
  const control = (client, room, t) => {
    if (!t || t.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && (!ownsEntity(client, room, t) || t.locked)) throw new Error('Você não controla este token');
  };
  /** Jogadores donos do token (direto ou pela ficha). */
  const playerOwners = (room, t) => {
    const ids = [...(t.ownerIds || []), ...(room.state.actors[t.actorId]?.ownerIds || [])];
    return [...new Set(ids)].filter(u => room.state.users[u]?.role === 'player');
  };

  /** Estado válido vindo de entity.update (conversa só pelos handlers abaixo). Devolve o objeto limpo ou null. */
  function cleanSocial(v, e, changes) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const pos = num3(changes.position) ? changes.position.map(Number) : e.position;
    const base = { k: v.k, t: Date.now(), p: pos.map(r3) };
    if (v.k === 'dance') return DANCES.includes(v.s) ? { ...base, s: v.s } : null;
    if (v.k === 'lean') {
      if (!LEANS.includes(v.s) || typeof v.id !== 'string') return null;
      return { ...base, s: v.s, id: v.id.slice(0, 40) };
    }
    return null;
  }

  permissionHooks.push((client, room, e, changes) => {
    if (e?.kind !== 'token') return undefined;
    const keys = Object.keys(changes);
    const tops = keys.map(k => k.split('.')[0]);
    if (!tops.some(k => k === 'social' || k === 'walkStyle' || k === 'sitStyle' || k === 'seatStyle')) return undefined;
    if (keys.some(k => /^(social|walkStyle|sitStyle|seatStyle)\./.test(k))) return false; // só o valor inteiro
    if ('walkStyle' in changes && changes.walkStyle != null && !WALKS.includes(changes.walkStyle)) return false;
    if ('sitStyle' in changes && changes.sitStyle != null && !FLOORS.includes(changes.sitStyle)) return false;
    if ('seatStyle' in changes && changes.seatStyle != null && !SEATS.includes(changes.seatStyle)) return false;
    if ('social' in changes && changes.social != null) {
      // ainda precisa ser o dono (o núcleo confere depois): aqui só forma e regras do corpo
      if (dead(room, e) || drunkDown(e)) return false;
      const c = cleanSocial(changes.social, e, changes);
      if (!c) return false;
      const sc = Object.values(room.state.scenes).find(s => s.entities?.[e.id] === e);
      if (c.k === 'lean' && !sc?.entities?.[c.id]) return false;
      if (c.k === 'lean' && num3(changes.position) && flat(changes.position, e.position) > 4) return false; // encaixe perto
      changes.social = c;
    }
    return undefined;
  });

  // ---------------------------------------------------------------- conversa: grupo
  const members = (sc, g) => Object.values(sc.entities).filter(t => t.kind === 'token' && t.social?.k === 'talk' && t.social.g === g);
  /** Recalcula índices/tamanho/centro do grupo (ou encerra quando sobra um). */
  function regroup(client, room, sceneId, g) {
    const sc = room.state.scenes[sceneId];
    if (!sc) return;
    const list = members(sc, g);
    if (list.length < 2 && !list.some(t => t.social.wait)) { for (const t of list) applyEntityChanges(client, room, sceneId, t, { social: null }); return; }
    const cx = list.reduce((a, t) => a + t.position[0], 0) / list.length, cz = list.reduce((a, t) => a + t.position[2], 0) / list.length;
    list.forEach((t, n) => {
      const s = { ...t.social, n, N: list.length, c: [r3(cx), r3(cz)] };
      if (list.length > 1) delete s.wait;
      applyEntityChanges(client, room, sceneId, t, { social: s });
    });
  }
  /** Encerra a atividade de um token (e arruma a conversa dele). */
  function stopSocial(client, room, sceneId, t, prev = t.social) {
    if (t.social) applyEntityChanges(client, room, sceneId, t, { social: null });
    if (prev?.k === 'talk' && prev.g) regroup(client, room, sceneId, prev.g);
  }
  const faceTo = (t, cx, cz) => { const dx = cx - t.position[0], dz = cz - t.position[2]; return Math.hypot(dx, dz) > 0.05 ? r3(Math.atan2(dz, dx)) : null; };

  handlers['social.talk'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const gm = isGM(client);
    const mood = MOODS.includes(msg.mood) ? msg.mood : 'pleasant';
    const ids = [...new Set((Array.isArray(msg.ids) ? msg.ids : []).filter(x => typeof x === 'string'))].slice(0, 8);
    const actor = sc.entities[ids[0]];
    control(client, room, actor);
    if (dead(room, actor)) throw new Error(NO_DEAD);
    if (drunkDown(actor)) throw new Error('🥴 Caído de bêbado — não consegue nem conversar direito.');
    const join = [actor], invite = [];
    for (const id of ids.slice(1)) {
      const t = sc.entities[id];
      if (!t || t.kind !== 'token' || t.id === actor.id) continue;
      if (!gm && (t.hidden || (t.concealed && !ownsEntity(client, room, t)))) continue;
      if (!gm && flat(t.position, actor.position) > TALK_REACH) throw new Error('Longe demais — chegue mais perto para conversar');
      if (dead(room, t) || drunkDown(t) || t.vehicleId || t.mountId || t.climbing) continue;
      const owners = playerOwners(room, t);
      if (gm || ownsEntity(client, room, t) || !owners.length) join.push(t);
      else invite.push({ t, owners });
    }
    if (join.length < 2 && !invite.length) throw new Error('Ninguém para conversar por perto');
    const g = newId('cv'), now = Date.now();
    const cx = join.reduce((a, t) => a + t.position[0], 0) / join.length, cz = join.reduce((a, t) => a + t.position[2], 0) / join.length;
    join.forEach((t, n) => {
      const ch = { social: { k: 'talk', g, m: mood, n, N: join.length, t: now, p: t.position.map(r3), c: [r3(cx), r3(cz)] } };
      if (join.length < 2) ch.social.wait = 1; // esperando o convidado aceitar
      // virados uns para os outros (quem está sentado/deitado continua como está)
      const tgt = join.length > 1 ? [cx, cz] : [invite[0].t.position[0], invite[0].t.position[2]];
      const f = busyPose(t) ? null : faceTo(t, tgt[0], tgt[1]);
      if (f != null) ch.facing = f;
      if (t.anim) ch.anim = null;
      applyEntityChanges(client, room, msg.sceneId, t, ch);
    });
    for (const { t, owners } of invite) {
      broadcast(room, null, c => (owners.includes(c.user.id) ? { t: 'social.invite', sceneId: msg.sceneId, g, mood, tokenId: t.id, from: actor.name || 'Alguém', fromId: actor.id } : null));
    }
    return { g, joined: join.map(t => t.id), invited: invite.map(x => x.t.id) };
  };

  handlers['social.join'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const t = sc.entities[msg.tokenId];
    control(client, room, t);
    if (dead(room, t)) throw new Error(NO_DEAD);
    if (drunkDown(t)) throw new Error('🥴 Caído de bêbado.');
    const list = members(sc, String(msg.g || ''));
    if (!list.length) throw new Error('Essa conversa já acabou');
    if (!isGM(client) && !list.some(o => flat(o.position, t.position) <= JOIN_REACH)) throw new Error('Longe demais — chegue mais perto para entrar na conversa');
    const s0 = list[0].social;
    const prev = t.social;
    applyEntityChanges(client, room, msg.sceneId, t, { social: { k: 'talk', g: s0.g, m: s0.m, n: list.length, N: list.length + 1, t: s0.t, p: t.position.map(r3), c: s0.c }, anim: null });
    if (prev?.k === 'talk' && prev.g && prev.g !== s0.g) regroup(client, room, msg.sceneId, prev.g);
    regroup(client, room, msg.sceneId, s0.g);
    // todos se viram para o novo centro (menos quem está sentado/deitado)
    for (const o of members(sc, s0.g)) {
      const f = busyPose(o) ? null : faceTo(o, o.social.c[0], o.social.c[1]);
      if (f != null && Math.abs(f - (o.facing || 0)) > 0.01) applyEntityChanges(client, room, msg.sceneId, o, { facing: f });
    }
    return { ok: true, n: members(sc, s0.g).length };
  };

  handlers['social.leave'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const t = sc.entities[msg.tokenId];
    control(client, room, t);
    stopSocial(client, room, msg.sceneId, t);
    return { ok: true };
  };

  // ---------------------------------------------------------------- andar/sentar/morrer encerra (vale para todos)
  function after(client, room, sceneId, id, changes, prev) {
    const sc = room.state.scenes[sceneId];
    const t = sc?.entities[id];
    if (!t || t.kind !== 'token') return;
    // saiu da conversa pelo próprio token (social: null)
    if (changes && 'social' in changes) { if (!t.social && prev?.k === 'talk') regroup(client, room, sceneId, prev.g); return; }
    const s = t.social;
    if (!s) return;
    const moved = Array.isArray(s.p) && Array.isArray(t.position) && flat(s.p, t.position) > MOVE_STOP;
    if (moved || busyFor(t, s) || t.vehicleId || t.mountId || t.climbing || t.carry?.id || dead(room, t) || drunkDown(t)) stopSocial(client, room, sceneId, t, s);
  }
  const wrap = (name, list) => {
    const orig = handlers[name];
    if (!orig) return;
    handlers[name] = (client, room, msg) => {
      const items = list(msg);
      const sc = room?.state?.scenes?.[msg.sceneId];
      const prev = items.map(u => sc?.entities?.[u.id]?.social || null);
      const r = orig(client, room, msg);
      items.forEach((u, i) => { try { after(client, room, msg.sceneId, u.id, u.changes, prev[i]); } catch (err) { console.warn('[social]', err.message); } });
      return r;
    };
  };
  wrap('entity.update', msg => (msg.updates || [{ id: msg.id, changes: msg.changes }]).filter(u => u && typeof u.id === 'string'));
  wrap('token.move', msg => (typeof msg.id === 'string' ? [{ id: msg.id, changes: null }] : []));
}
