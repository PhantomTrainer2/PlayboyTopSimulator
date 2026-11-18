// V7 (U, 3): lojas cyberpunk de rua — lotes pequenos e reconhecíveis, mesmo padrão das demais construções do mapa
// (themedShop: loja no térreo com balcão e vendedor, depósito e banheiro atrás). Tipos NOVOS: loja de armas, cyber-café,
// mercado negro, oficina mecânica, loja de drones e farmácia de química. Os outros pedidos reusam os que já existem em
// themes.js/themeCity.js: clínica de implantes (cy-ripper), noodle bar (cy-noodle), fliperama (cy-arcade) e hotel-cápsula
// (cy-capsule). Quantidades automáticas em CYBER_SHOP_AUTO (themeCity.js soma na tabela do cyberpunk).
import { registerRoomType, EXTRA_BUILDINGS, makeRng } from '../engine/generators.js';
import { CITY_KINDS } from './city.js';
import { themedShop, themeNpc as npc, shopItem as it, wallMany, panels } from './themes.js';

const NAMES = ['Zed', 'Mei', 'Rook', 'Ivy', 'Taro', 'Kiro', 'Vex', 'Nyx', 'Dex', 'Lux'];

/** Sala de loja: balcão de atendimento na frente, vendedor atrás, prateleiras nas paredes com itens do tipo. */
function shopRoom(type, label, { items, seller, shelves, color }) {
  registerRoomType(type, {
    label, hub: true, floor: { modern: 'tiles', medieval: 'planks' }, lights: ctx => panels(ctx, color),
    furnish(ctx) {
      const { F, R } = ctx;
      const i = F.inner;
      const shop = { kind: 'general', name: label, style: 'modern', items: items.map(x => it(x[0], x[1], x[2], x[3], x[4])) };
      const p = F.place('checkout-counter', i.x0 + 1.6, i.z0 + 1.4, 0, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: label });
      if (p) npc(ctx, i.x0 + 1.6, i.z0 + 0.55, 0, `${seller} ${R.pick(NAMES)}`, 'vendor', shop, 'cyberpunk');
      wallMany(F, shelves, 4);
    },
  });
}

shopRoom('cy-weapons', 'Loja de armas', {
  seller: 'Armeiro', color: '#ff4d4d', shelves: ['locker', 'tool-cabinet', 'locker', 'cyber-limbs'],
  items: [['pist', 'Pistola de pulso', '🔫', 350, 'Armas'], ['rifle', 'Rifle de trilhos', '🎯', 1900, 'Armas'], ['faca', 'Lâmina monomolecular', '🔪', 120, 'Armas'], ['colete', 'Colete balístico', '🦺', 500, 'Armadura'], ['muni', 'Célula de munição', '🔋', 25, 'Munição']],
});
shopRoom('cy-cafe', 'Cyber-café', {
  seller: 'Barista', color: '#2bffb8', shelves: ['vending-jp', 'potted-plant', 'holo-jukebox', 'vending-jp'],
  items: [['cafe', 'Café sintético', '☕', 4, 'Bebidas'], ['cha', 'Chá verde', '🍵', 3, 'Bebidas'], ['croi', 'Croissant sintético', '🥐', 5, 'Comida'], ['sand', 'Sanduíche de proteína', '🥪', 7, 'Comida']],
});
shopRoom('cy-black', 'Mercado negro', {
  seller: 'Corretor', color: '#9b5cff', shelves: ['locker', 'server-rack', 'cyber-limbs', 'locker'],
  items: [['chipid', 'Chip de identidade falso', '💳', 1200, 'Ilegal'], ['dados', 'Dados roubados', '💾', 300, 'Ilegal'], ['orgao', 'Órgão sintético', '🫀', 4000, 'Implantes'], ['cripto', 'Cripto-chave', '🔑', 800, 'Ilegal']],
});
shopRoom('cy-workshop', 'Oficina mecânica cyber', {
  seller: 'Mecânico', color: '#ffd23f', shelves: ['tool-cabinet', 'tool-cabinet', 'locker', 'server-rack'],
  items: [['kit', 'Kit de reparo', '🧰', 90, 'Ferramentas'], ['bat', 'Célula de energia', '🔋', 150, 'Peças'], ['hel', 'Hélice de drone', '🌀', 20, 'Peças'], ['oleo', 'Óleo sintético', '🛢️', 15, 'Peças']],
});
shopRoom('cy-drones', 'Loja de drones', {
  seller: 'Vendedor', color: '#00e5ff', shelves: ['server-rack', 'locker', 'tool-cabinet', 'potted-plant'],
  items: [['dvig', 'Drone de vigilância', '🛸', 600, 'Drones'], ['dent', 'Drone de entrega', '📦', 400, 'Drones'], ['dcam', 'Câmera de drone', '📷', 180, 'Peças']],
});
shopRoom('cy-pharmacy', 'Farmácia de química', {
  seller: 'Farmacêutico', color: '#2bffb8', shelves: ['medical-cabinet', 'medical-cabinet', 'heart-monitor', 'locker'],
  items: [['estim', 'Estimulante', '💊', 40, 'Remédios'], ['antirej', 'Anti-rejeição', '💉', 150, 'Remédios'], ['soro', 'Soro neural', '🧪', 220, 'Remédios'], ['band', 'Bandagem nanotech', '🩹', 60, 'Remédios']],
});

const TITLES = {
  'cy-weapons': ['Arsenal Kurogane', 'Armas Neon Rush', 'Ferro & Pólvora'], 'cy-cafe': ['Cyber-Café Pixel', 'Café Sintético 2088', 'Latte Glitch'],
  'cy-black': ['Loja 404', 'Bazar Sombra', 'Mercado Cinza'], 'cy-workshop': ['Oficina Nakamura-Chrome', 'Motor & Circuito', 'Garagem Cromo'],
  'cy-drones': ['Drones Kestrel', 'Céu Aberto Drones', 'Voo Neon'], 'cy-pharmacy': ['Farmácia Dose 9', 'Química Viva', 'Remédios Nexus'],
};
const SHOP_DEFS = {
  'cy-weapons': { label: 'Loja de armas', icon: '🔫', front: 'cy-weapons', entrance: 'metal', zone: 'out' },
  'cy-cafe': { label: 'Cyber-café', icon: '☕', front: 'cy-cafe', entrance: 'auto' },
  'cy-black': { label: 'Mercado negro', icon: '🕶️', front: 'cy-black', entrance: 'metal', zone: 'out' },
  'cy-workshop': { label: 'Oficina mecânica', icon: '🔧', front: 'cy-workshop', entrance: 'rollup', zone: 'out' },
  'cy-drones': { label: 'Loja de drones', icon: '🛸', front: 'cy-drones', entrance: 'auto' },
  'cy-pharmacy': { label: 'Farmácia de química', icon: '💊', front: 'cy-pharmacy', entrance: 'auto' },
};
for (const [kind, d] of Object.entries(SHOP_DEFS)) {
  // V7 (Z, item 2 bairros): zone 'out' = a loja vai para as quadras mais externas (docas, industrial, favela, ruínas)
  CITY_KINDS[kind] = { label: d.label, icon: d.icon, extra: kind, dims: [[10.5, 10.5]], zone: d.zone || 'center', theme: true };
  EXTRA_BUILDINGS[kind] = o => {
    const R = makeRng(`${o.seed}-${kind}`);
    const title = R.pick(TITLES[kind]);
    const res = themedShop(o, {
      origin: o.origin, rotation: o.rotation, seed: `${o.seed}-${kind}`, W: 10.5, D: 10.5, front: d.front, back: ['stockroom', 'restroom'],
      title, theme: 'cyber', entranceType: d.entrance, material: R.pick(['concrete', 'metal']), baseY: o.baseY ?? 0.08,
    });
    return { entities: res.entities, size: res.size, groupId: res.groupId, title, front: null, building: res };
  };
}

/** Quantidades automáticas [pequena, média, grande] dos tipos novos (themeCity.js soma em AUTO_CYBER). */
export const CYBER_SHOP_AUTO = {
  'cy-weapons': [0, 1, 1], 'cy-cafe': [1, 1, 2], 'cy-black': [0, 1, 2], 'cy-workshop': [0, 1, 2], 'cy-drones': [0, 1, 1], 'cy-pharmacy': [1, 1, 2],
};
