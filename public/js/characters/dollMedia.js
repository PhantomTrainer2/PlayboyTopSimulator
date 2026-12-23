// Mídia de token 'doll': o personagem é pintado no próprio cliente a partir da receita
// (media = { type:'doll', recipe }). Escolhe direção (8 lados), animação (estado do token, pose,
// modo de andar, velocidade, pulo/queda/aterrissagem, escalada, bebedeira, ataques), expressão
// (auras/override), nível de detalhe pela distância e atualiza a CanvasTexture só quando o quadro muda.
import * as THREE from 'three';
import { FRAME, armedKind, limbsKey, flashKey, gripTwoHand } from './painter.js';
import { FrameService, LODS, lodSize, DIR_THETA, SHARP, blitFrame } from './frames.js';
import { frameSpec, BASE_SPEC } from './framing.js'; // V8 (4.1a): quadro por receita/animação
import { ANIMS, resolveAnim, frameData, sitAnimFor, styledGait, floorSitAnim } from './anims.js';
import { solve } from './rig.js';
import { handLocalFromJoints } from '../engine/handAnchor.js';
import { normalize, applyOutfit } from './catalog.js';
import { hashStr } from './paint/util.js';
import { horrorAnimFor } from './horrorAnims.js'; // V5 (W, 115): animações do monstro de terror
import { airSignals } from './airSignals.js'; // V7 (14): rampa/ponte/degrau não é pulo
import { applyAimPose, flashlightHand } from './aimPose.js'; // V7 (1): mira/olhar e lanterna na mão (objeto 3D)
import { heldPose, heldFor } from './paint/handProps.js'; // V8 W2 G6: objeto na mão (copo, bandeja, vassoura...)
import { attackAnimFor, hurtAnimFor } from './combatAnims.js'; // V7 (44): golpe por arma, reação pelo lado
import { weaponCategory } from '../gore/config.js';
import { CONTACT, animDuration } from '../engine/tokenAnimator.js'; // W4 (44): sincronia do impacto com o quadro de contato

export const DOLL_POSES = ['crouch', 'sit', 'sit_floor', 'lie', 'sleep', 'dead', 'swim', 'ride', 'drive', 'carry'];
// W4 (44): sincronia do golpe — o evento de impacto do TokenAnimator (CONTACT × duração) cai no meio do quadro de contato da animação do boneco
const SYNC_TRACKS = new Set(['attack-slash', 'attack-thrust', 'attack-overhead']);
function syncRate(track, anim, dur) {
  const def = ANIMS[resolveAnim(anim)], ev = (CONTACT[track] || 0) * (dur || animDuration(track)); // dur = duração da trilha (carry.js usa 0,42)
  if (!def || def.contact == null || !(ev > 0)) return 1;
  const at = (Math.round(def.contact * (def.frames - 1)) + 0.5) / def.fps;
  return Math.max(0.4, Math.min(2.3, at / ev)); // W4 (44): 0,4–2,3 cobre lança por cima (bruto 0,42 com contato q3) e heavy+thrust (2,20)
}
/**
 * V9 (3.3): tempo de uma animação "de uma vez" quando ela é trocada por outra (ataque humano → bote do terror): o quadro de
 * contato de `from` cai no contato de `to` (dois trechos; o syncRate continua alinhando o contato ao impacto).
 */
export function retimeShot(from, to, t) {
  const a = ANIMS[from], b = ANIMS[to];
  if (!a || !b) return t;
  const u = Math.max(0, Math.min(1, t / (a.frames / a.fps)));
  const c0 = a.contact ?? 0.45, c1 = b.contact ?? c0;
  return (u < c0 ? u / c0 * c1 : c1 + (u - c0) / (1 - c0) * (1 - c1)) * (b.frames / b.fps);
}
const TRACK_MAP = { 'attack-slash': 'attack_slash', 'attack-thrust': 'attack_thrust', 'attack-overhead': 'attack_overhead', 'attack-ranged': 'shoot', cast: 'cast', hit: 'hurt', 'hit-heavy': 'hurt', dodge: 'dodge', victory: 'cheer', jump: 'jump', fear: 'hurt', bow: 'wave' };
/** Animações de locomoção/estado que o próprio boneco escolhe (não são "de uma vez"). */
const LOCOMOTION = new Set(['idle', 'walk', 'run', 'sneak', 'crouch', 'crouch_walk', 'drunk', 'drunk_idle', 'climb', 'climb_idle', 'hang', 'fall']);
const _v = new THREE.Vector3();
// V9 (1.3): nível extra (1152 px) — no máximo NEAR_MAX bonecos de cada vez; HOLD_S = espera máxima pelo 1º quadro nítido de quem já está na tela
const LOD_NEAR = LODS[LODS.length - 1], NEAR_MAX = 4, _near = new Set(), HOLD_S = 1.2, KEEP_S = 0.4;
const _v2 = new THREE.Vector3();
const FLASH_LOCO = new Set(['idle', 'walk', 'run', 'sneak', 'crouch', 'crouch_walk', 'drunk', 'drunk_idle', 'talk', 'hold', 'carry_back', 'fall', 'land', 'jump']); // = LOCO do painter.js

// V9 (3.3): hordas. Controladores com `shared` (monstros) dividem UMA textura por quadro desenhado (quadro do cache + espelho +
// tamanho): 150 goblins enviam à placa no máximo as texturas diferentes, não uma por token. Sem uso por POOL_KEEP ms, sai.
const POOL = new Map(), POOL_KEEP = 3600; // chave → { canvas, tex, refs, t0 }
let _uid = 0, _swept = 0;
function poolSweep(now = performance.now()) {
  if (now - _swept < 500) return;
  _swept = now;
  for (const [k, p] of POOL) if (!p.refs && now - p.t0 > POOL_KEEP) { p.tex.dispose(); POOL.delete(k); }
}
function poolRelease(p) { p.refs--; p.t0 = performance.now(); }
function dollTexture(cv) {
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

/** Preferências locais (qualidade/memória) — por navegador. */
export const prefs = (() => {
  let p = { quality: 'high', budgetMB: 384 }; // V9 (1.3): memória RAM dos quadros recortados (era 256 com quadros inteiros); cabe o nível de 1152 px no ultra sem repintar sem parar
  try { p = { ...p, ...JSON.parse(localStorage.getItem('vtt:dolls') || '{}') }; } catch { }
  return p;
})();
export function savePrefs() { try { localStorage.setItem('vtt:dolls', JSON.stringify(prefs)); } catch { } }
export const QUALITY_MAX = { low: 256, medium: 448, high: 768 };

let _service = null;
export function service() {
  if (!_service) _service = new FrameService({ budgetMB: prefs.budgetMB });
  return _service;
}

export class DollController {
  constructor(app, view, media) {
    this.app = app;
    this.view = view;
    this.svc = service();
    this.lod = 0;
    this.lodWant = 0; this.lodT = 0;
    this.canvas = null; this.tex = null;
    this.drawnKey = '';
    this.speed = 0; this.vy = 0;
    this.lastPos = null;
    this.lie = 0;
    this.clock = 0; this.curAnim = 'idle';
    this.local = null;
    this.air = null;
    this.seenTracks = new WeakSet();
    this.phase = (hashStr(view.e.id || 'x') % 1000) / 1000 * 4;
    this.offsets = new Map();
    this.limbs = ''; this.flash = '';
    this.spec = BASE_SPEC; this._geoKey = ''; // V8 (4.1a): quadro atual (u × w, folga g do pé) e o da geometria da malha
    this.hover = 0; this.hoverK = 1; this.hoverT = 0; // V9 (3.3): altura em que o corpo paira (monstros voadores; 0 = pés no chão)
    this.shared = false; this.pooled = null; // V9 (3.3): texturas divididas entre cópias (POOL); parado em 4 degraus de fase
    this.step = hashStr(view.e.id || 'x') % 4;
    this.setMedia(media);
    this._makeTexture(LODS[1]);
  }

  get isDoll() { return true; }
  get poses() { return DOLL_POSES; }
  handlesPose(p) { return DOLL_POSES.includes(p); }

  setMedia(media) {
    this.media = media;
    this.base = normalize(media.recipe || {});
    this.dirty = true;
  }
  markDirty() { this.dirty = true; }

  _refreshRecipe() {
    const e = this.view.e;
    const outfit = e.outfit;
    let r = this.base;
    if (outfit && (typeof outfit === 'string' || typeof outfit === 'object')) r = applyOutfit(r, outfit);
    this.recipe = r;
    this.rk = this.svc.register(r);
    this.prep = this.svc.prep(this.rk);
    const eq = e.equipped;
    this.noWeapons = !!eq?.weaponId;
    let armed = null;
    if (eq?.weaponId && eq.drawn !== false) {
      try {
        const def = this.app.arms?.resolve?.(eq.weaponId) || this._resolveWeapon(eq.weaponId);
        const k = def?.kind;
        armed = k === 'firearm' ? ((def.automatic || (def.range || 0) > 50 || /fuzil|rifle|escopeta|shotgun|sub/i.test(def.name || '')) ? 'gun2' : 'gun') : k === 'bow' ? 'bow' : k === 'magic' ? 'pole' : 'blade';
      } catch { armed = 'blade'; }
    }
    this.armed = armed || armedKind(r);
    // V7 (44): categoria da arma (golpes e finalizações próprios)
    let wdef = null;
    if (eq?.weaponId && eq.drawn !== false) { try { wdef = this.app.arms?.resolve?.(eq.weaponId) || null; } catch { wdef = null; } }
    this.weaponCat = wdef ? weaponCategory(wdef) : ({ blade: 'long', gun: 'pistol', gun2: 'rifle', bow: 'rifle', pole: 'spear' }[this.armed] || 'unarmed');
    // membros perdidos (pacote E) e lanterna (pacote I) entram na chave do quadro
    this.limbs = limbsKey(e.limbs);
    // V7 (1): lanterna NA MÃO é um objeto 3D (items/gear.js); o quadro só leva a pose do braço ('hl'/'hr', sem
    // ligada/cor — ligar não repinta). Com arma na direita ela passa para a esquerda; arma longa: presa no cano.
    const fl = e.gear?.flashlight;
    const fh = fl ? flashlightHand(fl.mount, this.armed) : null;
    this.flashHand = fh;
    this.flash = fh === 'R' ? 'hr' : fh === 'L' ? 'hl' : fh === 'H' || fh === 'C' ? flashKey(fl) : '';
    // W5 (A1b): arma de duas mãos + mão esquerda livre → sufixo '+2' no `armed` do quadro (entra na chave do cache e chega ao painter/worker)
    this.armedJob = this.armed && gripTwoHand(r, wdef, this.flash, this.noWeapons) ? this.armed + '+2' : this.armed;
    this.flags = (this.noWeapons ? 'w' : '') + (this.armedJob || '-') + (this.limbs ? '|L' + this.limbs : '') + (this.flash ? '|F' + this.flash : '');
    this.offsets.clear();
    this._handCache?.clear();
    this._pwKey = ''; // W4 (44): arma/receita mudou → pré-pinta de novo os quadros de ataque
    this.dirty = false;
    this.drawnKey = '';
  }
  _resolveWeapon(id) {
    if (!this._rw) import('../engine/weapons.js').then(m => { this._rw = m.resolveWeapon; this.dirty = true; }).catch(() => { this._rw = () => null; });
    return this._rw ? this._rw(this.app, id) : null;
  }

  _makeTexture(H, spec = this.spec, from = null) {
    const { W } = lodSize(H, spec.aspect);
    const cv = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(W, H);
    cv.width = W; cv.height = H;
    const tex = dollTexture(cv);
    const old = this.tex;
    const oldCanvas = this.canvas;
    const oldPooled = this.pooled; this.pooled = null;
    this.canvas = cv; this.ctx2d = cv.getContext('2d', { willReadFrequently: true }); this.tex = tex; this.lod = H;
    // mantém a imagem atual (escalada) até o quadro certo chegar
    if (oldCanvas) {
      try {
        if (from && from.key !== spec.key) { // V8 (4.1a): quadro de outro formato — a imagem velha mantém escala e pés (não estica)
          const ko = oldCanvas.height / from.u, kn = H / spec.u, r = kn / ko;
          this.ctx2d.drawImage(oldCanvas, W / 2 - oldCanvas.width * r / 2, (H - spec.g * kn) - (oldCanvas.height - from.g * ko) * r, oldCanvas.width * r, oldCanvas.height * r);
        } else this.ctx2d.drawImage(oldCanvas, 0, 0, W, H);
        tex.needsUpdate = true;
      } catch { }
    }
    this.drawnKey = ''; this.fbKey = null; this.shown = null; // V9 (1.3): textura nova → o quadro pode ser redesenhado mesmo se for o mesmo
    if (this.view.mesh && old) {
      this._useTexture(tex, old);
      if (!oldPooled) old.dispose();
    }
    if (oldPooled) poolRelease(oldPooled);
    return tex;
  }

  /** Troca o mapa nos materiais da malha (mesmo formato e espaço de cor: a variante do shader não muda). */
  _useTexture(tex, old) {
    const mesh = this.view.mesh;
    if (!mesh) return;
    const mat = mesh.material;
    if (mat.map === old) mat.map = tex;
    if (mat.emissiveMap === old) mat.emissiveMap = tex;
    if (mesh.customDepthMaterial?.map === old) mesh.customDepthMaterial.map = tex;
    if (mesh.customDistanceMaterial?.map === old) mesh.customDistanceMaterial.map = tex;
    if (this.view.tex === old) this.view.tex = tex;
  }

  /**
   * V8 (4.1a): a malha acompanha o quadro da receita/animação (largura w × altura u, em unidades do corpo): a escala no mundo e o
   * ponto dos pés não mudam — o plano só cresce em volta do desenho. A medida de referência é o tamanho do token (e.size = 0,9 × 1,25).
   */
  _applyGeometry(mesh) {
    const sp = this.spec;
    if (this._geoKey === sp.key) return;
    const [w0, h0] = this._nominal || (this._nominal = this.nominal?.() || [this.view.e.size?.[0] || 0.9, this.view.e.size?.[1] || 1.25]); // V9 (3.3): nominal() = medida própria da subclasse
    const w = w0 * sp.w / 0.9, h = h0 * sp.u / FRAME.units;
    const geo = new THREE.PlaneGeometry(w, h);
    geo.translate(0, h / 2, 0);
    const old = mesh.geometry;
    mesh.geometry = geo;
    old?.dispose?.();
    this._geoKey = sp.key;
  }

  /** Animação local de uma vez (ex.: a partir das animações de combate). */
  play(name, opts = {}) {
    const n = resolveAnim(name);
    this.local = { anim: n, t: 0, dur: ANIMS[n].frames / ANIMS[n].fps, hold: opts.hold ?? !!ANIMS[n].hold, rate: opts.rate || 1, src: opts.src || 'local', name };
  }

  /** Fim de uma animação de uma vez vinda do token (anim sincronizada): libera o estado da vista. */
  _endViewShot() {
    const v = this.view;
    if (v.oneShot) { v.oneShot = false; v.animState = 'idle'; v.animTime = 0; }
  }

  // ---------------------------------------------------------------- pulo / queda / aterrissagem
  /**
   * Máquina de estados do ar: impulso ("jump" do início) → no ar (subindo: último quadro do "jump";
   * caindo: "fall") → toca o chão → "land" curto → volta ao normal (parado/andar/correr).
   * Dispara pela anim sincronizada "jump" (pacote B), pela velocidade vertical ou pelo complemento de poses.
   */
  _airState(dt, trigger) {
    const v = this.view;
    const st = v.animState;
    const addonAir = !v.oneShot && (st === 'jump' || st === 'fall');
    // V7 (14): escada, rampa, ponte e degrau são andar (V5, 28: escada) — airSignals.js
    const sig = airSignals(this.app, v, this.vy, this.speed, dt, this._airMem ||= {});
    const rising = sig.rising, falling = sig.falling;
    const y = v.displayPos?.y ?? 0;
    if (!this.air && (trigger || rising || falling || addonAir)) {
      this.air = { t: 0, still: 0, takeoff: trigger || rising || st === 'jump', y0: y, fell: false };
      this.local = null;
    }
    const A = this.air;
    if (!A) return null;
    A.t += dt;
    if ((this.vy < -0.8 && sig.moving) || falling) A.fell = true;
    const airborne = rising || falling || addonAir || sig.moving;
    if (airborne) A.still = 0; else A.still += dt;
    const takeoffDur = ANIMS.jump.frames / ANIMS.jump.fps * 0.45;
    // tocou o chão: parou DEPOIS de cair (o topo do salto também tem velocidade ~0, mas não conta),
    // ou nem saiu do chão (anim sem subida); ou passou do tempo → aterrissa e volta ao normal
    const grounded = A.still > 0.09 && A.t > takeoffDur + 0.06 && (A.fell || y <= A.y0 + 0.05);
    if (A.t > 3.5 || grounded) {
      this.air = null;
      if (v.animState === 'jump' || v.animState === 'fall') this._endViewShot();
      const fast = this.speed > 1.2;
      this.play('land', { rate: fast ? 1.7 : 1, src: 'land' });
      return { anim: 'land', t: 0 };
    }
    if (A.takeoff && A.t < takeoffDur) return { anim: 'jump', t: A.t };
    if (falling || st === 'fall' || A.fell) return { anim: 'fall' };
    return { anim: 'jump', t: 99 }; // último quadro (subindo)
  }

  // ---------------------------------------------------------------- escolha da animação
  _chooseAnim(dt) {
    const v = this.view, e = v.e;
    const pose = e.pose || '';
    const moving = !v._gkFly && (this.speed > 0.25 || (v.dragging && this.speed > 0.05)); // V7 (44): arremessado na finalização não anda
    // combate (TokenAnimator): toca o equivalente no boneco
    const st = this.app.arms?.animator?.state?.get?.(e.id);
    if (st?.tracks) for (const tr of st.tracks) if (!this.seenTracks.has(tr)) { this.seenTracks.add(tr); const m = attackAnimFor(tr.name, this.weaponCat) || hurtAnimFor(tr.name, tr.dir, e.facing) || TRACK_MAP[tr.name]; if (m && m !== 'jump') this.play(m, SYNC_TRACKS.has(tr.name) ? { rate: syncRate(tr.name, m, tr.dur) } : undefined); } // V7 (44) · W4 (44): rate = quadro de contato no instante do impacto
    const animatorDown = !!st?.down && st.down.target === 1;
    // uma vez (contrato: view.oneShot + view.animState = token.anim)
    let jumpTrigger = false;
    if (v.oneShot && v.animState && !['death', 'idle', 'walk'].includes(v.animState)) {
      let n = resolveAnim(v.animState);
      if (n === 'sit' && e.furniture?.id && !e.vehicleId) n = sitAnimFor(this.app.store.entity(e.furniture.id), e); // V5 (27/98)
      else if (n === 'sit_floor') n = floorSitAnim(e); // V5 (97): jeito de sentar no chão (classe/escolha)
      if (n === 'jump') { jumpTrigger = !this.air; this._endViewShot(); }
      else if (n === 'land') this._endViewShot();
      else if (!this.local || this.local.src !== 'view' || this.local.name !== v.animState) this.local = { anim: n, t: 0, dur: ANIMS[n].frames / ANIMS[n].fps, src: 'view', name: v.animState, hold: !!ANIMS[n].hold, rate: 1 };
    }
    if (this.local) {
      const L = this.local;
      L.t += dt * (L.rate || 1);
      if (L.t >= L.dur) {
        let end = !L.hold;
        // poses que terminam "presas" (cair bêbado, pulo antigo…): soltam quando o token anda, muda de pose ou passa o tempo
        if (L.hold) end = moving || L.t > L.dur + (ANIMS[L.anim].holdMax ?? (L.anim === 'death' ? Infinity : 6)) || (pose && pose !== 'stand');
        if (end && L.anim === 'drunk_fall' && (e.drunk || 0) >= 0.95 && !pose) end = false; // caído de bêbado: fica no chão (V5)
        if (end) {
          if (L.src === 'view') this._endViewShot();
          const after = ANIMS[L.anim].falls && L.hold && !pose ? 'get_up' : null;
          this.local = null;
          if (after) this.play(after, { src: 'auto' });
        }
      }
    }
    const dead = v.animState === 'death' || pose === 'dead' || animatorDown;
    if (dead) {
      this.air = null;
      // morre caindo e fica no chão — V5 (82, pacote R): sentado/no veículo morre sentado; de bruços; boiando
      const da = this.app.deathAnims?.(v) || null, dA = da?.death || 'death', dD = da?.dead || 'dead';
      if (this.curAnim !== dA && this.curAnim !== dD) return { anim: dA, fresh: true, down: animatorDown };
      if (this.curAnim === dA && this.clock < ANIMS[dA].frames / ANIMS[dA].fps) return { anim: dA, down: animatorDown };
      return { anim: dD, down: animatorDown };
    }
    // V8 (2.1f): flip no ar (act.flip, poses.js) — a animação de giro/queda torta vence o estado do ar enquanto durar
    const fl = v.act?.flip;
    if (fl && !pose && !e.vehicleId && !e.mountId && !e.climbing) return { anim: fl.ok ? 'flip' : 'flip_fail', t: fl.t };
    // pulo/queda (só em pé; sentado/deitado/veículo não)
    if ((!pose || pose === 'stand' || pose === 'crouch') && !e.vehicleId && !e.mountId && !e.climbing) {
      const a = this._airState(dt, jumpTrigger);
      if (a) return a;
    } else this.air = null;
    if (this.local) return { anim: this.local.anim, t: this.local.t };
    // escalada (pacote B): parede à frente do token
    // escalada: o pacote B marca v.act.climbMove enquanto sobe/desce/anda na parede (velocidade vertical)
    if (e.climbing) return { anim: e.climbing.hang ? 'hang' : (moving || (v.act?.climbMove > 0)) ? 'climb' : 'climb_idle' };
    switch (pose) {
      case 'crouch': return { anim: moving ? 'crouch_walk' : 'crouch' };
      case 'sit': { const b = e.furniture?.id && !e.vehicleId ? sitAnimFor(this.app.store.entity(e.furniture.id), e) : 'sit'; return { anim: this.app.social?.seatAnim?.(v, e, b) || b }; } // V6 (13): conversando sentado · V7 (W1b): cliente comendo (sem social, o hook decide)
      case 'sit_floor': { const b = floorSitAnim(e); return { anim: e.social ? (this.app.social?.seatAnim?.(v, e, b) || b) : b }; } // V5 (97) · V6 (13)
      case 'lie': case 'sleep': case 'swim': case 'ride': case 'drive': return { anim: pose };
      case 'carry': { const mode = e.carry?.mode || e.carry?.style; return { anim: mode === 'shoulder' ? 'carry_shoulder' : mode === 'back' ? 'carry_back' : mode === 'drag' ? 'drag_pull' : 'carry' }; }
      default: break;
    }
    // V5 (pacote K): dançando, encostado, conversando (parado; andar encerra)
    if (!moving) { const so = this.app.social?.animFor?.(v, e); if (so) return so; }
    const want = v.animState;
    const rw = want ? resolveAnim(want) : null;
    if (rw && want !== 'idle' && want !== 'walk' && want !== 'run' && rw !== 'idle' && !(moving && LOCOMOTION.has(rw))) return { anim: rw };
    const drunk = (e.drunk || 0) > 0.35;
    if (moving) {
      if (drunk) return { anim: 'drunk' };
      const gait = e.gait || '';
      if (gait === 'sneak') return { anim: 'sneak' };
      if (gait === 'run' || v.dragRun || this.speed > 3.0 || want === 'run') return { anim: styledGait('run', e) }; // V5 (99): estilo de andar
      return { anim: styledGait('walk', e) };
    }
    return { anim: drunk ? 'drunk_idle' : 'idle' };
  }

  _offsets(anim) {
    let o = this.offsets.get(anim);
    if (o) return o;
    const def = ANIMS[anim];
    o = { seat: 0, anchor: 0 };
    if (this.prep && def) {
      // topo da cabeça em TODA animação (agachado, pulando…): a placa do nome acompanha a pose
      const J = solve(this.prep.D, frameData(anim, def.loop ? 0 : def.frames - 1, { armed: this.armed, D: this.prep.D }).pose);
      if (def.seat) o.seat = Math.max(0, J.P0[1] - (def.seatH ?? 0.055)); // V5 (97): altura do quadril própria da pose
      if (def.anchor === 'chest') o.anchor = J.levels[3].c[1];
      o.top = Math.max(J.head[1] + this.prep.D.headH * 0.6, def.loop ? 0 : solve(this.prep.D, frameData(anim, 0, { armed: this.armed, D: this.prep.D }).pose).head[1] + this.prep.D.headH * 0.6);
      // chapéus altos e bandeira nas costas: a placa do nome sobe para não ficar atrás deles
      const r = this.recipe;
      const tall = { wizard: 0.12, witch: 0.13, tophat: 0.08, kabuto: 0.07, helmet_viking: 0.05, crown: 0.03, jingasa: 0.02 }[r?.acc?.hat?.id] || 0;
      o.top += Math.max(tall, r?.acc?.back?.id === 'sashimono' ? 0.3 : 0);
    }
    this.offsets.set(anim, o);
    return o;
  }

  // ---------------------------------------------------------------- por quadro
  tick(view, dt, t, camera) {
    if (this.dirty) this._refreshRecipe();
    const mesh = view.mesh;
    if (!mesh) return;
    dt = Math.min(0.1, Math.max(0, dt));
    if (view._hitStop && performance.now() < view._hitStop) dt = 0; // V7 (44): "hit stop" no impacto
    this.hoverT += dt;
    // velocidade (suavizada)
    const p = view.displayPos;
    if (this.lastPos && dt > 0) {
      const dx = p.x - this.lastPos.x, dz = p.z - this.lastPos.z, dy = p.y - this.lastPos.y;
      const sp = Math.hypot(dx, dz) / dt;
      this.speed += (Math.min(sp, 20) - this.speed) * Math.min(1, dt * 8);
      this.vy += (dy / dt - this.vy) * Math.min(1, dt * 10);
    } else this.lastPos = new THREE.Vector3();
    this.lastPos.copy(p);
    if (this.shared) poolSweep();
    // animação
    const ch = this._chooseAnim(dt);
    let shotT = ch.t;
    if (this.recipe?.horror) { // V5 (W): andar quebrado, rastejar, flutuar…
      const hx = horrorAnimFor(this.recipe.horror, ch.anim);
      // V9 (3.3): golpe trocado pelo do monstro: o tempo acompanha a duração e o contato da animação nova
      if (hx !== ch.anim && shotT != null && !ANIMS[ch.anim]?.loop && !ANIMS[hx]?.loop) shotT = retimeShot(ch.anim, hx, shotT);
      ch.anim = hx;
    }
    const creature = !!this.recipe?.creature; // V9 (3.3): criatura não tem machucado de gente, mira, objeto na mão nem expressão
    if (this.app.condAnim && !creature) ch.anim = this.app.condAnim(view, ch.anim); // V5 (112): mancar/tremer/braço ferido… compostos sobre a animação
    if (ch.anim !== this.curAnim) { this.curAnim = ch.anim; this.clock = 0; }
    const def = ANIMS[this.curAnim];
    // ritmo da passada acompanha a velocidade (pés não deslizam); escala pela altura do corpo
    const nat = def.speed ? def.speed * ((this.recipe?.body?.height || 1.76) / 1.76) : 0;
    const rate = nat ? Math.max(0.6, Math.min(1.7, this.speed / nat)) : 1;
    this.clock += dt * rate;
    // V9 (3.3): nos `shared`, ciclos parados seguem o relógio do jogo em 4 fases (poucas texturas vivas, qualquer horda)
    const sync = this.shared && def.loop && !def.speed && shotT == null;
    const at = shotT != null ? shotT : sync ? t : this.clock;
    const phase = sync ? this.step * def.frames / def.fps / 4 : this.phase;
    let frame;
    if (def.loop) frame = Math.floor((at + (def.phase || this.curAnim === 'idle' || this.curAnim === 'sit' || this.curAnim === 'sit_arms' || this.curAnim === 'crouch' || this.curAnim === 'drunk_idle' ? phase : 0)) * def.fps) % def.frames;
    else frame = Math.min(def.frames - 1, Math.floor(at * def.fps));
    // muito longe: metade dos quadros nos ciclos longos (ninguém percebe a 100 px, economiza pintura)
    if (this.lod <= LODS[0] && def.loop && def.frames >= 12) frame -= frame % 2;
    // V7 (1): andando para trás mirando — o ciclo da passada toca ao contrário (pés recuando)
    if (def.loop && def.speed && this.app.aim?.backOf?.(view.e.id)) frame = def.frames - 1 - frame;
    // V7 (1): mira/olhar (tronco, cabeça, braço) — código só quando há mira; entra na chave do quadro
    const aimC = (!creature && this.app.aim?.codeFor?.(view, this)) || '';
    // V8 W2 G6: objeto na mão (estado do token ou gesto de serviço); entra na chave do quadro (aparência)
    const heldId = creature ? '' : this._heldFor(view.e, this.curAnim);
    const flags = (aimC ? this.flags + '|' + aimC : this.flags) + (heldId ? '|K' + heldId : '');
    // direção relativa câmera × para onde o token olha
    camera.getWorldPosition(_v);
    const f = view.e.facing || 0;
    const pose = view.e.pose || '';
    // V7 (T, 20): freeLie = vítima viva no chão (cena em loop)
    const lyingAnim = (!!def.lying && (def.freeLie || pose === 'lie' || pose === 'sleep' || pose === 'dead' || this.curAnim === 'lie' || this.curAnim === 'sleep' || (this.curAnim === 'dead' && pose === 'dead'))) || ((this.curAnim === 'death' || this.curAnim === 'cr_death') && pose === 'dead');
    let dir = 0, flip = false;
    if (def.side) dir = this.deadDir; // V9 (3.3): criatura morta tem uma vista fixa (deitada de lado ou de frente)
    else if (def.lying && def.prone) dir = 4; // V5 (82): de bruços — vista de costas no plano deitado
    else if (!def.lying) {
      const a = Math.atan2(_v.z - p.z, _v.x - p.x) - f;
      let th = -a;
      while (th > Math.PI) th -= Math.PI * 2;
      while (th < -Math.PI) th += Math.PI * 2;
      dir = ((Math.round(th / (Math.PI / 4)) % 8) + 8) % 8;
      if (this.prep?.symmetric && !this.flash && !this.limbs && !def.asym && !aimC && !this.armed && dir >= 5) { dir = 8 - dir; flip = true; } // V5 (112): perna/braço ferido não espelha · V7: mira não espelha · W4 (44): arma na mão não espelha (profundidade da lâmina)
    }
    // expressão: override (auras) > token > bêbado > receita
    const expr = creature ? 'neutral' : view.expressionOverride || view.e.expression || ((view.e.drunk || 0) > 0.35 ? 'drunk' : '') || this.recipe.face.expression || 'neutral';
    // V8 (4.1a): quadro da receita nesta animação (troca só em poses fora do comum; a escala no mundo é a mesma)
    const spNew = this.prep ? frameSpec(this.prep, this.curAnim) : BASE_SPEC;
    const specChanged = spNew.key !== this.spec.key;
    const specOld = this.spec;
    if (specChanged) this.spec = spNew;
    if ((view.e.billboard || 'y') === 'y') this._applyGeometry(mesh);
    // nível de detalhe pela altura na tela
    const lod = this._chooseLod(view, camera, dt);
    if (lod !== this.lod || specChanged) this._makeTexture(lod, this.spec, specChanged ? specOld : null);
    // V9 (1.3): na tela = disputa a fila com prioridade; fora dela, um quadro parado no LOD certo basta (já fica nítido ao virar a câmera).
    // Quem anda perto (< 15 m) continua animando: a sombra dele pode estar à vista.
    const on = !SHARP.prio || this._onScreen(view, camera);
    const still = !on && def.loop && !(this.speed > 0.25 && _v.distanceToSquared(p) < 225);
    if (still) frame = 0;
    if (this.fadeT > 0) this._tickFade(mesh, dt);
    // quadro
    // quadro atual (V5, 32: a arma fica na mão pintada — handLocal)
    const HF = this._hf || (this._hf = { anim: '', frame: 0, dir: 0, flip: false, aim: '' });
    HF.anim = this.curAnim; HF.frame = frame; HF.dir = dir; HF.flip = flip; HF.aim = aimC; HF.held = heldId;
    const key = FrameService.key(this.rk, dir, this.curAnim, frame, expr, this.lod, flags);
    const job = { key, rk: this.rk, theta: DIR_THETA[dir], anim: this.curAnim, frame, expr, lod: this.lod, armed: this.armedJob, noWeapons: this.noWeapons, limbs: this.limbs, flash: this.flash, aim: aimC, held: heldId, aspect: this.spec.aspect, ttl: SHARP.prio ? (on ? 500 : 2500) : 0 };
    const fullKey = key + (flip ? '|f' : '');
    if (SHARP.recipes && !this.svc.recipes.has(this.rk)) this.svc.register(this.recipe); // V9 (1.3): receita expulsa do registro → o worker nunca mais pintava este boneco
    // V9 (1.3): ordem da fila — 0,x na tela sem nitidez · 1,x na tela já nítido (só o próximo passo da animação) · 2,x adiantados · 3 fora da tela; dentro da faixa, o maior na tela primeiro
    const big = SHARP.prio ? 0.9 * (1 - Math.min(1, this.px / 1600)) : 0;
    const prio = !SHARP.prio ? 0 : !on ? 3 : (this.srcH >= this.lod && this.srcFam === this._fam(dir, expr, flags) ? 1 : 0) + big;
    if (fullKey !== this.drawnKey) {
      let e = this.svc.get(key);
      if (!e) {
        this.svc.request(job, prio);
        // primeiríssimo quadro: espera o desenho pronto no LOD certo (a textura vazia não aparece: alphaTest) por até HOLD_S na tela;
        // passou disso (fila cheia, sem worker), pinta já em até 448 px
        if (!this.everDrawn) this.bornT = (this.bornT || 0) + (on ? Math.min(dt, 0.05) : 0);
        const late = !SHARP.hold || (this.bornT > (this.svc.workers.length ? HOLD_S : 0) && this.svc.syncT !== t); // no máximo 1 pintura síncrona por quadro
        if (!this.everDrawn && late) { this.svc.syncT = t; const L0 = SHARP.hold ? Math.min(this.lod, LODS[2]) : LODS[0]; const small = { ...job, lod: L0, key: FrameService.key(this.rk, dir, this.curAnim, frame, expr, L0, flags) }; e = this.svc.paintNow(small); }
      }
      if (e) { if (this.fbKey !== e) { this._draw(e, flip); this.srcFam = this._fam(dir, expr, flags); this.keepT = 0; if (!this.everDrawn) this._fadeIn(on); } this.fbKey = e.w === lodSize(this.lod, this.spec.aspect).W ? null : e; this.drawnKey = e.w === lodSize(this.lod, this.spec.aspect).W ? fullKey : ''; this.everDrawn = true; }
      else this._fallback(dir, frame, expr, flip, flags, dt, on);
    }
    // pré-carrega os próximos quadros
    if (def.frames > 1 && !still) for (let k = 1; k <= 2; k++) {
      const nf = def.loop ? (frame + k) % def.frames : Math.min(def.frames - 1, frame + k);
      const nk = FrameService.key(this.rk, dir, this.curAnim, nf, expr, this.lod, flags);
      if (!this.svc.has(nk)) this.svc.request({ ...job, key: nk, frame: nf }, !SHARP.prio ? k : (on ? 2 : 3) + k * 0.05 + big * 0.5);
    }
    if (this.armed && !def.lying && !creature) this._prewarmAttacks(dir, expr, flags);
    if ((view.e.billboard || 'y') === 'y') this._placeMesh(view, mesh, def, lyingAnim && !ch.down, f, dt);
  }

  /**
   * W4 (44): ao equipar uma arma (ou mudar de arma/LOD), pinta em tempo ocioso os quadros dos golpes dessa arma na direção atual e nas vizinhas,
   * para que o quadro mostrado no impacto já seja o de contato (cache frio mostrava o quadro vizinho). Fatias de ~2 ms; não trava o quadro.
   */
  _prewarmAttacks(dir, expr, flags) {
    const lod = Math.min(this.lod, 768); // V9 (1.3): o nível extra não pré-pinta golpes (o de 768 serve de substituto no mesmo instante)
    const pk = this.rk + '|' + flags + '|' + this.weaponCat + '|' + lod;
    if (this._pwKey !== pk) { this._pwKey = pk; this._pwDirs = new Set(); }
    if (this._pwDirs.has(dir)) return;
    this._pwDirs.add(dir);
    const tracks = ['attack-slash', 'attack-thrust', 'attack-overhead'];
    if (this.weaponCat === 'pistol' || this.weaponCat === 'rifle') tracks.push('attack-ranged');
    const names = new Set();
    for (const tr of tracks) { const m = attackAnimFor(tr, this.weaponCat) || TRACK_MAP[tr]; if (m) names.add(resolveAnim(m)); }
    const todo = [];
    for (const d of [dir, (dir + 1) % 8, (dir + 7) % 8]) for (const name of names) {
      const ad = ANIMS[name]; if (!ad) continue;
      for (let fr = 0; fr < ad.frames; fr++) todo.push({ d, name, fr });
    }
    const tick = (dl) => {
      if (this._pwKey !== pk || this.disposed) return;
      const t0 = performance.now();
      while (todo.length && performance.now() - t0 < 2 && (!dl?.timeRemaining || dl.timeRemaining() > 1)) {
        const { d, name, fr } = todo.shift();
        const key = FrameService.key(this.rk, d, name, fr, expr, lod, flags);
        if (!this.svc.has(key)) this.svc.request({ key, rk: this.rk, theta: DIR_THETA[d], anim: name, frame: fr, expr, lod, armed: this.armedJob, noWeapons: this.noWeapons, limbs: this.limbs, flash: this.flash, aim: '', held: '' }, SHARP.prio ? 4 : 3);
      }
      if (todo.length) (typeof requestIdleCallback === 'function' ? requestIdleCallback(tick, { timeout: 300 }) : setTimeout(tick, 80));
    };
    (typeof requestIdleCallback === 'function' ? requestIdleCallback(tick, { timeout: 300 }) : setTimeout(tick, 80));
  }

  /** V8 W2 G6: item na mão deste quadro ('' se não há; sem arma nem lanterna na mão, como no painter). */
  _heldFor(e, anim) {
    if (this.armed || this.flash === 'hl' || this.flash === 'hr') return '';
    return heldFor(anim, e) || '';
  }

  /**
   * Mão do quadro pintado agora (V5, 32), no plano do token em unidades do corpo: { p (palma), grip (eixo do polegar),
   * bone (punho → dedos), units, ground } — x = direita da tela, y = cima, z = para a câmera. null se ainda não pintou.
   */
  handLocal(side = 'R') {
    const H = this._hf;
    if (!H || !this.prep || !ANIMS[H.anim]) return null;
    const ck = H.anim + '|' + H.frame + '|' + side + '|' + (H.aim || '') + '|' + this.flash + '|' + (H.held || '');
    this._handCache ||= new Map();
    let J = this._handCache.get(ck);
    if (!J) {
      const fd = frameData(H.anim, H.frame, { armed: this.armed, D: this.prep.D }), pose = fd.pose;
      // mesma pose do quadro pintado: lanterna (braço à frente nas locomoções, painter.js) e mira (V7)
      if (((this.flash === 'hl' && side === 'L') || (this.flash === 'hr' && side === 'R')) && FLASH_LOCO.has(fd.name)) { const k2 = side === 'L' ? 'armL' : 'armR'; pose[k2] = { ...pose[k2], pitch: fd.name === 'run' ? 1.05 : 1.32, roll: 0.06, elbow: fd.name === 'run' ? 0.6 : 0.22, twist: -0.25, wrist: -0.05 }; }
      // V8 W2 G6: mesma regra do painter.js (objeto na mão só sem arma, sem lanterna na mão e sem item próprio)
      if (H.held && (!fd.def?.prop || fd.def.prop === 'item') && !this.armed && this.flash !== 'hl' && this.flash !== 'hr') heldPose(pose, H.held, fd.name);
      if (H.aim) applyAimPose(pose, H.aim);
      const S = solve(this.prep.D, pose)[side === 'L' ? 'armL' : 'armR'];
      J = { W: S.W, T: S.T, Rw: S.Rw, blade: S.blade || null }; // W4 (44): eixo da lâmina do IK
      if (this._handCache.size > 400) this._handCache.clear();
      this._handCache.set(ck, J);
    }
    return handLocalFromJoints(J.W, J.T, J.Rw, DIR_THETA[H.dir], H.flip, FRAME.units, this.spec.g, this._hl || (this._hl = {}), J.blade); // V8 (4.1a): folga do pé do quadro atual
  }

  /** V9 (1.3): família do quadro (receita, lado, animação, expressão, itens) — sem o número do quadro nem o LOD. */
  _fam(dir, expr, flags) { return this.rk + '|' + dir + '|' + this.curAnim + '|' + expr + '|' + flags; }

  /** V9 (1.3): entrada suave (0,25 s) no 1º desenho de quem está na tela — pontilhado do uniform tokGhost, sem trocar a variante do material. */
  _fadeIn(on) { if (SHARP.hold && on && this.base?.horror == null && this.view.mesh) { this.fadeT = 0.25; this._tickFade(this.view.mesh, 0); } }
  _tickFade(mesh, dt) {
    const g = mesh.material?.userData?.tokGhost;
    this.fadeT = Math.max(0, this.fadeT - dt);
    if (g && (g.value === 0 || g.value === this._fadeV)) g.value = this._fadeV = this.fadeT * 3.6; // outro dono do pontilhado (carregado, oculto) vence
  }

  /** V9 (1.3): o boneco aparece na câmera agora? (cone da câmera com folga de um corpo; sem alocar) */
  _onScreen(view, camera) {
    if (!view.root.visible || !camera.isPerspectiveCamera) return view.root.visible;
    const h = view.e.size?.[1] || 2.2, r = Math.max(1, h * 0.75), p = view.displayPos;
    _v2.set(p.x, p.y + h / 2, p.z).applyMatrix4(camera.matrixWorldInverse);
    const z = -_v2.z;
    if (z < -r) return false;
    const tv = Math.tan(camera.fov * Math.PI / 360) / (camera.zoom || 1), th = tv * camera.aspect;
    return Math.abs(_v2.x) <= Math.max(0, z) * th + r * Math.sqrt(1 + th * th) && Math.abs(_v2.y) <= Math.max(0, z) * tv + r * Math.sqrt(1 + tv * tv);
  }

  _fallback(dir, frame, expr, flip, flags = this.flags, dt = 0, on = true) {
    // enquanto o quadro certo não chega: o vizinho mais próximo da mesma animação, depois outro nível de detalhe
    const def = ANIMS[this.curAnim];
    const n = def.frames;
    const tries = [];
    for (const d of [-1, -2, 1, -3, 2, -4]) { const f = def.loop ? ((frame + d) % n + n) % n : frame + d; if (f >= 0 && f < n) tries.push([f, this.lod]); }
    if (!SHARP.fallback) { for (const L of LODS) if (L !== this.lod) tries.push([frame, L]); }
    else {
      // V9 (1.3): depois, qualquer quadro do ciclo no LOD certo; os LODs maiores (nítidos); por fim os menores, do maior para o menor
      if (def.loop) for (let d = 3; d <= n >> 1; d++) { tries.push([(frame + d) % n, this.lod]); tries.push([(frame - d + n) % n, this.lod]); }
      for (const L of LODS) if (L > this.lod) tries.push([frame, L]);
      for (let i = LODS.length - 1; i >= 0; i--) if (LODS[i] < this.lod) tries.push([frame, LODS[i]]);
      this.keepT = (this.keepT || 0) + dt;
    }
    for (const [f, L] of tries) {
      // V9 (1.3): não troca a imagem nítida que já está na tela por uma borrada enquanto o quadro certo está a caminho
      // (animação de uma vez — golpe, pulo — não espera: o movimento vale mais), nem nasce com uma borrada (HOLD_S)
      if (L < this.lod && (this.everDrawn ? SHARP.fallback && def.loop && this.srcH > L && this.keepT < KEEP_S : SHARP.hold && this.bornT <= HOLD_S)) return;
      const k = FrameService.key(this.rk, dir, this.curAnim, f, expr, L, flags);
      const e = this.svc.cache.get(k);
      if (e) { this.srcFam = this._fam(dir, expr, flags); if (L >= this.lod) this.keepT = 0; if (!this.everDrawn) this._fadeIn(on); if (this.fbKey !== k + flip) { this._draw(e, flip); this.fbKey = k + flip; } this.drawnKey = ''; this.everDrawn = true; if (this._hf) this._hf.frame = f; /* W4 (44): a arma 3D acompanha o quadro realmente mostrado */ return; }
    }
  }

  /** V9 (3.3): mostra a textura dividida deste quadro (cria na primeira vez: um desenho e um envio para todos). */
  _drawShared(e, flip) {
    const W = this.canvas.width, H = this.canvas.height;
    const key = (e.uid ||= ++_uid) + (flip ? '|f|' : '|') + W + 'x' + H;
    let p = POOL.get(key);
    if (!p) {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d');
      if (flip) { g.translate(W, 0); g.scale(-1, 1); }
      blitFrame(g, e, W, H);
      POOL.set(key, p = { canvas: cv, tex: dollTexture(cv), refs: 0, t0: 0 });
      p.tex.needsUpdate = true;
    }
    if (p !== this.pooled) {
      const old = this.tex;
      p.refs++;
      this._useTexture(p.tex, old);
      if (this.pooled) poolRelease(this.pooled); else old.dispose();
      this.pooled = p; this.canvas = p.canvas; this.tex = p.tex;
    }
    this.srcH = e.h;
  }

  _draw(e, flip) {
    if (this.shared && this.view.mesh) return this._drawShared(e, flip);
    const c = this.ctx2d, W = this.canvas.width, H = this.canvas.height;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    if (flip) { c.translate(W, 0); c.scale(-1, 1); }
    blitFrame(c, e, W, H);
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.srcH = e.h; // V9 (1.3): resolução do desenho que está na textura
    this.tex.needsUpdate = true;
  }

  _chooseLod(view, camera, dt) {
    const h = (view.e.size?.[1] || 2.2) * (this.spec.u / FRAME.units); // V8 (4.1a): altura do quadro inteiro
    const r = this.app.engine?.renderer;
    const vh = (r?.domElement?.height || 900) * (this.app.engine?.nextRatio || 1); // V9 (F3P-4): já pinta para a resolução da qualidade em preparação
    let px;
    if (camera.isPerspectiveCamera) {
      const d = Math.max(0.3, camera.position.distanceTo(view.displayPos));
      px = h / (2 * d * Math.tan(camera.fov * Math.PI / 360)) * vh;
    } else px = h * (camera.zoom || 1) * vh / Math.max(0.01, (camera.top - camera.bottom));
    this.px = px;
    const cap = QUALITY_MAX[prefs.quality] || 768;
    let want = LODS[LODS.length - 1];
    for (const L of LODS) if (L >= px * 1.05) { want = L; break; }
    // V9 (1.3): mais de 768 px na tela (ultra, tela com escala, 3ª pessoa): nível extra só na qualidade alta e para até NEAR_MAX bonecos
    if (want === LOD_NEAR && cap >= 768 && SHARP.near && (_near.has(this) || _near.size < NEAR_MAX) && this._onScreen(view, camera)) _near.add(this);
    else { _near.delete(this); want = Math.min(want, cap); }
    if (want > this.lod) return want; // sobe na hora
    if (want < this.lod) {
      if (this.lodWant !== want) { this.lodWant = want; this.lodT = 0; }
      this.lodT += dt;
      if (this.lodT > 0.8) return want; // desce com atraso (evita pisca-pisca)
    } else this.lodT = 0;
    return this.lod;
  }

  _placeMesh(view, mesh, def, lying, facing, dt) {
    const h = view.e.size?.[1] || 2.2;
    const bodyM = h / FRAME.units;
    const groundOff = this.spec.g / FRAME.units * h; // V8 (4.1a): folga do pé do quadro atual
    const target = lying ? 1 : 0;
    this.lie += (target - this.lie) * Math.min(1, dt * (target ? 3.5 : 5));
    if (Math.abs(target - this.lie) < 0.002) this.lie = target;
    const o = this._offsets(this.curAnim);
    // sentar: o pacote B deixa o token no piso e informa a altura do assento (e.furniture.h);
    // sem móvel, o boneco fica com os pés no chão (assento "invisível" na altura do joelho).
    // sentar no chão / montar / dirigir / assento de veículo: o quadril fica na altura do token.
    let y = -groundOff;
    if ((this.curAnim === 'sit' || this.curAnim === 'sit_arms' || def.chair) && !view.e.vehicleId) { const fh = view.e.furniture?.h; if (Number.isFinite(fh)) y += fh - o.seat * bodyM; }
    else y -= o.seat * bodyM; // veículos/montarias (pacote C): o token já está no assento
    // nado: o pacote D já afunda o token (nível − 0,74·altura do quadro); sobe um pouco p/ a água ficar no peito
    if (this.curAnim === 'swim') y += (0.74 * h - 0.8 * bodyM);
    if (this.lie > 0.001) {
      // deitado: o plano vira o "chão" (cabeça para trás de onde o token olha), centrado no token
      const k = this.lie;
      const ease = k * k * (3 - 2 * k);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = Math.PI / 2 - facing;
      mesh.rotation.x = -Math.PI / 2 * ease;
      const half = (groundOff + bodyM * 0.5) * ease;
      mesh.position.set(Math.cos(facing) * half, y * (1 - ease) + 0.04 * ease, Math.sin(facing) * half);
    } else {
      if (mesh.rotation.x !== 0) mesh.rotation.x = 0;
      mesh.position.set(0, y, 0);
    }
    // V9 (3.3): voadores pairam balançando; deitado ou morto, o corpo desce ao chão
    let lift = 0;
    if (this.hover) {
      this.hoverK += ((/^(cr_)?dea(d|th)/.test(this.curAnim) ? 0 : 1) - this.hoverK) * Math.min(1, dt * 4);
      lift = this.hover * this.hoverK * (1 - this.lie);
      if (lift > 0.001) mesh.position.y += lift + 0.06 * Math.sin(1.7 * this.hoverT + this.phase) * (lift / this.hover);
    }
    // placa do nome logo acima da cabeça (o addon reaplica depois dos outros pacotes)
    this.plateTop = (this.lie > 0.5 ? 0.45 : (o.top != null ? o.top * bodyM + y + groundOff : bodyM * 1.03 + y + groundOff)) + 0.12 + lift;
    this.applyPlate(view);
  }

  /** Posiciona a placa do nome acima da cabeça (soma o deslocamento do grupo de poses do pacote B). */
  applyPlate(view) {
    if (!view.plate || this.plateTop == null) return;
    if (view.baseRing && !view.baseRing.visible) return; // sendo carregado (o pacote B empilha as placas)
    const gy = view.act?.group?.position?.y || 0;
    view.plate.position.y = gy + this.plateTop;
    const s = 2 * Math.max(0.8, Math.min(1.1, (view.e.size?.[1] || 2.2) / FRAME.units / 1.6));
    view.plate.scale.set(s, s * 0.375, 1);
  }

  dispose() {
    this.disposed = true; _near.delete(this);
    if (this.pooled) { poolRelease(this.pooled); this.pooled = null; setTimeout(poolSweep, POOL_KEEP + 600); } else this.tex?.dispose();
    this.tex = null; this.canvas = null;
  }
}

/** Tamanho do token (m) para uma receita: [largura, altura] do quadro. */
export function dollTokenSize(recipe) {
  const r = normalize(recipe || {});
  const H = +(r.body.height * FRAME.units).toFixed(3);
  return [+(H * FRAME.aspect).toFixed(3), H];
}
