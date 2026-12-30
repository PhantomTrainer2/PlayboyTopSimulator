// V9 (4.1, P5a passo 2): prova sem navegador das plantas do pacote básico (assetPack / assetPack2).
// Para cada peça da lista §2.4: separa os vértices de planta, quebra em pedaços ligados e reprova se >= 80% deles
// estiverem sobre esfera/elipsoide, cilindro/cone, cápsula ou caixa (tolerância 3%). Também confere malhas <= base,
// caixa ±10%, colisor/luz/sombra/vento iguais e o teto de triângulos.
// Uso: node tools/qa/tests/y9_f4_pecas_node.mjs          (código atual; compara com a base)
//      node tools/qa/tests/y9_f4_pecas_node.mjs --base   (roda as mesmas regras no código da base: tem que reprovar)
// As contas de "isto é uma primitiva?" vêm de y9_f4_pecas2_node.mjs (P5b), com a cápsula a mais.
import { registerHooks } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const BASE = process.env.BASE || '6f62a47';
const ARGS = process.argv.slice(2), OLD = ARGS.includes('--base'), DUMP = ARGS.includes('--dump');
const HERE = fileURLToPath(import.meta.url), ROOT = path.resolve(path.dirname(HERE), '../../..');
const FILES = ['engine/assetPack.js', 'engine/assetPack2.js', 'build/castleAssets.js'];

if (OLD) registerHooks({
  load(url, context, nextLoad) {
    const rel = FILES.find(f => url.endsWith('/public/js/' + f));
    if (!rel) return nextLoad(url, context);
    return { format: 'module', shortCircuit: true, source: execFileSync('git', ['show', `${BASE}:public/js/${rel}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }) };
  },
});

// canvas de mentira: texturas e letreiros só precisam existir
const ctx2d = new Proxy({}, { get: (t, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() { } }) : k === 'measureText' ? () => ({ width: 1 }) : () => { }, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx2d, width: 0, height: 0, style: {} }), createElementNS: () => ({ style: {} }) };

const root = new URL('../../../public/js/', import.meta.url), imp = p => import(new URL(p, root));
await imp('engine/assetPack.js');
await imp('build/castleAssets.js');
const { buildPrimitive, getPrimitive } = await imp('engine/primitives.js');
const THREE = await import(new URL('../../../node_modules/three/build/three.module.js', import.meta.url));

// ---------------------------------------------------------------- peças
const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const has = (list, c) => list.some(l => Math.abs(l[0] - c[0]) < 2e-3 && Math.abs(l[1] - c[1]) < 2e-3 && Math.abs(l[2] - c[2]) < 2e-3);
const POT = ['b5653a', '3a2a1c']; // vaso e terra da planta em vaso (malhas que continuam iguais)
const all = () => true;
const novo = (m, c, v) => v > 99.5; // planta marcada por addPlants
/** [nome, teto, que vértice é planta na base, que vértice é planta agora, id, params, teto só das plantas?] — (material da malha, cor do vértice, uv.y) */
const PIECES = [
  ['potted-plant', 900, m => m.color.getHexString() === '3f7a35', m => !POT.includes(m.color.getHexString())],
  ['flowers', 1500, all, all],
  ['mushroom', 1500, all, all],
  ['mushroom-glow', 1500, all, all],
  ['fern', 1500, all, all],
  ['cactus', 1500, all, all],
  ['reeds', 1500, all, all],
  ['cactus-pot', 900, (m, c) => has(['#3f7d3a', '#ff006e'].map(lin), c), (m, c, v) => v > 99.5],
  ['bonsai', 1500, (m, c) => has(['#5a3d26', '#2d6a4f', '#40916c'].map(lin), c), (m, c, v) => v > 99.5],
  // castleAssets (P5a): sebe (V9 F4-P5c: teto 1100/m; 1250 até 1,5 m), canteiros e as duas tendas com planta (nelas o teto vale para as plantas, não para a tenda)
  ...[1, 4, 20].map(length => ['hedge ' + length, (length <= 1.5 ? 1250 : 1100) * length, (m, c) => has(['#2f5a2a', '#3a6b30', '#355f2c'].map(lin), c), novo, 'hedge', { length }]),
  ...[0, 1, 2, 3].map(seed => ['flower-bed ' + seed, 1500, (m, c) => has(['#3f7a2a', '#e63946', '#f4a261', '#e9c46a', '#c77dff', '#ffffff', '#ff8fab', '#ffd166', '#ef476f', '#4cc9f0', '#f72585', '#ffd60a'].map(lin), c), novo, 'flower-bed', { seed }]),
  ['tent fruit', 1500, (m, c) => has(['#6fa04a', '#c8d040', '#a8c050'].map(lin), c), novo, 'market-tent', { goods: 'fruit', tiers: 1 }, true],
  ['tent apoth', 1500, (m, c) => has(['#4f8a3a', '#7a6aa8', '#8aa850'].map(lin), c), novo, 'market-tent', { goods: 'apoth', tiers: 1 }, true],
];

// ---------------------------------------------------------------- "isto é uma esfera, um cilindro, uma cápsula ou uma caixa?"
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
/** todos à mesma distância de um segmento (cilindro com duas meias esferas) */
function isCapsule(P, axes) {
  for (const ax of axes) {
    const t = P.map(p => dot(p, ax)), rad = P.map((p, i) => Math.hypot(...sub(p, ax.map(x => x * t[i]))));
    const R = Math.max(...rad), lo = Math.min(...t), hi = Math.max(...t), mid = (lo + hi) / 2, half = (hi - lo) / 2 - R;
    if (half <= 0 || R <= 0) continue;
    if (P.every((_, i) => Math.abs(Math.hypot(rad[i], Math.max(0, Math.abs(t[i] - mid) - half)) - R) <= 0.03 * R)) return true;
  }
  return false;
}
/** fração dos vértices de planta que estão em pedaços com cara de primitiva */
function primitiveShare(tri) {
  const ids = new Map(), pts = [], T = [];
  const id = p => { const k = p.map(x => Math.round(x * 1e4)).join(','); let i = ids.get(k); if (i === undefined) { i = pts.length; ids.set(k, i); pts.push(p); } return i; };
  for (const t of tri) T.push(t.map(v => id(v)));
  // pedaço = triângulos ligados por ARESTA (peças que só se tocam num ponto, como hastes saindo do mesmo nó, são separadas)
  const up = T.map((_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, byEdge = new Map();
  T.forEach((t, k) => { for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { if (a === b) continue; const e = a < b ? a + ':' + b : b + ':' + a; if (byEdge.has(e)) up[find(k)] = find(byEdge.get(e)); else byEdge.set(e, k); } });
  const comps = new Map();
  T.forEach((t, k) => { const r = find(k); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(k); });
  let bad = 0, total = 0;
  for (const list of comps.values()) {
    total += list.length * 3;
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
    if (isBox(P, F) || isEllipsoid(P) || isCylinder(P, axes) || isCapsule(P, axes)) bad += list.length * 3;
  }
  return total ? bad / total : 0;
}

// ---------------------------------------------------------------- medida
function measure() {
  const out = {};
  for (const [name, cap, wasPlant, isPlant, id = name, params = {}, capPlant = false] of PIECES) {
    const def = getPrimitive('pack:' + id), { object } = buildPrimitive('pack:' + id, params, { entity: { id: 't' } });
    object.updateMatrixWorld(true);
    const box = new THREE.Box3(), v = new THREE.Vector3(), tri = [], mats = [];
    let meshes = 0, tris = 0, nan = 0;
    object.traverse(o => {
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
      const P = g.attributes.position, C = g.attributes.color, U = g.attributes.uv;
      tris += P.count / 3;
      let face = [];
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); box.expandByPoint(v);
        if (!Number.isFinite(v.x + v.y + v.z)) nan++;
        if ((OLD ? wasPlant : isPlant)(o.material, C ? [C.getX(i), C.getY(i), C.getZ(i)] : [-1, -1, -1], U ? U.getY(i) : 0)) face.push([v.x, v.y, v.z]);
        if (i % 3 === 2) { if (face.length === 3) tri.push(face); face = []; }
      }
      const m = o.material;
      mats.push({ sway: m.userData.sway || '', map: !!m.map, glow: m.emissive && m.emissive.getHex() ? m.emissive.getHexString() + ':' + m.emissiveIntensity : '', shadow: o.castShadow });
    });
    const uniq = f => [...new Set(mats.map(f).filter(Boolean))].sort().join();
    out[name] = {
      cap, capPlant, meshes, tris, nan, plantTris: tri.length, share: Math.round(primitiveShare(tri) * 1000) / 1000,
      box: [box.min.toArray(), box.max.toArray()].map(a => a.map(x => Math.round(x * 1000) / 1000)),
      fixed: { collider: def.collider, light: JSON.stringify(def.light || null), sway: uniq(m => m.sway), textured: mats.some(m => m.map), glow: uniq(m => m.glow), shadow: mats.some(m => m.shadow) },
    };
  }
  return out;
}

if (DUMP) { process.stdout.write(JSON.stringify(measure())); }
else {
  const cur = measure();
  const base = OLD ? cur : JSON.parse(execFileSync(process.execPath, [HERE, '--dump', '--base'], { encoding: 'utf8', maxBuffer: 1 << 30 }));
  const fails = [];
  console.log('peça | malhas base>novo | triângulos base>novo | primitiva base>novo | caixa base (x,y,z) > novo');
  for (const [id, n] of Object.entries(cur)) {
    const b = base[id], size = bx => [0, 1, 2].map(j => bx[1][j] - bx[0][j]);
    console.log(`${id} | ${b.meshes}>${n.meshes} | ${b.tris}>${n.tris} | ${b.share}>${n.share} | ${size(b.box).map(x => x.toFixed(3))} > ${size(n.box).map(x => x.toFixed(3))}`);
    const bad = m => fails.push(`${id}: ${m}`);
    if (!n.plantTris) bad('nenhuma planta encontrada');
    else if (n.share >= 0.8) bad(`planta feita de primitivas (${Math.round(n.share * 100)}% dos vértices)`);
    if (n.nan) bad('NaN na geometria');
    if (OLD) continue;
    if (n.meshes > b.meshes) bad(`malhas ${b.meshes} > ${n.meshes}`);
    for (const k in n.fixed) if (n.fixed[k] !== b.fixed[k]) bad(`${k} mudou: ${b.fixed[k]} > ${n.fixed[k]}`);
    const sb = size(b.box);
    for (let e = 0; e < 2; e++) for (let j = 0; j < 3; j++) if (Math.abs(n.box[e][j] - b.box[e][j]) > 0.1 * sb[j] + 1e-3) bad(`caixa ${'xyz'[j]} ${e ? 'max' : 'min'} ${b.box[e][j]} > ${n.box[e][j]}`);
    const usados = n.capPlant ? n.plantTris : n.tris;
    if (usados > n.cap) bad(`${usados} triângulos${n.capPlant ? ' de planta' : ''} (teto ${n.cap})`);
  }
  if (fails.length) { console.log(`\nREPROVADO (${fails.length})\n` + fails.join('\n')); process.exit(1); }
  console.log('\nPASSOU');
}
