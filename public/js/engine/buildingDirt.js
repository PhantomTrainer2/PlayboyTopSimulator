// V8 (U-B, 6.1 camada 1) — "Ground Dirt Gradient": faixa de sujeira de 0,4 m junto ao chão nas paredes EXTERNAS dos prédios.
// Uma malha só para o mapa inteiro (1 desenho, material único de cor/alfa por vértice, sem variante de shader nova), refeita
// por mods/buildingsU.js quando paredes/portas/janelas mudam (pausa de 0,8 s) — por isso mapas salvos antigos também ganham a
// sujeira ao abrir (nada é gravado nas entidades). Gradiente: mais escuro rente ao chão, some em ~0,4 m; colunas de altura
// variável (por hash da posição) dão aspecto de respingo/manchas, e o recorte pula portas e vitrines baixas.
//
// API (para outros pacotes — ex.: garagens, lojas):
//   • Automático: toda parede de entidade `kind: 'wall'`, name 'Parede externa', level 0, groupId definido e sem `dirt: false`.
//     Para excluir uma parede: `wall.dirt = false`. Para intensidade própria: `wall.dirt = 0..1.5` (padrão 1).
//   • `buildDirtGeometry(entities, opts?)` → THREE.BufferGeometry | null (coordenadas do MUNDO; opts.height = 0,4; opts.strength = 1).
//   • `dirtMaterial()` → material compartilhado (MeshBasic com cor/alfa por vértice).
import * as THREE from 'three';

export const DIRT_H = 0.4;
let _mat = null;

/** Material compartilhado: transparente (alfa por vértice), sem escrever profundidade, colado à parede com polygonOffset. */
export function dirtMaterial() {
  if (_mat) return _mat;
  _mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true, side: THREE.DoubleSide });
  _mat.userData.shared = true;
  return _mat;
}

const hash2 = (x, z) => { let h = Math.imul(Math.floor(x * 31.7) ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul(Math.floor(z * 27.3) ^ 0xc2b2ae35, 0x27d4eb2f); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return ((h >>> 0) % 10000) / 10000; };

/** Subtrai intervalos [a,b] de [0,len] → lista de [a,b] restantes (≥ 0,15 m). */
function remain(len, cuts) {
  const out = [];
  let t = 0;
  for (const [a, b] of cuts.sort((p, q) => p[0] - q[0])) {
    if (a > t) out.push([t, Math.min(a, len)]);
    t = Math.max(t, b);
  }
  if (t < len) out.push([t, len]);
  return out.filter(([a, b]) => b - a >= 0.15);
}

export function buildDirtGeometry(entities, opts = {}) {
  const H = opts.height ?? DIRT_H, strength = opts.strength ?? 1;
  const walls = [], openings = new Map(), centroid = new Map();
  for (const e of entities) {
    const g = e.groupId;
    if (!g || !e.a || !e.b) continue;
    if (e.kind === 'wall') {
      if (e.name !== 'Parede externa' || (e.level ?? 0) !== 0 || e.render === false || e.dirt === false) continue;
      walls.push(e);
      const c = centroid.get(g) || { x: 0, z: 0, n: 0 };
      c.x += (e.a[0] + e.b[0]) / 2; c.z += (e.a[1] + e.b[1]) / 2; c.n++;
      centroid.set(g, c);
    } else if ((e.kind === 'door' || e.kind === 'window') && (e.level ?? 0) === 0 && (e.kind === 'door' || (e.sill ?? 0.9) < H + 0.05)) {
      let arr = openings.get(g); if (!arr) openings.set(g, arr = []);
      arr.push(e);
    }
  }
  if (!walls.length) return null;
  const P = [], C = [];
  const col = (x, y, z, al) => [x, y, z, al]; // marcador: usado só para montar os 4 cantos
  const dark = [0.055, 0.047, 0.04];
  for (const w of walls) {
    const [ax, az] = w.a, [bx, bz] = w.b;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.3) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    let nx = -uz, nz = ux;
    const c = centroid.get(w.groupId);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (c && (mx - c.x / c.n) * nx + (mz - c.z / c.n) * nz < 0) { nx = -nx; nz = -nz; } // normal para FORA do prédio
    const off = (w.thickness ?? 0.2) / 2 + 0.006;
    const cuts = [];
    for (const o of openings.get(w.groupId) || []) {
      // colinear com a parede (a distância do centro da abertura à reta < 0,35 m) e dentro do comprimento
      const ox = (o.a[0] + o.b[0]) / 2 - ax, oz = (o.a[1] + o.b[1]) / 2 - az;
      const along = ox * ux + oz * uz, perp = Math.abs(-ox * uz + oz * ux);
      if (perp > 0.35) continue;
      const half = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) / 2;
      if (along + half < -0.05 || along - half > len + 0.05) continue;
      cuts.push([along - half - 0.03, along + half + 0.03]);
    }
    const y0 = (w.bottom ?? 0) + 0.012, k = (typeof w.dirt === 'number' ? w.dirt : 1) * strength;
    for (const [s0, s1] of remain(len, cuts)) {
      const n = Math.max(1, Math.round((s1 - s0) / 0.5));
      for (let i = 0; i < n; i++) {
        const t0 = s0 + (s1 - s0) * i / n, t1 = s0 + (s1 - s0) * (i + 1) / n;
        const px0 = ax + ux * t0 + nx * off, pz0 = az + uz * t0 + nz * off, px1 = ax + ux * t1 + nx * off, pz1 = az + uz * t1 + nz * off;
        const hv = hash2(px0, pz0);
        const hh = H * (0.62 + 0.38 * hv), a0 = Math.min(0.85, (0.42 + 0.26 * hash2(pz0, px0)) * k), ym = 0.3 * hh;
        // duas faixas: [chão → ym] alfa a0 → 0,45·a0; [ym → topo] 0,45·a0 → 0
        const rows = [[0, a0], [ym, a0 * 0.45], [hh, 0]];
        for (let r = 0; r < 2; r++) {
          const [yA, aA] = rows[r], [yB, aB] = rows[r + 1];
          const A = col(px0, y0 + yA, pz0, aA), Bv = col(px1, y0 + yA, pz1, aA), Cv = col(px1, y0 + yB, pz1, aB), Dv = col(px0, y0 + yB, pz0, aB);
          for (const v of [A, Bv, Cv, A, Cv, Dv]) { P.push(v[0], v[1], v[2]); C.push(dark[0], dark[1], dark[2], v[3]); }
        }
      }
    }
  }
  if (!P.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(C), 4));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
