// Itens prontos (pacote I) — o mestre escolhe na janela do inventário ("➕ Item pronto"). Dados puros:
// importado pelo cliente e pelo servidor (receitas, valores padrão).

/** Efeitos de poção/comida: { type, amount?, duration? (s), every? (s), label, icon, color, condition?, changes? } */
export const EFFECT_TYPES = [
  ['heal', '💚 Cura imediata'], ['damage', '💥 Dano imediato'], ['regen', '♻️ Regeneração (cura por tempo)'],
  ['poison', '☠️ Veneno (dano por tempo)'], ['buff', '⬆️ Bônus (buff)'], ['debuff', '⬇️ Penalidade (debuff)'],
  ['cure', '🩹 Cura venenos e penalidades'], ['vision', '👁️ Visão no escuro'], ['sober', '🧊 Cura a embriaguez'], ['drunk', '🍺 Embriaga'],
];

const P = [];
const add = (cat, id, item) => P.push({ id, cat, item: { qty: 1, ...item } });

// ---------------------------------------------------------------- equipamentos
add('Equipamento', 'flashlight', { kind: 'flashlight', name: 'Lanterna', icon: '🔦', weight: 0.4, data: { battery: 1, durability: 10, color: '#fff2d6', range: 14, life: 60 } });
add('Equipamento', 'flashlight-tactical', { kind: 'flashlight', name: 'Lanterna tática', icon: '🔦', weight: 0.3, desc: 'Facho forte e estreito; encaixa na arma.', data: { battery: 1, durability: 10, color: '#f4f8ff', range: 22, angle: 0.32, life: 45 } });
add('Equipamento', 'flashlight-old', { kind: 'flashlight', name: 'Lanterna velha', icon: '🔦', weight: 0.6, desc: 'Já viu dias melhores.', data: { battery: 0.35, durability: 3, color: '#ffd9a0', range: 10, life: 40 } });
add('Equipamento', 'headlamp', { kind: 'flashlight', name: 'Lanterna de cabeça', icon: '⛑️', weight: 0.2, data: { battery: 1, durability: 9, color: '#fffbe8', range: 11, life: 90, mount: 'head' } });
add('Equipamento', 'battery', { kind: 'battery', name: 'Pilha', icon: '🔋', weight: 0.05, data: { charge: 1 } });
add('Equipamento', 'battery-weak', { kind: 'battery', name: 'Pilha fraca', icon: '🪫', weight: 0.05, data: { charge: 0.25 } });
add('Equipamento', 'nvg', { kind: 'nvg', name: 'Óculos de visão noturna', icon: '🥽', weight: 0.9, data: { battery: 1, life: 90 } });
add('Equipamento', 'radio', { kind: 'radio', name: 'Rádio comunicador', icon: '📻', weight: 0.4, data: { channel: 1 } });
add('Equipamento', 'phone', { kind: 'phone', name: 'Celular', icon: '📱', weight: 0.2 });
add('Equipamento', 'key', { kind: 'key', name: 'Chave', icon: '🔑', data: {} });
add('Equipamento', 'fuse', { kind: 'fuse', name: 'Cilindro de disjuntor', icon: '🧯', weight: 0.3 });
add('Equipamento', 'rope', { kind: 'generic', name: 'Corda (15 m)', icon: '🪢', weight: 1.5 });
// V5 (S): equipamento de mergulho (water/breath.js: data.dive) — cilindro não perde fôlego, snorkel perto da superfície
add('Equipamento', 'dive-mask', { kind: 'generic', name: 'Máscara de mergulho', icon: '🥽', weight: 0.3, desc: 'Enxerga melhor debaixo d’água; o fôlego dura um pouco mais.', data: { dive: 'mask' } });
add('Equipamento', 'snorkel', { kind: 'generic', name: 'Snorkel', icon: '🤿', weight: 0.2, desc: 'Respira com a cabeça logo abaixo da superfície (até ~45 cm).', data: { dive: 'snorkel' } });
add('Equipamento', 'dive-tank', { kind: 'generic', name: 'Cilindro de mergulho', icon: '🫧', weight: 14, desc: 'Ar comprimido: não perde fôlego debaixo d’água.', data: { dive: 'tank' } });
add('Equipamento', 'medkit', { kind: 'potion', name: 'Kit de primeiros socorros', icon: '🩹', weight: 1, data: { effect: { type: 'heal', amount: '2d6+2', label: 'Curativo', color: '#ff6b6b' } } });

// ---------------------------------------------------------------- munição (pacote E consome)
for (const [cal, rounds, w] of [['9mm', 50, 0.6], ['.45', 50, 0.8], ['5.56', 30, 0.5], ['7.62', 20, 0.6], ['12ga', 25, 1.1], ['.38', 50, 0.6], ['.22', 100, 0.4]]) {
  add('Munição', 'ammo-' + cal, { kind: 'ammo', name: `Caixa de munição ${cal}`, icon: '🧷', weight: w, data: { caliber: cal, rounds } });
}
add('Munição', 'arrows', { kind: 'ammo', name: 'Aljava de flechas', icon: '🏹', weight: 1, data: { caliber: 'flecha', rounds: 20 } });
add('Munição', 'bolts', { kind: 'ammo', name: 'Virotes de besta', icon: '🎯', weight: 1, data: { caliber: 'virote', rounds: 20 } });
for (const [cal, cap] of [['9mm', 15], ['.45', 7], ['5.56', 30], ['7.62', 30]]) {
  add('Munição', 'mag-' + cal, { kind: 'magazine', name: `Pente ${cal} (${cap})`, icon: '🗃️', weight: 0.25, data: { caliber: cal, rounds: cap, capacity: cap } });
}
add('Munição', 'grenade', { kind: 'grenade', name: 'Granada', icon: '💣', weight: 0.4, data: { type: 'frag' } });
add('Munição', 'molotov', { kind: 'grenade', name: 'Coquetel molotov', icon: '🍾', weight: 0.7, data: { type: 'fire' } });

// ---------------------------------------------------------------- bebidas (teor alcoólico = data.alcohol 0..1, volume em ml)
const drink = (id, name, icon, alcohol, volume, extra = {}) => add('Bebidas', id, { kind: 'drink', name, icon, weight: Math.round(volume / 100) / 10 + 0.2, data: { alcohol, volume, ...extra } });
drink('water', 'Cantil de água', '💧', 0, 500, { heal: 1 });
drink('juice', 'Suco', '🧃', 0, 300);
drink('coffee', 'Café', '☕', 0, 150, { effect: { type: 'buff', duration: 300, label: 'Desperto', icon: '☕', color: '#a0703c' } });
drink('beer', 'Cerveja', '🍺', 0.05, 350);
drink('wine', 'Vinho', '🍷', 0.12, 150);
drink('mead', 'Hidromel', '🍯', 0.1, 250);
drink('cachaca', 'Dose de cachaça', '🥃', 0.4, 50);
drink('vodka', 'Dose de vodka', '🥃', 0.4, 50);
drink('whisky', 'Dose de uísque', '🥃', 0.43, 50);
drink('absinthe', 'Dose de absinto', '🧉', 0.7, 40);
drink('moonshine', 'Aguardente caseira', '🫙', 0.6, 60);

// ---------------------------------------------------------------- poções
const pot = (id, name, icon, effect, extra = {}) => add('Poções', id, { kind: 'potion', name, icon, weight: 0.3, data: { effect, ...extra } });
pot('heal', 'Poção de cura', '🧪', { type: 'heal', amount: '2d4+2', label: 'Cura', color: '#ff4d6d' });
pot('heal-greater', 'Poção de cura maior', '⚗️', { type: 'heal', amount: '4d4+4', label: 'Cura maior', color: '#ff1f4b' });
pot('regen', 'Poção de regeneração', '💗', { type: 'regen', amount: '1d4', every: 6, duration: 60, label: 'Regenerando', icon: '💗', color: '#ff8fab' });
pot('strength', 'Poção de força', '💪', { type: 'buff', duration: 180, label: 'Força de touro', icon: '💪', color: '#ff9f1c', changes: { 'atributos.for': 2 } });
pot('speed', 'Poção de velocidade', '⚡', { type: 'buff', duration: 120, label: 'Acelerado', icon: '⚡', color: '#ffe66d' });
pot('stoneskin', 'Poção de pele de pedra', '🪨', { type: 'buff', duration: 180, label: 'Pele de pedra', icon: '🪨', color: '#9a8c98', changes: { defesa: 3 } });
pot('nightsight', 'Poção de olhos de gato', '🐈‍⬛', { type: 'vision', duration: 300, range: 18, label: 'Olhos de gato', icon: '🐈‍⬛', color: '#7bdff2' });
pot('weakness', 'Poção de fraqueza', '🥀', { type: 'debuff', duration: 120, label: 'Enfraquecido', icon: '🥀', color: '#6d597a', condition: 'fraco', changes: { 'atributos.for': -2 } });
pot('poison', 'Frasco de veneno', '☠️', { type: 'poison', amount: '1d4', every: 6, duration: 30, label: 'Envenenado', icon: '☠️', color: '#7bd389', condition: 'envenenado' });
pot('antidote', 'Antídoto', '🩹', { type: 'cure', label: 'Antídoto', color: '#b8f2e6' });
pot('sober', 'Elixir da sobriedade', '🧊', { type: 'sober', label: 'Sóbrio', color: '#a0e7e5' });

// ---------------------------------------------------------------- comida e ingredientes (receitas)
const ing = (id, name, icon, tags, extra = {}) => add('Ingredientes', id, { kind: 'ingredient', name, icon, weight: 0.2, data: { tags, quality: 3, ...extra } });
ing('chicken', 'Frango cru', '🍗', ['carne', 'ave']);
ing('meat', 'Carne crua', '🥩', ['carne']);
ing('fish', 'Peixe cru', '🐟', ['peixe']);
ing('frog', 'Sapo', '🐸', ['nojento', 'animal']);
ing('egg', 'Ovo', '🥚', ['ovo'], { edible: false });
ing('mushroom', 'Cogumelo', '🍄', ['cogumelo', 'vegetal']);
ing('carrot', 'Cenoura', '🥕', ['vegetal'], { edible: true });
ing('potato', 'Batata', '🥔', ['vegetal']);
ing('onion', 'Cebola', '🧅', ['vegetal']);
ing('pepper', 'Pimenta', '🌶️', ['vegetal', 'tempero'], { edible: true });
ing('herb', 'Erva medicinal', '🌿', ['erva']);
ing('flour', 'Farinha', '🌾', ['grao']);
ing('honey', 'Mel', '🍯', ['doce'], { edible: true });
ing('milk', 'Leite', '🥛', ['laticinio'], { edible: true });
ing('cheese', 'Queijo', '🧀', ['laticinio'], { edible: true });
ing('salt', 'Sal', '🧂', ['tempero']);
ing('crystal', 'Cristal arcano', '💎', ['magico', 'nao_comestivel']);
const fruit = (id, name, icon) => add('Frutas e sementes', id, { kind: 'fruit', name, icon, weight: 0.15, data: { tags: ['fruta'], quality: 3, heal: 1 } });
fruit('apple', 'Maçã', '🍎'); fruit('banana', 'Banana', '🍌'); fruit('orange', 'Laranja', '🍊'); fruit('grape', 'Uva', '🍇'); fruit('strawberry', 'Morango', '🍓'); fruit('pear', 'Pêra', '🍐');
const seed = (id, name, plant) => add('Frutas e sementes', id, { kind: 'seed', name, icon: '🌱', weight: 0.01, data: { plant } });
seed('seed-apple', 'Sementes de maçã', 'apple'); seed('seed-orange', 'Sementes de laranja', 'orange'); seed('seed-flower', 'Sementes de flores', 'flowers'); seed('seed-corn', 'Grãos de milho', 'corn');
const food = (id, name, icon, heal, extra = {}) => add('Comida', id, { kind: 'food', name, icon, weight: 0.3, data: { heal, ...extra } });
food('bread', 'Pão', '🍞', '1d4'); food('ration', 'Ração de viagem', '🥫', '1d6'); food('cheese-wheel', 'Queijo curado', '🧀', '1d4');
food('chocolate', 'Barra de chocolate', '🍫', 2); food('sandwich', 'Sanduíche', '🥪', '1d6+1');

export const PRESETS = P;
export const presetById = id => P.find(p => p.id === id) || null;

/** Volume padrão (ml) de uma bebida pelo nome, quando o mestre não definiu. */
export function defaultVolume(name = '') {
  const n = String(name).toLowerCase();
  if (/dose|shot|cacha|vodka|u[ií]sque|whisk|absint|tequila|gin\b|rum\b|aguardente|licor/.test(n)) return 50;
  if (/vinho|wine|champ/.test(n)) return 150;
  if (/garrafa/.test(n)) return 700;
  return 350;
}
