// Elefante psíquico de guerra pré-histórico (inspirado no de "Hora de Aventura"): mamute peludo com
// armadura e plataforma de guerra, terceiro olho brilhante na testa, FLUTUA (levitação psíquica com aura
// no chão e faíscas subindo) e atira LASERS dos olhos (tecla configurável, padrão R).
// V5 (16): o laser vai para onde está o CURSOR de quem monta (chão, objeto ou token sob o mouse; com a câmera presa
// ao mouse, o centro da tela); o que estiver no caminho entre os olhos e o ponto leva o tiro, e a cabeça vira para o
// alvo. O disparo é um fx sincronizado ('veh.laser'); o dano usa o mesmo caminho das armas
// (actionMode.applyHit, tipo "psíquico"), então tokens, objetos destrutíveis e veículos levam dano.
// V5 (29): olhos numa malha só, faíscas atualizadas em quadros alternados; V5 (35): morto, a aura apaga e ele cai.
import * as THREE from 'three';
import { PI, mat, geo, ctex } from './kit.js';
import { buildMount } from './mounts.js';

const radial = () => ctex('psy-radial', 128, 128, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, { srgb: false });
const ringTex = () => ctex('psy-ring', 256, 256, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, w * 0.18, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.0)'); gr.addColorStop(0.72, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.8, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 3;
  for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; g.beginPath(); g.arc(w / 2, h / 2, w * 0.36, a, a + 0.25); g.stroke(); }
}, { srgb: false });
const addMat = (key, color, map, opacity = 0.8) => mat(key + color, () => new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));

export function psychicElephant(p = {}) {
  const color = p.glow || '#ff4fd8';
  const res = buildMount('mammoth', { coat: p.coat || 'mamute', tack: 'nenhum' });
  const { root, parts, meta } = res;
  const rig = parts.rig, J = rig.R.J, k = rig.k;
  const hover = 0.95;
  parts.float = true;
  parts.hoverH = hover; // V5 (35): morto, desce a levitação também
  // --- peças ligadas ao osso da cabeça (posições de ligação → locais do osso)
  const toBone = (pt, base) => new THREE.Vector3(pt[0] - base[0], pt[1] - base[1], pt[2] - base[2]);
  const gemMat = mat('psy-gem' + color, () => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 3.2, roughness: 0.15, metalness: 0.2 }));
  const eyeIdle = mat('psy-eye0' + color, () => new THREE.MeshStandardMaterial({ color: '#1a0f18', emissive: color, emissiveIntensity: 0.6, roughness: 0.2 }));
  const eyeFire = mat('psy-eye1' + color, () => new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: color, emissiveIntensity: 9, roughness: 0.2 }));
  const gem = new THREE.Mesh(geo('psy-gem', () => new THREE.OctahedronGeometry(1, 1)), gemMat);
  gem.scale.set(0.07 * k, 0.1 * k, 0.05 * k);
  gem.position.copy(toBone(J.third, J.head));
  rig.head.add(gem);
  const halo = new THREE.Mesh(geo('psy-halo', () => new THREE.PlaneGeometry(1, 1)), addMat('psy-halo', color, radial(), 0.75));
  halo.position.copy(gem.position).add(new THREE.Vector3(0, 0, 0.03 * k));
  halo.scale.setScalar(0.55 * k);
  halo.renderOrder = 5;
  rig.head.add(halo);
  // V5 (29): os dois olhos numa malha só (1 desenho por passe em vez de 2)
  const eyePts = J.eyes.map(e => toBone([e[0] * 1.03, e[1], e[2] + 0.01 * k], J.head));
  const eyeR = 0.036 * k;
  const eyeGeo = geo('psy-eyes2|' + eyePts.map(v => v.toArray().map(n => n.toFixed(3)).join(',')).join('|') + '|' + eyeR.toFixed(4), () => {
    const parts2 = eyePts.map(v => { const g = new THREE.SphereGeometry(eyeR, 10, 7); g.translate(v.x, v.y, v.z); return g; });
    const out = new THREE.BufferGeometry();
    const P = [], N = [], I = [];
    let o = 0;
    for (const g of parts2) {
      P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array);
      for (const i of g.index.array) I.push(i + o);
      o += g.attributes.position.count; g.dispose();
    }
    out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    out.setIndex(I); out.computeBoundingSphere();
    return out;
  });
  const eyeMesh = new THREE.Mesh(eyeGeo, eyeIdle);
  rig.head.add(eyeMesh);
  const eyeObjs = eyePts.map(v => { const o = new THREE.Object3D(); o.position.copy(v); rig.head.add(o); return o; }); // origem dos lasers
  // --- aura no chão e anel girando
  const auraG = new THREE.Group(); auraG.name = 'psy-aura'; auraG.userData.part = true; root.add(auraG);
  const ringGeo = geo('psy-ringg', () => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-PI / 2); return g; });
  const aura = new THREE.Mesh(ringGeo, addMat('psy-aura', color, ringTex(), 0.85)); aura.scale.setScalar(3.6 * k / 1.8); aura.position.y = -hover + 0.04; aura.renderOrder = 4;
  const aura2 = new THREE.Mesh(ringGeo, addMat('psy-aura2', color, radial(), 0.35)); aura2.scale.setScalar(2.6 * k / 1.8); aura2.position.y = -hover + 0.03; aura2.renderOrder = 4;
  const ring2 = new THREE.Mesh(ringGeo, addMat('psy-ring2', color, ringTex(), 0.55)); ring2.scale.setScalar(2.4 * k / 1.8); ring2.position.y = -hover * 0.45; ring2.renderOrder = 4;
  auraG.add(aura, aura2, ring2);
  for (const m of [aura, aura2, ring2, halo]) { m.castShadow = false; m.receiveShadow = false; m.userData.noPick = true; }
  // --- faíscas subindo (pontos aditivos; 1 draw)
  const N = 36;
  const pos = new Float32Array(N * 3), seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) { seeds[i] = Math.random(); pos[i * 3 + 1] = -1000; }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(pg, mat('psy-pts' + color, () => new THREE.PointsMaterial({ color, size: 0.12, map: radial(), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
  pts.frustumCulled = false; pts.userData.part = true; pts.userData.noPick = true; pts.castShadow = false;
  root.add(pts);
  const W = meta.size[0] / 2, L = meta.size[2] / 2;
  // --- assentos: cornaca no pescoço e três lugares na plataforma (âncoras presas ao osso raiz → acompanham o balanço)
  const anchor = (name, pt) => { const o = new THREE.Object3D(); o.name = name; o.position.copy(toBone(pt, J.root)); rig.root.add(o); parts.anchors[name] = o; return o; };
  const by = rig.R.by;
  anchor('neck', [0, J.neck2[1] + 0.28 * k, J.neck2[2] - 0.05 * k]);
  anchor('p1', [0.32 * k * 0.55, by + 0.12, 0.25]);
  anchor('p2', [-0.32 * k * 0.55, by + 0.12, 0.25]);
  anchor('p3', [0, by + 0.12, -0.55]);
  meta.seats = [
    { anchor: 'neck', pos: [0, J.neck2[1] + 0.28 * k, J.neck2[2]], pose: 'ride', scale: 0.88, dy: -0.28, label: 'Cornaca (comanda)', exit: [W + 0.9, 0, 0.8] },
    { anchor: 'p1', pos: [0.32, by + 0.12, 0.25], pose: 'stand', scale: 0.95, label: 'Plataforma esq.', exit: [W + 0.9, 0, 0.2] },
    { anchor: 'p2', pos: [-0.32, by + 0.12, 0.25], pose: 'stand', scale: 0.95, label: 'Plataforma dir.', exit: [-W - 0.9, 0, 0.2] },
    { anchor: 'p3', pos: [0, by + 0.12, -0.55], pose: 'sit', scale: 0.85, label: 'Plataforma (trás)', exit: [-W - 0.9, 0, -0.6] },
  ];
  Object.assign(meta, {
    hover, psychic: true, sound: 'drone', horn: null, glow: color,
    phys: { maxSpeed: 10, accel: 3, brake: 6, turn: 1.25, jump: 0, climb: 2.5 },
    cam: { dist: 11, height: 5.2, look: 3.4 },
    boxes: [[0, 0, W * 0.85, L * 0.8, 0.0, meta.size[1] + 0.2]],
    boardTime: 1.7,
  });
  meta.size[1] += hover;
  // origem dos lasers (mundo)
  const _e = new THREE.Vector3();
  parts.laserOrigins = (out = []) => { out.length = 0; for (const e of eyeObjs) out.push(e.getWorldPosition(new THREE.Vector3())); return out; };
  parts.thirdEye = out => gem.getWorldPosition(out || _e);
  let fireT = 0, aimT = 0, odd = 0, deadFx = false;
  // V5 (16): ao disparar, a cabeça vira para o alvo (guinada/inclinação vêm no fx — todos veem igual)
  parts.fire = (yaw, pitch) => { fireT = 0.45; if (Number.isFinite(yaw)) { parts.aimYaw = yaw; parts.aim = Number.isFinite(pitch) ? pitch : 0; aimT = 1.3; } };
  const prevAnimate = parts.animate;
  parts.animate = st => {
    fireT = Math.max(0, fireT - st.dt);
    parts.firing = fireT > 0;
    if (aimT > 0) aimT -= st.dt;
    else if (parts.aimYaw || parts.aim) { const f = Math.max(0, 1 - st.dt * 3); parts.aimYaw = Math.abs(parts.aimYaw * f) < 0.002 ? 0 : parts.aimYaw * f; parts.aim = Math.abs((parts.aim || 0) * f) < 0.002 ? 0 : parts.aim * f; }
    prevAnimate(st);
    // V5 (35): morto — a levitação, a aura e o brilho apagam (ele tomba no chão pelo deadRig)
    if (st.dead) {
      if (!deadFx) { deadFx = true; auraG.visible = false; pts.visible = false; halo.visible = false; eyeMesh.material = eyeIdle; }
      return;
    }
    if (deadFx) { deadFx = false; auraG.visible = true; halo.visible = true; }
    const t = st.t;
    gem.rotation.y = t * 1.6;
    halo.scale.setScalar((0.5 + 0.08 * Math.sin(t * 4) + (parts.firing ? 0.35 : 0)) * k);
    const em = parts.firing ? eyeFire : eyeIdle;
    if (eyeMesh.material !== em) eyeMesh.material = em;
    aura.rotation.y = t * 0.6; ring2.rotation.y = -t * 1.1;
    aura.scale.setScalar((3.6 + Math.sin(t * 2.1) * 0.15) * k / 1.8);
    ring2.position.y = -hover * (0.45 + Math.sin(t * 1.3) * 0.12);
    // faíscas: quadros alternados (o envio do buffer à GPU cai pela metade; a 30 Hz o movimento continua suave)
    if (st.dist < 60 && (odd = 1 - odd)) {
      for (let i = 0; i < N; i++) {
        const s = seeds[i];
        const life = (t * (0.35 + s * 0.3) + s * 7) % 1;
        const a = s * 40 + t * 0.4;
        const r = (0.6 + s * 0.7) * W;
        pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 2] = Math.sin(a) * r * (L / W) * 0.8;
        pos[i * 3 + 1] = -hover + life * (meta.size[1] * 0.9);
      }
      pg.attributes.position.needsUpdate = true;
      pts.visible = true;
    } else if (st.dist >= 60) pts.visible = false;
  };
  return res;
}

// ------------------------------------------------------------------ disparo e efeito sincronizado
export function installLasers(app, mgr) {
  const st = app.store;
  const K = app.keys;
  K.register('veh.fire', { label: 'Disparar laser (elefante psíquico) / ataque da montaria', group: 'Veículos e montarias' }); // V8 (1.4a): alias de animal.attack (R)
  const beamGeo = geo('psy-beam', () => { const g = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true); g.translate(0, 0.5, 0); g.rotateX(PI / 2); return g; });
  const pool = [];
  const live = [];
  const root = new THREE.Group(); root.name = 'veh-lasers'; app.engine.scene.add(root);
  const getBeam = (color, core) => {
    let m = pool.pop();
    const material = core ? addMat('psy-core', '#ffffff', null, 1) : addMat('psy-beamc', color, null, 0.7);
    if (!m) { m = new THREE.Mesh(beamGeo, material); m.frustumCulled = false; m.renderOrder = 12; m.userData.noPick = true; root.add(m); }
    m.material = material; m.visible = true;
    return m;
  };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);
  app.registerFx('veh.laser', fx => {
    const color = fx.color || '#ff4fd8';
    const to = new THREE.Vector3(...fx.to);
    for (const f of fx.from || []) {
      const from = new THREE.Vector3(...f);
      for (const core of [false, true]) {
        const m = getBeam(color, core);
        m.position.copy(from);
        _d.subVectors(to, from);
        const len = _d.length();
        m.quaternion.setFromUnitVectors(_z, _d.normalize());
        live.push({ m, t0: performance.now(), t: 0, len, w: core ? 0.035 : 0.11, id: fx.id }); // V8 (1.6f): id → some junto com o veículo; t0 → TTL por relógio (não por dt)
      }
    }
    const view = mgr.app.scenes.view(fx.id);
    view?.content?.userData.veh?.parts.fire?.(fx.yaw, fx.pitch);
    mgr.audio.clip('laser', to, { volume: 0.9, ref: 6 });
    if (fx.from?.[0]) mgr.audio.clip('laser', fx.from[0], { volume: 0.7, ref: 6 });
    app.vfx.spawn('psychic', { position: [fx.to[0], fx.to[1] - 1.2, fx.to[2]], color, scale: 0.55 });
    if (fx.hitKind === 'ground') app.vfx.spawn('scorch-decal', { position: fx.to, scale: 0.5 }); // V8 (1.6f): marca só no chão (antes nascia no ar)
  });
  // V8 (1.6f): devolve feixes ao pool (aba oculta, janela sem foco, veículo removido) — nunca ficam visíveis parados
  const releaseBeams = id => {
    for (let i = live.length - 1; i >= 0; i--) {
      if (id && live[i].id !== id) continue;
      live[i].m.visible = false; pool.push(live[i].m); live.splice(i, 1);
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseBeams(); });
  window.addEventListener('blur', () => releaseBeams());
  app.scenes.on?.('entity.removed', e => releaseBeams(e?.id || e));
  app.engine.onUpdate(() => {
    const now = performance.now();
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i];
      b.t = (now - b.t0) / 1000;
      const k = b.t / 0.42;
      if (k >= 1) { b.m.visible = false; pool.push(b.m); live.splice(i, 1); continue; }
      const w = b.w * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85) * (1 + 0.25 * Math.sin(b.t * 70));
      b.m.scale.set(w, w, b.len * Math.min(1, k * 6));
    }
  }, 14);

  let cd = 0, lastShot = null;
  const _o = [], _ndc = new THREE.Vector2(), _l = new THREE.Vector3();
  /** Ponto sob o cursor de quem monta (o mais perto entre objeto/token e o chão). Câmera presa ao mouse: centro. */
  function aimPoint(me) {
    const locked = !!document.pointerLockElement || !!app.cameras.mouseLook;
    const last = app.interaction._lastNdc;
    const nd = locked || !last ? _ndc.set(0, 0) : _ndc.copy(last);
    const skip = e => !(e.id === me.vehicleId || e.id === me.id || (e.kind === 'token' && e.vehicleId === me.vehicleId));
    const hit = app.scenes.pick(nd, skip);
    const g = app.scenes.groundPoint(nd, me.vehicleId);
    const cam = app.engine.camera.position;
    if (hit?.point && (!g || hit.distance <= cam.distanceTo(g.point) + 0.05)) return hit.point.clone();
    return g?.point ? g.point.clone() : null;
  }
  async function fire() {
    const me = mgr.myDriving();
    if (!me || (me.seat ?? 0) !== 0) return false;
    const view = app.scenes.view(me.vehicleId);
    const h = view?.content?.userData.veh;
    if (!h?.meta.psychic) return false;
    const dead = app.deadGate?.(me, { weapon: true }); // V5 (37): montado morto não dispara
    if (dead) { app.toast(dead, 'error'); return true; }
    if (performance.now() < cd) return true;
    cd = performance.now() + 550;
    const cam = app.engine.camera;
    const origins = h.parts.laserOrigins(_o);
    if (!origins.length) return true;
    _a.copy(origins[0]).add(origins[1] || origins[0]).multiplyScalar(0.5);
    const am = await import('../engine/actionMode.js');
    // raio que ignora o próprio elefante (colisor e malha) e quem está montado nele
    const mine = id => id === me.vehicleId || app.store.entity(id)?.vehicleId === me.vehicleId;
    const ray = (o, d, range) => {
      let start = o.clone(), left = range, hit = null;
      for (let i = 0; i < 8; i++) {
        hit = am.castRay(app, start, d, left, me.id);
        if (!hit.kind || !hit.id || !mine(hit.id)) break;
        const step = hit.distance + 0.05;
        start.addScaledVector(d, step); left -= step;
        if (left <= 0.5) { hit = { kind: null, point: start.clone(), distance: 0 }; break; }
      }
      return hit;
    };
    // V5 (16): mira = o que está sob o CURSOR (chão, objeto ou token); câmera presa ao mouse → centro da tela
    const aim = aimPoint(me);
    let target;
    if (aim) target = aim;
    else {
      // sem ponto sob o cursor (céu): o que a câmera enxerga no centro da tela, como antes
      cam.getWorldDirection(_d);
      const skip = cam.position.distanceTo(view.root.position) + h.meta.size[2] * 0.6;
      target = ray(cam.position.clone().addScaledVector(_d, skip), _d.clone(), 90).point.clone();
    }
    const dist = Math.min(120, target.distanceTo(_a));
    const dir = target.clone().sub(_a).normalize();
    // dos olhos até o ponto mirado: o que estiver NO CAMINHO (parede, outro token) leva o tiro
    const hit = ray(_a.clone().addScaledVector(dir, 0.3), dir, dist + 0.3);
    if (hit.kind === 'structure' && app.store.entity(hit.id)?.kind === 'prop') hit.kind = 'prop'; // objeto com colisor: dano cheio
    const end = hit.kind ? hit.point : target;
    const to = end.toArray().map(n => Math.round(n * 100) / 100);
    // cabeça vira para o alvo (no espaço do elefante: +z é a frente)
    view.root.worldToLocal(_l.copy(end));
    const yaw = Math.max(-0.5, Math.min(0.5, Math.atan2(_l.x, Math.max(0.5, _l.z)) * 0.55));
    const pitch = Math.max(-0.3, Math.min(0.45, -Math.atan2(end.y - _a.y, Math.hypot(end.x - _a.x, end.z - _a.z)) * 0.5));
    app.playFx({ type: 'veh.laser', id: me.vehicleId, from: origins.map(o => o.toArray().map(n => Math.round(n * 100) / 100)), to, color: h.meta.glow, hitKind: hit.kind || 'ground', yaw: +yaw.toFixed(3), pitch: +pitch.toFixed(3) });
    lastShot = { to, hitKind: hit.kind || 'ground', hitId: hit.id || null, aim: aim ? aim.toArray().map(n => Math.round(n * 100) / 100) : null };
    if (hit.kind && hit.kind !== 'ground' && hit.id) {
      const def = { name: 'Laser psíquico', kind: 'magic', damageType: 'psiquico' };
      const amount = 6 + Math.floor(Math.random() * 7);
      am.applyHit?.(app, me, def, hit, { amount }).catch?.(() => { });
    }
    return true;
  }
  K.on('veh.fire', ev => {
    const me = mgr.myDriving();
    if (!me) return false;
    const h = app.scenes.view(me.vehicleId)?.content?.userData.veh;
    if (!h?.meta.psychic) return !!app.animalAttack?.(me.id, { mountId: me.vehicleId }); // V8 (1.4a): montaria comum → ataque de animal (Fase 2)
    ev?.stopImmediatePropagation?.();
    fire().catch(err => console.warn('[laser]', err));
    return true;
  });
  // segurando a tecla: dispara de novo enquanto estiver apertada
  app.frameHooks.push(() => { if (K.isDown('veh.fire') && performance.now() >= cd) { const me = mgr.myDriving(); if (me && app.scenes.view(me.vehicleId)?.content?.userData.veh?.meta.psychic) fire().catch(() => { }); } });
  return { fire, aimPoint: () => { const me = mgr.myDriving(); return me ? aimPoint(me) : null; }, lastShot: () => lastShot };
}
