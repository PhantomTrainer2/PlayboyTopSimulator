// Porta (entidade 'door'): batente + folha(s) com estados aberta/fechada/trancada/destruída e modelos
// por tipo (`doorType`, ver build/doorTypes.js): madeira, velha (range e abre devagar), metal, vidro,
// de correr (`slide: 'left'|'right'`), automática dupla (cada folha corre para um lado; abre sozinha com
// o sensor — mods: build/doorsClient.js + servidor), dupla, shoji, fusuma, portão, cela, de enrolar e
// vai-e-vem. Som sintetizado por tipo (build/sounds.js), tocado em 3D na porta.
// buildDoorParts() também é usado pelas portas-objeto (prop 'door:<tipo>', build/doorProps.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sharedGeometry, sharedMaterial, boxesGeometry } from '../optimize.js';
import { segFrame, tagPick } from './structureUtil.js';
import { DOOR_TYPE, doorTypeOf } from '../../build/doorTypes.js';
import { playG } from '../../build/sounds.js';

const PI = Math.PI;
const r2 = n => Math.round(n * 100) / 100;
const std = (key, color, rough = 0.7, metal = 0, extra = {}) => sharedMaterial(`door|${key}|${color}|${rough}|${metal}|${JSON.stringify(extra)}`, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: metal, ...extra }));
const tint = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const glassMat = () => sharedMaterial('door|glass', () => new THREE.MeshStandardMaterial({ color: 0xcfe6f0, roughness: 0.05, metalness: 0.25, transparent: true, opacity: 0.22, depthWrite: false }));
const mesh = (parent, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
/** Caixas [w,h,d,x,y,z] numa geometria só (compartilhada pela chave). */
const bx = (key, list) => sharedGeometry('dv|' + key, () => boxesGeometry(list));

/**
 * V7 (V4, 3): funde as malhas opacas, sem textura e sem brilho de um grupo (batente ou folha) numa malha por
 * metalicidade, com a cor de cada peça em cor por vértice: menos desenhos e menos passadas de sombra por porta.
 * Peças de vidro, LED, textura, brilho ou com transformação própria ficam como estão. A rugosidade da malha fundida
 * é a média do grupo (diferença de 0,02 em média: a porta não muda de aparência à vista).
 */
const _fuseMats = new Map();
function fuseOpaque(grp) {
  const buckets = new Map();
  for (const o of grp.children) {
    if (!o.isMesh || Array.isArray(o.material) || o.userData.ledOn || o.userData.ledOff || o.userData.fromModel) continue;
    if (o.position.lengthSq() || o.rotation.x || o.rotation.y || o.rotation.z || o.scale.x !== 1 || o.scale.y !== 1 || o.scale.z !== 1) continue;
    const m = o.material;
    if (!m || m.type !== 'MeshStandardMaterial' || m.transparent || m.map || m.normalMap || m.roughnessMap || m.emissiveIntensity > 0 || m.side !== THREE.FrontSide) continue;
    const k = Math.round(m.metalness * 20);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(o);
  }
  for (const [k, list] of buckets) {
    if (list.length < 2) continue;
    const geos = [];
    let rough = 0;
    for (const o of list) {
      const src = o.geometry;
      const g = src.index ? src.toNonIndexed() : src.clone();
      for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
      if (!g.attributes.normal) g.computeVertexNormals();
      const c = o.material.color, n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      geos.push(g);
      rough += o.material.roughness;
    }
    rough = Math.round((rough / list.length) * 100) / 100;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const metal = k / 20;
    const mat = sharedMaterial(`door|vc|${rough}|${metal}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal }));
    for (const o of list) o.removeFromParent();
    mesh(grp, merged, mat);
  }
}

let _fusumaTex = null;
function fusumaTexture() {
  if (_fusumaTex) return _fusumaTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 512); grd.addColorStop(0, '#efe4c8'); grd.addColorStop(1, '#e2d3ad');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 512);
  g.fillStyle = 'rgba(200,60,40,.85)'; g.beginPath(); g.arc(180, 120, 34, 0, PI * 2); g.fill(); // sol
  g.fillStyle = 'rgba(70,80,90,.55)'; g.beginPath(); g.moveTo(0, 360); g.lineTo(70, 250); g.lineTo(130, 330); g.lineTo(200, 230); g.lineTo(256, 300); g.lineTo(256, 512); g.lineTo(0, 512); g.fill();
  g.fillStyle = 'rgba(40,50,60,.6)'; g.beginPath(); g.moveTo(0, 430); g.lineTo(90, 340); g.lineTo(170, 420); g.lineTo(256, 380); g.lineTo(256, 512); g.lineTo(0, 512); g.fill();
  g.strokeStyle = 'rgba(30,30,30,.7)'; g.lineWidth = 2; // grous
  for (const [x, y] of [[60, 140], [95, 170], [40, 190]]) { g.beginPath(); g.moveTo(x - 14, y); g.quadraticCurveTo(x, y - 10, x + 14, y); g.stroke(); }
  _fusumaTex = new THREE.CanvasTexture(c); _fusumaTex.colorSpace = THREE.SRGBColorSpace; _fusumaTex.userData.shared = true;
  return _fusumaTex;
}

/**
 * Modelo de uma porta no referencial local (x de 0 a len ao longo da abertura, y para cima, z = normal).
 * → { frame: Group, leaves: [{ obj, mode: 'rot'|'slide'|'lift'|'raise', sign, dist, max }], mats }
 */
export function buildDoorParts(typeId, { len = 1, h = 2.2, t = 0.08, fd = 0.2, color = null, slide = 'right', swing = 1 } = {}) {
  const T = DOOR_TYPE[typeId] || DOOR_TYPE.wood;
  const col = color || T.color;
  const L = r2(len), H = r2(h), TT = r2(t), FD = r2(fd);
  const key = `${T.id}|${L}|${H}|${TT}|${FD}|${slide}`;
  const frame = new THREE.Group();
  const leaves = [];
  const wood = std('wood', col, 0.68), frameM = std('frame', tint(col, 0.6), 0.8);
  const steel = std('steel', '#9aa1a8', 0.35, 0.85), dark = std('dark', '#2a2c30', 0.5, 0.6);
  const brass = std('brass', '#c9a227', 0.3, 1);
  const pivotAt = (x, y = 0) => { const p = new THREE.Group(); p.position.set(x, y, 0); return p; };
  const header = (m, thick = 0.1, posts = true) => mesh(frame, bx('fr' + (posts ? '' : 'h') + key + thick, [
    ...(posts ? [[thick, H + thick, FD, -thick / 2, (H + thick) / 2, 0], [thick, H + thick, FD, L + thick / 2, (H + thick) / 2, 0]] : []),
    [L + (posts ? thick * 2 : 0), thick, FD, L / 2, H + thick / 2, 0],
  ]), m);

  switch (T.id) {
    case 'old': {
      header(frameM, 0.12);
      const p = pivotAt(0);
      const boards = [];
      const n = Math.max(3, Math.round(L / 0.18));
      for (let i = 0; i < n; i++) { const w = (L - 0.02) / n; boards.push([w - 0.012, H - 0.03 - (i % 2) * 0.04, TT, 0.01 + w * (i + 0.5), (H - 0.03) / 2 - (i % 2) * 0.02, 0]); }
      mesh(p, bx('ob' + key, boards), std('oldwood', col, 0.95));
      mesh(p, bx('os' + key, [[L * 0.92, 0.07, TT + 0.025, L / 2, H * 0.2, 0], [L * 0.92, 0.07, TT + 0.025, L / 2, H * 0.78, 0], [0.05, H * 0.62, TT + 0.02, L * 0.5, H * 0.49, 0]]), std('rust', '#3b2a22', 0.85, 0.5));
      mesh(p, sharedGeometry('dv|ring' + L, () => { const g = new THREE.TorusGeometry(0.05, 0.01, 6, 14); g.translate(L - 0.12, H * 0.47, TT / 2 + 0.03); return g; }), std('rust', '#3b2a22', 0.85, 0.5));
      p.rotation.z = -0.006; // torta
      leaves.push({ obj: p, mode: 'rot', sign: swing, max: 0.9 * PI / 2 });
      break;
    }
    case 'metal': {
      header(steel, 0.1);
      const p = pivotAt(0);
      mesh(p, bx('ml' + key, [[L - 0.02, H - 0.02, TT, L / 2, H / 2, 0]]), std('metalp', col, 0.45, 0.75));
      const riv = [];
      for (const y of [0.15, H - 0.15]) for (let x = 0.08; x < L - 0.05; x += 0.14) riv.push([0.02, 0.02, TT + 0.016, x, y, 0]);
      riv.push([L * 0.86, 0.22, TT + 0.01, L / 2, 0.14, 0]); // chapa de chute
      mesh(p, bx('mr' + key, riv), dark);
      mesh(p, bx('mb' + key, [[L * 0.62, 0.04, 0.05, L * 0.55, H * 0.47, TT / 2 + 0.05], [0.03, 0.03, 0.05, L * 0.28, H * 0.47, TT / 2 + 0.025], [0.03, 0.03, 0.05, L * 0.82, H * 0.47, TT / 2 + 0.025]]), steel);
      leaves.push({ obj: p, mode: 'rot', sign: swing, max: PI / 2 });
      break;
    }
    case 'glass': {
      header(std('alu', '#a8b0b8', 0.3, 0.8), 0.08);
      const p = pivotAt(0);
      const f = 0.06, alu = std('alu', '#a8b0b8', 0.3, 0.8);
      mesh(p, bx('gf' + key, [[L - 0.02, f, TT, L / 2, f / 2, 0], [L - 0.02, f * 1.6, TT, L / 2, H - f * 0.8, 0], [f, H, TT, f / 2, H / 2, 0], [f, H, TT, L - f / 2, H / 2, 0]]), alu);
      mesh(p, bx('gp' + key, [[L - 2 * f, H - 2.6 * f, 0.012, L / 2, H / 2 - 0.02, 0]]), glassMat());
      mesh(p, bx('gh' + key, [[0.025, H * 0.4, 0.03, L - 0.14, H * 0.5, TT / 2 + 0.05], [0.025, H * 0.4, 0.03, L - 0.14, H * 0.5, -TT / 2 - 0.05]]), steel);
      leaves.push({ obj: p, mode: 'rot', sign: swing, max: PI / 2 });
      break;
    }
    case 'sliding': {
      mesh(frame, bx('st' + key, [[L + 0.12, 0.08, FD, L / 2, H + 0.04, 0], [0.06, H, FD, -0.03, H / 2, 0], [0.06, H, FD, L + 0.03, H / 2, 0]]), frameM);
      const p = pivotAt(0);
      mesh(p, bx('sp' + key, [[L + 0.04, H - 0.01, Math.min(TT, 0.05), L / 2, H / 2, 0]]), std('slide', col, 0.55));
      mesh(p, bx('sh' + key, [[0.04, 0.22, 0.012, slide === 'left' ? L - 0.08 : 0.08, H * 0.48, Math.min(TT, 0.05) / 2 + 0.002], [0.04, 0.22, 0.012, slide === 'left' ? L - 0.08 : 0.08, H * 0.48, -Math.min(TT, 0.05) / 2 - 0.002]]), dark);
      leaves.push({ obj: p, mode: 'slide', dist: (slide === 'left' ? -1 : 1) * L * 0.94 });
      break;
    }
    case 'auto': {
      const alu = std('alu2', '#8c959e', 0.3, 0.8);
      mesh(frame, bx('ah' + key, [[L + 0.24, 0.32, Math.max(FD, 0.22), L / 2, H + 0.16, 0], [0.12, H, FD, -0.06, H / 2, 0], [0.12, H, FD, L + 0.06, H / 2, 0]]), alu);
      const on = mesh(frame, bx('al' + L, [[0.12, 0.03, 0.02, L / 2, H + 0.16, Math.max(FD, 0.22) / 2 + 0.01]]), std('ledg', '#0b0f0b', 0.5, 0, { emissive: new THREE.Color('#2bff6a'), emissiveIntensity: 2.5 }));
      const off = mesh(frame, bx('al' + L, [[0.12, 0.03, 0.02, L / 2, H + 0.16, Math.max(FD, 0.22) / 2 + 0.01]]), std('ledr', '#0f0b0b', 0.5, 0, { emissive: new THREE.Color('#ff3b30'), emissiveIntensity: 2 }));
      on.userData.ledOn = true; off.userData.ledOff = true;
      const half = L / 2;
      for (const s of [-1, 1]) {
        const p = pivotAt(s < 0 ? 0 : half);
        mesh(p, bx(`apf${s}` + key, [[half - 0.01, 0.07, 0.04, half / 2, 0.035, 0], [half - 0.01, 0.07, 0.04, half / 2, H - 0.035, 0], [0.05, H, 0.04, s < 0 ? 0.025 : half - 0.025, H / 2, 0], [0.03, H, 0.04, s < 0 ? half - 0.025 : 0.025, H / 2, 0]]), alu);
        mesh(p, bx(`apg${s}` + key, [[half - 0.06, H - 0.14, 0.012, half / 2, H / 2, 0]]), glassMat());
        leaves.push({ obj: p, mode: 'slide', dist: s * half * 0.94 });
      }
      break;
    }
    case 'double':
    case 'saloon': {
      const half = L / 2;
      const saloon = T.id === 'saloon';
      if (!saloon) header(frameM, 0.1);
      else mesh(frame, bx('sv' + key, [[0.08, H, FD, -0.04, H / 2, 0], [0.08, H, FD, L + 0.04, H / 2, 0]]), frameM);
      const y0 = saloon ? H * 0.22 : 0, y1 = saloon ? H * 0.78 : H - 0.01;
      for (const s of [-1, 1]) {
        const p = pivotAt(s < 0 ? 0 : L);
        const dir = s < 0 ? 1 : -1; // folha cresce para dentro da abertura
        const cx = dir * half / 2;
        mesh(p, bx(`dd${s}` + key + saloon, saloon
          ? [[half - 0.02, 0.06, TT, cx, y0 + 0.03, 0], [half - 0.02, 0.06, TT, cx, y1 - 0.03, 0], ...[0.2, 0.4, 0.6, 0.8].map(f => [0.035, y1 - y0 - 0.1, TT * 0.6, dir * half * f, (y0 + y1) / 2, 0]), [0.05, y1 - y0, TT, dir * 0.03, (y0 + y1) / 2, 0]]
          : [[half - 0.015, y1 - y0, TT, cx, (y0 + y1) / 2, 0]]), wood);
        if (!saloon) {
          mesh(p, bx(`di${s}` + key, [[half * 0.66, H * 0.32, TT + 0.02, cx, H * 0.68, 0], [half * 0.66, H * 0.32, TT + 0.02, cx, H * 0.27, 0]]), std('inset', tint(col, 0.82), 0.7));
          mesh(p, bx(`dk${s}` + key, [[0.03, 0.16, 0.05, dir * (half - 0.08), H * 0.48, TT / 2 + 0.03], [0.03, 0.16, 0.05, dir * (half - 0.08), H * 0.48, -TT / 2 - 0.03]]), brass);
        }
        leaves.push({ obj: p, mode: 'rot', sign: swing * (s < 0 ? 1 : -1), max: PI / 2 * (saloon ? 0.9 : 1) });
      }
      break;
    }
    case 'shoji':
    case 'fusuma': {
      const fw = std('shojiwood', T.id === 'shoji' ? '#6b4a2e' : '#3a2a1e', 0.75);
      mesh(frame, bx('jt' + key, [[L + 0.1, 0.07, FD, L / 2, H + 0.035, 0], [L + 0.1, 0.03, FD, L / 2, 0.015, 0], [0.05, H, FD, -0.025, H / 2, 0], [0.05, H, FD, L + 0.025, H / 2, 0]]), fw);
      const p = pivotAt(0);
      const tt = Math.min(TT, 0.035);
      if (T.id === 'shoji') {
        const bars = [[L, 0.045, tt, L / 2, 0.06, 0], [L, 0.045, tt, L / 2, H - 0.03, 0], [0.04, H, tt, 0.02, H / 2, 0], [0.04, H, tt, L - 0.02, H / 2, 0]];
        const nx = Math.max(2, Math.round(L / 0.3)), ny = Math.max(4, Math.round(H / 0.32));
        for (let i = 1; i < nx; i++) bars.push([0.015, H - 0.08, tt + 0.004, (L * i) / nx, H / 2, 0]);
        for (let j = 1; j < ny; j++) bars.push([L - 0.06, 0.015, tt + 0.004, L / 2, 0.08 + ((H - 0.12) * j) / ny, 0]);
        mesh(p, bx('jb' + key, bars), fw);
        mesh(p, bx('jp' + key, [[L - 0.06, H - 0.1, 0.006, L / 2, H / 2, 0]]), std('paper', '#f2ead6', 0.95, 0, { emissive: new THREE.Color('#f6e7c4'), emissiveIntensity: 0.18 }));
      } else {
        mesh(p, bx('fb' + key, [[L, 0.04, tt, L / 2, 0.02, 0], [L, 0.04, tt, L / 2, H - 0.02, 0], [0.035, H, tt, 0.0175, H / 2, 0], [0.035, H, tt, L - 0.0175, H / 2, 0]]), std('lacq', '#1d1512', 0.35));
        mesh(p, bx('fp' + key, [[L - 0.07, H - 0.08, tt - 0.004, L / 2, H / 2, 0]]), sharedMaterial('door|fusuma', () => new THREE.MeshStandardMaterial({ map: fusumaTexture(), roughness: 0.9 })));
        mesh(p, sharedGeometry('dv|hikite' + L + H + tt + slide, () => { const g = new THREE.CylinderGeometry(0.03, 0.03, tt + 0.008, 14); g.rotateX(PI / 2); g.translate(slide === 'left' ? L - 0.1 : 0.1, H * 0.48, 0); return g; }), brass);
      }
      leaves.push({ obj: p, mode: 'slide', dist: (slide === 'left' ? -1 : 1) * L * 0.92 });
      break;
    }
    case 'gate': {
      const iron = std('iron', col, 0.55, 0.7);
      mesh(frame, bx('gpst' + key, [[0.12, H + 0.25, 0.12, -0.08, (H + 0.25) / 2, 0], [0.12, H + 0.25, 0.12, L + 0.08, (H + 0.25) / 2, 0], [0.16, 0.08, 0.16, -0.08, H + 0.29, 0], [0.16, 0.08, 0.16, L + 0.08, H + 0.29, 0]]), iron);
      const p = pivotAt(0);
      const bars = [[L - 0.02, 0.04, 0.04, L / 2, 0.12, 0], [L - 0.02, 0.04, 0.04, L / 2, H * 0.55, 0], [L - 0.02, 0.04, 0.04, L / 2, H - 0.12, 0], [0.05, H, 0.05, 0.03, H / 2, 0], [0.05, H, 0.05, L - 0.03, H / 2, 0]];
      for (let x = 0.12; x < L - 0.08; x += 0.12) bars.push([0.022, H + 0.1, 0.022, x, (H + 0.1) / 2, 0]);
      mesh(p, bx('gb' + key, bars), iron);
      mesh(p, sharedGeometry('dv|gtips' + key, () => { const gs = []; for (let x = 0.12; x < L - 0.08; x += 0.12) { const c = new THREE.ConeGeometry(0.03, 0.1, 6); c.translate(x, H + 0.15, 0); gs.push(c); } const g = mergeGeometries(gs, false); gs.forEach(x => x.dispose()); return g; }), iron);
      leaves.push({ obj: p, mode: 'rot', sign: swing, max: PI / 2 });
      break;
    }
    case 'portcullis': { // P5 (5.7): grade levadiça: duas canaletas de ferro nos montantes e a folha de barras que SOBE inteira (modo 'raise')
      const iron = std('iron', col, 0.55, 0.7);
      mesh(frame, bx('pcg' + key, [[0.16, H + 0.4, 0.22, -0.08, (H + 0.4) / 2, 0], [0.16, H + 0.4, 0.22, L + 0.08, (H + 0.4) / 2, 0]]), iron);
      const p = pivotAt(0);
      const bars = [], bh = H - 0.2;
      for (let x = 0.15; x < L - 0.08; x += 0.3) bars.push([0.06, bh, 0.06, x, 0.2 + bh / 2, 0]);
      for (let y = 0.45; y < H - 0.1; y += 0.55) bars.push([L - 0.04, 0.06, 0.07, L / 2, y, 0]);
      bars.push([L - 0.04, 0.12, 0.09, L / 2, H - 0.06, 0]);
      mesh(p, bx('pcb' + key, bars), iron);
      mesh(p, sharedGeometry('dv|pctips' + key, () => { const gs = []; for (let x = 0.15; x < L - 0.08; x += 0.3) { const c = new THREE.ConeGeometry(0.045, 0.22, 6); c.rotateX(PI); c.translate(x, 0.11, 0); gs.push(c); } const g = mergeGeometries(gs, false); gs.forEach(x => x.dispose()); return g; }), iron);
      leaves.push({ obj: p, mode: 'raise', dist: Math.max(0.5, Math.min(3.5, H - 1.9)) });   // sobe no máximo 3,5 m: com a grade até a verga da barbacã (H ~6,4) o topo não passa do alto da barbacã
      break;
    }
    case 'cell': {
      const iron = std('celliron', col, 0.6, 0.75);
      mesh(frame, bx('cf' + key, [[L + 0.24, 0.16, Math.max(FD, 0.2), L / 2, H + 0.08, 0], [0.12, H, Math.max(FD, 0.2), -0.06, H / 2, 0], [0.12, H, Math.max(FD, 0.2), L + 0.06, H / 2, 0]]), iron);
      const p = pivotAt(0);
      const bars = [[L, 0.06, 0.05, L / 2, 0.1, 0], [L, 0.06, 0.05, L / 2, H * 0.5, 0], [L, 0.06, 0.05, L / 2, H - 0.06, 0]];
      for (let x = 0.06; x < L; x += 0.13) bars.push([0.035, H - 0.02, 0.035, x, H / 2, 0]);
      bars.push([0.12, 0.18, 0.09, slide === 'left' ? L - 0.1 : 0.1, H * 0.5, 0]); // fechadura
      mesh(p, bx('cb' + key, bars), iron);
      leaves.push({ obj: p, mode: 'slide', dist: (slide === 'left' ? -1 : 1) * L * 0.95 });
      break;
    }
    case 'rollup': {
      const st = std('rollst', '#5a6068', 0.5, 0.7);
      mesh(frame, bx('rf' + key, [[0.08, H, Math.max(FD, 0.16), -0.04, H / 2, 0], [0.08, H, Math.max(FD, 0.16), L + 0.04, H / 2, 0], [L + 0.2, 0.36, 0.36, L / 2, H + 0.18, 0.08]]), st);
      const p = pivotAt(0, H);
      const slats = [];
      const n = Math.max(6, Math.round(H / 0.1));
      for (let i = 0; i < n; i++) slats.push([L, H / n - 0.012, 0.035, L / 2, -(i + 0.5) * (H / n), 0]);
      slats.push([L * 0.25, 0.05, 0.06, L / 2, -H + 0.12, 0.03]);
      mesh(p, bx('rs' + key, slats), std('rollslat', col, 0.45, 0.65));
      leaves.push({ obj: p, mode: 'lift', dist: 0.94 });
      break;
    }
    default: { // madeira
      header(frameM, 0.1);
      const p = pivotAt(0);
      const im = std('inset', tint(col, 0.8), 0.7);
      mesh(p, bx('wl' + key, [[L - 0.02, H - 0.02, TT, L / 2, H / 2, 0]]), wood);
      mesh(p, bx('wi' + key, [[L * 0.7, H * 0.35, TT + 0.02, L / 2, H * 0.68, 0], [L * 0.7, H * 0.35, TT + 0.02, L / 2, H * 0.27, 0]]), im);
      mesh(p, sharedGeometry('dv|knob' + key, () => {
        const a = new THREE.SphereGeometry(0.04, 12, 8); a.translate(L - 0.12, H * 0.48, TT / 2 + 0.03);
        const b = new THREE.SphereGeometry(0.04, 12, 8); b.translate(L - 0.12, H * 0.48, -(TT / 2 + 0.03));
        const g = mergeGeometries([a, b], false); a.dispose(); b.dispose(); return g;
      }), brass);
      leaves.push({ obj: p, mode: 'rot', sign: swing, max: PI / 2 });
    }
  }
  // V8 (2.4g): olho mágico (anel metálico + lente escura) nos DOIS lados das folhas cheias (madeira, velha, metal)
  let peep = null;
  if (PEEP_TYPES.has(T.id) && leaves.length === 1 && L >= 0.6) {
    const py = Math.min(1.55, H * 0.72), px = L / 2;
    peep = { x: px, y: py };
    mesh(leaves[0].obj, sharedGeometry('dv|peepR' + TT + '|' + px + '|' + py, () => {
      const gs = [];
      for (const s of [-1, 1]) { const g = new THREE.TorusGeometry(0.017, 0.0055, 8, 18); g.translate(px, py, s * (TT / 2 + 0.003)); gs.push(g); }
      const m = mergeGeometries(gs, false); gs.forEach(x => x.dispose()); return m;
    }), steel);
    mesh(leaves[0].obj, sharedGeometry('dv|peepL' + TT + '|' + px + '|' + py, () => {
      const gs = [];
      for (const s of [-1, 1]) { const g = new THREE.CircleGeometry(0.0125, 14); if (s < 0) g.rotateY(PI); g.translate(px, py, s * (TT / 2 + 0.0035)); gs.push(g); }
      const m = mergeGeometries(gs, false); gs.forEach(x => x.dispose()); return m;
    }), dark);
  }
  // V7 (V4, 3): menos malhas por porta (batente e cada folha, por metalicidade)
  fuseOpaque(frame);
  for (const lf of leaves) fuseOpaque(lf.obj);
  return { frame, leaves, type: T, panelMat: wood, peep };
}

/** V8 (2.4g): tipos de porta com folha cheia (têm olho mágico). */
export const PEEP_TYPES = new Set(['wood', 'old', 'metal']);

/** Aplica a abertura k (0..1) às folhas. */
export function applyDoorOpen(parts, k, typeId) {
  // a velha abre aos trancos (para e continua) — ilusão de porta emperrada
  const kk = typeId === 'old' ? Math.min(1, k + Math.sin(k * 26) * 0.012 * (1 - k)) : k;
  for (const lf of parts.leaves) {
    if (lf.mode === 'rot') lf.obj.rotation.y = kk * lf.max * lf.sign;
    else if (lf.mode === 'slide') lf.obj.position.x = (lf.base ??= lf.obj.position.x) + lf.dist * kk;
    else if (lf.mode === 'lift') lf.obj.scale.y = Math.max(0.04, 1 - lf.dist * kk);
    else if (lf.mode === 'raise') lf.obj.position.y = (lf.baseY ??= lf.obj.position.y) + lf.dist * kk; // P5 (5.7): a grade sobe sem encolher
  }
  parts.frame.traverse(o => { if (o.userData.ledOn) o.visible = k > 0.02; if (o.userData.ledOff) o.visible = k <= 0.02; });
}

/**
 * V8 (2.4c): tábuas da barricada — um grupo por LADO (front = +z local, back = −z), até 3 por lado, pregadas na face do
 * batente. bar = { front: { planks, hp }, back: {…} }; x0/len = vão ao longo do eixo local x; ys = alturas das 3 tábuas;
 * off = distância do plano central até a face. Geometria/material compartilhados (nada a descartar por instância).
 */
export function buildBarricade(bar, { x0, len, ys, off, entityId }) {
  const g = new THREE.Group();
  g.name = 'barricade';
  const wood = std('barricade', '#8a6038', 0.85);
  const geo = sharedGeometry(`dv|barp|${r2(len)}`, () => boxesGeometry([[len + 0.18, 0.2, 0.04, 0, 0, 0]]));
  for (const side of ['front', 'back']) {
    const n = Math.min(3, Math.max(0, Math.round(bar?.[side]?.planks || 0)));
    const sg = side === 'front' ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const m = mesh(g, geo, wood);
      m.position.set(x0 + len / 2, ys[i], sg * (off + i * 0.014));
      m.rotation.z = ((i * 37 + (side === 'front' ? 3 : 11)) % 7 - 3) * 0.011;
      m.userData.entityId = entityId;
      m.userData.part = true;
    }
  }
  return g;
}

/**
 * V8 (P11): porta ENTREABERTA — `ajar` (0..0,5) numa porta que continua 'closed' (servidor, alcance, menus, olho mágico e batidas não mudam).
 * Só folha simples de giro (um único leaf 'rot'); nas demais o campo é ignorado. Devolve a fração de abertura da folha (0 = fechada).
 */
const ajarOf = (e, parts) => (e.state === 'closed' && e.ajar > 0 && !e.model && parts?.leaves?.length === 1 && parts.leaves[0].mode === 'rot' ? Math.min(0.5, e.ajar) : 0);

// ------------------------------------------------------------------ porta
export class DoorView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.hinge = new THREE.Group(); // compatibilidade (modelos importados giram aqui)
    this.root.add(this.hinge);
    this.angle = e.state === 'open' ? 1 : 0;
    this.update(e);
    if (e.state !== 'open') { this.angle = ajarOf(e, this.parts); applyDoorOpen(this.parts, this.angle, doorTypeOf(e).id); } // V8 (P11): já nasce entreaberta (sem animar do zero)
  }
  get pickables() { return [this.frame, this.hinge, ...(this.parts?.leaves || []).map(l => l.obj)].filter(Boolean); }
  update(e) {
    const prevState = this._state;
    this._state = e.state;
    this.e = e;
    const { len, angle } = segFrame(e.a, e.b);
    this.root.position.set(e.a[0], e.bottom || 0, e.a[1]);
    this.root.rotation.set(0, -angle, 0);
    const h = e.height ?? 2.2, t = e.thickness ?? 0.08;
    const host = this.ctx.hostWallFor?.(e);
    const fd = Math.max(t + 0.1, (host?.thickness ?? 0) + 0.04); // profundidade do batente
    const T = doorTypeOf(e);
    const key = JSON.stringify([T.id, r2(len), r2(h), r2(t), r2(fd), e.color, e.slide, e.swing, e.model, e.node]);
    if (key !== this._key) {
      this._key = key;
      this._rebuild(e, T, len, h, t, fd);
    }
    // destroços / cadeado
    for (const o of [this.lock, this.debris]) if (o) { o.removeFromParent(); o.traverse(c => { if (c.isSprite) { c.material.map?.dispose(); c.material.dispose(); } }); }
    this.lock = this.debris = null;
    const destroyed = e.state === 'destroyed';
    for (const lf of this.parts.leaves) lf.obj.visible = !destroyed;
    this.hinge.visible = !destroyed;
    if (destroyed) {
      this.debris = new THREE.Group();
      const g = sharedGeometry('dv|debris', () => new THREE.BoxGeometry(1, 1, 1));
      for (let i = 0; i < 6; i++) {
        const d = new THREE.Mesh(g, this.parts.panelMat);
        d.scale.set(0.1 + Math.random() * 0.3, 0.05, 0.1 + Math.random() * 0.5);
        d.position.set(Math.random() * len, 0.03, (Math.random() - 0.5) * 0.8);
        d.rotation.y = Math.random() * PI;
        d.castShadow = true;
        this.debris.add(d);
      }
      this.root.add(this.debris);
    }
    if (e.state === 'locked' && this.ctx.isGM()) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); g.font = '48px "Segoe UI Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🔒', 32, 36);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      this.lock = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
      this.lock.scale.set(0.35, 0.35, 1);
      this.lock.position.set(len / 2, h + 0.35, 0);
      this.lock.renderOrder = 15;
      this.lock.userData.helper = true;
      this.root.add(this.lock);
    }
    // V8 (2.4c): barricada (tábuas por lado)
    const barKey = JSON.stringify(e.barricade || null);
    if (barKey !== this._barKey || key !== this._barBuilt) {
      this._barKey = barKey; this._barBuilt = key;
      this._bar?.removeFromParent(); this._bar = null;
      if (e.barricade && !destroyed) {
        this._bar = buildBarricade(e.barricade, { x0: 0, len, ys: [h * 0.5, h * 0.28, h * 0.72], off: fd / 2 + 0.025, entityId: e.id });
        this.root.add(this._bar);
      }
    }
    tagPick(this.root, e.id);
    if (prevState && prevState !== e.state) {
      const pos = [(e.a[0] + e.b[0]) / 2, (e.bottom || 0) + 1.2, (e.a[1] + e.b[1]) / 2];
      const audio = this.ctx.audio;
      if (e.state === 'open') playG(audio, `door-${T.sound}-open`, { position: pos });
      else if (e.state === 'closed' && prevState === 'open') playG(audio, `door-${T.sound}-close`, { position: pos });
      else if (e.state === 'locked') audio?.playOneShot('lock', { position: pos });
      else if (e.state === 'closed' && prevState === 'locked') audio?.playOneShot('unlock', { position: pos });
      else if (e.state === 'destroyed') { this.ctx.vfx?.spawn('smoke', { position: pos }); audio?.playOneShot(T.id === 'metal' || T.id === 'cell' || T.id === 'gate' || T.id === 'rollup' ? 'metal-hit' : T.see ? 'glass' : 'wood-break', { position: pos }); }
    }
  }
  _rebuild(e, T, len, h, t, fd) {
    if (this.frame) this.frame.removeFromParent();
    for (const lf of this.parts?.leaves || []) lf.obj.removeFromParent();
    if (this._modelPanel) { this._modelPanel.removeFromParent(); this._modelPanel = null; this._modelKey = null; }
    this.parts = buildDoorParts(T.id, { len, h, t, fd, color: e.color || T.color, slide: e.slide || 'right', swing: e.swing === -1 ? -1 : 1 });
    this.frame = this.parts.frame;
    this.root.add(this.frame);
    for (const lf of this.parts.leaves) this.root.add(lf.obj);
    applyDoorOpen(this.parts, this.angle, T.id);
    // porta vinda do Blender/Unity: a malha original vira a folha (gira na dobradiça)
    if (e.model && e.node != null && e.node !== '' && Array.isArray(e.panelMatrix)) {
      for (const lf of this.parts.leaves) lf.obj.visible = false;
      this.frame.visible = false;
      this._modelLeaf = true;
      this._attachModelPanel(e);
    } else this._modelLeaf = false;
  }
  async _attachModelPanel(e) {
    const key = JSON.stringify([e.model, e.node, e.panelMatrix]);
    if (this._modelKey === key && this._modelPanel) return;
    this._modelKey = key;
    try {
      const { scene } = await this.ctx.assets.loadModelNode(e.model, e.node, e.modelName);
      if (this._modelKey !== key) return;
      scene.matrixAutoUpdate = false;
      scene.matrix.fromArray(e.panelMatrix);
      scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData.fromModel = true; } });
      this._modelPanel = scene;
      this.hinge.add(scene);
      tagPick(this.root, e.id);
    } catch (err) {
      console.warn('[porta] malha do modelo falhou', err);
      for (const lf of this.parts.leaves) lf.obj.visible = true;
      this.frame.visible = true;
    }
  }

  /**
   * V8 (2.4g): batida forte — tremor transitório da folha (sem trocar material). hits = instantes (s) das pancadas.
   * Soma um deslocamento ao ângulo/posição da folha em tick(); a porta continua como estava depois.
   */
  shake(power = 1, hits = [0, 0.45, 0.95]) {
    this._shk = { t: 0, power, hits, end: (hits[hits.length - 1] || 0) + 0.9 };
  }
  _shakeOff() {
    const S = this._shk;
    if (!S) return 0;
    let v = 0;
    for (const h of S.hits) { const d = S.t - h; if (d >= 0) v += Math.exp(-d * 9) * Math.sin(d * 46); }
    return v * 0.045 * S.power;
  }
  tick(dt) {
    if (this._shk) {
      this._shk.t += dt;
      const off = this._shakeOff();
      const T = doorTypeOf(this.e);
      applyDoorOpen(this.parts, this.angle, T.id);
      for (const lf of this.parts.leaves) {
        if (lf.mode === 'rot') lf.obj.rotation.y += off * lf.sign;
        else if (lf.mode === 'slide') lf.obj.position.x += off * 0.4;
        else if (lf.mode === 'lift' || lf.mode === 'raise') lf.obj.position.y += off * 0.3;
      }
      if (this._modelLeaf) this.hinge.rotation.y = this.angle * (PI / 2) * (this.e.swing === -1 ? -1 : 1) + off;
      if (this._shk.t >= this._shk.end) { this._shk = null; applyDoorOpen(this.parts, this.angle, T.id); if (this._modelLeaf) this.hinge.rotation.y = this.angle * (PI / 2) * (this.e.swing === -1 ? -1 : 1); }
      if (this._shk) return;
    }
    const target = this.e.state === 'open' ? 1 : ajarOf(this.e, this.parts);
    if (this.angle === target) return;
    const T = doorTypeOf(this.e);
    this.angle += (target - this.angle) * Math.min(1, dt * 5 * (this.e.speed || T.speed || 1));
    if (Math.abs(target - this.angle) < 0.002) this.angle = target;
    applyDoorOpen(this.parts, this.angle, T.id);
    if (this._modelLeaf) this.hinge.rotation.y = this.angle * (PI / 2) * (this.e.swing === -1 ? -1 : 1);
  }
  segments() {
    const e = this.e;
    const blocking = e.state === 'closed' || e.state === 'locked';
    if (!blocking) return [];
    const see = !!doorTypeOf(e).see;
    const b0 = e.bottom || 0;
    const view = this;
    // V8 (1.5c): `open` (0..1) é lido na hora pelo áudio: enquanto a porta fecha/abre ainda vaza som (leak = fração que passa)
    // V8 (P11): entreaberta = a linha de colisão é a FOLHA girada (dobradiça a → ponta), não a–b; a fresta deixa passar luz e visão
    let b = e.b;
    const aj = ajarOf(e, this.parts);
    if (aj > 0) {
      const lf = this.parts.leaves[0], dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], len = Math.max(0.01, Math.hypot(dx, dz));
      const ux = dx / len, uz = dz / len, phi = aj * lf.max * lf.sign, c = Math.cos(phi) * len, s = -Math.sin(phi) * len;
      b = [e.a[0] + ux * c - uz * s, e.a[1] + uz * c + ux * s];
    }
    return [{ id: e.id, door: true, a: e.a, b, bottom: b0, top: b0 + (e.height ?? 2.2), thickness: e.thickness ?? 0.08, move: true, vision: !see, light: !see, sound: true, leak: 0.85, get open() { return view.angle; } }];
  }
  /** V8 (1.5c): porta ABERTA não bloqueia (fora de `segments`), mas deixa só parte do som passar: o áudio usa esta lista. */
  soundPortal() {
    const e = this.e;
    if (e.state === 'closed' || e.state === 'locked') return null;
    if (this._portal) return this._portal;
    const view = this;
    return (this._portal = { id: e.id, door: true, get a() { return view.e.a; }, get b() { return view.e.b; }, leak: 0.85, get open() { return view.angle; } });
  }
  dispose() {
    this.root.traverse(o => {
      if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); return; }
      if (!o.isMesh || o.userData.fromModel) return;
      if (!o.geometry?.userData?.shared) o.geometry?.dispose();
      if (!o.material?.userData?.shared) o.material?.dispose();
    });
    this.root.removeFromParent();
  }
}
