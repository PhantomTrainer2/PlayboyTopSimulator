// V7 (pacote W2c, item 16) — feirinhas: 17 tipos de barraca × 4 estilos (medieval, japonesa, moderna, fantasia).
// Cada barraca sai em TRÊS malhas fundidas com cor por vértice (armação, toldo, mercadoria no balcão) via CM/colored
// (kit3d.js): 3 desenhos por barraca, sem texturas e com o mesmo material de cor por vértice que o resto do jogo usa
// (nenhum programa de shader novo). A geometria fica em cache por tipo+estilo+cor, então as barracas iguais
// compartilham a mesma malha ("produtos repetidos" = uma geometria só). A mercadoria vem de places/stallGoods.js.
// Vendedor: é um token com npc.role 'vendor' (city.js/establishments.js), animado por mods/serviceAnims.js.
import * as THREE from 'three';
import { CM, grp, rng } from '../build/kit3d.js';
import { drawGoods, STALL_FRAME } from '../build/stallGoods3d.js';
import { registerPrimitive } from './primitives.js';
import { STALL_KINDS, STALL_ORDER, STALL_STYLES, stallParamsAt, stallGood } from '../places/stallGoods.js';

const PI = Math.PI;
const TOP = 0.91; // altura do tampo do balcão (topo da mercadoria)

/** Cores de cada estilo (armação, madeira escura, toldo [cor, alternada], toque de destaque). */
const STYLE = {
  medieval: { wood: '#7a5230', dark: '#4f3420', post: '#5a3c22', cloth: ['#b02a2a', '#efe6d2'], trim: '#c9a227', roof: null },
  japanese: { wood: '#4a3a2c', dark: '#2a211a', post: '#2e241c', cloth: ['#1f3a6b', '#f2efe6'], trim: '#8a2a20', roof: '#2e3034' },
  modern: { wood: '#c9ced4', dark: '#6c737b', post: '#8e959c', cloth: ['#1d4fa8', '#f4f4f2'], trim: '#ffd23f', roof: null },
  fantasy: { wood: '#3b2a52', dark: '#1f1733', post: '#2a1f3d', cloth: ['#2b6f6a', '#c9a227'], trim: '#7ff3ff', roof: null },
};
export const STALL_STYLE_IDS = Object.keys(STYLE);

/** Peça que não é um box/esfera: horizontal (cilindro deitado), guardada com userData.temp para o colored descartar. */
const tmp = g => { g.userData.temp = true; return g; };

/** Armação: postes, bancada, tampo, painel de trás, prateleira e vigas (+ detalhe de cada estilo). */
function frame(add, k, s, style) {
  for (const x of [-1.05, 1.05]) for (const z of [-0.4, 0.7]) k.box(0.08, z < 0 ? 2.5 : 2.2, 0.08, s.post, x, 0, z);
  k.box(2.2, 0.85, 0.9, s.wood, 0, 0, 0.3);            // bancada
  k.box(2.3, 0.06, 0.98, s.dark, 0, 0.85, 0.3);         // tampo
  k.box(2.2, 0.3, 0.04, s.dark, 0, 0.42, 0.77);         // friso da frente
  k.box(2.0, 1.25, 0.04, s.dark, 0, 0.91, -0.25);       // painel de trás
  k.box(2.0, 0.05, 0.3, s.wood, 0, 1.4, -0.2);          // prateleira de trás
  k.box(2.5, 0.07, 0.08, s.dark, 0, 2.3, -0.5);         // vigas
  k.box(2.5, 0.07, 0.08, s.dark, 0, 2.3, 0.85);
  if (style === 'japanese') {
    // cortinas noren (faixas alternadas) e lanternas vermelhas
    for (let i = 0; i < 3; i++) k.box(0.62, 0.42, 0.02, i % 2 ? s.cloth[1] : s.cloth[0], -0.66 + i * 0.66, 1.5, 0.82);
    for (const x of [-0.98, 0.98]) k.sph(0.12, '#c8382e', x, 2.05, 0.9, 1, 1.25, 1, 8, 6);
  } else if (style === 'modern') {
    k.box(2.0, 0.03, 0.03, s.trim, 0, 2.22, 0.9);          // fita de LED
    k.box(1.2, 0.22, 0.03, '#0b3d91', 0, 1.9, 0.88);       // placa
  } else if (style === 'fantasy') {
    for (const x of [-1.0, 1.0]) k.cone(0.06, 0.45, s.trim, x, TOP, -0.1, 6);   // cristais no balcão
    k.box(0.04, 0.9, 0.5, s.dark, -1.1, 1.3, 0.3); k.box(0.04, 0.9, 0.5, s.dark, 1.1, 1.3, 0.3);
  } else {
    k.box(1.1, 0.24, 0.04, s.trim, 0, 1.9, 0.8);           // placa de madeira
  }
}

/** Toldo: duas águas listradas (ou telhado escuro no Japão) e franja na frente. */
function canopy(add, k, s, color, style) {
  const n = 8, cw = 2.5 / n, a = 0.42;
  // V8 (D2, 5.2c): medieval/fantasia ganham pano desbotado (listras lavadas pelo sol) e barra recortada (dentes) na frente
  const old = style === 'medieval' || style === 'fantasy', fade = c => old ? fadeCloth(c) : c;
  for (let i = 0; i < n; i++) {
    const x = -1.25 + (i + 0.5) * cw, c = style === 'japanese' ? s.roof : fade(i % 2 ? s.cloth[1] : color);
    k.box(cw, 0.04, 1.7, c, x, 2.36, 0.42, 0, a, 0);
    k.box(cw, 0.04, 1.7, c, x, 2.36, -0.42, 0, -a, 0);
    if (old) {
      k.box(cw, 0.1, 0.03, c, x, 1.98, 1.2);
      k.cone(cw * 0.72, 0.13, fade(i % 2 ? color : s.cloth[1]), x, 1.85, 1.2, 4, PI, 0);   // dentes da barra
    } else k.box(cw, 0.22, 0.03, i % 2 ? color : s.cloth[1], x, 1.8, 1.2);   // franja
  }
  if (old) { k.box(2.55, 0.03, 0.03, '#5a3c22', 0, 2.0, 1.2); k.box(0.05, 0.28, 0.05, '#5a3c22', -1.25, 1.75, 1.2); k.box(0.05, 0.28, 0.05, '#5a3c22', 1.25, 1.75, 1.2); }
}
/** V8 (D2): cor desbotada (puxa para o bege do pano velho). */
const _fc = new THREE.Color(), _fb = new THREE.Color('#cdbf9c');
function fadeCloth(c) { return '#' + _fc.set(c).lerp(_fb, 0.28).getHexString(); }

// ---- mercadoria: cada tipo desenha os itens no balcão (posições em grade, sobre TOP)
const slot = i => [-0.9 + (i % 5) * 0.45, i < 5 ? 0.15 : 0.5];
function pile(k, R, x, z, n, r, cols) {
  for (let i = 0; i < n; i++) {
    const [dx, dz] = [(R() - 0.5) * r * 2, (R() - 0.5) * r * 2];
    k.sph(r, cols[i % cols.length], x + dx, TOP + r + Math.floor(i / 3) * r * 1.7, z + dz, 1, 1, 1, 8, 6);
  }
}
function crate(k, x, z, wood) { k.box(0.5, 0.16, 0.36, wood, x, TOP, z); }
function bottle(k, x, z, col) { k.cyl(0.05, 0.06, 0.22, col, x, TOP, z, 8); k.cyl(0.02, 0.02, 0.1, col, x, TOP + 0.22, z, 6); }
function bolt(add, x, y, z, r, len, col) { add(tmp(new THREE.CylinderGeometry(r, r, len, 8)), col, x, y, z, 0, 0, PI / 2); }
function stick(add, x, z, h, col) { add(tmp(new THREE.CylinderGeometry(0.008, 0.008, h, 4)), col, x, TOP + h / 2, z); }

/** Mercadoria por tipo: (add, k, R, s) — usa a mesma grade de posições (slot). */
const DRESS = {
  fruit(add, k, R, s) {
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i * 2); crate(k, x, z, s.wood); pile(k, R, x, z, 5, 0.07, ['#c8302a', '#d9572b']); }
    { const [x, z] = slot(2); crate(k, x, z, s.wood); pile(k, R, x, z, 4, 0.07, ['#e0c040', '#c9b030']); }
    for (let i = 3; i < 6; i++) { const [x, z] = slot(i + 1); k.sph(0.1, '#5f8f3a', x, TOP + 0.1, z, 1, 0.9, 1, 8, 6); }
    for (let i = 0; i < 4; i++) { const [x, z] = slot(i + 6); k.cone(0.035, 0.22, '#e8772a', x, TOP, z, 6, PI, 0); }
  },
  bread(add, k, R, s) {
    for (let i = 0; i < 4; i++) { const [x, z] = slot(i); k.sph(0.12, '#b8793c', x, TOP + 0.07, z, 1.4, 0.6, 1, 8, 6); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 5); k.cyl(0.13, 0.13, 0.1, '#e8c25a', x, TOP, z, 10); k.cyl(0.11, 0.11, 0.02, '#f0d880', x, TOP + 0.1, z, 10); }
    { const [x, z] = slot(8); k.lathe([[0.02, 0], [0.2, 0.02], [0.24, 0.12], [0.18, 0.1], [0, 0.05]], s.wood, x, TOP, z, 10); pile(k, R, x, z, 3, 0.05, ['#d9a25a']); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 9); k.cyl(0.1, 0.1, 0.5, '#8c6a3a', x, TOP, z, 8); }
  },
  fish(add, k, R, s) {
    k.box(2.0, 0.04, 0.6, '#dfeaf2', 0, TOP, 0.35);      // leito de gelo
    for (let i = 0; i < 4; i++) {
      const [x, z] = slot(i);
      k.sph(0.1, ['#8aa6b8', '#6f8fa3', '#9bb9c9', '#7e9bb0'][i], x, TOP + 0.07, z, 2, 0.55, 0.8, 8, 6);
      k.cone(0.05, 0.1, '#7e9bb0', x - 0.2, TOP + 0.06, z, 6, 0, PI / 2);
    }
    for (let i = 4; i < 7; i++) { const [x, z] = slot(i); k.sph(0.05, '#b8432a', x, TOP + 0.03, z, 1.2, 0.6, 1, 6, 4); }
  },
  butcher(add, k, R, s) {
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i); k.sph(0.13, '#d88a80', x, TOP + 0.13, z, 1.2, 1, 0.9, 8, 6); }
    k.box(0.5, 0.14, 0.4, '#8c3a34', 0.6, TOP, 0.35); k.box(0.4, 0.1, 0.3, '#a8483f', -0.5, TOP, 0.35);   // peças e bloco de corte
    for (let i = 0; i < 4; i++) { const [x, z] = slot(i + 6); add(tmp(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6)), '#8c2d2a', x, TOP + 0.1, z, 0, 0, PI / 2); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 2); k.box(0.2, 0.06, 0.12, '#e8b0a0', x, TOP, z); }
  },
  flowers(add, k, R, s) {
    const cols = ['#e0457b', '#f4f4f2', '#f2c230', '#b44fd0', '#e8703a'];
    for (let i = 0; i < 4; i++) {
      const [x, z] = slot(i * 2 % 5 + (i > 2 ? 5 : 0));
      k.cyl(0.14, 0.11, 0.2, '#8a6a4a', x, TOP, z, 10);
      for (let j = 0; j < 4; j++) { const dx = (j - 1.5) * 0.05; stick(add, x + dx, z, 0.36, '#4f7a3a'); k.sph(0.05, cols[(i + j) % cols.length], x + dx, TOP + 0.4, z, 1, 0.8, 1, 6, 4); }
    }
  },
  smith(add, k, R, s) {
    { const [x, z] = slot(0); k.box(0.36, 0.14, 0.18, '#4a4d52', x, TOP, z); k.box(0.46, 0.08, 0.22, '#3a3d42', x, TOP + 0.14, z); k.cone(0.05, 0.14, '#3a3d42', x + 0.28, TOP + 0.22, z, 6, 0, PI / 2); }
    { const [x, z] = slot(1); k.box(0.5, 0.03, 0.05, '#c9ced6', x, TOP + 0.02, z); k.box(0.12, 0.03, 0.08, '#8a6a2c', x - 0.28, TOP + 0.02, z); }
    { const [x, z] = slot(2); k.box(0.5, 0.03, 0.05, '#c9ced6', x, TOP + 0.04, z, 0.2); }
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i + 3); k.torus(0.07, 0.015, '#5a5d62', x, TOP + 0.015, z, PI / 2); }
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i + 6); k.box(0.12, 0.05, 0.05, '#3a3d42', x, TOP, z); }
    { const [x, z] = slot(9); k.box(0.2, 0.03, 0.2, '#5a4a3a', x, TOP, z); pile(k, R, x, z, 5, 0.02, ['#9aa3ab']); }
  },
  spices(add, k, R, s) {
    const cols = ['#b8452a', '#e8a020', '#8a5a2a', '#c0302a', '#d8b050'];
    for (let i = 0; i < 5; i++) { const [x, z] = slot(i); k.sph(0.13, '#8a6a3a', x, TOP + 0.1, z, 1, 0.8, 1, 8, 6); }
    for (let i = 0; i < 5; i++) { const [x, z] = slot(i + 5); k.cone(0.12, 0.08, cols[i], x, TOP, z, 8); }
  },
  toys(add, k, R, s) {
    { const [x, z] = slot(0); k.box(0.3, 0.1, 0.12, '#a06a3a', x, TOP + 0.08, z); k.box(0.08, 0.12, 0.06, '#a06a3a', x + 0.16, TOP + 0.16, z); }
    for (let i = 1; i < 3; i++) { const [x, z] = slot(i); k.cyl(0.05, 0.07, 0.16, '#e8c890', x, TOP, z, 8); k.sph(0.05, '#f2d2b0', x, TOP + 0.19, z, 1, 1, 1, 8, 6); }
    for (let i = 3; i < 5; i++) { const [x, z] = slot(i); k.cone(0.05, 0.1, '#c0402a', x, TOP, z, 8, PI, 0); }
    for (let i = 5; i < 8; i++) { const [x, z] = slot(i); k.sph(0.07, ['#e8d040', '#4a7ac0', '#c04a4a'][i % 3], x, TOP + 0.07, z, 1, 1, 1, 8, 6); }
  },
  wine(add, k, R, s) {
    for (let i = 0; i < 4; i++) { const [x, z] = slot(i); bottle(k, x, z, ['#2a4a2a', '#3a1a2a', '#4a2a10', '#2a3a4a'][i]); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 5); k.cyl(0.22, 0.2, 0.5, s.wood, x, TOP, z, 10); k.cyl(0.23, 0.23, 0.03, s.trim, x, TOP + 0.12, z, 10); k.cyl(0.23, 0.23, 0.03, s.trim, x, TOP + 0.38, z, 10); }
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i + 7); k.lathe([[0.001, 0], [0.07, 0.01], [0.04, 0.08], [0.02, 0.12]], '#c8c0a8', x, TOP, z, 8); }
  },
  pottery(add, k, R, s) {
    const J = [[0.001, 0], [0.12, 0.02], [0.16, 0.14], [0.1, 0.3], [0.12, 0.34], [0.001, 0.36]];
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i); k.lathe(J, '#b0583a', x, TOP, z, 10); }
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i + 3); k.lathe([[0.001, 0], [0.12, 0.02], [0.13, 0.08], [0.05, 0.02]], '#d8c0a0', x, TOP, z, 10); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 6); k.cyl(0.08, 0.07, 0.12, '#8a6a4a', x, TOP, z, 8); }
    { const [x, z] = slot(9); k.cyl(0.2, 0.2, 0.02, '#e8e0d0', x, TOP, z, 12); }
  },
  jeweler(add, k, R, s) {
    k.box(1.6, 0.02, 0.5, '#5a1a2a', 0, TOP, 0.35);      // veludo
    for (let i = 0; i < 4; i++) { const [x, z] = slot(i + 1); k.torus(0.04, 0.01, '#d8b25a', x, TOP + 0.03, z, PI / 2); }
    for (let i = 0; i < 4; i++) { const [x, z] = slot(i + 5); k.sph(0.03, ['#8a4fd0', '#4fd0c0', '#d04f6a', '#f0d040'][i], x, TOP + 0.03, z, 1, 1, 1, 6, 4); }
    { const [x, z] = slot(9); k.torus(0.07, 0.008, '#c8a040', x, TOP + 0.01, z, PI / 2); }
  },
  books(add, k, R, s) {
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i); for (let j = 0; j < 3; j++) k.box(0.3, 0.05, 0.22, ['#7a2a2a', '#2a4a7a', '#4a6a2a'][(i + j) % 3], x, TOP + j * 0.05, z, 0.1 * j); }
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i + 4); add(tmp(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6)), '#e8dcc0', x, TOP + 0.03, z, 0, 0, PI / 2); }
    { const [x, z] = slot(8); k.lathe([[0.001, 0], [0.05, 0.02], [0.05, 0.08], [0.02, 0.1]], '#1f1a18', x, TOP, z, 8); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 9); k.box(0.12, 0.005, 0.2, '#f2efe6', x, TOP, z, 0.2 * i); }
  },
  herbs(add, k, R, s) {
    for (let i = 0; i < 4; i++) { const [x, z] = slot(i); k.cone(0.07, 0.28, ['#4f7a3a', '#5f8f3a', '#3f6a2a'][i % 3], x, TOP, z, 6); }
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i + 5); k.sph(0.07, ['#7a3fb0', '#2a7ab0', '#b03a3a'][i], x, TOP + 0.07, z, 1, 1, 1, 8, 6); k.cyl(0.025, 0.025, 0.08, '#e8e0d0', x, TOP + 0.13, z, 6); }
    { const [x, z] = slot(8); k.lathe([[0.001, 0], [0.12, 0.02], [0.13, 0.1], [0.06, 0.12], [0.04, 0.1]], '#7a7a80', x, TOP, z, 10); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 9); k.cyl(0.04, 0.04, 0.2, '#8a6a3a', x, TOP, z, 6); }
  },
  cloth(add, k, R, s) {
    const cols = ['#7a1420', '#2a3f7a', '#3f6b2a', '#d8a93c', '#7a3f8a'];
    for (let i = 0; i < 5; i++) { const [x, z] = slot(i); bolt(add, x, TOP + 0.07, z, 0.07, 0.5, cols[i]); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 5); k.box(0.5, 0.06, 0.4, cols[(i + 2) % 5], x, TOP, z); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 7); k.box(0.5, 0.04, 0.4, ['#8a6a3a', '#c8b89a'][i], x, TOP, z); }
  },
  curio(add, k, R, s) {
    { const [x, z] = slot(0); k.sph(0.12, '#6fd6f0', x, TOP + 0.12, z, 1, 1, 1, 10, 8); k.cyl(0.07, 0.09, 0.06, '#3b2a52', x, TOP, z, 8); }
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i + 1); k.cyl(0.02, 0.02, 0.14, '#f2efe6', x, TOP, z, 6); }
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i + 4); k.box(0.12, 0.005, 0.2, '#e8dcc0', x, TOP + i * 0.006, z, 0.1 * i); }
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i + 7); add(tmp(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 6)), '#e8dcc0', x, TOP + 0.02, z, 0, 0, PI / 2); }
  },
  healer(add, k, R, s) {
    for (let i = 0; i < 4; i++) { const [x, z] = slot(i); k.cyl(0.03, 0.03, 0.12, '#7fd0c0', x, TOP, z, 6); k.cyl(0.02, 0.02, 0.04, '#e8e0d0', x, TOP + 0.12, z, 6); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 4); add(tmp(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 8)), '#f2efe6', x, TOP + 0.05, z, 0, 0, PI / 2); }
    { const [x, z] = slot(6); k.cyl(0.08, 0.08, 0.14, '#5f8f5a', x, TOP, z, 8); k.cyl(0.085, 0.085, 0.03, '#8a6a3a', x, TOP + 0.14, z, 8); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 8); k.cyl(0.05, 0.05, 0.1, '#e0a040', x, TOP, z, 8); }
  },
  exotic(add, k, R, s) {
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i); k.box(0.5, 0.04, 0.3, ['#c0306a', '#2a8a8a'][i], x, TOP, z); }
    for (let i = 0; i < 3; i++) { const [x, z] = slot(i + 2); k.cyl(0.07, 0.07, 0.12, '#2e6b4a', x, TOP, z, 8); k.cyl(0.075, 0.075, 0.02, '#c8a040', x, TOP + 0.12, z, 8); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 5); k.sph(0.05, '#e8a0c0', x, TOP + 0.05, z, 1, 1.4, 1, 6, 4); k.cyl(0.02, 0.02, 0.06, '#e8a0c0', x, TOP + 0.1, z, 6); }
    for (let i = 0; i < 2; i++) { const [x, z] = slot(i + 7); k.box(0.6, 0.02, 0.4, ['#7a2a4a', '#3a5a2a'][i], x, TOP, z); }
    { const [x, z] = slot(9); k.sph(0.06, '#c8a040', x, TOP + 0.06, z, 1, 1, 1, 6, 4); }
  },
};

/** Constrói a barraca (primitiva pack:market-stall): params.kind (tipo), params.style (estilo), params.color (toldo).
 *  Cada parte é uma malha cacheada por chave (kit3d.colored), então barracas iguais compartilham a geometria. */
export function buildStall(p = {}) {
  const style = STYLE[p.style] ? p.style : 'medieval';
  const kind = STALL_KINDS[p.kind] ? p.kind : 'fruit';
  const color = typeof p.color === 'string' && p.color ? p.color : STYLE[style].cloth[0];
  const g = grp();
  const s = STYLE[style];
  CM(g, 'stallFrame:' + style + ':' + color, (add, k) => frame(add, k, s, style), 0.9);
  CM(g, 'stallCanopy:' + style + ':' + color, (add, k) => canopy(add, k, s, color, style), 0.95);
  // V8 (D2, 5.2c): medieval e fantasia usam a mercadoria 3D rica (bancada inclinada, prateleira, pendurados, volumes no chão)
  if (style === 'medieval' || style === 'fantasy') CM(g, 'stallGoods3d:' + kind, (add, k) => drawGoods(k, add, kind, STALL_FRAME, STALL_ORDER.indexOf(kind) + 1), 0.7);
  else CM(g, 'stallGoods:' + kind + ':' + style, (add, k) => DRESS[kind](add, k, rng(STALL_ORDER.indexOf(kind) * 97 + 11), s), 0.7);
  g.userData.stall = { kind, style };
  return g;
}

/** Barraca sorteada pela posição (sem o gerador aleatório da cidade): para os geradores que só têm x/z. */
export function stallParamsFor(x, z, style = 'medieval', goodsText = '') { return stallParamsAt(x, z, style, goodsText); }

/** Um item de mercadoria na mão do jogador (primitiva pack:stall-good; params.kind, params.id). */
registerPrimitive('pack:stall-good', {
  label: 'Mercadoria de feira', category: 'Mercado', icon: '🧺', holdable: true, defaults: { kind: 'fruit', id: 'maca' },
  build: (params = {}) => {
    const kind = STALL_KINDS[params.kind] ? params.kind : 'fruit';
    const good = stallGood(kind, params.id) || STALL_KINDS[kind].goods[0];
    const g = grp();
    CM(g, 'stallGood:' + kind + ':' + good.id, (add, k) => { k.lathe([[0.001, 0], [0.13, 0.02], [0.13, 0.12], [0.05, 0.16], [0.001, 0.16]], '#8a6a3a', 0, 0, 0, 8); k.sph(0.06, '#c8a040', 0, 0.2, 0, 1, 1, 1, 6, 4); }, 0.8);
    return g;
  },
});

export { STALL_STYLES };
