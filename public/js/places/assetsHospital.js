// V7 (pacote W2f, item 30) — objetos novos do hospital: TV de sala de espera, respirador de UTI, tomógrafo, braço de
// raio-X, gaveteiro do necrotério, bancada de laboratório, elevador, cobertura da ambulância, heliponto no telhado,
// cone de luz do foco cirúrgico (só desenho, sem luz real) e carrinho de emergência. Cada um é UMA malha fundida com
// cor por vértice (CM) = 1 desenho. Registrado em mods/places.js (registerPlaces) e com a ocupação em build/hospital.js.
import * as THREE from 'three';
import { PI, grp, CM, M, mat, box, cyl } from '../build/kit3d.js';
import { GM } from '../build/glowKit.js'; // V8 (U-B): emissivos HDR (cruz, heliponto)

export const HOSP_DEFS = {};
const def = (id, d) => { HOSP_DEFS[id] = d; };

const STEEL = '#c9ced6', DARK = '#3a3f45', WHITE = '#f2f4f5', TEAL = '#3aa6a0', RED = '#d62828';

/** TV de parede (sala de espera): moldura preta, tela azul-clara com faixa de notícias. Origem: encosto na parede. */
def('hosp-tv', {
  label: 'TV de sala de espera', category: 'Hospital', icon: '📺', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hosptv', (a, k) => {
      k.box(1.2, 0.72, 0.05, '#101214', 0, 1.2, 0.02);
      k.box(1.1, 0.62, 0.01, '#2b6fa8', 0, 1.25, 0.05);
      k.box(1.1, 0.1, 0.012, '#f1faee', 0, 1.25, 0.056);
      k.box(0.04, 0.2, 0.04, DARK, 0, 0.9, -0.05);
      k.box(0.5, 0.04, 0.2, DARK, 0, 0.9, -0.1);
    }, 0.4, 0.2);
    return g;
  },
});

/** Respirador de UTI: carrinho com tela, braço de mangueiras e bomba. */
def('hosp-ventilator', {
  label: 'Respirador (UTI)', category: 'Hospital', icon: '🫁', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospvent', (a, k) => {
      for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) k.cyl(0.025, 0.025, 0.1, DARK, x, 0, z, 6);
      k.box(0.5, 0.06, 0.42, STEEL, 0, 0.1, 0);
      k.box(0.46, 0.5, 0.36, WHITE, 0, 0.16, 0);
      k.box(0.44, 0.1, 0.02, '#14181c', 0, 0.9, 0.2);
      k.box(0.4, 0.07, 0.01, '#8fe0a6', 0, 0.9, 0.21);
      k.box(0.4, 0.04, 0.2, STEEL, 0, 0.66, 0.02);
      k.cyl(0.035, 0.035, 0.5, '#e8f3ff', -0.08, 0.66, -0.06, 6, 0, 0.6);
      k.cyl(0.035, 0.035, 0.5, '#e8f3ff', 0.08, 0.66, -0.06, 6, 0, -0.6);
      k.box(0.12, 0.2, 0.1, TEAL, -0.16, 0.3, -0.14);
    }, 0.45, 0.3);
    return g;
  },
});

/**
 * Tomógrafo (W5): anel em dois tons com chanfro e faixa de luz azul, abertura escura com aro, base arredondada e
 * braços laterais, mesa com colchonete, trilhos e pedestal, painel de controle com tela. UMA malha (CM, cor por vértice).
 * Origem: chão, anel centrado em z = -0.3 (eixo do túnel ao longo de z), mesa para +z.
 */
def('hosp-ct', {
  label: 'Tomógrafo', category: 'Hospital', icon: '🧲', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospct2', (a, k) => {
      const SHELL = '#e8ebee', SHELL2 = '#c3c9cf', PLATE = '#a9b1b9', BORE = '#12161a', BLUE = '#9fe0ff';
      const cy = 1.1, cz = -0.3; // centro do anel
      const ring = (r, t, c, x, y, z, seg = 40) => { const gg = new THREE.TorusGeometry(r, t, 6, seg); gg.userData.temp = true; a(gg, c, x, y, z); }; // anel de frente para +z
      // base arredondada (elipsóide achatado, meio enterrado) e os dois braços que seguram o anel
      k.sph(1, '#b4bbc3', 0, 0.1, cz, 0.95, 0.2, 0.6, 20, 8);
      for (const x of [-0.8, 0.8]) k.box(0.18, 0.95, 0.42, '#d3d8dd', x, 0.15, cz);
      // anel: casca clara + carcaça traseira cinza + chanfros (arcos) nas duas bordas
      k.cyl(0.95, 0.95, 0.56, SHELL, 0, cy - 0.28, cz, 32, PI / 2);
      k.cyl(0.8, 0.8, 0.12, SHELL2, 0, cy - 0.06, cz - 0.34, 24, PI / 2);
      ring(0.93, 0.045, SHELL2, 0, cy, cz + 0.28);
      ring(0.93, 0.045, SHELL2, 0, cy, cz - 0.28);
      // frente: placa cinza, túnel escuro, aro de metal no túnel e faixa de luz azul (cor clara, sem material emissivo)
      k.cyl(0.8, 0.8, 0.05, PLATE, 0, cy - 0.025, cz + 0.285, 32, PI / 2);
      k.cyl(0.56, 0.56, 0.7, BORE, 0, cy - 0.35, cz - 0.02, 28, PI / 2);
      ring(0.575, 0.03, '#6c747c', 0, cy, 0.035, 32);
      ring(0.68, 0.016, BLUE, 0, cy, 0.012, 48);
      // painéis laterais na placa: indicador com luz azul e três botões
      k.box(0.12, 0.24, 0.02, '#14181c', -0.74, cy - 0.12, 0.02);
      k.box(0.07, 0.05, 0.006, BLUE, -0.74, cy + 0.02, 0.032);
      k.box(0.07, 0.05, 0.006, '#7fe3a0', -0.74, cy - 0.06, 0.032);
      for (const [i, c] of ['#f4d35e', '#ef6f6c', '#9fe0ff'].entries()) k.box(0.05, 0.05, 0.012, c, 0.74, cy - 0.2 + i * 0.07, 0.026);
      // mesa de exame: pedestal redondo, coluna, carro, trilhos, colchonete com apoio de cabeça e cinta
      k.cyl(0.3, 0.36, 0.1, '#6d757d', 0, 0, 1.12, 20);
      k.cyl(0.16, 0.2, 0.28, PLATE, 0, 0.1, 1.12, 14);
      k.box(0.64, 0.07, 2.25, '#e9edf0', 0, 0.37, 0.77);
      for (const x of [-0.335, 0.335]) k.box(0.03, 0.06, 2.2, '#8e969e', x, 0.44, 0.77);
      k.box(0.52, 0.06, 1.75, '#3f6f8c', 0, 0.44, 0.95);
      k.box(0.3, 0.075, 0.34, '#355d77', 0, 0.44, 0.22);
      k.box(0.54, 0.065, 0.05, '#d8dde1', 0, 0.44, 1.25);
      // painel de controle: haste, caixa e tela inclinada com mostrador azul
      k.cyl(0.03, 0.03, 0.9, '#5d666e', 0.78, 0, 0.45, 8);
      k.box(0.36, 0.07, 0.26, '#2a2f35', 0.78, 0.9, 0.45);
      k.box(0.32, 0.02, 0.22, '#10161c', 0.78, 0.97, 0.45, 0, 0.5);
      k.box(0.28, 0.026, 0.18, '#6fd0ff', 0.78, 0.967, 0.45, 0, 0.5);
      k.box(0.3, 0.015, 0.1, '#d8dde1', 0.78, 0.98, 0.66);
    }, 0.4, 0.3);
    return g;
  },
});

/** Braço de raio-X móvel (arco em C sobre a mesa) com painel de comando. */
def('hosp-xray-arm', {
  label: 'Raio-X (braço em C)', category: 'Hospital', icon: '📷', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospxray', (a, k) => {
      k.box(0.6, 0.12, 0.6, DARK, 0, 0, 0);
      k.cyl(0.07, 0.07, 1.6, STEEL, 0, 0.1, 0, 10);
      k.rod([0, 1.7, 0], [0, 1.7, 0.9], 0.05, STEEL, 6);
      k.torus(0.6, 0.04, STEEL, 0, 1.45, 0.9, 0, PI / 2, PI);
      k.box(0.36, 0.22, 0.14, '#2a2e33', 0, 1.1, 0.9);
      k.box(0.5, 0.06, 0.5, '#8a9098', 0.9, 0.7, 0);
    }, 0.4, 0.4);
    return g;
  },
});

/** Gaveteiro de necrotério (parede): gavetas de inox com alça e etiqueta. */
def('hosp-morgue-wall', {
  label: 'Gavetas do necrotério', category: 'Hospital', icon: '🗄️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospmorgue', (a, k) => {
      k.box(2.4, 2.0, 0.66, '#b4bcc4', 0, 0, 0);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
        const x = -0.8 + c * 0.8, y = 0.1 + r * 0.46;
        k.box(0.72, 0.4, 0.02, '#dfe4e9', x, y, 0.34);
        k.box(0.3, 0.02, 0.03, '#7f8790', x, y + 0.3, 0.36);
        k.box(0.2, 0.05, 0.005, '#ffffff', x - 0.2, y + 0.16, 0.36);
      }
    }, 0.3, 0.6);
    return g;
  },
});

/** Bancada de laboratório: tampo escuro, cubas, béqueres e microscópio. */
def('hosp-lab-bench', {
  label: 'Bancada de laboratório', category: 'Hospital', icon: '🧪', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hosplab', (a, k) => {
      k.box(2.0, 0.85, 0.66, '#dfe4e9', 0, 0, 0);
      k.box(2.06, 0.04, 0.72, '#2a2f35', 0, 0.85, 0);
      k.box(0.5, 0.02, 0.4, '#8aa0b0', -0.6, 0.89, 0);
      k.cyl(0.14, 0.12, 0.2, '#9fd3e6', -0.6, 0.89, 0, 12);
      k.box(0.12, 0.26, 0.12, '#9aa3ab', 0.3, 0.89, -0.1);
      k.cyl(0.08, 0.1, 0.18, '#c8e6f0', 0.55, 0.89, 0.1, 10);
      k.box(0.16, 0.34, 0.12, '#3a3f45', 0.85, 0.89, 0.1);
      k.box(0.06, 0.14, 0.06, '#e6e6e6', 0.85, 1.14, 0.1);
    }, 0.5, 0.2);
    return g;
  },
});

/** Elevador de hospital: cabine de inox com portas de correr, painel de chamada e luz de andar. Origem: encosto no fundo. */
def('hosp-elevator', {
  label: 'Elevador', category: 'Hospital', icon: '🛗', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospelev', (a, k) => {
      k.box(1.9, 2.3, 1.6, '#aeb6be', 0, 0, 0);
      k.box(1.5, 2.14, 0.04, '#8c949c', 0, 0.08, 0.8);
      k.box(0.02, 2.14, 0.02, '#e9ecef', 0, 0.08, 0.82);
      k.box(0.2, 0.3, 0.02, '#15181c', 0.7, 1.3, 0.82);
      k.box(0.1, 0.1, 0.01, '#ffd166', 0.7, 1.42, 0.83);
      k.box(0.16, 0.22, 0.02, '#5d6670', 0.7, 0.9, 0.83);
      k.box(0.2, 0.06, 0.02, '#15181c', 0, 2.35, 0.8);
    }, 0.3, 0.5);
    return g;
  },
});

/** Cobertura da entrada da ambulância: laje de concreto sobre 4 pilares, com cruz vermelha. Origem: encosto na parede. */
def('hosp-canopy', {
  label: 'Cobertura da ambulância', category: 'Hospital', icon: '🚑', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospcanopy', (a, k) => {
      k.box(2.6, 0.25, 5.4, '#d8dce0', 1.3, 3.0, 0);
      for (const [x, z] of [[2.45, -2.5], [2.45, 2.5], [0.15, -2.5], [0.15, 2.5]]) k.box(0.18, 3.0, 0.18, '#8a9098', x, 0, z);
      k.box(0.1, 0.5, 0.1, RED, 0.9, 2.2, 2.7);
      k.box(0.5, 0.1, 0.1, RED, 0.9, 2.4, 2.7);
    }, 0.6, 0.2);
    return g;
  },
});

/** Heliponto no telhado: disco de concreto com borda e um H branco. Origem: centro do disco, y = topo do telhado. */
def('hosp-helipad', {
  label: 'Heliponto', category: 'Hospital', icon: '🚁', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hosphelipad', (a, k) => {
      k.cyl(3.6, 3.6, 0.04, '#5b6168', 0, 0, 0, 40);
      k.torus(3.4, 0.08, '#f2c230', 0, 0.045, 0, PI / 2, 0, PI * 2);
      k.box(0.2, 0.01, 2.2, '#ffffff', -0.9, 0.045, 0);
      k.box(0.2, 0.01, 2.2, '#ffffff', 0.9, 0.045, 0);
      k.box(1.6, 0.01, 0.2, '#ffffff', 0, 0.045, 0);
    }, 0.9, 0);
    // V8 (U-B): heliponto ILUMINADO — anel de 16 balizas âmbar e H verde emissivos (bloom), sem luz real
    GM(g, 'pp-helilights', (add, k) => {
      for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; k.box(0.16, 0.07, 0.16, '#ffb84a', Math.cos(a) * 3.3, 0.04, Math.sin(a) * 3.3); }
    }, 4.5);
    GM(g, 'pp-heliH', (add, k) => { k.box(0.14, 0.012, 2.0, '#7dffb0', -0.9, 0.05, 0); k.box(0.14, 0.012, 2.0, '#7dffb0', 0.9, 0.05, 0); k.box(1.7, 0.012, 0.14, '#7dffb0', 0, 0.05, 0); }, 3);
    return g;
  },
});

/** Cone de luz do foco cirúrgico: feixe translúcido aditivo, do teto à mesa. Sem luz real (custo zero de sombra). */
const beamMat = mat('pp-hospbeam', () => new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
def('hosp-spot-cone', {
  label: 'Feixe do foco cirúrgico', category: 'Hospital', icon: '💡', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    M(g, cyl(0.42, 0.95, 1.9, 18, true), beamMat, 0, 1.0, 0).castShadow = false;
    return g;
  },
});

/** Carrinho de emergência (vermelho, com gavetas e desfibrilador em cima). */
def('hosp-crash-cart', {
  label: 'Carrinho de emergência', category: 'Hospital', icon: '🛒', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospcrash', (a, k) => {
      k.box(0.56, 0.9, 0.46, RED, 0, 0.06, 0);
      for (let i = 0; i < 4; i++) k.box(0.5, 0.18, 0.02, '#fbe9e9', 0, 0.12 + i * 0.2, 0.235);
      k.box(0.56, 0.04, 0.48, '#e8eaed', 0, 0.96, 0);
      k.box(0.2, 0.12, 0.2, '#2f3a4a', 0.1, 1.02, 0);
      for (const [x, z] of [[-0.22, -0.18], [0.22, -0.18], [-0.22, 0.18], [0.22, 0.18]]) k.cyl(0.03, 0.03, 0.06, DARK, x, 0, z, 6);
    }, 0.5, 0.2);
    return g;
  },
});

/** V8 (W2 D1): lençol branco sobre o paciente deitado (leito/maca): cobre do peito aos pés, com a barra azul no pé. Origem: centro do lençol, na altura do tampo. */
def('hosp-sheet', {
  label: 'Lençol hospitalar', category: 'Hospital', icon: '🛏️', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospsheet', (a, k) => {
      k.box(0.84, 0.03, 1.1, '#f4f7fa', 0, 0.015, 0);
      k.box(0.86, 0.034, 0.1, '#7fb1d1', 0, 0.017, 0.5);
    }, 0.5, 0.1);
    return g;
  },
});

/** V8 (W2 D1): berço hospitalar (pediatria e maternidade): grades laterais e colchão. Origem: no chão, frente +Z. */
def('hosp-crib', {
  label: 'Berço hospitalar', category: 'Hospital', icon: '🍼', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospcrib', (a, k) => {
      k.box(0.7, 0.08, 1.2, '#f4f1ea', 0, 0.42, 0);
      for (const x of [-0.36, 0.36]) k.box(0.04, 0.5, 1.2, '#9ecbe6', x, 0.7, 0);
      for (const z of [-0.6, 0.6]) k.box(0.7, 0.5, 0.04, '#9ecbe6', 0, 0.7, z);
      for (const [x, z] of [[-0.3, -0.5], [0.3, -0.5], [-0.3, 0.5], [0.3, 0.5]]) k.box(0.05, 0.4, 0.05, '#c9ced6', x, 0.2, z);
      k.box(0.12, 0.12, 0.02, '#fbe38e', 0.2, 0.55, 0.61);
    }, 0.5, 0.2);
    return g;
  },
});

/** V8 (W2 D1): caixa de brinquedos colorida (pediatria). Origem: no chão, encosto na parede. */
def('hosp-toybox', {
  label: 'Caixa de brinquedos', category: 'Hospital', icon: '🧸', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hosptoybox', (a, k) => {
      k.box(0.8, 0.45, 0.5, '#f4a261', 0, 0.225, 0);
      k.box(0.82, 0.05, 0.52, '#2a9d8f', 0, 0.47, 0);
      k.box(0.2, 0.2, 0.2, '#e63946', -0.2, 0.6, 0.05);
      k.box(0.2, 0.2, 0.2, '#ffd23f', 0.15, 0.6, -0.05);
    }, 0.4, 0.2);
    return g;
  },
});

/** W5: carrinho de instrumentos cirúrgicos (bandeja com campo azul, pinças e bisturis, prateleira de baixo). Origem: no chão, frente +Z. */
def('hosp-instr-cart', {
  label: 'Carrinho de instrumentos', category: 'Hospital', icon: '🧰', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospinstr', (a, k) => {
      for (const [x, z] of [[-0.28, -0.17], [0.28, -0.17], [-0.28, 0.17], [0.28, 0.17]]) k.cyl(0.03, 0.03, 0.07, DARK, x, 0, z, 6);
      for (const [x, z] of [[-0.31, -0.2], [0.31, -0.2], [-0.31, 0.2], [0.31, 0.2]]) k.box(0.03, 0.8, 0.03, STEEL, x, 0.07, z);
      k.box(0.66, 0.03, 0.46, STEEL, 0, 0.14, 0);
      k.box(0.34, 0.1, 0.24, '#e9ecef', -0.12, 0.17, 0);
      k.box(0.14, 0.08, 0.2, '#4a90b8', 0.2, 0.17, 0);
      k.box(0.7, 0.03, 0.5, '#d9dee3', 0, 0.87, 0);
      k.box(0.7, 0.04, 0.02, '#d9dee3', 0, 0.9, -0.24);
      k.box(0.54, 0.008, 0.34, '#4a90b8', -0.03, 0.9, 0.0);
      for (let i = 0; i < 6; i++) k.box(0.012, 0.008, 0.17 - (i % 3) * 0.02, '#eef1f4', -0.2 + i * 0.065, 0.908, 0.02, (i - 2.5) * 0.06);
      k.cyl(0.07, 0.05, 0.03, '#b8bec6', 0.24, 0.9, -0.08, 10);
      k.box(0.08, 0.012, 0.1, '#e63946', 0.2, 0.908, 0.12);
    }, 0.4, 0.5);
    return g;
  },
});

/** W5: aparelho de anestesia: gabinete com gavetas, vaporizadores, fole, cilindros de gás atrás e monitor no mastro. Origem: no chão, tela para +Z. */
def('hosp-anesthesia', {
  label: 'Aparelho de anestesia', category: 'Hospital', icon: '😷', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospanest', (a, k) => {
      for (const [x, z] of [[-0.27, -0.2], [0.27, -0.2], [-0.27, 0.2], [0.27, 0.2]]) k.cyl(0.035, 0.035, 0.07, DARK, x, 0, z, 6);
      k.box(0.62, 0.75, 0.5, '#e8ecef', 0, 0.07, 0);
      for (let i = 0; i < 3; i++) { k.box(0.56, 0.2, 0.02, '#f7f9fa', 0, 0.12 + i * 0.23, 0.255); k.box(0.2, 0.02, 0.02, '#8a9098', 0, 0.28 + i * 0.23, 0.275); }
      k.box(0.68, 0.04, 0.54, STEEL, 0, 0.82, 0);
      k.box(0.1, 0.22, 0.1, TEAL, -0.2, 0.86, 0.02);
      k.box(0.1, 0.22, 0.1, '#e9c46a', -0.06, 0.86, 0.02);
      k.cyl(0.09, 0.09, 0.3, '#dff3f8', 0.2, 0.86, 0.0, 12);
      k.cyl(0.1, 0.1, 0.03, '#9aa3ab', 0.2, 1.16, 0.0, 12);
      k.box(0.1, 0.65, 0.1, '#aeb6be', 0, 0.86, -0.2);
      k.box(0.46, 0.3, 0.05, '#1b2026', 0, 1.2, -0.12);
      k.box(0.4, 0.24, 0.01, '#8fe0a6', 0, 1.23, -0.09);
      for (let i = 0; i < 3; i++) k.box(0.34, 0.012, 0.004, '#14281c', 0, 1.15 + i * 0.07, -0.082);
      k.cyl(0.04, 0.04, 0.45, '#e9f5ee', 0.28, 0.3, -0.23, 10);
      k.cyl(0.04, 0.04, 0.45, '#5a8fd0', -0.28, 0.3, -0.23, 10);
      k.rod([-0.2, 1.05, 0.02], [0.05, 1.3, 0.2], 0.012, '#2c7da0');
      k.rod([0.2, 1.05, 0.0], [0.05, 1.3, 0.2], 0.012, '#2c7da0');
    }, 0.45, 0.3);
    return g;
  },
});

/** W5: pia de escovação cirúrgica (2 torneiras de pescoço de ganso, anteparo com espelho, dispensers). Origem: encosto na parede (fundo em -Z), frente +Z. */
def('hosp-scrub-sink', {
  label: 'Pia de escovação', category: 'Hospital', icon: '🚿', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospscrub', (a, k) => {
      k.box(1.8, 0.82, 0.52, '#b9bec5', 0, 0, -0.04);
      k.box(1.84, 0.04, 0.58, '#d7dbe0', 0, 0.82, -0.02);
      for (const x of [-0.45, 0.45]) { k.box(0.72, 0.02, 0.38, '#5b6068', x, 0.855, 0.0); k.cyl(0.04, 0.04, 0.02, '#2a2f35', x, 0.86, 0.04, 8); }
      k.box(1.8, 0.62, 0.04, '#cfd5da', 0, 0.86, -0.28);
      k.box(1.6, 0.4, 0.01, '#bcd3df', 0, 1.0, -0.255);
      for (const x of [-0.45, 0.45]) { k.rod([x, 0.88, -0.22], [x, 1.25, -0.22], 0.016, '#e6e9ee'); k.rod([x, 1.25, -0.22], [x, 1.2, 0.04], 0.016, '#e6e9ee'); k.box(0.06, 0.03, 0.03, '#14181c', x, 1.1, -0.235); }
      k.box(0.08, 0.18, 0.07, TEAL, 0, 0.95, -0.22);
      k.box(0.08, 0.18, 0.07, '#e9c46a', 0.12, 0.95, -0.22);
      for (const x of [-0.45, 0.45]) k.box(0.2, 0.05, 0.2, '#14181c', x, 0.02, 0.2);
    }, 0.3, 0.7);
    return g;
  },
});

/** W5: armário clínico fixo de parede (aço branco com portas de vidro e prateleiras visíveis), UMA malha: não abre. Origem: encosto na parede, frente +Z. */
def('hosp-supply-cabinet', {
  label: 'Armário clínico', category: 'Hospital', icon: '🗄️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospsupply', (a, k) => {
      k.box(1.2, 1.9, 0.46, '#eef1f2', 0, 0.04, 0);
      k.box(1.14, 0.8, 0.02, '#dfe5e8', 0, 0.95, 0.235);
      for (const x of [-0.29, 0.29]) k.box(0.54, 0.82, 0.01, '#bcd9e6', x, 1.0, 0.245);
      for (const y of [1.28, 1.58]) k.box(1.1, 0.014, 0.012, '#9aa3ab', 0, y, 0.25);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) k.box(0.12, 0.1, 0.05, ['#ffffff', '#f1c453', '#e63946', '#8ecae6', '#90be6d'][(r * 3 + c) % 5], -0.45 + c * 0.18, 1.04 + r * 0.3, 0.26);
      for (const x of [-0.29, 0.29]) k.box(0.54, 0.82, 0.02, '#f4f6f7', x, 0.08, 0.24);
      for (const x of [-0.05, 0.05]) k.box(0.014, 0.3, 0.02, '#9aa3ab', x, 0.4, 0.26);
      k.box(1.22, 0.03, 0.48, '#c9ced6', 0, 1.94, 0);
    }, 0.4, 0.3);
    return g;
  },
});

/** V8 (U-B, 6.2/1): cruz hospitalar EMISSIVA (vermelha, em placa branca) para a fachada. Origem: encosto na parede, y = base da placa. */
def('hosp-cross', {
  label: 'Cruz do hospital (emissiva)', category: 'Hospital', icon: '➕', collider: 'none', defaults: { s: 1.8 },
  build: p => {
    const g = grp(), s = Math.max(0.8, +p.s || 1.8);
    CM(g, 'pp-hospcross' + s, (a, k) => { k.box(s * 1.2, s * 1.2, 0.12, '#f4f6f7', 0, 0, 0.06); k.box(s * 1.26, 0.06, 0.14, '#9aa3a8', 0, s * 1.2, 0.07); k.box(s * 1.26, 0.06, 0.14, '#9aa3a8', 0, -0.06, 0.07); }, 0.5, 0.2);
    GM(g, 'pp-hospcrossg' + s, (a, k) => { k.box(s * 0.28, s * 0.9, 0.05, '#ff2a2a', 0, s * 0.15, 0.14); k.box(s * 0.9, s * 0.28, 0.05, '#ff2a2a', 0, s * 0.6 - s * 0.15 + 0.0, 0.14); }, 6);
    return g;
  },
});
/** V8 (U-B, 6.2/1): rampa de acesso para cadeiras de rodas (rampa baixa com corrimãos amarelos e piso tátil). Origem: pé da parede, projeta +z. */
def('hosp-ramp', {
  label: 'Rampa de acesso', category: 'Hospital', icon: '♿', collider: 'none', defaults: { w: 1.6, len: 3.2 },
  build: p => {
    const g = grp(), w = Math.max(1, +p.w || 1.6), len = Math.max(2, +p.len || 3.2);
    CM(g, 'pp-hosprampa' + w + ',' + len, (add, k) => {
      const n = 8; for (let i = 0; i < n; i++) k.box(w, 0.012 * (n - i), len / n, '#b5b9bd', 0, 0, (i + 0.5) * len / n);
      for (const sx of [-1, 1]) { k.cyl(0.025, 0.025, len, '#f2c230', sx * (w / 2 - 0.05), 0.85, len / 2, 8, PI / 2); for (const z of [0.1, len / 2, len - 0.1]) k.cyl(0.025, 0.025, 0.85, '#f2c230', sx * (w / 2 - 0.05), 0, z, 8); }
      k.box(w, 0.006, 0.4, '#f2c230', 0, 0.1, len - 0.2);
    }, 0.7, 0.4);
    return g;
  },
});

export const HOSP_FOOTPRINTS = {
  'hosp-cross': [2.2, 0.2, 2.2, 'Cruz do hospital', 'none'], 'hosp-ramp': [1.6, 3.2, 0.1, 'Rampa de acesso', 'none'],
  'hosp-instr-cart': [0.7, 0.5, 0.95, 'Carrinho de instrumentos'], 'hosp-anesthesia': [0.7, 0.55, 1.5, 'Aparelho de anestesia'],
  'hosp-scrub-sink': [1.8, 0.58, 1.5, 'Pia de escovação'], 'hosp-supply-cabinet': [1.2, 0.5, 1.9, 'Armário clínico'],
  'hosp-tv': [1.2, 0.1, 0, 'TV de sala de espera', 'none'], 'hosp-ventilator': [0.5, 0.42, 1.0, 'Respirador (UTI)'],
  'hosp-ct': [1.9, 2.3, 1.6, 'Tomógrafo'], 'hosp-xray-arm': [0.6, 1.1, 1.8, 'Raio-X (braço em C)'],
  'hosp-morgue-wall': [2.4, 0.66, 2.0, 'Gavetas do necrotério', 'box'], 'hosp-lab-bench': [2.0, 0.66, 0.9, 'Bancada de laboratório'],
  'hosp-elevator': [1.9, 1.6, 2.3, 'Elevador'], 'hosp-canopy': [2.6, 5.4, 3.2, 'Cobertura da ambulância', 'none'],
  'hosp-helipad': [7.2, 7.2, 0, 'Heliponto', 'none'], 'hosp-spot-cone': [0.8, 0.8, 0, 'Feixe do foco', 'none'],
  'hosp-crash-cart': [0.56, 0.46, 1.0, 'Carrinho de emergência'],
  'hosp-sheet': [0.84, 1.1, 0, 'Lençol hospitalar', 'none'], 'hosp-crib': [0.7, 1.2, 0.6, 'Berço hospitalar', 'box'], 'hosp-toybox': [0.8, 0.5, 0.5, 'Caixa de brinquedos', 'box'],
};
