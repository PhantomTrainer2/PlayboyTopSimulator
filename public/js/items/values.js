// Valor dos itens e dinheiro (V5, pedidos 113/114) — dados puros, usados no cliente E no servidor.
//
// Unidade canônica: "pc" (peça de cobre do D&D) ≈ R$ 1. Assim 1 po = 100 pc ≈ R$ 100 (a diária de um trabalhador
// qualificado no Livro do Jogador é 2 po; aqui, R$ 200). Cada item tem dois preços de referência:
//   dnd  = preço em po no Livro do Jogador / Guia do Mestre (D&D 5e) — itens medievais e mágicos;
//   real = preço em R$ na vida real (Brasil) — itens modernos.
// A moeda da mesa (settings.economy.currency, 'auto' = pelo sistema) escolhe qual referência mostrar:
//   dnd (pc/pp/pe/po/pl) · t20 (T$ ≈ po) · brl (R$) · usd (US$). Sem a referência daquela época, converte a outra.
// O mestre pode fixar o valor de um item: item.data.price (canônico, pc ≈ R$ 1). O `data.value` antigo dos
// achados gerados (build/loot.js) vale em po; `data.money` é dinheiro (R$ nos modernos, po nas bolsas de moedas).

import { PRESETS } from './catalog.js';

export const USD_RATE = 5.4; // R$ por US$ (aproximado)

/** Moedas da mesa. per = quanto 1 unidade vale em pc (canônico). */
export const CURRENCIES = {
  dnd: { id: 'dnd', label: 'Moedas de D&D (pc · pp · po · pl)', unit: 'po', per: 100, coins: ['pl', 'po', 'pp', 'pc'], medieval: true },
  t20: { id: 't20', label: 'Tibares de Tormenta20 (T$)', unit: 'T$', per: 100, coins: ['t$'], medieval: true },
  brl: { id: 'brl', label: 'Reais (R$)', unit: 'R$', per: 1, coins: ['brl'] },
  usd: { id: 'usd', label: 'Dólares (US$)', unit: 'US$', per: USD_RATE, coins: ['usd'] },
};

/** Dinheiro como item do inventário (kind 'money', data.coin). value = pc por unidade. */
export const COINS = {
  pl: { name: 'Peças de platina', short: 'pl', icon: '🪙', value: 1000, weight: 0.009 },
  po: { name: 'Peças de ouro', short: 'po', icon: '🪙', value: 100, weight: 0.009 },
  pe: { name: 'Peças de electro', short: 'pe', icon: '🪙', value: 50, weight: 0.009 },
  pp: { name: 'Peças de prata', short: 'pp', icon: '🪙', value: 10, weight: 0.009 },
  pc: { name: 'Peças de cobre', short: 'pc', icon: '🪙', value: 1, weight: 0.009 },
  't$': { name: 'Tibares', short: 'T$', icon: '🪙', value: 100, weight: 0.009 },
  brl: { name: 'Dinheiro (R$)', short: 'R$', icon: '💵', value: 1, weight: 0.001 },
  usd: { name: 'Dólares (US$)', short: 'US$', icon: '💵', value: USD_RATE, weight: 0.001 },
};

/** Raridade pelo valor (faixas do Guia do Mestre: comum ≤ 100 po, incomum ≤ 500, raro ≤ 5.000, muito raro ≤ 50.000). */
export const RARITIES = [
  { id: 'lixo', label: 'Sem valor', color: '#7d838c', max: 0 },
  { id: 'comum', label: 'Comum', color: '#cfd6dd', max: 10000 },
  { id: 'incomum', label: 'Incomum', color: '#6fdc6f', max: 50000 },
  { id: 'raro', label: 'Raro', color: '#4fa8ff', max: 500000 },
  { id: 'muito-raro', label: 'Muito raro', color: '#c07bff', max: 5000000 },
  { id: 'lendario', label: 'Lendário', color: '#ffb43b', max: Infinity },
];
const RARITY_ALIAS = { epico: 'muito-raro', 'épico': 'muito-raro', 'muito raro': 'muito-raro', 'lendário': 'lendario', sem: 'lixo' };
export const rarityById = id => RARITIES.find(r => r.id === (RARITY_ALIAS[id] || id)) || null;

// ---------------------------------------------------------------- tabela de preços: id do item pronto → [po (D&D), R$]
const P = {
  // equipamentos / eletrônicos
  flashlight: [null, 60], 'flashlight-tactical': [null, 250], 'flashlight-old': [null, 20], headlamp: [null, 80],
  battery: [null, 6], 'battery-weak': [null, 1], nvg: [null, 15000], radio: [null, 300], phone: [null, 1500],
  key: [0.1, 15], fuse: [null, 80], rope: [1, 60], medkit: [5, 120],
  // munição (caixas) e explosivos
  'ammo-9mm': [null, 300], 'ammo-.45': [null, 450], 'ammo-5.56': [null, 300], 'ammo-7.62': [null, 350], 'ammo-12ga': [null, 250], 'ammo-.38': [null, 300], 'ammo-.22': [null, 120],
  arrows: [1, 100], bolts: [1, 100], 'mag-9mm': [null, 180], 'mag-.45': [null, 200], 'mag-5.56': [null, 150], 'mag-7.62': [null, 250],
  grenade: [null, 400], molotov: [null, 30],
  // bebidas (Livro do Jogador: caneca de cerveja 4 pc, jarro de vinho comum 2 pp, odre 2 pp)
  water: [0.2, 25], juice: [null, 8], coffee: [null, 6], beer: [0.04, 8], wine: [0.2, 25], mead: [0.05, 30],
  cachaca: [null, 5], vodka: [null, 10], whisky: [null, 20], absinthe: [0.5, 30], moonshine: [0.03, 5],
  // poções (Guia do Mestre / Livro do Jogador: cura 50 po; antitoxina 50 po; veneno básico 100 po)
  heal: [50, null], 'heal-greater': [150, null], regen: [300, null], strength: [300, null], speed: [600, null], stoneskin: [400, null],
  nightsight: [200, null], weakness: [50, null], poison: [100, null], antidote: [50, null], sober: [25, null],
  // ingredientes (Livro do Jogador: 1 kg de farinha ~4 pc, pedaço de queijo 1 pp, sal 5 pc)
  chicken: [0.02, 18], meat: [0.05, 40], fish: [0.04, 30], frog: [0.01, 0], egg: [0.01, 1], mushroom: [0.01, 5], carrot: [0.01, 1],
  potato: [0.01, 1], onion: [0.01, 1], pepper: [0.02, 2], herb: [0.05, 5], flour: [0.04, 6], honey: [0.5, 25], milk: [0.02, 6],
  cheese: [0.1, 30], salt: [0.05, 3], crystal: [50, null],
  apple: [0.01, 2], banana: [0.01, 1], orange: [0.01, 1], grape: [0.02, 6], strawberry: [0.02, 8], pear: [0.01, 3],
  'seed-apple': [0.01, 5], 'seed-orange': [0.01, 5], 'seed-flower': [0.01, 5], 'seed-corn': [0.01, 5],
  // comida (Livro do Jogador: pão 2 pc, ração de viagem 5 pp)
  bread: [0.02, 8], ration: [0.5, 25], 'cheese-wheel': [0.1, 40], chocolate: [null, 8], sandwich: [null, 15],
};

// ---------------------------------------------------------------- por nome (achados dos mapas gerados, itens antigos)
const NAME_RX = [
  [/^(?:\d+ ?)?moedas? de prata/i, [0.1, null]], [/moedas? antigas?/i, [2, 40]], [/moedas? mon\b/i, [0.01, 1]], [/moeda esquecida/i, [0.01, 1]],
  [/barra de ouro/i, [110, 600000]], [/\bjoias?\b/i, [100, 2000]], [/anel de diamante/i, [750, 12000]], [/anel de ouro/i, [25, 1500]], [/anel de prata/i, [5, 300]],
  [/rel[oó]gio de ouro/i, [null, 25000]], [/colar de p[eé]rolas/i, [100, 4000]], [/colar|amuleto|ros[aá]rio|brincos?/i, [5, 300]],
  [/diamante/i, [5000, 50000]], [/rubi/i, [5000, 30000]], [/esmeralda|safira/i, [1000, 15000]], [/p[eé]rola negra|top[aá]zio/i, [500, 5000]],
  [/ametista|p[eé]rola|granada \(gema\)/i, [100, 800]], [/[oô]nix|jaspe|quartzo rosa|calced[oô]nia/i, [50, 300]], [/quartzo|hematita|[aá]gata|turquesa/i, [10, 80]],
  [/rel[oó]gio/i, [null, 300]], [/[oó]culos escuros|[oó]culos de ra|[oó]culos t[aá]ticos/i, [null, 250]], [/[oó]culos/i, [null, 200]],
  [/celular|smartphone/i, [null, 1200]], [/r[aá]dio/i, [null, 300]], [/notebook|laptop|computador/i, [null, 4000]], [/c[aâ]mera/i, [null, 1500]],
  [/lanterna/i, [null, 60]], [/pilhas?|bateria|c[eé]lula de energia/i, [null, 6]], [/isqueiro/i, [null, 5]], [/f[oó]sforos?/i, [null, 2]],
  [/vela/i, [0.01, 3]], [/tocha/i, [0.01, 15]], [/lampi[aã]o|lanterna a [oó]leo/i, [5, 80]], [/incenso/i, [0.05, 10]],
  [/corda/i, [1, 60]], [/p[eé] de cabra/i, [2, 80]], [/martelo/i, [1, 40]], [/serrote|serra\b/i, [1, 50]], [/chave de fenda/i, [null, 20]], [/alicate/i, [null, 35]],
  [/gazua|ferramentas de ladr[aã]o/i, [25, 150]], [/kit de ferramentas|ferramentas/i, [8, 300]], [/\bp[aá]\b/i, [2, 60]], [/picareta/i, [2, 90]], [/pregos?/i, [0.01, 1]],
  [/algemas|grilh[oõ]es/i, [2, 150]], [/b[uú]ssola/i, [null, 60]], [/bin[oó]culos/i, [null, 400]], [/luneta/i, [1000, null]], [/saco de dormir/i, [1, 150]], [/barraca/i, [2, 400]],
  [/mochila/i, [2, 180]], [/bolsa|carteira/i, [1, 120]], [/lona/i, [0.5, 60]], [/cabo|chip|cartucho de dados|pendrive/i, [null, 40]], [/gelo/i, [0.01, 5]],
  [/livro|grim[oó]rio|di[aá]rio/i, [25, 60]], [/pergaminho|papel|bilhete|carta\b/i, [0.1, 5]], [/mapa/i, [1, 15]], [/jornal/i, [null, 5]],
  [/foto|fotografia|documentos?|relat[oó]rio|pasta/i, [0, 2]],
  [/terno|vestido de festa|quimono/i, [15, 600]], [/casaco|sobretudo|jaqueta|capa|manto/i, [1, 250]], [/botas?|t[eê]nis|sapato|sand[aá]lia|geta/i, [1, 200]],
  [/camisa|camiseta|t[uú]nica|vestido|cal[cç]a|saia|uniforme|roupa|yukata|obi\b|chap[eé]u|cachecol|meia|m[aá]scara/i, [0.5, 80]],
  [/armadura de placas|placas\b/i, [1500, null]], [/meia-armadura/i, [750, null]], [/cota de malha|cota de an[eé]is/i, [75, null]], [/couro batido/i, [45, null]],
  [/armadura de couro|gib[aã]o/i, [10, null]], [/escudo/i, [10, null]], [/colete (?:t[aá]tico|[aà] prova)/i, [null, 4000]],
  [/lixo|lata vazia|ossos|dentes|resto de comida|estragad|mofad|podre/i, [0, 0]],
  [/kit de primeiros socorros|bandagem|atadura/i, [5, 30]], [/analg[eé]sico|rem[eé]dio|calmante|morfina|antibi[oó]tico/i, [null, 30]], [/seringa|[aá]lcool 70/i, [null, 10]],
  [/po[cç][aã]o de cura maior/i, [150, null]], [/po[cç][aã]o de cura|unguento/i, [50, null]], [/ant[ií]doto|antitoxina/i, [50, null]], [/veneno/i, [100, null]],
  [/cerveja|chope/i, [0.04, 8]], [/vinho/i, [0.2, 25]], [/hidromel/i, [0.05, 30]], [/sak[eê]/i, [0.2, 40]], [/u[ií]sque|whisky/i, [null, 20]], [/cacha[cç]a|aguardente/i, [0.03, 5]],
  [/caf[eé]/i, [0.01, 6]], [/ch[aá]\b/i, [0.01, 5]], [/leite/i, [0.02, 6]], [/suco|refrigerante|energ[eé]tico|ramune/i, [null, 8]], [/[aá]gua/i, [0.01, 3]],
  [/banquete|leit[aã]o/i, [10, 400]], [/feijoada|churrasco|rod[ií]zio|lasanha|pizza/i, [0.5, 50]], [/ensopado|sopa|guisado/i, [0.1, 25]], [/p[aã]o/i, [0.02, 8]],
  [/queijo/i, [0.1, 30]], [/carne|frango|bife|presunto|bacon|lingui[cç]a/i, [0.05, 30]], [/peixe/i, [0.04, 30]],
];

// ---------------------------------------------------------------- padrão por tipo
const BY_KIND = {
  generic: [0.1, 10], food: [0.03, 10], drink: [0.04, 8], potion: [50, 30], ingredient: [0.02, 5], key: [0.1, 15], flashlight: [null, 60],
  battery: [null, 6], nvg: [null, 15000], ammo: [1, 200], magazine: [null, 200], weapon: [10, 3000], grenade: [null, 400], radio: [null, 300],
  phone: [null, 1200], seed: [0.01, 5], fruit: [0.01, 2], fuse: [null, 80], jerrycan: [0.5, 60], fishing_rod: [1, 150],
};
// armas do arsenal (engine/weapons.js TEMPLATES): Livro do Jogador / preço real aproximado no Brasil
const WEAPONS = {
  espada: [15, 1500], katana: [25, 3000], wakizashi: [18, 2000], tanto: [5, 600], ninjato: [20, 2200], nodachi: [40, 4500], naginata: [20, 2500], kusarigama: [8, 900], machado: [10, 400], martelo: [15, 300], adaga: [2, 150], lanca: [1, 200], montante: [50, 2500], facao: [2, 80],
  pistola: [null, 6000], revolver: [null, 4500], fuzil: [null, 25000], escopeta: [null, 7000], submetralhadora: [null, 20000], sniper: [null, 30000],
  arco: [25, 900], besta: [25, 1500], cajado: [500, null], varinha: [300, null], granada: [null, 400], molotov: [null, 30], dinamite: [null, 200],
  c4: [null, 2000], fumaca: [null, 300], bazuca: [null, 50000], lancafoguetes: [null, 120000],
};
// peixes (water/fishData.js): por raridade, por kg
const FISH_BY_RARITY = { comum: [0.05, 15], incomum: [0.2, 40], raro: [1, 150], epico: [5, 600], lendario: [25, 3000] };

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/** Referência de preço de UMA unidade: { dnd: po|null, real: R$|null, rarity?: id, src } */
export function priceRef(item) {
  const it = item || {};
  const d = it.data || {};
  if (it.kind === 'money') { const c = COINS[d.coin] || COINS.brl; return { dnd: c.value / 100, real: c.value, src: 'money' }; }
  if (d.preset && P[d.preset]) return { dnd: P[d.preset][0], real: P[d.preset][1], src: 'preset' };
  if (it.kind === 'weapon') {
    const base = String(d.weaponId || '').replace(/^tpl:/, '');
    const w = WEAPONS[base] || WEAPONS[d.weaponBase] || null;
    if (w) return { dnd: w[0], real: w[1], src: 'weapon' };
  }
  if (d.fish && FISH_BY_RARITY[d.rarity]) { const [a, b] = FISH_BY_RARITY[d.rarity]; const k = Math.max(0.2, Number(d.kg) || 1); return { dnd: a * k, real: b * k, rarity: RARITY_ALIAS[d.rarity] || d.rarity, src: 'fish' }; }
  if (Number(d.money) > 0) { const medieval = /moeda|bolsa de moedas|tibar/i.test(it.name || ''); return medieval ? { dnd: Number(d.money), real: Number(d.money) * 100, src: 'money' } : { dnd: Number(d.money) / 100, real: Number(d.money), src: 'money' }; }
  if (Number(d.value) > 0) return { dnd: Number(d.value), real: Number(d.value) * 100, src: 'legacy' };
  const n = it.name || '';
  // pelo id do item pronto inferido do nome (ex.: "Lanterna tática" → flashlight-tactical)
  const byName = PRESET_BY_NAME.get(norm(n));
  if (byName && P[byName]) return { dnd: P[byName][0], real: P[byName][1], src: 'preset' };
  for (const [rx, v] of NAME_RX) if (rx.test(n)) return { dnd: v[0], real: v[1], src: 'name' };
  const k = BY_KIND[it.kind] || BY_KIND.generic;
  return { dnd: k[0], real: k[1], src: 'kind' };
}
const PRESET_BY_NAME = new Map();
/** Nome do item pronto → id da tabela de preços (o catálogo do pacote I e itens novos). */
export function registerPresetNames(list) { for (const p of list || []) if (p?.id && p.item?.name && P[p.id]) PRESET_BY_NAME.set(norm(p.item.name), p.id); }
registerPresetNames(PRESETS);
/** Acrescenta/atualiza preços de referência (outros módulos: itens novos). */
export function setPriceRef(id, dnd, real) { P[id] = [dnd ?? null, real ?? null]; }

/** Moeda da mesa: settings.economy.currency ou, em 'auto', pelo sistema padrão. */
export function currencyFor(settings = {}, systemId = null) {
  const c = settings?.economy?.currency;
  if (c && c !== 'auto' && CURRENCIES[c]) return c;
  const sys = systemId || settings?.defaultSystem;
  if (sys === 'dnd5e') return 'dnd';
  if (sys === 'tormenta20') return 't20';
  if (sys === 'coc7') return 'usd';
  return 'brl';
}

/** Valor canônico (pc ≈ R$ 1) de UMA unidade do item na moeda `cur`. */
export function unitValue(item, cur = 'brl') {
  const d = item?.data || {};
  if (d.price != null && d.price !== '' && Number.isFinite(Number(d.price)) && Number(d.price) >= 0) return Number(d.price);
  if (item?.kind === 'money') return (COINS[d.coin] || COINS.brl).value;
  const r = priceRef(item);
  const medieval = !!CURRENCIES[cur]?.medieval;
  if (medieval) return r.dnd != null ? r.dnd * 100 : (r.real || 0);
  return r.real != null ? r.real : (r.dnd || 0) * 100;
}
/** Valor canônico da pilha inteira. */
export const stackValue = (item, cur) => unitValue(item, cur) * Math.max(1, Number(item?.qty) || 1);

/** Raridade: data.rarity (definida pelo mestre, peixes, itens mágicos) ou pela faixa de valor. */
export function rarityOf(item, cur = 'brl') {
  const d = item?.data || {};
  const fixed = d.rarity && rarityById(String(d.rarity));
  if (fixed) return fixed;
  if (item?.kind === 'money') return RARITIES[1];
  const v = unitValue(item, cur);
  if (v <= 0) return RARITIES[0];
  return RARITIES.find(r => v <= r.max) || RARITIES[RARITIES.length - 1];
}

const nf = (n, min = 0, max = 2, loc = 'pt-BR') => Number(n).toLocaleString(loc, { minimumFractionDigits: min, maximumFractionDigits: max });
/** "15 po", "7 po 5 pp", "4 pc", "R$ 35,90", "US$ 12.50", "T$ 15". amount = canônico (pc ≈ R$ 1). */
export function formatValue(amount, cur = 'brl', { short = false } = {}) {
  const v = Math.max(0, Number(amount) || 0);
  if (cur === 'dnd') {
    let pc = Math.round(v);
    if (pc <= 0) return v > 0 ? '< 1 pc' : '0 pc';
    const po = Math.floor(pc / 100); pc -= po * 100;
    const pp = Math.floor(pc / 10); pc -= pp * 10;
    const parts = [];
    if (po) parts.push(`${nf(po, 0, 0)} po`);
    if (pp && !(short && po >= 100)) parts.push(`${pp} pp`);
    if (pc && !(short && po >= 10)) parts.push(`${pc} pc`);
    return parts.join(' ') || '0 pc';
  }
  const c = CURRENCIES[cur] || CURRENCIES.brl;
  const n = v / c.per;
  if (cur === 't20') return `T$ ${nf(n, 0, n < 10 ? 2 : 0)}`;
  if (cur === 'usd') return `US$ ${nf(n, n < 100 ? 2 : 0, n < 100 ? 2 : 0, 'en-US')}`;
  return `R$ ${nf(n, n < 1000 ? 2 : 0, n < 1000 ? 2 : 0)}`;
}
/** Converte o texto digitado pelo mestre ("15 po", "2 pp 5 pc", "R$ 35,90", "T$ 3", "12") → canônico. */
export function parseValue(text, cur = 'brl') {
  const s = String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;
  const num = x => Number(String(x).replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  let total = 0, hit = false;
  for (const m of s.matchAll(/(\d[\d.,]*)\s*(pl|po|pe|pp|pc)\b/g)) { total += num(m[1]) * COINS[m[2]].value; hit = true; }
  if (hit) return Math.round(total * 100) / 100;
  const m = /(r\$|us\$|\$|t\$)?\s*(\d[\d.,]*)/.exec(s);
  if (!m) return null;
  const n = num(m[2]);
  if (!Number.isFinite(n)) return null;
  const unit = m[1] === 'r$' ? 'brl' : m[1] === 'us$' || m[1] === '$' ? 'usd' : m[1] === 't$' ? 't20' : cur;
  return Math.round(n * (CURRENCIES[unit] || CURRENCIES.brl).per * 100) / 100;
}

// ---------------------------------------------------------------- dinheiro em itens (NPCs, jogadores sem moeda na ficha)
export const isMoney = it => it?.kind === 'money' && !!COINS[it.data?.coin];
/** Item de dinheiro (pilha) de uma moeda. */
export function coinItem(coin, qty) {
  const c = COINS[coin] || COINS.brl;
  return { kind: 'money', name: c.name, icon: c.icon, qty: Math.max(1, Math.round(qty)), weight: c.weight, data: { coin } };
}
/** Soma canônica do dinheiro numa lista de itens. */
export const moneyTotal = items => (items || []).reduce((s, it) => s + (isMoney(it) ? COINS[it.data.coin].value * (Number(it.qty) || 1) : 0), 0);
/** Pilhas de moedas (maiores primeiro) para um valor canônico na moeda da mesa. D&D sem pl/pe (como nos livros). */
export function coinsFor(amount, cur = 'brl') {
  let left = Math.max(0, Math.round(Number(amount) || 0));
  const list = cur === 'dnd' ? ['po', 'pp', 'pc'] : CURRENCIES[cur]?.coins || ['brl'];
  const out = [];
  for (const k of list) {
    const v = COINS[k].value;
    const n = Math.floor(left / v + 1e-9);
    if (n > 0) { out.push(coinItem(k, n)); left -= n * v; }
  }
  return { items: out, rest: left };
}

/**
 * Carteira de NPC/jogador por itens: tira `price` (canônico) das pilhas de dinheiro de `items` e devolve a nova
 * lista (o troco volta em moedas da mesa). Retorna null se não houver dinheiro suficiente.
 */
export function payFromItems(items, price, cur = 'brl') {
  const total = moneyTotal(items);
  const p = Math.round(Number(price) || 0);
  if (total + 1e-6 < p) return null;
  const keep = (items || []).filter(it => !isMoney(it));
  const { items: coins } = coinsFor(total - p, cur);
  return [...keep, ...coins];
}

/** Valor de venda para um NPC (D&D: metade do preço; o mestre muda em settings.economy.sellRate). */
export const sellRateOf = settings => Math.max(0.05, Math.min(2, Number(settings?.economy?.sellRate) || 0.5));
export function sellPrice(item, cur, settings, qty = 1) {
  const unit = unitValue(item, cur) * sellRateOf(settings);
  const per = CURRENCIES[cur]?.per || 1;
  // arredonda para a menor moeda da mesa (D&D: 1 pc · T$: 1 · R$: 1 · US$: 1)
  const step = cur === 'dnd' ? 1 : per;
  const total = unit * Math.max(1, qty);
  if (total <= 0) return 0;
  return Math.max(step, Math.floor(total / step) * step);
}

/** Dinheiro inicial de um NPC (canônico) pelo papel: vendedor tem caixa; animais não carregam nada. */
export function npcPurse(token, cur = 'brl', rnd = Math.random) {
  const name = `${token?.name || ''} ${token?.npc?.role || ''}`;
  if (/lobo|urso|cavalo|c[aã]o\b|cachorro|gato|animal|fera|besta\b|zumbi|esqueleto|criatura|monstro|aranha|rato|serpente|cobra|drag[aã]o|lim[oa]|slime|wolf|bear|horse|dog|cat\b/i.test(name)) return 0;
  const med = !!CURRENCIES[cur]?.medieval;
  const r = (a, b) => a + rnd() * (b - a);
  if (token?.shop || /vendedor|comerciante|lojista|caixa|barman|taverneiro|joalheiro|armeiro|merchant|vendor|clerk/i.test(name)) return Math.round(med ? r(2000, 8000) : r(300, 1500));
  if (token?.disposition === 'hostile') return Math.round(med ? r(50, 1500) : r(20, 300));
  return Math.round(med ? r(5, 500) : r(10, 150));
}
