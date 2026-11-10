// V7 (pacote T, item 21) — objetos da cidade fantasma estilo Silent Hill (catálogo "Terror", "pack:<id>"):
// cartaz de desaparecido (poste/parede), fita de isolamento, abismo na rua (a cidade "acaba"), papéis espalhados,
// pá fincada num monte de terra, barricada de madeira com aviso e gancho de açougue no teto (para os pendurados).
// Barato: decalques de canvas em cache, peças fundidas por cor de vértice; nada anima por quadro.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { PI, geo, mat, std, M, grp, CM, ctex, plane, box, cyl } from './kit3d.js';
import './horrorCity.js'; // tamanhos (registerFootprints) ficam lá, sem THREE

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const decal = (key, tex, extra = {}) => mat('hsdec' + key, () => new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide, ...extra }));

const NAMES = ['LÚCIA M.', 'PEDRO A.', 'CHERYL', 'ANA B.', 'JOÃO V.', 'MARIA T.', 'TÉO', 'HELENA'];
function posterTex(v) {
  return ctex('hs-poster' + v, 192, 256, (c, w, h) => {
    c.fillStyle = ['#e9e3d2', '#f2efe6', '#e2d8bf', '#dcd4c4'][v % 4]; c.fillRect(0, 0, w, h);
    // manchas de umidade e sangue
    for (let i = 0; i < 9; i++) { c.fillStyle = `rgba(${90 + i * 7},${70 + i * 3},40,${0.05 + (i % 3) * 0.03})`; c.beginPath(); c.arc((i * 53) % w, (i * 97) % h, 18 + (i * 13) % 30, 0, PI * 2); c.fill(); }
    c.fillStyle = '#b3141f'; c.font = 'bold 34px Arial Black, Arial, sans-serif'; c.textAlign = 'center';
    c.fillText(v % 2 ? 'DESAPARECIDA' : 'DESAPARECIDO', w / 2, 40);
    // foto: silhueta escura com o rosto riscado
    c.fillStyle = '#3a3633'; c.fillRect(46, 56, 100, 112);
    c.fillStyle = '#8c857a'; c.beginPath(); c.arc(96, 98, 22, 0, PI * 2); c.fill(); c.fillRect(66, 124, 60, 44);
    if (v % 3 === 0) { c.strokeStyle = '#1a0707'; c.lineWidth = 5; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(72 + i * 4, 80); c.lineTo(122 - i * 3, 118); c.stroke(); } }
    c.fillStyle = '#1d1b1a'; c.font = 'bold 20px Arial, sans-serif'; c.fillText(NAMES[v % NAMES.length], w / 2, 192);
    c.font = '13px Arial, sans-serif'; c.fillText('Vista pela última vez', w / 2, 212); c.fillText('perto do lago, à noite.', w / 2, 228);
    c.fillStyle = 'rgba(110,8,12,0.75)'; c.beginPath(); c.ellipse(150, 240, 24, 10, 0.3, 0, PI * 2); c.fill();
    if (v % 2) { c.fillStyle = '#5a0a0e'; c.font = 'bold 15px Arial, sans-serif'; c.fillText('ELA NÃO VOLTA', w / 2, 250); }
  });
}
def('missing-poster', {
  label: 'Cartaz de desaparecido', category: 'Terror', icon: '📄', collider: 'none', defaults: { v: 0, y: 1.5 },
  build: p => { const g = grp(); const v = (p.v | 0) % 8; const m = M(g, plane(0.36, 0.48), decal('p' + v, posterTex(v)), 0, +p.y || 1.5, 0.012, 0, 0, ((v % 5) - 2) * 0.03); m.castShadow = false; return g; },
});

function tapeTex() {
  return ctex('hs-tape', 256, 32, (c, w, h) => {
    c.fillStyle = '#f2c81a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#121212'; c.font = 'bold 18px Arial, sans-serif'; c.textBaseline = 'middle';
    for (let x = 4; x < w; x += 128) c.fillText('NÃO ULTRAPASSE', x, h / 2 + 1);
  }, { repeat: [1, 1] });
}
def('police-tape', {
  label: 'Fita de isolamento (entre dois postes)', category: 'Terror', icon: '🚧', collider: 'none', defaults: { length: 3 },
  build: p => {
    const g = grp(); const L = Math.max(0.6, Math.min(12, +p.length || 3));
    for (const s of [-1, 1]) { M(g, cyl(0.03, 0.035, 1.0, 8), std('#d8d0c0', 0.6), s * L / 2, 0.5, 0); M(g, cyl(0.13, 0.15, 0.04, 10), std('#3a3a3a', 0.8), s * L / 2, 0.02, 0); }
    const t = M(g, plane(L, 0.075), decal('tape', tapeTex(), { roughness: 0.6 }), 0, 0.92, 0, 0, 0, 0.02);
    t.castShadow = false;
    const t2 = M(g, plane(L, 0.075), decal('tape', tapeTex(), { roughness: 0.6 }), 0, 0.55, 0, 0, 0, -0.03);
    t2.castShadow = false;
    return g;
  },
});

function chasmTex() {
  return ctex('hs-chasm', 256, 256, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.62, 'rgba(4,3,3,1)'); g.addColorStop(0.78, 'rgba(30,24,20,0.85)'); g.addColorStop(1, 'rgba(40,34,30,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(15,12,10,0.9)'; c.lineWidth = 3;
    for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; c.beginPath(); c.moveTo(w / 2 + Math.cos(a) * 92, h / 2 + Math.sin(a) * 92); c.lineTo(w / 2 + Math.cos(a + 0.1) * 124, h / 2 + Math.sin(a + 0.1) * 124); c.stroke(); }
  });
}
def('road-chasm', {
  label: 'Abismo na rua (a cidade acaba aqui)', category: 'Terror', icon: '🕳️', collider: 'box', defaults: { w: 8, d: 6 },
  build: p => {
    const g = grp(); const w = +p.w || 8, d = +p.d || 6;
    const m = M(g, plane(w, d), decal('chasm', chasmTex(), { roughness: 1, depthWrite: false }), 0, 0.075, 0, -PI / 2); m.castShadow = false; m.receiveShadow = false;
    // bordas quebradas do asfalto e vergalhões
    // bordas quebradas do asfalto em volta (lajes tortas)
    for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; M(g, box(1.1, 0.14, 0.45), std('#3c3c3e', 0.95), Math.cos(a) * w * 0.47, 0.05, Math.sin(a) * d * 0.47, 0.18 * Math.sin(i * 2.3), -a + PI / 2, 0.12 * Math.cos(i * 1.7)).castShadow = false; }
    return g;
  },
});

function paperTex(v) {
  return ctex('hs-paper' + v, 256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      c.save(); c.translate(30 + ((i * 71 + v * 13) % 196), 30 + ((i * 113 + v * 29) % 196)); c.rotate(i * 1.3 + v);
      c.fillStyle = ['#e8e2d0', '#f0ece2', '#d9cfb6'][i % 3]; c.fillRect(-22, -30, 44, 60);
      c.fillStyle = 'rgba(40,40,40,0.55)'; for (let l = 0; l < 7; l++) c.fillRect(-16, -22 + l * 7, 26 + (l * 7) % 8, 1.6);
      if (i % 4 === 0) { c.fillStyle = 'rgba(100,6,10,0.7)'; c.beginPath(); c.arc(8, 10, 9, 0, PI * 2); c.fill(); }
      c.restore();
    }
  });
}
def('paper-litter', {
  label: 'Papéis espalhados no chão', category: 'Terror', icon: '🗞️', collider: 'none', defaults: { v: 0, s: 1.4 },
  build: p => { const g = grp(); const v = (p.v | 0) % 3; const s = +p.s || 1.4; const m = M(g, plane(s, s), decal('pl' + v, paperTex(v)), 0, 0.014, 0, -PI / 2); m.castShadow = false; m.receiveShadow = true; return g; },
});

def('shovel-dirt', {
  label: 'Pá fincada num monte de terra', category: 'Terror', icon: '⛏️', collider: 'none',
  build: () => { const g = grp(); CM(g, 'hsshovel', (add, k) => { k.sph(0.45, '#4a3a2a', 0, 0, 0, 1.4, 0.45, 1); k.cyl(0.018, 0.018, 1.05, '#6b4a2a', 0.1, 0.25, 0.05, 6); k.box(0.2, 0.26, 0.02, '#7a7d80', 0.1, 0.16, 0.05); k.box(0.16, 0.03, 0.03, '#6b4a2a', 0.1, 1.28, 0.05); }, 0.9); return g; },
});

function warnTex() {
  return ctex('hs-warn', 256, 64, (c, w, h) => {
    c.fillStyle = '#d8d2c2'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#8a0c12'; c.font = 'bold 30px Arial Black, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('INTERDITADO', w / 2, h / 2 + 2);
  });
}
def('barricade-wood', {
  label: 'Barricada de madeira (interditado)', category: 'Terror', icon: '🚧', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'hsbarr', (add, k) => {
      for (const s of [-1, 1]) { k.box(0.08, 1.1, 0.08, '#5a4a3a', s * 1.1, 0, 0); k.box(0.5, 0.06, 0.08, '#4a3a2a', s * 1.1, 0, 0); }
      k.box(2.5, 0.16, 0.05, '#7a6a52', 0, 0.5, 0.05); k.box(2.5, 0.16, 0.05, '#6e5e48', 0, 0.85, 0.05);
      add(new THREE.BoxGeometry(2.4, 0.12, 0.04), '#6a5a44', 0, 0.3, 0.08, 0, 0, 0.32);
    }, 0.9);
    const s = M(g, plane(0.9, 0.22), mat('hswarn', () => new THREE.MeshStandardMaterial({ map: warnTex(), roughness: 0.8 })), 0, 0.85, 0.082); s.castShadow = false;
    return g;
  },
});

def('meat-hook-ceiling', {
  label: 'Gancho de açougue no teto', category: 'Terror', icon: '🪝', collider: 'none', defaults: { y: 2.9 },
  build: p => { const g = grp(); CM(g, 'hshook', (add, k) => { k.cyl(0.012, 0.012, 0.35, '#5a5d60', 0, -0.35, 0, 6); add(new THREE.TorusGeometry(0.06, 0.01, 6, 12, PI * 1.4), '#7a7d80', 0, -0.42, 0, 0, 0, PI * 0.8); }, 0.5, 0.6, 0, +p.y || 2.9, 0); return g; },
});

void geo;
export const SILENT_IDS = Object.keys(DEFS);
for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
