// V7 (pacote W1e, itens 28, 27, 39) — salão do supermercado por seções, como um supermercado de verdade:
// corredores numerados (placa suspensa "CORREDOR n") com a seção de cada um (bebidas, mercearia, snacks, adega,
// higiene, farmácia, congelados, hortifrúti, padaria, pet shop, eletrônicos, brinquedos, cama-mesa-banho, utilidades),
// caixas com fila na frente, cestas e carrinhos na entrada, açougue e frios no fundo, padaria com forno e padeiro,
// repositor com carrinho de caixas, empilhadeira manual, segurança e câmeras no teto.
// Os corredores são gôndolas (grocery-shelf) com o grupo de produto da seção: os produtos são pegáveis (v7r/v7w1e).
// O mesmo salão serve o supermercado (standalone) e a cidade (lote menor): o número de corredores segue a profundidade.
import { PI } from '../build/kit3d.js';
import { SIGN_Y_WALL } from '../engine/generators.js';
import { shopData } from '../build/catalog.js';
import { serviceMedia } from '../characters/serviceOutfits.js'; // V7 (W1e, 3): freguês da fila tem boneco (senão vira disco 'C')

/** Seções dos corredores, na ordem de preferência (o salão usa as primeiras que cabem). */
export const SUPER_SECTIONS = [
  { group: 'drinks', text: 'BEBIDAS', bg: '#1d3b5c' },
  { group: 'pantry', text: 'MERCEARIA', bg: '#5c3d1d' },
  { group: 'snacks', text: 'SNACKS E DOCES', bg: '#7a1d4d' },
  { group: 'beer', text: 'ADEGA', bg: '#5c4a10', end: 'super-wine-rack' },
  { group: 'hygiene', text: 'HIGIENE', bg: '#1d5c4d' },
  { group: 'meds', text: 'FARMÁCIA', bg: '#8a1d1d' },
  { group: 'frozen', text: 'CONGELADOS', bg: '#1d4f7a', end: 'freezer-chest' },
  { group: 'produce', text: 'HORTIFRÚTI', bg: '#2e6b2a', end: 'produce-stand' },
  { group: 'bread', text: 'PADARIA', bg: '#7a4a1d', end: 'bread-rack' },
  { group: 'pet', text: 'PET SHOP', bg: '#6b3d7a', end: 'pet-cage' },
  { group: 'elec', text: 'ELETRÔNICOS', bg: '#222831', end: 'tv-wall' },
  { group: 'toy', text: 'BRINQUEDOS', bg: '#c2410c' },
  { group: 'bed', text: 'CAMA E BANHO', bg: '#3d5a80', end: 'fabric-rack' },
  { group: 'util', text: 'UTILIDADES', bg: '#4a4e69' },
];

/** Monta o salão do supermercado. h = { npc, counterWithClerk } (helpers de build/establishments.js). */
export function furnishSupermarket(ctx, h) {
  const { F, R } = ctx;
  const i = F.inner;
  const W = i.x1 - i.x0, D = i.z1 - i.z0;
  const cx = (i.x0 + i.x1) / 2;
  const mid = (a, b) => (a + b) / 2;

  // 1) caixas na frente (o primeiro com atendente) e fila de clientes com cestas na frente de cada caixa
  const nCheck = clamp(Math.floor(W / 4.5), 2, 7);
  let queued = 0;
  for (let k = 0; k < nCheck; k++) {
    const x = i.x0 + (k + 0.5) * W / nCheck;
    if (k === 0) {
      const shop = shopData('market', 'modern');
      if (F.place('checkout-counter', x, i.z1 - 2.2, PI, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Caixa' }))
        h.npc(ctx, x + 0.3, i.z1 - 3.1, PI, 'Caixa ' + R.pick(['Lu', 'Dani', 'Beto', 'Rô']), 'cashier', shop);
    } else F.place('checkout-counter', x, i.z1 - 2.2, PI, {});
    // fila: até 2 pessoas por caixa (no lado dos clientes), no máximo 6 no salão
    if (k % 2 === 1 && queued < 6) {
      for (let q = 0; q < 2 && queued < 6; q++, queued++) h.npc(ctx, x - 0.25, i.z1 - 1.2 + q * 0.7, PI, 'Cliente ' + R.pick(['Ana', 'Caio', 'Dora', 'Edu', 'Fátima', 'Gabi']), 'customer', null, { queue: true, media: serviceMedia('customer', Math.floor(R.next() * 1e9), 'Cliente', { force: true }) });
    }
  }
  // cestas empilhadas perto da entrada e carrinhos ao lado
  F.place('basket-stack', i.x0 + 1.0, i.z1 - 0.7, 0, {});
  for (let k = 0; k < 2; k++) F.place('shopping-cart', i.x1 - 0.6 - k * 0.5, i.z1 - 0.8, 0, {});
  // segurança na entrada (uniforme escuro) e câmeras nos cantos
  h.npc(ctx, i.x0 + 2.2, i.z1 - 2.6, 0, 'Segurança ' + R.pick(['Jair', 'Nilo', 'Sueli']), 'security');
  for (const [x, z] of [[i.x0 + 0.3, i.z0 + 0.3], [i.x1 - 0.3, i.z0 + 0.3], [i.x0 + 0.3, i.z1 - 0.3], [i.x1 - 0.3, i.z1 - 0.3]])
    F.deco('camera-dome', x, z, Math.PI / 4, { y: 2.85 });

  // 2) fundo: padaria, açougue, frios e farmácia (ver abaixo)
  // padaria primeiro (canto de trás, à direita): forno de tijolo, prateleira de pão e padeiro
  for (const [bx, bz] of [[i.x1 - 1.6, i.z0 + 1.1], [i.x1 - 2.6, i.z0 + 1.1], [i.x1 - 1.6, i.z0 + 2.2], [i.x0 + 2.6, i.z0 + 1.1]]) {
    if (!F.place('brick-oven', bx, bz, 0, {})) continue;
    h.npc(ctx, bx - 0.5, bz + 1.4, 0, 'Padeiro ' + R.pick(['Zé', 'Mané', 'Lia']), 'baker');
    break;
  }
  F.place('bread-rack', i.x1 - 4.2, i.z0 + 1.0, 0, {});
  // V8 (D2): letreiro da padaria (seção PADARIA aparece no salão, como as outras seções)
  F.deco('store-sign', i.x1 - 3.2, i.z0 + 0.2, 0, { y: SIGN_Y_WALL, params: { text: 'PADARIA', color: '#ffe9b8', bg: '#7a4a1d' } });
  // açougue (balcão de cortes com o açougueiro), frios na parede e farmácia com balcão e farmacêutico
  h.counterWithClerk(ctx, 'meat-cuts', 'butcher', { role: 'butcher' });
  F.deco('store-sign', i.x1 - 0.5, mid(i.z0, i.z1) + 2.2, -PI / 2, { y: SIGN_Y_WALL, params: { text: 'AÇOUGUE', color: '#ffe9d6', bg: '#5e0c10' } });
  F.wallItem('deli-case', { sides: ['back'] });
  F.wallItem('display-fridge', { sides: ['back', 'right'], params: { group: 'drinks' } });
  h.counterWithClerk(ctx, 'shop-counter', 'general', { role: 'pharmacist', npcName: 'Farmacêutico ' + R.pick(['Téo', 'Rui', 'Iara']) });

  // repositor com carrinho de caixas e empilhadeira manual (corredor de trás, lado de fora da área de compra)
  F.place('pallet-jack', i.x0 + 2.0, i.z0 + 1.8, Math.PI / 2, {});
  // repositor empurrando o carrinho de caixas num corredor de reposição (perto da seção de bebidas)
  const zRest = i.z0 + 3.2 + 0.5 * (i.z1 - 4.2 - (i.z0 + 3.2));
  if (F.place('box-cart', i.x0 + 1.4, zRest, PI / 2, {})) h.npc(ctx, i.x0 + 1.4, zRest + 0.9, 0, 'Repositor ' + R.pick(['Mário', 'Tiago', 'Kléber']), 'restocker');

  // 3) corredores de gôndolas: uma seção por corredor, numerados; cada corredor tem placa suspensa e placa da seção
  const z0 = i.z0 + 3.2, z1 = i.z1 - 4.2, span = z1 - z0;
  const rows = clamp(Math.floor(span / 2.1), 3, SUPER_SECTIONS.length);
  // W3: com poucos corredores, ficam as seções mais importantes (ordem de prioridade) na ordem normal da lista;
  // antes eram espalhadas pela lista e farmácia, congelados e brinquedos sumiam no médio.
  const PRIO = ['drinks', 'pantry', 'snacks', 'meds', 'frozen', 'produce', 'bread', 'pet', 'elec', 'toy', 'beer', 'hygiene', 'bed', 'util'];
  const keep = new Set(PRIO.slice(0, rows));
  const picked = SUPER_SECTIONS.filter(s => keep.has(s.group));
  const xa = i.x0 + 2.4, xb = i.x1 - 3.4;
  const maxShelves = Math.max(2, Math.floor((xb - xa) / 3.2));
  for (let r = 0; r < rows; r++) {
    const sec = picked[r];
    const zc = z0 + (r + 0.5) * span / rows;
    F.grid('grocery-shelf', { x0: xa, x1: xb, z0: zc - 0.5, z1: zc + 0.5, rot: 0, gapX: 1.3, gapZ: 0, max: maxShelves, o: { params: { group: sec.group } } });
    // placa suspensa do corredor (número) no começo do corredor, e placa da seção na ponta da gôndola
    F.deco('store-sign', i.x0 + 1.0, zc, PI / 2, { y: SIGN_Y_WALL + 0.3, params: { text: `CORREDOR ${r + 1}`, color: '#ffffff', bg: '#111418' } });
    F.deco('store-sign', xb + 0.9, zc + 0.5, 0, { y: SIGN_Y_WALL - 0.05, params: { text: sec.text, color: '#ffffff', bg: sec.bg } });
    if (sec.end) F.place(sec.end, xb + 1.45, zc, -PI / 2, {});
  }
  return { rows, sections: picked.map(s => s.text), cx, W, D };
}

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

