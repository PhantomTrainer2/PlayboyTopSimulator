// V8 (D1, 5.1c) — OBJETOS da masmorra modular (potro, jaula suspensa, poço fundo, bancada de alquimia, estante de frascos,
// bancada de instrumentos, grade enferrujada de cela, algemas, palha, balde, tigelas, esqueletos, molho de chaves, correntes
// de teto, barril quebrado, caixote mofado, entulho, raízes, gotejamento). Geometria fundida por material (madeira texturizada,
// metal/osso com cor por vértice, líquidos emissivos), cache e materiais compartilhados — nenhuma caixa placeholder.
// Estruturas (abóbadas, pilares, vestuário do piso) ficam em build/dungeonAssets.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive, buildPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { rectSegments } from '../shared/geometry.js';
import { geo, mat, rng, liveEntity } from './kit3d.js';
import { G, PI, gcache, texV, plainV, glowMat, stoneIn, mixColor as mix } from './dungeonAssets.js';

const WOOD = ['#6b4a2e', '#5a3d26', '#7a5636', '#4d3422'];
const IRON = '#3a3d42', RUST = '#6e4a36', BONE = '#d6cdb6', LEATHER = '#4a3326', CLAY = '#a2573a';
const T = (r, t, rs = 6, ts = 14, arc = PI * 2) => new THREE.TorusGeometry(r, t, rs, ts, arc);
const CY = (rt, rb, h, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s);
const SP = (r, a = 10, b = 7) => new THREE.SphereGeometry(r, a, b);

/** Monta até 3 geometrias (madeira texturizada, cor por vértice, brilho) e devolve o grupo; cache pela chave. */
function make3(key, fill, { wood = 1.6, rough = 0.8, metal = 0.25 } = {}) {
  const W = geo('dngW' + key, () => { const g = new G(wood); fill(g, null, null); return g.build(); });
  const M_ = geo('dngM' + key, () => { const g = new G(2); fill(null, g, null); return g.build(); });
  const E = geo('dngE' + key, () => { const g = new G(2); fill(null, null, g); return g.build(); });
  const grp = new THREE.Group();
  const add = (gm, m) => { if (gm.attributes.position.count) { const o = new THREE.Mesh(gm, m); o.castShadow = true; o.receiveShadow = true; grp.add(o); } };
  add(W, texV('wood')); add(M_, plainV(rough, metal));
  if (E.attributes.position.count) { const o = new THREE.Mesh(E, glowMat('#ffffff', 1.6)); o.castShadow = false; grp.add(o); }
  return grp;
}
const wc = R => WOOD[Math.floor(R() * WOOD.length)];

// ------------------------------------------------------------------ POTRO (mesa de tortura de rolos e engrenagens)
registerPrimitive('pack:dng-rack', {
  label: 'Potro (tortura)', category: 'Masmorra', icon: '⚙️', collider: 'box', surface: 'wood',
  build: () => make3('rack', (W, M_) => {
    const R = rng(5), y = x => 0.62 + (x + 1.25) / 2.5 * 0.16, tilt = Math.atan2(0.16, 2.5);
    if (W) {
      for (const [x, hh] of [[-1.05, 0.8], [1.05, 0.62]]) for (const z of [-0.42, 0.42]) W.box(x, hh / 2, z, 0.14, hh, 0.14, wc(R));
      W.box(0, y(0) - 0.02, -0.42, 2.7, 0.12, 0.1, WOOD[1], { rz: tilt }); W.box(0, y(0) - 0.02, 0.42, 2.7, 0.12, 0.1, WOOD[1], { rz: tilt });
      for (let i = 0; i < 10; i++) { const x = -1.08 + i * 0.24; W.box(x, y(x) + 0.05, 0, 0.19, 0.05, 0.84, mix(wc(R), '#3a281a', 0.2), { rz: tilt }); }
      for (const x of [-1.4, 1.4]) { W.box(x, y(x) + 0.12, 0, 0.1, 0.1, 1.1, WOOD[0], { rz: tilt }); } // rolos
      for (const x of [-1.4, 1.4]) for (const z of [-0.55, 0.55]) W.box(x, y(x) + 0.12, z, 0.14, 0.34, 0.14, WOOD[2]); // cavaletes
    }
    if (M_) {
      for (const x of [-1.4, 1.4]) { M_.add(CY(0.15, 0.15, 0.06, 14), IRON, x, y(x) + 0.12, 0.6, PI / 2, 0, 0); M_.add(CY(0.03, 0.03, 0.55, 6), IRON, x, y(x) + 0.12 + 0.2, 0.66, 0, 0, 0.6); }
      for (const x of [-1.15, 1.15]) { M_.box(x, y(x) + 0.09, 0, 0.1, 0.03, 0.88, LEATHER, { rz: tilt }); for (const z of [-0.2, 0.2]) { M_.add(T(0.07, 0.012), IRON, x, y(x) + 0.12, z, PI / 2); } }
      for (let i = 0; i < 9; i++) M_.add(T(0.03, 0.008), IRON, -1.42 + i * 0.045, y(-1.4) + 0.03 - i * 0.004, -0.2, i % 2 ? PI / 2 : 0, 0.2);
      M_.box(0.2, y(0.2) + 0.082, 0.1, 0.8, 0.012, 0.35, '#3c0d0d', { rz: tilt, ry: 0.2 });
    }
  }),
});

// ------------------------------------------------------------------ JAULA SUSPENSA por corrente
registerPrimitive('pack:dng-cage-hang', {
  label: 'Jaula suspensa (corrente)', category: 'Masmorra', icon: '⛓️', collider: 'box', surface: 'metal',
  defaults: { ch: 4.4 },
  build: p => {
    const ch = Number(p.ch) || 4.4;
    return make3(`cage${ch}`, (W, M_) => {
      if (!M_) return;
      const base = 0.75, hgt = 1.6, r = 0.55;
      M_.add(CY(r, r * 0.92, 0.07, 18), IRON, 0, base, 0);
      for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; M_.add(CY(0.022, 0.022, hgt, 6), i % 3 ? IRON : RUST, Math.cos(a) * r * 0.97, base + hgt / 2, Math.sin(a) * r * 0.97); }
      for (const f of [0.02, 0.5, 0.98]) M_.add(T(r * (1 - 0.06 * Math.abs(f - 0.5)), 0.018, 6, 22), IRON, 0, base + hgt * f, 0, PI / 2);
      for (let i = 0; i < 7; i++) { const a = i / 7 * PI; M_.box(0, base + hgt, 0, 0.03, 0.03, r * 1.9, IRON, { ry: a }); }
      M_.add(new THREE.ConeGeometry(r, 0.3, 14, 1, true), IRON, 0, base + hgt + 0.14, 0);
      M_.add(T(0.1, 0.02, 6, 10), IRON, 0, base + hgt + 0.32, 0, 0);
      for (let y = base + hgt + 0.4; y < ch; y += 0.11) M_.add(T(0.045, 0.012, 5, 10), IRON, 0, y, 0, 0, ((y * 9) | 0) % 2 ? PI / 2 : 0);
      M_.add(T(0.16, 0.03, 6, 12), IRON, 0, ch, 0, PI / 2); M_.box(0, ch + 0.02, 0, 0.5, 0.05, 0.5, IRON);
      // ossos no fundo
      const R = rng(9);
      M_.add(SP(0.1, 8, 6), BONE, 0.1, base + 0.13, -0.05, 0, 0, 0, 1, 1.05, 1.1); M_.add(SP(0.05, 6, 4), '#2a2520', 0.12, base + 0.15, 0.04, 0, 0, 0, 1.3, 1, 0.4);
      for (let i = 0; i < 6; i++) { const a = R() * 6, d = 0.15 + R() * 0.25; M_.add(CY(0.016, 0.016, 0.28, 5), BONE, Math.cos(a) * d, base + 0.06, Math.sin(a) * d, 0, a, PI / 2); }
    }, { metal: 0.7, rough: 0.55 });
  },
});

// ------------------------------------------------------------------ POÇO FUNDO (aro de pedra, parede interna, água escura no fundo, manivela)
const wellGeo = (depth) => gcache(`well${depth}`, 2, g => {
  const R = rng(21), col = '#8a867f', dark = '#5f5b55';
  // aro: 16 pedras em volta + tampo
  for (let i = 0; i < 18; i++) { const a = i / 18 * PI * 2; g.box(Math.cos(a) * 1.05, 0.4, Math.sin(a) * 1.05, 0.5, 0.8, 0.38, mix(col, '#605c56', R() * 0.5), { ry: -a }); }
  g.lathe([[0.82, 0.8], [0.9, 0.86], [1.32, 0.86], [1.3, 0.8]], 24, mix(col, '#a09c94', 0.3));
  g.lathe([[0.86, 0.8], [0.86, 0.0], [0.86, -depth]], 18, dark, 0, 0, 0, -1); // parede interna (lado de dentro)
  g.lathe([[0.0, -depth + 0.04], [0.86, -depth + 0.04]], 12, '#0a1216', 0, 0, 0, -1);
});
registerPrimitive('pack:dng-well', {
  label: 'Poço fundo', category: 'Masmorra', icon: '🕳️', collider: 'box', surface: 'stone',
  defaults: { depth: 6 },
  build: p => {
    const depth = Number(p.depth) || 6;
    const grp = new THREE.Group();
    const st = new THREE.Mesh(wellGeo(depth), texV('stone')); st.castShadow = true; st.receiveShadow = true; grp.add(st);
    const water = new THREE.Mesh(geo('wellw', () => new THREE.CircleGeometry(0.84, 18).rotateX(-PI / 2)), mat('wellwm', () => new THREE.MeshStandardMaterial({ color: '#0b1a22', roughness: 0.03, metalness: 0.3, emissive: '#03080b' })));
    water.position.y = -depth + 0.1; grp.add(water);
    // cavaletes de madeira + eixo com manivela, corda e balde pendurado
    const frame = geo('wellf', () => { const g = new G(1.6); for (const s of [-1, 1]) { g.box(s * 1.35, 1.15, 0, 0.14, 2.3, 0.14, WOOD[1], { rz: s * -0.06 }); g.box(s * 1.05, 2.15, 0, 0.9, 0.1, 0.1, WOOD[0], { rz: s * 0.5 }); } g.box(0, 2.3, 0, 2.8, 0.14, 0.14, WOOD[2]); g.box(0, 1.9, 0, 2.7, 0.1, 0.1, WOOD[0]); return g.build(); });
    const fm = new THREE.Mesh(frame, texV('wood')); fm.castShadow = true; grp.add(fm);
    const mi = geo('wellm', () => { const g = new G(2); g.add(CY(0.1, 0.1, 2.0, 10), '#5a3d26', 0, 1.9, 0, 0, 0, PI / 2); g.add(CY(0.025, 0.025, 0.5, 6), IRON, 1.1, 1.9, 0.2, PI / 2); g.add(CY(0.03, 0.03, 0.34, 6), '#5a3d26', 1.1, 1.9, 0.46, 0, 0, PI / 2); for (let y = 1.8; y > 0.9; y -= 0.07) g.add(T(0.012, 0.01, 4, 6), '#7a6a4a', 0, y, 0.0); g.add(CY(0.17, 0.13, 0.28, 12), '#5a4128', 0, 0.78, 0); g.add(T(0.17, 0.012, 5, 14), IRON, 0, 0.88, 0, PI / 2); g.add(T(0.13, 0.012, 5, 14), IRON, 0, 0.7, 0, PI / 2); g.add(T(0.17, 0.01, 4, 10, PI), IRON, 0, 0.9, 0, 0); return g.build(); });
    const mm = new THREE.Mesh(mi, plainV(0.8, 0.3)); mm.castShadow = true; grp.add(mm);
    return grp;
  },
});

// ------------------------------------------------------------------ BANCADA DE ALQUIMIA
registerPrimitive('pack:dng-alchemy', {
  label: 'Bancada de alquimia', category: 'Masmorra', icon: '⚗️', collider: 'box', surface: 'wood',
  build: () => {
    const grp = make3('alch', (W, M_, E) => {
      const R = rng(31);
      if (W) {
        W.box(0, 0.93, 0, 2.7, 0.08, 0.95, WOOD[2]); W.box(0, 0.5, 0, 2.55, 0.05, 0.8, WOOD[1]);
        for (const x of [-1.2, 1.2]) for (const z of [-0.4, 0.4]) W.box(x, 0.45, z, 0.1, 0.9, 0.1, WOOD[0]);
        W.box(0, 0.2, 0, 2.5, 0.04, 0.78, WOOD[3]);
      }
      if (M_) {
        const flask = (x, z, y, r, col) => { M_.add(SP(r, 10, 8), mix('#bcd0c8', col, 0.35), x, y + r, z, 0, 0, 0, 1, 1, 1); M_.add(CY(r * 0.28, r * 0.34, r * 0.9, 8), '#bcd0c8', x, y + r * 1.9, z); M_.add(CY(r * 0.34, r * 0.3, 0.04, 8), '#5a4128', x, y + r * 2.4, z); };
        flask(-0.9, 0.05, 0.97, 0.13, '#3f7a4a'); flask(-0.62, -0.12, 0.97, 0.1, '#a14a2a'); flask(-0.38, 0.14, 0.97, 0.08, '#4a5fa0'); flask(0.9, -0.1, 0.97, 0.12, '#8a7a2a');
        M_.add(SP(0.2, 12, 9), '#b7c5bd', 0.2, 1.2, 0); M_.add(CY(0.04, 0.06, 0.3, 8), '#b7c5bd', 0.2, 1.46, 0); // retorta
        M_.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.2, 1.62, 0), new THREE.Vector3(0.38, 1.66, 0), new THREE.Vector3(0.56, 1.5, 0.05), new THREE.Vector3(0.7, 1.12, 0.1)]), 12, 0.022, 5), '#a9857a');
        for (let i = 0; i < 4; i++) M_.add(T(0.07, 0.012, 5, 10), '#a9857a', 0.5, 1.52 - i * 0.07, 0.04, PI / 2); // serpentina
        M_.add(CY(0.07, 0.09, 0.14, 10), '#7a756d', 1.15, 1.04, 0.22); M_.add(CY(0.015, 0.015, 0.22, 6), '#bdb7a8', 1.15, 1.15, 0.22, 0.5, 0, 0.3); // pilão
        for (const [x, z] of [[-0.05, 0.28], [0.95, 0.15]]) { M_.add(CY(0.035, 0.04, 0.2, 8), '#d8cfae', x, 1.07, z); M_.add(CY(0.02, 0.03, 0.025, 6), '#f0a030', x, 1.18, z); }
        for (let i = 0; i < 5; i++) M_.box(-0.2 + R() * 1.4, 0.975, R() * 0.6 - 0.3, 0.2, 0.012, 0.15, '#d9cba0', { ry: R() * 3 });
        M_.box(0.65, 0.977, -0.25, 0.4, 0.012, 0.18, '#3c0d0d', { ry: 0.3 }); // mancha escura
        for (const x of [-1.0, 0.1, 0.8, 1.05]) M_.add(SP(0.07, 8, 6), '#9a9488', x, 0.2, 0.1, 0, 0, 0, 1, 1.3, 1); // jarros embaixo
      }
      if (E) { E.add(SP(0.04, 6, 4), '#46ff7a', -0.9, 1.1, 0.05); E.add(SP(0.035, 6, 4), '#ff7a3a', -0.62, 1.07, -0.12); E.add(SP(0.03, 6, 4), '#6a8aff', -0.38, 1.05, 0.14); E.add(SP(0.05, 6, 4), '#ffd24a', 0.2, 1.1, 0); E.add(SP(0.03, 6, 4), '#ffd070', 0.95, 1.2, 0.15); }
    });
    return grp;
  },
});

// ------------------------------------------------------------------ ESTANTE COM FRASCOS EMPOEIRADOS
registerPrimitive('pack:dng-shelf-vials', {
  label: 'Estante de frascos', category: 'Masmorra', icon: '🧪', collider: 'box', surface: 'wood',
  build: () => make3('vials', (W, M_) => {
    const R = rng(41);
    if (W) { for (const x of [-0.95, 0.95]) W.box(x, 1.1, 0, 0.09, 2.2, 0.42, WOOD[1]); for (let i = 0; i < 5; i++) W.box(0, 0.05 + i * 0.5, 0, 1.95, 0.05, 0.44, wc(R)); W.box(0, 1.1, -0.2, 1.9, 2.2, 0.03, WOOD[3]); }
    if (M_) {
      const cols = ['#6f8f7a', '#9a8a5a', '#8a6a5a', '#6a7a9a', '#7a9a7a', '#a89a8a', '#5a6a52'];
      for (let s = 0; s < 4; s++) for (let i = 0; i < 9; i++) {
        if (R() < 0.18) continue;
        const x = -0.82 + i * 0.205 + (R() - 0.5) * 0.05, z = (R() - 0.5) * 0.18, y = 0.08 + s * 0.5, r = 0.05 + R() * 0.035, hh = 0.14 + R() * 0.16;
        const c = mix(cols[Math.floor(R() * cols.length)], '#a8a090', 0.35); // poeira
        M_.add(CY(r, r, hh, 8), c, x, y + hh / 2, z); M_.add(CY(r * 0.45, r * 0.5, 0.08, 6), c, x, y + hh + 0.04, z); M_.add(CY(r * 0.5, r * 0.5, 0.03, 6), '#5a4128', x, y + hh + 0.09, z);
        if (R() < 0.2) M_.add(CY(r, r, hh, 8), c, x + 0.05, 0.035, z, PI / 2, 0, R() * 2); // caído
      }
      M_.box(0, 1.5, 0.23, 0.5, 0.04, 0.02, '#d9cba0');
    }
  }),
});

// ------------------------------------------------------------------ BANCADA DE INSTRUMENTOS METÁLICOS
registerPrimitive('pack:dng-instruments', {
  label: 'Bancada de instrumentos', category: 'Masmorra', icon: '🔧', collider: 'box', surface: 'wood',
  build: () => make3('instr', (W, M_) => {
    const R = rng(51);
    if (W) { W.box(0, 0.9, 0, 1.9, 0.07, 0.8, WOOD[0]); for (const x of [-0.85, 0.85]) for (const z of [-0.33, 0.33]) W.box(x, 0.45, z, 0.09, 0.9, 0.09, WOOD[1]); W.box(0, 0.3, 0, 1.75, 0.04, 0.7, WOOD[3]); }
    if (M_) {
      M_.box(0.1, 0.935, 0.05, 0.9, 0.012, 0.45, '#3c0d0d', { ry: 0.2 }); // mancha de sangue
      for (let i = 0; i < 4; i++) { const x = -0.7 + i * 0.23; M_.box(x, 0.94, -0.2, 0.025, 0.012, 0.3, '#9aa0a6', { ry: 0.05 * i }); M_.box(x + 0.02, 0.94, -0.35, 0.05, 0.012, 0.1, '#8a9096', { ry: 0.3 }); } // facas/lâminas
      M_.box(0.5, 0.945, 0.15, 0.5, 0.012, 0.07, '#8a9096'); for (let i = 0; i < 12; i++) M_.add(new THREE.ConeGeometry(0.012, 0.03, 4), '#8a9096', 0.27 + i * 0.04, 0.96, 0.15, PI); // serra
      for (const s of [-1, 1]) { M_.box(-0.2 + s * 0.015, 0.945, 0.25, 0.4, 0.014, 0.025, '#7a8086', { ry: s * 0.12 }); } M_.add(T(0.02, 0.008, 4, 8), '#7a8086', -0.4, 0.95, 0.27, PI / 2); // tenaz
      for (let i = 0; i < 3; i++) { M_.add(new THREE.TorusGeometry(0.05, 0.007, 5, 10, PI * 1.3), '#6a7076', 0.3 + i * 0.12, 0.96, -0.2 + i * 0.03, PI / 2); } // ganchos
      M_.add(CY(0.02, 0.02, 0.32, 6), '#5a3d26', 0.7, 0.95, 0.25, 0, 0, PI / 2); M_.box(0.86, 0.96, 0.25, 0.1, 0.07, 0.07, IRON); // martelo
      for (let i = 0; i < 5; i++) M_.add(T(0.04, 0.008, 4, 8), IRON, -0.8 + R() * 0.3, 0.7 + (R() - 0.5) * 0.1, 0.1 + R() * 0.3, PI / 2); // correntes soltas
      for (let i = 0; i < 4; i++) M_.add(CY(0.012, 0.012, 0.3, 5), '#8a9096', 0.5 + R() * 0.3, 0.325, -0.1 + R() * 0.2, 0, R() * 3, PI / 2); // espetos embaixo
    }
  }, { metal: 0.6, rough: 0.5 }),
});

// ------------------------------------------------------------------ GRADE ENFERRUJADA DE CELA
registerPrimitive('pack:dng-bars', {
  label: 'Grade de cela enferrujada', category: 'Masmorra', icon: '⛓️', collider: 'box', surface: 'metal',
  defaults: { w: 1.0, h: 2.4 },
  build: p => {
    const w = Number(p.w) || 1.0, h = Number(p.h) || 2.4;
    const gm = gcache(`bars${w},${h}`, 2, g => {
      const R = rng(61);
      g.box(0, 0.05, 0, w, 0.1, 0.14, '#2c2a28'); g.box(0, h - 0.05, 0, w, 0.1, 0.14, '#2c2a28'); g.box(0, h * 0.5, 0, w, 0.07, 0.1, RUST); g.box(0, h * 0.25, 0, w, 0.05, 0.08, RUST); g.box(0, h * 0.76, 0, w, 0.05, 0.08, RUST);
      for (const s of [-1, 1]) g.box(s * (w / 2 - 0.04), h / 2, 0, 0.08, h, 0.12, '#2c2a28');
      const n = Math.max(3, Math.round(w / 0.115));
      for (let i = 0; i < n; i++) { const x = -w / 2 + 0.08 + (w - 0.16) * i / (n - 1); g.add(CY(0.026, 0.026, h - 0.16, 7), mix(RUST, '#8a5a3a', R() * 0.8), x, h / 2, 0, 0, 0, (R() - 0.5) * 0.015); g.add(new THREE.ConeGeometry(0.03, 0.07, 6), mix(RUST, '#222', 0.4), x, h - 0.06, 0); }
      g.box(w / 2 - 0.2, h * 0.5, 0.09, 0.16, 0.22, 0.07, '#26282b'); g.add(CY(0.02, 0.02, 0.05, 6), '#6a6c70', w / 2 - 0.2, h * 0.5 - 0.02, 0.135, PI / 2); // fechadura reforçada
    });
    const m = new THREE.Mesh(gm, plainV(0.75, 0.5)); m.castShadow = true; m.receiveShadow = true;
    return m;
  },
});

// ------------------------------------------------------------------ ALGEMAS PRESAS NA PAREDE (origem na parede, +Z = para fora)
registerPrimitive('pack:dng-shackles', {
  label: 'Algemas na parede', category: 'Masmorra', icon: '⛓️', collider: 'none', surface: 'metal',
  defaults: { y: 1.7 },
  build: p => {
    const y0 = Number(p.y) || 1.7;
    const gm = gcache(`shk${y0}`, 2, g => {
      g.box(0, y0, 0.03, 0.9, 0.14, 0.06, '#2c2a28');
      for (const s of [-1, 1]) {
        const x = s * 0.34;
        g.add(T(0.045, 0.012, 5, 10), IRON, x, y0 - 0.02, 0.09, 0, 0, 0);
        for (let i = 0; i < 7; i++) g.add(T(0.03, 0.008, 4, 8), IRON, x + s * i * 0.012, y0 - 0.1 - i * 0.075, 0.1 + i * 0.01, i % 2 ? PI / 2 : 0, 0);
        g.add(T(0.07, 0.016, 6, 12, PI * 1.7), RUST, x + s * 0.08, y0 - 0.66, 0.17, 0, 0, 0); g.add(CY(0.014, 0.014, 0.1, 6), IRON, x + s * 0.08, y0 - 0.62, 0.17, 0, 0, PI / 2);
      }
    });
    const m = new THREE.Mesh(gm, plainV(0.55, 0.7)); m.castShadow = false;
    return m;
  },
});

// ------------------------------------------------------------------ PALHA SUJA, BALDE, TIGELAS
registerPrimitive('pack:dng-straw', {
  label: 'Palha suja', category: 'Masmorra', icon: '🌾', collider: 'none', surface: 'dirt',
  defaults: { seed: 1, w: 1.8, d: 1.2 },
  build: p => {
    const w = Number(p.w) || 1.8, d = Number(p.d) || 1.2, seed = p.seed | 0;
    const gm = gcache(`straw${w},${d},${seed}`, 2, g => {
      const R = rng(seed * 7 + 3);
      g.box(0, 0.012, 0, w * 0.9, 0.02, d * 0.9, '#4a3f2a', { ry: 0.1 }); // base de sujeira
      for (let i = 0; i < 80; i++) {
        const x = (R() - 0.5) * w * 0.95, z = (R() - 0.5) * d * 0.95, a = R() * PI, l = 0.35 + R() * 0.35, y = 0.03 + R() * 0.07;
        g.box(x, y, z, l, 0.012, 0.014, mix(['#c9a24a', '#a98b3d', '#8a6f30', '#6f5a2a'][Math.floor(R() * 4)], '#3a3020', R() * 0.5), { ry: a, rz: (R() - 0.5) * 0.3 });
      }
      for (let i = 0; i < 4; i++) g.add(SP(0.22, 7, 5), '#7a6430', (R() - 0.5) * w * 0.6, 0.06, (R() - 0.5) * d * 0.6, 0, 0, 0, 1.2, 0.35, 0.9, 0.3);
    });
    return new THREE.Mesh(gm, plainV(1, 0));
  },
});
registerPrimitive('pack:dng-bucket', {
  label: 'Balde de madeira', category: 'Masmorra', icon: '🪣', collider: 'none', surface: 'wood',
  defaults: { tipped: false },
  build: p => {
    const grp = make3('bucket', (W, M_) => {
      if (W) { W.lathe([[0.17, 0], [0.19, 0.17], [0.215, 0.34]], 14, WOOD[2]); W.lathe([[0.215, 0.34], [0.2, 0.34], [0.17, 0.02], [0.0, 0.02]], 14, WOOD[3], 0, 0, 0, -1); }
      if (M_) { for (const y of [0.06, 0.28]) M_.add(T(0.2 + y * 0.07, 0.01, 4, 14), IRON, 0, y, 0, PI / 2); M_.add(T(0.2, 0.008, 4, 10, PI), '#6a5a42', 0, 0.34, 0, 0, 0, 0); M_.add(CY(0.19, 0.17, 0.015, 12), '#0c1418', 0, 0.22, 0); }
    });
    if (p.tipped) { grp.rotation.set(0, 0, PI / 2); grp.position.y = 0.21; const o = new THREE.Group(); o.add(grp); return o; }
    return grp;
  },
});
registerPrimitive('pack:dng-bowls', {
  label: 'Tigelas de barro', category: 'Masmorra', icon: '🥣', collider: 'none', surface: 'stone',
  build: () => make3('bowls', (W, M_) => {
    if (!M_) return;
    for (const [x, z, s, c] of [[0, 0, 1, CLAY], [0.3, 0.12, 0.8, '#b98a5a'], [-0.18, 0.3, 0.9, '#8a4a30']]) { M_.lathe([[0.05 * s, 0], [0.13 * s, 0.03], [0.15 * s, 0.09]], 12, c, x, 0, z); M_.lathe([[0.15 * s, 0.09], [0.13 * s, 0.085], [0.05 * s, 0.015], [0, 0.015]], 12, mix(c, '#1a1008', 0.5), x, 0, z, -1); }
    M_.add(SP(0.05, 6, 4), '#c9b27a', 0.01, 0.03, 0.0, 0, 0, 0, 1.6, 0.5, 1.2); // casca de pão duro
  }, { rough: 0.9, metal: 0 }),
});

// ------------------------------------------------------------------ ESQUELETO (pose: 'lie' | 'sit' | 'hang')
function skeletonGeo(pose) {
  return gcache(`skel${pose}`, 1, g => {
    const bone = (a, b, r = 0.016) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); const e = new THREE.Euler().setFromQuaternion(q); g.add(CY(r, r * 0.8, l, 5), BONE, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, e.x, e.y, e.z); g.add(SP(r * 1.5, 5, 4), BONE, a[0], a[1], a[2]); g.add(SP(r * 1.5, 5, 4), BONE, b[0], b[1], b[2]); };
    // pontos do corpo (x = frente do esqueleto, y = cima, z = lado) conforme a pose
    let head, neck, chest, hip, shL, shR, elL, elR, haL, haR, kL, kR, fL, fR;
    if (pose === 'lie') { head = [-0.7, 0.07, 0]; neck = [-0.55, 0.05, 0]; chest = [-0.3, 0.06, 0]; hip = [0.1, 0.05, 0]; shL = [-0.45, 0.05, -0.17]; shR = [-0.45, 0.05, 0.17]; elL = [-0.2, 0.03, -0.32]; elR = [-0.2, 0.03, 0.32]; haL = [0.05, 0.02, -0.28]; haR = [0.1, 0.02, 0.4]; kL = [0.5, 0.04, -0.12]; kR = [0.5, 0.03, 0.14]; fL = [0.95, 0.02, -0.1]; fR = [0.9, 0.02, 0.2]; }
    else if (pose === 'sit') { head = [0, 0.95, -0.12]; neck = [0, 0.82, -0.12]; chest = [0, 0.6, -0.1]; hip = [0, 0.14, 0]; shL = [-0.17, 0.78, -0.12]; shR = [0.17, 0.78, -0.12]; elL = [-0.25, 0.5, -0.05]; elR = [0.25, 0.5, -0.05]; haL = [-0.22, 0.2, 0.15]; haR = [0.3, 0.25, 0.3]; kL = [-0.12, 0.3, 0.45]; kR = [0.14, 0.32, 0.45]; fL = [-0.12, 0.04, 0.85]; fR = [0.2, 0.04, 0.8]; }
    else { head = [0, 1.55, 0.12]; neck = [0, 1.42, 0.1]; chest = [0, 1.2, 0.08]; hip = [0, 0.8, 0.05]; shL = [-0.17, 1.38, 0.1]; shR = [0.17, 1.38, 0.1]; elL = [-0.32, 1.6, 0.05]; elR = [0.32, 1.6, 0.05]; haL = [-0.34, 1.95, 0.02]; haR = [0.34, 1.95, 0.02]; kL = [-0.1, 0.45, 0.12]; kR = [0.1, 0.45, 0.16]; fL = [-0.1, 0.05, 0.1]; fR = [0.1, 0.08, 0.2]; }
    g.add(SP(0.1, 10, 8), BONE, head[0], head[1], head[2], 0, 0, 0, 1, 1.1, 1.05); g.add(SP(0.045, 6, 4), '#201a14', head[0] - 0.045, head[1] + 0.01, head[2] + 0.09); g.add(SP(0.045, 6, 4), '#201a14', head[0] + 0.045, head[1] + 0.01, head[2] + 0.09);
    g.add(SP(0.06, 7, 5), mix(BONE, '#8a8070', 0.2), head[0], head[1] - 0.1, head[2] + 0.03, 0, 0, 0, 1, 0.5, 1);
    bone(neck, chest, 0.02); bone(chest, hip, 0.02); bone(shL, shR, 0.016); bone(shL, elL); bone(elL, haL); bone(shR, elR); bone(elR, haR); bone(hip, kL, 0.022); bone(kL, fL, 0.02); bone(hip, kR, 0.022); bone(kR, fR, 0.02);
    const dir = new THREE.Vector3(...chest).sub(new THREE.Vector3(...neck)).normalize();
    for (let i = 0; i < 5; i++) { const c = new THREE.Vector3(...neck).lerp(new THREE.Vector3(...chest), 0.1 + i * 0.2); for (const s of [-1, 1]) { const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().cross(new THREE.Vector3(1, 0, 0)).normalize()); g.add(T(0.1 - i * 0.008, 0.008, 4, 10, PI * 0.8), BONE, c.x, c.y, c.z + s * 0.002, pose === 'lie' ? PI / 2 : 0, s * 0.35, s * PI * 0.5 + (pose === 'lie' ? 0 : PI / 2)); } }
    g.add(SP(0.1, 8, 6), mix(BONE, '#8a8070', 0.15), hip[0], hip[1], hip[2], 0, 0, 0, 1.4, 0.55, 1.1);
  });
}
registerPrimitive('pack:dng-skeleton', {
  label: 'Esqueleto', category: 'Masmorra', icon: '💀', collider: 'none', surface: 'stone',
  defaults: { pose: 'lie' },
  build: p => { const m = new THREE.Mesh(skeletonGeo(['sit', 'hang'].includes(p.pose) ? p.pose : 'lie'), plainV(0.85, 0)); m.castShadow = true; m.receiveShadow = true; return m; },
});

// ------------------------------------------------------------------ MOLHO DE CHAVES NA PAREDE (origem na parede, +Z para fora)
registerPrimitive('pack:dng-keyring', {
  label: 'Molho de chaves na parede', category: 'Masmorra', icon: '🗝️', collider: 'none', surface: 'metal',
  build: () => {
    const gm = gcache('keyring', 2, g => {
      g.box(0, 1.65, 0.03, 0.34, 0.5, 0.05, '#4a3326'); g.add(CY(0.014, 0.014, 0.09, 6), IRON, 0, 1.85, 0.08, PI / 2);
      g.add(T(0.13, 0.012, 6, 16), IRON, 0, 1.5, 0.1, 0);
      const R = rng(71);
      for (let i = 0; i < 8; i++) { const a = -PI / 2 - 0.9 + i * 0.26, rr = 0.13, x = Math.cos(a) * rr, y = 1.5 + Math.sin(a) * rr, l = 0.14 + R() * 0.08; g.add(T(0.026, 0.009, 4, 8), '#7a7468', x, y - 0.02, 0.1, 0, 0, 0); g.box(x, y - 0.02 - l / 2 - 0.02, 0.1, 0.014, l, 0.014, '#8a8478'); g.box(x + 0.014, y - 0.02 - l - 0.015, 0.1, 0.03, 0.02, 0.012, '#8a8478'); }
    });
    return new THREE.Mesh(gm, plainV(0.5, 0.75));
  },
});

// ------------------------------------------------------------------ CORRENTE PENDURADA DO TETO (origem no teto) com argola
registerPrimitive('pack:dng-chain', {
  label: 'Corrente de teto com argola', category: 'Masmorra', icon: '⛓️', collider: 'none', surface: 'metal',
  defaults: { len: 1.6, hook: true },
  build: p => {
    const len = Math.max(0.3, Number(p.len) || 1.6), hook = p.hook !== false;
    const gm = gcache(`chain${len},${hook}`, 2, g => {
      g.box(0, -0.03, 0, 0.3, 0.06, 0.3, '#2a2b2e'); g.add(T(0.07, 0.016, 5, 10), IRON, 0, -0.12, 0, 0, 0, 0);
      let n = 0; for (let y = -0.2; y > -len; y -= 0.075, n++) g.add(T(0.032, 0.0085, 4, 8), n % 2 ? '#4a4d52' : '#3a3d42', 0, y, 0, 0, n % 2 ? PI / 2 : 0, 0);
      if (hook) g.add(T(0.07, 0.015, 5, 10, PI * 1.5), RUST, 0, -len - 0.07, 0, 0, 0, 0.3);
    });
    const m = new THREE.Mesh(gm, plainV(0.55, 0.7)); m.castShadow = false;
    return m;
  },
});

// ------------------------------------------------------------------ BARRIL QUEBRADO, CAIXOTE MOFADO, ENTULHO
registerPrimitive('pack:dng-barrel-broken', {
  label: 'Barril quebrado', category: 'Masmorra', icon: '🛢️', collider: 'box', surface: 'wood',
  build: () => make3('barrelb', (W, M_) => {
    const R = rng(81), n = 14;
    if (W) {
      for (let i = 0; i < n; i++) {
        const a = i / n * PI * 2, gone = R() < 0.25, fall = R() < 0.3;
        if (gone) continue;
        const hh = fall ? 0.5 : 0.35 + R() * 0.45;
        if (fall) W.box(Math.cos(a) * 0.55, 0.04, Math.sin(a) * 0.55, 0.12, 0.03, 0.55, wc(R), { ry: -a + 0.4 * R() });
        else W.box(Math.cos(a) * 0.3 * (1 + (hh > 0.6 ? 0 : 0.05)), hh / 2 + 0.05, Math.sin(a) * 0.3, 0.14, hh, 0.035, mix(wc(R), '#2a1d12', 0.15), { ry: -a, rz: 0.04 * (R() - 0.5) });
      }
      W.box(0, 0.035, 0, 0.62, 0.04, 0.62, WOOD[3]);
    }
    if (M_) { for (const y of [0.18, 0.62]) M_.add(T(0.31, 0.012, 4, 16, PI * 1.4), IRON, 0, y, 0, PI / 2, 0, 0); M_.add(T(0.3, 0.012, 4, 14), RUST, 0.55, 0.012, 0.35, PI / 2); M_.add(CY(0.28, 0.28, 0.012, 14), '#1b1713', 0, 0.06, 0); }
  }),
});
registerPrimitive('pack:dng-crate-moldy', {
  label: 'Caixote mofado', category: 'Masmorra', icon: '📦', collider: 'box', surface: 'wood',
  build: () => make3('cratem', (W, M_) => {
    const R = rng(91);
    if (W) {
      for (const [y, c] of [[0.1, 0], [0.31, 1], [0.52, 2], [0.73, 3]]) { W.box(0, y, 0.0, 0.96, 0.17, 0.96, mix(wc(R), '#26301e', 0.25)); }
      for (const [x, z] of [[-0.46, -0.46], [0.46, -0.46], [-0.46, 0.46], [0.46, 0.46]]) W.box(x, 0.42, z, 0.08, 0.84, 0.08, WOOD[1]);
      for (const s of [-1, 1]) { W.box(0, 0.42, s * 0.485, 0.9, 0.06, 0.03, WOOD[3]); W.box(s * 0.485, 0.42, 0, 0.03, 0.06, 0.9, WOOD[3]); }
    }
    if (M_) { for (let i = 0; i < 9; i++) M_.add(SP(0.1 + R() * 0.12, 6, 4), mix('#2e4a24', '#4d6a35', R()), (R() - 0.5) * 0.9, 0.14 + R() * 0.6, 0.49, 0, 0, 0, 1, 0.8, 0.12, 0.3); }
  }),
});
registerPrimitive('pack:dng-rubble', {
  label: 'Entulho e pedras soltas', category: 'Masmorra', icon: '🪨', collider: 'none', surface: 'stone',
  defaults: { seed: 1, r: 0.8 },
  build: p => {
    const r = Number(p.r) || 0.8, seed = p.seed | 0;
    const gm = gcache(`rub${r},${seed}`, 2, g => {
      const R = rng(seed * 13 + 5);
      for (let i = 0; i < 9; i++) { const a = R() * PI * 2, d = R() * r, s = 0.07 + R() * 0.16; g.add(new THREE.IcosahedronGeometry(s, 0), mix('#85817a', '#4a4741', R() * 0.7), Math.cos(a) * d, s * 0.5, Math.sin(a) * d, R() * 3, R() * 3, R() * 3, 1, 0.65 + R() * 0.3, 1, 0.2); }
      for (let i = 0; i < 5; i++) { const a = R() * PI * 2, d = R() * r * 1.1; g.add(new THREE.IcosahedronGeometry(0.035 + R() * 0.03, 0), '#6a665f', Math.cos(a) * d, 0.02, Math.sin(a) * d); }
    });
    const m = new THREE.Mesh(gm, stoneIn(p.mat)); m.castShadow = true; m.receiveShadow = true;
    return m;
  },
});

// ------------------------------------------------------------------ RAIZ ROMPENDO O TETO (origem no teto; desce `len` m)
registerPrimitive('pack:dng-root', {
  label: 'Raízes rompendo o teto', category: 'Masmorra', icon: '🌿', collider: 'none', surface: 'dirt',
  defaults: { len: 2.8, seed: 1 },
  build: p => {
    const len = Math.max(0.8, Number(p.len) || 2.8), seed = p.seed | 0;
    const gm = gcache(`root${len},${seed}`, 2, g => {
      const R = rng(seed * 17 + 2);
      // entulho e terra em volta do rombo
      for (let i = 0; i < 12; i++) { const a = R() * PI * 2, d = 0.25 + R() * 0.45, s = 0.08 + R() * 0.16; g.add(new THREE.IcosahedronGeometry(s, 0), mix(i % 3 ? '#85817a' : '#4d3a28', '#222', R() * 0.4), Math.cos(a) * d, -0.05 - R() * 0.15, Math.sin(a) * d, R() * 3, R() * 3, 0, 1, 0.7, 1, 0.3); }
      g.add(new THREE.CylinderGeometry(0.55, 0.62, 0.05, 12), '#2a1d12', 0, 0.02, 0);
      const strands = 6 + Math.floor(R() * 3);
      for (let k = 0; k < strands; k++) {
        const a0 = R() * PI * 2, x0 = Math.cos(a0) * (0.05 + R() * 0.3), z0 = Math.sin(a0) * (0.05 + R() * 0.3), L = len * (0.4 + R() * 0.6), wob = 0.25 + R() * 0.3, ph = R() * 6;
        const pts = Array.from({ length: 7 }, (_, i) => { const t = i / 6; return new THREE.Vector3(x0 + Math.sin(t * 5 + ph) * wob * t, -t * L, z0 + Math.cos(t * 4 + ph) * wob * t); });
        const curve = new THREE.CatmullRomCurve3(pts);
        for (let s = 0; s < 3; s++) { // afinando: 3 trechos de espessura decrescente
          const sub = new THREE.CatmullRomCurve3(curve.getPoints(30).slice(s * 10, s * 10 + 11));
          g.add(new THREE.TubeGeometry(sub, 8, (0.1 - s * 0.03) * (0.6 + R() * 0.6), 5), mix('#4d3524', '#2e2016', R() * 0.6), 0, 0, 0, 0, 0, 0, 1, 1, 1);
        }
      }
    });
    const m = new THREE.Mesh(gm, plainV(0.95, 0)); m.castShadow = false; m.receiveShadow = true;
    return m;
  },
});

// ------------------------------------------------------------------ GOTEJAMENTO (mancha úmida + som posicional sintetizado, sem arquivo)
let dripUrl = null;
function makeDrip() {
  if (dripUrl) return dripUrl;
  const SR = 22050, n = Math.floor(SR * 0.5), d = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / SR, f = 1300 - 900 * Math.min(1, t * 14); d[i] = Math.sin(2 * PI * f * t) * Math.exp(-t * 26) * 0.55 + Math.sin(2 * PI * f * 0.5 * t) * Math.exp(-t * 18) * 0.2; }
  const e = Math.floor(SR * 0.11); for (let i = 0; i + e < n; i++) d[i + e] += d[i] * 0.16; // eco curto
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
  dripUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return dripUrl;
}
registerPrimitive('pack:dng-drip', {
  label: 'Goteira (mancha e som)', category: 'Masmorra', icon: '💧', collider: 'none', surface: 'stone',
  defaults: { y: 3.5, every: 4 },
  // origem no piso, sob o ponto de goteira; a gota cai de y até o chão; toca a cada `every` s (aleatório) só se alguém está perto
  build: (p, ctx) => {
    const y0 = Number(p.y) || 3.5;
    const g = new THREE.Group();
    const stain = new THREE.Mesh(geo('dripst', () => new THREE.CircleGeometry(0.45, 14).rotateX(-PI / 2).translate(0, 0.024, 0)), mat('dripstm', () => new THREE.MeshStandardMaterial({ color: '#0a1218', roughness: 0.05, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    stain.receiveShadow = true; g.add(stain);
    const drop = new THREE.Mesh(geo('dripdr', () => new THREE.SphereGeometry(0.018, 6, 5).scale(1, 1.6, 1)), mat('dripdrm', () => new THREE.MeshStandardMaterial({ color: '#b8d4e2', roughness: 0.05, metalness: 0.2, emissive: '#2a4254' })));
    drop.visible = false; drop.castShadow = false; g.add(drop);
    g.userData.animated = true;
    let t = 1 + Math.random() * (Number(p.every) || 4), fall = -1;
    const tick = dt => {
      t -= dt;
      if (fall >= 0) { fall += dt; const k = fall * fall * 4.9; drop.position.y = y0 - k; if (drop.position.y <= 0.04) { fall = -1; drop.visible = false; hit(); } return; }
      if (t <= 0) { t = (Number(p.every) || 4) * (0.6 + Math.random() * 1.2); fall = 0; drop.visible = true; drop.position.y = y0; }
    };
    const hit = () => {
      try {
        const app = globalThis.vtt, e = liveEntity(ctx);
        const cam = app?.engine?.camera?.position;
        if (!app?.audio || !e || !cam) return;
        const d = Math.hypot(cam.x - e.position[0], cam.z - e.position[2]);
        if (d > 22) return;
        app.audio.playOneShot(makeDrip(), { position: [e.position[0], e.position[1] + 0.05, e.position[2]], volume: 0.35, refDistance: 1.5, maxDistance: 18, rate: 0.85 + Math.random() * 0.4 });
      } catch { /* sem áudio */ }
    };
    return { object: g, tick };
  },
});

registerFootprints({
  'dng-rack': [2.8, 1.3, 0, 'Potro', 'box'], 'dng-cage-hang': [1.3, 1.3, 0, 'Jaula suspensa', 'box'], 'dng-well': [2.7, 2.7, 0, 'Poço fundo', 'box'],
  'dng-alchemy': [2.7, 0.95, 0, 'Bancada de alquimia', 'box'], 'dng-shelf-vials': [2.0, 0.5, 0, 'Estante de frascos', 'box'], 'dng-instruments': [1.9, 0.8, 0, 'Bancada de instrumentos', 'box'],
  'dng-bars': [1.0, 0.15, 0, 'Grade de cela enferrujada', 'box'], 'dng-shackles': [0.9, 0.2, 0, 'Algemas na parede', 'none'], 'dng-straw': [1.8, 1.2, 0, 'Palha suja', 'none'],
  'dng-bucket': [0.45, 0.45, 0, 'Balde de madeira', 'none'], 'dng-bowls': [0.7, 0.6, 0, 'Tigelas de barro', 'none'], 'dng-skeleton': [1.0, 0.5, 0, 'Esqueleto', 'none'],
  'dng-keyring': [0.4, 0.15, 0, 'Molho de chaves', 'none'], 'dng-chain': [0.3, 0.3, 0, 'Corrente de teto', 'none'], 'dng-barrel-broken': [1.1, 1.1, 0, 'Barril quebrado', 'box'],
  'dng-crate-moldy': [1.0, 1.0, 0, 'Caixote mofado', 'box'], 'dng-rubble': [1.6, 1.6, 0, 'Entulho', 'none'], 'dng-root': [1.2, 1.2, 0, 'Raízes', 'none'], 'dng-drip': [0.9, 0.9, 0, 'Goteira', 'none'],
});

// ------------------------------------------------------------------ ESCADA DE PEDRA (cenário: sobe para o oeste, com muretas; collider caixa)
registerPrimitive('pack:dng-stairs', {
  label: 'Escada de pedra da masmorra', category: 'Masmorra', icon: '🪜', collider: 'box', surface: 'stone',
  defaults: { len: 3.6, rise: 1.6, w: 2.6 },
  // origem no pé da escada; sobe para −X (gire a peça para virar a escada)
  build: p => {
    const len = Number(p.len) || 3.6, rise = Number(p.rise) || 1.6, w = Number(p.w) || 2.6, n = Math.max(3, Math.round(len / 0.4));
    const gm = gcache(`stairs${len},${rise},${w}`, 2, g => {
      const R = rng(101);
      for (let i = 0; i < n; i++) {
        const x = -(i + 0.5) * len / n, hh = (i + 1) * rise / n;
        g.box(x, hh / 2, 0, len / n + 0.01, hh, w, mix('#8a867f', '#6f6b64', R() * 0.7)); // degrau maciço
        g.box(x + len / n * 0.5 - 0.02, hh - 0.025, 0, 0.06, 0.05, w + 0.02, '#a09c94'); // quina gasta
      }
      for (const s of [-1, 1]) { // muretas laterais inclinadas
        for (let i = 0; i < n; i++) { const x = -(i + 0.5) * len / n, hh = (i + 1) * rise / n + 0.55; g.box(x, hh / 2, s * (w / 2 + 0.12), len / n + 0.01, hh, 0.24, '#7a766f'); }
      }
      g.box(0.1, 0.1, 0, 0.4, 0.2, w + 0.6, '#6f6b64'); // soleira
    });
    const m = new THREE.Mesh(gm, stoneIn(p.mat)); m.castShadow = true; m.receiveShadow = true;
    return m;
  },
});

// ------------------------------------------------------------------ RATO (corre em volta do ponto, para, fareja; tick barato)
const ratGeo = () => gcache('rat', 1, g => {
  const fur = '#4a3f38', dark = '#2e2824', skin = '#b88a82';
  g.add(SP(0.1, 8, 6), fur, 0, 0.07, 0, 0, 0, 0, 1.6, 0.75, 0.8);
  g.add(SP(0.055, 7, 5), fur, 0.16, 0.075, 0, 0, 0, 0, 1.5, 1, 0.9);
  g.add(new THREE.ConeGeometry(0.035, 0.08, 6), skin, 0.24, 0.07, 0, 0, 0, -PI / 2);
  g.add(SP(0.012, 4, 3), '#050505', 0.2, 0.095, 0.03); g.add(SP(0.012, 4, 3), '#050505', 0.2, 0.095, -0.03);
  for (const s of [-1, 1]) g.add(SP(0.028, 6, 4), skin, 0.14, 0.125, s * 0.04, 0, 0, 0, 0.4, 1, 1);
  g.add(CY(0.006, 0.01, 0.3, 4), skin, -0.28, 0.05, 0, 0, 0, PI / 2 + 0.25);
  for (const [x, z] of [[0.08, 0.05], [0.08, -0.05], [-0.07, 0.05], [-0.07, -0.05]]) g.add(CY(0.01, 0.01, 0.045, 4), dark, x, 0.022, z);
});
registerPrimitive('pack:dng-rat', {
  label: 'Rato', category: 'Masmorra', icon: '🐀', collider: 'none', surface: 'stone',
  defaults: { r: 1.6, seed: 1 },
  build: p => {
    const r = Number(p.r) || 1.6, seed = p.seed | 0;
    const g = new THREE.Group(), body = new THREE.Mesh(ratGeo(), plainV(0.9, 0));
    body.castShadow = false; g.add(body);
    const R = rng(seed * 31 + 7);
    let a = R() * 6.28, spd = 0, wait = R() * 3, tx = 0, tz = 0, hx = 0, hz = 0;
    const pick = () => { const q = R() * 6.28, d = R() * r; tx = Math.cos(q) * d; tz = Math.sin(q) * d; };
    pick();
    const tick = dt => {
      if (wait > 0) { wait -= dt; body.position.y = 0.004 * Math.sin(performance.now() / 40); if (wait <= 0) { pick(); spd = 0.7 + R() * 0.6; } return; } // fareja
      const dx = tx - hx, dz = tz - hz, d = Math.hypot(dx, dz);
      if (d < 0.08) { wait = 1 + R() * 4; spd = 0; return; }
      const want = Math.atan2(-dz, dx); let da = want - a; da = Math.atan2(Math.sin(da), Math.cos(da)); a += da * Math.min(1, dt * 9);
      hx += Math.cos(a) * spd * dt; hz -= Math.sin(a) * spd * dt;
      g.position.set(hx, 0, hz); g.rotation.y = a; body.position.y = Math.abs(Math.sin(performance.now() / 55)) * 0.012;
    };
    return { object: g, tick };
  },
});

registerFootprints({ 'dng-stairs': [3.7, 2.9, 0, 'Escada de pedra', 'box'], 'dng-rat': [0.35, 0.2, 0, 'Rato', 'none'] });

// ------------------------------------------------------------------ V9 (5.10): ENCHIMENTO FUNDIDO (corredores e salas)
// params.items = [[id, x, y, z, rot, params]] (locais à entidade): as peças são montadas pelas próprias primitivas e
// fundidas por material (uma malha por material e por célula do mapa, sem sombra projetada). params.solid =
// [[x, z, meiaLargura, meiaProf, rot, altura]]: só esses retângulos bloqueiam (a entidade é collider 'none').
// Peças com animação/som (goteira, rato) não entram aqui: continuam como entidade própria.
/** Peças que bloqueiam quando vão no enchimento: id → [meiaLargura, meiaProf, altura]. */
export const DUNGEON_SOLID = {
  'pack:dng-barrel-broken': [0.35, 0.35, 0.8], 'pack:dng-crate-moldy': [0.48, 0.48, 0.85], 'pack:dng-bars': [0.6, 0.08, 1.9],
  'pack:dng-cage-hang': [0.56, 0.56, 2.4], 'pack:dng-pillar': [0.65, 0.65, 2], 'pack:crate-wood': [0.45, 0.45, 0.9],
  'pack:barrel-wine': [0.38, 0.38, 1], 'pack:brazier': [0.3, 0.3, 1], 'pack:altar': [0.9, 0.45, 1.1], 'pack:pillar-broken': [0.4, 0.4, 1.4],
  'pack:cage': [0.6, 0.6, 1.8], 'pack:prison-bars': [0.75, 0.08, 2.2], 'pack:candelabra': [0.22, 0.22, 1.5], 'pack:skull-pile': [0.42, 0.42, 0.7],
};
const _wrap = new THREE.Object3D();
/** grupo de desenho de um material: cor lisa/por vértice sem textura vira um só 'plain' (cor gravada no vértice). */
function fillSlot(m) {
  if (!m.map && !m.transparent && !m.normalMap && (!m.emissive || m.emissive.getHex() === 0) && m.roughness > 0.12) return 'plain';
  return m.uuid;
}
const fillCache = new Map();
function fillParts(items) {
  const key = JSON.stringify(items);
  let parts = fillCache.get(key);
  if (parts) return parts;
  const slots = new Map();
  for (const [id, x, y, z, rot, params] of items) {
    const res = buildPrimitive(id, params || {});
    if (!res?.object || res.tick) continue; // animadas ficam de fora (o gerador não as põe aqui)
    _wrap.position.set(x, y, z); _wrap.rotation.set(0, rot, 0); _wrap.clear(); _wrap.add(res.object); _wrap.updateMatrixWorld(true);
    res.object.traverse(o => {
      if (!o.isMesh || Array.isArray(o.material) || !o.geometry.attributes.position.count) return;
      const m = o.material, slot = fillSlot(m), src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      const n = src.attributes.position.count;
      if (!src.attributes.normal) src.computeVertexNormals();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', src.attributes.position.clone());
      g.setAttribute('normal', src.attributes.normal.clone());
      g.setAttribute('uv', src.attributes.uv ? src.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      const col = new Float32Array(n * 3), vc = m.vertexColors && src.attributes.color, base = slot === 'plain' ? m.color : null;
      for (let i = 0; i < n; i++) {
        col[i * 3] = (vc ? vc.getX(i) : 1) * (base ? base.r : 1);
        col[i * 3 + 1] = (vc ? vc.getY(i) : 1) * (base ? base.g : 1);
        col[i * 3 + 2] = (vc ? vc.getZ(i) : 1) * (base ? base.b : 1);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.applyMatrix4(o.matrixWorld);
      src.dispose();
      let s = slots.get(slot);
      if (!s) slots.set(slot, s = { material: slot === 'plain' ? plainV(0.85, 0.12) : m, list: [] });
      s.list.push(g);
    });
    _wrap.clear();
  }
  parts = [...slots.values()].map((s, i) => {
    const gm = geo(`dngfill${i}:${key}`, () => mergeGeometries(s.list, false));
    for (const g of s.list) g.dispose();
    return { geometry: gm, material: s.material };
  });
  fillCache.set(key, parts);
  return parts;
}
registerPrimitive('pack:dng-fill', {
  label: 'Enchimento de masmorra (fundido)', category: 'Masmorra', icon: '🕸️', collider: 'none', surface: 'stone', hidden: true,
  defaults: { items: [], solid: [] },
  build: p => {
    const grp = new THREE.Group();
    for (const { geometry, material } of fillParts(Array.isArray(p.items) ? p.items : [])) {
      const m = new THREE.Mesh(geometry, material); m.castShadow = false; m.receiveShadow = true;
      grp.add(m);
    }
    return grp;
  },
  segments: e => {
    const [px, py, pz] = e.position, ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry), out = [];
    for (const [x, z, hw, hd, rot, h] of e.params?.solid || []) {
      out.push(...rectSegments(px + x * c + z * s, pz - x * s + z * c, hw, hd, ry + rot, { id: e.id, bottom: py, top: py + h, move: true, vision: false, light: false, sound: false }));
    }
    return out;
  },
});
