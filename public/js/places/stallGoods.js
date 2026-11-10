// V7 (W2c, 16) — feirinhas: tipos de barraca e a mercadoria de cada uma. Dados puros (sem three.js), para o
// cliente (desenho, janela de compra) e o servidor (server/mods/stalls.js confere o que pode ser pego) usarem a mesma
// lista. A barraca escolhe o tipo pelo nome antigo do mercador ("Frutas e verduras"…) ou pela posição (sorteio fixo).
//   STALL_KINDS[id] = { label, icon, match, goods: [{ id, name, icon, price, w, kind }] }
//   price em moedas do jogo (mesma escala de stallGoods() da cidade); kind = tipo do item no inventário (inventory/model.js).

export const STALL_STYLES = {
  medieval: 'Medieval',
  japanese: 'Japonesa (yatai)',
  modern: 'Moderna (feira de rua)',
  fantasy: 'Fantasia (mercador místico)',
};

export const STALL_KINDS = {
  fruit: { label: 'Frutas e verduras', icon: '🍎', match: /frut|verdur|hortifr/i, goods: [
    { id: 'maca', name: 'Maçãs (3)', icon: '🍎', price: 2, w: 0.45, kind: 'fruit' },
    { id: 'pera', name: 'Peras (3)', icon: '🍐', price: 2, w: 0.45, kind: 'fruit' },
    { id: 'repolho', name: 'Repolho', icon: '🥬', price: 3, w: 1.0, kind: 'ingredient' },
    { id: 'cenoura', name: 'Cenouras (um feixe)', icon: '🥕', price: 1, w: 0.4, kind: 'ingredient' },
  ] },
  bread: { label: 'Pães e queijos', icon: '🧀', match: /p[aã]es|padaria|queij/i, goods: [
    { id: 'pao', name: 'Pão rústico', icon: '🍞', price: 1, w: 0.4, kind: 'food' },
    { id: 'queijo', name: 'Queijo de cabra', icon: '🧀', price: 3, w: 0.5, kind: 'food' },
    { id: 'bolo', name: 'Bolo de mel', icon: '🍰', price: 4, w: 0.4, kind: 'food' },
    { id: 'broa', name: 'Broa de milho', icon: '🥯', price: 1, w: 0.3, kind: 'food' },
  ] },
  fish: { label: 'Peixe fresco', icon: '🐟', match: /peix/i, goods: [
    { id: 'peixe', name: 'Peixe fresco', icon: '🐟', price: 3, w: 0.8, kind: 'food' },
    { id: 'truta', name: 'Truta defumada', icon: '🐠', price: 4, w: 0.5, kind: 'food' },
    { id: 'enguia', name: 'Enguia', icon: '🐍', price: 5, w: 0.7, kind: 'food' },
    { id: 'sopa', name: 'Sopa de peixe', icon: '🍲', price: 2, w: 0.6, kind: 'food' },
  ] },
  butcher: { label: 'Açougue', icon: '🥩', match: /a[cç]ougue|carne|talho/i, goods: [
    { id: 'linguica', name: 'Linguiça (3)', icon: '🌭', price: 3, w: 0.6, kind: 'food' },
    { id: 'presunto', name: 'Presunto curado', icon: '🍖', price: 6, w: 1.2, kind: 'food' },
    { id: 'costela', name: 'Costela', icon: '🥩', price: 5, w: 1.0, kind: 'food' },
    { id: 'toucinho', name: 'Toucinho', icon: '🥓', price: 2, w: 0.4, kind: 'food' },
  ] },
  flowers: { label: 'Flores', icon: '💐', match: /flor/i, goods: [
    { id: 'rosas', name: 'Buquê de rosas', icon: '🌹', price: 3, w: 0.3, kind: 'generic' },
    { id: 'lirios', name: 'Lírios brancos', icon: '🤍', price: 3, w: 0.3, kind: 'generic' },
    { id: 'margaridas', name: 'Margaridas (maço)', icon: '🌼', price: 2, w: 0.3, kind: 'generic' },
    { id: 'girassol', name: 'Girassol', icon: '🌻', price: 2, w: 0.3, kind: 'generic' },
  ] },
  smith: { label: 'Ferreiro', icon: '🔨', match: /ferr|ferreiro|armas|martelo/i, goods: [
    { id: 'martelo', name: 'Martelo', icon: '🔨', price: 6, w: 1.2, kind: 'weapon' },
    { id: 'ferradura', name: 'Ferradura', icon: '🧲', price: 2, w: 0.5, kind: 'generic' },
    { id: 'espada', name: 'Espada curta', icon: '🗡️', price: 25, w: 1.4, kind: 'weapon' },
    { id: 'pregos', name: 'Pregos (20)', icon: '📌', price: 1, w: 0.2, kind: 'generic' },
  ] },
  spices: { label: 'Especiarias', icon: '🌶️', match: /especiar|tempero/i, goods: [
    { id: 'pimenta', name: 'Pimenta-do-reino', icon: '⚫', price: 6, w: 0.1, kind: 'ingredient' },
    { id: 'canela', name: 'Canela em pau', icon: '🪵', price: 5, w: 0.1, kind: 'ingredient' },
    { id: 'acafrao', name: 'Açafrão', icon: '🟡', price: 8, w: 0.1, kind: 'ingredient' },
    { id: 'cravo', name: 'Cravo-da-índia', icon: '🌰', price: 7, w: 0.1, kind: 'ingredient' },
  ] },
  toys: { label: 'Brinquedos', icon: '🪀', match: /brinque|boneca|pião/i, goods: [
    { id: 'cavalinho', name: 'Cavalinho de madeira', icon: '🐴', price: 6, w: 0.8, kind: 'generic' },
    { id: 'boneca', name: 'Boneca de pano', icon: '🪆', price: 4, w: 0.3, kind: 'generic' },
    { id: 'piao', name: 'Pião', icon: '🪀', price: 2, w: 0.1, kind: 'generic' },
    { id: 'bola', name: 'Bola de couro', icon: '⚽', price: 3, w: 0.4, kind: 'generic' },
  ] },
  wine: { label: 'Vinho e barris', icon: '🍷', match: /vinho|barril|taverna|cerveja/i, goods: [
    { id: 'vinho', name: 'Garrafa de vinho tinto', icon: '🍷', price: 9, w: 1.1, kind: 'drink' },
    { id: 'hidromel', name: 'Hidromel', icon: '🍯', price: 7, w: 1.1, kind: 'drink' },
    { id: 'cerveja', name: 'Caneca de cerveja', icon: '🍺', price: 3, w: 0.6, kind: 'drink' },
    { id: 'barril', name: 'Barril pequeno', icon: '🛢️', price: 14, w: 12, kind: 'generic' },
  ] },
  pottery: { label: 'Cerâmica', icon: '🏺', match: /cer[aâ]mic|olaria|potes|jarr/i, goods: [
    { id: 'jarro', name: 'Jarro de barro', icon: '🏺', price: 3, w: 0.8, kind: 'generic' },
    { id: 'tigela', name: 'Tigela', icon: '🥣', price: 1, w: 0.4, kind: 'generic' },
    { id: 'pote', name: 'Pote com tampa', icon: '🫙', price: 2, w: 0.5, kind: 'generic' },
    { id: 'prato', name: 'Prato pintado', icon: '🍽️', price: 2, w: 0.4, kind: 'generic' },
  ] },
  jeweler: { label: 'Joalheiro', icon: '💍', match: /joia|joalh|j[oó]ias/i, goods: [
    { id: 'anel', name: 'Anel de prata', icon: '💍', price: 25, w: 0.02, kind: 'generic' },
    { id: 'colar', name: 'Colar de contas', icon: '📿', price: 18, w: 0.05, kind: 'generic' },
    { id: 'ametista', name: 'Ametista lapidada', icon: '💎', price: 30, w: 0.05, kind: 'generic' },
    { id: 'brincos', name: 'Brincos de ouro', icon: '✨', price: 12, w: 0.02, kind: 'generic' },
  ] },
  books: { label: 'Livros e pergaminhos', icon: '📜', match: /livro|pergamin|papel|escriv/i, goods: [
    { id: 'pergaminho', name: 'Pergaminho em branco', icon: '📜', price: 4, w: 0.05, kind: 'generic' },
    { id: 'receitas', name: 'Livro de receitas', icon: '📕', price: 12, w: 0.6, kind: 'generic' },
    { id: 'mapa', name: 'Mapa da região', icon: '🗺️', price: 8, w: 0.1, kind: 'generic' },
    { id: 'tinteiro', name: 'Tinteiro', icon: '🖋️', price: 5, w: 0.2, kind: 'generic' },
  ] },
  herbs: { label: 'Ervas e poções', icon: '🌿', match: /erva|po[cç][aã]o|alquim/i, goods: [
    { id: 'erva', name: 'Erva curativa', icon: '🌿', price: 5, w: 0.1, kind: 'ingredient' },
    { id: 'pocao', name: 'Poção simples', icon: '🧪', price: 12, w: 0.4, kind: 'potion' },
    { id: 'camomila', name: 'Camomila seca', icon: '🌼', price: 3, w: 0.1, kind: 'ingredient' },
    { id: 'sais', name: 'Sais de banho', icon: '🧂', price: 6, w: 0.3, kind: 'generic' },
  ] },
  cloth: { label: 'Tecidos', icon: '🧵', match: /tecid|tecel|linho|alfaiat|costur/i, goods: [
    { id: 'capa', name: 'Capa de lã', icon: '🧥', price: 8, w: 0.9, kind: 'generic' },
    { id: 'linho', name: 'Rolo de linho', icon: '🧵', price: 4, w: 0.6, kind: 'generic' },
    { id: 'seda', name: 'Rolo de seda', icon: '🎀', price: 12, w: 0.4, kind: 'generic' },
    { id: 'manta', name: 'Manta de pele', icon: '🐾', price: 10, w: 1.1, kind: 'generic' },
  ] },
  curio: { label: 'Curiosidades', icon: '🔮', match: /curiosid|cartom|tar[oô]|adivin/i, goods: [
    { id: 'bola', name: 'Bola de cristal', icon: '🔮', price: 40, w: 1.0, kind: 'generic' },
    { id: 'vela', name: 'Vela de cera', icon: '🕯️', price: 2, w: 0.2, kind: 'generic' },
    { id: 'tarot', name: 'Baralho de tarô', icon: '🃏', price: 9, w: 0.2, kind: 'generic' },
    { id: 'amuleto', name: 'Amuleto de osso', icon: '🦴', price: 15, w: 0.05, kind: 'generic' },
  ] },
  healer: { label: 'Curandeiro', icon: '🩹', match: /curand|remed|boticar|cura/i, goods: [
    { id: 'bandagem', name: 'Bandagem de linho', icon: '🩹', price: 3, w: 0.1, kind: 'generic' },
    { id: 'frasco', name: 'Frasco de tônico', icon: '🧴', price: 10, w: 0.3, kind: 'potion' },
    { id: 'sanguessugas', name: 'Sanguessugas em pote', icon: '🪱', price: 4, w: 0.4, kind: 'ingredient' },
    { id: 'unguento', name: 'Unguento de calêndula', icon: '🫙', price: 6, w: 0.2, kind: 'potion' },
  ] },
  exotic: { label: 'Mercador exótico', icon: '🌏', match: /ex[oó]tic|oriental|especiar.*rota|mercador/i, goods: [
    { id: 'cha', name: 'Chá de jasmim', icon: '🍵', price: 6, w: 0.2, kind: 'drink' },
    { id: 'perfume', name: 'Perfume de rosas', icon: '🧴', price: 15, w: 0.2, kind: 'generic' },
    { id: 'tapete', name: 'Tapete tecido', icon: '🧶', price: 30, w: 2.0, kind: 'generic' },
    { id: 'incenso', name: 'Incenso de sândalo', icon: '🪔', price: 5, w: 0.1, kind: 'generic' },
  ] },
};

/** Ordem fixa dos tipos (sorteio por posição e testes). */
export const STALL_ORDER = Object.keys(STALL_KINDS);

/** Tipo de barraca a partir do nome da mercadoria (texto livre dos mercadores e das cidades). */
export function stallKindFor(text = '') {
  const s = String(text);
  for (const id of STALL_ORDER) if (STALL_KINDS[id].match.test(s)) return id;
  return 'fruit';
}

/** Hash determinístico de uma posição (não usa o gerador aleatório da cidade). */
function hash2(x, z) {
  let h = Math.imul((x * 1000) | 0, 374761393) ^ Math.imul((z * 1000) | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Tipo + estilo pela posição, quando o gerador não tem nome de mercadoria. */
export function stallParamsAt(x, z, style = 'medieval', goodsText = '') {
  const kind = goodsText ? stallKindFor(goodsText) : STALL_ORDER[Math.floor(hash2(x, z) * STALL_ORDER.length)];
  return { kind, style };
}

/** Mercadoria de um tipo (lista pegável). */
export function stallGoodsOf(kind) { return STALL_KINDS[kind]?.goods || STALL_KINDS.fruit.goods; }
/** Mercadoria pelo id dentro do tipo. */
export function stallGood(kind, id) { return stallGoodsOf(kind).find(g => g.id === id) || null; }
