// Água no gerador de cenários (pedido 15): app.water.decorateMap(map, { kind, seed }) acrescenta água ao
// resultado de generateMap SEM cobrir construções:
//   'river'  — rio que atravessa o mapa de borda a borda (caminho A* desviando de paredes/móveis/tokens,
//              com meandros), ponte de madeira onde cruza estrada/rua, margens de areia no terreno;
//   'lake'   — lago de margem orgânica no maior espaço livre, com píer, juncos e vitórias-régias;
//   'sea'    — oceano infinito do lado mais livre; V5: a costa faz curva e contorna os cantos (não é mais reta);
//   'island' — o mapa inteiro vira uma ilha no oceano infinito (V5: costa orgânica, baías e cabos);
//   'lagoon' — (V5) lagoa de água clara em volta do mapa (ilha orgânica num lago infinito);
//   'pool'   — piscinas nos quintais das casas (ou no maior espaço livre);
//   'none'   — nada.
// Árvores, arbustos, pedras e veículos soltos no caminho da água são retirados (com luzes/efeitos
// companheiros); paredes, portas, móveis e tokens nunca são cobertos. Devolve o próprio map com
// map.water = { kind, added, bridges, removed, note }.
import * as THREE from 'three';
import { createEntity } from '../shared/entities.js';
import { registerPrimitive } from '../engine/primitives.js';
import { sharedMaterial } from '../engine/optimize.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getSurfaceTextures } from '../engine/proceduralTextures.js';
import { riverSamples, islandDist } from '../engine/water.js';
import { PACK_FOOTPRINTS } from '../engine/generators.js';

const r2 = n => Math.round(n * 100) / 100;
function rng(seed) { let s = (Math.abs(Math.floor(Number(seed) || 1)) % 2147483646) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const fract = x => x - Math.floor(x);
const hsh = (x, z) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453);
function vnoise(x, z) { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz; const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); const a = hsh(ix, iz), b = hsh(ix + 1, iz), c = hsh(ix, iz + 1), d = hsh(ix + 1, iz + 1); return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz; }

const SOFT_RX = /^tree|tree-|bush|arbust|shrub|rock|pedra|boulder|stone-small|flower|flor|grass|grama|fern|samambaia|mushroom|cogumelo|log\b|tronco|stump|toco|reed|junco|leaf|folha|veh:|modern-car|car\b|carro|cart|carro[cç]a|wagon|barrel|caixote|crate|hay|feno|weed|streetlight|poste|hydrant|hidrante|trash-can|lixeira|traffic-cone|\bcone\b|dumpster|ca[cç]amba|bench|mailbox|sign\b|placa|bollard|planter/i;
const ROAD_RX = /\brua\b|estrada|road|street|avenida|cal[cç]ada|sidewalk|asphalt|asfalto|trilha|path|faixa|lane|marking|zebra|crosswalk/i;
const ROAD_LAYERS = new Set(['dirt', 'stone', 'cobblestone', 'gravel']);

// ------------------------------------------------------------------ ponte / píer (primitiva)
export function registerWaterPrims() {
  registerPrimitive('water:bridge', {
    label: 'Ponte de madeira', category: 'Água', icon: '🌉', collider: 'none', surface: 'wood',
    defaults: { length: 9, width: 3, pier: false, rails: true },
    build(p) {
      const L = Math.max(2, Number(p.length) || 9), W = Math.max(1, Number(p.width) || 3), pier = !!p.pier;
      const T = getSurfaceTextures('wood');
      const wood = sharedMaterial('wb-bridge-wood', () => { const m = new THREE.MeshStandardMaterial({ map: T.map, normalMap: T.normalMap, roughness: 0.85, color: 0xb08a63 }); m.userData.surface = 'wood'; return m; });
      const dark = sharedMaterial('wb-bridge-dark', () => new THREE.MeshStandardMaterial({ map: T.map, roughness: 0.9, color: 0x6e5440 }));
      const H = 0.42;
      // altura do tabuleiro ao longo do comprimento (rampas nas pontas, arco suave)
      const hAt = x => {
        const u = (x + L / 2) / L; // 0..1
        if (pier) return 0.05 + (H - 0.05) * Math.min(1, u * L / 1.6);
        const ramp = Math.min(1, Math.min(u, 1 - u) * L / 1.8);
        return 0.04 + (H - 0.04) * (ramp * ramp * (3 - 2 * ramp)) + 0.12 * Math.sin(Math.PI * u);
      };
      const planks = [], beams = [], posts = [];
      const step = 0.24;
      for (let x = -L / 2 + step / 2; x < L / 2; x += step) {
        const g = new THREE.BoxGeometry(step * 0.9, 0.06, W);
        const y = hAt(x);
        const y2 = hAt(Math.min(L / 2, x + step)) ;
        g.rotateZ(Math.atan2(y2 - y, step));
        g.translate(x, y - 0.03, 0);
        planks.push(g);
      }
      // longarinas e pilares
      for (const z of [-W / 2 + 0.2, W / 2 - 0.2]) {
        const n = Math.max(2, Math.ceil(L / 0.8));
        for (let i = 0; i < n; i++) {
          const x0 = -L / 2 + i * L / n, x1 = x0 + L / n, xm = (x0 + x1) / 2;
          const g = new THREE.BoxGeometry(L / n + 0.02, 0.14, 0.14);
          g.rotateZ(Math.atan2(hAt(x1) - hAt(x0), L / n));
          g.translate(xm, hAt(xm) - 0.12, z);
          beams.push(g);
        }
      }
      const pillars = Math.max(1, Math.round(L / 3));
      for (let i = pier ? 1 : 0; i <= pillars; i++) {
        const x = -L / 2 + 0.4 + i * (L - 0.8) / pillars;
        for (const z of [-W / 2 + 0.2, W / 2 - 0.2]) {
          const y = hAt(x) - 0.15;
          if (y < 0.12 && i !== pillars) continue;
          const g = new THREE.CylinderGeometry(0.1, 0.12, y + 2.6, 7);
          g.translate(x, (y - 2.6) / 2, z);
          posts.push(g);
        }
      }
      // corrimão
      if (p.rails !== false) {
        const span = pier ? [-L / 2 + 1.6, L / 2 - 0.1] : [-L / 2 + 1.4, L / 2 - 1.4];
        const n = Math.max(2, Math.round((span[1] - span[0]) / 1.4));
        for (const z of [-W / 2 + 0.06, W / 2 - 0.06]) {
          for (let i = 0; i <= n; i++) {
            const x = span[0] + i * (span[1] - span[0]) / n;
            const g = new THREE.BoxGeometry(0.08, 0.95, 0.08); g.translate(x, hAt(x) + 0.47, z); posts.push(g);
            if (i < n) {
              const xb = x + (span[1] - span[0]) / n, xm = (x + xb) / 2;
              const r = new THREE.BoxGeometry((span[1] - span[0]) / n + 0.05, 0.07, 0.07);
              r.rotateZ(Math.atan2(hAt(xb) - hAt(x), xb - x));
              r.translate(xm, hAt(xm) + 0.92, z);
              posts.push(r);
            }
          }
        }
      }
      const group = new THREE.Group();
      const deck = new THREE.Mesh(mergeGeometries(planks, false), wood);
      deck.castShadow = deck.receiveShadow = true;
      deck.userData.surface = 'wood';
      // V6 (item 7): o chão da ponte é uma faixa contínua invisível que segue o tabuleiro. Antes o raio que acha o chão
      // (surfaceHeightAt) passava pelas frestas de 2,4 cm entre as tábuas (~10% dos pontos): o token caía na água no
      // meio da ponte, nadava e voltava a subir ("atravessando e quicando"); parado na fresta, o anfitrião o jogava
      // no rio. As tábuas ficam só de enfeite.
      deck.raycast = () => { };
      const n = Math.max(8, Math.ceil(L / 0.25));
      const wp = new Float32Array((n + 1) * 2 * 3), wi = [];
      for (let i = 0; i <= n; i++) {
        const x = -L / 2 + L * i / n, y = hAt(x);
        wp.set([x, y, -W / 2, x, y, W / 2], i * 6);
        if (i < n) { const a = i * 2; wi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.BufferAttribute(wp, 3));
      wg.setIndex(wi);
      wg.computeVertexNormals();
      wg.computeBoundingSphere();
      const walk = new THREE.Mesh(wg, sharedMaterial('wb-bridge-walk', () => { const m = new THREE.MeshBasicMaterial({ visible: false }); m.userData.surface = 'wood'; return m; }));
      walk.name = 'bridge-walk';
      walk.castShadow = walk.receiveShadow = false;
      walk.userData.surface = 'wood';
      walk.userData.noMerge = true;
      const frame = new THREE.Mesh(mergeGeometries([...beams, ...posts], false), dark);
      frame.castShadow = true; frame.receiveShadow = true;
      frame.raycast = () => { }; // só o tabuleiro é chão
      [...planks, ...beams, ...posts].forEach(g => g.dispose());
      group.add(deck, frame, walk);
      return group;
    },
    // V6 (item 7): só os corrimãos bloqueiam (trechos com a altura do tabuleiro); embaixo da ponte quem nada passa
    segments(e, root) {
      const p = { length: 9, width: 3, pier: false, rails: true, ...(e.params || {}) };
      if (p.rails === false) return [];
      const L = Math.max(2, Number(p.length) || 9), W = Math.max(1, Number(p.width) || 3), pier = !!p.pier;
      const H = 0.42;
      const hAt = x => {
        const u = (x + L / 2) / L;
        if (pier) return 0.05 + (H - 0.05) * Math.min(1, u * L / 1.6);
        const ramp = Math.min(1, Math.min(u, 1 - u) * L / 1.8);
        return 0.04 + (H - 0.04) * (ramp * ramp * (3 - 2 * ramp)) + 0.12 * Math.sin(Math.PI * u);
      };
      const span = pier ? [-L / 2 + 1.6, L / 2 - 0.1] : [-L / 2 + 1.4, L / 2 - 1.4];
      if (span[1] - span[0] < 0.3) return [];
      root.updateMatrixWorld(true);
      const m = root.matrixWorld.elements, sy = Math.hypot(m[4], m[5], m[6]) || 1;
      const W2 = (x, z) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]];
      const n = Math.max(1, Math.round((span[1] - span[0]) / 1.4));
      const out = [];
      for (const z of [-W / 2 + 0.06, W / 2 - 0.06]) for (let i = 0; i < n; i++) {
        const x0 = span[0] + (span[1] - span[0]) * i / n, x1 = span[0] + (span[1] - span[0]) * (i + 1) / n;
        const lo = Math.min(hAt(x0), hAt(x1)), hi = Math.max(hAt(x0), hAt(x1));
        out.push({ id: e.id, a: W2(x0, z), b: W2(x1, z), bottom: m[13] + (lo + 0.2) * sy, top: m[13] + (hi + 1.0) * sy, thickness: 0.08, move: true, vision: false, light: false, sound: false });
      }
      return out;
    },
  });
}

// ------------------------------------------------------------------ obstáculos do mapa
function analyse(map) {
  const hard = [];   // { x0, z0, x1, z1 } ou segmentos { a, b, r }
  const segs = [];
  const soft = [];   // { e, x, z, r }
  const roads = [];  // { pts:[[x,z]...], r }
  let terrain = null, hasOcean = false;
  for (const e of map.entities) {
    const k = e.kind;
    if (k === 'terrain') {
      terrain = e;
      for (const op of e.ops || []) if (op.op === 'stroke' && ROAD_LAYERS.has(op.layer) && op.mode !== 'lower' && Array.isArray(op.points) && op.points.length >= 2) roads.push({ pts: op.points, r: Math.max(1, op.radius || 1.5) });
      continue;
    }
    if (k === 'wall' || k === 'door' || k === 'window') { if (e.a && e.b) segs.push({ a: e.a, b: e.b, r: 0.35 }); continue; }
    if (k === 'water') { if (e.infinite) hasOcean = true; const s = e.size || [4, 4]; const p = e.position; hard.push({ x0: p[0] - s[0] / 2, z0: p[2] - s[1] / 2, x1: p[0] + s[0] / 2, z1: p[2] + s[1] / 2 }); continue; }
    if (!e.position || ['light', 'sound', 'reverb', 'zone', 'note', 'emitter', 'template', 'decals', 'probe', 'mirror', 'rubble'].includes(k)) continue;
    const [x, , z] = e.position;
    const txt = `${e.primitive || ''} ${e.name || ''} ${e.params?.material || ''}`;
    if (k === 'prop' && ROAD_RX.test(txt) && (e.primitive === 'floor' || /floor|piso/.test(e.primitive || ''))) {
      const w = (e.params?.w || 4) * (e.scale?.[0] || 1), d = (e.params?.d || 4) * (e.scale?.[2] || 1);
      const ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
      if (w >= d) roads.push({ pts: [[x - c * w / 2, z + s * w / 2], [x + c * w / 2, z - s * w / 2]], r: d / 2 });
      else roads.push({ pts: [[x - s * d / 2, z - c * d / 2], [x + s * d / 2, z + c * d / 2]], r: w / 2 });
      continue;
    }
    if (k === 'prop' && (e.roof || /roof|telhado|ceiling/i.test(txt))) continue; // telhado: as paredes já marcam a casa
    if (k === 'prop' && e.primitive === 'floor') {
      // piso/laje de construção: área dura (retângulo real, girado → caixa envolvente)
      const w = (e.params?.w || 2) * (e.scale?.[0] || 1), d = (e.params?.d || 2) * (e.scale?.[2] || 1);
      const ry = e.rotation?.[1] || 0, c = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry));
      const hx = (w * c + d * sn) / 2, hz = (w * sn + d * c) / 2;
      if (Math.min(w, d) < 0.5) continue; // faixas/rodapés finos não são construção
      hard.push({ x0: x - hx, z0: z - hz, x1: x + hx, z1: z + hz });
      continue;
    }
    const fp = PACK_FOOTPRINTS?.[String(e.primitive || '').replace(/^pack:/, '')];
    const sz = Math.max(fp ? Math.max(fp[0], fp[1]) : 0, e.params?.w || 0, e.params?.d || 0, e.params?.radius ? e.params.radius * 2 : 0, 1) * Math.max(...(e.scale || [1, 1, 1]).map(Math.abs));
    const r = Math.min(4, Math.max(0.4, sz / 2));
    if (k === 'prop' && SOFT_RX.test(txt)) soft.push({ e, x, z, r: Math.min(r, 1.5) });
    else hard.push({ x0: x - r, z0: z - r, x1: x + r, z1: z + r });
  }
  return { hard, segs, soft, roads, terrain, hasOcean };
}

/** Grade de ocupação: 0 livre, 1 estrada, 2 macio (árvore), 255 bloqueado; inflada por `pad` metros. */
function grid(A, b, cell, pad) {
  const N = Math.ceil(b.size / cell);
  const g = new Uint8Array(N * N);
  const toI = x => Math.floor((x - b.minX) / cell), toJ = z => Math.floor((z - b.minZ) / cell);
  const fillBox = (x0, z0, x1, z1, v, p = pad) => {
    const i0 = Math.max(0, toI(x0 - p)), i1 = Math.min(N - 1, toI(x1 + p)), j0 = Math.max(0, toJ(z0 - p)), j1 = Math.min(N - 1, toJ(z1 + p));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (g[j * N + i] < v) g[j * N + i] = v;
  };
  const fillSeg = (a, bb, r, v, p = pad) => {
    const L = Math.hypot(bb[0] - a[0], bb[1] - a[1]);
    const n = Math.max(1, Math.ceil(L / (cell * 0.5)));
    for (let k = 0; k <= n; k++) { const x = a[0] + (bb[0] - a[0]) * k / n, z = a[1] + (bb[1] - a[1]) * k / n; fillBox(x - r, z - r, x + r, z + r, v, p); }
  };
  for (const s of A.soft) fillBox(s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r, 2);
  for (const rd of A.roads) for (let k = 1; k < rd.pts.length; k++) fillSeg(rd.pts[k - 1], rd.pts[k], rd.r, 1, 0); // estrada: largura real
  for (const h of A.hard) fillBox(h.x0, h.z0, h.x1, h.z1, 255);
  for (const s of A.segs) fillSeg(s.a, s.b, s.r, 255);
  return { g, N, cell, toI, toJ, x: i => b.minX + (i + 0.5) * cell, z: j => b.minZ + (j + 0.5) * cell };
}

/** Distância (em células) até o bloqueado mais próximo (chanfro 2 passes). */
function distanceField(G, blockedFn) {
  const { g, N } = G;
  const D = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) D[i] = blockedFn(g[i]) ? 0 : 1e6;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i;
    if (i === 0 || j === 0 || i === N - 1 || j === N - 1) D[k] = Math.min(D[k], 1);
    if (i > 0) D[k] = Math.min(D[k], D[k - 1] + 1);
    if (j > 0) D[k] = Math.min(D[k], D[k - N] + 1);
    if (i > 0 && j > 0) D[k] = Math.min(D[k], D[k - N - 1] + 1.414);
    if (i < N - 1 && j > 0) D[k] = Math.min(D[k], D[k - N + 1] + 1.414);
  }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) {
    const k = j * N + i;
    if (i < N - 1) D[k] = Math.min(D[k], D[k + 1] + 1);
    if (j < N - 1) D[k] = Math.min(D[k], D[k + N] + 1);
    if (i < N - 1 && j < N - 1) D[k] = Math.min(D[k], D[k + N + 1] + 1.414);
    if (i > 0 && j < N - 1) D[k] = Math.min(D[k], D[k + N - 1] + 1.414);
  }
  return D;
}

/** A* com custo por célula (Infinity = bloqueado), 8 vizinhos. */
function astar(N, cost, starts, isGoal) {
  const gS = new Float32Array(N * N).fill(Infinity), from = new Int32Array(N * N).fill(-1);
  const heap = [];
  const push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  for (const k of starts) if (cost[k] < Infinity) { gS[k] = 0; push(k, 0); }
  let guard = 0;
  while (heap.length && guard++ < N * N * 4) {
    const [, k] = pop();
    if (isGoal(k)) { const path = []; for (let c = k; c >= 0; c = from[c]) path.push(c); return path.reverse(); }
    const i = k % N, j = (k / N) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
      const nk = nj * N + ni;
      const c = cost[nk];
      if (c === Infinity) continue;
      const ng = gS[k] + c * (di && dj ? 1.414 : 1);
      if (ng < gS[nk]) { gS[nk] = ng; from[nk] = k; push(nk, ng); }
    }
  }
  return null;
}

/** Simplificação de polilinha (Ramer–Douglas–Peucker). */
function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let best = -1, bi = 0;
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1e-9;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((pts[i][0] - a[0]) * dz - (pts[i][1] - a[1]) * dx) / L; if (d > best) { best = d; bi = i; } }
  if (best <= eps) return [a, b];
  return [...rdp(pts.slice(0, bi + 1), eps).slice(0, -1), ...rdp(pts.slice(bi), eps)];
}
const distSeg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
function segInter(p1, p2, p3, p4) {
  const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
  const u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t, t, u] : null;
}

// ------------------------------------------------------------------ predefinições visuais
const LOOK = {
  river: { waterKind: 'river', shallowColor: '#4a9a8e', deepColor: '#0f3536', floorColor: '#6f6448', waveHeight: 0.03, waveSpeed: 1, foam: true, opacity: 0.9 },
  lake: { waterKind: 'lake', shallowColor: '#3a9fa8', deepColor: '#06283a', floorColor: '#7d6f52', waveHeight: 0.05, waveSpeed: 0.7, foam: true, opacity: 0.9 },
  sea: { waterKind: 'sea', shallowColor: '#38c0c8', deepColor: '#021f38', floorColor: '#c9b47c', waveHeight: 0.14, waveSpeed: 0.9, foam: true, opacity: 0.92 },
  pool: { waterKind: 'pool', shallowColor: '#5fd3e6', deepColor: '#0b5d8a', floorColor: '#9fd0e0', waveHeight: 0.015, waveSpeed: 0.6, foam: false, opacity: 0.85 },
  // V5 (S): lagoa de água clara em volta do mapa (fundo de lago, peixes, plantas)
  lagoon: { waterKind: 'lake', clarity: 0.85, shallowColor: '#45b8b4', deepColor: '#0a3a44', floorColor: '#8a7a58', waveHeight: 0.04, waveSpeed: 0.6, foam: true, opacity: 0.88 },
};

/** Trechos da costa de uma água infinita com ilha (pontos do mundo), raio a raio a partir de (cx, cz) até rMax. */
function coastRuns(ent, cx, cz, rMax, n = 72) {
  const pts = [];
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
    let lo = 0, hi = -1;
    for (let r = 2; r <= rMax; r += 2) { if (islandDist(ent, cx + dx * r, cz + dz * r) > 0) { hi = r; lo = r - 2; break; } }
    if (hi < 0) { pts.push(null); continue; }
    for (let it = 0; it < 12; it++) { const m = (lo + hi) / 2; if (islandDist(ent, cx + dx * m, cz + dz * m) > 0) hi = m; else lo = m; }
    pts.push([cx + dx * lo, cz + dz * lo]);
  }
  // trechos contínuos (começando depois de um vazio, se houver)
  const start = pts.indexOf(null);
  const ord = start < 0 ? pts : [...pts.slice(start), ...pts.slice(0, start)];
  const runs = [];
  let cur = [];
  for (const p of ord) { if (p) cur.push(p); else if (cur.length) { runs.push(cur); cur = []; } }
  if (cur.length) runs.push(start < 0 ? [...cur, cur[0]] : cur);
  return runs.filter(r => r.length >= 2);
}

// ------------------------------------------------------------------ decorateMap
export function decorateMap(map, { kind = 'none', seed = 1, size = null } = {}) {
  if (!map || !Array.isArray(map.entities) || !kind || kind === 'none') return map;
  map.scene ||= {};
  const R = rng(seed * 7919 + kind.length * 31);
  const b0 = map.scene.bounds || { minX: -50, minZ: -50, size: 100 };
  const A = analyse(map);
  const out = { kind, added: 0, bridges: 0, removed: 0, note: '' };
  const add = e => { map.entities.push(e); out.added++; return e; };
  const removeSoft = (pred) => {
    const ids = new Set();
    for (const s of A.soft) if (pred(s.x, s.z, s.r)) ids.add(s.e);
    if (!ids.size) return;
    const dead = new Set([...ids].map(e => e.id).filter(Boolean));
    map.entities = map.entities.filter(e => !ids.has(e) && !(e.companionOf && dead.has(e.companionOf)));
    A.soft = A.soft.filter(s => !ids.has(s.e));
    out.removed += ids.size;
  };
  const sandStroke = (points, radius) => {
    if (!A.terrain || points.length < 2) return;
    A.terrain.ops = [...(A.terrain.ops || []), { op: 'stroke', layer: 'sand', mode: 'paint', points: points.map(p => [r2(p[0]), r2(p[1])]), radius, strength: 1 }];
  };
  const level = 0.15;

  if (kind === 'river') {
    const W = Math.max(4, Math.min(9, (size || b0.size) * 0.045 + R() * 2));
    const hw = W / 2;
    const cell = 1;
    const G = grid(A, b0, cell, hw + 1.2);
    const { g, N } = G;
    // custo: livre 1 (+ ruído de meandro), estrada 6 (cruza, de preferência reto), árvore 2.5, bloqueado ∞
    const cost = new Float32Array(N * N);
    const so = R() * 100;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const v = g[j * N + i];
      cost[j * N + i] = v === 255 ? Infinity : (v === 1 ? 6 : v === 2 ? 2.5 : 1) + vnoise(i * 0.08 + so, j * 0.08 - so) * 3.5;
    }
    let best = null;
    for (const axis of R() < 0.5 ? ['x', 'z'] : ['z', 'x']) {
      const starts = [], goal = new Uint8Array(N * N);
      for (let k = 0; k < N; k++) {
        if (axis === 'x') { starts.push(k * N + 0); goal[k * N + N - 1] = 1; } else { starts.push(k); goal[(N - 1) * N + k] = 1; }
      }
      // começa num trecho da borda (variedade) — mas aceita qualquer ponto se for o único livre
      const band = starts.filter((_, k) => Math.abs(k - N / 2) < N * (0.2 + R() * 0.25));
      const path = astar(N, cost, band.length ? band : starts, k => goal[k] === 1) || astar(N, cost, starts, k => goal[k] === 1);
      if (path && (!best || path.length < best.length * 0.85)) best = path;
      if (best) break;
    }
    if (!best) { out.note = 'Sem espaço livre para um rio atravessar o mapa sem cobrir construções.'; map.water = out; return map; }
    let pts = best.map(k => [G.x(k % N), G.z((k / N) | 0)]);
    pts = rdp(pts, 1.2);
    // prolonga para fora do mapa (o rio sai pelas bordas)
    const ext = (p, q) => { const dx = p[0] - q[0], dz = p[1] - q[1], l = Math.hypot(dx, dz) || 1; return [p[0] + dx / l * 8, p[1] + dz / l * 8]; };
    pts = [ext(pts[0], pts[1]), ...pts, ext(pts[pts.length - 1], pts[pts.length - 2])];
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const local = pts.map(p => [r2(p[0] - cx), r2(p[1] - cz)]);
    const rs = riverSamples(local);
    const world = rs ? rs.pts.map(p => [p.x + cx, p.z + cz]) : pts;
    removeSoft((x, z, r) => world.some((p, i) => i > 0 && distSeg(x, z, world[i - 1], p) < hw + r + 0.4));
    add(createEntity('water', { name: 'Rio', position: [r2(cx), level, r2(cz)], size: [0, 0], path: local, width: r2(W), depth: r2(2 + R() * 1.2), flowSpeed: r2(0.8 + R() * 0.8), ...LOOK.river }));
    sandStroke(world.filter((_, i) => i % 3 === 0), hw + 1.4);
    // pontes onde o rio cruza estradas
    const placed = [];
    for (const rd of A.roads) {
      for (let k = 1; k < rd.pts.length; k++) for (let i = 1; i < world.length; i++) {
        const X = segInter(rd.pts[k - 1], rd.pts[k], world[i - 1], world[i]);
        if (!X || placed.some(p => Math.hypot(p[0] - X[0], p[1] - X[1]) < W + 4)) continue;
        placed.push(X);
        const ang = Math.atan2(rd.pts[k][1] - rd.pts[k - 1][1], rd.pts[k][0] - rd.pts[k - 1][0]);
        // comprimento: o rio medido na direção da estrada (ângulo entre estrada e rio)
        const ra = Math.atan2(world[i][1] - world[i - 1][1], world[i][0] - world[i - 1][0]);
        const sin = Math.max(0.35, Math.abs(Math.sin(ang - ra)));
        add(createEntity('prop', { name: 'Ponte', primitive: 'water:bridge', position: [r2(X[0]), 0, r2(X[1])], rotation: [0, r2(-ang), 0], params: { length: r2(W / sin + 3.2), width: r2(Math.max(2.6, Math.min(8, rd.r * 2 + 0.4))), pier: false, rails: true }, collider: 'none', surface: 'wood', locked: true }));
        out.bridges++;
      }
    }
  } else if (kind === 'lake' || kind === 'pool') {
    const cell = 1;
    const G = grid(A, b0, cell, kind === 'pool' ? 0.8 : 1.5);
    const D = distanceField(G, v => v === 255 || v === 1);
    const { N } = G;
    if (kind === 'lake') {
      let bk = -1, bd = 0;
      for (let k = 0; k < N * N; k++) { const d = D[k] + hsh(k, seed) * 0.5; if (d > bd) { bd = d; bk = k; } }
      const rad = Math.min(16, (bd - 1) * cell);
      if (bk < 0 || rad < 3.5) { out.note = 'Sem espaço livre para um lago.'; map.water = out; return map; }
      const x = G.x(bk % N), z = G.z((bk / N) | 0);
      const ry = R() * Math.PI;
      const w = rad * 2 * (1.05 + R() * 0.25), d = rad * 2 * (0.8 + R() * 0.15);
      const half = Math.max(w, d) / 2;
      removeSoft((sx, sz, r) => Math.hypot(sx - x, sz - z) < half + r);
      add(createEntity('water', { name: 'Lago', position: [r2(x), level, r2(z)], rotation: [0, r2(ry), 0], size: [r2(w), r2(d)], round: true, coast: r2(0.35 + R() * 0.3), depth: r2(2.5 + R() * 1.5), ...LOOK.lake }));
      sandStroke(Array.from({ length: 25 }, (_, k) => { const a = k / 24 * Math.PI * 2; return [x + Math.cos(a) * half * 0.95, z + Math.sin(a) * half * 0.8]; }), 1.6);
      // píer de madeira saindo da margem
      const pa = R() * Math.PI * 2;
      const pr = Math.min(w, d) / 2 * 0.78;
      const px = x + Math.cos(pa) * pr, pz = z + Math.sin(pa) * pr;
      add(createEntity('prop', { name: 'Píer', primitive: 'water:bridge', position: [r2(px - Math.cos(pa) * 2.4), 0, r2(pz - Math.sin(pa) * 2.4)], rotation: [0, r2(-(pa + Math.PI)), 0], params: { length: 6, width: 1.8, pier: true, rails: false }, collider: 'none', surface: 'wood', locked: true }));
    } else {
      // piscinas: ao lado de construções (quintal), sem encostar em nada
      const sizes = [[8, 4], [7, 3.5], [6, 3]];
      const want = Math.min(3, Math.max(1, Math.round(b0.size / 60)));
      const builds = clusters(A);
      const tries = [];
      for (const bb of builds) for (const side of [0, 1, 2, 3]) {
        const gap = 2.5 + R() * 2;
        const cx = side === 0 ? bb.x1 + gap : side === 1 ? bb.x0 - gap : (bb.x0 + bb.x1) / 2;
        const cz = side === 2 ? bb.z1 + gap : side === 3 ? bb.z0 - gap : (bb.z0 + bb.z1) / 2;
        tries.push({ cx, cz, side, rot: side < 2 ? Math.PI / 2 : 0 });
      }
      if (!tries.length) { let bk = 0, bd = 0; for (let k = 0; k < N * N; k++) if (D[k] > bd) { bd = D[k]; bk = k; } tries.push({ cx: G.x(bk % N), cz: G.z((bk / N) | 0), rot: 0 }); }
      const placedP = [];
      for (const t of tries.sort(() => R() - 0.5)) {
        if (placedP.length >= want) break;
        for (const [pw, pd] of sizes) {
          const [ww, dd] = t.rot ? [pd, pw] : [pw, pd];
          const off = t.side === 0 ? ww / 2 : t.side === 1 ? -ww / 2 : 0;
          const offz = t.side === 2 ? dd / 2 : t.side === 3 ? -dd / 2 : 0;
          const x = t.cx + off, z = t.cz + offz;
          if (!freeRect(G, D, x, z, ww / 2 + 0.6, dd / 2 + 0.6) || placedP.some(p => Math.hypot(p[0] - x, p[1] - z) < 10)) continue;
          if (x < b0.minX + 3 || z < b0.minZ + 3 || x > b0.minX + b0.size - 3 || z > b0.minZ + b0.size - 3) continue;
          removeSoft((sx, sz, r) => Math.abs(sx - x) < ww / 2 + 0.6 + r && Math.abs(sz - z) < dd / 2 + 0.6 + r);
          add(createEntity('water', { name: 'Piscina', position: [r2(x), level, r2(z)], rotation: [0, 0, 0], size: [r2(ww), r2(dd)], depth: r2(1.6 + R() * 0.6), shore: 0.05, ...LOOK.pool }));
          placedP.push([x, z]);
          break;
        }
      }
      // sem quintal ao lado das casas: qualquer área livre (pátios internos, terrenos vazios), das mais amplas às menores
      if (placedP.length < want) {
        const cells = [];
        for (let k = 0; k < N * N; k++) if (D[k] * cell >= 2.6) cells.push(k);
        cells.sort((p1, p2) => D[p2] - D[p1] || hsh(p1, seed) - hsh(p2, seed));
        for (const k of cells.slice(0, 400)) {
          if (placedP.length >= want) break;
          const x = G.x(k % N), z = G.z((k / N) | 0);
          if (placedP.some(p => Math.hypot(p[0] - x, p[1] - z) < 12)) continue;
          for (const [pw, pd] of sizes) {
            const rot = D[k] > 0 && R() < 0.5;
            const [ww, dd] = rot ? [pd, pw] : [pw, pd];
            if (!freeRect(G, D, x, z, ww / 2 + 0.6, dd / 2 + 0.6)) continue;
            if (x < b0.minX + 3 || z < b0.minZ + 3 || x > b0.minX + b0.size - 3 || z > b0.minZ + b0.size - 3) continue;
            removeSoft((sx, sz, r) => Math.abs(sx - x) < ww / 2 + 0.6 + r && Math.abs(sz - z) < dd / 2 + 0.6 + r);
            add(createEntity('water', { name: 'Piscina', position: [r2(x), level, r2(z)], rotation: [0, 0, 0], size: [r2(ww), r2(dd)], depth: r2(1.6 + R() * 0.6), shore: 0.05, ...LOOK.pool }));
            placedP.push([x, z]);
            break;
          }
        }
      }
      if (!placedP.length) out.note = 'Não achei área livre (sem construções nem ruas) para uma piscina.';
    }
  } else if (kind === 'sea' || kind === 'island' || kind === 'lagoon') {
    if (A.hasOcean) { out.note = 'O mapa já tem um oceano infinito.'; map.water = out; return map; }
    // caixa do que foi construído (paredes/móveis/tokens)
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const grow = (a, c, b, d) => { x0 = Math.min(x0, a); z0 = Math.min(z0, c); x1 = Math.max(x1, b); z1 = Math.max(z1, d); };
    for (const h of A.hard) grow(h.x0, h.z0, h.x1, h.z1);
    for (const s of A.segs) { grow(Math.min(s.a[0], s.b[0]), Math.min(s.a[1], s.b[1]), Math.max(s.a[0], s.b[0]), Math.max(s.a[1], s.b[1])); }
    for (const rd of A.roads) for (const p of rd.pts) grow(p[0] - rd.r, p[1] - rd.r, p[0] + rd.r, p[1] + rd.r);
    if (!Number.isFinite(x0)) { x0 = b0.minX + b0.size * 0.3; z0 = b0.minZ + b0.size * 0.3; x1 = b0.minX + b0.size * 0.7; z1 = b0.minZ + b0.size * 0.7; }
    const beach = 9, margin = 6;
    const seaLevel = kind === 'lagoon' ? 0.4 : 0.5;
    const look = kind === 'lagoon' ? { ...LOOK.lagoon } : LOOK.sea;
    // V5 (S, pedido 11): costa ORGÂNICA que CONTORNA o mapa (baías e cabos grandes, só para fora do construído) —
    // antes o "Mar" era uma linha reta cortando o mapa e a ilha uma elipse lisa
    let ent;
    if (kind === 'island' || kind === 'lagoon') {
      // ilha que contém tudo o que foi construído (+ margem para a costa irregular e a praia)
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const hw0 = Math.max(4, (x1 - x0) / 2), hd0 = Math.max(4, (z1 - z0) / 2);
      let sMax = 0.5;
      const pts = [...A.hard.flatMap(h => [[h.x0, h.z0], [h.x1, h.z1], [h.x0, h.z1], [h.x1, h.z0]]), ...A.segs.flatMap(s2 => [s2.a, s2.b])];
      for (const [px, pz] of pts) sMax = Math.max(sMax, Math.hypot((px - cx) / hw0, (pz - cz) / hd0));
      const iw = 2 * (hw0 * sMax + margin + 3), id = 2 * (hd0 * sMax + margin + 3);
      const amp = kind === 'lagoon' ? 0.32 : 0.42;
      ent = createEntity('water', { name: kind === 'lagoon' ? 'Lagoa' : 'Oceano', position: [r2(cx), seaLevel, r2(cz)], rotation: [0, r2(R() * Math.PI), 0], size: [0, 0], infinite: true, depth: kind === 'lagoon' ? 4 : 14,
        island: { shape: 'organic', size: [r2(iw), r2(id)], seed: r2(R() * 40), amp, coast: 0.3, beach: kind === 'lagoon' ? 5 : beach }, ...look });
      removeSoft((sx, sz) => islandDist(ent, sx, sz) > -3);
      add(ent);
      for (const run of coastRuns(ent, cx, cz, Math.max(iw, id) * (1 + amp))) sandStroke(run.map(([x, z]) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; return [x - dx / l * 3, z - dz / l * 3]; }), kind === 'lagoon' ? 3.5 : 5);
      const S = Math.max(iw, id) * (1 + amp) + 60;
      map.scene.bounds = { minX: Math.floor(cx - S / 2), minZ: Math.floor(cz - S / 2), size: Math.ceil(S) };
      out.note = kind === 'lagoon' ? 'Lagoa de água clara em volta do mapa.' : 'Mar em volta do mapa (costa irregular).';
    } else {
      // mar do lado com mais espaço — a terra é um "ovo" orgânico: a costa faz curva e contorna os cantos do mapa
      const bx1 = b0.minX + b0.size, bz1 = b0.minZ + b0.size;
      const sides = [
        { s: 'E', room: bx1 - x1, rot: 0 }, { s: 'W', room: x0 - b0.minX, rot: Math.PI },
        { s: 'S', room: bz1 - z1, rot: -Math.PI / 2 }, { s: 'N', room: z0 - b0.minZ, rot: Math.PI / 2 },
      ].sort((a, b) => b.room - a.room || R() - 0.5);
      const side = sides[0];
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const coastGap = Math.max(margin + 4, Math.min(side.room * 0.45, 26));
      const horizontal = side.s === 'E' || side.s === 'W';
      const toCoast = (horizontal ? (x1 - x0) / 2 : (z1 - z0) / 2) + coastGap;
      const lat = Math.max(b0.size * 0.8, (horizontal ? (z1 - z0) : (x1 - x0)) / 2 + 30);
      const back = Math.max(400, b0.size * 6);
      const amp = 0.3;
      ent = createEntity('water', { name: 'Mar', position: [r2(cx), seaLevel, r2(cz)], rotation: [0, r2(side.rot), 0], size: [0, 0], infinite: true, depth: 14,
        island: { shape: 'organic', size: [r2(toCoast * 2), r2(lat * 2)], sizeNeg: [r2(back * 2), r2(lat * 2)], seed: r2(R() * 40), amp, coast: 0.3, beach }, ...look });
      removeSoft((sx, sz) => islandDist(ent, sx, sz) > -3);
      add(ent);
      for (const run of coastRuns(ent, cx, cz, b0.size * 1.6)) sandStroke(run.map(([x, z]) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; return [x - dx / l * 3, z - dz / l * 3]; }), 6);
      out.note = `Mar no lado ${{ E: 'leste', W: 'oeste', S: 'sul', N: 'norte' }[side.s]}, costa curva em volta.`;
      // limites incluem um pedaço do mar (a costa pode avançar até toCoast·(1 + amp))
      const reach = toCoast * (1 + amp) + 30;
      const nb = { ...b0 };
      if (side.s === 'E') nb.size = Math.max(b0.size, Math.ceil(cx + reach - b0.minX));
      else if (side.s === 'S') nb.size = Math.max(b0.size, Math.ceil(cz + reach - b0.minZ));
      else if (side.s === 'W') { const nx = Math.floor(Math.min(b0.minX, cx - reach)); nb.size = b0.size + (b0.minX - nx); nb.minX = nx; }
      else { const nz = Math.floor(Math.min(b0.minZ, cz - reach)); nb.size = b0.size + (b0.minZ - nz); nb.minZ = nz; }
      map.scene.bounds = nb;
    }
  }
  map.water = out;
  return map;
}

/** Construções: agrupa paredes próximas em caixas (casas). */
function clusters(A) {
  const boxes = A.segs.map(s => ({ x0: Math.min(s.a[0], s.b[0]), z0: Math.min(s.a[1], s.b[1]), x1: Math.max(s.a[0], s.b[0]), z1: Math.max(s.a[1], s.b[1]) }));
  const out = [];
  for (const b of boxes) {
    const hit = out.find(o => b.x0 < o.x1 + 1.5 && b.x1 > o.x0 - 1.5 && b.z0 < o.z1 + 1.5 && b.z1 > o.z0 - 1.5);
    if (hit) { hit.x0 = Math.min(hit.x0, b.x0); hit.z0 = Math.min(hit.z0, b.z0); hit.x1 = Math.max(hit.x1, b.x1); hit.z1 = Math.max(hit.z1, b.z1); }
    else out.push({ ...b });
  }
  // junta caixas que passaram a se sobrepor
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < out.length && !changed; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j];
      if (b.x0 < a.x1 + 1 && b.x1 > a.x0 - 1 && b.z0 < a.z1 + 1 && b.z1 > a.z0 - 1) { a.x0 = Math.min(a.x0, b.x0); a.z0 = Math.min(a.z0, b.z0); a.x1 = Math.max(a.x1, b.x1); a.z1 = Math.max(a.z1, b.z1); out.splice(j, 1); changed = true; break; }
    }
  }
  return out.filter(b => (b.x1 - b.x0) * (b.z1 - b.z0) > 12);
}
function freeRect(G, D, x, z, hx, hz) {
  const { N, cell } = G;
  const i0 = G.toI(x - hx), i1 = G.toI(x + hx), j0 = G.toJ(z - hz), j1 = G.toJ(z + hz);
  if (i0 < 0 || j0 < 0 || i1 >= N || j1 >= N) return false;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = G.g[j * N + i]; if (v === 255 || v === 1) return false; }
  return D[G.toJ(z) * N + G.toI(x)] * cell > 0.5;
}
