// V5 (S) — chão recortado sob a água funda: o terreno, o chão padrão da cena, o mapa de fundo e a grade deixam de ser
// desenhados dentro do contorno das águas com profundidade, então a BACIA REAL (fundo, paredes, plantas, peixes,
// itens que afundaram, tokens nadando) aparece pela água transparente, vista de cima e de lado.
//  - HOLE_U.tWaterHole: textura RGBA8 vista de cima (water/holes.js desenha os contornos): R = recorte, G = topo
//    (nível da água) normalizado em uWaterHoleY (y mínimo, faixa). Cobre uWaterHole = (minX, minZ, 1/tamanho, ligado).
//  - Desligado (uWaterHole.w = 0) nada muda; ligar/desligar e redesenhar o recorte é só uniform/textura (sem recompilar).
//  - Só some o que está ABAIXO do topo da água daquele ponto (+3 cm): morro/plataforma acima do nível continua.
import * as THREE from 'three';

const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
blank.needsUpdate = true;

export const HOLE_U = {
  tWaterHole: { value: blank },
  uWaterHole: { value: new THREE.Vector4(0, 0, 1, 0) },
  uWaterHoleY: { value: new THREE.Vector2(0, 1) },
};

/** Cópia na CPU do recorte (grama do terreno, consultas): preenchida por water/holes.js. */
export const HOLE_CPU = { data: null, N: 0, minX: 0, minZ: 0, invS: 1, yMin: 0, yRange: 1, version: 0 };

/** O ponto (x, z) na altura y está dentro do recorte de alguma água? (mesmo critério do shader) */
export function holeAtCPU(x, z, y = 0) {
  const H = HOLE_CPU;
  if (!H.data || !HOLE_U.uWaterHole.value.w) return false;
  const u = (x - H.minX) * H.invS, v = (z - H.minZ) * H.invS;
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return false;
  const i = ((Math.floor(v * H.N) * H.N) + Math.floor(u * H.N)) * 4;
  return H.data[i] > 127 && y < H.yMin + H.data[i + 1] / 255 * H.yRange + 0.03;
}

/**
 * V6 (item 4): onde há ÁGUA de qualquer tipo (mar com a costa da ilha, rio, lago, piscina, pântano, rasa, poça do
 * mestre — funda ou não), vista de cima: R = água, G = nível normalizado em yMin/yRange. Preenchida por
 * water/cover.js (refeita só quando uma água ou o terreno mudam). A grama/flores do terreno e a grama animada não
 * nascem onde o chão fica abaixo do nível da água.
 */
export const COVER_CPU = { data: null, N: 0, minX: 0, minZ: 0, invS: 1, yMin: 0, yRange: 1, version: 0 };

/** Há água cobrindo o chão na altura y em (x, z)? (margem: a borda da água/ondas cobre um pouco acima do nível) */
export function waterCoverAt(x, z, y = -1e9, margin = 0.06) {
  const H = COVER_CPU;
  if (!H.data) return false;
  const u = (x - H.minX) * H.invS, v = (z - H.minZ) * H.invS;
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return false;
  const i = ((Math.floor(v * H.N) * H.N) + Math.floor(u * H.N)) * 4;
  return H.data[i] > 127 && y < H.yMin + H.data[i + 1] / 255 * H.yRange + margin;
}

/** GLSL: vttWaterHole(posição do mundo) → 1 dentro do recorte (abaixo do nível), 0 fora. */
export const HOLE_GLSL = /* glsl */`
uniform sampler2D tWaterHole; uniform vec4 uWaterHole; uniform vec2 uWaterHoleY;
float vttWaterHole(vec3 w) {
  if (uWaterHole.w < 0.5) return 0.0;
  vec2 uv = (w.xz - uWaterHole.xy) * uWaterHole.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  vec4 m = texture2D(tWaterHole, uv);
  return step(0.5, m.r) * step(w.y, uWaterHoleY.x + m.g * uWaterHoleY.y + 0.03);
}
`;

/**
 * Remenda um shader de chão (onBeforeCompile) para não desenhar dentro do recorte. `worldVar` = varying com a posição
 * do mundo já existente no shader; sem ela, cria a própria (vWHw). O descarte fica no FIM do fragment (depois de toda
 * derivada/textura), antes de opaque_fragment/output_fragment.
 */
export function patchHoleShader(sh, worldVar = null) {
  Object.assign(sh.uniforms, HOLE_U);
  let wv = worldVar;
  if (!wv) {
    wv = 'vWHw';
    sh.vertexShader = 'varying vec3 vWHw;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWHw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWHw;\n' + sh.fragmentShader;
  }
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + HOLE_GLSL);
  const cut = `if (vttWaterHole(${wv}) > 0.5) discard;\n`;
  if (sh.fragmentShader.includes('#include <opaque_fragment>')) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', cut + '#include <opaque_fragment>');
  else if (sh.fragmentShader.includes('#include <output_fragment>')) sh.fragmentShader = sh.fragmentShader.replace('#include <output_fragment>', cut + '#include <output_fragment>');
  else sh.fragmentShader = sh.fragmentShader.replace(/}\s*$/, cut + '}');
}

/** Material de profundidade da SOMBRA (luz direcional) que respeita o recorte: o chão que sumiu não faz sombra na bacia. */
export function holeDepthMaterial() {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = sh => patchHoleShader(sh);
  m.customProgramCacheKey = () => 'vtt-hole-depth-1';
  return m;
}
