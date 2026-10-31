// Terreno pintável: relevo (altura) + 4 camadas (grama, terra, pedra, areia) misturadas por splat,
// grama animada instanciada sobre as áreas de grama, e o pincel 🖌️ (pintar, elevar, rebaixar,
// suavizar, achatar). Dados sincronizados em blocos de 32×32 amostras (base64) na entidade "terrain".
//
//   terrain = { kind:'terrain', size, center:[x,z], res, maxHeight, layers, tiles:{ 'i_j': { h, s } },
//               ops:[{ op:'fill', layer } | { op:'stroke', layer, mode, points:[[x,z]…], radius, strength }],
//               grass:{ enabled, density, height, color, colorVariance, wind } }
import * as THREE from 'three';
import { getSurfaceTextures } from './proceduralTextures.js';
import { GRASS_SHARED, makeGrassMaterial, makeGrassMesh, makeFlowerMesh, setGrassLook, updateGrassShared, setGrassTokens, NATURE_U, seasonFactors, DEFAULT_FLOWERS } from './nature.js';
import { patchSurfaceShader } from './groundCover.js';
import { patchToonShader } from './grading.js';
import { noPointShadow } from './optimize.js';
import { h as el } from '../ui/dom.js';

const TILE = 32;
const BASE_H = 0.2;           // altura normalizada do "chão" (y ≈ 0)
const LAYER_IDS = ['grass', 'dirt', 'stone', 'sand'];
const LAYER_TEX = { grass: 'grass', dirt: 'dirt', stone: 'cobblestone', sand: 'sand' };
const LAYER_ROUGH = [1, 1, 0.82, 1];
const CHUNK = 16;              // metros por bloco de grama
let _app = null;               // definido em install(): chão/grade da cena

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
    this._build(e);
  }

  /** Terreno não é selecionável por clique (o integrador o inclui nas superfícies de raycast via `content`). */
  get pickables() { return []; }
  get content() { return this.contentGroup || this.mesh; }
  segments() { return []; }

  // ---------------------------------------------------------------- construção
  _build(e) {
    this._disposeAll();
    this._localDirty.clear();
    this._inflight.clear();
    const size = Math.max(4, Number(e.size) || 80);
    const res = Math.max(16, Math.min(320, Math.round(Number(e.res) || 160)));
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

    // estado inicial procedural (ops) e depois os blocos editados (autoritativos)
    for (const op of e.ops || []) this._applyOp(op);
    for (const [key, t] of Object.entries(e.tiles || {})) this._decodeTile(key, t);

    // texturas de dados (amostras alinhadas aos vértices)
    for (let i = 0; i < this.heights.length; i++) this.heightU8[i] = Math.round(this.heights[i] * 255);
    this.heightTex = new THREE.DataTexture(this.heightU8, res, res, THREE.RedFormat, THREE.UnsignedByteType);
    this.splatTex = new THREE.DataTexture(this.splat, res, res, THREE.RGBAFormat, THREE.UnsignedByteType);
    for (const t of [this.heightTex, this.splatTex]) {
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
    }
    // espaço de textura: u = (x - (minX - step/2)) / (step * res)
    this.tMin = new THREE.Vector2(this.minX - this.step / 2, this.minZ - this.step / 2);
    this.tSize = this.step * res;

    // malha deslocada na CPU (para raycast/colisão com o chão)
    const g = new THREE.PlaneGeometry(size, size, res - 1, res - 1);
    g.rotateX(-Math.PI / 2);
    g.translate(this.center[0], 0, this.center[1]);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this._y(this.heights[i]));
    this.geometry = g;
    this._recomputeNormals(0, 0, res - 1, res - 1);
    g.computeBoundingBox();
    g.computeBoundingSphere();

    this.material = this._makeMaterial();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    noPointShadow(mesh); // relevo faz sombra do sol, não das tochas (6 faces × o terreno inteiro)
    mesh.userData.entityId = e.id;
    mesh.userData.terrain = true;
    mesh.raycast = (rc, out) => this._raycast(rc, out, mesh);
    this.mesh = mesh;
    this.contentGroup = new THREE.Group();
    this.contentGroup.add(mesh);
    this._buildApron();
    this._buildSkirt();
    this.root.add(this.contentGroup);

    this._buildGrass(e.grass || {});
  }

  _y(h) { return h * this.hRange + this.hOffset; }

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
    };
    m.customProgramCacheKey = () => 'vtt-terrain-apron-1';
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
      sh.fragmentShader = `
        uniform sampler2D uSplat;
        uniform sampler2DArray uLA, uNA;
        uniform vec2 uTMin; uniform float uTSize; uniform vec4 uScale; uniform vec4 uRough;
        varying vec3 vTW; varying vec3 vTN;
        ${GRID_GLSL}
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
        `)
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
    };
    m.customProgramCacheKey = () => 'vtt-terrain-3';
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
    this.chunks = [];
    if (!this.grassCfg.enabled || !(this.grassCfg.density > 0)) return;
    const terr = { heightTex: this.heightTex, splatTex: this.splatTex, tMin: this.tMin, tSize: this.tSize, hRange: this.hRange, hOffset: this.hOffset };
    const gc = this.grassCfg;
    this.grassMat = makeGrassMaterial({ color: gc.color, height: gc.height, wind: gc.wind, variance: gc.colorVariance, width: gc.width ?? 1, fadeDist: 70, terrain: terr });
    this.flowerMat = (gc.flowers || 0) > 0 ? makeGrassMaterial({ color: gc.color, height: gc.height, wind: gc.wind, variance: gc.colorVariance, fadeDist: 60, terrain: terr, flower: true, flowerColors: gc.flowerColors }) : null;
    const n = Math.max(1, Math.ceil(this.size / CHUNK));
    const cs = this.size / n;
    this.chunkSize = cs; this.chunksPerSide = n;
    for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) {
      const cap = Math.ceil(cs * cs * Math.min(80, this.grassCfg.density) * 1.05);
      const mesh = makeGrassMesh(this.grassMat, cap);
      const flower = this.flowerMat ? makeFlowerMesh(mesh, this.flowerMat) : null;
      const chunk = { cx, cz, mesh, flower, count: 0, center: new THREE.Vector3(this.minX + (cx + 0.5) * cs, 0, this.minZ + (cz + 0.5) * cs) };
      this.chunks.push(chunk);
      this.grassGroup.add(mesh);
      if (flower) this.grassGroup.add(flower);
      this._fillChunk(chunk);
    }
  }

  /** Espalha lâminas no bloco só onde há grama (probabilidade = peso da camada). */
  _fillChunk(ch) {
    const cs = this.chunkSize;
    const geo = ch.mesh.geometry;
    const off = geo.getAttribute('aOffset'), rnd = geo.getAttribute('aRand');
    const cap = ch.mesh.userData.capacity;
    const density = Math.min(80, this.grassCfg.density);
    const tries = Math.min(cap, Math.ceil(cs * cs * density));
    const r = rng((ch.cx + 1) * 73856093 ^ (ch.cz + 1) * 19349663);
    const x0 = this.minX + ch.cx * cs, z0 = this.minZ + ch.cz * cs;
    let n = 0, ymin = Infinity, ymax = -Infinity;
    for (let k = 0; k < tries && n < cap; k++) {
      const x = x0 + r() * cs, z = z0 + r() * cs;
      const gw = this._layerWeightAt(x, z, 0);
      const a = r(), b = r(), c = r(), d = r(), keep = r();
      if (gw < 0.12 || keep > gw * 1.25) continue;
      off.array[n * 2] = x; off.array[n * 2 + 1] = z;
      rnd.array[n * 4] = a; rnd.array[n * 4 + 1] = b; rnd.array[n * 4 + 2] = c; rnd.array[n * 4 + 3] = d;
      const y = this.surfaceHeightAt(x, z) ?? 0;
      if (y < ymin) ymin = y; if (y > ymax) ymax = y;
      n++;
    }
    ch.count = n;
    geo.instanceCount = n;
    off.needsUpdate = true; rnd.needsUpdate = true;
    if (!isFinite(ymin)) { ymin = 0; ymax = 0; }
    ch.center.y = (ymin + ymax) / 2;
    const hgt = (this.grassCfg.height || 0.35) * 1.5;
    geo.boundingSphere = new THREE.Sphere(ch.center.clone(), Math.hypot(cs, cs) / 2 + (ymax - ymin) / 2 + hgt + 1);
    ch.mesh.visible = n > 0;
    if (ch.flower) { ch.flower.geometry.boundingSphere = geo.boundingSphere; ch.flower.geometry.instanceCount = 0; }
  }

  _applyGrassSettings(gs) {
    const prev = this.grassCfg || {};
    const next = { ...prev, ...gs };
    const rebuild = next.enabled !== prev.enabled || next.density !== prev.density || (next.flowers > 0) !== (prev.flowers > 0);
    if (rebuild || !this.grassMat) { this._buildGrass(next); return; }
    this.grassCfg = next;
    const look = { color: next.color, height: next.height, wind: next.wind, variance: next.colorVariance, width: next.width, flowerColors: next.flowerColors };
    setGrassLook(this.grassMat, look);
    if (this.flowerMat) setGrassLook(this.flowerMat, look);
  }

  /** Tokens que dobram a grama (compartilhado com toda grama). */
  setTokens(list) { setGrassTokens(list); }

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
  _raycast(raycaster, intersects, mesh) {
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
        intersects.push({ distance: hitT, point, object: mesh, face: { a: 0, b: 0, c: 0, normal: this.normalAt(point.x, point.z), materialIndex: 0 }, faceIndex: 0 });
        return;
      }
      prevT = tt; prevF = ft;
      if (tt >= t1) break;
    }
  }

  // ---------------------------------------------------------------- pincel
  /**
   * Aplica o pincel. mode: 'paint'|'raise'|'lower'|'smooth'|'flatten'; layer (paint): 'grass'|'dirt'|'stone'|'sand'.
   * Retorna Set de chaves de blocos alterados ('i_j').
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
      H[idx] = Math.max(0, Math.min(1, H[idx]));
    }
    if (!touched) return new Set();
    return this._commitRegion(i0, j0, i1, j1, mode === 'paint');
  }

  /** Propaga a alteração de uma região para GPU, malha, grama e marca blocos sujos. */
  _commitRegion(i0, j0, i1, j1, splatChanged) {
    const R = this.res;
    const pos = this.geometry.attributes.position;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const idx = j * R + i;
      pos.setY(idx, this._y(this.heights[idx]));
      this.heightU8[idx] = Math.round(this.heights[idx] * 255);
    }
    pos.needsUpdate = true;
    this._recomputeNormals(Math.max(0, i0 - 1), Math.max(0, j0 - 1), Math.min(R - 1, i1 + 1), Math.min(R - 1, j1 + 1));
    this.heightTex.needsUpdate = true;
    if (splatChanged) this.splatTex.needsUpdate = true;
    this._boundsDirty = true;
    const keys = new Set();
    for (let tj = Math.floor(j0 / TILE); tj <= Math.floor(j1 / TILE); tj++)
      for (let ti = Math.floor(i0 / TILE); ti <= Math.floor(i1 / TILE); ti++) keys.add(ti + '_' + tj);
    for (const k of keys) this._localDirty.add(k);
    if (splatChanged) this._markChunks(i0, j0, i1, j1);
    if (i0 === 0 || j0 === 0 || i1 >= R - 1 || j1 >= R - 1) this._updateSkirt();
    return keys;
  }

  _markChunks(i0, j0, i1, j1) {
    if (!this.chunks?.length) return;
    const cs = this.chunkSize, n = this.chunksPerSide;
    const x0 = this.minX + i0 * this.step, x1 = this.minX + i1 * this.step, z0 = this.minZ + j0 * this.step, z1 = this.minZ + j1 * this.step;
    for (let cz = Math.max(0, Math.floor((z0 - this.minZ) / cs)); cz <= Math.min(n - 1, Math.floor((z1 - this.minZ) / cs)); cz++)
      for (let cx = Math.max(0, Math.floor((x0 - this.minX) / cs)); cx <= Math.min(n - 1, Math.floor((x1 - this.minX) / cs)); cx++)
        this._dirtyChunks.add(cz * n + cx);
  }

  _recomputeNormals(i0, j0, i1, j1) {
    const R = this.res, st = this.step, H = this.heights;
    const nor = this.geometry.attributes.normal;
    const y = (i, j) => this._y(H[Math.min(R - 1, Math.max(0, j)) * R + Math.min(R - 1, Math.max(0, i))]);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const nx = y(i - 1, j) - y(i + 1, j), nz = y(i, j - 1) - y(i, j + 1), ny = 2 * st;
      const l = Math.hypot(nx, ny, nz);
      nor.setXYZ(j * R + i, nx / l, ny / l, nz / l);
    }
    nor.needsUpdate = true;
  }

  /** Preenche tudo com uma camada (retorna todos os blocos). */
  fillLayer(layer = 'grass') {
    this._applyOp({ op: 'fill', layer });
    return this._commitRegion(0, 0, this.res - 1, this.res - 1, true);
  }

  /** Aplaina todo o relevo para o nível do chão. */
  flattenAll() {
    this.heights.fill(BASE_H);
    return this._commitRegion(0, 0, this.res - 1, this.res - 1, false);
  }

  _applyOp(op) {
    if (!op) return;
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

  /** Pincel durante a construção (antes de existir geometria/texturas). */
  _brushRaw(opts) {
    if (!this.geometry) {
      const keep = this._commitRegion;
      this._commitRegion = () => new Set();
      try { this.applyBrush(opts); } finally { this._commitRegion = keep; }
    } else this.applyBrush(opts);
  }

  // ---------------------------------------------------------------- sincronização
  _tileRange(key) {
    const [ti, tj] = key.split('_').map(Number);
    return { ti, tj, i0: ti * TILE, j0: tj * TILE };
  }

  /** Codifica blocos → { 'tiles.i_j': { h, s } } (e lembra o que foi enviado). */
  encodeTiles(keys) {
    const out = {};
    for (const key of keys) {
      const { i0, j0 } = this._tileRange(key);
      const hb = new Uint8Array(TILE * TILE), sb = new Uint8Array(TILE * TILE * 4);
      for (let jj = 0; jj < TILE; jj++) for (let ii = 0; ii < TILE; ii++) {
        const i = i0 + ii, j = j0 + jj;
        if (i >= this.res || j >= this.res) continue;
        const idx = j * this.res + i, t = jj * TILE + ii;
        hb[t] = Math.round(this.heights[idx] * 255);
        sb[t * 4] = this.splat[idx * 4]; sb[t * 4 + 1] = this.splat[idx * 4 + 1]; sb[t * 4 + 2] = this.splat[idx * 4 + 2]; sb[t * 4 + 3] = this.splat[idx * 4 + 3];
      }
      const v = { h: b64encode(hb), s: b64encode(sb) };
      out['tiles.' + key] = v;
      const q = this._inflight.get(key) || [];
      q.push({ sig: v.h + '|' + v.s, t: performance.now() });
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
    for (let jj = 0; jj < TILE; jj++) for (let ii = 0; ii < TILE; ii++) {
      const i = i0 + ii, j = j0 + jj;
      if (i >= this.res || j >= this.res) continue;
      const idx = j * this.res + i, q = jj * TILE + ii;
      if (hb) this.heights[idx] = hb[q] / 255;
      if (sb) for (let c = 0; c < 4; c++) this.splat[idx * 4 + c] = sb[q * 4 + c];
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
      const sig = t.h + '|' + t.s, now = performance.now();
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
      this._commitRegion(i0, j0, Math.min(this.res - 1, i0 + TILE - 1), Math.min(this.res - 1, j0 + TILE - 1), true);
      // edição remota não deve virar "suja" localmente
      if (this._localDirty.size !== keep || this._localDirty.has(key)) this._localDirty.delete(key);
      any = true;
    }
    if (keys.some(k => k === 'grass' || k.startsWith('grass.'))) this._applyGrassSettings(e.grass || {});
    if (any) this._finishBounds();
    void prev;
  }

  _finishBounds() {
    if (!this._boundsDirty) return;
    this._boundsDirty = false;
    this.geometry.computeBoundingBox();
    this.geometry.computeBoundingSphere();
  }

  // ---------------------------------------------------------------- quadro a quadro
  tick(dt, t, camera) {
    const scene = this.ctx.engine?.scene;
    updateGrassShared(scene, camera || this.ctx.engine?.camera, t);
    this._syncWorld();
    // regenera no máximo 2 blocos de grama por quadro
    let n = 0;
    for (const key of this._dirtyChunks) {
      const ch = this.chunks?.[key];
      this._dirtyChunks.delete(key);
      if (ch) this._fillChunk(ch);
      if (++n >= 2) break;
    }
    if (this._boundsDirty && !this._painting) this._finishBounds();
    // LOD por distância (menos lâminas longe da câmera)
    const cam = GRASS_SHARED.uCamPos.value;
    const ff = Math.max(0, Math.min(0.3, this.grassCfg?.flowers || 0)) * seasonFactors(NATURE_U.uNatSeason.value).flowers;
    for (const ch of this.chunks || []) {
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

  // ---------------------------------------------------------------- descarte
  _disposeGrass() {
    for (const ch of this.chunks || []) { ch.mesh.removeFromParent(); ch.mesh.geometry.dispose(); if (ch.flower) { ch.flower.removeFromParent(); ch.flower.geometry.dispose(); } }
    this.chunks = [];
    this.grassMat?.dispose();
    this.grassMat = null;
    this.flowerMat?.dispose();
    this.flowerMat = null;
    this.grassGroup?.removeFromParent();
    this.grassGroup = null;
  }

  _disposeAll() {
    this._disposeGrass();
    if (this.mesh) { this.mesh.removeFromParent(); this.geometry.dispose(); this.material.dispose(); this.mesh = null; this.geometry = null; }
    if (this.apron) { this.apron.geometry.dispose(); this.apron.material.dispose(); this.apron = null; }
    if (this.skirt) { this.skirt.geometry.dispose(); this.skirt.material.dispose(); this.skirt = null; }
    this.contentGroup?.removeFromParent();
    this.contentGroup = null;
    this.heightTex?.dispose();
    this.splatTex?.dispose();
  }

  dispose() {
    this._disposeAll();
    this.root.removeFromParent();
    this._restoreWorld();
  }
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
];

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
    this.relief = true;
    this.painting = false;
    this.dirty = new Set();
    this._flushT = null;
    this._lastApply = 0;
    this._creating = null;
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
    const size = Math.max(20, Math.min(240, Math.max(x1 - x0, z1 - z0)));
    let cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (at) { cx = Math.max(at.x - size / 2 + 6, Math.min(at.x + size / 2 - 6, cx)); cz = Math.max(at.z - size / 2 + 6, Math.min(at.z + size / 2 - 6, cz)); }
    const ent = { kind: 'terrain', ...TERRAIN_DEFAULTS(), size, center: [Math.round(cx * 100) / 100, Math.round(cz * 100) / 100], res: Math.max(64, Math.min(256, Math.round(size * 2))) };
    this.app.toast('Criando terreno…', 'info', 1500);
    this._creating = st.createEntity(ent).then(async () => {
      for (let i = 0; i < 100 && !this.view; i++) await new Promise(r => setTimeout(r, 30));
      this._creating = null;
      this.app._renderToolOptions?.();
      return this.view;
    }).catch(err => { this._creating = null; this.app.toast(err.message, 'error'); return null; });
    return this._creating;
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
    if (!v) return;
    this._lastApply = performance.now();
    this._pendingP = null;
    let mode = this.mode.mode;
    if (this._invert && mode === 'raise') mode = 'lower';
    else if (this._invert && mode === 'lower') mode = 'raise';
    const from = this._lastP, spacing = Math.max(0.15, this.radius * 0.3);
    const n = from ? Math.min(60, Math.ceil(Math.hypot(p.x - from.x, p.z - from.z) / spacing)) : 1;
    let changed = false;
    for (let k = 1; k <= n; k++) {
      const f = from ? k / n : 1;
      const x = from ? from.x + (p.x - from.x) * f : p.x, z = from ? from.z + (p.z - from.z) * f : p.z;
      const keys = v.applyBrush({ x, z, radius: this.radius, strength: this.strength, mode, layer: this.mode.layer, relief: this.relief, target: this._flatT });
      for (const key of keys) { this.dirty.add(key); changed = true; }
    }
    if (!changed && !this._outWarned && v.surfaceHeightAt(p.x, p.z) === null) {
      this._outWarned = true;
      this.app.toast('Fora do terreno — a área pintável é o quadrado do terreno (aumente em "Área do terreno").', 'info', 3000);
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
    const grassBox = el('details', { open: !!this._grassOpen, ontoggle: e => { this._grassOpen = e.target.open; } },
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
      ));
    box.append(...[
      el('div', { style: { fontWeight: '600' } }, '🖌️ Pincel de terreno — ' + this.mode.label.replace(/^\S+\s/, '')),
      modeGrid,
      slider('Raio', 0.5, 15, 0.5, () => this.radius, x => { this.radius = x; }, x => x.toFixed(1) + 'm'),
      slider('Força', 0.05, 1, 0.05, () => this.strength, x => { this.strength = x; }, x => Math.round(x * 100) + '%'),
      el('label.check-row', el('input', { type: 'checkbox', checked: this.relief, onchange: e => { this.relief = e.target.checked; } }), 'Relevo leve nas estradas'),
      el('div.hint', 'Arraste no chão para pintar · Shift inverte elevar/rebaixar'),
      v ? grassBox : el('div.hint', 'O terreno é criado no primeiro traço.'),
      el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '3px', marginTop: '2px' } },
        el('button.mini', { title: 'Cobre o mapa inteiro de grama', onclick: async () => { const tv = await this._ensureTerrain(); if (tv) this._sendAll(tv.fillLayer('grass')); } }, '🌿 Tudo grama'),
        v ? el('button.mini', { title: 'Remove todo o relevo (mantém a pintura)', onclick: () => { const tv = this.view; if (tv) this._sendAll(tv.flattenAll()); } }, '▬ Aplainar') : null,
        v ? el('button.mini', { title: 'Apaga pintura e relevo (volta ao estado inicial)', onclick: () => { const tv = this.view; if (tv && confirm('Limpar todo o terreno (pintura e relevo)?')) { this.dirty.clear(); this.app.store.updateEntity(tv.e.id, { tiles: {}, ops: TERRAIN_DEFAULTS().ops }); } } }, '🧹 Limpar') : null,
        v ? el('button.mini', { title: `Área do terreno: ${Math.round(v.size)} m (recria o terreno maior; a pintura atual é apagada)`, onclick: () => { const tv = this.view; const n = Number(prompt('Tamanho do terreno (m, 20–240). A pintura atual será apagada.', String(Math.round(tv.size)))); if (n >= 20 && n <= 240) this.app.store.updateEntity(tv.e.id, { size: n, res: Math.max(64, Math.min(256, Math.round(n * 2))), tiles: {} }); } }, '📐 Área') : null,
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
  app.interaction.registerTool(new TerrainBrushTool(app));
}
