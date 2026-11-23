// V8 W2-C (3): assentamento da vila assombrada com relevo (Node, sem navegador).
// Para cada tipo (village = vila comum, com relevo; horror-village = vila assombrada) × semente × tamanho gera o mapa
// com a MESMA chamada do diálogo e mede o contato das paredes com o terreno (tiles de altura, bilinear, como o
// surfaceHeightAt): para cada parede do térreo (kind 'wall', base ≤ 0,6 m), dev = base da parede − terreno no ponto médio do segmento.
//   flutua = dev > 0,25 m; enterrada = dev < −0,25 m. Também conta o relevo (faixa do terreno) e objetos com y
//   não finito. Saída: uma linha por combinação + tools/qa/out/v8w2c/village_<tipo>.json.
// Env: TYPES (village,horror-village), SEEDS (1,2,3), SIZES (medium). pass = nenhum valor não finito e a fração de
// paredes fora do contato ≤ 2% em toda combinação da vila assombrada.
import { writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('dungeonPuzzles', err); }
await import(new URL('build/city.js', root));

const TYPES = (process.env.TYPES || 'village,horror-village').split(',');
const SEEDS = (process.env.SEEDS || '1,2,3').split(',').map(Number);
const SIZES = (process.env.SIZES || 'medium').split(',');
const TOL = 0.25, PASS_FRAC = 0.02;

function sampler(terr) {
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
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  };
  return { sy, range: Math.max(...H) - Math.min(...H) };
}

const rows = [];
let allOk = true;
mkdirSync(new URL('../out/v8w2c/', import.meta.url), { recursive: true });
for (const type of TYPES) for (const size of SIZES) for (const seed of SEEDS) {
  const t0 = performance.now();
  const origWarn = console.warn; console.warn = () => {};
  const m = G.generateMap(type, { size, seed, relief: 'hills' });
  console.warn = origWarn;
  const genMs = Math.round(performance.now() - t0);
  const E = m.entities;
  const terr = E.find(e => e.kind === 'terrain');
  const { sy, range } = terr ? sampler(terr) : { sy: () => 0, range: 0 };
  let walls = 0, off = 0, maxDev = 0, nonFinite = 0;
  for (const e of E) {
    if (e.position && e.position.some(v => !Number.isFinite(v))) nonFinite++;
    if (e.kind !== 'wall' || !e.a || !e.b || (e.bottom || 0) > 0.6) continue; // só paredes do térreo (andares de cima ficam na altura do piso)
    walls++;
    const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
    const dev = (e.bottom || 0) - sy(mx, mz);
    maxDev = Math.max(maxDev, Math.abs(dev));
    if (Math.abs(dev) > TOL) off++;
  }
  const frac = walls ? off / walls : 0;
  const row = { type, size, seed, genMs, entities: E.length, reliefRange: +range.toFixed(2), walls, offWalls: off, offFrac: +frac.toFixed(4), maxDev: +maxDev.toFixed(2), nonFinite };
  rows.push(row);
  console.log(JSON.stringify(row));
}
for (const type of TYPES) {
  const rs = rows.filter(r => r.type === type);
  const fracMax = Math.max(...rs.map(r => r.offFrac));
  const nf = rs.reduce((s, r) => s + r.nonFinite, 0);
  const ok = nf === 0 && (type !== 'horror-village' || fracMax <= PASS_FRAC);
  console.log(`${type}: relevo médio=${(rs.reduce((s, r) => s + r.reliefRange, 0) / rs.length).toFixed(2)} m, fração máx. de paredes fora do contato=${fracMax.toFixed(4)}, não finitos=${nf} → ${ok ? 'OK' : 'FALHA'}`);
  if (!ok) allOk = false;
}
writeFileSync(new URL('../out/v8w2c/village_settle.json', import.meta.url), JSON.stringify({ pass: allOk, rows }, null, 1));
console.log(`PASS=${allOk}`);
process.exit(allOk ? 0 : 1);
