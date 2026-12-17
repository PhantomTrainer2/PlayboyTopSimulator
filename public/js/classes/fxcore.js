// Pacote J — motor das animações de classe: tarefas por quadro, pools de partículas, malhas auxiliares
// (orbes, feixes, anéis, círculos mágicos, conchas de aura, escudos, áreas no chão, invocações) e utilidades
// (clarão do pool fixo de luzes do VFX do núcleo, tremor de câmera por distância, sons).
// Regras de desempenho: nenhuma luz nova (o clarão usa o pool de 3 PointLights do app.vfx), geometrias
// compartilhadas, materiais criados por efeito (mesmo programa de shader), nada alocado por quadro nos
// laços contínuos, raiz marcada noAO/noDepth (fora dos passes de AO e profundidade).
import * as THREE from 'three';
import { ParticlePool, SHAPE, glyph, getSigilTexture, getEmojiTexture } from './pool.js';
import { playClassSound } from './sound.js';
import { snowLift } from '../engine/groundCover.js';

export { SHAPE, glyph };
const UP = new THREE.Vector3(0, 1, 0);
export const hdr = (c, k) => new THREE.Color(c).multiplyScalar(k);
export const col = c => (c && c.isColor ? c.clone() : new THREE.Color(c || '#ffffff'));

/** Gerador pseudoaleatório determinístico (mesmo resultado em todos os clientes). */
export function rng(seed = 1) {
  let a = (seed >>> 0) || 1;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------ shaders
const FRESNEL_VERT = /* glsl */`
varying vec2 vUv;
varying float vF;
varying vec3 vN;
uniform float uTime;
uniform float uWobble;
void main(){
  vUv = uv;
  vec3 p = position;
  if (uWobble > 0.0) {
    float ang = atan(p.z, p.x);
    float w = sin(uTime * 13.0 + p.y * 9.0 + ang * 5.0) * 0.5 + sin(uTime * 7.0 - p.y * 5.0 + ang * 3.0) * 0.5;
    p.xz *= 1.0 + uWobble * w * smoothstep(0.15, 1.0, uv.y);
    p.y += uWobble * 0.6 * max(0.0, w) * uv.y;
  }
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vec3 v = normalize(cameraPosition - wp.xyz);
  vF = abs(dot(n, v));
  vN = n;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const NOISE = /* glsl */`
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
`;
const TAIL = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const BEAM_FRAG = /* glsl */`
uniform vec3 uColor; uniform vec3 uCore; uniform float uTime; uniform float uFade; uniform float uScroll; uniform float uNoise;
varying vec2 vUv; varying float vF;
${NOISE}
void main(){
  float n = mix(1.0, fbm(vec2(vUv.x * 6.0, vUv.y * 8.0 - uTime * uScroll)), uNoise);
  float core = pow(vF, 5.0);
  float a = (pow(vF, 1.4) * 0.8 + core) * uFade * (0.55 + 0.6 * n);
  vec3 c = mix(uColor, uCore, core);
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
${TAIL}`;
const SHELL_FRAG = /* glsl */`
uniform vec3 uColor; uniform vec3 uColor2; uniform float uTime; uniform float uFade; uniform float uSpeed; uniform float uStrength;
varying vec2 vUv; varying float vF;
${NOISE}
void main(){
  float rim = pow(1.0 - vF, 1.6);
  float fl = fbm(vec2(vUv.x * 10.0, vUv.y * 2.6 - uTime * uSpeed));
  float fl2 = fbm(vec2(vUv.x * 22.0 + 3.0, vUv.y * 5.0 - uTime * uSpeed * 1.7));
  float flames = smoothstep(0.42, 0.95, fl * 0.75 + fl2 * 0.45 + (1.0 - vUv.y) * 0.35);
  float fade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.5, 0.97, vUv.y));
  float body = 0.12 + 0.88 * rim; // o centro fica quase transparente: o personagem aparece dentro da aura
  // borda tremulando com o ruído (sem silhueta poligonal lisa)
  float a = (rim * (0.3 + 0.7 * smoothstep(0.3, 0.8, fl)) * 0.6 + flames * 0.75 * body) * fade * uFade * uStrength;
  vec3 c = mix(uColor2, uColor, smoothstep(0.0, 0.8, vUv.y) * 0.7 + rim * 0.3);
  gl_FragColor = vec4(c * (0.6 + flames * 0.6), clamp(a, 0.0, 1.0));
${TAIL}`;
const SHIELD_FRAG = /* glsl */`
uniform vec3 uColor; uniform float uTime; uniform float uFade; uniform float uHex;
varying vec2 vUv; varying float vF;
float hexd(vec2 p){ p = abs(p); return max(dot(p, normalize(vec2(1.0, 1.73))), p.x); }
void main(){
  float rim = pow(1.0 - vF, 2.2);
  vec2 g = vUv * vec2(28.0, 14.0);
  vec2 r = vec2(1.0, 1.73);
  vec2 h = r * 0.5;
  vec2 a1 = mod(g, r) - h, b1 = mod(g - h, r) - h;
  vec2 q = dot(a1, a1) < dot(b1, b1) ? a1 : b1;
  float edge = smoothstep(0.38, 0.5, hexd(q));
  float wave = 0.5 + 0.5 * sin(uTime * 3.0 - vUv.y * 18.0);
  float a = (rim * 0.9 + edge * uHex * (0.25 + 0.35 * wave) + 0.06) * uFade;
  gl_FragColor = vec4(uColor * (0.8 + rim), clamp(a, 0.0, 1.0));
${TAIL}`;
const ZONE_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const ZONE_FRAG = /* glsl */`
uniform vec3 uColor; uniform vec3 uColor2; uniform float uTime; uniform float uFade; uniform float uKind;
varying vec2 vUv;
${NOISE}
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  if (d > 1.0) discard;
  float ang = atan(p.y, p.x);
  float edge = smoothstep(0.82, 0.97, d) * (1.0 - smoothstep(0.97, 1.0, d));
  float base = (1.0 - smoothstep(0.6, 1.0, d));
  float k = uKind, a; vec3 c = uColor;
  if (k < 0.5) { // fogo
    float n = fbm(p * 3.0 + vec2(0.0, -uTime * 1.2));
    a = base * smoothstep(0.35, 0.8, n) * 0.9 + edge * 0.6; c = mix(uColor2, uColor, n);
  } else if (k < 1.5) { // gelo
    float n = fbm(p * 5.0); float cr = smoothstep(0.48, 0.5, abs(fract(n * 6.0) - 0.5));
    a = base * (0.35 + cr * 0.4) + edge * 0.7;
  } else if (k < 2.5) { // vinhas / espinhos
    float n = fbm(vec2(ang * 3.0, d * 6.0 - uTime * 0.2));
    a = base * smoothstep(0.45, 0.75, n) * 0.85 + edge * 0.4; c = mix(uColor * 0.4, uColor, n);
  } else if (k < 3.5) { // escuridão
    float n = fbm(p * 2.5 + uTime * 0.15);
    a = (1.0 - smoothstep(0.4, 1.0, d)) * (0.75 + 0.25 * n); c = uColor * 0.05;
  } else if (k < 4.5) { // hipnose (espiral colorida)
    float s = sin(ang * 3.0 + d * 14.0 - uTime * 3.0);
    a = base * (0.35 + 0.35 * s) + edge * 0.5; c = mix(uColor, uColor2, 0.5 + 0.5 * s);
  } else if (k < 5.5) { // selo sagrado / oculto (anéis girando)
    float s = smoothstep(0.92, 1.0, abs(sin(ang * 5.0 + uTime))) * smoothstep(0.3, 0.9, d);
    a = base * 0.25 + edge * 0.9 + s * 0.5;
  } else if (k < 6.5) { // cura / nanitas
    float s = 0.5 + 0.5 * sin(d * 20.0 - uTime * 4.0);
    a = base * 0.3 * s + edge * 0.6;
  } else if (k < 7.5) { // fumaça (normal)
    float n = fbm(p * 2.0 + vec2(uTime * 0.2, -uTime * 0.1));
    a = (1.0 - smoothstep(0.3, 1.0, d)) * (0.45 + 0.4 * n); c = mix(uColor * 0.6, uColor, n);
  } else { // explosivo / mina (piscando)
    float blink = step(0.5, fract(uTime * 1.5));
    a = (1.0 - smoothstep(0.0, 0.18, d)) * (0.4 + 0.6 * blink) + edge * 0.25 * blink;
  }
  gl_FragColor = vec4(c, clamp(a * uFade, 0.0, 1.0));
${TAIL}`;
// efeitos do VFX do núcleo que as receitas disparam (pré-compilados em warm())
const VFX_USED = ['explosion', 'fire', 'heal', 'lightning', 'smoke', 'sparkles', 'ring', 'portal', 'shield', 'slash', 'frost', 'darkness', 'shockwave', 'pierce', 'acid', 'poison', 'psychic', 'radiant', 'necrotic', 'force', 'thunder', 'muzzle', 'tracer', 'bullet-impact', 'slash-arc', 'scorch-decal', 'blood', 'blood-burst', 'dust-impact', 'metal-sparks', 'stone-debris'];
export const ZONE_KIND = { fire: 0, ice: 1, vines: 2, darkness: 3, hypno: 4, seal: 5, occult: 5, holy: 5, heal: 6, smoke: 7, c4: 8, mine: 8, flare: 0 };

// ------------------------------------------------------------------ motor
let _flashId = 0;
export class ClassFX {
  constructor(app) {
    this.app = app;
    this.root = new THREE.Group();
    this.root.name = 'class-fx';
    Object.assign(this.root.userData, { noAO: true, noDepth: true, noPick: true });
    app.engine.scene.add(this.root);
    this.add = new ParticlePool(6000, true);
    this.norm = new ParticlePool(2000, false);
    this.root.add(this.norm.mesh, this.add.mesh);
    this.time = 0;
    this.tasks = [];
    this.quality = 1;
    const ring = new THREE.RingGeometry(0.86, 1, 64); ring.rotateX(-Math.PI / 2);
    const thin = new THREE.RingGeometry(0.95, 1, 96); thin.rotateX(-Math.PI / 2);
    const disc = new THREE.CircleGeometry(1, 64); disc.rotateX(-Math.PI / 2);
    const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);
    const beam = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true); beam.translate(0, 0.5, 0);
    // chama de aura estilo anime: base larga, cintura no peito, ponta fina acima da cabeça
    const key = [[0.0, -0.02], [0.42, 0.0], [0.6, 0.18], [0.62, 0.42], [0.55, 0.66], [0.4, 0.86], [0.2, 1.02], [0.0, 1.14]].map(([x, y]) => new THREE.Vector2(x, y));
    const prof = new THREE.SplineCurve(key).getPoints(28); // perfil suave (sem quinas)
    const lathe = new THREE.LatheGeometry(prof, 48);
    const cone = new THREE.ConeGeometry(1, 1, 32, 1, true); cone.rotateX(-Math.PI / 2); cone.translate(0, 0, 0.5);
    this.geo = { sphere: new THREE.SphereGeometry(1, 24, 16), ring, thin, disc, flat, plane: new THREE.PlaneGeometry(1, 1), beam, lathe, cone };
    this._v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this._q = new THREE.Quaternion();
    this._free = new Map();
  }

  get camera() { return this.app.engine.camera; }
  get now() { return this.time; }

  // ------------------------------------------------ tarefas
  task(update, dispose) { const k = { t0: this.time, update, dispose }; this.tasks.push(k); return k; }
  after(delay, fn) { const t0 = this.time; this.task(() => { if (this.time - t0 >= delay) { fn(); return false; } return true; }); }

  update(dt) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    for (let i = this.tasks.length - 1; i >= 0; i--) {
      const k = this.tasks[i];
      let alive = false;
      try { alive = k.update(this.time - k.t0, dt, this.time) !== false; } catch (err) { console.warn('[classes fx]', err); }
      if (!alive) { try { k.dispose?.(); } catch { } this.tasks.splice(i, 1); }
    }
    this.add.update(dt, this.time);
    this.norm.update(dt, this.time);
  }

  // ------------------------------------------------ posições dos tokens (ao vivo)
  view(id) { return id ? this.app.scenes?.view?.(id) || null : null; }
  base(id, fallback, out = new THREE.Vector3()) {
    const v = this.view(id);
    if (v?.displayPos) return out.copy(v.displayPos);
    return fallback ? out.fromArray(fallback) : out.set(0, 0, 0);
  }
  height(id, fb = 1.7) { const e = this.view(id)?.e; return e?.size?.[1] || fb; }
  chest(id, fallback, h, out = new THREE.Vector3()) { this.base(id, fallback, out); out.y += (h || this.height(id)) * 0.62; return out; }

  // ------------------------------------------------ partículas
  /** n partículas (já multiplicadas pela densidade P.particles e pela qualidade). */
  burst(P, n, o) {
    const pool = o.pool === 'norm' ? this.norm : this.add;
    const count = Math.max(1, Math.round(n * (P?.particles ?? 1) * this.quality));
    const at = o.at, sp = o.speed || [1, 2], lf = o.life || [0.5, 1], sz = o.size || [0.2, 0.05], al = o.alpha || [1, 0];
    const c0 = o.c0 || P.c1, c1 = o.c1 || c0;
    const axis = o.axis || UP;
    const d = this._v[3];
    for (let i = 0; i < count; i++) {
      const dir = o.dir || 'sphere';
      if (dir === 'disc') { const a = Math.random() * Math.PI * 2; d.set(Math.cos(a), (o.lift || 0) * Math.random(), Math.sin(a)); }
      else if (dir === 'up') { d.set(Math.random() - 0.5, Math.random() * 0.6 + 0.4, Math.random() - 0.5); }
      else if (dir === 'down') { d.set((Math.random() - 0.5) * 0.3, -1, (Math.random() - 0.5) * 0.3); }
      else if (dir === 'cone') {
        d.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar((o.cone ?? 0.35) * Math.random()).add(axis);
      } else if (dir === 'axis') d.copy(axis);
      else { const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u); d.set(s * Math.cos(th), u, s * Math.sin(th)); }
      d.normalize();
      const spd = sp[0] + Math.random() * (sp[1] - sp[0]);
      let x = at.x, y = at.y, z = at.z;
      if (o.spread) {
        const r = o.spread * (o.shell ? 1 : Math.random());
        if (o.spreadDisc) { const a = Math.random() * Math.PI * 2; x += Math.cos(a) * r; z += Math.sin(a) * r; }
        else { const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u); x += s * Math.cos(th) * r; y += u * r; z += s * Math.sin(th) * r; }
      }
      if (o.box) { x += (Math.random() - 0.5) * o.box[0]; y += Math.random() * o.box[1]; z += (Math.random() - 0.5) * o.box[2]; }
      const s0 = sz[0] * (0.7 + Math.random() * 0.6) * (P?.size ?? 1), s1 = sz[1] * (P?.size ?? 1);
      pool.emit(x, y, z, d.x * spd, d.y * spd, d.z * spd, lf[0] + Math.random() * (lf[1] - lf[0]), s0, s1, c0, c1, al[0], al[1],
        { drag: o.drag, grav: o.grav, shape: o.shape ?? 0, stretch: o.stretch, spin: o.spin ? (Math.random() - 0.5) * o.spin : 0, flicker: o.flicker, anchor: o.anchor, sway: o.sway, rot: o.rot });
    }
  }

  /** Relâmpago feito de partículas (sem geometria nova): caminho em zigue-zague de a até b. */
  arc(a, b, color, { jitter = 0.12, width = 0.09, life = 0.14, branches = 1, step = 0.07, core = null } = {}) {
    const len = a.distanceTo(b);
    if (len < 0.01) return;
    const n = Math.max(4, Math.ceil(len * 5));
    const dir = this._v[0].copy(b).sub(a).normalize();
    const side = this._v[1].set(-dir.z, 0, dir.x);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    const up2 = this._v[2].crossVectors(dir, side).normalize();
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, env = Math.sin(t * Math.PI);
      pts.push(new THREE.Vector3().lerpVectors(a, b, t)
        .addScaledVector(side, (Math.random() - 0.5) * 2 * jitter * len * env * 0.5)
        .addScaledVector(up2, (Math.random() - 0.5) * 2 * jitter * len * env * 0.5));
    }
    const c = color, cc = core || hdr(new THREE.Color(1, 1, 1), 4);
    const emitSeg = (p, q, w) => {
      const l = p.distanceTo(q), k = Math.max(1, Math.ceil(l / step));
      for (let j = 0; j < k; j++) {
        const t = j / k;
        const x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t, z = p.z + (q.z - p.z) * t;
        this.add.emit(x, y, z, 0, 0, 0, life, w * 2.6, w * 2.2, c, c, 0.55, 0, { shape: SHAPE.soft });
        this.add.emit(x, y, z, 0, 0, 0, life * 0.8, w, w * 0.8, cc, c, 1, 0, { shape: SHAPE.glow });
      }
    };
    for (let i = 0; i < n; i++) emitSeg(pts[i], pts[i + 1], width);
    for (let k = 0; k < branches; k++) {
      const i0 = 1 + Math.floor(Math.random() * (n - 2));
      const p = pts[i0];
      const q = p.clone().addScaledVector(dir, len * (0.1 + Math.random() * 0.2)).addScaledVector(side, (Math.random() - 0.5) * len * 0.4).addScaledVector(up2, (Math.random() - 0.5) * len * 0.3);
      emitSeg(p, q, width * 0.55);
    }
  }

  // ------------------------------------------------ malhas
  // Materiais vêm de um pool por tipo (reaproveitados entre lançamentos; nunca descartados, então os
  // programas de shader continuam no cache do three e nenhuma magia compila nada em jogo).
  _acquire(key, make) {
    const list = this._free.get(key);
    const m = (list && list.pop()) || make();
    m.userData.poolKey = key;
    return m;
  }
  _release(m) {
    const key = m?.userData?.poolKey;
    if (!key) { m?.dispose?.(); return; }
    let list = this._free.get(key);
    if (!list) this._free.set(key, (list = []));
    if (list.length < 64) list.push(m); else m.dispose();
  }
  _basic(color, { additive = true, map = null, opacity = 1 } = {}) {
    const key = `basic|${additive ? 'a' : 'n'}|${map ? map.uuid : '-'}`;
    const m = this._acquire(key, () => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    m.color.copy(color);
    m.opacity = opacity;
    return m;
  }
  // Referência PRÓPRIA ao material (m.userData.mat): o SSR (qualidade ultra) troca mesh.material durante o
  // passe dele; o código por quadro nunca lê m.material.
  mesh(geo, mat, renderOrder = 12) {
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = renderOrder;
    Object.assign(m.userData, { noPick: true, noAO: true, noDepth: true, mat });
    m.frustumCulled = false;
    this.root.add(m);
    return m;
  }
  remove(m) { if (!m) return; m.removeFromParent(); const mat = m.userData.mat || m.material; if (mat) this._release(mat); }

  orb(color, r = 0.12) { const m = this.mesh(this.geo.sphere, this._basic(color)); m.scale.setScalar(r); return m; }

  _shader(key, frag, vert, uniforms, additive = true, extra = {}) {
    return this._acquire(key, () => new THREE.ShaderMaterial({
      uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, ...extra,
    }));
  }
  beamMaterial(color, core, { scroll = 6, noise = 0.6 } = {}) {
    const m = this._shader('beam', BEAM_FRAG, FRESNEL_VERT, { uColor: { value: new THREE.Color() }, uCore: { value: new THREE.Color() }, uTime: { value: 0 }, uFade: { value: 0 }, uScroll: { value: 6 }, uNoise: { value: 0.6 }, uWobble: { value: 0 } });
    const u = m.uniforms;
    u.uColor.value.copy(color); u.uCore.value.copy(core); u.uTime.value = 0; u.uFade.value = 0; u.uScroll.value = scroll; u.uNoise.value = noise;
    return m;
  }
  /** Orienta uma malha de feixe (cilindro em +Y de 0 a 1) de a até b com espessura w. */
  setBeam(m, a, b, w) {
    const d = this._v[0].copy(b).sub(a);
    const len = Math.max(0.001, d.length());
    m.position.copy(a);
    m.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / len));
    m.scale.set(w, len, w);
  }
  shellMaterial(color, color2, { speed = 2.2, strength = 1, wobble = 0.08 } = {}) {
    const m = this._shader('shell', SHELL_FRAG, FRESNEL_VERT, { uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() }, uTime: { value: 0 }, uFade: { value: 0 }, uSpeed: { value: 2.2 }, uStrength: { value: 1 }, uWobble: { value: 0.08 } });
    const u = m.uniforms;
    u.uColor.value.copy(color); u.uColor2.value.copy(color2); u.uTime.value = 0; u.uFade.value = 0; u.uSpeed.value = speed; u.uStrength.value = strength; u.uWobble.value = wobble;
    return m;
  }
  shieldMaterial(color, hex = 1) {
    const m = this._shader('shield', SHIELD_FRAG, FRESNEL_VERT, { uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uFade: { value: 0 }, uHex: { value: 1 }, uWobble: { value: 0 } });
    const u = m.uniforms;
    u.uColor.value.copy(color); u.uTime.value = 0; u.uFade.value = 0; u.uHex.value = hex;
    return m;
  }
  zoneMaterial(kind, color, color2) {
    const k = typeof kind === 'number' ? kind : (ZONE_KIND[kind] ?? 5);
    const normal = k === 3 || k === 7;
    const m = this._shader(normal ? 'zone-n' : 'zone-a', ZONE_FRAG, ZONE_VERT, { uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() }, uTime: { value: 0 }, uFade: { value: 0 }, uKind: { value: 0 } },
      !normal, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const u = m.uniforms;
    u.uColor.value.copy(color); u.uColor2.value.copy(color2 || color); u.uTime.value = 0; u.uFade.value = 0; u.uKind.value = k;
    return m;
  }
  sigilMesh(kind, color, size) {
    const m = this.mesh(this.geo.flat, this._basic(color, { map: getSigilTexture(kind) }), 9);
    m.scale.set(size * 2, 1, size * 2);
    return m;
  }
  emojiMesh(emoji, size, glowColor) {
    const g = new THREE.Group();
    Object.assign(g.userData, { noPick: true, noAO: true, noDepth: true });
    const tex = getEmojiTexture(emoji);
    const glow = new THREE.Mesh(this.geo.plane, this._basic(glowColor, { map: tex, opacity: 0.9 }));
    glow.scale.setScalar(size * 1.18); glow.renderOrder = 12; glow.frustumCulled = false;
    const body = new THREE.Mesh(this.geo.plane, this._basic(new THREE.Color(1, 1, 1), { map: tex, additive: false, opacity: 0.85 }));
    body.scale.setScalar(size); body.renderOrder = 12; body.position.z = 0.01; body.frustumCulled = false;
    g.add(glow, body);
    this.root.add(g);
    g.userData.mats = [glow.material, body.material];
    return g;
  }
  disposeGroup(g) { if (!g) return; g.removeFromParent(); for (const m of g.userData.mats || []) this._release(m); }
  /** Vira a malha para a câmera (só no eixo Y se yOnly). */
  billboard(o, yOnly = true) {
    const c = this.camera.position;
    if (yOnly) o.rotation.set(0, Math.atan2(c.x - o.position.x, c.z - o.position.z), 0);
    else o.quaternion.copy(this.camera.quaternion);
  }

  // ------------------------------------------------ efeitos prontos (reaproveitados pelas receitas)
  /** Anel no chão que expande e some. */
  ring(pos, color, radius, dur = 0.5, { delay = 0, y = 0.05, thin = false, opacity = 1, from = 0.05 } = {}) {
    const m = this.mesh(thin ? this.geo.thin : this.geo.ring, this._basic(color, { opacity }), 12);
    const mat = m.userData.mat;
    m.position.set(pos.x, pos.y + y + snowLift(pos.x, pos.z, pos.y + y, radius), pos.z); // V9 (1.4c): acima da neve acumulada
    m.visible = false;
    this.task(age => {
      const t = (age - delay) / dur;
      if (t < 0) return true;
      m.visible = true;
      const e = 1 - Math.pow(1 - Math.min(1, t), 3);
      m.scale.setScalar(Math.max(0.01, from * radius + e * radius * (1 - from)));
      mat.opacity = opacity * (1 - Math.min(1, t));
      return t < 1;
    }, () => this.remove(m));
  }
  /** Círculo mágico no chão (gira, aparece e some). */
  sigil(kind, pos, color, size, dur = 1.5, { y = 0.04, spin = 0.8, delay = 0, vertical = null, grow = 0.25 } = {}) {
    const m = this.sigilMesh(kind, color, size);
    m.position.set(pos.x, pos.y + y + (vertical ? 0 : snowLift(pos.x, pos.z, pos.y + y, size)), pos.z); // V9 (1.4c): acima da neve acumulada
    if (vertical) { m.geometry = this.geo.plane; m.lookAt(vertical); }
    m.visible = false;
    const mat = m.userData.mat, base = mat.color.clone();
    this.task(age => {
      const t = age - delay;
      if (t < 0) return true;
      m.visible = true;
      const k = Math.min(1, t / grow);
      const s = size * 2 * (0.4 + 0.6 * (1 - Math.pow(1 - k, 3)));
      if (vertical) m.scale.set(s, s, 1); else m.scale.set(s, 1, s);
      if (vertical) m.rotateZ(spin * 0.016); else m.rotation.y += spin * 0.016;
      const out = 1 - Math.max(0, (t - (dur - 0.4)) / 0.4);
      mat.color.copy(base).multiplyScalar(Math.max(0, Math.min(k, out)));
      return t < dur;
    }, () => this.remove(m));
    return m;
  }
  /** Clarão: usa o pool FIXO de luzes do app.vfx (nenhuma luz nova). */
  flash(pos, color, intensity = 20, distance = 10, duration = 0.4) {
    const v = this.app.vfx;
    if (!v?._flash || !v.effects) return;
    const fx = { id: 'cls' + (++_flashId), type: 'class-flash', components: [], position: pos.clone(), target: null, scale: 1, start: v.time };
    try { v._flash(fx, { color: col(color), intensity, distance, duration, offset: new THREE.Vector3() }); v.effects.set(fx.id, fx); } catch { }
  }
  /** Efeito do VFX do núcleo (explosão, fogo, corte, tiros…). */
  vfx(type, opts) { try { return this.app.vfx?.spawn?.(type, opts); } catch { return 0; } }
  damageFx(dtype, pos, from) { try { this.app.vfx?.spawnDamage?.(dtype, { position: pos.toArray ? pos.toArray() : pos, from: from ? (from.toArray ? from.toArray() : from) : undefined }); } catch { } }
  /** Tremor proporcional à distância entre o efeito e o foco da câmera. */
  shake(pos, amount = 0.3, dur = 0.5, reach = 25) {
    const tgt = this.app.cameras?.target;
    const d = tgt ? Math.hypot(tgt.x - pos.x, tgt.z - pos.z) : 0;
    const k = Math.max(0, 1 - d / reach);
    if (k > 0.05) this.app.cameras?.shake?.(amount * k, dur);
  }
  sound(name, pos, volume = 1, rate = 1) { playClassSound(this.app, name, { position: pos ? (pos.toArray ? pos.toArray() : pos) : null, volume, rate }); }

  /**
   * Pré-compila (app.scenes.warmObject, em paralelo e na variante do alvo HDR) todos os materiais do pacote
   * e os efeitos do VFX do núcleo que as magias usam. Os moldes ficam vivos (fora da cena) para que os
   * programas nunca saiam do cache: lançar uma magia não compila nada, nem em quem só assiste.
   */
  warm() {
    const sc = this.app.scenes;
    const molds = (this._molds ||= new THREE.Group());
    if (!molds.children.length) {
      const c = new THREE.Color(1, 1, 1);
      const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; molds.add(m); };
      const basic = (additive, map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      add(this.geo.sphere, basic(true, null));
      add(this.geo.sphere, basic(false, null));
      add(this.geo.flat, basic(true, getSigilTexture('arcane')));
      add(this.geo.plane, basic(false, getEmojiTexture('🐺')));
      const raw = (frag, vert, uniforms, additive, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, ...extra });
      const U = () => ({ uColor: { value: c }, uColor2: { value: c }, uCore: { value: c }, uTime: { value: 0 }, uFade: { value: 0 }, uScroll: { value: 1 }, uNoise: { value: 0 }, uWobble: { value: 0 }, uSpeed: { value: 1 }, uStrength: { value: 1 }, uHex: { value: 1 }, uKind: { value: 0 } });
      add(this.geo.beam, raw(BEAM_FRAG, FRESNEL_VERT, U(), true));
      add(this.geo.lathe, raw(SHELL_FRAG, FRESNEL_VERT, U(), true));
      add(this.geo.sphere, raw(SHIELD_FRAG, FRESNEL_VERT, U(), true));
      const po = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
      add(this.geo.disc, raw(ZONE_FRAG, ZONE_VERT, U(), true, po));
      add(this.geo.disc, raw(ZONE_FRAG, ZONE_VERT, U(), false, po));
      // efeitos do VFX do núcleo: dispara longe da cena, guarda um clone de cada material e remove
      const v = this.app.vfx;
      if (v?.root && v.spawn) {
        const keep = new Set();
        for (const type of VFX_USED) {
          const before = new Set(v.root.children);
          let id = 0;
          try { id = v.spawn(type, { position: [0, -4000, 0], target: [0, -4000, 3], scale: 1 }); } catch { continue; }
          for (const top of v.root.children.filter(x => !before.has(x))) top.traverse(o => {
            const m = o.material;
            if (!m || Array.isArray(m)) return;
            const key = `${m.type}|${m.vertexShader?.length || 0}|${m.fragmentShader?.length || 0}|${!!o.isInstancedMesh}|${m.blending}|${!!m.map}|${m.side}`;
            if (keep.has(key)) return;
            keep.add(key);
            const d = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, m.clone(), 1) : o.isMesh ? new THREE.Mesh(o.geometry, m.clone()) : null;
            if (d) { d.frustumCulled = false; molds.add(d); }
          });
          if (id) try { v.remove(id); } catch { }
        }
      }
    }
    const probe = () => {
      // depois da compilação em paralelo, os moldes passam 3 quadros DENTRO da cena (minúsculos, no foco da
      // câmera): pega as variantes que só os passes reais criam (SSR em ultra, profundidade, AO)
      const kids = molds.children.slice();
      const at = this.app.cameras?.target || new THREE.Vector3();
      for (const m of kids) { m.userData._s = m.scale.clone(); m.scale.setScalar(0.0005); m.position.copy(at); m.frustumCulled = false; this.root.add(m); }
      let f = 0;
      this.task(() => ++f < 3, () => { for (const m of kids) { molds.add(m); m.scale.copy(m.userData._s); } });
    };
    // variante SEM sombra: em qualidade ultra parte do pipeline desenha os efeitos com shadowMapEnabled = false
    // (chave de programa diferente da que o warmObject gera). Compila as duas em paralelo, sem travar.
    const noShadow = () => {
      const r = this.app.engine.renderer;
      if (!r.compileAsync) return Promise.resolve();
      const rt = (this._warmRT ||= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
      const prevRT = r.getRenderTarget(), prevSh = r.shadowMap.enabled;
      let p;
      try { r.setRenderTarget(rt); r.shadowMap.enabled = false; p = r.compileAsync(molds, this.app.engine.camera, this.app.engine.scene); }
      catch { p = Promise.resolve(); }
      finally { r.setRenderTarget(prevRT); r.shadowMap.enabled = prevSh; }
      return Promise.resolve(p).catch(() => { });
    };
    if (sc?.warmObject) {
      Promise.all([sc.warmObject(molds), sc.warmObject(this.root), noShadow()].map(p => Promise.resolve(p).catch(() => { }))).then(probe);
    } else probe();
  }
}
