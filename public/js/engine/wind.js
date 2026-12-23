// Vento global + zonas de vento locais. Uma fonte só para grama, árvores, panos (bandeiras, varais,
// estandartes, tendas), partículas e outros pacotes (velas de navio):
//   app.wind.at(x, z) → { dir: [x, z] (unitário), strength (0..~3) }
//   app.wind.zones    → [{ id, x, z, radius, strength, angle, mode: 'add'|'calm', gust }]
// Vento global = scene.weather.wind ([x, z]; o comprimento é a força) + scene.weather.gust (rajadas 0..1)
// + scene.weather.windRandom (vento aleatório 0..1: manchas de rajada irregulares, força e direção variando).
// Zonas = props com primitive 'wind-zone' (params: radius, strength, angle em graus, mode, gust).
// Na GPU: uniforms compartilhados WIND_U + função GLSL `vttWindAt(vec2 xz)` (WIND_GLSL).
import * as THREE from 'three';

export const MAX_WIND_ZONES = 8;

/** Uniforms compartilhados (mesmo objeto em todos os materiais → atualiza tudo de uma vez). */
export const WIND_U = {
  uWindGlobal: { value: new THREE.Vector2(0.5, 0.2) },   // direção × força
  uWindGust: { value: 0.5 },
  uWindTime: { value: 0 },
  uWindZones: { value: Array.from({ length: MAX_WIND_ZONES }, () => new THREE.Vector4(0, 0, 1, 0)) },   // x, z, raio, força
  uWindZoneDirs: { value: Array.from({ length: MAX_WIND_ZONES }, () => new THREE.Vector4(1, 0, 0, 0)) }, // dx, dz, rajada, calmaria(1)
  uWindZoneCount: { value: 0 },
  uWindTurb: { value: 0 },   // vento aleatório 0..1 (só uniform: ligar/desligar não recompila)
};

/** GLSL: vento (direção × força) num ponto do mundo e rajada animada. Inclua uma vez por shader. */
export const WIND_GLSL = /* glsl */`
uniform vec2 uWindGlobal; uniform float uWindGust; uniform float uWindTime;
uniform vec4 uWindZones[${MAX_WIND_ZONES}]; uniform vec4 uWindZoneDirs[${MAX_WIND_ZONES}]; uniform int uWindZoneCount;
uniform float uWindTurb;
// resposta da vegetação ao vento (árvores, frutas, grama, flores, plantas): V5 — a força do slider move bem mais
#define VTT_SWAY 1.75
float vttWH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vttWN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vttWH(i), vttWH(i + vec2(1.0, 0.0)), f.x), mix(vttWH(i + vec2(0.0, 1.0)), vttWH(i + vec2(1.0, 1.0)), f.x), f.y);
}
// vento aleatório: manchas de rajada que correm a favor do vento (cada árvore/touceira pega a sua em hora diferente),
// com força e direção variando (±40°). Mesmo sem vento global sobra uma brisa irregular.
vec3 vttWindRand(vec2 p, vec3 w) {
  float L = length(w.xy);
  vec2 d = L > 1e-4 ? w.xy / L : vec2(0.7071, 0.7071);
  vec2 q = p * 0.11 - d * uWindTime * (0.5 + 0.35 * L);
  float burst = smoothstep(0.35, 0.85, vttWN(q)) * 1.7 + vttWN(q * 2.7 + 13.0) * 0.5 - 0.55;
  float ang = (vttWN(q * 0.6 + vec2(37.0, 11.0)) - 0.5) * 1.4;
  float ca = cos(ang), sa = sin(ang);
  vec2 dd = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
  float s = max(L, 0.35) * max(0.0, 1.0 + burst);
  return vec3(mix(w.xy, dd * s, uWindTurb), clamp(w.z + 0.35 * uWindTurb, 0.0, 1.0));
}
vec3 vttWindAt(vec2 p) {
  vec2 w = uWindGlobal; float gust = uWindGust;
  for (int i = 0; i < ${MAX_WIND_ZONES}; i++) {
    if (i >= uWindZoneCount) break;
    vec4 z = uWindZones[i]; vec4 d = uWindZoneDirs[i];
    float f = 1.0 - smoothstep(z.z * 0.55, z.z, distance(p, z.xy));
    if (f <= 0.0) continue;
    if (d.w > 0.5) { w *= 1.0 - f * clamp(z.w, 0.0, 1.0); gust *= 1.0 - f * 0.8; }
    else { w += d.xy * z.w * f; gust = mix(gust, d.z, f); }
  }
  vec3 r = vec3(w, gust);
  if (uWindTurb > 0.001) r = vttWindRand(p, r);
  return r;
}
// fator de rajada (0.2..1.4) que percorre o campo na direção do vento
float vttGust(vec2 p, vec2 w, float gust) {
  float L = length(w); vec2 d = L > 1e-4 ? w / L : vec2(1.0, 0.0);
  float g = sin(uWindTime * 1.3 - dot(p, d) * 0.21) * 0.5 + 0.5;
  g = g * g * (0.7 + 0.3 * sin(uWindTime * 0.37 + p.x * 0.05));
  return mix(0.85, 0.25 + 1.15 * g, clamp(gust, 0.0, 1.0));
}
`;

/**
 * V8 (V1): ondas de vento VIAJANDO pelo mundo (grama/flores). Usa vttWN de WIND_GLSL (inclua depois dele).
 * p = posição no mundo (xz), d = direção unitária do vento, ph = fase por instância (0..1).
 * Devolve x = valor da onda 0..1 (rápida + rajada lenta), y = crista (0..1) — onde o "brilho do vento" aparece.
 * sin(p·d·f1 − t·v) rápida (comprimento ~6,6 m) + rajada lenta (~33 m, com o ruído do mundo deformando a frente).
 */
export const WAVE_GLSL = /* glsl */`
vec2 vttWaves(vec2 p, vec2 d, float ph) {
  float a = dot(p, d);
  float fastW = sin(a * 0.95 - uWindTime * 2.7 + dot(p, vec2(-d.y, d.x)) * 0.35 + ph * 0.6) * 0.5 + 0.5;
  float slowW = sin(a * 0.19 - uWindTime * 0.72 + vttWN(p * 0.045) * 3.2) * 0.5 + 0.5;
  float v = slowW * 0.6 + fastW * 0.4;
  return vec2(v, smoothstep(0.6, 0.95, v) * smoothstep(0.35, 0.9, slowW));
}
`;

/**
 * V9 (4.1): vento único da vegetação. Cada entrada é [flex, ângulo máximo da ponta (rad)] para vttLean.
 * Quem usa interpola estes valores no próprio GLSL (ou passa por uniform, se o programa for comum a vários tipos).
 */
export const SWAY = {
  grass: [1.30, 1.25], tall: [1.10, 1.10], reed: [0.80, 0.90], flower: [0.36, 0.50], under: [0.20, 0.26],
  wheat: [0.95, 0.95], corn: [0.32, 0.38], cornLeaf: [0.75, 0.80], cloth: [1.30, 1.30], pot: [0.12, 0.16],
};

/** V9 (4.1): funções GLSL do balanço (inclua depois de WIND_GLSL e WAVE_GLSL). */
export const SWAY_GLSL = /* glsl */`
// inclinação da haste (rad) no plano xz: x,y do vetor = direção no mundo, módulo = ângulo da PONTA. ph = fase 0..1 da planta
vec2 vttLean(vec2 p, float ph, float flex, float mx) {
  vec3 w = vttWindAt(p); float L = length(w.xy); if (L < 1e-4) return vec2(0.0);
  vec2 d = w.xy / L; float g = vttGust(p, w.xy, w.z); vec2 wv = vttWaves(p, d, ph);
  float f = flex * L / mx;
  float me = 0.56 * mx * (1.0 - exp(-1.6 * f)), os = 0.44 * mx * (1.0 - exp(-2.0 * f));
  float k = smoothstep(0.12, 0.88, 0.8 * wv.x + 0.2 * min(g, 1.0)) * 2.0 - 1.0;
  return d * (me + os * k) + vec2(-d.y, d.x) * (os * 0.22 * sin(uWindTime * 2.1 + ph * 6.2832 + p.x * 0.7));
}
// arco de curvatura constante e comprimento preservado: deslocamento do ponto s (0..1) de uma haste de altura h
vec3 vttArc(vec2 lean, float h, float s) {
  float a = length(lean); if (a < 1e-4) return vec3(0.0);
  vec2 d = lean / a; float th = a * s, x = h * (1.0 - cos(th)) / a;
  return vec3(d.x * x, h * sin(th) / a - h * s, d.y * x);
}
// copa: deslocamento (m) no topo de uma árvore de altura H, na MESMA onda da grama
float vttCrown(vec2 p, float ph, float H, float mul) {
  vec3 w = vttWindAt(p); float L = length(w.xy) * mul; vec2 d = L > 1e-4 ? normalize(w.xy) : vec2(1.0, 0.0);
  float a = 0.15 * vttGust(p, w.xy, w.z) + 0.95 * vttWaves(p, d, ph).x + 0.08 * sin(uWindTime * 1.1 + ph * 6.2832) + 0.05 * sin(uWindTime * 2.7 + ph * 10.0);
  float c = max(0.13 * H, 1e-4); return c * (1.0 - exp(-max(a, 0.0) * L * H * 0.0665 / c));
}
`;

/** V9 (4.1): plantas soltas (props do pacote de assets) que balançam: altura de referência (m) e tipo de balanço (chave de SWAY). */
export const PLANT_SWAY = {
  bush: { h: 0.9, sway: 'under' }, flowers: { h: 0.4, sway: 'flower' }, fern: { h: 0.65, sway: 'under' }, reeds: { h: 1.4, sway: 'reed' },
  pot: { h: 0.9, sway: 'pot' },
};

const DEG = Math.PI / 180;
const _v = new THREE.Vector2();

export class WindField {
  constructor() {
    this.global = [0.5, 0.2];
    this.gust = 0.5;
    this.zones = [];
    this._t = 0;
  }

  /** Lê a cena (vento global, rajadas, vento aleatório) e as zonas (lista já resolvida). */
  setGlobal(wind, gust, random = 0) {
    const w = Array.isArray(wind) ? wind : [0.5, 0.2];
    this.global = [Number(w[0]) || 0, Number(w[1]) || 0];
    this.gust = typeof gust === 'number' ? Math.max(0, Math.min(1, gust)) : 0.5;
    this.random = Math.max(0, Math.min(1, Number(random) || 0));
    WIND_U.uWindGlobal.value.set(this.global[0], this.global[1]);
    WIND_U.uWindGust.value = this.gust;
    WIND_U.uWindTurb.value = this.random;
  }

  setZones(list) {
    this.zones = list.slice(0, MAX_WIND_ZONES);
    const n = this.zones.length;
    for (let i = 0; i < n; i++) {
      const z = this.zones[i];
      const a = (Number(z.angle) || 0) * DEG;
      WIND_U.uWindZones.value[i].set(z.x, z.z, Math.max(0.5, z.radius || 6), z.mode === 'calm' ? Math.min(1, z.strength ?? 1) : (z.strength ?? 1));
      WIND_U.uWindZoneDirs.value[i].set(Math.cos(a), Math.sin(a), z.gust ?? 0.5, z.mode === 'calm' ? 1 : 0);
    }
    WIND_U.uWindZoneCount.value = n;
  }

  tick(t) { this._t = t; WIND_U.uWindTime.value = t % 3600; }

  /** Vento no ponto (mesma conta do shader, sem a rajada animada). */
  at(x, z) {
    let wx = this.global[0], wz = this.global[1], gust = this.gust;
    for (const zn of this.zones) {
      const r = Math.max(0.5, zn.radius || 6);
      const d = Math.hypot(x - zn.x, z - zn.z);
      const t = Math.max(0, Math.min(1, (d - r * 0.55) / (r * 0.45)));
      const f = 1 - t * t * (3 - 2 * t);
      if (f <= 0) continue;
      if (zn.mode === 'calm') { const k = 1 - f * Math.min(1, zn.strength ?? 1); wx *= k; wz *= k; gust *= 1 - f * 0.8; }
      else { const a = (Number(zn.angle) || 0) * DEG; wx += Math.cos(a) * (zn.strength ?? 1) * f; wz += Math.sin(a) * (zn.strength ?? 1) * f; gust += ((zn.gust ?? 0.5) - gust) * f; }
    }
    const s = Math.hypot(wx, wz);
    _v.set(wx, wz);
    return { dir: s > 1e-5 ? [wx / s, wz / s] : [1, 0], strength: s, gust };
  }
}

/**
 * Material que balança com o vento (plantas soltas: arbusto, flores, samambaia, juncos). Cópia por material de
 * origem e tipo de planta, criada na construção do objeto (antes do pré-aquecimento) — nunca troca a variante de
 * um material já na tela. V9 (4.1): a mesma função de vento de toda a vegetação (vttLean + vttArc): a base fica
 * presa e a haste se curva sem esticar.
 */
const _sway = new WeakMap();
export function windSwayMaterial(src, kind) {
  const cfg = PLANT_SWAY[kind];
  if (!cfg || !src || src.isShaderMaterial) return src;
  let per = _sway.get(src);
  if (!per) _sway.set(src, per = new Map());
  let m = per.get(kind);
  if (m) return m;
  m = src.clone();
  m.userData = { ...src.userData, sway: kind };
  const u = { uSwayH: { value: cfg.h }, uSwayK: { value: new THREE.Vector2(...SWAY[cfg.sway]) } };   // uniforms: um programa para todos os tipos
  m.onBeforeCompile = (sh, r) => {
    THREE.Material.prototype.onBeforeCompile.call(m, sh, r); // remendos globais (chuva/neve, cel-shading)
    Object.assign(sh.uniforms, WIND_U, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSwayH; uniform vec2 uSwayK;\n' + WIND_GLSL + WAVE_GLSL + SWAY_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec3 swB = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float swH = clamp(position.y / uSwayH, 0.0, 1.6);
        // fase: sorteio por objeto + termo contínuo dentro dele (salto por vértice rasgaria as folhas)
        float swPh = vttWH(swB.xz) + dot(position.xz, vec2(0.49, 0.37));
        vec2 swLn = vttLean(swB.xz, swPh, uSwayK.x, uSwayK.y);
        mat3 swM = mat3(modelMatrix); float swS = max(dot(swM[0], swM[0]), 1e-6);
        transformed += transpose(swM) * vttArc(swLn, uSwayH * length(swM[1]), swH) / swS;
      }`);
  };
  m.customProgramCacheKey = () => THREE.Material.prototype.customProgramCacheKey.call(m) + '|sway2';
  per.set(kind, m);
  return m;
}
