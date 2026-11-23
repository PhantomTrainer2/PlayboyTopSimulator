// Regras de destruição compartilhadas entre cliente e servidor (sem dependências):
// PV de portas/janelas, perfil de inflamabilidade/explosão dos objetos, andares e geometria 2D.

export const FLOOR_H = 3;
export const DECAL_MAX = 1400;  // decalques persistentes por cena (V5, 84: mais sangue; ao encher, os antigos se fundem — server/mods/destruction.js)
export const WOUND_MAX = 10;    // ferimentos por token

/** Tipos de decalque (índice salvo na lista da camada). */
export const DECAL = { SPLAT: 0, DROPS: 1, POOL: 2, SMEAR: 3, SCORCH: 4, GLASS: 5, ASH: 6, SPLINTERS: 7, STREAK: 8, GORE: 9 };
/** Tipos de decalque que são sangue (secam e escurecem; somem com "esconder sangue"). */
export const isBloodDecal = t => t <= 3 || t === 8 || t === 9;

// ---------------------------------------------------------------- materiais
const WOODY = /wood|plank|parquet|madeira|t[aá]bua|thatch|palha/i;
const METAL = /metal|rusty|iron|ferro|steel|a[cç]o/i;
export function materialClass(m) {
  const s = String(m || '');
  if (WOODY.test(s)) return 'wood';
  if (METAL.test(s)) return 'metal';
  if (/glass|vidro/i.test(s)) return 'glass';
  return 'stone';
}

/** Multiplicador de dano por tipo × material (fogo queima madeira, quase não afeta pedra...). */
const VS = {
  wood: { fogo: 1.6, perfurante: 0.6, cortante: 0.9, contundente: 1.1, explosao: 1.3 },
  metal: { fogo: 0.15, perfurante: 0.45, cortante: 0.3, contundente: 0.6, explosao: 1 },
  stone: { fogo: 0.1, perfurante: 0.35, cortante: 0.2, contundente: 0.8, explosao: 1.2 },
  glass: { fogo: 1, perfurante: 1, cortante: 1, contundente: 1.5, explosao: 2 },
  cloth: { fogo: 2, perfurante: 0.5, cortante: 1.2, contundente: 0.5, explosao: 1.2 },
  plastic: { fogo: 1.4, perfurante: 0.8, cortante: 0.8, contundente: 0.9, explosao: 1.2 },
};
export function typeMul(cls, type) { return VS[cls]?.[type] ?? 1; }

// ---------------------------------------------------------------- portas e janelas
const DOOR_HP = { wood: 25, metal: 70, stone: 90, glass: 6 };
export function doorMaxHp(e) {
  if (typeof e.maxHp === 'number' && e.maxHp > 0) return e.maxHp;
  let hp = DOOR_HP[materialClass(e.material || 'wood')] ?? 25;
  if (e.reinforced) hp *= 2;
  return hp;
}
export function windowMaxHp(e) { return e.glassMaxHp ?? (e.reinforced ? 12 : 3); }
/** PV da moldura (depois do vidro quebrado): ao zerar, a janela inteira é destruída. */
export function windowFrameMaxHp(e) { return e.frameMaxHp ?? (materialClass(e.material || 'wood') === 'metal' ? 30 : 10); }

/** Porta/janela (a,b) está no vão desta parede? (mesmo andar, colinear e dentro do segmento) */
export function onWall(o, w) {
  if (!o?.a || !o?.b || !w?.a || !w?.b) return false;
  if (Math.abs((o.bottom || 0) - (w.bottom || 0)) > 0.6) return false;
  const tol = Math.max(0.12, (w.thickness ?? 0.2) / 2 + 0.08);
  return segDist(o.a[0], o.a[1], w.a, w.b) <= tol && segDist(o.b[0], o.b[1], w.a, w.b) <= tol;
}

// ---------------------------------------------------------------- objetos: inflamável / explosivo
const EXPLOSIVES = [
  [/propan|botij|gas-?tank|cilindro de g[aá]s|g[aá]s de cozinha/i, { radius: 7, power: 30, fuse: 4 }],
  [/explosiv|\btnt\b|dinamit|dynamite|p[oó]lvora|powder-?keg/i, { radius: 6.5, power: 28, fuse: 2 }],
  [/gas-?pump|bomba de (g[aá]s|combust)/i, { radius: 8, power: 34, fuse: 5 }],
  [/gas-?can|gal[aã]o|jerry|fuel|combust[ií]vel|gasolina|oil-?drum|tambor de [oó]leo|barril de [oó]leo/i, { radius: 4.5, power: 18, fuse: 3 }],
  [/^veh:|modern-car|police-car|pack:van\b|pickup|motorcycle|\bcarro\b|\bmoto\b|caminh[aã]o|helic[oó]pter|helicopter/i, { radius: 6.5, power: 28, fuse: 7, vehicle: true }],
];
const NONFLAM = /anvil|bigorna|fridge|geladeira|stove|fog[aã]o|washing|lavar|bathtub|banheira|toilet|privada|sink|\bpia\b|vending|locker|server-rack|filing|traffic|sem[aá]foro|streetlight|poste|hydrant|hidrante|mailbox|fence-iron|chainlink|cage|jaula|chain|corrente|iron|ferro|statue|est[aá]tua|pillar|pilar|column|coluna|tomb|l[aá]pide|\brock|rocha|pedra|boulder|\bwell\b|po[cç]o|altar|sarcophag|portcullis|prison|spike|crystal|cristal|marble|m[aá]rmore|metal|microwave|cauldron|caldeir|brazier|braseiro|armor|armadura|iron-maiden|bones|ossos|skull|cr[aâ]nio|blood|sangue|occult|ritual|campfire|fogueira|candle|vela|torch|tocha|lamp|l[aâ]mpada|grave|cova|treasure|tesouro|car-wreck|sucata|water|[aá]gua|mirror|espelho|glass|vidro/i;
const FLAM = [
  // V5 (47): arbusto queima até sobrar o esqueleto preto dos galhos (não vira cinza e some)
  [/pack:bush\b/i, 0.9, 32, 'wood', 8],
  [/hay|feno|palha|straw|sack|saco|\brug\b|tapete|banner|bandeira|tent|tenda|curtain|cortina|paper|papel|book|livro|bookshelf|estante|mattress|colch|cloth|tecido|basket|cesto|reeds|junco|bush|arbusto|fern|samambaia|flowers|flores|grass|thatch|scroll|pergaminho/i, 1, 25, 'cloth', 8],
  [/bed|cama|sofa|sof[aá]|armchair|poltrona|wardrobe|guarda|coffin|caix[aã]o|\bcart\b|carro[cç]a|market|barraca|tavern-bar|balc[aã]o|crate|caixote|barrel|barril|\bkeg\b|wood|madeira|table|mesa|chair|cadeira|bench|banco|stool|banqueta|desk|escrivaninha|shelf|prateleira|cabinet|arm[aá]rio|nightstand|criado|dresser|c[oô]moda|counter|\blog\b|tronco|stump|toco|tree|[aá]rvore|cross-wood|weapon-rack|throne|trono|fence|cerca|pallet|palete|ladder|tv-stand|torture-table|stall|potted|plant|planta/i, 0.6, 60, 'wood', 15],
  [/plastic|pl[aá]stico|office-chair|trash|lixo|dumpster|ca[cç]amba|mannequin|manequim|\btv\b|computer|computador|whiteboard|body-bag|wheelchair|stretcher|maca|hospital-bed|phone-booth|bus-stop/i, 0.35, 45, 'plastic', 12],
];

const _profiles = new Map();
/** Perfil de destruição de um objeto: { flam 0..1, burn s, cls, hp, explosive|null }. */
export function propProfile(e) {
  const key = `${e.primitive}|${e.name}|${e.material?.preset}|${e.params?.material}|${JSON.stringify(e.explosive ?? null)}|${e.flammable}|${e.burnTime}`;
  let p = _profiles.get(key);
  if (p) return p;
  const txt = `${e.primitive || ''} ${e.name || ''} ${e.params?.material || ''}`;
  p = { flam: 0.2, burn: 50, cls: 'wood', hp: 15, explosive: null };
  let ex = null;
  for (const [re, def] of EXPLOSIVES) if (re.test(txt)) { ex = { ...def }; break; }
  if (e.explosive === false) ex = null;
  else if (e.explosive && typeof e.explosive === 'object') ex = { radius: 5, power: 20, fuse: 3, ...(ex || {}), ...e.explosive, gm: true };
  else if (e.explosive === true) ex = ex || { radius: 5, power: 20, fuse: 3 };
  if (ex) {
    p = ex.vehicle ? { flam: 0.45, burn: 40, cls: 'metal', hp: 60, explosive: ex } : { flam: 1, burn: 15, cls: 'metal', hp: 6, explosive: ex };
  } else if (e.primitive === 'floor' || e.primitive === 'stairs' || e.primitive === 'roof') {
    const m = String(e.params?.material || '');
    const fl = /thatch|palha/i.test(m) ? 1 : WOODY.test(m) ? 0.45 : 0;
    p = { flam: fl, burn: fl >= 1 ? 30 : 80, cls: fl ? 'wood' : 'stone', hp: 60, explosive: null };
  } else if (NONFLAM.test(txt)) {
    p = { flam: 0, burn: 0, cls: METAL.test(txt) ? 'metal' : 'stone', hp: 40, explosive: null };
  } else {
    let hit = null;
    for (const f of FLAM) if (f[0].test(txt)) { hit = f; break; }
    if (hit) p = { flam: hit[1], burn: hit[2], cls: hit[3], hp: hit[4], explosive: null };
    else {
      const pre = e.material?.preset || '';
      if (/wood/.test(pre)) p = { flam: 0.6, burn: 60, cls: 'wood', hp: 15, explosive: null };
      else if (/metal|stone|glass|concrete|marble/.test(pre)) p = { flam: 0, burn: 0, cls: /metal/.test(pre) ? 'metal' : 'stone', hp: 40, explosive: null };
    }
  }
  if (typeof e.flammable === 'number') p = { ...p, flam: Math.max(0, Math.min(1, e.flammable)), burn: e.burnTime || p.burn || 50 };
  else if (e.flammable === true) p = { ...p, flam: Math.max(p.flam, 0.8), burn: e.burnTime || p.burn || 45 };
  else if (e.flammable === false) p = { ...p, flam: 0 };
  if (p.explosive && e.flammable === false) p = { ...p, flam: 0 };
  _profiles.set(key, p);
  if (_profiles.size > 3000) _profiles.clear();
  return p;
}

/** Paredes de madeira/palha pegam fogo. */
export function wallFlam(e) {
  if (e.flammable === false) return 0;
  if (typeof e.flammable === 'number') return Math.max(0, Math.min(1, e.flammable));
  if (e.flammable === true) return 0.8;
  const m = String(e.material || '');
  if (/thatch|palha/i.test(m)) return 0.9;
  if (WOODY.test(m)) return 0.45;
  return 0;
}

/** Portas de madeira pegam fogo (o mestre pode forçar com e.flammable). */
export function doorFlam(e) {
  if (e.flammable === false) return 0;
  if (typeof e.flammable === 'number') return Math.max(0, Math.min(1, e.flammable));
  if (e.flammable === true) return 0.8;
  return materialClass(e.material || 'wood') === 'wood' ? 0.5 : 0;
}

/** Raio aproximado (m) de um objeto a partir de params/escala (o servidor não conhece a malha). */
export function propRadius(e) {
  const s = e.scale || [1, 1, 1];
  const w = (e.params?.w ?? e.params?.width ?? 1) * Math.abs(s[0] || 1);
  const d = (e.params?.d ?? e.params?.depth ?? 1) * Math.abs(s[2] || 1);
  return Math.max(0.35, Math.min(6, Math.hypot(w, d) / 2));
}

// ---------------------------------------------------------------- andares e geometria
export function levelOf(e, y = null) {
  if (typeof e?.level === 'number') return e.level;
  const yy = y ?? (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window' ? (e.bottom || 0) : (e.position?.[1] || 0));
  return Math.max(0, Math.floor((yy + 0.6) / FLOOR_H));
}

/** Centro XZ (e altura de base) de uma entidade. */
export function centerOf(e) {
  if (e.a && e.b) return [(e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2];
  return e.position || [0, 0, 0];
}

/** Distância de (x,z) ao segmento a→b. */
export function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  let t = l2 > 1e-9 ? ((x - a[0]) * dx + (z - a[1]) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
}

/** O segmento p→q cruza o segmento a→b? (XZ) */
export function segCross(p, q, a, b) {
  const d = (q[0] - p[0]) * (b[1] - a[1]) - (q[1] - p[1]) * (b[0] - a[0]);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])) / d;
  const u = ((a[0] - p[0]) * (q[1] - p[1]) - (a[1] - p[1]) * (q[0] - p[0])) / d;
  return t > 0 && t < 1 && u >= 0 && u <= 1;
}

/** Tipos de dano "de carne" (sangram). */
export const FLESH_TYPES = new Set(['cortante', 'perfurante', 'contundente', 'sangue', 'impacto', 'explosao']);
/** Ferimento desenhado para cada tipo de dano. */
export function woundKindFor(type) {
  if (type === 'perfurante') return 'hole';
  if (type === 'cortante' || type === 'sangue') return 'cut';
  if (type === 'fogo' || type === 'explosao') return 'burn';
  return 'bruise';
}

/** Gerador pseudoaleatório determinístico (mulberry32). */
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- desmembramento
/** Membros que podem ser perdidos (token.limbs). */
// V5 (96): mãos também (handL/handR); braço perdido leva a mão junto
export const LIMBS = ['armL', 'armR', 'legL', 'legR', 'head', 'handL', 'handR'];
export const LIMB_LABELS = { armL: 'Braço esquerdo', armR: 'Braço direito', legL: 'Perna esquerda', legR: 'Perna direita', head: 'Cabeça', handL: 'Mão esquerda', handR: 'Mão direita' };
/** Membro "coberto" por outro já perdido (mão de um braço arrancado). */
export const limbCovered = (limbs, l) => (l === 'handL' && !!limbs?.armL) || (l === 'handR' && !!limbs?.armR);
/** Região aproximada do membro no billboard (u: 0 esquerda → 1 direita da imagem; v: 0 pés → 1 topo). */
export const LIMB_REGION = {
  head: { u0: 0.3, u1: 0.7, v0: 0.82, v1: 1.0, ju: 0.5, jv: 0.83 },
  armL: { u0: 0.0, u1: 0.32, v0: 0.42, v1: 0.82, ju: 0.3, jv: 0.78 },
  armR: { u0: 0.68, u1: 1.0, v0: 0.42, v1: 0.82, ju: 0.7, jv: 0.78 },
  legL: { u0: 0.12, u1: 0.5, v0: 0.0, v1: 0.47, ju: 0.4, jv: 0.47 },
  legR: { u0: 0.5, u1: 0.88, v0: 0.0, v1: 0.47, ju: 0.6, jv: 0.47 },
  handL: { u0: 0.0, u1: 0.24, v0: 0.36, v1: 0.53, ju: 0.12, jv: 0.52 },
  handR: { u0: 0.76, u1: 1.0, v0: 0.36, v1: 0.53, ju: 0.88, jv: 0.52 },
};

// ---------------------------------------------------------------- explosivos de arremesso / lançadores
/**
 * Padrões das armas explosivas (o servidor usa para validar e calcular a explosão):
 * radius (m), power (dano no centro), fuse (s, 0 = explode ao bater), fire (molotov: área de fogo em m),
 * smoke (granada de fumaça), sticky (gruda onde cai), remote (detonação pelo dono).
 */
export const ORDNANCE = {
  granada: { radius: 5.5, power: 34, fuse: 3.2, bounce: 0.38 },
  molotov: { radius: 1.6, power: 6, fuse: 0, fire: 2.6 },
  dinamite: { radius: 6.5, power: 42, fuse: 4.5, bounce: 0.2 },
  c4: { radius: 6, power: 55, fuse: 0, sticky: true, remote: true },
  fumaca: { radius: 0, power: 0, fuse: 1.6, smoke: 6, bounce: 0.35 },
  bazuca: { radius: 5, power: 48, fuse: 0, rocket: 38 },
  lancafoguetes: { radius: 4, power: 30, fuse: 0, rocket: 46, pellets: 1 },
  // guerra (item 45): lança-granadas de 40 mm; explode ao bater (sem pavio), como o lança-foguetes
  lanca_granadas: { radius: 4.5, power: 36, fuse: 0, rocket: 46 },
  // V8 W2 (H): canhão de plasma pesado (projétil que explode ao bater) e lança-chamas (área de fogo curta)
  plasma_pesado: { radius: 3.5, power: 44, fuse: 0, rocket: 40 },
  lanca_chamas: { radius: 1.2, power: 8, fuse: 0, fire: 3.2 },
};
/** Parâmetros de explosão de uma definição de arma (modelo pronto + ajustes do mestre). */
export function blastOf(def) {
  if (!def) return null;
  const base = ORDNANCE[def.base] || null;
  const b = { ...(base || {}), ...(def.blast || {}) };
  if (!base && !def.blast) return null;
  const n = (v, d, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d; };
  return {
    radius: n(b.radius, 5, 0, 20), power: n(b.power, 30, 0, 200), fuse: n(b.fuse, 0, 0, 30), fire: n(b.fire, 0, 0, 8),
    smoke: n(b.smoke, 0, 0, 15), bounce: n(b.bounce, 0.3, 0, 0.9), sticky: !!b.sticky, remote: !!b.remote, rocket: n(b.rocket, 0, 0, 200),
  };
}

// ---------------------------------------------------------------- precisão
/** Multiplicador da dispersão pela precisão do token (0..10; sem valor = 5 → 1). */
export function accuracySpread(acc) {
  const a = Number.isFinite(+acc) ? Math.max(0, Math.min(10, +acc)) : 5;
  return a <= 5 ? 1 + (5 - a) * 0.26 : 1 - (a - 5) * 0.14;
}
