// V7 (U, 1-2): preenchimento das quadras do cyberpunk. Toda área livre de uma quadra vira lote temático da sua região
// (corporativo no centro, neon/entretenimento no anel do meio, e na borda: docas, industrial, favela, zona destruída).
// Ordem: (A) lotes grandes em posições aleatórias, sem sobrepor (folga de 0,6 m entre lotes); (B) o que sobrou vira
// faixas de piso (uma malha por faixa, faixas vizinhas de mesma largura são unidas), com um objeto barato em parte delas.
// Sem three: roda no Node (gerador/probe). As primitivas ficam em build/cyberBlockAssets.js (navegador).
import { makeRng, r3, overlap, registerFootprints } from '../engine/generators.js';

// Pegadas das primitivas novas [largura, profundidade, alto (bloqueia janela), nome, colisão]
registerFootprints({
  'cy-container': [6, 2.4, 0, 'Contêiner', 'box'], 'cy-hydro': [3, 1.2, 0, 'Horta hidropônica', 'box'], 'cy-tank': [2.4, 2.4, 0, 'Caixa d’água', 'box'],
  'cy-chimney': [1.6, 1.6, 0, 'Chaminé industrial', 'box'], 'cy-pipes': [4, 0.8, 0, 'Tubulação', 'none'], 'cy-crane': [4, 4, 0, 'Guindaste de doca', 'box'],
  'cy-shack': [3, 3, 0, 'Casa empilhada', 'box'], 'cy-lona': [3, 2, 0, 'Lona de barraca', 'none'], 'cy-rubble': [2, 2, 0, 'Escombros', 'box'],
  'cy-shell': [2, 1, 0, 'Parede destruída', 'box'], 'cy-antenna': [0.6, 0.6, 0, 'Antena com farol', 'none'], 'cy-dish': [1.6, 1.6, 0, 'Parabólica', 'none'],
  'cy-heli': [9, 9, 0, 'Heliponto', 'none'], 'cy-fire-escape': [1.6, 1.0, 0, 'Escada de incêndio', 'none'],
});

// Lotes por região: { name, w, d (área em m), mat (piso), col (cor), parts: [[id, dx, dz, rot, params?]] } (dx/dz a partir do centro)
const LOTS = {
  corp: [
    { name: 'Praça corporativa', w: 8, d: 8, mat: 'stone', col: '#5a5f6b', parts: [['cy-hydro', -2, -2.5, 0], ['cy-hydro', 2, -2.5, 0], ['potted-plant', -2.6, 2, 0], ['potted-plant', 2.6, 2, 0], ['hologram', 0, 0.5, 0, { kind: 0, h: 3 }]] },
    { name: 'Jardim vertical', w: 6, d: 6, mat: 'concrete', col: '#3f4a44', parts: [['cy-hydro', 0, -1.8, 0], ['cy-hydro', 0, 0, 0], ['cy-hydro', 0, 1.8, 0], ['cy-antenna', 2.2, 2.2, 0, { h: 9 }]] },
    { name: 'Heliponto', w: 9, d: 9, mat: 'concrete', col: '#44485a', parts: [['cy-heli', 0, 0, 0]] },
  ],
  neon: [
    { name: 'Pátio de fliperama', w: 8, d: 8, mat: 'concrete', col: '#1d1530', parts: [['arcade-cabinet', -2, -2.4, 0], ['arcade-cabinet', 0, -2.4, 0], ['holo-jukebox', 2.2, 1.8, 0], ['neon-anim', 0, 3.2, 0, { text: 'GAME', color: '#b6ff00', mode: 'scroll', w: 3, y: 2.2 }]] },
    { name: 'Barracas neon', w: 10, d: 6, mat: 'asphalt', col: '#2a2033', parts: [['street-stall', -3, 0, 0, { color: '#ff2fb0' }], ['street-stall', 0, 0, 0, { color: '#00e5ff' }], ['street-stall', 3, 0, 0, { color: '#ffd23f' }]] },
    { name: 'Cápsulas', w: 6, d: 6, mat: 'concrete', col: '#262a38', parts: [['capsule-pod', -1.2, -1.2, 0], ['capsule-pod', 1.2, -1.2, 0], ['capsule-pod', -1.2, 1.2, 0], ['capsule-pod', 1.2, 1.2, 0]] },
    { name: 'Cassino', w: 8, d: 6, mat: 'concrete', col: '#2a1a2e', parts: [['holo-jukebox', -2, 0, 0], ['neon-anim', 0, 2.6, 0, { text: 'CASINO', color: '#ffd23f', mode: 'flicker', w: 3.4, y: 2.4 }], ['street-stall', 2.4, -1.2, 0, { color: '#ff4d4d' }]] },
  ],
  industrial: [
    { name: 'Fábrica', w: 10, d: 8, mat: 'asphalt', col: '#3a3c40', parts: [['cy-chimney', -3, -2.5, 0, { h: 18 }], ['cy-tank', 2.6, -2, 0], ['cy-pipes', 0, 2.6, 0], ['dumpster', 3, 2.6, 0]] },
    { name: 'Tanques', w: 6, d: 6, mat: 'asphalt', col: '#3d3f44', parts: [['cy-tank', -1.4, -1.4, 0], ['cy-tank', 1.4, 1.4, 0], ['cy-pipes', 0, 0, 0]] },
    { name: 'Contêineres de carga', w: 8, d: 6, mat: 'asphalt', col: '#383b42', parts: [['cy-container', -1, -1.8, 0, { n: 2, c: '#1f4e79' }], ['cy-container', -1, 1.6, 0, { n: 1, c: '#c9a227' }]] },
  ],
  docks: [
    { name: 'Pátio de contêineres', w: 14, d: 8, mat: 'asphalt', col: '#34373e', parts: [['cy-container', -3, -2, 0, { n: 3, c: '#8a2c22' }], ['cy-container', 3, -2, 0, { n: 2, c: '#2e6b8a' }], ['cy-container', 0, 2.4, 0, { n: 1, c: '#3f6b3f' }], ['cy-crane', 5, 2.2, 0]] },
    { name: 'Ferro-velho', w: 8, d: 8, mat: 'asphalt', col: '#4a4540', parts: [['cy-rubble', -2, -2, 0], ['cy-rubble', 2, 2, 0], ['dumpster', 2.5, -2.5, 0], ['barrel-wine', -2.5, 2.5, 0], ['barrel-wine', -1.5, 2.8, 0]] },
    { name: 'Cais', w: 6, d: 6, mat: 'concrete', col: '#4d5058', parts: [['cy-container', 0, -1.6, 0, { n: 1, c: '#8a2c22' }], ['puddle', 0, 1.8, 0]] },
  ],
  favela: [
    { name: 'Casas empilhadas', w: 9, d: 9, mat: 'concrete', col: '#5c5044', parts: [['cy-shack', -2.5, -2.5, 0, { n: 3, c: '#7a6a58' }], ['cy-shack', 2.5, -2.5, 0, { n: 2, c: '#6a5a6a' }], ['cy-shack', 0, 2.5, 0, { n: 2, c: '#8a6e4a' }], ['power-wires', 0, 0, 0, { l: 8.4, sag: 0.8, n: 3, y: 7, color: '#0a0a0a' }]] },
    { name: 'Mercado de lona', w: 8, d: 6, mat: 'asphalt', col: '#4a4236', parts: [['cy-lona', -2.2, 0, 0, { c: '#d24a1e' }], ['cy-lona', 2.2, 0, 0, { c: '#2e8b57' }], ['crate-wood', 0, -1.8, 0], ['potted-plant', 0, 2, 0]] },
    { name: 'Varal de roupas', w: 6, d: 6, mat: 'concrete', col: '#5c5044', parts: [['cy-lona', 0, 0, 0, { c: '#3f5fa0' }], ['trash-bags', -2, 2, 0], ['cart', 1.5, 2, 0]] },
  ],
  ruins: [
    { name: 'Escombros', w: 9, d: 9, mat: 'stone', col: '#2e2b28', parts: [['cy-rubble', -2.6, -2, 0], ['cy-rubble', 2.4, 1.6, 0], ['campfire', 0.2, 0.6, 0], ['steam-vent', -2.5, 2.8, 0]] },
    { name: 'Prédio desabado', w: 8, d: 8, mat: 'concrete', col: '#38342f', parts: [['cy-shell', -2, -2.5, 0], ['cy-shell', 2, -2.5, 0], ['cy-rubble', -1.5, 2, 0], ['cy-rubble', 2, 2, 0]] },
  ],
};
// piso e objeto barato do que sobra (por região)
const LEFT = {
  corp: { mat: 'stone', col: '#4a4e5a', part: 'potted-plant' }, neon: { mat: 'concrete', col: '#24192f', part: 'trash-bags' },
  industrial: { mat: 'asphalt', col: '#33353a', part: 'barrel-wine' }, docks: { mat: 'concrete', col: '#44464c', part: 'trash-bags' },
  favela: { mat: 'asphalt', col: '#3f3a33', part: 'crate-wood' }, ruins: { mat: 'asphalt', col: '#2a2724', part: 'cy-rubble' },
};
const REGIONS = ['corp', 'neon', 'docks', 'industrial', 'favela', 'ruins'];

/** Região do bloco: centro = corporativo; anel do meio = neon; borda = um dos quatro setores (docas, industrial, favela, ruínas). */
export function cyberRegion(b, maxDist) {
  const rel = b.dist / Math.max(1, maxDist);
  if (rel < 0.3) return 'corp';
  if (rel < 0.6) return 'neon';
  const a = Math.atan2((b.z0 + b.z1) / 2, (b.x0 + b.x1) / 2); // -PI..PI
  const q = Math.floor((a + Math.PI) / (Math.PI / 2)) % 4;
  return ['docks', 'industrial', 'favela', 'ruins'][q];
}

/** Fração da área útil do bloco coberta por retângulos ocupados (amostragem de 1 m). */
export function lotCover(b) {
  const I = b.inner; let n = 0, hit = 0;
  for (let x = I.x0 + 0.5; x < I.x1; x += 1) for (let z = I.z0 + 0.5; z < I.z1; z += 1) {
    n++;
    if (b.used.some(u => x > u.x0 && x < u.x1 && z > u.z0 && z < u.z1)) hit++;
  }
  return n ? hit / n : 1;
}

/**
 * Preenche a quadra b (b.inner, b.used). H = { floor(name,x,y,z,w,d,mat,o), item(id,x,y,z,rot,o) } (helpers de city.js).
 * Devolve { region, lots, floors, parts, cover } e grava b.region / b.lots.
 */
export function cyberFillBlock(b, ctx, H, maxDist) {
  const I = b.inner, R = ctx.R, used = b.used;
  const region = cyberRegion(b, maxDist); b.region = region;
  const lots = LOTS[region], left = LEFT[region];
  const floorY = b.type === 'commercial' ? 0.125 : 0.065; // comércio já tem a calçada cheia em 0,06
  const inside = r => r.x0 >= I.x0 - 1e-6 && r.x1 <= I.x1 + 1e-6 && r.z0 >= I.z0 - 1e-6 && r.z1 <= I.z1 + 1e-6;
  const clear = (r, pad) => inside(r) && !used.some(u => overlap({ x0: r.x0 - pad, x1: r.x1 + pad, z0: r.z0 - pad, z1: r.z1 + pad }, u));
  let nL = 0, nF = 0, nP = 0;
  // (A) lotes temáticos em posições aleatórias (folga de 0,6 m entre lotes)
  const order = lots.slice().sort((p, q) => q.w * q.d - p.w * p.d);
  for (let t = 0; t < 36 && nL < 4; t++) {
    const L = R.pick(order);
    if (L.w > I.x1 - I.x0 + 1e-6 || L.d > I.z1 - I.z0 + 1e-6) continue;
    const x = R.range(I.x0 + L.w / 2, I.x1 - L.w / 2), z = R.range(I.z0 + L.d / 2, I.z1 - L.d / 2);
    const r = { x0: x - L.w / 2, x1: x + L.w / 2, z0: z - L.d / 2, z1: z + L.d / 2 };
    if (!clear(r, 0.6)) continue;
    used.push(r); nL++;
    H.floor(L.name, r3(x), floorY, r3(z), L.w, L.d, L.mat, { color: L.col });
    for (const [id, dx, dz, rot, params] of L.parts) { H.item(id, r3(x + dx), floorY, r3(z + dz), rot, params ? { params } : {}); nP++; }
  }
  // (B) o resto: grade de células de 2 m; retângulos gulosos (uma linha de células livres, depois estendidos para baixo)
  // cobrem as células livres. V7 (U-bairros, rodada 3): antes eram faixas de 2 m (~213 entidades de piso por mapa);
  // piso não tem colisão nem grama, e a região da quadra tem um só material/cor, então juntar retângulos não muda o visual.
  const CELL = 2, runs = [];
  const nx = Math.max(0, Math.ceil((I.x1 - I.x0) / CELL - 1e-6)), nz = Math.max(0, Math.ceil((I.z1 - I.z0) / CELL - 1e-6));
  const cellOk = (i, j) => {
    const x0 = I.x0 + i * CELL, z0 = I.z0 + j * CELL, x1 = Math.min(x0 + CELL, I.x1), z1 = Math.min(z0 + CELL, I.z1);
    return x1 - x0 > 0.5 && z1 - z0 > 0.5 && clear({ x0, x1, z0, z1 }, 0);
  };
  const free = [];
  for (let j = 0; j < nz; j++) { free.push([]); for (let i = 0; i < nx; i++) free[j].push(cellOk(i, j)); }
  const taken = free.map(row => row.map(() => false));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (!free[j][i] || taken[j][i]) continue;
    let w = 0; while (i + w < nx && free[j][i + w] && !taken[j][i + w]) w++;
    let h = 1;
    for (; j + h < nz; h++) { let ok = true; for (let k = 0; k < w && ok; k++) ok = free[j + h][i + k] && !taken[j + h][i + k]; if (!ok) break; }
    for (let dj = 0; dj < h; dj++) for (let di = 0; di < w; di++) taken[j + dj][i + di] = true;
    runs.push({ x0: I.x0 + i * CELL, x1: Math.min(I.x0 + (i + w) * CELL, I.x1), z0: I.z0 + j * CELL, z1: Math.min(I.z0 + (j + h) * CELL, I.z1) });
  }
  // V7 (U-bairros, rodada 3): todos os retângulos da quadra viram UMA entidade `pack:cy-floors` (malha única com cor
  // por vértice, primitiva em build/cyberBlockAssets.js), centrada na quadra; r = [x, z, largura, profundidade] a partir do centro.
  // Antes: uma entidade `floor` por retângulo (~200 por mapa). Sem colisão (collider none), como o piso antigo.
  const bx = (I.x0 + I.x1) / 2, bz = (I.z0 + I.z1) / 2, flat = [];
  for (const r of runs) {
    used.push(r); nF++;
    flat.push(r3(r.x0 - bx), r3(r.z0 - bz), r3(r.x1 - r.x0), r3(r.z1 - r.z0));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    if (R.chance(0.35) && r.x1 - r.x0 > 2.2 && r.z1 - r.z0 > 2.2) { H.item(left.part, r3(cx), floorY, r3(cz), R.range(0, 6.28), {}); nP++; }
  }
  if (flat.length) H.item('cy-floors', r3(bx), floorY, r3(bz), 0, { name: region === 'corp' ? 'Calçada corporativa' : region === 'ruins' ? 'Entulho' : 'Pátio', params: { r: flat, c: left.col, t: 0.06 }, collider: 'none', extra: { surface: 'stone' } });
  const rep = { region, lots: nL, floors: nF, parts: nP, cover: Math.round(lotCover(b) * 1000) / 1000 };
  ctx.report?.push({ type: b.type || 'livre', region, dist: r3(b.dist), ...rep });
  return rep;
}
