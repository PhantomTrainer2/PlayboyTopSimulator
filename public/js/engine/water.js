// Água dinâmica: ondas de Gerstner no vertex shader, fresnel + reflexo do ambiente,
// brilho especular do sol, absorção de cor pela espessura, espuma por interseção de
// profundidade e cáusticas procedurais projetadas no fundo (posição reconstruída do depth).
//
// Profundidade real: com `bedDepth > 0` a água ganha um FUNDO VIRTUAL (leito) calculado no
// próprio shader — areia/pedras com cáusticas, rampa de margem (`shore`), cor escura no fundo.
// O chão padrão da cena (y ≈ groundY) é ignorado sob a água; objetos reais (terreno, props,
// tokens) continuam aparecendo através dela.
//
// Formas: 'rect' (retângulo, padrão), 'path' (rio desenhado por pontos, com correnteza que segue
// as curvas) e 'ocean' (oceano infinito que acompanha a câmera e some no horizonte, com ilha
// opcional elíptica/retangular de costa irregular).
//
// Para espuma/absorção/cáusticas, forneça a profundidade da cena OPACA renderizada SEM a água:
//   water.setSceneDepth(depthRT.depthTexture, camera, w, h)
// As funções JS (waveAt, waterInfo) espelham o shader para boias, nado e navios.
//
// V4: tipos de água (`waterKind`: lago, rio, mar, piscina, pântano) com textura de fundo própria
// (pedras de rio, areia/corais do mar, azulejo de piscina, lama do pântano), transparência por tipo e
// lago de margem orgânica (`round: true` + `coast`). A bacia REAL (paredes e fundo de verdade, vista
// por baixo/de dentro) fica em water/basin.js e segue exatamente o mesmo perfil de leito daqui.
import * as THREE from 'three';
import { getSurfaceTextures } from './proceduralTextures.js';

// ------------------------------------------------------------------ tipos de água
/**
 * Tipos de água: textura do fundo/paredes, transparência (absorb), névoa vista de dentro (fog), cor da névoa
 * e se o fundo tem relevo (noise; piscina = plano). `tint` = cor média padrão do fundo (sRGB).
 */
export const WATER_KINDS = {
  lake: { label: 'Lago', tex: 'dirt', wall: 'rock', tint: '#7d6f52', scale: 3, absorb: 0.5, fog: 0.075, fogColor: '#0e3a3a', noise: 1 },
  river: { label: 'Rio', tex: 'gravel', wall: 'rock', tint: '#857a62', scale: 1.6, absorb: 0.42, fog: 0.065, fogColor: '#123e3a', noise: 1 },
  sea: { label: 'Mar', tex: 'sand', wall: 'rock', tint: '#c9b47c', scale: 3, absorb: 0.28, fog: 0.04, fogColor: '#0a3d5c', noise: 1 },
  pool: { label: 'Piscina', tex: 'tiles', wall: 'tiles', tint: '#9fd0e0', scale: 1.2, absorb: 0.13, fog: 0.018, fogColor: '#1f7fa8', noise: 0 },
  swamp: { label: 'Pântano', tex: 'dirt', wall: 'dirt', tint: '#3d3522', scale: 3, absorb: 1.5, fog: 0.32, fogColor: '#1f2610', noise: 1 },
};
const KIND_IDX = { lake: 0, river: 1, sea: 2, pool: 3, swamp: 4 };

/** Tipo da água (campo `waterKind`, ou deduzido da forma/cores das águas antigas). */
export function waterKind(e) {
  if (e?.waterKind && WATER_KINDS[e.waterKind]) return e.waterKind;
  if (e?.infinite) return 'sea';
  if (Array.isArray(e?.path) && e.path.length >= 2) return 'river';
  if (typeof e?.shore === 'number' && e.shore <= 0.12 && (Number(e.depth) || 0) > 0) return 'pool';
  const c = new THREE.Color(e?.shallowColor || '#3bb3c3');
  if (c.b < c.g * 0.75 && c.r > c.b) return 'swamp';
  return 'lake';
}

const _texAvg = new Map();
/** Cor média (linear) da textura de uma superfície — para o fundo ficar com a cor média escolhida. */
function textureAverage(id) {
  if (_texAvg.has(id)) return _texAvg.get(id);
  let out = [0.4, 0.4, 0.4];
  try {
    const img = getSurfaceTextures(id).map.image;
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data;
    const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const s = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) { s[0] += lin(d[i]); s[1] += lin(d[i + 1]); s[2] += lin(d[i + 2]); }
    out = s.map(v => Math.max(0.03, v / (d.length / 4)));
  } catch { }
  _texAvg.set(id, out);
  return out;
}

/** Aparência do fundo: { kind, tex, wall, scale, tint:Color (linear, já dividida pela média da textura), absorb, fog, fogColor, noise }. */
export function bedLook(e) {
  const kind = waterKind(e);
  const K = WATER_KINDS[kind];
  const base = new THREE.Color(e?.floorColor || K.tint); // sRGB → linear
  const avg = textureAverage(K.tex);
  const tint = new THREE.Color(base.r / avg[0], base.g / avg[1], base.b / avg[2]);
  const wavg = textureAverage(K.wall);
  const wallTint = new THREE.Color(base.r / wavg[0], base.g / wavg[1], base.b / wavg[2]);
  return { kind, idx: KIND_IDX[kind], ...K, tint, wallTint, absorb: typeof e?.clarity === 'number' ? K.absorb * Math.max(0.05, 2 - e.clarity * 2) : K.absorb };
}

// ------------------------------------------------------------------ ondas (iguais no shader e no JS)
/** [dirX, dirZ, comprimento, amplitude relativa, Q (inclinação)] */
export const WAVES = [
  [1.0, 0.3, 6.0, 1.0, 0.5],
  [-0.6, 1.0, 3.1, 0.6, 0.5],
  [0.3, -1.0, 1.7, 0.35, 0.5],
  [-1.0, -0.5, 0.9, 0.2, 0.4],
];
const WAVE_N = WAVES.map(([dx, dz, L, A, Q]) => { const l = Math.hypot(dx, dz); const k = 2 * Math.PI / L; return { dx: dx / l, dz: dz / l, k, c: Math.sqrt(9.8 / k), A, Q }; });

let _clock = () => performance.now() / 1000;
/** Relógio das ondas (segundos). O mod de água usa o relógio do servidor: ondas iguais em todos os clientes. */
export function setWaterClock(fn) { if (typeof fn === 'function') _clock = fn; }
/** Tempo atual das ondas (o mesmo que vai para o shader). */
export function waterTime() { return _clock() % 3600; }

/**
 * Altura da onda (deslocamento vertical) e normal num ponto — espelho do vertex shader.
 * @returns {{ y:number, nx:number, ny:number, nz:number }}
 */
export function waveAt(x, z, t, height = 0.08, speed = 1, out = {}) {
  let y = 0, nx = 0, ny = 1, nz = 0;
  if (height > 1e-5) {
    const tt = t * speed;
    for (const w of WAVE_N) {
      const f = w.k * (w.dx * x + w.dz * z - w.c * tt);
      const a = height * w.A, wa = w.k * a, cf = Math.cos(f), sf = Math.sin(f);
      y += a * sf;
      nx -= w.dx * wa * cf; nz -= w.dz * wa * cf; ny -= w.Q * wa * sf;
    }
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  out.y = y; out.nx = nx / l; out.ny = ny / l; out.nz = nz / l;
  return out;
}

// ------------------------------------------------------------------ ruído espelhado (GLSL ↔ JS)
const fract = x => x - Math.floor(x);
function hash12(px, py) {
  let x = fract(px * 0.1031), y = fract(py * 0.1031), z = fract(px * 0.1031);
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d; y += d; z += d;
  return fract((x + y) * z);
}
function vnoise(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash12(ix, iy), b = hash12(ix + 1, iy), c = hash12(ix, iy + 1), d = hash12(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const coastNoise = (x, z) => 0.65 * vnoise(x * 0.035, z * 0.035) + 0.35 * vnoise(x * 0.11 + 7.3, z * 0.11 + 7.3);

// ------------------------------------------------------------------ rios (caminho suavizado)
const _riverCache = new Map();
/** Amostras do caminho do rio (Catmull-Rom): { pts:[{x,z,u,tx,tz}], length, bbox } em coordenadas LOCAIS. */
export function riverSamples(path, step = 0.6) {
  if (!Array.isArray(path) || path.length < 2) return null;
  const key = JSON.stringify(path) + '|' + step;
  const hit = _riverCache.get(key);
  if (hit) return hit;
  const P = path.map(p => [Number(p[0]) || 0, Number(p[1]) || 0]);
  const raw = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      raw.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  raw.push(P[P.length - 1]);
  const pts = [];
  let u = 0, minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < raw.length; i++) {
    if (i > 0) u += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]);
    const a = raw[Math.max(0, i - 1)], b = raw[Math.min(raw.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1];
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    pts.push({ x: raw[i][0], z: raw[i][1], u, tx, tz });
    minX = Math.min(minX, raw[i][0]); maxX = Math.max(maxX, raw[i][0]); minZ = Math.min(minZ, raw[i][1]); maxZ = Math.max(maxZ, raw[i][1]);
  }
  const res = { pts, length: u, bbox: [minX, minZ, maxX, maxZ] };
  if (_riverCache.size > 64) _riverCache.clear();
  _riverCache.set(key, res);
  return res;
}

/** Ponto mais próximo do eixo do rio: { dist, u, tx, tz } (local). */
function riverClosest(rs, x, z) {
  let best = null, bd = Infinity;
  const P = rs.pts;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
    const cx = a.x + dx * t, cz = a.z + dz * t;
    const d = (x - cx) ** 2 + (z - cz) ** 2;
    if (d < bd) { bd = d; best = { i, t }; }
  }
  if (!best) return null;
  const a = P[best.i], b = P[best.i + 1];
  const tx = a.tx + (b.tx - a.tx) * best.t, tz = a.tz + (b.tz - a.tz) * best.t;
  const l = Math.hypot(tx, tz) || 1;
  return { dist: Math.sqrt(bd), u: a.u + (b.u - a.u) * best.t, tx: tx / l, tz: tz / l };
}

/** Geometria do rio: faixa ao longo do caminho com atributos aRiver (u, v∈[-1,1]) e aFlowDir. */
export function riverGeometry(path, width = 4) {
  const rs = riverSamples(path);
  const g = new THREE.BufferGeometry();
  if (!rs) return g;
  const hw = Math.max(0.2, width / 2);
  const S = Math.max(4, Math.ceil(width / 0.75));
  const N = rs.pts.length;
  const pos = new Float32Array(N * (S + 1) * 3), riv = new Float32Array(N * (S + 1) * 2), fl = new Float32Array(N * (S + 1) * 2);
  let k = 0;
  for (const p of rs.pts) {
    const nx = -p.tz, nz = p.tx;
    for (let j = 0; j <= S; j++) {
      const v = -1 + 2 * j / S;
      pos[k * 3] = p.x + nx * v * hw; pos[k * 3 + 1] = 0; pos[k * 3 + 2] = p.z + nz * v * hw;
      riv[k * 2] = p.u; riv[k * 2 + 1] = v;
      fl[k * 2] = p.tx; fl[k * 2 + 1] = p.tz;
      k++;
    }
  }
  const idx = [];
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < S; j++) {
    const a = i * (S + 1) + j, b = a + 1, c = a + S + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRiver', new THREE.BufferAttribute(riv, 2));
  g.setAttribute('aFlowDir', new THREE.BufferAttribute(fl, 2));
  g.setIndex(idx);
  // normal para cima (o shader calcula a própria; evita avisos de atributos)
  const nrm = new Float32Array(N * (S + 1) * 3);
  for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.computeBoundingSphere();
  g.userData.river = { length: rs.length, halfWidth: hw };
  return g;
}

// ------------------------------------------------------------------ consulta (JS) de uma entidade de água
/** Forma da entidade: 'ocean' | 'path' | 'rect'. */
export function waterShape(e) {
  if (e?.infinite) return 'ocean';
  if (Array.isArray(e?.path) && e.path.length >= 2) return 'path';
  return 'rect';
}

/** Largura da rampa de margem (m) — padrão proporcional ao tamanho. */
export function shoreOf(e) {
  if (typeof e.shore === 'number') return Math.max(0.02, e.shore);
  const s = waterShape(e);
  if (s === 'ocean') return Math.max(2, e.island?.beach ?? 10);
  if (s === 'path') return Math.max(0.3, (e.width ?? 4) * 0.35);
  if (e.waterKind === 'pool') return 0.05;
  const [w, d] = e.size || [10, 10];
  return Math.max(0.3, Math.min(4, Math.min(w, d) * 0.22));
}

/** Lago de margem orgânica (retângulo com `round`): raio efetivo e irregularidade. */
function roundOf(e) { return e?.round ? Math.max(0, Math.min(1, e.coast ?? 0.45)) : -1; }

/**
 * Distância (m) até a margem em coordenadas LOCAIS de um retângulo/lago (> 0 dentro). Espelho do shader.
 * Lago orgânico: elipse inscrita (encolhida para a costa irregular caber no retângulo) + ruído local.
 */
export function rectEdge(e, lx, lz) {
  const [w, d] = e.size || [10, 10];
  const hw = w / 2, hd = d / 2;
  const coast = roundOf(e);
  if (coast < 0) return Math.min(hw - Math.abs(lx), hd - Math.abs(lz));
  const k = 1 - 0.22 * coast;
  const ax = Math.max(0.1, hw * k), az = Math.max(0.1, hd * k), r = Math.min(ax, az);
  const sd = (1 - Math.hypot(lx / ax, lz / az)) * r;
  const nx = lx / r, nz = lz / r;
  const cn = 0.65 * vnoise(nx * 1.6 + 3.1, nz * 1.6 + 1.7) + 0.35 * vnoise(nx * 4.1 + 7.3, nz * 4.1 + 2.9);
  return Math.min(sd + (cn - 0.5) * coast * r * 0.42, hw - Math.abs(lx), hd - Math.abs(lz));
}

/** Forma da ilha → índice do shader (0 sem ilha · 1 elipse · 2 retângulo · 3 orgânica). */
const islandShapeIdx = isl => isl?.shape === 'organic' ? 3 : isl?.shape === 'rect' ? 2 : isl?.shape === 'ellipse' ? 1 : 0;

/**
 * V5 (S): ilha ORGÂNICA — "ovo" com meias-larguras diferentes de cada lado (size = lado +, sizeNeg = lado −, em m)
 * e costa com baías e cabos grandes (ruído pelo ângulo, só para FORA: nunca entra no que foi construído).
 * Devolve a distância (m, aproximada) até a costa (> 0 no mar). Espelho do shader (shoreDist, forma 3).
 */
function organicDist(isl, lx, lz) {
  const [hw, hd] = (isl.size || [60, 60]).map(v => Math.max(1, v / 2));
  const [nw, nd] = (isl.sizeNeg || isl.size || [60, 60]).map(v => Math.max(1, v / 2));
  const ax = lx >= 0 ? hw : nw, az = lz >= 0 ? hd : nd;
  const qx = lx / ax, qz = lz / az, rr = Math.hypot(qx, qz);
  const dx = qx / Math.max(rr, 1e-4), dz = qz / Math.max(rr, 1e-4);
  const sd0 = Number(isl.seed) || 0, amp = Math.max(0, Math.min(1.5, isl.amp ?? 0.3));
  const n = 0.55 * vnoise(dx * 1.7 + sd0, dz * 1.7 + sd0 * 0.37) + 0.3 * vnoise(dx * 3.9 + sd0 * 1.3 + 5.1, dz * 3.9 + 2.2) + 0.15 * vnoise(dx * 8.3 + 2.3, dz * 8.3 + sd0 * 0.7);
  return (rr - (1 + amp * n)) * Math.min(ax, az);
}

/** Distância (m) até a costa da ilha: > 0 no mar, < 0 em terra (espelho do shader). */
export function islandDist(e, x, z) {
  const isl = e.island;
  const shape = islandShapeIdx(isl);
  if (!shape) return 1e4;
  const [hw, hd] = (isl.size || [60, 60]).map(v => Math.max(1, v / 2));
  const ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
  const dx = x - e.position[0], dz = z - e.position[2];
  const lx = c * dx - s * dz, lz = s * dx + c * dz;
  const r = Math.min(hw, hd);
  let sd;
  if (shape === 3) return organicDist(isl, lx, lz) + (coastNoise(x, z) - 0.5) * (isl.coast ?? 0.5) * Math.min(r, 30) * 0.3;
  if (shape === 1) sd = (Math.hypot(lx / hw, lz / hd) - 1) * r;
  else {
    const qx = Math.abs(lx) - hw, qz = Math.abs(lz) - hd;
    sd = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
  }
  return sd + (coastNoise(x, z) - 0.5) * (isl.coast ?? 0.5) * r * 0.6;
}

/** Profundidade do leito virtual (m abaixo do nível) para uma distância da margem. */
function bedProfile(e, x, z, edge) {
  const depth = Number(e.depth) || 0;
  if (depth <= 0) return 0;
  const noise = WATER_KINDS[waterKind(e)].noise ? (0.88 + vnoise(x * 0.21, z * 0.21) * 0.25) : 1;
  return depth * smooth(0, shoreOf(e), edge) * noise;
}
/** Profundidade do leito (m abaixo do nível) num ponto do mundo com a distância da margem já conhecida. */
export function bedAtEdge(e, x, z, edge) { return bedProfile(e, x, z, edge); }

/** Velocidade da correnteza num retângulo/oceano (m/s, mundo). */
export function waterFlow(e) {
  const sp = Number(e.flowSpeed) || 0;
  if (!sp) return [0, 0];
  const a = (Number(e.flowAngle) || 0) * Math.PI / 180, ry = e.rotation?.[1] || 0;
  const lx = Math.cos(a), lz = Math.sin(a), c = Math.cos(ry), s = Math.sin(ry);
  return [(c * lx + s * lz) * sp, (-s * lx + c * lz) * sp];
}

/**
 * Água de uma entidade num ponto (x, z) do mundo — espelho do shader.
 * @returns {null | { level:number, bed:number, edge:number, flow:[number,number], shape:string }}
 *   level = nível calmo (y); bed = profundidade do leito virtual (0 = sem leito);
 *   edge = distância até a margem (m); flow = correnteza (m/s).
 */
export function waterInfo(e, x, z) {
  if (!e?.position) return null;
  const shape = waterShape(e);
  const level = e.position[1];
  if (shape === 'ocean') {
    const edge = islandDist(e, x, z);
    if (edge <= 0) return null;
    return { level, bed: bedProfile(e, x, z, edge), edge, flow: waterFlow(e), shape };
  }
  const ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
  const dx = x - e.position[0], dz = z - e.position[2];
  const lx = c * dx - s * dz, lz = s * dx + c * dz;
  if (shape === 'path') {
    const rs = riverSamples(e.path);
    if (!rs) return null;
    const hw = Math.max(0.2, (e.width ?? 4) / 2);
    const [x0, z0, x1, z1] = rs.bbox;
    if (lx < x0 - hw || lx > x1 + hw || lz < z0 - hw || lz > z1 + hw) return null;
    const cl = riverClosest(rs, lx, lz);
    if (!cl || cl.dist > hw) return null;
    const edge = Math.min((1 - cl.dist / hw) * hw, cl.u, rs.length - cl.u);
    if (edge <= 0) return null;
    const sp = Number(e.flowSpeed) || 0;
    // tangente local → mundo
    const fx = c * cl.tx + s * cl.tz, fz = -s * cl.tx + c * cl.tz;
    return { level, bed: bedProfile(e, x, z, edge), edge, flow: [fx * sp, fz * sp], shape };
  }
  const edge = rectEdge(e, lx, lz);
  if (edge < 0) return null;
  return { level, bed: bedProfile(e, x, z, edge), edge, flow: waterFlow(e), shape };
}

// ------------------------------------------------------------------ shaders
/** Cáusticas procedurais (mesma aparência da superfície) para materiais de fora: wbCaustics(xz, t). */
export const CAUSTICS_GLSL = /* glsl */`
vec2 wbHash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float wbHash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float wbNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wbHash12(i), wbHash12(i + vec2(1.0, 0.0)), u.x), mix(wbHash12(i + vec2(0.0, 1.0)), wbHash12(i + vec2(1.0, 1.0)), u.x), u.y); }
float wbCausticLayer(vec2 x, float t) {
  vec2 n = floor(x), f = fract(x);
  float f1 = 8.0, f2 = 8.0;
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = 0.5 + 0.5 * sin(t + 6.2831 * wbHash22(n + g));
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
  }
  float e = sqrt(f2) - sqrt(f1);
  float l = 1.0 - smoothstep(0.0, 0.22, e);
  return l * l * l;
}
float wbCaustics(vec2 p, float t) {
  vec2 w = vec2(wbNoise(p * 0.8 + t * 0.12), wbNoise(p * 0.8 + 5.2 - t * 0.1)) - 0.5;
  p += w * 1.1;
  float a = wbCausticLayer(p, t * 0.9);
  float b = wbCausticLayer(p * 1.37 + 3.7, t * 1.15);
  return a * b * 2.2 + (a + b) * 0.22;
}
`;

const VERT = /* glsl */`
uniform float uTime;
uniform float uWaveHeight;
uniform float uWaveSpeed;
uniform float uWaveFade;
uniform vec2 uFadeCenter;
uniform float uLevel;
uniform float uGroundY;
uniform float uIce;        // V6 (item 6): 0 água · 1 gelo (superfície lisa, sem ondas)
#ifdef WATER_PATH
attribute vec2 aRiver;
attribute vec2 aFlowDir;
varying vec2 vRiver;
varying vec2 vFlowDir;
#endif
// centroid: com MSAA, pixels de borda não extrapolam (triângulos enormes do oceano davam Inf/NaN no horizonte)
centroid varying vec3 vWorld;
centroid varying vec3 vNormal;
centroid varying float vWave;

vec3 gerstner(vec2 xz, vec2 dir, float L, float A, float Q, float t, inout vec3 n) {
  float k = 6.2831853 / L;
  float c = sqrt(9.8 / k);
  vec2 d = normalize(dir);
  float f = k * (dot(d, xz) - c * t);
  float wa = k * A;
  float cf = cos(f), sf = sin(f);
  n.x -= d.x * wa * cf;
  n.z -= d.y * wa * cf;
  n.y -= Q * wa * sf;
  return vec3(Q * A * d.x * cf, A * sf, Q * A * d.y * cf);
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float t = uTime * uWaveSpeed;
  float h = uWaveHeight * (1.0 - uIce);
  if (uWaveFade > 0.0) h *= 1.0 - smoothstep(uWaveFade * 0.55, uWaveFade, distance(wp.xz, uFadeCenter));
  vec3 n = vec3(0.0, 1.0, 0.0);
  vec3 disp = vec3(0.0);
  if (h > 1e-5) {
    disp += gerstner(wp.xz, vec2(1.0, 0.3), 6.0, h * 1.0, 0.5, t, n);
    disp += gerstner(wp.xz, vec2(-0.6, 1.0), 3.1, h * 0.6, 0.5, t, n);
    disp += gerstner(wp.xz, vec2(0.3, -1.0), 1.7, h * 0.35, 0.5, t, n);
    disp += gerstner(wp.xz, vec2(-1.0, -0.5), 0.9, h * 0.2, 0.4, t, n);
  }
  wp.xyz += disp;
  // vale da onda nunca afunda abaixo do chão padrão (ele cobriria a água)
  if (uLevel > uGroundY + 0.005) wp.y = max(wp.y, uGroundY + 0.02);
  vWave = disp.y / max(h, 1e-4);
  vNormal = normalize(n);
  vWorld = wp.xyz;
#ifdef WATER_PATH
  vRiver = aRiver;
  vFlowDir = normalize((modelMatrix * vec4(aFlowDir.x, 0.0, aFlowDir.y, 0.0)).xz + vec2(1e-6));
#endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */`
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uFloorColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uSkyColor;
uniform vec3 uHorizonColor;
uniform float uOpacity;
uniform float uMinAlpha;
uniform float uAbsorb;
uniform float uTime;
uniform float uFoam;
uniform float uDetail;
uniform float uCaustics;
uniform float uEnvIntensity;
uniform float uFlipEnv;
uniform float uHasDepth;
uniform float uLevel;
uniform float uBed;
uniform float uShore;
uniform float uGroundY;
uniform float uEdgeFade;
uniform float uQuality;
uniform vec2 uFlow;
uniform float uFlowSpeed;
uniform vec2 uHalf;
uniform vec4 uIsland;
uniform vec4 uIsland2;
uniform vec4 uIsland3;     // V5: ilha orgânica (meias-larguras do lado −, semente, amplitude das baías)
uniform float uSeeThrough; // V5: chão recortado sob a água (bacia real visível): o leito virtual não é pintado opaco
uniform float uCamOut;     // V5: 1 = câmera fora d'água (a face de baixo vista de fora é translúcida)
uniform vec2 uFadeCenter;
uniform float uFadeStart;
uniform float uFadeEnd;
uniform mat4 uInvModel;
uniform sampler2D tDepth;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
uniform vec2 uResolution;
uniform vec2 uRound;       // lago orgânico: x = ligado, y = irregularidade da costa
uniform float uBedNoise;   // 0 = fundo plano (piscina)
uniform sampler2D tBed;    // textura do fundo (por tipo)
uniform sampler2D tBedWall;
uniform vec3 uBedTint;
uniform vec3 uWallTint;
uniform float uBedScale;
uniform float uBedKind;    // 0 lago · 1 rio · 2 mar · 3 piscina · 4 pântano
uniform float uIce;        // V6 (item 6): gelo (0..1, transição suave por uniform — o shader é sempre o mesmo)
uniform float uIceSnow;    // V6: neve por cima do gelo (0..1)

#if defined(ENVMAP_TYPE_CUBE_UV)
  uniform sampler2D envMap;
  #include <cube_uv_reflection_fragment>
#elif defined(ENVMAP_TYPE_CUBE)
  uniform samplerCube envMap;
#elif defined(ENVMAP_TYPE_EQUIREC)
  uniform sampler2D envMap;
#endif

// centroid: com MSAA, pixels de borda não extrapolam (triângulos enormes do oceano davam Inf/NaN no horizonte)
centroid varying vec3 vWorld;
centroid varying vec3 vNormal;
centroid varying float vWave;
#ifdef WATER_PATH
varying vec2 vRiver;
varying vec2 vFlowDir;
#endif

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
float detailH(vec2 p, float t) {
  return (vnoise(p * 2.5 + vec2(t * 0.3, t * 0.2)) + 0.5 * vnoise(p * 4.3 - vec2(t * 0.25, -t * 0.35))) * 0.08;
}
float causticLayer(vec2 x, float t) {
  vec2 n = floor(x), f = fract(x);
  float f1 = 8.0, f2 = 8.0;
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = hash22(n + g);
    o = 0.5 + 0.5 * sin(t + 6.2831 * o);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
  }
  float e = sqrt(f2) - sqrt(f1);
  float l = 1.0 - smoothstep(0.0, 0.22, e);
  return l * l * l;
}
float caustics(vec2 p, float t) {
  vec2 w = vec2(vnoise(p * 0.8 + t * 0.12), vnoise(p * 0.8 + 5.2 - t * 0.1)) - 0.5;
  p += w * 1.1;
  float a = causticLayer(p, t * 0.9);
  float b = causticLayer(p * 1.37 + 3.7, t * 1.15);
  return a * b * 2.2 + (a + b) * 0.22;
}

vec3 envSample(vec3 dir) {
#if defined(ENVMAP_TYPE_CUBE_UV)
  return textureCubeUV(envMap, dir, 0.04).rgb;
#elif defined(ENVMAP_TYPE_CUBE)
  return textureCube(envMap, vec3(uFlipEnv * dir.x, dir.yz)).rgb;
#elif defined(ENVMAP_TYPE_EQUIREC)
  vec2 uv = vec2(atan(dir.z, dir.x) * 0.15915494 + 0.5, asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  return texture2D(envMap, uv).rgb;
#else
  return mix(uHorizonColor, uSkyColor, pow(clamp(dir.y, 0.0, 1.0), 0.5));
#endif
}

// distância até a margem (m), > 0 dentro da água
float shoreDist(vec2 xz) {
#if defined(WATER_OCEAN)
  if (uIsland2.x < 0.5) return 1e4;
  vec2 d = xz - uIsland.xy;
  vec2 l = vec2(uIsland2.z * d.x - uIsland2.w * d.y, uIsland2.w * d.x + uIsland2.z * d.y);
  float r = min(uIsland.z, uIsland.w);
  float cn = 0.65 * vnoise(xz * 0.035) + 0.35 * vnoise(xz * 0.11 + 7.3);
  if (uIsland2.x > 2.5) {
    // V5 (S): ilha orgânica ("ovo" + baías/cabos pelo ângulo) — espelho de organicDist() no JS
    vec2 oax = mix(uIsland3.xy, uIsland.zw, step(0.0, l));
    vec2 oq = l / oax;
    float orr = length(oq);
    vec2 odd = oq / max(orr, 1e-4);
    float os = uIsland3.z;
    float on = 0.55 * vnoise(odd * 1.7 + vec2(os, os * 0.37)) + 0.3 * vnoise(vec2(odd.x * 3.9 + os * 1.3 + 5.1, odd.y * 3.9 + 2.2)) + 0.15 * vnoise(vec2(odd.x * 8.3 + 2.3, odd.y * 8.3 + os * 0.7));
    return (orr - (1.0 + uIsland3.w * on)) * min(oax.x, oax.y) + (cn - 0.5) * uIsland2.y * min(r, 30.0) * 0.3;
  }
  float sd;
  if (uIsland2.x < 1.5) sd = (length(l / uIsland.zw) - 1.0) * r;
  else { vec2 q = abs(l) - uIsland.zw; sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
  return sd + (cn - 0.5) * uIsland2.y * r * 0.6;
#elif defined(WATER_PATH)
  return min((1.0 - abs(vRiver.y)) * uHalf.y, min(vRiver.x, uHalf.x - vRiver.x));
#else
  vec2 l = (uInvModel * vec4(xz.x, uLevel, xz.y, 1.0)).xz;
  vec2 q = uHalf - abs(l);
  float box = min(q.x, q.y);
  if (uRound.x < 0.5) return box;
  vec2 ax = max(uHalf * (1.0 - 0.22 * uRound.y), vec2(0.1));
  float r = min(ax.x, ax.y);
  float sd = (1.0 - length(l / ax)) * r;
  vec2 nl = l / r;
  float cn = 0.65 * vnoise(nl * 1.6 + vec2(3.1, 1.7)) + 0.35 * vnoise(nl * 4.1 + vec2(7.3, 2.9));
  return min(sd + (cn - 0.5) * uRound.y * r * 0.42, box);
#endif
}
float bedAt(vec2 xz, float edge) {
  return uBed * smoothstep(0.0, max(uShore, 0.02), edge) * mix(1.0, 0.88 + vnoise(xz * 0.21) * 0.25, uBedNoise);
}
// fundo por tipo: textura (pedras/areia/azulejo/lama) com a cor média escolhida + detalhes procedurais
vec3 floorAlbedo(vec3 p, float wall) {
  vec2 xz = p.xz;
  vec3 c = texture2D(tBed, xz / uBedScale).rgb * uBedTint;
  vec3 cw = texture2D(tBedWall, vec2(xz.x + xz.y, p.y) / uBedScale).rgb * uWallTint;
  float n = vnoise(xz * 0.35);
  if (uBedKind > 1.5 && uBedKind < 2.5) {
    // mar: manchas de coral/alga e conchas claras
    float m = smoothstep(0.66, 0.74, vnoise(xz * 0.28 + 11.0));
    vec3 coral = mix(vec3(0.75, 0.22, 0.3), vec3(0.85, 0.45, 0.15), vnoise(xz * 0.9));
    c = mix(c, coral * 0.55, m * 0.75);
    c = mix(c, vec3(0.12, 0.3, 0.12), smoothstep(0.7, 0.78, vnoise(xz * 0.21 - 5.0)) * 0.6);
  } else if (uBedKind > 2.5 && uBedKind < 3.5) {
    // piscina: faixa escura de raia no meio do comprimento e ralo
    // (sem ternário com abs(): o D3D rejeita "movc" com modificador abs e recompila mais devagar)
    vec2 al = abs((uInvModel * vec4(xz.x, uLevel, xz.y, 1.0)).xz);
    float ax = step(uHalf.y, uHalf.x);              // 1 = piscina comprida no eixo X
    float across = mix(al.x, al.y, ax);
    float along = mix(al.y, al.x, ax);
    float hlong = mix(uHalf.y, uHalf.x, ax);
    float lane = (1.0 - smoothstep(0.12, 0.16, across)) * (1.0 - smoothstep(hlong - 1.2, hlong - 1.1, along));
    c = mix(c, vec3(0.03, 0.08, 0.22), lane * 0.85);
  } else if (uBedKind > 3.5) {
    // pântano: lama com folhas podres e manchas escuras
    c *= 0.75 + 0.5 * n;
    c = mix(c, vec3(0.08, 0.07, 0.03), smoothstep(0.6, 0.7, vnoise(xz * 0.8 + 3.0)) * 0.6);
  } else {
    // lago/rio: manchas de alga
    c = mix(c, c * vec3(0.55, 0.75, 0.45), smoothstep(0.62, 0.72, n) * 0.6);
  }
  return mix(c, cw, wall);
}

void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float camDist = distance(cameraPosition, vWorld);
  float farK = smoothstep(70.0, 140.0, camDist);

  // ---- correnteza: coordenadas no sentido do fluxo
  vec2 p = vWorld.xz;
  vec2 fdir = vec2(1.0, 0.0);
  float fspeed = 0.0;
#ifdef WATER_PATH
  fdir = vFlowDir; fspeed = uFlowSpeed;
#else
  fspeed = length(uFlow);
  if (fspeed > 1e-3) fdir = uFlow / fspeed;
#endif
  vec2 fperp = vec2(-fdir.y, fdir.x);
  vec2 fuv = vec2(dot(p, fdir), dot(p, fperp));
  vec2 adv = vec2(fspeed * uTime, 0.0);

  // ---- normal de detalhe (ondulações finas que descem com a correnteza)
  vec3 N = vNormal;
  if (farK < 0.99) {
    float e = 0.05;
    vec2 q = fuv - adv;
    float h0 = detailH(q, uTime);
    float ha = detailH(q + vec2(e, 0.0), uTime);
    float hb = detailH(q + vec2(0.0, e), uTime);
    vec2 g = vec2(ha - h0, hb - h0) / e;
    vec2 gw = g.x * fdir + g.y * fperp;
    N = normalize(vNormal + vec3(-gw.x, 0.0, -gw.y) * uDetail * (1.0 + min(fspeed, 2.0) * 0.4) * (1.0 - farK));
  }

  // ---- visto de baixo (câmera submersa)
  if (!gl_FrontFacing) {
    float cu = max(dot(-N, V), 0.0);
    float snell = smoothstep(0.6, 0.72, cu);
    vec3 deepLit = uDeep * (uAmbient + uSunColor * 0.3) * 1.5;
    vec3 above = mix(uHorizonColor, uSkyColor, 0.5) * 0.9 + uSunColor * 0.1;
    vec3 ucol = mix(deepLit, above, snell * 0.8);
    float ua = mix(1.0, 0.45, snell);
    // V5 (S): câmera FORA d'água vendo a superfície por baixo (pela parede de um volume esticado acima do chão):
    // reflexo interno claro e translúcido, não a tampa escura de quem está mergulhado
    ucol = mix(ucol, mix(uShallow, uDeep, 0.3) * (uAmbient + uSunColor * 0.5) * 1.25 + uSkyColor * 0.12, uCamOut);
    ua = mix(ua, 0.5, uCamOut);
    // V6: gelo visto de baixo — teto leitoso, quase opaco
    ucol = mix(ucol, vec3(0.5, 0.64, 0.72) * (uAmbient + uSunColor * 0.3), uIce * 0.85);
    ua = mix(ua, 0.96, uIce);
    gl_FragColor = vec4(ucol, ua);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }

  float ndv = max(dot(N, V), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

  // ---- margem / leito virtual
  float edge = shoreDist(p);
#ifdef WATER_OCEAN
  if (edge < -0.4) discard;
#endif
  float bedHere = uBed > 0.0 ? bedAt(p, edge) : 0.0;

  // ---- profundidade da cena por trás da água
  float thickness = 6.0;
  float vdepth = 6.0;
  vec3 under = vWorld - vec3(0.0, 6.0, 0.0);
  float hasUnder = 0.0;
  if (uHasDepth > 0.5) {
    vec2 suv = gl_FragCoord.xy / uResolution;
    float d = texture2D(tDepth, suv).x;
    if (d < 0.99999) {
      vec4 vpos = uProjInv * vec4(suv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vpos /= vpos.w;
      under = (uCamWorld * vpos).xyz;
      thickness = max(distance(cameraPosition, under) - camDist, 0.0);
      vdepth = max(vWorld.y - under.y, 0.0);
      hasUnder = 1.0;
    }
  }

  // ---- leito virtual: raio refratado até o fundo (2 iterações por causa da rampa)
  float useVirtual = 0.0;
  float kOpaque = 0.0;
  vec3 fp = vWorld;
  float tt = 0.0;
  float wallHit = 0.0;
  vec3 flAlb = vec3(0.5);
  if (uBed > 0.0) {
    // o ponto atrás da água é o chão padrão? Compara a distância amostrada com a do raio até o plano
    // y = groundY (tolerância relativa: o pré-passe é meia resolução e impreciso em ângulos rasantes)
    vec3 vd = normalize(vWorld - cameraPosition);
    float tG = vd.y < -1e-4 ? (cameraPosition.y - uGroundY) / -vd.y : 1e9;
    float dU = distance(cameraPosition, under);
    bool groundLike = hasUnder < 0.5 || abs(dU - tG) < tG * 0.05 + 0.08;
    vec3 rd = refract(-V, N, 0.752);
    if (rd.y > -0.08) rd = normalize(vec3(rd.x, -0.08, rd.z));
#ifdef WATER_PATH
    tt = max(vWorld.y - (uLevel - bedHere), 0.0) / -rd.y;
#else
    // raio refratado × leito (rampa/praia/parede): regula falsi entre a superfície (acima do leito)
    // e o ponto onde o raio certamente já passou do fundo máximo
    float ta = 0.0, fa = vWorld.y - (uLevel - bedHere);
    float tb = max(vWorld.y - (uLevel - uBed * 1.15), 0.01) / -rd.y;
    vec3 qb = vWorld + rd * tb;
    float fb = qb.y - (uLevel - bedAt(qb.xz, shoreDist(qb.xz)));
    float fa0 = fa, fb0 = fb, tb0 = tb;
    float tm = tb;
    for (int i = 0; i < 4; i++) { // sem desvio por pixel em volta do laço (ANGLE/D3D: derivadas indefinidas)
      tm = ta + fa * (tb - ta) / max(fa - fb, 1e-4);
      vec3 qm = vWorld + rd * tm;
      float fm = qm.y - (uLevel - bedAt(qm.xz, shoreDist(qm.xz)));
      float above = step(0.0, fm);
      ta = mix(ta, tm, above); fa = mix(fa, fm, above);
      tb = mix(tm, tb, above); fb = mix(fm, fb, above);
    }
    tt = fa0 <= 0.0 ? 0.0 : (fb0 >= 0.0 ? tb0 : tm);
    float eh = shoreDist((vWorld + rd * tt).xz);
    wallHit = 1.0 - smoothstep(0.0, max(uShore * 0.15, 0.03), eh); // bateu no barranco/parede
#endif
    fp = vWorld + rd * tt;
    flAlb = floorAlbedo(fp, wallHit); // fora de desvio por pixel (derivadas da textura definidas)
    float virtThick = tt;
    if (groundLike || virtThick < thickness) {
      useVirtual = 1.0;
      thickness = virtThick;
      vdepth = max(vWorld.y - fp.y, 0.0);
      under = fp;
      hasUnder = 1.0;
      // fundo pintado só onde o leito virtual fica abaixo do chão real
      // (pelo leito logo abaixo do ponto da superfície: raios que saem pela parede não abrem buracos)
      kOpaque = groundLike ? smoothstep(0.0, 0.35, uGroundY - (uLevel - bedHere)) : 1.0;
      // V5 (S): chão recortado — a bacia de verdade (fundo, plantas, peixes, itens) aparece pela água transparente;
      // a espessura continua a do leito (o pré-passe ainda vê o chão inteiro), mas nada é pintado por cima
      kOpaque *= 1.0 - uSeeThrough;
    }
  }

  float absorb = 1.0 - exp(-thickness * uAbsorb);
  vec3 waterCol = mix(uShallow, uDeep, absorb);
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 light = uAmbient + uSunColor * (0.25 + 0.5 * ndl);
  vec3 lit = waterCol * light;

  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 refl = envSample(R) * uEnvIntensity;
  float spec = pow(max(dot(R, uSunDir), 0.0), 220.0) * 8.0;
  vec3 col = mix(lit, refl, fres) + uSunColor * spec;

  // ---- espuma: margem (interseção / leito raso), ondas na praia e cristas
  float foam = 0.0;
  if (uFoam > 0.5 && farK < 0.99) {
    float n = fbm(vec2(fuv.x * 0.7, fuv.y * (fspeed > 0.05 ? 2.2 : 0.7)) * 3.0 - adv * 3.0 + vec2(uTime * 0.15, -uTime * 0.1));
    float foamDepth = useVirtual > 0.5 ? bedHere : vdepth; // leito: profundidade vertical no ponto (não a do raio refratado)
    float edgeF = hasUnder * (1.0 - smoothstep(0.0, 0.08 + 0.12 * n, foamDepth));
    float crest = smoothstep(0.6, 0.98, vWave);
    float lap = 0.0;
    if (uBed > 0.0) {
      float band = 1.0 - smoothstep(0.0, max(uShore * 0.45, 0.6), edge);
      lap = band * smoothstep(0.55, 0.95, sin(edge * 2.6 - uTime * 1.4 + n * 5.0) * 0.5 + 0.5) * 0.8;
    }
    float streak = fspeed > 0.05 ? smoothstep(0.62, 0.8, n) * min(fspeed, 2.0) * 0.25 : 0.0;
    foam = clamp(edgeF * smoothstep(0.3, 0.65, n + edgeF * 0.45) + crest * smoothstep(0.45, 0.8, n) * 0.7 + lap * smoothstep(0.35, 0.6, n) + streak, 0.0, 1.0) * (1.0 - farK);
  }

  float alpha = mix(uMinAlpha, uOpacity, absorb);
  alpha = max(alpha, fres * 0.85);
  vec3 foamCol = vec3(0.9, 0.93, 0.95) * (uAmbient + uSunColor * 0.35);

  // ---- cáusticas no fundo raso (real)
  float caus = 0.0;
  float causFade = exp(-vdepth * 0.5) * smoothstep(0.0, 0.06, vdepth) * (1.0 - farK);
  if (hasUnder > 0.5 && uCaustics > 0.0 && causFade > 0.02 && uQuality > 0.5) caus = caustics(under.xz * 0.9, uTime) * causFade;

  // ---- fundo virtual pintado (opaco)
  if (useVirtual > 0.5 && kOpaque > 0.001) {
    vec3 fl = flAlb;
    vec3 flLight = uAmbient * 0.7 + uSunColor * max(uSunDir.y, 0.0) * 0.55 * (1.0 - wallHit * 0.6);
    fl *= flLight * (1.0 + caus * 1.1 * uCaustics * (1.0 - wallHit)) * (1.0 - wallHit * 0.35);
    float L = tt + vdepth * 0.6;
    vec3 trans = exp(-L * uAbsorb * 0.55 * vec3(1.45, 0.72, 0.42));
    vec3 scatter = mix(uShallow, uDeep, absorb) * (uAmbient + uSunColor * 0.35);
    vec3 underCol = fl * trans + scatter * (1.0 - trans);
    vec3 opaque = mix(underCol, refl, fres) + uSunColor * spec;
    col = mix(col, opaque, kOpaque);
    alpha = mix(alpha, 1.0, kOpaque);
  } else if (caus > 0.0 && (uSeeThrough < 0.5 || useVirtual < 0.5)) {
    vec3 cc = (uSunColor * 0.22 + uAmbient * 0.2) * caus * (1.0 - absorb * 0.8) * uCaustics;
    if (useVirtual < 0.5) {
      // normal da superfície submersa (derivadas de tela) — sem normalize de vetor nulo (NaN apaga a tela no bloom)
      vec3 cr = cross(dFdx(under), dFdy(under));
      float cl = length(cr);
      float uy = cl > 1e-10 ? cr.y / cl : 1.0;
      cc *= uy * uy;
    }
    col += cc / max(alpha, 0.45);
  }

  col = mix(col, foamCol, foam);
  alpha = max(alpha, foam * 0.95);

  // V6 (item 6): GELO — branco-azulado com veios/rachaduras, quase opaco, brilho liso; neve por cima com a nevasca
  if (uIce > 0.001) {
    vec2 ip = vWorld.xz;
    float in1 = vnoise(ip * 0.35), in2 = vnoise(ip * 1.7 + 3.1);
    float crack = 1.0 - smoothstep(0.0, 0.04, abs(vnoise(ip * 0.8 + 7.0) - 0.5));
    crack = max(crack, 1.0 - smoothstep(0.0, 0.03, abs(vnoise(ip * 2.3 - 4.0) - 0.5))) * (1.0 - farK);
    vec3 iceCol = mix(vec3(0.5, 0.68, 0.78), vec3(0.84, 0.92, 0.97), in1 * 0.7 + in2 * 0.3);
    iceCol = mix(iceCol, vec3(0.3, 0.45, 0.55), crack * 0.4);
    iceCol = mix(iceCol, vec3(0.96, 0.97, 1.0), uIceSnow * smoothstep(0.3, 0.7, in1 * 0.8 + in2 * 0.4));
    vec3 Ni = normalize(vec3((in2 - 0.5) * 0.06, 1.0, (in1 - 0.5) * 0.06));
    float ifr = 0.03 + 0.97 * pow(1.0 - max(dot(Ni, V), 0.0), 5.0);
    vec3 Ri = reflect(-V, Ni);
    Ri.y = abs(Ri.y);
    vec3 iceLit = iceCol * (uAmbient * 1.1 + uSunColor * (0.3 + 0.55 * max(dot(Ni, uSunDir), 0.0)));
    iceLit = mix(iceLit, envSample(Ri) * uEnvIntensity, ifr * 0.55 * (1.0 - uIceSnow * 0.6)) + uSunColor * pow(max(dot(Ri, uSunDir), 0.0), 160.0) * 1.5 * (1.0 - uIceSnow);
    float ik = smoothstep(0.0, 1.0, uIce);
    col = mix(col, iceLit, ik);
    alpha = mix(alpha, 0.97, ik);
    kOpaque = max(kOpaque, ik);
  }

  // contato suave com a margem / objetos
  alpha *= mix(1.0, smoothstep(0.0, 0.05, thickness), hasUnder * (1.0 - kOpaque));
  // borda do retângulo/rio esmaece (sem quina dura)
  alpha *= smoothstep(-0.02, uEdgeFade, edge);

#ifdef WATER_OCEAN
  float fd = distance(vWorld.xz, cameraPosition.xz);
  float hz = smoothstep(uFadeStart, uFadeEnd, fd);
  col = mix(col, uHorizonColor, hz);
  alpha = mix(alpha, 1.0, hz);
#endif

  // saída sempre finita (um NaN vira tela preta inteira no bloom)
  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(1e4)), clamp(alpha, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const _size = new THREE.Vector2();

/** V6 (item 3): a grade do oceano anda em passos de OCEAN_SNAP m (múltiplo de 1 m: os vértices continuam nos inteiros e as
 *  ondas não "deslizam"); a cada passo os quadrados cobertos por terra são tirados do índice. */
export const OCEAN_SNAP = 8;
let _oceanAx = null;

/** Grade do oceano: densa perto do centro (ondas), espaçamento geométrico até o horizonte. */
function oceanGeometry(inner = 64, innerSeg = 128, outer = 4500, outerSeg = 26) {
  const ax = [];
  for (let i = outerSeg; i >= 1; i--) ax.push(-inner * Math.pow(outer / inner, i / outerSeg));
  for (let i = 0; i <= innerSeg; i++) ax.push(-inner + 2 * inner * i / innerSeg);
  for (let i = 1; i <= outerSeg; i++) ax.push(inner * Math.pow(outer / inner, i / outerSeg));
  _oceanAx = Float64Array.from(ax);
  const n = ax.length;
  const pos = new Float32Array(n * n * 3), nrm = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j * n + i) * 3;
    pos[k] = ax[i]; pos[k + 1] = 0; pos[k + 2] = ax[j]; nrm[k + 1] = 1;
  }
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let m = 0;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx[m++] = a; idx[m++] = c; idx[m++] = b; idx[m++] = b; idx[m++] = c; idx[m++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), outer * 1.5);
  return g;
}
let _oceanGeo = null;

/**
 * Superfície de água.
 *  const w = new WaterSurface({ width: 10, depth: 8 });       // retângulo raso (compatível)
 *  new WaterSurface({ width: 20, depth: 12, bedDepth: 3 });     // lago fundo
 *  new WaterSurface({ shape: 'path', path: [[0,0],[10,4]], riverWidth: 5, bedDepth: 2, flowSpeed: 1 });
 *  new WaterSurface({ shape: 'ocean', bedDepth: 12, island: { shape: 'ellipse', size: [60, 40] } });
 *  // por frame: w.update(elapsed); w.setSceneDepth(depthTex, camera, w, h); oceano: w.follow(camera)
 * Obs.: `depth` aqui é a dimensão Z do retângulo (nome antigo); a profundidade do leito é `bedDepth`.
 */
export class WaterSurface extends THREE.Mesh {
  constructor(opts = {}) {
    const o = {
      shape: 'rect', width: 10, depth: 10, shallowColor: '#3fb7c4', deepColor: '#0a2a4a',
      waveHeight: 0.08, waveSpeed: 1, foam: true, opacity: 0.88,
      bedDepth: 0, shore: 2, floorColor: '#8c7b5a', groundY: 0, flow: [0, 0], flowSpeed: 0,
      path: null, riverWidth: 4, island: null, islandCenter: [0, 0], islandRot: 0, ...opts,
    };
    const shape = o.shape === 'ocean' || o.shape === 'path' ? o.shape : 'rect';
    const defines = { ['WATER_' + shape.toUpperCase()]: '' };
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uWaveHeight: { value: o.waveHeight },
        uWaveSpeed: { value: o.waveSpeed },
        uWaveFade: { value: shape === 'ocean' ? 62 : 0 },
        uFadeCenter: { value: new THREE.Vector2() },
        uFadeStart: { value: 900 },
        uFadeEnd: { value: 3800 },
        uShallow: { value: new THREE.Color(o.shallowColor) },
        uDeep: { value: new THREE.Color(o.deepColor) },
        uFloorColor: { value: new THREE.Color(o.floorColor) },
        uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.4).normalize() },
        uSunColor: { value: new THREE.Color(1, 0.95, 0.85).multiplyScalar(1.4) },
        uAmbient: { value: new THREE.Color(0.35, 0.38, 0.42) },
        uSkyColor: { value: new THREE.Color(0.32, 0.5, 0.8) },
        uHorizonColor: { value: new THREE.Color(0.75, 0.82, 0.9) },
        uOpacity: { value: o.opacity },
        uMinAlpha: { value: 0.22 },
        uAbsorb: { value: 0.8 },
        uFoam: { value: o.foam ? 1 : 0 },
        uDetail: { value: 1 },
        uCaustics: { value: 1 },
        uQuality: { value: 1 },
        uEnvIntensity: { value: 1 },
        uFlipEnv: { value: -1 },
        uHasDepth: { value: 0 },
        uLevel: { value: 0 },
        uBed: { value: o.bedDepth },
        uShore: { value: o.shore },
        uGroundY: { value: o.groundY },
        uEdgeFade: { value: 0.35 },
        uFlow: { value: new THREE.Vector2(...(o.flow || [0, 0])) },
        uFlowSpeed: { value: o.flowSpeed || 0 },
        uHalf: { value: new THREE.Vector2(o.width / 2, o.depth / 2) },
        uIsland: { value: new THREE.Vector4() },
        uIsland2: { value: new THREE.Vector4() },
        uIsland3: { value: new THREE.Vector4(1, 1, 0, 0) },
        uSeeThrough: { value: o.seeThrough ? 1 : 0 },
        uCamOut: { value: 1 },
        uInvModel: { value: new THREE.Matrix4() },
        tDepth: { value: null },
        uProjInv: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uResolution: { value: new THREE.Vector2(1, 1) },
        envMap: { value: null },
        uRound: { value: new THREE.Vector2() },
        uBedNoise: { value: 1 },
        tBed: { value: null },
        tBedWall: { value: null },
        uBedTint: { value: new THREE.Color(1, 1, 1) },
        uWallTint: { value: new THREE.Color(1, 1, 1) },
        uBedScale: { value: 3 },
        uBedKind: { value: 0 },
        uIce: { value: 0 },
        uIceSnow: { value: 0 },
      },
      defines,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      forceSinglePass: true, // de baixo (câmera submersa) usa a face de trás; uma passada só
    });
    super(WaterSurface._geometryFor(shape, o), material);
    // V6 (item 3): recorte do que fica embaixo de terra (ilha do oceano; terreno acima do nível — teste de fora)
    this._cover = null;      // (x0, z0, x1, z1, nível) → true se a terra cobre o quadrado inteiro
    this._coverVer = 0;
    this._oc = { cx: NaN, cz: NaN, ver: -1, level: NaN };
    this.culled = { total: 0, drawn: 0 };
    // material PRÓPRIO: passes como o SSR trocam `this.material` temporariamente por um material deles —
    // tudo aqui usa `_mat`, e o onBeforeRender ignora desenhos com material de outro passe
    this._mat = material;
    this.name = 'water';
    this.shape = shape;
    this.options = o;
    this.isWaterSurface = true;
    this.castShadow = false;
    this.receiveShadow = false;
    this.renderOrder = -1; // primeiro entre os transparentes (ver docs)
    if (shape === 'ocean') this.frustumCulled = false;
    this._depthTexture = null;
    this._depthCamera = null;
    this._depthSize = new THREE.Vector2(1, 1);
    this._applyShapeUniforms();
    this._applyLook();
  }

  /** Tipo de água: textura/cor do fundo, relevo, transparência e margem orgânica. */
  _applyLook() {
    const o = this.options, u = this._mat.uniforms;
    const L = o.look;
    u.uRound.value.set(o.round ? 1 : 0, Math.max(0, Math.min(1, o.coast ?? 0.45)));
    if (!L) return;
    const T = getSurfaceTextures(L.tex), W = getSurfaceTextures(L.wall);
    u.tBed.value = T.map; u.tBedWall.value = W.map;
    u.uBedTint.value.copy(L.tint); u.uWallTint.value.copy(L.wallTint);
    u.uBedScale.value = L.scale; u.uBedKind.value = L.idx; u.uBedNoise.value = L.noise;
    u.uAbsorb.value = L.absorb;
  }

  static _geometryFor(shape, o) {
    // V6 (item 3): cada oceano tem o próprio índice (recortado pela terra); a grade base fica só na CPU
    if (shape === 'ocean') return (_oceanGeo ||= oceanGeometry()).clone();
    if (shape === 'path') return riverGeometry(o.path, o.riverWidth);
    return WaterSurface._makeGeometry(o.width, o.depth);
  }

  static _makeGeometry(width, depth) {
    const sx = Math.min(256, Math.max(8, Math.ceil(width * 3)));
    const sz = Math.min(256, Math.max(8, Math.ceil(depth * 3)));
    const g = new THREE.PlaneGeometry(Math.max(0.01, width), Math.max(0.01, depth), sx, sz);
    g.rotateX(-Math.PI / 2);
    return g;
  }

  _applyShapeUniforms() {
    const o = this.options, u = this._mat.uniforms;
    if (this.shape === 'path') {
      const r = this.geometry.userData.river || { length: 1, halfWidth: 1 };
      u.uHalf.value.set(r.length, r.halfWidth);
      u.uEdgeFade.value = Math.min(0.35, r.halfWidth * 0.3);
    } else if (this.shape === 'ocean') {
      const isl = o.island || {};
      const shp = islandShapeIdx(isl);
      const [w, d] = isl.size || [60, 60];
      const [nw, nd] = isl.sizeNeg || isl.size || [60, 60];
      u.uIsland.value.set(o.islandCenter[0], o.islandCenter[1], Math.max(1, w / 2), Math.max(1, d / 2));
      u.uIsland2.value.set(shp, isl.coast ?? 0.5, Math.cos(o.islandRot || 0), Math.sin(o.islandRot || 0));
      u.uIsland3.value.set(Math.max(1, nw / 2), Math.max(1, nd / 2), Number(isl.seed) || 0, Math.max(0, Math.min(1.5, isl.amp ?? 0.3)));
      u.uEdgeFade.value = 0.3;
    } else {
      u.uHalf.value.set(o.width / 2, o.depth / 2);
      u.uEdgeFade.value = Math.min(0.35, Math.min(o.width, o.depth) * 0.08);
    }
  }

  /** Geometria compartilhada (oceano) não pode ser descartada. */
  get _sharedGeometry() { return this.geometry === _oceanGeo; }

  /** Atualiza opções em tempo real (inspector). */
  setOptions(partial = {}) {
    const o = Object.assign(this.options, partial);
    const u = this._mat.uniforms;
    if (this.shape === 'rect' && (partial.width !== undefined || partial.depth !== undefined)) {
      this.geometry.dispose();
      this.geometry = WaterSurface._makeGeometry(o.width, o.depth);
    }
    if (this.shape === 'path' && (partial.path !== undefined || partial.riverWidth !== undefined)) {
      this.geometry.dispose();
      this.geometry = riverGeometry(o.path, o.riverWidth);
    }
    u.uWaveHeight.value = o.waveHeight;
    u.uWaveSpeed.value = o.waveSpeed;
    u.uShallow.value.set(o.shallowColor);
    u.uDeep.value.set(o.deepColor);
    u.uFloorColor.value.set(o.floorColor);
    u.uOpacity.value = o.opacity;
    u.uFoam.value = o.foam ? 1 : 0;
    u.uBed.value = o.bedDepth || 0;
    u.uShore.value = o.shore;
    u.uGroundY.value = o.groundY || 0;
    u.uFlow.value.set(...(o.flow || [0, 0]));
    u.uFlowSpeed.value = o.flowSpeed || 0;
    u.uSeeThrough.value = o.seeThrough ? 1 : 0;
    this._applyShapeUniforms();
    this._applyLook();
    // V6 (item 3): forma/ilha/posição podem ter mudado — refaz o recorte da terra
    this._coverVer++;
    if (this.shape !== 'ocean' && this._cover) this._cullStatic();
    return this;
  }

  /** Qualidade (0 = sem cáusticas, 1 = completa). */
  setQuality(q) { this._mat.uniforms.uQuality.value = q; return this; }

  /**
   * V6 (item 3): teste de "terra por cima" (terreno acima do nível): fn(x0, z0, x1, z1, nível) → true se cobre o
   * quadrado/triângulo inteiro. Oceano: refeito no próximo passo da grade; retângulo/rio: refeito agora.
   */
  setCoverTest(fn) {
    this._cover = fn || null;
    this._coverVer++;
    if (this.shape !== 'ocean') this._cullStatic();
    return this;
  }

  /**
   * Teste "terra firme" da ilha com os parâmetros calculados uma vez: f(mx, mz, hd, exact) → true se o quadrado
   * (centro, meia-diagonal) está todo em terra com folga. Sem `exact`, só os limites do ruído (barato); com ele, o ruído
   * da costa de verdade (islandDist) quando os limites não decidem.
   */
  _islandTest() {
    const o = this.options, isl = o.island;
    const shp = islandShapeIdx(isl);
    if (!shp) return null;
    const hw = Math.max(1, (isl.size?.[0] ?? 60) / 2), hh = Math.max(1, (isl.size?.[1] ?? 60) / 2);
    const nw = Math.max(1, (isl.sizeNeg?.[0] ?? isl.size?.[0] ?? 60) / 2), nd = Math.max(1, (isl.sizeNeg?.[1] ?? isl.size?.[1] ?? 60) / 2);
    const ry = o.islandRot || 0, c = Math.cos(ry), sn = Math.sin(ry), icx = o.islandCenter[0], icz = o.islandCenter[1];
    const r = Math.min(hw, hh), coast = isl.coast ?? 0.5, ampK = Math.max(0, Math.min(1.5, isl.amp ?? 0.3));
    const cAmp = (shp === 3 ? 0.5 * coast * Math.min(r, 30) * 0.3 : 0.5 * coast * r * 0.6) + 0.01;
    const ent = { position: [icx, 0, icz], rotation: [0, ry, 0], island: isl };
    return (mx, mz, hd, exact) => {
      const M = hd * 1.3 + 1.5;
      const dx = mx - icx, dz = mz - icz;
      const lx = c * dx - sn * dz, lz = sn * dx + c * dz;
      let base, amp = 0;
      if (shp === 3) {
        const ax = lx >= 0 ? hw : nw, az = lz >= 0 ? hh : nd, m0 = ax < az ? ax : az;
        base = (Math.sqrt((lx / ax) * (lx / ax) + (lz / az) * (lz / az)) - 1) * m0;
        amp = ampK * m0;
      } else if (shp === 1) base = (Math.sqrt((lx / hw) * (lx / hw) + (lz / hh) * (lz / hh)) - 1) * r;
      else { const qx = Math.abs(lx) - hw, qz = Math.abs(lz) - hh; base = Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qz, 0) ** 2) + Math.min(Math.max(qx, qz), 0); }
      if (base + cAmp < -M) return true;          // mesmo com o pior ruído da costa: terra firme
      if (!exact || base - amp - cAmp > -M) return false; // nem com o ruído mais favorável chega a terra firme
      return islandDist(ent, mx, mz) < -M;
    };
  }

  /**
   * Oceano: índice só com os quadrados que não ficam inteiros embaixo de terra (ilha ou terreno acima do nível).
   * A parte densa (1 m) decide a ilha por blocos de 4×4 quadrados (1 conta de ruído por bloco): ~2 ms por passo.
   */
  _cullOcean(cx, cz, level) {
    const A = _oceanAx, n = A.length, g = this.geometry, idx = g.index.array;
    const cover = this._cover;
    const isl = this._islandTest();
    // parte densa: índices [i0, i1) com espaçamento de 1 m
    let i0 = 0;
    while (i0 < n - 1 && A[i0 + 1] - A[i0] > 1.01) i0++;
    let i1 = i0;
    while (i1 < n - 1 && A[i1 + 1] - A[i1] <= 1.01) i1++;
    const B = 4, nb = Math.ceil((i1 - i0) / B);
    let deep = this._ocDeep;
    if (!deep || deep.length < nb * nb) deep = this._ocDeep = new Uint8Array(nb * nb);
    if (isl) for (let bj = 0; bj < nb; bj++) for (let bi = 0; bi < nb; bi++) {
      const a0 = i0 + bi * B, a1 = Math.min(i1, a0 + B), b0 = i0 + bj * B, b1 = Math.min(i1, b0 + B);
      const x0 = cx + A[a0], x1 = cx + A[a1], z0 = cz + A[b0], z1 = cz + A[b1];
      deep[bj * nb + bi] = isl((x0 + x1) / 2, (z0 + z1) / 2, 0.5 * Math.sqrt((x1 - x0) ** 2 + (z1 - z0) ** 2), true) ? 1 : 0;
    }
    let m = 0;
    for (let j = 0; j < n - 1; j++) {
      const z0 = cz + A[j], z1 = cz + A[j + 1];
      const inJ = j >= i0 && j < i1;
      for (let i = 0; i < n - 1; i++) {
        const x0 = cx + A[i], x1 = cx + A[i + 1];
        const hd = 0.5 * Math.sqrt((x1 - x0) ** 2 + (z1 - z0) ** 2);
        if (isl) {
          if (inJ && i >= i0 && i < i1) {
            if (deep[((j - i0) / B | 0) * nb + ((i - i0) / B | 0)] || isl((x0 + x1) / 2, (z0 + z1) / 2, hd, false)) continue;
          } else if (isl((x0 + x1) / 2, (z0 + z1) / 2, hd, true)) continue;
        }
        if (cover && hd < 3 && cover(x0, z0, x1, z1, level)) continue;
        const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
        idx[m++] = a; idx[m++] = c; idx[m++] = b; idx[m++] = b; idx[m++] = c; idx[m++] = d;
      }
    }
    g.setDrawRange(0, m);
    g.index.clearUpdateRanges?.();
    g.index.addUpdateRange?.(0, Math.max(m, 1));
    g.index.needsUpdate = true;
    this.culled.total = (n - 1) * (n - 1) * 2; this.culled.drawn = m / 3;
  }

  /** Retângulo/rio: triângulos inteiros embaixo de terreno acima do nível saem do índice (geometria fixa). */
  _cullStatic() {
    const g = this.geometry;
    if (!g?.index) return;
    if (!this._fullIndex || this._fullIndexGeo !== g) { this._fullIndex = g.index.array.slice(); this._fullIndexGeo = g; }
    const full = this._fullIndex, idx = g.index.array, cover = this._cover;
    let m = 0;
    if (!cover) { idx.set(full); m = full.length; }
    else {
      this.updateWorldMatrix(true, false);
      const me = this.matrixWorld.elements, pos = g.attributes.position.array, level = me[13];
      const wx = k => me[0] * pos[k * 3] + me[8] * pos[k * 3 + 2] + me[12], wz = k => me[2] * pos[k * 3] + me[10] * pos[k * 3 + 2] + me[14];
      for (let t = 0; t < full.length; t += 3) {
        const a = full[t], b = full[t + 1], c = full[t + 2];
        const xa = wx(a), za = wz(a), xb = wx(b), zb = wz(b), xc = wx(c), zc = wz(c);
        if (cover(Math.min(xa, xb, xc), Math.min(za, zb, zc), Math.max(xa, xb, xc), Math.max(za, zb, zc), level)) continue;
        idx[m++] = a; idx[m++] = b; idx[m++] = c;
      }
    }
    g.setDrawRange(0, m);
    g.index.needsUpdate = true;
    this.culled.total = full.length / 3; this.culled.drawn = m / 3;
  }

  update(elapsed) {
    this._mat.uniforms.uTime.value = elapsed % 3600;
  }

  /** Oceano: centraliza a grade sob a câmera (em passos de 1 m: as ondas não "deslizam"). */
  follow(camera) {
    if (this.shape !== 'ocean' || !camera) return;
    // V6 (item 3): passos de OCEAN_SNAP m (a parte densa da grade fica no máximo ~6 m fora do centro, ainda dentro da
    // faixa em que as ondas já se apagam); a cada passo o índice é refeito sem os quadrados embaixo de terra
    const cx = Math.round(camera.position.x / OCEAN_SNAP) * OCEAN_SNAP, cz = Math.round(camera.position.z / OCEAN_SNAP) * OCEAN_SNAP;
    const par = this.parent;
    const px = par ? par.matrixWorld.elements[12] : 0, pz = par ? par.matrixWorld.elements[14] : 0;
    this.position.set(cx - px, 0, cz - pz);
    const oc = this._oc, level = par ? par.matrixWorld.elements[13] : 0;
    if (cx !== oc.cx || cz !== oc.cz || oc.ver !== this._coverVer || oc.level !== level) {
      oc.cx = cx; oc.cz = cz; oc.ver = this._coverVer; oc.level = level;
      this._cullOcean(cx, cz, level);
    }
    this._mat.uniforms.uFadeCenter.value.set(camera.position.x, camera.position.z);
    // horizonte proporcional à altura da câmera (de longe o mar some mais cedo na névoa do céu)
    const hgt = Math.max(2, Math.abs(camera.position.y - this._mat.uniforms.uLevel.value));
    this._mat.uniforms.uFadeStart.value = Math.min(1600, 250 + hgt * 12);
    this._mat.uniforms.uFadeEnd.value = Math.min(4300, 1400 + hgt * 40);
  }

  /**
   * Profundidade da cena opaca (sem a água) para espuma/absorção/cáusticas.
   * @param {THREE.DepthTexture|null} depthTexture
   * @param {THREE.Camera} camera câmera usada no pre-pass (outras câmeras ignoram o depth)
   * @param {number} width largura em pixels do alvo onde a água é renderizada
   * @param {number} height altura em pixels
   */
  setSceneDepth(depthTexture, camera, width, height) {
    this._depthTexture = depthTexture || null;
    this._depthCamera = camera || null;
    if (width && height) this._depthSize.set(width, height);
    this._mat.uniforms.tDepth.value = this._depthTexture;
  }

  /** Direção do sol (direção PARA o sol, normalizada) e cor (linear; intensidade embutida). */
  setSunDirection(dir, color) {
    this._mat.uniforms.uSunDir.value.copy(dir).normalize();
    if (color !== undefined) this._mat.uniforms.uSunColor.value.set(color);
    return this;
  }

  setAmbient(color) { this._mat.uniforms.uAmbient.value.set(color); return this; }

  /** Cores do céu (fallback de reflexo e cor do horizonte do oceano). */
  setSkyColors(sky, horizon) {
    if (sky !== undefined) this._mat.uniforms.uSkyColor.value.set(sky);
    if (horizon !== undefined) this._mat.uniforms.uHorizonColor.value.set(horizon);
    return this;
  }

  /** Mapa de ambiente para reflexo: PMREM (CubeUV), CubeTexture ou equiretangular. */
  setEnvMap(tex, intensity = 1) {
    const m = this._mat;
    const u = m.uniforms;
    u.uEnvIntensity.value = intensity;
    const prevKey = m.userData.envKey || 'none';
    delete m.defines.ENVMAP_TYPE_CUBE_UV;
    delete m.defines.ENVMAP_TYPE_CUBE;
    delete m.defines.ENVMAP_TYPE_EQUIREC;
    delete m.defines.CUBEUV_TEXEL_WIDTH;
    delete m.defines.CUBEUV_TEXEL_HEIGHT;
    delete m.defines.CUBEUV_MAX_MIP;
    let key = 'none';
    if (tex) {
      if (tex.mapping === THREE.CubeUVReflectionMapping && tex.image && tex.image.height) {
        const hgt = tex.image.height;
        const maxMip = Math.log2(hgt) - 2;
        m.defines.ENVMAP_TYPE_CUBE_UV = '';
        m.defines.CUBEUV_TEXEL_WIDTH = 1.0 / (3 * Math.max(Math.pow(2, maxMip), 7 * 16));
        m.defines.CUBEUV_TEXEL_HEIGHT = 1.0 / hgt;
        m.defines.CUBEUV_MAX_MIP = maxMip.toFixed(1);
        key = 'cubeuv' + hgt;
      } else if (tex.isCubeTexture) {
        m.defines.ENVMAP_TYPE_CUBE = '';
        u.uFlipEnv.value = tex.isRenderTargetTexture ? 1 : -1;
        key = 'cube';
      } else if (tex.mapping === THREE.EquirectangularReflectionMapping || tex.isTexture) {
        m.defines.ENVMAP_TYPE_EQUIREC = '';
        key = 'equirec';
      }
    }
    u.envMap.value = key === 'none' ? null : tex;
    if (key !== prevKey) { m.userData.envKey = key; m.needsUpdate = true; }
    return this;
  }

  onBeforeRender(renderer, scene, camera, geometry, material) {
    if (material !== this._mat) return;
    const u = this._mat.uniforms;
    u.uLevel.value = this.matrixWorld.elements[13];
    if (this.shape === 'rect') u.uInvModel.value.copy(this.matrixWorld).invert();
    const ok = !!this._depthTexture && (!this._depthCamera || this._depthCamera === camera);
    u.uHasDepth.value = ok ? 1 : 0;
    if (!ok) return;
    u.uProjInv.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);
    const rt = renderer.getRenderTarget();
    if (rt) u.uResolution.value.set(rt.width, rt.height);
    else {
      renderer.getDrawingBufferSize(_size);
      u.uResolution.value.copy(_size.x > 0 ? _size : this._depthSize);
    }
  }

  dispose() {
    if (!this._sharedGeometry) this.geometry.dispose();
    this._mat.dispose();
    this.removeFromParent();
  }
}
