// Pacote K — Regras: lê a ficha do sistema e descobre como rolar cada perícia/atributo.
// Usa a PRÓPRIA definição do sistema (componentes skills / attributeBoxes / radar do layout), então
// o teste rola exatamente como o botão 🎲 da ficha: d20 + mod (D&D, T20, genérico), d20 por ponto de
// atributo ficando com o maior (Ordem Paranormal) e d100 sob o valor (Chamado de Cthulhu).
import { getActorTypeDef } from '../ui/sheet.js';
import { evaluate } from '../shared/formula.js';
import { getPath } from '../core/util.js';

// ---------------------------------------------------------------- tabelas por sistema
// 'skill:<chave>' perícia · 'save:<chave>' salvaguarda (D&D) · 'attr:<chave>' atributo · 'attack' ataque da ficha
// 'f:<fórmula>' fórmula direta. Depois de '|' vem um rótulo opcional. A lista é de alternativas (a 1ª que existir).
const SYSTEM_MAP = {
  dnd5e: {
    athletics: ['skill:atletismo', 'attr:for'], acrobatics: ['skill:acrobacia', 'attr:des'], stealth: ['skill:furtividade', 'attr:des'],
    sleight: ['skill:prestidigitacao', 'attr:des'], strength: ['attr:for'], dexterity: ['attr:des'], constitution: ['attr:con'],
    perception: ['skill:percepcao', 'attr:sab'], attack: ['attack', 'f:1d20 + max(@mod.for, @mod.des) + @proficiencia|Ataque'],
    driving: ['attr:des|Destreza (veículos terrestres)'], piloting: ['attr:des|Destreza (veículos aéreos/aquáticos)'],
    survival: ['skill:sobrevivencia', 'attr:sab'], intimidation: ['skill:intimidacao', 'attr:car'],
    climb: ['skill:atletismo', 'attr:for'], jump: ['skill:atletismo', 'attr:for'], swim: ['skill:atletismo', 'attr:for'],
    lockpick: ['skill:prestidigitacao|Ferramentas de ladrão (Prestidigitação)', 'attr:des'],
    throw: ['f:1d20 + @mod.des + @proficiencia|Arremesso (Destreza)', 'attr:des'], grapple: ['skill:atletismo', 'attr:for'],
    fortitude: ['save:con|Salvaguarda de Constituição', 'attr:con'],
    repair: ['skill:prestidigitacao|Ferramentas (Destreza)', 'skill:atletismo', 'attr:des|Destreza (ferramentas)'], // V8 (2.4d)
  },
  tormenta20: {
    athletics: ['skill:atletismo', 'attr:FOR'], acrobatics: ['skill:acrobacia', 'attr:DES'], stealth: ['skill:furtividade', 'attr:DES'],
    sleight: ['skill:ladinagem', 'attr:DES'], strength: ['attr:FOR'], dexterity: ['attr:DES'], constitution: ['attr:CON'],
    perception: ['skill:percepcao', 'attr:SAB'], attack: ['skill:luta', 'attr:FOR'], driving: ['skill:pilotagem', 'attr:DES'],
    piloting: ['skill:pilotagem', 'attr:DES'], survival: ['skill:sobrevivencia', 'attr:SAB'], intimidation: ['skill:intimidacao', 'attr:CAR'],
    climb: ['skill:atletismo', 'attr:FOR'], jump: ['skill:atletismo', 'attr:FOR'], swim: ['skill:atletismo', 'attr:FOR'],
    lockpick: ['skill:ladinagem', 'attr:DES'], throw: ['skill:pontaria', 'attr:DES'], grapple: ['skill:luta', 'attr:FOR'],
    fortitude: ['skill:fortitude', 'attr:CON'],
    repair: ['skill:oficio|Ofício', 'skill:ladinagem', 'attr:INT|Inteligência (consertar)'], // V8 (2.4d)
  },
  'ordem-paranormal': {
    athletics: ['skill:atletismo', 'attr:FOR'], acrobatics: ['skill:acrobacia', 'attr:AGI'], stealth: ['skill:furtividade', 'attr:AGI'],
    sleight: ['skill:crime', 'attr:AGI'], strength: ['attr:FOR'], dexterity: ['attr:AGI'], constitution: ['attr:VIG'],
    perception: ['skill:percepcao', 'attr:PRE'], attack: ['skill:luta', 'attr:FOR'], driving: ['skill:pilotagem', 'attr:AGI'],
    piloting: ['skill:pilotagem', 'attr:AGI'], survival: ['skill:sobrevivencia', 'attr:INT'], intimidation: ['skill:intimidacao', 'attr:PRE'],
    climb: ['skill:atletismo', 'attr:FOR'], jump: ['skill:atletismo', 'attr:FOR'], swim: ['skill:atletismo', 'attr:FOR'],
    lockpick: ['skill:crime', 'attr:AGI'], throw: ['skill:pontaria', 'attr:AGI'], grapple: ['skill:luta', 'attr:FOR'],
    fortitude: ['skill:fortitude', 'attr:VIG'],
    repair: ['skill:tecnologia|Tecnologia', 'skill:crime', 'attr:INT|Intelecto (consertar)'], // V8 (2.4d)
  },
  coc7: {
    athletics: ['attr:FOR'], acrobatics: ['skill:esquivar', 'attr:DES'], stealth: ['skill:furtividade', 'attr:DES'],
    sleight: ['skill:prestidigitacao', 'attr:DES'], strength: ['attr:FOR'], dexterity: ['attr:DES'], constitution: ['attr:CON'],
    perception: ['skill:encontrar', 'skill:escutar', 'attr:INT'], attack: ['skill:lutar_briga', 'attr:FOR'],
    driving: ['skill:dirigir_automoveis', 'attr:DES'], piloting: ['skill:pilotar', 'attr:DES'], survival: ['skill:sobrevivencia', 'attr:INT'],
    intimidation: ['skill:intimidacao', 'attr:POD'], climb: ['skill:escalar', 'attr:FOR'], jump: ['skill:saltar', 'attr:DES'],
    swim: ['skill:natacao', 'attr:CON'], lockpick: ['skill:chaveiro', 'attr:DES'], throw: ['skill:arremessar', 'attr:DES'],
    grapple: ['skill:lutar_briga', 'attr:FOR'], fortitude: ['attr:CON'],
    repair: ['skill:reparos_mecanicos|Reparos mecânicos', 'skill:mecanica|Mecânica', 'skill:chaveiro', 'attr:DES|Destreza (consertar)'], // V8 (2.4d)
  },
  generic: {
    athletics: ['attr:FOR|Força (atletismo)'], acrobatics: ['attr:DES|Destreza (acrobacia)'], stealth: ['attr:DES|Destreza (furtividade)'],
    sleight: ['attr:DES|Destreza (prestidigitação)'], strength: ['attr:FOR'], dexterity: ['attr:DES'], constitution: ['attr:CON'],
    perception: ['attr:SAB|Sabedoria (percepção)'], attack: ['attr:FOR|Ataque (Força)'], driving: ['attr:DES|Destreza (direção)'],
    piloting: ['attr:DES|Destreza (pilotagem)'], survival: ['attr:SAB|Sabedoria (sobrevivência)'], intimidation: ['attr:CAR|Carisma (intimidação)'],
    climb: ['attr:FOR|Força (escalar)'], jump: ['attr:FOR|Força (saltar)'], swim: ['attr:FOR|Força (nadar)'],
    lockpick: ['attr:DES|Destreza (fechaduras)'], throw: ['attr:DES|Destreza (arremesso)'], grapple: ['attr:FOR|Força (agarrar)'],
    fortitude: ['attr:CON|Constituição (resistência)'],
    repair: ['attr:DES|Destreza (consertar)'], // V8 (2.4d)
  },
};

// Sistemas próprios da mesa: procura por nome (perícia ou atributo), sem acento, em pt/en.
const STR = ['for', 'str', 'forca', 'strength', 'fue', 'fuerza'];
const DEX = ['des', 'dex', 'agi', 'destreza', 'agilidade', 'dexterity', 'agility'];
const CON = ['con', 'vig', 'constituicao', 'vigor', 'constitution', 'res', 'resistencia'];
const WIS = ['sab', 'wis', 'per', 'pre', 'sabedoria', 'percepcao', 'wisdom', 'perception', 'int'];
const CHA = ['car', 'cha', 'pre', 'carisma', 'presenca', 'charisma', 'pod'];
const HEUR = {
  athletics: [['atletismo', 'athletics', 'atletica'], STR], acrobatics: [['acrobacia', 'acrobatics', 'esquivar'], DEX],
  stealth: [['furtividade', 'stealth', 'furtivo', 'esgueirar'], DEX], sleight: [['prestidigitacao', 'ladinagem', 'crime', 'sleight_of_hand', 'sleight', 'roubo', 'furto'], DEX],
  strength: [[], STR], dexterity: [[], DEX], constitution: [[], CON], perception: [['percepcao', 'perception', 'encontrar', 'observar', 'notar'], WIS],
  attack: [['luta', 'lutar_briga', 'briga', 'corpo_a_corpo', 'melee', 'ataque', 'attack', 'combate'], STR],
  driving: [['pilotagem', 'conducao', 'dirigir', 'dirigir_automoveis', 'direcao', 'drive', 'driving'], DEX],
  piloting: [['pilotagem', 'pilotar', 'piloting', 'pilot'], DEX], survival: [['sobrevivencia', 'survival'], WIS],
  intimidation: [['intimidacao', 'intimidation', 'intimidar'], CHA], climb: [['escalar', 'escalada', 'climb', 'atletismo', 'athletics'], STR],
  jump: [['saltar', 'salto', 'pular', 'jump', 'atletismo', 'athletics', 'acrobacia'], STR], swim: [['natacao', 'nadar', 'swim', 'atletismo', 'athletics'], STR],
  lockpick: [['chaveiro', 'ladinagem', 'crime', 'abrir_fechaduras', 'lockpicking', 'prestidigitacao'], DEX],
  throw: [['arremessar', 'arremesso', 'pontaria', 'throw', 'atletismo'], DEX], grapple: [['luta', 'lutar_briga', 'briga', 'atletismo', 'grapple'], STR],
  fortitude: [['fortitude', 'resistencia', 'vigor', 'fortitude_save'], CON],
  repair: [['reparos_mecanicos', 'mecanica', 'reparo', 'reparos', 'oficio', 'tecnologia', 'ferramentas', 'engenharia', 'repair', 'consertar', 'ladinagem'], DEX], // V8 (2.4d)
};

export const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(.*?\)/g, '').trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const toNum = v => (typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : Number(v) || 0);

// ---------------------------------------------------------------- componentes do layout
function walk(node, out) {
  if (Array.isArray(node)) { for (const n of node) walk(n, out); return out; }
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'skills' || node.type === 'attributeBoxes' || node.type === 'radar') out.push(node);
  for (const v of Object.values(node)) if (v && typeof v === 'object') walk(v, out);
  return out;
}

const _compCache = new WeakMap();
function componentsOf(system, typeKey) {
  let byType = _compCache.get(system);
  if (!byType) { byType = new Map(); _compCache.set(system, byType); }
  if (byType.has(typeKey)) return byType.get(typeKey);
  const types = system?.actorTypes || {};
  const t = types[typeKey] || {};
  const nodes = walk([t.layout || [], t.hud || []], []);
  // perícias declaradas em QUALQUER tipo do sistema (ex.: a ameaça do T20 só lista 6, mas a regra é a mesma)
  const allSkillDefs = new Map();
  for (const tt of Object.values(types)) for (const n of walk([tt.layout || []], [])) if (n.type === 'skills') for (const sk of n.list || []) if (!allSkillDefs.has(n.path + ':' + sk.key)) allSkillDefs.set(n.path + ':' + sk.key, sk);
  const res = { skills: nodes.filter(n => n.type === 'skills'), attrs: nodes.filter(n => n.type !== 'skills'), allSkillDefs };
  byType.set(typeKey, res);
  return res;
}

/** E[maior de n d20] (n ≥ 1) ou E[menor de 2d20] (n ≤ 0) — para converter a Ordem Paranormal num "bônus de d20". */
function expectedKeep(n) {
  let s = 0;
  if (n <= 0) { for (let k = 1; k <= 20; k++) s += ((21 - k) / 20) ** 2; return s; }
  for (let k = 1; k <= 20; k++) s += 1 - ((k - 1) / 20) ** n;
  return s;
}

function rollKind(formula, target) {
  if (target !== null && target !== undefined) return 'percent';
  if (/d20k[hl]/i.test(formula) && /@(attr|value)\s*\)\s*d20/i.test(formula)) return 'dice';
  return 'd20';
}

function finish(out, data) {
  out.kind = rollKind(out.formula, out.target);
  if (out.kind === 'percent') {
    out.value = out.target;
    out.mod = Math.round((out.target - 50) / 5);
  } else if (out.kind === 'dice') {
    const n = Math.round(toNum(out.vars.attr ?? out.vars.value));
    const bonus = out.source === 'skill' ? toNum(out.vars.total) : 0;
    out.dice = n;
    out.value = bonus;
    out.mod = Math.round(bonus + expectedKeep(n) - 10.5);
  } else {
    let avg = null;
    try { avg = evaluate(out.formula, data, out.vars, { dice: 'average' }); } catch { avg = null; }
    out.mod = Math.round(avg !== null ? avg - 10.5 : toNum(out.vars.total ?? out.vars.mod ?? out.vars.value));
    out.value = out.source === 'attr' ? toNum(out.vars.value) : out.mod;
  }
  return out;
}

function skillEntry(node, sk, data, label) {
  const columns = node.columns || [];
  const entry = getPath(data, `${node.path}.${sk.key}`);
  const vars = { ...(sk.defaults || {}), ...(entry && typeof entry === 'object' ? entry : entry !== undefined ? { value: entry } : {}) };
  for (const col of columns) if (vars[col.key] === undefined) vars[col.key] = col.default ?? (col.kind === 'checkbox' ? false : 0);
  vars.attr = sk.attr ? toNum(getPath(data, `${node.attrPath || 'atributos'}.${sk.attr}`)) : 0;
  for (const k of Object.keys(vars)) if (typeof vars[k] === 'boolean') vars[k] = vars[k] ? 1 : 0;
  let total;
  try { total = node.total ? evaluate(node.total, data, vars) : toNum(vars.value); } catch { total = 0; }
  vars.total = total; vars.value = total;
  let target = null;
  if (node.target) { try { target = evaluate(node.target, data, vars); } catch { target = null; } }
  const formula = sk.roll || node.roll || '1d20 + @total';
  return finish({ source: 'skill', path: `${node.path}.${sk.key}`, label: label || sk.label || sk.key, formula, vars, target, targetType: node.targetType || 'lte' }, data);
}

function attrEntry(node, a, data, label) {
  const value = toNum(getPath(data, a.path));
  let vars, formula;
  if (node.type === 'radar') {
    vars = { value, attr: value };
    formula = a.roll || node.roll || '1d20 + @value';
  } else {
    let mod = value;
    if (node.mod) { try { mod = evaluate(node.mod, data, { value }); } catch { mod = value; } }
    vars = { value, mod };
    formula = a.roll || node.roll || (node.mod ? '1d20 + @mod' : '1d20 + @value');
  }
  let target = null;
  if (node.target) { try { target = evaluate(node.target, data, vars); } catch { target = null; } }
  return finish({ source: 'attr', path: a.path, label: label || a.label || a.key, formula, vars, target, targetType: node.targetType || 'lte' }, data);
}

function findSkill(comps, data, key, { saves = false } = {}) {
  const want = norm(key);
  const nodes = comps.skills.filter(n => (saves ? n.path === 'salvaguardas' : n.path !== 'salvaguardas'));
  for (const node of nodes) {
    const sk = (node.list || []).find(s => norm(s.key) === want || norm(s.label) === want);
    if (sk) return { node, sk };
  }
  // a perícia não está na lista deste tipo: usa a definição de outro tipo com a regra deste
  for (const node of nodes) {
    const def = comps.allSkillDefs.get(node.path + ':' + key) || [...comps.allSkillDefs.entries()].find(([k, s]) => k.startsWith(node.path + ':') && (norm(s.key) === want || norm(s.label) === want))?.[1];
    if (def) return { node, sk: def };
    if (getPath(data, `${node.path}.${key}`) !== undefined) return { node, sk: { key, label: key } };
  }
  return null;
}

function findAttr(comps, key) {
  const want = norm(key);
  for (const node of comps.attrs) {
    const a = (node.attributes || []).find(x => norm(x.key) === want || norm(x.abbr) === want || norm(x.label) === want);
    if (a) return { node, a };
  }
  return null;
}

/** Primeiro ataque da ficha com d20 (ex.: "Machado de batalha (ataque)": 1d20 + @mod.for + @proficiencia). */
function findAttack(data) {
  for (const list of [data.ataques, data.attacks, data.armas]) {
    if (!Array.isArray(list)) continue;
    const it = list.find(x => x && !x.damage && !x.heal && /d20/i.test(String(x.formula || '')));
    if (it) return it;
  }
  return null;
}

function resolveSpec(spec, comps, data) {
  const [head, label] = String(spec).split('|');
  const i = head.indexOf(':');
  const kind = i < 0 ? head : head.slice(0, i);
  const arg = i < 0 ? '' : head.slice(i + 1);
  if (kind === 'skill' || kind === 'save') {
    const f = findSkill(comps, data, arg, { saves: kind === 'save' });
    return f ? skillEntry(f.node, f.sk, data, label) : null;
  }
  if (kind === 'attr') {
    const f = findAttr(comps, arg);
    return f ? attrEntry(f.node, f.a, data, label) : null;
  }
  if (kind === 'attack') {
    const it = findAttack(data);
    return it ? finish({ source: 'formula', path: null, label: label || it.name || 'Ataque', formula: String(it.formula), vars: {}, target: null, targetType: 'lte' }, data) : null;
  }
  if (kind === 'f') {
    return finish({ source: 'formula', path: null, label: label || arg, formula: arg, vars: {}, target: null, targetType: 'lte' }, data);
  }
  return null;
}

function heuristic(key, comps, data) {
  const h = HEUR[key];
  if (!h) return null;
  const [skills, attrs] = h;
  for (const s of skills) {
    const f = findSkill(comps, data, s);
    if (f) return skillEntry(f.node, f.sk, data);
  }
  for (const a of attrs) {
    const f = findAttr(comps, a);
    if (f) return attrEntry(f.node, f.a, data);
  }
  return null;
}

/**
 * Como rolar `key` para esta ficha → { key, label, formula, vars, target, targetType, kind, mod, value, data, systemId } | null.
 * kind: 'd20' (d20 + mod), 'dice' (N d20 fica com o maior, Ordem Paranormal), 'percent' (d100 ≤ valor, CoC).
 * mod: bônus equivalente num d20 (útil para alturas de pulo, dirigibilidade etc.).
 */
export function resolveSkill(app, actor, key) {
  if (!actor || actor.stub) return null;
  const st = app.store;
  const system = st.system(actor.systemId);
  if (!system) return null;
  const data = app.scenes?.getActorData?.(actor) || actor.data || {};
  const typeKey = getActorTypeDef(actor, system).key;
  const comps = componentsOf(system, typeKey);
  const specs = SYSTEM_MAP[system.id]?.[key] || null;
  let out = null;
  if (specs) for (const s of specs) { out = resolveSpec(s, comps, data); if (out) break; }
  if (!out) out = heuristic(key, comps, data);
  if (!out) return null;
  out.key = key;
  out.data = data;
  out.systemId = system.id;
  return out;
}

export const KNOWN_SYSTEMS = Object.keys(SYSTEM_MAP);
