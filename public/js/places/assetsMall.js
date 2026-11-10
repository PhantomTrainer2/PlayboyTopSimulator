// V7 (pacote W2a, item 33) — objetos do shopping: fileira de poltronas de cinema (UMA malha por fileira), tela de cinema
// (material emissivo, sem luz real) e um conjunto de academia (duas esteiras, banco e rack de anilhas). Cada objeto é
// uma malha fundida com cor por vértice (CM) = 1 desenho; registrado em mods/places.js → registerPlaces.
import * as THREE from 'three';
import { PI, geo, glass, grp, CM, M, mat, std, glow } from '../build/kit3d.js';

export const MALL_DEFS = {};
const def = (id, d) => { MALL_DEFS[id] = d; };

const SEAT = '#7a1c24', SEAT_DARK = '#4e1116', ARM = '#2b2b2f';

/** Fileira de poltronas (params.rows × params.cols), encosto e braços; origem = centro da fileira, de frente para +Z. */
def('cinema-rows', {
  label: 'Poltronas de cinema (fileiras)', category: 'Cinema', icon: '💺', collider: 'box',
  defaults: { rows: 3, cols: 7 },
  build: p => {
    const rows = Math.max(1, Math.min(5, Math.round(Number(p.rows) || 3)));
    const cols = Math.max(2, Math.min(12, Math.round(Number(p.cols) || 7)));
    const pitch = 0.62, rowPitch = 0.92;
    const g = grp();
    CM(g, 'pp-cinemarows' + rows + 'x' + cols, (a, k) => {
      for (let r = 0; r < rows; r++) {
        const z = (r - (rows - 1) / 2) * rowPitch;
        const lift = r * 0.2; // degraus da plateia: cada fileira um pouco mais alta
        for (let c = 0; c < cols; c++) {
          const x = (c - (cols - 1) / 2) * pitch;
          k.box(0.5, 0.1, 0.5, SEAT, x, 0.44 + lift, z);            // assento
          k.box(0.5, 0.5, 0.08, SEAT_DARK, x, 0.72 + lift, z - 0.21); // encosto
          k.box(0.06, 0.2, 0.46, ARM, x - 0.28, 0.6 + lift, z);     // braço esquerdo
          k.box(0.06, 0.2, 0.46, ARM, x + 0.28, 0.6 + lift, z);     // braço direito
        }
      }
    }, 0.7);
    return g;
  },
});

/** Tela de cinema: painel escuro com moldura e brilho fraco (material emissivo, sem luz real). */
def('cinema-screen', {
  label: 'Tela de cinema', category: 'Cinema', icon: '🎬', collider: 'none',
  defaults: { w: 6.4, h: 3.4 },
  build: p => {
    const w = Math.max(2, Number(p.w) || 6.4), h = Math.max(1.2, Number(p.h) || 3.4);
    const g = grp();
    CM(g, 'pp-cinemascreen' + w + 'x' + h, (a, k) => {
      k.box(w + 0.3, h + 0.3, 0.12, '#141418', 0, 1.2 + h / 2, 0);   // moldura
      k.box(w, h, 0.04, '#1b1f2a', 0, 1.2 + h / 2, 0.05);            // tela apagada
    }, 0.9);
    M(g, geo('pp-cinemaglow' + w + 'x' + h, () => new THREE.PlaneGeometry(w * 0.92, h * 0.92)), glow('#9fb8ff', 0.5, '#0b0d14'), 0, 1.2 + h / 2, 0.075).castShadow = false;
    return g;
  },
});

/** Conjunto de academia: duas esteiras, banco de supino e rack de anilhas (1 malha de cor + 1 de metal). */
def('gym-cluster', {
  label: 'Aparelhos de academia', category: 'Academia', icon: '🏋️', collider: 'box',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-gymcluster', (a, k) => {
      for (const x of [-0.8, 0.8]) {                                  // esteiras
        k.box(0.8, 0.12, 1.5, '#2a2d33', x, 0.22, 0);
        k.box(0.7, 0.04, 1.3, '#101216', x, 0.3, 0);
        k.box(0.06, 1.1, 0.06, '#c9ccd1', x - 0.34, 0.8, -0.62);
        k.box(0.06, 1.1, 0.06, '#c9ccd1', x + 0.34, 0.8, -0.62);
        k.box(0.8, 0.06, 0.12, '#1d1f24', x, 1.36, -0.62);
      }
      k.box(0.5, 0.14, 1.2, '#3a3d44', 0, 0.42, 1.0);                 // banco de supino
      k.box(0.12, 0.42, 0.12, '#55595f', 0, 0.2, 1.4);
      k.box(1.1, 0.5, 0.4, '#2d3036', 0, 0.25, -1.3);                 // rack de anilhas
      for (let i = 0; i < 5; i++) k.cyl(0.14, 0.14, 0.06, ['#c0392b', '#2980b9', '#27ae60', '#f1c40f', '#7f8c8d'][i], -0.4 + i * 0.2, 0.62, -1.3, 10);
    }, 0.6);
    return g;
  },
});

/** Tabela de cardápio (fast food paródia): painel iluminado com fotos de lanches em cores. */
def('menu-board', {
  label: 'Quadro de cardápio', category: 'Praça', icon: '📋', collider: 'none',
  defaults: { w: 1.8, h: 1.2 },
  build: p => {
    const w = Number(p.w) || 1.8, h = Number(p.h) || 1.2;
    const g = grp();
    CM(g, 'pp-menuboard' + w + 'x' + h, (a, k) => {
      k.box(w + 0.1, h + 0.1, 0.06, '#1d1f22', 0, 0, 0);
      for (let i = 0; i < 4; i++) k.box(w * 0.7, 0.1, 0.02, ['#ffd23f', '#ff6b35', '#7bd389', '#ffffff'][i], -w * 0.08, h * 0.32 - i * h * 0.22, 0.04);
      k.box(w * 0.18, h * 0.6, 0.02, '#e63946', w * 0.38, 0, 0.04);
    }, 0.5);
    return g;
  },
});
