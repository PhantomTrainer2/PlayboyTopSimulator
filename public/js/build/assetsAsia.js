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
import './themeFootprints.js';
import { signFont } from '../engine/signFonts.js';

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const JP_FONT = '"Yu Gothic", "Meiryo", "MS Gothic", "Noto Sans CJK JP", "Hiragino Sans", sans-serif';
const VERM = '#c8321f', DARKW = '#3a2416', STONE = '#9a968c';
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
def('pagoda', {
  label: 'Pagode (5 andares)', category: 'Japão', icon: '🏯', collider: 'box', surface: 'wood',
  build: () => {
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
  },
});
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
    CM(g, `zenrocks${w}|${d}`, (add, k) => { k.sph(0.5, '#6e6a62', -w * 0.2, 0.15, -d * 0.1, 1.3, 0.8, 1); k.sph(0.3, '#7a766e', -w * 0.2 + 0.6, 0.1, -d * 0.1 + 0.3, 1, 0.7, 1.2); k.sph(0.4, '#66625a', w * 0.21, 0.12, d * 0.17, 1.1, 0.9, 0.9); k.sph(0.28, '#3f5a2c', -w * 0.2 - 0.3, 0.32, -d * 0.1 - 0.15, 1.2, 0.3, 1); k.sph(0.22, '#3f5a2c', w * 0.21 + 0.2, 0.36, d * 0.17, 1.2, 0.3, 1); }, 0.9);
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
def('sakura', {
  label: 'Cerejeira (sakura)', category: 'Japão', icon: '🌸', collider: 'markers', defaults: { seed: 1 },
  build: p => {
    const g = grp(); const s = (p.seed | 0) % 5;
    CM(g, 'sakuratrunk' + s, (add, k) => { const r = rng(40 + s); k.cyl(0.14, 0.22, 2.2, '#4a3226', 0, 0, 0, 8); for (let i = 0; i < 5; i++) { const a = r() * PI * 2; k.rod([0, 1.8 + r() * 0.5, 0], [Math.cos(a) * 1.6, 2.6 + r() * 0.8, Math.sin(a) * 1.6], 0.06, '#4a3226'); } }, 0.9);
    const blossom = M(g, colored('sakurabl' + s, (add, k) => { const r = rng(90 + s); for (let i = 0; i < 16; i++) { const a = r() * PI * 2, d = 0.6 + r() * 1.3; k.sph(0.55 + r() * 0.45, ['#f6c6d6', '#f2b3c8', '#fbd8e3', '#eaa1b9'][i % 4], Math.cos(a) * d, 2.6 + r() * 1.2, Math.sin(a) * d, 1, 0.75, 1, 8, 6); } }), mat('sakuram', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, emissive: new THREE.Color('#3a1a22'), emissiveIntensity: 0.25 })));
    blossom.castShadow = true;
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
    for (const s of [-1, 1]) M(g, plane(0.45, hh), m, s * 0.252, y + hh / 2, 0, 0, s * PI / 2, 0);
    return g;
  },
});
def('crosswalk', {
  label: 'Faixa de pedestres', category: 'Tóquio', icon: '🦓', collider: 'none', surface: 'stone', defaults: { w: 4, d: 8 },
  build: p => { const g = grp(); const w = +p.w || 4, d = +p.d || 8; const n = Math.max(3, Math.floor(d / 0.9)); const m = std('#eeeeea', 0.7); const pg = plane(w, 0.45); for (let i = 0; i < n; i++) { const mm = M(g, pg, m, 0, 0.012, -d / 2 + (i + 0.5) * (d / n), -PI / 2); mm.castShadow = false; } return g; },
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
def('mailbox-jp', { label: 'Caixa de correio (vermelha)', category: 'Tóquio', icon: '📮', collider: 'box', build: () => { const g = grp(); CM(g, 'mailjp', (add, k) => { k.box(0.42, 1.0, 0.4, '#d62828', 0, 0.2, 0); k.box(0.46, 0.06, 0.44, '#b3141f', 0, 1.2, 0); k.box(0.3, 0.03, 0.02, '#1d1d1d', 0, 0.95, 0.21); k.box(0.12, 0.2, 0.12, '#5a5650', 0, 0, 0); k.box(0.2, 0.12, 0.01, '#ffffff', 0, 0.6, 0.205); }, 0.4, 0.2); return g; } });
def('ac-unit', { label: 'Ar-condicionado externo', category: 'Tóquio', icon: '❄️', collider: 'box', build: () => { const g = grp(); CM(g, 'acunit', (add, k) => { k.box(0.8, 0.6, 0.3, '#d9dcdf', 0, 0, 0); k.cyl(0.22, 0.22, 0.02, '#3a3d42', -0.12, 0.3, 0.155, 18, PI / 2); for (let i = 0; i < 6; i++) k.box(0.012, 0.44, 0.01, '#8a8f96', -0.3 + i * 0.07, 0.08, 0.16); k.cyl(0.02, 0.02, 0.8, '#c9ced6', 0.3, 0.6, 0, 6); }, 0.4, 0.3); return g; } });
def('trash-bags', { label: 'Sacos de lixo', category: 'Tóquio', icon: '🛍️', collider: 'none', build: () => { const g = grp(); CM(g, 'tbags', (add, k) => { const r = rng(5); for (let i = 0; i < 6; i++) k.sph(0.25 + r() * 0.1, ['#1d1d1d', '#2a2a2a', '#3a6ea5', '#e9ecee'][i % 4], (r() - 0.5) * 0.9, 0.22, (r() - 0.5) * 0.7, 1, 0.85, 1, 10, 8); }, 0.35, 0.1); return g; } });

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
export const ASIA_IDS = Object.keys(DEFS);
export { KANJI };
