// V9 (F5-P8, 5.10): CAVERNA VIVA — teto irregular (4 a 5,5 m), estalactites e estalagmites, colunas do chão ao teto,
// poças refletivas, raízes perto da entrada, ossadas e restos de acampamento. Chamado no fim de genCave
// (engine/generators.js, gancho EXTRA_BUILDINGS.caveDress) só em mapas novos; as luzes são as mesmas de antes.
//   - 'pack:cave-ceiling': lâminas voltadas PARA BAIXO (FrontSide), como o teto da masmorra: vistas de dentro e invisíveis
//     de cima; em ladrilhos de 16 m (actions/climb.js só enxerga teto cujo centro esteja a até 12 m).
//   - 'pack:cave-formations': uma malha de rocha por quadrante do mapa (estalactites só afinam para baixo e não têm face
//     virada para cima: ninguém pousa nelas). Só as colunas bloqueiam.
//   - 'pack:cave-pools': poças escuras quase espelhadas (rugosidade 0,05) com a borda molhada.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { EXTRA_BUILDINGS, makeRng, bySize, r3, clamp } from '../engine/generators.js';
import { geo, mat } from './kit3d.js';
import { G, texV, plainV, mixColor as mix } from './dungeonAssets.js';
import './dungeonProps.js'; // ossadas, raízes e tralha do acampamento entram pelo enchimento fundido ('pack:dng-fill')

const PI = Math.PI;
const CEIL_LO = 4, CEIL_HI = 5.5, TILE = 16, FLOOR_Y = 0.02;
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// ------------------------------------------------------------------ teto
/** params: w, d (quadrados de 1 m), ox, oz (canto global), h [(w+3)·(d+3) alturas em cm acima de 4 m], q ('1' = há teto) */
function ceilingGeo(p) {
  const w = p.w | 0, d = p.d | 0, ox = p.ox | 0, oz = p.oz | 0, h = p.h || [], q = p.q || '';
  return geo(`cavec:${ox},${oz},${w},${d},${q},${h.join(',')}`, () => {
    const H = (i, j) => (h[(j + 1) * (w + 3) + i + 1] || 0) / 100; // com uma borda a mais: normal sem emenda entre ladrilhos
    const g = new G(3);
    const vert = (i, j) => {
      const gi = ox + i, gj = oz + j;
      const pos = [i - w / 2 + (hash(gi, gj) - 0.5) * 0.5, H(i, j), j - d / 2 + (hash(gj + 17, gi) - 0.5) * 0.5];
      const hx = (H(i + 1, j) - H(i - 1, j)) / 2, hz = (H(i, j + 1) - H(i, j - 1)) / 2, l = Math.hypot(hx, 1, hz);
      const col = mix(mix('#918b80', '#68635a', clamp(H(i, j) / 1.5, 0, 1)), hash(gi * 3, gj * 7) > 0.5 ? '#5a5750' : '#a59d90', hash(gi + 5, gj + 9) * 0.45);
      return { pos, n: [hx / l, -1 / l, hz / l], uv: [(gi + pos[0] - (i - w / 2)) / 3, (gj + pos[2] - (j - d / 2)) / 3], col };
    };
    const tri = (a, b, c) => { for (const v of [a, b, c]) { const k = new THREE.Color(v.col); g.vtx(v.pos, v.n, [k.r, k.g, k.b], v.uv); } };
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      if (q[j * w + i] !== '1') continue;
      const A = vert(i, j), B = vert(i + 1, j), C = vert(i, j + 1), D = vert(i + 1, j + 1);
      tri(A, B, C); tri(B, D, C); // ordem que faz a face olhar para baixo
    }
    return g.build();
  });
}
registerPrimitive('pack:cave-ceiling', {
  label: 'Teto da caverna', category: 'Masmorra', icon: '🕳️', collider: 'none', surface: 'stone', hidden: true,
  defaults: { w: 4, d: 4, ox: 0, oz: 0, h: [], q: '' },
  build: p => { const m = new THREE.Mesh(ceilingGeo(p), texV('rock')); m.castShadow = false; m.receiveShadow = true; return m; },
});

// ------------------------------------------------------------------ formações de rocha
/**
 * Sólido de rocha em anéis, facetado e nodoso (sem primitiva do three): raio(t) e altura y(t), t 0..1. Cada vértice
 * sorteia raio e ângulo próprios (escorridos e gomos de calcário); `keep` garante que o raio nunca cresça na direção
 * errada a partir do anel `waist` — por isso não nasce face virada para o lado contrário (nada de pousar nelas).
 */
function column(g, x, z, y, radius, seed, col, { segs = 9, rings = 7, waist = 0, hang = false } = {}) {
  const turn = hash(seed, 99) * 6, R = [], P = [];
  const flute = Array.from({ length: segs }, (_, j) => 0.72 + hash(seed, j) * 0.56);
  for (let i = 0; i <= rings; i++) {
    const bead = 1 + Math.sin(i * 2.3 + seed) * 0.16; // anéis de deposição
    R.push(flute.map((f, j) => radius(i / rings) * f * bead * (0.8 + hash(seed + i * 13, j) * 0.4)));
  }
  for (let i = waist + 1; i <= rings; i++) for (let j = 0; j < segs; j++) R[i][j] = waist ? Math.max(R[i][j], R[i - 1][j]) : Math.min(R[i][j], R[i - 1][j]);
  for (let i = waist - 1; i >= 0; i--) for (let j = 0; j < segs; j++) R[i][j] = Math.max(R[i][j], R[i + 1][j]);
  for (let i = 0; i <= rings; i++) {
    // o que pende (estalactite e metade de cima da coluna) não treme: senão uma face viraria para cima
    const t = i / rings, still = hang || (waist && i >= waist), wob = still ? 0 : radius(t) * 0.22, ox = (hash(seed + 31, i) - 0.5) * wob, oz = (hash(seed + 47, i) - 0.5) * wob;
    P.push(R[i].map((rr, j) => {
      const a = (j + (hash(seed + (still ? 0 : i * 7), j + 3) - 0.5) * 0.45) / segs * PI * 2 + turn; // pendente: gomos a prumo
      return [x + ox + Math.cos(a) * rr, y(t) + (!still && i && i < rings ? (hash(seed + j, i * 5) - 0.5) * Math.abs(y(1) - y(0)) / rings * 0.45 : 0), z + oz + Math.sin(a) * rr];
    }));
  }
  const k = new THREE.Color(col);
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const n = (j + 1) % segs, a = (j + 0.5) / segs * PI * 2 + turn, hint = [Math.cos(a), 0, Math.sin(a)];
    const c = '#' + k.clone().multiplyScalar(0.72 + hash(seed + 7, i) * 0.34 + hash(seed + j, i) * 0.16).getHexString();
    g.tri(P[i][j], P[i][n], P[i + 1][n], c, hint);
    g.tri(P[i][j], P[i + 1][n], P[i + 1][j], c, hint);
  }
}
/** pedra solta: calota irregular assentada no chão */
function lump(g, x, z, y, r, seed, col) {
  column(g, x, z, t => y + Math.sin(t * PI / 2) * r * 0.75, t => r * Math.max(0.02, Math.cos(t * PI / 2)), seed, col, { segs: 7, rings: 3 });
}
/** tronco queimado: prisma irregular deitado, com as pontas fechadas */
function log(g, x, z, y, len, r, ang, seed) {
  const n = 7, steps = 4, c = Math.cos(ang), s = Math.sin(ang);
  const P = (i, j) => { const t = i / steps - 0.5, a = j / n * PI * 2, rr = r * (0.75 + hash(seed + i, j % n) * 0.45); return [x + c * t * len - s * Math.cos(a) * rr, y + Math.sin(a) * rr, z + s * t * len + c * Math.cos(a) * rr]; };
  for (let i = 0; i < steps; i++) for (let j = 0; j < n; j++) g.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), mix('#1d1712', '#4a3624', hash(seed + j, i)), [-s * Math.cos((j + 0.5) / n * PI * 2), Math.sin((j + 0.5) / n * PI * 2), c * Math.cos((j + 0.5) / n * PI * 2)]);
  for (const [i, dir] of [[0, -1], [steps, 1]]) { const mid = [x + c * (i / steps - 0.5) * len, y, z + s * (i / steps - 0.5) * len]; for (let j = 0; j < n; j++) g.tri(mid, P(i, j), P(i, j + 1), '#6a5038', [c * dir, 0, s * dir]); }
}

/**
 * params.items: ['t', x, z, teto, comprimento, raio, semente, grupo] (estalactite) · ['m', x, z, altura, raio, semente, grupo]
 * (estalagmite) · ['c', x, z, teto, raio, semente] (coluna) · ['f', x, z, semente] (restos de fogueira).
 */
function formationGeos(p) {
  const key = JSON.stringify(p.items || []);
  const rock = geo('cavef:' + key, () => {
    const g = new G(3);
    for (const it of p.items || []) {
      const [type, x, z] = it;
      if (type === 't') {
        const [, , , top, len, r, seed] = it, y0 = top + 0.2; // a base entra no teto (que é irregular)
        column(g, x, z, t => y0 - t * (len + 0.2), t => r * Math.max(0.03, Math.pow(1 - t, 0.85)) * (t < 0.12 ? 1.35 - t * 2.9 : 1), seed, '#b0a797', { segs: 8, rings: 7, hang: true });
        if (len > 0.8) { const a = hash(seed, 8) * 6.28; column(g, x + Math.cos(a) * r, z + Math.sin(a) * r, t => y0 - t * (len * 0.45 + 0.2), t => r * 0.55 * Math.max(0.05, 1 - t), seed + 500, '#968e80', { segs: 6, rings: 4, hang: true }); }
      } else if (type === 'm') {
        const [, , , h, r, seed] = it;
        column(g, x, z, t => FLOOR_Y - 0.02 + t * h, t => r * Math.max(0.04, Math.pow(1 - t, 0.7)) * (t < 0.15 ? 1.3 - t * 2 : 1), seed, '#8f877a', { segs: 8, rings: 6 });
      } else if (type === 'c') {
        const [, , , top, r, seed] = it;
        column(g, x, z, t => -0.02 + t * (top + 0.25), t => r * (0.5 + 0.55 * Math.pow(Math.abs(2 * t - 1), 2.2)), seed, '#a39a8c', { segs: 12, rings: 16, waist: 8 });
        for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2 + hash(seed, i), d = r * (1.05 + hash(seed, i + 9) * 0.35); lump(g, x + Math.cos(a) * d, z + Math.sin(a) * d, FLOOR_Y, 0.09 + hash(seed, i + 20) * 0.14, seed + i, '#7d766b'); }
      } else if (type === 'f') {
        const seed = it[3];
        for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; lump(g, x + Math.cos(a) * 0.52, z + Math.sin(a) * 0.52, FLOOR_Y, 0.13 + hash(seed, i) * 0.07, seed + i, '#5d574e'); }
      }
    }
    return g.build();
  });
  const burnt = geo('cavel:' + key, () => {
    const g = new G(2);
    for (const it of p.items || []) {
      if (it[0] !== 'f') continue;
      const [, x, z, seed] = it, n = 14;
      for (let i = 0; i < n; i++) { const P = k => { const a = (k % n) / n * PI * 2, r = 0.42 * (0.8 + hash(seed, k % n) * 0.4); return [x + Math.cos(a) * r, FLOOR_Y + 0.012, z + Math.sin(a) * r]; }; g.tri([x, FLOOR_Y + 0.02, z], P(i), P(i + 1), i % 3 ? '#2b2825' : '#57514a', [0, 1, 0]); }
      for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + 0.4; log(g, x + Math.cos(a) * 0.17, z + Math.sin(a) * 0.17, FLOOR_Y + 0.07, 0.5 + hash(seed, i + 3) * 0.2, 0.055, a, seed + i); }
    }
    return g.build();
  });
  return { rock, burnt };
}
registerPrimitive('pack:cave-formations', {
  label: 'Formações de caverna', category: 'Masmorra', icon: '🪨', collider: 'none', surface: 'stone', hidden: true,
  defaults: { items: [] },
  build: p => {
    const { rock, burnt } = formationGeos(p), grp = new THREE.Group();
    if (rock.attributes.position.count) { const m = new THREE.Mesh(rock, texV('rock')); m.castShadow = false; m.receiveShadow = true; grp.add(m); }
    if (burnt.attributes.position.count) { const m = new THREE.Mesh(burnt, plainV(0.95, 0)); m.castShadow = false; m.receiveShadow = true; grp.add(m); }
    return grp;
  },
  // só as colunas bloqueiam (octógono no pé)
  segments: e => {
    const [px, py, pz] = e.position, out = [];
    for (const it of e.params?.items || []) {
      if (it[0] !== 'c') continue;
      const [, x, z, top, r] = it, R = r * 0.95;
      for (let i = 0; i < 8; i++) {
        const a = k => [px + x + Math.cos(k / 8 * PI * 2) * R, pz + z + Math.sin(k / 8 * PI * 2) * R];
        out.push({ a: a(i), b: a(i + 1), id: e.id, bottom: py, top: py + top, move: true, vision: false, light: false, sound: false });
      }
    }
    return out;
  },
});

// ------------------------------------------------------------------ poças refletivas
// mesmas variantes de programa dos materiais que a masmorra já usa (cor no vértice): nada novo a compilar
const offset = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = k; m.polygonOffsetUnits = k; return m; };
const poolMat = () => mat('cave-pool', () => offset(plainV(0.05, 0.2).clone(), -2));
/** params.pools: [x, z, raio, semente] */
function poolGeos(p) {
  const key = JSON.stringify(p.pools || []), N = 20;
  const edge = (x, z, r, seed, k, grow) => { const i = k % N, a = i / N * PI * 2, rr = r * grow * (0.72 + hash(seed, i) * 0.22 + 0.16 * Math.sin(a * 3 + seed)); return [x + Math.cos(a) * rr, 0, z + Math.sin(a) * rr * 0.82]; };
  const at = (v, y) => [v[0], y, v[2]];
  const water = geo('cavepw:' + key, () => {
    const g = new G(1);
    for (const [x, z, r, seed] of p.pools || []) for (let i = 0; i < N; i++) g.tri([x, FLOOR_Y + 0.008, z], at(edge(x, z, r, seed, i, 1), FLOOR_Y + 0.008), at(edge(x, z, r, seed, i + 1, 1), FLOOR_Y + 0.008), '#0d1d24', [0, 1, 0]);
    return g.build();
  });
  const rim = geo('cavepr:' + key, () => {
    const g = new G(3);
    for (const [x, z, r, seed] of p.pools || []) for (let i = 0; i < N; i++) g.quad(at(edge(x, z, r, seed, i, 1), FLOOR_Y + 0.006), at(edge(x, z, r, seed, i + 1, 1), FLOOR_Y + 0.006), at(edge(x, z, r, seed, i + 1, 1.28), FLOOR_Y + 0.004), at(edge(x, z, r, seed, i, 1.28), FLOOR_Y + 0.004), i % 3 ? '#4a4842' : '#3f4a38', [0, 1, 0]);
    return g.build();
  });
  return { water, rim };
}
const rimMat = () => mat('cave-pool-rim', () => { const m = offset(texV('rock').clone(), -1); m.roughness = 0.35; return m; }); // o mapa de rugosidade continua: só escurece o fosco
registerPrimitive('pack:cave-pools', {
  label: 'Poças de caverna', category: 'Masmorra', icon: '💧', collider: 'none', surface: 'water', hidden: true,
  defaults: { pools: [] },
  build: p => {
    const { water, rim } = poolGeos(p), grp = new THREE.Group();
    if (!water.attributes.position.count) return grp;
    const a = new THREE.Mesh(water, poolMat()); a.castShadow = false; a.receiveShadow = true;
    const b = new THREE.Mesh(rim, rimMat()); b.castShadow = false; b.receiveShadow = true;
    grp.add(a, b);
    return grp;
  },
});

// ------------------------------------------------------------------ povoamento (chamado no fim de genCave)
/** o: opções do mapa; c: { B, g (1 = rocha), N, X (célula → mundo), start [x, z] } */
export function dressCave(o, { B, g, N, X, start }) {
  const R = makeRng(`${o.seed}-f5-caverna`);
  const solid = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 1 : g[j * N + i]);
  // distância (em células ≈ m) até a rocha
  const D = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) D[k] = g[k] ? 0 : 1e9;
  const relax = (i, j, di, dj, c) => { const x = i + di, y = j + dj, v = (x < 0 || y < 0 || x >= N || y >= N ? 0 : D[y * N + x]) + c; if (v < D[j * N + i]) D[j * N + i] = v; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { relax(i, j, -1, 0, 1); relax(i, j, 0, -1, 1); relax(i, j, -1, -1, 1.414); relax(i, j, 1, -1, 1.414); }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { relax(i, j, 1, 0, 1); relax(i, j, 0, 1, 1); relax(i, j, 1, 1, 1.414); relax(i, j, -1, 1, 1.414); }
  const dist = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : D[j * N + i]);
  // altura do teto num canto da grade (função global: os ladrilhos se encontram sem emenda)
  const ceilCorner = (i, j) => {
    const d = (dist(i - 1, j - 1) + dist(i, j - 1) + dist(i - 1, j) + dist(i, j)) / 4;
    const t = clamp((d - 1.5) / 4, 0, 1), s = t * t * (3 - 2 * t);
    return clamp(CEIL_LO + s * 1.25 + (hash(i * 0.71 + 3, j * 1.13) - 0.35) * 0.55 * Math.min(1, s * 3), CEIL_LO, CEIL_HI);
  };
  const half = N / 2;
  const cornerAt = (x, z) => { const fx = x + half, fz = z + half, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j; return (ceilCorner(i, j) * (1 - tx) + ceilCorner(i + 1, j) * tx) * (1 - tz) + (ceilCorner(i, j + 1) * (1 - tx) + ceilCorner(i + 1, j + 1) * tx) * tz; };
  const extra = { castShadow: false, climb: false, liftable: false, indestructible: true }; // peças fundidas: um golpe não quebra o quadrante inteiro

  // teto: cobre o chão e 2 m para dentro da rocha (as paredes simplificadas não deixam fresta)
  const roofed = (i, j) => { for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (!solid(i + a, j + b)) return true; return false; };
  for (let tj = 0; tj < N; tj += TILE) for (let ti = 0; ti < N; ti += TILE) {
    const w = Math.min(TILE, N - ti), d = Math.min(TILE, N - tj);
    let q = '';
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) q += roofed(ti + i, tj + j) ? '1' : '0';
    if (!q.includes('1')) continue;
    const h = [];
    for (let j = -1; j <= d + 1; j++) for (let i = -1; i <= w + 1; i++) h.push(Math.round((ceilCorner(ti + i, tj + j) - CEIL_LO) * 100));
    B.prop('pack:cave-ceiling', X(ti) + w / 2, CEIL_LO, X(tj) + d / 2, 0, { name: 'Teto da caverna', collider: 'none', surface: 'stone', params: { w, d, ox: ti, oz: tj, h, q }, extra });
  }
  if (o.furnish === false) return;

  // ---------------------------------------------------------------- formações
  const floor = [];
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) if (!g[j * N + i]) floor.push([i, j]);
  const at = ([i, j]) => [X(i) + 0.5, X(j) + 0.5];
  // o que já está no chão (pedras, cogumelos, cristais, poça) não recebe coluna nem poça por cima
  const taken = B.ents.filter(e => (e.kind === 'prop' && !/floor|cave-/.test(e.primitive)) || e.kind === 'water').map(e => [e.position[0], e.position[2], e.kind === 'water' ? 2.6 : 0.9]);
  const clear = (x, z, r) => taken.every(([a, b, c]) => Math.hypot(a - x, b - z) > r + c) && Math.hypot(start[0] - x, start[1] - z) > r + 2.5;
  const claim = (x, z, r) => taken.push([x, z, r]);
  const items = [];
  let objects = 0;

  // colunas: só onde há ≥ 5 m livres (≥ 2,5 m até a rocha); em caverna apertada aceita um pouco menos
  const columns = bySize(o, [3, 5, 7]);
  let placed = 0;
  for (const minD of [3.2, 2.5]) for (const c of R.shuffle(floor)) {
    if (placed >= columns) break;
    if (dist(...c) < minD) continue;
    const [x, z] = at(c);
    if (!clear(x, z, 0.9) || items.some(t => t[0] === 'c' && Math.hypot(t[1] - x, t[2] - z) < 6)) continue;
    items.push(['c', r3(x), r3(z), r3(cornerAt(x, z)), r3(R.range(0.45, 0.65)), R.int(1, 999)]);
    claim(x, z, 0.9);
    placed++; objects++;
  }
  // poças
  const pools = [];
  for (const c of R.shuffle(floor)) {
    if (pools.length >= bySize(o, [3, 5, 7])) break;
    if (dist(...c) < 2) continue;
    const [x, z] = at(c), r = R.range(0.6, Math.min(1.35, dist(...c) - 0.6));
    if (!clear(x, z, r) || pools.some(p => Math.hypot(p[0] - x, p[1] - z) < 5)) continue;
    pools.push([r3(x), r3(z), r3(r), R.int(1, 999)]);
    claim(x, z, r);
    objects++;
  }
  // restos de acampamento (longe da entrada)
  const camp = [];
  const campCell = R.shuffle(floor).find(c => { const [x, z] = at(c); return dist(...c) >= 2.8 && Math.hypot(start[0] - x, start[1] - z) > 7 && clear(x, z, 1.6); });
  if (campCell) {
    const [x, z] = at(campCell), a0 = R.range(0, 6.28);
    items.push(['f', r3(x), r3(z), R.int(1, 999)]);
    const near = (id, d, da, y, params, rot = R.range(0, 6.28)) => camp.push([id, r3(Math.cos(a0 + da) * d), y, r3(Math.sin(a0 + da) * d), r3(rot), params]);
    near('pack:dng-straw', 1.5, 0, 0.02, { seed: 3, w: 1.8, d: 0.9 }, -a0 + PI / 2); // cama de palha
    near('pack:sack', 1.35, 1.6, -0.1, {});
    near('pack:dng-bucket', 1.1, 2.7, 0.02, { tipped: true });
    near('pack:dng-bowls', 0.95, -1.4, 0.02, {});
    near('pack:dng-crate-moldy', 1.6, -2.4, 0.02, {});
    B.prop('pack:dng-fill', x, 0, z, 0, { name: 'Restos de acampamento', collider: 'none', surface: 'dirt', params: { items: camp, solid: [] }, extra });
    claim(x, z, 2);
    objects += camp.length + 1;
  }
  // ossadas rentes à rocha e raízes perto da entrada (fundidas numa peça só)
  const loose = [];
  let bones = 0;
  for (const c of R.shuffle(floor)) {
    if (bones >= bySize(o, [3, 4, 6])) break;
    const d = dist(...c), [x, z] = at(c);
    if (d < 1 || d > 1.5 || !clear(x, z, 0.7)) continue;
    loose.push(['pack:dng-skeleton', r3(x), 0.03, r3(z), r3(R.range(0, 6.28)), { pose: 'lie' }]);
    claim(x, z, 0.8);
    bones++; objects++;
  }
  let roots = 0;
  for (const c of R.shuffle(floor)) {
    if (roots >= bySize(o, [4, 5, 6])) break;
    const [x, z] = at(c), ds = Math.hypot(start[0] - x, start[1] - z);
    if (ds < 1.5 || ds > 8) continue;
    const len = R.range(1.1, 1.8);
    loose.push(['pack:dng-root', r3(x), r3(cornerAt(x, z) - 0.05), r3(z), r3(R.range(0, 6.28)), { len: r3(len), seed: R.int(1, 9) }]);
    roots++; objects++;
  }
  if (loose.length) B.prop('pack:dng-fill', 0, 0, 0, 0, { name: 'Ossadas e raízes', collider: 'none', surface: 'stone', params: { items: loose, solid: [] }, extra });

  // grupos de estalactites (3 a 7) com as estalagmites correspondentes até a meta de 9,6 objetos por 100 m² de chão
  const target = Math.ceil(floor.length * 0.096);
  const have = B.ents.filter(e => e.kind === 'prop' && !/floor|cave-|dng-fill/.test(e.primitive)).length + objects;
  let need = target - have;
  const groups = [];
  for (const spacing of [3.2, 2.2, 1.4]) for (const c of R.shuffle(floor)) {
    if (need <= 0) break;
    const [x0, z0] = at(c), x = x0 + R.range(-0.4, 0.4), z = z0 + R.range(-0.4, 0.4);
    if (groups.some(p => Math.hypot(p[0] - x, p[1] - z) < spacing)) continue;
    groups.push([x, z]);
    const n = R.int(3, 7), spread = Math.min(0.9, dist(...c) * 0.5);
    for (let k = 0; k < n; k++) {
      const a = R.range(0, 6.28), dd = k ? R.range(0.2, spread + 0.2) : 0, px = x + Math.cos(a) * dd, pz = z + Math.sin(a) * dd, top = cornerAt(px, pz);
      const len = Math.min(top - 2.3, k ? R.range(0.4, 1.1) : R.range(0.9, 1.8));
      items.push(['t', r3(px), r3(pz), r3(top), r3(len), r3(0.07 + len * 0.11 + R.range(0, 0.05)), R.int(1, 999), groups.length]);
    }
    need--; objects++;
    // estalagmites embaixo (baixas, sem colisão), fora da entrada
    if (need > 0 && dist(...c) >= 1 && Math.hypot(start[0] - x, start[1] - z) > 2) {
      const m = R.int(1, 3);
      for (let k = 0; k < m; k++) {
        const a = R.range(0, 6.28), dd = k ? R.range(0.25, 0.6) : 0, h = k ? R.range(0.15, 0.35) : R.range(0.3, 0.65);
        items.push(['m', r3(x + Math.cos(a) * dd), r3(z + Math.sin(a) * dd), r3(h), r3(0.09 + h * 0.22), R.int(1, 999), groups.length]);
      }
      need--; objects++;
    }
  }
  // uma malha por quadrante do mapa
  const quad = [[], [], [], []];
  for (const it of items) quad[(it[1] >= 0 ? 1 : 0) + (it[2] >= 0 ? 2 : 0)].push(it);
  for (const list of quad) if (list.length) B.prop('pack:cave-formations', 0, 0, 0, 0, { name: 'Formações da caverna', collider: 'none', surface: 'stone', params: { items: list }, extra });
  if (pools.length) B.prop('pack:cave-pools', 0, 0, 0, 0, { name: 'Poças da caverna', collider: 'none', surface: 'water', params: { pools }, extra });
  return { objects, target };
}

EXTRA_BUILDINGS.caveDress = dressCave;
