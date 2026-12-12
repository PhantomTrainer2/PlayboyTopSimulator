// V8 (H1, 8.2.1) — layout 'psycho' do tipo de mapa 'horror': TERROR PSICOLÓGICO / CLAUSTROFÓBICO.
// O gerador antigo (build/horror.js: mansão, casa, caminho linear) continua EXATAMENTE como era: este arquivo re-registra o tipo 'horror'
// acrescentando o formato 'psycho' à lista e delega todo o resto ao genHorror original, sem tocar no gerador de números aleatórios
// (mesma semente = mesmo mapa nos formatos antigos; "Aleatório" continua sorteando só entre os 3 antigos).
//   - Hospital abandonado em DOIS andares retangulares sem vazio: corredores de 2,2 m livres e 3,5 m de pé-direito em L (ou U, com 2 curvas
//     cegas); enfermaria, posto de enfermagem, consultório, banheiro, depósito, sala de TV, sala de espelhos e sala do ritual;
//   - PORÃO ALAGADO (nível 0, ligado por escada reta): corredor em anel em volta de cisterna, casa de máquinas, necrotério e depósito;
//     UMA água escura e parada cobre tudo (os tokens andam dentro d'água); altar de velas numa ilha de pedra;
//   - o andar da enfermaria é o nível 1 (y = 3 m) e o porão fica ABAIXO do térreo de fato: o chão de fora é um anel de terra de 3 m de espessura (4 lajes
//     'Terreno do pátio' com topo em y = 3, cercado por grade de ferro) e a água do porão sobe a 0,9 m (cintura: vadeia sem nadar); o motor continua sem
//     nível negativo (`levels.js` corta em 0 e o plano do chão fica em y ≈ 0), por isso o "enterrado" é o anel e não um piso em y < 0;
//   - portas 'old' e 'metal' (olho mágico) — 1 a 3 delas FECHADAS com um monstro hostil atrás (≤ 2 m do meio da porta: o menu de batidas
//     do mestre oferece "bater" com ele) e uma nota oculta do mestre ao lado; nenhum disparo automático;
//   - escuridão quase total (#05070a), lâmpadas penduradas piscando, luar azul-gelo pelas frestas das tábuas, TVs com estática, espelhos,
//     poças escuras, azulejos rachados, papel de parede rasgado, arranhões, quadros tortos, cadeiras de rodas enferrujadas, macas tombadas.
// Sem THREE aqui (só dados): os modelos novos ficam em build/horrorProps2.js, que importa este arquivo.
import {
  registerMapType, MAP_TYPES, registerFootprints, Builder, Furnisher, makeRng, bySize, boundsOf, FLOOR_H, FOOT, r3, clamp, snapTo, sharedEdges,
} from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { genHorror } from './horror.js';
import { monsterSpawn, corpseToken } from '../horror/acts.js';

// ---------------------------------------------------------------- medidas
const C = 2.4;          // largura do corredor entre eixos de parede = 2,2 m livres (paredes de 0,2 m)
const WT = 0.2;         // espessura das paredes
const UH = 3.5;         // pé-direito do andar da enfermaria
const BH = FLOOR_H;     // 3,0 m: pé-direito do porão (o piso de cima fica em y = 3, onde Builder.door/window calculam `bottom`)
const SL = 4.2;         // comprimento do lance de escada
const SLAB0 = 0.02;     // topo do piso do porão
const UY = FLOOR_H;     // topo do piso do andar da enfermaria
const ROOF_Y = UY + UH; // base do telhado
const WATER_Y = 0.9;    // nível da água do porão (88 cm sobre o piso: na cintura; depth 0 → a profundidade vem do piso, ver water/world.js)
const RING = 10;        // largura do anel de terra em volta do prédio (o chão de fora sobe a y = UY: o porão fica enterrado)
const PI = Math.PI;

registerFootprints({
  'psy-tv': [0.7, 0.6, 0, 'TV de estática', 'box'],
  'psy-mirror': [1.0, 0.14, 1, 'Espelho', 'none'],
  'psy-frame': [0.7, 0.08, 0, 'Quadro torto', 'none'],
  'psy-scratches': [0.9, 0.05, 0, 'Arranhões na parede', 'none'],
  'psy-peel': [1.6, 0.05, 0, 'Papel de parede rasgado', 'none'],
  'psy-crack': [2, 2, 0, 'Azulejos rachados', 'none'],
  'psy-puddle': [1.4, 1.4, 0, 'Poça escura', 'none'],
  'psy-boarded': [1.3, 0.14, 1, 'Janela tapada com tábuas', 'none'],
  'psy-bulb': [0.3, 0.3, 0, 'Lâmpada pendurada', 'none'],
  'psy-wheelchair': [0.7, 0.9, 0, 'Cadeira de rodas enferrujada', 'box'],
  'psy-stretcher': [0.7, 1.9, 0, 'Maca tombada', 'box'],
});

const LABEL = {
  ward: 'Enfermaria', nurse: 'Posto de enfermagem', exam: 'Consultório', bath: 'Banheiro', storage: 'Depósito', tv: 'Sala de TV', mirror: 'Sala de espelhos',
  ritual: 'Sala dos fundos (ritual)', closet: 'Rouparia', corr: 'Corredor', stairs: 'Escadaria', cistern: 'Cisterna alagada', boiler: 'Casa de máquinas', morgue: 'Necrotério',
};

// ---------------------------------------------------------------- geometria 2D
const cxOf = r => (r.x0 + r.x1) / 2, czOf = r => (r.z0 + r.z1) / 2;
const areaOf = r => (r.x1 - r.x0) * (r.z1 - r.z0);
const eq = (a, b) => Math.abs(a - b) < 0.01;
const keyOf = (i, j) => (i < j ? `${i}-${j}` : `${j}-${i}`);
/** Lado (do Furnisher) do cômodo r em que a aresta e está. */
const sideOfEdge = (r, e) => (e.axis === 'x' ? (eq(e.c, r.x0) ? 'left' : 'right') : (eq(e.c, r.z0) ? 'back' : 'front'));
/** Normal (para dentro do cômodo r) da parede `axis`/`c`. */
const inward = (r, axis, c) => (axis === 'x' ? [cxOf(r) > c ? 1 : -1, 0] : [0, czOf(r) > c ? 1 : -1]);

/** Retângulo dividido em nx × nz células (cortes com pequena variação, em múltiplos de 0,25 m). */
function gridCells(reg, nx, nz, R) {
  const w = reg.x1 - reg.x0, d = reg.z1 - reg.z0;
  const xs = [reg.x0], zs = [reg.z0];
  for (let i = 1; i < nx; i++) xs.push(snapTo(reg.x0 + (w * i) / nx + R.range(-0.1, 0.1) * (w / nx), 0.25));
  xs.push(reg.x1);
  for (let j = 1; j < nz; j++) zs.push(snapTo(reg.z0 + (d * j) / nz + R.range(-0.1, 0.1) * (d / nz), 0.25));
  zs.push(reg.z1);
  const out = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) out.push({ x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1] });
  return out;
}

/** Intervalos [lo,hi] menos [a,b]. */
function subtract(pieces, [a, b]) {
  const out = [];
  for (const [lo, hi] of pieces) {
    if (b <= lo || a >= hi) { out.push([lo, hi]); continue; }
    if (a - lo > 0.01) out.push([lo, a]);
    if (hi - b > 0.01) out.push([b, hi]);
  }
  return out;
}

// ---------------------------------------------------------------- planta
/**
 * Planta dos dois andares (mesmo retângulo W × D, sem vazios):
 *  - andar de cima: [rouparia][vão da escada][corredor norte] e corredor leste em L (U com o corredor sul), células de cômodos no resto;
 *  - porão: anel de corredor (oeste, sul, leste, norte) em volta das salas; patamar da escada sob a rouparia, lance sob o vão.
 * Tudo é montado num quadro canônico e espelhado em X e/ou Z (4 variações) antes de virar retângulos finais.
 */
function planLayout(o, R) {
  const W = bySize(o, [18, 24, 30]), D = bySize(o, [14, 18, 22]);
  const wantU = R.chance(0.5);
  const shape = o.size === 'small' ? 'L' : o.size === 'large' ? 'U' : (wantU ? 'U' : 'L');
  const mx = R.chance(0.5), mz = R.chance(0.5);
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const fl = r => ({
    ...r,
    x0: mx ? -r.x1 : r.x0, x1: mx ? -r.x0 : r.x1, z0: mz ? -r.z1 : r.z0, z1: mz ? -r.z0 : r.z1,
  });
  const mk = (list, name, ax0, ax1, az0, az1, kind, type, extra = {}) => { list.push(fl({ name, x0: ax0, x1: ax1, z0: az0, z1: az1, kind, type, ...extra })); return list.length - 1; };

  // ---- andar de cima (nível 1)
  const U = [], uOpen = [];
  const RC = mk(U, 'RC', x0, x0 + C, z0, z0 + C, 'room', 'closet');
  const HOLE = mk(U, 'HOLE', x0 + C, x0 + C + SL, z0, z0 + C, 'stairs', 'stairs', { noFloor: true, noDoor: true });
  const CH = mk(U, 'CH', x0 + C + SL, x1, z0, z0 + C, 'corr', 'corr');
  const CV = mk(U, 'CV', x1 - C, x1, z0 + C, z1, 'corr', 'corr');
  const CB = shape === 'U' ? mk(U, 'CB', x0, x1 - C, z1 - C, z1, 'corr', 'corr') : -1;
  uOpen.push([HOLE, CH], [CH, CV]);
  if (CB >= 0) uOpen.push([CV, CB]);
  const upReg = { x0, x1: x1 - C, z0: z0 + C, z1: shape === 'U' ? z1 - C : z1 };
  const nxU = clamp(Math.floor((upReg.x1 - upReg.x0) / 4.4), 1, bySize(o, [3, 3, 4])), nzU = clamp(Math.floor((upReg.z1 - upReg.z0) / 4.4), 1, bySize(o, [2, 2, 3]));
  const upCells = gridCells(upReg, nxU, nzU, R);
  const upIdx = upCells.map((c, k) => mk(U, 'cell' + k, c.x0, c.x1, c.z0, c.z1, 'room', 'room'));

  // ---- porão (nível 0)
  const B = [], bOpen = [];
  const BL = mk(B, 'BL', x0, x0 + C, z0, z0 + C, 'corr', 'landing');
  const SB = mk(B, 'SB', x0 + C, x0 + C + SL, z0, z0 + C, 'stairs', 'stairs', { noDoor: true });
  const NS = mk(B, 'NS', x0 + C + SL, x1, z0, z0 + C, 'corr', 'corr');
  const CBv = mk(B, 'CBv', x0, x0 + C, z0 + C, z1, 'corr', 'corr');
  const CBh = mk(B, 'CBh', x0 + C, x1, z1 - C, z1, 'corr', 'corr');
  const CBe = mk(B, 'CBe', x1 - C, x1, z0 + C, z1 - C, 'corr', 'corr');
  bOpen.push([BL, SB], [BL, CBv], [CBv, CBh], [CBh, CBe], [CBe, NS]);
  const bReg = { x0: x0 + C, x1: x1 - C, z0: z0 + C, z1: z1 - C };
  const nxB = clamp(Math.floor((bReg.x1 - bReg.x0) / 6), 1, bySize(o, [2, 3, 3])), nzB = clamp(Math.floor((bReg.z1 - bReg.z0) / 4.4), 1, bySize(o, [2, 2, 3]));
  const bCells = gridCells(bReg, nxB, nzB, R);
  const bIdx = bCells.map((c, k) => mk(B, 'bcell' + k, c.x0, c.x1, c.z0, c.z1, 'room', 'room'));

  return { W, D, shape, mx, mz, U, uOpen, RC, HOLE, CH, upIdx, B, bOpen, BL, SB, bIdx };
}

/**
 * Liga os retângulos: aberturas (sem parede) entre os pares `open`, uma porta por cômodo até o corredor (preferindo o corredor) e
 * algumas portas extras entre cômodos vizinhos. → { edges (todas as fronteiras), open (set de chaves), doors }
 */
function linkRects(rects, openPairs, root, R, { loops = 2, dw = 0.95 } = {}) {
  const edges = sharedEdges(rects, 0.05);
  const open = new Set(openPairs.map(([a, b]) => keyOf(a, b)));
  const par = rects.map((_, i) => i);
  const find = i => (par[i] === i ? i : (par[i] = find(par[i])));
  for (const [a, b] of openPairs) par[find(a)] = find(b);
  const comp = new Set([find(root)]);
  const usable = e => !open.has(keyOf(e.i, e.j)) && !rects[e.i].noDoor && !rects[e.j].noDoor && e.hi - e.lo >= dw + 0.5;
  const cand = edges.filter(usable);
  const doors = [];
  const put = (e, from, to) => {
    const w = dw;
    const lo = e.lo + 0.4 + w / 2, hi = e.hi - 0.4 - w / 2;
    let t = (e.lo + e.hi) / 2;
    if (hi > lo) t = clamp(snapTo(R.range(lo, hi), 0.05), lo, hi);
    doors.push({ e, from, to, c: e.c, axis: e.axis, t0: r3(t - w / 2), t1: r3(t + w / 2), t: r3(t), w });
  };
  for (let guard = 0; guard < 80 && rects.some((_, i) => !comp.has(find(i))); guard++) {
    let best = null, bs = -Infinity;
    for (const e of cand) {
      const inI = comp.has(find(e.i)), inJ = comp.has(find(e.j));
      if (inI === inJ) continue;
      const from = inI ? e.i : e.j, to = inI ? e.j : e.i;
      const s = (rects[from].kind === 'corr' ? 3 : 0) + Math.min(4, e.hi - e.lo) * 0.25 + R.next() * 0.8;
      if (s > bs) { bs = s; best = { e, from, to }; }
    }
    if (!best) break;
    put(best.e, best.from, best.to);
    comp.add(find(best.to));
  }
  // portas extras entre dois cômodos (rodeios): poucas
  const have = new Set(doors.map(d => keyOf(d.e.i, d.e.j)));
  let extra = 0;
  for (const e of R.shuffle(cand)) {
    if (extra >= loops) break;
    if (have.has(keyOf(e.i, e.j)) || rects[e.i].kind !== 'room' || rects[e.j].kind !== 'room') continue;
    if (!R.chance(0.5)) continue;
    put(e, e.i, e.j); have.add(keyOf(e.i, e.j)); extra++;
  }
  return { edges, open, doors, unreachable: rects.map((_, i) => i).filter(i => !comp.has(find(i))) };
}

/** Peças de parede: fronteiras fechadas entre retângulos + trechos externos (descontando as aberturas). */
function wallPieces(rects, link) {
  const out = [];
  for (const e of link.edges) if (!link.open.has(keyOf(e.i, e.j))) out.push({ axis: e.axis, c: e.c, lo: e.lo, hi: e.hi, i: e.i, j: e.j });
  rects.forEach((r, i) => {
    for (const [axis, c, lo, hi] of [['x', r.x0, r.z0, r.z1], ['x', r.x1, r.z0, r.z1], ['z', r.z0, r.x0, r.x1], ['z', r.z1, r.x0, r.x1]]) {
      let pieces = [[lo, hi]];
      for (const e of link.edges) {
        if ((e.i !== i && e.j !== i) || e.axis !== axis || !eq(e.c, c)) continue;
        pieces = subtract(pieces, [e.lo, e.hi]);
      }
      for (const [a, b] of pieces) if (b - a > 0.05) out.push({ axis, c, lo: a, hi: b, i, j: -1 });
    }
  });
  return out;
}

// ---------------------------------------------------------------- o gerador
const NOTES = [
  ['Prontuário 7', 'O paciente do leito 3 não responde. Repete só uma frase: "o espelho respira quando eu fecho os olhos". A enfermeira da noite pediu transferência.'],
  ['Ordem da direção', 'Manter o porão trancado. A água não baixa desde o inverno e a bomba parou de funcionar. Ninguém desce depois das três da manhã, nem para buscar o gerador.'],
  ['Bilhete rabiscado', 'As TVs da sala de recreação ligam sozinhas. A estática tem voz baixa quando todo mundo dorme. Não olhe para a tela por mais de um minuto.'],
  ['Folha de plantão', 'Porta da rouparia: aberta. Porta do corredor leste: aberta. Porta do fundo: NÃO ABRA DE NOVO. Quem bate do outro lado não é paciente.'],
  ['Página arrancada', 'Contei os passos da escada: quinze. De volta, são dezesseis. Eu não estou sozinho no porão.'],
];

function genPsycho(o, R) {
  const P = planLayout(o, R);
  const { W, D } = P;
  const groupId = uid('psico-');
  const B = new Builder({ groupId, theme: 'horror' });
  const furnish = o.furnish !== false, lightsOn = o.lights !== false;
  const U = P.U, Bs = P.B;
  // V8: NÃO guardar B.ents num alias — Builder.remove() (reparo de passagem do Furnisher) troca o array por um filtrado

  // ---- ligações e paredes de cada andar
  const rootU = U.findIndex(r => r.name === 'CH'), rootB = Bs.findIndex(r => r.name === 'BL');
  const LU = linkRects(U, P.uOpen, rootU, R, { loops: bySize(o, [1, 2, 3]) });
  const LB = linkRects(Bs, P.bOpen, rootB, R, { loops: bySize(o, [0, 1, 2]), dw: 1.0 });
  const PU = wallPieces(U, LU), PB = wallPieces(Bs, LB);

  // ---- papéis dos cômodos
  const byArea = idx => idx.slice().sort((a, b) => areaOf(U[b]) - areaOf(U[a]));
  const upRooms = byArea(P.upIdx);
  const upRoles = ['ward', 'tv', 'mirror'];
  const optional = R.shuffle(['nurse', 'ritual', 'exam', 'bath', 'storage', 'exam', 'storage', 'bath', 'nurse', 'ritual', 'storage', 'exam']);
  upRooms.forEach((ri, k) => { U[ri].type = upRoles[k] || optional[k - upRoles.length] || 'storage'; });
  const bRooms = P.bIdx.slice().sort((a, b) => areaOf(Bs[b]) - areaOf(Bs[a]));
  const bRoles = ['cistern', ...R.shuffle(['boiler', 'morgue', 'storage', 'boiler', 'storage', 'morgue', 'storage', 'boiler'])];
  bRooms.forEach((ri, k) => { Bs[ri].type = bRoles[k] || 'storage'; });
  U.forEach(r => { r.label = LABEL[r.type] || r.type; r.L = 1; r.y = UY; r.h = UH; });
  Bs.forEach(r => { r.label = LABEL[r.type] || r.type; r.L = 0; r.y = SLAB0; r.h = BH; });
  Bs.forEach(r => { if (r.type === 'landing') r.label = 'Patamar do porão'; });

  // ---- portas marcadas (monstro atrás; só o mestre sabe): porta de corredor → cômodo com espaço para o monstro
  const markedWanted = bySize(o, [1, 2, 3]);
  const marked = [];
  const cands = [];
  [[U, LU], [Bs, LB]].forEach(([rs, L]) => L.doors.forEach(d => {
    const a = rs[d.from], b = rs[d.to];
    const room = a.kind === 'room' ? a : b.kind === 'room' ? b : null, corr = a.kind === 'corr' ? a : b.kind === 'corr' ? b : null;
    if (!room || !corr || room.type === 'ward' || room.type === 'closet') return;
    const n = inward(room, d.axis, d.c);
    const mxp = d.axis === 'x' ? d.c + n[0] * 1.3 : d.t, mzp = d.axis === 'x' ? d.t : d.c + n[1] * 1.3;
    if (mxp < room.x0 + 0.7 || mxp > room.x1 - 0.7 || mzp < room.z0 + 0.7 || mzp > room.z1 - 0.7) return;
    cands.push({ d, rs, room, corr, n, x: mxp, z: mzp, L: rs === U ? 1 : 0 });
  }));
  const pickedRooms = new Set();
  for (const c of R.shuffle(cands)) {
    if (marked.length >= markedWanted) break;
    if (pickedRooms.has(c.room)) continue;
    pickedRooms.add(c.room); marked.push(c); c.d.marked = true;
  }

  // ---------------------------------------------------------------- pisos
  const floorMat = {
    ward: ['tiles', '#7f8886'], nurse: ['tiles', '#858c88'], exam: ['tiles', '#7d8a88'], bath: ['tiles', '#8c9692'], storage: ['planks', '#6a6258'], tv: ['carpet', '#4a4f58'],
    mirror: ['parquet', '#5c5249'], ritual: ['planks', '#4c443c'], closet: ['planks', '#625a50'], corr: ['tiles', '#767d79'], stairs: ['concrete', '#6a6a68'],
    cistern: ['concrete', '#55595a'], boiler: ['concrete', '#5e5f5c'], morgue: ['tiles', '#6f7a78'], landing: ['concrete', '#5a5e5e'],
  };
  const slab = (r, L) => {
    if (r.noFloor && L === 1) return;
    const [mat, col] = floorMat[r.type] || ['concrete', '#666'];
    B.prop('floor', cxOf(r), L === 1 ? UY : SLAB0, czOf(r), 0, { name: 'Piso', collider: 'none', level: L, surface: FOOT[mat] || 'stone', params: { w: r3(r.x1 - r.x0), d: r3(r.z1 - r.z0), thickness: L === 1 ? 0.2 : 0.1, material: mat, color: col } });
  };
  U.forEach(r => slab(r, 1));
  Bs.forEach(r => slab(r, 0));

  // ---------------------------------------------------------------- paredes
  const wallCol = { room: ['#8a8b72', '#7d8571', '#8e8676', '#76806f'], corr: ['#7c8a80', '#6f7d75', '#85897d'], base: ['#5d605d', '#666861', '#585c59'] };
  // V8: parede do porão no FIM do lance (SB ↔ corredor): terminava em y = FLOOR_H, igual ao topo do degrau final → o token que sobe andando
  // (pé em 2,80 no penúltimo degrau) batia nela e não chegava ao andar; 0,25 m mais baixa (o piso do andar de cima, 0,2 m, cobre o resto)
  const sbR = Bs[P.SB], sEnd = (Math.sign(cxOf(sbR) - cxOf(Bs[P.BL])) || 1) > 0 ? sbR.x1 : sbR.x0;
  const mkWalls = (pieces, rs, L) => {
    for (const p of pieces) {
      const stairEnd = L === 0 && p.axis === 'x' && eq(p.c, sEnd) && (p.i === P.SB || p.j === P.SB);
      const A = rs[p.i], Bq = p.j >= 0 ? rs[p.j] : null;
      const roomish = A.kind === 'room' || Bq?.kind === 'room';
      const mat = L === 0 ? (roomish ? 'brick' : 'concrete') : roomish ? 'wallpaper' : 'plaster';
      const pal = L === 0 ? wallCol.base : roomish ? wallCol.room : wallCol.corr;
      const a = p.axis === 'x' ? [p.c, p.lo] : [p.lo, p.c], b = p.axis === 'x' ? [p.c, p.hi] : [p.hi, p.c];
      B.wall(a, b, { bottom: L === 1 ? UY : 0, height: L === 1 ? UH : stairEnd ? BH - 0.25 : BH, thickness: WT, material: mat, color: R.pick(pal), level: L, name: Bq ? 'Parede' : 'Parede externa' });
    }
  };
  mkWalls(PU, U, 1); mkWalls(PB, Bs, 0);

  // ---------------------------------------------------------------- portas
  const doorOut = [];
  const mkDoors = (L, rs, link) => {
    for (const d of link.doors) {
      const a = d.axis === 'x' ? [d.c, d.t0] : [d.t0, d.c], b = d.axis === 'x' ? [d.c, d.t1] : [d.t1, d.c];
      const dtype = L === 0 ? 'metal' : R.chance(0.2) ? 'metal' : 'old';
      let state = 'closed', ajar = 0;
      // V8 (P11): 25% abertas, 5% destruídas, 30% ENTREABERTAS (state 'closed' + `ajar`: a folha fica a ~20°, a colisão é a folha) — mesmo nº de chamadas ao RNG
      if (!d.marked) { const k = R.next(); if (k < 0.25) state = 'open'; else if (k < 0.3) state = 'destroyed'; else if (k < 0.6) ajar = r3(0.18 + (k - 0.3) * 0.4); }
      // a enfermaria (início do jogo, "a porta está entreaberta"): toda porta não marcada que toca nela fica entreaberta
      if (!d.marked && (rs[d.from].type === 'ward' || rs[d.to].type === 'ward')) { state = 'closed'; ajar = 0.25; }
      const ent = B.door(a, b, { level: L, height: 2.2, swing: R.chance(0.5) ? 1 : -1, name: 'Porta', doorType: dtype, state });
      if (ajar > 0) ent.ajar = ajar;
      delete ent.color;
      d.ent = ent;
      doorOut.push({ L, d, ent });
    }
  };
  mkDoors(1, U, LU); mkDoors(0, Bs, LB);

  // ---------------------------------------------------------------- escada reta do porão ao andar da enfermaria
  const BL = Bs[P.BL], SB = Bs[P.SB];
  const dir = Math.sign(cxOf(SB) - cxOf(BL)) || 1;
  const sx = dir > 0 ? SB.x0 : SB.x1, sz = czOf(SB), syaw = dir > 0 ? PI / 2 : -PI / 2;
  const sh = r3(FLOOR_H - SLAB0);
  B.prop('stairs', sx, SLAB0, sz, syaw, {
    name: 'Escada do porão', collider: 'box', level: 0, surface: 'stone',
    params: { w: 1.9, length: SL, height: sh, steps: 15, material: 'concrete', rail: true },
    extra: { stairs: { fromLevel: 0, toLevel: 1, bottom: [r3(sx - dir * 0.55), SLAB0, r3(sz)], top: [r3(sx + dir * (SL + 0.55)), FLOOR_H, r3(sz)] } },
  });

  // ---------------------------------------------------------------- telhado e água do porão
  const fp = { minX: r3(-W / 2 - 0.1), maxX: r3(W / 2 + 0.1), minZ: r3(-D / 2 - 0.1), maxZ: r3(D / 2 + 0.1), bottom: 0, top: r3(ROOF_Y + 0.75) };
  B.prop('roof', 0, ROOF_Y, 0, 0, {
    name: 'Telhado', collider: 'none', level: 2, surface: 'stone',
    params: { w: r3(W + WT), d: r3(D + WT), height: 0.75, style: 'flat', material: 'concrete', gableMaterial: 'concrete', overhang: 0.1 },
    extra: { roof: true, roofHidden: false, footprint: fp },
  });
  // V8 (P11): o chão de fora sobe a y = UY (3 m): anel de 4 lajes de terra com 3 m de espessura encostadas nas paredes externas → o porão (y 0..3) fica
  // realmente abaixo do térreo e o andar da enfermaria vira o térreo. Topo em y = UY (buildFloor: o topo da laje é a posição y e a espessura vai para baixo).
  {
    const hx = r3(W / 2 + 0.1), hz = r3(D / 2 + 0.1);
    const dirt = (x, z, w, d) => B.prop('floor', x, UY, z, 0, { name: 'Terreno do pátio', collider: 'none', level: 1, surface: 'dirt', params: { w: r3(w), d: r3(d), thickness: UY, material: 'dirt', color: '#2a2a24' }, extra: { outdoor: true } });
    dirt(0, -(hz + RING / 2), 2 * hx + 2 * RING, RING);
    dirt(0, hz + RING / 2, 2 * hx + 2 * RING, RING);
    dirt(-(hx + RING / 2), 0, RING, 2 * hz);
    dirt(hx + RING / 2, 0, RING, 2 * hz);
    // grade de ferro na borda de fora (o degrau de 3 m do anel não é para ser atravessado)
    const ex = hx + RING - 0.3, ez = hz + RING - 0.3;
    const fenceLine = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 6));
      const rot = Math.abs(x1 - x0) > Math.abs(z1 - z0) ? 0 : PI / 2;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        B.prop('fence', x0 + (x1 - x0) * t, UY, z0 + (z1 - z0) * t, rot, { name: 'Grade do pátio', level: 1, surface: 'metal', params: { length: r3(len / n), height: 1.6, style: 'iron' }, extra: { lodKeep: true } });
      }
    };
    fenceLine(-ex, -ez, ex, -ez); fenceLine(ex, -ez, ex, ez); fenceLine(ex, ez, -ex, ez); fenceLine(-ex, ez, -ex, -ez);
  }
  B.push(createEntity('water', {
    name: 'Água parada do porão', groupId, level: 0, position: [0, WATER_Y, 0], rotation: [0, 0, 0], size: [r3(W - 0.3), r3(D - 0.3)], depth: 0,
    waterKind: 'swamp', shallowColor: '#0d1a1c', deepColor: '#030708', floorColor: '#111715', clarity: 0.15, waveHeight: 0.006, waveSpeed: 0.12,
    foam: false, opacity: 0.86, flowSpeed: 0,
  }));

  // ---------------------------------------------------------------- utilitários de decoração
  const labelOf = id => id;
  void labelOf;
  const wallPoint = (r, p, t, off) => {                  // ponto na face de dentro de r da parede p, a `off` m
    const n = inward(r, p.axis, p.c);
    return { x: p.axis === 'x' ? p.c + n[0] * off : t, z: p.axis === 'x' ? t : p.c + n[1] * off, rot: Math.atan2(n[0], n[1]), n };
  };
  const doorsOn = (L, p) => (L === 1 ? LU : LB).doors.filter(d => d.axis === p.axis && eq(d.c, p.c));
  const nearDoor = (L, p, t, m = 0.9) => doorsOn(L, p).some(d => t > d.t0 - m && t < d.t1 + m);
  const deco = (id, x, y, z, rot, L, params = {}, name = null, extra = {}) => B.prop('pack:' + id, x, y, z, rot, { name: name || id, collider: 'none', level: L, params, ...extra });
  const NAME = { 'psy-tv': 'TV de estática', 'psy-mirror': 'Espelho', 'psy-frame': 'Quadro torto', 'psy-scratches': 'Arranhões na parede', 'psy-peel': 'Papel de parede rasgado', 'psy-crack': 'Azulejos rachados', 'psy-puddle': 'Poça escura', 'psy-boarded': 'Janela tapada com tábuas', 'psy-bulb': 'Lâmpada pendurada' };
  const nm = id => NAME[id] || id;
  const rects = { 1: U, 0: Bs }, pieces = { 1: PU, 0: PB }, links = { 1: LU, 0: LB };

  // ---------------------------------------------------------------- luzes: lâmpadas penduradas com falha errática
  const ceilY = L => (L === 1 ? ROOF_Y : FLOOR_H - 0.2);
  const bulb = (L, x, z, I = 3.6) => {
    const drop = L === 1 ? 1.0 : 0.5, cy = ceilY(L);
    deco('psy-bulb', x, cy, z, 0, L, { drop }, nm('psy-bulb'));
    const k = R.next();
    B.light(x, cy - drop - 0.05, z, {
      kelvin: R.pick([2100, 2300, 2500]), intensity: r3(I * R.range(0.85, 1.15)), distance: 9, animation: k < 0.68 ? 'flicker' : k < 0.9 ? 'strobe' : 'none',
      animSpeed: r3(R.range(0.6, 2)), animStrength: r3(R.range(0.5, 0.85)), level: L, name: 'Lâmpada pendurada',
    });
  };

  // ---------------------------------------------------------------- por cômodo / corredor
  const info = { rooms: [], monsters: [], tvs: 0, mirrors: 0, windows: 0, notes: 0 };
  let island = null;   // centro da ilha de pedra da cisterna (se coube): lugar seco para o corpo do porão
  const monsterBoxes = new Map();
  for (const m of marked) { (monsterBoxes.get(m.room) || monsterBoxes.set(m.room, []).get(m.room)).push({ x0: m.x - 0.55, x1: m.x + 0.55, z0: m.z - 0.55, z1: m.z + 0.55 }); }

  const flashItems = () => [
    { id: uid('it'), kind: 'flashlight', name: 'Lanterna velha', icon: '🔦', qty: 1, weight: 0.6, data: { battery: 0.6, durability: 3, color: '#ffd9a0', range: 10, life: 40 } }, // = items/catalog.js 'flashlight-old' com mais bateria
    { id: uid('it'), kind: 'battery', name: 'Pilhas', icon: '🔋', qty: 2, weight: 0.1 },
  ];

  const furnishRoom = (L, r, idx) => {
    const link = links[L];
    const openings = [];
    const doorList = link.doors.filter(d => d.from === idx || d.to === idx);
    for (const d of doorList) openings.push({ side: sideOfEdge(r, d), t0: d.t0, t1: d.t1, door: d, depth: 1.1 });
    for (const e of link.edges) {
      if (!link.open.has(keyOf(e.i, e.j)) || (e.i !== idx && e.j !== idx)) continue;
      openings.push({ side: sideOfEdge(r, e), t0: e.lo, t1: e.hi, depth: 0.9 });
    }
    const ins = 0.12;
    const room = { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y: r.y, level: L, insets: { back: ins, front: ins, left: ins, right: ins }, openings, windows: [], circuit: null, type: r.type };
    const F = new Furnisher(B, room, makeRng(`${o.seed}-psy-${L}-${r.x0}-${r.z0}`));
    for (const bx of monsterBoxes.get(r) || []) F.placed.push(bx);
    const many = (ids, max = 99) => { let n = 0; for (const id of ids) { if (n >= max) break; if (F.wallItem(id)) n++; } return n; };
    const cx = cxOf(r), cz = czOf(r), w = r.x1 - r.x0, d = r.z1 - r.z0, y = r.y;
    const t = r.type;
    if (furnish) {
      if (t === 'ward') {
        many(['hospital-bed', 'hospital-bed', 'hospital-bed', 'hospital-bed'], areaOf(r) > 40 ? 4 : 3);
        F.wallItem('nightstand', { items: flashItems() });
        many(['privacy-curtain', 'medical-cabinet', 'iv-stand', 'iv-stand', 'heart-monitor', 'psy-wheelchair', 'psy-wheelchair']);
        F.centerItem('psy-stretcher', { params: { over: true } });
      } else if (t === 'nurse') {
        many(['desk-office', 'filing-cabinet', 'filing-cabinet', 'medical-cabinet', 'trash-can', 'psy-wheelchair']);
      } else if (t === 'exam') {
        F.centerItem('operating-table');
        many(['medical-cabinet', 'xray-viewer', 'surgical-lamp', 'iv-stand', 'trash-can']);
      } else if (t === 'bath') {
        many(['toilet', 'toilet', 'sink-bathroom', 'sink-bathroom', 'bathtub'], 5);
      } else if (t === 'storage') {
        many(['crate-wood', 'crate-wood', 'broken-furniture', 'filing-cabinet', 'psy-wheelchair', 'psy-stretcher', 'debris']);
      } else if (t === 'closet') {
        many(['dresser', 'psy-wheelchair', 'trash-can']);
      } else if (t === 'tv') {
        const tvs = [];
        for (let k = 0; k < 2; k++) { const s = F.wallItem('psy-tv'); if (s) tvs.push(s); }
        const c = F.centerItem('psy-tv', { y: 0 });
        if (c) tvs.push(c);
        many(['waiting-chairs', 'waiting-chairs', 'trash-can']);
        for (const s of tvs) {
          info.tvs++;
          B.light(s.x + Math.sin(s.rot) * 0.55, y + 1.1, s.z + Math.cos(s.rot) * 0.55, { color: '#6fa6ff', intensity: 1.5, distance: 5.5, animation: 'strobe', animSpeed: 1.6, animStrength: 0.45, level: L, name: 'Luz da TV' });
        }
      } else if (t === 'mirror') {
        // espelhos em todas as paredes (fora das portas)
        const sides = [['back', r.z0 + 0.15, 'x'], ['front', r.z1 - 0.15, 'x'], ['left', r.x0 + 0.15, 'z'], ['right', r.x1 - 0.15, 'z']];
        for (const [side, off, ax] of sides) {
          const len = ax === 'x' ? w : d, lo = (ax === 'x' ? r.x0 : r.z0) + 0.9, hi = (ax === 'x' ? r.x1 : r.z1) - 0.9;
          const n = Math.max(1, Math.min(3, Math.floor((hi - lo) / 1.7)));
          const rot = { back: 0, front: PI, left: PI / 2, right: -PI / 2 }[side];
          for (let k = 0; k < n; k++) {
            const tt = lo + ((k + 0.5) * (hi - lo)) / n;
            if (openings.some(op => op.side === side && tt > op.t0 - 0.75 && tt < op.t1 + 0.75)) continue;
            const x = ax === 'x' ? tt : off, z = ax === 'x' ? off : tt;
            const mir = deco('psy-mirror', x, y + 0.2, z, rot + R.range(-0.04, 0.04), L, { v: R.int(0, 2), w: 0.95, h: 1.9, refl: 1 }, nm('psy-mirror'));
            void mir; info.mirrors++;
          }
          void len;
        }
        // V8 (P11): UMA sonda de reflexo por sala de espelhos (cubemap estático capturado no carregamento, na altura dos olhos: a captura sobe a câmera 1 m);
        // os espelhos (`refl`) recebem o cubemap da sonda mais próxima e o SSR do ultra soma o reflexo dinâmico
        B.push(createEntity('probe', { name: 'Sonda do espelho', groupId, level: L, position: [r3(cx), r3(y + 0.6), r3(cz)], radius: r3(Math.hypot(w, d) / 2 + 0.5) }));
        F.centerItem('chair-wood');
      } else if (t === 'ritual') {
        const c = F.centerItem('ritual-circle');
        const px = c ? c.x : cx, pz = c ? c.z : cz;
        for (const [dx, dz] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) B.item('candles-ritual', px + dx, y, pz + dz, R.range(0, 6.28), { level: L, collider: 'none' });
        B.light(px, y + 0.5, pz, { kelvin: 1800, intensity: 4, distance: 7, animation: 'flicker', animStrength: 0.55, level: L, name: 'Velas do ritual' });
        many(['occult-symbol']);
      } else if (t === 'cistern') {
        // ilha de pedra (acima da água) com o círculo de velas; colunas ao redor
        const isl = Math.min(3, Math.min(w, d) - 1.9);
        if (isl >= 2.2) {
          island = { x: cx, z: cz };
          B.prop('floor', cx, WATER_Y + 0.1, cz, 0, { name: 'Ilha de pedra', collider: 'none', level: 0, surface: 'stone', params: { w: r3(isl), d: r3(isl), thickness: r3(WATER_Y + 0.1 - SLAB0), material: 'stone', color: '#5b5f5e' } }); // topo 0,1 m acima da água (y 1,0), apoiada no piso
          F.placed.push({ x0: cx - isl / 2 - 0.15, x1: cx + isl / 2 + 0.15, z0: cz - isl / 2 - 0.15, z1: cz + isl / 2 + 0.15 });
          B.item('ritual-circle', cx, WATER_Y + 0.11, cz, 0, { level: 0, collider: 'none', scale: [Math.min(1, isl / 3), 1, Math.min(1, isl / 3)] });
          for (const [dx, dz] of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) B.item('candles-ritual', cx + dx, WATER_Y + 0.11, cz + dz, R.range(0, 6.28), { level: 0, collider: 'none' });
          B.light(cx, WATER_Y + 0.7, cz, { kelvin: 1800, intensity: 4.2, distance: 7, animation: 'flicker', animStrength: 0.6, level: 0, name: 'Velas da ilha' });
        }
        for (let k = 0; k < 4; k++) F.wallItem('pillar-stone');
        many(['barrel-wine', 'crate-wood']);
      } else if (t === 'boiler') {
        many(['generator', 'barrel-wine', 'barrel-wine', 'crate-wood', 'debris']);
      } else if (t === 'morgue') {
        F.centerItem('operating-table');
        many(['hosp-morgue-wall', 'hosp-morgue-wall', 'trash-can', 'body-bag']);
      }
      F.ensurePassable(openings.map(op => F.doorPoint(op, op.depth ? Math.min(0.5, op.depth - 0.4) : 0.5)));
    }
    // luz principal do cômodo (algumas salas ficam sem lâmpada: o breu faz parte)
    if (lightsOn && !(r.type === 'closet' && R.chance(0.5))) bulb(L, cx + R.range(-0.4, 0.4), cz + R.range(-0.4, 0.4), t === 'mirror' ? 3.2 : 3.6);
    info.rooms.push({ L, type: t, label: r.label, area: r3(areaOf(r)) });
    return { F, room };
  };
  rects[1].forEach((r, i) => { if (r.kind === 'room') r.dress = furnishRoom(1, r, i); });
  rects[0].forEach((r, i) => { if (r.kind === 'room') r.dress = furnishRoom(0, r, i); });

  // corredores: lâmpadas e adereços ao longo do eixo comprido
  const corrItems = [];
  const dressCorr = (L, r, idx) => {
    const along = (r.x1 - r.x0) >= (r.z1 - r.z0) ? 'x' : 'z';
    const len = along === 'x' ? r.x1 - r.x0 : r.z1 - r.z0, lo = along === 'x' ? r.x0 : r.z0;
    const cc = along === 'x' ? czOf(r) : cxOf(r);
    const pt = (s, lat) => ({ x: along === 'x' ? lo + s : cc + lat, z: along === 'x' ? cc + lat : lo + s });
    const nb = Math.max(1, Math.round(len / 6.5));
    if (lightsOn) for (let k = 0; k < nb; k++) { const p = pt(((k + 0.5) * len) / nb, 0); if (r.type !== 'landing' || R.chance(0.6)) bulb(L, p.x, p.z, 3.4); }
    if (!furnish || r.type === 'landing' && R.chance(0.3)) return;
    const y = r.y;
    const nItems = Math.max(1, Math.round(len / 5));
    const ids = L === 1 ? ['psy-wheelchair', 'psy-stretcher', 'iv-stand', 'debris', 'trash-can', 'blood-splatter'] : ['debris', 'crate-wood', 'barrel-wine', 'psy-wheelchair'];
    // portas e aberturas deste corredor: nada fica a menos de 1,7 m delas (a passagem tem que ficar livre)
    const ports = [];
    for (const d of links[L].doors) if (d.from === idx || d.to === idx) ports.push(d.axis === 'x' ? [d.c, d.t] : [d.t, d.c]);
    for (const e of links[L].edges) if (links[L].open.has(keyOf(e.i, e.j)) && (e.i === idx || e.j === idx)) ports.push(e.axis === 'x' ? [e.c, (e.lo + e.hi) / 2] : [(e.lo + e.hi) / 2, e.c]);
    for (let k = 0; k < nItems; k++) {
      const s = R.range(1.1, Math.max(1.2, len - 1.1)), lat = (R.chance(0.5) ? 1 : -1) * 0.52;
      const p = pt(s, lat);
      const id = R.pick(ids);
      if (ports.some(q => Math.hypot(q[0] - p.x, q[1] - p.z) < 1.7) || corrItems.some(q => Math.hypot(q[0] - p.x, q[1] - p.z) < 1.5)) continue;
      corrItems.push([p.x, p.z]);
      const rot = along === 'x' ? (lat > 0 ? PI : 0) : (lat > 0 ? -PI / 2 : PI / 2);
      if (id === 'blood-splatter') B.item(id, p.x, y, p.z, R.range(0, 6.28), { level: L, collider: 'none' });
      else if (id === 'psy-stretcher') B.item(id, p.x, y, p.z, along === 'x' ? PI / 2 : 0, { level: L, params: { over: R.chance(0.7) } });
      else B.item(id, p.x, y, p.z, rot + (id === 'psy-wheelchair' ? R.range(-0.5, 0.5) : 0), { level: L, collider: id === 'debris' ? 'none' : undefined });
    }
    void idx;
  };
  rects[1].forEach((r, i) => { if (r.kind === 'corr') dressCorr(1, r, i); });
  rects[0].forEach((r, i) => { if (r.kind === 'corr' && r.type !== 'landing') dressCorr(0, r, i); });
  // patamar do porão: um bulbo fraco e a nota do início
  if (lightsOn) { bulb(0, cxOf(BL), czOf(BL), 3.0); bulb(0, cxOf(SB), czOf(SB), 2.6); }

  // ---------------------------------------------------------------- paredes: janelas tapadas, papel rasgado, arranhões, quadros tortos
  const wallArt = (L) => {
    for (const p of pieces[L]) {
      const A = rects[L][p.i], Bq = p.j >= 0 ? rects[L][p.j] : null;
      const len = p.hi - p.lo;
      if (len < 1.5) continue;
      const exterior = !Bq;
      // janelas tapadas com tábuas (só o andar de cima, fachada)
      if (L === 1 && exterior && len >= 2.4 && A.type !== 'stairs') {
        const n = Math.max(1, Math.floor(len / 4.6));
        for (let k = 0; k < n; k++) {
          const tt = p.lo + ((k + 0.5) * len) / n;
          if (!R.chance(0.8) || nearDoor(L, p, tt, 0.9)) continue;
          const wp = wallPoint(A, p, tt, 0.1 + 0.006);
          deco('psy-boarded', wp.x, UY + 0.9, wp.z, wp.rot, 1, { w: 1.1, h: 1.5, v: R.int(0, 3) }, nm('psy-boarded'));
          info.windows++;
          if (lightsOn && info.windows % 2 === 1) B.light(wp.x + wp.n[0] * 0.55, UY + 1.7, wp.z + wp.n[1] * 0.55, { color: '#9fd0ff', intensity: 1.1, distance: 4.8, level: 1, name: 'Luar pelas frestas' });
        }
      }
      if (!furnish) continue;
      const sides = Bq ? [A, Bq] : [A];
      for (const rr of sides) {
        if (rr.kind === 'stairs') continue;
        const roomish = rr.kind === 'room';
        const add = (id, params, y, off, chance, hw) => {
          if (!R.chance(chance)) return;
          const tt = R.range(p.lo + hw + 0.2, p.hi - hw - 0.2);
          if (p.hi - p.lo < 2 * hw + 0.4 || nearDoor(L, p, tt, hw + 0.4)) return;
          const wp = wallPoint(rr, p, tt, off);
          const tilt = id === 'psy-frame' ? { tilt: r3((R.chance(0.5) ? 1 : -1) * R.range(0.06, 0.16)) } : {};
          deco(id, wp.x, y, wp.z, wp.rot, L, { ...params, ...tilt, v: R.int(0, 5) }, nm(id));
        };
        const base = L === 1 ? UY : SLAB0;
        // porão (L = 0): decalques acima da água (0,9 m); o papel rasgado encolhe para não passar do teto (3 m)
        add('psy-peel', { w: 1.6, h: L === 0 ? 1.9 : 2.3 }, base + (L === 0 ? 1.05 : 0.55), 0.1 + 0.004, roomish ? 0.55 : 0.4, 0.8);
        add('psy-scratches', {}, base + (L === 0 ? 1.3 : 0.9), 0.1 + 0.008, rr.type === 'ward' || rr.type === 'ritual' || rr.type === 'closet' ? 0.6 : 0.2, 0.45);
        if (L === 1) add('psy-frame', {}, base + 1.65, 0.1 + 0.02, roomish ? 0.4 : 0.3, 0.35);
      }
    }
  };
  wallArt(1); wallArt(0);

  // ---------------------------------------------------------------- piso: azulejos rachados, tábuas que rangem (piso de madeira = passo 'wood'), poças escuras
  const crackPts = [];
  const floorWear = (L) => {
    rects[L].forEach(r => {
      if (r.noFloor) return;
      const a = areaOf(r);
      const tiles = floorMat[r.type]?.[0] === 'tiles';
      const nCrack = tiles && L === 1 ? Math.round(a / 14 + R.range(0, 0.8)) : 0;
      for (let k = 0; k < nCrack; k++) {
        const x = R.range(r.x0 + 0.9, r.x1 - 0.9), z = R.range(r.z0 + 0.9, r.z1 - 0.9);
        if (crackPts.some(q => Math.hypot(q[0] - x, q[1] - z) < 1.1)) continue;
        crackPts.push([x, z]);
        deco('psy-crack', x, r.y + 0.012, z, R.range(0, 6.28), L, { v: R.int(0, 3), s: r3(R.range(1.4, 2.2)) }, nm('psy-crack'));
      }
      if (L === 1) {
        const nPuddle = r.kind === 'corr' ? Math.round(a / 12) : (R.chance(0.65) ? 1 : 0);
        for (let k = 0; k < nPuddle; k++) deco('psy-puddle', R.range(r.x0 + 0.8, r.x1 - 0.8), r.y + 0.014, R.range(r.z0 + 0.8, r.z1 - 0.8), R.range(0, 6.28), L, { r: r3(R.range(0.45, 0.9)), v: R.int(0, 3) }, nm('psy-puddle'));
        // tábuas soltas no piso de azulejo: passo de madeira (o motor sorteia um rangido nos passos 'wood')
        if (tiles && r.kind === 'corr') {
          const along = (r.x1 - r.x0) >= (r.z1 - r.z0);
          const n = Math.max(1, Math.round((along ? r.x1 - r.x0 : r.z1 - r.z0) / 7));
          for (let k = 0; k < n; k++) {
            const x = along ? R.range(r.x0 + 1.2, r.x1 - 1.2) : cxOf(r) + R.range(-0.5, 0.5), z = along ? czOf(r) + R.range(-0.5, 0.5) : R.range(r.z0 + 1.2, r.z1 - 1.2);
            B.prop('floor', x, r.y + 0.014, z, along ? 0 : PI / 2, { name: 'Tábuas soltas (rangem)', collider: 'none', level: 1, surface: 'wood', params: { w: 1.7, d: 0.9, thickness: 0.02, material: 'planks', color: '#4d4338' } });
          }
        }
      }
    });
  };
  floorWear(1);

  // ---------------------------------------------------------------- notas, sobrevivente, corpo e monstros
  const ward = U.find(r => r.type === 'ward');
  const mk = (x, z, y, L, title, text, hidden, name, icon) => { B.note(x, z, { name, title, text, icon, hidden, level: L, y: L === 0 ? WATER_Y + 0.02 : y }); info.notes++; }; // porão: a nota fica sobre a água
  if (ward) mk(cxOf(ward), czOf(ward) - 0.4, UY, 1, 'Você acorda aqui', 'Luz fraca, cheiro de mofo e desinfetante. A porta está entreaberta e a gaveta do criado-mudo tem uma lanterna velha. Algo se arrasta lá fora. (Início sugerido.)', false, 'Entrada (início)', '🚩');
  const noteRooms = R.shuffle([...U, ...Bs].filter(r => r.kind === 'room' && r.type !== 'ward')).slice(0, bySize(o, [3, 4, 5]));
  noteRooms.forEach((r, k) => { const [t, tx] = NOTES[k % NOTES.length]; mk(cxOf(r) + R.range(-0.8, 0.8), czOf(r) + R.range(-0.8, 0.8), r.y, r.L, t, tx, false, 'Bilhete', '📃'); });
  const gm = marked.map(m => `${m.room.label} (${m.L === 1 ? 'andar da enfermaria' : 'porão'})`).join('; ');
  mk(0, 0, UY, 1, 'Segredo do mestre', `Terror psicológico: há ${marked.length} porta(s) fechada(s) com um monstro hostil logo atrás (≤ 1,5 m): ${gm || 'nenhuma'}. Use o olho mágico (menu da porta) para espiar e "Bater forte" (menu da porta, mestre) para assustar. Nada dispara sozinho. Ao lado de cada porta marcada há uma nota oculta "Dica do mestre".`, true, 'Segredo do mestre', '💀');

  const free = [...U, ...Bs].filter(r => r.kind === 'room' && r.type !== 'ward' && !pickedRooms.has(r) && r.L === 1);
  const surv = R.shuffle(free.filter(r => Math.min(r.x1 - r.x0, r.z1 - r.z0) >= 3.4))[0];
  if (surv) {
    const f = R.range(-PI, PI);
    const who = createEntity('token', { name: 'Paciente', position: [r3(cxOf(surv) + R.range(-0.8, 0.8)), r3(UY + 0.02), r3(czOf(surv) + R.range(-0.8, 0.8))], facing: r3(f), disposition: 'neutral', level: 1, groupId, npc: { role: 'citizen', seed: R.int(1, 1e9), mood: 'haunted' }, showName: false, vision: { enabled: false, range: 10, mode: 'normal' } });
    who.hact = { k: R.pick(['cower', 'rock', 'sob']), t: 0, p: who.position.slice() };
    B.push(who);
  }
  const morg = Bs.find(r => r.type === 'morgue') || Bs.find(r => r.kind === 'room' && r.type !== 'cistern');
  if (morg && !pickedRooms.has(morg)) B.push(corpseToken(cxOf(morg) + R.range(-0.6, 0.6), SLAB0, czOf(morg) + R.range(-0.6, 0.6), R, { level: 0, groupId, name: 'Enfermeira (corpo)', style: 'back', decap: false, facing: R.range(-PI, PI) }));
  { const cp = B.ents[B.ents.length - 1]; if (cp?.corpse) cp.swim = 60; } // sem isto o gerador tira o corpo da água do porão
  // V8 (P11): a água do porão sobe a 0,9 m e engoliria o corpo (invisível): ele vai para um lugar SECO e visível — o centro da ilha de velas, ou, sem ilha,
  // um degrau da escada acima da água. Só a posição muda depois de sorteada (as chamadas ao RNG são as mesmas).
  if (morg && !pickedRooms.has(morg)) {
    const cp = B.ents[B.ents.length - 1];
    if (cp?.corpse) {
      if (island) cp.position = [r3(island.x), r3(WATER_Y + 0.11), r3(island.z)];
      else { const i = 9; cp.position = [r3(sx + dir * ((i + 0.5) / 15) * SL), r3(SLAB0 + ((i + 1) * sh) / 15), r3(sz)]; }
    }
  }
  for (const m of marked) {
    const tok = monsterSpawn(m.x, m.L === 1 ? UY : SLAB0, m.z, R, { level: m.L, groupId, name: 'Monstro (atrás da porta)', facing: Math.atan2(-m.n[1], -m.n[0]), lv: R.range(0.5, 0.85) });
    tok.swim = 60; // anda n'água do porão sem ser tirado dela pelo gerador
    tok.gmNote = 'Atrás de uma porta fechada: use o olho mágico e o menu de batidas do mestre.';
    B.push(tok);
    m.d.ent.gmNote = 'Monstro atrás desta porta (olho mágico / batidas). Só o mestre vê esta dica.';
    const nx = m.d.axis === 'x' ? m.d.c - m.n[0] * 0.5 : m.d.t, nz = m.d.axis === 'x' ? m.d.t : m.d.c - m.n[1] * 0.5;
    mk(nx, nz, m.L === 1 ? UY : SLAB0, m.L, 'Monstro atrás da porta', `${m.corr.label} → ${m.room.label}: um monstro espera do outro lado desta porta fechada. Olho mágico e batidas funcionam aqui; nenhum disparo é automático.`, true, 'Dica do mestre', '👁️');
    info.monsters.push({ room: m.room.label, level: m.L, door: m.d.ent.id, pos: [r3(m.x), r3(m.z)] });
  }

  // ---------------------------------------------------------------- cena
  const scene = {
    name: 'Hospital abandonado (psicológico)',
    grade: { filter: 'horror' },
    mood: 'horror',
    environment: { sky: true, skyPreset: 'night', timeOfDay: 2, ambient: 0.75, moonIntensity: 0.14, fog: { enabled: true, color: '#05070a', density: 0.03, height: 3.2, falloff: 0.5, noise: 0.8 } },
    vision: { fogOfWar: true, globalLight: false },
    weather: { type: 'dust', intensity: 0.35 },
    background: { color: '#05070a' },
    grid: { size: 1.5, unit: 'm', type: 'square' },
    bounds: boundsOf(B.ents, 10),
  };
  const psycho = {
    shape: P.shape, W, D, mirrorX: P.mx, mirrorZ: P.mz, corridorClear: C - WT, ceilingUpper: UH, ceilingBase: BH,
    upper: U.map(r => ({ name: r.name, kind: r.kind, type: r.type, x0: r3(r.x0), x1: r3(r.x1), z0: r3(r.z0), z1: r3(r.z1) })),
    base: Bs.map(r => ({ name: r.name, kind: r.kind, type: r.type, x0: r3(r.x0), x1: r3(r.x1), z0: r3(r.z0), z1: r3(r.z1) })),
    stairs: { x: r3(sx), z: r3(sz), dir, length: SL, bottom: [r3(sx - dir * 0.55), SLAB0, r3(sz)], top: [r3(sx + dir * (SL + 0.55)), FLOOR_H, r3(sz)] },
    doors: doorOut.map(({ L, d }) => ({ L, id: d.ent.id, marked: !!d.marked, state: d.ent.state, ajar: d.ent.ajar || 0, type: d.ent.doorType })),
    unreachable: { upper: LU.unreachable, base: LB.unreachable },
    water: { y: WATER_Y },
    ...info,
  };
  return { entities: B.ents, scene, psycho };
}

// ---------------------------------------------------------------- registro (re-registra 'horror' com o formato novo)
const prev = MAP_TYPES.find(t => t.id === 'horror');
const PSY = ['psycho', 'Psicológico (enfermaria, porão inundado, espelhos)'];
const base = prev || { id: 'horror', label: 'Terror', icon: '🩸', desc: 'Mansão, casa ou caminho linear com mistérios, chaves, sangue e névoa (Resident Evil / Silent Hill)', cat: 'terror', styles: [['modern', 'Moderno'], ['medieval', 'Medieval']], layouts: [['mansion', 'Mansão'], ['house', 'Casa pequena'], ['linear', 'Caminho linear']] };
registerMapType({
  ...base,
  desc: `${base.desc.replace(/ · Psicológico.*$/, '')} · Psicológico: corredores estreitos em L, enfermaria abandonada, porão alagado e sala de espelhos`,
  layouts: (base.layouts || []).some(l => l[0] === 'psycho') ? base.layouts : [...(base.layouts || []), PSY],
}, (o, R) => (o.layout === 'psycho' ? genPsycho(o, R) : genHorror(o, R)));

export { genPsycho };
