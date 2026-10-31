// Rádio (pacote H, pedido 73): aparelho com canal; "apertar para falar" (tecla G ou botão) transmite a
// voz para todos os rádios ligados no mesmo canal, em qualquer distância (com sinal). Janela do rádio:
// escolher aparelho, canal, ligar/desligar, volume, quem está falando no canal e sinal.
import { h, clear, openWindow, isWindowOpen, closeWindow } from '../ui/dom.js';
import { signalAt } from './zones.js';
import { radioClick } from './sounds.js';

export class RadioUI {
  constructor(app, comms) {
    this.app = app;
    this.comms = comms;
    this.dev = comms.devices;
    this.active = null;        // { entityId, itemId } do rádio escolhido
    this.txOn = false;
    this.central = { on: false, channel: '1' }; // mestre: transmitir pela central (sem aparelho)
    const k = app.keys;
    k.register('comms.radio', { label: 'Rádio: apertar para falar (segure)', keys: ['KeyG'], group: 'Comunicação' }); // N = óculos de visão noturna (pacote I)
    k.on('comms.radio', () => { this.startTx(); return true; });
    k.on('comms.radio', () => { this.stopTx(); return true; }, { up: true });
    window.addEventListener('blur', () => this.stopTx());
    comms.state.on('tx', () => this.refresh());
    app.store.on('entity.updated', (sid, e, ch) => { if (ch && Object.keys(ch).some(x => /^(inventory|comms)/.test(x))) this.refresh(); });
  }

  /** Rádio em uso (o escolhido, se ainda for meu; senão o primeiro ligado). */
  current() {
    const mine = this.dev.myRadios();
    const a = this.active && mine.find(r => r.entityId === this.active.entityId && (r.itemId || null) === (this.active.itemId || null));
    return a || mine.find(r => r.on) || mine[0] || null;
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

  async startTx() {
    if (this.txOn) return;
    const st = this.app.store;
    if (st.isSpectator) return;
    const useCentral = st.isGM && this.central.on;
    const R = useCentral ? null : this.current();
    if (!R && !useCentral) { this._warn('📻 Você não tem um rádio (peça ao mestre ou pegue um).'); return; }
    if (R && !R.on) { this._warn('📻 O rádio está desligado.'); return; }
    this.txOn = true;
    if (!(await this._ensureMic())) { this.txOn = false; return; }
    if (!this.txOn) return; // soltou a tecla enquanto o microfone ligava
    const pos = R ? this.dev.posOf(R.entity) : null;
    const q = R ? signalAt(this.app, 'radio', pos) : 1;
    this.app.rtc.holdTransmit('radio', true);
    const channel = R ? R.channel : String(this.central.channel || '1');
    this._tx = { channel, device: R ? { entityId: R.entityId, itemId: R.itemId } : null };
    this.app.socket.request('comms.tx', { on: true, channel, device: this._tx.device, sceneId: st.viewSceneId }).catch(() => {});
    radioClick(this.app, q <= 0 ? 'nosignal' : 'press');
    if (q <= 0) this.app.toast('📵 Sem sinal de rádio aqui.', 'error', 2200);
    document.body.classList.add('comms-tx');
    this.refresh();
  }

  stopTx() {
    if (!this.txOn) return;
    this.txOn = false;
    this.app.rtc.holdTransmit('radio', false);
    this.app.socket.request('comms.tx', { on: false, channel: this._tx?.channel, device: this._tx?.device, sceneId: this.app.store.viewSceneId }).catch(() => {});
    radioClick(this.app, 'release');
    document.body.classList.remove('comms-tx');
    this.refresh();
  }

  _warn(msg) {
    const now = Date.now();
    if (now - (this._lastWarn || 0) < 2500) return;
    this._lastWarn = now;
    this.app.toast(msg, 'info', 2500);
  }

  set(R, changes) {
    return this.app.socket.request('comms.radio.set', { sceneId: this.app.store.viewSceneId, entityId: R.entityId, itemId: R.itemId, changes })
      .catch(e => this.app.toast(e.message, 'error'));
  }

  // ---------------------------------------------------------------- janela
  open(force = false) {
    if (isWindowOpen('comms-radio')) { if (!force) return closeWindow('comms-radio'); return this.refresh(); }
    this.body = h('div.radio-ui');
    openWindow('comms-radio', { title: '📻 Rádio', content: this.body, width: 330, className: 'comms-win', onClose: () => { this.body = null; } });
    this.refresh();
  }

  refresh() {
    this.comms.dock?.refresh();
    const el = this.body;
    if (!el) return;
    clear(el);
    const st = this.app.store;
    const mine = this.dev.myRadios();
    const R = this.current();
    if (R) this.active = { entityId: R.entityId, itemId: R.itemId };
    const listening = [...this.comms.state.tx.entries()].filter(([uid, t]) => mine.some(r => r.on && r.channel === t.channel) || (st.isGM && this.comms.voice?.monitor.has(t.channel)));
    if (!mine.length && !st.isGM) {
      el.append(h('p.empty', 'Você não tem um rádio.'), h('p.hint', 'Rádios ficam no inventário (itens “rádio”) ou no mapa. Peça ao mestre.'));
      return;
    }
    if (mine.length > 1) {
      el.append(h('label.form-row', h('span.form-label', 'Aparelho'), h('select', {
        onchange: e => { const r = mine[+e.target.value]; this.active = { entityId: r.entityId, itemId: r.itemId }; this.refresh(); },
      }, mine.map((r, i) => h('option', { value: i, selected: r === R }, `${r.name}${r.holder ? ' — ' + (r.holder.name || 'token') : r.placed ? ' (no mapa)' : ''} · canal ${r.channel}`)))));
    }
    if (R) {
      const q = signalAt(this.app, 'radio', this.dev.posOf(R.entity));
      const ch = h('input', { type: 'text', value: R.channel, style: { width: '70px', textAlign: 'center', fontWeight: '700' }, onchange: e => this.set(R, { channel: e.target.value }) });
      const step = d => { const n = parseInt(R.channel, 10); if (Number.isFinite(n)) this.set(R, { channel: String(Math.max(1, n + d)) }); };
      el.append(
        h('div.radio-face' + (R.on ? '' : '.off'),
          h('div.radio-lcd',
            h('span.radio-ch', 'CANAL'),
            h('button.mini', { onclick: () => step(-1), title: 'Canal anterior' }, '◀'), ch, h('button.mini', { onclick: () => step(1), title: 'Próximo canal' }, '▶'),
            h('span.sig', bars(q)),
          ),
          h('div.panel-toolbar',
            h('button.mini' + (R.on ? '.primary' : ''), { onclick: () => this.set(R, { on: !R.on }) }, R.on ? '⏻ Ligado' : '⏻ Desligado'),
            h('span.hint', '🔊'),
            h('input', { type: 'range', min: 0, max: 2, step: 0.05, value: R.volume ?? 1, style: { width: '110px' }, onchange: e => this.set(R, { volume: +e.target.value }) }),
          ),
        ),
      );
    }
    if (st.isGM) {
      el.append(h('div.form-section', '📡 Central do mestre'),
        h('label.check-row', h('input', { type: 'checkbox', checked: this.central.on, onchange: e => { this.central.on = e.target.checked; this.refresh(); } }), 'Transmitir pela central (sem aparelho), canal ',
          h('input', { type: 'text', value: this.central.channel, style: { width: '56px' }, onchange: e => { this.central.channel = e.target.value || '1'; } })),
        h('label.form-row', h('span.form-label', 'Escutar canais'), h('input', { type: 'text', placeholder: 'ex.: 1, 3, policia', value: [...(this.comms.voice?.monitor || [])].join(', '), onchange: e => { const m = this.comms.voice.monitor; m.clear(); for (const c of e.target.value.split(',').map(x => x.trim()).filter(Boolean)) m.add(c); } })));
    }
    const ptt = h('button.big.radio-ptt' + (this.txOn ? '.tx' : ''), {
      onpointerdown: ev => { ev.preventDefault(); this.startTx(); },
      onpointerup: () => this.stopTx(), onpointerleave: () => this.stopTx(),
    }, this.txOn ? '🔴 Transmitindo…' : `🎙️ Segure para falar (${this.app.keys.label('comms.radio')})`);
    el.append(ptt,
      h('div.radio-rx', listening.length ? listening.map(([uid, t]) => h('div', `📻 ${this.app.store.userName(uid)} falando no canal ${t.channel}`)) : h('span.hint', 'Ninguém transmitindo no seu canal.')),
      h('p.hint', 'Quem tiver rádio ligado no mesmo canal ouve você de qualquer distância (se houver sinal). Quem estiver perto do rádio dele também ouve, saindo do aparelho.'));
  }
}

export function bars(q) {
  if (q <= 0) return '📵';
  const n = q >= 0.95 ? 4 : q >= 0.6 ? 3 : q >= 0.3 ? 2 : 1;
  return '▂▄▆█'.slice(0, n).padEnd(4, '·');
}
