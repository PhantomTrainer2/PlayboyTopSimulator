// Malha WebRTC P2P: DataChannels (movimento de tokens em tempo real) e voz.
// Sinalização via WebSocket (rtc.signal). Usa o padrão "perfect negotiation".
//
// Voz processada por par (pacote H): com `attachAudio(engine, fx)` cada voz remota ganha um
// VoiceGraph no AudioContext do motor de áudio, com três caminhos em paralelo:
//   direct (a pessoa falando ali: passa-baixas + ganho por paredes/distância, panner 3D, envio de eco)
//   radio  (filtro de rádio, chiado/interferência, sai do rádio que recebe — 3D ou no ouvido)
//   phone  (filtro de telefone, ligação ou viva-voz)
// O roteador (public/js/comms/voice.js) calcula os parâmetros (~8 Hz) e chama graph.set(caminho, {...}).
import { Emitter } from '../core/events.js';

const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const VOICE_PATHS = ['direct', 'radio', 'phone'];
const IDLE_DISCONNECT_MS = 1500;

/** Grafo de áudio de UMA voz remota. Todas as mudanças são suaves (setTargetAtTime). */
export class VoiceGraph {
  /**
   * @param ctx AudioContext do motor · stream MediaStream remoto · out nó de saída (barramento de voz)
   * @param fx { convolver(preset) → AudioNode|null, noiseBuffer() → AudioBuffer, curve(kind) → Float32Array }
   */
  constructor(ctx, stream, out, fx = {}) {
    this.ctx = ctx;
    this.out = out;
    this.fx = fx;
    this.state = {};      // último pedido por caminho (diagnóstico/testes)
    this.muted = false;
    this.vol = 1;
    if (stream instanceof AudioNode) {
      // voz que chega pelo relé do servidor (nó do worklet tocador)
      this.stream = null;
      this.el = null;
      this.source = stream;
    } else {
      this.stream = stream;
      // Chrome: o stream remoto só "flui" para o Web Audio se estiver preso a um elemento de mídia (mudo)
      try {
        const el = new Audio();
        el.muted = true; el.autoplay = true; el.srcObject = stream;
        el.play?.()?.catch?.(() => {});
        this.el = el;
      } catch { this.el = null; }
      this.source = ctx.createMediaStreamSource(stream); // lança se ainda não há trilha de áudio
    }
    this.input = ctx.createGain();                     // volume escolhido para esse usuário
    this.source.connect(this.input);
    this.paths = {};
    for (const name of VOICE_PATHS) this.paths[name] = this._buildPath(name);
  }

  _buildPath(name) {
    const ctx = this.ctx;
    const P = { name, connected: false, idleSince: performance.now(), target: 0, noiseTarget: 0, sends: new Map(), preset: null };
    // pré-filtros (banda de rádio/telefone)
    const chain = [];
    const bq = (type, f, q = 0.7, gain = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; chain.push(b); return b; };
    if (name === 'radio') {
      bq('highpass', 420, 0.8); bq('lowpass', 2900, 0.9); bq('peaking', 1700, 1.1, 6);
      const sh = ctx.createWaveShaper(); sh.curve = this.fx.curve?.('radio') || softClip(4); sh.oversample = '2x'; chain.push(sh);
      const g = ctx.createGain(); g.gain.value = 0.62; chain.push(g);
    } else if (name === 'phone') {
      bq('highpass', 330, 0.7); bq('lowpass', 3300, 0.8); bq('peaking', 1150, 1, 4);
      const sh = ctx.createWaveShaper(); sh.curve = this.fx.curve?.('phone') || softClip(1.8); chain.push(sh);
      const g = ctx.createGain(); g.gain.value = 0.85; chain.push(g);
    }
    P.gate = ctx.createGain();              // falhas de sinal (cortes rápidos)
    chain.push(P.gate);
    for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);
    P.pre = chain[0];
    P.mix = ctx.createGain();               // voz + chiado
    P.gate.connect(P.mix);
    P.hp = ctx.createBiquadFilter(); P.hp.type = 'highpass'; P.hp.frequency.value = 20; P.hp.Q.value = 0.5;
    P.lp = ctx.createBiquadFilter(); P.lp.type = 'lowpass'; P.lp.frequency.value = 20000; P.lp.Q.value = 0.5;
    P.lp2 = ctx.createBiquadFilter(); P.lp2.type = 'lowpass'; P.lp2.frequency.value = 20000; P.lp2.Q.value = 0.5; // 24 dB/oitava: abafa de verdade
    P.gain = ctx.createGain(); P.gain.gain.value = 0;
    P.mix.connect(P.hp); P.hp.connect(P.lp); P.lp.connect(P.lp2); P.lp2.connect(P.gain);
    P.flat = ctx.createGain(); P.flat.gain.value = 1;
    P.spat = ctx.createGain(); P.spat.gain.value = 0;
    P.panner = ctx.createPanner();
    P.panner.panningModel = name === 'direct' ? 'HRTF' : 'equalpower';
    P.panner.distanceModel = 'linear'; P.panner.refDistance = 1; P.panner.maxDistance = 10000; P.panner.rolloffFactor = 0; // a distância é tratada no ganho
    P.gain.connect(P.flat); P.flat.connect(this.out);
    P.gain.connect(P.spat); P.spat.connect(P.panner); P.panner.connect(this.out);
    P.meter = ctx.createAnalyser(); P.meter.fftSize = 256; P.meterBuf = new Float32Array(P.meter.fftSize);
    P.gain.connect(P.meter);
    if (name !== 'direct') {
      P.noiseBp = ctx.createBiquadFilter(); P.noiseBp.type = 'bandpass'; P.noiseBp.frequency.value = name === 'radio' ? 2400 : 1800; P.noiseBp.Q.value = 0.6;
      P.noiseG = ctx.createGain(); P.noiseG.gain.value = 0;
      P.noiseBp.connect(P.noiseG); P.noiseG.connect(P.mix);
    }
    return P;
  }

  _t(param, v, tc = 0.12, immediate = false) {
    const t = this.ctx.currentTime;
    try {
      if (immediate) { param.cancelScheduledValues(t); param.setValueAtTime(v, t); }
      else param.setTargetAtTime(v, t, tc);
    } catch { try { param.value = v; } catch { /* ignora */ } }
  }

  _connect(P) {
    if (P.connected) return;
    this.input.connect(P.pre);
    if (P.noiseBp && this.fx.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.fx.noiseBuffer();
      src.loop = true;
      src.connect(P.noiseBp);
      src.start(0, Math.random() * 1.5);
      P.noiseSrc = src;
    }
    P.connected = true;
  }

  _disconnect(P) {
    if (!P.connected) return;
    try { this.input.disconnect(P.pre); } catch { /* ignora */ }
    if (P.noiseSrc) { try { P.noiseSrc.stop(); P.noiseSrc.disconnect(); } catch { /* ignora */ } P.noiseSrc = null; }
    P.connected = false;
  }

  /**
   * Ajusta um caminho. p = { level 0..2, cutoff Hz, hpCut Hz, pos [x,y,z]|null (3D), spatial bool,
   *   env { preset, wet } | null (eco), noise 0..1 (chiado), gate 0..1 (falha), immediate }
   */
  set(name, p = {}) {
    const P = this.paths[name];
    if (!P) return;
    const imm = !!p.immediate;
    const level = Math.max(0, Math.min(4, Number(p.level) || 0));
    const noise = Math.max(0, Math.min(1, Number(p.noise) || 0));
    this.state[name] = { level, cutoff: p.cutoff ?? 20000, hpCut: p.hpCut ?? 20, pos: p.pos || null, spatial: !!p.spatial, env: p.env || null, noise, gate: p.gate ?? 1 };
    const active = level > 0.0005 || noise > 0.0005;
    if (active) { this._connect(P); P.idleSince = 0; }
    else if (!P.idleSince) P.idleSince = performance.now();
    P.target = level; P.noiseTarget = noise;
    this._t(P.gain.gain, level, p.tc ?? 0.12, imm);
    const cut = Math.max(60, Math.min(20000, Number(p.cutoff) || 20000));
    this._t(P.lp.frequency, cut, 0.15, imm);
    this._t(P.lp2.frequency, Math.min(20000, cut * 1.15), 0.15, imm);
    this._t(P.hp.frequency, Math.max(20, Math.min(4000, Number(p.hpCut) || 20)), 0.15, imm);
    this._t(P.gate.gain, Math.max(0, Math.min(1, p.gate ?? 1)), 0.02, imm);
    if (P.noiseG) this._t(P.noiseG.gain, noise * 0.22, 0.06, imm);
    // 3D: posição do panner (direção) ou som "no ouvido"
    const sp = !!(p.spatial && p.pos);
    this._t(P.flat.gain, sp ? 0 : 1, 0.2, imm);
    this._t(P.spat.gain, sp ? 1 : 0, 0.2, imm);
    if (sp) {
      const [x, y, z] = p.pos;
      const pn = P.panner;
      if (pn.positionX) { this._t(pn.positionX, x, 0.05, imm || !P.posInit); this._t(pn.positionY, y, 0.05, imm || !P.posInit); this._t(pn.positionZ, z, 0.05, imm || !P.posInit); }
      else { try { pn.setPosition(x, y, z); } catch { /* ignora */ } }
      P.posInit = true;
    }
    // eco do ambiente (convolução compartilhada por preset)
    const preset = p.env?.preset && p.env.preset !== 'none' ? p.env.preset : null;
    const wet = preset ? Math.max(0, Math.min(1.5, Number(p.env.wet) || 0)) : 0;
    if (preset && !P.sends.has(preset)) {
      const conv = this.fx.convolver?.(preset);
      if (conv) {
        const s = this.ctx.createGain(); s.gain.value = 0;
        P.gain.connect(s); s.connect(conv);
        P.sends.set(preset, s);
      }
    }
    for (const [k, s] of P.sends) this._t(s.gain, k === preset ? wet : 0, 0.3, imm && k === preset);
    P.preset = preset;
  }

  /** Squelch: rajada curta de chiado (fim/início de transmissão de rádio). */
  burst(name = 'radio', amount = 0.5, dur = 0.16) {
    const P = this.paths[name];
    if (!P?.noiseG) return;
    this._connect(P);
    const t = this.ctx.currentTime;
    const g = P.noiseG.gain;
    try {
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0.35 * amount, t + 0.01);
      g.setTargetAtTime(P.noiseTarget * 0.22, t + dur, 0.04);
    } catch { /* ignora */ }
    P.idleSince = 0;
    setTimeout(() => { if (!P.target && !P.noiseTarget) P.idleSince = performance.now(); }, (dur + 0.4) * 1000);
  }

  /** Nível RMS (0..1) que está saindo de um caminho (diagnóstico). */
  meter(name) {
    const P = this.paths[name];
    if (!P?.connected) return 0;
    P.meter.getFloatTimeDomainData(P.meterBuf);
    let s = 0;
    for (let i = 0; i < P.meterBuf.length; i++) s += P.meterBuf[i] * P.meterBuf[i];
    return Math.sqrt(s / P.meterBuf.length);
  }

  /** Desliga caminhos parados (economiza CPU: filtros e HRTF não processam). */
  tick() {
    const now = performance.now();
    for (const P of Object.values(this.paths)) {
      if (P.connected && P.idleSince && now - P.idleSince > IDLE_DISCONNECT_MS) this._disconnect(P);
    }
  }

  setVolume(v) {
    this.vol = Math.max(0, Math.min(4, Number(v) || 0));
    this._t(this.input.gain, this.muted ? 0 : this.vol, 0.08);
  }

  /** Silencia esta via sem perder o volume escolhido (P2P calado enquanto a mesma voz chega pelo relé). */
  setMuted(on) {
    if (this.muted === !!on) return;
    this.muted = !!on;
    this._t(this.input.gain, this.muted ? 0 : this.vol, 0.08);
  }

  dispose() {
    for (const P of Object.values(this.paths)) {
      this._disconnect(P);
      for (const n of [P.pre, P.gate, P.mix, P.hp, P.lp, P.lp2, P.gain, P.flat, P.spat, P.panner, P.meter, P.noiseBp, P.noiseG, ...P.sends.values()]) {
        try { n?.disconnect(); } catch { /* ignora */ }
      }
    }
    try { this.source.disconnect(); this.input.disconnect(); } catch { /* ignora */ }
    if (this.el) { try { this.el.pause(); this.el.srcObject = null; } catch { /* ignora */ } }
  }
}

/** Curva de saturação suave (tanh) para o WaveShaper. */
export function softClip(k = 3, n = 1024) {
  const c = new Float32Array(n);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / norm; }
  return c;
}

export class RTCMesh extends Emitter {
  constructor(socket, store) {
    super();
    this.socket = socket;
    this.store = store;
    this.peers = new Map(); // cid → { pc, dc, polite, makingOffer, ignoreOffer, userId, stream }
    this.localStream = null;
    this.micEnabled = false;
    this.graphs = new Map(); // cid → VoiceGraph (voz processada por par, ver attachAudio); 'relay:'+cid = via servidor
    this.micProcessor = null; // (microfone cru) → stream processado (filtros de voz) | null
    this.rawStream = null;
    this.audioEngine = null;
    this.voiceFx = null;
    this.enabled = typeof RTCPeerConnection !== 'undefined';
    if (!this.enabled) return;

    // Sinais direto do socket: o store descarta mensagens antes do 'load' e a oferta de quem já estava
    // na mesa chegava enquanto o recém-chegado ainda montava a interface → negociação travada.
    // Antes de sabermos o nosso cid (load), os sinais ficam na fila.
    this._pendingSignals = [];
    socket.on('rtc.signal', m => { if (this.store.cid && this.store.state) this._onSignal(m); else this._pendingSignals.push(m); });
    store.on('peer.joined', p => this._ensurePeer(p.cid, p.userId));
    store.on('peer.left', p => this._closePeer(p.cid));
    store.on('load', () => {
      this.syncPeers();
      const q = this._pendingSignals.splice(0);
      for (const m of q) this._onSignal(m);
    });
    // vigia: oferta sem resposta (sinal perdido) é reenviada; a SDP já leva os candidatos ICE coletados
    this._watch = setInterval(() => this._watchdog(), 2500);
  }

  /** Conecta com todos os pares conhecidos. */
  syncPeers() {
    if (!this.enabled) return;
    for (const cid of [...this.peers.keys()]) if (!this.store.peers.has(cid)) this._closePeer(cid);
    for (const p of this.store.peers.values()) this._ensurePeer(p.cid, p.userId);
  }

  _ensurePeer(cid, userId) {
    if (!this.enabled || cid === this.store.cid || this.peers.has(cid)) return this.peers.get(cid);
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const peer = { pc, dc: null, polite: this.store.cid > cid, makingOffer: false, ignoreOffer: false, userId, stream: null, cid };
    this.peers.set(cid, peer);

    pc.onicecandidate = ({ candidate }) => { if (candidate) this._signal(cid, { candidate }); };
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        peer.offerAt = performance.now();
        this._signal(cid, { description: pc.localDescription });
      } catch (e) { console.warn('[rtc] negociação', e); }
      finally { peer.makingOffer = false; }
    };
    pc.ontrack = ev => {
      const stream = ev.streams[0] || new MediaStream([ev.track]);
      peer.stream = stream;
      this.emit('voice', { cid, userId: peer.userId, stream });
      this._buildGraph(peer);
      ev.track.onended = () => { this._dropGraph(cid); this.emit('voice.ended', { cid, userId: peer.userId }); };
    };
    pc.onconnectionstatechange = () => {
      this.emit('state', { cid, state: pc.connectionState });
      if (pc.connectionState === 'failed') pc.restartIce?.();
    };
    pc.ondatachannel = ev => this._setupChannel(peer, ev.channel);

    // O par "impolido" cria o canal (evita canais duplicados)
    if (!peer.polite) this._setupChannel(peer, pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }));
    if (this.localStream) for (const tr of this.localStream.getTracks()) pc.addTrack(tr, this.localStream);
    return peer;
  }

  _setupChannel(peer, dc) {
    peer.dc = dc;
    dc.onopen = () => this.emit('channel.open', peer.cid);
    dc.onmessage = ev => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      this.emit('data', msg, peer);
    };
  }

  async _onSignal({ from, fromUser, data }) {
    const peer = this._ensurePeer(from, fromUser);
    if (!peer) return;
    const pc = peer.pc;
    try {
      if (data.description) {
        const offerCollision = data.description.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
        peer.ignoreOffer = !peer.polite && offerCollision;
        if (peer.ignoreOffer) return;
        await pc.setRemoteDescription(data.description);
        if (data.description.type === 'offer') {
          await pc.setLocalDescription();
          this._signal(from, { description: pc.localDescription });
        }
      } else if (data.candidate) {
        try { await pc.addIceCandidate(data.candidate); } catch (e) { if (!peer.ignoreOffer) throw e; }
      }
    } catch (e) { console.warn('[rtc] sinal', e); }
  }

  _signal(to, data) { this.socket.send('rtc.signal', { to, data }); }

  _watchdog() {
    const now = performance.now();
    for (const p of this.peers.values()) {
      const pc = p.pc;
      if (pc.signalingState === 'have-local-offer' && pc.localDescription && now - (p.offerAt || 0) > 3000) {
        p.offerAt = now;
        p.resent = (p.resent || 0) + 1;
        this._signal(p.cid, { description: pc.localDescription });
      }
    }
  }

  _closePeer(cid) {
    const p = this.peers.get(cid);
    if (!p) return;
    try { p.pc.close(); } catch { }
    this.peers.delete(cid);
    this._dropGraph(cid);
    this.emit('voice.ended', { cid, userId: p.userId });
  }

  // ---------------------------------------------------------------- voz processada por par
  /**
   * Liga o processamento por par: cada voz remota passa a ter um VoiceGraph no contexto do motor.
   * fx = { convolver(preset), noiseBuffer(), curve(kind) } (ver comms/voiceFx.js).
   * Emite 'graph' { cid, userId, graph } e 'graph.disposed' { cid, userId }.
   */
  attachAudio(engine, fx = {}) {
    this.audioEngine = engine;
    this.voiceFx = fx;
    for (const p of this.peers.values()) if (p.stream) this._buildGraph(p);
  }

  /** Desliga o processamento (as vozes voltam para o motor de áudio como antes). */
  detachAudio() {
    for (const cid of [...this.graphs.keys()]) this._dropGraph(cid);
    this.audioEngine = null;
  }

  graphsOf(userId) { return [...this.graphs.values()].filter(g => g.userId === userId); }

  _buildGraph(peer) {
    const eng = this.audioEngine;
    const ctx = eng?.ctx;
    if (!eng || !ctx || !peer.stream || !eng.buses?.voice) return null;
    const old = this.graphs.get(peer.cid);
    const trackId = peer.stream.getAudioTracks?.()[0]?.id || null;
    if (old && old.stream === peer.stream && old.trackId === trackId) return old;
    this._dropGraph(peer.cid);
    let g;
    try { g = new VoiceGraph(ctx, peer.stream, eng.buses.voice, this.voiceFx || {}); }
    catch (e) {
      // stream ainda sem trilha de áudio: tenta quando ela chegar
      const s = peer.stream;
      if (s.addEventListener && !s._vttRetry) {
        s._vttRetry = true;
        const onAdd = () => { s.removeEventListener('addtrack', onAdd); s._vttRetry = false; if (this.peers.get(peer.cid)?.stream === s) this._buildGraph(peer); };
        s.addEventListener('addtrack', onAdd);
      }
      return null;
    }
    g.cid = peer.cid;
    g.userId = peer.userId;
    g.trackId = trackId;
    if (this.graphs.has('relay:' + peer.cid)) g.setMuted(true);
    this.graphs.set(peer.cid, g);
    this.emit('graph', { cid: peer.cid, userId: peer.userId, graph: g });
    return g;
  }

  /** Voz de um par que chega pelo relé do servidor (node = saída do tocador). Cala a via P2P desse par. */
  addRelayGraph(cid, userId, node) {
    const eng = this.audioEngine;
    if (!eng?.ctx || !eng.buses?.voice) return null;
    const key = 'relay:' + cid;
    this._dropGraph(key);
    let g;
    try { g = new VoiceGraph(eng.ctx, node, eng.buses.voice, this.voiceFx || {}); } catch (e) { console.warn('[rtc] relé', e); return null; }
    g.cid = key; g.userId = userId; g.relay = true;
    this.graphs.set(key, g);
    this.graphs.get(cid)?.setMuted(true);
    this.emit('graph', { cid: key, userId, graph: g });
    return g;
  }

  dropRelayGraph(cid) {
    this._dropGraph('relay:' + cid);
    this.graphs.get(cid)?.setMuted(false);
  }

  _dropGraph(cid) {
    const g = this.graphs.get(cid);
    if (!g) return;
    this.graphs.delete(cid);
    try { g.dispose(); } catch { /* ignora */ }
    this.emit('graph.disposed', { cid, userId: g.userId });
  }

  /** Envia dado efêmero por DataChannel; retorna quantos pares receberam. `filter(peer)` opcional. */
  broadcast(msg, filter = null) {
    const raw = JSON.stringify(msg);
    let n = 0;
    for (const p of this.peers.values()) {
      if (filter && !filter(p)) continue;
      if (p.dc?.readyState === 'open') { try { p.dc.send(raw); n++; } catch { } }
    }
    return n;
  }

  /** Quantidade de pares com canal aberto (para decidir fallback via WebSocket). */
  openChannels() {
    let n = 0;
    for (const p of this.peers.values()) if (p.dc?.readyState === 'open') n++;
    return n;
  }
  allChannelsOpen() {
    const others = [...this.store.peers.keys()].filter(c => c !== this.store.cid);
    return others.length > 0 && others.every(c => this.peers.get(c)?.dc?.readyState === 'open');
  }

  /** Liga/desliga o microfone (voz P2P). Requer HTTPS ou localhost. */
  async setMic(enabled, deviceId = null, opts = {}) {
    if (!this.enabled) throw new Error('WebRTC indisponível neste navegador');
    if (enabled) {
      // opts.stream: fonte pronta (ex.: oscilador para testes) no lugar do microfone
      if (!opts.stream && !navigator.mediaDevices?.getUserMedia) throw new Error('Microfone requer HTTPS (use o link do "npm run share") ou localhost.');
      if (!this.localStream) {
        const raw = opts.stream || await navigator.mediaDevices.getUserMedia({
          // V8 (1.5a): EC/NS/AGC continuam ligados (pedido); voz é mono (channelCount ideal 1: não força, não falha em placa estéreo)
          audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: { ideal: 1 } },
          video: false,
        });
        // V8 (1.5a): abrir o microfone pode deixar o AudioContext suspenso (o sistema/navegador troca o modo do dispositivo):
        // retoma já. É o MESMO contexto do jogo (nenhum contexto novo é criado aqui).
        try { globalThis.vtt?.audio?.resumeNow?.(); } catch { /* ignora */ }
        this.emit('capture', raw);
        // filtros de voz: o que sai para os pares é o stream processado (sem processador = cru, como antes)
        let out = null;
        try { out = this.micProcessor?.(raw) || null; } catch (e) { console.warn('[rtc] filtro de voz', e); }
        this.rawStream = out ? raw : null;
        this.localStream = out || raw;
        for (const p of this.peers.values()) for (const tr of this.localStream.getTracks()) p.pc.addTrack(tr, this.localStream);
      }
      for (const tr of this.localStream.getAudioTracks()) tr.enabled = true;
      this.micEnabled = true;
    } else {
      if (this.localStream) for (const tr of this.localStream.getAudioTracks()) tr.enabled = false;
      this.micEnabled = false;
    }
    this.emit('mic', this.micEnabled);
  }

  /** Push-to-talk: apenas habilita/desabilita a trilha já capturada. */
  setTransmitting(on) {
    this._pttOn = !!on;
    this._applyTx();
  }

  /**
   * Mantém a trilha aberta por um motivo extra (rádio apertado, ligação ativa…), mesmo com
   * "apertar para falar" solto. holdTransmit('radio', true/false).
   */
  holdTransmit(reason, on) {
    this._holds ||= new Set();
    if (on) this._holds.add(reason); else this._holds.delete(reason);
    this._applyTx();
  }

  get transmitting() { return !!this.localStream && this.micEnabled && (this._pttOn !== false || (this._holds?.size || 0) > 0); }

  _applyTx() {
    if (!this.localStream) return;
    const on = this.micEnabled && (this._pttOn !== false || (this._holds?.size || 0) > 0);
    for (const tr of this.localStream.getAudioTracks()) tr.enabled = on;
    this.emit('transmitting', on);
  }

  async stopMic() {
    if (!this.localStream) return;
    for (const p of this.peers.values()) {
      for (const s of p.pc.getSenders()) if (s.track && this.localStream.getTracks().includes(s.track)) p.pc.removeTrack(s);
    }
    for (const tr of this.localStream.getTracks()) tr.stop();
    if (this.rawStream) for (const tr of this.rawStream.getTracks()) tr.stop();
    this.rawStream = null;
    try { this.micProcessorStop?.(); } catch { /* ignora */ }
    // V8 (1.5a): o retorno da própria voz ("ouvir minha voz") nunca fica preso a uma captura morta
    try { this.emit('mic.stopped'); } catch { /* ignora */ }
    this.localStream = null;
    this.micEnabled = false;
    this.emit('mic', false);
  }

  closeAll() { for (const cid of [...this.peers.keys()]) this._closePeer(cid); }
}
