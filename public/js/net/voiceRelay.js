// Relé de voz pelo servidor (V5). A voz normal é P2P (WebRTC, net/rtc.js), mas pela internet muitas redes
// (NAT simétrico, 4G, redes de faculdade/empresa) não deixam a conexão direta fechar — e sem servidor TURN
// ninguém se escuta, embora o resto do jogo (WebSocket) funcione. Aqui, quem ouve detecta o par sem P2P e
// pede a voz dele pelo servidor; quem fala manda quadros de 40 ms (µ-law 16 kHz, só enquanto fala).
// A voz recebida entra no mesmo VoiceGraph da voz P2P (proximidade, paredes, rádio, telefone, volume).
//   app.settings.voiceRoute: 'auto' (P2P e relé se falhar) · 'server' (sempre relé) · 'p2p' (nunca relé)
import { loadVoiceWorklets } from '../comms/voiceChanger.js';

const VAD_ON = 0.0055;   // RMS que abre a transmissão (~ -45 dBFS)
const HANG_MS = 450;     // continua mandando um pouco depois de parar de falar (não corta finais de palavra)
const P2P_GRACE = 6000;  // tempo para a conexão P2P fechar antes de cair para o relé
const P2P_DROP = 4000;   // P2P que caiu: espera isso antes de usar o relé

const MU = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const u = ~i & 0xff, sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f;
  const s = (((man << 3) + 132) << exp) - 132;
  MU[i] = (sign ? -s : s) / 32768;
}

export class VoiceRelay {
  constructor(app) {
    this.app = app;
    this.want = new Set();   // cids cuja voz eu recebo pelo servidor
    this._wantKey = null;
    this.need = false;       // alguém quer a minha voz pelo servidor
    this.cap = null;
    this.players = new Map(); // cid → { node, gain, userId, last, level }
    this.stats = { sent: 0, recv: 0 };
    this._wlOk = false;
    const s = app.socket;
    s.on('voice.relay.need', m => { this.need = !!m.need; this.needTo = m.to || []; this._syncCapture(); });
    s.on('binary', buf => this._onBinary(buf));
    s.on('welcome', () => { this._wantKey = null; this.need = false; this._syncCapture(); this._evaluate(); });
    app.rtc?.on('mic', () => this._syncCapture());
    app.store.on('peer.left', p => this._dropPlayer(p.cid));
    this._timer = setInterval(() => this._evaluate(), 1000);
    // indicador de quem está falando também enxerga a voz do relé
    const A = app.audio;
    if (A?.getVoiceLevel) {
      const orig = A.getVoiceLevel.bind(A);
      A.getVoiceLevel = uid => Math.max(orig(uid), this.levelOf(uid));
    }
  }

  get mode() { return this.app.settings.voiceRoute || 'auto'; }

  /** Como a voz de um par está chegando: 'p2p' · 'server' · 'connecting'. */
  status(cid) {
    if (this.want.has(cid)) return 'server';
    const pc = this.app.rtc?.peers.get(cid)?.pc;
    return pc?.connectionState === 'connected' ? 'p2p' : 'connecting';
  }
  statusOfUser(userId) {
    const out = [];
    for (const p of this.app.store.peers.values()) if (p.userId === userId) out.push(this.status(p.cid));
    return out.includes('p2p') ? 'p2p' : out.includes('server') ? 'server' : out.length ? 'connecting' : null;
  }

  // ---------------------------------------------------------------- de quem eu preciso da voz pelo servidor
  _p2pOk(cid, now) {
    const peer = this.app.rtc?.peers.get(cid);
    if (!peer) return false;
    peer._relaySeen ||= now;
    const s = peer.pc.connectionState;
    if (s === 'connected') { peer._relayOkAt = now; return true; }
    if (s === 'failed' || s === 'closed') return false;
    if (peer._relayOkAt) return now - peer._relayOkAt < P2P_DROP;
    return now - peer._relaySeen < P2P_GRACE;
  }

  _evaluate() {
    const st = this.app.store;
    if (!st.cid || !st.state || !this.app.socket.connected) return;
    const now = performance.now();
    const want = new Set();
    if (this.mode !== 'p2p') {
      for (const p of st.peers.values()) {
        if (p.cid === st.cid) continue;
        const u = st.state.users?.[p.userId];
        if (!u || u.stream || u.role === 'spectator') continue;
        if (this.mode === 'server' || !this._p2pOk(p.cid, now)) want.add(p.cid);
      }
    }
    const key = [...want].sort().join(',');
    this.want = want;
    if (want.size && !this._wlOk) this._loadWorklets();
    if (key !== this._wantKey) {
      this._wantKey = key;
      this.app.socket.request('voice.relay.want', { from: [...want] }).catch(() => { this._wantKey = null; });
    }
    for (const [cid, pl] of this.players) if (!want.has(cid) && now - pl.last > 1500) this._dropPlayer(cid);
  }

  _loadWorklets() {
    const ctx = this.app.audio?.ctx;
    if (!ctx || this._wlLoading) return Promise.resolve(this._wlOk);
    this._wlLoading = loadVoiceWorklets(ctx).then(ok => { this._wlOk = ok; this._wlLoading = null; return ok; });
    return this._wlLoading;
  }

  // ---------------------------------------------------------------- envio (a minha voz)
  async _syncCapture() {
    const rtc = this.app.rtc;
    const on = this.need && !!rtc?.localStream && rtc.micEnabled;
    if (!on) return this._stopCapture();
    if (this.cap?.stream === rtc.localStream) return;
    this._stopCapture();
    const ctx = this.app.audio?.ctx;
    if (!ctx || !(await this._loadWorklets())) return;
    if (!this.need || !rtc.localStream || this.cap) return;
    try {
      const src = ctx.createMediaStreamSource(rtc.localStream);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000; lp.Q.value = 0.7;
      const node = new AudioWorkletNode(ctx, 'vtt-relay-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      const z = ctx.createGain(); z.gain.value = 0; // mantém o nó sendo processado (sem som)
      src.connect(lp); lp.connect(node); node.connect(z); z.connect(ctx.destination);
      const cap = this.cap = { src, lp, node, z, stream: rtc.localStream, seq: 0, hang: 0, prev: null };
      node.port.onmessage = ev => this._onFrame(cap, ev.data);
    } catch (e) { console.warn('[voz] relé (captura)', e); this.cap = null; }
  }

  _stopCapture() {
    const c = this.cap;
    if (!c) return;
    this.cap = null;
    for (const n of [c.src, c.lp, c.node, c.z]) { try { n.disconnect(); } catch { /* ignora */ } }
    try { c.node.port.onmessage = null; } catch { /* ignora */ }
  }

  _onFrame(c, { rms, data }) {
    if (c !== this.cap || !this.need) return;
    const now = performance.now();
    const wasOn = now <= c.hang;
    if (rms > VAD_ON) c.hang = now + HANG_MS;
    if (now > c.hang) { c.prev = data; return; }
    // começo da fala: manda também o quadro anterior (não come o início da palavra)
    if (!wasOn && c.prev) this._send(c, c.prev);
    c.prev = null;
    this._send(c, data);
  }

  _send(c, data) {
    const pkt = new Uint8Array(3 + data.length);
    pkt[0] = 1; pkt[1] = (c.seq >> 8) & 255; pkt[2] = c.seq & 255;
    c.seq = (c.seq + 1) & 0xffff;
    pkt.set(data, 3);
    if (this.app.socket.sendBinary(pkt.buffer)) this.stats.sent++;
  }

  // ---------------------------------------------------------------- recepção (voz dos outros)
  _onBinary(ab) {
    const u8 = new Uint8Array(ab);
    if (u8.length < 6 || u8[0] !== 1) return;
    const n = u8[1];
    if (u8.length < 2 + n + 3) return;
    let cid = '';
    for (let i = 0; i < n; i++) cid += String.fromCharCode(u8[2 + i]);
    if (!this.want.has(cid)) return;
    const audio = u8.slice(2 + n + 2);
    const pl = this.players.get(cid) || this._makePlayer(cid);
    if (!pl) return;
    let e = 0;
    for (let i = 0; i < audio.length; i += 4) { const v = MU[audio[i]]; e += v * v; }
    pl.level = Math.max(pl.level * 0.6, Math.min(1, Math.sqrt(e / (audio.length / 4)) * 6));
    pl.last = performance.now();
    pl.node.port.postMessage(audio, [audio.buffer]);
    this.stats.recv++;
  }

  _makePlayer(cid) {
    const A = this.app.audio, ctx = A?.ctx, rtc = this.app.rtc;
    if (!ctx || !this._wlOk) { this._loadWorklets(); return null; }
    const userId = this.app.store.peers.get(cid)?.userId;
    if (!userId) return null;
    let node;
    try { node = new AudioWorkletNode(ctx, 'vtt-relay-player', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] }); }
    catch (e) { console.warn('[voz] relé (tocador)', e); return null; }
    const pl = { node, gain: null, userId, last: performance.now(), level: 0, graph: null };
    if (rtc?.audioEngine) pl.graph = rtc.addRelayGraph(cid, userId, node);
    if (!pl.graph) {
      // processamento da voz desligado: toca direto no barramento de voz com o volume do usuário
      pl.gain = ctx.createGain();
      pl.gain.gain.value = this.app.settings.userVolumes?.[userId] ?? 1;
      node.connect(pl.gain); pl.gain.connect(A.buses.voice);
    }
    this.players.set(cid, pl);
    return pl;
  }

  _dropPlayer(cid) {
    const pl = this.players.get(cid);
    if (!pl) return;
    this.players.delete(cid);
    if (pl.graph) this.app.rtc?.dropRelayGraph(cid);
    for (const n of [pl.node, pl.gain]) { try { n?.disconnect(); } catch { /* ignora */ } }
  }

  levelOf(userId) {
    const now = performance.now();
    let best = 0;
    for (const pl of this.players.values()) if (pl.userId === userId && now - pl.last < 250) best = Math.max(best, pl.level);
    return best;
  }

  debug() {
    return {
      mode: this.mode, want: [...this.want], need: this.need, needTo: this.needTo || [], sending: !!this.cap,
      players: [...this.players.entries()].map(([cid, p]) => ({ cid, user: p.userId, graph: !!p.graph, ageMs: Math.round(performance.now() - p.last) })),
      stats: { ...this.stats },
    };
  }
}
