// Terreno pintável: relevo (altura) + 4 camadas (grama, terra, pedra, areia) misturadas por splat,
// grama animada instanciada sobre as áreas de grama, e o pincel 🖌️ (pintar, elevar, rebaixar,
// suavizar, achatar, cortar/repor grama, grama alta/baixa). Dados sincronizados em blocos de 32×32 amostras
// (base64) na entidade "terrain".
//
//   terrain = { kind:'terrain', size, center:[x,z], res, maxHeight, layers, tiles:{ 'i_j': { h, s, g? } },
//               ops:[{ op:'fill', layer } | { op:'stroke', layer, mode, points:[[x,z]…], radius, strength }],
//               grass:{ enabled, density, height, color, colorVariance, wind } }
//
// V5 (6) — terreno sem o limite antigo de 240 m (até ~1 km com 0,5 m por amostra, ou maior com amostras maiores):
//   - malha em BLOCOS de 64×64 células com nível de detalhe pela distância (1, 2, 4, 8 amostras por vértice) e
//     "saia" nas bordas (sem frestas entre níveis); cada bloco é cortado pelo frustum (sombras inclusive);
//   - texturas de altura/splat sobem só as LINHAS pintadas (updateRanges), não a textura inteira;
//   - grama só em blocos perto da câmera (os de longe voltam para um estoque e são reaproveitados);
//   - o pincel AMPLIA o terreno ao pintar fora da borda (mantém a pintura e o passo da grade); "📐 Área" também
//     preserva a pintura.
// V5 (45/46): sem grama sob pisos/construções (inclusive mapas antigos, ao carregar); máscara de grama por amostra
//   (✂️ cortar / 🌱 repor) e altura por amostra (📏 grama alta/baixa), sincronizadas no campo 'g' dos blocos.
import * as THREE from 'three';
import { getSurfaceTextures } from './proceduralTextures.js';
import { GRASS_SHARED, makeGrassMaterial, makeGrassMesh, makeFlowerMesh, setGrassLook, updateGrassShared, setGrassTokens, NATURE_U, seasonFactors, DEFAULT_FLOWERS } from './nature.js';
import { patchSurfaceShader } from './groundCover.js';
import { patchToonShader } from './grading.js';
import { BURN_U, BURN_GLSL } from './burn.js';
import { patchHoleShader, holeDepthMaterial, holeAtCPU, waterCoverAt } from './waterHoles.js';
import { waterInfo, waterShape, riverSamples } from './water.js'; // V8 (C3): escavar o leito de uma água no relevo
import { noPointShadow } from './optimize.js';
import { h as el } from '../ui/dom.js';
import { vcol } from '../build/kit3d.js'; // V8 (B2): material de cor por vértice já usado pelas flores de campo (mesmo programa)

const TILE = 32;
const BASE_H = 0.2;           // altura normalizada do "chão" (y ≈ 0)
const LAYER_IDS = ['grass', 'dirt', 'stone', 'sand'];
const LAYER_TEX = { grass: 'grass', dirt: 'dirt', stone: 'cobblestone', sand: 'sand' };
const LAYER_ROUGH = [1, 1, 0.82, 1];
const CHUNK = 16;              // metros por bloco de grama
export const MAX_RES = 2049;   // amostras por lado (≈ 1 km com 0,5 m)
export const MAX_SIZE = 4096;  // metros
const RCH_S = 64, RCH_L = 128; // células por bloco da malha (terreno grande: blocos maiores = menos desenhos)
const LOD_D = [60, 140, 300, 620];  // distâncias (m) das trocas de detalhe 1→2→4→8→16
const GRASS_R = 88;            // raio (m) dos blocos de grama ativos (a grama some em 75 m)
const G_DEF = 255, T_DEF = 128; // máscara de grama (255 = normal) e altura (128 = 1×)
let _app = null;               // definido em install(): chão/grade da cena
let _holeDepth = null;         // V5 (S): material de sombra com o recorte da água (compartilhado)

/** Grade da cena desenhada SOBRE o relevo (o plano de grade do núcleo fica escondido sob o terreno). */
const GRID_U = {
  uGridCell: { value: 1.5 }, uGridColor: { value: new THREE.Color(1, 1, 1) }, uGridOpacity: { value: 0 },
  uGridOff: { value: new THREE.Vector2() }, uGridFade: { value: new THREE.Vector3(0, 0, 60) }, uGridSnow: { value: 0 },
};
const GRID_GLSL = /* glsl */`
uniform float uGridCell; uniform vec3 uGridColor; uniform float uGridOpacity; uniform vec2 uGridOff; uniform vec3 uGridFade; uniform float uGridSnow;
float vttGridA(vec3 w) {
  if (uGridOpacity <= 0.0) return 0.0;
  vec2 c = (w.xz - uGridOff) / uGridCell;
  vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
  float line = 1.0 - min(min(g.x, g.y), 1.0);
  float fade = 1.0 - smoothstep(uGridFade.z * 0.6, uGridFade.z, distance(w.xz, uGridFade.xy));
  return line * uGridOpacity * fade * (1.0 - 0.9 * uGridSnow);
}
`;

export function TERRAIN_DEFAULTS() {
  return {
    name: 'Terreno',
    size: 80,
    center: [0, 0],
    res: 160,
    maxHeight: 3,
    layers: LAYER_IDS.slice(),
    tiles: {},
    ops: [{ op: 'fill', layer: 'grass' }],
    grass: { enabled: true, density: 22, height: 0.35, width: 1, color: '#4c7a31', colorVariance: 0.25, wind: 0.6, flowers: 0.05, flowerColors: DEFAULT_FLOWERS.slice() },
  };
}

// ---------------------------------------------------------------- utilidades
function b64encode(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64decode(str, len) {
  const bin = atob(str || '');
  const out = new Uint8Array(len);
  for (let i = 0; i < Math.min(len, bin.length); i++) out[i] = bin.charCodeAt(i);
  return out;
}
function hash2(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function rng(seed) { let a = seed >>> 0 || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

/** Resolução padrão para um tamanho (≈ 0,5 m por amostra, até MAX_RES). */
export function resForSize(size) { return clampN(Math.round(size * 2) + 1, 64, MAX_RES); }

/**
 * Texturas-array das 4 camadas (compartilhadas por todos os terrenos): cor (sRGB) e relevo (normal).
 * Mesma orientação das CanvasTexture (flipY), com mipmaps e anisotropia. Feitas uma vez, em cache.
 */
let _layerArrays = null;
function layerArrays() {
  if (_layerArrays) return _layerArrays;
  const tex = LAYER_IDS.map(id => getSurfaceTextures(LAYER_TEX[id]));
  const W = tex[0].map.image.width, H = tex[0].map.image.height;
  const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  const pack = (key, srgb) => {
    const data = new Uint8Array(W * H * 4 * LAYER_IDS.length);
    tex.forEach((t, l) => {
      tctx.clearRect(0, 0, W, H);
      tctx.drawImage(t[key].image, 0, 0, W, H);
      const px = tctx.getImageData(0, 0, W, H).data;
      // CanvasTexture sobe com flipY: a linha 0 da GPU é a última do canvas
      for (let y = 0; y < H; y++) data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), (l * H + y) * W * 4);
    });
    const a = new THREE.DataArrayTexture(data, W, H, LAYER_IDS.length);
    a.format = THREE.RGBAFormat;
    a.type = THREE.UnsignedByteType;
    a.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    a.wrapS = a.wrapT = THREE.RepeatWrapping;
    a.magFilter = THREE.LinearFilter;
    a.minFilter = THREE.LinearMipmapLinearFilter;
    a.generateMipmaps = true;
    a.anisotropy = 8;
    a.userData.shared = true;
    a.needsUpdate = true;
    return a;
  };
  _layerArrays = {
    color: pack('map', true),
    normal: pack('normalMap', false),
    scales: new THREE.Vector4(...LAYER_IDS.map((id, i) => tex[i].scale * (id === 'grass' ? 1.2 : 1))),
  };
  return _layerArrays;
}

// ---------------------------------------------------------------- blocos da malha (LOD)
/** Amostras ao longo de um lado de n células com passo s (sempre inclui as duas pontas). */
function samplesOf(n, s) { const out = []; for (let k = 0; k < n; k += s) out.push(k); out.push(n); return out; }
/** Contorno do bloco (ordem fechada) em índices de grade (i, j). */
const RINGS = new Map();
function ringOf(ax, az) {
  const key = ax + 'x' + az;
  let r = RINGS.get(key);
  if (r) return r;
  r = [];
  for (let i = 0; i < ax; i++) r.push(i);
  for (let j = 1; j < az; j++) r.push(j * ax + ax - 1);
  for (let i = ax - 2; i >= 0; i--) r.push((az - 1) * ax + i);
  for (let j = az - 2; j >= 1; j--) r.push(j * ax);
  RINGS.set(key, r);
  return r;
}
/** Índices (grade + saia dos dois lados) por nº de vértices em x/z — compartilhados entre blocos. */
const INDEX = new Map();
function chunkIndex(ax, az) {
  const key = ax + 'x' + az;
  let a = INDEX.get(key);
  if (a) return a;
  const idx = [];
  for (let j = 0; j < az - 1; j++) for (let i = 0; i < ax - 1; i++) {
    const p = j * ax + i, b = p + 1, c = p + ax, d = c + 1;
    idx.push(p, c, b, b, c, d);
  }
  const ring = ringOf(ax, az), L = ring.length, nv = ax * az;
  for (let k = 0; k < L; k++) {
    const p = ring[k], q = ring[(k + 1) % L], pb = nv + k, qb = nv + (k + 1) % L;
    idx.push(p, q, pb, q, qb, pb); // saia virada para fora (o contorno anda sempre no mesmo sentido)
  }
  a = new THREE.BufferAttribute(nv + L < 65536 ? new Uint16Array(idx) : new Uint32Array(idx), 1);
  INDEX.set(key, a);
  return a;
}

// ================================================================ VIEW
export class TerrainView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.e = e;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.root.name = 'terrain';
    this._localDirty = new Set();   // blocos editados localmente e ainda não enviados
    this._inflight = new Map();     // bloco → envios ainda sem eco [{ sig, t }] (ignora ecos atrasados)
    this._dirtyChunks = new Set();
    this._ngById = new Map();       // V5 (45): entidade → retângulo sem grama
    this._ng = [];
    this._build(e);
  }

  /** Terreno não é selecionável por clique (o integrador o inclui nas superfícies de raycast via `content`). */
  get pickables() { return []; }
  get content() { return this.contentGroup; }
  segments() { return []; }

  // ---------------------------------------------------------------- construção
  _build(e) {
    this._disposeAll();
    this._localDirty.clear();
    this._inflight.clear();
    const size = clampN(Number(e.size) || 80, 4, MAX_SIZE);
    const res = clampN(Math.round(Number(e.res) || 160), 16, MAX_RES);
    this.size = size; this.res = res;
    this.center = [e.center?.[0] || 0, e.center?.[1] || 0];
    this.minX = this.center[0] - size / 2;
    this.minZ = this.center[1] - size / 2;
    this.step = size / (res - 1);
    const mh = Math.max(0.2, Number(e.maxHeight) || 3);
    this.hRange = mh * 1.25;
    this.hOffset = -mh * 0.25 + 0.01;
    this.tilesPerSide = Math.ceil(res / TILE);

    this.heights = new Float32Array(res * res).fill(BASE_H);
    this.splat = new Uint8Array(res * res * 4);
    this.heightU8 = new Uint8Array(res * res);
    this.gmask = new Uint8Array(res * res).fill(G_DEF);
    this.gtall = new Uint8Array(res * res).fill(T_DEF);

    // estado inicial procedural (ops) e depois os blocos editados (autoritativos)
    for (const op of e.ops || []) this._applyOp(op);
    for (const [key, t] of Object.entries(e.tiles || {})) this._decodeTile(key, t);

    // texturas de dados (amostras alinhadas aos vértices); depois da 1ª subida, só as linhas pintadas sobem
    for (let i = 0; i < this.heights.length; i++) this.heightU8[i] = Math.round(this.heights[i] * 255);
    this.heightTex = new THREE.DataTexture(this.heightU8, res, res, THREE.RedFormat, THREE.UnsignedByteType);
    this.splatTex = new THREE.DataTexture(this.splat, res, res, THREE.RGBAFormat, THREE.UnsignedByteType);
    for (const t of [this.heightTex, this.splatTex]) {
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.unpackAlignment = 1;
      t.onUpdate = () => { t.userData.vttReady = true; }; // 1ª subida feita: depois só as linhas pintadas
      t.needsUpdate = true;
    }
    // espaço de textura: u = (x - (minX - step/2)) / (step * res)
    this.tMin = new THREE.Vector2(this.minX - this.step / 2, this.minZ - this.step / 2);
    this.tSize = this.step * res;

    this.material = this._makeMaterial();
    this.contentGroup = new THREE.Group();
    // "malha" de raycast: o relevo é marchado na CPU (blocos visíveis não respondem a raios)
    const pick = new THREE.Object3D();
    pick.name = 'terrain-pick';
    pick.userData.entityId = e.id;
    pick.userData.terrain = true;
    pick.raycast = (rc, out) => this._raycast(rc, out, pick);
    this.mesh = pick;
    this.contentGroup.add(pick);
    this._buildChunks();
    this._buildApron();
    this._buildSkirt();
    this.root.add(this.contentGroup);

    this._buildGrass(e.grass || {});
  }

  _y(h) { return h * this.hRange + this.hOffset; }

  /** Blocos da malha (64×64 células); o detalhe de cada um sai da distância da câmera. */
  _buildChunks() {
    const RCH = this.res > 1100 ? RCH_L : RCH_S;
    const n = Math.ceil((this.res - 1) / RCH);
    this.rchunks = [];
    this.chunkGroup = new THREE.Group();
    this.chunkGroup.name = 'terrain-chunks';
    const cam = this.ctx?.engine?.camera?.position || null;
    for (let cj = 0; cj < n; cj++) for (let ci = 0; ci < n; ci++) {
      const i0 = ci * RCH, j0 = cj * RCH;
      const nx = Math.min(RCH, this.res - 1 - i0), nz = Math.min(RCH, this.res - 1 - j0);
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.matrixAutoUpdate = false;
      noPointShadow(mesh); // relevo faz sombra do sol, não das tochas (6 faces × o terreno inteiro)
      mesh.customDepthMaterial = (_holeDepth ||= holeDepthMaterial()); // V5 (S): o recorte sob a água não faz sombra
      mesh.raycast = () => { };
      mesh.userData.entityId = this.e.id;
      mesh.userData.terrain = true;
      const ch = {
        i0, j0, nx, nz, mesh, lod: 0, ax: 0, az: 0,
        x0: this.minX + i0 * this.step, z0: this.minZ + j0 * this.step,
        x1: this.minX + (i0 + nx) * this.step, z1: this.minZ + (j0 + nz) * this.step, ymid: 0,
      };
      this.rchunks.push(ch);
      this.chunkGroup.add(mesh);
      this._fillRChunk(ch, cam ? this._lodFor(ch, cam) : 1);
    }
    this.contentGroup.add(this.chunkGroup);
  }

  /** Passo de amostragem desejado para o bloco (1, 2, 4 ou 8) — com folga para não ficar trocando. */
  _lodFor(ch, cam, cur = 0) {
    const dx = Math.max(ch.x0 - cam.x, 0, cam.x - ch.x1), dz = Math.max(ch.z0 - cam.z, 0, cam.z - ch.z1);
    const d = Math.hypot(dx, dz, Math.max(0, cam.y - ch.ymid) * 0.6);
    let s = 1;
    for (let k = 0; k < LOD_D.length; k++) {
      const sk = 1 << k; // limiar entre sk e 2·sk
      const th = LOD_D[k] + (cur > sk ? -8 : cur && cur <= sk ? 8 : 0);
      if (d > th) s = sk * 2;
    }
    const maxS = Math.max(1, Math.floor(Math.min(ch.nx, ch.nz) / 2));
    while (s > maxS) s >>= 1;
    return s;
  }

  /** (Re)escreve posições/normais do bloco no passo s (refaz o buffer só se a topologia mudou). */
  _fillRChunk(ch, s = ch.lod) {
    const xs = samplesOf(ch.nx, s), zs = samplesOf(ch.nz, s);
    const ax = xs.length, az = zs.length, nv = ax * az;
    const ring = ringOf(ax, az), total = nv + ring.length;
    let g = ch.mesh.geometry;
    if (ch.ax !== ax || ch.az !== az || !g.attributes.position) {
      g.dispose();
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
      g.setIndex(chunkIndex(ax, az));
      ch.mesh.geometry = g;
      ch.ax = ax; ch.az = az;
    }
    ch.lod = s;
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    const R = this.res, H = this.heights, st = this.step, hr = this.hRange, ho = this.hOffset;
    const hy = (i, j) => H[clampN(j, 0, R - 1) * R + clampN(i, 0, R - 1)] * hr + ho;
    let ymin = Infinity, ymax = -Infinity, k = 0;
    for (let b = 0; b < az; b++) {
      const j = ch.j0 + zs[b], z = this.minZ + j * st;
      for (let a = 0; a < ax; a++, k++) {
        const i = ch.i0 + xs[a];
        const y = H[j * R + i] * hr + ho;
        P[k * 3] = this.minX + i * st; P[k * 3 + 1] = y; P[k * 3 + 2] = z;
        if (y < ymin) ymin = y; if (y > ymax) ymax = y;
        const nx = hy(i - s, j) - hy(i + s, j), nz = hy(i, j - s) - hy(i, j + s), ny = 2 * s * st;
        const l = Math.hypot(nx, ny, nz);
        N[k * 3] = nx / l; N[k * 3 + 1] = ny / l; N[k * 3 + 2] = nz / l;
      }
    }
    // saia: o contorno repetido mais abaixo (esconde a fresta entre blocos de detalhe diferente)
    const drop = 0.12 + 0.12 * s;
    for (let r = 0; r < ring.length; r++, k++) {
      const q = ring[r] * 3;
      P[k * 3] = P[q]; P[k * 3 + 1] = P[q + 1] - drop; P[k * 3 + 2] = P[q + 2];
      N[k * 3] = N[q]; N[k * 3 + 1] = N[q + 1]; N[k * 3 + 2] = N[q + 2];
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    ch.ymid = (ymin + ymax) / 2;
    const hw = (ch.x1 - ch.x0) / 2, hd = (ch.z1 - ch.z0) / 2;
    g.boundingSphere ||= new THREE.Sphere();
    g.boundingSphere.center.set((ch.x0 + ch.x1) / 2, ch.ymid, (ch.z0 + ch.z1) / 2);
    g.boundingSphere.radius = Math.hypot(hw, hd, (ymax - ymin) / 2 + drop);
    g.boundingBox ||= new THREE.Box3();
    g.boundingBox.min.set(ch.x0, ymin - drop, ch.z0); g.boundingBox.max.set(ch.x1, ymax, ch.z1);
  }

  /** Por quadro: troca o detalhe dos blocos (no máx. 6 por quadro, os mais perto primeiro). */
  _lodTick(cam) {
    if (!this.rchunks?.length) return;
    let budget = 6;
    // 1ª passada: os que precisam de MAIS detalhe (perto da câmera); 2ª: os que podem ficar mais leves
    for (let pass = 0; pass < 2 && budget > 0; pass++) {
      for (const ch of this.rchunks) {
        const s = this._lodFor(ch, cam, ch.lod);
        if (s === ch.lod || (pass === 0 ? s > ch.lod : s < ch.lod)) continue;
        this._fillRChunk(ch, s);
        if (--budget <= 0) break;
      }
    }
  }

  /** Chão em volta do terreno (com um buraco onde o terreno está): o chão do núcleo desce para baixo
   *  do relevo mínimo, então rebaixar/cavar não some mais sob o plano do chão. */
  _buildApron() {
    const R = Math.max(220, this.size * 2.5);
    const cx = this.center[0], cz = this.center[1], h = this.size / 2;
    const shape = new THREE.Shape();
    shape.moveTo(cx - R, -(cz - R)); shape.lineTo(cx + R, -(cz - R)); shape.lineTo(cx + R, -(cz + R)); shape.lineTo(cx - R, -(cz + R)); shape.lineTo(cx - R, -(cz - R));
    const hole = new THREE.Path();
    hole.moveTo(cx - h, -(cz - h)); hole.lineTo(cx - h, -(cz + h)); hole.lineTo(cx + h, -(cz + h)); hole.lineTo(cx + h, -(cz - h)); hole.lineTo(cx - h, -(cz - h));
    shape.holes.push(hole);
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.95, metalness: 0 });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, GRID_U);
      sh.vertexShader = 'varying vec3 vApW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vApW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vApW;\n' + sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GRID_GLSL)
        .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, uGridColor, vttGridA(vApW));\n#include <opaque_fragment>');
      patchSurfaceShader(sh, m); patchToonShader(sh, m);
      patchHoleShader(sh, 'vApW');
    };
    m.customProgramCacheKey = () => 'vtt-terrain-apron-2';
    const apron = new THREE.Mesh(g, m);
    apron.position.y = -0.004;
    apron.receiveShadow = true;
    apron.userData.entityId = this.e.id;
    apron.userData.apron = true;
    this.apron = apron;
    this.contentGroup.add(apron);
  }

  /** Saia vertical na borda do terreno (liga o relevo ao chão em volta). */
  _buildSkirt() {
    const R = this.res;
    const n = (R - 1) * 4;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 2 * 3), 3));
    const idx = [];
    for (let k = 0; k < n; k++) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    g.setIndex(idx);
    const skirt = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x4a3c2c, roughness: 1, side: THREE.DoubleSide }));
    skirt.receiveShadow = true;
    skirt.raycast = () => { };
    this.skirt = skirt;
    this.contentGroup.add(skirt);
    this._updateSkirt();
  }

  _updateSkirt() {
    if (!this.skirt) return;
    const R = this.res, st = this.step;
    const pos = this.skirt.geometry.attributes.position;
    const bottom = -0.06;
    let k = 0;
    const put = (i, j) => {
      const x = this.minX + i * st, z = this.minZ + j * st, y = this._y(this.heights[j * R + i]);
      pos.setXYZ(k * 2, x, y - 0.03, z); pos.setXYZ(k * 2 + 1, x, Math.min(bottom, y - 0.06), z); k++;
    };
    for (let i = 0; i < R - 1; i++) put(i, 0);
    for (let j = 0; j < R - 1; j++) put(R - 1, j);
    for (let i = R - 1; i > 0; i--) put(i, R - 1);
    for (let j = R - 1; j >= 0; j--) put(0, j);
    pos.needsUpdate = true;
    this.skirt.geometry.computeVertexNormals();
    this.skirt.geometry.computeBoundingSphere();
  }

  /** Esconde o chão/grade do núcleo sob o terreno e copia a grade para o shader do relevo. */
  _syncWorld() {
    const sc = _app?.scenes;
    if (!sc) return;
    if (sc.ground) {
      sc.ground.position.y = this.hOffset - 0.08;
      sc.ground.visible = false;
      if (this.apron && sc.groundMat) { this.apron.material.color.copy(sc.groundMat.color); this.apron.visible = sc.groundMat.visible !== false; }
    }
    const gm = sc.gridMat?.uniforms;
    const g = _app.store?.scene?.grid || {};
    const want = g.type !== 'none' && g.show !== false;
    if (gm && sc.grid) {
      GRID_U.uGridCell.value = gm.cell.value;
      GRID_U.uGridColor.value.copy(gm.color.value);
      GRID_U.uGridOpacity.value = want ? gm.opacity.value * 0.75 : 0;   // (já vem atenuada pela neve e pelo breu: mods/nature.js)
      GRID_U.uGridSnow.value = Math.min(1, (_app.groundCover?.snowAmount || 0) * 2);
      GRID_U.uGridOff.value.set(sc.grid.position.x, sc.grid.position.z);
      GRID_U.uGridFade.value.set(gm.fadeCenter.value.x, gm.fadeCenter.value.z, gm.fadeDist.value);
      sc.grid.visible = false;
    }
  }

  _restoreWorld() {
    const sc = _app?.scenes;
    if (!sc || (sc.viewsOf?.('terrain') || []).some(v => v !== this)) return;
    if (sc.ground) { sc.ground.position.y = -0.004; sc.ground.visible = true; }
    const g = _app.store?.scene?.grid || {};
    if (sc.grid) sc.grid.visible = g.type !== 'none' && g.show !== false;
  }

  _makeMaterial() {
    // As 4 camadas (cor e relevo) vão em DUAS texturas-array (sampler2DArray) em vez de 8 texturas soltas:
    // o terreno usa 3 unidades de textura em vez de 9. Antes, sombras de luzes + clima + mapa de ambiente
    // passavam do limite de 16 unidades da GPU (ANGLE/D3D11) e o programa do terreno não ligava — o chão
    // sumia e aparecia o céu por baixo ("chão branco"). Ver layerArrays().
    const arr = layerArrays();
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    const self = this;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, {
        uSplat: { value: self.splatTex }, uTMin: { value: self.tMin }, uTSize: { value: self.tSize },
        uLA: { value: arr.color }, uNA: { value: arr.normal },
        uScale: { value: arr.scales }, uRough: { value: new THREE.Vector4(...LAYER_ROUGH) },
      });
      sh.vertexShader = 'varying vec3 vTW;\nvarying vec3 vTN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n  vTW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vTN = normalize(mat3(modelMatrix) * objectNormal);');
      Object.assign(sh.uniforms, BURN_U);
      sh.fragmentShader = `
        uniform sampler2D uSplat;
        uniform sampler2DArray uLA, uNA;
        uniform vec2 uTMin; uniform float uTSize; uniform vec4 uScale; uniform vec4 uRough;
        varying vec3 vTW; varying vec3 vTN;
        ${GRID_GLSL}
        ${BURN_GLSL}
        float tLum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
      ` + sh.fragmentShader
        .replace('#include <map_fragment>', `
          vec2 tSuv = (vTW.xz - uTMin) / uTSize;
          vec4 tSp = texture2D(uSplat, tSuv);
          tSp /= max(dot(tSp, vec4(1.0)), 0.001);
          vec2 tw = vTW.xz;
          vec4 c0 = texture(uLA, vec3(tw / uScale.x, 0.0)), c1 = texture(uLA, vec3(tw / uScale.y, 1.0)), c2 = texture(uLA, vec3(tw / uScale.z, 2.0)), c3 = texture(uLA, vec3(tw / uScale.w, 3.0));
          // mistura por altura (transições mais naturais que um fade linear)
          vec4 tH = vec4(tLum(c0.rgb), tLum(c1.rgb), tLum(c2.rgb) * 1.4, tLum(c3.rgb));
          vec4 w4 = tSp * (0.35 + tH);
          float wMax = max(max(w4.x, w4.y), max(w4.z, w4.w));
          w4 = max(w4 - (wMax - 0.22), 0.0);
          w4 /= max(dot(w4, vec4(1.0)), 0.0001);
          vec3 tCol = c0.rgb * w4.x + c1.rgb * w4.y + c2.rgb * w4.z + c3.rgb * w4.w;
          // variação em grande escala (quebra a repetição)
          float tMac = texture(uLA, vec3(tw / (uScale.y * 11.3), 1.0)).g * 0.6 + texture(uLA, vec3(tw / (uScale.x * 7.1), 0.0)).g * 0.4;
          tCol *= 0.8 + 0.4 * tMac;
          diffuseColor.rgb *= tCol;
          // V5 (47): chão queimado (carvão com manchas de cinza) onde o fogo passou — máscara do incêndio
          vec3 tBurn = vttBurnAt(vTW.xz);
          if (tBurn.r > 0.004) {
            float chr = smoothstep(0.05, 0.75, tBurn.r + (vttBN(vTW.xz * 1.7) - 0.5) * 0.25);
            vec3 ash = mix(vec3(0.03, 0.027, 0.024), vec3(0.17, 0.165, 0.155), smoothstep(0.55, 0.95, vttBN(vTW.xz * 4.3 + 7.0) * 0.6 + vttBN(vTW.xz * 11.0) * 0.4) * tBurn.b);
            diffuseColor.rgb = mix(diffuseColor.rgb, ash, chr * 0.94);
          }
        `)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          // brasa no chão enquanto queima (cintila)
          if (tBurn.g > 0.004) { float eb = vttBN(vTW.xz * 3.7 + vec2(uFireTime * 0.9, -uFireTime * 0.5)); totalEmissiveRadiance += vec3(1.0, 0.3, 0.05) * tBurn.g * (0.12 + 2.2 * eb * eb * eb); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * dot(w4, uRough);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            vec3 tn = (texture(uNA, vec3(tw / uScale.x, 0.0)).xyz * 2.0 - 1.0) * w4.x + (texture(uNA, vec3(tw / uScale.y, 1.0)).xyz * 2.0 - 1.0) * w4.y
                    + (texture(uNA, vec3(tw / uScale.z, 2.0)).xyz * 2.0 - 1.0) * w4.z + (texture(uNA, vec3(tw / uScale.w, 3.0)).xyz * 2.0 - 1.0) * w4.w;
            vec3 Nw = normalize(vTN);
            vec3 Tw = normalize(vec3(1.0, 0.0, 0.0) - Nw * Nw.x);
            vec3 Bw = cross(Tw, Nw);
            vec3 nW = normalize(Tw * tn.x * 0.8 + Bw * tn.y * 0.8 + Nw * max(tn.z, 0.25));
            normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
          }`)
        .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, uGridColor, vttGridA(vTW));\n#include <opaque_fragment>');
      Object.assign(sh.uniforms, GRID_U);
      patchSurfaceShader(sh, m);
      patchToonShader(sh, m);
      patchHoleShader(sh, 'vTW'); // V5 (S): chão recortado sob a água funda (bacia real visível)
    };
    m.customProgramCacheKey = () => 'vtt-terrain-4';
    return m;
  }

  // ---------------------------------------------------------------- grama
  _buildGrass(gs) {
    this._disposeGrass();
    this.grassCfg = { enabled: true, density: 22, height: 0.35, width: 1, color: '#4c7a31', colorVariance: 0.25, wind: 0.6, flowers: 0.05, flowerColors: DEFAULT_FLOWERS, ...gs };
    this.grassGroup = new THREE.Group();
    this.grassGroup.name = 'grass';
    this.grassGroup.userData.noAO = true;
    this.grassGroup.userData.noDepth = true;
    this.root.add(this.grassGroup);
    this.gch = new Map();      // blocos ativos (perto da câmera): chave → { cx, cz, mesh, flower, count, center }
    this._gPool = [];          // malhas livres para reaproveitar
    this._gScan = null;
    this._ngInit();
    const n = Math.max(1, Math.ceil(this.size / CHUNK));
    this.chunkSize = this.size / n; this.chunksPerSide = n;
    this._buildFlowerPatches(this.grassCfg.flowerPatches); // V8 (B2): clareiras de flores (só se o mapa mandar)
    if (!this.grassCfg.enabled || !(this.grassCfg.density > 0)) return;
    const terr = { heightTex: this.heightTex, splatTex: this.splatTex, tMin: this.tMin, tSize: this.tSize, hRange: this.hRange, hOffset: this.hOffset };
    const gc = this.grassCfg;
    this.grassMat = makeGrassMaterial({ color: gc.color, height: gc.height, wind: gc.wind, variance: gc.colorVariance, width: gc.width ?? 1, fadeDist: 70, terrain: terr });
    this.flowerMat = (gc.flowers || 0) > 0 ? makeGrassMaterial({ color: gc.color, height: gc.height, wind: gc.wind, variance: gc.colorVariance, fadeDist: 60, terrain: terr, flower: true, flowerColors: gc.flowerColors }) : null;
    const cs = this.chunkSize;
    this._gCap = Math.ceil(cs * cs * Math.min(80, gc.density) * 1.05);
    // blocos perto do foco já na construção (o resto entra aos poucos no tick)
    const cam = this.ctx?.engine?.camera?.position;
    if (cam) this._grassScan(cam, 64);
  }

  // ---------------------------------------------------------------- manchas de flores no solo (V8 B2)
  /** Clareiras de flores no chão. list = [{ x, z, r, colors: [hex] }] (vem de grass.flowerPatches; ausente = nada).
   *  Uma malha só para todas as manchas (1 desenho): leque colorido no chão (de cima, vira mancha) + flores com caule
   *  e cabeça (de perto). Cor por vértice, material MeshStandard igual ao das flores de campo (mesmo programa).
   *  Só onde há grama (máscara > 50 %, camada de grama, sem água, buraco ou área sem grama). */
  _buildFlowerPatches(list) {
    this._disposeFlowerPatches();
    if (!Array.isArray(list) || !list.length) return;
    const pos = [], col = [], nor = [];
    const GRASS = new THREE.Color(this.grassCfg?.color || '#4c7a31'), STEM = new THREE.Color('#3d6b2a');
    const V = (q, c) => [q[0], q[1], q[2], c.r, c.g, c.b];
    const emit = v => { pos.push(v[0], v[1], v[2]); col.push(v[3], v[4], v[5]); nor.push(0, 1, 0); };
    // triângulos nos dois sentidos: a malha aparece de qualquer lado sem material de face dupla
    const tri = (a, b, c) => { emit(a); emit(b); emit(c); emit(a); emit(c); emit(b); };
    const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
    for (const p of list) {
      const cx = +p.x, cz = +p.z, R0 = Math.min(9, Math.max(2, +p.r || 5));
      if (!this._flowerSpotOk(cx, cz)) continue; // centro sem grama (estrada, água, casa): pula a mancha inteira
      const cols = (p.colors?.length ? p.colors : ['#ff2a1a']).map(h => new THREE.Color(h));
      const at = (rr, a, y0) => { const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; return [x, (this.surfaceHeightAt(x, z) ?? 0) + y0, z]; };
      // leque em 3 anéis: miolo na cor-base da mancha, anel médio com a cor do setor misturada com grama, borda = grama
      // (cores graduais: sem listras de setor fortes)
      const SEG = 16, r1 = R0 * 0.4, r2 = R0 * 0.75, base = cols[0];
      for (let s = 0; s < SEG; s++) {
        const a0 = s / SEG * Math.PI * 2, a1 = (s + 1) / SEG * Math.PI * 2;
        const cm = new THREE.Color().copy(cols[s % cols.length]).lerp(GRASS, 0.35);
        const p0 = at(0, 0, 0.035), q1a = at(r1, a0, 0.035), q1b = at(r1, a1, 0.035), q2a = at(r2, a0, 0.035), q2b = at(r2, a1, 0.035), q3a = at(R0, a0, 0.035), q3b = at(R0, a1, 0.035);
        tri(V(p0, base), V(q1a, base), V(q1b, base));
        quad(V(q1a, base), V(q2a, cm), V(q2b, cm), V(q1b, base));
        quad(V(q2a, cm), V(q3a, GRASS), V(q3b, GRASS), V(q2b, cm));
      }
      // flores: caule fino + cabeça (losango visto de cima) + faixa vertical (visto de lado); posições deterministas
      let sd = (Math.floor(cx * 97 + cz * 31) >>> 0) % 2147483646 + 1;
      const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      const nF = Math.min(70, Math.round(R0 * R0 * 1.6));
      for (let k = 0, t = 0; k < nF && t < nF * 4; t++) {
        const d = Math.sqrt(rnd()) * R0 * 0.92, b = rnd() * Math.PI * 2;
        const x = cx + Math.cos(b) * d, z = cz + Math.sin(b) * d;
        if (!this._flowerSpotOk(x, z)) continue;
        k++;
        const y0 = this.surfaceHeightAt(x, z) ?? 0;
        const hgt = 0.26 + rnd() * 0.16, yaw = rnd() * Math.PI, fc = cols[(rnd() * cols.length) | 0];
        const hx = Math.cos(yaw) * 0.012, hz = Math.sin(yaw) * 0.012;
        quad(V([x - hx, y0, z - hz], STEM), V([x + hx, y0, z + hz], STEM), V([x + hx, y0 + hgt, z + hz], STEM), V([x - hx, y0 + hgt, z - hz], STEM));
        const hy = y0 + hgt + 0.02, hr = 0.05 + rnd() * 0.02, ex = Math.cos(yaw + Math.PI / 2) * hr, ez = Math.sin(yaw + Math.PI / 2) * hr;
        quad(V([x - hr, hy, z], fc), V([x, hy, z - hr], fc), V([x + hr, hy, z], fc), V([x, hy, z + hr], fc));
        quad(V([x - ex, hy - hr * 0.7, z - ez], fc), V([x + ex, hy - hr * 0.7, z + ez], fc), V([x + ex, hy + hr * 0.7, z + ez], fc), V([x - ex, hy + hr * 0.7, z - ez], fc));
      }
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, vcol(0.9, 0)); // compartilhado: não é descartado com a malha
    mesh.name = 'flowerPatches'; mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData.noAO = true;
    this.patchMesh = mesh;
    this.root.add(mesh);
  }

  /** Ponto onde cabe flor: grama na máscara (não cortada), camada de grama, fora de água, buraco e áreas sem grama. */
  _flowerSpotOk(x, z) {
    const st = this.step, R = this.res;
    const si = clampN(Math.round((x - this.minX) / st), 0, R - 1) + clampN(Math.round((z - this.minZ) / st), 0, R - 1) * R;
    if (this.gmask[si] / G_DEF < 0.5) return false;
    if (this._layerWeightAt(x, z, 0) < 0.5) return false;
    if (this._ng?.length && this._ng.some(q => noGrassHit(q, x, z))) return false;
    const gy = this.surfaceHeightAt(x, z) ?? 0;
    return !holeAtCPU(x, z, gy) && !waterCoverAt(x, z, gy);
  }

  _disposeFlowerPatches() {
    if (!this.patchMesh) return;
    this.patchMesh.removeFromParent();
    this.patchMesh.geometry.dispose();
    this.patchMesh = null;
  }

  /** Bloco de grama ativo (malha do estoque ou nova) e preenchido. */
  _activateG(key) {
    const n = this.chunksPerSide, cs = this.chunkSize;
    const cx = key % n, cz = (key / n) | 0;
    let pm = this._gPool.pop();
    if (!pm) {
      const mesh = makeGrassMesh(this.grassMat, this._gCap);
      pm = { mesh, flower: this.flowerMat ? makeFlowerMesh(mesh, this.flowerMat) : null };
    }
    const ch = { key, cx, cz, mesh: pm.mesh, flower: pm.flower, count: 0, center: new THREE.Vector3(this.minX + (cx + 0.5) * cs, 0, this.minZ + (cz + 0.5) * cs) };
    this.gch.set(key, ch);
    this.grassGroup.add(ch.mesh);
    if (ch.flower) this.grassGroup.add(ch.flower);
    this._fillChunk(ch);
    return ch;
  }

  _releaseG(key, ch) {
    this.gch.delete(key);
    ch.mesh.removeFromParent();
    ch.flower?.removeFromParent();
    if (this._gPool.length < 48) this._gPool.push({ mesh: ch.mesh, flower: ch.flower });
    else { ch.mesh.geometry.dispose(); ch.flower?.geometry.dispose(); }
  }

  /** Ativa os blocos dentro do raio (mais perto primeiro, até `budget`) e solta os que ficaram longe. */
  _grassScan(cam, budget = 2) {
    if (!this.grassMat) return 0;
    const n = this.chunksPerSide, cs = this.chunkSize, R = GRASS_R;
    for (const [key, ch] of this.gch) if (Math.hypot(ch.center.x - cam.x, ch.center.z - cam.z) > R + cs) this._releaseG(key, ch);
    const c0 = clampN(Math.floor((cam.x - R - this.minX) / cs), 0, n - 1), c1 = clampN(Math.floor((cam.x + R - this.minX) / cs), 0, n - 1);
    const r0 = clampN(Math.floor((cam.z - R - this.minZ) / cs), 0, n - 1), r1 = clampN(Math.floor((cam.z + R - this.minZ) / cs), 0, n - 1);
    const want = [];
    for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) {
      const key = cz * n + cx;
      if (this.gch.has(key)) continue;
      const d = Math.hypot(this.minX + (cx + 0.5) * cs - cam.x, this.minZ + (cz + 0.5) * cs - cam.z);
      if (d <= R) want.push([d, key]);
    }
    want.sort((a, b) => a[0] - b[0]);
    let made = 0;
    for (const [, key] of want) { if (made >= budget) break; this._activateG(key); made++; }
    return want.length - made; // ainda faltam
  }

  /** Espalha lâminas no bloco só onde há grama (probabilidade = peso da camada × máscara), fora de pisos/casas. */
  _fillChunk(ch) {
    const cs = this.chunkSize;
    const geo = ch.mesh.geometry;
    const off = geo.getAttribute('aOffset'), rnd = geo.getAttribute('aRand');
    const cap = ch.mesh.userData.capacity;
    const density = Math.min(80, this.grassCfg.density);
    const tries = Math.min(cap, Math.ceil(cs * cs * density));
    const r = rng((ch.cx + 1) * 73856093 ^ (ch.cz + 1) * 19349663);
    const x0 = this.minX + ch.cx * cs, z0 = this.minZ + ch.cz * cs;
    // retângulos sem grama que tocam este bloco
    const ng = this._ng.length ? this._ng.filter(q => q.x1 > x0 && q.x0 < x0 + cs && q.z1 > z0 && q.z0 < z0 + cs) : null;
    const R = this.res, st = this.step;
    let n = 0, ymin = Infinity, ymax = -Infinity;
    for (let k = 0; k < tries && n < cap; k++) {
      const x = x0 + r() * cs, z = z0 + r() * cs;
      const gw = this._layerWeightAt(x, z, 0);
      const a = r(), b = r(), c = r(), d = r(), keep = r();
      const si = clampN(Math.round((x - this.minX) / st), 0, R - 1) + clampN(Math.round((z - this.minZ) / st), 0, R - 1) * R;
      const gm = this.gmask[si] / G_DEF;
      if (gw < 0.12 || keep > gw * 1.25 * gm) continue;
      if (ng?.length && ng.some(q => noGrassHit(q, x, z))) continue;
      const gy = this.surfaceHeightAt(x, z) ?? 0;
      if (holeAtCPU(x, z, gy)) continue; // V5 (S): sem grama dentro da água funda
      if (waterCoverAt(x, z, gy)) continue; // V6 (item 4): nem em água rasa, mar, poça ou qualquer água acima do chão
      off.array[n * 2] = x; off.array[n * 2 + 1] = z;
      // altura local (📏): hScale = h·(0.55 + 0.9·y) no shader → ajusta y para multiplicar por kT
      const kT = this.gtall[si] / T_DEF;
      rnd.array[n * 4] = a; rnd.array[n * 4 + 1] = kT === 1 ? b : (kT * (0.55 + 0.9 * b) - 0.55) / 0.9; rnd.array[n * 4 + 2] = c; rnd.array[n * 4 + 3] = d;
      const y = gy;
      if (y < ymin) ymin = y; if (y > ymax) ymax = y;
      n++;
    }
    ch.count = n;
    geo.instanceCount = n;
    off.needsUpdate = true; rnd.needsUpdate = true;
    if (!isFinite(ymin)) { ymin = 0; ymax = 0; }
    ch.center.y = (ymin + ymax) / 2;
    const hgt = (this.grassCfg.height || 0.35) * 3;
    geo.boundingSphere = new THREE.Sphere(ch.center.clone(), Math.hypot(cs, cs) / 2 + (ymax - ymin) / 2 + hgt + 1);
    ch.mesh.visible = n > 0;
    if (ch.flower) { ch.flower.geometry.boundingSphere = geo.boundingSphere; ch.flower.geometry.instanceCount = 0; }
  }

  _applyGrassSettings(gs) {
    const prev = this.grassCfg || {};
    const next = { ...prev, ...gs };
    const rebuild = next.enabled !== prev.enabled || next.density !== prev.density || (next.flowers > 0) !== (prev.flowers > 0);
    if (!rebuild && next.flowerPatches !== prev.flowerPatches) this._buildFlowerPatches(next.flowerPatches); // V8 (B2)
    if (rebuild || !this.grassMat) { this._buildGrass(next); return; }
    this.grassCfg = next;
    const look = { color: next.color, height: next.height, wind: next.wind, variance: next.colorVariance, width: next.width, flowerColors: next.flowerColors };
    setGrassLook(this.grassMat, look);
    if (this.flowerMat) setGrassLook(this.flowerMat, look);
  }

  /** Tokens que dobram a grama (compartilhado com toda grama). */
  setTokens(list) { setGrassTokens(list); }

  // ---------------------------------------------------------------- sem grama sob pisos e construções (V5, 45)
  _ngInit() {
    this._ngById.clear();
    const ents = _app?.store?.scene?.entities;
    if (ents) for (const e of Object.values(ents)) { const q = noGrassRect(e); if (q) this._ngById.set(e.id, q); }
    this._ng = [...this._ngById.values()];
  }

  /** Uma entidade mudou/apareceu (e) ou sumiu (id): refaz a grama só nos blocos tocados. */
  _ngUpdate(e, removedId = null) {
    const id = e?.id ?? removedId;
    if (!id) return;
    const old = this._ngById.get(id) || null;
    const nq = e ? noGrassRect(e) : null;
    if (!old && !nq) return;
    if (old && nq && old.key === nq.key) return;
    if (nq) this._ngById.set(id, nq); else this._ngById.delete(id);
    this._ng = [...this._ngById.values()];
    for (const q of [old, nq]) if (q) this._markChunksXZ(q.x0, q.z0, q.x1, q.z1);
  }

  // ---------------------------------------------------------------- amostragem
  _idx(i, j) { return j * this.res + i; }

  /** Altura (m) bilinear no ponto, ou null fora do terreno. */
  surfaceHeightAt(x, z) {
    const fx = (x - this.minX) / this.step, fz = (z - this.minZ) / this.step;
    if (fx < 0 || fz < 0 || fx > this.res - 1 || fz > this.res - 1) return null;
    const i = Math.min(this.res - 2, Math.floor(fx)), j = Math.min(this.res - 2, Math.floor(fz));
    const tx = fx - i, tz = fz - j;
    const H = this.heights, R = this.res;
    const a = H[j * R + i], b = H[j * R + i + 1], c = H[(j + 1) * R + i], d = H[(j + 1) * R + i + 1];
    return this._y(a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz);
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = this.step;
    const hl = this.surfaceHeightAt(x - e, z) ?? 0, hr = this.surfaceHeightAt(x + e, z) ?? 0;
    const hd = this.surfaceHeightAt(x, z - e) ?? 0, hu = this.surfaceHeightAt(x, z + e) ?? 0;
    return out.set(hl - hr, 2 * e, hd - hu).normalize();
  }

  _layerWeightAt(x, z, k) {
    const i = Math.round((x - this.minX) / this.step), j = Math.round((z - this.minZ) / this.step);
    if (i < 0 || j < 0 || i >= this.res || j >= this.res) return 0;
    const p = (j * this.res + i) * 4;
    const s = this.splat[p] + this.splat[p + 1] + this.splat[p + 2] + this.splat[p + 3];
    return s > 0 ? this.splat[p + k] / s : 0;
  }

  /** Camada dominante no ponto: 'grass' | 'dirt' | 'stone' | 'sand' (null fora). */
  surfaceTypeAt(x, z) {
    const i = Math.round((x - this.minX) / this.step), j = Math.round((z - this.minZ) / this.step);
    if (i < 0 || j < 0 || i >= this.res || j >= this.res) return null;
    const p = (j * this.res + i) * 4;
    let best = 0;
    for (let k = 1; k < 4; k++) if (this.splat[p + k] > this.splat[p + best]) best = k;
    return LAYER_IDS[best];
  }

  // ---------------------------------------------------------------- raycast (marcha no campo de alturas)
  _raycast(raycaster, intersects, obj) {
    const ray = raycaster.ray;
    const yMin = this.hOffset - 0.05, yMax = this.hRange + this.hOffset + 0.05;
    const bmin = [this.minX, yMin, this.minZ], bmax = [this.minX + this.size, yMax, this.minZ + this.size];
    const o = [ray.origin.x, ray.origin.y, ray.origin.z], d = [ray.direction.x, ray.direction.y, ray.direction.z];
    let t0 = 0, t1 = Infinity;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < bmin[a] || o[a] > bmax[a]) return; continue; }
      let ta = (bmin[a] - o[a]) / d[a], tb = (bmax[a] - o[a]) / d[a];
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) return;
    }
    const stepT = this.step * 0.5;
    const p = new THREE.Vector3();
    const f = t => { ray.at(t, p); const hh = this.surfaceHeightAt(p.x, p.z); return hh === null ? 1 : p.y - hh; };
    let prevT = t0, prevF = f(t0);
    if (prevF < 0) return; // começa abaixo do chão
    for (let t = t0 + stepT; t <= t1 + stepT; t += stepT) {
      const tt = Math.min(t, t1);
      const ft = f(tt);
      if (ft <= 0) {
        let a = prevT, b = tt;
        for (let k = 0; k < 10; k++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; }
        const hitT = b;
        if (hitT < raycaster.near || hitT > raycaster.far) return;
        const point = ray.at(hitT, new THREE.Vector3());
        point.y = this.surfaceHeightAt(point.x, point.z) ?? point.y;
        intersects.push({ distance: hitT, point, object: obj, face: { a: 0, b: 0, c: 0, normal: this.normalAt(point.x, point.z), materialIndex: 0 }, faceIndex: 0 });
        return;
      }
      prevT = tt; prevF = ft;
      if (tt >= t1) break;
    }
  }

  // ---------------------------------------------------------------- pincel
  /**
   * Aplica o pincel. mode: 'paint'|'raise'|'lower'|'smooth'|'flatten'|'cut'|'grow'|'tall'|'short';
   * layer (paint): 'grass'|'dirt'|'stone'|'sand'. Retorna Set de chaves de blocos alterados ('i_j').
   */
  applyBrush({ x, z, radius = 3, strength = 0.5, mode = 'paint', layer = 'grass', relief = true, target = null }) {
    const R = this.res, st = this.step;
    const r = Math.max(st, radius);
    const i0 = Math.max(0, Math.floor((x - r - this.minX) / st)), i1 = Math.min(R - 1, Math.ceil((x + r - this.minX) / st));
    const j0 = Math.max(0, Math.floor((z - r - this.minZ) / st)), j1 = Math.min(R - 1, Math.ceil((z + r - this.minZ) / st));
    if (i0 > i1 || j0 > j1) return new Set();
    const k = Math.max(0, LAYER_IDS.indexOf(layer));
    const H = this.heights, S = this.splat;
    const s = Math.max(0, Math.min(1, strength));
    const grassOnly = mode === 'cut' || mode === 'grow' || mode === 'tall' || mode === 'short';
    // cópia local para suavizar sem viés de ordem
    let copy = null;
    if (mode === 'smooth') {
      copy = new Float32Array((i1 - i0 + 3) * (j1 - j0 + 3));
      const cw = i1 - i0 + 3;
      for (let j = j0 - 1; j <= j1 + 1; j++) for (let i = i0 - 1; i <= i1 + 1; i++) {
        const ci = Math.min(R - 1, Math.max(0, i)), cj = Math.min(R - 1, Math.max(0, j));
        copy[(j - j0 + 1) * cw + (i - i0 + 1)] = H[cj * R + ci];
      }
    }
    const flatT = target ?? (() => { const y = this.surfaceHeightAt(x, z); return y === null ? BASE_H : (y - this.hOffset) / this.hRange; })();
    let touched = false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = this.minX + i * st, pz = this.minZ + j * st;
      const dd = Math.hypot(px - x, pz - z);
      if (dd > r) continue;
      const fall = 0.5 + 0.5 * Math.cos(Math.PI * dd / r);
      const w = fall * s;
      const idx = j * R + i;
      touched = true;
      if (mode === 'paint') {
        const p = idx * 4;
        const add = w * 255 * 0.45;
        S[p + k] = Math.min(255, S[p + k] + add);
        let others = 0;
        for (let q = 0; q < 4; q++) if (q !== k) others += S[p + q];
        const room = 255 - S[p + k];
        if (others > room && others > 0) { const f = room / others; for (let q = 0; q < 4; q++) if (q !== k) S[p + q] = Math.floor(S[p + q] * f); }
        // pintar grama repõe a grama cortada
        if (layer === 'grass') this.gmask[idx] = Math.min(G_DEF, this.gmask[idx] + w * 255);
        if (relief) {
          // estrada com leve relevo: terra com sulcos/irregular, pedra levemente elevada, areia lisa
          const n = vnoise(px * 1.9, pz * 1.9) - 0.5;
          if (layer === 'dirt') H[idx] += w * (n * 0.0035 - 0.0008);
          else if (layer === 'stone') H[idx] += w * (0.0009 + n * 0.0012);
          else if (layer === 'sand') H[idx] += (BASE_H + n * 0.002 - H[idx]) * w * 0.05;
        }
      } else if (mode === 'raise') H[idx] += w * 0.012;
      else if (mode === 'lower') H[idx] -= w * 0.012;
      else if (mode === 'smooth') {
        const cw = i1 - i0 + 3, ci = (j - j0 + 1) * cw + (i - i0 + 1);
        const avg = (copy[ci - 1] + copy[ci + 1] + copy[ci - cw] + copy[ci + cw] + copy[ci] * 2) / 6;
        H[idx] += (avg - H[idx]) * w * 0.6;
      } else if (mode === 'flatten') H[idx] += (flatT - H[idx]) * w * 0.4;
      else if (mode === 'platform') {
        // V5 (S): plataforma/fosso — altura FIXA com borda íngreme (parede de terra), não um morro arredondado
        const hard = dd <= r * 0.8 ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * (dd - r * 0.8) / (r * 0.2));
        H[idx] += (flatT - H[idx]) * hard * Math.max(0.35, s);
      }
      else if (mode === 'cut') this.gmask[idx] = Math.max(0, this.gmask[idx] - w * 255 * 0.6);
      else if (mode === 'grow') this.gmask[idx] = Math.min(G_DEF, this.gmask[idx] + w * 255 * 0.6);
      else if (mode === 'tall') this.gtall[idx] = Math.min(255, this.gtall[idx] + w * 30);
      else if (mode === 'short') this.gtall[idx] = Math.max(13, this.gtall[idx] - w * 30);
      H[idx] = Math.max(0, Math.min(1, H[idx]));
    }
    if (!touched) return new Set();
    if (grassOnly) return this._commitGrass(i0, j0, i1, j1);
    return this._commitRegion(i0, j0, i1, j1, mode === 'paint');
  }

  /** Mudança só da grama (máscara/altura): marca blocos sincronizados e refaz a grama da região. */
  _commitGrass(i0, j0, i1, j1) {
    const keys = this._tileKeys(i0, j0, i1, j1);
    for (const k of keys) this._localDirty.add(k);
    this._markChunks(i0, j0, i1, j1);
    return keys;
  }

  _tileKeys(i0, j0, i1, j1) {
    const keys = new Set();
    for (let tj = Math.floor(j0 / TILE); tj <= Math.floor(j1 / TILE); tj++)
      for (let ti = Math.floor(i0 / TILE); ti <= Math.floor(i1 / TILE); ti++) keys.add(ti + '_' + tj);
    return keys;
  }

  /** Sobe para a GPU só as linhas alteradas (depois da 1ª subida completa). */
  _texRows(tex, i0, j0, i1, j1) {
    if (tex.userData.vttReady && (j1 - j0 + 1) * (i1 - i0 + 1) < this.res * this.res * 0.25) {
      const R = this.res, n = (i1 - i0 + 1) * 4;
      for (let j = j0; j <= j1; j++) tex.addUpdateRange((j * R + i0) * 4, n); // (unidades de 4: ver WebGLTextures)
    } else tex.clearUpdateRanges();
    tex.needsUpdate = true;
  }

  /** Propaga a alteração de uma região para GPU, malha, grama e marca blocos sujos. */
  _commitRegion(i0, j0, i1, j1, splatChanged) {
    const R = this.res;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const idx = j * R + i;
      this.heightU8[idx] = Math.round(this.heights[idx] * 255);
    }
    this._texRows(this.heightTex, i0, j0, i1, j1);
    if (splatChanged) this._texRows(this.splatTex, i0, j0, i1, j1);
    // blocos da malha que tocam a região (+1 amostra por causa das normais)
    const a0 = i0 - 1, a1 = i1 + 1, b0 = j0 - 1, b1 = j1 + 1;
    for (const ch of this.rchunks || []) {
      if (ch.i0 > a1 || ch.i0 + ch.nx < a0 || ch.j0 > b1 || ch.j0 + ch.nz < b0) continue;
      this._fillRChunk(ch);
    }
    this._boundsDirty = true;
    const keys = this._tileKeys(i0, j0, i1, j1);
    for (const k of keys) this._localDirty.add(k);
    if (splatChanged) this._markChunks(i0, j0, i1, j1);
    if (i0 === 0 || j0 === 0 || i1 >= R - 1 || j1 >= R - 1) this._updateSkirt();
    return keys;
  }

  _markChunks(i0, j0, i1, j1) {
    const x0 = this.minX + i0 * this.step, x1 = this.minX + i1 * this.step, z0 = this.minZ + j0 * this.step, z1 = this.minZ + j1 * this.step;
    this._markChunksXZ(x0, z0, x1, z1);
  }

  _markChunksXZ(x0, z0, x1, z1) {
    if (!this.gch?.size) return;
    const cs = this.chunkSize, n = this.chunksPerSide;
    for (let cz = Math.max(0, Math.floor((z0 - this.minZ) / cs)); cz <= Math.min(n - 1, Math.floor((z1 - this.minZ) / cs)); cz++)
      for (let cx = Math.max(0, Math.floor((x0 - this.minX) / cs)); cx <= Math.min(n - 1, Math.floor((x1 - this.minX) / cs)); cx++) {
        const key = cz * n + cx;
        if (this.gch.has(key)) this._dirtyChunks.add(key);
      }
  }

  /** Preenche tudo com uma camada (retorna todos os blocos). */
  fillLayer(layer = 'grass') {
    this._applyOp({ op: 'fill', layer });
    if (layer === 'grass') this.gmask.fill(G_DEF);
    for (const ch of this.gch?.keys() || []) this._dirtyChunks.add(ch);
    return this._commitRegion(0, 0, this.res - 1, this.res - 1, true);
  }

  /** Aplaina todo o relevo para o nível do chão. */
  flattenAll() {
    this.heights.fill(BASE_H);
    return this._commitRegion(0, 0, this.res - 1, this.res - 1, false);
  }

  /**
   * V8 (C3): escava o leito de uma água (lago, rio, pântano) no relevo — baixa `heights` dentro do contorno até
   * `nível − profundidade` com o MESMO perfil de margem do leito virtual (engine/water.js waterInfo: rampa suave + ruído),
   * só para baixo (nunca ergue). A areia/terra substitui a grama no leito. Devolve a região alterada ou null.
   */
  _carveRaw(w) {
    if (!w?.position || w.infinite || waterShape(w) === 'ocean') return null;
    const level = w.position[1], depth = Math.max(0, Number(w.depth) || 0);
    if (depth <= 0.05) return null;
    const box = waterWorldBox(w);
    if (!box) return null;
    const R = this.res, st = this.step, H = this.heights, S = this.splat;
    const i0 = Math.max(0, Math.floor((box[0] - this.minX) / st) - 1), i1 = Math.min(R - 1, Math.ceil((box[2] - this.minX) / st) + 1);
    const j0 = Math.max(0, Math.floor((box[1] - this.minZ) / st) - 1), j1 = Math.min(R - 1, Math.ceil((box[3] - this.minZ) / st) + 1);
    if (i0 > i1 || j0 > j1) return null;
    const hr = this.hRange, ho = this.hOffset;
    let n = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const info = waterInfo(w, this.minX + i * st, this.minZ + j * st);
      if (!info || !(info.bed > 0.001)) continue;
      const idx = j * R + i, target = level - info.bed;
      if (target >= H[idx] * hr + ho - 0.004) continue;
      H[idx] = clampN((target - ho) / hr, 0, 1);
      const p = idx * 4, k = info.bed < 0.8 ? 3 : 1; // areia na margem rasa, terra no fundo
      S[p] = S[p + 1] = S[p + 2] = S[p + 3] = 0; S[p + k] = 255;
      this.gmask[idx] = 0;
      n++;
    }
    return n ? { i0, j0, i1, j1, n } : null;
  }

  /** V8 (C3): escava o leito da água `w` e sobe a região para a GPU/malha. Devolve o Set de blocos alterados (para encodeTiles). */
  carveWater(w) {
    const r = this._carveRaw(w);
    if (!r) return new Set();
    this._lastCarve = r;
    return this._commitRegion(r.i0, r.j0, r.i1, r.j1, true);
  }

  _applyOp(op) {
    if (!op) return;
    if (op.op === 'carve') { this._carveRaw(op.water); return; } // V8 (C3): operação de escavar (dados apenas; quem chama sobe tudo)
    if (op.op === 'fill') {
      const k = Math.max(0, LAYER_IDS.indexOf(op.layer || 'grass'));
      for (let p = 0; p < this.splat.length; p += 4) { this.splat[p] = this.splat[p + 1] = this.splat[p + 2] = this.splat[p + 3] = 0; this.splat[p + k] = 255; }
    } else if (op.op === 'stroke' && Array.isArray(op.points)) {
      const radius = op.radius || 2;
      const pts = op.points;
      const sample = (x, z) => this._brushRaw({ x, z, radius, strength: op.strength ?? 0.8, mode: op.mode || 'paint', layer: op.layer || 'dirt', relief: op.relief !== false });
      if (pts.length === 1) sample(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
        const len = Math.hypot(bx - ax, bz - az);
        const n = Math.max(1, Math.ceil(len / (radius * 0.3)));
        for (let k = 0; k <= n; k++) sample(ax + (bx - ax) * k / n, az + (bz - az) * k / n);
      }
    }
  }

  /** Pincel das operações procedurais (dados apenas; quem chama sobe tudo depois). */
  _brushRaw(opts) {
    const keepC = this._commitRegion, keepG = this._commitGrass;
    this._commitRegion = () => new Set(); this._commitGrass = () => new Set();
    try { this.applyBrush(opts); } finally { this._commitRegion = keepC; this._commitGrass = keepG; }
  }

  // ---------------------------------------------------------------- sincronização
  _tileRange(key) {
    const [ti, tj] = key.split('_').map(Number);
    return { ti, tj, i0: ti * TILE, j0: tj * TILE };
  }

  /** Codifica blocos → { 'tiles.i_j': { h, s, g? } } (e lembra o que foi enviado). */
  encodeTiles(keys) {
    const out = {};
    for (const key of keys) {
      const { ti, tj } = this._tileRange(key);
      const v = encodeTileFrom(this, ti, tj);
      out['tiles.' + key] = v;
      const q = this._inflight.get(key) || [];
      q.push({ sig: v.h + '|' + v.s + '|' + (v.g || ''), t: performance.now() });
      this._inflight.set(key, q);
      this._localDirty.delete(key);
    }
    return out;
  }

  _decodeTile(key, t) {
    if (!t || !/^\d+_\d+$/.test(key)) return;
    const { i0, j0 } = this._tileRange(key);
    const hb = t.h ? b64decode(t.h, TILE * TILE) : null;
    const sb = t.s ? b64decode(t.s, TILE * TILE * 4) : null;
    const gb = t.g ? b64decode(t.g, TILE * TILE * 2) : null;
    for (let jj = 0; jj < TILE; jj++) for (let ii = 0; ii < TILE; ii++) {
      const i = i0 + ii, j = j0 + jj;
      if (i >= this.res || j >= this.res) continue;
      const idx = j * this.res + i, q = jj * TILE + ii;
      // amostra sem dado (fora da área quando o bloco foi gravado — terreno ampliado depois): fica a base
      if (sb && sb[q * 4] + sb[q * 4 + 1] + sb[q * 4 + 2] + sb[q * 4 + 3] === 0) continue;
      if (hb) this.heights[idx] = hb[q] / 255;
      if (sb) for (let c = 0; c < 4; c++) this.splat[idx * 4 + c] = sb[q * 4 + c];
      if (gb) { this.gmask[idx] = gb[q * 2]; this.gtall[idx] = gb[q * 2 + 1] || T_DEF; }
    }
  }

  update(e, changes) {
    const prev = this.e;
    this.e = e;
    if (!changes) { this._build(e); return; }
    const keys = Object.keys(changes);
    if (keys.some(k => /^(size|center|res|maxHeight|ops|layers|tiles)$/.test(k) || /^(center|ops|layers)\./.test(k))) { this._build(e); return; }
    let any = false;
    for (const k of keys) {
      if (!k.startsWith('tiles.')) continue;
      const key = k.slice(6).split('.')[0];
      if (this._localDirty.has(key)) continue;          // temos edição local mais nova
      const t = e.tiles?.[key];
      if (!t) continue;
      // eco de um envio nosso (ou envio alheio anterior ao nosso, que o servidor sobrescreve): ignora
      const sig = t.h + '|' + t.s + '|' + (t.g || ''), now = performance.now();
      const q = (this._inflight.get(key) || []).filter(x => now - x.t < 10000);
      if (q.length) {
        const i = q.findIndex(x => x.sig === sig);
        if (i >= 0) q.splice(0, i + 1);
        if (q.length) this._inflight.set(key, q); else this._inflight.delete(key);
        continue;
      }
      this._inflight.delete(key);
      this._decodeTile(key, t);
      const { i0, j0 } = this._tileRange(key);
      const keep = this._localDirty.size;
      const i1 = Math.min(this.res - 1, i0 + TILE - 1), j1 = Math.min(this.res - 1, j0 + TILE - 1);
      this._commitRegion(i0, j0, i1, j1, true);
      this._markChunks(i0, j0, i1, j1);
      // edição remota não deve virar "suja" localmente
      if (this._localDirty.size !== keep || this._localDirty.has(key)) this._localDirty.delete(key);
      any = true;
    }
    if (keys.some(k => k === 'grass' || k.startsWith('grass.'))) this._applyGrassSettings(e.grass || {});
    if (any) this._finishBounds();
    void prev;
  }

  _finishBounds() { this._boundsDirty = false; }

  // ---------------------------------------------------------------- quadro a quadro
  tick(dt, t, camera) {
    const scene = this.ctx.engine?.scene;
    const cam3 = camera || this.ctx.engine?.camera;
    updateGrassShared(scene, cam3, t);
    this._syncWorld();
    if (cam3) this._lodTick(cam3.position);
    // grama: blocos sujos (pintura) primeiro, depois os que entram no raio da câmera — no máximo 2 por quadro
    let n = 0;
    for (const key of this._dirtyChunks) {
      const ch = this.gch?.get(key);
      this._dirtyChunks.delete(key);
      if (ch) this._fillChunk(ch);
      if (++n >= 2) break;
    }
    const cam = GRASS_SHARED.uCamPos.value;
    if (this.grassMat && n < 2) {
      const sc = this._gScan;
      if (!sc || sc.left > 0 || Math.hypot(cam.x - sc.x, cam.z - sc.z) > 2) {
        const left = this._grassScan(cam, 2 - n);
        this._gScan = { x: cam.x, z: cam.z, left };
      }
    }
    if (this._boundsDirty && !this._painting) this._finishBounds();
    // LOD por distância (menos lâminas longe da câmera)
    const ff = Math.max(0, Math.min(0.3, this.grassCfg?.flowers || 0)) * seasonFactors(NATURE_U.uNatSeason.value).flowers;
    for (const ch of this.gch?.values() || []) {
      const d = Math.hypot(cam.x - ch.center.x, cam.z - ch.center.z) - this.chunkSize * 0.5;
      const f = d < 22 ? 1 : d < 40 ? 0.55 : d < 60 ? 0.28 : d < 75 ? 0.12 : 0;
      ch.mesh.geometry.instanceCount = Math.floor(ch.count * f);
      ch.mesh.visible = ch.mesh.geometry.instanceCount > 0;
      if (ch.flower) {
        const nf = d < 45 ? Math.floor(ch.count * f * ff) : 0;
        ch.flower.geometry.instanceCount = nf;
        ch.flower.visible = nf > 0;
      }
    }
  }

  /** Estatísticas para medir (testes). */
  stats() {
    let tris = 0, vis = 0;
    for (const ch of this.rchunks || []) { const i = ch.mesh.geometry.index; tris += i ? i.count / 3 : 0; }
    for (const ch of this.gch?.values() || []) if (ch.mesh.visible) vis++;
    const lods = {};
    for (const ch of this.rchunks || []) lods[ch.lod] = (lods[ch.lod] || 0) + 1;
    return { size: this.size, res: this.res, step: +this.step.toFixed(3), chunks: this.rchunks?.length || 0, tris, lods, grassActive: this.gch?.size || 0, grassVisible: vis, grassPool: this._gPool?.length || 0, noGrass: this._ng.length };
  }

  // ---------------------------------------------------------------- descarte
  _disposeGrass() {
    this._disposeFlowerPatches();
    for (const ch of this.gch?.values() || []) { ch.mesh.removeFromParent(); ch.mesh.geometry.dispose(); if (ch.flower) { ch.flower.removeFromParent(); ch.flower.geometry.dispose(); } }
    for (const p of this._gPool || []) { p.mesh.geometry.dispose(); p.flower?.geometry.dispose(); }
    this.gch = new Map();
    this._gPool = [];
    this._dirtyChunks.clear();
    this.grassMat?.dispose();
    this.grassMat = null;
    this.flowerMat?.dispose();
    this.flowerMat = null;
    this.grassGroup?.removeFromParent();
    this.grassGroup = null;
  }

  _disposeAll() {
    this._disposeGrass();
    for (const ch of this.rchunks || []) ch.mesh.geometry.dispose();
    this.rchunks = [];
    this.material?.dispose();
    this.material = null;
    if (this.apron) { this.apron.geometry.dispose(); this.apron.material.dispose(); this.apron = null; }
    if (this.skirt) { this.skirt.geometry.dispose(); this.skirt.material.dispose(); this.skirt = null; }
    this.contentGroup?.removeFromParent();
    this.contentGroup = null;
    this.mesh = null;
    this.heightTex?.dispose();
    this.splatTex?.dispose();
  }

  dispose() {
    this._disposeAll();
    this.root.removeFromParent();
    this._restoreWorld();
  }
}

// ---------------------------------------------------------------- blocos (codificação) e ampliação
/** Bloco (ti, tj) de um conjunto de amostras { res, heights, splat, gmask, gtall } → { h, s, g? }. */
function encodeTileFrom(d, ti, tj) {
  const i0 = ti * TILE, j0 = tj * TILE;
  const hb = new Uint8Array(TILE * TILE), sb = new Uint8Array(TILE * TILE * 4), gb = new Uint8Array(TILE * TILE * 2);
  let grass = false;
  for (let jj = 0; jj < TILE; jj++) for (let ii = 0; ii < TILE; ii++) {
    const i = i0 + ii, j = j0 + jj;
    if (i >= d.res || j >= d.res) continue;
    const idx = j * d.res + i, t = jj * TILE + ii;
    hb[t] = Math.round(d.heights[idx] * 255);
    sb[t * 4] = d.splat[idx * 4]; sb[t * 4 + 1] = d.splat[idx * 4 + 1]; sb[t * 4 + 2] = d.splat[idx * 4 + 2]; sb[t * 4 + 3] = d.splat[idx * 4 + 3];
    gb[t * 2] = d.gmask[idx]; gb[t * 2 + 1] = d.gtall[idx];
    if (d.gmask[idx] !== G_DEF || d.gtall[idx] !== T_DEF) grass = true;
  }
  const v = { h: b64encode(hb), s: b64encode(sb) };
  if (grass) v.g = b64encode(gb);
  return v;
}

/** V8 (C3): caixa [x0, z0, x1, z1] (mundo) que contém a água (retângulo/lago/rio com rotação), ou null (oceano/sem forma). */
export function waterWorldBox(w) {
  if (!w?.position || w.infinite) return null;
  let b;
  if (waterShape(w) === 'path') {
    const rs = riverSamples(w.path);
    if (!rs) return null;
    const hw = Math.max(0.2, (w.width ?? 4) / 2);
    b = [rs.bbox[0] - hw, rs.bbox[1] - hw, rs.bbox[2] + hw, rs.bbox[3] + hw];
  } else {
    const [sw, sd] = w.size || [10, 10];
    b = [-sw / 2, -sd / 2, sw / 2, sd / 2];
  }
  const ry = w.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [lx, lz] of [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]) {
    const x = w.position[0] + c * lx + s * lz, z = w.position[2] - s * lx + c * lz;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  return [x0, z0, x1, z1];
}

/** V8 (C3): menor altura (m) do leito de uma água (nível − profundidade × 1,13 do ruído do fundo). */
export function carveMinY(w) { return (w.position?.[1] ?? 0) - Math.max(0, Number(w.depth) || 0) * 1.13; }

/** V8 (C3): altura máxima (m) que o terreno precisa para alcançar `minY` (BASE_H fixa y ≈ 0,01: o piso é −mh/4 + 0,01). */
export function maxHeightFor(minY, cur = 3) { return Math.min(60, Math.max(cur, Math.ceil(4 * (0.01 - minY + 0.12) * 2) / 2)); }

/**
 * Reamostra o terreno numa área nova (ampliar/recortar) mantendo pintura, relevo e grama.
 * nb = { minX, minZ, size, res } → { center, size, res, tiles } (só os blocos que diferem das `ops`).
 */
export function resampleTerrain(view, nb) {
  const R = clampN(Math.round(nb.res), 16, MAX_RES), size = nb.size, step = size / (R - 1);
  // V5 (S): altura máxima nova (nb.maxHeight) — as alturas são reescritas na faixa nova sem mudar o relevo em metros
  const mh2 = nb.maxHeight ? Math.max(0.2, Number(nb.maxHeight)) : null;
  const hr2 = mh2 ? mh2 * 1.25 : view.hRange, ho2 = mh2 ? -mh2 * 0.25 + 0.01 : view.hOffset;
  const remap = h => (mh2 ? clampN((h * view.hRange + view.hOffset - ho2) / hr2, 0, 1) : h);
  // base: as operações procedurais na grade nova
  const base = Object.create(TerrainView.prototype);
  Object.assign(base, {
    res: R, size, step, minX: nb.minX, minZ: nb.minZ, hRange: hr2, hOffset: ho2,
    heights: new Float32Array(R * R).fill(BASE_H), splat: new Uint8Array(R * R * 4), gmask: new Uint8Array(R * R).fill(G_DEF), gtall: new Uint8Array(R * R).fill(T_DEF),
  });
  for (const op of view.e.ops || []) base._applyOp(op);
  const out = { res: R, heights: new Float32Array(R * R), splat: new Uint8Array(R * R * 4), gmask: new Uint8Array(R * R), gtall: new Uint8Array(R * R) };
  const oR = view.res, oS = view.step;
  for (let j = 0; j < R; j++) {
    const z = nb.minZ + j * step, fz = (z - view.minZ) / oS;
    for (let i = 0; i < R; i++) {
      const x = nb.minX + i * step, fx = (x - view.minX) / oS;
      const idx = j * R + i;
      if (fx < -1e-6 || fz < -1e-6 || fx > oR - 1 + 1e-6 || fz > oR - 1 + 1e-6) {
        out.heights[idx] = base.heights[idx];
        for (let c = 0; c < 4; c++) out.splat[idx * 4 + c] = base.splat[idx * 4 + c];
        out.gmask[idx] = base.gmask[idx]; out.gtall[idx] = base.gtall[idx];
        continue;
      }
      const ri = clampN(Math.round(fx), 0, oR - 1), rj = clampN(Math.round(fz), 0, oR - 1), o = rj * oR + ri;
      if (Math.abs(fx - ri) < 1e-4 && Math.abs(fz - rj) < 1e-4) out.heights[idx] = remap(view.heights[o]);
      else {
        const ii = Math.min(oR - 2, Math.max(0, Math.floor(fx))), jj = Math.min(oR - 2, Math.max(0, Math.floor(fz)));
        const tx = clampN(fx - ii, 0, 1), tz = clampN(fz - jj, 0, 1), H = view.heights;
        const a = H[jj * oR + ii], b = H[jj * oR + ii + 1], c = H[(jj + 1) * oR + ii], d = H[(jj + 1) * oR + ii + 1];
        out.heights[idx] = remap(a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz);
      }
      for (let c = 0; c < 4; c++) out.splat[idx * 4 + c] = view.splat[o * 4 + c];
      out.gmask[idx] = view.gmask[o]; out.gtall[idx] = view.gtall[o];
    }
  }
  // só os blocos diferentes da base viram dados
  const tiles = {};
  const nT = Math.ceil(R / TILE);
  for (let tj = 0; tj < nT; tj++) for (let ti = 0; ti < nT; ti++) {
    let diff = false;
    for (let jj = 0; jj < TILE && !diff; jj++) for (let ii = 0; ii < TILE; ii++) {
      const i = ti * TILE + ii, j = tj * TILE + jj;
      if (i >= R || j >= R) continue;
      const idx = j * R + i;
      if (Math.round(out.heights[idx] * 255) !== Math.round(base.heights[idx] * 255) || out.gmask[idx] !== base.gmask[idx] || out.gtall[idx] !== base.gtall[idx]
        || out.splat[idx * 4] !== base.splat[idx * 4] || out.splat[idx * 4 + 1] !== base.splat[idx * 4 + 1] || out.splat[idx * 4 + 2] !== base.splat[idx * 4 + 2] || out.splat[idx * 4 + 3] !== base.splat[idx * 4 + 3]) { diff = true; break; }
    }
    if (diff) tiles[ti + '_' + tj] = encodeTileFrom(out, ti, tj);
  }
  // sem arredondar: o passo e o alinhamento da grade ficam exatos (a pintura não "anda" a cada ampliação)
  return { center: [nb.minX + size / 2, nb.minZ + size / 2], size, res: R, tiles, maxHeight: mh2 };
}

/** Envia o terreno reamostrado (em partes de ~3 MB: o servidor aceita mensagens de até 16 MB). */
export async function commitResample(app, view, r) {
  const ents = Object.entries(r.tiles);
  const parts = [];
  let cur = {}, bytes = 0;
  for (const [k, v] of ents) {
    const b = (v.h?.length || 0) + (v.s?.length || 0) + (v.g?.length || 0) + 16;
    if (bytes + b > 3e6 && Object.keys(cur).length) { parts.push(cur); cur = {}; bytes = 0; }
    cur[k] = v; bytes += b;
  }
  parts.push(cur);
  const id = view.e.id;
  await app.store.updateEntity(id, { size: r.size, center: r.center, res: r.res, tiles: parts[0], ...(r.maxHeight ? { maxHeight: r.maxHeight } : {}) });
  for (const p of parts.slice(1)) {
    const ch = {};
    for (const [k, v] of Object.entries(p)) ch['tiles.' + k] = v;
    await app.store.updateEntity(id, ch);
  }
}

/** Retângulo (orientado) sem grama de uma entidade: piso térreo (casa, rua, calçada…) ou contorno do telhado. */
export function noGrassRect(e) {
  if (e?.kind !== 'prop') return null;
  const p = e.position || [0, 0, 0];
  if (e.primitive === 'floor' && (p[1] ?? 0) < 0.9) {
    const s = e.scale || [1, 1, 1];
    const hw = (Number(e.params?.w) || 1) * Math.abs(s[0] || 1) / 2, hd = (Number(e.params?.d) || 1) * Math.abs(s[2] || 1) / 2;
    if (hw * hd < 0.05) return null;
    const ry = e.rotation?.[1] || 0, c = Math.cos(ry), sn = Math.sin(ry);
    const ex = Math.abs(hw * c) + Math.abs(hd * sn), ez = Math.abs(hw * sn) + Math.abs(hd * c);
    return { cx: p[0], cz: p[2], hw, hd, c, s: sn, x0: p[0] - ex, x1: p[0] + ex, z0: p[2] - ez, z1: p[2] + ez, key: `${p[0]},${p[2]},${hw},${hd},${ry}` };
  }
  if (e.roof && e.footprint) {
    const f = e.footprint, m = 0.35; // o beiral não conta
    const x0 = f.minX + m, x1 = f.maxX - m, z0 = f.minZ + m, z1 = f.maxZ - m;
    if (x1 <= x0 || z1 <= z0) return null;
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, c: 1, s: 0, x0, x1, z0, z1, key: `${x0},${z0},${x1},${z1}` };
  }
  return null;
}
function noGrassHit(q, x, z) {
  const dx = x - q.cx, dz = z - q.cz;
  const u = dx * q.c - dz * q.s, v = dx * q.s + dz * q.c;
  return Math.abs(u) <= q.hw && Math.abs(v) <= q.hd;
}

// ================================================================ FERRAMENTA (pincel)
const MODES = [
  { id: 'grass', label: '🌿 Grama', mode: 'paint', layer: 'grass', color: 0x6ccf4a },
  { id: 'dirt', label: '🟫 Terra', mode: 'paint', layer: 'dirt', color: 0xb07a43 },
  { id: 'stone', label: '🪨 Pedra', mode: 'paint', layer: 'stone', color: 0xb5b5b5 },
  { id: 'sand', label: '🏖️ Areia', mode: 'paint', layer: 'sand', color: 0xf0d58a },
  { id: 'raise', label: '⬆️ Elevar', mode: 'raise', color: 0xff7a4a },
  { id: 'lower', label: '⬇️ Rebaixar', mode: 'lower', color: 0x4aa8ff },
  { id: 'smooth', label: '〰️ Suavizar', mode: 'smooth', color: 0xd28cff },
  { id: 'flatten', label: '▬ Achatar', mode: 'flatten', color: 0xffe14a },
  // V5 (S): plataforma elevada (ou fosso, com altura negativa) de altura fixa e borda íngreme
  { id: 'platform', label: '🧱 Plataforma / fosso (altura fixa)', mode: 'platform', color: 0xff9f43 },
  // V5 (46): grama editável no mapa gerado (sem mexer no chão)
  { id: 'cut', label: '✂️ Cortar grama', mode: 'cut', color: 0xc8f560, grass: true },
  { id: 'regrow', label: '🌱 Repor grama', mode: 'grow', color: 0x4ade80, grass: true },
  { id: 'tall', label: '📏 Grama alta (Shift: baixa)', mode: 'tall', color: 0x9ae6b4, grass: true },
];
const INVERT = { raise: 'lower', lower: 'raise', cut: 'grow', grow: 'cut', tall: 'short', short: 'tall' };

class TerrainBrushTool {
  constructor(app) {
    this.app = app;
    this.id = 'terrain';
    this.icon = '🖌️';
    this.label = 'Pincel de terreno (grama, estradas, relevo)';
    this.gm = true;
    this.key = 'Y';
    this.cursor = 'none';
    this.modeId = 'dirt';
    this.radius = 2.5;
    this.strength = 0.55;
    this.platH = 1.5; // V5 (S): altura da plataforma (m; negativo = fosso)
    this.relief = true;
    this.autoGrow = true;
    this.painting = false;
    this.dirty = new Set();
    this._flushT = null;
    this._lastApply = 0;
    this._creating = null;
    this._growing = null;
  }

  get view() { return this.app.scenes.viewsOf('terrain')[0] || null; }
  get mode() { return MODES.find(m => m.id === this.modeId) || MODES[0]; }

  onActivate() {
    if (!this.ring) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(65 * 3), 3));
      this.ring = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, toneMapped: false }));
      this.ring.renderOrder = 60;
      this.ring.frustumCulled = false;
      this.ring.userData.helper = true;
      this.ring.userData.noAO = true;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, toneMapped: false }));
      dot.renderOrder = 61;
      this.ring.add(dot);
      this.dot = dot;
    }
    this.app.engine.scene.add(this.ring);
    this.ring.visible = false;
  }

  onDeactivate() {
    this.painting = false;
    this.flush();
    this.ring?.removeFromParent();
  }

  _hit(ndc) {
    const v = this.view;
    if (v?.mesh) {
      const rc = new THREE.Raycaster();
      rc.setFromCamera(ndc, this.app.engine.camera);
      const hits = [];
      v._raycast(rc, hits, v.mesh);
      if (hits[0]) return hits[0].point;
    }
    return this.app.scenes.groundPoint(ndc)?.point || null;
  }

  _drawRing(p) {
    if (!this.ring || !p) return;
    const v = this.view;
    const pos = this.ring.geometry.attributes.position;
    for (let k = 0; k <= 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const x = p.x + Math.cos(a) * this.radius, z = p.z + Math.sin(a) * this.radius;
      const y = (v?.surfaceHeightAt(x, z) ?? p.y) + 0.06;
      pos.setXYZ(k, x, y, z);
    }
    pos.needsUpdate = true;
    this.ring.material.color.setHex(this.mode.color);
    this.dot.material.color.setHex(this.mode.color);
    this.dot.position.set(p.x, (v?.surfaceHeightAt(p.x, p.z) ?? p.y) + 0.06, p.z);
    this.ring.visible = true;
  }

  /** Cria o terreno (cobre a área da cena e o ponto clicado). */
  async _ensureTerrain(at = null) {
    if (this.view) return this.view;
    if (this._creating) return this._creating;
    const st = this.app.store;
    const b = st.scene?.bounds || { minX: -50, minZ: -50, size: 100 };
    let x0 = b.minX, z0 = b.minZ, x1 = b.minX + (b.size || 100), z1 = b.minZ + (b.size || 100);
    if (at) { x0 = Math.min(x0, at.x - 12); z0 = Math.min(z0, at.z - 12); x1 = Math.max(x1, at.x + 12); z1 = Math.max(z1, at.z + 12); }
    const size = Math.max(20, Math.min(1000, Math.max(x1 - x0, z1 - z0)));
    let cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (at) { cx = Math.max(at.x - size / 2 + 6, Math.min(at.x + size / 2 - 6, cx)); cz = Math.max(at.z - size / 2 + 6, Math.min(at.z + size / 2 - 6, cz)); }
    const ent = { kind: 'terrain', ...TERRAIN_DEFAULTS(), size, center: [Math.round(cx * 100) / 100, Math.round(cz * 100) / 100], res: resForSize(size) };
    this.app.toast('Criando terreno…', 'info', 1500);
    this._creating = st.createEntity(ent).then(async () => {
      for (let i = 0; i < 100 && !this.view; i++) await new Promise(r => setTimeout(r, 30));
      this._creating = null;
      this.app._renderToolOptions?.();
      return this.view;
    }).catch(err => { this._creating = null; this.app.toast(err.message, 'error'); return null; });
    return this._creating;
  }

  /**
   * V5 (6): amplia o terreno para cobrir o ponto (mesmo passo e grade alinhada: a pintura não borra).
   * Retorna true se ampliou.
   */
  async grow(p, margin = null) {
    const m = margin ?? Math.max(24, this.radius + 18);
    return this.growTo(p.x - m, p.z - m, p.x + m, p.z + m);
  }

  /** Amplia (nunca encolhe) até cobrir o retângulo [x0..x1]×[z0..z1]. */
  async growTo(ax0, az0, ax1, az1) {
    const v = this.view;
    if (!v || this._growing) return false;
    const T = TILE * v.step;
    const x0 = Math.min(v.minX, ax0), z0 = Math.min(v.minZ, az0), x1 = Math.max(v.minX + v.size, ax1), z1 = Math.max(v.minZ + v.size, az1);
    if (x0 >= v.minX - 1e-6 && z0 >= v.minZ - 1e-6 && x1 <= v.minX + v.size + 1e-6 && z1 <= v.minZ + v.size + 1e-6) return true;
    const kx = Math.max(0, Math.ceil((v.minX - x0) / T - 1e-9)), kz = Math.max(0, Math.ceil((v.minZ - z0) / T - 1e-9));
    const nMinX = v.minX - kx * T, nMinZ = v.minZ - kz * T;
    const span = Math.max(x1 - nMinX, z1 - nMinZ);
    const res = Math.ceil(span / v.step - 1e-6) + 1;
    if (res > MAX_RES) {
      if (!this._limitWarned) { this._limitWarned = true; this.app.toast(`Limite do terreno: ${Math.round((MAX_RES - 1) * v.step)} m de lado com ${v.step.toFixed(2)} m por amostra (use 📐 Área para trocar a precisão).`, 'info', 5000); }
      return false;
    }
    return this.resize({ minX: nMinX, minZ: nMinZ, size: (res - 1) * v.step, res }, `Terreno ampliado: ${Math.round((res - 1) * v.step)} m`);
  }

  /**
   * V5 (6): mapa gerado na cena atual que já tem terreno — amplia o terreno para cobrir o mapa novo e pinta nele
   * as estradas/relevo do gerador (o que já estava pintado fica). t = entidade 'terrain' do mapa gerado (já deslocada).
   */
  async mergeGenerated(t) {
    let v = this.view;
    if (!v || !t) return false;
    const half = (Number(t.size) || 0) / 2, c = t.center || [0, 0];
    const grew = await this.growTo(c[0] - half, c[1] - half, c[0] + half, c[1] + half);
    if (!grew) this.app.toast('O mapa novo passou do limite do terreno: só a parte de dentro foi pintada.', 'info', 4000);
    // espera o terreno reconstruído (eco local/servidor)
    for (let k = 0; k < 150 && (this.view?.minX > c[0] - half + 1e-3 || this.view?.minZ > c[1] - half + 1e-3) && grew; k++) await new Promise(r => setTimeout(r, 30));
    v = this.view;
    if (!v) return false;
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (const op of t.ops || []) {
      if (op.op !== 'stroke' || !Array.isArray(op.points)) continue;
      const rr = (op.radius || 2) + v.step * 2;
      for (const [x, z] of op.points) {
        i0 = Math.min(i0, Math.floor((x - rr - v.minX) / v.step)); i1 = Math.max(i1, Math.ceil((x + rr - v.minX) / v.step));
        j0 = Math.min(j0, Math.floor((z - rr - v.minZ) / v.step)); j1 = Math.max(j1, Math.ceil((z + rr - v.minZ) / v.step));
      }
      v._applyOp(op); // pincel "cru" (só dados); sobe tudo de uma vez abaixo
    }
    if (!isFinite(i0)) return true;
    const R = v.res;
    const keys = v._commitRegion(clampN(i0, 0, R - 1), clampN(j0, 0, R - 1), clampN(i1, 0, R - 1), clampN(j1, 0, R - 1), true);
    this._sendAll(keys);
    return true;
  }

  /** Reamostra e envia (ampliar/recortar mantendo a pintura). */
  async resize(nb, msg = null) {
    const v = this.view;
    if (!v || this._growing) return false;
    this.flush();
    const t0 = performance.now();
    this._growing = (async () => {
      try {
        const r = resampleTerrain(v, nb);
        this.dirty.clear();
        await commitResample(this.app, v, r);
        if (msg) this.app.toast(`${msg} (${Object.keys(r.tiles).length} bloco(s) de pintura, ${Math.round(performance.now() - t0)} ms)`, 'ok', 2500);
        this.app._renderToolOptions?.();
        return true;
      } catch (err) { this.app.toast('Terreno: ' + err.message, 'error'); return false; }
      finally { this._lastP = null; setTimeout(() => { this._growing = null; }, 0); }
    })();
    return this._growing;
  }

  async onPointerDown(ev, ndc) {
    if (ev.button !== 0) return;
    this.down = true;
    this._invert = ev.shiftKey;
    this._lastP = null;
    this._outWarned = false;
    if (!this.view) {
      // sem terreno: cria e guarda o traço enquanto isso (nada se perde, nem fica "preso" pintando)
      const gp = this._hit(ndc);
      this._queue = gp ? [gp.clone()] : [];
      const v = await this._ensureTerrain(gp);
      const q = this._queue || [];
      this._queue = null;
      if (!v) { this.down = false; return; }
      this._begin(v, q[0] || null);
      for (const p of q.slice(1)) this._apply(p, true);
      if (!this.down) this._end();
      return;
    }
    const p = this._hit(ndc);
    this._begin(this.view, p);
  }

  _begin(v, p) {
    this.painting = true;
    v._painting = true;
    const y = p ? v.surfaceHeightAt(p.x, p.z) : null;
    this._flatT = y === null ? BASE_H : (y - v.hOffset) / v.hRange;
    this._lastP = null;
    if (p) this._apply(p, true);
  }

  _end() {
    const was = this.painting;
    this.painting = false;
    this._lastP = null;
    const v = this.view;
    if (v) { v._painting = false; v._finishBounds(); }
    if (was) this.flush();
  }

  onPointerMove(ev, ndc) {
    const p = this._hit(ndc);
    this._drawRing(p);
    // botão solto fora do canvas/janela: encerra o traço
    if (this.down && ev.buttons !== undefined && !(ev.buttons & 1)) { this.onPointerUp(); return; }
    if (this._queue) { if (p && this.down) this._queue.push(p.clone()); return; }
    if (!this.painting || !p) return;
    if (performance.now() - this._lastApply < 24) { this._pendingP = p.clone(); return; }
    this._apply(p);
  }

  onPointerUp() {
    this.down = false;
    if (this._queue) return; // termina quando o terreno ficar pronto
    if (this._pendingP && this.painting) { this._apply(this._pendingP, true); }
    this._pendingP = null;
    this._end();
  }

  _apply(p, force = false) {
    const v = this.view;
    if (!v || this._growing) return;
    this._lastApply = performance.now();
    this._pendingP = null;
    // fora do terreno: amplia (e continua o traço quando o terreno novo estiver pronto)
    if (v.surfaceHeightAt(p.x, p.z) === null && this.autoGrow) {
      this.grow(p).then(ok => { if (ok && this.painting) { const nv = this.view; if (nv) nv._painting = true; this._lastP = null; } });
      return;
    }
    let mode = this.mode.mode;
    if (this._invert && INVERT[mode]) mode = INVERT[mode];
    const from = this._lastP, spacing = Math.max(0.15, this.radius * 0.3);
    const n = from ? Math.min(60, Math.ceil(Math.hypot(p.x - from.x, p.z - from.z) / spacing)) : 1;
    let changed = false;
    for (let k = 1; k <= n; k++) {
      const f = from ? k / n : 1;
      const x = from ? from.x + (p.x - from.x) * f : p.x, z = from ? from.z + (p.z - from.z) * f : p.z;
      const target = mode === 'platform' ? Math.max(0, Math.min(1, ((this._invert ? -this.platH : this.platH) - v.hOffset) / v.hRange)) : this._flatT;
      const keys = v.applyBrush({ x, z, radius: this.radius, strength: this.strength, mode, layer: this.mode.layer, relief: this.relief, target });
      for (const key of keys) { this.dirty.add(key); changed = true; }
    }
    if (!changed && !this._outWarned && v.surfaceHeightAt(p.x, p.z) === null) {
      this._outWarned = true;
      this.app.toast('Fora do terreno — ligue "Ampliar ao pintar fora" ou aumente em "📐 Área".', 'info', 3000);
    }
    this._lastP = { x: p.x, z: p.z };
    if (changed && !this._flushT) this._flushT = setTimeout(() => this.flush(), 250);
  }

  /** Envia os blocos alterados ao servidor. */
  flush() {
    clearTimeout(this._flushT);
    this._flushT = null;
    const v = this.view;
    if (!v || !this.dirty.size) return;
    const keys = [...this.dirty];
    const changes = v.encodeTiles(keys);
    this.dirty.clear();
    this.app.store.updateEntity(v.e.id, changes).catch(err => { for (const k of keys) v._inflight.delete(k); this.app.toast('Terreno: ' + err.message, 'error'); });
  }

  _sendAll(keys) {
    for (const k of keys) this.dirty.add(k);
    this.flush();
  }

  /** "📐 Área": novo lado (m) em volta do centro atual, mantendo a pintura. */
  async askArea() {
    const tv = this.view;
    if (!tv) return;
    const n = Number(prompt(`Tamanho do terreno (m, 20–${MAX_SIZE}). A pintura e o relevo são mantidos (o que ficar de fora é cortado).`, String(Math.round(tv.size))));
    if (!(n >= 20 && n <= MAX_SIZE)) return;
    let step = tv.step, res = Math.round(n / step) + 1;
    if (res > MAX_RES) { res = MAX_RES; step = n / (res - 1); }
    const size = (res - 1) * step;
    // mesmo alinhamento da grade quando o passo não muda (nada borra)
    const sameStep = Math.abs(step - tv.step) < 1e-9;
    let minX = tv.center[0] - size / 2, minZ = tv.center[1] - size / 2;
    if (sameStep) { minX = tv.minX + Math.round((minX - tv.minX) / step) * step; minZ = tv.minZ + Math.round((minZ - tv.minZ) / step) * step; }
    await this.resize({ minX, minZ, size, res }, `Terreno: ${Math.round(size)} m${sameStep ? '' : ` (${step.toFixed(2)} m por amostra)`}`);
  }

  /** V5 (S): altura da plataforma (negativa = fosso); amplia a faixa de altura do terreno quando precisa. */
  _platformOptions(slider) {
    const v = this.view;
    const lim = v ? `faixa atual ${(v.hOffset).toFixed(1)} a ${(v.hRange + v.hOffset).toFixed(1)} m` : '';
    const fit = async () => {
      const tv = this.view;
      if (!tv) return;
      const need = Math.max(this.platH, -this.platH * 4); // y mínimo = −altura máx./4
      if (this.platH <= tv.hRange + tv.hOffset - 0.05 && this.platH >= tv.hOffset + 0.05) return;
      const mh = Math.min(40, Math.ceil(Math.max(Number(tv.e.maxHeight) || 3, need + 0.5)));
      await this.resize({ minX: tv.minX, minZ: tv.minZ, size: tv.size, res: tv.res, maxHeight: mh }, `Terreno: altura máxima ${mh} m (relevo mantido)`);
    };
    return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
      el('div', { onchange: () => fit() }, slider('Altura', -6, 12, 0.25, () => this.platH, x => { this.platH = x; }, x => (x > 0 ? '+' : '') + x.toFixed(2) + 'm')),
      el('div.hint', `🧱 Arraste para erguer uma plataforma nesta altura (borda íngreme); altura negativa (ou Shift) cava um fosso. Ponha a água em cima/dentro: ela recorta o chão e mostra o fundo. ${lim}`));
  }

  renderOptions(box) {
    const v = this.view;
    const g = { ...TERRAIN_DEFAULTS().grass, ...(v?.e.grass || {}) };
    const modeGrid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '3px' } },
      MODES.map(m => el('button.mini' + (m.id === this.modeId ? '.primary' : ''), { title: m.label, style: { padding: '3px 0', fontSize: '15px' }, onclick: () => { this.modeId = m.id; this.app._renderToolOptions(); } }, m.label.split(' ')[0])));
    const slider = (label, min, max, step, get, set, fmt = x => x.toFixed(1)) => {
      const out = el('span', { style: { minWidth: '34px', textAlign: 'right', color: 'var(--text-dim)' } }, fmt(get()));
      return el('label', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, el('span', { style: { width: '58px' } }, label),
        el('input', { type: 'range', min, max, step, value: get(), style: { width: '104px' }, oninput: e => { set(Number(e.target.value)); out.textContent = fmt(get()); } }), out);
    };
    let grassT = null;
    const pend = {};
    const grassChange = (path, value) => {
      const cur = this.view;
      if (!cur) return;
      pend['grass.' + path] = value;
      // pré-visualização local imediata, envio agrupado
      cur._applyGrassSettings?.({ ...cur.grassCfg, [path]: value });
      clearTimeout(grassT);
      grassT = setTimeout(() => { const ch = { ...pend }; for (const k of Object.keys(pend)) delete pend[k]; this.app.store.updateEntity(cur.e.id, ch); }, 250);
    };
    const grassBox = el('details', { open: !!this._grassOpen || !!this.mode.grass, ontoggle: e => { this._grassOpen = e.target.open; } },
      el('summary', { style: { cursor: 'pointer', fontWeight: '600' } }, '🌾 Grama e flores'),
      el('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px', marginTop: '4px' } },
        el('label.check-row', el('input', { type: 'checkbox', checked: g.enabled !== false, onchange: e => grassChange('enabled', e.target.checked) }), 'Mostrar grama'),
        slider('Densidade', 0, 60, 1, () => g.density ?? 22, x => { g.density = x; grassChange('density', x); }, x => String(Math.round(x))),
        slider('Altura', 0.08, 1.6, 0.02, () => g.height ?? 0.35, x => { g.height = x; grassChange('height', x); }, x => x.toFixed(2) + 'm'),
        slider('Largura', 0.4, 3, 0.05, () => g.width ?? 1, x => { g.width = x; grassChange('width', x); }, x => x.toFixed(2) + '×'),
        slider('Variação', 0, 0.6, 0.01, () => g.colorVariance ?? 0.25, x => { g.colorVariance = x; grassChange('colorVariance', x); }, x => Math.round(x * 100) + '%'),
        slider('Vento', 0, 2, 0.05, () => g.wind ?? 0.6, x => { g.wind = x; grassChange('wind', x); }),
        slider('Flores', 0, 0.3, 0.01, () => g.flowers ?? 0.05, x => { g.flowers = x; grassChange('flowers', x); }, x => Math.round(x * 100) + '%'),
        el('label', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, el('span', { style: { width: '58px' } }, 'Cores'),
          el('input', { type: 'color', value: g.color || '#4c7a31', title: 'Cor da grama', oninput: e => grassChange('color', e.target.value) }),
          ...[0, 1, 2, 3].map(i => el('input', { type: 'color', value: (g.flowerColors || DEFAULT_FLOWERS)[i] || '#ffffff', title: 'Cor das flores ' + (i + 1), style: { width: '22px' }, oninput: e => { const arr = [...(g.flowerColors || DEFAULT_FLOWERS)]; arr[i] = e.target.value; g.flowerColors = arr; grassChange('flowerColors', arr); } }))),
        el('div.hint', '✂️ corta a grama onde passar (Shift repõe) · 📏 deixa mais alta (Shift: mais baixa) — sem mudar o chão. Pisos e casas nunca têm grama.'),
      ));
    box.append(...[
      el('div', { style: { fontWeight: '600' } }, '🖌️ Pincel de terreno — ' + this.mode.label.replace(/^\S+\s/, '')),
      modeGrid,
      slider('Raio', 0.5, 15, 0.5, () => this.radius, x => { this.radius = x; }, x => x.toFixed(1) + 'm'),
      slider('Força', 0.05, 1, 0.05, () => this.strength, x => { this.strength = x; }, x => Math.round(x * 100) + '%'),
      this.mode.mode === 'platform' ? this._platformOptions(slider) : null,
      el('label.check-row', el('input', { type: 'checkbox', checked: this.relief, onchange: e => { this.relief = e.target.checked; } }), 'Relevo leve nas estradas'),
      el('label.check-row', { title: 'Pintar além da borda aumenta o terreno (mantém a pintura)' }, el('input', { type: 'checkbox', checked: this.autoGrow, onchange: e => { this.autoGrow = e.target.checked; } }), 'Ampliar ao pintar fora'),
      el('div.hint', 'Arraste no chão para pintar · Shift inverte (elevar/rebaixar, cortar/repor, alta/baixa)' + (v ? ` · terreno ${Math.round(v.size)} m` : '')),
      v ? grassBox : el('div.hint', 'O terreno é criado no primeiro traço.'),
      el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '3px', marginTop: '2px' } },
        el('button.mini', { title: 'Cobre o mapa inteiro de grama', onclick: async () => { const tv = await this._ensureTerrain(); if (tv) this._sendAll(tv.fillLayer('grass')); } }, '🌿 Tudo grama'),
        v ? el('button.mini', { title: 'Remove todo o relevo (mantém a pintura)', onclick: () => { const tv = this.view; if (tv) this._sendAll(tv.flattenAll()); } }, '▬ Aplainar') : null,
        v ? el('button.mini', { title: 'Apaga pintura e relevo (volta ao estado inicial)', onclick: () => { const tv = this.view; if (tv && confirm('Limpar todo o terreno (pintura e relevo)?')) { this.dirty.clear(); this.app.store.updateEntity(tv.e.id, { tiles: {}, ops: TERRAIN_DEFAULTS().ops }); } } }, '🧹 Limpar') : null,
        v ? el('button.mini', { title: `Área do terreno: ${Math.round(v.size)} m (mantém a pintura; até ${MAX_SIZE} m)`, onclick: () => this.askArea() }, '📐 Área') : null,
        v ? el('button.mini.danger', { onclick: () => { const tv = this.view; if (tv && confirm('Remover o terreno desta cena?')) this.app.store.deleteEntities([tv.e.id]).then(() => this.app._renderToolOptions()); } }, '🗑') : null,
      ),
    ].filter(Boolean));
  }
}

// ================================================================ instalação
export function install(app) {
  _app = app;
  app.frameHooks.push((dt, t) => {
    updateGrassShared(app.engine.scene, app.engine.camera, t);
    const toks = [];
    for (const v of app.scenes.tokens()) {
      if (!v.root.visible) continue;
      toks.push({ x: v.displayPos.x, z: v.displayPos.z, r: v.e.collider?.radius ?? 0.35 });
      if (toks.length >= 16) break;
    }
    setGrassTokens(toks);
  });
  const tool = new TerrainBrushTool(app);
  app.interaction.registerTool(tool);
  // V5 (45): pisos/telhados que aparecem, mudam ou somem refazem a grama só onde tocam
  const ng = (e, id = null) => { for (const v of app.scenes.viewsOf?.('terrain') || []) v._ngUpdate?.(e, id); };
  app.scenes.on?.('entity.added', e => { if (e?.kind === 'prop') ng(e); });
  app.scenes.on?.('entity.changed', e => { if (e?.kind === 'prop' && (e.primitive === 'floor' || e.roof)) ng(e); });
  app.scenes.on?.('entity.removed', (id, kind) => { if (kind === 'prop') ng(null, id); });
  app.terrain = {
    tool,
    view: () => tool.view,
    grow: (p, margin) => tool.grow(p, margin),
    growTo: (x0, z0, x1, z1) => tool.growTo(x0, z0, x1, z1),
    mergeGenerated: t => tool.mergeGenerated(t),
    resize: nb => tool.resize(nb),
    stats: () => tool.view?.stats() || null,
    MAX_RES, MAX_SIZE,
  };
}
