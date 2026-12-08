// Objetos do Japão feudal e do Japão moderno (pacote G, pedido 8): torii, pagode, lanternas de pedra e de
// papel, jardim zen, ponte arqueada, tatame, biombo, irori, kamado, tambor taiko, suporte de katanas, boneco
// de treino, kamidana, cerejeira, bambu; Tóquio: máquina de bebidas (loja), poste com transformador e fios,
// letreiro vertical, faixa de pedestres, carrinho de lámen (yatai), caixa de correio, ar-condicionado, sacos de lixo.
// Registrados como "pack:<id>" (categorias "Japão" e "Tóquio"). Brilho por emissivo (a luz real é entidade
// 'light' criada pelo gerador, dentro do orçamento); peças fundidas por cor de vértice.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import { PI, geo, mat, std, glow, M, grp, colored, CM, ctex, rng, part, plane, box, cyl, sph } from './kit3d.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import './themeFootprints.js';
import { signFont } from '../engine/signFonts.js';
import { installJpFlora } from './assetsJpFlora.js'; // V8 (J-B): bambu/flores animados e alias das árvores antigas
import { buildPagoda } from './assetsPagoda.js'; // V8 (J-A)
import { buildCastle, buildHill, mossRocks } from './assetsJpTerrain.js'; // V8 (J-A)
import './assetsSnow.js'; import './assetsGodRays.js'; import './assetsJpGarden.js'; // V8 (J-A): neve/gelo, raios de luz, carpas e shoji âmbar (registram sozinhos)

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const JP_FONT = '"Yu Gothic", "Meiryo", "MS Gothic", "Noto Sans CJK JP", "Hiragino Sans", sans-serif';
const VERM = '#c93b2b', DARKW = '#3a2416', STONE = '#9a968c';
/** Colisor invisível (marcador COL_) — para objetos vazados (torii, ponte) com collider 'markers'. */
const colInv = () => mat('colinv', () => new THREE.MeshBasicMaterial({ visible: false }));
function col(parent, w, h, d, x, y, z, ry = 0) { const m = new THREE.Mesh(box(w, h, d), colInv()); m.name = 'COL_solido'; m.visible = false; m.position.set(x, y + h / 2, z); m.rotation.y = ry; parent.add(m); return m; }
const woodTex = () => mat('asiawood', () => { const m = surfaceMaterial('wood', { repeat: [1, 1] }); m.vertexColors = true; return m; });
const WM = (parent, key, fill) => M(parent, colored(key, fill), woodTex());

// ======================== JAPÃO FEUDAL
def('torii', {
  label: 'Torii (portal)', category: 'Japão', icon: '⛩️', collider: 'markers', defaults: { w: 4.2, h: 4.4 },
  build: p => {
    const g = grp(); const w = +p.w || 4.2, h = +p.h || 4.4;
    CM(g, `torii${w}|${h}`, (add, k) => {
      for (const s of [-1, 1]) { k.cyl(0.2, 0.24, h - 0.3, VERM, s * w * 0.38, 0, 0, 16); k.cyl(0.3, 0.32, 0.35, '#2a2420', s * w * 0.38, 0, 0, 16); }
      k.box(w * 0.92, 0.2, 0.22, VERM, 0, h - 1.05, 0); // nuki
      k.box(0.18, 0.55, 0.2, VERM, 0, h - 1.05, 0); // gakuzuka
      k.box(w + 0.6, 0.26, 0.4, VERM, 0, h - 0.42, 0); // shimaki
      for (let i = -6; i <= 6; i++) { const x = (i / 6) * (w / 2 + 0.55); k.box((w + 1.2) / 13 + 0.02, 0.22, 0.5, '#1b1a19', x, h - 0.16 + Math.pow(Math.abs(x) / (w / 2 + 0.6), 2) * 0.32, 0); } // kasagi curvo
    }, 0.55);
    for (const s of [-1, 1]) col(g, 0.5, h, 0.5, s * w * 0.38, 0, 0);
    return g;
  },
});
// V8 (J-A): pagode de verdade (assetsPagoda.js: 3 a 5 andares, telhado kawara curvo, mísulas, sōrin). O antigo (caixas e cone de 4 lados)
// fica só para o A/B (globalThis.__legacyJpFeudal); o id pack:pagoda é o mesmo, então os mapas salvos ganham o visual novo.
def('pagoda', {
  label: 'Pagode (3 a 5 andares)', category: 'Japão', icon: '🏯', collider: 'box', surface: 'wood', defaults: { floors: 5 },
  build: p => (globalThis.__legacyJpFeudal ? legacyPagoda() : buildPagoda(p)),
});
const legacyPagoda = () => {
    const g = grp();
    const roofG = geo('pagroof', () => { const c = new THREE.ConeGeometry(1, 0.42, 4, 1, true); c.rotateY(PI / 4); const pos = c.attributes.position; for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y < 0) { const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, y + 0.08 * (Math.abs(x) + Math.abs(z))); } } c.computeVertexNormals(); return c; });
    const roofM = std('#2c2f33', 0.7, 0.2, { side: THREE.DoubleSide });
    let y = 0;
    for (let i = 0; i < 5; i++) {
      const s = 4.6 - i * 0.62, bh = 1.7 - i * 0.12;
      CM(g, 'pagtier' + i, (add, k) => { k.box(s * 0.62, bh, s * 0.62, i % 2 ? '#e8dcc0' : VERM, 0, 0, 0); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.14, bh, 0.14, DARKW, a * s * 0.31, 0, b * s * 0.31); k.box(s * 0.7, 0.12, s * 0.7, DARKW, 0, bh, 0); }, 0.75).position.y = y;
      M(g, roofG, roofM, 0, y + bh + 0.2, 0, 0, 0, 0, s * 0.82, 1.3, s * 0.82);
      y += bh + 0.42;
    }
    CM(g, 'pagspire', (add, k) => { k.cyl(0.06, 0.08, 2.4, '#b08d3a', 0, 0, 0, 8); for (let i = 0; i < 9; i++) k.torus(0.13, 0.025, '#b08d3a', 0, 0.4 + i * 0.17, 0); k.sph(0.12, '#b08d3a', 0, 2.45, 0); }, 0.35, 0.9).position.y = y;
    CM(g, 'pagbase', (add, k) => { k.box(4.4, 0.45, 4.4, STONE, 0, -0.45, 0); for (const s of [-1, 1]) k.box(1.4, 0.15, 0.6, STONE, 0, -0.15, s * 2.5); }, 0.9).position.y = 0.45;
    return g;
};
def('stone-lantern', {
  label: 'Lanterna de pedra (tōrō)', category: 'Japão', icon: '🏮', collider: 'box', surface: 'stone',
  build: () => {
    const g = grp();
    CM(g, 'toro', (add, k) => { k.cyl(0.32, 0.36, 0.18, STONE, 0, 0, 0, 6); k.cyl(0.11, 0.13, 0.75, '#8e8a80', 0, 0.18, 0, 10); k.cyl(0.3, 0.24, 0.14, STONE, 0, 0.93, 0, 6); for (const a of [0, 1, 2, 3]) k.box(0.08, 0.36, 0.08, '#8e8a80', Math.cos(a * PI / 2 + PI / 4) * 0.18, 1.07, Math.sin(a * PI / 2 + PI / 4) * 0.18); k.cone(0.46, 0.3, '#86827a', 0, 1.43, 0, 6); k.sph(0.08, '#86827a', 0, 1.8, 0, 1, 1.4, 1); }, 0.95);
    M(g, box(0.22, 0.26, 0.22), glow('#ffb560', 2.2, '#3a2a14'), 0, 1.25, 0);
    return g;
  },
});
def('chochin', {
  label: 'Lanterna chōchin (vermelha)', category: 'Japão', icon: '🏮', collider: 'none', defaults: { text: '祭', y: 2.3 },
  build: p => {
    const g = grp(); const y = +p.y || 2.3; const t = String(p.text || '祭').slice(0, 2), font = p.font || '', fk = font ? ':' + font : '';
    const tex = ctex('choch' + t + fk, 128, 128, (c, w, h) => { c.fillStyle = '#d62828'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(80,0,0,.4)'; c.lineWidth = 2; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(0, i * 15); c.lineTo(w, i * 15); c.stroke(); } c.fillStyle = '#111'; c.font = `bold ${[...t].length > 1 ? 44 : 64}px ${signFont(font, JP_FONT)}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, w / 2, h / 2 + 4); });
    M(g, geo('chochg', () => { const s = new THREE.SphereGeometry(0.2, 18, 12); s.scale(1, 1.45, 1); return s; }), mat('chochm' + t + fk, () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.3, roughness: 0.8 })), 0, y, 0);
    CM(g, 'chochcap', (add, k) => { k.cyl(0.11, 0.11, 0.06, '#151515', 0, y + 0.27, 0, 12); k.cyl(0.11, 0.11, 0.06, '#151515', 0, y - 0.33, 0, 12); k.cyl(0.006, 0.006, 0.4, '#151515', 0, y + 0.33, 0, 4); }, 0.6);
    return g;
  },
});
function gravelTex() {
  return ctex('zengravel', 512, 512, (c, w, h) => {
    c.fillStyle = '#d9d4c7'; c.fillRect(0, 0, w, h);
    const r = rng(4); for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${150 + r() * 80},${145 + r() * 80},${135 + r() * 80},.6)`; c.fillRect(r() * w, r() * h, 2, 2); }
    c.strokeStyle = 'rgba(110,104,92,.55)'; c.lineWidth = 3;
    for (let y = 8; y < h; y += 14) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    // ondas ao redor das pedras
    for (const [cx, cy] of [[150, 200], [360, 330]]) { c.fillStyle = '#d9d4c7'; c.beginPath(); c.arc(cx, cy, 120, 0, PI * 2); c.fill(); for (let rr = 40; rr < 120; rr += 14) { c.beginPath(); c.arc(cx, cy, rr, 0, PI * 2); c.stroke(); } }
  });
}
def('zen-garden', {
  label: 'Jardim zen (karesansui)', category: 'Japão', icon: '🪨', collider: 'none', surface: 'gravel', defaults: { w: 6, d: 4 },
  build: p => {
    const g = grp(); const w = +p.w || 6, d = +p.d || 4;
    M(g, plane(w, d), mat('zengm', () => new THREE.MeshStandardMaterial({ map: gravelTex(), roughness: 1 })), 0, 0.03, 0, -PI / 2).receiveShadow = true;
    CM(g, `zenedge${w}|${d}`, (add, k) => { k.box(w + 0.2, 0.08, 0.1, '#5a5650', 0, 0, -d / 2 - 0.05); k.box(w + 0.2, 0.08, 0.1, '#5a5650', 0, 0, d / 2 + 0.05); k.box(0.1, 0.08, d, '#5a5650', -w / 2 - 0.05, 0, 0); k.box(0.1, 0.08, d, '#5a5650', w / 2 + 0.05, 0, 0); }, 0.9);
    // V8 (J-A): pedras musgosas facetadas no lugar das esferas (o antigo fica só para o A/B)
    if (!globalThis.__legacyJpFeudal) g.add(mossRocks([[-w * 0.2, -d * 0.1, 0.6], [-w * 0.2 + 0.65, -d * 0.1 + 0.3, 0.33], [w * 0.21, d * 0.17, 0.5], [w * 0.05, -d * 0.3, 0.24]], 3));
    else CM(g, `zenrocks${w}|${d}`, (add, k) => { k.sph(0.5, '#6e6a62', -w * 0.2, 0.15, -d * 0.1, 1.3, 0.8, 1); k.sph(0.3, '#7a766e', -w * 0.2 + 0.6, 0.1, -d * 0.1 + 0.3, 1, 0.7, 1.2); k.sph(0.4, '#66625a', w * 0.21, 0.12, d * 0.17, 1.1, 0.9, 0.9); k.sph(0.28, '#3f5a2c', -w * 0.2 - 0.3, 0.32, -d * 0.1 - 0.15, 1.2, 0.3, 1); k.sph(0.22, '#3f5a2c', w * 0.21 + 0.2, 0.36, d * 0.17, 1.2, 0.3, 1); }, 0.9);
    return g;
  },
});
def('arched-bridge', {
  label: 'Ponte arqueada (taiko-bashi)', category: 'Japão', icon: '🌉', collider: 'markers', surface: 'wood', defaults: { l: 6 },
  build: p => {
    const g = grp(); const L = +p.l || 6;
    const arch = x => Math.cos((x / L) * PI) * 0.9 + 0.1;
    WM(g, 'bridge' + L, (add, k) => {
      const n = 18;
      for (let i = 0; i < n; i++) { const x0 = -L / 2 + (i / n) * L, x1 = -L / 2 + ((i + 1) / n) * L, xm = (x0 + x1) / 2; const y = arch(xm); const ang = Math.atan2(arch(x1) - arch(x0), x1 - x0); k.box(L / n + 0.02, 0.08, 1.6, '#8a5a32', xm, y - 0.04, 0, 0, 0, ang); }
      for (const s of [-1, 1]) for (let i = 0; i <= 6; i++) { const x = -L / 2 + 0.2 + (i / 6) * (L - 0.4); k.box(0.09, 0.8, 0.09, VERM, x, arch(x), s * 0.78); }
      for (const s of [-1, 1]) for (let i = 0; i < 12; i++) { const x0 = -L / 2 + 0.2 + (i / 12) * (L - 0.4), x1 = -L / 2 + 0.2 + ((i + 1) / 12) * (L - 0.4); k.rod([x0, arch(x0) + 0.75, s * 0.78], [x1, arch(x1) + 0.75, s * 0.78], 0.04, VERM); }
      for (const s of [-1, 1]) for (const x of [-L * 0.3, L * 0.3]) k.cyl(0.1, 0.1, arch(x) + 0.1, DARKW, x, -0.1, s * 0.6, 8);
    });
    for (const s of [-1, 1]) col(g, L, 1.0, 0.12, 0, 0.2, s * 0.82);
    return g;
  },
});
function tatamiTex() {
  return ctex('tatami', 256, 512, (c, w, h) => {
    c.fillStyle = '#c9c08a'; c.fillRect(0, 0, w, h);
    const r = rng(8); for (let y = 0; y < h; y += 3) { c.fillStyle = `rgba(${150 + r() * 40},${140 + r() * 40},${80 + r() * 30},.5)`; c.fillRect(0, y, w, 1.5); }
    c.fillStyle = '#2c3a2a'; c.fillRect(0, 0, 16, h); c.fillRect(w - 16, 0, 16, h); // bordas (heri)
    c.strokeStyle = 'rgba(60,50,30,.5)'; c.strokeRect(1, 1, w - 2, h - 2);
  }, { repeat: null });
}
def('tatami', {
  label: 'Tatames (piso)', category: 'Japão', icon: '🟩', collider: 'none', surface: 'carpet', defaults: { w: 3.6, d: 3.6 },
  build: p => {
    const w = +p.w || 3.6, d = +p.d || 3.6;
    const g = grp();
    const nx = Math.max(1, Math.round(w / 0.9)), nz = Math.max(1, Math.round(d / 1.8));
    const mw = w / nx, md = d / nz;
    const m = mat('tatamim', () => new THREE.MeshStandardMaterial({ map: tatamiTex(), roughness: 0.95 }));
    const pg = geo(`tatg${mw.toFixed(2)}|${md.toFixed(2)}`, () => { const b = new THREE.BoxGeometry(mw - 0.01, 0.05, md - 0.01); b.translate(0, 0.025, 0); return b; });
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const mm = M(g, pg, m, -w / 2 + mw * (i + 0.5), 0, -d / 2 + md * (j + 0.5), 0, (i + j) % 2 ? PI : 0, 0); mm.castShadow = false; }
    return g;
  },
});
def('byobu', {
  label: 'Biombo (byōbu)', category: 'Japão', icon: '🎴', collider: 'box',
  build: () => {
    const g = grp();
    const tex = ctex('byobu', 512, 256, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#e6c87a'); gr.addColorStop(1, '#c9a24c'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.strokeStyle = '#2a2a2a'; c.lineWidth = 9; c.beginPath(); c.moveTo(40, h); c.bezierCurveTo(120, 140, 200, 160, 260, 60); c.stroke(); c.lineWidth = 4; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(150 + i * 25, 120 - i * 8); c.lineTo(190 + i * 30, 60 - i * 6); c.stroke(); } c.fillStyle = '#e8a3b3'; for (let i = 0; i < 40; i++) { c.beginPath(); c.arc(180 + Math.random() * 160, 40 + Math.random() * 110, 5, 0, PI * 2); c.fill(); } c.fillStyle = '#3a6ea5'; c.fillRect(0, h - 40, w, 40); });
    const pm = mat('byobum', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }));
    for (let i = 0; i < 4; i++) {
      const pg = geo('byobup' + i, () => { const pl = new THREE.PlaneGeometry(0.45, 1.5); const uv = pl.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / 4); pl.translate(0, 0.78, 0); return pl; });
      const ang = i % 2 ? -0.5 : 0.5;
      M(g, pg, pm, -0.68 + i * 0.42, 0, (i % 2) * 0.12, 0, ang, 0);
    }
    CM(g, 'byobuframe', (add, k) => { for (let i = 0; i < 5; i++) k.box(0.03, 1.55, 0.03, '#1d1512', -0.9 + i * 0.42, 0, (i % 2) * 0.12); }, 0.4);
    return g;
  },
});
def('irori', {
  label: 'Irori (lareira no chão)', category: 'Japão', icon: '🔥', collider: 'box',
  build: () => { const g = grp(); CM(g, 'irori', (add, k) => { k.box(1.1, 0.08, 1.1, DARKW, 0, 0, 0); k.box(0.9, 0.04, 0.9, '#7a7268', 0, 0.06, 0); for (let i = 0; i < 6; i++) k.sph(0.07, '#2a1a10', (i % 3 - 1) * 0.12, 0.1, (i < 3 ? -1 : 1) * 0.08, 1.4, 0.6, 1); k.cyl(0.015, 0.015, 1.9, '#3a2a1a', 0, 0.1, 0, 6); k.box(0.3, 0.04, 0.04, '#3a2a1a', 0, 1.2, 0); k.sph(0.16, '#1b1b1b', 0, 0.62, 0, 1, 0.8, 1); k.cyl(0.02, 0.02, 0.1, '#1b1b1b', 0.15, 0.62, 0, 6, 0, PI / 2); }, 0.8, 0.3); M(g, sph(0.12, 10, 8), glow('#ff6a1a', 2.6, '#3a1004'), 0, 0.12, 0, 0, 0, 0, 1.6, 0.4, 1.6); return g; },
});
def('kamado', {
  label: 'Kamado (fogão de barro)', category: 'Japão', icon: '🍚', collider: 'box',
  build: () => { const g = grp(); CM(g, 'kamado', (add, k) => { k.box(1.4, 0.7, 0.75, '#b8b0a2', 0, 0, 0); for (const x of [-0.35, 0.35]) { k.cyl(0.26, 0.24, 0.18, '#2a2622', x, 0.7, 0, 16); k.cyl(0.28, 0.28, 0.05, '#6b4a2e', x, 0.88, 0, 16); k.box(0.24, 0.22, 0.02, '#1a1410', x, 0.12, 0.38); } }, 0.9); for (const x of [-0.35, 0.35]) M(g, box(0.18, 0.12, 0.02), glow('#ff7a2a', 2.2, '#2a0a02'), x, 0.17, 0.375); return g; },
});
def('taiko', {
  label: 'Tambor taiko', category: 'Japão', icon: '🥁', collider: 'box',
  build: () => { const g = grp(); WM(g, 'taiko', (add, k) => { k.box(0.1, 1.0, 0.1, '#3a2416', -0.55, 0, 0); k.box(0.1, 1.0, 0.1, '#3a2416', 0.55, 0, 0); k.box(1.2, 0.08, 0.5, '#3a2416', 0, 0, 0); }); CM(g, 'taikod', (add, k) => { k.cyl(0.42, 0.42, 0.7, '#8a5a32', 0, 0.7, 0, 20, 0, PI / 2); k.cyl(0.44, 0.44, 0.02, '#e8dcc0', 0.36, 1.05, 0, 20, 0, PI / 2); k.cyl(0.44, 0.44, 0.02, '#e8dcc0', -0.36, 1.05, 0, 20, 0, PI / 2); for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2; k.sph(0.018, '#1d1d1d', 0.36, 1.05 + Math.sin(a) * 0.4, Math.cos(a) * 0.4); } }, 0.6); return g; },
});
def('katana-rack', {
  label: 'Suporte de katanas', category: 'Japão', icon: '🗡️', collider: 'box',
  build: () => { const g = grp(); CM(g, 'katrack', (add, k) => { k.box(0.8, 0.05, 0.3, '#1d1512', 0, 0, 0); for (const x of [-0.32, 0.32]) k.box(0.05, 0.6, 0.12, '#1d1512', x, 0.05, 0); for (let i = 0; i < 3; i++) { const y = 0.25 + i * 0.16; k.box(0.95, 0.03, 0.035, '#151515', 0.05, y, 0.0, 0, 0, 0.04); k.box(0.24, 0.035, 0.04, ['#7a1f24', '#1d3557', '#2b2b2b'][i], -0.42, y, 0, 0, 0, 0.04); k.cyl(0.04, 0.04, 0.012, '#c9a227', -0.29, y, 0, 10, 0, PI / 2); } }, 0.4, 0.3); return g; },
});
def('training-dummy', {
  label: 'Boneco de treino (makiwara)', category: 'Japão', icon: '🥋', collider: 'box',
  build: () => { const g = grp(); CM(g, 'makiwara', (add, k) => { k.cyl(0.08, 0.1, 1.7, '#8a6a42', 0, 0, 0, 10); k.cyl(0.13, 0.13, 0.5, '#c9b07a', 0, 1.05, 0, 12); for (let i = 0; i < 6; i++) k.torus(0.135, 0.012, '#5a4022', 0, 1.08 + i * 0.08, 0); k.rod([-0.35, 1.25, 0], [0.35, 1.25, 0], 0.035, '#8a6a42'); k.cyl(0.3, 0.32, 0.08, '#5a4022', 0, 0, 0, 12); }, 0.9); return g; },
});
def('kamidana', {
  label: 'Kamidana (altar de parede)', category: 'Japão', icon: '⛩️', collider: 'none',
  build: () => { const g = grp(); WM(g, 'kamidana', (add, k) => { k.box(1.0, 0.04, 0.32, '#c9a77a', 0, 1.9, 0.16); k.box(0.36, 0.3, 0.22, '#d9bc8a', 0, 1.94, 0.14); k.box(0.46, 0.06, 0.3, '#3a3d42', 0, 2.24, 0.14); for (const x of [-0.36, 0.36]) k.box(0.1, 0.18, 0.1, '#e8e4dc', x, 1.94, 0.16); }); CM(g, 'kamirope', (add, k) => { k.cyl(0.03, 0.03, 0.95, '#d8c99a', 0, 1.86, 0.33, 6, 0, PI / 2); for (const x of [-0.25, 0, 0.25]) k.box(0.06, 0.16, 0.005, '#f8f8f8', x, 1.7, 0.33); }, 0.9); return g; },
});
// V7 (item 7): cerejeira de verdade. Tronco torcido de casca escura, galhos em arco e copa de muitos tufos
// (3–4 tons de rosa e branco, cor por vértice). Tres formas: jovem, velha e chorão (shidarezakura, galhos
// pendentes). Tudo em 3 malhas por árvore (tronco, copa, tapete de pétalas), todas com o mesmo material.
const SAK_PINK = ['#f8c3d5', '#f2a3bd', '#fde2ea', '#ffffff', '#e88aa8'];
const SAK_DEEP = ['#e8799c', '#d9668c', '#f08fb0']; // V8 (B, item 1): tufos do miolo da copa (degradê)
const SAK_FORM = {
  jovem: { H: 3.0, R: 1.3, tufts: 34, rt: 0.13, nB: 6, weep: false },
  velha: { H: 4.2, R: 2.3, tufts: 80, rt: 0.26, nB: 9, weep: false },
  chorao: { H: 3.6, R: 2.0, tufts: 64, rt: 0.17, nB: 7, weep: true },
};
def('sakura', {
  label: 'Cerejeira (sakura)', category: 'Japão', icon: '🌸', collider: 'markers', defaults: { seed: 1, kind: '' },
  build: p => {
    const g = grp(); const seed = (p.seed | 0) || 1; const v = seed % 6;
    const kind = SAK_FORM[p.kind] ? p.kind : ['jovem', 'velha', 'chorao'][seed % 3];
    const F = SAK_FORM[kind]; const H = F.H, R = F.R, rt = F.rt;
    const r = rng(40 + v);
    // caminho do tronco torcido (x, z por altura) e pontos de partida dos galhos
    const N = 6, path = [];
    for (let i = 0; i <= N; i++) { const t = i / N; path.push([Math.sin(t * 6.5 + v) * 0.11 * t, Math.cos(t * 4.2 + v * 2) * 0.09 * t]); }
    const trunkAt = (t) => { const f = t * N, i = Math.min(N - 1, Math.floor(f)), u = f - i; return [path[i][0] + (path[i + 1][0] - path[i][0]) * u, path[i][1] + (path[i + 1][1] - path[i][1]) * u]; };
    const BARK = '#4a3226', BARK2 = '#33231b';
    const branches = [];
    for (let i = 0; i < F.nB; i++) {
      const a = (i / F.nB) * PI * 2 + r() * 0.7, t0 = 0.55 + r() * 0.4, [tx, tz] = trunkAt(t0), y0 = H * 0.62 * t0 + 0.2;
      const dx = Math.cos(a), dz = Math.sin(a), reach = R * (0.75 + r() * 0.3);
      const mid = [tx + dx * reach * 0.55, y0 + R * 0.3, tz + dz * reach * 0.55];
      const tip = [tx + dx * reach, y0 + R * (0.35 + r() * 0.2), tz + dz * reach];
      // W4 (Japão): chorão = galho que sobe pouco, arqueia e desce (pontos do arco); os demais seguem s→mid→tip
      const pts = F.weep ? [0, 1 / 3, 2 / 3, 1].map(f => [tx + dx * reach * f, y0 + R * f * (1 - 1.1 * f), tz + dz * reach * f]) : [[tx, y0, tz], mid, tip];
      branches.push({ s: [tx, y0, tz], mid, tip, pts });
    }
    const ptAt = (P, f) => { const w = f * (P.length - 1), i = Math.min(P.length - 2, Math.floor(w)), u = w - i; return [0, 1, 2].map(c => P[i][c] + (P[i + 1][c] - P[i][c]) * u); };
    // V8 (B, item 1): tronco, galhos, copa e tapete de pétalas numa malha só (antes 3 desenhos por cerejeira).
    // Copa com degradê: tufos de baixo mais escuros (sombra) e de cima mais claros; mais tons de rosa.
    const per = Math.ceil(F.tufts / F.nB);
    CM(g, 'sakA' + kind + v, (add, k) => {
      for (let i = 0; i < N; i++) {
        const t = i / N, rad = rt * (1 - 0.42 * t), segH = (H * 0.62) / N;
        k.cyl(rad, rad * 0.93, segH * 1.06, i % 2 ? BARK : BARK2, path[i][0], i * segH, path[i][1], 7);
      }
      for (const b of branches) {
        if (F.weep) { for (let j = 0; j < b.pts.length - 1; j++) k.rod(b.pts[j], b.pts[j + 1], rt * 0.42 * (1 - 0.55 * j / (b.pts.length - 1)), j % 2 ? BARK2 : BARK); continue; }
        k.rod(b.s, b.mid, rt * 0.42, BARK);
        k.rod(b.mid, b.tip, rt * 0.22, BARK2);
        // ramo fino na ponta: ajuda a ler a silhueta de longe
        const t = [b.tip[0] - b.mid[0], b.tip[1] - b.mid[1], b.tip[2] - b.mid[2]];
        k.rod(b.mid, [b.mid[0] + t[2] * 0.4, b.mid[1] + 0.35, b.mid[2] - t[0] * 0.4], rt * 0.12, BARK);
      }
      const q = rng(90 + v * 7 + F.nB);
      // W4 (Japão): chorão — tufos de copa sobre o galho e cortinas de tufos pendentes presas a ele (o tufo mais baixo fica a ≥ 0,6 m do chão)
      if (F.weep) {
        for (const b of branches) {
          for (const f of [0.4, 0.75]) { const [x, y, z] = ptAt(b.pts, f); k.sph(0.25 + q() * 0.1, SAK_PINK[Math.floor(q() * SAK_PINK.length)], x + (q() - 0.5) * 0.2, y + 0.06, z + (q() - 0.5) * 0.2, 1.25, 0.8, 1.25, 6, 4); }
          for (const f of [0.55, 0.78, 1.0]) {
            const [x, y, z] = ptAt(b.pts, f), bottom = Math.max(0.9, y - (0.9 + q() * 0.7)), len = y - bottom, n = Math.max(2, Math.round(len / 0.36));
            const ex = x + (q() - 0.5) * 0.1, ez = z + (q() - 0.5) * 0.1;
            k.rod([x, y, z], [ex, bottom, ez], 0.014, BARK2, 4);
            for (let j = 0; j < n; j++) {
              const t = (j + 0.5) / n, rad = 0.21 * (1 - 0.25 * t) + q() * 0.04;
              k.sph(rad, q() < 0.25 ? SAK_DEEP[Math.floor(q() * SAK_DEEP.length)] : SAK_PINK[Math.floor(q() * SAK_PINK.length)], x + (ex - x) * t + (q() - 0.5) * 0.08, y - len * t, z + (ez - z) * t + (q() - 0.5) * 0.08, 0.95, 1.35, 0.95, 6, 4);
            }
          }
        }
      }
      // W4 (Japão): amostras ao longo dos galhos; todo tufo é puxado até encostar no galho mais próximo (nada flutua solto)
      const samples = []; for (const b of branches) for (const P of [[b.s, b.mid], [b.mid, b.tip]]) for (const u of [0, 0.25, 0.5, 0.75, 1]) samples.push([0, 1, 2].map(c => P[0][c] + (P[1][c] - P[0][c]) * u));
      const touch = (x, y, z, rad) => {
        let bd = 1e9, bp = null;
        for (const sp of samples) { const d = Math.hypot(x - sp[0], (y - sp[1]) * 1.7, z - sp[2]); if (d < bd) { bd = d; bp = sp; } }
        const lim = rad * 0.9; if (bd <= lim) return [x, y, z];
        const f = lim / bd; return [bp[0] + (x - bp[0]) * f, bp[1] + (y - bp[1]) * f, bp[2] + (z - bp[2]) * f];
      };
      for (const b of F.weep ? [] : branches) {
        for (let j = 0; j < per; j++) {
          const f = q(), ox = (q() - 0.5) * R * 0.7, oz = (q() - 0.5) * R * 0.7;
          let x = b.mid[0] + (b.tip[0] - b.mid[0]) * f + ox, y = b.mid[1] + (b.tip[1] - b.mid[1]) * f + q() * R * 0.35, z = b.mid[2] + (b.tip[2] - b.mid[2]) * f + oz;
          const rad = 0.2 + q() * 0.18;
          [x, y, z] = touch(x, y, z, rad);
          // degradê: o miolo (baixo) em rosa mais forte; as bordas de cima em branco/rosa claro
          const low = (y - H * 0.4) / (H * 0.8 + R * 0.5), c = low < 0.4 ? SAK_DEEP[Math.floor(q() * SAK_DEEP.length)] : SAK_PINK[Math.floor(q() * SAK_PINK.length)];
          k.sph(rad, c, x, y, z, 1.25, 0.72, 1.25, 6, 4);
        }
      }
      // tapete de pétalas no chão sob a copa
      const qp = rng(300 + v);
      for (let i = 0; i < 46; i++) {
        const a = qp() * PI * 2, d = Math.sqrt(qp()) * R * 1.2;
        k.box(0.1, 0.012, 0.065, SAK_PINK[Math.floor(qp() * 4)], Math.cos(a) * d, 0.02, Math.sin(a) * d, qp() * PI);
      }
    }, 0.9);
    col(g, 0.4, 2, 0.4, 0, 0, 0);
    return g;
  },
});
// V8 (B, item 1): pinheiro japonês (matsu) — tronco torto de casca avermelhada e copa achatada em camadas de
// agulhas (pads). Uma malha só (cor por vértice), como o resto das árvores japonesas.
def('matsu', {
  label: 'Pinheiro japonês (matsu)', category: 'Japão', icon: '🌲', collider: 'markers', defaults: { seed: 1 },
  build: p => {
    const g = grp(); const seed = (p.seed | 0) || 1, r = rng(70 + seed % 9);
    const H = 4.2 + (seed % 4) * 0.4, lean = (seed % 3 - 1) * 0.35;
    CM(g, 'matsu' + (seed % 9), (add, k) => {
      const segs = 5;
      for (let i = 0; i < segs; i++) {
        const t = i / segs, rad = 0.13 * (1 - 0.55 * t);
        k.cyl(rad, rad * 0.94, (H * 0.8) / segs * 1.05, i % 2 ? '#7a4a33' : '#5e3826', lean * t * t, i * (H * 0.8) / segs, 0, 7);
      }
      // copa: 4–5 camadas de pads achatados que engrossam para a ponta do galho
      const layers = 5;
      for (let l = 0; l < layers; l++) {
        const y = H * 0.5 + l * (H * 0.09), w = 1.5 - l * 0.22 + r() * 0.15;
        const cx = lean * 0.9 + (r() - 0.5) * 0.3, cz = (r() - 0.5) * 0.3;
        k.sph(w, l % 2 ? '#2f5d3a' : '#3c6e45', cx, y, cz, 1, 0.22, 1, 9, 4);
        for (let j = 0; j < 3; j++) { const a = r() * PI * 2; k.sph(w * 0.45, '#4d7d4a', cx + Math.cos(a) * w * 0.55, y + 0.08, cz + Math.sin(a) * w * 0.55, 1, 0.3, 1, 6, 3); }
      }
    }, 0.85);
    col(g, 0.4, 2, 0.4, 0, 0, 0);
    return g;
  },
});
def('bamboo', {
  label: 'Bambuzal', category: 'Japão', icon: '🎋', collider: 'none',
  build: () => { const g = grp(); CM(g, 'bamboo', (add, k) => { const r = rng(12); for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * 1.4, z = (r() - 0.5) * 1.4, h = 4 + r() * 3; k.cyl(0.04, 0.05, h, '#6f8f3a', x, 0, z, 6); for (let y = 0.6; y < h; y += 0.5) k.cyl(0.055, 0.055, 0.03, '#56702c', x, y, z, 6); for (let j = 0; j < 3; j++) k.box(0.45, 0.01, 0.07, '#4f7a2a', x + 0.2, h * (0.6 + j * 0.13), z, r() * 6, 0, 0.4); } }, 0.8); return g; },
});
def('komodaru', {
  label: 'Barris de saquê (komodaru)', category: 'Japão', icon: '🍶', collider: 'box',
  build: () => { const g = grp(); const tex = ctex('komo', 256, 128, (c, w, h) => { c.fillStyle = '#efe6cf'; c.fillRect(0, 0, w, h); c.fillStyle = '#b3141f'; c.font = `bold 70px ${JP_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('酒', w / 2, h / 2); c.strokeStyle = '#1d3557'; c.lineWidth = 6; c.strokeRect(10, 10, w - 20, h - 20); }); const m = mat('komom', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })); for (const [x, y, z] of [[-0.3, 0, 0], [0.3, 0, 0], [0, 0.55, 0]]) { M(g, cyl(0.27, 0.27, 0.55, 18), m, x, y + 0.275, z); M(g, cyl(0.28, 0.28, 0.04, 18), std('#c9b07a', 0.9), x, y + 0.55, z); } return g; },
});

def('andon', { label: 'Andon (luminária de papel)', category: 'Japão', icon: '🏮', collider: 'none', build: () => { const g = grp(); CM(g, 'andonf', (add, k) => { for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.03, 0.75, 0.03, '#2a1a10', a * 0.16, 0, b * 0.16); k.box(0.36, 0.03, 0.36, '#2a1a10', 0, 0.2, 0); k.box(0.36, 0.03, 0.36, '#2a1a10', 0, 0.73, 0); }, 0.7); M(g, box(0.3, 0.5, 0.3), glow('#ffd9a0', 1.6, '#f2e6c8'), 0, 0.47, 0); return g; } });
def('futon', { label: 'Futon', category: 'Japão', icon: '🛏️', collider: 'none', defaults: { color: '#3a5a8c' }, build: p => { const g = grp(); CM(g, 'futon' + (p.color || ''), (add, k) => { k.box(1.0, 0.1, 2.0, '#f2ead8', 0, 0, 0); k.box(0.98, 0.07, 1.4, p.color || '#3a5a8c', 0, 0.1, 0.25); k.box(0.5, 0.1, 0.3, '#e8e0cc', 0, 0.1, -0.78); }, 0.95); return g; } });

/** V6 (25): arrozal alagado (tanbo) — lâmina d'água barrenta que reflete o céu, dique de terra e fileiras de mudas de arroz
 *  numa geometria fundida (cor de vértice) compartilhada por tamanho. */
def('rice-paddy', {
  label: 'Arrozal (tanbo)', category: 'Japão', icon: '🌾', collider: 'none', surface: 'dirt', defaults: { w: 8, d: 6 },
  build: p => {
    const g = grp(); const w = Math.max(3, Math.min(16, +p.w || 8)), d = Math.max(3, Math.min(16, +p.d || 6));
    const water = M(g, plane(w - 0.5, d - 0.5), mat('ricewater', () => new THREE.MeshStandardMaterial({ color: '#5a5a3a', roughness: 0.12, metalness: 0.35 })), 0, 0.04, 0, -PI / 2);
    water.castShadow = false; water.receiveShadow = true;
    CM(g, `ricedike${w}|${d}`, (add, k) => { k.box(w, 0.16, 0.3, '#6b5838', 0, 0, -d / 2 + 0.15); k.box(w, 0.16, 0.3, '#6b5838', 0, 0, d / 2 - 0.15); k.box(0.3, 0.16, d - 0.6, '#6b5838', -w / 2 + 0.15, 0, 0); k.box(0.3, 0.16, d - 0.6, '#6b5838', w / 2 - 0.15, 0, 0); }, 1);
    const tufts = CM(g, `ricetuft${w}|${d}`, (add, k) => { const r = rng(31); for (let z = -d / 2 + 0.55; z < d / 2 - 0.4; z += 0.42) for (let x = -w / 2 + 0.55; x < w / 2 - 0.4; x += 0.36) { const h = 0.32 + r() * 0.16; k.cone(0.07, h, r() < 0.5 ? '#6f9a3a' : '#7fae44', x + (r() - 0.5) * 0.06, 0.03, z + (r() - 0.5) * 0.06, 3); } }, 0.9);
    tufts.castShadow = false;
    return g;
  },
});

// ======================== TÓQUIO (JAPÃO MODERNO)
const DRINKS = ['#e63946', '#f1c453', '#2a9d8f', '#3a86ff', '#ff006e', '#ffffff', '#90be6d', '#fb8500', '#264653'];
def('vending-jp', {
  label: 'Máquina de bebidas (jidōhanbaiki)', category: 'Tóquio', icon: '🥤', collider: 'box', defaults: { color: '#e8edf2' },
  build: p => {
    const g = grp(); const c = p.color || '#e8edf2';
    CM(g, 'vjp' + c, (add, k) => { k.box(1.0, 1.85, 0.75, c, 0, 0, 0); k.box(0.9, 0.12, 0.05, '#2b2d31', 0, 0.25, 0.38); k.box(0.2, 0.32, 0.03, '#2b2d31', 0.32, 0.55, 0.38); for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) k.cyl(0.035, 0.035, 0.14, DRINKS[(r * 7 + i) % DRINKS.length], -0.36 + i * 0.1, 1.0 + r * 0.24, 0.3, 10); for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) k.box(0.04, 0.025, 0.02, '#2bd16a', -0.36 + i * 0.1, 0.96 + r * 0.24, 0.37); }, 0.35, 0.3);
    M(g, plane(0.84, 0.78), glow('#f2fbff', 1.4, '#cfe6f0'), 0, 1.33, 0.276);
    M(g, plane(0.84, 0.78), mat('vjpglass', () => new THREE.MeshStandardMaterial({ color: '#dff2ff', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.18, depthWrite: false })), 0, 1.33, 0.378);
    return g;
  },
});
def('utility-pole', {
  label: 'Poste com transformador', category: 'Tóquio', icon: '🗼', collider: 'box',
  build: () => { const g = grp(); CM(g, 'upole', (add, k) => { k.cyl(0.13, 0.17, 9, '#9a968c', 0, 0, 0, 10); for (const y of [7.6, 8.4]) { k.box(1.8, 0.08, 0.1, '#5a5650', 0, y, 0); for (const x of [-0.75, 0, 0.75]) k.cyl(0.035, 0.05, 0.14, '#e8e4dc', x, y + 0.08, 0, 8); } k.cyl(0.25, 0.25, 0.7, '#7a7f86', 0.35, 6.4, 0, 12); k.box(0.3, 0.5, 0.04, '#f2d13b', 0, 2.2, 0.14); for (let i = 0; i < 8; i++) k.box(0.25, 0.03, 0.03, '#5a5650', i % 2 ? 0.16 : -0.16, 2.8 + i * 0.4, 0); }, 0.8, 0.2); return g; },
});
/** Fios caídos (catenária) — usados entre postes (Tóquio) e entre prédios (cyberpunk). */
def('power-wires', {
  label: 'Fios (entre postes)', category: 'Tóquio', icon: '〰️', collider: 'none', defaults: { l: 12, sag: 0.8, n: 3, y: 8.4, color: '#151515' },
  build: p => {
    const L = Math.max(1, Math.round((+p.l || 12) * 2) / 2), sag = +p.sag || 0.8, n = Math.min(6, +p.n || 3), y = +p.y || 8.4;
    const g = grp();
    const wire = geo(`wires${L}|${sag}|${n}`, () => {
      const parts = [];
      for (let k = 0; k < n; k++) {
        const off = (k - (n - 1) / 2) * 0.75;
        const pts = []; for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new THREE.Vector3(off, -sag * 4 * t * (1 - t) - (k % 2) * 0.05, t * L)); }
        parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.012, 4, false));
      }
      const pos = [], nor = [];
      for (const pg of parts) { const ng = pg.toNonIndexed(); pos.push(...ng.attributes.position.array); nor.push(...ng.attributes.normal.array); ng.dispose(); pg.dispose(); }
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return bg;
    });
    const m = M(g, wire, std(p.color || '#151515', 0.6), 0, y, 0); m.castShadow = false;
    return g;
  },
});
const KANJI = ['ラーメン', '居酒屋', 'カラオケ', '薬局', 'ホテル', '寿司', '喫茶', 'ゲーム', '焼肉', 'コンビニ', 'パチンコ', '書店'];
def('jp-sign', {
  label: 'Letreiro vertical (kanban)', category: 'Tóquio', icon: '🈺', collider: 'none', defaults: { text: 'ラーメン', color: '#ff3b30', bg: '#fdf6e3', y: 3.0 },
  build: p => {
    const g = grp(); const t = [...String(p.text || 'ラーメン')].slice(0, 6).join(''), color = p.color || '#ff3b30', bg = p.bg || '#fdf6e3', y = +p.y || 3, font = p.font || '', fk = font ? '|' + font : '';
    const n = Math.max(1, [...t].length);
    const tex = ctex(`jps${t}|${color}|${bg}${fk}`, 128, 128 * n, (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = color; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8); c.fillStyle = color; c.font = `bold 96px ${signFont(font, JP_FONT)}`; c.textAlign = 'center'; c.textBaseline = 'middle'; [...t].forEach((ch, i) => c.fillText(ch, w / 2, 64 + i * 128, w - 16)); });
    const hh = 0.45 * n;
    CM(g, 'jpsbox' + n, (add, k) => { k.box(0.5, hh + 0.06, 0.16, '#2b2d31', 0, y - 0.03, 0); k.box(0.04, 0.04, 0.5, '#5a5650', 0, y + hh - 0.2, -0.3); k.box(0.04, 0.04, 0.5, '#5a5650', 0, y + 0.2, -0.3); }, 0.5, 0.4);
    const m = mat(`jpsm${t}|${color}|${bg}${fk}`, () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.25, roughness: 0.6 }));
    // V6 (25): as duas faces numa geometria só (1 draw call a menos por letreiro; Tóquio tem um por fachada)
    const faces = M(g, geo(`jpsfaces${n}`, () => { const a = new THREE.PlaneGeometry(0.45, hh); a.rotateY(PI / 2); a.translate(0.252, hh / 2, 0); const b = new THREE.PlaneGeometry(0.45, hh); b.rotateY(-PI / 2); b.translate(-0.252, hh / 2, 0); const mg = mergeGeometries([a, b], false); a.dispose(); b.dispose(); return mg; }), m, 0, y, 0);
    faces.castShadow = false;
    return g;
  },
});
def('crosswalk', {
  label: 'Faixa de pedestres', category: 'Tóquio', icon: '🦓', collider: 'none', surface: 'stone', defaults: { w: 4, d: 8 },
  // V6 (25): as listras numa geometria só (antes: 1 malha = 1 draw call por listra; Tóquio tem 4 faixas por cruzamento)
  build: p => {
    const g = grp();
    // V7 (V4, 3): p.list = [[x, z, rotY, w, d], …] (coordenadas locais do objeto): todas as faixas de um quadrante
    // numa malha só (antes: 1 objeto e 1 chamada de desenho por faixa)
    const stripes = (w, d) => {
      const n = Math.max(3, Math.floor(d / 0.9));
      const pos = [], nor = [], idx = [];
      for (let i = 0; i < n; i++) {
        const z = -d / 2 + (i + 0.5) * (d / n), b = i * 4;
        pos.push(-w / 2, 0, z - 0.225, w / 2, 0, z - 0.225, w / 2, 0, z + 0.225, -w / 2, 0, z + 0.225);
        nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
        idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
      }
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); bg.setIndex(idx); return bg;
    };
    if (Array.isArray(p.list) && p.list.length) {
      const parts = [], T = new THREE.Matrix4(), R = new THREE.Matrix4();
      for (const [x, z, ry, w0, d0] of p.list) {
        const sg = stripes(+w0 || 2.4, +d0 || 6).toNonIndexed();
        R.makeRotationY(+ry || 0); T.makeTranslation(+x || 0, 0.012, +z || 0); sg.applyMatrix4(T.multiply(R));
        parts.push(sg);
      }
      const merged = mergeGeometries(parts.map(q => { for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; }), false);
      const mm = M(g, merged || parts[0], std('#eeeeea', 0.7), 0, 0, 0); mm.castShadow = false;
      return g;
    }
    const w = +p.w || 4, d = +p.d || 8;
    const geom = geo(`cwalk${w}|${d}`, () => stripes(w, d));
    const mm = M(g, geom, std('#eeeeea', 0.7), 0, 0.012, 0); mm.castShadow = false;
    return g;
  },
});
def('ramen-yatai', {
  label: 'Carrinho de lámen (yatai)', category: 'Tóquio', icon: '🍜', collider: 'box',
  build: () => {
    const g = grp();
    WM(g, 'yatai', (add, k) => { k.box(2.0, 0.9, 0.9, '#8a5a32', 0, 0.25, 0); k.box(2.2, 0.06, 1.1, '#6b4426', 0, 1.15, 0.05); for (const x of [-0.95, 0.95]) for (const z of [-0.4, 0.4]) k.box(0.07, 1.1, 0.07, '#5a3d26', x, 1.2, z); k.box(2.3, 0.08, 1.4, '#3a2416', 0, 2.3, 0.1); });
    CM(g, 'yataiw', (add, k) => { for (const x of [-0.7, 0.7]) { k.cyl(0.28, 0.28, 0.08, '#2b2b2b', x, 0.28, 0.5, 14, PI / 2); } k.cyl(0.22, 0.2, 0.3, '#c9ced6', -0.4, 1.18, -0.1, 14); k.cyl(0.2, 0.18, 0.28, '#c9ced6', 0.3, 1.18, -0.1, 14); }, 0.4, 0.6);
    const tex = ctex('yatainoren', 512, 128, (c, w, h) => { c.fillStyle = '#b3141f'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = `bold 80px ${JP_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ラーメン', w / 2, h / 2 + 4); c.fillStyle = '#7a0a12'; for (let i = 1; i < 5; i++) c.fillRect(i * w / 5 - 2, 20, 4, h); });
    M(g, plane(2.1, 0.45), mat('yatainm', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide })), 0, 2.02, 0.55);
    M(g, geo('yatailant', () => { const s = new THREE.SphereGeometry(0.17, 14, 10); s.scale(1, 1.4, 1); return s; }), glow('#ff5a3a', 1.8, '#d62828'), 1.05, 1.95, 0.75);
    return g;
  },
});
// V8 (B2, item 3): balcão de izakaya de rua (madeira, tampo, noren preto com 居酒屋 e viga). Os clientes sentam em
// banquetas do lado da rua e o cozinheiro fica do outro lado (mesmo arranjo do yatai). Colisor de caixa.
def('izakaya-bar', {
  label: 'Balcão de izakaya (rua)', category: 'Tóquio', icon: '🍶', collider: 'box',
  build: () => {
    const g = grp();
    // madeira, copos, garrafa e as duas lanternas vermelhas nas pontas: uma malha só (WM usa cor por vértice), 1 desenho
    WM(g, 'izbar', (add, k) => {
      k.box(2.4, 0.85, 0.7, '#4a2e1a', 0, 0.42, 0); k.box(2.6, 0.05, 0.85, '#9a6a3c', 0, 0.9, 0.02); k.box(2.5, 0.06, 0.06, '#3a2416', 0, 1.72, 0.36); for (const x of [-1.22, 1.22]) k.box(0.06, 1.8, 0.06, '#3a2416', x, 0.9, 0.36);
      for (const x of [-0.8, -0.3, 0.3, 0.8]) k.cyl(0.05, 0.05, 0.1, '#e8e4dc', x, 0.95, -0.2, 10);
      k.cyl(0.07, 0.07, 0.3, '#2b5c3a', 0.95, 1.05, -0.15, 10);
      for (const x of [-1.22, 1.22]) { k.cyl(0.02, 0.02, 0.22, '#3a2416', x, 1.45, 0.36, 6); k.sph(0.15, '#e0382a', x, 1.3, 0.36, 1, 1.25, 1, 10, 8); }
    });
    const tex = ctex('izakayanoren', 512, 128, (c, w, h) => { c.fillStyle = '#1d1d1d'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd23f'; c.font = `bold 84px ${JP_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('居酒屋', w / 2, h / 2 + 4); });
    M(g, plane(2.2, 0.45), mat('izakayanm', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide })), 0, 1.45, 0.37);
    return g;
  },
});
// V8 (B2, item 4): cachorro (shiba, preto ou branco) barato: corpo, 4 patas, cabeça, orelhas e cauda que abana (tick,
// como o trem de Tóquio). Sem colisor; fica na guia de um idoso que passeia na calçada.
def('dog-jp', {
  label: 'Cachorro (passeio)', category: 'Tóquio', icon: '🐕', collider: 'none', defaults: { seed: 1 },
  build: p => {
    const g = grp(); const cols = ['#c98a3e', '#2a2a2a', '#f2ede4']; const c = cols[(p.seed | 0) % cols.length];
    CM(g, 'dogjp' + c, (add, k) => {
      k.sph(0.2, c, 0, 0.36, 0, 1.5, 0.9, 0.9, 8, 6);      // corpo
      k.sph(0.12, c, 0, 0.5, 0.24, 1, 1, 1, 8, 6);         // cabeça
      k.sph(0.04, '#1d1d1d', 0, 0.47, 0.34, 1, 1, 1, 5, 4); // focinho
      for (const s of [-1, 1]) k.cone(0.035, 0.09, c, s * 0.07, 0.6, 0.24, 4);  // orelhas
      for (const x of [-0.11, 0.11]) for (const z of [-0.13, 0.13]) k.box(0.05, 0.3, 0.05, c, x, 0, z); // 4 patas
    }, 0.9);
    const tailG = grp(); tailG.position.set(0, 0.46, -0.22); tailG.rotation.x = -0.7; g.add(tailG);
    CM(tailG, 'dogtail' + c, (add, k) => k.cyl(0.03, 0.02, 0.28, c, 0, 0.14, 0, 6), 0.9);
    g.traverse(o => { if (o.isMesh) o.castShadow = false; });
    g.userData.animated = true;
    let t = Math.random() * 6;
    return { object: g, tick: dt => { t += dt; tailG.rotation.z = Math.sin(t * 9) * 0.45; } };
  },
});
def('mailbox-jp', { label: 'Caixa de correio (vermelha)', category: 'Tóquio', icon: '📮', collider: 'box', build: () => { const g = grp(); CM(g, 'mailjp', (add, k) => { k.box(0.42, 1.0, 0.4, '#d62828', 0, 0.2, 0); k.box(0.46, 0.06, 0.44, '#b3141f', 0, 1.2, 0); k.box(0.3, 0.03, 0.02, '#1d1d1d', 0, 0.95, 0.21); k.box(0.12, 0.2, 0.12, '#5a5650', 0, 0, 0); k.box(0.2, 0.12, 0.01, '#ffffff', 0, 0.6, 0.205); }, 0.4, 0.2); return g; } });
def('ac-unit', { label: 'Ar-condicionado externo', category: 'Tóquio', icon: '❄️', collider: 'box', build: () => { const g = grp(); CM(g, 'acunit', (add, k) => { k.box(0.8, 0.6, 0.3, '#d9dcdf', 0, 0, 0); k.cyl(0.22, 0.22, 0.02, '#3a3d42', -0.12, 0.3, 0.155, 18, PI / 2); for (let i = 0; i < 6; i++) k.box(0.012, 0.44, 0.01, '#8a8f96', -0.3 + i * 0.07, 0.08, 0.16); k.cyl(0.02, 0.02, 0.8, '#c9ced6', 0.3, 0.6, 0, 6); }, 0.4, 0.3); return g; } });
def('trash-bags', { label: 'Sacos de lixo', category: 'Tóquio', icon: '🛍️', collider: 'none', build: () => { const g = grp(); CM(g, 'tbags', (add, k) => { const r = rng(5); for (let i = 0; i < 6; i++) k.sph(0.25 + r() * 0.1, ['#1d1d1d', '#2a2a2a', '#3a6ea5', '#e9ecee'][i % 4], (r() - 0.5) * 0.9, 0.22, (r() - 0.5) * 0.7, 1, 0.85, 1, 10, 8); }, 0.35, 0.1); return g; } });

// V7 (item 19): campo de flores japonesas numa clareira (~3,4 m). Tipos: cosmos rosa e branco, higanbana vermelho,
// lavanda, nanohana amarela, ajisai azul-violeta. Uma malha só (cor por vértice); sem colisor.
const FLOWER_KINDS = {
  cosmos: ['#ff5fa2', '#ffffff', '#ff8fc0'], higanbana: ['#ff2a1a', '#ff4d1f'], lavanda: ['#8f5cff', '#b07bff'],
  nanohana: ['#ffe000', '#fff13a'], ajisai: ['#3f5bff', '#7b4dff', '#2aa8ff'],
  // V8 (B, item 2): mais espécies para campos coloridos (como em Yotei/Tsushima): lírio (yuri), hortênsia rosa e branca
  yuri: ['#ffc2d1', '#fff4ef', '#ff7f9f'], hortensia: ['#ff9fd0', '#f7f2ff', '#c9b6ff'],
};
def('flower-field', {
  label: 'Campo de flores (japonesas)', category: 'Japão', icon: '🌼', collider: 'none', defaults: { seed: 1, kind: '' },
  build: p => {
    // V7 (item 19, 2ª versão): clareira de 8–15 m (raio = p.r, 4–7,5 m), 320 flores, caules de 0,5–0,9 m,
    // cores saturadas por tipo. Uma malha por campo (cor por vértice) — 1 desenho.
    const g = grp(); const seed = ((p.seed | 0) || 1) % 8; // 8 variações (a geometria é guardada por chave)
    const R0 = Math.min(7.5, Math.max(4, +p.r || 5.5));
    const names = Object.keys(FLOWER_KINDS);
    const kinds = FLOWER_KINDS[p.kind] ? [p.kind] : names.filter((_, i) => (i + seed) % 5 !== 0);
    const r = rng(seed * 31 + 7), n = 420;
    const spots = [];
    for (let i = 0; i < n; i++) {
      const a = r() * PI * 2, d = Math.sqrt(r()) * R0, kind = kinds[i % kinds.length];
      spots.push([Math.cos(a) * d, Math.sin(a) * d, 0.55 + r() * 0.35, FLOWER_KINDS[kind][Math.floor(r() * FLOWER_KINDS[kind].length)]]);
    }
    CM(g, 'flfield' + seed + kinds.join('.') + R0, (add, k) => {
      // clareira: base de terra mais clara e acima da grama do terreno (y 0,06)
      k.cyl(R0 + 0.3, R0 + 0.3, 0.03, '#7d8a3a', 0, 0.06, 0, 10);
      for (const [x, z, h, c] of spots) {
        k.box(0.025, h, 0.025, '#4f8a2e', x, 0.06, z);
        k.sph(0.09, c, x, h + 0.1, z, 1, 0.8, 1, 5, 4); // cabeça ~18 cm de diâmetro
      }
    }, 0.9);
    return g;
  },
});

// V7 (bloco 1): mais árvores japonesas. Cada uma: tronco + copa em 1–2 malhas (cor por vértice, mesmo material).
def('momiji', {
  label: 'Bordo vermelho (momiji)', category: 'Japão', icon: '🍁', collider: 'markers', defaults: { seed: 1 },
  build: p => {
    const g = grp(); const s = (p.seed | 0) % 4; const r = rng(500 + s);
    CM(g, 'momT' + s, (add, k) => { k.cyl(0.1, 0.16, 1.8, '#4a2e22', 0, 0, 0, 7); for (let i = 0; i < 4; i++) { const a = r() * PI * 2; k.rod([0, 1.2, 0], [Math.cos(a) * 0.9, 1.9 + r() * 0.4, Math.sin(a) * 0.9], 0.04, '#4a2e22'); } }, 0.9);
    const cols = ['#b3261e', '#d9472b', '#e8843a', '#c2302a'];
    CM(g, 'momC' + s, (add, k) => { for (let i = 0; i < 46; i++) { const a = r() * PI * 2, d = Math.sqrt(r()) * 1.6; k.sph(0.32 + r() * 0.2, cols[i % 4], Math.cos(a) * d, 2.2 + r() * 0.9, Math.sin(a) * d, 1, 0.7, 1, 6, 4); } }, 0.9);
    col(g, 0.3, 2, 0.3, 0, 0, 0);
    return g;
  },
});
def('niwaki', {
  label: 'Pinheiro podado (niwaki)', category: 'Japão', icon: '🌲', collider: 'box', defaults: { seed: 1 },
  build: p => {
    const g = grp(); const s = (p.seed | 0) % 3; const r = rng(600 + s);
    CM(g, 'niwT' + s, (add, k) => { k.cyl(0.07, 0.14, 1.4, '#5a4030', 0, 0, 0, 7); }, 0.9);
    CM(g, 'niwC' + s, (add, k) => {
      for (const [rad, y] of [[1.4, 1.1], [1.0, 1.8], [0.7, 2.4]]) {
        for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2 + r(); k.sph(rad * 0.42, i % 2 ? '#2e5e3a' : '#3a7048', Math.cos(a) * rad * 0.55, y + r() * 0.1, Math.sin(a) * rad * 0.55, 1.4, 0.45, 1.4, 6, 4); }
        k.sph(rad * 0.5, '#2e5e3a', 0, y, 0, 1.3, 0.45, 1.3, 6, 4);
      }
    }, 0.9);
    col(g, 0.6, 2.6, 0.6, 0, 0, 0);
    return g;
  },
});
def('bamboo-clump', {
  label: 'Touceira de bambu', category: 'Japão', icon: '🎋', collider: 'none', defaults: { seed: 1 },
  build: p => {
    const g = grp(); const s = (p.seed | 0) % 5; const r = rng(700 + s);
    CM(g, 'bamcl' + s, (add, k) => {
      for (let i = 0; i < 14; i++) {
        const a = r() * PI * 2, d = Math.sqrt(r()) * 0.7, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 4 + r() * 3.2;
        k.cyl(0.035, 0.045, h, '#7f9e3e', x, 0, z, 6);
        for (let y = 0.7; y < h; y += 0.55) k.cyl(0.05, 0.05, 0.04, '#55742a', x, y, z, 6);
        for (let j = 0; j < 3; j++) k.box(0.55, 0.012, 0.09, '#4f8a2a', x + 0.25, h * (0.62 + j * 0.12), z, r() * 6.28, 0, 0.35);
      }
    }, 0.8);
    return g;
  },
});
def('ginkgo', {
  label: 'Ginkgo amarelo', category: 'Japão', icon: '🍂', collider: 'markers', defaults: { seed: 1 },
  build: p => {
    const g = grp(); const s = (p.seed | 0) % 3; const r = rng(800 + s);
    CM(g, 'ginT' + s, (add, k) => { k.cyl(0.13, 0.2, 4, '#5b4a3a', 0, 0, 0, 8); }, 0.9);
    CM(g, 'ginC' + s, (add, k) => {
      const cols = ['#f2c230', '#e8b020', '#f7d651'];
      for (let i = 0; i < 40; i++) { const a = r() * PI * 2, d = Math.sqrt(r()) * 2.0; k.sph(0.2, cols[i % 3], Math.cos(a) * d, 3.2 + r() * 1.4, Math.sin(a) * d, 1, 0.25, 1, 6, 3); }
    }, 0.8);
    col(g, 0.3, 2, 0.3, 0, 0, 0);
    return g;
  },
});
def('sugi', {
  label: 'Cedro japonês (sugi)', category: 'Japão', icon: '🌲', collider: 'box', defaults: { seed: 1 },
  build: p => {
    const g = grp(); const s = (p.seed | 0) % 3;
    CM(g, 'sugT' + s, (add, k) => { k.cyl(0.14, 0.22, 1.5, '#6b4a33', 0, 0, 0, 8); }, 0.9);
    CM(g, 'sugC' + s, (add, k) => {
      const cols = ['#2f5a33', '#3f6b3a'];
      for (let i = 0; i < 7; i++) k.cone(1.5 - i * 0.17, 1.6, cols[i % 2], 0, 1.2 + i * 0.9, 0, 9);
      k.cone(0.1, 0.4, '#2f5a33', 0, 8.0, 0, 6);
    }, 0.9);
    col(g, 0.5, 8, 0.5, 0, 0, 0);
    return g;
  },
});
// V8 (J-B): bambu/flores balançam ao vento e as árvores japonesas antigas viram a árvore orgânica (mesmos ids; defs antigas ficam de reserva)
installJpFlora(DEFS, FLOWER_KINDS);

// V7 (bloco 2): colina de fundo (relevo) e escadaria de torii que sobe o morro. Sem colisor (decoração).
// V8 (J-A, A3b): a meia-esfera verde some — o mapa feudal usa relevo real do terreno; pack:hill-jp (mapas salvos) vira um montinho orgânico
// suave (assetsJpTerrain.js). O antigo fica só para o A/B (globalThis.__legacyJpFeudal).
def('hill-jp', {
  label: 'Colina (relevo de fundo)', category: 'Japão', icon: '⛰️', collider: 'none', defaults: { r: 8, h: 4, seed: 1 },
  build: p => (globalThis.__legacyJpFeudal ? legacyHill(p) : buildHill(p)),
});
const legacyHill = p => {
    const g = grp(); const R0 = Math.min(14, Math.max(5, +p.r || 8)), H = Math.min(9, Math.max(2, +p.h || 4)); const s = (p.seed | 0) % 4;
    CM(g, 'hillj' + s + '|' + R0 + '|' + H, (add, k) => {
      const r = rng(900 + s);
      k.sph(R0, '#5d7a3a', 0, -R0 * 0.55 + H, 0, 1, H / R0, 1, 16, 10);
      for (let i = 0; i < 9; i++) { const a = r() * PI * 2, d = R0 * (0.35 + r() * 0.4); k.sph(R0 * (0.25 + r() * 0.15), i % 2 ? '#6e8c44' : '#4f6e33', Math.cos(a) * d, H * (0.3 + r() * 0.3), Math.sin(a) * d, 1, 0.5, 1, 8, 5); }
    }, 0.95);
    return g;
};
def('torii-stair', {
  label: 'Escadaria de torii (morro)', category: 'Japão', icon: '⛩️', collider: 'none', defaults: { n: 4 },
  build: p => {
    const g = grp(); const n = Math.min(6, Math.max(2, +p.n || 4));
    CM(g, 'toriiStair' + n, (add, k) => {
      for (let i = 0; i < n * 3; i++) k.box(2.6, 0.2, 0.7, STONE, 0, i * 0.2, -i * 0.7);
      for (let i = 0; i < n; i++) {
        const z = -i * 2.1 - 0.5, y = i * 0.6;
        for (const s of [-1, 1]) k.cyl(0.2, 0.24, 3.2, VERM, s * 1.3, y, z, 12);
        k.box(3.2, 0.22, 0.22, VERM, 0, y + 2.9, z); // nuki
        k.box(3.8, 0.26, 0.4, VERM, 0, y + 3.25, z); // shimaki
      }
    }, 0.8);
    return g;
  },
});

// V7 (bloco 3): estatuetas de pedra de Tóquio (tanuki com jarra de saquê, kitsune guardião) e gato sentado.
def('tanuki-stone', {
  label: 'Tanuki de pedra', category: 'Tóquio', icon: '🦝', collider: 'box', defaults: {},
  build: () => {
    const g = grp(); CM(g, 'tanukiS', (add, k) => {
      k.sph(0.36, '#8a7d6a', 0, 0.36, 0, 1, 1.1, 0.9, 10, 8);     // corpo
      k.sph(0.24, '#8a7d6a', 0, 0.8, 0.05, 1, 0.9, 0.9, 10, 8);   // cabeça
      k.sph(0.07, '#2a2a2a', 0.1, 0.84, 0.18, 1, 1, 1, 6, 4);     // olhos
      k.sph(0.07, '#2a2a2a', -0.1, 0.84, 0.18, 1, 1, 1, 6, 4);
      k.cyl(0.13, 0.16, 0.3, '#5c4a36', 0.32, 0.0, 0.18, 10);     // jarra de saquê
    }, 0.95);
    col(g, 0.6, 1.1, 0.6, 0, 0, 0);
    g.traverse(o => { if (o.isMesh) o.castShadow = false; }); // V7 (V4, 3): sem sombra (ver kitsune-stone)
    return g;
  },
});
def('kitsune-stone', {
  label: 'Kitsune de pedra (guardião)', category: 'Tóquio', icon: '🦊', collider: 'box', defaults: {},
  build: () => {
    const g = grp(); CM(g, 'kitsuneS', (add, k) => {
      k.cyl(0.2, 0.26, 0.5, '#9a968c', 0, 0, 0, 10);              // base
      k.sph(0.22, '#9a968c', 0, 0.85, 0, 1, 1.2, 0.9, 10, 8);      // corpo sentado
      k.sph(0.16, '#9a968c', 0, 1.3, 0.04, 1, 1, 1, 10, 8);        // cabeça
      for (const s of [-1, 1]) k.cone(0.06, 0.2, '#9a968c', s * 0.08, 1.42, 0.02, 4); // orelhas
      k.sph(0.05, '#c45a2a', 0, 1.3, 0.2, 1, 1, 1, 6, 4);          // boca com colar vermelho
    }, 0.95);
    col(g, 0.5, 1.5, 0.5, 0, 0, 0);
    g.traverse(o => { if (o.isMesh) o.castShadow = false; }); // V7 (V4, 3): estátua pequena não projeta sombra (uma passada a menos)
    return g;
  },
});
def('cat-jp', {
  label: 'Gato sentado', category: 'Tóquio', icon: '🐈', collider: 'none', defaults: { seed: 1 },
  build: p => {
    const g = grp(); const cols = ['#e8a24a', '#2a2a2a', '#f2f2f2', '#8a8a8a']; const c = cols[(p.seed | 0) % cols.length];
    CM(g, 'catjp' + c, (add, k) => {
      k.sph(0.16, c, 0, 0.2, 0, 1, 1.2, 0.9, 8, 6);  // corpo
      k.sph(0.12, c, 0, 0.4, 0.04, 1, 1, 1, 8, 6);   // cabeça
      for (const s of [-1, 1]) k.cone(0.04, 0.09, c, s * 0.06, 0.5, 0.03, 4);  // orelhas
      k.cyl(0.03, 0.03, 0.2, c, 0.14, 0, -0.04, 6);   // rabo
    }, 0.9);
    g.traverse(o => { if (o.isMesh) o.castShadow = false; }); // V7 (V4, 3): gato não projeta sombra (são dezenas na rua)
    return g;
  },
});

// V7 (fechamento): castelo/forte de muralha de pedra com torre de 3 telhados e acampamento de bandidos
// (tendas e fogueira). Sem colisor (decoração); fosso e água ficam por conta do mapa.
// V8 (J-A, A3b): castelo sobre base de pedra inclinada (ishigaki) com telhados curvos (assetsJpTerrain.js); o antigo (morro lathe e caixas) fica
// só para o A/B (globalThis.__legacyJpFeudal). O fosso é posto pelo gerador do mapa (themeFeudal.js).
def('castle-jp', {
  label: 'Castelo/forte (muralha e torre)', category: 'Japão', icon: '🏯', collider: 'none', defaults: { w: 10 },
  build: p => (globalThis.__legacyJpFeudal ? legacyCastle(p) : buildCastle(p)),
});
const legacyCastle = p => {
    const g = grp(); const w = Math.min(16, Math.max(6, +p.w || 10));
    // V7 (V2): o castelo fica no topo de um morro (perfil de revolução, base larga, topo plano H); a muralha e as torres
    // assentam em Y (topo do morro). O fosso (água em anel) é posto pelo gerador do mapa (themeFeudal.js).
    const Y = 5.2;
    CM(g, 'castleW' + w, (add, k) => {
      k.lathe([[10.2, 0], [9.6, 1.0], [9.0, 2.8], [8.5, 4.4], [8.3, Y], [0, Y]], '#5d7a3a', 0, 0, 0, 20);
      k.box(w, 2.2, 0.8, STONE, 0, Y, -w / 2);            // muralhas (frente, fundo e laterais)
      k.box(w, 2.2, 0.8, STONE, 0, Y, w / 2);
      k.box(0.8, 2.2, w, STONE, -w / 2, Y, 0);
      k.box(0.8, 2.2, w, STONE, w / 2, Y, 0);
      k.box(3, 2.8, 2.4, DARKW, 0, Y, w / 2 - 0.2);      // portão
      for (const [x, z] of [[-w / 2, -w / 2], [w / 2, -w / 2], [-w / 2, w / 2], [w / 2, w / 2]]) k.box(1.4, 3.0, 1.4, STONE, x, Y, z); // torres de canto
      // torre central de 3 telhados curvos
      k.box(3.2, 2.6, 3.2, '#e8dcc0', 0, Y, 0);
      for (let i = 0; i < 3; i++) k.box(4.4 - i * 0.9, 0.22, 4.4 - i * 0.9, '#2c2f33', 0, Y + 2.6 + i * 1.2, 0);
      // W4 (Japão): andares entre os telhados (antes os 2º e 3º telhados flutuavam sem parede embaixo)
      for (let i = 1; i < 3; i++) k.box(3.2 - i * 0.75, 0.98, 3.2 - i * 0.75, '#e8dcc0', 0, Y + 2.6 + (i - 1) * 1.2 + 0.22, 0);
      k.box(0.5, 0.5, 0.5, '#2c2f33', 0, Y + 2.6 + 2 * 1.2 + 0.22, 0); // remate no topo
    }, 0.9);
    return g;
};
def('bandit-camp', {
  label: 'Acampamento de bandidos (ronins)', category: 'Japão', icon: '🔥', collider: 'none', defaults: { seed: 1 },
  build: p => {
    const g = grp(); const s = (p.seed | 0) % 3;
    CM(g, 'banditC' + s, (add, k) => {
      for (const [x, z, c] of [[-1.4, 0, '#6b5a3c'], [1.4, 0.6, '#5c4a30'], [0, -1.6, '#7a6a48']]) {
        k.cone(1.1, 1.6, c, x, 0, z, 6);                  // tendas
        k.cyl(0.04, 0.04, 1.8, '#3a2a1e', x, 0, z, 5);     // mastro
      }
      for (let i = 0; i < 4; i++) k.box(0.12, 0.6, 0.12, '#4a3626', 0.3 + (i % 2) * 0.2, 0, -0.3 + Math.floor(i / 2) * 0.4, i * 0.6); // lenha
      k.sph(0.25, '#ffe2a0', 0, 0.3, 0.2, 1, 0.5, 1, 6, 4);   // brasa
    }, 0.9);
    M(g, sph(0.3, 10, 8), glow('#ff8a2a', 2.2, '#c24a12'), 0, 0.6, 0.2);   // chama da fogueira
    return g;
  },
});

// V7 (V3, bloco 1): moinho d'água, barco de pesca e varal de redes (margem do lago e vilarejo de pescadores).
// Malhas simples com material compartilhado (std); sem colisor interno além da caixa do moinho.
def('watermill', {
  label: "Moinho d'água", category: 'Japão', icon: '🌾', collider: 'box', defaults: {},
  build: () => {
    const g = grp(); const WOOD = '#6b4a2e', DARKWD = '#4a3322';
    M(g, box(3.4, 2.6, 2.8), std(WOOD, 0.9), 0, 1.3, 0);                        // casa de madeira
    M(g, box(3.8, 0.16, 3.2), std('#b8a060', 0.95), 0, 2.7, 0);                 // telhado de palha
    M(g, box(0.5, 0.9, 0.9), std(DARKWD), 0, 0.45, 1.5);                        // porta
    // roda d'água: disco de eixo em X, do lado de fora (x = 2.1), com oito pás
    // aro vazado (sem tampa) e quatro raios: a roda lê como roda, não como um bloco
    M(g, geo('watermillRim', () => new THREE.CylinderGeometry(1.5, 1.5, 0.2, 16, 1, true)), std(DARKWD), 2.1, 1.5, 0, 0, 0, PI / 2);
    for (let i = 0; i < 4; i++) M(g, box(0.16, 3.0, 0.16), std(DARKWD), 2.1, 1.5, 0, i * PI / 4, 0, 0);
    M(g, cyl(0.2, 0.2, 0.6, 8), std('#3a2a1e'), 2.1, 1.5, 0, 0, 0, PI / 2);
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; M(g, box(0.5, 0.14, 0.42), std(WOOD, 0.9), 2.1, 1.5 + Math.cos(a) * 1.5, Math.sin(a) * 1.5, a, 0, 0); }
    for (const z of [-1.4, 1.4]) M(g, box(0.22, 2.8, 0.22), std(DARKWD), 2.1, 1.4, z);  // suportes da roda
    return g;
  },
});
def('fishing-boat', {
  label: 'Barco de pesca', category: 'Japão', icon: '🛶', collider: 'none', defaults: { c: '#8a3a22' },
  build: p => {
    const g = grp(); const c = String(p.c || '#8a3a22');
    M(g, box(1.1, 0.3, 2.8), std(c, 0.8), 0, 0.12, 0);                          // casco
    M(g, box(0.9, 0.05, 0.25), std('#c9a46a', 0.9), 0, 0.3, 0.4);                // banco
    M(g, box(0.06, 0.06, 2.4), std('#c9a46a', 0.9), 0.75, 0.42, 0);              // remo
    M(g, box(0.9, 0.04, 0.9), std('#d8c9a0', 0.9), 0, 0.3, -0.9);               // proa com cesto de peixe
    return g;
  },
});
def('fish-net', {
  label: 'Varal de redes de pesca', category: 'Japão', icon: '🎣', collider: 'none', defaults: {},
  build: () => {
    const g = grp(); const WOOD = '#5a4028';
    for (const x of [-1.1, 1.1]) M(g, cyl(0.05, 0.05, 2.2, 6), std(WOOD), x, 1.1, 0);  // mourões
    M(g, box(2.4, 0.06, 0.06), std(WOOD), 0, 2.2, 0);                                  // varal
    M(g, box(2.1, 1.1, 0.02), std('#c9c2a6', 0.95), 0, 1.6, 0.01);                      // rede secando
    return g;
  },
});

// V8 (Tóquio vivo, passo 3): corvos no fio, bicicletas estacionadas numa malha só, tampa de bueiro, fileira de
// pachinko (telas emissivas, sem luz real), santuário de beira de rua e trem parado. Cada um é uma ou duas malhas
// (cor por vértice ou material já existente); nenhum shader ou programa novo.
def('crows', {
  label: 'Corvos no fio', category: 'Tóquio', icon: '🐦', collider: 'none', defaults: { n: 4 },
  build: p => {
    const g = grp(); const n = Math.max(2, Math.min(6, +p.n || 4));
    const cm = CM(g, 'crows' + n, (add, k) => {
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 0.28, z = (i % 2) * 0.05;
        k.sph(0.09, '#15151a', x, 0.1, z, 1.2, 1, 0.9, 6, 4);   // corpo
        k.sph(0.045, '#15151a', x + 0.03, 0.2, z, 1, 1, 1, 5, 4); // cabeça
      }
    }, 0.8);
    cm.castShadow = false;
    return g;
  },
});
def('bike-rack', {
  label: 'Bicicletas estacionadas', category: 'Tóquio', icon: '🚲', collider: 'box', defaults: { n: 3 },
  build: p => {
    const g = grp(); const n = Math.max(1, Math.min(5, +p.n || 3));
    const cm = CM(g, 'bikes' + n, (add, k) => {
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 0.62, col = ['#c8202a', '#2a4f8a', '#e8e8e4', '#202020', '#1f7a46'][i % 5];
        k.torus(0.33, 0.022, '#1b1b1b', x, 0.36, -0.5, 0, PI / 2); // rodas no plano do quadro
        k.torus(0.33, 0.022, '#1b1b1b', x, 0.36, 0.5, 0, PI / 2);
        k.rod([x, 0.36, -0.5], [x, 0.85, 0], 0.02, col);             // quadro
        k.rod([x, 0.85, 0], [x, 0.36, 0.5], 0.02, col);
        k.rod([x, 0.85, 0], [x, 1.0, -0.25], 0.016, '#222222');      // selim
        k.rod([x, 0.85, 0], [x, 1.02, 0.5], 0.016, '#222222');       // guidom
      }
    }, 0.6);
    cm.castShadow = false;
    return g;
  },
});
def('manhole', {
  label: 'Tampa de bueiro (vapor)', category: 'Tóquio', icon: '⭕', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    const cm = CM(g, 'manhole', (add, k) => {
      k.cyl(0.42, 0.42, 0.02, '#3a3a3e', 0, 0, 0, 16);
      for (let i = -2; i <= 2; i++) k.box(0.7, 0.012, 0.03, '#5a5a60', 0, 0.022, i * 0.14);
    }, 0.9);
    cm.castShadow = false;
    return g;
  },
});
def('pachinko-row', {
  label: 'Fileira de pachinko', category: 'Tóquio', icon: '🎰', collider: 'box', defaults: { n: 6, c: '#e8e4dc', glow: '#ff4fd8' },
  build: p => {
    const g = grp(); const n = Math.max(2, Math.min(8, +p.n || 6)), W = 0.9, body = String(p.c || '#e8e4dc'), glw = String(p.glow || '#ff4fd8');
    // W4 (Japão): k.box usa y = BASE da caixa (antes o corpo flutuava a 0,8 m e a moldura ficava na frente da tela, que sumia).
    // Agora: base apoiada no chão, corpo, moldura cromada (face em z=0.33), tela de canvas por cima (z=0.335), bandeja de bolinhas.
    CM(g, 'pachb2' + n + body + glw, (add, k) => {
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * W;
        k.box(W - 0.06, 0.3, 0.7, '#3a3d42', x, 0, 0.05);            // base
        k.box(W - 0.06, 1.68, 0.6, body, x, 0.3, 0);                // caixa da máquina
        k.box(W - 0.04, 0.08, 0.64, glw, x, 1.98, 0);               // tampa colorida no topo
        k.box(W - 0.08, 1.08, 0.04, '#d9dde4', x, 0.88, 0.31);      // moldura cromada (face em z=0.33)
        k.box(W - 0.16, 0.07, 0.24, '#c4c9d2', x, 0.78, 0.4);       // bandeja
        k.box(W - 0.16, 0.05, 0.02, '#e9edf3', x, 0.85, 0.51);      // borda da bandeja
        k.box(0.2, 0.04, 0.02, '#ffcc33', x - 0.2, 0.5, 0.305);     // entrada de moedas
        k.cyl(0.07, 0.07, 0.05, '#d4a017', x + 0.2, 0.43, 0.325, 12, PI / 2); // manete
        for (const [bx, bz] of [[-0.22, 0.42], [-0.07, 0.46], [0.08, 0.42], [0.2, 0.47], [0.0, 0.38]]) k.sph(0.022, '#eef1f6', x + bx, 0.867, bz, 1, 1, 1, 6, 4); // bolinhas
      }
    }, 0.45);
    // telas: uma malha só (sem luz real), uma por máquina no painel frontal, com a mesma textura de canvas (painel com pinos, visor e cabeçalho)
    const tex = ctex('pachscr' + glw, 192, 288, (c, w, h) => {
      c.fillStyle = '#0c0f2a'; c.fillRect(0, 0, w, h);
      const hd = c.createLinearGradient(0, 0, w, 0); hd.addColorStop(0, glw); hd.addColorStop(0.5, '#ffffff'); hd.addColorStop(1, glw);
      c.fillStyle = hd; c.fillRect(0, 0, w, 40);
      c.fillStyle = '#0c0f2a'; for (let i = 0; i < 9; i++) c.fillRect(8 + i * 21, 12, 10, 16);
      const bg = c.createLinearGradient(0, 40, 0, h); bg.addColorStop(0, '#1b2a6a'); bg.addColorStop(1, '#2a0f3f');
      c.fillStyle = bg; c.fillRect(0, 40, w, h - 40);
      c.fillStyle = '#d7dce6'; for (let r = 0; r < 14; r++) for (let q = 0; q < 10; q++) { const px = 10 + q * 18 + (r % 2 ? 9 : 0), py = 52 + r * 16; if (px < w - 6 && !(px > 38 && px < w - 38 && py > 78 && py < 168)) { c.beginPath(); c.arc(px, py, 2.2, 0, 7); c.fill(); } }
      c.strokeStyle = '#e8ecf4'; c.lineWidth = 4; c.beginPath(); c.moveTo(10, 262); c.quadraticCurveTo(10, 60, w / 2, 56); c.quadraticCurveTo(w - 10, 60, w - 10, 262); c.stroke();
      c.fillStyle = '#05060f'; c.fillRect(34, 76, w - 68, 96);
      const lcd = c.createLinearGradient(0, 80, 0, 168); lcd.addColorStop(0, '#ff3d9a'); lcd.addColorStop(0.5, '#ffd23f'); lcd.addColorStop(1, '#2bd4ff');
      c.fillStyle = lcd; c.fillRect(40, 82, w - 80, 84);
      c.fillStyle = '#fff'; c.font = 'bold 54px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('777', w / 2, 126);
      for (const [lx, ly, lc] of [[26, 70, '#ff3b30'], [w - 26, 70, '#30d158'], [26, 180, '#0a84ff'], [w - 26, 180, '#ffd23f'], [w / 2, 190, '#ff4fd8']]) { c.fillStyle = lc; c.beginPath(); c.arc(lx, ly, 7, 0, 7); c.fill(); }
      c.fillStyle = '#05060f'; c.fillRect(w / 2 - 14, 258, 28, 22); c.fillStyle = '#ffd23f'; c.fillRect(w / 2 - 10, 264, 20, 4);
    });
    const sg = geo('pachscrg' + n, () => { const pl = []; for (let i = 0; i < n; i++) { const a = new THREE.PlaneGeometry(W - 0.16, 1.0); a.translate((i - (n - 1) / 2) * W, 1.42, 0.335); pl.push(a); } const m = mergeGeometries(pl, false); pl.forEach(q => q.dispose()); return m; });
    const sm = M(g, sg, mat('pachsm' + glw, () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.1, roughness: 0.5 })), 0, 0, 0);
    sm.castShadow = false;
    return g;
  },
});
def('hokora', {
  label: 'Santuário de beira de rua (hokora)', category: 'Japão', icon: '⛩️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    const cm = CM(g, 'hokora', (add, k) => {
      k.box(0.9, 0.7, 0.8, '#c9c2b0', 0, 0.35, 0);            // corpo de pedra
      k.box(0.44, 0.5, 0.02, VERM, 0, 0.3, 0.41);             // porta vermelha
      k.box(1.25, 0.1, 1.1, '#2a2a2a', 0, 0.75, 0);            // telhado
      k.box(1.0, 0.06, 0.9, '#3a3a3a', 0, 0.8, 0);
      k.box(1.3, 0.12, 1.2, '#8a8478', 0, 0.06, 0);            // degraus
    }, 0.9);
    cm.castShadow = true;
    return g;
  },
});
// V8 (Tóquio vivo, passo 4): plataforma, trilho, guarda-corpo da plataforma e catraca da estação.
def('platform-jp', {
  label: 'Plataforma de estação', category: 'Tóquio', icon: '🚉', collider: 'none', defaults: { l: 16, w: 2.5 },
  build: p => {
    const g = grp(); const L = Math.max(6, Math.min(40, +p.l || 16)), W = Math.max(1.6, Math.min(4, +p.w || 2.5));
    CM(g, 'plat' + L + '_' + W, (add, k) => {
      k.box(L, 0.22, W, '#9b9c9f', 0, 0.11, 0);             // laje da plataforma
      k.box(L, 0.024, 0.14, '#e9c46a', 0, 0.23, W / 2 - 0.2); // faixa amarela na borda da linha
      for (let x = -L / 2 + 1; x < L / 2 - 0.5; x += 2.5) k.box(0.02, 0.005, W - 0.3, '#6e7075', x, 0.225, 0); // juntas
    }, 0.85);
    return g;
  },
});
def('track-jp', {
  label: 'Trilho (linha de trem)', category: 'Tóquio', icon: '🛤️', collider: 'none', defaults: { l: 16 },
  build: p => {
    const g = grp(); const L = Math.max(6, Math.min(40, +p.l || 16));
    CM(g, 'track' + L, (add, k) => {
      k.box(L, 0.16, 2.0, '#6b6a66', 0, 0.08, 0);            // brita
      for (let x = -L / 2 + 0.3; x < L / 2; x += 0.6) k.box(0.14, 0.05, 2.0, '#5a4028', x, 0.185, 0); // dormentes
      for (const z of [-0.72, 0.72]) k.box(L, 0.07, 0.07, '#8c8f94', 0, 0.245, z); // trilhos
    }, 0.8, 0.3);
    return g;
  },
});
def('guard-jp', {
  label: 'Guarda-corpo da plataforma', category: 'Tóquio', icon: '🚧', collider: 'box', defaults: { l: 16 },
  build: p => {
    const g = grp(); const L = Math.max(6, Math.min(40, +p.l || 16));
    CM(g, 'guard' + L, (add, k) => {
      for (let x = -L / 2; x <= L / 2 + 1e-6; x += 2) k.box(0.06, 1.0, 0.06, '#3a3d42', x, 0.5, 0); // postes
      k.box(L, 0.05, 0.05, '#c9ccd1', 0, 1.0, 0);             // corrimão
      k.box(L, 0.04, 0.04, '#c9ccd1', 0, 0.45, 0);            // travessa
    }, 0.5, 0.5);
    return g;
  },
});
def('turnstile-jp', {
  label: 'Catraca de metrô', category: 'Tóquio', icon: '🚪', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'turnstile', (add, k) => {
      k.box(0.36, 1.0, 0.5, '#c9ccd1', 0, 0.5, 0);           // coluna
      k.box(0.36, 0.06, 0.5, '#2b2d31', 0, 1.03, 0);          // tampo
      k.box(0.5, 0.05, 0.05, '#e8b923', 0.25, 0.82, 0);        // braço (barra)
      k.box(0.08, 0.02, 0.6, '#8a8f98', 0, 0.02, 0.0);        // pé
    }, 0.4, 0.6);
    const scr = M(g, new THREE.PlaneGeometry(0.22, 0.12), glow('#2bffb8', 1.4, '#0a1a14'), 0, 0.92, 0.26);
    scr.castShadow = false;
    return g;
  },
});
// V8 (Tóquio vivo, passo 4): trem parado que anda de um lado ao outro do pátio (vai, para na plataforma, volta).
// params.amp = curso (m) para cada lado do centro; 0 = parado. Só o tempo do relógio dita a posição (todos os
// clientes ficam parecidos). Sem sombra (a passada de sombra não roda por quadro) e sem colisor (o guarda-corpo protege).
def('train-jp', {
  label: 'Trem (2 vagões, anda na plataforma)', category: 'Tóquio', icon: '🚆', collider: 'none', defaults: { l: 12, amp: 0 },
  build: p => {
    const g = grp(); const L = Math.max(6, Math.min(16, +p.l || 12)), cl = L / 2, amp = Math.max(0, +p.amp || 0);
    const cm = CM(g, 'trainb' + L, (add, k) => {
      for (let i = 0; i < 2; i++) {
        const x = -L / 2 + cl * (i + 0.5), c = i ? '#e8e4dc' : '#1f6fb5';
        k.box(cl - 0.12, 2.5, 2.6, c, x, 1.55, 0);             // carroceria
        k.box(cl - 0.1, 0.45, 2.64, '#c8202a', x, 0.7, 0);    // faixa vermelha
        k.box(cl - 0.14, 0.12, 2.2, '#2b2d31', x, 2.84, 0);   // teto
        k.box(cl - 0.2, 0.06, 2.1, '#1b1b1b', x, 0.12, 0);     // chassi
      }
    }, 0.6);
    cm.castShadow = false;
    // janelas acesas (emissivo, sem luz real): uma malha só dos dois lados
    const wins = []; for (let i = 0; i < 2 * 5; i++) for (const s of [-1, 1]) { const a = new THREE.PlaneGeometry(0.7, 0.55); a.rotateY(s > 0 ? 0 : PI); a.translate(-L / 2 + (L / 10) * (i + 0.5), 1.9, s * 1.31); wins.push(a); }
    const wg = mergeGeometries(wins, false); wins.forEach(q => q.dispose());
    const wm = M(g, wg, glow('#ffe7a0', 0.9, '#2a2418'), 0, 0, 0); wm.castShadow = false;
    if (!amp) return g;
    g.userData.animated = true;
    // ciclo de 14 s: vai (3,5 s), para na plataforma (3 s), volta (3,5 s), para (4 s)
    const P = 14, ease = u => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u)));
    return { object: g, tick: () => {
      const t = (Date.now() / 1000) % P;
      let x;
      if (t < 3.5) x = -amp + 2 * amp * ease(t / 3.5);
      else if (t < 6.5) x = amp;
      else if (t < 10) x = amp - 2 * amp * ease((t - 6.5) / 3.5);
      else x = -amp;
      g.position.x = x;
    } };
  },
});

// V8 (B, item 4): conjunto fundido de Tóquio — vários objetos sem colisor (sacos de lixo, fios) de uma
// quadra numa entidade só. Cada item é [id, x, y, z, ry, params] (coordenadas locais ao conjunto); a geometria de
// cada peça é levada ao lugar e as malhas são fundidas por material e sombra (uma malha por grupo, não uma por peça).
// Se as peças não puderem ser fundidas (atributos diferentes), cada uma fica como malha separada.
const JP_SET_IDS = ['trash-bags', 'power-wires'];
def('jp-set', {
  label: 'Conjunto de Tóquio (fundido)', category: 'Tóquio', icon: '📦', collider: 'none', defaults: { items: [] },
  build: p => {
    const g = grp(); const buckets = new Map(), loose = [];
    for (const it of (Array.isArray(p.items) ? p.items : [])) {
      const [id, x, y, z, ry, params] = it, d = DEFS[id];
      if (!d || !JP_SET_IDS.includes(id)) continue;
      const sub = d.build(params || {});
      sub.position.set(x, y, z); sub.rotation.set(0, ry || 0, 0); sub.updateMatrixWorld(true);
      sub.traverse(o => {
        if (!o.isMesh || !o.visible || !o.geometry) return;
        const key = o.material.uuid + (o.castShadow ? '|s' : '|n');
        const gg = o.geometry.clone().applyMatrix4(o.matrixWorld);
        if (!buckets.has(key)) buckets.set(key, { mat: o.material, shadow: o.castShadow, geos: [] });
        buckets.get(key).geos.push(gg);
      });
    }
    for (const b of buckets.values()) {
      let merged = null;
      try { merged = mergeGeometries(b.geos, false); } catch { merged = null; }
      if (merged) { b.geos.forEach(q => q.dispose()); const m = new THREE.Mesh(merged, b.mat); m.castShadow = b.shadow; m.receiveShadow = true; g.add(m); }
      else for (const q of b.geos) { const m = new THREE.Mesh(q, b.mat); m.castShadow = b.shadow; m.receiveShadow = true; g.add(m); }
    }
    return g;
  },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
export const ASIA_IDS = Object.keys(DEFS);
export { KANJI };
