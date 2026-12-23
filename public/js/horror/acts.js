// V7 (pacote T, itens 3, 20 e 22) — catálogo PURO (cliente, servidor e geradores; sem THREE/DOM) dos mapas de terror:
//   ACTS    gente perturbada (token.hact = { k, t, p:[x,y,z], w?:[dx,dz,len] }) — chorar, balançar, rezar, cavar…
//   SCENES  cenas em loop entre tokens (token.hscene = { id, k, r, t, ph? }) — esfaquear, estrangular, devorar,
//           erguer pelo pescoço, decapitar (dispara quando alguém chega perto), briga de monstros, canibais
//   RIGS    corpo preso (token.rig = { m, a?:[x,y,z], l? }) — pendurado pelo pescoço / pelos pés, em cima da mesa, no chão
//   hxSpawn monstro a criar (token.hxSpawn = { seed, lv, need, preset? }) — o cliente troca por um monstro ALEATÓRIO do
//           criador de terror (ou o predefinido `preset`) antes de criar (mods/horrorScenes.js → prepare): token com ficha.
// Também os ajudantes dos geradores: corpos (com sangue, decapitados, pendurados), cenas e "assombrar" os NPCs comuns.
import { createEntity } from '../shared/entities.js';

const r3 = n => Math.round(n * 1000) / 1000;
/** Sorteio determinístico com a mesma interface dos geradores (next, range, pick, chance, int, shuffle). */
export function rngOf(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0 || 1;
  const next = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const R = { next, range: (x, y) => x + (y - x) * next(), pick: arr => arr[Math.floor(next() * arr.length)], chance: p => next() < p, int: (x, y) => x + Math.floor(next() * (y - x + 1)) };
  R.shuffle = arr => { const b = arr.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  return R;
}

// ------------------------------------------------------------------ gente perturbada
/** place: 'stand' | 'floor' (sentado no chão) | 'kneel'; near: 'wall' | 'door' | 'body' | 'grave' (o gerador procura). */
export const ACTS = [
  { id: 'sob', label: 'Chorando no chão, abraçando os joelhos', icon: '😭', anim: 'hn_sob', place: 'floor', sfx: ['wail', 0.18, 9] },
  { id: 'rock', label: 'Balançando no canto, mãos na cabeça', icon: '🫨', anim: 'hn_rock', place: 'floor', sfx: ['whisper', 0.35, 7] },
  { id: 'mutter', label: 'Falando sozinho', icon: '🗣️', anim: 'hn_mutter', place: 'stand', sfx: ['whisper', 0.45, 5] },
  { id: 'stare', label: 'Encarando a parede', icon: '🧍', anim: 'hn_stare', place: 'stand', near: 'wall' },
  { id: 'headwall', label: 'Batendo a cabeça na parede', icon: '🤕', anim: 'hn_headwall', place: 'stand', near: 'wall', hit: 'thud' },
  { id: 'scratch', label: 'Arranhando a porta', icon: '🚪', anim: 'hn_scratch', place: 'stand', near: 'door', sfx: ['scrape', 0.35, 3] },
  { id: 'pray', label: 'Rezando desesperado de joelhos', icon: '🙏', anim: 'hn_pray', place: 'kneel', sfx: ['whisper', 0.4, 6] },
  { id: 'ritual', label: 'Ritual (braços erguidos, prostrando)', icon: '🕯️', anim: 'hn_ritual', place: 'kneel', sfx: ['whisper', 0.5, 4] },
  { id: 'dig', label: 'Cavando uma cova', icon: '⚰️', anim: 'hn_dig', place: 'stand', near: 'grave', hit: 'dig', tool: 'quarterstaff' },
  { id: 'cpr', label: 'Tentando reanimar um corpo', icon: '🫀', anim: 'hn_cpr', place: 'kneel', near: 'body', sfx: ['wail', 0.15, 8] },
  { id: 'cradle', label: 'Ninando um corpo (ou uma boneca)', icon: '🧸', anim: 'hn_cradle', place: 'floor', sfx: ['whisper', 0.25, 7] },
  { id: 'shiver', label: 'Abraçado em si, tremendo', icon: '🥶', anim: 'hn_shiver', place: 'stand' },
  { id: 'cower', label: 'Encolhido, escondido', icon: '🫣', anim: 'hn_cower', place: 'stand', sfx: ['breath', 0.25, 5] },
  { id: 'wander', label: 'Andando sem rumo (vai e volta)', icon: '🚶', anim: 'walk_tired', place: 'stand', path: true },
];
export const ACT_BY = Object.fromEntries(ACTS.map(a => [a.id, a]));

// ------------------------------------------------------------------ cenas em loop
/**
 * roles: { r, anim, kind: 'person'|'monster'|'corpse'|'any', lie?, dx, dz (posição local: +x = frente do 1º papel,
 * +z = esquerda), face (giro relativo ao 1º papel, rad), lift? (m, sobe a vítima) }. period (s) = um ciclo da animação;
 * hits = [instante 0..1, papel que sangra, força]. need (monstro): corpos aceitos, arma.
 */
export const SCENES = [
  { id: 'stab', label: 'Esfaqueando alguém no chão', icon: '🔪', period: 20 / 11, sound: 'stab',
    roles: [{ r: 'killer', kind: 'person', anim: 'hs_stab', dx: 0, dz: 0, face: 0, tool: 'knife' }, { r: 'victim', kind: 'person', anim: 'hs_stabbed', lie: true, dx: 0.52, dz: 0.33, face: Math.PI / 2 }],
    hits: [[0.27, 'victim', 0.8], [0.77, 'victim', 0.8]] },
  { id: 'strangle', label: 'Estrangulando', icon: '🫳', period: 1.6, sound: 'choke',
    roles: [{ r: 'killer', kind: 'person', anim: 'hs_strangle', dx: 0, dz: 0, face: 0 }, { r: 'victim', kind: 'person', anim: 'hs_choked', dx: 0.42, dz: 0, face: 0 }], hits: [] },
  { id: 'feed', label: 'Monstro devorando um corpo', icon: '🍖', period: 2.4, sound: 'feed',
    roles: [{ r: 'monster', kind: 'monster', anim: 'hs_feed', dx: 0, dz: 0, face: 0, need: { bodies: ['humano', 'curvado', 'gigante', 'rastejante'] } }, { r: 'corpse', kind: 'corpse', dx: 0.62, dz: 0.3, face: Math.PI / 2 }],
    hits: [[0.4, 'corpse', 0.6]] },
  { id: 'cannibal', label: 'Gente devorando um corpo', icon: '🩸', period: 2.4, sound: 'feed',
    roles: [{ r: 'killer', kind: 'person', anim: 'hs_feed', dx: 0, dz: 0, face: 0 }, { r: 'corpse', kind: 'corpse', dx: 0.62, dz: 0.3, face: Math.PI / 2 }],
    hits: [[0.4, 'corpse', 0.5]] },
  { id: 'lift', label: 'Monstro erguendo a vítima pelo pescoço', icon: '🫴', period: 1.6, sound: 'choke',
    roles: [{ r: 'monster', kind: 'monster', anim: 'hs_lift', dx: 0, dz: 0, face: 0, need: { bodies: ['gigante', 'humano', 'curvado'], minH: 2.5 } }, { r: 'victim', kind: 'person', anim: 'hs_lifted', dx: 0.72, dz: -0.08, face: Math.PI, lift: 0.55 }],
    hits: [] },
  { id: 'decap', label: 'Monstro decapitando (golpe quando alguém chega perto)', icon: '🪓', period: 20 / 11, sound: 'chop', trigger: 7,
    roles: [{ r: 'monster', kind: 'monster', anim: 'hs_menace', post: 'hs_chop', dx: 0, dz: 0, face: 0, need: { bodies: ['gigante', 'humano', 'curvado'], weapon: true } }, { r: 'victim', kind: 'person', anim: 'hs_execute', dx: 0.85, dz: -0.1, face: 0 }],
    hits: [[0.42, 'victim', 1]] },
  { id: 'brawl', label: 'Monstro contra monstro', icon: '👹', period: 2, sound: 'brawl',
    roles: [{ r: 'a', kind: 'monster', anim: 'hs_brawl_a', dx: 0, dz: 0, face: 0, need: { bodies: ['humano', 'curvado', 'gigante', 'rastejante'] } }, { r: 'b', kind: 'monster', anim: 'hs_brawl_b', dx: 1.1, dz: 0, face: Math.PI, need: { bodies: ['humano', 'curvado', 'gigante', 'rastejante'] } }],
    hits: [[0.25, 'b', 0.6], [0.75, 'a', 0.6]] },
];
export const SCENE_BY = Object.fromEntries(SCENES.map(s => [s.id, s]));
export const roleOf = (k, r) => SCENE_BY[k]?.roles.find(x => x.r === r) || null;

// ------------------------------------------------------------------ corpos presos
export const RIGS = [
  { id: 'hang', label: 'Pendurado pelo pescoço (corda)', icon: '🪢' },
  { id: 'feet', label: 'Pendurado pelos pés (gancho)', icon: '🪝' },
  { id: 'table', label: 'Deitado em cima (mesa, maca, altar)', icon: '🛏️' },
  { id: 'floor', label: 'Preso no chão (não desliza)', icon: '📌' },
];
export const RIG_BY = Object.fromEntries(RIGS.map(r => [r.id, r]));
/** Campos do terror no token (só o mestre/servidor escrevem). */
export const HX_KEYS = ['hact', 'hscene', 'rig', 'hxSpawn'];

// ------------------------------------------------------------------ validação (servidor)
const num = (v, a, b, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
const vec3 = v => (Array.isArray(v) && v.length === 3 && v.every(n => Number.isFinite(Number(n))) ? v.map(n => r3(Number(n))) : null);
export function normAct(v) {
  if (!v || typeof v !== 'object' || !ACT_BY[v.k]) return null;
  const o = { k: v.k, t: Math.round(num(v.t, 0, 1e15, 0)) };
  const p = vec3(v.p); if (p) o.p = p;
  if (Array.isArray(v.w) && v.w.length === 3) o.w = [r3(num(v.w[0], -1, 1)), r3(num(v.w[1], -1, 1)), r3(num(v.w[2], 0.5, 8, 2.5))];
  return o;
}
export function normScene(v) {
  if (!v || typeof v !== 'object' || !SCENE_BY[v.k] || !roleOf(v.k, v.r)) return null;
  const o = { id: String(v.id || '').replace(/[^\w-]/g, '').slice(0, 40) || 'cena', k: v.k, r: v.r, t: Math.round(num(v.t, 0, 1e15, 0)) };
  if (v.ph === 'post') o.ph = 'post';
  return o;
}
export function normRig(v) {
  if (!v || typeof v !== 'object' || !RIG_BY[v.m]) return null;
  const o = { m: v.m };
  const a = vec3(v.a); if (a) o.a = a;
  if (v.l != null) o.l = r3(num(v.l, 0.1, 12, 1));
  return o;
}

// ------------------------------------------------------------------ ajudantes dos geradores
const CORPSE_NAMES = ['Cadáver', 'Corpo', 'Corpo mutilado', 'Vítima', 'Corpo sem identificação', 'Morto'];
/** Token de corpo (morto, com ragdoll; sem ficha). o: { name, facing, level, groupId, style:'back'|'prone'|'sprawl', decap, limbs, rig, role } */
export function corpseToken(x, y, z, R, o = {}) {
  const style = o.style || R.pick(['back', 'back', 'prone', 'sprawl']);
  const limbs = o.limbs || (o.decap ?? R.chance(0.25) ? { head: true } : R.chance(0.15) ? { [R.pick(['armL', 'armR', 'legL', 'legR'])]: true } : null);
  const e = createEntity('token', {
    name: o.name || R.pick(CORPSE_NAMES), position: [r3(x), r3(y + 0.02), r3(z)], facing: r3(o.facing ?? R.range(-Math.PI, Math.PI)),
    disposition: 'neutral', level: o.level ?? 0, ...(o.groupId ? { groupId: o.groupId } : {}), showName: false,
    npc: { role: o.role || 'corpse', seed: Math.floor(R.next() * 1e9), ...(o.age ? { age: o.age } : {}) },
    vision: { enabled: false, range: 10, mode: 'normal' }, pose: 'dead', effects: [{ conditionId: 'dead', name: 'Morto' }], noSheet: true, corpse: true,
    deathStyle: { k: style === 'sprawl' ? 'back' : style, v: style === 'sprawl' ? 1 : 0 },
    ...(limbs ? { limbs } : {}), ...(o.rig ? { rig: o.rig } : {}),
  });
  return e;
}
/** Corpo pendurado: entidade no chão embaixo; a corda sai de `anchor` (teto, galho, viga). by: 'hang' (pescoço) | 'feet'. */
export function hangedToken(x, floorY, z, anchorY, R, o = {}) {
  const m = o.by || (R.chance(0.7) ? 'hang' : 'feet');
  const H = 1.72; // altura típica do boneco (a física usa a altura real do token)
  // corda: do âncora até o pescoço (pés ~ 0,35–0,6 m do chão) ou até os pés (cabeça a ~0,25 m do chão)
  const len = m === 'hang' ? Math.max(0.25, anchorY - (floorY + R.range(0.35, 0.6) + H * 0.86)) : Math.max(0.2, anchorY - (floorY + R.range(0.2, 0.45) + H));
  return corpseToken(x, floorY, z, R, { ...o, style: 'back', decap: m === 'hang' ? false : (o.decap ?? R.chance(0.2)), rig: { m, a: [r3(x), r3(anchorY), r3(z)], l: r3(len) }, name: o.name || (m === 'hang' ? 'Enforcado' : 'Corpo pendurado') });
}
/** Monstro a criar (o cliente sorteia o projeto no criador de terror). need = { bodies, weapon, minH }; V9: preset = id fixo */
export function monsterSpawn(x, y, z, R, o = {}) {
  return createEntity('token', {
    name: o.name || 'Monstro', position: [r3(x), r3(y + 0.02), r3(z)], facing: r3(o.facing ?? R.range(-Math.PI, Math.PI)), disposition: 'hostile',
    level: o.level ?? 0, ...(o.groupId ? { groupId: o.groupId } : {}), showName: false,
    hxSpawn: { seed: Math.floor(R.next() * 1e9), lv: r3(o.lv ?? R.range(0.45, 0.85)), ...(o.need ? { need: o.need } : {}), ...(o.preset ? { preset: o.preset } : {}) },
    ...(o.hscene ? { hscene: o.hscene } : {}),
  });
}
let _sceneN = 0;
/**
 * Cena em loop no ponto (x, z) virada para `facing` (1º papel). Devolve as entidades novas (pessoas = NPCs comuns que o
 * diálogo veste; monstros = hxSpawn; corpos = corpseToken). o: { level, groupId, y, R, t (início, ms) }
 */
export function sceneTokens(kind, x, y, z, facing, R, o = {}) {
  const S = SCENE_BY[kind];
  if (!S) return [];
  const id = `hs${Date.now().toString(36).slice(-4)}${(++_sceneN).toString(36)}${Math.floor(R.next() * 1e4).toString(36)}`;
  const c = Math.cos(facing), s = Math.sin(facing);
  const out = [];
  for (const ro of S.roles) {
    const px = x + ro.dx * c - ro.dz * s, pz = z + ro.dx * s + ro.dz * c;
    const f = facing + (ro.face || 0);
    const base = { level: o.level ?? 0, groupId: o.groupId, facing: f };
    const hs = { id, k: kind, r: ro.r, t: o.t ?? 0 };
    let e;
    if (ro.kind === 'monster') e = monsterSpawn(px, y, pz, R, { ...base, need: ro.need, hscene: hs, lv: R.range(0.5, 0.9) });
    else if (ro.kind === 'corpse') { e = corpseToken(px, y, pz, R, { ...base, style: R.pick(['back', 'prone']), decap: R.chance(0.3) }); e.hscene = hs; }
    else {
      e = createEntity('token', {
        name: ro.r === 'victim' ? R.pick(['Vítima', 'Sobrevivente', 'Desconhecido(a)']) : R.pick(['Assassino(a)', 'Louco(a)', 'Vulto', 'Estranho(a)']),
        position: [r3(px), r3(y + 0.02), r3(pz)], facing: r3(f), disposition: ro.r === 'victim' ? 'neutral' : 'hostile', level: base.level, ...(o.groupId ? { groupId: o.groupId } : {}),
        npc: { role: ro.r === 'victim' ? 'victim' : 'killer', seed: Math.floor(R.next() * 1e9) }, showName: false, vision: { enabled: false, range: 10, mode: 'normal' },
        hscene: hs, ...(ro.tool ? { hxTool: ro.tool } : {}),
      });
    }
    out.push(e);
  }
  return out;
}

// ------------------------------------------------------------------ NPCs comuns → gente perturbada (item 22)
const segDist = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9; let t = ((px - a[0]) * dx + (pz - a[1]) * dz) / l2; t = Math.max(0, Math.min(1, t)); const qx = a[0] + dx * t, qz = a[1] + dz * t; return [Math.hypot(px - qx, pz - qz), qx, qz]; };
const levelOf = e => (typeof e.level === 'number' ? e.level : 0);
/** Parede/porta mais perto (até maxD) no andar: { d, qx, qz, nx, nz } (n = da parede para o ponto). */
function nearestSeg(list, x, z, maxD) {
  let best = null;
  for (const w of list) {
    if (Math.abs((w.a[0] + w.b[0]) / 2 - x) > maxD + 8 || Math.abs((w.a[1] + w.b[1]) / 2 - z) > maxD + 8) continue;
    const [d, qx, qz] = segDist(x, z, w.a, w.b);
    if (d > maxD || (best && d >= best.d)) continue;
    const l = d || 1; best = { d, qx, qz, nx: (x - qx) / l, nz: (z - qz) / l, w };
  }
  return best;
}
const segX = (p1, p2, a, b) => { const d = (p2[0] - p1[0]) * (b[1] - a[1]) - (p2[1] - p1[1]) * (b[0] - a[0]); if (Math.abs(d) < 1e-9) return false; const u = ((a[0] - p1[0]) * (b[1] - a[1]) - (a[1] - p1[1]) * (b[0] - a[0])) / d, v = ((a[0] - p1[0]) * (p2[1] - p1[1]) - (a[1] - p1[1]) * (p2[0] - p1[0])) / d; return u > 0 && u < 1 && v > 0 && v < 1; };

/**
 * Assombra os NPCs de um mapa de terror (depois de criados os moradores): nada de conversa alegre — conversa sombria,
 * gente sentada morta ou de olhar vazio, e cada um que estava de pé ganha um comportamento perturbado pelo lugar
 * (parede → encarar/bater a cabeça; porta → arranhar; igreja/cemitério → rezar/cavar; casa → chorar, balançar, ninar…).
 * Alguns viram corpos. Devolve { acts, corpses, grim }.
 */
export function hauntPeople(ents, R, o = {}) {
  const walls = ents.filter(e => e.kind === 'wall' && e.a && e.b && e.state !== 'destroyed');
  const doors = ents.filter(e => e.kind === 'door' && e.a && e.b);
  const byL = (list, L) => list.filter(w => levelOf(w) === L);
  const wallsL = new Map(), doorsL = new Map();
  const W = L => wallsL.get(L) || (wallsL.set(L, byL(walls, L)), wallsL.get(L));
  const D = L => doorsL.get(L) || (doorsL.set(L, byL(doors, L)), doorsL.get(L));
  const stat = { acts: 0, corpses: 0, grim: 0, killed: [] };
  const people = ents.filter(e => e.kind === 'token' && e.npc && !e.hscene && !e.hact && !e.corpse && !e.hxSpawn && !e.shop && !/cultist|executioner|gravedigger/.test(e.npc.role || ''));
  // conversas: as alegres viram sombrias (sussurros, choro, olhar vazio) ou se desfazem
  const groups = new Map();
  for (const e of people) if (e.social?.k === 'talk') { const g = groups.get(e.social.g) || []; g.push(e); groups.set(e.social.g, g); }
  for (const g of groups.values()) {
    if (R.chance(0.55)) { for (const e of g) { e.social = { ...e.social, m: 'grim' }; stat.grim++; } continue; }
    for (const e of g) delete e.social;
  }
  const seatedDeath = o.seatedDeath ?? 0.3, corpseChance = o.corpseChance ?? 0.12;
  for (const e of people) {
    const L = levelOf(e), x = e.position[0], z = e.position[2];
    e.npc = { ...e.npc, mood: 'haunted' };
    if (e.social?.m === 'grim') continue;
    // sentados: alguns morreram ali (cabeça tombada); os outros, olhar vazio
    if (e.pose === 'sit' || e.pose === 'sit_floor') {
      if (R.chance(seatedDeath)) { e.pose = 'dead'; e.effects = [{ conditionId: 'dead', name: 'Morto' }]; e.deathStyle = { k: 'sit', v: R.chance(0.4) ? 1 : 0 }; e.noSheet = true; e.corpse = true; e.name = R.pick(CORPSE_NAMES); if (R.chance(0.2)) e.limbs = { head: true }; stat.corpses++; stat.killed.push(e); }
      else e.expression = R.pick(['sad', 'hn_void', 'scared', 'hn_sob']);
      continue;
    }
    if (R.chance(corpseChance)) { Object.assign(e, { pose: 'dead', effects: [{ conditionId: 'dead', name: 'Morto' }], deathStyle: { k: R.pick(['back', 'prone']), v: R.chance(0.4) ? 1 : 0 }, noSheet: true, corpse: true, name: R.pick(CORPSE_NAMES) }); delete e.social; if (R.chance(0.25)) e.limbs = { head: true }; stat.corpses++; stat.killed.push(e); continue; }
    const place = o.placeOf?.(e) || '';
    const kid = e.npc.age === 'child';
    let k;
    const wall = nearestSeg(W(L), x, z, 2.2), door = nearestSeg(D(L), x, z, 2.6);
    if (place === 'church') k = R.pick(['pray', 'pray', 'ritual', 'sob']);
    else if (place === 'cemetery') k = R.pick(['dig', 'pray', 'sob', 'stare']);
    else if (kid) k = R.pick(['stare', 'cradle', 'cower', 'stare', 'sob']);
    else if (door && R.chance(0.3)) k = 'scratch';
    else if (wall && R.chance(0.45)) k = R.pick(['stare', 'stare', 'headwall']);
    else k = R.pick(o.outdoor?.(e) ? ['wander', 'wander', 'mutter', 'stare', 'shiver'] : ['sob', 'rock', 'mutter', 'cradle', 'shiver', 'cower', 'pray', 'wander']);
    const A = ACT_BY[k];
    // encosta na parede / na porta, virado para ela
    if (A.near === 'wall' || A.near === 'door') {
      const s = A.near === 'door' ? door : wall;
      if (!s) k = 'mutter';
      else { const d = 0.42; e.position = [r3(s.qx + s.nx * d), e.position[1], r3(s.qz + s.nz * d)]; e.facing = r3(Math.atan2(-s.nz, -s.nx)); }
    }
    if (k === 'wander') {
      // vai e volta numa reta livre (sem atravessar parede)
      let ok = null;
      for (let i = 0; i < 6 && !ok; i++) {
        const a = R.range(0, Math.PI * 2), len = R.range(2, 4.2), dx = Math.cos(a), dz = Math.sin(a);
        const p2 = [x + dx * len, z + dz * len];
        if (W(L).some(w => segX([x, z], p2, w.a, w.b)) || D(L).some(w => segX([x, z], p2, w.a, w.b))) continue;
        if (o.blocked?.(p2[0], p2[1], L)) continue;
        ok = [r3(dx), r3(dz), r3(len)];
      }
      if (!ok) k = 'mutter'; else e.hact = { k, t: 0, p: e.position.slice(), w: ok };
    }
    if (!e.hact) e.hact = { k, t: 0, p: e.position.slice() };
    if (A.tool && k === 'dig') e.hxTool = A.tool;
    delete e.social;
    stat.acts++;
  }
  return stat;
}
