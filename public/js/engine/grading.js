// Gradação de cor final: tone mapping (ACES / AgX / Neutro) + ajustes (exposição, contraste,
// saturação, temperatura, matiz, brilho) + filtros cinematográficos (noir, quente, frio, terror,
// filme antigo, distorcido, VHS, sonho, sangue, visão noturna…) + "impact frame" de golpes.
// Substitui o OutputPass: entra HDR linear, sai sRGB.
import * as THREE from 'three';

/**
 * Filtros por cena (`scene.grade.filter`). Campos: ajustes de cor (multiplicam/somam aos do mestre), efeitos
 * de tela (grão, riscos, VHS…) e `toon` = estilo cel-shading (TOON_STYLES) que o filtro liga junto.
 * `group` organiza os botões no painel de iluminação. Tudo é uniform: trocar de filtro não recompila nada.
 */
export const FILTERS = [
  { id: 'none', label: 'Nenhum', group: 'base' },
  // estilos desenhados (luz em faixas + contornos + céu pintado)
  { id: 'cel', label: '🖍️ Cel-shading', group: 'style', toon: 'cel', saturation: 1.1, contrast: 1.05 },
  { id: 'botw', label: '🗡️ Aventura (Zelda BOTW)', group: 'style', toon: 'botw', saturation: 1.05, temperature: 0.05, highlights: [1.03, 1.02, 0.97], bloom: 1.25 },
  { id: 'ghibli', label: '🍃 Studio Ghibli', group: 'style', toon: 'ghibli', temperature: 0.16, saturation: 1.12, contrast: 0.9, brightness: 0.045, shadows: [0.84, 0.95, 1.12], highlights: [1.08, 1.03, 0.9], bloom: 1.5, grain: 0.015, paper: 1.6 },
  { id: 'comic', label: '💥 HQ / Quadrinhos', group: 'style', toon: 'comic', posterize: 7, saturation: 1.2, contrast: 1.12, halftone: 1 },
  { id: 'pixel', label: '👾 Retrô (pixel art)', group: 'style', pixelate: 4, posterize: 10, saturation: 1.15, contrast: 1.05 },
  // cor
  { id: 'bw', label: '⚫ Preto e branco', group: 'color', noir: 1, contrast: 1.08 },
  { id: 'noir', label: '🎞️ Noir', group: 'color', noir: 1, contrast: 1.35, vignette: 0.55, grain: 0.06 },
  { id: 'sepia', label: '📜 Sépia', group: 'color', sepia: 0.85, contrast: 1.05, vignette: 0.35 },
  { id: 'warm', label: '🔥 Quente', group: 'color', temperature: 0.55, saturation: 1.12, tint: 0.05 },
  { id: 'cold', label: '❄️ Frio', group: 'color', temperature: -0.6, saturation: 0.9, tint: -0.03 },
  { id: 'cinematic', label: '🎬 Cinema (teal & laranja)', group: 'color', shadows: [0.82, 0.98, 1.1], highlights: [1.1, 1.0, 0.86], contrast: 1.12, saturation: 1.08, vignette: 0.3, letterbox: 0.1 },
  { id: 'dream', label: '☁️ Sonho', group: 'color', saturation: 0.85, contrast: 0.85, brightness: 0.06, highlights: [1.05, 1.0, 1.1], vignette: 0.25, bloom: 1.8 },
  // película e clima
  { id: 'oldfilm', label: '📽️ Filme antigo', group: 'film', sepia: 1, contrast: 1.15, vignette: 0.75, grain: 0.18, flicker: 0.6, scratches: 1 },
  { id: 'vhs', label: '📼 VHS', group: 'film', aberration: 0.6, scanlines: 0.6, saturation: 0.85, grain: 0.12, distortion: 0.25, temperature: 0.1 },
  { id: 'distorted', label: '🌀 Distorcido', group: 'film', aberration: 1, distortion: 1, saturation: 1.2, scanlines: 0.25, grain: 0.06 },
  // terror: mais escuro e frio que o normal, vinheta fechada e "respirando" — calibrado para continuar legível
  { id: 'horror', label: '🩸 Terror', group: 'film', horror: 1, saturation: 0.5, contrast: 1.12, brightness: -0.02, exposureMul: 0.95, shadows: [0.72, 0.86, 0.82], highlights: [1.04, 0.95, 0.9], vignette: 1.1, grain: 0.08, flicker: 0.25 },
  { id: 'blood', label: '🌑 Lua de sangue', group: 'film', shadows: [0.9, 0.35, 0.35], highlights: [1.15, 0.75, 0.7], saturation: 1.1, contrast: 1.15, vignette: 0.5 },
  { id: 'nightvision', label: '🟢 Visão noturna', group: 'film', noir: 1, colorize: [0.25, 1.0, 0.35], exposureMul: 2.2, grain: 0.22, scanlines: 0.3, vignette: 0.85 },
];

/** Cena de terror? (filtro Terror, `grade.horror` ou `scene.mood === 'horror'`) — vinheta mais forte e cena mais escura. */
export function isHorrorScene(sc) {
  if (!sc) return false;
  return sc.grade?.filter === 'horror' || !!sc.grade?.horror || sc.mood === 'horror';
}

// ================================================================ CEL-SHADING (estilo Zelda BOTW / Ghibli)

/**
 * Iluminação "toon" global: os materiais Standard/Lambert/Phong recebem (patchToonShader) uma rampa de
 * luz suave em faixas, sombras coloridas (azul-violeta), luz de borda (rim) e brilho especular contido.
 * uVttToon = 0 desliga (custo ~zero: só um mix). Contornos e céu pintado ficam no pós (postfx/sky).
 */
export const TOON_U = {
  uVttToon: { value: 0 },
  uVttToonShadow: { value: new THREE.Color(0.55, 0.6, 0.95) },  // tom das sombras
  uVttToonRim: { value: 0.35 },
  uVttToonBands: { value: new THREE.Vector3(0.06, 0.42, 0.58) }, // borda 1, borda 2, nível do meio-tom
};

const TOON_PARS = /* glsl */`
uniform float uVttToon; uniform vec3 uVttToonShadow; uniform float uVttToonRim; uniform vec3 uVttToonBands;
float vttToonRamp(float x) {
  float b1 = smoothstep(uVttToonBands.x - 0.03, uVttToonBands.x + 0.03, x);
  float b2 = smoothstep(uVttToonBands.y - 0.04, uVttToonBands.y + 0.04, x);
  return mix(x, b1 * uVttToonBands.z + b2 * (1.0 - uVttToonBands.z), uVttToon);
}
`;

const TOON_END = /* glsl */`
if (uVttToon > 0.001) {
  // sombras coloridas (a luz indireta tinge o que o sol não alcança) + especular contido + borda
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), uVttToonShadow * 1.18, uVttToon * 0.5);
  reflectedLight.directSpecular *= 1.0 - 0.55 * uVttToon;
  float vttRim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.5);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vttRim * uVttToonRim * uVttToon * 0.6;
}
`;

const DIRECT_RE = /vec3 irradiance = dotNL \* directLight\.color;/;
const PARS_CHUNKS = ['lights_physical_pars_fragment', 'lights_lambert_pars_fragment', 'lights_phong_pars_fragment'];

/** Remenda um shader com a iluminação toon (chame dentro de onBeforeCompile). */
export function patchToonShader(shader, material) {
  if (!material || material.isShaderMaterial || material.userData?.noToon) return false;
  if (!(material.isMeshStandardMaterial || material.isMeshLambertMaterial || material.isMeshPhongMaterial)) return false;
  let fs = shader.fragmentShader;
  if (fs.includes('vttToonRamp(')) return true;
  if (!fs.includes('#include <lights_fragment_end>') || !fs.includes('vViewPosition')) return false;
  let done = false;
  for (const ch of PARS_CHUNKS) {
    const inc = `#include <${ch}>`;
    if (!fs.includes(inc)) continue;
    const src = THREE.ShaderChunk[ch];
    if (!DIRECT_RE.test(src)) continue;
    fs = fs.replace(inc, src.replace(DIRECT_RE, 'vec3 irradiance = vttToonRamp( dotNL ) * directLight.color;'));
    done = true;
  }
  if (!done) return false;
  Object.assign(shader.uniforms, TOON_U);
  shader.fragmentShader = fs
    .replace('#include <common>', '#include <common>\n' + TOON_PARS)
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + TOON_END);
  return true;
}

/** Liga/ajusta o toon. */
export function setToon({ enabled = false, strength = 1, shadow = null, rim = 0.35 } = {}) {
  TOON_U.uVttToon.value = enabled ? Math.max(0, Math.min(1, strength)) : 0;
  if (shadow) TOON_U.uVttToonShadow.value.set(shadow);
  TOON_U.uVttToonRim.value = rim;
}

/** Presets do visual cel-shading. */
export const TOON_STYLES = [
  { id: 'off', label: 'Desligado (realista)' },
  { id: 'cel', label: '🖍️ Cel-shading', toon: 1, shadow: '#7f86c8', rim: 0.3, outline: 0.8, sky: 0.8, saturation: 1.08, contrast: 1.05 },
  { id: 'botw', label: '🗡️ Aventura (BOTW)', toon: 1, shadow: '#9aa6e8', rim: 0.45, outline: 0.55, sky: 1, saturation: 1.12, contrast: 1.04 },
  { id: 'ghibli', label: '🍃 Ghibli (aquarela)', toon: 0.8, shadow: '#8aa0d8', rim: 0.3, outline: 0.3, sky: 1, saturation: 1.18, contrast: 0.96, brightness: 0.02 },
  { id: 'comic', label: '💥 HQ (traço forte)', toon: 1, shadow: '#6a6aa8', rim: 0.2, outline: 1, sky: 0.6, saturation: 1.25, contrast: 1.12 },
];

export const TONE_MAPPERS = [
  { id: 'neutral', label: 'Neutro (cores fiéis, sem estourar brancos)' },
  { id: 'agx', label: 'AgX (cinema, realces suaves)' },
  { id: 'aces', label: 'ACES (alto contraste)' },
];

/** Grade padrão da cena (todos os campos opcionais). */
export const DEFAULT_GRADE = { filter: 'none', toneMapper: 'neutral', exposure: 1, contrast: 1, saturation: 1, temperature: 0, tint: 0, brightness: 0, vignette: 0, grain: 0, bloom: 1 };

/** Combina ajustes do usuário com o preset de filtro → valores dos uniforms. */
export function resolveGrade(g = {}) {
  const f = FILTERS.find(x => x.id === (g.filter || 'none')) || FILTERS[0];
  // estilo toon: o escolhido no painel ou o que o filtro traz (Cel, BOTW, Ghibli, HQ)
  const ts = TOON_STYLES.find(x => x.id === g.toon && x.toon) || TOON_STYLES.find(x => x.id === f.toon && x.toon) || null;
  const num = (k, d) => (typeof g[k] === 'number' ? g[k] : d);
  const horror = !!(f.horror || g.horror);
  const r = {
    toneMapper: ({ aces: 0, agx: 1, neutral: 2 })[g.toneMapper || 'neutral'] ?? 2,
    exposure: num('exposure', 1) * (f.exposureMul || 1),
    contrast: num('contrast', 1) * (f.contrast || 1),
    saturation: num('saturation', 1) * (f.saturation ?? 1),
    temperature: num('temperature', 0) + (f.temperature || 0),
    tint: num('tint', 0) + (f.tint || 0),
    brightness: num('brightness', 0) + (f.brightness || 0),
    // cena de terror: vinheta bem mais intensa (vai até 2: borda fechada e quase preta)
    vignette: Math.min(2, num('vignette', 0) + (f.vignette || 0) + (horror && !f.horror ? 1.1 : 0)),
    grain: num('grain', 0) + (f.grain || 0),
    bloom: num('bloom', 1) * (f.bloom || 1),
    noir: f.noir || 0, sepia: f.sepia || 0, aberration: f.aberration || 0, distortion: f.distortion || 0,
    scanlines: f.scanlines || 0, flicker: f.flicker || 0, scratches: f.scratches || 0, posterize: f.posterize || 0,
    pixelate: f.pixelate || 0, halftone: f.halftone || 0, paper: f.paper || 0, letterbox: f.letterbox || 0,
    shadows: f.shadows || [1, 1, 1], highlights: f.highlights || [1, 1, 1], colorize: f.colorize || null,
    horror: horror ? 1 : 0,
    toon: 0, outline: 0, toonSky: 0, toonShadow: null, toonRim: 0.35,
    // efeitos de tela (app.screenFx)
    nv: 0, nvNoise: 0, drunk: 0, underwater: 0,
  };
  if (ts) {
    const k = num('toonStrength', 1);
    r.toon = ts.toon * k; r.outline = ts.outline * num('outline', 1); r.toonSky = ts.sky; r.toonShadow = ts.shadow; r.toonRim = ts.rim;
    r.saturation *= 1 + (ts.saturation - 1) * k; r.contrast *= 1 + (ts.contrast - 1) * k; r.brightness += (ts.brightness || 0) * k;
  }
  return r;
}

/**
 * Efeitos de tela por cliente (app.screenFx): somam-se à gradação da cena sem recompilar nada.
 *   nightvision { strength=1, noise=0.25 } · drunk { strength=0.5 } · underwater { strength=1 }
 *   blackwhite { strength=1 } · sepia { strength=1 } · horror { vignette=1.4, strength=1 }
 * Ids desconhecidos são aceitos se trouxerem campos de filtro (vignette, saturation, noir, sepia…).
 */
export const SCREEN_FX = {
  nightvision: (r, p) => { const s = num01(p.strength, 1); r.nv = Math.max(r.nv, s); r.nvNoise = Math.max(r.nvNoise, num01(p.noise, 0.25) * s); r.exposure *= 1 + 3.5 * s; },
  drunk: (r, p) => { r.drunk = Math.max(r.drunk, num01(p.strength, 0.5)); },
  underwater: (r, p) => { r.underwater = Math.max(r.underwater, num01(p.strength, 1)); },
  blackwhite: (r, p) => { r.noir = Math.max(r.noir, num01(p.strength, 1)); r.colorize = null; },
  sepia: (r, p) => { r.sepia = Math.max(r.sepia, num01(p.strength, 1)); },
  horror: (r, p) => {
    const s = num01(p.strength, 1);
    r.vignette = Math.min(2, Math.max(r.vignette, Number.isFinite(Number(p.vignette)) ? Number(p.vignette) : 1.4));
    r.horror = Math.max(r.horror, s);
    r.saturation *= 1 - 0.35 * s;
    r.grain += 0.05 * s;
  },
};
function num01(v, d) { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : d; }

/** Aplica os efeitos de tela ativos (Map id → params) sobre uma gradação resolvida (cópia). */
export function applyScreenFx(base, fxMap) {
  if (!fxMap || !fxMap.size) return base;
  const r = { ...base, shadows: base.shadows.slice(), highlights: base.highlights.slice() };
  for (const [id, p] of fxMap) {
    const fn = SCREEN_FX[id];
    if (fn) { fn(r, p || {}); continue; }
    // genérico: campos numéricos conhecidos
    for (const k of ['vignette', 'grain', 'noir', 'sepia', 'aberration', 'distortion', 'scanlines', 'flicker', 'posterize', 'drunk', 'underwater', 'nv']) {
      if (Number.isFinite(Number(p?.[k]))) r[k] = Math.max(r[k] || 0, Number(p[k]));
    }
    for (const k of ['saturation', 'contrast', 'exposure']) if (Number.isFinite(Number(p?.[k]))) r[k] *= Number(p[k]);
    if (Number.isFinite(Number(p?.brightness))) r.brightness += Number(p.brightness);
  }
  r.vignette = Math.min(2, r.vignette);
  return r;
}

export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: null },
    time: { value: 0 },
    toneMapper: { value: 2 },
    toneMappingExposure: { value: 1 },
    contrast: { value: 1 }, saturation: { value: 1 }, temperature: { value: 0 }, tint: { value: 0 }, brightness: { value: 0 },
    vignette: { value: 0 }, grain: { value: 0 }, noir: { value: 0 }, sepia: { value: 0 },
    aberration: { value: 0 }, distortion: { value: 0 }, scanlines: { value: 0 }, flicker: { value: 0 }, scratches: { value: 0 }, posterize: { value: 0 },
    shadowsTint: { value: null }, highlightsTint: { value: null }, colorize: { value: null }, useColorize: { value: 0 },
    impact: { value: 0 }, impactColor: { value: null },
    pixelate: { value: 0 }, halftone: { value: 0 }, paper: { value: 0 }, letterbox: { value: 0 }, horror: { value: 0 },
    nv: { value: 0 }, nvNoise: { value: 0 }, drunk: { value: 0 }, underwater: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 resolution; uniform float time;
    uniform int toneMapper; uniform float toneMappingExposure;
    uniform float contrast, saturation, temperature, tint, brightness, vignette, grain, noir, sepia;
    uniform float aberration, distortion, scanlines, flicker, scratches, posterize, impact;
    uniform vec3 shadowsTint, highlightsTint, colorize, impactColor; uniform float useColorize;
    uniform float pixelate, halftone, paper, letterbox, horror, nv, nvNoise, drunk, underwater;
    varying vec2 vUv;

    const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
    const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));

    vec3 RRTAndODTFit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 ACESFilmic(vec3 color) {
      const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
      const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
      color *= toneMappingExposure / 0.6;
      color = ACESInputMat * color; color = RRTAndODTFit(color); color = ACESOutputMat * color;
      return clamp(color, 0.0, 1.0);
    }
    vec3 agxContrast(vec3 x) { vec3 x2 = x * x; vec3 x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
    vec3 AgX(vec3 color) {
      const mat3 AgXInsetMatrix = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
      const mat3 AgXOutsetMatrix = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
      const float AgxMinEv = -12.47393; const float AgxMaxEv = 4.026069;
      color *= toneMappingExposure;
      color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
      color = AgXInsetMatrix * color;
      color = max(color, 1e-10); color = log2(color);
      color = (color - AgxMinEv) / (AgxMaxEv - AgxMinEv);
      color = clamp(color, 0.0, 1.0);
      color = agxContrast(color);
      color = AgXOutsetMatrix * color;
      color = pow(max(vec3(0.0), color), vec3(2.2));
      color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
      return clamp(color, 0.0, 1.0);
    }
    vec3 Neutral(vec3 color) {
      const float StartCompression = 0.8 - 0.04; const float Desaturation = 0.15;
      color *= toneMappingExposure;
      float x = min(color.r, min(color.g, color.b));
      float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
      color -= offset;
      float peak = max(color.r, max(color.g, color.b));
      if (peak < StartCompression) return color;
      float d = 1. - StartCompression;
      float newPeak = 1. - d * d / (peak + d - StartCompression);
      color *= newPeak / peak;
      float g = 1. - 1. / (Desaturation * (peak - newPeak) + 1.);
      return mix(color, vec3(newPeak), g);
    }
    vec3 toSRGB(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, pow(c, vec3(1.0 / 2.4)) * 1.055 - 0.055, step(0.0031308, c)); }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    float vnoise2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }

    void main() {
      vec2 uv = vUv;
      // pixel art (retrô)
      if (pixelate > 0.5) { vec2 px = pixelate / resolution; uv = (floor(uv / px) + 0.5) * px; }
      // embriaguez: o mundo balança devagar e "respira"
      if (drunk > 0.0) {
        uv += vec2(sin(time * 0.9 + uv.y * 4.0), cos(time * 0.7 + uv.x * 3.0)) * 0.012 * drunk;
        uv = (uv - 0.5) * (1.0 - 0.025 * drunk * (0.5 + 0.5 * sin(time * 0.6))) + 0.5;
      }
      // debaixo d'água: ondulação
      if (underwater > 0.0) uv += vec2(sin(uv.y * 22.0 + time * 2.1), cos(uv.x * 18.0 + time * 1.7)) * 0.0045 * underwater;
      if (distortion > 0.0) {
        uv.x += sin(uv.y * 38.0 + time * 3.1) * 0.0035 * distortion + sin(uv.y * 7.0 - time * 1.3) * 0.004 * distortion;
        uv.y += cos(uv.x * 29.0 + time * 2.3) * 0.0025 * distortion;
        if (hash(vec2(floor(time * 12.0), floor(uv.y * 40.0))) > 0.985) uv.x += 0.02 * distortion;
      }
      vec3 col;
      if (aberration > 0.0) {
        vec2 dir = (uv - 0.5) * 0.008 * aberration;
        col = vec3(texture2D(tDiffuse, uv + dir).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - dir).b);
      } else col = texture2D(tDiffuse, uv).rgb;
      // visão dupla (embriaguez)
      if (drunk > 0.0) {
        vec2 o = vec2(cos(time * 0.8), sin(time * 1.1)) * (0.006 + 0.012 * drunk);
        col = mix(col, texture2D(tDiffuse, uv + o).rgb, 0.45 * drunk);
      }

      if (toneMapper == 0) col = ACESFilmic(col);
      else if (toneMapper == 1) col = AgX(col);
      else col = Neutral(col);
      col = toSRGB(col);

      // ajustes em espaço de exibição
      col *= vec3(1.0 + temperature * 0.12, 1.0 + tint * 0.08, 1.0 - temperature * 0.12);
      col = (col - 0.5) * contrast + 0.5 + brightness;
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, saturation);
      col *= mix(shadowsTint, highlightsTint, smoothstep(0.0, 1.0, lum));
      if (noir > 0.0) {
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 bw = useColorize > 0.5 ? l * colorize : vec3(l);
        col = mix(col, bw, noir);
      }
      if (sepia > 0.0) {
        vec3 s = vec3(dot(col, vec3(0.393, 0.769, 0.189)), dot(col, vec3(0.349, 0.686, 0.168)), dot(col, vec3(0.272, 0.534, 0.131)));
        col = mix(col, s, sepia);
      }
      // debaixo d'água: azul-esverdeado, contraste baixo e luz ondulando (cáusticas)
      if (underwater > 0.0) {
        float cau = vnoise2(uv * vec2(9.0, 6.0) + vec2(time * 0.35, time * 0.21)) * vnoise2(uv * vec2(7.0, 11.0) - vec2(time * 0.27, 0.0));
        vec3 uw = col * vec3(0.38, 0.78, 0.88) + vec3(0.0, 0.045, 0.07) + vec3(0.25, 0.4, 0.4) * pow(cau, 3.0) * 0.6;
        col = mix(col, uw, underwater * 0.9);
      }
      if (posterize > 1.0) col = floor(col * posterize + 0.5) / posterize;
      // HQ: retícula de pontos nas sombras
      if (halftone > 0.0) {
        float hl = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec2 hp = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / 5.0;
        float hd = length(fract(hp) - 0.5);
        float ink = smoothstep(0.02, -0.02, hd - (1.0 - hl) * 0.55) * (1.0 - smoothstep(0.35, 0.6, hl));
        col *= 1.0 - ink * 0.35 * halftone;
      }
      // Ghibli: papel de aquarela (fibras suaves e bordas de tinta)
      if (paper > 0.0) {
        float pn = vnoise2(gl_FragCoord.xy * 0.33) * 0.6 + vnoise2(gl_FragCoord.xy * 0.07) * 0.4;
        col *= 1.0 + (pn - 0.5) * 0.06 * paper;
        col = mix(col, col * col * 1.6 + col * 0.2, 0.06 * paper);
      }
      // visão noturna: fósforo verde, ruído, linhas e máscara do óculos
      if (nv > 0.0) {
        float l = pow(clamp(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0), 0.75);
        vec3 g = vec3(0.14, 1.0, 0.3) * l * 1.15 + vec3(0.008, 0.035, 0.012);
        g += (hash(uv * resolution + fract(time * 7.3) * 91.0) - 0.5) * nvNoise * 0.45;
        g *= 0.92 + 0.08 * sin(uv.y * resolution.y * 1.6);
        float nd = length((vUv - 0.5) * vec2(resolution.x / max(resolution.y, 1.0), 1.0));
        g *= smoothstep(0.66, 0.5, nd);
        col = mix(col, max(g, vec3(0.0)), nv);
      }
      if (scanlines > 0.0) col *= 1.0 - scanlines * 0.35 * (0.5 + 0.5 * sin(uv.y * resolution.y * 1.4));
      if (scratches > 0.0) {
        float sx = hash(vec2(floor(time * 18.0), 1.0));
        float line = smoothstep(0.0015, 0.0, abs(uv.x - sx)) * step(0.6, hash(vec2(floor(time * 18.0), 2.0)));
        col += line * 0.35 * scratches;
        float dust = step(0.9993, hash(floor(uv * resolution / 3.0) + floor(time * 18.0)));
        col = mix(col, vec3(0.05), dust * scratches);
      }
      if (flicker > 0.0) col *= 1.0 - flicker * 0.08 * hash(vec2(floor(time * 20.0), 3.0));
      if (vignette > 0.0) {
        // acima de 1 a vinheta fecha (raio menor, borda mais preta); no terror ela "respira" e puxa para o vermelho
        float vx = max(vignette - 1.0, 0.0);
        float vd = length(vUv - 0.5) * 1.25 + horror * 0.025 * sin(time * 1.3) * (0.6 + 0.4 * sin(time * 0.37));
        float vk = smoothstep(0.85 - 0.2 * vx, 0.15 - 0.05 * vx, vd);
        vk = pow(vk, 1.0 + vx * 0.8);
        col = mix(col, col * vec3(0.55, 0.12, 0.1), horror * (1.0 - vk) * 0.45);
        col *= mix(1.0, vk, clamp(vignette, 0.0, 1.0));
      }
      if (letterbox > 0.0 && abs(vUv.y - 0.5) > 0.5 - letterbox) col = vec3(0.0);
      if (grain > 0.0) col += (hash(uv * resolution + fract(time) * 100.0) - 0.5) * grain;
      // impact frame: alto contraste em duas cores (estilo anime)
      if (impact > 0.0) {
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 frame = mix(vec3(0.02), impactColor, step(0.42, l));
        frame = mix(frame, vec3(1.0) - frame, step(0.5, fract(time * 30.0)) * 0.0);
        col = mix(col, frame, impact);
      }
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};
