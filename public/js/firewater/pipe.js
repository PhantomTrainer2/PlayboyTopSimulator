// V9 (3.2d) — cano quebrado de hidrante ('pack:hydrant-pipe'): o que sobra na calçada quando o hidrante é levado ou
// arrancado. Terra encharcada, laje de concreto rachada e levantada, flange aparafusada, toco de cano com a boca
// rasgada (parede com espessura, lábio de metal novo, água escura lá dentro), lascas da carcaça e entulho.
// Só o cliente importa este arquivo (o servidor usa model.js e não carrega o three).
// Tinta e metal são os MESMOS materiais do 'pack:fire-hydrant' e o resto é MeshStandardMaterial liso: o programa de
// shader já existe. Tudo com semente fixa (igual em todos os clientes), em 4 malhas (uma por material).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive, getPrimitive } from '../engine/primitives.js';

const TAU = Math.PI * 2;
let cache = null; // { paint, metal, concrete, dark } → geometrias prontas
let mats = null;

function seeded(seed) { let s = seed; return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * (s - 1) / 2147483646; }; }

/** Lista de triângulos (anti-horário visto de fora) → geometria sem índice, faces facetadas. */
function geomOf(tris) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  g.computeVertexNormals();
  return g;
}
const quad = (out, a, b, c, d) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
const polar = (r, a, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
/** Primitiva do three → só posição e normal facetada (para fundir com as peças feitas à mão). */
function plain(src, m4) {
  const g = src.index ? src.toNonIndexed() : src;
  g.applyMatrix4(m4);
  const out = geomOf(Array.from(g.attributes.position.array));
  g.dispose(); if (g !== src) src.dispose();
  return out;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));

/**
 * Parede curva com espessura entre os ângulos das colunas `cols` = [{ a, ro, ri, fo, y0, y1 }] (raio de fora/de dentro,
 * quanto o topo abre para fora, base e topo). → { outer, inner, lip, bottom, ends } (listas de triângulos).
 */
function wall(cols, closed) {
  const t = { outer: [], inner: [], lip: [], bottom: [], ends: [] };
  const n = closed ? cols.length : cols.length - 1;
  for (let i = 0; i < n; i++) {
    const c = cols[i], d = cols[(i + 1) % cols.length];
    const ob0 = polar(c.ro, c.a, c.y0), ob1 = polar(d.ro, d.a, d.y0), ot0 = polar(c.ro + c.fo, c.a, c.y1), ot1 = polar(d.ro + d.fo, d.a, d.y1);
    const ib0 = polar(c.ri, c.a, c.y0), ib1 = polar(d.ri, d.a, d.y0), it0 = polar(c.ri + c.fo, c.a, c.y1), it1 = polar(d.ri + d.fo, d.a, d.y1);
    quad(t.outer, ob0, ob1, ot1, ot0);
    quad(t.inner, ib1, ib0, it0, it1);
    quad(t.lip, ot0, ot1, it1, it0);
    quad(t.bottom, ib0, ib1, ob1, ob0);
    if (!closed && i === 0) quad(t.ends, ib0, ob0, ot0, it0);
    if (!closed && i === n - 1) quad(t.ends, ob1, ib1, it1, ot1);
  }
  return t;
}

function makeGeometries() {
  const R = seeded(7331);
  const parts = { paint: [], metal: [], concrete: [], dark: [] };
  const add = (k, tris) => { if (tris.length) parts[k].push(geomOf(tris)); };

  // ---------------- terra encharcada no buraco (contorno irregular)
  {
    const tris = [], N = 22, rim = [];
    for (let i = 0; i < N; i++) rim.push(polar(R(0.27, 0.36), i / N * TAU, 0.006));
    for (let i = 0; i < N; i++) tris.push(0, 0.012, 0, ...rim[i], ...rim[(i + 1) % N]);
    add('dark', tris);
  }

  // ---------------- laje rachada: 6 pedaços de anel, com frestas; a água levantou a beirada de dentro
  {
    const cuts = [0, 0.95, 1.9, 3.15, 4.05, 5.15, TAU];
    for (let k = 0; k < 6; k++) {
      const a0 = cuts[k] + R(0.03, 0.09), a1 = cuts[k + 1] - R(0.03, 0.09), lift = R(0.008, 0.06), M = 4;
      const inner = [], outer = [];
      for (let i = 0; i <= M; i++) {
        const a = a0 + (a1 - a0) * i / M;
        inner.push({ a, r: R(0.235, 0.3), y: 0.032 + lift * R(0.75, 1.15) });
        outer.push({ a, r: R(0.43, 0.54), y: 0.028 + R(-0.006, 0.006) });
      }
      const T = p => polar(p.r, p.a, p.y), B = p => polar(p.r, p.a, -0.004);
      const tris = [];
      for (let i = 0; i < M; i++) {
        quad(tris, T(outer[i]), T(outer[i + 1]), T(inner[i + 1]), T(inner[i]));
        quad(tris, B(outer[i]), B(outer[i + 1]), T(outer[i + 1]), T(outer[i]));
        quad(tris, B(inner[i + 1]), B(inner[i]), T(inner[i]), T(inner[i + 1]));
      }
      quad(tris, B(inner[0]), B(outer[0]), T(outer[0]), T(inner[0]));
      quad(tris, B(outer[M]), B(inner[M]), T(inner[M]), T(outer[M]));
      add('concrete', tris);
    }
  }

  // ---------------- flange (anel grosso, chanfrado) com 6 parafusos — um deles cisalhado
  {
    const prof = [[0.1, 0.022], [0.19, 0.022], [0.197, 0.032], [0.197, 0.06], [0.187, 0.07], [0.1, 0.07]];
    parts.paint.push(plain(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28), at(0, 0, 0)));
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU + 0.27, x = Math.sin(a) * 0.157, z = Math.cos(a) * 0.157;
      parts.metal.push(plain(new THREE.CylinderGeometry(0.029, 0.029, 0.007, 14), at(x, 0.0735, z)));
      if (k === 4) parts.metal.push(plain(new THREE.CylinderGeometry(0.011, 0.014, 0.03, 7), at(x, 0.087, z, 0.45, 0, 0.3)));
      else {
        parts.metal.push(plain(new THREE.CylinderGeometry(0.021, 0.021, 0.022, 6), at(x, 0.088, z, 0, R(0, 1), 0)));
        parts.metal.push(plain(new THREE.CylinderGeometry(0.009, 0.009, 0.014, 8), at(x, 0.105, z)));
      }
    }
  }

  // ---------------- toco do cano com a boca rasgada
  {
    const N = 36, cols = [];
    // borda irregular em torno de 0,16 (HYD.stub): ondulada, com duas abas de metal dobradas para fora e um rasgo em V
    const torn = { 2: [0.192, 0.012], 3: [0.228, 0.042], 4: [0.214, 0.036], 5: [0.168, 0.006], 12: [0.122, 0], 13: [0.096, -0.004], 14: [0.134, 0],
      22: [0.19, 0.02], 23: [0.21, 0.05], 24: [0.204, 0.048], 25: [0.172, 0.014] };
    for (let i = 0; i < N; i++) {
      const a = i / N * TAU, [y1, fo] = torn[i] ?? [0.154 + 0.014 * Math.sin(3 * a + 1.3) + R(-0.011, 0.011), R(-0.004, 0.005)];
      cols.push({ a, ro: 0.112, ri: 0.084, fo, y0: 0.06, y1 });
    }
    const w = wall(cols, true);
    add('paint', w.outer);
    add('metal', w.lip);
    add('dark', w.inner);
    // reforço (bolsa) na base do cano
    parts.paint.push(plain(new THREE.CylinderGeometry(0.124, 0.13, 0.028, 28, 1), at(0, 0.082, 0)));
    // água escura dentro do cano (tampa o furo da bolsa)
    const tris = [];
    for (let i = 0; i < 20; i++) tris.push(0, 0.099, 0, ...polar(0.087, i / 20 * TAU, 0.099), ...polar(0.087, (i + 1) / 20 * TAU, 0.099));
    add('dark', tris);
  }

  // ---------------- lascas da carcaça vermelha caídas na laje (chapa curva, borda serrilhada)
  for (const [x, z, ry, rz, span, h] of [[0.3, 0.16, 0.7, 0.25, 1.3, 0.13], [-0.25, 0.27, 3.9, -0.2, 0.95, 0.1], [-0.13, -0.36, 2.3, 0.1, 0.8, 0.075]]) {
    const N = 6, cols = [];
    for (let i = 0; i <= N; i++) cols.push({ a: -span / 2 + span * i / N, ro: 0.125, ri: 0.103, fo: 0, y0: R(-0.012, 0.02) - h / 2, y1: h / 2 + R(-0.04, 0.012) });
    const w = wall(cols, false);
    const lay = (tris) => {
      const g = geomOf(tris);
      g.translate(0, 0, -0.114);                    // centro da chapa na origem
      g.rotateX(-Math.PI / 2 + 0.12);               // deitada, com o lado pintado para cima
      g.rotateZ(rz); g.rotateY(ry); g.translate(x, 0.075, z);
      return g;
    };
    parts.paint.push(lay(w.outer), lay(w.inner));
    parts.metal.push(lay(w.lip), lay(w.bottom), lay(w.ends));
  }
  // um parafuso arrancado no chão
  parts.metal.push(plain(new THREE.CylinderGeometry(0.021, 0.021, 0.022, 6), at(0.19, 0.066, -0.31, 1.45, 0.6, 0)));
  parts.metal.push(plain(new THREE.CylinderGeometry(0.009, 0.009, 0.05, 8), at(0.212, 0.062, -0.34, 1.57, -0.62, 0)));

  // ---------------- entulho (pedras tortas)
  for (let k = 0; k < 16; k++) {
    const a = R(0, TAU), r = R(0.22, 0.62), s = R(0.014, 0.045);
    const g = new THREE.DodecahedronGeometry(1, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { // deforma por posição (os vértices repetidos continuam juntos)
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), j = 1 + 0.6 * Math.sin(x * 7.1 + y * 3.3 + z * 5.7 + k);
      p.setXYZ(i, x * j, y * j, z * j);
    }
    parts.concrete.push(plain(g, at(Math.sin(a) * r, s * 0.45 + (r < 0.5 ? 0.03 : 0), Math.cos(a) * r, R(0, 3), R(0, 3), R(0, 3), s * R(0.9, 1.7), s * R(0.35, 0.7), s * R(0.7, 1.1))));
  }

  const out = {};
  for (const k in parts) {
    out[k] = mergeGeometries(parts[k], false);
    out[k].userData.shared = true;
    for (const g of parts[k]) g.dispose();
  }
  return out;
}

/** Tinta vermelha e metal = os mesmos objetos de material do hidrante do pacote. */
function makeMaterials() {
  const hyd = getPrimitive('pack:fire-hydrant')?.build({});
  const obj = hyd?.isObject3D ? hyd : hyd?.object;
  let paint = null, metal = null;
  obj?.traverse(o => { if (o.isMesh) { paint ||= o.material; metal = o.material; } });
  const std = (color, roughness, metalness) => { const m = new THREE.MeshStandardMaterial({ color, roughness, metalness }); m.userData.shared = true; return m; };
  return { paint: paint || std('#c8261d', 0.45, 0.3), metal: metal && metal !== paint ? metal : std('#8d939b', 0.35, 0.85), concrete: std('#8d8a83', 0.92, 0), dark: std('#1a140e', 0.3, 0) };
}

/** O cano pronto (grupo de 4 malhas, geometrias e materiais compartilhados). */
export function buildPipe() {
  cache ||= makeGeometries();
  mats ||= makeMaterials();
  const g = new THREE.Group();
  g.name = 'hydrantPipe';
  for (const k of ['paint', 'metal', 'concrete', 'dark']) {
    const m = new THREE.Mesh(cache[k], mats[k]);
    m.name = 'pipe-' + k;
    m.castShadow = k !== 'dark'; m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

registerPrimitive('pack:hydrant-pipe', {
  label: 'Cano quebrado (hidrante)', category: 'Moderno', icon: '🚰', collider: 'none', surface: 'metal', hidden: true,
  build: buildPipe,
});
