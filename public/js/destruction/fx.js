// Efeitos físicos de destruição (cliente): destroços instanciados com gravidade, explosões
// (bola de fogo, onda de choque, destroços, tremor), desabamento animado (as peças reais caem com
// gravidade e giro, quebram no chão em destroços e poeira), porta destruída tombando e a view do
// entulho persistente ('rubble': 3 InstancedMeshes por desabamento).
import * as THREE from 'three';
import { rng } from './rules.js';
import { playBoom, playCreak } from './sounds.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _e = new THREE.Euler();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

let _chunkGeo = null, _plankGeo = null, _slabGeo = null, _mat = null;
function chunkGeo() {
  if (_chunkGeo) return _chunkGeo;
  const g = new THREE.IcosahedronGeometry(0.5, 0);
  const p = g.attributes.position;
  const R = rng(99);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.7 + R() * 0.5), p.getY(i) * (0.55 + R() * 0.4), p.getZ(i) * (0.7 + R() * 0.5));
  g.computeVertexNormals();
  return (_chunkGeo = g);
}
const plankGeo = () => (_plankGeo ||= new THREE.BoxGeometry(1, 1, 1));
const slabGeo = () => (_slabGeo ||= new THREE.BoxGeometry(1, 1, 1));
const debrisMat = () => (_mat ||= new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 }));

// ---------------------------------------------------------------- destroços dinâmicos
export class Debris {
  constructor(scene, cap = 700) {
    this.cap = cap;
    this.meshes = [chunkGeo(), plankGeo()].map(geo => {
      const m = new THREE.InstancedMesh(geo, debrisMat(), cap);
      m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
      m.userData.noPick = true;
      for (let i = 0; i < cap; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, _c.set(0x888888)); }
      // parado: 0 instâncias (antes desenhava as 700 escalas zero em todo quadro, inclusive no passe de sombra)
      m.count = 0;
      scene.add(m);
      return m;
    });
    this.parts = [[], []];
    this.next = [0, 0];
    this.hi = [0, 0];   // maior índice em uso + 1
    this.active = 0;
  }
  /** opts: { pos, vel, spin, size:[x,y,z], color, floor, life, plank } */
  add(o) {
    const k = o.plank ? 1 : 0;
    const i = this.next[k];
    this.next[k] = (i + 1) % this.cap;
    const p = this.parts[k][i] || (this.parts[k][i] = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(), size: new THREE.Vector3() });
    p.pos.copy(o.pos); p.vel.copy(o.vel); p.spin.copy(o.spin || new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10));
    p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    p.size.set(...o.size);
    p.floor = o.floor ?? 0;
    p.age = 0; p.life = o.life ?? 8; p.rest = false; p.live = true; p.still = false;
    p.bloody = !!o.bloody;
    this.meshes[k].setColorAt(i, _c.set(o.color || '#8b8178').offsetHSL(0, 0, (Math.random() - 0.5) * 0.12));
    this.meshes[k].instanceColor.needsUpdate = true;
    if (i + 1 > this.hi[k]) { this.hi[k] = i + 1; this.meshes[k].count = this.hi[k]; }
    this.active++;
  }
  /** Explosão de destroços a partir de um ponto. */
  burst(center, { count = 20, speed = [2, 6], up = 0.6, size = [0.08, 0.3], color = '#8b8178', floor = 0, dir = null, planks = 0.2, life = 8 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, el = Math.random() * up + (1 - up) * 0.15;
      const sp = speed[0] + Math.random() * (speed[1] - speed[0]);
      const v = new THREE.Vector3(Math.cos(a) * Math.cos(el * 1.4), Math.sin(el * 1.4) + 0.2, Math.sin(a) * Math.cos(el * 1.4)).normalize().multiplyScalar(sp);
      if (dir) v.addScaledVector(dir, sp * 0.6);
      const plank = Math.random() < planks;
      const s = size[0] + Math.random() * (size[1] - size[0]);
      this.add({ pos: _v.copy(center).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3)), vel: v, size: plank ? [s * 3, s * 0.35, s * 0.6] : [s, s, s], color: Array.isArray(color) ? color[i % color.length] : color, floor, life: life * (0.7 + Math.random() * 0.6), plank });
    }
  }
  update(dt) {
    if (this.active <= 0) return;
    dt = Math.min(dt, 0.05);
    let alive = 0;
    for (let k = 0; k < 2; k++) {
      const mesh = this.meshes[k];
      let dirty = false, hi = 0;
      for (let i = 0; i < this.hi[k]; i++) {
        const p = this.parts[k][i];
        if (!p?.live) continue;
        p.age += dt;
        if (p.age > p.life) { p.live = false; mesh.setMatrixAt(i, ZERO); dirty = true; continue; }
        alive++;
        hi = i + 1;
        if (!p.rest) {
          p.vel.y -= 9.8 * dt;
          p.pos.addScaledVector(p.vel, dt);
          p.rot.x += p.spin.x * dt; p.rot.y += p.spin.y * dt; p.rot.z += p.spin.z * dt;
          const fl = p.floor + p.size.y * 0.35;
          if (p.pos.y <= fl) {
            p.pos.y = fl;
            if (Math.abs(p.vel.y) < 1.2) { p.rest = true; p.vel.set(0, 0, 0); }
            else { p.vel.y *= -0.28; p.vel.x *= 0.55; p.vel.z *= 0.55; p.spin.multiplyScalar(0.5); }
          }
        }
        const fade = p.age > p.life - 1.5 ? Math.max(0.001, (p.life - p.age) / 1.5) : 1;
        if (p.rest && fade === 1 && p.still) continue;
        if (p.rest) p.still = true;
        _q.setFromEuler(p.rot);
        _s.copy(p.size).multiplyScalar(fade);
        _m.compose(p.pos, _q, _s);
        mesh.setMatrixAt(i, _m);
        dirty = true;
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
      if (hi < this.hi[k]) { this.hi[k] = hi; mesh.count = hi; if (!hi) this.next[k] = 0; }
    }
    this.active = alive;
  }
}

// ---------------------------------------------------------------- explosão
export function playExplosion(app, debris, fx) {
  const [x, y, z] = fx.p;
  const gy = fx.gy ?? Math.max(0, y - 0.5);
  const r = fx.r || 5, power = fx.power || 20;
  const sc = Math.max(0.8, r / 4);
  app.vfx.spawn('explosion', { position: [x, gy + 0.4, z], scale: sc });
  app.vfx.spawn('shockwave', { position: [x, gy, z], scale: Math.min(2.2, r / 4.5) });
  app.vfx.spawn('smoke', { position: [x, gy + 0.3, z], scale: sc * 1.4, duration: 3.5, color: '#3c3a38' });
  debris.burst(new THREE.Vector3(x, y, z), { count: Math.min(90, 24 + power), speed: [4, 9 + power * 0.15], up: 0.75, size: [0.06, 0.26], color: ['#2b2622', '#5b5148', '#7a6b5a', '#3a2c20'], floor: gy, planks: 0.3, life: 9 });
  // som realista (sintetizado no worker); sem ele, o som antigo
  const big = power >= 30 || r >= 6;
  const snd = big ? 'explosion-big' : 'explosion';
  if (app.gunSounds?.ready(snd)) app.gunSounds.play(snd, [x, y, z], { volume: Math.min(1.2, 0.7 + power / 60), env: 'out' });
  else { app.audio?.playOneShot('explosion', { position: [x, y, z] }); playBoom(app, [x, y, z], power / 25); app.gunSounds?.prewarm?.([snd], ['out']); }
  app.destruction?._flash?.([x, gy + 0.5, z], Math.min(2.5, power / 18));
  const cam = app.cameras?.target || new THREE.Vector3();
  const d = Math.hypot(cam.x - x, cam.z - z);
  const amt = Math.max(0, Math.min(1, (power / 25) * (1 - d / (r * 6))));
  if (amt > 0.02) app.cameras?.shake?.(0.55 * amt, 0.9);
  if (d < r * 1.6) app.impactFrame?.(0.3, 90, [1, 0.75, 0.45]);
}

// ---------------------------------------------------------------- desabamento
const MAT_COLOR = { brick: '#8a4b3a', stone: '#8b8680', wood: '#6b4a2b', planks: '#7a5634', parquet: '#7a5634', plaster: '#cfc6b8', concrete: '#9a9a96', metal: '#7d838a', 'rusty-metal': '#7a5a46', tiles: '#bdb6aa', wallpaper: '#cdbfa8', marble: '#d8d4cc', rock: '#77736d', thatch: '#b39a5a', 'roof-tiles': '#8a3f2c' };
function colorOf(view) {
  const e = view.e;
  if (e.kind === 'wall') return MAT_COLOR[e.material] || e.color || '#8b8178';
  if (e.kind === 'door' || e.kind === 'window') return e.color || '#6b4a2b';
  if (e.params?.material && MAT_COLOR[e.params.material]) return MAT_COLOR[e.params.material];
  let col = null;
  view.content?.traverse(o => { if (!col && o.isMesh && o.material?.color) col = '#' + o.material.color.getHexString(); });
  return col || '#8b8178';
}

export class CollapseFx {
  constructor(app, debris) {
    this.app = app;
    this.debris = debris;
    this.bodies = [];
    this.hidden = new Map(); // id → até quando esconder
    this._snd = 0;
    this._shk = 0;
  }
  play(fx) {
    const app = this.app;
    const fp = fx.fp, y0 = fx.y0 ?? 0;
    const center = [(fp.minX + fp.maxX) / 2, y0 + 3, (fp.minZ + fp.maxZ) / 2];
    const dir = new THREE.Vector3(fx.dir?.[0] || 0, 0, fx.dir?.[1] || 0);
    playCreak(app, center);
    app.audio?.playOneShot('rubble', { position: center, volume: 0.45 });
    app.cameras?.shake?.(0.12, (fx.pre || 1400) / 1000);
    // poeira caindo do teto e paredes tremendo
    const pre = fx.pre || 1400;
    for (let i = 0; i < 8; i++) setTimeout(() => {
      const x = fp.minX + Math.random() * (fp.maxX - fp.minX), z = fp.minZ + Math.random() * (fp.maxZ - fp.minZ);
      app.vfx.spawn('dust-impact', { position: [x, y0 + 2.6 + Math.random() * 2, z], color: '#a89f94' });
    }, i * pre / 8);
    for (const it of fx.items || []) {
      const v = app.scenes.view(it.id);
      if (!v || v.e?.kind === 'light') continue;
      if (v.e?.kind === 'wall') v.shake?.(0.7, (pre + it.d) / 1000);
      setTimeout(() => this._fall(it.id, y0, dir, fx), pre + it.d);
    }
  }
  _hide(view) {
    view.root.visible = false;
    for (const h of view._handles || []) h?.setVisible?.(false);
    this.hidden.set(view.e.id, performance.now() + 15000);
  }
  _fall(id, y0, dir, fx) {
    const app = this.app;
    const view = app.scenes.view(id);
    if (!view) return;
    const k = view.e.kind;
    let src = k === 'wall' ? view.mesh : k === 'prop' ? view.content : (k === 'door' || k === 'window') ? view.root : null;
    const color = colorOf(view);
    if (!src || !src.visible) { this._hide(view); return; }
    src.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(src);
    this._hide(view);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const proxy = src.clone(true);
    proxy.visible = true;
    // a queda dura ~2 s: sem sombra (cada peça a mais na sombra = a cena redesenhada de novo por luz)
    proxy.traverse(o => { o.visible = true; if (o.isMesh) { o.castShadow = false; o.userData = { ...o.userData, noPick: true }; delete o.userData.entityId; } });
    const pivot = new THREE.Group();
    pivot.position.copy(c);
    pivot.userData.noPick = true;
    app.engine.scene.add(pivot);
    _m.copy(pivot.matrixWorld).makeTranslation(c.x, c.y, c.z).invert().multiply(src.matrixWorld);
    _m.decompose(proxy.position, proxy.quaternion, proxy.scale);
    pivot.add(proxy);
    const upper = (box.min.y > y0 + 0.5);
    const axis = new THREE.Vector3(dir.z, 0, -dir.x);
    if (axis.lengthSq() < 1e-4) axis.set(1, 0, 0);
    axis.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.8);
    const flat = size.y < 0.6 && Math.max(size.x, size.z) > 1.5; // laje/telhado
    this.bodies.push({
      pivot, half: size.clone().multiplyScalar(0.5), color, kind: k,
      vel: dir.clone().multiplyScalar(upper ? 0.6 + Math.random() * 0.8 : 1.2).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, upper ? 0 : 0.6, (Math.random() - 0.5) * 0.6)),
      axis, w: (flat ? 0.25 : upper ? 0.5 + Math.random() * 1.2 : 1.4 + Math.random()) * (Math.random() < 0.5 ? 1 : -1) * (flat ? 1 : 1),
      floor: y0 + (upper ? 0.1 + Math.random() * 0.45 : 0), t: 0,
    });
  }
  update(dt) {
    dt = Math.min(dt, 0.05);
    const now = performance.now();
    for (const [id, until] of this.hidden) {
      const v = this.app.scenes.view(id);
      if (!v || now > until) { if (v) { v.root.visible = true; for (const h of v._handles || []) h?.setVisible?.(true); } this.hidden.delete(id); continue; }
      v.root.visible = false;
    }
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      b.t += dt;
      b.vel.y -= 9.8 * dt;
      b.pivot.position.addScaledVector(b.vel, dt);
      _q.setFromAxisAngle(b.axis, b.w * dt);
      b.pivot.quaternion.premultiply(_q);
      // ponto mais baixo da caixa girada
      _m.makeRotationFromQuaternion(b.pivot.quaternion);
      const e = _m.elements;
      const lowY = Math.abs(e[1]) * b.half.x + Math.abs(e[5]) * b.half.y + Math.abs(e[9]) * b.half.z;
      if (b.pivot.position.y - lowY <= b.floor || b.t > 4) this._impact(b, i, lowY);
    }
  }
  _impact(b, i, lowY) {
    const app = this.app;
    this.bodies.splice(i, 1);
    b.pivot.removeFromParent();
    const p = b.pivot.position.clone();
    p.y = b.floor + 0.3;
    const vol = (b.half.x * 2) * (b.half.y * 2 + 0.2) * (b.half.z * 2);
    const big = Math.max(b.half.x, b.half.z) * 2;
    const n = Math.round(Math.max(5, Math.min(45, vol * 12 + big * 4)));
    const wood = /6b4a2b|7a5634|5a3e26/.test(b.color);
    for (let k = 0; k < 3; k++) {
      const off = new THREE.Vector3((Math.random() - 0.5) * b.half.x * 1.6, 0, (Math.random() - 0.5) * b.half.z * 1.6);
      this.debris.burst(p.clone().add(off), { count: Math.ceil(n / 3), speed: [1, 3.5 + big * 0.4], up: 0.5, size: [0.08, 0.28 + Math.min(0.25, big * 0.04)], color: b.color, floor: b.floor, planks: wood ? 0.6 : 0.15, life: 7 });
    }
    const now = performance.now();
    if (now - this._snd > 140) {
      this._snd = now;
      app.vfx.spawn('smoke', { position: [p.x, b.floor + 0.2, p.z], scale: Math.min(2.6, 0.8 + big * 0.35), duration: 1.6, color: '#a39a8e' });
      app.vfx.spawn('dust-impact', { position: [p.x, b.floor + 0.3, p.z], scale: Math.min(2.4, 1 + big * 0.3), color: '#b0a698' });
      app.audio?.playOneShot(wood ? 'wood-break' : 'rubble', { position: p.toArray(), volume: 0.7 });
    }
    if (now - this._shk > 220) { this._shk = now; app.cameras?.shake?.(Math.min(0.35, 0.08 + big * 0.03), 0.35); }
  }
}

// ---------------------------------------------------------------- porta destruída tombando
export class DoorFx {
  constructor(app, debris) { this.app = app; this.debris = debris; this.list = []; }
  topple(view) {
    const panel = view.panel;
    if (!panel) return;
    const e = view.e;
    view.root.updateWorldMatrix(true, true);
    const proxy = panel.clone(true);
    proxy.visible = true;
    proxy.traverse(o => { o.visible = true; if (o.isMesh) { o.userData = { noPick: true }; } });
    const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
    const pivot = new THREE.Group();
    // pivô na base da porta, no meio da largura (a porta tomba para frente/trás)
    view.hinge.updateWorldMatrix(true, false);
    pivot.position.set((e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2);
    pivot.rotation.y = -Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]);
    pivot.userData.noPick = true;
    this.app.engine.scene.add(pivot);
    proxy.position.set(-len / 2, 0, 0);
    pivot.add(proxy);
    this.list.push({ pivot, t: 0, side: Math.random() < 0.5 ? 1 : -1, landed: false, len, color: e.color || '#7a5230', floor: e.bottom || 0 });
    this.app.audio?.playOneShot('wood-break', { position: [pivot.position.x, (e.bottom || 0) + 1, pivot.position.z] });
    this.app.vfx.spawn('wood-splinters', { position: [pivot.position.x, (e.bottom || 0) + 1.1, pivot.position.z], scale: 1.4, color: e.color });
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      d.t += dt;
      const ang = Math.min(Math.PI / 2 - 0.04, 0.5 * 14 * d.t * d.t);
      d.pivot.rotation.x = 0;
      d.pivot.children[0].rotation.x = d.side * ang;
      if (!d.landed && ang >= Math.PI / 2 - 0.05) {
        d.landed = true;
        const p = d.pivot.position;
        this.app.audio?.playOneShot('wood-hit', { position: [p.x, d.floor + 0.2, p.z] });
        this.app.vfx.spawn('dust-impact', { position: [p.x, d.floor + 0.1, p.z], scale: 1.2, color: '#a89f94' });
        this.debris.burst(new THREE.Vector3(p.x, d.floor + 0.2, p.z), { count: 10, speed: [1, 3], size: [0.05, 0.15], color: d.color, floor: d.floor, planks: 0.8, life: 10 });
        this.app.cameras?.shake?.(0.06, 0.25);
      }
      if (d.t > 7) { d.pivot.children[0].position.y -= dt * 0.15; }
      if (d.t > 9) { d.pivot.removeFromParent(); this.list.splice(i, 1); }
    }
  }
}

// ---------------------------------------------------------------- entulho persistente
let _rubbleMat = null;
const rubbleMat = () => (_rubbleMat ||= new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 }));

export class RubbleView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.meshes = [];
    this.update(e);
  }
  get pickables() { return this.meshes; }
  update(e) {
    const key = JSON.stringify([e.seed, e.footprint, e.y, e.height, e.count, e.palette]);
    this.e = e;
    if (key === this._key) return;
    this._key = key;
    this._clear();
    const R = rng(e.seed || 1);
    const fp = e.footprint || { minX: -2, minZ: -2, maxX: 2, maxZ: 2 };
    const y0 = e.y ?? e.position?.[1] ?? 0;
    const cx = (fp.minX + fp.maxX) / 2, cz = (fp.minZ + fp.maxZ) / 2;
    const hx = (fp.maxX - fp.minX) / 2 + 0.4, hz = (fp.maxZ - fp.minZ) / 2 + 0.4;
    const H = e.height || 1;
    const pal = (e.palette?.length ? e.palette : ['#8b8178']).map(c => new THREE.Color(c));
    const height = (x, z) => { const nx = (x - cx) / hx, nz = (z - cz) / hz; return H * Math.max(0, 1 - Math.pow(nx * nx + nz * nz, 0.75)); };
    const mk = (geo, n, cast) => {
      const m = new THREE.InstancedMesh(geo, rubbleMat(), n);
      m.castShadow = cast; m.receiveShadow = true;
      m.userData.entityId = e.id;
      this.root.add(m); this.meshes.push(m);
      return m;
    };
    const N = Math.max(40, Math.min(700, e.count || 200));
    const chunks = mk(chunkGeo(), N, true);
    for (let i = 0; i < N; i++) {
      const u = (R() + R() + R()) / 3 - 0.5, w = (R() + R() + R()) / 3 - 0.5; // concentra no meio
      const x = cx + u * 2 * hx * 1.1, z = cz + w * 2 * hz * 1.1;
      const s = 0.15 + R() * 0.45 * (1 - Math.abs(u) - Math.abs(w) * 0.5);
      _v.set(x, y0 + R() * height(x, z) + s * 0.25, z);
      _e.set(R() * 6, R() * 6, R() * 6);
      _q.setFromEuler(_e);
      _s.set(s * (0.8 + R() * 0.8), s * (0.6 + R() * 0.5), s * (0.8 + R() * 0.8));
      chunks.setMatrixAt(i, _m.compose(_v, _q, _s));
      chunks.setColorAt(i, _c.copy(pal[Math.floor(R() * pal.length)]).offsetHSL(0, -0.05, (R() - 0.5) * 0.18));
    }
    const nS = 5 + Math.round(H * 6);
    const slabs = mk(slabGeo(), nS, true);
    for (let i = 0; i < nS; i++) {
      const x = cx + (R() - 0.5) * hx * 1.4, z = cz + (R() - 0.5) * hz * 1.4;
      _v.set(x, y0 + height(x, z) * (0.4 + R() * 0.5), z);
      _e.set((R() - 0.5) * 0.9, R() * 6.28, (R() - 0.5) * 0.9);
      _q.setFromEuler(_e);
      _s.set(1.1 + R() * 1.6, 0.14 + R() * 0.1, 0.8 + R() * 1.2);
      slabs.setMatrixAt(i, _m.compose(_v, _q, _s));
      slabs.setColorAt(i, _c.copy(pal[i % pal.length]).offsetHSL(0, 0, (R() - 0.5) * 0.12));
    }
    const nB = 6 + Math.round(H * 5);
    const beams = mk(plankGeo(), nB, true);
    for (let i = 0; i < nB; i++) {
      const x = cx + (R() - 0.5) * hx * 1.5, z = cz + (R() - 0.5) * hz * 1.5;
      _v.set(x, y0 + height(x, z) * (0.3 + R() * 0.8) + 0.1, z);
      _e.set((R() - 0.5) * 0.3, R() * 6.28, (R() - 0.5) * 0.8);
      _q.setFromEuler(_e);
      _s.set(1.8 + R() * 2.2, 0.14, 0.16);
      beams.setMatrixAt(i, _m.compose(_v, _q, _s));
      beams.setColorAt(i, _c.set(R() < 0.5 ? '#4a3220' : '#2e2218'));
    }
    for (const m of this.meshes) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere(); }
  }
  _clear() { for (const m of this.meshes) { m.removeFromParent(); m.dispose?.(); } this.meshes = []; }
  dispose() { this._clear(); this.root.removeFromParent(); }
}
