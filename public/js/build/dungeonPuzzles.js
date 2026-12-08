// V5 (62) — pacote T2: MASMORRA COM ENIGMAS (dados puros, determinístico pela semente) e enigmas avulsos.
//   - Tipo de mapa "🧩 Masmorra de enigmas" (aba 🏗️ → Mapas): corrente de salas — entrada → uma sala por enigma →
//     cofre. Cada sala de enigma termina numa grade selada (porta trancada, sem gazua, indestrutível) que o enigma
//     resolvido abre; o último também acende as luzes do cofre e revela o baú do tesouro.
//   - O mestre escolhe QUAIS enigmas entram ("Quantas construções" do gerador = quantos de cada tipo; vazio =
//     sorteio) e depois edita a solução, a pista, os efeitos e reseta pelo menu do enigma (mods/puzzles.js).
//   - buildPuzzleAt(kind, o) monta um enigma avulso (sem paredes) em qualquer mapa — menu do chão do mestre.
// Tipos: alavancas em sequência, placas de pressão, estátuas giratórias, runas, balança e pesos, espelhos e feixe
// de luz, portas trancadas e chaves (pacote J), armadilha desarmável (painel de fios + zonas de armadilha).
// Peças e controlador: ver build/puzzleDefs.js. Servidor: server/mods/puzzles.js.
import { makeRng, r3, Builder, registerMapType } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { PUZZLE_KINDS, PUZZLE_IDS, GENERATOR_IDS, DIFFICULTIES, SYMBOLS, WIRES, dirToward, defaultHint, traceBeam, mirrorFor, symName } from './puzzleDefs.js';
import './puzzleAssets.js';
import { archRise } from './dungeonAssets.js'; // V8 (D1): abóbadas e pilares com capitel (registra as primitivas)
import { sealWalls } from './dungeonShell.js';

const PI = Math.PI;
const H = 6;            // meia largura da sala (12 × 12 m)
const PITCH = 16.5;     // distância entre centros de salas vizinhas (corredor de 4,5 m)

// ------------------------------------------------------------------ peças
/** Peça de enigma (prop) com id próprio. */
function piece(B, id, x, z, rot, puzzleId, role, o = {}) {
  const pid = uid('e');
  B.item(id, x, o.y || 0, z, rot, { name: o.name, params: o.params || {}, collider: o.collider, extra: { id: pid, interact: { type: 'puzzle', puzzle: puzzleId, role, ...(o.interact || {}) }, ...(o.extra || {}) } });
  return pid;
}
/** Placa com a inscrição (pista) — o texto vai em interact.text (visível: é o que está escrito na pedra). */
function plaque(B, x, z, rot, puzzleId, text) {
  return piece(B, 'puzzle-plaque', x, z, rot, puzzleId, 'plaque', { name: 'Inscrição', interact: { state: 'idle', text } });
}
/** Controlador (nota oculta do mestre) com os dados do enigma. */
function controller(B, x, z, kind, p) {
  const k = PUZZLE_KINDS[kind];
  const e = createEntity('note', {
    id: p.id, name: `🧩 ${p.title}`, title: `🧩 ${p.title}`, icon: '🧩', hidden: true, position: B.V(x, 0.05, z), groupId: B.groupId || undefined,
    text: `${k.label}. Botão direito numa peça (ou nesta nota) → "🧩 Enigma…" para ver/editar a solução, a pista, o que ele abre e resetar.`,
    puzzle: { kind, title: p.title, hint: '', solved: false, progress: 0, attempts: 0, effects: [], undo: [], onFail: 'reset', failDamage: '1d6', locked: true, ...p, id: undefined },
  });
  B.push(e);
  return e;
}

/**
 * Monta um enigma no referencial local do Builder (sala 12 × 12 m centrada na origem, entrada em −X).
 * ctx = { B, R, kind, exit: '+X'|'+Z'|'-Z'|null, exitDoorId, effects:[…] } → { ctrl, pieces:[ids], extraDoors:[…] }
 */
export function buildPuzzle(kind, ctx) {
  const { B, R } = ctx;
  const id = uid('e');
  const pieces = [];
  const effects = [...(ctx.effects || [])];
  if (ctx.exitDoorId && kind !== 'keys') effects.unshift({ targetId: ctx.exitDoorId, action: 'open' });
  // lado livre (longe da saída) para enfileirar peças na parede
  const wallZ = ctx.exit === '-Z' ? H - 0.75 : -H + 0.75;
  const faceIn = ctx.exit === '-Z' ? PI : 0; // +Z local da peça virado para dentro da sala
  const plaqueAt = () => plaque(B, -H + 1.1, ctx.exit === '+Z' ? -2.6 : 2.6, -PI / 2, id, '');
  let p = {};
  const syms = R.shuffle(SYMBOLS.map((_, i) => i));
  switch (kind) {
    case 'levers': {
      const n = 5;
      for (let i = 0; i < n; i++) pieces.push(piece(B, 'puzzle-lever', -3 + i * 1.5, wallZ, faceIn, id, 'lever', { name: `Alavanca (${symName(syms[i])})`, params: { sym: syms[i] }, interact: { state: 'off', idx: i, sym: syms[i], sound: 'lever' } }));
      const order = R.shuffle([0, 1, 2, 3, 4]).slice(0, R.int(3, 4));
      p = { title: 'As alavancas dos antigos', mode: 'sequence', solution: order, onFail: 'reset' };
      break;
    }
    case 'plates': {
      let i = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        pieces.push(piece(B, 'pressure-plate', 0.6 + a * 1.7, b * 1.7, 0, id, 'plate', { name: `Placa de pressão (${symName(syms[i % 8])})`, collider: 'none', params: { sym: syms[i % 8] }, interact: { state: 'up', idx: i, sym: syms[i % 8], sound: 'trap' } }));
        i++;
      }
      const order = R.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 4);
      p = { title: 'O caminho do peregrino', solution: order, onFail: 'trap', failDamage: '1d4' };
      break;
    }
    case 'statues': {
      const c = [0.8, 0];
      B.item('altar', c[0], 0, c[1], 0, { name: 'Altar dos guardiões' });
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => [c[0] + sx * 2.9, c[1] + sz * 2.9]);
      const sol = corners.map(q => dirToward(q, c));
      const start = sol.map(k => (k + R.int(1, 7)) % 8);
      corners.forEach(([x, z], i) => pieces.push(piece(B, 'puzzle-statue', x, z, 0, id, 'statue', { name: `Estátua do guardião ${i + 1}`, interact: { state: String(start[i]), dir: start[i], idx: i, sound: 'hit' } })));
      p = { title: 'Os quatro guardiões', solution: sol, start, target: 'o altar' };
      break;
    }
    case 'runes': {
      const n = 4;
      const sol = Array.from({ length: n }, () => R.int(0, SYMBOLS.length - 1));
      const start = sol.map(s => (s + R.int(1, SYMBOLS.length - 1)) % SYMBOLS.length);
      for (let i = 0; i < n; i++) pieces.push(piece(B, 'rune-stone', -1.5 + i * 1.5, wallZ + (ctx.exit === '-Z' ? -1.2 : 1.2), faceIn, id, 'rune', { name: `Pedra de runa ${i + 1}`, interact: { state: String(start[i]), val: start[i], idx: i, sound: 'chest' } }));
      p = { title: 'As pedras que falam', solution: sol, start };
      break;
    }
    case 'scale': {
      const kgs = R.shuffle([1, 2, 3, 4, 5, 7]).slice(0, 5).sort((a, b) => a - b);
      const pick = R.shuffle(kgs.map((_, i) => i)).slice(0, R.int(2, 3));
      const target = pick.reduce((s, i) => s + kgs[i], 0);
      const sid = uid('e');
      B.item('puzzle-scale', 1.2, 0, 0.2, 0, { name: 'Balança de pratos', params: { target }, extra: { id: sid, interact: { type: 'puzzle', puzzle: id, role: 'scale', state: '0', load: 0, target } } });
      pieces.push(sid);
      kgs.forEach((kg, i) => {
        const x = -2.4 + i * 1.2, z = wallZ + (ctx.exit === '-Z' ? -0.6 : 0.6);
        B.item('weight-plinth', x, 0, z, 0, { name: 'Pedestal' });
        const home = B.V(x, 0.34, z);
        pieces.push(piece(B, 'puzzle-weight', x, z, 0, id, 'weight', { y: 0.34, name: `Peso de ${kg} kg`, collider: 'none', params: { kg }, interact: { state: 'shelf', kg, idx: i, home, sound: 'hit' } }));
      });
      p = { title: 'A balança do juiz', target, scale: sid };
      break;
    }
    case 'mirrors': {
      const w = 6, h = 5, cs = 1.5;
      const ox = -((w - 1) / 2) * cs + 0.6, oz = -((h - 1) / 2) * cs;
      // caminho da solução: fonte (0, j0) → espelhos nas curvas → cristal
      let best = null;
      for (let tries = 0; tries < 40 && !best; tries++) {
        const j0 = R.int(0, h - 1), iA = R.int(1, 2), j1 = R.pick([...Array(h).keys()].filter(j => Math.abs(j - j0) >= 2)), iC = R.int(iA + 2, w - 1);
        const j2 = R.pick([...Array(h).keys()].filter(j => Math.abs(j - j1) >= 1 && j !== j0));
        if (j1 === undefined || j2 === undefined) continue;
        const corners = [[iA, j0, [1, 0], [0, Math.sign(j1 - j0)]], [iA, j1, [0, Math.sign(j1 - j0)], [1, 0]], [iC, j1, [1, 0], [0, Math.sign(j2 - j1)]]];
        best = { j0, rcv: [iC, j2], mirrors: corners.map(([i, j, din, dout]) => ({ i, j, dir: mirrorFor(din, dout) })) };
      }
      const toW = (i, j) => [ox + i * cs, oz + j * cs];
      const P0 = B.P(0, 0), PX = B.P(1, 0), PZ = B.P(0, 1);
      const grid = { o: B.P(...toW(0, 0)), ax: [r3(PX[0] - P0[0]), r3(PX[1] - P0[1])], az: [r3(PZ[0] - P0[0]), r3(PZ[1] - P0[1])], cs, w, h, y: 1.1, src: { i: 0, j: best.j0, d: [1, 0] }, rcv: { i: best.rcv[0], j: best.rcv[1] }, blocks: [] };
      const pathCells = new Set();
      { const m0 = new Map(best.mirrors.map(m => [m.i + ',' + m.j, m.dir])); for (const c of traceBeam(grid, m0).cells) pathCells.add(c.join(',')); }
      // espelhos falsos fora do caminho
      const decoys = [];
      for (let t = 0; t < 30 && decoys.length < 2; t++) {
        const i = R.int(1, w - 1), j = R.int(0, h - 1);
        const k = i + ',' + j;
        if (pathCells.has(k) || (i === grid.rcv.i && j === grid.rcv.j) || decoys.some(d => d.i === i && d.j === j) || best.mirrors.some(m => m.i === i && m.j === j)) continue;
        decoys.push({ i, j, dir: R.int(0, 1), decoy: true });
      }
      const all = [...best.mirrors, ...decoys];
      let start = all.map(m => (m.decoy ? m.dir : R.int(0, 1)));
      const solvedWith = st => traceBeam(grid, new Map(all.map((m, k) => [m.i + ',' + m.j, st[k]]))).hit;
      for (let g = 0; g < 10 && solvedWith(start); g++) start = all.map(m => (m.decoy ? m.dir : R.int(0, 1)));
      if (solvedWith(start)) start[0] = 1 - start[0];
      const [sx, sz] = toW(0, best.j0);
      const src = piece(B, 'beam-source', sx - 0.2, sz, 0, id, 'source', { name: 'Tocha eterna (fonte de luz)', interact: { state: 'on' } });
      const [rx, rz] = toW(...best.rcv);
      const rcv = piece(B, 'beam-receiver', rx, rz, 0, id, 'receiver', { name: 'Cristal receptor', interact: { state: 'dark' } });
      pieces.push(src, rcv);
      all.forEach((m, k) => { const [x, z] = toW(m.i, m.j); pieces.push(piece(B, 'light-mirror', x, z, 0, id, 'mirror', { name: `Espelho ${k + 1}`, interact: { state: String(start[k]), dir: start[k], idx: k, cell: [m.i, m.j], sound: 'chest' } })); });
      const srcEnt = B.ents.find(e => e.id === src);
      if (srcEnt) srcEnt.interact.beam = traceBeam(grid, new Map(all.map((m, k) => [m.i + ',' + m.j, start[k]]))).points.map(q => q.map(r3));
      p = { title: 'A luz que guia', grid, start, solutionHint: all.map(m => m.dir), source: src, receiver: rcv };
      break;
    }
    case 'traps': {
      const wires = 3 + (R.next() < 0.4 ? 1 : 0);
      const sol = [R.int(0, wires - 1)];
      const pz = ctx.exit === '+Z' ? -H + 1.0 : H - 1.0;
      pieces.push(piece(B, 'trap-panel', -H + 1.6, pz, ctx.exit === '+Z' ? 0 : PI, id, 'panel', { name: 'Painel da armadilha', params: { wires }, interact: { state: 'armed', cut: [], wires } }));
      const zones = [];
      const names = [['Lâminas do chão', '2d6', 'slash', 'Lâminas saltam do chão!'], ['Dardos envenenados', '1d6', 'poison', 'Dardos disparam das paredes!'], ['Jato de fogo', '2d6', 'fire', 'Chamas irrompem das frestas!']];
      for (let k = 0; k < 3; k++) {
        const x = -1.6 + k * 1.6;
        const zid = uid('e');
        const [nm, dmg, vfx, msg] = names[k];
        B.push(createEntity('zone', { id: zid, name: nm, position: B.V(x, 0, 0), rotation: [0, B.R(0), 0], size: [1.5, 2, H * 2 - 0.6], hidden: true, groupId: B.groupId || undefined, trap: { enabled: true, armed: true, once: false, damage: dmg, saveFormula: '', save: 'reflex', dc: 13, sound: 'trap', vfx: vfx === 'slash' ? 'explosion' : vfx, condition: vfx === 'poison' ? 'envenenado' : '', message: msg } }));
        zones.push(zid);
        B.item('blood-splatter', x + R.range(-0.4, 0.4), 0.01, R.range(-3, 3), R.range(0, 6.28), { collider: 'none' });
      }
      B.item('bones', 1.2, 0, R.range(-2, 2), R.range(0, 6.28), {});
      p = { title: 'O corredor das lâminas', solution: sol, zones, wires, onFail: 'trap', failDamage: '2d6' };
      effects.push(...zones.map(z => ({ targetId: z, action: 'disarm' })));
      break;
    }
    case 'keys': {
      // três salinhas em fila (paredes internas em x = −2 e x = 2) com portas trancadas; cada chave abre a próxima
      const doorIds = [];
      const keyDefs = [];
      const walls = [-2, 2];
      for (const wx of walls) {
        B.wall([wx, -H], [wx, H], { height: ctx.wallH || 3.5, thickness: 0.3, material: 'stone', name: 'Parede da masmorra', extra: { climb: false } });
        const did = uid('e');
        B.door([wx, -0.6], [wx, 0.6], { height: 2.4, color: '#4a3320', state: 'locked', name: 'Porta trancada', extra: { id: did, noPick: true } });
        doorIds.push(did);
      }
      if (ctx.exitDoorId) doorIds.push(ctx.exitDoorId);
      const spots = [[-4.4, -4.2], [0, ctx.exit === '+Z' ? -4.4 : 4.4], [4.2, -4.4]];
      const labels = ['Chave de ferro', 'Chave de bronze', 'Chave de ouro'];
      doorIds.forEach((did, k) => {
        const [x, z] = spots[k];
        const item = { id: uid('it'), kind: 'key', name: labels[k], icon: '🗝️', qty: 1, weight: 0.05, desc: 'Uma chave antiga.', data: { doorIds: [did] } };
        const home = B.V(x, 0.02, z);
        keyDefs.push({ item, home, doorIds: [did] });
        if (k === 1) { // dentro de um caixote
          const cid = uid('e');
          B.item('crate-wood', x, 0, z, R.range(-0.4, 0.4), { name: 'Caixote velho', extra: { id: cid, inventory: { slots: 6, items: [item] } } });
          keyDefs[k].crate = cid;
        } else {
          B.item('bones', x + 0.6, 0, z + 0.3, R.range(0, 6.28), {});
          B.push(createEntity('prop', { name: `🗝️ ${labels[k]}`, primitive: 'key:drop', params: { color: '#c9a24a' }, position: home, rotation: [0, r3(R.range(0, 6.28)), 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, inventory: { slots: 4, items: [item], dropped: true } }));
        }
      });
      for (const [x, z] of [[-4.5, 3.5], [4.5, 3.8], [4.4, -2.1]]) B.item(R.pick(['barrel-wine', 'crate-wood', 'skull-pile']), x, 0, z, R.range(0, 6.28), {});
      p = { title: 'O labirinto das chaves', doors: doorIds, keys: keyDefs };
      break;
    }
    default: return null;
  }
  // ---- pista e controlador
  const plq = plaqueAt();
  pieces.push(plq);
  const ctrl = controller(B, -H + 1.0, ctx.exit === '+Z' ? -3.6 : 3.6, kind, { id, ...p, pieces, effects, plaque: plq });
  const pl = B.ents.find(e => e.id === plq);
  const ordered = pieces.map(pid => B.ents.find(e => e.id === pid)).filter(Boolean).sort((a, b) => (a.interact?.idx ?? 99) - (b.interact?.idx ?? 99));
  ctrl.puzzle.hint = defaultHint(ctrl.puzzle, ordered.filter(e => ['lever', 'plate'].includes(e.interact?.role)));
  if (pl) pl.interact.text = ctrl.puzzle.hint;
  return { ctrl, pieces };
}

/** Enigma avulso (sem paredes) num mapa qualquer. o: { origin:[x,z], rotation (graus), seed, baseY } → { entities, ctrl } */
export function buildPuzzleAt(kind, o = {}) {
  const R = makeRng(`enigma-${kind}-${o.seed ?? 1}`);
  const B = new Builder({ groupId: o.groupId || null, origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0, theme: 'medieval' });
  const r = buildPuzzle(kind, { B, R, exit: null, exitDoorId: null });
  return { entities: B.ents, ctrl: r?.ctrl || null };
}

// ------------------------------------------------------------------ masmorra (corrente de salas)
const DIRV = { E: [1, 0], W: [-1, 0], S: [0, 1], N: [0, -1] };
const OPP = { E: 'W', W: 'E', N: 'S', S: 'N' };

/** Paredes, piso, abóbada, tochas e portas de uma sala no referencial local (entrada em −X). V8: teto real de 4,5 m. */
const ROOM_H = 4.5;
function roomShell(B, R, { exit, entryOpen = true, torchesOff = false, lights = true, name = 'Sala' }) {
  const wall = (a, b, h = ROOM_H, o = {}) => B.wall(a, b, { height: h, thickness: 0.4, material: 'stone', name: o.name || 'Parede da masmorra', bottom: o.bottom || 0, extra: { climb: false } });
  wall([-H, -H], [H, -H]); wall([-H, H], [H, H]); wall([H, -H], [H, H]);
  if (entryOpen) { wall([-H, -H], [-H, -1.1]); wall([-H, 1.1], [-H, H]); wall([-H, -1.1], [-H, 1.1], ROOM_H - 2.6, { bottom: 2.6, name: 'Verga da masmorra' }); } else wall([-H, -H], [-H, H]);
  B.prop('floor', 0, 0.02, 0, 0, { name: 'Piso', collider: 'none', surface: 'stone', params: { w: H * 2, d: H * 2, thickness: 0.1, material: R.chance(0.5) ? 'cobblestone' : 'stone' } });
  B.prop('dng-chamber-vault', 0, 0, 0, 0, { name: 'Abóbada (teto)', collider: 'none', surface: 'stone', params: { w: H * 2 - 0.4, d: H * 2 - 0.4, rise: 0.9, h: ROOM_H, step: 4 }, extra: { climb: false, castShadow: false } });
  let exitDoorId = null;
  if (exit) {
    exitDoorId = uid('e');
    const [a, b] = exit === '+X' ? [[H, -0.8], [H, 0.8]] : exit === '+Z' ? [[-0.8, H], [0.8, H]] : [[-0.8, -H], [0.8, -H]];
    B.door(a, b, { height: 2.6, state: 'locked', name: 'Grade selada (enigma)', doorType: 'gate', extra: { id: exitDoorId, noPick: true, indestructible: true } });
  }
  const lightIds = [];
  if (lights) for (const sz of [-1, 1]) {
    const z = sz * (H - 0.2), x = -2.6;
    B.item('torch-wall', x, 0, z, sz < 0 ? 0 : PI, {}); // V6 (16): origem no chão (o modelo já sobe 1,55 m)
    const l = B.light(x, 2.0, z - sz * 0.45, { kelvin: 1900, intensity: 4, distance: 9, animation: 'flicker', castShadow: sz < 0, name: `Tocha (${name})`, off: torchesOff });
    lightIds.push(l);
  }
  for (const [sx, sz] of [[1, -1], [1, 1]]) if (R.chance(0.6)) {
    const tall = R.chance(0.7), x = sx * (H - 0.9), z = sz * (H - 0.9);
    B.item('dng-pillar', x, 0, z, 0, { params: { h: r3(ROOM_H + archRise(z, H * 2 - 0.4, 0.9) - 0.04), broken: !tall, seed: Math.floor(Math.abs(x * 7 + z * 13)) % 97 }, collider: 'box' });
  }
  return { exitDoorId, lights: lightIds };
}

/** Lista de enigmas pedida (o.counts) ou sorteada pelo tamanho. */
function pickKinds(o, R) {
  const c = o.counts && typeof o.counts === 'object' ? o.counts : {};
  const given = GENERATOR_IDS.filter(k => Number.isFinite(c[k]));
  const out = [];
  if (given.some(k => c[k] > 0)) for (const k of GENERATOR_IDS) for (let i = 0; i < Math.min(4, Math.max(0, c[k] | 0)); i++) out.push(k);
  else {
    const pool = R.shuffle(GENERATOR_IDS.filter(k => !(Number.isFinite(c[k]) && c[k] <= 0)));
    const n = o.size === 'small' ? 3 : o.size === 'large' ? 6 : 4;
    out.push(...pool.slice(0, n));
  }
  return R.shuffle(out).slice(0, 12);
}

/** Divide a pista em n pedaços (por pontuação; se faltar, por palavras). */
function splitHint(text, n) {
  let parts = String(text || '').split(/(?<=[;.,:])\s+/).filter(Boolean);
  if (parts.length < n) parts = String(text || '').split(/\s+/).filter(Boolean);
  const sz = Math.max(1, Math.ceil(parts.length / n)), out = [];
  for (let i = 0; i < n; i++) out.push(parts.slice(i * sz, (i + 1) * sz).join(' '));
  return out.filter(x => x.trim());
}

function genPuzzleDungeon(o, R) {
  const diff = DIFFICULTIES.some(d => d[0] === o.layout) ? o.layout : '';
  let kinds = pickKinds(o, R);
  const explicit = o.counts && typeof o.counts === 'object' && GENERATOR_IDS.some(k => Number.isFinite(o.counts[k]) && o.counts[k] > 0);
  if (diff === 'easy' && !explicit) kinds = kinds.slice(0, 3);
  const nRooms = kinds.length + 2;
  const perRow = nRooms <= 5 ? nRooms : nRooms <= 8 ? 4 : 5;
  const gid = uid('masmorra-enigmas-');
  const ents = [];
  const cells = [];
  for (let k = 0; k < nRooms; k++) {
    const row = Math.floor(k / perRow), col = row % 2 === 0 ? k % perRow : perRow - 1 - (k % perRow);
    cells.push([col, row]);
  }
  const moveOf = k => { const [c0, r0] = cells[k], [c1, r1] = cells[k + 1]; return r1 !== r0 ? 'S' : c1 > c0 ? 'E' : 'W'; };
  const lights = o.lights !== false;
  const summary = [];
  let vaultLights = [], vaultChest = null, lastCtrl = null;
  const builders = [], stage = []; // stage[k] = { ctrl, B, exit } por sala de enigma
  for (let k = 0; k < nRooms; k++) {
    const entry = k === 0 ? 'W' : OPP[moveOf(k - 1)];
    const exitW = k < nRooms - 1 ? moveOf(k) : null;
    const e = DIRV[entry];
    const th = Math.atan2(e[1], -e[0]);
    const c = Math.cos(th), s = Math.sin(th);
    let exit = null;
    if (exitW) { const x = DIRV[exitW]; const lx = Math.round(x[0] * c - x[1] * s), lz = Math.round(x[0] * s + x[1] * c); exit = lx > 0 ? '+X' : lz > 0 ? '+Z' : '-Z'; }
    const [col, row] = cells[k];
    const B = new Builder({ groupId: gid, origin: [col * PITCH, row * PITCH], rotation: Math.round(th * 180 / PI), theme: 'medieval' });
    B.ents = ents;
    builders.push(B);
    const R2 = makeRng(`${o.seed}-sala-${k}`);
    if (k === 0) {
      const sh = roomShell(B, R2, { exit, lights, name: 'entrada', entryOpen: false }); // V8: perímetro fechado (ninguém sai por trás da entrada)
      B.note(0, 0, { name: 'Entrada', title: 'Masmorra dos enigmas', text: `Cada grade só se abre com o enigma da sala resolvido. Enigmas: ${kinds.map(q => PUZZLE_KINDS[q].label).join(', ')}.`, icon: '🚩' });
      B.item('skull-pile', 3.5, 0, 3.5, 0, {});
      // a grade da entrada abre com uma alavanca simples (tutorial)
      if (sh.exitDoorId) B.prop('lever', 2.5, 0.02, exit === '-Z' ? H - 0.8 : -H + 0.8, exit === '-Z' ? PI : 0, { name: 'Alavanca da grade', collider: 'box', extra: { interact: { type: 'lever', state: 'off', sound: 'lever', links: [{ targetId: sh.exitDoorId, action: 'open', when: 'on' }] } } });
      // a grade da entrada não é de enigma: destrancada (abre pela alavanca)
      const d = ents.find(x => x.id === sh.exitDoorId);
      if (d) { d.state = 'closed'; d.name = 'Grade da entrada'; }
      stage[0] = { B, exit };
      continue;
    }
    if (k === nRooms - 1) {
      const sh = roomShell(B, R2, { exit: null, lights, torchesOff: true, name: 'cofre' });
      vaultLights = sh.lights.map(l => (l.id ||= uid('e')));
      B.item('treasure-pile', 2, 0, 0, 0, { name: 'Tesouro' });
      vaultChest = uid('e');
      B.prop('chest', 3.6, 0.02, -2.5, -PI / 2, { name: 'Baú do tesouro', extra: { id: vaultChest, hidden: true, interact: { type: 'chest', state: 'closed', items: [{ id: uid('it'), name: 'Moedas de ouro', icon: '🪙', qty: R.int(80, 400), description: '' }, { id: uid('it'), name: 'Poção de cura maior', icon: '🧪', qty: 2, description: 'Cura 4d4 + 4 PV.' }, { id: uid('it'), name: 'Amuleto dos enigmas', icon: '🧿', qty: 1, description: 'Brilha perto de mecanismos ocultos.' }] } } });
      B.item('statue', 4.4, 0, 2.5, -PI / 2, {});
      stage[k] = { B, exit: null };
      continue;
    }
    const kind = kinds[k - 1];
    const sh = roomShell(B, R2, { exit, lights, name: PUZZLE_KINDS[kind].label });
    const r = buildPuzzle(kind, { B, R: R2, kind, exit, exitDoorId: sh.exitDoorId, wallH: ROOM_H });
    if (r) { summary.push({ kind, id: r.ctrl.id, pieces: r.pieces.length }); lastCtrl = r.ctrl; stage[k] = { B, exit, ctrl: r.ctrl, kind, R: R2 }; }
    else stage[k] = { B, exit };
  }
  // ---- V8 (D1, 5.1a): níveis de dificuldade ('' = clássico, sem extras)
  const extras = { difficulty: diff || 'classic', fragments: 0, decoys: 0, timers: 0, gate: null, bonus: null };
  const ctrlRooms = stage.map((st, k) => (st?.ctrl ? k : -1)).filter(k => k >= 0);
  if (diff === 'easy') for (const k of ctrlRooms) { const P0 = stage[k].ctrl.puzzle; if (P0.kind !== 'traps') { P0.onFail = 'reset'; delete P0.failDamage; } }
  if (diff === 'medium' || diff === 'hard') {
    const nDecoy = diff === 'hard' ? 2 : 1;
    // iscas: alavancas parecidas com as do enigma, na parede leste; puxar uma conta como erro (o servidor trata 'decoy')
    for (const k of ctrlRooms) {
      const { B, ctrl } = stage[k], P0 = ctrl.puzzle;
      for (let i = 0; i < nDecoy; i++) {
        const sym = R.int(0, SYMBOLS.length - 1), z = (i % 2 ? 1 : -1) * (3.6 + 0.7 * Math.floor(i / 2));
        const pid = piece(B, 'puzzle-lever', H - 1.0, z, -PI / 2, ctrl.id, 'decoy', { name: `Alavanca (${symName(sym)})`, params: { sym }, interact: { state: 'off', idx: 90 + i, sym, sound: 'lever' } });
        P0.pieces.push(pid); extras.decoys++;
      }
    }
    // pistas acumuladas: a pista do ÚLTIMO enigma vem em pedaços escondidos nas salas anteriores (revelados ao resolver cada uma)
    if (ctrlRooms.length >= 2) {
      const L = stage[ctrlRooms[ctrlRooms.length - 1]], P0 = L.ctrl.puzzle;
      const n = Math.min(3, ctrlRooms.length - 1);
      const frags = splitHint(P0.hint, n);
      P0.fragmentIds = []; P0.fragments = [];
      frags.forEach((txt, i) => {
        const host = stage[ctrlRooms[i]];
        const full = `Fragmento ${i + 1} de ${frags.length} da pista do último mecanismo: “${txt}”`;
        const fid = piece(host.B, 'puzzle-plaque', H - 1.1, (i % 2 ? 1 : -1) * 2.0, -PI / 2, L.ctrl.id, 'plaque', { name: `Inscrição (fragmento ${i + 1})`, interact: { state: 'idle', text: full, fragment: i + 1 }, extra: { hidden: true } });
        host.ctrl.puzzle.effects.push({ targetId: fid, action: 'reveal' });
        P0.fragmentIds.push(fid); P0.fragments.push(full);
      });
      const pl = ents.find(x => x.id === P0.plaque);
      if (pl) pl.interact.text = `A pista deste mecanismo está em ${frags.length} pedaços, espalhados pelas salas anteriores (aparecem quando cada enigma é resolvido). Junte-os.`;
      extras.fragments = frags.length;
    }
  }
  if (diff === 'hard') {
    for (const k of ctrlRooms) {
      const P0 = stage[k].ctrl.puzzle;
      if (['levers', 'plates', 'runes', 'scale'].includes(P0.kind)) { P0.timerSec = P0.kind === 'plates' ? 150 : P0.kind === 'scale' ? 240 : 120; extras.timers++; }
      if (['levers', 'plates'].includes(P0.kind)) { P0.onFail = 'trap'; P0.failDamage = P0.failDamage || '1d6'; }
    }
    // enigma de volta à entrada: fica inerte até o 1º enigma ser resolvido; o cofre só acende com ele E o último (condição E)
    if (ctrlRooms.length >= 2) {
      const first = stage[ctrlRooms[0]], last = stage[ctrlRooms[ctrlRooms.length - 1]], home = stage[0];
      const bk = R.pick(['runes', 'scale', 'statues']);
      const rb = buildPuzzle(bk, { B: home.B, R: makeRng(`${o.seed}-bonus`), kind: bk, exit: home.exit === '-Z' ? '-Z' : '+X', exitDoorId: null, wallH: ROOM_H });
      if (rb) {
        const BP = rb.ctrl.puzzle;
        BP.title = 'O segredo da entrada'; BP.requires = [first.ctrl.id]; BP.hint = `Algo despertou atrás de vocês, na sala da entrada. ${BP.hint}`;
        const pl2 = ents.find(x => x.id === BP.plaque); if (pl2) pl2.interact.text = BP.hint;
        // aviso no 1º enigma: ao resolver, uma inscrição aparece na sala dele
        const nid2 = uid('e');
        first.B.push(createEntity('note', { id: nid2, name: 'Eco da entrada', title: 'Eco da entrada', icon: '🔔', text: 'Um estalo ecoa lá longe, na sala da entrada: um mecanismo despertou. O cofre só se abrirá com ESTE enigma e o último.', hidden: true, position: first.B.V(0, 0, 0), groupId: gid }));
        first.ctrl.puzzle.effects.push({ targetId: nid2, action: 'reveal' });
        // condição E no cofre
        const gate = createEntity('note', {
          id: uid('e'), name: '🔀 Condição do cofre (E)', title: '🔀 Condição do cofre (E)', icon: '🔀', hidden: true, position: builders[nRooms - 1].V(-4, 0.05, 4), groupId: gid,
          text: 'Condição composta: o cofre só acende quando o último enigma E o segredo da entrada estiverem resolvidos. Menu → "Enigma…" para trocar E/OU.',
          puzzle: { kind: 'gate', title: 'Condição do cofre', hint: PUZZLE_KINDS.gate && 'Todos os mecanismos ligados precisam estar ativos.', mode: 'and', requires: [last.ctrl.id, BP.id || rb.ctrl.id], solved: false, progress: 0, attempts: 0, effects: [], undo: [], onFail: 'reset', locked: true, pieces: [] },
        });
        builders[nRooms - 1].push(gate);
        extras.gate = gate.id; extras.bonus = rb.ctrl.id;
      }
    }
  }
  // o último enigma também acende o cofre e revela o baú (na condição E, quem faz isso é o gate)
  const vaultFx = [...vaultLights.map(id => ({ targetId: id, action: 'on' })), ...(vaultChest ? [{ targetId: vaultChest, action: 'reveal' }] : [])];
  const gateEnt = extras.gate && ents.find(x => x.id === extras.gate);
  if (gateEnt) gateEnt.puzzle.effects.push(...vaultFx);
  else if (lastCtrl) lastCtrl.puzzle.effects.push(...vaultFx);
  // corredores entre as salas (com abóbada de berço e paredes não escaláveis)
  const CB = new Builder({ groupId: gid });
  CB.ents = ents;
  for (let k = 0; k < nRooms - 1; k++) {
    const [c0, r0] = cells[k], [c1, r1] = cells[k + 1];
    const ax = c0 * PITCH, az = r0 * PITCH, bx = c1 * PITCH, bz = r1 * PITCH;
    const w = (a, b) => CB.wall(a, b, { height: 3.5, thickness: 0.4, material: 'stone', name: 'Parede do corredor', extra: { climb: false } });
    if (r0 === r1) {
      const x0 = Math.min(ax, bx) + H, x1 = Math.max(ax, bx) - H;
      w([x0, az - 1.4], [x1, az - 1.4]); w([x0, az + 1.4], [x1, az + 1.4]);
      CB.prop('floor', (x0 + x1) / 2, 0.02, az, 0, { name: 'Piso do corredor', collider: 'none', surface: 'stone', params: { w: r3(x1 - x0), d: 2.8, thickness: 0.1, material: 'stone' } });
      CB.prop('dng-vault', (x0 + x1) / 2, 0, az, 0, { name: 'Abóbada (teto)', collider: 'none', surface: 'stone', params: { len: r3(x1 - x0), w: 2.4, spring: 2.0, crown: 3.5, step: r3(x1 - x0) }, extra: { climb: false, castShadow: false } });
    } else {
      const z0 = az + H, z1 = bz - H;
      w([ax - 1.4, z0], [ax - 1.4, z1]); w([ax + 1.4, z0], [ax + 1.4, z1]);
      CB.prop('floor', ax, 0.02, (z0 + z1) / 2, 0, { name: 'Piso do corredor', collider: 'none', surface: 'stone', params: { w: 2.8, d: r3(z1 - z0), thickness: 0.1, material: 'stone' } });
      CB.prop('dng-vault', ax, 0, (z0 + z1) / 2, PI / 2, { name: 'Abóbada (teto)', collider: 'none', surface: 'stone', params: { len: r3(z1 - z0), w: 2.4, spring: 2.0, crown: 3.5, step: r3(z1 - z0) }, extra: { climb: false, castShadow: false } });
    }
  }
  sealWalls(ents);
  const xs = cells.map(c => c[0] * PITCH), zs = cells.map(c => c[1] * PITCH);
  const minX = Math.min(...xs) - H - 4, maxX = Math.max(...xs) + H + 4, minZ = Math.min(...zs) - H - 4, maxZ = Math.max(...zs) + H + 4;
  const size = Math.ceil(Math.max(maxX - minX, maxZ - minZ));
  ents.push(createEntity('reverb', { name: 'Eco da masmorra', position: [r3((minX + maxX) / 2), 0, r3((minZ + maxZ) / 2)], size: [r3(maxX - minX), 5, r3(maxZ - minZ)], preset: 'hall', wet: 0.5, groupId: gid }));
  return {
    entities: ents,
    puzzles: summary,
    extras,
    scene: {
      name: 'Masmorra de enigmas',
      environment: { sky: false, skyPreset: 'night', timeOfDay: 22, ambient: 0.35, fog: { enabled: true, color: '#1a2b3c', density: 0.014, height: 2.2, falloff: 0.6, noise: 0.5 } },
      vision: { fogOfWar: true, globalLight: false },
      weather: { type: 'dust', intensity: 0.2 },
      background: { color: '#232427' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: Math.floor((minX + maxX) / 2 - size / 2), minZ: Math.floor((minZ + maxZ) / 2 - size / 2), size },
      climbDefault: 0,
    },
  };
}

export const PUZZLE_COUNTS = GENERATOR_IDS.map(id => [id, PUZZLE_KINDS[id].label, PUZZLE_KINDS[id].icon]);
registerMapType({
  id: 'puzzle-dungeon', label: 'Masmorra de enigmas', icon: '🧩', cat: 'mapa', counts: PUZZLE_COUNTS,
  layouts: DIFFICULTIES, layoutsLabel: '🎚️ Dificuldade', layoutsAuto: 'Clássico (sem extras)',
  countsLabel: '🧩 Quantos enigmas de cada tipo', autoText: 'sorteio',
  countsHint: 'Vazio = sorteio pelo tamanho (pequena 3, média 4, grande 6 enigmas). Até 4 de cada tipo; 0 tira o tipo do sorteio.',
  desc: 'Salas em sequência, cada uma trancada por um enigma interativo (alavancas, placas de pressão, estátuas, runas, balança, espelhos e luz, chaves, armadilha desarmável) — escolha quais em "Quantas…" (vazio = sorteio); o mestre edita a solução e reseta',
}, genPuzzleDungeon);
export { genPuzzleDungeon };
