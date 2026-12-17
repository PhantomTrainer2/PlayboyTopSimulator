// Efeitos visuais de curta duração (macros, magias, impactos).
// Partículas de "explosão" são analíticas na GPU (idade = uTime - uStart), com malhas
// e materiais reaproveitados em pool. Luzes de flash vêm de um pool fixo de PointLights
// criado no construtor (evita recompilar shaders quando o número de luzes muda).
import * as THREE from 'three';
import { getCloudTexture, PARTICLE_GLSL_COMMON } from './particles.js';
import { snowLift } from './groundCover.js';

// anchor: 'ground' = position é a base (pé do token/chão); 'point' = position é o ponto exato do impacto/cano.
export const VFX_TYPES = [
  { id: 'explosion', label: 'Explosão', anchor: 'ground' },
  { id: 'fire', label: 'Fogo', anchor: 'ground' },
  { id: 'heal', label: 'Cura', anchor: 'ground' },
  { id: 'lightning', label: 'Relâmpago', anchor: 'ground' },
  { id: 'blood', label: 'Sangue', anchor: 'ground' },
  { id: 'smoke', label: 'Fumaça', anchor: 'ground' },
  { id: 'sparkles', label: 'Brilhos', anchor: 'ground' },
  { id: 'projectile', label: 'Projétil', anchor: 'ground' },
  { id: 'ring', label: 'Onda/Anel', anchor: 'ground' },
  { id: 'portal', label: 'Portal', anchor: 'ground' },
  { id: 'poison', label: 'Veneno', anchor: 'ground' },
  { id: 'shield', label: 'Escudo', anchor: 'ground' },
  { id: 'slash', label: 'Corte', anchor: 'ground' },
  { id: 'frost', label: 'Gelo', anchor: 'ground' },
  { id: 'darkness', label: 'Escuridão', anchor: 'ground' },
  { id: 'shockwave', label: 'Onda de choque (contundente)', anchor: 'ground' },
  { id: 'pierce', label: 'Perfuração', anchor: 'point' },
  { id: 'acid', label: 'Ácido', anchor: 'ground' },
  { id: 'psychic', label: 'Psíquico', anchor: 'ground' },
  { id: 'radiant', label: 'Radiante (pilar de luz)', anchor: 'ground' },
  { id: 'necrotic', label: 'Necrótico', anchor: 'ground' },
  { id: 'force', label: 'Força / energia arcana', anchor: 'ground' },
  { id: 'thunder', label: 'Trovão (raio + onda)', anchor: 'ground' },
  { id: 'blood-burst', label: 'Jorro de sangue', anchor: 'ground' },
  { id: 'muzzle', label: 'Clarão de disparo', anchor: 'point' },
  { id: 'tracer', label: 'Rastro de bala', anchor: 'point' },
  { id: 'bullet-impact', label: 'Impacto de bala', anchor: 'point' },
  { id: 'dust-impact', label: 'Impacto com poeira', anchor: 'point' },
  { id: 'wood-splinters', label: 'Lascas de madeira', anchor: 'point' },
  { id: 'stone-debris', label: 'Detritos de pedra', anchor: 'point' },
  { id: 'metal-sparks', label: 'Faíscas de metal', anchor: 'point' },
  { id: 'glass-shatter', label: 'Vidro estilhaçando', anchor: 'point' },
  { id: 'slash-arc', label: 'Arco de golpe', anchor: 'point' },
  { id: 'blood-decal', label: 'Mancha de sangue (chão)', anchor: 'ground' },
  { id: 'scorch-decal', label: 'Marca de queimado (chão)', anchor: 'ground' },
];

/**
 * Tipos de dano → efeitos (inclui elementos de Ordem Paranormal).
 * sound = nome de som sintetizado do AudioEngine (o chamador toca).
 */
export const DAMAGE_TYPES = [
  { id: 'contundente', label: 'Contundente (concussão)', color: '#e8dcc0', vfx: ['shockwave', 'dust-impact'], sound: 'hit' },
  { id: 'cortante', label: 'Cortante', color: '#ff4040', vfx: ['slash', 'blood-burst'], sound: 'hit' },
  { id: 'perfurante', label: 'Perfurante', color: '#ffd9b0', vfx: ['pierce', 'blood'], sound: 'hit' },
  { id: 'fogo', label: 'Fogo', color: '#ff6a1a', vfx: ['fire', 'scorch-decal'], sound: 'whoosh' },
  { id: 'frio', label: 'Frio / gelo', color: '#9fe8ff', vfx: ['frost'], sound: 'glass' },
  { id: 'eletrico', label: 'Elétrico', color: '#9fd0ff', vfx: ['lightning', 'metal-sparks'], sound: 'magic' },
  { id: 'acido', label: 'Ácido', color: '#7dff2e', vfx: ['acid'], sound: 'magic' },
  { id: 'veneno', label: 'Veneno', color: '#6dff2e', vfx: ['poison'], sound: 'magic' },
  { id: 'necrotico', label: 'Necrótico', color: '#7a3dbf', vfx: ['necrotic'], sound: 'magic' },
  { id: 'radiante', label: 'Radiante / sagrado', color: '#ffe27a', vfx: ['radiant'], sound: 'heal' },
  { id: 'psiquico', label: 'Psíquico', color: '#ff6bd8', vfx: ['psychic'], sound: 'magic' },
  { id: 'forca', label: 'Força', color: '#7fb6ff', vfx: ['force'], sound: 'whoosh' },
  { id: 'trovao', label: 'Trovão', color: '#cfe3ff', vfx: ['thunder'], sound: 'thunder' },
  { id: 'energia', label: 'Energia (Ordem)', color: '#b46bff', vfx: ['force', 'sparkles'], sound: 'magic' },
  { id: 'sangue', label: 'Sangue (Ordem)', color: '#c0001a', vfx: ['blood-burst', 'ring'], sound: 'hit' },
  { id: 'morte', label: 'Morte (Ordem)', color: '#9a9a9a', vfx: ['necrotic', 'smoke'], sound: 'magic' },
  { id: 'conhecimento', label: 'Conhecimento (Ordem)', color: '#e8c547', vfx: ['psychic', 'ring'], sound: 'magic' },
  { id: 'medo', label: 'Medo (Ordem)', color: '#dfe6e9', vfx: ['darkness'], sound: 'magic' },
];
// ajustes por efeito quando disparado como dano (curto e pontual)
const DAMAGE_OPTS = { fire: { duration: 0.9 }, darkness: { duration: 1.6, radius: 1.3 }, smoke: { duration: 0.6 }, sparkles: { duration: 0.5 }, ring: { radius: 0.6, duration: 0.6 } };

// efeitos que mantêm a cor própria (sangue, detritos) em vez da cor do tipo de dano
const NO_TINT = new Set(['slash', 'blood', 'blood-burst', 'blood-decal', 'scorch-decal', 'smoke', 'dust-impact', 'metal-sparks', 'stone-debris', 'wood-splinters', 'glass-shatter', 'bullet-impact']);

const MAX_DECALS = 40;
const _warned = new Set();

const BURST_CAP = 256;

// ---------------------------------------------------------------------------
// Shader de partículas de rajada
// ---------------------------------------------------------------------------
const BURST_VERT = /* glsl */`
attribute vec4 aSeed;
attribute vec4 aSeed2;
uniform float uTime, uStart, uEmit, uTrail, uDirMode, uGravity, uDrag, uSpread, uStreak, uScale, uTwinkle;
uniform vec2 uLife, uSpeed, uSize, uAlpha;
uniform vec3 uOrigin, uTarget, uColorA, uColorB, uDir;
varying vec2 vUv;
varying vec4 vColor;
${PARTICLE_GLSL_COMMON}
void main(){
  vUv = position.xy + 0.5;
  float spawn = aSeed2.x * uEmit;
  float age = uTime - uStart - spawn;
  float life = mix(uLife.x, uLife.y, aSeed.w);
  float t = age / life;
  if (age < 0.0 || t > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vColor = vec4(0.0); return; }
  float u = aSeed.x * 2.0 - 1.0;
  float th = aSeed.y * 6.2831853;
  float sq = sqrt(max(0.0, 1.0 - u * u));
  vec3 dir = vec3(sq * cos(th), u, sq * sin(th));                 // 0: esfera
  if (uDirMode > 0.5 && uDirMode < 1.5) dir.y = abs(dir.y);       // 1: hemisfério superior
  else if (uDirMode > 1.5 && uDirMode < 2.5) dir = vec3(cos(th), 0.0, sin(th)); // 2: disco
  else if (uDirMode > 2.5 && uDirMode < 3.5) dir = normalize(uDir + vec3(cos(th), 0.0, sin(th)) * 0.45 * aSeed.z); // 3: cone
  float speed = mix(uSpeed.x, uSpeed.y, aSeed.z);
  float k = max(uDrag, 0.001);
  vec3 origin = mix(uOrigin, uTarget, uTrail * aSeed2.x);
  vec3 off = dir * uSpread * aSeed2.y;
  float dist = speed * (1.0 - exp(-k * age)) / k;
  vec3 p = origin + (off + dir * dist + vec3(0.0, 0.5 * uGravity * age * age, 0.0)) * uScale;
  vec3 vel = dir * speed * exp(-k * age) + vec3(0.0, uGravity * age, 0.0);
  if (uDirMode > 3.5 && uDirMode < 4.5) {          // 4: implosão
    p = origin + dir * uSpread * (1.0 - t) * uScale;
    vel = -dir;
  } else if (uDirMode > 4.5 && uDirMode < 5.5) {   // 5: espiral subindo
    float ang = th + age * (2.0 + aSeed2.z * 3.0);
    float r = uSpread * (0.4 + 0.6 * aSeed2.y);
    p = origin + vec3(cos(ang) * r, speed * age, sin(ang) * r) * uScale;
    vel = vec3(-sin(ang), 0.3, cos(ang));
  }
  float size = mix(uSize.x, uSize.y, t) * uScale * mix(0.7, 1.3, aSeed2.w);
  float alpha = mix(uAlpha.x, uAlpha.y, t) * smoothstep(0.0, 0.06, t);
  if (uTwinkle > 0.5) alpha *= 0.4 + 0.6 * abs(sin(age * 14.0 + aSeed2.z * 50.0));
  vColor = vec4(mix(uColorA, uColorB, t), alpha);
  vec3 world;
  if (uStreak > 0.0) {
    vec3 axis = normalize(vel + vec3(0.0, 1e-5, 0.0));
    vec3 toCam = normalize(cameraPosition - p);
    vec3 side = normalize(cross(axis, toCam) + vec3(1e-5, 0.0, 0.0));
    world = p + side * position.x * size + axis * position.y * max(uStreak * length(vel), size) * uScale;
  } else {
    float rot = aSeed2.z * 6.283 + age * (aSeed2.w - 0.5) * 2.0;
    float c = cos(rot), s = sin(rot);
    vec2 o = mat2(c, s, -s, c) * position.xy * size;
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    world = p + camRight * o.x + camUp * o.y;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const BURST_FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uShape;
varying vec2 vUv;
varying vec4 vColor;
void main(){
  vec4 col = vColor;
  float d = length(vUv - 0.5) * 2.0;
  float a;
  if (uShape < 0.5) { a = 1.0 - smoothstep(0.0, 1.0, d); a *= a; col.rgb *= 0.7 + 2.0 * (1.0 - smoothstep(0.0, 0.35, d)); }
  else if (uShape < 1.5) { a = 1.0 - smoothstep(0.0, 1.0, d); a *= a; }
  else if (uShape < 2.5) { a = texture2D(uMap, vUv).a * 1.5; }
  else { float x = abs(vUv.x - 0.5) * 2.0; a = (1.0 - x * x) * smoothstep(0.0, 0.7, vUv.y); }
  col.a *= a;
  if (col.a < 0.003) discard;
  gl_FragColor = col;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SHAPE = { hot: 0, soft: 1, cloud: 2, streak: 3 };
const DIR = { sphere: 0, up: 1, disc: 2, cone: 3, implode: 4, spiral: 5 };

// ---------------------------------------------------------------------------
// Shaders de malhas especiais
// ---------------------------------------------------------------------------
const FRESNEL_VERT = /* glsl */`
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  vP = position;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const SHIELD_FRAG = /* glsl */`
uniform vec3 uColor; uniform float uTime; uniform float uFade;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5);
  float bands = 0.5 + 0.5 * sin(vP.y * 22.0 - uTime * 6.0);
  vec2 h = vec2(atan(vP.z, vP.x) * 6.0, vP.y * 10.0);
  float hex = smoothstep(0.85, 1.0, max(abs(sin(h.x)), abs(sin(h.y + h.x * 0.5))));
  float a = (f * 0.9 + bands * 0.08 + hex * 0.15) * uFade;
  gl_FragColor = vec4(uColor * (0.6 + f * 2.0), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const DARK_FRAG = /* glsl */`
uniform vec3 uColor; uniform float uTime; uniform float uFade;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){
  float f = abs(dot(normalize(vN), normalize(vV)));
  float n = 0.5 + 0.5 * sin(vP.x * 7.0 + uTime * 1.7) * sin(vP.y * 6.0 - uTime * 1.3) * sin(vP.z * 8.0 + uTime);
  float a = (0.55 + 0.4 * f) * (0.75 + 0.25 * n) * uFade;
  vec3 rim = uColor * pow(1.0 - f, 3.0) * 2.0;
  gl_FragColor = vec4(rim, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const UV_VERT = /* glsl */`
varying vec2 vUv; varying vec3 vP;
void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const PORTAL_FRAG = /* glsl */`
uniform vec3 uColor; uniform float uTime; uniform float uFade;
varying vec2 vUv; varying vec3 vP;
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float spiral = 0.5 + 0.5 * sin(ang * 5.0 + r * 18.0 - uTime * 6.0);
  float edge = smoothstep(0.75, 0.97, r) * (1.0 - smoothstep(0.97, 1.0, r));
  float core = (1.0 - smoothstep(0.0, 0.8, r));
  vec3 col = uColor * (spiral * 1.5 * (1.0 - r) + edge * 5.0) + vec3(0.02, 0.0, 0.05) * core;
  float a = (0.55 * spiral * (1.0 - r * 0.6) + edge + core * 0.6) * uFade;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SLASH_FRAG = /* glsl */`
uniform vec3 uColor; uniform float uProgress; uniform float uArc; uniform float uInner;
varying vec2 vUv; varying vec3 vP;
void main(){
  float ang = atan(vP.y, vP.x);
  if (ang < 0.0) ang += 6.2831853;
  float a01 = ang / uArc;                       // 0 = início do arco, 1 = fim
  float head = uProgress * 1.3;
  float tail = head - 0.55;
  float m = smoothstep(tail, head, a01) * (1.0 - smoothstep(head, head + 0.03, a01));
  float r = length(vP.xy);
  float w = (r - uInner) / (1.0 - uInner);
  float thick = 1.0 - abs(w * 2.0 - 1.0);
  float a = m * pow(max(thick, 0.0), 0.7) * (1.0 - smoothstep(0.85, 1.0, uProgress));
  gl_FragColor = vec4(uColor * (1.0 + 3.0 * m), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const MUZZLE_FRAG = /* glsl */`
uniform vec3 uColor; uniform float uFade;
varying vec2 vUv; varying vec3 vP;
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float ang = atan(p.y, p.x);
  float rays = pow(abs(cos(ang * 3.0)), 10.0) * (1.0 - smoothstep(0.0, 1.0, r));
  float core = 1.0 - smoothstep(0.0, 0.45, r);
  float a = (core + rays) * uFade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor * (1.0 + core * 2.0), min(a, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const BEAM_FRAG = /* glsl */`
uniform vec3 uColor; uniform float uFade; uniform float uTime;
varying vec2 vUv; varying vec3 vP;
void main(){
  float h = 1.0 - vUv.y;
  float a = (h * (0.5 + 0.5 * sin(vUv.x * 40.0 + uTime * 8.0)) * 0.6 + h * 0.4) * uFade;
  gl_FragColor = vec4(uColor * (1.0 + 2.0 * h), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const DECAL_FRAG = /* glsl */`
uniform vec3 uColor; uniform float uFade; uniform float uSeed; uniform float uKind;
varying vec2 vUv; varying vec3 vP;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * vn(p); p = p * 2.1 + vec2(3.1, 1.7); a *= 0.5; } return v; }
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float n = fbm(p * 2.5 + uSeed);
  float blob = 1.0 - smoothstep(0.42, 0.62, r + (n - 0.5) * 0.7);
  float drops = 0.0;
  for (int i = 0; i < 7; i++) {
    vec2 c = vec2(h21(vec2(uSeed, float(i))), h21(vec2(float(i), uSeed + 3.0))) * 1.6 - 0.8;
    float rr = 0.04 + 0.07 * h21(vec2(uSeed + float(i), 9.0));
    drops = max(drops, 1.0 - smoothstep(rr * 0.7, rr, length(p - c)));
  }
  float m = max(blob, drops * (uKind < 0.5 ? 1.0 : 0.3));
  vec3 col = uColor * (0.55 + 0.45 * n);
  if (uKind > 0.5) col = mix(uColor * 1.6, uColor * 0.3, 1.0 - smoothstep(0.0, 0.6, r));
  float a = m * uFade * 0.92;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------------------
function toColor(c, fallback) {
  const col = new THREE.Color(fallback);
  if (c === undefined || c === null || c === '') return col;
  if (Array.isArray(c)) col.setRGB(c[0], c[1], c[2]);
  else if (c && c.isColor) col.copy(c);
  else col.set(c);
  return col;
}
const v3 = (a, fb = [0, 0, 0]) => new THREE.Vector3().fromArray(Array.isArray(a) ? a : fb);
const hdr = (col, k) => col.clone().multiplyScalar(k);

// guerra (item 45): materiais do rastro de tiro por cor (hex), criados uma vez. Mesmo programa para todas as cores
// (MeshBasic aditivo), então o custo de uma cor nova é só o material; o rastro nunca muda a opacidade daqui.
const _tracerMats = new Map();
function tracerMats(c) {
  const key = c.getHexString();
  let m = _tracerMats.get(key);
  if (!m) {
    m = {
      coreMat: new THREE.MeshBasicMaterial({ color: hdr(c, 12), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      glowMat: new THREE.MeshBasicMaterial({ color: hdr(c, 1.5), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
    };
    _tracerMats.set(key, m);
  }
  return m;
}

let _nextId = 1;

/**
 * Sistema de VFX.
 *  const vfx = new VFXSystem(scene, { lights: 3 });
 *  vfx.spawn('explosion', { position:[0,0,0], color:'#ff8800', scale:1 });
 *  vfx.update(dt, camera)  // a cada frame
 */
export class VFXSystem {
  constructor(scene, { lights = 3 } = {}) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'vfx';
    this.root.userData.noPick = true;
    scene.add(this.root);
    this.time = 0;
    this.effects = new Map();

    // Atributos compartilhados das rajadas
    const quad = new THREE.PlaneGeometry(1, 1);
    this._quadIndex = quad.index;
    this._quadPos = quad.getAttribute('position');
    const s1 = new Float32Array(BURST_CAP * 4), s2 = new Float32Array(BURST_CAP * 4);
    for (let i = 0; i < s1.length; i++) { s1[i] = Math.random(); s2[i] = Math.random(); }
    this._seed1 = new THREE.InstancedBufferAttribute(s1, 4);
    this._seed2 = new THREE.InstancedBufferAttribute(s2, 4);
    this._burstPool = []; // malhas livres
    this._activeBursts = new Set();

    // Geometrias compartilhadas
    this._ringGeo = new THREE.RingGeometry(0.86, 1, 64);
    this._ringGeo.rotateX(-Math.PI / 2);
    this._sphereGeo = new THREE.SphereGeometry(1, 40, 24);
    this._discGeo = new THREE.CircleGeometry(1, 48);
    this._planeGeo = new THREE.PlaneGeometry(1, 1);
    this._decalGeo = new THREE.PlaneGeometry(2, 2);
    this._decalGeo.rotateX(-Math.PI / 2);
    this._beamGeo = new THREE.CylinderGeometry(0.6, 0.9, 7, 32, 1, true);
    this._beamGeo.translate(0, 3.5, 0);
    this._cylGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    this._decals = [];

    // Pool fixo de luzes
    this._lights = [];
    for (let i = 0; i < lights; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      l.castShadow = false;
      l.userData.busyUntil = -1;
      // fora do grupo de efeitos: passes especiais (AO, profundidade) escondem o grupo e o nº de
      // luzes mudaria entre passes → todos os materiais trocariam de programa a cada quadro
      scene.add(l);
      this._lights.push(l);
    }
  }

  // ------------------------------------------------------------- partículas
  _acquireBurst(additive) {
    let mesh = this._burstPool.find(m => m.userData.additive === additive);
    if (mesh) this._burstPool.splice(this._burstPool.indexOf(mesh), 1);
    else {
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = this._quadIndex;
      geo.setAttribute('position', this._quadPos);
      geo.setAttribute('aSeed', this._seed1);
      geo.setAttribute('aSeed2', this._seed2);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 }, uStart: { value: 0 }, uEmit: { value: 0 }, uTrail: { value: 0 },
          uDirMode: { value: 0 }, uGravity: { value: 0 }, uDrag: { value: 0 }, uSpread: { value: 0 },
          uStreak: { value: 0 }, uScale: { value: 1 }, uTwinkle: { value: 0 },
          uLife: { value: new THREE.Vector2(1, 1) }, uSpeed: { value: new THREE.Vector2(1, 2) },
          uSize: { value: new THREE.Vector2(0.1, 0.1) }, uAlpha: { value: new THREE.Vector2(1, 0) },
          uOrigin: { value: new THREE.Vector3() }, uTarget: { value: new THREE.Vector3() },
          uColorA: { value: new THREE.Color() }, uColorB: { value: new THREE.Color() },
          uDir: { value: new THREE.Vector3(0, 1, 0) },
          uMap: { value: getCloudTexture() }, uShape: { value: 0 },
        },
        vertexShader: BURST_VERT,
        fragmentShader: BURST_FRAG,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        side: THREE.DoubleSide,
      });
      mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = additive ? 12 : 11;
      mesh.userData.additive = additive;
      mesh.userData.noPick = true;
      mesh.matrixAutoUpdate = false;
    }
    this.root.add(mesh);
    this._activeBursts.add(mesh);
    return mesh;
  }

  _releaseBurst(mesh) {
    mesh.removeFromParent();
    this._activeBursts.delete(mesh);
    this._burstPool.push(mesh);
  }

  /** Cria uma rajada de partículas analítica. Retorna componente. */
  _burst(fx, o) {
    const mesh = this._acquireBurst(o.blend !== 'normal');
    const u = mesh.material.uniforms;
    const start = this.time + (o.delay || 0);
    u.uStart.value = start;
    u.uEmit.value = o.emit || 0;
    u.uTrail.value = o.trail ? 1 : 0;
    u.uDirMode.value = DIR[o.dir || 'sphere'];
    u.uGravity.value = o.gravity || 0;
    u.uDrag.value = o.drag || 0;
    u.uSpread.value = o.spread || 0;
    u.uStreak.value = o.streak || 0;
    u.uScale.value = fx.scale;
    u.uTwinkle.value = o.twinkle ? 1 : 0;
    u.uLife.value.set(...(o.life || [0.6, 1]));
    u.uSpeed.value.set(...(o.speed || [1, 2]));
    u.uSize.value.set(...(o.size || [0.1, 0.1]));
    u.uAlpha.value.set(...(o.alpha || [1, 0]));
    u.uOrigin.value.copy(o.origin || fx.position);
    u.uTarget.value.copy(o.target || fx.target || fx.position);
    u.uColorA.value.copy(o.colorA);
    u.uColorB.value.copy(o.colorB || o.colorA);
    u.uDir.value.copy(o.direction || new THREE.Vector3(0, 1, 0)).normalize();
    u.uShape.value = SHAPE[o.shape || 'hot'];
    mesh.geometry.instanceCount = Math.min(BURST_CAP, Math.max(1, Math.round(o.count || 40)));
    const end = start + (o.emit || 0) + (o.life ? o.life[1] : 1) + 0.05;
    const comp = {
      update: () => { u.uTime.value = this.time; },
      done: () => this.time > end,
      dispose: () => this._releaseBurst(mesh),
    };
    fx.components.push(comp);
    return comp;
  }

  // ------------------------------------------------------------- luzes
  _flash(fx, { color, intensity = 20, distance = 10, duration = 0.4, flicker = 0, delay = 0, offset }) {
    const now = this.time;
    let light = this._lights.find(l => l.userData.busyUntil < now);
    if (!light) light = this._lights.reduce((a, b) => (a.userData.busyUntil < b.userData.busyUntil ? a : b), this._lights[0]);
    if (!light) return;
    const start = now + delay, end = start + duration;
    light.userData.busyUntil = end;
    light.color.copy(color);
    light.distance = distance * fx.scale;
    light.position.copy(fx.position).add(offset || new THREE.Vector3(0, 0.8 * fx.scale, 0));
    const comp = {
      update: () => {
        const t = (this.time - start) / duration;
        if (t < 0 || t > 1) { light.intensity = 0; return; }
        let k = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
        if (flicker) k *= 1 - flicker * Math.random();
        light.intensity = intensity * k * k;
      },
      done: () => this.time > end,
      dispose: () => { if (light.userData.busyUntil <= end) light.intensity = 0; },
    };
    fx.components.push(comp);
  }

  // ------------------------------------------------------------- anéis
  _ring(fx, { color, radius = 3, duration = 0.5, delay = 0, y = 0.05, opacity = 1 }) {
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity,
      forceSinglePass: true, // V9 (1.2a): mesmo programa do aquecedor 'vfx-anel' (app.js); em 2 passes nascia a variante BackSide no 1º disparo
    });
    const mesh = new THREE.Mesh(this._ringGeo, mat);
    mesh.position.copy(fx.position).add(new THREE.Vector3(0, y, 0));
    mesh.position.y += snowLift(mesh.position.x, mesh.position.z, mesh.position.y, radius * fx.scale); // V9 (1.4c): acima da neve acumulada
    mesh.renderOrder = 12;
    mesh.visible = false;
    mesh.userData.noPick = true;
    this.root.add(mesh);
    const start = this.time + delay;
    const comp = {
      update: () => {
        const t = (this.time - start) / duration;
        mesh.visible = t >= 0 && t <= 1;
        if (!mesh.visible) return;
        const e = 1 - Math.pow(1 - t, 3);
        mesh.scale.setScalar(Math.max(0.01, e * radius * fx.scale));
        mat.opacity = opacity * (1 - t);
      },
      done: () => this.time > start + duration,
      dispose: () => { mesh.removeFromParent(); mat.dispose(); },
    };
    fx.components.push(comp);
  }

  // ------------------------------------------------------------- relâmpago
  _bolt(fx, { from, to, color, duration = 0.45, width = 0.035 }) {
    const group = new THREE.Group();
    group.userData.noPick = true;
    this.root.add(group);
    const coreMat = new THREE.MeshBasicMaterial({ color: hdr(color, 8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const glowMat = new THREE.MeshBasicMaterial({ color: hdr(color, 1.5), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    let geos = [];
    let lastRegen = -1;
    const regen = () => {
      for (const g of geos) g.dispose();
      geos = [];
      group.clear();
      const paths = [jaggedPath(from, to, 18, 0.12)];
      // Galhos
      const nb = 1 + Math.floor(Math.random() * 2);
      for (let b = 0; b < nb; b++) {
        const base = paths[0][4 + Math.floor(Math.random() * 10)];
        const dir = to.clone().sub(from).normalize();
        const side = new THREE.Vector3(Math.random() - 0.5, -Math.random() * 0.5, Math.random() - 0.5).normalize();
        const end = base.clone().add(dir.multiplyScalar(from.distanceTo(to) * 0.25)).add(side.multiplyScalar(from.distanceTo(to) * 0.2));
        paths.push(jaggedPath(base, end, 8, 0.1));
      }
      paths.forEach((pts, i) => {
        const curve = new THREE.CatmullRomCurve3(pts);
        const segs = pts.length * 2;
        const w = (i === 0 ? width : width * 0.6) * fx.scale;
        const core = new THREE.TubeGeometry(curve, segs, w, 5, false);
        const glow = new THREE.TubeGeometry(curve, segs, w * 5, 6, false);
        geos.push(core, glow);
        const m1 = new THREE.Mesh(core, coreMat), m2 = new THREE.Mesh(glow, glowMat);
        m1.renderOrder = m2.renderOrder = 12;
        group.add(m1, m2);
      });
    };
    const start = this.time;
    const comp = {
      update: () => {
        const t = (this.time - start) / duration;
        if (this.time - lastRegen > 0.06) { regen(); lastRegen = this.time; }
        const vis = t < 1 && (t < 0.3 || Math.random() > 0.35);
        group.visible = vis;
        coreMat.opacity = 1 - t * 0.5;
        glowMat.opacity = 0.35 * (1 - t);
      },
      done: () => this.time > start + duration,
      dispose: () => { for (const g of geos) g.dispose(); group.removeFromParent(); coreMat.dispose(); glowMat.dispose(); },
    };
    fx.components.push(comp);
  }

  // ------------------------------------------------------------- malhas shader
  _shaderMesh(fx, { geometry, ownGeometry = false, frag, vert = FRESNEL_VERT, color, duration, fadeIn = 0.15, fadeOut = 0.3, scale = 1, blending = THREE.AdditiveBlending, offset, billboard = false, side = THREE.FrontSide, extraUniforms = {}, onUpdate }) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: color }, uTime: { value: 0 }, uFade: { value: 0 }, ...extraUniforms },
      vertexShader: vert, fragmentShader: frag,
      transparent: true, depthWrite: false, blending, side,
    });
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.copy(fx.position).add(offset || new THREE.Vector3());
    mesh.renderOrder = 12;
    mesh.userData.noPick = true;
    this.root.add(mesh);
    const start = this.time;
    const comp = {
      update: (camera) => {
        const t = (this.time - start) / duration;
        const fin = Math.min(1, t * duration / fadeIn);
        const fout = 1 - Math.max(0, (t - (1 - fadeOut)) / fadeOut);
        mat.uniforms.uTime.value = this.time - start;
        mat.uniforms.uFade.value = Math.max(0, Math.min(fin, fout));
        const ease = 1 - Math.pow(1 - Math.min(1, fin), 3);
        mesh.scale.setScalar(Math.max(0.001, scale * fx.scale * (0.3 + 0.7 * ease)));
        if (billboard && camera) {
          const look = camera.position.clone();
          if (billboard === 'y') look.y = mesh.position.y;
          mesh.lookAt(look);
        }
        if (onUpdate) onUpdate(mesh, t, camera);
      },
      done: () => this.time > start + duration,
      dispose: () => { mesh.removeFromParent(); mat.dispose(); if (ownGeometry) geometry.dispose(); },
    };
    fx.components.push(comp);
    return mesh;
  }

  // ------------------------------------------------------------- decalques no chão
  _decal(fx, { kind = 0, color, radius = 0.6, duration = 60, at }) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: color }, uFade: { value: 0 }, uSeed: { value: Math.random() * 100 }, uKind: { value: kind } },
      vertexShader: UV_VERT, fragmentShader: DECAL_FRAG,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(this._decalGeo, mat);
    const p = at || fx.position;
    mesh.position.set(p.x, p.y + 0.015 + snowLift(p.x, p.z, p.y, radius * fx.scale), p.z); // V9 (1.4c): acima da neve acumulada
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.renderOrder = 3;
    mesh.userData.noPick = true;
    mesh.userData.noAO = true;
    this.root.add(mesh);
    const start = this.time;
    const r = radius * fx.scale;
    const entry = { forceDone: false };
    let liftT = 0;
    const comp = {
      update: () => {
        const age = this.time - start;
        const grow = Math.min(1, age / 0.15);
        mesh.scale.setScalar(r * (0.6 + 0.4 * grow));
        // V9 (1.4c): o decal dura até 60 s e a neve acumula/derrete nesse tempo: reconfere a altura a cada ~0,5 s
        if (age - liftT > 0.5) { liftT = age; mesh.position.y = p.y + 0.015 + snowLift(p.x, p.z, p.y, r); }
        const fadeOut = 1 - Math.max(0, Math.min(1, (age - (duration - 8)) / 8));
        mat.uniforms.uFade.value = Math.min(grow, fadeOut);
      },
      done: () => entry.forceDone || this.time - start > duration,
      dispose: () => {
        mesh.removeFromParent(); mat.dispose();
        const i = this._decals.indexOf(entry);
        if (i >= 0) this._decals.splice(i, 1);
      },
    };
    this._decals.push(entry);
    while (this._decals.length > MAX_DECALS) this._decals.shift().forceDone = true;
    fx.components.push(comp);
  }

  /**
   * Efeito de dano por tipo (ver DAMAGE_TYPES).
   * @param {string} typeId ex.: 'cortante', 'fogo', 'sangue'
   * @param {{position:number[], from?:number[], scale?:number, color?:any}} opts
   *   position = base do alvo (chão); from = posição do atacante (para cortes, perfuração e raios)
   * @returns {number[]} ids
   */
  spawnDamage(typeId, opts = {}) {
    const t = DAMAGE_TYPES.find(d => d.id === typeId);
    if (!t) {
      if (!_warned.has('dmg:' + typeId)) { _warned.add('dmg:' + typeId); console.warn('[vfx] tipo de dano desconhecido:', typeId); }
      return [];
    }
    const pos = opts.position || [0, 0, 0];
    const scale = opts.scale ?? 1;
    const chest = [pos[0], pos[1] + 1.0 * scale, pos[2]];
    const ids = [];
    for (const v of t.vfx) {
      const extra = DAMAGE_OPTS[v] || {};
      const color = opts.color ?? (NO_TINT.has(v) ? undefined : t.color);
      if (v === 'slash') ids.push(this.spawn('slash', { position: opts.from || pos, target: pos, color, scale }));
      else if (v === 'pierce') {
        let target = null;
        if (opts.from) { const f = opts.from; const d = [chest[0] - f[0], 0, chest[2] - f[2]]; target = [chest[0] + d[0], chest[1], chest[2] + d[2]]; }
        ids.push(this.spawn('pierce', { position: chest, target, color, scale }));
      } else if (v === 'lightning') ids.push(this.spawn('lightning', opts.from ? { position: opts.from, target: pos, color, scale } : { position: pos, color, scale }));
      else if (['dust-impact', 'metal-sparks', 'wood-splinters', 'stone-debris', 'glass-shatter', 'bullet-impact'].includes(v)) ids.push(this.spawn(v, { position: chest, scale }));
      else ids.push(this.spawn(v, { position: pos, color, scale, ...extra }));
    }
    return ids;
  }

  // ------------------------------------------------------------- API
  /**
   * Dispara um efeito.
   * @param {string} type um dos VFX_TYPES
   * @param {{position:number[], target?:number[], color?:any, duration?:number, scale?:number}} opts
   * @returns {number} id
   */
  spawn(type, opts = {}) {
    const id = _nextId++;
    const fx = {
      id, type, components: [],
      position: v3(opts.position),
      target: opts.target ? v3(opts.target) : null,
      scale: opts.scale ?? 1,
      start: this.time,
    };
    const recipe = RECIPES[type];
    if (!recipe) {
      if (!_warned.has(type)) { _warned.add(type); console.warn('[vfx] tipo desconhecido:', type); }
      return 0;
    }
    recipe.call(this, fx, opts);
    this.effects.set(id, fx);
    return id;
  }

  /** Remove um efeito antes do fim. */
  remove(id) {
    const fx = this.effects.get(id);
    if (!fx) return;
    for (const c of fx.components) c.dispose();
    this.effects.delete(id);
  }

  update(dt, camera) {
    this.time += Math.min(dt, 0.1);
    for (const fx of this.effects.values()) {
      let alive = false;
      for (const c of fx.components) {
        if (c.dead) continue;
        c.update(camera);
        if (c.done()) { c.dispose(); c.dead = true; } else alive = true;
      }
      if (fx.pending) {
        alive = true;
        for (let i = fx.pending.length - 1; i >= 0; i--) {
          const p = fx.pending[i];
          if (this.time >= p.at) { fx.pending.splice(i, 1); p.fn(); alive = true; }
        }
        if (!fx.pending.length) fx.pending = null;
      }
      if (!alive) this.effects.delete(fx.id);
    }
  }

  clear() {
    for (const id of [...this.effects.keys()]) this.remove(id);
    for (const l of this._lights) l.intensity = 0;
  }

  dispose() {
    this.clear();
    for (const m of this._burstPool) { m.material.dispose(); m.geometry.dispose(); }
    this._burstPool = [];
    this._ringGeo.dispose(); this._sphereGeo.dispose(); this._discGeo.dispose();
    this._planeGeo.dispose(); this._decalGeo.dispose(); this._beamGeo.dispose(); this._cylGeo.dispose();
    for (const l of this._lights) l.removeFromParent();
    this.root.removeFromParent();
  }
}

// Caminho em zigue-zague para relâmpagos.
function jaggedPath(from, to, n, amp) {
  const pts = [];
  const len = from.distanceTo(to);
  const dir = to.clone().sub(from).normalize();
  const a = new THREE.Vector3(1, 0, 0);
  if (Math.abs(dir.dot(a)) > 0.9) a.set(0, 0, 1);
  const p1 = new THREE.Vector3().crossVectors(dir, a).normalize();
  const p2 = new THREE.Vector3().crossVectors(dir, p1).normalize();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = from.clone().lerp(to, t);
    if (i > 0 && i < n) {
      const env = Math.sin(t * Math.PI);
      p.addScaledVector(p1, (Math.random() - 0.5) * 2 * amp * len * env * 0.5);
      p.addScaledVector(p2, (Math.random() - 0.5) * 2 * amp * len * env * 0.5);
    }
    pts.push(p);
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Receitas (this = VFXSystem)
// ---------------------------------------------------------------------------
const UP = new THREE.Vector3(0, 1, 0);
const RECIPES = {
  explosion(fx, o) {
    const c = toColor(o.color, '#ff7a1a');
    this._flash(fx, { color: c, intensity: 60, distance: 14, duration: 0.6 });
    this._burst(fx, { count: 90, dir: 'sphere', speed: [1.5, 4.5], drag: 3, size: [0.6, 1.8], life: [0.5, 1.0], colorA: hdr(new THREE.Color(1, 0.8, 0.5), 6), colorB: hdr(c, 0.4), alpha: [1, 0], shape: 'cloud', spread: 0.3 });
    this._burst(fx, { count: 70, dir: 'up', speed: [4, 10], gravity: -9.8, drag: 0.5, size: [0.05, 0.03], life: [0.6, 1.3], colorA: hdr(new THREE.Color(1, 0.75, 0.3), 10), colorB: hdr(c, 3), streak: 0.04, shape: 'streak' });
    this._burst(fx, { blend: 'normal', count: 36, dir: 'up', speed: [0.5, 1.5], drag: 1, gravity: 0.6, size: [0.8, 2.8], life: [1.6, 2.6], colorA: new THREE.Color(0.18, 0.17, 0.17), colorB: new THREE.Color(0.35, 0.35, 0.36), alpha: [0.55, 0], shape: 'cloud', delay: 0.12, spread: 0.5 });
    this._ring(fx, { color: hdr(c, 3), radius: 4, duration: 0.45 });
  },

  fire(fx, o) {
    const c = toColor(o.color, '#ff5a10');
    const dur = o.duration ?? 2;
    this._flash(fx, { color: c, intensity: 18, distance: 9, duration: dur + 0.6, flicker: 0.35 });
    this._burst(fx, { count: 160, dir: 'cone', direction: UP, speed: [0.8, 1.8], drag: 0.6, gravity: 1.2, size: [0.55, 0.12], life: [0.45, 0.9], emit: dur, colorA: hdr(new THREE.Color(1, 0.85, 0.5), 5), colorB: hdr(c, 0.6), shape: 'cloud', spread: 0.35 });
    this._burst(fx, { count: 40, dir: 'up', speed: [1, 2.5], gravity: 0.5, size: [0.04, 0.02], life: [0.8, 1.6], emit: dur, colorA: hdr(c, 8), colorB: hdr(c, 2), twinkle: true, spread: 0.4 });
    this._burst(fx, { blend: 'normal', count: 30, dir: 'cone', direction: UP, speed: [0.6, 1.2], drag: 0.3, gravity: 0.3, size: [0.6, 1.8], life: [1.5, 2.2], emit: dur, delay: 0.3, colorA: new THREE.Color(0.2, 0.19, 0.19), colorB: new THREE.Color(0.4, 0.4, 0.42), alpha: [0.4, 0], shape: 'cloud', spread: 0.3 });
  },

  heal(fx, o) {
    const c = toColor(o.color, '#45ff7a');
    this._flash(fx, { color: c, intensity: 8, distance: 6, duration: 1.4 });
    this._burst(fx, { count: 90, dir: 'spiral', speed: [0.6, 1.4], spread: 0.7, size: [0.08, 0.03], life: [1.0, 1.6], emit: 1.0, colorA: hdr(c, 5), colorB: hdr(c, 1.5), twinkle: true });
    this._burst(fx, { count: 30, dir: 'up', speed: [0.3, 0.9], spread: 0.6, size: [0.25, 0.05], life: [0.8, 1.4], emit: 0.8, colorA: hdr(new THREE.Color(1, 1, 0.8), 3), colorB: hdr(c, 1), shape: 'soft' });
    this._ring(fx, { color: hdr(c, 2.5), radius: 1.6, duration: 0.8 });
    this._ring(fx, { color: hdr(c, 2), radius: 1.2, duration: 0.8, delay: 0.25 });
  },

  lightning(fx, o) {
    const c = toColor(o.color, '#9fd0ff');
    const to = fx.target ? fx.target.clone() : fx.position.clone();
    const from = fx.target ? fx.position.clone().add(new THREE.Vector3(0, 1, 0)) : fx.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 14, (Math.random() - 0.5) * 3));
    const impact = to.clone();
    this._bolt(fx, { from, to, color: c, duration: o.duration ?? 0.45 });
    this._flash(fx, { color: c, intensity: 80, distance: 18, duration: 0.45, flicker: 0.8, offset: impact.clone().sub(fx.position).add(new THREE.Vector3(0, 1, 0)) });
    this._burst(fx, { origin: impact, count: 50, dir: 'up', speed: [3, 7], gravity: -9.8, size: [0.04, 0.02], life: [0.4, 0.9], colorA: hdr(new THREE.Color(1, 1, 1), 10), colorB: hdr(c, 4), streak: 0.03, shape: 'streak' });
    this._ring(fx, { color: hdr(c, 3), radius: 2.5, duration: 0.35, y: impact.y - fx.position.y + 0.05 });
  },

  blood(fx, o) {
    const c = toColor(o.color, '#7a0008');
    const at = fx.position.clone().add(new THREE.Vector3(0, 1.0 * fx.scale, 0));
    this._burst(fx, { blend: 'normal', origin: at, count: 70, dir: 'sphere', speed: [1.5, 4], gravity: -9.8, size: [0.06, 0.04], life: [0.5, 1.0], colorA: hdr(c, 1.2), colorB: hdr(c, 0.5), alpha: [1, 0.6], streak: 0.03, shape: 'streak' });
    this._burst(fx, { blend: 'normal', origin: at, count: 20, dir: 'sphere', speed: [0.3, 0.8], drag: 2, size: [0.2, 0.7], life: [0.5, 0.9], colorA: hdr(c, 0.9), colorB: hdr(c, 0.4), alpha: [0.6, 0], shape: 'cloud' });
  },

  smoke(fx, o) {
    const c = toColor(o.color, '#5f5f66');
    const dur = o.duration ?? 1.2;
    this._burst(fx, { blend: 'normal', count: 60, dir: 'up', speed: [0.4, 1.4], drag: 0.8, gravity: 0.4, size: [0.8, 3.2], life: [1.8, 3.0], emit: dur, colorA: hdr(c, 0.6), colorB: c, alpha: [0.6, 0], shape: 'cloud', spread: 0.8 });
  },

  sparkles(fx, o) {
    const c = toColor(o.color, '#ffd76a');
    const at = fx.position.clone().add(new THREE.Vector3(0, 1 * fx.scale, 0));
    this._burst(fx, { origin: at, count: 80, dir: 'sphere', speed: [0.2, 0.8], drag: 1, size: [0.08, 0.02], life: [1.0, 1.6], emit: o.duration ?? 0.6, colorA: hdr(c, 6), colorB: hdr(c, 2), twinkle: true, spread: 0.9 });
  },

  projectile(fx, o) {
    const c = toColor(o.color, '#b46bff');
    const start = fx.position.clone().add(new THREE.Vector3(0, 1.2 * fx.scale, 0));
    const end = fx.target ? fx.target.clone().add(new THREE.Vector3(0, 1.0 * fx.scale, 0)) : start.clone();
    const dist = start.distanceTo(end);
    const travel = o.duration ?? Math.max(0.25, dist / 14);
    // Orbe
    const orbMat = new THREE.MeshBasicMaterial({ color: hdr(c, 6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const orb = new THREE.Mesh(this._sphereGeo, orbMat);
    orb.scale.setScalar(0.12 * fx.scale);
    orb.renderOrder = 12;
    orb.userData.noPick = true;
    this.root.add(orb);
    const t0 = this.time;
    fx.components.push({
      update: () => {
        const t = Math.min(1, (this.time - t0) / travel);
        orb.position.copy(start).lerp(end, t);
        orb.position.y += Math.sin(t * Math.PI) * dist * 0.08;
      },
      done: () => this.time > t0 + travel,
      dispose: () => { orb.removeFromParent(); orbMat.dispose(); },
    });
    this._burst(fx, { origin: start, target: end, trail: true, emit: travel, count: 120, dir: 'sphere', speed: [0.1, 0.5], drag: 2, size: [0.18, 0.02], life: [0.3, 0.6], colorA: hdr(c, 5), colorB: hdr(c, 1) });
    // Impacto
    fx.pending = [{
      at: this.time + travel,
      fn: () => {
        const sub = { ...fx, position: end.clone(), target: null };
        sub.components = fx.components;
        this._flash(sub, { color: c, intensity: 30, distance: 10, duration: 0.4, offset: new THREE.Vector3() });
        this._burst(sub, { origin: end, count: 70, dir: 'sphere', speed: [1.5, 5], drag: 2.5, size: [0.12, 0.02], life: [0.3, 0.7], colorA: hdr(new THREE.Color(1, 1, 1), 6), colorB: hdr(c, 3) });
        this._burst(sub, { origin: end, count: 20, dir: 'sphere', speed: [0.5, 1.5], drag: 3, size: [0.5, 1.4], life: [0.3, 0.5], colorA: hdr(c, 3), colorB: hdr(c, 0.3), shape: 'cloud' });
      },
    }];
  },

  ring(fx, o) {
    const c = toColor(o.color, '#7fd4ff');
    const r = 3 * (o.radius ?? 1);
    const d = o.duration ?? 0.9;
    this._ring(fx, { color: hdr(c, 3), radius: r, duration: d });
    this._ring(fx, { color: hdr(c, 2), radius: r * 0.8, duration: d, delay: 0.15 });
    this._ring(fx, { color: hdr(c, 1.5), radius: r * 0.6, duration: d, delay: 0.3 });
    this._burst(fx, { count: 60, dir: 'disc', speed: [2, 4], drag: 2.5, size: [0.06, 0.02], life: [0.5, 0.9], colorA: hdr(c, 5), colorB: hdr(c, 1.5), spread: 0.2, origin: fx.position.clone().add(new THREE.Vector3(0, 0.1, 0)) });
  },

  portal(fx, o) {
    const c = toColor(o.color, '#8a3dff');
    const dur = o.duration ?? 3;
    const h = 1.3 * fx.scale;
    this._shaderMesh(fx, {
      geometry: this._discGeo, vert: UV_VERT, frag: PORTAL_FRAG, color: hdr(c, 1.5), duration: dur,
      fadeIn: 0.35, fadeOut: 0.25, scale: 1.2, offset: new THREE.Vector3(0, h, 0), billboard: 'y', side: THREE.DoubleSide,
    });
    this._burst(fx, { origin: fx.position.clone().add(new THREE.Vector3(0, h, 0)), count: 100, dir: 'implode', spread: 2.2, size: [0.03, 0.08], life: [0.6, 1.0], emit: dur - 0.8, colorA: hdr(c, 2), colorB: hdr(new THREE.Color(1, 0.9, 1), 6), twinkle: true });
    this._flash(fx, { color: c, intensity: 15, distance: 8, duration: dur, offset: new THREE.Vector3(0, h, 0) });
  },

  poison(fx, o) {
    const c = toColor(o.color, '#6dff2e');
    const dur = o.duration ?? 1.5;
    this._burst(fx, { count: 60, dir: 'up', speed: [0.2, 0.6], drag: 0.6, gravity: 0.25, size: [0.5, 1.6], life: [1.2, 2.0], emit: dur, colorA: hdr(c, 0.7), colorB: hdr(c, 0.2), alpha: [0.7, 0], shape: 'cloud', spread: 0.8 });
    this._burst(fx, { count: 50, dir: 'up', speed: [0.3, 0.9], gravity: 0.3, size: [0.05, 0.09], life: [0.8, 1.4], emit: dur, colorA: hdr(c, 3), colorB: hdr(c, 1.5), spread: 0.7, shape: 'soft' });
  },

  shield(fx, o) {
    const c = toColor(o.color, '#4fb4ff');
    const dur = o.duration ?? 1.6;
    this._shaderMesh(fx, {
      geometry: this._sphereGeo, frag: SHIELD_FRAG, color: hdr(c, 1.5), duration: dur,
      fadeIn: 0.18, fadeOut: 0.35, scale: 1.1, offset: new THREE.Vector3(0, 0.9 * fx.scale, 0), side: THREE.DoubleSide,
    });
    this._ring(fx, { color: hdr(c, 3), radius: 1.5, duration: 0.5 });
    this._burst(fx, { origin: fx.position.clone().add(new THREE.Vector3(0, 0.9 * fx.scale, 0)), count: 40, dir: 'sphere', spread: 1.1, speed: [0.05, 0.2], size: [0.05, 0.02], life: [0.6, 1.0], emit: 0.4, colorA: hdr(c, 5), colorB: hdr(c, 1), twinkle: true });
  },

  slash(fx, o) {
    const c = toColor(o.color, '#ffffff');
    const dur = o.duration ?? 0.35;
    const arc = Math.PI * 0.9;
    const geo = new THREE.RingGeometry(0.62, 1, 48, 1, 0, arc);
    // O corte aparece no alvo (se houver), virado para a câmera, com rotação aleatória
    const center = (fx.target || fx.position).clone().add(new THREE.Vector3(0, 1.1 * fx.scale, 0));
    const roll = Math.random() * Math.PI * 2;
    this._shaderMesh(fx, {
      geometry: geo, ownGeometry: true, vert: UV_VERT, frag: SLASH_FRAG, color: hdr(c, 2.5), duration: dur,
      fadeIn: 0.001, fadeOut: 0.001, scale: 1.3, offset: center.clone().sub(fx.position), side: THREE.DoubleSide,
      extraUniforms: { uProgress: { value: 0 }, uArc: { value: arc }, uInner: { value: 0.62 } },
      onUpdate: (m, t, camera) => {
        m.material.uniforms.uProgress.value = Math.min(1, t);
        if (camera) m.lookAt(camera.position);
        m.rotateZ(roll);
        m.scale.setScalar(1.3 * fx.scale);
      },
    });
    this._burst(fx, { origin: center, count: 25, dir: 'sphere', speed: [1.5, 3.5], gravity: -6, size: [0.03, 0.015], life: [0.25, 0.5], colorA: hdr(c, 6), colorB: hdr(new THREE.Color(1, 0.7, 0.3), 3), streak: 0.03, shape: 'streak', delay: dur * 0.3 });
  },

  frost(fx, o) {
    const c = toColor(o.color, '#9fe8ff');
    this._flash(fx, { color: c, intensity: 18, distance: 8, duration: 0.7 });
    this._burst(fx, { count: 60, dir: 'up', speed: [2, 5], drag: 2, gravity: -3, size: [0.06, 0.03], life: [0.6, 1.1], colorA: hdr(new THREE.Color(1, 1, 1), 6), colorB: hdr(c, 2), streak: 0.05, shape: 'streak', spread: 0.2 });
    this._burst(fx, { blend: 'normal', count: 40, dir: 'disc', speed: [0.6, 1.6], drag: 1.2, gravity: 0.1, size: [0.6, 2.0], life: [1.2, 2.0], colorA: hdr(c, 0.9), colorB: hdr(c, 0.6), alpha: [0.45, 0], shape: 'cloud', origin: fx.position.clone().add(new THREE.Vector3(0, 0.3, 0)) });
    this._burst(fx, { count: 70, dir: 'sphere', speed: [0.1, 0.4], gravity: -0.6, size: [0.05, 0.03], life: [1.2, 2.0], emit: 0.6, colorA: hdr(c, 3), colorB: hdr(c, 1), shape: 'soft', spread: 1.2, origin: fx.position.clone().add(new THREE.Vector3(0, 1.4, 0)) });
    this._ring(fx, { color: hdr(c, 2.5), radius: 2.2, duration: 0.6 });
  },

  darkness(fx, o) {
    const c = toColor(o.color, '#6a1bff');
    const dur = o.duration ?? 3;
    const r = o.radius ?? 2.2;
    this._shaderMesh(fx, {
      geometry: this._sphereGeo, frag: DARK_FRAG, color: hdr(c, 1), duration: dur,
      fadeIn: 0.5, fadeOut: 0.3, scale: r, blending: THREE.NormalBlending, offset: new THREE.Vector3(0, 0.6 * fx.scale, 0),
    });
    this._burst(fx, { blend: 'normal', count: 60, dir: 'sphere', speed: [0.2, 0.7], drag: 0.5, size: [0.8, 2.2], life: [1.4, 2.2], emit: dur - 1.2, colorA: new THREE.Color(0.01, 0.0, 0.02), colorB: new THREE.Color(0.03, 0.01, 0.05), alpha: [0.75, 0], shape: 'cloud', spread: r * 0.8, origin: fx.position.clone().add(new THREE.Vector3(0, 0.6 * fx.scale, 0)) });
    this._burst(fx, { count: 50, dir: 'implode', spread: r * 1.3, size: [0.04, 0.02], life: [0.8, 1.3], emit: dur - 1, colorA: hdr(c, 3), colorB: hdr(c, 1), twinkle: true, origin: fx.position.clone().add(new THREE.Vector3(0, 0.6 * fx.scale, 0)) });
  },
  // ===================================================== efeitos de dano / armas
  shockwave(fx, o) {
    const c = toColor(o.color, '#f2e6c8');
    const p = fx.position;
    this._flash(fx, { color: c, intensity: 14, distance: 7, duration: 0.25 });
    this._ring(fx, { color: hdr(c, 2.5), radius: 2.6, duration: 0.35 });
    this._ring(fx, { color: hdr(c, 1.5), radius: 1.8, duration: 0.45, delay: 0.06 });
    this._shaderMesh(fx, {
      geometry: this._sphereGeo, frag: SHIELD_FRAG, color: hdr(c, 1.2), duration: 0.35, fadeIn: 0.02, fadeOut: 0.6,
      offset: new THREE.Vector3(0, 0.9 * fx.scale, 0), side: THREE.DoubleSide,
      onUpdate: (m, t) => m.scale.setScalar(Math.max(0.01, (0.2 + t * 1.6) * fx.scale)),
    });
    this._burst(fx, { blend: 'normal', origin: p.clone().add(new THREE.Vector3(0, 0.15, 0)), count: 40, dir: 'disc', speed: [2, 5], drag: 2.5, gravity: 0.3, size: [0.4, 1.4], life: [0.6, 1.1], colorA: new THREE.Color(0.55, 0.5, 0.42), colorB: new THREE.Color(0.65, 0.62, 0.58), alpha: [0.55, 0], shape: 'cloud' });
    this._burst(fx, { blend: 'normal', origin: p.clone().add(new THREE.Vector3(0, 0.2, 0)), count: 30, dir: 'up', speed: [2, 4], gravity: -9.8, size: [0.05, 0.04], life: [0.5, 0.9], colorA: new THREE.Color(0.35, 0.3, 0.25), colorB: new THREE.Color(0.3, 0.27, 0.23), alpha: [1, 0.6], shape: 'soft' });
  },

  pierce(fx, o) {
    const at = fx.position.clone();
    const dir = o.direction ? v3(o.direction) : (fx.target ? fx.target.clone().sub(at) : new THREE.Vector3(0, 0, 1));
    dir.y += 0.15;
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const c = toColor(o.color, '#ffd9b0');
    this._burst(fx, { origin: at, count: 45, dir: 'cone', direction: dir, speed: [5, 11], drag: 2, gravity: -6, size: [0.025, 0.012], life: [0.2, 0.45], colorA: hdr(new THREE.Color(1, 0.95, 0.8), 8), colorB: hdr(c, 2), streak: 0.035, shape: 'streak' });
    this._burst(fx, { blend: 'normal', origin: at, count: 12, dir: 'cone', direction: dir, speed: [0.6, 1.4], drag: 2.5, size: [0.12, 0.4], life: [0.3, 0.6], colorA: new THREE.Color(0.6, 0.58, 0.55), colorB: new THREE.Color(0.7, 0.68, 0.65), alpha: [0.4, 0], shape: 'cloud' });
    this._flash(fx, { color: c, intensity: 8, distance: 4, duration: 0.12, offset: new THREE.Vector3() });
  },

  acid(fx, o) {
    const c = toColor(o.color, '#7dff2e');
    const p = fx.position;
    const at = p.clone().add(new THREE.Vector3(0, 1.0 * fx.scale, 0));
    this._burst(fx, { blend: 'normal', origin: at, count: 60, dir: 'sphere', speed: [1.5, 3.5], gravity: -9.8, size: [0.07, 0.05], life: [0.5, 0.9], colorA: hdr(c, 1.4), colorB: hdr(c, 0.6), alpha: [1, 0.5], shape: 'soft' });
    this._burst(fx, { count: 50, dir: 'up', speed: [0.2, 0.7], gravity: 0.3, size: [0.4, 1.3], life: [1.0, 1.8], emit: 1.0, colorA: hdr(c, 0.6), colorB: hdr(c, 0.15), alpha: [0.6, 0], shape: 'cloud', spread: 0.6 });
    this._burst(fx, { origin: p.clone().add(new THREE.Vector3(0, 0.1, 0)), count: 40, dir: 'up', speed: [0.4, 1.2], gravity: 0.5, size: [0.03, 0.015], life: [0.4, 0.9], emit: 1.2, colorA: hdr(c, 6), colorB: hdr(c, 2), twinkle: true, spread: 0.5 });
    this._decal(fx, { kind: 0, color: new THREE.Color(0.12, 0.3, 0.04), radius: 0.7, duration: o.decalDuration ?? 30 });
  },

  psychic(fx, o) {
    const c = toColor(o.color, '#ff6bd8');
    const h = 1.6 * fx.scale;
    const head = fx.position.clone().add(new THREE.Vector3(0, h, 0));
    for (let i = 0; i < 3; i++) this._ring(fx, { color: hdr(c, 2.2), radius: 1.2, duration: 0.7, delay: i * 0.15, y: h });
    this._shaderMesh(fx, {
      geometry: this._sphereGeo, frag: SHIELD_FRAG, color: hdr(c, 1.3), duration: 0.9, fadeIn: 0.1, fadeOut: 0.5,
      offset: new THREE.Vector3(0, h - 0.1, 0), side: THREE.DoubleSide,
      onUpdate: (m, t) => m.scale.setScalar(Math.max(0.01, (0.5 + t * 0.9) * fx.scale)),
    });
    this._burst(fx, { origin: head, count: 60, dir: 'implode', spread: 1.8, size: [0.03, 0.06], life: [0.5, 0.9], emit: 0.6, colorA: hdr(c, 2), colorB: hdr(new THREE.Color(1, 0.9, 1), 6), twinkle: true });
    this._flash(fx, { color: c, intensity: 10, distance: 6, duration: 0.6, offset: new THREE.Vector3(0, h, 0) });
  },

  radiant(fx, o) {
    const c = toColor(o.color, '#ffe27a');
    this._shaderMesh(fx, {
      geometry: this._beamGeo, vert: UV_VERT, frag: BEAM_FRAG, color: hdr(c, 1.1), duration: 1.0, fadeIn: 0.08, fadeOut: 0.5, side: THREE.DoubleSide,
      onUpdate: (m, t) => m.scale.set(fx.scale * (1 - t * 0.5), fx.scale, fx.scale * (1 - t * 0.5)),
    });
    this._flash(fx, { color: c, intensity: 25, distance: 12, duration: 0.9 });
    this._burst(fx, { count: 90, dir: 'up', speed: [1, 3], drag: 0.5, size: [0.06, 0.02], life: [0.8, 1.4], emit: 0.6, colorA: hdr(c, 6), colorB: hdr(new THREE.Color(1, 1, 1), 3), twinkle: true, spread: 0.6 });
    this._ring(fx, { color: hdr(c, 3), radius: 2, duration: 0.6 });
  },

  necrotic(fx, o) {
    const c = toColor(o.color, '#7a3dbf');
    const g = new THREE.Color(0.2, 0.9, 0.4);
    this._burst(fx, { count: 70, dir: 'spiral', speed: [0.8, 1.6], spread: 0.8, size: [0.06, 0.12], life: [1, 1.6], emit: 0.9, colorA: hdr(c, 3), colorB: hdr(g, 1.5) });
    this._burst(fx, { blend: 'normal', count: 40, dir: 'up', speed: [0.3, 0.9], gravity: 0.3, size: [0.6, 1.8], life: [1.2, 2.0], emit: 0.8, colorA: new THREE.Color(0.03, 0.01, 0.05), colorB: new THREE.Color(0.08, 0.06, 0.1), alpha: [0.7, 0], shape: 'cloud', spread: 0.6 });
    this._ring(fx, { color: hdr(c, 2), radius: 1.6, duration: 0.7 });
    this._flash(fx, { color: c, intensity: 8, distance: 5, duration: 0.8 });
  },

  force(fx, o) {
    const c = toColor(o.color, '#7fb6ff');
    const mid = fx.position.clone().add(new THREE.Vector3(0, 0.8 * fx.scale, 0));
    this._shaderMesh(fx, {
      geometry: this._sphereGeo, frag: SHIELD_FRAG, color: hdr(c, 1.6), duration: 0.4, fadeIn: 0.02, fadeOut: 0.6,
      offset: new THREE.Vector3(0, 0.8 * fx.scale, 0), side: THREE.DoubleSide,
      onUpdate: (m, t) => m.scale.setScalar(Math.max(0.01, (0.2 + t * 1.6) * fx.scale)),
    });
    this._ring(fx, { color: hdr(c, 3), radius: 3, duration: 0.4 });
    this._burst(fx, { origin: mid, count: 50, dir: 'disc', speed: [4, 8], drag: 3, size: [0.05, 0.02], life: [0.3, 0.6], colorA: hdr(c, 6), colorB: hdr(c, 2), streak: 0.04, shape: 'streak' });
    this._flash(fx, { color: c, intensity: 20, distance: 8, duration: 0.3 });
  },

  thunder(fx, o) {
    RECIPES.lightning.call(this, fx, { ...o, color: o.color ?? '#cfe3ff' });
    RECIPES.shockwave.call(this, fx, { color: o.color ?? '#cfe3ff' });
  },

  'blood-burst'(fx, o) {
    const c = toColor(o.color, '#7a0008');
    const at = fx.position.clone().add(new THREE.Vector3(0, 1.0 * fx.scale, 0));
    this._burst(fx, { blend: 'normal', origin: at, count: 110, dir: 'sphere', speed: [2, 5.5], gravity: -9.8, size: [0.07, 0.05], life: [0.6, 1.1], colorA: hdr(c, 1.25), colorB: hdr(c, 0.5), alpha: [1, 0.6], streak: 0.035, shape: 'streak' });
    this._burst(fx, { blend: 'normal', origin: at, count: 40, dir: 'sphere', speed: [1, 3], gravity: -9.8, size: [0.09, 0.06], life: [0.5, 0.9], colorA: hdr(c, 1.0), colorB: hdr(c, 0.45), alpha: [1, 0.7], shape: 'soft' });
    this._burst(fx, { blend: 'normal', origin: at, count: 24, dir: 'sphere', speed: [0.3, 0.9], drag: 2, size: [0.25, 0.9], life: [0.5, 1.0], colorA: hdr(c, 0.9), colorB: hdr(c, 0.4), alpha: [0.55, 0], shape: 'cloud' });
    if (o.decal !== false) this._decal(fx, { kind: 0, color: hdr(c, 0.8), radius: 0.65, duration: o.decalDuration ?? 60 });
  },

  muzzle(fx, o) {
    const at = fx.position.clone();
    const dir = fx.target ? fx.target.clone().sub(at) : (o.direction ? v3(o.direction) : new THREE.Vector3(1, 0, 0));
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    const c = toColor(o.color, '#ffb347');
    this._shaderMesh(fx, {
      geometry: this._planeGeo, vert: UV_VERT, frag: MUZZLE_FRAG, color: hdr(c, 4), duration: 0.07, fadeIn: 0.001, fadeOut: 0.6,
      offset: dir.clone().multiplyScalar(0.12 * fx.scale), billboard: true, side: THREE.DoubleSide,
      onUpdate: (m) => { m.scale.setScalar(0.4 * fx.scale); m.rotateZ(Math.random() * Math.PI); },
    });
    this._burst(fx, { origin: at, count: 18, dir: 'cone', direction: dir, speed: [4, 9], drag: 6, size: [0.03, 0.015], life: [0.06, 0.14], colorA: hdr(new THREE.Color(1, 0.95, 0.75), 10), colorB: hdr(c, 3), streak: 0.03, shape: 'streak' });
    this._flash(fx, { color: c, intensity: 25, distance: 6, duration: 0.08, offset: dir.clone().multiplyScalar(0.2) });
    this._burst(fx, { blend: 'normal', origin: at.clone().addScaledVector(dir, 0.15), count: 8, dir: 'cone', direction: dir, speed: [0.4, 1.0], drag: 2, size: [0.1, 0.35], life: [0.4, 0.8], colorA: new THREE.Color(0.6, 0.6, 0.62), colorB: new THREE.Color(0.75, 0.75, 0.78), alpha: [0.35, 0], shape: 'cloud', delay: 0.03 });
  },

  tracer(fx, o) {
    const start = fx.position.clone();
    const end = fx.target ? fx.target.clone() : start.clone().add(v3(o.direction, [0, 0, 1]).multiplyScalar(30));
    const dist = start.distanceTo(end);
    const dir = end.clone().sub(start);
    if (dir.lengthSq() < 1e-6) return;
    dir.normalize();
    const speed = o.speed ?? 160;
    const len = Math.min(2.5, dist);
    const travel = dist / speed;
    const c = toColor(o.color, '#ffe9a8');
    // guerra (item 45): um par de materiais por cor, criado uma vez e compartilhado (antes eram 2 por tiro)
    const { coreMat, glowMat } = tracerMats(c);
    const group = new THREE.Group();
    const core = new THREE.Mesh(this._cylGeo, coreMat), glow = new THREE.Mesh(this._cylGeo, glowMat);
    core.renderOrder = glow.renderOrder = 12;
    group.add(core, glow);
    group.quaternion.setFromUnitVectors(UP, dir);
    group.userData.noPick = true;
    group.visible = false;
    this.root.add(group);
    const t0 = this.time;
    fx.components.push({
      update: () => {
        const e = this.time - t0;
        const head = Math.min(dist, e * speed);
        let tail = Math.max(0, head - len);
        if (e > travel) tail = Math.min(dist, tail + (e - travel) * speed);
        const l = head - tail;
        group.visible = l > 0.01;
        if (!group.visible) return;
        group.position.copy(start).addScaledVector(dir, (head + tail) / 2);
        core.scale.set(0.012 * fx.scale, l, 0.012 * fx.scale);
        glow.scale.set(0.04 * fx.scale, l, 0.04 * fx.scale);
      },
      done: () => this.time - t0 > travel + len / speed + 0.02,
      dispose: () => { group.removeFromParent(); },
    });
  },

  'bullet-impact'(fx, o) {
    const at = fx.position.clone();
    const c = toColor(o.color, '#ffcf70');
    this._burst(fx, { origin: at, count: 30, dir: 'sphere', speed: [2, 6], gravity: -9.8, drag: 1, size: [0.02, 0.01], life: [0.2, 0.5], colorA: hdr(new THREE.Color(1, 0.9, 0.6), 10), colorB: hdr(c, 3), streak: 0.03, shape: 'streak' });
    this._burst(fx, { blend: 'normal', origin: at, count: 10, dir: 'sphere', speed: [0.3, 0.8], drag: 2.5, size: [0.08, 0.35], life: [0.4, 0.8], colorA: new THREE.Color(0.55, 0.52, 0.48), colorB: new THREE.Color(0.68, 0.66, 0.63), alpha: [0.45, 0], shape: 'cloud' });
    this._flash(fx, { color: c, intensity: 6, distance: 3, duration: 0.07, offset: new THREE.Vector3() });
  },

  'dust-impact'(fx, o) {
    const at = fx.position.clone();
    const c = toColor(o.color, '#9a8c74');
    this._burst(fx, { blend: 'normal', origin: at, count: 26, dir: 'sphere', speed: [0.6, 1.8], drag: 2.2, gravity: 0.2, size: [0.25, 0.9], life: [0.6, 1.2], colorA: c.clone().multiplyScalar(0.8), colorB: c, alpha: [0.6, 0], shape: 'cloud' });
    this._burst(fx, { blend: 'normal', origin: at, count: 24, dir: 'sphere', speed: [1.5, 3.5], gravity: -9.8, size: [0.04, 0.03], life: [0.4, 0.8], colorA: c.clone().multiplyScalar(0.5), colorB: c.clone().multiplyScalar(0.4), alpha: [1, 0.5], shape: 'soft' });
  },

  'wood-splinters'(fx, o) {
    const at = fx.position.clone();
    const c = toColor(o.color, '#7a5230');
    this._burst(fx, { blend: 'normal', origin: at, count: 35, dir: 'sphere', speed: [2, 5], gravity: -9.8, size: [0.035, 0.02], life: [0.5, 1.0], colorA: c.clone(), colorB: c.clone().multiplyScalar(0.7), alpha: [1, 0.8], streak: 0.05, shape: 'streak' });
    this._burst(fx, { blend: 'normal', origin: at, count: 14, dir: 'sphere', speed: [0.4, 1.0], drag: 2.5, size: [0.15, 0.5], life: [0.4, 0.8], colorA: new THREE.Color(0.55, 0.47, 0.36), colorB: new THREE.Color(0.65, 0.6, 0.52), alpha: [0.45, 0], shape: 'cloud' });
  },

  'stone-debris'(fx, o) {
    const at = fx.position.clone();
    const c = toColor(o.color, '#7d7b77');
    this._burst(fx, { blend: 'normal', origin: at, count: 30, dir: 'sphere', speed: [1.5, 4.5], gravity: -9.8, size: [0.09, 0.07], life: [0.6, 1.1], colorA: c.clone(), colorB: c.clone().multiplyScalar(0.75), alpha: [1, 0.9], shape: 'soft' });
    this._burst(fx, { blend: 'normal', origin: at, count: 22, dir: 'sphere', speed: [0.5, 1.4], drag: 2, gravity: 0.15, size: [0.3, 1.1], life: [0.8, 1.4], colorA: c.clone().multiplyScalar(0.9), colorB: c.clone().multiplyScalar(1.1), alpha: [0.55, 0], shape: 'cloud' });
  },

  'metal-sparks'(fx, o) {
    const at = fx.position.clone();
    const c = toColor(o.color, '#ffb040');
    this._burst(fx, { origin: at, count: 55, dir: 'sphere', speed: [3, 8], gravity: -9.8, drag: 0.8, size: [0.02, 0.01], life: [0.3, 0.8], colorA: hdr(new THREE.Color(1, 0.8, 0.45), 5), colorB: hdr(c, 2.5), streak: 0.03, shape: 'streak' });
    this._flash(fx, { color: c, intensity: 12, distance: 4, duration: 0.15, offset: new THREE.Vector3() });
  },

  'glass-shatter'(fx, o) {
    const at = fx.position.clone();
    const c = toColor(o.color, '#d8f0ff');
    this._burst(fx, { blend: 'normal', origin: at, count: 45, dir: 'sphere', speed: [1.5, 4], gravity: -9.8, size: [0.04, 0.02], life: [0.5, 1.0], colorA: hdr(c, 1.6), colorB: hdr(c, 1.0), alpha: [0.9, 0.6], streak: 0.025, shape: 'streak' });
    this._burst(fx, { origin: at, count: 30, dir: 'sphere', speed: [1, 3], gravity: -9.8, size: [0.03, 0.015], life: [0.4, 0.9], colorA: hdr(c, 4), colorB: hdr(c, 1.5), twinkle: true });
  },

  'slash-arc'(fx, o) {
    const c = toColor(o.color, '#ffffff');
    const dur = o.duration ?? 0.28;
    const arc = Math.PI * 0.9;
    const dir = fx.target ? fx.target.clone().sub(fx.position) : v3(o.direction, [1, 0, 0]);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    const geo = new THREE.RingGeometry(0.62, 1, 48, 1, 0, arc);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: hdr(c, 2.5) }, uProgress: { value: 0 }, uArc: { value: arc }, uInner: { value: 0.62 } },
      vertexShader: UV_VERT, fragmentShader: SLASH_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.set(-Math.PI / 2 + (Math.random() - 0.5) * 0.6, 0, -arc / 2);
    const pivot = new THREE.Group();
    pivot.position.copy(fx.position);
    pivot.rotation.y = Math.atan2(-dir.z, dir.x);
    pivot.scale.setScalar(1.4 * fx.scale);
    pivot.add(mesh);
    pivot.userData.noPick = true;
    mesh.renderOrder = 12;
    this.root.add(pivot);
    const t0 = this.time;
    fx.components.push({
      update: () => { mat.uniforms.uProgress.value = Math.min(1, (this.time - t0) / dur); },
      done: () => this.time - t0 > dur,
      dispose: () => { pivot.removeFromParent(); geo.dispose(); mat.dispose(); },
    });
    const tip = fx.position.clone().addScaledVector(dir, 1.3 * fx.scale);
    this._burst(fx, { origin: tip, count: 16, dir: 'sphere', speed: [1.2, 3], gravity: -6, size: [0.025, 0.012], life: [0.2, 0.4], colorA: hdr(c, 6), colorB: hdr(new THREE.Color(1, 0.75, 0.4), 3), streak: 0.03, shape: 'streak', delay: dur * 0.5 });
  },

  'blood-decal'(fx, o) {
    this._decal(fx, { kind: 0, color: toColor(o.color, '#5a0006'), radius: 0.6 * (o.radius ?? 1), duration: o.duration ?? 60 });
  },

  'scorch-decal'(fx, o) {
    this._decal(fx, { kind: 1, color: toColor(o.color, '#1a120c'), radius: 0.9 * (o.radius ?? 1), duration: o.duration ?? 60 });
  },
};
