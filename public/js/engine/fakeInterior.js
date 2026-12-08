// V8 (U-B, 6.1 camada 2) — INTERIORES FALSOS COM PROFUNDIDADE atrás das janelas altas ("interior mapping").
// Cada janela vira um cartão (quad) logo atrás do vidro; o shader traça o raio do olho até uma caixa-cômodo imaginária
// (fundo, duas paredes, piso e teto) e lê a cor num atlas procedural de 8 cômodos — o parallax muda conforme a câmera anda.
// Material ÚNICO e compartilhado (MeshBasic + onBeforeCompile com chave de programa fixa): nenhuma variante de shader nova em jogo;
// a luz acesa à noite é UM uniform (uNight, atualizado a cada 500 ms por mods/buildingsU.js), nada por quadro.
// O cartão só aparece de FORA (FrontSide, normal para fora): por dentro some e não tapa a vista real do cômodo.
//
// API (para outros pacotes — ex.: garagens, lojas 24h):
//   • Qualquer construção moderna gerada por buildFromPlan já ganha cartões nas janelas de andares ≥ 1 (plan.fakeInterior = false desliga).
//   • Em janelas escolhidas (ex.: faixa alta de um galpão): `addFakeInteriors(B, list, { seed })` de build/rooftops.js
//       list = [{ x, z, y, w, h, nx, nz, level?, litChance? }]  (coords locais do Builder; nx/nz = normal para fora, eixo ±1)
//     → emite props 'pack:bld-fakeint' (um por andar, `level` = andar: some junto com ele).
//   • Direto na cena (sem Builder): `fakeInteriorObject({ cards })` devolve o Object3D; cada cartão =
//       [cx, cy, cz, nx, nz, w, h, variante 0..7, aceso 0|1, profundidade m, larguraDoCômodo, pisoY (rel. ao centro), alturaDoCômodo, desvioX]
//   • `setFakeInteriorNight(k)` (0 dia … 1 noite) e `fakeInteriorMaterial()` (compartilhado; aquecer com scenes.warmObject uma vez).
import * as THREE from 'three';
import { registerPrimitive } from './primitives.js';

export const FAKEINT_VARIANTS = 8;
const TILE = 128, ROWS = 4; // linhas do atlas: 0 fundo, 1 paredes laterais, 2 piso, 3 teto

let _atlas = null;
const _uni = { uAtlas: { value: null }, uNight: { value: 0 } };
let _mat = null;

const rng = seed => { let a = (seed >>> 0) || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** Definições dos 8 cômodos (paleta + mobília desenhada no fundo). */
const ROOMS = [
  { name: 'sala', wall: '#d6c3a0', floor: '#7a5636', ceil: '#efe9dc', furn: 'sofa' },
  { name: 'escritório', wall: '#c9d3d8', floor: '#4a5560', ceil: '#f0f2f4', furn: 'desk' },
  { name: 'quarto', wall: '#b4bfd6', floor: '#8c6a4a', ceil: '#eceff5', furn: 'bed' },
  { name: 'cozinha', wall: '#ece4cc', floor: '#9aa3a8', ceil: '#f4f1e8', furn: 'kitchen' },
  { name: 'sala de TV', wall: '#8f9c86', floor: '#5c4a3a', ceil: '#e6e8e0', furn: 'tv' },
  { name: 'biblioteca', wall: '#6b4a35', floor: '#3e2d22', ceil: '#cdbfa8', furn: 'books' },
  { name: 'clínica', wall: '#e3efed', floor: '#c4d2d3', ceil: '#f6fafa', furn: 'clinic' },
  { name: 'loja', wall: '#e8dcc2', floor: '#8a8f94', ceil: '#f3f3f0', furn: 'shelves' },
];

function shade(ctx, w, h, k) { // vignette suave: cantos mais escuros dão sensação de profundidade
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${k})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}
function drawBack(ctx, R, r, S) { // parede do fundo: tile 128×128 (y=0 em cima = teto)
  ctx.fillStyle = r.wall; ctx.fillRect(0, 0, S, S);
  const gr = ctx.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, 'rgba(0,0,0,0.16)'); gr.addColorStop(0.3, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.1)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, S - 8, S, 8); // rodapé
  const f = r.furn, floorY = S - 8;
  const box = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  if (f === 'sofa') {
    box(18, floorY - 30, 64, 30, '#7d4f3f'); box(18, floorY - 40, 64, 14, '#8a5a48'); box(12, floorY - 28, 10, 28, '#6a4034'); box(78, floorY - 28, 10, 28, '#6a4034');
    box(92, 20, 26, 34, '#3a4a5a'); box(95, 23, 20, 28, '#a3c4d8'); // quadro
    box(100, floorY - 52, 3, 52, '#444'); box(94, floorY - 60, 15, 10, '#ffd88a'); // abajur
  } else if (f === 'desk') {
    box(14, floorY - 24, 78, 6, '#5b4636'); box(18, floorY - 18, 5, 18, '#3a2f26'); box(83, floorY - 18, 5, 18, '#3a2f26');
    box(38, floorY - 50, 30, 24, '#14181c'); box(41, floorY - 47, 24, 18, '#7fb8e6'); box(50, floorY - 28, 6, 6, '#14181c'); // monitor
    box(96, 18, 24, 60, '#5a4a3c'); for (let i = 0; i < 4; i++) box(98, 22 + i * 14, 20, 3, '#cdbfa8'); // estante
  } else if (f === 'bed') {
    box(10, floorY - 24, 90, 24, '#e8e4dc'); box(10, floorY - 44, 8, 44, '#6d5240'); box(14, floorY - 30, 40, 8, '#9db6d3');
    box(104, floorY - 22, 16, 22, '#6d5240'); box(108, floorY - 36, 8, 14, '#ffd88a'); // criado-mudo + abajur
    box(36, 22, 40, 28, '#cfa86b'); box(38, 24, 36, 24, '#e8d9b0'); // quadro
  } else if (f === 'kitchen') {
    box(0, floorY - 36, S, 36, '#cfd3d6'); box(0, floorY - 40, S, 5, '#6b6f74'); box(0, 14, S, 26, '#f1efe6');
    for (let i = 0; i < 4; i++) box(4 + i * 31, 16, 27, 22, '#e5e1d3');
    box(86, floorY - 78, 30, 78, '#d8dde0'); box(110, floorY - 66, 3, 20, '#555'); // geladeira
  } else if (f === 'tv') {
    box(26, floorY - 22, 76, 22, '#3a2c22'); box(36, floorY - 62, 56, 34, '#0e1014'); box(39, floorY - 59, 50, 28, '#3a78b4');
    box(8, floorY - 54, 16, 54, '#4a3a2c'); box(104, floorY - 60, 14, 60, '#4a3a2c');
  } else if (f === 'books') {
    for (let c = 0; c < 3; c++) { box(4 + c * 41, 10, 4, S - 18, '#3a2a1f'); for (let row = 0; row < 6; row++) { box(8 + c * 41, 12 + row * 17, 33, 2, '#2a1c13'); let x = 8 + c * 41; while (x < 38 + c * 41) { const wd = 3 + R() * 4; box(x, 12 + row * 17 - 12, wd, 12, ['#8c3a2a', '#2f5d8c', '#3a7a4a', '#c9a227', '#6a3a7a'][Math.floor(R() * 5)]); x += wd + 0.5; } } }
  } else if (f === 'clinic') {
    box(14, floorY - 26, 70, 20, '#f2f5f5'); box(14, floorY - 32, 18, 8, '#c8dbe6'); box(90, floorY - 46, 22, 46, '#cfd9dc'); box(94, 24, 14, 16, '#0e1014'); box(96, 26, 10, 12, '#7fe0a6');
    box(0, 0, S, 8, '#5bb6b0'); // faixa
  } else { // loja: prateleiras com produtos coloridos
    for (let row = 0; row < 4; row++) { box(8, 22 + row * 24, 112, 3, '#6b6f74'); let x = 10; while (x < 116) { const wd = 5 + R() * 6; box(x, 22 + row * 24 - 14 - R() * 4, wd, 14 + R() * 4, ['#d62828', '#f7b538', '#2a9d8f', '#3a86ff', '#ffffff', '#ff6fb5'][Math.floor(R() * 6)]); x += wd + 1; } }
  }
  shade(ctx, S, S, 0.28);
}
function drawSide(ctx, R, r, S) {
  ctx.fillStyle = r.wall; ctx.fillRect(0, 0, S, S);
  const gr = ctx.createLinearGradient(0, 0, S, 0); gr.addColorStop(0, 'rgba(0,0,0,0.0)'); gr.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0, S - 8, S, 8);
  if (R() < 0.7) { ctx.fillStyle = ['#3a4a5a', '#7d4f3f', '#2f5d3a'][Math.floor(R() * 3)]; ctx.fillRect(40 + R() * 20, 26, 28, 20); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(43, 29, 22, 14); }
  shade(ctx, S, S, 0.3);
}
function drawFloor(ctx, R, r, S) {
  ctx.fillStyle = r.floor; ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 1;
  for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.moveTo(0, i * 16); ctx.lineTo(S, i * 16); ctx.stroke(); }
  for (let i = 0; i < 10; i++) { const y = Math.floor(R() * 8) * 16; ctx.beginPath(); ctx.moveTo(R() * S, y); ctx.lineTo(R() * S, y + 16); ctx.stroke(); }
  const g = ctx.createLinearGradient(0, 0, 0, S); g.addColorStop(0, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0.05)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  if (R() < 0.6) { ctx.fillStyle = ['rgba(122,43,43,0.55)', 'rgba(43,74,122,0.5)', 'rgba(70,110,70,0.5)'][Math.floor(R() * 3)]; ctx.fillRect(24, 28, 80, 70); } // tapete
}
function drawCeil(ctx, R, r, S) {
  ctx.fillStyle = r.ceil; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = 'rgba(255,248,220,0.95)'; ctx.fillRect(40, 44, 48, 40); // painel/luminária
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.strokeRect(40, 44, 48, 40);
  shade(ctx, S, S, 0.2);
}

/** Atlas procedural dos cômodos (1024×512, em cache). */
export function fakeInteriorAtlas() {
  if (_atlas) return _atlas;
  const c = document.createElement('canvas');
  c.width = TILE * FAKEINT_VARIANTS; c.height = TILE * ROWS;
  const g = c.getContext('2d');
  ROOMS.forEach((r, i) => {
    const R = rng(1000 + i * 77);
    [drawBack, drawSide, drawFloor, drawCeil].forEach((fn, row) => {
      g.save(); g.translate(i * TILE, row * TILE); g.beginPath(); g.rect(0, 0, TILE, TILE); g.clip();
      fn(g, R, r, TILE);
      g.restore();
    });
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.userData.shared = true;
  _atlas = t;
  _uni.uAtlas.value = t;
  return t;
}

/** Material único e compartilhado (nunca troca de variante de shader). */
export function fakeInteriorMaterial() {
  if (_mat) return _mat;
  fakeInteriorAtlas();
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true });
  m.userData.shared = true;
  m.customProgramCacheKey = () => 'vtt-fakeint-v1';
  m.onBeforeCompile = sh => {
    sh.uniforms.uAtlas = _uni.uAtlas; sh.uniforms.uNight = _uni.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aU; attribute vec3 aC; attribute vec4 aRoom; attribute vec4 aDim;
        varying vec3 vWP; varying vec3 vWU; varying vec3 vWN; varying vec3 vWC; varying vec4 vRoom; varying vec4 vDim;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWP = (modelMatrix * vec4(position, 1.0)).xyz;
        vWU = mat3(modelMatrix) * aU; vWN = mat3(modelMatrix) * normal;
        vWC = (modelMatrix * vec4(aC, 1.0)).xyz;
        vRoom = aRoom; vDim = aDim;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uAtlas; uniform float uNight;
        varying vec3 vWP; varying vec3 vWU; varying vec3 vWN; varying vec3 vWC; varying vec4 vRoom; varying vec4 vDim;
        vec2 fiTile(float variant, float row, vec2 uv) {
          uv = clamp(uv, 0.0, 1.0) * 0.96 + 0.02;
          return vec2((variant + uv.x) / 8.0, (3.0 - row + uv.y) / 4.0);
        }`)
      .replace('#include <map_fragment>', `
        {
          vec3 Dw = isOrthographic ? -normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])) : normalize(vWP - cameraPosition);
          vec3 Nn = normalize(vWN), Un = normalize(vWU);
          vec3 Vn = cross(Nn, Un);
          vec3 d = vec3(dot(Dw, Un), dot(Dw, Vn), -dot(Dw, Nn));
          if (abs(d.x) < 1e-4) d.x = d.x < 0.0 ? -1e-4 : 1e-4;
          if (abs(d.y) < 1e-4) d.y = d.y < 0.0 ? -1e-4 : 1e-4;
          d.z = max(d.z, 1e-3);
          vec3 rel = vWP - vWC;
          vec3 p0 = vec3(dot(rel, Un), dot(rel, Vn), 0.0);
          float rw = vDim.x, depth = vRoom.z, rh = vDim.z;
          float x0 = vDim.w - rw * 0.5, x1 = x0 + rw, y0 = vDim.y, y1 = y0 + rh;
          float tz = depth / d.z;
          float tx = d.x > 0.0 ? (x1 - p0.x) / d.x : (x0 - p0.x) / d.x;
          float ty = d.y > 0.0 ? (y1 - p0.y) / d.y : (y0 - p0.y) / d.y;
          float t = min(tz, min(tx, ty));
          vec3 h = p0 + d * t;
          float variant = floor(vRoom.x + 0.5);
          vec2 uv; float row;
          if (t == tz) { row = 0.0; uv = vec2((h.x - x0) / rw, (h.y - y0) / rh); }
          else if (t == tx) { row = 1.0; uv = vec2(h.z / depth, (h.y - y0) / rh); }
          else if (d.y < 0.0) { row = 2.0; uv = vec2((h.x - x0) / rw, h.z / depth); }
          else { row = 3.0; uv = vec2((h.x - x0) / rw, h.z / depth); }
          vec3 col = texture2D(uAtlas, fiTile(variant, row, uv)).rgb;
          float lit = vRoom.y;
          // dia: o interior é mais escuro que a rua (cômodo aceso um pouco menos); noite: aceso brilha quente, apagado quase some
          float k = mix(mix(0.5, 0.66, lit), mix(0.07, 1.25, lit), uNight);
          vec3 tint = mix(vec3(0.92, 0.97, 1.0), vec3(1.0, 0.86, 0.62), lit * uNight);
          col *= k * tint;
          col *= 1.0 - 0.3 * clamp(t / depth, 0.0, 1.0);
          diffuseColor.rgb = col;
        }`);
  };
  _mat = m;
  return m;
}

/** 0 = dia … 1 = noite (só escreve se mudou). */
export function setFakeInteriorNight(k) {
  const v = Math.min(1, Math.max(0, k));
  if (Math.abs(v - _uni.uNight.value) > 0.01) _uni.uNight.value = v;
}
export const fakeInteriorNight = () => _uni.uNight.value;

/** Geometria dos cartões: 4 vértices por janela (atributos por vértice: aU, aC, aRoom, aDim). */
export function fakeInteriorGeometry(cards) {
  const n = cards.length;
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), au = new Float32Array(n * 12), ac = new Float32Array(n * 12), uv = new Float32Array(n * 8);
  const ar = new Float32Array(n * 16), ad = new Float32Array(n * 16), idx = new Uint16Array(n * 6);
  cards.forEach((c, i) => {
    const [cx, cy, cz, nx, nz, w, h, variant, lit, depth, rw, floorY, roomH, xoff] = c;
    const ux = nz, uz = -nx; // U = cross(cima, N)
    for (let v = 0; v < 4; v++) {
      const sx = v === 0 || v === 3 ? -1 : 1, sy = v < 2 ? -1 : 1;
      const o = (i * 4 + v) * 3;
      pos[o] = cx + ux * sx * w / 2; pos[o + 1] = cy + sy * h / 2; pos[o + 2] = cz + uz * sx * w / 2;
      nor[o] = nx; nor[o + 1] = 0; nor[o + 2] = nz;
      au[o] = ux; au[o + 1] = 0; au[o + 2] = uz;
      ac[o] = cx; ac[o + 1] = cy; ac[o + 2] = cz;
      const p = (i * 4 + v) * 4;
      ar[p] = variant; ar[p + 1] = lit; ar[p + 2] = depth; ar[p + 3] = 0;
      ad[p] = rw; ad[p + 1] = floorY - h / 2; ad[p + 2] = roomH; ad[p + 3] = xoff; // piso relativo ao centro do cartão (floorY vem relativo à base da abertura)
    }
    const b = i * 4;
    idx.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aU', new THREE.BufferAttribute(au, 3));
  g.setAttribute('aC', new THREE.BufferAttribute(ac, 3));
  g.setAttribute('aRoom', new THREE.BufferAttribute(ar, 4));
  g.setAttribute('aDim', new THREE.BufferAttribute(ad, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

/**
 * Objeto 3D dos cartões. Ordem dos vértices: 0 = (−U, baixo), 1 = (+U, baixo), 2 = (+U, cima), 3 = (−U, cima) vista de fora
 * (anti-horário olhando para a normal), por isso a face da frente é a de fora.
 */
export function fakeInteriorObject(params) {
  const cards = Array.isArray(params?.cards) ? params.cards : [];
  const g = new THREE.Group();
  if (!cards.length) return g;
  const mesh = new THREE.Mesh(fakeInteriorGeometry(cards), fakeInteriorMaterial());
  mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.userData.noAO = true; mesh.userData.noPick = true;
  mesh.raycast = () => { };
  g.add(mesh);
  return { object: g, dispose: () => mesh.geometry.dispose() };
}

/** Registra a primitiva (importado por mods/buildingsU.js na inicialização). */
export function registerFakeInterior() {
  registerPrimitive('pack:bld-fakeint', { label: 'Interiores das janelas', category: 'Prédios', icon: '🪟', collider: 'none', hidden: true, build: p => fakeInteriorObject(p) });
}
