// Botões flutuantes de comunicação (canto inferior direito da cena): 📻 rádio e 📱 celular, com avisos
// (mensagens não lidas, chamada tocando, transmissão no ar). O microfone fica no 🎙️ da barra de cima (núcleo).
import { h, clear } from '../ui/dom.js';
import { relevant } from './devices.js';

export class CommsDock {
  constructor(app, comms) {
    this.app = app;
    this.comms = comms;
    this.el = h('div.comms-dock');
    document.body.appendChild(this.el);
    this._t = null;
    const st = comms.state;
    for (const ev of ['phones', 'threads', 'calls', 'tx', 'config']) st.on(ev, () => this.refresh());
    app.store.on('load', () => this.refresh());
    app.store.on('view.scene', () => this.refresh());
    app.store.on('entity.created', (sid, e) => { if (relevant(e)) this.refresh(); });
    app.store.on('entity.deleted', (sid, ids, removed) => { if ((removed || []).some(relevant)) this.refresh(); });
    app.store.on('entity.updated', (sid, e, ch) => { if (ch && Object.keys(ch).some(k => /^(inventory|comms)/.test(k))) this.refresh(); });
    app.rtc?.on?.('transmitting', () => this.refresh());
    this.refresh();
  }

  refresh() {
    if (this._t) return; // agrupa rajadas de eventos (~150 ms)
    this._t = setTimeout(() => { this._t = null; this._draw(); }, 150);
  }

  _draw() {
    const app = this.app, st = app.store, c = this.comms;
    if (!st.state || app.isStream) { this.el.style.display = 'none'; return; }
    clear(this.el);
    const radios = c.devices.myRadios();
    const phones = c.state.myPhones();
    const gm = st.isGM;
    const me = st.user.id;
    const rx = [...c.state.tx.entries()].some(([uid, t]) => uid !== me && radios.some(r => r.on && r.channel === t.channel));
    if (radios.length || gm) {
      this.el.append(h('button.comms-btn' + (c.radio?.txOn ? '.tx' : rx ? '.rx' : ''), {
        title: `Rádio (${app.keys.label('comms.radio')} = falar)`, onclick: () => c.radio.open(),
      }, '📻', c.radio?.txOn ? h('b.comms-badge.red', 'TX') : rx ? h('b.comms-badge', '))') : null));
    }
    if (phones.length || gm || c.state.config.playersCreatePhones) {
      let unread = 0;
      for (const p of phones) if (gm ? p.npc || (p.owners || []).includes(me) : true) unread += c.state.unreadOf(p.id);
      const ringing = c.state.calls.some(x => x.state === 'ringing' && phones.some(p => p.id === x.b) && x.ua !== me);
      const inCall = c.state.calls.some(x => x.state === 'active' && (x.ua === me || x.ub === me));
      this.el.append(h('button.comms-btn' + (ringing ? '.ring' : inCall ? '.call' : ''), {
        title: `Celular (${app.keys.label('comms.phone')})`, onclick: () => c.phone.toggle(),
      }, '📱', ringing ? h('b.comms-badge.red', '📞') : unread ? h('b.comms-badge.red', String(unread)) : inCall ? h('b.comms-badge', '●') : null));
    }
    this.el.style.display = this.el.childNodes.length ? '' : 'none';
  }
}
