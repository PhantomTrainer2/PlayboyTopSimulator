// Sistema de clima e emissores de partículas (animados 100% na GPU).
// Cada camada é um InstancedBufferGeometry (quad) cujas posições são calculadas no
// vertex shader a partir de sementes aleatórias + uTime + vento, "embrulhadas" numa caixa
// que acompanha o foco da câmera. Mudar a intensidade só altera instanceCount.
import * as THREE from 'three';
import { SURF_U } from './groundCover.js';

// ---------------------------------------------------------------------------
// Texturas procedurais (compartilhadas)
// ---------------------------------------------------------------------------
let _cloudTex = null;
/** Textura de nuvem/fumaça macia gerada em canvas. */
export function getCloudTexture() {
  if (_cloudTex) return _cloudTex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 22; i++) {
    const a = rnd() * Math.PI * 2, r = rnd() * S * 0.22;
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    const rad = S * (0.12 + rnd() * 0.2);
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,255,255,0.32)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
  }
  // Máscara radial garante borda 100% transparente
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(S / 2, S / 2, S * 0.15, S / 2, S / 2, S * 0.5);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m;
  g.fillRect(0, 0, S, S);
  _cloudTex = new THREE.CanvasTexture(c);
  _cloudTex.colorSpace = THREE.NoColorSpace;
  _cloudTex.wrapS = _cloudTex.wrapT = THREE.ClampToEdgeWrapping;
  return _cloudTex;
}

let _fogTex = null;
/** Textura de neblina: gaussiana suave modulada por ruído (sem contorno visível). */
export function getFogTexture() {
  if (_fogTex) return _fogTex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const h = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = h(ix, iy), b = h(ix + 1, iy), cc = h(ix, iy + 1), d = h(ix + 1, iy + 1);
    return a + (b - a) * ux + (cc - a) * uy + (a - b - cc + d) * ux * uy;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x + 0.5) / S * 2 - 1, dy = (y + 0.5) / S * 2 - 1;
    const r = Math.sqrt(dx * dx + dy * dy);
    const base = Math.exp(-r * r * 4.0) * (1 - Math.min(1, Math.max(0, (r - 0.75) / 0.25)));
    const n = 0.5 * vn(x / 16, y / 16) + 0.3 * vn(x / 8 + 7, y / 8 + 3) + 0.2 * vn(x / 4 + 11, y / 4 + 5);
    const a = base * (0.45 + 0.55 * n);
    const i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = Math.round(Math.min(1, a) * 255);
  }
  g.putImageData(img, 0, 0);
  _fogTex = new THREE.CanvasTexture(c);
  _fogTex.colorSpace = THREE.NoColorSpace;
  return _fogTex;
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------
export const PARTICLE_GLSL_COMMON = /* glsl */`
float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec3 hash33(vec3 p3){ p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
`;

const VERT = /* glsl */`
attribute vec4 aSeed;
attribute vec4 aSeed2;
uniform float uTime;
uniform vec3 uCenter;
uniform vec3 uSize;
uniform vec2 uWind;
uniform vec3 uColor;
uniform float uGround;
uniform float uScale;
// V5 (45): chuva/neve/folhas não entram nas casas — máscara de cobertura vista de cima (telhados, pisos de cima,
// marquises; groundCover.CoverMask). Só nas camadas globais (uCovOn = 1); emissores do mestre ficam livres.
uniform sampler2D uVttCover;
uniform vec4 uVttCoverArea;
uniform vec3 uVttCoverDepth;
uniform float uCovOn;
varying vec2 vUv;
varying vec4 vColor;
varying vec4 vData;
varying vec3 vWorld;
${PARTICLE_GLSL_COMMON}
// altura da superfície mais alta acima do ponto (−1e4 = céu aberto / fora da máscara)
float vttCovTop(vec2 xz){
  if (uCovOn < 0.5 || uVttCoverDepth.z < 0.5) return -1e4;
  vec2 uv = (xz - uVttCoverArea.xy) / uVttCoverArea.z;
  uv.y = 1.0 - uv.y;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -1e4;
  float d = textureLod(uVttCover, uv, 0.0).r;
  if (d > 0.9999) return -1e4;
  return uVttCoverArea.w - (uVttCoverDepth.x + d * uVttCoverDepth.y);
}
// 1 = ao ar livre (acima da cobertura), 0 = embaixo de telhado/laje
float vttOpen(vec3 w){ return step(vttCovTop(w.xz) - 0.08, w.y); }
vec3 wrapBox(vec3 p){ return uCenter + mod(p - uCenter + 0.5 * uSize, uSize) - 0.5 * uSize; }
float edgeFade(vec3 w){
  vec3 l = abs(w - uCenter) / (0.5 * uSize);
  return (1.0 - smoothstep(0.7, 1.0, max(l.x, l.z))) * (1.0 - smoothstep(0.85, 1.0, l.y));
}
vec3 boxBottom(){ return vec3(uCenter.x, uCenter.y - 0.5 * uSize.y, uCenter.z); }
void main(){
  vUv = position.xy + 0.5;
  vec3 wp = uCenter;
  vec3 vel = vec3(0.0, -1.0, 0.0);
  float psize = 0.1;
  float stretch = 0.1;
  float rot = 0.0;
  vec4 col = vec4(uColor, 1.0);
  vData = vec4(0.0);
  /*EFFECT*/
  vColor = col;
  vec3 world;
#if defined(MODE_STREAK)
  vec3 axis = normalize(vel + vec3(0.0, 1e-5, 0.0));
  vec3 toCam = normalize(cameraPosition - wp);
  vec3 side = normalize(cross(axis, toCam) + vec3(1e-5, 0.0, 0.0));
  world = wp + side * position.x * psize + axis * position.y * stretch;
#elif defined(MODE_GROUND)
  world = wp + vec3(position.x, 0.0, -position.y) * psize;
#elif defined(MODE_UPRIGHT)
  vec3 tc = cameraPosition - wp; tc.y = 0.0; tc = normalize(tc + vec3(1e-5, 0.0, 0.0));
  vec3 right = vec3(tc.z, 0.0, -tc.x);
  world = wp + right * position.x * psize + vec3(0.0, 1.0, 0.0) * position.y * psize;
#else
  float c = cos(rot), s = sin(rot);
  vec2 off = mat2(c, s, -s, c) * position.xy * psize;
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  world = wp + camRight * off.x + camUp * off.y;
#endif
  vWorld = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  if (col.a <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uOpacity;
uniform float uGround;
uniform float uTime;
uniform float uLight;
varying vec2 vUv;
varying vec4 vColor;
varying vec4 vData;
varying vec3 vWorld;
void main(){
  vec4 col = vColor;
  col.rgb *= uLight;
  float a = 1.0;
  float d = length(vUv - 0.5) * 2.0;
  /*SHAPE*/
  col.a *= a * uOpacity;
  if (col.a < 0.002) discard;
  gl_FragColor = col;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SHAPES = {
  soft: `a = 1.0 - smoothstep(0.0, 1.0, d); a *= a;`,
  hot: `a = 1.0 - smoothstep(0.0, 1.0, d); a *= a; col.rgb *= 0.7 + 2.0 * (1.0 - smoothstep(0.0, 0.35, d));`,
  streak: `float x = abs(vUv.x - 0.5) * 2.0; a = (1.0 - x * x) * vUv.y;`,
  ring: `float r = vData.x;
    a = (1.0 - smoothstep(0.0, 0.06, abs(d - r))) * (1.0 - r);
    a += (1.0 - smoothstep(0.0, 0.05, abs(d - r * 0.62))) * (1.0 - r) * 0.55;
    a += (1.0 - smoothstep(0.0, 0.22, d)) * (1.0 - smoothstep(0.0, 0.15, r)) * 0.9;
    if (d > 1.0) a = 0.0;`,
  petal: `vec2 q = (vUv - 0.5) * 2.0; q.x /= max(0.18, vData.x);
    float rr = length(q * vec2(1.0, 0.72));
    a = 1.0 - smoothstep(0.72, 1.0, rr);
    col.rgb *= 0.82 + 0.3 * (1.0 - rr);`,
  leaf: `vec2 q = (vUv - 0.5) * 2.0; q.x /= max(0.18, vData.x);
    float w = (1.0 - q.y * q.y) * 0.55;
    a = (1.0 - smoothstep(w - 0.07, w, abs(q.x))) * step(abs(q.y), 0.98);
    col.rgb *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.07, abs(q.x)));`,
  flake: `float ang = atan(vUv.y - 0.5, vUv.x - 0.5);
    a = 1.0 - smoothstep(0.45, 1.0, d + 0.18 * sin(ang * 5.0 + vData.y * 20.0));`,
  star: `vec2 q = abs((vUv - 0.5) * 2.0);
    float sx = (1.0 - smoothstep(0.0, 1.0, q.y)) * (1.0 - smoothstep(0.0, 0.1, q.x));
    float sy = (1.0 - smoothstep(0.0, 1.0, q.x)) * (1.0 - smoothstep(0.0, 0.1, q.y));
    float core = 1.0 - smoothstep(0.0, 0.35, d);
    a = max(max(sx, sy), core * core);`,
  cloud: `a = texture2D(uMap, vUv).a;`,
  fog: `a = texture2D(uMap, vUv).a; a *= smoothstep(uGround - 0.05, uGround + 0.6, vWorld.y);`,
  flame: `vec4 t = texture2D(uMap, vUv); a = t.a * 1.4; col.rgb *= 0.5 + 0.9 * smoothstep(0.1, 0.6, t.a);`,
};

// Trechos de vertex shader por camada: definem wp, vel, psize, stretch, rot, col, vData.
const MAINS = {
  rain: `
    float speed = mix(9.0, 13.0, aSeed.w);
    vec3 v = vec3(uWind.x * 2.2, -speed, uWind.y * 2.2);
    wp = wrapBox(aSeed.xyz * uSize + v * uTime);
    vel = v;
    psize = mix(0.009, 0.017, aSeed2.y) * uScale;
    stretch = mix(0.45, 0.9, aSeed2.x);
    float shade = mix(0.75, 1.15, aSeed2.z);
    col = vec4(uColor * shade, mix(0.25, 0.5, aSeed2.w) * edgeFade(wp) * step(uGround, wp.y) * vttOpen(wp));`,
  droplet: `
    float T = mix(0.32, 0.5, aSeed.w);
    float cyc = uTime / T + aSeed.z * 10.0;
    float idx = floor(cyc);
    float ph = fract(cyc);
    vec2 r = hash22(aSeed.xy * 71.0 + idx * 9.31);
    vec3 base = vec3(uCenter.x + (r.x - 0.5) * uSize.x, uGround, uCenter.z + (r.y - 0.5) * uSize.z);
    vec2 d2 = normalize(hash22(aSeed.xy * 13.0 + idx * 1.7) - 0.5 + 1e-4);
    float up = mix(0.9, 1.7, aSeed2.x);
    float t = ph * T;
    wp = base + vec3(d2.x * 0.55 * t, up * t - 4.9 * t * t, d2.y * 0.55 * t);
    vel = vec3(d2.x * 0.55, up - 9.8 * t, d2.y * 0.55);
    stretch = 0.035;
    psize = 0.007 * uScale;
    vec2 l = abs(base.xz - uCenter.xz) / (0.5 * uSize.xz);
    col = vec4(uColor, 0.65 * step(uGround - 0.001, wp.y) * (1.0 - ph) * (1.0 - smoothstep(0.7, 1.0, max(l.x, l.y))) * step(vttCovTop(base.xz), uGround + 0.4));`,
  splash: `
    float T = mix(0.45, 0.7, aSeed.w);
    float cyc = uTime / T + aSeed.z * 10.0;
    float idx = floor(cyc);
    float ph = fract(cyc);
    vec2 r = hash22(aSeed.xy * 97.0 + idx * 13.17);
    wp = vec3(uCenter.x + (r.x - 0.5) * uSize.x, uGround, uCenter.z + (r.y - 0.5) * uSize.z);
    psize = mix(0.12, 0.26, aSeed2.x) * uScale;
    vData.x = ph;
    vec2 l = abs(wp.xz - uCenter.xz) / (0.5 * uSize.xz);
    col = vec4(uColor, 0.55 * (1.0 - smoothstep(0.7, 1.0, max(l.x, l.y))) * step(vttCovTop(wp.xz), uGround + 0.4));`,
  snow: `
    float big = pow(aSeed2.x, 2.5);
    float speed = mix(1.25, 0.55, big) * mix(0.8, 1.2, aSeed.w);
    vec3 v = vec3(uWind.x * 0.7, -speed, uWind.y * 0.7);
    vec3 p = aSeed.xyz * uSize + v * uTime;
    float sway = mix(0.3, 0.85, aSeed2.z);
    p.x += sin(uTime * (0.6 + aSeed2.y) + aSeed2.y * 6.283) * sway;
    p.z += cos(uTime * (0.5 + aSeed2.z) + aSeed2.w * 6.283) * sway;
    wp = wrapBox(p);
    psize = mix(0.022, 0.11, big) * uScale;
    rot = uTime * (aSeed2.w - 0.5) * 1.5;
    vData.y = aSeed.x;
    col = vec4(uColor, mix(0.95, 0.72, big) * edgeFade(wp) * vttOpen(wp));`,
  embers: `
    float speed = mix(0.4, 1.4, aSeed.w);
    vec3 v = vec3(uWind.x * 0.4, speed, uWind.y * 0.4);
    vec3 p = aSeed.xyz * uSize + v * uTime;
    p.x += sin(uTime * 1.7 * (0.5 + aSeed2.x) + aSeed2.y * 6.283) * 0.35;
    p.z += sin(uTime * 1.3 * (0.5 + aSeed2.z) + aSeed2.w * 6.283) * 0.35;
    wp = wrapBox(p);
    float fl = 0.55 + 0.45 * sin(uTime * (6.0 + aSeed2.x * 10.0) + aSeed.x * 40.0);
    float h = (wp.y - (uCenter.y - 0.5 * uSize.y)) / uSize.y;
    float life = smoothstep(0.0, 0.1, h) * (1.0 - smoothstep(0.6, 1.0, h));
    psize = mix(0.025, 0.055, aSeed2.y) * uScale;
    col = vec4(uColor * (2.0 + 4.0 * fl), life * edgeFade(wp));`,
  dust: `
    vec3 v = vec3(uWind.x * 0.1, 0.02, uWind.y * 0.1);
    vec3 p = aSeed.xyz * uSize + v * uTime;
    p += vec3(sin(uTime * 0.3 + aSeed2.x * 6.283), sin(uTime * 0.23 + aSeed2.y * 6.283) * 0.5, cos(uTime * 0.27 + aSeed2.z * 6.283)) * 0.4;
    wp = wrapBox(p);
    float tw = 0.6 + 0.4 * sin(uTime * (0.5 + aSeed2.w) + aSeed.w * 30.0);
    psize = mix(0.008, 0.022, aSeed2.w) * uScale;
    col = vec4(uColor * 1.4 * tw, 0.6 * edgeFade(wp));`,
  fog: `
    vec3 v = vec3(uWind.x * 0.25 + 0.05, 0.0, uWind.y * 0.25 + 0.03);
    wp = wrapBox(aSeed.xyz * uSize + v * uTime);
    float bottom = uCenter.y - 0.5 * uSize.y;
    wp.y = bottom + 0.25 + aSeed.y * min(uSize.y, 1.6);
    psize = mix(4.0, 8.0, aSeed2.x) * uScale;
    rot = uTime * 0.04 * (aSeed2.y - 0.5) + aSeed2.z * 6.283;
    float dc = distance(cameraPosition, wp);
    col = vec4(uColor, 0.13 * edgeFade(wp) * smoothstep(1.5, 5.0, dc));`,
  fire: `
    float rate = mix(0.9, 1.4, aSeed.w);
    float cyc = uTime * rate + aSeed.z;
    float ph = fract(cyc);
    vec2 rnd = hash22(aSeed.xy * 31.7 + floor(cyc) * 7.13);
    float ang = rnd.x * 6.2831;
    float foot = 0.5 * min(uSize.x, uSize.z);
    float rad = sqrt(rnd.y) * foot * 0.55;
    vec3 base = boxBottom();
    wp = base + vec3(cos(ang) * rad * (1.0 - ph * 0.7), ph * uSize.y * mix(0.55, 1.0, aSeed2.x), sin(ang) * rad * (1.0 - ph * 0.7));
    wp.xz += uWind * ph * ph * 0.5;
    wp.x += sin(uTime * 7.0 + aSeed2.y * 20.0) * 0.05 * ph;
    psize = mix(0.7, 1.1, aSeed2.z) * foot * (1.0 - ph * 0.6) * uScale;
    rot = aSeed2.w * 6.283 + uTime * (aSeed2.x - 0.5) * 2.0;
    vec3 c1 = vec3(1.0, 0.75, 0.4) * 1.4;
    vec3 c2 = uColor * 1.1;
    vec3 c3 = uColor * vec3(0.35, 0.1, 0.03);
    col.rgb = ph < 0.25 ? mix(c1, c2, ph / 0.25) : mix(c2, c3, (ph - 0.25) / 0.75);
    col.a = smoothstep(0.0, 0.1, ph) * (1.0 - ph) * 0.55;`,
  smoke: `
    float rate = mix(0.15, 0.25, aSeed.w);
    float cyc = uTime * rate + aSeed.z;
    float ph = fract(cyc);
    vec2 rnd = hash22(aSeed.xy * 17.3 + floor(cyc) * 3.71);
    float ang = rnd.x * 6.2831;
    float foot = 0.5 * min(uSize.x, uSize.z);
    float rad = sqrt(rnd.y) * foot * 0.4;
    wp = boxBottom() + vec3(cos(ang) * rad, ph * uSize.y, sin(ang) * rad);
    wp.xz += uWind * ph * uSize.y * 0.4;
    wp.x += sin(uTime * 0.7 + aSeed2.y * 9.0) * 0.2 * ph;
    psize = mix(0.4, 1.4, ph) * max(foot, 0.4) * mix(0.8, 1.3, aSeed2.z) * uScale;
    rot = aSeed2.w * 6.283 + uTime * (aSeed2.x - 0.5) * 0.6;
    col = vec4(uColor, smoothstep(0.0, 0.12, ph) * (1.0 - ph) * 0.45);`,
  sparks: `
    float rate = mix(0.6, 1.2, aSeed.w);
    float cyc = uTime * rate + aSeed.z;
    float ph = fract(cyc);
    vec3 r = hash33(vec3(aSeed.xy * 17.0, floor(cyc)));
    float foot = 0.5 * min(uSize.x, uSize.z);
    vec3 base = boxBottom() + vec3((r.x - 0.5) * foot * 0.5, 0.0, (r.z - 0.5) * foot * 0.5);
    vec3 v0 = vec3((r.x - 0.5) * 2.0, mix(2.5, 5.0, r.y), (r.z - 0.5) * 2.0) * (uSize.y / 2.5);
    float t = ph / rate;
    wp = base + v0 * t + vec3(0.0, -4.9, 0.0) * t * t;
    vel = v0 + vec3(0.0, -9.8, 0.0) * t;
    stretch = clamp(length(vel) * 0.03, 0.03, 0.22);
    psize = 0.014 * uScale;
    float alive = step(base.y - 0.01, wp.y);
    col = vec4(uColor * 8.0, (1.0 - ph) * alive);`,
  magic: `
    float rate = mix(0.25, 0.5, aSeed.w);
    float ph = fract(uTime * rate + aSeed.z);
    float ang = aSeed.x * 6.283 + uTime * (1.0 + aSeed2.x * 1.5);
    float rad = mix(0.2, 1.0, aSeed.y) * 0.5 * min(uSize.x, uSize.z) * (1.0 - 0.5 * ph);
    wp = boxBottom() + vec3(cos(ang) * rad, ph * uSize.y, sin(ang) * rad);
    psize = mix(0.03, 0.07, aSeed2.y) * uScale;
    float tw = 0.6 + 0.4 * sin(uTime * 8.0 + aSeed2.z * 30.0);
    col = vec4(uColor * 4.0 * tw, sin(ph * 3.1416));`,
  fireflies: `
    vec3 p = aSeed.xyz * uSize;
    p += vec3(sin(uTime * 0.4 * (0.5 + aSeed2.x) + aSeed2.y * 6.283),
              sin(uTime * 0.3 * (0.5 + aSeed2.z) + aSeed2.w * 6.283) * 0.5,
              cos(uTime * 0.35 * (0.5 + aSeed2.y) + aSeed2.x * 6.283)) * 0.8;
    wp = wrapBox(p);
    // pisca devagar e suave (acende/apaga em ~2 s) e sem estourar no bloom: antes era ×6 e acendia em
    // frações de segundo — viravam "bolas verdes" piscando. De dia quase somem (uLight, ver setLightLevel).
    float blink = 0.5 + 0.5 * sin(uTime * (0.35 + aSeed.w * 0.4) + aSeed.x * 30.0);
    blink = smoothstep(0.45, 1.0, blink);
    psize = 0.034 * uScale;
    col = vec4(uColor * 1.8 * blink, blink * 0.85 * edgeFade(wp));`,
  petals: `
    float speed = mix(0.45, 0.9, aSeed.w);
    vec3 v = vec3(uWind.x * 1.2 + 0.25, -speed, uWind.y * 1.2 + 0.1);
    vec3 p = aSeed.xyz * uSize + v * uTime;
    p.x += sin(uTime * (0.9 + aSeed2.x) + aSeed2.y * 6.283) * 0.9;
    p.z += sin(uTime * (0.7 + aSeed2.z) + aSeed2.w * 6.283) * 0.7;
    wp = wrapBox(p);
    psize = mix(0.05, 0.09, aSeed2.y) * uScale;
    float spin = uTime * mix(1.5, 4.0, aSeed2.z) + aSeed.x * 20.0;
    rot = spin * 0.5;
    vData.x = abs(cos(spin));
    col = vec4(mix(uColor, vec3(1.0), aSeed2.w * 0.5) * (0.72 + 0.35 * vData.x), 0.95 * edgeFade(wp) * vttOpen(wp));`,
  leaves: `
    float speed = mix(0.7, 1.4, aSeed.w);
    vec3 v = vec3(uWind.x * 1.4 + 0.2, -speed, uWind.y * 1.4);
    vec3 p = aSeed.xyz * uSize + v * uTime;
    p.x += sin(uTime * (0.8 + aSeed2.x) + aSeed2.y * 6.283) * 1.1;
    p.z += cos(uTime * (0.6 + aSeed2.z) + aSeed2.w * 6.283) * 0.8;
    wp = wrapBox(p);
    psize = mix(0.07, 0.14, aSeed2.y) * uScale;
    float spin = uTime * mix(1.2, 3.5, aSeed2.z) + aSeed.x * 20.0;
    rot = spin * 0.7;
    vData.x = abs(cos(spin * 0.8));
    vec3 lc = aSeed2.w < 0.33 ? vec3(0.85, 0.35, 0.05) : (aSeed2.w < 0.66 ? vec3(0.95, 0.65, 0.1) : vec3(0.55, 0.12, 0.05));
    col = vec4(mix(lc, uColor, 0.3) * (0.68 + 0.4 * vData.x), edgeFade(wp) * vttOpen(wp));`,
  ash: `
    float speed = mix(0.25, 0.6, aSeed.w);
    vec3 v = vec3(uWind.x * 0.8, -speed, uWind.y * 0.8);
    vec3 p = aSeed.xyz * uSize + v * uTime;
    p += vec3(sin(uTime * 0.9 + aSeed2.x * 6.283), sin(uTime * 0.7 + aSeed2.y * 6.283) * 0.3, cos(uTime * 0.8 + aSeed2.z * 6.283)) * 0.5;
    wp = wrapBox(p);
    psize = mix(0.02, 0.06, aSeed2.y) * uScale;
    rot = uTime * (aSeed2.w - 0.5) * 3.0;
    vData.y = aSeed.y;
    float glow = step(0.93, aSeed2.w);
    vec3 hot = vec3(1.6, 0.5, 0.1) * (0.6 + 0.4 * sin(uTime * 5.0 + aSeed.x * 30.0));
    col = vec4(mix(uColor * mix(0.6, 1.0, aSeed2.z), hot, glow), 0.85 * edgeFade(wp) * vttOpen(wp));`,
  spores: `
    float speed = mix(0.1, 0.35, aSeed.w);
    vec3 v = vec3(uWind.x * 0.2, speed, uWind.y * 0.2);
    vec3 p = aSeed.xyz * uSize + v * uTime;
    p += vec3(sin(uTime * 0.5 + aSeed2.x * 6.283), 0.0, cos(uTime * 0.45 + aSeed2.y * 6.283)) * 0.35;
    wp = wrapBox(p);
    float pulse = 0.5 + 0.5 * sin(uTime * (1.0 + aSeed2.z * 2.0) + aSeed.x * 40.0);
    psize = mix(0.02, 0.05, aSeed2.y) * uScale;
    float h = (wp.y - (uCenter.y - 0.5 * uSize.y)) / uSize.y;
    col = vec4(uColor * (1.5 + 3.0 * pulse), (0.4 + 0.6 * pulse) * smoothstep(0.0, 0.15, h) * (1.0 - smoothstep(0.75, 1.0, h)) * edgeFade(wp));`,
  sparkles: `
    vec3 p = aSeed.xyz * uSize + vec3(sin(uTime * 0.2 + aSeed2.x * 6.283), sin(uTime * 0.15 + aSeed2.y * 6.283) * 0.5, cos(uTime * 0.18 + aSeed2.z * 6.283)) * 0.6;
    p += vec3(uWind.x, 0.0, uWind.y) * uTime * 0.1;
    wp = wrapBox(p);
    float tw = pow(max(0.0, sin(uTime * (1.5 + aSeed2.w * 3.0) + aSeed.w * 60.0)), 12.0);
    psize = mix(0.04, 0.09, aSeed2.y) * uScale * (0.4 + 0.6 * tw);
    rot = 0.785 * aSeed2.z;
    col = vec4(mix(uColor, vec3(1.0), 0.4) * (2.0 + 8.0 * tw), tw * edgeFade(wp));`,
  motes: `
    vec3 p = aSeed.xyz * uSize;
    float ang = uTime * mix(0.2, 0.6, aSeed2.x) + aSeed2.y * 6.283;
    p += vec3(cos(ang), sin(uTime * 0.3 + aSeed2.z * 6.283) * 0.4, sin(ang)) * mix(0.3, 1.0, aSeed2.w);
    p.y += uTime * mix(0.03, 0.12, aSeed.w);
    wp = wrapBox(p);
    float pulse = 0.55 + 0.45 * sin(uTime * (2.0 + aSeed2.x * 3.0) + aSeed.x * 30.0);
    psize = mix(0.025, 0.06, aSeed2.y) * uScale;
    col = vec4(mix(uColor, vec3(0.35, 0.6, 1.0), aSeed2.z) * (2.0 + 3.0 * pulse), pulse * edgeFade(wp));`,
};

// Definição de cada camada.
// cap: máximo de instâncias; density: instâncias por m³ (ou m² se 'area') em emissores.
const LAYERS = {
  rain:      { main: 'rain', shape: 'streak', mode: 'STREAK', blend: 'normal', cap: 16000, density: 1.8, min: 80, color: '#b4c2d6', order: 10 },
  splash:    { main: 'splash', shape: 'ring', mode: 'GROUND', blend: 'normal', cap: 1800, density: 1.0, area: true, color: '#cfdcea', order: 10 },
  droplet:   { main: 'droplet', shape: 'streak', mode: 'STREAK', blend: 'normal', cap: 2500, density: 1.2, area: true, color: '#d6e2ef', order: 10 },
  snow:      { main: 'snow', shape: 'flake', mode: 'BILLBOARD', blend: 'normal', cap: 9000, density: 0.9, min: 60, color: '#ffffff', order: 10 },
  petals:    { main: 'petals', shape: 'petal', mode: 'BILLBOARD', blend: 'normal', cap: 1500, density: 0.25, min: 20, color: '#ffb3d1', order: 10 },
  leaves:    { main: 'leaves', shape: 'leaf', mode: 'BILLBOARD', blend: 'normal', cap: 1000, density: 0.15, min: 15, color: '#d0661f', order: 10 },
  ash:       { main: 'ash', shape: 'flake', mode: 'BILLBOARD', blend: 'normal', cap: 3000, density: 0.6, min: 30, color: '#8a8784', order: 10 },
  spores:    { main: 'spores', shape: 'hot', mode: 'BILLBOARD', blend: 'add', cap: 1200, density: 0.5, min: 20, color: '#7dffd0', order: 11 },
  sparkles:  { main: 'sparkles', shape: 'star', mode: 'BILLBOARD', blend: 'add', cap: 800, density: 0.4, min: 15, color: '#fff1a8', order: 11 },
  motes:     { main: 'motes', shape: 'hot', mode: 'BILLBOARD', blend: 'add', cap: 1000, density: 0.4, min: 20, color: '#b07aff', order: 11 },
  embers:    { main: 'embers', shape: 'hot', mode: 'BILLBOARD', blend: 'add', cap: 1500, density: 0.6, min: 30, color: '#ff7020', order: 11 },
  dust:      { main: 'dust', shape: 'soft', mode: 'BILLBOARD', blend: 'add', cap: 3000, density: 1.0, min: 40, color: '#d9cdb3', order: 11 },
  fog:       { main: 'fog', shape: 'fog', mode: 'BILLBOARD', blend: 'normal', cap: 500, density: 0.12, area: true, min: 6, color: '#c8d0d8', order: 9, map: 'fog' },
  fire:      { main: 'fire', shape: 'flame', mode: 'BILLBOARD', blend: 'add', cap: 400, density: 150, area: true, min: 40, color: '#ff5a10', order: 11, map: true },
  smoke:     { main: 'smoke', shape: 'cloud', mode: 'BILLBOARD', blend: 'normal', cap: 200, density: 40, area: true, min: 20, color: '#5a5a60', order: 9, map: true },
  sparks:    { main: 'sparks', shape: 'streak', mode: 'STREAK', blend: 'add', cap: 300, density: 60, area: true, min: 20, color: '#ffb040', order: 11 },
  magic:     { main: 'magic', shape: 'hot', mode: 'BILLBOARD', blend: 'add', cap: 600, density: 30, min: 30, color: '#9b5cff', order: 11 },
  fireflies: { main: 'fireflies', shape: 'hot', mode: 'BILLBOARD', blend: 'add', cap: 300, density: 0.3, min: 5, color: '#b8ff50', order: 11 },
};

// Efeito → camadas [nomeDaCamada, fatorDeContagem, usaCorDoUsuario]
const EFFECTS = {
  rain: [['rain', 1, true], ['splash', 1, false], ['droplet', 1, false]],
  petals: [['petals', 1, true]],
  leaves: [['leaves', 1, true]],
  ash: [['ash', 1, true]],
  spores: [['spores', 1, true]],
  sparkles: [['sparkles', 1, true]],
  motes: [['motes', 1, true]],
  snow: [['snow', 1, true]],
  embers: [['embers', 1, true]],
  dust: [['dust', 1, true]],
  groundfog: [['fog', 1, true]],
  fire: [['fire', 1, true], ['embers', 0.5, false], ['smoke', 0.25, false]],
  smoke: [['smoke', 1, true]],
  sparks: [['sparks', 1, true]],
  magic: [['magic', 1, true]],
  fireflies: [['fireflies', 1, true]],
};

/** Ids de efeitos suportados (clima global e emissores). */
export const WEATHER_TYPES = ['none', 'rain', 'snow', 'embers', 'dust', 'groundfog'];
export const EMITTER_EFFECTS = ['rain', 'snow', 'embers', 'dust', 'groundfog', 'fire', 'smoke', 'sparks', 'magic', 'fireflies', 'petals', 'leaves', 'ash', 'spores', 'sparkles', 'motes'];
export const EFFECT_LABELS = {
  none: 'Nenhum', rain: 'Chuva', snow: 'Neve', embers: 'Brasas', dust: 'Poeira',
  groundfog: 'Neblina rasteira', fire: 'Fogo', smoke: 'Fumaça', sparks: 'Faíscas',
  magic: 'Magia', fireflies: 'Vaga-lumes', petals: 'Pétalas', leaves: 'Folhas caindo',
  ash: 'Cinzas', spores: 'Esporos brilhantes', sparkles: 'Pó de fada', motes: 'Partículas arcanas',
};

/** Camadas ambientes globais (simultâneas) — use com setLayers([{ type, intensity }]). */
export const AMBIENT_LAYERS = [
  { id: 'fireflies', label: 'Vaga-lumes' },
  { id: 'magic', label: 'Partículas arcanas' },
  { id: 'petals', label: 'Pétalas de cerejeira' },
  { id: 'leaves', label: 'Folhas de outono' },
  { id: 'ash', label: 'Cinzas caindo' },
  { id: 'spores', label: 'Esporos brilhantes' },
  { id: 'sparkles', label: 'Pó de fada (brilhos)' },
  { id: 'embers', label: 'Brasas' },
  { id: 'dust', label: 'Poeira' },
  { id: 'groundfog', label: 'Neblina rasteira' },
  { id: 'snow', label: 'Neve' },
  { id: 'rain', label: 'Chuva' },
];
// tipo ambiente → efeito (camadas) quando o id difere
const AMBIENT_EFFECT = { magic: 'motes' };

// Caixa do clima global (largura, altura, profundidade) por tipo.
const GLOBAL_BOX = {
  rain: [40, 18, 40], snow: [40, 16, 40], embers: [30, 10, 30], dust: [24, 6, 24], groundfog: [40, 2, 40],
  fireflies: [30, 4, 30], magic: [30, 8, 30], motes: [30, 8, 30], petals: [36, 14, 36], leaves: [36, 14, 36],
  ash: [40, 16, 40], spores: [30, 6, 30], sparkles: [26, 6, 26],
};

// Geometria base do quad (compartilhada)
let _quad = null;
function quadGeometry() {
  if (!_quad) _quad = new THREE.PlaneGeometry(1, 1);
  return _quad;
}

function buildMaterial(layerName) {
  const def = LAYERS[layerName];
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uSize: { value: new THREE.Vector3(10, 10, 10) },
      uWind: { value: new THREE.Vector2() },
      uColor: { value: new THREE.Color(def.color) },
      uGround: { value: 0 },
      uScale: { value: 1 },
      uOpacity: { value: 1 },
      uLight: { value: 1 },
      uMap: { value: def.map === 'fog' ? getFogTexture() : def.map ? getCloudTexture() : null },
      // máscara de cobertura (objetos compartilhados com as superfícies: a mesma textura/área)
      uVttCover: SURF_U.uVttCover, uVttCoverArea: SURF_U.uVttCoverArea, uVttCoverDepth: SURF_U.uVttCoverDepth,
      uCovOn: { value: 0 },
    },
    vertexShader: VERT.replace('/*EFFECT*/', MAINS[def.main]),
    fragmentShader: FRAG.replace('/*SHAPE*/', SHAPES[def.shape]),
    defines: { ['MODE_' + def.mode]: '' },
    transparent: true,
    depthWrite: false,
    blending: def.blend === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
  return material;
}

function parseColor(c, fallback) {
  const col = new THREE.Color(fallback);
  if (c === undefined || c === null || c === '') return col;
  if (Array.isArray(c)) col.setRGB(c[0], c[1], c[2]);
  else col.set(c);
  return col;
}

/** Uma camada de partículas instanciadas. */
class ParticleLayer {
  constructor(layerName, cap) {
    this.name = layerName;
    this.def = LAYERS[layerName];
    this.cap = Math.max(1, Math.min(cap ?? this.def.cap, this.def.cap));
    const geo = new THREE.InstancedBufferGeometry();
    const q = quadGeometry();
    geo.index = q.index;
    geo.setAttribute('position', q.getAttribute('position'));
    const s1 = new Float32Array(this.cap * 4), s2 = new Float32Array(this.cap * 4);
    for (let i = 0; i < s1.length; i++) { s1[i] = Math.random(); s2[i] = Math.random(); }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s1, 4));
    geo.setAttribute('aSeed2', new THREE.InstancedBufferAttribute(s2, 4));
    geo.instanceCount = 0;
    this.geometry = geo;
    this.material = buildMaterial(layerName);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = this.def.order;
    this.mesh.name = 'particles:' + layerName;
    this.mesh.userData.noPick = true;
    this.mesh.matrixAutoUpdate = false;
  }
  setCount(n) { this.geometry.instanceCount = Math.max(0, Math.min(this.cap, Math.round(n))); }
  dispose() {
    // Não descarta index/position (compartilhados com o quad base).
    this.geometry.deleteAttribute('position');
    this.geometry.index = null;
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Instância de um efeito (global ou emissor): grupo de camadas. */
class ParticleEffect {
  constructor(effect, { global = false } = {}) {
    this.effect = effect;
    this.global = global;
    this.group = new THREE.Group();
    this.group.name = 'effect:' + effect;
    this.layers = [];
    for (const [name, factor, userColor] of EFFECTS[effect] || []) {
      const def = LAYERS[name];
      const layer = new ParticleLayer(name, global ? def.cap : Math.ceil(def.cap * Math.min(1, factor * 1.5)));
      layer.factor = factor;
      layer.userColor = userColor;
      layer.material.uniforms.uCovOn.value = global ? 1 : 0; // V5 (45): clima global respeita telhados
      this.layers.push(layer);
      this.group.add(layer.mesh);
    }
    this.center = new THREE.Vector3();
    this.size = new THREE.Vector3(10, 10, 10);
    this.intensity = 0.5;
  }

  /** Atualiza parâmetros (centro da caixa, tamanho, cor, vento, intensidade, chão). */
  configure({ center, size, color, wind, intensity, ground, scale }) {
    if (center) this.center.copy(center);
    if (size) this.size.set(size[0], size[1], size[2]);
    if (intensity !== undefined) this.intensity = Math.max(0, Math.min(1, intensity));
    for (const layer of this.layers) {
      const u = layer.material.uniforms;
      const def = layer.def;
      if (center) u.uCenter.value.copy(center);
      if (size) u.uSize.value.set(Math.max(0.1, size[0]), Math.max(0.1, size[1]), Math.max(0.1, size[2]));
      if (wind) u.uWind.value.set(wind[0] || 0, wind[1] || 0);
      if (ground !== undefined) u.uGround.value = ground;
      if (scale !== undefined) u.uScale.value = scale;
      if (color !== undefined && layer.userColor) u.uColor.value.copy(parseColor(color, def.color));
      // Contagem
      let n;
      if (this.global) {
        n = layer.cap * this.intensity * layer.factor;
      } else {
        const s = this.size;
        const amount = def.area ? s.x * s.z : s.x * s.y * s.z;
        n = Math.max(def.min || 1, amount * def.density) * this.intensity * layer.factor;
        if (this.intensity > 0) n = Math.max(n, Math.min(def.min || 1, layer.cap) * layer.factor);
      }
      layer.setCount(n);
    }
  }

  setTime(t) { for (const l of this.layers) l.material.uniforms.uTime.value = t; }

  dispose() {
    for (const l of this.layers) l.dispose();
    this.group.removeFromParent();
  }
}

/**
 * Clima global + emissores locais.
 *  new WeatherSystem(scene)
 *  .setWeather({ type, intensity, wind:[x,z] })
 *  .addEmitter(id, { effect, position:[x,y,z], size:[x,y,z], intensity, color })
 *  .update(dt, camera, elapsed, focus)
 * A caixa de um emissor tem a base em `position` (y) e se estende `size[1]` para cima.
 */
export class WeatherSystem {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'weather';
    this.root.userData.noPick = true;
    scene.add(this.root);
    this.weather = { type: 'none', intensity: 0.5, wind: [0.5, 0] };
    this.groundHeight = 0.02;
    this.global = null;
    this._globalCache = new Map(); // tipo → ParticleEffect (reaproveitado)
    this.emitters = new Map();     // id → { effect, opts }
    this.ambient = new Map();      // tipo → ParticleEffect (camadas ambientes ativas)
    this._ambientCache = new Map();
    this._layersKey = '';
    this.maxEmitterDistance = 90;
    this._focus = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
  }

  /** Altura do chão usada pelos respingos de chuva/neblina globais. */
  setGroundHeight(y) {
    this.groundHeight = y;
    if (this.global) this.global.configure({ ground: y });
    return this;
  }

  setWeather({ type, intensity, wind } = {}) {
    if (type !== undefined) this.weather.type = type || 'none';
    if (intensity !== undefined) this.weather.intensity = intensity;
    if (wind !== undefined) this.weather.wind = wind || [0, 0];
    const t = this.weather.type;
    if (this.global && this.global.effect !== t) {
      this.global.group.removeFromParent();
      this.global = null;
    }
    if (!this.global && t !== 'none' && EFFECTS[t] && GLOBAL_BOX[t]) {
      let fx = this._globalCache.get(t);
      if (!fx) {
        fx = new ParticleEffect(t, { global: true });
        this._globalCache.set(t, fx);
        if (this.lightLevel !== undefined) this.setLightLevel(this.lightLevel);
      }
      this.global = fx;
      this.root.add(fx.group);
    }
    if (this.global) {
      this.global.configure({
        size: GLOBAL_BOX[t], intensity: this.weather.intensity,
        wind: this.weather.wind, ground: this.groundHeight,
      });
      this.global.group.visible = this.weather.intensity > 0;
    }
    // Emissores herdam o vento global quando não definem o próprio
    for (const em of this.emitters.values()) if (!em.opts.wind) em.fx.configure({ wind: this.weather.wind });
    for (const fx of this.ambient.values()) fx.configure({ wind: this.weather.wind });
    return this;
  }

  /**
   * Camadas ambientes globais simultâneas que acompanham o foco da câmera
   * (vaga-lumes, pétalas, folhas, cinzas, esporos, brilhos, partículas arcanas…).
   * @param {{type:string, intensity?:number, color?:string}[]} list
   */
  setLayers(list = []) {
    const key = JSON.stringify((list || []).map(l => [l.type, +(l.intensity ?? 0.5).toFixed(3), l.color || '']));
    if (key === this._layersKey) return this;
    this._layersKey = key;
    const want = new Map();
    for (const l of list || []) {
      const eff = AMBIENT_EFFECT[l.type] || l.type;
      if (!EFFECTS[eff] || !GLOBAL_BOX[l.type]) continue;
      want.set(l.type, { ...l, eff });
    }
    for (const [type, fx] of this.ambient) {
      if (!want.has(type)) { fx.group.removeFromParent(); this.ambient.delete(type); }
    }
    for (const [type, l] of want) {
      let fx = this.ambient.get(type);
      if (!fx) {
        fx = this._ambientCache.get(type);
        if (!fx) { fx = new ParticleEffect(l.eff, { global: true }); this._ambientCache.set(type, fx); }
        this.ambient.set(type, fx);
        this.root.add(fx.group);
      }
      const intensity = Math.max(0, Math.min(1, l.intensity ?? 0.5));
      fx.configure({ size: GLOBAL_BOX[type], intensity, wind: this.weather.wind, ground: this.groundHeight, color: l.color || undefined });
      fx.group.visible = intensity > 0;
    }
    if (this.lightLevel !== undefined) this.setLightLevel(this.lightLevel);
    return this;
  }

  addEmitter(id, opts = {}) {
    this.removeEmitter(id);
    const effect = EFFECTS[opts.effect] ? opts.effect : 'fire';
    const fx = new ParticleEffect(effect, { global: false });
    const em = { fx, opts: { position: [0, 0, 0], size: [2, 2, 2], intensity: 0.7, ...opts, effect } };
    this.emitters.set(id, em);
    this.root.add(fx.group);
    this._configureEmitter(em);
    if (this.lightLevel !== undefined) this.setLightLevel(this.lightLevel);
    return this;
  }

  updateEmitter(id, partial = {}) {
    const em = this.emitters.get(id);
    if (!em) return this;
    if (partial.effect && partial.effect !== em.opts.effect) {
      return this.addEmitter(id, { ...em.opts, ...partial });
    }
    Object.assign(em.opts, partial);
    this._configureEmitter(em);
    return this;
  }

  removeEmitter(id) {
    const em = this.emitters.get(id);
    if (em) { em.fx.dispose(); this.emitters.delete(id); }
    return this;
  }

  _configureEmitter(em) {
    const o = em.opts;
    const p = o.position || [0, 0, 0];
    const s = o.size || [2, 2, 2];
    const center = new THREE.Vector3(p[0], p[1] + s[1] / 2, p[2]);
    em.center = center;
    em.fx.configure({
      center, size: s, intensity: o.intensity ?? 0.7, color: o.color,
      wind: o.wind || this.weather.wind, ground: p[1] + 0.02, scale: o.scale ?? 1,
    });
    em.fx.group.visible = o.visible !== false;
  }

  /**
   * @param {number} dt
   * @param {THREE.Camera} camera
   * @param {number} elapsed segundos
   * @param {THREE.Vector3} [focus] centro da área de clima (ex.: alvo da câmera)
   */
  update(dt, camera, elapsed, focus) {
    const t = elapsed % 7200; // mantém precisão do float no shader
    if (this.global) {
      const f = focus || (camera ? camera.position : this._tmp.set(0, 0, 0));
      const box = GLOBAL_BOX[this.global.effect];
      this._focus.set(f.x, this.groundHeight + box[1] / 2 - 0.02, f.z);
      if (this.global.effect === 'dust') this._focus.y = Math.max(this._focus.y, f.y);
      for (const l of this.global.layers) l.material.uniforms.uCenter.value.copy(this._focus);
      this.global.setTime(t);
    }
    if (this.ambient.size) {
      const f = focus || (camera ? camera.position : this._tmp.set(0, 0, 0));
      for (const [type, fx] of this.ambient) {
        const box = GLOBAL_BOX[type];
        const low = this.groundHeight + box[1] / 2 - 0.02;
        const cy = type === 'dust' || type === 'sparkles' || type === 'magic' ? Math.max(low, f.y) : low;
        for (const l of fx.layers) l.material.uniforms.uCenter.value.set(f.x, cy, f.z);
        fx.setTime(t);
      }
    }
    for (const em of this.emitters.values()) {
      em.fx.setTime(t);
      if (camera && em.opts.visible !== false) {
        em.fx.group.visible = camera.position.distanceTo(em.center) < this.maxEmitterDistance + Math.max(...em.opts.size);
      }
    }
  }

  /**
   * Nível de luz do ambiente (0..1): escurece camadas não-aditivas (chuva, neve, neblina,
   * fumaça) à noite. Camadas aditivas (brasas, fogo, magia) não são afetadas.
   */
  setLightLevel(level) {
    this.lightLevel = Math.max(0, level);
    // vaga-lumes (aditivos) fazem o contrário: só aparecem de verdade no escuro (de dia, 15%)
    const night = Math.min(1, Math.max(0.15, (1 - this.lightLevel) / 0.6));
    const apply = fx => {
      for (const l of fx.layers) {
        if (l.def.blend === 'normal') l.material.uniforms.uLight.value = this.lightLevel;
        else if (l.name === 'fireflies') l.material.uniforms.uLight.value = night;
      }
    };
    for (const fx of this._globalCache.values()) apply(fx);
    for (const fx of this._ambientCache.values()) apply(fx);
    for (const em of this.emitters.values()) apply(em.fx);
    return this;
  }

  clearEmitters() {
    for (const id of [...this.emitters.keys()]) this.removeEmitter(id);
  }

  dispose() {
    this.clearEmitters();
    for (const fx of this._globalCache.values()) fx.dispose();
    this._globalCache.clear();
    for (const fx of this._ambientCache.values()) fx.dispose();
    this._ambientCache.clear();
    this.ambient.clear();
    this.global = null;
    this.root.removeFromParent();
  }
}

// ================================================================ PARTÍCULAS DA NATUREZA (CPU, poucas)
/**
 * Folhas caindo (rodopiando com o vento), pétalas, gotas pingando dos galhos e torrões de neve
 * caindo de árvores sacudidas. Simuladas na CPU (até ~2000), desenhadas em 3 InstancedMesh.
 *   const np = new NatureParticles(scene);
 *   np.spawn('leaf'|'petal'|'drop'|'snow', x, y, z, { vx, vy, vz, size, color, ttl })
 *   np.update(dt, camera, windAt(x, z) → {dir, strength}, groundAt(x, z) → y)
 */
const NP_KINDS = {
  // folhas e pétalas pousam e ficam um tempo no chão (o montinho de cada árvore cresce embaixo — LeafLitter)
  leaf: { cap: 800, tex: 'leaf', size: 0.11, g: 0.55, drag: 2.2, flutter: 1.6, rest: 16, ttl: 26 },
  petal: { cap: 500, tex: 'leaf', size: 0.05, g: 0.35, drag: 2.6, flutter: 2.2, rest: 10, ttl: 20 },
  drop: { cap: 900, tex: 'drop', size: 0.035, g: 9.8, drag: 0.05, flutter: 0, rest: 0, ttl: 3 },
  snow: { cap: 700, tex: 'snow', size: 0.14, g: 7.5, drag: 0.4, flutter: 0, rest: 2.5, ttl: 6 },
  // V8 (V1): pólen (grão claro que sobe e deriva com o vento) e sementes de dente-de-leão (descem devagar, rodopiando no vento).
  // Mesmo material translúcido da gota (sem cor por instância): nenhum programa de shader novo. Emissor: mods/floraFx.js.
  pollen: { cap: 260, tex: 'snow', size: 0.03, g: -0.05, drag: 0.7, flutter: 0.5, rest: 0, ttl: 8, basic: true, bill: true, color: 0xfff1b0, opacity: 0.8 },
  seed: { cap: 160, tex: 'snow', size: 0.055, g: 0.35, drag: 1.2, flutter: 1.1, rest: 0, ttl: 13, basic: true, bill: true, color: 0xffffff, opacity: 0.9 },
};
function npTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  if (kind === 'leaf') {
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(32, 3); g.quadraticCurveTo(60, 26, 32, 61); g.quadraticCurveTo(4, 26, 32, 3); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 6); g.lineTo(32, 58); g.stroke();
  } else if (kind === 'drop') {
    const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = gr; g.fillRect(26, 0, 12, 64);
  } else {
    const gr = g.createRadialGradient(32, 32, 4, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class NatureParticles {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.name = 'natureParticles';
    this.root.userData.noAO = true;
    this.root.userData.noDepth = true;
    this.root.userData.noPick = true;
    scene.add(this.root);
    this.sets = {};
    const geo = new THREE.PlaneGeometry(1, 1);
    const texs = {};
    for (const [k, d] of Object.entries(NP_KINDS)) {
      const tex = texs[d.tex] || (texs[d.tex] = npTexture(d.tex));
      const mat = k === 'drop' || d.basic
        ? new THREE.MeshBasicMaterial({ map: tex, color: d.color ?? 0xbfd4ea, transparent: true, opacity: d.opacity ?? 0.55, depthWrite: false, side: THREE.DoubleSide })
        : new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.4, side: THREE.DoubleSide, emissive: k === 'snow' ? 0x707884 : 0x000000 });
      mat.userData.noWeather = true; mat.userData.noToon = true;
      const mesh = new THREE.InstancedMesh(geo, mat, d.cap);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (k !== 'drop') { mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(d.cap * 3), 3); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      mesh.raycast = () => { };
      mesh.userData.noAO = true;
      this.root.add(mesh);
      this.sets[k] = { d, mesh, n: 0, P: new Float32Array(d.cap * 16) }; // px py pz vx vy vz rx ry rz sx sy sz age ttl size rest
    }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    this.colors = { leaf: [], petal: [], snow: [] };
  }

  spawn(kind, x, y, z, o = {}) {
    const S = this.sets[kind];
    if (!S) return;
    let i = S.n;
    if (i >= S.d.cap) i = Math.floor(Math.random() * S.d.cap); else S.n++;
    const P = S.P, b = i * 16;
    P[b] = x; P[b + 1] = y; P[b + 2] = z;
    P[b + 3] = o.vx ?? (Math.random() - 0.5) * 0.4; P[b + 4] = o.vy ?? 0; P[b + 5] = o.vz ?? (Math.random() - 0.5) * 0.4;
    P[b + 6] = Math.random() * 6.3; P[b + 7] = Math.random() * 6.3; P[b + 8] = Math.random() * 6.3;
    P[b + 9] = (Math.random() - 0.5) * 6; P[b + 10] = (Math.random() - 0.5) * 6; P[b + 11] = (Math.random() - 0.5) * 6;
    P[b + 12] = 0; P[b + 13] = o.ttl ?? S.d.ttl * (0.7 + Math.random() * 0.6); P[b + 14] = (o.size ?? S.d.size) * (0.7 + Math.random() * 0.6); P[b + 15] = 0;
    if (S.mesh.instanceColor) { this._c.set(o.color ?? '#ffffff'); S.mesh.setColorAt(i, this._c); S.mesh.instanceColor.needsUpdate = true; }
  }

  /** Vários de uma vez numa região (copa de árvore). */
  burst(kind, cx, cy, cz, radius, height, count, o = {}) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * radius;
      const col = Array.isArray(o.colors) ? o.colors[(Math.random() * o.colors.length) | 0] : o.color;
      this.spawn(kind, cx + Math.cos(a) * r, cy + (Math.random() - 0.3) * height, cz + Math.sin(a) * r, { ...o, color: col });
    }
  }

  get active() { let n = 0; for (const s of Object.values(this.sets)) n += s.n; return n; }

  update(dt, camera, windAt, groundAt) {
    dt = Math.min(dt, 0.05);
    const m = this._m, q = this._q, e = this._e, p = this._p, sc = this._s;
    const camYaw = camera ? Math.atan2(camera.position.x, camera.position.z) : 0;
    for (const [kind, S] of Object.entries(this.sets)) {
      const P = S.P, d = S.d;
      let i = 0;
      while (i < S.n) {
        const b = i * 16;
        P[b + 12] += dt;
        if (P[b + 12] > P[b + 13]) { // morre: troca pelo último
          const last = (S.n - 1) * 16;
          if (b !== last) { P.copyWithin(b, last, last + 16); if (S.mesh.instanceColor) { S.mesh.getColorAt(S.n - 1, this._c); S.mesh.setColorAt(i, this._c); } }
          S.n--;
          continue;
        }
        const resting = P[b + 15] > 0;
        if (!resting) {
          const w = windAt ? windAt(P[b], P[b + 2]) : null;
          const wx = w ? w.dir[0] * w.strength : 0, wz = w ? w.dir[1] * w.strength : 0;
          // arrasto em direção ao vento + gravidade (folhas: velocidade terminal baixa e balanço)
          P[b + 3] += ((wx * 1.2) - P[b + 3]) * Math.min(1, d.drag * dt);
          P[b + 5] += ((wz * 1.2) - P[b + 5]) * Math.min(1, d.drag * dt);
          P[b + 4] -= d.g * dt;
          if (d.flutter) {
            const term = -0.6 - Math.random() * 0.2;
            if (P[b + 4] < term) P[b + 4] += (term - P[b + 4]) * Math.min(1, 4 * dt);
            P[b + 3] += Math.sin(P[b + 12] * 3.1 + b) * d.flutter * dt;
            P[b + 5] += Math.cos(P[b + 12] * 2.7 + b) * d.flutter * dt;
            P[b + 6] += P[b + 9] * dt; P[b + 7] += P[b + 10] * dt; P[b + 8] += P[b + 11] * dt;
          }
          P[b] += P[b + 3] * dt; P[b + 1] += P[b + 4] * dt; P[b + 2] += P[b + 5] * dt;
          const gy = groundAt ? groundAt(P[b], P[b + 2]) : 0;
          if (P[b + 1] <= gy + 0.02) {
            P[b + 1] = gy + 0.02;
            if (d.rest > 0) { P[b + 15] = 1; P[b + 13] = Math.min(P[b + 13], P[b + 12] + d.rest); P[b + 6] = Math.PI / 2; P[b + 8] = 0; }
            else P[b + 13] = P[b + 12]; // gota: some ao tocar o chão
          }
        }
        // matriz
        p.set(P[b], P[b + 1], P[b + 2]);
        const fade = Math.min(1, (P[b + 13] - P[b + 12]) * 2);
        const s = P[b + 14] * fade;
        if (kind === 'drop') { e.set(0, camYaw, 0); sc.set(s, s * 9, s); }
        else if (kind === 'snow') { e.set(-Math.PI / 2, 0, P[b + 8]); sc.set(s, s, s); if (!resting) e.set(0, camYaw, 0); }
        else if (d.bill) { const s2 = s * Math.min(1, P[b + 12] * 1.5); e.set(0, camYaw, 0); sc.set(s2, s2, s2); } // V8 (V1): pólen/sementes: entra e sai suave
        else { e.set(P[b + 6], P[b + 7], P[b + 8]); sc.set(s, s, s); }
        q.setFromEuler(e);
        m.compose(p, q, sc);
        S.mesh.setMatrixAt(i, m);
        i++;
      }
      S.mesh.count = S.n;
      S.mesh.visible = S.n > 0;
      if (S.n) { S.mesh.instanceMatrix.needsUpdate = true; if (S.mesh.instanceColor) S.mesh.instanceColor.needsUpdate = true; }
    }
  }

  dispose() { this.root.removeFromParent(); for (const S of Object.values(this.sets)) { S.mesh.material.map?.dispose(); S.mesh.material.dispose(); S.mesh.dispose(); } }
}
