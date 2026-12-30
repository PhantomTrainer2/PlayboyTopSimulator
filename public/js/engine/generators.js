// Geradores procedurais de cenário (estilo Dungeon Alchemist): casas/prédios com andares, cômodos,
// mobília, luzes, escadas e telhado; mapas completos (masmorra, caverna, taverna, vila, floresta,
// cidade, cemitério, acampamento) e — em public/js/build/* — estabelecimentos, lojas e terror.
// Produz apenas DADOS de entidades (sem DOM/THREE) — determinístico pela semente. Convenções:
//   - todas as entidades de uma construção têm `groupId`; andares por `level` (altura 3 m)
//   - portas/janelas têm `level` e `bottom` (= altura da base do andar); `sill` da janela é relativo à base
//   - pisos: prop `floor` com topo em y; escadas: prop `stairs` com `stairs:{fromLevel,toLevel,bottom,top}`
//   - telhado: prop `roof` com `roof:true` e `footprint:{minX,minZ,maxX,maxZ,bottom,top}`
//   - móveis: prop `pack:<id>` com origem no chão, frente para +Z local (costas na parede)
//   - luzes/partículas de móveis são criadas aqui explicitamente (props com `noCompanions:true`)
//   - energia (construções modernas): `circuit` nas luzes/aparelhos, interruptor `interact.type='switch'`
//     por cômodo e quadro `interact.type='breaker'` com `interact.circuits` (ver server/mods/power.js)
//   - móveis com portas/gavetas: `interact.type='storage'` (abre/fecha, guarda itens; ver mods/shops.js)
// Garantias (testadas em build/validate.js): toda sala alcançável a partir da entrada (árvore de portas),
// escadas chegam num corredor livre com saída, sem entidades duplicadas/sobrepostas.
import { createEntity } from '../shared/entities.js';
import { seededRandom, uid } from '../core/util.js';
import { fillLoot, slotsFor } from '../build/loot.js';
import { acForRoom } from '../temperature/generate.js';
import { statueParams } from './assetStatues.js'; // V7 (W2c, 24)
import { stallParamsAt } from '../places/stallGoods.js'; // V7 (W2c, 16): feirinhas (tipo pela posição)
import { waterInfo } from './water.js';
import { addBuildingExtras } from '../build/rooftops.js'; // V8 (U-B, 6.1): equipamento do teto + interiores falsos das janelas altas (só dados)
import { oneSitterPerSeat } from '../shared/seats.js'; // V9 (3.1): um lugar, uma pessoa

/** V8 (1.6g): o letreiro 'store-sign' já tem o painel a 2,45 m da sua origem; em deco() o `y` é DESLOCAMENTO da origem
 *  (room.y + y). Com y = -0.15 o centro do letreiro fica a 2,3 m do piso, abaixo do forro de 3 m (antes y = 2.3 punha a
 *  placa a ~4,75 m, em cima do telhado). */
export const SIGN_Y_WALL = -0.15;
export const FLOOR_H = 3;

export const MAP_TYPES = [
  { id: 'dungeon', label: 'Masmorra', icon: '🗝️', desc: 'Salas e corredores de pedra, tochas, baús, armadilhas', cat: 'mapa' },
  { id: 'cave', label: 'Caverna', icon: '🦇', desc: 'Formato orgânico, cristais e cogumelos brilhantes', cat: 'mapa' },
  { id: 'tavern', label: 'Taverna', icon: '🍺', desc: 'Salão com balcão, mesas, lareira e quartos em cima', cat: 'mapa' },
  { id: 'village', label: 'Vila', icon: '🏘️', desc: 'Casas medievais, estradas de terra, poço e mercado', cat: 'mapa' },
  { id: 'forest', label: 'Floresta', icon: '🌲', desc: 'Árvores, trilha, pedras, troncos e relevo', cat: 'mapa' },
  { id: 'city', label: 'Cidade moderna', icon: '🏙️', desc: 'Ruas, calçadas, prédios, postes e carros', cat: 'mapa' },
  { id: 'graveyard', label: 'Cemitério', icon: '🪦', desc: 'Lápides, cerca de ferro, mausoléu e névoa', cat: 'mapa' },
  { id: 'camp', label: 'Acampamento', icon: '🏕️', desc: 'Barracas ao redor da fogueira na floresta', cat: 'mapa' },
];

export const HOUSE_STYLES = [{ id: 'medieval', label: 'Medieval' }, { id: 'modern', label: 'Moderna' }];
export const HOUSE_MATERIALS = [
  { id: 'wood', label: 'Madeira' }, { id: 'stone', label: 'Pedra' }, { id: 'brick', label: 'Tijolo' },
  { id: 'plaster', label: 'Reboco' }, { id: 'concrete', label: 'Concreto' }, { id: 'metal', label: 'Metal' },
];
export const ROOF_STYLES = [{ id: 'gable', label: 'Duas águas' }, { id: 'hip', label: 'Quatro águas' }, { id: 'flat', label: 'Laje (plano)' }, { id: 'shed', label: 'Uma água' }, { id: 'none', label: 'Sem telhado' }];
export const MAP_SIZES = [{ id: 'small', label: 'Pequeno' }, { id: 'medium', label: 'Médio' }, { id: 'large', label: 'Grande' }];

export const FOOT = { planks: 'wood', parquet: 'wood', wood: 'wood', carpet: 'carpet', tiles: 'tile', stone: 'stone', cobblestone: 'stone', concrete: 'stone', marble: 'tile', dirt: 'dirt', asphalt: 'stone', rock: 'stone', grass: 'grass', gravel: 'gravel', sand: 'sand', metal: 'metal', plaster: 'stone', brick: 'stone', wallpaper: 'stone' };

// Tamanho aproximado dos itens do pacote: [largura, profundidade (m), alto (bloqueia janela), nome, colisão]
const PACK = {
  sofa: [2.0, 0.9, 0, 'Sofá'], armchair: [0.9, 0.9, 0, 'Poltrona'], 'coffee-table': [1.1, 0.6, 0, 'Mesa de centro', 'none'],
  'tv-stand': [1.6, 0.5, 0, 'Rack com TV'], 'desk-office': [1.4, 0.7, 0, 'Escrivaninha'], 'office-chair': [0.6, 0.6, 0, 'Cadeira de escritório', 'none'],
  'bookshelf-modern': [1.0, 0.4, 1, 'Estante'], 'bed-double': [1.6, 2.1, 0, 'Cama de casal'], 'bed-single': [1.0, 2.0, 0, 'Cama de solteiro'],
  nightstand: [0.5, 0.45, 0, 'Criado-mudo'], 'wardrobe-modern': [1.4, 0.6, 1, 'Guarda-roupa'], 'dining-table': [1.8, 0.9, 0, 'Mesa de jantar'],
  'chair-modern': [0.5, 0.5, 0, 'Cadeira', 'none'], fridge: [0.8, 0.75, 1, 'Geladeira'], stove: [0.7, 0.65, 0, 'Fogão'],
  'kitchen-counter': [1.2, 0.65, 0, 'Bancada'], bathtub: [1.7, 0.8, 0, 'Banheira'], toilet: [0.45, 0.7, 0, 'Vaso sanitário'],
  'sink-bathroom': [0.6, 0.5, 0, 'Pia'], 'floor-lamp': [0.4, 0.4, 0, 'Luminária de chão', 'none'], 'potted-plant': [0.5, 0.5, 0, 'Vaso de planta', 'none'],
  'crate-wood': [0.8, 0.8, 0, 'Caixote'], 'barrel-wine': [0.7, 0.7, 0, 'Barril'], cart: [1.4, 2.4, 0, 'Carroça'], well: [1.8, 1.8, 0, 'Poço'],
  campfire: [1.2, 1.2, 0, 'Fogueira', 'none'], anvil: [0.8, 0.5, 0, 'Bigorna'], 'bookshelf-old': [1.2, 0.45, 1, 'Estante antiga'],
  'bed-medieval': [1.5, 2.1, 0, 'Cama'], 'wardrobe-old': [1.3, 0.6, 1, 'Armário'], throne: [1.0, 1.0, 1, 'Trono'], 'table-long': [2.4, 1.0, 0, 'Mesa comprida'],
  'bench-wood': [2.0, 0.4, 0, 'Banco', 'none'], stool: [0.4, 0.4, 0, 'Banquinho', 'none'], 'chair-wood': [0.5, 0.5, 0, 'Cadeira', 'none'],
  candle: [0.2, 0.2, 0, 'Vela', 'none'], candelabra: [0.45, 0.45, 0, 'Candelabro', 'none'], 'torch-wall': [0.3, 0.2, 0, 'Tocha de parede', 'none'], 'lantern-post': [0.5, 0.4, 1, 'Poste com lampião'],
  chandelier: [1.0, 1.0, 0, 'Lustre', 'none'], banner: [1.0, 0.1, 1, 'Estandarte', 'none'], 'weapon-rack': [1.2, 0.4, 1, 'Suporte de armas'],
  'hay-bale': [1.2, 0.8, 0, 'Fardo de feno'], 'market-stall': [2.5, 1.5, 1, 'Barraca de mercado'], statue: [1.0, 1.0, 1, 'Estátua'],
  cauldron: [0.8, 0.8, 0, 'Caldeirão'], cage: [1.2, 1.2, 1, 'Jaula'], altar: [1.6, 0.9, 0, 'Altar'], rug: [2.0, 3.0, 0, 'Tapete', 'none'],
  tent: [2.6, 3.0, 1, 'Barraca'], sack: [0.5, 0.5, 0, 'Saco', 'none'], keg: [0.6, 0.6, 0, 'Barril de chope'], 'tavern-bar': [3.0, 0.8, 0, 'Balcão'],
  rock: [0.8, 0.8, 0, 'Pedra'], boulder: [2.0, 2.0, 1, 'Rochedo'], 'rock-cluster': [1.6, 1.6, 0, 'Pedras'], log: [2.5, 0.6, 0, 'Tronco caído'],
  stump: [0.7, 0.7, 0, 'Toco'], bush: [1.2, 1.2, 0, 'Arbusto', 'none'], flowers: [0.8, 0.8, 0, 'Flores', 'none'], mushroom: [0.4, 0.4, 0, 'Cogumelo', 'none'],
  'mushroom-glow': [0.6, 0.6, 0, 'Cogumelo luminoso', 'none'], crystal: [0.8, 0.8, 1, 'Cristal'], tombstone: [0.7, 0.3, 0, 'Lápide'],
  'tombstone-cross': [0.6, 0.3, 0, 'Lápide com cruz'], coffin: [0.8, 2.0, 0, 'Caixão'], 'cross-wood': [0.6, 0.2, 0, 'Cruz de madeira', 'none'],
  'skull-pile': [0.9, 0.9, 0, 'Pilha de crânios', 'none'], 'ritual-circle': [3.0, 3.0, 0, 'Círculo ritual', 'none'], 'blood-pool': [1.5, 1.5, 0, 'Poça de sangue', 'none'],
  'pillar-stone': [0.9, 0.9, 1, 'Pilar de pedra'], 'pillar-broken': [0.9, 0.9, 0, 'Pilar quebrado'], sarcophagus: [1.0, 2.2, 0, 'Sarcófago'],
  'treasure-pile': [1.4, 1.4, 0, 'Tesouro'], brazier: [0.7, 0.7, 0, 'Braseiro'], 'prison-bars': [2.0, 0.15, 1, 'Grades'], 'fence-iron': [2.0, 0.1, 0, 'Grade de ferro'],
  'modern-car': [1.9, 4.4, 0, 'Carro'], 'car-wreck': [1.9, 4.4, 0, 'Carro abandonado'], streetlight: [0.4, 0.4, 1, 'Poste'], 'traffic-cone': [0.4, 0.4, 0, 'Cone', 'none'], 'bench-park': [1.8, 0.6, 0, 'Banco de praça'],
  'trash-can': [0.6, 0.6, 0, 'Lixeira'], dumpster: [2.0, 1.2, 1, 'Caçamba'], 'fire-hydrant': [0.4, 0.4, 0, 'Hidrante'], 'ceiling-lamp': [0.5, 0.5, 0, 'Luminária', 'none'],
  // demais itens do pacote 1 usados pelos geradores
  'hospital-bed': [1.0, 2.1, 0, 'Maca hospitalar'], stretcher: [0.6, 1.9, 0, 'Maca dobrável'], wheelchair: [0.7, 0.9, 0, 'Cadeira de rodas'],
  whiteboard: [1.8, 0.1, 0, 'Quadro branco', 'none'], 'server-rack': [0.7, 1.0, 1, 'Rack de servidores'], 'washing-machine': [0.65, 0.65, 0, 'Máquina de lavar'],
  shower: [0.9, 0.9, 1, 'Box de chuveiro'], 'sink-kitchen': [1.0, 0.65, 0, 'Pia de cozinha'], microwave: [0.5, 0.4, 0, 'Micro-ondas', 'none'],
  'vending-machine': [1.0, 0.85, 1, 'Máquina de lanches'], mannequin: [0.5, 0.5, 0, 'Manequim'], bones: [1.2, 1.2, 0, 'Ossos', 'none'],
  'body-bag': [0.7, 2.0, 0, 'Saco de cadáver', 'none'], 'old-tv-static': [0.6, 0.5, 0, 'TV chiando'], 'blood-splatter': [1.2, 1.2, 0, 'Respingo de sangue', 'none'],
  'occult-symbol': [2.0, 2.0, 0, 'Símbolo oculto', 'none'], 'chains-hanging': [0.6, 0.6, 0, 'Correntes', 'none'], 'candles-ritual': [0.8, 0.8, 0, 'Velas rituais', 'none'],
  'armor-stand': [0.7, 0.6, 1, 'Armadura'], 'shelf-potions': [1.2, 0.4, 1, 'Prateleira de poções'], pottery: [0.5, 0.5, 0, 'Ânfora'],
  'filing-cabinet': [0.5, 0.65, 1, 'Arquivo de aço'], locker: [1.2, 0.5, 1, 'Armário vestiário'], computer: [0.6, 0.4, 0, 'Computador', 'none'],
  'plastic-crate': [0.6, 0.4, 0, 'Caixote plástico'], 'iron-maiden': [0.9, 0.8, 1, 'Dama de ferro'], 'torture-table': [1.0, 2.1, 0, 'Mesa de tortura'],
  'cage-hanging': [0.8, 0.8, 0, 'Gaiola pendurada', 'none'], 'grave-dirt': [1.0, 2.0, 0, 'Cova', 'none'], 'stove-old': [1.0, 0.8, 0, 'Fogão a lenha'],
  // pacote 2 (engine/assetPack2.js) — energia
  'light-switch': [0.12, 0.05, 0, 'Interruptor', 'none'], 'breaker-panel': [0.5, 0.15, 0, 'Quadro de disjuntores', 'none'], 'ceiling-panel': [1.2, 0.6, 0, 'Luminária de teto', 'none'],
  // móveis com portas/gavetas
  dresser: [1.0, 0.5, 0, 'Cômoda'], 'kitchen-cabinet': [0.8, 0.6, 1, 'Armário de cozinha'], closet: [1.8, 0.65, 1, 'Roupeiro'],
  'display-fridge': [1.4, 0.75, 1, 'Expositor refrigerado'], 'chest-drawers-old': [1.1, 0.5, 0, 'Cômoda antiga'], 'cupboard-old': [1.2, 0.5, 1, 'Guarda-louça'],
  'medical-cabinet': [1.0, 0.45, 1, 'Armário de medicamentos'], 'freezer-chest': [1.6, 0.8, 0, 'Freezer horizontal'],
  // hospital
  'iv-stand': [0.5, 0.5, 0, 'Suporte de soro', 'none'], 'heart-monitor': [0.5, 0.45, 0, 'Monitor cardíaco'], 'privacy-curtain': [2.0, 0.1, 1, 'Cortina hospitalar', 'none'],
  'reception-desk': [2.4, 0.9, 0, 'Balcão de recepção'], 'waiting-chairs': [2.0, 0.6, 0, 'Cadeiras de espera'], 'operating-table': [0.8, 2.0, 0, 'Mesa cirúrgica'],
  'surgical-lamp': [0.8, 0.8, 0, 'Foco cirúrgico', 'none'], 'xray-viewer': [0.9, 0.08, 0, 'Negatoscópio', 'none'],
  // escola e biblioteca
  'school-desk': [0.7, 0.6, 0, 'Carteira escolar'], 'teacher-desk': [1.4, 0.7, 0, 'Mesa do professor'], chalkboard: [3.0, 0.1, 0, 'Lousa', 'none'], globe: [0.4, 0.4, 0, 'Globo', 'none'],
  'library-shelf': [2.0, 0.6, 1, 'Estante dupla'], 'reading-table': [1.8, 1.0, 0, 'Mesa de leitura'], 'card-catalog': [0.9, 0.5, 0, 'Fichário'],
  // açougue e mercado
  'meat-counter': [2.0, 0.9, 0, 'Balcão de carnes'], 'meat-hooks': [1.6, 0.5, 0, 'Ganchos de carne'], 'butcher-block': [0.9, 0.6, 0, 'Cepo de açougueiro'],
  'grocery-shelf': [2.0, 0.9, 1, 'Gôndola'], 'produce-stand': [1.6, 1.0, 0, 'Banca de hortifrúti'], 'checkout-counter': [1.8, 0.8, 0, 'Caixa'],
  'shopping-cart': [0.6, 0.9, 0, 'Carrinho de compras', 'none'],
  // shopping, lojas, cabeleireiro
  'mall-fountain': [3.0, 3.0, 0, 'Fonte'], kiosk: [2.0, 1.2, 0, 'Quiosque'], 'store-sign': [2.0, 0.1, 0, 'Letreiro', 'none'],
  'clothes-rack': [1.4, 0.6, 0, 'Arara de roupas'], 'shoe-shelf': [1.2, 0.4, 1, 'Prateleira de sapatos'], 'fitting-room': [1.2, 1.2, 1, 'Provador'],
  'jewelry-case': [1.6, 0.7, 0, 'Vitrine de joias'], 'weapon-display': [1.6, 0.7, 0, 'Vitrine de armas'], 'shop-counter': [1.8, 0.8, 0, 'Balcão da loja'],
  'barber-chair': [0.8, 0.9, 0, 'Cadeira de barbeiro'], 'barber-station': [1.2, 0.4, 0, 'Bancada com espelho'], 'hair-wash': [0.8, 1.2, 0, 'Lavatório de cabelo'],
  // restaurantes
  'restaurant-table': [1.2, 0.8, 0, 'Mesa de restaurante'], 'round-table': [1.6, 1.6, 0, 'Mesa redonda'], 'low-table': [1.4, 0.9, 0, 'Mesa baixa'],
  'floor-cushion': [0.5, 0.5, 0, 'Almofada', 'none'], 'paper-lantern': [0.5, 0.5, 0, 'Lanterna de papel', 'none'], 'sushi-bar': [3.0, 0.9, 0, 'Balcão de sushi'],
  'pizza-oven': [1.6, 1.4, 0, 'Forno de pizza'], 'wine-rack': [1.2, 0.4, 1, 'Adega'], churrasqueira: [1.8, 0.8, 0, 'Churrasqueira'],
  'buffet-counter': [2.6, 0.9, 0, 'Buffet'], hookah: [0.4, 0.4, 0, 'Narguilé', 'none'], 'papel-picado': [2.5, 0.05, 0, 'Bandeirinhas', 'none'],
  'cactus-pot': [0.5, 0.5, 0, 'Cacto em vaso', 'none'], bonsai: [0.5, 0.4, 0, 'Bonsai', 'none'], noren: [1.2, 0.05, 0, 'Noren', 'none'],
  'bar-counter': [2.4, 0.8, 0, 'Balcão do bar'], 'barber-pole': [0.3, 0.2, 0, 'Poste de barbearia', 'none'], 'commercial-stove': [1.4, 0.8, 0, 'Fogão industrial'], 'prep-table': [1.6, 0.7, 0, 'Bancada inox'],
  'commercial-sink': [1.2, 0.6, 0, 'Pia inox'], 'menu-board': [1.2, 0.05, 0, 'Cardápio', 'none'], 'neon-sign': [1.4, 0.06, 0, 'Letreiro neon', 'none'],
  // terror
  'broken-furniture': [1.4, 1.0, 0, 'Móveis quebrados'], 'debris': [1.6, 1.6, 0, 'Escombros', 'none'], 'hanging-body': [0.6, 0.6, 0, 'Corpo pendurado', 'none'],
  'wall-writing': [2.0, 0.05, 0, 'Escrita na parede', 'none'], 'creepy-doll': [0.3, 0.3, 0, 'Boneca macabra', 'none'], 'note-paper': [0.3, 0.3, 0, 'Bilhete', 'none'],
  'key-item': [0.2, 0.2, 0, 'Chave', 'none'], 'boarded-window': [1.4, 0.1, 0, 'Janela tapada', 'none'],
  // pacote G v4: recipientes, energia
  safe: [0.7, 0.65, 0, 'Cofre'], tansu: [1.0, 0.45, 0, 'Tansu (cômoda japonesa)'], 'supply-crate': [1.0, 0.7, 0, 'Caixa de suprimentos'], 'tool-cabinet': [0.9, 0.5, 1, 'Armário de ferramentas'],
  generator: [1.5, 0.9, 0, 'Gerador a diesel'], 'fuse-cylinder': [0.2, 0.2, 0, 'Cilindro de energia', 'none'],
  // V5 (93): fogo que acende/apaga (build/assetsFire.js)
  fireplace: [2.0, 1.0, 1, 'Lareira de pedra'], 'fireplace-modern': [1.9, 0.62, 1, 'Lareira moderna'], bonfire: [2.2, 2.2, 0, 'Fogueira grande'], 'fire-pit': [1.1, 1.1, 0, 'Fogueira de quintal'],
};

/** Móveis que abrem (portas/gavetas/tampas) e guardam itens → interact.type 'storage' + inventory (§3.1).
 *  loot = tabela de conteúdo (build/loot.js) quando difere do tipo. */
export const FURNITURE = {
  'wardrobe-modern': { kind: 'wardrobe', hide: true, clothes: true }, 'wardrobe-old': { kind: 'wardrobe', hide: true, clothes: true },
  closet: { kind: 'wardrobe', hide: true, clothes: true }, locker: { kind: 'locker', hide: true },
  fridge: { kind: 'fridge' }, 'display-fridge': { kind: 'fridge' }, 'freezer-chest': { kind: 'freezer' },
  nightstand: { kind: 'drawer' }, dresser: { kind: 'drawer', clothes: true, loot: 'wardrobe' }, 'chest-drawers-old': { kind: 'drawer', clothes: true },
  'filing-cabinet': { kind: 'drawer', loot: 'documents' }, 'kitchen-counter': { kind: 'cabinet' }, 'kitchen-cabinet': { kind: 'cabinet' },
  'cupboard-old': { kind: 'cabinet' }, 'medical-cabinet': { kind: 'cabinet', loot: 'medical' }, coffin: { kind: 'coffin', hide: true }, sarcophagus: { kind: 'coffin', hide: true },
  microwave: { kind: 'microwave' }, 'washing-machine': { kind: 'washer' }, stove: { kind: 'oven' }, 'trash-can': { kind: 'bin' }, dumpster: { kind: 'bin', hide: true },
  safe: { kind: 'safe' }, tansu: { kind: 'drawer', clothes: true }, 'supply-crate': { kind: 'crate' }, 'tool-cabinet': { kind: 'cabinet', loot: 'crate' },
};
export const FURNITURE_LABELS = { wardrobe: 'Guarda-roupa', locker: 'Armário', fridge: 'Geladeira', freezer: 'Freezer', drawer: 'Gavetas', cabinet: 'Armário', coffin: 'Caixão', microwave: 'Micro-ondas', washer: 'Máquina de lavar', oven: 'Forno', bin: 'Lixeira', safe: 'Cofre', crate: 'Caixa' };

/** V6 (2): mesas com louça/comida no próprio modelo (params.set = false tira) — ver Furnisher.tableSet. */
export const TABLEWARE = new Set(['restaurant-table', 'round-table', 'low-table', 'table-long']);
// V9 (3.1): altura real do tampo de cada mesa (medida na malha): louça e comida ficam em cima, não dentro
export const TABLE_TOP = { 'restaurant-table': 0.79, 'round-table': 0.79, 'low-table': 0.38, 'table-long': 0.8, 'dining-table': 0.78, 'bistro-table': 0.75, 'uc-checker-table': 0.755 };
export const tableTopY = (id, p = null) => (id === 'low-table' && p?.style === 'arab' ? 0.41 : TABLE_TOP[id] ?? 0.76);

/** Aparelhos que dependem de energia (o circuito do cômodo liga/desliga o brilho). */
export const POWERED = new Set(['tv-stand', 'floor-lamp', 'ceiling-lamp', 'ceiling-panel', 'fridge', 'display-fridge', 'freezer-chest', 'computer', 'microwave',
  'washing-machine', 'server-rack', 'vending-machine', 'heart-monitor', 'surgical-lamp', 'xray-viewer', 'neon-sign', 'old-tv-static', 'checkout-counter', 'stove', 'commercial-stove', 'kiosk', 'store-sign', 'mall-fountain']);

/** Comidas e bebidas (prop pack:food-*). `portions` = mordidas/goles até acabar (ver mods/food.js). */
export const FOOD = {
  'food-steak': { label: 'Bife com fritas', portions: 4, steam: true }, 'food-roast-chicken': { label: 'Frango assado', portions: 6, steam: true },
  'food-pizza': { label: 'Pizza', portions: 8, steam: true }, 'food-pasta': { label: 'Espaguete ao sugo', portions: 3, steam: true },
  'food-sushi': { label: 'Sushi', portions: 8 }, 'food-ramen': { label: 'Lámen', portions: 3, steam: true },
  'food-dumplings': { label: 'Dim sum', portions: 6, steam: true }, 'food-tacos': { label: 'Tacos', portions: 3 },
  'food-feijoada': { label: 'Feijoada', portions: 4, steam: true }, 'food-churrasco': { label: 'Espetos de churrasco', portions: 5, steam: true },
  'food-kebab': { label: 'Kebab com homus', portions: 3 }, 'food-soup': { label: 'Sopa', portions: 3, steam: true },
  'food-stew': { label: 'Ensopado', portions: 4, steam: true }, 'food-burger': { label: 'Hambúrguer', portions: 3 },
  'food-bread': { label: 'Pão rústico', portions: 4 }, 'food-cake': { label: 'Bolo', portions: 8 }, 'food-fruit': { label: 'Fruteira', portions: 6 },
  'food-feast': { label: 'Leitão assado', portions: 10, steam: true }, 'food-coffee': { label: 'Café', portions: 2, drink: true, steam: true },
  'food-tea': { label: 'Chá', portions: 2, drink: true, steam: true }, 'food-wine': { label: 'Taça de vinho', portions: 2, drink: true, alcohol: true },
  'food-beer': { label: 'Caneca de cerveja', portions: 3, drink: true, alcohol: true }, 'food-water': { label: 'Copo d’água', portions: 2, drink: true },
};
for (const [id, f] of Object.entries(FOOD)) PACK[id] = [f.label === 'Leitão assado' ? 0.9 : 0.35, f.label === 'Leitão assado' ? 0.6 : 0.35, 0, f.label, 'none'];

/**
 * V5 (56): veículos de verdade (sistema de veículos, primitivas 'veh:*' de vehicles/catalog.js) — dirigir,
 * abastecer, porta-malas, chave… Os carros "de enfeite" do pacote 1 (pack:modern-car, car-wreck, van…) saíram
 * dos geradores e do catálogo. tipo → [nome, PV, [largura, comprimento], superfície, cor padrão]
 */
export const VEHICLE_KINDS = {
  sedan: ['Sedã', 120, [1.9, 4.8], 'metal', '#7a1c22'], hatch: ['Hatch', 120, [1.85, 4.15], 'metal', '#2a4f8a'],
  sports: ['Esportivo', 120, [1.95, 4.5], 'metal', '#d8a51c'], suv: ['SUV', 160, [2.0, 4.85], 'metal', '#1f2a33'],
  pickup: ['Picape', 160, [2.0, 5.4], 'metal', '#5a6b3a'], van: ['Van', 160, [2.05, 5.3], 'metal', '#e8e8e4'],
  police: ['Viatura policial', 120, [1.9, 4.8], 'metal', '#f4f4f2'], taxi: ['Táxi', 120, [1.9, 4.8], 'metal', '#f2c21b'],
  motorcycle: ['Moto', 60, [0.8, 2.2], 'metal', '#b3151d'], bicycle: ['Bicicleta', 25, [0.6, 1.8], 'metal', '#1f7a46'],
  truck: ['Caminhão baú', 320, [2.6, 8.6], 'metal', '#f2f2ee'], cart: ['Carroça', 80, [1.8, 5.6], 'wood', null],
  carriage: ['Carruagem', 130, [2.1, 7.2], 'wood', '#1c2a22'],
};
for (const [k, v] of Object.entries(VEHICLE_KINDS)) PACK['veh:' + k] = [v[2][0], v[2][1], 0, v[0]];
export const CAR_COLORS = ['#7a1c22', '#2a4f8a', '#1f2a33', '#e8e8e4', '#c9ccd1', '#5a6b3a', '#d8a51c', '#3a3d42', '#8a2be2', '#0f5e4a', '#b5651d', '#f2f2ee'];

/** Entidade de veículo utilizável (sem groupId: não é parte da construção). o: { name, color, params, vehicle, level } */
export function vehicleEntity(kind, pos, rot = 0, o = {}) {
  const v = VEHICLE_KINDS[kind] || VEHICLE_KINDS.sedan;
  const id = VEHICLE_KINDS[kind] ? kind : 'sedan';
  const params = { ...(id === 'cart' ? { animal: 'donkey' } : {}), ...(o.color || v[4] ? { color: o.color || v[4] } : {}), ...(o.params || {}) };
  return createEntity('prop', {
    name: o.name || v[0], primitive: 'veh:' + id, params, position: pos.map(r3), rotation: [0, r3(rot), 0], scale: [1, 1, 1],
    collider: 'box', surface: v[3], level: o.level ?? 0, noCompanions: true,
    interact: { type: 'vehicle', state: 'closed', hp: v[1], maxHp: v[1] },
    ...(o.vehicle ? { vehicle: o.vehicle } : {}),
  });
}
/** Carro sorteado para estacionar na rua (moderno). */
export function pickCar(R) {
  const k = R.pick(['sedan', 'sedan', 'hatch', 'hatch', 'suv', 'pickup', 'van', 'taxi', 'sports', 'police', 'motorcycle']);
  return { kind: k, color: k === 'police' || k === 'taxi' ? null : R.pick(CAR_COLORS) };
}

/**
 * V5 (93): fogo que acende e apaga — a luz e as chamas (criadas pelo gerador) viram companheiras do objeto
 * (companionOf + deslocamento local), e o objeto ganha interact 'fire' (server/mods/fires.js).
 */
export function linkFire(prop, ...parts) {
  if (!prop) return prop;
  prop.id ||= uid('e');
  const it = prop.interact || {};
  prop.interact = { ...it, type: 'fire', state: it.type === 'fire' ? it.state : 'on', cook: true };
  const [px, py, pz] = prop.position, ry = prop.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
  for (const it of parts) {
    if (!it?.position) continue;
    const dx = it.position[0] - px, dy = it.position[1] - py, dz = it.position[2] - pz;
    it.companionOf = prop.id;
    it.companionOffset = [r3(dx * c - dz * s), r3(dy), r3(dx * s + dz * c)];
  }
  return prop;
}
/** Lareira (de pedra ou moderna) encostada numa parede do cômodo, com luz e chamas ligadas; senão braseiro. */
function placeHearth(F, B, room, { modern = false, fallback = 'brazier' } = {}) {
  const id = modern ? 'fireplace-modern' : 'fireplace';
  let s = F.wallItem(id), kind = id;
  if (!s && fallback) { s = F.wallItem(fallback); kind = fallback; }
  if (!s) return null;
  const fx = Math.sin(s.rot), fz = Math.cos(s.rot);
  const at = (d, y) => [s.x + fx * d, room.y + y, s.z + fz * d];
  const L = room.level;
  let lt, em;
  if (kind === 'fireplace') { lt = B.light(...at(0.55, 0.6), { kelvin: 1900, intensity: 5.5, distance: 10, animation: 'flicker', level: L, name: 'Lareira', castShadow: true }); em = B.emitter(...at(0.0, 0.16), { size: [0.5, 0.75, 0.5], intensity: 0.75, level: L, name: 'Fogo da lareira' }); }
  else if (kind === 'fireplace-modern') { lt = B.light(...at(0.5, 0.65), { kelvin: 2100, intensity: 4.5, distance: 9, animation: 'flicker', level: L, name: 'Lareira' }); em = B.emitter(...at(0.05, 0.5), { size: [0.4, 0.36, 0.4], intensity: 0.6, level: L, name: 'Fogo da lareira' }); }
  else { lt = B.light(s.x, room.y + 1.2, s.z, { kelvin: 1800, intensity: 5, distance: 8, animation: 'flicker', level: L, name: 'Braseiro', castShadow: true }); em = B.emitter(s.x, room.y + 0.95, s.z, { size: [0.4, 0.6, 0.4], intensity: 0.55, level: L }); }
  s.ents.push(lt, em);
  linkFire(s.ents[0], lt, em);
  return s;
}

/** Construções extras registradas por outros arquivos (build/church.js → church) para vilas e cidades. */
export const EXTRA_BUILDINGS = {};

/** Outros módulos (estabelecimentos, terror) podem acrescentar tamanhos de itens. */
export function registerFootprints(obj) { Object.assign(PACK, obj); }

// ------------------------------------------------------------------ utilidades
function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.floor(seed) >>> 0;
  let h = 2166136261;
  for (const ch of String(seed ?? '1')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function makeRng(seed) {
  const r = seededRandom(hashSeed(seed));
  const R = {
    next: r,
    range: (a, b) => a + (b - a) * r(),
    int: (a, b) => a + Math.floor(r() * (b - a + 1)),
    pick: arr => arr[Math.floor(r() * arr.length)],
    chance: p => r() < p,
    shuffle: arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  };
  return R;
}
export const r3 = n => Math.round(n * 1000) / 1000;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const snapTo = (v, s = 1.5) => Math.round(v / s) * s;
export const overlap = (a, b, m = 0) => a.x0 < b.x1 - m && a.x1 > b.x0 + m && a.z0 < b.z1 - m && a.z1 > b.z0 + m;
export const floorName = L => (L === 0 ? 'térreo' : `${L}º andar`);

/** Contorno (AABB) de um item girado: { x0,x1,z0,z1 }. */
export function itemBox(id, x, z, rot = 0, pad = 0) {
  const m = PACK[id] || [0.8, 0.8];
  const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
  const hw = (m[0] * c + m[1] * s) / 2 + pad, hd = (m[0] * s + m[1] * c) / 2 + pad;
  return { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd };
}

/** Ocupação 2D simples para objetos soltos nos mapas (evita objetos uns dentro dos outros). */
export class Occupancy {
  constructor() { this.boxes = []; }
  free(box, m = 0.05) { return !this.boxes.some(b => overlap(box, b, -m)); }
  add(box) { this.boxes.push(box); return box; }
  /** Tenta reservar o item; retorna true se coube. */
  take(id, x, z, rot = 0, pad = 0.15) { const b = itemBox(id, x, z, rot, pad); if (!this.free(b)) return false; this.add(b); return true; }
}

/** Cria entidades em coordenadas locais e converte para o mundo (origem + rotação + altura base). */
export class Builder {
  constructor({ groupId = null, origin = [0, 0], rotation = 0, baseY = 0, theme = null } = {}) {
    this.groupId = groupId;
    this.theme = theme; // conteúdo dos móveis (build/loot.js): modern|medieval|horror|japan|cyber
    this.ox = origin[0] || 0;
    this.oz = origin[1] || 0;
    this.th = (rotation || 0) * Math.PI / 180;
    this.c = Math.cos(this.th);
    this.s = Math.sin(this.th);
    this.baseY = baseY;
    this.ents = [];
  }
  P(x, z) { return [r3(this.ox + x * this.c + z * this.s), r3(this.oz - x * this.s + z * this.c)]; }
  V(x, y, z) { const [X, Z] = this.P(x, z); return [X, r3(y + this.baseY), Z]; }
  R(rot) { return r3(rot + this.th); }
  _g(o) { if (this.groupId) o.groupId = this.groupId; return o; }
  push(e) { this.ents.push(e); return e; }
  /** Remove entidades (reparo de passagem bloqueada). */
  remove(list) { const s = new Set(list); this.ents = this.ents.filter(e => !s.has(e)); }
  wall(a, b, o = {}) {
    const by = (o.bottom || 0) + this.baseY;
    return this.push(createEntity('wall', this._g({ name: o.name || 'Parede', a: this.P(...a), b: this.P(...b), bottom: r3(by), height: o.height ?? FLOOR_H, thickness: o.thickness ?? 0.2, material: o.material || 'plaster', color: o.color || '#ffffff', level: o.level ?? 0, render: o.render !== false, ...(o.extra || {}) })));
  }
  door(a, b, o = {}) {
    const dt = o.doorType || this.doorType || null;
    return this.push(createEntity('door', this._g({ name: o.name || 'Porta', a: this.P(...a), b: this.P(...b), height: o.height ?? 2.2, thickness: 0.08, state: o.state || 'closed', swing: o.swing ?? 1, color: o.color || '#7a5230', level: o.level ?? 0, bottom: r3((o.level ?? 0) * FLOOR_H + this.baseY), ...(dt ? { doorType: dt } : {}), ...(o.slide ? { slide: o.slide } : {}), ...(o.extra || {}) })));
  }
  window(a, b, o = {}) {
    return this.push(createEntity('window', this._g({ name: o.name || 'Janela', a: this.P(...a), b: this.P(...b), sill: o.sill ?? 0.9, height: o.height ?? 1.2, curtains: !!o.curtains, color: o.color || '#5b4a3a', level: o.level ?? 0, bottom: r3((o.level ?? 0) * FLOOR_H + this.baseY), ...(o.extra || {}) })));
  }
  prop(primitive, x, y, z, rot = 0, o = {}) {
    return this.push(createEntity('prop', this._g({
      name: o.name || 'Objeto', primitive, params: o.params || {}, position: this.V(x, y, z), rotation: [0, this.R(rot), 0],
      scale: o.scale || [1, 1, 1], collider: o.collider || 'box', level: o.level ?? 0, noCompanions: true,
      ...(o.surface ? { surface: o.surface } : {}), ...(o.extra || {}),
    })));
  }
  /** Item do pacote; móveis que abrem viram 'storage', aparelhos recebem o circuito, comida recebe porções. */
  item(id, x, y, z, rot, o = {}) {
    const meta = PACK[id] || [1, 1, 0, id];
    const extra = { ...(o.extra || {}) };
    const fm = FURNITURE[id];
    if (fm && o.storage !== false && !extra.interact) {
      extra.interact = { type: 'storage', state: 'closed', furniture: fm.kind, ...(fm.hide ? { hideSpot: true } : {}), ...(fm.clothes ? { clothes: true } : {}), ...(o.locked ? { locked: true } : {}) };
      // inventário (contrato §3.1): geladeira com comida, guarda-roupa com roupas… o mestre edita os espaços
      if (!extra.inventory) {
        const theme = o.theme || this.theme || 'modern';
        extra.inventory = { slots: slotsFor(fm.loot || fm.kind), items: o.items || fillLoot(fm.loot || fm.kind, { theme, seed: `${r3(x)},${r3(z)},${r3(y)}`, id, extra: o.addItems || [] }) };
      }
    }
    if (o.circuit && POWERED.has(id)) { extra.circuit = o.circuit; extra.powered = o.powered !== false; }
    const fd = FOOD[id];
    if (fd && !extra.food) extra.food = { edible: true, drink: !!fd.drink, portions: fd.portions, max: fd.portions, ...(fd.alcohol ? { alcohol: true } : {}) };
    const made = this.prop('pack:' + id, x, y, z, rot, { name: o.name || meta[3], collider: o.collider || meta[4] || 'box', level: o.level, scale: o.scale, params: o.params, surface: o.surface, extra });
    // V8 (2.4a): sacola de lixo portátil ao lado de algumas lixeiras (~1 em 4; determinístico pela posição)
    if (id === 'trash-can' && o.storage !== false && Math.abs(Math.floor((x * 7.13 + z * 3.71) * 100)) % 4 === 0) {
      this.prop('pack:trash-bag', x + 0.55, y, z + 0.1, rot, { name: 'Sacola de lixo', collider: 'none', level: o.level, extra: { inventory: { slots: 6, items: fillLoot('bin', { theme: o.theme || this.theme || 'modern', seed: `${r3(x)},${r3(z)},bag`, id: 'trash-bag' }), name: 'Sacola de lixo', reach: 0.8 } } });
    }
    return made;
  }
  /** V5 (56): veículo de verdade (dirigível, abastece; sem groupId — não é parte da construção). */
  vehicle(kind, x, y, z, rot = 0, o = {}) { return this.push(vehicleEntity(kind, this.V(x, y, z), this.R(rot), o)); }
  light(x, y, z, o = {}) {
    // V7 (U, 2): cyberpunk — luz pontual só no térreo (andares de cima e corredores ficam sem luz real: pesam no shader)
    if (this.theme === 'cyber' && (o.level ?? 0) > 0 && /^Luz do /.test(o.name || '')) return null;
    return this.push(createEntity('light', this._g({
      name: o.name || 'Luz', type: 'point', position: this.V(x, y, z), useKelvin: o.color ? false : true, kelvin: o.kelvin ?? 3200,
      color: o.color || '#ffcc88', intensity: o.intensity ?? 4, distance: o.distance ?? 7, decay: 2, animation: o.animation || 'none',
      animSpeed: o.animSpeed ?? 1, animStrength: o.animStrength ?? 0.5, castShadow: !!o.castShadow, shadowRes: 512, level: o.level ?? 0,
      ...(o.circuit ? { circuit: o.circuit } : {}), ...(o.off ? { off: true } : {}),
    })));
  }
  emitter(x, y, z, o = {}) {
    return this.push(createEntity('emitter', this._g({ name: o.name || 'Fogo', effect: o.effect || 'fire', position: this.V(x, y, z), size: o.size || [0.6, 0.9, 0.6], intensity: o.intensity ?? 0.6, color: o.color || '#ff8a3d', level: o.level ?? 0 })));
  }
  note(x, z, o = {}) {
    return this.push(createEntity('note', this._g({ name: o.name || 'Nota', title: o.title || o.name || 'Nota', text: o.text || '', icon: o.icon || '📜', position: this.V(x, o.y || 0, z), hidden: o.hidden !== false, level: o.level ?? 0 })));
  }
}

// ------------------------------------------------------------------ mobiliário
const MODERN = {
  living: { wall: ['sofa', 'tv-stand', 'bookshelf-modern', 'armchair', 'floor-lamp', 'potted-plant'], center: 'coffee-table', floor: 'parquet' },
  kitchen: { wall: ['fridge', 'stove', 'kitchen-counter', 'sink-kitchen', 'kitchen-cabinet', 'potted-plant'], table: ['dining-table', 'chair-modern', 4], floor: 'tiles' },
  bathroom: { wall: ['bathtub', 'toilet', 'sink-bathroom'], floor: 'tiles' },
  bedroom: { wall: ['bed-double', 'nightstand', 'wardrobe-modern', 'nightstand', 'dresser', 'floor-lamp'], small: ['bed-single', 'nightstand', 'wardrobe-modern'], floor: 'carpet' },
  office: { wall: ['desk-office', 'bookshelf-modern', 'filing-cabinet', 'potted-plant'], floor: 'parquet' },
  lobby: { wall: ['sofa', 'potted-plant', 'armchair', 'potted-plant'], center: 'coffee-table', floor: 'marble' },
  apartment: { wall: ['sofa', 'bed-single', 'kitchen-counter', 'fridge', 'tv-stand', 'wardrobe-modern'], floor: 'parquet' },
  storage: { wall: ['plastic-crate', 'filing-cabinet', 'plastic-crate', 'washing-machine'], floor: 'concrete' },
};
const MEDIEVAL = {
  hall: { wall: ['bookshelf-old', 'weapon-rack', 'chair-wood', 'barrel-wine'], table: ['table-long', 'bench-wood', 2], fire: true, floor: 'planks' },
  kitchen: { wall: ['cauldron', 'cupboard-old', 'crate-wood', 'barrel-wine', 'sack', 'keg'], table: ['table-long', 'stool', 2], floor: 'stone' },
  storage: { wall: ['crate-wood', 'crate-wood', 'barrel-wine', 'sack', 'hay-bale', 'keg', 'crate-wood'], floor: 'planks' },
  bedroom: { wall: ['bed-medieval', 'wardrobe-old', 'chest-drawers-old', 'chair-wood', 'candelabra'], center: 'rug', floor: 'planks' },
  tavern: { wall: ['tavern-bar', 'keg', 'keg', 'barrel-wine', 'bookshelf-old'], tables: 3, fire: true, floor: 'planks' },
};

/** Tipos de cômodo: rótulo, papel na árvore de portas (hub = corredor/sala; leaf = só uma porta), piso e mobília. */
export const ROOM_TYPES = {
  living: { label: 'Sala', hub: true }, kitchen: { label: 'Cozinha', hub: true }, bathroom: { label: 'Banheiro', leaf: true, smallWindow: true },
  bedroom: { label: 'Quarto', leaf: true }, office: { label: 'Escritório', leaf: true }, lobby: { label: 'Recepção', hub: true },
  apartment: { label: 'Apartamento' }, hall: { label: 'Salão', hub: true }, storage: { label: 'Depósito', leaf: true },
  tavern: { label: 'Salão da taverna', hub: true }, stairhall: { label: 'Corredor', hub: true, floor: { modern: 'tiles', medieval: 'planks' } },
  corridor: { label: 'Corredor', hub: true, bare: true, floor: { modern: 'tiles', medieval: 'stone' } },
};
/** Estabelecimentos registram tipos de cômodo novos: { label, hub, leaf, floor:{modern,medieval}, furnish(ctx), lights(ctx), windows } */
export function registerRoomType(type, def) { ROOM_TYPES[type] = { ...(ROOM_TYPES[type] || {}), ...def }; }

/**
 * Coloca móveis num cômodo retangular (coords locais do Builder).
 * room = { x0,z0,x1,z1, y, level, insets:{back,front,left,right}, openings:[{side,t0,t1}], windows:[{side,t0,t1}], circuit }
 * Cada item fica registrado (this.items) para o reparo de passagem (ensurePassable).
 */
export class Furnisher {
  constructor(B, room, R) {
    this.B = B; this.room = room; this.R = R;
    const ins = room.insets || { back: 0.1, front: 0.1, left: 0.1, right: 0.1 };
    this.inner = { x0: room.x0 + ins.left, x1: room.x1 - ins.right, z0: room.z0 + ins.back, z1: room.z1 - ins.front };
    this.placed = [];
    this.items = [];
    for (const o of room.openings || []) this.placed.push(this._clearance(o));
  }
  get cx() { return (this.inner.x0 + this.inner.x1) / 2; }
  get cz() { return (this.inner.z0 + this.inner.z1) / 2; }
  get w() { return this.inner.x1 - this.inner.x0; }
  get d() { return this.inner.z1 - this.inner.z0; }
  _clearance(o) {
    const i = this.inner, depth = o.depth ?? 1.1, pad = 0.25;
    if (o.side === 'back') return { x0: o.t0 - pad, x1: o.t1 + pad, z0: i.z0 - 0.5, z1: i.z0 + depth };
    if (o.side === 'front') return { x0: o.t0 - pad, x1: o.t1 + pad, z0: i.z1 - depth, z1: i.z1 + 0.5 };
    if (o.side === 'left') return { x0: i.x0 - 0.5, x1: i.x0 + depth, z0: o.t0 - pad, z1: o.t1 + pad };
    return { x0: i.x1 - depth, x1: i.x1 + 0.5, z0: o.t0 - pad, z1: o.t1 + pad };
  }
  /** Ponto logo dentro do cômodo, na frente de uma abertura. */
  doorPoint(o, inset = 0.5) {
    const i = this.inner, t = (o.t0 + o.t1) / 2;
    if (o.side === 'back') return [t, i.z0 + inset];
    if (o.side === 'front') return [t, i.z1 - inset];
    if (o.side === 'left') return [i.x0 + inset, t];
    return [i.x1 - inset, t];
  }
  fits(box) {
    const i = this.inner;
    if (box.x0 < i.x0 - 0.01 || box.x1 > i.x1 + 0.01 || box.z0 < i.z0 - 0.01 || box.z1 > i.z1 + 0.01) return false;
    return !this.placed.some(p => overlap(box, p, 0.02));
  }
  reserve(box) { this.placed.push(box); return box; }
  /** Cria o item e registra (caixa, entidades) para eventual remoção. */
  _put(id, x, z, rot, box, o = {}) {
    // mobília interna não projeta sombra do sol (o telhado já sombreia): metade das passadas de sombra
    const e = this.B.item(id, x, this.room.y + (o.y || 0), z, rot, { level: this.room.level, circuit: this.room.circuit, ...o, extra: { castShadow: false, ...(o.extra || {}) } });
    const blocking = (PACK[id]?.[4] || 'box') !== 'none' && !o.noBlock;
    const rec = { id, box, ents: [e], blocking, x, z, rot };
    this.items.push(rec);
    return rec;
  }
  /** Contra a parede (lado aleatório), virado para dentro. Retorna { x, z, rot, box, side } ou null. */
  wallSpot(w, d, tall = false, sides = null) {
    const i = this.inner;
    const order = sides || this.R.shuffle(['back', 'front', 'left', 'right']);
    for (const side of order) {
      const horiz = side === 'back' || side === 'front';
      const lo = (horiz ? i.x0 : i.z0) + w / 2 + 0.05, hi = (horiz ? i.x1 : i.z1) - w / 2 - 0.05;
      if (hi < lo) continue;
      const n = Math.floor((hi - lo) / 0.25) + 1;
      const start = Math.floor(this.R.next() * n);
      for (let k = 0; k < n; k++) {
        const t = lo + ((start + k) % n) * 0.25;
        let box;
        if (side === 'back') box = { x0: t - w / 2, x1: t + w / 2, z0: i.z0, z1: i.z0 + d };
        else if (side === 'front') box = { x0: t - w / 2, x1: t + w / 2, z0: i.z1 - d, z1: i.z1 };
        else if (side === 'left') box = { x0: i.x0, x1: i.x0 + d, z0: t - w / 2, z1: t + w / 2 };
        else box = { x0: i.x1 - d, x1: i.x1, z0: t - w / 2, z1: t + w / 2 };
        if (!this.fits(box)) continue;
        if (tall && (this.room.windows || []).some(wn => wn.side === side && wn.t0 < t + w / 2 + 0.1 && wn.t1 > t - w / 2 - 0.1)) continue;
        this.placed.push(box);
        const rot = { back: 0, front: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[side];
        return { x: (box.x0 + box.x1) / 2, z: (box.z0 + box.z1) / 2, rot, box, side };
      }
    }
    return null;
  }
  wallItem(id, o = {}) {
    const m = PACK[id] || [1, 1, 0];
    const s = this.wallSpot(m[0], m[1], !!m[2], o.sides);
    if (!s) return null;
    const rec = this._put(id, s.x, s.z, s.rot, s.box, o);
    return { ...s, rec, ents: rec.ents };
  }
  centerSpot(w, d) {
    const i = this.inner;
    const cx = (i.x0 + i.x1) / 2, cz = (i.z0 + i.z1) / 2;
    const rot90 = (i.z1 - i.z0) > (i.x1 - i.x0) && w > d;
    const ew = rot90 ? d : w, ed = rot90 ? w : d;
    const box = { x0: cx - ew / 2, x1: cx + ew / 2, z0: cz - ed / 2, z1: cz + ed / 2 };
    if (!this.fits(box)) return null;
    this.placed.push(box);
    return { x: cx, z: cz, rot: rot90 ? Math.PI / 2 : 0, box, rot90 };
  }
  centerItem(id, o = {}) {
    const m = PACK[id] || [1, 1, 0];
    const s = this.centerSpot(m[0], m[1]);
    if (!s) return null;
    const rec = this._put(id, s.x, s.z, s.rot, itemBox(id, s.x, s.z, s.rot), o);
    return { ...s, rec, ents: rec.ents };
  }
  /** Item numa posição exata (se couber). pad = folga ao redor reservada. */
  place(id, x, z, rot = 0, o = {}) {
    const box = itemBox(id, x, z, rot, o.pad ?? 0);
    if (!o.force && !this.fits(box)) return null;
    this.placed.push(box);
    const rec = this._put(id, x, z, rot, itemBox(id, x, z, rot), o);
    return { x, z, rot, box, rec, ents: rec.ents };
  }
  /** Decoração sem colisão e sem reservar chão (luminárias de teto, quadros, letreiros…). */
  deco(id, x, z, rot = 0, o = {}) {
    const e = this.B.item(id, x, this.room.y + (o.y || 0), z, rot, { level: this.room.level, circuit: this.room.circuit, ...o, collider: o.collider || 'none', extra: { castShadow: false, ...(o.extra || {}) } });
    this.items.push({ id, box: null, ents: [e], blocking: false });
    return e;
  }
  /** Mesa + assentos ao redor. at = posição opcional {x,z,rot90}. food = ids de comida servida. */
  tableSet(tableId, seatId, n, at = null, o = {}) {
    const tm = PACK[tableId] || [1.6, 0.9];
    let s = at;
    if (!s) s = this.centerSpot(tm[0] + (seatId === 'bench-wood' ? 0 : 0.2), tm[1] + 1.2);
    if (!s) return null;
    const rot = s.rot ?? (s.rot90 ? Math.PI / 2 : 0);
    // V6 (2): mesa cujo modelo já traz louça/comida de enfeite + comida de verdade servida = pratos um dentro do outro
    // (tigelas do giratório, bule e copos da mesa baixa, vela/pratos da mesa de restaurante, canecas da mesa longa)
    const tp = o.food?.length && TABLEWARE.has(tableId) ? { ...(o.tableParams || {}), set: false } : o.tableParams;
    const rec = this._put(tableId, s.x, s.z, rot, itemBox(tableId, s.x, s.z, rot), { params: tp });
    const long = tm[0], short = tm[1];
    const seats = [];
    if (seatId === 'bench-wood') seats.push([0, short / 2 + 0.45, Math.PI], [0, -(short / 2 + 0.45), 0]);
    else if (seatId) {
      const k = Math.max(1, Math.round(n / 2));
      for (let j = 0; j < k; j++) {
        const t = k === 1 ? 0 : -long / 2 + 0.35 + (j / (k - 1)) * (long - 0.7);
        seats.push([t, short / 2 + 0.35, Math.PI], [t, -(short / 2 + 0.35), 0]);
      }
    }
    for (const [lx, lz, lr] of seats.slice(0, Math.max(2, n))) {
      // gira o assento junto com a mesa
      const x = s.rot90 ? s.x + lz : s.x + lx, z = s.rot90 ? s.z - lx : s.z + lz;
      rec.ents.push(this.B.item(seatId, x, this.room.y, z, lr + (s.rot90 ? Math.PI / 2 : 0), { level: this.room.level, params: o.seatParams, extra: { castShadow: false } }));
    }
    if (o.food?.length) {
      const top = TABLE_TOP[tableId] !== undefined ? tableTopY(tableId, tp) : (o.tableTop ?? 0.76); // V9 (3.1)
      o.food.slice(0, 3).forEach((fid, k, arr) => {
        const t = arr.length === 1 ? 0 : -long / 2 + 0.45 + (k / (arr.length - 1)) * (long - 0.9);
        const x = s.rot90 ? s.x : s.x + t, z = s.rot90 ? s.z - t : s.z;
        rec.ents.push(this.B.item(fid, x, this.room.y + top, z, this.R.range(0, 6.28), { level: this.room.level, extra: { castShadow: false } }));
      });
    }
    return { ...s, rec, ents: rec.ents };
  }
  /** Fila de itens iguais (estantes, gôndolas, carteiras) num retângulo. */
  grid(id, { x0, x1, z0, z1, rot = 0, gapX = 0.9, gapZ = 0.9, max = 99, o = {} }) {
    const m = PACK[id] || [1, 1];
    const c = Math.abs(Math.cos(rot)), sn = Math.abs(Math.sin(rot));
    const ew = m[0] * c + m[1] * sn, ed = m[0] * sn + m[1] * c;
    const nx = Math.max(0, Math.floor((x1 - x0 + gapX) / (ew + gapX))), nz = Math.max(0, Math.floor((z1 - z0 + gapZ) / (ed + gapZ)));
    const out = [];
    const sx = (x1 - x0 - (nx * ew + (nx - 1) * gapX)) / 2, sz = (z1 - z0 - (nz * ed + (nz - 1) * gapZ)) / 2;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      if (out.length >= max) return out;
      const x = x0 + sx + ew / 2 + i * (ew + gapX), z = z0 + sz + ed / 2 + j * (ed + gapZ);
      const r = this.place(id, x, z, rot, o);
      if (r) out.push(r);
    }
    return out;
  }
  /** Os pontos de passagem (frente das portas) precisam se ligar e o cômodo não pode ficar entupido. */
  passable(points, r = 0.3, cell = 0.2) {
    const i = this.inner;
    const nx = Math.max(1, Math.ceil((i.x1 - i.x0) / cell)), nz = Math.max(1, Math.ceil((i.z1 - i.z0) / cell));
    const blocked = new Uint8Array(nx * nz);
    const boxes = this.items.filter(it => it.blocking && it.box).map(it => it.box);
    let free = 0;
    for (let k = 0; k < nz; k++) for (let j = 0; j < nx; j++) {
      const x = i.x0 + (j + 0.5) * cell, z = i.z0 + (k + 0.5) * cell;
      let b = x - i.x0 < r - 0.08 || i.x1 - x < r - 0.08 || z - i.z0 < r - 0.08 || i.z1 - z < r - 0.08;
      if (!b) for (const q of boxes) if (x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r) { b = true; break; }
      blocked[k * nx + j] = b ? 1 : 0;
      if (!b) free++;
    }
    const cellOf = ([x, z]) => { const j = clamp(Math.floor((x - i.x0) / cell), 0, nx - 1), k = clamp(Math.floor((z - i.z0) / cell), 0, nz - 1); return k * nx + j; };
    if (!points.length) return true;
    const start = cellOf(points[0]);
    if (blocked[start]) return false;
    const seen = new Uint8Array(nx * nz); seen[start] = 1;
    const st = [start]; let reached = 0;
    while (st.length) {
      const c = st.pop(); reached++;
      const j = c % nx, k = (c / nx) | 0;
      for (const [dj, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const jj = j + dj, kk = k + dk;
        if (jj < 0 || kk < 0 || jj >= nx || kk >= nz) continue;
        const q = kk * nx + jj;
        if (!seen[q] && !blocked[q]) { seen[q] = 1; st.push(q); }
      }
    }
    for (const p of points.slice(1)) if (!seen[cellOf(p)]) return false;
    return reached >= free * 0.6;
  }
  ensurePassable(points) {
    let removed = 0;
    for (let guard = 0; guard < 16; guard++) {
      if (this.passable(points)) return removed;
      let k = -1;
      for (let j = this.items.length - 1; j >= 0; j--) if (this.items[j].blocking) { k = j; break; }
      if (k < 0) return removed;
      const [it] = this.items.splice(k, 1);
      this.B.remove(it.ents);
      removed++;
    }
    return removed;
  }
}

/** Mobília padrão + mínimo garantido (usado também pela planta importada de imagem). */
export function furnishRoom(ctx) { const td = ROOM_TYPES[ctx.type] || {}; if (td.furnish) td.furnish(ctx); else furnishDefault(ctx); ensureFurnished(ctx, td); }

/** Mobília padrão de casas (sala, cozinha, quarto…) por tipo/estilo. */
function furnishDefault(ctx) {
  const { F, B, room, type, style, detail, R } = ctx;
  const set = (style === 'modern' ? MODERN : MEDIEVAL)[type];
  if (!set) return;
  const area = (room.x1 - room.x0) * (room.z1 - room.z0);
  let wall = set.wall;
  if (type === 'bedroom' && set.small && area < 11) wall = set.small;
  const maxWall = detail === 'light' ? 3 : 99;
  if (detail === 'full') {
    if (set.table) F.tableSet(set.table[0], set.table[1], set.table[2], null, { food: style === 'modern' ? (R.chance(0.3) ? ['food-fruit'] : []) : (R.chance(0.4) ? ['food-bread'] : []) });
    if (set.tables) {
      const i = F.inner;
      const w = i.x1 - i.x0, d = i.z1 - i.z0;
      const n = Math.min(set.tables, Math.max(1, Math.floor((w * d) / 14)));
      const menu = ['food-stew', 'food-beer', 'food-bread', 'food-roast-chicken', 'food-wine'];
      for (let k = 0; k < n; k++) {
        const fx = (k + 1) / (n + 1);
        const along = w >= d;
        const x = along ? i.x0 + w * fx : (i.x0 + i.x1) / 2 + 0.6;
        const z = along ? (i.z0 + i.z1) / 2 + 0.6 : i.z0 + d * fx;
        const tm = PACK['table-long'];
        const box = { x0: x - tm[0] / 2, x1: x + tm[0] / 2, z0: z - tm[1] / 2 - 0.9, z1: z + tm[1] / 2 + 0.9 };
        if (!F.fits(box)) continue;
        F.placed.push(box);
        F.tableSet('table-long', 'bench-wood', 2, { x, z, rot: 0, rot90: false }, { food: k < 2 ? [menu[(k * 2) % menu.length], menu[(k * 2 + 1) % menu.length]] : [] });
      }
    }
  }
  let count = 0;
  for (const id of wall) {
    if (count >= maxWall) break;
    const s = F.wallItem(id);
    if (!s) continue;
    count++;
    if (id === 'floor-lamp') s.ents.push(B.light(s.x, room.y + 1.5, s.z, { kelvin: 2700, intensity: 2.5, distance: 5, level: room.level, name: 'Luminária', circuit: room.circuit }));
    if (id === 'candelabra') s.ents.push(B.light(s.x, room.y + 1.3, s.z, { kelvin: 1900, intensity: 2.5, distance: 5, animation: 'flicker', level: room.level, name: 'Velas' }));
    if (id === 'desk-office') {
      // cadeira na frente da mesa (reservada)
      const off = 0.75, dx = Math.sin(s.rot) * off, dz = Math.cos(s.rot) * off;
      const c = F.place('office-chair', s.x + dx, s.z + dz, s.rot + Math.PI);
      // V6 (2): a "Mesa de escritório" já vem com monitor e teclado no modelo — o "Computador" extra nascia dentro dele.
      // O sorteio fica (mesma semente = mesmo resto do mapa).
      if (c) R.chance(0.7);
    }
  }
  if (detail === 'full' && set.center) F.centerItem(set.center);
  // V5 (93): salão/taverna medieval com lareira de pedra (braseiro se não couber); sala moderna às vezes com lareira
  if (set.fire) placeHearth(F, B, room, { modern: false });
  else if (style === 'modern' && type === 'living' && detail === 'full' && R.chance(0.3)) placeHearth(F, B, room, { modern: true, fallback: null });
}

// ------------------------------------------------------------------ plantas
/** Partição BSP de um retângulo em cômodos. */
function bspRooms(region, target, R, minSize = 3) {
  const rooms = [{ ...region }];
  let guard = 0;
  while (rooms.length < target && guard++ < 40) {
    rooms.sort((a, b) => (b.x1 - b.x0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.z1 - a.z0));
    const idx = rooms.findIndex(r => Math.max(r.x1 - r.x0, r.z1 - r.z0) >= minSize * 2);
    if (idx < 0) break;
    const r = rooms[idx];
    const w = r.x1 - r.x0, d = r.z1 - r.z0;
    const splitX = w >= d; // corta com uma linha x = c
    const lo = (splitX ? r.x0 : r.z0) + minSize, hi = (splitX ? r.x1 : r.z1) - minSize;
    let c = snapTo(R.range(lo, hi), 0.75);
    c = clamp(c, lo, hi);
    rooms.splice(idx, 1);
    if (splitX) rooms.push({ x0: r.x0, x1: c, z0: r.z0, z1: r.z1 }, { x0: c, x1: r.x1, z0: r.z0, z1: r.z1 });
    else rooms.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: c }, { x0: r.x0, x1: r.x1, z0: c, z1: r.z1 });
  }
  return rooms;
}
export { bspRooms };

/** Fronteiras compartilhadas entre retângulos: [{ i, j, axis, c, lo, hi }] (axis 'x' = parede em x = c). */
export function sharedEdges(rects, minLen = 0.5) {
  const out = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const A = rects[i], Bq = rects[j];
    for (const [a, b] of [[A, Bq], [Bq, A]]) {
      if (Math.abs(a.x1 - b.x0) < 0.01) { const lo = Math.max(a.z0, b.z0), hi = Math.min(a.z1, b.z1); if (hi - lo >= minLen) out.push({ i, j, axis: 'x', c: a.x1, lo, hi }); }
      if (Math.abs(a.z1 - b.z0) < 0.01) { const lo = Math.max(a.x0, b.x0), hi = Math.min(a.x1, b.x1); if (hi - lo >= minLen) out.push({ i, j, axis: 'z', c: a.z1, lo, hi }); }
    }
  }
  return out;
}

/** Paredes internas sem duplicar (une as bordas dos cômodos), menos as fronteiras abertas. */
export function interiorWalls(rects, x0, x1, z0, z1, openEdges = []) {
  const lines = new Map();
  const add = (axis, c, lo, hi) => {
    if (axis === 'x' && (Math.abs(c - x0) < 0.01 || Math.abs(c - x1) < 0.01)) return;
    if (axis === 'z' && (Math.abs(c - z0) < 0.01 || Math.abs(c - z1) < 0.01)) return;
    const k = axis + r3(c);
    let L = lines.get(k);
    if (!L) lines.set(k, L = { axis, c, ivs: [] });
    L.ivs.push([lo, hi]);
  };
  for (const r of rects) { add('x', r.x0, r.z0, r.z1); add('x', r.x1, r.z0, r.z1); add('z', r.z0, r.x0, r.x1); add('z', r.z1, r.x0, r.x1); }
  const out = [];
  for (const L of lines.values()) {
    L.ivs.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [lo, hi] of L.ivs) {
      const last = merged[merged.length - 1];
      if (last && lo <= last[1] + 0.01) last[1] = Math.max(last[1], hi);
      else merged.push([lo, hi]);
    }
    // tira as fronteiras abertas (sem parede)
    let pieces = merged;
    for (const e of openEdges) {
      if (e.axis !== L.axis || Math.abs(e.c - L.c) > 0.01) continue;
      const next = [];
      for (const [lo, hi] of pieces) {
        if (e.hi <= lo || e.lo >= hi) { next.push([lo, hi]); continue; }
        if (e.lo - lo > 0.05) next.push([lo, e.lo]);
        if (hi - e.hi > 0.05) next.push([e.hi, hi]);
      }
      pieces = next;
    }
    for (const [lo, hi] of pieces) if (hi - lo > 0.05) out.push({ axis: L.axis, c: L.c, lo, hi });
  }
  return out;
}

/**
 * Árvore de portas: liga todos os cômodos à raiz (Prim com preferências). Garante conexão.
 * Fronteiras "abertas" (sem parede) entram primeiro e não geram porta.
 * → { doors: [{ i, j, axis, c, t0, t1, from, to, open }], unreachable: [índices] }
 */
export function planDoors(rects, rootIdx, R, { pref = () => 0, leaf = () => false, dw = 0.9, open = [], width = null } = {}) {
  const isOpen = (i, j) => open.some(([a, b]) => (a === i && b === j) || (a === j && b === i));
  const chosen = [];
  const seen = new Set([rootIdx]);
  for (const minLen of [dw + 0.9, dw + 0.3]) {
    const edges = sharedEdges(rects, minLen);
    while (seen.size < rects.length) {
      let best = null, bestS = -Infinity;
      for (const e of edges) {
        const inI = seen.has(e.i), inJ = seen.has(e.j);
        if (inI === inJ) continue;
        const from = inI ? e.i : e.j, to = inI ? e.j : e.i;
        let s = pref(from, to) + Math.min(4, e.hi - e.lo) * 0.15 + R.next() * 0.6;
        if (isOpen(e.i, e.j)) s += 1000;
        if (leaf(from)) s -= 100; // não passa por dentro de banheiro/quarto
        if (s > bestS) { bestS = s; best = { ...e, from, to }; }
      }
      if (!best) break;
      seen.add(best.to);
      chosen.push(best);
    }
  }
  const doors = chosen.map(e => {
    const opn = isOpen(e.i, e.j);
    const w = opn ? 0 : (width?.(e.from, e.to) || dw);
    const lo = e.lo + 0.4 + w / 2, hi = e.hi - 0.4 - w / 2;
    let t = (e.lo + e.hi) / 2;
    if (hi > lo) t = clamp(snapTo((lo + hi) / 2 + R.range(-0.35, 0.35) * (hi - lo), 0.05), lo, hi);
    return { ...e, open: opn, t0: r3(t - w / 2), t1: r3(t + w / 2) };
  });
  return { doors, unreachable: rects.map((_, k) => k).filter(k => !seen.has(k)) };
}

/** Janelas por cômodo: uma por fachada (duas em paredes compridas), longe das quinas e da porta. */
function roomWindows(r, side, { spacing, winW, avoid = [] }) {
  const horiz = side === 'back' || side === 'front';
  const lo = (horiz ? r.x0 : r.z0) + 0.6, hi = (horiz ? r.x1 : r.z1) - 0.6;
  const len = hi - lo;
  if (len < winW + 0.2) return [];
  const n = clamp(Math.floor((len + 1.2) / spacing), 1, 6);
  const out = [];
  for (let k = 0; k < n; k++) {
    const c = lo + (k + 0.5) * (len / n);
    const t0 = c - winW / 2, t1 = c + winW / 2;
    if (avoid.some(([a, b]) => t0 < b + 0.4 && t1 > a - 0.4)) continue;
    out.push({ side, t0: r3(t0), t1: r3(t1) });
  }
  return out;
}

// ------------------------------------------------------------------ V8 (P17): contorno não retangular (L, H…) — só com plan.shape
const ivSub = (pieces, lo, hi) => {
  const out = [];
  for (const [a, b] of pieces) {
    if (hi <= a + 1e-6 || lo >= b - 1e-6) { out.push([a, b]); continue; }
    if (lo - a > 0.05) out.push([a, lo]);
    if (b - hi > 0.05) out.push([hi, b]);
  }
  return out;
};
const ivMerge = list => {
  list.sort((p, q) => p[0] - q[0]);
  const out = [];
  for (const [a, b] of list) { const l = out[out.length - 1]; if (l && a <= l[1] + 0.01) l[1] = Math.max(l[1], b); else out.push([a, b]); }
  return out;
};
/**
 * Lados externos da união dos retângulos: cada lado de cada retângulo menos os trechos compartilhados com outro retângulo.
 * → { pieces: [{ ri, side, axis, c, lo, hi }] (por retângulo), walls: [{ axis, c, lo, hi, out }] (unidos por linha e lado de fora) }
 */
function shapeExterior(rects) {
  const shared = sharedEdges(rects, 0.05);
  const pieces = [];
  rects.forEach((r, ri) => {
    for (const s of [{ side: 'back', axis: 'z', c: r.z0, lo: r.x0, hi: r.x1, out: -1 }, { side: 'front', axis: 'z', c: r.z1, lo: r.x0, hi: r.x1, out: 1 },
      { side: 'left', axis: 'x', c: r.x0, lo: r.z0, hi: r.z1, out: -1 }, { side: 'right', axis: 'x', c: r.x1, lo: r.z0, hi: r.z1, out: 1 }]) {
      let iv = [[s.lo, s.hi]];
      for (const e of shared) if (e.axis === s.axis && Math.abs(e.c - s.c) < 0.01 && (e.i === ri || e.j === ri)) iv = ivSub(iv, e.lo, e.hi);
      for (const [lo, hi] of iv) if (hi - lo > 0.05) pieces.push({ ri, side: s.side, axis: s.axis, c: s.c, out: s.out, lo, hi });
    }
  });
  const lines = new Map();
  for (const e of pieces) { const k = `${e.axis}${r3(e.c)}${e.out}`; (lines.get(k) || lines.set(k, { axis: e.axis, c: e.c, out: e.out, iv: [] }).get(k)).iv.push([e.lo, e.hi]); }
  const walls = [];
  for (const L of lines.values()) for (const [lo, hi] of ivMerge(L.iv)) walls.push({ axis: L.axis, c: L.c, out: L.out, lo, hi });
  return { pieces, walls };
}
/** Paredes internas (de interiorWalls) menos os trechos que já são parede externa (mesmo eixo e linha). */
function trimInterior(list, extWalls) {
  const out = [];
  for (const s of list) {
    let iv = [[s.lo, s.hi]];
    for (const e of extWalls) if (e.axis === s.axis && Math.abs(e.c - s.c) < 0.01) iv = ivSub(iv, e.lo, e.hi);
    for (const [lo, hi] of iv) if (hi - lo > 0.05) out.push({ axis: s.axis, c: s.c, lo, hi });
  }
  return out;
}
/** Telhado de cada retângulo de plan.shape.roofs: lado externo = o ponto 0,1 m para fora (no meio e nas duas pontas) não cai em nenhum retângulo. */
function shapeRoofSides(rc, roofs) {
  const inAny = (x, z) => roofs.some(q => x > q.x0 + 1e-6 && x < q.x1 - 1e-6 && z > q.z0 + 1e-6 && z < q.z1 - 1e-6);
  const side = (a, b, f) => {
    const m = (a + b) / 2, v = [inAny(...f(m)), inAny(...f(a + 0.2)), inAny(...f(b - 0.2))];
    if (v[0] !== v[1] || v[0] !== v[2]) throw new Error('plan.shape: lado misto no telhado');
    return !v[0];
  };
  return [side(rc.x0, rc.x1, t => [t, rc.z0 - 0.1]), side(rc.x0, rc.x1, t => [t, rc.z1 + 0.1]), side(rc.z0, rc.z1, t => [rc.x0 - 0.1, t]), side(rc.z0, rc.z1, t => [rc.x1 + 0.1, t])];
}

/**
 * Monta uma construção a partir de uma planta. Usado por generateHouse e pelos estabelecimentos.
 * o    = { style, material, seed, origin, rotation, baseY, furnish, detail, roof, power, groupId, name, windowSpacing, breaker }
 * plan = { W, D, floors: [{ rooms:[{x0,x1,z0,z1,type,label?,windows?,storefront?}], open?:[[i,j]], sealed? }],
 *          core?: { hallW, strips:[[a,b],…], walk:[a,b], ws, we } (relativo a x0/z0), entrance?: { x, width },
 *          window?: { width, height, sill, spacing }, innerMat?, wallT?, prefix?, roofOverride? }
 */
export function buildFromPlan(o, plan) {
  const R = makeRng(o.seed);
  const groupId = o.groupId || uid(plan.prefix || 'casa-');
  const modern = o.style === 'modern';
  const style = modern ? 'modern' : 'medieval';
  const W = plan.W, D = plan.D;
  const floors = plan.floors.length;
  const B = new Builder({ groupId, origin: o.origin, rotation: o.rotation, baseY: o.baseY || 0, theme: o.theme || style });
  B.doorType = o.doorType ?? plan.doorType ?? null;
  const wallT = plan.wallT ?? ({ wood: 0.25, stone: 0.4, brick: 0.3, metal: 0.15, concrete: 0.3, plaster: 0.25 }[o.material] ?? 0.25);
  const wallMat = o.material;
  const innerMat = plan.innerMat || (modern ? (R.chance(0.3) ? 'wallpaper' : 'plaster') : (o.material === 'stone' ? 'stone' : o.material === 'brick' ? 'plaster' : 'wood'));
  const doorColor = modern ? '#e9e5dc' : '#6b4426';
  const winColor = modern ? '#d8d8d8' : '#4a3424';
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const shape = plan.shape || null; // V8 (P17): contorno não retangular opcional { roofs: [{x0,x1,z0,z1}], … }
  const building = floors >= 6;
  const winW = plan.window?.width ?? (modern ? (building ? 1.8 : 1.5) : 1.1);
  const winH = plan.window?.height ?? (modern ? 1.5 : 1.2), winSill = plan.window?.sill ?? (modern ? 0.8 : 0.9);
  const spacing = o.windowSpacing || plan.window?.spacing || (building ? 4.5 : 4);
  const stairMat = modern ? (building ? 'concrete' : 'wood') : (o.material === 'stone' ? 'stone' : 'wood');
  const power = modern && o.power !== false;
  const detailFor = L => {
    if (!o.furnish) return 'none';
    if (plan.floors[L].sealed) return 'none';
    if (o.detail) return o.detail;
    if (plan.detail) return plan.detail; // V8 (P17): a planta pode pedir o detalhe (hospital: split em todos os andares)
    if (floors <= 3) return 'full';
    if (floors <= 6) return (L === 0 || L === floors - 1) ? 'full' : 'light';
    return L === 0 ? 'full' : 'light'; // nunca andar vazio
  };
  // núcleo da escada (corredor à esquerda): faixas dos lances + passagem livre ao lado
  const core = plan.core ? {
    hallW: plan.core.hallW, hx: x0 + plan.core.hallW,
    strips: plan.core.strips.map(([a, b]) => [x0 + a, x0 + b]), walk: [x0 + plan.core.walk[0], x0 + plan.core.walk[1]],
    ws: z0 + plan.core.ws, we: z0 + plan.core.we,
  } : null;
  const fw = plan.entrance?.width ?? (modern ? 1.0 : 1.2);
  const fx = plan.entrance?.x != null ? x0 + plan.entrance.x : (core ? (core.walk[0] + core.walk[1]) / 2 : null);
  const circuits = {};
  const switches = [];
  const roomsMeta = [];
  const doorsMeta = []; // árvore de portas: { L, ent, from, to } (índices em rooms; -1 = corredor)
  let breakerAt = null;
  const ext = [
    { side: 'back', axis: 'z', c: z0, lo: x0, hi: x1 }, { side: 'front', axis: 'z', c: z1, lo: x0, hi: x1 },
    { side: 'left', axis: 'x', c: x0, lo: z0, hi: z1 }, { side: 'right', axis: 'x', c: x1, lo: z0, hi: z1 },
  ];
  const sideOf = (r, d) => {
    // lado do cômodo r em que a porta/abertura d está (ou null)
    if (d.axis === 'x') {
      if (d.t1 <= r.z0 + 0.01 || d.t0 >= r.z1 - 0.01) return null;
      if (Math.abs(d.c - r.x0) < 0.01) return 'left';
      if (Math.abs(d.c - r.x1) < 0.01) return 'right';
    } else {
      if (d.t1 <= r.x0 + 0.01 || d.t0 >= r.x1 - 0.01) return null;
      if (Math.abs(d.c - r.z0) < 0.01) return 'back';
      if (Math.abs(d.c - r.z1) < 0.01) return 'front';
    }
    return null;
  };

  for (let L = 0; L < floors; L++) {
    const fl = plan.floors[L];
    const by = L * FLOOR_H;
    const slabY = L === 0 ? 0.02 : by;
    const detail = detailFor(L);
    const rooms = fl.rooms.map(r => ({ vitrine: !!ROOM_TYPES[r.type]?.vitrine, ...r }));
    const rects = core ? [...rooms, { x0, x1: core.hx, z0, z1, type: 'stairhall', hall: true }] : rooms;
    const typeDef = r => ROOM_TYPES[r.type] || {};
    // ---------- paredes externas
    // V8 (P17): com plan.shape o contorno é a união dos cômodos (lados sem vizinho); sem ele, os 4 lados da caixa (caminho original)
    const sx = shape ? shapeExterior(rects) : null;
    if (sx) {
      for (const e of sx.walls) {
        const a = e.axis === 'x' ? [e.c, e.lo] : [e.lo, e.c], b = e.axis === 'x' ? [e.c, e.hi] : [e.hi, e.c];
        B.wall(a, b, { bottom: by, thickness: wallT, material: wallMat, level: L, name: 'Parede externa' });
      }
    } else for (const e of ext) {
      const a = e.axis === 'x' ? [e.c, e.lo] : [e.lo, e.c], b = e.axis === 'x' ? [e.c, e.hi] : [e.hi, e.c];
      B.wall(a, b, { bottom: by, thickness: wallT, material: wallMat, level: L, name: 'Parede externa' });
    }
    // lados externos de um cômodo (só com shape): [{ side, axis, c, ivs: [[lo,hi]] }]
    const roomExt = ri => {
      const m = new Map();
      for (const p of sx.pieces) if (p.ri === ri) (m.get(p.side) || m.set(p.side, { side: p.side, axis: p.axis, c: p.c, ivs: [] }).get(p.side)).ivs.push([p.lo, p.hi]);
      return [...m.values()];
    };
    // ---------- árvore de portas (todo cômodo alcançável a partir da entrada/corredor)
    const openPairs = fl.open || [];
    const openEdges = sharedEdges(rects, 0.3).filter(e => openPairs.some(([a, b]) => (a === e.i && b === e.j) || (a === e.j && b === e.i)));
    const entryPt = L === 0 && fx != null ? [fx, z1 - 0.3] : null;
    let root = core ? rects.length - 1 : 0;
    if (entryPt) { const k = rects.findIndex(r => entryPt[0] > r.x0 && entryPt[0] < r.x1 && entryPt[1] > r.z0 && entryPt[1] < r.z1); if (k >= 0) root = k; }
    else if (!core && fl.root != null) root = fl.root;
    else if (!core) root = rects.reduce((bi, r, k) => ((r.x1 - r.x0) * (r.z1 - r.z0) > (rects[bi].x1 - rects[bi].x0) * (rects[bi].z1 - rects[bi].z0) ? k : bi), 0);
    const hub = k => !!(rects[k].hall || typeDef(rects[k]).hub);
    const plan2 = planDoors(rects, root, makeRng(`${o.seed}-portas-${L}`), {
      open: openPairs,
      pref: fl.pref || ((a, b) => (hub(a) ? 3 : 0) + (hub(b) ? 1 : 0)),
      leaf: fl.leaf || (k => !!typeDef(rects[k]).leaf && k !== root),
      width: (a, b) => fl.doorWidth?.(rects[a], rects[b]) || null,
    });
    const doors = plan2.doors;
    // ---------- paredes internas (unidas, sem duplicar)
    for (const s of (sx ? trimInterior(interiorWalls(rects, x0, x1, z0, z1, openEdges), sx.walls) : interiorWalls(rects, x0, x1, z0, z1, openEdges))) {
      const a = s.axis === 'x' ? [s.c, s.lo] : [s.lo, s.c], b = s.axis === 'x' ? [s.c, s.hi] : [s.hi, s.c];
      B.wall(a, b, { bottom: by, thickness: 0.12, material: innerMat, level: L, name: core && Math.abs(s.c - core.hx) < 0.01 && s.axis === 'x' ? 'Parede do corredor' : 'Parede interna' });
    }
    const metaBase = roomsMeta.length;
    for (const d of doors) {
      if (d.open) continue;
      const a = d.axis === 'x' ? [d.c, d.t0] : [d.t0, d.c], b = d.axis === 'x' ? [d.c, d.t1] : [d.t1, d.c];
      const wide = d.t1 - d.t0 > 1.2;
      const dtype = wide ? (plan.wideDoorType ?? (modern ? 'glass' : 'double')) : (plan.innerDoorType ?? B.doorType);
      const ent = B.door(a, b, { level: L, color: dtype && dtype !== B.doorType ? undefined : doorColor, height: wide ? 2.4 : 2.1, swing: R.chance(0.5) ? 1 : -1, name: wide ? 'Porta da loja' : 'Porta interna', doorType: dtype, slide: R.chance(0.5) ? 'left' : 'right' });
      if (dtype) delete ent.color;
      doorsMeta.push({ L, ent, from: d.from < rooms.length ? metaBase + d.from : -1, to: d.to < rooms.length ? metaBase + d.to : -1 });
    }
    // vitrines nas paredes internas (lojas de frente para o corredor do shopping)
    for (const e of sharedEdges(rects, 1)) {
      const A = rects[e.i], Bq = rects[e.j];
      const store = A.vitrine && (Bq.hall || typeDef(Bq).hub) ? A : Bq.vitrine && (A.hall || typeDef(A).hub) ? Bq : null;
      if (!store) continue;
      const avoid = doors.filter(d => d.axis === e.axis && Math.abs(d.c - e.c) < 0.01).map(d => [d.t0, d.t1]);
      const side = e.axis === 'x' ? 'left' : 'back';
      const seg = e.axis === 'x' ? { x0: e.c, x1: e.c, z0: e.lo, z1: e.hi } : { x0: e.lo, x1: e.hi, z0: e.c, z1: e.c };
      for (const w of roomWindows(seg, side, { spacing: 3.2, winW: Math.min(2.4, (e.hi - e.lo) / 2 - 1), avoid })) {
        const a = e.axis === 'x' ? [e.c, w.t0] : [w.t0, e.c], b = e.axis === 'x' ? [e.c, w.t1] : [w.t1, e.c];
        B.window(a, b, { level: L, sill: 0.35, height: 1.9, color: '#9aa3ad', name: 'Vitrine' });
      }
    }
    // ---------- porta da frente (térreo)
    const front = [];
    if (L === 0 && fx != null) {
      front.push({ axis: 'z', c: z1, t0: r3(fx - fw / 2), t1: r3(fx + fw / 2) });
      const edt = plan.entrance?.doorType ?? (modern && fw >= 1.8 ? 'auto' : modern && fw >= 1.4 ? 'glass' : !modern && fw >= 1.6 ? 'double' : B.doorType);
      const fd = B.door([fx - fw / 2, z1], [fx + fw / 2, z1], { level: 0, color: doorColor, height: 2.2, swing: 1, name: plan.entrance?.name || 'Porta de entrada', doorType: edt });
      if (edt) delete fd.color;
    }
    for (const xd of fl.extraDoors || []) {
      front.push(xd);
      const a = xd.axis === 'x' ? [xd.c, xd.t0] : [xd.t0, xd.c], b = xd.axis === 'x' ? [xd.c, xd.t1] : [xd.t1, xd.c];
      B.door(a, b, { level: L, color: doorColor, height: 2.2, swing: 1, name: xd.name || 'Porta dos fundos' });
    }
    // ---------- janelas (por cômodo, nas fachadas)
    const winByRoom = new Map();
    for (const r of rooms) {
      const td = typeDef(r);
      const list = [];
      if (r.windows !== false && td.windows !== false) {
        // poucas janelas: cômodo pequeno = 1 fachada, grande = 2 (as mais compridas); vitrines sempre
        const area = (r.x1 - r.x0) * (r.z1 - r.z0);
        const sides = (sx ? roomExt(rooms.indexOf(r)) : ext.filter(e => (e.axis === 'x' ? Math.abs((e.side === 'left' ? r.x0 : r.x1) - e.c) < 0.01 : Math.abs((e.side === 'back' ? r.z0 : r.z1) - e.c) < 0.01)))
          .sort((a, b) => (a.side === 'left' || a.side === 'right' ? r.z1 - r.z0 : r.x1 - r.x0) - (b.side === 'left' || b.side === 'right' ? r.z1 - r.z0 : r.x1 - r.x0) < 0 ? 1 : -1);
        const keep = new Set(sides.slice(0, td.smallWindow ? 1 : area >= 16 || building ? 2 : 1));
        for (const e of (sx ? sides : ext)) {
          const onSide = keep.has(e) || (r.storefront && e.side === 'front' && sides.includes(e));
          if (!onSide) continue;
          const avoid = front.filter(d => d.axis === e.axis && Math.abs(d.c - e.c) < 0.01).map(d => [d.t0, d.t1]);
          if (sx) { let rem = [e.axis === 'x' ? [r.z0, r.z1] : [r.x0, r.x1]]; for (const iv of e.ivs) rem = ivSub(rem, iv[0], iv[1]); avoid.push(...rem); } // V8 (P17): trecho do lado que NÃO é fachada (vizinho/pátio interno) fica sem janela
          const store = r.storefront && e.side === 'front';
          const small = td.smallWindow;
          const ww = store ? Math.min(3, (e.axis === 'x' ? r.z1 - r.z0 : r.x1 - r.x0) / 2 - 0.8) : small ? 0.7 : winW;
          for (const w of roomWindows(r, e.side, { spacing: store ? 3.2 : spacing, winW: ww, avoid })) {
            const a = e.axis === 'x' ? [e.c, w.t0] : [w.t0, e.c], b = e.axis === 'x' ? [e.c, w.t1] : [w.t1, e.c];
            B.window(a, b, { level: L, sill: store ? 0.35 : small ? 1.5 : winSill, height: store ? 1.9 : small ? 0.6 : winH, color: winColor, name: store ? 'Vitrine' : 'Janela' });
            list.push(w);
          }
        }
      }
      winByRoom.set(r, list);
    }
    // ---------- pisos
    const floorMat = r => {
      const td = typeDef(r);
      return td.floor?.[style] || (modern ? MODERN : MEDIEVAL)[r.type]?.floor || (modern ? 'parquet' : 'planks');
    };
    for (const r of rooms) {
      if (typeDef(r).noFloor) continue; // V7 (W2a): vão de escada rolante — o piso fica aberto (a escada passa por ele)
      const fm = r.floor || floorMat(r);
      B.prop('floor', (r.x0 + r.x1) / 2, slabY, (r.z0 + r.z1) / 2, 0, { name: 'Piso', collider: 'none', level: L, surface: FOOT[fm] || 'wood', params: { w: r3(r.x1 - r.x0), d: r3(r.z1 - r.z0), thickness: L === 0 ? 0.1 : 0.2, material: fm } });
    }
    if (core) {
      const hm = modern ? 'tiles' : (o.material === 'stone' ? 'stone' : 'planks');
      const slab = (ax0, ax1, az0, az1) => {
        if (ax1 - ax0 < 0.05 || az1 - az0 < 0.05) return;
        B.prop('floor', (ax0 + ax1) / 2, slabY, (az0 + az1) / 2, 0, { name: 'Piso do corredor', collider: 'none', level: L, surface: FOOT[hm] || 'wood', params: { w: r3(ax1 - ax0), d: r3(az1 - az0), thickness: L === 0 ? 0.1 : 0.2, material: hm } });
      };
      if (L === 0) slab(x0, core.hx, z0, z1);
      else {
        // vão do lance que chega neste andar (faixa S): o resto do corredor é piso
        const S = core.strips[(L - 1) % 2];
        slab(x0, S[0], z0, z1);
        slab(S[1], core.hx, z0, z1);
        slab(S[0], S[1], z0, core.ws);
        slab(S[0], S[1], core.we, z1);
        // guarda-corpo do vão (lado livre e ponta oposta à chegada)
        const fenceStyle = modern ? 'iron' : 'wood';
        const arrivesBack = (L - 1) % 2 === 0;
        const endZ = arrivesBack ? core.we : core.ws;
        B.prop('fence', (S[0] + S[1]) / 2, slabY, endZ + (arrivesBack ? 0.08 : -0.08), 0, { name: 'Guarda-corpo', level: L, surface: 'wood', params: { length: r3(S[1] - S[0]), height: 1.0, style: fenceStyle } });
        const hasFlightHere = L < floors - 1;
        const nextStrip = hasFlightHere ? core.strips[L % 2] : null;
        for (const [edge, side] of [[S[0], -1], [S[1], 1]]) {
          if (Math.abs(edge - x0) < 0.01) continue; // parede externa
          const neighborIsFlight = nextStrip && (side < 0 ? Math.abs(nextStrip[1] - edge) < 0.01 : Math.abs(nextStrip[0] - edge) < 0.01);
          if (neighborIsFlight) continue; // o próprio lance (com corrimão) fecha o lado
          B.prop('fence', edge + side * 0.08, slabY, (core.ws + core.we) / 2, Math.PI / 2, { name: 'Guarda-corpo', level: L, surface: 'wood', params: { length: r3(core.we - core.ws), height: 1.0, style: fenceStyle } });
        }
      }
      // escada deste andar para o próximo (lances alternam de faixa e de sentido)
      if (L < floors - 1) {
        const S = core.strips[L % 2];
        const cx = (S[0] + S[1]) / 2;
        const risingNeg = L % 2 === 0; // faixa A sobe para −Z; faixa B sobe para +Z
        const h = FLOOR_H - (L === 0 ? 0.02 : 0);
        const startY = by + (L === 0 ? 0.02 : 0);
        const zStart = risingNeg ? core.we : core.ws;
        const len = core.we - core.ws;
        const dir = risingNeg ? -1 : 1;
        B.prop('stairs', cx, startY, zStart, risingNeg ? Math.PI : 0, {
          name: `Escada ${floorName(L)} → ${floorName(L + 1)}`, collider: 'box', level: L, surface: FOOT[stairMat] || 'wood',
          params: { w: 1.2, length: r3(len), height: r3(h), steps: Math.max(10, Math.round(h / 0.2)), material: stairMat, rail: true },
          extra: { stairs: { fromLevel: L, toLevel: L + 1, bottom: B.V(cx, startY, zStart - dir * 0.55), top: B.V(cx, (L + 1) * FLOOR_H, zStart + dir * (len + 0.55)) } },
        });
      }
    }
    // ---------- mobília, luzes e energia por cômodo
    const roomOpenings = r => {
      const out = [];
      for (const d of [...doors, ...front]) {
        if (d.open) continue; // V6 (12): fronteira aberta vem abaixo (antes entrava aqui com largura ZERO — t0 = t1 —
        // e a de baixo era pulada: só 0,5 m do vão ficava livre e armários/estantes iam "contra a parede" que não existe,
        // no meio da passagem; ex.: lockers da escola entre o pátio e o corredor)
        const side = sideOf(r, d);
        if (side) out.push({ side, t0: d.t0, t1: d.t1, door: d, depth: 1.1 });
      }
      for (const d of doors.filter(x => x.open)) {
        // fronteira aberta: a abertura é a fronteira inteira (no trecho que toca este cômodo)
        const side = sideOf(r, { axis: d.axis, c: d.c, t0: d.lo, t1: d.hi });
        const a = d.axis === 'x' ? r.z0 : r.x0, b = d.axis === 'x' ? r.z1 : r.x1;
        if (side) out.push({ side, t0: Math.max(d.lo, a), t1: Math.min(d.hi, b), door: d, depth: 0.9 });
      }
      return out;
    };
    const insetOf = (r, side) => {
      const v = side === 'back' ? r.z0 : side === 'front' ? r.z1 : side === 'left' ? r.x0 : r.x1;
      const isExt = sx ? roomExt(rooms.indexOf(r)).some(q => q.side === side) : Math.abs(v - ({ back: z0, front: z1, left: x0, right: x1 }[side])) < 0.01;
      return isExt ? wallT / 2 + 0.02 : 0.08;
    };
    rooms.forEach((r, ri) => {
      const td = typeDef(r);
      const cid = power ? `${groupId}:${L}:${ri}` : null;
      const label = r.label || td.label || r.type;
      if (cid) circuits[cid] = { name: `${label} (${floorName(L)})`, on: true };
      const openings = roomOpenings(r);
      const room = { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, ...(r.face ? { face: r.face } : {}), y: slabY, level: L, insets: { back: insetOf(r, 'back'), front: insetOf(r, 'front'), left: insetOf(r, 'left'), right: insetOf(r, 'right') }, openings, windows: winByRoom.get(r) || [], circuit: cid, type: r.type };
      roomsMeta.push({ L, type: r.type, label, x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, circuit: cid });
      const F = new Furnisher(B, room, makeRng(`${o.seed}-${L}-${r.x0}-${r.z0}`));
      const ctx = { B, F, room, R: F.R, type: r.type, style, modern, detail, L, by, plan, o, rect: r, circuit: cid, area: (r.x1 - r.x0) * (r.z1 - r.z0) };
      if (detail !== 'none') {
        if (plan.preFurnish) plan.preFurnish(ctx); // V8 (P17): a planta reserva áreas antes da mobília de QUALQUER tipo de cômodo (hospital: círculo do heliponto)
        if (td.furnish) td.furnish(ctx); else furnishDefault(ctx);
        ensureFurnished(ctx, td);
      }
      // luz principal
      if (detail !== 'none' || L === 0 || (building && ri === 0)) {
        if (td.lights) td.lights(ctx);
        else defaultLights(ctx);
      }
      // V5 (pacote O): ar-condicionado split na parede dos cômodos modernos (controle numa gaveta do cômodo)
      if (modern && detail === 'full') { try { acForRoom(ctx); } catch (err) { console.warn('[gerador] ar-condicionado', err); } }
      // interruptor ao lado da porta por onde se entra no cômodo
      if (cid && detail !== 'none') {
        const entry = openings.find(op => op.door && !op.door.open && (op.door.to === undefined || rects[op.door.to] === r)) || openings.find(op => !op.door?.open) || null;
        const sw = entry && switchSpot(room, entry, F);
        if (sw) switches.push(B.item('light-switch', sw.x, by + 1.15, sw.z, sw.rot, { level: L, name: `Interruptor — ${label}`, collider: 'none', extra: { circuit: cid, interact: { type: 'switch', state: 'on', circuit: cid, sound: 'lever' } } }));
      }
      // passagem garantida (portas ligadas entre si e cômodo utilizável)
      if (detail !== 'none') F.ensurePassable(openings.map(op => F.doorPoint(op, op.depth ? Math.min(0.5, op.depth - 0.4) : 0.5)));
      if (cid && !breakerAt && L === 0 && !core && (r.type === 'kitchen' || r.type === 'storage' || ri === rooms.length - 1)) {
        const s = F.wallSpot(0.5, 0.15, false);
        if (s) breakerAt = { x: s.x, z: s.z, rot: s.rot };
      }
    });
    // corredor da escada: luz (+ circuito e interruptor)
    if (core) {
      const cid = power ? `${groupId}:${L}:hall` : null;
      if (cid) circuits[cid] = { name: `Corredor (${floorName(L)})`, on: true };
      const wx = (core.walk[0] + core.walk[1]) / 2;
      B.light(wx, by + 2.6, (core.we + z1) / 2, modern ? { kelvin: 4000, intensity: 3, distance: 6, level: L, name: 'Luz do corredor', circuit: cid } : { kelvin: 1900, intensity: 2.5, distance: 6, animation: 'flicker', level: L, name: 'Luz do corredor' });
      if (modern) B.item('ceiling-lamp', wx, by + 0.05, (core.we + z1) / 2, 0, { level: L, collider: 'none', circuit: cid });
      if (cid) {
        // térreo: ao lado da porta da frente; andares: na parede do fundo, junto ao patamar
        const sx = L === 0 ? Math.min(core.walk[1] - 0.15, fx + fw / 2 + 0.25) : wx;
        const sz = L === 0 ? z1 - wallT / 2 - 0.03 : z0 + wallT / 2 + 0.03;
        switches.push(B.item('light-switch', sx, by + 1.15, sz, L === 0 ? Math.PI : 0, { level: L, name: `Interruptor — corredor (${floorName(L)})`, collider: 'none', extra: { circuit: cid, interact: { type: 'switch', state: 'on', circuit: cid, sound: 'lever' } } }));
        if (L === 0 && !breakerAt) breakerAt = { x: wx, z: z0 + wallT / 2 + 0.03, rot: 0 };
      }
    }
  }
  // ---------- quadro de disjuntores (controla os circuitos desta construção)
  if (power && breakerAt && Object.keys(circuits).length && o.breaker !== false) {
    const off = o.powerOff === true;
    if (off) for (const c of Object.values(circuits)) c.on = true;
    // 2 cilindros (fusíveis) precisam estar no quadro para haver energia (o.fusesInside: quantos já estão lá)
    const need = o.fuses ?? 2, have = Math.min(need, o.fusesInside ?? need);
    const fuseItems = Array.from({ length: have }, (_, k) => ({ id: `fz${k}-` + Math.floor(R.next() * 1e9).toString(36), kind: 'fuse', name: 'Cilindro de energia', icon: '🔋', qty: 1, weight: 1.5, data: { charge: 1 } }));
    const br = B.item('breaker-panel', breakerAt.x, 1.25, breakerAt.z, breakerAt.rot, { level: 0, name: 'Quadro de disjuntores', collider: 'none', extra: { interact: { type: 'breaker', state: off ? 'off' : 'on', circuits, sound: 'lever', fuses: need }, inventory: { slots: Math.max(2, need), items: fuseItems } } });
    if (o.breakerId) br.id = o.breakerId;
    if (have < need) for (const e of B.ents) { if (e.circuit && e.kind === 'light') e.off = true; if (e.circuit && e.kind === 'prop' && e.powered !== undefined) e.powered = false; }
    if (off) for (const e of B.ents) { if (e.circuit && e.kind === 'light') e.off = true; if (e.circuit && e.kind === 'prop' && e.powered !== undefined) e.powered = false; }
  }
  // ---------- telhado
  const roofStyle = o.roof || 'gable';
  const topY = floors * FLOOR_H;
  let roofH = 0;
  if (roofStyle !== 'none') {
    const rmat = modern ? (roofStyle === 'flat' ? 'concrete' : 'metal') : (o.material === 'wood' ? 'thatch' : 'roof-tiles');
    roofH = roofStyle === 'flat' ? 0.75 : roofStyle === 'shed' ? 1.2 : clamp(Math.min(W, D) * 0.38, 1.2, 3.6);
    const ov = roofStyle === 'flat' ? 0.1 : (modern ? 0.25 : 0.45);
    if (shape && roofStyle === 'flat') {
      // V8 (P17): um telhado por retângulo de shape.roofs; lado interno (encosta no vizinho) sem beiral nem platibanda; a caixa só cresce wallT/2 nos lados externos
      shape.roofs.forEach((rc, k) => {
        const sd = shapeRoofSides(rc, shape.roofs), h2 = wallT / 2;
        const ax0 = rc.x0 - (sd[2] ? h2 : 0), ax1 = rc.x1 + (sd[3] ? h2 : 0), az0 = rc.z0 - (sd[0] ? h2 : 0), az1 = rc.z1 + (sd[1] ? h2 : 0);
        B.prop('roof', r3((ax0 + ax1) / 2), topY, r3((az0 + az1) / 2), 0, {
          name: 'Telhado', collider: 'none', level: floors, surface: 'tile',
          params: { w: r3(ax1 - ax0), d: r3(az1 - az0), height: r3(roofH), style: roofStyle, material: rmat, gableMaterial: wallMat, overhang: ov, sides: sd, ...(o.roofCeiling ? { ceiling: true, ceilingMaterial: modern ? 'plaster' : 'planks' } : {}) },
          extra: { roof: true, roofHidden: false },
        });
      });
    } else B.prop('roof', 0, topY, 0, 0, {
      name: 'Telhado', collider: 'none', level: floors, surface: 'tile',
      params: { w: W + wallT, d: D + wallT, height: r3(roofH), style: roofStyle, material: rmat, gableMaterial: wallMat, overhang: ov, ...(o.roofCeiling ? { ceiling: true, ceilingMaterial: modern ? 'plaster' : 'planks' } : {}) },
      extra: { roof: true, roofHidden: false },
    });
  }
  const footprint = footprintOf(B, x0, z0, x1, z1, (roofStyle === 'flat' ? 0.1 : 0.5), topY + roofH);
  for (const e of B.ents) if (e.kind === 'prop' && e.roof) e.footprint = footprint;
  // V8 (U-B, 6.1): equipamento do teto (HVAC, dutos, caixas d'água, antenas, claraboias) e interiores falsos atrás das janelas altas;
  // depois do laço do footprint: o equipamento não vira teto sólido. A platibanda perimetral já vem de buildRoof (architecture.js).
  addBuildingExtras(B, { o, plan, W, D, floors, wallT, topY, roofStyle, seed: o.seed });
  return { entities: B.ents, groupId, footprint, floors, size: [W, D], circuits, rooms: roomsMeta, doors: doorsMeta, builder: B, breakerAt };
}

/** Itens de reserva para nenhum cômodo ficar vazio (por estilo/tema). */
const FILLERS = {
  modern: ['potted-plant', 'bookshelf-modern', 'armchair', 'floor-lamp', 'plastic-crate', 'dresser'],
  medieval: ['crate-wood', 'barrel-wine', 'chair-wood', 'candelabra', 'sack', 'chest-drawers-old'],
  japan: ['bonsai', 'floor-cushion', 'tansu', 'paper-lantern', 'low-table'],
  horror: ['broken-furniture', 'chair-wood', 'plastic-crate', 'dresser', 'debris'],
  cyber: ['plastic-crate', 'potted-plant', 'vending-machine', 'supply-crate', 'filing-cabinet'],
};
/** Garante mobília mínima (o pedido: "NUNCA faça estruturas vazias"). Corredores: 1 objeto; cômodos: 2–3. */
function ensureFurnished(ctx, td = {}) {
  if (td.noFill) return; // V7 (W2a): corredor de shopping fica vazio (sem enchimento automático)
  const { F, style, o } = ctx;
  const solid = () => F.items.filter(it => !/^(light-switch|breaker-panel|ceiling-lamp|ceiling-panel|torch-wall)$/.test(it.id)).length;
  const area = (F.inner.x1 - F.inner.x0) * (F.inner.z1 - F.inner.z0);
  const want = td.bare || ctx.type === 'stairhall' || ctx.type === 'corridor' ? 1 : area < 6 ? 1 : area < 14 ? 2 : 3;
  if (solid() >= want) return;
  const theme = o?.theme && FILLERS[o.theme] ? o.theme : style === 'modern' ? 'modern' : 'medieval';
  const list = (td.bare ? ['potted-plant', 'bench-wood'] : []).concat(F.R.shuffle(FILLERS[theme]));
  for (const id of list) {
    if (solid() >= want) break;
    if (id === 'bench-wood' && style === 'modern') continue;
    F.wallItem(id);
  }
  if (solid() < want) F.centerItem(style === 'modern' ? 'coffee-table' : 'rug');
}

/** Ponto na parede ao lado da porta (dentro do cômodo) para o interruptor. */
function switchSpot(room, op, F) {
  const i = F.inner;
  const along = op.side === 'back' || op.side === 'front';
  const lo = along ? room.x0 : room.z0, hi = along ? room.x1 : room.z1;
  let t = op.t1 + 0.22;
  if (t > hi - 0.2) t = op.t0 - 0.22;
  if (t < lo + 0.2) return null;
  if (op.side === 'back') return { x: t, z: i.z0 + 0.01, rot: 0 };
  if (op.side === 'front') return { x: t, z: i.z1 - 0.01, rot: Math.PI };
  if (op.side === 'left') return { x: i.x0 + 0.01, z: t, rot: Math.PI / 2 };
  return { x: i.x1 - 0.01, z: t, rot: -Math.PI / 2 };
}

/** Luz padrão de um cômodo: lâmpada de teto (moderno) ou tocha na parede (medieval). */
/**
 * V6 (16): há parede (de verdade, não porta/janela) logo atrás do ponto local (x, z) virado para rot, cobrindo a
 * altura y0..y1 (locais ao Builder)? Para objetos de parede (tocha) não ficarem soltos num vão aberto.
 */
export function wallBehind(B, x, z, rot, y0, y1, back = 0.16) {
  const [px, pz] = B.P(x - Math.sin(rot) * back, z - Math.cos(rot) * back);
  const Y0 = y0 + B.baseY, Y1 = y1 + B.baseY;
  for (const w of B.ents) {
    if (w.kind !== 'wall' || !w.a) continue;
    const bot = w.bottom || 0;
    if (bot > Y0 + 0.05 || bot + (w.height ?? FLOOR_H) < Y1 - 0.05) continue;
    const ax = w.a[0], az = w.a[1], dx = w.b[0] - ax, dz = w.b[1] - az, L2 = dx * dx + dz * dz || 1;
    const t = clamp(((px - ax) * dx + (pz - az) * dz) / L2, 0, 1);
    if (Math.hypot(px - ax - dx * t, pz - az - dz * t) <= (w.thickness ?? 0.2) / 2 + 0.1) return w;
  }
  return null;
}

export function defaultLights(ctx) {
  const { B, F, room, modern, detail, L, by, type, circuit } = ctx;
  const r = ctx.rect;
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
  const area = (r.x1 - r.x0) * (r.z1 - r.z0);
  if (modern) {
    const n = area > 60 ? 2 : 1;
    const long = (r.x1 - r.x0) >= (r.z1 - r.z0);
    for (let k = 0; k < n; k++) {
      const f = n === 1 ? 0.5 : (k + 0.5) / n;
      const x = long ? r.x0 + (r.x1 - r.x0) * f : cx, z = long ? cz : r.z0 + (r.z1 - r.z0) * f;
      B.light(x, by + 2.65, z, { kelvin: 3800, intensity: n > 1 ? 3.2 : 4, distance: n > 1 ? 8 : 7, level: L, name: 'Luz do teto', circuit });
      if (detail !== 'none') B.item('ceiling-lamp', x, by + 0.05, z, 0, { level: L, collider: 'none', circuit });
    }
  } else if (detail !== 'none' && type !== 'tavern' && type !== 'hall') {
    // V6 (16): a vaga pode cair num vão aberto (corredor que encontra o salão sem parede) → só onde há parede atrás
    let s = null;
    for (let k = 0; k < 4 && !s; k++) { const c = F.wallSpot(0.3, 0.2, false); if (!c) break; if (wallBehind(B, c.x, c.z, c.rot, by + 1.5, by + 2.05)) s = c; }
    if (s) {
      // V6 (16): o modelo da tocha já tem o suporte a 1,55–2 m da origem → origem no chão (antes by + 1,7 = tocha
      // a 3,3 m, enfiada no teto) e encostada na parede (o centro da vaga fica 0,1 m dentro do cômodo)
      B.item('torch-wall', s.x - Math.sin(s.rot) * 0.08, by, s.z - Math.cos(s.rot) * 0.08, s.rot, { level: L });
      const ix = s.x + Math.sin(s.rot) * 0.45, iz = s.z + Math.cos(s.rot) * 0.45;
      B.light(ix, by + 1.95, iz, { kelvin: 1900, intensity: 3.5, distance: 7, animation: 'flicker', level: L, name: 'Tocha' });
    }
  }
  return room;
}

function footprintOf(B, x0, z0, x1, z1, pad, top) {
  const pts = [[x0 - pad, z0 - pad], [x1 + pad, z0 - pad], [x1 + pad, z1 + pad], [x0 - pad, z1 + pad]].map(([x, z]) => B.P(x, z));
  return {
    minX: r3(Math.min(...pts.map(p => p[0]))), maxX: r3(Math.max(...pts.map(p => p[0]))),
    minZ: r3(Math.min(...pts.map(p => p[1]))), maxZ: r3(Math.max(...pts.map(p => p[1]))),
    bottom: r3(B.baseY), top: r3(B.baseY + top),
  };
}

/** Núcleo de escada (relativo ao canto x0/z0): faixa A (+ faixa B com 3+ andares) e passagem ao lado. */
export function stairCore(floors, D) {
  const flight = clamp(D - 3, 3, 4.5);
  const two = floors <= 2;
  const strips = two ? [[0, 1.2]] : [[0, 1.2], [1.2, 2.4]];
  const s1 = strips[strips.length - 1][1];
  const hallW = two ? 2.7 : 3.75;
  return { hallW, strips: two ? [[0, 1.2], [0, 1.2]] : strips, walk: [s1, hallW], ws: 1.2, we: r3(1.2 + flight) };
}

/**
 * Casa / prédio procedural. Retorna { entities, groupId, footprint, floors, size, circuits, rooms }.
 * opts: style, material, width, depth, floors, roof, origin:[x,z], rotation (graus), seed, furnish,
 *       interiorWalls, program ('tavern'), detail ('full'|'light'|'none'), baseY, windowSpacing, stairs, power, powerOff
 */
export function generateHouse(opts = {}) {
  const o = {
    style: 'medieval', material: 'wood', width: 9, depth: 7.5, floors: 1, roof: 'gable', origin: [0, 0], rotation: 0,
    seed: 1, furnish: true, interiorWalls: true, program: null, detail: null, baseY: 0, windowSpacing: null, stairs: true, name: null, power: true, ...opts,
  };
  const modern = o.style === 'modern';
  const floors = clamp(Math.round(o.floors || 1), 1, 12);
  let W = Math.max(4.5, snapTo(o.width || 9)), D = Math.max(4.5, snapTo(o.depth || 7.5));
  const hasStairs = floors > 1 && o.stairs !== false;
  if (hasStairs) { W = Math.max(W, floors >= 3 ? 10.5 : 9); D = Math.max(D, 7.5); }
  const building = floors >= 6;
  const core = hasStairs ? stairCore(floors, D) : null;
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const plan = { W, D, floors: [], core, prefix: 'casa-' };
  if (!core) {
    // entrada no maior cômodo da frente (calculada depois da partição do térreo)
  }
  for (let L = 0; L < floors; L++) {
    const region = { x0: core ? x0 + core.hallW : x0, x1, z0, z1 };
    const area = (region.x1 - region.x0) * (region.z1 - region.z0);
    let target = o.interiorWalls ? clamp(Math.round(area / 15), 1, 5) : 1;
    if (o.program === 'tavern' && L === 0) target = clamp(Math.round(area / 45) + 1, 2, 3);
    const layoutSeed = building && L > 0 ? `${o.seed}-up` : `${o.seed}-${L}`;
    const rooms = bspRooms(region, target, makeRng(layoutSeed), 3);
    // tipos por tamanho
    const sorted = rooms.slice().sort((p, q) => (q.x1 - q.x0) * (q.z1 - q.z0) - (p.x1 - p.x0) * (p.z1 - p.z0));
    const program = (() => {
      if (o.program === 'tavern') return L === 0 ? ['tavern', 'kitchen', 'storage'] : ['bedroom', 'bedroom', 'bedroom', 'storage', 'bedroom'];
      if (modern) {
        if (building && L === 0) return ['lobby', 'office', 'bathroom', 'office'];
        if (building) return ['apartment', 'apartment', 'bathroom', 'office', 'apartment'];
        return L === 0 ? ['living', 'kitchen', 'bathroom', 'office', 'living'] : ['bedroom', 'bedroom', 'bathroom', 'office', 'bedroom'];
      }
      return L === 0 ? ['hall', 'kitchen', 'storage', 'bedroom', 'storage'] : ['bedroom', 'bedroom', 'storage', 'bedroom', 'storage'];
    })();
    sorted.forEach((r, i) => { r.type = program[i] || program[program.length - 1]; });
    if (program.includes('bathroom')) {
      for (const r of sorted) if (r.type === 'bathroom') r.type = program.find(x => x !== 'bathroom') || 'bedroom';
      if (sorted.length > 2) sorted[sorted.length - 1].type = 'bathroom';
    }
    plan.floors.push({ rooms, sealed: L > 0 && !hasStairs });
  }
  if (!core) {
    // porta da frente no maior cômodo encostado na fachada
    const frontRooms = plan.floors[0].rooms.filter(r => Math.abs(r.z1 - z1) < 0.01).sort((p, q) => (q.x1 - q.x0) - (p.x1 - p.x0));
    const fr = frontRooms[0] || { x0, x1 };
    const fw = modern ? 1.0 : 1.2;
    const R = makeRng(`${o.seed}-frente`);
    const lo = fr.x0 + 0.5 + fw / 2, hi = fr.x1 - 0.5 - fw / 2;
    const fx = hi > lo ? snapTo(R.range(lo, hi), 0.25) : (fr.x0 + fr.x1) / 2;
    plan.entrance = { x: r3(clamp(fx, fr.x0 + fw / 2 + 0.2, fr.x1 - fw / 2 - 0.2) - x0), width: fw };
  } else plan.entrance = { width: modern ? 1.0 : 1.2 };
  return buildFromPlan(o, plan);
}

// ------------------------------------------------------------------ utilidades de mapa
/** Desloca entidades (x,z) — usado ao gerar na cena atual. */
export function offsetEntities(entities, dx, dz, dy = 0) {
  for (const e of entities) {
    if (e.position) e.position = [r3(e.position[0] + dx), r3(e.position[1] + dy), r3(e.position[2] + dz)];
    if (e.a) e.a = [r3(e.a[0] + dx), r3(e.a[1] + dz)];
    if (e.b) e.b = [r3(e.b[0] + dx), r3(e.b[1] + dz)];
    if (e.target) e.target = [r3(e.target[0] + dx), r3(e.target[1] + dy), r3(e.target[2] + dz)];
    if (e.stairs) {
      e.stairs = { ...e.stairs, bottom: [e.stairs.bottom[0] + dx, e.stairs.bottom[1] + dy, e.stairs.bottom[2] + dz].map(r3), top: [e.stairs.top[0] + dx, e.stairs.top[1] + dy, e.stairs.top[2] + dz].map(r3) };
    }
    if (e.footprint) e.footprint = { ...e.footprint, minX: r3(e.footprint.minX + dx), maxX: r3(e.footprint.maxX + dx), minZ: r3(e.footprint.minZ + dz), maxZ: r3(e.footprint.maxZ + dz) };
    // V5 (T1): NPC dançando/conversando (onde começou, centro da roda) e sentado (onde levanta) andam junto
    if (e.social?.p) e.social = { ...e.social, p: [r3(e.social.p[0] + dx), r3(e.social.p[1] + dy), r3(e.social.p[2] + dz)], ...(e.social.c ? { c: [r3(e.social.c[0] + dx), r3(e.social.c[1] + dz)] } : {}) };
    if (e.furniture?.stand) e.furniture = { ...e.furniture, stand: [r3(e.furniture.stand[0] + dx), r3(e.furniture.stand[1] + dy), r3(e.furniture.stand[2] + dz)] };
    if (e.kind === 'terrain' && e.center) {
      e.center = [r3(e.center[0] + dx), r3(e.center[1] + dz)];
      for (const op of e.ops || []) if (op.points) op.points = op.points.map(([x, z]) => [r3(x + dx), r3(z + dz)]);
    }
  }
  return entities;
}

/** Pinta terra (sem grama) sob uma caixa — a grama do terreno não atravessa o piso das construções. */
export function clearGrassUnder(terrain, box, layer = 'dirt') {
  if (!terrain?.ops) return;
  const w = box.x1 - box.x0, d = box.z1 - box.z0, cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2;
  const r = Math.min(w, d) / 2 + 0.9;
  const pts = w >= d ? [[r3(box.x0 + r * 0.5), r3(cz)], [r3(box.x1 - r * 0.5), r3(cz)]] : [[r3(cx), r3(box.z0 + r * 0.5)], [r3(cx), r3(box.z1 - r * 0.5)]];
  terrain.ops.push({ op: 'stroke', layer, mode: 'paint', points: pts, radius: r3(r), strength: 1 });
}

/** Limites (bounds) quadrados que englobam as entidades. */
export function boundsOf(entities, margin = 10) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const add = (x, z) => { if (!Number.isFinite(x) || !Number.isFinite(z)) return; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); };
  for (const e of entities) {
    if (e.position) add(e.position[0], e.position[2]);
    if (e.a) add(...e.a);
    if (e.b) add(...e.b);
    if (e.kind === 'terrain') { const h = (e.size || 0) / 2; add((e.center?.[0] || 0) - h, (e.center?.[1] || 0) - h); add((e.center?.[0] || 0) + h, (e.center?.[1] || 0) + h); }
  }
  if (!Number.isFinite(minX)) return { minX: -50, minZ: -50, size: 100 };
  const size = Math.ceil(Math.max(maxX - minX, maxZ - minZ) + margin * 2);
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  return { minX: Math.floor(cx - size / 2), minZ: Math.floor(cz - size / 2), size: Math.max(40, size) };
}

/** Entidade de terreno (renderizada pelo módulo de natureza). */
export function terrainEntity(size, ops, grass = {}) {
  const res = clamp(Math.round((size * 2) / 32) * 32, 64, 256);
  return {
    kind: 'terrain', name: 'Terreno', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], hidden: false, locked: true, ownerIds: [],
    size: Math.round(size), center: [0, 0], res, maxHeight: 3, layers: ['grass', 'dirt', 'stone', 'sand'], tiles: {}, ops,
    grass: { enabled: true, height: 0.35, colorVariance: 0.25, wind: 0.6, ...grass }, // densidade/cor padrão do TerrainView
  };
}

export function polyLen(points) { let l = 0; for (let i = 1; i < points.length; i++) l += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); return l; }
export function distToPoly(x, z, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}
export function circlePts(cx, cz, r, n = 12) { return Array.from({ length: n + 1 }, (_, i) => [r3(cx + Math.cos(i / n * Math.PI * 2) * r), r3(cz + Math.sin(i / n * Math.PI * 2) * r)]); }

const SIZE_K = { small: 0, medium: 1, large: 2 };
export const bySize = (o, arr) => arr[SIZE_K[o.size] ?? 1];

// ------------------------------------------------------------------ masmorra
function genDungeon(o, R) {
  const N = bySize(o, [22, 30, 38]);
  const cs = 1.5;
  const grid = new Int16Array(N * N); // 0 vazio, 1 sala, 2 corredor
  const roomOf = new Int16Array(N * N).fill(-1);
  const rooms = [];
  const at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : grid[j * N + i]);
  // BSP
  const leaves = [];
  const split = (x, y, w, h, depth) => {
    const can = depth < 6 && (w >= 14 || h >= 14) && R.chance(depth < 2 ? 1 : 0.8);
    if (!can) { leaves.push({ x, y, w, h }); return { leaf: leaves[leaves.length - 1] }; }
    const vert = w > h ? true : h > w ? false : R.chance(0.5);
    const total = vert ? w : h;
    const cut = R.int(7, total - 7);
    const a = vert ? split(x, y, cut, h, depth + 1) : split(x, y, w, cut, depth + 1);
    const b = vert ? split(x + cut, y, w - cut, h, depth + 1) : split(x, y + cut, w, h - cut, depth + 1);
    return { a, b };
  };
  const tree = split(1, 1, N - 2, N - 2, 0);
  for (const lf of leaves) {
    const w = R.int(4, Math.max(4, lf.w - 2)), h = R.int(4, Math.max(4, lf.h - 2));
    const x = lf.x + R.int(1, Math.max(1, lf.w - w - 1)), y = lf.y + R.int(1, Math.max(1, lf.h - h - 1));
    const id = rooms.length;
    const room = { id, x, y, w: Math.min(w, lf.w - 1), h: Math.min(h, lf.h - 1) };
    rooms.push(room);
    lf.room = room;
    for (let j = room.y; j < room.y + room.h; j++) for (let i = room.x; i < room.x + room.w; i++) { grid[j * N + i] = 1; roomOf[j * N + i] = id; }
  }
  const anyRoom = node => (node.leaf ? node.leaf.room : R.chance(0.5) ? anyRoom(node.a) || anyRoom(node.b) : anyRoom(node.b) || anyRoom(node.a));
  const carve = (i, j) => { if (i > 0 && j > 0 && i < N - 1 && j < N - 1 && grid[j * N + i] === 0) grid[j * N + i] = 2; };
  const connect = node => {
    if (node.leaf) return;
    connect(node.a); connect(node.b);
    const ra = anyRoom(node.a), rb = anyRoom(node.b);
    if (!ra || !rb) return;
    let [ax, ay] = [ra.x + Math.floor(ra.w / 2), ra.y + Math.floor(ra.h / 2)];
    const [bx, by] = [rb.x + Math.floor(rb.w / 2), rb.y + Math.floor(rb.h / 2)];
    const horizFirst = R.chance(0.5);
    const stepX = () => { while (ax !== bx) { ax += Math.sign(bx - ax); carve(ax, ay); } };
    const stepY = () => { while (ay !== by) { ay += Math.sign(by - ay); carve(ax, ay); } };
    if (horizFirst) { stepX(); stepY(); } else { stepY(); stepX(); }
  };
  connect(tree);
  // corredores sem saída (pontas que não levam a lugar nenhum): poda iterativa
  for (let pass = 0; pass < 200; pass++) {
    let pruned = 0;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      if (at(i, j) !== 2) continue;
      const nb = [at(i + 1, j), at(i - 1, j), at(i, j + 1), at(i, j - 1)].filter(v => v > 0).length;
      if (nb <= 1) { grid[j * N + i] = 0; pruned++; }
    }
    if (!pruned) break;
  }
  const W = (i) => (i - N / 2) * cs; // coordenada de mundo da borda da célula i
  const B = new Builder({ groupId: uid('masmorra-') });
  // paredes: arestas entre piso e vazio, fundidas em linhas
  const wallMat = o.material || 'stone';
  const segs = [];
  for (let j = 0; j <= N; j++) {
    let run = null;
    for (let i = 0; i <= N; i++) {
      const up = i < N ? at(i, j - 1) : 0, down = i < N ? at(i, j) : 0;
      const edge = i < N && ((up > 0) !== (down > 0));
      const inward = edge ? (down > 0 ? 1 : -1) : 0;
      if (run && (!edge || inward !== run.n)) { segs.push({ a: [W(run.i0), W(j)], b: [W(i), W(j)], n: [0, run.n], axis: 'z' }); run = null; }
      if (edge && !run) run = { i0: i, n: inward };
    }
  }
  for (let i = 0; i <= N; i++) {
    let run = null;
    for (let j = 0; j <= N; j++) {
      const l = j < N ? at(i - 1, j) : 0, r = j < N ? at(i, j) : 0;
      const edge = j < N && ((l > 0) !== (r > 0));
      const inward = edge ? (r > 0 ? 1 : -1) : 0;
      if (run && (!edge || inward !== run.n)) { segs.push({ a: [W(i), W(run.j0)], b: [W(i), W(j)], n: [run.n, 0], axis: 'x' }); run = null; }
      if (edge && !run) run = { j0: j, n: inward };
    }
  }
  for (const s of segs) B.wall(s.a, s.b, { height: 3.5, thickness: 0.3, material: wallMat, name: 'Parede da masmorra' });
  // portas: corredor de largura 1 entrando perpendicular numa sala (uma por aresta)
  const doors = [];
  const openingsByRoom = new Map();
  const doorKeys = new Set();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (at(i, j) !== 2) continue;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (at(i + di, j + dj) !== 1) continue;
      const rid = roomOf[(j + dj) * N + (i + di)];
      let a, b, side;
      if (di === 1) { a = [W(i + 1), W(j)]; b = [W(i + 1), W(j + 1)]; side = 'left'; }
      else if (di === -1) { a = [W(i), W(j)]; b = [W(i), W(j + 1)]; side = 'right'; }
      else if (dj === 1) { a = [W(i), W(j + 1)]; b = [W(i + 1), W(j + 1)]; side = 'back'; }
      else { a = [W(i), W(j)]; b = [W(i + 1), W(j)]; side = 'front'; }
      const list = openingsByRoom.get(rid) || [];
      const t0 = side === 'left' || side === 'right' ? Math.min(a[1], b[1]) : Math.min(a[0], b[0]);
      list.push({ side, t0, t1: t0 + cs });
      openingsByRoom.set(rid, list);
      const perp = di !== 0 ? [at(i, j - 1), at(i, j + 1)] : [at(i - 1, j), at(i + 1, j)];
      const k = `${a}|${b}`;
      if (perp[0] === 0 && perp[1] === 0 && !doorKeys.has(k) && R.chance(0.65)) { doorKeys.add(k); doors.push({ a, b, locked: R.chance(0.15) }); }
    }
  }
  for (const d of doors) B.door(d.a, d.b, { height: 2.4, color: '#4a3320', state: d.locked ? 'locked' : 'closed', name: d.locked ? 'Porta trancada' : 'Porta' });
  // pisos: salas + corredores (retângulos gulosos)
  for (const r of rooms) {
    B.prop('floor', (W(r.x) + W(r.x + r.w)) / 2, 0.02, (W(r.y) + W(r.y + r.h)) / 2, 0, { name: 'Piso', collider: 'none', surface: 'stone', params: { w: r.w * cs, d: r.h * cs, thickness: 0.1, material: R.chance(0.5) ? 'cobblestone' : 'stone' } });
  }
  const seen = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (at(i, j) !== 2 || seen[j * N + i]) continue;
    let w = 0; while (i + w < N && at(i + w, j) === 2 && !seen[j * N + i + w]) w++;
    let h = 1;
    outer: while (j + h < N) { for (let k = 0; k < w; k++) if (at(i + k, j + h) !== 2 || seen[(j + h) * N + i + k]) break outer; h++; }
    for (let jj = j; jj < j + h; jj++) for (let ii = i; ii < i + w; ii++) seen[jj * N + ii] = 1;
    B.prop('floor', (W(i) + W(i + w)) / 2, 0.02, (W(j) + W(j + h)) / 2, 0, { name: 'Piso do corredor', collider: 'none', surface: 'stone', params: { w: w * cs, d: h * cs, thickness: 0.1, material: 'stone' } });
  }
  // conteúdo das salas
  const kinds = ['storage', 'library', 'crypt', 'barracks', 'altar', 'prison', 'treasure'];
  const dl = R.shuffle(kinds);
  rooms.forEach((r, idx) => {
    const openings = openingsByRoom.get(r.id) || [];
    const room = { x0: W(r.x), x1: W(r.x + r.w), z0: W(r.y), z1: W(r.y + r.h), y: 0.02, level: 0, insets: { back: 0.17, front: 0.17, left: 0.17, right: 0.17 }, openings, windows: [] };
    const F = new Furnisher(B, room, makeRng(`${o.seed}-sala-${idx}`));
    const type = idx === 0 ? 'start' : dl[(idx - 1) % dl.length];
    const cx = (room.x0 + room.x1) / 2, cz = (room.z0 + room.z1) / 2;
    // tochas nas paredes
    if (o.lights !== false) {
      const nT = clamp(Math.round((r.w + r.h) / 6), 1, 3);
      for (let k = 0; k < nT; k++) {
        const s = F.wallSpot(0.3, 0.2, false);
        if (!s) break;
        B.item('torch-wall', s.x - Math.sin(s.rot) * 0.08, 0, s.z - Math.cos(s.rot) * 0.08, s.rot, {}); // V6 (16): origem no chão
        const ix = s.x + Math.sin(s.rot) * 0.45, iz = s.z + Math.cos(s.rot) * 0.45;
        B.light(ix, 2.0, iz, { kelvin: 1900, intensity: 4, distance: 8, animation: 'flicker', castShadow: k === 0, name: 'Tocha' });
      }
    }
    if (idx === 0) B.push(createEntity('note', { name: 'Entrada', title: 'Entrada da masmorra', text: 'O ar é frio e úmido. Ecos distantes ecoam pelos corredores.', icon: '🚩', position: [r3(cx), 0, r3(cz)], hidden: true, groupId: B.groupId }));
    if (o.furnish !== false) {
      const put = (id) => F.wallItem(id);
      switch (type) {
        case 'start': put('barrel-wine'); put('crate-wood'); break;
        case 'storage': for (const id of ['crate-wood', 'crate-wood', 'barrel-wine', 'sack', 'barrel-wine', 'crate-wood']) put(id); break;
        case 'library': put('bookshelf-old'); put('bookshelf-old'); put('bookshelf-old'); F.tableSet('table-long', 'stool', 2); put('candelabra'); break;
        case 'crypt': { const s = F.centerItem('sarcophagus'); put('skull-pile'); put('candelabra'); if (s) B.light(s.x, 1.2, s.z, { color: '#7fa8ff', intensity: 1.5, distance: 5, animation: 'pulse', name: 'Brilho' }); break; }
        case 'barracks': put('weapon-rack'); put('bed-medieval'); put('bed-medieval'); put('chair-wood'); put('chest-drawers-old'); break;
        case 'altar': {
          F.centerItem('ritual-circle');
          const s = put('altar');
          for (let k = 0; k < (s ? 2 : 1); k++) {
            const b = F.wallItem('brazier');
            if (b && o.lights !== false) { const lt = B.light(b.x, 1.2, b.z, { kelvin: 1700, intensity: 4, distance: 7, animation: 'flicker', name: 'Braseiro' }); const em = B.emitter(b.x, 0.95, b.z, { size: [0.4, 0.6, 0.4], intensity: 0.55 }); linkFire(b.ents[0], lt, em); }
          }
          break;
        }
        case 'prison': put('cage'); put('prison-bars'); put('skull-pile'); put('sack'); break;
        case 'treasure': {
          F.centerItem('treasure-pile');
          const s = F.wallSpot(1.0, 0.6, false);
          if (s) B.prop('chest', s.x, 0.02, s.z, s.rot, { name: 'Baú do tesouro', extra: { interact: { type: 'chest', state: 'closed', items: [{ id: uid('it'), name: 'Moedas de ouro', icon: '🪙', qty: R.int(20, 200), description: '' }, { id: uid('it'), name: 'Poção', icon: '🧪', qty: 1, description: 'Um líquido brilhante.' }] } } });
          put('pillar-broken');
          break;
        }
        default: break;
      }
      if (r.w * r.h >= 50 && R.chance(0.6)) {
        for (const [fx, fz] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
          const x = room.x0 + (room.x1 - room.x0) * fx, z = room.z0 + (room.z1 - room.z0) * fz;
          F.place(R.chance(0.8) ? 'pillar-stone' : 'pillar-broken', x, z, 0, { pad: 0.1 });
        }
      }
      if (R.chance(0.35)) { const s = F.wallSpot(1.0, 0.6, false); if (s) B.prop('chest', s.x, 0.02, s.z, s.rot, { name: 'Baú', extra: { interact: { type: 'chest', state: 'closed', items: [] } } }); }
      F.ensurePassable(openings.map(op => F.doorPoint(op)));
    }
  });
  // armadilhas nos corredores
  if (o.traps !== false) {
    const cells = [];
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) if (at(i, j) === 2 && [at(i + 1, j), at(i - 1, j), at(i, j + 1), at(i, j - 1)].every(v => v !== 1)) cells.push([i, j]);
    const traps = [
      { name: 'Placa de pressão', damage: '2d6', vfx: 'explosion', sound: 'trap', message: 'Espinhos saltam do chão!' },
      { name: 'Dardos envenenados', damage: '1d4', vfx: 'poison', sound: 'trap', condition: 'envenenado', message: 'Dardos disparam das paredes!' },
      { name: 'Jato de fogo', damage: '3d6', vfx: 'fire', sound: 'explosion', message: 'Chamas irrompem das frestas!' },
    ];
    for (const [i, j] of R.shuffle(cells).slice(0, bySize(o, [1, 2, 3]))) {
      const t = R.pick(traps);
      B.push(createEntity('zone', { name: t.name, position: [r3(W(i) + cs / 2), 0, r3(W(j) + cs / 2)], size: [cs, 2, cs], hidden: true, groupId: B.groupId, trap: { enabled: true, armed: true, once: true, damage: t.damage, saveFormula: '', dc: 12, sound: t.sound, vfx: t.vfx, condition: t.condition || '', message: t.message } }));
    }
  }
  const half = (N * cs) / 2;
  B.push(createEntity('reverb', { name: 'Eco da masmorra', position: [0, 0, 0], size: [N * cs, 4, N * cs], preset: 'hall', wet: 0.5, groupId: B.groupId }));
  return {
    entities: B.ents,
    scene: {
      name: 'Masmorra',
      environment: { sky: false, skyPreset: 'night', timeOfDay: 22, ambient: 0.55, fog: { enabled: true, color: '#1d2026', density: 0.012, height: 1.6, falloff: 0.6, noise: 0.5 } },
      vision: { fogOfWar: true, globalLight: false },
      weather: { type: 'dust', intensity: 0.25 },
      background: { color: '#232427' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 5, minZ: -half - 5, size: N * cs + 10 },
    },
  };
}

// ------------------------------------------------------------------ caverna
function genCave(o, R) {
  const N = bySize(o, [40, 56, 72]);
  let g = new Uint8Array(N * N); // 1 = rocha
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) g[j * N + i] = (i < 2 || j < 2 || i >= N - 2 || j >= N - 2) ? 1 : (R.next() < 0.46 ? 1 : 0);
  const cnt = (gr, i, j) => { let c = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const x = i + di, y = j + dj; c += (x < 0 || y < 0 || x >= N || y >= N) ? 1 : gr[y * N + x]; } return c; };
  for (let it = 0; it < 5; it++) {
    const ng = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const c = cnt(g, i, j); ng[j * N + i] = (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) ? 1 : (c >= 5 ? 1 : c <= 3 ? 0 : g[j * N + i]); }
    g = ng;
  }
  // maior região de piso
  const lab = new Int32Array(N * N).fill(-1);
  let best = -1, bestSize = 0;
  for (let s = 0; s < N * N; s++) {
    if (g[s] || lab[s] >= 0) continue;
    const st = [s]; lab[s] = s; let size = 0;
    while (st.length) { const c = st.pop(); size++; const i = c % N, j = (c / N) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + di, y = j + dj; if (x < 0 || y < 0 || x >= N || y >= N) continue; const k = y * N + x; if (!g[k] && lab[k] < 0) { lab[k] = s; st.push(k); } } }
    if (size > bestSize) { bestSize = size; best = s; }
  }
  for (let k = 0; k < N * N; k++) if (!g[k] && lab[k] !== best) g[k] = 1;
  const cs = 1;
  const X = i => (i - N / 2) * cs;
  // marching squares (amostras nos centros das células)
  const solid = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 1 : g[j * N + i]);
  const segs = [];
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const tl = solid(i, j), tr = solid(i + 1, j), br = solid(i + 1, j + 1), bl = solid(i, j + 1);
    const c = tl * 8 + tr * 4 + br * 2 + bl;
    if (c === 0 || c === 15) continue;
    const T = [i + 1, j + 0.5], Rr = [i + 1.5, j + 1], Bm = [i + 1, j + 1.5], Lm = [i + 0.5, j + 1];
    const add = (p, q) => segs.push([p, q]);
    switch (c) {
      case 1: case 14: add(Lm, Bm); break;
      case 2: case 13: add(Bm, Rr); break;
      case 3: case 12: add(Lm, Rr); break;
      case 4: case 11: add(T, Rr); break;
      case 5: add(Lm, T); add(Bm, Rr); break;
      case 6: case 9: add(T, Bm); break;
      case 7: case 8: add(Lm, T); break;
      case 10: add(T, Rr); add(Lm, Bm); break;
      default: break;
    }
  }
  // encadeia segmentos em polilinhas
  const key = p => `${p[0]},${p[1]}`;
  const adj = new Map();
  segs.forEach((s, idx) => { for (const p of s) { const k = key(p); if (!adj.has(k)) adj.set(k, []); adj.get(k).push(idx); } });
  const used = new Uint8Array(segs.length);
  const lines = [];
  for (let s = 0; s < segs.length; s++) {
    if (used[s]) continue;
    used[s] = 1;
    const line = [segs[s][0], segs[s][1]];
    for (const dir of [1, 0]) {
      let guard = 0;
      while (guard++ < 10000) {
        const end = dir ? line[line.length - 1] : line[0];
        const nxt = (adj.get(key(end)) || []).find(k => !used[k]);
        if (nxt === undefined) break;
        used[nxt] = 1;
        const [p, q] = segs[nxt];
        const np = key(p) === key(end) ? q : p;
        if (dir) line.push(np); else line.unshift(np);
      }
    }
    lines.push(line);
  }
  const rdp = (pts, eps) => {
    if (pts.length < 3) return pts;
    const [a, b] = [pts[0], pts[pts.length - 1]];
    let idx = -1, dmax = 0;
    for (let k = 1; k < pts.length - 1; k++) {
      const d = distToPoly(pts[k][0], pts[k][1], [a, b]);
      if (d > dmax) { dmax = d; idx = k; }
    }
    if (dmax > eps) return [...rdp(pts.slice(0, idx + 1), eps).slice(0, -1), ...rdp(pts.slice(idx), eps)];
    return [a, b];
  };
  let eps = 0.55, simplified;
  for (let tries = 0; tries < 6; tries++) {
    simplified = lines.filter(l => l.length > 2).map(l => rdp(l, eps));
    const n = simplified.reduce((s, l) => s + l.length - 1, 0);
    if (n <= 190) break;
    eps *= 1.4;
  }
  const B = new Builder({ groupId: uid('caverna-') });
  const wallKeys = new Set();
  for (const l of simplified) for (let k = 1; k < l.length; k++) {
    const a = [X(l[k - 1][0]), X(l[k - 1][1])], b = [X(l[k][0]), X(l[k][1])];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.3) continue;
    const wk = [a.join(','), b.join(',')].sort().join('|');
    if (wallKeys.has(wk)) continue; // segmentos repetidos entre polilinhas
    wallKeys.add(wk);
    B.wall(a, b, { height: 4, thickness: 0.6, material: 'rock', color: '#ffffff', name: 'Rocha' });
  }
  let mi = N, ma = 0, mj = N, mb = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (!g[j * N + i]) { mi = Math.min(mi, i); ma = Math.max(ma, i); mj = Math.min(mj, j); mb = Math.max(mb, j); }
  const fx0 = X(mi), fx1 = X(ma + 1), fz0 = X(mj), fz1 = X(mb + 1);
  B.prop('floor', (fx0 + fx1) / 2 + 0.5, 0.02, (fz0 + fz1) / 2 + 0.5, 0, { name: 'Chão da caverna', collider: 'none', surface: 'stone', params: { w: fx1 - fx0 + 2, d: fz1 - fz0 + 2, thickness: 0.1, material: 'rock' } });
  const floorCells = [], nearWall = [], open = [];
  for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
    if (g[j * N + i]) continue;
    floorCells.push([i, j]);
    let walls = 0, open2 = true;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const v = g[(j + dj) * N + i + di]; if (v) { open2 = false; if (Math.abs(di) <= 1 && Math.abs(dj) <= 1) walls++; } }
    if (walls >= 2) nearWall.push([i, j]);
    if (open2) open.push([i, j]);
  }
  const C = ([i, j]) => [X(i) + 0.5, X(j) + 0.5];
  const usedCells = new Set();
  const take = (list, n) => R.shuffle(list).filter(c => { const k = key(c); if (usedCells.has(k)) return false; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) usedCells.add(key([c[0] + di, c[1] + dj])); return true; }).slice(0, n);
  // rochas soltas sem colisão (não fecham as passagens estreitas da caverna)
  for (const c of take(nearWall, bySize(o, [10, 16, 22]))) { const [x, z] = C(c); const id = R.pick(['rock', 'rock-cluster', 'rock']); B.item(id, x, 0.02, z, R.range(0, 6.28), { collider: 'none', scale: id === 'rock' && R.chance(0.4) ? [0.7, 1.9, 0.7] : [1, 1, 1] }); }
  if (o.lights !== false) {
    for (const c of take(nearWall, bySize(o, [3, 5, 7]))) {
      const [x, z] = C(c);
      B.item('mushroom-glow', x, 0.02, z, R.range(0, 6.28), {});
      B.light(x, 0.6, z, { color: '#3fe0c5', intensity: 2, distance: 5, animation: 'pulse', animSpeed: 0.5, animStrength: 0.4, name: 'Cogumelos' });
    }
    for (const c of take(open.length ? open : floorCells, bySize(o, [2, 3, 4]))) {
      const [x, z] = C(c);
      B.item('crystal', x, 0.02, z, R.range(0, 6.28), {});
      B.light(x, 1.2, z, { color: R.pick(['#9a6bff', '#5aa8ff', '#ff6bd8']), intensity: 3, distance: 6, animation: 'pulse', animSpeed: 0.7, name: 'Cristal' });
    }
  }
  const freeOpen = open.filter(c => !usedCells.has(key(c)));
  if (freeOpen.length > 10) {
    const [x, z] = C(R.pick(freeOpen));
    B.push(createEntity('water', { name: 'Poça subterrânea', position: [r3(x), 0.12, r3(z)], size: [3.5, 3.5], shallowColor: '#2b8a8f', deepColor: '#06222e', waveHeight: 0.02, waveSpeed: 0.4, groupId: B.groupId }));
  }
  B.push(createEntity('reverb', { name: 'Eco da caverna', position: [0, 0, 0], size: [N * cs, 5, N * cs], preset: 'cave', wet: 0.7, groupId: B.groupId }));
  const start = C(R.pick(floorCells));
  B.push(createEntity('note', { name: 'Entrada', title: 'Entrada da caverna', text: 'Gotas ecoam na escuridão.', icon: '🚩', position: [r3(start[0]), 0, r3(start[1])], hidden: true, groupId: B.groupId }));
  // V9 (5.10): teto, formações e poças (build/caveDress.js, se carregado). Depois de todo uso de R: a caverna é a mesma.
  EXTRA_BUILDINGS.caveDress?.(o, { B, g, N, X, start });
  return {
    entities: B.ents,
    scene: {
      name: 'Caverna',
      environment: { sky: false, skyPreset: 'night', timeOfDay: 23, ambient: 0.4, fog: { enabled: true, color: '#14262a', density: 0.022, height: 2, falloff: 0.5, noise: 0.7 } },
      vision: { fogOfWar: true, globalLight: false },
      weather: { type: 'dust', intensity: 0.2 },
      background: { color: '#1a1a1c' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -N / 2 - 5, minZ: -N / 2 - 5, size: N + 10 },
    },
  };
}

// ------------------------------------------------------------------ taverna
function genTavern(o, R) {
  const w = bySize(o, [12, 15, 18]), d = bySize(o, [10.5, 12, 13.5]);
  const house = generateHouse({ style: 'medieval', material: o.material || 'wood', width: w, depth: d, floors: 2, roof: 'gable', program: 'tavern', seed: o.seed, furnish: o.furnish !== false, interiorWalls: true, detail: o.furnish === false ? 'none' : 'full', name: 'Taverna' });
  const [W, D] = house.size;
  const B = new Builder({ groupId: house.groupId });
  B.ents = house.entities;
  const occ = new Occupancy();
  occ.add({ x0: -W / 2 - 0.5, x1: W / 2 + 0.5, z0: -D / 2 - 0.5, z1: D / 2 + 1.8 }); // casa + frente da porta
  const big = Math.max(W, D) + 14;
  B.prop('floor', 0, 0.006, 0, 0, { name: 'Pátio', collider: 'none', surface: 'stone', params: { w: big, d: big, thickness: 0.05, material: 'cobblestone' } });
  const fz = D / 2 + 3;
  if (occ.take('veh:cart', -W / 2 - 3, fz + 0.5, 0.3)) B.vehicle('cart', -W / 2 - 3, 0.006, fz + 0.5, 0.3);
  if (occ.take('well', W / 2 + 3.5, fz + 1, 0)) B.item('well', W / 2 + 3.5, 0.006, fz + 1, 0, {});
  for (let k = 0; k < 4; k++) {
    const id = R.pick(['barrel-wine', 'crate-wood', 'hay-bale', 'keg']), x = W / 2 + 1.2, z = -D / 2 + 1 + k * 1.3, rot = R.range(-0.3, 0.3);
    if (occ.take(id, x, z, rot, 0.05)) B.item(id, x, 0.006, z, rot, {});
  }
  if (o.lights !== false) {
    for (const sx of [-1, 1]) {
      B.item('torch-wall', sx * 1.6, 0, D / 2 + 0.12, 0, {}); // V6 (16): origem no chão (o modelo já sobe 1,55 m)
      B.light(sx * 1.6, 2.0, D / 2 + 0.6, { kelvin: 1900, intensity: 4, distance: 8, animation: 'flicker', name: 'Tocha da entrada' });
    }
  }
  return {
    entities: B.ents,
    scene: {
      name: 'Taverna',
      environment: { sky: true, skyPreset: 'night', timeOfDay: 20.5, ambient: 0.8, fog: { enabled: false } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.5 },
      background: { color: '#3b3d40' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: boundsOf(B.ents, 10),
    },
  };
}

// ------------------------------------------------------------------ vila
function genVillage(o, R) {
  const size = bySize(o, [60, 84, 110]);
  const nHouses = bySize(o, [4, 7, 10]);
  const half = size / 2;
  const roads = [];
  const wig = (pts) => pts.map(([x, z], k) => (k === 0 || k === pts.length - 1 ? [x, z] : [r3(x + R.range(-2, 2)), r3(z + R.range(-2, 2))]));
  roads.push(wig(Array.from({ length: 7 }, (_, k) => [-half + 4 + (k / 6) * (size - 8), 0])));
  if (o.size !== 'small') roads.push(wig(Array.from({ length: 7 }, (_, k) => [0, -half + 4 + (k / 6) * (size - 8)])));
  const ops = [{ op: 'fill', layer: 'grass' }];
  for (const r of roads) ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: r, radius: 1.8, strength: 1 });
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: circlePts(0, 0, 3.5, 14), radius: 2.2, strength: 1 });
  const ents = [terrainEntity(size, ops, { density: 5 })];
  const occ = new Occupancy();
  // praça: poço + barracas
  const vg = uid('vila-');
  const P = new Builder({ groupId: vg });
  P.ents = ents;
  P.item('well', 0, 0, 0, 0, {});
  occ.take('well', 0, 0, 0, 0.6);
  for (let k = 0; k < bySize(o, [2, 3, 4]); k++) {
    const a = (k / bySize(o, [2, 3, 4])) * Math.PI * 2 + 0.7;
    const x = Math.cos(a) * 7, z = Math.sin(a) * 7, rot = -a - Math.PI / 2;
    if (occ.take('market-stall', x, z, rot, 0.4)) P.item('market-stall', x, 0, z, rot, { params: stallParamsAt(x, z, 'medieval') });
  }
  const placed = [{ x0: -9, x1: 9, z0: -9, z1: 9 }];
  const roadDist = (x, z) => Math.min(...roads.map(rd => distToPoly(x, z, rd)));
  // V5 (60): igreja da vila (build/church.js), de frente para uma estrada
  const church = EXTRA_BUILDINGS.church;
  if (church && o.church !== false && (o.size !== 'small' || R.chance(0.5))) {
    const csize = o.size === 'large' ? 'medium' : 'small';
    const cw = (csize === 'medium' ? 13.5 : 12) + 7, cd = csize === 'medium' ? 21 : 18; // largura com a torre
    for (let k = 0; k < 160; k++) {
      const road = R.pick(roads);
      const t = R.range(0.15, 0.85);
      const idx = Math.min(road.length - 2, Math.floor(t * (road.length - 1)));
      const [ax, az] = road[idx], [bx, bz] = road[idx + 1];
      const f = t * (road.length - 1) - idx;
      const px = ax + (bx - ax) * f, pz = az + (bz - az) * f;
      const horiz = Math.abs(bx - ax) > Math.abs(bz - az);
      const side = R.chance(0.5) ? 1 : -1;
      const off = 2.2 + cd / 2 + 1.5;
      const cx = horiz ? px : px + side * off, cz = horiz ? pz + side * off : pz;
      const rot = horiz ? (side > 0 ? 180 : 0) : (side > 0 ? 270 : 90);
      const hw = (horiz ? cw : cd) / 2 + 1.2, hd = (horiz ? cd : cw) / 2 + 1.2;
      const box = { x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd };
      if (Math.abs(cx) + hw > half - 2 || Math.abs(cz) + hd > half - 2) continue;
      if (placed.some(p => overlap(box, p))) continue;
      if (roadDist(cx, cz) < Math.min(cw, cd) / 2 + 1.5) continue;
      placed.push(box); occ.add(box); clearGrassUnder(ents[0], box);
      const ch = church({ style: 'medieval', seed: `${o.seed}-igreja`, size: csize, origin: [r3(cx), r3(cz)], rotation: rot, furnish: o.furnish !== false, lights: o.lights !== false });
      ents.push(...ch.entities);
      break;
    }
  }
  let made = 0, attempts = 0;
  const budget = bySize(o, [420, 620, 760]); // teto de entidades das casas (mobiliadas por inteiro)
  while (made < nHouses && attempts++ < 400 && ents.length < budget) {
    const road = R.pick(roads);
    const t = R.range(0.08, 0.92);
    const idx = Math.min(road.length - 2, Math.floor(t * (road.length - 1)));
    const [ax, az] = road[idx], [bx, bz] = road[idx + 1];
    const f = t * (road.length - 1) - idx;
    const px = ax + (bx - ax) * f, pz = az + (bz - az) * f;
    const horiz = Math.abs(bx - ax) > Math.abs(bz - az);
    const side = R.chance(0.5) ? 1 : -1;
    const twoFloors = R.chance(0.3);
    const w = twoFloors ? 9 : snapTo(R.range(6, 9)), d = snapTo(R.range(6, 7.5)) < 7.5 && twoFloors ? 7.5 : snapTo(R.range(6, 7.5));
    const off = 2.2 + d / 2 + 1.2;
    const cx = horiz ? px : px + side * off, cz = horiz ? pz + side * off : pz;
    const rot = horiz ? (side > 0 ? 180 : 0) : (side > 0 ? 270 : 90);
    const hw = (horiz ? w : d) / 2 + 1.5, hd = (horiz ? d : w) / 2 + 1.5;
    const box = { x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd };
    if (Math.abs(cx) + hw > half - 3 || Math.abs(cz) + hd > half - 3) continue;
    if (placed.some(p => overlap(box, p))) continue;
    if (roadDist(cx, cz) < Math.min(w, d) / 2 + 1.8) continue;
    placed.push(box);
    occ.add(box);
    clearGrassUnder(ents[0], box);
    const h = generateHouse({ style: 'medieval', material: R.pick(['wood', 'stone', 'brick', 'plaster', 'wood']), width: w, depth: d, floors: twoFloors ? 2 : 1, roof: R.chance(0.75) ? 'gable' : 'hip', origin: [r3(cx), r3(cz)], rotation: rot, seed: `${o.seed}-casa-${made}`, furnish: o.furnish !== false, detail: o.furnish === false ? 'none' : 'full', interiorWalls: true });
    ents.push(...h.entities);
    // objetos encostados na fachada, longe da porta
    const [HW, HD] = h.size;
    const door = h.entities.find(e => e.kind === 'door' && e.name === 'Porta de entrada');
    const hb = new Builder({ groupId: h.groupId, origin: [cx, cz], rotation: rot });
    hb.ents = ents;
    const local = new Occupancy();
    if (door) {
      // porta em coordenadas locais (desfaz a rotação)
      const th = rot * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
      const loc = p => { const dx = p[0] - cx, dz = p[1] - cz; return [dx * c - dz * s, dx * s + dz * c]; };
      const a = loc(door.a), b = loc(door.b);
      local.add({ x0: Math.min(a[0], b[0]) - 0.8, x1: Math.max(a[0], b[0]) + 0.8, z0: HD / 2 - 0.5, z1: HD / 2 + 2.2 });
    }
    for (let k = 0; k < R.int(1, 3); k++) {
      const id = R.pick(['barrel-wine', 'crate-wood', 'hay-bale', 'sack']), x = R.range(-HW / 2 + 0.6, HW / 2 - 0.6), z = HD / 2 + 0.7, r = R.range(-0.4, 0.4);
      if (local.take(id, x, z, r, 0.1)) hb.item(id, x, 0, z, r, {});
    }
    if (R.chance(0.5)) hb.prop('fence', 0, 0, -HD / 2 - 2.5, 0, { name: 'Cerca', params: { length: HW + 2, height: 1.1, style: R.pick(['wood', 'picket']) }, surface: 'wood' });
    made++;
  }
  // carroças nas margens das estradas
  for (let k = 0; k < bySize(o, [1, 2, 3]); k++) {
    const rd = R.pick(roads); const p = rd[R.int(1, rd.length - 2)];
    const x = p[0] + R.range(-1, 1) + 2.8, z = p[1] + 2.8, rot = R.range(0, 6.28);
    const kind = R.chance(0.25) ? 'carriage' : 'cart';
    if (occ.take('veh:' + kind, x, z, rot, 0.3)) P.vehicle(kind, x, 0, z, rot);
  }
  addTrees(ents, R, { count: bySize(o, [16, 30, 34]), half, avoid: (x, z) => roadDist(x, z) < 4 || !occ.free({ x0: x - 1.2, x1: x + 1.2, z0: z - 1.2, z1: z + 1.2 }), species: ['oak', 'birch', 'oak', 'pine'], season: o.season, occ });
  return {
    entities: ents,
    scene: {
      name: 'Vila',
      environment: { sky: true, skyPreset: 'day', timeOfDay: 11, ambient: 1, fog: { enabled: false } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.5 },
      background: { color: '#4a6b34' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 5, minZ: -half - 5, size: size + 10 },
    },
  };
}

/** Espalha árvores (prop 'tree') e vegetação baixa sem sobrepor (occ opcional). */
export function addTrees(ents, R, { count, half, avoid = () => false, species = ['oak', 'pine', 'birch'], season = 'summer', minR = 0, undergrowth = 0.5, occ = null }) {
  const pts = [];
  let tries = 0;
  while (pts.length < count && tries++ < count * 30) {
    const x = R.range(-half + 2, half - 2), z = R.range(-half + 2, half - 2);
    if (Math.hypot(x, z) < minR) continue;
    if (avoid(x, z)) continue;
    if (pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3.2)) continue;
    pts.push([x, z]);
    occ?.add({ x0: x - 0.6, x1: x + 0.6, z0: z - 0.6, z1: z + 0.6 });
    const sp = R.pick(species);
    ents.push(createEntity('prop', { name: 'Árvore', primitive: 'tree', params: { species: sp, season: season || 'summer', height: r3(R.range(sp === 'pine' ? 7 : 5.5, sp === 'pine' ? 12 : 9)), seed: R.int(1, 99999), wind: 0.6 }, position: [r3(x), 0, r3(z)], rotation: [0, r3(R.range(0, 6.28)), 0], collider: 'none', surface: 'grass', noCompanions: true }));
  }
  const low = Math.round(count * undergrowth);
  const lowIds = ['bush', 'bush', 'rock', 'flowers', 'stump', 'log', 'mushroom', 'rock-cluster'];
  const lowOcc = occ || new Occupancy();
  for (let k = 0, t = 0; k < low && t < low * 20; t++) {
    const x = R.range(-half + 2, half - 2), z = R.range(-half + 2, half - 2);
    if (Math.hypot(x, z) < minR || avoid(x, z)) continue;
    const id = R.pick(lowIds);
    const rot = r3(R.range(0, 6.28));
    if (pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 1.2)) continue;
    if (!lowOcc.take(id, x, z, rot, 0.1)) continue;
    const m = PACK[id];
    ents.push(createEntity('prop', { name: m[3], primitive: 'pack:' + id, params: {}, position: [r3(x), 0, r3(z)], rotation: [0, rot, 0], collider: m[4] || 'box', noCompanions: true }));
    k++;
  }
  return pts;
}

// ------------------------------------------------------------------ floresta
function genForest(o, R) {
  const size = bySize(o, [50, 70, 90]);
  const half = size / 2;
  const path = [];
  const n = 9;
  for (let k = 0; k <= n; k++) path.push([r3(R.range(-6, 6) + Math.sin(k * 0.9) * 5), r3(-half + 3 + (k / n) * (size - 6))]);
  const ops = [{ op: 'fill', layer: 'grass' }, { op: 'stroke', layer: 'dirt', mode: 'paint', points: path, radius: 1.5, strength: 1 }];
  for (let k = 0; k < bySize(o, [4, 6, 8]); k++) {
    let x, zz, guard = 0;
    do { x = R.range(-half + 6, half - 6); zz = R.range(-half + 6, half - 6); } while (distToPoly(x, zz, path) < 9 && guard++ < 30);
    ops.push({ op: 'stroke', layer: 'grass', mode: 'raise', points: [[r3(x), r3(zz)]], radius: r3(R.range(5, 10)), strength: r3(R.range(0.3, 0.7)) });
  }
  const ents = [terrainEntity(size, ops, { density: 7, height: 0.4 })];
  // clareira com ruínas (reservada antes das árvores)
  const cp = path[Math.floor(path.length / 2)];
  const cx = cp[0] + 8, cz = cp[1];
  const occ = new Occupancy();
  occ.add({ x0: cx - 5.5, x1: cx + 5.5, z0: cz - 5.5, z1: cz + 5.5 });
  addTrees(ents, R, { count: bySize(o, [40, 70, 100]), half, avoid: (x, zz) => distToPoly(x, zz, path) < 3 || !occ.free({ x0: x - 1, x1: x + 1, z0: zz - 1, z1: zz + 1 }), species: ['oak', 'pine', 'pine', 'birch'], season: o.season, undergrowth: 0.6, occ });
  const B = new Builder({ groupId: uid('floresta-') });
  B.ents = ents;
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; B.item(R.chance(0.6) ? 'pillar-broken' : 'pillar-stone', cx + Math.cos(a) * 4, 0, cz + Math.sin(a) * 4, a, {}); }
  B.item('statue', cx, 0, cz, R.range(0, 6.28), { params: statueParams(cx, cz) });
  return {
    entities: ents,
    scene: {
      name: 'Floresta',
      environment: { sky: true, skyPreset: 'afternoon', timeOfDay: 16.5, ambient: 1, fog: { enabled: true, color: '#a9b8a2', density: 0.008, height: 3, falloff: 0.4, noise: 0.6 } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.5, layers: [{ type: 'fireflies', intensity: 0.35 }, { type: 'leaves', intensity: 0.3 }] },
      background: { color: '#3f5a2c' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 5, minZ: -half - 5, size: size + 10 },
    },
  };
}

// ------------------------------------------------------------------ cidade moderna
function genCity(o, R) {
  const nb = bySize(o, [2, 3, 3]);
  const block = 27, road = 9;
  const total = nb * block + (nb + 1) * road;
  const half = total / 2;
  const night = o.night ?? R.chance(0.5);
  const B = new Builder({ groupId: uid('cidade-') });
  const lineAt = k => -half + k * (block + road) + road / 2; // centro da rua k
  for (let k = 0; k <= nb; k++) {
    const c = lineAt(k);
    B.prop('floor', 0, 0.02, c, 0, { name: 'Rua', collider: 'none', surface: 'stone', params: { w: total, d: road, thickness: 0.1, material: 'asphalt' } });
    B.prop('floor', c, 0.025, 0, 0, { name: 'Rua', collider: 'none', surface: 'stone', params: { w: road, d: total, thickness: 0.1, material: 'asphalt' } });
    B.prop('floor', 0, 0.035, c, 0, { name: 'Faixa', collider: 'none', params: { w: total, d: 0.15, thickness: 0.02, material: 'concrete', color: '#f2e9a0' } });
    B.prop('floor', c, 0.04, 0, 0, { name: 'Faixa', collider: 'none', params: { w: 0.15, d: total, thickness: 0.02, material: 'concrete', color: '#f2e9a0' } });
  }
  const occ = new Occupancy();
  // postes nos cruzamentos (reservados antes do mobiliário da calçada)
  for (let i = 0; i <= nb; i++) for (let j = 0; j <= nb; j++) {
    const x = lineAt(i) + road / 2 + 0.6, z = lineAt(j) + road / 2 + 0.6;
    occ.take('streetlight', x, z, 0, 0.6);
    B.item('streetlight', x, 0.12, z, Math.PI * 1.25, {});
    if (night && o.lights !== false) B.light(x - 0.8, 5.4, z - 0.8, { kelvin: 3000, intensity: 7, distance: 14, name: 'Poste', castShadow: (i + j) % 3 === 0 });
  }
  const nBuild = nb * nb;
  // todo prédio é explorável e mobiliado em todos os andares (nada de casca vazia): a altura sai do orçamento
  const budget = bySize(o, [640, 950, 1100]) / nBuild;
  // V5 (60): uma quadra vira a igreja do bairro (build/church.js)
  const churchBlock = EXTRA_BUILDINGS.church && nb >= 2 && o.church !== false ? R.int(0, nBuild - 1) : -1;
  // V5 (pacote P): boate (sempre que couber), cafeteria e sorveteria (cidades de 9 quadras) — places/gen.js
  const extraAt = new Map();
  const extraKeys = ['nightclub', 'cafe', 'icecream'].filter(k => EXTRA_BUILDINGS[k] && o[k] !== false && (k === 'nightclub' || nBuild >= 9));
  if (extraKeys.length && nb >= 2) { const free = R.shuffle([...Array(nBuild).keys()].filter(k => k !== churchBlock)); for (const k of extraKeys) if (free.length > 2) extraAt.set(free.shift(), k); }
  let bi = 0;
  for (let bj = 0; bj < nb; bj++) for (let bk = 0; bk < nb; bk++) {
    const cx = -half + road + bk * (block + road) + block / 2;
    const cz = -half + road + bj * (block + road) + block / 2;
    B.prop('floor', cx, 0.12, cz, 0, { name: 'Calçada', collider: 'none', surface: 'stone', params: { w: block, d: block, thickness: 0.12, material: 'concrete' } });
    if (bi === churchBlock) {
      const rot = R.pick([0, 90, 180, 270]);
      const ch = EXTRA_BUILDINGS.church({ style: 'modern', seed: `${o.seed}-igreja`, size: 'small', origin: [r3(cx), r3(cz)], rotation: rot, baseY: 0.12, furnish: o.furnish !== false, lights: o.lights !== false });
      B.ents.push(...ch.entities);
      const [CW, CD] = ch.size;
      const ext = rot % 180 === 0 ? [CW + 7, CD] : [CD, CW + 7];
      occ.add({ x0: cx - ext[0] / 2 - 0.4, x1: cx + ext[0] / 2 + 0.4, z0: cz - ext[1] / 2 - 0.4, z1: cz + ext[1] / 2 + 0.4 });
      occ.add({ x0: ch.front[0] - 2.4, x1: ch.front[0] + 2.4, z0: ch.front[1] - 2.4, z1: ch.front[1] + 2.4 });
      bi++;
      continue;
    }
    if (extraAt.has(bi)) {
      const rot = R.pick([0, 90, 180, 270]);
      const xb = EXTRA_BUILDINGS[extraAt.get(bi)]({ style: 'modern', seed: `${o.seed}-${extraAt.get(bi)}-${bi}`, size: 'small', origin: [r3(cx), r3(cz)], rotation: rot, baseY: 0.12, furnish: o.furnish !== false, lights: o.lights !== false, night, theme: o.theme });
      B.ents.push(...xb.entities);
      const [XW, XD] = xb.size;
      const ext = rot % 180 === 0 ? [XW, XD] : [XD, XW];
      occ.add({ x0: cx - ext[0] / 2 - 0.4, x1: cx + ext[0] / 2 + 0.4, z0: cz - ext[1] / 2 - 0.4, z1: cz + ext[1] / 2 + 0.4 });
      if (xb.front) occ.add({ x0: xb.front[0] - 2.2, x1: xb.front[0] + 2.2, z0: xb.front[1] - 2.2, z1: xb.front[1] + 2.2 });
      bi++;
      continue;
    }
    const w = snapTo(R.range(12, 18)), d = snapTo(R.range(12, 18));
    const perFloor = 22 + (w * d) / 5;
    const floors = clamp(Math.floor(budget / perFloor), 1, R.int(2, 4));
    const rot = R.pick([0, 90, 180, 270]);
    const h = generateHouse({
      style: 'modern', material: R.pick(['concrete', 'brick', 'metal', 'plaster']), width: w, depth: d, floors, roof: 'flat',
      origin: [r3(cx), r3(cz)], rotation: rot, seed: `${o.seed}-predio-${bi}`, baseY: 0.12, power: true,
      interiorWalls: true, furnish: o.furnish !== false, detail: floors > 2 ? 'light' : null, stairs: true, windowSpacing: 4.5, theme: o.theme,
    });
    B.ents.push(...h.entities);
    const [HW, HD] = h.size;
    const ext = (rot % 180 === 0) ? [HW, HD] : [HD, HW];
    occ.add({ x0: cx - ext[0] / 2 - 0.4, x1: cx + ext[0] / 2 + 0.4, z0: cz - ext[1] / 2 - 0.4, z1: cz + ext[1] / 2 + 0.4 });
    // frente da porta (lado +Z local girado)
    const th = rot * Math.PI / 180, fxw = cx + Math.sin(th) * (HD / 2 + 1), fzw = cz + Math.cos(th) * (HD / 2 + 1);
    occ.add({ x0: fxw - 2.2, x1: fxw + 2.2, z0: fzw - 2.2, z1: fzw + 2.2 });
    // mobiliário urbano na calçada (sem sobrepor)
    const corner = (sx, sz) => [cx + sx * (block / 2 - 1.2), cz + sz * (block / 2 - 1.2)];
    const tryPut = (id, x, z, rot2) => { if (occ.take(id, x, z, rot2, 0.25)) { B.item(id, x, 0.12, z, rot2, {}); return true; } return false; };
    const [hx, hz] = corner(R.pick([-1, 1]), R.pick([-1, 1]));
    tryPut('fire-hydrant', hx, hz, 0);
    for (let k = 0; k < 2; k++) { const [tx, tz] = corner(R.pick([-1, 1]), R.pick([-1, 1])); const pid = R.pick(['trash-can', 'bench-park', 'potted-plant']), px = tx + R.range(-3, 3); tryPut(pid, px, tz, pid === 'bench-park' ? r3(Math.atan2(px - cx, tz - cz)) : r3(R.range(0, 6.28))); } // V8 (1.6h): banco de costas para o quarteirão, de frente para a rua
    if (R.chance(0.4)) { const [dx, dz] = corner(R.pick([-1, 1]), R.pick([-1, 1])); tryPut('dumpster', dx, dz, 0); }
    bi++;
  }
  for (let k = 0; k <= nb; k++) {
    const c = lineAt(k);
    for (let m = 0; m < nb; m++) {
      const seg = -half + road + m * (block + road) + R.range(4, block - 4);
      const r1 = Math.PI / 2 * (R.chance(0.5) ? 1 : -1);
      if (R.chance(0.7) && occ.take('veh:sedan', seg, c + road / 2 - 1.3, r1, 0.3)) { const v = pickCar(R); B.vehicle(v.kind, seg, 0.02, c + road / 2 - 1.3, r1, { color: v.color }); }
      const r2 = R.chance(0.5) ? 0 : Math.PI;
      if (R.chance(0.5) && occ.take('veh:sedan', c - road / 2 + 1.3, seg, r2, 0.3)) { const v = pickCar(R); B.vehicle(v.kind, c - road / 2 + 1.3, 0.025, seg, r2, { color: v.color }); }
    }
  }
  for (let k = 0; k < bySize(o, [3, 5, 7]); k++) { const x = lineAt(R.int(0, nb)) + R.range(-3, 3), z = R.range(-half + 4, half - 4); if (occ.take('traffic-cone', x, z, 0, 0.2)) B.item('traffic-cone', x, 0.03, z, 0, {}); }
  return {
    entities: B.ents,
    scene: {
      name: 'Cidade',
      environment: { sky: true, skyPreset: night ? 'night' : 'afternoon', timeOfDay: night ? 22 : 16, ambient: 1, fog: { enabled: night, color: '#3a4250', density: 0.006, height: 4, falloff: 0.3, noise: 0.4 } },
      vision: { fogOfWar: true, globalLight: !night },
      weather: { type: 'none', intensity: 0.5 },
      background: { color: '#2e3034' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 5, minZ: -half - 5, size: total + 10 },
    },
  };
}

// ------------------------------------------------------------------ cemitério
function genGraveyard(o, R) {
  const size = bySize(o, [34, 46, 60]);
  const half = size / 2;
  const inner = half - 3;
  const paths = [[[0, -inner], [0, inner + 3]], [[-inner, 0], [inner, 0]]];
  const ops = [{ op: 'fill', layer: 'grass' }, ...paths.map(p => ({ op: 'stroke', layer: 'dirt', mode: 'paint', points: p, radius: 1.2, strength: 1 }))];
  const ents = [terrainEntity(size + 10, ops, { density: 4, color: '#56653a', height: 0.3 })];
  const B = new Builder({ groupId: uid('cemiterio-') });
  B.ents = ents;
  const occ = new Occupancy();
  occ.add({ x0: -1.6, x1: 1.6, z0: -inner, z1: inner + 3 }); occ.add({ x0: -inner, x1: inner, z0: -1.6, z1: 1.6 }); // caminhos
  // cerca de ferro com portão na frente (+Z)
  const seg = 4.5;
  const fenceLine = (a, b) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(len / seg));
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n;
      const x = a[0] + (b[0] - a[0]) * (t0 + t1) / 2, z = a[1] + (b[1] - a[1]) * (t0 + t1) / 2;
      if (Math.abs(x) < 2 && Math.abs(z - inner) < 0.5) continue; // portão
      const rot = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 0 : Math.PI / 2;
      B.prop('fence', x, 0, z, rot, { name: 'Grade', params: { length: len / n, height: 1.6, style: 'iron' }, surface: 'metal' });
    }
  };
  fenceLine([-inner, -inner], [inner, -inner]);
  fenceLine([inner, -inner], [inner, inner]);
  fenceLine([inner, inner], [-inner, inner]);
  fenceLine([-inner, inner], [-inner, -inner]);
  // W5: a cerca também reserva o seu lugar (antes um caixão de canto nascia por cima dela)
  occ.add({ x0: -inner - 0.2, x1: inner + 0.2, z0: -inner - 0.2, z1: -inner + 0.2 }); occ.add({ x0: -inner - 0.2, x1: inner + 0.2, z0: inner - 0.2, z1: inner + 0.2 });
  occ.add({ x0: -inner - 0.2, x1: -inner + 0.2, z0: -inner, z1: inner }); occ.add({ x0: inner - 0.2, x1: inner + 0.2, z0: -inner, z1: inner });
  // mausoléu (área reservada)
  occ.add({ x0: -10, x1: -1, z0: -10, z1: -1 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (let x = 3; x < inner - 1.5; x += 2.4) for (let z = 3; z < inner - 1.5; z += 3) {
      if (sx < 0 && sz < 0 && x < 9 && z < 9) continue;
      if (!R.chance(0.82)) continue;
      const id = R.pick(['tombstone', 'tombstone', 'tombstone-cross', 'cross-wood']);
      const rot = Math.PI + R.range(-0.12, 0.12);
      if (!occ.take(id, sx * x, sz * z, rot, 0.1)) continue;
      B.item(id, sx * x, 0, sz * z, rot, {});
      if (R.chance(0.04)) { const cx = sx * x + 1, cz = sz * z + 1.2, cr = R.range(0, 6.28); if (occ.take('coffin', cx, cz, cr, 0.05)) B.item('coffin', cx, 0, cz, cr, {}); }
    }
  }
  const m = generateHouse({ style: 'medieval', material: 'stone', width: 6, depth: 7.5, floors: 1, roof: 'gable', origin: [-5.5, -5.5], rotation: 0, seed: `${o.seed}-mausoleu`, furnish: false, interiorWalls: false });
  ents.push(...m.entities);
  const mb = new Builder({ groupId: m.groupId, origin: [-5.5, -5.5] });
  mb.ents = ents;
  mb.item('sarcophagus', 0, 0.02, -1, 0, {});
  if (o.lights !== false) {
    for (const sx of [-1, 1]) { mb.item('candelabra', sx * 1.8, 0.02, -2.6, 0, {}); mb.light(sx * 1.8, 1.3, -2.6, { kelvin: 1800, intensity: 2.5, distance: 5, animation: 'flicker', name: 'Velas' }); }
    for (let k = 0; k < 3; k++) { const x = R.range(-inner + 3, inner - 3), z = R.range(-inner + 3, inner - 3); if (!occ.take('candle', x, z, 0, 0.2)) continue; B.item('candle', x, 0, z, 0, {}); B.light(x, 0.5, z, { kelvin: 1800, intensity: 1.5, distance: 4, animation: 'flicker', name: 'Vela' }); }
  }
  addTrees(ents, R, { count: bySize(o, [4, 6, 9]), half: inner - 2, avoid: (x, z) => !occ.free({ x0: x - 0.8, x1: x + 0.8, z0: z - 0.8, z1: z + 0.8 }), species: ['dead'], season: 'autumn', undergrowth: 0.3, occ });
  for (let k = 0; k < 10; k++) { const x = R.range(3, inner - 3), z = R.range(3, inner - 3); if (occ.take('skull-pile', x, z, 0, 0.1)) { B.item('skull-pile', x, 0, z, 0, {}); break; } }
  return {
    entities: ents,
    scene: {
      name: 'Cemitério',
      environment: { sky: true, skyPreset: 'night', timeOfDay: 23.5, ambient: 0.75, fog: { enabled: true, color: '#7c8592', density: 0.03, height: 1.4, falloff: 0.8, noise: 0.7 } },
      vision: { fogOfWar: true, globalLight: false },
      weather: { type: 'groundfog', intensity: 0.6 },
      background: { color: '#2c3328' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 8, minZ: -half - 8, size: size + 16 },
    },
  };
}

// ------------------------------------------------------------------ acampamento
function genCamp(o, R) {
  const size = bySize(o, [34, 44, 54]);
  const half = size / 2;
  const ops = [{ op: 'fill', layer: 'grass' }, { op: 'stroke', layer: 'dirt', mode: 'paint', points: circlePts(0, 0, 4.5, 16), radius: 3, strength: 1 }, { op: 'stroke', layer: 'dirt', mode: 'paint', points: [[0, 6], [2, half * 0.5], [-1, half - 2]], radius: 1.2, strength: 1 }];
  const ents = [terrainEntity(size, ops, { density: 6 })];
  const B = new Builder({ groupId: uid('acampamento-') });
  B.ents = ents;
  const occ = new Occupancy();
  const fire = B.item('campfire', 0, 0, 0, 0, {});
  occ.take('campfire', 0, 0, 0, 0.2);
  if (o.lights !== false) {
    const lt = B.light(0, 0.8, 0, { kelvin: 1800, intensity: 6, distance: 11, animation: 'flicker', castShadow: true, name: 'Fogueira' });
    const em = B.emitter(0, 0.1, 0, { size: [0.8, 1.0, 0.8], intensity: 0.7, name: 'Fogo' });
    linkFire(fire, lt, em);
  } else linkFire(fire);
  const nT = bySize(o, [3, 4, 6]);
  for (let k = 0; k < nT; k++) {
    const a = (k / nT) * Math.PI * 2 + R.range(-0.2, 0.2);
    const r = 6.5;
    const rot = Math.atan2(-Math.cos(a), -Math.sin(a));
    if (occ.take('tent', Math.cos(a) * r, Math.sin(a) * r, rot, 0.1)) B.item('tent', Math.cos(a) * r, 0, Math.sin(a) * r, rot, {});
    const id = R.pick(['crate-wood', 'sack', 'barrel-wine']), px = Math.cos(a + 0.42) * (r - 0.4), pz = Math.sin(a + 0.42) * (r - 0.4), pr = R.range(0, 6.28);
    if (occ.take(id, px, pz, pr, 0.05)) B.item(id, px, 0, pz, pr, {});
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.4;
    if (occ.take('log', Math.cos(a) * 2.3, Math.sin(a) * 2.3, -a, 0)) B.item('log', Math.cos(a) * 2.3, 0, Math.sin(a) * 2.3, -a, { name: 'Tronco (banco)' });
  }
  if (occ.take('veh:cart', 4.5, -11, 0.5, 0.2)) B.vehicle('cart', 4.5, 0, -11, 0.5);
  for (const [id, x, z, rot] of [['weapon-rack', -3.5, -10, 0.3], ['hay-bale', 7, -8, 0]]) if (occ.take(id, x, z, rot, 0.2)) B.item(id, x, 0, z, rot, {});
  if (o.furnish !== false) { const fx = 1.6, fz = 1.5; B.item('food-stew', fx, 0.02, fz, 0, {}); }
  addTrees(ents, R, { count: bySize(o, [25, 40, 55]), half, minR: 12, species: ['pine', 'pine', 'oak'], season: o.season, undergrowth: 0.5, occ });
  return {
    entities: ents,
    scene: {
      name: 'Acampamento',
      environment: { sky: true, skyPreset: 'night', timeOfDay: 21, ambient: 0.9, fog: { enabled: false } },
      vision: { fogOfWar: true, globalLight: false },
      weather: { type: 'none', intensity: 0.5, layers: [{ type: 'fireflies', intensity: 0.5 }] },
      background: { color: '#3f5a2c' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 5, minZ: -half - 5, size: size + 10 },
    },
  };
}

const GENERATORS = { dungeon: genDungeon, cave: genCave, tavern: genTavern, village: genVillage, forest: genForest, city: genCity, graveyard: genGraveyard, camp: genCamp };

/** Outros módulos (estabelecimentos, terror) acrescentam tipos de mapa: def = { id, label, icon, desc, cat, options? }. */
export function registerMapType(def, fn) {
  GENERATORS[def.id] = fn;
  const i = MAP_TYPES.findIndex(t => t.id === def.id);
  if (i >= 0) MAP_TYPES[i] = def; else MAP_TYPES.push(def);
}

/**
 * Gera um mapa completo. opts: { size: 'small'|'medium'|'large', seed, style, material, season,
 * furnish, lights, traps, night, culture, … } → { entities, scene }
 */
/**
 * V7-P2: tokens de NPC/monstro (sem nadar) dentro de uma água e abaixo do nível dela (y da entidade 'water')
 * são levados para o ponto seco mais próximo (anéis de 1,5 a 8 m); sem lugar, saem do mapa. Usa waterInfo
 * (espelho do shader). Só mexe na posição — o resto da entidade fica como o gerador deixou.
 * @returns {{ moved: number, removed: number }}
 */
export function keepOutOfWater(entities) {
  const waters = entities.filter(e => e.kind === 'water' && e.position);
  if (!waters.length) return { moved: 0, removed: 0 };
  const wetAt = (x, z, y) => waters.some(w => { const i = waterInfo(w, x, z); return !!i && i.edge > 0 && y < i.level - 0.02; });
  let moved = 0, removed = 0;
  const gone = new Set();
  for (const e of entities) {
    if (e.kind !== 'token' || !e.position || (!e.npc && !e.monster) || e.swim) continue;
    const [x, y, z] = e.position;
    if (!wetAt(x, z, y)) continue;
    let spot = null;
    for (const r of [1.5, 3, 4.5, 6, 8]) {
      for (let k = 0; k < 8 && !spot; k++) {
        const a = k * Math.PI / 4 + r;
        const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
        if (!wetAt(nx, nz, y)) spot = [nx, nz];
      }
      if (spot) break;
    }
    if (spot) { e.position = [Math.round(spot[0] * 100) / 100, y, Math.round(spot[1] * 100) / 100]; moved++; }
    else { gone.add(e); removed++; }
  }
  if (gone.size) for (let i = entities.length - 1; i >= 0; i--) if (gone.has(entities[i])) entities.splice(i, 1);
  return { moved, removed };
}

export function generateMap(type, opts = {}) {
  const fn = GENERATORS[type];
  if (!fn) throw new Error('Tipo de mapa desconhecido: ' + type);
  const o = { size: 'medium', seed: 1, furnish: true, lights: true, traps: true, ...opts };
  const out = fn(o, makeRng(`${type}-${o.seed}`));
  // V7-P2: nenhum NPC/monstro nasce dentro d'água abaixo do nível (sem estar nadando): vai para a margem
  // V9 (3.1): rede de segurança, um NPC por lugar (com os geradores certos não retira ninguém)
  const dup = oneSitterPerSeat(out.entities || []);
  if (dup) console.warn(`[mapa ${type}] ${dup} NPCs no mesmo assento, retirados`);
  const wet = keepOutOfWater(out.entities || []);
  if (wet.moved || wet.removed) console.warn(`[mapa ${type}] NPCs fora d'água: ${wet.moved} movidos, ${wet.removed} removidos`);
  out.scene ||= {};
  out.scene.bounds ||= boundsOf(out.entities, 10);
  // camadas ambientes explícitas: gerado por cima da cena atual, o mapa não herda as do anterior
  // (a vila ficava com os vaga-lumes de uma floresta/acampamento gerado antes)
  if (out.scene.weather && !out.scene.weather.layers) out.scene.weather.layers = [];
  return out;
}

export { PACK as PACK_FOOTPRINTS };
