// Modelo de inventário (pacote I) — funções puras usadas no cliente E no servidor.
//   inventory = { slots, items: Item[], locked?, linkedUsers?: string[], maxWeight?, reach?, name? }
//   Item = { id, kind, name, icon, qty, weight?, desc?, slot?, data?: {} }
// Convivência com a V3: baú/móvel com `interact.items` (itens { id, name, icon, qtd, description }) e o
// inventário da ficha (`actor.data.inventario`: { id, name, qtd, icon, peso, ... }).

export const DEFAULT_SLOTS = 12;
export const MAX_SLOTS = 60;
export const MAX_QTY = 9999;
export const REACH = 2; // metros (regra dos 2 m)

/** Tipos padronizados (CONTRACTS_V4 §3.1). stack = itens iguais empilham num slot. */
export const KINDS = {
  generic: { label: 'Item', icon: '📦', stack: true },
  food: { label: 'Comida', icon: '🍞', stack: true },
  drink: { label: 'Bebida', icon: '🥤', stack: true },
  potion: { label: 'Poção', icon: '🧪', stack: true },
  ingredient: { label: 'Ingrediente', icon: '🥕', stack: true },
  key: { label: 'Chave', icon: '🔑', stack: false },
  flashlight: { label: 'Lanterna', icon: '🔦', stack: false },
  battery: { label: 'Pilha / bateria', icon: '🔋', stack: true },
  nvg: { label: 'Óculos de visão noturna', icon: '🥽', stack: false },
  ammo: { label: 'Munição', icon: '🧷', stack: true },
  magazine: { label: 'Pente / carregador', icon: '🗃️', stack: true },
  weapon: { label: 'Arma', icon: '🗡️', stack: false },
  grenade: { label: 'Granada', icon: '💣', stack: true },
  radio: { label: 'Rádio', icon: '📻', stack: false },
  phone: { label: 'Celular', icon: '📱', stack: false },
  seed: { label: 'Semente', icon: '🌱', stack: true },
  fruit: { label: 'Fruta', icon: '🍎', stack: true },
  fuse: { label: 'Cilindro de disjuntor', icon: '🧯', stack: true },
  jerrycan: { label: 'Galão', icon: '⛽', stack: false },
  fishing_rod: { label: 'Vara de pesca', icon: '🎣', stack: false },
  money: { label: 'Dinheiro', icon: '💰', stack: true }, // V5 (113): moedas/notas — data.coin (items/values.js)
  book: { label: 'Livro', icon: '📕', stack: false },     // V5 (68/90): data.bookId → room.state.books (books/model.js)
  note: { label: 'Nota / carta', icon: '📜', stack: false },
};

const str = (v, n, d = '') => (v == null ? d : String(v).slice(0, n));
const num = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };

/** Copia "dados" (JSON simples, limitado) — sem funções, sem protótipos estranhos. */
export function cleanData(d, depth = 0) {
  if (d == null || depth > 4) return undefined;
  if (typeof d === 'number') return Number.isFinite(d) ? d : undefined;
  if (typeof d === 'string') return d.slice(0, 500);
  if (typeof d === 'boolean') return d;
  if (Array.isArray(d)) return d.slice(0, 40).map(x => cleanData(x, depth + 1)).filter(x => x !== undefined);
  if (typeof d === 'object') {
    const out = {};
    let n = 0;
    for (const [k, v] of Object.entries(d)) {
      if (n++ > 60 || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const c = cleanData(v, depth + 1);
      if (c !== undefined) out[k.slice(0, 40)] = c;
    }
    return out;
  }
  return undefined;
}

/** Normaliza um item (aceita os formatos antigos: qtd, description, peso). */
export function normItem(raw, idFn = null) {
  const r = raw || {};
  const kind = KINDS[r.kind] ? r.kind : (KINDS[r.vttKind] ? r.vttKind : (r.vttItem === 'jerrycan' ? 'jerrycan' : guessKind(r)));
  const it = {
    id: str(r.id, 64) || (idFn ? idFn() : 'it' + Math.random().toString(36).slice(2, 10)),
    kind,
    name: str(r.name, 80, KINDS[kind].label) || KINDS[kind].label,
    icon: str(r.icon, 16) || KINDS[kind].icon,
    qty: Math.round(num(r.qty ?? r.qtd ?? r.quantity, 1, MAX_QTY, 1)),
  };
  const w = r.weight ?? r.peso;
  if (w != null && w !== '' && Number.isFinite(Number(w))) it.weight = num(w, 0, 10000, 0);
  const desc = r.desc ?? r.description;
  if (desc) it.desc = str(desc, 500);
  if (Number.isInteger(r.slot) && r.slot >= 0 && r.slot < MAX_SLOTS) it.slot = r.slot;
  const data = cleanData(r.data ?? r.vttData);
  if (data && Object.keys(data).length) it.data = data;
  // campos da V3 que vale preservar (objeto pego do chão, consumível do pacote B, galão do C)
  if (r.prop && typeof r.prop === 'object') (it.data ||= {}).prop = cleanData(r.prop);
  if (r.consumable && typeof r.consumable === 'object') (it.data ||= {}).consumable = cleanData(r.consumable);
  if (r.vttItem === 'jerrycan') { it.data = { ...(it.data || {}), fuel: num(r.fuel, 0, 1000, 0), capacity: num(r.capacity, 1, 1000, 20) }; }
  return it;
}

const RX = [
  [/lanterna|flashlight|torch light/i, 'flashlight'],
  [/pilha|bateria|battery/i, 'battery'],
  [/vis[aã]o noturna|night ?vision|\bnvg\b/i, 'nvg'],
  [/po[cç][aã]o|potion|elixir|veneno|ant[ií]doto/i, 'potion'],
  [/muni[cç][aã]o|bala|cartucho|ammo|flecha|arrow|virote/i, 'ammo'],
  [/\bpente\b|carregador|magazine/i, 'magazine'],
  [/chave|\bkey\b/i, 'key'],
  [/semente|seed|muda\b/i, 'seed'],
  [/ma[cç][aã]|banana|laranja|uva|p[eê]ra|morango|lim[aã]o|fruta|fruit|apple|cereja|p[eê]ssego|manga\b|coco\b/i, 'fruit'],
  [/cerveja|vinho|vodka|u[ií]sque|whisky|cacha[cç]a|rum\b|gin\b|tequila|hidromel|licor|bebida|suco|[aá]gua|refri|caf[eé]|ch[aá]\b|leite/i, 'drink'],
  [/granada|grenade|molotov/i, 'grenade'],
  [/r[aá]dio|walkie/i, 'radio'],
  [/celular|telefone|phone/i, 'phone'],
  [/gal[aã]o|jerrycan/i, 'jerrycan'],
  [/p[aã]o|carne|queijo|frango|comida|sandu[ií]che|bolo|biscoito|ra[cç][aã]o|torta|sopa|food|bread/i, 'food'],
];
/** Tipo provável pelo nome (itens antigos da ficha/baú não têm `kind`). */
export function guessKind(r) {
  const t = `${r?.name || ''}`;
  for (const [rx, k] of RX) if (rx.test(t)) return k;
  return 'generic';
}

/** Inventário normalizado de uma entidade (lê `inventory` ou converte o `interact.items` da V3). */
export function invOf(e) {
  if (!e) return null;
  const inv = e.inventory;
  if (inv && typeof inv === 'object') {
    return {
      slots: Math.round(num(inv.slots, 1, MAX_SLOTS, DEFAULT_SLOTS)),
      items: Array.isArray(inv.items) ? inv.items.filter(Boolean) : [],
      locked: !!inv.locked,
      linkedUsers: Array.isArray(inv.linkedUsers) ? inv.linkedUsers : [],
      maxWeight: Number(inv.maxWeight) > 0 ? Number(inv.maxWeight) : 0,
      reach: Number.isFinite(Number(inv.reach)) ? Number(inv.reach) : null,
      name: inv.name || null,
      legacy: false,
    };
  }
  const legacy = e.interact?.items;
  if (Array.isArray(legacy) && ['chest', 'storage'].includes(e.interact?.type)) {
    const items = legacy.filter(Boolean).map(x => normItem(x));
    return { slots: Math.max(DEFAULT_SLOTS, items.length), items, locked: false, linkedUsers: [], maxWeight: 0, reach: null, name: null, legacy: true };
  }
  // veículo/montaria: porta-malas / caçamba / alforje implícito (o pacote C pode definir `inventory` próprio)
  if (e.interact?.type === 'vehicle') return { slots: 16, items: [], locked: false, linkedUsers: [], maxWeight: 0, reach: 2.4, name: trunkName(e), legacy: false };
  if (['chest', 'storage'].includes(e.interact?.type) || e.kind === 'token') return { slots: DEFAULT_SLOTS, items: [], locked: false, linkedUsers: [], maxWeight: 0, reach: null, name: null, legacy: e.kind !== 'token' };
  return null;
}

/** A entidade é (ou pode ser tratada como) um contêiner? */
export const isContainer = e => !!(e && (e.inventory || e.kind === 'token' || ['chest', 'storage', 'vehicle'].includes(e.interact?.type)));
export const trunkName = e => (String(e?.primitive || '').startsWith('mount:') ? 'Alforje' : /pickup|caminhonete|truck|caminh[aã]o/i.test(`${e?.primitive || ''} ${e?.name || ''}`) ? 'Caçamba' : 'Porta-malas');
/** Trancado? (inventário trancado, baú/móvel trancado e fechado, veículo trancado) */
export const isLockedEntity = (e, inv) => !!(inv?.locked || (e?.interact?.locked && ['chest', 'storage'].includes(e.interact?.type) && e.interact.state !== 'open') || (e?.interact?.type === 'vehicle' && e.vehicle?.locked));

const sameData = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});
/** Dois itens podem dividir o mesmo slot? */
export function canStack(a, b) {
  if (!a || !b || a.kind !== b.kind || a.name !== b.name || (a.icon || '') !== (b.icon || '')) return false;
  if (!KINDS[a.kind]?.stack) return false;
  if ((a.weight ?? null) !== (b.weight ?? null)) return false;
  return sameData(a.data, b.data);
}

export const itemWeight = it => (Number(it?.weight) || 0) * (Number(it?.qty) || 1);
export const totalWeight = items => (items || []).reduce((s, it) => s + itemWeight(it), 0);

/**
 * Coloca `item` (qty já definida) numa lista de itens respeitando slots e pilhas.
 * Retorna { items, placed, left } — `left` = quantidade que não coube. Não muda a lista original.
 */
export function placeItem(items, item, { slots = DEFAULT_SLOTS, toSlot = null, idFn = null } = {}) {
  const list = items.map(x => ({ ...x }));
  let left = item.qty, id = null;
  // 1) slot pedido (arrastar para um slot específico)
  if (Number.isInteger(toSlot)) {
    const at = slotMap(list, slots);
    const occ = at[toSlot];
    if (occ && canStack(occ, item)) { occ.qty = Math.min(MAX_QTY, occ.qty + left); left = 0; id = occ.id; }
    else if (!occ && toSlot < slots) { id = idFn ? idFn() : item.id; list.push({ ...item, id, slot: toSlot, qty: left }); left = 0; }
  }
  // 2) pilha existente
  if (left > 0) {
    const same = list.find(x => canStack(x, item));
    if (same) { same.qty = Math.min(MAX_QTY, same.qty + left); left = 0; id = same.id; }
  }
  // 3) slot livre
  if (left > 0 && list.length < slots) {
    const at = slotMap(list, slots);
    let free = 0;
    while (free < slots && at[free]) free++;
    const { slot, ...rest } = item;
    id = idFn ? idFn() : item.id;
    list.push({ ...rest, id, qty: left, ...(free < slots ? { slot: free } : {}) });
    left = 0;
  }
  return { items: list, placed: item.qty - left, left, id };
}

/** slot → item (itens sem slot válido ocupam os primeiros livres, na ordem). */
export function slotMap(items, slots) {
  const at = new Array(Math.max(slots, items.length)).fill(null);
  const rest = [];
  for (const it of items) {
    if (Number.isInteger(it.slot) && it.slot < at.length && !at[it.slot]) at[it.slot] = it;
    else rest.push(it);
  }
  let i = 0;
  for (const it of rest) { while (i < at.length && at[i]) i++; if (i < at.length) at[i] = it; else at.push(it); }
  return at;
}

// V7 (10): campos da linha da ficha que o inventário já entende; o resto (formula, espacos, categoria…) viaja com o
// item em data.sx e volta para a linha — assim a fórmula de ataque não se perde ao passar por um baú ou outro jogador.
const SHEET_KNOWN = new Set(['id', 'name', 'qtd', 'qty', 'quantity', 'icon', 'peso', 'weight', 'desc', 'description', 'vttKind', 'vttData', 'kind', 'data', 'slot', 'prop', 'consumable', 'vttItem', 'fuel', 'capacity']);
/** Item da ficha do sistema → Item (preserva kind/data em vttKind/vttData; colunas do sistema em data.sx). */
export function fromSheet(x) {
  const it = normItem(x);
  let sx = null;
  for (const [k, v] of Object.entries(x || {})) {
    if (SHEET_KNOWN.has(k) || v == null || v === '' || typeof v === 'function') continue;
    (sx ||= {})[k] = v;
  }
  if (sx) { const c = cleanData(sx); if (c && Object.keys(c).length) it.data = { ...(it.data || {}), sx: c }; }
  return it;
}
/** Item → linha do inventário da ficha (campos usados pelos sistemas: name, qtd, peso, icon). */
export function toSheet(it, id) {
  const sx = it.data?.sx && typeof it.data.sx === 'object' ? it.data.sx : null;
  const out = { ...(sx || {}), id, name: it.name, qtd: it.qty, icon: it.icon, vttKind: it.kind };
  if (it.weight != null) out.peso = it.weight;
  if (it.desc) out.desc = it.desc;
  if (Number.isInteger(it.slot)) out.slot = it.slot; // V7: posição na grade (mochila = ficha)
  if (it.data) { const { sx: _sx, ...rest } = it.data; if (Object.keys(rest).length) out.vttData = rest; }
  if (it.kind === 'jerrycan') { out.vttItem = 'jerrycan'; out.fuel = it.data?.fuel ?? 0; out.capacity = it.data?.capacity ?? 20; }
  if (it.data?.prop) out.prop = it.data.prop;
  if (it.data?.consumable) out.consumable = it.data.consumable;
  return out;
}

/** Texto curto de durabilidade (1..10) — dica para o jogador. */
export function durabilityHint(d) {
  const v = Math.round(num(d, 1, 10, 10));
  if (v >= 10) return 'nova';
  if (v >= 8) return 'boa';
  if (v >= 6) return 'usada';
  if (v >= 4) return 'gasta';
  if (v >= 2) return 'muito desgastada';
  return 'quase quebrando';
}

/** Carga atual (0..1) de um equipamento com bateria: { on, battery, onAt, life(min) }. */
export function chargeNow(g, now = Date.now()) {
  if (!g) return 0;
  const b = num(g.battery, 0, 1, 0);
  if (!g.on || !g.onAt) return b;
  const life = Math.max(0.1, Number(g.life) || 60) * 60000;
  return Math.max(0, b - (now - g.onAt) / life);
}

/** Lista de tags (categorias) de um ingrediente: data.tags + inferidas pelo tipo/nome. */
const TAG_RX = [
  [/frango|galinha|chicken|peru\b|pato\b/i, ['carne', 'ave']],
  [/carne|bife|lingui[cç]a|bacon|porco|costela|steak|meat|cordeiro|javali|veado/i, ['carne']],
  [/peixe|fish|til[aá]pia|salm[aã]o|truta|atum|sardinha|bagre|tucunar[eé]|pacu|lambari|carpa|bacalhau|camar[aã]o|lagosta/i, ['peixe']],
  [/\bsapo|(?:^|\s)r[aã](?:\s|$)|\brato|barata|lesma|minhoca|olho de|gosma|podre|estragad|\bvermes?\b/i, ['nojento']],
  [/cogumelo|mushroom|champignon|fungo/i, ['cogumelo', 'vegetal']],
  [/cenoura|batata|cebola|alho|tomate|ab[oó]bora|milho|repolho|alface|pimenta|piment[aã]o|vegetal|legume|feij[aã]o|ervilha|beterraba/i, ['vegetal']],
  [/erva|folha|ch[aá]\b|hortel[aã]|alecrim|manjeric[aã]o|herb/i, ['erva']],
  [/ovo|egg/i, ['ovo']],
  [/farinha|trigo|p[aã]o|massa|arroz|aveia|gr[aã]o/i, ['grao']],
  [/leite|queijo|manteiga|nata|iogurte/i, ['laticinio']],
  [/mel\b|a[cç][uú]car|chocolate|doce/i, ['doce']],
  [/sal\b|especiaria|canela|cravo|noz-moscada|tempero/i, ['tempero']],
  [/cristal|p[oó] de fada|[eé]ter|ess[eê]ncia|m[aá]gic|runa|l[aá]grima de/i, ['magico']],
  [/pedra|madeira|graveto|ferro|prego|osso|areia/i, ['nao_comestivel']],
];
export function tagsOf(it) {
  const raw = it?.data?.tags;
  const set = new Set((Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []).map(t => norm(t)).filter(Boolean));
  if (it?.kind === 'fruit') set.add('fruta');
  if (it?.kind === 'drink') set.add('liquido');
  if (it?.kind === 'potion') set.add('magico');
  const n = it?.name || '';
  if (/ma[cç][aã]|banana|laranja|uva|p[eê]ra|morango|lim[aã]o|fruta|cereja|p[eê]ssego|manga\b|abacaxi|melancia|mel[aã]o|coco\b|amora|framboesa|goiaba|caju|acerola|maracuj[aá]/i.test(n)) set.add('fruta');
  for (const [rx, tags] of TAG_RX) if (rx.test(n)) for (const t of tags) set.add(t);
  if (it?.kind === 'generic' && !set.size) set.add('nao_comestivel');
  return [...set];
}

export const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
