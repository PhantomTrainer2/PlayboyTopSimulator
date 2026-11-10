// Espelho local do estado da sala. Aplica mensagens do servidor e emite eventos de mudança.
import { Emitter } from '../core/events.js';
import { applyChanges, deepClone, getPath } from '../core/util.js';

export class Store extends Emitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.state = null;
    this.user = null;
    this.cid = null;
    this.hostCid = null;
    this.peers = new Map(); // cid → { cid, userId }
    this._tokRev = 0; // V7: versão de "quem é dono de qual token" (cache do myTokens)
    this.viewSceneId = null; // cena que ESTE cliente está vendo (mestre pode pré-visualizar outras)
    this._bind();
  }

  get isGM() { return this.user?.role === 'gm'; }
  get isSpectator() { return this.user?.role === 'spectator'; }
  get isAutomationHost() { return this.isGM && this.hostCid === this.cid; }
  get scene() { return this.state?.scenes[this.viewSceneId] || null; }
  get activeScene() { return this.state?.scenes[this.state.activeSceneId] || null; }

  system(id) {
    const s = this.state?.systems || {};
    return s[id] || s[this.state?.settings?.defaultSystem] || Object.values(s)[0] || null;
  }

  actor(id) { return id ? this.state?.actors[id] || null : null; }
  entity(id, sceneId = this.viewSceneId) { return this.state?.scenes[sceneId]?.entities[id] || null; }
  userName(id) { return this.state?.users[id]?.name || '???'; }

  /** Tokens controlados pelo usuário atual (dono direto ou da ficha). */
  ownsEntity(e) {
    if (!e || !this.user) return false;
    if (this.isGM) return true;
    if ((e.ownerIds || []).includes(this.user.id)) return true;
    if (e.kind === 'token' && e.actorId) return (this.actor(e.actorId)?.ownerIds || []).includes(this.user.id);
    return false;
  }
  ownsActor(a) { return !!a && (this.isGM || (a.ownerIds || []).includes(this.user?.id)); }

  /** Personagem principal do jogador (primeira ficha que possui). */
  myActor() {
    if (!this.state) return null;
    return Object.values(this.state.actors).find(a => !a.stub && (a.ownerIds || []).includes(this.user.id)) || null;
  }
  myTokens(sceneId = this.viewSceneId) {
    const sc = this.state?.scenes[sceneId];
    if (!sc) return [];
    // V7 (4): em cache até algum token/ficha/usuário mudar — era chamado várias vezes por quadro (barra de armas,
    // ouvinte, raio-X, andares…) varrendo a cena inteira (~3 mil entidades numa cidade)
    const c = this._myTokC;
    if (c && c.sc === sc && c.rev === this._tokRev && c.uid === this.user?.id) return c.list.slice();
    const list = Object.values(sc.entities).filter(e => e.kind === 'token' && !this.isGMOnlyOwner(e) && this.ownsEntityStrict(e));
    this._myTokC = { sc, rev: this._tokRev, uid: this.user?.id, list };
    return list.slice();
  }
  ownsEntityStrict(e) {
    if ((e.ownerIds || []).includes(this.user.id)) return true;
    if (e.kind === 'token' && e.actorId) return (this.actor(e.actorId)?.ownerIds || []).includes(this.user.id);
    return false;
  }
  isGMOnlyOwner() { return false; }

  load(welcome) {
    this._tokRev++;
    this.state = welcome.state;
    this.user = welcome.user;
    this.cid = welcome.cid;
    this.hostCid = welcome.hostCid;
    this.peers = new Map((welcome.peers || []).map(p => [p.cid, p]));
    if (!this.viewSceneId && this.isGM) {
      // F5: o mestre volta para a cena que estava editando (não necessariamente a ativa)
      let saved = null;
      try { saved = localStorage.getItem('vtt:view:' + this.state.id); } catch { }
      if (saved && this.state.scenes[saved]) this.viewSceneId = saved;
    }
    if (!this.viewSceneId || !this.state.scenes[this.viewSceneId] || !this.isGM) this.viewSceneId = this.state.activeSceneId;
    this.emit('load', this.state);
  }

  _bind() {
    const s = this.socket;
    const on = (t, fn) => s.on(t, msg => { if (this.state) fn(msg); });

    s.on('welcome', w => this.load(w));

    on('entity.created', m => {
      const sc = this.state.scenes[m.sceneId];
      if (!sc) return;
      sc.entities[m.entity.id] = m.entity;
      if (m.entity.kind === 'token') this._tokRev++;
      this.emit('entity.created', m.sceneId, m.entity, m);
    });
    on('entity.updated', m => {
      const e = this.state.scenes[m.sceneId]?.entities[m.id];
      if (!e) return;
      const before = m.moved ? { position: m.from } : null;
      if (m.changes && !m.moved) for (const k in m.changes) if (/^(ownerIds|actorId|kind)\b/.test(k)) { this._tokRev++; break; }
      applyChanges(e, m.changes);
      this.emit('entity.updated', m.sceneId, e, m.changes, m, before);
    });
    on('entity.deleted', m => {
      const sc = this.state.scenes[m.sceneId];
      if (!sc) return;
      const removed = [];
      for (const id of m.ids) { if (sc.entities[id]) removed.push(sc.entities[id]); delete sc.entities[id]; }
      this._tokRev++;
      this.emit('entity.deleted', m.sceneId, m.ids, removed);
    });
    on('drag', m => this.emit('drag', m));

    on('scene.created', m => { this.state.scenes[m.scene.id] = m.scene; this.emit('scenes'); });
    on('scene.updated', m => {
      const sc = this.state.scenes[m.id];
      if (!sc) return;
      applyChanges(sc, m.changes);
      this.emit('scene.updated', m.id, m.changes);
      this.emit('scenes');
    });
    on('scene.deleted', m => {
      delete this.state.scenes[m.id];
      if (this.viewSceneId === m.id) this.viewScene(this.state.activeSceneId);
      this.emit('scenes');
    });
    on('scene.activated', m => {
      this._tokRev++;
      if (m.scene) this.state.scenes[m.sceneId] = m.scene;
      // jogadores só mantêm a cena ativa
      if (!this.isGM) for (const id of Object.keys(this.state.scenes)) if (id !== m.sceneId) delete this.state.scenes[id];
      this.state.activeSceneId = m.sceneId;
      this.emit('scenes');
      if (!this.isGM || this.viewSceneId === m.sceneId || this.followActive) this.viewScene(m.sceneId);
    });

    on('actor.created', m => { this._tokRev++; this.state.actors[m.actor.id] = m.actor; this.emit('actors'); this.emit('actor.created', m.actor, m); });
    on('actor.updated', m => {
      const a = this.state.actors[m.id];
      if (!a) return;
      if (!m.changes || Object.keys(m.changes).some(k => /^ownerIds/.test(k))) this._tokRev++;
      applyChanges(a, m.changes);
      this.emit('actor.updated', a, m.changes);
      if (Object.keys(m.changes).some(k => /^(name|img|ownerIds|folder|visibility)/.test(k))) this.emit('actors');
    });
    on('actor.replaced', m => { this._tokRev++; this.state.actors[m.actor.id] = m.actor; this.emit('actor.updated', m.actor, null); this.emit('actors'); });
    on('actor.deleted', m => { this._tokRev++; delete this.state.actors[m.id]; this.emit('actor.deleted', m.id); this.emit('actors'); });

    on('chat.message', m => {
      this.state.chat.push(m.message);
      if (this.state.chat.length > 500) this.state.chat.shift();
      this.emit('chat.message', m.message, m.anim);
    });
    on('chat.deleted', m => { this.state.chat = this.state.chat.filter(x => x.id !== m.id); this.emit('chat.deleted', m.id); });
    on('chat.cleared', () => { this.state.chat = []; this.emit('chat.cleared'); });
    on('chat.updated', m => {
      const msg = this.state.chat.find(x => x.id === m.id);
      if (msg) applyChanges(msg, m.changes);
      this.emit('chat.updated', m.id, msg);
    });

    on('combat', m => { const prev = this.state.combat; this.state.combat = m.combat; this.emit('combat', m.combat, prev, m); });
    on('audio', m => { this.state.audio = m.audio; this.emit('audio', m.audio); });

    on('macro.saved', m => { this.state.macros[m.macro.id] = m.macro; this.emit('macros'); });
    on('macro.deleted', m => { delete this.state.macros[m.id]; this.emit('macros'); });
    on('script.saved', m => { this.state.scripts[m.script.id] = m.script; this.emit('scripts'); });
    on('script.deleted', m => { delete this.state.scripts[m.id]; this.emit('scripts'); });
    on('system.saved', m => { this.state.systems[m.system.id] = m.system; this.emit('systems'); });
    on('system.deleted', m => { delete this.state.systems[m.id]; this.emit('systems'); });

    on('user.joined', m => { this.state.users[m.user.id] = m.user; this.emit('users'); });
    on('user.updated', m => {
      const u = this.state.users[m.id];
      if (u) applyChanges(u, m.changes);
      if (m.id === this.user.id) applyChanges(this.user, m.changes);
      this.emit('users');
      this.emit('user.updated', m.id, m.changes);
    });
    on('peer.joined', m => { this.peers.set(m.cid, m); this.emit('peer.joined', m); });
    on('peer.left', m => { this.peers.delete(m.cid); this.emit('peer.left', m); });
    on('host', m => { this.hostCid = m.cid; this.emit('host', m.cid); });

    on('room.updated', m => { this.state.name = m.name; this.state.settings = m.settings; this.emit('room'); });
    on('director', m => { this.state.director = m.director; this.emit('director'); });
    on('room.saved', m => { this.savedAt = m.at; this.emit('saved', m.at); });
    on('fog.reset', m => { this.state.fogResetAt[m.sceneId] = m.at; this.emit('fog.reset', m.sceneId, m.at); });

    on('lib.saved', m => { (this.state.library ||= {})[m.collection] ||= {}; this.state.library[m.collection][m.item.id] = m.item; this.emit('library', m.collection, m.item); });
    on('lib.deleted', m => { delete this.state.library?.[m.collection]?.[m.id]; this.emit('library', m.collection, null); });
    on('asset.added', m => { this.state.assets.push(m.asset); this.emit('assets'); });
    on('asset.updated', m => { const a = this.state.assets.find(x => x.id === m.id); if (a) applyChanges(a, m.changes); this.emit('assets'); });
    on('asset.deleted', m => { this.state.assets = this.state.assets.filter(x => x.id !== m.id); this.emit('assets'); });

    on('resync', m => {
      this.load({ state: m.state, user: m.user, cid: this.cid, hostCid: this.hostCid, peers: [...this.peers.values()] });
    });

    // efêmeros repassados
    for (const t of ['ping', 'ruler', 'cursor', 'fx', 'interact', 'director.play', 'rtc.signal', 'asset.pushed']) on(t, m => this.emit(t, m));
  }

  viewScene(id) {
    if (!this.state.scenes[id]) return;
    this.viewSceneId = id;
    try { if (this.isGM) localStorage.setItem('vtt:view:' + this.state.id, id); } catch { }
    this.emit('view.scene', id);
  }

  // ---------------- histórico (Ctrl+Z / Ctrl+Y): só as ações deste usuário sobre entidades
  _hist() { return (this._history ||= { undo: [], redo: [], busy: false }); }
  _record(entry) {
    const H = this._hist();
    if (H.busy) return;
    H.redo.length = 0;
    const now = Date.now();
    const last = H.undo[H.undo.length - 1];
    // edições seguidas no mesmo objeto (gizmo, sliders do inspetor) viram um passo só
    if (entry.type === 'update' && last?.type === 'update' && last.sceneId === entry.sceneId && now - last.t < 1500 &&
      entry.prev.length === last.prev.length && entry.prev.every(p => last.prev.some(q => q.id === p.id))) {
      for (const p of entry.prev) {
        const q = last.prev.find(x => x.id === p.id);
        for (const [k, v] of Object.entries(p.changes)) if (!(k in q.changes)) q.changes[k] = v;
      }
      last.t = now;
      return;
    }
    H.undo.push({ ...entry, t: now });
    if (H.undo.length > 100) H.undo.shift();
    this.emit('history');
  }
  _prevOf(id, changes, sceneId) {
    const e = this.entity(id, sceneId);
    if (!e) return null;
    const out = {};
    for (const k of Object.keys(changes)) { const v = getPath(e, k); out[k] = v === undefined ? null : deepClone(v); }
    return { id, changes: out };
  }
  get canUndo() { return this._hist().undo.length > 0; }
  get canRedo() { return this._hist().redo.length > 0; }

  /** Desfaz a última ação; retorna a descrição (ou null). */
  async undo() { return this._step('undo', 'redo'); }
  async redo() { return this._step('redo', 'undo'); }
  async _step(from, to) {
    const H = this._hist();
    const entry = H[from].pop();
    if (!entry) return null;
    H.busy = true;
    try {
      const sc = entry.sceneId;
      if (entry.type === 'create') {
        const alive = entry.ids.filter(id => this.entity(id, sc));
        const snaps = alive.map(id => deepClone(this.entity(id, sc)));
        if (alive.length) await this.socket.request('entity.delete', { sceneId: sc, ids: alive });
        H[to].push({ type: 'delete', sceneId: sc, entities: snaps, t: Date.now() });
        return `${alive.length} objeto(s) removido(s)`;
      }
      if (entry.type === 'delete') {
        const ents = entry.entities.filter(e => !this.entity(e.id, sc));
        if (ents.length) await this.socket.request('entity.create', { sceneId: sc, entities: ents });
        H[to].push({ type: 'create', sceneId: sc, ids: ents.map(e => e.id), t: Date.now() });
        return `${ents.length} objeto(s) restaurado(s)`;
      }
      if (entry.type === 'update') {
        const valid = entry.prev.filter(p => this.entity(p.id, sc));
        const now = valid.map(p => this._prevOf(p.id, p.changes, sc)).filter(Boolean);
        if (valid.length) await this.socket.request('entity.update', { sceneId: sc, updates: valid.map(p => ({ id: p.id, changes: p.changes })) });
        H[to].push({ type: 'update', sceneId: sc, prev: now, t: 0 });
        return `alteração desfeita em ${valid.length} objeto(s)`;
      }
    } finally {
      H.busy = false;
      this.emit('history');
    }
    return null;
  }

  // ---------------- atalhos de escrita (o servidor confirma e difunde)
  createEntity(entity, sceneId = this.viewSceneId) {
    return this.socket.request('entity.create', { sceneId, entity }).then(r => { if (r?.ids?.length) this._record({ type: 'create', sceneId, ids: r.ids }); return r; });
  }
  createEntities(entities, sceneId = this.viewSceneId) {
    return this.socket.request('entity.create', { sceneId, entities }).then(r => { if (r?.ids?.length) this._record({ type: 'create', sceneId, ids: r.ids }); return r; });
  }
  /** Biblioteca da mesa (armas, prefabs, personagens): coleção → itens. */
  library(collection) { return this.state?.library?.[collection] || {}; }
  saveLibrary(collection, item) { return this.socket.request('lib.save', { collection, item }); }
  deleteLibrary(collection, id) { return this.socket.request('lib.delete', { collection, id }); }
  updateEntity(id, changes, sceneId = this.viewSceneId) {
    const prev = this._prevOf(id, changes, sceneId);
    return this.socket.request('entity.update', { sceneId, id, changes }).then(r => { if (prev) this._record({ type: 'update', sceneId, prev: [prev] }); return r; });
  }
  updateEntities(updates, sceneId = this.viewSceneId) {
    const prev = updates.map(u => this._prevOf(u.id, u.changes, sceneId)).filter(Boolean);
    return this.socket.request('entity.update', { sceneId, updates }).then(r => { if (prev.length) this._record({ type: 'update', sceneId, prev }); return r; });
  }
  deleteEntities(ids, sceneId = this.viewSceneId) {
    const snaps = ids.map(id => this.entity(id, sceneId)).filter(Boolean).map(deepClone);
    return this.socket.request('entity.delete', { sceneId, ids }).then(r => { if (snaps.length) this._record({ type: 'delete', sceneId, entities: snaps }); return r; });
  }
  moveToken(id, position, facing, sceneId = this.viewSceneId) {
    const prev = this._prevOf(id, { position, facing }, sceneId);
    return this.socket.request('token.move', { sceneId, id, position, facing }).then(r => { if (prev) this._record({ type: 'update', sceneId, prev: [prev] }); return r; });
  }
  updateScene(id, changes) { return this.socket.request('scene.update', { id, changes }); }
  updateActor(id, changes) { return this.socket.request('actor.update', { id, changes }); }
  interact(entityId, action = 'toggle', value, sceneId = this.viewSceneId) { return this.socket.request('interact', { sceneId, entityId, action, value }); }

  snapshotEntity(id) { return deepClone(this.entity(id)); }
}
