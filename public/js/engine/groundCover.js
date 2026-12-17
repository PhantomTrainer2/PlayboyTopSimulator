// Cobertura do chão sincronizada pelo relógio do servidor:
//  - NEVE que acumula aos poucos (manchas → camada contínua → montes/derivas até maxHeight),
//    com rastros dos tokens que afundam a neve e são recobertos enquanto neva; derrete ao desligar.
//  - CHÃO MOLHADO: escurecimento + poças que crescem com a chuva, com anéis de gotas e reflexo do céu;
//    seca devagar ao desligar.
// Tudo é calculado na GPU a partir de ruído determinístico (mesmo resultado em todos os clientes).
// Segue o relevo do terreno (engine/terrain.js) quando houver um.
import * as THREE from 'three';

const SNOW_DEFAULTS = { enabled: false, maxHeight: 0.25, accumulateMinutes: 6, startedAt: 0, falling: true };
const WET_DEFAULTS = { enabled: false, startedAt: 0, rain: 0 };
const MELT_SECONDS = 60;    // neve derrete em ~1 min
const DRY_SECONDS = 120;    // chão seca em ~2 min
const WET_SECONDS = 90;     // poças completas em ~1,5 min de chuva
const REFILL_SECONDS = 90;  // rastro some em ~1,5 min enquanto neva
const EDGE = 2.0;           // borda suave da área (m)

// ------------------------------------------------------------------ GLSL comum
const GC_COMMON = /* glsl */`
uniform float uAmount, uMaxH, uWet, uRain, uGcTime, uGlint, uLift;
uniform vec3 uSky;
uniform vec4 uArea;      // minX, minZ, size, 1/size
uniform sampler2D uTrail;
uniform sampler2D uTerrH;
uniform vec4 uTerr;      // tMinX, tMinZ, tSize, ativo
uniform vec2 uTerrR;     // hRange, hOffset
float gcHash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float gcNoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gcHash(i), gcHash(i + vec2(1.0, 0.0)), u.x), mix(gcHash(i + vec2(0.0, 1.0)), gcHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float gcFbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * gcNoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v / 0.9375; }
float gcGround(vec2 w){
  if (uTerr.w < 0.5) return 0.0;
  vec2 uv = (w - uTerr.xy) / uTerr.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(uTerrH, uv).r * uTerrR.x + uTerrR.y;
}
float gcEdge(vec2 w){ vec2 d = min(w - uArea.xy, uArea.xy + uArea.z - w); return smoothstep(0.0, ${EDGE.toFixed(1)}, min(d.x, d.y)); }
float gcTrail(vec2 w){ return texture2D(uTrail, (w - uArea.xy) * uArea.w).r; }
// cobertura em manchas que se espalham conforme acumula
float gcCover(vec2 w){
  float n = 0.6 * gcFbm(w * 0.11) + 0.4 * gcFbm(w * 0.45 + 17.0);
  float t = 1.05 - uAmount * 1.35;
  return smoothstep(t, t + 0.2, n);
}
float gcSnowH(vec2 w){
  float m = gcCover(w);
  float d = smoothstep(0.25, 0.8, gcFbm(w * 0.19 + vec2(5.2, 1.3)));
  float h = uMaxH * uAmount * m * (0.25 + 0.75 * d * d + 0.06 * gcNoise(w * 3.1));
  return min(h, uMaxH) * (1.0 - 0.85 * gcTrail(w)) * gcEdge(w);
}
float gcPuddle(vec2 w){
  float n = gcFbm(w * 0.23 + vec2(31.0, 7.0));
  float t = 1.0 - uWet * 0.42;
  return smoothstep(t, t + 0.06, n) * gcEdge(w) * smoothstep(0.15, 0.4, uWet);
}
// gradiente dos anéis de gotas (duas grades deslocadas)
vec2 gcRipples(vec2 w){
  vec2 g = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 p = w * 2.2 + float(k) * vec2(0.37, 0.71);
    vec2 c = floor(p) + float(k) * 13.1;
    vec2 f = fract(p);
    float r = gcHash(c);
    vec2 ctr = 0.25 + 0.5 * vec2(gcHash(c + 3.7), gcHash(c + 9.1));
    float t = fract(uGcTime * (0.9 + 0.4 * r) + r);
    vec2 d = f - ctr;
    float dist = max(length(d), 1e-4);
    float x = (dist - t * 0.45) / 0.045;
    float h = exp(-x * x) * (1.0 - t) * (1.0 - t) * step(r, 0.85);
    g += (-2.0 * x / 0.045 * h * 0.008 * 2.2) * (d / dist);
  }
  return g;
}
varying vec2 vGcW;
// V5 (45): neve acumulada/poças só ao ar livre (máscara de cobertura vista de cima — groundCover.CoverMask)
uniform sampler2D uVttCover; uniform vec4 uVttCoverArea; uniform vec3 uVttCoverDepth;
float gcOpen(vec3 w){
  if (uVttCoverDepth.z < 0.5) return 1.0;
  vec2 uv = (w.xz - uVttCoverArea.xy) / uVttCoverArea.z;
  uv.y = 1.0 - uv.y;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  float d = texture2D(uVttCover, uv).r;
  if (d > 0.9999) return 1.0;
  float top = uVttCoverArea.w - (uVttCoverDepth.x + d * uVttCoverDepth.y);
  return smoothstep(-0.7, -0.3, w.y - top);
}
`;

// Viés de profundidade AO LONGO DO RAIO da câmera (não muda a posição na tela): a neve/poças ficam
// sempre na frente do chão/terreno, mesmo longe (precisão de profundidade baixa) — corrige o "pisca"
// e as manchas que apareciam conforme a distância/ângulo da câmera.
const GC_DEPTH_BIAS = /* glsl */`{ vec3 gcWp = (modelMatrix * vec4(transformed, 1.0)).xyz; transformed += (cameraPosition - gcWp) * 0.0012; }`;

// ------------------------------------------------------------------ ruído espelhado em JS (heightAt)
const fract = x => x - Math.floor(x);
function hash(px, py) {
  let x = fract(px * 0.1031), y = fract(py * 0.1031), z = x;
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d; y += d; z += d;
  return fract((x + y) * z);
}
function vnoise(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
function fbm(px, py) {
  let v = 0, a = 0.5;
  for (let i = 0; i < 4; i++) { v += a * vnoise(px, py); px = px * 2.03 + 1.7; py = py * 2.03 + 9.2; a *= 0.5; }
  return v / 0.9375;
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const nextPow2 = v => 2 ** Math.round(Math.log2(Math.max(1, v)));

// ================================================================ SUPERFÍCIES (molhado / neve em tudo)
/**
 * Uniforms globais do clima nas superfícies: qualquer material Standard/Lambert/Phong/Toon é "remendado"
 * (patchSurfaceShader) para escurecer/brilhar com a chuva e embranquecer com a neve as faces voltadas
 * para cima — só AO AR LIVRE (máscara de cobertura vista de cima: telhados e copas protegem).
 */
export const SURF_U = {
  uVttWet: { value: 0 },          // 0..1 chuva acumulada nas superfícies
  uVttSnow: { value: 0 },         // 0..1 neve acumulada nas superfícies
  uVttSkyCol: { value: new THREE.Color(0.5, 0.56, 0.65) },
  uVttCover: { value: null },     // profundidade vista de cima (DepthTexture)
  uVttCoverArea: { value: new THREE.Vector4(0, 0, 1, 0) },   // minX, minZ, tamanho, topo da câmera
  uVttCoverDepth: { value: new THREE.Vector3(0, 1, 0) },     // near, far-near, ativo
  uVttOutdoor: { value: 1 },      // valor sem máscara (céu aberto = 1, interior = 0)
  // V8 (B2, 2.3e): até 16 pontos molhados locais (onde o jato da mangueira caiu/bateu): xyz do centro + raio atual (m). Independe da chuva.
  // O uniform entra no shader desde o carregamento (como uVttWet): ligar/desligar/mover é só mudar valores — nunca recompila.
  uVttWetSpots: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, -9999, 0, 0)) },
  uVttWetSpotN: { value: 0 },
};

export const SURF_GLSL = /* glsl */`
uniform float uVttWet, uVttSnow, uVttOutdoor;
uniform vec4 uVttWetSpots[16];
uniform float uVttWetSpotN;
uniform vec3 uVttSkyCol;
uniform sampler2D uVttCover;
uniform vec4 uVttCoverArea;
uniform vec3 uVttCoverDepth;
float vttH21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vttN2(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(vttH21(i), vttH21(i + vec2(1.0, 0.0)), u.x), mix(vttH21(i + vec2(0.0, 1.0)), vttH21(i + vec2(1.0, 1.0)), u.x), u.y); }
// 1 = ao ar livre (chuva/neve alcançam), 0 = coberto (telhado, copa, interior)
float vttOutdoorAt(vec3 w, vec3 n) {
  #ifdef VTT_NO_COVER
  return uVttOutdoor;
  #else
  if (uVttCoverDepth.z < 0.5) return uVttOutdoor;
  vec2 p = w.xz + n.xz * 0.45;
  vec2 uv = (p - uVttCoverArea.xy) / uVttCoverArea.z;
  uv.y = 1.0 - uv.y;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return uVttOutdoor;
  // 2 amostras em diagonal (bordas suaves sob beirais e copas, sem "quadradinhos")
  float px = 0.5 / 256.0;
  float t0 = uVttCoverArea.w - (uVttCoverDepth.x + texture2D(uVttCover, uv - px).r * uVttCoverDepth.y);
  float t1 = uVttCoverArea.w - (uVttCoverDepth.x + texture2D(uVttCover, uv + px).r * uVttCoverDepth.y);
  return 0.5 * (smoothstep(-0.45, -0.12, w.y - t0) + smoothstep(-0.45, -0.12, w.y - t1));
  #endif
}
`;

/** Trecho do fragment shader (depois de emissivemap_fragment): molhado + neve. */
const SURF_FRAG = /* glsl */`
#ifndef VTT_SNOW_UP
#define VTT_SNOW_UP 0.42
#endif
#ifndef VTT_SNOW_MUL
#define VTT_SNOW_MUL 1.0
#endif
#ifndef VTT_WET_SHEEN
#define VTT_WET_SHEEN 1.0
#endif
#ifndef VTT_NO_WEATHER
if (uVttWet + uVttSnow > 0.002) {
  vec3 vttW = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition;
  vec3 vttNw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  float vttOut = vttOutdoorAt(vttW, vttNw);
  float vttUp = clamp(vttNw.y, 0.0, 1.0);
  if (uVttSnow > 0.002) {
    float n = vttN2(vttW.xz * 1.9) * 0.6 + vttN2(vttW.xz * 7.3) * 0.4;
    float m = smoothstep(VTT_SNOW_UP, VTT_SNOW_UP + 0.36, vttUp + (n - 0.5) * 0.45) * smoothstep(0.0, 0.6, uVttSnow * 1.2 - n * 0.35) * vttOut * (VTT_SNOW_MUL);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.85, 0.93), m);
    #ifdef STANDARD
      roughnessFactor = mix(roughnessFactor, 0.8, m);
      metalnessFactor = mix(metalnessFactor, 0.0, m);
    #endif
  }
  if (uVttWet > 0.002) {
    float wk = uVttWet * vttOut * (0.5 + 0.5 * vttUp) * (0.85 + 0.3 * vttN2(vttW.xz * 0.9));
    wk = clamp(wk, 0.0, 1.0);
    diffuseColor.rgb *= 1.0 - 0.42 * wk;
    #ifdef STANDARD
      roughnessFactor = mix(roughnessFactor, 0.1 + 0.3 * (1.0 - vttUp), wk * 0.85);
    #endif
    float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
    totalEmissiveRadiance += uVttSkyCol * (0.02 + 0.35 * fr) * wk * (0.3 + 0.7 * vttUp) * VTT_WET_SHEEN;
  }
}
// V8 (B2, 2.3e): molhado local do jato (fachadas, janelas, chão) — porta própria, vale com o tempo seco; borda suave com ruído
if (uVttWetSpotN > 0.5) {
  vec3 vttSW = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition;
  float vttSk = 0.0;
  for (int i = 0; i < 16; i++) {
    if (float(i) >= uVttWetSpotN) break;
    vec4 sp = uVttWetSpots[i];
    float dd = length(vttSW - sp.xyz);
    if (dd < sp.w * 1.25) {
      float nn = vttN2(vec2(vttSW.x + vttSW.z, vttSW.y * 1.7) * 2.3 + sp.xz * 0.31);
      float rr = sp.w * (0.8 + 0.4 * nn);
      vttSk = max(vttSk, 1.0 - smoothstep(rr * 0.5, rr, dd));
    }
  }
  if (vttSk > 0.002) {
    diffuseColor.rgb *= 1.0 - 0.5 * vttSk;
    #ifdef STANDARD
      roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.1), vttSk * 0.9);
    #endif
    float vttFr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
    totalEmissiveRadiance += uVttSkyCol * (0.03 + 0.3 * vttFr) * vttSk * VTT_WET_SHEEN;
  }
}
#endif
`;

const PATCHABLE = m => !!m && !m.isShaderMaterial && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial);

/** Remenda um shader (onBeforeCompile) com o clima das superfícies. Chame dentro do onBeforeCompile próprio. */
export function patchSurfaceShader(shader, material) {
  if (!PATCHABLE(material) || material.userData?.noWeather) return false;
  if (!shader.fragmentShader.includes('#include <emissivemap_fragment>') || !shader.fragmentShader.includes('vViewPosition')) return false;
  if (shader.fragmentShader.includes('vttOutdoorAt(')) return true;
  Object.assign(shader.uniforms, SURF_U);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + SURF_GLSL)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + SURF_FRAG);
  return true;
}

/**
 * Máscara de cobertura: profundidade da cena vista de cima (ortográfica) em volta do foco.
 * Telhados, pisos superiores e copas de árvore protegem da chuva/neve. Refeita quando o foco anda
 * ou a cena muda (barato: ~1 render de profundidade de vez em quando).
 */
let _gc = null, _scenes = null; // V9 (1.4c): usados por snowLift (efeitos de área, anéis, sigilos, decals)

/**
 * V9 (1.4c): elevação (m) que um indicador/decal/anel de chão em (x, z) precisa para não ficar enterrado na neve acumulada.
 * y = altura do ponto (opcional): só ao rés do chão (em cima de objeto/andar de cima não há neve) e ao ar livre (a neve some sob
 * telhado). r = raio da marca (olha a borda: encosta e neve mais alta). Barato; quem chama a cada quadro deve limitar a frequência.
 */
export function snowLift(x, z, y = null, r = 0) {
  const gc = _gc;
  if (!gc || gc.snowAmount < 0.01) return 0;
  // cache curto (0,4 s) por célula de 0,25 m: pré-visualizações que pedem a mesma altura todo quadro não repetem a conta nem o raio
  const now = performance.now(), key = Math.round(x * 4) + ',' + Math.round(z * 4) + ',' + Math.round(r * 2) + ',' + (y == null ? 'n' : Math.round(y * 4));
  const hit = _liftCache.get(key);
  if (hit && now - hit.t < 400) return hit.v;
  let lift = gc.liftAt(x, z, r);
  if (lift > 0 && y != null) {
    const maxH = gc.snow.maxHeight || gc._lastMaxH || 0.25;
    if (y - gc.groundAt(x, z) > maxH + 0.45) lift = 0; // no alto / outro andar
    else { try { if ((_scenes?.surfaceHeightAt?.(x, z, y + 8) ?? -9) > y + 1.2) lift = 0; } catch { /* sem consulta: assume ar livre */ } } // sob telhado a neve não existe
  }
  if (_liftCache.size > 300) _liftCache.clear();
  _liftCache.set(key, { t: now, v: lift });
  return lift;
}
const _liftCache = new Map();

const _masks = new WeakMap(); // V5 (45): UMA máscara por cena (natureza, clima e partículas usam a mesma)
export class CoverMask {
  constructor(renderer, scene) {
    const ex = _masks.get(scene);
    if (ex) return ex;
    _masks.set(scene, this);
    this.renderer = renderer;
    this.scene = scene;
    this.size = 96;
    this.res = 256;
    const dt = new THREE.DepthTexture(this.res, this.res);
    dt.type = THREE.UnsignedIntType;
    dt.minFilter = dt.magFilter = THREE.NearestFilter;
    this.rt = new THREE.WebGLRenderTarget(this.res, this.res, { depthTexture: dt, depthBuffer: true });
    this.cam = new THREE.OrthographicCamera(-this.size / 2, this.size / 2, this.size / 2, -this.size / 2, 0.5, 120);
    this.cam.up.set(0, 0, -1);
    this.mat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    this.center = new THREE.Vector2(1e9, 1e9);
    this.dirty = true;
    this.enabled = false;
    this._t = 0;
  }

  /** Atualiza se preciso. hide(o) → true para objetos que não cobrem (tokens, partículas, ajudantes). */
  update(dt, focus, hide) {
    this._t += dt;
    const step = this.size * 0.2;
    if (Math.hypot(focus.x - this.center.x, focus.z - this.center.y) > step) this.dirty = true;
    if (!this.dirty || this._t < 0.35) return;
    this._t = 0;
    this.dirty = false;
    const cx = Math.round(focus.x / step) * step, cz = Math.round(focus.z / step) * step;
    this.center.set(cx, cz);
    const top = 60;
    this.cam.position.set(cx, top, cz);
    this.cam.lookAt(cx, 0, cz);
    this.cam.updateMatrixWorld();
    this.cam.updateProjectionMatrix();
    const r = this.renderer, sc = this.scene;
    const hidden = [];
    // esconde só objetos DESENHÁVEIS (nunca grupos/luzes: mudar a contagem de luzes faria todos os
    // materiais reavaliarem o programa no próximo quadro)
    const walk = (o, skip) => {
      if (!o.visible) return;
      // telhado/andar escondido pelo mestre ("só sombra", engine/levels.js) continua cobrindo: esconder o telhado
      // para ver dentro não pode deixar a chuva/neve entrar na casa (V5, 45)
      const shadowOnly = !!o.material?.userData?.shadowOnly;
      const flag = skip || o.userData.helper || (o.userData.noDepth && !shadowOnly) || o.userData.isSky || o.userData.isWater || o.userData.noCover || hide?.(o);
      if ((o.isMesh || o.isPoints || o.isSprite || o.isLine) && (flag || o.isPoints || o.isSprite || o.isLine || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender)) { o.visible = false; hidden.push(o); }
      for (const c of o.children) walk(c, flag);
    };
    walk(sc, false);
    const prevO = sc.overrideMaterial, prevBg = sc.background, prevRT = r.getRenderTarget();
    const prevShadow = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    sc.overrideMaterial = this.mat;
    sc.background = null;
    try {
      r.setRenderTarget(this.rt);
      r.clear();
      r.render(sc, this.cam);
    } finally { // um erro no meio não pode deixar a cena escondida/com material de profundidade
      r.setRenderTarget(prevRT);
      sc.overrideMaterial = prevO; sc.background = prevBg;
      r.shadowMap.autoUpdate = prevShadow;
      for (const o of hidden) o.visible = true;
    }
    SURF_U.uVttCover.value = this.rt.depthTexture;
    SURF_U.uVttCoverArea.value.set(cx - this.size / 2, cz - this.size / 2, this.size, top);
    SURF_U.uVttCoverDepth.value.set(this.cam.near, this.cam.far - this.cam.near, 1);
    this.enabled = true;
  }

  dispose() { this.rt.dispose(); this.mat.dispose(); }
}

function patchMaterial(mat, uniforms, key, vert, frag) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + GC_COMMON);
    for (const [a, b] of vert) sh.vertexShader = sh.vertexShader.replace(a, b);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GC_COMMON);
    for (const [a, b] of frag) sh.fragmentShader = sh.fragmentShader.replace(a, b);
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * Camada de chão (neve, rastros, chão molhado, poças).
 *  const gc = new GroundCover(scene);
 *  gc.setArea({ minX, minZ, size });
 *  gc.setSnow({ enabled, maxHeight, accumulateMinutes, startedAt });
 *  gc.setWet({ enabled, startedAt, rain });
 *  gc.update(dt, elapsed, serverNow, camera)  // a cada quadro
 */
export class GroundCover {
  constructor(scene, renderer = null) {
    this.scene = scene;
    this.renderer = renderer;
    this.root = new THREE.Group();
    this.root.name = 'groundCover';
    this.root.userData.noAO = true;
    this.root.userData.noDepth = true;
    this.root.userData.noPick = true;
    scene.add(this.root);

    this.area = null;
    this.snow = { ...SNOW_DEFAULTS };
    this.wet = { ...WET_DEFAULTS };
    this.snowAmount = 0;
    this.wetAmount = 0;
    this._clock = 0;
    this._melt = null;
    this._dry = null;
    this._snowKey = ''; this._wetKey = '';
    this._refillAcc = 0;
    this._uploadAcc = 0;
    this._terr = null;

    const emptyTerr = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
    emptyTerr.needsUpdate = true;
    this._emptyTerr = emptyTerr;
    this.u = {
      uAmount: { value: 0 }, uMaxH: { value: 0.25 }, uWet: { value: 0 }, uRain: { value: 0 },
      uGcTime: { value: 0 }, uGlint: { value: 1 }, uLift: { value: 0 },
      uSky: { value: new THREE.Color(0.55, 0.62, 0.72) },
      uArea: { value: new THREE.Vector4(-50, -50, 100, 0.01) },
      uTrail: { value: null },
      uTerrH: { value: emptyTerr }, uTerr: { value: new THREE.Vector4(0, 0, 1, 0) }, uTerrR: { value: new THREE.Vector2(1, 0) },
      // máscara de cobertura (os mesmos objetos das superfícies)
      uVttCover: SURF_U.uVttCover, uVttCoverArea: SURF_U.uVttCoverArea, uVttCoverDepth: SURF_U.uVttCoverDepth,
    };

    // --- neve (PBR com deslocamento no vertex shader → recebe sombra, névoa e luzes da cena)
    this.snowMat = new THREE.MeshStandardMaterial({ color: 0xe2e9f2, roughness: 0.78, metalness: 0, envMapIntensity: 0.55, transparent: true, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    patchMaterial(this.snowMat, this.u, 'gc-snow-2', [
      ['#include <beginnormal_vertex>', /* glsl */`
        vec2 gcW = (modelMatrix * vec4(position, 1.0)).xz;
        vGcW = gcW;
        float gcG0 = gcGround(gcW);
        float gcH0 = gcSnowH(gcW);
        const float gcE = 0.2;
        float gcHx = gcSnowH(gcW + vec2(gcE, 0.0)) + gcGround(gcW + vec2(gcE, 0.0)) - gcG0;
        float gcHz = gcSnowH(gcW + vec2(0.0, gcE)) + gcGround(gcW + vec2(0.0, gcE)) - gcG0;
        vec3 objectNormal = normalize(vec3(-(gcHx - gcH0) / gcE, 1.0, -(gcHz - gcH0) / gcE));
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`],
      ['#include <begin_vertex>', 'vec3 transformed = vec3(position); transformed.y += gcG0 + gcH0 + uLift;\n' + GC_DEPTH_BIAS],
    ], [
      ['#include <color_fragment>', /* glsl */`#include <color_fragment>
        float gcM = gcCover(vGcW);
        float gcDn = 0.45 * gcNoise(vGcW * 7.3) + 0.35 * gcFbm(vGcW * 0.33 + 4.0) + 0.2 * gcNoise(vGcW * 23.0);
        float gcDust = smoothstep(0.0, 0.3, uAmount) * smoothstep(0.62 - uAmount * 0.5, 0.82 - uAmount * 0.5, gcDn) * 0.55;
        float gcA = clamp(max(gcM, gcDust), 0.0, 1.0) * gcEdge(vGcW);
        float gcTr = gcTrail(vGcW);
        float gcThin = 1.0 - smoothstep(0.03, 0.18, uAmount * uMaxH * gcM);
        gcA *= 1.0 - 0.85 * gcTr * gcThin;
        gcA *= gcOpen((vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.79, 0.88), gcTr * (1.0 - gcThin * 0.5));
        diffuseColor.a *= gcA;
        if (diffuseColor.a < 0.01) discard;`],
      ['#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        {
          float gcR = gcHash(floor(vGcW * 38.0));
          float gcTw = step(0.985, gcR) * pow(max(0.0, sin(dot(normalize(vViewPosition), vec3(41.0, 23.0, 37.0)) + gcR * 80.0)), 12.0);
          totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * gcTw * uGlint * diffuseColor.a * (1.0 - gcTr);
        }`],
    ]);

    // --- escurecimento do chão molhado (multiplica o que já foi desenhado)
    this.darkMat = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: GC_COMMON + /* glsl */`
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vGcW = wp.xz;
          wp.y += gcGround(wp.xz) + uLift;
          wp.xyz += (cameraPosition - wp.xyz) * 0.0012;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: GC_COMMON + /* glsl */`
        void main(){
          float n = gcFbm(vGcW * 0.5 + 3.0);
          float m = uWet * (0.6 + 0.4 * n) * gcEdge(vGcW);
          gl_FragColor = vec4(vec3(1.0 - 0.42 * m), 1.0);
        }`,
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });

    // --- poças (reflexo PBR + anéis de gotas)
    this.puddleMat = new THREE.MeshStandardMaterial({ color: 0x15191d, roughness: 0.04, metalness: 0, envMapIntensity: 1.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 });
    patchMaterial(this.puddleMat, this.u, 'gc-puddle-2', [
      ['#include <begin_vertex>', /* glsl */`
        vec3 transformed = vec3(position);
        vec2 gcW = (modelMatrix * vec4(position, 1.0)).xz;
        vGcW = gcW;
        float gcG0 = gcGround(gcW);
        float gcSl = abs(gcGround(gcW + vec2(0.3, 0.0)) - gcG0) + abs(gcGround(gcW + vec2(0.0, 0.3)) - gcG0);
        vGcFlat = 1.0 - smoothstep(0.01, 0.04, gcSl);
        transformed.y += gcG0 + uLift;
        ${GC_DEPTH_BIAS}`],
      ['#include <common>', '#include <common>\nvarying float vGcFlat;'],
    ], [
      ['#include <common>', '#include <common>\nvarying float vGcFlat;'],
      ['#include <color_fragment>', /* glsl */`#include <color_fragment>
        float gcP = gcPuddle(vGcW) * vGcFlat * gcOpen((vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition);
        diffuseColor.a *= smoothstep(0.0, 0.5, gcP) * 0.92;
        if (diffuseColor.a < 0.01) discard;`],
      ['#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        {
          vec2 gcG = gcRipples(vGcW) * uRain * smoothstep(0.3, 0.8, gcP);
          normal = normalize((viewMatrix * vec4(normalize(vec3(-gcG.x, 1.0, -gcG.y)), 0.0)).xyz);
        }`],
      ['#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        {
          float gcF = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 5.0);
          totalEmissiveRadiance += uSky * (0.04 + 0.35 * gcF);
        }`],
    ]);

    this._geo = null;
    const mk = (mat, order, name) => {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      m.name = name;
      m.renderOrder = order;
      m.visible = false;
      m.userData.noAO = true;
      m.userData.noDepth = true;
      m.userData.noPick = true;
      m.raycast = () => {};
      this.root.add(m);
      return m;
    };
    this.darkMesh = mk(this.darkMat, -12, 'gc-wet');
    this.puddleMesh = mk(this.puddleMat, -11, 'gc-puddles');
    this.snowMesh = mk(this.snowMat, -10, 'gc-snow');
    this.snowMesh.receiveShadow = true;
    this.puddleMesh.receiveShadow = true;
    this.setArea({ minX: -50, minZ: -50, size: 100 });
  }

  // ------------------------------------------------------------------ configuração
  /** Área coberta (normalmente scene.bounds). */
  setArea({ minX = -50, minZ = -50, size = 100 } = {}) {
    size = Math.max(4, Number(size) || 100);
    const a = this.area;
    if (a && a.minX === minX && a.minZ === minZ && a.size === size) return;
    this.area = { minX, minZ, size };
    const seg = Math.max(64, Math.min(256, Math.round(size / 0.25)));
    this._geo?.dispose();
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    g.computeBoundingSphere();
    g.boundingSphere.radius += 1;
    this._geo = g;
    for (const m of [this.snowMesh, this.darkMesh, this.puddleMesh]) {
      m.geometry.dispose();
      m.geometry = g;
      m.position.set(minX + size / 2, 0, minZ + size / 2);
    }
    this.darkMesh.position.y = 0.007;
    this.puddleMesh.position.y = 0.012;
    this.snowMesh.position.y = 0.006;
    this.u.uArea.value.set(minX, minZ, size, 1 / size);
    // textura de rastros (~0,2 m por texel)
    const res = Math.max(128, Math.min(1024, nextPow2(size / 0.2)));
    this._trailTex?.dispose();
    this._trailRes = res;
    this._trail = new Uint8Array(res * res);
    this._trailTex = new THREE.DataTexture(this._trail, res, res, THREE.RedFormat, THREE.UnsignedByteType);
    this._trailTex.magFilter = this._trailTex.minFilter = THREE.LinearFilter;
    this._trailTex.wrapS = this._trailTex.wrapT = THREE.ClampToEdgeWrapping;
    this._trailTex.needsUpdate = true;
    this._trailDirty = false;
    this._trailAny = false;
    this.u.uTrail.value = this._trailTex;
  }

  /**
   * Neve acumulando (determinístico pelo relógio do servidor).
   * @param {{enabled:boolean, maxHeight?:number, accumulateMinutes?:number, startedAt?:number, falling?:boolean}} o
   *   maxHeight 0..0.6 m (altura máxima dos montes); falling = ainda nevando (recobre rastros)
   */
  setSnow(o = {}) {
    const next = { ...SNOW_DEFAULTS, ...o };
    next.maxHeight = Math.max(0, Math.min(0.6, Number(next.maxHeight) || 0));
    next.accumulateMinutes = Math.max(0, Number(next.accumulateMinutes) || 0);
    const key = JSON.stringify(next);
    if (key === this._snowKey) return;
    this._snowKey = key;
    const was = this.snow.enabled;
    this.snow = next;
    if (was && !next.enabled && this.snowAmount > 0) this._melt = { from: this.snowAmount, t0: this._clock };
    if (next.enabled) this._melt = null;
  }

  /** Chão molhado + poças. rain (0..1) = intensidade da chuva caindo agora (anéis nas poças). */
  setWet(o = {}) {
    const next = { ...WET_DEFAULTS, ...o };
    const key = JSON.stringify(next);
    if (key === this._wetKey) return;
    this._wetKey = key;
    const was = this.wet.enabled;
    this.wet = next;
    if (was && !next.enabled && this.wetAmount > 0) this._dry = { from: this.wetAmount, t0: this._clock };
    if (next.enabled) this._dry = null;
  }

  /** Relevo do terreno (TerrainView de engine/terrain.js) ou null. */
  setTerrain(t) {
    if (t && t.heightTex) {
      if (this._terr === t && this.u.uTerrH.value === t.heightTex) return;
      this._terr = t;
      this.u.uTerrH.value = t.heightTex;
      this.u.uTerr.value.set(t.tMin.x, t.tMin.y, t.tSize, 1);
      this.u.uTerrR.value.set(t.hRange, t.hOffset);
      this.u.uLift.value = 0.025;
    } else if (this._terr) {
      this._terr = null;
      this.u.uTerrH.value = this._emptyTerr;
      this.u.uTerr.value.w = 0;
      this.u.uLift.value = 0;
    }
  }

  /** Luz da cena (brilhos da neve, cor do céu refletido nas poças). */
  setLighting({ sunDir, sunColor, ambient, envMap, sky } = {}) {
    let glint = 0.15;
    if (sunColor) {
      const c = sunColor.isColor ? sunColor : new THREE.Color().fromArray(sunColor);
      glint += Math.min(1.5, (c.r * 0.3 + c.g * 0.59 + c.b * 0.11) / 2.5);
    }
    this.u.uGlint.value = glint;
    const s = sky ?? ambient;
    if (s) {
      const c = s.isColor ? s : new THREE.Color().fromArray(s);
      this.u.uSky.value.copy(c).multiplyScalar(0.6);
    }
    if (envMap !== undefined && this.puddleMat.envMap !== envMap) {
      this.puddleMat.envMap = envMap; this.snowMat.envMap = envMap;
      this.puddleMat.needsUpdate = this.snowMat.needsUpdate = true;
    }
    this._sunDir = sunDir || null;
  }

  // ------------------------------------------------------------------ rastros
  /** Marca um rastro circular na neve (x, z em metros). */
  stampTrail(x, z, radius = 0.3) {
    const a = this.area, res = this._trailRes;
    if (!a || this.snowAmount < 0.01) return;
    const px = (x - a.minX) / a.size * res, pz = (z - a.minZ) / a.size * res;
    const r = Math.max(1, radius / a.size * res);
    if (px < -r || pz < -r || px > res + r || pz > res + r) return;
    const i0 = Math.max(0, Math.floor(px - r)), i1 = Math.min(res - 1, Math.ceil(px + r));
    const j0 = Math.max(0, Math.floor(pz - r)), j1 = Math.min(res - 1, Math.ceil(pz + r));
    const data = this._trail;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(i + 0.5 - px, j + 0.5 - pz) / r;
        if (d >= 1) continue;
        const v = Math.round(255 * Math.min(1, (1 - d) * 2.2));
        const k = j * res + i;
        if (v > data[k]) data[k] = v;
      }
    }
    this._trailDirty = true;
    this._trailAny = true;
  }

  /** Rastro contínuo entre dois pontos. */
  stampTrailLine(x0, z0, x1, z1, radius = 0.3) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.ceil(len / Math.max(0.08, radius * 0.5)));
    for (let i = 1; i <= n; i++) this.stampTrail(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, radius);
  }

  clearTrails() {
    if (!this._trailAny) return;
    this._trail.fill(0);
    this._trailAny = false;
    this._trailTex.needsUpdate = true;
  }

  _refill(dt) {
    if (!this._trailAny) return;
    this._refillAcc += dt * 255 / REFILL_SECONDS;
    if (this._refillAcc < 1) return;
    const k = Math.floor(this._refillAcc);
    this._refillAcc -= k;
    const d = this._trail;
    let any = false;
    for (let i = 0; i < d.length; i++) { const v = d[i]; if (v) { d[i] = v > k ? v - k : 0; any = true; } }
    this._trailAny = any;
    this._trailDirty = true;
  }

  // ------------------------------------------------------------------ consultas
  /** Altura aproximada da neve acima do chão em (x, z) — espelho do shader. */
  heightAt(x, z) {
    if (this.snowAmount <= 0 || !this.area) return 0;
    const amt = this.snowAmount, maxH = this.snow.maxHeight || this._lastMaxH || 0;
    const n = 0.6 * fbm(x * 0.11, z * 0.11) + 0.4 * fbm(x * 0.45 + 17, z * 0.45 + 17);
    const t = 1.05 - amt * 1.35;
    const m = smooth(t, t + 0.2, n);
    const d = smooth(0.25, 0.8, fbm(x * 0.19 + 5.2, z * 0.19 + 1.3));
    let h = Math.min(maxH, maxH * amt * m * (0.25 + 0.75 * d * d + 0.06 * vnoise(x * 3.1, z * 3.1)));
    const a = this.area, res = this._trailRes;
    const i = Math.floor((x - a.minX) / a.size * res), j = Math.floor((z - a.minZ) / a.size * res);
    if (i >= 0 && j >= 0 && i < res && j < res) h *= 1 - 0.85 * this._trail[j * res + i] / 255;
    const e = Math.min(x - a.minX, z - a.minZ, a.minX + a.size - x, a.minZ + a.size - z);
    return h * smooth(0, EDGE, e);
  }

  /**
   * V9 (1.4c): quanto (m) elevar uma marca plana no chão em (x, z) para ficar ACIMA da malha de neve (que escreve profundidade e
   * sobe com a neve acumulada). Com raio r olha também a borda da marca: neve mais alta ali e, com terreno, a subida da encosta
   * (limitada) — senão o lado de cima da marca afundava. 0 = sem neve. Inclui margem (viés de profundidade da neve cresce com a distância).
   */
  liftAt(x, z, r = 0) {
    if (this.snowAmount < 0.01 || !this.area) return 0;
    let m = this.heightAt(x, z);
    if (r > 0.25) {
      const q = Math.min(r, 3) * 0.7, g0 = this.groundAt(x, z);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.4, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q;
        const h = this.heightAt(px, pz) + Math.min(0.3, Math.max(0, this.groundAt(px, pz) - g0));
        if (h > m) m = h;
      }
    }
    if (m <= 0.0005) return 0;
    const cam = this._cam;
    const dist = cam ? Math.hypot(cam.position.x - x, cam.position.z - z) : 20;
    return m * 1.05 + 0.012 + Math.min(0.04, dist * 0.0004);
  }

  /** Poça em (x, z): 0..1 (espelho do shader; ignora o relevo). */
  puddleAt(x, z) {
    if (this.wetAmount < 0.15) return 0;
    const n = fbm(x * 0.23 + 31, z * 0.23 + 7);
    const t = 1 - this.wetAmount * 0.42;
    return smooth(t, t + 0.06, n) * smooth(0.15, 0.4, this.wetAmount);
  }

  /** Altura do terreno (CPU) em (x, z), 0 sem terreno. */
  groundAt(x, z) {
    const t = this._terr;
    if (!t || !t.heights) return 0;
    const i = Math.round((x - t.minX) / t.step), j = Math.round((z - t.minZ) / t.step);
    if (i < 0 || j < 0 || i >= t.res || j >= t.res) return 0;
    return t.heights[j * t.res + i] * t.hRange + t.hOffset;
  }

  // ------------------------------------------------------------------ quadro
  update(dt, elapsed, serverNow = Date.now(), camera = null) {
    dt = Math.min(dt || 0, 0.1);
    if (camera) this._cam = camera;
    this._clock += dt;
    const now = serverNow;

    // neve: acumula a partir de startedAt; derrete ao desligar
    const s = this.snow;
    if (s.enabled) {
      const dur = s.accumulateMinutes * 60000;
      const t = dur <= 0 ? 1 : Math.max(0, Math.min(1, (now - (s.startedAt || now)) / dur));
      this.snowAmount = t;
      this._lastMaxH = s.maxHeight;
    } else if (this._melt) {
      const k = (this._clock - this._melt.t0) / MELT_SECONDS;
      this.snowAmount = Math.max(0, this._melt.from * (1 - k));
      if (this.snowAmount <= 0) this._melt = null;
    } else this.snowAmount = 0;
    this.u.uAmount.value = this.snowAmount;
    this.u.uMaxH.value = s.enabled ? s.maxHeight : (this._lastMaxH || s.maxHeight);
    this.snowMesh.visible = this.snowAmount > 0.002;
    if (!this.snowMesh.visible) this.clearTrails();
    else if (s.enabled && s.falling !== false) this._refill(dt);

    // chão molhado
    const w = this.wet;
    if (w.enabled) {
      this.wetAmount = Math.max(0, Math.min(1, (now - (w.startedAt || now)) / (WET_SECONDS * 1000)));
    } else if (this._dry) {
      const k = (this._clock - this._dry.t0) / DRY_SECONDS;
      this.wetAmount = Math.max(0, this._dry.from * (1 - k));
      if (this.wetAmount <= 0) this._dry = null;
    } else this.wetAmount = 0;
    this.u.uWet.value = this.wetAmount;
    const rainTarget = w.enabled ? Math.max(0, Math.min(1, Number(w.rain) || 0)) : 0;
    this.u.uRain.value += (rainTarget - this.u.uRain.value) * Math.min(1, dt * 1.5);
    this.u.uGcTime.value = elapsed ?? this._clock;
    // com o remendo global das superfícies (surfaceWet) o escurecimento já vem dos materiais
    this.darkMesh.visible = this.wetAmount > 0.002 && !this.surfaceWet;
    this.puddleMesh.visible = this.wetAmount > 0.15;

    // envio dos rastros para a GPU (no máx. ~10x/s)
    this._uploadAcc += dt;
    if (this._trailDirty && this._uploadAcc > 0.1) {
      this._trailTex.needsUpdate = true;
      this._trailDirty = false;
      this._uploadAcc = 0;
    }
  }

  dispose() {
    this.root.removeFromParent();
    this._geo?.dispose();
    this._trailTex?.dispose();
    this._emptyTerr.dispose();
    this.snowMat.dispose(); this.darkMat.dispose(); this.puddleMat.dispose();
  }
}

// ================================================================ instalação no App
/**
 * Lê a cena a cada quadro:
 *  - weather.snowCover = { enabled, maxHeight, accumulateMinutes, startedAt } (se ausente e weather.type === 'snow',
 *    acumula sozinho: 0,25 m em ~6 min desde que este cliente viu a neve começar);
 *  - weather.wetGround = { enabled, startedAt } (se ausente e weather.type === 'rain', molha sozinho; número > 0 ou true = { enabled: true, startedAt: 1 });
 *  - weather.layers = [{ type, intensity }] → app.weather.setLayers (escala pelo ajuste gráfico de partículas);
 *  - scene.bounds → área; terreno (se houver) → relevo; tokens visíveis → rastros na neve.
 */
export function install(app) {
  const gc = new GroundCover(app.engine.scene, app.engine.renderer);
  app.groundCover = gc;
  _gc = gc; _scenes = app.scenes;
  // V8 (P5): as 3 malhas (chão molhado, poças, neve) nascem invisíveis e só aparecem quando chove/neva; o 1º quadro visível compilava o
  // programa em jogo, e depois de uma troca de qualidade (luzes 17/5/2 → 22/6/3) o programa antigo não serve. O aquecedor refaz a cada carga e a cada troca.
  app.scenes?.addWarmer?.('chao-cobertura', () => app.scenes.warmObject(gc.root));
  const last = new Map();
  // V5 (45): chuva/neve/folhas caindo respeitam telhados (engine/particles.js lê a máscara de cobertura). A
  // máscara é a MESMA da natureza (uma por cena); aqui ela também é atualizada quando cai algo mas não há chão
  // molhado/neve acumulando (mestre desligou, cena "interna" sem céu, camada ambiente de chuva/neve…).
  const cover = new CoverMask(app.engine.renderer, app.engine.scene);
  // V8 (P5): o render da máscara usa `cover.mat` como overrideMaterial: um programa por tipo de malha (instanciada, com ossos…) que nascia em RENDER na 1ª
  // chuva/neve (e no 1º carro/prop de um tipo novo). Objetos novos: sceneManager.warmObject; os já na cena: warmGbuffer (um fantasma por tipo), a cada carga/troca
  app.scenes?.addOverrideMaterial?.(cover.mat);
  app.scenes?.addWarmer?.('cobertura-mascara', () => app.scenes.warmGbuffer());
  const coverToken = o => { const id = o.userData?.entityId; return !!id && app.store?.entity?.(id)?.kind === 'token'; };
  const markCover = e => { if (e && e.kind !== 'token' && e.kind !== 'template') cover.dirty = true; };
  app.scenes?.on?.('entity.added', markCover);
  app.scenes?.on?.('entity.changed', markCover);
  app.scenes?.on?.('entity.removed', (id, kind) => { if (kind !== 'token') cover.dirty = true; });
  app.scenes?.on?.('loaded', () => { cover.dirty = true; });
  const FALLS = new Set(['rain', 'snow', 'ash', 'leaves', 'petals']);
  const coverFocus = new THREE.Vector3();
  app.coverMask = cover;
  const auto = { snow: 0, rain: 0 };
  const tmp = new THREE.Vector3();
  app.frameHooks.push((dt, t) => {
    const sc = app.store?.scene;
    const w = sc?.weather || {};
    const now = app.socket?.serverNow?.() ?? Date.now();
    gc.setArea(sc?.bounds || { minX: -50, minZ: -50, size: 100 });
    gc.setTerrain(app.scenes?.viewsOf?.('terrain')?.[0] || null);

    // camadas ambientes simultâneas
    const mul = app.engine.settings?.particles ?? 1;
    if (app.weather?.setLayers) app.weather.setLayers((w.layers || []).map(l => ({ ...l, intensity: (l.intensity ?? 0.5) * mul })));

    // neve
    let snow = w.snowCover;
    if (!snow && w.type === 'snow') {
      if (!auto.snow) auto.snow = now;
      snow = { enabled: true, maxHeight: 0.25, accumulateMinutes: 6, startedAt: auto.snow };
    } else if (w.type !== 'snow') auto.snow = 0;
    gc.setSnow({ ...(snow || { enabled: false }), falling: w.type === 'snow' });

    // chão molhado
    let wet = w.wetGround;
    // geradores de tema gravam wetGround como número (0..1) ou true: vale como { enabled: true, startedAt: 1 } (já molhado); a forma objeto segue igual
    if (typeof wet === 'number' || wet === true) wet = (wet === true || wet > 0) ? { enabled: true, startedAt: 1 } : null;
    if (!wet && w.type === 'rain') {
      if (!auto.rain) auto.rain = now;
      wet = { enabled: true, startedAt: auto.rain };
    } else if (w.type !== 'rain') auto.rain = 0;
    gc.setWet({ ...(wet || { enabled: false }), rain: w.type === 'rain' ? (w.intensity ?? 0.5) : 0 });

    // luz
    const env = app.environment;
    if (env?.sun) {
      tmp.copy(env.sun.position).sub(env.sun.target.position).normalize();
      const sunCol = env.sun.color.clone().multiplyScalar(env.sun.intensity);
      if (env.moon?.visible) sunCol.add(env.moon.color.clone().multiplyScalar(env.moon.intensity * 0.5));
      gc.setLighting({ sunDir: tmp.toArray(), sunColor: sunCol, sky: env.hemi ? env.hemi.color.clone().multiplyScalar(env.hemi.intensity * 1.6) : null });
    }

    // rastros dos tokens na neve
    if (gc.snowAmount > 0.01) {
      const seen = new Set();
      for (const v of app.scenes?.tokens?.() || []) {
        if (!v.root?.visible || !v.displayPos) continue;
        const id = v.e?.id;
        seen.add(id);
        const p = v.displayPos;
        if (p.y - gc.groundAt(p.x, p.z) > 0.5) { last.delete(id); continue; }  // voando / em cima de algo
        const r = (v.e?.collider?.radius ?? 0.35) * 0.8;
        const lp = last.get(id);
        if (!lp) { last.set(id, [p.x, p.z]); gc.stampTrail(p.x, p.z, r); continue; }
        const d = Math.hypot(p.x - lp[0], p.z - lp[1]);
        if (d < 0.2) continue;
        if (d < 6) gc.stampTrailLine(lp[0], lp[1], p.x, p.z, r);
        else gc.stampTrail(p.x, p.z, r);
        lp[0] = p.x; lp[1] = p.z;
      }
      for (const id of last.keys()) if (!seen.has(id)) last.delete(id);
    } else if (last.size) last.clear();

    gc.update(dt, t, now, app.engine.camera);

    const falling = (FALLS.has(w.type) && (w.intensity ?? 0.5) > 0) || (w.layers || []).some(l => FALLS.has(l.type) && (l.intensity ?? 0.5) > 0);
    const natureRuns = gc.wetAmount + gc.snowAmount > 0.002 && sc?.environment?.sky !== false; // mods/nature.js atualiza
    if (falling && !natureRuns) {
      coverFocus.copy(app.cameras?.target || app.engine.camera.position);
      cover.update(dt, coverFocus, coverToken);
    }
  });
  return gc;
}
