// Ficha D&D a partir do criador (V5, pedidos 63–65) — dados puros (cliente E servidor).
//   applyBuild(data, type, build)   raça + equipamento → atributos, deslocamento, CA, ataques, inventário, traços,
//                                   idiomas (re-aplicável: desfaz o que a aplicação anterior pôs — data._dnd)
//   monsterData(m, opts)            ficha 'monstro' do bestiário (PV médios ou rolados)
//   monsterTokenFields(m, opts)     campos do token (mídia 'monster', tamanho, colisor, disposição)
//   randomEncounter(opts)           inimigos aleatórios por ND/ambiente
//   formation(n, kind, spacing)     posições de um exército (grade, linha, cunha, círculo, coluna, espalhado)
import { resolveRace, speedText, ATTRS } from './races.js';
import { equipById, computeAC, attackCards, weaponLine, armorLine } from './equipment.js';
import { MONSTERS, monsterById, diceAvg, diceRoll, ndText, xpOf, profOf } from './monsters.js';

const KEYS = ATTRS.map(a => a[0]);
const clone = o => JSON.parse(JSON.stringify(o ?? null));
const mod = v => Math.floor(((Number(v) || 10) - 10) / 2);
const RACE_BEGIN = '【Raça】', RACE_END = '【/Raça】', EQ_BEGIN = '【Equipamento】', EQ_END = '【/Equipamento】';
const stripBlock = (txt, a, b) => String(txt || '').replace(new RegExp(`\\n?${a}[\\s\\S]*?${b}\\n?`, 'g'), '\n').replace(/^\n+|\n+$/g, '');
const SIZE_OF = s => (/pequeno ou m[eé]dio/i.test(s) ? 'Médio' : s);

/** Bônus de atributo final da raça: fixos + escolhas ({ for:1, … }) — respeita os valores "à escolha" disponíveis. */
export function raceBonus(res, chosen = {}) {
  const out = { ...(res.asi || {}) };
  const avail = [...(res.choose || [])].sort((a, b) => b - a);
  const picks = Object.entries(chosen || {}).filter(([k, v]) => KEYS.includes(k) && Number(v) > 0).sort((a, b) => b[1] - a[1]);
  for (const [k, v] of picks) {
    const i = avail.indexOf(Number(v));
    if (i < 0) continue;
    avail.splice(i, 1);
    out[k] = (out[k] || 0) + Number(v);
  }
  return out;
}

/** Escolhas padrão "à escolha": os maiores bônus nos atributos mais altos (que ainda não têm bônus fixo). */
export function defaultChoices(res, at = {}) {
  const used = new Set(Object.keys(res.asi || {}));
  const order = KEYS.slice().sort((a, b) => (Number(at[b]) || 10) - (Number(at[a]) || 10));
  const out = {};
  for (const v of [...(res.choose || [])].sort((a, b) => b - a)) {
    const k = order.find(x => !used.has(x) && !out[x]);
    if (k) { out[k] = v; used.add(k); }
  }
  return out;
}

/** Itens da ficha (inventário dnd5e) para o equipamento escolhido. */
function equipItems(eq) {
  const out = [];
  const push = (x, qtd = 1) => { if (!x) return; const prev = out.find(i => i.id === 'dnd-' + x.id); if (prev) { prev.qtd += qtd; return; } out.push({ id: 'dnd-' + x.id, name: x.name, qtd, peso: x.kg || 0, ...(x.dmg && x.dmg !== '—' ? { formula: x.dmg } : {}) }); };
  if (eq.armor) push(equipById(eq.armor));
  if (eq.shield) push(equipById('escudo'));
  if (eq.helmet) push(equipById(eq.helmet));
  for (const id of eq.weapons || []) push(equipById(id));
  for (const [id, qty] of eq.items || []) {
    const x = equipById(id);
    if (!x) continue;
    if (x.contents) for (const [cid, q] of x.contents) push(equipById(cid), q * (qty || 1));
    else push(x, qty || 1);
  }
  return out;
}
/** Custo total (po) do equipamento. */
export function equipCost(eq = {}) {
  let po = 0;
  const add = (id, q = 1) => { const x = equipById(id); if (x) po += (x.po || 0) * q; };
  if (eq.armor) add(eq.armor);
  if (eq.shield) add('escudo');
  if (eq.helmet) add(eq.helmet);
  for (const id of eq.weapons || []) add(id);
  for (const [id, q] of eq.items || []) add(id, q || 1);
  return Math.round(po * 100) / 100;
}
/** Peso total (kg). */
export function equipWeight(eq = {}) { return Math.round(equipItems(eq).reduce((s, i) => s + (i.peso || 0) * (i.qtd || 1), 0) * 100) / 100; }

/** Paga `po` das moedas da ficha (pc/pp/pe/po/pl). Devolve as moedas novas ou null se faltar. */
export function payCoins(moedas = {}, po) {
  const V = { pc: 1, pp: 10, pe: 50, po: 100, pl: 1000 };
  let total = 0;
  for (const [k, v] of Object.entries(V)) total += (Number(moedas[k]) || 0) * v;
  const cost = Math.round(po * 100);
  if (total < cost) return null;
  let left = total - cost;
  const out = { pc: 0, pp: 0, pe: 0, po: 0, pl: 0 };
  out.po = Math.floor(left / 100); left -= out.po * 100;
  out.pp = Math.floor(left / 10); left -= out.pp * 10;
  out.pc = left;
  return out;
}

/**
 * Aplica raça e equipamento na ficha D&D (data do ator; muda e devolve o mesmo objeto).
 * type: 'personagem' | 'monstro'. build = { rule, race:{ id, sub, chosen }, equip:{ armor, shield, helmet, weapons, items, pay } }
 * Devolve { data, notes: [avisos] }.
 */
export function applyBuild(data, type, build = {}) {
  const d = data || {};
  const notes = [];
  const prev = d._dnd || {};
  d.atributos ||= { for: 10, des: 10, con: 10, int: 10, sab: 10, car: 10 };
  // ---- desfaz a aplicação anterior (só da parte que veio: raça e/ou equipamento; `race: undefined` mantém a raça)
  const doRace = 'race' in build, doEquip = 'equip' in build && !!build.equip;
  if (doRace) {
    for (const [k, v] of Object.entries(prev.bonus || {})) if (KEYS.includes(k)) d.atributos[k] = (Number(d.atributos[k]) || 10) - v;
    if (prev.hp && d.pv) { d.pv.max = Math.max(1, (Number(d.pv.max) || 1) - prev.hp); d.pv.value = Math.min(d.pv.max, Math.max(0, (Number(d.pv.value) || 0) - prev.hp)); }
    if (Array.isArray(d.ataques)) d.ataques = d.ataques.filter(a => !String(a?.id || '').startsWith('dnd-race-'));
    if (Array.isArray(d.acoes)) d.acoes = d.acoes.filter(a => !String(a?.id || '').startsWith('dnd-trait-'));
  }
  if (doEquip) {
    if (Array.isArray(d.ataques)) d.ataques = d.ataques.filter(a => !/^dnd-(atk|dmg)-/.test(String(a?.id || '')));
    if (Array.isArray(d.inventario)) d.inventario = d.inventario.filter(i => !String(i?.id || '').startsWith('dnd-'));
  }
  const next = { ...prev };
  // ---- raça
  let res = null;
  if (build.race?.id) {
    res = resolveRace(build.race.id, build.race.sub, build.rule || 'classico');
    const bonus = raceBonus(res, build.race.chosen || defaultChoices(res, d.atributos));
    for (const [k, v] of Object.entries(bonus)) d.atributos[k] = Math.max(1, Math.min(30, (Number(d.atributos[k]) || 10) + v));
    next.race = { id: res.id, sub: res.sub };
    next.bonus = bonus;
    const lvl = Math.max(1, Number(d.nivel) || 1);
    next.hp = res.hpPerLevel ? res.hpPerLevel * lvl : 0;
    if (next.hp && d.pv) { d.pv.max = (Number(d.pv.max) || 1) + next.hp; d.pv.value = (Number(d.pv.value) || 0) + next.hp; }
    d.deslocamento = res.speed.andar ?? 9;
    const lines = [
      `${res.fullName} (${res.src}) — ${res.size}, ${speedText(res.speed)}${res.dark ? `, visão no escuro ${res.dark} m` : ''}.`,
      `Bônus de atributo: ${Object.entries(bonus).map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${k.toUpperCase()}`).join(', ') || 'nenhum (regra da mesa)'}.`,
      ...res.traits.map(([n, t]) => `• ${n}: ${t}`),
    ];
    if (type === 'monstro') {
      d.tamanho = SIZE_OF(res.size);
      d.tipo = `Humanoide (${res.name.toLowerCase()})`;
      const pp = 10 + mod(d.atributos.sab);
      d.sentidos = `${res.dark ? `Visão no escuro ${res.dark} m, ` : ''}Percepção passiva ${pp}`;
      d.idiomas = res.langs.filter(l => !/à escolha/.test(l)).join(', ');
      d.acoes ||= [];
      res.traits.forEach(([n, t], i) => d.acoes.push({ id: `dnd-trait-${i}`, name: n, description: t }));
    } else {
      d.raca = res.fullName;
      d.tamanho = SIZE_OF(res.size);
      d.tracos = `${RACE_BEGIN}\n${lines.join('\n')}\n${RACE_END}\n${stripBlock(d.tracos, RACE_BEGIN, RACE_END)}`.trim();
      const keep = String(d.idiomas || '').split('\n').filter(l => l.trim() && !/^Idiomas:/i.test(l.trim()) && l.trim() !== 'Comum');
      d.idiomas = [`Idiomas: ${res.langs.join(', ')}.`, ...keep].join('\n');
    }
    for (const [name, die, attr, dtype, icon] of res.attacks || []) {
      d.ataques ||= [];
      const id = `dnd-race-${name.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase()}`;
      d.ataques.push({ id, name: `${name} (raça)`, icon: icon || '🐾', formula: `1d20 + @mod.${attr === 'con' ? 'for' : attr} + @proficiencia`, actionLabel: 'Atacar', description: `Arma natural: ${die} ${dtype}.` });
      d.ataques.push({ id: id + '-dano', name: `${name} (dano)`, icon: '🩸', formula: `${die} + @mod.${attr}`, damage: true, actionLabel: 'Dano' });
    }
    if (res.breath) {
      d.ataques ||= [];
      d.ataques.push({ id: 'dnd-race-sopro', name: `Sopro (${res.breath[0]})`, icon: '🐉', formula: `${(Number(d.nivel) || 1) >= 16 ? 5 : (Number(d.nivel) || 1) >= 11 ? 4 : (Number(d.nivel) || 1) >= 6 ? 3 : 2}d6`, damage: true, actionLabel: 'Soprar', description: `${res.breath[1]}; salvaguarda de ${res.breath[2]} CD 8 + Con + prof. (metade se passar).` });
    }
  } else if (doRace && prev.race) { next.bonus = {}; next.hp = 0; next.race = null; }
  // ---- equipamento
  const eq = build.equip || null;
  const raceRes = res || (!doRace && prev.race ? resolveRace(prev.race.id, prev.race.sub, build.rule || 'classico') : null);
  if (eq) {
    const items = equipItems(eq);
    d.inventario ||= [];
    d.inventario.push(...items);
    const weapons = (eq.weapons || []).map(equipById).filter(Boolean);
    d.ataques ||= [];
    // arma que a ficha já tem com o mesmo nome (ex.: ataque da classe na ficha aleatória) não é repetida
    const have = new Set(d.ataques.filter(x => !String(x?.id || '').startsWith('dnd-')).map(x => String(x?.name || '').toLowerCase()));
    weapons.forEach((w, i) => { if (!have.has(w.name.toLowerCase())) d.ataques.push(...attackCards(w, d.atributos, { idp: i ? `-${i}` : '' })); });
    if (eq.pay) {
      const cost = equipCost(eq);
      const paid = d.moedas ? payCoins(d.moedas, cost) : null;
      if (paid) { d.moedas = paid; notes.push(`Pago: ${String(cost).replace('.', ',')} po das moedas da ficha.`); }
      else notes.push(`Moedas insuficientes para ${String(cost).replace('.', ',')} po — o equipamento entrou sem pagar.`);
    }
    next.equip = clone(eq);
    const txt = [
      eq.armor ? `Armadura: ${equipById(eq.armor)?.name} (${armorLine(equipById(eq.armor))}).` : 'Sem armadura.',
      eq.shield ? 'Escudo: +2 na CA.' : null,
      eq.helmet ? `Elmo: ${equipById(eq.helmet)?.name} (visual).` : null,
      ...weapons.map(w => `Arma: ${w.name} — ${weaponLine(w)}.`),
    ].filter(Boolean);
    if (type !== 'monstro') d.tracos = `${stripBlock(d.tracos, EQ_BEGIN, EQ_END)}\n${EQ_BEGIN}\n${txt.join('\n')}\n${EQ_END}`.trim();
  }
  // ---- CA (raça + armadura) e deslocamento com armadura pesada sem a Força pedida
  const eqNow = eq || prev.equip || null;
  if (eqNow || raceRes?.ac) {
    const r = computeAC(d.atributos, { armorId: eqNow?.armor || null, shield: !!eqNow?.shield, natural: raceRes?.ac || null });
    d.ca = r.ac;
    notes.push(...r.warn);
    const a = eqNow?.armor ? equipById(eqNow.armor) : null;
    if (a?.str && (Number(d.atributos.for) || 10) < a.str && raceRes?.id !== 'anao') d.deslocamento = Math.max(0, (Number(d.deslocamento) || 9) - 3);
    next.ac = r.parts.join(' + ');
  }
  d._dnd = next;
  return { data: d, notes };
}

// ================================================================ monstros
const SIZE_M = { 'Miúdo': [0.2, 0.7], 'Pequeno': [0.3, 1], 'Médio': [0.35, 1.8], 'Grande': [0.9, 2.6], 'Enorme': [1.5, 4.2], 'Imenso': [2.4, 7] };
/** Espaço ocupado (m) pelo tamanho (grade de 1,5 m do D&D). */
export const spaceOf = size => ({ 'Miúdo': 0.75, 'Pequeno': 1.5, 'Médio': 1.5, 'Grande': 3, 'Enorme': 4.5, 'Imenso': 6 }[size] || 1.5);

/** Ficha 'monstro' (sistema dnd5e) de um monstro do bestiário. opts: { roll, rnd } (PV rolados). */
export function monsterData(m, { roll = false, rnd = Math.random } = {}) {
  const hp = roll ? diceRoll(m.hp, rnd) : diceAvg(m.hp);
  const sp = m.speed || { andar: 9 };
  const sentidos = m.senses || 'Percepção passiva 10';
  const ataques = [];
  (m.attacks || []).forEach(([name, bonus, dmg, dtype, note], i) => {
    const icon = /mordida|bico/i.test(name) ? '🦷' : /garra|pancada|toque|punho/i.test(name) ? '🐾' : /arco|besta|funda|azagaia|pedra|teia/i.test(name) ? '🏹' : '⚔️';
    ataques.push({ id: `mon-${m.id}-atk${i}`, name, icon, formula: `1d20 + ${bonus}`, actionLabel: 'Atacar', description: `+${bonus} para acertar · ${note || ''}`.trim() });
    ataques.push({ id: `mon-${m.id}-dmg${i}`, name: `${name} (dano)`, icon: '🩸', formula: dmg, damage: true, actionLabel: 'Dano', description: `Dano ${dtype}${note ? ` — ${note}` : ''}.` });
  });
  const acoes = [...(m.traits || []), ...(m.actions || [])].map(([name, description], i) => ({ id: `mon-${m.id}-ac${i}`, name, description }));
  return {
    nd: m.nd, tipo: m.type, tamanho: m.size, alinhamento: m.align,
    atributos: { ...m.at }, pv: { value: hp, max: hp }, ca: m.ac, deslocamento: sp.andar ?? 0, iniciativaBonus: 0,
    salvaguardas: Object.fromEntries(KEYS.map(k => [k, { prof: false }])),
    sentidos, idiomas: m.langs || '', resistencias: m.resist || '', ataques, acoes,
    notas: `${m.name} — ND ${ndText(m.nd)} (${xpOf(m.nd)} XP), proficiência +${profOf(m.nd)}. CA ${m.ac}${m.acNote ? ` (${m.acNote})` : ''}; PV ${m.hp}; deslocamento ${speedText({ andar: sp.andar ?? 0, ...sp })}.`,
    monstroId: m.id,
  };
}

/** Altura (m) do billboard do monstro. */
export const monsterHeight = m => m.height || SIZE_M[m.size]?.[1] || 1.8;
/** Campos de um token de monstro (para createEntity('token', …)). */
export function monsterTokenFields(m, { position = [0, 0, 0], name = null, disposition = 'hostile', aspect = null } = {}) {
  const h = monsterHeight(m);
  const asp = aspect || (m.art?.doll ? 0.72 : m.art?.kind === 'canine' || m.art?.kind === 'bear' || m.art?.kind === 'rat' || m.art?.kind === 'lizard' || m.art?.kind === 'dragon' || m.art?.kind === 'wyvern' || m.art?.kind === 'hydra' || m.art?.kind === 'owlbear' ? 1.5 : m.art?.kind === 'spider' || m.art?.kind === 'bat' ? 1.6 : 1);
  const w = +(h * asp).toFixed(2);
  const radius = SIZE_M[m.size]?.[0] ?? 0.35;
  const dark = /Vis[aã]o no escuro (\d+)/.exec(m.senses || '');
  return {
    name: name || m.name,
    position: [...position],
    media: { type: 'monster', id: m.id, v: 1 },
    size: [w, +h.toFixed(2)],
    collider: { radius, height: Math.min(h, 4) },
    disposition,
    monster: { id: m.id, nd: m.nd },
    vision: { enabled: true, range: 40, mode: 'normal', darkRange: dark ? Number(dark[1]) : 0 },
  };
}

// ================================================================ encontros aleatórios
/** ND numérico a partir de texto ("1/4", "0,5", "3"). */
export function parseNd(v) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (/^\d+\/\d+$/.test(s)) { const [a, b] = s.split('/').map(Number); return a / b; }
  const n = Number(s);
  return Number.isFinite(n) ? n : 1;
}
/**
 * Inimigos aleatórios. opts: { nd (alvo, ex.: nível do grupo), env, mode: 'um'|'grupo'|'horda', rnd }
 * Devolve [{ id, count }] — 'um' = um monstro do ND (±); 'grupo' = orçamento de XP de 4 jogadores no ND
 * (líder + capangas); 'horda' = muitos fracos.
 */
export function randomEncounter({ nd = 1, env = 'qualquer', mode = 'grupo', rnd = Math.random } = {}) {
  const pool = MONSTERS.filter(m => env === 'qualquer' || (m.env || []).includes(env));
  const list = pool.length ? pool : MONSTERS;
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const target = Math.max(0, Number(nd) || 0);
  if (mode === 'um') {
    let best = list.filter(m => m.nd <= target + 1 && m.nd >= Math.max(0, target - 2));
    if (!best.length) best = list.slice().sort((a, b) => Math.abs(a.nd - target) - Math.abs(b.nd - target)).slice(0, 3);
    return [{ id: pick(best).id, count: 1 }];
  }
  // orçamento: dificuldade "média" de 4 aventureiros do nível `nd` (Guia do Mestre)
  const perPc = [25, 50, 75, 125, 250, 300, 350, 450, 550, 600, 800, 1000, 1100, 1250, 1400, 1600, 2000, 2100, 2400, 2800, 3100][Math.min(20, Math.max(0, Math.round(target)))] || 50;
  const budget = perPc * 4 * (mode === 'horda' ? 1.5 : 1);
  const mult = n => (n <= 1 ? 1 : n === 2 ? 1.5 : n <= 6 ? 2 : n <= 10 ? 2.5 : n <= 14 ? 3 : 4);
  const xp = m => Math.max(10, xpOf(m.nd));
  const out = [];
  let boss = null;
  if (mode !== 'horda' && rnd() < 0.65) {
    const c = list.filter(m => xp(m) <= budget * 0.55 && xp(m) >= budget * 0.18);
    if (c.length) boss = pick(c);
  }
  const maxN = mode === 'horda' ? 40 : 12;
  const fits = (m, n) => (xp(m) * n + (boss ? xp(boss) : 0)) * mult(n + (boss ? 1 : 0)) <= budget;
  let cands = list.filter(m => m !== boss && fits(m, mode === 'horda' ? 6 : 2));
  if (mode === 'horda') cands = cands.filter(m => m.nd <= 1).length ? cands.filter(m => m.nd <= 1) : cands;
  if (!cands.length) cands = list.filter(m => m !== boss).sort((a, b) => a.nd - b.nd).slice(0, 4);
  const minion = pick(cands);
  let n = 1;
  while (n < maxN && fits(minion, n + 1)) n++;
  if (mode === 'horda') n = Math.max(n, 6);
  if (boss) out.push({ id: boss.id, count: 1 });
  out.push({ id: minion.id, count: n });
  return out;
}
/** XP total (ajustado pelo número de monstros, Guia do Mestre). */
export function encounterXp(list) {
  let xp = 0, n = 0;
  for (const g of list) { const m = monsterById(g.id); if (m) { xp += xpOf(m.nd) * g.count; n += g.count; } }
  const mult = n <= 1 ? 1 : n === 2 ? 1.5 : n <= 6 ? 2 : n <= 10 ? 2.5 : n <= 14 ? 3 : 4;
  return { xp, adjusted: Math.round(xp * mult), count: n };
}

/** Posições relativas (x, z) para N criaturas. kind: grade|linha|coluna|cunha|circulo|espalhado. */
export function formation(n, kind = 'grade', spacing = 1.5, rnd = Math.random) {
  const out = [];
  const N = Math.max(1, Math.floor(n));
  if (kind === 'linha') for (let i = 0; i < N; i++) out.push([(i - (N - 1) / 2) * spacing, 0]);
  else if (kind === 'coluna') { const w = Math.min(3, N); for (let i = 0; i < N; i++) out.push([((i % w) - (w - 1) / 2) * spacing, -Math.floor(i / w) * spacing]); }
  else if (kind === 'cunha') { let i = 0, row = 0; while (i < N) { const cnt = row + 1; for (let j = 0; j < cnt && i < N; j++, i++) out.push([(j - row / 2) * spacing, -row * spacing]); row++; } }
  else if (kind === 'circulo') { const r = Math.max(spacing, (N * spacing) / (2 * Math.PI)); for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; out.push([Math.cos(a) * r, Math.sin(a) * r]); } }
  else if (kind === 'espalhado') {
    const R = Math.sqrt(N) * spacing * 1.1;
    for (let i = 0; i < N; i++) {
      let p = null;
      for (let t = 0; t < 30; t++) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * R;
        const c = [Math.cos(a) * r, Math.sin(a) * r];
        if (out.every(q => Math.hypot(q[0] - c[0], q[1] - c[1]) >= spacing * 0.85)) { p = c; break; }
        p = c;
      }
      out.push(p);
    }
  } else { const w = Math.ceil(Math.sqrt(N)); for (let i = 0; i < N; i++) out.push([((i % w) - (w - 1) / 2) * spacing, (Math.floor(i / w) - (Math.ceil(N / w) - 1) / 2) * spacing]); }
  return out;
}
export { MONSTERS, monsterById, ndText, xpOf };
