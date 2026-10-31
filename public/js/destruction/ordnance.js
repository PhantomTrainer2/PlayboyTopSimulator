// Explosivos de arremesso e lançadores (pedido 55): granada, molotov, dinamite, C4, fumaça, bazuca e
// lança-foguetes. O cliente de quem atira é a autoridade da trajetória: simula o arco UMA vez (quiques nas
// paredes e no chão, pavio), manda o caminho pronto num fx ('arms.throw' / 'arms.rocket') para todos
// animarem igual e, no fim, pede a explosão ao servidor ('arms.blast'), que aplica o dano.
// Visual barato: projéteis = clones das malhas compartilhadas da arma; fumaça/fogo/faíscas num sistema de
// partículas na GPU (2 draw calls para tudo); nenhuma luz nova (o clarão usa a luz fixa do fogo).
import * as THREE from 'three';
import { blastOf, segCross } from './rules.js';
import { addMold } from './warm.js';

const G = 9.8;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

// ---------------------------------------------------------------- partículas (fumaça + brilho) na GPU
const TRAIL_VERT = /* glsl */`
attribute vec3 aPos; attribute vec4 aInfo; attribute vec4 aCol; attribute vec3 aVel;
uniform float uTime; uniform vec2 uWind;
varying vec2 vUv; varying vec4 vCol; varying float vAge;
void main(){
  vUv = uv;
  float age = (uTime - aInfo.x) / max(0.01, aInfo.y);
  vAge = age;
  float live = step(0.0, age) * step(age, 1.0);
  float t = (uTime - aInfo.x);
  vec3 p = aPos + aVel * t * (1.0 - 0.35 * age) + vec3(uWind.x, 0.0, uWind.y) * t * 0.35;
  float size = mix(aInfo.z, aInfo.w, sqrt(clamp(age, 0.0, 1.0))) * live;
  vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float rot = aInfo.x * 13.7 + t * 0.4;
  vec2 q = vec2(position.x * cos(rot) - position.y * sin(rot), position.x * sin(rot) + position.y * cos(rot));
  vCol = aCol;
  gl_Position = projectionMatrix * viewMatrix * vec4(p + (r * q.x + u * q.y) * size, 1.0);
}`;
const TRAIL_FRAG = /* glsl */`
varying vec2 vUv; varying vec4 vCol; varying float vAge;
uniform float uGlow; uniform float uLight;
void main(){
  float d = length(vUv - 0.5) * 2.0;
  if (d > 1.0 || vAge < 0.0 || vAge > 1.0) discard;
  float soft = uGlow > 0.5 ? pow(1.0 - d, 2.4) : 1.0 - smoothstep(0.25, 1.0, d);
  float a = vCol.a * soft * (uGlow > 0.5 ? (1.0 - vAge) * (1.0 - vAge) : smoothstep(0.0, 0.12, vAge) * (1.0 - vAge));
  vec3 c = uGlow > 0.5 ? vCol.rgb * (1.4 + 2.0 * (1.0 - vAge)) : vCol.rgb * (0.35 + 0.65 * uLight);
  if (a < 0.004) discard;
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Puffs {
  constructor(scene, cap, glow, uniforms) {
    this.cap = cap; this.i = 0;
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const A = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = A(cap, 3); this.aVel = A(cap, 3); this.aInfo = A(cap, 4); this.aCol = A(cap, 4);
    for (let k = 0; k < cap; k++) this.aInfo.setXYZW(k, -1e6, 1, 0, 0);
    g.setAttribute('aPos', this.aPos); g.setAttribute('aVel', this.aVel); g.setAttribute('aInfo', this.aInfo); g.setAttribute('aCol', this.aCol);
    g.instanceCount = cap;
    const mat = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uGlow: { value: glow ? 1 : 0 } }, vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG, transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = glow ? 13 : 11;
    this.mesh.userData.noPick = true; this.mesh.userData.noAO = true; this.mesh.userData.noDepth = true;
    scene.add(this.mesh);
    this.dirty = false;
  }
  /** p: posição, v: velocidade (m/s), life (s), s0→s1 tamanho, cor [r,g,b,a] */
  add(now, p, v, life, s0, s1, c) {
    const k = this.i; this.i = (this.i + 1) % this.cap;
    this.aPos.setXYZ(k, p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]);
    this.aVel.setXYZ(k, v.x ?? v[0], v.y ?? v[1], v.z ?? v[2]);
    this.aInfo.setXYZW(k, now, life, s0, s1);
    this.aCol.setXYZW(k, c[0], c[1], c[2], c[3]);
    this.dirty = true;
  }
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    for (const a of [this.aPos, this.aVel, this.aInfo, this.aCol]) a.needsUpdate = true;
  }
}

export class TrailFx {
  constructor(app) {
    this.app = app;
    this.time = 0;
    this.u = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2() }, uLight: { value: 1 } };
    this.smoke = new Puffs(app.engine.scene, 1400, false, this.u);
    this.glow = new Puffs(app.engine.scene, 1000, true, this.u);
  }
  smokePuff(p, { v = [0, 0.6, 0], life = 3, s0 = 0.3, s1 = 1.6, shade = 0.55, a = 0.55, c = null } = {}) { this.smoke.add(this.time, p, v, life, s0, s1, c ? [c[0], c[1], c[2], a] : [shade, shade, shade * 0.98, a]); }
  glowPuff(p, { v = [0, 0.4, 0], life = 0.35, s0 = 0.25, s1 = 0.05, c = [1, 0.55, 0.15], a = 0.9 } = {}) { this.glow.add(this.time, p, v, life, s0, s1, [c[0], c[1], c[2], a]); }
  update(dt) {
    this.time += dt;
    this.u.uTime.value = this.time;
    const w = this.app.store.scene?.weather?.wind || [0.3, 0.1];
    this.u.uWind.value.set(w[0] || 0, w[1] || 0);
    this.u.uLight.value = 0.3 + 0.7 * (this.app.environment?.daylight ?? 1);
    this.smoke.flush(); this.glow.flush();
  }
}

// ---------------------------------------------------------------- física do arremesso
/** Velocidade inicial para ir de `from` até `to` (arco bonito: tempo de voo cresce com a distância). */
export function throwVelocity(from, to, range = 30) {
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y;
  const D = Math.min(Math.hypot(dx, dz), range);
  const k = Math.hypot(dx, dz) > 1e-4 ? D / Math.hypot(dx, dz) : 0;
  const t = Math.max(0.35, Math.min(1.7, 0.3 + D / 11));
  return new THREE.Vector3(dx * k / t, (dy + 0.5 * G * t * t) / t, dz * k / t);
}

/**
 * Simula o voo (uma vez, no cliente de quem arremessa). opts: { bounce, fuse (s; 0 = explode ao bater),
 * sticky (gruda), exclude (token que arremessa) } → { pts: [t,x,y,z][] (a cada 1/30 s), end: { t, p:[x,y,z], token? } }
 */
export function simulateThrow(app, from, vel, { bounce = 0.35, fuse = 3, sticky = false, exclude = null } = {}) {
  const impact = !(fuse > 0) || sticky;
  const maxT = fuse > 0 ? fuse : 6;
  const p = from.clone(), v = vel.clone(), prev = new THREE.Vector3();
  const dt = 1 / 60;
  const pts = [[0, +p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)]];
  const ground = new Map();
  const gAt = (x, z, y) => {
    const k = `${Math.round(x / 0.3)}|${Math.round(z / 0.3)}|${Math.round(y)}`;
    if (!ground.has(k)) ground.set(k, app.scenes.surfaceHeightAt(x, z, y + 0.4, exclude));
    return ground.get(k);
  };
  const segs = (app.scenes.segments || []).filter(s => s.move);
  const toks = app.scenes.tokens().filter(t => t.e.id !== exclude && t.root.visible);
  let t = 0, rest = false, end = null, step = 0;
  while (t < maxT && !end) {
    prev.copy(p);
    t += dt; step++;
    if (!rest) {
      v.y -= G * dt;
      p.addScaledVector(v, dt);
      // paredes / portas fechadas / janelas inteiras
      for (const s of segs) {
        if (p.y < (s.bottom ?? 0) - 0.05 || p.y > (s.top ?? 99) + 0.05) continue;
        if (!segCross([prev.x, prev.z], [p.x, p.z], s.a, s.b)) continue;
        const ax = s.b[0] - s.a[0], az = s.b[1] - s.a[1], L = Math.hypot(ax, az) || 1;
        let nx = -az / L, nz = ax / L;
        if (nx * v.x + nz * v.z > 0) { nx = -nx; nz = -nz; }
        if (impact) { end = { t, p: [prev.x, p.y, prev.z], wall: s.id }; break; }
        const dot = v.x * nx + v.z * nz;
        v.x -= 2 * dot * nx; v.z -= 2 * dot * nz; v.multiplyScalar(bounce + 0.15);
        p.set(prev.x + nx * 0.04, p.y, prev.z + nz * 0.04);
        break;
      }
      if (end) break;
      // corpos (molotov/foguete batem; granada quica)
      for (const tv of toks) {
        const dx = p.x - tv.displayPos.x, dz = p.z - tv.displayPos.z;
        const r = Math.max(0.3, tv.e.collider?.radius ?? 0.35);
        if (dx * dx + dz * dz > r * r) continue;
        const y0 = tv.displayPos.y, y1 = y0 + (tv.e.collider?.height ?? tv.e.size?.[1] ?? 1.7);
        if (p.y < y0 || p.y > y1) continue;
        if (impact) { end = { t, p: [p.x, p.y, p.z], token: tv.e.id }; break; }
        v.x *= -0.3; v.z *= -0.3; p.copy(prev);
        break;
      }
      if (end) break;
      // chão / móveis
      if (step % 2 === 0 || p.y < prev.y) {
        const gy = gAt(p.x, p.z, Math.max(prev.y, p.y));
        if (p.y <= gy + 0.05) {
          p.y = gy + 0.05;
          if (impact) { end = { t, p: [p.x, p.y, p.z], ground: true }; break; }
          if (Math.abs(v.y) < 1.4) { v.y = 0; rest = Math.hypot(v.x, v.z) < 0.25; v.x *= 0.82; v.z *= 0.82; }
          else { v.y = -v.y * bounce; v.x *= 0.62; v.z *= 0.62; }
        }
      }
    }
    if (step % 2 === 0) pts.push([+t.toFixed(3), +p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)]);
    if (pts.length > 400) break;
  }
  if (!end) end = { t, p: [p.x, p.y, p.z], ground: true };
  const last = pts[pts.length - 1];
  if (last[0] !== +end.t.toFixed(3)) pts.push([+end.t.toFixed(3), +end.p[0].toFixed(3), +end.p[1].toFixed(3), +end.p[2].toFixed(3)]);
  return { pts, end };
}

// ---------------------------------------------------------------- malhas dos projéteis (compartilhadas)
const _models = new Map();
let _rocket = null;
function rocketModel() {
  if (_rocket) return _rocket;
  const g = new THREE.Group();
  const m1 = new THREE.MeshStandardMaterial({ color: 0x4f5a3a, roughness: 0.6, metalness: 0.3 });
  const m2 = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 12).rotateX(Math.PI / 2), m2); g.add(body);
  const war = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 12).rotateX(Math.PI / 2), m1); war.position.z = 0.34; g.add(war);
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.08, 0.1), m2); f.rotation.z = i * Math.PI / 2; f.position.set(Math.cos(i * Math.PI / 2) * 0.05, Math.sin(i * Math.PI / 2) * 0.05, -0.22); g.add(f); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.noPick = true; } });
  addMold(g.clone());
  return (_rocket = g);
}
async function modelFor(app, def) {
  const key = def.id || def.base;
  if (_models.has(key)) return _models.get(key);
  const p = (async () => {
    try {
      const { buildWeaponObject } = await import('../engine/weapons.js');
      const b = await buildWeaponObject(def, app);
      b.object.traverse(o => { if (o.isMesh) o.userData.noPick = true; });
      addMold(b.object.clone());
      return b.object;
    } catch { return null; }
  })();
  _models.set(key, p);
  return p;
}

// ---------------------------------------------------------------- efeitos sincronizados
export function installOrdnance(app, { trails, flash } = {}) {
  const st = app.store;
  const flying = []; // { obj, pts, t, end, kind, base, onEnd, spin, fuseFx }
  const now = () => performance.now() / 1000;

  // prévia da trajetória (modo ação com arremessável): pontos + anel no alvo
  const prevGeo = new THREE.BufferGeometry();
  prevGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3));
  const preview = new THREE.Points(prevGeo, new THREE.PointsMaterial({ color: 0xffb347, size: 0.09, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false }));
  preview.frustumCulled = false; preview.visible = false; preview.userData.noPick = true; preview.userData.noAO = true; preview.renderOrder = 14;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
  ring.visible = false; ring.userData.noPick = true; ring.userData.noAO = true; ring.renderOrder = 14;
  app.engine.scene.add(preview, ring);
  addMold(new THREE.Points(prevGeo, preview.material)); addMold(new THREE.Mesh(ring.geometry, ring.material));

  function showPreview(from, to, vel, radius = 1) {
    const arr = prevGeo.attributes.position.array;
    const dx = to.x - from.x, dz = to.z - from.z;
    const T = Math.max(0.2, Math.hypot(dx, dz) / Math.max(0.1, Math.hypot(vel.x, vel.z)));
    for (let i = 0; i < 64; i++) {
      const t = (i / 63) * T;
      arr[i * 3] = from.x + vel.x * t; arr[i * 3 + 1] = from.y + vel.y * t - 0.5 * G * t * t; arr[i * 3 + 2] = from.z + vel.z * t;
    }
    prevGeo.attributes.position.needsUpdate = true;
    preview.visible = true;
    ring.visible = true;
    ring.position.set(to.x, to.y + 0.03, to.z);
    ring.scale.setScalar(Math.max(0.4, radius));
  }
  function hidePreview() { preview.visible = false; ring.visible = false; }

  // ------------------------------------------------------------ arremesso visto por todos
  app.registerFx('arms.throw', async (fx, meta) => {
    if (!fx?.pts?.length) return;
    const def = app.arms?.resolve?.(fx.wid) || app.arms?.resolve?.('tpl:' + fx.base) || { base: fx.base, kind: 'throwable' };
    const tv = app.scenes.view(fx.tokenId);
    if (fx.sound !== false) app.gunSounds?.play(fx.base === 'molotov' || fx.base === 'c4' ? 'throw' : 'pin', tv ? [tv.displayPos.x, tv.displayPos.y + 1.4, tv.displayPos.z] : fx.pts[0].slice(1), { volume: 0.8 });
    const base = await modelFor(app, def);
    if (!base) return;
    const obj = base.clone();
    obj.position.set(fx.pts[0][1], fx.pts[0][2], fx.pts[0][3]);
    app.engine.scene.add(obj);
    flying.push({ obj, pts: fx.pts, t0: now() - (meta?.local ? 0 : 0.05), end: fx.end, base: fx.base, kind: 'throw', spin: new THREE.Vector3(Math.random() * 8 - 4, Math.random() * 10 - 5, Math.random() * 8 - 4), local: meta ? !!meta.local : fx.by === st.user?.id, fx, i: 0, lastPuff: 0, bounced: 0 });
  });

  // ------------------------------------------------------------ foguete
  app.registerFx('arms.rocket', (fx, meta) => {
    if (!fx?.from || !fx?.to) return;
    const from = new THREE.Vector3(...fx.from), to = new THREE.Vector3(...fx.to);
    const obj = rocketModel().clone();
    obj.position.copy(from);
    obj.lookAt(to);
    app.engine.scene.add(obj);
    const dist = from.distanceTo(to);
    app.gunSounds?.play('launcher', fx.from, { volume: 1 });
    // jato de trás (backblast) + fumaça no lançador
    const back = from.clone().sub(to).normalize();
    for (let i = 0; i < 14; i++) trails?.smokePuff(from.clone().addScaledVector(back, 0.3 + Math.random() * 1.2), { v: [back.x * 2 + (Math.random() - 0.5), 0.4 + Math.random() * 0.6, back.z * 2 + (Math.random() - 0.5)], life: 1.8 + Math.random(), s0: 0.3, s1: 1.4, shade: 0.75, a: 0.45 });
    for (let i = 0; i < 8; i++) trails?.glowPuff(from.clone().addScaledVector(back, 0.2 + Math.random() * 0.5), { v: [back.x * 4, 0.2, back.z * 4], life: 0.18, s0: 0.5, s1: 0.1 });
    flash?.(from.toArray(), 0.8);
    flying.push({ obj, kind: 'rocket', from, to, dur: Math.max(0.05, dist / Math.max(5, fx.speed || 40)), t0: now(), fx, lastPuff: 0, local: meta ? !!meta.local : fx.by === st.user?.id });
  });

  // ------------------------------------------------------------ molotov estourando (servidor)
  app.registerFx('destr.molotov', fx => {
    if (!fx?.p) return;
    app.audio?.playOneShot('glass', { position: fx.p, volume: 0.9 });
    app.audio?.playOneShot('explosion', { position: fx.p, volume: 0.25 });
    const p = new THREE.Vector3(...fx.p);
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = Math.random() * (fx.r || 2); trails?.glowPuff(p.clone().add(new THREE.Vector3(Math.cos(a) * r * 0.3, 0.2, Math.sin(a) * r * 0.3)), { v: [Math.cos(a) * r * 1.6, 1.5 + Math.random() * 2, Math.sin(a) * r * 1.6], life: 0.55 + Math.random() * 0.4, s0: 0.6, s1: 0.2 }); }
    app.vfx?.spawn('glass-shatter', { position: fx.p, scale: 0.7 });
    flash?.(fx.p, 0.7);
  });

  function landing(f) {
    // efeitos locais de chegada (o dano/explosão vem do servidor)
    const p = f.end?.p || f.pts[f.pts.length - 1].slice(1);
    if (f.base === 'fumaca') {
      app.audio?.playOneShot('whoosh', { position: p, volume: 0.6 });
      const P = new THREE.Vector3(...p);
      let n = 0;
      const id = setInterval(() => {
        if (++n > 70) return clearInterval(id);
        for (let k = 0; k < 3; k++) trails?.smokePuff(P.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.2, (Math.random() - 0.5) * 1.2)), { v: [(Math.random() - 0.5) * 1.6, 0.35 + Math.random() * 0.5, (Math.random() - 0.5) * 1.6], life: 7 + Math.random() * 4, s0: 0.8, s1: 4.8, shade: 0.82, a: 0.62 });
      }, 200);
    }
  }

  function sendBlast(f) {
    const fx = f.fx;
    const p = f.kind === 'rocket' ? f.to.toArray() : (f.end?.p || f.pts[f.pts.length - 1].slice(1));
    const gy = app.scenes.surfaceHeightAt?.(p[0], p[2], p[1] + 0.5);
    app.socket.request('arms.blast', { sceneId: st.viewSceneId, tokenId: fx.tokenId, weaponId: fx.wid, position: p.map(n => +(+n).toFixed(3)), groundY: Number.isFinite(gy) ? +gy.toFixed(3) : null, stick: !!f.end?.stick || !!fx.sticky, hitToken: f.end?.token || fx.hitToken || null })
      .catch(err => app.toast?.(err.message, 'error'));
  }

  // ------------------------------------------------------------ quadro a quadro
  app.frameHooks.push(dt => {
    trails?.update(dt);
    if (!flying.length) return;
    const tn = now();
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      const t = tn - f.t0;
      if (f.kind === 'rocket') {
        const k = Math.min(1, t / f.dur);
        f.obj.position.lerpVectors(f.from, f.to, k);
        if (t - f.lastPuff > 0.025) {
          f.lastPuff = t;
          const back = _v.subVectors(f.from, f.to).normalize();
          const tail = f.obj.position.clone().addScaledVector(back, 0.32);
          trails?.glowPuff(tail, { v: [back.x * 3, back.y * 3, back.z * 3], life: 0.12, s0: 0.35, s1: 0.06, c: [1, 0.7, 0.3] });
          trails?.smokePuff(tail, { v: [(Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.3, (Math.random() - 0.5) * 0.4], life: 2.4 + Math.random() * 1.2, s0: 0.18, s1: 1.1, shade: 0.8, a: 0.5 });
        }
        if (k >= 1) { f.obj.removeFromParent(); flying.splice(i, 1); if (f.local) sendBlast(f); }
        continue;
      }
      // arremesso: interpola no caminho pronto
      const pts = f.pts;
      while (f.i < pts.length - 2 && pts[f.i + 1][0] <= t) f.i++;
      const a = pts[f.i], b = pts[Math.min(pts.length - 1, f.i + 1)];
      const k = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 1;
      f.obj.position.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k);
      const moving = Math.hypot(b[1] - a[1], b[2] - a[2], b[3] - a[3]) > 0.002;
      if (moving) { _e.set(f.spin.x * dt, f.spin.y * dt, f.spin.z * dt); _q.setFromEuler(_e); f.obj.quaternion.premultiply(_q); }
      else if (f.spin.lengthSq() > 0.01) f.spin.multiplyScalar(0.9);
      // quique: som
      if (f.i > 1 && f.i < pts.length - 1) {
        const p0 = pts[f.i - 1], p1 = pts[f.i], p2 = pts[f.i + 1];
        if ((p1[2] - p0[2]) < -0.02 && (p2[2] - p1[2]) > 0.005 && f.bounced !== f.i) { f.bounced = f.i; app.audio?.playOneShot('metal-hit', { position: [p1[1], p1[2], p1[3]], volume: 0.18 }); }
      }
      // pavio aceso (dinamite), pano em chamas (molotov)
      if (t - f.lastPuff > 0.05) {
        f.lastPuff = t;
        if (f.base === 'dinamite') trails?.glowPuff(f.obj.position, { v: [(Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2], life: 0.25, s0: 0.08, s1: 0.02, c: [1, 0.8, 0.4] });
        if (f.base === 'molotov') { trails?.glowPuff(f.obj.position, { v: [0, 0.8, 0], life: 0.3, s0: 0.22, s1: 0.05 }); trails?.smokePuff(f.obj.position, { v: [0, 0.5, 0], life: 1.2, s0: 0.08, s1: 0.4, shade: 0.3, a: 0.35 }); }
        if (f.base === 'fumaca' && t > 1) trails?.smokePuff(f.obj.position, { v: [(Math.random() - 0.5), 0.8, (Math.random() - 0.5)], life: 3, s0: 0.2, s1: 1.4, shade: 0.85, a: 0.5 });
      }
      const endT = pts[pts.length - 1][0];
      if (t >= endT) {
        flying.splice(i, 1);
        const stick = f.base === 'c4';
        if (!stick) f.obj.removeFromParent();
        else setTimeout(() => f.obj.removeFromParent(), 600); // o servidor cria a carga como objeto
        landing(f);
        if (f.local) sendBlast(f);
      }
    }
  });

  return { showPreview, hidePreview, flying };
}

// ---------------------------------------------------------------- ações (cliente de quem atira)
/** Arremessa o explosivo equipado em direção a `aimPoint`. */
export async function throwOrdnance(app, tokenId, aimPoint, { def, origin } = {}) {
  const view = app.scenes.view(tokenId);
  if (!view || !def) return null;
  const b = blastOf(def) || { fuse: 3, bounce: 0.35, radius: 4, power: 20 };
  let target = aimPoint.clone();
  // perícia de arremesso (pacote K): falhou → cai longe do alvo
  try {
    if (app.rules?.wants?.('throw')) {
      const r = await app.rules.check(tokenId, 'throw', { action: 'throw', label: `Arremessar ${def.name}` });
      if (r && !r.ok && !r.skipped) {
        const a = Math.random() * Math.PI * 2, d = 1.8 + Math.random() * 2.5;
        target.x += Math.cos(a) * d; target.z += Math.sin(a) * d;
        target.y = app.scenes.surfaceHeightAt(target.x, target.z, target.y + 2);
        app.toast?.('🎯 O arremesso saiu torto!', 'info');
      }
    }
  } catch { /* sem regras */ }
  const from = (origin || view.displayPos.clone().add(new THREE.Vector3(0, (view.e.size?.[1] ?? 1.6) * 0.8, 0))).clone();
  // a mão sai um pouco à frente do corpo
  const dir = _w.set(target.x - from.x, 0, target.z - from.z);
  if (dir.lengthSq() > 1e-4) from.addScaledVector(dir.normalize(), 0.35);
  const vel = throwVelocity(from, target, def.range || 30);
  const sim = simulateThrow(app, from, vel, { bounce: b.bounce, fuse: b.fuse, sticky: b.sticky, exclude: tokenId });
  if (b.sticky) sim.end.stick = true;
  return { pts: sim.pts, end: sim.end, from, vel };
}

/** Raio do foguete: até onde vai e em quanto tempo. */
export function rocketPath(app, origin, dir, def, excludeId, castRay) {
  const b = blastOf(def) || { rocket: 40 };
  const ray = castRay(app, origin, dir, def.range || 120, excludeId);
  return { to: ray.point, dist: ray.distance, speed: b.rocket || 40, hit: ray };
}
