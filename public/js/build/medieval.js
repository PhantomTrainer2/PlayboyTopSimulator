// V5 (67) — pacote T2: CIDADE MEDIEVAL GRANDE. Dados puros (sem DOM), determinístico pela semente.
// Tipo de mapa "🏰 Cidade medieval" (aba 🏗️ → Mapas; Formato = muralha redonda, octogonal ou quadrada):
//   - MURALHA de pedra de verdade (entidades 'wall' de 7 m com ameias em cima), torres redondas nos cantos e no meio
//     dos lanços, 4 PORTÕES (porta dupla de 4,6 m no vão da muralha) com torres de bandeira e guardas;
//   - CASTELO no centro: muralha interna com torres de telhado cônico e portão de grade, pátio (estábulo com cavalos de
//     verdade, poço, campo de treino com bonecos e alvos, ferraria, jardim com sebes, canteiros, chafariz e macieiras)
//     e o TORREÃO de 2–3 andares (buildFromPlan + cômodos novos): sala do trono, cozinha, arsenal, quartel, salão de
//     banquetes, biblioteca, capela, sala da guarda, aposentos reais, solar, quartos dos servos e o TESOURO (porta
//     trancada; a chave fica com o rei). Escada para subir (núcleo do pacote D), ameias e torrinhas no topo;
//   - cavaleiros (bestiário 'cavaleiro', ficha automática), guardas, rei e rainha sentados nos tronos, nobres à mesa
//     conversando, cozinheiro, servos, criadas, estudioso, padre, cavalariço, arqueiros nas torres;
//   - CIDADE: ruas de pedra (cruz até os portões), anel em volta do castelo e anel do meio, vielas; praça do mercado com
//     tendas de feira listradas (loja de verdade, feirante e freguês conversando) e chafariz; igreja; lojas, tavernas,
//     açougue, empório, biblioteca e casa de cura (estabelecimentos medievais) e casas — famílias dentro, gente
//     nas ruas e praças conversando, crianças; parque com sebes, canteiros, lago e árvores floridas;
//   - FORA DA MURALHA: estradas até a borda, rio com peixes e ponte (um troll embaixo dela…), fazendas com plantações
//     (trigo, repolho, milho), espantalho, medas de feno, pasto cercado com vacas, ovelhas, cavalos e galinhas,
//     prados floridos com coelhos e cervos, floresta ao norte com javalis, lobos e urso, bandidos na estrada e 1–3
//     ACAMPAMENTOS DE MONSTROS (build/monsterCamp.js) com o chão de terra batida pintado no terreno.
// Desempenho: construções geradas já no lugar (sem cópia); objetos novos com geometria/material compartilhados
// (build/castleAssets.js); NPCs comuns ganham roupa no diálogo (npc/cityFolk.js, elenco compartilhado) e só os
// papéis especiais (rei, rainha, guardas, nobres) vêm vestidos daqui (poucas receitas, também compartilhadas);
// as construções com telhado entram no LOD de interiores do T1 (mods/cityLod.js).
import {
  registerMapType, makeRng, r3, clamp, snapTo, Builder, terrainEntity, generateHouse, buildFromPlan, registerRoomType, stairCore,
  EXTRA_BUILDINGS, PACK_FOOTPRINTS as PACK, FLOOR_H, distToPoly, linkFire, itemBox, overlap,
} from '../engine/generators.js';
import { generateEstablishment } from './establishments.js';
import { obbOverlap } from './validate.js';
import { buildMonsterCamp, campGroundOps, monsterToken } from './monsterCamp.js';
import { randomRecipe, applyOutfit, normalize } from '../characters/catalog.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { buildTower } from './towers.js';
import './church.js';
import './castleAssets.js';
import { pickCrops, cropProps, cutUnder, findFieldSpot, obstaclesOf as cropObstacles, lineBoxes, pathBoxes } from './farmCrops.js'; // V9 (4.3)
// V7-Y (1): relevo da cidade (morros sob o castelo e os prédios; rio num vale; muralha seguindo o chão)
import { makeRelief, RELIEF_AMP } from './relief.js';
import { fitMedievalRelief } from './medievalRelief.js';
import { drawbridgeEntity } from './medievalBridge.js'; // V8 W2-C (1): ponte levadiça no lugar da ponte fixa do fosso
// V8 (D3b, 5.3): cidade medieval monumental (tipo 'medieval-city' em 3 níveis); `globalThis.__legacyMedCity = true` volta ao gerador antigo (A/B)
import { monOn, monRadius, plazaDims, makeMacro, MON_AMP, envPreset, padFor, monPlaza, monRows, monSigns, monPort, monBridgeEntity, monUpper, monGateworks, monCitadel, monSlope, monDetails, monWorks, monAdarvePick, monAdarve, monGateGrade, PORT, portLen, slopeOf } from './medievalCity.js';
import { buildRowInterior, rowFloorLift } from './rowInteriors.js';
import './cityAssets.js';
import './cityBuildings.js';
import './cityPort.js';
import '../shared/gmAreas.js'; // V7-Y (3): tipo 'gmarea' (ATP da entrada da caverna) registrado antes de createEntity

const PI = Math.PI;
const SI = { small: 0, medium: 1, large: 2 };
const bySz = (o, a) => a[SI[o.size] ?? 1];
const sstepM = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; // V8 (D3b)

// ------------------------------------------------------------------ nomes
const MED_M = ['Aldo', 'Bertoldo', 'Godofredo', 'Hugo', 'Leonel', 'Osvaldo', 'Rolando', 'Ulrico', 'Tancredo', 'Vasco', 'Duarte', 'Fernão', 'Gaspar', 'Martim', 'Rodrigo', 'Afonso'];
const MED_F = ['Brunilda', 'Constança', 'Elvira', 'Guiomar', 'Inês', 'Leonor', 'Matilde', 'Urraca', 'Beatriz', 'Isolda', 'Brites', 'Mécia', 'Branca', 'Teresa', 'Aldonça'];
const MED_SUR = ['do Moinho', 'da Ponte', 'Ferreiro', 'Pastor', 'do Vale', 'Carvoeiro', 'da Fonte', 'Tecelão', 'do Monte', 'Lenhador', 'Moleiro', 'Oleiro'];
const KIDS = ['Joãozinho', 'Pedrinho', 'Aninha', 'Lulu', 'Tomé', 'Benta', 'Quitéria', 'Simão'];
const KINGS = ['Aldric III', 'Eduardo, o Justo', 'Fernando II', 'Leopoldo IV', 'Henrique, o Leão'];
const QUEENS = ['Isolda', 'Leonor', 'Matilde', 'Constança', 'Beatriz'];
const CITY_NAMES = ['Valdoria', 'Pedralva', 'Castelo Rubro', 'Montealto', 'Vila Real de Aurém', 'Torrebranca', 'Alvorada', 'Marévola'];

// ------------------------------------------------------------------ roupas dos papéis especiais (receitas compartilhadas)
const ROLE_SET = { guard: 'guarda', noble: 'nobre', king: 'nobre', queen: 'gala', prince: 'nobre', monk: 'monge', farmer: 'camponesa', servant: 'camponesa' };
const _recipes = new Map();
const tokenSizeOf = r => { const H = r3(r.body.height * 1.25); return [r3(H * 0.72), H]; };
/** Receita do boneco para um papel (pool pequeno por papel/sexo: NPCs iguais compartilham os quadros pintados). */
function roleRecipe(role, fem, k = 0) {
  const key = `${role}|${fem ? 'f' : 'm'}|${k % 3}`;
  let r = _recipes.get(key);
  if (r) return r;
  r = randomRecipe(4000 + key.length * 977 + (k % 3) * 131 + (fem ? 17 : 0) + role.charCodeAt(0) * 7, { era: 'medieval', base: fem ? 'fem' : 'masc' });
  const set = ROLE_SET[role];
  if (set) r = applyOutfit(r, set, { extras: true });
  r = JSON.parse(JSON.stringify(r));
  r.name = ''; r.weapons = role === 'guard' ? [{ type: 'spear', mount: 'hand', color: '#c9ced6' }] : [];
  if (role === 'king' || role === 'queen') { r.acc = { ...(r.acc || {}), hat: { id: 'crown', color: '#d9b04a' } }; if (r.clothes?.outer) r.clothes.outer = { ...r.clothes.outer, color: role === 'queen' ? '#2a3f7a' : '#7a1420' }; }
  if (role === 'prince') r.acc = { ...(r.acc || {}), hat: { id: 'crown', color: '#c9ced6' } };
  r = normalize(r);
  _recipes.set(key, r);
  return r;
}

// ------------------------------------------------------------------ geometria
const obb = (cx, cz, w, d, ry = 0) => ({ cx, cz, hw: w / 2, hd: d / 2, ry });
/** O segmento a→b passa dentro do retângulo orientado (com folga pad)? */
function segHitsObb(a, b, o, pad = 0) {
  const c = Math.cos(o.ry), s = Math.sin(o.ry);
  const L = (X, Z) => { const dx = X - o.cx, dz = Z - o.cz; return [dx * c - dz * s, dx * s + dz * c]; };
  const [ax, az] = L(a[0], a[1]), [bx, bz] = L(b[0], b[1]);
  const hw = o.hw + pad, hd = o.hd + pad;
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, q] of [[-dx, ax + hw], [dx, hw - ax], [-dz, az + hd], [dz, hd - az]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}
const obbCorners = o => { const c = Math.cos(o.ry), s = Math.sin(o.ry); return [[-o.hw, -o.hd], [o.hw, -o.hd], [o.hw, o.hd], [-o.hw, o.hd]].map(([x, z]) => [o.cx + x * c + z * s, o.cz - x * s + z * c]); };
const toLocal = (B, X, Z) => { const dx = X - B.ox, dz = Z - B.oz; return [dx * B.c - dz * B.s, dx * B.s + dz * B.c]; };

// ------------------------------------------------------------------ objetos soltos
function item(ents, id, x, y, z, rot = 0, o = {}) {
  const m = PACK[id] || [1, 1, 0, id];
  const e = createEntity('prop', { name: o.name || m[3], primitive: 'pack:' + id, params: o.params || {}, position: [r3(x), r3(y), r3(z)], rotation: [0, r3(rot), 0], scale: o.scale || [1, 1, 1], collider: o.collider || m[4] || 'box', noCompanions: true, ...(o.extra || {}) });
  ents.push(e);
  return e;
}
function tree(ents, R, x, z, species = 'oak', o = {}) {
  const e = createEntity('prop', { name: o.fruit ? 'Árvore frutífera' : 'Árvore', primitive: 'tree', params: { species, season: o.season || 'summer', height: r3(o.h ?? R.range(species === 'pine' ? 7 : 5, species === 'pine' ? 11 : 8.5)), seed: R.int(1, 99999), wind: 0.6, ...(o.fruit ? { fruit: o.fruit } : {}) }, position: [r3(x), 0, r3(z)], rotation: [0, r3(R.range(0, 6.28)), 0], collider: 'none', surface: 'grass', noCompanions: true });
  ents.push(e);
  return e;
}
function light(ents, x, y, z, o = {}) {
  const e = createEntity('light', { name: o.name || 'Tocha', type: 'point', position: [r3(x), r3(y), r3(z)], useKelvin: true, kelvin: o.kelvin ?? 1900, color: '#ffcc88', intensity: o.intensity ?? 4, distance: o.distance ?? 9, decay: 2, animation: o.animation || 'flicker', animSpeed: 1, animStrength: 0.5, castShadow: !!o.castShadow, shadowRes: 512, level: o.level ?? 0 });
  ents.push(e);
  return e;
}
/** Torre redonda de raio r: modelo de raio 2,4 m na escala r/2,4 (colisão e contorno do validador acompanham). */
function tower(ents, x, z, r, h, roof, color, name) {
  const k = r3(r / 2.4);
  return item(ents, 'castle-tower', x, 0, z, 0, { name, params: { r: 2.4, h, roof, color }, scale: [k, 1, k], extra: { blocksVision: true } });
}
/** Montaria de verdade (cavalo/mula do sistema de veículos). */
function mount(ents, kind, x, z, rot, o = {}) {
  const hp = kind === 'donkey' ? 60 : 60;
  const e = createEntity('prop', { name: o.name || (kind === 'donkey' ? 'Mula' : kind === 'warhorse' ? 'Cavalo de guerra' : 'Cavalo'), primitive: 'mount:' + kind, params: { coat: o.coat || 'baio', tack: o.tack || 'medieval' }, position: [r3(x), 0, r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1], collider: 'box', surface: 'dirt', noCompanions: true, interact: { type: 'vehicle', state: 'closed', hp, maxHp: hp } });
  ents.push(e);
  return e;
}

// ------------------------------------------------------------------ NPCs
const SEATS = {
  'pack:bench-wood': { seats: [[-0.6, 0], [0, 0], [0.6, 0]], h: 0.5 }, 'pack:chair-wood': { seats: [[0, 0.04]], h: 0.5 }, 'pack:stool': { seats: [[0, 0]], h: 0.5 },
  'pack:royal-throne': { seats: [[0, -0.22]], h: 0.9, recline: 0.05 }, 'pack:throne': { seats: [[0, 0.05]], h: 0.55, recline: 0.05 }, 'pack:pew': { seats: [[-0.7, 0.05], [0, 0.05], [0.7, 0.05]], h: 0.46 },
};
/** Fábrica de NPCs: nomes medievais, papéis, conversas (pacote K) e assentos. */
class People {
  constructor(R, ents, max) { this.R = R; this.ents = ents; this.max = max; this.n = 0; this.taken = new Map(); }
  get full() { return this.n >= this.max; }
  first(fem) { return this.R.pick(fem ? MED_F : MED_M); }
  /** o: { name, role, level, groupId, facing, age, fem, show, dress (veste já: papel especial), force, extra } */
  add(x, y, z, o = {}) {
    if (this.full && !o.force) return null;
    this.n++;
    const fem = o.fem ?? this.R.chance(0.5);
    const npc = { role: o.role || 'citizen', seed: Math.floor(this.R.next() * 1e9), era: 'medieval', base: fem ? 'fem' : 'masc', ...(o.age ? { age: o.age } : {}) };
    const dress = o.dress ? roleRecipe(o.dress, fem, this.n) : null;
    const e = createEntity('token', {
      name: o.name || this.first(fem), position: [r3(x), r3(y + 0.02), r3(z)], facing: r3(o.facing ?? this.R.range(-PI, PI)),
      disposition: o.disposition || 'neutral', level: o.level ?? 0, ...(o.groupId ? { groupId: o.groupId } : {}), npc, showName: !!o.show,
      vision: { enabled: false, range: 10, mode: 'normal' },
      ...(dress ? { media: { type: 'doll', recipe: dress }, size: tokenSizeOf(dress), collider: { radius: 0.25, height: +dress.body.height.toFixed(2) } } : {}),
      ...(o.extra || {}),
    });
    this.ents.push(e);
    return e;
  }
  talk(list, mood = null) {
    list = list.filter(Boolean);
    if (list.length < 2) return;
    const g = 'cv' + uid('');
    const m = mood || this.R.pick(['pleasant', 'pleasant', 'pleasant', 'tense']);
    const cx = list.reduce((a, t) => a + t.position[0], 0) / list.length, cz = list.reduce((a, t) => a + t.position[2], 0) / list.length;
    list.forEach((t, n) => {
      t.social = { k: 'talk', g, m, n, N: list.length, t: 0, p: t.position.slice(), c: [r3(cx), r3(cz)] };
      if (!t.pose || t.pose === 'stand') { const dx = cx - t.position[0], dz = cz - t.position[2]; if (Math.hypot(dx, dz) > 0.05) t.facing = r3(Math.atan2(dz, dx)); }
    });
  }
  /** Senta no assento livre do móvel (entidade com SEATS conhecido). */
  sit(prop, o = {}) {
    const S = SEATS[prop?.primitive];
    if (!S || (this.full && !o.force)) return null;
    const used = this.taken.get(prop) || new Set();
    const slot = S.seats.findIndex((_, i) => !used.has(i));
    if (slot < 0) return null;
    used.add(slot); this.taken.set(prop, used);
    prop.id ||= uid('e');
    const ry = prop.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
    const [sx, sz] = S.seats[slot];
    const X = prop.position[0] + sx * c + sz * s, Z = prop.position[2] - sx * s + sz * c, base = prop.position[1];
    const t = this.add(X, base - 0.02, Z, { ...o, facing: Math.atan2(c, s) });
    if (!t) return null;
    t.pose = 'sit';
    t.furniture = { id: prop.id, slot, mode: 'sit', h: S.h, recline: S.recline || 0, stand: [r3(X + s * 0.75), r3(base), r3(Z + c * 0.75)] };
    return t;
  }
}

/** Cômodos de uma construção (resultado de generateHouse/buildFromPlan/estabelecimento) com o Builder. */
function roomsOf(res) {
  const b = res?.building || res;
  if (!b?.rooms || !b.builder) return [];
  const B = b.builder;
  return b.rooms.map((r, idx) => ({ ...r, idx, B, gid: b.groupId, y: r3((B.baseY || 0) + r.L * FLOOR_H + (r.L === 0 ? 0.02 : 0)) }));
}
/** Obstáculos (coordenadas locais da construção) por andar: móveis, escadas, portas e tokens. */
function obstaclesOf(ents, B, gid) {
  const out = [];
  for (const e of ents) {
    if (e.groupId !== gid) continue;
    const L = e.level ?? 0;
    if (e.kind === 'door') { const [x, z] = toLocal(B, (e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2); out.push({ L, x0: x - 1, x1: x + 1, z0: z - 1, z1: z + 1 }); continue; }
    if (e.kind === 'token') { const [x, z] = toLocal(B, e.position[0], e.position[2]); out.push({ L, x0: x - 0.45, x1: x + 0.45, z0: z - 0.45, z1: z + 0.45 }); continue; }
    if (e.kind !== 'prop' || !e.position) continue;
    const id = String(e.primitive || '');
    if (id === 'floor' || id === 'roof') continue;
    const [x, z] = toLocal(B, e.position[0], e.position[2]);
    if (id === 'stairs' && e.stairs) { const a = toLocal(B, e.stairs.bottom[0], e.stairs.bottom[2]), b = toLocal(B, e.stairs.top[0], e.stairs.top[2]); for (const LL of [L, L + 1]) out.push({ L: LL, x0: Math.min(a[0], b[0]) - 1, x1: Math.max(a[0], b[0]) + 1, z0: Math.min(a[1], b[1]) - 1, z1: Math.max(a[1], b[1]) + 1 }); continue; }
    const key = id.startsWith('pack:') ? id.slice(5) : id;
    if (PACK[key]?.[4] === 'none' && !/table|counter|bar|desk|stand|shelf|bed|throne/.test(key)) continue;
    out.push({ L, ...itemBox(key, x, z, (e.rotation?.[1] || 0) - B.th, 0.25) });
  }
  return out;
}
/** Ponto livre (mundo) dentro do cômodo, ou null. */
function freeIn(R, room, obs, margin = 0.6) {
  for (let k = 0; k < 30; k++) {
    const x = R.range(room.x0 + margin, room.x1 - margin), z = R.range(room.z0 + margin, room.z1 - margin);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const b = { x0: x - 0.35, x1: x + 0.35, z0: z - 0.35, z1: z + 0.35 };
    if (obs.some(q => q.L === room.L && overlap(b, q))) continue;
    obs.push({ L: room.L, x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4 });
    const [X, Z] = room.B.P(x, z);
    return [X, Z];
  }
  return null;
}
const inRoom = (B, room, X, Z) => { const [x, z] = toLocal(B, X, Z); return x > room.x0 - 0.05 && x < room.x1 + 0.05 && z > room.z0 - 0.05 && z < room.z1 + 0.05; };
const seatsIn = (ents, room, re = /./) => ents.filter(e => e.kind === 'prop' && SEATS[e.primitive] && re.test(e.primitive) && (e.level ?? 0) === room.L && e.groupId === room.gid && inRoom(room.B, room, e.position[0], e.position[2]));

// ------------------------------------------------------------------ cômodos do torreão (castelo)
const T = (type, d) => registerRoomType(type, d);
/** Lareira de pedra numa parede do cômodo (luz e fogo ligados: interact 'fire'). */
function hearth(ctx, sides = null) {
  const { F, B, room } = ctx;
  const s = F.wallItem('fireplace', sides ? { sides } : {});
  if (!s) return null;
  const fx = Math.sin(s.rot), fz = Math.cos(s.rot), L = room.level;
  const lt = B.light(s.x + fx * 0.55, room.y + 0.6, s.z + fz * 0.55, { kelvin: 1900, intensity: 5.5, distance: 10, animation: 'flicker', level: L, name: 'Lareira' });
  const em = B.emitter(s.x, room.y + 0.16, s.z, { size: [0.5, 0.75, 0.5], intensity: 0.75, level: L, name: 'Fogo da lareira' });
  s.ents.push(lt, em);
  linkFire(s.ents[0], lt, em);
  return s;
}
/** Lustres + poucas luzes reais nos salões. */
function hallLights(ctx, n = 2) {
  const { B, F, L, by, rect: r } = ctx;
  const w = r.x1 - r.x0, d = r.z1 - r.z0, long = w >= d;
  for (let k = 0; k < n; k++) {
    const f = (k + 0.5) / n;
    const x = long ? r.x0 + w * f : (r.x0 + r.x1) / 2, z = long ? (r.z0 + r.z1) / 2 : r.z0 + d * f;
    F.deco('chandelier', x, z, 0, {});
    B.light(x, by + 2.6, z, { kelvin: 1900, intensity: 5, distance: 11, level: L, name: 'Lustre', animation: 'flicker' });
  }
}
const banner = ctx => ctx.o?.banner || '#7a1420';
const walls = (F, ids, o = {}) => { for (const id of ids) F.wallItem(id, o); };
T('throne-room', { label: 'Sala do trono', hub: true, windows: true, floor: { medieval: 'marble', modern: 'marble' }, lights: ctx => hallLights(ctx, 2), furnish(ctx) {
  const { F, B, room } = ctx;
  const i = F.inner, cx = (i.x0 + i.x1) / 2, w = i.x1 - i.x0;
  F.place('royal-throne', cx, i.z0 + 1.4, 0, { pad: 0.3, params: { color: banner(ctx) } });
  F.place('throne', cx + 2.55, i.z0 + 0.8, 0, { pad: 0.1, name: 'Trono da rainha' });
  for (const s of [-1, 1]) F.deco('tapestry', cx + s * 3.1, i.z0 + 0.04, 0, { params: { color: s > 0 ? '#2a3f7a' : banner(ctx) } });
  // braseiros ao lado do estrado (fogo de verdade)
  for (const s of [-1, 1]) {
    const b = F.place('brazier', cx - s * 2.1, i.z0 + 2.9, 0, { pad: 0.1 });
    if (b) { const lt = B.light(b.x, room.y + 1.2, b.z, { kelvin: 1800, intensity: 3.5, distance: 7, animation: 'flicker', level: room.level, name: 'Braseiro' }); const em = B.emitter(b.x, room.y + 0.95, b.z, { size: [0.4, 0.6, 0.4], intensity: 0.55, level: room.level }); b.ents.push(lt, em); linkFire(b.ents[0], lt, em); }
  }
  // tapete real do trono até a entrada e colunas dos dois lados
  const zA = i.z0 + 2.5, zB = i.z1 - 0.4;
  if (zB - zA > 2) B.prop('floor', cx, room.y + 0.012, (zA + zB) / 2, 0, { name: 'Tapete real', collider: 'none', level: room.level, surface: 'carpet', params: { w: 1.6, d: r3(zB - zA), thickness: 0.01, material: 'carpet', color: banner(ctx) } });
  if (w > 7) for (let z = zA + 1.5; z < zB - 1; z += 4) for (const s of [-1, 1]) F.place('pillar-stone', cx + s * Math.min(3.2, w * 0.33), z, 0, { pad: 0.05 });
  for (let k = 0; k < 4; k++) F.wallItem('castle-banner', { sides: ['left', 'right'], params: { color: banner(ctx) } });
  walls(F, ['armor-stand', 'armor-stand']);
  hearth(ctx, ['left', 'right']);
} });
T('great-hall', { label: 'Salão de banquetes', hub: true, windows: true, floor: { medieval: 'stone', modern: 'stone' }, lights: ctx => hallLights(ctx, 3), furnish(ctx) {
  const { F } = ctx;
  const i = F.inner, cx = (i.x0 + i.x1) / 2, cz = (i.z0 + i.z1) / 2, along = (i.z1 - i.z0) >= (i.x1 - i.x0);
  const menu = [['food-feast', 'food-wine'], ['food-roast-chicken', 'food-beer', 'food-bread'], ['food-stew', 'food-wine'], ['food-bread', 'food-beer', 'food-fruit']];
  let k = 0;
  for (const a of [-3.2, 3.2]) for (const b of [-1.7, 1.7]) {
    const x = along ? cx + b : cx + a, z = along ? cz + a : cz + b;
    const box = along ? { x0: x - 1.45, x1: x + 1.45, z0: z - 1.3, z1: z + 1.3 } : { x0: x - 1.3, x1: x + 1.3, z0: z - 1.45, z1: z + 1.45 };
    if (!F.fits(box)) continue;
    F.placed.push(box);
    F.tableSet('table-long', 'bench-wood', 2, { x, z, rot: along ? PI / 2 : 0, rot90: along }, { food: menu[k++ % menu.length] });
  }
  hearth(ctx);
  for (let n = 0; n < 3; n++) F.wallItem('castle-banner', { params: { color: banner(ctx) } });
  walls(F, ['cupboard-old', 'barrel-wine', 'keg', 'tapestry']);
} });
T('castle-kitchen', { label: 'Cozinha do castelo', floor: { medieval: 'stone', modern: 'tiles' }, furnish(ctx) {
  const { F } = ctx;
  walls(F, ['cauldron', 'cupboard-old', 'barrel-wine', 'sack', 'crate-wood', 'keg', 'sack']);
  F.tableSet('table-long', 'stool', 2, null, { food: ['food-roast-chicken', 'food-bread'] });
  hearth(ctx);
} });
T('armory', { label: 'Arsenal', leaf: true, floor: { medieval: 'stone', modern: 'concrete' }, furnish(ctx) {
  walls(ctx.F, ['weapon-rack', 'armor-stand', 'weapon-rack', 'armor-stand', 'weapon-rack', 'crate-wood', 'armor-stand']);
  ctx.F.centerItem('anvil');
} });
T('barracks', { label: 'Quartel', leaf: true, floor: { medieval: 'planks', modern: 'concrete' }, furnish(ctx) {
  walls(ctx.F, ['bed-medieval', 'bed-medieval', 'bed-medieval', 'chest-drawers-old', 'weapon-rack', 'bed-medieval']);
  ctx.F.tableSet('table-long', 'stool', 2, null, { food: ['food-beer'] });
} });
T('castle-library', { label: 'Biblioteca do castelo', leaf: true, floor: { medieval: 'planks', modern: 'parquet' }, furnish(ctx) {
  walls(ctx.F, ['bookshelf-old', 'bookshelf-old', 'bookshelf-old', 'bookshelf-old', 'candelabra', 'bookshelf-old', 'globe']);
  ctx.F.tableSet('table-long', 'chair-wood', 2);
} });
T('guard-room', { label: 'Sala da guarda', hub: true, floor: { medieval: 'stone', modern: 'concrete' }, furnish(ctx) {
  walls(ctx.F, ['weapon-rack', 'armor-stand', 'barrel-wine', 'crate-wood']);
  ctx.F.tableSet('table-long', 'stool', 4, null, { food: ['food-beer', 'food-bread'] });
} });
T('royal-bedroom', { label: 'Aposentos reais', leaf: true, windows: true, floor: { medieval: 'parquet', modern: 'parquet' }, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('royal-bed', { sides: ['back', 'left', 'right'], params: { color: banner(ctx) } });
  walls(F, ['wardrobe-old', 'chest-drawers-old', 'candelabra', 'tapestry', 'wardrobe-old', 'chair-wood']);
  F.centerItem('rug');
  hearth(ctx);
} });
T('solar', { label: 'Solar (sala da família real)', hub: true, windows: true, floor: { medieval: 'parquet', modern: 'parquet' }, furnish(ctx) {
  const { F } = ctx;
  F.tableSet('table-long', 'chair-wood', 4, null, { food: ['food-wine', 'food-fruit'] });
  walls(F, ['bookshelf-old', 'tapestry', 'candelabra', 'cupboard-old']);
  hearth(ctx);
} });
T('noble-bedroom', { label: 'Quarto de hóspedes nobres', leaf: true, floor: { medieval: 'planks', modern: 'parquet' }, furnish(ctx) {
  walls(ctx.F, ['bed-medieval', 'wardrobe-old', 'chest-drawers-old', 'chair-wood', 'candelabra']);
  ctx.F.centerItem('rug');
} });
T('servants', { label: 'Quarto dos servos', leaf: true, floor: { medieval: 'planks', modern: 'concrete' }, furnish(ctx) {
  walls(ctx.F, ['bed-medieval', 'bed-medieval', 'chest-drawers-old', 'stool', 'bed-medieval', 'crate-wood']);
} });
T('treasury', { label: 'Tesouro', leaf: true, windows: false, floor: { medieval: 'stone', modern: 'concrete' }, furnish(ctx) {
  const { F, B, R, room } = ctx;
  F.centerItem('treasure-pile');
  for (let k = 0; k < 3; k++) {
    const s = F.wallSpot(1.0, 0.6, false);
    if (!s) break;
    B.prop('chest', s.x, room.y, s.z, s.rot, { name: 'Baú do tesouro', level: room.level, extra: { interact: { type: 'chest', state: 'closed', items: [{ id: uid('it'), name: 'Moedas de ouro', icon: '🪙', qty: R.int(100, 600), description: 'Tesouro real.' }, ...(k === 0 ? [{ id: uid('it'), name: 'Coroa cerimonial', icon: '👑', qty: 1, description: 'Ouro e rubis.' }] : [])] } } });
  }
  walls(F, ['pillar-stone', 'shelf-potions']);
} });

// ------------------------------------------------------------------ castelo
/** Torreão (buildFromPlan, 2–3 andares) já no lugar. */
function buildKeep(o, origin, color) {
  const si = SI[o.size] ?? 1;
  const floors = si === 0 ? 2 : 3;
  const W = [21, 24, 27][si], D = [16.5, 18, 19.5][si];
  const core = stairCore(floors, D);
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, rx0 = x0 + core.hallW;
  const sp = snapTo(rx0 + (x1 - rx0) * 0.56, 0.75);
  const zs = [z0, snapTo(z0 + D / 3, 0.75), snapTo(z0 + 2 * D / 3, 0.75), z1], zm = snapTo((z0 + z1) / 2, 0.75);
  const colB = types => types.map((type, k) => ({ x0: sp, x1, z0: zs[k], z1: zs[k + 1], type }));
  const fl = [{ rooms: [{ x0: rx0, x1: sp, z0, z1, type: 'throne-room' }, ...colB(['castle-kitchen', 'armory', 'barracks'])], doorWidth: (a, b) => ((a.type === 'throne-room' || b.type === 'throne-room') && (a.hall || b.hall) ? 1.6 : null) }];
  if (floors === 2) fl.push({ rooms: [{ x0: rx0, x1: sp, z0, z1, type: 'great-hall' }, ...colB(['royal-bedroom', 'chapel', 'treasury'])] });
  else {
    fl.push({ rooms: [{ x0: rx0, x1: sp, z0, z1, type: 'great-hall' }, ...colB(['castle-library', 'chapel', 'guard-room'])] });
    fl.push({ rooms: [{ x0: rx0, x1: sp, z0, z1: zm, type: 'royal-bedroom' }, { x0: rx0, x1: sp, z0: zm, z1, type: 'solar' }, ...colB(['servants', 'treasury', 'noble-bedroom'])] });
  }
  const plan = { W, D, floors: fl, core, prefix: 'castelo-', entrance: { width: 1.2, name: 'Portão do torreão' }, window: { width: 0.9, height: 1.5, sill: 1.0, spacing: 4.5 }, wallT: 0.6 };
  const res = buildFromPlan({ style: 'medieval', material: 'stone', seed: `${o.seed}-torreao`, origin, rotation: 0, furnish: o.furnish !== false, roof: 'flat', power: false, theme: 'medieval', banner: color, groupId: uid('castelo-') }, plan);
  // tesouro trancado (a chave fica com o rei)
  const ti = res.rooms.findIndex(r => r.type === 'treasury');
  const td = res.doors.find(d => d.to === ti || d.from === ti);
  if (td) { td.ent.id ||= uid('e'); td.ent.state = 'locked'; td.ent.name = 'Porta do tesouro'; }
  return { res, W, D, floors, treasuryDoor: td?.ent || null };
}

/** Castelo completo: muralha interna, torres, portão, pátio e torreão. → { ents (só o castelo), keep, ch } */
function buildCastle(o, R, ents, ops, P, color) {
  const si = SI[o.size] ?? 1;
  const ch = [18, 22, 26][si];
  const B = new Builder({ groupId: uid('castelo-muralha-') });
  B.ents = ents;
  const lights = o.lights !== false;
  // muralha interna com portão de grade ao sul (+Z)
  const WH = 6, WT = 1.4;
  const sides = [[[-ch, -ch], [ch, -ch]], [[ch, -ch], [ch, ch]], [[ch, ch], [-ch, ch]], [[-ch, ch], [-ch, -ch]]];
  // V7 (Y3, item 17): as 4 torres de canto do castelo são entráveis; a muralha para na face de cada uma (TH = 4)
  const CT = 4;
  for (const [a, b] of sides) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const A = [a[0] + ux * CT, a[1] + uz * CT], Bp = [b[0] - ux * CT, b[1] - uz * CT];
    // V8-W2 C: o lado da frente é cortado pelas duas torres do portão (entráveis, x de ±2,3 a ±9,3): a parede para na face
    const pieces = [[A, Bp]];
    for (const [p, q] of pieces) {
      const pl = Math.hypot(q[0] - p[0], q[1] - p[1]);
      B.wall(p, q, { height: WH, thickness: WT, material: 'stone', name: 'Muralha do castelo', extra: { indestructible: true } });
      item(ents, 'battlement', (p[0] + q[0]) / 2, WH, (p[1] + q[1]) / 2, Math.atan2(-(q[1] - p[1]), q[0] - p[0]), { params: { length: r3(pl), thick: WT }, collider: 'none' });
      // V8 (D3b): talude de pedra na base da muralha da cidadela (a colina de 20–28 m já a deixa alta; só dá peso à base)
      if (monOn()) item(ents, 'city-talus', (p[0] + q[0]) / 2, 0, (p[1] + q[1]) / 2, Math.atan2(-(q[1] - p[1]), q[0] - p[0]), { params: { length: r3(Math.min(pl, 40)), thick: WT, h: 2.2 }, collider: 'none' });
    }
  }
  const gate = B.door([-2.2, ch], [2.2, ch], { height: 4.2, doorType: 'gate', name: 'Portão do castelo', state: 'open', extra: { indestructible: true } });
  const cornerT = []; // V9 (3.1): torres de canto do castelo (o arqueiro usa o terraço da torre do seu canto)
  sides.forEach(([a, b], i) => {
    // torre de canto i = início do lado i (alinhada a ele); a porta olha para dentro do castelo
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    let nx = -uz, nz = ux; if (((a[0] + b[0]) / 2) * nx + ((a[1] + b[1]) / 2) * nz > 0) { nx = -nx; nz = -nz; }
    const t = buildTower({ kind: ['vigia', 'mago', 'vigia', 'mago'][i], size: 8, floors: 4, seed: `${o.seed}-castelo-${i}`, origin: [a[0], a[1]], facing: Math.atan2(nx, nz) * 180 / PI, banner: color, people: (px, py, pz, po) => P.add(px, py, pz, { ...po, force: true }) });
    ents.push(...t.ents);
    cornerT.push({ x: a[0], z: a[1], t });
  });
  // V8-W2 C2: torres do portão entráveis (8 m, 4 andares, mobiliadas), do lado de FORA da muralha, de frente para o vão
  // do portão (porta no lado do vão; o vão fica livre entre elas e o portão)
  for (const s of [-1, 1]) {
    const t = buildTower({ kind: s < 0 ? 'mago' : 'vigia', size: 7, floors: 3, seed: `${o.seed}-portao-${s < 0 ? 'w' : 'e'}`, origin: [s * 8, ch + 5], facing: -90 * s, banner: color, people: (px, py, pz, po) => P.add(px, py, pz, { ...po, force: true }) });
    ents.push(...t.ents);
  }
  if (lights) for (const s of [-1, 1]) { item(ents, 'torch-wall', s * 2.9, 0.1, ch + 0.72, 0, {}); /* V6 (16): o modelo já sobe 1,55 m */ light(ents, s * 2.9, 2.1, ch + 1.3, { name: 'Tocha do portão do castelo' }); }
  // pátio de pedra e caminho até o torreão
  for (let z = -ch + 3; z <= ch - 2; z += 6) ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [[r3(-ch + 3), r3(z)], [r3(ch - 3), r3(z)]], radius: 3.6, strength: 0.85 });
  // torreão no fundo (−Z)
  const keepTmp = { D: [16.5, 18, 19.5][si], W: [21, 24, 27][si] };
  const kz = -ch + keepTmp.D / 2 + 4;
  const keep = buildKeep(o, [0, kz], color);
  ents.push(...keep.res.entities);
  const KW = keep.W, KD = keep.D;
  // ameias e torrinhas no alto do torreão (fora do grupo: continuam à vista com o LOD)
  const topY = keep.floors * FLOOR_H + 0.75;
  for (const [a, b] of [[[-KW / 2, kz - KD / 2], [KW / 2, kz - KD / 2]], [[KW / 2, kz - KD / 2], [KW / 2, kz + KD / 2]], [[KW / 2, kz + KD / 2], [-KW / 2, kz + KD / 2]], [[-KW / 2, kz + KD / 2], [-KW / 2, kz - KD / 2]]]) {
    item(ents, 'battlement', (a[0] + b[0]) / 2, topY, (a[1] + b[1]) / 2, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), { params: { length: r3(Math.hypot(b[0] - a[0], b[1] - a[1])), thick: 0.6 }, collider: 'none' });
  }
  // (raio padrão 2,4 m encolhido pela escala: o contorno do validador e a colisão acompanham)
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) tower(ents, sx * (KW / 2 + 1.35), kz + sz * (KD / 2 + 1.35), 1.7, r3(topY + 2.4), 'cone', color, 'Torrinha do torreão');
  const keepBox = { x0: -KW / 2 - 2.6, x1: KW / 2 + 2.6, z0: kz - KD / 2 - 2.6, z1: kz + KD / 2 + 2.6 };
  const used = [keepBox, { x0: -3, x1: 3, z0: kz + KD / 2, z1: ch }];
  const put = (id, x, z, rot, opt = {}) => { const b = itemBox(id, x, z, rot, opt.pad ?? 0.2); if (b.x0 < -ch + 1 || b.x1 > ch - 1 || b.z0 < -ch + 1 || b.z1 > ch - 1 || used.some(u => overlap(b, u))) return null; used.push(b); return item(ents, id, x, 0, z, rot, opt); };
  // estábulo (leste) com cavalos de verdade
  // ao lado do torreão (aberto para o oeste) ou no canto da frente (aberto para o norte)
  let stable = null, stx = 0, stz = 0, srot = 0;
  for (const [x, z, rot] of [[ch - 3.6, kz - 1.5, -PI / 2], [ch - 6.5, ch - 4.2, PI]]) { stable = put('stable', x, z, rot, { params: { stalls: 3 }, pad: 0.3 }); if (stable) { stx = x; stz = z; srot = rot; break; } }
  const horses = [];
  if (stable) {
    const ax = Math.sin(srot), az = Math.cos(srot); // frente do estábulo
    const tx2 = Math.cos(srot), tz2 = -Math.sin(srot); // ao longo das baias
    for (let k = 0; k < 3; k++) horses.push(mount(ents, k === 1 ? 'warhorse' : 'horse', stx + tx2 * (k - 1) * 2.7 + ax * 0.2, stz + tz2 * (k - 1) * 2.7 + az * 0.2, srot, { coat: ['baio', 'preto', 'tordilho'][k], name: k === 1 ? 'Cavalo de guerra do rei' : 'Cavalo' }));
    put('hay-bale', stx + ax * 3.2, stz + az * 3.2 + 4.5 * tx2, 0.2);
  }
  // ferraria (sudoeste): bigorna, suporte de armas, braseiro aceso, barris
  const fx = -ch + 6, fz = ch - 7;
  put('anvil', fx, fz, 0.3);
  const br = put('brazier', fx + 2, fz - 0.4, 0);
  if (br && lights) { const lt = light(ents, fx + 2, 1.2, fz - 0.4, { name: 'Forja', intensity: 3.5, distance: 7, kelvin: 1700 }); const em = createEntity('emitter', { name: 'Fogo da forja', effect: 'fire', position: [r3(fx + 2), 0.95, r3(fz - 0.4)], size: [0.4, 0.6, 0.4], intensity: 0.55, color: '#ff8a3d' }); ents.push(em); linkFire(br, lt, em); }
  put('weapon-rack', fx - 2.2, fz + 0.8, PI / 2); put('barrel-wine', fx + 3.6, fz + 1.4, 0); put('crate-wood', fx + 3.2, fz + 2.6, 0.4);
  // campo de treino (oeste): bonecos e alvos
  const tx = -ch + 5, tz = kz + 2;
  const dummies = [];
  for (let k = 0; k < 3; k++) { const d = put('training-dummy', tx, tz - 4 + k * 3, PI / 2); if (d) dummies.push(d); }
  for (let k = 0; k < 2; k++) put('archery-target', tx - 1.5, tz + 6 + k * 3, PI / 2);
  // poço e jardim (sudeste): sebes em volta, canteiros, chafariz e macieiras
  put('well', -6, kz + KD / 2 + 7, 0);
  const gx0 = 8, gx1 = ch - 4, gz0 = kz + KD / 2 + 4.5, gz1 = ch - 4;
  if (gx1 - gx0 > 9 && gz1 - gz0 > 7) {
    const gcx = (gx0 + gx1) / 2, gcz = (gz0 + gz1) / 2;
    used.push({ x0: gx0, x1: gx1, z0: gz0, z1: gz1 });
    for (const [a, b] of [[[gx0, gz0], [gx1, gz0]], [[gx1, gz0], [gx1, gz1]], [[gx0, gz1], [gx1, gz1]]]) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 5));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (Math.abs(x - gx0) < 0.1 && z > gcz - 1.5 && z < gcz + 1.5) continue; item(ents, 'hedge', x, 0, z, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), { params: { length: r3(len / n - 0.1) } }); }
    }
    // lado oeste do jardim com passagem no meio
    for (const s of [-1, 1]) { const z0g = s < 0 ? gz0 : gcz + 1.5, z1g = s < 0 ? gcz - 1.5 : gz1; item(ents, 'hedge', gx0, 0, (z0g + z1g) / 2, PI / 2, { params: { length: r3(z1g - z0g) } }); }
    item(ents, 'garden-fountain', gcx, 0, gcz, 0, {});
    for (const [dx, dz] of [[-3.5, -2.4], [3.5, -2.4], [-3.5, 2.4], [3.5, 2.4]]) item(ents, 'flower-bed', gcx + dx, 0, gcz + dz, dz > 0 ? PI : 0, { params: { seed: Math.abs(dx + dz * 3) | 0 } });
    for (const [dx, dz] of [[gx0 + 1.6, gz0 + 1.6], [gx1 - 1.6, gz0 + 1.6], [gx1 - 1.6, gz1 - 1.6]]) tree(ents, R, dx, dz, 'oak', { fruit: 'apple', h: 4.5 });
  }
  // ---- gente do castelo (pátio)
  const knights = [];
  const kn = (x, z, face, name) => { const t = monsterToken('cavaleiro', [x, 0.02, z], face, { name, disposition: 'friendly', show: true }); if (t) { ents.push(t); knights.push(t); } return t; };
  kn(-3.2, ch - 2.2, PI / 2, 'Sir Galvão (guarda do portão)'); kn(3.2, ch - 2.2, PI / 2, 'Sir Percival (guarda do portão)');
  if (dummies.length) { const d = dummies[1] || dummies[0]; kn(d.position[0] + 1.4, d.position[2], PI, 'Sir Lancelote (treinando)'); }
  const sq = P.add(tx + 2.6, 0, tz + 7.5, { role: 'guard', dress: 'guard', name: 'Escudeiro', show: true, facing: PI });
  if (knights[2] && sq) P.talk([knights[2], sq]);
  if (stable) P.add(stx + Math.sin(srot) * 3.0, 0, stz + Math.cos(srot) * 3.0, { role: 'stablehand', name: `${P.first(false)} (cavalariço)`, show: true, facing: 0 });
  P.add(fx + 0.9, 0, fz + 0.4, { role: 'smith', name: `${P.first(false)} (ferreiro)`, show: true, facing: Math.atan2(-0.4, -0.9), fem: false });
  P.talk([P.add(-6 + 1.1, 0, kz + KD / 2 + 7.2, { role: 'servant', dress: 'servant', name: `${P.first(true)} (criada)`, fem: true }), P.add(-6 - 1.0, 0, kz + KD / 2 + 7.4, { role: 'servant', dress: 'servant', name: `${P.first(false)} (criado)`, fem: false })]);
  // arqueiros no alto das torres do castelo
  for (const [x, z] of [[-ch, ch], [ch, ch]]) { const c = cornerT.find(q => Math.hypot(q.x - x, q.z - z) < 1), t = c?.t; P.add(x, t?.terraceY ?? 12.3, z, { role: 'guard', dress: 'guard', name: 'Arqueiro da torre', facing: PI / 2, force: true, ...(t ? { groupId: t.groupId, level: t.floors } : {}) }); }
  populateKeep(keep, P, ents, R, color);
  return { keep, ch, knights, gate, horses };
}

/** Rei e rainha nos tronos, cavaleiros, guardas, nobres à mesa, servos, cozinheiro, estudioso, padre… */
function populateKeep(keep, P, ents, R, color) {
  const rooms = roomsOf(keep.res);
  const gid = keep.res.groupId;
  const obs = obstaclesOf(ents, keep.res.builder, gid);
  const at = (type, L = null) => rooms.find(r => r.type === type && (L == null || r.L === L));
  const stand = (room, o = {}) => { if (!room) return null; const p = freeIn(R, room, obs); return p ? P.add(p[0], room.y, p[1], { level: room.L, groupId: gid, force: true, ...o }) : null; };
  const throneRoom = at('throne-room');
  if (throneRoom) {
    const thrones = ents.filter(e => e.groupId === gid && (e.primitive === 'pack:royal-throne' || e.primitive === 'pack:throne'));
    const big = thrones.find(e => e.primitive === 'pack:royal-throne'), small = thrones.find(e => e.primitive === 'pack:throne');
    const king = big && P.sit(big, { role: 'king', dress: 'king', name: `Rei ${R.pick(KINGS)}`, show: true, fem: false, level: throneRoom.L, groupId: gid, force: true });
    if (king && keep.treasuryDoor) king.inventory = { slots: 8, items: [{ id: uid('it'), kind: 'key', name: 'Chave do tesouro real', icon: '🗝️', qty: 1, weight: 0.05, desc: 'Abre a porta do tesouro do castelo.', data: { doorIds: [keep.treasuryDoor.id] } }] };
    const queen = small && P.sit(small, { role: 'queen', dress: 'queen', name: `Rainha ${R.pick(QUEENS)}`, show: true, fem: true, level: throneRoom.L, groupId: gid, force: true });
    if (king && queen) P.talk([king, queen], 'pleasant');
    // cavaleiros ladeando o tapete e um conselheiro diante do trono
    const B = keep.res.builder;
    if (big) {
      const [lx, lz] = toLocal(B, big.position[0], big.position[2]);
      const [mX, mZ] = B.P(lx, lz + 3.0); // meio do tapete diante do trono
      for (const s of [-1, 1]) {
        const [X, Z] = B.P(lx + s * 1.4, lz + 3.0);
        const t = monsterToken('cavaleiro', [X, throneRoom.y, Z], Math.atan2(mZ - Z, mX - X), { name: s < 0 ? 'Sir Tristão (guarda real)' : 'Sir Gawain (guarda real)', disposition: 'friendly', show: true, level: throneRoom.L });
        if (t) { t.groupId = gid; ents.push(t); }
      }
      const [cX, cZ] = B.P(lx, lz + 4.4);
      const adv = P.add(cX, throneRoom.y, cZ, { role: 'noble', dress: 'noble', name: `Conselheiro ${P.first(false)}`, show: true, fem: false, level: throneRoom.L, groupId: gid, force: true, facing: Math.atan2(big.position[2] - cZ, big.position[0] - cX) });
      if (adv && king) P.talk([king, adv], 'tense');
    }
    stand(throneRoom, { role: 'guard', dress: 'guard', name: 'Guarda real' });
    stand(throneRoom, { role: 'servant', dress: 'servant', name: `${P.first(true)} (criada)`, fem: true });
  }
  const hall = at('great-hall');
  if (hall) {
    const seats = R.shuffle(seatsIn(ents, hall, /bench/));
    const diners = [];
    for (const s of seats.slice(0, 5)) { const t = P.sit(s, { role: 'noble', dress: 'noble', name: `${R.chance(0.5) ? 'Lady' : 'Lorde'} ${P.first(R.chance(0.5))}`, level: hall.L, groupId: gid, force: true }); if (t) diners.push(t); }
    for (let k = 0; k + 1 < diners.length; k += 2) P.talk(diners.slice(k, k + 3));
    stand(hall, { role: 'servant', dress: 'servant', name: `${P.first(false)} (copeiro)`, fem: false });
    stand(hall, { role: 'bard', name: `${P.first(false)}, o menestrel`, show: true, fem: false });
  }
  const kitchen = at('castle-kitchen');
  if (kitchen) { const c = stand(kitchen, { role: 'cook', name: `${P.first(R.chance(0.5))} (cozinheiro)`, show: true }); const h = stand(kitchen, { role: 'servant', dress: 'servant', name: `${P.first(true)} (ajudante de cozinha)`, fem: true }); if (c && h) P.talk([c, h]); }
  const barracks = at('barracks');
  if (barracks) { const g1 = stand(barracks, { role: 'guard', dress: 'guard', name: 'Guarda de folga' }); const st = seatsIn(ents, barracks, /stool/)[0]; const g2 = st ? P.sit(st, { role: 'guard', dress: 'guard', name: 'Guarda de folga', level: barracks.L, groupId: gid, force: true }) : null; if (g1 && g2) P.talk([g1, g2]); }
  stand(at('armory'), { role: 'guard', dress: 'guard', name: 'Mestre de armas', show: true });
  stand(at('castle-library'), { role: 'scholar', dress: 'monk', name: `Frei ${P.first(false)} (estudioso)`, show: true, fem: false });
  const chapel = at('chapel');
  if (chapel) { stand(chapel, { role: 'priest', dress: 'monk', name: `Padre ${P.first(false)}`, show: true, fem: false }); const pew = seatsIn(ents, chapel, /pew/)[0]; if (pew) P.sit(pew, { role: 'faithful', name: `${P.first(true)} (rezando)`, level: chapel.L, groupId: gid, force: true }); }
  const gr = at('guard-room');
  if (gr) { const ss = seatsIn(ents, gr, /stool/).slice(0, 2).map(s => P.sit(s, { role: 'guard', dress: 'guard', name: 'Guarda', level: gr.L, groupId: gid, force: true })); P.talk(ss); }
  const bed = at('royal-bedroom');
  if (bed) stand(bed, { role: 'servant', dress: 'servant', name: `${P.first(true)} (camareira)`, fem: true });
  const solar = at('solar');
  if (solar) { const ch = seatsIn(ents, solar, /chair/); const a = ch[0] && P.sit(ch[0], { role: 'prince', dress: 'prince', name: `Príncipe ${P.first(false)}`, show: true, fem: false, level: solar.L, groupId: gid, force: true }); const b = ch[1] && P.sit(ch[1], { role: 'prince', dress: 'prince', name: `Princesa ${P.first(true)}`, show: true, fem: true, level: solar.L, groupId: gid, force: true }); if (a && b) P.talk([a, b], 'pleasant'); }
  stand(at('servants'), { role: 'servant', dress: 'servant', name: `${P.first(false)} (servo)`, fem: false });
  // um guarda por andar no corredor da escada
  const B = keep.res.builder;
  for (let L = 0; L < keep.floors; L++) {
    const hallX = -keep.W / 2 + 0.9, z = keep.D / 2 - 1.1;
    const [X, Z] = B.P(hallX, z - 1.5 * (L % 2));
    P.add(X, L * FLOOR_H + (L === 0 ? 0.02 : 0), Z, { role: 'guard', dress: 'guard', name: 'Sentinela', level: L, groupId: gid, force: true, facing: Math.atan2(Math.cos(B.th), Math.sin(B.th)) });
  }
}

// ------------------------------------------------------------------ cidade
const STREET_HALF = { main: 2.8, ring: 2.4, lane: 1.8 };
const STREET_HALF_MON = { main: 3.6, ring: 2.2, lane: 1.1 }; // V8 (D3b): avenidas de granito de 7,2 m, ruas de 4,4 m (sarjeta no meio), vielas de 2,2 m
const LAYOUTS = [['round', 'Muralha redonda'], ['octagon', 'Muralha octogonal'], ['square', 'Muralha quadrada']];

function genMedievalCity(o, R) {
  const si = SI[o.size] ?? 1;
  const layout = LAYOUTS.some(l => l[0] === o.layout) ? o.layout : R.pick(['round', 'round', 'octagon', 'square']);
  const N = layout === 'square' ? 4 : layout === 'octagon' ? 8 : 16;
  const MON = monOn();                                // V8 (D3b): cidade monumental (3 níveis); false = gerador antigo
  const ri = MON ? monRadius(o.size) : [64, 82, 100][si];   // raio inscrito (meio dos lanços = portões)
  const Rw = ri / Math.cos(PI / N);                   // raio da muralha nos cantos (circunscrito)
  const outer = [62, 72, 84][si];
  const half = Math.ceil(Math.max(ri + outer, Rw + 14));
  const size = half * 2;
  const color = R.pick(['#7a1420', '#2a3f7a', '#1f5a32', '#5a1f6b']);
  const cityName = R.pick(CITY_NAMES);
  const ops = [{ op: 'fill', layer: 'grass' }];
  const terr = terrainEntity(size, ops, { density: 4.5 });
  terr.res = clamp(Math.round(size / 0.8 / 32) * 32, 256, 512);
  const ents = [terr];
  const P = new People(R, ents, [95, 150, 210][si]);
  const lights = o.lights !== false;
  // V7-Y (1): relevo (padrão: colinas e morros; "plano" = como era). Estradas e rio entram antes de fitMedievalRelief.
  const mac = MON ? makeMacro(o.size, ri, [18, 22, 26][si]) : null; // V8 (D3b): relevo de grande escala (cidadela, cidade alta, cidade baixa, porto)
  const amp = MON ? (MON_AMP[o.relief] ?? MON_AMP.hills) : (RELIEF_AMP[o.relief] ?? RELIEF_AMP.hills);
  const rel = MON ? makeRelief({ seed: `${o.seed}-cidade-relevo`, amp, flatR: 6, rampR: 22, macro: mac.macro }) : amp > 0 ? makeRelief({ seed: `${o.seed}-cidade-relevo`, amp, flatR: 6, rampR: 22 }) : null;

  // ---------------- castelo no centro
  const castle = buildCastle(o, R, ents, ops, P, color);
  const ch = castle.ch;
  const rc = ch + 6.5; // anel em volta do castelo

  // ---------------- muralha da cidade, torres e portões
  const V = k => { const a = (k + 0.5) * 2 * PI / N; return [Math.cos(a) * Rw, Math.sin(a) * Rw]; };
  const WB = new Builder({ groupId: uid('muralha-') });
  WB.ents = ents;
  const WH = MON ? 11 : 7, WT = MON ? 2.4 : 1.8; // V8 (D3b): muralha de 11 m com adarve de 2,4 m
  const gates = [];
  // V7 (Y3, item 17): torres da muralha são ENTRÁVEIS (build/towers.js). A parede para na face da torre (TH = meia
  // largura); cada torre fica alinhada ao lanço e a porta olha para dentro da cidade. Nos anéis com mais de 8 lados só
  // cada 3º vértice tem torre de canto (menos peças).
  const KINDS_W = ['vigia', 'mago', 'prisao'];
  let wallTk = 0;
  // V7-Y8 (item 40): a parede é cortada pelas PEGADAS REAIS das torres (quadrado de 7 ou 8 m girado como a torre).
  // Antes o corte era fixo (3,6 m) e a torre grande (8 m, meia-largura 4 m) entrava 0,4–0,6 m na parede; agora cada
  // ponta da parede recua até não tocar nenhuma torre, e cada torre fica reservada em `used` (nada nasce sobre ela).
  const gateSide = k => Math.abs(Math.sin(((k % N) + N) % N * 4 * PI / N)) < 1e-6;
  const hasCorner = v => { if (N > 8 && (gateSide(v) || gateSide(v + 1))) return false; return N <= 8 || ((v % N) + N) % N % 3 === 0; };
  const sideOfWall = k => { const a = V(k - 1), b = V(k), L = Math.hypot(b[0] - a[0], b[1] - a[1]); const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; let nx = -uz, nz = ux; if (((a[0] + b[0]) / 2) * nx + ((a[1] + b[1]) / 2) * nz > 0) { nx = -nx; nz = -nz; } return { a, b, L, ux, uz, nx, nz }; };
  const wallTower = (x, z, nx, nz, name, big, furn = true) => { // V8-W2 C2: toda torre da muralha tem mobília (fundida por andar)
    // V8 (D3b): torres de 16 m. As torres do portão continuam entráveis (2 andares, build/towers.js) e ganham um coroamento empilhado até 16 m;
    // as demais (cantos e guaritas) são maciças (pack:city-tower: redonda nos cantos, quadrada nas guaritas), sem interior
    if (MON && name !== 'Torre do portão') {
      const corner = name === 'Torre de canto';
      item(ents, 'city-tower', x, 0, z, Math.atan2(nx, nz), { name, params: { r: big ? 4 : 3.4, h: 16, shape: corner ? 'round' : 'square', roof: corner ? 'cone' : 'merlon', color, seed: 1 + (wallTk++ % 5) }, collider: 'none', extra: { blocksVision: true } });
      return { ents: [] };
    }
    const kind = KINDS_W[wallTk++ % KINDS_W.length];
    // V8-W2 C2 (custo): só os portões da cidade e os do castelo têm 4 andares; as outras torres da muralha têm 2 andares fundidos
    // (sem pessoas nas torres pequenas: cada token é uma entidade a mais no desenho; só o portão da cidade tem gente)
    // W3 (item 17): as torres pequenas ganham um baú (chests: true), sem o fogo e o saque do portão (loot: gate).
    const gate = name === 'Torre do portão';
    const t = buildTower({ kind, size: big ? 8 : 7, floors: big && name !== 'Torre de canto' ? 4 : 2, furnish: furn, loot: gate, chests: true, locked: kind === 'prisao' && furn && !big, seed: `${o.seed}-muralha-${wallTk}`, origin: [r3(x), r3(z)], facing: Math.atan2(nx, nz) * 180 / PI, banner: color, people: gate ? (px, py, pz, po) => P.add(px, py, pz, { ...po, force: true }) : null });
    ents.push(...t.ents);
    if (MON && gate) item(ents, 'city-tower', x, 0, z, Math.atan2(nx, nz), { name: 'Coroamento da torre do portão', params: { r: 4, h: 16, y0: 6, shape: 'round', roof: 'cone', color, seed: 3, stage: true }, collider: 'none', extra: { blocksVision: true } });
    return t;
  };
  // 1) geometria: pedaços de cada lanço (quebras a cada 32 m; portão no meio do lanço) e torres (quebras + cantos)
  const towerSpec = (x, z, nx, nz, big) => ({ x, z, nx, nz, big, obb: obb(x, z, big ? 8 : 7, big ? 8 : 7, Math.atan2(nx, nz)) });
  const segs = [], cornerSpecs = [], towerSpecs = [];
  for (let k = 0; k < N; k++) {
    const a = V(k - 1), b = V(k);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const sideAng = k * 2 * PI / N;
    const isGate = Math.abs(Math.sin(sideAng * 2)) < 1e-6; // lanço com o meio num ponto cardeal
    const cuts = isGate ? [0, L / 2 - 7.5, L / 2 + 7.5, L] : [0, L];
    const pts = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const n = Math.max(1, Math.ceil((cuts[i + 1] - cuts[i]) / 32));
      for (let j = 0; j < n; j++) pts.push([cuts[i] + (cuts[i + 1] - cuts[i]) * j / n, cuts[i] + (cuts[i + 1] - cuts[i]) * (j + 1) / n, isGate && i === 1]);
    }
    const S = sideOfWall(k);
    for (const [t0, t1, gateSeg] of pts) {
      const sg = { k, a, b, L, ux, uz, S, t0, t1, gateSeg, sideAng, startBig: false, endBig: false, tower: null };
      if (t0 > 0.01) sg.startBig = isGate && Math.abs(t0 - L / 2) < 9;   // torre de quebra no início (já criada pelo pedaço anterior)
      if (t1 < L - 0.01) {
        sg.endBig = isGate && Math.abs(t1 - L / 2) < 9;                  // torre do portão (grande, mobiliada) ou guarita
        sg.tower = towerSpec(a[0] + ux * t1, a[1] + uz * t1, S.nx, S.nz, sg.endBig);
        towerSpecs.push(sg.tower);
      }
      segs.push(sg);
    }
  }
  for (let v = 0; v < N; v++) if (hasCorner(v)) { const S2 = sideOfWall((v + 1) % N), P0 = V(v); cornerSpecs.push(towerSpec(P0[0], P0[1], S2.nx, S2.nz, true)); }
  const allTowerObbs = [...towerSpecs.map(t => t.obb), ...cornerSpecs.map(t => t.obb)];
  // 2) corte: cada ponta começa na meia-largura da torre e recua até não tocar torre nenhuma (com a espessura da parede)
  const wallRect = (A, Bp) => { const dx = Bp[0] - A[0], dz = Bp[1] - A[1], L = Math.hypot(dx, dz) || 1; return { cx: (A[0] + Bp[0]) / 2, cz: (A[1] + Bp[1]) / 2, hw: L / 2, hd: WT / 2, ry: Math.atan2(-dz / L, dx / L) }; };
  const hitTower = r => allTowerObbs.find(t => obbOverlap(r, t, 0)) || null;
  const cornerCut = 4 / Math.max(Math.abs(Math.cos(2 * PI / N)), Math.abs(Math.sin(2 * PI / N))); // ponta que chega ao canto: diagonal da torre
  for (const sg of segs) {
    const { a, ux, uz, L } = sg;
    sg.s0 = sg.t0 > 0.01 ? (sg.startBig ? 4 : 3.5) : (hasCorner((sg.k - 1 + N) % N) ? 4 : 0);
    sg.s1 = sg.t1 < L - 0.01 ? (sg.tower.big ? 4 : 3.5) : (hasCorner(sg.k) ? cornerCut : 0);
    for (let it = 0; it < 400; it++) {
      if (sg.t1 - sg.t0 - sg.s0 - sg.s1 < 0.3) break;
      const A = [a[0] + ux * (sg.t0 + sg.s0), a[1] + uz * (sg.t0 + sg.s0)], Bp = [a[0] + ux * (sg.t1 - sg.s1), a[1] + uz * (sg.t1 - sg.s1)];
      const hit = hitTower(wallRect(A, Bp));
      if (!hit) break;
      // a torre encostada na ponta inicial empurra essa ponta; a da final, a final
      if (Math.hypot(hit.cx - A[0], hit.cz - A[1]) <= Math.hypot(hit.cx - Bp[0], hit.cz - Bp[1])) sg.s0 += 0.05; else sg.s1 += 0.05;
    }
    sg.len = sg.t1 - sg.t0 - sg.s0 - sg.s1;
  }
  // 3) emissão: parede, ameias, portão e torre de quebra (sempre criada, mesmo se o pedaço for curto)
  const wallTowerObbs = [], walks = []; // V9 (3.1): walks = lanços de muralha com adarve
  for (const sg of segs) {
    const { a, ux, uz, t0, t1, gateSeg } = sg;
    if (sg.len >= 0.3) {
      const A = [a[0] + ux * (t0 + sg.s0), a[1] + uz * (t0 + sg.s0)], Bp = [a[0] + ux * (t1 - sg.s1), a[1] + uz * (t1 - sg.s1)];
      WB.wall(A, Bp, { height: WH, thickness: WT, material: 'stone', name: 'Muralha da cidade', extra: { indestructible: true } });
      const battRot = Math.atan2(-(Bp[1] - A[1]), Bp[0] - A[0]), battP = { length: r3(Math.hypot(Bp[0] - A[0], Bp[1] - A[1])), thick: WT, ...(MON ? { mach: 1 } : {}) };
      if (MON && !gateSeg) {
        // P5 (5.5): parapeito com colisão (walk), lado de dentro da cidade (gapSide) e tampas onde o lanço não termina em torre (caps)
        let nx = -uz, nz = ux; if (nx * (-(A[0] + Bp[0]) / 2) + nz * (-(A[1] + Bp[1]) / 2) < 0) { nx = -nx; nz = -nz; }   // normal do lanço voltada para o centro da cidade
        sg.A = A; sg.nIn = [nx, nz];
        const towerStart = t0 > 0.01 || hasCorner((sg.k - 1 + N) % N), towerEnd = sg.t1 < sg.L - 0.01 || hasCorner(sg.k);
        Object.assign(battP, { walk: 1, gapSide: Math.sin(battRot) * nx + Math.cos(battRot) * nz >= 0 ? 1 : -1, caps: [!towerStart, !towerEnd] });
      }
      const battE = item(ents, 'battlement', (A[0] + Bp[0]) / 2, WH, (A[1] + Bp[1]) / 2, battRot, { params: battP, collider: 'none' });
      if (!gateSeg) walks.push({ A, B: Bp, L: Math.hypot(Bp[0] - A[0], Bp[1] - A[1]), e: battE }); // V9 (3.1)
      // V8 (D3b): talude de pedra na base da muralha (a base de cada lanço = o menor nível do chão, ver medievalRelief.js)
      if (MON && !gateSeg) { sg.batt = battE; sg.talus = item(ents, 'city-talus', (A[0] + Bp[0]) / 2, 0, (A[1] + Bp[1]) / 2, battRot, { params: { length: r3(Math.min(40, Math.hypot(Bp[0] - A[0], Bp[1] - A[1]))), thick: WT, h: 2.6 }, collider: 'none' }); }
      if (gateSeg) {
        const gx = (A[0] + Bp[0]) / 2, gz = (A[1] + Bp[1]) / 2;
        const door = WB.door([gx - ux * 2.3, gz - uz * 2.3], [gx + ux * 2.3, gz + uz * 2.3], { height: 4.6, doorType: 'double', name: 'Portão da cidade', state: 'open', extra: { indestructible: true } });
        const out = [Math.cos(sg.sideAng), Math.sin(sg.sideAng)];
        gates.push({ x: gx, z: gz, out, door, ang: sg.sideAng });
        if (lights) for (const s of [-1, 1]) { const tx = gx + ux * s * 3.4 + out[0] * 1.2, tz = gz + uz * s * 3.4 + out[1] * 1.2; item(ents, 'torch-wall', tx - out[0] * 0.28, 0.15, tz - out[1] * 0.28, Math.atan2(out[0], out[1]), {}); /* V6 (16): o modelo já sobe 1,55 m; encostada na muralha (face a 0,9 m) */ light(ents, tx + out[0] * 0.5, 2.2, tz + out[1] * 0.5, { name: 'Tocha do portão' }); }
      }
    }
    if (sg.tower) { const sp = sg.tower; wallTower(sp.x, sp.z, sp.nx, sp.nz, sp.big ? 'Torre do portão' : 'Torre da muralha', sp.big); wallTowerObbs.push(sp.obb); }
  }
  // torres de canto (alinhadas ao lanço que sai do vértice)
  for (const sp of cornerSpecs) { wallTower(sp.x, sp.z, sp.nx, sp.nz, 'Torre de canto', true); wallTowerObbs.push(sp.obb); }

  // ---------------- ruas
  const roads = []; // { pts, half, layer, kind }
  const road = (pts, kind, layer = kind === 'lane' ? 'dirt' : 'stone') => {
    const r = { pts: pts.map(p => p.map(r3)), half: (MON ? STREET_HALF_MON : STREET_HALF)[kind] || 2, layer, kind };
    roads.push(r);
    ops.push({ op: 'stroke', layer, mode: 'paint', points: r.pts, radius: r3(r.half + 0.4), strength: 1 });
    if (layer === 'stone') ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: r.pts, radius: r3(r.half), strength: 1 }); // sem grama no calçamento
    if (MON && kind === 'ring') ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: r.pts, radius: 0.35, strength: 1 }); // V8 (D3b): sarjeta de terra batida no meio da rua
    return r;
  };
  for (const g of gates) road([[g.out[0] * (ri - 1), g.out[1] * (ri - 1)], [g.out[0] * rc, g.out[1] * rc]], 'main');
  road([[-rc, -rc], [rc, -rc], [rc, rc], [-rc, rc], [-rc, -rc]], 'ring');
  const rm = MON ? ri - 8 - plazaDims(o.size)[1] / 2 : (rc + ri) / 2 + 2; // V8 (D3b): o anel do meio passa pela praça de 40 × 50 m, encostada na cidade baixa
  const M = N === 4 ? 4 : 28;
  const ring2 = Array.from({ length: M + 1 }, (_, k) => { const a = (k + 0.5) * 2 * PI / M + (N === 4 ? 0 : 0); const rr = N === 4 ? rm * Math.SQRT2 : rm; return [Math.cos(a) * rr, Math.sin(a) * rr]; });
  if (MON) {
    // V8 (D3b): os anéis do meio e da muralha ficam abertos no setor noroeste (225° ± 42°): ali é o terraço da cidade alta (catedral e mansões)
    const inNW = p => { let d = Math.atan2(p[1], p[0]) - 5 * PI / 4; d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.abs(d) < 0.73; };
    const openRing = (pts, subdiv) => { // subdivide as arestas (quadrado) para cortar o setor; depois emite os trechos fora do noroeste
      const sub = [];
      for (let k = 0; k + 1 < pts.length; k++) for (let j = 0; j < subdiv; j++) { const t = j / subdiv; sub.push([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t]); }
      sub.push(pts[pts.length - 1]);
      let run = [];
      for (const p of sub) { if (inNW(p)) { if (run.length > 1) road(run, 'ring'); run = []; } else run.push(p); }
      if (run.length > 1) road(run, 'ring');
    };
    openRing(ring2, N === 4 ? 12 : 1);
    // rua da muralha: polígono da muralha recuado 14 m (casas encostadas na muralha de um lado e na rua do outro)
    const rw = (ri - 14) / Math.cos(PI / N), ring3 = Array.from({ length: N + 1 }, (_, k) => { const a = (k + 0.5) * 2 * PI / N; return [Math.cos(a) * rw, Math.sin(a) * rw]; });
    openRing(ring3, Math.max(1, Math.round(28 / N)) * (N === 4 ? 6 : 1));
  } else road(ring2, 'ring');
  // vielas na diagonal (do anel do castelo até perto da muralha)
  for (let k = 0; k < 4; k++) { if (MON && k === 2) continue; /* V8 (D3b): o terraço da cidade alta (noroeste) fica livre para a catedral */ const a = PI / 4 + k * PI / 2; road([[Math.cos(a) * rc * Math.SQRT2, Math.sin(a) * rc * Math.SQRT2], [Math.cos(a) * (ri - 9), Math.sin(a) * (ri - 9)]], 'lane'); }
  // V8 (D3b): vielas radiais entre o anel do meio e a rua da muralha (fora do setor noroeste)
  if (MON) for (let k = 0; k < 8; k++) { const a = PI / 8 + k * PI / 4, dd = Math.atan2(Math.sin(a - 5 * PI / 4), Math.cos(a - 5 * PI / 4)); if (Math.abs(dd) < 0.9) continue; road([[Math.cos(a) * (rm + 3), Math.sin(a) * (rm + 3)], [Math.cos(a) * (ri - 14), Math.sin(a) * (ri - 14)]], 'lane'); }
  // estradas de terra do portão até a borda do mapa (levemente tortas)
  const outRoads = [];
  for (const g of gates) {
    const pts = []; // V8 (D3b): a estrada do leste é reta no modo monumental (leva ao porto e à ponte)
    for (let k = 0; k <= 6; k++) { const d = ri + 1 + (half - 2 - ri - 1) * k / 6; const j = k === 0 || (MON && g.out[0] > 0.9) ? 0 : R.range(-2.5, 2.5); pts.push([g.out[0] * d - g.out[1] * j, g.out[1] * d + g.out[0] * j]); }
    outRoads.push(road(pts, 'main', 'dirt'));
  }

  // ---------------- ocupação: retângulos orientados (construções, praças) + ruas + muralha
  // V8-W2 C3: toda torre (castelo e muralha) reserva a PEGADA REAL (footprint, a mesma do platô em medievalRelief) + 0,2 m (com a folga de 1,8 m dos prédios, ~2 m).
  // Antes só a torre da muralha tinha reserva (8 m) e as torres do portão do castelo não tinham: um prédio nascia a ~0,3 m
  // da torre e o platô (pegada + 1 m) cobria a borda do prédio (desvio de piso no terreno). Ver tools/qa/v7/w2_v7y2_city.md.
  const TOWER_RES = 0.2;
  const towerRes = ents.filter(e => e.footprint && /^torre-/.test(e.groupId || '')).map(e => { const f = e.footprint; return obb((f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2, f.maxX - f.minX + 2 * TOWER_RES, f.maxZ - f.minZ + 2 * TOWER_RES, 0); });
  const used = [obb(0, 0, ch * 2 + 4, ch * 2 + 4), ...wallTowerObbs.map(o => ({ ...o, hw: o.hw + TOWER_RES, hd: o.hd + TOWER_RES })), ...towerRes]; // V7-Y8: torres da muralha reservadas (nada nasce sobre elas)
  const insideWall = (o2, margin) => obbCorners(o2).every(([x, z]) => { for (let k = 0; k < N; k++) { const a = k * 2 * PI / N; if (x * Math.cos(a) + z * Math.sin(a) > ri - margin) return false; } return true; });
  const hitsRoad = (o2, pad = 0.6) => roads.some(rd => { for (let i = 1; i < rd.pts.length; i++) if (segHitsObb(rd.pts[i - 1], rd.pts[i], o2, rd.half + pad)) return true; return false; });
  const isFree = (o2, gap = 1.0) => { const g = { ...o2, hw: o2.hw + gap, hd: o2.hd + gap }; return !used.some(u => obbOverlap(g, u, 0)); };
  const gateZones = gates.map(g => obb(g.x - g.out[0] * 6, g.z - g.out[1] * 6, 16, 12, Math.atan2(g.out[0], g.out[1])));
  used.push(...gateZones);
  /** Lugar ao longo de uma rua (frente virada para ela). → { cx, cz, rotDeg, o } */
  // V7-Y8: folga mínima entre pegadas de prédios = 1,8 m (2 × margem de 0,8 m do platô + 0,2 m): os platôs de dois
  // prédios vizinhos nunca se tocam, então cada pegada tem uma altura só (antes 0,8–1,0 m: platôs sobrepostos)
  const BLDG_GAP = 1.8;
  const along = (rd, W, D, { tries = 60, side = 0, near = null, gap = BLDG_GAP, setback = 0.8 } = {}) => {
    const segs = [];
    let total = 0;
    for (let i = 1; i < rd.pts.length; i++) { const l = Math.hypot(rd.pts[i][0] - rd.pts[i - 1][0], rd.pts[i][1] - rd.pts[i - 1][1]); segs.push([rd.pts[i - 1], rd.pts[i], l]); total += l; }
    for (let k = 0; k < tries; k++) {
      let t = near != null ? clamp(near + R.range(-8, 8), 0, total) : R.range(0, total);
      let seg = segs[0];
      for (const s of segs) { if (t <= s[2]) { seg = s; break; } t -= s[2]; }
      const [a, b, l] = seg;
      const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      const sd = side || (R.chance(0.5) ? 1 : -1);
      const nx = -uz * sd, nz = ux * sd;
      const off = rd.half + setback + D / 2;
      const px = a[0] + ux * t, pz = a[1] + uz * t;
      const cx = px + nx * off, cz = pz + nz * off;
      const th = Math.atan2(-nx, -nz);
      const o2 = obb(cx, cz, W, D, th);
      if (!insideWall(o2, 6) || hitsRoad(o2, 0.3) || !isFree(o2, gap) || (MON && slopeOf(rel, o2, 0.8) > 2.6)) continue;
      return { cx, cz, rotDeg: th * 180 / PI, th, o: o2 };
    }
    return null;
  };

  // ---------------- praça do mercado (rua do sul × anel do meio) e parque (noroeste)
  const plaza = { x: 0, z: rm, w: MON ? plazaDims(o.size)[0] : 30, d: MON ? plazaDims(o.size)[1] : 24 };
  used.push(obb(plaza.x, plaza.z, plaza.w, plaza.d));
  // V7-Y (1): a praça do mercado fica num platô (barracas, chafariz e poço no mesmo nível)
  if (rel) { const pb = { x0: plaza.x - plaza.w / 2, x1: plaza.x + plaza.w / 2, z0: plaza.z - plaza.d / 2 - (MON ? 4 : 0), z1: plaza.z + plaza.d / 2 }; rel.addPad(pb, r3(rel.probe(pb).mean), 5, false); }
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [[r3(-plaza.w / 2 + 3), r3(plaza.z - plaza.d / 2 + 4)], [r3(plaza.w / 2 - 3), r3(plaza.z - plaza.d / 2 + 4)], [r3(plaza.w / 2 - 3), r3(plaza.z + plaza.d / 2 - 4)], [r3(-plaza.w / 2 + 3), r3(plaza.z + plaza.d / 2 - 4)], [r3(-plaza.w / 2 + 3), r3(plaza.z - plaza.d / 2 + 4)]], radius: 4.5, strength: 1 });
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [[-6, plaza.z], [6, plaza.z]], radius: 6, strength: 1 });
  ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: [[r3(-plaza.w / 2 + 6), r3(plaza.z)], [r3(plaza.w / 2 - 6), r3(plaza.z)]], radius: r3(plaza.d / 2 - 1), strength: 1 });
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [[0, ch], [0, rc]], radius: 2.6, strength: 1 }); // portão do castelo → anel
  // W4 (estabelecimentos): chafariz um pouco mais a oeste (x -10,4 em vez de -7,5): libera a fileira de tendas ao longo da rua norte-sul
  item(ents, 'garden-fountain', plaza.x - 10.4, 0, plaza.z + 4.6, 0, { name: 'Chafariz da praça' });
  // V8-W2 C: nove tipos de tenda (cada uma com mostruário e mercadoria próprios); sorteio por cidade
  const tentGoods = [['Frutas e verduras', 'fruit', '🍎'], ['Pães e queijos', 'bread', '🧀'], ['Tecidos', 'cloth', '🧵'], ['Cerâmica', 'pots', '🏺'], ['Boticário: ervas e poções', 'apoth', '🌿'], ['Peixe fresco', 'fish', '🐟'], ['Açougue e linguiças', 'meat', '🥩'], ['Ferraria', 'smith', '⚒️'], ['Taverna ambulante', 'tavern', '🍺']];
  const tentKinds = R.shuffle(tentGoods);
  const nTents = [4, 6, 8][si];
  // W4 (estabelecimentos): as tendas formam um corredor de feira: duas fileiras frente a frente (frente voltada para a rua norte-sul, a
  // 4,6 m do eixo, ~6 m entre as frentes), espaçadas de 4,6 m; abertura de ~6 m no meio para o cruzamento. Ordem: 4 centrais, +2 ao norte, +2 ao sul.
  const tentSpots = [[-4.6, -4.6, PI / 2], [4.6, -4.6, -PI / 2], [-4.6, 4.6, PI / 2], [4.6, 4.6, -PI / 2], [-4.6, -9.2, PI / 2], [4.6, -9.2, -PI / 2], [-4.6, 9.2, PI / 2], [4.6, 9.2, -PI / 2]];
  const shoppers = [], fairTents = [], FR = makeRng(`${o.seed}-feira`);
  // W4 (estabelecimentos): NPCs extras da feira saem de uma fábrica própria (RNG próprio; NÃO entram na contagem de P, então o resto do
  // mapa da mesma semente não muda de lugar). Cota: no máximo 2 por tenda e nunca acima do saldo do teto de P no momento.
  const PF = new People(FR, ents, Math.max(0, Math.min(2 * nTents, P.max - P.n)));
  for (let k = 0; k < nTents; k++) {
    const [dx, dz, rot] = tentSpots[k];
    const x = plaza.x + dx, z = plaza.z + dz;
    const g = tentKinds[k % tentKinds.length];
    const tcol = R.pick(['#b3201f', '#2a3f7a', '#1f6b3a', '#c88a1a', '#6b1f5a']);
    const tent = item(ents, 'market-tent', x, 0, z, rot, { name: `Tenda: ${g[0]}`, params: { color: tcol, goods: g[1], tiers: 1 }, extra: { interact: { type: 'shop', state: 'closed', shop: { kind: 'general', name: `Tenda de ${g[0].toLowerCase()}`, style: 'medieval', items: stallGoods(g[0]) } } } });
    const fx = Math.sin(rot), fz = Math.cos(rot), sx = Math.cos(rot), sz = -Math.sin(rot); // frente e lado (direita) da tenda
    // V8-W2 C: o feirante fica ATRÁS do balcão (balcão em +0,6 m; tampo de 0,2 a 1,0 m), não entre as caixas de trás
    const v = P.add(x - fx * 0.2, 0, z - fz * 0.2, { role: 'vendor', name: `${P.first(R.chance(0.5))} (feirante)`, show: true, facing: Math.atan2(fz, fx), force: true, extra: { shop: tent.interact.shop } });
    const c = R.chance(0.75) ? P.add(x + fx * 1.75, 0, z + fz * 1.75, { role: 'customer', name: `${P.first(R.chance(0.5))} (freguês)` }) : null;
    // W4 (estabelecimentos): 2º freguês na rua da feira, na lateral do 1º (sorteio com RNG próprio: o resto do mapa não muda de lugar)
    if (FR.chance(0.6)) PF.add(x + fx * 2.6 + sx * 0.7 * (FR.chance(0.5) ? 1 : -1), 0, z + fz * 2.6 + sz * 0.7 * (FR.chance(0.5) ? 1 : -1), { role: 'customer', name: `${PF.first(FR.chance(0.5))} (freguês)`, facing: Math.atan2(-fz, -fx) });
    if (v && c) { P.talk([v, c]); shoppers.push(c); }
    fairTents.push({ x, z, rot, goods: g[1], fx, fz, sx, sz });
  }
  // W4 (estabelecimentos): mercadoria solta (barris, caixotes, sacos, carrinhos, cestos, gaiolas, fardos...) atrás e entre as tendas;
  // cada peça é UMA malha (pack:market-clutter, castleAssets.js)
  const CLUTTER_NAME = { barrels: 'Barris', crates: 'Caixotes de mercadoria', sacks: 'Sacos de grãos', barrow: 'Carrinho de mão', cages: 'Gaiolas de galinhas', bales: 'Fardos de feno', baskets: 'Cestos de mercadoria', weapons: 'Barril de armas e escudos', cloth: 'Varal de tecidos', pots: 'Ânforas e potes', fish: 'Tinas de peixe', handcart: 'Carrinho de mercadorias' };
  const fairItem = (kind, x, z, rot) => item(ents, 'market-clutter', x, 0, z, rot, { name: CLUTTER_NAME[kind], params: { kind, seed: FR.int(0, 3) } });
  const BACK = { fruit: ['crates', 'baskets'], bread: ['sacks', 'barrels'], cloth: ['cloth', 'crates'], pots: ['pots', 'handcart'], apoth: ['baskets', 'barrels'], fish: ['fish', 'barrels'], meat: ['cages', 'barrow'], smith: ['weapons', 'barrels'], tavern: ['barrels', 'barrels'] };
  const GAPK = ['barrels', 'crates', 'sacks', 'barrow', 'cages', 'bales', 'baskets', 'handcart', 'crates', 'barrels'];
  for (const t of fairTents) {
    const bk = BACK[t.goods] || ['crates', 'barrels'];
    fairItem(bk[0], t.x - t.fx * 2.2 - t.sx * 0.8, t.z - t.fz * 2.2 - t.sz * 0.8, t.rot);
    if (FR.chance(0.7)) fairItem(bk[1], t.x - t.fx * 2.2 + t.sx * 0.8, t.z - t.fz * 2.2 + t.sz * 0.8, t.rot);
  }
  for (const side of [-1, 1]) {
    const row = fairTents.filter(t => Math.sign(t.x) === side).sort((a, b) => a.z - b.z);
    const at = (zz, back = 0.3) => { const t0 = row[0]; if (t0) fairItem(FR.pick(GAPK), t0.x - t0.fx * back, plaza.z + zz, t0.rot); };
    for (let i = 0; i < row.length; i++) {
      if (i < row.length - 1 && row[i + 1].z - row[i].z < 5) at((row[i].z + row[i + 1].z) / 2 - plaza.z);
    }
    if (row.length) { for (const zz of [row[0].z - plaza.z - 2.3, row[row.length - 1].z - plaza.z + 2.3]) if (Math.abs(zz) <= 11) at(zz); }
  }
  // W4 (estabelecimentos): fregueses passeando no corredor (pares conversando); respeita o teto de NPCs (P.full)
  for (const [cx, cz] of [[0, -1.9], [0.2, 1.9], [0, -7.2]].slice(0, si + 1)) {
    const pair = [-0.5, 0.5].map(d => PF.add(plaza.x + cx + d, 0, plaza.z + cz + FR.range(-0.3, 0.3), { role: 'citizen', name: `${PF.first(FR.chance(0.5))} (na feira)` }));
    PF.talk(pair, 'pleasant');
  }
  // V8 (D3b): contexto dos distritos monumentais (cidade alta, praça, porto, cidadela, detalhes de vida); funções em build/medievalCity.js
  const X = {
    o, R, si, ents, ops, P, rel, mac, ri, ch, rc, rm, N, half, size, color, plaza, gates, roads, used, lights, obb, insideWall, hitsRoad, isFree, Builder, uid, createEntity, drawbridgeEntity, tree, makeRng,
    rowList: [], moatOn: false, outside: null, road,
    it: (id, x, y, z, rot, opt) => item(ents, id, x, y, z, rot, opt), light: (x, y, z, opt) => light(ents, x, y, z, opt), mkWater: d => createEntity('water', d),
  };
  if (MON) X.adarveSpots = monAdarvePick(X, segs, WT);   // P5 (5.6): escadas do adarve reservadas antes de tudo (sem RNG; as ruas principais já estão traçadas)
  if (MON) { X.upper = monUpper(X); X.plazaInfo = monPlaza(X); X.signs = monSigns(X); } // cidade alta primeiro: o terraço noroeste é a única parte plana grande
  // parque com sebes, canteiros, lago e árvores floridas
  // entre o anel do castelo e o do meio (ou entre o do meio e a muralha), longe das ruas e vielas
  const park = { x: 0, z: 0, w: 24, d: 20 };
  let parkO = null;
  for (const [w, d] of [[24, 20], [18, 15], [14, 12]]) {
    for (const a of [PI + 0.4, PI + 1.2, -0.4, -1.2, PI - 0.4, 0.4]) for (const rr of [(rc + rm) / 2, (rm + ri) / 2 - 2]) {
      const q = obb(Math.cos(a) * rr, Math.sin(a) * rr, w, d, 0);
      if (insideWall(q, 5) && !hitsRoad(q, 0.5) && isFree(q, 0.5) && (!MON || slopeOf(rel, q, 0.5) <= 1.6)) { parkO = q; Object.assign(park, { x: q.cx, z: q.cz, w, d }); break; }
    }
    if (parkO) break;
  }
  const parkOk = !!parkO;
  if (parkOk) {
    used.push(parkO);
    const { x: px, z: pz, w: pw, d: pd } = park;
    ents.push(createEntity('water', { name: 'Lago do parque', position: [r3(px), 0.15, r3(pz)], rotation: [0, 0, 0], size: [r3(pw * 0.32), r3(pd * 0.3)], round: true, coast: 0.35, depth: 1.6, waterKind: 'lake', fish: 1, shallowColor: '#3a9fa8', deepColor: '#06283a', floorColor: '#7d6f52', waveHeight: 0.03, waveSpeed: 0.6, foam: true, opacity: 0.9 }));
    ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: [[r3(px), r3(pz)]], radius: r3(Math.min(pw, pd) * 0.18), strength: 1 });
    for (const [dx, dz, rot] of [[-pw / 2 + 1, 0, PI / 2], [pw / 2 - 1, 0, PI / 2]]) item(ents, 'hedge', px + dx, 0, pz + dz, rot, { params: { length: r3(pd - 4) } });
    for (const [dx, dz] of [[-pw * 0.3, -pd * 0.36], [pw * 0.3, -pd * 0.36], [-pw * 0.3, pd * 0.36], [pw * 0.3, pd * 0.36]]) item(ents, 'flower-bed', px + dx, 0, pz + dz, 0, { params: { seed: R.int(0, 3) } });
    for (const [dx, dz] of [[-pw * 0.38, -pd * 0.15], [pw * 0.38, pd * 0.15], [0, -pd * 0.42], [0, pd * 0.42]]) tree(ents, R, px + dx, pz + dz, R.pick(['sakura', 'oak', 'birch', 'willow']), { h: R.range(5, 7) });
    const benches = [];
    for (const [dx, dz, rot] of [[-pw * 0.2, -pd * 0.3, 0], [pw * 0.2, pd * 0.3, PI]]) benches.push(item(ents, 'bench-wood', px + dx, 0, pz + dz, rot, { name: 'Banco do parque' }));
    const sitters = benches.map(b => P.sit(b, { role: 'citizen', name: `${P.first(R.chance(0.5))} (passeando)` })).filter(Boolean);
    const b2 = benches[0] && P.sit(benches[0], { role: 'citizen' });
    if (sitters[0] && b2) P.talk([sitters[0], b2]);
    // crianças brincando no parque
    const kids = [];
    for (let k = 0; k < 3; k++) kids.push(P.add(px + R.range(-3, 3), 0, pz + pd * 0.25 + R.range(-1, 1), { role: 'child', age: 'child', name: R.pick(KIDS) }));
    P.talk(kids, 'pleasant');
  }

  // ---------------- construções: igreja, lojas e casas
  const built = [];
  const mainRoads = roads.filter(r => r.kind === 'main' && r.layer === 'stone');
  const ringRoads = roads.filter(r => r.kind === 'ring');
  const lanes = roads.filter(r => r.kind === 'lane');
  const placeBuilding = (kind, W, D, candidates, opts = {}) => {
    for (const rd of candidates) {
      const s = along(rd, W + (opts.extW || 0), D, opts);
      if (!s) continue;
      used.push(s.o);
      return s;
    }
    return null;
  };
  // igreja no anel do meio (leste)
  if (EXTRA_BUILDINGS.church && o.church !== false && !MON) { // V8 (D3b): na cidade monumental a igreja é a catedral da cidade alta (monUpper)
    const cs = si === 2 ? 'medium' : 'small', [cw, cd] = cs === 'medium' ? [13.5, 21] : [12, 18];
    const s = placeBuilding('church', cw, cd, [...R.shuffle(ringRoads), ...R.shuffle(mainRoads)], { extW: 8, tries: 160 });
    if (s) {
      const res = EXTRA_BUILDINGS.church({ style: 'medieval', seed: `${o.seed}-igreja`, size: cs, origin: [r3(s.cx), r3(s.cz)], rotation: s.rotDeg, furnish: o.furnish !== false, lights });
      ents.push(...res.entities);
      built.push({ kind: 'church', res, s });
      clearUnder(ops, s.o);
    }
  }
  // estabelecimentos medievais (lojas, tavernas, açougue, empório, biblioteca, casa de cura)
  const estList = [
    ['shop', { shopKind: 'weapons' }], ['restaurant', { culture: 'medieval' }], ['shop', { shopKind: 'clothes' }], ['butcher', {}], ['market-small', {}], ['shop', { shopKind: 'general' }],
    ['shop', { shopKind: 'accessories' }], ['restaurant', { culture: 'medieval' }], ['library', {}], ['shop', { shopKind: 'barber' }], ['hospital', {}], ['shop', { shopKind: 'weapons' }],
  ].slice(0, [6, 9, 12][si]);
  const ESTD = { shop: [9, 9], restaurant: [12, 10.5], butcher: [9, 9], 'market-small': [12, 10.5], library: [15, 13.5], hospital: [30, 24] }; // V7-Y (4): a casa de cura mede 30×24 m (era 19,5×15: prédios sobrepostos)
  for (const [type, extra] of estList) {
    const [W, D] = ESTD[type];
    const s = placeBuilding(type, W, D, R.shuffle([...mainRoads, ...ringRoads]), { tries: 90 });
    if (!s) continue;
    const res = generateEstablishment(type, { seed: `${o.seed}-${type}-${built.length}`, style: 'medieval', size: 'small', furnish: o.furnish !== false, lights, ...extra, place: { origin: [r3(s.cx), r3(s.cz)], rotation: s.rotDeg, baseY: 0, theme: 'medieval', torches: true } });
    ents.push(...res.entities);
    built.push({ kind: type, res, s });
    clearUnder(ops, s.o);
  }
  // V8 (D3b): fileiras de casas geminadas de 3–4 andares (peças) ao longo das ruas; as casas com interior viram minoria
  if (MON) X.works = monWorks(X);   // P5 (5.2): a casa em obra é reservada antes das fileiras (com a cidade ainda vazia), com RNG próprio
  if (MON) X.rows = monRows(X, [22, 36, 52][si]);
  // casas (pequenas, grandes e casarões) ao longo de todas as ruas
  const nHouses = MON ? [6, 10, 14][si] : [16, 26, 38][si];
  const allRoads = [...mainRoads, ...ringRoads, ...lanes];
  let houses = 0;
  for (let k = 0; k < nHouses * 6 && houses < nHouses; k++) {
    const big = R.chance(0.3), manor = !big && R.chance(0.06);
    const floors = big || manor ? 2 : 1;
    let W = manor ? 13.5 : big ? R.pick([9, 10.5]) : R.pick([6, 7.5, 7.5, 9]), D = manor ? 10.5 : big ? R.pick([7.5, 9]) : R.pick([6, 7.5]);
    if (floors > 1) { W = Math.max(W, 9); D = Math.max(D, 7.5); }
    const s = placeBuilding('house', W, D, [R.pick(allRoads)], { tries: 16, gap: BLDG_GAP });
    if (!s) continue;
    // 2 andares só alinhado aos eixos (escada girada em ângulo qualquer não passa na validação de alcance)
    const axis = Math.abs(((s.rotDeg % 90) + 90) % 90 - 45) > 44;
    const res = generateHouse({ style: 'medieval', material: R.pick(['wood', 'stone', 'brick', 'plaster', 'wood', 'stone']), width: W, depth: D, floors: axis ? floors : 1, roof: R.pick(['gable', 'gable', 'hip']), origin: [r3(s.cx), r3(s.cz)], rotation: s.rotDeg, seed: `${o.seed}-casa-${houses}`, furnish: o.furnish !== false, detail: o.furnish === false ? 'none' : 'full', interiorWalls: true, power: false });
    ents.push(...res.entities);
    built.push({ kind: manor ? 'manor' : big ? 'house-large' : 'house-small', res, s });
    clearUnder(ops, s.o);
    // barris/caixotes encostados na fachada
    if (R.chance(0.6)) { const id = R.pick(['barrel-wine', 'crate-wood', 'hay-bale', 'sack']); const [X, Z] = res.builder.P(R.range(-W / 2 + 0.8, W / 2 - 0.8) * 0.5 + (R.chance(0.5) ? W * 0.3 : -W * 0.3), D / 2 + 0.7); const b = obb(X, Z, 1, 1, 0); if (!hitsRoad(b, 0.1)) item(ents, id, X, 0, Z, R.range(-0.4, 0.4), {}); }
    houses++;
  }
  // postes de tocha nas ruas principais (poucas luzes de verdade: só perto do castelo e da praça)
  if (lights) for (const [x, z] of [[rc + 3.5, rc + 3.5], [-rc - 3.5, rc + 3.5], [plaza.x - 8, plaza.z - 10.5]]) { item(ents, 'brazier', x, 0, z, 0, { name: 'Braseiro da rua' }); light(ents, x, 1.3, z, { name: 'Braseiro da rua', intensity: 3.5, distance: 9 }); }

  // ---------------- gente: casas, lojas, ruas, portões
  for (const b of R.shuffle(built)) populateBuilding(b, P, ents, R);
  // V9 (3.1): o arqueiro fica no adarve do lanço vizinho ao portão, a 1,4 m da ponta (não dentro da coroa da torre)
  const archers = [];
  const wallSpot = (g, side) => {
    const ax = g.x + side[0] * 7.5, az = g.z + side[1] * 7.5; let best = null, bd = 1e9;
    for (const w of walks) { if (w.L < 3) continue; for (const [p, q] of [[w.A, w.B], [w.B, w.A]]) { const d = Math.hypot(p[0] - ax, p[1] - az); if (d < bd) { bd = d; best = { x: p[0] + (q[0] - p[0]) / w.L * 1.4, z: p[1] + (q[1] - p[1]) / w.L * 1.4, batt: w.e }; } } }
    return best || { x: ax, z: az, batt: null };
  };
  for (const g of gates) {
    const side = [-g.out[1], g.out[0]];
    for (const s of [-1, 1]) P.add(g.x + g.out[0] * 3.2 + side[0] * s * 2.4, 0, g.z + g.out[1] * 3.2 + side[1] * s * 2.4, { role: 'guard', dress: 'guard', name: 'Guarda do portão', facing: Math.atan2(g.out[1], g.out[0]), force: true });
    // V9 (3.1): arqueiro no adarve, ao lado do portão
    { const s = wallSpot(g, side); archers.push([P.add(s.x, WH + 0.18, s.z, { role: 'guard', dress: 'guard', name: 'Arqueiro da muralha', facing: Math.atan2(g.out[1], g.out[0]), force: true }), s.batt]); }
  }
  // pedestres conversando nas ruas e na praça
  const groups = [4, 7, 10][si];
  for (let k = 0, tries = 0; k < groups && tries < 80 && !P.full; tries++) {
    const rd = R.pick(allRoads);
    const i = R.int(1, rd.pts.length - 1), t = R.next();
    const x = rd.pts[i - 1][0] + (rd.pts[i][0] - rd.pts[i - 1][0]) * t, z = rd.pts[i - 1][1] + (rd.pts[i][1] - rd.pts[i - 1][1]) * t;
    if (Math.hypot(x, z) < rc - 1 || used.some(u => obbOverlap(obb(x, z, 2.2, 2.2), u, 0))) continue;
    const n = R.int(2, 3), list = [];
    for (let j = 0; j < n; j++) { const a = j / n * PI * 2 + R.range(-0.3, 0.3); list.push(P.add(x + Math.cos(a) * 0.65, 0, z + Math.sin(a) * 0.65, { role: R.chance(0.15) ? 'child' : 'citizen', age: null })); }
    P.talk(list);
    k++;
  }

  // V7-Y (2, item 40): FOSSO com água em volta da muralha (opção 'Fosso com água'; padrão ligado em cidades médias e
  // grandes). Anel de água (water, como o rio) a MR m da face externa; o terreno sob ele fica num vale plano
  // (rel.addPath com y0 = 0, como o rio), então a água não sobe acima do chão nem pisca. Pontes andáveis (water:bridge)
  // onde as estradas de fora cruzam o anel. Fora do anel ninguém nasce: discFree e dryRoad testam moatDist.
  const MR = 8.5, MW = 3.2;
  const moatOn = o.moat === 'on' || (o.moat === 'auto' && si === 2); // V8-Y (2): padrão desligado; 'auto' = só cidade grande
  const segA = 2 * PI / N;
  const wallR = a => ri / Math.cos(a - Math.round(a / segA) * segA); // raio da muralha nesse ângulo (ri no meio do lanço, Rw no canto)
  const moatPts = [];
  if (moatOn) { const MM = N * 8; for (let k = 0; k <= MM; k++) { const a = k * 2 * PI / MM; const rr = wallR(a) + MR; moatPts.push([r3(Math.cos(a) * rr), r3(Math.sin(a) * rr)]); } }
  const moatDist = (x, z) => (moatPts.length ? distToPoly(x, z, moatPts) : 1e9);
  let moatBridges = 0;
  if (moatOn) {
    ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: moatPts, radius: MW / 2 + 1.2, strength: 1 });
    ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: moatPts, radius: MW / 2 + 0.6, strength: 1 });
    ents.push(createEntity('water', { name: 'Fosso', position: [0, 0.15, 0], size: [0, 0], path: moatPts, width: MW, depth: 1.6, flowSpeed: 0.05, waterKind: 'river', fish: 0, shallowColor: '#5b8f7e', deepColor: '#1c3a38', floorColor: '#4d4536', waveHeight: 0.02, waveSpeed: 0.6, foam: false, opacity: 0.92 }));
    // pontes onde as estradas de fora cruzam o anel (mesma montagem da ponte do rio: a ponte segue a estrada)
    for (const rd of outRoads) {
      let hit = null;
      for (let i = 1; i < rd.pts.length && !hit; i++) for (let j = 1; j < moatPts.length && !hit; j++) {
        const p1 = rd.pts[i - 1], p2 = rd.pts[i], p3 = moatPts[j - 1], p4 = moatPts[j];
        const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
        if (Math.abs(d) < 1e-9) continue;
        const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d, u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]), ang2 = Math.atan2(p4[1] - p3[1], p4[0] - p3[0]);
        hit = { x: p1[0] + (p2[0] - p1[0]) * t, z: p1[1] + (p2[1] - p1[1]) * t, ang, sinX: Math.max(0.4, Math.abs(Math.sin(ang - ang2))) };
      }
      if (!hit) continue;
      // V8 W2-C (1): cada entrada do fosso é uma ponte levadiça (abaixada por padrão; o mestre levanta no menu)
      ents.push(drawbridgeEntity({ x: hit.x, z: hit.z, inward: [-hit.x, -hit.z], gap: MW, inner: MR, width: 4.2 }));
      moatBridges++;
    }
  }

  // V8 (D3b): barbacã + fosso curto + ponte levadiça no portão sul (o do mercado)
  if (MON) { X.moatOn = moatOn; X.gate = monGateworks(X); }

  // ---------------- fora da muralha: rio, fazendas, prados, floresta, inimigos e acampamentos
  const outside = { discs: [], rects: [] };
  X.outside = outside;
  /** Fora da muralha com folga m (por algum lanço do polígono). */
  const outsideWall = (x, z, m) => { for (let k = 0; k < N; k++) { const a = k * 2 * PI / N; if (x * Math.cos(a) + z * Math.sin(a) > ri + m) return true; } return false; };
  const discFree = (x, z, r) => !outside.discs.some(d => Math.hypot(d.x - x, d.z - z) < d.r + r) && outsideWall(x, z, 8 + r) && Math.abs(x) < half - r - 2 && Math.abs(z) < half - r - 2 && !outRoads.some(rd => distToPoly(x, z, rd.pts) < rd.half + r + 1) && moatDist(x, z) > r + 2.5;
  // rio a leste (de norte a sul), com ponte na estrada do leste e um troll embaixo dela
  const rx = MON ? ri + PORT.off : ri + Math.min(26, outer * 0.42); // V8 (D3b): rio largo (20 m) a 40 m da muralha leste; o porto fica na margem oeste
  const river = [];
  for (let k = 0; k <= 12; k++) { const z = -half - 6 + (size + 12) * k / 12; river.push([r3(rx + Math.sin(k * 0.9 + R.range(0, 1)) * (MON ? 3.2 * sstepM(portLen(o.size) / 2 + 8, portLen(o.size) / 2 + 30, Math.abs(z)) : 5)), r3(z)]); }
  ents.push(createEntity('water', { name: 'Rio', position: [0, 0.15, 0], size: [0, 0], path: river, width: MON ? PORT.width : 9, depth: 2.4, flowSpeed: MON ? 1.1 : 0.8, waterKind: 'river', fish: 2, shallowColor: MON ? '#2d4a40' : '#4a9a8e', deepColor: MON ? '#1d2e28' : '#0f3536', floorColor: MON ? '#2a2a22' : '#6f6448', waveHeight: MON ? 0.05 : 0.03, waveSpeed: 1, foam: true, opacity: 0.9 }));
  ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: river, radius: MON ? PORT.width / 2 + 2.5 : 6.5, strength: 1 });
  ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: river, radius: MON ? PORT.width / 2 + 1.5 : 5.5, strength: 1 });
  const riverDist = (x, z) => distToPoly(x, z, river);
  const eastRoad = outRoads.find(rd => rd.pts[1][0] > 0 && Math.abs(rd.pts[1][1]) < Math.abs(rd.pts[1][0]));
  let bridge = null;
  if (eastRoad) {
    let bx = rx; // x do rio na altura da estrada (z ≈ 0)
    for (let i = 1; i < river.length; i++) if (river[i - 1][1] <= 0 && river[i][1] >= 0) { const t = -river[i - 1][1] / (river[i][1] - river[i - 1][1]); bx = river[i - 1][0] + (river[i][0] - river[i - 1][0]) * t; }
    let ez = eastRoad.pts.reduce((a, p) => (Math.abs(p[0] - bx) < Math.abs(a[0] - bx) ? p : a))[1];
    // V6 (item 7): a ponte ATRAVESSA o rio no sentido da estrada (antes girava 90° e ficava deitada ao longo do rio,
    // com a estrada entrando direto na água). Ponto e ângulo do cruzamento estrada × rio.
    let ang = 0, sinX = 1;
    for (let i = 1; i < eastRoad.pts.length; i++) for (let j = 1; j < river.length; j++) {
      const p1 = eastRoad.pts[i - 1], p2 = eastRoad.pts[i], p3 = river[j - 1], p4 = river[j];
      const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
      if (Math.abs(d) < 1e-9) continue;
      const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d, u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      bx = p1[0] + (p2[0] - p1[0]) * t; ez = p1[1] + (p2[1] - p1[1]) * t;
      ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
      sinX = Math.max(0.4, Math.abs(Math.sin(ang - Math.atan2(p4[1] - p3[1], p4[0] - p3[0]))));
    }
    bridge = MON ? monBridgeEntity(bx, ez, ang) : createEntity('prop', { name: 'Ponte de pedra', primitive: 'water:bridge', position: [r3(bx), 0, r3(ez)], rotation: [0, r3(-ang), 0], params: { length: r3(Math.max(16, 9 / sinX + 5)), width: 4.2, pier: false, rails: true }, collider: 'none', surface: 'wood', locked: true, noCompanions: true });
    ents.push(bridge);
    // na margem (fora d'água: token dentro d'água liga o pré-passe completo de profundidade da água todo quadro)
    const troll = monsterToken('troll', [bx + (MON ? 11.5 : 7.2), 0.02, ez + 4.6], PI, { name: 'Troll da ponte', disposition: 'hostile', show: true });
    if (troll) ents.push(troll);
    // pescador na margem
    P.add(bx - (MON ? 12.6 : 6.5), 0, ez + 9, { role: 'fisherman', dress: 'farmer', name: `${P.first(false)} (pescador)`, show: true, facing: 0, fem: false, force: true });
    outside.discs.push({ x: bx, z: ez, r: 10 });
  }
  outside.discs.push(...river.map(([x, z]) => ({ x, z, r: MON ? 14 : 9 })));
  if (MON) { X.port = monPort(X, { xr: rx }); X.portFront = X.port.front; }
  // V7-Y (3, item 40): ENTRADA DE CAVERNA num morro fora da muralha. Escolhe o ponto mais alto em relação ao entorno (rel);
  // boca de pedra escura de frente para a cidade e uma ATP "Entrada da caverna" em frente. A caverna é uma cena gerada
  // pelo genCave e ligada por um par de ATPs quando o mestre cria a cidade (build/caveLink.js).
  let cave = null;
  if (rel && o.cave !== false) {
    // V7-Y8 (2): ENTRADA DE CAVERNA num morro: um morro de 3,2 m sobre o entorno (topo plano de 16 m, encosta de 12 m)
    // é aterrado no ponto escolhido e a boca fica na face da frente, voltada para a cidade. A boca é um arco de pedra
    // escavado: dois pés-direitos e um lintel, abertura escura recuada, pedras de desmoronamento, uma tocha na entrada
    // (mesma luz das tochas de portão) e a ATP dentro da abertura.
    let best = null;
    for (let k = 0; k < 200 && !best; k++) {
      const a = R.range(0, 2 * PI), d = ri + R.range(18, outer - 8);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(x) > half - 12 || Math.abs(z) > half - 12 || !discFree(x, z, 10) || riverDist(x, z) < 16) continue;
      best = { x, z, a };
    }
    if (best) {
      const fx = -Math.cos(best.a), fz = -Math.sin(best.a);  // f = frente da boca (para dentro da cidade)
      const yaw = Math.atan2(fx, fz);                         // local z = f, local x = largura u = (fz, −fx)
      const ux = fz, uz = -fx;
      const P2 = (lx, lz) => [r3(best.x + ux * lx + fx * lz), r3(best.z + uz * lx + fz * lz)];
      const stone = "#8d877c", dark = "#050406";
      // o morro: topo plano centrado 5 m para fora da boca (a boca fica no topo, na beira da frente)
      let ringY = 0; for (let j = 0; j < 6; j++) ringY += rel.at(best.x + 9 * Math.cos(j * PI / 3), best.z + 9 * Math.sin(j * PI / 3));
      const MD = { h: 2.6, half: 5.5, off: 2.5, fall: 10 }; // morro: 3,6 m sobre o entorno; a boca fica 2,5 m à frente do centro (ver readme)
      const mcx = best.x - fx * MD.off, mcz = best.z - fz * MD.off;
      rel.addPad({ x0: mcx - MD.half, x1: mcx + MD.half, z0: mcz - MD.half, z1: mcz + MD.half }, r3(ringY / 6 + MD.h), MD.fall, false);
      // estrutura da boca: um grupo (como as casas), assim as peças de pedra acima do chão não entram na conta de objetos de rua
      const cavGid = uid("caverna-");
      const box = (name, lx, lz, y, sc, color) => { const [X, Z] = P2(lx, lz); ents.push(createEntity("prop", { name, primitive: "box", position: [X, r3(y), Z], rotation: [0, r3(yaw), 0], scale: sc, material: { preset: "standard", color, roughness: 0.95, metalness: 0 }, collider: "none", noCompanions: true, groupId: cavGid })); };
      // abertura escura, recuada no morro (é ela que aparece como "interior")
      box("Boca da caverna", 0, -0.35, 1.45, [2.3, 2.9, 0.5], dark);
      // pés-direitos e lintel de pedra (arco)
      // pés-direitos: paredes de pedra de verdade (a tocha da entrada fica presa numa delas, como nas muralhas)
      for (const s of [-1, 1]) { const A = P2(s * 1.6, -0.7), B = P2(s * 1.6, 0.7); ents.push(createEntity("wall", { name: "Pé-direito da caverna", a: A, b: B, bottom: 0, height: 2.9, thickness: 0.9, material: "stone", color: stone, level: 0, render: true })); }
      box("Lintel da caverna", 0, 0, 3.35, [3.8, 0.9, 1.4], stone);
      box("Pedra do lintel", 0, 0.2, 3.85, [1.6, 0.5, 1.0], "#7b766c");
      // desmoronamento: pedras encostadas no arco e no morro
      for (const [lx, lz, sc] of [[-1.5, 0.7, 1.0], [1.4, 0.8, 0.9], [-3.1, 0.9, 1.2], [3.2, 0.4, 1.4], [-3.6, -1.0, 1.0], [2.6, -1.4, 0.8]]) {
        const [X, Z] = P2(lx, lz); item(ents, "rock", X, 0, Z, R.range(0, 6.28), { name: "Pedra da caverna", scale: [sc, sc * 0.8, sc], collider: "none" });
      }
      { const [X, Z] = P2(-2.5, -1.2); item(ents, "rock-cluster", X, 0, Z, R.range(0, 6.28), { name: "Pedras da entrada", collider: "none" }); }
      // tocha na entrada: presa no pé-direito esquerdo (mesmo modelo e mesma luz das tochas de portão)
      { const [tX, tZ] = P2(-1.6, 0.75); item(ents, "torch-wall", tX, 0.15, tZ, yaw, {}); if (lights) { const [lX, lZ] = P2(-1.6, 1.45); light(ents, lX, 2.2, lZ, { name: "Tocha da caverna" }); } }
      // ATP dentro da abertura (um pouco à frente do fundo escuro): quem entra vai para a caverna
      const [axp, azp] = P2(0, 0.25);
      ents.push(createEntity("gmarea", { mode: "teleport", name: "Entrada da caverna", position: [axp, 0, azp], pts: [[-1.1, -1.1], [1.1, -1.1], [1.1, 1.1], [-1.1, 1.1]], cross: "party" }));
      cave = { x: r3(best.x), z: r3(best.z), ax: axp, az: azp };
      outside.discs.push({ x: best.x, z: best.z, r: 8 });
    }
  }
  // fazendas ao sul e a oeste: plantações cercadas, sede, estábulo/celeiro, medas, espantalho, pasto com animais
  const farmSpots = [];
  const farmAng = [PI / 2 + 0.55, PI / 2 - 0.5, PI - 0.5].slice(0, [1, 2, 3][si]);
  const fauna = { cow: 0, sheep: 0, chicken: 0, deer: 0, rabbit: 0, boar: 0, horse: 0 };
  const apts = [];
  const animal = (id, x, z, rot, box = null) => {
    const sep = /cow|deer|boar/.test(id) ? 2.2 : id === 'sheep' ? 1.3 : 0.6;
    for (let k = 0; k < 8; k++) {
      let px = x + (k ? R.range(-2, 2) : 0), pz = z + (k ? R.range(-2, 2) : 0);
      if (box) { px = clamp(px, box[0], box[1]); pz = clamp(pz, box[2], box[3]); }
      if (apts.some(a => Math.hypot(a[0] - px, a[1] - pz) < Math.max(sep, a[2]))) continue;
      apts.push([px, pz, sep]);
      outside.discs.push({ x: px, z: pz, r: sep > 2 ? 1 : 0.6 }); // W5: o animal entra nas reservas (toco/arbusto/pedra sorteados depois não caem em cima)
      item(ents, id, px, 0, pz, rot, { params: { seed: R.int(0, 99) } });
      fauna[id]++;
      return true;
    }
    // V7-Y7: sem sorteio extra (o gerador não sai do lugar): varredura determinística em espiral ao redor do ponto
    for (let r = 0.5; r <= 4; r += 0.5) for (let s = 0; s < 12; s++) {
      const ang = s * PI / 6, px = x + Math.cos(ang) * r, pz = z + Math.sin(ang) * r;
      if (box && (px < box[0] || px > box[1] || pz < box[2] || pz > box[3])) continue;
      if (apts.some(a => Math.hypot(a[0] - px, a[1] - pz) < Math.max(sep, a[2]))) continue;
      apts.push([px, pz, sep]);
      outside.discs.push({ x: px, z: pz, r: sep > 2 ? 1 : 0.6 });
      item(ents, id, px, 0, pz, rot, { params: { seed: Math.abs(Math.round(px * 7 + pz * 13)) % 100 } });
      fauna[id]++;
      return true;
    }
    return false;
  };
  // V9 (4.3): 2 culturas por fazenda, sem repetir, com sorteio próprio (o resto da cidade sai igual)
  const FC = makeRng(`${o.seed}-culturas`), crops = pickCrops(FC, 'europa', 2 * farmAng.length);
  for (const a of farmAng) {
    // V7-Y7: o anel do fosso (≈ ri + 8,5) tirou as três fazendas da cidade grande (nenhuma nascia). Sem sorteio extra:
    // se ri + 27 está bloqueado, tenta raios fixos mais afastados.
    let cx = 0, cz = 0, found = false;
    for (const dd of [27, 31, 35, 39, 43]) {
      const d = ri + dd;
      cx = Math.cos(a) * d; cz = Math.sin(a) * d;
      if (discFree(cx, cz, 16) && riverDist(cx, cz) >= 26) { found = true; break; }
    }
    if (!found) continue;
    outside.discs.push({ x: cx, z: cz, r: 17 });
    farmSpots.push([cx, cz]);
    const F = new Builder({ groupId: uid('fazenda-'), origin: [cx, cz], rotation: (a - PI / 2) * 180 / PI });
    F.ents = ents;
    const k0 = 2 * (farmSpots.length - 1);
    for (const [fx, fz, kind] of [[-7, -6, crops[k0]], [6, -6, crops[k0 + 1]]]) {
      const crop = cropProps(kind);
      F.item('crop-field', fx, 0, fz, 0, { name: crop.name, params: { w: 10, d: 8, ...crop.params }, collider: 'none' });
      const [X, Z] = F.P(fx, fz);
      ops.push(...cutUnder(X, Z, F.th, 10, 8)); // V9 (4.3): o corte antigo não acompanha o giro da fazenda
      ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: [[r3(X - 3), r3(Z)], [r3(X + 3), r3(Z)]], radius: 4.2, strength: 1 });
    }
    F.prop('fence', 0, 0, -10.6, 0, { name: 'Cerca', params: { length: 26, height: 1.1, style: 'wood' }, surface: 'wood' });
    F.item('scarecrow', -0.4, 0, -6, 0.3, {});
    // sede da fazenda
    const hz = 7.5;
    const hres = generateHouse({ style: 'medieval', material: 'wood', width: 9, depth: 7.5, floors: 1, roof: 'gable', origin: F.P(-6, hz), rotation: F.th * 180 / PI, seed: `${o.seed}-fazenda-${farmSpots.length}`, furnish: o.furnish !== false, detail: 'full', interiorWalls: true, power: false });
    ents.push(...hres.entities);
    built.push({ kind: 'farmhouse', res: hres, s: null });
    // estábulo aberto com mula e medas de feno
    F.item('stable', 7.5, 0, hz + 1.5, PI, { params: { stalls: 2 } });
    const [mx, mz] = F.P(7, hz + 1.2);
    mount(ents, 'donkey', mx, mz, F.R(PI / 2), { name: 'Mula da fazenda' });
    F.item('haystack', 1.8, 0, hz + 4.5, 0, {}); F.item('hay-bale', 2.6, 0, hz - 1.5, 0.3, {});
    // galinhas no terreiro
    for (let k = 0; k < [3, 4, 5][si]; k++) { const [X, Z] = F.P(R.range(-3, 3), hz - 4.2 + R.range(-1, 1)); animal('chicken', X, Z, R.range(0, 6.28)); }
    // fazendeiros
    const [f1x, f1z] = F.P(-7, -1.2), [f2x, f2z] = F.P(-5.6, -1.6);
    P.talk([P.add(f1x, 0, f1z, { role: 'farmer', dress: 'farmer', name: `${P.first(false)} (lavrador)`, fem: false, force: true }), P.add(f2x, 0, f2z, { role: 'farmer', dress: 'farmer', name: `${P.first(true)} (lavradora)`, fem: true, force: true })]);
  }
  // pasto cercado com vacas, ovelhas e cavalos
  {
    let pc = null;
    for (let k = 0; k < 30 && !pc; k++) { const a = R.range(PI * 0.6, PI * 1.4), d = ri + R.range(20, outer - 22); const x = Math.cos(a) * d, z = Math.sin(a) * d; if (discFree(x, z, 13) && riverDist(x, z) > 20) pc = [x, z]; }
    if (pc) {
      const [px, pz] = pc, pw = 22, pd = 16;
      outside.discs.push({ x: px, z: pz, r: 14 });
      for (const [a, b] of [[[-pw / 2, -pd / 2], [pw / 2, -pd / 2]], [[pw / 2, -pd / 2], [pw / 2, pd / 2]], [[pw / 2, pd / 2], [-pw / 2, pd / 2]], [[-pw / 2, pd / 2], [-pw / 2, -pd / 2]]]) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(len / 4);
        for (let k = 0; k < n; k++) { if (Math.abs(a[0] - b[0]) < 0.1 && a[0] > 0 && k === Math.floor(n / 2)) continue; const t = (k + 0.5) / n; ents.push(createEntity('prop', { name: 'Cerca do pasto', primitive: 'fence', params: { length: r3(len / n), height: 1.2, style: 'wood' }, position: [r3(px + a[0] + (b[0] - a[0]) * t), 0, r3(pz + a[1] + (b[1] - a[1]) * t)], rotation: [0, r3(Math.atan2(-(b[1] - a[1]), b[0] - a[0])), 0], collider: 'box', surface: 'wood', noCompanions: true })); }
      }
      apts.push([px - pw / 2 + 2.2, pz - pd / 2 + 2.2, 2.4]); // meda de feno
      const inBox = [px - pw / 2 + 1.6, px + pw / 2 - 1.6, pz - pd / 2 + 1.6, pd / 2 + pz - 1.6];
      for (let k = 0; k < [1, 2, 3][si]; k++) {
        for (let t = 0; t < 12; t++) {
          const hx = px + R.range(-pw / 2 + 2.5, pw / 2 - 2.5), hz = pz + R.range(-pd / 2 + 2.5, pd / 2 - 2.5);
          if (apts.some(a => Math.hypot(a[0] - hx, a[1] - hz) < 2.6)) continue;
          apts.push([hx, hz, 2.6]);
          mount(ents, k % 2 ? 'pinto' : 'horse', hx, hz, R.range(0, 6.28), { coat: R.pick(['baio', 'preto', 'tordilho', 'malhado']) });
          fauna.horse++;
          break;
        }
      }
      for (let k = 0; k < [3, 5, 7][si]; k++) animal('cow', px + R.range(-pw / 2 + 2, -1), pz + R.range(-pd / 2 + 2, pd / 2 - 2), R.range(0, 6.28), inBox);
      for (let k = 0; k < [5, 8, 11][si]; k++) animal('sheep', px + R.range(1, pw / 2 - 1.5), pz + R.range(-pd / 2 + 1.5, pd / 2 - 1.5), R.range(0, 6.28), inBox);
      item(ents, 'haystack', px - pw / 2 + 2.2, 0, pz - pd / 2 + 2.2, 0, {});
      P.add(px + pw / 2 + 1.4, 0, pz + 1.6, { role: 'shepherd', dress: 'farmer', name: `${P.first(R.chance(0.5))} (pastor)`, show: true, facing: PI, force: true });
    }
  }
  // acampamentos de monstros (na floresta, longe dos portões)
  const camps = [];
  const nCamps = [1, 2, 3][si];
  const campAngles = R.shuffle([-PI * 0.75, -PI * 0.25, PI * 0.75, PI * 0.25 + 0.25, -PI * 0.5 - 0.35]);
  const tribes = R.shuffle(['goblin', 'orc', 'kobold', 'gnoll', 'bugbear']);
  for (const a of campAngles) {
    if (camps.length >= nCamps) break;
    for (const f of [0.62, 0.72, 0.52]) {
      const d = ri + outer * f;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const csz = si === 2 && camps.length === 0 ? 'medium' : 'small';
      const rr = csz === 'medium' ? 13 : 10.5;
      if (!discFree(x, z, rr + 8) || riverDist(x, z) < rr + 14) continue;
      const rot = Math.atan2(-x, -z) * 180 / PI; // portão virado para a cidade
      const camp = buildMonsterCamp({ tribe: tribes[camps.length], size: csz, seed: `${o.seed}-acampamento-${camps.length}`, origin: [r3(x), r3(z)], rotation: rot, lights });
      ents.push(...camp.entities);
      ops.push(...campGroundOps(camp));
      outside.discs.push({ x, z, r: rr + 9 });
      camps.push({ x: r3(x), z: r3(z), tribe: camp.tribe, name: camp.name, monsters: camp.monsters });
      break;
    }
  }
  // bandidos na estrada do oeste (fogueira apagada) e lobos/urso/javalis na floresta do norte
  const westRoad = outRoads.find(rd => rd.pts[1][0] < 0 && Math.abs(rd.pts[1][1]) < Math.abs(rd.pts[1][0]));
  const enemies = [];
  if (westRoad) {
    const p = westRoad.pts[4];
    const bx = p[0], bz = p[1] + 7;
    if (discFree(bx, bz, 3)) {
      outside.discs.push({ x: bx, z: bz, r: 4 });
      const fire = item(ents, 'campfire', bx, 0, bz, 0, { name: 'Fogueira dos bandidos', collider: 'none' });
      linkFire(fire);
      for (let k = 0; k < 3; k++) { const a = k * 2.1; const t = monsterToken('bandido', [bx + Math.cos(a) * 1.7, 0.02, bz + Math.sin(a) * 1.7], a + PI, { name: `Bandido ${k + 1}`, disposition: 'hostile' }); if (t) { ents.push(t); enemies.push(t.monster.id); } }
    }
  }
  const forestSpot = (r, zMax = -(ri * 0.4)) => { for (let k = 0; k < 40; k++) { const x = R.range(-half + 6, half - 6), z = R.range(-half + 6, zMax); if (discFree(x, z, r) && riverDist(x, z) > 10) { outside.discs.push({ x, z, r }); return [x, z]; } } return null; };
  { const w = forestSpot(4); if (w) for (let k = 0; k < [3, 4, 5][si]; k++) { const t = monsterToken('lobo', [w[0] + R.range(-2.5, 2.5), 0.02, w[1] + R.range(-2.5, 2.5)], R.range(0, 6.28), { name: `Lobo ${k + 1}` }); if (t) { ents.push(t); enemies.push('lobo'); } } }
  for (let k = 0; k < [1, 1, 2][si]; k++) { const b = forestSpot(3); if (b) { const t = monsterToken('urso-pardo', [b[0], 0.02, b[1]], R.range(0, 6.28), { name: 'Urso-pardo' }); if (t) { ents.push(t); enemies.push('urso-pardo'); } } }
  for (let k = 0; k < [2, 3, 4][si]; k++) { const b = forestSpot(1.5); if (b) animal('boar', b[0], b[1], R.range(0, 6.28)); }
  // prados floridos com cervos e coelhos (oeste/sul)
  const meadow = (n, id, r = 1.2, group = 1) => { for (let k = 0, made = 0; k < n * 6 && made < n; k++) { const a = R.range(PI * 0.35, PI * 1.5), d = ri + R.range(12, outer - 8); const x = Math.cos(a) * d, z = Math.sin(a) * d; if (!discFree(x, z, r * group) || riverDist(x, z) < 9) continue; outside.discs.push({ x, z, r }); for (let j = 0; j < group && made < n; j++, made++) animal(id, x + R.range(-1.5, 1.5) * (j > 0), z + R.range(-1.5, 1.5) * (j > 0), R.range(0, 6.28)); } };
  meadow([4, 6, 8][si], 'deer', 1.5, 2);
  meadow([5, 8, 10][si], 'rabbit', 0.6, 1);
  for (let k = 0; k < [10, 16, 22][si]; k++) { const a = R.range(PI * 0.3, PI * 1.6), d = ri + R.range(9, outer - 6); const x = Math.cos(a) * d, z = Math.sin(a) * d; if (discFree(x, z, 0.8) && riverDist(x, z) > 8) item(ents, 'flowers', x, 0, z, R.range(0, 6.28), {}); }
  // viajantes chegando pelas estradas
  // V7-P2: o ponto do viajante tem que ser terra firme (antes, pts[2] podia cair no leito do rio, sob a ponte,
  // e os dois ficavam parados em y −1,5). Testa os dois pontos de nascimento; se a estrada não tiver lugar seco, pula.
  const dryRoad = (p) => riverDist(p[0] + 1.2, p[1] + 0.6) > 8 && riverDist(p[0] + 1.4, p[1] - 0.6) > 8 && riverDist(p[0], p[1]) > 8 && moatDist(p[0], p[1]) > 4;
  for (const rd of outRoads.slice(0, [2, 3, 4][si])) {
    const p = rd.pts.slice(2).find(dryRoad);
    if (!p) continue;
    const t1 = P.add(p[0] + 1.2, 0, p[1] + 0.6, { role: 'traveler', name: `${P.first(R.chance(0.5))} (viajante)` });
    const t2 = P.add(p[0] + 1.4, 0, p[1] - 0.6, { role: 'traveler', name: `${P.first(R.chance(0.5))} (viajante)` });
    P.talk([t1, t2]);
  }
  // floresta: densa ao norte, esparsa no resto (fora das fazendas, estradas, rio e acampamentos)
  const nTrees = [130, 200, 280][si];
  let trees = 0;
  for (let k = 0; k < nTrees * 12 && trees < nTrees; k++) {
    const x = R.range(-half + 3, half - 3), z = R.range(-half + 3, half - 3);
    const north = z < -ri * 0.2;
    if (!north && R.chance(0.72)) continue;
    if (!discFree(x, z, 1.4) || riverDist(x, z) < 8) continue;
    if (!outsideWall(x, z, 12)) continue;
    outside.discs.push({ x, z, r: north ? 1.6 : 2.6 });
    tree(ents, R, x, z, north ? R.pick(['pine', 'pine', 'oak', 'birch']) : R.pick(['oak', 'birch', 'oak']), { season: o.season });
    trees++;
  }
  for (let k = 0, made = 0; k < 400 && made < Math.round(nTrees * 0.45); k++) {
    const x = R.range(-half + 3, half - 3), z = R.range(-half + 3, half - 3);
    if (!discFree(x, z, 0.9) || riverDist(x, z) < 7) continue;
    outside.discs.push({ x, z, r: 0.9 });
    item(ents, R.pick(['bush', 'bush', 'rock', 'stump', 'log', 'rock-cluster', 'mushroom']), x, 0, z, R.range(0, 6.28), {});
    made++;
  }

  // V8 (D3b): estandartes da cidadela e detalhes de vida (varais, obra, aves, poeira, fumaça, braseiros)
  if (MON) { X.citadel = monCitadel(X); X.slope = monSlope(X); X.details = monDetails(X); }

  // ---------------- NPCs: todos medievais (os vendedores dos estabelecimentos não trazem a época)
  for (const e of ents) if (e.kind === 'token' && e.npc && !e.npc.era) e.npc.era = 'medieval';
  const B2 = size + 10;
  const tokens = ents.filter(e => e.kind === 'token');
  // V7-Y (1): estradas (dentro e fora) e rio entram no relevo; depois o chão, os prédios e a muralha se ajustam
  if (rel) {
    for (const rd of [...roads, ...outRoads]) rel.addPath(rd.pts, rd.half, 1.2);
    if (moatPts.length) rel.addPath(moatPts, 1.8, 3, 0); // V7-Y (2): fosso num vale plano (a água não sobe)
    if (river.length) rel.addPath(river, MON ? PORT.width / 2 - 0.5 : 5, MON ? 3.5 : 5, MON ? PORT.bed : 0); // rio num vale plano, com margens em talude (V8 D3b: leito a −1 m no porto)
    if (X.moatPath) rel.addPath(X.moatPath, 1.8, 3, 0);
    fitMedievalRelief({ ents, rel, terr, castleHalf: ch, ...(MON ? { castleY: mac.HC, castleFall: 6 } : {}) });
    for (const [t, b] of archers) if (t && b) t.position[1] = r3(b.position[1] + 0.2); // V9 (3.1): acompanha a altura final do lanço
    if (MON) X.adarve = monAdarve(X.adarveSpots, ents, rel);   // P5 (5.6): escadas de pedra do adarve (y absoluto, depois do relevo)
    if (MON) monGateGrade(ents);   // P5 (5.7): a grade levadiça fecha a passagem até a verga da barbacã (altura depois do relevo)
  }
  // V8 (D3b, decisão do dono): casas geminadas com interior e moradores (depois do relevo: y absoluto)
  let PS = null;
  if (MON && rel) {
    const RS = makeRng(`${o.seed}-sobrados`), lit = new Set(X.rowList.filter((_, i) => i % 5 === 2).slice(0, [4, 6, 8][si]));
    const list = [];
    let closed = 0;
    for (const h of X.rowList) {
      const g = rowFloorLift(terr, rel, h, h.e.position[1]);
      if (g > 0.55) { closed++; continue; }
      const sb = buildRowInterior(h, { g, lit: lit.has(h) && lights, candles: lights, uid, itemBox });
      ents.push(...sb.ents);
      list.push(sb);
    }
    PS = new People(RS, ents, Math.max(list.length, P.max - P.n));   // teto: o que sobra do orçamento de NPCs (mínimo: 1 morador por casa)
    populateRows(list, PS, RS);
    X.sobrados = { open: list.length, closed, residents: PS.n, lit: [...lit].filter(h => h.e.groupId).length };
  }
  // V9 (4.3): cidade sem nenhum campo (nenhuma fazenda coube): no fim, um campo menor num vazio fora da muralha
  if (!ents.some(e => e.primitive === 'pack:crop-field')) {
    const obstacles = [...cropObstacles(ents), ...pathBoxes(ops)];
    for (const rd of [...roads, ...outRoads]) obstacles.push(...lineBoxes(rd.pts, rd.half + 1.2));
    for (const [w, d] of [[10, 8], [8, 6], [6, 5]]) {
      const s = findFieldSpot(FC, {
        half, w, d, obstacles, height: rel ? rel.at : null,
        accept: b => { const rr = Math.hypot(b.hx, b.hz); return outsideWall(b.x, b.z, rr + 8) && riverDist(b.x, b.z) >= rr + 6 && moatDist(b.x, b.z) >= rr + 4; },
      });
      if (!s) continue;
      const crop = cropProps(pickCrops(FC, 'europa', 1)[0]), y = (x, z) => (rel ? r3(rel.at(x, z)) : 0);
      item(ents, 'crop-field', s.x, y(s.x, s.z), s.z, s.a, { name: crop.name, collider: 'none', params: { w, d, ...crop.params } });
      const sx = r3(s.x + Math.cos(s.a) * 2), sz = r3(s.z - Math.sin(s.a) * 2);
      item(ents, 'scarecrow', sx, y(sx, sz), sz, s.a);
      ops.push(...cutUnder(s.x, s.z, s.a, w, d));
      break;
    }
  }
  return {
    entities: ents,
    scene: {
      name: cityName,
      environment: MON ? envPreset(o.preset === 'night' ? 'night' : 'day') : { sky: true, skyPreset: 'day', timeOfDay: 10.5, ambient: 1, fog: { enabled: false } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.5 },
      background: { color: '#4a6b34' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -B2 / 2, minZ: -B2 / 2, size: B2 },
    },
    city: {
      name: cityName, layout, wallRadius: r3(Rw), wallInRadius: ri, gates: gates.length, placed: built.length, wanted: estList.length + nHouses + 1 + farmAng.length,
      npcs: P.n + (PS ? PS.n : 0), tokens: tokens.length + (PS ? PS.n : 0), houses, shops: built.filter(b => !/house|manor|church|farmhouse/.test(b.kind)).length, camps, fauna, enemies, trees, river: !!river.length, bridge: !!bridge, moat: moatPts.length ? { r: MR, width: MW, bridges: moatBridges } : null, cave,
      castle: { half: ch, floors: castle.keep.floors, rooms: castle.keep.res.rooms.map(r => `${r.L}:${r.type}`), knights: castle.knights.length, horses: castle.horses.length },
      buildings: built.map(b => ({ kind: b.kind, title: b.res.title || null, groupId: b.res.groupId })),
      mon: MON ? { levels: { citadel: mac.HC, upper: mac.YU, lower: mac.HL, port: PORT.PL }, wallH: WH, upper: X.upper, slope: X.slope, rows: X.rows, port: X.port, gate: X.gate, citadel: X.citadel, details: X.details, works: X.works || null, adarve: X.adarve || null, sobrados: X.sobrados || null, plaza: { w: plaza.w, d: plaza.d, x: r3(plaza.x), z: r3(plaza.z) } } : null,
    },
  };
}

/** Tira a grama de baixo da construção (o piso não atravessa a grama). */
function clearUnder(ops, o2) {
  const c = Math.cos(o2.ry), s = Math.sin(o2.ry);
  const long = o2.hw >= o2.hd;
  const r = Math.min(o2.hw, o2.hd) + 0.8;
  const l = Math.max(0, Math.max(o2.hw, o2.hd) - r * 0.6);
  const ax = long ? l : 0, az = long ? 0 : l;
  const p = (x, z) => [r3(o2.cx + x * c + z * s), r3(o2.cz - x * s + z * c)];
  ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [p(-ax, -az), p(ax, az)], radius: r3(r), strength: 1 });
}

/** Mercadorias das tendas da feira. */
function stallGoods(kind) {
  const it = (id, name, icon, price, spawn) => ({ id, name, icon, price, category: 'Feira', ...(spawn ? { spawn } : {}) });
  if (/Açougue/.test(kind)) return [it('carne', 'Carne de porco (1 kg)', '🥩', 4), it('linguica', 'Linguiça', '🌭', 2), it('toucinho', 'Toucinho defumado', '🥓', 3)];
  if (/Boticário|poções/.test(kind)) return [it('pocao', 'Poção simples', '🧪', 12), it('erva', 'Erva curativa', '🌿', 5), it('antidoto', 'Antídoto', '⚗️', 15), it('ungüento', 'Unguento de bálsamo', '🫙', 6)];
  if (/Ferraria/.test(kind)) return [it('espada', 'Espada curta', '🗡️', 25), it('escudo', 'Escudo de madeira', '🛡️', 12), it('elmo', 'Elmo de ferro', '⛑️', 18), it('prego', 'Pregos (20)', '📎', 2)];
  if (/Taverna/.test(kind)) return [it('cerveja', 'Caneco de cerveja', '🍺', 1), it('vinho', 'Taça de vinho', '🍷', 2), it('sopa', 'Sopa quente', '🍲', 2, 'food-soup')];
  if (/Frutas/.test(kind)) return [it('maca', 'Maçãs (3)', '🍎', 2, 'food-fruit'), it('pao', 'Pão rústico', '🍞', 1, 'food-bread')];
  if (/Pães/.test(kind)) return [it('pao', 'Pão rústico', '🍞', 1, 'food-bread'), it('queijo', 'Queijo', '🧀', 3), it('bolo', 'Bolo de mel', '🍰', 4, 'food-cake')];
  if (/Peixe/.test(kind)) return [it('peixe', 'Peixe fresco', '🐟', 3), it('sopa', 'Sopa de peixe', '🍲', 2, 'food-soup')];
  if (/Ervas/.test(kind)) return [it('erva', 'Erva curativa', '🌿', 5), it('pocao', 'Poção simples', '🧪', 12)];
  if (/Tecidos/.test(kind)) return [it('capa', 'Capa de lã', '🧥', 8), it('linho', 'Rolo de linho', '🧵', 4)];
  if (/Cerâmica/.test(kind)) return [it('jarro', 'Jarro de barro', '🏺', 3), it('tigela', 'Tigela', '🥣', 1)];
  return [it('martelo', 'Martelo', '🔨', 6), it('corda', 'Corda (10 m)', '🪢', 3), it('tocha', 'Tocha', '🔥', 1)];
}

/** V8 (D3b): moradores dos sobrados — 1º passe: um morador por casa (garantido); 2º passe: família (cônjuge, filhos) até o teto. */
function populateRows(list, PS, R) {
  const fams = list.map(sb => ({ sb, sur: R.pick(MED_SUR), n: R.int(1, 4), fam: [] }));
  const place = (f, k) => {
    const { sb } = f, kid = k >= 2 && R.chance(0.6), fem = k === 1 ? !f.fam[0]?.t.npc || f.fam[0].t.npc.base !== 'fem' : R.chance(0.5);
    const room = k === 0 ? sb.rooms[0] : R.pick(sb.rooms);
    const name = kid ? `${R.pick(KIDS)} ${f.sur}` : `${PS.first(fem)} ${f.sur}`;
    const o = { role: kid ? 'child' : 'resident', age: kid ? 'child' : null, fem, name, level: room.L, groupId: sb.gid };
    let t = null;
    if (R.chance(0.4)) { const s = R.pick(sb.seats.filter(q => (q.level ?? 0) === room.L)); if (s) t = PS.sit(s, o); }
    if (!t) { const p = freeIn(R, room, sb.obs); if (p) t = PS.add(p[0], room.y, p[1], o); }
    if (t) f.fam.push({ t, room });
  };
  for (const f of fams) place(f, 0);
  for (const f of R.shuffle(fams.slice())) for (let k = 1; k < f.n && !PS.full; k++) place(f, k);
  for (const f of fams) {
    const byRoom = new Map();
    for (const m of f.fam) { const l = byRoom.get(m.room) || []; l.push(m.t); byRoom.set(m.room, l); }
    for (const l of byRoom.values()) if (l.length >= 2) PS.talk(l.slice(0, 3), 'pleasant');
  }
}

/** Moradores, fregueses e fiéis de uma construção da cidade. */
function populateBuilding(b, P, ents, R) {
  const res = b.res;
  const rooms = roomsOf(res);
  if (!rooms.length) return;
  const B = (res.building || res).builder, gid = res.groupId;
  const obs = obstaclesOf(ents, B, gid);
  const stand = (room, o = {}) => { if (!room) return null; const p = freeIn(R, room, obs); return p ? P.add(p[0], room.y, p[1], { level: room.L, groupId: gid, ...o }) : null; };
  if (/house|manor|farmhouse/.test(b.kind)) {
    const sur = R.pick(MED_SUR);
    const n = b.kind === 'manor' ? R.int(3, 4) : b.kind === 'house-large' ? R.int(2, 3) : R.int(1, 2);
    const ground = rooms.filter(r => r.L === 0);
    const fam = [];
    for (let k = 0; k < n && !P.full; k++) {
      const kid = k >= 2 && R.chance(0.6), fem = k === 1 ? true : R.chance(0.5);
      const room = R.pick(k < 2 ? ground : rooms);
      const name = kid ? `${R.pick(KIDS)} ${sur}` : `${P.first(fem)} ${sur}`;
      let t = null;
      if (R.chance(0.4)) { const s = R.pick(seatsIn(ents, room)); if (s) t = P.sit(s, { role: kid ? 'child' : 'resident', age: kid ? 'child' : null, fem, name, level: room.L, groupId: gid }); }
      if (!t) t = stand(room, { role: kid ? 'child' : 'resident', age: kid ? 'child' : null, fem, name });
      if (t) fam.push({ t, room });
    }
    const byRoom = new Map();
    for (const f of fam) { const l = byRoom.get(f.room) || []; l.push(f.t); byRoom.set(f.room, l); }
    for (const l of byRoom.values()) if (l.length >= 2) P.talk(l.slice(0, 3), 'pleasant');
    if (b.kind === 'manor') stand(rooms.find(r => r.type === 'kitchen') || ground[0], { role: 'servant', dress: 'servant', name: `${P.first(true)} (criada)`, fem: true });
    return;
  }
  if (b.kind === 'church') {
    const nave = rooms.find(r => r.type === 'nave') || rooms[0];
    for (const pew of R.shuffle(seatsIn(ents, nave, /pew/)).slice(0, 3)) P.sit(pew, { role: 'faithful', name: `${P.first(R.chance(0.5))} (fiel)`, level: nave.L, groupId: gid });
    return;
  }
  // estabelecimentos: freguês conversando com o vendedor + clientes sentados na taverna
  const vendors = ents.filter(e => e.kind === 'token' && e.groupId === gid && e.npc);
  for (const v of vendors.slice(0, 2)) {
    if (P.full) break;
    const f = v.facing || 0, x = v.position[0] + Math.cos(f) * 1.9, z = v.position[2] + Math.sin(f) * 1.9;
    const room = rooms.find(r => r.L === (v.level ?? 0) && inRoom(B, r, x, z));
    if (!room) continue;
    const [lx, lz] = toLocal(B, x, z);
    if (obs.some(q => q.L === room.L && overlap({ x0: lx - 0.3, x1: lx + 0.3, z0: lz - 0.3, z1: lz + 0.3 }, q))) continue;
    obs.push({ L: room.L, x0: lx - 0.4, x1: lx + 0.4, z0: lz - 0.4, z1: lz + 0.4 });
    const c = P.add(x, room.y, z, { level: room.L, groupId: gid, role: 'customer', name: `${P.first(R.chance(0.5))} (freguês)` });
    if (c) P.talk([v, c], 'pleasant');
  }
  for (const room of rooms.filter(r => /dining|tavern/.test(r.type))) {
    const seats = R.shuffle(seatsIn(ents, room, /bench|stool|chair/)).slice(0, 4);
    const ds = seats.map(s => P.sit(s, { role: 'diner', name: `${P.first(R.chance(0.5))} (cliente)`, level: room.L, groupId: gid })).filter(Boolean);
    for (let k = 0; k + 1 < ds.length; k += 2) P.talk(ds.slice(k, k + 2));
  }
  if (b.kind === 'hospital' || b.kind === 'library') stand(rooms.find(r => r.L === 0 && /reception|library-hall|ward/.test(r.type)) || rooms[0], { role: b.kind === 'hospital' ? 'patient' : 'scholar', name: `${P.first(R.chance(0.5))} (${b.kind === 'hospital' ? 'paciente' : 'leitor'})` });
}

registerMapType({
  id: 'medieval-city', label: 'Cidade medieval', icon: '🏰', cat: 'mapa', layouts: LAYOUTS,
  desc: 'Cidade grande murada com castelo de vários andares no centro (rei, cavaleiros, servos), praça do mercado, igreja, lojas, tavernas, casas com moradores, parque; fora: fazendas, pasto, rio com peixes e ponte, floresta com animais, inimigos e acampamentos de monstros',
}, genMedievalCity);
export { genMedievalCity, buildKeep, roleRecipe };
