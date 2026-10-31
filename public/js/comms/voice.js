// Roteador de voz (pacote H, pedidos 73, 74, 75, 76, 77). Para cada voz remota calcula, ~8×/s:
//  direct: distância entre os tokens (alcance da mesa) + paredes/portas/janelas fechadas e andares entre
//          eles (passa-baixas mais fechado e ganho menor: quanto mais paredes e mais longe, mais abafado)
//          + eco do ambiente onde a pessoa está (zona de voz / zona reverb / padrão da cena);
//  radio:  quem transmite num canal chega a quem tem rádio ligado no mesmo canal, em qualquer distância,
//          com filtro de rádio; também sai em 3D do rádio que recebe para quem está perto; sinal/interferência;
//  phone:  ligação ativa (filtro de telefone) e viva-voz (3D a partir do celular).
// O motor de áudio continua recebendo a voz crua só para medir o nível (indicador de fala); a reprodução
// passa a ser do VoiceGraph (net/rtc.js). Sem token (mestre narrador) = voz direta, sem efeitos.
import { segmentsIntersect } from '../shared/geometry.js';
import { createVoiceFx, VOICE_ENV } from './voiceFx.js';
import { signalAt, voiceEnvAt } from './zones.js';

const TICK = 0.12;           // s entre recálculos
const RADIO_RANGE = 16;      // alcance do alto-falante de um rádio (m)
const PHONE_SPEAKER_RANGE = 9;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const db = g => (g > 0 ? 20 * Math.log10(g) : -Infinity);

export class VoiceRouter {
  constructor(app, comms) {
    this.app = app;
    this.comms = comms;
    this.dev = comms.devices;
    this.userVol = new Map();
    this.info = new Map();   // userId → diagnóstico do último cálculo
    this.monitor = new Set(); // canais que o mestre escuta sem rádio (central)
    this._acc = 0;
    this._pA = [0, 0, 0]; this._pB = [0, 0, 0]; this._pR = [0, 0, 0];
    this._wrapEngine();
    this._attach();
    app.frameHooks.push(dt => this._frame(dt));
    // transmissões de rádio: recalcula na hora e faz o "chiado" de início/fim
    comms.state.on('tx', m => this._onTx(m));
    comms.state.on('calls', () => { this._acc = TICK; });
    comms.state.on('config', () => { this._acc = TICK; });
  }

  get enabled() { return !!this.app.rtc?.audioEngine; }

  // ---------------------------------------------------------------- motor de áudio: só mede o nível
  _wrapEngine() {
    const A = this.app.audio, rtc = this.app.rtc;
    if (!A || A._commsWrapped) return;
    A._commsWrapped = true;
    const origVol = A.setVoiceVolume.bind(A);
    const origPos = A.setVoicePosition.bind(A);
    this._origVol = origVol; this._origPos = origPos;
    const routed = uid => rtc?.graphs && [...rtc.graphs.values()].some(g => g.userId === uid);
    A.setVoiceVolume = (uid, v) => {
      this.userVol.set(uid, v);
      if (routed(uid)) { origVol(uid, 0); for (const g of rtc.graphsOf(uid)) g.setVolume(v); }
      else origVol(uid, v);
    };
    A.setVoicePosition = (uid, pos, opts) => {
      if (routed(uid)) return origPos(uid, null, opts);
      return origPos(uid, pos, opts);
    };
    rtc?.on('graph', ({ userId, graph }) => {
      origVol(userId, 0);
      origPos(userId, null);
      graph.setVolume(this.userVol.get(userId) ?? this.app.settings.userVolumes?.[userId] ?? 1);
      this._acc = TICK;
    });
    rtc?.on('graph.disposed', ({ userId }) => {
      if (!routed(userId)) origVol(userId, this.userVol.get(userId) ?? this.app.settings.userVolumes?.[userId] ?? 1);
      this.info.delete(userId);
    });
  }

  _attach() {
    const A = this.app.audio, rtc = this.app.rtc;
    if (!rtc || !A) return;
    if (!A.ctx) return; // tenta de novo no próximo quadro (depois do unlock)
    if (rtc.audioEngine) return;
    this.fx = this.fx || createVoiceFx(A);
    rtc.attachAudio(A, this.fx);
  }

  /** Liga/desliga o processamento (desligado = a voz volta a ser a do motor, como antes). */
  setEnabled(on) {
    const rtc = this.app.rtc;
    if (!rtc) return;
    if (on) this._attach(); else rtc.detachAudio();
  }

  // ---------------------------------------------------------------- geometria
  /** Paredes/portas/janelas fechadas (com peso) e andares entre dois pontos [x,y,z]. */
  wallsBetween(a, b) {
    const segs = this.app.scenes?.segments || [];
    const st = this.app.store;
    const lo = Math.min(a[1], b[1]) - 0.3, hi = Math.max(a[1], b[1]) + 0.3;
    let w = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (!s.sound) continue;
      if (s.top != null && (s.top < lo || (s.bottom ?? 0) > hi)) continue;
      if (!segmentsIntersect(a[0], a[2], b[0], b[2], s.a[0], s.a[1], s.b[0], s.b[1])) continue;
      if (s.door) w += 0.8;
      else if (s.window) { const e = st.entity(s.id); w += e?.state === 'broken' ? 0.05 : e?.open ? 0.15 : 0.55; }
      else if (st.entity(s.id)?.kind === 'wall') w += (s.thickness ?? 0.2) >= 0.35 ? 1.25 : 1;
      else w += 0.5;
    }
    // andares (laje entre pisos)
    const dy = Math.abs(a[1] - b[1]);
    if (dy > 2.2) w += Math.floor(dy / 2.6 + 0.15) * 1.4;
    return w;
  }

  /** Abafamento por paredes + distância → { gain, cutoff }. */
  muffle(walls, d) {
    const cfg = this.comms.state.config;
    const W = cfg.walls === false ? 0 : walls * (cfg.wallStrength ?? 1);
    if (W <= 0.01) return { gain: 1, cutoff: Math.max(6500, 17000 / (1 + d / 30)) };
    const cutoff = Math.max(120, Math.min(6000, 2600 / (1 + 1.25 * W) / (1 + d / 16)));
    const dB = Math.max(-50, -(6.5 * W) - 0.45 * Math.max(0, d - 1.5) * Math.min(W, 2.5));
    return { gain: Math.pow(10, dB / 20), cutoff };
  }

  /** Queda com a distância (curva suave, zera no alcance). */
  falloff(d, ref, range, roll = 0.6) {
    if (d >= range) return 0;
    const g = d <= ref ? 1 : ref / (ref + roll * (d - ref));
    return g * (1 - smooth(range * 0.75, range, d));
  }

  // ---------------------------------------------------------------- laço
  _frame(dt) {
    if (!this.app.rtc?.audioEngine) { this._attach(); if (!this.app.rtc?.audioEngine) return; }
    this._acc += dt;
    if (this._acc < TICK) return;
    this._acc = 0;
    this.update();
  }

  update(onlyUser = null) {
    const rtc = this.app.rtc;
    if (!rtc?.graphs?.size) return;
    const ctxListener = this._listenerContext();
    for (const g of rtc.graphs.values()) {
      if (onlyUser && g.userId !== onlyUser) continue;
      try { this._route(g, ctxListener); } catch (e) { console.warn('[voz]', e); }
      g.tick();
    }
  }

  _listenerContext() {
    const me = this.dev.listenerToken();
    const myPos = me ? this.dev.posOf(me, [0, 0, 0]) : null;
    return { me, myPos, spatial: !!this.app.settings.spatialVoice, cfg: this.comms.state.config, uid: this.app.store.user?.id };
  }

  _route(g, L) {
    const S = g.userId;
    const st = this.comms.state;
    const cfg = L.cfg;
    const sTok = this.dev.voiceToken(S);
    const sPos = sTok ? this.dev.posOf(sTok, this._pA) : null;
    const proximity = cfg.proximity !== false && !!sTok && !!L.me;
    const info = { user: S, token: sTok?.name || null, proximity, walls: 0, dist: null };

    // ---------- rádio
    const radio = this._radioFor(S, L, info);
    // ---------- telefone
    const phone = this._phoneFor(S, L, info);

    // ---------- direto (a pessoa ali)
    let level = 1, cutoff = 20000, hpCut = 20, env = null, pos = null;
    if (proximity) {
      const d = dist3(sPos, L.myPos);
      const walls = this.wallsBetween(sPos, L.myPos);
      const m = this.muffle(walls, d);
      level = this.falloff(d, 2, cfg.range || 30) * m.gain;
      cutoff = m.cutoff;
      pos = sPos.slice();
      info.walls = +walls.toFixed(2); info.dist = +d.toFixed(2);
    }
    if (sPos && cfg.reverb !== false) {
      env = voiceEnvAt(this.app, sPos);
      // fora de qualquer zona: o ambiente de quem ouve (mais fraco)
      if (!env && L.myPos) { const e2 = voiceEnvAt(this.app, L.myPos); if (e2) env = { ...e2, wet: e2.wet * 0.6 }; }
      if (env?.eq?.lp) cutoff = Math.min(cutoff, env.eq.lp);
      if (env?.eq?.hp) hpCut = env.eq.hp;
    }
    // voz "meta" de quem fala (narrador sem token / mesa sem proximidade) some enquanto essa pessoa fala
    // por rádio/telefone — senão todos a ouviriam "no ouvido" além do aparelho
    const speakerMeta = !sTok || cfg.proximity === false;
    const onDevice = (st.tx.has(S) && radio.txOk) || !!phone.inCall;
    if (speakerMeta && onDevice) level = 0;
    // quem ouve sem token (mestre narrador) e recebe pelo aparelho: só o aparelho (sem voz dobrada)
    if (!L.me && (radio.level > 0 || phone.level > 0)) level = 0;
    g.set('direct', { level, cutoff, hpCut, pos, spatial: L.spatial && !!pos, env: env && env.wet > 0 ? env : null });
    info.direct = { dB: +db(level).toFixed(1), cutoff: Math.round(cutoff), env: env?.preset || null, wet: env ? +env.wet.toFixed(2) : 0 };

    g.set('radio', radio.params);
    g.set('phone', phone.params);
    info.radio = radio.level > 0 ? { dB: +db(radio.level).toFixed(1), q: radio.q, via: radio.via } : null;
    info.phone = phone.level > 0 ? { dB: +db(phone.level).toFixed(1), q: phone.q, via: phone.via } : null;
    this.info.set(S, info);
  }

  _radioFor(S, L, info) {
    const st = this.comms.state;
    const off = { params: { level: 0, noise: 0 }, level: 0, txOk: false };
    const tx = st.tx.get(S);
    if (!tx) return off;
    if (Date.now() - (tx.ts || 0) > 120000) { st.tx.delete(S); return off; }
    const D = this.dev.radioByRef(tx.device);
    const dPos = D ? this.dev.posOf(D.entity, this._pR) : null;
    const qS = D ? signalAt(this.app, 'radio', dPos) : 1;
    if (qS <= 0) return { ...off, txOk: true };
    let best = null;
    for (const R of this.dev.radios()) {
      if (!R.on || R.channel !== tx.channel || (D && R.key === D.key)) continue;
      const rp = this.dev.posOf(R.entity, [0, 0, 0]);
      const q = Math.min(qS, signalAt(this.app, 'radio', rp));
      if (q <= 0) continue;
      // no meu ouvido (rádio do token de onde escuto)
      if (L.me && R.holder && R.holder.id === L.me.id) {
        const lvl = 1.1 * (R.volume ?? 1);
        if (!best || lvl > best.level) best = { level: lvl, q, pos: null, env: L.myPos ? voiceEnvAt(this.app, L.myPos) : null, via: R.name, cutoff: 20000 };
        continue;
      }
      // alto-falante de um rádio perto de mim (3D)
      if (L.me && L.myPos) {
        const d = dist3(rp, L.myPos);
        if (d > RADIO_RANGE) continue;
        const walls = this.wallsBetween(rp, L.myPos);
        const m = this.muffle(walls, d);
        const lvl = this.falloff(d, 1, RADIO_RANGE, 1) * m.gain * (R.volume ?? 1);
        if (lvl > 0.003 && (!best || lvl > best.level)) best = { level: lvl, q, pos: rp, env: voiceEnvAt(this.app, rp), via: R.name, cutoff: m.cutoff };
      }
    }
    // mestre escutando um canal pela central (sem rádio)
    if (!best && this.app.store.isGM && this.monitor.has(tx.channel)) best = { level: 0.9, q: qS, pos: null, env: null, via: 'central', cutoff: 20000 };
    if (!best) return { ...off, txOk: true };
    const q = best.q;
    const gate = q < 0.999 && Math.random() < (1 - q) * 0.45 ? 0.04 : 1;
    return {
      level: best.level, q: +q.toFixed(2), via: best.via, txOk: true,
      params: { level: best.level, cutoff: best.cutoff, pos: best.pos, spatial: !!best.pos && L.spatial, env: best.env && best.env.wet > 0 ? { ...best.env, wet: best.env.wet * 0.8 } : null, noise: 0.06 + (1 - q) * 0.9, gate },
    };
  }

  _phoneFor(S, L, info) {
    const st = this.comms.state;
    const off = { params: { level: 0, noise: 0 }, level: 0, inCall: false };
    const call = st.calls.find(c => c.state === 'active' && (c.ua === S || c.ub === S));
    if (!call) return off;
    const sSide = call.ua === S ? call.a : call.b;
    const oSide = sSide === call.a ? call.b : call.a;
    const oUser = sSide === call.a ? call.ub : call.ua;
    const sPhone = st.phones[sSide], oPhone = st.phones[oSide];
    const sp = sPhone ? this.dev.phonePos(sPhone, [0, 0, 0]) : null;
    const op = oPhone ? this.dev.phonePos(oPhone, [0, 0, 0]) : null;
    const q = Math.min(sp ? signalAt(this.app, 'phone', sp) : 1, op ? signalAt(this.app, 'phone', op) : 1);
    const res = { ...off, inCall: true };
    if (q <= 0) return res;
    let best = null;
    if (oUser && oUser === L.uid) best = { level: 1.05, pos: null, env: null, via: oPhone?.name || 'ligação', cutoff: 20000 };
    else if (call.speaker?.[oSide] && op && L.myPos) {
      const d = dist3(op, L.myPos);
      if (d < PHONE_SPEAKER_RANGE) {
        const m = this.muffle(this.wallsBetween(op, L.myPos), d);
        const lvl = this.falloff(d, 0.8, PHONE_SPEAKER_RANGE, 1.2) * m.gain * 0.9;
        if (lvl > 0.003) best = { level: lvl, pos: op, env: voiceEnvAt(this.app, op), via: 'viva-voz', cutoff: m.cutoff };
      }
    }
    if (!best) return res;
    const gate = q < 0.999 && Math.random() < (1 - q) * 0.35 ? 0.05 : 1;
    return {
      inCall: true, level: best.level, q: +q.toFixed(2), via: best.via,
      params: { level: best.level, cutoff: best.cutoff, pos: best.pos, spatial: !!best.pos && L.spatial, env: best.env && best.env.wet > 0 ? { ...best.env, wet: best.env.wet * 0.7 } : null, noise: q < 0.999 ? 0.02 + (1 - q) * 0.6 : 0.015, gate },
    };
  }

  _onTx(m) {
    const rtc = this.app.rtc;
    if (!rtc?.graphs) return;
    const gs = rtc.graphsOf(m.userId);
    if (!gs.length) return;
    if (m.on) {
      this.update(m.userId);
      for (const g of gs) if ((g.state.radio?.level || 0) > 0) g.burst('radio', 0.35, 0.07);
    } else {
      // fim da transmissão: "kshh" curto e corta
      for (const g of gs) if ((g.state.radio?.level || 0) > 0) g.burst('radio', 0.8, 0.18);
      setTimeout(() => this.update(m.userId), 60);
    }
  }

  /** Diagnóstico: o que cada voz está recebendo agora (para o painel do mestre e testes). */
  debug() {
    const out = {};
    for (const [uid, i] of this.info) {
      const g = this.app.rtc.graphsOf(uid)[0];
      out[uid] = { ...i, meters: g ? { direct: +g.meter('direct').toFixed(4), radio: +g.meter('radio').toFixed(4), phone: +g.meter('phone').toFixed(4) } : null, state: g?.state || null };
    }
    return out;
  }

  envLabel(id) { return VOICE_ENV[id]?.label || id; }
}
