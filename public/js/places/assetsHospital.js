// V7 (pacote W2f, item 30) — objetos novos do hospital: TV de sala de espera, respirador de UTI, tomógrafo, braço de
// raio-X, gaveteiro do necrotério, bancada de laboratório, elevador, cobertura da ambulância, heliponto no telhado,
// cone de luz do foco cirúrgico (só desenho, sem luz real) e carrinho de emergência. Cada um é UMA malha fundida com
// cor por vértice (CM) = 1 desenho. Registrado em mods/places.js (registerPlaces) e com a ocupação em build/hospital.js.
import * as THREE from 'three';
import { PI, grp, CM, M, mat, box, cyl } from '../build/kit3d.js';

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

/** Tomógrafo: anel (gantry) com abertura escura e mesa de exame estreita na frente. */
def('hosp-ct', {
  label: 'Tomógrafo', category: 'Hospital', icon: '🧲', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-hospct', (a, k) => {
      k.box(1.9, 0.4, 1.4, '#e9ecef', 0, 0.0, -0.3);
      k.cyl(0.95, 0.95, 0.5, '#e9ecef', 0, 0.9, -0.3, 24, PI / 2, 0);
      k.cyl(0.62, 0.62, 0.52, '#23272d', 0, 0.9, -0.3, 24, PI / 2, 0);
      k.box(0.2, 0.25, 0.3, '#4fa9c9', 0.9, 0.5, -0.3);
      k.box(1.7, 0.1, 0.5, '#c5cad0', 0, 0.36, 0.95);
      k.box(0.6, 0.08, 1.9, '#dfe5e8', 0, 0.42, 0.95);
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

export const HOSP_FOOTPRINTS = {
  'hosp-tv': [1.2, 0.1, 0, 'TV de sala de espera', 'none'], 'hosp-ventilator': [0.5, 0.42, 1.0, 'Respirador (UTI)'],
  'hosp-ct': [1.9, 2.3, 1.6, 'Tomógrafo'], 'hosp-xray-arm': [0.6, 1.1, 1.8, 'Raio-X (braço em C)'],
  'hosp-morgue-wall': [2.4, 0.66, 2.0, 'Gavetas do necrotério', 'box'], 'hosp-lab-bench': [2.0, 0.66, 0.9, 'Bancada de laboratório'],
  'hosp-elevator': [1.9, 1.6, 2.3, 'Elevador'], 'hosp-canopy': [2.6, 5.4, 3.2, 'Cobertura da ambulância', 'none'],
  'hosp-helipad': [7.2, 7.2, 0, 'Heliponto', 'none'], 'hosp-spot-cone': [0.8, 0.8, 0, 'Feixe do foco', 'none'],
  'hosp-crash-cart': [0.56, 0.46, 1.0, 'Carrinho de emergência'],
  'hosp-sheet': [0.84, 1.1, 0, 'Lençol hospitalar', 'none'], 'hosp-crib': [0.7, 1.2, 0.6, 'Berço hospitalar', 'box'], 'hosp-toybox': [0.8, 0.5, 0.5, 'Caixa de brinquedos', 'box'],
};
