// Comidas e bebidas apetitosas (prop "pack:food-*"): pratos com cores vivas, molho brilhante e vapor
// animado (sprites num único shader compartilhado, sem luzes). O prato diminui conforme as porções
// (entity.food.portions / food.max) — ver mods/food.js e a ação de comer do pacote B.
import * as THREE from 'three';
import { PI, geo, mat, std, vcol, glass, M, grp, colored, rng, liveEntity, lathe } from './kit3d.js';
import { FOOD } from '../engine/generators.js';

// ------------------------------------------------------------------ vapor (sprites no shader)
const steamMat = () => mat('steam', () => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 } },
  vertexShader: `attribute vec2 corner; attribute float seed; uniform float uTime; varying vec2 vUv; varying float vA;
    void main(){
      float life = fract(uTime * 0.32 + seed);
      vec3 c = position;
      c.y += life * 0.5;
      c.x += sin(uTime * 1.3 + seed * 12.0) * 0.035 * life;
      c.z += cos(uTime * 1.1 + seed * 7.0) * 0.035 * life;
      float size = 0.04 + life * 0.13;
      vec4 mv = modelViewMatrix * vec4(c, 1.0);
      mv.xy += corner * size;
      vA = smoothstep(0.0, 0.18, life) * (1.0 - life) * 0.42;
      vUv = corner;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `varying vec2 vUv; varying float vA;
    void main(){ float d = length(vUv); float a = smoothstep(1.0, 0.1, d) * vA; if (a < 0.004) discard; gl_FragColor = vec4(0.97, 0.96, 0.93, a); }`,
  transparent: true, depthWrite: false,
}));
function steamGeo(n, r, y0) {
  return geo(`steam${n},${r},${y0}`, () => {
    const R = rng(n * 31 + Math.round(r * 100));
    const pos = [], corner = [], seed = [], idx = [];
    for (let i = 0; i < n; i++) {
      const a = R() * PI * 2, d = Math.sqrt(R()) * r, s = i / n + R() * 0.1;
      for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(Math.cos(a) * d, y0, Math.sin(a) * d); corner.push(cx, cy); seed.push(s); }
      const b = i * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, y0 + 0.3, 0), 0.6);
    return g;
  });
}
function addSteam(root, n = 7, r = 0.08, y0 = 0.06) {
  const s = new THREE.Mesh(steamGeo(n, r, y0), steamMat());
  s.frustumCulled = false; s.castShadow = false; s.receiveShadow = false; s.renderOrder = 3;
  s.userData.noAO = true; s.userData.noDepth = true; s.userData.part = true;
  root.add(s);
  return s;
}

// ------------------------------------------------------------------ louça
const FOODM = (rough = 0.55) => vcol(rough, 0, '#120804'); // leve brilho quente: lê bem em tavernas escuras
const plate = (root, r = 0.14) => M(root, lathe(`plate${r}`, [[0, 0], [r * 0.7, 0], [r * 0.75, 0.008], [r, 0.022], [r * 1.02, 0.028], [r * 0.98, 0.03], [r * 0.72, 0.014], [0, 0.012]], 28), std('#f8f7f2', 0.15));
const bowl = (root, r = 0.1, h = 0.07, color = '#f4f1ea') => M(root, lathe(`bowl${r},${h},${color}`, [[0, 0], [r * 0.5, 0], [r * 0.55, 0.008], [r * 0.9, h * 0.5], [r, h], [r * 0.95, h], [r * 0.85, h * 0.5], [r * 0.45, 0.012], [0, 0.012]], 24), std(color, 0.2));
const board = (root, w = 0.4, d = 0.28) => M(root, colored(`board${w},${d}`, (a, k) => { k.box(w, 0.025, d, '#8a5a32', 0, 0, 0); k.box(0.08, 0.02, 0.04, '#7a4a26', w / 2 + 0.03, 0.002, 0); }), vcol(0.75));

/** Peças (porções) que somem conforme se come. */
function pieces(root, key, list, rough) {
  return list.map((fill, i) => M(root, colored(`${key}:${i}`, fill), FOODM(rough)));
}
/** Monta o resultado com tick: vapor + porções restantes. */
function serve(root, ctx, { parts = [], steam = null, liquid = null }) {
  root.userData.animated = true;
  for (const p of parts) p.userData.part = true;
  const st = steam ? addSteam(root, ...steam) : null;
  let acc = 1, lastShown = -1;
  const tick = (dt, t) => {
    if (st) st.material.uniforms.uTime.value = t;
    acc += dt;
    if (acc < 0.4) return;
    acc = 0;
    const e = liveEntity(ctx);
    const f = e?.food;
    const ratio = f && f.max ? Math.max(0, Math.min(1, f.portions / f.max)) : 1;
    if (ratio === lastShown) return;
    lastShown = ratio;
    const n = Math.ceil(ratio * parts.length);
    parts.forEach((p, i) => { p.visible = i < n; });
    if (liquid) { liquid.scale.y = Math.max(0.02, ratio); liquid.visible = ratio > 0; }
    if (st) st.visible = ratio > 0.05;
  };
  return { object: root, tick };
}

// ------------------------------------------------------------------ pratos
export const FOOD_DEFS = {};
// holdable/consumable: contrato do pacote B (pegar na mão, comer/beber em mordidas/goles)
const BIG = new Set(['food-feast', 'food-roast-chicken', 'food-pizza', 'food-cake']);
const food = (id, label, icon, build) => {
  const f = FOOD[id] || {};
  FOOD_DEFS[id] = { label, category: 'Comida', icon, collider: 'none', holdable: !BIG.has(id), consumable: { kind: f.drink ? 'drink' : 'food', bites: f.portions || 3, heal: f.drink ? 0 : 1 }, build };
};

food('food-steak', 'Bife com fritas', '🥩', (p, ctx) => {
  const g = grp(); plate(g, 0.15);
  const parts = pieces(g, 'steak', [
    (a, k) => { for (let i = 0; i < 9; i++) k.box(0.012, 0.012, 0.08, i % 3 ? '#f2c14e' : '#e9a93a', -0.08 + (i % 3) * 0.016, 0.03 + Math.floor(i / 3) * 0.012, 0.03 + (i % 2) * 0.01, 0, i * 0.4); },
    (a, k) => { k.sph(0.025, '#4f9d3a', 0.07, 0.035, -0.06, 1, 0.5, 1); k.sph(0.022, '#6bbf4a', 0.09, 0.04, -0.04, 1, 0.5, 1); k.cyl(0.02, 0.02, 0.008, '#e63946', 0.06, 0.045, -0.035, 12); },
    (a, k) => { k.sph(0.06, '#6b3218', 0.02, 0.04, -0.02, 1.15, 0.32, 0.8); for (let i = 0; i < 3; i++) k.box(0.1, 0.003, 0.008, '#2a120a', 0.02, 0.058, -0.05 + i * 0.025, 0.5); },
    (a, k) => { k.sph(0.05, '#7a3a1c', 0.0, 0.04, 0.05, 1.1, 0.3, 0.7); k.sph(0.012, '#d8a93c', -0.02, 0.055, 0.04, 1.5, 0.4, 1); },
  ]);
  return serve(g, ctx, { parts, steam: [6, 0.07, 0.05] });
});
food('food-roast-chicken', 'Frango assado', '🍗', (p, ctx) => {
  const g = grp(); M(g, lathe('platter', [[0, 0], [0.17, 0], [0.2, 0.02], [0.22, 0.03], [0.2, 0.032], [0, 0.015]], 28), std('#f8f7f2', 0.15), 0, 0, 0, 0, 0, 0, 1.3, 1, 1);
  const gold = '#b8682a', crisp = '#9a4f1c';
  const parts = pieces(g, 'chicken', [
    (a, k) => { for (let i = 0; i < 4; i++) k.sph(0.025, '#e0b04a', -0.2 + i * 0.03, 0.035, 0.12 - (i % 2) * 0.03); k.sph(0.015, '#4f9d3a', -0.12, 0.04, 0.14); },
    (a, k) => { for (let i = 0; i < 4; i++) k.sph(0.025, '#e0b04a', 0.13 + i * 0.03, 0.035, 0.1 - (i % 2) * 0.03); k.cyl(0.02, 0.02, 0.008, '#f4a261', 0.2, 0.04, -0.08, 10); },
    (a, k) => { k.sph(0.03, crisp, 0.1, 0.06, 0.05, 1.6, 0.8, 0.8); k.cyl(0.008, 0.006, 0.05, '#f1e3c8', 0.15, 0.07, 0.06, 6, 0, -1.2); },
    (a, k) => { k.sph(0.03, crisp, -0.1, 0.06, 0.05, 1.6, 0.8, 0.8); k.cyl(0.008, 0.006, 0.05, '#f1e3c8', -0.15, 0.07, 0.06, 6, 0, 1.2); },
    (a, k) => { k.sph(0.08, gold, 0, 0.08, -0.01, 1.25, 0.75, 1); },
    (a, k) => { k.sph(0.07, '#a85a22', 0, 0.1, -0.02, 1.1, 0.6, 0.9); k.sph(0.012, '#3a7a2a', 0.02, 0.15, 0); },
  ], 0.4);
  return serve(g, ctx, { parts, steam: [9, 0.12, 0.08] });
});
food('food-pizza', 'Pizza', '🍕', (p, ctx) => {
  const g = grp(); M(g, colored('pizzaboard', (a, k) => { k.cyl(0.2, 0.2, 0.02, '#a8784a', 0, 0, 0, 28); k.box(0.12, 0.02, 0.05, '#a8784a', 0.25, 0, 0); }), vcol(0.75));
  const parts = [];
  for (let i = 0; i < 8; i++) parts.push(...pieces(g, 'pizza' + i, [(a, k) => {
    const t0 = i / 8 * PI * 2;
    a(new THREE.CylinderGeometry(0.17, 0.17, 0.012, 6, 1, false, t0, PI / 4), '#e7b04a', 0, 0.026, 0);
    a(new THREE.CylinderGeometry(0.155, 0.155, 0.006, 6, 1, false, t0 + 0.02, PI / 4 - 0.04), '#f2c94c', 0, 0.034, 0);
    a(new THREE.TorusGeometry(0.163, 0.01, 4, 6, PI / 4), '#c8862e', 0, 0.033, 0, PI / 2, 0, -t0 - PI / 2 + 0.0);
    const m = t0 + PI / 8;
    k.cyl(0.018, 0.018, 0.005, '#b3261e', Math.sin(m) * 0.1, 0.037, Math.cos(m) * 0.1, 10);
    k.cyl(0.015, 0.015, 0.005, '#b3261e', Math.sin(m + 0.15) * 0.05, 0.037, Math.cos(m + 0.15) * 0.05, 10);
    k.sph(0.01, '#2d7a2d', Math.sin(m - 0.2) * 0.13, 0.04, Math.cos(m - 0.2) * 0.13, 1.3, 0.3, 0.8);
  }], 0.4));
  return serve(g, ctx, { parts, steam: [8, 0.12, 0.05] });
});
food('food-pasta', 'Espaguete ao sugo', '🍝', (p, ctx) => {
  const g = grp(); bowl(g, 0.15, 0.04, '#f8f7f2');
  const r = rng(7);
  const parts = pieces(g, 'pasta', [
    (a, k) => { for (let i = 0; i < 10; i++) a(new THREE.TorusGeometry(0.06 + r() * 0.03, 0.005, 4, 20), '#ecc96a', (r() - 0.5) * 0.04, 0.03 + r() * 0.01, (r() - 0.5) * 0.04, PI / 2 + (r() - 0.5) * 0.4, 0, r() * 3); },
    (a, k) => { for (let i = 0; i < 8; i++) a(new THREE.TorusGeometry(0.045 + r() * 0.02, 0.005, 4, 18), '#f0d17a', (r() - 0.5) * 0.03, 0.045 + r() * 0.01, (r() - 0.5) * 0.03, PI / 2 + (r() - 0.5) * 0.5, 0, r() * 3); },
    (a, k) => { k.sph(0.045, '#c0281c', 0, 0.06, 0, 1.2, 0.35, 1.2); k.sph(0.012, '#2d7a2d', 0.02, 0.075, 0.01, 1.4, 0.3, 0.9); k.sph(0.01, '#2d7a2d', -0.01, 0.076, 0.02, 1.4, 0.3, 0.9); for (let i = 0; i < 6; i++) k.box(0.006, 0.003, 0.006, '#fff8e0', (r() - 0.5) * 0.06, 0.08, (r() - 0.5) * 0.06); },
  ], 0.35);
  return serve(g, ctx, { parts, steam: [6, 0.06, 0.07] });
});
food('food-sushi', 'Sushi', '🍣', (p, ctx) => {
  const g = grp(); board(g, 0.36, 0.16);
  const fish = ['#ff8a5b', '#e63946', '#ffb38a', '#f8f8f0'];
  const parts = [];
  for (let i = 0; i < 8; i++) parts.push(...pieces(g, 'sushi' + i, [(a, k) => {
    const x = -0.14 + (i % 4) * 0.09, z = i < 4 ? -0.035 : 0.04;
    if (i < 4) { k.box(0.05, 0.022, 0.03, '#f8f8f2', x, 0.013, z); k.box(0.058, 0.01, 0.034, fish[i], x, 0.035, z); k.box(0.058, 0.002, 0.004, '#ffffff', x, 0.046, z - 0.005); }
    else { k.cyl(0.02, 0.02, 0.03, '#16241a', x, 0.013, z, 12); k.cyl(0.016, 0.016, 0.032, '#f8f8f2', x, 0.013, z, 12); k.cyl(0.007, 0.007, 0.034, i % 2 ? '#ff8a5b' : '#7ac74f', x, 0.013, z, 8); }
  }], 0.3));
  M(g, colored('sushiside', (a, k) => { k.sph(0.015, '#8cc63f', 0.15, 0.02, 0.05, 1, 0.6, 1); k.box(0.03, 0.005, 0.03, '#f4b6c2', 0.15, 0.014, -0.04); }), FOODM(0.4));
  return serve(g, ctx, { parts });
});
food('food-ramen', 'Lámen', '🍜', (p, ctx) => {
  const g = grp(); bowl(g, 0.11, 0.08, '#2b1a1a');
  const liquid = M(g, colored('ramenbroth', (a, k) => k.cyl(0.098, 0.098, 0.05, '#d9902e', 0, 0.015, 0, 24)), vcol(0.15, 0, '#2a1404'));
  const parts = pieces(g, 'ramen', [
    (a, k) => { const r = rng(3); for (let i = 0; i < 8; i++) a(new THREE.TorusGeometry(0.04 + r() * 0.03, 0.004, 4, 16), '#f3dc8a', (r() - 0.5) * 0.04, 0.066, (r() - 0.5) * 0.04, PI / 2, 0, r() * 3); },
    (a, k) => { k.cyl(0.035, 0.035, 0.008, '#c97a5a', -0.04, 0.068, 0.02, 14); k.cyl(0.028, 0.028, 0.009, '#f2d6c4', -0.04, 0.068, 0.02, 14); },
    (a, k) => { k.sph(0.022, '#ffffff', 0.04, 0.07, -0.02, 1, 0.5, 1.2); k.sph(0.012, '#f2a12e', 0.04, 0.078, -0.02, 1, 0.4, 1); k.box(0.04, 0.05, 0.004, '#1b2a1b', 0.0, 0.07, -0.07, 0, 0.3, 0.2); for (let i = 0; i < 6; i++) k.cyl(0.005, 0.005, 0.004, '#5fbf3a', 0.02 + (i % 3) * 0.012, 0.075, 0.04 + (i % 2) * 0.01, 6); }, // V6 (19): a 7ª rodela caía em cima da 1ª
  ], 0.35);
  return serve(g, ctx, { parts: [...parts], steam: [8, 0.07, 0.08], liquid });
});
food('food-dumplings', 'Dim sum', '🥟', (p, ctx) => {
  const g = grp(); M(g, colored('steamer', (a, k) => { k.cyl(0.13, 0.13, 0.06, '#c49a5a', 0, 0, 0, 24); k.cyl(0.12, 0.12, 0.01, '#e8d5a8', 0, 0.05, 0, 24); }), vcol(0.8));
  const parts = [];
  for (let i = 0; i < 6; i++) parts.push(...pieces(g, 'dumpling' + i, [(a, k) => { const ang = i / 6 * PI * 2, x = Math.cos(ang) * 0.065, z = Math.sin(ang) * 0.065; k.sph(0.032, '#f6efe0', x, 0.07, z, 1, 0.75, 1); k.cone(0.012, 0.02, '#efe3cc', x, 0.085, z, 6); }], 0.4));
  return serve(g, ctx, { parts, steam: [7, 0.08, 0.08] });
});
food('food-tacos', 'Tacos', '🌮', (p, ctx) => {
  const g = grp(); plate(g, 0.15);
  const parts = [];
  for (let i = 0; i < 3; i++) parts.push(...pieces(g, 'taco' + i, [(a, k) => {
    const z = -0.06 + i * 0.06;
    a(new THREE.CylinderGeometry(0.05, 0.05, 0.11, 14, 1, true, 0, PI), '#e8b04a', 0, 0.06, z, 0, 0, PI / 2);
    k.sph(0.035, '#6b3a1e', 0, 0.035, z, 1.4, 0.5, 0.6); k.sph(0.02, '#5fbf3a', 0.02, 0.055, z, 1.6, 0.4, 0.6); k.sph(0.012, '#e63946', -0.02, 0.06, z, 1, 0.6, 1); k.sph(0.012, '#f1faee', 0.03, 0.06, z, 1, 0.4, 1);
  }], 0.45));
  M(g, colored('tacoside', (a, k) => { k.cyl(0.025, 0.025, 0.006, '#9ad04a', 0.11, 0.02, 0.05, 10); k.cyl(0.03, 0.025, 0.02, '#c0281c', 0.1, 0.015, -0.08, 12); }), FOODM(0.4));
  return serve(g, ctx, { parts });
});
food('food-feijoada', 'Feijoada', '🍲', (p, ctx) => {
  const g = grp(); M(g, lathe('clay', [[0, 0], [0.08, 0], [0.12, 0.05], [0.13, 0.1], [0.12, 0.11], [0.11, 0.06], [0, 0.015]], 22), std('#7a3a1c', 0.6));
  const liquid = M(g, colored('feijbroth', (a, k) => k.cyl(0.11, 0.11, 0.07, '#24120c', 0, 0.02, 0, 22)), vcol(0.2, 0, '#0a0402'));
  const r = rng(11);
  const parts = pieces(g, 'feij', [
    (a, k) => { for (let i = 0; i < 6; i++) k.cyl(0.018, 0.018, 0.012, '#8a2a1a', (r() - 0.5) * 0.12, 0.092, (r() - 0.5) * 0.12, 10); },
    (a, k) => { for (let i = 0; i < 5; i++) k.sph(0.02, '#5a2a1a', (r() - 0.5) * 0.1, 0.09, (r() - 0.5) * 0.1, 1.3, 0.5, 1); k.sph(0.008, '#4f9d3a', 0.02, 0.1, 0, 1.4, 0.3, 1); },
  ], 0.3);
  M(g, colored('feijside', (a, k) => { k.cyl(0.06, 0.05, 0.03, '#f4f1ea', 0.2, 0, 0, 16); k.sph(0.05, '#fbfaf5', 0.2, 0.03, 0, 1, 0.4, 1); k.cyl(0.05, 0.045, 0.025, '#f4f1ea', 0.17, 0, 0.13, 16); k.sph(0.045, '#e3c27a', 0.17, 0.025, 0.13, 1, 0.35, 1); k.cyl(0.03, 0.03, 0.008, '#f77f00', 0.08, 0.004, 0.17, 12); k.cyl(0.024, 0.024, 0.009, '#ffb347', 0.08, 0.004, 0.17, 12); }), FOODM(0.45));
  return serve(g, ctx, { parts, steam: [8, 0.08, 0.1], liquid });
});
food('food-churrasco', 'Espetos de churrasco', '🍢', (p, ctx) => {
  const g = grp(); board(g, 0.44, 0.24);
  const parts = [];
  for (let i = 0; i < 5; i++) parts.push(...pieces(g, 'esp' + i, [(a, k) => { const z = -0.08 + i * 0.04; k.rod([-0.2, 0.04, z], [0.2, 0.04, z], 0.003, '#c9ced6'); for (let j = 0; j < 5; j++) k.sph(0.022, j % 2 ? '#7a2e1a' : '#a3421f', -0.12 + j * 0.055, 0.045, z, 1.1, 0.9, 0.9); }], 0.4));
  M(g, colored('farofa', (a, k) => { k.cyl(0.04, 0.035, 0.02, '#f4f1ea', 0.25, 0, -0.12, 14); k.sph(0.035, '#d9b26a', 0.25, 0.02, -0.12, 1, 0.35, 1); }), FOODM(0.6));
  return serve(g, ctx, { parts, steam: [6, 0.12, 0.06] });
});
food('food-kebab', 'Kebab com homus', '🥙', (p, ctx) => {
  const g = grp(); plate(g, 0.15);
  const parts = pieces(g, 'kebab', [
    (a, k) => { k.cyl(0.05, 0.045, 0.02, '#f4f1ea', 0.07, 0.012, -0.05, 16); k.cyl(0.045, 0.045, 0.012, '#e9d3a3', 0.07, 0.025, -0.05, 16); k.cyl(0.015, 0.015, 0.002, '#c9a227', 0.07, 0.037, -0.05, 10); k.sph(0.006, '#7a1f24', 0.08, 0.04, -0.04); },
    (a, k) => { for (let i = 0; i < 6; i++) k.box(0.06, 0.008, 0.025, '#8a4a22', -0.04, 0.03 + i * 0.006, 0.02, i * 0.4); },
    (a, k) => { k.cyl(0.07, 0.07, 0.01, '#e8c27a', -0.04, 0.025, 0.03, 18); k.sph(0.012, '#e63946', 0.02, 0.04, 0.07); k.sph(0.012, '#e63946', 0.05, 0.04, 0.05); k.sph(0.015, '#5fbf3a', -0.08, 0.04, -0.05, 1.4, 0.4, 1); },
  ], 0.45);
  return serve(g, ctx, { parts });
});
food('food-soup', 'Sopa', '🥣', (p, ctx) => {
  const g = grp(); plate(g, 0.13); const gg = grp(); gg.position.y = 0.012; g.add(gg); bowl(gg, 0.09, 0.06, '#f4f1ea');
  const liquid = M(gg, colored('soup', (a, k) => { k.cyl(0.08, 0.08, 0.04, '#e07a2e', 0, 0.012, 0, 20); }), vcol(0.15, 0, '#2a1004'));
  const parts = pieces(g, 'soup', [(a, k) => { k.sph(0.007, '#3a7a2a', 0.01, 0.068, 0.01); k.sph(0.006, '#fff8e0', -0.02, 0.068, -0.01, 2, 0.4, 2); k.box(0.07, 0.03, 0.04, '#d9a35a', 0.12, 0.02, 0.06, 0.6); }], 0.4);
  return serve(g, ctx, { parts, steam: [7, 0.06, 0.08], liquid });
});
food('food-stew', 'Ensopado', '🍲', (p, ctx) => {
  const g = grp(); M(g, lathe('woodbowl', [[0, 0], [0.07, 0], [0.11, 0.04], [0.12, 0.08], [0.11, 0.08], [0.1, 0.045], [0, 0.012]], 20), std('#8a5a32', 0.7));
  const liquid = M(g, colored('stewbroth', (a, k) => k.cyl(0.1, 0.1, 0.05, '#6e3a1a', 0, 0.02, 0, 20)), vcol(0.25, 0, '#1a0802'));
  const r = rng(5);
  const parts = pieces(g, 'stew', [
    (a, k) => { for (let i = 0; i < 5; i++) k.box(0.022, 0.018, 0.022, '#e07a2e', (r() - 0.5) * 0.12, 0.068, (r() - 0.5) * 0.12, r(), r()); },
    (a, k) => { for (let i = 0; i < 5; i++) k.sph(0.018, i % 2 ? '#e9d8a6' : '#5a2a14', (r() - 0.5) * 0.12, 0.07, (r() - 0.5) * 0.12, 1, 0.7, 1); k.rod([0.05, 0.06, 0], [0.18, 0.13, 0.02], 0.006, '#7a4a26'); },
  ], 0.35);
  return serve(g, ctx, { parts, steam: [7, 0.07, 0.08], liquid });
});
food('food-burger', 'Hambúrguer', '🍔', (p, ctx) => {
  const g = grp(); plate(g, 0.15);
  const parts = pieces(g, 'burger', [
    (a, k) => { for (let i = 0; i < 9; i++) k.box(0.011, 0.011, 0.07, '#f2c14e', 0.07 + (i % 3) * 0.014, 0.03 + Math.floor(i / 3) * 0.011, -0.06, 0, 0.4 + i * 0.3); },
    (a, k) => { k.cyl(0.055, 0.055, 0.02, '#d9a35a', -0.02, 0.015, 0.02, 20); k.cyl(0.058, 0.058, 0.018, '#5a2a14', -0.02, 0.035, 0.02, 20); },
    (a, k) => { k.box(0.11, 0.004, 0.11, '#f2c94c', -0.02, 0.053, 0.02, 0.4); k.cyl(0.06, 0.06, 0.006, '#5fbf3a', -0.02, 0.057, 0.02, 9); k.cyl(0.045, 0.045, 0.006, '#e63946', -0.02, 0.063, 0.02, 14); k.sph(0.057, '#d18a3a', -0.02, 0.07, 0.02, 1, 0.55, 1); for (let i = 0; i < 6; i++) k.sph(0.004, '#fff3cf', -0.02 + Math.cos(i) * 0.03, 0.1, 0.02 + Math.sin(i) * 0.03); },
  ], 0.45);
  return serve(g, ctx, { parts });
});
food('food-bread', 'Pão rústico', '🍞', (p, ctx) => {
  const g = grp(); board(g, 0.34, 0.22);
  const parts = pieces(g, 'bread', [
    (a, k) => { k.cyl(0.05, 0.05, 0.015, '#c98a3e', 0.12, 0.075, 0.05, 16, PI / 2); k.cyl(0.045, 0.045, 0.016, '#f1dfb0', 0.12, 0.075, 0.05, 16, PI / 2); },
    (a, k) => { k.cyl(0.05, 0.05, 0.015, '#c98a3e', 0.1, 0.075, -0.04, 16, PI / 2); k.cyl(0.045, 0.045, 0.016, '#f1dfb0', 0.1, 0.075, -0.04, 16, PI / 2); },
    (a, k) => { k.sph(0.07, '#b8722e', -0.04, 0.05, 0, 1.4, 0.75, 0.9); },
    (a, k) => { k.sph(0.06, '#a8622a', -0.1, 0.045, 0, 1.0, 0.75, 0.85); for (let i = 0; i < 3; i++) k.box(0.004, 0.005, 0.07, '#f1dfb0', -0.08 + i * 0.03, 0.098, 0, 0.5); },
  ], 0.55);
  return serve(g, ctx, { parts });
});
food('food-cake', 'Bolo', '🎂', (p, ctx) => {
  const g = grp(); M(g, colored('cakestand', (a, k) => { k.cyl(0.18, 0.17, 0.012, '#f8f7f2', 0, 0.09, 0, 28); k.cyl(0.02, 0.05, 0.09, '#f8f7f2', 0, 0, 0, 16); }), std('#f8f7f2', 0.15));
  const parts = [];
  for (let i = 0; i < 8; i++) parts.push(...pieces(g, 'cake' + i, [(a, k) => {
    const t0 = i / 8 * PI * 2;
    a(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 5, 1, false, t0, PI / 4), '#5a2a14', 0, 0.122, 0);
    a(new THREE.CylinderGeometry(0.15, 0.15, 0.012, 5, 1, false, t0, PI / 4), '#f8e3c8', 0, 0.148, 0);
    a(new THREE.CylinderGeometry(0.15, 0.15, 0.035, 5, 1, false, t0, PI / 4), '#4a2010', 0, 0.172, 0);
    a(new THREE.CylinderGeometry(0.152, 0.152, 0.008, 5, 1, false, t0, PI / 4), '#2e1208', 0, 0.193, 0);
    const m = t0 + PI / 8; k.sph(0.016, '#e63946', Math.sin(m) * 0.11, 0.205, Math.cos(m) * 0.11, 1, 1.2, 1);
  }], 0.35));
  return serve(g, ctx, { parts });
});
food('food-fruit', 'Fruteira', '🍎', (p, ctx) => {
  const g = grp(); bowl(g, 0.14, 0.06, '#c9a227');
  const parts = pieces(g, 'fruit', [
    (a, k) => { k.sph(0.035, '#c1121f', 0.05, 0.075, 0.03); k.cyl(0.003, 0.003, 0.02, '#3a2a1a', 0.05, 0.105, 0.03, 4); },
    (a, k) => { k.sph(0.036, '#f77f00', -0.05, 0.075, 0.02); },
    (a, k) => { k.sph(0.034, '#90be6d', 0.0, 0.07, -0.05); },
    (a, k) => { for (let i = 0; i < 9; i++) k.sph(0.012, '#6a1b9a', -0.03 + (i % 3) * 0.018, 0.1 + Math.floor(i / 3) * 0.012, 0.0 + (i % 2) * 0.01); },
    (a, k) => { a(new THREE.TorusGeometry(0.06, 0.014, 6, 12, 1.6), '#ffd60a', 0.0, 0.1, 0.04, 0.3, 0, 0.2); },
    (a, k) => { k.sph(0.036, '#d62828', -0.02, 0.06, 0.06); },
  ], 0.35);
  return serve(g, ctx, { parts });
});
food('food-feast', 'Leitão assado', '🐖', (p, ctx) => {
  const g = grp(); M(g, colored('feastplatter', (a, k) => { k.box(0.85, 0.02, 0.55, '#8a5a32', 0, 0, 0); k.box(0.8, 0.012, 0.5, '#c9a227', 0, 0.02, 0); }), vcol(0.45, 0.5));
  const parts = pieces(g, 'feast', [
    (a, k) => { for (let i = 0; i < 6; i++) k.sph(0.03, '#e0b04a', -0.35 + i * 0.06, 0.05, 0.2); },
    (a, k) => { for (let i = 0; i < 6; i++) k.sph(0.03, i % 2 ? '#f77f00' : '#90be6d', -0.35 + i * 0.06, 0.05, -0.2); },
    (a, k) => { k.sph(0.07, '#a85a22', 0.22, 0.12, 0, 1.1, 0.9, 0.9); k.sph(0.035, '#c1121f', 0.3, 0.12, 0); },
    (a, k) => { k.sph(0.13, '#b8682a', 0.05, 0.13, 0, 1.2, 0.8, 0.85); },
    (a, k) => { k.sph(0.13, '#a85a22', -0.12, 0.13, 0, 1.2, 0.8, 0.85); for (const [x, z] of [[-0.2, 0.08], [-0.2, -0.08], [0.1, 0.09], [0.1, -0.09]]) k.cyl(0.025, 0.02, 0.1, '#9a4f1c', x, 0.03, z, 8); },
    (a, k) => { k.cone(0.03, 0.06, '#8a3a1a', -0.28, 0.1, 0, 6, 0, PI / 2 + 0.4); k.sph(0.01, '#3a7a2a', 0.0, 0.25, 0.0); },
  ], 0.35);
  return serve(g, ctx, { parts, steam: [12, 0.25, 0.15] });
});
// ------------------------------------------------------------------ bebidas
const cupGeo = (key, pts) => lathe(key, pts, 20);
food('food-coffee', 'Café', '☕', (p, ctx) => {
  const g = grp(); M(g, cupGeo('saucer', [[0, 0], [0.07, 0.004], [0.08, 0.012], [0, 0.008]]), std('#f8f7f2', 0.15));
  M(g, cupGeo('cup', [[0, 0.008], [0.03, 0.008], [0.042, 0.07], [0.045, 0.072], [0.04, 0.072], [0.028, 0.016], [0, 0.016]]), std('#f8f7f2', 0.15));
  M(g, geo('cuphandle', () => new THREE.TorusGeometry(0.018, 0.005, 6, 12, PI)), std('#f8f7f2', 0.15), 0.048, 0.045, 0, 0, 0, -PI / 2);
  const liquid = M(g, colored('coffeeliq', (a, k) => k.cyl(0.039, 0.033, 0.05, '#3a1d0e', 0, 0.016, 0, 16)), vcol(0.1, 0, '#0a0402'));
  M(g, colored('crema', (a, k) => k.cyl(0.038, 0.038, 0.002, '#c08a54', 0, 0.066, 0, 16)), vcol(0.3)).userData.part = true;
  return serve(g, ctx, { steam: [5, 0.025, 0.07], liquid });
});
food('food-tea', 'Chá', '🍵', (p, ctx) => {
  const g = grp(); M(g, cupGeo('teacup', [[0, 0], [0.025, 0], [0.04, 0.02], [0.05, 0.055], [0.052, 0.058], [0.047, 0.058], [0.035, 0.022], [0, 0.008]]), std('#f4f9f6', 0.15));
  const liquid = M(g, colored('tealiq', (a, k) => k.cyl(0.044, 0.03, 0.042, '#b8862b', 0, 0.01, 0, 16)), vcol(0.1, 0, '#120a02'));
  return serve(g, ctx, { steam: [5, 0.025, 0.06], liquid });
});
const glassCup = (g, key, pts) => M(g, cupGeo(key, pts), glass('#e6f2f8', 0.3));
food('food-wine', 'Taça de vinho', '🍷', (p, ctx) => {
  const g = grp(); glassCup(g, 'wineglass', [[0, 0], [0.035, 0.002], [0.035, 0.006], [0.005, 0.01], [0.004, 0.09], [0.03, 0.11], [0.038, 0.15], [0.034, 0.19], [0.032, 0.19], [0.036, 0.15], [0.028, 0.115], [0, 0.1]]);
  const liquid = M(g, colored('wineliq', (a, k) => { a(new THREE.SphereGeometry(0.033, 16, 8, 0, PI * 2, PI / 2, PI / 2), '#6a0d1f', 0, 0.14, 0, PI); }), vcol(0.05, 0, '#1a0206'));
  liquid.position.y = 0;
  return serve(g, ctx, { liquid });
});
food('food-beer', 'Caneca de cerveja', '🍺', (p, ctx) => {
  const g = grp(); glassCup(g, 'beermug', [[0, 0], [0.045, 0], [0.048, 0.15], [0.044, 0.15], [0.041, 0.012], [0, 0.012]]);
  M(g, geo('mughandle', () => new THREE.TorusGeometry(0.035, 0.008, 6, 14, PI)), glass('#e6f2f8', 0.35), 0.055, 0.075, 0, 0, 0, -PI / 2);
  const liquid = M(g, colored('beerliq', (a, k) => { k.cyl(0.04, 0.04, 0.11, '#e8a317', 0, 0.012, 0, 16); k.cyl(0.042, 0.042, 0.025, '#fffaf0', 0, 0.122, 0, 16); }), vcol(0.2, 0, '#2a1a02'));
  return serve(g, ctx, { liquid });
});
food('food-water', 'Copo d’água', '🥛', (p, ctx) => {
  const g = grp(); glassCup(g, 'waterglass', [[0, 0], [0.03, 0], [0.036, 0.12], [0.033, 0.12], [0.027, 0.008], [0, 0.008]]);
  const liquid = M(g, colored('waterliq', (a, k) => k.cyl(0.031, 0.026, 0.09, '#9fd3ea', 0, 0.008, 0, 16)), mat('waterliqm', () => new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.55, roughness: 0.05, depthWrite: false })));
  return serve(g, ctx, { liquid });
});
export { serve, addSteam, glassCup, cupGeo }; // V5 (pacote P): sorvetes, cafés e drinques reaproveitam a louça/vapor/porções
