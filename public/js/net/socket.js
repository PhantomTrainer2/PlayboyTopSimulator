// Cliente WebSocket com reconexão automática e requisições com confirmação (ack).
import { Emitter } from '../core/events.js';

export class Socket extends Emitter {
  constructor() {
    super();
    this.ws = null;
    this.rid = 1;
    this.pending = new Map();
    this.helloMsg = null;
    this.connected = false;
    this.closedByUser = false;
    this.retry = 0;
    this.serverOffset = 0; // serverTime - Date.now()
  }

  get url() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}/ws`;
  }

  /** Conecta e envia hello; resolve com a mensagem welcome. */
  connect(hello) {
    this.helloMsg = hello;
    this.closedByUser = false;
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', ...this.helloMsg }));
      ws.onmessage = ev => {
        // quadros binários: voz pelo relé do servidor (net/voiceRelay.js)
        if (typeof ev.data !== 'string') { this.emit('binary', ev.data); return; }
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.t === 'welcome') {
          this.connected = true;
          this.retry = 0;
          this.serverOffset = msg.serverTime - Date.now();
          if (!settled) { settled = true; resolve(msg); }
          else this.emit('welcome', msg);
          this.emit('connected');
          return;
        }
        if (msg.t === 'error' && !this.connected && !settled) {
          settled = true;
          reject(new Error(msg.error));
          this.closedByUser = true;
          ws.close();
          return;
        }
        if (msg.t === 'ack') {
          const p = this.pending.get(msg.rid);
          if (p) {
            this.pending.delete(msg.rid);
            clearTimeout(p.timer);
            msg.ok ? p.resolve(msg.data) : p.reject(new Error(msg.error || 'Erro'));
          }
          return;
        }
        this.emit(msg.t, msg);
        this.emit('message', msg);
      };
      ws.onclose = ev => {
        const was = this.connected;
        this.connected = false;
        for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('Conexão perdida')); }
        this.pending.clear();
        if (!settled) { settled = true; reject(new Error(ev.reason || 'Não foi possível conectar ao servidor')); return; }
        if (was) this.emit('disconnected', ev);
        if (!this.closedByUser && ev.code !== 4000 && ev.code !== 4001) this._scheduleReconnect();
        else if (ev.code === 4001 || ev.code === 4000) this.emit('kicked', ev.reason);
      };
      ws.onerror = () => { /* onclose cuida */ };
    });
  }

  _scheduleReconnect() {
    const delay = Math.min(10000, 500 * 2 ** this.retry++);
    this.emit('reconnecting', delay);
    setTimeout(() => {
      if (this.closedByUser) return;
      this.connect(this.helloMsg).then(w => this.emit('welcome', w)).catch(err => {
        if (this.closedByUser) this.emit('kicked', err.message); // ex.: sessão expirada → precisa entrar de novo
        else this._scheduleReconnect();
      });
    }, delay);
  }

  /** Envia sem esperar resposta. */
  /** Envia um quadro binário (relé de voz). Descarta se a fila de saída estiver cheia (rede lenta). */
  sendBinary(buf) {
    const ws = this.ws;
    if (ws?.readyState !== 1 || ws.bufferedAmount > 256 * 1024) return false;
    ws.send(buf);
    return true;
  }

  send(t, payload = {}) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t, ...payload }));
  }

  /** Envia e aguarda o ack do servidor. */
  request(t, payload = {}, timeout = 15000) {
    return new Promise((resolve, reject) => {
      if (this.ws?.readyState !== 1) return reject(new Error('Sem conexão com o servidor'));
      const rid = this.rid++;
      const wait = { resolve, reject, timer: 0 };
      // V9: com a tela presa (mapa novo compilando shaders) o prazo vence com a resposta já na fila do navegador: antes de desistir, dá 1,5 s
      // para ela ser lida (senão "Tempo esgotado" com o mapa pela metade)
      wait.timer = setTimeout(() => { wait.timer = setTimeout(() => { this.pending.delete(rid); reject(new Error('Tempo esgotado')); }, 1500); }, timeout);
      this.pending.set(rid, wait);
      this.ws.send(JSON.stringify({ t, rid, ...payload }));
    });
  }

  serverNow() { return Date.now() + this.serverOffset; }

  close() {
    this.closedByUser = true;
    this.ws?.close();
  }
}
