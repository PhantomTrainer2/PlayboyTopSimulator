// V8 (2.4a/2.4b) — que modelo 3D pequeno representa um item do inventário (dentro de baús, caixões, sarcófagos e no chão).
// Itens que já têm forma própria (data.prop, data.model, arma do arsenal, objeto do catálogo com o mesmo nome) usam a
// forma deles (books/examine.js); aqui ficam os de tesouro/ossos/armas etc., que são objetos pequenos "de item"
// (pack:item-* em engine/assetPack2.js, ocultos da biblioteca). Dados puros: nada de DOM.

const RULES = [
  // [regex do nome, primitiva, params]
  [/barra(s)? de ouro|lingote/i, 'pack:item-gold-bar'],
  [/\bcr[aâ]nio|caveira|skull/i, 'pack:item-skull'],
  [/\bosso|ossos|f[eê]mur|costela|esqueleto/i, 'pack:item-bone'],
  [/coroa|tiara|diadema/i, 'pack:item-crown'],
  [/c[aá]lice|ta[cç]a|goblet/i, 'pack:item-chalice'],
  [/\banel\b|an[eé]is|alian[cç]a/i, 'pack:item-ring'],
  [/colar|amuleto|rosário|rosario|medalh|rel[ií]quia|artefato|talism|pingente|ídolo|idolo|estatueta/i, 'pack:item-amulet'],
  [/rubi/i, 'pack:item-gem', { color: '#d62839' }],
  [/esmeralda/i, 'pack:item-gem', { color: '#1fa05a' }],
  [/safira/i, 'pack:item-gem', { color: '#2b6cdf' }],
  [/ametista/i, 'pack:item-gem', { color: '#8a4bd1' }],
  [/jóia|joia|j[oó]ias|gema|diamante|p[eé]rola|cristal/i, 'pack:item-gem', { color: '#bfe8ff' }],
  [/livro|grim[oó]rio|di[aá]rio|tomo/i, 'pack:item-book'],
  [/pergaminho|carta\b|bilhete|mapa\b|nota\b|mortalha/i, 'pack:item-scroll'],
  [/t[aá]buas? de madeira|tábua/i, 'pack:item-planks'],
  [/po[cç][aã]o|elixir|frasco|ant[ií]doto|ve(neno)/i, 'pack:item-potion', { color: '#7a3fd0' }],
  [/prata/i, 'pack:item-coins', { color: '#c8ccd2' }],
  [/cobre/i, 'pack:item-coins', { color: '#b87333' }],
  [/moeda|ouro\b|pe[cç]as? de|gold|coin|ducado|tibar|mon\b/i, 'pack:item-coins', { color: '#e0b040' }],
  [/d[oó]lar|dinheiro|r\$|cédula|maço de dinheiro|maco de dinheiro/i, 'pack:item-cash'],
];

const MELEE = /espada|adaga|faca|machado|lan[cç]a|katana|martelo|foice|facão|facao|montante|punhal|cimitarra|sabre|clava|tant[oō]|wakizashi/i;

/** Primitiva de "item" para o inventário: { primitive, params } ou null. `W` = módulo engine/weapons.js (opcional, p/ armas do arsenal). */
export function hintFor(app, it, W = null) {
  if (!it) return null;
  if (it.kind === 'weapon') {
    let melee = MELEE.test(it.name || '');
    try { const def = W?.resolveWeapon?.(app, it.data?.weaponId); if (def) melee = def.kind === 'melee'; } catch { /* sem arsenal */ }
    return melee ? { primitive: 'pack:item-blade', params: {} } : { primitive: 'pack:item-gun', params: {} };
  }
  if (it.kind === 'money') return { primitive: it.data?.coin === 'brl' || it.data?.coin === 'usd' ? 'pack:item-cash' : 'pack:item-coins', params: it.data?.coin === 'pp' ? { color: '#c8ccd2' } : it.data?.coin === 'pc' ? { color: '#b87333' } : { color: '#e0b040' } };
  if (it.kind === 'book') return { primitive: 'pack:item-book', params: {} };
  if (it.kind === 'note') return { primitive: 'pack:item-scroll', params: {} };
  const n = it.name || '';
  for (const [rx, primitive, params] of RULES) if (rx.test(n)) return { primitive, params: params || {} };
  return null;
}

/** Cópia do item com o modelo sugerido em data.prop (só quando ele ainda não tem forma própria). */
export function withHint(app, it, W = null) {
  if (!it || it.data?.prop || it.data?.model) return it;
  const h = hintFor(app, it, W);
  return h ? { ...it, data: { ...(it.data || {}), prop: { primitive: h.primitive, params: h.params } } } : it;
}
