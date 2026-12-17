// Sistemas de câmera: tática/orbital, isométrica, terceira pessoa (sobre o ombro), livre e
// diretor (modo streamer com trilhos cinematográficos).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Emitter } from '../core/events.js';
import { clamp } from '../core/util.js';

const ease = {
  linear: t => t,
  inOut: t => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  out: t => 1 - (1 - t) ** 3,
  in: t => t * t * t,
};

export const CAMERA_MODES = [
  { id: 'orbit', label: 'Tática (orbital)', key: '1' },
  { id: 'iso', label: 'Isométrica (ângulo fixo)', key: '2' },
  { id: 'follow', label: 'Terceira pessoa', key: '3' },
  { id: 'free', label: 'Livre (voo)', key: '4' },
];

/** V8 (1.6b): inclinação da câmera de 3ª pessoa (rad): quase vertical para o céu (−) e para o chão (+). */
export const FOLLOW_PITCH = { min: -1.5, max: 1.5 };

/** Yaw da câmera de 3ª pessoa para ficar ATRÁS de um token que olha na direção (cos f, sin f). */
export const yawBehind = f => Math.atan2(-Math.cos(f), -Math.sin(f));

export class CameraController extends Emitter {
  constructor(engine, dom) {
    super();
    this.engine = engine;
    this.camera = engine.camera;
    this.dom = dom;
    this.mode = 'orbit';
    this.controls = new OrbitControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.screenSpacePanning = false;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 250;
    this.controls.zoomSpeed = 1.2;
    this.controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.target.set(0, 0, 0);
    this.keys = new Set();
    this._drag = { on: false, lx: 0, ly: 0, pid: null }; // V8 (1.6a): arrasto do botão direito (3ª pessoa/livre) — campo da instância para o reset central alcançar
    this.followTarget = null; // view do token
    this.followYaw = 0;
    this.followPitch = 0.25;
    this.followDist = 3.2;
    this.flight = null;
    this.rail = null;
    this.freeYaw = 0; this.freePitch = -0.3;
    this.inputEnabled = true;
    this.aim = 0;            // 0..1: mira sobre o ombro (aproxima e desloca a câmera em 3ª pessoa)
    this._shake = null;      // tremor de câmera
    this.locked = false;     // câmera presa pelo mestre (cena cinematográfica)
    this.mouseLook = false;  // V5 (17): 3ª pessoa/livre — mover o mouse gira a câmera (ponteiro travado; Esc solta)
    this.lookSens = 1;
    this.groundProbe = null; // V8 (1.6b): (x, z, fromY, ignoreId) → altura do piso (app.js liga ao SceneManager)
    this._gpT = 0; this._gpY = 0;
    this.wallFix = null;  // V9 (1.1a): (ox, oy, oz, dx, dy, dz, len, parar) → distância corrigida (app.js liga à grade de segmentos)
    this.wallStop = false; // Ajustes "Câmera para nas paredes": false = atravessa (bolha do raio-X abre a parede), mas nunca fica dentro da espessura
    this.aimCamOn = false;   // V7 (1): câmera de mira (Y) — sobre o ombro, pivô no ombro, olha para cima/baixo
    this.aimCam = 0;         // 0..1 (transição suave)
    this.shoulder = 1;       // 1 = ombro direito, -1 = esquerdo
    this._bindKeys();
    engine.onUpdate((dt) => this.update(dt), -10);
  }

  get target() { return this.controls.target; }

  _bindKeys() {
    const isTyping = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable || a.tagName === 'SELECT'); };
    window.addEventListener('keydown', e => { if (!isTyping() && this.inputEnabled) this.keys.add(e.code); });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.resetInput());
    // terceira pessoa / livre: arrastar com botão direito gira a câmera
    const D = this._drag;
    this.dom.addEventListener('pointerdown', e => {
      this._lastPointerId = e.pointerId;
      if (this.locked || this.mouseLook) return;
      if ((this.mode === 'follow' || this.mode === 'free') && e.button === 2) { D.on = true; D.lx = e.clientX; D.ly = e.clientY; D.pid = e.pointerId; this.dom.setPointerCapture(e.pointerId); }
    });
    // câmera pelo mouse (V5, 17): com o ponteiro travado (Pointer Lock) o movimento relativo gira a câmera
    this.dom.addEventListener('pointermove', e => {
      if (!this.mouseLook || this.locked || document.pointerLockElement !== this.dom) return;
      this.look(e.movementX || 0, e.movementY || 0);
    });
    document.addEventListener('pointerlockchange', () => {
      const on = document.pointerLockElement === this.dom;
      if (!on && this.mouseLook) { this.mouseLook = false; this.emit('mouselook', false); } // Esc (o navegador solta) ou saiu da janela
    });
    // Esc também desliga (o navegador já solta o ponteiro sozinho; isto cobre quando o evento chega à página)
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && this.mouseLook) this.setMouseLook(false); }, true);
    document.addEventListener('pointerlockerror', () => { if (this.mouseLook) { this.mouseLook = false; this.emit('mouselook', false); this.emit('mouselookerror'); } });
    this.dom.addEventListener('pointermove', e => {
      if (!D.on) return;
      if (e.buttons !== undefined && !(e.buttons & 2)) { D.on = false; return; } // V8 (1.6a): o botão direito já foi solto (soltou fora da janela/Alt+Tab)
      const dx = e.clientX - D.lx, dy = e.clientY - D.ly; D.lx = e.clientX; D.ly = e.clientY;
      if (this.mode === 'follow') { this.followYaw -= dx * 0.005; this.followPitch = clamp(this.followPitch + dy * 0.004, FOLLOW_PITCH.min, FOLLOW_PITCH.max); }
      else { this.freeYaw -= dx * 0.004; this.freePitch = clamp(this.freePitch - dy * 0.004, -1.5, 1.5); }
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) this.dom.addEventListener(t, () => { D.on = false; });
    this.dom.addEventListener('wheel', e => {
      if (this.mode === 'follow') { this.followDist = clamp(this.followDist * (e.deltaY > 0 ? 1.1 : 0.9), 1.2, 15); e.preventDefault(); }
    }, { passive: false });
  }

  /**
   * V8 (1.6a): zera TODO estado de arrasto/entrada da câmera (blur, aba oculta, pointercancel, entrar/sair de veículo).
   * keepLook: não desliga a câmera pelo mouse nem esquece as teclas (usado em transições de veículo).
   */
  resetInput({ keepLook = false } = {}) {
    if (this._resetting) return;
    this._resetting = true;
    try {
      const D = this._drag;
      if (D.pid != null) { try { this.dom.releasePointerCapture?.(D.pid); } catch { } }
      D.on = false; D.pid = null;
      if (!keepLook) { this.keys.clear(); if (this.mouseLook) this.setMouseLook(false); }
      // OrbitControls fica "girando" se o pointerup nunca chega (Alt+Tab no meio do arrasto): cancela o gesto dele
      const oc = this.controls;
      if (oc && oc.state !== undefined && oc.state !== -1) {
        try { this.dom.dispatchEvent(new PointerEvent('pointercancel', { pointerId: this._lastPointerId ?? 1, pointerType: 'mouse' })); } catch { }
        if (oc.state !== -1) oc.state = -1;
      }
      this.controls.enabled = (this.mode === 'orbit' || this.mode === 'iso') && !this.locked;
    } finally { this._resetting = false; }
  }

  /** Gira a câmera de 3ª pessoa/livre por um movimento relativo do mouse (px). */
  look(dx, dy) {
    const s = this.lookSens || 1;
    if (this.mode === 'follow') { this.followYaw -= dx * 0.0035 * s; this.followPitch = clamp(this.followPitch + dy * 0.003 * s, FOLLOW_PITCH.min, FOLLOW_PITCH.max); }
    else if (this.mode === 'free') { this.freeYaw -= dx * 0.003 * s; this.freePitch = clamp(this.freePitch - dy * 0.003 * s, -1.5, 1.5); }
  }

  /** Liga/desliga a câmera pelo mouse (3ª pessoa ou livre). Esc solta (o navegador libera o ponteiro). */
  setMouseLook(on) {
    on = !!on && (this.mode === 'follow' || this.mode === 'free') && !this.locked;
    if (on) {
      this.mouseLook = true;
      try {
        const p = this.dom.requestPointerLock?.();
        p?.catch?.(() => { if (this.mouseLook) { this.mouseLook = false; this.emit('mouselook', false); this.emit('mouselookerror'); } });
      } catch { this.mouseLook = false; }
    } else {
      this.mouseLook = false;
      if (document.pointerLockElement === this.dom) { try { document.exitPointerLock?.(); } catch { } }
    }
    this.emit('mouselook', this.mouseLook);
    return this.mouseLook;
  }
  toggleMouseLook() { return this.setMouseLook(!this.mouseLook); }

  // ---------------------------------------------------------------- V8 (2.4g): olho mágico (visão de 1ª pessoa num ponto fixo)
  /**
   * Põe a câmera em `pos` olhando para `dir` (vetor no mundo) com lente larga. O modo, o alvo seguido, o zoom e o ponteiro travado
   * ficam guardados e voltam em stopPeek(). O mouse "olha" um pouco (setPeekLook: ±35° / ±22°). Só desta aba: nada vai ao servidor.
   */
  startPeek({ pos, dir, fov = 100, near = 0.01, maxYaw = 0.61, maxPitch = 0.38 }) {
    if (this._peek) return false;
    const cam = this.camera;
    if (this.mouseLook) this.setMouseLook(false);
    this.flight = null;
    if (this.rail) this.stopRail();
    const d = new THREE.Vector3(...dir).normalize();
    this._peek = {
      saved: { pos: cam.position.clone(), target: this.controls.target.clone(), fov: cam.fov, near: cam.near, enabled: this.controls.enabled, quat: cam.quaternion.clone() },
      pos: new THREE.Vector3(...pos), yaw0: Math.atan2(d.x, d.z), pitch0: Math.asin(clamp(d.y, -1, 1)), yaw: 0, pitch: 0, maxYaw, maxPitch,
    };
    this.controls.enabled = false;
    cam.fov = fov; cam.near = near; cam.updateProjectionMatrix();
    this._updatePeek();
    this.emit('peek', true);
    return true;
  }
  /** Direção do olhar: desvio do mouse em fração (-1..1) da largura/altura da tela. */
  setPeekLook(nx, ny) {
    const P = this._peek;
    if (!P) return;
    P.yaw = clamp(-nx, -1, 1) * P.maxYaw;
    P.pitch = clamp(-ny, -1, 1) * P.maxPitch;
  }
  stopPeek() {
    const P = this._peek;
    if (!P) return;
    this._peek = null;
    const cam = this.camera, S = P.saved;
    cam.fov = S.fov; cam.near = S.near; cam.updateProjectionMatrix();
    cam.position.copy(S.pos);
    cam.quaternion.copy(S.quat);
    this.controls.target.copy(S.target);
    this.controls.enabled = S.enabled && !this.locked;
    if (this.mode === 'orbit' || this.mode === 'iso') this.controls.update();
    this.emit('peek', false);
  }
  get peeking() { return !!this._peek; }
  _updatePeek() {
    const P = this._peek, cam = this.camera;
    if (this.locked || this.rail) { this.stopPeek(); return; } // cena cinematográfica do mestre: sai do olho mágico
    const yaw = P.yaw0 + P.yaw, pitch = clamp(P.pitch0 + P.pitch, -1.2, 1.2);
    cam.position.copy(P.pos);
    this._pk ||= new THREE.Vector3();
    this._pk.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).add(P.pos);
    cam.lookAt(this._pk);
    this.controls.target.copy(this._pk);
  }

  setMode(mode, opts = {}) {
    if (this._peek) this.stopPeek(); // V8 (2.4g)
    const prev = this.mode;
    if (this.mouseLook && mode !== 'follow' && mode !== 'free') this.setMouseLook(false);
    this.mode = mode;
    this.flight = null;
    this.controls.enabled = mode === 'orbit' || mode === 'iso';
    if (mode === 'iso') {
      const ang = THREE.MathUtils.degToRad(opts.polar ?? 55);
      this.controls.minPolarAngle = this.controls.maxPolarAngle = ang;
      this.controls.enableRotate = true;
    } else {
      this.controls.minPolarAngle = 0;
      this.controls.maxPolarAngle = Math.PI * 0.495;
    }
    // espectador: câmera de 3ª pessoa SEM controlar o token (câmera cinematográfica levada pelo mestre)
    this.spectate = mode === 'follow' && !!opts.spectate;
    if (mode === 'follow') {
      if (opts.view) this.followTarget = opts.view;
      if (this.followTarget) this.followYaw = yawBehind(this.followTarget.e.facing || 0);
    }
    if (mode === 'free') {
      const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
      this.freeYaw = Math.atan2(-dir.x, -dir.z);
      this.freePitch = Math.asin(clamp(dir.y, -1, 1));
    }
    if ((mode === 'orbit' || mode === 'iso') && (prev === 'follow' || prev === 'free')) {
      const t = prev === 'follow' && this.followTarget ? this.followTarget.displayPos.clone() : this.camera.position.clone().add(new THREE.Vector3(0, -this.camera.position.y, 0));
      this.controls.target.copy(t);
      this.controls.update();
    }
    this.emit('mode', mode);
  }

  /** Voa suavemente para uma posição/alvo. */
  flyTo(position, target, duration = 1.2, easing = 'inOut') {
    if (this._peek) this.stopPeek(); // V8 (2.4g)
    this.flight = {
      t: 0, duration: Math.max(0.01, duration), easing,
      p0: this.camera.position.clone(), p1: new THREE.Vector3(...(position.isVector3 ? position.toArray() : position)),
      t0: this.controls.target.clone(), t1: new THREE.Vector3(...(target.isVector3 ? target.toArray() : target)),
    };
    if (this.mode === 'follow' || this.mode === 'free') this.setMode('orbit');
  }

  /** Centraliza a câmera num ponto mantendo o ângulo atual. */
  focusOn(point, distance = null) {
    const p = point.isVector3 ? point.clone() : new THREE.Vector3(...point);
    const offset = this.camera.position.clone().sub(this.controls.target);
    if (distance) offset.setLength(distance);
    this.flyTo(p.clone().add(offset), p, 0.8);
  }

  /** Executa trilho cinematográfico: [{ position, target, duration, ease, fov }] */
  playRail(steps, { loop = false } = {}) {
    if (!steps?.length) return;
    this.setMode('orbit');
    const pts = [this.camera.position.clone(), ...steps.map(s => new THREE.Vector3(...s.position))];
    const tgs = [this.controls.target.clone(), ...steps.map(s => new THREE.Vector3(...s.target))];
    const durs = steps.map(s => Math.max(0.1, s.duration || 3));
    const total = durs.reduce((a, b) => a + b, 0);
    this.rail = {
      t: 0, total, loop, durs, steps,
      pc: pts.length >= 3 ? new THREE.CatmullRomCurve3(pts, false, 'centripetal') : null,
      tc: tgs.length >= 3 ? new THREE.CatmullRomCurve3(tgs, false, 'centripetal') : null,
      pts, tgs,
    };
    this.emit('rail', true);
  }
  stopRail() { this.rail = null; this.emit('rail', false); }

  /** Tremor de câmera (amplitude em metros, duração em s). */
  shake(amp = 0.1, dur = 0.3) {
    this._shake = { amp, dur, t: 0 };
  }

  _applyShake(dt) {
    const s = this._shake;
    if (!s) return;
    s.t += dt;
    const k = 1 - s.t / s.dur;
    if (k <= 0) { this._shake = null; return; }
    const a = s.amp * k * k;
    this.camera.position.x += (Math.random() - 0.5) * a;
    this.camera.position.y += (Math.random() - 0.5) * a;
    this.camera.position.z += (Math.random() - 0.5) * a;
  }

  update(dt) {
    this._updateInner(dt);
    this._applyShake(dt);
  }

  _updateInner(dt) {
    if (this._peek) { this._updatePeek(); return; } // V8 (2.4g): olho mágico
    const cam = this.camera;
    if (this.rail) {
      const r = this.rail;
      r.t += dt;
      let u = r.t / r.total;
      if (u >= 1) { if (r.loop) { r.t = 0; u = 0; } else { u = 1; } }
      // tempo → parâmetro do trilho respeitando durações individuais
      let acc = 0, seg = 0;
      const tt = u * r.total;
      while (seg < r.durs.length - 1 && acc + r.durs[seg] < tt) { acc += r.durs[seg]; seg++; }
      const local = ease[r.steps[seg]?.ease || 'inOut'](clamp((tt - acc) / r.durs[seg], 0, 1));
      const param = (seg + local) / r.durs.length;
      if (r.pc) { r.pc.getPoint(param, cam.position); r.tc.getPoint(param, this.controls.target); }
      else { cam.position.lerpVectors(r.pts[0], r.pts[1], local); this.controls.target.lerpVectors(r.tgs[0], r.tgs[1], local); }
      const fov = r.steps[seg]?.fov;
      if (fov && Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
      cam.lookAt(this.controls.target);
      if (u >= 1 && !r.loop) this.stopRail();
      return;
    }
    if (this.flight) {
      const f = this.flight;
      f.t += dt;
      const k = ease[f.easing](clamp(f.t / f.duration, 0, 1));
      cam.position.lerpVectors(f.p0, f.p1, k);
      this.controls.target.lerpVectors(f.t0, f.t1, k);
      cam.lookAt(this.controls.target);
      if (f.t >= f.duration) this.flight = null;
      this.controls.update();
      return;
    }
    if (this.mode === 'orbit' || this.mode === 'iso') {
      this.controls.enabled = !this.locked;
      this._keyboardPan(dt);
      this.controls.update();
    } else if (this.mode === 'follow') {
      this._updateFollow(dt);
    } else if (this.mode === 'free') {
      this._updateFree(dt);
    }
  }

  _keyboardPan(dt) {
    if (!this.inputEnabled || this.keysBlocked || this.locked) return;
    const k = this.keys, B = this.bindings;
    let fx = 0, fz = 0, rot = 0;
    // V8 (1.4): pelo registro de atalhos; Ctrl+←/→ giram a câmera (antes Q/E) e, com Ctrl apertado, as setas não deslizam
    const ctrl = k.has('ControlLeft') || k.has('ControlRight');
    const on = (id, ...codes) => (B ? B.isDown(id) && !(ctrl && codes.some(c => c.startsWith('Arrow') && k.has(c))) : codes.some(c => k.has(c)));
    if (on('move.forward', 'KeyW', 'ArrowUp')) fz -= 1;
    if (on('move.back', 'KeyS', 'ArrowDown')) fz += 1;
    if (on('move.left', 'KeyA', 'ArrowLeft')) fx -= 1;
    if (on('move.right', 'KeyD', 'ArrowRight')) fx += 1;
    if (B ? B.isDown('camera.rotL') : k.has('KeyQ')) rot += 1;
    if (B ? B.isDown('camera.rotR') : k.has('KeyE')) rot -= 1;
    if (!fx && !fz && !rot) return;
    const cam = this.camera, tgt = this.controls.target;
    const dist = cam.position.distanceTo(tgt);
    const speed = clamp(dist * 0.9, 3, 60) * dt * ((B ? B.isDown('move.run') : k.has('ShiftLeft')) ? 2.5 : 1);
    const fwd = new THREE.Vector3().subVectors(tgt, cam.position); fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const move = new THREE.Vector3().addScaledVector(fwd, -fz * speed).addScaledVector(right, fx * speed);
    cam.position.add(move); tgt.add(move);
    if (rot) {
      const off = cam.position.clone().sub(tgt);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), rot * dt * 1.6);
      cam.position.copy(tgt).add(off);
    }
  }

  _updateFollow(dt) {
    const v = this.followTarget;
    // V8 (P17): NPC escondido pelo cityLod sai do grafo (_lodDetached) e volta no passe seguinte (~0,33 s) por ser o seguido: não larga a câmera
    if (!v || (!v.root.parent && !v._lodDetached)) { this.setMode('orbit'); return; }
    // V7 (1): câmera de mira (aimCamOn): sobre o ombro, mais perto, pivô na altura do ombro (boneco/PNG: o quadro é
    // 1,25× o corpo), olha para cima/baixo à vontade e segue mais firme (a retícula no centro é a mira de verdade)
    this.aimCam += ((this.aimCamOn ? 1 : 0) - this.aimCam) * Math.min(1, dt * 7);
    if (Math.abs(this.aimCam - (this.aimCamOn ? 1 : 0)) < 0.002) this.aimCam = this.aimCamOn ? 1 : 0;
    const ac = this.aimCam;
    const sz = v.e.size?.[1] ?? 1.6, bodyH = v.custom ? sz / 1.25 : sz;
    const head = v.displayPos.clone().add(new THREE.Vector3(0, sz * 0.92 * (1 - ac) + bodyH * 0.9 * ac, 0));
    // sobre o ombro: deslocado lateralmente
    const yaw = this.followYaw, pitch = this.followPitch;
    const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const aim = this.aim || 0;
    const sh = this.shoulder || 1;
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(((0.45 + aim * 0.35) * (1 - ac) + (0.52 + aim * 0.12) * ac) * sh);
    let dist = this.followDist * (1 - aim * 0.55) * (1 - ac) + Math.min(this.followDist, 1.75 + bodyH * 0.25) * (1 - aim * 0.38) * ac;
    if (ac && pitch < 0) dist *= 1 + pitch * 0.4 * ac; // olhando para cima: chega perto (não entra no chão)
    // V8 (1.6b): olhando para o céu/sol a câmera desce — nunca atravessa o chão: encurta a distância mantendo o ângulo.
    // O piso vem do terreno/andar sob a câmera (sonda no máx. ~8×/s, só com a câmera abaixo da cabeça), nunca menos que os pés.
    let floorY = v.displayPos.y;
    if (pitch < -0.05 && this.groundProbe) {
      const now = performance.now();
      if (now - this._gpT > 120) {
        this._gpT = now;
        const px = head.x + back.x * dist, pz = head.z + back.z * dist;
        const gy = this.groundProbe(px, pz, v.displayPos.y + 1.3, v.e.id);
        this._gpY = Number.isFinite(gy) ? Math.min(gy, head.y - 0.5) : floorY;
      }
      if (this._gpY > floorY) floorY = this._gpY;
    }
    if (pitch < -0.01) {
      const room = head.y - (floorY + 0.25), sp = -Math.sin(pitch);
      if (room > 0 && dist * sp > room) dist = Math.max(0.35, room / sp);
    }
    const desired = head.clone().addScaledVector(back, dist).add(side);
    if (ac) desired.y = Math.max(desired.y, v.displayPos.y + 0.3);
    else if (desired.y < floorY + 0.2) desired.y = floorY + 0.2;
    this.camera.position.lerp(desired, Math.min(1, dt * (8 + 10 * ac)));
    if (this.wallFix) { // V9 (1.1a): depois da interpolação, para nenhum quadro ficar dentro da parede
      const p = this.camera.position, dx = p.x - head.x, dy = p.y - head.y, dz = p.z - head.z, len = Math.hypot(dx, dy, dz);
      if (len > 0.3) { const t = this.wallFix(head.x, head.y, head.z, dx / len, dy / len, dz / len, len, this.wallStop); if (t !== len) p.set(head.x + dx / len * t, head.y + dy / len * t, head.z + dz / len * t); }
    }
    const look = head.clone().add(side).addScaledVector(back, -2);
    this.controls.target.lerp(look, Math.min(1, dt * (10 + 14 * ac)));
    this.camera.lookAt(this.controls.target);
  }

  /** Direção de movimento WASD no modo terceira pessoa (retorna vetor XZ no mundo ou null). */
  followMoveInput() {
    if (this.mode !== 'follow' || !this.inputEnabled || this.spectate || this._peek) return null; // V8 (2.4g): espiando = parado
    const k = this.keys, B = this.bindings;
    const on = (id, ...codes) => (B ? B.isDown(id) : codes.some(c => k.has(c)));
    let f = 0, s = 0;
    if (on('move.forward', 'KeyW', 'ArrowUp')) f += 1;
    if (on('move.back', 'KeyS', 'ArrowDown')) f -= 1;
    if (on('move.left', 'KeyA', 'ArrowLeft')) s -= 1;
    if (on('move.right', 'KeyD', 'ArrowRight')) s += 1;
    if (!f && !s) return null;
    const yaw = this.followYaw;
    const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    return fwd.multiplyScalar(f).addScaledVector(right, s).normalize();
  }

  _updateFree(dt) {
    const k = this.keys, B = this.bindings;
    const dir = new THREE.Vector3(-Math.sin(this.freeYaw) * Math.cos(this.freePitch), Math.sin(this.freePitch), -Math.cos(this.freeYaw) * Math.cos(this.freePitch));
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    // V8 (1.4): câmera livre pelo registro — sobe = Pular (Espaço), desce = Agachar (Ctrl); correr acelera
    const on = (id, ...codes) => (B ? B.isDown(id) : codes.some(c => k.has(c)));
    const sp = (on('move.run', 'ShiftLeft') ? 18 : 6) * dt;
    if (on('move.forward', 'KeyW')) this.camera.position.addScaledVector(dir, sp);
    if (on('move.back', 'KeyS')) this.camera.position.addScaledVector(dir, -sp);
    if (on('move.left', 'KeyA')) this.camera.position.addScaledVector(right, -sp);
    if (on('move.right', 'KeyD')) this.camera.position.addScaledVector(right, sp);
    if (on('camera.free.up', 'Space')) this.camera.position.y += sp;
    if (on('camera.free.down', 'ControlLeft')) this.camera.position.y -= sp;
    this.controls.target.copy(this.camera.position).add(dir);
    this.camera.lookAt(this.controls.target);
  }

  snapshot() {
    return { position: this.camera.position.toArray().map(n => +n.toFixed(3)), target: this.controls.target.toArray().map(n => +n.toFixed(3)), fov: this.camera.fov };
  }
}
