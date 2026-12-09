// V7 (U, 1-2): preenchimento das quadras do cyberpunk. Toda área livre de uma quadra vira lote temático da sua região
// (corporativo no centro, neon/entretenimento no anel do meio, e na borda: docas, industrial, favela, zona destruída).
// Ordem: (A) lotes grandes em posições aleatórias, sem sobrepor (folga de 0,6 m entre lotes); (B) o que sobrou vira
// faixas de piso (uma malha por faixa, faixas vizinhas de mesma largura são unidas), com um objeto barato em parte delas.
// Sem three: roda no Node (gerador/probe). As primitivas ficam em build/cyberBlockAssets.js (navegador).
import { makeRng, r3, overlap, registerFootprints } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';

// Pegadas das primitivas novas [largura, profundidade, alto (bloqueia janela), nome, colisão]
registerFootprints({
  'cy-container': [6, 2.4, 0, 'Contêiner', 'box'], 'cy-hydro': [3, 1.2, 0, 'Horta hidropônica', 'box'], 'cy-tank': [2.4, 2.4, 0, 'Caixa d’água', 'box'],
  'cy-chimney': [1.6, 1.6, 0, 'Chaminé industrial', 'box'], 'cy-pipes': [4, 0.8, 0, 'Tubulação', 'none'], 'cy-crane': [4, 4, 0, 'Guindaste de doca', 'box'],
  'cy-shack': [3, 3, 0, 'Casa empilhada', 'box'], 'cy-lona': [3, 2, 0, 'Lona de barraca', 'none'], 'cy-rubble': [2, 2, 0, 'Escombros', 'box'],
  'cy-shell': [2, 1, 0, 'Parede destruída', 'box'], 'cy-antenna': [0.6, 0.6, 0, 'Antena com farol', 'none'], 'cy-dish': [1.6, 1.6, 0, 'Parabólica', 'none'],
  'cy-heli': [9, 9, 0, 'Heliponto', 'none'], 'cy-fire-escape': [5.0, 2.1, 0, 'Escada de incêndio', 'none'],
  'cy-cat': [0.5, 0.25, 0, 'Gato de rua', 'none'], 'cy-rat': [0.25, 0.12, 0, 'Rato', 'none'], 'cy-walkway': [2, 13, 0, 'Passarela elevada', 'none'],
});

// V7 (Cyber 7, 1): beco estreito entre prédios. Largura 2,2 m (≥ 1,6 m livres: a lixeira fica encostada numa parede).
// Reservado ANTES da casca de borda e dos lotes (que ficam a 0,6 m dele) e atravessa a quadra de uma rua à outra.
// Só em quadras grandes (≥ 18 m) e com um vão livre de ponta a ponta; sem vão, não há beco (não mexe nos prédios).
const ALLEY_W = 2.2;
function reserveAlley(b, ctx) {
  const I = b.inner, used = b.used;
  if (Math.max(I.x1 - I.x0, I.z1 - I.z0) < 18) return null;
  const G = makeRng('alley-' + b.i + ',' + b.j);
  if (!G.chance(0.75)) return null;
  const zAxis = G.chance(0.5);
  const a0 = zAxis ? I.z0 : I.x0, a1 = zAxis ? I.z1 : I.x1; // ao longo do beco (de rua a rua)
  const c0 = zAxis ? I.x0 : I.z0, c1 = zAxis ? I.x1 : I.z1; // através do beco
  const cand = [];
  for (let p = c0 + 0.8; p + ALLEY_W <= c1 - 0.8; p += 0.25) {
    const r = zAxis ? { x0: p, x1: p + ALLEY_W, z0: a0, z1: a1 } : { x0: a0, x1: a1, z0: p, z1: p + ALLEY_W };
    if (!used.some(u => overlap({ x0: r.x0 - 0.05, x1: r.x1 + 0.05, z0: r.z0 - 0.05, z1: r.z1 + 0.05 }, u))) cand.push(r);
  }
  if (!cand.length) return null;
  const r = cand[G.int(0, cand.length - 1)];
  used.push(r);
  return { r, zAxis, G };
}
/** Decoração do beco: piso escuro próprio, lixeira na parede (0,6 m), neon, vapor, fios, gato e ratos (sem colisão, exceto a lixeira). */
function alleyDecor(al, ctx, H, floorY) {
  const { r, zAxis, G } = al;
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, len = zAxis ? r.z1 - r.z0 : r.x1 - r.x0;
  // o piso escuro do beco não é mais uma entidade própria: entra no pacote de piso da quadra (cor 1 da paleta, ver cyberFillBlock)
  // lixeira encostada na parede, junto da entrada (0,6 m: sobram 1,6 m livres)
  if (zAxis) H.item('trash-can', r3(r.x0 + 0.3), floorY, r3(r.z0 + 0.6), 0, {});
  else H.item('trash-can', r3(r.x0 + 0.6), floorY, r3(r.z0 + 0.3), 0, {});
  // neon na parede do beco (faz face para o beco), vapor de bueiro e fios por cima
  const nt = G.pick(['BAR', 'NOODLE', '24H', 'DRONES', 'CHIP']), nc = G.pick(['#ff2fb0', '#00e5ff', '#b6ff00', '#ffd23f']);
  if (zAxis) H.item('neon-anim', r3(r.x0 + 0.04), floorY, r3(cz + len * 0.2), Math.PI / 2, { params: { text: nt, color: nc, mode: 'flicker', w: 1.6, y: 3.2 } });
  else H.item('neon-anim', r3(cx + len * 0.2), floorY, r3(r.z0 + 0.04), 0, { params: { text: nt, color: nc, mode: 'flicker', w: 1.6, y: 3.2 } });
  const vx = zAxis ? r.x1 - 0.4 : cx - len * 0.25, vz = zAxis ? cz - len * 0.25 : r.z1 - 0.4;
  H.item('steam-vent', r3(vx), floorY, r3(vz), 0, {});
  // Cyber 8 (orçamento): o emissor de fumaça do beco saiu (um por beco; o vapor fica no 'steam-vent' acima)
  // Cyber 8 (orçamento): os fios de energia do beco saíram (eram 1 entidade por beco, ~26 no mapa grande)
  // gato e ratos (sem colisão), na faixa livre do meio do beco
  if (G.chance(0.5)) H.item('cy-cat', r3(zAxis ? r.x0 + 1.5 : cx + len * 0.15), floorY, r3(zAxis ? cz - len * 0.2 : r.z0 + 1.5), zAxis ? Math.PI / 2 : 0, { params: { seed: G.int(0, 2) } });
  for (let k = 0; k < G.int(1, 1); k++) H.item('cy-rat', r3(zAxis ? r.x0 + 1.3 + G.range(0, 0.6) : cx + len * 0.3 * (k ? -1 : 1)), floorY, r3(zAxis ? cz + len * 0.3 * (k ? -1 : 1) : r.z0 + 1.3 + G.range(0, 0.6)), G.range(0, 6.28), {});
}

// V7 (Cyber 7, 2): passarelas elevadas sobre as ruas (2 a 4 por mapa). Tabuleiro a 5,4 m; cada ponta tem escada sólida
// (12 degraus de 0,45 m) na calçada, a 1,5 m além da borda da rua; as escadas e os pilares ficam fora da pista.
// Ficam fora do trecho mais longo (o monotrilho passa lá) e ≥ 10 m de cruzamentos. Ocupação: ctx.occ + quadras.
// Pura (sem three): roda no Node; usa RNG próprio ('walkway-'+semente), não mexe no RNG do mapa.
export function planWalkways(ctx, { segs, blocks, built, max = 4, seedKey = 'map', w = 2, key = 'walkway-', S = 4.8 }) {
  const G = makeRng(key + seedKey); // W2-D: estações usam outra semente (não mexe no RNG das passarelas)
  const WP = { w, h: 5.4, setback: 1.5, S };
  const roads = (segs || []).filter(s => s && !s.river && s.b - s.a > 40);
  const longest = roads.filter(s => s.w > 12).sort((p, q) => (q.b - q.a) - (p.b - p.a))[0];
  const blockers = [...built.map(p => p.rect).filter(Boolean), ...blocks.flatMap(b => b.used || []), ...(ctx.occ || [])];
  const placed = [], out = [];
  const order = G.shuffle(roads.slice()).sort((p, q) => (q.w > 12) - (p.w > 12)); // avenidas primeiro
  for (const s of order) {
    if (out.length >= max) break;
    if (s === longest) continue;
    const D = s.w + 2 * WP.setback, L = D + 2 * WP.S;
    for (let t = 0; t < 14 && out.length < max; t++) {
      const u = s.a + 14 + G.range(0, Math.max(1, (s.b - s.a) - 28));
      // cruzamentos perto demais (≥ 10 m da passarela)
      if (roads.some(q => q.axis !== s.axis && Math.abs(q.c - u) < q.w / 2 + 10 && q.a < s.c + 1 && q.b > s.c - 1)) continue;
      const along = s.axis === 'x';
      const box = along
        ? { x0: u - WP.w / 2, x1: u + WP.w / 2, z0: s.c - L / 2, z1: s.c + L / 2 }
        : { x0: s.c - L / 2, x1: s.c + L / 2, z0: u - WP.w / 2, z1: u + WP.w / 2 };
      const pad = { x0: box.x0 - 0.3, x1: box.x1 + 0.3, z0: box.z0 - 0.3, z1: box.z1 + 0.3 };
      if (blockers.some(q => overlap(pad, q)) || placed.some(q => overlap(pad, q))) continue;
      placed.push(box);
      if (ctx.occ) ctx.occ.push(box);
      const x = along ? u : s.c, z = along ? s.c : u, rot = along ? 0 : Math.PI / 2;
      out.push({ box, x: r3(x), z: r3(z), rot, D: r3(D) });
      break; // uma por rua
    }
  }
  return out;
}
/**
 * Plano das passarelas, calculado UMA vez por mapa, ANTES do preenchimento das quadras (cyberFillBlock): as escadas
 * reservam o seu vão em b.used das quadras vizinhas, então o lote e a casca não ocupam a calçada da passarela.
 * Guardado em ctx.__walk (o ctx é o do gancho de rua, um por mapa).
 */
export function walkPlanFor(ctx, args) {
  // __cyNoWalk: A/B de orçamento (sem passarelas, escadas e barracas reservadas); não muda o RNG do mapa
  if (!ctx.__walk) {
    ctx.__walk = globalThis.__cyNoWalk ? [] : planWalkways(ctx, args);
  }
  return ctx.__walk;
}
/** Reserva, em cada quadra que o vão da passarela toca, a caixa dela (para o preenchimento não ocupar a escada). */
export function reserveWalkways(ctx, b) {
  const boxes = ctx.__walk || [];
  const outer = { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 };
  for (const p of boxes) if (overlap(p.box, outer)) b.used.push(p.box);
}
/** Põe as passarelas do plano (entidades cy-walkway) no mapa; devolve as entidades. */
export function emitWalkways(ctx, item) {
  return (ctx.__walk || []).map(p => item('cy-walkway', p.x, 0.065, p.z, p.rot, { name: 'Passarela elevada', params: { w: 2, h: 5.4, D: p.D }, collider: 'none' }));
}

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
    // V8 (J-C, A5): megaestrutura brutalista (favela vertical embaixo + torre corporativa em cima; teto por mapa em ctx.jcMega) e colmeia de barracos (favela mais densa)
    { name: 'Megaestrutura', w: 23, d: 23, mat: 'concrete', col: '#3c3833', mega: true, parts: [['cy-mega', 0, 0, 0, { w: 20, d: 20, h: 58, neon: '#ffb000', seed: 5 }]] },
    { name: 'Colmeia', w: 11, d: 11, mat: 'concrete', col: '#4a4036', parts: [['cy-shack', -2.7, -2.7, 0, { n: 3, c: '#7a5a3a' }], ['cy-shack', 2.7, -2.7, 0, { n: 3, c: '#5f6b3a' }], ['cy-shack', -2.7, 2.7, 0, { n: 2, c: '#6a5a6a' }], ['cy-shack', 2.7, 2.7, 0, { n: 3, c: '#8a6e4a' }], ['cy-lona', 0, 0, 0, { c: '#d24a1e' }], ['power-wires', 0, -4.8, 0, { l: 9.6, sag: 0.9, n: 3, y: 8, color: '#0a0a0a' }]] },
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
// V7 (Z, item 2 bairros): bordas têm prédios de região (casca de 4 paredes externas com a cor do bairro, telhado plano e
// fachada de neon). Sem interior: 6 entidades por prédio. Cor e altura vêm de H.district (CY_DISTRICT/CY_TOWER, themeCity.js).
const EDGE = new Set(['docks', 'industrial', 'favela', 'ruins']);
const FACE_ROT = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };

const FX_COLS = ['#00e5ff', '#ff2fb0', '#ffd23f', '#ff8a1f', '#b6ff00', '#2bffb8'];
const FX_SUB = { corp: [0, 5], neon: [1, 2], docks: [3, 2], industrial: [3], favela: [4, 2], ruins: [3, 1] };
// W5 (cyber, periferia): os lotes das bordas (docas, industrial, favela, ruínas) não tinham brilho próprio; só os postes de esquina.
// Cada lote ganha luzes baratas do seu tema, ancoradas nas peças (guindaste, contêiner, chaminé, casas, lonas, entulho), mais um
// complemento nos vazios da quadra. Tudo vira peça 'cy-fx-part' (kinds 3 a 5 além de 0): o mergeFx funde no mesmo objeto dos
// letreiros, com os mesmos 6 materiais emissivos (nenhuma luz, nenhum material, nenhuma entidade a mais no mapa final).
// RNG próprio ('edgeglow-'): o R do mapa não é consumido, então o resto do mapa não muda. Índices de cor = FX_COLS.
const GLOWY = new Set(['cy-hydro', 'cy-chimney', 'cy-crane', 'cy-antenna', 'cy-heli', 'cy-shack', 'campfire', 'arcade-cabinet', 'holo-jukebox', 'neon-anim', 'hologram', 'capsule-pod']);
const EG_MIN = 7; // mínimo de brilhos de periferia por quadra (complemento até aqui)
function edgeGlow(region, b, I, placed, free, floorY, seed, H, emit) {
  const G = makeRng('edgeglow-' + seed + '-' + b.i + ',' + b.j);
  let n = 0;
  const e = (kind, x, y, z, w, h, rot, ci) => { emit(kind, r3(x), r3(y), r3(z), r3(w), r3(h), r3(rot), ci); n++; };
  const lamp = (x, y, z, s, ci, h = s) => e(3, x, y, z, s, h, 0, ci); // caixa s × h × s
  const strip = (x, z, len, wid, rot, ci) => e(4, x, floorY + 0.14, z, len, wid, rot, ci); // faixa deitada no piso
  const win = (x, y, z, w, h, rot, ci) => e(0, x, y, z, w, h, rot, ci); // janela acesa (plano que olha para +z girado por rot)
  const pole = (x, z, ci, hh = 3.2) => { lamp(x, hh / 2, z, 0.12, ci, hh); lamp(x, hh + 0.15, z, 0.4, ci); }; // poste: haste + cabeça
  const string = (x0, z0, x1, z1, y, sag, k, cols) => { for (let i = 0; i < k; i++) { const t = (i + 0.5) / k; lamp(x0 + (x1 - x0) * t, y - sag * 4 * t * (1 - t), z0 + (z1 - z0) * t, 0.17, cols[i % cols.length]); } };
  const topC = k => (k - 1) * 2.6 + 2.6; // topo de um contêiner de k andares
  let neon = false;
  for (const { L, x, z } of placed) {
    if (region === 'docks') { strip(x, z + L.d / 2 - 0.3, L.w - 1, 0.18, 0, 2); strip(x, z - L.d / 2 + 0.3, L.w - 1, 0.18, 0, 0); } // faixa de cais
    else if (region === 'industrial') pole(x + L.w / 2 - 0.5, z + L.d / 2 - 0.5, 3); // poste de sódio no canto do galpão
    for (const [id, dx, dz, , p] of L.parts) {
      const px = x + dx, pz = z + dz;
      if (id === 'cy-container') { const top = topC(Math.max(1, Math.min(3, (p?.n | 0) || 1))) + 0.15; lamp(px - 2.6, top, pz, 0.3, region === 'docks' ? 3 : 2); lamp(px + 2.6, top, pz, 0.3, region === 'docks' ? 0 : 4); }
      else if (id === 'cy-crane') { lamp(px + 3.8 - 4.3, 12.85, pz, 0.3, 3); lamp(px + 3.8 + 4.3, 12.85, pz, 0.3, 3); lamp(px - 2.2, 11.9, pz + 0.75, 0.25, 2); } // lança e cabine
      else if (id === 'cy-chimney') { const h = Math.max(6, Math.min(26, +p?.h || 16)); for (const yf of [0.45, 0.75]) for (const sg of [-1, 1]) lamp(px, h * yf, pz + sg * (1 - 0.2 * yf + 0.06), 0.32, 3); } // luz de aviso
      else if (id === 'cy-tank') lamp(px, 3.55, pz, 0.3, 2);
      else if (id === 'cy-pipes') { lamp(px - 1.6, 2.15, pz, 0.22, 2); lamp(px + 1.6, 2.15, pz, 0.22, 2); }
      else if (id === 'cy-shack') { // janelinhas acesas nas outras faces (a frente já tem a sua)
        const fl = Math.max(1, Math.min(3, (p?.n | 0) || 2));
        for (let i = 0; i < fl; i++) for (const [fx, fz, rot] of G.shuffle([[0, -1.53, Math.PI], [1.53, 0, Math.PI / 2], [-1.53, 0, -Math.PI / 2]]).slice(0, 2))
          win(px + fx + (fz ? G.range(-0.7, 0.7) : 0), i * 2.7 + 1.2, pz + fz + (fx ? G.range(-0.7, 0.7) : 0), G.range(0.5, 0.8), G.range(0.4, 0.6), rot, G.pick([2, 1, 3]));
      } else if (id === 'cy-lona') { // letreiro pequeno e varal de lâmpadas na beira da lona
        win(px, 2.0, pz + 1.02, G.range(1, 1.5), 0.36, 0, G.pick([1, 2, 4]));
        string(px - 1.4, pz + 0.95, px + 1.4, pz + 0.95, 2.5, 0.15, 5, [2, 1, 0, 4, 3]);
      } else if (id === 'power-wires') { // lâmpadas coloridas penduradas no fio (o fio corre de pz até pz + l em +z)
        const l = +p?.l || 12, y = +p?.y || 8.4, sag = +p?.sag || 0.8;
        for (let i = 0; i < 8; i++) { const t = (i + 0.5) / 8, zz = pz + l * t; if (zz < I.z1 - 0.3) lamp(px, y - sag * 4 * t * (1 - t) - 0.12, zz, 0.17, [2, 1, 0, 4][i % 4]); }
      } else if (id === 'cy-rubble') { lamp(px - 0.3, 0.55, pz + 0.1, 0.28, 3); lamp(px + 0.5, 0.35, pz - 0.3, 0.2, 3); } // brasas no entulho
      else if (id === 'campfire') { lamp(px, 0.5, pz, 0.4, 3); lamp(px + 0.2, 0.75, pz, 0.24, 2); }
      else if (id === 'cy-shell' && !neon && region === 'ruins' && G.chance(0.7)) { // neon quebrado (mecanismo 'flicker' existente; chave texto/cor dos becos)
        neon = true; n++;
        H.item('neon-anim', r3(px), floorY, r3(pz + 0.25), 0, { params: { text: G.pick(['BAR', '24H', 'CHIP']), color: G.pick(['#ff2fb0', '#00e5ff']), mode: 'flicker', w: 1.3, y: 2.0 } });
      }
    }
  }
  // complemento nos vazios da quadra (fora de lotes, paredes e escadas), até EG_MIN brilhos
  const fits = (cx, cz, hw, hd) => { const r = { x0: cx - hw - 0.3, x1: cx + hw + 0.3, z0: cz - hd - 0.3, z1: cz + hd + 0.3 }; return r.x0 >= I.x0 && r.x1 <= I.x1 && r.z0 >= I.z0 && r.z1 <= I.z1 && !free.some(u => overlap(r, u)); };
  for (let t = 0; t < 40 && n < EG_MIN; t++) {
    const cx = G.range(I.x0 + 1, I.x1 - 1), cz = G.range(I.z0 + 1, I.z1 - 1);
    if (region === 'docks') { if (fits(cx, cz, 1, 0.2)) { strip(cx, cz, 2, 0.18, 0, 2); lamp(cx - 1, 0.5, cz, 0.25, 0); lamp(cx + 1, 0.5, cz, 0.25, 3); } }
    else if (region === 'industrial') { if (fits(cx, cz, 0.3, 0.3)) pole(cx, cz, G.pick([2, 3])); }
    else if (region === 'favela') { if (fits(cx, cz, 1.6, 0.2)) { lamp(cx - 1.5, 1.5, cz, 0.1, 2, 3); lamp(cx + 1.5, 1.5, cz, 0.1, 2, 3); string(cx - 1.5, cz, cx + 1.5, cz, 3, 0.3, 4, [1, 2, 4, 3]); } }
    else if (fits(cx, cz, 0.5, 0.5)) { lamp(cx, 0.25, cz, 0.4, 3); lamp(cx + 0.3, 0.2, cz + 0.2, 0.28, 2); lamp(cx - 0.2, 0.18, cz + 0.3, 0.22, 3); } // brasas
  }
  // sempre cabe: luzes baixas (balizas) ao longo da borda interna da quadra
  const cols = { docks: [0, 3], industrial: [2, 3], favela: [1, 2, 4, 3], ruins: [3, 3, 2] }[region];
  for (let k = 0; n < EG_MIN && k < 24; k++) {
    const side = k % 4, t = G.range(0.1, 0.9), x = I.x0 + (I.x1 - I.x0) * t, z = I.z0 + (I.z1 - I.z0) * t;
    const px = side === 0 ? x : side === 1 ? I.x1 - 0.35 : side === 2 ? x : I.x0 + 0.35, pz = side === 0 ? I.z0 + 0.35 : side === 1 ? z : side === 2 ? I.z1 - 0.35 : z;
    lamp(px, 0.45, pz, 0.22, cols[k % cols.length], 0.4);
  }
  return n;
}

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
  const placed = []; // W5: lotes postos na fase A ({ L, x, z }) para o brilho temático da periferia
  // (-2) V7 (Cyber 7, 2): passarelas planejadas antes do preenchimento; a escada da passarela entra no `used` da quadra
  walkPlanFor(ctx, { segs: ctx.segs, blocks: ctx.blocks, built: ctx.built, seedKey: ctx.o?.seed });
  reserveWalkways(ctx, b);
  // (-1) V7 (Cyber 7, 1): beco estreito entre prédios; reservado antes da casca e dos lotes (ficam a 0,6 m dele)
  const alley = globalThis.__cyNoAlley ? null : reserveAlley(b, ctx); // __cyNoAlley: só para o A/B
  if (alley) alleyDecor(alley, ctx, H, floorY);
  // (0) V7 (Z, item 2 bairros): prédio de região nas bordas (casca com a cor do bairro, telhado e fachada de neon)
  if (!globalThis.__cyNoEdge && EDGE.has(region) && H.district && R.chance(0.2)) { // __cyNoEdge: só para o A/B de desempenho
    const D = H.district(region);
    const w = R.range(8, 11), d = R.range(7, 10);
    for (let t = 0; t < 14; t++) {
      const x = R.range(I.x0 + w / 2, I.x1 - w / 2), z = R.range(I.z0 + d / 2, I.z1 - d / 2);
      const r = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
      if (!clear(r, 0.6)) continue;
      const H3 = Math.round(R.range(D.T.h[0], D.T.h[1])), wc = R.pick(D.P.wall), gid = `cy-${region}-${b.i}-${b.j}`;
      used.push(r);
      const wall = (a, c) => createEntity('wall', { name: 'Parede externa', groupId: gid, a: [r3(a[0]), r3(a[1])], b: [r3(c[0]), r3(c[1])], bottom: 0, height: H3, thickness: 0.3, material: 'concrete', color: wc, level: 0, render: true });
      const corners = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
      for (let k = 0; k < 4; k++) ctx.ents.push(wall(corners[k], corners[(k + 1) % 4]));
      const topY = H3 + 0.75, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
      const roof = createEntity('prop', { name: 'Telhado', primitive: 'roof', params: { w: r3(w + 0.6), d: r3(d + 0.6), height: 0.75, style: 'flat', material: 'concrete', gableMaterial: 'concrete', overhang: 0.1 }, position: [r3(cx), r3(topY), r3(cz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', level: 0, surface: 'concrete', groupId: gid, roof: true, roofHidden: false, noCompanions: true });
      roof.footprint = { minX: r3(r.x0 - 0.1), maxX: r3(r.x1 + 0.1), minZ: r3(r.z0 - 0.1), maxZ: r3(r.z1 + 0.1), bottom: 0, top: r3(topY) };
      ctx.ents.push(roof);
      // fachada de neon voltada para a rua mais próxima (uma peça com a cor do bairro)
      const side = [['S', b.z1 - r.z1], ['N', r.z0 - b.z0], ['E', b.x1 - r.x1], ['W', r.x0 - b.x0]].sort((p, q) => p[1] - q[1])[0][0];
      const f = side === 'S' ? [cx, r.z1 + 0.2, w] : side === 'N' ? [cx, r.z0 - 0.2, w] : side === 'E' ? [r.x1 + 0.2, cz, d] : [r.x0 - 0.2, cz, d];
      H.item('cyber-facade', r3(f[0]), 0, r3(f[1]), FACE_ROT[side], { params: { w: r3(f[2] - 0.6), h: H3, base: 0, neon: R.pick(D.P.neon), glow: 4 } });
      nL++;
      break;
    }
  }
  // (A) lotes temáticos em posições aleatórias (folga de 0,6 m entre lotes)
  const order = lots.slice().sort((p, q) => q.w * q.d - p.w * p.d);
  for (let t = 0; t < 36 && nL < 4; t++) {
    const L = R.pick(order);
    if (L.w > I.x1 - I.x0 + 1e-6 || L.d > I.z1 - I.z0 + 1e-6) continue;
    if (L.mega && (globalThis.__cyNoMega || (ctx.jcMega || 0) >= ([1, 3, 5][ctx.si] ?? 2))) continue; // V8 (J-C): teto de megaestruturas por mapa
    const x = R.range(I.x0 + L.w / 2, I.x1 - L.w / 2), z = R.range(I.z0 + L.d / 2, I.z1 - L.d / 2);
    const r = { x0: x - L.w / 2, x1: x + L.w / 2, z0: z - L.d / 2, z1: z + L.d / 2 };
    if (!clear(r, 0.6)) continue;
    used.push(r); nL++; placed.push({ L, x, z });
    if (L.mega) ctx.jcMega = (ctx.jcMega || 0) + 1;
    H.floor(L.name, r3(x), floorY, r3(z), L.w, L.d, L.mat, { color: L.col });
    for (const [id, dx, dz, rot, params] of L.parts) { H.item(id, r3(x + dx), floorY, r3(z + dz), rot, params ? { params } : {}); nP++; }
  }
  const freePre = used.slice(); // W5: ocupação antes do piso (o piso entra em `used` na fase B)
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
  // Cyber 8 (orçamento): linhas de 6 valores [x, z, largura, profundidade, topo, cor] com paleta ['cor da quadra', 'cor do beco'].
  const bx = (I.x0 + I.x1) / 2, bz = (I.z0 + I.z1) / 2, flat = [];
  const ALLEY_C = '#17181e';
  if (alley) { const ar = alley.r; flat.push(r3(ar.x0 - bx), r3(ar.z0 - bz), r3(ar.x1 - ar.x0), r3(ar.z1 - ar.z0), 0, 1); }
  for (const r of runs) {
    used.push(r); nF++;
    flat.push(r3(r.x0 - bx), r3(r.z0 - bz), r3(r.x1 - r.x0), r3(r.z1 - r.z0), 0, 0);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    if (R.chance(0.2) && r.x1 - r.x0 > 2.2 && r.z1 - r.z0 > 2.2) { H.item(left.part, r3(cx), floorY, r3(cz), R.range(0, 6.28), {}); nP++; }
  }
  if (flat.length) H.item('cy-floors', r3(bx), floorY, r3(bz), 0, { name: region === 'corp' ? 'Calçada corporativa' : region === 'ruins' ? 'Entulho' : 'Pátio', params: { r: flat, cs: [left.col, ALLEY_C], t: 0.06, rough: 0.3 }, collider: 'none', extra: { surface: 'stone' } });
  // (C) W2-C: letreiros emissivos por região, por último (sem tocar a ocupação das fases anteriores)
  // W5: testa contra a ocupação ANTES do piso (freePre). Antes usava `used`, que já tinha os pisos da fase B (a quadra toda):
  // quase nenhum letreiro/holograma/LED entrava (7 no mapa médio inteiro). Sem colisão: ficam sobre o piso, fora dos lotes.
  const clearPre = (r, pad) => inside(r) && !freePre.some(u => overlap({ x0: r.x0 - pad, x1: r.x1 + pad, z0: r.z0 - pad, z1: r.z1 + pad }, u));
  // (A2) W2-C: letreiros emissivos por região (sem luz real). Peça = entidade 'cy-fx-part' (fundida por mergeFx). Ocupa a área.
  const FX_N = globalThis.__cyNoFx ? 0 : ({ corp: 2, neon: 4, docks: 2, industrial: 1, favela: 2, ruins: 1 }[region] || 1);
  // paleta compartilhada de 6 cores (cada cor = um material = uma chamada de desenho no mapa todo); cada região usa a sua
  const fxCol = FX_SUB[region].map(i => FX_COLS[i]);
  const G = makeRng('fx-' + b.i + ',' + b.j); // W2-C: semente própria (o RNG R do mapa não muda)
  const mine = [];
  for (let t = 0, k = 0; t < 30 && k < FX_N; t++) {
    const w = G.range(1.8, 3.0), h = G.range(0.9, 1.6), turn = G.chance(0.5);
    const fw = turn ? 0.3 : w, fd = turn ? w : 0.3;
    const x = G.range(I.x0 + fw / 2, I.x1 - fw / 2), z = G.range(I.z0 + fd / 2, I.z1 - fd / 2);
    const r = { x0: x - fw / 2 - 0.5, x1: x + fw / 2 + 0.5, z0: z - fd / 2 - 0.5, z1: z + fd / 2 + 0.5 };
    if (!clearPre(r, 0) || mine.some(q => overlap(q, r))) continue;
    k++; nL++; mine.push(r); // (fica por último: não ocupa nada que as fases anteriores já usaram)
    const y = G.range(1.6, 2.6);
    ctx.ents.push(createEntity('prop', { name: 'Letreiro', primitive: 'cy-fx-part', params: { region, c: G.pick(fxCol), w: r3(w), h: r3(h) }, position: [r3(x), r3(y), r3(z)], rotation: [0, turn ? Math.PI / 2 : 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, surface: 'stone' }));
  }
  // V8 (Cyber 9, item 4): holograma plano (chance 0,5) e faixa de LED rente ao lote (chance 0,7). Vão como peças
  // 'cy-fx-part' com kind (1 holograma, 2 LED) no mesmo objeto de letreiros: nenhuma entidade nova. Sem luz real.
  if (!globalThis.__cyNoLed && I.x1 - I.x0 > 4 && I.z1 - I.z0 > 4) {
    if (G.chance(0.5)) {
      const w = G.range(1.6, 2.6), h = G.range(1.2, 2.0), turn = G.chance(0.5);
      const fw = turn ? 0.3 : w, fd = turn ? w : 0.3;
      const x = G.range(I.x0 + fw / 2, I.x1 - fw / 2), z = G.range(I.z0 + fd / 2, I.z1 - fd / 2);
      const r = { x0: x - fw / 2 - 0.5, x1: x + fw / 2 + 0.5, z0: z - fd / 2 - 0.5, z1: z + fd / 2 + 0.5 };
      if (clearPre(r, 0) && !mine.some(q => overlap(q, r))) {
        mine.push(r); nL++;
        ctx.ents.push(createEntity('prop', { name: 'Holograma', primitive: 'cy-fx-part', params: { region, c: G.pick(fxCol), w: r3(w), h: r3(h), kind: 1 }, position: [r3(x), r3(G.range(2.6, 3.6)), r3(z)], rotation: [0, turn ? Math.PI / 2 : 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, surface: 'stone' }));
      }
    }
    if (G.chance(0.7)) {
      const w = G.range(3, 5), turn = G.chance(0.5);
      const fw = turn ? 0.3 : w, fd = turn ? w : 0.3;
      const x = G.range(I.x0 + fw / 2, I.x1 - fw / 2), z = G.range(I.z0 + fd / 2, I.z1 - fd / 2);
      const r = { x0: x - fw / 2 - 0.5, x1: x + fw / 2 + 0.5, z0: z - fd / 2 - 0.5, z1: z + fd / 2 + 0.5 };
      if (clearPre(r, 0) && !mine.some(q => overlap(q, r))) {
        mine.push(r); nL++;
        ctx.ents.push(createEntity('prop', { name: 'Faixa de LED', primitive: 'cy-fx-part', params: { region, c: G.pick(fxCol), w: r3(w), h: 0.12, kind: 2 }, position: [r3(x), 0.3, r3(z)], rotation: [0, turn ? Math.PI / 2 : 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, surface: 'stone' }));
      }
    }
  }
  // W5 (cyber, periferia): docas, industrial, favela e ruínas ganham brilho temático barato (peças 'cy-fx-part' fundidas por mergeFx)
  let eg = 0;
  if (EDGE.has(region) && !globalThis.__cyNoEdgeGlow) {
    eg = edgeGlow(region, b, I, placed, freePre, floorY, ctx.o?.seed, H, (kind, x, y, z, w, h, rot, ci) => ctx.ents.push(createEntity('prop', { name: 'Brilho', primitive: 'cy-fx-part', params: { region, c: FX_COLS[ci], w, h, kind }, position: [x, y, z], rotation: [0, rot, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, surface: 'stone' })));
  }
  // brilhos da quadra (medida de QA): letreiros/holograma/LED + peças de lote que brilham + fachada de borda + neon do beco + brilho de periferia
  const glowBase = mine.length + (alley ? 1 : 0) + placed.reduce((a, q) => a + q.L.parts.filter(pt => GLOWY.has(pt[0])).length, 0);
  const rep = { region, lots: nL, floors: nF, parts: nP, alley: alley ? 1 : 0, cover: Math.round(lotCover(b) * 1000) / 1000, glow: glowBase + eg, edgeGlow: eg, box: [r3(b.x0), r3(b.z0), r3(b.x1), r3(b.z1)] };
  ctx.report?.push({ type: b.type || 'livre', region, dist: r3(b.dist), ...rep });
  return rep;
}

/**
 * W2-C: junta os letreiros emissivos ('cy-fx-part', um por peça) de cada região num só objeto 'pack:cy-blockfx'
 * (uma entidade por região, geometria fundida por cor). Sem luz real. Chamado em genCyberV6 (themeCity.js).
 */
export function mergeFx(ents) {
  const groups = new Map(), out = [];
  for (const e of ents) {
    if (!(e.kind === 'prop' && e.primitive === 'cy-fx-part')) { out.push(e); continue; }
    const k = 'all'; // uma entidade para o mapa todo: cada cor vira uma malha (6 no máximo)
    if (!groups.has(k)) groups.set(k, { cs: [], items: [] });
    const g = groups.get(k);
    let ci = g.cs.indexOf(e.params.c); if (ci < 0) { ci = g.cs.length; g.cs.push(e.params.c); }
    g.items.push(r3(e.position[0]), r3(e.position[1]), r3(e.position[2]), r3(e.params.w), r3(e.params.h), r3(e.rotation[1]), ci, e.params.kind | 0); // kind: 0 letreiro, 1 holograma, 2 LED
  }
  for (const [region, g] of groups) out.push(createEntity('prop', { name: 'Letreiros', primitive: 'pack:cy-blockfx', params: { items: g.items, cs: g.cs }, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, surface: 'stone' }));
  return out;
}

/**
 * W2-D: estações do metrô elevado, planejadas DEPOIS de todo o mapa (genCyberV6): não entram na ocupação de nenhuma fase,
 * então o resto do mapa fica igual (teste A/B: a ocupação extra mudava os carros e objetos sorteados depois).
 * Estação = plataforma de 4 m sobre a rua (mesma convenção de colisão da passarela), só em avenidas, com folga de
 * 1 m de objetos e paredes. Usa semente própria. Devolve as entidades cy-station (trem animado no cliente).
 */
export function stationsAfter(ents, segs, seedKey, max) {
  if (!max || globalThis.__cyNoStation) return [];
  const G = makeRng('station-post-' + seedKey);
  const S = 4.8, out = [], placed = [];
  const walls = ents.filter(e => e.kind === 'wall' && Array.isArray(e.a) && Array.isArray(e.b));
  const objs = ents.filter(e => Array.isArray(e.position) && (e.kind === 'token' || (e.kind === 'prop' && !/floor|puddle|cy-fx|cy-walkway|cy-station/.test(e.primitive || ''))));
  const roads = (segs || []).filter(s => s && !s.river && s.b - s.a > 40 && s.w >= 8);
  const hit = (box, pad) => {
    for (const w of walls) {
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.5));
      for (let i = 0; i <= n; i++) { const x = w.a[0] + dx * i / n, z = w.a[1] + dz * i / n; if (x > box.x0 - pad && x < box.x1 + pad && z > box.z0 - pad && z < box.z1 + pad) return true; }
    }
    for (const o of objs) { const p = o.position; if (p[0] > box.x0 - pad && p[0] < box.x1 + pad && p[2] > box.z0 - pad && p[2] < box.z1 + pad) return true; }
    return false;
  };
  const sorted = roads.slice().sort((p, q) => (q.b - q.a) - (p.b - p.a));
  for (let t = 0; t < 400 && out.length < max; t++) {
    const s = sorted[Math.floor(G.range(0, Math.min(sorted.length, 6)))] || sorted[0]; if (!s) break;
    const along = s.axis === 'x';
    const u = s.a + 14 + G.range(0, Math.max(1, (s.b - s.a) - 28));
    const D = s.w + 3, L = D + 2 * S;
    if (roads.some(q => q.axis !== s.axis && Math.abs(q.c - u) < q.w / 2 + 10 && q.a < s.c + 1 && q.b > s.c - 1)) continue;
    const box = along ? { x0: u - 2, x1: u + 2, z0: s.c - L / 2, z1: s.c + L / 2 } : { x0: s.c - L / 2, x1: s.c + L / 2, z0: u - 2, z1: u + 2 };
    if (placed.some(q => q.x0 < box.x1 + 10 && q.x1 > box.x0 - 10 && q.z0 < box.z1 + 10 && q.z1 > box.z0 - 10)) continue;
    if (hit(box, 1.0)) continue;
    placed.push(box);
    const x = along ? u : s.c, z = along ? s.c : u, rot = along ? 0 : Math.PI / 2;
    out.push(createEntity('prop', { name: 'Estação do metrô', primitive: 'pack:cy-station', params: { h: 5.4, D: r3(D) }, position: [r3(x), 0.065, r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1], collider: 'none', noCompanions: true }));
  }
  return out;
}
