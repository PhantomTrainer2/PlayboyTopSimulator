// V9 (4.3, P4): prova sem navegador do espantalho, do corvo e do mato: teto de triângulos, 1 desenho, sem NaN, sementes diferentes,
// ombros presos e barra solta, decoração fundida parada e sem atributo a mais. Reprova no último commit (os módulos não existem lá).
// Uso: node tools/qa/tests/y9_f4_espantalho_node.mjs
import assert from 'node:assert/strict';
// canvas de mentira: o atlas só precisa existir
const ctx2d = new Proxy({}, { get: (t, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() { } }) : k === 'measureText' ? () => ({ width: 1 }) : () => { }, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx2d, width: 0, height: 0, style: {} }), createElementNS: () => ({ style: {} }) };

const root = new URL('../../../public/js/', import.meta.url), imp = p => import(new URL(p, root));
const S = await imp('build/scarecrow.js'), C = await imp('build/crow.js'), { mergeStatic } = await imp('engine/optimize.js');
await imp('build/horrorProps3.js');
const { buildPrimitive } = await imp('engine/primitives.js');
const THREE = await import('three');

const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
const finite = g => Object.values(g.attributes).every(a => a.array.every(Number.isFinite));
const num = {};

for (const kind of S.SCARECROW_KINDS) {
  let max = 0;
  for (let v = 0; v < S.SCARECROW_VARIANTS; v++) for (const crows of [null, 0, 1, 2, 3]) {
    const g = S.scarecrowGeometry(kind, v, crows);
    assert(finite(g), `${kind} ${v}: NaN`);
    assert(tris(g) <= 2200, `${kind} ${v} corvos ${crows}: ${tris(g)} triângulos`);
    max = Math.max(max, tris(g));
    // ombros presos, barra solta
    const P = g.attributes.position, W = g.attributes.aSway;
    let shoulder = 0, hem = 0;
    const back = g.userData.lean.clone().invert(), p = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      if (W.getZ(i) < 1.5) continue;
      p.fromBufferAttribute(P, i).applyMatrix4(back);
      const x = p.x, y = p.y, w = W.getX(i);
      if (y > 1.50 && Math.abs(x) < 0.22) shoulder = Math.max(shoulder, w);
      if (y < 0.75) hem = Math.max(hem, w);
    }
    assert(shoulder <= 0.12, `${kind} ${v}: ombro balança (${shoulder.toFixed(2)})`);
    assert(hem >= 0.6, `${kind} ${v}: barra presa (${hem.toFixed(2)})`);
  }
  num[kind] = max;
}
// 1 desenho, sem luz, sem tick
for (const kind of S.SCARECROW_KINDS) {
  const r = S.buildScarecrow({ kind, seed: 5 }, {});
  let meshes = 0, lights = 0;
  r.object.traverse(o => { if (o.isMesh) { meshes++; assert.equal(o.material.customProgramCacheKey(), 'vtt-scare-1'); } if (o.isLight) lights++; });
  assert.equal(meshes, 1); assert.equal(lights, 0); assert.equal(r.tick, null);
}
console.log('ok espantalho: 1 malha, 0 luzes, máx. de triângulos', JSON.stringify(num));
// seis sementes diferentes; sem seed, vale o id da entidade
const sig = g => { const a = g.attributes.position.array; let h = a.length; for (let i = 0; i < a.length; i += 7) h = (h * 31 + Math.round(a[i] * 1000)) | 0; return h; };
assert.equal(new Set([0, 1, 2, 3, 4, 5].map(s => sig(S.scarecrowGeometry('terror', s)))).size, 6);
const byId = id => S.buildScarecrow({}, { entity: { id } }).object.children[0].geometry;
assert.equal(byId('abc'), byId('abc'));
assert(new Set(['a1', 'b2', 'c3', 'd4', 'e5', 'f6'].map(byId)).size >= 3, 'ids diferentes dão o mesmo espantalho');
console.log('ok sementes');
// crows 0..3 respeitado; kind desconhecido vira terror
assert(tris(S.scarecrowGeometry('terror', 0, 3)) > tris(S.scarecrowGeometry('terror', 0, 0)) + 600);
assert.equal(S.scarecrowGeometry('xyz', 1), S.scarecrowGeometry('terror', 1));
// corvo
for (const pose of ['perched', 'fly']) {
  const g = C.crowGeometry({ pose }); assert(finite(g) && tris(g) <= 330, `corvo ${pose} ${tris(g)}`);
  const part = g.attributes.aPart.array; assert(part.includes(11) && part.includes(12), 'sem cabeça/cauda animadas');
  num['crow_' + pose] = tris(g);
}
for (const live of [false, true]) {
  const o = buildPrimitive('pack:h3-crow', { v: 1 }, live ? { entity: { id: 'x' } } : {}).object;
  const m = o.children[0];
  assert.equal(Object.keys(m.geometry.attributes).includes('aCrow'), live);
  assert.equal(m.material.customProgramCacheKey() === 'vtt-scare-1', live);
}
console.log('ok corvo: solto anima, na decoração fica parado com o material de sempre', JSON.stringify(num));
// fundido por outro código: os atributos somem e nada se mexe (aPart = aSway.z = 0)
const two = new THREE.Group();
for (const x of [0, 1]) { const o = buildPrimitive('pack:h3-crow', { v: 0 }, { entity: { id: 'y' } }).object; o.position.x = x; two.add(o); }
mergeStatic(two);
assert.deepEqual(Object.keys(two.children[0].geometry.attributes).sort(), ['color', 'normal', 'position', 'uv']);
// mato
for (const k of ['tuft', 'weed', 'sapling', 'shrub']) for (let v = 0; v < 4; v++) {
  const o = buildPrimitive('pack:h3-tuft', { k, v }, {}).object, m = o.children[0];
  assert(finite(m.geometry) && tris(m.geometry) <= 700, `${k} ${v}: ${tris(m.geometry)}`);
  assert.equal(m.castShadow, false);
  num[k] = tris(m.geometry);
}
console.log('ok mato', JSON.stringify(num));
console.log('PASSOU');
