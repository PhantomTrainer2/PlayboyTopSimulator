// V7-Y8 (item 40): verificador em Node da cidade medieval (sem navegador).
// Para cada semente × tamanho × variante (padrão; fosso ligado + caverna; sem fosso e sem caverna) gera a cidade
// com a MESMA chamada do diálogo/teste (relief 'hills') e confere:
//  A) sobreposição de pegadas (SAT entre OBBs): prédio × prédio, prédio × torre, torre × torre, prédio/torre × muralha,
//     prédio/torre × castelo. Muralha × muralha e castelo × castelo são internos e não contam.
//  B) desvio do terreno sob cada prédio (mesma conta do v7y2_city): o piso (menor base de parede do térreo) × o terreno
//     amostrado nos tiles (bilinear, igual ao surfaceHeightAt) em 5×5 pontos da pegada. Alvo: ≤ 0,15 m (o check).
// Env: SEEDS (1..8), SIZES (small,medium,large), VARIANTS (default,fosso_caverna,sem_fosso_caverna), TOL (0,05 m).
// Saída: linha por combinação + tools/qa/out/y8/verify_<variante>.json. pass = 0 sobreposições e desvio ≤ 0,15 m.
import { writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('dungeonPuzzles', err); }
await import(new URL('build/medieval.js', root));

const SEEDS = (process.env.SEEDS || '1,2,3,4,5,6,7,8').split(',').map(Number);
const SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const VARS = (process.env.VARIANTS || 'default,fosso_caverna,sem_fosso_caverna').split(',');
const TOL = Number(process.env.TOL || 0.05);
const DEV_MAX = 0.15;
const VDEF = {
  default: { relief: 'hills' },
  fosso_caverna: { relief: 'hills', moat: 'on', cave: true },
  sem_fosso_caverna: { relief: 'hills', moat: 'off', cave: false },
};
const r3 = v => Math.round(v * 1000) / 1000;

// ---- geometria (mesma convenção de obbCorners em build/medieval.js)
const corners = o => { const c = Math.cos(o.ry), s = Math.sin(o.ry); return [[-o.hw, -o.hd], [o.hw, -o.hd], [o.hw, o.hd], [-o.hw, o.hd]].map(([x, z]) => [o.cx + x * c + z * s, o.cz - x * s + z * c]); };
/** Separação (penetração mínima) entre dois polígonos convexos por SAT; 0 = sem sobreposição. */
function penetration(A, B) {
  let best = Infinity;
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length];
    let nx = -(q[1] - p[1]), nz = q[0] - p[0]; const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
    const pa = A.map(v => v[0] * nx + v[1] * nz), pb = B.map(v => v[0] * nx + v[1] * nz);
    const over = Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb));
    if (over <= 0) return 0;
    best = Math.min(best, over);
  }
  return best;
}
/** Retângulo orientado de um conjunto de pontos, no eixo da parede mais longa (como fitMedievalRelief). */
function rectOf(pts, ang) {
  const phi = ((-ang % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2), c = Math.cos(phi), s = Math.sin(phi); // V7-Y8: referencial com -ângulo (alinha as paredes aos eixos)
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [x, z] of pts) { const lx = x * c - z * s, lz = x * s + z * c; x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz); }
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  return { cx: c * mx + s * mz, cz: -s * mx + c * mz, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, ry: phi };
}
const famOf = g => /^muralha/.test(g) ? 'muralha' : /^castelo/.test(g) ? 'castelo' : /^torre-/.test(g) ? 'torre' : 'predio';

function measure(m) {
  const E = m.entities;
  const terr = E.find(e => e.kind === 'terrain');
  // terreno como o navegador lê (terrain.js: y = byte/255·hRange + hOffset; bilinear)
  const R = terr.res, size = terr.size, step = size / (R - 1), minX = terr.center[0] - size / 2, minZ = terr.center[1] - size / 2;
  const mh = Number(terr.maxHeight) || 3, hR = mh * 1.25, hO = -mh * 0.25 + 0.01;
  const H = new Float32Array(R * R);
  for (const [key, t] of Object.entries(terr.tiles || {})) {
    const [ti, tj] = key.split('_').map(Number), hb = Buffer.from(t.h, 'base64');
    for (let jj = 0; jj < 32; jj++) for (let ii = 0; ii < 32; ii++) {
      const i = ti * 32 + ii, j = tj * 32 + jj; if (i >= R || j >= R) continue;
      H[j * R + i] = hb[jj * 32 + ii] / 255 * hR + hO;
    }
  }
  const sy = (x, z) => {
    const fx = (x - minX) / step, fz = (z - minZ) / step;
    if (fx < 0 || fz < 0 || fx > R - 1 || fz > R - 1) return 0;
    const i = Math.min(R - 2, Math.floor(fx)), j = Math.min(R - 2, Math.floor(fz)), tx = fx - i, tz = fz - j;
    const a = H[j * R + i], b = H[j * R + i + 1], c = H[(j + 1) * R + i], d = H[(j + 1) * R + i + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  };
  // grupos de paredes
  const groups = new Map();
  for (const e of E) {
    if (e.kind !== 'wall' || !e.groupId || !e.a || !e.b) continue;
    let g = groups.get(e.groupId); if (!g) groups.set(e.groupId, g = { walls: [], lvl0: [] });
    g.walls.push(e); if ((e.level ?? 0) === 0) g.lvl0.push(e);
  }
  const items = []; // { id, fam, polys:[...] }
  const bldgs = [];
  for (const [gid, g] of groups) {
    const fam = famOf(gid);
    if (fam === 'muralha' || fam === 'castelo') {
      // paredes por lanço (cada segmento é um retângulo fino)
      for (const w of g.walls) {
        const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], L = Math.hypot(dx, dz) || 1;
        const ob = { cx: (w.a[0] + w.b[0]) / 2, cz: (w.a[1] + w.b[1]) / 2, hw: L / 2, hd: 0.9, ry: Math.atan2(-dz / L, dx / L) };
        items.push({ id: gid, fam, polys: [corners(ob)] });
      }
      continue;
    }
    if (g.walls.length < 2) continue;
    // ângulo da parede mais longa (fitMedievalRelief usa todas as paredes do grupo)
    let ang = 0, l2 = -1;
    for (const w of g.walls) { const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], q = dx * dx + dz * dz; if (q > l2) { l2 = q; ang = Math.atan2(dz, dx); } }
    const pts = g.walls.flatMap(w => [w.a, w.b]);
    const ob = rectOf(pts, ang);
    items.push({ id: gid, fam, polys: [corners(ob)] });
    if (fam === 'predio' || fam === 'torre') {
      if (g.lvl0.length) {
        const ptsL0 = g.lvl0.flatMap(w => [w.a, w.b]);
        let angL = 0, lq = -1;
        for (const w of g.lvl0) { const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], q = dx * dx + dz * dz; if (q > lq) { lq = q; angL = Math.atan2(dz, dx); } }
        const floor = Math.min(...g.lvl0.map(w => w.bottom ?? 0));
        const oL = rectOf(ptsL0, angL);
        let dev = 0;
        for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) {
          const lx = -oL.hw + 2 * oL.hw * a / 4, lz = -oL.hd + 2 * oL.hd * b / 4;
          const X = oL.cx + lx * Math.cos(oL.ry) + lz * Math.sin(oL.ry), Z = oL.cz - lx * Math.sin(oL.ry) + lz * Math.cos(oL.ry);
          dev = Math.max(dev, Math.abs(sy(X, Z) - floor));
        }
        bldgs.push({ id: gid, dev, floor, n0: g.lvl0.length, fam });
      }
    }
  }
  // A) sobreposições (pares de famílias/grupos diferentes; muralha×muralha e castelo×castelo ignoradas)
  const over = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const A = items[i], B = items[j];
    if (A.id === B.id) continue;
    if (A.fam === B.fam && (A.fam === 'muralha' || A.fam === 'castelo')) continue;
    let pen = 0;
    for (const pa of A.polys) for (const pb of B.polys) pen = Math.max(pen, penetration(pa, pb));
    if (pen > TOL) over.push({ a: A.id, fa: A.fam, b: B.id, fb: B.fam, pen: r3(pen) });
  }
  // B) desvio do terreno sob prédios (contra o piso); também sobreposição do platô vizinho com a pegada
  const worstDev = bldgs.reduce((w, b) => (b.dev > w.dev ? b : w), { dev: 0, id: null });
  const devOver = bldgs.filter(b => b.dev > DEV_MAX).length;
  overSort(over);
  return {
    nBldg: bldgs.filter(b => b.fam === 'predio').length,
    nTower: bldgs.filter(b => b.fam === 'torre').length,
    nWallSeg: items.filter(i => i.fam === 'muralha').length,
    overlaps: over.length,
    worstPen: over.length ? Math.max(...over.map(o => o.pen)) : 0,
    worstOver: over.slice(0, 4),
    worstDev: r3(worstDev.dev), worstDevId: worstDev.id, devAbove: devOver,
  };
}
function overSort(o) { o.sort((p, q) => q.pen - p.pen); }

const out = { seeds: SEEDS, sizes: SIZES, rows: [] };
let total = 0, bad = 0;
for (const variant of VARS) {
  const vo = VDEF[variant];
  if (!vo) throw new Error('variante desconhecida: ' + variant);
  const rowsV = [];
  for (const size of SIZES) for (const seed of SEEDS) {
    const t0 = performance.now();
    const origWarn = console.warn; console.warn = () => {};
    const m = G.generateMap('medieval-city', { size, seed, ...vo });
    console.warn = origWarn;
    const genMs = Math.round(performance.now() - t0);
    const r = measure(m);
    const cityInfo = m.city || {};
    const row = { variant, size, seed, genMs, placed: cityInfo.placed, wanted: cityInfo.wanted, houses: cityInfo.houses, cave: !!cityInfo.cave, moat: !!cityInfo.moat, ...r };
    rowsV.push(row); total++;
    const ok = r.overlaps === 0 && r.devAbove === 0;
    if (!ok) bad++;
    console.log(`${variant} ${size} s${seed} ${genMs}ms predios=${r.nBldg} torres=${r.nTower} placed=${row.placed}/${row.wanted} ` +
      `sobrep=${r.overlaps} (pior ${r.worstPen} m) dev>0,15=${r.devAbove} pior dev=${r.worstDev} ${r.worstDevId ?? ''} ${ok ? 'OK' : 'FALHA'}`);
    for (const o of r.worstOver.slice(0, 3)) console.log(`     sobrep: ${o.a}(${o.fa}) x ${o.b}(${o.fb}) ${o.pen} m`);
  }
  out.rows.push(...rowsV);
  mkdirSync(new URL('../out/y8/', import.meta.url), { recursive: true });
  writeFileSync(new URL(`../out/y8/verify_${variant}.json`, import.meta.url), JSON.stringify(rowsV, null, 1));
}
console.log(`TOTAL ${total} combinacoes, ${bad} com falha (sobreposicao ou desvio > ${DEV_MAX} m)`);
