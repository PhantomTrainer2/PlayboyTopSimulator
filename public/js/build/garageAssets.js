// W4 (estabelecimentos): peças da OFICINA MECÂNICA (build/garage.js): elevador de duas colunas (com braços e apoios), pilha e
// estante de pneus, bancada com ferramentas, compressor de ar, macaco de piso, tambor de óleo e manchas de óleo.
// Registradas como "pack:<id>". Cada peça é UMA malha (geometria única com cor por vértice, cache por chave em kit3d.colored),
// sem luz e sem animação. Frente = +Z (a bancada fica de costas para a parede).
import { registerPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { PI, grp, rng, CM } from './kit3d.js';

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const hex = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);
const STEEL = '#5a5f66', DARK = '#26282b', RUBBER = '#16171a', RED = '#b3201f';

// ======================== ELEVADOR DE CARRO (duas colunas)
// params.raise = altura dos apoios (m; o carro fica com as rodas nessa altura), params.color = cor das colunas.
// Colunas em x = ±1,35, braços até os apoios em x = ±0,78 e z = ±1,05 (pontos de apoio do carro).
def('car-lift', {
  label: 'Elevador de carro', category: 'Oficina', icon: '🚗', collider: 'none', surface: 'metal',
  defaults: { raise: 1.0, color: '#d9a21b' },
  build: p => {
    const R = Math.max(0.1, Math.min(1.8, +p.raise || 1.0)), c = hex(p.color, '#d9a21b');
    const g = grp();
    CM(g, `carlift:${R}:${c}`, (add, k) => {
      for (const s of [-1, 1]) {
        const px = s * 1.35;
        k.box(0.7, 0.04, 0.9, DARK, px + s * 0.1, 0, 0);                     // placa de base
        k.box(0.2, 2.8, 0.3, c, px, 0.04, 0);                                // coluna (mais alta que o teto do carro erguido)
        k.box(0.24, 0.12, 0.34, DARK, px, 2.84, 0);                          // capa da coluna
        k.box(0.1, 2.2, 0.06, '#2e3238', px - s * 0.13, 0.15, 0);            // guia do carro
        k.box(0.3, 0.42, 0.36, STEEL, px, R - 0.2, 0);                       // carro de elevação (carriage)
        for (const z of [-1.05, 1.05]) {
          k.rod([px - s * 0.1, R + 0.02, z * 0.12], [s * 0.78, R + 0.02, z], 0.045, DARK, 6); // braço
          k.cyl(0.11, 0.12, 0.1, RUBBER, s * 0.78, R + 0.02, z, 10);                          // apoio de borracha
        }
        k.box(0.28, 0.5, 0.2, RED, px + s * 0.2, 0.04, 0.34);                // central hidráulica
        k.cyl(0.03, 0.03, 0.1, '#c8c8c8', px + s * 0.2, 0.54, 0.34, 6);
      }
      k.box(2.9, 0.1, 0.12, c, 0, 2.8, 0);                                  // travessa superior (liga as duas colunas)
      k.box(0.04, 0.04, 2.0, '#e8c050', 0, 0.035, 0);                        // faixa de segurança no piso
      for (const z of [-1.15, 1.15]) k.box(1.5, 0.012, 0.1, '#e8c050', 0, 0.035, z);
    }, 0.55, 0.35);
    return g;
  },
});

// ======================== PNEUS: pilha deitada (n) ou fileira em pé (params.stand = 1)
def('tire-stack', {
  label: 'Pilha de pneus', category: 'Oficina', icon: '🛞', collider: 'box', surface: 'metal',
  defaults: { n: 4, stand: 0, seed: 0 },
  build: p => {
    const n = Math.max(1, Math.min(6, p.n | 0 || 4)), stand = !!p.stand, seed = Math.max(0, Math.min(3, p.seed | 0));
    const g = grp();
    CM(g, `tires:${n}:${stand ? 1 : 0}:${seed}`, (add, k) => {
      const r = rng(77 + seed * 13 + n);
      if (stand) {
        for (let i = 0; i < n; i++) { const x = -0.33 * (n - 1) / 2 + i * 0.33; k.torus(0.27, 0.1, i % 2 ? '#1c1d20' : RUBBER, x, 0.37, 0, 0); k.cyl(0.16, 0.16, 0.05, '#9aa0a8', x, 0.345, 0.0, 10, PI / 2); }
        k.box(0.33 * n + 0.2, 0.03, 0.5, '#4a4f56', 0, 0, 0);
        return;
      }
      for (let i = 0; i < n; i++) { const dx = (r() - 0.5) * 0.06, dz = (r() - 0.5) * 0.06; k.torus(0.27, 0.1, i % 2 ? '#1c1d20' : RUBBER, dx, 0.1 + i * 0.2, dz, PI / 2); }
      k.cyl(0.17, 0.17, 0.03, '#9aa0a8', 0, 0.2 * n, 0, 12); k.cyl(0.06, 0.06, 0.05, '#7a7f86', 0, 0.2 * n, 0, 8);   // aro à vista no topo
    }, 0.9);
    return g;
  },
});

// ======================== BANCADA COM FERRAMENTAS (costas para a parede, frente +Z)
def('workbench', {
  label: 'Bancada de oficina', category: 'Oficina', icon: '🔧', collider: 'box', surface: 'wood',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'workbench', (add, k) => {
      const WOODT = '#8a6a44';
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.07, 0.85, 0.07, STEEL, sx * 0.9, 0, sz * 0.28);
      k.box(2.0, 0.07, 0.72, WOODT, 0, 0.85, 0);                              // tampo
      k.box(1.86, 0.04, 0.58, '#6a5236', 0, 0.3, 0);                          // prateleira de baixo
      mrowB(k, 3, -0.6, 0.6, (x, i) => k.box(0.34, 0.2, 0.3, ['#3a5f8a', '#a0522d', '#4a4f56'][i], x, 0.34, 0.0));   // caixas e latas
      k.cyl(0.07, 0.07, 0.16, '#c8c8c8', -0.85, 0.34, 0.2, 8);
      // painel de ferramentas (pegboard) atrás do tampo
      k.box(2.0, 0.85, 0.04, '#4a3a2a', 0, 1.15, -0.34);
      for (let i = 0; i < 7; i++) {
        const x = -0.85 + i * 0.28;
        if (i % 3 === 0) { k.box(0.03, 0.34, 0.03, '#b8bcc4', x, 1.35, -0.3); k.box(0.1, 0.07, 0.04, '#b8bcc4', x, 1.67, -0.3); }                 // chave de boca
        else if (i % 3 === 1) { k.box(0.04, 0.3, 0.03, '#6a4a2a', x, 1.4, -0.3); k.box(0.14, 0.08, 0.05, '#4a4a52', x, 1.7, -0.3); }               // martelo
        else { k.box(0.03, 0.26, 0.03, '#d9a21b', x - 0.02, 1.4, -0.3, 0, 0, 0.18); k.box(0.03, 0.26, 0.03, '#d9a21b', x + 0.02, 1.4, -0.3, 0, 0, -0.18); } // alicate
      }
      k.box(2.0, 0.04, 0.12, WOODT, 0, 1.55, -0.28);                          // prateleira do painel
      mrowB(k, 4, -0.8, 0.7, (x, i) => k.cyl(0.05, 0.05, 0.12, ['#c0262b', '#e8c050', '#3f8a2a', '#2a6fa8'][i], x, 1.59, -0.28, 8));      // latas de spray
      // em cima da bancada
      k.box(0.3, 0.2, 0.22, '#3a3d42', -0.7, 0.92, 0.0); k.box(0.12, 0.08, 0.1, '#3a3d42', -0.7, 1.12, 0.0); k.box(0.04, 0.04, 0.22, '#6a6e76', -0.52, 1.0, 0.0, 0, 0, 0.6);   // morsa
      k.box(0.5, 0.2, 0.28, RED, 0.35, 0.92, 0.05); k.box(0.46, 0.04, 0.24, '#8a1c1c', 0.35, 1.12, 0.05); k.box(0.2, 0.03, 0.04, '#c8c8c8', 0.35, 1.16, 0.05);                      // caixa de ferramentas
      k.cyl(0.07, 0.08, 0.18, '#c8a050', 0.8, 0.92, 0.12, 8); k.cyl(0.015, 0.015, 0.14, '#c8a050', 0.8, 1.1, 0.12, 5, 0, 0.7);                                                   // lata de óleo com bico
      k.box(0.2, 0.02, 0.16, '#8a2a2a', 0.0, 0.92, 0.2, 0.3); k.box(0.14, 0.02, 0.1, '#6a6a6a', -0.3, 0.92, 0.22, -0.4);                                                         // pano e peça
    }, 0.8);
    return g;
  },
});
const mrowB = (k, n, x0, x1, f) => { for (let i = 0; i < n; i++) f(n === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * i / (n - 1), i); };

// ======================== COMPRESSOR DE AR
def('air-compressor', {
  label: 'Compressor de ar', category: 'Oficina', icon: '💨', collider: 'box', surface: 'metal',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'aircomp', (add, k) => {
      k.cyl(0.2, 0.2, 0.8, RED, 0, 0.36, 0, 12, 0, PI / 2);                    // tanque (deitado, eixo em X)
      k.sph(0.2, RED, -0.4, 0.56, 0, 0.4, 1, 1, 10, 6); k.sph(0.2, RED, 0.4, 0.56, 0, 0.4, 1, 1, 10, 6);
      for (const s of [-1, 1]) { k.box(0.05, 0.3, 0.4, DARK, s * 0.32, 0.0, 0); k.cyl(0.14, 0.14, 0.06, RUBBER, s * 0.32, 0.0, 0.26, 10, PI / 2, 0); }
      k.box(0.34, 0.22, 0.3, '#2e3238', -0.05, 0.76, 0); k.cyl(0.1, 0.1, 0.1, '#6a6e76', -0.05, 0.98, 0, 8);            // motor e cabeçote
      k.cyl(0.05, 0.05, 0.03, '#c8c8c8', 0.3, 0.76, 0.0, 8); k.box(0.04, 0.12, 0.04, '#d9a21b', 0.3, 0.8, 0.0);        // manômetro
      k.rod([-0.35, 0.78, -0.12], [-0.5, 1.0, -0.2], 0.014, DARK); k.rod([0.35, 0.8, -0.14], [0.52, 1.0, -0.22], 0.014, DARK);
      k.torus(0.16, 0.014, '#e8c050', 0.0, 0.5, 0.24, 0);                                                              // mangueira enrolada
    }, 0.55, 0.3);
    return g;
  },
});

// ======================== MACACO DE PISO
def('floor-jack', {
  label: 'Macaco de piso', category: 'Oficina', icon: '🛠️', collider: 'none', surface: 'metal',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'floorjack', (add, k) => {
      k.box(0.66, 0.12, 0.2, RED, 0, 0.07, 0); k.box(0.3, 0.07, 0.24, '#8a1c1c', 0.1, 0.19, 0);                       // corpo
      k.cyl(0.07, 0.07, 0.04, '#c8c8c8', 0.18, 0.26, 0, 10);                                                          // sela
      for (const [x, z] of [[-0.28, -0.1], [-0.28, 0.1], [0.3, -0.1], [0.3, 0.1]]) k.cyl(0.05, 0.05, 0.03, RUBBER, x, 0.0, z, 8, PI / 2);
      k.rod([-0.3, 0.12, 0], [-0.78, 0.55, 0], 0.016, DARK); k.box(0.04, 0.04, 0.3, DARK, -0.78, 0.55, 0);           // alavanca
    }, 0.6, 0.3);
    return g;
  },
});

// ======================== TAMBOR DE ÓLEO
def('oil-drum', {
  label: 'Tambor de óleo', category: 'Oficina', icon: '🛢️', collider: 'box', surface: 'metal',
  defaults: { color: '#2a4f8a' },
  build: p => {
    const c = hex(p.color, '#2a4f8a');
    const g = grp();
    CM(g, 'oildrum:' + c, (add, k) => {
      k.cyl(0.29, 0.29, 0.88, c, 0, 0, 0, 14);
      for (const y of [0.1, 0.44, 0.74]) k.cyl(0.3, 0.3, 0.035, '#1c3a66', 0, y, 0, 14);                             // nervuras
      k.cyl(0.26, 0.26, 0.02, '#3a3d42', 0, 0.88, 0, 14); k.cyl(0.05, 0.05, 0.03, '#c8c8c8', 0.12, 0.9, 0.08, 8);    // tampa e bujão
    }, 0.5, 0.4);
    return g;
  },
});

// ======================== MANCHA DE ÓLEO (decalque achatado, sem colisor)
def('oil-stain', {
  label: 'Mancha de óleo', category: 'Oficina', icon: '⚫', collider: 'none', surface: 'metal',
  defaults: { seed: 0 },
  build: p => {
    const seed = Math.max(0, Math.min(3, p.seed | 0));
    const g = grp();
    CM(g, 'oilstain:' + seed, (add, k) => {
      const r = rng(31 + seed * 7);
      k.sph(0.42, '#1f2227', 0, 0.006, 0, 1.15, 0.02, 0.9, 12, 4);
      for (let i = 0; i < 4; i++) k.sph(0.16 + r() * 0.14, i % 2 ? '#17191d' : '#202328', (r() - 0.5) * 0.8, 0.008 + i * 0.001, (r() - 0.5) * 0.7, 1 + r() * 0.5, 0.02, 1, 10, 4);
    }, 0.12, 0.25);
    return g;
  },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
registerFootprints({
  'car-lift': [3.0, 2.6, 0, 'Elevador de carro', 'none'], 'tire-stack': [0.62, 0.62, 0, 'Pilha de pneus'], workbench: [2.0, 0.75, 0, 'Bancada de oficina'],
  'air-compressor': [0.95, 0.5, 0, 'Compressor de ar'], 'floor-jack': [0.9, 0.3, 0, 'Macaco de piso', 'none'], 'oil-drum': [0.6, 0.6, 0, 'Tambor de óleo'],
  'oil-stain': [1.2, 0.9, 0, 'Mancha de óleo', 'none'],
});
export const GARAGE_ASSET_IDS = Object.keys(DEFS);
