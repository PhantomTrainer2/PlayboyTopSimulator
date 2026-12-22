// Conteúdo dos móveis que abrem (dados puros: gerador, cliente e servidor).
// Formato do inventário (contrato V4 §3.1): entity.inventory = { slots, items: Item[] },
// Item = { id, kind, name, icon, qty, weight?, data? }. Geladeiras SEMPRE têm comida.
// fillLoot(kind, { theme, seed }) → Item[] · slotsFor(kind) → nº de espaços padrão (o mestre edita).

const I = (kind, name, icon, w = 0.3, data = null, qty) => ({ kind, name, icon, w, data, qty: qty || [1, 1] });
const food = (n, ic, w = 0.4, d = null, q) => I('food', n, ic, w, d, q);
const drink = (n, ic, alc = 0, w = 0.5, q) => I('drink', n, ic, w, alc ? { alcohol: alc } : null, q);
const gen = (n, ic, w = 0.3, q, d = null) => I('generic', n, ic, w, d, q);
// V8 (2.4d): ferramentas de conserto (data.tool = 'repair'): vaso, pia e hidrante quebrados só se consertam com uma delas
const TOOLBOX = gen('Caixa de ferramentas', '🧰', 4, null, { tool: 'repair' });
const WRENCH = gen('Chave inglesa', '🔧', 1, null, { tool: 'repair' });

export const FUSE_ITEM = { kind: 'fuse', name: 'Cilindro de energia', icon: '🔋', weight: 1.5, data: { charge: 1 } };

const T = {
  fridge: {
    modern: [food('Ovos', '🥚', 0.6, null, [6, 12]), drink('Leite', '🥛', 0, 1), drink('Suco de laranja', '🧃', 0, 1), drink('Refrigerante', '🥤', 0, 0.4, [1, 4]), drink('Cerveja', '🍺', 0.25, 0.4, [2, 6]),
      food('Queijo', '🧀', 0.4), food('Presunto', '🥓', 0.3), food('Maçã', '🍎', 0.2, null, [2, 5]), food('Iogurte', '🥣', 0.2, null, [1, 4]), drink('Água gelada', '💧', 0, 0.5, [1, 3]),
      food('Sobras de lasanha', '🍝', 0.6), I('ingredient', 'Manteiga', '🧈', 0.2), I('ingredient', 'Tomates', '🍅', 0.3, null, [2, 5]), food('Bolo de chocolate', '🍰', 0.8), I('ingredient', 'Frango cru', '🍗', 1.2)],
    medieval: [food('Pão', '🍞', 0.4, null, [1, 3]), food('Queijo curado', '🧀', 0.6), drink('Vinho', '🍷', 0.4, 1), drink('Hidromel', '🍯', 0.35, 1), food('Carne seca', '🥩', 0.3, null, [2, 4]), food('Maçãs', '🍎', 0.2, null, [3, 6]), I('ingredient', 'Ervas', '🌿', 0.1, null, [2, 5])],
    horror: [food('Carne estragada', '🥩', 0.8, { spoiled: true }), drink('Leite azedo', '🥛', 0, 1, null), food('Pote com algo boiando', '🫙', 0.6, { spoiled: true }), drink('Água turva', '💧', 0, 0.5), food('Sanduíche mofado', '🥪', 0.3, { spoiled: true }), drink('Cerveja quente', '🍺', 0.25, 0.4, [1, 3]), food('Biscoitos velhos', '🍪', 0.2), gen('Bilhete grudado no pote', '📃', 0.01)],
    japan: [food('Onigiri', '🍙', 0.2, null, [2, 4]), drink('Chá verde gelado', '🍵', 0, 0.5, [1, 3]), food('Tofu', '🧊', 0.4), food('Natto', '🫘', 0.1, null, [1, 3]), drink('Saquê', '🍶', 0.5, 0.8), I('ingredient', 'Missô', '🥣', 0.4), food('Bentô', '🍱', 0.6), drink('Ramune', '🥤', 0, 0.3, [1, 3]), food('Mochi', '🍡', 0.2, null, [2, 6])],
    cyber: [food('Ração sintética', '🧆', 0.3, null, [2, 5]), drink('Energético Neon Rush', '⚡', 0, 0.4, [1, 4]), drink('Cerveja de soja', '🍺', 0.2, 0.4, [2, 4]), food('Macarrão instantâneo', '🍜', 0.2, null, [1, 3]), drink('Água reciclada', '💧', 0, 0.5), food('Bife de laboratório', '🥩', 0.5), I('potion', 'Estimulante', '💊', 0.05, { effect: 'stim' }, [1, 2])],
  },
  freezer: {
    modern: [food('Sorvete', '🍨', 0.8), I('ingredient', 'Carne congelada', '🥩', 1.5, null, [1, 3]), I('ingredient', 'Peixe congelado', '🐟', 1), gen('Gelo', '🧊', 1), food('Pizza congelada', '🍕', 0.6, null, [1, 2]), food('Picolé', '🍦', 0.1, null, [2, 6])],
    horror: [I('ingredient', 'Carne não identificada', '🥩', 2, { spoiled: true }, [1, 3]), gen('Saco plástico gelado (pesado)', '🛍️', 6), gen('Gelo manchado de vermelho', '🧊', 1)],
  },
  cabinet: {
    modern: [I('ingredient', 'Arroz', '🍚', 1), I('ingredient', 'Feijão', '🫘', 1), I('ingredient', 'Macarrão', '🍝', 0.5), food('Lata de sopa', '🥫', 0.4, null, [1, 4]), I('ingredient', 'Café em pó', '☕', 0.5), I('ingredient', 'Açúcar', '🧂', 1), food('Biscoitos', '🍪', 0.3, null, [1, 2]), gen('Fósforos', '🔥', 0.05), gen('Velas', '🕯️', 0.2, [2, 4]), gen('Pratos', '🍽️', 1.5, [2, 6])],
    medieval: [food('Pão', '🍞', 0.4, null, [1, 3]), food('Queijo', '🧀', 0.5), drink('Vinho', '🍷', 0.4, 1), food('Mel', '🍯', 0.5), I('ingredient', 'Farinha', '🌾', 1), I('ingredient', 'Ervas secas', '🌿', 0.1, null, [2, 5]), gen('Tigelas de barro', '🥣', 1, [2, 4])],
    horror: [food('Lata amassada', '🥫', 0.4, null, [1, 3]), gen('Velas derretidas', '🕯️', 0.2, [1, 3]), gen('Fósforos úmidos', '🔥', 0.05), gen('Pratos quebrados', '🍽️', 1), I('potion', 'Frasco sem rótulo', '🧪', 0.2, { effect: 'unknown' })],
    japan: [I('ingredient', 'Arroz', '🍚', 1), I('ingredient', 'Molho de soja', '🫙', 0.5), food('Lámen instantâneo', '🍜', 0.2, null, [2, 5]), I('ingredient', 'Chá em folhas', '🍵', 0.2), gen('Hashis', '🥢', 0.05, [2, 6]), food('Senbei', '🍘', 0.2, null, [1, 3])],
    cyber: [food('Macarrão instantâneo', '🍜', 0.2, null, [2, 6]), gen('Cartucho de dados', '💾', 0.05), food('Barra de proteína', '🍫', 0.1, null, [2, 5]), gen('Cabo de fibra', '🔌', 0.3)],
  },
  wardrobe: {
    modern: [gen('Casaco', '🧥', 1.2), gen('Camisa', '👔', 0.3, [1, 3]), gen('Vestido', '👗', 0.5), gen('Calça jeans', '👖', 0.8), gen('Chapéu', '👒', 0.3), gen('Cachecol', '🧣', 0.2), gen('Dinheiro escondido num bolso', '💵', 0.01, null, { money: 50 }), I('flashlight', 'Lanterna', '🔦', 0.4, { battery: 0.8 })],
    medieval: [gen('Capa de lã', '🧥', 1.5), gen('Túnica', '👕', 0.6, [1, 2]), gen('Vestido de linho', '👗', 0.6), gen('Botas de couro', '🥾', 1.2), gen('Bolsa de moedas', '💰', 0.2, null, { money: 12 })],
    horror: [gen('Vestido rasgado', '👗', 0.5), gen('Casaco manchado', '🧥', 1.2), gen('Boneca sem olhos', '🪆', 0.3), gen('Corda com nó de forca', '🪢', 1), I('key', 'Chave pequena', '🗝️', 0.05)],
    japan: [gen('Quimono', '👘', 1), gen('Yukata', '👘', 0.6), gen('Faixa obi', '🎀', 0.3), gen('Leque', '🪭', 0.1), gen('Sandálias geta', '🩴', 0.8)],
    cyber: [gen('Jaqueta de LED', '🧥', 1.2), gen('Óculos táticos', '🕶️', 0.2), gen('Capa impermeável', '🧥', 0.9), gen('Máscara respiratória', '😷', 0.3), gen('Créditos escondidos', '💳', 0.01, null, { money: 200 })],
  },
  drawer: {
    modern: [I('flashlight', 'Lanterna', '🔦', 0.4, { battery: 1 }), I('battery', 'Pilhas', '🔋', 0.1, null, [2, 4]), gen('Livro', '📕', 0.5), I('potion', 'Remédio para dor', '💊', 0.05, { effect: 'heal', amount: '1d4' }), gen('Carteira', '👛', 0.2, null, { money: 30 }), gen('Óculos', '👓', 0.1), gen('Relógio de pulso', '⌚', 0.1), gen('Isqueiro', '🔥', 0.05), gen('Fotografia antiga', '🖼️', 0.02), I('phone', 'Celular velho', '📱', 0.2, { battery: 0.3 })],
    medieval: [gen('Vela', '🕯️', 0.2, [1, 3]), gen('Pergaminho', '📜', 0.05), gen('Moedas de prata', '🪙', 0.1, [3, 12]), I('weapon', 'Adaga', '🗡️', 0.5, { weaponId: 'dagger' }), I('ingredient', 'Ervas medicinais', '🌿', 0.1, null, [1, 3]), gen('Pente de osso', '🪮', 0.05), gen('Roupas de linho', '👕', 0.6)],
    horror: [I('flashlight', 'Lanterna fraca', '🔦', 0.4, { battery: 0.25 }), I('battery', 'Pilha', '🔋', 0.1), gen('Diário com páginas arrancadas', '📓', 0.4), gen('Dentes num saquinho', '🦷', 0.05), I('potion', 'Calmante', '💊', 0.05, { effect: 'calm' }), gen('Foto com rostos riscados', '🖼️', 0.02), I('ammo', 'Munição 9mm', '🔫', 0.2, { caliber: '9mm', rounds: 8 }, [1, 2])],
    japan: [gen('Incenso', '🪔', 0.1, [2, 6]), gen('Pergaminho de caligrafia', '📜', 0.1), gen('Moedas mon', '🪙', 0.1, [5, 20]), gen('Pente laqueado', '🪮', 0.05), gen('Amuleto omamori', '🧧', 0.02)],
    cyber: [gen('Chip de memória', '💾', 0.01, [1, 3]), I('battery', 'Célula de energia', '🔋', 0.2, null, [1, 3]), I('phone', 'Celular descartável', '📱', 0.2, { battery: 0.9 }), gen('Óculos de RA', '🥽', 0.2), I('potion', 'Injeção de reparo', '💉', 0.05, { effect: 'heal', amount: '2d4' })],
  },
  documents: { modern: [gen('Pasta de documentos', '📁', 0.5, [1, 3]), gen('Relatório confidencial', '📄', 0.05), gen('Fotos de vigilância', '📸', 0.05), gen('Mapa da região', '🗺️', 0.05), gen('Envelope com dinheiro', '✉️', 0.05, null, { money: 100 })] },
  medical: {
    modern: [I('potion', 'Bandagem', '🩹', 0.05, { effect: 'heal', amount: '1d4' }, [1, 4]), I('potion', 'Analgésico', '💊', 0.05, { effect: 'heal', amount: '1d6' }, [1, 3]), I('potion', 'Kit de primeiros socorros', '🧰', 1, { effect: 'heal', amount: '2d4+2' }), gen('Seringa', '💉', 0.02, [1, 3]), gen('Álcool 70%', '🧴', 0.5), I('potion', 'Morfina', '💉', 0.05, { effect: 'heal', amount: '2d6' })],
    medieval: [I('potion', 'Poção de cura', '🧪', 0.3, { effect: 'heal', amount: '2d4+2' }, [1, 2]), I('ingredient', 'Ervas medicinais', '🌿', 0.1, null, [2, 5]), I('potion', 'Unguento', '🫙', 0.2, { effect: 'heal', amount: '1d4' }), gen('Ataduras', '🩹', 0.1, [2, 4])],
  },
  locker: { modern: [TOOLBOX, WRENCH, gen('Uniforme', '🥋', 0.8), gen('Tênis', '👟', 0.8), I('flashlight', 'Lanterna', '🔦', 0.4, { battery: 0.6 }), I('radio', 'Rádio comunicador', '📻', 0.5, { channel: 1 }), I('ammo', 'Munição 9mm', '🔫', 0.2, { caliber: '9mm', rounds: 15 }), food('Barra de cereal', '🍫', 0.05, null, [1, 3]), drink('Garrafa d’água', '💧', 0, 0.5)] },
  coffin: { any: [gen('Ossos', '🦴', 2, [2, 6]), gen('Crânio', '💀', 0.5), gen('Anel de ouro', '💍', 0.01, null, { value: 50 }), gen('Rosário', '📿', 0.05), gen('Moedas antigas', '🪙', 0.1, [3, 9]), gen('Mortalha rasgada', '🧻', 0.5), gen('Colar de pérolas', '📿', 0.1, null, { value: 250 }), gen('Cálice de prata', '🏆', 0.8, null, { value: 120 }), gen('Amuleto antigo', '📿', 0.1, null, { value: 150 })] },
  // V8 (2.4a): baú oco de tesouro (pack:chest) — ouro, gemas, armas
  chest: { any: [gen('Moedas de ouro', '🪙', 0.01, [10, 60], { value: 1 }), gen('Rubi', '💎', 0.05, null, { value: 500 }), gen('Esmeralda', '💎', 0.05, null, { value: 400 }), gen('Cálice de ouro', '🏆', 0.8, null, { value: 300 }), gen('Barra de ouro', '🥇', 1, null, { value: 100 }), I('weapon', 'Adaga', '🗡️', 0.5, { weaponId: 'tpl:adaga' }), I('potion', 'Poção de cura', '🧪', 0.3, { effect: 'heal', amount: '2d4+2' }), gen('Pergaminho', '📜', 0.05), gen('Coroa antiga', '👑', 1, null, { value: 800 })] },
  safe: { any: [gen('Maço de dinheiro', '💵', 0.1, [1, 3], { money: 500 }), gen('Joias', '💎', 0.1, [1, 3]), gen('Documentos secretos', '📁', 0.3), I('weapon', 'Pistola', '🔫', 1, { weaponId: 'pistol' }), I('ammo', 'Munição 9mm', '🔫', 0.2, { caliber: '9mm', rounds: 15 }, [1, 2]), gen('Barra de ouro', '🥇', 1)] },
  bin: { any: [gen('Lixo', '🗑️', 0.5, [1, 3]), gen('Lata vazia', '🥫', 0.05, [1, 4]), gen('Jornal velho', '📰', 0.2), food('Resto de comida', '🍗', 0.2, { spoiled: true })] },
  crate: { any: [TOOLBOX, WRENCH, gen('Ferramentas', '🔧', 2), gen('Corda', '🪢', 1), gen('Pregos', '📌', 0.3, [10, 40]), gen('Pé de cabra', '🪛', 1.5), gen('Lona', '🧻', 1), gen('Tábuas de madeira', '🪵', 1.5, [1, 3], { plank: true })] }, // V8 (2.4c): tábuas para barricar
  oven: { modern: [food('Frango assado', '🍗', 1.2), food('Lasanha', '🍝', 1), gen('Assadeira', '🍳', 1)], medieval: [food('Pão quente', '🍞', 0.4, null, [1, 3]), food('Torta de carne', '🥧', 0.8)] },
  microwave: { any: [food('Pipoca', '🍿', 0.1), food('Marmita requentada', '🍱', 0.5), drink('Café frio', '☕', 0, 0.3)] },
  // V9 (2.3f): o que se acha embaixo de um móvel pesado levantado (lift.try escolhe 1)
  under: {
    modern: [gen('Moeda perdida', '🪙', 0.01), I('key', 'Chave pequena', '🗝️', 0.05), gen('Bilhete dobrado', '📄', 0.02), gen('Brinco', '💍', 0.01), gen('Isqueiro', '🔥', 0.05), I('battery', 'Pilha', '🔋', 0.1), gen('Foto antiga', '📷', 0.02)],
    medieval: [gen('Moedas de cobre', '🪙', 0.05, [2, 9]), I('key', 'Chave enferrujada', '🗝️', 0.05), gen('Anel de latão', '💍', 0.02), gen('Dado de osso', '🎲', 0.02), gen('Pergaminho dobrado', '📜', 0.02)],
    horror: [gen('Dente', '🦷', 0.01), I('key', 'Chave pequena', '🗝️', 0.05), gen('Foto rasgada', '📷', 0.02), gen('Bilhete manchado', '📄', 0.02), gen('Boneca sem olhos', '🪆', 0.3)],
    japan: [gen('Moeda mon', '🪙', 0.02), gen('Amuleto omamori', '🧧', 0.02), gen('Grampo de cabelo', '📎', 0.01)],
    cyber: [gen('Chip de memória', '💾', 0.01), gen('Créditos escondidos', '💳', 0.01, null, { money: 20 }), gen('Cartão de acesso', '💳', 0.01)],
  },
  washer: { any: [gen('Roupas molhadas', '👕', 1.5, [1, 3]), gen('Meia sem par', '🧦', 0.05), gen('Moeda esquecida', '🪙', 0.01)] },
};
/** Tabelas (só leitura) — a biblioteca de itens do mestre lista tudo o que os móveis podem ter (V5, 18). */
export const LOOT_TABLES = T;
const SLOTS = { fridge: 16, freezer: 16, cabinet: 12, wardrobe: 20, drawer: 8, locker: 10, coffin: 6, chest: 12, safe: 6, bin: 6, crate: 12, oven: 4, microwave: 2, washer: 4, documents: 10, medical: 10, under: 4 };
export const slotsFor = kind => SLOTS[kind] || 12;

function rng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0 || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const THEME_FALLBACK = { horror: 'modern', japan: 'modern', tokyo: 'modern', cyber: 'modern', feudal: 'medieval' };

/** Itens de um móvel (kind de FURNITURE ou 'documents'/'medical'), tema: modern|medieval|horror|japan|cyber. */
export function fillLoot(kind, { theme = 'modern', seed = 1, id = '', extra = [] } = {}) {
  const r = rng(`${seed}|${kind}|${id}|${theme}`);
  const table = T[kind] || T.cabinet;
  const th = theme === 'tokyo' || theme === 'feudal' ? 'japan' : theme;
  const list = table[th] || table[THEME_FALLBACK[th]] || table.modern || table.any || table.medieval || [];
  // geladeira sempre cheia de comida; demais: 1 a 4 itens, às vezes vazio (exceto cofres/caixões)
  const must = kind === 'fridge' || kind === 'freezer' || kind === 'safe';
  if (!must && r() < 0.12) return [...extra];
  const n = kind === 'fridge' ? 4 + Math.floor(r() * 4) : kind === 'microwave' ? 1 : 1 + Math.floor(r() * 4);
  const pool = list.slice();
  const out = [];
  for (let k = 0; k < n && pool.length; k++) {
    const it = pool.splice(Math.floor(r() * pool.length), 1)[0];
    const qty = it.qty[0] + Math.floor(r() * (it.qty[1] - it.qty[0] + 1));
    out.push({ id: 'it' + Math.floor(r() * 2 ** 31).toString(36), kind: it.kind, name: it.name, icon: it.icon, qty, weight: it.w, ...(it.data ? { data: { ...it.data } } : {}) });
  }
  return [...out, ...extra];
}
/** Item avulso (chaves, cilindros, bilhetes) com id. */
export function makeItem(base, seed = Math.random()) {
  return { id: 'it' + Math.floor((typeof seed === 'number' ? seed : rng(seed)()) * 2 ** 31).toString(36), qty: 1, ...base };
}
