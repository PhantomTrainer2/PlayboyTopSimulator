// Camada de pose dos tokens (complemento de TokenView): insere um grupo entre view.anim e view.body
// e aplica as poses de forma procedural para quem não tem quadros próprios (imagem, spritesheet sem a
// animação, modelo sem o clipe): agachar (achatar), sentar (abaixar até o assento), sentar no chão,
// deitar/dormir (deitado ao longo da cama), esconder embaixo da cama, pulinho, pouso. Também escolhe a
// animação (anim) com fallback, mostra o objeto na mão, balões de emoji e a expressão derivada.
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { buildPrimitive } from '../engine/primitives.js';
import { disposeObject } from '../engine/optimize.js';
import { B, tokenH, emojiTexture, bubbleTexture } from './util.js';
import { airSignals } from '../characters/airSignals.js'; // V7 (14): rampa/ponte/degrau não é pulo

const UP = new THREE.Vector3(0, 1, 0);
const _v2 = new THREE.Vector3();
const _v = new THREE.Vector3(), _c = new THREE.Vector3(), _toCam = new THREE.Vector3(), _right = new THREE.Vector3();
const _axis = new THREE.Vector3(), _hand = new THREE.Vector3(), _mouth = new THREE.Vector3();
const _qs = new THREE.Quaternion();
const easeOut = k => 1 - Math.pow(1 - k, 3);
const easeBack = k => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);

/** Animações que caem para outras quando o token não tem a pedida (contrato V3). */
const FALLBACK = {
  run: ['walk'], crouch_walk: ['crouch', 'walk'], fall: ['jump'], sit_floor: ['sit'], lie: ['sleep', 'dead'], sleep: ['lie', 'dead'],
  carry: ['hold'], drag_pull: ['carry', 'hold'], pant: ['idle'], flip: ['jump'], flip_fail: ['fall', 'jump'], carry_shoulder: ['carry', 'hold'], carry_back: ['carry', 'hold'], eat: ['drink'], swim: ['walk'], grab: ['hold'],
  punch: ['attack'], slap: ['punch', 'attack'], throw: ['attack'], hurt: [],
  sneak: ['crouch_walk', 'walk'], drunk: ['walk'], drunk_fall: ['fall', 'jump'], climb: ['climb_idle', 'jump'], climb_idle: ['hang', 'climb', 'hold'],
  hang: ['climb_idle', 'climb', 'hold'], vault: ['jump'],
};
/** Clipes extras procurados em modelos 3D (o núcleo só liga idle/walk/attack/death). */
const CLIP_RX = {
  run: /run|sprint|correr/i, crouch_walk: /crouch.?walk|sneak.?walk|agach.*and/i, crouch: /crouch|sneak|agach/i, jump: /jump|pulo|pular/i,
  fall: /fall|queda|cair/i, sit_floor: /sit.?(floor|ground)|ground.?sit/i, sit: /sit|sentad|sentar/i, lie: /\blie\b|lying|lay|deitad/i,
  sleep: /sleep|dorm/i, punch: /punch|soco/i, slap: /slap|tapa/i, grab: /grab|agarr/i, throw: /throw|arremess/i, hold: /hold|segur/i,
  carry: /carry|carreg/i, drink: /drink|beb/i, eat: /\beat|comend|comer/i, hurt: /hurt|damage|dano/i, cheer: /cheer|victory|comemor/i,
  wave: /wave|acen/i, talk: /talk|fala/i, swim: /swim|nad/i, dodge: /dodge|esquiv/i,
  sneak: /sneak|stealth|tiptoe|furtiv/i, drunk: /drunk|b[eê]bad/i, climb: /climb|escal/i, hang: /hang|pendur/i, vault: /vault|parkour/i,
};

function hasAnim(view, n) {
  if (view.custom) return true; // mídia personalizada (boneco 'doll') decide o próprio fallback
  if (view.mixer) return !!view.actions?.[n];
  const m = view.e.media || {};
  if (m.type === 'sequence') return !!view.seqTextures?.[n];
  if (m.type === 'spritesheet') return !!m.animations?.[n];
  return false;
}
/** Nome de animação que o token realmente tem (ou null = deixa o núcleo escolher andar/parado). */
export function resolveAnim(view, name) {
  if (hasAnim(view, name)) return name;
  for (const f of FALLBACK[name] || []) if (hasAnim(view, f)) return f;
  return null;
}

/** A mídia desenha esta pose sozinha? (boneco: custom.handlesPose(pose) ou custom.poses; modelo: clipe; sprite: quadros) */
export function nativePose(view, pose) {
  const c = view.custom;
  if (c) {
    const r = typeof c.handlesPose === 'function' ? c.handlesPose(pose) : undefined;
    if (r !== undefined) return !!r;
    return Array.isArray(c.poses) ? c.poses.includes(pose) : false;
  }
  if (view.mixer) return !!view.actions?.[pose];
  const m = view.e.media || {};
  return (m.type === 'spritesheet' && !!m.animations?.[pose]) || (m.type === 'sequence' && !!view.seqTextures?.[pose]);
}

async function loadModelClips(view) {
  const P = view.act;
  P.clipsFor = view.model;
  const url = view.e.media?.url;
  if (!url || !view.mixer) return;
  let base = null;
  try { base = await view.ctx.assets.models?.get(url); } catch { return; }
  if (!base?.animations?.length || P.clipsFor !== view.model || !view.mixer) return;
  for (const [name, rx] of Object.entries(CLIP_RX)) {
    if (view.actions[name]) continue;
    const clip = base.animations.find(c => rx.test(c.name));
    if (clip) view.actions[name] = view.mixer.clipAction(clip);
  }
}

// ---------------------------------------------------------------- materiais (fantasma / tinta da roupa)
function materialsOf(view) {
  const out = [];
  if (view.mesh?.material) out.push(view.mesh.material);
  if (view.model) view.model.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m) out.push(m); });
  return out;
}
function applyGhost(view, on) {
  for (const m of materialsOf(view)) {
    // billboard do token: pontilhado por uniform (sem recompilar o shader no meio do jogo)
    if (m.userData.tokGhost) { m.userData.tokGhost.value = on ? 0.62 : 0; continue; }
    if (on && !m.userData._actGhost) {
      m.userData._actGhost = { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite };
      m.transparent = true; m.opacity = Math.min(m.opacity, 0.38); m.depthWrite = false; m.needsUpdate = true;
    } else if (!on && m.userData._actGhost) {
      Object.assign(m, m.userData._actGhost); delete m.userData._actGhost; m.needsUpdate = true;
    }
  }
}
/** Roupas simples (tokens que não são bonecos): multiplica a cor. */
export const TINT_OUTFITS = [
  { id: '', label: 'Roupa original', icon: '👤' },
  { id: 'escura', label: 'Roupa escura', icon: '🖤', tint: '#7a7a88' },
  { id: 'vermelha', label: 'Roupa vermelha', icon: '❤️', tint: '#e09090' },
  { id: 'azul', label: 'Roupa azul', icon: '💙', tint: '#9ab2ea' },
  { id: 'verde', label: 'Roupa verde', icon: '💚', tint: '#9fd09f' },
  { id: 'dourada', label: 'Roupa de festa (dourada)', icon: '✨', tint: '#f0d890' },
  { id: 'disfarce', label: 'Disfarce (capuz e sombras)', icon: '🥷', tint: '#55555f' },
];
function applyTint(view, outfit) {
  const def = TINT_OUTFITS.find(o => o.id === outfit && o.tint);
  for (const m of materialsOf(view)) {
    if (!m.color) continue;
    if (def) {
      if (!m.userData._actTint) m.userData._actTint = m.color.getHex();
      m.color.set(def.tint);
    } else if (m.userData._actTint !== undefined) { m.color.setHex(m.userData._actTint); delete m.userData._actTint; }
  }
}

// ---------------------------------------------------------------- objeto na mão
/** Monta o objeto segurado: primitiva do objeto pego (escala de mão) ou emoji do item. */
export function buildHandObject(held, maxDim = 0.3) {
  const ent = held?.entity || {};
  const wrap = new THREE.Group();
  wrap.userData.noPick = true;
  let obj = null;
  if (ent.primitive) {
    try { obj = buildPrimitive(ent.primitive, ent.params || {}, { entity: ent })?.object || null; } catch { obj = null; }
    if (!obj && CORE_SHAPES[ent.primitive]) {
      obj = new THREE.Mesh(CORE_SHAPES[ent.primitive](), new THREE.MeshStandardMaterial({ color: ent.material?.color || ent.color || '#9a8f80', roughness: 0.6 }));
      obj.position.y = 0.5;
      const g = new THREE.Group(); g.add(obj); obj = g;
    }
  }
  if (obj) {
    const inner = new THREE.Group();
    inner.add(obj);
    if (Array.isArray(ent.scale)) obj.scale.set(...ent.scale);
    const box = new THREE.Box3().setFromObject(inner);
    const size = box.getSize(_v);
    const big = Math.max(size.x, size.y, size.z) || 1;
    const s = Math.min(1, maxDim / big);
    inner.scale.setScalar(s);
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    inner.position.set(-cx * s, -box.min.y * s - size.y * s * 0.35, -cz * s);
    inner.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.userData.noPick = true; } });
    wrap.add(inner);
    wrap.userData.height = size.y * s;
  } else {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(held?.icon || '📦'), transparent: true, depthWrite: false }));
    sp.scale.setScalar(0.32);
    wrap.add(sp);
    wrap.userData.height = 0.3;
    wrap.userData.sprite = sp;
  }
  return wrap;
}
/** Formas simples do núcleo (objetos sem primitiva registrada). */
const CORE_SHAPES = {
  sphere: () => new THREE.SphereGeometry(0.5, 16, 12), cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  box: () => new THREE.BoxGeometry(1, 1, 1), barrel: () => new THREE.CylinderGeometry(0.4, 0.4, 1, 16), pillar: () => new THREE.CylinderGeometry(0.3, 0.35, 1, 12),
};
function disposeHand(obj) {
  if (!obj) return;
  obj.removeFromParent();
  const sp = obj.userData.sprite;
  if (sp) sp.material.dispose(); else disposeObject(obj);
}

// ---------------------------------------------------------------- API usada pelos outros arquivos
export function showBubble(view, ch, dur = 4) {
  const P = view?.act;
  if (!P) return;
  if (!P.bubble) {
    P.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTexture(ch), transparent: true, depthWrite: false }));
    P.bubble.center.set(0.5, 0);
    P.bubble.renderOrder = 12;
    P.bubble.userData.noPick = true;
    view.root.add(P.bubble);
  }
  P.bubble.material.map = bubbleTexture(ch);
  P.bubble.material.needsUpdate = true;
  P.bubbleT = dur; P.bubbleAge = 0; P.bubbleCh = ch;
  P.bubble.visible = true;
}
/** Pulinho no tabuleiro: altura h (m, da ficha) → amplitude e duração de um pulo de verdade (g = 15 m/s²). */
export function startHop(view, h = 0.95) {
  if (!view?.act) return;
  const amp = Math.max(0.35, Math.min(1.6, (h || 0.95) * 0.8));
  view.act.hop = { t: 0, dur: Math.max(0.42, 2 * Math.sqrt(2 * amp / 15)), amp };
}
export function landSquash(view) { if (view?.act) view.act.land = 1; }
/**
 * Comer/beber: leva o objeto da mão até a boca. opts: { kind:'food'|'drink'|'water', final, temp(held p/ objeto temporário) }
 */
export function startConsume(view, opts) {
  const P = view?.act;
  if (!P) return 0;
  const dur = opts.kind === 'food' ? 1.25 : opts.kind === 'water' ? 1.8 : 1.7;
  if (P.consume?.temp) disposeHand(P.consume.temp);
  const temp = opts.temp ? buildHandObject(opts.temp, 0.24) : null;
  if (temp) view.anim.add(temp);
  P.consume = { t: 0, dur, kind: opts.kind, final: !!opts.final, temp };
  return dur;
}
export function hideHeld(view, seconds) { if (view?.act) view.act.hideHeldUntil = performance.now() / 1000 + seconds; }

/** Direção "para trás" do token (cabeça ao deitar no chão). */
function backDir(e) { const f = e.facing || 0; return [-Math.cos(f), -Math.sin(f)]; }

// ---------------------------------------------------------------- complemento
export function installPoseAddon() {
  registerTokenAddon({
    create(view) {
      const g = new THREE.Group();
      g.name = 'token-pose';
      view.anim.remove(view.body);
      g.add(view.body);
      view.anim.add(g);
      view.act = {
        group: g, y: 0, lift: 0, sy: 1, lie: 0, lean: 0, dir: [1, 0], speed: 0, vy: 0,
        px: view.displayPos.x, py: view.displayPos.y, pz: view.displayPos.z,
        hop: null, land: 0, heldObj: null, heldKey: '', bubble: null, bubbleT: 0, consume: null,
        ghost: false, ghostMesh: null, tint: '', tintMesh: null, painT: 0, auraExpr: null, clipsFor: null,
      };
    },
    update(view, e, changes) {
      if (!view.act) return;
      if (!changes || 'held' in changes || Object.keys(changes).some(k => k.startsWith('held.'))) view.act.heldDirty = true;
    },
    dispose(view) {
      const P = view.act;
      if (!P) return;
      disposeHand(P.heldObj);
      if (P.consume?.temp) disposeHand(P.consume.temp);
      if (P.bubble) { P.bubble.removeFromParent(); P.bubble.material.dispose(); }
    },
    anim(view, want, { moving, dead }) {
      const P = view.act;
      if (!P || dead) return null;
      const e = view.e, pose = e.pose || '';
      if (e.vehicleId || e.mountId) return null; // pose/animação do assento: pacote C
      let w = null;
      const trip = B.tripView?.get(e.id);
      if (B.carriers.has(e.id)) w = B.carriers.get(e.id)?.e?.carry?.style === 'grab' ? 'hurt' : 'idle';
      else if ((trip && trip.t < trip.dur) || (e.drunk || 0) >= 0.95) w = 'drunk_fall'; // tombo ou caído de bêbado (V5)
      else if (P.flip && !P.teleport) w = P.flip.ok ? 'flip' : 'flip_fail'; // V8 (2.1f): giro no ar / queda de mau jeito (visível para todos)
      else if (P.roll && !P.teleport) w = 'flip'; // V9 (2.2e): rolando ladeira abaixo (encolhido)
      else if (e.climbing) w = P.climbMove > 0 ? 'climb' : ((e.stamina ?? 1) < 0.25 ? 'hang' : 'climb_idle');
      else if (P.vault > 0) w = 'vault';
      else if ((P.hop || P.rising || P.falling) && !P.teleport) w = (P.hop ? P.hop.t / P.hop.dur < 0.5 : P.vy > 0) ? 'jump' : 'fall';
      else if (!pose && !moving && B.hooks.exhausted?.(e)) w = 'pant'; // V8 (2.1e): sem fôlego — mãos nos joelhos (campo `exhausted` sincronizado)
      else switch (pose) {
        case 'crouch': w = moving ? 'crouch_walk' : 'crouch'; break;
        case 'sit': case 'sit_floor': case 'lie': case 'sleep': w = pose; break;
        case 'hidden': w = e.furniture?.mode === 'hide-under' ? 'lie' : 'crouch'; break;
        case 'carry': { const st = e.carry?.style; w = st === 'shoulder' ? 'carry_shoulder' : st === 'back' ? 'carry_back' : st === 'grab' ? 'grab' : st === 'drag' ? 'drag_pull' : 'carry'; break; }
        default: break;
      }
      if (!w) {
        const g = B.hooks.gaitOf?.(view, P.speed) || (P.speed > 4.3 ? 'run' : 'walk');
        if (P.consume) w = P.consume.kind === 'food' ? 'eat' : 'drink';
        else if (moving && P.speed > 0.2 && (e.drunk || 0) >= 0.3 && g !== 'run') w = 'drunk';
        else if (moving && P.speed > 0.2 && g === 'sneak') w = 'sneak';
        else if (moving && g === 'run') w = 'run';
        else if (!moving && e.held) w = 'hold';
      }
      return w ? resolveAnim(view, w) : null;
    },
    tick(view, dt, t, camera) {
      const P = view.act;
      if (!P || dt <= 0) return;
      const e = view.e;
      const h = tokenH(e), w = e.size?.[0] ?? 1;
      // velocidade (local e remota) a partir da posição exibida
      const dp = view.displayPos;
      const inst = Math.hypot(dp.x - P.px, dp.z - P.pz) / dt;
      const jumpY = Math.abs(dp.y - P.py);
      // teletransporte (entrar/sair do veículo, levantar do móvel, recarregar): não é pulo nem queda
      if ((P.teleportUntil || 0) > performance.now()) P.teleport = Math.max(P.teleport || 0, 1);
      if (inst > 40 || jumpY > 0.5 || e.vehicleId || e.mountId || e.climbing) { P.vy = 0; if (inst > 40 || jumpY > 0.5) P.teleport = Math.max(P.teleport || 0, 2); }
      else {
        const ivy = (dp.y - P.py) / dt;
        P.speed += (inst - P.speed) * Math.min(1, dt * 6);
        P.vy += (ivy - P.vy) * Math.min(1, dt * 10);
      }
      if (P.teleport > 0) {
        P.teleport--; P.vy = 0;
        // o boneco (pacote A) mede a própria velocidade: um teletransporte (sair do veículo, levantar do móvel) virava
        // "andar/correr" e "cair" por meio segundo — zera a medição dele também
        const c = view.custom?.controller;
        if (c && typeof c.speed === 'number') { c.speed = 0; c.vy = 0; c.lastPos?.copy?.(dp); if (c.air) c.air = null; }
      }
      P.px = dp.x; P.py = dp.y; P.pz = dp.z;
      P.stairs = !view.fall && !!B.app?.levels?.onStairs?.(dp.x, dp.y, dp.z); // V5 (28): degrau não é pulo/queda
      // V7 (14): pulo/queda de verdade × subir a ponte/rampa correndo ou pisar num degrau (antes: |vy| > 1,2 m/s já era
      // "pulo" — e o boneco recebia essa animação daqui); quem me move sabe se estou no ar (characters/airSignals.js)
      if (B.app) { const s = airSignals(B.app, view, P.vy, P.speed, dt, P.airMem ||= {}, 1.2, 1.2, P.stairs); P.rising = s.rising; P.falling = s.falling; P.airMoving = s.moving; }
      else { P.rising = P.vy > 1.2 && !P.stairs; P.falling = P.vy < -1.2 && !P.stairs; P.airMoving = Math.abs(P.vy) > 0.8; }
      if (P.vault > 0) P.vault = Math.max(0, P.vault - dt);
      if (P.climbMove > 0) P.climbMove = Math.max(0, P.climbMove - dt);
      if (view.model && view.mixer && P.clipsFor !== view.model) loadModelClips(view);

      camera.getWorldPosition(_c);
      _toCam.set(_c.x - dp.x, 0, _c.z - dp.z);
      if (_toCam.lengthSq() < 1e-4) _toCam.set(0, 0, 1);
      _toCam.normalize();
      _right.set(_toCam.z, 0, -_toCam.x);

      const carried = B.carriers.has(e.id);
      if (!carried || B.carriers.get(e.id)?.e?.carry?.style === 'drag') this._pose(view, P, e, h, dt); // V8 (2.2b): arrastado deita pelo facing
      this._held(view, P, e, h, w, dt, t);
      this._bubble(view, P, e, h, dt);
      // fantasma: escondido (guarda-roupa/cama) — só dono e mestre recebem o token
      const ghost = !!e.concealed;
      if (ghost !== P.ghost || (ghost && view.mesh !== P.ghostMesh)) { applyGhost(view, ghost); P.ghost = ghost; P.ghostMesh = view.mesh; }
      // roupa simples (tinta) para tokens que não são bonecos
      const outfit = e.media?.type === 'doll' ? '' : (typeof e.outfit === 'string' ? e.outfit : '');
      if (outfit !== P.tint || (outfit && (view.mesh || view.model) !== P.tintMesh)) { applyTint(view, outfit); P.tint = outfit; P.tintMesh = view.mesh || view.model; }
      // expressão derivada (o boneco do pacote A lê view.expressionOverride)
      if (P.painT > 0) P.painT -= dt;
      const dead = view.ctx.isDead(e);
      view.expressionOverride = dead ? 'dead' : (e.pose === 'sleep' ? 'sleep' : P.painT > 0 ? 'pain' : (e.drunk || 0) >= 0.35 ? 'drunk' : P.auraExpr || null);
    },
    _pose(view, P, e, h, dt) {
      const pose = e.pose || '';
      if (e.vehicleId || e.mountId) {
        // no assento quem posiciona é o pacote C: sem agachar/achatar/esticar pela velocidade vertical
        P.y = 0; P.lift = 0; P.sy = 1; P.lie = 0; P.lean = 0; P.vy = 0; P.hop = null; P.land = 0;
        P.group.position.set(0, 0, 0); P.group.scale.set(1, 1, 1); P.group.quaternion.identity();
        P.top = h; if (view.plate) view.plate.position.y = h + 0.12;
        return;
      }
      const fur = e.furniture || null;
      const native = !!pose && nativePose(view, pose);
      // morto/caído (camada de animação do combate): deita de costas no chão, cabeça para trás, direção fixa
      const down = B.app?.arms?.animator?.state?.get?.(e.id)?.down || null;
      const dsk = down ? (B.app?.deathPose?.(view, e) || null) : null; // V5 (82, pacote R): 'sit' = morre sentado no móvel
      const animDown = !!down && dsk !== 'sit';
      let ty = 0, lift = 0, sy = 1, lie = 0, lean = 0, dir = null;
      const trip = B.tripView?.get(e.id);
      if (trip) {
        trip.t += dt;
        if (trip.t >= trip.dur) B.tripView.delete(e.id);
      }
      const nativeFall = !!(view.custom && B.hooks.dollHas?.('drunk_fall'));
      let tripLie = trip && !nativeFall ? (trip.t < 0.25 ? trip.t / 0.25 : trip.t > trip.dur - 0.6 ? Math.max(0, (trip.dur - trip.t) / 0.6) : 1) : 0;
      // caído de bêbado (V5, 81): deita de bruços e só levanta quando a embriaguez baixa
      const passOut = (e.drunk || 0) >= 0.95 && !e.vehicleId && !e.mountId && !B.carriers.has(e.id) && !pose;
      P.passOut = (P.passOut || 0) + ((passOut ? 1 : 0) - (P.passOut || 0)) * Math.min(1, dt * (passOut ? 4 : 1.6));
      if (P.passOut < 0.005) P.passOut = 0;
      if (!nativeFall && P.passOut > tripLie) tripLie = P.passOut;
      if (animDown) { lie = 1; lift = 0.02; dir = backDir(e); if (dsk === 'bed') { lift = fur?.h ?? 0.04; dir = fur?.dir || dir; } }
      else if (tripLie > 0) { lie = tripLie; lift = 0.03; const f = e.facing || 0; dir = [Math.cos(f), Math.sin(f)]; }
      else switch (dsk === 'sit' ? 'sit' : pose) {
        case 'crouch': if (!native) sy = 0.7; break;
        case 'sit': if (!native) { sy = 0.9; ty = (fur?.h ?? 0.46) - h * 0.5 * sy; lean = dsk === 'sit' ? 0.36 : fur?.recline || 0; } break;
        case 'sit_floor': if (!native) { sy = 0.8; ty = -h * 0.36; } break;
        case 'lie': case 'sleep':
          lift = fur?.h ?? 0.04; if (!native) { lie = 1; dir = fur?.dir || backDir(e); }
          break;
        case 'hidden':
          if (fur?.mode === 'hide-under') { lift = 0.03; lie = 1; dir = fur.dir || backDir(e); } else sy = 0.9;
          break;
        default: break;
      }
      // pulinho (tabuleiro) e pouso
      if (P.hop) {
        P.hop.t += dt;
        const k = Math.min(1, P.hop.t / P.hop.dur);
        ty += (P.hop.amp ?? 0.75) * Math.sin(k * Math.PI);
        sy *= k < 0.12 ? 1 - 0.15 * Math.sin(k / 0.12 * Math.PI) : 1 + 0.07 * Math.sin(k * Math.PI);
        if (k >= 1) { P.hop = null; P.land = 1; }
      }
      if (P.land > 0) { sy *= 1 - 0.14 * Math.sin(P.land * Math.PI); P.land = Math.max(0, P.land - dt * 4); }
      if ((P.rising || P.falling) && !P.hop && !P.stairs) sy *= 1 + Math.max(-0.06, Math.min(0.08, P.vy * 0.016));
      // comer/beber: inclina um pouco para trás ao beber
      if (P.consume && !lie) {
        const k = P.consume.t / P.consume.dur;
        const ph = k < 0.3 ? easeOut(k / 0.3) : k < 0.75 ? 1 : 1 - easeOut((k - 0.75) / 0.25);
        if (P.consume.kind === 'water') { sy *= 1 - 0.25 * ph; ty -= 0.05 * ph; } else lean -= (P.consume.kind === 'drink' ? 0.12 : 0.04) * ph;
      }
      const k = Math.min(1, dt * 8);
      P.y += (ty - P.y) * k; P.lift += (lift - P.lift) * k; P.sy += (sy - P.sy) * Math.min(1, dt * 14);
      if (animDown) P.lie = Math.max(0, Math.min(1, easeBack(Math.min(1, down.amt || 0)))); // segue o tempo da queda (com quique)
      else if (tripLie > 0) P.lie = tripLie;
      else P.lie += (lie - P.lie) * Math.min(1, dt * 5);
      // bêbado: balança de um lado para o outro (no plano da tela)
      const dk = (e.drunk || 0) >= 0.25 && !lie ? Math.min(1, e.drunk) : 0;
      P.swayT = (P.swayT || 0) + dt;
      const sway = dk ? (Math.sin(P.swayT * 1.7) * 0.6 + Math.sin(P.swayT * 3.1 + 1.3) * 0.4) * 0.07 * dk : (dsk === 'sit' && !native ? 0.24 : 0); // morto sentado: tombado de lado
      P.lean += (lean - P.lean) * k;
      if (dir) P.dir = dir;
      const g = P.group;
      g.position.set(0, P.y + P.lift, 0);
      g.scale.set(1, P.sy, 1);
      if (P.lie > 0.002) {
        const dx = P.dir[0], dz = P.dir[1];
        _axis.set(dz, 0, -dx).normalize(); // UP × dir
        // na cama a cabeça fica um pouco erguida (no travesseiro)
        g.quaternion.setFromAxisAngle(_axis, (Math.PI / 2 - (pose !== 'hidden' && !animDown ? fur?.tilt || 0 : 0)) * P.lie);
        g.position.x -= dx * h * 0.5 * P.lie; g.position.z -= dz * h * 0.5 * P.lie;
        // billboard: deixa de encarar a câmera e deita voltado para cima, com a cabeça para `dir`
        if (view.mesh && (e.billboard || 'y') === 'y') {
          const cur = view.mesh.rotation.y, tgt = Math.atan2(-dx, -dz);
          let d = tgt - cur;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          view.mesh.rotation.y = cur + d * P.lie;
          if (view.sideTex?.front && P.lie > 0.5) {
            const mat = view.mesh.material, tex = view.sideTex.front;
            if (mat.map !== tex) { mat.map = tex; mat.emissiveMap = tex; if (view.mesh.customDepthMaterial) view.mesh.customDepthMaterial.map = tex; }
            view.mesh.scale.x = 1;
            view._view = 'lie';
          }
        }
      } else if (Math.abs(P.lean) > 0.002) {
        g.quaternion.setFromAxisAngle(_right, -P.lean);
      } else g.quaternion.identity();
      if (sway) g.quaternion.premultiply(_qs.setFromAxisAngle(_toCam, sway));
      // V8 (2.1f): flip no ar — gira no plano da tela em torno do centro do corpo (sentido do movimento); falha = tomba torto. Sem alocação.
      if (P.flip) {
        const F = P.flip;
        F.t += dt;
        const k = Math.min(1, F.t / F.dur);
        const side = Math.cos(e.facing || 0) * _right.x + Math.sin(e.facing || 0) * _right.z >= 0 ? 1 : -1;
        const ang = F.ok ? -side * Math.PI * 2 * (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2) : -side * 1.05 * Math.sin(Math.min(1, k * 1.4) * Math.PI / 2);
        _qs.setFromAxisAngle(_toCam, ang);
        g.quaternion.premultiply(_qs);
        _v.set(0, h * 0.5 * P.sy, 0); _v2.copy(_v).applyQuaternion(_qs);
        g.position.add(_v).sub(_v2);
        if (F.t >= F.dur + (F.ok ? 0 : 0.35)) { P.flip = null; P.land = 1; }
      }
      // V9 (2.2e): rolando ladeira abaixo — gira de ponta a ponta no sentido da descida (eixo = UP × direção do corpo), em torno do centro do corpo. Sem alocação.
      if (P.roll) {
        const R = P.roll, rf = e.facing || 0;
        R.t += dt;
        _axis.set(Math.sin(rf), 0, -Math.cos(rf));
        _qs.setFromAxisAngle(_axis, R.rate * Math.min(R.t, R.dur));
        g.quaternion.premultiply(_qs);
        _v.set(0, h * 0.5 * P.sy, 0); _v2.copy(_v).applyQuaternion(_qs);
        g.position.add(_v).sub(_v2);
        if (R.t >= R.dur) { P.roll = null; P.land = 1; }
      }
      // nome/barras e balões acompanham a altura da pose
      P.top = (P.y + P.lift + h * P.sy) * (1 - P.lie) + (P.lift + 0.32) * P.lie;
      if (view.plate) view.plate.position.y = P.top + 0.12;
    },
    _held(view, P, e, h, w, dt, t) {
      const key = e.held ? JSON.stringify([e.held.entity?.primitive, e.held.entity?.params, e.held.entity?.scale, e.held.icon]) : '';
      if (key !== P.heldKey || P.heldDirty) {
        if (key !== P.heldKey) { disposeHand(P.heldObj); P.heldObj = key ? buildHandObject(e.held) : null; if (P.heldObj) view.anim.add(P.heldObj); }
        P.heldKey = key; P.heldDirty = false;
      }
      const C = P.consume;
      let ph = 0, k = 0;
      if (C) {
        C.t += dt;
        k = Math.min(1, C.t / C.dur);
        ph = k < 0.3 ? easeOut(k / 0.3) : k < 0.75 ? 1 : 1 - easeOut((k - 0.75) / 0.25);
      }
      // mão: lado direito do corpo na tela (o esquerdo se houver arma sacada na mão)
      const f = e.facing || 0;
      let side = Math.cos(f) * _right.x + Math.sin(f) * _right.z >= 0 ? 1 : -1;
      if (e.equipped?.weaponId && e.equipped.drawn !== false) side = -side;
      const sy = P.sy, base = P.y + P.lift;
      _hand.copy(_right).multiplyScalar(w * 0.27 * side).addScaledVector(UP, base + h * 0.44 * sy).addScaledVector(_toCam, 0.1);
      _mouth.copy(_right).multiplyScalar(w * 0.05 * side).addScaledVector(UP, base + h * 0.86 * sy).addScaledVector(_toCam, 0.14);
      const placing = obj => {
        obj.position.lerpVectors(_hand, _mouth, ph);
        obj.quaternion.identity();
        if (C && (C.kind === 'drink') && ph > 0) obj.rotateOnWorldAxis(_toCam, -side * 1.9 * ph);
      };
      const now = performance.now() / 1000;
      if (P.heldObj) {
        const hidden = (P.hideHeldUntil || 0) > now || B.carriers.has(e.id) || e.pose === 'hidden' || P.lie > 0.5;
        P.heldObj.visible = !hidden && view.root.visible;
        placing(P.heldObj);
        let s = Math.max(0.05, e.held?.left ?? 1);
        if (C?.final && !C.temp && k > 0.45) { s *= Math.max(0, 1 - (k - 0.45) / 0.25); P.heldObj.position.lerp(_v.set(0, base + h * 0.55 * sy, 0), Math.min(1, (k - 0.45) / 0.3)); }
        P.heldObj.scale.setScalar(s);
      }
      if (C?.temp) {
        placing(C.temp);
        if (C.final && k > 0.45) { C.temp.scale.setScalar(Math.max(0.001, 1 - (k - 0.45) / 0.25)); C.temp.position.lerp(_v.set(0, base + h * 0.55 * sy, 0), Math.min(1, (k - 0.45) / 0.3)); }
        C.temp.visible = view.root.visible;
      }
      if (C && k >= 1) { if (C.temp) disposeHand(C.temp); P.consume = null; }
    },
    _bubble(view, P, e, h, dt) {
      if (!P.bubble || !P.bubble.visible) return;
      P.bubbleAge += dt;
      const k = Math.min(1, P.bubbleAge / 0.25);
      const s = 0.5 * Math.max(0.01, easeBack(k));
      P.bubble.scale.set(s, s * 1.125, 1);
      P.bubble.position.set(0, (P.top ?? h) + (view.plate?.visible ? 0.75 : 0.3) + Math.sin(P.bubbleAge * 3) * 0.03, 0);
      P.bubble.material.opacity = Math.min(1, Math.max(0, (P.bubbleT - P.bubbleAge) / 0.5));
      if (P.bubbleAge >= P.bubbleT) P.bubble.visible = false;
    },
  });
}
