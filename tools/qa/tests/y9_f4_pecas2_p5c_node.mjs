// V9 (F4-P5c): prova sem navegador do retoque da sebe (castleAssets 'hedge') e do fern/reeds da vila (villageProps 'vv-prop').
// Sebe: triângulos por metro (teto 1100; 1250 até 1,5 m), caixa ±10%, cobertura do miolo por folhas (raios que só acertam faces da frente),
// folha solta (distância ao miolo), vento da folha = vento do miolo no mesmo ponto, normais, topo ondulado.
// Fern/reeds: triângulos, caixa ±10%, vértices marcados para o vento, peças presas ao chão, sem NaN.
// Uso: node tools/qa/tests/y9_f4_pecas2_p5c_node.mjs          (código atual; compara com a base)
//      node tools/qa/tests/y9_f4_pecas2_p5c_node.mjs --base   (mesmas regras no código da base: tem que reprovar)
import { registerHooks } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const BASE = process.env.BASE || '096a55f';
const ARGS = process.argv.slice(2), OLD = ARGS.includes('--base'), DUMP = ARGS.includes('--dump');
const HERE = fileURLToPath(import.meta.url), ROOT = path.resolve(path.dirname(HERE), '../../..');
const FILES = ['build/castleAssets.js', 'build/villageProps.js'];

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
await imp('build/castleAssets.js'); await imp('build/villageProps.js');
const { buildPrimitive, getPrimitive } = await imp('engine/primitives.js');
const THREE = await import('three');

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a); return l > 1e-12 ? a.map(x => x / l) : [0, 0, 0]; };
const r3 = x => Math.round(x * 1000) / 1000;

/** triângulos da peça: [{ p: [3 pontos], n: [3 normais], u: [3 uv] }], caixa e nº de malhas */
function read(id, params) {
  const { object } = buildPrimitive(id, params, { entity: { id: 't' } });
  object.updateMatrixWorld(true);
  const tris = [], box = new THREE.Box3(), v = new THREE.Vector3();
  let meshes = 0, bad = 0;
  object.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count; i += 3) {
      const t = { p: [], n: [], u: [] };
      for (let j = 0; j < 3; j++) {
        v.fromBufferAttribute(P, i + j).applyMatrix4(o.matrixWorld); box.expandByPoint(v);
        const p = [v.x, v.y, v.z], n = [N.getX(i + j), N.getY(i + j), N.getZ(i + j)], u = U ? [U.getX(i + j), U.getY(i + j)] : [0, 0];
        if (![...p, ...n, ...u].every(Number.isFinite) || Math.abs(Math.hypot(...n) - 1) > 0.02) bad++;
        t.p.push(p); t.n.push(n); t.u.push(u);
      }
      tris.push(t);
    }
  });
  return { tris, meshes, bad, box: [box.min.toArray().map(r3), box.max.toArray().map(r3)] };
}
/** pedaços ligados por aresta */
function components(tris) {
  const up = tris.map((_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, byEdge = new Map();
  tris.forEach((t, k) => {
    const id = t.p.map(p => p.map(x => Math.round(x * 1e4)).join(','));
    for (const [a, b] of [[id[0], id[1]], [id[1], id[2]], [id[2], id[0]]]) { if (a === b) continue; const e = a < b ? a + '|' + b : b + '|' + a; if (byEdge.has(e)) up[find(k)] = find(byEdge.get(e)); else byEdge.set(e, k); }
  });
  const m = new Map();
  tris.forEach((t, k) => { const r = find(k); if (!m.has(r)) m.set(r, []); m.get(r).push(t); });
  return [...m.values()];
}
const areaOf = t => Math.hypot(...cross(sub(t.p[1], t.p[0]), sub(t.p[2], t.p[0]))) / 2;
const faceN = t => unit(cross(sub(t.p[1], t.p[0]), sub(t.p[2], t.p[0])));
/** ponto do triângulo mais perto de p (Ericson): { d, w: pesos baricêntricos } */
function closest(p, t) {
  const [a, b, c] = t.p, ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const out = w => ({ d: Math.hypot(...sub(p, [0, 1, 2].map(j => a[j] * w[0] + b[j] * w[1] + c[j] * w[2]))), w });
  const d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return out([1, 0, 0]);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return out([0, 1, 0]);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return out([1 - v, v, 0]); }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return out([0, 0, 1]);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return out([1 - w, 0, w]); }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return out([0, 1 - w, w]); }
  const k = 1 / (va + vb + vc), v = vb * k, w = vc * k; return out([1 - v - w, v, w]);
}
/** raio contra face da frente (Möller-Trumbore com descarte das de trás) */
function hit(o, d, t) {
  const e1 = sub(t.p[1], t.p[0]), e2 = sub(t.p[2], t.p[0]), h = cross(d, e2), det = dot(e1, h);
  if (det < 1e-12) return Infinity;
  const s = sub(o, t.p[0]), u = dot(s, h) / det; if (u < 0 || u > 1) return Infinity;
  const q = cross(s, e1), v = dot(d, q) / det; if (v < 0 || u + v > 1) return Infinity;
  const k = dot(e2, q) / det; return k > 1e-6 ? k : Infinity;
}
const CELL = 0.4;
function buckets(tris) {
  const m = new Map();
  for (const t of tris) {
    const xs = t.p.map(p => p[0]);
    for (let c = Math.floor(Math.min(...xs) / CELL); c <= Math.floor(Math.max(...xs) / CELL); c++) { if (!m.has(c)) m.set(c, []); m.get(c).push(t); }
  }
  return (x0, x1) => { const s = new Set(); for (let c = Math.floor(x0 / CELL); c <= Math.floor(x1 / CELL); c++) for (const t of m.get(c) || []) s.add(t); return s; };
}

function hedge(L, deep) {
  const r = read('pack:hedge', { length: L }), def = getPrimitive('pack:hedge');
  const out = { L, tris: r.tris.length, perM: Math.round(r.tris.length / L), meshes: r.meshes, bad: r.bad, box: r.box, collider: def.collider, surface: def.surface, defaults: JSON.stringify(def.defaults) };
  if (!deep) return out;
  const comps = components(r.tris).map(list => ({ list, area: list.reduce((s, t) => s + areaOf(t), 0) })).sort((a, b) => b.area - a.area);
  const core = comps[0].list, leaves = comps.slice(1).map(c => c.list);
  const coreSet = new Set(core), nearCore = buckets(core), nearAll = buckets(r.tris);
  const onCore = (p, reach = 0.25) => { let best = { d: Infinity }; for (const t of nearCore(p[0] - reach, p[0] + reach)) { const c = closest(p, t); if (c.d < best.d) best = { ...c, t }; } return best; };

  // folha solta, sobra para fora, vento e lado da face
  let floatMax = 0, floating = 0, outMax = 0, swayMax = 0, inward = 0, faces = 0;
  for (const list of leaves) {
    let dmin = Infinity, root = null;
    for (const t of list) for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3 - i; j++) {
      const w = [i / 3, j / 3, 1 - (i + j) / 3], p = [0, 1, 2].map(k => t.p[0][k] * w[0] + t.p[1][k] * w[1] + t.p[2][k] * w[2]);
      const c = onCore(p);
      if (c.d < dmin) { dmin = c.d; root = { c, u: t.u[0][0] * w[0] + t.u[1][0] * w[1] + t.u[2][0] * w[2] }; }
    }
    floatMax = Math.max(floatMax, dmin); if (dmin > 0.02) floating++;
    if (root) { const cu = root.c.t.u[0][0] * root.c.w[0] + root.c.t.u[1][0] * root.c.w[1] + root.c.t.u[2][0] * root.c.w[2]; swayMax = Math.max(swayMax, Math.abs(cu - root.u)); }
    for (const t of list) {
      faces++;
      for (const p of t.p) outMax = Math.max(outMax, onCore(p).d);
      const mid = [0, 1, 2].map(k => (t.p[0][k] + t.p[1][k] + t.p[2][k]) / 3), c = onCore(mid);
      if (c.t && dot(faceN(t), faceN(c.t)) < -0.1) inward++;
    }
  }

  // cobertura: raios de fora para pontos do miolo (na normal e a ~45°); o primeiro acerto de frente é folha ou miolo?
  const cov = {};
  const count = (k, ok) => { const c = cov[k] || (cov[k] = [0, 0]); c[0] += ok ? 1 : 0; c[1]++; };
  let seed = 1; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const total = core.reduce((s, t) => s + areaOf(t), 0), density = Math.min(700, 5000 / total);
  for (const t of core) {
    const n = faceN(t); if (n[1] < -0.5) continue;
    const region = Math.abs(n[0]) > 0.7 ? 'pontas' : n[1] > 0.6 ? 'topo' : n[1] > 0.25 ? 'quinas' : Math.abs(n[0]) > 0.25 ? 'quina vertical' : 'faces';
    const k = areaOf(t) * density, num = Math.floor(k) + (R() < k % 1 ? 1 : 0);
    for (let i = 0; i < num; i++) {
      let a = R(), b = R(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const p = [0, 1, 2].map(j => t.p[0][j] + (t.p[1][j] - t.p[0][j]) * a + (t.p[2][j] - t.p[0][j]) * b);
      if (p[1] < 0.03) continue;
      const tg = unit(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      for (const [kind, d] of [['normal', n], ['45', unit(add(n, tg, i % 2 ? 1 : -1))], ['45', unit(add(n, [0, 1, 0]))]]) {
        const o = add(p, d, 0.5); if (o[1] < 0) continue;
        const dir = d.map(x => -x);
        let best = Infinity, leaf = false;
        for (const q of nearAll(Math.min(o[0], p[0]) - 0.05, Math.max(o[0], p[0]) + 0.05)) { const h = hit(o, dir, q); if (h < best && h < 0.52) { best = h; leaf = !coreSet.has(q); } }
        if (best === Infinity) continue;
        count(region, leaf); count('total', leaf); count(kind === 'normal' ? 'na normal' : 'a 45°', leaf);
      }
    }
  }
  // contorno do topo: ponto mais alto a cada 10 cm (sem as pontas)
  const top = new Map();
  for (const t of r.tris) for (const p of t.p) { if (Math.abs(p[0]) > L / 2 - 0.12) continue; const c = Math.floor(p[0] / 0.1); top.set(c, Math.max(top.get(c) || 0, p[1])); }
  const h = [...top.values()];
  const rootArea = leaves.reduce((s, l) => s + l.reduce((q, t) => q + areaOf(t), 0), 0);
  return {
    ...out, leaves: leaves.length, coreTris: core.length, leafCm2: Math.round(rootArea / leaves.length * 1e4), coreArea: r3(total), leafArea: r3(rootArea),
    floatMax: r3(floatMax), floating, outMax: r3(outMax), swayMax: r3(swayMax), inward, faces,
    cover: Object.fromEntries(Object.entries(cov).map(([k, [a, b]]) => [k, r3(a / b)])),
    topMin: r3(Math.min(...h)), topMax: r3(Math.max(...h)),
  };
}

function prop(kind, v) {
  const r = read('pack:vv-prop', { k: kind, v });
  const comps = components(r.tris);
  // presas: a partir do que toca o chão, alcança quem encosta (≤ 2 cm) em algum vértice/triângulo já alcançado
  const touches = (a, b) => a.some(t => t.p.some(p => b.some(q => closest(p, q).d <= 0.02))) || b.some(t => t.p.some(p => a.some(q => closest(p, q).d <= 0.02)));
  const bb = comps.map(l => { const b = new THREE.Box3(); for (const t of l) for (const p of t.p) b.expandByPoint(new THREE.Vector3(...p)); return b.expandByScalar(0.021); });
  const seen = comps.map((l, i) => bb[i].min.y + 0.021 <= 0.06), queue = comps.map((_, i) => i).filter(i => seen[i]);
  while (queue.length) { const i = queue.pop(); comps.forEach((l, j) => { if (!seen[j] && bb[i].intersectsBox(bb[j]) && touches(comps[i], l)) { seen[j] = true; queue.push(j); } }); }
  return {
    tris: r.tris.length, meshes: r.meshes, bad: r.bad, box: r.box, loose: seen.filter(x => !x).length,
    still: r.tris.reduce((s, t) => s + t.u.filter(u => u[1] <= 100.001).length, 0),
  };
}

// SO=1,1.5 mede só esses comprimentos (ajuste rápido); TODOS=1 mede a cobertura nos 39
const LENGTHS = process.env.SO ? process.env.SO.split(',').map(Number) : Array.from({ length: 39 }, (_, i) => 1 + i * 0.5);
function measure() {
  const out = { hedge: {}, prop: {} };
  for (const L of LENGTHS) out.hedge[L] = hedge(L, [1, 1.5, 4, 14.5, 15.5, 20].includes(L) || !!process.env.TODOS || !!process.env.SO);
  for (const kind of ['fern', 'reeds']) for (let v = 0; v < 4; v++) out.prop[`${kind} v${v}`] = prop(kind, v);
  return out;
}

if (DUMP) process.stdout.write(JSON.stringify(measure()));
else {
  const cur = measure();
  const base = OLD ? cur : JSON.parse(execFileSync(process.execPath, [HERE, '--dump', '--base'], { encoding: 'utf8', maxBuffer: 1 << 28 }));
  const fails = [];
  const size = bx => [0, 1, 2].map(j => bx[1][j] - bx[0][j]);
  const boxCheck = (bad, b, n) => {
    const sb = size(b), sn = size(n);
    for (let j = 0; j < 3; j++) if (Math.abs(sn[j] - sb[j]) > 0.1 * sb[j] + 1e-3) bad(`dimensão ${'xyz'[j]} ${sb[j].toFixed(3)} > ${sn[j].toFixed(3)}`);
    for (let e = 0; e < 2; e++) for (let j = 0; j < 3; j++) if (Math.abs(n[e][j] - b[e][j]) > 0.1 * sb[j] + 1e-3) bad(`caixa ${'xyz'[j]} ${e ? 'max' : 'min'} ${b[e][j]} > ${n[e][j]}`);
  };
  let worstPerM = 0;
  for (const L of LENGTHS) {
    const n = cur.hedge[L], b = base.hedge[L], bad = m => fails.push(`sebe ${L} m: ${m}`);
    worstPerM = Math.max(worstPerM, n.perM);
    const cap = (L <= 1.5 ? 1250 : 1100) * L;
    if (n.tris > cap) bad(`${n.tris} triângulos (teto ${cap})`);
    if (n.meshes > b.meshes) bad(`malhas ${b.meshes} > ${n.meshes}`);
    if (n.bad) bad(`${n.bad} vértices com NaN ou normal não unitária`);
    for (const k of ['collider', 'surface', 'defaults']) if (n[k] !== b[k]) bad(`${k} mudou`);
    boxCheck(bad, b.box, n.box);
    if (n.box[0][1] < -0.005) bad(`abaixo do chão: ${n.box[0][1]}`);
    if (!n.cover) continue;
    console.log(`sebe ${L} m: ${n.tris} tri (${n.perM}/m; base ${b.perM}/m) | ${n.leaves} folhas de ${n.leafCm2} cm² | miolo ${n.coreTris} tri | área folhas/miolo ${(n.leafArea / n.coreArea).toFixed(2)}`);
    console.log(`  cobertura ${JSON.stringify(n.cover)}`);
    console.log(`  folha solta: máx ${n.floatMax} m, ${n.floating} acima de 2 cm | sobra máx ${n.outMax} m | dif. de vento folha-miolo ${n.swayMax} | faces para dentro ${n.inward}/${n.faces} | topo ${n.topMin}..${n.topMax} m`);
    console.log(`  caixa base ${size(b.box).map(x => x.toFixed(3))} > ${size(n.box).map(x => x.toFixed(3))}`);
    for (const k of ['total', 'na normal', 'faces', 'topo', 'quinas', 'quina vertical', 'pontas']) if (n.cover[k] !== undefined && n.cover[k] < 0.9) bad(`cobertura ${k} ${(n.cover[k] * 100).toFixed(1)}% < 90%`);
    if (n.floating) bad(`${n.floating} folhas soltas (máx ${n.floatMax} m)`);
    if (n.outMax > 0.12) bad(`folha a ${n.outMax} m do miolo`);
    if (n.swayMax > 0.15) bad(`folha se move diferente do miolo (${n.swayMax})`);
    if (n.inward > n.faces * 0.01) bad(`${n.inward} faces de folha viradas para dentro`);
    if (n.topMax - n.topMin < 0.03) bad(`topo reto (${(n.topMax - n.topMin).toFixed(3)} m)`);
  }
  console.log(`sebe: pior caso nos ${LENGTHS.length} comprimentos = ${worstPerM} tri/m`);
  for (const [name, n] of Object.entries(cur.prop)) {
    const b = base.prop[name], bad = m => fails.push(`${name}: ${m}`);
    console.log(`${name} | tri ${b.tris}>${n.tris} | soltas ${n.loose} | sem vento ${n.still} | caixa ${size(b.box).map(x => x.toFixed(3))} > ${size(n.box).map(x => x.toFixed(3))} | y min ${n.box[0][1]}`);
    if (n.meshes > b.meshes) bad(`malhas ${b.meshes} > ${n.meshes}`);
    if (n.bad) bad(`${n.bad} vértices com NaN ou normal não unitária`);
    if (n.still) bad(`${n.still} vértices sem marca de vento`);
    if (n.loose) bad(`${n.loose} pedaços soltos`);
    if (n.box[0][1] < -0.03) bad(`abaixo do chão: ${n.box[0][1]}`);
    if (name.startsWith('fern') && n.tris > b.tris) bad(`triângulos ${b.tris} > ${n.tris}`);
    if (name.startsWith('reeds') && n.tris > 800) bad(`${n.tris} triângulos (teto 800)`);
    boxCheck(bad, b.box, n.box);
  }
  if (fails.length) { console.log(`\nREPROVADO (${fails.length})\n` + fails.join('\n')); process.exit(1); }
  console.log('\nPASSOU');
}
