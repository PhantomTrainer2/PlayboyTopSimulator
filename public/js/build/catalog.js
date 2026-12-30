// Catálogos das lojas (dados puros: gerador, cliente e servidor). Preço na moeda do sistema da mesa
// (D&D: po · Tormenta20: T$ · sem campo de dinheiro: o mestre aprova a compra).
// Item: { id, name, icon, price, cat, desc?, service?: 'hair'|'dye'|'beard'|'outfit'|'room', style?, color?, outfit?, spawn?: 'food-…', item? }
import { stockItems, THEME_FALLBACK } from '../places/shopStock.js'; // V9 (F5-P7): `item` = item completo da biblioteca

const it = (id, name, icon, price, cat, extra = {}) => ({ id, name, icon, price, cat, ...extra });
/** V9 (F5-P7): tipo cuja mercadoria vem da biblioteca de itens (places/shopStock.js), montada quando alguém pede. */
const fromStock = (label, icon, npc, kind) => ({ label, icon, npc, get modern() { return stockItems(kind, 'modern'); }, get medieval() { return stockItems(kind, 'medieval'); } });

export const SHOPS = {
  clothes: {
    label: 'Loja de roupas', icon: '👕', npc: 'Vendedor(a)',
    modern: [
      it('camiseta', 'Camiseta básica', '👕', 40, 'Roupas', { outfit: { top: 'tshirt' } }), it('camisa', 'Camisa social', '👔', 120, 'Roupas', { outfit: { top: 'shirt' } }),
      it('jaqueta', 'Jaqueta de couro', '🧥', 250, 'Roupas', { outfit: { top: 'jacket' } }), it('moletom', 'Moletom', '🧥', 120, 'Roupas', { outfit: { top: 'hoodie' } }),
      it('terno', 'Terno completo', '🤵', 600, 'Roupas', { outfit: { top: 'suit', bottom: 'pants', shoes: 'shoes' } }), it('vestido', 'Vestido', '👗', 180, 'Roupas', { outfit: { top: 'dress' } }),
      it('sobretudo', 'Sobretudo', '🧥', 400, 'Roupas', { outfit: { top: 'coat' } }), it('tatico', 'Colete tático', '🦺', 350, 'Roupas', { outfit: { top: 'tactical' } }),
      it('jeans', 'Calça jeans', '👖', 150, 'Calças', { outfit: { bottom: 'jeans' } }), it('cargo', 'Calça cargo', '👖', 130, 'Calças', { outfit: { bottom: 'cargo' } }),
      it('bermuda', 'Bermuda', '🩳', 70, 'Calças', { outfit: { bottom: 'shorts' } }), it('saia', 'Saia', '👗', 90, 'Calças', { outfit: { bottom: 'skirt' } }),
      it('tenis', 'Tênis', '👟', 300, 'Calçados', { outfit: { shoes: 'sneakers' } }), it('botas', 'Botas', '🥾', 280, 'Calçados', { outfit: { shoes: 'boots' } }),
      it('sapato', 'Sapato social', '👞', 220, 'Calçados', { outfit: { shoes: 'shoes' } }),
    ],
    medieval: [
      it('tunica', 'Túnica de linho', '👕', 1, 'Roupas', { outfit: { top: 'tunic' } }), it('manto', 'Manto de viagem', '🧥', 2, 'Roupas', { outfit: { top: 'robe' } }),
      it('gibao', 'Gibão de couro', '🦺', 10, 'Roupas', { outfit: { top: 'leather' } }), it('vestido-m', 'Vestido de festa', '👗', 15, 'Roupas', { outfit: { top: 'dress' } }),
      it('calcas-m', 'Calças de lã', '👖', 1, 'Roupas', { outfit: { bottom: 'pants' } }), it('botas-m', 'Botas de couro', '🥾', 2, 'Calçados', { outfit: { shoes: 'boots' } }),
      it('sandalias', 'Sandálias', '🩴', 1, 'Calçados', { outfit: { shoes: 'sandals' } }), it('capa', 'Capa com capuz', '🧣', 3, 'Acessórios'),
    ],
  },
  weapons: {
    label: 'Loja de armas', icon: '⚔️', npc: 'Armeiro(a)',
    modern: [
      it('pistola', 'Pistola 9mm', '🔫', 3500, 'Armas de fogo'), it('revolver', 'Revólver .38', '🔫', 2800, 'Armas de fogo'), it('escopeta', 'Escopeta calibre 12', '🔫', 6000, 'Armas de fogo'),
      it('rifle', 'Rifle de caça', '🎯', 7500, 'Armas de fogo'), it('municao', 'Caixa de munição (50)', '📦', 250, 'Munição'), it('faca', 'Faca tática', '🔪', 300, 'Armas brancas'),
      it('taco', 'Taco de beisebol', '🏏', 150, 'Armas brancas'), it('colete', 'Colete à prova de balas', '🦺', 4000, 'Proteção'), it('spray', 'Spray de pimenta', '🧴', 80, 'Defesa'),
    ],
    get medieval() { return stockItems('weapons', 'medieval'); }, // V9 (F5-P7): itens de verdade da biblioteca
  },
  accessories: {
    label: 'Acessórios e joias', icon: '💍', npc: 'Joalheiro(a)',
    modern: [
      it('oculos', 'Óculos escuros', '🕶️', 200, 'Acessórios'), it('relogio', 'Relógio de pulso', '⌚', 450, 'Acessórios'), it('colar', 'Colar de prata', '📿', 300, 'Joias'),
      it('anel', 'Anel de ouro', '💍', 900, 'Joias'), it('brincos', 'Brincos', '💎', 250, 'Joias'), it('mochila', 'Mochila', '🎒', 180, 'Bolsas'),
      it('bolsa', 'Bolsa de couro', '👜', 350, 'Bolsas'), it('chapeu', 'Chapéu', '🎩', 120, 'Acessórios'), it('lanterna', 'Lanterna', '🔦', 60, 'Utilidades'),
    ],
    medieval: [
      it('anel-p', 'Anel de prata', '💍', 5, 'Joias'), it('amuleto', 'Amuleto', '🧿', 10, 'Joias'), it('bolsa-m', 'Bolsa de couro', '👝', 1, 'Bolsas'),
      it('mochila-m', 'Mochila de viagem', '🎒', 2, 'Bolsas'), it('corda', 'Corda (15 m)', '🪢', 1, 'Utilidades'), it('tocha', 'Tocha', '🔥', 1, 'Utilidades'), it('lampiao', 'Lampião', '🏮', 5, 'Utilidades'),
    ],
  },
  barber: {
    label: 'Cabeleireiro / barbearia', icon: '💈', npc: 'Cabeleireiro(a)',
    modern: [
      ...[['buzz', 'Raspado', 30], ['short', 'Corte curto', 40], ['sidepart', 'Social repartido', 45], ['spiky', 'Espetado', 45], ['bob', 'Chanel', 60], ['long', 'Longo (escova)', 70],
        ['ponytail', 'Rabo de cavalo', 40], ['bun', 'Coque', 50], ['mohawk', 'Moicano', 60], ['curly', 'Cacheado (finalização)', 70], ['afro', 'Black power', 60], ['braids', 'Tranças', 120], ['bald', 'Careca (máquina zero)', 25]]
        .map(([s, n, p]) => it('hair-' + s, n, '✂️', p, 'Cortes', { service: 'hair', style: s })),
      ...[['#1b1512', 'Preto'], ['#5e3a1f', 'Castanho'], ['#e3c27a', 'Loiro'], ['#c44a1c', 'Ruivo'], ['#e6e6e6', 'Platinado'], ['#3157c4', 'Azul'], ['#e05aa8', 'Rosa'], ['#2e9e6b', 'Verde']]
        .map(([c, n]) => it('dye-' + c.slice(1), 'Tintura ' + n.toLowerCase(), '🎨', 90, 'Coloração', { service: 'dye', color: c })),
      it('beard', 'Fazer a barba', '🪒', 30, 'Barba', { service: 'beard', facialHair: 'none' }), it('beard-full', 'Desenhar barba cheia', '🧔', 40, 'Barba', { service: 'beard', facialHair: 'full' }),
      it('goatee', 'Cavanhaque', '🧔', 35, 'Barba', { service: 'beard', facialHair: 'goatee' }),
    ],
    medieval: [
      ...[['buzz', 'Raspado', 1], ['short', 'Corte curto', 1], ['long', 'Aparar o longo', 1], ['ponytail', 'Rabo de cavalo', 1], ['braids', 'Tranças', 2], ['bald', 'Raspar a cabeça', 1]]
        .map(([s, n, p]) => it('hair-' + s, n, '✂️', p, 'Cortes', { service: 'hair', style: s })),
      it('beard', 'Fazer a barba', '🪒', 1, 'Barba', { service: 'beard', facialHair: 'none' }), it('beard-full', 'Aparar barba cheia', '🧔', 1, 'Barba', { service: 'beard', facialHair: 'full' }),
      it('dye-c44a1c', 'Hena (ruivo)', '🎨', 3, 'Coloração', { service: 'dye', color: '#c44a1c' }),
    ],
  },
  market: {
    label: 'Mercado', icon: '🛒', npc: 'Caixa',
    modern: [
      it('pao', 'Pão francês (6)', '🥖', 6, 'Padaria'), it('leite', 'Leite (1 L)', '🥛', 5, 'Laticínios'), it('queijo', 'Queijo', '🧀', 25, 'Laticínios'),
      it('frutas', 'Frutas variadas', '🍎', 12, 'Hortifrúti'), it('arroz', 'Arroz (5 kg)', '🍚', 28, 'Mercearia'), it('feijao', 'Feijão (1 kg)', '🫘', 9, 'Mercearia'),
      it('cafe-p', 'Café em pó', '☕', 18, 'Mercearia'), it('agua', 'Água mineral', '💧', 3, 'Bebidas'), it('refri', 'Refrigerante 2 L', '🥤', 10, 'Bebidas'),
      it('enlatado', 'Enlatados (3)', '🥫', 15, 'Mercearia'), it('bateria', 'Pilhas (4)', '🔋', 20, 'Utilidades'), it('isqueiro', 'Isqueiro', '🔥', 5, 'Utilidades'),
    ],
    medieval: [
      it('racao', 'Ração de viagem (1 dia)', '🍖', 1, 'Comida'), it('pao-m', 'Pão', '🍞', 1, 'Comida'), it('queijo-m', 'Queijo', '🧀', 1, 'Comida'),
      it('macas', 'Maçãs (6)', '🍎', 1, 'Comida'), it('odre', 'Odre de água', '💧', 1, 'Utilidades'), it('vela', 'Velas (10)', '🕯️', 1, 'Utilidades'),
    ],
  },
  butcher: {
    label: 'Açougue', icon: '🥩', npc: 'Açougueiro(a)',
    modern: [it('picanha', 'Picanha (1 kg)', '🥩', 80, 'Bovinos'), it('costela', 'Costela (1 kg)', '🍖', 35, 'Bovinos'), it('linguica', 'Linguiça (1 kg)', '🌭', 28, 'Suínos'), it('frango', 'Frango inteiro', '🍗', 25, 'Aves')],
    medieval: [it('carne-m', 'Peça de carne', '🥩', 1, 'Carnes'), it('salsicha', 'Salsichas', '🌭', 1, 'Carnes'), it('presunto', 'Presunto defumado', '🍖', 3, 'Carnes')],
  },
  pharmacy: {
    label: 'Farmácia do hospital', icon: '💊', npc: 'Farmacêutico(a)',
    modern: [it('kit', 'Kit de primeiros socorros', '🩹', 120, 'Cuidados'), it('analgesico', 'Analgésico', '💊', 15, 'Remédios'), it('antibiotico', 'Antibiótico', '💊', 45, 'Remédios'), it('bandagem', 'Bandagens', '🩹', 12, 'Cuidados'), it('adrenalina', 'Adrenalina (injeção)', '💉', 200, 'Remédios')],
    medieval: [it('pocao', 'Poção de cura', '🧪', 50, 'Poções'), it('erva', 'Ervas medicinais', '🌿', 1, 'Ervas'), it('bandagem-m', 'Ataduras', '🩹', 1, 'Cuidados'), it('antidoto', 'Antídoto', '🧪', 25, 'Poções')],
  },
  snacks: {
    label: 'Lanchonete', icon: '🍔', npc: 'Atendente',
    modern: [it('burger', 'Hambúrguer', '🍔', 29, 'Lanches', { spawn: 'food-burger' }), it('pizza-f', 'Pizza (inteira)', '🍕', 55, 'Lanches', { spawn: 'food-pizza' }), it('cafe', 'Café', '☕', 7, 'Bebidas', { spawn: 'food-coffee' }), it('refri-l', 'Refrigerante', '🥤', 7, 'Bebidas', { spawn: 'food-water' })],
    medieval: [it('pao-l', 'Pão quente', '🍞', 1, 'Comida', { spawn: 'food-bread' }), it('ensopado', 'Ensopado', '🍲', 1, 'Comida', { spawn: 'food-stew' }), it('cerveja', 'Caneca de cerveja', '🍺', 1, 'Bebidas', { spawn: 'food-beer' })],
  },
  general: {
    label: 'Armazém', icon: '🏪', npc: 'Comerciante',
    modern: [it('lanterna-g', 'Lanterna', '🔦', 60, 'Utilidades'), it('corda-g', 'Corda (15 m)', '🪢', 40, 'Utilidades'), it('canivete', 'Canivete', '🔪', 80, 'Ferramentas'), it('radio', 'Rádio comunicador', '📻', 300, 'Eletrônicos'), it('mapa', 'Mapa da cidade', '🗺️', 15, 'Utilidades')],
    get medieval() { return stockItems('general', 'medieval'); }, // V9 (F5-P7)
  },
  // V9 (F5-P7): lojas novas (frente e títulos em build/establishments.js genShop)
  armor: fromStock('Loja de armaduras', '🛡️', 'Armoreiro(a)', 'armor'),
  potions: fromStock('Loja de poções', '🧪', 'Alquimista', 'potions'),
  traps: fromStock('Loja de armadilhas', '🪤', 'Armadilheiro(a)', 'traps'),
  fishing: fromStock('Loja de pesca', '🎣', 'Pescador(a)', 'fishing'),
};

/** Cardápios dos restaurantes por cultura (os pratos aparecem na mesa quando comprados). */
export const MENUS = {
  italian: [it('marg', 'Pizza margherita', '🍕', 32, 'Pratos', { spawn: 'food-pizza' }), it('spag', 'Espaguete ao sugo', '🍝', 38, 'Pratos', { spawn: 'food-pasta' }), it('vinho', 'Taça de vinho tinto', '🍷', 25, 'Bebidas', { spawn: 'food-wine' }), it('tira', 'Tiramisù', '🍰', 18, 'Sobremesas', { spawn: 'food-cake' })],
  japanese: [it('sushi', 'Combinado de sushi', '🍣', 55, 'Pratos', { spawn: 'food-sushi' }), it('ramen', 'Lámen', '🍜', 36, 'Pratos', { spawn: 'food-ramen' }), it('cha', 'Chá verde', '🍵', 8, 'Bebidas', { spawn: 'food-tea' })],
  chinese: [it('dimsum', 'Dim sum (6)', '🥟', 27, 'Pratos', { spawn: 'food-dumplings' }), it('sopa-c', 'Sopa wonton', '🥣', 22, 'Pratos', { spawn: 'food-soup' }), it('cha-c', 'Chá de jasmim', '🍵', 8, 'Bebidas', { spawn: 'food-tea' })],
  mexican: [it('tacos', 'Tacos (3)', '🌮', 24, 'Pratos', { spawn: 'food-tacos' }), it('cerveja-m', 'Cerveja', '🍺', 12, 'Bebidas', { spawn: 'food-beer' }), it('agua-m', 'Água fresca', '🥛', 6, 'Bebidas', { spawn: 'food-water' })],
  brazilian: [it('feij', 'Feijoada completa', '🍲', 39, 'Pratos', { spawn: 'food-feijoada' }), it('churras', 'Rodízio de espetos', '🍢', 59, 'Pratos', { spawn: 'food-churrasco' }), it('cafe-b', 'Cafezinho', '☕', 5, 'Bebidas', { spawn: 'food-coffee' })],
  arab: [it('kebab', 'Kebab com homus', '🥙', 34, 'Pratos', { spawn: 'food-kebab' }), it('cha-a', 'Chá de hortelã', '🍵', 8, 'Bebidas', { spawn: 'food-tea' })],
  modern: [it('bife', 'Bife com fritas', '🥩', 42, 'Pratos', { spawn: 'food-steak' }), it('burger-r', 'Hambúrguer artesanal', '🍔', 34, 'Pratos', { spawn: 'food-burger' }), it('suco', 'Água', '🥛', 5, 'Bebidas', { spawn: 'food-water' })],
  medieval: [it('ensop', 'Ensopado do dia', '🍲', 1, 'Pratos', { spawn: 'food-stew' }), it('frango-t', 'Frango assado', '🍗', 3, 'Pratos', { spawn: 'food-roast-chicken' }), it('leitao', 'Leitão inteiro (banquete)', '🐖', 20, 'Pratos', { spawn: 'food-feast' }), it('pao-t', 'Pão rústico', '🍞', 1, 'Pratos', { spawn: 'food-bread' }), it('cerv', 'Caneca de cerveja', '🍺', 1, 'Bebidas', { spawn: 'food-beer' }), it('vinho-t', 'Jarra de vinho', '🍷', 2, 'Bebidas', { spawn: 'food-wine' }), it('quarto', 'Quarto por uma noite', '🛏️', 5, 'Hospedagem', { service: 'room' })],
};

/**
 * Dados de loja para um prop/NPC: { kind, name, items, style, theme? } (o mestre pode editar depois).
 * `style` ('modern'|'medieval') é a base do câmbio; `theme` (V9, opcional: medieval/japanese/modern/cyber/fantasy) só
 * escolhe a mercadoria — tema sem lista própria cai no reserva (places/shopStock.js THEME_FALLBACK).
 */
export function shopData(kind, style = 'modern', { name = null, culture = null, theme = null } = {}) {
  const extra = theme ? { theme } : {};
  if (kind === 'restaurant') {
    const items = (MENUS[culture] || MENUS[style === 'medieval' ? 'medieval' : 'modern']).map(x => ({ ...x }));
    return { kind, name: name || 'Restaurante', items, style, ...extra };
  }
  const key = SHOPS[kind] ? kind : 'general';
  const def = SHOPS[key];
  const base = style === 'medieval' ? 'medieval' : 'modern';
  let items = stockItems(key, theme || base);
  for (let t = theme || base; !items && t; t = THEME_FALLBACK[t]) if (def[t]) items = def[t].map(x => ({ ...x }));
  items ||= (def[base] || def.modern).map(x => ({ ...x }));
  return { kind, name: name || def.label, items, style, ...extra };
}

/** Dinheiro por sistema embutido (D&D: moedas com troco; Tormenta20: tibares). Outros: procura um campo. */
export const MONEY = {
  dnd5e: { unit: 'po', coins: { pc: 0.01, pp: 0.1, pe: 0.5, po: 1, pl: 10 }, base: 'moedas' },
  tormenta20: { unit: 'T$', path: 'tibares' },
};
export const MONEY_KEYS = ['dinheiro', 'money', 'gold', 'ouro', 'creditos', 'créditos', 'tibares', 'grana', 'cash', 'recursos'];
