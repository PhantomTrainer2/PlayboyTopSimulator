// V9 (4.1, P5b): prova sem navegador das plantas da vila, do cyber, dos lugares e da feira.
// Para cada peça da lista §2.4: separa os vértices de planta (no código novo pela marca uv.y >= 100; no antigo pelas
// cores que as plantas tinham), quebra em pedaços ligados e reprova se >= 80% deles estiverem sobre esfera/elipsoide,
// cilindro/cone ou caixa (tolerância 3%). Também confere malhas <= base, caixa (colisor 'box') ±10%, segmentos iguais,
// teto de triângulos e que nada além das plantas mudou (todo vértice não vegetal da base continua lá).
// Uso: node tools/qa/tests/y9_f4_pecas2_node.mjs          (código atual; compara com a base)
//      node tools/qa/tests/y9_f4_pecas2_node.mjs --base   (roda as mesmas regras no código da base: tem que reprovar)
import { registerHooks } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const BASE = process.env.BASE || '6f62a47';
const ARGS = process.argv.slice(2), OLD = ARGS.includes('--base'), DUMP = ARGS.includes('--dump');
const HERE = fileURLToPath(import.meta.url), ROOT = path.resolve(path.dirname(HERE), '../../..');
const FILES = ['build/villageProps.js', 'build/villageAssets.js', 'build/cyberBlockAssets.js', 'build/stallGoods3d.js', 'places/assetsUB.js'];

if (OLD) registerHooks({
  load(url, context, nextLoad) {
    const rel = FILES.find(f => url.endsWith('/public/js/' + f));
    if (!rel) return nextLoad(url, context);
    return { format: 'module', shortCircuit: true, source: execFileSync('git', ['show', `${BASE}:public/js/${rel}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }) };
  },
});

// canvas de mentira: atlas e letreiros só precisam existir
const ctx2d = new Proxy({}, { get: (t, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() { } }) : k === 'measureText' ? () => ({ width: 1 }) : () => { }, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx2d, width: 0, height: 0, style: {} }), createElementNS: () => ({ style: {} }) };

const root = new URL('../../../public/js/', import.meta.url), imp = p => import(new URL(p, root));
await imp('build/villageProps.js'); await imp('build/villageAssets.js'); await imp('build/cyberBlockAssets.js');
const { UB_DEFS } = await imp('places/assetsUB.js');
const G = await imp('build/stallGoods3d.js');
const { colored } = await imp('build/kit3d.js');
const { buildPrimitive, getPrimitive } = await imp('engine/primitives.js');
const THREE = await import('three');

// ---------------------------------------------------------------- peças
const prim = (id, p) => () => ({ object: buildPrimitive(id, p, { entity: { id: 't' } }).object, def: getPrimitive(id) });
const ub = (id, p) => () => ({ object: UB_DEFS[id].build({ ...UB_DEFS[id].defaults, ...p }, {}), def: null });
const goods = (kind, frame, F, seed) => () => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(colored(`t:${kind}:${frame}`, (add, k) => G.drawGoods(k, add, kind, F, seed))));
  return { object: g, def: null };
};
const WALL = { pts: [[0, 0], [6, 0], [9, 3]], ys: [0, 0.5, 0.5], hh: 0.9 };
const MOSS = ['#5f7a3a', '#6d8a45', '#4d6a30'];
// [nome, construtor, cores das plantas na base, teto de triângulos { total } ou { plant }, cores que também são de outra coisa]
const PIECES = [];
for (let v = 0; v < 4; v++) PIECES.push([`horta v${v}`, prim('pack:vv-prop', { k: 'veg', v }), ['#6fa04a', '#5c8c3c', '#e08a30', '#4f7a38', '#7aa84a', '#d8782a'], { total: 1500 }]);
PIECES.push(['mureta (musgo)', prim('pack:vv-stonewall', WALL), MOSS.slice(0, 2), { plant: 900 }]);
for (let v = 0; v < 3; v++) for (const m of [0, 1]) PIECES.push([`floreira B2 v${v} m${m}`, prim('pack:vv-shell', { t: 'B2', w: 10, d: 8, m, v }), ['#4f7a38', '#e8d84a', '#d84a6a', '#f2f0e8', '#a05ad8', '#f09040'], { plant: 4 * 900 }]);
for (let v = 0; v < 3; v++) PIECES.push([`telhado palha v${v} (musgo)`, prim('pack:vv-roofkit', { t: 'A', w: 6.4, d: 8.4, h: 2.9, ov: 0.5, v, chim: [1.5, -3, 1.3, 0.9] }), MOSS, { plant: (6 + v) * 2 * 80 }]);
PIECES.push(['cy-hydro', prim('pack:cy-hydro', {}), ['#3c9a4a'], { total: 1500 }]);
for (const w of [1.4, 1.5, 1.6]) PIECES.push([`jardineira ${w}`, ub('planter-box', { w }), ['#3f8a3f', '#2f6e35', '#4a9a48', '#ff5d8f', '#ffd23f'], { total: 1500 }]);
PIECES.push(['palmeira', ub('palm-planter', {}), ['#7a5a3a', '#2f8a3a', '#3d9d45', '#5a4028'], { total: 1500 }]);
PIECES.push(['vasos da escada', ub('lib-stairs', {}), ['#3f7f3f'], { total: 1500 }]);
// feira: a laranja das cenouras também é a das laranjas do caixote (fruta fica). Os maços antigos escureciam a cor
// (mixc com preto em 0, 10 e 20%) e os montes de erva sorteavam até 18% para o preto ou o branco (lista `jit`).
const dk = (h, t) => '#' + new THREE.Color(h).lerp(new THREE.Color('#000000'), t).getHexString();
const bunch = list => list.flatMap(h => [h, dk(h, 0.1), dk(h, 0.2)]);
const HERB = ['#4f8a3a', '#7a6aa8', '#8aa850'], HEAL = ['#7aa850', '#c8a8d8', '#d8c850'];
const FEIRA = {
  fruit: [['#6a9a4a', '#9ac070', '#b8d890', '#4f8a3a', '#e8772a'], { plant: 1500 }, ['#e8772a'], []],
  flowers: [['#4a7a34', ...bunch(['#e0457b', '#f4f4f2', '#f2c230', '#b44fd0', '#e8703a'])], { plant: 14 * 600 }, ['#f4f4f2', '#f2c230', '#e0457b', '#b44fd0', '#e8703a'], []],
  herbs: [bunch(HERB), { plant: 14 * 260 }, HERB, HERB],
  healer: [bunch(HEAL), { plant: 9 * 260 }, HEAL, ['#7aa850', '#9ac07a']],
};
for (const [kind, [cols, cap, shared, jit]] of Object.entries(FEIRA)) for (const [fname, F] of [['barraca', G.STALL_FRAME], ['tenda', G.TENT_FRAME]]) PIECES.push([`feira ${kind} ${fname}`, goods(kind, fname, F, 3), cols, cap, shared, jit]);

// ---------------------------------------------------------------- leitura das malhas
const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const has = (list, c) => list.some(l => Math.abs(l[0] - c[0]) < 2e-3 && Math.abs(l[1] - c[1]) < 2e-3 && Math.abs(l[2] - c[2]) < 2e-3);
/** c está entre alguma cor da lista e o preto/branco (até 18%)? */
function jittered(list, c) {
  return list.some(l => [0, 1].some(to => { const d = l.map(x => to - x), t = c.reduce((s, x, i) => s + (x - l[i]) * d[i], 0) / (d.reduce((s, x) => s + x * x, 0) || 1); return t >= 0.002 && t <= 0.19 && c.every((x, i) => Math.abs(l[i] + d[i] * t - x) < 6e-3); }));
}
function read(object) {
  object.updateMatrixWorld(true);
  const verts = [], box = new THREE.Box3(), v = new THREE.Vector3();
  let meshes = 0, tris = 0;
  object.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const P = g.attributes.position, C = g.attributes.color, U = g.attributes.uv;
    tris += P.count / 3;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); box.expandByPoint(v);
      for (let j = 0; j < 3; j++) if (!Number.isFinite(v.getComponent(j))) throw new Error('NaN na geometria');
      verts.push({ p: [v.x, v.y, v.z], c: C ? [C.getX(i), C.getY(i), C.getZ(i)] : null, tag: !!U && U.getY(i) > 99.5 });
    }
  });
  return { meshes, tris, box: [box.min.toArray(), box.max.toArray()], verts };
}

// ---------------------------------------------------------------- "isto é uma esfera, um cilindro ou uma caixa?"
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a); return l > 1e-12 ? a.map(x => x / l) : [0, 0, 0]; };
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
const lstsq = (rows, rhs) => { const n = rows[0].length; return solve(Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => rows.reduce((s, r) => s + r[i] * r[j], 0))), Array.from({ length: n }, (_, i) => rows.reduce((s, r, k) => s + r[i] * rhs[k], 0))); };
function eig(S) { // Jacobi 3x3: eixos principais
  const A = S.map(r => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 50; it++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(A[p][q]) < 1e-14) continue;
    const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
  }
  return [0, 1, 2].map(j => [V[0][j], V[1][j], V[2][j]]);
}
function isBox(pts, T) {
  const dirs = [];
  for (const [a, b, c] of T) {
    const n = unit(cross(sub(pts[b], pts[a]), sub(pts[c], pts[a])));
    if (!(n[0] || n[1] || n[2]) || dirs.some(d => Math.abs(dot(d, n)) > 0.999)) continue;
    dirs.push(n);
    if (dirs.length > 3) return false;
  }
  if (dirs.length !== 3 || [[0, 1], [0, 2], [1, 2]].some(([i, j]) => Math.abs(dot(dirs[i], dirs[j])) > 0.03)) return false;
  return dirs.every(d => { const t = pts.map(p => dot(p, d)), lo = Math.min(...t), hi = Math.max(...t); return t.every(x => Math.min(x - lo, hi - x) <= 0.03 * (hi - lo)); });
}
function isEllipsoid(P) {
  if (P.length < 10) return false;
  const q = lstsq(P.map(([x, y, z]) => [x * x, y * y, z * z, 2 * x * y, 2 * x * z, 2 * y * z, 2 * x, 2 * y, 2 * z]), P.map(() => 1));
  if (!q) return false;
  const [a, b, c, d, e, f, g, h, i] = q, A = [[a, d, e], [d, b, f], [e, f, c]], ctr = solve(A, [-g, -h, -i]);
  if (!ctr || a <= 0 || a * b - d * d <= 0 || a * (b * c - f * f) - d * (d * c - f * e) + e * (d * f - b * e) <= 0) return false;
  const k = 1 + dot(ctr, A.map(r => dot(r, ctr)));
  return P.every(p => { const u = sub(p, ctr); return Math.abs(Math.sqrt(Math.max(0, dot(u, A.map(r => dot(r, u))) / k)) - 1) <= 0.03; });
}
function isCylinder(P, axes) {
  for (const ax of axes) {
    const t = P.map(p => dot(p, ax)), rad = P.map((p, i) => Math.hypot(...sub(p, ax.map(x => x * t[i]))));
    // ponto no eixo: centro de tampa (tem anel na mesma altura) fica fora; ponta de cone (sozinha na altura) entra
    const R = Math.max(...rad), H = Math.max(...t) - Math.min(...t), use = P.map((_, i) => i).filter(i => rad[i] > 0.05 * R || !P.some((_, j) => rad[j] > 0.5 * R && Math.abs(t[j] - t[i]) < 0.02 * H));
    if (use.length < 4) continue;
    const q = lstsq(use.map(i => [1, t[i]]), use.map(i => rad[i]));
    if (q && use.every(i => Math.abs(q[0] + q[1] * t[i] - rad[i]) <= 0.03 * R)) return true;
  }
  return false;
}
/** fração dos vértices de planta que estão em pedaços com cara de primitiva */
function primitiveShare(tri) {
  const ids = new Map(), pts = [], T = [];
  const id = p => { const k = p.map(x => Math.round(x * 1e4)).join(','); let i = ids.get(k); if (i === undefined) { i = pts.length; ids.set(k, i); pts.push(p); } return i; };
  for (const t of tri) T.push(t.map(v => id(v.p)));
  // pedaço = triângulos ligados por ARESTA (peças que só se tocam num ponto, como hastes saindo do mesmo nó, são separadas)
  const up = T.map((_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, byEdge = new Map();
  T.forEach((t, k) => { for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { if (a === b) continue; const e = a < b ? a + ':' + b : b + ':' + a; if (byEdge.has(e)) up[find(k)] = find(byEdge.get(e)); else byEdge.set(e, k); } });
  const comps = new Map();
  T.forEach((t, k) => { const r = find(k); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(k); });
  let bad = 0, all = 0;
  for (const list of comps.values()) {
    all += list.length * 3;
    // sem faces repetidas (frente e verso) nem degeneradas: só superfície fechada pode ser uma primitiva sólida
    const faces = new Map();
    for (const k of list) { const t = T[k]; if (new Set(t).size === 3) faces.set([...t].sort((x, y) => x - y).join(), t); }
    const edges = new Map();
    for (const t of faces.values()) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const k = a < b ? a + ':' + b : b + ':' + a; edges.set(k, (edges.get(k) || 0) + 1); }
    if (!faces.size || [...edges.values()].some(n => n !== 2)) continue;
    const used = [...new Set([...faces.values()].flat())], map = new Map(used.map((u, i) => [u, i]));
    const mean = [0, 1, 2].map(j => used.reduce((s, u) => s + pts[u][j], 0) / used.length), P = used.map(u => sub(pts[u], mean));
    const F = [...faces.values()].map(t => t.map(u => map.get(u)));
    const axes = eig([0, 1, 2].map(i => [0, 1, 2].map(j => P.reduce((s, p) => s + p[i] * p[j], 0))));
    if (isBox(P, F) || isEllipsoid(P) || isCylinder(P, axes)) bad += list.length * 3;
  }
  return all ? bad / all : 0;
}

// ---------------------------------------------------------------- medida
const key = v => v.p.map(x => Math.round(x * 1e4)).join() + '|' + (v.c ? v.c.map(x => Math.round(x * 500)).join() : '');
function measure() {
  const out = {};
  for (const [name, make, cols, cap, shared = [], jit = []] of PIECES) {
    const { object, def } = make();
    const r = read(object), head = cols.map(lin), sh = shared.map(lin), jt = jit.map(lin);
    const old = v => !!v.c && (has(head, v.c) || jittered(jt, v.c));
    const isPlant = OLD ? old : v => v.tag;
    const tri = [];
    for (let i = 0; i < r.verts.length; i += 3) if (isPlant(r.verts[i])) tri.push([r.verts[i], r.verts[i + 1], r.verts[i + 2]]);
    const rest = r.verts.filter(v => !isPlant(v));
    const segs = def?.segments ? def.segments({ id: 't', params: WALL }, object).map(s => [s.a, s.b, s.bottom, s.top]) : [];
    const leftover = OLD ? 0 : r.verts.filter(v => !v.tag && v.c && has(head, v.c) && !has(sh, v.c)).length;
    out[name] = {
      meshes: r.meshes, tris: r.tris, plantTris: tri.length, box: r.box.map(a => a.map(x => Math.round(x * 1000) / 1000)), segs: JSON.stringify(segs),
      share: Math.round(primitiveShare(tri) * 1000) / 1000, leftover, cap,
      // para comparar: vértices que não são planta (na base, pelas cores; no novo, todos, porque só precisam conter os da base)
      keys: (OLD ? rest.filter(v => !old(v)) : r.verts).map(key),
    };
  }
  return out;
}

if (DUMP) { process.stdout.write(JSON.stringify(measure())); }
else {
  const cur = measure();
  const base = OLD ? cur : JSON.parse(execFileSync(process.execPath, [HERE, '--dump', '--base'], { encoding: 'utf8', maxBuffer: 1 << 30 }));
  const fails = [];
  console.log('peça | malhas base>novo | triângulos base>novo (planta) | primitiva | caixa base (x,y,z) > novo');
  for (const [name, n] of Object.entries(cur)) {
    const b = base[name], size = bx => [0, 1, 2].map(j => bx[1][j] - bx[0][j]);
    console.log(`${name} | ${b.meshes}>${n.meshes} | ${b.tris}>${n.tris} (${b.plantTris}>${n.plantTris}) | ${b.share}>${n.share} | ${size(b.box).map(x => x.toFixed(3))} > ${size(n.box).map(x => x.toFixed(3))}`);
    const bad = m => fails.push(`${name}: ${m}`);
    if (!n.plantTris) bad('nenhuma planta marcada');
    else if (n.share >= 0.8) bad(`planta feita de primitivas (${Math.round(n.share * 100)}% dos vértices)`);
    if (OLD) continue;
    if (n.meshes > b.meshes) bad(`malhas ${b.meshes} > ${n.meshes}`);
    if (n.segs !== b.segs) bad('segmentos de colisão mudaram');
    const sb = size(b.box);
    for (let e = 0; e < 2; e++) for (let j = 0; j < 3; j++) if (Math.abs(n.box[e][j] - b.box[e][j]) > 0.1 * sb[j] + 1e-3) bad(`caixa ${'xyz'[j]} ${e ? 'max' : 'min'} ${b.box[e][j]} > ${n.box[e][j]}`);
    const sn = size(n.box);
    for (let j = 0; j < 3; j++) if (Math.abs(sn[j] - sb[j]) > 0.1 * sb[j] + 1e-3) bad(`dimensão ${'xyz'[j]} ${sb[j].toFixed(3)} > ${sn[j].toFixed(3)}`);
    if (n.cap.total && n.tris > n.cap.total) bad(`${n.tris} triângulos (teto ${n.cap.total})`);
    if (n.cap.plant && n.plantTris > n.cap.plant) bad(`${n.plantTris} triângulos de planta (teto ${n.cap.plant})`);
    if (n.leftover) bad(`${n.leftover} vértices com cor de planta antiga fora da marca`);
    const have = new Map(); for (const k of n.keys) have.set(k, (have.get(k) || 0) + 1);
    let lost = 0;
    for (const k of b.keys) { const c = have.get(k) || 0; if (c) have.set(k, c - 1); else lost++; }
    if (lost) bad(`${lost} vértices que não eram planta sumiram ou mudaram`);
  }
  if (fails.length) { console.log(`\nREPROVADO (${fails.length})\n` + fails.join('\n')); process.exit(1); }
  console.log('\nPASSOU');
}
