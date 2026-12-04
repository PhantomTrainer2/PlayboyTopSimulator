// V8 (P-WAR, 4.2) — estátuas das 5 facções de guerra (Vanguarda do Bastion, Enxame Quitinoso, Legião do Sepulcro, Horda da Sucata,
// Renegados do Abismo) + monólito flutuante. Mesmo método de assetStatues.js (builder `B` de malha com cor por vértice, 1 desenho);
// aqui só dados e figuras: assetStatues.js importa daqui e registra tipos e materiais. Nenhum programa novo: o material é o mesmo
// MeshStandardMaterial com cor por vértice, só muda rugosidade/metal (cobalto 0,45; ouro envelhecido; quitina 0,25 — a PBR aplica de verdade).
const PI = Math.PI;

const BASE = {
  skin: '#6f7f4a', cloth: '#555', cloth2: '#444', accent: '#777', accent2: '#888', trim: '#b8a06a', metal: '#7d7f84', hair: '#222', dark: '#1b1c20', stone: '#555',
  base: '#4a4843', base2: '#3d3b37', base3: '#58554f', gold: '#b8a06a', wood: '#5d4329', wing: '#555', water: '#4d7568', mouth: '#2a1a14', white: '#cfcabb', eye: '#111',
  gem: '#5f9fb0', lens: '#ff2a2a', neon: '#39ff14', bone: '#d8d0b8', rust: '#7a4a2a',
};
const pal = o => ({ ...BASE, ...o });

/** Materiais novos (paleta + PBR + desgaste). cobalto 0,45 / ouro envelhecido (metal 0,9, rug. 0,3 → no mesmo material: metal 0,65) etc. */
export const WAR_MATERIALS = {
  cobalt: { pal: pal({ cloth: '#1a3a7a', cloth2: '#142c5e', accent: '#1a3a7a', accent2: '#2a52a8', trim: '#b8933c', gold: '#b8933c', metal: '#9aa3b0', dark: '#101216', skin: '#1a3a7a', wing: '#b8933c', lens: '#ff2a2a' }), rough: 0.45, metal: 0.65, weather: { dirt: 0.15, crack: 0, moss: 0 } },
  blackmetal: { pal: pal({ cloth: '#1c1d22', cloth2: '#24262c', accent: '#2c2f36', trim: '#3a3d46', metal: '#34373f', dark: '#0c0d10', skin: '#1c1d22', bone: '#3a3d46', neon: '#39ff14', eye: '#39ff14' }), rough: 0.5, metal: 0.8, weather: { dirt: 0.25, crack: 0.1, moss: 0 } },
  rust: { pal: pal({ cloth: '#7a4a2a', cloth2: '#5e4a36', accent: '#8a5a30', trim: '#9a6a3a', metal: '#6a6660', dark: '#241c16', skin: '#5f7f4a', bone: '#d8d0b8', neon: '#ff7a1a', rust: '#8a4a22', white: '#cfcabb' }), rough: 0.85, metal: 0.4, weather: { dirt: 0.5, crack: 0.2, moss: 0.2 } },
  chitin: { pal: pal({ cloth: '#2c3a2a', cloth2: '#33283f', accent: '#3a2e20', trim: '#9aff6a', metal: '#2c3a2a', dark: '#0e140e', skin: '#2c3a2a', bone: '#c8d8a0', neon: '#9aff6a', eye: '#9aff6a', base: '#43403a' }), rough: 0.25, metal: 0.1, weather: { dirt: 0.1, crack: 0, moss: 0 } },
  abyss: { pal: pal({ cloth: '#5a3c1e', cloth2: '#3a2a18', accent: '#7a5428', trim: '#c09a52', metal: '#8a6636', dark: '#17110a', skin: '#2a2024', bone: '#2a2024', neon: '#ff6a1a', eye: '#ff6a1a', gold: '#c09a52' }), rough: 0.45, metal: 0.6, weather: { dirt: 0.2, crack: 0.05, moss: 0 } },
};

/** Corpo de armadura pesada (pernas, tronco, ombreiras, braços, cabeça). Coordenadas: pés em y = 0. */
function armored(B, o = {}) {
  const hy = 0.95, wd = o.wd ?? 1, th = o.thick ?? 1, hn = o.hunch ?? 0;
  const zf = y => hn * Math.max(0, y - hy);
  const cl = o.cloth ?? 'cloth', c2 = o.cloth2 ?? 'cloth2', tr = o.trim ?? 'trim', jt = o.joint ?? 'dark';
  for (const s of [-1, 1]) {
    const x = s * 0.13 * wd;
    B.sweep([[x, hy, 0], [x, 0.5, 0.04], [x, 0.1, 0]], [0.12 * th, 0.095 * th, 0.075 * th], [0.12 * th, 0.095 * th, 0.075 * th], c2, { seg: 8 });
    B.box(0.17 * th, 0.1, 0.3, [x, 0.05, 0.06], jt);
    B.sph(0.1 * th, [x, 0.5, 0.07], tr, { w: 6, h: 5 });
  }
  if (!o.noTorso) {
    B.sweep([[0, hy - 0.05, 0], [0, hy + 0.22, zf(hy + 0.22)], [0, hy + 0.44, zf(hy + 0.44)], [0, hy + 0.52, zf(hy + 0.52)]], [0.17 * wd, 0.2 * wd, 0.3 * wd, 0.3 * wd], [0.12, 0.14, 0.17, 0.15], cl, { seg: 10, cap: true });
    B.box(0.34 * wd, 0.05, 0.22, [0, hy - 0.02, 0], jt);
  }
  B.sweep([[0, hy + 0.5, zf(hy + 0.5)], [0, hy + 0.62, zf(hy + 0.62)]], [0.08 * th, 0.07 * th], [0.08 * th, 0.07 * th], jt, { seg: 6 });
  const arms = o.arms ?? { L: { e: [-0.4, 1.2, 0.1], h: [-0.38, 1.0, 0.2] }, R: { e: [0.4, 1.2, 0.1], h: [0.38, 1.0, 0.2] } };
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? -1 : 1, sh = [sg * 0.3 * wd, hy + 0.47, zf(hy + 0.47)], { e, h } = arms[s];
    B.sweep([sh, e, h], [0.06 * th, 0.052 * th, 0.045 * th], [0.06 * th, 0.052 * th, 0.045 * th], o.sleeve ?? c2, { seg: 6 });
    B.sph(0.06 * th, e, jt, { w: 6, h: 5 });
    B.sph(0.055 * th, h, o.fist ?? jt, { w: 6, h: 5 });
    const pad = (s === 'L' ? o.padL : o.padR) ?? o.pad ?? 0.17;
    if (pad > 0) {
      B.sph(pad, [sh[0] + sg * 0.02, sh[1] + 0.02, sh[2]], o.padC ?? c2, { w: 10, h: 7, th: [0, 1.7], s: [1.15, 0.8, 1] });
      B.tor(pad * 0.93, 0.014, [sh[0] + sg * 0.02, sh[1] - 0.005, sh[2]], tr, { r: [PI / 2, 0, 0], seg: 14, s: [1.15, 1, 0.85] }); // friso
    }
  }
  const hc = [0, hy + 0.71, zf(hy + 0.71) + 0.03];
  if (o.head) o.head(B, hc);
}

// ---- cabeças
const vgHelm = (B, [x, y, z]) => {
  B.sph(0.16, [x, y, z], 'cloth', { w: 12, h: 9, s: [0.95, 1.1, 1.05] });
  B.box(0.22, 0.075, 0.07, [x, y + 0.02, z + 0.12], 'dark');                                   // viseira angular
  for (const s of [-1, 1]) B.box(0.05, 0.03, 0.02, [x + s * 0.055, y + 0.025, z + 0.16], 'lens'); // lentes vermelhas
  for (let k = -1; k <= 1; k++) B.box(0.012, 0.06, 0.02, [x + k * 0.04, y - 0.06, z + 0.15], 'dark'); // grade frontal
  B.box(0.03, 0.06, 0.26, [x, y + 0.16, z - 0.02], 'trim');                                      // crista
  for (const s of [-1, 1]) B.box(0.05, 0.12, 0.12, [x + s * 0.15, y - 0.02, z + 0.02], 'cloth2');
};
const scHelm = (B, [x, y, z]) => {
  B.sph(0.15, [x, y - 0.01, z], 'skin', { w: 10, h: 8, s: [1, 1.05, 1] });
  B.cyl(0.14, 0.16, 0.12, [x, y + 0.1, z], 'cloth2', { seg: 10 });                                // capacete de panela
  B.cone(0.04, 0.1, [x, y + 0.21, z], 'metal', { seg: 5 });
  for (const s of [-1, 1]) {
    B.sph(0.014, [x + s * 0.05, y + 0.0, z + 0.14], 'neon', { w: 5, h: 4 });
    B.cone(0.025, 0.1, [x + s * 0.06, y - 0.08, z + 0.13], 'bone', { seg: 5, r: [-0.3, 0, 0] }); // presas
    B.sph(0.02, [x + s * 0.12, y + 0.1, z + 0.05], 'rust', { w: 5, h: 4 });                       // rebites
  }
};
const rnHelm = (B, [x, y, z]) => {
  B.sph(0.14, [x, y, z], 'skin', { w: 10, h: 8, s: [0.95, 1.1, 1] });
  B.box(0.16, 0.05, 0.05, [x, y - 0.02, z + 0.12], 'dark');
  for (const s of [-1, 1]) {
    B.sph(0.014, [x + s * 0.045, y + 0.0, z + 0.135], 'neon', { w: 5, h: 4 });
    B.sweep([[x + s * 0.1, y + 0.1, z], [x + s * 0.22, y + 0.2, z - 0.02], [x + s * 0.3, y + 0.36, z + 0.02]], [0.04, 0.03, 0.006], [0.04, 0.03, 0.006], 'bone', { seg: 6 }); // chifres
    B.cone(0.018, 0.09, [x + s * 0.13, y - 0.02, z - 0.02], 'trim', { seg: 4, r: [0, 0, s * -1.2] });
  }
  B.cone(0.025, 0.1, [x, y + 0.17, z - 0.03], 'trim', { seg: 4 });
};
const sepSkull = (B, [x, y, z]) => {
  B.sph(0.13, [x, y, z], 'metal', { w: 10, h: 8, s: [0.9, 1.05, 1] });
  B.box(0.1, 0.06, 0.1, [x, y - 0.1, z + 0.04], 'dark');
  for (const s of [-1, 1]) B.sph(0.026, [x + s * 0.045, y + 0.005, z + 0.11], 'neon', { w: 6, h: 5 });
  B.box(0.02, 0.05, 0.22, [x, y + 0.14, z - 0.02], 'cloth2');
};

/** Tipos de estátua das facções (mesma forma de KINDS em assetStatues.js: label/base/w/h/fig; `fs` = escala da figura). */
export const WAR_KINDS = {
  vg_warrior: {
    label: 'Vanguarda do Bastion', base: 'square', w: 1.1, h: 0.7, fs: 1.25, mat: 'cobalt', fig(B) {
      armored(B, {
        wd: 1.15, thick: 1.15, pad: 0.22, padC: 'cloth', trim: 'trim', head: vgHelm,
        arms: { L: { e: [-0.42, 1.25, 0.12], h: [-0.4, 1.08, 0.3] }, R: { e: [0.4, 1.2, 0.1], h: [0.34, 1.04, 0.36] } },
      });
      // peitoral com espada alada (asas + lâmina + estrela)
      for (const s of [-1, 1]) B.box(0.16, 0.025, 0.02, [s * 0.1, 1.38, 0.2], 'gold', { r: [0, 0, s * 0.35] });
      B.box(0.03, 0.2, 0.02, [0, 1.32, 0.205], 'gold');
      B.sph(0.026, [0, 1.46, 0.21], 'gold', { w: 6, h: 5 });
      // mochila com reator e dois escapes esféricos
      B.cyl(0.14, 0.14, 0.28, [0, 1.3, -0.27], 'cloth2', { seg: 10, r: [PI / 2, 0, 0] });
      for (const s of [-1, 1]) { B.sph(0.085, [s * 0.15, 1.52, -0.3], 'metal', { w: 8, h: 6 }); B.sph(0.04, [s * 0.15, 1.52, -0.36], 'lens', { w: 5, h: 4 }); }
      // pergaminhos do juramento (fitas com selo de cera vermelho)
      for (const s of [-1, 1]) { B.box(0.035, 0.16, 0.012, [s * 0.1, 0.98, 0.17], 'white'); B.sph(0.016, [s * 0.1, 0.9, 0.178], 'lens', { w: 5, h: 4 }); }
      // fuzil industrial pesado (mão direita) e escudo-torre (esquerda)
      B.box(0.09, 0.12, 0.7, [0.34, 1.05, 0.55], 'dark'); B.cyl(0.025, 0.025, 0.36, [0.34, 1.07, 1.0], 'metal', { r: [PI / 2, 0, 0], seg: 6 });
      B.box(0.5, 0.95, 0.07, [-0.52, 1.0, 0.34], 'cloth'); B.box(0.54, 0.05, 0.09, [-0.52, 1.5, 0.34], 'trim');
      B.box(0.06, 0.3, 0.09, [-0.52, 1.0, 0.345], 'gold');
    },
  },
  enx_creature: {
    label: 'Enxame Quitinoso', base: 'square', w: 1.2, d: 2.0, h: 0.6, mat: 'chitin', fig(B) {
      const Z = z => z - 0.25;
      B.sweep([[0, 0.62, Z(-0.7)], [0, 0.66, Z(-0.2)], [0, 0.7, Z(0.25)]], [0.18, 0.26, 0.22], [0.16, 0.22, 0.2], 'cloth', { seg: 10, cap: true });        // abdômen
      B.sweep([[0, 0.72, Z(0.2)], [0, 0.88, Z(0.5)], [0, 1.02, Z(0.66)]], [0.2, 0.19, 0.15], [0.18, 0.17, 0.13], 'cloth', { seg: 10, cap: true });          // tórax erguido
      for (let k = 0; k < 6; k++) {                                                                                                                         // placas dorsais sobrepostas + frestas luminosas
        const z = Z(-0.62 + k * 0.24), y = k < 3 ? 0.84 + k * 0.01 : 0.85 + (k - 2) * 0.1;
        B.sph(0.2, [0, y, z], 'cloth2', { w: 10, h: 6, s: [1, 0.32, 0.8], r: [k < 3 ? 0 : -0.35, 0, 0] });
        B.box(0.28, 0.014, 0.02, [0, y - 0.03, z + 0.15], 'neon');
      }
      B.sph(0.14, [0, 1.1, Z(0.84)], 'cloth', { w: 10, h: 8, s: [1, 0.9, 1.1] });
      for (const [x, y] of [[-0.06, 1.15], [0.06, 1.15], [-0.1, 1.08], [0.1, 1.08]]) B.sph(0.02, [x, y, Z(0.96)], 'neon', { w: 5, h: 4 });
      for (const s of [-1, 1]) B.cone(0.025, 0.14, [s * 0.05, 0.98, Z(0.98)], 'bone', { seg: 4, r: [-0.5, 0, s * 0.2] });                                       // mandíbulas
      for (const z of [-0.25, 0.1]) for (const s of [-1, 1]) B.sweep([[s * 0.17, 0.66, Z(z)], [s * 0.46, 0.52, Z(z) + 0.05], [s * 0.54, 0.03, Z(z) + 0.1]], [0.05, 0.04, 0.025], [0.05, 0.04, 0.025], 'dark', { seg: 6 }); // patas
      for (const s of [-1, 1]) B.sweep([[s * 0.14, 0.95, Z(0.62)], [s * 0.3, 1.1, Z(0.95)], [s * 0.2, 0.88, Z(1.25)]], [0.04, 0.035, 0.004], [0.04, 0.035, 0.004], 'bone', { seg: 6 }); // lâminas orgânicas
    },
  },
  sep_automaton: {
    label: 'Legião do Sepulcro', base: 'square', w: 1.0, h: 0.7, fs: 1.12, mat: 'blackmetal', fig(B) {
      armored(B, {
        wd: 0.8, thick: 0.55, hunch: 0.35, noTorso: true, pad: 0.1, padC: 'cloth2', head: sepSkull, sleeve: 'metal', cloth2: 'metal',
        arms: { L: { e: [-0.3, 1.2, 0.2], h: [-0.28, 1.05, 0.42] }, R: { e: [0.3, 1.2, 0.2], h: [0.26, 1.08, 0.5] } },
      });
      B.sweep([[0, 0.9, 0], [0, 1.15, 0.04], [0, 1.4, 0.12], [0, 1.5, 0.16]], [0.07, 0.08, 0.1, 0.1], [0.06, 0.06, 0.07, 0.07], 'dark', { seg: 6 }); // coluna
      for (let k = 0; k < 5; k++) B.tor(0.13 - Math.abs(k - 2) * 0.008, 0.012, [0, 1.17 + k * 0.07, 0.06 + k * 0.025], 'metal', { r: [PI / 2, 0, 0], seg: 12, arc: PI * 1.5, s: [1, 0.85, 1] }); // costelas
      B.sph(0.05, [0, 1.3, 0.14], 'neon', { w: 8, h: 6 });                                                                                          // núcleo
      B.cyl(0.018, 0.018, 0.9, [0.26, 1.08, 0.95], 'dark', { r: [PI / 2, 0, 0], seg: 6 });                                                          // rifle de bastão
      for (const z of [0.7, 0.9, 1.1]) B.tor(0.026, 0.006, [0.26, 1.08, z], 'neon', { seg: 8 });
      B.sph(0.03, [0.26, 1.08, 1.42], 'neon', { w: 6, h: 5 });
    },
  },
  sc_brute: {
    label: 'Horda da Sucata', base: 'square', w: 1.1, h: 0.7, fs: 1.2, mat: 'rust', fig(B) {
      armored(B, {
        wd: 1.4, thick: 1.25, hunch: 0.15, cloth: 'cloth', cloth2: 'cloth2', trim: 'metal', padR: 0.3, padL: 0.1, padC: 'cloth', fist: 'skin', sleeve: 'skin', head: scHelm,
        arms: { L: { e: [-0.46, 1.18, 0.1], h: [-0.44, 0.98, 0.22] }, R: { e: [0.5, 1.22, 0.12], h: [0.46, 1.1, 0.4] } },
      });
      for (const [x, y] of [[-0.14, 1.4], [0.14, 1.4], [0, 1.28], [0.3, 1.5]]) B.sph(0.045, [x, y, 0.2], 'metal', { w: 6, h: 5 });                      // parafusos gigantes
      for (const s of [-1, 1]) { B.cyl(0.05, 0.055, 0.55, [s * 0.18, 1.5, -0.3], 'dark', { seg: 8 }); B.cyl(0.056, 0.05, 0.05, [s * 0.18, 1.78, -0.3], 'metal', { seg: 8 }); } // escapes
      B.sph(0.09, [0.18, 1.9, -0.3], 'dark', { w: 6, h: 5 });                                                                                          // fumaça negra
      B.sph(0.12, [0.2, 2.07, -0.3], 'dark', { w: 6, h: 5 });
      B.box(0.1, 0.12, 0.45, [0.46, 1.1, 0.6], 'dark');                                                                                                // arma pesada com engrenagens à mostra
      for (const z of [0.5, 0.7]) B.cyl(0.07, 0.07, 0.03, [0.46, 1.1, z], 'metal', { r: [0, 0, PI / 2], seg: 10 });
      B.cyl(0.02, 0.02, 0.4, [0.46, 1.12, 1.0], 'metal', { r: [PI / 2, 0, 0], seg: 6 });
    },
  },
  rn_renegade: {
    label: 'Renegados do Abismo', base: 'square', w: 1.0, h: 0.7, fs: 1.2, mat: 'abyss', fig(B) {
      armored(B, {
        wd: 1.1, thick: 1.05, pad: 0.2, padC: 'cloth2', trim: 'trim', head: rnHelm,
        arms: { L: { e: [-0.4, 1.2, 0.1], h: [-0.36, 1.02, 0.2] }, R: { e: [0.4, 1.22, 0.14], h: [0.36, 1.12, 0.42] } },
      });
      for (const [x, y] of [[-0.08, 1.4], [0.08, 1.4], [0, 1.3], [-0.1, 1.22], [0.1, 1.22]]) B.box(0.03, 0.05, 0.015, [x, y, 0.2], 'neon');          // runas brilhantes
      B.sweep([[0.36, 1.12, 0.42], [0.36, 1.2, 0.9], [0.36, 1.3, 1.4]], [0.02, 0.025, 0.004], [0.03, 0.04, 0.008], 'metal', { seg: 4 });             // lâmina
      for (let k = 0; k < 6; k++) B.cone(0.04 - k * 0.003, 0.2 + (k % 2) * 0.1, [0.36 + (k % 2 ? 0.05 : -0.05), 1.2 + k * 0.012 + 0.08, 0.55 + k * 0.13], 'neon', { seg: 5 }); // chamas arcanas
    },
  },
  war_monolith: {
    label: 'Monólito Flutuante', base: 'none', mat: 'blackmetal', fig(B) {
      B.box(0.55, 2.3, 0.18, [0, 1.5, 0], 'cloth2');
      B.box(0.6, 0.06, 0.22, [0, 2.68, 0], 'metal');
      for (const [y, w] of [[0.7, 0.3], [1.1, 0.4], [1.5, 0.22], [1.9, 0.36], [2.3, 0.28]]) {
        B.box(w, 0.018, 0.02, [-0.05, y, 0.095], 'neon'); B.box(0.018, 0.18, 0.02, [w / 2 - 0.05, y + 0.09, 0.095], 'neon'); B.sph(0.02, [w / 2 - 0.05, y + 0.18, 0.1], 'neon', { w: 5, h: 4 });
      }
      for (const [x, y, z, r] of [[-0.45, 0.28, 0.2, 0.06], [0.5, 0.22, -0.1, 0.045], [0.1, 0.18, 0.5, 0.05]]) B.box(r * 2, r * 2, r * 2, [x, y, z], 'cloth2', { r: [0.4, 0.6, 0.2] });
    },
  },
};
