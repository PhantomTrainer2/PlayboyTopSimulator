// Fichas aleatórias (V5, pedidos 34 e 40) — dados puros, usados no servidor (ao criar ficha/token) e no cliente.
// Gera atributos coerentes com o sistema da mesa: D&D 5e (4d6 descarta o menor, classe/raça, PV pelo dado de vida),
// Tormenta20 (modificadores, PV/PM da classe), Ordem Paranormal (pontos de atributo, NEX, classe), Chamado de
// Cthulhu 7e (3d6×5 / (2d6+6)×5, sorte, sanidade) e Genérico; sistemas próprios por heurística (procura blocos de
// atributos e recursos {value, max}). Os máximos derivados (PV, PM, PE, SAN) vêm das fórmulas do próprio sistema.
//   rollSheet(system, type, { npc, disposition, name, role, rnd }) → data
//   npcTypeFor(system, disposition) → tipo de ficha de NPC · isFreshData(system, type, data) → ainda no padrão?
import { evaluate } from '../shared/formula.js';
import { deepClone, getPath, setPath } from '../core/util.js';

const ANIMAL_RX = /lobo|urso|cavalo|[ée]gua|c[aã]o\b|cachorro|gato|javali|cervo|veado|tigre|le[aã]o|pantera|onça|aranha|rato|serpente|cobra|jacar[eé]|crocodilo|[aá]guia|corvo|morcego|tubar[aã]o|elefante|mamute|camelo|boi|vaca|touro|bode|animal|fera|besta\b|wolf|bear|horse|dog|cat\b|spider|snake/i;
const isAnimal = o => ANIMAL_RX.test(`${o?.name || ''} ${o?.role || ''}`);

function dice(rnd) {
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const roll = (n, s) => { let t = 0; for (let i = 0; i < n; i++) t += int(1, s); return t; };
  return {
    int, roll,
    pick: arr => arr[Math.floor(rnd() * arr.length)],
    chance: p => rnd() < p,
    kh: (n, s, k) => { const r = []; for (let i = 0; i < n; i++) r.push(int(1, s)); return r.sort((a, b) => b - a).slice(0, k).reduce((a, b) => a + b, 0); },
    shuffle: arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  };
}
const typeDefOf = (system, type) => system?.actorTypes?.[type] || system?.actorTypes?.[system?.defaultActorType] || Object.values(system?.actorTypes || {})[0] || { data: {} };
const typeKeyOf = (system, type) => (system?.actorTypes?.[type] ? type : system?.defaultActorType || Object.keys(system?.actorTypes || {})[0] || type);
const mod = v => Math.floor((v - 10) / 2);
let uidN = 0;
const cid = p => `${p}-${Date.now().toString(36)}${(uidN++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** Tipo de ficha para um NPC (inimigo, aliado, montaria, figurante) no sistema. */
export function npcTypeFor(system, disposition = 'neutral', opts = {}) {
  const types = Object.keys(system?.actorTypes || {});
  const has = t => types.includes(t);
  switch (system?.id) {
    case 'dnd5e': return has('monstro') ? 'monstro' : system.defaultActorType;
    case 'tormenta20': return has('ameaca') ? 'ameaca' : system.defaultActorType;
    case 'coc7': return has('npc') ? 'npc' : system.defaultActorType;
    case 'ordem-paranormal': return disposition === 'hostile' && (opts.creature || !opts.human) && has('ameaca') ? 'ameaca' : (has('agente') ? 'agente' : system.defaultActorType);
    default: {
      const t = types.find(k => /npc|pdm|monst|amea|criatura|creature|inimigo/i.test(`${k} ${system.actorTypes[k]?.label || ''}`));
      return t || system?.defaultActorType || types[0];
    }
  }
}
/** O tipo é o de personagem de jogador (o padrão do sistema)? */
export const isPcType = (system, type) => typeKeyOf(system, type) === (system?.defaultActorType || typeKeyOf(system, type));

const ATTR_KEYS = ['atributos', 'caracteristicas', 'attributes', 'atributo', 'stats'];
/** A ficha ainda tem os valores do modelo do sistema (ninguém preencheu)? Só essas recebem atributos aleatórios. */
export function isFreshData(system, type, data) {
  if (!data || typeof data !== 'object' || !Object.keys(data).length) return true;
  const tpl = typeDefOf(system, type).data || {};
  const keys = [...ATTR_KEYS, 'pv', 'hp', 'nd', 'vd', 'nex', 'nivel', 'sorte'].filter(k => k in tpl);
  if (!keys.length) return JSON.stringify(data) === JSON.stringify(tpl);
  return keys.every(k => JSON.stringify(data[k] ?? null) === JSON.stringify(tpl[k] ?? null));
}

// ---------------------------------------------------------------- perfis de NPC
function profileOf(o, D) {
  if (isAnimal(o)) return 'beast';
  if (o.disposition === 'hostile') return D.chance(0.25) ? 'elite' : 'warrior';
  if (o.disposition === 'friendly') return D.chance(0.5) ? 'warrior' : 'commoner';
  return 'commoner';
}

// ================================================================ D&D 5e
const DND_CLASSES = {
  'Bárbaro': { die: 12, prio: ['for', 'con', 'des', 'sab', 'car', 'int'], saves: ['for', 'con'], wealth: [2, 4, 10], ca: (m) => 10 + m.des + m.con, atk: ['Machado grande', '1d12', 'for', 'cortante', '🪓'] },
  'Bardo': { die: 8, prio: ['car', 'des', 'con', 'sab', 'int', 'for'], saves: ['des', 'car'], wealth: [5, 4, 10], ca: (m) => 11 + m.des, magic: 'car', atk: ['Rapieira', '1d8', 'des', 'perfurante', '🗡️'] },
  'Bruxo': { die: 8, prio: ['car', 'con', 'des', 'sab', 'int', 'for'], saves: ['sab', 'car'], wealth: [4, 4, 10], ca: (m) => 11 + m.des, magic: 'car', atk: ['Rajada mística', '1d10', 'car', 'energia', '✨'] },
  'Clérigo': { die: 8, prio: ['sab', 'con', 'for', 'des', 'car', 'int'], saves: ['sab', 'car'], wealth: [5, 4, 10], ca: (m) => 16 + Math.min(2, m.des), magic: 'sab', atk: ['Maça', '1d6', 'for', 'concussão', '🔨'] },
  'Druida': { die: 8, prio: ['sab', 'con', 'des', 'int', 'car', 'for'], saves: ['int', 'sab'], wealth: [2, 4, 10], ca: (m) => 13 + m.des, magic: 'sab', atk: ['Cimitarra', '1d6', 'des', 'cortante', '🗡️'] },
  'Feiticeiro': { die: 6, prio: ['car', 'con', 'des', 'sab', 'int', 'for'], saves: ['con', 'car'], wealth: [3, 4, 10], ca: (m) => 10 + m.des, magic: 'car', atk: ['Raio de fogo', '1d10', 'car', 'fogo', '🔥'] },
  'Guerreiro': { die: 10, prio: ['for', 'con', 'des', 'sab', 'car', 'int'], saves: ['for', 'con'], wealth: [5, 4, 10], ca: () => 16, atk: ['Espada longa', '1d8', 'for', 'cortante', '⚔️'] },
  'Ladino': { die: 8, prio: ['des', 'con', 'int', 'sab', 'car', 'for'], saves: ['des', 'int'], wealth: [4, 4, 10], ca: (m) => 11 + m.des, atk: ['Espada curta', '1d6', 'des', 'perfurante', '🗡️'] },
  'Mago': { die: 6, prio: ['int', 'con', 'des', 'sab', 'car', 'for'], saves: ['int', 'sab'], wealth: [4, 4, 10], ca: (m) => 10 + m.des, magic: 'int', atk: ['Bordão', '1d6', 'for', 'concussão', '🦯'] },
  'Monge': { die: 8, prio: ['des', 'sab', 'con', 'for', 'int', 'car'], saves: ['for', 'des'], wealth: [5, 4, 1], ca: (m) => 10 + m.des + m.sab, magic: 'sab', atk: ['Ataque desarmado', '1d4', 'des', 'concussão', '👊'] },
  'Paladino': { die: 10, prio: ['for', 'car', 'con', 'sab', 'des', 'int'], saves: ['sab', 'car'], wealth: [5, 4, 10], ca: () => 18, magic: 'car', atk: ['Espada longa', '1d8', 'for', 'cortante', '⚔️'] },
  'Patrulheiro': { die: 10, prio: ['des', 'sab', 'con', 'for', 'int', 'car'], saves: ['for', 'des'], wealth: [5, 4, 10], ca: (m) => 14 + Math.min(2, m.des), magic: 'sab', atk: ['Arco longo', '1d8', 'des', 'perfurante', '🏹'] },
};
const DND_RACES = { Humano: { for: 1, des: 1, con: 1, int: 1, sab: 1, car: 1 }, Elfo: { des: 2 }, 'Anão': { con: 2 }, Halfling: { des: 2 }, Draconato: { for: 2, car: 1 }, Gnomo: { int: 2 }, 'Meio-elfo': { car: 2 }, 'Meio-orc': { for: 2, con: 1 }, Tiferino: { car: 2, int: 1 } };
const DND_ALIGN = ['Leal e Bom', 'Neutro e Bom', 'Caótico e Bom', 'Leal e Neutro', 'Neutro', 'Caótico e Neutro', 'Leal e Mau', 'Neutro e Mau', 'Caótico e Mau'];
const DND_NPC_WEAPONS = [['Espada curta', '1d6', 'des', 'perfurante', '🗡️'], ['Cimitarra', '1d6', 'des', 'cortante', '🗡️'], ['Lança', '1d6', 'for', 'perfurante', '🔱'], ['Maça', '1d6', 'for', 'concussão', '🔨'], ['Machadinha', '1d6', 'for', 'cortante', '🪓'], ['Espada longa', '1d8', 'for', 'cortante', '⚔️'], ['Arco curto', '1d6', 'des', 'perfurante', '🏹'], ['Besta leve', '1d8', 'des', 'perfurante', '🏹']];
const dndAttack = ([name, die, attr, type, icon], { flat = null } = {}) => [
  { id: cid('atk'), name, icon, formula: flat != null ? `1d20 + ${flat}` : `1d20 + @mod.${attr} + @proficiencia`, actionLabel: 'Atacar', description: `Acerto: ${die} + ${attr.toUpperCase()} de dano ${type}.` },
  { id: cid('dmg'), name: `${name} (dano)`, icon: '🩸', formula: `${die} + @mod.${attr}`, damage: true, actionLabel: 'Dano' },
];
function rollDnd(data, key, o, D) {
  const ATTR = ['for', 'des', 'con', 'int', 'sab', 'car'];
  if (key === 'personagem' || !o.npc) {
    const cls = data.classe && DND_CLASSES[data.classe] && !o.reroll ? data.classe : D.pick(Object.keys(DND_CLASSES));
    const C = DND_CLASSES[cls];
    const race = o.reroll || !DND_RACES[data.raca] || data.raca === 'Humano' ? D.pick(Object.keys(DND_RACES)) : data.raca;
    const vals = ATTR.map(() => D.kh(4, 6, 3)).sort((a, b) => b - a);
    const at = {};
    C.prio.forEach((k, i) => { at[k] = vals[i]; });
    for (const [k, b] of Object.entries(DND_RACES[race])) at[k] = Math.min(20, at[k] + b);
    const m = Object.fromEntries(ATTR.map(k => [k, mod(at[k])]));
    const pv = Math.max(1, C.die + m.con);
    Object.assign(data, { classe: cls, raca: race, nivel: 1, xp: 0, alinhamento: D.pick(DND_ALIGN), atributos: at, dadosVida: `1d${C.die}`, ca: C.ca(m), pv: { value: pv, max: pv, temp: 0 } });
    if (C.magic) data.atributoMagia = C.magic;
    if (data.salvaguardas) for (const k of ATTR) data.salvaguardas[k] = { ...(data.salvaguardas[k] || {}), prof: C.saves.includes(k) };
    if (data.pericias) for (const k of D.shuffle(Object.keys(data.pericias)).slice(0, D.int(2, 4))) data.pericias[k] = { ...data.pericias[k], prof: 1 };
    if (data.moedas && !Object.values(data.moedas).some(v => Number(v) > 0)) data.moedas.po = D.roll(C.wealth[0], C.wealth[1]) * C.wealth[2];
    if (Array.isArray(data.ataques) && !data.ataques.length) data.ataques = dndAttack(C.atk);
    return data;
  }
  // monstro / PdM
  const prof = profileOf(o, D);
  const nd = prof === 'commoner' ? D.pick([0, 0, 0.125]) : prof === 'beast' ? D.pick([0, 0.125, 0.25, 0.5, 1]) : prof === 'elite' ? D.pick([1, 2, 3, 4]) : D.pick([0.125, 0.25, 0.5, 1]);
  let at;
  if (prof === 'commoner') at = Object.fromEntries(ATTR.map(k => [k, D.roll(3, 6)]));
  else {
    const vals = ATTR.map(() => D.kh(4, 6, 3)).sort((a, b) => b - a);
    const prio = prof === 'beast' ? ['for', 'con', 'des', 'sab', 'car', 'int'] : D.chance(0.5) ? ['for', 'con', 'des', 'sab', 'int', 'car'] : ['des', 'con', 'for', 'sab', 'int', 'car'];
    at = {}; prio.forEach((k, i) => { at[k] = vals[i]; });
    if (prof === 'beast') at.int = D.int(2, 4);
  }
  const m = Object.fromEntries(ATTR.map(k => [k, mod(at[k])]));
  const hd = nd <= 0 ? 1 : nd <= 0.125 ? 2 : nd <= 0.25 ? 3 : nd <= 0.5 ? 4 : Math.round(nd * 3 + 2);
  const pv = Math.max(3, Math.floor(hd * (4.5 + m.con)));
  const armor = prof === 'commoner' ? 0 : prof === 'beast' ? D.int(0, 2) : D.int(1, 5);
  Object.assign(data, {
    nd, tipo: prof === 'beast' ? 'Fera' : 'Humanoide', alinhamento: prof === 'beast' ? 'Imparcial' : D.pick(o.disposition === 'hostile' ? DND_ALIGN.slice(5) : DND_ALIGN),
    atributos: at, pv: { value: pv, max: pv }, ca: Math.min(19, 10 + Math.min(prof === 'commoner' ? 9 : 3, m.des) + armor),
    sentidos: `${prof === 'beast' ? 'Visão no escuro 18 m, ' : ''}Percepção passiva ${10 + m.sab}`,
  });
  if (data.salvaguardas && prof !== 'commoner') for (const k of D.shuffle(ATTR).slice(0, prof === 'elite' ? 2 : 1)) data.salvaguardas[k] = { ...(data.salvaguardas[k] || {}), prof: true };
  if (Array.isArray(data.ataques) && !data.ataques.length) {
    const w = prof === 'beast' ? [D.pick(['Mordida', 'Garras', 'Chifrada', 'Coice']), nd >= 1 ? '2d6' : '1d6', 'for', 'perfurante', '🦷'] : prof === 'commoner' ? ['Clava', '1d4', 'for', 'concussão', '🪵'] : D.pick(DND_NPC_WEAPONS);
    data.ataques = dndAttack(w);
  }
  return data;
}

// ================================================================ Tormenta20
const T20_CLASSES = {
  Arcanista: [8, 2, 6, 'INT'], 'Bárbaro': [24, 6, 3, 'FOR'], Bardo: [12, 3, 4, 'CAR'], Bucaneiro: [16, 4, 3, 'DES'], 'Caçador': [16, 4, 4, 'DES'],
  Cavaleiro: [20, 5, 3, 'FOR'], 'Clérigo': [16, 4, 5, 'SAB'], Druida: [16, 4, 4, 'SAB'], Guerreiro: [20, 5, 3, 'FOR'], Inventor: [12, 3, 4, 'INT'],
  Ladino: [12, 3, 4, 'DES'], Lutador: [20, 5, 3, 'FOR'], Nobre: [16, 4, 4, 'CAR'], Paladino: [20, 5, 3, 'FOR'],
};
const T20_RACES = ['Humano', 'Anão', 'Dahllan', 'Elfo', 'Goblin', 'Lefou', 'Minotauro', 'Qareen', 'Golem', 'Hynne', 'Kliren', 'Medusa', 'Osteon', 'Sereia', 'Sílfide', 'Suraggel', 'Trog'];
const T20_ATTR = ['FOR', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
const t20Attack = (name, die, attr = 'FOR', ranged = false) => [
  { id: cid('atk'), name, icon: ranged ? '🏹' : '⚔️', formula: `1d20 + floor(@nivel / 2) + @atributos.${attr} + if(@pericias.${ranged ? 'pontaria' : 'luta'}.treinado, @treino, 0)`, actionLabel: 'Atacar', description: `Dano ${die} + ${attr}.` },
  { id: cid('dmg'), name: `${name} (dano)`, icon: '🩸', formula: `${die} + @atributos.${attr}`, damage: true, actionLabel: 'Dano' },
];
function rollT20(data, key, o, D) {
  if (key === 'personagem' || !o.npc) {
    const cls = data.classe && T20_CLASSES[data.classe] && !o.reroll ? data.classe : D.pick(Object.keys(T20_CLASSES));
    const [pvI, pvN, pmN, prim] = T20_CLASSES[cls];
    const vals = T20_ATTR.map(() => D.kh(4, 6, 3)).sort((a, b) => b - a);
    const order = [prim, ...D.shuffle(T20_ATTR.filter(k => k !== prim))];
    const at = {}; order.forEach((k, i) => { at[k] = mod(vals[i]); });
    const martial = ['FOR', 'DES'].includes(prim) && cls !== 'Ladino' && cls !== 'Bucaneiro';
    Object.assign(data, { classe: cls, raca: D.pick(T20_RACES), nivel: 1, atributos: at, pvInicial: pvI, pvPorNivel: pvN, pmPorNivel: pmN, defesaArmadura: martial ? D.int(4, 5) : D.int(0, 2), defesaEscudo: ['Cavaleiro', 'Guerreiro', 'Paladino'].includes(cls) && D.chance(0.6) ? 2 : 0 });
    if (data.pericias) {
      const fixed = martial ? ['luta', 'fortitude'] : prim === 'DES' ? ['reflexos', 'pontaria'] : ['vontade', 'misticismo'];
      for (const k of [...fixed, ...D.shuffle(Object.keys(data.pericias)).slice(0, D.int(2, 4))]) if (data.pericias[k]) data.pericias[k] = { ...data.pericias[k], treinado: true };
    }
    if (Array.isArray(data.ataques) && !data.ataques.length) data.ataques = martial ? t20Attack('Espada longa', '1d8') : prim === 'DES' ? t20Attack('Arco curto', '1d6', 'DES', true) : t20Attack('Bordão', '1d6');
    return data;
  }
  const prof = profileOf(o, D);
  const nd = prof === 'commoner' ? 0.25 : prof === 'beast' ? D.pick([0.25, 0.5, 1, 2]) : prof === 'elite' ? D.pick([2, 3, 4, 5]) : D.pick([0.5, 1, 1, 2]);
  const vals = T20_ATTR.map(() => (prof === 'commoner' ? D.roll(3, 6) : D.kh(4, 6, 3))).sort((a, b) => b - a);
  const order = prof === 'beast' ? ['FOR', 'CON', 'DES', 'SAB', 'CAR', 'INT'] : D.shuffle(['FOR', 'DES', 'CON']).concat(D.shuffle(['INT', 'SAB', 'CAR']));
  const at = {}; order.forEach((k, i) => { at[k] = mod(vals[i]); });
  if (prof === 'beast') at.INT = -4;
  const pv = Math.round(prof === 'commoner' ? D.int(4, 8) : nd * 14 + D.int(0, Math.ceil(nd * 6)) + Math.max(0, at.CON) * 2);
  Object.assign(data, {
    nd, nivel: Math.max(1, Math.round(nd * 2)), tipo: prof === 'beast' ? 'Animal' : 'Humanoide', atributos: at, pv: { value: pv, max: pv }, pm: { value: prof === 'elite' ? Math.round(nd * 3) : 0, max: prof === 'elite' ? Math.round(nd * 3) : 0 },
    defesa: Math.round(prof === 'commoner' ? 10 + Math.max(0, at.DES) : 12 + nd * 1.5 + D.int(0, 3)),
  });
  if (data.pericias) {
    const tr = prof === 'commoner' ? ['percepcao'] : ['luta', 'fortitude', ...D.shuffle(['reflexos', 'vontade', 'percepcao', 'iniciativa']).slice(0, prof === 'elite' ? 3 : 1)];
    for (const k of tr) if (data.pericias[k]) data.pericias[k] = { ...data.pericias[k], treinado: true };
  }
  if (Array.isArray(data.ataques) && !data.ataques.length) {
    data.ataques = prof === 'beast' ? t20Attack(D.pick(['Mordida', 'Garras', 'Chifres']), nd >= 2 ? '2d6' : '1d6') : prof === 'commoner' ? t20Attack('Porrete', '1d4') : t20Attack(D.pick(['Espada curta', 'Machado', 'Lança', 'Espada longa', 'Maça']), D.pick(['1d6', '1d8']));
  }
  return data;
}

// ================================================================ Ordem Paranormal
const OP_ORIGENS = ['Acadêmico', 'Agente de Saúde', 'Amnésico', 'Artista', 'Atleta', 'Chef', 'Criminoso', 'Cultista Arrependido', 'Desgarrado', 'Engenheiro', 'Executivo', 'Investigador', 'Lutador', 'Magnata', 'Mercenário', 'Militar', 'Operário', 'Policial', 'Religioso', 'Servidor Público', 'Teórico da Conspiração', 'T.I.', 'Trabalhador Rural', 'Trambiqueiro', 'Universitário', 'Vítima'];
const OP_CLASS = { Combatente: ['FOR', 'VIG', 'AGI', 'PRE', 'INT'], Especialista: ['AGI', 'INT', 'PRE', 'VIG', 'FOR'], Ocultista: ['INT', 'PRE', 'VIG', 'AGI', 'FOR'] };
const OP_SKILLS = { Combatente: ['luta', 'pontaria', 'fortitude', 'reflexos', 'atletismo', 'tatica'], Especialista: ['furtividade', 'investigacao', 'tecnologia', 'crime', 'percepcao', 'reflexos'], Ocultista: ['ocultismo', 'vontade', 'religiao', 'investigacao', 'intuicao', 'ciencias'] };
const OP_ELEM = { Sangue: ['Garras', 'Mordida'], Morte: ['Toque putrefato', 'Lâmina de osso'], Conhecimento: ['Sussurro', 'Toque de sigilo'], Energia: ['Descarga', 'Garras faiscantes'], Medo: ['Pavor', 'Garras sombrias'] };
function rollOrdem(data, key, o, D) {
  if (key === 'ameaca') {
    const vd = isAnimal(o) ? D.pick([20, 20, 40]) : D.pick(o.disposition === 'hostile' ? [20, 20, 40, 40, 60, 80, 100] : [20, 40]);
    const elemento = D.pick(Object.keys(OP_ELEM));
    const at = { AGI: D.int(0, 3), FOR: D.int(1, 4), INT: D.int(0, 2), PRE: D.int(0, 3), VIG: D.int(1, 4) };
    const pv = Math.round(vd * 1.5 + D.int(0, Math.round(vd / 2)));
    Object.assign(data, { vd, elemento, atributos: at, pv: { value: pv, max: pv }, defesa: Math.round(12 + vd / 10 + D.int(0, 3)), presenca: `Presença Perturbadora (DT ${10 + Math.round(vd / 10)}; ${Math.max(1, Math.round(vd / 20))}d6 de dano mental)` });
    if (data.pericias) {
      const g = vd >= 60 ? 10 : 5;
      for (const [k, v] of Object.entries({ luta: g, percepcao: 5, fortitude: g, iniciativa: D.pick([0, 5]), reflexos: D.pick([0, 5]), vontade: D.pick([0, 5]) })) if (data.pericias[k]) data.pericias[k] = { ...data.pericias[k], grau: v };
    }
    if (Array.isArray(data.ataques) && !data.ataques.length) {
      const n = 1 + Math.floor(vd / 40);
      data.ataques = [{ id: cid('atk'), name: D.pick(OP_ELEM[elemento]), element: elemento, formula: `${n}d6 + ${at.FOR + Math.round(vd / 20)}`, damage: true, actionLabel: 'Atacar', description: `Corpo a corpo · ${elemento}.` }];
    }
    return data;
  }
  // agente (jogador, aliado ou figurante humano)
  const cls = data.classe && OP_CLASS[data.classe] && !o.reroll && !o.npc ? data.classe : D.pick(Object.keys(OP_CLASS));
  const at = { AGI: 1, FOR: 1, INT: 1, PRE: 1, VIG: 1 };
  let pts = 4;
  if (D.chance(0.3)) { const low = D.pick(OP_CLASS[cls].slice(3)); at[low] = 0; pts++; }
  const weights = OP_CLASS[cls];
  let guard = 0;
  while (pts > 0 && guard++ < 50) {
    const k = weights[Math.min(weights.length - 1, Math.floor(Math.pow(D.int(0, 99) / 100, 1.6) * weights.length))];
    if (at[k] < 3) { at[k]++; pts--; }
  }
  const nex = o.npc ? (o.disposition === 'friendly' ? D.pick([5, 10, 15, 20, 25, 30, 35]) : D.pick([0, 5, 5, 10])) : 5;
  Object.assign(data, { classe: cls, origem: D.pick(OP_ORIGENS), atributos: at, nex: Math.max(5, nex), patente: 'Recruta' });
  if (data.pericias) for (const k of [...D.shuffle(OP_SKILLS[cls]).slice(0, 3), ...D.shuffle(Object.keys(data.pericias)).slice(0, Math.max(1, at.INT))]) if (data.pericias[k]) data.pericias[k] = { ...data.pericias[k], grau: 5 };
  return data;
}

// ================================================================ Chamado de Cthulhu 7e
const COC_OCC = ['Antiquário', 'Artista', 'Detetive particular', 'Jornalista', 'Médico', 'Professor', 'Policial', 'Escritor', 'Advogado', 'Diletante', 'Bibliotecário', 'Padre', 'Ex-soldado', 'Motorista', 'Arqueólogo', 'Enfermeira', 'Fotógrafo', 'Vagabundo'];
const COC_DESC = ['Desconfiado, fala pouco.', 'Nervoso e suado.', 'Simpático, mas esconde algo.', 'Velho conhecido da cidade.', 'Mal-humorado.', 'Curioso demais.', 'Calmo e educado.', 'Bêbado na maior parte do tempo.'];
function cocBonus(f, t) { const s = f + t; return s < 65 ? '-2' : s < 85 ? '-1' : s < 125 ? '0' : s < 165 ? '+1d4' : '+1d6'; }
function rollCoc(data, key, o, D) {
  const c3 = () => D.roll(3, 6) * 5, c2 = () => (D.roll(2, 6) + 6) * 5;
  const ca = { FOR: c3(), CON: c3(), TAM: c2(), DES: c3(), INT: isAnimal(o) ? D.int(1, 4) * 5 : c2(), POD: c3() };
  if ('APA' in (data.caracteristicas || {})) ca.APA = c3();
  if ('EDU' in (data.caracteristicas || {})) ca.EDU = c2();
  data.caracteristicas = { ...(data.caracteristicas || {}), ...ca };
  const pv = Math.floor((ca.CON + ca.TAM) / 10), pm = Math.floor(ca.POD / 5);
  data.sorte = c3();
  data.pv = { value: pv, max: pv };
  data.pm = { value: pm, max: pm };
  if (data.san && typeof data.san === 'object') { data.san = { ...data.san, value: ca.POD }; if ('sanInicial' in data) data.sanInicial = ca.POD; o.keep?.add('san'); }
  if ('bonusDano' in data) data.bonusDano = cocBonus(ca.FOR, ca.TAM);
  const per = data.pericias || {};
  if (per.esquivar) per.esquivar = { ...per.esquivar, valor: Math.floor(ca.DES / 2) };
  if (per.lingua_nativa && ca.EDU) per.lingua_nativa = { ...per.lingua_nativa, valor: ca.EDU };
  if (key === 'investigador' || !o.npc) {
    data.ocupacao = o.reroll || !data.ocupacao || data.ocupacao === 'Professor' ? D.pick(COC_OCC) : data.ocupacao;
    data.idade = D.int(20, 55);
    for (const k of D.shuffle(Object.keys(per).filter(k => !['mitos', 'esquivar', 'lingua_nativa'].includes(k))).slice(0, 7)) per[k] = { ...per[k], valor: Math.min(80, (Number(per[k].valor) || 0) + D.int(15, 40)) };
  } else {
    if (per.lutar_briga) per.lutar_briga = { ...per.lutar_briga, valor: D.int(25, o.disposition === 'hostile' ? 65 : 45) };
    if ('descricao' in data && !data.descricao) data.descricao = D.pick(COC_DESC);
    if ('armadura' in data) data.armadura = o.disposition === 'hostile' ? D.int(0, 1) : 0;
    if (Array.isArray(data.ataques) && !data.ataques.length) {
      const bd = cocBonus(ca.FOR, ca.TAM);
      const w = isAnimal(o) ? ['Mordida', '1d6', '🦷'] : o.disposition === 'hostile' ? D.pick([['Faca', '1d4', '🔪'], ['Porrete', '1d6', '🪵'], ['Revólver .38', '1d10', '🔫']]) : ['Soco', '1d3', '👊'];
      data.ataques = [{ id: cid('atk'), name: w[0], icon: w[2], formula: w[0].includes('Revólver') ? w[1] : `${w[1]}${bd === '0' ? '' : ' ' + (bd.startsWith('-') ? bd : bd)}`, damage: true, actionLabel: 'Dano' }];
    }
  }
  data.pericias = per;
  return data;
}

// ================================================================ Genérico e sistemas próprios
const CONCEPTS = ['Mercenário', 'Erudito', 'Batedor', 'Curandeiro', 'Comerciante', 'Guarda', 'Andarilho', 'Artesão', 'Caçador', 'Místico'];
function rollGeneric(data, key, o, D) {
  const keys = Object.keys(data.atributos || {});
  if (keys.length) {
    const at = Object.fromEntries(keys.map(k => [k, 0]));
    let pts = o.npc && profileOf(o, D) === 'commoner' ? 2 : 4;
    if (D.chance(0.3)) { at[D.pick(keys)] = -1; pts++; }
    let guard = 0;
    while (pts > 0 && guard++ < 50) { const k = D.pick(keys); if (at[k] < 3) { at[k]++; pts--; } }
    data.atributos = at;
  }
  const con = data.atributos?.CON || 0, des = data.atributos?.DES || 0, men = Math.max(data.atributos?.INT || 0, data.atributos?.SAB || 0);
  const pv = 8 + con * 2 + D.int(0, 6);
  data.pv = { value: pv, max: pv };
  if (data.pm && typeof data.pm === 'object') { const pm = 3 + men + D.int(0, 3); data.pm = { value: pm, max: pm }; }
  if ('defesa' in data) data.defesa = 10 + des + D.int(0, 3);
  if ('conceito' in data && (!data.conceito || o.reroll)) data.conceito = D.pick(CONCEPTS);
  return data;
}
/** Sistema próprio: atributos numéricos e recursos {value,max} pelo valor padrão do modelo. */
function rollHeuristic(data, tpl, o, D) {
  const walk = (obj, t) => {
    for (const [k, v] of Object.entries(obj || {})) {
      const tv = t?.[k];
      if (typeof v === 'number' && typeof tv === 'number' && ATTR_KEYS.includes(walk.key)) {
        obj[k] = tv >= 30 ? D.roll(3, 6) * 5 : tv >= 8 ? (o.npc ? D.roll(3, 6) : D.kh(4, 6, 3)) : Math.max(0, tv + D.int(-1, 2));
      } else if (v && typeof v === 'object' && !Array.isArray(v) && ATTR_KEYS.includes(k)) {
        const prev = walk.key; walk.key = k; walk(v, tv); walk.key = prev;
      }
    }
  };
  walk(data, tpl);
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object' && Number.isFinite(v.max) && Number.isFinite(v.value) && v.max > 0) {
      const max = Math.max(1, Math.round(v.max * (0.75 + D.int(0, 50) / 100)));
      data[k] = { ...v, value: max, max };
    }
  }
  return data;
}

/** Recalcula os máximos derivados do sistema (pv.max, pe.max, san.max…) e enche os recursos. */
function fillDerived(typeDef, data, keep = null) {
  const derived = Object.entries(typeDef?.derived || {});
  if (!derived.length) return data;
  const d2 = deepClone(data);
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (const [path, f] of derived) {
      let v;
      try { v = evaluate(f, d2); } catch { continue; }
      if (typeof v === 'number' && Number.isFinite(v) && getPath(d2, path) !== v) { setPath(d2, path, v); changed = true; }
    }
    if (!changed) break;
  }
  for (const [path] of derived) {
    const m = /^(.+)\.max$/.exec(path);
    if (!m) continue;
    const res = getPath(data, m[1]);
    const max = getPath(d2, path);
    if (!(res && typeof res === 'object' && 'value' in res && Number.isFinite(max))) continue;
    const mx = Math.max(1, Math.round(max));
    setPath(data, m[1], { ...res, value: keep?.has(m[1]) ? Math.min(mx, Number(res.value) || 0) : mx, max: mx });
  }
  return data;
}

/**
 * Ficha aleatória. base = dados atuais (ou o modelo do tipo); preserva textos e listas do jogador (inventário,
 * notas, magias…). opts: { npc, disposition, name, role, rnd, reroll }
 */
export function rollSheet(system, type, opts = {}) {
  const o = { npc: false, disposition: 'neutral', rnd: Math.random, ...opts, keep: new Set() };
  const D = dice(o.rnd);
  const def = typeDefOf(system, type);
  const key = typeKeyOf(system, type);
  const data = deepClone(o.base && typeof o.base === 'object' ? o.base : def.data || {});
  const tpl = def.data || {};
  for (const [k, v] of Object.entries(tpl)) if (!(k in data)) data[k] = deepClone(v);
  switch (system?.id) {
    case 'dnd5e': rollDnd(data, key, o, D); break;
    case 'tormenta20': rollT20(data, key, o, D); break;
    case 'ordem-paranormal': rollOrdem(data, key, o, D); break;
    case 'coc7': rollCoc(data, key, o, D); break;
    case 'generic': rollGeneric(data, key, o, D); break;
    default: rollHeuristic(data, tpl, o, D);
  }
  return fillDerived(def, data, o.keep);
}
