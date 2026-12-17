// V8 (V1): ANEL DE FLORA em volta da câmera. Poucos InstancedMesh GLOBAIS (um por camada/arquétipo: ~13 desenhos para toda a
// vegetação rasteira do terreno), no lugar dos ~60-140 blocos de 16 m de antes.
//  - O mundo é dividido em células de 8 m; as instâncias de cada célula saem de ruído determinístico (fbm), nunca de grade uniforme
//    (manchas, clareiras, trilhas naturais, trechos falhados); o bioma decide a mistura de camadas.
//  - Instâncias ficam em "páginas" de 32 por camada (alocador com lista livre): célula nova ocupa páginas livres, célula que saiu
//    do anel marca as suas como mortas. Só as páginas tocadas sobem à GPU (addUpdateRange), com orçamento de ms por quadro.
//  - Distância: 4 faixas (densidade 1 / 0,5 / 0,22 / 0,09 e lâminas mais largas) + fade no shader; fora do quadro o vertex shader
//    descarta a instância antes de qualquer textura/ruído (frustum em uniform).
//  - Máscaras: camada de grama (splat) × máscara ✂️/🌱, retângulos sem grama (pisos/casas), água/buracos de lago (waterCoverAt/holeAtCPU).
//  - Costura de bordas: junção parede-chão, beira de terra/estrada e margem de água ganham grama alta, ervas, arbustos e juncos.
import * as THREE from 'three';
import { LAYERS, LAYER_INDEX, LAYER_FADE, SPECIES, SPECIES_INDEX, FIELD_PALETTES, archetypeGeometry, biomeOf, zoneSpeciesAt, carpetAt, noise2, fbm2, sstep, hash3, mulberry } from '../build/floraArchetypes.js';
import { FLORA_U, makeFloraMaterial, setFloraLook, forest } from './nature.js';
import { COVER_CPU, waterCoverAt, holeAtCPU } from './waterHoles.js';

const CELL = 8;                 // m por célula
const PAGE = 32;                // instâncias por página
const G = 15, GC = 3;           // lattice 1 m: 15×15 nós (margem de 3 m) cobrindo a célula
const BAND_T = [0.2, 0.4, 0.62], BAND_F = [1, 0.5, 0.22, 0.09];
const SCRATCH = 4096;           // instâncias máx. por camada por célula
const DEAD = 1e7;
// instâncias por m² (faixa 0, D = 1) e orçamento de capacidade por camada (D = 1, raio 80)
const DENS = { ground: 18, tuft: 3.6, tall: 0.45, reed: 2.6, fern: 0.24, bush: 0.07, weed: 0.8, rock: 0.14, flower: 2.2, scatter: 0.75, lotus: 0.26, cover: 10 };
const CAP0 = { ground: 34000, tuft: 24000, tall: 8000, reed: 3500, fern: 3800, bush: 2200, weed: 7500, rock: 2000, cup: 7000, spike: 4800, bouquet: 2000, jp: 4200, small: 6200, cover: 6000 };
const BERRY_C = ['#b3202a', '#2a3f7a', '#6a2a7a'], BUSHFLOWER_C = ['#f5f1e8', '#f0a0c0', '#f3d21a'];
const SCATTER = [SPECIES_INDEX.dandelion, SPECIES_INDEX.dandelionSeeds, SPECIES_INDEX.wildwhite, SPECIES_INDEX.forgetmenot];
/** P2: níveis do controle próprio de densidade da vegetação (Ajustes > Gráficos > floraDensity). 'auto' = segue o preset de Qualidade.
 *  Mesmos valores de grassDensity/grassRadius de QUALITY_PRESETS (engine/renderer.js). */
export const FLORA_LEVELS = { baixa: { d: 0.35, r: 50 }, media: { d: 0.6, r: 85 }, alta: { d: 1, r: 110 }, ultra: { d: 1.6, r: 130 } }; // V9 (1.1b): alcance maior (grama: só uniform, 0 chamadas a mais)
const COVER_VAR = { clover: 0, moss: 1, leaf: 2, petal: 3 };   // variante (aTint.a) de cada tipo na malha 'cover'
const _col = new THREE.Color();
const rgbOf = hex => { _col.set(hex); return [_col.r, _col.g, _col.b]; };
const u8 = v => Math.max(0, Math.min(255, Math.round(v * 255)));

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

export class FloraRing {
  /** view = TerrainView (heights, splat, gmask, gtall, _ng, surfaceHeightAt, _layerWeightAt…). cfg = grassCfg. opts = { density, radius, biome } */
  constructor(view, cfg, opts = {}) {
    this.v = view;
    this.cfg = cfg;
    this.D = Math.max(0.1, Number(opts.density) || 1) * Math.max(0.05, Math.min(3, (Number(cfg.density) || 22) / 22));
    this.R = Math.max(30, Math.min(140, Number(opts.radius) || 80));
    this.biomeId = opts.biome || 'medieval';
    this.biome = biomeOf(this.biomeId);
    this.seed = (hashStr(String(view.e?.id || 'terrain')) & 0x7fff) + 1;
    this.cells = new Map();
    this.queue = []; this.qi = 0;
    this.cx = NaN; this.cz = NaN; this.fx = 0; this.fz = 1;
    this.fields = new Map();
    this.patches = [];
    this.overflow = 0; this._lost = 0; this._lostL = new Array(LAYERS.length).fill(0); // _lost = instâncias geradas que não couberam (por geração; zera em stats(reset))
    this._treeN = -1; this._treeT = 0; this._treeGrid = new Map();
    this._covV = COVER_CPU.version;
    this._lastScan = { x: 1e9, z: 1e9 };
    this.coverK = 1;                       // P1: multiplicador da cobertura de solo (0 = desliga; usado no A/B dos testes)
    this._cv = new Int32Array(4);          // contadores por variante da célula em geração (trevo, musgo, folha, pétala)
    this._coverT = null;
    this.stat = { gen: 0, genMs: 0, maxCellMs: 0, uploads: 0 };
    const terr = { heightTex: view.heightTex, splatTex: view.splatTex, tMin: view.tMin, tSize: view.tSize, hRange: view.hRange, hOffset: view.hOffset };
    // V8: troca de preset reconstrói o anel mas REAPROVEITA o material (mesmo programa de shader: nada recompila e nada é descartado)
    this.material = opts.material || makeFloraMaterial({ color: cfg.color, height: cfg.height, wind: cfg.wind, variance: cfg.colorVariance, width: cfg.width ?? 1, terrain: terr });
    this.group = new THREE.Group();
    this.group.name = 'flora';
    this.group.userData.noAO = true; this.group.userData.noDepth = true;
    const scale = this.D * (this.R / 80) * (this.R / 80) * 1.5;
    this.layers = LAYERS.map(name => {
      let pages = Math.max(8, Math.ceil(CAP0[name] * scale / PAGE));
      // camadas com poucas instâncias por célula (a página é de 32): o limite real é o nº de células dentro do alcance da camada. Sem esse piso, rock/tall/fern/small
      // ficavam sem páginas, perdiam instâncias e _victim forçava novo scan sem parar (regeneração contínua). Só páginas usadas entram em hwm/instanceCount.
      { const rc = LAYER_FADE[name] * this.R + CELL; pages = Math.max(pages, Math.ceil(Math.PI * rc * rc / (CELL * CELL) * (name === 'cover' ? 1.8 : 1.3)) + 4); }
      const cap = pages * PAGE;
      const base = archetypeGeometry(name);
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      for (const k of ['position', 'normal', 'aVert', 'aVert2', 'aCol']) g.setAttribute(k, base.getAttribute(k));
      const off = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4).fill(0), 4), rnd = new THREE.InstancedBufferAttribute(new Uint8Array(cap * 4), 4, true), tin = new THREE.InstancedBufferAttribute(new Uint8Array(cap * 4), 4, true);
      for (let i = 0; i < cap; i++) off.array[i * 4] = DEAD;
      for (const a of [off, rnd, tin]) a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aOffset', off); g.setAttribute('aRand', rnd); g.setAttribute('aTint', tin);
      g.instanceCount = 0;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1e5);
      const mesh = new THREE.Mesh(g, this.material);
      mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.visible = false; // _flush mostra quando há instância
      mesh.raycast = () => { }; mesh.name = 'flora-' + name;
      mesh.userData.noAO = true; mesh.userData.noDepth = true; mesh.userData.flora = name;
      this.group.add(mesh);
      return { name, mesh, geo: g, off, rnd, tin, pages, cap, free: [], next: 0, hwm: 0, dirty: new Uint8Array(pages), dMin: 1e9, dMax: -1, any: false };
    });
    // lattice de campos da célula
    this.F = { cov: new Float32Array(G * G), dW: new Float32Array(G * G), wall: new Float32Array(G * G), shade: new Float32Array(G * G), wet: new Uint8Array(G * G) };
    this.S = LAYERS.map(() => ({ off: new Float32Array(SCRATCH * 4), rnd: new Uint8Array(SCRATCH * 4), tin: new Uint8Array(SCRATCH * 4), n: 0 }));
    this._tmpNg = [];
    this.setPatches(cfg.flowerPatches);
  }

  // ------------------------------------------------------------ configuração
  setPatches(list) {
    this.patches = [];
    if (Array.isArray(list)) for (const p of list) this.patches.push({ x: +p.x, z: +p.z, r: Math.max(1.5, Math.min(12, +p.r || 5)), cols: (p.colors?.length ? p.colors : ['#ff2a1a']).map(rgbOf), hex: (p.colors?.length ? p.colors : ['#ff2a1a']) });
    this.invalidateAll();
  }
  /** Campo de flores do mestre (prop flowerfield) sobre o terreno: { shape, w, d, density, palette, seed, x, z, yaw }. */
  addField(id, f) { this.fields.set(id, f); const r = Math.hypot(f.w, f.d) / 2 + 2; this.invalidate(f.x - r, f.z - r, f.x + r, f.z + r); }
  removeField(id) { const f = this.fields.get(id); if (!f) return; this.fields.delete(id); const r = Math.hypot(f.w, f.d) / 2 + 2; this.invalidate(f.x - r, f.z - r, f.x + r, f.z + r); }
  setLook(look) { setFloraLook(this.material, look); }
  setBiome(id) { if (id === this.biomeId) return; this.biomeId = id; this.biome = biomeOf(id); this.invalidateAll(); }

  /** Marca as células que tocam o retângulo para refazer (pincel, escavação de lago, piso novo…). */
  invalidate(x0, z0, x1, z1) {
    const c0 = Math.floor(x0 / CELL), c1 = Math.floor(x1 / CELL), r0 = Math.floor(z0 / CELL), r1 = Math.floor(z1 / CELL);
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > 4000) { this.invalidateAll(); return; }
    for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) { const c = this.cells.get(this._key(cx, cz)); if (c) c.stale = true; }
    this._lastScan.x = 1e9;
  }
  invalidateAll() { for (const c of this.cells.values()) c.stale = true; this._lastScan.x = 1e9; this._treeN = -1; }

  _key(cx, cz) { return (cx + 32768) * 65536 + (cz + 32768); }

  // ------------------------------------------------------------ por quadro
  /** center (x,z) do anel, dir (fx,fz) para onde a câmera olha, orçamento em ms. */
  update(cx, cz, fx, fz, budgetMs, ry) {
    FLORA_U.uRingC.value.set(cx, cz); FLORA_U.uRingR.value = this.R; FLORA_U.uRingY.value = ry;
    this.fx = fx; this.fz = fz;
    if (COVER_CPU.version !== this._covV) { this._covV = COVER_CPU.version; this.invalidateAll(); }
    const moved = Math.hypot(cx - this._lastScan.x, cz - this._lastScan.z);
    this.cx = cx; this.cz = cz;
    if (moved > 1.5 || (this.qi >= this.queue.length && this._lastScan.x > 1e8)) this._scan();
    const t0 = performance.now();
    while (this.qi < this.queue.length && performance.now() - t0 < budgetMs) {
      const cell = this.queue[this.qi++];
      if (!this.cells.has(cell.key) || cell.gone) continue;
      this._gen(cell);
    }
    this._flush();
  }

  /** Enche o anel de uma vez (entrada na cena): orçamento grande, uma vez. */
  prime(cx, cz, fx, fz, budgetMs, ry) { this.update(cx, cz, fx, fz, budgetMs, ry); }

  _bandOf(d, cur) {
    const R = this.R; let b = 0;
    for (let k = 0; k < 3; k++) { const th = BAND_T[k] * R + (cur > k ? -2 : cur >= 0 && cur <= k ? 2 : 0); if (d > th) b = k + 1; }
    return b;
  }

  _scan() {
    const R = this.R, cx = this.cx, cz = this.cz, v = this.v;
    this._lastScan.x = cx; this._lastScan.z = cz;
    const c0 = Math.floor((cx - R) / CELL) - 1, c1 = Math.floor((cx + R) / CELL) + 1, r0 = Math.floor((cz - R) / CELL) - 1, r1 = Math.floor((cz + R) / CELL) + 1;
    // solta o que ficou fora
    for (const [k, cell] of this.cells) if (Math.hypot((cell.cx + 0.5) * CELL - cx, (cell.cz + 0.5) * CELL - cz) > R + CELL * 1.3) { this._release(cell); cell.gone = true; this.cells.delete(k); }
    let room = 0; for (const L of this.layers) room += (L.free.length + (L.pages - L.next)) * PAGE; // instâncias livres nos pools
    const q = [];
    const tx0 = v.minX, tx1 = v.minX + v.size, tz0 = v.minZ, tz1 = v.minZ + v.size;
    for (let rz = r0; rz <= r1; rz++) for (let rx = c0; rx <= c1; rx++) {
      const x0 = rx * CELL, z0 = rz * CELL;
      if (x0 + CELL < tx0 || x0 > tx1 || z0 + CELL < tz0 || z0 > tz1) continue;
      const mx = x0 + CELL / 2, mz = z0 + CELL / 2, d = Math.hypot(mx - cx, mz - cz);
      if (d > R + CELL * 0.7) continue;
      const key = this._key(rx, rz);
      let cell = this.cells.get(key);
      const dl = d - CELL * 0.5;
      if (!cell) { cell = { key, cx: rx, cz: rz, band: -1, pages: LAYERS.map(() => null), counts: LAYERS.map(() => 0), cv: null, stale: false, gone: false, d }; this.cells.set(key, cell); }
      cell.d = d;
      const nb = this._bandOf(Math.max(0, dl), cell.band);
      if (cell.band < 0 || nb !== cell.band || cell.stale || (cell.starved > 0 && room >= cell.starved)) { // V8: célula que ficou sem páginas tenta de novo quando há espaço
        cell.want = nb;
        const dirn = d > 0.1 ? ((mx - cx) * this.fx + (mz - cz) * this.fz) / d : 0;
        q.push({ cell, p: d - 7 * dirn - (cell.band < 0 ? 0 : -3) });
      }
    }
    q.sort((a, b) => a.p - b.p);
    this.queue = q.map(e => e.cell); this.qi = 0;
  }

  // ------------------------------------------------------------ páginas
  _release(cell) {
    for (let li = 0; li < this.layers.length; li++) {
      const pg = cell.pages[li]; if (!pg) continue;
      const L = this.layers[li], A = L.off.array;
      for (const p of pg) {
        for (let i = 0; i < PAGE; i++) A[(p * PAGE + i) * 4] = DEAD;
        L.free.push(p); this._dirty(L, p);
      }
      cell.pages[li] = null; cell.counts[li] = 0;
    }
    cell.cv = null;
  }
  _dirty(L, p) { L.dirty[p] = 1; if (p < L.dMin) L.dMin = p; if (p > L.dMax) L.dMax = p; L.any = true; }
  _flush() {
    for (const L of this.layers) {
      if (!L.any) continue;
      for (const a of [L.off, L.rnd, L.tin]) a.clearUpdateRanges();
      let p = L.dMin;
      while (p <= L.dMax) {
        if (!L.dirty[p]) { p++; continue; }
        let q = p; while (q + 1 <= L.dMax && L.dirty[q + 1]) q++;
        const n = (q - p + 1) * PAGE * 4, s = p * PAGE * 4;
        L.off.addUpdateRange(s, n); L.rnd.addUpdateRange(s, n); L.tin.addUpdateRange(s, n);
        for (let k = p; k <= q; k++) L.dirty[k] = 0;
        p = q + 1;
      }
      L.off.needsUpdate = L.rnd.needsUpdate = L.tin.needsUpdate = true;
      L.dMin = 1e9; L.dMax = -1; L.any = false;
      L.geo.instanceCount = L.hwm * PAGE;
      L.mesh.visible = L.hwm > 0;
      this.stat.uploads++;
    }
  }
  /** V8: pool da camada cheio e a célula é PERTO: toma as páginas da célula mais distante (ela volta à fila com a banda refeita).
   *  Evita buraco perto da câmera depois de um salto de câmera/teleporte (o pool ainda guarda as células do ponto antigo). */
  _victim(li, cell) {
    let best = null, bd = cell.d + 12;
    for (const c of this.cells.values()) if (c !== cell && c.pages[li] && c.d > bd) { best = c; bd = c.d; }
    if (best) { this._release(best); best.band = -1; best.stale = false; best.starved = 0; this._lastScan.x = 1e9; }
    return best;
  }
  _write(li, S, cell) {
    const L = this.layers[li], n = S.n;
    if (!n) return;
    const np = Math.ceil(n / PAGE), pages = [];
    for (let k = 0; k < np; k++) {
      let p = L.free.length ? L.free.pop() : (L.next < L.pages ? L.next++ : -1);
      if (p < 0 && cell && this._victim(li, cell) && L.free.length) p = L.free.pop();
      if (p < 0) { this.overflow++; this._lost += n - k * PAGE; this._lostL[li] += n - k * PAGE; break; }
      pages.push(p);
      const i0 = k * PAGE, cnt = Math.min(PAGE, n - i0);
      L.off.array.set(S.off.subarray(i0 * 4, (i0 + cnt) * 4), p * PAGE * 4);
      L.rnd.array.set(S.rnd.subarray(i0 * 4, (i0 + cnt) * 4), p * PAGE * 4);
      L.tin.array.set(S.tin.subarray(i0 * 4, (i0 + cnt) * 4), p * PAGE * 4);
      for (let i = cnt; i < PAGE; i++) L.off.array[(p * PAGE + i) * 4] = DEAD;
      if (p + 1 > L.hwm) L.hwm = p + 1;
      this._dirty(L, p);
    }
    return pages;
  }

  // ------------------------------------------------------------ árvores (sombra para samambaias/arbustos)
  _trees() {
    const now = performance.now();
    let n = 0; for (const r of forest.trees) n++;
    if (n === this._treeN && now - this._treeT < 6000) return;
    this._treeN = n; this._treeT = now;
    const grid = new Map();
    for (const r of forest.trees) {
      if (!r.pos || /pine|palm/.test(r.species || '') && false) continue;
      const rad = Math.max(1.2, (r.realH || r.H || 5) * 0.3), k = Math.floor(r.pos.x / 12) * 4096 + Math.floor(r.pos.z / 12);
      let a = grid.get(k); if (!a) grid.set(k, a = []);
      a.push(r.pos.x, r.pos.z, rad);
    }
    this._treeGrid = grid;
  }
  _shadeAt(x, z) {
    const gx = Math.floor(x / 12), gz = Math.floor(z / 12);
    let best = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const a = this._treeGrid.get((gx + i) * 4096 + gz + j); if (!a) continue;
      for (let k = 0; k < a.length; k += 3) { const d = Math.hypot(x - a[k], z - a[k + 1]); const s = 1 - sstep(a[k + 2] * 0.45, a[k + 2] * 1.15 + 2, d); if (s > best) best = s; }
    }
    return best;
  }

  // ------------------------------------------------------------ geração da célula
  _ngHit(q, x, z) { const dx = x - q.cx, dz = z - q.cz, u = dx * q.c - dz * q.s, w = dx * q.s + dz * q.c; return Math.abs(u) <= q.hw && Math.abs(w) <= q.hd; }
  _ngDist(q, x, z) { const dx = x - q.cx, dz = z - q.cz, u = Math.abs(dx * q.c - dz * q.s) - q.hw, w = Math.abs(dx * q.s + dz * q.c) - q.hd; return Math.hypot(Math.max(u, 0), Math.max(w, 0)); }

  _pack(x0, z0, ng) {
    const v = this.v, F = this.F, st = v.step, R = v.res;
    let anyWet = false;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const k = j * G + i, x = x0 + i - GC, z = z0 + j - GC;
      const gy = v.surfaceHeightAt(x, z);
      if (gy === null) { F.cov[k] = 0; F.wet[k] = 0; F.wall[k] = 9; F.dW[k] = 9; F.shade[k] = 0; continue; }
      const si = Math.max(0, Math.min(R - 1, Math.round((x - v.minX) / st))) + Math.max(0, Math.min(R - 1, Math.round((z - v.minZ) / st))) * R;
      let c = v._layerWeightAt(x, z, 0) * (v.gmask[si] / 255);
      let wall = 9;
      if (ng) for (const q of ng) { const d = this._ngDist(q, x, z); if (d < wall) wall = d; if (d <= 0) c = 0; }
      const wet = (waterCoverAt(x, z, gy) || holeAtCPU(x, z, gy)) ? 1 : 0;
      if (wet) { c = 0; anyWet = true; }
      F.cov[k] = c; F.wet[k] = wet; F.wall[k] = wall; F.dW[k] = wet ? 0 : 9;
      F.shade[k] = (i >= GC && i < GC + 9 && j >= GC && j < GC + 9) ? this._shadeAt(x, z) : 0;
    }
    F.anyWet = anyWet;
    if (anyWet) {  // distância à água (chanfro 3-4)
      const d = F.dW;
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const k = j * G + i; let m = d[k]; if (i > 0) m = Math.min(m, d[k - 1] + 1); if (j > 0) { m = Math.min(m, d[k - G] + 1); if (i > 0) m = Math.min(m, d[k - G - 1] + 1.41); if (i < G - 1) m = Math.min(m, d[k - G + 1] + 1.41); } d[k] = m; }
      for (let j = G - 1; j >= 0; j--) for (let i = G - 1; i >= 0; i--) { const k = j * G + i; let m = d[k]; if (i < G - 1) m = Math.min(m, d[k + 1] + 1); if (j < G - 1) { m = Math.min(m, d[k + G] + 1); if (i < G - 1) m = Math.min(m, d[k + G + 1] + 1.41); if (i > 0) m = Math.min(m, d[k + G - 1] + 1.41); } d[k] = m; }
    }
  }
  _bl(arr, x, z, x0, z0) {
    const fx = Math.max(0, Math.min(G - 1.001, x - x0 + GC)), fz = Math.max(0, Math.min(G - 1.001, z - z0 + GC));
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * G + i;
    return (arr[k] * (1 - tx) + arr[k + 1] * tx) * (1 - tz) + (arr[k + G] * (1 - tx) + arr[k + G + 1] * tx) * tz;
  }

  _gen(cell) {
    const t0 = performance.now(), v = this.v;
    this._release(cell);
    const lost0 = this._lost;
    this._trees();
    const band = cell.want ?? 0; cell.band = band; cell.stale = false;
    const f = BAND_F[band], lodW = Math.min(2, 1 / Math.sqrt(f)), sizeK = Math.min(1.5, Math.pow(lodW, 0.6));
    const x0 = cell.cx * CELL, z0 = cell.cz * CELL, bm = this.biome.mix, D = this.D, seed = this.seed;
    const mid = Math.hypot(x0 + CELL / 2 - this.cx, z0 + CELL / 2 - this.cz);
    const ng = v._ng?.length ? v._ng.filter(q => q.x1 > x0 - 4 && q.x0 < x0 + CELL + 4 && q.z1 > z0 - 4 && q.z0 < z0 + CELL + 4) : null;
    const hasNg = !!(ng && ng.length);
    // V8 (V2, 3.4): paredes ao nível do chão que tocam a célula (faixa de terra nua + grama brotando nas junções)
    const wl = v.wallsIn?.(x0, z0, x0 + CELL, z0 + CELL, 1.2) || null;
    const wallD = (x, z) => { let d = 9; for (const w of wl) { const bx = w.bx - w.ax, bz = w.bz - w.az, pl = bx * bx + bz * bz, t = pl > 1e-6 ? Math.max(0, Math.min(1, ((x - w.ax) * bx + (z - w.az) * bz) / pl)) : 0; const e = Math.hypot(x - w.ax - bx * t, z - w.az - bz * t) - w.hw; if (e < d) d = e; } return d; };
    this._pack(x0, z0, hasNg ? ng : null);
    const F = this.F, hasWet = F.anyWet;
    for (const S of this.S) S.n = 0;
    const st = v.step, Rr = v.res, amt = Math.min(3, Math.max(0, (this.cfg.flowers ?? 0.05) * 20)) * bm.flowers;
    const rr = mulberry(hash3(cell.cx, cell.cz, seed) * 4294967295 | 0);
    const inLayer = name => mid - CELL * 0.75 < LAYER_FADE[name] * this.R;
    const exactW = (x, z) => { const si = Math.max(0, Math.min(Rr - 1, Math.round((x - v.minX) / st))) + Math.max(0, Math.min(Rr - 1, Math.round((z - v.minZ) / st))) * Rr; return v._layerWeightAt(x, z, 0) * (v.gmask[si] / 255); };
    const IDX_JP = LAYER_INDEX.jp, IDX_REED = LAYER_INDEX.reed;
    const push = (li, x, z, yo, edge, hmul, r0, tint, spec) => {
      const S = this.S[li]; if (S.n >= SCRATCH) return;
      // V8: a malha de cobertura (1 m) vaza ~1 m para dentro da estrada pintada; na borda confere o peso EXATO do ponto (nada de grama em estrada)
      if (x < v.minX || z < v.minZ || x > v.minX + v.size || z > v.minZ + v.size) return; // fora do terreno
      if (li !== IDX_JP && li !== IDX_REED && this._bl(F.cov, x, z, x0, z0) < 0.95 && exactW(x, z) < 0.05) return;
      const i = S.n++, o = i * 4;
      S.off[o] = x; S.off[o + 1] = z; S.off[o + 2] = yo; S.off[o + 3] = edge ? -lodW : lodW;
      S.rnd[o] = u8(r0); S.rnd[o + 1] = u8(Math.max(0, Math.min(1, (hmul - 0.5) / 2))); S.rnd[o + 2] = u8(rr()); S.rnd[o + 3] = u8(rr());
      S.tin[o] = u8(tint[0]); S.tin[o + 1] = u8(tint[1]); S.tin[o + 2] = u8(tint[2]); S.tin[o + 3] = spec;
    };
    const GREEN = [0, 0, 0];
    const kT = (x, z) => { const si = Math.max(0, Math.min(Rr - 1, Math.round((x - v.minX) / st))) + Math.max(0, Math.min(Rr - 1, Math.round((z - v.minZ) / st))) * Rr; return v.gtall[si] / 128; };
    const exact = (x, z) => {
      if (hasNg) for (const q of ng) if (this._ngHit(q, x, z)) return false;
      if (hasWet) { const gy = v.surfaceHeightAt(x, z) ?? 0; if (waterCoverAt(x, z, gy) || holeAtCPU(x, z, gy)) return false; }
      return true;
    };
    /** grade com jitter (espaçamento pela densidade da faixa). */
    const scan = (dens, fn, noD) => {
      const n = Math.min(64, Math.max(1, Math.ceil(CELL * Math.sqrt(Math.max(1e-4, dens * f * (noD ? 1 : D))))));
      const sp = CELL / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) fn(x0 + (i + rr()) * sp, z0 + (j + rr()) * sp);
    };
    const sd = seed;
    // --- camada 1 (rasteira) e 2 (tufos)
    if (inLayer('ground') && bm.ground > 0) scan(DENS.ground * bm.ground, (x, z) => {
      const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.1) return;
      const dn = fbm2(x * 0.11, z * 0.11, sd + 1);
      if (rr() > c * (0.3 + 0.7 * sstep(0.12, 0.5, dn))) return;
      if ((hasNg || hasWet) && !exact(x, z)) return;
      if (wl && wallD(x, z) < 0.38) return;   // V8 (V2): faixa de terra escura (shader do chão) fica à mostra junto à parede
      push(LAYER_INDEX.ground, x, z, -9999, false, (0.75 + rr() * 0.5) * kT(x, z), rr(), GREEN, 0);
    });
    if (inLayer('tuft') && bm.tuft > 0) scan(DENS.tuft * bm.tuft, (x, z) => {
      const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.1) return;
      const dn = fbm2(x * 0.08 + 9, z * 0.08, sd + 2);
      const tr = 1 - sstep(0, 0.05, Math.abs(fbm2(x * 0.04, z * 0.04, sd + 3) - 0.5));   // trilhas naturais
      const edgeW = sstep(0.08, 0.3, c) * (1 - sstep(0.55, 0.9, c));
      const p = (c * (0.14 + 0.86 * sstep(0.25, 0.6, dn)) * (1 - 0.88 * tr) + edgeW * 0.55) * bm.tuft;
      if (rr() > p) return;
      if ((hasNg || hasWet) && !exact(x, z)) return;
      push(LAYER_INDEX.tuft, x, z, -9999, edgeW > 0.3, (0.7 + rr() * 0.7) * kT(x, z), rr(), GREEN, 0);
    });
    // --- camada 3: grama alta (susuki/trigo) e juncos/taboas
    if (inLayer('tall') && bm.tall > 0) scan(DENS.tall * 3, (x, z) => {
      const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.1) return;
      const wallB = 1 - sstep(0, 1.6, this._bl(F.wall, x, z, x0, z0));
      const tw = sstep(0.55, 0.75, fbm2(x * 0.045, z * 0.045, sd + 4));
      const edgeW = sstep(0.08, 0.3, c) * (1 - sstep(0.55, 0.9, c));
      const p = c * (tw * 0.5 + wallB * 0.5 + edgeW * 0.35) * bm.tall * 1.1;
      if (rr() > p) return;
      if ((hasNg || hasWet) && !exact(x, z)) return;
      const tl = this.biome.tall; let variant = tl[tl.length - 1][0]; { let u = rr(), acc = 0; for (const [vv, w] of tl) { acc += w; if (u <= acc) { variant = vv; break; } } }
      const pc = this.biome.plume[variant], hex = pc[(rr() * pc.length) | 0];
      push(LAYER_INDEX.tall, x, z, -9999, edgeW > 0.3 || wallB > 0.4, (0.75 + rr() * 0.55) * kT(x, z), rr(), rgbOf(hex), variant);
    });
    if (hasWet && inLayer('reed') && bm.reed > 0) scan(DENS.reed, (x, z) => {
      const c = this._bl(F.cov, x, z, x0, z0), dw = this._bl(F.dW, x, z, x0, z0);
      if (c < 0.08 || dw > 3.2) return;
      if (rr() > (1 - sstep(0.4, 3.2, dw)) * bm.reed) return;
      if (!exact(x, z)) return;
      push(LAYER_INDEX.reed, x, z, -9999, true, 0.8 + rr() * 0.5, rr(), GREEN, rr() < 0.4 ? 1 : 0);
    });
    // --- camada 4: sub-bosque
    const wantUnder = (inLayer('fern') && bm.fern > 0) || (inLayer('bush') && bm.bush > 0) || (inLayer('weed') && bm.weed > 0) || (inLayer('rock') && bm.rock > 0);
    if (wantUnder) {
      if (inLayer('fern') && bm.fern > 0) scan(DENS.fern * 4, (x, z) => {
        const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.15) return;
        const sh = this._bl(F.shade, x, z, x0, z0), un = sstep(0.6, 0.82, fbm2(x * 0.05, z * 0.05, sd + 5));
        if (rr() > c * (sh * 0.95 + un * 0.14) * bm.fern * 0.55) return;
        if ((hasNg || hasWet) && !exact(x, z)) return;
        push(LAYER_INDEX.fern, x, z, -9999, false, (0.7 + rr() * 0.6) * kT(x, z), rr(), GREEN, 0);
      });
      if (inLayer('bush') && bm.bush > 0) scan(DENS.bush * 4, (x, z) => {
        const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.15) return;
        const sh = this._bl(F.shade, x, z, x0, z0), wallB = 1 - sstep(0.2, 1.8, this._bl(F.wall, x, z, x0, z0)), un = sstep(0.62, 0.82, fbm2(x * 0.045 + 3, z * 0.045, sd + 6));
        if (rr() > c * (sh * 0.35 + wallB * 0.55 + un * 0.08) * bm.bush * 0.8) return;
        if ((hasNg || hasWet) && !exact(x, z)) return;
        const u = rr(), spec = u < 0.35 ? 0 : u < 0.7 ? 1 : 2;
        const tint = spec === 1 ? rgbOf(BERRY_C[(rr() * 3) | 0]) : spec === 2 ? rgbOf(BUSHFLOWER_C[(rr() * 3) | 0]) : GREEN;
        push(LAYER_INDEX.bush, x, z, -9999, wallB > 0.4, (0.7 + rr() * 0.7) * kT(x, z), rr(), tint, spec);
      });
      if (inLayer('weed') && bm.weed > 0) scan(DENS.weed * 2, (x, z) => {
        const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.08) return;
        const wallB = 1 - sstep(0, 1.4, this._bl(F.wall, x, z, x0, z0)), edgeW = sstep(0.08, 0.3, c) * (1 - sstep(0.55, 0.9, c)), wn = sstep(0.55, 0.78, fbm2(x * 0.06 + 20, z * 0.06, sd + 7));
        if (rr() > (c * (0.12 + wn * 0.4) + edgeW * 0.7 + wallB * 0.7 * c) * bm.weed * 0.5) return;
        if ((hasNg || hasWet) && !exact(x, z)) return;
        push(LAYER_INDEX.weed, x, z, -9999, edgeW > 0.3 || wallB > 0.3, (0.7 + rr() * 0.7) * kT(x, z), rr(), GREEN, rr() < 0.4 ? 1 : 0);
      });
      if (inLayer('rock') && bm.rock > 0) scan(DENS.rock * 4, (x, z) => {
        const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.2) return;
        if (rr() > c * (0.12 + 0.8 * sstep(0.64, 0.8, fbm2(x * 0.07, z * 0.07, sd + 8))) * bm.rock * 0.45) return;
        if ((hasNg || hasWet) && !exact(x, z)) return;
        push(LAYER_INDEX.rock, x, z, -9999, false, 0.6 + rr() * 1.1, rr(), GREEN, 0);
      });
    }
    // --- V8 (V2, 3.4): grama brotando na junção parede-chão — touceiras e ervas rentes à base das duas faces (cada célula cuida do seu pedaço)
    if (wl && inLayer('tuft') && bm.tuft > 0) {
      for (const w of wl) {
        const bx = w.bx - w.ax, bz = w.bz - w.az, len = Math.hypot(bx, bz);
        if (len < 0.05) continue;
        const ux = bx / len, uz = bz / len, nx = -uz, nz = ux;
        const cnt = Math.min(120, Math.ceil(len * 2.4 * Math.sqrt(D) * f));
        for (let k = 0; k < cnt; k++) {
          const t = rr(), side = rr() < 0.5 ? -1 : 1, off = w.hw + 0.05 + rr() * rr() * 0.75;
          const x = w.ax + ux * len * t + nx * side * off, z = w.az + uz * len * t + nz * side * off;
          if (x < x0 || x >= x0 + CELL || z < z0 || z >= z0 + CELL) continue;
          if (rr() > 0.22 + 0.78 * sstep(0.3, 0.6, fbm2(x * 0.45 + 17, z * 0.45, sd + 14))) continue;   // em tufos, não em fileira
          if ((hasNg || hasWet) && !exact(x, z)) continue;
          if (wallD(x, z) < 0) continue;
          const u = rr();
          if (u < 0.62) push(LAYER_INDEX.tuft, x, z, -9999, true, (0.55 + rr() * 0.6) * kT(x, z), rr(), GREEN, 0);
          else if (bm.weed > 0) push(LAYER_INDEX.weed, x, z, -9999, true, (0.6 + rr() * 0.6) * kT(x, z), rr(), GREEN, rr() < 0.4 ? 1 : 0);
        }
      }
    }
    // --- flores: zonas cromáticas (tapetes/faixas por espécie), manchas do mapa e campos do mestre
    if (amt > 0 || this.patches.length || this.fields.size) {
      const pLoc = this.patches.length ? this.patches.filter(p => p.x + p.r > x0 - 1 && p.x - p.r < x0 + CELL + 1 && p.z + p.r > z0 - 1 && p.z - p.r < z0 + CELL + 1) : null;
      const putFlower = (x, z, spIdx, tint, density = 1) => {
        const sp = SPECIES[spIdx], li = LAYER_INDEX[sp.arch];
        const hm = (sp.h[0] + rr() * (sp.h[1] - sp.h[0])) * sizeK * kT(x, z) * (sp.arch === "small" ? 1.1 : 1.3); // V8: flor maior na escala do tabuleiro
        push(li, x, z, -9999, false, hm, rr(), tint, sp.variant);
      };
      const tintOf = (sp, jitter) => { const k = (rr() * sp.colors.length) | 0; const c = rgbOf(sp.colors[k]), j = 0.92 + 0.16 * jitter; return [c[0] * j, c[1] * j, c[2] * j]; };
      if (amt > 0 && inLayer('cup')) {
        scan(DENS.flower, (x, z) => {
          const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.25) return;
          const carp = carpetAt(x, z, sd), u = rr();
          let p = carp * amt;
          if (p < 0.01) return;
          if (rr() > Math.min(1, c * p)) return;
          if ((hasNg || hasWet) && !exact(x, z)) return;
          let si = zoneSpeciesAt(this.biome, x, z, sd, u);
          if (SPECIES[si].wet && this._bl(F.dW, x, z, x0, z0) > 5) si = this.biome.zones[0];
          putFlower(x, z, si, tintOf(SPECIES[si], rr()));
        });
        // miúdas salpicadas nas bordas dos campos
        scan(DENS.scatter, (x, z) => {
          const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.3) return;
          const carp = carpetAt(x, z, sd), edge = carp * (1 - carp) * 4;
          if (rr() > (0.18 * edge + 0.03) * amt) return;
          if ((hasNg || hasWet) && !exact(x, z)) return;
          const si = SCATTER[(rr() * 4) | 0];
          putFlower(x, z, si, tintOf(SPECIES[si], rr()));
        });
      }
      if (pLoc && pLoc.length) scan(DENS.flower * 1.6, (x, z) => {
        for (const p of pLoc) {
          const d = Math.hypot(x - p.x, z - p.z), n = fbm2(x * 0.25, z * 0.25, sd + 9);
          const dd = d / p.r + (n - 0.5) * 0.3;
          if (dd > 1) continue;
          if (rr() > (1 - sstep(0.55, 1, dd)) * 0.95) continue;
          const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.25) return;
          if ((hasNg || hasWet) && !exact(x, z)) return;
          // cor por zona radial (miolo → borda), com fusão; a espécie é a mais parecida com a cor do mapa
          const ci = Math.min(p.cols.length - 1, Math.floor(Math.max(0, dd) * p.cols.length + (rr() - 0.5) * 0.4));
          const si = this._speciesForHex(p.hex[Math.max(0, ci)]);
          const sp = SPECIES[si], pc = p.cols[Math.max(0, ci)], j = 0.94 + rr() * 0.12;
          putFlower(x, z, si, [pc[0] * j, pc[1] * j, pc[2] * j]);
          return;
        }
      });
      if (this.fields.size) for (const f of this.fields.values()) {
        if (f.x + f.w < x0 - 1 || f.x - f.w > x0 + CELL + 1 || f.z + f.d < z0 - 1 || f.z - f.d > z0 + CELL + 1) continue;
        const pal = FIELD_PALETTES[f.palette] || FIELD_PALETTES.mix, cy = Math.cos(f.yaw || 0), sy = Math.sin(f.yaw || 0);
        const area = f.shape === 'round' ? Math.PI * f.w * f.w / 4 : f.shape === 'oval' ? Math.PI * f.w * f.d / 4 : f.w * f.d;
        scan(Math.min(12, f.density || 3, 4000 / Math.max(1, area)), (x, z) => {
          const dx = x - f.x, dz = z - f.z, lx = cy * dx - sy * dz, lz = sy * dx + cy * dz;
          let inside;
          if (f.shape === 'round') inside = Math.hypot(lx, lz) <= f.w / 2; else if (f.shape === 'oval') inside = (lx / (f.w / 2)) ** 2 + (lz / (f.d / 2)) ** 2 <= 1; else inside = Math.abs(lx) <= f.w / 2 && Math.abs(lz) <= f.d / 2;
          if (!inside || this._bl(F.cov, x, z, x0, z0) < 0.1) return;
          if ((hasNg || hasWet) && !exact(x, z)) return;
          const zn = Math.max(0, Math.min(0.999, (fbm2(x * 0.16 + (f.seed || 1) * 3.1, z * 0.16, sd + 11) - 0.22) / 0.56 + (rr() - 0.5) * 0.1)); // estica o ruído (fica perto de 0,5) para usar a paleta toda
          const si = pal[Math.max(0, Math.min(pal.length - 1, Math.floor(zn * pal.length)))];
          putFlower(x, z, si, tintOf(SPECIES[si], rr()));
        }, true); // campo do mestre: densidade pedida em flores/m², sem o fator de densidade da grama do preset
      }
      // lótus: folhas e flores boiando em água rasa
      if (hasWet && inLayer('jp') && (this.biomeId === 'japan' || this.biomeId === 'medieval')) {
        const lk = this.biomeId === 'japan' ? 1 : 0.35;
        scan(DENS.lotus, (x, z) => {
          if (rr() > lk * sstep(0.45, 0.62, fbm2(x * 0.12, z * 0.12, sd + 13))) return;
          const gy = v.surfaceHeightAt(x, z); if (gy === null) return;
          const lvl = this._waterLevel(x, z); if (lvl === null || lvl - gy > 1.4 || lvl - gy < 0.05) return;
          if (this._bl(F.dW, x, z, x0, z0) < 1.2) return;
          if (hasNg && !exact(x, z)) return;
          const sp = SPECIES[SPECIES_INDEX.lotus];
          push(LAYER_INDEX.jp, x, z, lvl + 0.015, false, (0.8 + rr() * 0.5) * sizeK, rr(), tintOf(sp, rr()), sp.variant);
        });
      }
    }
    // --- P1: cobertura de solo (camada 1 estendida): trevo em manta, musgo de chão, folhas e pétalas caídas.
    // Manchas por ruído fbm de baixa frequência (nunca grade, nunca confete): trevo nas clareiras, musgo onde é úmido/sombreado
    // (junto às paredes, à água e às árvores), serapilheira sob as copas + deriva esparsa. Mesmo material/shader da flora, 1 desenho.
    const IDX_COVER = LAYER_INDEX.cover, ck = this.coverK;
    this._cv.fill(0);
    if (ck > 0 && mid - CELL * 0.75 < LAYER_FADE.cover * this.R && (bm.clover > 0 || bm.moss > 0 || bm.litter > 0)) {
      const CT = this._coverTints(), SC = this.S[IDX_COVER], cv = this._cv, tt = [0, 0, 0], csz = sizeK;
      const pickTint = (arr, j) => { const c = arr[(rr() * arr.length) | 0]; tt[0] = c[0] * j; tt[1] = c[1] * j; tt[2] = c[2] * j; return tt; };
      scan(DENS.cover, (x, z) => {
        const c = this._bl(F.cov, x, z, x0, z0); if (c < 0.2) return;
        const sh = this._bl(F.shade, x, z, x0, z0), wallB = 1 - sstep(0.2, 1.8, this._bl(F.wall, x, z, x0, z0));
        const dwt = hasWet ? this._bl(F.dW, x, z, x0, z0) : 9;
        const damp = Math.max(sh, wallB * 0.8, 1 - sstep(0.4, 3.5, dwt));
        const pc = sstep(0.47, 0.64, fbm2(x * 0.055 + 31, z * 0.055 - 17, sd + 21)) * (1 - 0.7 * sh) * bm.clover * 0.85;
        const pm = sstep(0.56, 0.76, fbm2(x * 0.085 + 7, z * 0.085 + 3, sd + 22)) * (0.15 + 0.85 * damp) * bm.moss * 0.8;
        const pl = Math.min(0.75, 0.5 * sstep(0.55, 0.75, fbm2(x * 0.07 + 13, z * 0.07 - 5, sd + 23)) + sh * 0.55 + wallB * 0.2) * bm.litter * (1 - 0.5 * sstep(0.2, 0.6, pc));
        const u = rr() / ck;                                  // ck < 1 enxuga igual em todos os tipos
        if (u >= pc + pm + pl) return;
        if ((hasNg || hasWet) && !exact(x, z)) return;
        if (wl && wallD(x, z) < 0.3) return;                  // faixa de terra junto à parede (shader do chão) fica à mostra
        const n0 = SC.n, j = 0.9 + rr() * 0.2;
        if (u < pc) { push(IDX_COVER, x, z, -9999, false, (1.1 + rr() * 0.9) * csz, rr(), pickTint(CT.clover, j), COVER_VAR.clover); if (SC.n > n0) cv[0]++; }
        else if (u < pc + pm) { push(IDX_COVER, x, z, -9999, false, (0.9 + rr() * 1.0) * csz, rr(), pickTint(CT.moss, j), COVER_VAR.moss); if (SC.n > n0) cv[1]++; }
        else if (rr() < CT.petalP * (0.45 + 0.55 * sstep(0, 0.5, sh) + 0.3 * pl)) { push(IDX_COVER, x, z, -9999, false, (1.2 + rr() * 0.7) * csz, rr(), pickTint(CT.petals, j), COVER_VAR.petal); if (SC.n > n0) cv[3]++; }
        else {
          let q = rr(), g = CT.leaves[CT.leaves.length - 1]; for (const e of CT.leaves) { if (q < e.w) { g = e; break; } q -= e.w; }
          push(IDX_COVER, x, z, -9999, false, (1.0 + rr() * 0.6) * csz, rr(), pickTint(g.cols, j), COVER_VAR.leaf); if (SC.n > n0) cv[2]++;
        }
      });
    }
    // --- grava nas páginas
    let total = 0;
    for (let li = 0; li < this.layers.length; li++) { const S = this.S[li]; total += S.n; cell.pages[li] = this._write(li, S, cell) || null; cell.counts[li] = S.n; }
    const ms = performance.now() - t0;
    this.stat.gen++; this.stat.genMs += ms; if (ms > this.stat.maxCellMs) this.stat.maxCellMs = ms;
    cell.total = total; cell.starved = this._lost - lost0; cell.cv = this._cv.slice();
  }

  /** Cores da cobertura de solo do bioma atual (hex → rgb, calculadas uma vez por bioma). */
  _coverTints() {
    if (this._coverT && this._coverT.id === this.biomeId) return this._coverT;
    const cv = this.biome.cover || {};
    const leaves = (cv.leaves || [[1, '#8a5a24']]).map(e => ({ w: e[0], cols: e.slice(1).map(rgbOf) }));
    const tot = leaves.reduce((a, e) => a + e.w, 0) || 1; for (const e of leaves) e.w /= tot;
    return (this._coverT = { id: this.biomeId, clover: (cv.clover || ['#5aa83e']).map(rgbOf), moss: (cv.moss || ['#4f8a34']).map(rgbOf), leaves, petals: (cv.petals || ['#f7f3e6']).map(rgbOf), petalP: cv.petalP || 0 });
  }

  _waterLevel(x, z) {
    const H = COVER_CPU; if (!H.data) return null;
    const u = (x - H.minX) * H.invS, w = (z - H.minZ) * H.invS;
    if (u < 0 || w < 0 || u >= 1 || w >= 1) return null;
    const i = ((Math.floor(w * H.N) * H.N) + Math.floor(u * H.N)) * 4;
    return H.data[i] > 127 ? H.yMin + H.data[i + 1] / 255 * H.yRange : null;
  }

  /** Espécie do bioma mais parecida com a cor (hex) do mapa. */
  _speciesForHex(hex) {
    this._spCache ||= new Map();
    const key = this.biomeId + hex;
    let r = this._spCache.get(key); if (r !== undefined) return r;
    const t = rgbOf(hex), pool = [...new Set([...this.biome.zones, SPECIES_INDEX.hydrangea, SPECIES_INDEX.lavender, SPECIES_INDEX.cosmos, SPECIES_INDEX.daisy])];
    let best = pool[0], bd = 9;
    for (const i of pool) { const sp = SPECIES[i]; if (sp.water) continue; const c = rgbOf(sp.colors[0]); const d = Math.hypot(c[0] - t[0], c[1] - t[1], c[2] - t[2]) + (this.biome.zones.includes(i) ? 0 : 0.08); if (d < bd) { bd = d; best = i; } }
    this._spCache.set(key, best);
    return best;
  }

  // ------------------------------------------------------------ medidas
  stats() {
    const per = {}; let inst = 0, drawn = 0;
    for (const L of this.layers) { let n = 0; for (const c of this.cells.values()) n += c.counts[LAYER_INDEX[L.name]]; per[L.name] = n; inst += n; if (L.mesh.visible && L.hwm > 0) drawn++; }
    const cover = { clover: 0, moss: 0, leaf: 0, petal: 0 };
    for (const c of this.cells.values()) if (c.cv) { cover.clover += c.cv[0]; cover.moss += c.cv[1]; cover.leaf += c.cv[2]; cover.petal += c.cv[3]; }
    return { cells: this.cells.size, instances: inst, cover, perLayer: per, drawCalls: drawn, pending: Math.max(0, this.queue.length - this.qi), overflow: this.overflow, lost: this._lost, lostLayer: Object.fromEntries(LAYERS.map((n, i) => [n, this._lostL[i]])), ...this.stat, radius: this.R, density: +this.D.toFixed(2), biome: this.biomeId };
  }

  dispose(keepMaterial = false) {
    this.group.removeFromParent();
    for (const L of this.layers) L.geo.dispose();
    if (!keepMaterial) this.material.dispose();
    this.cells.clear();
  }
}
