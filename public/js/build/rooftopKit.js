// V8 (U-B, 6.1) — malha do equipamento do teto (planejado em build/rooftops.js): ar-condicionado com duto, caixa d'água, antenas,
// claraboias, casa de máquinas e exaustores. UMA geometria fundida (cor por vértice) por conjunto de itens = 1 desenho por prédio;
// o material (vcol) é o mesmo dos demais objetos do pacote, então não cria variante de shader. A origem fica no topo da laje.
import { PI, grp, CM } from './kit3d.js';

const HV = ['#aeb5bd', '#c9c2b4', '#9aa3ac'], TK = ['#2f6fb5', '#cfd3d6', '#27507f'];
const DARK = '#2b2f33', GALV = '#b9c0c6', CONC = '#b9b4aa', CONC_D = '#8e8a82';

/** Posição no teto de um ponto (px, pz) do item girado `rot` em torno do seu centro (ux, uz): mesma convenção de rotation.y do three. */
const at = (ux, uz, rot, px, pz) => [ux + px * Math.cos(rot) + pz * Math.sin(rot), uz - px * Math.sin(rot) + pz * Math.cos(rot)];

const BUILD = {
  hvac(k, [, ux, uz, rot, w, d, h, duct], i) {
    const col = HV[i % 3], P = (px, pz) => at(ux, uz, rot, px, pz);
    for (const s of [-1, 1]) { const [x, z] = P(0, s * d * 0.36); k.box(w + 0.1, 0.12, 0.12, DARK, x, 0, z, rot); }
    { const [x, z] = P(0, 0); k.box(w, h - 0.12, d, col, x, 0.12, z, rot); }
    // grade do ventilador no topo (1 ou 2) com pás em cruz
    const nF = w > 1.85 ? 2 : 1, rF = Math.min(d * 0.4, w / nF * 0.4);
    for (let f = 0; f < nF; f++) {
      const px = nF === 1 ? 0 : (f ? 1 : -1) * w * 0.23, [x, z] = P(px, 0);
      k.cyl(rF, rF, 0.05, DARK, x, h, z, 14);
      k.cyl(rF * 0.78, rF * 0.78, 0.055, '#5b636b', x, h, z, 14);
      k.box(rF * 1.5, 0.03, 0.06, DARK, x, h + 0.05, z, rot); k.box(0.06, 0.03, rF * 1.5, DARK, x, h + 0.05, z, rot);
      k.cyl(0.05, 0.05, 0.08, DARK, x, h + 0.05, z, 8);
    }
    // venezianas na face +z e +x, caixa de comando e tubulação de cobre
    for (let l = 0; l < 6; l++) { const [x, z] = P(-w * 0.28, d / 2 + 0.005); k.box(w * 0.5, 0.035, 0.03, DARK, x, 0.28 + l * 0.1, z, rot); }
    { const [x, z] = P(w / 2 + 0.04, d * 0.15); k.box(0.12, 0.34, 0.3, '#d9dcdf', x, 0.4, z, rot); }
    { const [x, z] = P(w / 2 + 0.05, -d * 0.2); k.cyl(0.025, 0.025, 0.5, '#b87333', x, 0.12, z, 5); }
    if (duct > 0) {
      const dh = 0.45, dw = 0.5, y0 = h * 0.45;
      const [cx, cz] = P(w / 2 + duct / 2, 0);
      k.box(duct, dh, dw, GALV, cx, y0, cz, rot);
      for (let j = 1; j * 1.2 < duct; j++) { const [x, z] = P(w / 2 + j * 1.2, 0); k.box(0.06, dh + 0.05, dw + 0.05, '#8e969d', x, y0 - 0.025, z, rot); }
      for (let j = 0; j * 1.6 < duct - 0.3; j++) { const [x, z] = P(w / 2 + 0.4 + j * 1.6, 0); k.box(0.05, y0, 0.05, DARK, x, 0, z, rot); }
      // cotovelo para cima com coifa na ponta
      const [ex, ez] = P(w / 2 + duct - 0.12, 0);
      k.box(0.5, 0.75, 0.5, GALV, ex, y0 + dh, ez, rot);
      k.cone(0.46, 0.28, '#7d858c', ex, y0 + dh + 0.75, ez, 4, 0, 0);
    }
  },
  tank(k, [, x, z, , r, h, legH, v]) {
    const col = TK[v % 3];
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0.1, legH, 0.1, '#6b7078', x + dx * r * 0.62, 0, z + dz * r * 0.62);
    k.box(r * 2.2, 0.1, r * 2.2, '#7b8088', x, legH - 0.06, z);
    k.cyl(r, r, h, col, x, legH, z, 18);
    for (const f of [0.28, 0.66]) k.cyl(r * 1.025, r * 1.025, 0.07, '#1c2c44', x, legH + h * f, z, 18);
    k.cyl(r * 0.92, r * 0.78, 0.14, col, x, legH + h, z, 18);
    k.cyl(0.28, 0.28, 0.08, '#e9ecee', x, legH + h + 0.14, z, 10);
    k.cyl(0.035, 0.035, legH + 0.1, '#5a6068', x + r * 1.05, 0, z, 6);
    k.cyl(0.035, 0.035, 0.3, '#5a6068', x + r * 1.05, legH + 0.05, z, 6, 0, PI / 2);
  },
  mast(k, [, x, z, rot, a, arms, type]) {
    k.box(0.5, 0.1, 0.5, DARK, x, 0, z);
    if (type === 2) { // torre treliçada
      const w = 0.34;
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0.04, a, 0.04, '#7b8088', x + dx * w / 2, 0.1, z + dz * w / 2);
      for (let y = 0.4; y < a; y += 0.6) { k.box(w + 0.04, 0.03, 0.03, '#7b8088', x, y, z - w / 2); k.box(w + 0.04, 0.03, 0.03, '#7b8088', x, y, z + w / 2); k.box(0.03, 0.03, w + 0.04, '#7b8088', x - w / 2, y, z); k.box(0.03, 0.03, w + 0.04, '#7b8088', x + w / 2, y, z); }
      k.box(0.1, 0.1, 0.1, '#c0392b', x, a + 0.1, z);
      return;
    }
    k.cyl(0.035, 0.045, a, '#8e969d', x, 0.1, z, 8);
    if (type === 0) { // yagi: travessas decrescentes
      for (let j = 0; j < arms + 1; j++) { const y = a - 0.15 - j * 0.32, len = 1.0 - j * 0.16; k.box(Math.max(0.35, len) * Math.cos(rot), 0.025, Math.max(0.35, len) * Math.sin(rot) + 0.001, '#b9c0c6', x, y, z); }
      k.box(0.03, 0.03, 0.03, DARK, x, a, z);
    } else { // parabólica
      const y = a * 0.78;
      k.cyl(0.5, 0.12, 0.18, '#d8dde2', x, y, z, 16, PI / 2);
      k.cyl(0.045, 0.045, 0.45, DARK, x, y - 0.1, z + 0.22, 6, PI / 2);
    }
    for (let j = 0; j < 3; j++) { const aa = rot + j * PI * 2 / 3, gx = Math.cos(aa) * 1.1, gz = Math.sin(aa) * 1.1; k.rod([x, a * 0.7, z], [x + gx, 0.1, z + gz], 0.008, '#555b61', 4); }
  },
  sky(k, [, x, z, , w, d, h]) {
    k.box(w, h, d, CONC, x, 0, z);
    k.box(w - 0.18, 0.1, d - 0.18, '#8fc3dc', x, h, z);
    for (let j = 1; j < 4; j++) { k.box(0.04, 0.05, d - 0.16, '#3d444b', x - w / 2 + 0.09 + (w - 0.18) * j / 4, h + 0.08, z); }
    k.box(w - 0.14, 0.05, 0.05, '#3d444b', x, h + 0.08, z - d / 2 + 0.09); k.box(w - 0.14, 0.05, 0.05, '#3d444b', x, h + 0.08, z + d / 2 - 0.09);
  },
  bulk(k, [, x, z, , w, d, h]) {
    k.box(w, h, d, CONC, x, 0, z);
    k.box(w + 0.24, 0.16, d + 0.24, CONC_D, x, h, z);
    k.box(0.9, 2.0, 0.07, '#3a3f45', x - w * 0.18, 0, z + d / 2 + 0.01);
    k.box(0.3, 0.12, 0.1, '#f4e6b0', x + w * 0.2, h * 0.75, z + d / 2 + 0.05);
    for (let l = 0; l < 4; l++) k.box(0.6, 0.04, 0.05, DARK, x + w * 0.22, h * 0.45 + l * 0.1, z + d / 2 + 0.02);
    k.cyl(0.07, 0.07, 0.5, '#7d858c', x + w * 0.3, h + 0.16, z - d * 0.2, 6);
  },
  vent(k, [, x, z, , r, h, , v]) {
    if (v === 1) { // turbina eólica de exaustão
      k.cyl(r * 0.6, r * 0.6, h * 0.5, GALV, x, 0, z, 10);
      k.sph(r * 1.2, '#c9ced3', x, h * 0.5 + r, z, 1, 1.1, 1, 12, 8);
      return;
    }
    k.cyl(r, r, h, GALV, x, 0, z, 10);
    k.cyl(r * 1.5, r * 0.4, 0.14, '#7d858c', x, h, z, 10);
    k.cyl(0.02, 0.02, 0.2, DARK, x, h - 0.1, z, 4);
  },
};

const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };

/** Objeto 3D do equipamento do teto (params.items de build/rooftops.js). */
export function rooftopObject(params) {
  const items = Array.isArray(params?.items) ? params.items : [];
  const g = grp();
  if (!items.length) return g;
  CM(g, 'rt-' + hash(JSON.stringify(items)), (add, k) => { items.forEach((it, i) => BUILD[it[0]]?.(k, it, i)); }, 0.62, 0.2);
  return g;
}
