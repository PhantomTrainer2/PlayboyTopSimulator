// Objetos de terror v2 (pacote G, pedido 61): paredes sujas (decalques de sujeira, mofo, infiltração e
// rachaduras), manchas e arrastos de sangue, mãos ensanguentadas, teias, vísceras, cadáveres, partes de corpo,
// carne crescendo na parede, moscas e monstros macabros (rastejante, alto sem rosto, massa de carne com olhos,
// enforcado balançando, cão esfolado, vulto enfaixado). Registrados como "pack:<id>" (catálogo "Terror").
// Barato: texturas de canvas em cache (4 variações), decalques sem colisão e sem escrever profundidade,
// monstros com peças fundidas por cor de vértice e animação leve no tick (sem luzes próprias).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import './horrorDecor.js';
import { PI, geo, mat, std, glow, M, grp, colored, CM, ctex, rng, part, plane } from './kit3d.js';

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };

// ------------------------------------------------------------------ texturas (canvas, em cache)
function blob(c, x, y, r, color, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color.replace('A', a)); g.addColorStop(1, color.replace('A', 0));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, PI * 2); c.fill();
}
/** Sujeira de parede: infiltração escorrendo, umidade subindo, mofo, rachaduras e marcas. */
function grimeTex(v) {
  return ctex('hgrime' + v, 256, 320, (c, w, h) => {
    const r = rng(101 + v * 17);
    c.clearRect(0, 0, w, h);
    // umidade subindo do chão (borda irregular)
    c.fillStyle = 'rgba(40,32,22,.55)';
    c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) c.lineTo(x, h - 50 - r() * 40 - Math.sin(x * 0.05 + v) * 18);
    c.lineTo(w, h); c.fill();
    for (let i = 0; i < 30; i++) blob(c, r() * w, h - r() * 90, 20 + r() * 40, 'rgba(30,24,16,A)', 0.25);
    // manchas de infiltração escorrendo do teto
    for (let i = 0; i < 3 + v; i++) {
      const x = 20 + r() * (w - 40), len = 80 + r() * 200, wd = 6 + r() * 18;
      const g = c.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, 'rgba(70,52,30,.6)'); g.addColorStop(1, 'rgba(70,52,30,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(x - wd, 0);
      for (let y = 0; y <= len; y += 10) c.lineTo(x - wd * (1 - y / len) + Math.sin(y * 0.1 + i) * 3, y);
      for (let y = len; y >= 0; y -= 10) c.lineTo(x + wd * (1 - y / len) + Math.sin(y * 0.12 + i) * 3, y);
      c.fill();
      blob(c, x, 6, wd * 3, 'rgba(60,45,25,A)', 0.45);
    }
    // mofo (pontos verde-escuros agrupados)
    for (let k = 0; k < 2 + (v % 3); k++) {
      const cx = r() * w, cy = r() * h * 0.7;
      for (let i = 0; i < 160; i++) {
        const a = r() * PI * 2, d = Math.pow(r(), 0.6) * 46;
        c.fillStyle = `rgba(${20 + r() * 25},${35 + r() * 30},${20 + r() * 15},${0.35 + r() * 0.4})`;
        c.beginPath(); c.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, 1 + r() * 3.5, 0, PI * 2); c.fill();
      }
    }
    // rachaduras
    c.strokeStyle = 'rgba(15,12,10,.7)'; c.lineWidth = 1.4;
    for (let k = 0; k < 2; k++) {
      let x = r() * w, y = r() * h * 0.6;
      c.beginPath(); c.moveTo(x, y);
      for (let i = 0; i < 14; i++) { x += (r() - 0.5) * 24; y += 6 + r() * 14; c.lineTo(x, y); if (r() < 0.2) { c.moveTo(x, y); } }
      c.stroke();
    }
    // marcas de mãos sujas / fuligem
    for (let i = 0; i < 12; i++) blob(c, r() * w, r() * h, 8 + r() * 30, 'rgba(20,18,16,A)', 0.18);
  });
}
/** Sangue na parede: mãos arrastadas, respingos e escorridos. */
function bloodWallTex(v) {
  return ctex('hblood' + v, 256, 320, (c, w, h) => {
    const r = rng(303 + v * 29);
    c.clearRect(0, 0, w, h);
    const red = a => `rgba(${90 + r() * 40},${4 + r() * 8},${8 + r() * 10},${a})`;
    const hand = (x, y, s, rot) => {
      c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = red(0.85);
      c.beginPath(); c.ellipse(0, 0, 13 * s, 16 * s, 0, 0, PI * 2); c.fill();
      for (let f = 0; f < 4; f++) { c.beginPath(); c.ellipse(-10 * s + f * 7 * s, -22 * s - (f === 1 || f === 2 ? 4 * s : 0), 3 * s, 9 * s, 0, 0, PI * 2); c.fill(); }
      c.beginPath(); c.ellipse(15 * s, -2 * s, 3.5 * s, 8 * s, -0.8, 0, PI * 2); c.fill();
      // arrasto para baixo
      c.fillStyle = red(0.5); c.fillRect(-12 * s, 0, 24 * s, 40 * s + r() * 60);
      c.restore();
    };
    if (v % 2 === 0) for (let i = 0; i < 2 + v; i++) hand(40 + r() * (w - 80), 60 + r() * 120, 0.8 + r() * 0.5, (r() - 0.5) * 0.6);
    // arrasto horizontal (corpo encostado)
    if (v >= 1) { c.fillStyle = red(0.6); c.beginPath(); c.moveTo(0, 180); for (let x = 0; x <= w; x += 10) c.lineTo(x, 170 + Math.sin(x * 0.04) * 12 + r() * 8); for (let x = w; x >= 0; x -= 10) c.lineTo(x, 205 + Math.sin(x * 0.05) * 10 + r() * 8); c.fill(); }
    // respingos
    const cx = w * (0.3 + r() * 0.4), cy = 90 + r() * 80;
    for (let i = 0; i < 90; i++) { const a = r() * PI * 2, d = Math.pow(r(), 1.6) * 110; c.fillStyle = red(0.6 + r() * 0.35); c.beginPath(); c.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, 1 + r() * 5 * (1 - d / 120), 0, PI * 2); c.fill(); }
    // escorridos
    for (let i = 0; i < 10 + v * 4; i++) { const x = r() * w, y = 60 + r() * 160, len = 20 + r() * 120; c.fillStyle = red(0.7); c.fillRect(x, y, 2 + r() * 3, len); c.beginPath(); c.arc(x + 2, y + len, 3, 0, PI * 2); c.fill(); }
  });
}
/** Manchas no chão: sujeira, mofo, sangue seco com pegadas e rastro de arrasto. */
function floorTex(v) {
  return ctex('hfloor' + v, 256, 256, (c, w, h) => {
    const r = rng(505 + v * 13);
    c.clearRect(0, 0, w, h);
    const blood = v >= 2;
    const col = blood ? 'rgba(70,6,10,A)' : v === 1 ? 'rgba(28,40,22,A)' : 'rgba(38,30,20,A)';
    for (let i = 0; i < 26; i++) blob(c, w / 2 + (r() - 0.5) * w * 0.6, h / 2 + (r() - 0.5) * h * 0.6, 14 + r() * 50, col, blood ? 0.55 : 0.4);
    if (blood) {
      // rastro de arrasto + pegadas
      c.strokeStyle = 'rgba(80,6,10,.55)'; c.lineWidth = 22; c.lineCap = 'round';
      c.beginPath(); c.moveTo(w * 0.5, h * 0.5); c.bezierCurveTo(w * 0.7, h * 0.65, w * 0.6, h * 0.85, w * 0.85, h); c.stroke();
      c.fillStyle = 'rgba(70,6,10,.6)';
      for (let i = 0; i < 5; i++) { const x = w * 0.2 + i * 18 + (i % 2) * 10, y = h * 0.9 - i * 34; c.beginPath(); c.ellipse(x, y, 6, 12, -0.3, 0, PI * 2); c.fill(); c.beginPath(); c.arc(x - 2, y - 15, 5, 0, PI * 2); c.fill(); }
    }
    for (let i = 0; i < 40; i++) { c.fillStyle = blood ? 'rgba(60,4,8,.6)' : 'rgba(20,16,12,.4)'; c.beginPath(); c.arc(r() * w, r() * h, 1 + r() * 3, 0, PI * 2); c.fill(); }
  });
}
function webTex() {
  // teia pendurada de cima (centro do topo), em leque para baixo
  return ctex('hweb2', 256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = 'rgba(232,232,226,.6)'; c.lineWidth = 1.2;
    const r = rng(9), ox = w / 2, rays = 11;
    for (let i = 0; i <= rays; i++) { const a = (i / rays) * PI; c.beginPath(); c.moveTo(ox, 0); c.lineTo(ox + Math.cos(a) * w, Math.sin(a) * h * 1.1); c.stroke(); }
    for (let k = 1; k < 10; k++) {
      const rad = k * 24 + r() * 6;
      c.beginPath();
      for (let i = 0; i <= rays; i++) { const a = (i / rays) * PI, x = ox + Math.cos(a) * rad, y = Math.sin(a) * rad; if (i) c.quadraticCurveTo(ox + Math.cos(a - PI / rays / 2) * rad * 0.88, Math.sin(a - PI / rays / 2) * rad * 0.88, x, y); else c.moveTo(x, y); }
      c.stroke();
    }
    c.fillStyle = 'rgba(220,220,215,.22)'; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(ox + (r() - 0.5) * 120, r() * 100, 6 + r() * 14, 0, PI * 2); c.fill(); }
  });
}
const decalMat = (key, tex, extra = {}) => mat('hdec' + key, () => new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...extra }));

// ------------------------------------------------------------------ decalques
def('grime-wall', {
  label: 'Sujeira na parede', category: 'Terror', icon: '🟫', collider: 'none', defaults: { v: 0, w: 2, h: 2.6 },
  build: p => { const g = grp(); const v = (p.v | 0) % 4; const w = +p.w || 2, h = +p.h || 2.6; const m = M(g, plane(w, h), decalMat('g' + v, grimeTex(v)), 0, h / 2, 0.012); m.castShadow = false; return g; },
});
def('blood-smear', {
  label: 'Sangue na parede (mãos/arrasto)', category: 'Terror', icon: '🩸', collider: 'none', defaults: { v: 0, w: 1.6, h: 2.0 },
  build: p => { const g = grp(); const v = (p.v | 0) % 4; const w = +p.w || 1.6, h = +p.h || 2; const m = M(g, plane(w, h), decalMat('b' + v, bloodWallTex(v), { roughness: 0.3 }), 0, h / 2 + 0.1, 0.014); m.castShadow = false; return g; },
});
def('floor-stain', {
  label: 'Mancha no chão', category: 'Terror', icon: '🟤', collider: 'none', defaults: { v: 0, s: 1.6 },
  build: p => { const g = grp(); const v = (p.v | 0) % 4; const s = +p.s || 1.6; const m = M(g, plane(s, s), decalMat('f' + v, floorTex(v), { roughness: v >= 2 ? 0.25 : 0.9 }), 0, 0.012, 0, -PI / 2); m.castShadow = false; m.receiveShadow = true; return g; },
});
def('cobweb', {
  label: 'Teia de aranha (canto do teto)', category: 'Terror', icon: '🕸️', collider: 'none', defaults: { y: 2.9 },
  build: p => { const g = grp(); const m = M(g, geo('hwebg2', () => { const pg = new THREE.PlaneGeometry(0.7, 0.7); pg.translate(0, -0.35, 0); return pg; }), mat('hwebm2', () => new THREE.MeshStandardMaterial({ map: webTex(), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 1 })), 0, +p.y || 2.9, 0, 0.6); m.castShadow = false; return g; },
});

// ------------------------------------------------------------------ vísceras, corpos, carne
const FLESH = ['#7a1e22', '#8f2a2a', '#5e1418', '#a33a35', '#c45a4c'];
def('gore-pile', {
  label: 'Vísceras', category: 'Terror', icon: '🫀', collider: 'none',
  build: () => { const g = grp(); CM(g, 'gore', (add, k) => { const r = rng(7); for (let i = 0; i < 9; i++) k.sph(0.06 + r() * 0.09, FLESH[i % 5], (r() - 0.5) * 0.6, 0.04, (r() - 0.5) * 0.5, 1.3, 0.55, 1); for (let i = 0; i < 4; i++) k.torus(0.08 + r() * 0.05, 0.025, '#b0514a', (r() - 0.5) * 0.5, 0.05, (r() - 0.5) * 0.4, PI / 2 + (r() - 0.5) * 0.4, r() * 3, PI * 1.6); k.box(0.7, 0.004, 0.6, '#3a0507', 0, 0.002, 0); }, 0.28, 0.1); return g; },
});
/** Corpo humano deitado (cor por vértice; rasgado e ensanguentado). */
function body(k, { skin = '#b9a99a', cloth = '#3d3a36', blood = '#5a0a0e', torn = true } = {}) {
  k.box(0.38, 0.2, 0.62, cloth, 0, 0.0, 0); // tronco
  k.sph(0.11, skin, 0, 0.11, -0.43, 1, 0.9, 1.05); // cabeça
  k.box(0.1, 0.1, 0.55, cloth, -0.13, 0.0, 0.58); k.box(0.1, 0.1, 0.55, cloth, 0.13, 0.0, 0.58); // pernas
  k.box(0.09, 0.08, 0.5, skin, -0.3, 0.02, -0.05, 0.4); k.box(0.09, 0.08, 0.5, skin, 0.32, 0.02, 0.05, -0.5); // braços
  if (torn) { k.box(0.24, 0.03, 0.3, blood, 0, 0.2, -0.05); k.sph(0.07, '#8f2a2a', 0.05, 0.22, 0.02, 1.4, 0.5, 1); }
  k.box(1.2, 0.004, 1.0, blood, 0.1, 0.002, 0.1);
}
def('corpse', {
  label: 'Cadáver', category: 'Terror', icon: '💀', collider: 'none', holdable: false,
  build: p => { const g = grp(); const v = (p.v | 0) % 3; CM(g, 'corpse' + v, (add, k) => body(k, [{}, { skin: '#9fa59a', cloth: '#5a4a3a' }, { skin: '#c8b8a8', cloth: '#e8e4dc', blood: '#4a0508' }][v]), 0.6); return g; },
});
def('body-part', {
  label: 'Membro decepado', category: 'Terror', icon: '🦴', collider: 'none', holdable: true,
  build: p => { const g = grp(); const leg = (p.v | 0) % 2; CM(g, 'bpart' + leg, (add, k) => { if (leg) { k.box(0.11, 0.11, 0.45, '#3d3a36', 0, 0.0, 0); k.box(0.1, 0.12, 0.2, '#2a2420', 0, 0, 0.3); } else { k.box(0.08, 0.07, 0.42, '#b9a99a', 0, 0.0, 0); k.sph(0.05, '#b9a99a', 0, 0.035, 0.25, 1, 0.6, 1.3); } k.cyl(0.05, 0.05, 0.02, '#8f2a2a', 0, 0.05, -0.22, 10, PI / 2); k.cyl(0.015, 0.015, 0.05, '#e8e0cc', 0, 0.05, -0.24, 6, PI / 2); k.box(0.4, 0.004, 0.5, '#4a0508', 0, 0.002, -0.1); }, 0.5); return g; },
});
def('flesh-growth', {
  label: 'Carne crescendo na parede', category: 'Terror', icon: '🫁', collider: 'none',
  build: () => {
    const g = grp();
    const pulse = part(grp()); g.add(pulse);
    CM(pulse, 'flesh', (add, k) => { const r = rng(21); for (let i = 0; i < 14; i++) k.sph(0.08 + r() * 0.2, FLESH[i % 5], (r() - 0.5) * 1.4, 0.3 + r() * 1.6, 0.02 + r() * 0.08, 1, 1, 0.45); for (let i = 0; i < 8; i++) k.rod([(r() - 0.5) * 1.6, r() * 2.2, 0.03], [(r() - 0.5) * 1.6, r() * 2.2, 0.03], 0.012, '#3a0a14'); }, 0.25, 0.05);
    g.userData.animated = true;
    let t = Math.random() * 6;
    return { object: g, tick: dt => { t += dt; const s = 1 + Math.sin(t * 1.7) * 0.025; pulse.scale.set(s, s, 1 + Math.sin(t * 1.7) * 0.15); } };
  },
});
def('flies', {
  label: 'Moscas', category: 'Terror', icon: '🪰', collider: 'none',
  build: () => {
    const g = grp();
    const n = 26;
    const geom = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geom, mat('hflies', () => new THREE.PointsMaterial({ color: 0x0a0a0a, size: 0.035, sizeAttenuation: true })));
    pts.frustumCulled = false;
    g.add(pts);
    const ph = Array.from({ length: n }, () => [Math.random() * 6, 0.6 + Math.random() * 1.6, 0.15 + Math.random() * 0.45, 0.2 + Math.random() * 0.9]);
    g.userData.animated = true;
    let t = 0;
    return {
      object: g,
      tick: dt => {
        t += dt;
        for (let i = 0; i < n; i++) { const [p, sp, rad, hy] = ph[i]; pos[i * 3] = Math.cos(t * sp * 3 + p) * rad + Math.sin(t * 7 + i) * 0.03; pos[i * 3 + 1] = hy + Math.sin(t * sp * 2.3 + p * 2) * 0.15; pos[i * 3 + 2] = Math.sin(t * sp * 2.7 + p) * rad; }
        geom.attributes.position.needsUpdate = true;
      },
      dispose: () => geom.dispose(),
    };
  },
});

// ------------------------------------------------------------------ monstros
const SKIN = '#8d8a80', DSKIN = '#6f6a62';
def('monster-crawler', {
  label: 'Monstro: rastejante', category: 'Terror', icon: '🕷️', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'mcrawl', (add, k) => {
      k.box(0.3, 0.16, 0.7, SKIN, 0, 0.5, 0); k.sph(0.13, SKIN, 0, 0.64, 0.42, 1, 1, 1.1); // tronco e cabeça torcida
      for (const s of [-1, 1]) { k.rod([s * 0.14, 0.55, 0.28], [s * 0.45, 0.35, 0.55], 0.035, SKIN); k.rod([s * 0.45, 0.35, 0.55], [s * 0.55, 0.0, 0.7], 0.03, DSKIN); k.rod([s * 0.14, 0.52, -0.3], [s * 0.42, 0.42, -0.6], 0.04, SKIN); k.rod([s * 0.42, 0.42, -0.6], [s * 0.5, 0.0, -0.75], 0.035, DSKIN); }
      for (let i = 0; i < 6; i++) k.sph(0.025, '#5a5650', 0, 0.58, -0.3 + i * 0.1, 1, 0.6, 1); // espinha saltada
      k.box(0.08, 0.025, 0.02, '#1a0808', 0, 0.58, 0.54); // boca
    }, 0.55);
    const eyes = part(grp()); g.add(eyes);
    M(eyes, geo('mceyes', () => { const a = new THREE.SphereGeometry(0.018, 8, 6); const b = a.clone(); a.translate(-0.045, 0.68, 0.53); b.translate(0.045, 0.68, 0.53); return mergeG([a, b]); }), glow('#ffe9c0', 1.2, '#2a2010'));
    g.userData.animated = true;
    let t = Math.random() * 9;
    return { object: g, tick: dt => { t += dt; g.children[0].rotation.z = Math.sin(t * 9) * (Math.sin(t * 0.7) > 0.85 ? 0.04 : 0.004); } };
  },
});
function mergeG(list) { const out = []; for (const x of list) out.push(x.index ? x.toNonIndexed() : x); const pos = []; for (const x of out) pos.push(...x.attributes.position.array); const nor = []; for (const x of out) nor.push(...x.attributes.normal.array); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g; }
def('monster-tall', {
  label: 'Monstro: alto sem rosto', category: 'Terror', icon: '👤', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'mtall', (add, k) => {
      k.box(0.12, 1.1, 0.12, '#151618', -0.1, 0, 0); k.box(0.12, 1.1, 0.12, '#151618', 0.1, 0, 0); // pernas
      k.box(0.42, 0.85, 0.22, '#1b1c1f', 0, 1.1, 0); k.box(0.05, 0.6, 0.01, '#d8d4cc', 0, 1.3, 0.115); // terno e camisa
      for (const s of [-1, 1]) { k.rod([s * 0.24, 1.88, 0], [s * 0.36, 1.1, 0.05], 0.05, '#1b1c1f'); k.rod([s * 0.36, 1.1, 0.05], [s * 0.38, 0.45, 0.1], 0.03, '#e8e2d8'); for (let f = 0; f < 4; f++) k.rod([s * 0.38, 0.45, 0.1], [s * (0.36 + f * 0.015), 0.22, 0.12 + f * 0.012], 0.008, '#e8e2d8'); }
      k.cyl(0.05, 0.06, 0.18, '#e8e2d8', 0, 1.95, 0, 8);
    }, 0.7);
    const head = part(grp()); head.position.set(0, 2.13, 0); g.add(head);
    CM(head, 'mtallhead', (add, k) => { k.sph(0.15, '#efeae2', 0, 0.16, 0, 0.9, 1.2, 0.95); }, 0.35);
    g.userData.animated = true;
    let t = Math.random() * 9;
    return { object: g, tick: dt => { t += dt; head.rotation.z = Math.sin(t * 0.35) * 0.35; head.rotation.x = Math.sin(t * 0.21) * 0.12; } };
  },
});
def('monster-flesh', {
  label: 'Monstro: massa de carne', category: 'Terror', icon: '🫀', collider: 'box',
  build: () => {
    const g = grp();
    const body = part(grp()); g.add(body);
    CM(body, 'mflesh', (add, k) => {
      const r = rng(33);
      for (let i = 0; i < 16; i++) k.sph(0.25 + r() * 0.3, FLESH[i % 5], (r() - 0.5) * 1.0, 0.25 + r() * 0.7, (r() - 0.5) * 0.9, 1, 0.85, 1);
      k.box(0.5, 0.12, 0.08, '#1a0204', 0, 0.55, 0.62); // boca
      for (let i = 0; i < 9; i++) k.cone(0.025, 0.09, '#e8e0cc', -0.2 + i * 0.05, 0.55, 0.64, 6, PI); // dentes
      for (let i = 0; i < 9; i++) k.cone(0.025, 0.08, '#e8e0cc', -0.2 + i * 0.05, 0.6, 0.64, 6);
    }, 0.3, 0.05);
    // olhos (muitos)
    const eyeG = geo('mfeye', () => new THREE.SphereGeometry(0.07, 12, 8));
    const pupilG = geo('mfpupil', () => new THREE.SphereGeometry(0.032, 8, 6));
    const r = rng(77);
    const eyes = [];
    for (let i = 0; i < 7; i++) {
      const e = part(grp()); const a = r() * PI * 1.2 - PI * 0.1;
      e.position.set(Math.cos(a) * 0.5 * (0.6 + r() * 0.5), 0.75 + r() * 0.5, Math.sin(a) * 0.45 + 0.25); body.add(e);
      M(e, eyeG, std('#efe6d6', 0.25), 0, 0, 0, 0, 0, 0, 0.6 + r() * 0.7);
      M(e, pupilG, std('#120808', 0.2), 0, 0, 0.055);
      eyes.push(e);
    }
    g.userData.animated = true;
    let t = Math.random() * 9;
    return { object: g, tick: dt => { t += dt; const s = 1 + Math.sin(t * 1.3) * 0.04; body.scale.set(s, 1 + Math.sin(t * 1.3 + 1) * 0.05, s); eyes.forEach((e, i) => { e.rotation.y = Math.sin(t * 0.8 + i) * 0.6; e.rotation.x = Math.cos(t * 0.6 + i * 2) * 0.3; }); } };
  },
});
def('monster-hanged', {
  label: 'Monstro: enforcado (balança)', category: 'Terror', icon: '🪢', collider: 'none',
  build: () => {
    const g = grp();
    const sw = part(grp()); sw.position.y = 2.9; g.add(sw);
    CM(sw, 'mhang', (add, k) => {
      k.cyl(0.012, 0.012, 0.6, '#8a7a5a', 0, -0.6, 0, 6); // corda
      k.sph(0.11, '#a8b0a4', 0, -0.72, 0.02, 1, 1.05, 1); k.box(0.36, 0.62, 0.2, '#4a4038', 0, -1.45, 0); // cabeça e tronco
      k.box(0.08, 0.55, 0.08, '#a8b0a4', -0.22, -1.45, 0); k.box(0.08, 0.55, 0.08, '#a8b0a4', 0.22, -1.45, 0);
      k.box(0.12, 0.75, 0.12, '#2e2a26', -0.09, -2.2, 0); k.box(0.12, 0.75, 0.12, '#2e2a26', 0.09, -2.2, 0);
      k.box(0.2, 0.3, 0.02, '#5a0a0e', 0.02, -1.35, 0.105);
    }, 0.6);
    g.userData.animated = true;
    let t = Math.random() * 9;
    return { object: g, tick: dt => { t += dt; sw.rotation.z = Math.sin(t * 0.9) * 0.07; sw.rotation.y = Math.sin(t * 0.35) * 0.6; } };
  },
});
def('monster-dog', {
  label: 'Monstro: cão esfolado', category: 'Terror', icon: '🐕', collider: 'box',
  build: () => {
    const g = grp();
    const b = part(grp()); g.add(b);
    CM(b, 'mdog', (add, k) => {
      k.box(0.3, 0.3, 0.8, '#8f2a2a', 0, 0.45, 0); for (let i = 0; i < 6; i++) k.box(0.32, 0.03, 0.04, '#e8e0cc', 0, 0.62, -0.25 + i * 0.1); // costelas
      for (const [x, z] of [[-0.11, 0.3], [0.11, 0.3], [-0.11, -0.3], [0.11, -0.3]]) k.box(0.07, 0.48, 0.07, '#7a1e22', x, 0, z);
      k.box(0.2, 0.2, 0.32, '#a33a35', 0, 0.42, 0.52); k.box(0.16, 0.06, 0.2, '#e8e0cc', 0, 0.36, 0.66); // cabeça baixa e mandíbula
      for (let i = 0; i < 6; i++) k.cone(0.012, 0.04, '#f2ead8', -0.05 + i * 0.02, 0.42, 0.74, 5, PI);
      k.sph(0.025, '#ffd27a', -0.07, 0.5, 0.64); k.sph(0.025, '#ffd27a', 0.07, 0.5, 0.64);
    }, 0.32, 0.05);
    g.userData.animated = true;
    let t = Math.random() * 9;
    return { object: g, tick: dt => { t += dt; b.scale.y = 1 + Math.sin(t * 3.2) * 0.025; b.position.y = Math.sin(t * 3.2) * 0.006; } };
  },
});
def('monster-wrapped', {
  label: 'Monstro: vulto enfaixado', category: 'Terror', icon: '🧟', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'mwrap', (add, k) => {
      k.cone(0.32, 1.25, '#8e8676', 0, 0, 0, 12); // vestido manchado
      k.box(0.34, 0.5, 0.2, '#9a9282', 0, 1.15, 0); k.box(0.3, 0.25, 0.012, '#6a1015', 0.02, 1.15, 0.105);
      k.rod([-0.18, 1.6, 0], [-0.3, 1.0, 0.12], 0.04, '#cfc8b8'); k.rod([0.18, 1.6, 0], [0.32, 1.05, 0.18], 0.04, '#cfc8b8');
      k.box(0.03, 0.45, 0.07, '#8a9097', 0.33, 0.62, 0.2); // lâmina
    }, 0.75);
    const head = part(grp()); head.position.set(0, 1.78, 0); g.add(head);
    CM(head, 'mwraphead', (add, k) => { k.sph(0.13, '#d6cfbf', 0, 0, 0, 1, 1.15, 1); for (let i = 0; i < 6; i++) k.torus(0.125, 0.012, '#bfb6a2', 0, -0.1 + i * 0.04, 0, PI / 2 + (i % 2 ? 0.2 : -0.2)); k.box(0.12, 0.05, 0.02, '#5a0a0e', 0, -0.04, 0.12); }, 0.8);
    g.userData.animated = true;
    let t = Math.random() * 9;
    return { object: g, tick: dt => { t += dt; const tw = Math.sin(t * 0.5) > 0.9; head.rotation.z = tw ? Math.sin(t * 40) * 0.25 : Math.sin(t * 0.4) * 0.1; head.rotation.y = Math.sin(t * 0.3) * 0.3; } };
  },
});

export const HORROR_IDS = Object.keys(DEFS);
export const MONSTERS = ['monster-crawler', 'monster-tall', 'monster-flesh', 'monster-hanged', 'monster-dog', 'monster-wrapped'];
for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
// tamanhos (para o gerador e a validação) ficam em build/horrorDecor.js (sem THREE)

