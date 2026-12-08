// V7 (pacote W2g, item 25) — objetos da escola americana: vitrine de troféus, mural, bandeira, bancada de laboratório,
// microscópio, esqueleto, estação de informática, cavalete, piano, bateria, arquibancada, tabela de basquete, trave,
// ônibus escolar (caixa amarela: não há primitiva de ônibus), bicicletário, balcão de bandejas, mesa do refeitório,
// palco, placar, bebedouro, quadra e campo marcados. Cada objeto é uma malha fundida com cor por vértice (CM) = 1 desenho
// (a tela do computador e o vidro são materiais próprios, sem luz real). Registrado em mods/places.js → registerPlaces.
import * as THREE from 'three';
import { PI, geo, glass, grp, CM, M, glow, box, ctex, texMat } from '../build/kit3d.js';
import { GM, glowPlane } from '../build/glowKit.js'; // V8 (U-B): mostradores de relógio e placa institucional emissivos

export const SCHOOL_DEFS = {};
const def = (id, d) => { SCHOOL_DEFS[id] = d; };
const WOOD = '#6b4a2e', METAL = '#8a929b', BONE = '#e8e0c8';

def('sch-trophy-case', {
  label: 'Vitrine de troféus', category: 'Escola', icon: '🏆', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-trophy', (a, k) => {
      k.box(2.4, 2.0, 0.5, WOOD, 0, 0, 0);
      for (const y of [0.45, 0.95, 1.45]) k.box(2.3, 0.04, 0.42, '#3a2a1a', 0, y, 0.02);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
        if ((r + c) % 3 === 2) continue; // prateleira com espaços (troféus de tamanhos diferentes)
        const x = -1.0 + c * 0.4, y = [0.04, 0.5, 1.0, 1.5][r];
        k.cyl(0.06, 0.04, 0.06, '#c9a227', x, y, 0.06, 8);
        k.cyl(0.03, 0.06, 0.14 + (c % 2) * 0.06, '#d4af37', x, y + 0.06, 0.06, 8);
        k.sph(0.025, '#d4af37', x, y + 0.26, 0.06, 1, 1, 1, 6, 4);
      }
    }, 0.4, 0.5);
    M(g, box(2.3, 1.9, 0.02), glass('#cfe6ef', 0.2), 0, 1.0, 0.27); // vidro na frente
    return g;
  },
});

def('sch-mural', {
  label: 'Mural da escola', category: 'Escola', icon: '🎨', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    const tex = ctex('sch-mural', 512, 256, (c, w, h) => {
      c.fillStyle = '#f4efe2'; c.fillRect(0, 0, w, h);
      const cols = ['#e63946', '#f1c453', '#2a9d8f', '#1d3557', '#ff8fab', '#8ecae6'];
      for (let i = 0; i < 14; i++) { c.fillStyle = cols[i % cols.length]; c.beginPath(); c.arc(40 + ((i * 37) % (w - 80)), 40 + ((i * 53) % (h - 80)), 18 + (i % 4) * 8, 0, PI * 2); c.fill(); }
      c.fillStyle = '#1d3557'; c.font = 'bold 54px sans-serif'; c.textAlign = 'center'; c.fillText('JUNTOS SOMOS MAIS', w / 2, h / 2 + 18);
    });
    M(g, box(3.0, 1.8, 0.04), texMat('sch-mural', tex, {}), 0, 1.2, 0.02);
    CM(g, 'sch-mural-frame', (a, k) => {
      k.box(3.12, 0.06, 0.06, '#5a3a1f', 0, 2.1, 0.03); k.box(3.12, 0.06, 0.06, '#5a3a1f', 0, 0.24, 0.03);
      k.box(0.06, 1.92, 0.06, '#5a3a1f', -1.53, 0.24, 0.03); k.box(0.06, 1.92, 0.06, '#5a3a1f', 1.53, 0.24, 0.03);
    }, 0.6);
    return g;
  },
});

// bandeira americana em mastro (faixas e cantão azul); origem na base do mastro
def('sch-flag', {
  label: 'Mastro com bandeira', category: 'Escola', icon: '🇺🇸', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-flag', (a, k) => {
      k.cyl(0.05, 0.06, 6.2, METAL, 0, 0, 0, 8);
      k.sph(0.07, METAL, 0, 6.2, 0, 1, 1, 1, 8, 6);
      for (let s = 0; s < 7; s++) k.box(1.9, 0.11, 0.02, s % 2 ? '#ffffff' : '#c8102e', 0.95, 4.6 + s * 0.11, 0.03);
      k.box(0.85, 0.44, 0.03, '#1d3f8a', 0.45, 4.97, 0.035);
      for (let i = 0; i < 6; i++) k.sph(0.018, '#ffffff', 0.2 + (i % 3) * 0.2, 5.2 + Math.floor(i / 3) * 0.14, 0.05, 1, 1, 1, 4, 3);
    }, 0.8, 0.1);
    return g;
  },
});

def('sch-lab-bench', {
  label: 'Bancada de laboratório', category: 'Escola', icon: '🧪', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-labbench', (a, k) => {
      k.box(2.4, 0.05, 0.9, '#2e3136', 0, 0.9, 0);          // tampo preto (epóxi)
      k.box(2.3, 0.85, 0.8, '#8b6b4a', 0, 0.05, -0.02);     // armário
      for (const x of [-0.8, 0, 0.8]) k.box(0.74, 0.8, 0.02, '#6e5238', x, 0.07, 0.39); // portas
      k.box(0.5, 0.02, 0.36, '#b9c2c9', 0.6, 0.93, 0.02);   // cuba da pia
      k.cyl(0.015, 0.015, 0.3, '#c0c0c0', 0.6, 0.95, -0.22, 6); // torneira
      k.box(0.03, 0.03, 0.2, '#c0c0c0', 0.6, 1.2, -0.12);   // bico
      k.cyl(0.02, 0.02, 0.12, '#c0c0c0', -0.7, 0.95, -0.3, 6); // torneira de gás
    }, 0.6, 0.2);
    return g;
  },
});

// microscópio (pequeno, em cima da bancada: colocado com F.deco)
def('sch-microscope', {
  label: 'Microscópio', category: 'Escola', icon: '🔬', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-microscope', (a, k) => {
      k.box(0.16, 0.025, 0.2, '#2b2b2b', 0, 0, 0);
      k.box(0.04, 0.22, 0.04, '#2b2b2b', 0, 0.025, -0.06);
      k.cyl(0.03, 0.03, 0.14, '#222', 0, 0.22, 0.02, 8, PI / 2, 0);
    }, 0.4, 0.5);
    return g;
  },
});

def('sch-skeleton', {
  label: 'Esqueleto didático', category: 'Escola', icon: '💀', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-skeleton', (a, k) => {
      k.box(0.5, 0.03, 0.04, '#5b5b5b', 0, 0.02, -0.12);       // base do suporte
      k.rod([0, 0.02, -0.12], [0, 1.5, -0.12], 0.015, '#5b5b5b', 4);
      k.sph(0.11, BONE, 0, 1.72, 0, 1, 1.1, 1, 10, 8);          // crânio
      for (let i = 0; i < 7; i++) k.box(0.05, 0.05, 0.04, BONE, 0, 1.36 - i * 0.06, 0);   // coluna
      for (let i = 0; i < 4; i++) k.box(0.36 - i * 0.04, 0.02, 0.05, BONE, 0, 1.22 + i * 0.07, 0.02); // costelas
      k.box(0.22, 0.12, 0.08, BONE, 0, 0.98, 0);                // pelve
      for (const s of [-1, 1]) {
        k.rod([s * 0.2, 1.42, 0], [s * 0.32, 1.02, 0], 0.02, BONE, 4);   // braços
        k.rod([s * 0.08, 0.95, 0], [s * 0.1, 0.1, 0], 0.025, BONE, 4);   // pernas
      }
    }, 0.5, 0);
    return g;
  },
});

// estação de informática: mesa, monitor (tela voltada para o aluno), torre e cadeira. Origem no centro da estação.
def('sch-pc', {
  label: 'Estação de informática', category: 'Escola', icon: '💻', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-pc', (a, k) => {
      k.box(1.2, 0.04, 0.6, '#c9b08a', 0, 0.74, -0.25);       // tampo
      for (const x of [-0.55, 0.55]) k.box(0.04, 0.74, 0.5, '#444', x, 0, -0.25);
      k.box(0.5, 0.36, 0.03, '#1b1d21', 0, 0.78, -0.5);       // monitor
      k.box(0.1, 0.1, 0.1, '#333', 0, 0.78, -0.5);            // pé do monitor
      k.box(0.16, 0.36, 0.34, '#2a2d33', 0.45, 0.78, -0.2);   // torre
      k.box(0.44, 0.02, 0.16, '#2a2a2a', 0, 0.76, -0.2);      // teclado
      k.box(0.44, 0.06, 0.44, '#2f3640', 0, 0.45, 0.35);      // assento
      k.box(0.44, 0.45, 0.05, '#2f3640', 0, 0.5, 0.58);       // encosto
      k.cyl(0.03, 0.03, 0.42, '#444', 0, 0.03, 0.35, 6);
      k.cyl(0.22, 0.22, 0.03, '#444', 0, 0, 0.35, 10);
    }, 0.6, 0.2);
    M(g, geo('sch-screen', () => new THREE.PlaneGeometry(0.44, 0.26)), glow('#4cc9f0', 0.8, '#101820'), 0, 0.96, -0.483);
    return g;
  },
});

def('sch-easel', {
  label: 'Cavalete com tela', category: 'Escola', icon: '🖌️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-easel', (a, k) => {
      k.rod([0, 1.75, -0.25], [-0.35, 0.02, 0.2], 0.02, '#8a6440', 4);
      k.rod([0, 1.75, -0.25], [0.35, 0.02, 0.2], 0.02, '#8a6440', 4);
      k.rod([0, 1.75, -0.25], [0, 0.02, 0.3], 0.02, '#8a6440', 4);
      k.box(0.9, 0.9, 0.04, '#f4efe2', 0, 0.7, 0.0);          // tela
      k.box(0.5, 0.25, 0.05, '#2a9d8f', -0.15, 1.0, 0.03);    // pinceladas
      k.box(0.3, 0.2, 0.05, '#e63946', 0.2, 0.8, 0.03);
      k.box(0.7, 0.04, 0.12, '#8a6440', 0, 0.62, 0.1);        // bandeja
    }, 0.9);
    return g;
  },
});

def('sch-piano', {
  label: 'Piano vertical', category: 'Escola', icon: '🎹', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-piano', (a, k) => {
      k.box(1.5, 1.2, 0.6, '#111116', 0, 0.1, -0.1);          // corpo (de 0,1 m a 1,3 m)
      k.box(1.4, 0.04, 0.24, '#24242c', 0, 0.9, 0.3);         // tampo do teclado
      for (let i = 0; i < 20; i++) k.box(0.065, 0.02, 0.2, '#f0ece0', -0.65 + i * 0.065, 0.93, 0.32); // teclas brancas
      k.box(0.5, 0.08, 0.05, '#c9a227', 0, 0.02, 0.35);       // pedais
    }, 0.3, 0.2);
    return g;
  },
});

def('sch-drum-kit', {
  label: 'Bateria', category: 'Escola', icon: '🥁', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-drums', (a, k) => {
      k.cyl(0.3, 0.3, 0.4, '#b3262c', 0, 0.25, 0.0, 12);       // bumbo
      k.cyl(0.2, 0.2, 0.3, '#e7e7e7', -0.4, 0.8, 0.2, 10);      // tons
      k.cyl(0.22, 0.22, 0.3, '#e7e7e7', 0.4, 0.8, 0.2, 10);
      k.cyl(0.3, 0.3, 0.25, '#e7e7e7', 0, 0.65, -0.4, 10);     // surdo
      for (const x of [-0.7, 0.7]) k.cyl(0.25, 0.25, 0.02, '#d4af37', x, 1.1, -0.2, 10); // pratos
      k.cyl(0.2, 0.2, 0.08, '#222', 0, 0.45, 0.95, 10);        // banco
      k.cyl(0.05, 0.05, 0.45, '#222', 0, 0, 0.95, 6);
    }, 0.5, 0.3);
    return g;
  },
});

// arquibancada de 4 degraus; a plateia fica voltada para +Z (degrau baixo na frente)
def('sch-bleachers', {
  label: 'Arquibancada', category: 'Escola', icon: '🏟️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-bleachers', (a, k) => {
      for (let s = 0; s < 4; s++) k.box(6.0, 0.3 * (s + 1), 0.7, '#9aa0a6', 0, 0, 1.05 - s * 0.7);
      for (const x of [-2.8, 0, 2.8]) k.box(0.1, 1.2, 0.1, METAL, x, 0, -1.2);
      k.box(6.0, 0.04, 0.04, METAL, 0, 1.2, -1.2);
    }, 0.7, 0.3);
    return g;
  },
});

// tabela de basquete: poste, tabela, aro (aro em +Z)
def('sch-hoop', {
  label: 'Tabela de basquete', category: 'Escola', icon: '🏀', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-hoop', (a, k) => {
      k.box(0.8, 0.04, 0.8, '#555', 0, 0, -0.1);
      k.cyl(0.06, 0.06, 3.05, '#666', 0, 0, -0.1, 8);
      k.box(1.8, 1.05, 0.05, '#f4f4f4', 0, 2.6, -0.14);
      k.box(0.6, 0.45, 0.02, '#e63946', 0, 2.9, -0.11);
      k.torus(0.23, 0.02, '#e0572b', 0, 3.05, 0.42);
    }, 0.5, 0.3);
    return g;
  },
});

// trave de futebol americano (duas colunas de 6 m e travessa a 3,05 m); a abertura fica voltada para +Z
def('sch-goalpost', {
  label: 'Trave', category: 'Escola', icon: '🥅', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-goal', (a, k) => {
      for (const x of [-2.8, 2.8]) k.cyl(0.05, 0.05, 6, '#e8c547', x, 0, 0, 8);
      k.box(5.6, 0.08, 0.08, '#e8c547', 0, 3.0, 0);
      k.box(0.8, 0.04, 0.8, '#555', -2.8, 0, 0);
      k.box(0.8, 0.04, 0.8, '#555', 2.8, 0, 0);
    }, 0.5, 0.3);
    return g;
  },
});

// ônibus escolar amarelo (caixa com janelas e rodas); eixo longo = Z, frente em +Z. Estático.
def('sch-school-bus', {
  label: 'Ônibus escolar', category: 'Escola', icon: '🚌', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-bus', (a, k) => {
      k.box(2.5, 2.3, 9.2, '#ffc20e', 0, 0.55, 0);             // carroceria
      k.box(2.42, 0.1, 9.0, '#f0b000', 0, 2.85, 0);            // teto
      k.box(2.52, 0.12, 9.22, '#111', 0, 1.0, 0);             // faixa preta
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.box(0.02, 0.6, 0.9, '#1d2630', s * 1.255, 1.5, -3.8 + i * 1.4);
      k.box(2.3, 1.4, 0.9, '#f2b400', 0, 0.4, 4.6);           // capô
      k.box(2.0, 0.8, 0.05, '#1d2630', 0, 1.6, 5.06);         // para-brisa
      k.box(0.2, 0.12, 0.05, '#ff3b30', -0.8, 1.1, 5.07);     // luzes
      k.box(0.2, 0.12, 0.05, '#ff3b30', 0.8, 1.1, 5.07);
      for (const z of [-2.9, 2.9]) for (const x of [-1.25, 1.25]) k.cyl(0.42, 0.42, 0.3, '#111', x, 0.27, z, 12, 0, PI / 2);
      // V7 (W2g, 25): espelhos retrovisores, placa de "PARE" (braço lateral vermelho) e luzes de teto
      for (const s of [-1, 1]) { k.box(0.06, 0.5, 0.06, '#1d2630', s * 1.35, 1.9, 4.2); k.box(0.12, 0.45, 0.25, '#1d2630', s * 1.45, 1.9, 4.2); }
      k.box(0.08, 0.5, 0.5, '#d7261e', 1.3, 1.4, 0.2);         // braço de parada (lado direito, recolhido)
      k.box(0.1, 0.12, 0.12, '#ff3b30', 0, 3.0, 4.6);          // luz de emergência do teto
      k.box(0.08, 0.3, 0.9, '#f2f2f2', -1.27, 0.7, 2.4);       // lanterna traseira/porta de emergência (faixa branca)
    }, 0.6, 0.1);
    return g;
  },
});

// bicicletário: arcos de metal em fila (duas hastes e uma travessa cada)
def('sch-bike-rack', {
  label: 'Bicicletário', category: 'Escola', icon: '🚲', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-bikerack', (a, k) => {
      for (let i = 0; i < 4; i++) {
        const x = -1.05 + i * 0.7;
        k.box(0.03, 0.7, 0.03, METAL, x, 0, -0.25);
        k.box(0.03, 0.7, 0.03, METAL, x, 0, 0.25);
        k.box(0.03, 0.03, 0.53, METAL, x, 0.68, 0);
      }
    }, 0.5, 0.6);
    return g;
  },
});

// balcão de bandejas do refeitório (frente em +Z, com vidro de proteção)
def('sch-lunch-counter', {
  label: 'Balcão de bandejas', category: 'Escola', icon: '🍱', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-lunchc', (a, k) => {
      k.box(4.0, 0.92, 0.7, '#d7dce0', 0, 0, -0.1);
      k.box(4.1, 0.05, 0.85, '#8e959c', 0, 0.92, -0.05);
      for (let i = 0; i < 3; i++) k.box(0.9, 0.02, 0.5, '#c9a979', -1.2 + i * 1.2, 0.97, 0.0);
      k.box(4.0, 0.03, 0.03, METAL, 0, 1.5, 0.3);
    }, 0.5, 0.2);
    M(g, box(4.0, 0.5, 0.03), glass('#dfeef5', 0.25), 0, 1.25, 0.3);
    return g;
  },
});

// mesa longa do refeitório com dois bancos (um de cada lado)
def('sch-lunch-table', {
  label: 'Mesa do refeitório', category: 'Escola', icon: '🍽️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-lunchtbl', (a, k) => {
      k.box(3.2, 0.05, 0.8, '#b98f5f', 0, 0.74, 0);
      for (const z of [-0.7, 0.7]) k.box(3.2, 0.05, 0.3, '#b98f5f', 0, 0.42, z);
      for (const x of [-1.2, 1.2]) {
        for (const z of [-0.3, 0.3]) k.box(0.08, 0.74, 0.08, '#555', x, 0, z);
        for (const z of [-0.7, 0.7]) k.box(0.08, 0.42, 0.25, '#555', x, 0, z);
      }
    }, 0.7, 0.1);
    return g;
  },
});

// palco do auditório: plataforma com degrau na frente e cortina vermelha no fundo (origem no centro, 8 × 3 m)
def('sch-stage', {
  label: 'Palco', category: 'Escola', icon: '🎭', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-stage', (a, k) => {
      k.box(8.0, 0.6, 3.0, '#8a6440', 0, 0, 0);
      k.box(8.0, 0.05, 3.0, '#a77d52', 0, 0.6, 0);
      k.box(2.0, 0.3, 0.6, '#8a6440', 0, 0, 1.8);
      k.box(8.0, 3.0, 0.08, '#7a1424', 0, 0.6, -1.4);
      k.box(8.0, 0.4, 0.3, '#5a0f1c', 0, 3.2, -1.3);
    }, 0.8, 0);
    return g;
  },
});

def('sch-scoreboard', {
  label: 'Placar do ginásio', category: 'Escola', icon: '🔢', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-scoreboard', (a, k) => {
      k.box(2.2, 1.2, 0.1, '#111418', 0, 0.9, 0);
      for (const x of [-0.5, 0.5]) { k.box(0.8, 0.8, 0.02, '#0b0e12', x, 1.0, 0.06); k.box(0.5, 0.55, 0.03, '#ff3b30', x, 1.1, 0.075); }
      k.box(0.22, 0.4, 0.02, '#ffd23f', 0, 1.0, 0.07);
    }, 0.5, 0.2);
    return g;
  },
});

def('sch-water-fountain', {
  label: 'Bebedouro', category: 'Escola', icon: '🚰', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'sch-fountain', (a, k) => {
      k.box(0.45, 0.8, 0.35, '#e9ecef', 0, 0, 0);
      k.box(0.45, 0.04, 0.4, '#b8c0c8', 0, 0.8, 0.02);
      k.cyl(0.03, 0.03, 0.08, '#b8c0c8', 0, 0.82, 0.12, 6);
    }, 0.4, 0.1);
    return g;
  },
});

// quadra de basquete marcada (piso + linhas, aro no centro); w × d em metros, eixo longo = Z
def('sch-court', {
  label: 'Quadra de basquete (marcada)', category: 'Escola', icon: '🏀', collider: 'none', defaults: { w: 15, d: 28 },
  build: p => {
    const w = Math.max(4, Number(p.w) || 15), d = Math.max(6, Number(p.d) || 28);
    const g = grp();
    CM(g, 'sch-court' + w.toFixed(2) + 'x' + d.toFixed(2), (a, k) => {
      k.box(w, 0.01, d, '#c4703a', 0, 0, 0);
      const e = 0.04, y = 0.012;
      k.box(w, 0.005, e, '#ffffff', 0, y, -d / 2 + e / 2);
      k.box(w, 0.005, e, '#ffffff', 0, y, d / 2 - e / 2);
      k.box(e, 0.005, d, '#ffffff', -w / 2 + e / 2, y, 0);
      k.box(e, 0.005, d, '#ffffff', w / 2 - e / 2, y, 0);
      k.box(w, 0.005, e, '#ffffff', 0, y, 0);                  // linha do meio
      k.torus(Math.min(1.2, w / 6), 0.03, '#ffffff', 0, y, 0);  // círculo central
      for (const s of [-1, 1]) {
        const zl = s * (d / 2 - 2.9);
        k.box(e, 0.005, 5.8, '#ffffff', -2.45, y, zl);       // garrafão (laterais)
        k.box(e, 0.005, 5.8, '#ffffff', 2.45, y, zl);
        k.box(4.9, 0.005, e, '#ffffff', 0, y, s * (d / 2 - 5.8)); // linha do lance livre
      }
    });
    return g;
  },
});

// campo de futebol americano/futebol: grama com linhas de fundo, lateral, meio e marcas de jarda
def('sch-field', {
  label: 'Campo (grama e linhas)', category: 'Escola', icon: '🏈', collider: 'none', defaults: { w: 24, d: 42 },
  build: p => {
    const w = Math.max(10, Number(p.w) || 24), d = Math.max(20, Number(p.d) || 42);
    const g = grp();
    CM(g, 'sch-field' + w.toFixed(1) + 'x' + d.toFixed(1), (a, k) => {
      k.box(w, 0.01, d, '#3f8f3a', 0, 0, 0);
      const e = 0.08, y = 0.012;
      k.box(w, 0.005, e, '#ffffff', 0, y, -d / 2 + e / 2);
      k.box(w, 0.005, e, '#ffffff', 0, y, d / 2 - e / 2);
      k.box(e, 0.005, d, '#ffffff', -w / 2 + e / 2, y, 0);
      k.box(e, 0.005, d, '#ffffff', w / 2 - e / 2, y, 0);
      k.box(w, 0.005, e, '#ffffff', 0, y, 0);
      for (let z = -d / 2 + 5; z < d / 2 - 4; z += 5) k.box(w, 0.004, 0.05, '#e8f5e8', 0, y, z);
    });
    return g;
  },
});

// V8 (U-B, 6.2/2) — torre do relógio: fuste de tijolo terracota, 4 mostradores EMISSIVOS (bloom à noite), ponteiros, cumeeira
// piramidal, cata-vento. Origem: centro da base, no teto (y = topo da laje).
def('sch-clock-tower', {
  label: 'Torre do relógio', category: 'Escola', icon: '🕰️', collider: 'none', defaults: { h: 4.6 },
  build: p => {
    const g = grp(), H = Math.max(3, +p.h || 4.6), c = '#b5573b', trim = '#e4d9c3';
    CM(g, 'sch-ctower' + H, (add, k) => {
      k.box(3.0, H, 3.0, c, 0, 0, 0); k.box(3.3, 0.22, 3.3, trim, 0, H, 0); k.box(3.2, 0.14, 3.2, trim, 0, 0.5, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.3, H, 0.3, '#a24a31', sx * 1.45, 0, sz * 1.45);
      add(new THREE.ConeGeometry(2.35, 2.3, 4).rotateY(PI / 4), '#4f5a66', 0, H + 0.22 + 1.15, 0, 0, 0, 0, 1, 1, 1);
      k.cyl(0.03, 0.03, 0.9, '#2b2f33', 0, H + 2.5, 0, 6); k.box(0.5, 0.05, 0.05, '#2b2f33', 0, H + 3.0, 0); k.sph(0.07, '#d8a93c', 0, H + 3.4, 0, 1, 1, 1, 6, 4);
      for (const [rx, rz, ry] of [[0, 1, 0], [0, -1, PI], [1, 0, PI / 2], [-1, 0, -PI / 2]]) { // ponteiros às 10h10
        const px = rx * 1.62, pz = rz * 1.62, y = H * 0.62; // ponteiros e mostrador à frente do aro (o disco escuro cobria o mostrador)
        add(new THREE.BoxGeometry(0.07, 0.62, 0.04), '#14181c', px, y + 0.28, pz, 0, ry, -0.5, 1, 1, 1); add(new THREE.BoxGeometry(0.06, 0.45, 0.04), '#14181c', px, y + 0.18, pz, 0, ry, 0.9, 1, 1, 1);
        add(new THREE.CylinderGeometry(1.0, 1.0, 0.06, 28), '#14181c', rx * 1.52, y, rz * 1.52, rx ? 0 : PI / 2, 0, rx ? PI / 2 : 0, 1, 1, 1); // aro
      }
    }, 0.8, 0.1);
    const tex = ctex('sch-clockface', 256, 256, (cx, w, h) => {
      cx.fillStyle = '#fff6dc'; cx.fillRect(0, 0, w, h);
      cx.strokeStyle = '#2b2f33'; cx.fillStyle = '#2b2f33'; cx.lineWidth = 8; cx.beginPath(); cx.arc(w / 2, h / 2, w / 2 - 8, 0, PI * 2); cx.stroke();
      cx.font = 'bold 34px serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      for (let i = 1; i <= 12; i++) { const a = i / 12 * PI * 2 - PI / 2; cx.fillText(String(i), w / 2 + Math.cos(a) * 92, h / 2 + Math.sin(a) * 92); }
    });
    const y = H * 0.62;
    for (const [rx, rz, ry] of [[0, 1, 0], [0, -1, PI], [1, 0, PI / 2], [-1, 0, -PI / 2]]) {
      const m = glowPlane(g, 1.8, 1.8, tex, 2.8, rx * 1.585, y, rz * 1.585); m.rotation.y = ry;
    }
    return g;
  },
});
// V8 (U-B, 6.2/2) — placa institucional do portão: dois pilares de tijolo com a placa azul-marinho emissiva (nome da escola).
def('sch-gate-sign', {
  label: 'Portão com placa da escola', category: 'Escola', icon: '🏫', collider: 'none', defaults: { text: 'ESCOLA', w: 5.4 },
  build: p => {
    const g = grp(), w = Math.max(3, +p.w || 5.4), text = String(p.text || 'ESCOLA').slice(0, 22);
    CM(g, 'sch-gate' + w, (add, k) => {
      for (const sx of [-1, 1]) { k.box(0.7, 2.6, 0.7, '#a24a31', sx * (w / 2 - 0.35), 0, 0); k.box(0.86, 0.16, 0.86, '#e4d9c3', sx * (w / 2 - 0.35), 2.6, 0); k.sph(0.16, '#e4d9c3', sx * (w / 2 - 0.35), 2.86, 0, 1, 1, 1, 8, 6); }
      k.box(w - 1.4, 0.14, 0.14, '#1c1d20', 0, 2.3, 0); k.box(w - 1.4, 0.2, 0.1, '#1c1d20', 0, 0.1, 0);
    }, 0.8);
    const tex = ctex('sch-gatesign:' + text, 512, 96, (c, tw, th) => { c.fillStyle = '#1d3557'; c.fillRect(0, 0, tw, th); c.strokeStyle = '#ffd23f'; c.lineWidth = 6; c.strokeRect(6, 6, tw - 12, th - 12); c.fillStyle = '#ffd23f'; c.font = 'bold 54px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, tw / 2, th / 2 + 3, tw - 40); });
    glowPlane(g, w - 1.5, 0.55, tex, 2.6, 0, 2.62, 0.02);
    return g;
  },
});
