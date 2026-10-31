// Espelho local do estado de comunicação (server/mods/comms.js): configuração da voz, celulares,
// conversas, ligações, transmissões de rádio em andamento e "falar pelo token".
import { Emitter } from '../core/events.js';

export const DEFAULT_CONFIG = { proximity: true, range: 30, walls: true, wallStrength: 1, reverb: true, narrator: true, playersCreatePhones: false, playersVoiceFx: false };

export class CommsState extends Emitter {
  constructor(app) {
    super();
    this.app = app;
    this.config = { ...DEFAULT_CONFIG };
    this.phones = {};
    this.threads = {};
    this.calls = [];
    this.speakAs = {};
    this.voiceFx = {};       // userId → filtro de voz ({ preset, ...ajustes, locked })
    this.tx = new Map();     // userId → { channel, device, ts, sceneId }
    this.unread = {};        // chave da conversa → nº de mensagens não lidas
    this.ready = false;
    this._bind();
  }

  get socket() { return this.app.socket; }

  _bind() {
    const s = this.socket;
    s.on('comms.config', m => { this.config = { ...DEFAULT_CONFIG, ...m.config }; this.emit('config'); });
    s.on('comms.voicefx', m => { this.voiceFx = m.voiceFx || {}; this.emit('voicefx'); });
    s.on('comms.phone', m => { this.phones[m.phone.id] = m.phone; this.emit('phones'); });
    s.on('comms.phone.deleted', m => {
      delete this.phones[m.id];
      for (const [k, t] of Object.entries(this.threads)) if (t.a === m.id || t.b === m.id) delete this.threads[k];
      this.emit('phones'); this.emit('threads');
    });
    s.on('comms.msg', m => {
      const t = this.threads[m.key] ||= { key: m.key, a: m.a, b: m.b, msgs: [] };
      if (!t.msgs.some(x => x.id === m.msg.id)) t.msgs.push(m.msg);
      if (t.msgs.length > 300) t.msgs.splice(0, t.msgs.length - 300);
      if (m.msg.by !== this.app.store.user?.id) this.unread[m.key] = (this.unread[m.key] || 0) + 1;
      this.emit('threads');
      this.emit('msg', m);
    });
    s.on('comms.msg.deleted', m => {
      const t = this.threads[m.key];
      if (t) t.msgs = t.msgs.filter(x => x.id !== m.msgId);
      this.emit('threads');
    });
    s.on('comms.thread.deleted', m => { delete this.threads[m.key]; delete this.unread[m.key]; this.emit('threads'); this.emit('thread.deleted', m); });
    s.on('comms.calls', m => { const prev = this.calls; this.calls = m.calls || []; this.emit('calls', this.calls, prev); });
    s.on('comms.call.ended', m => this.emit('call.ended', m));
    s.on('comms.speakAs', m => { if (m.tokenId) this.speakAs[m.userId] = m.tokenId; else delete this.speakAs[m.userId]; this.emit('speakAs'); });
    s.on('comms.tx', m => {
      if (m.on) this.tx.set(m.userId, { channel: m.channel, device: m.device, ts: m.ts, sceneId: m.sceneId, cid: m.cid });
      else this.tx.delete(m.userId);
      this.emit('tx', m);
    });
    // quem saiu da mesa no meio de uma transmissão não fica "no ar"
    this.app.store.on('peer.left', m => {
      for (const [uid, t] of this.tx) if (t.cid === m.cid) { this.tx.delete(uid); this.emit('tx', { userId: uid, on: false }); }
    });
    // reconexão: pede tudo de novo (o servidor não manda isso no welcome)
    s.on('welcome', () => this.sync());
  }

  async sync() {
    try {
      const r = await this.socket.request('comms.sync', {});
      this.config = { ...DEFAULT_CONFIG, ...(r.config || {}) };
      this.phones = r.phones || {};
      this.threads = r.threads || {};
      this.calls = r.calls || [];
      this.speakAs = r.speakAs || {};
      this.voiceFx = r.voiceFx || {};
      this.ready = true;
      this.emit('config'); this.emit('voicefx'); this.emit('phones'); this.emit('threads'); this.emit('calls', this.calls, []); this.emit('speakAs');
      this.emit('ready');
    } catch (e) { console.warn('[comunicação] sync', e?.message || e); }
  }

  setConfig(changes) { return this.socket.request('comms.config', { changes }); }
  setVoiceFx(userId, fx) { return this.socket.request('comms.voicefx', { userId, fx: fx || null }); }

  // ---------------------------------------------------------------- celulares
  /** Celulares que eu opero (dono; mestre: todos). */
  myPhones() {
    const st = this.app.store;
    const me = st.user?.id;
    return Object.values(this.phones).filter(p => st.isGM || (p.owners || []).includes(me))
      .sort((a, b) => ((b.owners || []).includes(me) - (a.owners || []).includes(me)) || String(a.name).localeCompare(String(b.name)));
  }
  canOperate(p) { const st = this.app.store; return !!p && (st.isGM || (p.owners || []).includes(st.user?.id)); }
  phoneByNumber(num) {
    const n = String(num || '').replace(/\D/g, '');
    return Object.values(this.phones).find(p => String(p.number).replace(/\D/g, '') === n) || null;
  }
  threadKey(a, b) { return [a, b].sort().join('|'); }
  thread(a, b) { return this.threads[this.threadKey(a, b)] || null; }
  threadsOf(phoneId) { return Object.values(this.threads).filter(t => t.a === phoneId || t.b === phoneId); }
  unreadOf(phoneId) { let n = 0; for (const t of this.threadsOf(phoneId)) n += this.unread[t.key] || 0; return n; }
  markRead(key) { if (this.unread[key]) { delete this.unread[key]; this.emit('threads'); } }

  savePhone(phone) { return this.socket.request('comms.phone.save', { phone }); }
  deletePhone(id) { return this.socket.request('comms.phone.delete', { id }); }
  sendMessage(from, to, text, extra = {}) { return this.socket.request('comms.msg.send', { from, to, text, ...extra }); }
  deleteThread(key, msgId = null) { return this.socket.request('comms.thread.delete', { key, msgId }); }

  // ---------------------------------------------------------------- ligações
  callOf(phoneId) { return this.calls.find(c => c.a === phoneId || c.b === phoneId) || null; }
  call(from, to, extra = {}) { return this.socket.request('comms.call', { from, to, ...extra }); }
  answer(id) { return this.socket.request('comms.call.answer', { id }); }
  hangup(id, reason) { return this.socket.request('comms.call.end', { id, reason }); }
  speaker(id, phoneId, on) { return this.socket.request('comms.call.speaker', { id, phoneId, on }); }

  speakAsToken(tokenId) { return this.socket.request('comms.speakAs', { tokenId: tokenId || null }); }
}
