// V8 (D1, 5.1c) — MASMORRA MODULAR: mapa 'dungeon-modular' (aba 🏗️ → Mapas), determinístico pela semente.
//   Módulo de corredor 3 × 3,5 × 4 m com abóbada de berço e nervuras a cada 4 m; câmaras de 8×8 ou 10×12 m (h 4,5–5 m)
//   com abóbada abatida; pilares com capitel, canaletas com grelha, musgo, teias, poças.
//   4 zonas encadeadas por portas e chaves de verdade:
//     A  posto de guarda + escada de pedra com tochas (a escada é cenário: o portão lá no alto é lacrado);
//     B  galeria de celas (celas dos dois lados, portas de grade, algemas, palha, esqueletos);
//     C  câmara de interrogatório e alquimia (potro, jaula suspensa, bancada, estante, alavanca do portão);
//     D  cripta com poço fundo, sarcófagos, raízes e o baú do tesouro.
//   Atmosfera: luz ambiente baixa, névoa #1a2b3c, fachos frios das grades do teto (luz real fria só nas câmaras), tochas a
//   1900 K (no máximo 2 luzes reais por sala; as demais são só chama emissiva), teias, ratos, poças, goteiras com som.
//   Anti-burla: paredes climb:false, perímetro fechado, as abóbadas são o teto (nome "(teto)": actions/climb.js os trata
//   como sólido) e a cena nasce com climbDefault 0. Desempenho: tudo é geometria fundida em cache (build/dungeonAssets.js e
//   dungeonProps.js). Ver tools/qa/v8/readme_D1.md.
import { makeRng, r3, Builder, registerMapType, Occupancy, itemBox, bySize, clamp } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { archRise } from './dungeonAssets.js';
import { DUNGEON_SOLID } from './dungeonProps.js';
import { sealWalls } from './dungeonShell.js';

const PI = Math.PI;
const WT = 0.4;            // espessura das paredes
const HW = WT / 2;
const DOOR_H = 2.4;        // altura das portas (acima delas há verga de parede)
const ARCH_H = 2.7;        // altura dos vãos abertos (arcos sem porta)
const COLD = '#6f9fd0';    // luz real fria dos fachos (a cor-base da atmosfera #1a2b3c é quase preta: vai na névoa)
const FOG = '#1a2b3c';
const WET = 'stone-wet';       // V9 (5.10): pedra úmida em paredes, pisos e teto (mapas novos)

/** Gera a masmorra modular. o.size small|medium|large; o.layout 'normal' (reservado). */
export function genDungeonModular(o, R) {
  const gid = uid('masmorra-modular-');
  const B = new Builder({ groupId: gid, theme: 'medieval' });
  const lights = o.lights !== false;
  const pick = a => a[Math.floor(R.next() * a.length)];
  const nCell = bySize(o, [2, 3, 4]);
  const L1 = bySize(o, [4, 8, 8]), L2 = bySize(o, [4, 4, 8]), L3 = bySize(o, [4, 4, 8]);
  const big = o.size === 'small' ? [8, 8] : [10, 12];
  const hBig = o.size === 'small' ? 4.5 : 5.0, riseBig = o.size === 'small' ? 0.7 : 0.9;

  // ---------------------------------------------------------------- volumes (limites INTERNOS livres)
  const vols = [];
  const mkVol = (id, type, x0, x1, z0, z1, h, rise = 0, label = '') => {
    const v = { id, type, x0, x1, z0, z1, h, rise, label, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, occ: new Occupancy(), dec: { moss: [], flags: [], drains: [], webs: [], puddles: [] } };
    vols.push(v);
    return v;
  };
  const A = mkVol('A', 'chamber', -4, 4, -4, 4, 4.5, 0.9, 'Posto de guarda');
  const Alc = mkVol('alc', 'corridor', -8.4, -4.4, -1.5, 1.5, 3.5, 0, 'Escada');
  const C1 = mkVol('c1', 'corridor', 4.4, 4.4 + L1, -1.5, 1.5, 3.5, 0, 'Corredor da guarda');
  const gx0 = C1.x1 + WT, LG = nCell * 4 - 0.4;
  const G = mkVol('G', 'corridor', gx0, gx0 + LG, -1.5, 1.5, 3.5, 0, 'Galeria de celas');
  const C2 = mkVol('c2', 'corridor', G.x1 + WT, G.x1 + WT + L2, -1.5, 1.5, 3.5, 0, 'Corredor');
  const C = mkVol('C', 'chamber', C2.x1 + WT, C2.x1 + WT + big[0], -big[1] / 2, big[1] / 2, hBig, riseBig, 'Interrogatório e alquimia');
  const C3 = mkVol('c3', 'corridor', C.cx - 1.5, C.cx + 1.5, C.z1 + WT, C.z1 + WT + L3, 3.5, 0, 'Corredor da cripta');
  const D = mkVol('D', 'chamber', C.cx - big[0] / 2, C.cx + big[0] / 2, C3.z1 + WT, C3.z1 + WT + big[1], hBig, riseBig, 'Cripta e poço');
  C3.vertical = true;
  const cells = [];
  for (let i = 0; i < nCell; i++) for (const s of [-1, 1]) {
    const x0 = gx0 + 4 * i;
    const v = mkVol(`cell${i}${s < 0 ? 'N' : 'S'}`, 'cell', x0, x0 + 3.6, s < 0 ? -5.4 : 1.9, s < 0 ? -1.9 : 5.4, 3.2, 0.5, `Cela ${i * 2 + (s < 0 ? 1 : 2)}`);
    v.side = s; v.num = i * 2 + (s < 0 ? 1 : 2);
    cells.push(v);
  }
  const ceilY = (v, z = v.cz) => (v.type === 'corridor' ? v.h : v.h + archRise(z - v.cz, v.d, v.rise));

  // ---------------------------------------------------------------- paredes (linhas compartilhadas, sem duplicar)
  const lines = new Map();
  const line = (o2, c) => { const k = `${o2}${r3(c)}`; let l = lines.get(k); if (!l) { l = { o: o2, c: r3(c), ivs: [], ops: [] }; lines.set(k, l); } return l; };
  for (const v of vols) {
    const hz = v.vertical ? 1 : 0;
    line('h', v.z0 - HW).ivs.push({ lo: v.x0 - WT, hi: v.x1 + WT, h: v.h });
    line('h', v.z1 + HW).ivs.push({ lo: v.x0 - WT, hi: v.x1 + WT, h: v.h });
    line('v', v.x0 - HW).ivs.push({ lo: v.z0, hi: v.z1, h: v.h });
    line('v', v.x1 + HW).ivs.push({ lo: v.z0, hi: v.z1, h: v.h });
    void hz;
  }
  const doors = [];
  const doorEnts = {};
  /** vão na linha (orientação 'v' = parede N–S em x=c; 'h' = parede L–O em z=c) em t, com ou sem porta */
  const opening = (o2, c, t, half, kind, od = {}) => {
    const l = line(o2, c);
    l.ops.push({ t, half, h: kind === 'arch' ? ARCH_H : DOOR_H, kind, od });
    doors.push({ o: o2, c, t, half, kind, od });
  };
  const resBox = (v, side, t, half) => {
    const m = 1.5;
    const b = side === 'E' ? { x0: v.x1 - m, x1: v.x1, z0: t - half - 0.25, z1: t + half + 0.25 } : side === 'W' ? { x0: v.x0, x1: v.x0 + m, z0: t - half - 0.25, z1: t + half + 0.25 }
      : side === 'S' ? { x0: t - half - 0.25, x1: t + half + 0.25, z0: v.z1 - m, z1: v.z1 } : { x0: t - half - 0.25, x1: t + half + 0.25, z0: v.z0, z1: v.z0 + m };
    v.occ.add(b);
  };
  /** liga dois volumes: a (lado sideA) → b; t = coordenada ao longo da parede */
  const link = (a, sideA, b, t, kind, od = {}) => {
    const half = kind === 'arch' ? 1.5 : (od.half || 0.8);
    const sideB = { E: 'W', W: 'E', S: 'N', N: 'S' }[sideA];
    const c = sideA === 'E' ? a.x1 + HW : sideA === 'W' ? a.x0 - HW : sideA === 'S' ? a.z1 + HW : a.z0 - HW;
    opening(sideA === 'E' || sideA === 'W' ? 'v' : 'h', c, t, half, kind, od);
    resBox(a, sideA, t, half); resBox(b, sideB, t, half);
    return c;
  };
  const mkDoor = (name, state, o2 = {}) => ({ id: uid('e'), name, state, ...o2 });
  const dArch = mkDoor('Arco', 'open');
  link(A, 'W', Alc, 0, 'arch');
  const D1 = mkDoor('Porta do corpo da guarda', 'closed', { doorType: null });
  link(A, 'E', C1, 0, 'door', { door: D1 });
  const D2 = mkDoor('Grade da galeria (trancada)', 'locked', { doorType: 'gate' });
  link(C1, 'E', G, 0, 'door', { door: D2 });
  const D3 = mkDoor('Grade do corredor (trancada)', 'locked', { doorType: 'gate' });
  link(G, 'E', C2, 0, 'door', { door: D3 });
  link(C2, 'E', C, 0, 'arch');
  const D4 = mkDoor('Portão do poço (selado)', 'locked', { doorType: 'gate', sealed: true });
  link(C, 'S', C3, C.cx, 'door', { door: D4 });
  link(C3, 'S', D, C.cx, 'arch');
  void dArch;
  for (const cv of cells) {
    const t = cv.x0 + 1.8, side = cv.side < 0 ? 'S' : 'N';
    const dd = mkDoor(`Porta da ${cv.label.toLowerCase()}`, 'closed', { doorType: 'gate', half: 0.7 });
    cv.door = dd;
    link(cv, side, G, t, 'door', { door: dd, half: 0.7 });
    // o vão na linha da galeria: resBox acima reservou a célula; reserva também o lado da galeria (sem uso de móveis ali)
  }

  /** escreve as paredes; os vãos viram verga (parede acima da porta) + as portas */
  const wallExtra = { climb: false };
  const ents = B.ents;
  const wallEnt = (o2, c, lo, hi, h, bottom = 0, name = 'Parede da masmorra') => {
    if (hi - lo < 0.02 || h <= 0.02) return;
    const a = o2 === 'h' ? [lo, c] : [c, lo], b = o2 === 'h' ? [hi, c] : [c, hi];
    B.wall(a, b, { height: r3(h), bottom, thickness: WT, material: WET, color: '#a39f97', name, extra: wallExtra });
  };
  const subtract = (ivs, cut) => { let out = ivs; for (const [lo, hi] of cut) { const n = []; for (const [a, b] of out) { if (hi <= a || lo >= b) { n.push([a, b]); continue; } if (lo > a) n.push([a, lo]); if (hi < b) n.push([hi, b]); } out = n; } return out; };
  for (const l of lines.values()) {
    const ivs = l.ivs.slice().sort((p, q) => q.h - p.h);
    const placed = [], pieces = [];
    for (const iv of ivs) {
      for (const [lo, hi] of subtract([[iv.lo, iv.hi]], placed)) pieces.push({ lo, hi, h: iv.h });
      placed.push([iv.lo, iv.hi]);
    }
    const cuts = l.ops.map(p => [p.t - p.half, p.t + p.half]);
    for (const pc of pieces) for (const [lo, hi] of subtract([[pc.lo, pc.hi]], cuts)) wallEnt(l.o, l.c, lo, hi, pc.h);
    for (const p of l.ops) {
      const host = pieces.find(pc => p.t >= pc.lo && p.t <= pc.hi);
      if (host && host.h - p.h > 0.05) wallEnt(l.o, l.c, p.t - p.half, p.t + p.half, host.h - p.h, p.h, 'Verga da masmorra');
    }
  }
  // portas e soleiras
  for (const d of doors) {
    const x = d.o === 'v' ? d.c : d.t, z = d.o === 'v' ? d.t : d.c;
    B.prop('floor', x, 0.0215, z, 0, { name: 'Piso (soleira)', collider: 'none', surface: 'stone', params: { w: d.o === 'v' ? WT + 0.02 : d.half * 2, d: d.o === 'v' ? d.half * 2 : WT + 0.02, thickness: 0.1, material: WET } });
    if (d.kind !== 'door') continue;
    const dd = d.od.door, hf = d.half;
    const a = d.o === 'v' ? [d.c, d.t - hf] : [d.t - hf, d.c], b = d.o === 'v' ? [d.c, d.t + hf] : [d.t + hf, d.c];
    const extra = { id: dd.id, ...(dd.sealed ? { noPick: true, indestructible: true } : {}) };
    const de = B.door(a, b, { height: DOOR_H, state: dd.state, name: dd.name, doorType: dd.doorType || undefined, color: '#4a3320', extra });
    doorEnts[dd.id] = de;
  }

  // ---------------------------------------------------------------- pisos e tetos (abóbadas)
  // V9: o sorteio antigo das câmaras continua sendo consumido (o resto do mapa sai igual pela mesma semente)
  const floorMat = v => { if (v.type === 'chamber') R.chance(0.5); return WET; };
  for (const v of vols) {
    B.prop('floor', v.cx, 0.02, v.cz, 0, { name: `Piso (${v.label || v.id})`, collider: 'none', surface: 'stone', params: { w: r3(v.w), d: r3(v.d), thickness: 0.1, material: floorMat(v) } });
    if (v.type === 'corridor') {
      const len = v.vertical ? v.d : v.w;
      B.prop('dng-vault', v.cx, 0, v.cz, v.vertical ? PI / 2 : 0, { name: 'Abóbada (teto)', collider: 'none', surface: 'stone', params: { len: r3(len), w: 3, spring: 2.0, crown: v.h, step: 4, mat: WET }, extra: { climb: false, castShadow: false } });
    } else {
      B.prop('dng-chamber-vault', v.cx, 0, v.cz, 0, { name: 'Abóbada (teto)', collider: 'none', surface: 'stone', params: { w: r3(v.w), d: r3(v.d), rise: v.rise, h: v.h, step: 4, mat: WET }, extra: { climb: false, castShadow: false } });
    }
  }

  // ---------------------------------------------------------------- ajudantes de colocação
  const wp = (v, side, t, d) => side === 'N' ? [v.cx + t, v.z0 + d, 0] : side === 'S' ? [v.cx + t, v.z1 - d, PI] : side === 'W' ? [v.x0 + d, v.cz + t, PI / 2] : [v.x1 - d, v.cz + t, -PI / 2];
  const nrm = side => side === 'N' ? [0, 1] : side === 'S' ? [0, -1] : side === 'W' ? [1, 0] : [-1, 0];
  const put = (v, id, x, z, rot = 0, op = {}) => {
    if (!op.free && !v.occ.take(id, x, z, rot, op.pad ?? 0.1)) return null;
    return B.item(id, x, op.y || 0, z, rot, op);
  };
  /** item encostado numa parede (virado para dentro) */
  const onWall = (v, side, t, id, op = {}) => {
    const bx = itemBox(id, 0, 0, 0), depth = (bx.z1 - bx.z0) / 2 + 0.06;
    const [x, z, rot] = wp(v, side, t, op.d ?? depth);
    return put(v, id, x, z, rot, op);
  };
  const torchIds = [];
  /** tocha de parede (chama emissiva); `real` acrescenta a luz real quente (1900 K) */
  const torch = (v, side, t, op = {}) => {
    const [x, z, rot] = wp(v, side, t, 0.05), [nx, nz] = nrm(side), y = op.y || 0;
    B.item('torch-wall', x, y, z, rot, {});
    if (op.real && lights) {
      const l = B.light(x + nx * 0.5, y + 2.1, z + nz * 0.5, { kelvin: 1900, intensity: op.intensity ?? 4, distance: op.distance ?? 9, animation: 'flicker', castShadow: !!op.shadow, name: `Tocha (${v.label || v.id})` });
      if (l) torchIds.push(l);
    }
  };
  const nPillar = (v, x, z, seed) => {
    const top = r3(ceilY(v, z) - 0.04);
    if (!v.occ.take('dng-pillar', x, z, 0, 0.1)) return null;
    return B.item('dng-pillar', x, 0, z, 0, { params: { h: top, broken: false, seed, mat: WET }, collider: 'box' });
  };
  const free = (v, m = 1.3) => { // ponto livre aleatório dentro do volume
    for (let k = 0; k < 30; k++) {
      const x = R.range(v.x0 + m, v.x1 - m), z = R.range(v.z0 + Math.min(m, v.d / 2 - 0.2), v.z1 - Math.min(m, v.d / 2 - 0.2));
      if (v.occ.free({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4 })) return [x, z];
    }
    return null;
  };
  const drip = (v, x, z) => { if (v.occ.take('dng-drip', x, z, 0, 0)) B.item('dng-drip', x, 0, z, 0, { params: { y: r3(ceilY(v, z)), every: R.range(3, 6) } }); };
  const rats = (v, n, rr = 1.2) => { for (let i = 0; i < n; i++) { const p = free(v, rr + 0.5); if (p) B.item('dng-rat', p[0], 0, p[1], R.range(0, 6), { params: { r: rr, seed: R.int(1, 999) } }); } };
  const grate = (v, x, z, withLight = true) => {
    B.item('dng-grate-light', x, 0, z, 0, { params: { h: r3(ceilY(v, z)), r: 0.55 } });
    if (withLight && lights) { const l = B.light(x, ceilY(v, z) - 1.6, z, { color: COLD, intensity: 2.2, distance: 8, name: `Facho frio (${v.label || v.id})` }); if (l) torchIds.push(l); }
  };
  const lore = (v, x, z, title, text, icon = '📜') => B.note(x, z, { name: title, title, text, icon, hidden: false });
  const keyItem = (name, doorId, desc) => ({ id: uid('it'), kind: 'key', name, icon: '🗝️', qty: 1, weight: 0.05, desc, data: { doorIds: [doorId] } });
  const crateWith = (v, x, z, rot, name, items) => {
    const cid = uid('e');
    const e = put(v, 'crate-wood', x, z, rot, { name, extra: { id: cid, inventory: { slots: 8, items } } });
    return e ? cid : null;
  };
  const dressingOf = v => {
    const hw = v.w / 2, hd = v.d / 2, dec = v.dec;
    const mossSides = R.shuffle(['N', 'S', 'W', 'E']).slice(0, v.type === 'cell' ? 1 : v.type === 'corridor' ? 2 : 3);
    for (const s of mossSides) {
      const len = Math.min((s === 'N' || s === 'S' ? v.w : v.d) - 1, R.range(2, 4.5)), off = R.range(-0.4, 0.4) * ((s === 'N' || s === 'S' ? v.w : v.d) - len);
      if (s === 'N') dec.moss.push([off - len / 2, -hd, off + len / 2, -hd, 0, 1]);
      else if (s === 'S') dec.moss.push([off - len / 2, hd, off + len / 2, hd, 0, -1]);
      else if (s === 'W') dec.moss.push([-hw, off - len / 2, -hw, off + len / 2, 1, 0]);
      else dec.moss.push([hw, off - len / 2, hw, off + len / 2, -1, 0]);
    }
    if (v.type !== 'cell') dec.flags.push([-hw + 0.1, -hd + 0.1, hw - 0.1, hd - 0.1]);
    if (v.type === 'corridor') dec.drains.push(v.vertical ? [0, -hd + 0.3, 0, hd - 0.3] : [-hw + 0.3, 0, hw - 0.3, 0]);
    else if (v.type === 'chamber') dec.drains.push([-hw + 1.2, hd - 1.2, hw - 1.2, hd - 1.2]);
    for (let i = 0; i < (v.type === 'chamber' ? 3 : v.type === 'corridor' ? 2 : 1); i++) dec.puddles.push([R.range(-hw + 1, hw - 1), R.range(-hd + 0.8, hd - 0.8), R.range(0.3, 0.6)]);
    if (v.type !== 'corridor') {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (R.chance(0.7)) {
        const y = v.h - 0.06, s = R.range(0.5, 1.0);
        dec.webs.push([sx * (hw - 0.03), y, sz * (hd - 0.05), sx > 0 ? PI : 0, s]);
        if (R.chance(0.6)) dec.webs.push([sx * (hw - 0.05), y, sz * (hd - 0.03), sz > 0 ? PI / 2 : -PI / 2, s * 0.8]);
      }
    } else {
      for (const sx of [-1, 1]) if (R.chance(0.6)) dec.webs.push([v.vertical ? 0 : sx * (hw - 0.05), 1.95, v.vertical ? sx * (hd - 0.05) : -1.45, v.vertical ? PI / 2 : sx > 0 ? PI : 0, R.range(0.4, 0.7)]);
    }
    const dp = { seed: R.int(1, 9999), mat: WET, moss: dec.moss, flags: dec.flags, drains: dec.drains, webs: dec.webs, puddles: dec.puddles };
    B.prop('dng-dressing', v.cx, 0, v.cz, 0, { name: 'Musgo, canaletas e teias', collider: 'none', surface: 'stone', params: dp, extra: { castShadow: false } });
  };

  // ================================================================ ZONA A — posto de guarda + escada
  {
    const v = A;
    nPillar(v, -2.6, -2.6, 1); nPillar(v, -2.6, 2.6, 2); // junto da escada
    torch(v, 'W', -2.6, { real: true, shadow: true }); torch(v, 'W', 2.6, { real: true });
    torch(v, 'N', 2.2); torch(v, 'S', 2.2);
    put(v, 'table-long', 1.0, -1.9, 0, { name: 'Mesa do corpo da guarda' });
    for (const [x, z, r] of [[0.1, -0.7, PI], [1.9, -0.7, PI]]) put(v, 'stool', x, z, r, {});
    put(v, 'stool', 3.0, -1.9, -PI / 2, {});
    onWall(v, 'N', -1.2, 'weapon-rack');
    const kc = crateWith(v, 3.1, -3.1, 0.2, 'Caixote do carcereiro', [keyItem('Chave da galeria', D2.id, 'Pesada, de ferro escuro. Abre a grade da galeria de celas.'), { id: uid('it'), name: 'Tocha apagada', icon: '🔥', qty: 2, description: '' }]);
    void kc;
    put(v, 'barrel-wine', 3.2, 2.9, 0, {}); put(v, 'dng-barrel-broken', 2.3, 3.2, 0.6, {});
    put(v, 'dng-skeleton', -0.4, 3.5, PI, { params: { pose: 'sit' }, name: 'Guarda esquecido' });
    onWall(v, 'N', 2.9, 'dng-keyring', { d: 0.02, y: 0, free: true });
    onWall(v, 'S', -2.3, 'dng-crate-moldy');
    drip(v, 1.8, 1.9);
    lore(v, 0.9, -1.9, 'Diário do carcereiro', 'A chave da galeria fica no caixote junto à parede norte. A segunda chave, a do corredor, ficou com o último prisioneiro: não consegui voltar para buscá-la. O portão do poço só abre pela alavanca da sala de interrogatório.', '📖');
    rats(v, 1, 1.0);
    // escada de pedra (cenário) no corredor curto a oeste, com tochas e portão lacrado
    B.item('dng-stairs', -4.5, 0, 0, 0, { params: { mat: 'stone-wet' } });
    B.item('dng-bars', -8.25, 1.6, 0, PI / 2, { params: { w: 2.9, h: 1.85 }, name: 'Portão lacrado da superfície', collider: 'box' });
    for (const s of ['N', 'S']) torch(Alc, s, -5.3 - Alc.cx, { real: s === 'N', intensity: 3.4, distance: 8 }); // tochas da escada (1 luz real na escada)
    lore(v, -7.7, 0.0, 'Portão lacrado', 'O portão no alto da escada foi lacrado com ferro e chumbo pelo lado de fora. Ninguém sai por aqui.', '🚪');
    drip(Alc, -5.3, 0.9);
    dressingOf(v); dressingOf(Alc);
  }

  // corredor da guarda
  {
    const v = C1;
    torch(v, 'N', -1.0, { real: true, intensity: 3.2, distance: 8 }); torch(v, 'S', 1.0);
    drip(v, v.cx + 1.2, -0.5); rats(v, 1, 0.8);
    put(v, 'dng-rubble', v.cx - 1.5, 0.4, 0, { params: { seed: 3, r: 0.7, mat: 'stone-wet' }, free: true });
    dressingOf(v);
  }

  // ================================================================ ZONA B — galeria de celas
  {
    const v = G;
    for (let i = 0; i < nCell; i++) {
      const x = gx0 + 4 * i + 3.8; // junto das divisórias (entre as portas das celas)
      if (i < nCell - 1) { torch(v, 'N', x - v.cx, { real: i === 0 }); torch(v, 'S', x - v.cx, { real: i === nCell - 2, shadow: false }); }
    }
    grate(v, v.cx, 0, true);
    drip(v, v.x0 + 3.0, 0.4); drip(v, v.x1 - 2.8, -0.4);
    rats(v, 2, 0.9);
    const key2 = keyItem('Chave do corredor', D3.id, 'Pequena, de bronze. Abre a grade do corredor depois da galeria.');
    // chave do corredor: no caixote de uma cela (a escolhida pela semente)
    const keyCell = pick(cells.filter(c => c.num <= 4));
    for (const cv of cells) {
      const sd = cv.side < 0 ? 'N' : 'S', back = cv.side < 0 ? 'N' : 'S';
      void sd;
      // cela: o fundo (parede oposta à porta) é a parede norte das celas N e a sul das celas S
      const [sx, sz, srot] = wp(cv, back, 0, 0.12);
      onWall(cv, back, -0.8, 'dng-shackles', { d: 0.03, y: 0, free: true, collider: 'none' });
      put(cv, 'dng-straw', cv.cx + 0.7, cv.cz + (cv.side < 0 ? -0.4 : 0.4), R.range(0, 3), { params: { seed: cv.num, w: 1.8, d: 1.2 }, free: true });
      put(cv, 'dng-bucket', cv.x1 - 0.5, cv.cz + (cv.side < 0 ? 1.1 : -1.1), 0, { params: { tipped: R.chance(0.3) }, free: true });
      put(cv, 'dng-bowls', cv.x0 + 0.7, cv.cz + (cv.side < 0 ? 0.4 : -0.4), R.range(0, 3), { free: true });
      B.item('dng-chain', cv.cx - 0.6, ceilY(cv, cv.cz) - 0.04, cv.cz + (cv.side < 0 ? -1.0 : 1.0), 0, { params: { len: 1.5, hook: true }, free: true });
      if (R.chance(0.55)) put(cv, 'dng-skeleton', cv.cx - 0.3, cv.cz + (cv.side < 0 ? -0.7 : 0.7), R.chance(0.5) ? 0 : PI / 2, { params: { pose: R.chance(0.7) ? 'lie' : 'sit' }, name: 'Prisioneiro esquecido', free: true });
      void sx; void sz; void srot;
      if (cv === keyCell) crateWith(cv, cv.x1 - 0.55, cv.cz + (cv.side < 0 ? -1.15 : 1.15), 0.1, 'Caixote da cela', [key2]);
      if (cv.num === 1 || R.chance(0.3)) lore(cv, cv.cx + 0.1, cv.cz, `Rabiscos na ${cv.label.toLowerCase()}`, `Dias riscados na pedra: ${R.int(18, 90)} traços. Alguém escondeu a chave pequena de bronze num caixote de uma das primeiras celas.`, '✍️');
      dressingOf(cv);
    }
    dressingOf(v);
  }
  { const v = C2; torch(v, 'N', 0, { real: true, intensity: 3.2, distance: 8 }); drip(v, v.cx, 0.5); put(v, 'dng-rubble', v.cx + 1.1, -0.5, 0, { params: { seed: 7, r: 0.6, mat: 'stone-wet' }, free: true }); dressingOf(v); }

  // ================================================================ ZONA C — interrogatório e alquimia
  {
    const v = C;
    const pc = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (const [sx, sz] of pc) if (o.size !== 'small' || (sx > 0 && sz !== 0)) nPillar(v, v.cx + sx * (v.w / 2 - 1.0), v.cz + sz * (v.d / 2 - 1.1), 10 + sx + sz * 2);
    torch(v, 'N', -3.0, { real: true, shadow: true }); torch(v, 'N', 3.0, { real: true }); torch(v, 'E', 0); torch(v, 'W', -3.4); torch(v, 'W', 3.4);
    put(v, 'dng-rack', v.cx - 0.8, v.cz - 1.4, 0, { name: 'Potro' });
    const cageZ = v.cz + 1.7, cageX = v.cx + 2.3;
    if (v.occ.take('dng-cage-hang', cageX, cageZ, 0, 0.1)) B.item('dng-cage-hang', cageX, 0, cageZ, 0.4, { params: { ch: r3(ceilY(v, cageZ) - 0.05) }, name: 'Jaula suspensa', collider: 'box' });
    onWall(v, 'N', 0, 'dng-alchemy', { name: 'Bancada de alquimia' });
    onWall(v, 'E', 2.6, 'dng-shelf-vials', { name: 'Estante de frascos' });
    onWall(v, 'E', -2.6, 'dng-shelf-vials', { name: 'Estante de frascos' });
    onWall(v, 'W', Math.max(2.9, v.d / 2 - 1.3), 'dng-instruments', { name: 'Bancada de instrumentos' });
    onWall(v, 'N', -3.6 - (v.w > 9 ? 0.6 : 0), 'dng-shackles', { d: 0.03, free: true, collider: 'none' });
    onWall(v, 'N', 3.7, 'dng-shackles', { d: 0.03, free: true, collider: 'none' });
    B.item('dng-chain', v.cx - 0.8 + 0.6, ceilY(v, v.cz - 1.4) - 0.04, v.cz - 1.4, 0, { params: { len: 1.5, hook: true }, free: true });
    B.item('dng-chain', v.cx - 0.8 - 0.6, ceilY(v, v.cz - 1.4) - 0.04, v.cz - 1.4, 0, { params: { len: 1.1, hook: true }, free: true });
    put(v, 'blood-pool', cageX - 0.3, cageZ + 0.2, 0, { free: true });
    put(v, 'skull-pile', v.x1 - 1.3, v.z1 - 1.2, 0, {});
    put(v, 'dng-bucket', v.cx - 2.7, v.cz + 0.2, 0, { params: { tipped: true }, free: true });
    put(v, 'barrel-wine', v.x0 + 0.7, v.z1 - 0.8, 0, {}); put(v, 'dng-barrel-broken', v.x0 + 1.9, v.z1 - 0.9, 1.0, {});
    grate(v, v.cx + 1.2, v.cz, true);
    drip(v, v.cx - 3.6, v.cz + 1.0); drip(v, v.x1 - 1.6, v.cz - 0.8);
    rats(v, 2, 1.4);
    // alavanca do portão do poço (parede sul, junto da saída)
    B.prop('lever', v.cx + 2.6, 0.02, v.z1 - 0.8, PI, { name: 'Alavanca do portão do poço', collider: 'box', extra: { interact: { type: 'lever', state: 'off', sound: 'lever', links: [{ targetId: D4.id, action: 'open', when: 'on' }] } } });
    lore(v, v.cx - 1.4, v.cz + 0.6, 'Anotações do inquisidor', 'O portão do poço só se levanta pela alavanca da parede sul. Depois do corredor está a cripta; o que a guarda é pior do que a sala em que você está.', '📜');
    dressingOf(v);
  }
  // corredor da cripta
  { const v = C3; torch(v, 'W', 0, { real: false }); torch(v, 'E', 1.2); drip(v, v.cx + 0.5, v.cz); put(v, 'dng-rubble', v.cx - 0.6, v.cz + 1.3, 0, { params: { seed: 9, r: 0.6, mat: 'stone-wet' }, free: true }); dressingOf(v); }

  // ================================================================ ZONA D — cripta com poço
  {
    const v = D;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) nPillar(v, v.cx + sx * 3.0, v.cz + sz * (v.d > 10 ? 3.6 : 2.4), 30 + sx + sz * 2);
    if (v.occ.take('dng-well', v.cx, v.cz, 0, 0.1)) B.item('dng-well', v.cx, 0, v.cz, 0, { params: { depth: 6 }, name: 'Poço fundo', collider: 'box' });
    torch(v, 'W', -2.4, { real: true, shadow: true }); torch(v, 'E', 2.4); torch(v, 'N', 3.5); torch(v, 'S', -3.5);
    grate(v, v.cx, v.cz, true);
    const nS = o.size === 'small' ? 2 : 3;
    for (let i = 0; i < nS; i++) {
      const t = (i - (nS - 1) / 2) * (v.d > 10 ? 3.0 : 2.6);
      onWall(v, 'W', t, i % 2 ? 'coffin' : 'sarcophagus', { name: i % 2 ? 'Caixão' : 'Sarcófago' });
      onWall(v, 'E', t + 0.5, i % 2 ? 'sarcophagus' : 'coffin', { name: i % 2 ? 'Sarcófago' : 'Caixão' });
    }
    put(v, 'skull-pile', v.x0 + 1.2, v.z1 - 1.1, 0, {}); put(v, 'candelabra', v.x1 - 1.2, v.z0 + 1.2, 0, {});
    put(v, 'dng-skeleton', v.cx + 0.5, v.cz - 2.4, R.range(0, 6), { params: { pose: 'lie' }, name: 'Ossada junto ao poço', free: true });
    put(v, 'dng-crate-moldy', v.x0 + 0.8, v.z0 + 0.8, 0.3, {});
    put(v, 'dng-rubble', v.x1 - 1.2, v.z1 - 1.5, 0, { params: { seed: 12, r: 0.9, mat: 'stone-wet' }, free: true });
    for (let i = 0; i < 2; i++) { const p = free(v, 2.0); if (p) B.item('dng-root', p[0], r3(ceilY(v, p[1]) - 0.02), p[1], 0, { params: { len: r3(Math.min(3.4, ceilY(v, p[1]) - 0.5)), seed: i + 5 }, free: true }); }
    drip(v, v.cx + 2.2, v.cz + 1.2); drip(v, v.cx - 2.4, v.cz - 0.8);
    rats(v, 2, 1.4);
    const chestId = uid('e');
    B.prop('chest', v.cx, 0.02, v.z1 - 0.8, PI, { name: 'Baú da cripta', extra: { id: chestId, interact: { type: 'chest', state: 'closed', items: [{ id: uid('it'), name: 'Moedas de ouro', icon: '🪙', qty: R.int(120, 420), description: '' }, { id: uid('it'), name: 'Poção de cura maior', icon: '🧪', qty: 2, description: 'Cura 4d4 + 4 PV.' }, { id: uid('it'), name: 'Relicário do carcereiro', icon: '🏺', qty: 1, description: 'Pesa mais do que parece.' }] } } });
    lore(v, v.cx + 1.3, v.cz + 2.0, 'Inscrição no poço', 'Aqui terminam os que desceram. Quem chegou até aqui merece o que o carcereiro guardou.', '🕳️');
    dressingOf(v);
  }

  // ---------------------------------------------------------------- V9 (5.10): um item a cada 4–6 m nos corredores
  // RNG próprio e no fim: não muda o que veio antes. Lados alternados; nada onde já há porta ou móvel (v.occ).
  {
    const R5 = makeRng(`${o.seed}-f5-modular`);
    const KINDS = ['root', 'chain', 'rubble', 'bones', 'barrel', 'crate', 'bucket', 'drip'];
    let bag = [];
    const next = () => { if (!bag.length) bag = R5.shuffle(KINDS); return bag.pop(); };
    let turn = 0;
    for (const v of [Alc, C1, G, C2, C3]) {
      const len = v.vertical ? v.d : v.w, n = Math.max(1, Math.round(len / 5));
      const items = [], solid = [];
      for (let k = 0; k < n; k++) {
        const kind = next(), mid = -len / 2 + (k + 0.5) * (len / n);
        let done = false;
        for (let tries = 0; tries < 10 && !done; tries++) {
          const side = (v.vertical ? ['W', 'E'] : ['N', 'S'])[(turn + (tries > 6 ? 1 : 0)) % 2];
          const t = clamp(mid + (tries ? R5.range(-1.8, 1.8) : 0), -len / 2 + 0.7, len / 2 - 0.7);
          const half = kind === 'rubble' || kind === 'bones' ? 0.5 : 0.35;
          const off = kind === 'root' || kind === 'chain' || kind === 'drip' ? 0.9 : half + 0.08;
          const [x, z] = wp(v, side, t, off);
          const rot = v.vertical ? PI / 2 : 0;
          const box = { x0: x - half, x1: x + half, z0: z - half, z1: z + half };
          if (kind !== 'root' && kind !== 'chain' && !v.occ.free(box)) continue;
          const at = (id, y, r, params) => items.push([id, r3(x - v.cx), r3(y), r3(z - v.cz), r3(r), params]);
          const block = id => { const [hw, hd, h] = DUNGEON_SOLID[id]; solid.push([r3(x - v.cx), r3(z - v.cz), hw, hd, 0, h]); v.occ.add(box); };
          if (kind === 'root') at('pack:dng-root', v.h - 0.55, R5.range(0, 6.28), { len: 1.2, seed: R5.int(1, 9) });
          else if (kind === 'chain') at('pack:dng-chain', v.h - 0.4, rot, { len: 1.1, hook: true });
          else if (kind === 'rubble') at('pack:dng-rubble', 0, R5.range(0, 6.28), { r: 0.45, seed: R5.int(1, 9), mat: WET });
          else if (kind === 'bones') at('pack:dng-skeleton', 0.01, rot + (R5.chance(0.5) ? PI : 0), { pose: 'lie' });
          else if (kind === 'barrel') { at('pack:dng-barrel-broken', 0, R5.range(0, 6.28), {}); block('pack:dng-barrel-broken'); }
          else if (kind === 'crate') { at('pack:dng-crate-moldy', 0, rot, {}); block('pack:dng-crate-moldy'); }
          else if (kind === 'bucket') at('pack:dng-bucket', 0, R5.range(0, 6.28), { tipped: R5.chance(0.4) });
          else B.item('dng-drip', x, 0, z, 0, { params: { y: r3(v.h - 0.2), every: r3(R5.range(3, 6)) } });
          if (kind === 'rubble' || kind === 'bones' || kind === 'bucket') v.occ.add(box);
          done = true;
        }
        turn++;
      }
      if (items.length) B.prop('pack:dng-fill', v.cx, 0, v.cz, 0, { name: 'Enchimento do corredor', collider: 'none', surface: 'stone', params: { items, solid }, extra: { castShadow: false, climb: false, liftable: false, indestructible: true } });
    }
  }

  // ---------------------------------------------------------------- anti-burla, reverb, cena
  const entsAll = B.ents;
  sealWalls(entsAll);
  const xs = vols.flatMap(v => [v.x0, v.x1]), zs = vols.flatMap(v => [v.z0, v.z1]);
  const minX = Math.min(...xs) - 4, maxX = Math.max(...xs) + 4, minZ = Math.min(...zs) - 4, maxZ = Math.max(...zs) + 4;
  const size = Math.ceil(Math.max(maxX - minX, maxZ - minZ));
  entsAll.push(createEntity('reverb', { name: 'Eco da masmorra', position: [r3((minX + maxX) / 2), 0, r3((minZ + maxZ) / 2)], size: [r3(maxX - minX), 6, r3(maxZ - minZ)], preset: 'cave', wet: 0.5, groupId: gid }));
  void ents; void clamp; void doorEnts;
  return {
    entities: entsAll,
    zones: [{ id: 'A', name: A.label }, { id: 'B', name: G.label }, { id: 'C', name: C.label }, { id: 'D', name: D.label }],
    scene: {
      name: 'Masmorra modular',
      environment: { sky: false, skyPreset: 'night', timeOfDay: 23, ambient: 0.16, fog: { enabled: true, color: FOG, density: 0.022, height: 3.2, falloff: 0.5, noise: 0.6 } },
      vision: { fogOfWar: true, globalLight: false },
      weather: { type: 'dust', intensity: 0.12 },
      background: { color: '#080b0e' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: Math.floor((minX + maxX) / 2 - size / 2), minZ: Math.floor((minZ + maxZ) / 2 - size / 2), size },
      climbDefault: 0,
    },
  };
}

registerMapType({
  id: 'dungeon-modular', label: 'Masmorra modular (abóbadas)', icon: '🏰', cat: 'mapa',
  desc: 'Masmorra de verdade com corredores e câmaras abobadadas, 4 zonas encadeadas por portas e chaves (posto de guarda e escada, galeria de celas, interrogatório e alquimia, cripta com poço), tochas, teias, ratos e fachos frios; paredes não escaláveis e teto real',
}, genDungeonModular);
