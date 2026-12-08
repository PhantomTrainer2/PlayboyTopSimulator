// V7 (pacote W1e) — objetos do supermercado grande por seções: televisores na parede (eletrônicos), prateleira de
// pão (padaria), cestas empilhadas (entrada), carrinho de reposição com caixas (repositor), empilhadeira manual,
// câmera de segurança (teto), adega (rack de garrafas), aquário e gaiolas (pet shop), araras de tecido (cama, mesa
// e banho). Cada um é UMA malha fundida com cor por vértice (CM) = 1 desenho, como os de assetsShops.js.
// Não são prateleiras de produto (não entram em SHELF_PRIMS): os produtos das seções ficam nas gôndolas.
import { grp, CM } from '../build/kit3d.js';
import { registerFootprints } from '../engine/generators.js';

export const SUPER_DEFS = {};
const def = (id, d) => { SUPER_DEFS[id] = d; };

/** Parede de televisores: estante escura com 4 telas (telas em azul-frio). */
def('tv-wall', {
  label: 'Parede de televisores', category: 'Eletrônicos', icon: '📺', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-tvwall', (a, k) => {
      k.box(1.3, 1.9, 0.1, '#15171c', 0, 0.95, 0);
      // 2 x 2 telas (cabe na ponta de um corredor: 1,3 m de largura)
      for (let i = 0; i < 4; i++) {
        const x = -0.33 + (i % 2) * 0.66, y = 1.25 - Math.floor(i / 2) * 0.6;
        k.box(0.6, 0.4, 0.04, '#0a0b0e', x, y, 0.06);
        k.box(0.54, 0.34, 0.01, i % 3 ? '#2a6fb0' : '#1e4f7a', x, y, 0.085);
      }
      k.box(1.3, 0.06, 0.4, '#2b2f36', 0, 0.05, 0.14);
    }, 0.6);
    return g;
  },
});

/** Prateleira de pão: estante de madeira com pães (forma e francês) em bandejas. */
def('bread-rack', {
  label: 'Prateleira de pães', category: 'Padaria', icon: '🥖', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-breadrack', (a, k) => {
      k.box(1.6, 0.05, 0.6, '#8a5a2b', 0, 0, 0);
      for (const y of [0.5, 1.0, 1.5]) {
        k.box(1.6, 0.04, 0.6, '#8a5a2b', 0, y, 0);
        for (let i = 0; i < 4; i++) k.box(0.3, 0.12, 0.18, '#c69255', -0.6 + i * 0.4, y + 0.08, 0.05);
        for (let i = 0; i < 3; i++) k.box(0.32, 0.07, 0.12, '#e8b86b', -0.45 + i * 0.45, y + 0.2, -0.1);
      }
      for (const x of [-0.78, 0.78]) k.box(0.05, 1.6, 0.6, '#6b421f', x, 0.8, 0);
    }, 0.6);
    return g;
  },
});

/** Cestas de compra empilhadas (vermelhas, de plástico), ao lado da entrada. */
def('basket-stack', {
  label: 'Cestas de compra', category: 'Mercado', icon: '🧺', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-baskets', (a, k) => {
      for (let i = 0; i < 5; i++) {
        const y = 0.05 + i * 0.1;
        k.box(0.42, 0.09, 0.3, '#d62828', 0, y, 0);
        k.box(0.36, 0.06, 0.24, '#f2f2f2', 0, y + 0.02, 0);
      }
      k.box(0.05, 0.4, 0.05, '#3a3f47', 0.2, 0.25, 0.13);
    }, 0.4);
    return g;
  },
});

/** Carrinho de reposição: estrutura de arame com caixas de papelão empilhadas (repositor). */
def('box-cart', {
  label: 'Carrinho de reposição', category: 'Mercado', icon: '📦', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-boxcart', (a, k) => {
      k.box(0.9, 0.04, 0.6, '#7d8590', 0, 0.12, 0);
      for (const x of [-0.42, 0.42]) for (const z of [-0.27, 0.27]) k.box(0.04, 0.12, 0.04, '#5b636e', x, 0.06, z);
      k.box(0.9, 0.02, 0.6, '#9aa3ad', 0, 0.9, 0);
      k.box(0.04, 0.8, 0.04, '#5b636e', -0.42, 0.5, -0.27); k.box(0.04, 0.8, 0.04, '#5b636e', 0.42, 0.5, -0.27);
      k.box(0.9, 0.04, 0.04, '#5b636e', 0, 0.92, -0.27);
      for (let i = 0; i < 3; i++) k.box(0.7, 0.22, 0.45, '#c79a5a', 0, 0.25 + i * 0.22, 0);
      k.box(0.6, 0.2, 0.42, '#d8ad72', 0.02, 0.9, 0);
    }, 0.6);
    return g;
  },
});

/** Empilhadeira manual (paleteira): palete com caixas, garfos e timão. */
def('pallet-jack', {
  label: 'Empilhadeira manual', category: 'Mercado', icon: '🚜', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-pallet', (a, k) => {
      k.box(1.1, 0.14, 0.7, '#c8a46a', 0, 0.16, 0.2);
      for (const z of [-0.12, 0.2, 0.52]) k.box(1.1, 0.04, 0.12, '#a07a46', 0, 0.02, z - 0.02);
      k.box(0.36, 0.5, 0.4, '#c79a5a', -0.3, 0.42, 0.2); k.box(0.36, 0.5, 0.4, '#d8ad72', 0.2, 0.42, 0.2);
      k.box(0.12, 0.04, 0.5, '#d62828', 0.55, 0.06, -0.4);
      k.box(0.04, 0.04, 0.9, '#d62828', 0.6, 0.85, -0.1);
      k.box(0.7, 0.05, 0.05, '#d62828', 0.55, 0.85, -0.55);
    }, 0.7);
    return g;
  },
});

/** Câmera de segurança (domo branco preso ao teto, com luz vermelha de gravação). */
def('camera-dome', {
  label: 'Câmera de segurança', category: 'Segurança', icon: '📹', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-camdome', (a, k) => {
      k.box(0.08, 0.08, 0.08, '#8c9196', 0, 0, 0);
      k.sph(0.1, '#f4f4f2', 0, -0.04, 0, 1, 0.7, 1, 10, 6);
      k.box(0.03, 0.03, 0.03, '#ff2a2a', 0.06, -0.02, 0.06);
    }, 0.3);
    return g;
  },
});

/**
 * Rack de adega: garrafas de vinho em prateleiras de madeira escura.
 * W4 (estabelecimentos): id renomeado de 'wine-rack' para 'super-wine-rack' — o id colidia com a adega de parede do restaurante
 * (engine/assetPack2.js, 1,2 × 2,0 m), e esta (registrada depois, em mods/places.js) vencia: o restaurante italiano ganhava uma laje de
 * 1,8 m. Também: o corpo era uma caixa maciça 1,8 × 2,0 × 0,5 m com a base em y = 1 (flutuando de 1 a 3 m, garrafas escondidas dentro);
 * agora é estante aberta (fundo, laterais, prateleiras) no chão, com as garrafas à vista.
 */
def('super-wine-rack', {
  label: 'Rack de adega (mercado)', category: 'Mercado', icon: '🍷', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-winerack', (a, k) => {
      k.box(1.8, 2.0, 0.04, '#3d2616', 0, 0, -0.23);                       // fundo
      for (const x of [-0.88, 0.88]) k.box(0.04, 2.0, 0.5, '#3d2616', x, 0, 0); // laterais
      for (const y of [0.3, 0.8, 1.3, 1.8]) {
        k.box(1.7, 0.05, 0.44, '#5a3a22', 0, y, 0);
        for (let i = 0; i < 6; i++) k.cyl(0.045, 0.045, 0.3, i % 3 ? '#2a4a1e' : '#4a0f1c', -0.75 + i * 0.3, y + 0.06, 0.02, 8);
      }
    }, 0.9);
    return g;
  },
});

/** Pet shop: aquário com água (azul) e gaiolas de transporte com ração ao lado. */
def('pet-cage', {
  label: 'Aquário e gaiolas (pet)', category: 'Pet shop', icon: '🐠', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-petcage', (a, k) => {
      k.box(1.0, 0.7, 0.45, '#2b2f36', 0, 0, 0);
      k.box(0.92, 0.5, 0.02, '#7fd3e8', 0, 0.45, 0.22);
      k.box(0.92, 0.04, 0.4, '#dfe6ea', 0, 0.72, 0);
      k.box(0.12, 0.08, 0.1, '#ffb703', -0.2, 0.2, 0.2);
      k.box(0.1, 0.1, 0.1, '#f77f00', 0.1, 0.22, 0.2);
      k.box(0.6, 0.5, 0.4, '#e9ecef', 1.0, 0.25, 0);
      for (let i = 0; i < 4; i++) k.box(0.52, 0.02, 0.36, '#9aa3ad', 1.0, 0.1 + i * 0.12, 0);
      k.box(0.55, 0.22, 0.32, '#ffd166', 1.0, 0.15, 0.04);
    }, 0.8);
    return g;
  },
});

/** Arara de tecido: tubos cromados com toalhas e lençóis dobrados nas barras. */
def('fabric-rack', {
  label: 'Arara de cama e banho', category: 'Cama, mesa e banho', icon: '🛏️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-fabrack', (a, k) => {
      k.box(1.8, 0.04, 0.5, '#9aa3ad', 0, 0.05, 0);
      for (const x of [-0.85, 0.85]) k.box(0.04, 1.9, 0.04, '#9aa3ad', x, 0.95, 0);
      const cols = ['#7ec8e3', '#f4f4f2', '#fff1b6', '#e2c8f8'];
      for (const y of [0.4, 0.9, 1.4]) {
        k.box(1.7, 0.03, 0.03, '#c9ced6', 0, y, 0);
        for (let i = 0; i < 4; i++) k.box(0.32, 0.16, 0.36, cols[(i + Math.round(y * 10)) % 4], -0.6 + i * 0.4, y - 0.1, 0);
      }
    }, 0.9);
    return g;
  },
});

// Pegadas (m): largura (x), profundidade (z), 1 = encostado na parede (mesmo formato de PACK_FOOTPRINTS).
registerFootprints({
  'tv-wall': [1.3, 0.4, 1], 'bread-rack': [1.6, 0.6, 1], 'basket-stack': [0.5, 0.4, 0], 'box-cart': [0.95, 0.65, 0],
  'pallet-jack': [1.2, 0.8, 0], 'camera-dome': [0.2, 0.2, 1], 'super-wine-rack': [1.8, 0.5, 1], 'pet-cage': [1.8, 0.5, 1],
  'fabric-rack': [1.8, 0.55, 0],
});
