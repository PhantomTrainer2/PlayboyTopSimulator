// V7 (1) — CÂMERA DE MIRA em 3ª pessoa (estilo TPS / jogo de terror) e "jogo de cintura".
//  - Y (configurável; "liga/desliga" ou "segurar" em ⚙️ Ajustes → 🎯 Câmera de mira): câmera sobre o ombro com retícula;
//    o mouse decide para onde o personagem OLHA/APONTA (para os lados e para cima/baixo); WASD anda relativo à câmera
//    SEM girar o corpo (anda de lado/para trás, as pernas seguem o movimento e o tronco fica na mira); a lanterna e a
//    arma apontam para o ponto sob a retícula; botão direito aproxima (mira fina, anda mais devagar); botão esquerdo
//    ataca com a arma equipada (mesmo ritmo, munição e recarga do modo ação — R recarrega, F abre o modo ação);
//    botão do meio troca o ombro; Esc solta. Sentado, deitado, nadando, escalando, num veículo ou montaria, a tecla
//    continua só girando a câmera pelo mouse (como antes).
//  - Fora da mira, cabeça e tronco (e a lanterna na mão) acompanham levemente para onde a câmera olha (até ~70°).
//  - A direção vai para os outros jogadores (~8×/s, só quando muda; batida a cada 2 s) e é suavizada lá: eles veem o
//    facho, a arma e o tronco apontando certo.
// API: app.aim = { active, engaged, set(on), toggle(), stateOf(id), codeFor(view, ctl), dirOf(id, origin, out, aimOnly),
//                  backOf(id), hitMarker(), onKey(down), onKeyUp() }
import * as THREE from 'three';
import { h } from '../ui/dom.js';
import { AIM_TORSO, AIM_PITCH, AIM_LEGS, HEAD_LEVELS, headCode, quantize, aimCode, aimArm, flashlightHand } from '../characters/aimPose.js';
import { talkGazeScan } from '../actions/social.js';
import { ANIMS } from '../characters/anims.js';
import { castRay } from '../engine/actionMode.js';

const TAU = Math.PI * 2;
const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const NECK_MAX = 65 * Math.PI / 180; // V8 (1.6b): a cabeça/pescoço gira até 65°; acima disso o corpo gira junto (nunca cabeça 180°)
const LOOK_MAX = NECK_MAX;
const LEG_MAX = 60 * Math.PI / 180;const SEND_MS = 120, BEAT_MS = 2000, STALE_MS = 6500;
const NO_AIM_POSES = new Set(['sit', 'sit_floor', 'lie', 'sleep', 'dead', 'swim', 'ride', 'drive', 'carry']);
// animações em que a camada de mira não entra (corpo deitado, sentado, escalando, morrendo…)
const NO_AIM_ANIM = /^(dead|death|lie|sleep|swim|climb|hang|get_up|drunk_fall|surrender|sit|ride|drive|carry|mount|dismount|enter_car|exit_car|bath|toilet|shower|pee|poop|vomit|dance|flip_table|fish|cook|skate|gkv?_)/;

export function install(app) {
  const st = app.store, cams = app.cameras;
  if (!cams || !app.engine) return;
  const S = app.settings || (app.settings = {});
  const states = new Map(); // tokenId → { m: 0|1|2, yaw, pitch, legs, torso, back, t*: alvos, at, point, mine }
  let active = false, engaged = false, actOn = false;
  let lmb = false, rmb = false;
  let myId = null, aimFacing = 0, rayT = 0, lastHit = null;
  const sent = { m: 0, yaw: 0, pitch: 0, legs: 0, torso: 0, back: false, at: 0 };
  const commit = { id: null, f: null, changedAt: 0 };
  let hidPlate = null;
  const restorePlate = () => { const pv = hidPlate; hidPlate = null; if (pv?.plate) { pv.plate.visible = true; pv._plateKey = ''; pv.drawPlate?.(); } };
  const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _sh = new THREE.Vector3(), _p = new THREE.Vector3();
  const canvas = () => app.engine.canvas;
  cams.shoulder = S.aimShoulder === -1 ? -1 : 1;

  // ------------------------------------------------------------ retícula (a do modo ação continua a dela)
  const ret = h('div.aim-reticle');
  Object.assign(ret.style, { position: 'fixed', zIndex: 48, pointerEvents: 'none', display: 'none', width: '0', height: '0' });
  const mk = (css) => { const i = document.createElement('i'); Object.assign(i.style, { position: 'absolute', background: '#fff', boxShadow: '0 0 2px #000', ...css }); ret.appendChild(i); return i; };
  mk({ width: '4px', height: '4px', left: '-2px', top: '-2px', borderRadius: '50%' });
  for (const [w, hh, x, y] of [[2, 7, -1, -13], [2, 7, -1, 6], [7, 2, -13, -1], [7, 2, 6, -1]]) mk({ width: w + 'px', height: hh + 'px', left: x + 'px', top: y + 'px' });
  document.body.appendChild(ret);
  let hmT = null;
  const setRetColor = c => { for (const i of ret.children) i.style.background = c; };
  function hitMarker() { setRetColor('#ff4040'); clearTimeout(hmT); hmT = setTimeout(() => setRetColor(lastHit === 'token' ? '#ffb0a0' : '#fff'), 170); }

  // ------------------------------------------------------------ quem pode mirar agora
  function myToken() {
    const v = cams.followTarget;
    if (cams.mode !== 'follow' || cams.spectate || !v?.e || !v.root?.parent) return null;
    if (!app.interaction?.canControl?.(v.e)) return null;
    return v;
  }
  function canAim(v) {
    const e = v.e;
    if (!e || e.vehicleId || e.mountId || e.climbing || e.glory || e.ko) return false;
    if (NO_AIM_POSES.has(e.pose || '')) return false;
    if (app.scenes.isDead?.(e)) return false;
    const cur = v.custom?.controller?.curAnim;
    if (cur && (cur === 'swim' || cur === 'climb' || cur === 'climb_idle' || cur === 'hang')) return false;
    return true;
  }
  const bodyH = v => { const sz = v.e.size?.[1] ?? 1.7; return v.custom ? sz / 1.25 : sz; };

  // ------------------------------------------------------------ raio barato da retícula (tokens, paredes, chão)
  function reticleRay(v, o, d, out) {
    let best = 40, kind = null;
    for (const t of app.scenes.tokens()) {
      if (t === v || !t.root.visible) continue;
      const r = Math.max(t.e.collider?.radius ?? 0.35, (t.e.size?.[0] ?? 1) * 0.28);
      const y0 = t.displayPos.y, y1 = y0 + (t.e.collider?.height ?? bodyH(t));
      const ox = o.x - t.displayPos.x, oz = o.z - t.displayPos.z;
      const a = d.x * d.x + d.z * d.z;
      if (a < 1e-8) continue;
      const b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - r * r, disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const tt = (-b - Math.sqrt(disc)) / (2 * a);
      if (tt < 0.3 || tt >= best) continue;
      const y = o.y + d.y * tt;
      if (y < y0 - 0.05 || y > y1 + 0.05) continue;
      best = tt; kind = 'token';
    }
    for (const s of app.scenes.segments || []) {
      if (!s.move && !s.vision) continue;
      if (s.window) continue; // vidro: a luz passa
      const sx = s.b[0] - s.a[0], sz = s.b[1] - s.a[1];
      const den = d.x * sz - d.z * sx;
      if (Math.abs(den) < 1e-9) continue;
      const qx = s.a[0] - o.x, qz = s.a[1] - o.z;
      const tt = (qx * sz - qz * sx) / den, u = (qx * d.z - qz * d.x) / den;
      if (tt < 0.3 || tt >= best || u < 0 || u > 1) continue;
      const y = o.y + d.y * tt;
      if (s.bottom !== undefined && (y < s.bottom - 0.02 || y > (s.top ?? 99) + 0.02)) continue;
      best = tt; kind = 'wall';
    }
    // chão: plano nos pés + 2 refinamentos pela altura do terreno/piso naquele ponto
    if (d.y < -0.02) {
      let gy = v.displayPos.y, tt = (gy - o.y) / d.y;
      for (let i = 0; i < 2 && tt > 0 && tt < best; i++) {
        const x = o.x + d.x * tt, z = o.z + d.z * tt;
        const y = app.scenes.surfaceHeightAt?.(x, z, Math.max(gy, o.y + d.y * tt) + 1.2, v.e.id);
        if (!Number.isFinite(y)) break;
        gy = y; tt = (gy - o.y) / d.y;
      }
      if (tt > 0.3 && tt < best) { best = tt; kind = 'ground'; }
    }
    out.copy(o).addScaledVector(d, best);
    return kind;
  }

  // ------------------------------------------------------------ ligar / desligar
  function set(on) {
    on = !!on;
    if (on === active) return active;
    if (on) {
      if (!myToken()) return false;
      active = true;
      if (!cams.mouseLook) cams.setMouseLook(true);
      if (!S.aimTipShown) { S.aimTipShown = true; app.saveSettings?.(); app.toast?.(`🎯 Câmera de mira: o mouse aponta · WASD anda sem girar o corpo · botão direito aproxima · botão esquerdo ataca (arma equipada) · botão do meio troca o ombro · Esc solta`, 'info'); }
    } else {
      active = false;
      if (cams.mouseLook) cams.setMouseLook(false);
    }
    cams.emit?.('aim', active);
    return active;
  }
  cams.on?.('mouselook', on => { if (!on && active) { active = false; cams.emit?.('aim', false); } });

  function onKey(down) {
    if (S.aimClassic || cams.mode !== 'follow' || cams.spectate || !myToken()) return false;
    if (S.aimKey === 'hold') { set(true); return true; }
    if (down) set(!active);
    return true;
  }
  function onKeyUp() { if (S.aimKey === 'hold' && active) set(false); }

  // ------------------------------------------------------------ botões do mouse com o ponteiro travado
  const locked = () => document.pointerLockElement === canvas();
  const weaponOf = v => { const eq = v?.e?.equipped; return eq?.weaponId ? app.arms?.resolve?.(eq.weaponId) : null; };
  function shotPoint(v) {
    const cam = app.engine.camera;
    cam.getWorldPosition(_o); cam.getWorldDirection(_d);
    try { return castRay(app, _o, _d, 200, v.e.id).point; } catch { return _o.clone().addScaledVector(_d, 30); }
  }
  // V9 (2.3e): o que está na retícula (centro da tela), até 2,6 m do corpo e sem parede no meio — a mesma ação do F
  const _ctr = new THREE.Vector2(0, 0);
  function interactAtReticle(v) {
    const hit = app.scenes.pick(_ctr, e => e.id !== v.e.id);
    const e = hit?.entity, T = app.thirdPerson;
    if (!e || !T || !['door', 'window', 'prop', 'token'].includes(e.kind) || /^(veh|mount):/.test(e.primitive || '')) return; // veículo: o F cuida
    // só o que o F faria (rótulo do F): parede, chão, decoração e token sem ação padrão NÃO abrem menu nenhum
    if (e.kind === 'token' ? !app.interaction.defaultActionFor?.(e, null) : !T.labelFor(e)) return;
    const p = v.displayPos;
    if (Math.hypot(hit.point.x - p.x, hit.point.z - p.z) > 2.6 || Math.abs(hit.point.y - p.y) > 2.6) return;
    if (app.reach?.blocked?.(v.e, e)) return;
    T.interact(e);
  }
  function fire() {
    const v = app.scenes.view(myId);
    if (!v || !engaged || actOn) return;
    const def = weaponOf(v);
    if (!def) { interactAtReticle(v); return; } // V9 (2.3e): desarmado, o clique esquerdo na mira INTERAGE
    app.arms?.action?.attackWith?.(v.e.id, shotPoint(v), { aimed: rmb })?.catch?.(() => { });
  }
  const swallow = ev => { if (engaged && !actOn && locked()) { ev.stopPropagation(); if (ev.cancelable) ev.preventDefault(); return true; } return false; };
  // V9 (2.3e): o pointerdown só para a propagação, SEM preventDefault: cancelar o pointerdown faz o navegador suprimir o
  // mousedown/mouseup (o botão nunca chegava com o ponteiro travado) e, com um botão já apertado, o 2º botão nem gera pointerdown
  // (segurar o direito e clicar o esquerdo não atirava). O mousedown/mouseup chega por botão e é ele que dispara e solta.
  window.addEventListener('pointerdown', ev => { if (engaged && !actOn && locked()) ev.stopPropagation(); }, true);
  window.addEventListener('mousedown', ev => {
    if (!swallow(ev)) return;
    if (ev.button === 0) { lmb = true; fire(); }
    else if (ev.button === 2) rmb = true;
    else if (ev.button === 1) { cams.shoulder = -(cams.shoulder || 1); S.aimShoulder = cams.shoulder; app.saveSettings?.(); }
  }, true);
  window.addEventListener('mouseup', ev => { if (ev.button === 0) lmb = false; if (ev.button === 2) rmb = false; }, true);
  window.addEventListener('blur', () => { lmb = rmb = false; });

  // andar mirando: o corpo fica na mira (interaction.js usa faceDir) e o passo encurta
  if (app.interaction) app.interaction.faceDir = (v, dir) => (engaged && v?.e?.id === myId ? aimFacing : null);
  app.interaction?.followHooks?.push?.(ctx => { if (engaged && ctx.view?.e?.id === myId && !ctx.handled) ctx.speed *= rmb ? 0.55 : 0.82; });

  // ------------------------------------------------------------ rede
  function send(id, s, now) {
    sent.m = s.m; sent.yaw = s.yaw; sent.pitch = s.pitch; sent.legs = s.legs; sent.torso = s.torso; sent.back = s.back; sent.at = now;
    app.playFx({ type: 'aim', id, m: s.m, y: +s.yaw.toFixed(3), p: +s.pitch.toFixed(3), l: +s.legs.toFixed(2), o: +s.torso.toFixed(2), b: s.back ? 1 : 0 });
  }
  app.registerFx('aim', (fx, meta) => {
    if (meta?.local || !fx?.id || fx.id === myId) return;
    let s = states.get(fx.id);
    const fresh = !s || !s.m;
    if (!s) { s = { m: 0, yaw: 0, pitch: 0, legs: 0, torso: 0, back: false, point: null, mine: false }; states.set(fx.id, s); }
    s.m = fx.m | 0; s.tYaw = +fx.y || 0; s.tPitch = clamp(+fx.p || 0, -1.5, 1.5); s.tLegs = clamp(+fx.l || 0, -1.2, 1.2); s.tTorso = clamp(+fx.o || 0, -1.3, 1.3); s.back = !!fx.b; s.at = performance.now();
    if (fresh) { s.yaw = s.tYaw; s.pitch = s.tPitch; s.legs = s.tLegs; s.torso = s.tTorso; }
    if (!s.m) states.delete(fx.id);
  });
  st.on?.('view.scene', () => { states.clear(); });

  function endMine(id) {
    const s = states.get(id);
    if (s?.m) send(id, { ...s, m: 0 }, performance.now());
    states.delete(id);
    flushFacing(true);
  }
  function flushFacing(force) {
    if (!commit.id || commit.f == null) return;
    const e = st.entity(commit.id);
    if (!e) { commit.id = null; return; }
    if (!force && performance.now() - commit.changedAt < 650) return;
    const f = +commit.f.toFixed(3);
    commit.id = null; commit.f = null;
    st.updateEntity(e.id, { facing: f }).catch(() => { });
  }

  // ------------------------------------------------------------ por quadro
  app.frameHooks.push(dt => {
    const now = performance.now();
    const v = myToken();
    const id = v?.e.id || null;
    if (myId && myId !== id) endMine(myId);
    myId = id;
    const act = app.arms?.action;
    actOn = !!(v && act?.active && act.style === 'tps' && act.tokenId === id);
    if (hidPlate && hidPlate !== v) restorePlate();
    if (!v) {
      if (active && cams.mode !== 'follow') set(false);
      engaged = false; cams.aimCamOn = false; ret.style.display = 'none';
    } else {
      const can = canAim(v);
      engaged = (active || actOn) && can;
      cams.aimCamOn = engaged;
      // nome/barras do próprio token tapariam a mira (o modo ação já esconde o dele)
      if (engaged && !actOn && v.plate?.visible) { v.plate.visible = false; hidPlate = v; }
      else if (!engaged && hidPlate) restorePlate();
      // zoom do botão direito (o modo ação cuida do dele)
      if (!actOn) { const want = engaged && rmb ? 0.85 : 0; cams.aim += (want - (cams.aim || 0)) * Math.min(1, dt * 10); if (Math.abs(cams.aim) < 0.003 && !want) cams.aim = 0; }
      const cam = app.engine.camera;
      cam.getWorldPosition(_o); cam.getWorldDirection(_d);
      const e = v.e;
      const camF = Math.atan2(-Math.cos(cams.followYaw), -Math.sin(cams.followYaw));
      let s = states.get(id);
      if (!s) { s = { m: 0, yaw: e.facing || 0, pitch: 0, legs: 0, torso: 0, back: false, point: new THREE.Vector3(), mine: true }; states.set(id, s); }
      s.mine = true; s.point ||= new THREE.Vector3();
      if (engaged) {
        // ponto sob a retícula (~20×/s) → para onde o personagem aponta (do ombro até o ponto)
        rayT -= dt;
        if (rayT <= 0) { rayT = 0.05; lastHit = reticleRay(v, _o, _d, s.point); setRetColor(lastHit === 'token' ? '#ffb0a0' : '#fff'); }
        _sh.set(v.displayPos.x, v.displayPos.y + bodyH(v) * 0.82, v.displayPos.z);
        const dx = s.point.x - _sh.x, dz = s.point.z - _sh.z, hd = Math.hypot(dx, dz);
        const f = hd > 2 ? Math.atan2(dz, dx) : camF;
        aimFacing = f;
        const pitch = clamp(Math.atan2(s.point.y - _sh.y, Math.max(hd, 0.6)), -1.5, 1.5); // V8 (1.6b): olhar quase vertical (céu/chão)
        // pernas: andando de lado/para trás mirando
        const dir = cams.followMoveInput?.();
        let legT = 0, back = false;
        if (dir) {
          const mf = Math.atan2(dir.z, dir.x), diff = wrap(mf - f);
          back = Math.abs(diff) > 1.75;
          legT = -clamp(back ? wrap(diff + Math.PI) : diff, -LEG_MAX, LEG_MAX);
        }
        s.m = 2; s.yaw = f; s.pitch = pitch; s.torso = 0; s.back = back;
        s.legs += (legT - s.legs) * Math.min(1, dt * 9);
        if (Math.abs(wrap((e.facing || 0) - f)) > 0.004) {
          e.facing = f;
          if (!dir) { commit.id = id; commit.f = f; commit.changedAt = now; }
        }
        if (!actOn) {
          const r = canvas().getBoundingClientRect();
          ret.style.left = (r.left + r.width / 2) + 'px'; ret.style.top = (r.top + r.height / 2) + 'px';
          ret.style.display = '';
          if (lmb && weaponOf(v)?.automatic) fire();
        } else ret.style.display = 'none';
      } else {
        ret.style.display = 'none';
        // fora da mira: cabeça e tronco acompanham o olhar da câmera até NECK_MAX (65°); V8 (1.6b): acima disso o CORPO gira
        // junto pelo excedente (suave, parado — andando o facing é do movimento) e o olhar nunca desliga
        const dirIn = cams.followMoveInput?.();
        const off = wrap(camF - (e.facing || 0));
        const look = S.aimLook !== false && can;
        const turnBack = !!dirIn && Math.abs(off) > 1.92; // andando de frente para a câmera: cabeça reta (como antes), sem virar o pescoço ao contrário
        const tT = look && !turnBack ? -clamp(off, -LOOK_MAX, LOOK_MAX) : 0;
        const pT = look ? clamp(-(cams.followPitch - 0.25) * 0.8, -0.7, 0.7) : 0;
        if (look && !dirIn && !NO_AIM_POSES.has(e.pose || '') && !e.vehicleId && Math.abs(off) > NECK_MAX + 0.02) {
          const excess = off - clamp(off, -NECK_MAX, NECK_MAX);
          const nf = wrap((e.facing || 0) + excess * Math.min(1, dt * 5));
          e.facing = nf;
          commit.id = id; commit.f = nf; commit.changedAt = now; // sai pelo mesmo flushFacing (650 ms depois de parar), sem spam
        }
        s.torso += (tT - s.torso) * Math.min(1, dt * 6);
        s.pitch += (pT - s.pitch) * Math.min(1, dt * 6);
        s.legs = 0; s.back = false;
        s.yaw = (e.facing || 0) - s.torso;
        s.m = look || Math.abs(s.torso) > 0.03 || Math.abs(s.pitch) > 0.03 ? 1 : 0;
      }
      // rede: só quando muda (e uma batida a cada 2 s para quem chegou depois)
      const changed = s.m !== sent.m || (s.m && (Math.abs(wrap(s.yaw - sent.yaw)) > 0.035 || Math.abs(s.pitch - sent.pitch) > 0.035 || Math.abs(s.legs - sent.legs) > 0.08 || Math.abs(s.torso - sent.torso) > 0.06 || s.back !== sent.back));
      if ((changed && now - sent.at > SEND_MS) || (s.m && now - sent.at > BEAT_MS)) send(id, s, now);
      flushFacing(false);
    }
    // outros: suaviza até o alvo; mirando, o corpo vira junto (o facing gravado chega depois)
    const k = Math.min(1, dt * 12);
    for (const [tid, s] of states) {
      if (s.mine) { if (tid !== myId) states.delete(tid); continue; }
      if (now - s.at > STALE_MS) { states.delete(tid); continue; }
      s.yaw += wrap(s.tYaw - s.yaw) * k; s.pitch += (s.tPitch - s.pitch) * k; s.legs += (s.tLegs - s.legs) * k; s.torso += (s.tTorso - s.torso) * k;
      if (s.m === 2) { const tv = app.scenes.view(tid); if (tv && !tv.dragging) tv.e.facing = s.yaw; }
    }
  });

  // ------------------------------------------------------------ V8 (2.1h): conversa sentada — a cabeça vira para quem fala / para um ouvinte
  // A cada ~0,25 s o social.js diz quem olha para quem (por grupo/rodada); por quadro só um lerp (~4/s) do giro em relação ao facing,
  // limitado a ±70°. Boneco/PNG recebem o código de "só cabeça" (aimPose.js, 9 níveis com histerese); GLB torce o osso da cabeça.
  const gaze = new Map(), looks = new Map(); // gaze: id → vista alvo · looks: id → { yaw, t }
  let gazeT = 0;
  const LOOK_RATE = 4, LOOK_LIM = 70 * Math.PI / 180;
  app.frameHooks.push(dt => {
    gazeT -= dt;
    if (gazeT <= 0) {
      gazeT = 0.25;
      if (st.state) talkGazeScan(app, gaze);
      for (const id of looks.keys()) if (!gaze.has(id)) looks.get(id).off = true; // acabou: volta ao centro suave
    }
    for (const [id, tv] of gaze) {
      const v = app.scenes.view(id);
      if (!v || !tv?.displayPos) continue;
      let L = looks.get(id);
      if (!L) looks.set(id, L = { yaw: 0, off: false, q: 4 });
      L.off = false;
      const p = v.displayPos, tp = tv.displayPos;
      const off = wrap(Math.atan2(tp.z - p.z, tp.x - p.x) - (v.e.facing || 0));
      L.yaw += (-clamp(off, -LOOK_LIM, LOOK_LIM) - L.yaw) * Math.min(1, dt * LOOK_RATE);
    }
    for (const [id, L] of looks) {
      if (!L.off) continue;
      L.yaw += (0 - L.yaw) * Math.min(1, dt * LOOK_RATE);
      if (Math.abs(L.yaw) < 0.01) looks.delete(id);
    }
  });
  /** Código de "só cabeça" do boneco/PNG sentado conversando (null = sem olhar de conversa; '' = cabeça reta). */
  function talkCode(view) {
    const L = looks.get(view?.e?.id);
    if (!L) return null;
    L.q = quantize(HEAD_LEVELS, L.yaw, L.q);
    return headCode(L.q);
  }

  // ------------------------------------------------------------ consultas (boneco/PNG, lanterna, armas)
  function codeFor(view, ctl) {
    const tc = talkCode(view);
    if (tc !== null) return tc;
    const s = states.get(view?.e?.id);
    if (!s || !s.m) { if (view) view._aimQ = null; return ''; }
    const e = view.e;
    if (NO_AIM_POSES.has(e.pose || '') || e.vehicleId || e.mountId || e.climbing) return '';
    const cur = ctl?.curAnim;
    if (cur && (NO_AIM_ANIM.test(cur) || ANIMS[cur]?.lying || ANIMS[cur]?.seat)) return '';
    const armed = ctl?.armed ?? null;
    const fl = e.gear?.flashlight;
    const fh = ctl?.flashHand !== undefined ? ctl.flashHand : (fl ? flashlightHand(fl.mount, armed) : null);
    let arm = aimArm(s.m === 2, armed, fh);
    if (s.m !== 2 && !fl?.on) arm = '-'; // olhando: o braço só acompanha com a lanterna ligada
    // V7-S2: cache por token. A quantização (com histerese) roda a cada quadro — é só 3 comparações em vetores de 5–7
    // posições, sem alocar; o TEXTO do código só é montado quando um índice, o braço ou o modo muda, e fica no cache.
    // (Um limiar em graus sobre o valor bruto atrasava a troca de nível: a fronteira entre dois níveis fica no meio do
    // caminho, e 4,5° de atraso já deixavam a mira num nível errado — tools/qa/tests/v7s_aim.mjs pitchUp.)
    const aiming = s.m === 2;
    const q = view._aimQ || (view._aimQ = { ti: 3, pi: 3, li: 2, arm: null, aim: null, code: '' });
    q.ti = quantize(AIM_TORSO, s.torso, q.ti);
    q.pi = quantize(AIM_PITCH, s.pitch, q.pi);
    q.li = aiming ? quantize(AIM_LEGS, s.legs, q.li) : 2;
    if (q.arm === arm && q.aim === aiming && q.kt === q.ti && q.kp === q.pi && q.kl === q.li) return q.code;
    q.arm = arm; q.aim = aiming; q.kt = q.ti; q.kp = q.pi; q.kl = q.li;
    q.code = aimCode(q.ti, q.pi, q.li, arm, aiming);
    return q.code;
  }
  /** Direção (mundo) para onde o token aponta: mirando (2) ou olhando (1); aimOnly = só mirando. */
  function dirOf(id, origin, out, aimOnly = false) {
    const s = states.get(id);
    if (!s || !s.m || (aimOnly && s.m !== 2)) return null;
    out ||= new THREE.Vector3();
    // o mesmo ângulo que os outros recebem (yaw/pitch sincronizados): quem mira vê o facho onde o outro vê
    const cp = Math.cos(s.pitch);
    return out.set(Math.cos(s.yaw) * cp, Math.sin(s.pitch), Math.sin(s.yaw) * cp);
  }

  // ------------------------------------------------------------ ⚙️ Ajustes
  app.settingsSections?.push({
    title: '🎯 Câmera de mira (Y)',
    render(el) {
      const save = () => app.saveSettings?.();
      const sel = (label, key, opts, def, on) => {
        const s = h('select', { onchange: ev => { S[key] = isNaN(+ev.target.value) ? ev.target.value : +ev.target.value; save(); on?.(); } }, opts.map(([v, l]) => h('option', { value: v, selected: String(S[key] ?? def) === String(v) }, l)));
        return h('label.check-row', label + ' ', s);
      };
      const cb = (label, key, def) => h('label.check-row', h('input', { type: 'checkbox', checked: S[key] ?? def, onchange: ev => { S[key] = ev.target.checked; save(); } }), ' ' + label);
      el.append(
        sel('Tecla Y', 'aimKey', [['toggle', 'aperta e solta: liga/desliga'], ['hold', 'segurar para mirar']], 'toggle'),
        sel('Ombro da câmera', 'aimShoulder', [[1, 'direito'], [-1, 'esquerdo']], 1, () => { cams.shoulder = S.aimShoulder === -1 ? -1 : 1; }),
        cb('Fora da mira, cabeça e tronco acompanham o olhar da câmera', 'aimLook', true),
        cb('Modo clássico (Y só gira a câmera pelo mouse, sem mira)', 'aimClassic', false),
        h('div.hint', 'Na mira: o mouse aponta a lanterna/arma · WASD anda sem girar o corpo · botão direito aproxima · botão esquerdo ataca com a arma equipada · botão do meio troca o ombro · Esc solta.'),
      );
    },
  });

  // ------------------------------------------------------------ modelo 3D com esqueleto: tronco/cabeça na mira
  // (boneco/PNG recebem a pose pintada; aqui só os ossos do modelo: depois do mixer, giro do tronco e inclinação)
  const RX_SPINE = /spine1|spine_?02|chest|upperchest|spine$/i, RX_HEAD = /(^|[^a-z])head$|mixamorig:?head$|cabe[cç]a/i;
  const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), AX_Y = new THREE.Vector3(0, 1, 0), AX_X = new THREE.Vector3(1, 0, 0);
  const bonesOf = view => {
    if (view._aimBonesFor === view.model) return view._aimBones;
    let spine = null, head = null;
    view.model?.traverse(o => { if (!o.isBone) return; if (!spine && RX_SPINE.test(o.name || '')) spine = o; if (!head && RX_HEAD.test(o.name || '')) head = o; });
    view._aimBonesFor = view.model; view._aimBones = spine || head ? { spine, head } : null;
    return view._aimBones;
  };
  const twist = (b, yaw, pitch) => {
    if (!b) return;
    const u = b.userData;
    u._aimW ||= new THREE.Quaternion(); u._aimBase ||= new THREE.Quaternion();
    if (!u._aimSet || !b.quaternion.equals(u._aimW)) u._aimBase.copy(b.quaternion); // o mixer (ou ninguém) escreveu: nova base
    u._aimSet = true;
    b.quaternion.copy(u._aimBase).multiply(_qa.setFromAxisAngle(AX_Y, yaw)).multiply(_qb.setFromAxisAngle(AX_X, -pitch));
    u._aimW.copy(b.quaternion);
  };
  import('../engine/entities/tokenView.js').then(({ registerTokenAddon }) => registerTokenAddon({
    tick(view) {
      if (!view.model || view.mesh) return;
      const s = states.get(view.e?.id);
      const B = s?.m || view._aimWas || looks.has(view.e?.id) ? bonesOf(view) : null;
      if (!B) return;
      const on = !!s?.m;
      view._aimWas = on || looks.has(view.e?.id);
      const tl = looks.get(view.e?.id)?.yaw || 0; // V8 (2.1h): olhar da conversa sentada (cabeça leva quase tudo)
      const yaw = (on ? s.torso : 0) + tl, pitch = on ? s.pitch : 0;
      twist(B.spine, yaw * (tl ? 0.15 : 0.6), pitch * 0.3);
      twist(B.head, yaw * (tl ? 0.85 : 0.4), pitch * 0.5);
    },
  })).catch(() => { });

  app.aim = {
    get active() { return active; }, get engaged() { return engaged; },
    set, toggle: () => set(!active), onKey, onKeyUp, hitMarker,
    stateOf: id => states.get(id) || null, codeFor, dirOf,
    backOf: id => !!states.get(id)?.back,
    talkLook: id => { const L = looks.get(id); return L ? { yaw: L.yaw, target: gaze.get(id)?.e?.id || null, q: L.q } : null; }, // V8 (2.1h): para testes
  };
}
