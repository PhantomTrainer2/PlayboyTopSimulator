// Objetos de terror v2 (pacote G, pedido 61): paredes sujas (decalques de sujeira, mofo, infiltração e
// rachaduras), manchas e arrastos de sangue, mãos ensanguentadas, teias, vísceras, cadáveres, partes de corpo,
// carne crescendo na parede, moscas e monstros macabros (rastejante, alto sem rosto, massa de carne com olhos,
// enforcado balançando, cão esfolado, vulto enfaixado). Registrados como "pack:<id>" (catálogo "Terror").
// Barato: texturas de canvas em cache (4 variações), decalques sem colisão e sem escrever profundidade,
// monstros com peças fundidas por cor de vértice e animação leve no tick (sem luzes próprias).
// V9 (3.3): pelo catálogo e pelos geradores, rastejante/alto/massa/cão viram tokens de terror (MONSTER_TOKEN); os props
// deles ficam só para mapas já salvos. Enforcado e vulto enfaixado seguem como cenário, remodelados (loft, sem caixas).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { MONSTER_TOKEN } from './horrorDecor.js';
import { PI, geo, mat, std, glow, vcol, M, grp, colored, CM, ctex, rng, part, plane } from './kit3d.js';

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
// ------------------------------------------------------------------ corpos de cenário (V9, 3.3): sem caixas nem primitivas cruas
/**
 * "Pele" em anéis ao longo de um caminho: cada ponto é [x, y, z, rx, rz] (curva Catmull-Rom), o raio varia e `fold` cria
 * dobras/cavidades (o fundo da dobra escurece). Várias peças numa geometria só (cor por vértice, 1 desenho), normais suaves.
 */
function loft() {
  const pos = [], col = [], idx = [];
  const c = new THREE.Color(), T = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), P = new THREE.Vector3();
  const cr = (a, b, d, e, f) => 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f * f * f);
  const vert = (p, color, k) => { pos.push(p.x, p.y, p.z); c.set(color).multiplyScalar(Math.max(0.2, k)); col.push(c.r, c.g, c.b); };
  return {
    /** color: '#hex' ou (s 0..1, ângulo, ponto) → '#hex'; fold(s, ângulo, ponto) → fração do raio. */
    add(path, color, { seg = 10, sub = 5, fold = null } = {}) {
      const n = (path.length - 1) * sub + 1, at = [], base = pos.length / 3;
      for (let i = 0; i < n; i++) {
        const u = i / sub, k = Math.min(path.length - 2, Math.floor(u)), f = u - k;
        const A = path[Math.max(0, k - 1)], B = path[k], C = path[k + 1], D = path[Math.min(path.length - 1, k + 2)];
        at.push(B.map((_, j) => cr(A[j], B[j], C[j], D[j], f)));
      }
      const colorAt = (s, a, p) => (typeof color === 'function' ? color(s, a, p) : color);
      U.set(1, 0, 0);
      for (let i = 0; i < n; i++) {
        const q = at[i], a = at[Math.max(0, i - 1)], b = at[Math.min(n - 1, i + 1)], s = i / (n - 1);
        T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        U.addScaledVector(T, -U.dot(T)); // transporte paralelo: o anel não torce
        if (U.lengthSq() < 1e-4) U.set(0, 0, 1).addScaledVector(T, -T.z);
        U.normalize(); V.crossVectors(T, U);
        const rx = Math.max(0.001, q[3]), rz = Math.max(0.001, q[4]);
        for (let j = 0; j < seg; j++) {
          const an = j / seg * PI * 2, cu = Math.cos(an) * rx, sv = Math.sin(an) * rz;
          P.set(q[0] + U.x * cu + V.x * sv, q[1] + U.y * cu + V.y * sv, q[2] + U.z * cu + V.z * sv);
          const f = fold ? fold(s, an, P) : 0;
          if (f) P.set(q[0] + (U.x * cu + V.x * sv) * (1 + f), q[1] + (U.y * cu + V.y * sv) * (1 + f), q[2] + (U.z * cu + V.z * sv) * (1 + f));
          vert(P, colorAt(s, an, P), 1 + f * 2.2);
        }
      }
      for (let i = 0; i < n - 1; i++) {
        for (let j = 0; j < seg; j++) {
          const A = base + i * seg + j, B = base + i * seg + (j + 1) % seg, C = A + seg, D = B + seg;
          idx.push(A, B, C, B, D, C);
        }
      }
      // tampas
      for (const [i, flip] of [[0, true], [n - 1, false]]) {
        const q = at[i], m = pos.length / 3, r0 = base + i * seg;
        P.set(q[0], q[1], q[2]); vert(P, colorAt(i ? 1 : 0, 0, P), 1);
        for (let j = 0; j < seg; j++) { const a = r0 + j, b = r0 + (j + 1) % seg; idx.push(m, flip ? b : a, flip ? a : b); }
      }
    },
    /** floor: nada passa abaixo desta altura (o pano encosta no chão). */
    geometry(floor = -Infinity) {
      for (let i = 1; i < pos.length; i += 3) if (pos[i] < floor) pos[i] = floor;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const out = g.toNonIndexed(); g.dispose();
      out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
      return out;
    },
  };
}
/** Laço horizontal (corda) em volta de um corpo: raio para os lados, para a frente e para trás; `lift` inclina para +x. */
const hoop = (y, rx, zf, zb, z = 0, lift = 0, th = 0.011) => Array.from({ length: 17 }, (_, i) => { const a = i / 16 * PI * 2, s = Math.sin(a); return [Math.cos(a) * rx, y + Math.cos(a) * lift, z + s * (s > 0 ? zf : zb), th, th]; });
const twist = (s, a) => 0.22 * Math.sin(a * 2 + s * 70); // gomos da corda
/** Mistura a mancha na cor do pano: borda irregular, mais forte no miolo (nunca uma figura de bordas retas). */
const stain = (color, dirt, p, x, y, r, k = 1) => {
  const d = Math.hypot(p.x - x, (p.y - y) * 0.8) + r * (0.28 * Math.sin(p.x * 93 + p.y * 41) + 0.2 * Math.sin(p.y * 127 - p.x * 57));
  const t = Math.max(0, Math.min(1, (r - d) / (r * 0.6))) * k;
  return t ? new THREE.Color(color).lerp(new THREE.Color(dirt), t) : color;
};

/** Enforcado: a origem é a ponta de cima da corda (2,9 m); os pés ficam em −2,2. */
function hangedBody() {
  const L = loft();
  const SKIN = '#9da391', BRUISE = '#5b3a48', HAIR = '#1d1712', SHIRT = '#6a6152', PANTS = '#3a342e', ROPE = '#9a8358', STAIN = '#451a18';
  // corda, nó de correr ao lado da orelha e o laço em volta do pescoço
  L.add([[0, 0, 0, 0.012, 0.012], [0.008, -0.2, -0.004, 0.012, 0.012], [0.03, -0.42, -0.01, 0.012, 0.012], [0.055, -0.6, -0.012, 0.013, 0.013]], ROPE, { seg: 7, sub: 11, fold: twist });
  L.add([[0.052, -0.585, -0.012, 0.016, 0.016], [0.06, -0.62, -0.012, 0.03, 0.028], [0.062, -0.69, -0.012, 0.03, 0.028], [0.05, -0.745, -0.008, 0.014, 0.014]], ROPE, { seg: 10, sub: 8, fold: s => 0.2 * Math.sin(s * 46) });
  L.add(hoop(-0.772, 0.053, 0.056, 0.056, 0.002, 0.026, 0.01).map(p => [p[0] - 0.006, p[1], p[2], p[3], p[4]]), ROPE, { seg: 6, sub: 2, fold: twist });
  // cabeça tombada para o lado oposto do nó: órbitas fundas, boca entreaberta, cabelo grudado
  // cores misturadas aos poucos (órbitas, boca e raiz do cabelo sem “escada” de vértices)
  const mixTo = (color, to, t) => (t > 0 ? new THREE.Color(color).lerp(new THREE.Color(to), Math.min(1, t)) : color);
  const spot = (p, x, y, r, ky = 1) => Math.max(0, 1 - Math.hypot(p.x - x, (p.y - y) * ky) / r);
  const headColor = (s, a, p) => {
    let c = SKIN;
    if (p.z > 0.05) {
      const eyes = Math.max(spot(p, -0.086, -0.662, 0.03, 1.15), spot(p, -0.025, -0.641, 0.03, 1.15));
      c = mixTo(c, '#171015', eyes * 1.9);
      c = mixTo(c, '#1f0c0c', spot(p, -0.033, -0.712, 0.024, 1.6) * 2.2);
    }
    const hairline = -0.606 - 0.008 * Math.sin(p.x * 120);
    return mixTo(c, HAIR, Math.max((p.y - hairline) / 0.012 + 0.5, (0.008 - p.z) / 0.014 + 0.5));
  };
  const hollow = (s, a, p) => (p.z > 0.06 ? -0.17 * Math.max(0, 1 - Math.min(Math.hypot(p.x + 0.086, p.y + 0.662), Math.hypot(p.x + 0.025, p.y + 0.641)) / 0.028) + 0.13 * Math.max(0, 1 - Math.hypot(p.x + 0.05, p.y + 0.675) / 0.02) : 0);
  L.add([[-0.083, -0.574, 0.01, 0.01, 0.01], [-0.075, -0.592, 0.01, 0.064, 0.07], [-0.062, -0.632, 0.012, 0.084, 0.092], [-0.048, -0.678, 0.02, 0.074, 0.082], [-0.035, -0.718, 0.03, 0.056, 0.06], [-0.025, -0.744, 0.036, 0.024, 0.026]], headColor, { seg: 44, sub: 9, fold: hollow });
  // mechas largas e chatas caindo dos lados e atrás (o rosto fica à mostra)
  for (const [x0, x1, y1, z, w] of [[-0.118, -0.158, -0.83, 0.04, 0.02], [-0.13, -0.15, -0.79, 0.07, 0.012], [-0.14, -0.178, -0.86, -0.012, 0.024], [-0.122, -0.14, -0.85, -0.058, 0.028], [-0.082, -0.092, -0.87, -0.078, 0.032], [-0.035, -0.035, -0.82, -0.08, 0.03], [-0.008, 0.004, -0.75, -0.066, 0.022], [0.008, 0.02, -0.7, 0.02, 0.012]]) {
    L.add([[-0.07, -0.586, z * 0.35, w, 0.009], [(x0 - 0.07) / 2, -0.612, z * 0.9, w, 0.009], [x0, -0.668, z, w * 0.8, 0.007], [(x0 + x1) / 2, (y1 - 0.668) / 2, z * 1.02, w * 0.5, 0.005], [x1, y1, z * 0.92, 0.002, 0.002]], HAIR, { seg: 7, sub: 4, fold: (t, a) => 0.25 * Math.sin(a * 4 + t * 9) });
  }
  // pescoço esticado, com o roxo da corda
  L.add([[-0.024, -0.72, 0.014, 0.044, 0.047], [-0.01, -0.775, 0.004, 0.038, 0.04], [-0.002, -0.815, -0.002, 0.042, 0.042], [0, -0.87, -0.006, 0.062, 0.056]], (s, a, p) => (p.y < -0.755 && p.y > -0.81 ? BRUISE : SKIN), { seg: 12, sub: 6 });
  // tronco: ombros caídos, camisa amarrotada, cinto e quadril
  const torso = (s, a, p) => {
    if (p.y < -1.3) return PANTS;
    if (p.y < -1.262) return '#241a14';
    const c = stain(SHIRT, '#3f3830', p, -0.09, -1.18, 0.09, 0.8); // sujeira
    return p.z > 0.02 ? stain(c, STAIN, p, 0.055, -1.11, 0.07, 0.9) : c;
  };
  const creases = (s, a) => 0.05 * Math.sin(a * 5 + s * 15) + 0.03 * Math.sin(a * 9 - s * 27);
  L.add([[0, -0.826, -0.006, 0.044, 0.042], [0, -0.868, -0.008, 0.11, 0.062], [0.002, -0.93, -0.004, 0.158, 0.08], [0.003, -1.07, 0.004, 0.14, 0.086], [0.007, -1.23, 0, 0.108, 0.07], [0.009, -1.36, -0.002, 0.124, 0.076], [0.008, -1.47, -0.004, 0.095, 0.06]], torso, { seg: 22, sub: 6, fold: creases });
  // gola aberta e tiras rasgadas da camisa por cima do cinto
  for (const s of [-1, 1]) L.add([[s * 0.018, -0.858, 0.05, 0.016, 0.006], [s * 0.044, -0.878, 0.064, 0.018, 0.006], [s * 0.05, -0.916, 0.076, 0.003, 0.003]], '#514a3d', { seg: 6, sub: 4 });
  for (const [x, z, x1, y1, w] of [[-0.075, 0.056, -0.1, -1.4, 0.034], [0.082, 0.05, 0.098, -1.46, 0.03], [-0.03, -0.066, -0.045, -1.42, 0.04]]) {
    L.add([[x, -1.22, z * 0.9, w, 0.006], [(x + x1) / 2, (y1 - 1.22) / 2, z * 1.12, w * 0.9, 0.006], [x1, y1, z * 1.1, 0.008, 0.002]], '#564e40', { seg: 10, sub: 5, fold: (t, a) => 0.1 * Math.sin(t * 17 + a * 2) });
  }
  // braços soltos, mãos com os dedos caídos
  for (const [s, dz] of [[-1, -0.004], [1, 0.014]]) {
    L.add([[s * 0.085, -0.9, -0.008, 0.03, 0.038], [s * 0.158, -0.935, -0.006, 0.04, 0.042], [s * 0.196, -1.09, -0.006 + dz * 0.3, 0.034, 0.034], [s * 0.208, -1.21, dz * 0.6, 0.032, 0.032], [s * 0.21, -1.275, dz, 0.037, 0.037]], SHIRT, { seg: 12, sub: 6, fold: (t, a) => 0.08 * Math.sin(t * 34 + a * 3) });
    L.add([[s * 0.207, -1.245, dz, 0.022, 0.022], [s * 0.214, -1.36, dz + 0.008, 0.025, 0.022], [s * 0.212, -1.495, dz + 0.018, 0.014, 0.015]], SKIN, { seg: 10, sub: 5 });
    L.add([[s * 0.212, -1.487, dz + 0.018, 0.012, 0.016], [s * 0.215, -1.54, dz + 0.024, 0.014, 0.03], [s * 0.212, -1.585, dz + 0.028, 0.009, 0.026]], SKIN, { seg: 10, sub: 4 });
    for (const o of [-0.019, -0.007, 0.006, 0.018]) L.add([[s * 0.213, -1.57, dz + 0.028 + o, 0.0075, 0.0075], [s * 0.206, -1.622, dz + 0.031 + o * 1.2, 0.0065, 0.0065], [s * 0.19, -1.652 + Math.abs(o) * 0.8, dz + 0.035 + o * 1.3, 0.003, 0.003]], SKIN, { seg: 6, sub: 4 });
    L.add([[s * 0.21, -1.515, dz + 0.04, 0.01, 0.01], [s * 0.2, -1.556, dz + 0.062, 0.008, 0.008], [s * 0.19, -1.585, dz + 0.064, 0.004, 0.004]], SKIN, { seg: 6, sub: 4 });
  }
  // pernas juntas e frouxas (a esquerda um pouco dobrada), pés descalços apontados para baixo
  for (const [s, bend, drop] of [[-1, 0.04, 0.05], [1, 0.008, 0]]) {
    L.add([[s * 0.056, -1.37, -0.004, 0.064, 0.064], [s * 0.066, -1.52, bend * 0.4, 0.058, 0.06], [s * 0.066, -1.73 + drop * 0.5, bend + 0.008, 0.04, 0.042], [s * 0.064, -1.85 + drop, bend * 0.5, 0.043, 0.046], [s * 0.061, -1.99 + drop, -0.004, 0.032, 0.034]], PANTS, { seg: 14, sub: 8, fold: (t, a) => 0.035 * Math.sin(t * 31 + a * 2) + 0.03 * Math.sin(a * 5 - t * 9) });
    L.add([[s * 0.061, -1.95 + drop, -0.004, 0.022, 0.024], [s * 0.06, -2.06 + drop, -0.008, 0.019, 0.022], [s * 0.061, -2.095 + drop, 0.004, 0.028, 0.032], [s * 0.064, -2.14 + drop, 0.03, 0.033, 0.022], [s * 0.066, -2.176 + drop, 0.05, 0.028, 0.012]], SKIN, { seg: 12, sub: 6 });
    for (const o of [-0.018, 0, 0.018]) L.add([[s * 0.066 + o, -2.17 + drop, 0.05, 0.009, 0.008], [s * 0.066 + o * 1.15, -2.195 + drop, 0.062, 0.004, 0.004]], SKIN, { seg: 6, sub: 3 });
  }
  return L.geometry();
}

/** Faixas em espiral: cada uma estufa no meio e afunda na emenda (mais escura). */
const band = (p, a, h) => { const v = p.y / h + a / (PI * 2) + 0.24 * Math.sin(a * 2 + p.y * 7.3) + 0.09 * Math.sin(a * 3 - p.y * 17); return { i: Math.floor(v), f: v - Math.floor(v) }; };
const CLOTHS = ['#8f8674', '#7b7263', '#989180', '#857a66'];
const shroud = h => (s, a, p) => { const b = band(p, a, h); const c = CLOTHS[((b.i % 4) + 4) % 4]; return b.f < 0.24 ? new THREE.Color('#4f473b').lerp(new THREE.Color(c), Math.abs(b.f - 0.11) / 0.13) : c; };
const wrapFold = h => (s, a, p) => 0.05 * Math.sin(band(p, a, h).f * PI) - 0.025 + 0.028 * Math.sin(a * 3 + p.y * 19) + 0.018 * Math.sin(a * 7 - p.y * 31);
const ROPE2 = '#57462c', THREAD = '#8d897e';

/** Vulto enfaixado: silhueta de gente sob o pano (braços cruzados), amarrado, preso ao chão por fios. */
function wrappedBody() {
  const L = loft();
  const base = shroud(0.092), cloth = (s, a, p) => {
    if (p.y < 0.13) return '#4f463a';
    const c = stain(base(s, a, p), '#5c5140', p, -0.08, 0.62, 0.16, 0.7); // encardido
    return p.z > 0.02 ? stain(c, '#47231c', p, 0.06, 1.05, 0.075) : c;
  };
  L.add([[0, 0.012, 0.02, 0.1, 0.1], [0, 0.07, 0.03, 0.125, 0.112], [0.004, 0.18, -0.004, 0.08, 0.076], [0.01, 0.36, -0.012, 0.112, 0.1], [0.012, 0.53, 0.008, 0.098, 0.092], [0.004, 0.75, -0.004, 0.14, 0.108], [-0.012, 0.93, -0.008, 0.172, 0.122], [-0.004, 1.11, 0, 0.134, 0.102], [0.01, 1.3, 0.004, 0.18, 0.124], [0.016, 1.45, -0.006, 0.222, 0.108], [0.01, 1.535, -0.01, 0.165, 0.09], [0, 1.6, 0, 0.072, 0.07], [0, 1.67, 0.006, 0.058, 0.058]], cloth, { seg: 28, sub: 9, fold: wrapFold(0.092) });
  // braços cruzados no peito, por baixo das mesmas faixas
  const arm = shroud(0.07);
  L.add([[0.17, 1.45, 0.01, 0.052, 0.052], [0.208, 1.3, 0.055, 0.05, 0.05], [0.198, 1.16, 0.09, 0.047, 0.047], [0.08, 1.21, 0.14, 0.038, 0.038], [-0.05, 1.31, 0.142, 0.031, 0.026], [-0.1, 1.36, 0.128, 0.012, 0.012]], arm, { seg: 12, sub: 6, fold: wrapFold(0.07) });
  L.add([[-0.16, 1.43, 0.01, 0.052, 0.052], [-0.2, 1.26, 0.052, 0.05, 0.05], [-0.186, 1.1, 0.09, 0.046, 0.046], [-0.07, 1.14, 0.13, 0.037, 0.037], [0.055, 1.23, 0.15, 0.03, 0.025], [0.11, 1.27, 0.136, 0.012, 0.012]], arm, { seg: 12, sub: 6, fold: wrapFold(0.07) });
  // pés marcando o pano e a barra amontoada no chão
  for (const s of [-1, 1]) L.add([[s * 0.052, 0.085, 0.03, 0.055, 0.05], [s * 0.062, 0.052, 0.12, 0.05, 0.042], [s * 0.066, 0.045, 0.185, 0.02, 0.018]], '#554c3f', { seg: 12, sub: 6 });
  L.add([[0, 0.002, 0, 0.245, 0.215], [0, 0.03, 0.004, 0.19, 0.17], [0, 0.075, 0.012, 0.11, 0.1]], '#4a4236', { seg: 30, sub: 6, fold: (s, a) => (0.16 * Math.sin(a * 7) + 0.1 * Math.sin(a * 13 + 2)) * (1 - s * 0.6) });
  // amarras com nó e pontas soltas
  for (const [y, rx, zf, zb, z, x, lift] of [[0.185, 0.086, 0.082, 0.082, -0.004, 0.004, 0.006], [0.55, 0.106, 0.106, 0.09, 0.006, 0.012, -0.012], [0.95, 0.174, 0.126, 0.128, -0.008, -0.012, 0.03], [1.245, 0.21, 0.158, 0.116, 0.006, 0.008, -0.045], [1.605, 0.074, 0.074, 0.072, 0, 0, 0.008]]) {
    L.add(hoop(y, rx, zf, zb, z, lift).map(p => [p[0] + x, p[1], p[2], p[3], p[4]]), ROPE2, { seg: 6, sub: 2, fold: twist });
    const kx = x + rx * 0.22, kz = z + zf * 0.98;
    L.add([[kx, y + 0.02, kz, 0.012, 0.01], [kx, y, kz + 0.012, 0.024, 0.018], [kx, y - 0.022, kz, 0.01, 0.009]], ROPE2, { seg: 8, sub: 5 });
    if (rx > 0.09) for (const [dx, len] of [[-0.022, 0.12], [0.03, 0.17]]) L.add([[kx, y - 0.008, kz + 0.008, 0.006, 0.006], [kx + dx, y - len * 0.5, kz + 0.022, 0.006, 0.006], [kx + dx * 1.7, y - len, kz + 0.012, 0.004, 0.004]], ROPE2, { seg: 6, sub: 5, fold: twist });
  }
  // pontas de pano desprendidas
  for (const [path, color] of [
    [[[-0.19, 1.49, -0.02, 0.034, 0.008], [-0.262, 1.33, -0.015, 0.038, 0.007], [-0.248, 1.12, 0.01, 0.028, 0.006], [-0.292, 0.93, 0.005, 0.004, 0.003]], '#766d5d'],
    [[[0.16, 0.95, 0.02, 0.03, 0.008], [0.236, 0.78, 0.035, 0.036, 0.007], [0.232, 0.56, 0.06, 0.026, 0.006], [0.3, 0.36, 0.062, 0.004, 0.003]], '#847b69'],
    [[[0.06, 0.93, -0.125, 0.04, 0.007], [0.075, 0.7, -0.14, 0.035, 0.006], [0.05, 0.44, -0.15, 0.006, 0.003]], '#6f6657'],
  ]) L.add(path, color, { seg: 10, sub: 7, fold: (s, a) => 0.14 * Math.sin(s * 23 + a * 2) });
  // fios que prendem o corpo ao chão
  for (const [x0, y0, z0, x1, z1] of [[-0.2, 1.32, -0.02, -0.31, -0.09], [-0.12, 0.62, -0.03, -0.27, 0.14], [0.14, 0.82, 0.02, 0.31, -0.1], [0.11, 0.5, 0.05, 0.25, 0.2], [-0.03, 0.72, -0.11, -0.08, -0.3], [0.05, 0.34, -0.09, 0.19, -0.24]]) {
    L.add([[x0, y0, z0, 0.0045, 0.0045], [(x0 + x1 * 1.4) / 2.4, y0 * 0.34, (z0 + z1 * 1.4) / 2.4, 0.0018, 0.0018], [x1, 0.004, z1, 0.005, 0.005]], THREAD, { seg: 4, sub: 5 });
  }
  return L.geometry(0);
}

/** Cabeça do vulto (mexe sozinha): o rosto aparece apertado sob o pano — órbitas, nariz e a boca aberta. Origem na nuca. */
function wrappedHead() {
  const L = loft();
  const press = (p, x, y, r) => Math.max(0, 1 - Math.hypot(p.x - x, p.y - y) / r);
  const hole = p => Math.max(press(p, -0.044, 0.16, 0.036), press(p, 0.044, 0.16, 0.036), press(p, 0.003, 0.072, 0.042));
  const face = (s, a, p) => wrapFold(0.058)(s, a, p) * (p.z > 0.05 ? 0.3 : 0.7) + (p.z > 0.05 ? 0.16 * press(p, 0, 0.122, 0.032) + 0.1 * press(p, 0, 0.19, 0.075) - 0.22 * (press(p, -0.044, 0.16, 0.04) + press(p, 0.044, 0.16, 0.04)) - 0.26 * press(p, 0.003, 0.072, 0.046) : 0);
  const base = shroud(0.058);
  const skin = (s, a, p) => {
    if (p.z <= 0.05) return base(s, a, p);
    const h = hole(p), c = h > 0 ? new THREE.Color('#877e6c').lerp(new THREE.Color('#1d1712'), Math.min(1, h * 1.7)) : base(s, a, p);
    return stain(c, '#43201a', p, 0.016, 0.052, 0.026, 0.9);
  };
  L.add([[0, -0.015, 0.004, 0.054, 0.054], [0, 0.028, 0.02, 0.07, 0.078], [0, 0.085, 0.012, 0.098, 0.106], [0, 0.15, 0.004, 0.114, 0.118], [0, 0.215, -0.004, 0.102, 0.108], [0, 0.256, -0.006, 0.064, 0.068], [0, 0.273, -0.006, 0.01, 0.01]], skin, { seg: 46, sub: 10, fold: face });
  // mechas de cabelo escapando das faixas, caindo dos lados do rosto
  for (const [x, z, x1, y1, z1, w] of [[-0.078, 0.066, -0.112, -0.05, 0.1, 0.016], [-0.108, 0.02, -0.146, -0.1, 0.04, 0.022], [-0.1, -0.05, -0.13, -0.12, -0.08, 0.026], [0.103, 0.04, 0.138, -0.06, 0.07, 0.018], [0.07, -0.072, 0.096, -0.12, -0.11, 0.024]]) {
    L.add([[x * 0.35, 0.256, z * 0.45, w, 0.006], [x * 0.95, 0.21, z * 1.15, w, 0.005], [x * 1.18, 0.11, z * 1.4, w * 0.7, 0.004], [x1, y1, z1, 0.0015, 0.0015]], '#1c1611', { seg: 7, sub: 5, fold: (t, a) => 0.3 * Math.sin(a * 4 + t * 11) });
  }
  return L.geometry();
}

def('monster-hanged', {
  label: 'Enforcado (balança)', category: 'Terror', icon: '🪢', collider: 'none',
  build: () => {
    const g = grp();
    const sw = part(grp()); sw.position.y = 2.9; g.add(sw);
    M(sw, geo('mhang9', hangedBody), vcol(0.85));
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
  label: 'Vulto enfaixado', category: 'Terror', icon: '🧟', collider: 'box',
  build: () => {
    const g = grp();
    M(g, geo('mwrap9', wrappedBody), vcol(0.9));
    const head = part(grp()); head.position.set(0, 1.652, 0); g.add(head);
    M(head, geo('mwraphead9', wrappedHead), vcol(0.9));
    g.userData.animated = true;
    let t = Math.random() * 9;
    return { object: g, tick: dt => { t += dt; const tw = Math.sin(t * 0.5) > 0.9; head.rotation.z = tw ? Math.sin(t * 40) * 0.25 : Math.sin(t * 0.4) * 0.1; head.rotation.y = Math.sin(t * 0.3) * 0.3; } };
  },
});

// V9 (3.3): colocar um destes pelo catálogo cria o token de terror (app.spawnPrimitive); o prop fica para mapas já salvos
for (const [id, preset] of Object.entries(MONSTER_TOKEN)) DEFS[id].horrorPreset = preset;

export const HORROR_IDS = Object.keys(DEFS);
export const MONSTERS = ['monster-crawler', 'monster-tall', 'monster-flesh', 'monster-hanged', 'monster-dog', 'monster-wrapped'];
for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
// tamanhos (para o gerador e a validação) ficam em build/horrorDecor.js (sem THREE)

