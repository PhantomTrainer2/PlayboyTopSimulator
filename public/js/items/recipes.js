// Receitas (pacote I) — como em Breath of the Wild: o resultado depende dos ingredientes usados (nome ou
// categoria), da combinação e da qualidade. Puro: usado pelo servidor (que decide) e pelo cliente (prévia).
//   Recipe = { id, name, icon, priority?, exact?, ingredients: [{ match?: 'frango', tag?: 'carne', qty }], result: Item, desc? }
import { tagsOf, norm } from '../inventory/model.js';

const R = (id, name, icon, ingredients, result, extra = {}) => ({ id, name, icon, ingredients, result: { kind: 'food', name, icon, qty: 1, ...result }, priority: 0, ...extra });

export const DEFAULT_RECIPES = [
  // o pior primeiro: qualquer coisa nojenta estraga o prato
  R('gororoba-podre', 'Gororoba podre', '🤢', [{ tag: 'nojento', qty: 1 }], { desc: 'Cheira mal. Muito mal.', data: { heal: 0, effect: { type: 'poison', amount: 1, every: 5, duration: 15, label: 'Enjoado', icon: '🤢', color: '#8fbf3f', condition: 'enjoado' } } }, { priority: 50, desc: 'Coloque algo nojento (sapo, rato…) em qualquer receita.' }),
  R('espetinho-maca', 'Espetinho de maçã', '🍢', [{ match: 'frango', qty: 1 }, { match: 'maçã', qty: 1 }], { data: { heal: '2d4+2' } }, { priority: 5 }),
  R('frango-assado', 'Frango assado', '🍗', [{ match: 'frango', qty: 1 }], { data: { heal: '2d4' } }),
  R('carne-assada', 'Carne assada', '🍖', [{ tag: 'carne', qty: 1 }], { data: { heal: '2d4' } }),
  R('espetinho-misto', 'Espetinho misto', '🍢', [{ tag: 'carne', qty: 1 }, { tag: 'vegetal', qty: 1 }], { data: { heal: '2d6' } }, { priority: 2 }),
  R('ensopado', 'Ensopado de carne', '🍲', [{ tag: 'carne', qty: 1 }, { tag: 'vegetal', qty: 2 }], { data: { heal: '3d6', effect: { type: 'buff', duration: 300, label: 'Aquecido', icon: '🔥', color: '#ff8c42' } } }, { priority: 3 }),
  R('ensopado-picante', 'Ensopado picante', '🌶️', [{ tag: 'carne', qty: 1 }, { match: 'pimenta', qty: 1 }], { data: { heal: '2d6', effect: { type: 'buff', duration: 400, label: 'Resistente ao frio', icon: '🌶️', color: '#ff3d3d' } } }, { priority: 4 }),
  R('peixe-grelhado', 'Peixe grelhado', '🐟', [{ tag: 'peixe', qty: 1 }], { data: { heal: '2d4+1' } }),
  R('peixe-ervas', 'Peixe com ervas', '🍱', [{ tag: 'peixe', qty: 1 }, { tag: 'erva', qty: 1 }], { data: { heal: '2d6+2' } }, { priority: 3 }),
  R('sopa-cogumelo', 'Sopa de cogumelos', '🥣', [{ tag: 'cogumelo', qty: 2 }], { data: { heal: '2d4', effect: { type: 'regen', amount: 1, every: 10, duration: 60, label: 'Nutrido', icon: '🍄', color: '#c9a66b' } } }),
  R('omelete', 'Omelete', '🍳', [{ tag: 'ovo', qty: 2 }], { data: { heal: '2d4' } }),
  R('pao', 'Pão caseiro', '🍞', [{ tag: 'grao', qty: 1 }, { match: 'leite', qty: 1 }], { data: { heal: '1d6+1' } }),
  R('torta-fruta', 'Torta de frutas', '🥧', [{ tag: 'fruta', qty: 2 }, { tag: 'grao', qty: 1 }], { data: { heal: '3d4' } }, { priority: 3 }),
  R('salada-fruta', 'Salada de frutas', '🥗', [{ tag: 'fruta', qty: 3 }], { data: { heal: '2d4' } }, { priority: 1 }),
  R('fruta-mel', 'Frutas com mel', '🍯', [{ tag: 'fruta', qty: 1 }, { match: 'mel', qty: 1 }], { data: { heal: '1d6+2' } }, { priority: 2 }),
  R('fruta-assada', 'Fruta assada', '🍎', [{ tag: 'fruta', qty: 1 }], { data: { heal: '1d4+1' } }),
  R('legumes', 'Legumes refogados', '🥘', [{ tag: 'vegetal', qty: 1 }], { data: { heal: '1d6' } }),
  R('cha-ervas', 'Chá de ervas', '🍵', [{ tag: 'erva', qty: 1 }], { kind: 'drink', data: { alcohol: 0, volume: 200, effect: { type: 'cure', label: 'Chá calmante', color: '#9be564' } } }),
  R('elixir', 'Elixir caseiro', '🧪', [{ tag: 'magico', qty: 1 }, { tag: 'erva', qty: 1 }], { kind: 'potion', data: { effect: { type: 'heal', amount: '3d4+3', label: 'Elixir', color: '#c77dff' } } }, { priority: 6 }),
];

/** V8 (2.4e): tipos que nunca vão à panela sem explodir (além da etiqueta nao_comestivel). */
export const INEDIBLE_KINDS = new Set(['weapon', 'ammo', 'magazine', 'battery', 'grenade', 'phone', 'radio', 'flashlight', 'nvg', 'key', 'fuse', 'jerrycan', 'fishing_rod', 'money', 'book', 'note']);
/** V8 (2.4e): o item NÃO é comestível? (tipo de metal/eletrônico/arma, etiqueta nao_comestivel ou "ferro/pedra/osso…" no nome) */
export const inedible = it => !!it && (INEDIBLE_KINDS.has(it.kind) || tagsOf(it).includes('nao_comestivel'));

/** Expande os ingredientes [{ item, qty }] em unidades com nome/tags/qualidade. */
function units(list) {
  const out = [];
  for (const { item, qty } of list) {
    const n = Math.max(1, Math.min(10, Math.round(qty || 1)));
    const tags = tagsOf(item);
    for (let i = 0; i < n; i++) out.push({ name: norm(item.name), tags, quality: Number(item.data?.quality) || 3, item });
  }
  return out;
}

function tryRecipe(r, us) {
  const used = new Array(us.length).fill(false);
  // primeiro os pedidos por nome (mais específicos), depois por categoria
  const reqs = (r.ingredients || []).slice().sort((a, b) => (a.match ? 0 : 1) - (b.match ? 0 : 1));
  let named = 0, tagged = 0;
  for (const q of reqs) {
    const need = Math.max(1, Math.round(q.qty || 1));
    for (let k = 0; k < need; k++) {
      const m = q.match ? norm(q.match) : null, t = q.tag ? norm(q.tag) : null;
      const i = us.findIndex((u, j) => !used[j] && (m ? u.name.includes(m) : true) && (t ? u.tags.includes(t) : true));
      if (i < 0) return null;
      used[i] = true;
      if (m) named++; else tagged++;
    }
  }
  const extras = used.filter(x => !x).length;
  if (r.exact && extras) return null;
  return { score: (r.priority || 0) * 100 + named * 3 + tagged * 2 - extras * 1.5, used, extras };
}

/**
 * Decide o prato. ingredients = [{ item, qty }]. Retorna { recipe, result, quality, failed, reason }.
 * Sem receita: algo não comestível → "Gororoba duvidosa"; senão um prato simples do ingrediente principal.
 */
export function cook(recipes, ingredients, opts = {}) {
  const us = units(ingredients);
  if (!us.length) return null;
  // V8 (2.4e): algo não comestível na panela (arma, munição, bateria, granada, telefone, metal…) = explosão na estação,
  // antes de qualquer receita ("carne + pistola" não vira carne assada). Com boom desligado cai na gororoba de sempre.
  if (opts.boom !== false) {
    const bad = us.filter(u => inedible(u.item));
    if (bad.length) return { recipe: null, failed: true, boom: true, quality: 1, bad: [...new Set(bad.map(u => u.item.name))], result: { kind: 'food', name: 'Explosão na cozinha', icon: '💥', qty: 1, desc: 'Isso não era comida.', data: { heal: 0, quality: 1 } } };
  }
  let best = null;
  for (const r of recipes || []) {
    const m = tryRecipe(r, us);
    if (m && (!best || m.score > best.m.score)) best = { r, m };
  }
  const avgQ = us.reduce((s, u) => s + u.quality, 0) / us.length;
  let quality = Math.max(1, Math.min(5, Math.round(avgQ + (us.length >= 3 ? 0.5 : 0) - (best?.m.extras ? 0.5 : 0))));
  if (best) {
    const result = JSON.parse(JSON.stringify(best.r.result));
    result.data ||= {};
    const bad = best.r.priority >= 50;
    result.data.quality = bad ? 1 : quality;
    if (!bad) result.data.heal = scaleHeal(result.data.heal, quality);
    result.desc ||= best.r.desc || `Feito com ${ingredients.map(x => x.item.name).join(', ')}.`;
    return { recipe: best.r, result, quality: result.data.quality, failed: bad };
  }
  if (us.some(u => inedible(u.item))) {
    return { recipe: null, failed: true, quality: 1, result: { kind: 'food', name: 'Gororoba duvidosa', icon: '🫕', qty: 1, desc: 'Ninguém sabe o que é isso. Talvez não devesse ter colocado aquilo na panela.', data: { heal: 1, quality: 1 } } };
  }
  const main = us[0].item;
  return { recipe: null, failed: false, quality, result: { kind: 'food', name: `Refogado de ${String(main.name).replace(/\s+cru[a]?$/i, '').toLowerCase()}`, icon: '🥘', qty: 1, desc: 'Um prato simples, improvisado.', data: { heal: scaleHeal('1d4', quality), quality } } };
}

/** Qualidade 1..5 muda a cura: 1 → metade, 3 → normal, 5 → +2 dados de bônus fixo. */
function scaleHeal(heal, q) {
  if (heal == null || heal === 0) return heal;
  const bonus = q - 3;
  if (typeof heal === 'number') return Math.max(1, Math.round(heal * (1 + bonus * 0.25)));
  if (!bonus) return heal;
  return bonus > 0 ? `${heal}+${bonus * 2}` : `${heal}${bonus * 2}`;
}

export const stars = q => { const n = Math.max(1, Math.min(5, Math.round(q || 1))); return '★'.repeat(n) + ` (${n}/5)`; };

/** V9: false só para fogo apagado ou destruído (fogão sem `state` continua valendo). */
export const isLit = e => !((e?.interact?.type === 'fire' && e.interact.state === 'off') || e?.interact?.state === 'destroyed' || (e?.kind === 'emitter' && e.off === true));
export const UNLIT_MSG = 'A fogueira está apagada. Acenda primeiro.';
/** Estações de cozinha: fogueira, fogão, forno, panela, caldeirão, churrasqueira… ou prop com `cook: true`. */
export const COOK_RX = /fogueira|campfire|bonfire|fire-?pit|fogo\b|fog[aã]o|stove|oven|forno|panela|\bpot\b|cauldron|caldeir|grill|churrasq|bbq|braseiro|lareira|fireplace|cozinha|kitchen|chapa\b|brasa/i;
export const isCookStation = e => !!(e && (e.cook === true || e.interact?.cook === true || (e.kind === 'prop' && COOK_RX.test(`${e.primitive || ''} ${e.name || ''}`)) || (e.kind === 'emitter' && e.effect === 'fire' && !e.off)));
