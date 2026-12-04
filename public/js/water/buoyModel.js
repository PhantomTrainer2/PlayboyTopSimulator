// V8 (C3) — flutuação de objetos: modelo PURO (sem three/DOM), usado pelo servidor (server/mods/buoy.js grava a posição
// final) e pelo cliente (respingo/descida visual). Cada prop pequeno dentro de água funda ou boia (madeira, plástico, ar)
// e fica na superfície, ou afunda (metal, pedra, itens) até o leito REAL: o terreno escavado (blocos do terreno) ou, sem
// terreno, o leito virtual da água. O balanço com as ondas é só visual (water/floaters.js).
import { waterInfo } from '../engine/water.js';

const FLOAT_PRIMS = new Set(['barrel', 'pack:barrel-wine', 'pack:keg', 'pack:crate-wood', 'pack:plastic-crate', 'pack:log', 'pack:hay-bale', 'pack:coffin', 'pack:trash-bag', 'pack:body-bag', 'pack:item-planks', 'pack:log']);
const FLOAT_RE = /barril|barrel|caixote|crate|tronco|\blog\b|barco|boat|bote|canoa|canoe|jangada|raft|boia|buoy|pallet|palete|\bkeg\b|coffin|caix[aã]o|feno|hay|madeira|wood|pl[aá]stico|plastic|t[aá]bua|plank|sacola|bag\b/i;
const SINK_RE = /anvil|safe\b|cofre|locker|filing|arquivo de|metal|ferro|iron|steel|a[cç]o\b|dumpster|ca[cç]amba|cage|gaiola|generator|gerador|cauldron|caldeir|boulder|\brock\b|rocha|pedra|stone|est[aá]tua|statue|item-|sack|\bsaco\b|moeda|coin|\bouro\b|gold|lingote|espada|sword|\barma\b|weapon|armadura|machado|\baxe\b|bigorna|tesouro|treasure|gem\b|joia|j[oó]ia/i;
/** Estruturas/móveis grandes: nunca boiam nem afundam sozinhos (o mestre força com `float`/`sink`). */
const NO_MOVE_RE = /bridge|ponte|pier|p[ií]er|dock|cais|deck|floor|piso|wall|parede|stair|escada|tree|[aá]rvore|building|casa|house|roof|telhado|fence|cerca|pillar|pilar|column|coluna|water:/i;
/** Veículos terrestres (os barcos/aviões/montarias nunca afundam por aqui). */
export const LAND_VEH_RE = /^veh:(sedan|hatch|suv|pickup|van|police|taxi|ambulance|truck|dump-truck|flatbed|firetruck|motorcycle|bus)$/;

/**
 * Como o prop se comporta na água: 'float' (boia na superfície), 'sink' (afunda até o leito) ou 'none' (não se mexe).
 * `float`/`sink` (true) na entidade forçam; `float: false` desliga tudo. Baú legado/novo: vazio boia (madeira), com itens afunda.
 */
export function buoyClass(e) {
  if (!e || e.kind !== 'prop' || e.hidden) return 'none';
  const prim = String(e.primitive || '');
  if (prim.startsWith('mount:') || (prim.startsWith('veh:') && !LAND_VEH_RE.test(prim))) return 'none';
  if (LAND_VEH_RE.test(prim)) return e.float === false || e.sink === false || e.vehicle?.driverCid ? 'none' : 'sink';
  if (e.sink === true) return 'sink';
  if (e.float === true) return 'float';
  if (e.float === false || e.sink === false) return 'none';
  if (e.carriedBy || e.heldBy || e.attachedTo) return 'none';
  const text = `${prim} ${e.name || ''} ${e.modelName || ''}`;
  if (/^(pack:)?chest$/.test(prim) || /ba[uú]|chest/i.test(e.name || '')) {
    const n = (e.inventory?.items?.length || 0) + (e.interact?.items?.length || 0);
    return n > 0 ? 'sink' : 'float';
  }
  if (NO_MOVE_RE.test(text)) return 'none';
  if (FLOAT_PRIMS.has(prim)) return 'float';
  if (SINK_RE.test(text)) return 'sink';
  if (FLOAT_RE.test(text)) return 'float';
  return 'none';
}

// ------------------------------------------------------------------ altura do terreno a partir dos blocos (sem DOM)
const TILE = 32, BASE_H = 0.2;
const _dec = new Map();
function decode(b64) {
  let a = _dec.get(b64);
  if (a) return a;
  const bin = typeof atob === 'function' ? atob(b64 || '') : Buffer.from(b64 || '', 'base64').toString('binary');
  a = new Uint8Array(TILE * TILE);
  for (let i = 0; i < Math.min(a.length, bin.length); i++) a[i] = bin.charCodeAt(i);
  if (_dec.size > 600) _dec.clear();
  _dec.set(b64, a);
  return a;
}
/** Altura (m) do relevo do terreno `te` (entidade) em (x, z); null fora dele. Mesma fórmula de engine/terrain.js. */
export function terrainHeight(te, x, z) {
  const size = Number(te.size) || 80, res = Math.max(16, Math.round(Number(te.res) || 160));
  const cx = te.center?.[0] || 0, cz = te.center?.[1] || 0;
  const minX = cx - size / 2, minZ = cz - size / 2, step = size / (res - 1);
  const fx = (x - minX) / step, fz = (z - minZ) / step;
  if (fx < 0 || fz < 0 || fx > res - 1 || fz > res - 1) return null;
  const mh = Math.max(0.2, Number(te.maxHeight) || 3), hr = mh * 1.25, ho = -mh * 0.25 + 0.01;
  const i = Math.min(res - 2, Math.floor(fx)), j = Math.min(res - 2, Math.floor(fz));
  const tx = fx - i, tz = fz - j;
  const at = (ii, jj) => {
    const t = te.tiles?.[Math.floor(ii / TILE) + '_' + Math.floor(jj / TILE)];
    if (!t?.h) return BASE_H;
    return decode(t.h)[(jj % TILE) * TILE + (ii % TILE)] / 255;
  };
  const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
  return (a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz) * hr + ho;
}

/** Chão real sob a água em (x, z): terreno (escavado ou não) ou o leito virtual onde só há o plano padrão (y ≈ 0). */
export function bedY(terrains, x, z, info) {
  let raw = null;
  for (const t of terrains) { const h = terrainHeight(t, x, z); if (h !== null) { raw = h; break; } }
  if (raw === null) raw = 0;
  // mesmo critério de WaterWorld.floorAt: o plano padrão (y ≈ 0) é substituído pelo leito virtual
  if (info.bed > 0 && Math.abs(raw) < 0.05) return Math.min(info.level - info.bed, raw);
  return raw;
}

/**
 * Onde o prop `e` deve ficar de repouso na água. Devolve null (nada a fazer) ou { y, mode, level, bed, waterId }.
 * `y` é a altura FINAL da base do objeto (boiando = nível calmo; afundado = leito); o balanço é só visual.
 */
export function settleTarget(e, waters, terrains) {
  const cls = buoyClass(e);
  if (cls === 'none' || !Array.isArray(e.position)) return null;
  const [x, y, z] = e.position;
  let best = null;
  for (const w of waters) {
    if (!w?.position || w.hidden || !((Number(w.depth) || 0) > 0.3)) continue;
    const info = waterInfo(w, x, z);
    if (!info || !(info.bed > 0.25)) continue;
    if (y > info.level + 0.15 || y < info.level - Math.max(info.bed, 1) - 3) continue;
    if (!best || info.level > best.info.level) best = { w, info };
  }
  if (!best) return null;
  const { w, info } = best;
  if (cls === 'float') {
    if (y >= info.level - 0.04) return null;
    return { y: Math.round(info.level * 1000) / 1000, mode: 'float', level: info.level, bed: info.level - info.bed, waterId: w.id };
  }
  const floor = bedY(terrains, x, z, info);
  if (floor >= info.level - 0.05 || y <= floor + 0.04) return null;
  return { y: Math.round(floor * 1000) / 1000, mode: 'sink', level: info.level, bed: floor, waterId: w.id };
}
