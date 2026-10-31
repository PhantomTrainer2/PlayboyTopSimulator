// Aparelhos na cena (pacote H): rádios (itens `kind:'radio'` em inventários — pacote I — ou objetos
// `comms:radio` no mapa) e celulares (registro do servidor; posição = token vinculado, item no
// inventário ou dono). Também resolve "qual token é a voz de cada usuário".
import { isRadioProp, isPhoneProp } from './primitives.js';

/** Entidade que mexe na lista de aparelhos/tokens? */
export const relevant = e => !!e && (e.kind === 'token' || !!e.inventory || isRadioProp(e) || isPhoneProp(e));

const HEAD = 1.45; // altura da boca/ouvido acima da base do token (m)

export class Devices {
  constructor(app) {
    this.app = app;
    this._radios = null;
    this._phoneHolders = null;
    this._tokensByUser = null;
    const st = app.store;
    const dirty = () => { this._radios = null; this._phoneHolders = null; this._tokensByUser = null; };
    // só o que importa (tokens, inventários, rádios/celulares no mapa) — gerar um mapa cria centenas
    // de entidades e isso não pode varrer a cena a cada uma
    st.on('entity.created', (sid, e) => { if (relevant(e)) dirty(); });
    st.on('entity.deleted', (sid, ids, removed) => { if ((removed || []).some(relevant)) dirty(); });
    st.on('entity.updated', (sid, e, changes) => {
      if (!changes) { if (relevant(e)) dirty(); return; }
      for (const k of Object.keys(changes)) if (/^(inventory|comms|ownerIds|actorId|primitive)/.test(k)) return dirty();
    });
    st.on('view.scene', dirty);
    st.on('load', dirty);
    st.on('actors', dirty);
    st.on('scenes', dirty);
  }

  get scene() { return this.app.store.scene; }

  /** Posição "da boca" de uma entidade (token: altura da cabeça; usa a posição exibida, suave). */
  posOf(e, out = null) {
    if (!e) return null;
    const v = this.app.scenes.view(e.id);
    const p = v?.displayPos || null;
    const r = out || [0, 0, 0];
    if (p) { r[0] = p.x; r[1] = p.y; r[2] = p.z; } else { r[0] = e.position[0]; r[1] = e.position[1]; r[2] = e.position[2]; }
    r[1] += e.kind === 'token' ? HEAD : 0.4;
    return r;
  }

  // ---------------------------------------------------------------- tokens por usuário
  _owners(e) {
    const st = this.app.store;
    return [...(e.ownerIds || []), ...(st.actor(e.actorId)?.ownerIds || [])];
  }
  tokensOf(userId) {
    if (!this._tokensByUser) {
      const m = new Map();
      for (const e of Object.values(this.scene?.entities || {})) {
        if (e.kind !== 'token') continue;
        for (const u of new Set(this._owners(e))) { if (!m.has(u)) m.set(u, []); m.get(u).push(e); }
      }
      for (const list of m.values()) list.sort((a, b) => (a.id < b.id ? -1 : 1));
      this._tokensByUser = m;
    }
    return this._tokensByUser.get(userId) || [];
  }

  /** Token cuja posição dá voz a um usuário (falar como NPC → speakAs; senão o 1º token dele). */
  voiceToken(userId) {
    const sc = this.scene;
    const as = this.app.comms?.state?.speakAs?.[userId];
    if (as && sc?.entities[as]) return sc.entities[as];
    const u = this.app.store.state?.users?.[userId];
    if (u?.role === 'gm') return null; // mestre sem "falar pelo token" = narrador
    return this.tokensOf(userId)[0] || null;
  }

  /** Token de onde EU escuto: o que a câmera segue, o selecionado (meu) ou o primeiro meu. */
  listenerToken() {
    const app = this.app, st = app.store;
    const sc = this.scene;
    if (st.isGM) {
      const id = app.comms?.gmListenToken;
      if (id && sc?.entities[id]) return sc.entities[id];
      const as = app.comms?.state?.speakAs?.[st.user.id];
      if (as && sc?.entities[as] && app.comms?.gmListenAsSpeak !== false) return sc.entities[as];
      return null;
    }
    const f = app.cameras?.followTarget?.e;
    if (f && sc?.entities[f.id] && st.ownsEntityStrict?.(f)) return sc.entities[f.id];
    const sel = app.interaction?.selectedEntities?.().find(e => e.kind === 'token' && st.ownsEntityStrict?.(e));
    if (sel) return sel;
    return this.tokensOf(st.user.id)[0] || null;
  }

  // ---------------------------------------------------------------- rádios
  /** Lista de rádios na cena: { key, entityId, itemId, name, channel, on, volume, holder (token|null), entity }. */
  radios() {
    if (this._radios) return this._radios;
    const out = [];
    for (const e of Object.values(this.scene?.entities || {})) {
      const items = e.inventory?.items;
      if (Array.isArray(items)) {
        for (const it of items) {
          if (!it || it.kind !== 'radio') continue;
          const d = it.data || {};
          out.push({ key: e.id + ':' + it.id, entityId: e.id, itemId: it.id, name: d.name || it.name || 'Rádio', channel: String(d.channel ?? '1'), on: d.on !== false, volume: d.volume ?? 1, holder: e.kind === 'token' ? e : null, entity: e, item: it });
        }
      }
      if (isRadioProp(e)) {
        const d = e.comms || {};
        out.push({ key: e.id + ':', entityId: e.id, itemId: null, name: d.name || e.name || 'Rádio', channel: String(d.channel ?? '1'), on: d.on !== false, volume: d.volume ?? 1, holder: null, entity: e, item: null, placed: true });
      }
    }
    this._radios = out;
    return out;
  }
  radioByRef(ref) {
    if (!ref) return null;
    return this.radios().find(r => r.entityId === ref.entityId && (r.itemId || null) === (ref.itemId || null)) || null;
  }

  /** Rádios que EU posso usar: nos meus tokens; objetos a até 2,5 m do meu token; mestre: todos. */
  myRadios() {
    const st = this.app.store;
    const me = this.listenerToken();
    const mine = this.radios().filter(r => {
      if (r.holder) return st.isGM || st.ownsEntityStrict?.(r.holder) || this._owners(r.holder).includes(st.user.id);
      if (st.isGM) return true;
      if (!me) return false;
      const p = r.entity.position, q = me.position;
      return Math.hypot(p[0] - q[0], p[2] - q[2]) <= 2.5;
    });
    if (!st.isGM || !me) return mine;
    // mestre "falando pelo token": rádios desse token primeiro
    return mine.sort((a, b) => (b.holder?.id === me.id) - (a.holder?.id === me.id));
  }

  // ---------------------------------------------------------------- celulares
  _holders() {
    if (this._phoneHolders) return this._phoneHolders;
    const m = new Map();
    for (const e of Object.values(this.scene?.entities || {})) {
      for (const it of e.inventory?.items || []) if (it?.kind === 'phone' && it.data?.phoneId) m.set(it.data.phoneId, e);
      if (e.kind === 'prop' && e.comms?.phoneId) m.set(e.comms.phoneId, e);
    }
    this._phoneHolders = m;
    return m;
  }
  /** Entidade onde o celular está (token vinculado, quem tem o item, objeto no mapa ou token do dono). */
  phoneHolder(phone) {
    if (!phone) return null;
    const sc = this.scene;
    if (phone.tokenId && sc?.entities[phone.tokenId]) return sc.entities[phone.tokenId];
    const h = this._holders().get(phone.id);
    if (h) return h;
    for (const u of phone.owners || []) { const t = this.tokensOf(u)[0]; if (t) return t; }
    return null;
  }
  phonePos(phone, out = null) { return this.posOf(this.phoneHolder(phone), out); }
}
