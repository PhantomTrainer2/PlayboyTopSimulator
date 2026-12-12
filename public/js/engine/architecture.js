// Primitivas de arquitetura (categoria "Arquitetura"): piso/laje, telhado, escada, coluna e cerca.
// Geometria procedural com texturas de superfície (proceduralTextures) e UV em metros.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive } from './primitives.js';
import { surfaceMaterial, surfaceInfo } from './proceduralTextures.js';

const UP = new THREE.Vector3(0, 1, 0);

/** Material de superfície com repetição pelo tamanho real (metros / escala da textura). */
function mat(id, w, h, opts = {}) {
  const sc = surfaceInfo(id)?.scale || 2;
  return surfaceMaterial(id, { repeat: [Math.max(0.05, w / sc), Math.max(0.05, h / sc)], ...opts });
}
/** Material com UV já em "repetições" (para geometrias com UV calculado em metros/escala). */
function matUV(id, opts = {}) { return surfaceMaterial(id, { repeat: [1, 1], ...opts }); }
const scaleOf = id => surfaceInfo(id)?.scale || 2;

/** Malha a partir de triângulos [[x,y,z]×3], com normais planas e UV planar em metros/escala. */
function triMesh(tris, material, scale) {
  const pos = [], nor = [], uv = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const n = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  for (const t of tris) {
    a.fromArray(t[0]); b.fromArray(t[1]); c.fromArray(t[2]);
    n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    if (Math.abs(n.y) > 0.99) u.set(1, 0, 0); else u.crossVectors(UP, n).normalize();
    v.crossVectors(n, u);
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push(p.dot(u) / scale, p.dot(v) / scale);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const quad = (p0, p1, p2, p3) => [[p0, p1, p2], [p0, p2, p3]];

function shadowed(o) { o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return o; }

// ------------------------------------------------------------------ piso / laje
function buildFloor(p) {
  const w = Math.max(0.1, p.w), d = Math.max(0.1, p.d), t = Math.max(0.02, p.thickness ?? 0.15);
  const g = new THREE.BoxGeometry(w, t, d);
  g.translate(0, -t / 2, 0); // topo em y = 0
  const fm = mat(p.material || 'planks', w, d, { color: p.color || null });
  // V8 (P3 / 1.6d): z-fighting entre camadas coplanares (rua/calçada sobre terreno, tapete sobre piso). polygonOffset é estado GL (não
  // entra no programa do shader). Sempre MAIS FRACO que os decalques existentes (-2/-2: poças, sangue, pegadas, rachaduras), para que
  // eles continuem por cima: lâmina fina (tapete) -1/-1; piso/rua de 3 a 8 cm -0,5/-0,5; laje grossa (> 8 cm) sem offset.
  const po = t <= 0.03 ? -1 : t <= 0.08 ? -0.5 : 0;
  if (po) { fm.polygonOffset = true; fm.polygonOffsetFactor = po; fm.polygonOffsetUnits = po; }
  const m = new THREE.Mesh(g, fm);
  m.receiveShadow = true;
  m.castShadow = true;
  return m;
}

// ------------------------------------------------------------------ telhado
function buildRoof(p) {
  let w = Math.max(0.5, p.w), d = Math.max(0.5, p.d);
  const style = p.style || 'gable';
  const material = p.material || 'roof-tiles';
  const gableMat = p.gableMaterial || material;
  const ov = Math.max(0, p.overhang ?? 0.4);
  const group = new THREE.Group();
  // constrói com a cumeeira ao longo de X; gira se o lado maior for Z
  const swap = d > w && style !== 'flat' && style !== 'shed';
  if (swap) [w, d] = [d, w];
  const h = Math.max(0.1, p.height ?? Math.min(w, d) * 0.4);
  const L = w / 2 + ov, H = d / 2 + ov;
  const sc = scaleOf(material);
  const roofM = matUV(material, { side: THREE.DoubleSide });
  const gableM = matUV(gableMat, { side: THREE.DoubleSide });

  if (style === 'flat' && Array.isArray(p.sides)) {
    // V8 (P17): laje de um trecho de telhado de contorno não retangular (L/H): p.sides = [fundo, frente, esquerda, direita]; lado falso = interno
    // (encosta no telhado vizinho: sem beiral e sem platibanda). Sem p.sides o ramo abaixo fica idêntico.
    const t = 0.25, ph = 0.5, pt = 0.18;
    const [sB, sF, sL, sR] = p.sides.map(Boolean);
    const oB = sB ? ov : 0, oF = sF ? ov : 0, oL = sL ? ov : 0, oR = sR ? ov : 0;
    const sw = w + oL + oR, sdp = d + oB + oF, cx = (oR - oL) / 2, cz = (oF - oB) / 2;
    group.add(new THREE.Mesh(new THREE.BoxGeometry(sw, t, sdp).translate(cx, t / 2, cz), mat(material, sw, sdp)));
    const pm = mat(gableMat, w, ph);
    for (const [on, x, z, sx, sz] of [[sB, cx, -(d / 2 + oB) + pt / 2, sw, pt], [sF, cx, d / 2 + oF - pt / 2, sw, pt], [sL, -(w / 2 + oL) + pt / 2, cz, pt, sdp], [sR, w / 2 + oR - pt / 2, cz, pt, sdp]]) {
      if (!on) continue;
      const b = new THREE.Mesh(new THREE.BoxGeometry(sx, ph, sz), pm);
      b.position.set(x, t + ph / 2, z);
      group.add(b);
    }
    return shadowed(group);
  }
  if (style === 'flat') {
    const t = 0.25;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + ov * 2, t, d + ov * 2).translate(0, t / 2, 0), mat(material, w + ov * 2, d + ov * 2));
    group.add(slab);
    const ph = 0.5, pt = 0.18;
    const pm = mat(gableMat, w, ph);
    for (const [x, z, sx, sz] of [[0, -(d / 2 + ov) + pt / 2, w + ov * 2, pt], [0, d / 2 + ov - pt / 2, w + ov * 2, pt], [-(w / 2 + ov) + pt / 2, 0, pt, d + ov * 2], [w / 2 + ov - pt / 2, 0, pt, d + ov * 2]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(sx, ph, sz), pm);
      b.position.set(x, t + ph / 2, z);
      group.add(b);
    }
    return shadowed(group);
  }

  if (style === 'shed') {
    // água única: baixa na frente (+Z), alta atrás (−Z)
    const slope = h / d;
    const yFront = -ov * slope, yBack = h + ov * slope;
    group.add(triMesh(quad([-L, yFront, H], [L, yFront, H], [L, yBack, -H], [-L, yBack, -H]), roofM, sc));
    const gs = scaleOf(gableMat);
    const tris = [
      [[-w / 2, 0, d / 2], [-w / 2, 0, -d / 2], [-w / 2, h, -d / 2]],
      [[w / 2, 0, -d / 2], [w / 2, 0, d / 2], [w / 2, h, -d / 2]],
      ...quad([-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, h, -d / 2], [-w / 2, h, -d / 2]),
    ];
    group.add(triMesh(tris, gableM, gs));
    return shadowed(group);
  }

  // inclinação passa por (z = ±d/2, y = 0) e pela cumeeira (z = 0, y = h); estende até o beiral
  const drop = h * ov / (d / 2);
  const ye = -drop;
  if (style === 'hip') {
    const rl = Math.max(0, (w - d) / 2); // meia cumeeira
    const tris = [
      ...quad([-L, ye, H], [L, ye, H], [rl, h, 0], [-rl, h, 0]),
      ...quad([L, ye, -H], [-L, ye, -H], [-rl, h, 0], [rl, h, 0]),
      [[-L, ye, -H], [-L, ye, H], [-rl, h, 0]],
      [[L, ye, H], [L, ye, -H], [rl, h, 0]],
    ];
    group.add(triMesh(tris, roofM, sc));
  } else {
    // duas águas
    const tris = [
      ...quad([-L, ye, H], [L, ye, H], [L, h, 0], [-L, h, 0]),
      ...quad([L, ye, -H], [-L, ye, -H], [-L, h, 0], [L, h, 0]),
    ];
    group.add(triMesh(tris, roofM, sc));
    // oitões (triângulos das pontas) fecham o espaço acima das paredes
    const gtris = [
      [[-w / 2, 0, d / 2], [-w / 2, h, 0], [-w / 2, 0, -d / 2]],
      [[w / 2, 0, -d / 2], [w / 2, h, 0], [w / 2, 0, d / 2]],
    ];
    group.add(triMesh(gtris, gableM, scaleOf(gableMat)));
    // V7 (31): forro — face de baixo do telhado fechada (igreja): sem ele, por dentro se vê o vão entre as paredes e o telhado
    if (p.ceiling) {
      const cm = matUV(p.ceilingMaterial || 'planks', { side: THREE.DoubleSide });
      const dy = 0.12, gi = w / 2 - 0.12;
      const ceil = [
        ...quad([-L, ye - dy, H], [L, ye - dy, H], [L, h - dy, 0], [-L, h - dy, 0]),
        ...quad([L, ye - dy, -H], [-L, ye - dy, -H], [-L, h - dy, 0], [L, h - dy, 0]),
        [[-gi, 0, d / 2], [-gi, h - dy, 0], [-gi, 0, -d / 2]],
        [[gi, 0, -d / 2], [gi, h - dy, 0], [gi, 0, d / 2]],
      ];
      group.add(triMesh(ceil, cm, scaleOf(p.ceilingMaterial || 'planks')));
    }
    // cumeeira (viga)
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(L * 2, 0.12, 0.18), new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.8 }));
    ridge.position.y = h + 0.03;
    group.add(ridge);
  }
  if (swap) group.rotation.y = Math.PI / 2;
  const outer = new THREE.Group();
  outer.add(group);
  return shadowed(outer);
}

// ------------------------------------------------------------------ escada
function buildStairs(p) {
  const w = Math.max(0.4, p.w ?? 1.2), len = Math.max(0.5, p.length ?? 4.5), hgt = Math.max(0.2, p.height ?? 3);
  const steps = Math.max(2, Math.round(p.steps ?? Math.ceil(hgt / 0.2)));
  const run = len / steps, rise = hgt / steps;
  const material = p.material || 'wood';
  const parts = [];
  for (let i = 0; i < steps; i++) {
    const top = (i + 1) * rise;
    const g = new THREE.BoxGeometry(w, top, run);
    g.translate(0, top / 2, i * run + run / 2); // degrau i: de z = i·run a (i+1)·run, sobe para +Z
    parts.push(g.toNonIndexed());
  }
  const geo = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  const group = new THREE.Group();
  const m = new THREE.Mesh(geo, mat(material, w, Math.hypot(len, hgt)));
  group.add(m);
  if (p.rail !== false) {
    const railM = new THREE.MeshStandardMaterial({ color: material === 'metal' || material === 'concrete' ? 0x2b2d31 : 0x4a3220, roughness: 0.6, metalness: material === 'metal' || material === 'concrete' ? 0.7 : 0 });
    const railH = 0.9;
    for (const side of p.rail === 'one' ? [1] : [-1, 1]) {
      const x = side * (w / 2 - 0.04);
      const posts = Math.max(2, Math.round(len / 1.1) + 1);
      for (let i = 0; i < posts; i++) {
        const z = (i / (posts - 1)) * (len - run) + run / 2;
        const y0 = Math.min(hgt, Math.floor(z / run + 1) * rise);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, railH, 0.05), railM);
        post.position.set(x, y0 + railH / 2, z);
        group.add(post);
      }
      // corrimão inclinado
      const z0 = run / 2, z1 = len - run / 2;
      const y0 = rise + railH, y1 = hgt + railH;
      const l = Math.hypot(z1 - z0, y1 - y0);
      const hand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, l, 8), railM);
      hand.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2);
      hand.rotation.x = Math.atan2(z1 - z0, y1 - y0);
      group.add(hand);
    }
  }
  return shadowed(group);
}

// ------------------------------------------------------------------ coluna
function buildColumn(p) {
  const h = Math.max(0.3, p.height ?? 3), r = Math.max(0.05, p.radius ?? 0.25);
  const material = p.material || 'stone';
  const group = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, h - 0.4, 20), mat(material, r * 6.3, h));
  shaft.position.y = h / 2;
  const capM = mat(material, r * 3, 0.3);
  const base = new THREE.Mesh(new THREE.BoxGeometry(r * 2.8, 0.2, r * 2.8), capM);
  base.position.y = 0.1;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(r * 2.8, 0.2, r * 2.8), capM);
  cap.position.y = h - 0.1;
  group.add(shaft, base, cap);
  return shadowed(group);
}

// ------------------------------------------------------------------ cerca
function buildFence(p) {
  const L = Math.max(0.3, p.length ?? 3), h = Math.max(0.2, p.height ?? 1.1);
  const style = p.style || 'wood';
  const group = new THREE.Group();
  const nPosts = Math.max(2, Math.round(L / 1.8) + 1);
  const xs = Array.from({ length: nPosts }, (_, i) => -L / 2 + (i / (nPosts - 1)) * L);
  const merge = (geos, material) => {
    const g = mergeGeometries(geos.map(x => x.toNonIndexed()), false);
    geos.forEach(x => x.dispose());
    return new THREE.Mesh(g, material);
  };
  if (style === 'stone') {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(L, h, 0.4).translate(0, h / 2, 0), mat('stone', L, h));
    const cap = new THREE.Mesh(new THREE.BoxGeometry(L + 0.06, 0.08, 0.48).translate(0, h + 0.04, 0), mat('concrete', L, 0.5));
    group.add(wall, cap);
    return shadowed(group);
  }
  if (style === 'iron') {
    const m = new THREE.MeshStandardMaterial({ color: 0x1c1d20, metalness: 0.85, roughness: 0.45 });
    const geos = [];
    const nBars = Math.max(2, Math.round(L / 0.14));
    for (let i = 0; i <= nBars; i++) {
      const x = -L / 2 + (i / nBars) * L;
      geos.push(new THREE.CylinderGeometry(0.012, 0.012, h, 6).translate(x, h / 2, 0));
      geos.push(new THREE.ConeGeometry(0.03, 0.09, 6).translate(x, h + 0.045, 0));
    }
    for (const y of [0.1, h - 0.12]) geos.push(new THREE.BoxGeometry(L, 0.04, 0.04).translate(0, y, 0));
    for (const x of xs) geos.push(new THREE.BoxGeometry(0.07, h + 0.12, 0.07).translate(x, (h + 0.12) / 2, 0));
    group.add(merge(geos, m));
    return shadowed(group);
  }
  const wood = new THREE.MeshStandardMaterial({ color: style === 'picket' ? 0xe8e2d6 : 0x6b4a2b, roughness: 0.85 });
  const geos = [];
  for (const x of xs) geos.push(new THREE.BoxGeometry(0.12, h + 0.1, 0.12).translate(x, (h + 0.1) / 2, 0));
  for (const y of [h * 0.3, h * 0.78]) geos.push(new THREE.BoxGeometry(L, 0.08, 0.05).translate(0, y, 0.05));
  if (style === 'picket') {
    const n = Math.max(2, Math.round(L / 0.16));
    for (let i = 0; i <= n; i++) {
      const x = -L / 2 + (i / n) * L;
      geos.push(new THREE.BoxGeometry(0.08, h - 0.05, 0.025).translate(x, (h - 0.05) / 2, 0.09));
    }
  }
  group.add(merge(geos, wood));
  return shadowed(group);
}

// ------------------------------------------------------------------ registro
const CAT = 'Arquitetura';
registerPrimitive('floor', { label: 'Piso / laje', category: CAT, icon: '⬜', build: buildFloor, defaults: { w: 4, d: 4, thickness: 0.15, material: 'planks' }, collider: 'none', surface: 'wood' });
registerPrimitive('roof', { label: 'Telhado', category: CAT, icon: '🏠', build: buildRoof, defaults: { w: 6, d: 5, height: 2, style: 'gable', material: 'roof-tiles', overhang: 0.4 }, collider: 'none', surface: 'tile' });
registerPrimitive('stairs', { label: 'Escada', category: CAT, icon: '🪜', build: buildStairs, defaults: { w: 1.2, length: 4.5, height: 3, steps: 15, material: 'wood', rail: true }, collider: 'none', surface: 'wood' });
registerPrimitive('column', { label: 'Coluna', category: CAT, icon: '🏛️', build: buildColumn, defaults: { height: 3, radius: 0.25, material: 'stone' }, collider: 'box', surface: 'stone' });
registerPrimitive('fence', { label: 'Cerca', category: CAT, icon: '🚧', build: buildFence, defaults: { length: 3, height: 1.1, style: 'wood' }, collider: 'box', surface: 'wood' });

/** Som de passos (superfície) de um material de piso. */
export function surfaceFor(material) { return surfaceInfo(material)?.footstep || 'stone'; }

export { buildFloor, buildRoof, buildStairs, buildColumn, buildFence };
