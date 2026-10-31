// Vozes espaciais dos veículos (no barramento de efeitos do AudioEngine), usando a síntese de sound.js:
// motor (partida e desligamento nas transições), rotor, hélice, popa, zumbido psíquico, skate,
// pneu cantando, bip de ré, sirene, buzinas (segurar = continua tocando) e sons pontuais (portas,
// travas, freio a ar, laser). No máximo MAX_VOICES motores tocam ao mesmo tempo (os mais próximos).
import {
  createEngineVoice, createDroneVoice, createRollVoice, createSiren, createBeeper, startHorn, playClip, realRpm, ENGINES, HORNS,
} from './sound.js';

const MAX_VOICES = 6;
const SPEED_OF_SOUND = 343;

export class VehicleAudio {
  constructor(app) {
    this.app = app;
    this.chains = new Map();   // id → { input, pan, voices... }
    this.horns = new Map();    // id → { h, until }
    this.sirens = new Map();   // id → siren
    this._rank = 0;
  }
  get ctx() { const c = this.app.audio?.context; return c && c.state === 'running' ? c : null; }
  get bus() { return this.app.audio?.buses?.effects || null; }

  /** Cadeia espacial do veículo (criada sob demanda). */
  _chain(id, pos) {
    let c = this.chains.get(id);
    const ctx = this.ctx;
    if (!c) {
      if (!ctx || !this.bus) return null;
      const pan = ctx.createPanner();
      pan.panningModel = 'equalpower';
      pan.distanceModel = 'inverse';
      pan.refDistance = 5; pan.maxDistance = 160; pan.rolloffFactor = 1.1;
      const input = ctx.createGain();
      input.connect(pan); pan.connect(this.bus);
      c = { id, pan, input, eng: null, skid: null, beep: null, roll: null, dist: 0, on: false, lastSet: 0, lastPos: null };
      this.chains.set(id, c);
    }
    if (pos) this._setPos(c, pos);
    return c;
  }
  _setPos(c, pos) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime, p = c.pan;
    const x = pos.x ?? pos[0], y = pos.y ?? pos[1], z = pos.z ?? pos[2];
    if (p.positionX) { p.positionX.setTargetAtTime(x, t, 0.03); p.positionY.setTargetAtTime(y, t, 0.03); p.positionZ.setTargetAtTime(z, t, 0.03); }
    else p.setPosition(x, y, z);
  }

  /**
   * Atualiza o som contínuo de um veículo (chamar a cada quadro para os veículos audíveis).
   * kind: id de ENGINES | 'drone' | 'skate' | null · st = { on, rpm (0..1), load, speed, slip, reverse,
   * beeper, dist, evt ('start'|'stop'|null), k (Doppler), surface }
   */
  update(id, kind, pos, st) {
    const ctx = this.ctx;
    if (!ctx || !this.bus) return;
    const c = this._chain(id, pos);
    if (!c) return;
    c.dist = st.dist ?? 0;
    c.seen = ctx.currentTime;
    const t = ctx.currentTime;
    // ---- motor / zumbido / rolamento
    if (kind && ENGINES[kind]) {
      if (c.eng && c.engKind !== kind) { c.eng.dispose(t); c.eng = null; }
      const wantOn = !!st.on;
      if (wantOn && !c.eng && !c.muted) {
        c.eng = this.app.audio?.sfxEngineVoice?.(ctx, c.input, kind) || createEngineVoice(ctx, c.input, kind); c.engKind = kind; // V5: motor trocado pelo mestre
        if (st.evt === 'start') { c.startUntil = t + c.eng.starter(t + 0.05); }
        else { c.eng.set(realRpm(kind, st.rpm), st.load, t, 1, 0.01); c.eng.fadeIn(t, 0.3); c.startUntil = 0; }
        c.on = true;
      } else if (wantOn && c.eng && !c.on) {
        c.startUntil = t + c.eng.starter(t + 0.05); c.on = true;
      } else if (!wantOn && c.eng && c.on) {
        c.on = false;
        if (st.evt === 'stop') { const d = c.eng.shutdown(t); const e = c.eng; c.eng = null; setTimeout(() => e.dispose(), d * 1000 + 100); }
        else { c.eng.dispose(t, 0.4); c.eng = null; }
      }
      if (c.eng && c.on && t > (c.startUntil || 0) && t - c.lastSet > 0.033) {
        c.lastSet = t;
        c.eng.set(realRpm(kind, st.rpm), st.load, t, st.k || 1);
        if (ENGINES[kind].water) c.eng.setSpeed(st.speed || 0, t);
      }
    } else if (kind === 'drone') {
      if (!c.drone) c.drone = createDroneVoice(ctx, c.input);
      c.drone.set(st.on ? 1 : 0.4, st.speed || 0, t);
    } else if (kind === 'skate' || kind === 'roll') {
      if (!c.roll) c.roll = createRollVoice(ctx, c.input, 'skate');
      c.roll.set(Math.min(1, Math.abs(st.speed || 0) / 8) * (st.air ? 0 : 1), t, st.k || 1);
    }
    // ---- pneu cantando (asfalto/pedra)
    const sq = Math.max(0, (st.slip || 0) - 2.2) * 0.12 * (st.surface === 'grass' || st.surface === 'dirt' || st.surface === 'sand' || st.surface === 'snow' ? 0.25 : 1);
    if (sq > 0.02 && !c.skid) c.skid = createRollVoice(ctx, c.input, 'skid');
    if (c.skid) {
      c.skid.set(Math.min(1, sq), t);
      if (sq < 0.01) { c.skidQuiet = (c.skidQuiet || 0) + 1; if (c.skidQuiet > 120) { c.skid.dispose(t); c.skid = null; c.skidQuiet = 0; } } else c.skidQuiet = 0;
    }
    // ---- bip de ré
    if (st.beeper) {
      const on = !!st.reverse && !!st.on;
      if (on && !c.beep) c.beep = createBeeper(ctx, c.input);
      if (c.beep) c.beep.tick(on, t);
    }
    if ((this._rank += 1) % 30 === 0) this._limitVoices();
  }

  /** Mantém só os motores mais próximos tocando. */
  _limitVoices() {
    const list = [...this.chains.values()].filter(c => c.eng || c.drone).sort((a, b) => a.dist - b.dist);
    list.forEach((c, i) => {
      const mute = i >= MAX_VOICES;
      if (mute && !c.muted) { c.muted = true; if (c.eng) { c.eng.dispose(); c.eng = null; c.on = false; } }
      else if (!mute) c.muted = false;
    });
  }

  /** Fator Doppler para a fonte em `pos` andando com velocidade `vel` (Vector3) em relação ao ouvinte. */
  doppler(pos, vel, listenerPos, listenerVel = null) {
    const dx = listenerPos.x - pos.x, dy = listenerPos.y - pos.y, dz = listenerPos.z - pos.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const vs = (vel.x * dx + vel.y * dy + vel.z * dz) / d;           // fonte se aproximando > 0
    const vl = listenerVel ? -(listenerVel.x * dx + listenerVel.y * dy + listenerVel.z * dz) / d : 0;
    const k = (SPEED_OF_SOUND + vl) / (SPEED_OF_SOUND - Math.max(-120, Math.min(120, vs)));
    return Math.max(0.75, Math.min(1.3, k));
  }

  stop(id) {
    const c = this.chains.get(id);
    if (!c) return;
    this.chains.delete(id);
    const t = this.ctx?.currentTime ?? 0;
    try { c.eng?.dispose(t); c.drone?.dispose(t); c.roll?.dispose(t); c.skid?.dispose(t); c.beep?.dispose(t); } catch { }
    this.siren(id, null);
    this.horn(id, null, null, false);
    setTimeout(() => { try { c.pan.disconnect(); } catch { } }, 800);
  }
  stopAll() { for (const id of [...this.chains.keys()]) this.stop(id); }
  /** Silencia só o motor (ex.: longe demais), mantendo a cadeia. */
  quiet(id) {
    const c = this.chains.get(id);
    if (!c) return;
    const t = this.ctx?.currentTime ?? 0;
    if (c.eng) { c.eng.dispose(t, 0.3); c.eng = null; c.on = false; }
    if (c.drone) { c.drone.dispose(t); c.drone = null; }
    if (c.roll) { c.roll.dispose(t); c.roll = null; }
    if (c.skid) { c.skid.dispose(t); c.skid = null; }
    if (c.beep) { c.beep.dispose(t); c.beep = null; }
  }

  /** Buzina: on = true começa (segue até on = false; no máximo 6 s). kind: id de HORNS ou {url}. */
  horn(id, pos, kind, on = true) {
    const ctx = this.ctx;
    const cur = this.horns.get(id);
    if (!on) {
      if (cur) { this.horns.delete(id); try { cur.h?.stop(ctx?.currentTime); } catch { } }
      return;
    }
    if (!ctx || !this.bus) return;
    if (cur && ctx.currentTime < cur.until) return;
    // registro de sons do mestre (V5): "veiculo.buzina.<tipo>" — arquivo, outro som, volume ou mudo
    const hr = typeof kind === 'string' || !kind ? this.app.audio?.sfxAt?.('buzina', HORNS[kind] ? kind : 'car') : null;
    if (hr && (hr.mute || hr.url || hr.synth || hr.volume <= 0)) {
      this.app.audio.sfxRoute(hr, { position: pos ? [pos.x ?? pos[0], pos.y ?? pos[1], pos.z ?? pos[2]] : undefined, volume: 1, refDistance: 6, maxDistance: 140 });
      this.horns.set(id, { h: null, until: ctx.currentTime + 0.5 });
      return;
    }
    if (typeof kind === 'object' && kind?.url) {
      this.app.audio?.playOneShot(kind.url, { position: pos ? [pos.x ?? pos[0], pos.y ?? pos[1], pos.z ?? pos[2]] : undefined, volume: kind.volume ?? 1, refDistance: 6, maxDistance: 140 });
      this.horns.set(id, { h: null, until: ctx.currentTime + 0.5 });
      return;
    }
    const c = this._chain(id, pos);
    if (!c) return;
    let dest = c.input;
    if (hr) { dest = ctx.createGain(); dest.gain.value = hr.volume; dest.connect(c.input); setTimeout(() => { try { dest.disconnect(); } catch { } }, 8000); }
    const h = startHorn(ctx, dest, HORNS[kind] ? kind : 'car', ctx.currentTime + 0.01);
    const entry = { h, until: ctx.currentTime + (h.dur || 0.1) };
    this.horns.set(id, entry);
    if (h.dur) setTimeout(() => { if (this.horns.get(id) === entry) this.horns.delete(id); }, h.dur * 1000);
    else setTimeout(() => { if (this.horns.get(id) === entry) this.horn(id, null, null, false); }, 6000);
  }

  /** Sirene: mode 'wail'|'yelp'|'hilo' ou null para desligar. */
  siren(id, mode, pos = null, k = 1) {
    const ctx = this.ctx;
    let s = this.sirens.get(id);
    if (!mode || !ctx) { if (s) { this.sirens.delete(id); try { s.dispose(); } catch { } } return; }
    const c = this._chain(id, pos);
    if (!c) return;
    if (!s) { s = createSiren(ctx, c.input, mode); s.on(); this.sirens.set(id, s); }
    if (s.mode !== mode) { s.mode = mode; s.tick(ctx.currentTime, k); }
    else s.tick(ctx.currentTime, k);
  }

  /** Som pontual na posição (portas, travas, freio a ar, laser...). */
  clip(kind, pos, opts = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.bus) return;
    // registro de sons do mestre (V5): "veiculo.<som>" — arquivo, volume ou mudo
    const rec = this.app.audio?.sfxAt?.('veic', kind);
    if (rec) {
      const k = this.app.audio.sfxRoute(rec, { position: pos ? [pos.x ?? pos[0], pos.y ?? pos[1], pos.z ?? pos[2]] : undefined, volume: opts.volume ?? 1, refDistance: opts.ref ?? 3, maxDistance: 80 });
      if (!k) return;
      opts = { ...opts, volume: (opts.volume ?? 1) * k };
    }
    const pan = ctx.createPanner();
    pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse';
    pan.refDistance = opts.ref ?? 3; pan.maxDistance = 80; pan.rolloffFactor = 1.2;
    if (pos) { const x = pos.x ?? pos[0], y = pos.y ?? pos[1], z = pos.z ?? pos[2]; if (pan.positionX) { pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z; } else pan.setPosition(x, y, z); }
    pan.connect(this.bus);
    const d = playClip(ctx, pan, kind, ctx.currentTime + 0.005, opts);
    setTimeout(() => { try { pan.disconnect(); } catch { } }, d * 1000 + 400);
  }
}
