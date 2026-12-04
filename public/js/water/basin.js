// Bacia REAL da água funda (pedido 20): em vez de "um vão no nada", a água com profundidade ganha
// geometria de verdade embaixo — fundo e paredes com a profundidade escolhida (mesmo perfil de leito
// do shader e do nado: engine/water.js), uma casca de terra por fora (o "retângulo logo abaixo", visto
// de lado/por baixo), cáusticas animadas no fundo e decoração submersa por tipo de água:
//   mar → areia, rochas, corais, algas altas, estrelas-do-mar · rio → seixos, pedras, plantas que dobram
//   na correnteza · lago → pedras, plantas, troncos, vitórias-régias e juncos · pântano → lama, raízes,
//   plantas, juncos · piscina → azulejo, borda, escada, ralo e luzes.
// De cima, o chão da cena cobre a bacia (o shader da água desenha o mesmo fundo, com a mesma textura);
// de dentro d'água ou por baixo, é esta geometria que aparece (com tokens e objetos dentro).
// Desempenho: geometria estática por água (refeita só quando ela muda), decoração em InstancedMesh com
// geometria/material compartilhados, nada de luzes, nada de sombras projetadas, fora das sombras pontuais.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { waterShape, waterInfo, shoreOf, rectEdge, riverSamples, bedAtEdge, islandDist, bedLook, CAUSTICS_GLSL } from '../engine/water.js';
import { getSurfaceTextures } from '../engine/proceduralTextures.js';
import { sharedGeometry, sharedMaterial, noPointShadow } from '../engine/optimize.js';

export const GROUND_Y = 0;
const r3 = n => Math.round(n * 1000) / 1000;
const fract = x => x - Math.floor(x);
const hash2 = (x, z, k = 0) => fract(Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453);

/** Estado da câmera (preenchido por water/underwater.js): debaixo d'água? */
export const WB_STATE = { under: false };

/** V6 (item 3): buried(x, z, nível) → true se o terreno fica acima da água ali (preenchido por water/landcut.js). */
export const BASIN_HOOKS = { buried: null, version: 0 };

/** Uniforms compartilhados (tempo, cor das cáusticas, nível de referência da decoração). */
export const WB_U = {
  uWbTime: { value: 0 },
  uWbCaus: { value: new THREE.Color(0.7, 0.68, 0.6) },
  uWbLevelG: { value: 0 },
  uWbFlow: { value: new THREE.Vector2() },
};

// ------------------------------------------------------------------ materiais
const BASIN_FRAG = /* glsl */`
float wbD = uWbLevel - vWbW.y;
if (wbD > 0.0) {
  vec3 wbN = inverseTransformDirection(normal, viewMatrix);
  float wbUp = 0.3 + 0.7 * clamp(wbN.y, 0.0, 1.0);
  float wbC = wbCaustics(vWbW.xz * 0.9, uWbTime) * exp(-wbD * 0.15) * smoothstep(0.0, 0.3, wbD) * wbUp;
  totalEmissiveRadiance += diffuseColor.rgb * uWbCaus * wbC;
}
`;
const SWAY_VERT = /* glsl */`
#ifdef WB_SWAY
{
  float wbH = clamp(position.y, 0.0, 1.0);
  vec2 wbIp = vec2(0.0);
  #ifdef USE_INSTANCING
  wbIp = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
  #endif
  float wbPh = wbIp.x * 0.71 + wbIp.y * 0.93;
  float wbK = wbH * wbH;
  transformed.x += (sin(uWbTime * 1.2 + wbPh) * 0.16 + uWbFlow.x * 0.25) * wbK;
  transformed.z += (cos(uWbTime * 0.9 + wbPh * 1.3) * 0.12 + uWbFlow.y * 0.25) * wbK;
}
#endif
`;

// V5 (S): rabo dos peixes abanando (a posição/direção de cada um vem da matriz da instância, calculada na CPU)
const FISH_VERT = /* glsl */`
#ifdef WB_FISH
  transformed.z += sin(uWbTime * 9.0 + float(gl_InstanceID) * 1.7 - position.x * 7.0) * 0.07 * smoothstep(0.1, -0.45, position.x);
#endif
`;

// textura em projeção triplanar (sem esticar nas rampas e paredes): escala em metros por repetição
const TRIPLANAR_FRAG = /* glsl */`
#ifdef USE_MAP
{
  vec3 tpN = pow(abs(normalize(vWbN)), vec3(4.0));
  tpN /= max(tpN.x + tpN.y + tpN.z, 1e-4);
  vec4 tpC = texture2D(map, vWbW.zy / uWbScale) * tpN.x + texture2D(map, vWbW.xz / uWbScale) * tpN.y + texture2D(map, vWbW.xy / uWbScale) * tpN.z;
  diffuseColor *= tpC;
}
#endif
`;

/** Cáusticas (+ balanço opcional) num material Standard. levelU = { value } do nível da água (ou o global). */
function patchMaterial(mat, levelU, { sway = false, key = 'b', triplanar = 0, fish = false } = {}) {
  mat.userData.noWeather = true;
  if (sway) mat.defines = { ...(mat.defines || {}), WB_SWAY: '' };
  if (fish) mat.defines = { ...(mat.defines || {}), WB_FISH: '' };
  const scaleU = { value: triplanar || 1 };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWbTime = WB_U.uWbTime;
    sh.uniforms.uWbCaus = WB_U.uWbCaus;
    sh.uniforms.uWbFlow = WB_U.uWbFlow;
    sh.uniforms.uWbLevel = levelU || WB_U.uWbLevelG;
    sh.uniforms.uWbScale = scaleU;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWbW;\nvarying vec3 vWbN;\nuniform float uWbTime;\nuniform vec2 uWbFlow;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  vWbN = mat3(modelMatrix) * objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY_VERT + FISH_VERT)
      .replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 wbP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wbP = instanceMatrix * wbP;
  #endif
    vWbW = (modelMatrix * wbP).xyz; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWbW;\nvarying vec3 vWbN;\nuniform float uWbTime;\nuniform float uWbLevel;\nuniform float uWbScale;\nuniform vec3 uWbCaus;\n' + CAUSTICS_GLSL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + BASIN_FRAG);
    if (triplanar) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', TRIPLANAR_FRAG);
  };
  mat.customProgramCacheKey = () => 'wb-basin-3' + key + (sway ? 's' : '') + (fish ? 'f' : '') + (triplanar ? 't' : '');
  return mat;
}

function surfaceMat(texId, tint, levelU, scale, side = THREE.FrontSide) {
  const T = getSurfaceTextures(texId);
  const m = new THREE.MeshStandardMaterial({ map: T.map, normalMap: T.normalMap, roughnessMap: T.roughnessMap, roughness: 1, metalness: 0, side });
  m.normalScale.set(0.7, 0.7);
  m.color.copy(tint);
  return patchMaterial(m, levelU, { key: 't', triplanar: scale });
}

/** Textura de corte de terreno (camadas: terra escura, argila, cascalho, rocha) para a casca externa. */
let _strata = null;
function strataTexture() {
  if (_strata) return _strata;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 512;
  const g = c.getContext('2d');
  const bands = [[0, '#3b2a1c'], [0.12, '#4e3825'], [0.3, '#7a5a3a'], [0.5, '#8a7356'], [0.68, '#6b6358'], [0.85, '#575450'], [1, '#4a4844']];
  const grd = g.createLinearGradient(0, 0, 0, 512);
  for (const [t, col] of bands) grd.addColorStop(t, col);
  g.fillStyle = grd; g.fillRect(0, 0, 128, 512);
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) {
    const y = rnd() * 512, x = rnd() * 128, r = 0.6 + rnd() * (y > 250 ? 3.5 : 1.6);
    g.fillStyle = `rgba(${rnd() < 0.5 ? '20,15,10' : '170,150,120'},${0.15 + rnd() * 0.3})`;
    g.beginPath(); g.ellipse(x, y, r * 1.6, r, 0, 0, 7); g.fill();
  }
  _strata = new THREE.CanvasTexture(c);
  _strata.colorSpace = THREE.SRGBColorSpace;
  _strata.wrapS = THREE.RepeatWrapping; _strata.wrapT = THREE.ClampToEdgeWrapping;
  _strata.anisotropy = 4;
  return _strata;
}
const shellMaterial = () => sharedMaterial('wb-shell', () => {
  const m = new THREE.MeshStandardMaterial({ map: strataTexture(), roughness: 1, metalness: 0 });
  m.userData.noWeather = true;
  m.onBeforeCompile = () => { };
  m.customProgramCacheKey = () => 'wb-shell-1';
  return m;
});

// ------------------------------------------------------------------ construção de geometria
class GeoBuilder {
  constructor() { this.pos = []; this.uv = []; this.idx = []; }
  v(x, y, z, u, w) { this.pos.push(x, y, z); this.uv.push(u, w); return this.pos.length / 3 - 1; }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  build(normals = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    if (normals) g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * V5 (S): altura do CHÃO EM VOLTA da água (`groundY`; sem valor = chão padrão y 0, ou o próprio nível nas águas
 * antigas elevadas ≥ 1 m). Abaixo dele fica a bacia de terra/pedra (vista pelo chão recortado); acima dele a água
 * tem CORPO: paredes d'água transparentes (water/body.js) — dá para esticar a água para cima e ver dentro.
 */
export function groundOf(e) {
  const g = e?.groundY;
  if (g !== null && g !== undefined && g !== '' && Number.isFinite(Number(g))) return Number(g);
  const level = e?.position?.[1] ?? 0;
  return level < 1 ? GROUND_Y : level;
}
/**
 * V8 (C3): assinatura da geometria da água (posição, forma, profundidade, margem, ruído do fundo). O leito foi ESCAVADO no
 * terreno de verdade (water/carve.js grava `carved: { sig, tid }`); se o mestre mexer na água depois sem escavar de novo, a
 * assinatura deixa de bater e a água volta ao modo antigo (chão recortado + bacia virtual) — mapas antigos ficam iguais.
 */
export function carveSig(e) {
  return JSON.stringify([e?.position, e?.rotation, e?.size, e?.depth, e?.shore, e?.round, e?.coast, e?.path, e?.width, e?.waterKind, e?.clarity]);
}
/** O leito desta água foi escavado no terreno (e continua valendo)? Então o terreno real É o fundo: sem recorte nem bacia virtual. */
export function isCarved(e) {
  const c = e?.carved;
  return !!c && typeof c === 'object' && c.sig === carveSig(e) && !!e.position && !e.infinite && waterShape(e) !== 'ocean';
}
/** Profundidade (m) da água (do nível até o fundo). */
export const depthOf = e => Math.max(0, Number(e?.depth) || 0);
/** O chão em volta é recortado sob esta água (bacia real, peixes e itens visíveis de cima pela água transparente)? */
export function holeOn(e) {
  if (!e?.position || e.infinite || e.hidden || e.hole === false || waterShape(e) === 'ocean') return false;
  if (isCarved(e)) return false; // V8 (C3): leito escavado no terreno de verdade — nada a recortar
  // água antiga elevada (≥ 1 m, sem "chão em volta"): piscina de cobertura/andar — o chão lá embaixo não é dela
  const gy = e.groundY;
  if ((gy === null || gy === undefined || gy === '') && e.position[1] >= 1) return false;
  return depthOf(e) > 0.05 && e.position[1] - depthOf(e) < groundOf(e) - 0.05;
}

/**
 * Contorno da água em coordenadas LOCAIS (encolhido `inset` m para dentro): retângulo, lago orgânico (bisseção no
 * mesmo perfil do shader) ou rio (margens esquerda + direita). Lista de [x, z].
 */
export function outlineLocal(e, inset = 0, n = 96) {
  const shape = waterShape(e);
  if (shape === 'path') {
    const rs = riverSamples(e.path);
    if (!rs) return [];
    const hw = Math.max(0.1, Math.max(0.2, (e.width ?? 4) / 2) - inset);
    const pts = rs.pts.filter((p, i) => i % 2 === 0 || i === rs.pts.length - 1);
    const left = pts.map(p => [p.x - p.tz * hw, p.z + p.tx * hw]);
    const right = pts.map(p => [p.x + p.tz * hw, p.z - p.tx * hw]);
    return [...left, ...right.reverse()];
  }
  const [w, d] = e.size || [10, 10];
  const hw = w / 2, hd = d / 2;
  if (!e.round) { const a = Math.max(0.05, hw - inset), b = Math.max(0.05, hd - inset); return [[-a, -b], [a, -b], [a, b], [-a, b]]; }
  const out = [];
  for (let k = 0; k < n; k++) {
    const an = k / n * Math.PI * 2, cx = Math.cos(an) * hw, cz = Math.sin(an) * hd;
    let lo = 0, hi = 1;
    for (let s = 1; s <= 24; s++) { if (rectEdge(e, cx * s / 24, cz * s / 24) <= inset) { hi = s / 24; lo = (s - 1) / 24; break; } }
    for (let it = 0; it < 10; it++) { const m = (lo + hi) / 2; if (rectEdge(e, cx * m, cz * m) > inset) lo = m; else hi = m; }
    out.push([cx * lo, cz * lo]);
  }
  return out;
}
/** O mesmo contorno no mundo. */
export function outlineWorld(e, inset = 0, n = 96) {
  const [px, , pz] = e.position;
  const ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
  return outlineLocal(e, inset, n).map(([lx, lz]) => [px + c * lx + s * lz, pz - s * lx + c * lz]);
}

/** Contexto de uma água: local ↔ mundo, perfil do leito, limite superior (abaixo do chão em volta). */
function frameOf(e) {
  const [px, py, pz] = e.position;
  const ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
  const level = py;
  const depth = Math.max(0, Number(e.depth) || 0);
  // o fundo nunca passa acima do chão em volta (o chão — ou a parede d'água — cobre a bacia de cima)
  const ground = groundOf(e);
  const top = Math.min(level, ground - 0.02);
  const world = (lx, lz) => [px + c * lx + s * lz, pz - s * lx + c * lz];
  return { e, level, depth, top, ground, world, shore: shoreOf(e), px, pz };
}

/** Altura (y LOCAL, relativa ao nível) do fundo num ponto local, com a distância da margem dada. */
function bedLocal(F, lx, lz, edge) {
  const [wx, wz] = F.world(lx, lz);
  if (edge <= 0) return Math.min(0, F.top - F.level);
  const y = F.level - bedAtEdge(F.e, wx, wz, edge);
  return Math.min(y, F.top) - F.level;
}

/** Linhas de grade de um eixo [-h, h] com amostras densas perto das bordas (rampa da margem). */
function axisLines(h, shore, step = 1) {
  const s = Math.min(Math.max(shore, 0.05), h);
  const near = [0, 0.02, 0.1, 0.25, 0.45, 0.7, 1].map(f => f * s);
  const set = new Set();
  for (const d of near) { set.add(r3(-h + d)); set.add(r3(h - d)); }
  const n = Math.max(1, Math.ceil((2 * h - 2 * s) / step));
  for (let i = 0; i <= n; i++) set.add(r3(-h + s + (2 * h - 2 * s) * i / n));
  return [...set].filter(v => v >= -h - 1e-6 && v <= h + 1e-6).sort((a, b) => a - b);
}

/** Retângulo de paredes retas (piscina ou margem curta): fundo plano + 4 paredes viradas para dentro. */
function buildBoxInterior(F, look) {
  const [w, d] = F.e.size || [10, 10];
  const hw = w / 2, hd = d / 2;
  const floor = new GeoBuilder(), wall = new GeoBuilder();
  const bottom = -F.depth;
  const wallTop = Math.min(0, F.top - F.level); // a borda (piscina) ou o chão cobrem o resto
  const sc = look.scale;
  // fundo (subdividido para a luz/sombra variar suave)
  const nx = Math.max(1, Math.ceil(w / 2)), nz = Math.max(1, Math.ceil(d / 2));
  const base = floor.pos.length / 3;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const lx = -hw + w * i / nx, lz = -hd + d * j / nz;
    const [wx, wz] = F.world(lx, lz);
    floor.v(lx, bottom, lz, wx / sc, wz / sc);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = base + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, dd = c + 1;
    floor.quad(a, c, dd, b);
  }
  // paredes (normais para dentro)
  const walls = [
    [[-hw, -hd], [hw, -hd]], [[hw, -hd], [hw, hd]], [[hw, hd], [-hw, hd]], [[-hw, hd], [-hw, -hd]],
  ];
  let along = 0;
  for (const [[ax, az], [bx, bz]] of walls) {
    const len = Math.hypot(bx - ax, bz - az);
    const a = wall.v(ax, wallTop, az, along / sc, wallTop / sc), b = wall.v(bx, wallTop, bz, (along + len) / sc, wallTop / sc);
    const c = wall.v(bx, bottom, bz, (along + len) / sc, bottom / sc), dd = wall.v(ax, bottom, az, along / sc, bottom / sc);
    wall.quad(a, dd, c, b);
    along += len;
  }
  return { floor: floor.build(), wall: wall.build(), bottom };
}

/** Fundo em relevo (rampa de margem) sobre um retângulo: grade densa nas bordas. */
function buildRectHeightfield(F, look) {
  const [w, d] = F.e.size || [10, 10];
  const xs = axisLines(w / 2, F.shore, 1.0), zs = axisLines(d / 2, F.shore, 1.0);
  const B = new GeoBuilder();
  const sc = look.scale;
  let minY = 0;
  for (const lz of zs) for (const lx of xs) {
    const edge = rectEdge(F.e, lx, lz);
    const y = bedLocal(F, lx, lz, edge);
    minY = Math.min(minY, y);
    const [wx, wz] = F.world(lx, lz);
    B.v(lx, y, lz, wx / sc, wz / sc);
  }
  const NX = xs.length;
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const a = j * NX + i, b = a + 1, c = a + NX, dd = c + 1;
    B.quad(a, c, dd, b);
  }
  return { floor: B.build(), bottom: minY };
}

/** Lago orgânico: grade polar até a costa irregular (raio achado por bisseção no mesmo perfil). */
function lakeOutline(F, n = 96) {
  const [w, d] = F.e.size || [10, 10];
  const hw = w / 2, hd = d / 2;
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2, cx = Math.cos(a) * hw, cz = Math.sin(a) * hd;
    let lo = 0, hi = 1;
    for (let s = 1; s <= 24; s++) { if (rectEdge(F.e, cx * s / 24, cz * s / 24) <= 0) { hi = s / 24; lo = (s - 1) / 24; break; } }
    for (let it = 0; it < 10; it++) { const m = (lo + hi) / 2; if (rectEdge(F.e, cx * m, cz * m) > 0) lo = m; else hi = m; }
    out.push([cx * lo, cz * lo]);
  }
  return out;
}
function buildLakeHeightfield(F, look, outline) {
  const n = outline.length;
  const rings = [0, 0.12, 0.25, 0.38, 0.5, 0.6, 0.7, 0.78, 0.85, 0.9, 0.94, 0.97, 0.99, 1];
  const B = new GeoBuilder();
  const sc = look.scale;
  let minY = 0;
  const center = (() => { const edge = rectEdge(F.e, 0, 0); const y = bedLocal(F, 0, 0, edge); const [wx, wz] = F.world(0, 0); minY = Math.min(minY, y); return B.v(0, y, 0, wx / sc, wz / sc); })();
  for (let r = 1; r < rings.length; r++) for (let k = 0; k < n; k++) {
    const f = rings[r];
    const lx = outline[k][0] * f, lz = outline[k][1] * f;
    const edge = f >= 1 ? 0 : rectEdge(F.e, lx, lz);
    const y = bedLocal(F, lx, lz, edge);
    minY = Math.min(minY, y);
    const [wx, wz] = F.world(lx, lz);
    B.v(lx, y, lz, wx / sc, wz / sc);
  }
  const at = (r, k) => 1 + (r - 1) * n + (k % n);
  for (let k = 0; k < n; k++) B.tri(center, at(1, k + 1), at(1, k));
  for (let r = 1; r < rings.length - 1; r++) for (let k = 0; k < n; k++) B.quad(at(r, k), at(r, k + 1), at(r + 1, k + 1), at(r + 1, k));
  return { floor: B.build(), bottom: minY };
}

/** Rio: faixa ao longo do caminho (amostras densas nas margens). Devolve também as margens para a casca. */
function buildRiverHeightfield(F, look) {
  const rs = riverSamples(F.e.path);
  if (!rs) return null;
  const hw = Math.max(0.2, (F.e.width ?? 4) / 2);
  const g = Math.min(1, F.shore / hw);
  const vs = [...new Set([-1, -1 + 0.03 * g, -1 + 0.12 * g, -1 + 0.3 * g, -1 + 0.6 * g, -1 + g, -0.5, 0, 0.5, 1 - g, 1 - 0.6 * g, 1 - 0.3 * g, 1 - 0.12 * g, 1 - 0.03 * g, 1].map(r3))].sort((a, b) => a - b);
  const B = new GeoBuilder();
  const sc = look.scale;
  const S = vs.length;
  let minY = 0;
  // a cada ~1,2 m (as amostras do caminho são de 0,6 m)
  const pts = rs.pts.filter((p, i) => i % 2 === 0 || i === rs.pts.length - 1);
  for (const p of pts) {
    const nx = -p.tz, nz = p.tx;
    for (const v of vs) {
      const lx = p.x + nx * v * hw, lz = p.z + nz * v * hw;
      const edge = Math.min((1 - Math.abs(v)) * hw, p.u, rs.length - p.u);
      const y = bedLocal(F, lx, lz, edge);
      minY = Math.min(minY, y);
      const [wx, wz] = F.world(lx, lz);
      B.v(lx, y, lz, wx / sc, wz / sc);
    }
  }
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < S - 1; j++) {
    const a = i * S + j, b = a + 1, c = a + S, dd = c + 1;
    B.quad(a, b, dd, c);
  }
  const left = pts.map(p => [p.x - p.tz * hw, p.z + p.tx * hw]);
  const right = pts.map(p => [p.x + p.tz * hw, p.z - p.tx * hw]);
  return { floor: B.build(), bottom: minY, left, right };
}

/** Casca externa: paredes de terra viradas para fora + fundo virado para baixo (contorno fechado, local). */
function buildShell(F, outline, bottomLocal) {
  const B = new GeoBuilder();
  const top = Math.min(0, F.top - F.level) - 0.005;
  const bot = bottomLocal - 0.35;
  const span = Math.max(0.5, top - bot);
  const n = outline.length;
  // sentido do contorno (para as normais apontarem para fora)
  let area = 0;
  for (let i = 0; i < n; i++) { const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % n]; area += ax * bz - bx * az; }
  const ccw = area > 0;
  let along = 0;
  for (let i = 0; i < n; i++) {
    const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % n];
    const len = Math.hypot(bx - ax, bz - az);
    const a = B.v(ax, top, az, along / 4, 0), b = B.v(bx, top, bz, (along + len) / 4, 0);
    const c = B.v(bx, bot, bz, (along + len) / 4, span / 6), d = B.v(ax, bot, az, along / 4, span / 6);
    if (ccw) B.quad(a, b, c, d); else B.quad(a, d, c, b);
    along += len;
  }
  // fundo (leque a partir do centroide; virado para baixo)
  let cx = 0, cz = 0;
  for (const [x, z] of outline) { cx += x; cz += z; }
  cx /= n; cz /= n;
  const c0 = B.v(cx, bot, cz, 0, span / 6);
  const first = B.pos.length / 3;
  for (const [x, z] of outline) B.v(x, bot, z, 0, span / 6);
  for (let i = 0; i < n; i++) { const a = first + i, b = first + (i + 1) % n; if (ccw) B.tri(c0, a, b); else B.tri(c0, b, a); }
  const g = B.build(false);
  g.computeVertexNormals();
  return g;
}

/** V5 (S): barranco (virado para DENTRO) do chão em volta até a água rebaixada (nível abaixo do chão). */
function buildPitWalls(F, outline) {
  const B = new GeoBuilder();
  const top = F.ground - F.level, bot = -0.08;
  const n = outline.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % n]; area += ax * bz - bx * az; }
  const ccw = area > 0;
  let along = 0;
  for (let i = 0; i < n; i++) {
    const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % n];
    const len = Math.hypot(bx - ax, bz - az);
    const a = B.v(ax, top, az, along / 3, top / 3), b = B.v(bx, top, bz, (along + len) / 3, top / 3);
    const c = B.v(bx, bot, bz, (along + len) / 3, bot / 3), d = B.v(ax, bot, az, along / 3, bot / 3);
    if (ccw) B.quad(a, d, c, b); else B.quad(a, b, c, d);
    along += len;
  }
  return B.build();
}

// ------------------------------------------------------------------ decoração (geometrias compartilhadas)
function displaceRock(g, seed) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.78 + 0.4 * hash2(Math.round(x * 50), Math.round(z * 50) + Math.round(y * 37), seed);
    p.setXYZ(i, x * k, y * k * 0.75, z * k);
  }
  g.computeVertexNormals();
  return g;
}
const GEO = {
  rock: () => sharedGeometry('wb-rock', () => { const g = new THREE.IcosahedronGeometry(1, 1); g.deleteAttribute('uv'); return displaceRock(g, 3); }),
  coral: () => sharedGeometry('wb-coral', () => {
    const parts = [];
    const add = (r0, r1, h, x, y, z, rx, rz) => { const c = new THREE.CylinderGeometry(r1, r0, h, 5, 1); c.translate(0, h / 2, 0); c.rotateX(rx); c.rotateZ(rz); c.translate(x, y, z); parts.push(c); };
    add(0.09, 0.06, 0.45, 0, 0, 0, 0, 0);
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; add(0.055, 0.025, 0.42 + (k % 3) * 0.12, Math.cos(a) * 0.04, 0.32 + (k % 2) * 0.08, Math.sin(a) * 0.04, Math.sin(a) * 0.55, -Math.cos(a) * 0.55); }
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.5; const s = new THREE.SphereGeometry(0.045, 5, 4); s.translate(Math.cos(a) * 0.3, 0.72 + (k % 2) * 0.1, Math.sin(a) * 0.3); parts.push(s); }
    const g = mergeGeometries(parts.map(p => { p.deleteAttribute('uv'); return p; }), false);
    parts.forEach(p => p.dispose());
    g.computeVertexNormals();
    return g;
  }),
  brain: () => sharedGeometry('wb-brain', () => {
    const g = new THREE.SphereGeometry(1, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.55);
    g.deleteAttribute('uv');
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + 0.08 * Math.sin(x * 14 + Math.sin(z * 11) * 2); p.setXYZ(i, x * k, y * k * 0.7 - 0.12, z * k); }
    g.computeVertexNormals();
    return g;
  }),
  // fita alta (alga/kelp) e tufo de plantas: altura normalizada 0..1 (o balanço usa position.y)
  kelp: () => sharedGeometry('wb-kelp', () => {
    const parts = [];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.PlaneGeometry(0.16, 1, 1, 8);
      g.translate(0, 0.5, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1.2 - y * 0.5) + Math.sin(y * 7 + k) * 0.05); p.setZ(i, Math.cos(y * 5 + k * 2) * 0.04); }
      g.rotateY(k * 2.1);
      g.translate(Math.cos(k * 2.1) * 0.05, 0, Math.sin(k * 2.1) * 0.05);
      parts.push(g);
    }
    const g = mergeGeometries(parts, false); parts.forEach(p => p.dispose());
    g.computeVertexNormals();
    return g;
  }),
  weed: () => sharedGeometry('wb-weed', () => {
    const parts = [];
    for (let k = 0; k < 7; k++) {
      const g = new THREE.PlaneGeometry(0.05, 1, 1, 4);
      g.translate(0, 0.5, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y * 0.85)); }
      const a = k / 7 * Math.PI * 2;
      g.rotateZ((hash2(k, 3) - 0.5) * 0.5);
      g.rotateY(a);
      g.scale(1, 0.6 + hash2(k, 9) * 0.4, 1);
      g.translate(Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06);
      parts.push(g);
    }
    const g = mergeGeometries(parts, false); parts.forEach(p => p.dispose());
    g.computeVertexNormals();
    return g;
  }),
  star: () => sharedGeometry('wb-star', () => {
    const s = new THREE.Shape();
    for (let k = 0; k <= 10; k++) { const a = k / 10 * Math.PI * 2, r = k % 2 ? 0.38 : 1; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (k) s.lineTo(x, y); else s.moveTo(x, y); }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.06, bevelSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.deleteAttribute('uv');
    g.computeVertexNormals();
    return g;
  }),
  log: () => sharedGeometry('wb-log', () => { const g = new THREE.CylinderGeometry(0.18, 0.22, 1, 8, 1); g.rotateZ(Math.PI / 2); g.deleteAttribute('uv'); return g; }),
  root: () => sharedGeometry('wb-root', () => {
    const parts = [];
    for (let k = 0; k < 3; k++) {
      const a = k * 2.3;
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(Math.cos(a) * 0.4, 0.45, Math.sin(a) * 0.4), new THREE.Vector3(Math.cos(a + 0.6) * 0.9, 0.25, Math.sin(a + 0.6) * 0.9), new THREE.Vector3(Math.cos(a + 0.9) * 1.3, -0.05, Math.sin(a + 0.9) * 1.3)]);
      const t = new THREE.TubeGeometry(curve, 10, 0.06 - k * 0.01, 5, false);
      t.deleteAttribute('uv');
      parts.push(t);
    }
    const g = mergeGeometries(parts, false); parts.forEach(p => p.dispose());
    g.computeVertexNormals();
    return g;
  }),
  lily: () => sharedGeometry('wb-lily', () => { const g = new THREE.CircleGeometry(1, 14, 0.35, Math.PI * 2 - 0.5); g.rotateX(-Math.PI / 2); g.deleteAttribute('uv'); return g; }),
  reed: () => sharedGeometry('wb-reed', () => {
    const parts = [];
    const col = (g, c) => { const n = g.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
    for (let k = 0; k < 4; k++) {
      const a = k * 1.7, x = Math.cos(a) * 0.08, z = Math.sin(a) * 0.08, h = 0.75 + (k % 3) * 0.12;
      const st = new THREE.CylinderGeometry(0.009, 0.014, h, 4, 1); st.translate(x, h / 2, z); parts.push(col(st, [0.25, 0.4, 0.14]));
      if (k % 2 === 0) { const hd = new THREE.CylinderGeometry(0.03, 0.03, 0.16, 6, 1); hd.translate(x, h - 0.1, z); parts.push(col(hd, [0.32, 0.18, 0.08])); }
      const lf = new THREE.PlaneGeometry(0.03, h * 0.9, 1, 3); lf.translate(0, h * 0.45, 0); lf.rotateZ(0.25 * (k % 2 ? 1 : -1)); lf.rotateY(a); lf.translate(x, 0, z); parts.push(col(lf, [0.3, 0.46, 0.17]));
    }
    const g = mergeGeometries(parts, false); parts.forEach(p => p.dispose());
    g.computeVertexNormals();
    return g;
  }),
};
/** Peixe (frente em +X, comprimento 1): corpo elíptico, rabo e barbatana; cor = cor da instância × barriga clara. */
const fishGeo = () => sharedGeometry('wb-fish', () => {
  const body = new THREE.SphereGeometry(0.5, 12, 8);
  body.scale(1, 0.36, 0.2);
  body.deleteAttribute('uv');
  const tri = pts => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.computeVertexNormals(); return g; };
  const tail = tri([-0.4, 0, 0, -0.8, 0.22, 0, -0.74, 0, 0, -0.4, 0, 0, -0.74, 0, 0, -0.8, -0.2, 0]);
  const fin = tri([-0.1, 0.16, 0, 0.12, 0.17, 0, -0.18, 0.3, 0]);
  const g = mergeGeometries([body.toNonIndexed(), tail, fin], false);
  [body, tail, fin].forEach(p => p.dispose());
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = 0.5 + 0.5 * Math.max(0, Math.min(1, 0.5 - p.getY(i) * 2.6)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
});
/** Peixes por tipo de água: cores, densidade (peixes por m²) e tamanho (m). */
const FISH = {
  lake: { colors: ['#6f7f6a', '#8a8f78', '#5d6b5a', '#a08a5a', '#c9a24a'], per: 1 / 9, size: [0.2, 0.42] },
  river: { colors: ['#7a8a8a', '#8f9c90', '#6a7468', '#b0a080'], per: 1 / 11, size: [0.18, 0.38] },
  sea: { colors: ['#f2c14e', '#3fa7d6', '#ff7f50', '#e05a8a', '#7ad3c0', '#c0c8d0', '#ffd23f'], per: 1 / 6, size: [0.12, 0.5] },
  swamp: { colors: ['#4a4a30', '#5a5236', '#6b5a3a'], per: 1 / 22, size: [0.18, 0.35] },
};
const MAX_FISH = 90;

const MAT = {
  fish: () => sharedMaterial('wb-m-fish', () => patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0.28, side: THREE.DoubleSide }), null, { key: 'p', fish: true })),
  rock: () => sharedMaterial('wb-m-rock', () => patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), null, { key: 'r' })),
  coral: () => sharedMaterial('wb-m-coral', () => patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), null, { key: 'c' })),
  sway: () => sharedMaterial('wb-m-sway', () => patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }), null, { sway: true, key: 'w' })),
  wood: () => sharedMaterial('wb-m-wood', () => patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), null, { key: 'l' })),
  lily: () => sharedMaterial('wb-m-lily', () => { const m = new THREE.MeshStandardMaterial({ color: 0x3f7a2a, roughness: 0.55, side: THREE.DoubleSide }); m.userData.noWeather = true; m.onBeforeCompile = () => { }; m.customProgramCacheKey = () => 'wb-lily'; return m; }),
  reed: () => sharedMaterial('wb-m-reed', () => patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), null, { sway: true, key: 'v' })),
};

/** Receitas de decoração por tipo: spacing (m), p (chance por célula), faixa de profundidade, escala, cores. */
const DECOR = {
  sea: [
    { geo: 'rock', mat: 'rock', spacing: 3.2, p: 0.4, minBed: 0.5, scale: [0.25, 1.1], colors: ['#6d6a62', '#5d6670', '#7a7466'], deep: true },
    { geo: 'coral', mat: 'coral', spacing: 2.2, p: 0.5, minBed: 1.2, maxBed: 10, scale: [0.6, 1.6], colors: ['#e0566e', '#f08a3c', '#b45fd0', '#f2c14e', '#ff7f9e'], deep: true },
    { geo: 'brain', mat: 'coral', spacing: 3, p: 0.35, minBed: 1, maxBed: 10, scale: [0.25, 0.6], colors: ['#c98c5a', '#9e6bd1', '#d8a04a', '#6aa37a'], deep: true },
    { geo: 'kelp', mat: 'sway', spacing: 1.8, p: 0.45, minBed: 2.5, scale: [1, 1], kelp: true, colors: ['#4c6a24', '#5a7a2a', '#3e5c1e'], deep: true },
    { geo: 'star', mat: 'coral', spacing: 2.4, p: 0.25, minBed: 0.5, maxBed: 8, scale: [0.08, 0.16], flat: true, colors: ['#ff8c42', '#e04848', '#ffd166'], deep: true },
  ],
  river: [
    { geo: 'rock', mat: 'rock', spacing: 1.1, p: 0.55, minBed: 0.15, scale: [0.1, 0.32], squash: 0.6, colors: ['#8a8478', '#6f6b63', '#9a9184', '#5e5a52'], deep: true },
    { geo: 'rock', mat: 'rock', spacing: 4.5, p: 0.3, minBed: 0.5, scale: [0.35, 0.8], colors: ['#6f6b63', '#7f7a70'], deep: true },
    { geo: 'weed', mat: 'sway', spacing: 1.6, p: 0.35, minBed: 0.4, scale: [0.4, 0.9], colors: ['#3f6a2a', '#4f7a30', '#36592a'], deep: true },
  ],
  lake: [
    { geo: 'rock', mat: 'rock', spacing: 2.4, p: 0.35, minBed: 0.3, scale: [0.15, 0.5], colors: ['#6f6b63', '#5e5a52', '#7f7466'], deep: true },
    { geo: 'weed', mat: 'sway', spacing: 1.3, p: 0.45, minBed: 0.5, scale: [0.5, 1.3], colors: ['#3f6a2a', '#4a6f2c', '#2f5524'], deep: true },
    { geo: 'log', mat: 'wood', spacing: 7, p: 0.18, minBed: 1, scale: [1.6, 3.2], log: true, colors: ['#4a3826', '#3d2f22'], deep: true },
    { geo: 'lily', mat: 'lily', spacing: 1.7, p: 0.3, minEdge: 0.6, maxEdgeK: 3, scale: [0.18, 0.32], surface: true, colors: ['#3f7a2a', '#4f8a32', '#5a8f36'] },
    { geo: 'reed', mat: 'reed', spacing: 0.8, p: 0.4, maxEdgeK: 0.3, maxBed: 0.9, scale: [0.9, 1.5], reed: true, colors: ['#ffffff'] },
  ],
  swamp: [
    { geo: 'root', mat: 'wood', spacing: 2.6, p: 0.45, minBed: 0.3, scale: [0.6, 1.4], colors: ['#3b2c1e', '#2e2418'], deep: true },
    { geo: 'weed', mat: 'sway', spacing: 1.1, p: 0.6, minBed: 0.3, scale: [0.5, 1.2], colors: ['#3d4a1e', '#4a5222', '#2f3a18'], deep: true },
    { geo: 'log', mat: 'wood', spacing: 5, p: 0.3, minBed: 0.4, scale: [1.4, 3], log: true, colors: ['#33281c', '#2a2016'], deep: true },
    { geo: 'lily', mat: 'lily', spacing: 1.3, p: 0.5, minEdge: 0.3, scale: [0.18, 0.35], surface: true, colors: ['#3f6a22', '#4d7a28', '#5a7a2a'] },
    { geo: 'reed', mat: 'reed', spacing: 0.65, p: 0.55, maxEdgeK: 0.6, maxBed: 1.1, scale: [0.9, 1.7], reed: true, colors: ['#ffffff'] },
  ],
  pool: [],
};
const MAX_PER = 450;
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color(), _up = new THREE.Vector3(0, 1, 0);

/** Espalha a decoração de um tipo dentro de um retângulo do mundo (amostrando a água real). */
function scatter(e, look, bbox, seed, info = waterInfo) {
  const out = [];
  const level = e.position[1];
  const top = Math.min(level, groundOf(e) - 0.02);
  const shore = shoreOf(e);
  for (const d of DECOR[look.kind] || []) {
    const list = [];
    const [x0, z0, x1, z1] = bbox;
    const i0 = Math.floor(x0 / d.spacing), i1 = Math.ceil(x1 / d.spacing), j0 = Math.floor(z0 / d.spacing), j1 = Math.ceil(z1 / d.spacing);
    if ((i1 - i0) * (j1 - j0) > 60000) continue;
    for (let j = j0; j <= j1 && list.length < MAX_PER; j++) for (let i = i0; i <= i1 && list.length < MAX_PER; i++) {
      const h = hash2(i, j, seed + d.spacing * 13);
      if (h > d.p) continue;
      const x = (i + hash2(i, j, seed + 1)) * d.spacing, z = (j + hash2(i, j, seed + 2)) * d.spacing;
      const q = info(e, x, z);
      if (!q) continue;
      if (BASIN_HOOKS.buried?.(x, z, level)) continue; // V6 (item 3): embaixo de terra não nasce vida
      if (d.minBed && q.bed < d.minBed) continue;
      if (d.maxBed && q.bed > d.maxBed) continue;
      if (d.minEdge && q.edge < d.minEdge) continue;
      if (d.maxEdgeK && q.edge > shore * d.maxEdgeK + 0.3) continue;
      const floorY = Math.min(level - q.bed, top);
      if (d.deep && floorY > level - 0.25) continue;
      const k = hash2(i, j, seed + 3);
      const sc = d.scale[0] + (d.scale[1] - d.scale[0]) * k;
      let y = floorY, sx = sc, sy = sc, sz = sc, rx = 0, rz = 0;
      const ry = hash2(i, j, seed + 4) * Math.PI * 2;
      if (d.kelp) { sy = Math.max(0.8, Math.min(level - floorY - 0.4, 7) * (0.55 + 0.45 * k)); sx = sz = 1 + k; }
      else if (d.squash) { sy = sc * d.squash; y = floorY - sc * 0.15; }
      else if (d.log) { sx = sc; sy = sz = 0.8 + k * 0.5; y = floorY + 0.12; rz = (k - 0.5) * 0.2; }
      else if (d.flat) { y = floorY + 0.01; }
      else if (d.surface) { y = level + 0.012; sy = 1; }
      else if (d.reed) { y = Math.min(floorY, level - 0.05); sy = sc + (level - y) * 0.9; sx = sz = 1; }
      else if (d.geo === 'rock') y = floorY - sc * 0.25;
      else if (d.geo === 'brain') y = floorY;
      list.push([x, y, z, sx, sy, sz, rx, ry, rz, d.colors[Math.floor(hash2(i, j, seed + 5) * d.colors.length) % d.colors.length]]);
    }
    if (list.length) out.push({ d, list });
  }
  return out;
}

/** Monta/atualiza InstancedMeshes (um por receita) num grupo. */
function fillInstances(group, batches, cache) {
  const used = new Set();
  for (const { d, list } of batches) {
    const key = d.geo + '|' + d.mat + '|' + (d.surface ? 's' : d.deep ? 'd' : 'n') + '|' + d.spacing;
    used.add(key);
    let im = cache.get(key);
    if (!im || im.instanceMatrix.count < list.length) {
      if (im) { im.removeFromParent(); im.dispose(); }
      im = new THREE.InstancedMesh(GEO[d.geo](), MAT[d.mat](), Math.max(list.length, 16));
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = false; im.receiveShadow = true;
      im.frustumCulled = false;
      im.raycast = () => { };
      im.userData.noPick = true;
      noPointShadow(im);
      cache.set(key, im);
    }
    if (im.parent !== group) group.add(im);
    let n = 0;
    for (const [x, y, z, sx, sy, sz, rx, ry, rz, col] of list) {
      _q.setFromEuler(_e.set(rx, ry, rz));
      _m4.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
      im.setMatrixAt(n, _m4);
      im.setColorAt(n, _c.set(col));
      n++;
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
  for (const [key, im] of cache) if (!used.has(key) && im.parent === group) { im.count = 0; }
}

// ------------------------------------------------------------------ piscina: borda, escada, ralo, luzes
function buildPoolExtras(F) {
  const g = new THREE.Group();
  const [w, d] = F.e.size || [10, 10];
  const hw = w / 2, hd = d / 2, cw = 0.38, ch = 0.06;
  const coping = sharedMaterial('wb-coping', () => { const T = getSurfaceTextures('concrete'); const m = new THREE.MeshStandardMaterial({ map: T.map, normalMap: T.normalMap, roughness: 0.85, color: 0xe8e2d6 }); m.userData.surface = 'stone'; return m; });
  const topY = 0.035, botY = Math.min(0, F.top - F.level);
  const hgt = topY - botY;
  const boxes = [
    [w + cw * 2, hgt, cw, 0, -hd - cw / 2], [w + cw * 2, hgt, cw, 0, hd + cw / 2],
    [cw, hgt, d, -hw - cw / 2, 0], [cw, hgt, d, hw + cw / 2, 0],
  ];
  const parts = boxes.map(([bw, bh, bd, x, z]) => { const b = new THREE.BoxGeometry(bw, bh, bd); b.translate(x, botY + bh / 2, z); return b; });
  const cg = mergeGeometries(parts, false); parts.forEach(p => p.dispose());
  // UV em metros (textura de concreto)
  const uv = cg.attributes.uv, pos = cg.attributes.position, nrm = cg.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ny = Math.abs(nrm.getY(i)), nx = Math.abs(nrm.getX(i));
    uv.setXY(i, ny > 0.5 ? pos.getX(i) / 2 : nx > 0.5 ? pos.getZ(i) / 2 : pos.getX(i) / 2, ny > 0.5 ? pos.getZ(i) / 2 : pos.getY(i) / 2);
  }
  const cm = new THREE.Mesh(cg, coping);
  cm.castShadow = true; cm.receiveShadow = true;
  g.add(cm);
  // escada de inox numa das pontas
  const steel = sharedMaterial('wb-steel', () => new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 0.9, roughness: 0.25 }));
  const alongX = w >= d;
  const lx = alongX ? hw - 0.05 : 0.45, lz = alongX ? 0.45 : hd - 0.05;
  const rails = [];
  const depth = Math.min(F.depth, 1.6);
  for (const s of [-1, 1]) {
    const off = s * 0.27;
    const rx = alongX ? lx : lx + off, rz = alongX ? lz + off : lz;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rx + (alongX ? 0.35 : 0), 0.0, rz + (alongX ? 0 : 0.35)),
      new THREE.Vector3(rx + (alongX ? 0.32 : 0), 0.75, rz + (alongX ? 0 : 0.32)),
      new THREE.Vector3(rx, 0.82, rz),
      new THREE.Vector3(rx - (alongX ? 0.12 : 0), 0.5, rz - (alongX ? 0 : 0.12)),
      new THREE.Vector3(rx - (alongX ? 0.12 : 0), -depth, rz - (alongX ? 0 : 0.12)),
    ]);
    rails.push(new THREE.TubeGeometry(curve, 24, 0.022, 6, false));
  }
  for (let k = 1; k <= 3; k++) {
    const st = new THREE.BoxGeometry(alongX ? 0.08 : 0.56, 0.03, alongX ? 0.56 : 0.08);
    st.translate(alongX ? lx - 0.12 : lx, -k * 0.32, alongX ? lz : lz - 0.12);
    rails.push(st);
  }
  const lg = mergeGeometries(rails.map(r => { r.deleteAttribute('uv'); return r; }), false); rails.forEach(r => r.dispose());
  const ladder = new THREE.Mesh(lg, steel);
  ladder.castShadow = true;
  g.add(ladder);
  // ralo e luzes de piscina (emissivas, sem luz real)
  const drain = new THREE.Mesh(sharedGeometry('wb-drain', () => { const c = new THREE.CircleGeometry(0.16, 16); c.rotateX(-Math.PI / 2); return c; }), sharedMaterial('wb-drainm', () => new THREE.MeshStandardMaterial({ color: 0x9aa3ab, metalness: 0.8, roughness: 0.4 })));
  drain.position.set(0, -F.depth + 0.01, 0);
  g.add(drain);
  const lampMat = sharedMaterial('wb-lamp', () => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9fe8ff, emissiveIntensity: 2.2, roughness: 0.3 }));
  const lampGeo = sharedGeometry('wb-lampg', () => new THREE.CircleGeometry(0.11, 14));
  const ly = -Math.min(0.55, F.depth * 0.45);
  for (const t of [-0.33, 0.33]) {
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(lampGeo, lampMat);
      if (alongX) { m.position.set(t * w, ly, s * (hd - 0.005)); m.rotation.y = s > 0 ? Math.PI : 0; }
      else { m.position.set(s * (hw - 0.005), ly, t * d); m.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2; }
      g.add(m);
    }
  }
  g.traverse(o => { if (o.isMesh) { o.raycast = () => { }; o.userData.noPick = true; } });
  return g;
}

// ------------------------------------------------------------------ bacia de uma entidade de água
export class WaterBasin {
  constructor(view) {
    this.view = view;
    this.group = new THREE.Group();
    this.group.name = 'water-basin';
    this.group.userData.noPick = true;
    this.deep = new THREE.Group();     // decoração submersa (só aparece com a câmera dentro d'água/abaixo do chão)
    this.surface = new THREE.Group();  // vitórias-régias e juncos (visíveis de cima)
    this.group.add(this.deep, this.surface);
    this.levelU = { value: 0 };
    this.key = '';
    this.meshes = [];
    this.inst = new Map();
    this.oceanCell = null;
  }

  /** Reconstrói se a forma/profundidade/tipo mudou. */
  update(e) {
    const shape = waterShape(e);
    const depth = Math.max(0, Number(e.depth) || 0);
    const look = bedLook(e);
    const key = JSON.stringify([shape, depth, look.kind, e.floorColor, e.shore, e.size, e.path, e.width, e.round, e.coast, e.island, shape === 'ocean' ? null : e.position, shape === 'ocean' ? null : e.rotation, e.clarity, e.groundY, e.fish, e.hole, isCarved(e)]);
    this.e = e;
    this.levelU.value = e.position[1];
    this.carved = isCarved(e); // V8 (C3): o terreno escavado é o fundo — só decoração e peixes
    this.hole = holeOn(e) || this.carved;
    if (key === this.key) return;
    this.key = key;
    this._clear();
    this.look = look;
    // V5 (S): a bacia é a parte ABAIXO do chão em volta (groundOf); acima dele a água tem corpo transparente (body.js)
    const active = depth > 0.05 && e.position[1] - depth < groundOf(e) - 0.1;
    this.active = active;
    if (!active) return;
    if (this.carved) { // V8 (C3): sem fundo/paredes/casca virtuais: a malha do terreno escavado forma o leito
      this._decorate(e, look); this._buildFish(e, look);
      this._warm();
      return;
    }
    const F = frameOf(e);
    const floorMat = surfaceMat(look.tex, look.tint, this.levelU, look.scale);
    const wallMat = surfaceMat(look.wall, look.wallTint, this.levelU, look.scale);
    this.mats = [floorMat, wallMat];
    const add = (geo, mat) => {
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true; m.castShadow = false;
      m.raycast = () => { };
      m.userData.noPick = true;
      noPointShadow(m);
      this.group.add(m);
      this.meshes.push(m);
      return m;
    };
    let outline = null, bottom = -depth;
    if (shape === 'ocean') {
      this._buildSeabed(e, look, floorMat);
    } else if (shape === 'path') {
      const r = buildRiverHeightfield(F, look);
      if (r) {
        add(r.floor, floorMat);
        bottom = r.bottom;
        outline = [...r.left, ...r.right.slice().reverse()];
      }
    } else if (e.round) {
      outline = lakeOutline(F);
      const r = buildLakeHeightfield(F, look, outline);
      add(r.floor, floorMat);
      bottom = r.bottom;
    } else {
      const [w, d] = e.size || [10, 10];
      if (look.kind === 'pool' || F.shore <= 0.15) {
        const r = buildBoxInterior(F, look);
        add(r.floor, floorMat); add(r.wall, wallMat);
        bottom = r.bottom;
      } else {
        const r = buildRectHeightfield(F, look);
        add(r.floor, floorMat);
        bottom = r.bottom;
      }
      outline = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
      if (look.kind === 'pool') { this.extras = buildPoolExtras(F); this.group.add(this.extras); }
    }
    if (outline) {
      const sh = add(buildShell(F, outline, bottom), shellMaterial());
      sh.userData.shell = true;
      // V5 (S): água rebaixada (nível abaixo do chão em volta): barranco de terra/pedra do chão até a água
      if (F.level < F.ground - 0.05) add(buildPitWalls(F, outline), wallMat);
    }
    // decoração (estática; o oceano é refeito conforme a câmera anda)
    if (shape !== 'ocean') { this._decorate(e, look); this._buildFish(e, look); }
    this._warm();
  }

  /** Pré-compila (em paralelo) tudo da bacia, inclusive o que só aparece debaixo d'água. */
  _warm() {
    const ctx = this.view?.ctx;
    if (!ctx?.warmObject) return;
    clearTimeout(this._warmT);
    this._warmT = setTimeout(() => { try { ctx.warmObject(this.group)?.catch?.(() => { }); } catch { } }, 300);
  }

  _decorate(e, look) {
    // caixa do mundo que contém a água
    const F = frameOf(e);
    let pts;
    if (waterShape(e) === 'path') {
      const rs = riverSamples(e.path);
      const hw = (e.width ?? 4) / 2;
      pts = rs ? [[rs.bbox[0] - hw, rs.bbox[1] - hw], [rs.bbox[2] + hw, rs.bbox[1] - hw], [rs.bbox[2] + hw, rs.bbox[3] + hw], [rs.bbox[0] - hw, rs.bbox[3] + hw]] : [];
    } else { const [w, d] = e.size || [10, 10]; pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]; }
    if (!pts.length) return;
    const W = pts.map(([x, z]) => F.world(x, z));
    const bbox = [Math.min(...W.map(p => p[0])), Math.min(...W.map(p => p[1])), Math.max(...W.map(p => p[0])), Math.max(...W.map(p => p[1]))];
    const seed = [...String(e.id || 'w')].reduce((a, c) => a + c.charCodeAt(0), 0) % 97;
    const batches = scatter(e, look, bbox, seed);
    // a decoração é posta em coordenadas do MUNDO: o grupo dela não pode herdar a posição/rotação da água
    const deep = [], surf = [];
    for (const b of batches) (b.d.surface || b.d.reed ? surf : deep).push(b);
    this._worldGroups();
    fillInstances(this.deepW, deep, this.inst);
    fillInstances(this.surfW, surf, this.inst);
  }

  /**
   * V5 (S): cardumes nadando em círculos a meia-água (determinístico pela semente e pelo relógio das ondas: iguais
   * em todos os clientes). Uma InstancedMesh por água; a posição de cada peixe é calculada na CPU (só perto da câmera),
   * então o pré-passe de profundidade e a névoa submersa enxergam os peixes onde eles estão.
   */
  _buildFish(e, look) {
    const L = FISH[look.kind];
    const mul = e.fish === undefined || e.fish === null ? 1 : Math.max(0, Math.min(3, Number(e.fish) || 0));
    if (!L || !mul) return;
    const F = frameOf(e);
    const pts = outlineLocal(e, 0, 32).map(([x, z]) => F.world(x, z));
    if (!pts.length) return;
    const bbox = [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
    const seed = [...String(e.id || 'w')].reduce((a, c) => a + c.charCodeAt(0), 0) % 97 + 31;
    const level = e.position[1];
    const sp = 3.6;
    const list = [];
    const want = Math.min(MAX_FISH, Math.round((bbox[2] - bbox[0]) * (bbox[3] - bbox[1]) * L.per * mul * 0.6));
    for (let j = Math.floor(bbox[1] / sp); j <= Math.ceil(bbox[3] / sp) && list.length < want; j++) for (let i = Math.floor(bbox[0] / sp); i <= Math.ceil(bbox[2] / sp) && list.length < want; i++) {
      if (hash2(i, j, seed) > 0.45 * Math.min(1.5, mul)) continue;
      const cx = (i + hash2(i, j, seed + 1)) * sp, cz = (j + hash2(i, j, seed + 2)) * sp;
      const q = waterInfo(e, cx, cz);
      if (!q || q.bed < 0.9 || q.edge < 1.2) continue;
      if (BASIN_HOOKS.buried?.(cx, cz, level)) continue; // V6 (item 3): sem cardume embaixo de terra
      let r = Math.min(3.5, q.edge * 0.7, 0.8 + hash2(i, j, seed + 3) * 2.5);
      // o círculo inteiro precisa ficar na água funda
      for (let k = 0, guard = 0; k < 8 && r > 0.4 && guard < 40; k++, guard++) {
        const a = k / 8 * Math.PI * 2, w = waterInfo(e, cx + Math.cos(a) * r, cz + Math.sin(a) * r);
        if (!w || w.bed < 0.7 || BASIN_HOOKS.buried?.(cx + Math.cos(a) * r, cz + Math.sin(a) * r, level)) { r *= 0.7; k = -1; }
      }
      if (r <= 0.4) continue;
      const cy = level - Math.max(0.35, Math.min(q.bed * 0.45, q.bed - 0.3));
      const school = 1 + Math.floor(hash2(i, j, seed + 4) * 5);
      const w0 = (0.35 + hash2(i, j, seed + 5) * 0.45) / r * (hash2(i, j, seed + 6) < 0.5 ? -1 : 1);
      const ph0 = hash2(i, j, seed + 7) * Math.PI * 2;
      const col = L.colors[Math.floor(hash2(i, j, seed + 8) * L.colors.length) % L.colors.length];
      const sc = L.size[0] + (L.size[1] - L.size[0]) * hash2(i, j, seed + 9);
      for (let f = 0; f < school && list.length < want; f++) {
        list.push({ cx, cz, cy: cy + (hash2(i + f, j, seed + 10) - 0.5) * 0.35, r: r * (0.85 + hash2(i, j + f, seed + 11) * 0.3), w: w0, ph: ph0 - f * 0.32 * Math.sign(w0), s: sc * (0.85 + hash2(i + f, j + f, seed + 12) * 0.3), col });
      }
    }
    if (!list.length) return;
    this._worldGroups();
    const im = new THREE.InstancedMesh(fishGeo(), MAT.fish(), list.length);
    im.name = 'water-fish';
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = false; im.receiveShadow = true;
    im.frustumCulled = false;
    im.raycast = () => { };
    im.userData.noPick = true;
    noPointShadow(im);
    list.forEach((f, k) => im.setColorAt(k, _c.set(f.col)));
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    this.fish = { im, list, bbox, t: -1 };
    this.deepW.add(im);
    this._tickFish(null, true);
  }

  /** Move os peixes (relógio das ondas). Longe da câmera (> 90 m) ficam parados. Sem alocação por quadro. */
  _tickFish(cam, force = false) {
    const F = this.fish;
    if (!F || (!force && !this.deep.visible)) return;
    if (cam) {
      const [x0, z0, x1, z1] = F.bbox, p = cam.position;
      const dx = Math.max(x0 - p.x, 0, p.x - x1), dz = Math.max(z0 - p.z, 0, p.z - z1);
      if (dx * dx + dz * dz > 90 * 90) return;
    }
    const t = WB_U.uWbTime.value;
    if (!force && t === F.t) return;
    F.t = t;
    for (let k = 0; k < F.list.length; k++) {
      const f = F.list[k];
      const a = f.ph + t * f.w, sg = f.w < 0 ? -1 : 1;
      const ca = Math.cos(a), sa = Math.sin(a);
      _q.setFromAxisAngle(_up, Math.atan2(-ca * sg, -sa * sg));
      _m4.compose(_p.set(f.cx + ca * f.r, f.cy + Math.sin(t * 0.8 + f.ph * 3) * 0.08, f.cz + sa * f.r), _q, _s.set(f.s, f.s, f.s));
      F.im.setMatrixAt(k, _m4);
    }
    F.im.instanceMatrix.needsUpdate = true;
  }

  /** Grupos de decoração em coordenadas do mundo (anexados à cena, não à água). */
  _worldGroups() {
    if (this.deepW) return;
    this.deepW = new THREE.Group(); this.deepW.name = 'water-decor-deep';
    this.surfW = new THREE.Group(); this.surfW.name = 'water-decor-surface';
    this.deepW.userData.noPick = this.surfW.userData.noPick = true;
    this.deepW.matrixAutoUpdate = this.surfW.matrixAutoUpdate = false;
    this.deep.add(this.deepW);
    this.surface.add(this.surfW);
  }

  _buildSeabed(e, look, floorMat) {
    // leito do oceano: grade em volta da câmera com alturas calculadas na CPU (mesmo perfil do shader e do
    // nado). Geometria de verdade — o pré-passe de profundidade (material único) também a enxerga.
    const g = new THREE.PlaneGeometry(220, 220, 88, 88);
    g.rotateX(-Math.PI / 2);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 170);
    this._sbBase = Float32Array.from(g.attributes.position.array);
    this._sbIndex = g.index.array.slice(); // V6 (item 3): triângulos todos em terra saem do índice
    this._sbWet = new Uint8Array(g.attributes.position.count);
    const mesh = new THREE.Mesh(g, floorMat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.raycast = () => { };
    mesh.userData.noPick = true;
    mesh.visible = false;
    noPointShadow(mesh);
    this.seabed = mesh;
    this.meshes.push(mesh);
    this.group.add(mesh);
    this._sbCell = null;
  }

  /** Recalcula as alturas do leito do oceano para uma célula (só quando a câmera entra em outra célula). */
  _updateSeabed(cx, cz) {
    const e = this.e, g = this.seabed.geometry, pos = g.attributes.position.array, base = this._sbBase;
    const level = e.position[1], top = Math.min(level, groundOf(e) - 0.02);
    const wet = this._sbWet;
    for (let i = 0; i < pos.length; i += 3) {
      const wx = cx + base[i], wz = cz + base[i + 2];
      const q = waterInfo(e, wx, wz);
      const y = q ? Math.min(level - q.bed, top) : top - 0.05;
      pos[i + 1] = y - level;
      wet[i / 3] = q && !BASIN_HOOKS.buried?.(wx, wz, level) ? 1 : 0;
    }
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
    // V6 (item 3): o leito embaixo da ilha (terra) não é desenhado — só triângulos com algum vértice na água
    const full = this._sbIndex, idx = g.index.array;
    let m = 0;
    for (let t = 0; t < full.length; t += 3) {
      const a = full[t], b = full[t + 1], c = full[t + 2];
      if (!wet[a] && !wet[b] && !wet[c]) continue;
      idx[m++] = a; idx[m++] = b; idx[m++] = c;
    }
    g.setDrawRange(0, m);
    g.index.needsUpdate = true;
  }

  /** Por quadro: oceano segue a câmera; decoração submersa só com a câmera dentro d'água/abaixo do chão. */
  tick(dt, t, cam, under) {
    if (!this.active) return;
    // V5 (S): com o chão recortado (holeOn) o fundo é visto de cima pela água: o "mundo aquático" fica sempre visível
    this.deep.visible = !!under || this.hole || cam.position.y < GROUND_Y - 0.05;
    if (this.fish) this._tickFish(cam);
    if (this.extras) this.extras.visible = true;
    if (this.seabed) {
      const step = 10;
      const cx = Math.round(cam.position.x / step) * step, cz = Math.round(cam.position.z / step) * step;
      const par = this.group.parent;
      const px = par ? par.matrixWorld.elements[12] : 0, pz = par ? par.matrixWorld.elements[14] : 0;
      if (this.deep.visible && (cx !== this._sbX || cz !== this._sbZ || this._sbCell === null)) { this._sbX = cx; this._sbZ = cz; this._sbCell = 1; this._updateSeabed(cx, cz); }
      this.seabed.visible = this.deep.visible && this.seabed.geometry.drawRange.count !== 0;
      this.seabed.position.set(cx - px, 0, cz - pz);
      // decoração do oceano: refeita por células de 16 m em volta da câmera (determinística)
      const cell = 16, ci = Math.floor(cam.position.x / cell), cj = Math.floor(cam.position.z / cell);
      if ((ci !== this._ocI || cj !== this._ocJ || this.oceanCell === null) && this.deep.visible) {
        this._ocI = ci; this._ocJ = cj; this.oceanCell = 1;
        const R = 3;
        const bbox = [(ci - R) * cell, (cj - R) * cell, (ci + R + 1) * cell, (cj + R + 1) * cell];
        this._worldGroups();
        const before = this.inst.size;
        fillInstances(this.deepW, scatter(this.e, this.look, bbox, 11), this.inst);
        if (this.inst.size !== before) this._warm();
      }
    }
    // a decoração está no mundo: desfaz a transformação da água (posição/rotação do root)
    if (this.deepW) {
      const par = this.deep.parent;
      if (par) {
        par.updateWorldMatrix(true, false);
        const inv = this._inv || (this._inv = new THREE.Matrix4());
        inv.copy(par.matrixWorld).invert();
        this.deepW.matrix.copy(inv); this.surfW.matrix.copy(inv);
        this.deepW.matrixWorldNeedsUpdate = this.surfW.matrixWorldNeedsUpdate = true;
      }
    }
  }

  _clear() {
    for (const m of this.meshes) { m.removeFromParent(); if (!m.geometry.userData?.shared) m.geometry.dispose(); }
    this.meshes = [];
    for (const m of this.mats || []) m.dispose();
    this.mats = [];
    if (this.extras) { this.extras.removeFromParent(); this.extras.traverse(o => { if (o.isMesh && !o.geometry.userData?.shared) o.geometry.dispose(); }); this.extras = null; }
    this.seabed = null; this._sbCell = null;
    for (const im of this.inst.values()) { im.removeFromParent(); im.dispose(); }
    this.inst.clear();
    if (this.fish) { this.fish.im.removeFromParent(); this.fish.im.dispose(); this.fish = null; }
    if (this.deepW) { this.deepW.removeFromParent(); this.surfW.removeFromParent(); this.deepW = this.surfW = null; }
    this.oceanCell = null;
  }

  dispose() { this._clear(); this.group.removeFromParent(); }
}
