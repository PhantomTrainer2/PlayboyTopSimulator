// V5 (pacote P, item 91) — produtos com PARÓDIAS de marcas (refrigerantes, cervejas, destilados, salgadinhos,
// doces, mercearia, remédios, higiene e limpeza) para encher mercados, lojas, cozinhas, geladeiras e prateleiras.
// Nenhum nome/logotipo real: só trocadilhos. Dados puros (cliente e servidor): o rótulo é desenhado em canvas no
// cliente (places/labels.js) e vira item consumível (valor do pacote G, nutrição/quente-gelado do pacote N).
//   PRODUCTS[id] = { id, art, name, full, cat, shape, kind, icon, price: [po|null, R$], alcohol?, effect?, nutri?, w }
//   ART = ordem das células do atlas de rótulos (célula 0 = branca, para as peças só com cor).

/** Rótulos (arte): [id, marca, subtítulo, estilo, fundo, texto, destaque] — estilo escolhe o desenho. */
export const ART = [
  ['koka', 'Koka-Lola', 'ORIGINAL', 'soda', '#c8102e', '#ffffff', '#1a1a1a'],
  ['pepsei', 'Pepsei', 'COLA', 'soda', '#1846a3', '#ffffff', '#e4002b'],
  ['fantasma', 'Fantasma', 'LARANJA', 'soda', '#ff7a00', '#ffffff', '#1f4fa8'],
  ['sprait', 'Spraite', 'LIMÃO', 'soda', '#0b8a3e', '#fff35c', '#ffffff'],
  ['guarana', 'Guaraná Pinguim', 'GUARANÁ', 'soda', '#1f7a2e', '#ffffff', '#d6262c'],
  ['tubaina', 'Tubaína Bolinha', 'TUTTI', 'soda', '#ffd400', '#b3141f', '#5a2a00'],
  ['redboi', 'Red Boi', 'ENERGY', 'energy', '#c9ced8', '#1d2f6b', '#d81e2a'],
  ['monstrao', 'Monstrão', 'ENERGIA', 'claw', '#111111', '#7cff3a', '#7cff3a'],
  ['agua', 'Cristalzinha', 'ÁGUA MINERAL', 'water', '#d8f0ff', '#0d5ea8', '#3aa0e8'],
  ['delvale', 'Del Vale Tudo', 'SUCO DE LARANJA', 'fruit', '#ff9a1a', '#ffffff', '#2e8b2e'],
  ['brahmosa', 'Brahmosa', 'CHOPP', 'beer', '#b3141f', '#ffffff', '#f2c230'],
  ['skool', 'Skool', 'PILSEN', 'beer', '#ffd200', '#c8102e', '#1a1a1a'],
  ['heinekao', 'Heinekão', 'LAGER', 'beer', '#0e6b2f', '#ffffff', '#c8102e'],
  ['coroa', 'Coroa Extra', 'CERVEZA', 'oval', '#f6e7b0', '#1d3a8a', '#c9a227'],
  ['itaipeba', 'Itaipeba', 'PILSEN', 'beer', '#e3262e', '#ffffff', '#1a1a1a'],
  ['smirnova', 'Smirnova', 'VODKA', 'spirit', '#f4f4f2', '#b3141f', '#1d3a8a'],
  ['johnny', 'Johnny Talker', 'WHISKY 12 ANOS', 'spirit', '#1a1a1a', '#e8c66a', '#b3141f'],
  ['danubio', 'Jack Danúbio', 'OLD Nº 8', 'spirit', '#0d0d0d', '#ffffff', '#cfcfcf'],
  ['pinga52', 'Pinga 52', 'CACHAÇA', 'spirit', '#f2e6c4', '#1a3a7a', '#c8102e'],
  ['jager', 'Jägermestre', 'LICOR DE ERVAS', 'oval', '#174a2a', '#f2c230', '#f4f4f2'],
  ['bacardao', 'Bacardão', 'RUM', 'spirit', '#f4f4f2', '#1a1a1a', '#c8102e'],
  ['boiada', 'Sangue de Boiada', 'VINHO TINTO', 'spirit', '#5a0b1a', '#f2e6c4', '#c9a227'],
  ['dorinhos', 'Dorinhos', 'QUEIJO NACHO', 'snack', '#d9201f', '#ffffff', '#ffb000'],
  ['rufulos', 'Rúfulos', 'ORIGINAL', 'snack', '#1f5bd6', '#ffffff', '#ffd400'],
  ['chitos', 'Chitos', 'REQUEIJÃO', 'snack', '#ff8a00', '#ffffff', '#1a8a2a'],
  ['pringuels', 'Pringuels', 'ORIGINAL', 'tube', '#c8102e', '#ffffff', '#f2e6c4'],
  ['kitkot', 'Kit Kot', 'CHOCOLATE', 'bar', '#d6001c', '#ffffff', '#5a2a10'],
  ['orelo', 'Orelo', 'RECHEADO', 'cookie', '#1b3fa8', '#ffffff', '#1a1a1a'],
  ['trakinhas', 'Trakinhas', 'MORANGO', 'cookie', '#ff4f8b', '#ffffff', '#6a2a8a'],
  ['nutelinha', 'Nutelinha', 'CREME DE AVELÃ', 'jar', '#f4f4f2', '#c8102e', '#3a1a0a'],
  ['leitemoco', 'Leite Moço', 'CONDENSADO', 'can', '#1d4fa8', '#ffffff', '#f2e6c4'],
  ['nescacau', 'Nescacau', 'ACHOCOLATADO', 'can', '#ffd400', '#5a2a10', '#c8102e'],
  ['sucrilhoes', 'Sucrilhões', 'CEREAL', 'cereal', '#1f6bd6', '#ffffff', '#ff8a00'],
  ['miojinho', 'Miojinho', 'GALINHA', 'noodle', '#f2c230', '#c8102e', '#1a1a1a'],
  ['tiojoca', 'Tio Joca', 'ARROZ TIPO 1', 'grain', '#f4f4f2', '#1d3a8a', '#c8102e'],
  ['kicalvo', 'Kicalvo', 'FEIJÃO CARIOCA', 'grain', '#c8102e', '#ffffff', '#f2c230'],
  ['pilantra', 'Café Pilantra', 'TRADICIONAL', 'coffee', '#c8102e', '#f2e6c4', '#1a1a1a'],
  ['heinsz', 'Heinsz', 'KETCHUP', 'bottle', '#c8102e', '#ffffff', '#1a8a2a'],
  ['hellmao', 'Hellmão', 'MAIONESE', 'jar', '#f4f4f2', '#1d3a8a', '#f2c230'],
  ['coqueirinho', 'Coqueirinho', 'SARDINHA', 'fish', '#1d6bb8', '#ffffff', '#f2c230'],
  ['ninhao', 'Ninhão', 'LEITE EM PÓ', 'can', '#f4f4f2', '#1d3a8a', '#c8102e'],
  ['parmalada', 'Parmalada', 'LEITE INTEGRAL', 'fruit', '#1d4fa8', '#ffffff', '#ffffff'],
  ['dorflexo', 'Dorflexo', 'DIPIRONA 300 mg', 'med', '#f4f4f2', '#1d3a8a', '#e3262e'],
  ['neosaudina', 'Neosaudina', 'DOR DE CABEÇA', 'med', '#f4f4f2', '#0e6b2f', '#ff8a00'],
  ['tylenou', 'Tylenou', 'PARACETAMOL 750', 'med', '#f4f4f2', '#c8102e', '#1d3a8a'],
  ['engove', 'Engove', 'RESSACA', 'med', '#f4f4f2', '#ff6a00', '#1d3a8a'],
  ['benegripe', 'Benegripe', 'GRIPE E RESFRIADO', 'med', '#f4f4f2', '#1a8a2a', '#e3262e'],
  ['vique', 'Vique', 'XAROPE', 'med', '#0e6b2f', '#ffffff', '#f2c230'],
  ['enho', 'Sal de Enho', 'ANTIÁCIDO', 'med', '#1d6bb8', '#ffffff', '#f4f4f2'],
  ['colgato', 'Colgato', 'CREME DENTAL', 'hyg', '#e3262e', '#ffffff', '#1d6bb8'],
  ['pombo', 'Pombo', 'SABONETE', 'hyg', '#f4f4f2', '#1d3a8a', '#c9a227'],
  ['rexonha', 'Rexonha', 'ANTITRANSPIRANTE', 'hyg', '#1d3a8a', '#ffffff', '#3ad1ff'],
  ['pumpers', 'Pumpers', 'FRALDAS', 'hyg', '#3ac1ff', '#ffffff', '#1a8a2a'],
  ['omo', 'Omô', 'LAVA ROUPAS', 'clean', '#1d3a8a', '#ffffff', '#e3262e'],
  ['ipe', 'Ipezinho', 'LAVA LOUÇAS', 'clean', '#ffd400', '#1a8a2a', '#1a1a1a'],
  ['bombrilho', 'Bombrilho', 'LÃ DE AÇO', 'clean', '#e3262e', '#ffffff', '#f2c230'],
  ['raide', 'Raide', 'MATA-INSETOS', 'clean', '#1a8a2a', '#ffd400', '#e3262e'],
  ['pokari', 'Pokari Suor', 'ION WATER', 'water', '#f4f4f2', '#1d4fa8', '#3aa0e8'],
  ['kirim', 'Kirim Ichiban', '一番', 'beer', '#c9a227', '#c8102e', '#1a1a1a'],
  ['poky', 'Poky', 'ポッキー', 'bar', '#e3262e', '#ffffff', '#5a2a10'],
  ['kapnudo', 'Kap Nudo', 'カップヌードル', 'noodle', '#f4f4f2', '#e3262e', '#1a1a1a'],
  ['neokola', 'Neo-Kola', 'SYNTH COLA', 'claw', '#1a0d2a', '#ff2fb0', '#00e5ff'],
  ['synthup', 'Synth-Up', 'NEURO BOOST', 'energy', '#0d1a2a', '#00e5ff', '#b6ff00'],
  ['racao', 'Pata Feliz', 'RAÇÃO CÃO ADULTO', 'snack', '#8a5a2b', '#ffffff', '#ffd400'],
  ['racaog', 'Gatu Feliz', 'RAÇÃO GATO', 'snack', '#3a6fb0', '#ffffff', '#ffd400'],
  ['areia', 'Miau Areia', 'AREIA HIGIÊNICA', 'snack', '#e8e0c8', '#3a2a1a', '#2e8b57'],
  ['cel', 'Telefonia Zero', 'SMARTPHONE', 'hyg', '#1a1d24', '#3ad1ff', '#ffffff'],
  ['somzao', 'Somzão', 'CAIXA DE SOM BT', 'cereal', '#111111', '#ff2fb0', '#f4f4f2'],
  ['carreg', 'Carregabem', 'CARREGADOR USB-C', 'bar', '#2b2f36', '#ffd400', '#ffffff'],
  ['boneco', 'Herói Tupiniquim', 'BONECO 30 cm', 'cereal', '#ffd400', '#1d3a8a', '#e3262e'],
  ['caderno', 'Caderno Dez Matérias', '10 MATÉRIAS', 'bar', '#1d4fa8', '#ffffff', '#f2c230'],
  ['toalha', 'Toalhão Nem Tanto', 'BANHO', 'snack', '#7ec8e3', '#1d3a8a', '#ffffff'],
  ['lencol', 'Lençol Sonhador', 'CASAL BORDADO', 'snack', '#f4f4f2', '#7a4a9a', '#e8c66a'],
  ['pilha', 'Pilhão Duracel', 'AA ALCALINA', 'bar', '#1d2a4a', '#e8c66a', '#ffffff'],
  ['pizzacong', 'Pizza Gelada', 'MUÇARELA', 'snack', '#d8ecf7', '#1d3a8a', '#e3262e'],
  ['sorvpote', 'Sorveteria da Vila', 'CREME 1 L', 'jar', '#f8c8dc', '#ffffff', '#c8102e'],
  ['banana', 'Bananas do Bairro', 'PRATA', 'fruit', '#f4e04d', '#1a1a1a', '#2e8b2e'],
  ['paofor', 'Pão Forma Fofinho', 'INTEGRAL', 'snack', '#c69255', '#ffffff', '#5a2e1c'],
  ['paofranc', 'Pão Francês do Seu Zé', 'CROCANTE', 'snack', '#e8b86b', '#5a2e1c', '#ffffff'],
];
export const ART_INDEX = Object.fromEntries(ART.map((a, i) => [a[0], i + 1])); // célula (0 = branca)

/** Formas 3D: medidas em metros [largura/raio, altura, profundidade]. */
export const SHAPES = {
  can: { cyl: true, r: 0.033, h: 0.122, top: '#c9ced6' }, tallcan: { cyl: true, r: 0.029, h: 0.165, top: '#c9ced6' },
  pet: { cyl: true, r: 0.046, h: 0.31, neck: 0.05, cap: '#e3262e', glass: '#3a1a10' }, pet600: { cyl: true, r: 0.033, h: 0.22, neck: 0.04, cap: '#e3262e', glass: '#3a1a10' },
  beer: { cyl: true, r: 0.031, h: 0.235, neck: 0.075, cap: '#c9a227', glass: '#5a3410' }, beerg: { cyl: true, r: 0.031, h: 0.235, neck: 0.075, cap: '#c9ced6', glass: '#1e5a2a' },
  spirit: { cyl: true, r: 0.043, h: 0.3, neck: 0.08, cap: '#1a1a1a', glass: '#c9b48a' }, wine: { cyl: true, r: 0.037, h: 0.31, neck: 0.1, cap: '#5a0b1a', glass: '#1a2a12' },
  tube: { cyl: true, r: 0.038, h: 0.23, top: '#c9ced6' }, jar: { cyl: true, r: 0.044, h: 0.11, top: '#f2c230', lid: 0.02 },
  bottle: { cyl: true, r: 0.03, h: 0.2, neck: 0.04, cap: '#f4f4f2', glass: '#c8102e' }, spray: { cyl: true, r: 0.026, h: 0.19, neck: 0.03, cap: '#f4f4f2', glass: '#c9ced6' },
  cup: { cyl: true, r: 0.045, h: 0.1, top: '#f4f4f2', taper: 0.82 }, milkcan: { cyl: true, r: 0.05, h: 0.13, top: '#c9ced6' },
  carton: { box: [0.07, 0.2, 0.07], gable: 0.03 }, bag: { box: [0.16, 0.23, 0.06] }, bigbag: { box: [0.22, 0.32, 0.1] },
  cereal: { box: [0.19, 0.27, 0.07] }, pack: { box: [0.19, 0.06, 0.06] }, bar: { box: [0.16, 0.035, 0.05] }, brick: { box: [0.09, 0.15, 0.06] },
  pill: { box: [0.1, 0.05, 0.03] }, flat: { box: [0.1, 0.03, 0.06] }, soap: { box: [0.09, 0.035, 0.06] }, washbox: { box: [0.18, 0.26, 0.08] },
};

const D = (h, t, s, extra = {}) => ({ hunger: h, thirst: t, stomach: s, ...extra });
// [id, arte, nome no inventário, categoria, forma, tipo, ícone, [po, R$], extra]
const L = [
  ['koka-lata', 'koka', 'Koka-Lola (lata)', 'soda', 'can', 'drink', '🥤', [null, 6], { temp: 'cold' }],
  ['koka-2l', 'koka', 'Koka-Lola 2 L', 'soda', 'pet', 'drink', '🥤', [null, 11], { temp: 'cold' }],
  ['pepsei-lata', 'pepsei', 'Pepsei (lata)', 'soda', 'can', 'drink', '🥤', [null, 5], { temp: 'cold' }],
  ['fantasma-lata', 'fantasma', 'Fantasma Laranja (lata)', 'soda', 'can', 'drink', '🥤', [null, 5], { temp: 'cold' }],
  ['sprait-600', 'sprait', 'Spraite 600 ml', 'soda', 'pet600', 'drink', '🥤', [null, 7], { temp: 'cold' }],
  ['guarana-2l', 'guarana', 'Guaraná Pinguim 2 L', 'soda', 'pet', 'drink', '🥤', [null, 9], { temp: 'cold' }],
  ['guarana-lata', 'guarana', 'Guaraná Pinguim (lata)', 'soda', 'can', 'drink', '🥤', [null, 5], { temp: 'cold' }],
  ['tubaina', 'tubaina', 'Tubaína Bolinha 600 ml', 'soda', 'pet600', 'drink', '🥤', [null, 4], { temp: 'cold' }],
  ['redboi', 'redboi', 'Energético Red Boi', 'energy', 'tallcan', 'drink', '⚡', [null, 12], { temp: 'cold', nutri: D(0, 12, 10, { fatigue: 18 }) }],
  ['monstrao', 'monstrao', 'Energético Monstrão', 'energy', 'tallcan', 'drink', '⚡', [null, 11], { temp: 'cold', nutri: D(0, 12, 10, { fatigue: 18 }) }],
  ['agua-500', 'agua', 'Água Cristalzinha 500 ml', 'water', 'pet600', 'drink', '💧', [null, 3], {}],
  ['delvale', 'delvale', 'Suco Del Vale Tudo (caixinha)', 'juice', 'carton', 'drink', '🧃', [null, 8], {}],
  ['brahmosa-lata', 'brahmosa', 'Cerveja Brahmosa (lata)', 'beer', 'can', 'drink', '🍺', [0.04, 5], { alcohol: 0.25, temp: 'cold' }],
  ['skool-lata', 'skool', 'Cerveja Skool (lata)', 'beer', 'can', 'drink', '🍺', [0.04, 4], { alcohol: 0.25, temp: 'cold' }],
  ['heinekao', 'heinekao', 'Cerveja Heinekão (long neck)', 'beer', 'beerg', 'drink', '🍺', [0.05, 9], { alcohol: 0.25, temp: 'cold' }],
  ['coroa', 'coroa', 'Cerveja Coroa Extra', 'beer', 'beer', 'drink', '🍺', [0.05, 10], { alcohol: 0.25, temp: 'cold' }],
  ['itaipeba-lata', 'itaipeba', 'Cerveja Itaipeba (lata)', 'beer', 'can', 'drink', '🍺', [0.04, 3], { alcohol: 0.25, temp: 'cold' }],
  ['smirnova', 'smirnova', 'Vodca Smirnova', 'spirit', 'spirit', 'drink', '🍸', [null, 45], { alcohol: 0.6 }],
  ['johnny', 'johnny', 'Uísque Johnny Talker', 'spirit', 'spirit', 'drink', '🥃', [null, 150], { alcohol: 0.7 }],
  ['danubio', 'danubio', 'Uísque Jack Danúbio', 'spirit', 'spirit', 'drink', '🥃', [null, 160], { alcohol: 0.7 }],
  ['pinga52', 'pinga52', 'Cachaça Pinga 52', 'spirit', 'spirit', 'drink', '🍶', [0.03, 12], { alcohol: 0.6 }],
  ['jager', 'jager', 'Licor Jägermestre', 'spirit', 'spirit', 'drink', '🍾', [null, 130], { alcohol: 0.55 }],
  ['bacardao', 'bacardao', 'Rum Bacardão', 'spirit', 'spirit', 'drink', '🥃', [null, 60], { alcohol: 0.6 }],
  ['boiada', 'boiada', 'Vinho Sangue de Boiada', 'spirit', 'wine', 'drink', '🍷', [0.2, 25], { alcohol: 0.4 }],
  ['dorinhos', 'dorinhos', 'Salgadinho Dorinhos', 'snack', 'bag', 'food', '🍿', [null, 10], { nutri: D(10, -4, 8) }],
  ['rufulos', 'rufulos', 'Batata Rúfulos', 'snack', 'bag', 'food', '🥔', [null, 11], { nutri: D(10, -4, 8) }],
  ['chitos', 'chitos', 'Salgadinho Chitos', 'snack', 'bag', 'food', '🧀', [null, 7], { nutri: D(8, -4, 7) }],
  ['pringuels', 'pringuels', 'Batata Pringuels (tubo)', 'snack', 'tube', 'food', '🥔', [null, 16], { nutri: D(12, -4, 9) }],
  ['kitkot', 'kitkot', 'Chocolate Kit Kot', 'sweet', 'bar', 'food', '🍫', [null, 5], { nutri: D(6, -1, 4) }],
  ['orelo', 'orelo', 'Biscoito Orelo', 'sweet', 'pack', 'food', '🍪', [null, 4], { nutri: D(10, -2, 8) }],
  ['trakinhas', 'trakinhas', 'Biscoito Trakinhas', 'sweet', 'pack', 'food', '🍪', [null, 3], { nutri: D(10, -2, 8) }],
  ['nutelinha', 'nutelinha', 'Creme Nutelinha', 'sweet', 'jar', 'food', '🫙', [null, 22], { nutri: D(14, -2, 8) }],
  ['leitemoco', 'leitemoco', 'Leite condensado Leite Moço', 'sweet', 'can', 'food', '🥫', [null, 8], { nutri: D(12, -2, 8) }],
  ['nescacau', 'nescacau', 'Achocolatado Nescacau', 'pantry', 'milkcan', 'ingredient', '🥫', [null, 12], {}],
  ['sucrilhoes', 'sucrilhoes', 'Cereal Sucrilhões', 'pantry', 'cereal', 'food', '🥣', [null, 15], { nutri: D(14, -2, 10) }],
  ['miojinho', 'miojinho', 'Macarrão instantâneo Miojinho', 'pantry', 'flat', 'food', '🍜', [null, 3], { nutri: D(25, 0, 20) }],
  ['tiojoca', 'tiojoca', 'Arroz Tio Joca (5 kg)', 'pantry', 'bigbag', 'ingredient', '🍚', [null, 28], {}],
  ['kicalvo', 'kicalvo', 'Feijão Kicalvo (1 kg)', 'pantry', 'bag', 'ingredient', '🫘', [null, 9], {}],
  ['pilantra', 'pilantra', 'Café Pilantra (500 g)', 'pantry', 'brick', 'ingredient', '☕', [null, 18], {}],
  ['heinsz', 'heinsz', 'Ketchup Heinsz', 'pantry', 'bottle', 'ingredient', '🍅', [null, 12], {}],
  ['hellmao', 'hellmao', 'Maionese Hellmão', 'pantry', 'jar', 'ingredient', '🫙', [null, 12], {}],
  ['coqueirinho', 'coqueirinho', 'Sardinha Coqueirinho (lata)', 'pantry', 'flat', 'food', '🐟', [null, 7], { nutri: D(18, -3, 12) }],
  ['ninhao', 'ninhao', 'Leite em pó Ninhão', 'pantry', 'milkcan', 'ingredient', '🥛', [null, 25], {}],
  ['parmalada', 'parmalada', 'Leite Parmalada (1 L)', 'pantry', 'carton', 'drink', '🥛', [null, 6], {}],
  ['dorflexo', 'dorflexo', 'Dorflexo (comprimidos)', 'med', 'pill', 'potion', '💊', [null, 8], { effect: { type: 'heal', amount: '1d4', label: 'Alívio da dor', color: '#7fd0ff' } }],
  ['neosaudina', 'neosaudina', 'Neosaudina (comprimidos)', 'med', 'pill', 'potion', '💊', [null, 10], { effect: { type: 'heal', amount: '1d4', label: 'Alívio da dor de cabeça', color: '#7fd0ff' } }],
  ['tylenou', 'tylenou', 'Tylenou 750 mg', 'med', 'pill', 'potion', '💊', [null, 15], { effect: { type: 'heal', amount: '1d6', label: 'Analgésico', color: '#7fd0ff' } }],
  ['engove', 'engove', 'Engove (ressaca)', 'med', 'pill', 'potion', '💊', [null, 9], { effect: { type: 'sober', label: 'Cura a ressaca', color: '#ffb000' } }],
  ['benegripe', 'benegripe', 'Benegripe', 'med', 'pill', 'potion', '💊', [null, 14], { effect: { type: 'cure', label: 'Alivia a gripe', color: '#7fff9a' } }],
  ['vique', 'vique', 'Xarope Vique', 'med', 'bottle', 'potion', '🧴', [null, 22], { effect: { type: 'heal', amount: '1d4', label: 'Xarope para tosse', color: '#7fff9a' } }],
  ['enho', 'enho', 'Sal de Enho (envelope)', 'med', 'pill', 'potion', '🧂', [null, 4], { effect: { type: 'cure', label: 'Antiácido', color: '#bfefff' } }],
  ['colgato', 'colgato', 'Creme dental Colgato', 'hyg', 'pack', 'generic', '🪥', [null, 6], {}],
  ['pombo', 'pombo', 'Sabonete Pombo', 'hyg', 'soap', 'generic', '🧼', [null, 4], {}],
  ['rexonha', 'rexonha', 'Desodorante Rexonha', 'hyg', 'spray', 'generic', '🧴', [null, 14], {}],
  ['pumpers', 'pumpers', 'Fraldas Pumpers', 'hyg', 'bigbag', 'generic', '👶', [null, 60], {}],
  ['omo', 'omo', 'Sabão em pó Omô', 'clean', 'washbox', 'generic', '🧺', [null, 20], {}],
  ['ipe', 'ipe', 'Detergente Ipezinho', 'clean', 'bottle', 'generic', '🧽', [null, 3], {}],
  ['bombrilho', 'bombrilho', 'Lã de aço Bombrilho', 'clean', 'pill', 'generic', '🧽', [null, 4], {}],
  ['raide', 'raide', 'Inseticida Raide', 'clean', 'spray', 'generic', '🪳', [null, 18], {}],
  ['pokari', 'pokari', 'Pokari Suor (isotônico)', 'soda', 'can', 'drink', '🥤', [null, 7], { temp: 'cold' }],
  ['kirim', 'kirim', 'Cerveja Kirim Ichiban', 'beer', 'can', 'drink', '🍺', [null, 9], { alcohol: 0.25, temp: 'cold' }],
  ['poky', 'poky', 'Palitinhos Poky', 'sweet', 'pack', 'food', '🥢', [null, 8], { nutri: D(8, -1, 5) }],
  ['kapnudo', 'kapnudo', 'Kap Nudo (lámen de copo)', 'pantry', 'cup', 'food', '🍜', [null, 7], { nutri: D(25, 5, 20, { temp: 'hot' }) }],
  ['neokola', 'neokola', 'Neo-Kola sintética', 'soda', 'can', 'drink', '🥤', [null, 6], { temp: 'cold' }],
  ['synthup', 'synthup', 'Energético Synth-Up', 'energy', 'tallcan', 'drink', '⚡', [null, 14], { temp: 'cold', nutri: D(0, 10, 8, { fatigue: 24 }) }],
  ['racao-cao', 'racao', 'Ração Pata Feliz 1 kg', 'pet', 'bag', 'generic', '🦴', [null, 39], {}],
  ['racao-gato', 'racaog', 'Ração Gatu Feliz 1 kg', 'pet', 'bag', 'generic', '🐟', [null, 36], {}],
  ['areia-gato', 'areia', 'Areia Miau 4 kg', 'pet', 'washbox', 'generic', '🐈', [null, 22], {}],
  ['petisco-cao', 'racao', 'Petisco Osso Bom', 'pet', 'pack', 'generic', '🦴', [null, 9], {}],
  ['cel-smart', 'cel', 'Smartphone Telefonia Zero', 'elec', 'flat', 'generic', '📱', [null, 899], {}],
  ['caixa-som', 'somzao', 'Caixa de Som Somzão BT', 'elec', 'washbox', 'generic', '🔊', [null, 149], {}],
  ['carregador', 'carreg', 'Carregador USB-C Carregabem', 'elec', 'pill', 'generic', '🔌', [null, 39], {}],
  ['boneco-heroi', 'boneco', 'Boneco Herói Tupiniquim', 'toy', 'cereal', 'generic', '🦸', [null, 59], {}],
  ['caderno-10', 'caderno', 'Caderno Dez Matérias', 'toy', 'flat', 'generic', '📓', [null, 14], {}],
  ['toalha-banho', 'toalha', 'Toalhão Nem Tanto', 'bed', 'bag', 'generic', '🛁', [null, 39], {}],
  ['lencol-casal', 'lencol', 'Lençol Casal Bordado', 'bed', 'bag', 'generic', '🛏️', [null, 69], {}],
  ['pilha-aa', 'pilha', 'Pilhão AA (cartela 2)', 'util', 'pill', 'battery', '🔋', [null, 12], {}],
  ['pizza-cong', 'pizzacong', 'Pizza Congelada Muçarela', 'frozen', 'bag', 'food', '🍕', [null, 18], { nutri: D(9, -2, 7), temp: 'cold' }],
  ['sorvete-pote', 'sorvpote', 'Sorvete Creme 1 L', 'frozen', 'jar', 'food', '🍨', [null, 24], { nutri: D(6, -1, 4), temp: 'cold' }],
  ['banana-prata', 'banana', 'Banana Prata (1 kg)', 'produce', 'bag', 'food', '🍌', [null, 7], { nutri: D(5, -1, 3) }],
  ['pao-forma', 'paofor', 'Pão de Forma Integral', 'bread', 'cereal', 'food', '🍞', [null, 9], { nutri: D(8, -3, 5) }],
  ['pao-frances', 'paofranc', 'Pão Francês Crocante', 'bread', 'bag', 'food', '🥖', [null, 2], { nutri: D(6, -2, 4) }],
];

const WEIGHT = { can: 0.37, tallcan: 0.5, pet: 2.1, pet600: 0.62, beer: 0.55, beerg: 0.55, spirit: 1.3, wine: 1.2, tube: 0.2, jar: 0.4, bottle: 0.4, spray: 0.2, cup: 0.1, milkcan: 0.45, carton: 1.05, bag: 0.15, bigbag: 5, cereal: 0.4, pack: 0.15, bar: 0.05, brick: 0.5, pill: 0.03, flat: 0.12, soap: 0.09, washbox: 1 };

export const PRODUCTS = {};
for (const [id, art, full, cat, shape, kind, icon, price, x] of L) PRODUCTS[id] = { id, art, full, cat, shape, kind, icon, price, w: WEIGHT[shape] ?? 0.3, ...x };
export const PRODUCT_LIST = Object.values(PRODUCTS);
export const byCat = cat => PRODUCT_LIST.filter(p => p.cat === cat);
/** Grupos de prateleira (o que costuma ficar junto). */
export const SHELF_GROUPS = {
  drinks: ['soda', 'energy', 'water', 'juice'], beer: ['beer'], spirits: ['spirit'], snacks: ['snack', 'sweet'], pantry: ['pantry'],
  meds: ['med'], hygiene: ['hyg', 'clean'], japan: ['jp'], cyber: ['cy'],
  // V7 (W1e, 27/28): seções novas do supermercado grande (pegáveis em gôndola)
  pet: ['pet'], elec: ['elec'], toy: ['toy'], bed: ['bed'], util: ['util'], frozen: ['frozen'], produce: ['produce'], bread: ['bread'],
};
const JP = ['pokari', 'kirim', 'poky', 'kapnudo', 'agua-500', 'monstrao', 'miojinho'];
const CY = ['neokola', 'synthup', 'redboi', 'kapnudo', 'monstrao', 'koka-lata'];
/** Lista de produtos para um grupo de prateleira. */
export function groupProducts(group) {
  if (group === 'japan') return JP.map(id => PRODUCTS[id]);
  if (group === 'cyber') return CY.map(id => PRODUCTS[id]);
  if (group === 'coffee') return ['pilantra', 'nescacau', 'kitkot', 'orelo', 'sucrilhoes', 'nutelinha', 'leitemoco'].map(id => PRODUCTS[id]);
  const cats = SHELF_GROUPS[group] || [group];
  return PRODUCT_LIST.filter(p => cats.includes(p.cat) && !['pokari', 'kirim', 'poky', 'kapnudo', 'neokola', 'synthup'].includes(p.id));
}

/** Item de inventário (contrato §3.1) do produto: comida/bebida/remédio com valor (data.preset) e nutrição. */
export function productItem(id, qty = 1, rid = null) {
  const p = PRODUCTS[id];
  if (!p) return null;
  const data = { preset: 'pp-' + p.id, brand: p.art, tags: [p.cat] };
  if (p.alcohol) data.alcohol = p.alcohol;
  if (p.effect) data.effect = { ...p.effect };
  if (p.nutri || p.temp) data.nutri = { ...(p.nutri || {}), ...(p.temp ? { temp: p.temp } : {}) };
  if (p.temp === 'cold') data.tags.push('gelado');
  return { ...(rid ? { id: rid } : {}), kind: p.kind, name: p.full, icon: p.icon, qty, weight: p.w, data };
}

/** Preços de referência no pacote G (items/values.js → setPriceRef), no cliente e no servidor. */
export function registerProductPrices(setPriceRef) {
  for (const p of PRODUCT_LIST) setPriceRef('pp-' + p.id, p.price[0], p.price[1]);
}

/** Entrada da biblioteca do mestre/loot (formato de build/loot.js: { kind, name, icon, w, data, qty:[a,b] }). */
const lootEntry = (id, q = [1, 2]) => { const it = productItem(id); return { kind: it.kind, name: it.name, icon: it.icon, w: it.weight, data: it.data, qty: q }; };
/** Põe os produtos nos móveis dos mapas gerados (geladeira, armário, remédios, freezer…). Idempotente. */
export function extendLoot(T) {
  if (!T || T.__parodias) return;
  Object.defineProperty(T, '__parodias', { value: true });
  const push = (furn, theme, ids) => { const t = (T[furn] ||= {}); const list = (t[theme] ||= []); for (const x of ids) list.push(Array.isArray(x) ? lootEntry(...x) : lootEntry(x)); };
  push('fridge', 'modern', [['koka-lata', [1, 4]], ['guarana-2l', [1, 1]], ['brahmosa-lata', [2, 6]], ['heinekao', [1, 4]], ['delvale', [1, 2]], ['parmalada', [1, 2]], ['skool-lata', [2, 6]], ['monstrao', [1, 2]]]);
  push('fridge', 'modern', [['pepsei-lata', [1, 4]], ['fantasma-lata', [1, 3]], ['sprait-600', [1, 2]], ['tubaina', [1, 2]], ['itaipeba-lata', [2, 6]], ['coroa', [1, 4]], ['guarana-lata', [1, 4]], ['koka-2l', [1, 1]]]);
  push('fridge', 'japan', [['pokari', [1, 3]], ['kirim', [2, 4]]]);
  push('fridge', 'cyber', [['neokola', [1, 4]], ['synthup', [1, 3]]]);
  push('cabinet', 'modern', [['dorinhos', [1, 2]], ['orelo', [1, 2]], ['miojinho', [2, 5]], ['tiojoca', [1, 1]], ['kicalvo', [1, 2]], ['pilantra', [1, 1]], ['heinsz', [1, 1]], ['hellmao', [1, 1]], ['coqueirinho', [1, 3]], ['nescacau', [1, 1]], ['sucrilhoes', [1, 1]], ['nutelinha', [1, 1]], ['leitemoco', [1, 2]], ['pinga52', [1, 1]]]);
  push('cabinet', 'japan', [['kapnudo', [2, 4]], ['poky', [1, 3]]]);
  push('cabinet', 'cyber', [['kapnudo', [2, 5]], ['neokola', [1, 2]]]);
  push('cabinet', 'modern', [['rufulos', [1, 2]], ['chitos', [1, 2]], ['pringuels', [1, 1]], ['trakinhas', [1, 2]], 'smirnova', 'johnny', 'danubio', 'jager', 'bacardao', 'boiada', 'ipe', 'bombrilho', 'omo', 'raide', 'pumpers']);
  push('drawer', 'modern', ['colgato', 'pombo']);
  push('medical', 'modern', ['dorflexo', 'neosaudina', 'tylenou', 'engove', 'benegripe', 'vique', 'enho']);
  push('drawer', 'modern', ['dorflexo', 'tylenou', 'engove', ['kitkot', [1, 3]]]);
  push('locker', 'modern', [['redboi', [1, 2]], ['agua-500', [1, 2]], ['kitkot', [1, 2]], 'rexonha']);
  push('microwave', 'any', ['miojinho']);
  push('bin', 'any', [['koka-lata', [1, 2]]]);
}

// ------------------------------------------------------------------ sorveteria e cafeteria (pacote P, 110/111)
/** Sabores: [id, nome, cor da bola, cor das pintas] */
export const FLAVORS = [
  ['morango', 'morango', '#f48fb1', '#c2185b'], ['chocolate', 'chocolate', '#6d4026', '#3e2215'], ['baunilha', 'baunilha', '#f6e7b8', '#d8c48a'],
  ['pistache', 'pistache', '#a5d6a7', '#5a8a3a'], ['limao', 'limão', '#e6f59a', '#b5cc3a'], ['flocos', 'flocos', '#f4efe6', '#3e2215'],
  ['menta', 'menta com chocolate', '#9ff0d0', '#3e2215'], ['acai', 'açaí', '#5b2a6e', '#3a1048'], ['doce-de-leite', 'doce de leite', '#d9a066', '#a8682a'],
  ['coco', 'coco', '#fbfaf5', '#e8e2d2'], ['manga', 'manga', '#ffc04d', '#f08a00'], ['uva', 'uva', '#9c6ade', '#6a3aa8'],
];
/** Cor de um sorvete pelo nome do item/prato ("Casquinha de morango" → morango). */
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const FLAVOR_ORDER = FLAVORS.slice().sort((a, b) => b[1].length - a[1].length); // "menta com chocolate" antes de "chocolate"
export function flavorOf(text) {
  const t = fold(text);
  for (const f of FLAVOR_ORDER) if (t.includes(fold(f[1]))) return f;
  return FLAVORS[2];
}
const it = (id, name, icon, price, cat, extra = {}) => ({ id, name, icon, price, cat, ...extra });
const COLD = { temp: 'cold' }, HOT = { temp: 'hot' };
/** Cardápio da sorveteria (os pedidos aparecem no balcão: casquinha, copinho, taça…). */
export function iceCreamMenu() {
  const out = [];
  for (const [fid, fname] of FLAVORS.slice(0, 9)) out.push(it('cone-' + fid, `Casquinha de ${fname}`, '🍦', 9, 'Casquinhas', { spawn: 'food-icecream-cone', portions: 3, nutri: COLD, tags: ['sorvete', 'gelado'] }));
  for (const [fid, fname] of FLAVORS.slice(0, 6)) out.push(it('cup-' + fid, `Copinho de sorvete de ${fname}`, '🍨', 11, 'Copinhos', { spawn: 'food-icecream-cup', portions: 4, nutri: COLD, tags: ['sorvete', 'gelado'] }));
  out.push(it('sundae', 'Sundae de chocolate com calda', '🍨', 18, 'Taças', { spawn: 'food-sundae', portions: 5, nutri: COLD, tags: ['sorvete', 'gelado'] }));
  out.push(it('banana-split', 'Banana split', '🍌', 24, 'Taças', { spawn: 'food-sundae', portions: 6, nutri: COLD, tags: ['sorvete', 'gelado'] }));
  out.push(it('milkshake-morango', 'Milkshake de morango', '🥤', 16, 'Milkshakes', { spawn: 'food-milkshake', portions: 3, drink: true, nutri: { ...COLD, hunger: 8, thirst: 10, stomach: 14 }, tags: ['sorvete', 'gelado'] }));
  out.push(it('milkshake-chocolate', 'Milkshake de chocolate', '🥤', 16, 'Milkshakes', { spawn: 'food-milkshake', portions: 3, drink: true, nutri: { ...COLD, hunger: 8, thirst: 10, stomach: 14 }, tags: ['sorvete', 'gelado'] }));
  out.push(it('acai', 'Açaí na tigela com granola', '🫐', 20, 'Taças', { spawn: 'food-acai-bowl', portions: 5, nutri: { ...COLD, hunger: 14, stomach: 14 }, tags: ['sorvete', 'gelado'] }));
  out.push(it('picole-limao', 'Picolé de limão', '🍡', 5, 'Picolés', { spawn: 'food-popsicle', portions: 2, nutri: COLD, tags: ['sorvete', 'gelado'] }));
  out.push(it('picole-chocolate', 'Picolé de chocolate', '🍡', 6, 'Picolés', { spawn: 'food-popsicle', portions: 2, nutri: COLD, tags: ['sorvete', 'gelado'] }));
  out.push(it('agua-sorv', 'Água Cristalzinha', '💧', 4, 'Bebidas', { spawn: 'food-water', portions: 2, drink: true }));
  return out;
}
/** Cardápio da cafeteria (bebidas quentes e geladas, doces e salgados). */
export function cafeMenu() {
  return [
    it('espresso', 'Café espresso', '☕', 6, 'Cafés', { spawn: 'food-coffee-espresso', portions: 1, drink: true, nutri: { ...HOT, fatigue: 14 } }),
    it('coado', 'Café coado', '☕', 5, 'Cafés', { spawn: 'food-coffee', portions: 2, drink: true, nutri: { ...HOT, fatigue: 12 } }),
    it('cappuccino', 'Cappuccino', '☕', 11, 'Cafés', { spawn: 'food-coffee-cappuccino', portions: 2, drink: true, nutri: { ...HOT, fatigue: 10, hunger: 4 } }),
    it('latte', 'Café latte', '🥛', 12, 'Cafés', { spawn: 'food-coffee-latte', portions: 3, drink: true, nutri: { ...HOT, fatigue: 9, hunger: 5 } }),
    it('mocha', 'Mocha com chantili', '☕', 14, 'Cafés', { spawn: 'food-coffee-cappuccino', portions: 2, drink: true, nutri: { ...HOT, fatigue: 9, hunger: 7 } }),
    it('chocolate-quente', 'Chocolate quente', '🍫', 12, 'Quentes', { spawn: 'food-coffee-cocoa', portions: 2, drink: true, nutri: { ...HOT, hunger: 8 } }),
    it('cha', 'Chá de camomila', '🍵', 7, 'Quentes', { spawn: 'food-tea', portions: 2, drink: true, nutri: HOT }),
    it('gelado', 'Café gelado (frappé)', '🧋', 15, 'Gelados', { spawn: 'food-coffee-iced', portions: 3, drink: true, nutri: { ...COLD, fatigue: 9, hunger: 5 }, tags: ['gelado'] }),
    it('croissant', 'Croissant de presunto e queijo', '🥐', 12, 'Salgados', { spawn: 'food-croissant', portions: 3 }),
    it('pao-de-queijo', 'Pão de queijo (porção)', '🧀', 9, 'Salgados', { spawn: 'food-croissant', portions: 4 }),
    it('bolo', 'Fatia de bolo de cenoura', '🍰', 10, 'Doces', { spawn: 'food-cake', portions: 2 }),
    it('cookie', 'Cookie de chocolate', '🍪', 7, 'Doces', { spawn: 'food-croissant', portions: 2 }),
  ];
}
/** Bar da boate (cerveja, drinques, shots). */
export function clubBarMenu(cyber = false) {
  return [
    it('cerveja', cyber ? 'Cerveja de soja' : 'Cerveja Brahmosa (long neck)', '🍺', 14, 'Cervejas', { spawn: 'food-beer', portions: 3, drink: true, alcohol: true }),
    it('caipirinha', 'Caipirinha', '🍹', 22, 'Drinques', { spawn: 'food-cocktail', portions: 3, drink: true, alcohol: true }),
    it('gin', 'Gin-tônica neon', '🍸', 28, 'Drinques', { spawn: 'food-cocktail', portions: 3, drink: true, alcohol: true }),
    it('shot', 'Dose de Jägermestre', '🥃', 18, 'Doses', { spawn: 'food-cocktail', portions: 1, drink: true, alcohol: true }),
    it('energetico', cyber ? 'Synth-Up' : 'Energético Red Boi', '⚡', 16, 'Sem álcool', { spawn: 'food-cocktail', portions: 2, drink: true, nutri: { temp: 'cold', fatigue: 18 } }),
    it('agua', 'Água Cristalzinha', '💧', 8, 'Sem álcool', { spawn: 'food-water', portions: 2, drink: true }),
  ];
}
/** Recepção do onsen (toalha, leite com café gelado — o clássico pós-banho —, chá). */
export function onsenMenu() {
  return [
    it('toalha', 'Toalha de banho', '🧖', 5, 'Banho'),
    it('yukata', 'Yukata emprestado', '👘', 8, 'Banho'),
    it('leite-cafe', 'Leite com café gelado (garrafinha)', '🥛', 4, 'Bebidas', { spawn: 'food-coffee-iced', portions: 2, drink: true, nutri: { temp: 'cold', thirst: 16, hunger: 4 } }),
    it('cha-verde', 'Chá verde quente', '🍵', 3, 'Bebidas', { spawn: 'food-tea', portions: 2, drink: true, nutri: HOT }),
    it('pokari-o', 'Pokari Suor', '🥤', 3, 'Bebidas', { spawn: 'food-water', portions: 2, drink: true, nutri: { temp: 'cold' } }),
  ];
}
/** Produtos que a loja de mercado/farmácia passa a vender (vão para o inventário com tipo/nutrição/valor). */
export function shopProducts(ids, mark = 1.0) {
  return ids.map(id => { const p = PRODUCTS[id]; const item = productItem(id); return it('pp-' + id, p.full, p.icon, Math.max(1, Math.round(p.price[1] * mark)), { soda: 'Bebidas', energy: 'Bebidas', water: 'Bebidas', juice: 'Bebidas', beer: 'Bebidas alcoólicas', spirit: 'Bebidas alcoólicas', snack: 'Salgadinhos', sweet: 'Doces', pantry: 'Mercearia', med: 'Remédios', hyg: 'Higiene', clean: 'Limpeza', pet: 'Pet shop', elec: 'Eletrônicos', toy: 'Brinquedos e papelaria', bed: 'Cama, mesa e banho', util: 'Utilidades', frozen: 'Congelados', produce: 'Hortifrúti', bread: 'Padaria' }[p.cat] || 'Produtos', { item }); });
}

// ---------------------------------------------------------------- V7 (27): tirar produtos das prateleiras
// Mesma escolha de produtos que o desenho dos móveis (places/assets.js: hash do id + SETS da gôndola), em dados puros
// para o cliente E o servidor conferirem o que existe em cada prateleira.
const shelfHash = s => { let h = 2166136261; for (const ch of String(s || '')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const GONDOLA_SETS = [['drinks', 'drinks', 'snacks', 'pantry'], ['pantry', 'pantry', 'snacks', 'drinks'], ['beer', 'spirits', 'drinks', 'snacks'], ['hygiene', 'hygiene', 'meds', 'pantry'], ['snacks', 'snacks', 'pantry', 'drinks'], ['drinks', 'beer', 'hygiene', 'snacks']];
/** Primitivas de móvel com produtos de verdade (dá para pegar). */
export const SHELF_PRIMS = new Set(['pack:grocery-shelf', 'pack:product-shelf', 'pack:bottle-wall', 'pack:display-fridge']);
/** Ids dos produtos que aparecem num móvel (vazio = não é prateleira de produtos). */
export function shelfProductIds(e) {
  const prim = e?.primitive, p = e?.params || {};
  if (!SHELF_PRIMS.has(prim)) return [];
  let list = [];
  if (prim === 'pack:grocery-shelf') {
    if (p.group) list = groupProducts(p.group);
    else {
      const v = +p.v >= 0 ? (+p.v | 0) % 6 : shelfHash(e.id || 'x') % 6;
      const groups = new Set([...GONDOLA_SETS[v % 6], ...GONDOLA_SETS[(v + 3) % 6]]);
      for (const g of groups) list.push(...groupProducts(g));
    }
  } else if (prim === 'pack:product-shelf') list = groupProducts(p.group || 'pantry');
  else if (prim === 'pack:bottle-wall') list = groupProducts('spirits');
  else list = [...groupProducts('drinks'), ...groupProducts('beer'), PRODUCTS['agua-500'], PRODUCTS['delvale'], PRODUCTS['parmalada']];
  return [...new Set(list.filter(Boolean).map(x => x.id))];
}
/** Quantas unidades de cada produto um móvel tem (o mestre repõe). */
export const SHELF_STOCK = 12;
/** Item do produto tirado da prateleira (com o formato 3D para segurar na mão). unpaid = id da prateleira. */
export function shelfItem(id, qty, unpaid = null) {
  const it = productItem(id, qty);
  if (!it) return null;
  it.data.prop = { primitive: 'pack:product', params: { id } };
  if (unpaid) it.data.unpaid = String(unpaid);
  return it;
}

// ------------------------------------------------------------------ V7 (W1d): padaria, pizzaria e lanchonete
// Cardápios próprios (paródias; nenhuma marca real). Preço em R$; `spawn` = comida do mod food.js (ids de FOODS).
export function bakeryMenu() {
  return [
    it('pao-cabecao', 'Pão Cabeção Sem Glúten (promessa)', '🥖', 2, 'Pães', { spawn: 'food-bread', portions: 2 }),
    it('pao-leite', 'Pãozinho de Leite Dramático', '🥐', 1, 'Pães', { spawn: 'food-croissant', portions: 2 }),
    it('bolo-fuba', 'Bolo de Fubá com Goiabada', '🍰', 10, 'Bolos', { spawn: 'food-cake', portions: 3 }),
    it('torta-liq', 'Torta de Liquidificador', '🥧', 14, 'Bolos', { spawn: 'food-cake', portions: 3 }),
    it('sonho', 'Sonho de Creme Sem Pressa', '🍩', 6, 'Doces', { spawn: 'food-croissant', portions: 2 }),
    it('coxinha', 'Coxinha de Padaria (sem coragem)', '🍗', 7, 'Salgados', { spawn: 'food-croissant', portions: 2 }),
    it('cafe-vovo', 'Café com Leite da Vovó', '☕', 6, 'Bebidas', { spawn: 'food-coffee-latte', portions: 2, drink: true, nutri: { ...HOT, fatigue: 8 } }),
  ];
}
export function pizzaMenu() {
  return [
    it('pizza-marg', 'Pizza Marguerita Sem Frescura', '🍕', 42, 'Pizzas', { spawn: 'food-pizza', portions: 3 }),
    it('pizza-calab', 'Pizza Calabresa do Seu Joca', '🍕', 46, 'Pizzas', { spawn: 'food-pizza', portions: 3 }),
    it('pizza-4q', 'Pizza Quatro Quejos', '🍕', 49, 'Pizzas', { spawn: 'food-pizza', portions: 3 }),
    it('calzone', 'Calzone de Presunto Dramático', '🥟', 38, 'Pizzas', { spawn: 'food-bread', portions: 2 }),
    it('vinho-casa', 'Vinho da Casa (taça)', '🍷', 18, 'Bebidas', { spawn: 'food-wine', portions: 1, drink: true, nutri: COLD }),
    it('chopp', 'Chopp Gelado de Lata', '🍺', 9, 'Bebidas', { spawn: 'food-beer', portions: 1, drink: true, nutri: COLD }),
  ];
}
export function fastfoodMenu() {
  return [
    it('x-tudo', 'X-Tudo Hiper Mega', '🍔', 29, 'Lanches', { spawn: 'food-burger', portions: 2 }),
    it('combo-batatudo', 'Combo Batatudo Família Feliz', '🍟', 34, 'Combos', { spawn: 'food-steak', portions: 3 }),
    it('nuggets', 'Nuggets dos Caçadores de Galinha', '🍗', 22, 'Lanches', { spawn: 'food-steak', portions: 2 }),
    it('milk-doce', 'Milkshake de Doce de Leite', '🥤', 15, 'Bebidas', { spawn: 'food-milkshake', portions: 2, drink: true, nutri: COLD }),
    it('refresco', 'Refresco de Limão Sem Limão', '🧃', 9, 'Bebidas', { spawn: 'food-coffee-iced', portions: 2, drink: true, nutri: COLD }),
  ];
}
