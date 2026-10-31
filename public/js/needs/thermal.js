// V5 (pacote O, item 109) — resistência térmica dos consumíveis quentes/gelados ("estilo Breath of the Wild"):
// gelado dá resistência ao CALOR, quente dá resistência ao FRIO, por alguns minutos REAIS.
// Valores naturais por tipo (sorvete > refrigerante gelado; sopa > café); o mestre muda no item
// (item.data.thermal = { res, min }) — ver needs/nutrition.js (itemNutrition) e temperature/ui.js (sliders).
// Módulo puro (cliente e servidor).
//   tres = graus (°C) de resistência · tmin = minutos reais

const fold = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const RX = {
  icecream: /sorvete|ice ?cream|picole|gelato|milkshake|raspadinha|granizado|acai\b|frozen|sundae|paleta mexicana|kakigori|sacole|geladinho/,
  colddrink: /refri|refrigerante|\bsoda\b|suco|juice|limonada|cha gelado|iced tea|agua gelada|chope?p?\b|cerveja|smoothie|frapp|tonica|energetico/,
  soup: /\bsopa\b|soup|caldo|broth|ensopado|stew|cozido|guisado|missoshiru|ramen|lamen|canja|mingau|porridge|oden|feijoada/,
  hotdrink: /chocolate quente|hot chocolate|cocoa|quentao|vinho quente|mulled|grog|sake quente|toddy|hot toddy/,
  coffee: /\bcafe\b|coffee|espresso|expresso|cappuccino|capuccino|\bcha\b|\btea\b|chimarrao|mate\b|infus/,
};

/** Resistência natural de um consumível: temp 'hot' | 'cold' | '' e o texto (nome, tipo). → { tres, tmin } */
export function thermalBuff(temp, text = '') {
  if (temp !== 'hot' && temp !== 'cold') return { tres: 0, tmin: 0 };
  const t = fold(text);
  if (temp === 'cold') {
    if (RX.icecream.test(t)) return { tres: 8, tmin: 6 };
    if (RX.colddrink.test(t)) return { tres: 5, tmin: 4 };
    return { tres: 4, tmin: 3 };
  }
  if (RX.soup.test(t)) return { tres: 9, tmin: 8 };
  if (RX.hotdrink.test(t)) return { tres: 7, tmin: 6 };
  if (RX.coffee.test(t)) return { tres: 5, tmin: 5 };
  return { tres: 4, tmin: 4 };
}

/** Sobrescrita do mestre no item: data.thermal = { res, min } (vazio = natural). */
export function withThermal(n, over) {
  if (!n || !over || typeof over !== 'object') return n;
  const o = { ...n };
  if (over.res != null && over.res !== '' && Number.isFinite(Number(over.res))) o.tres = Math.max(0, Math.min(30, Number(over.res)));
  if (over.min != null && over.min !== '' && Number.isFinite(Number(over.min))) o.tmin = Math.max(0, Math.min(240, Number(over.min)));
  return o;
}

/** Texto curto: "🛡️ resistência ao calor +8 °C · 6 min". */
export function thermalText(n) {
  if (!n || !(n.tres > 0) || !(n.tmin > 0) || (n.temp !== 'hot' && n.temp !== 'cold')) return '';
  return `🛡️ resist. ao ${n.temp === 'cold' ? 'calor' : 'frio'} +${Math.round(n.tres)} °C · ${Math.round(n.tmin * 10) / 10} min`;
}
