// V5 (pacote N, item 25) — quanto cada comida/bebida sacia (fome, sede), ocupa do estômago e se é quente/gelada.
// Padrões por tipo/nome; o mestre muda no item (item.data.nutri = { hunger, thirst, stomach, fatigue, temp }) ou no
// prato do mapa (prop.food.nutri). Módulo puro (cliente e servidor).
//   hunger / thirst / fatigue: quanto DIMINUI a barra (negativo aumenta — destilado dá sede)
//   stomach: quanto OCUPA do estômago (0..100) · temp: 'hot' | 'cold' | '' (estados como resfriado/frio/calor)
//   tres / tmin (V5, pacote O): resistência térmica (°C) e duração (min reais) — needs/thermal.js
//   bladder / bowel (V5, pacote Q1): quanto ENCHE a bexiga / o intestino (0..100) — padrão pelo que sacia (fillOf)
import { thermalBuff, withThermal, thermalText } from './thermal.js';

const RX = {
  water: /\b[aá]gua\b|\bwater\b|cantil|canteen/i,
  coffee: /caf[eé]\b|coffee|espresso|expresso|cappuccino|capuccino/i,
  tea: /\bch[aá]\b|\btea\b|mate\b|chimarr[aã]o|infus/i,
  cocoa: /chocolate quente|hot chocolate|\bcocoa|achocolatado/i,
  milk: /\bleite\b|\bmilk\b/i,
  juice: /\bsuco\b|juice|limonada|lemonade|vitamina\b/i,
  soda: /refri|refrigerante|\bsoda\b|\bcola\b|guaran[aá]|t[oô]nica/i,
  energy: /energ[eé]tico|energy ?drink/i,
  spirit: /vodka|u[ií]sque|whisk|cacha[cç]a|\bpinga\b|\brum\b|tequila|\bgin\b|conhaque|brandy|absinto|aguardente|licor|soju|baijiu|saqu?[eê]\b|\bsak[eê]\b/i,
  beer: /cerveja|\bbeer\b|\bale\b|chope?p?\b|hidromel|\bmead\b|vinho|\bwine\b|sidra|cider|champanhe|champagne/i,
  soup: /\bsopa\b|soup|caldo|broth|ensopado|stew|cozido|guisado|missoshiru|ramen|l[aá]men|mingau|porridge|canja/i,
  feast: /banquete|feast|leit[aã]o|\bperu\b|turkey|pernil inteiro|javali assado/i,
  meal: /refei[cç][aã]o|\bmeal\b|\bprato\b|\bdish\b|assado|roast|feijoada|lasanha|lasagna|macarr[aã]o|pasta|risoto|arroz|\brice\b|sandu[ií]che|sandwich|hamb[uú]rguer|burger|pizza|bife|steak|fil[eé]|empad|torta salgada|curry|sushi|tempura|yakisoba|taco|burrito|omelete|omelette|strogonoff|frango|chicken|peixe|\bfish\b|carne|\bmeat\b|lingui[cç]a|sausage|bacon|presunto|\bham\b/i,
  bread: /\bp[aã]o\b|bread|biscoit|bolacha|cracker|torrada|toast|bolinho|pastel|coxinha|salgad|snack|lanche|ra[cç][aã]o|ration|barra de cereal|granola|queijo|cheese|ovo|\begg/i,
  icecream: /sorvete|ice ?cream|picol[eé]|gelato|milkshake|raspadinha|granizado|a[cç]a[ií]\b|frozen/i,
  sweet: /\bdoce\b|candy|chocolate|\bbala\b|pirulito|brigadeiro|\bmel\b|honey|caramelo|marshmallow|geleia|\bjam\b|a[cç][uú]car|sugar|dango|mochi|wagashi/i,
  cake: /\bbolo\b|\bcake\b|torta|\bpie\b|pudim|mousse|cupcake|donut|rosquinha|waffle|panqueca|pancake|churros|cookie|brownie/i,
  fruit: /ma[cç][aã]|banana|laranja|\buva\b|p[eê]ra\b|morango|lim[aã]o|fruta|fruit|apple|cereja|p[eê]ssego|manga\b|coco\b|melancia|mel[aã]o|abacaxi|kiwi|ameixa|figo|goiaba|caju|pitanga|jabuticaba|amora|berry|grape|orange|pear|peach|plum|cherry/i,
  hot: /quente|\bhot\b|caf[eé]\b|coffee|\bch[aá]\b|\btea\b|chocolate quente|cocoa|\bsopa\b|soup|caldo|broth|ensopado|stew|cozido|mingau|porridge|ramen|l[aá]men|canja|missoshiru|quent[aã]o|vinho quente|mulled|grog|sak[eê] quente/i,
  cold: /gelad|sorvete|ice ?cream|picol[eé]|\bgelo\b|\bice\b|frozen|refri|refrigerante|\bsoda\b|milkshake|raspadinha|granizado|smoothie|frapp|a[cç]a[ií]\b|chope?p?\b/i,
};

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
/** Sem acentos: o \b das expressões só entende letras ASCII ("café", "chá", "água"). */
const fold = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const N = (hunger, thirst, stomach, extra = {}) => ({ hunger, thirst, stomach, fatigue: 0, temp: '', ...extra });

/** Temperatura pelo texto (nome, tipo, etiquetas): 'hot' | 'cold' | ''. */
export function tempOf(text) {
  const t = fold(text);
  if (RX.cold.test(t)) return 'cold';
  if (RX.hot.test(t)) return 'hot';
  return '';
}

/** Padrão por texto/tipo. kind: 'food' | 'drink' | 'fruit' | 'potion' | 'ingredient' | 'water' | ... */
export function defaultNutrition(kind, text, { alcohol = 0, raw = false } = {}) {
  const t = fold(text);
  let n;
  if (kind === 'water' || (kind === 'drink' && RX.water.test(t) && !RX.juice.test(t))) n = N(0, 30, 10);
  else if (kind === 'potion') n = N(0, 4, 4);
  else if (kind === 'drink' || (kind !== 'food' && kind !== 'fruit' && kind !== 'ingredient' && (RX.coffee.test(t) || RX.tea.test(t) || RX.juice.test(t) || RX.soda.test(t)))) {
    if (alcohol >= 0.25 || RX.spirit.test(t)) n = N(0, -4, 4);
    else if (alcohol > 0 || RX.beer.test(t)) n = N(2, 12, 14);
    else if (RX.energy.test(t)) n = N(0, 12, 10, { fatigue: 18 });
    else if (RX.coffee.test(t)) n = N(0, 12, 8, { fatigue: 12 });
    else if (RX.cocoa.test(t)) n = N(6, 10, 12);
    else if (RX.tea.test(t)) n = N(0, 15, 8, { fatigue: 4 });
    else if (RX.milk.test(t)) n = N(8, 18, 14);
    else if (RX.juice.test(t)) n = N(4, 24, 14);
    else if (RX.soda.test(t)) n = N(0, 18, 14, { fatigue: 3 });
    else if (RX.soup.test(t)) n = N(15, 15, 20);
    else n = N(0, 22, 12);
  } else if (kind === 'ingredient' && raw) n = N(6, 0, 8);
  else if (RX.feast.test(t)) n = N(55, 0, 55);
  else if (RX.soup.test(t)) n = N(28, 10, 30);
  else if (RX.icecream.test(t)) n = N(6, 4, 8);
  else if (kind === 'fruit' || RX.fruit.test(t)) n = N(10, 5, 8);
  else if (RX.cake.test(t)) n = N(14, -1, 12);
  else if (RX.sweet.test(t)) n = N(5, -1, 4);
  else if (RX.meal.test(t)) n = N(35, 0, 30);
  else if (RX.bread.test(t)) n = N(15, -2, 12);
  else if (kind === 'ingredient') n = N(6, 0, 8);
  else n = N(18, 0, 15);
  n.temp = tempOf(t);
  Object.assign(n, thermalBuff(n.temp, t)); // V5 (O): resistência natural de quentes/gelados
  Object.assign(n, fillOf(n)); // V5 (Q1): quanto enche a bexiga/intestino
  return n;
}

/** V5 (pacote Q1, item 70): quanto a comida/bebida enche a bexiga (bebidas) e o intestino (comidas), pelo que sacia. */
export function fillOf(n) {
  if (!n) return { bladder: 0, bowel: 0 };
  const thirst = Math.max(0, num(n.thirst, 0)), hunger = Math.max(0, num(n.hunger, 0)), st = Math.max(0, num(n.stomach, 0));
  const spirit = num(n.thirst, 0) <= -3 && hunger < 3 ? 6 : 0; // destilado também dá vontade
  return { bladder: Math.round(Math.min(60, thirst * 0.9 + spirit + (hunger < 3 ? st * 0.2 : 0))), bowel: Math.round(Math.min(60, hunger * 0.75 + (thirst < 3 ? st * 0.15 : 0))) };
}

/** Mescla o que o mestre definiu ({ hunger, thirst, stomach, fatigue, temp }) sobre o padrão. */
export function withOverride(base, over) {
  if (!over || typeof over !== 'object') return base;
  const o = { ...base };
  for (const k of ['hunger', 'thirst', 'stomach', 'fatigue']) if (over[k] != null && over[k] !== '' && Number.isFinite(Number(over[k]))) o[k] = Math.max(-100, Math.min(100, Number(over[k])));
  // V5 (Q1): bexiga/intestino seguem o novo "sacia" do mestre, a menos que ele defina os próprios
  if (['hunger', 'thirst', 'stomach'].some(k => over[k] != null && over[k] !== '')) Object.assign(o, fillOf(o));
  for (const k of ['bladder', 'bowel']) if (over[k] != null && over[k] !== '' && Number.isFinite(Number(over[k]))) o[k] = Math.max(0, Math.min(100, Number(over[k])));
  if (over.temp != null) {
    const was = o.temp;
    o.temp = over.temp === 'hot' || over.temp === 'cold' ? over.temp : '';
    if (o.temp !== was) Object.assign(o, thermalBuff(o.temp, '')); // mestre trocou quente/gelado: resistência padrão do novo tipo
  }
  return o;
}

const textOfItem = it => `${it?.name || ''} ${it?.kind || ''} ${(Array.isArray(it?.data?.tags) ? it.data.tags.join(' ') : '')} ${it?.data?.prop?.primitive || ''}`;

/** Item do inventário (comida, bebida, fruta, poção, ingrediente). */
export function itemNutrition(it) {
  if (!it) return null;
  const kind = it.kind === 'fruit' ? 'fruit' : it.kind === 'drink' ? 'drink' : it.kind === 'potion' ? 'potion' : it.kind === 'ingredient' ? 'ingredient' : it.data?.consumable?.kind === 'drink' ? 'drink' : 'food';
  const base = defaultNutrition(kind, textOfItem(it), { alcohol: num(it.data?.alcohol, 0), raw: !!it.data?.raw });
  return withThermal(withOverride(base, it.data?.nutri), it.data?.thermal);
}

/** Prato/objeto do mapa (prop com `food` ou comida pelo nome) — POR PORÇÃO. */
export function propNutrition(p, meta = null) {
  if (!p) return null;
  const txt = `${p.name || ''} ${p.primitive || ''} ${meta?.label || ''}`;
  const drink = !!(p.food?.drink ?? meta?.drink) || p.consumable?.kind === 'drink';
  const base = defaultNutrition(drink ? 'drink' : 'food', txt, { alcohol: p.food?.alcohol || meta?.alcohol ? 0.12 : 0 });
  return withOverride(base, p.food?.nutri || p.nutri);
}

/** O que está na mão (actions.pickUp): item do inventário, objeto do mapa ou consumível pelo nome — o objeto INTEIRO. */
export function heldNutrition(held) {
  if (!held) return null;
  if (held.item) return itemNutrition(held.item);
  const ent = held.entity || null;
  if (ent?.food) {
    const per = propNutrition(ent);
    const k = Math.max(1, Math.min(12, num(ent.food.portions, 1)));
    return { ...per, hunger: per.hunger * k, thirst: per.thirst * k, stomach: per.stomach * k, fatigue: per.fatigue * k, bladder: (per.bladder || 0) * k, bowel: (per.bowel || 0) * k };
  }
  const c = held.consumable || {};
  const kind = c.kind === 'drink' ? 'drink' : 'food';
  const base = defaultNutrition(kind, `${held.name || ''} ${ent?.primitive || ''} ${ent?.name || ''}`);
  // comida grande (5 mordidas: frango assado, bolo, pizza…) sacia mais
  if (kind === 'food' && (c.bites || 2) >= 5 && base.stomach < 30) { base.hunger = Math.max(base.hunger, 40); base.stomach = Math.max(base.stomach, 35); Object.assign(base, fillOf(base)); }
  return withOverride(base, ent?.nutri);
}

/** Item da ficha (actions.useItem): { name, consumable, vttData|data, prop }. */
export function sheetItemNutrition(item) {
  if (!item) return null;
  const data = item.vttData || item.data || {};
  if (data.nutri) return itemNutrition({ kind: item.consumable?.kind === 'drink' ? 'drink' : 'food', name: item.name, data });
  const drink = item.consumable?.kind === 'drink' || /beb|drink|suco|juice|[aá]gua|water|refri|soda|ch[aá]\b|caf[eé]|leite|cerveja|vinho/i.test(item.name || '');
  return defaultNutrition(drink ? 'drink' : 'food', `${item.name || ''} ${item.prop?.primitive || ''}`, { alcohol: num(data.alcohol, 0) });
}

/** Multiplica (fração do item comida numa mordida). */
export function scaleNutrition(n, k) {
  if (!n) return null;
  return { hunger: n.hunger * k, thirst: n.thirst * k, stomach: n.stomach * k, fatigue: (n.fatigue || 0) * k, temp: n.temp, tres: n.tres || 0, tmin: (n.tmin || 0) * k, tk: (n.tk ?? 1) * k, bladder: (n.bladder || 0) * k, bowel: (n.bowel || 0) * k };
}

/** Texto curto: "🍖 −35 · 💧 −0 · 🫃 30%". */
export function nutritionText(n) {
  if (!n) return '';
  const p = [];
  if (n.hunger) p.push(`🍖 ${n.hunger > 0 ? '−' : '+'}${Math.abs(Math.round(n.hunger))}`);
  if (n.thirst) p.push(`💧 ${n.thirst > 0 ? '−' : '+'}${Math.abs(Math.round(n.thirst))}`);
  if (n.fatigue) p.push(`😴 ${n.fatigue > 0 ? '−' : '+'}${Math.abs(Math.round(n.fatigue))}`);
  p.push(`🫃 ${Math.round(n.stomach)}%`);
  if (n.bladder > 0) p.push(`💦 +${Math.round(n.bladder)}`); // V5 (Q1): bexiga
  if (n.bowel > 0) p.push(`💩 +${Math.round(n.bowel)}`);
  if (n.temp === 'hot') p.push('🔥 quente'); else if (n.temp === 'cold') p.push('🧊 gelado');
  const th = thermalText(n);
  if (th) p.push(th);
  return p.join(' · ');
}
