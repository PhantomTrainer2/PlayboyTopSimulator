// Geometria pura dos dados (sem dependências) — usada pela física (cannon-es) e pelo render (three).
// Faces são encontradas automaticamente a partir dos vértices (casco convexo) e ordenadas
// no sentido anti-horário vistas de fora.

const PHI = (1 + Math.sqrt(5)) / 2;

/** Lados com simulação física. d100 = d10 de dezenas + d10 de unidades. */
export const PHYSICAL_SIDES = [4, 6, 8, 10, 12, 20, 100];

/** Tipos geométricos/visuais de dado. d10t = d10 das dezenas (00..90); d10u = d10 das unidades do d100 (0..9).
 *  V6 (14): o d10 sozinho mostra 1..10 (o lado 10 escrito "10", não "0"); só o d10 do d100 usa 0..9. */
export const DIE_KINDS = ['d4', 'd6', 'd8', 'd10', 'd10t', 'd10u', 'd12', 'd20'];
/** Geometria usada por um tipo (d10t/d10u são o mesmo sólido do d10). */
export const geoKindOf = kind => (kind === 'd10t' || kind === 'd10u' ? 'd10' : kind);

/** Converte número de lados nos tipos físicos necessários (ou null se não suportado). */
export function kindsForSides(sides) {
  switch (sides) {
    case 4: return ['d4'];
    case 6: return ['d6'];
    case 8: return ['d8'];
    case 10: return ['d10'];
    case 12: return ['d12'];
    case 20: return ['d20'];
    case 100: return ['d10t', 'd10u'];
    default: return null;
  }
}

// ---------- vetores ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.sqrt(dot(a, a));
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---------- vértices brutos ----------
const RAW = {
  d4: () => [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]],
  d6: () => {
    const v = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push([x, y, z]);
    return v;
  },
  d8: () => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
  d10: () => {
    // Trapezoedro pentagonal: altura dos ápices calculada para que as pipas sejam planas.
    const h = 0.105;
    const H = h * (2 / (1 - Math.cos(Math.PI / 5)) - 1);
    const v = [];
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5;
      v.push([Math.cos(a), Math.sin(a), i % 2 ? h : -h]);
    }
    v.push([0, 0, H], [0, 0, -H]);
    return v;
  },
  d12: () => {
    const v = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push([x, y, z]);
    const a = 1 / PHI, b = PHI;
    for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
      v.push([0, s1 * a, s2 * b]);
      v.push([s1 * a, s2 * b, 0]);
      v.push([s1 * b, 0, s2 * a]);
    }
    return v;
  },
  d20: () => {
    const v = [];
    for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
      v.push([0, s1, s2 * PHI]);
      v.push([s1, s2 * PHI, 0]);
      v.push([s2 * PHI, 0, s1]);
    }
    return v;
  },
};

// Raio circunscrito alvo (dados com tamanho visual parecido ~1 unidade).
const TARGET_RADIUS = { d4: 1.3, d6: 0.95, d8: 1.0, d10: 1.0, d12: 1.0, d20: 1.07 };

/** Encontra as faces planas de um poliedro convexo a partir dos vértices. */
export function findConvexFaces(verts, eps = 1e-5) {
  const n = verts.length;
  const faces = [];
  const seen = new Set();
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let nrm = cross(sub(verts[j], verts[i]), sub(verts[k], verts[i]));
    const L = len(nrm);
    if (L < 1e-9) continue;
    nrm = mul(nrm, 1 / L);
    const d = dot(nrm, verts[i]);
    let pos = 0, neg = 0;
    const on = [];
    for (let m = 0; m < n; m++) {
      const s = dot(nrm, verts[m]) - d;
      if (s > eps) pos++;
      else if (s < -eps) neg++;
      else on.push(m);
    }
    if (pos && neg) continue;
    if (pos) nrm = mul(nrm, -1); // os outros vértices estão do lado positivo → normal aponta para dentro
    const key = on.slice().sort((a, b) => a - b).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    // ordena anti-horário visto de fora
    let c = [0, 0, 0];
    for (const m of on) c = add(c, verts[m]);
    c = mul(c, 1 / on.length);
    const u = norm(sub(verts[on[0]], c));
    const w = cross(nrm, u);
    const ordered = on
      .map(m => { const p = sub(verts[m], c); return { m, a: Math.atan2(dot(p, w), dot(p, u)) }; })
      .sort((x, y) => x.a - y.a)
      .map(o => o.m);
    faces.push({ verts: ordered, normal: nrm });
  }
  return faces;
}

/** Centroide de área de um polígono 3D convexo (fan a partir do vértice 0). */
function areaCentroid(pts) {
  let total = 0;
  let acc = [0, 0, 0];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = len(cross(sub(pts[i], pts[0]), sub(pts[i + 1], pts[0]))) / 2;
    const c = mul(add(add(pts[0], pts[i]), pts[i + 1]), 1 / 3);
    acc = add(acc, mul(c, a));
    total += a;
  }
  return total > 0 ? mul(acc, 1 / total) : pts[0];
}

/** Rótulo exibido para um valor em um tipo de dado. */
export function labelFor(kind, value) {
  if (kind === 'd10u') return String(value % 10);
  if (kind === 'd10t') return String((value % 10) * 10).padStart(2, '0');
  return String(value);
}

const shapeCache = new Map();

/**
 * Retorna a forma de um dado:
 * { kind, sides, vertices, faces, normals, values, labels, cornerLabels, upHints, centers, readDown, radius, inradius }
 */
export function getDieShape(kind) {
  if (shapeCache.has(kind)) return shapeCache.get(kind);
  const geoKind = geoKindOf(kind);
  const raw = RAW[geoKind];
  if (!raw) throw new Error(`Tipo de dado desconhecido: ${kind}`);

  // escala para o raio alvo
  let verts = raw();
  const r0 = Math.max(...verts.map(len));
  const s = TARGET_RADIUS[geoKind] / r0;
  verts = verts.map(v => mul(v, s));

  const found = findConvexFaces(verts);
  const faces = found.map(f => f.verts);
  const normals = found.map(f => f.normal);
  const nF = faces.length;

  // valores: faces opostas somam n+1 quando existe face oposta
  const values = new Array(nF).fill(0);
  let readDown = false;
  let cornerLabels = null;
  if (geoKind === 'd4') {
    // d4: lido pela face de baixo; valor do vértice = valor da face oposta a ele.
    readDown = true;
    const vertexValues = verts.map((_, i) => i + 1);
    for (let f = 0; f < nF; f++) {
      const opposite = verts.findIndex((_, i) => !faces[f].includes(i));
      values[f] = vertexValues[opposite];
    }
    cornerLabels = faces.map(face => face.map(vi => String(vertexValues[vi])));
  } else {
    let k = 1;
    for (let f = 0; f < nF; f++) {
      if (values[f]) continue;
      values[f] = k;
      let opp = -1, best = 0;
      for (let g = 0; g < nF; g++) {
        if (g === f || values[g]) continue;
        const d = dot(normals[f], normals[g]);
        if (d < best) { best = d; opp = g; }
      }
      if (opp >= 0 && best < -0.999) values[opp] = nF + 1 - k;
      k++;
    }
  }

  // direção "para cima" do texto em cada face e centro (centroide de área)
  const centers = [];
  const upHints = [];
  for (let f = 0; f < nF; f++) {
    const pts = faces[f].map(i => verts[i]);
    const c = areaCentroid(pts);
    centers.push(c);
    let target;
    if (geoKind === 'd10') {
      // pipa: aponta para o ápice (vértice com maior |z|)
      target = pts.reduce((a, b) => (Math.abs(b[2]) > Math.abs(a[2]) ? b : a));
    } else if (pts.length === 4) {
      target = mul(add(pts[0], pts[1]), 0.5); // quadrado: aponta para o meio de uma aresta
    } else {
      target = pts[0];
    }
    let up = sub(target, c);
    up = norm(sub(up, mul(normals[f], dot(up, normals[f])))); // projeta no plano da face
    upHints.push(up);
  }

  const sides = geoKind === 'd4' ? 4 : nF;
  const shape = {
    kind,
    geoKind,
    sides,
    vertices: verts,
    faces,
    normals,
    values,
    labels: readDown ? values.map(String) : values.map(v => labelFor(kind, v)),
    cornerLabels,
    upHints,
    centers,
    readDown,
    radius: TARGET_RADIUS[geoKind],
    inradius: Math.min(...faces.map((face, f) => dot(normals[f], verts[face[0]]))),
  };
  shapeCache.set(kind, shape);
  return shape;
}

/** Índice da face lida dado um quaternion [x,y,z,w] (topo, ou base no d4). Retorna { face, dot }. */
export function readFace(shape, q) {
  const [qx, qy, qz, qw] = q;
  let best = -1, bestDot = -Infinity;
  for (let f = 0; f < shape.normals.length; f++) {
    const [nx, ny, nz] = shape.normals[f];
    // componente Y da normal rotacionada (q * n * q^-1)
    const ix = qw * nx + qy * nz - qz * ny;
    const iy = qw * ny + qz * nx - qx * nz;
    const iz = qw * nz + qx * ny - qy * nx;
    const iw = -qx * nx - qy * ny - qz * nz;
    const wy = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    const d = shape.readDown ? -wy : wy;
    if (d > bestDot) { bestDot = d; best = f; }
  }
  return { face: best, dot: bestDot };
}
