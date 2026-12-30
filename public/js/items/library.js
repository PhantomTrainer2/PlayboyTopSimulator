// Biblioteca de itens do mestre (V5, pedido 18) — TODOS os tipos de item do jogo num só lugar, por categoria:
// itens prontos do inventário (catalog.js), o que os móveis dos mapas gerados guardam (build/loot.js), pratos das
// receitas, peixes, armas do arsenal, ferramentas, livros, roupas, armaduras, tesouros/joias, chaves e dinheiro.
// Dados puros (sem DOM): entries({ weapons, custom }) → [{ id, cat, item, src }].
import { PRESETS } from './catalog.js';
import { DEFAULT_RECIPES } from './recipes.js';
import { LOOT_TABLES } from '../build/loot.js';
import { FISH, RARITY as FISH_RARITY, catchItem, ROD_ITEM, BAIT_ITEMS } from '../water/fishData.js';
import { COINS, coinItem, setPriceRef, registerPresetNames } from './values.js';
import { libraryEntries as dndLibraryEntries } from '../dnd/equipment.js';
import { SPARE_PARTS } from '../shared/vehicleParts.js'; // V8 (E): peças de reposição de veículo

/** Categorias na ordem da aba (ícone, rótulo). */
export const CATS = [
  ['Comida', '🍞'], ['Bebidas', '🍺'], ['Gelados (bebidas geladas e sorvetes)', '🧊'], ['Quentes (bebidas e comidas quentes)', '♨️'], ['Poções e remédios', '🧪'], ['Armas', '🗡️'], ['Munição e explosivos', '🧷'], ['Armaduras', '🛡️'],
  ['Luz e eletrônicos', '🔦'], ['Chaves', '🔑'], ['Ferramentas e utilidades', '🔧'], ['Livros e papéis', '📚'], ['Roupas e acessórios', '👕'],
  ['Tesouros e joias', '💎'], ['Dinheiro', '💰'], ['Ingredientes', '🥕'], ['Frutas e sementes', '🍎'], ['Pesca', '🎣'], ['Achados dos mapas', '🧺'], ['Personalizados', '⭐'],
];
export const CAT_ICON = Object.fromEntries(CATS);

const E = [];
const add = (cat, id, item, price = null) => { E.push({ id, cat, item: { qty: 1, ...item }, src: 'extra' }); if (price) setPriceRef(id, price[0], price[1]); };
const gen = (cat, id, name, icon, weight, price, extra = {}) => add(cat, id, { kind: 'generic', name, icon, weight, ...extra }, price);

// ---------------------------------------------------------------- ferramentas e utilidades (Livro do Jogador / preço real)
gen('Ferramentas e utilidades', 'crowbar', 'Pé de cabra', '🪛', 2.5, [2, 80], { desc: 'Vantagem para forçar portas e baús.' });
gen('Ferramentas e utilidades', 'hammer', 'Martelo', '🔨', 1.5, [1, 40]);
// V8 (2.4c): tábuas de madeira — arraste sobre uma porta ou janela para barricar (consome 1 tábua; até 3 por lado)
gen('Ferramentas e utilidades', 'planks', 'Tábuas de madeira', '🪵', 1.5, [0.2, 25], { desc: 'Arraste sobre uma porta ou janela para barricar (3 por lado, 15 PV cada). Consome a tábua.', data: { plank: true } });
gen('Ferramentas e utilidades', 'thieves-tools', 'Ferramentas de ladrão (gazuas)', '🗝️', 0.5, [25, 150], { desc: 'Abrir fechaduras e desarmar armadilhas.' });
gen('Ferramentas e utilidades', 'toolkit', 'Kit de ferramentas', '🧰', 3, [8, 300]);
// V8 (2.4d): ferramentas de conserto — vaso/pia/hidrante quebrado só se conserta com uma delas (data.tool = 'repair') e um teste de perícia
gen('Ferramentas e utilidades', 'toolbox-repair', 'Caixa de ferramentas', '🧰', 4, [8, 350], { desc: 'Conserta vasos, pias e hidrantes quebrados (precisa passar num teste de perícia).', data: { tool: 'repair' } });
gen('Ferramentas e utilidades', 'wrench', 'Chave inglesa', '🔧', 1, [2, 60], { desc: 'Conserta vasos, pias e hidrantes quebrados (precisa passar num teste de perícia).', data: { tool: 'repair' } });
gen('Ferramentas e utilidades', 'screwdriver', 'Chave de fenda', '🪛', 0.2, [null, 20]);
gen('Ferramentas e utilidades', 'shovel', 'Pá', '⛏️', 2.5, [2, 60]);
gen('Ferramentas e utilidades', 'pickaxe', 'Picareta', '⛏️', 4.5, [2, 90]);
gen('Ferramentas e utilidades', 'saw', 'Serrote', '🪚', 1, [1, 50]);
gen('Ferramentas e utilidades', 'manacles', 'Algemas', '⛓️', 3, [2, 150]);
gen('Ferramentas e utilidades', 'chain', 'Corrente (3 m)', '⛓️', 5, [5, 80]);
gen('Ferramentas e utilidades', 'torch', 'Tocha', '🔥', 0.5, [0.01, 15], { desc: 'Queima por 1 hora.' });
gen('Ferramentas e utilidades', 'candle', 'Vela', '🕯️', 0.1, [0.01, 3]);
gen('Ferramentas e utilidades', 'lamp', 'Lampião', '🏮', 1, [5, 80]);
gen('Ferramentas e utilidades', 'tinderbox', 'Pederneira', '🔥', 0.5, [0.05, null]);
gen('Ferramentas e utilidades', 'lighter', 'Isqueiro', '🔥', 0.05, [null, 5]);
gen('Ferramentas e utilidades', 'matches', 'Caixa de fósforos', '🔥', 0.05, [null, 2]);
gen('Ferramentas e utilidades', 'bedroll', 'Saco de dormir', '🛏️', 3, [1, 150]);
gen('Ferramentas e utilidades', 'tent', 'Barraca (2 pessoas)', '⛺', 9, [2, 400]);
gen('Ferramentas e utilidades', 'backpack', 'Mochila', '🎒', 2.5, [2, 180]);
gen('Ferramentas e utilidades', 'pouch', 'Bolsa de cinto', '👝', 0.5, [0.5, 60]);
gen('Ferramentas e utilidades', 'spyglass', 'Luneta', '🔭', 0.5, [1000, null]);
gen('Ferramentas e utilidades', 'binoculars', 'Binóculos', '🔭', 0.6, [null, 400]);
gen('Ferramentas e utilidades', 'compass', 'Bússola', '🧭', 0.1, [null, 60]);
gen('Ferramentas e utilidades', 'grappling-hook', 'Gancho de escalada', '🪝', 2, [2, 150]);
gen('Ferramentas e utilidades', 'mirror', 'Espelho de aço', '🪞', 0.25, [5, 30]);
gen('Ferramentas e utilidades', 'mess-kit', 'Kit de refeição', '🍽️', 0.5, [0.2, 40]);
gen('Ferramentas e utilidades', 'lockpick-set', 'Kit de arrombamento', '🔓', 0.3, [null, 250]);
gen('Ferramentas e utilidades', 'duct-tape', 'Fita adesiva', '🩹', 0.2, [null, 15]);
gen('Ferramentas e utilidades', 'zip-ties', 'Abraçadeiras', '🔗', 0.05, [null, 10]);
add('Ferramentas e utilidades', 'jerrycan', { kind: 'jerrycan', name: 'Galão de combustível', icon: '⛽', weight: 2, data: { fuel: 20, capacity: 20 } }, [null, 60]);
// V8 (E): peças de reposição de veículo (manutenção do motor: velas, correia, pneu, óleo, arrefecimento...). data.partKind liga à peça.
for (const [kind, label] of Object.entries(SPARE_PARTS)) add('Ferramentas e utilidades', 'spare-' + kind, { kind: 'generic', name: `Peça de reposição: ${label}`, icon: '🔩', weight: 1.5, desc: `Usada na manutenção do veículo (${label.toLowerCase()}). O mestre entrega ao jogador.`, data: { partKind: kind } }, [null, 90]);
// V5 (pacote Q2): recipientes de água (data.cap/water em litros) — enchem em torneira, poço, fonte, rio, hidrante…
const ves = (id, name, icon, w, cap, water, price, desc) => add('Ferramentas e utilidades', id, { kind: 'vessel', name, icon, weight: w, desc, data: { cap, water } }, price);
ves('cup', 'Copo', '🥛', 0.2, 0.3, 0, [0.01, 3], 'Enche na torneira, poço, fonte ou rio. Beber: um gole por vez.');
ves('mug', 'Caneca', '☕', 0.3, 0.35, 0, [0.02, 8]);
ves('water-bottle', 'Garrafa d’água', '🍶', 0.15, 0.75, 0.75, [0.02, 4], 'Cheia. Reabastece em qualquer água.');
ves('canteen', 'Cantil', '🧴', 0.4, 1, 1, [0.2, 25], 'Cheio. Reabastece em qualquer água.');
ves('waterskin', 'Odre', '🫗', 0.3, 2, 2, [0.2, null], 'Bolsa de couro para água (2 L).');
ves('jug', 'Jarra', '🫖', 0.6, 2, 0, [0.02, 15]);
ves('watering-can', 'Regador', '🪴', 0.8, 6, 0, [0.5, 30], 'Rega as mudas (crescem mais rápido) — botão direito no chão: 🌱 Regar.');
ves('bucket', 'Balde', '🪣', 1, 10, 0, [0.05, 15], 'Jogue a água para apagar um fogo pequeno (botão direito no fogo).');
ves('water-jug', 'Galão de água (20 L)', '💧', 1.2, 20, 0, [null, 20]);

// ---------------------------------------------------------------- V5 (pacote O): gelados e quentes, roupas de frio, controle
// Gelados dão resistência ao CALOR e quentes, ao FRIO, por minutos reais (needs/thermal.js — o mestre muda no ✏️ Editar).
const GEL = 'Gelados (bebidas geladas e sorvetes)', QNT = 'Quentes (bebidas e comidas quentes)';
const cons = (cat, id, kind, name, icon, w, price, temp) => add(cat, id, { kind, name, icon, weight: w, data: { nutri: { temp } } }, price);
cons(GEL, 'icecream-cone', 'food', 'Sorvete de casquinha', '🍦', 0.15, [0.1, 12], 'cold');
cons(GEL, 'icecream-cup', 'food', 'Pote de sorvete', '🍨', 0.3, [0.2, 18], 'cold');
cons(GEL, 'popsicle', 'food', 'Picolé', '🍡', 0.1, [0.05, 7], 'cold');
cons(GEL, 'acai-bowl', 'food', 'Açaí na tigela', '🍧', 0.4, [null, 22], 'cold');
cons(GEL, 'shaved-ice', 'food', 'Raspadinha', '🍧', 0.3, [0.05, 8], 'cold');
cons(GEL, 'milkshake', 'drink', 'Milkshake', '🥤', 0.4, [null, 20], 'cold');
cons(GEL, 'cold-soda', 'drink', 'Refrigerante gelado', '🥤', 0.35, [null, 6], 'cold');
cons(GEL, 'iced-tea', 'drink', 'Chá gelado', '🧋', 0.35, [0.02, 8], 'cold');
cons(GEL, 'cold-juice', 'drink', 'Suco gelado', '🧃', 0.35, [0.02, 9], 'cold');
cons(GEL, 'ice-water', 'drink', 'Água gelada', '🧊', 0.5, [0.01, 3], 'cold');
cons(GEL, 'frappe', 'drink', 'Café gelado (frappé)', '🧋', 0.4, [null, 16], 'cold');
cons(QNT, 'hot-chocolate', 'drink', 'Chocolate quente', '☕', 0.3, [0.05, 12], 'hot');
cons(QNT, 'hot-coffee', 'drink', 'Café quente', '☕', 0.25, [0.02, 6], 'hot');
cons(QNT, 'hot-tea', 'drink', 'Chá quente', '🍵', 0.25, [0.02, 6], 'hot');
cons(QNT, 'mulled-wine', 'drink', 'Quentão / vinho quente', '🍷', 0.3, [0.1, 14], 'hot');
cons(QNT, 'hot-soup', 'food', 'Sopa quente', '🍲', 0.5, [0.1, 20], 'hot');
cons(QNT, 'hot-stew', 'food', 'Ensopado quente', '🥘', 0.6, [0.2, 28], 'hot');
cons(QNT, 'ramen', 'food', 'Lámen quente', '🍜', 0.5, [null, 35], 'hot');
// roupas de frio (valor térmico no próprio item: data.warm = { cold, heat } — o mestre muda no ✏️ Editar)
const warm = (id, name, icon, w, price, cold, heat, desc) => gen('Roupas e acessórios', id, name, icon, w, price, { desc, data: { warm: { cold, heat } } });
warm('winter-coat', 'Casaco de inverno', '🧥', 2.5, [5, 450], 12, -5, 'Aquece bem no frio; abafa no calor. Vista pelo inventário (🧥 Vestir).');
warm('fur-coat', 'Casaco de peles', '🧥', 4, [30, 1500], 16, -8, 'Para a neve pesada.');
warm('parka', 'Parka de expedição', '🧥', 3, [null, 1200], 20, -9, 'Expedições polares.');
warm('sweater', 'Agasalho / moletom', '🧶', 1, [1, 120], 5, -2);
warm('wool-cloak', 'Manto de lã', '🧣', 1.5, [2, 150], 6, -2);
warm('thermal-underwear', 'Roupa térmica', '🩲', 0.4, [null, 160], 6, -1);
warm('wool-gloves', 'Luvas de lã', '🧤', 0.2, [0.5, 40], 2, 0);
warm('beanie', 'Gorro de lã', '🧢', 0.15, [0.2, 35], 2, -0.5);
warm('scarf', 'Cachecol', '🧣', 0.2, [0.3, 40], 2, 0);
warm('snow-boots', 'Botas de neve', '🥾', 1.6, [3, 300], 3, -1);
warm('straw-hat', 'Chapéu de palha', '👒', 0.2, [0.1, 30], 0, 3, 'Protege do sol.');
warm('summer-clothes', 'Roupas leves de verão', '👕', 0.4, [0.5, 60], -1, 4, 'Frescas no calor; inúteis no frio.');
warm('hand-fan', 'Leque', '🪭', 0.1, [0.2, 15], 0, 2);
add('Luz e eletrônicos', 'ac-remote', { kind: 'remote', name: 'Controle remoto (ar-condicionado)', icon: '🎛️', weight: 0.1, desc: 'Liga, desliga e ajusta ar-condicionado/aquecedor até 15 m, apontado para o aparelho. O mestre pode ligar a aparelhos específicos.', data: { deviceIds: [] } }, [null, 60]);
// ---------------------------------------------------------------- V5 (pacote Q1): banheiro e higiene (máscara anula o fedor; desentupidor)
gen('Ferramentas e utilidades', 'plunger', 'Desentupidor', '🪠', 0.6, [0.5, 25], { desc: 'Desentope o vaso sanitário (botão direito no vaso → 🪠 Desentupir).', data: { plunger: true } });
gen('Ferramentas e utilidades', 'toilet-paper', 'Papel higiênico', '🧻', 0.1, [null, 3], { desc: 'Pequeno: não entope o vaso sozinho.', data: { size: 0.05 } });
gen('Roupas e acessórios', 'surgical-mask', 'Máscara cirúrgica', '😷', 0.02, [null, 2], { desc: 'Anula o fedor (nojo não sobe). Coloque pelo inventário (😷 Pôr a máscara).', data: { mask: 1 } });
gen('Roupas e acessórios', 'gas-mask', 'Máscara de gás', '😷', 1.2, [null, 250], { desc: 'Anula qualquer fedor.', data: { mask: 1 } });
gen('Roupas e acessórios', 'cloth-mask', 'Máscara de pano (bandana no rosto)', '🧣', 0.05, [0.1, 10], { desc: 'Ajuda contra o fedor (60%).', data: { mask: 0.6 } });
gen('Roupas e acessórios', 'plague-mask', 'Máscara de bico (com ervas)', '🎭', 0.4, [5, null], { desc: 'Máscara de médico da peste: as ervas no bico anulam o fedor.', data: { mask: 1 } });

// ---------------------------------------------------------------- livros e papéis
gen('Livros e papéis', 'book', 'Livro', '📕', 2.5, [25, 60]);
gen('Livros e papéis', 'spellbook', 'Grimório', '📖', 1.5, [50, null], { desc: 'Livro de magias de um conjurador.' });
gen('Livros e papéis', 'holy-book', 'Livro sagrado', '📗', 2, [25, 40]);
gen('Livros e papéis', 'journal', 'Diário', '📓', 0.5, [25, 30]);
gen('Livros e papéis', 'parchment', 'Pergaminho', '📜', 0.01, [0.1, 5]);
gen('Livros e papéis', 'scroll', 'Pergaminho de magia', '📜', 0.05, [25, null], { desc: 'Uma magia escrita — some depois de lida.', data: { rarity: 'comum' } });
gen('Livros e papéis', 'map', 'Mapa', '🗺️', 0.05, [1, 15]);
gen('Livros e papéis', 'ink-pen', 'Tinta e pena', '🖋️', 0.1, [10, null]);
gen('Livros e papéis', 'pen', 'Caneta', '🖊️', 0.01, [null, 3]);
gen('Livros e papéis', 'notebook', 'Caderno', '📒', 0.3, [null, 20]);
gen('Livros e papéis', 'newspaper', 'Jornal', '📰', 0.2, [null, 5]);
gen('Livros e papéis', 'letter', 'Carta lacrada', '✉️', 0.01, [0, 0]);
gen('Livros e papéis', 'photo', 'Fotografia', '🖼️', 0.01, [0, 2]);
gen('Livros e papéis', 'case-file', 'Pasta de documentos', '📁', 0.5, [0, 2]);

// ---------------------------------------------------------------- roupas e acessórios
gen('Roupas e acessórios', 'clothes-common', 'Roupas comuns', '👕', 1.5, [0.5, 80]);
gen('Roupas e acessórios', 'clothes-traveler', 'Roupas de viajante', '🧥', 2, [2, 250]);
gen('Roupas e acessórios', 'clothes-fine', 'Roupas finas', '🤵', 3, [15, 600]);
gen('Roupas e acessórios', 'clothes-costume', 'Fantasia', '🎭', 2, [5, 150]);
gen('Roupas e acessórios', 'robe', 'Manto', '🥻', 2, [1, 120]);
gen('Roupas e acessórios', 'cloak', 'Capa com capuz', '🧣', 1, [1, 120]);
gen('Roupas e acessórios', 'boots', 'Botas de couro', '🥾', 1.2, [1, 250]);
gen('Roupas e acessórios', 'hat', 'Chapéu', '🎩', 0.3, [0.5, 120]);
gen('Roupas e acessórios', 'sunglasses', 'Óculos escuros', '🕶️', 0.05, [null, 200]);
gen('Roupas e acessórios', 'watch', 'Relógio de pulso', '⌚', 0.1, [null, 450]);
gen('Roupas e acessórios', 'gas-mask', 'Máscara de gás', '😷', 0.6, [null, 350]);

// ---------------------------------------------------------------- armaduras (Livro do Jogador) e proteção moderna
const armor = (id, name, icon, w, po, real = null, desc = '') => gen('Armaduras', id, name, icon, w, [po, real], desc ? { desc } : {});
armor('armor-padded', 'Armadura acolchoada', '🦺', 4, 5, null, 'Leve · CA 11 + Des.');
armor('armor-leather', 'Armadura de couro', '🦺', 5, 10, null, 'Leve · CA 11 + Des.');
armor('armor-studded', 'Couro batido', '🦺', 6.5, 45, null, 'Leve · CA 12 + Des.');
armor('armor-hide', 'Gibão de peles', '🦺', 5.5, 10, null, 'Média · CA 12 + Des (máx. 2).');
armor('armor-chain-shirt', 'Camisão de malha', '⛓️', 9, 50, null, 'Média · CA 13 + Des (máx. 2).');
armor('armor-scale', 'Brunea', '🛡️', 20, 50, null, 'Média · CA 14 + Des (máx. 2).');
armor('armor-breastplate', 'Peitoral', '🛡️', 9, 400, null, 'Média · CA 14 + Des (máx. 2).');
armor('armor-half-plate', 'Meia-armadura', '🛡️', 18, 750, null, 'Média · CA 15 + Des (máx. 2).');
armor('armor-ring', 'Cota de anéis', '⛓️', 18, 30, null, 'Pesada · CA 14.');
armor('armor-chain', 'Cota de malha', '⛓️', 25, 75, null, 'Pesada · CA 16 · For 13.');
armor('armor-splint', 'Armadura de talas', '🛡️', 27, 200, null, 'Pesada · CA 17 · For 15.');
armor('armor-plate', 'Armadura de placas', '🛡️', 30, 1500, null, 'Pesada · CA 18 · For 15.');
armor('shield', 'Escudo', '🛡️', 3, 10, 400, '+2 na CA.');
armor('vest-ballistic', 'Colete à prova de balas', '🦺', 3.5, null, 4000, 'Proteção nível III-A.');
armor('helmet-tactical', 'Capacete tático', '⛑️', 1.4, null, 1500);
armor('riot-shield', 'Escudo antimotim', '🛡️', 4, null, 1800);

// ---------------------------------------------------------------- tesouros e joias (Guia do Mestre: gemas e obras de arte)
const gem = (id, name, icon, po, real) => gen('Tesouros e joias', id, name, icon, 0.01, [po, real], { data: { tags: ['joia'] } });
gem('gem-azurite', 'Azurita', '🔹', 10, 60); gem('gem-blue-quartz', 'Quartzo azul', '🔹', 10, 60); gem('gem-hematite', 'Hematita', '⚫', 10, 40); gem('gem-moss-agate', 'Ágata musgo', '🟢', 10, 50);
gem('gem-onyx', 'Ônix', '⚫', 50, 300); gem('gem-jasper', 'Jaspe', '🔴', 50, 250); gem('gem-moonstone', 'Pedra da lua', '⚪', 50, 400); gem('gem-zircon', 'Zircônio', '🔷', 50, 350);
gem('gem-amethyst', 'Ametista', '🟣', 100, 800); gem('gem-pearl', 'Pérola', '⚪', 100, 600); gem('gem-garnet', 'Granada (gema)', '🔴', 100, 700); gem('gem-jade', 'Jade', '🟢', 100, 900);
gem('gem-black-pearl', 'Pérola negra', '⚫', 500, 5000); gem('gem-topaz', 'Topázio', '🟡', 500, 3000); gem('gem-aquamarine', 'Água-marinha', '🔷', 500, 4000);
gem('gem-emerald', 'Esmeralda', '💚', 1000, 15000); gem('gem-sapphire', 'Safira', '💙', 1000, 15000); gem('gem-opal', 'Opala negra', '🖤', 1000, 12000);
gem('gem-ruby', 'Rubi', '❤️', 5000, 30000); gem('gem-diamond', 'Diamante', '💎', 5000, 50000); gem('gem-star-sapphire', 'Safira-estrela', '💙', 5000, 40000);
const art = (id, name, icon, po, real, w = 0.5) => gen('Tesouros e joias', id, name, icon, w, [po, real], { data: { tags: ['arte'] } });
art('art-silver-ewer', 'Jarra de prata', '🏺', 25, 800, 1); art('art-bone-statuette', 'Estatueta de osso entalhado', '🗿', 25, 300);
art('art-gold-bracelet', 'Bracelete de ouro', '📿', 25, 2500, 0.1); art('art-silk-robe', 'Túnica de seda bordada', '🥻', 250, 3000, 1);
art('art-gold-ring', 'Anel de ouro com pedra', '💍', 250, 6000, 0.01); art('art-ivory-statuette', 'Estatueta de marfim', '🗿', 250, 5000);
art('art-gold-cup', 'Cálice de ouro com gemas', '🏆', 750, 20000, 1); art('art-silver-necklace', 'Colar de prata com gemas', '📿', 750, 9000, 0.05);
art('art-gold-crown', 'Coroa de ouro', '👑', 2500, 80000, 1.5); art('art-jeweled-idol', 'Ídolo de ouro cravejado', '🗿', 7500, 250000, 3);
gen('Tesouros e joias', 'gold-bar', 'Barra de ouro (1 kg)', '🥇', 1, [110, 600000], { data: { tags: ['ouro'] } });
gen('Tesouros e joias', 'silver-bar', 'Barra de prata (1 kg)', '🥈', 1, [11, 9000], { data: { tags: ['prata'] } });
gen('Tesouros e joias', 'diamond-ring', 'Anel de diamante', '💍', 0.01, [750, 12000], { data: { tags: ['joia'] } });
gen('Tesouros e joias', 'gold-watch', 'Relógio de ouro', '⌚', 0.15, [null, 25000], { data: { tags: ['joia'] } });
gen('Tesouros e joias', 'pearl-necklace', 'Colar de pérolas', '📿', 0.05, [100, 4000], { data: { tags: ['joia'] } });
gen('Tesouros e joias', 'gold-earrings', 'Brincos de ouro', '✨', 0.01, [10, 1500], { data: { tags: ['joia'] } });
gen('Tesouros e joias', 'silver-chain', 'Corrente de prata', '🔗', 0.02, [5, 400], { data: { tags: ['joia'] } });
gen('Tesouros e joias', 'trade-silver', 'Lingote de prata (500 g)', '🥈', 0.5, [5, 4500]);

// ---------------------------------------------------------------- chaves
add('Chaves', 'key-plain', { kind: 'key', name: 'Chave', icon: '🔑', weight: 0.02, data: {} });
add('Chaves', 'key-old', { kind: 'key', name: 'Chave antiga', icon: '🗝️', weight: 0.05, data: {} });
add('Chaves', 'key-car', { kind: 'key', name: 'Chave de carro', icon: '🔑', weight: 0.03, desc: 'O mestre vincula ao veículo (id) no editor do item.', data: { vehicleId: '' } });
add('Chaves', 'key-master', { kind: 'key', name: 'Chave-mestra', icon: '🗝️', weight: 0.05, desc: 'Abre qualquer baú, armário e veículo trancado.', data: { master: true } }, [50, 500]);
add('Chaves', 'keycard', { kind: 'key', name: 'Cartão de acesso', icon: '💳', weight: 0.01, data: {} }, [null, 30]);

// ---------------------------------------------------------------- dinheiro (pilhas de moedas/notas)
for (const k of ['pc', 'pp', 'pe', 'po', 'pl', 't$', 'brl', 'usd']) {
  const c = COINS[k];
  const q = k === 'pl' ? 1 : k === 'brl' || k === 'usd' ? 50 : 10;
  E.push({ id: 'money-' + k.replace('$', 's'), cat: 'Dinheiro', item: { ...coinItem(k, q) }, src: 'extra', note: c.short });
}

// ---------------------------------------------------------------- V5 (pacote U): armas, munição e equipamento de aventura de D&D
for (const x of dndLibraryEntries()) add(x.cat, x.id, x.item, x.price);

// os preços acima valem também pelo nome (itens já nos inventários, servidor ao vender)
registerPresetNames(E);

// ---------------------------------------------------------------- itens prontos do pacote I → categorias da biblioteca
const PRESET_CAT = it => {
  if (it.kind === 'flashlight' || it.kind === 'battery' || it.kind === 'nvg' || it.kind === 'radio' || it.kind === 'phone') return 'Luz e eletrônicos';
  if (it.kind === 'key') return 'Chaves';
  if (it.kind === 'ammo' || it.kind === 'magazine' || it.kind === 'grenade') return 'Munição e explosivos';
  if (it.kind === 'potion') return 'Poções e remédios';
  if (it.kind === 'drink') return 'Bebidas';
  if (it.kind === 'food') return 'Comida';
  if (it.kind === 'ingredient') return 'Ingredientes';
  if (it.kind === 'fruit' || it.kind === 'seed') return 'Frutas e sementes';
  return 'Ferramentas e utilidades';
};

// ---------------------------------------------------------------- achados dos mapas gerados (build/loot.js)
const LOOT_CAT = (it) => {
  const n = it.name || '';
  if (it.kind === 'food') return 'Comida';
  if (it.kind === 'drink') return 'Bebidas';
  if (it.kind === 'potion') return 'Poções e remédios';
  if (it.kind === 'ingredient') return 'Ingredientes';
  if (['flashlight', 'battery', 'phone', 'radio', 'nvg'].includes(it.kind)) return 'Luz e eletrônicos';
  if (it.kind === 'ammo' || it.kind === 'magazine') return 'Munição e explosivos';
  if (it.kind === 'key') return 'Chaves';
  if (it.kind === 'weapon') return 'Armas';
  if (it.kind === 'fuse') return 'Ferramentas e utilidades';
  if (/joia|anel|barra de ouro|ros[aá]rio|colar|moedas? antigas/i.test(n)) return 'Tesouros e joias';
  if (/dinheiro|cr[eé]ditos|carteira|envelope com|bolsa de moedas|moedas|moeda/i.test(n)) return 'Achados dos mapas';
  if (/livro|di[aá]rio|pergaminho|mapa|relat[oó]rio|documentos|jornal|bilhete|fotos?|fotografia|pasta/i.test(n)) return 'Livros e papéis';
  if (/casaco|camisa|vestido|cal[cç]a|chap[eé]u|cachecol|capa|t[uú]nica|botas|quimono|yukata|obi|sand[aá]lias|jaqueta|uniforme|t[eê]nis|meia|roupas?|m[aá]scara|[oó]culos|mortalha|leque|pente|rel[oó]gio|amuleto|omamori/i.test(n)) return 'Roupas e acessórios';
  if (/ferramentas|corda|pregos|p[eé] de cabra|lona|f[oó]sforos|isqueiro|velas?|incenso|cabo|chip|cartucho|hashis|pratos|tigelas|assadeira|gelo|seringa|[aá]lcool|cilindro/i.test(n)) return 'Ferramentas e utilidades';
  return 'Achados dos mapas';
};
const keyOf = it => `${it.kind}|${String(it.name).toLowerCase()}`;

/** Lista estática (sem armas do arsenal nem itens personalizados) — calculada uma vez. */
let STATIC = null;
function staticEntries() {
  if (STATIC) return STATIC;
  const out = [];
  const seen = new Set();
  const push = (e) => { const k = keyOf(e.item); if (seen.has(k)) return; seen.add(k); out.push(e); };
  for (const p of PRESETS) push({ id: 'p:' + p.id, cat: PRESET_CAT(p.item), item: { ...p.item }, src: 'preset' });
  for (const e of E) push({ ...e, id: 'x:' + e.id });
  // pratos das receitas
  for (const r of DEFAULT_RECIPES) {
    const res = r.result || {};
    push({ id: 'r:' + r.id, cat: res.kind === 'drink' ? 'Bebidas' : res.kind === 'potion' ? 'Poções e remédios' : 'Comida', item: { qty: 1, weight: 0.4, ...res, desc: res.desc || r.desc || 'Prato de receita (🍳 Cozinhar).' }, src: 'recipe' });
  }
  // pesca: vara + cada peixe/achado com o peso médio
  push({ id: 'f:rod', cat: 'Pesca', item: { ...ROD_ITEM }, src: 'fish' });
  for (const { id, ...bait } of BAIT_ITEMS) push({ id: 'f:' + id, cat: 'Pesca', item: { ...bait, data: { ...bait.data } }, src: 'fish' }); // V9: iscas
  for (const [id, f] of Object.entries(FISH)) {
    const kg = Math.round(((f.kg?.[0] || 0.5) + (f.kg?.[1] || 1)) / 2 * 100) / 100;
    const it = catchItem({ id, name: f.name, icon: f.icon, rarity: f.rarity, kg, junk: !!f.junk });
    push({ id: 'f:' + id, cat: 'Pesca', item: { ...it, qty: 1 }, src: 'fish', note: FISH_RARITY[f.rarity]?.label });
  }
  // móveis dos mapas gerados
  for (const [furn, byTheme] of Object.entries(LOOT_TABLES || {})) {
    for (const list of Object.values(byTheme)) {
      for (const it of list) {
        const item = { kind: it.kind, name: it.name, icon: it.icon, qty: 1, weight: it.w, ...(it.data ? { data: { ...it.data } } : {}) };
        if (item.kind === 'weapon') continue; // as armas vêm do arsenal (ids reais)
        push({ id: `l:${furn}:${it.name}`, cat: LOOT_CAT(item), item, src: 'loot', note: furn });
      }
    }
  }
  STATIC = out;
  return out;
}

/**
 * Entradas da biblioteca. weapons = definições do arsenal (normalizeWeapon) → itens `weapon`;
 * custom = itens salvos pelo mestre (library 'presets', kind 'item': { id, cat, item, base? }).
 * Um personalizado com `base` substitui o item embutido de mesmo id (ex.: o mestre mudou o valor).
 */
export function entries({ weapons = [], custom = [], weaponIcon = null } = {}) {
  const base = staticEntries();
  const over = new Map(custom.filter(c => c?.base).map(c => [c.base, c]));
  const out = base.map(e => (over.has(e.id) ? { ...e, item: { ...over.get(e.id).item }, cat: over.get(e.id).cat || e.cat, customId: over.get(e.id).id, edited: true } : e));
  for (const w of weapons) {
    const id = 'w:' + w.id;
    const icon = (weaponIcon && weaponIcon(w)) || '🗡️';
    const wt = { melee: 1.5, firearm: 1.2, bow: 1, magic: 1, throwable: 0.5, launcher: 7 }[w.kind] || 1;
    const item = { kind: 'weapon', name: w.name, icon: /^[\p{Extended_Pictographic}]/u.test(icon) ? icon : '🗡️', qty: 1, weight: wt, data: { weaponId: w.id, ...(w.base ? { weaponBase: w.base } : {}) }, desc: w.builtin ? 'Modelo pronto do arsenal.' : 'Arma da mesa (arsenal).' };
    const e = { id, cat: w.kind === 'throwable' || w.kind === 'launcher' ? 'Munição e explosivos' : 'Armas', item, src: 'weapon' };
    out.push(over.has(id) ? { ...e, item: { ...over.get(id).item }, customId: over.get(id).id, edited: true } : e);
  }
  for (const c of custom) if (c && !c.base && c.item) out.push({ id: 'c:' + c.id, cat: c.cat || 'Personalizados', item: { qty: 1, ...c.item }, src: 'custom', customId: c.id });
  return out;
}
