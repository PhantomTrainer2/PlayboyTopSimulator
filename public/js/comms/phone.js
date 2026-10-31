// Celular (pacote H, pedidos 76 e 77): HUD de celular personalizável (cor ou papel de parede), contatos
// (jogadores e NPCs com celular), mensagens que ficam salvas no servidor até um dos lados apagar, e
// ligações (voz direta com filtro de telefone, viva-voz). O mestre opera os celulares de NPC.
// Sem sinal (zona `signal` ou cena sem sinal) não manda mensagem nem liga; ligação cai se o sinal some.
import { h, clear, openWindow, isWindowOpen, closeWindow, confirm, prompt } from '../ui/dom.js';
import { signalAt } from './zones.js';
import { bars } from './radio.js';
import { ringOnce, ringback, beep, buzz } from './sounds.js';

const COLORS = ['#24324f', '#3b1f4f', '#123d36', '#4a1d1d', '#1c1c1c', '#4d3a12', '#1d3b5c', '#5c1d4a'];
const safeBg = url => (/^(\/|https?:\/\/)[^"'()\\\s]+$/.test(String(url || '')) ? `url("${url}")` : null);

export class PhoneUI {
  constructor(app, comms) {
    this.app = app;
    this.comms = comms;
    this.st = comms.state;
    this.dev = comms.devices;
    this.phoneId = null;
    this.screen = 'home';
    this.peer = null;       // celular do outro lado (conversa)
    this._ringTick = 0;
    app.keys.register('comms.phone', { label: 'Abrir/fechar o celular', keys: ['KeyK'], group: 'Comunicação' });
    app.keys.on('comms.phone', () => { this.toggle(); return true; });
    this.st.on('phones', () => this.render());
    this.st.on('threads', () => this.render());
    this.st.on('msg', m => this._onMsg(m));
    this.st.on('calls', (calls, prev) => this._onCalls(calls, prev));
    this.st.on('call.ended', m => this._onEnded(m));
    this.st.on('thread.deleted', m => { if (this.screen === 'thread' && this._threadKey() === m.key) { this.screen = 'msgs'; this.render(); } });
    setInterval(() => this._loop(), 1250);
  }

  // ---------------------------------------------------------------- dados
  mine() { return this.st.myPhones(); }
  phone() {
    const list = this.mine();
    let p = this.phoneId && this.st.phones[this.phoneId];
    if (!p || !this.st.canOperate(p)) p = list.find(x => (x.owners || []).includes(this.app.store.user.id)) || list.find(x => x.npc) || list[0] || null;
    this.phoneId = p?.id || null;
    return p;
  }
  label(p, other) {
    if (!other) return '???';
    return p?.labels?.[other.id] || other.name || other.number;
  }
  signal(p) {
    if (!p) return 0;
    if (p.signal === false) return 0;
    const pos = this.dev.phonePos(p);
    return pos ? signalAt(this.app, 'phone', pos) : (this.app.store.scene?.comms?.phone === false ? 0 : 1);
  }
  _threadKey() { return this.phoneId && this.peer ? this.st.threadKey(this.phoneId, this.peer) : null; }
  myCall() { const p = this.phone(); return p ? this.st.callOf(p.id) : null; }
  /** Sou eu quem opera este lado da ligação? */
  _isMySide(call, phoneId) {
    const me = this.app.store.user.id;
    if (phoneId === call.a) return call.ua === me;
    if (call.state === 'active') return call.ub === me;
    return this.st.canOperate(this.st.phones[call.b]) && this._operatorOf(this.st.phones[call.b]);
  }
  /** Eu sou quem atende este celular? (dono; NPC/sem dono online → mestre) */
  _operatorOf(p) {
    if (!p) return false;
    const st = this.app.store;
    const owners = (p.owners || []).filter(id => st.state.users[id]);
    if (owners.length && !p.npc) return owners.includes(st.user.id);
    return st.isGM;
  }

  // ---------------------------------------------------------------- janela
  toggle() { if (isWindowOpen('comms-phone')) closeWindow('comms-phone'); else this.open(); }
  open(phoneId = null, screen = null) {
    if (phoneId) this.phoneId = phoneId;
    if (screen) this.screen = screen;
    if (!this.mine().length && !this.app.store.isGM) {
      const can = this.st.config.playersCreatePhones;
      if (!can) return this.app.toast('📱 Você não tem um celular. Peça ao mestre.', 'info');
    }
    this.body = h('div.phone-host');
    openWindow('comms-phone', { title: '📱 Celular', content: this.body, width: 312, className: 'comms-win phone-win', resizable: false, onClose: () => { this.body = null; } });
    this.render();
  }

  render() {
    this.comms.dock?.refresh();
    const host = this.body;
    if (!host) return;
    clear(host);
    const p = this.phone();
    if (!p) {
      host.append(h('div.phone', h('div.phone-screen', h('div.ph-empty', '📱', h('p', 'Sem celular.'),
        this.st.config.playersCreatePhones || this.app.store.isGM ? h('button.primary', { onclick: () => this.st.savePhone({ name: 'Meu celular' }).then(r => { this.phoneId = r.id; this.render(); }).catch(e => this.app.toast(e.message, 'error')) }, 'Criar meu celular') : null))));
      return;
    }
    const bg = safeBg(p.wallpaper);
    const screen = h('div.phone-screen', { style: { background: bg ? `${bg} center/cover, ${p.color || COLORS[0]}` : `linear-gradient(160deg, ${p.color || COLORS[0]}, #07080c)` } });
    const q = this.signal(p);
    const env = this.app.store.scene?.environment;
    const hr = env?.timeOfDay ?? new Date().getHours() + new Date().getMinutes() / 60;
    const clock = `${String(Math.floor(hr) % 24).padStart(2, '0')}:${String(Math.floor((hr % 1) * 60)).padStart(2, '0')}`;
    screen.append(h('div.ph-status', h('span', clock), h('span.ph-op', q <= 0 ? 'Sem serviço' : q < 0.95 ? 'Sinal fraco' : 'VTT Telecom'), h('span', bars(q))));
    const mine = this.mine();
    if (mine.length > 1) {
      screen.append(h('select.ph-select', { onchange: e => { this.phoneId = e.target.value; this.screen = 'home'; this.render(); } },
        mine.map(x => h('option', { value: x.id, selected: x.id === p.id }, `${x.npc ? '🎭 ' : (x.owners || []).includes(this.app.store.user.id) ? '' : '👤 '}${x.name} · ${x.number}`))));
    }
    const call = this.st.callOf(p.id);
    if (call) this._renderCall(screen, p, call);
    else if (this.screen === 'msgs') this._renderMsgs(screen, p);
    else if (this.screen === 'thread' && this.peer && this.st.phones[this.peer]) this._renderThread(screen, p);
    else if (this.screen === 'contacts') this._renderContacts(screen, p);
    else if (this.screen === 'dial') this._renderDial(screen, p);
    else if (this.screen === 'settings') this._renderSettings(screen, p);
    else if (this._extraApp()) this._renderExtra(screen, p, this._extraApp());
    else this._renderHome(screen, p);
    host.append(h('div.phone', screen, h('div.ph-home-btn', { title: 'Início', onclick: () => { this.screen = 'home'; this.render(); } })));
  }

  _bar(title, back = 'home', extra = null) {
    return h('div.ph-bar', h('button.ph-back', { onclick: () => { this.screen = back; this.render(); } }, '‹'), h('span.ph-title', title), extra || h('span'));
  }

  _renderHome(el, p) {
    const unread = this.st.unreadOf(p.id);
    const app = (icon, label, screen, badge = 0) => h('button.ph-app', { onclick: () => { this.screen = screen; this.render(); } }, h('span.ph-icon', icon, badge ? h('b.ph-badge', String(badge)) : null), h('small', label));
    el.append(
      h('div.ph-home',
        h('div.ph-name', p.name), h('div.ph-num', p.number),
        h('div.ph-apps', app('💬', 'Mensagens', 'msgs', unread), app('👥', 'Contatos', 'contacts'), app('⌨️', 'Discar', 'dial'), app('⚙️', 'Ajustes', 'settings'),
          ...(this.app.phoneApps || []).map(a => app(a.icon, a.label, 'x:' + a.id, (() => { try { return a.badge?.(p) || 0; } catch { return 0; } })()))),
      ),
    );
  }

  // apps de outros módulos (V5: app.phoneApps.push({ id, icon, label, badge?(phone), render(el, { app, phone, rerender }) }))
  _extraApp() { return String(this.screen).startsWith('x:') ? (this.app.phoneApps || []).find(a => 'x:' + a.id === this.screen) || null : null; }
  _renderExtra(el, p, a) {
    el.append(this._bar(a.label));
    try { a.render(el, { app: this.app, phone: p, rerender: () => this.render() }); } catch (e) { console.warn('[celular] app', a.id, e); }
  }

  _renderMsgs(el, p) {
    el.append(this._bar('Mensagens'));
    const list = h('div.ph-list');
    const threads = this.st.threadsOf(p.id).map(t => ({ t, other: this.st.phones[t.a === p.id ? t.b : t.a], last: t.msgs[t.msgs.length - 1] }))
      .filter(x => x.other).sort((a, b) => (b.last?.ts || 0) - (a.last?.ts || 0));
    if (!threads.length) list.append(h('div.ph-empty', 'Nenhuma conversa.'));
    for (const { t, other, last } of threads) {
      const n = this.st.unread[t.key] || 0;
      list.append(h('button.ph-row', { onclick: () => { this.peer = other.id; this.screen = 'thread'; this.render(); } },
        h('span.ph-avatar', (this.label(p, other)[0] || '?').toUpperCase()),
        h('span.ph-row-main', h('b', this.label(p, other)), h('small', last ? (last.img && !last.text ? '📷 Foto' : last.text) : '')),
        n ? h('b.ph-badge', String(n)) : null));
    }
    el.append(list, h('div.ph-actions', h('button.mini', { onclick: () => { this.screen = 'contacts'; this.render(); } }, '✉️ Nova mensagem')));
  }

  _renderThread(el, p) {
    const other = this.st.phones[this.peer];
    const key = this.st.threadKey(p.id, other.id);
    this.st.markRead(key);
    const t = this.st.threads[key];
    el.append(this._bar(this.label(p, other), 'msgs', h('span.ph-bar-btns',
      h('button.ph-mini', { title: 'Ligar', onclick: () => this.dial(p, other) }, '📞'),
      t ? h('button.ph-mini', { title: 'Apagar conversa (para os dois)', onclick: async () => { if (await confirm('Apagar a conversa?', 'Ela some para os dois celulares.')) this.st.deleteThread(key).catch(e => this.app.toast(e.message, 'error')); } }, '🗑') : null)));
    const box = h('div.ph-thread');
    for (const m of t?.msgs || []) {
      const mine = m.from === p.id;
      const when = new Date(m.ts);
      box.append(h('div.ph-msg' + (mine ? '.me' : '') + (m.system ? '.sys' : ''),
        m.img ? h('img', { src: m.img, alt: 'foto', onclick: () => window.open(m.img, '_blank') }) : null,
        m.text ? h('span', m.text) : null,
        h('small', `${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`),
        mine && !m.system ? h('button.ph-del', { title: 'Apagar mensagem', onclick: () => this.st.deleteThread(key, m.id).catch(e => this.app.toast(e.message, 'error')) }, '×') : null));
    }
    if (!t?.msgs?.length) box.append(h('div.ph-empty', 'Escreva a primeira mensagem.'));
    const input = h('input.ph-input', { type: 'text', placeholder: 'Mensagem…', maxlength: 1000 });
    const send = async (img = null) => {
      const text = input.value.trim();
      if (!text && !img) return;
      if (this.signal(p) <= 0) { beep(this.app, 'busy'); return this.app.toast('📵 Sem sinal — a mensagem não foi enviada.', 'error'); }
      input.value = '';
      try { await this.st.sendMessage(p.id, other.id, text, img ? { img } : {}); } catch (e) { input.value = text; this.app.toast(e.message, 'error'); }
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send(); } e.stopPropagation(); });
    const photo = async () => {
      const url = await this.app.pickAsset?.('image');
      if (url) send(url);
    };
    el.append(box, h('div.ph-compose', h('button.ph-mini', { title: 'Enviar foto', onclick: photo }, '📷'), input, h('button.ph-send', { onclick: () => send() }, '➤')));
    setTimeout(() => { box.scrollTop = box.scrollHeight; input.focus(); }, 0);
  }

  _renderContacts(el, p) {
    el.append(this._bar('Contatos'));
    const list = h('div.ph-list');
    const contacts = (p.contacts || []).map(id => this.st.phones[id]).filter(Boolean).sort((a, b) => this.label(p, a).localeCompare(this.label(p, b)));
    if (!contacts.length) list.append(h('div.ph-empty', 'Sem contatos. Adicione pelo número.'));
    for (const c of contacts) {
      list.append(h('div.ph-row',
        h('span.ph-avatar', (this.label(p, c)[0] || '?').toUpperCase()),
        h('span.ph-row-main', h('b', this.label(p, c)), h('small', c.number)),
        h('button.ph-mini', { title: 'Mensagem', onclick: () => { this.peer = c.id; this.screen = 'thread'; this.render(); } }, '💬'),
        h('button.ph-mini', { title: 'Ligar', onclick: () => this.dial(p, c) }, '📞'),
        h('button.ph-mini', { title: 'Renomear contato', onclick: async () => { const v = await prompt('Nome do contato', this.label(p, c)); if (v != null) this.st.savePhone({ id: p.id, labels: { ...(p.labels || {}), [c.id]: v } }).catch(e => this.app.toast(e.message, 'error')); } }, '✏️'),
        h('button.ph-mini', { title: 'Remover', onclick: () => this.st.savePhone({ id: p.id, contacts: (p.contacts || []).filter(x => x !== c.id) }).catch(e => this.app.toast(e.message, 'error')) }, '✖')));
    }
    // celulares de jogadores (atalho) — NPCs só pelo número
    const st = this.app.store;
    const players = Object.values(this.st.phones).filter(x => x.id !== p.id && !x.npc && (x.owners || []).some(u => st.state.users[u]?.role === 'player') && !(p.contacts || []).includes(x.id));
    const add = id => this.st.savePhone({ id: p.id, contacts: [...(p.contacts || []), id] }).catch(e => this.app.toast(e.message, 'error'));
    el.append(list, h('div.ph-actions',
      h('button.mini', { onclick: async () => {
        const num = await prompt('Número do celular', '', { placeholder: 'ex.: 91234-5678' });
        if (!num) return;
        const found = this.st.phoneByNumber(num);
        if (!found || found.id === p.id) return this.app.toast('Número inexistente.', 'error');
        add(found.id);
      } }, '➕ Adicionar por número'),
      players.length ? h('select.ph-select', { onchange: e => { if (e.target.value) add(e.target.value); } }, h('option', { value: '' }, '➕ Celular de um jogador…'), players.map(x => h('option', { value: x.id }, `${x.name} (${(x.owners || []).map(u => st.userName(u)).join(', ')})`))) : null));
  }

  _renderDial(el, p) {
    el.append(this._bar('Discar'));
    const input = h('input.ph-dial', { type: 'text', placeholder: 'Número', inputmode: 'tel' });
    input.addEventListener('keydown', e => e.stopPropagation());
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map(k => h('button.ph-key', { onclick: () => { input.value += k; } }, k));
    const target = () => { const f = this.st.phoneByNumber(input.value); if (!f || f.id === p.id) { this.app.toast('Número inexistente.', 'error'); beep(this.app, 'busy'); return null; } return f; };
    el.append(input, h('div.ph-keys', keys), h('div.ph-actions',
      h('button.ph-call', { onclick: () => { const f = target(); if (f) this.dial(p, f); } }, '📞'),
      h('button.mini', { onclick: () => { const f = target(); if (f) { this.peer = f.id; this.screen = 'thread'; this.render(); } } }, '💬 Mensagem'),
      h('button.mini', { onclick: () => { input.value = input.value.slice(0, -1); } }, '⌫')));
  }

  _renderSettings(el, p) {
    el.append(this._bar('Ajustes'));
    const save = ch => this.st.savePhone({ id: p.id, ...ch }).catch(e => this.app.toast(e.message, 'error'));
    const name = h('input', { type: 'text', value: p.name, maxlength: 40, onchange: e => save({ name: e.target.value }) });
    name.addEventListener('keydown', e => e.stopPropagation());
    const url = h('input', { type: 'text', value: p.wallpaper || '', placeholder: 'URL da imagem', onchange: e => save({ wallpaper: e.target.value.trim() || null }) });
    url.addEventListener('keydown', e => e.stopPropagation());
    el.append(h('div.ph-settings',
      h('label', h('span', 'Nome do aparelho'), name),
      h('label', h('span', 'Cor'), h('div.ph-colors', COLORS.map(c => h('button.ph-color' + (p.color === c ? '.on' : ''), { style: { background: c }, onclick: () => save({ color: c }) })),
        h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#24324f', onchange: e => save({ color: e.target.value }) }))),
      h('label', h('span', 'Papel de parede'), url),
      h('div.ph-actions',
        h('button.mini', { onclick: async () => { const u = await this.app.pickAsset?.('image'); if (u) save({ wallpaper: u }); } }, '🖼️ Escolher imagem'),
        p.wallpaper ? h('button.mini', { onclick: () => save({ wallpaper: null }) }, 'Remover') : null),
      h('p.hint', `Número: ${p.number}`)));
  }

  _renderCall(el, p, call) {
    const otherId = call.a === p.id ? call.b : call.a;
    const other = this.st.phones[otherId];
    const incoming = call.b === p.id;
    const name = this.label(p, other);
    const box = h('div.ph-callscreen', h('div.ph-avatar.big', (name[0] || '?').toUpperCase()), h('div.ph-name', name), h('div.ph-num', other?.number || ''));
    if (call.state === 'ringing') {
      box.append(h('div.ph-callstate', incoming ? '📳 Chamando você…' : '📞 Chamando…'));
      box.append(h('div.ph-callbtns',
        incoming && this._operatorOf(p) ? h('button.ph-call', { onclick: () => this.answer(call) }, '📞') : null,
        h('button.ph-hang', { onclick: () => this.st.hangup(call.id).catch(() => {}) }, '📵')));
    } else {
      const secs = Math.max(0, Math.floor((Date.now() - (call.answeredAt || call.startedAt)) / 1000));
      const spk = !!call.speaker?.[p.id];
      box.append(h('div.ph-callstate.timer', { dataset: { since: String(call.answeredAt || Date.now()) } }, `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`),
        h('div.ph-callbtns',
          h('button.ph-mini' + (spk ? '.on' : ''), { title: 'Viva-voz (quem estiver perto ouve)', onclick: () => this.st.speaker(call.id, p.id, !spk).catch(e => this.app.toast(e.message, 'error')) }, spk ? '🔊 Viva-voz' : '🔈 Viva-voz'),
          h('button.ph-hang', { onclick: () => this.st.hangup(call.id).catch(() => {}) }, '📵')));
    }
    el.append(box);
  }

  // ---------------------------------------------------------------- ações
  async dial(p, other) {
    if (this.signal(p) <= 0) { beep(this.app, 'busy'); return this.app.toast('📵 Sem sinal para ligar.', 'error'); }
    try {
      const r = await this.st.call(p.id, other.id);
      if (!r.online) this.app.toast('📞 Ninguém atende esse número agora…', 'info', 3000);
      await this._ensureMic();
      this.render();
    } catch (e) { beep(this.app, 'busy'); this.app.toast(e.message, 'error'); }
  }

  async answer(call) {
    if (!call) return;
    const p = this.st.phones[call.b];
    if (p && this.signal(p) <= 0) return this.app.toast('📵 Sem sinal.', 'error');
    try { await this.st.answer(call.id); await this._ensureMic(); } catch (e) { this.app.toast(e.message, 'error'); }
  }

  async _ensureMic() {
    const rtc = this.app.rtc;
    if (rtc.micEnabled) return true;
    try {
      if (this.app.toggleMic) await this.app.toggleMic(); // botão 🎙️ do núcleo fica em sincronia
      else { await rtc.setMic(true, this.app.settings.micDevice); this.app.attachLocalMic(); }
      return !!rtc.micEnabled;
    } catch (e) { this.app.toast('🎙️ ' + e.message, 'error'); return false; }
  }

  // ---------------------------------------------------------------- eventos
  _myActiveCall() {
    const me = this.app.store.user.id;
    return this.st.calls.find(c => c.state === 'active' && (c.ua === me || c.ub === me)) || null;
  }

  _onCalls(calls) {
    // microfone aberto durante a ligação (mesmo com "apertar para falar")
    this.app.rtc.holdTransmit('phone', !!this._myActiveCall());
    const me = this.app.store.user.id;
    for (const c of calls) {
      if (c.state !== 'ringing' || c._seen) continue;
      const to = this.st.phones[c.b];
      if (to && this._operatorOf(to) && c.ua !== me && !this._announced?.has(c.id)) {
        (this._announced ||= new Set()).add(c.id);
        const from = this.st.phones[c.a];
        this.app.toast(`📞 ${to.name}: ligação de ${this.label(to, from)}`, 'info', 6000);
        this.phoneId = to.id;
        if (!isWindowOpen('comms-phone')) this.open(to.id); else this.render();
        this._loop();
      }
    }
    this.render();
  }

  _onEnded(m) {
    const me = this.app.store.user.id;
    if (this._lastCalls?.some(c => c.id === m.id && (c.ua === me || c.ub === me || this._operatorOf(this.st.phones[c.b])))) {
      beep(this.app, 'end');
      if (m.reason === 'nosignal') this.app.toast('📵 A ligação caiu: sem sinal.', 'error');
      else if (m.reason === 'missed') this.app.toast('📞 Ninguém atendeu.', 'info');
      else if (m.reason === 'declined') this.app.toast('📵 Chamada recusada.', 'info');
    }
  }

  _onMsg(m) {
    const me = this.app.store.user.id;
    if (m.msg.by === me || m.msg.system) return;
    const st = this.app.store;
    // aviso só para quem é dono do celular de destino (mestre: celulares de NPC)
    const dest = [this.st.phones[m.a], this.st.phones[m.b]].find(p => p && p.id !== m.msg.from);
    if (!dest || !this._operatorOf(dest)) return;
    const from = this.st.phones[m.msg.from];
    if (isWindowOpen('comms-phone') && this.screen === 'thread' && this.phoneId === dest.id && this.peer === from?.id) { this.st.markRead(m.key); beep(this.app, 'msg'); return; }
    beep(this.app, 'msg');
    const txt = m.msg.text ? m.msg.text.slice(0, 80) : '📷 Foto';
    this.app.toast(`💬 ${this.label(dest, from)}${st.isGM ? ' → ' + dest.name : ''}: ${txt}`, 'info', 5000);
    // quem está perto ouve o celular vibrar
    const pos = this.dev.phonePos(dest);
    if (pos) this.app.socket.send('fx', { sceneId: st.viewSceneId, fx: { type: 'comms.buzz', position: pos } });
  }

  _loop() {
    this._lastCalls = this.st.calls.slice();
    const me = this.app.store.user.id;
    const L = this.dev.listenerToken();
    const lp = L ? this.dev.posOf(L) : null;
    for (const c of this.st.calls) {
      const to = this.st.phones[c.b];
      if (c.state === 'ringing') {
        if (to && this._operatorOf(to) && c.ua !== me) ringOnce(this.app, null, 0.35);
        else if (c.ua === me) ringback(this.app);
        else if (to && lp) { // toque 3D para quem está perto do celular chamando
          const pp = this.dev.phonePos(to);
          if (pp && Math.hypot(pp[0] - lp[0], pp[2] - lp[2]) < 14) ringOnce(this.app, pp, 0.5);
        }
      } else if (c.state === 'active' && (c.ua === me || c.ub === me)) {
        // a ligação cai se um dos lados perder o sinal
        const mySide = c.ua === me ? this.st.phones[c.a] : this.st.phones[c.b];
        if (mySide && this.signal(mySide) <= 0 && !this._dropping) {
          this._dropping = true;
          this.st.hangup(c.id, 'nosignal').catch(() => {}).finally(() => { this._dropping = false; });
        }
      }
    }
    // cronômetro da ligação
    const t = this.body?.querySelector('.ph-callstate.timer');
    if (t) { const s = Math.max(0, Math.floor((Date.now() - Number(t.dataset.since)) / 1000)); t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  }

  /** fx sincronizado: celular vibrando (ouvido em 3D por quem está perto). */
  playBuzz(fx) { if (fx?.position) buzz(this.app, fx.position); }
}
