// Comunicação (pacote H) no servidor: configuração da voz, celulares (registro, mensagens que ficam
// salvas até um dos lados apagar, ligações), rádios (canal/ligado em itens e objetos), transmissões
// de rádio (relé efêmero), "falar por um token" e a entidade nova `signal` (zona que bloqueia ou
// dá interferência no sinal de rádio/celular).
//
// Estado persistido em room.state.comms (fora do `welcome`: o cliente pede com `comms.sync`):
//   config  { proximity, range, walls, wallStrength, reverb, narrator, playersCreatePhones }
//   phones  { [id]: { id, number, name, owners:[userId], tokenId, npc, wallpaper, color, contacts:[phoneId], signal } }
//   threads { [a|b]: { key, a, b, msgs:[{ id, from, text, img, ts }] } }
//   speakAs { [userId]: tokenId }
// Ligações (efêmeras, não persistem): room._commsCalls = Map(id → { id, a, b, ua, ub, state, speaker, startedAt })
import { registerEntityKind } from '../../public/js/shared/entities.js';

export const SIGNAL_DEFAULTS = () => ({
  name: 'Zona de sinal', shape: 'box', size: [10, 4, 10],
  radio: 'block', phone: 'block', strength: 0.6, color: '#ff5a7a',
});

const DEFAULT_CONFIG = { proximity: true, range: 30, walls: true, wallStrength: 1, reverb: true, narrator: true, playersCreatePhones: false, playersVoiceFx: false };
// filtros de voz (V5): campos numéricos aceitos e limites
const VOICE_FX_NUM = { pitch: [-12, 12], robot: [0, 1], robotHz: [10, 200], dist: [0, 1], lp: [300, 20000], hp: [20, 2000], echo: [0, 0.85], echoMs: [60, 900], reverb: [0, 1], trem: [0, 1], tremHz: [1, 20], gain: [0.2, 2] };
const MAX_MSGS = 300;
const MAX_TEXT = 1000;
const RING_MS = 30000;

export function register(api) {
  const { handlers, broadcast, send, isGM, requireGM, scheduleSave, newId, applyEntityChanges, ownsEntity, clone } = api;

  // entidade nova: zona de sinal (precisa existir também no cliente — public/js/comms/signal.js)
  registerEntityKind('signal', SIGNAL_DEFAULTS, 'Zona de sinal');

  const C = room => {
    const s = room.state;
    s.comms ||= {};
    s.comms.config = { ...DEFAULT_CONFIG, ...(s.comms.config || {}) };
    s.comms.phones ||= {};
    s.comms.threads ||= {};
    s.comms.speakAs ||= {};
    s.comms.voiceFx ||= {};
    return s.comms;
  };
  const calls = room => (room._commsCalls ||= new Map());
  const timers = room => (room._commsTimers ||= new Map()); // fora do objeto da chamada (que vai em JSON)
  const uid = c => c.user.id;
  const str = (v, n) => String(v ?? '').slice(0, n);
  const threadKey = (a, b) => [a, b].sort().join('|');
  /** Papel de parede: só caminho do servidor ou http(s), sem aspas/parênteses. */
  const cleanUrl = v => { const u = str(v, 600).trim(); return /^(\/|https?:\/\/)[^"'()\\\s<>]+$/.test(u) ? u : null; };

  // ---------------------------------------------------------------- permissões
  /** O cliente pode operar este celular? (dono; mestre opera qualquer um, principalmente os de NPC) */
  const operates = (client, phone) => !!phone && (isGM(client) || (phone.owners || []).includes(uid(client)));
  /** Usuários que "atendem" um celular: donos online, ou os mestres se for de NPC / sem dono. */
  function operatorsOf(room, phone) {
    const owners = (phone.owners || []).filter(id => room.state.users[id]);
    return owners.length && !phone.npc ? owners : null; // null = mestres
  }
  const isOperatorClient = (room, phone, c) => {
    const ops = operatorsOf(room, phone);
    return ops ? ops.includes(uid(c)) : isGM(c);
  };

  /** Visão de um celular para o cliente (contatos só para quem opera). */
  function phoneView(client, p) {
    if (operates(client, p)) return p;
    const { contacts, ...rest } = p;
    return rest;
  }

  function threadsFor(client, room) {
    const cm = C(room);
    const out = {};
    for (const [k, t] of Object.entries(cm.threads)) {
      if (isGM(client) || operates(client, cm.phones[t.a]) || operates(client, cm.phones[t.b])) out[k] = t;
    }
    return out;
  }

  const callsList = room => [...calls(room).values()];
  const broadcastCalls = room => broadcast(room, { t: 'comms.calls', calls: callsList(room) });

  function sendPhone(room, p) {
    broadcast(room, null, c => ({ t: 'comms.phone', phone: phoneView(c, p) }));
  }

  /** Mensagem para quem pode ver a conversa (donos dos dois celulares + mestres). */
  function sendThreadMsg(room, t, payload) {
    const cm = C(room);
    broadcast(room, null, c => (isGM(c) || operates(c, cm.phones[t.a]) || operates(c, cm.phones[t.b]) ? payload : null));
  }

  function uniqueNumber(room) {
    const used = new Set(Object.values(C(room).phones).map(p => p.number));
    for (let i = 0; i < 500; i++) {
      const n = `9${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}`;
      if (!used.has(n)) return n;
    }
    return '9' + Date.now().toString().slice(-8);
  }

  function makePhone(room, data = {}) {
    const id = newId('ph');
    return {
      id, number: str(data.number, 20) || uniqueNumber(room), name: str(data.name, 40) || 'Celular',
      owners: Array.isArray(data.owners) ? data.owners.filter(x => room.state.users[x]).slice(0, 20) : [],
      tokenId: data.tokenId ? str(data.tokenId, 64) : null, npc: !!data.npc,
      wallpaper: data.wallpaper ? cleanUrl(data.wallpaper) : null, color: /^#[0-9a-f]{3,8}$/i.test(String(data.color || '')) ? data.color : '#24324f',
      contacts: [], signal: data.signal !== false, createdAt: Date.now(),
    };
  }

  // ---------------------------------------------------------------- sincronização
  handlers['comms.sync'] = (client, room) => {
    const cm = C(room);
    const phones = {};
    for (const [id, p] of Object.entries(cm.phones)) phones[id] = phoneView(client, p);
    return { config: cm.config, phones, threads: threadsFor(client, room), calls: callsList(room), speakAs: cm.speakAs, voiceFx: cm.voiceFx };
  };

  handlers['comms.config'] = (client, room, msg) => {
    requireGM(client);
    const cm = C(room);
    const ch = msg.changes || {};
    const num = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
    for (const k of ['proximity', 'walls', 'reverb', 'narrator', 'playersCreatePhones', 'playersVoiceFx']) if (k in ch) cm.config[k] = !!ch[k];
    if ('range' in ch) cm.config.range = num(ch.range, 4, 200, 30);
    if ('wallStrength' in ch) cm.config.wallStrength = num(ch.wallStrength, 0, 3, 1);
    scheduleSave(room);
    broadcast(room, { t: 'comms.config', config: cm.config });
    return cm.config;
  };

  // filtro de voz de um usuário (mestre: de todos; jogador: o próprio, se o mestre liberou e não travou)
  handlers['comms.voicefx'] = (client, room, msg) => {
    const cm = C(room);
    const target = String(msg.userId || uid(client));
    if (!room.state.users[target]) throw new Error('Usuário não encontrado');
    if (!isGM(client)) {
      if (target !== uid(client) || !cm.config.playersVoiceFx) throw new Error('Só o mestre muda o filtro de voz.');
      if (cm.voiceFx[target]?.locked) throw new Error('O mestre travou o seu filtro de voz.');
    }
    const f = msg.fx;
    if (f && typeof f === 'object') {
      const fx = { preset: /^[a-z]{1,20}$/.test(String(f.preset || '')) ? f.preset : 'custom' };
      for (const [k, [a, b]] of Object.entries(VOICE_FX_NUM)) if (Number.isFinite(+f[k])) fx[k] = Math.min(b, Math.max(a, +f[k]));
      if (isGM(client) && f.locked) fx.locked = true;
      else if (!isGM(client) && cm.voiceFx[target]?.locked) fx.locked = true;
      cm.voiceFx[target] = fx;
    } else delete cm.voiceFx[target];
    scheduleSave(room);
    broadcast(room, { t: 'comms.voicefx', voiceFx: cm.voiceFx });
    return cm.voiceFx;
  };

  // falar pelo token (mestre: qualquer token; jogador: os próprios) — posiciona a voz desse usuário
  handlers['comms.speakAs'] = (client, room, msg) => {
    const cm = C(room);
    const tokenId = msg.tokenId ? str(msg.tokenId, 64) : null;
    if (tokenId && !isGM(client)) {
      const sc = room.state.scenes[room.state.activeSceneId];
      const e = sc?.entities[tokenId];
      if (!e || !ownsEntity(client, room, e)) throw new Error('Sem permissão');
    }
    if (tokenId) cm.speakAs[uid(client)] = tokenId; else delete cm.speakAs[uid(client)];
    scheduleSave(room);
    broadcast(room, { t: 'comms.speakAs', userId: uid(client), tokenId });
    return { tokenId };
  };

  // ---------------------------------------------------------------- rádio
  // transmissão (apertar para falar): só repassa — cada cliente decide o que ouvir
  handlers['comms.tx'] = (client, room, msg) => {
    const out = {
      t: 'comms.tx', userId: uid(client), cid: client.cid, on: !!msg.on,
      channel: str(msg.channel, 24), device: msg.device && typeof msg.device === 'object' ? { entityId: str(msg.device.entityId, 64), itemId: msg.device.itemId ? str(msg.device.itemId, 64) : null } : null,
      sceneId: str(msg.sceneId, 64), ts: Date.now(),
    };
    broadcast(room, out, null, client);
    return { ok: true };
  };

  /** Canal/ligado/volume de um rádio: item de inventário (itemId) ou objeto no mapa (comms.*). */
  handlers['comms.radio.set'] = (client, room, msg) => {
    const scene = room.state.scenes[msg.sceneId];
    const e = scene?.entities[msg.entityId];
    if (!e) throw new Error('Rádio não encontrado');
    const ch = msg.changes || {};
    const clean = {};
    if ('channel' in ch) clean.channel = str(ch.channel, 24).trim() || '1';
    if ('on' in ch) clean.on = !!ch.on;
    if ('volume' in ch) clean.volume = Math.min(2, Math.max(0, +ch.volume || 0));
    if ('name' in ch) clean.name = str(ch.name, 40);
    if (!Object.keys(clean).length) return { ok: true };
    const gm = isGM(client);
    if (msg.itemId) {
      const items = e.inventory?.items;
      const idx = Array.isArray(items) ? items.findIndex(it => it && it.id === msg.itemId) : -1;
      if (idx < 0 || !['radio', 'phone'].includes(items[idx].kind)) throw new Error('Item não encontrado');
      if (!gm && !ownsEntity(client, room, e) && !nearOwnToken(client, room, scene, e)) throw new Error('Sem permissão');
      const changes = {};
      for (const [k, v] of Object.entries(clean)) changes[`inventory.items.${idx}.data.${k}`] = v;
      if (!items[idx].data || typeof items[idx].data !== 'object') { changes[`inventory.items.${idx}.data`] = { ...clean }; for (const k of Object.keys(clean)) delete changes[`inventory.items.${idx}.data.${k}`]; }
      applyEntityChanges(client, room, msg.sceneId, e, changes);
    } else {
      if (e.kind !== 'prop') throw new Error('Não é um rádio');
      if (!gm && e.hidden) throw new Error('Rádio não encontrado');
      if (!gm && !nearOwnToken(client, room, scene, e)) throw new Error('Chegue mais perto do rádio');
      const changes = {};
      for (const [k, v] of Object.entries(clean)) changes[`comms.${k}`] = v;
      if (!e.comms || typeof e.comms !== 'object') { changes.comms = { ...(e.comms || {}), ...clean }; for (const k of Object.keys(clean)) delete changes[`comms.${k}`]; }
      applyEntityChanges(client, room, msg.sceneId, e, changes);
    }
    return { ok: true };
  };

  /** Algum token do cliente está a até 2,5 m do objeto? */
  function nearOwnToken(client, room, scene, e) {
    const p = e.position || [0, 0, 0];
    return Object.values(scene.entities).some(t => t.kind === 'token' && ownsEntity(client, room, t) &&
      Math.hypot(t.position[0] - p[0], t.position[2] - p[2]) <= 2.5);
  }

  // ---------------------------------------------------------------- celulares
  handlers['comms.phone.save'] = (client, room, msg) => {
    const cm = C(room);
    const data = msg.phone || {};
    const gm = isGM(client);
    let p = data.id ? cm.phones[data.id] : null;
    if (!p) {
      if (!gm && !cm.config.playersCreatePhones) throw new Error('Peça um celular ao mestre');
      p = makePhone(room, gm ? data : { ...data, owners: [uid(client)], npc: false, tokenId: null });
      cm.phones[p.id] = p;
    } else {
      if (!operates(client, p)) throw new Error('Sem permissão');
      // personalização (dono e mestre)
      if ('name' in data) p.name = str(data.name, 40) || p.name;
      if ('wallpaper' in data) p.wallpaper = data.wallpaper ? cleanUrl(data.wallpaper) : null;
      if ('color' in data && /^#[0-9a-f]{3,8}$/i.test(String(data.color || ''))) p.color = data.color;
      if (Array.isArray(data.contacts)) p.contacts = [...new Set(data.contacts.map(x => str(x, 64)).filter(x => cm.phones[x] && x !== p.id))].slice(0, 200);
      if ('labels' in data && data.labels && typeof data.labels === 'object') {
        p.labels = {};
        for (const [k, v] of Object.entries(data.labels)) if (cm.phones[k]) p.labels[k] = str(v, 40);
      }
      // vínculos (só o mestre)
      if (gm) {
        if (Array.isArray(data.owners)) p.owners = data.owners.filter(x => room.state.users[x]).slice(0, 20);
        if ('tokenId' in data) p.tokenId = data.tokenId ? str(data.tokenId, 64) : null;
        if ('npc' in data) p.npc = !!data.npc;
        if ('number' in data && str(data.number, 20).trim()) p.number = str(data.number, 20).trim();
        if ('signal' in data) p.signal = data.signal !== false;
      }
    }
    scheduleSave(room);
    sendPhone(room, p);
    return { id: p.id, number: p.number };
  };

  handlers['comms.phone.delete'] = (client, room, msg) => {
    requireGM(client);
    const cm = C(room);
    if (!cm.phones[msg.id]) return { ok: true };
    delete cm.phones[msg.id];
    for (const [k, t] of Object.entries(cm.threads)) if (t.a === msg.id || t.b === msg.id) delete cm.threads[k];
    for (const p of Object.values(cm.phones)) p.contacts = (p.contacts || []).filter(x => x !== msg.id);
    for (const [id, c] of calls(room)) if (c.a === msg.id || c.b === msg.id) calls(room).delete(id);
    scheduleSave(room);
    broadcast(room, { t: 'comms.phone.deleted', id: msg.id });
    broadcastCalls(room);
    return { ok: true };
  };

  /** Cria (se preciso) o registro de um celular que está como item no inventário de uma entidade. */
  handlers['comms.phone.ensure'] = (client, room, msg) => {
    const cm = C(room);
    const scene = room.state.scenes[msg.sceneId];
    const e = scene?.entities[msg.entityId];
    if (!e) throw new Error('Objeto não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, e)) throw new Error('Sem permissão');
    const items = e.inventory?.items || [];
    const idx = items.findIndex(it => it && it.id === msg.itemId && it.kind === 'phone');
    if (idx < 0) throw new Error('Celular não encontrado no inventário');
    const cur = items[idx].data?.phoneId;
    if (cur && cm.phones[cur]) return { id: cur };
    const owners = e.kind === 'token' ? [...new Set([...(e.ownerIds || []), ...((room.state.actors[e.actorId]?.ownerIds) || [])])] : [];
    const p = makePhone(room, { name: items[idx].name || e.name || 'Celular', owners, tokenId: e.kind === 'token' ? e.id : null, npc: !owners.length });
    cm.phones[p.id] = p;
    applyEntityChanges(client, room, msg.sceneId, e, items[idx].data && typeof items[idx].data === 'object'
      ? { [`inventory.items.${idx}.data.phoneId`]: p.id }
      : { [`inventory.items.${idx}.data`]: { phoneId: p.id } });
    scheduleSave(room);
    sendPhone(room, p);
    return { id: p.id };
  };

  handlers['comms.msg.send'] = (client, room, msg) => {
    const cm = C(room);
    const from = cm.phones[msg.from], to = cm.phones[msg.to];
    if (!from || !to) throw new Error('Número inexistente');
    if (!operates(client, from)) throw new Error('Este celular não é seu');
    if (from.id === to.id) throw new Error('Escolha outro contato');
    const text = str(msg.text, MAX_TEXT).trim();
    const img = msg.img && /^(\/|https?:\/\/)/.test(String(msg.img)) ? str(msg.img, 600) : null;
    if (!text && !img) throw new Error('Mensagem vazia');
    if (msg.noSignal) throw new Error('Sem sinal');
    const key = threadKey(from.id, to.id);
    const t = cm.threads[key] ||= { key, a: [from.id, to.id].sort()[0], b: [from.id, to.id].sort()[1], msgs: [] };
    const m = { id: newId('sm'), from: from.id, text, img, ts: Date.now(), by: uid(client) };
    t.msgs.push(m);
    if (t.msgs.length > MAX_MSGS) t.msgs.splice(0, t.msgs.length - MAX_MSGS);
    // quem recebe ganha o contato automaticamente (para poder responder)
    if (!(to.contacts || []).includes(from.id)) { (to.contacts ||= []).push(from.id); sendPhone(room, to); }
    scheduleSave(room);
    sendThreadMsg(room, t, { t: 'comms.msg', key, a: t.a, b: t.b, msg: m });
    return { id: m.id, key };
  };

  // "O chat fica salvo até algum deles apagar": qualquer um dos lados apaga a conversa (para os dois)
  handlers['comms.thread.delete'] = (client, room, msg) => {
    const cm = C(room);
    const t = cm.threads[msg.key];
    if (!t) return { ok: true };
    if (!isGM(client) && !operates(client, cm.phones[t.a]) && !operates(client, cm.phones[t.b])) throw new Error('Sem permissão');
    if (msg.msgId) {
      const i = t.msgs.findIndex(m => m.id === msg.msgId);
      if (i >= 0) {
        const m = t.msgs[i];
        if (!isGM(client) && !operates(client, cm.phones[m.from])) throw new Error('Só quem enviou pode apagar a mensagem');
        t.msgs.splice(i, 1);
      }
      scheduleSave(room);
      sendThreadMsg(room, t, { t: 'comms.msg.deleted', key: t.key, msgId: msg.msgId });
      return { ok: true };
    }
    const payload = { t: 'comms.thread.deleted', key: t.key, by: uid(client) };
    sendThreadMsg(room, t, payload);
    delete cm.threads[msg.key];
    scheduleSave(room);
    return { ok: true };
  };

  // ---------------------------------------------------------------- ligações
  function endCall(room, id, reason = 'end') {
    const c = calls(room).get(id);
    if (!c) return;
    clearTimeout(timers(room).get(id));
    timers(room).delete(id);
    calls(room).delete(id);
    if (reason === 'missed') {
      const cm = C(room);
      const from = cm.phones[c.a], to = cm.phones[c.b];
      if (from && to) {
        const key = threadKey(from.id, to.id);
        const t = cm.threads[key] ||= { key, a: [from.id, to.id].sort()[0], b: [from.id, to.id].sort()[1], msgs: [] };
        const m = { id: newId('sm'), from: from.id, text: '📞 Chamada perdida', system: true, ts: Date.now() };
        t.msgs.push(m);
        scheduleSave(room);
        sendThreadMsg(room, t, { t: 'comms.msg', key, a: t.a, b: t.b, msg: m });
      }
    }
    broadcast(room, { t: 'comms.call.ended', id, reason });
    broadcastCalls(room);
  }

  handlers['comms.call'] = (client, room, msg) => {
    const cm = C(room);
    const from = cm.phones[msg.from], to = cm.phones[msg.to];
    if (!from || !to) throw new Error('Número inexistente');
    if (!operates(client, from)) throw new Error('Este celular não é seu');
    if (from.id === to.id) throw new Error('Escolha outro contato');
    if (msg.noSignal) throw new Error('Sem sinal');
    for (const c of calls(room).values()) {
      if ([c.a, c.b].includes(to.id)) throw new Error('Linha ocupada');
      if ([c.a, c.b].includes(from.id)) throw new Error('Você já está numa ligação');
    }
    // ninguém para atender? (donos offline e não é NPC)
    const ops = operatorsOf(room, to);
    const online = [...room.clients].some(c => c.user && (ops ? ops.includes(c.user.id) : isGM(c)));
    const id = newId('call');
    const call = { id, a: from.id, b: to.id, ua: uid(client), ub: null, state: 'ringing', speaker: {}, startedAt: Date.now() };
    calls(room).set(id, call);
    timers(room).set(id, setTimeout(() => { const c = calls(room).get(id); if (c && c.state === 'ringing') endCall(room, id, 'missed'); }, online ? RING_MS : 6000));
    broadcastCalls(room);
    return { id, online };
  };

  handlers['comms.call.answer'] = (client, room, msg) => {
    const c = calls(room).get(msg.id);
    if (!c || c.state !== 'ringing') throw new Error('A chamada já terminou');
    const to = C(room).phones[c.b];
    if (!to || !(isOperatorClient(room, to, client) || isGM(client))) throw new Error('Este celular não é seu');
    clearTimeout(timers(room).get(c.id));
    timers(room).delete(c.id);
    c.state = 'active'; c.ub = uid(client); c.answeredAt = Date.now();
    broadcastCalls(room);
    return { ok: true };
  };

  handlers['comms.call.end'] = (client, room, msg) => {
    const c = calls(room).get(msg.id);
    if (!c) return { ok: true };
    const cm = C(room);
    if (!isGM(client) && !operates(client, cm.phones[c.a]) && !operates(client, cm.phones[c.b]) && c.ua !== uid(client) && c.ub !== uid(client)) throw new Error('Sem permissão');
    endCall(room, c.id, msg.reason === 'nosignal' ? 'nosignal' : c.state === 'ringing' && c.ua !== uid(client) ? 'declined' : 'end');
    return { ok: true };
  };

  handlers['comms.call.speaker'] = (client, room, msg) => {
    const c = calls(room).get(msg.id);
    if (!c) throw new Error('Chamada não encontrada');
    const cm = C(room);
    const side = [c.a, c.b].find(pid => operates(client, cm.phones[pid]) && (pid === msg.phoneId || !msg.phoneId));
    if (!side) throw new Error('Sem permissão');
    c.speaker = { ...(c.speaker || {}), [side]: !!msg.on };
    broadcastCalls(room);
    return { ok: true };
  };

  // limpeza leve: chamadas cujos participantes saíram da mesa (verificada a cada sincronização/ligação)
  function sweepCalls(room) {
    const alive = id => !id || [...room.clients].some(k => k.user?.id === id);
    for (const c of [...calls(room).values()]) {
      if (c.state === 'active' && (!alive(c.ua) || !alive(c.ub))) endCall(room, c.id, 'end');
      else if (c.state === 'ringing' && !alive(c.ua)) endCall(room, c.id, 'end');
    }
  }
  for (const name of ['comms.call', 'comms.sync']) {
    const orig = handlers[name];
    handlers[name] = (client, room, msg) => { sweepCalls(room); return orig(client, room, msg); };
  }

  void send; void clone;
}
