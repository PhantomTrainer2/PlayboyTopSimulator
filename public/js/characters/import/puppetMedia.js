// Mídia de token 'puppet' (personagem a partir de PNG): funciona como a 'doll' dos personagens pintados —
// 8 lados, animação pelo estado do token (andar/correr/furtivo/bêbado/escalar/pular/cair, poses sentar,
// deitar, agachar, nadar, montar, dirigir, carregar, morrer, ataques e animações de uma vez sincronizadas),
// nível de detalhe pela altura na tela, placa do nome na altura da cabeça e sombra com recorte (o núcleo usa
// a mesma textura no material de profundidade). Os quadros vêm do worker (service.js); a CanvasTexture só
// é atualizada quando o quadro muda.
//   media = { type:'puppet', v:1, src, joints, hem, shape, back, backFlip, adjust, height, aspect, url (retrato), name }
import * as THREE from 'three';
import { ANIMS, resolveAnim, frameData, defaultD, sitAnimFor, styledGait, floorSitAnim } from '../anims.js';
import { puppetService, modelKey, PuppetService } from './service.js';
import { poseBones } from './pose.js';
import { BONES } from './model.js';
import { handLocalFromJoints } from '../../engine/handAnchor.js';
import { hashStr } from './geom.js';
import { airSignals } from '../airSignals.js'; // V7 (14): rampa/ponte/degrau não é pulo
import { applyAimPose } from '../aimPose.js'; // V7 (1): mira/olhar ("jogo de cintura")
import { attackAnimFor, hurtAnimFor } from '../combatAnims.js'; // V7 (44)
import { weaponCategory } from '../../gore/config.js';
import { CONTACT, animDuration } from '../../engine/tokenAnimator.js'; // W4 (44): sincronia do impacto

export const PUPPET_POSES = ['crouch', 'sit', 'sit_floor', 'lie', 'sleep', 'dead', 'swim', 'ride', 'drive', 'carry'];
export const FRAME = { units: 1.25, ground: 0.025 };
export const LODS = [128, 256, 448, 768];
export const DIR_THETA = [0, 45, 90, 135, 180, -135, -90, -45].map(d => d * Math.PI / 180);
// W4 (44): sincronia do golpe — o evento de impacto do TokenAnimator (CONTACT × duração) cai no meio do quadro de contato da animação do boneco
const SYNC_TRACKS = new Set(['attack-slash', 'attack-thrust', 'attack-overhead']);
function syncRate(track, anim, dur) {
  const def = ANIMS[resolveAnim(anim)], ev = (CONTACT[track] || 0) * (dur || animDuration(track)); // dur = duração da trilha (carry.js usa 0,42)
  if (!def || def.contact == null || !(ev > 0)) return 1;
  const at = (Math.round(def.contact * (def.frames - 1)) + 0.5) / def.fps;
  return Math.max(0.4, Math.min(2.3, at / ev)); // W4 (44): 0,4–2,3 cobre lança por cima (bruto 0,42 com contato q3) e heavy+thrust (2,20)
}
const TRACK_MAP = { 'attack-slash': 'attack_slash', 'attack-thrust': 'attack_thrust', 'attack-overhead': 'attack_overhead', 'attack-ranged': 'shoot', cast: 'cast', hit: 'hurt', 'hit-heavy': 'hurt', dodge: 'dodge', victory: 'cheer', fear: 'hurt', bow: 'wave' };
const LOCOMOTION = new Set(['idle', 'walk', 'run', 'sneak', 'crouch', 'crouch_walk', 'drunk', 'drunk_idle', 'climb', 'climb_idle', 'hang', 'fall']);
const _v = new THREE.Vector3();
function parseLimbs(v) {
  if (!v) return {};
  if (typeof v === 'string') { const s = new Set(v.split(',')); return { armL: s.has('aL'), armR: s.has('aR'), legL: s.has('lL'), legR: s.has('lR'), head: s.has('h') }; }
  return { armL: !!v.armL, armR: !!v.armR, legL: !!v.legL, legR: !!v.legR, head: !!v.head };
}

/** Preferências locais (qualidade) — as mesmas faixas dos personagens pintados. */
export const prefs = (() => { let p = { quality: 'high' }; try { p = { ...p, ...JSON.parse(localStorage.getItem('vtt:puppets') || '{}') }; } catch { } return p; })();
export function savePrefs() { try { localStorage.setItem('vtt:puppets', JSON.stringify(prefs)); } catch { } }
export const QUALITY_MAX = { low: 256, medium: 448, high: 768 };

/** Tamanho do token para a mídia: [largura, altura] do quadro (altura = 1,25 × corpo). */
export function puppetTokenSize(media) {
  const H = +(((media?.height || 1.75)) * FRAME.units).toFixed(3);
  return [+(H * (media?.aspect || 0.72)).toFixed(3), H];
}

/** Medidas no formato do esqueleto dos personagens (só o que o IK das pernas usa), a partir do boneco. */
function dFromRig(rig) {
  const base = defaultD();
  if (!rig) return base;
  const L = rig.lens, P = rig.restPos;
  const thigh = (L.thighL + L.thighR) / 2, shin = (L.shinL + L.shinR) / 2;
  return { ...base, thigh, shin, hipY: P.pelvis[1] + 0.018, hipJX: Math.max(0.02, (Math.abs(P.thighL[0] - P.pelvis[0]) + Math.abs(P.thighR[0] - P.pelvis[0])) / 2), ankleH: ((rig.ankleH?.L ?? 0.04) + (rig.ankleH?.R ?? 0.04)) / 2, footL: rig.footL || base.footL };
}

export class PuppetController {
  constructor(app, view, media) {
    this.app = app;
    this.view = view;
    this.svc = puppetService();
    this.lod = 0; this.lodWant = 0; this.lodT = 0;
    this.canvas = null; this.tex = null;
    this.drawnKey = ''; this.fbKey = null;
    this.speed = 0; this.vy = 0; this.lastPos = null;
    this.lie = 0; this.clock = 0; this.curAnim = 'idle';
    this.local = null; this.air = null;
    this.seenTracks = new WeakSet();
    this.phase = (hashStr(view.e.id || 'x') % 1000) / 1000 * 4;
    this.offsets = new Map();
    this.setMedia(media);
    this._makeTexture(LODS[1]);
    this._placeholder();
  }

  get isPuppet() { return true; }
  get poses() { return PUPPET_POSES; }
  handlesPose(p) { return PUPPET_POSES.includes(p); }

  setMedia(media) {
    if (this.model) this.svc.release(this.model.key);
    this.media = media;
    this.aspect = media.aspect || 0.72;
    this.mk = modelKey(media);
    this.model = this.svc.acquire(media);
    this.model.promise?.then(() => { this.D = dFromRig(this.model.rig); this.offsets.clear(); this.drawnKey = ''; }).catch(() => { });
    this.adjust = media.adjust || null;
    this.dirty = true;
  }
  markDirty() { this.dirty = true; }

  _refresh() {
    const e = this.view.e;
    const eq = e.equipped;
    let armed = null;
    if (eq?.weaponId && eq.drawn !== false) {
      try {
        const def = this.app.arms?.resolve?.(eq.weaponId);
        const k = def?.kind;
        armed = !def ? 'blade' : k === 'firearm' ? ((def.automatic || (def.range || 0) > 50 || /fuzil|rifle|escopeta|shotgun|sub/i.test(def.name || '')) ? 'gun2' : 'gun') : k === 'bow' ? 'bow' : k === 'magic' ? 'pole' : 'blade';
      } catch { armed = 'blade'; }
    }
    this.armed = armed || this.media.armed || null;
    // V7 (44): categoria da arma (golpes e finalizações próprios)
    let wdef = null;
    if (eq?.weaponId && eq.drawn !== false) { try { wdef = this.app.arms?.resolve?.(eq.weaponId) || null; } catch { wdef = null; } }
    this.weaponCat = wdef ? weaponCategory(wdef) : ({ blade: 'long', gun: 'pistol', gun2: 'rifle', bow: 'rifle', pole: 'spear' }[this.armed] || 'unarmed');
    // membros perdidos (pacote E): a parte some do desenho ('aL,aR,lL,lR,h' ou objeto)
    const lb = parseLimbs(e.limbs);
    this.hide = ['armL', 'armR', 'legL', 'legR'].filter(k => lb[k]);
    const ad = this.adjust ? JSON.stringify(this.adjust) : '';
    this.acc = (this.media.acc || []).filter(a => a && a.id && a.id !== 'none');
    const ak = this.acc.length ? hashStr(JSON.stringify(this.acc)).toString(36) : '';
    this.flags = (this.armed || '-') + (this.hide.length ? '|' + this.hide.join(',') : '') + (ad ? '|' + hashStr(ad).toString(36) : '') + (ak ? '|A' + ak : '');
    this.offsets.clear();
    this._handCache?.clear();
    this.dirty = false;
    this.drawnKey = '';
  }

  _makeTexture(H) {
    const W = Math.round(H * this.aspect);
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const old = this.tex, oldCanvas = this.canvas;
    this.canvas = cv; this.ctx2d = cv.getContext('2d'); this.tex = tex; this.lod = H;
    if (oldCanvas) { try { this.ctx2d.drawImage(oldCanvas, 0, 0, W, H); tex.needsUpdate = true; } catch { } }
    this.drawnKey = ''; this.fbKey = null;
    const mesh = this.view.mesh;
    if (mesh && old) {
      const mat = mesh.material;
      if (mat.map === old) mat.map = tex;
      if (mat.emissiveMap === old) mat.emissiveMap = tex;
      if (mesh.customDepthMaterial?.map === old) mesh.customDepthMaterial.map = tex;
      if (mesh.customDistanceMaterial?.map === old) mesh.customDistanceMaterial.map = tex;
      if (this.view.tex === old) this.view.tex = tex;
      old.dispose();
    }
    return tex;
  }

  /** Enquanto o boneco é montado: a própria imagem de frente, no lugar certo do quadro (nunca nasce invisível). */
  _placeholder() {
    const m = this.media;
    if (!m.src) return;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (this.everDrawn || !this.canvas) return;
      const c = this.ctx2d, W = this.canvas.width, H = this.canvas.height;
      const k = H / FRAME.units;
      const top = (m.joints?.headTop?.[1] ?? 0) * img.height;
      const bodyPx = Math.max(1, img.height - top);
      const s = k / bodyPx;
      const ax = (m.joints?.pelvis?.[0] ?? 0.5) * img.width;
      c.clearRect(0, 0, W, H);
      c.drawImage(img, W / 2 - ax * s, H - FRAME.ground * k - img.height * s, img.width * s, img.height * s);
      this.tex.needsUpdate = true;
    };
    img.src = m.src;
  }

  play(name, opts = {}) {
    const n = resolveAnim(name);
    this.local = { anim: n, t: 0, dur: ANIMS[n].frames / ANIMS[n].fps, hold: opts.hold ?? !!ANIMS[n].hold, rate: opts.rate || 1, src: opts.src || 'local', name };
  }
  _endViewShot() { const v = this.view; if (v.oneShot) { v.oneShot = false; v.animState = 'idle'; v.animTime = 0; } }

  // ---------------------------------------------------------------- pulo / queda (igual aos personagens pintados)
  _airState(dt, trigger) {
    const v = this.view;
    const st = v.animState;
    const addonAir = !v.oneShot && (st === 'jump' || st === 'fall');
    // V7 (14): escada, rampa, ponte e degrau são andar (V5, 28: escada) — airSignals.js
    const sig = airSignals(this.app, v, this.vy, this.speed, dt, this._airMem ||= {});
    const rising = sig.rising, falling = sig.falling;
    const y = v.displayPos?.y ?? 0;
    if (!this.air && (trigger || rising || falling || addonAir)) { this.air = { t: 0, still: 0, takeoff: trigger || rising || st === 'jump', y0: y, fell: false }; this.local = null; }
    const A = this.air;
    if (!A) return null;
    A.t += dt;
    if ((this.vy < -0.8 && sig.moving) || falling) A.fell = true;
    const airborne = rising || falling || addonAir || sig.moving;
    if (airborne) A.still = 0; else A.still += dt;
    const takeoffDur = ANIMS.jump.frames / ANIMS.jump.fps * 0.45;
    const grounded = A.still > 0.09 && A.t > takeoffDur + 0.06 && (A.fell || y <= A.y0 + 0.05);
    if (A.t > 3.5 || grounded) {
      this.air = null;
      if (v.animState === 'jump' || v.animState === 'fall') this._endViewShot();
      this.play('land', { rate: this.speed > 1.2 ? 1.7 : 1, src: 'land' });
      return { anim: 'land', t: 0 };
    }
    if (A.takeoff && A.t < takeoffDur) return { anim: 'jump', t: A.t };
    if (falling || st === 'fall' || A.fell) return { anim: 'fall' };
    return { anim: 'jump', t: 99 };
  }

  _chooseAnim(dt) {
    const v = this.view, e = v.e;
    const pose = e.pose || '';
    const moving = !v._gkFly && (this.speed > 0.25 || (v.dragging && this.speed > 0.05)); // V7 (44): arremessado na finalização não anda
    const st = this.app.arms?.animator?.state?.get?.(e.id);
    if (st?.tracks) for (const tr of st.tracks) if (!this.seenTracks.has(tr)) { this.seenTracks.add(tr); const m = attackAnimFor(tr.name, this.weaponCat) || hurtAnimFor(tr.name, tr.dir, e.facing) || TRACK_MAP[tr.name]; if (m) this.play(m, SYNC_TRACKS.has(tr.name) ? { rate: syncRate(tr.name, m, tr.dur) } : undefined); } // V7 (44) · W4 (44): rate = quadro de contato no instante do impacto
    const animatorDown = !!st?.down && st.down.target === 1;
    let jumpTrigger = false;
    if (v.oneShot && v.animState && !['death', 'idle', 'walk'].includes(v.animState)) {
      let n = resolveAnim(v.animState);
      if (n === 'sit' && e.furniture?.id && !e.vehicleId) n = sitAnimFor(this.app.store.entity(e.furniture.id), e); // V5 (27/98)
      else if (n === 'sit_floor') n = floorSitAnim(e); // V5 (97)
      if (n === 'jump') { jumpTrigger = !this.air; this._endViewShot(); }
      else if (n === 'land') this._endViewShot();
      else if (!this.local || this.local.src !== 'view' || this.local.name !== v.animState) this.local = { anim: n, t: 0, dur: ANIMS[n].frames / ANIMS[n].fps, src: 'view', name: v.animState, hold: !!ANIMS[n].hold, rate: 1 };
    }
    if (this.local) {
      const L = this.local;
      L.t += dt * (L.rate || 1);
      if (L.t >= L.dur) {
        let end = !L.hold;
        if (L.hold) end = moving || L.t > L.dur + (ANIMS[L.anim].holdMax ?? (L.anim === 'death' ? Infinity : 6)) || (pose && pose !== 'stand');
        if (end && L.anim === 'drunk_fall' && (e.drunk || 0) >= 0.95 && !pose) end = false; // caído de bêbado: fica no chão (V5)
        if (end) {
          if (L.src === 'view') this._endViewShot();
          const after = ANIMS[L.anim].falls && L.hold && !pose && ANIMS.get_up ? 'get_up' : null;
          this.local = null;
          if (after) this.play(after, { src: 'auto' });
        }
      }
    }
    const dead = v.animState === 'death' || pose === 'dead' || animatorDown;
    if (dead) {
      this.air = null;
      // V5 (82, pacote R): morte por cenário (sentado, veículo, de bruços, água)
      const da = this.app.deathAnims?.(v) || null, dA = da?.death || 'death', dD = da?.dead || 'dead';
      if (this.curAnim !== dA && this.curAnim !== dD) return { anim: dA, down: animatorDown };
      if (this.curAnim === dA && this.clock < ANIMS[dA].frames / ANIMS[dA].fps) return { anim: dA, down: animatorDown };
      return { anim: dD, down: animatorDown };
    }
    if ((!pose || pose === 'stand' || pose === 'crouch') && !e.vehicleId && !e.mountId && !e.climbing) {
      const a = this._airState(dt, jumpTrigger);
      if (a) return a;
    } else this.air = null;
    if (this.local) return { anim: this.local.anim, t: this.local.t };
    if (e.climbing) return { anim: resolveAnim(e.climbing.hang ? 'hang' : (moving || (v.act?.climbMove > 0)) ? 'climb' : 'climb_idle') };
    switch (pose) {
      case 'crouch': return { anim: moving ? 'crouch_walk' : 'crouch' };
      case 'sit': { const b = e.furniture?.id && !e.vehicleId ? sitAnimFor(this.app.store.entity(e.furniture.id), e) : 'sit'; return { anim: this.app.social?.seatAnim?.(v, e, b) || b }; } // V6 (13): conversando sentado · V7 (W1b): cliente comendo (sem social, o hook decide)
      case 'sit_floor': { const b = floorSitAnim(e); return { anim: e.social ? (this.app.social?.seatAnim?.(v, e, b) || b) : b }; } // V5 (97) · V6 (13)
      case 'lie': case 'sleep': case 'swim': case 'ride': case 'drive': return { anim: resolveAnim(pose) };
      case 'carry': { const mode = e.carry?.mode || e.carry?.style; return { anim: resolveAnim(mode === 'shoulder' ? 'carry_shoulder' : mode === 'back' ? 'carry_back' : 'carry') }; }
      default: break;
    }
    // V5 (pacote K): dançando, encostado, conversando (parado; andar encerra)
    if (!moving) { const so = this.app.social?.animFor?.(v, e); if (so) return so; }
    const want = v.animState;
    const rw = want ? resolveAnim(want) : null;
    if (rw && want !== 'idle' && want !== 'walk' && want !== 'run' && rw !== 'idle' && !(moving && LOCOMOTION.has(rw))) return { anim: rw };
    const drunk = (e.drunk || 0) > 0.35;
    if (moving) {
      if (drunk) return { anim: resolveAnim('drunk') };
      if ((e.gait || '') === 'sneak') return { anim: resolveAnim('sneak') };
      if (e.gait === 'run' || v.dragRun || this.speed > 3.0 || want === 'run') return { anim: styledGait('run', e) }; // V5 (99)
      return { anim: styledGait('walk', e) };
    }
    return { anim: drunk ? resolveAnim('drunk_idle') : 'idle' };
  }

  /** Pose de um quadro (com o IK das pernas nas medidas deste boneco). */
  poseOf(anim, frame, aim = '') {
    const pose = frameData(anim, frame, { armed: this.armed, D: this.D }).pose;
    return aim ? applyAimPose(pose, aim) : pose; // V7 (1)
  }

  _offsets(anim) {
    let o = this.offsets.get(anim);
    if (o) return o;
    const def = ANIMS[anim];
    o = { seat: 0, top: null };
    const rig = this.model?.rig;
    if (rig && def) {
      const B = poseBones(rig, this.poseOf(anim, def.loop ? 0 : def.frames - 1));
      const head = B.O[3], rh = B.R[3];
      const hl = Math.max(0.08, (rig.headTop?.[1] ?? 0.95) - rig.restPos.head[1]);
      if (def.seat) o.seat = Math.max(0, B.O[0][1] - (def.seatH ?? 0.055)); // V5 (97)
      o.top = head[1] + rh[4] * hl * 1.05;
    }
    this.offsets.set(anim, o);
    return o;
  }

  // ---------------------------------------------------------------- por quadro
  tick(view, dt, t, camera) {
    if (this.dirty) this._refresh();
    const mesh = view.mesh;
    if (!mesh) return;
    dt = Math.min(0.1, Math.max(0, dt));
    if (view._hitStop && performance.now() < view._hitStop) dt = 0; // V7 (44): "hit stop" no impacto
    const p = view.displayPos;
    if (this.lastPos && dt > 0) {
      const dx = p.x - this.lastPos.x, dz = p.z - this.lastPos.z, dy = p.y - this.lastPos.y;
      this.speed += (Math.min(Math.hypot(dx, dz) / dt, 20) - this.speed) * Math.min(1, dt * 8);
      this.vy += (dy / dt - this.vy) * Math.min(1, dt * 10);
    } else this.lastPos = new THREE.Vector3();
    this.lastPos.copy(p);
    const ch = this._chooseAnim(dt);
    if (this.app.condAnim) ch.anim = this.app.condAnim(view, ch.anim); // V5 (112): mancar/tremer/braço ferido… compostos sobre a animação
    if (ch.anim !== this.curAnim) { this.curAnim = ch.anim; this.clock = 0; }
    const def = ANIMS[this.curAnim];
    const nat = def.speed ? def.speed * ((this.media.height || 1.76) / 1.76) : 0;
    this.clock += dt * (nat ? Math.max(0.6, Math.min(1.7, this.speed / nat)) : 1);
    const at = ch.t != null ? ch.t : this.clock;
    let frame;
    if (def.loop) frame = Math.floor((at + (def.phase || ['idle', 'sit', 'sit_arms', 'crouch', 'drunk_idle'].includes(this.curAnim) ? this.phase : 0)) * def.fps) % def.frames;
    else frame = Math.min(def.frames - 1, Math.floor(at * def.fps));
    if (this.lod <= LODS[0] && def.loop && def.frames >= 12) frame -= frame % 2;
    // V7 (1): andando para trás mirando, o ciclo da passada toca ao contrário; mira/olhar entram na chave do quadro
    if (def.loop && def.speed && this.app.aim?.backOf?.(view.e.id)) frame = def.frames - 1 - frame;
    const aimC = this.app.aim?.codeFor?.(view, this) || '';
    this._aimNow = aimC;
    this._flagsNow = aimC ? this.flags + '|' + aimC : this.flags;
    camera.getWorldPosition(_v);
    const f = view.e.facing || 0;
    const pose = view.e.pose || '';
    // V7 (T, 20): freeLie = vítima viva no chão (cena em loop)
    const lyingAnim = (!!def.lying && (def.freeLie || pose === 'lie' || pose === 'sleep' || pose === 'dead' || this.curAnim === 'lie' || this.curAnim === 'sleep' || (this.curAnim === 'dead' && pose === 'dead'))) || (this.curAnim === 'death' && pose === 'dead');
    let dir = 0;
    if (def.lying && def.prone) dir = 4; // V5 (82): de bruços — vista de costas
    else if (!def.lying) {
      let th = -(Math.atan2(_v.z - p.z, _v.x - p.x) - f);
      while (th > Math.PI) th -= Math.PI * 2;
      while (th < -Math.PI) th += Math.PI * 2;
      dir = ((Math.round(th / (Math.PI / 4)) % 8) + 8) % 8;
    }
    const lod = this._chooseLod(view, camera, dt);
    if (lod !== this.lod) this._makeTexture(lod);
    const HF = this._hf || (this._hf = { anim: '', frame: 0, dir: 0 });
    HF.anim = this.curAnim; HF.frame = frame; HF.dir = dir; HF.aim = aimC; // V5 (32): mão do quadro atual (handLocal)
    if (this.model.state === 'ready') {
      const key = PuppetService.frameKey(this.mk, dir, this.curAnim, frame, this.lod, this._flagsNow);
      if (key !== this.drawnKey) {
        const e = this.svc.get(key);
        if (e) { this._draw(e); this.drawnKey = key; this.everDrawn = true; }
        else { this.svc.request(this._job(key, dir, this.curAnim, frame), 0); this._fallback(dir, frame); }
      }
      if (def.frames > 1) for (let k = 1; k <= 2; k++) {
        const nf = def.loop ? (frame + k) % def.frames : Math.min(def.frames - 1, frame + k);
        const nk = PuppetService.frameKey(this.mk, dir, this.curAnim, nf, this.lod, this._flagsNow);
        if (!this.svc.has(nk)) this.svc.request(this._job(nk, dir, this.curAnim, nf), k);
      }
    }
    if ((view.e.billboard || 'y') === 'y') this._placeMesh(view, mesh, def, lyingAnim && !ch.down, f, dt);
  }

  /** Mão do quadro atual (V5, 32) — mesmo formato da DollController.handLocal (ossos deste boneco). */
  handLocal(side = 'R') {
    const H = this._hf, rig = this.model?.rig;
    if (!H || !rig || !ANIMS[H.anim]) return null;
    const ck = H.anim + '|' + H.frame + '|' + side + '|' + (H.aim || '');
    this._handCache ||= new Map();
    let J = this._handCache.get(ck);
    if (!J) {
      const bones = poseBones(rig, this.poseOf(H.anim, H.frame, H.aim || ''));
      const i = BONES.indexOf(side === 'L' ? 'handL' : 'handR');
      if (i < 0) return null;
      const W = bones.O[i], r = bones.R[i], len = rig.lens?.[side === 'L' ? 'handL' : 'handR'] || 0.1;
      J = { W, T: [W[0] - r[1] * len, W[1] - r[4] * len, W[2] - r[7] * len], Rw: r };
      if (this._handCache.size > 400) this._handCache.clear();
      this._handCache.set(ck, J);
    }
    return handLocalFromJoints(J.W, J.T, J.Rw, DIR_THETA[H.dir], false, FRAME.units, FRAME.ground, this._hl || (this._hl = {}));
  }

  _job(key, dir, anim, frame) {
    const H = this.lod, W = Math.round(H * this.aspect);
    return { key, model: this.mk, theta: DIR_THETA[dir], pose: this.poseOf(anim, frame, this._aimNow || ''), W, H, adjust: this.adjust, hide: this.hide, acc: this.acc };
  }

  _fallback(dir, frame) {
    const def = ANIMS[this.curAnim];
    const n = def.frames;
    const tries = [];
    for (const d of [-1, -2, 1, -3, 2]) { const ff = def.loop ? ((frame + d) % n + n) % n : frame + d; if (ff >= 0 && ff < n) tries.push([dir, ff, this.lod]); }
    for (const L of LODS) if (L !== this.lod) tries.push([dir, frame, L]);
    tries.push([dir, 0, this.lod]);
    for (const [d, ff, L] of tries) {
      const k = PuppetService.frameKey(this.mk, d, this.curAnim, ff, L, this._flagsNow ?? this.flags);
      const e = this.svc.cache.get(k);
      if (e) { if (this.fbKey !== k) { this._draw(e); this.fbKey = k; } this.drawnKey = ''; this.everDrawn = true; return; }
    }
  }

  _draw(e) {
    const c = this.ctx2d, W = this.canvas.width, H = this.canvas.height;
    c.clearRect(0, 0, W, H);
    c.drawImage(e.img, 0, 0, W, H);
    this.tex.needsUpdate = true;
  }

  _chooseLod(view, camera, dt) {
    const h = view.e.size?.[1] || 2.2;
    const vh = this.app.engine?.renderer?.domElement?.height || 900;
    let px;
    if (camera.isPerspectiveCamera) {
      const d = Math.max(0.3, camera.position.distanceTo(view.displayPos));
      px = h / (2 * d * Math.tan(camera.fov * Math.PI / 360)) * vh;
    } else px = h * (camera.zoom || 1) * vh / Math.max(0.01, (camera.top - camera.bottom));
    const cap = QUALITY_MAX[prefs.quality] || 768;
    let want = LODS[LODS.length - 1];
    for (const L of LODS) if (L >= px * 1.05) { want = L; break; }
    want = Math.min(want, cap);
    if (want > this.lod) return want;
    if (want < this.lod) {
      if (this.lodWant !== want) { this.lodWant = want; this.lodT = 0; }
      this.lodT += dt;
      if (this.lodT > 0.8) return want;
    } else this.lodT = 0;
    return this.lod;
  }

  _placeMesh(view, mesh, def, lying, facing, dt) {
    const h = view.e.size?.[1] || 2.2;
    const bodyM = h / FRAME.units;
    const groundOff = FRAME.ground / FRAME.units * h;
    const target = lying ? 1 : 0;
    this.lie += (target - this.lie) * Math.min(1, dt * (target ? 3.5 : 5));
    if (Math.abs(target - this.lie) < 0.002) this.lie = target;
    const o = this._offsets(this.curAnim);
    let y = -groundOff;
    if ((this.curAnim === 'sit' || this.curAnim === 'sit_arms' || def.chair) && !view.e.vehicleId) { const fh = view.e.furniture?.h; if (Number.isFinite(fh)) y += fh - o.seat * bodyM; }
    else y -= o.seat * bodyM;
    if (this.curAnim === 'swim') y += (0.74 * h - 0.8 * bodyM);
    if (this.lie > 0.001) {
      const k = this.lie, ease = k * k * (3 - 2 * k);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = Math.PI / 2 - facing;
      mesh.rotation.x = -Math.PI / 2 * ease;
      const half = (groundOff + bodyM * 0.5) * ease;
      mesh.position.set(Math.cos(facing) * half, y * (1 - ease) + 0.04 * ease, Math.sin(facing) * half);
    } else {
      if (mesh.rotation.x !== 0) mesh.rotation.x = 0;
      mesh.position.set(0, y, 0);
    }
    this.plateTop = (this.lie > 0.5 ? 0.45 : (o.top != null ? o.top * bodyM + y + groundOff : bodyM * 1.03 + y + groundOff)) + 0.12;
    this.applyPlate(view);
  }

  applyPlate(view) {
    if (!view.plate || this.plateTop == null) return;
    if (view.baseRing && !view.baseRing.visible) return;
    const gy = view.act?.group?.position?.y || 0;
    view.plate.position.y = gy + this.plateTop;
    const s = 2 * Math.max(0.8, Math.min(1.1, (view.e.size?.[1] || 2.2) / FRAME.units / 1.6));
    view.plate.scale.set(s, s * 0.375, 1);
  }

  dispose() { if (this.model) this.svc.release(this.model.key); this.tex?.dispose(); this.tex = null; this.canvas = null; }
}
