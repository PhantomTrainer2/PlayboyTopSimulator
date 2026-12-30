// Natureza procedural (pacote F):
//  - ÁRVORES instanciadas: cada prop 'tree*' registra uma instância numa "floresta" (InstancedMesh por
//    espécie/variante/LOD) → poucas chamadas de desenho mesmo com centenas de árvores. Vento, estação
//    (florada, folhas de outono caindo, galhos nus, morta), neve pesando nas copas, chuva e frutas são
//    calculados na GPU com uniforms compartilhados (sem refazer geometria).
//  - GRAMA instanciada (Lambert: recebe sombra e luz das tochas) com cor viva, AO na base, largura e
//    altura configuráveis, flores coloridas e estação; usada pelo terreno e pelo prop "grass-patch".
//  - Panos ao vento: bandeira, estandarte e varal com roupas. Zona de vento ('wind-zone').
//
// Parâmetros da árvore (entity.params):
//   species: 'oak'|'pine'|'birch'|'palm'|'dead'|'sakura'|'willow'|'momiji'|'matsu', season (legado: estação própria quando a
//   cena não define scene.nature.season), life: 'auto'|'bloom'|'green'|'autumn'|'bare'|'dead',
//   fruit: ''|'apple'|'orange'|'cherry'|'pear'|'lemon'|'plum'|'peach'|'coconut'|'pinecone'|'mango',
//   leafColor, blossomColor ('' = automática, id de BLOSSOM_COLORS ou '#hex'), height, seed, wind (multiplicador),
//   planted = { at, minutes } (muda plantada: cresce com o relógio do servidor)
// Estado sincronizado FORA de params (mudar não reconstrói a árvore): entity.nature = { harvest: { taken, at },
//   leafDropAt, litterClearAt }. Cena: scene.nature = { season, blossom, fruitRegrow, growMinutes }.
// Folhas no chão: LeafLitter (montinhos instanciados, determinísticos pela estação e pelo estado da árvore).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive } from './primitives.js';
import { WIND_U, WIND_GLSL, WAVE_GLSL, SWAY, SWAY_GLSL } from './wind.js';
import { patchSurfaceShader } from './groundCover.js';
import { patchToonShader } from './grading.js';
import { noPointShadow } from './optimize.js';
import { BURN_U, BURN_GLSL, FIRE_EPOCH } from './burn.js';
import { COVER_CPU, waterCoverAt } from './waterHoles.js';

// ---------------------------------------------------------------- uniforms compartilhados
/** Tempo do vento (compatibilidade). */
export const TREE_TIME = WIND_U.uWindTime;

/** globalSeason = a cena define scene.nature.season (todas as árvores 'auto' seguem o slider). */
export const NATURE_STATE = { globalSeason: false };

/** Estado global da vegetação (scene.nature + clima). */
export const NATURE_U = {
  uNatSeason: { value: 1.2 },   // estação contínua: 0 primavera · 1 verão · 2 outono · 3 inverno (4 = 0)
  uNatSnow: { value: 0 },       // neve na vegetação 0..1
  uNatWet: { value: 0 },        // chuva na vegetação 0..1
};

/** Uniforms comuns a toda a grama. */
export const GRASS_SHARED = {
  uTime: WIND_U.uWindTime,
  uWindDir: { value: new THREE.Vector2(0.8, 0.3) },
  uCamPos: { value: new THREE.Vector3() },
  // V8 (V1): pegadas que dobram a grama: (x, z, raio, força 0..1); a força sobe com o token e DESCE devagar quando ele sai
  // (a grama volta ao lugar). uTokens/uTokenCount são apelidos (mesmo objeto) para quem ainda usa os nomes antigos.
  uTramplePositions: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uTrampleCount: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
  uSunColor: { value: new THREE.Color(2, 2, 2) },
};
GRASS_SHARED.uTokens = GRASS_SHARED.uTramplePositions;
GRASS_SHARED.uTokenCount = GRASS_SHARED.uTrampleCount;

/** V8 (V1): uniforms do anel de flora (uma cópia só; o anel do terreno os atualiza): centro/raio, altura do chão no centro,
 *  6 planos do frustum (descarte de instâncias fora do quadro no vertex shader) e fator sazonal das flores. */
export const FLORA_U = {
  uRingC: { value: new THREE.Vector2() }, uRingR: { value: 80 }, uRingY: { value: 0 },
  uFrust: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 1e9)) },
  uFlowerK: { value: 1 },
};
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4();
function updateFrustumU(camera) {
  _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _fr.setFromProjectionMatrix(_pm);
  const A = FLORA_U.uFrust.value;
  for (let i = 0; i < 6; i++) { const pl = _fr.planes[i]; A[i].set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); }
}

const _lights = { at: -1e9, sun: null };
const _tmpV = new THREE.Vector3(), _tmpV2 = new THREE.Vector3();

/** Atualiza tempo, câmera e sol da grama (idempotente por quadro). O vento vem de WIND_U (app.wind). */
export function updateGrassShared(scene, camera, t) {
  WIND_U.uWindTime.value = t % 3600;
  if (camera) { camera.getWorldPosition(GRASS_SHARED.uCamPos.value); updateFrustumU(camera); }
  if (!scene) return;
  if (t - _lights.at > 2 || t < _lights.at) {
    _lights.at = t;
    _lights.sun = null;
    let best = -1;
    scene.traverse(o => { if (o.isDirectionalLight && o.castShadow && o.intensity > best) { best = o.intensity; _lights.sun = o; } });
  }
  const s = _lights.sun;
  if (s) {
    _tmpV.setFromMatrixPosition(s.matrixWorld).sub(_tmpV2.setFromMatrixPosition(s.target.matrixWorld)).normalize();
    GRASS_SHARED.uSunDir.value.copy(_tmpV);
    GRASS_SHARED.uSunColor.value.copy(s.color).multiplyScalar(s.intensity);
  } else GRASS_SHARED.uSunColor.value.setRGB(0, 0, 0);
}

// V8 (V1): pegadas — cada token vivo ocupa uma vaga que o segue; ao andar ≥ 0,5 m deixa uma "pegada fantasma" (vaga solta)
// cuja força decai em ~1,7 s (a grama levanta de volta, suave); token que some vira fantasma na última posição.
// Tudo em vagas fixas (16): sem alocação por quadro. No máx. 10 tokens vivos; o resto das vagas são pegadas.
const _tr = Array.from({ length: 16 }, () => ({ x: 0, z: 0, r: 0.35, w: 0, live: false, claimed: false, ax: 0, az: 0 }));
let _trT = 0;
const TR_DECAY = 1 / 1.7, TR_STEP = 0.5, TR_LIVE_MAX = 10;
function trFree(minW) { let b = null; for (let k = 0; k < 16; k++) { const s = _tr[k]; if (s.live) continue; if (!b || s.w < b.w) b = s; } return b && b.w <= minW ? b : null; }

/** Tokens que dobram a grama: [{ x, z, r }] (até 16). Chamar uma vez por quadro (o tempo vem do relógio). */
export function setGrassTokens(list) {
  const now = performance.now(), dt = _trT ? Math.min(0.1, (now - _trT) / 1000) : 0.016; _trT = now;
  const n = Math.min(TR_LIVE_MAX, list.length);
  for (let k = 0; k < 16; k++) _tr[k].claimed = false;
  for (let i = 0; i < n; i++) {
    const L = list[i];
    let best = null, bd = 1.8;
    for (let k = 0; k < 16; k++) { const s = _tr[k]; if (!s.live || s.claimed) continue; const d = Math.hypot(s.x - L.x, s.z - L.z); if (d < bd) { bd = d; best = s; } }
    if (!best) { best = trFree(2); if (!best) continue; best.live = true; best.w = 0; best.ax = L.x; best.az = L.z; }
    best.claimed = true; best.x = L.x; best.z = L.z; best.r = L.r ?? 0.35;
    best.w += (1 - best.w) * Math.min(1, dt * 9);
    if (Math.hypot(best.x - best.ax, best.z - best.az) >= TR_STEP) {   // pegada que fica para trás
      const g = trFree(0.4);
      if (g) { g.live = false; g.x = best.ax; g.z = best.az; g.r = best.r; g.w = 0.8; }
      best.ax = best.x; best.az = best.z;
    }
  }
  const arr = GRASS_SHARED.uTramplePositions.value;
  let c = 0;
  for (let k = 0; k < 16; k++) {
    const s = _tr[k];
    if (s.live && !s.claimed) s.live = false;            // o token saiu: vira fantasma onde estava
    if (!s.live) s.w -= dt * TR_DECAY;
    if (s.w <= 0.01) { if (!s.live) s.w = 0; continue; }
    arr[c++].set(s.x, s.z, s.r, s.w);
  }
  GRASS_SHARED.uTrampleCount.value = c;
}

// ---------------------------------------------------------------- estações
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const SEASON_NAMES = [['spring', 'Primavera', 0.3], ['summer', 'Verão', 1.2], ['autumn', 'Outono', 2.1], ['winter', 'Inverno', 3.2]];
export function seasonValue(name) { const f = SEASON_NAMES.find(x => x[0] === name); return f ? f[2] : 1.2; }
export function seasonLabel(s) {
  s = ((s % 4) + 4) % 4;
  const i = Math.min(3, Math.floor(s)), f = s - i;
  const n = [['da Primavera', 'Primavera'], ['do Verão', 'Verão'], ['do Outono', 'Outono'], ['do Inverno', 'Inverno']][i];
  return f < 0.33 ? 'Início ' + n[0] : f > 0.66 ? 'Fim ' + n[0] : n[1];
}

/** Fatores de uma estação contínua s (0..4): florada, outono, perda de folhas, frutas, grama seca, flores. */
export function seasonFactors(s) {
  s = ((s % 4) + 4) % 4;
  const sw = s > 3.6 ? s - 4 : s;
  const bloom = sstep(-0.35, 0.05, sw) * (1 - sstep(0.55, 0.95, sw));
  const autumn = sstep(1.55, 2.15, s) * (1 - sstep(3.05, 3.5, s));
  const loss = s < 2.1 ? 0 : s < 3.6 ? sstep(2.15, 2.9, s) : 1 - sstep(3.6, 3.98, s);
  // frutas: aparecem no fim da primavera, maduras no verão, caem no meio do outono
  const fruit = sstep(0.55, 0.95, s) * (1 - sstep(2.3, 2.7, s));
  const ripe = sstep(0.75, 1.1, s);
  const dry = sstep(1.7, 2.5, s) * (1 - sstep(3.55, 3.95, s));
  const flowers = Math.max(bloom, sstep(-0.3, 0.2, sw) * (1 - sstep(1.6, 2.1, sw)) * 0.8);
  return { s, bloom, autumn, loss, fruit, ripe, dry, flowers };
}

const SEASON_GLSL = /* glsl */`
uniform float uNatSeason; uniform float uNatSnow; uniform float uNatWet;
float vttSs(float a, float b, float x) { return smoothstep(a, b, x); }
// x florada, y outono, z perda de folhas, w grama seca
vec4 vttSeasonF(float s) {
  s = mod(s, 4.0);
  float sw = s > 3.6 ? s - 4.0 : s;
  float bloom = vttSs(-0.35, 0.05, sw) * (1.0 - vttSs(0.55, 0.95, sw));
  float autumn = vttSs(1.55, 2.15, s) * (1.0 - vttSs(3.05, 3.5, s));
  float loss = s < 2.1 ? 0.0 : (s < 3.6 ? vttSs(2.15, 2.9, s) : 1.0 - vttSs(3.6, 3.98, s));
  float dry = vttSs(1.7, 2.5, s) * (1.0 - vttSs(3.55, 3.95, s));
  return vec4(bloom, autumn, loss, dry);
}
`;

// ---------------------------------------------------------------- utilidades
function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const UP = new THREE.Vector3(0, 1, 0);

// ================================================================ GRAMA
/** Lâmina: x = largura (m), y = altura normalizada 0..1. */
let _blade = null;
export function bladeGeometry() {
  if (_blade) return _blade;
  const rows = [0, 0.3, 0.6, 0.82];
  const w0 = 0.05;
  const pos = [];
  for (const t of rows) { const w = w0 * (1 - t * 0.78) / 2; pos.push(-w, t, 0, w, t, 0); }
  pos.push(0, 1, 0);
  const idx = [];
  for (let r = 0; r < rows.length - 1; r++) { const a = r * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const last = (rows.length - 1) * 2;
  idx.push(last, last + 1, last + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aHead', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 3).fill(0), 3));
  g.setIndex(idx);
  g.userData.shared = true;
  _blade = g;
  return g;
}

/** Flor: caule fino + corola (quad inclinado) no topo. aHead = (u, v, éCorola). */
let _flower = null;
function flowerGeometry() {
  if (_flower) return _flower;
  const sw = 0.005, hs = 0.05;
  const pos = [-sw, 0, 0, sw, 0, 0, -sw, 1, 0, sw, 1, 0, -hs, 1, -hs, hs, 1, -hs, -hs, 1, hs, hs, 1, hs];
  const head = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aHead', new THREE.Float32BufferAttribute(head, 3));
  g.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6]);
  g.userData.shared = true;
  _flower = g;
  return g;
}

const GRASS_PARS = /* glsl */`
uniform float uBladeH, uWind, uFadeDist, uWidth;
uniform vec3 uCamPos; uniform vec4 uTramplePositions[16]; uniform int uTrampleCount;   // V8 (V1): x, z, raio, força
#ifdef GRASS_TERRAIN
uniform sampler2D uHeightMap; uniform sampler2D uSplat; uniform vec2 uTMin; uniform float uTSize; uniform float uHRange; uniform float uHOffset;
#endif
attribute vec2 aOffset; attribute vec4 aRand; attribute vec3 aHead;
varying float vT; varying float vVar; varying vec3 vFUv; varying vec3 vGN; varying vec3 vGBurn;
${WIND_GLSL}
${WAVE_GLSL}
${SWAY_GLSL}
${SEASON_GLSL}
${BURN_GLSL}
`;

/** V9 (4.1): "flex, ângulo máximo" de SWAY como texto GLSL (constantes do shader). */
const swayGLSL = k => SWAY[k].map(v => v.toFixed(3));

const GRASS_MAIN = /* glsl */`
vec3 gBase = (modelMatrix * vec4(aOffset.x, 0.0, aOffset.y, 1.0)).xyz;
float hScale = uBladeH * (0.55 + aRand.y * 0.9);
#ifdef GRASS_TERRAIN
  vec2 suv = (gBase.xz - uTMin) / uTSize;
  vec4 sp = texture2D(uSplat, suv);
  float gw = sp.r / max(sp.r + sp.g + sp.b + sp.a, 0.001);
  hScale *= smoothstep(0.12, 0.6, gw);
  gBase.y = texture2D(uHeightMap, suv).r * uHRange + uHOffset;
#endif
#ifdef GRASS_FLOWER
  hScale *= 1.12;
#endif
float gDist = distance(uCamPos.xz, gBase.xz);
hScale *= 1.0 - smoothstep(uFadeDist * 0.6, uFadeDist, gDist);
vGBurn = vttBurnAt(gBase.xz);                                 // V5 (47): grama queimada vira toco baixo e preto
hScale *= 1.0 - 0.82 * smoothstep(0.1, 0.8, vGBurn.r);
hScale *= 1.0 - 0.88 * smoothstep(0.15, 0.85, uNatSnow);   // neve cobre a grama (não fura a camada de neve)
float t = position.y;
float ang = aRand.x * 6.2831853;
float c = cos(ang), s = sin(ang);
// V9 (4.1): inclinação (rad) pela função de vento de toda a vegetação (wind.js); o controle "Vento" (uWind) multiplica a flexão
#ifdef GRASS_FLOWER
vec2 bend = vttLean(gBase.xz, aRand.x, ${swayGLSL('flower')[0]} * uWind / 0.6, ${swayGLSL('flower')[1]});
#else
vec2 bend = vttLean(gBase.xz, aRand.x, ${swayGLSL('grass')[0]} * uWind / 0.6, ${swayGLSL('grass')[1]});
#endif
bend += vec2(s, -c) * (aRand.z - 0.5) * 0.55;
for (int i = 0; i < 16; i++) {
  if (i >= uTrampleCount) break;
  vec2 d = gBase.xz - uTramplePositions[i].xy;
  float l = length(d);
  float rr = uTramplePositions[i].z + 0.4;
  if (l < rr) bend += d / max(l, 0.001) * (1.0 - l / rr) * 1.8 * uTramplePositions[i].w;
}
bend *= 1.0 + uNatWet * 0.3;
float bl = length(bend);
if (bl > 1.35) { bend *= 1.35 / bl; bl = 1.35; }
float wdt = aHead.z > 0.5 ? 1.0 : uWidth * (0.8 + aRand.w * 0.4);
vec3 lp = vec3(position.x * wdt, 0.0, position.z);
lp = vec3(lp.x, lp.z * 0.55, lp.z * 0.83);       // corola inclinada (visível de lado e de cima)
vec3 off = vec3(c * lp.x - s * lp.z, lp.y, s * lp.x + c * lp.z);
vec3 arc = vttArc(bend, hScale, t);                // V9 (4.1): arco de comprimento constante (a lâmina não estica)
vec3 gW = gBase + off;
gW.xz += arc.xz;
gW.y += t * hScale + arc.y;
#ifdef GRASS_FLOWER
if (bl > 1e-4) gW.y -= dot(off.xz, bend / bl) * sin(bl * t);   // a corola inclina junto com a ponta da haste
#endif
vT = t; vVar = aRand.w; vFUv = aHead;
vec3 objectNormal = normalize(vec3(bend.x * 0.7 - s * 0.35, 1.0, bend.y * 0.7 + c * 0.35));
`;

const GRASS_COLOR = /* glsl */`
{
  vec3 gc = mix(uBase, uTip, vT * vT);
  gc *= 1.0 + (vVar - 0.5) * uVar * 2.0;
  float gdry = vttSeasonF(uNatSeason).w * smoothstep(0.15, 0.85, vVar + 0.25);
  gc = mix(gc, vec3(0.5, 0.42, 0.2) * (0.8 + 0.4 * vVar), gdry * 0.85);
  gc *= mix(0.3, 1.0, smoothstep(0.0, 0.75, vT));                 // oclusão na base
  #ifdef GRASS_FLOWER
  if (vFUv.z > 0.5) {
    vec2 q = vFUv.xy * 2.0 - 1.0; float r = length(q); float a = atan(q.y, q.x);
    if (r > 0.55 + 0.4 * cos(a * 5.0 + vVar * 6.0)) discard;
    vec3 pc = uFlowerCols[int(floor(fract(vVar * 7.13) * 3.999))];
    gc = mix(pc * (0.85 + 0.3 * r), vec3(1.0, 0.82, 0.2), 1.0 - smoothstep(0.14, 0.24, r));
  }
  #endif
  gc = mix(gc, vec3(0.88, 0.92, 0.97), uNatSnow * smoothstep(0.25, 1.0, vT) * 0.92);
  gc *= 1.0 - uNatWet * 0.28;
  gc = mix(gc, vec3(0.03, 0.026, 0.022) * (0.7 + 0.6 * vVar), smoothstep(0.05, 0.6, vGBurn.r));   // V5 (47): carvão
  diffuseColor.rgb = gc;
}
`;

/** Material da grama (Lambert com sombras e luzes). terrain = { heightTex, splatTex, tMin, tSize, hRange, hOffset } */
export function makeGrassMaterial({ color = '#4c7a31', height = 0.35, wind = 0.6, variance = 0.25, fadeDist = 70, terrain = null, width = 1, flower = false, flowerColors = null } = {}) {
  const base = new THREE.Color(color);
  const u = {
    uBladeH: { value: height }, uWind: { value: wind }, uFadeDist: { value: fadeDist }, uWidth: { value: width },
    uBase: { value: base }, uTip: { value: base.clone().offsetHSL(0.035, 0.06, 0.15) }, uVar: { value: variance },
    uFlowerCols: { value: (flowerColors || DEFAULT_FLOWERS).slice(0, 4).map(c => new THREE.Color(c)) },
  };
  while (u.uFlowerCols.value.length < 4) u.uFlowerCols.value.push(u.uFlowerCols.value[0].clone());
  if (terrain) Object.assign(u, {
    uHeightMap: { value: terrain.heightTex }, uSplat: { value: terrain.splatTex },
    uTMin: { value: terrain.tMin }, uTSize: { value: terrain.tSize }, uHRange: { value: terrain.hRange }, uHOffset: { value: terrain.hOffset },
  });
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.defines = {};
  if (terrain) m.defines.GRASS_TERRAIN = '';
  if (flower) m.defines.GRASS_FLOWER = '';
  m.userData.grass = true;
  m.userData.noWeather = true;
  m.userData.u = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, GRASS_SHARED, WIND_U, NATURE_U, BURN_U, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + GRASS_PARS)
      .replace('#include <beginnormal_vertex>', GRASS_MAIN)
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalize(mat3(viewMatrix) * objectNormal);\nvGN = transformedNormal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = gW;')
      .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);\ngl_Position = projectionMatrix * mvPosition;')
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uBase; uniform vec3 uTip; uniform float uVar; uniform vec3 uFlowerCols[4];
        uniform vec3 uSunDir; uniform vec3 uSunColor;
        varying float vT; varying float vVar; varying vec3 vFUv; varying vec3 vGN; varying vec3 vGBurn;
        ${SEASON_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + GRASS_COLOR)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vGN);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 L = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          float bk = pow(max(dot(-normalize(vViewPosition), L), 0.0), 3.0);
          totalEmissiveRadiance += diffuseColor.rgb * uSunColor * (0.05 + 0.12 * bk) * vT * 0.3183;
          totalEmissiveRadiance += vec3(1.0, 0.32, 0.06) * vGBurn.g * (1.0 - vT * 0.7) * 0.55; }`);
    patchToonShader(sh, m);
  };
  m.customProgramCacheKey = () => 'vtt-grass-4' + (terrain ? 't' : '') + (flower ? 'f' : '');   // V9 (4.1)
  return m;
}
export const DEFAULT_FLOWERS = ['#f4d23c', '#e8578f', '#f2f2f6', '#8d6bf0'];

/** Atualiza cor/altura/vento/largura/flores de um material de grama existente. */
export function setGrassLook(mat, { color, height, wind, variance, width, flowerColors }) {
  const u = mat?.userData?.u;
  if (!u) return;
  if (color) { u.uBase.value.set(color); u.uTip.value.copy(u.uBase.value).offsetHSL(0.035, 0.06, 0.15); }
  if (typeof height === 'number') u.uBladeH.value = height;
  if (typeof wind === 'number') u.uWind.value = wind;
  if (typeof variance === 'number') u.uVar.value = variance;
  if (typeof width === 'number') u.uWidth.value = width;
  if (Array.isArray(flowerColors)) flowerColors.slice(0, 4).forEach((c, i) => u.uFlowerCols.value[i]?.set(c));
}

// ---------------------------------------------------------------- V8 (V1): material da flora do anel (um programa só)
// Todas as camadas (grama rasteira, tufos, alta, juncos, samambaia, arbusto, ervas, pedra, 5 arquétipos de flor) usam este
// shader; o que muda entre elas vai em atributos (aVert por vértice; aOffset/aRand/aTint por instância), nunca em defines.
/** V9 (4.x): textura de zonas neutra (peso 0 = cor de hoje) usada quando o terreno não fornece zoneTex. */
const TEX1x1 = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
TEX1x1.needsUpdate = true;

const FLORA_PARS = /* glsl */`
uniform float uBladeH, uWind, uWidth, uFlowerK, uRingR, uRingY;
uniform vec2 uRingC; uniform vec4 uFrust[6];
uniform vec4 uTramplePositions[16]; uniform int uTrampleCount;
uniform sampler2D uHeightMap; uniform sampler2D uSplat; uniform vec2 uTMin; uniform float uTSize; uniform float uHRange; uniform float uHOffset;
uniform sampler2D uZoneTex; varying vec4 vZone;   // V9 (4.x): zonas de cor (lida no vértice)
attribute vec4 aOffset; attribute vec4 aRand; attribute vec4 aTint; attribute vec4 aVert; attribute vec4 aVert2; attribute vec3 aCol;
varying float vT; varying float vVar; varying vec4 vFP; varying vec3 vTint; varying vec3 vCol; varying vec3 vGN; varying vec3 vGBurn; varying vec3 vWP; varying float vSheen; varying float vUp;
${WIND_GLSL}
${WAVE_GLSL}
${SWAY_GLSL}
${SEASON_GLSL}
${BURN_GLSL}
`;

const FLORA_MAIN = /* glsl */`
vec3 gBase = (modelMatrix * vec4(aOffset.x, 0.0, aOffset.y, 1.0)).xyz;
float gDist = distance(uRingC, gBase.xz);
float fadeEnd = aVert.z * uRingR;
bool gCull = gDist > fadeEnd;
float cullY = aOffset.z > -9000.0 ? gBase.y + aOffset.z : uRingY;   // V9 (P2b): planta com altura própria é testada nela
for (int i = 0; i < 6; i++) gCull = gCull || (dot(uFrust[i].xyz, vec3(gBase.x, cullY, gBase.z)) + uFrust[i].w < -4.0);
if (gCull) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
float kind = aVert.w, part = aVert.y, t = aVert.x;
float spec = floor(aTint.a * 255.0 + 0.5);
float vis = 1.0;
if ((aVert2.z > -0.5 && abs(aVert2.z - spec) > 0.5) || (aVert2.z < -1.5 && spec > 2.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   // parte de outra espécie/variante: descarta já (antes só colapsava; mesmo resultado, menos trabalho no vértice)
if (kind < 0.5 && aVert2.w > floor(3.0 + aRand.w * 2.999) - 0.5) vis = 0.0;            // tufo: 3 a 5 lâminas
if (kind > 0.5 && kind < 1.5) vis *= uFlowerK;                                         // flores seguem a estação
vec2 suv = (gBase.xz - uTMin) / uTSize;
vec4 sp = texture2D(uSplat, suv);
vZone = texture2D(uZoneTex, suv);
float gw = sp.r / max(sp.r + sp.g + sp.b + sp.a, 0.001);
bool gEdge = aOffset.w < 0.0;
bool gWater = aOffset.z > -9000.0;
if (!gWater) vis *= gEdge ? smoothstep(0.04, 0.3, gw) : smoothstep(0.12, 0.6, gw);
gBase.y = gWater ? gBase.y + aOffset.z : texture2D(uHeightMap, suv).r * uHRange + uHOffset;
vis *= 1.0 - smoothstep(fadeEnd * 0.7, fadeEnd, gDist);
vGBurn = vttBurnAt(gBase.xz);
if (part != 5.0) {
  vis *= 1.0 - 0.82 * smoothstep(0.1, 0.8, vGBurn.r);
  vis *= 1.0 - 0.88 * smoothstep(0.15, 0.85, uNatSnow);
}
float hmul = 0.5 + aRand.y * 2.0;
float szg = uBladeH / 0.35;
bool blade = kind < 0.5 || kind > 2.5;
float hs = hmul * (kind < 0.5 ? szg : (kind > 2.5 ? sqrt(szg) : 1.0));
float ang = aRand.x * 6.2831853;
float c = cos(ang), s = sin(ang);
float wK = uWidth * (0.85 + 0.3 * aRand.w) * abs(aOffset.w);
vec3 lp = blade ? vec3(position.x * wK, position.y * hs, position.z * wK) : position * hs;
if (blade) { lp.xz *= mix(0.3, 1.0, vis); lp.y *= vis; } else lp *= vis;
vec3 off = vec3(c * lp.x - s * lp.z, lp.y, s * lp.x + c * lp.z);
vec3 wnd = vttWindAt(gBase.xz);
float Lw = length(wnd.xy);
vec2 wd = Lw > 1e-4 ? wnd.xy / Lw : vec2(0.8, 0.3);
vec2 wv = vttWaves(gBase.xz, wd, aRand.x);
float stiff = kind < 0.5 ? 1.0 : (kind > 2.5 ? 0.8 : (kind < 1.5 ? 0.55 : 0.28));
if (part == 5.0) stiff = 0.0;
// V9 (4.1): inclinação (rad) por tipo de planta, da mesma função de vento; pedra (part 5) não balança
vec2 swk = kind < 0.5 ? vec2(${swayGLSL('grass')}) : (kind > 2.5 ? vec2(${swayGLSL('tall')}) : (kind < 1.5 ? vec2(${swayGLSL('flower')}) : vec2(${swayGLSL('under')})));
vec2 bend = vttLean(gBase.xz, aRand.x, swk.x * uWind / 0.6 * (part == 5.0 ? 0.0 : 1.0), swk.y);
bend += vec2(s, -c) * (aRand.z - 0.5) * (blade ? 0.55 : 0.2);
float push = 0.0;
for (int i = 0; i < 16; i++) {
  if (i >= uTrampleCount) break;
  vec2 d = gBase.xz - uTramplePositions[i].xy;
  float l = length(d);
  float rr = uTramplePositions[i].z + 0.45;
  if (l < rr) { float k = (1.0 - l / rr) * uTramplePositions[i].w; bend += d / max(l, 0.001) * k * 3.0 * (1.0 - 0.22 * stiff); push = max(push, k); }
}
bend *= 1.0 + uNatWet * 0.3;
float bl = length(bend);
float bmax = 1.35 + 0.75 * push;   // V9 (4.1): a pisada deita além do que o vento alcança (push = 0: igual)
if (bl > bmax) { bend *= bmax / bl; bl = bmax; }
vec3 arc = vttArc(bend, max(lp.y, 0.0) / max(t, 0.05), t);   // V9 (4.1): arco de comprimento constante
vec3 gW = gBase + off;
gW.xz += arc.xz;
float gLy = lp.y + arc.y;
if (kind > 0.5 && kind < 1.5 && bl > 1e-4) gLy -= dot(off.xz, bend / bl) * sin(bl * t);   // a flor inclina junto com a haste
gW.y = gBase.y + gLy * (1.0 - 0.45 * push * t);
vT = t; vVar = aRand.w; vFP = vec4(part, aVert2.x, aVert2.y, kind); vTint = aTint.rgb; vCol = aCol; vWP = gW;
// V9 (P2b): trevo, musgo e folha caída ainda verde (camada 'cover') tomam a cor da zona; flores e pétalas mantêm a própria
if (kind > 1.5 && kind < 2.5 && part == 1.0 && vTint.g > vTint.r) vTint = mix(vTint, vZone.rgb * (spec < 0.5 ? 1.35 : 1.1) * (0.85 + 0.3 * aRand.z), vZone.a);
vSheen = wv.y * min(1.0, Lw * 0.7) * (blade ? 1.0 : 0.5);
vec3 gn = vec3(c * normal.x - s * normal.z, normal.y, s * normal.x + c * normal.z);
vec3 objectNormal = blade ? normalize(vec3(bend.x * 0.7 - s * 0.35, 1.0, bend.y * 0.7 + c * 0.35)) : ((part == 5.0 || part == 4.0) ? normalize(gn) : normalize(mix(vec3(0.0, 1.0, 0.0), gn, 0.5)));
vUp = objectNormal.y;
`;

const FLORA_COLOR = /* glsl */`
{
  // vFP.x/.w são códigos inteiros constantes por triângulo, mas a interpolação (perspectiva) não é exata: pixels isolados chegam como
  // 0,99999994 e falhavam em todos os "part == N" (caíam no degradê de grama com raiz escura = pontilhado). Arredonda antes de comparar.
  float part = floor(vFP.x + 0.5), u = vFP.y, kind = floor(vFP.w + 0.5);
  float n1 = vttWN(vWP.xz * 0.33), n2 = vttWN(vWP.xz * 0.085 + 7.0);
  // V9 (4.x): cor da zona (vZone.a = peso; 0 = cor global de sempre)
  vec3 zB = mix(uBase, vZone.rgb, vZone.a), zT = mix(uTip, min(vZone.rgb * 1.55 + vec3(0.05, 0.045, 0.0), vec3(1.0)), vZone.a);
  // 3 estágios: raiz escura (AO) -> meio saturado que varia por ruído no mundo (esmeralda / oliva) -> ponta clara/dourada
  vec3 mid = mix(zB * vec3(0.8, 0.95, 0.75), zB * vec3(1.08, 1.12, 0.82), n2) * (0.85 + 0.3 * n1);
  mid *= 1.0 + (vVar - 0.5) * uVar * 2.0;
  vec3 root = mix(vec3(0.045, 0.04, 0.025), zB * 0.2, 0.5);
  vec3 tip = mix(zT * 1.12, vec3(0.9, 0.85, 0.36), (0.3 + 0.3 * n2) * (1.0 - 0.8 * vZone.a));
  float tw = (kind < 0.5 || kind > 2.5) ? 1.0 : 0.4;
  vec3 gc = vT < 0.42 ? mix(root, mid, smoothstep(0.0, 0.42, vT)) : mix(mid, tip, smoothstep(0.45, 1.0, vT) * tw);
  gc *= mix(0.35, 1.0, smoothstep(0.0, 0.5, vT));
  float gdry = vttSeasonF(uNatSeason).w * smoothstep(0.15, 0.85, vVar + 0.25);
  if (part == 1.0) {
    gc = vTint * (0.82 + 0.28 * vVar);
    gc *= mix(0.55, 1.0, smoothstep(0.0, 0.5, u));
    gc = mix(gc, vec3(1.0), 0.14 * smoothstep(0.7, 1.0, u));
  } else if (part == 2.0 || part == 7.0) gc = vCol;
  else if (part == 3.0) gc = mix(vTint * 0.7, vTint * 1.15, u);
  else if (part == 4.0) gc = vTint;
  else if (part == 8.0) gc = mix(vTint * 0.9, vec3(1.0, 0.9, 0.6), u * 0.6);
  else if (part == 5.0) {
    vec3 rk = vCol * (0.75 + 0.5 * n1);
    float moss = smoothstep(0.5, 0.85, vUp) * (0.45 + 0.55 * n2);
    gc = mix(rk, mix(vec3(0.15, 0.33, 0.12), vZone.rgb, vZone.a) * (0.8 + 0.4 * n1), moss * 0.85);   // V9 (P2b): musgo da pedra segue a zona
  } else {
    if (part == 6.0) gc *= vec3(0.85, 0.95, 0.7);
    gc = mix(gc, vec3(0.5, 0.42, 0.2) * (0.8 + 0.4 * vVar), gdry * 0.85);
  }
  gc = mix(gc, vec3(0.88, 0.92, 0.97), uNatSnow * smoothstep(0.25, 1.0, vT) * 0.92 * (part == 5.0 ? 0.3 : 1.0));
  gc *= 1.0 - uNatWet * 0.28;
  gc = mix(gc, vec3(0.03, 0.026, 0.022) * (0.7 + 0.6 * vVar), smoothstep(0.05, 0.6, vGBurn.r));
  diffuseColor.rgb = gc;
}
`;

/** Material único da flora do anel. terrain = { heightTex, splatTex, tMin, tSize, hRange, hOffset } (obrigatório). */
export function makeFloraMaterial({ color = '#4c7a31', height = 0.35, wind = 0.6, variance = 0.25, width = 1, terrain }) {
  const base = new THREE.Color(color);
  const u = {
    uBladeH: { value: height }, uWind: { value: wind }, uWidth: { value: width },
    uBase: { value: base }, uTip: { value: base.clone().offsetHSL(0.035, 0.06, 0.15) }, uVar: { value: variance },
    uHeightMap: { value: terrain.heightTex }, uSplat: { value: terrain.splatTex },
    uTMin: { value: terrain.tMin }, uTSize: { value: terrain.tSize }, uHRange: { value: terrain.hRange }, uHOffset: { value: terrain.hOffset },
    uZoneTex: { value: terrain.zoneTex || TEX1x1 },   // V9 (4.x)
  };
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.userData.grass = true; m.userData.flora = true; m.userData.noWeather = true; m.userData.u = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, GRASS_SHARED, WIND_U, NATURE_U, BURN_U, FLORA_U, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + FLORA_PARS)
      .replace('#include <beginnormal_vertex>', FLORA_MAIN)
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalize(mat3(viewMatrix) * objectNormal);\nvGN = transformedNormal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = gW;')
      .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);\ngl_Position = projectionMatrix * mvPosition;')
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uBase; uniform vec3 uTip; uniform float uVar;
        uniform vec3 uSunDir; uniform vec3 uSunColor;
        varying float vT; varying float vVar; varying vec4 vFP; varying vec3 vTint; varying vec3 vCol; varying vec3 vGN; varying vec3 vGBurn; varying vec3 vWP; varying float vSheen; varying float vUp;
        varying vec4 vZone;
        float vttWH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vttWN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(vttWH(i), vttWH(i + vec2(1.0, 0.0)), f.x), mix(vttWH(i + vec2(0.0, 1.0)), vttWH(i + vec2(1.0, 1.0)), f.x), f.y); }
        ${SEASON_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FLORA_COLOR)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vGN);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 L = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          vec3 Vd = normalize(vViewPosition);
          float bk = pow(max(dot(-Vd, L), 0.0), 3.0);
          float pt = floor(vFP.x + 0.5);
          float leafy = (pt == 5.0 || pt == 2.0 || pt == 7.0 || pt == 4.0) ? 0.0 : 1.0;
          float tipW = (pt == 1.0 || pt == 3.0 || pt == 8.0) ? 1.0 : vT;
          vec3 warm = mix(diffuseColor.rgb, vec3(1.0, 0.82, 0.38), 0.45);
          // translucidez solar (sol por tras/obliquo): brilho quente nas pontas e petalas
          totalEmissiveRadiance += warm * uSunColor * (0.05 + 0.45 * bk) * tipW * leafy * 0.2865;
          // wind sheen: brilho especular que percorre a crista da onda de vento
          float vd = pow(1.0 - abs(dot(normalize(vGN), Vd)), 2.0);
          totalEmissiveRadiance += vec3(1.0, 0.96, 0.7) * uSunColor * vSheen * (0.1 + 0.5 * bk + 0.25 * vd) * vT * leafy * 0.3183;
          totalEmissiveRadiance += vec3(1.0, 0.32, 0.06) * vGBurn.g * (1.0 - vT * 0.7) * 0.55; }`);
    patchToonShader(sh, m);
  };
  m.customProgramCacheKey = () => 'vtt-flora-2';   // V9 (4.1)
  return m;
}

/** Atualiza cor/altura/vento/largura de um material de flora. */
export function setFloraLook(mat, { color, height, wind, variance, width }) {
  const u = mat?.userData?.u;
  if (!u) return;
  if (color) { u.uBase.value.set(color); u.uTip.value.copy(u.uBase.value).offsetHSL(0.035, 0.06, 0.15); }
  if (typeof height === 'number') u.uBladeH.value = height;
  if (typeof wind === 'number') u.uWind.value = wind;
  if (typeof variance === 'number') u.uVar.value = variance;
  if (typeof width === 'number') u.uWidth.value = width;
}

function instancedFrom(base, offAttr, rndAttr) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.getAttribute('position'));
  g.setAttribute('aHead', base.getAttribute('aHead'));
  g.setAttribute('aOffset', offAttr);
  g.setAttribute('aRand', rndAttr);
  g.instanceCount = 0;
  return g;
}

function grassMeshFlags(mesh, capacity) {
  mesh.frustumCulled = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.raycast = () => { };
  mesh.userData.noAO = true;
  mesh.userData.noDepth = true;
  mesh.userData.capacity = capacity;
  return mesh;
}

/** Malha de grama instanciada (offsets/aleatórios em atributos por instância). */
export function makeGrassMesh(material, capacity) {
  const off = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  const rnd = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  off.setUsage(THREE.DynamicDrawUsage); rnd.setUsage(THREE.DynamicDrawUsage);
  return grassMeshFlags(new THREE.Mesh(instancedFrom(bladeGeometry(), off, rnd), material), capacity);
}

/** Flores que compartilham as instâncias de uma malha de grama (as N primeiras). */
export function makeFlowerMesh(grassMesh, material) {
  const g = grassMesh.geometry;
  const geo = instancedFrom(flowerGeometry(), g.getAttribute('aOffset'), g.getAttribute('aRand'));
  const m = grassMeshFlags(new THREE.Mesh(geo, material), grassMesh.userData.capacity);
  m.userData.flower = true;
  return m;
}

// ---------------------------------------------------------------- prop grass-patch
function buildGrassPatch(p) {
  const w = Math.max(0.2, Number(p.w) || 4), d = Math.max(0.2, Number(p.d) || 4);
  const density = Math.max(1, Math.min(120, Number(p.density) || 40));
  const count = Math.min(40000, Math.round(w * d * density));
  const mat = makeGrassMaterial({ color: p.color || '#4c7a31', height: p.height ?? 0.4, wind: p.wind ?? 0.6, width: p.width ?? 1, fadeDist: 90 });
  const mesh = makeGrassMesh(mat, count);
  const r = rng(p.seed || 7);
  const off = mesh.geometry.getAttribute('aOffset').array, rnd = mesh.geometry.getAttribute('aRand').array;
  for (let i = 0; i < count; i++) {
    off[i * 2] = (r() - 0.5) * w; off[i * 2 + 1] = (r() - 0.5) * d;
    rnd[i * 4] = r(); rnd[i * 4 + 1] = r(); rnd[i * 4 + 2] = r(); rnd[i * 4 + 3] = r();
  }
  mesh.geometry.instanceCount = count;
  const hh = (p.height ?? 0.4) * 1.6;
  mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, hh / 2, 0), Math.hypot(w, d) / 2 + 1);
  mesh.geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-w / 2, 0, -d / 2), new THREE.Vector3(w / 2, hh, d / 2));
  const group = new THREE.Group();
  group.add(mesh);
  let fmat = null, fmesh = null;
  const fl = Math.max(0, Math.min(0.3, Number(p.flowers) || 0));
  if (fl > 0) {
    fmat = makeGrassMaterial({ color: p.color || '#4c7a31', height: p.height ?? 0.4, wind: p.wind ?? 0.6, fadeDist: 90, flower: true, flowerColors: p.flowerColors });
    fmesh = makeFlowerMesh(mesh, fmat);
    fmesh.geometry.instanceCount = Math.floor(count * fl);
    fmesh.geometry.boundingSphere = mesh.geometry.boundingSphere;
    group.add(fmesh);
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: new THREE.Color(p.color || '#4c7a31').multiplyScalar(0.5), roughness: 1 }));
  ground.position.y = 0.004;
  ground.receiveShadow = true;
  group.add(ground);
  // V6 (item 4): lâminas dentro de água (qualquer tipo) somem — refeito só quando a máscara da água muda ou o
  // gramado é movido (nada por quadro além de comparar 4 números)
  const baseOff = Float32Array.from(off), baseRnd = Float32Array.from(rnd);
  const fl0 = fmesh ? fmesh.geometry.instanceCount : 0;
  let seenV = -1, seenX = NaN, seenZ = NaN, seenR = NaN;
  const refilter = () => {
    const m = group.matrixWorld.elements;
    if (seenV === COVER_CPU.version && seenX === m[12] && seenZ === m[14] && seenR === m[0] + m[2]) return;
    seenV = COVER_CPU.version; seenX = m[12]; seenZ = m[14]; seenR = m[0] + m[2];
    let n = 0, nf = 0;
    for (let i = 0; i < count; i++) {
      const lx = baseOff[i * 2], lz = baseOff[i * 2 + 1];
      if (COVER_CPU.data && waterCoverAt(m[0] * lx + m[8] * lz + m[12], m[2] * lx + m[10] * lz + m[14], m[13] + 0.004)) continue;
      off[n * 2] = lx; off[n * 2 + 1] = lz;
      for (let k = 0; k < 4; k++) rnd[n * 4 + k] = baseRnd[i * 4 + k];
      if (i < fl0) nf++;
      n++;
    }
    mesh.geometry.instanceCount = n;
    mesh.geometry.getAttribute('aOffset').needsUpdate = true; mesh.geometry.getAttribute('aRand').needsUpdate = true;
    if (fmesh) fmesh.geometry.instanceCount = Math.min(nf, n);
  };
  return {
    object: group,
    tick: () => { if (group.parent) refilter(); },
    dispose: () => { mesh.geometry.dispose(); mat.dispose(); fmesh?.geometry.dispose(); fmat?.dispose(); },
  };
}

// ================================================================ ÁRVORES
// V8 (V2, 3.4/A3a): gnarl = quanto o tronco/galhos se retorcem (0 reto … 1 muito torto), lobes = volumes assimétricos de folhagem da copa
// (sobre os cachos das pontas dos galhos). O MESMO gerador serve todos os biomas, o Japão feudal (sakura/momiji/matsu) incluído.
const SPECIES = {
  oak: { label: 'Carvalho', leaf: '#4f7f2e', bark: '#5a4632', trunkR: 0.055, trunkH: 0.4, branches: 6, levels: 2, spread: 0.85, cluster: 0.24, cards: 16, deciduous: true, gnarl: 0.55, lobes: 5, h0: 6 },
  birch: { label: 'Bétula', leaf: '#7fa63a', bark: '#e8e4dc', trunkR: 0.028, trunkH: 0.45, branches: 7, levels: 2, spread: 0.45, cluster: 0.16, cards: 12, deciduous: true, birch: true, gnarl: 0.3, lobes: 4, h0: 7 },
  sakura: { label: 'Cerejeira (sakura)', leaf: '#5d8a3a', bark: '#4b3229', trunkR: 0.05, trunkH: 0.35, branches: 6, levels: 2, spread: 0.95, cluster: 0.22, cards: 16, deciduous: true, blossom: '#f6b3cf', bloomBoost: 1, gnarl: 0.8, lobes: 6, sakura: true, h0: 5 },
  // V8 (V2, A3a): bordo japonês — folhas palmadas; some o verde e fica vermelho/laranja (a estação/vida da árvore mistura o tom por cacho)
  momiji: { label: 'Bordo japonês (momiji)', leaf: '#c4361a', bark: '#4a382d', trunkR: 0.045, trunkH: 0.34, branches: 7, levels: 2, spread: 0.92, cluster: 0.2, cards: 16, deciduous: true, maple: true, gnarl: 0.7, lobes: 6, h0: 5 },
  // V8 (V2, A3a): pinheiro japonês (matsu) — tronco inclinado e retorcido, copa em plataformas/nuvens de agulhas sobre galhos longos
  matsu: { label: 'Pinheiro japonês (matsu)', leaf: '#2f5d3a', bark: '#6a4333', trunkR: 0.05, trunkH: 0.6, branches: 6, levels: 1, spread: 1.1, cluster: 0.2, cards: 14, evergreen: true, matsu: true, gnarl: 1, h0: 6 },
  willow: { label: 'Salgueiro', leaf: '#8db54a', bark: '#4f4232', trunkR: 0.05, trunkH: 0.38, branches: 6, levels: 2, spread: 0.7, cluster: 0.2, cards: 6, deciduous: true, willow: true, gnarl: 0.5, h0: 6 },
  pine: { label: 'Pinheiro', leaf: '#2f5a32', bark: '#4a3526', trunkR: 0.035, pine: true, h0: 9 },
  palm: { label: 'Palmeira', leaf: '#4d8a2f', bark: '#7a6447', trunkR: 0.032, palm: true, h0: 7 },
  dead: { label: 'Árvore morta', leaf: '#000000', bark: '#3a3533', trunkR: 0.045, trunkH: 0.4, branches: 7, levels: 3, spread: 0.9, dead: true, h0: 5 },
  // V5 (106): arbustos instanciados como as árvores (folhagem em cartões, vento, estação, neve, fogo) — 'pack:bush'
  bush: { label: 'Arbusto', leaf: '#3d6b2f', bark: '#4a3a2a', trunkR: 0.03, shrub: true, cluster: 0.3, cards: 15, h0: 1, hidden: true },
  boxwood: { label: 'Arbusto perene', leaf: '#2f5a2c', bark: '#4a3a2a', trunkR: 0.03, shrub: true, evergreen: true, cluster: 0.27, cards: 17, h0: 1, hidden: true },
};
export const TREE_SPECIES = Object.entries(SPECIES).filter(([, s]) => !s.hidden).map(([id, s]) => ({ id, label: s.label }));
export const TREE_SEASONS = [{ id: 'summer', label: 'Verão' }, { id: 'spring', label: 'Primavera' }, { id: 'autumn', label: 'Outono' }, { id: 'winter', label: 'Inverno' }];
export const TREE_LIFE = [
  { id: 'auto', label: '🔄 Segue a estação', code: 0 },
  { id: 'bloom', label: '🌸 Florida', code: 1 },
  { id: 'green', label: '🌳 Verde', code: 2 },
  { id: 'autumn', label: '🍂 Outono (folhas caindo)', code: 3 },
  { id: 'bare', label: '🪵 Sem folhas', code: 4 },
  { id: 'dead', label: '💀 Morta', code: 5 },
];
export const FRUITS = {
  apple: { label: '🍎 Maçã', name: 'Maçã', icon: '🍎', color: '#c0262b', r: 0.09 },
  orange: { label: '🍊 Laranja', name: 'Laranja', icon: '🍊', color: '#f0861a', r: 0.095 },
  cherry: { label: '🍒 Cereja', name: 'Cereja', icon: '🍒', color: '#9e0f22', r: 0.05 },
  pear: { label: '🍐 Pera', name: 'Pera', icon: '🍐', color: '#c3c447', r: 0.075, stretch: 1.3 },
  lemon: { label: '🍋 Limão', name: 'Limão', icon: '🍋', color: '#f2dc3a', r: 0.06, stretch: 1.15 },
  plum: { label: '🟣 Ameixa', name: 'Ameixa', icon: '🟣', color: '#5a1f5c', r: 0.05 },
  peach: { label: '🍑 Pêssego', name: 'Pêssego', icon: '🍑', color: '#f4a072', r: 0.07 },
  mango: { label: '🥭 Manga', name: 'Manga', icon: '🥭', color: '#e7a22a', r: 0.085, stretch: 1.35 },
  coconut: { label: '🥥 Coco', name: 'Coco', icon: '🥥', color: '#5b4127', r: 0.14 },
  pinecone: { label: '🌰 Pinha', name: 'Pinha', icon: '🌰', color: '#6b4a2b', r: 0.06, stretch: 1.6 },
};
/** Semente que cada espécie dá quando a árvore não tem fruta definida. */
export const SPECIES_SEED = { oak: 'Bolota (semente de carvalho)', birch: 'Semente de bétula', sakura: 'Semente de cerejeira', momiji: 'Semente de bordo', matsu: 'Pinhão de matsu', willow: 'Muda de salgueiro', pine: 'Pinhão', palm: 'Coco (semente)', dead: 'Semente seca' };
/** Frutas que ficam o ano todo (não seguem a estação). */
const EVERGREEN_FRUIT = new Set(['coconut', 'pinecone']);

/** Cores de florada (primavera). */
export const BLOSSOM_COLORS = [
  { id: 'pink', label: 'Rosa', color: '#f49ac2' },
  { id: 'lightpink', label: 'Rosa-claro', color: '#f9c3d8' },
  { id: 'magenta', label: 'Magenta', color: '#e0509a' },
  { id: 'white', label: 'Branca', color: '#fbf3ee' },
  { id: 'lilac', label: 'Lilás', color: '#bb90e8' },
  { id: 'purple', label: 'Roxa (ipê-roxo)', color: '#9152d6' },
  { id: 'blue', label: 'Azul-lilás (jacarandá)', color: '#8796ee' },
  { id: 'yellow', label: 'Amarela (ipê-amarelo)', color: '#f5d02e' },
  { id: 'orange', label: 'Laranja', color: '#f39234' },
  { id: 'red', label: 'Vermelha (flamboyant)', color: '#e2412f' },
  { id: 'peach', label: 'Pêssego', color: '#f8b08a' },
];
/** Paleta automática por espécie (cada árvore sorteia uma pela semente). */
const SPECIES_BLOSSOMS = {
  oak: ['white', 'pink', 'peach', 'lightpink', 'yellow', 'lilac'],
  birch: ['yellow', 'lilac', 'white', 'pink', 'orange'],
  sakura: ['pink', 'lightpink', 'magenta', 'pink', 'white'],
  momiji: ['red', 'orange'], matsu: ['yellow'],
  willow: ['yellow', 'pink', 'lilac', 'white'],
  palm: ['white', 'yellow'],
  pine: ['yellow'], dead: ['white'],
  bush: ['white', 'pink', 'magenta', 'lilac', 'yellow', 'red', 'peach', 'blue'], boxwood: ['white', 'yellow', 'lightpink'],
};
const blossomHex = id => BLOSSOM_COLORS.find(b => b.id === id)?.color || null;

/**
 * Cor da florada de uma árvore: params.blossomColor (cor ou id) > modo da cena (scene.nature.blossom:
 * 'auto' por espécie | 'mixed' variadas | id/#hex para todas) > paleta da espécie sorteada pela semente.
 */
export function blossomColorFor(species, seed, own, sceneMode = 'auto') {
  if (own) return blossomHex(own) || own;
  if (sceneMode && sceneMode !== 'auto' && sceneMode !== 'mixed') return blossomHex(sceneMode) || sceneMode;
  const list = sceneMode === 'mixed' ? BLOSSOM_COLORS.map(b => b.id) : (SPECIES_BLOSSOMS[species] || SPECIES_BLOSSOMS.oak);
  const h = Math.abs(Math.sin((seed + 1) * 12.9898 + species.length * 7.13) * 43758.5453) % 1;
  return blossomHex(list[Math.floor(h * list.length)]) || '#f49ac2';
}

/** Frutas na árvore: { amount 0..1 da estação, ripe 0..1, max (posições), left (sem as colhidas) }. */
export function treeFruitState(rec, now = Date.now(), regrowMin = 5) {
  if (!rec.fruit || !FRUITS[rec.fruit] || rec.life >= 4 || (rec.growth ?? 1) < 0.85) return { amount: 0, ripe: 0, max: 0, left: 0 };
  const f = rec.season >= 0 ? seasonFactors(rec.season) : seasonFactors(NATURE_U.uNatSeason.value);
  const ev = EVERGREEN_FRUIT.has(rec.fruit);
  const amount = ev ? 1 : rec.life === 1 ? 0 : rec.life === 3 ? 0.4 : rec.life === 2 ? 1 : f.fruit;
  const ripe = ev || rec.life === 2 || rec.life === 3 ? 1 : f.ripe;
  const pts = rec.fruitN ?? 16;
  const max = amount <= 0.02 ? 0 : Math.round(pts * Math.min(1, amount * 1.4));
  return { amount, ripe, max, left: fruitLeft(rec.entity?.nature, max, now, regrowMin * 60000) };
}

/** Quantas frutas restam (entity.nature.harvest = { taken, at }: as colhidas voltam 1 a cada regrowMs). */
export function fruitLeft(nat, max, now, regrowMs) {
  const h = nat?.harvest;
  if (!h || !(h.taken > 0)) return max;
  const back = regrowMs > 0 ? Math.floor(Math.max(0, now - (h.at || 0)) / regrowMs) : 0;
  return Math.max(0, Math.min(max, max - Math.max(0, h.taken - back)));
}

/** Crescimento de uma muda plantada (params.planted = { at, minutes }) → 0..1. */
export function treeGrowth(params, now = Date.now()) {
  const pl = params?.planted;
  if (!pl || !(pl.minutes > 0)) return 1;
  return Math.max(0, Math.min(1, (now - (pl.at || 0)) / (pl.minutes * 60000)));
}
const VARIANTS = 4;

const texCache = new Map();
const geoCache = new Map();

function barkTexture(kind, color) {
  const key = 'bark|' + kind + '|' + color;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  const base = new THREE.Color(color);
  g.fillStyle = '#' + base.getHexString(); g.fillRect(0, 0, 128, 256);
  const r = rng(kind.length * 97 + 3);
  if (kind === 'birch') {
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(30,25,20,${0.5 + r() * 0.4})`; g.fillRect(r() * 128, r() * 256, 6 + r() * 20, 1.5 + r() * 3); }
  } else if (kind === 'palm') {
    for (let y = 0; y < 256; y += 16) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(0, y, 128, 3); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, y + 3, 128, 2); }
  } else {
    // V8 (V2, 3.4): casca em placas com sulcos fundos (a luminância vira relevo no shader: bump por derivadas). Sulcos ondulados e
    // PERIÓDICOS (somas de senos de frequência inteira: sem emenda), cristas claras ao lado, rachaduras curtas e musgo.
    const W = 128, Ht = 256, cols = 8, TAU = Math.PI * 2;
    for (let i = 0; i < cols; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,235,210'},${0.05 + r() * 0.09})`; g.fillRect(i * W / cols, 0, W / cols, Ht); }
    const wave = (x0, ph1, ph2, a1, a2) => y => x0 + Math.sin(y / Ht * TAU * 2 + ph1) * a1 + Math.sin(y / Ht * TAU * 5 + ph2) * a2;
    for (let i = 0; i < cols * 2; i++) {
      const fx = wave((i + 0.5) / 2 * W / cols * 1.0 + (r() - 0.5) * 5, r() * TAU, r() * TAU, 3 + r() * 4, 1 + r() * 2);
      for (const dx of [-W, 0, W]) {
        g.strokeStyle = 'rgba(255,230,200,0.16)'; g.lineWidth = 2.2; g.beginPath(); for (let y = 0; y <= Ht; y += 8) g.lineTo(fx(y) + 4 + dx, y); g.stroke();
        g.strokeStyle = `rgba(0,0,0,${0.5 + r() * 0.3})`; g.lineWidth = 2.5 + r() * 3.5; g.beginPath(); for (let y = 0; y <= Ht; y += 8) g.lineTo(fx(y) + dx, y); g.stroke();
      }
    }
    for (let i = 0; i < 46; i++) {   // placas: rachaduras curtas cruzando os sulcos
      const x = r() * W, y = r() * Ht, l = 6 + r() * 16;
      g.strokeStyle = `rgba(0,0,0,${0.25 + r() * 0.3})`; g.lineWidth = 1 + r() * 1.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + (r() - 0.5) * 3); g.stroke();
    }
    // musgo/variação
    for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(${60 + r() * 30},${70 + r() * 30},40,${0.08 + r() * 0.1})`; g.beginPath(); g.ellipse(r() * 128, r() * 256, 4 + r() * 12, 8 + r() * 20, 0, 0, 7); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.userData.shared = true;
  texCache.set(key, t);
  return t;
}

/** Textura de cacho de folhas (cor de verão) + máscara de flores no mesmo layout. */
function leafTextures(kind, colors) {
  const key = 'leaf2|' + kind + '|' + colors.join(',');
  if (texCache.has(key)) return texCache.get(key);
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const m = document.createElement('canvas'); m.width = m.height = S;
  const g = c.getContext('2d'), gm = m.getContext('2d');
  gm.fillStyle = '#000'; gm.fillRect(0, 0, S, S);
  const r = rng(key.length * 131 + 17);
  // máscara da florada: vermelho = pétala, verde = miolo (estames amarelos). A cor vem por árvore (shader).
  const blossom = (x, y, rad, v = 1) => {
    gm.fillStyle = v < 1 ? `rgb(${Math.round(v * 255)},0,0)` : '#f00';
    const rot = r() * 6.28;
    for (let k = 0; k < 5; k++) { const pa = rot + k / 5 * Math.PI * 2; gm.beginPath(); gm.ellipse(x + Math.cos(pa) * rad, y + Math.sin(pa) * rad, rad * 0.95, rad * 0.7, pa, 0, 7); gm.fill(); }
    gm.fillStyle = '#ff0'; gm.beginPath(); gm.arc(x, y, rad * 0.45, 0, 7); gm.fill();
  };
  if (kind === 'willow') {
    for (let i = 0; i < 26; i++) {
      const x = 8 + r() * (S - 16);
      for (let y = 0; y < S - 6; y += 7 + r() * 5) {
        g.fillStyle = colors[(r() * colors.length) | 0];
        g.beginPath(); g.ellipse(x + Math.sin(y * 0.05 + i) * 4, y, 2.2, 6, 0.2, 0, 7); g.fill();
        if (r() < 0.2) blossom(x + Math.sin(y * 0.05 + i) * 4, y, 2.6);
      }
    }
  } else if (kind === 'needle') {
    // V5 (106): ramo de pinheiro visto de cima — galho central (u = 0 junto ao tronco → 1 na ponta) com raminhos
    // laterais, agulhas finas dos dois lados (mais escuras por baixo, pontas novas mais claras)
    const tipCol = '#' + new THREE.Color(colors[0]).offsetHSL(0.03, 0.08, 0.13).getHexString();
    const twig = (x0, y0, x1, y1, w, nl, dark) => {
      const len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len;
      for (let s = 0; s < len; s += 1.9) {
        const k = s / len, px = x0 + ux * s, py = y0 + uy * s;
        const L = nl * (0.6 + 0.4 * Math.sin(Math.min(1, k * 1.4) * Math.PI * 0.5)) * (1 - k * 0.45) * (0.8 + r() * 0.4);
        for (const sg of [-1, 1]) {
          const ang = sg * (0.75 + r() * 0.45), ca = Math.cos(ang), sa = Math.sin(ang);
          const dx = ux * ca - uy * sa, dy = ux * sa + uy * ca;
          g.strokeStyle = dark ? 'rgba(12,28,16,0.9)' : (k > 0.82 && r() < 0.6 ? tipCol : colors[(r() * colors.length) | 0]);
          g.lineWidth = dark ? 2.4 : 1.3 + r() * 0.9;
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + dx * L, py + dy * L); g.stroke();
        }
      }
      g.strokeStyle = '#4a3523'; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    };
    const subs = [];
    for (let x = 18; x < S - 40; x += 20 + r() * 10) for (const sg of [-1, 1]) if (r() < 0.85) {
      const k = x / S, a = sg * (0.55 + r() * 0.35), len = (S * 0.36) * (1 - k * 0.7) * (0.75 + r() * 0.35);
      subs.push([x, S / 2 + sg * 2, x + Math.cos(a) * len, S / 2 + Math.sin(a) * len]);
    }
    for (const sb of subs) twig(sb[0], sb[1], sb[2], sb[3], 1.4, 13, true);      // sombra das agulhas de baixo
    for (const sb of subs) twig(sb[0], sb[1], sb[2], sb[3], 1.4, 12, false);
    twig(4, S / 2, S - 6, S / 2 + (r() - 0.5) * 6, 3, 17, false);
  } else if (kind === 'maple') {
    // V8 (V2, A3a): folhas palmadas de bordo (5 lobos pontudos, nervuras) em tons variados, sobrepostas num cacho denso
    const LOBES = [[-Math.PI / 2, 1], [-Math.PI / 2 - 0.95, 0.84], [-Math.PI / 2 + 0.95, 0.84], [-Math.PI / 2 - 1.95, 0.5], [-Math.PI / 2 + 1.95, 0.5]].sort((a, b) => a[0] - b[0]);
    const leaf = (x, y, s, rot, col) => {
      g.save(); g.translate(x, y); g.rotate(rot);
      g.fillStyle = col; g.beginPath();
      for (let k = 0; k < LOBES.length; k++) {
        const [a, L] = LOBES[k], nxt = LOBES[(k + 1) % LOBES.length];
        const am = k === LOBES.length - 1 ? (a + nxt[0] + Math.PI * 2) / 2 : (a + nxt[0]) / 2;
        g.lineTo(Math.cos(a - 0.17) * s * L * 0.55, Math.sin(a - 0.17) * s * L * 0.55);
        g.lineTo(Math.cos(a) * s * L, Math.sin(a) * s * L);
        g.lineTo(Math.cos(a + 0.17) * s * L * 0.55, Math.sin(a + 0.17) * s * L * 0.55);
        g.lineTo(Math.cos(am) * s * 0.28, Math.sin(am) * s * 0.28);
      }
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(40,10,5,0.35)'; g.lineWidth = 1;
      for (const [a, L] of LOBES) { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * s * L * 0.9, Math.sin(a) * s * L * 0.9); g.stroke(); }
      g.restore();
    };
    for (let i = 0; i < 150; i++) {
      const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * (S * 0.4);
      leaf(S / 2 + Math.cos(a) * rad, S / 2 + Math.sin(a) * rad, 15 + r() * 11, r() * Math.PI * 2, colors[(r() * colors.length) | 0]);
    }
  } else if (kind === 'blossom') {
    // V8 (V2, A3a): cacho de cerejeira — folhinhas verdes (fora da época) e máscara de florada DENSA com flores de 5 pétalas em
    // intensidades variadas (a cor rosa vem por árvore/cacho no shader: camadas de rosa suave, do branco ao magenta)
    for (let i = 0; i < 110; i++) {
      const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * (S * 0.44);
      g.save(); g.translate(S / 2 + Math.cos(a) * rad, S / 2 + Math.sin(a) * rad); g.rotate(r() * Math.PI * 2);
      g.fillStyle = colors[(r() * colors.length) | 0];
      g.beginPath(); g.ellipse(0, 0, 4 + r() * 3, 8 + r() * 4, 0, 0, 7); g.fill();
      g.restore();
    }
    for (let i = 0; i < 230; i++) { const a = r() * Math.PI * 2, rad = Math.pow(r(), 0.6) * (S * 0.44); blossom(S / 2 + Math.cos(a) * rad, S / 2 + Math.sin(a) * rad, 4.2 + r() * 3.4, 0.55 + r() * 0.45); }
  } else if (kind === 'frond') {
    g.strokeStyle = colors[0]; g.lineWidth = 5;
    g.beginPath(); g.moveTo(S / 2, S); g.lineTo(S / 2, 0); g.stroke();
    for (let y = 8; y < S - 4; y += 6) {
      const len = (S / 2 - 6) * Math.sin((y / S) * Math.PI) * (0.75 + r() * 0.25);
      g.strokeStyle = colors[(r() * colors.length) | 0]; g.lineWidth = 3.5;
      for (const sgn of [-1, 1]) { g.beginPath(); g.moveTo(S / 2, y); g.quadraticCurveTo(S / 2 + sgn * len * 0.6, y - 4, S / 2 + sgn * len, y + 10); g.stroke(); }
    }
  } else {
    // 'small' (V5, 106): folhinhas miúdas e densas do arbusto perene (buxinho)
    const n = kind === 'birch' ? 170 : kind === 'small' ? 300 : 130;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * (S * 0.44);
      const x = S / 2 + Math.cos(a) * rad, y = S / 2 + Math.sin(a) * rad;
      const lw = kind === 'birch' ? 5 : kind === 'small' ? 3.6 : 7, lh = kind === 'birch' ? 8 : kind === 'small' ? 5.5 : 12;
      g.save(); g.translate(x, y); g.rotate(r() * Math.PI * 2);
      g.fillStyle = colors[(r() * colors.length) | 0];
      g.beginPath(); g.ellipse(0, 0, lw + r() * 3, lh + r() * 4, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -lh); g.lineTo(0, lh); g.stroke();
      g.restore();
    }
    for (let i = 0; i < 120; i++) { const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * (S * 0.42); blossom(S / 2 + Math.cos(a) * rad, S / 2 + Math.sin(a) * rad, 3.6 + r() * 1.6); }
  }
  const mk = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.shared = true; return t; };
  const out = { map: mk(c, true), bloom: mk(m, false) };
  texCache.set(key, out);
  return out;
}

/** Tipo de textura de folhagem da espécie. */
function leafKindOf(sp) { return sp.pine || sp.matsu ? 'needle' : sp.palm ? 'frond' : sp.willow ? 'willow' : sp.birch ? 'birch' : sp.maple ? 'maple' : sp.sakura ? 'blossom' : sp.evergreen ? 'small' : 'round'; }

function leafColors(sp, leafColor) {
  const base = new THREE.Color(leafColor || sp.leaf);
  const hex = c => '#' + c.getHexString();
  const vary = (dh, ds, dl) => hex(base.clone().offsetHSL(dh, ds, dl));
  return [vary(0, 0, 0), vary(0.02, 0.02, 0.07), vary(-0.02, 0, -0.07), vary(0.04, -0.05, -0.02), vary(-0.01, 0.05, 0.12)];
}

/**
 * Ramo cilíndrico afunilado de a até b (cor branca: a textura dá a cor), escrito direto no acumulador
 * { pos, nor, uv } (triângulos soltos) — mesma forma da CylinderGeometry(r1, r0, len, radial, 2, aberta),
 * sem criar uma geometria por galho (uma árvore tem ~70 galhos).
 */
const _bq = new THREE.Quaternion(), _bu = new THREE.Vector3(), _bw = new THREE.Vector3(), _bd = new THREE.Vector3();
function branchGeo(acc, a, b, r0, r1, radial) {
  _bd.subVectors(b, a);
  const len = _bd.length();
  if (len < 1e-5) return;
  _bd.multiplyScalar(1 / len);
  _bq.setFromUnitVectors(UP, _bd);
  _bu.set(1, 0, 0).applyQuaternion(_bq); _bw.set(0, 0, 1).applyQuaternion(_bq);
  const slope = (r0 - r1) / len;
  // anéis de cima (t=1) para baixo (t=0), como a CylinderGeometry
  const ring = (t, i, out) => {
    const th = i / radial * Math.PI * 2, sn = Math.sin(th), cs = Math.cos(th), rad = r0 + (r1 - r0) * t;
    const ox = _bu.x * sn + _bw.x * cs, oy = _bu.y * sn + _bw.y * cs, oz = _bu.z * sn + _bw.z * cs;
    out.px = a.x + _bd.x * t * len + ox * rad; out.py = a.y + _bd.y * t * len + oy * rad; out.pz = a.z + _bd.z * t * len + oz * rad;
    let nx = ox + _bd.x * slope, ny = oy + _bd.y * slope, nz = oz + _bd.z * slope;
    const l = Math.hypot(nx, ny, nz) || 1;
    out.nx = nx / l; out.ny = ny / l; out.nz = nz / l;
    out.u = i / radial; out.v = t * len * 0.8;
  };
  const V = [{}, {}, {}, {}];
  const put = o => { acc.pos.push(o.px, o.py, o.pz); acc.nor.push(o.nx, o.ny, o.nz); acc.uv.push(o.u, o.v); };
  for (let y = 0; y < 2; y++) {
    const t0 = 1 - y / 2, t1 = 1 - (y + 1) / 2;
    for (let x = 0; x < radial; x++) {
      ring(t0, x, V[0]); ring(t1, x, V[1]); ring(t1, x + 1, V[2]); ring(t0, x + 1, V[3]);
      put(V[0]); put(V[1]); put(V[3]); put(V[1]); put(V[2]); put(V[3]);
    }
  }
}
/**
 * V8 (V2): tubo CONTÍNUO ao longo de uma polilinha (anéis compartilhados entre os trechos, quadro por transporte paralelo):
 * o tronco retorcido não abre frestas nas curvas como uma fila de cilindros soltos. radii[i] = raio no ponto i.
 */
const _tq = new THREE.Quaternion(), _td0 = new THREE.Vector3(), _td1 = new THREE.Vector3();
function tubeGeo(acc, pts, radii, radial) {
  const n = pts.length;
  if (n < 2) return;
  const dirs = [], us = [], ws = [], lens = [0];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    dirs.push(new THREE.Vector3().subVectors(b, a).normalize());
    if (i) lens.push(lens[i - 1] + pts[i].distanceTo(pts[i - 1]));
  }
  _td0.copy(dirs[0]); _tq.setFromUnitVectors(UP, _td0);
  let u = new THREE.Vector3(1, 0, 0).applyQuaternion(_tq), w = new THREE.Vector3(0, 0, 1).applyQuaternion(_tq);
  for (let i = 0; i < n; i++) {
    if (i) { _tq.setFromUnitVectors(dirs[i - 1], dirs[i]); u = u.clone().applyQuaternion(_tq); w = w.clone().applyQuaternion(_tq); }
    us.push(u); ws.push(w);
  }
  const ringAt = (j, i, out) => {
    const th = i / radial * Math.PI * 2, sn = Math.sin(th), cs = Math.cos(th), d = dirs[j], rad = radii[j];
    const ox = us[j].x * sn + ws[j].x * cs, oy = us[j].y * sn + ws[j].y * cs, oz = us[j].z * sn + ws[j].z * cs;
    const jn = Math.min(n - 1, j + 1), jp = Math.max(0, j - 1), dl = Math.max(1e-4, lens[jn] - lens[jp]);
    const slope = (radii[jp] - radii[jn]) / dl;
    out.px = pts[j].x + ox * rad; out.py = pts[j].y + oy * rad; out.pz = pts[j].z + oz * rad;
    const nx = ox + d.x * slope, ny = oy + d.y * slope, nz = oz + d.z * slope, l = Math.hypot(nx, ny, nz) || 1;
    out.nx = nx / l; out.ny = ny / l; out.nz = nz / l;
    out.u = i / radial; out.v = lens[j] * 0.8;
  };
  const V = [{}, {}, {}, {}];
  const put = o => { acc.pos.push(o.px, o.py, o.pz); acc.nor.push(o.nx, o.ny, o.nz); acc.uv.push(o.u, o.v); };
  for (let j = 0; j < n - 1; j++) {
    for (let x = 0; x < radial; x++) {
      ringAt(j + 1, x, V[0]); ringAt(j, x, V[1]); ringAt(j, x + 1, V[2]); ringAt(j + 1, x + 1, V[3]);
      put(V[0]); put(V[1]); put(V[3]); put(V[1]); put(V[2]); put(V[3]);
    }
  }
}
function triGeometry(acc) {
  if (!acc.pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  return g;
}

/** Atributo por cartão: x = ordem de queda, y = tom de outono, z = flor, w = mancha de neve. */
function cardAttr(g, r) {
  const a = [r(), r(), r(), r()];
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) arr.set(a, i * 4);
  g.setAttribute('aCard', new THREE.BufferAttribute(arr, 4));
  return g;
}

/**
 * Acumulador dos cartões de folha: escreve direto nos arrays (sem criar uma BufferGeometry por cartão).
 * Uma copa de carvalho tem ~700 cartões: assim o lote novo sai ~5× mais rápido (sem quadro longo).
 */
class LeafAcc {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.card = []; }
  /** Quad na ordem da PlaneGeometry (0 sup-esq, 1 sup-dir, 2 inf-esq, 3 inf-dir); N = normais por canto. */
  quad(P, N, a) {
    for (const i of QUAD_TRIS) {
      this.pos.push(P[i].x, P[i].y, P[i].z); this.nor.push(N[i].x, N[i].y, N[i].z);
      this.uv.push(QUAD_UV[i * 2], QUAD_UV[i * 2 + 1]); this.card.push(a[0], a[1], a[2], a[3]);
    }
  }
  /** Geometria não indexada inteira (frondes da palmeira). */
  append(g, a) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      this.pos.push(P.getX(i), P.getY(i), P.getZ(i)); this.nor.push(N.getX(i), N.getY(i), N.getZ(i));
      this.uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); this.card.push(a[0], a[1], a[2], a[3]);
    }
  }
  geometry() {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aCard', new THREE.Float32BufferAttribute(this.card, 4));
    return g;
  }
}
const QUAD_TRIS = [0, 2, 1, 2, 3, 1];
const QUAD_UV = [0, 1, 1, 1, 0, 0, 1, 0];
const _cm = new THREE.Matrix4(), _cr = new THREE.Matrix4();
const _QP = [0, 1, 2, 3].map(() => new THREE.Vector3()), _QN = [0, 1, 2, 3].map(() => new THREE.Vector3());

/** nc/nr (opcionais): centro e raio de onde saem as normais (arbusto: a copa inteira sombreia como um domo). */
function clusterCards(center, radius, count, r, acc, cardSize = 1.25, nc = center, nr = radius, sc = null, flat = 0) {
  // V8 (V2): sc = [sx, sy, sz] estica o volume (copa assimétrica / plataforma achatada); flat > 0 deita os cartões (agulhas do matsu)
  const sx = sc ? sc[0] : 1, sy = sc ? sc[1] : 1, sz = sc ? sc[2] : 1;
  for (let k = 0; k < count; k++) {
    const u = r() * 2 - 1, th = r() * Math.PI * 2, rr = radius * Math.cbrt(r()) * 0.75;
    const s = Math.sqrt(1 - u * u);
    const px = center.x + Math.cos(th) * s * rr * sx, py = center.y + u * rr * 0.75 * sy, pz = center.z + Math.sin(th) * s * rr * sz;
    const h = radius * cardSize * (0.75 + r() * 0.5) / 2;
    if (flat > 0) { _cm.makeRotationX(Math.PI / 2 + (r() - 0.5) * flat * 2); _cr.makeRotationY(r() * Math.PI * 2); _cm.premultiply(_cr); }
    else { _cm.makeRotationX(r() * Math.PI); _cr.makeRotationY(r() * Math.PI * 2); _cm.premultiply(_cr); _cr.makeRotationZ(r() * Math.PI); _cm.premultiply(_cr); }
    const a = [r(), r(), r(), r()];
    for (let i = 0; i < 4; i++) {
      const v = _QP[i].set(i % 2 ? h : -h, i < 2 ? h : -h, 0).applyMatrix4(_cm);
      v.x += px; v.y += py; v.z += pz;
      _QN[i].set(v.x - nc.x, v.y - nc.y + nr * 0.3, v.z - nc.z).normalize();
    }
    acc.quad(_QP, _QN, a);
  }
}

/**
 * V8 (V2, 3.4): caminho do tronco (polilinha de 4–7 pontos) retorcido pelo `gnarl` da espécie: inclina, ondula e gira em espiral.
 * pts[0] fica na origem; o topo está a H·trunkH de altura.
 */
function trunkPath(sp, H, r, lod) {
  const g = sp.gnarl ?? 0.25, n = lod ? 4 : 7, top = H * (sp.trunkH || 0.4);
  const ang = r() * Math.PI * 2, lean = (0.3 + r() * 0.7) * g * 0.3 * top, ph = r() * 6.28, tw = (r() < 0.5 ? -1 : 1) * (1.2 + r() * 1.6);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a2 = ph + t * tw * Math.PI, wob = g * 0.13 * top * Math.sin(t * Math.PI * 0.95);
    pts.push(new THREE.Vector3(Math.cos(ang) * lean * t * t + Math.cos(a2) * wob, t * top, Math.sin(ang) * lean * t * t + Math.sin(a2) * wob));
  }
  return pts;
}
/** Ponto do caminho em t (0..1). */
function pathAt(pts, t) { const f = Math.max(0, Math.min(1, t)) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)); return pts[i].clone().lerp(pts[i + 1], f - i); }
/** Tronco ao longo do caminho (afunila), base alargada e raízes aparentes (só no nível de detalhe cheio). */
function trunkGeo(sp, H, r, geos, path, lod, rad0, taper = 0.28) {
  const trunkR = sp.trunkR * H, n = path.length - 1;
  const tp = path.map((p, i) => i === 0 ? new THREE.Vector3(0, -0.05, 0) : p), tr = path.map((p, i) => trunkR * (1 - taper * i / n));
  tubeGeo(geos, tp, tr, rad0);
  branchGeo(geos, new THREE.Vector3(0, -0.05, 0), pathAt(path, 0.07 * H / Math.max(0.1, path[n].y)), trunkR * 1.5, trunkR * 1.0, rad0);
  if (!lod) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + r() * 1.2, d = trunkR * (2.4 + r() * 1.3);
      branchGeo(geos, new THREE.Vector3(Math.cos(a) * trunkR * 0.4, H * 0.05, Math.sin(a) * trunkR * 0.4), new THREE.Vector3(Math.cos(a) * d, -0.04, Math.sin(a) * d), trunkR * 0.55, trunkR * 0.14, 4);
    }
  }
}

function growBranches(sp, H, r, geos, tips, lod) {
  const g = sp.gnarl ?? 0.25, path = trunkPath(sp, H, r, lod);
  const trunkTop = path[path.length - 1].clone();
  const trunkR = sp.trunkR * H;
  const rad = lod ? [6, 4, 3] : [10, 7, 5];
  trunkGeo(sp, H, r, geos, path, lod, rad[0]);
  const gk = 0.05 + g * 0.2;
  const grow = (start, dir, len, rr, level) => {
    // galho CURVO: ponto do meio desviado de lado e segunda metade com a direção rodada (retorcido, nunca um bastão reto)
    const mid = start.clone().addScaledVector(dir, len * 0.5).add(new THREE.Vector3((r() - 0.5), (r() - 0.5) * 0.6, (r() - 0.5)).multiplyScalar(len * gk * 1.3));
    const dirB = dir.clone().add(new THREE.Vector3((r() - 0.5), (r() - 0.5) * 0.5, (r() - 0.5)).multiplyScalar(gk * 1.6)).normalize();
    const end = mid.clone().addScaledVector(dirB, len * 0.5);
    if (!lod || level < 2) {
      if (lod) branchGeo(geos, start, end, rr, rr * 0.62, level === 0 ? rad[1] : rad[2]);
      else { branchGeo(geos, start, mid, rr, rr * 0.8, level === 0 ? rad[1] : rad[2]); branchGeo(geos, mid, end, rr * 0.8, rr * 0.62, level === 0 ? rad[1] : rad[2]); }
    }
    if (level >= sp.levels) { tips.push({ p: end, dir: dirB }); return; }
    const kids = level === 0 ? 3 : 2 + (r() < 0.5 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const nd = dirB.clone().add(new THREE.Vector3((r() - 0.5) * 1.3, (r() - 0.2) * 0.8, (r() - 0.5) * 1.3)).normalize();
      if (sp.dead) nd.y -= 0.15;
      grow(end, nd.normalize(), len * (0.55 + r() * 0.2), rr * 0.62, level + 1);
    }
    if (level > 0) tips.push({ p: end, dir: dirB });
  };
  for (let i = 0; i < sp.branches; i++) {
    const a = (i / sp.branches) * Math.PI * 2 + r() * 0.6;
    const start = pathAt(path, 0.62 + r() * 0.38);
    const out = sp.spread * (0.75 + r() * 0.5);
    const dir = new THREE.Vector3(Math.cos(a) * out, 0.75 + r() * 0.5, Math.sin(a) * out).normalize();
    grow(start, dir, H * (sp.birch ? 0.26 : 0.3) * (0.8 + r() * 0.4), trunkR * 0.55, 0);
  }
  tips.push({ p: trunkTop.clone().add(new THREE.Vector3(0, H * 0.12, 0)), dir: UP.clone() });
}

function addSway(g, H) {
  const pos = g.attributes.position;
  const arr = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) arr[i] = Math.max(0, Math.min(1.6, pos.getY(i) / H));
  g.setAttribute('aSway', new THREE.BufferAttribute(arr, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData.shared = true;
  return g;
}

/** Geometria canônica (altura h0 da espécie) de uma variante; lod 1 = versão leve para longe. */
function treeVariant(species, variant, leafColor, lod) {
  const key = [species, variant, leafColor, lod].join('|');
  if (geoCache.has(key)) return geoCache.get(key);
  const sp = SPECIES[species];
  const H = sp.h0;
  const r = rng((variant + 1) * 7919 + species.length * 31);
  const barkGeos = { pos: [], nor: [], uv: [] }, coneGeos = [], tips = [];
  const leafAcc = new LeafAcc();
  const fruitPts = [];
  if (sp.pine) {
    // V5 (106): pinheiro em verticilos de galhos (cada galho = leque de cartões de agulhas, com textura e
    // transparência), galhinhos de madeira, broto no topo e um miolo escuro (o pinheiro não fica "oco" de longe).
    const trunkR = sp.trunkR * H;
    branchGeo(barkGeos, new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0, H * 0.985, 0), trunkR, trunkR * 0.16, lod ? 6 : 9);
    branchGeo(barkGeos, new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0, H * 0.05, 0), trunkR * 1.5, trunkR, lod ? 6 : 9);
    const whorls = lod ? 9 : 15;
    const fan = lod ? [0, 1.05] : [0, 0.95, -0.95];   // cartões de cada galho: deitado + inclinados (volume de qualquer lado)
    const S0 = new THREE.Vector3(), E0 = new THREE.Vector3(), Bd = new THREE.Vector3(), Ph = new THREE.Vector3(), Nu = new THREE.Vector3(), Pv = new THREE.Vector3(), out = new THREE.Vector3();
    for (let i = 0; i < whorls; i++) {
      const t = i / (whorls - 1);
      const y = H * (0.16 + t * 0.79) + (r() - 0.5) * H * 0.012;
      const L = H * (0.31 * Math.pow(1 - t, 0.9) + 0.03);
      const nb = lod ? (t > 0.7 ? 3 : 5) : Math.max(3, Math.round(7 - t * 3 + r() * 0.8));
      const a0 = i * 2.39996 + r() * 0.8;
      for (let b = 0; b < nb; b++) {
        const a = a0 + (b / nb) * Math.PI * 2 + (r() - 0.5) * 0.45;
        const ca = Math.cos(a), sa = Math.sin(a);
        const len = L * (0.82 + r() * 0.3);
        const rise = len * (-0.2 + 0.42 * t);            // embaixo os galhos pendem; no topo apontam para cima
        S0.set(ca * trunkR * 0.6, y, sa * trunkR * 0.6);
        E0.set(ca * len, y + rise, sa * len);
        Bd.subVectors(E0, S0).normalize();
        Ph.set(-sa, 0, ca);                                 // horizontal, perpendicular ao galho
        Nu.crossVectors(Ph, Bd).normalize();
        if (Nu.y < 0) Nu.negate();
        out.set(ca * 0.78, 0.62, sa * 0.78).normalize();     // normal de luz = superfície do cone (sombreia como copa)
        const w = len * (lod ? 0.95 : 0.8) * (0.9 + r() * 0.2), droop = len * 0.1 * (1 - t);
        for (const tilt of fan) {
          Pv.copy(Ph).multiplyScalar(Math.cos(tilt)).addScaledVector(Nu, Math.sin(tilt));
          _QP[0].copy(S0).addScaledVector(Pv, w * 0.32);
          _QP[1].copy(E0).addScaledVector(Pv, w * 0.5); _QP[1].y -= droop;
          _QP[2].copy(S0).addScaledVector(Pv, -w * 0.32);
          _QP[3].copy(E0).addScaledVector(Pv, -w * 0.5); _QP[3].y -= droop;
          for (let q = 0; q < 4; q++) _QN[q].copy(out).addScaledVector(q % 2 ? Bd : Nu, q % 2 ? 0.25 : 0.15).normalize();
          leafAcc.quad(_QP, _QN, [r(), r(), r(), r()]);
        }
        if (!lod && t < 0.85) branchGeo(barkGeos, S0.clone(), S0.clone().lerp(E0, 0.6), trunkR * (0.28 - t * 0.15), trunkR * 0.06, 3);
        if (i > 2 && i < whorls * 0.6 && r() < 0.35 && fruitPts.length < 14) fruitPts.push(E0.clone().lerp(S0, 0.25).add(new THREE.Vector3(0, -0.09, 0)));
      }
    }
    // broto do topo: dois cartões em pé, cruzados
    for (const a of [0.3, 0.3 + Math.PI / 2]) {
      const ca = Math.cos(a) * H * 0.045, sa = Math.sin(a) * H * 0.045;
      _QP[0].set(ca, H * 0.9, sa); _QP[1].set(ca * 0.5, H * 1.05, sa * 0.5); _QP[2].set(-ca, H * 0.9, -sa); _QP[3].set(-ca * 0.5, H * 1.05, -sa * 0.5);
      for (let q = 0; q < 4; q++) _QN[q].set(0, 1, 0);
      leafAcc.quad(_QP, _QN, [r(), r(), r(), r()]);
    }
    // miolo escuro (sombra interna entre os galhos)
    const coreH = H * 0.8;
    const core = new THREE.ConeGeometry(H * 0.115, coreH, lod ? 6 : 9, 1, true);
    core.translate(0, H * 0.15 + coreH / 2, 0);
    const lc = new THREE.Color(leafColor || sp.leaf).multiplyScalar(0.34);
    const cp = core.attributes.position, col = new Float32Array(cp.count * 3);
    for (let k = 0; k < cp.count; k++) { const v = 0.8 + r() * 0.3; col[k * 3] = lc.r * v; col[k * 3 + 1] = lc.g * v; col[k * 3 + 2] = lc.b * v; }
    core.computeVertexNormals();
    core.deleteAttribute('uv');
    core.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const ngc = core.toNonIndexed(); core.dispose();
    coneGeos.push(cardAttr(ngc, r));
  } else if (sp.shrub) {
    // V5 (106): arbusto — hastes saindo da base e cachos de folhas num domo (normais da copa inteira)
    // (sem folhas no inverno sobra um emaranhado de galhinhos, não meia dúzia de varetas)
    const stems = lod ? 5 : 10;
    const nc = new THREE.Vector3(0, H * 0.38, 0), o0 = new THREE.Vector3();
    for (let k = 0; k < stems; k++) {
      const a = (k / stems) * Math.PI * 2 + r() * 0.7, o = H * (0.2 + r() * 0.26);
      const end = new THREE.Vector3(Math.cos(a) * o, H * (0.45 + r() * 0.35), Math.sin(a) * o);
      branchGeo(barkGeos, new THREE.Vector3((r() - 0.5) * 0.06, -0.03, (r() - 0.5) * 0.06), end, H * 0.026, H * 0.009, lod ? 3 : 4);
      for (let s = 0; s < (lod ? 1 : 3); s++) {
        const mid = new THREE.Vector3().lerpVectors(o0, end, 0.4 + s * 0.2), a2 = a + (r() - 0.5) * 2.2, l2 = H * (0.16 + r() * 0.14);
        branchGeo(barkGeos, mid, new THREE.Vector3(mid.x + Math.cos(a2) * l2, mid.y + l2 * (0.6 + r() * 0.5), mid.z + Math.sin(a2) * l2), H * 0.011, H * 0.004, 3);
      }
    }
    const ncl = lod ? 7 : 13;
    for (let c = 0; c < ncl; c++) {
      const u = c < 3 ? 0.06 + r() * 0.12 : r();      // alguns cachos baixos: base cheia, sem "pé" aparecendo
      const th = r() * Math.PI * 2 + c * 2.4, R0 = H * (0.44 - u * 0.22) * (0.55 + 0.45 * Math.sqrt(r()));
      const ctr = new THREE.Vector3(Math.cos(th) * R0, H * (0.24 + u * 0.56), Math.sin(th) * R0);
      clusterCards(ctr, H * sp.cluster * (0.8 + r() * 0.4), lod ? 6 : sp.cards, r, leafAcc, lod ? 1.7 : 1.3, nc, H * 0.5);
    }
  } else if (sp.palm) {
    const segs = lod ? 5 : 8, lean = (r() - 0.5) * 0.5;
    let prev = new THREE.Vector3(0, -0.05, 0);
    const trunkR = sp.trunkR * H;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const cur = new THREE.Vector3(Math.sin(t * 1.4) * lean * H * 0.25, t * H * 0.9, 0);
      branchGeo(barkGeos, prev, cur, trunkR * (1.15 - (i - 1) / segs * 0.35), trunkR * (1.15 - i / segs * 0.35), lod ? 5 : 8);
      prev = cur;
    }
    const top = prev;
    const fronds = lod ? 8 : 12;
    for (let i = 0; i < fronds; i++) {
      const a = (i / fronds) * Math.PI * 2 + r() * 0.3;
      const len = H * (0.42 + r() * 0.12), w = H * 0.14, n = lod ? 5 : 8;
      const pos = [], nor = [], uvs = [], idx = [];
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const x = t * len, y = Math.sin(t * Math.PI * 0.55) * len * 0.25 - t * t * len * 0.55;
        const ww = w * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.05)) * 0.5 + 0.02;
        pos.push(x, y, -ww, x, y, ww); nor.push(0, 1, 0, 0, 1, 0); uvs.push(0, t, 1, t);
        if (k < n) { const b = k * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
      let g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.rotateZ((r() - 0.3) * 0.4);
      g.rotateY(-a);
      g.translate(top.x, top.y, top.z);
      const ng = g.toNonIndexed(); g.dispose();
      leafAcc.append(ng, [r(), r(), r(), r()]); ng.dispose();
    }
    for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28 + r(); fruitPts.push(new THREE.Vector3(top.x + Math.cos(a) * 0.22, top.y - 0.25 - r() * 0.15, top.z + Math.sin(a) * 0.22)); }
  } else if (sp.matsu) {
    // V8 (V2, A3a): pinheiro japonês — tronco inclinado e retorcido, galhos longos e curvos, cada um terminando em PLATAFORMAS/nuvens de
    // agulhas (cartões deitados em volumes achatados), mais uma nuvem no topo. Mesmo gerador de tronco (caminho, raízes, casca) das outras.
    const path = trunkPath(sp, H, r, lod), trunkR = sp.trunkR * H, rad = lod ? [6, 4, 3] : [10, 7, 5];
    const top = path[path.length - 1];
    trunkGeo(sp, H, r, barkGeos, path, lod, rad[0], 0.4);
    const nb = lod ? 5 : sp.branches, a0 = r() * 6.28;
    const pads = [];
    for (let i = 0; i < nb; i++) {
      const t = 0.28 + 0.72 * (i + r() * 0.5) / nb, st = pathAt(path, t), a = a0 + i * 2.39996 + r() * 0.5;
      const L = H * (0.34 - 0.2 * t) * (0.85 + r() * 0.3), ca = Math.cos(a), sa = Math.sin(a);
      const rise = L * (0.18 + r() * 0.25), dr = L * (0.05 + r() * 0.12);
      const m1 = new THREE.Vector3(st.x + ca * L * 0.5 + (r() - 0.5) * L * 0.2, st.y + rise, st.z + sa * L * 0.5 + (r() - 0.5) * L * 0.2);
      const en = new THREE.Vector3(st.x + ca * L, st.y + rise - dr + L * 0.08, st.z + sa * L);
      const br = trunkR * (0.5 - 0.22 * t);
      branchGeo(barkGeos, st, m1, br, br * 0.7, rad[1]);
      branchGeo(barkGeos, m1, en, br * 0.7, br * 0.35, rad[2]);
      pads.push({ c: en, R: H * (0.15 - 0.045 * t) * (0.85 + r() * 0.4) });
      if (L > H * 0.17 && !lod) pads.push({ c: m1.clone().add(new THREE.Vector3(0, 0.05 * H, 0)), R: H * 0.085 * (0.8 + r() * 0.4) });
    }
    pads.push({ c: top.clone().add(new THREE.Vector3((r() - 0.5) * 0.3, H * 0.07, (r() - 0.5) * 0.3)), R: H * 0.16 });
    for (const p of pads) {
      const cnt = lod ? 8 : sp.cards + 6;
      // normais para cima e para fora (a copa lê como nuvem iluminada de cima, com a barriga mais escura)
      clusterCards(p.c, p.R, cnt, r, leafAcc, lod ? 1.9 : 1.6, p.c.clone().add(new THREE.Vector3(0, -p.R * 1.4, 0)), p.R, [1.55, 0.3, 1.55], 0.32);
      if (fruitPts.length < 12 && r() < 0.5) fruitPts.push(p.c.clone().add(new THREE.Vector3((r() - 0.5) * p.R, -p.R * 0.35, (r() - 0.5) * p.R)));
    }
  } else {
    growBranches(sp, H, r, barkGeos, tips, lod);
    if (!sp.dead) {
      const cardsPer = lod ? Math.max(4, Math.ceil(sp.cards * 0.35)) : (sp.lobes ? Math.ceil(sp.cards * 0.62) : sp.cards);
      const cardSize = lod ? 1.75 : 1.25;
      if (sp.willow) {
        for (const tip of tips) {
          for (let k = 0; k < (lod ? 2 : 3); k++) {
            const len = H * (0.35 + r() * 0.2), w2 = H * 0.06;
            _cm.makeRotationY(r() * Math.PI);
            const tx = tip.p.x + (r() - 0.5) * 0.8, ty = tip.p.y + 0.2, tz = tip.p.z + (r() - 0.5) * 0.8;
            for (let i = 0; i < 4; i++) {
              const v = _QP[i].set(i % 2 ? w2 : -w2, i < 2 ? 0 : -len, 0).applyMatrix4(_cm);
              v.x += tx; v.y += ty; v.z += tz;
              _QN[i].set(0, 0.6, 0.8);
            }
            leafAcc.quad(_QP, _QN, [r(), r(), r(), r()]);
          }
          clusterCards(tip.p, H * sp.cluster * 0.7, lod ? 2 : 4, r, leafAcc, cardSize);
        }
      } else {
        for (const tip of tips) clusterCards(tip.p.clone().addScaledVector(tip.dir, H * 0.05), H * sp.cluster * (0.8 + r() * 0.4), cardsPer, r, leafAcc, cardSize);
        // V8 (V2, 3.4): copa composta por LOBOS de folhagem assimétricos (volumes esticados em eixos diferentes, cada um sombreado como
        // domo): a silhueta deixa de ser uma bola e ganha vãos, camadas e uma lateral mais carregada que a outra
        if (sp.lobes) {
          const outerT = tips.filter(t => t.p.y > H * 0.3), cc = new THREE.Vector3();
          for (const t of outerT) cc.add(t.p);
          if (outerT.length) cc.multiplyScalar(1 / outerT.length);
          const bias = r() * Math.PI * 2;                                  // lado mais pesado da copa
          for (let k = 0; k < sp.lobes && outerT.length; k++) {
            const t = outerT[Math.floor(r() * outerT.length)];
            const dx = t.p.x - cc.x, dz = t.p.z - cc.z, dl = Math.hypot(dx, dz) || 1;
            const ctr = new THREE.Vector3(t.p.x + dx / dl * H * 0.06 + Math.cos(bias) * H * 0.04, t.p.y + H * (0.03 + r() * 0.07), t.p.z + dz / dl * H * 0.06 + Math.sin(bias) * H * 0.04);
            const rad = H * sp.cluster * (1.45 + r() * 0.85) * (lod ? 1.15 : 1);
            clusterCards(ctr, rad, lod ? 8 : (sp.sakura ? 34 : 28), r, leafAcc, cardSize * 0.9, ctr, rad, [0.9 + r() * 0.75, 0.55 + r() * 0.4, 0.9 + r() * 0.75]);
          }
        }
      }
      // frutas penduradas sob os cachos
      // nos cachos de FORA da copa, pendendo para fora e para baixo (aparecem de longe, não somem nas folhas)
      const outer = tips.filter(t => t.p.y > H * 0.35).sort((a, b) => Math.hypot(b.p.x, b.p.z) - Math.hypot(a.p.x, a.p.z));
      const sh = outer.slice(0, 26).sort(() => r() - 0.5).slice(0, 16);
      for (const tip of sh) {
        const cr = H * sp.cluster * (sp.willow ? 0.7 : 1);
        const a = Math.atan2(tip.p.z, tip.p.x) + (r() - 0.5) * 1.3, k = 1.05 + r() * 0.3;
        fruitPts.push(new THREE.Vector3(tip.p.x + Math.cos(a) * cr * k, tip.p.y - cr * (0.25 + r() * 0.45), tip.p.z + Math.sin(a) * cr * k));
      }
    }
  }
  const merge = list => { if (!list.length) return null; const g = mergeGeometries(list.map(x => (x.index ? x.toNonIndexed() : x)), false); list.forEach(x => x.dispose()); return addSway(g, H); };
  const lg = leafAcc.geometry();
  const bg = triGeometry(barkGeos);
  const out = { H, bark: bg ? addSway(bg, H) : null, leaf: lg ? addSway(lg, H) : null, cone: merge(coneGeos), fruitPts };
  geoCache.set(key, out);
  return out;
}

// ---------------------------------------------------------------- shaders das árvores
const TREE_PARS = /* glsl */`
attribute vec4 aTreeA;   // estação própria (-1 = global), vida, neve (0..1), vento
attribute vec4 aTreeB;   // fase, fantasma, sacudida, altura (m)
attribute vec4 aTreeC;   // cor da florada (rgb linear), densidade da florada
attribute vec4 aTreeD;   // V5 (47) fogo: início (s, relógio do fogo), duração (s), estado (0 nada, 1 queimando, 2 queimada), chamuscado parado (0..1.6) + 10·conífera
attribute float aSway;   // altura normalizada do vértice (0 base .. 1 topo)
#ifdef VTT_LEAF
attribute vec4 aCard;
#endif
uniform float uFireTime;
varying vec4 vCard; varying vec4 vSeason; varying float vGhost; varying float vSnowMul; varying float vDead; varying vec3 vTreeLP; varying vec4 vBloom;
varying vec3 vBurnV; varying float vSwayH; varying vec3 vTint; varying float vWinter;
${WIND_GLSL}
${WAVE_GLSL}
${SWAY_GLSL}
${SEASON_GLSL}
vec4 vttTreeSeason(vec4 a) {
  vec4 f = vttSeasonF(a.x < 0.0 ? uNatSeason : a.x);
  float life = floor(a.y + 0.5);
  if (life == 1.0) f = vec4(1.0, 0.0, 0.0, f.w);
  else if (life == 2.0) f = vec4(0.0, 0.0, 0.0, f.w);
  else if (life == 3.0) f = vec4(0.0, 1.0, 0.15, f.w);
  else if (life >= 4.0) f = vec4(0.0, 0.7, 1.0, f.w);
  #ifdef VTT_EVERGREEN
  f.y = 0.0; f.z = life >= 4.5 ? 1.0 : 0.0;
  #endif
  return f;
}
// V9 (4.1): a copa anda na MESMA onda da grama (vttCrown); ph = fase 0..1 da árvore (aTreeB.x)
vec3 vttTreeSway(vec3 base, float H, float hN, float windMul, float ph, float shake) {
  vec3 w = vttWindAt(base.xz);
  vec2 d = length(w.xy) > 1e-4 ? normalize(w.xy) : vec2(1.0, 0.0);
  float t = uWindTime, ps = ph * 6.2831;
  vec2 off = d * vttCrown(base.xz, ph, H, windMul) * hN * hN;
  off += vec2(sin(t * 17.0 + ps), cos(t * 13.0 + ps)) * shake * 0.049 * H * hN * hN;   // sacudida (colheita, machado)
  return vec3(off.x, -0.12 * length(off), off.y);
}
`;

const TREE_VERT = /* glsl */`
vec3 transformed = vec3(position);
{
  #ifdef USE_INSTANCING
  mat4 vttIM = instanceMatrix;
  #else
  mat4 vttIM = mat4(1.0);
  #endif
  vec3 vttBase = (modelMatrix * vttIM * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float vttS = max(length(vttIM[0].xyz), 1e-4);
  float vttH = aTreeB.w;
  vSeason = vttTreeSeason(aTreeA);
  vGhost = aTreeB.y; vSnowMul = aTreeA.z; vDead = step(4.5, aTreeA.y); vTreeLP = position; vBloom = aTreeC;
  // V5 (47): frente do carvão (sobe da base: 0 → 1.6 acima do topo) e se ainda queima; calculado aqui pelo relógio
  {
    float bst = aTreeD.z;
    float bpr = bst > 1.5 ? 1.0 : (bst > 0.5 ? clamp((uFireTime - aTreeD.x) / max(aTreeD.y, 1.0), 0.0, 1.0) : 0.0);
    float bcf = step(5.0, aTreeD.w);
    vBurnV = vec3(max(bst > 1.5 ? 1.8 : bpr * 1.6, aTreeD.w - bcf * 10.0), (bst > 0.5 && bst < 1.5 && bpr < 1.0) ? 1.0 : 0.0, bcf);
    // V5 (106): cada árvore com um tom levemente diferente; geada nas coníferas no inverno
    float th = aTreeB.x * 43.17;
    vTint = vec3(0.9 + 0.2 * fract(th), 0.92 + 0.16 * fract(th * 1.37 + 0.3), 0.9 + 0.14 * fract(th * 2.11 + 0.7));
    float sW = mod(aTreeA.x < 0.0 ? uNatSeason : aTreeA.x, 4.0);
    vWinter = smoothstep(2.8, 3.1, sW) * (1.0 - smoothstep(3.6, 3.95, sW)) * bcf;
    vSwayH = aSway;
  }
  vec3 vttOff = vttTreeSway(vttBase, vttH, aSway, aTreeA.w, aTreeB.x, aTreeB.z);
  #ifdef VTT_LEAF
    vCard = aCard;
    vec3 vttW2 = vttWindAt(vttBase.xz);
    float fl = sin(uWindTime * 4.6 + position.x * 2.7 + position.z * 2.1 + position.y * 1.3 + aTreeB.x * 9.0) * 0.035 * VTT_SWAY * aSway * (0.25 + min(length(vttW2.xy), 2.5)) * aTreeA.w
      * min(length(vttW2.xy) * 8.0, 1.0);   // V9 (4.1): sem vento as folhas param
    vttOff += vec3(fl, fl * 0.6, -fl);
    vttOff.y -= uNatSnow * vSnowMul * 0.045 * aSway * vttH;     // neve pesa nas copas
  #else
    vCard = vec4(0.5);
  #endif
  transformed += (transpose(mat3(vttIM)) * vttOff) / (vttS * vttS);
}
`;

const TREE_DISCARD = /* glsl */`
#ifdef VTT_LEAF
  if (vCard.x < vSeason.z) discard;
#endif
if (vGhost > 0.5 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 1.0) discard;
#if defined(VTT_LEAF) || defined(VTT_CONE)
  // V5 (47): folhas/agulhas por onde o fogo já passou somem (sobra o tronco preto)
  if (vBurnV.x > 0.001 && vBurnV.x - vSwayH + (vttTBN(vTreeLP) - 0.5) * 0.22 > 0.04) discard;
#endif
`;

const TREE_COLOR = /* glsl */`
#ifdef VTT_LEAF
{
  float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  vec3 aut = mix(mix(vec3(0.6, 0.13, 0.04), vec3(0.86, 0.4, 0.07), smoothstep(0.0, 0.5, vCard.y)), vec3(0.9, 0.7, 0.16), smoothstep(0.55, 1.0, vCard.y));
  float ak = smoothstep(vCard.y * 0.55, vCard.y * 0.55 + 0.45, vSeason.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, aut * (0.5 + lum * 1.9), ak);
  #ifdef USE_MAP
  // florada colorida por árvore (aTreeC), com tom variando por cacho e miolo amarelo
  vec2 bmt = texture2D(uBloomMap, vMapUv).rg;
  float bm = bmt.r * step(vCard.z, 0.3 + 0.7 * vBloom.w);
  vec3 bc = vBloom.rgb * (0.86 + 0.3 * fract(vCard.z * 7.31));
  bc = mix(bc, vec3(1.0), 0.14 * fract(vCard.w * 5.7));
  bc = mix(bc, vec3(1.0, 0.78, 0.18), bmt.g * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, bc, bm * vSeason.x);
  #endif
  diffuseColor.rgb *= vTint;
  // geada/neve leve nas agulhas viradas para cima no inverno (coníferas), mesmo sem nevar
  if (vWinter > 0.01) {
    vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    float fm = vWinter * smoothstep(0.1, 0.6, dot(normalize(vNormal), upV) + (vCard.w - 0.5) * 0.7) * 0.55;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.94), fm);
  }
}
#endif
// V5 (47): carvão subindo com o fogo (casca preta; folhas chamuscadas logo acima da frente)
if (vBurnV.x > 0.001) {
  float bn = vttTBN(vTreeLP);
  float bd = vBurnV.x - vSwayH + (bn - 0.5) * 0.22;
  #ifdef VTT_BARK
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.038, 0.032) * (0.6 + 0.8 * bn), smoothstep(-0.06, 0.06, bd));
  #else
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.09, 0.03) * (0.5 + bn), smoothstep(-0.3, 0.02, bd) * 0.85);
  #endif
}
#ifdef VTT_CONE
  if (vDead > 0.5 && vCard.x < 0.6) discard;   // pinheiro morto: perdeu boa parte das agulhas
  {
    // agulhas: listras finas ao redor do cone + manchas (tira o aspecto liso de "cone de plástico")
    float na = atan(vTreeLP.z, vTreeLP.x);
    float nn = sin(na * 46.0 + vTreeLP.y * 9.0) * 0.5 + 0.5;
    float nh = fract(sin(dot(floor(vec2(na * 26.0, vTreeLP.y * 13.0)), vec2(12.9898, 78.233))) * 43758.5453);
    diffuseColor.rgb *= 0.7 + 0.3 * nn * (0.55 + 0.45 * nh) + 0.1 * nh;
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.24, 0.13) * (0.7 + diffuseColor.g), vDead * 0.85);
#endif
#ifdef VTT_BARK
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(0.78, 0.76, 0.74), vDead * 0.75);
#endif
diffuseColor.rgb *= 1.0 - uNatWet * 0.18;
`;

/** Luz própria (depois das normais): translucidez/borda das folhas (V5, 106) e brasa do fogo (V5, 47). */
const TREE_EMISSIVE = /* glsl */`
#ifdef VTT_LEAF
{
  vec3 tV = normalize(vViewPosition);
  vec3 tL = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
  float tBk = pow(max(dot(-tV, tL), 0.0), 4.0);          // sol atrás da copa: a luz atravessa as folhas
  float tRim = pow(1.0 - abs(dot(normal, tV)), 3.0);     // borda levemente clara
  totalEmissiveRadiance += diffuseColor.rgb * (uSunColor * (0.11 * tBk + 0.02 * tRim) + 0.03 * tRim);
}
#endif
if (vBurnV.y > 0.5) {
  float gn = vttTBN(vTreeLP * 2.3 + vec3(0.0, uFireTime * 0.7, 0.0));
  float gd = vBurnV.x - vSwayH;
  #ifdef VTT_BARK
  float gl = smoothstep(0.0, 0.08, gd) * (1.0 - smoothstep(0.2, 0.55, gd)) * gn * gn;
  #else
  float gl = smoothstep(-0.12, 0.02, gd) * pow(gn, 1.5);
  #endif
  totalEmissiveRadiance += vec3(1.0, 0.33, 0.06) * gl * (1.6 + 0.8 * sin(uFireTime * 9.0 + vTreeLP.y * 5.0));
}
`;

/** Remenda um shader de árvore. part: 'leaf' | 'bark' | 'cone'; depth = material de sombra. */
function patchTreeShader(sh, part, extraU, depth) {
  Object.assign(sh.uniforms, WIND_U, NATURE_U, { uFireTime: BURN_U.uFireTime, uSunDir: GRASS_SHARED.uSunDir, uSunColor: GRASS_SHARED.uSunColor }, extraU || {});
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\n' + TREE_PARS)
    .replace('#include <begin_vertex>', TREE_VERT);
  let fs = sh.fragmentShader.replace('#include <common>', `#include <common>
    uniform float uNatSnow; uniform float uNatWet; uniform float uFireTime;
    uniform vec3 uSunDir; uniform vec3 uSunColor;
    uniform sampler2D uBloomMap;
    varying vec4 vCard; varying vec4 vSeason; varying float vGhost; varying float vSnowMul; varying float vDead; varying vec3 vTreeLP; varying vec4 vBloom;
    varying vec3 vBurnV; varying float vSwayH; varying vec3 vTint; varying float vWinter;
    float vttTBH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float vttTBN(vec3 p) {
      vec2 q = vec2(p.x * 2.1 + p.z * 1.7, p.y * 2.6); vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(vttTBH(i), vttTBH(i + vec2(1.0, 0.0)), f.x), mix(vttTBH(i + vec2(0.0, 1.0)), vttTBH(i + vec2(1.0, 1.0)), f.x), f.y);
    }`);
  fs = fs.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + TREE_DISCARD);
  if (!depth) {
    fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + TREE_EMISSIVE);
    fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n' + TREE_COLOR);
    if (part === 'leaf') fs = fs.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
    // V8 (V2, 3.4): casca em relevo — bump pelas derivadas da luminância da própria textura (sem sampler novo, sem define); sulcos ~2 cm
    if (part === 'bark') fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    float vttBh = dot(texture2D(map, vMapUv).rgb, vec3(0.3, 0.59, 0.11));
    vec2 vttDh = vec2(dFdx(vttBh), dFdy(vttBh)) * 0.045;
    vec3 vttSx = dFdx(-vViewPosition), vttSy = dFdy(-vViewPosition);
    vec3 vttR1 = cross(vttSy, normal), vttR2 = cross(normal, vttSx);
    float vttDet = dot(vttSx, vttR1) * faceDirection;
    vec3 vttG = sign(vttDet) * (vttDh.x * vttR1 + vttDh.y * vttR2);
    normal = normalize(abs(vttDet) * normal - vttG);
  }`);
  }
  sh.fragmentShader = fs;
}

const matCache = new Map();
function treeMaterial(part, opts) {
  const key = part + '|' + (opts.map?.uuid || '') + '|' + (opts.bloomMap?.uuid || '') + '|' + (opts.evergreen ? 1 : 0);
  if (matCache.has(key)) return matCache.get(key);
  const extraU = { uBloomMap: { value: opts.bloomMap || null } };
  const params = part === 'leaf'
    ? { map: opts.map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.78, metalness: 0 }
    : part === 'cone' ? { vertexColors: true, roughness: 0.88, metalness: 0 }
      : { map: opts.map, roughness: 0.9, metalness: 0 };
  const m = new THREE.MeshStandardMaterial(params);
  m.defines = { ['VTT_' + part.toUpperCase()]: '' };
  if (opts.evergreen) m.defines.VTT_EVERGREEN = '';
  m.defines.VTT_SNOW_MUL = 'vSnowMul';
  m.defines.VTT_NO_COVER = '';
  m.defines.VTT_WET_SHEEN = part === 'leaf' ? '0.08' : '0.5';
  m.defines.VTT_SNOW_UP = part === 'bark' ? '0.5' : '0.15';
  m.onBeforeCompile = sh => { patchTreeShader(sh, part, extraU, false); patchSurfaceShader(sh, m); patchToonShader(sh, m); };
  m.customProgramCacheKey = () => 'vtt-tree5-' + part + (opts.evergreen ? 'e' : '');   // V9 (4.1)
  m.userData.shared = true;
  // sombra: mesmo balanço do vento e mesma queda de folhas
  const depthDefs = { ...m.defines };
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: part === 'leaf' ? opts.map : null, alphaTest: part === 'leaf' ? 0.45 : 0 });
  dm.defines = depthDefs;
  dm.onBeforeCompile = sh => patchTreeShader(sh, part, extraU, true);
  dm.customProgramCacheKey = () => 'vtt-tree4-depth-' + part + (opts.evergreen ? 'e' : '');
  const xm = new THREE.MeshDistanceMaterial({ map: part === 'leaf' ? opts.map : null, alphaTest: part === 'leaf' ? 0.45 : 0 });
  xm.defines = { ...depthDefs };
  xm.onBeforeCompile = sh => patchTreeShader(sh, part, extraU, true);
  xm.customProgramCacheKey = () => 'vtt-tree4-dist-' + part + (opts.evergreen ? 'e' : '');
  // mesmo estado que o WebGLShadowMap aplica a cada passe (lado invertido, mapa e alphaTest do material):
  // assim a pré-compilação (warmObject) gera exatamente o programa do passe de sombra — sem travar depois
  const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
  for (const sm of [dm, xm]) { sm.side = SHADOW_SIDE[m.side]; sm.map = m.map || null; sm.alphaTest = m.alphaTest; }
  const out = { mat: m, depth: dm, dist: xm, extraU };
  matCache.set(key, out);
  return out;
}

// ---------------------------------------------------------------- floresta (instâncias)
const LOD_NEAR = 60; // V9 (1.1c): era 42; a troca árvore completa → billboard sai mais longe (medido: até +0,17 M triângulos na vila)
const _m4 = new THREE.Matrix4(), _s4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _sc = new THREE.Vector3();

class Forest {
  constructor() {
    this.parent = null;
    this.trees = new Set();
    this.batches = new Map();
    this.byEntity = new Map();
    this.fruit = null;
    this._fruitDirty = true;
    this._frame = 0;
    this._fruitKey = '';
    this.camera = null;
    this.now = () => performance.now() / 1000;
    this.serverNow = () => Date.now();     // relógio do servidor (mudas crescendo, frutas voltando)
    this.regrowMin = 5;                     // minutos para cada fruta colhida voltar
    this.blossomMode = 'auto';
    this._fruitT = 0;
    this.litter = null;                     // LeafLitter (montinhos de folhas)
  }

  attach(parent) {
    if (this.parent === parent) return;
    this.parent = parent;
    for (const b of this.batches.values()) for (const p of b.parts) parent.add(p.mesh);
    if (this.fruit) parent.add(this.fruit.mesh);
  }

  add(rec) {
    this.trees.add(rec);
    if (rec.entityId) this.byEntity.set(rec.entityId, rec);
    rec.lod = -1; rec.batch = null; rec.sig = ''; rec.visible = true;
    rec.burnD ||= new Float32Array(4);
    rec._fbT = -1;
    this._syncBurn(rec);
    this._fruitDirty = true;
    this._justAdded = true;   // no quadro em que chegaram entidades novas, nenhum lote é montado (espalha o custo)
  }

  remove(rec) {
    this.trees.delete(rec);
    if (rec.entityId && this.byEntity.get(rec.entityId) === rec) this.byEntity.delete(rec.entityId);
    if (rec.batch) { rec.batch.members.delete(rec); rec.batch.dirty = true; rec.batch = null; }
    this._fruitDirty = true;
  }

  _batch(rec, lod) {
    const key = rec.vkey + '|' + lod;
    let b = this.batches.get(key);
    if (!b) {
      const geo = treeVariant(rec.species, rec.variant, rec.leafColor, lod);
      const sp = SPECIES[rec.species];
      b = { key, geo, members: new Set(), dirty: true, cap: 0, parts: [], attrA: null, attrB: null, im: null };
      const kind = leafKindOf(sp);
      const parts = [];
      const bark = barkTexture(sp.birch ? 'birch' : sp.palm ? 'palm' : 'bark', sp.bark);
      if (geo.bark) parts.push(['bark', geo.bark, treeMaterial('bark', { map: bark })]);
      if (geo.leaf) {
        const tx = leafTextures(kind, leafColors(sp, rec.leafColor));
        // pinheiro/palmeira/arbusto perene: mesmo programa "sempre-verde" da palmeira (nenhum shader novo)
        parts.push(['leaf', geo.leaf, treeMaterial('leaf', { map: tx.map, bloomMap: tx.bloom, evergreen: !!(sp.palm || sp.pine || sp.evergreen || sp.matsu) })]);
      }
      if (geo.cone) parts.push(['cone', geo.cone, treeMaterial('cone', { evergreen: true })]);
      b.partDefs = parts;
      this.batches.set(key, b);
      this._grow(b, 8);
    }
    return b;
  }

  /**
   * Prepara o que o lote precisa, UMA etapa cara por chamada (textura da casca, textura das folhas,
   * geometria). Devolve true quando tudo já está em cache e o lote pode ser montado.
   */
  _ready(rec, lod) {
    const sp = SPECIES[rec.species];
    const barkKind = sp.birch ? 'birch' : sp.palm ? 'palm' : 'bark';
    if (!texCache.has('bark|' + barkKind + '|' + sp.bark)) { barkTexture(barkKind, sp.bark); return false; }
    if (!sp.dead) {
      const kind = leafKindOf(sp);
      const cols = leafColors(sp, rec.leafColor);
      if (!texCache.has('leaf2|' + kind + '|' + cols.join(','))) { leafTextures(kind, cols); return false; }
    }
    if (!geoCache.has([rec.species, rec.variant, rec.leafColor, lod].join('|'))) { treeVariant(rec.species, rec.variant, rec.leafColor, lod); return false; }
    return true;
  }

  _grow(b, cap) {
    for (const p of b.parts) { p.mesh.removeFromParent(); p.mesh.dispose?.(); p.geometry.dispose(); }
    b.parts = [];
    b.cap = cap;
    b.attrA = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    b.attrB = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    b.attrC = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    b.attrD = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);   // V5 (47): fogo por instância
    b.attrA.setUsage(THREE.DynamicDrawUsage); b.attrB.setUsage(THREE.DynamicDrawUsage); b.attrC.setUsage(THREE.DynamicDrawUsage); b.attrD.setUsage(THREE.DynamicDrawUsage);
    b.im = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16);
    b.im.setUsage(THREE.DynamicDrawUsage);
    for (const [part, src, mats] of b.partDefs) {
      const g = new THREE.BufferGeometry();
      for (const [n, a] of Object.entries(src.attributes)) g.setAttribute(n, a);
      g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
      g.setAttribute('aTreeA', b.attrA);
      g.setAttribute('aTreeB', b.attrB);
      g.setAttribute('aTreeC', b.attrC);
      g.setAttribute('aTreeD', b.attrD);
      const mesh = new THREE.InstancedMesh(g, mats.mat, cap);
      mesh.instanceMatrix = b.im;
      mesh.count = 0;
      mesh.castShadow = true; mesh.receiveShadow = true;
      noPointShadow(mesh); // instâncias espalhadas pelo mapa: fora dos cubos de sombra das tochas
      mesh.customDepthMaterial = mats.depth;
      mesh.customDistanceMaterial = mats.dist;
      mesh.raycast = () => { };
      mesh.name = 'arvores:' + b.key + ':' + part;
      mesh.userData.forest = true;
      if (part === 'leaf') mesh.userData.noAO = true;
      b.parts.push({ part, mesh, geometry: g });
      this.parent?.add(mesh);
    }
    b.dirty = true;
  }

  _writeRec(b, rec, i) {
    rec.idx = i;
    b.im.array.set(rec.matrix.elements, i * 16);
    const A = b.attrA.array, B = b.attrB.array, C = b.attrC.array;
    A[i * 4] = rec.season; A[i * 4 + 1] = rec.life; A[i * 4 + 2] = rec.snowMul; A[i * 4 + 3] = rec.wind;
    B[i * 4] = rec.phase; B[i * 4 + 1] = rec.ghost ? 1 : 0; B[i * 4 + 2] = rec.shake; B[i * 4 + 3] = rec.realH || rec.H;
    const bc = this._bloomColor(rec);
    C[i * 4] = bc.r; C[i * 4 + 1] = bc.g; C[i * 4 + 2] = bc.b; C[i * 4 + 3] = rec.bloomAmt;
    b.attrD.array.set(rec.burnD, i * 4);
  }

  /**
   * V5 (47): estado do fogo da árvore/arbusto (entity.burn = { t0, dur } do servidor, wreck 'burnt', entity.charred =
   * frente de carvão que ficou depois de apagar). Só muda o atributo da instância — nada de material novo.
   */
  _syncBurn(rec) {
    const e = rec.entity;
    const bt = e?.burn?.t0 || 0, bd = e?.burn?.dur || 0, bw = e?.wreck?.s === 'burnt' ? 1 : 0, bc = Math.max(0, Math.min(1.6, Number(e?.charred) || 0));
    if (bt === rec._fbT && bw === rec._fbW && bc === rec._fbC && bd === rec._fbD) return;
    rec._fbT = bt; rec._fbW = bw; rec._fbC = bc; rec._fbD = bd;
    const D = rec.burnD;
    D[0] = bt ? (bt - FIRE_EPOCH) / 1000 : 0; D[1] = bd / 1000; D[2] = bw ? 2 : bt ? 1 : 0; D[3] = bc + (SPECIES[rec.species].pine || SPECIES[rec.species].matsu ? 10 : 0);
    this._fruitDirty = true;
    const b = rec.batch;
    if (b && !b.dirty && rec.idx !== undefined) { b.attrD.array.set(D, rec.idx * 4); b.attrD.needsUpdate = true; }
  }

  /** Quanto a árvore já queimou (0..1; 1 = só o tronco preto), pelo relógio do servidor. */
  burnLevel(rec, now = this.serverNow()) {
    if (rec._fbW) return 1;
    const p = rec._fbT ? Math.max(0, Math.min(1, (now - rec._fbT) / Math.max(1, rec._fbD))) * 1.6 : 0;
    return Math.min(1, Math.max(p, rec._fbC || 0));
  }

  /** Cor (linear) da florada desta árvore conforme o modo da cena (scene.nature.blossom). */
  _bloomColor(rec) {
    const key = this.blossomMode + '|' + rec.blossomColor;
    if (rec._bcKey !== key) {
      rec._bcKey = key;
      rec.bloomHex = blossomColorFor(rec.species, rec.seed, rec.blossomColor, this.blossomMode);
      (rec._bc ||= new THREE.Color()).set(rec.bloomHex);
    }
    return rec._bc;
  }

  /** Modo das cores da florada da cena: 'auto' | 'mixed' | id da cor | '#hex'. */
  setBlossomMode(mode) {
    mode = mode || 'auto';
    if (mode === this.blossomMode) return;
    this.blossomMode = mode;
    for (const b of this.batches.values()) b.dirty = true;
  }

  _rebuild(b) {
    b.dirty = false;
    const list = [...b.members].filter(r => r.visible && r.ready);
    if (list.length > b.cap) this._grow(b, Math.ceil(list.length * 1.5) + 4);
    b.dirty = false;
    list.forEach((rec, i) => this._writeRec(b, rec, i));
    b.im.needsUpdate = true; b.attrA.needsUpdate = true; b.attrB.needsUpdate = true; b.attrC.needsUpdate = true; b.attrD.needsUpdate = true;
    for (const p of b.parts) {
      p.mesh.count = list.length;
      p.mesh.visible = list.length > 0;
      if (list.length) { p.mesh.computeBoundingSphere(); p.mesh.boundingSphere.radius *= 1.12; }
    }
  }

  /** Por quadro: transformações, LOD, sacudidas e frutas. */
  update(camera, t) {
    if (!this.parent) return;
    this._frame++;
    BURN_U.uFireTime.value = (this.serverNow() - FIRE_EPOCH) / 1000;   // V5 (47): relógio do fogo (shader)
    const camPos = camera ? camera.position : _p.set(0, 0, 0);
    const checkLod = this._frame % 8 === 0;
    const checkVis = this._frame % 15 === 0;
    const now = this.now();
    this._buildBudget = this._justAdded ? 0 : 1;
    this._justAdded = false;
    const checkGrow = this._frame % 20 === 0;
    const sNow = checkGrow ? this.serverNow() : 0;
    if ((this._fruitT += 1) >= 180) { this._fruitT = 0; for (const r of this.trees) if (r.entity?.nature?.harvest?.taken) { this._fruitDirty = true; break; } }
    for (const rec of this.trees) {
      const root = rec.anchor.parent;
      if (!root) continue;
      // muda plantada: cresce com o relógio do servidor
      if (rec.planted && (checkGrow || rec.growth === undefined)) {
        const g = treeGrowth(rec.params, sNow || this.serverNow());
        if (rec.growth === undefined || Math.abs(g - rec.growth) > 0.0015 || (g >= 1 && rec.growth < 1)) {
          if ((rec.growth ?? 0) < 0.85 !== g < 0.85) this._fruitDirty = true;
          rec.growth = g; rec.sig = '';
        }
      }
      // V5: assinatura numérica da transformação (antes era uma string por árvore por quadro = lixo para o GC
      // numa floresta com milhares de árvores e arbustos)
      const RP = root.position, RQ = root.quaternion, RS = root.scale;
      const sa = rec.sigA || (rec.sigA = new Float64Array(9).fill(NaN));
      let moved = false;
      if (rec.sig === '' || sa[0] !== RP.x || sa[1] !== RP.y || sa[2] !== RP.z || sa[3] !== RQ.x || sa[4] !== RQ.y || sa[5] !== RQ.z || sa[6] !== RQ.w || sa[7] !== RS.x || sa[8] !== RS.y) {
        sa[0] = RP.x; sa[1] = RP.y; sa[2] = RP.z; sa[3] = RQ.x; sa[4] = RQ.y; sa[5] = RQ.z; sa[6] = RQ.w; sa[7] = RS.x; sa[8] = RS.y;
        rec.sig = (rec.sigN = (rec.sigN || 0) + 1);
        rec.anchor.updateWorldMatrix(true, false);
        rec.anchor.matrixWorld.decompose(_p, _q, _sc);
        const gk = rec.planted ? 0.06 + 0.94 * Math.pow(rec.growth ?? 1, 0.85) : 1;
        const kxz = rec.H / rec.h0 * gk * Math.max(0.05, (Math.abs(_sc.x) + Math.abs(_sc.z)) / 2);
        const ky = rec.H / rec.h0 * gk * Math.max(0.05, Math.abs(_sc.y));
        if (rec.pick) rec.pick.scale.setScalar(rec.H / rec.h0 * gk);
        rec.realH = rec.h0 * ky;
        rec.matrix.compose(_p, _q, _sc.set(kxz, ky, kxz));
        rec.pos.copy(_p);
        rec.ready = true;
        moved = true;
        this._fruitDirty = true;
      }
      if (checkVis || moved) {
        let vis = true;
        for (let o = rec.anchor; o; o = o.parent) if (!o.visible) { vis = false; break; }
        const ghost = !!rec.entity?.hidden;
        if (vis !== rec.visible || ghost !== rec.ghost) { rec.visible = vis; rec.ghost = ghost; if (rec.batch) rec.batch.dirty = true; this._fruitDirty = true; }
        this._syncBurn(rec);
      }
      if (rec.lod < 0 || checkLod || moved) {
        const d = camPos.distanceTo(rec.pos);
        const want = d < LOD_NEAR + rec.H * 2 + (rec.lod === 0 ? 6 : 0) ? 0 : 1;
        // lote novo (geometria + texturas + malhas) é caro: no máximo 1 por quadro — muitas árvores criadas
        // de uma vez aparecem em sequência, sem quadro longo em quem só assiste
        const fresh = want !== rec.lod && !this.batches.has(rec.vkey + '|' + want);
        let wait = false;
        if (fresh) {
          // em etapas (textura da casca → textura das folhas → geometria → malhas), uma por quadro
          if (this._buildBudget <= 0) wait = true;
          else { this._buildBudget--; wait = !this._ready(rec, want); }
        }
        if (wait) { /* fica para o próximo quadro */ }
        else if (want !== rec.lod) {
          if (rec.batch) { rec.batch.members.delete(rec); rec.batch.dirty = true; }
          rec.lod = want;
          rec.batch = this._batch(rec, want);
          rec.batch.members.add(rec);
          rec.batch.dirty = true;
        }
      }
      if (moved && rec.batch) rec.batch.dirty = true;
      const ws = NATURE_STATE.globalSeason ? -1 : rec.ownSeason;
      if (ws !== rec.season) { rec.season = ws; if (rec.batch) rec.batch.dirty = true; this._fruitDirty = true; }
      // sacudida e neve que volta a acumular
      if (rec.shakeAt) {
        const e = now - rec.shakeAt;
        const shake = e < 2.5 ? Math.exp(-e * 2.2) * (1 - Math.exp(-e * 30)) * rec.shakeAmp : 0;
        const snow = Math.min(1, Math.max(0, (e - 2) / 240));
        if (e > 242) rec.shakeAt = 0;
        if (Math.abs(shake - rec.shake) > 0.002 || Math.abs(snow - rec.snowMul) > 0.004) {
          rec.shake = shake; rec.snowMul = rec.shakeAt ? snow : 1;
          if (rec.batch && !rec.batch.dirty && rec.idx !== undefined) {
            const b = rec.batch;
            b.attrA.array[rec.idx * 4 + 2] = rec.snowMul; b.attrB.array[rec.idx * 4 + 2] = rec.shake;
            b.attrA.needsUpdate = true; b.attrB.needsUpdate = true;
          }
        }
      }
    }
    for (const b of this.batches.values()) if (b.dirty) this._rebuild(b);
    this._updateFruit();
    this.litter?.update(camera);
  }

  // ---------------------------------------------------------------- frutas (uma InstancedMesh para todas)
  _ensureFruit() {
    if (this.fruit) return this.fruit;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0 });
    const fu = {};
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, WIND_U, fu);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aFruit;\n' + WIND_GLSL + WAVE_GLSL + SWAY_GLSL)
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
          {
            // V9 (4.1): a mesma conta da copa. aFruit = base (xz), altura da árvore, fase*255 (inteiro) + altura da fruta (fração)
            float ph = floor(aFruit.w) / 255.0, hN = fract(aFruit.w) / 0.999;
            vec3 w = vttWindAt(aFruit.xy); float L = length(w.xy); vec2 d = L > 1e-4 ? w.xy / L : vec2(1.0, 0.0);
            float x = vttCrown(aFruit.xy, ph, aFruit.z, 1.0) * hN * hN;
            vec3 off = vec3(d.x * x, -0.12 * x, d.y * x) + vec3(sin(uWindTime * 2.3 + hN * 40.0), 0.0, cos(uWindTime * 2.0 + hN * 30.0)) * 0.02 * L;
            mat3 im = mat3(instanceMatrix); float s2 = dot(im[0], im[0]);
            transformed += (transpose(im) * off) / max(s2, 1e-6);
          }`);
      patchSurfaceShader(sh, mat); patchToonShader(sh, mat);
    };
    mat.customProgramCacheKey = () => 'vtt-fruit-2';   // V9 (4.1)
    const cap = 256;
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.count = 0;
    mesh.castShadow = true; mesh.receiveShadow = true;
    noPointShadow(mesh);
    mesh.raycast = () => { };
    mesh.name = 'frutas';
    mesh.userData.noAO = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    const af = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    geo.setAttribute('aFruit', af);
    this.fruit = { mesh, geo, mat, cap, af };
    this.parent?.add(mesh);
    return this.fruit;
  }

  _updateFruit() {
    const fs = seasonFactors(NATURE_U.uNatSeason.value);
    const key = fs.fruit.toFixed(2) + '|' + fs.ripe.toFixed(2) + '|' + this.regrowMin;
    if (!this._fruitDirty && key === this._fruitKey) return;
    this._fruitDirty = false;
    this._fruitKey = key;
    const list = [];
    const col = new THREE.Color(), green = new THREE.Color('#6f9a3a');
    const now = this.serverNow();
    for (const rec of this.trees) {
      if (!rec.fruit || !FRUITS[rec.fruit] || !rec.visible || !rec.ready || rec.life >= 4) continue;
      if (rec._fbW || rec._fbT > 0 || rec._fbC > 0.4) continue;   // V5 (47): queimando/queimada: sem frutas
      // pontos das frutas vêm da geometria detalhada: se ainda não existe, gera aos poucos (orçamento)
      if (!geoCache.has([rec.species, rec.variant, rec.leafColor, 0].join('|'))) {
        if (this._buildBudget <= 0) { this._fruitDirty = true; continue; }
        this._buildBudget--;
      }
      const geo = treeVariant(rec.species, rec.variant, rec.leafColor, 0);
      rec.fruitN = geo.fruitPts.length;
      const st = treeFruitState(rec, now, this.regrowMin);
      rec.fruitState = st;
      // as colhidas somem (e voltam com o tempo); a ordem é fixa → as mesmas frutas reaparecem
      const n = Math.min(st.max, st.left);
      if (n <= 0) continue;
      const def = FRUITS[rec.fruit];
      col.set(def.color).lerp(green, 1 - st.ripe);
      for (let i = 0; i < n; i++) list.push({ rec, p: geo.fruitPts[i], def, col: col.clone(), size: def.r * 1.15 * (0.6 + 0.4 * st.ripe) });
    }
    if (!list.length && !this.fruit) return;
    const F = this._ensureFruit();
    if (list.length > F.cap) {
      F.mesh.removeFromParent(); F.mesh.dispose();
      F.cap = Math.ceil(list.length * 1.5);
      const mesh = new THREE.InstancedMesh(F.geo, F.mat, F.cap);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.raycast = () => { }; mesh.name = 'frutas'; mesh.userData.noAO = true;
      noPointShadow(mesh);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(F.cap * 3), 3);
      F.af = new THREE.InstancedBufferAttribute(new Float32Array(F.cap * 4), 4);
      F.geo.setAttribute('aFruit', F.af);
      F.mesh = mesh;
      this.parent?.add(mesh);
    }
    list.forEach((it, i) => {
      const r = it.rec;
      _p.copy(it.p).applyMatrix4(r.matrix);
      const st = it.def.stretch || 1;
      _m4.compose(_p, _q.identity(), _sc.set(it.size, it.size * st, it.size));
      F.mesh.setMatrixAt(i, _m4);
      F.mesh.setColorAt(i, it.col);
      F.af.array.set([r.pos.x, r.pos.z, r.realH || r.H, Math.floor(r.phase * 255) + Math.max(0, Math.min(1, it.p.y / r.h0)) * 0.999], i * 4);   // V9 (4.1)
    });
    F.mesh.count = list.length;
    F.mesh.visible = list.length > 0;
    F.mesh.instanceMatrix.needsUpdate = true;
    if (F.mesh.instanceColor) F.mesh.instanceColor.needsUpdate = true;
    F.af.needsUpdate = true;
    if (list.length) F.mesh.computeBoundingSphere();
  }

  /**
   * Objeto temporário com uma malha de cada programa da natureza (folha, folha sempre-verde, casca, cone,
   * fruta, folhas no chão) para o núcleo pré-compilar (warmObject) — inclusive as variantes de sombra.
   */
  warmupObject() {
    const g = new THREE.Group();
    const temps = [];
    const sw = new THREE.PlaneGeometry(1, 1);
    sw.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(sw.attributes.position.count), 1));
    sw.setAttribute('aCard', new THREE.BufferAttribute(new Float32Array(sw.attributes.position.count * 4), 4));
    sw.setAttribute('color', new THREE.BufferAttribute(new Float32Array(sw.attributes.position.count * 3).fill(1), 3));
    for (const n of ['aTreeA', 'aTreeB', 'aTreeC', 'aTreeD']) sw.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
    temps.push(sw);
    const tx = leafTextures('round', leafColors(SPECIES.oak, ''));
    const mats = [
      treeMaterial('leaf', { map: tx.map, bloomMap: tx.bloom, evergreen: false }),
      treeMaterial('leaf', { map: tx.map, bloomMap: tx.bloom, evergreen: true }),
      treeMaterial('bark', { map: barkTexture('bark', SPECIES.oak.bark) }),
      treeMaterial('cone', { evergreen: true }),
    ];
    for (const m of mats) {
      const mesh = new THREE.InstancedMesh(sw, m.mat, 1);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.customDepthMaterial = m.depth; mesh.customDistanceMaterial = m.dist;
      g.add(mesh);
    }
    // alvo de clique invisível (MeshBasic) das árvores
    g.add(new THREE.Mesh(pickGeometry('oak'), PICK_MAT));
    // frutas e folhas no chão: as próprias malhas (sem reparentar)
    const F = this._ensureFruit();
    if (F?.mesh) g.children.push(F.mesh);
    if (this.litter) { this.litter._ensure(1); if (this.litter.mesh) g.children.push(this.litter.mesh); }
    g.userData.vttTemps = temps;
    return g;
  }

  disposeWarmup(g) {
    for (const t of g?.userData?.vttTemps || []) t.dispose();
    for (const c of [...(g?.children || [])]) if (c.isInstancedMesh && c.parent === g) { g.remove(c); c.dispose?.(); }
  }

  /** Árvore mais próxima de (x, z) dentro do raio. */
  nearest(x, z, radius = 2) {
    let best = null, bd = radius;
    for (const r of this.trees) { const d = Math.hypot(r.pos.x - x, r.pos.z - z); if (d < bd) { bd = d; best = r; } }
    return best;
  }

  /** Sacode a árvore (golpe): balança forte e derruba a neve (volta a acumular em ~4 min). */
  shake(entityId, amp = 1) {
    const rec = this.byEntity.get(entityId);
    if (!rec) return null;
    rec.shakeAt = this.now();
    rec.shakeAmp = amp;
    return rec;
  }

  stats() {
    let calls = 0, inst = 0;
    for (const b of this.batches.values()) for (const p of b.parts) if (p.mesh.visible) { calls++; inst += p.mesh.count; }
    return { trees: this.trees.size, batches: this.batches.size, drawCalls: calls, instances: inst, fruits: this.fruit?.mesh.count || 0 };
  }
}

// ================================================================ FOLHAS NO CHÃO (montinhos)
/**
 * Folhas caídas acumulando em montinhos sob cada árvore: uma InstancedMesh (cartões de folha num atlas de
 * formatos) para todas as árvores. A quantidade é DETERMINÍSTICA (mesma em todos os clientes e persistente):
 * vem da estação, do ciclo de vida e do estado da árvore — entity.nature.leafDropAt (queda forçada: monte cheio que
 * some devagar em ~40 min) e entity.nature.litterClearAt (varrido: volta a acumular em ~12 min se ainda caem folhas).
 * Cor e formato seguem a estação e a espécie: verde (verão), laranja/vermelho/amarelo (outono), marrom seco
 * (inverno), pétalas da cor da florada (primavera); carvalho lobado, bétula oval, salgueiro comprido.
 */
const LITTER_MAX = 280;
const LITTER_PAL = {
  autumn: ['#c8501e', '#e07a24', '#b8321c', '#d9a02b', '#8f3a18', '#e3b13a'],
  dry: ['#7a5636', '#8b6a43', '#5f4630', '#9a7a4e', '#6d4f2e'],
};
const LEAF_SHAPE = { oak: 0, sakura: 0, dead: 0, birch: 1, willow: 2 };

function litterAtlas() {
  if (texCache.has('litter')) return texCache.get('litter');
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S * 2;
  const g = c.getContext('2d');
  const vein = (x, y0, y1) => { g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); };
  // 0: folha lobada (carvalho)
  g.save(); g.translate(0, 0); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(64, 6);
  for (let k = 0; k <= 10; k++) { const t = k / 10, y = 8 + t * 104, w = Math.sin(t * Math.PI) * 44 * (0.75 + 0.25 * Math.cos(t * Math.PI * 7)); g.lineTo(64 + w, y); }
  for (let k = 10; k >= 0; k--) { const t = k / 10, y = 8 + t * 104, w = Math.sin(t * Math.PI) * 44 * (0.75 + 0.25 * Math.cos(t * Math.PI * 7)); g.lineTo(64 - w, y); }
  g.fill(); vein(64, 10, 122); g.restore();
  // 1: oval (bétula)
  g.save(); g.translate(S, 0); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(64, 66, 34, 50, 0, 0, 7); g.fill(); vein(64, 18, 120); g.restore();
  // 2: comprida (salgueiro)
  g.save(); g.translate(0, S); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(64, 64, 13, 60, 0, 0, 7); g.fill(); vein(64, 6, 124); g.restore();
  // 3: pétala
  g.save(); g.translate(S, S); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(64, 120); g.bezierCurveTo(14, 80, 22, 18, 52, 14); g.quadraticCurveTo(64, 26, 76, 14); g.bezierCurveTo(106, 18, 114, 80, 64, 120); g.fill(); g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.shared = true;
  texCache.set('litter', t);
  return t;
}

class LeafLitter {
  constructor(forest) {
    this.forest = forest;
    this.parent = null;
    this.mesh = null;
    this.cap = 0;
    this.groundAt = (x, z) => 0;
    this.serverNow = () => Date.now();
    this.maxDist = 85;
    this._t = 0;
    this._key = '';
    this._col = new THREE.Color();
  }

  attach(parent) { this.parent = parent; if (this.mesh) parent.add(this.mesh); }

  _material() {
    if (this.mat) return this.mat;
    const m = new THREE.MeshLambertMaterial({ map: litterAtlas(), alphaTest: 0.5, side: THREE.DoubleSide });
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aLeafUv;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = vMapUv * 0.5 + aLeafUv;\n#endif');
      patchSurfaceShader(sh, m); patchToonShader(sh, m);
    };
    m.customProgramCacheKey = () => 'vtt-litter-1';
    m.userData.shared = true;
    return (this.mat = m);
  }

  _ensure(n) {
    if (this.mesh && n <= this.cap) return;
    const cap = Math.max(512, Math.ceil(n * 1.4));
    if (this.mesh) { this.mesh.removeFromParent(); this.mesh.dispose(); }
    if (!this.geo) {
      // cartão levemente curvado (folha seca enrolando nas pontas), deitado no chão
      const g = new THREE.PlaneGeometry(1, 1, 2, 2);
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, (x * x + z * z) * 0.18); }
      g.computeVertexNormals();
      this.geo = g;
    }
    this.uvAttr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    this.geo.setAttribute('aLeafUv', this.uvAttr);
    const mesh = new THREE.InstancedMesh(this.geo, this._material(), cap);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    mesh.count = 0;
    mesh.castShadow = false; mesh.receiveShadow = true;
    noPointShadow(mesh);
    mesh.raycast = () => { };
    mesh.name = 'folhas-no-chao';
    mesh.userData.noAO = true;
    this.mesh = mesh; this.cap = cap;
    this.parent?.add(mesh);
    this._key = '';
  }

  /** Quantidade (0..1), modo de cor e formato do montinho de uma árvore agora. */
  amountFor(rec, now) {
    const sp = SPECIES[rec.species];
    if (!sp || sp.pine || sp.matsu || sp.palm || sp.shrub || !rec.ready || !rec.visible) return null;
    if (rec._fbW || rec._fbT > 0 || rec._fbC > 0.3) return null;   // V5 (47): o fogo levou as folhas do chão
    const p = rec.entity?.nature || {};   // estado sincronizado (fora de params: mudar não reconstrói a árvore)
    const f = rec.season >= 0 ? seasonFactors(rec.season) : seasonFactors(NATURE_U.uNatSeason.value);
    let amt = 0, mode = 'green';
    if (rec.life === 0) {
      const s = f.s;
      const fall = sstep(1.95, 2.75, s) * (1 - sstep(3.4, 3.9, s));   // cai no outono, some no fim do inverno
      amt = Math.max(0.06, fall);
      mode = s >= 2.85 && s < 3.95 ? 'dry' : fall > 0.12 ? 'autumn' : 'green';
      if (f.bloom > 0.25 && !sp.dead) { amt = Math.max(amt, f.bloom * 0.45); mode = 'petal'; }
      if (sp.dead) { amt = 0.22; mode = 'dry'; }
    } else if (rec.life === 1) { amt = 0.4; mode = 'petal'; }
    else if (rec.life === 2) { amt = 0.06; mode = 'green'; }
    else if (rec.life === 3) { amt = 0.75; mode = 'autumn'; }
    else if (rec.life === 4) { amt = 0.3; mode = 'dry'; }
    else { amt = 0.22; mode = 'dry'; }
    // "Derrubar as folhas agora": monte cheio que vai sumindo devagar (secando)
    if (p.leafDropAt) {
      const e = (now - p.leafDropAt) / 60000;
      if (e >= 0 && e < 40) { const a = 1 - e / 40; if (a > amt * 0.9) { amt = Math.max(amt, a); mode = e < 18 ? 'autumn' : 'dry'; } }
    }
    if (p.litterClearAt) amt *= Math.max(0, Math.min(1, (now - p.litterClearAt) / (12 * 60000)));
    // sacudidas recentes (efeito local) somam um pouco
    if (rec.litterBoost > 0) amt = Math.min(1, amt + rec.litterBoost * Math.max(0, 1 - (now - rec.litterBoostAt) / 300000));
    if (rec.planted) amt *= Math.max(0, (rec.growth ?? 1) - 0.3) / 0.7;
    return { amt: Math.max(0, Math.min(1, amt)), mode };
  }

  /** Pontos fixos (sementes) dos cartões de uma árvore: montinhos + folhas espalhadas. */
  _points(rec) {
    if (rec._litterPts) return rec._litterPts;
    const r = rng(((rec.seed || 1) * 2654435761) ^ Math.floor(rec.phase * 1e6));
    const heaps = [];
    const nh = 2 + Math.floor(r() * 3);
    for (let k = 0; k < nh; k++) { const a = r() * 6.283, d = 0.15 + r() * 0.5; heaps.push([Math.cos(a) * d, Math.sin(a) * d, 0.18 + r() * 0.12]); }
    const P = new Float32Array(LITTER_MAX * 7);
    for (let i = 0; i < LITTER_MAX; i++) {
      let x, z, hk;
      if (r() < 0.28) { const a = r() * 6.283, d = Math.sqrt(r()) * 1.1; x = Math.cos(a) * d; z = Math.sin(a) * d; hk = 0.1; }
      else {
        const hp = heaps[Math.floor(r() * heaps.length)];
        const gx = (r() + r() + r() - 1.5) * hp[2] * 1.4, gz = (r() + r() + r() - 1.5) * hp[2] * 1.4;
        x = hp[0] + gx; z = hp[1] + gz;
        hk = Math.exp(-(gx * gx + gz * gz) / (hp[2] * hp[2]));
      }
      P.set([x, z, hk * (0.5 + r() * 0.5), r() * 6.283, (r() - 0.5) * 0.7, (r() - 0.5) * 0.7, r()], i * 7);
    }
    rec._litterPts = P;
    return P;
  }

  update(camera, force = false) {
    if (!this.parent) return;
    if ((this._t += 1) < 30 && !force) return;   // ~2× por segundo
    this._t = 0;
    const now = this.serverNow();
    const cam = camera?.position;
    const items = [];
    let key = '';
    for (const rec of this.forest.trees) {
      if (cam && Math.hypot(rec.pos.x - cam.x, rec.pos.z - cam.z) > this.maxDist) continue;
      const a = this.amountFor(rec, now);
      if (!a || a.amt < 0.01) continue;
      const q = Math.round(a.amt * 40);
      const n = Math.round(LITTER_MAX * Math.min(1.3, (rec.realH || rec.H) / 6) * q / 40);
      if (n <= 0) continue;
      key += (rec.entityId || '') + ':' + q + a.mode + (rec.bloomHex || '') + rec.sig + ';';
      items.push({ rec, n: Math.min(LITTER_MAX, n), mode: a.mode, q });
    }
    if (key === this._key && !force) return;
    this._key = key;
    let total = 0;
    for (const it of items) total += it.n;
    this._ensure(total);
    const M = this.mesh, UV = this.uvAttr.array, col = this._col;
    let k = 0;
    for (const it of items) {
      const rec = it.rec, P = this._points(rec);
      const R = (rec.realH || rec.H) * 0.33;
      const heapH = (0.08 + 0.03 * (rec.realH || rec.H)) * Math.min(1, it.q / 30);
      const shape = it.mode === 'petal' ? 3 : (LEAF_SHAPE[rec.species] ?? 0);
      const size = it.mode === 'petal' ? 0.09 : rec.species === 'birch' ? 0.15 : rec.species === 'willow' ? 0.2 : 0.21;
      const pal = it.mode === 'autumn' ? LITTER_PAL.autumn : it.mode === 'dry' ? LITTER_PAL.dry : null;
      const greens = it.mode === 'green' || it.mode === 'petal' ? leafColors(SPECIES[rec.species], rec.leafColor) : null;
      for (let i = 0; i < it.n; i++) {
        const b = i * 7;
        const x = rec.pos.x + P[b] * R, z = rec.pos.z + P[b + 1] * R;
        const y = this.groundAt(x, z) + 0.012 + heapH * P[b + 2] + (i % 24) * 0.0006;
        _q.setFromEuler(_eul.set(P[b + 4], P[b + 3], P[b + 5]));
        const s = size * (0.75 + 0.5 * P[b + 6]);
        _m4.compose(_p.set(x, y, z), _q, _sc.set(s, s, s * (shape === 2 ? 1.6 : 1)));
        M.setMatrixAt(k, _m4);
        const h = P[b + 6];
        if (it.mode === 'petal') col.set(h < 0.78 ? (rec.bloomHex || '#f49ac2') : greens[Math.floor(h * 13) % greens.length]).multiplyScalar(h < 0.78 ? 0.85 + 0.3 * ((h * 7.3) % 1) : 1);
        else if (pal) col.set(pal[Math.floor(h * 97) % pal.length]).multiplyScalar(0.8 + 0.35 * ((h * 13.7) % 1));
        else col.set(greens[Math.floor(h * 31) % greens.length]).lerp(_autumnMix.set(LITTER_PAL.autumn[3]), h > 0.85 ? 0.6 : 0);
        M.setColorAt(k, col);
        UV[k * 2] = (shape % 2) * 0.5; UV[k * 2 + 1] = shape < 2 ? 0.5 : 0;   // atlas 2×2 (flipY: linha de cima = v alto)
        k++;
      }
    }
    M.count = k;
    M.visible = k > 0;
    M.instanceMatrix.needsUpdate = true;
    if (M.instanceColor) M.instanceColor.needsUpdate = true;
    this.uvAttr.needsUpdate = true;
    if (k) M.computeBoundingSphere();
  }

  stats() { return { cards: this.mesh?.count || 0, trees: this._key ? this._key.split(';').length - 1 : 0 }; }
}
const _eul = new THREE.Euler(), _autumnMix = new THREE.Color();

export const forest = new Forest();
forest.litter = new LeafLitter(forest);

// geometria/material do "alvo de clique" (invisível) por espécie
const pickGeo = new Map();
const PICK_MAT = new THREE.MeshBasicMaterial({ visible: false });
PICK_MAT.userData.shared = true;
function pickGeometry(species) {
  if (pickGeo.has(species)) return pickGeo.get(species);
  const sp = SPECIES[species], H = sp.h0;
  const parts = sp.shrub ? [new THREE.SphereGeometry(H * 0.62, 8, 6).scale(1, 0.78, 1).translate(0, H * 0.44, 0)]
    : [new THREE.CylinderGeometry(sp.trunkR * H * 1.6, sp.trunkR * H * 2, H * 0.6, 6).translate(0, H * 0.3, 0)];
  if (!sp.dead && !sp.shrub) {
    const cr = sp.pine ? H * 0.28 : sp.palm ? H * 0.38 : H * (sp.spread * 0.32 + 0.12);
    parts.push(new THREE.SphereGeometry(cr, 8, 6).scale(1, sp.pine ? 1.6 : 0.8, 1).translate(0, sp.pine ? H * 0.55 : H * 0.72, 0));
  }
  const g = mergeGeometries(parts.map(p => p.toNonIndexed()), false);
  g.userData.shared = true;
  pickGeo.set(species, g);
  return g;
}

function hashStr(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295; }

/** Monta a árvore: só um "âncora" + alvo de clique; o desenho é instanciado na floresta. */
function buildTree(p, ctx = {}) {
  const species = SPECIES[p.species] ? p.species : 'oak';
  const sp = SPECIES[species];
  const H = Math.max(sp.shrub ? 0.3 : 1, Math.min(40, Number(p.height) || sp.h0));
  const seed = (Number(p.seed) || 1) >>> 0;
  const life = TREE_LIFE.find(l => l.id === p.life)?.code ?? (sp.dead ? 5 : 0);
  const anchor = new THREE.Group();
  anchor.name = sp.shrub ? 'bush' : 'tree';
  const pick = new THREE.Mesh(pickGeometry(species), PICK_MAT);
  pick.scale.setScalar(H / sp.h0);
  pick.castShadow = false; pick.receiveShadow = false;
  pick.userData.treePick = !sp.shrub;
  pick.userData.shared = true;
  anchor.add(pick);
  // colisor do tronco (marcador COL_) — o arbusto usa a caixa do objeto (como antes)
  let col = null;
  if (!sp.shrub) {
    const colR = Math.max(0.15, (sp.trunkR || 0.04) * H * 1.2);
    col = new THREE.Mesh(new THREE.BoxGeometry(colR * 2, H * 0.4, colR * 2), PICK_MAT);
    col.name = 'COL_tronco'; col.userData.name = 'COL_tronco';
    col.position.y = H * 0.2;
    col.visible = false;
    anchor.add(col);
  }

  const rec = {
    anchor, pick, entity: ctx.entity || null, entityId: ctx.entity?.id || null,
    species, variant: seed % VARIANTS, seed, leafColor: p.leafColor || '', blossomColor: p.blossomColor || '',
    // a cor da florada vai por instância (aTreeC): árvores de cores diferentes dividem o mesmo lote
    vkey: species + '|' + (seed % VARIANTS) + '|' + (p.leafColor || ''),
    bloomAmt: sp.blossom ? 1 : sp.shrub ? 0.9 : 0.8, shrub: !!sp.shrub,
    H, h0: sp.h0, realH: H, matrix: new THREE.Matrix4(), pos: new THREE.Vector3(),
    season: -1, ownSeason: p.season ? seasonValue(p.season) : -1,
    life, fruit: p.fruit || (sp.palm ? 'coconut' : ''), wind: Math.max(0, Math.min(2, p.wind ?? 0.6)) / 0.6,
    phase: hashStr(ctx.entity?.id || seed), shake: 0, snowMul: 1, shakeAt: 0, shakeAmp: 1, ghost: false, ready: false,
    planted: !!(p.planted && p.planted.minutes > 0), growth: undefined, litterBoost: 0, litterBoostAt: 0,
    params: p,
  };
  rec.season = NATURE_STATE.globalSeason ? -1 : rec.ownSeason;
  forest.add(rec);
  return {
    object: anchor,
    tick: () => { },
    dispose: () => { forest.remove(rec); col?.geometry.dispose(); },
  };
}

/**
 * V5 (106): arbusto ('pack:bush') desenhado pela floresta instanciada — folhagem em cartões com textura, cor
 * variando, vento, estação (florada na primavera, outono, galhos nus no inverno; o perene fica verde), neve e fogo.
 * params: seed, color (cor das folhas), kind ('auto' | 'deciduous' | 'evergreen'), size (multiplicador da altura).
 * Sem seed/kind próprios (arbustos gerados) a variedade sai do id da entidade (igual em todos os clientes).
 */
export function buildShrub(p = {}, ctx = {}) {
  const id = ctx.entity?.id || '';
  const h = hashStr(id + '|' + (p.seed ?? 3));
  const kind = p.kind || 'auto';
  const species = kind === 'evergreen' ? 'boxwood' : kind === 'deciduous' ? 'bush' : h < 0.38 ? 'boxwood' : 'bush';
  const sz = Number(p.size) > 0 ? Number(p.size) : 0.85 + hashStr(id + '|h' + (p.seed ?? 3)) * 0.45;
  const color = p.color && String(p.color).toLowerCase() !== '#3d6b2f' ? p.color : '';
  return buildTree({
    species, height: SPECIES[species].h0 * sz, seed: Math.floor(h * 99991) + 1, leafColor: color, life: p.life || 'auto',
    season: p.season || '', blossomColor: p.blossomColor || '', wind: 1,
  }, ctx);
}

// ================================================================ PANOS AO VENTO
const CLOTH_GLSL = /* glsl */`
attribute vec4 aCloth;   // x: fator de movimento (0 preso .. 1 solto), y: modo (0 bandeira, 1 pendurado), z: fase, w: largura
${WIND_GLSL}
`;
const CLOTH_VERT = /* glsl */`
vec3 transformed = vec3(position);
{
  vec3 wb = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 w = vttWindAt(wb.xz);
  float L = min(length(w.xy), 3.0);
  vec2 d = length(w.xy) > 1e-4 ? normalize(w.xy) : vec2(1.0, 0.0);
  float g = vttGust(wb.xz, w.xy, w.z);
  float f = aCloth.x;
  mat3 m3 = mat3(modelMatrix); float s2 = max(dot(m3[0], m3[0]), 1e-6);
  vec3 dl = transpose(m3) * vec3(d.x, 0.0, d.y) / s2;          // direção do vento no espaço local
  float t = uWindTime * (2.2 + L * 1.6) + aCloth.z;
  if (aCloth.y < 0.5) {
    // bandeira: o pano (eixo +x local, preso no mastro) vira a favor do vento; sem vento, cai
    float fly = clamp(L * g * 0.9, 0.0, 1.0);
    vec2 dir2 = normalize(dl.xz + vec2(1e-4, 0.0));
    float x = transformed.x;
    vec3 hang = vec3(x * 0.18, transformed.y - x * 0.92, transformed.z + x * 0.1);
    vec3 flyp = vec3(dir2.x * x, transformed.y - x * 0.12 * (1.0 - fly), dir2.y * x);
    transformed = mix(hang, flyp, fly);
    float wave = sin(x * 5.0 - t) * 0.09 * f * (0.3 + fly) + sin(x * 11.0 - t * 1.7) * 0.025 * f;
    transformed += vec3(-dir2.y, 0.0, dir2.x) * wave;
  } else {
    // pendurado (estandarte, roupa no varal): balança na direção do vento, ondula
    float sw = (0.35 + 0.65 * g) * L * 0.35 * f * f;
    transformed += vec3(dl.x, 0.0, dl.z) * sw * aCloth.w;
    transformed.y += sw * sw * 0.08 * aCloth.w;
    transformed += vec3(dl.z, 0.0, -dl.x) * sin(t + transformed.y * 4.0) * 0.03 * f * (0.3 + L);
  }
}
`;

function clothMaterial(map, { alphaTest = 0, color = 0xffffff } = {}) {
  const m = new THREE.MeshStandardMaterial({ map, color, side: THREE.DoubleSide, roughness: 0.9, metalness: 0, alphaTest });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, WIND_U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + CLOTH_GLSL).replace('#include <begin_vertex>', CLOTH_VERT);
    patchSurfaceShader(sh, m); patchToonShader(sh, m);
  };
  m.customProgramCacheKey = () => 'vtt-cloth-1';
  return m;
}

/** Plano subdividido com atributo aCloth. fix(u, v) → fator de movimento. */
function clothGeo(w, h, segX, segY, mode, fix, phase = 0) {
  const g = new THREE.PlaneGeometry(w, h, segX, segY);
  const pos = g.attributes.position, uv = g.attributes.uv;
  const a = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) a.set([fix(uv.getX(i), uv.getY(i)), mode, phase, h], i * 4);
  g.setAttribute('aCloth', new THREE.BufferAttribute(a, 4));
  return g;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const WOOD = () => new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.85 });

function buildFlag(p) {
  const H = Math.max(1, Number(p.height) || 5), W = Math.max(0.3, Number(p.width) || 1.6);
  const g = new THREE.Group();
  const poleM = p.pole === 'metal' ? new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.35, metalness: 0.8 }) : WOOD();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, H, 8).translate(0, H / 2, 0), poleM);
  pole.castShadow = true; g.add(pole);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.9, roughness: 0.3 }));
  top.position.y = H + 0.04; g.add(top);
  const c1 = p.color || '#b3202a', c2 = p.color2 || '#f2d14b';
  const tex = canvasTex(256, 160, (x, w, h) => {
    x.fillStyle = c1; x.fillRect(0, 0, w, h);
    x.fillStyle = c2;
    if (p.pattern === 'stripes') for (let i = 0; i < 5; i += 2) x.fillRect(0, i * h / 5, w, h / 5);
    else if (p.pattern === 'cross') { x.fillRect(w * 0.3, 0, w * 0.12, h); x.fillRect(0, h * 0.44, w, h * 0.12); }
    else { x.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 - Math.PI / 2, r = k % 2 ? 18 : 42; x.lineTo(w * 0.45 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); } x.fill(); }
  });
  const Hh = W * 0.62;
  const cloth = new THREE.Mesh(clothGeo(W, Hh, 16, 6, 0, u => u, (p.seed || 1) * 1.7).translate(W / 2, 0, 0), clothMaterial(tex));
  cloth.position.set(0.04, H - Hh / 2 - 0.08, 0);
  cloth.castShadow = true; cloth.receiveShadow = true;
  cloth.userData.noAO = true;
  g.add(cloth);
  return { object: g, tick: () => { }, dispose: () => { tex.dispose(); } };
}

function buildBanner(p) {
  const H = Math.max(1.5, Number(p.height) || 3.2), W = Math.max(0.3, Number(p.width) || 0.9);
  const g = new THREE.Group();
  const wood = WOOD();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, H, 8).translate(0, H / 2, 0), wood); pole.castShadow = true; g.add(pole);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, W + 0.3, 6).rotateZ(Math.PI / 2), wood);
  bar.position.set(0, H - 0.12, 0.06); g.add(bar);
  const c1 = p.color || '#1d3f8f', c2 = p.color2 || '#e7c45a';
  const L = H * 0.55;
  const tex = canvasTex(128, 256, (x, w, h) => {
    x.fillStyle = c1; x.fillRect(0, 0, w, h * 0.86);
    x.beginPath(); x.moveTo(0, h * 0.86); x.lineTo(w / 2, h); x.lineTo(w, h * 0.86); x.fill();
    x.strokeStyle = c2; x.lineWidth = 6; x.strokeRect(8, 8, w - 16, h * 0.8);
    x.fillStyle = c2; x.beginPath(); x.arc(w / 2, h * 0.4, 26, 0, 7); x.fill();
    x.fillStyle = c1; x.beginPath(); x.arc(w / 2, h * 0.4, 14, 0, 7); x.fill();
  });
  const cloth = new THREE.Mesh(clothGeo(W, L, 6, 12, 1, (u, v) => 1 - v, 0.7), clothMaterial(tex, { alphaTest: 0.5 }));
  cloth.geometry.translate(0, -L / 2, 0);
  cloth.position.set(0, H - 0.14, 0.07);
  cloth.castShadow = true; cloth.receiveShadow = true; cloth.userData.noAO = true;
  g.add(cloth);
  return { object: g, tick: () => { }, dispose: () => tex.dispose() };
}

const CLOTHES = [
  ['shirt', 0.62, 0.7], ['pants', 0.5, 0.9], ['sheet', 1.1, 1.0], ['dress', 0.55, 0.95], ['shirt', 0.6, 0.66], ['towel', 0.5, 0.75], ['sock', 0.14, 0.32], ['sock', 0.14, 0.32],
];
const CLOTH_COLORS = ['#d9d4c7', '#7a8fb5', '#b5523b', '#e9e2cf', '#5f7f4e', '#c7a14a', '#8a5d8f', '#f0eee8'];
function clothesTexture() {
  const key = 'clothes';
  if (texCache.has(key)) return texCache.get(key);
  // atlas 4×2 com silhuetas (alfa)
  const t = canvasTex(512, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const cw = w / 4, ch = h / 2;
    CLOTHES.forEach(([kind], i) => {
      const ox = (i % 4) * cw, oy = Math.floor(i / 4) * ch;
      x.save(); x.translate(ox, oy);
      x.fillStyle = CLOTH_COLORS[i];
      x.beginPath();
      if (kind === 'shirt') { x.moveTo(cw * 0.3, 4); x.lineTo(cw * 0.7, 4); x.lineTo(cw * 0.98, ch * 0.22); x.lineTo(cw * 0.82, ch * 0.36); x.lineTo(cw * 0.78, ch * 0.98); x.lineTo(cw * 0.22, ch * 0.98); x.lineTo(cw * 0.18, ch * 0.36); x.lineTo(cw * 0.02, ch * 0.22); }
      else if (kind === 'pants') { x.moveTo(cw * 0.15, 4); x.lineTo(cw * 0.85, 4); x.lineTo(cw * 0.92, ch * 0.98); x.lineTo(cw * 0.56, ch * 0.98); x.lineTo(cw * 0.5, ch * 0.35); x.lineTo(cw * 0.44, ch * 0.98); x.lineTo(cw * 0.08, ch * 0.98); }
      else if (kind === 'dress') { x.moveTo(cw * 0.35, 4); x.lineTo(cw * 0.65, 4); x.lineTo(cw * 0.7, ch * 0.3); x.lineTo(cw * 0.95, ch * 0.98); x.lineTo(cw * 0.05, ch * 0.98); x.lineTo(cw * 0.3, ch * 0.3); }
      else if (kind === 'sock') { x.moveTo(cw * 0.3, 4); x.lineTo(cw * 0.6, 4); x.lineTo(cw * 0.62, ch * 0.7); x.quadraticCurveTo(cw * 0.95, ch * 0.75, cw * 0.9, ch * 0.95); x.lineTo(cw * 0.35, ch * 0.95); x.lineTo(cw * 0.3, ch * 0.7); }
      else { x.rect(cw * 0.04, 4, cw * 0.92, ch * 0.94); }
      x.fill();
      x.globalAlpha = 0.25; x.fillStyle = '#000';
      for (let k = 0; k < 6; k++) x.fillRect(0, ch * (0.15 + k * 0.15), cw, 2);
      x.globalAlpha = 1;
      x.restore();
    });
  });
  t.userData.shared = true;
  texCache.set(key, t);
  return t;
}

function buildClothesline(p) {
  const L = Math.max(1.5, Number(p.length) || 4), H = Math.max(1, Number(p.height) || 1.9);
  const g = new THREE.Group();
  const wood = WOOD();
  for (const sx of [-L / 2, L / 2]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, H, 6).translate(0, H / 2, 0), wood);
    post.position.x = sx; post.castShadow = true; g.add(post);
    const tb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.5), wood); tb.position.set(sx, H - 0.05, 0); g.add(tb);
  }
  const sag = 0.12;
  const pts = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new THREE.Vector3(-L / 2 + t * L, H - 0.06 - Math.sin(t * Math.PI) * sag, 0)); }
  const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.008, 4), new THREE.MeshStandardMaterial({ color: 0xcfc6b0, roughness: 1 }));
  g.add(rope);
  // roupas (um atlas, um material; cada peça um quad pendurado)
  const tex = clothesTexture();
  const geos = [];
  const r = rng((p.seed || 3) * 13);
  let x = -L / 2 + 0.25;
  let i = 0;
  while (x < L / 2 - 0.3) {
    const k = Math.floor(r() * CLOTHES.length);
    const [, cw, chh] = CLOTHES[k];
    if (x + cw > L / 2 - 0.15) break;
    const cx = x + cw / 2;
    const t = (cx + L / 2) / L;
    const y = H - 0.06 - Math.sin(t * Math.PI) * sag;
    const cg = clothGeo(cw, chh, 3, 6, 1, (u, v) => 1 - v, r() * 6, chh);
    const uv = cg.attributes.uv;
    for (let q = 0; q < uv.count; q++) uv.setXY(q, ((k % 4) + uv.getX(q)) / 4, (1 - Math.floor(k / 4) + uv.getY(q)) / 2);
    cg.translate(cx, y - chh / 2, (r() - 0.5) * 0.02);
    geos.push(cg);
    x += cw + 0.08 + r() * 0.15;
    i++;
  }
  if (geos.length) {
    const m = new THREE.Mesh(mergeGeometries(geos, false), clothMaterial(tex, { alphaTest: 0.5 }));
    geos.forEach(q => q.dispose());
    m.castShadow = true; m.receiveShadow = true; m.userData.noAO = true;
    g.add(m);
  }
  return { object: g, tick: () => { }, dispose: () => { } };
}

// ---------------------------------------------------------------- zona de vento (marcador do mestre)
function buildWindZone(p, ctx = {}) {
  const g = new THREE.Group();
  if (!ctx.isGM) return g;
  const R = Math.max(0.5, Number(p.radius) || 8);
  const calm = p.mode === 'calm';
  const color = calm ? 0x7fd0ff : 0x9ff0c0;
  const ring = [];
  for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; ring.push(new THREE.Vector3(Math.cos(a) * R, 0.15, Math.sin(a) * R)); }
  const lineMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.7, depthTest: false, toneMapped: false });
  const lr = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring), lineMat);
  lr.userData.helper = true; lr.renderOrder = 50;
  g.add(lr);
  const arrows = new THREE.Group();
  if (!calm) {
    const a = (Number(p.angle) || 0) * Math.PI / 180;
    for (let k = -1; k <= 1; k++) {
      const pts = [new THREE.Vector3(-R * 0.5, 0, k * R * 0.3), new THREE.Vector3(R * 0.5, 0, k * R * 0.3), new THREE.Vector3(R * 0.35, 0, k * R * 0.3 - R * 0.1), new THREE.Vector3(R * 0.5, 0, k * R * 0.3), new THREE.Vector3(R * 0.35, 0, k * R * 0.3 + R * 0.1)];
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat);
      l.userData.helper = true; l.renderOrder = 50;
      arrows.add(l);
    }
    arrows.rotation.y = -a;
    arrows.position.y = 0.3;
  }
  g.add(arrows);
  // alvo de clique (disco invisível) para o mestre selecionar/mover
  const pick = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(R, 1.2), Math.min(R, 1.2), 0.3, 12).translate(0, 0.15, 0), PICK_MAT);
  g.add(pick);
  const label = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  label.position.y = 0.4; label.userData.helper = true;
  g.add(label);
  return {
    object: g,
    tick: (dt, t) => { arrows.position.x = Math.sin(t * 2) * R * 0.05; },
    dispose: () => { lineMat.dispose(); lr.geometry.dispose(); arrows.children.forEach(c => c.geometry.dispose()); pick.geometry.dispose(); label.geometry.dispose(); label.material.dispose(); },
  };
}

// ---------------------------------------------------------------- registro
const treeDefaults = { species: 'oak', season: '', life: 'auto', fruit: '', leafColor: '', blossomColor: '', height: 6, seed: 1, wind: 0.6 };
registerPrimitive('tree', {
  label: 'Árvore', category: 'Natureza', icon: '🌳',
  build: (pp, ctx) => buildTree(pp, ctx),
  defaults: { ...treeDefaults },
  collider: 'markers', surface: 'grass',
});
for (const [id, label, icon, params] of [
  ['tree-pine', 'Pinheiro', '🌲', { species: 'pine', height: 9 }],
  ['tree-birch', 'Bétula', '🌳', { species: 'birch', height: 7 }],
  ['tree-sakura', 'Cerejeira (sakura)', '🌸', { species: 'sakura', season: 'spring', height: 5 }],
  ['tree-momiji', 'Bordo japonês (momiji)', '🍁', { species: 'momiji', season: 'autumn', height: 5 }],
  ['tree-matsu', 'Pinheiro japonês (matsu)', '🌲', { species: 'matsu', height: 6 }],
  ['tree-autumn', 'Árvore de outono', '🍂', { species: 'oak', life: 'autumn', height: 6 }],
  ['tree-willow', 'Salgueiro', '🌿', { species: 'willow', height: 6 }],
  ['tree-palm', 'Palmeira', '🌴', { species: 'palm', height: 7, fruit: 'coconut' }],
  ['tree-dead', 'Árvore morta', '🪵', { species: 'dead', height: 5 }],
  ['tree-winter', 'Árvore no inverno', '❄️', { species: 'oak', season: 'winter', height: 6 }],
  ['tree-apple', 'Macieira', '🍎', { species: 'oak', height: 5, fruit: 'apple', leafColor: '#4f8a32' }],
  ['tree-orange', 'Laranjeira', '🍊', { species: 'oak', height: 4.5, fruit: 'orange', leafColor: '#3f7a2c' }],
  ['tree-cherry', 'Cerejeira com frutos', '🍒', { species: 'sakura', height: 5, fruit: 'cherry' }],
]) {
  registerPrimitive(id, {
    label, category: 'Natureza', icon,
    build: (pp, ctx) => buildTree({ ...treeDefaults, ...params, ...pp }, ctx),
    defaults: { ...params },
    collider: 'markers', surface: 'grass',
  });
}
registerPrimitive('grass-patch', {
  label: 'Grama animada (área)', category: 'Natureza', icon: '🌾',
  build: buildGrassPatch,
  defaults: { w: 4, d: 4, density: 40, height: 0.4, width: 1, color: '#4c7a31', wind: 0.6, flowers: 0.06, seed: 7 },
  collider: 'none', surface: 'grass',
});
registerPrimitive('flag', {
  label: 'Bandeira (vento)', category: 'Medieval', icon: '🚩', build: buildFlag,
  defaults: { height: 5, width: 1.6, color: '#b3202a', color2: '#f2d14b', pattern: 'star', pole: 'wood', seed: 1 }, collider: 'box',
});
registerPrimitive('banner-wind', {
  label: 'Estandarte (vento)', category: 'Medieval', icon: '🎏', build: buildBanner,
  defaults: { height: 3.2, width: 0.9, color: '#1d3f8f', color2: '#e7c45a' }, collider: 'box',
});
registerPrimitive('clothesline', {
  label: 'Varal com roupas', category: 'Medieval', icon: '👕', build: buildClothesline,
  defaults: { length: 4, height: 1.9, seed: 3 }, collider: 'none',
});
registerPrimitive('wind-zone', {
  label: 'Zona de vento', category: 'Natureza', icon: '🌬️', build: buildWindZone,
  defaults: { radius: 8, strength: 1.5, angle: 0, mode: 'add', gust: 0.6 }, collider: 'none',
});
