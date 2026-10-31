// V5 (47) — fogo na vegetação: uniforms e GLSL compartilhados pelo chão (terreno), pela grama e pelas árvores.
//  - BURN_U.uBurnMap: textura RGBA8 da grade do incêndio (mods/wildfire.js): R = carvão (0..1), G = brasa/fogo
//    agora (0..1), B = cinza. Cobre a área uBurnArea = (minX, minZ, 1/tamanho, ligado).
//  - BURN_U.uFireTime: segundos do relógio do SERVIDOR desde FIRE_EPOCH — árvores/arbustos calculam no shader o
//    quanto já queimaram (início e duração vão por instância), sem atualizar nada por quadro na CPU.
// Desligado (uBurnArea.w = 0) nada muda na imagem; ligar/desligar é só uniform (sem recompilar).
import * as THREE from 'three';

/** Origem do relógio do fogo (ms do servidor ≈ momento em que a página abriu). */
export const FIRE_EPOCH = Date.now();

const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
blank.needsUpdate = true;

export const BURN_U = {
  uBurnMap: { value: blank },
  uBurnArea: { value: new THREE.Vector4(0, 0, 1, 0) },
  uFireTime: { value: 0 },
};

/** Segundos (relógio do fogo) de um instante em ms do servidor. */
export const fireSeconds = ms => (ms - FIRE_EPOCH) / 1000;

/** GLSL: carvão/brasa num ponto do mundo (xz). Inclua uma vez por estágio de shader. */
export const BURN_GLSL = /* glsl */`
uniform sampler2D uBurnMap; uniform vec4 uBurnArea; uniform float uFireTime;
float vttBH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float vttBN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vttBH(i), vttBH(i + vec2(1.0, 0.0)), f.x), mix(vttBH(i + vec2(0.0, 1.0)), vttBH(i + vec2(1.0, 1.0)), f.x), f.y);
}
// (carvão, fogo/brasa, cinza) no ponto; borda irregular (a grade de 1 m não aparece)
vec3 vttBurnAt(vec2 p) {
  if (uBurnArea.w < 0.5) return vec3(0.0);
  float wn = vttBN(p * 0.55);
  vec2 q = p + (vec2(wn, fract(wn * 7.31 + 0.37)) - 0.5) * 1.4;
  vec2 uv = (q - uBurnArea.xy) * uBurnArea.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  return texture2D(uBurnMap, uv).rgb;
}
`;
