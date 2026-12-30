// V9 (F5-P8, 5.10): masmorra e caverna sem navegador — pedra úmida, fim dos vazios, passagem livre, luzes e desenhos.
// Uso: node tools/qa/tests/y9_f5_masmorra_node.mjs            (código atual, comparando com a base)
//      node tools/qa/tests/y9_f5_masmorra_node.mjs --base     (mesmas regras no código da base: tem que reprovar)
// Env: BASE (commit da base), SEEDS (quantas sementes), PART=tex|dungeon|modular|cave (lista separada por vírgula).
import { registerHooks } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const BASE = process.env.BASE || 'e96ed6d';
const ARGS = process.argv.slice(2), OLD = ARGS.includes('--base'), DUMP = ARGS.includes('--dump');
const HERE = fileURLToPath(import.meta.url), ROOT = path.resolve(path.dirname(HERE), '../../..');
const FILES = ['engine/generators.js', 'engine/proceduralTextures.js', 'build/dungeonShell.js', 'build/dungeonModular.js', 'build/dungeonAssets.js', 'build/dungeonProps.js'];
const NSEEDS = Number(process.env.SEEDS || 10), PARTS = (process.env.PART || 'tex,dungeon,modular,cave').split(',');
const SIZES = ['small', 'medium', 'large'];

if (OLD || DUMP && process.env.FROM_BASE) registerHooks({
  load(url, context, nextLoad) {
    const rel = FILES.find(f => url.endsWith('/public/js/' + f));
    if (!rel) return nextLoad(url, context);
    return { format: 'module', shortCircuit: true, source: execFileSync('git', ['show', `${BASE}:public/js/${rel}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }) };
  },
});

// canvas de mentira com buffers de verdade (as texturas procedurais leem e escrevem pixels)
const ctxStub = () => new Proxy({}, {
  get: (t, k) => k in t ? t[k] : k === 'getImageData' || k === 'createImageData' ? (...a) => { const [w, h] = a.length > 2 ? [a[2], a[3]] : a; return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; }
    : /Gradient$/.test(String(k)) ? () => ({ addColorStop() { } }) : k === 'createPattern' ? () => ({}) : k === 'measureText' ? () => ({ width: 1 }) : () => { },
  set: (t, k, v) => (t[k] = v, true),
});
globalThis.document = { createElement: () => { const c = ctxStub(); const cv = { getContext: () => c, width: 0, height: 0, style: {} }; c.canvas = cv; return cv; }, createElementNS: () => ({ style: {} }) };

const imp = p => import(new URL('../../../public/js/' + p, import.meta.url));
const THREE = await import(new URL('../../../node_modules/three/build/three.module.js', import.meta.url));
const G = await imp('engine/generators.js');
await imp('engine/assetPack.js'); await imp('engine/assetPack2.js'); await imp('engine/architecture.js');
await imp('build/dungeonShell.js'); await imp('build/dungeonModular.js'); // a caverna enfeitada entra por dungeonShell (caveDress)
const P = await imp('engine/primitives.js');
const PT = await imp('engine/proceduralTextures.js');

const gen = (type, size, seed) => G.generateMap(type, { size, seed, material: 'stone', furnish: true, lights: true, traps: true });
/** assinatura sem ids (sorteados) e sem a troca de material (stone/cobblestone → stone-wet) */
const sig = e => JSON.stringify(e, (k, v) => {
  if (k === 'id' || k === 'groupId' || k === 'companionOf' || k === 'doorIds' || k === 'targetId' || k === 'mat' || k === 'created' || k === 'updated') return undefined;
  if (k === 'material' && (v === 'stone' || v === 'cobblestone' || v === 'stone-wet')) return 'pedra';
  if (k === 'params' && v && !Object.keys(v).filter(x => x !== 'mat').length) return {};
  return v;
});
const sortedSigs = ents => ents.map(sig).sort();

if (DUMP) { // usado pelo processo de comparação: assinaturas da base
  const out = {};
  for (const [type, size, seed] of JSON.parse(process.env.CASES)) { const m = gen(type, size, seed); out[`${type}|${size}|${seed}`] = sortedSigs(m.entities); }
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}
const baseSigs = cases => {
  const r = spawnSync(process.execPath, [HERE, '--dump'], { env: { ...process.env, FROM_BASE: '1', CASES: JSON.stringify(cases) }, encoding: 'utf8', maxBuffer: 1 << 29 });
  if (r.status) throw new Error('base: ' + r.stderr);
  return JSON.parse(r.stdout);
};

let fails = 0;
const check = (ok, msg) => { if (!ok) { fails++; console.log('  REPROVA:', msg); } return ok; };

// ---------------------------------------------------------------- geometria das entidades
const boxCache = new Map();
/** caixa local (como PropView._segments): união das caixas das malhas */
function localBox(prim, params) {
  const key = prim + JSON.stringify(params || {});
  if (boxCache.has(key)) return boxCache.get(key);
  let box = null;
  try {
    const res = P.buildPrimitive(prim, params || {});
    if (res?.object) { const root = new THREE.Group(); root.add(res.object); root.updateMatrixWorld(true); box = new THREE.Box3(); res.object.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } }); }
  } catch { }
  boxCache.set(key, box);
  return box;
}
/** obstáculos da cena: { segs: [a, b, folga] , rects: {x,z,hw,hd,rot} } */
function obstacles(ents) {
  const segs = [], rects = [];
  for (const e of ents) {
    if (e.kind === 'wall') { if ((e.bottom || 0) < 1.7) segs.push([e.a, e.b, (e.thickness ?? 0.2) / 2]); }
    else if (e.kind === 'prop') {
      const [x, , z] = e.position, ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
      if (e.primitive === 'pack:dng-fill') { for (const [dx, dz, hw, hd, rot] of e.params.solid || []) rects.push({ x: x + dx, z: z + dz, hw, hd, rot, fill: true }); continue; }
      if (e.collider !== 'box' || e.primitive === 'floor') continue;
      let b = localBox(e.primitive, e.params);
      if (!b || b.isEmpty()) b = e.primitive === 'chest' ? new THREE.Box3(new THREE.Vector3(-0.45, 0, -0.3), new THREE.Vector3(0.45, 0.6, 0.3)) : null;
      if (!b) continue;
      const cx = (b.min.x + b.max.x) / 2 * (e.scale?.[0] ?? 1), cz = (b.min.z + b.max.z) / 2 * (e.scale?.[2] ?? 1);
      rects.push({ x: x + cx * c + cz * s, z: z - cx * s + cz * c, hw: (b.max.x - b.min.x) / 2 * (e.scale?.[0] ?? 1), hd: (b.max.z - b.min.z) / 2 * (e.scale?.[2] ?? 1), rot: ry, fill: e.primitive === 'pack:brazier' });
    }
  }
  return { segs, rects };
}
/** grade do chão com o raio do corpo; devolve { reach(x,z), free(x,z), cell } a partir de `start` */
function flood(ents, start, r, cell = 0.15) {
  const { segs, rects } = obstacles(ents);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [a, b] of segs) for (const p of [a, b]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1, blocked = new Uint8Array(nx * nz);
  const stamp = (bx0, bx1, bz0, bz1, test) => {
    for (let k = Math.max(0, Math.floor((bz0 - z0) / cell)); k <= Math.min(nz - 1, Math.ceil((bz1 - z0) / cell)); k++)
      for (let j = Math.max(0, Math.floor((bx0 - x0) / cell)); j <= Math.min(nx - 1, Math.ceil((bx1 - x0) / cell)); j++) if (test(x0 + j * cell, z0 + k * cell)) blocked[k * nx + j] = 1;
  };
  for (const [a, b, t] of segs) {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1, m = r + t;
    stamp(Math.min(a[0], b[0]) - m, Math.max(a[0], b[0]) + m, Math.min(a[1], b[1]) - m, Math.max(a[1], b[1]) + m, (x, z) => { const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L)); return Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u) < m - 1e-6; });
  }
  for (const q of rects) {
    const c = Math.cos(q.rot), s = Math.sin(q.rot), R = Math.hypot(q.hw, q.hd) + r;
    stamp(q.x - R, q.x + R, q.z - R, q.z + R, (x, z) => { const dx = x - q.x, dz = z - q.z, lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.hypot(Math.max(0, Math.abs(lx) - q.hw), Math.max(0, Math.abs(lz) - q.hd)) < r - 1e-6; });
  }
  const id = (x, z) => { const j = Math.round((x - x0) / cell), k = Math.round((z - z0) / cell); return j < 0 || k < 0 || j >= nx || k >= nz ? -1 : k * nx + j; };
  const seen = new Uint8Array(nx * nz);
  let s0 = -1;
  for (let rad = 0; rad < 6 && s0 < 0; rad += cell) for (let a = 0; a < 6.28 && s0 < 0; a += 0.4) { const q = id(start[0] + Math.cos(a) * rad, start[1] + Math.sin(a) * rad); if (q >= 0 && !blocked[q]) s0 = q; }
  const st = [s0]; if (s0 >= 0) seen[s0] = 1;
  while (st.length && s0 >= 0) {
    const c = st.pop(), j = c % nx;
    for (const q of [j > 0 ? c - 1 : -1, j < nx - 1 ? c + 1 : -1, c - nx, c + nx]) if (q >= 0 && q < nx * nz && !seen[q] && !blocked[q]) { seen[q] = 1; st.push(q); }
  }
  return {
    reach: (x, z) => { const q = id(x, z); return q >= 0 && !!seen[q]; },
    free: (x, z) => { const q = id(x, z); return q >= 0 && !blocked[q]; },
  };
}
/** salas (piso 'Piso…' de sala/câmara) alcançadas: fração do chão livre de cada uma que se alcança */
function reachRooms(ents, rooms, start, r) {
  const F = flood(ents, start, r);
  return rooms.map(e => {
    const [x, , z] = e.position, w = e.params.w, d = e.params.d;
    let free = 0, ok = 0;
    for (let i = x - w / 2 + 0.2; i < x + w / 2; i += 0.3) for (let k = z - d / 2 + 0.2; k < z + d / 2; k += 0.3) if (F.free(i, k)) { free++; if (F.reach(i, k)) ok++; }
    return free ? ok / free : 0;
  });
}

// ---------------------------------------------------------------- contagem de peças
const NOT_OBJECT = /^(floor|dungeon-ceiling|dng-vault|dng-chamber-vault|dng-dressing|pack:torch-wall|pack:dng-fill|pack:dng-grate-light)$/;
/** posições dos objetos: entidades soltas + peças dentro do enchimento (musgo, lajes, teias e poças não contam) */
function objects(ents) {
  const out = [];
  for (const e of ents) {
    if (e.kind !== 'prop') continue;
    if (e.primitive === 'pack:dng-fill') { for (const [id, x, , z] of e.params.items) if (id !== 'dng-dressing') out.push([e.position[0] + x, e.position[2] + z, id]); }
    else if (!NOT_OBJECT.test(e.primitive)) out.push([e.position[0], e.position[2], e.primitive]);
  }
  return out;
}
const inRect = (e, [x, z], m = 0) => Math.abs(x - e.position[0]) <= e.params.w / 2 + m && Math.abs(z - e.position[2]) <= e.params.d / 2 + m;
const meshesOf = e => { let n = 0, tris = 0; const res = P.buildPrimitive(e.primitive, e.params || {}); res?.object?.traverse(o => { if (o.isMesh) { n++; tris += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3; } }); return { n, tris }; };
/** desenhos e triângulos acrescentados pela reforma (enchimento, goteiras e braseiros novos) */
function added(ents, baseCount) {
  let meshes = 0, tris = 0;
  for (const e of ents) if (e.primitive === 'pack:dng-fill') { const m = meshesOf(e); meshes += m.n; tris += m.tris; }
  const extra = prim => Math.max(0, ents.filter(e => e.primitive === prim).length - (baseCount[prim] || 0));
  for (const prim of ['pack:dng-drip', 'pack:brazier']) { const n = extra(prim); if (n) { const m = meshesOf(ents.find(e => e.primitive === prim)); meshes += n * m.n; tris += n * m.tris; } }
  return { meshes, tris: Math.round(tris) };
}

// ---------------------------------------------------------------- textura
if (PARTS.includes('tex')) {
  console.log('== textura stone-wet');
  const info = PT.surfaceInfo('stone-wet');
  if (check(info && PT.SURFACES.at(-1).id === 'stone-wet' && info.scale === 2, 'superfície stone-wet no fim de SURFACES, escala 2 m') && PT.stoneWetFields) {
    const f = PT.stoneWetFields(12345), N = f.size, H = (x, y) => f.height[y * N + x];
    let seam = 0, inner = 0;
    for (let y = 0; y < N; y++) { seam += Math.abs(H(0, y) - H(N - 1, y)) + Math.abs(H(y, 0) - H(y, N - 1)); inner += Math.abs(H(200, y) - H(201, y)) + Math.abs(H(y, 200) - H(y, 201)); }
    // largura das juntas: comprimentos das corridas fundas em linhas e colunas
    const runs = [];
    for (let k = 0; k < N; k += 7) for (const at of [i => H(i, k), i => H(k, i)]) { let n = 0; for (let i = 0; i < N; i++) { if (at(i) < 0.2) n++; else { if (n >= 3 && n <= 14) runs.push(n); n = 0; } } }
    runs.sort((a, b) => a - b);
    const med = runs[runs.length >> 1] * 2 / N * 100;
    let wet = 0, dry = 0, other = 0;
    for (const r of f.rough) { if (r >= 0.249 && r <= 0.451) wet++; else if (Math.abs(r - 0.85) <= 0.03) dry++; else other++; }
    console.log(`  emenda ${(seam / (2 * N)).toFixed(3)} x miolo ${(inner / (2 * N)).toFixed(3)} · junta mediana ${med.toFixed(1)} cm · molhado ${(wet / N / N * 100).toFixed(0)}% seco ${(dry / N / N * 100).toFixed(0)}% outro ${other} · força do normal ${info.normalStrength} normalScale ${info.normalScale}`);
    check(seam / inner < 2, 'ladrilho com emenda');
    check(med >= 1.8 && med <= 3.5, 'junta fora de 2–3 cm: ' + med.toFixed(1));
    check(other === 0 && wet / N / N > 0.08 && wet / N / N < 0.45, 'rugosidade fora das faixas 0,25–0,45 / 0,85');
    const m = PT.surfaceMaterial('stone-wet'), old = PT.surfaceMaterial('stone');
    check(m.normalScale.x === 1.4 && old.normalScale.x === 1, 'normalScale: stone-wet 1,4 e as antigas 1');
  }
}

// ---------------------------------------------------------------- masmorra antiga
if (PARTS.includes('dungeon')) {
  console.log('== masmorra (dungeon)');
  const cases = SIZES.flatMap(size => Array.from({ length: NSEEDS }, (_, i) => ['dungeon', size, 7 + i * 14]));
  const base = OLD ? {} : baseSigs(cases);
  for (const size of SIZES) {
    let corr = 0, empty = 0, rooms = 0, dmin = Infinity, dmax = 0, dsum = 0, low = 0, blockedNew = 0, blockedOld = 0, lost55 = 0, maxMesh = 0, maxTris = 0, lights = [0, 0], inTrap = 0;
    for (const [type, sz, seed] of cases.filter(c => c[1] === size)) {
      const m = gen(type, sz, seed), ents = m.entities, objs = objects(ents);
      const roomsF = ents.filter(e => e.primitive === 'floor' && e.name === 'Piso'), corrs = ents.filter(e => e.name === 'Piso do corredor' && e.params.w * e.params.d > 4);
      corr += corrs.length; empty += corrs.filter(c => !objs.some(o => inRect(c, o))).length;
      for (const r of roomsF) { const d = objs.filter(o => inRect(r, o)).length / (r.params.w * r.params.d) * 100; rooms++; dsum += d; dmin = Math.min(dmin, d); dmax = Math.max(dmax, d); if (d < 14) low++; }
      const start = ents.find(e => e.kind === 'note' && e.name === 'Entrada').position;
      const noNew = ents.filter(e => e.primitive !== 'pack:dng-fill');
      const all = reachRooms(ents, roomsF, [start[0], start[2]], 0.45), before = reachRooms(noNew, roomsF, [start[0], start[2]], 0.45);
      blockedNew += all.filter(v => v < 0.9).length; blockedOld += before.filter(v => v < 0.9).length;
      const a55 = reachRooms(ents, roomsF, [start[0], start[2]], 0.55), b55 = reachRooms(noNew, roomsF, [start[0], start[2]], 0.55);
      lost55 += a55.filter((v, i) => b55[i] >= 0.9 && v < 0.6).length;
      for (const z of ents.filter(e => e.kind === 'zone' && e.trap)) inTrap += objs.filter(o => /dng-|brazier/.test(o[2]) && Math.abs(o[0] - z.position[0]) < 0.7 && Math.abs(o[1] - z.position[2]) < 0.7).length;
      lights[0] += ents.filter(e => e.kind === 'light').length;
      if (!OLD) {
        const b = base[`${type}|${sz}|${seed}`], mine = sortedSigs(ents), left = [...mine];
        let missing = 0;
        for (const s of b) { const i = left.indexOf(s); if (i < 0) missing++; else left.splice(i, 1); }
        const extras = left.map(s => JSON.parse(s)).filter(e => !['pack:dng-fill', 'pack:dng-drip', 'pack:brazier'].includes(e.primitive));
        check(!missing && !extras.length, `${size} ${seed}: ${missing} entidades da base sumiram/mudaram; novas fora da lista: ${extras.map(e => e.primitive || e.kind).slice(0, 4)}`);
        const bEnts = b.map(s => JSON.parse(s));
        lights[1] += bEnts.filter(e => e.kind === 'light').length;
        const count = {}; for (const e of bEnts) count[e.primitive] = (count[e.primitive] || 0) + 1;
        const ad = added(ents, count);
        maxMesh = Math.max(maxMesh, ad.meshes); maxTris = Math.max(maxTris, ad.tris);
        const wet = ents.filter(e => (e.kind === 'wall' && e.material === 'stone') || (e.primitive === 'floor' && e.params.material !== 'stone-wet') || (e.primitive === 'dungeon-ceiling' && e.params.material !== 'stone-wet')).length;
        check(!wet, `${size} ${seed}: ${wet} peças ainda em pedra antiga`);
      }
    }
    console.log(`  ${size}: corredores vazios ${empty}/${corr} · salas obj/100 m² min ${dmin.toFixed(1)} média ${(dsum / rooms).toFixed(1)} max ${dmax.toFixed(1)} (${low}/${rooms} abaixo de 14) · salas sem caminho r0,45: ${blockedNew} (sem o enchimento: ${blockedOld}) · perdidas r0,55: ${lost55} · na armadilha ${inTrap} · luzes ${lights[0]}${OLD ? '' : '/' + lights[1]} · malhas novas máx ${maxMesh}, triângulos máx ${maxTris}`);
    check(!empty, `${size}: ${empty} corredores vazios`);
    check(!low, `${size}: ${low} salas abaixo de 14/100 m²`);
    check(blockedNew <= blockedOld, `${size}: enchimento fechou sala`);
    check(!lost55, `${size}: enchimento estrangulou passagem (r 0,55)`);
    check(!inTrap, `${size}: peça em cima de armadilha`);
    if (!OLD) { check(lights[0] === lights[1], 'contagem de luzes mudou'); check(maxMesh <= 40, `${size}: ${maxMesh} malhas novas (> 40)`); }
  }
  const a = sortedSigs(gen('dungeon', 'medium', 7).entities), b = sortedSigs(gen('dungeon', 'medium', 7).entities);
  check(JSON.stringify(a) === JSON.stringify(b), 'mesma semente, mapas diferentes');
}

// ---------------------------------------------------------------- masmorra modular
if (PARTS.includes('modular')) {
  console.log('== masmorra modular (dungeon-modular)');
  const cases = SIZES.flatMap(size => Array.from({ length: NSEEDS }, (_, i) => ['dungeon-modular', size, 7 + i * 14]));
  const base = OLD ? {} : baseSigs(cases);
  for (const size of SIZES) {
    let stretches = 0, empty = 0, narrow = 0, closed = 0, closedBefore = 0, maxMesh = 0, maxTris = 0, lights = [0, 0], minObj = Infinity;
    for (const [type, sz, seed] of cases.filter(c => c[1] === size)) {
      const m = gen(type, sz, seed), ents = m.entities, objs = objects(ents);
      const corrs = ents.filter(e => e.primitive === 'floor' && /^Piso \((Corredor|Galeria|Escada)/.test(e.name));
      for (const c of corrs) {
        const n = objs.filter(o => inRect(c, o) && !/dng-rat|door/.test(o[2])).length;
        stretches++; minObj = Math.min(minObj, n / Math.max(c.params.w, c.params.d) * 5);
        const fill = ents.filter(e => e.primitive === 'pack:dng-fill' && inRect(c, [e.position[0], e.position[2]]));
        if (!fill.length && !objs.some(o => inRect(c, o) && /bucket|rubble|skeleton|root|chain|barrel|crate|drip/.test(o[2]))) empty++;
        for (const e of fill) for (const [dx, dz, hw, hd] of e.params.solid) {
          const x = e.position[0] + dx, z = e.position[2] + dz, along = c.params.w > c.params.d;
          const half = (along ? c.params.d : c.params.w) / 2, off = Math.abs(along ? z - c.position[2] : x - c.position[0]), depth = along ? hd : hw;
          if (half + off - depth < 1.2) narrow++;
        }
      }
      const floors = ents.filter(e => e.primitive === 'floor' && /^Piso \((?!soleira)/.test(e.name)), start = floors.find(e => /Posto de guarda/.test(e.name)).position;
      const all = reachRooms(ents, floors, [start[0], start[2]], 0.45), before = reachRooms(ents.filter(e => e.primitive !== 'pack:dng-fill'), floors, [start[0], start[2]], 0.45);
      closed += all.filter(v => v < 0.9).length; closedBefore += before.filter(v => v < 0.9).length;
      lights[0] += ents.filter(e => e.kind === 'light').length;
      if (!OLD) {
        const b = base[`${type}|${sz}|${seed}`], left = sortedSigs(ents);
        let missing = 0;
        for (const s of b) { const i = left.indexOf(s); if (i < 0) missing++; else left.splice(i, 1); }
        const extras = left.map(s => JSON.parse(s)).filter(e => !['pack:dng-fill', 'pack:dng-drip'].includes(e.primitive));
        check(!missing && !extras.length, `${size} ${seed}: ${missing} entidades da base sumiram/mudaram; novas fora da lista: ${extras.map(e => e.primitive || e.kind).slice(0, 4)}`);
        const bEnts = b.map(s => JSON.parse(s));
        lights[1] += bEnts.filter(e => e.kind === 'light').length;
        const count = {}; for (const e of bEnts) count[e.primitive] = (count[e.primitive] || 0) + 1;
        const ad = added(ents, count);
        maxMesh = Math.max(maxMesh, ad.meshes); maxTris = Math.max(maxTris, ad.tris);
        const wet = ents.filter(e => (e.kind === 'wall' && e.material !== 'stone-wet') || (e.primitive === 'floor' && e.params.material !== 'stone-wet') || (/^dng-(vault|chamber-vault)$/.test(e.primitive) && e.params.mat !== 'stone-wet')).length;
        check(!wet, `${size} ${seed}: ${wet} peças ainda em pedra antiga`);
      }
    }
    console.log(`  ${size}: corredores sem enchimento ${empty}/${stretches} · mínimo de objetos a cada 5 m ${minObj.toFixed(1)} · passagem < 1,2 m ao lado de sólido novo: ${narrow} · volumes sem caminho r0,45: ${closed} (sem o enchimento: ${closedBefore}) · luzes ${lights[0]}${OLD ? '' : '/' + lights[1]} · malhas novas máx ${maxMesh}, triângulos máx ${maxTris}`);
    check(!empty, `${size}: corredor sem enchimento`);
    check(!narrow, `${size}: passagem estreita`);
    check(closed <= closedBefore, `${size}: enchimento fechou passagem`);
    if (!OLD) { check(lights[0] === lights[1], 'contagem de luzes mudou'); check(maxMesh <= 40, `${size}: ${maxMesh} malhas novas (> 40)`); }
  }
}

// ---------------------------------------------------------------- caverna
if (PARTS.includes('cave')) {
  console.log('== caverna (cave)');
  const cases = SIZES.flatMap(size => Array.from({ length: NSEEDS }, (_, i) => ['cave', size, 7 + i * 14]));
  const base = OLD ? {} : baseSigs(cases);
  const NEW = /^pack:(cave-ceiling|cave-formations|cave-pools|dng-fill)$/;
  const WANT = { small: 3, medium: 5, large: 7 };
  for (const size of SIZES) {
    let dmin = Infinity, dsum = 0, n = 0, colMin = Infinity, poolMin = Infinity, colNear = Infinity, lost = 0, hmin = Infinity, hmax = 0, uncovered = 0, gap = 0, lowest = Infinity, upFaces = 0, maxMesh = 0, maxTris = 0, lights = [0, 0], startNear = Infinity;
    for (const [type, sz, seed] of cases.filter(c => c[1] === size)) {
      const m = gen(type, sz, seed), ents = m.entities;
      const walls = ents.filter(e => e.kind === 'wall'), start = ents.find(e => e.kind === 'note' && e.name === 'Entrada').position, st = [start[0], start[2]];
      // chão de verdade: o que se alcança a partir da entrada, só com as paredes
      const open = flood(walls, st, 0.05, 0.25), cells = [];
      const xs = walls.flatMap(w => [w.a[0], w.b[0]]), zs = walls.flatMap(w => [w.a[1], w.b[1]]);
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.5) if (open.reach(x, z)) cells.push([x, z]);
      const area = cells.length * 0.25;
      const forms = ents.filter(e => e.primitive === 'pack:cave-formations').flatMap(e => e.params.items);
      const pools = ents.filter(e => e.primitive === 'pack:cave-pools').flatMap(e => e.params.pools);
      const cols = forms.filter(f => f[0] === 'c');
      let count = ents.filter(e => e.kind === 'prop' && e.primitive !== 'floor' && !NEW.test(e.primitive)).length;
      count += cols.length + pools.length + forms.filter(f => f[0] === 'f').length + new Set(forms.filter(f => f[0] === 't').map(f => f[7])).size + new Set(forms.filter(f => f[0] === 'm').map(f => f[6])).size;
      count += ents.filter(e => e.primitive === 'pack:dng-fill').reduce((a, e) => a + e.params.items.length, 0);
      const dens = count / area * 100;
      dmin = Math.min(dmin, dens); dsum += dens; n++;
      colMin = Math.min(colMin, cols.length); poolMin = Math.min(poolMin, pools.length);
      const distWall = (x, z) => Math.min(...walls.map(w => { const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], u = Math.max(0, Math.min(1, ((x - w.a[0]) * dx + (z - w.a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - w.a[0] - dx * u, z - w.a[1] - dz * u); }));
      for (const c of cols) { colNear = Math.min(colNear, distWall(c[1], c[2])); startNear = Math.min(startNear, Math.hypot(c[1] - st[0], c[2] - st[1])); }
      // passagem com o corpo de 0,45: tudo o que se alcançava continua alcançável (fora o pé das colunas)
      const colSolid = cols.map(c => ({ kind: 'wall', a: [c[1] - 0.01, c[2]], b: [c[1] + 0.01, c[2]], thickness: c[4] * 2 * 0.95 }));
      const before = flood(walls, st, 0.45, 0.2), after = flood([...walls, ...colSolid], st, 0.45, 0.2);
      for (const [x, z] of cells) if (before.reach(x, z) && !after.reach(x, z) && !cols.some(c => Math.hypot(c[1] - x, c[2] - z) < c[4] + 0.9)) lost++;
      lights[0] += ents.filter(e => e.kind === 'light').length;
      // teto e formações (geometria de verdade)
      const root = new THREE.Group();
      let meshes = 0, tris = 0;
      for (const e of ents.filter(e => NEW.test(e.primitive || ''))) {
        const res = P.buildPrimitive(e.primitive, e.params), g = new THREE.Group();
        g.add(res.object); g.position.set(...e.position); g.updateMatrixWorld(true);
        res.object.traverse(o => { if (o.isMesh) { meshes++; tris += o.geometry.attributes.position.count / 3; } });
        if (e.primitive === 'pack:cave-ceiling') root.add(g);
        if (e.primitive === 'pack:cave-formations') res.object.traverse(o => {
          if (!o.isMesh) return;
          const p = o.geometry.attributes.position, A = new THREE.Vector3(), B2 = new THREE.Vector3(), C = new THREE.Vector3(), tri = new THREE.Triangle();
          for (let i = 0; i < p.count; i += 3) {
            A.fromBufferAttribute(p, i); B2.fromBufferAttribute(p, i + 1); C.fromBufferAttribute(p, i + 2);
            tri.set(A, B2, C);
            if ((A.y + B2.y + C.y) / 3 > 3 && tri.getArea() > 1e-6 && tri.getNormal(new THREE.Vector3()).y > 0.35) upFaces++;
          }
        });
      }
      for (const f of forms.filter(f => f[0] === 't')) lowest = Math.min(lowest, f[3] - f[4]);
      maxMesh = Math.max(maxMesh, meshes); maxTris = Math.max(maxTris, tris);
      const rc = new THREE.Raycaster(), UP = new THREE.Vector3(0, 1, 0);
      const ceilAt = (x, z) => { rc.set(new THREE.Vector3(x, 1, z), UP); rc.far = 8; const h = rc.intersectObject(root, true); return h.length ? h[0].point.y : null; };
      if (root.children.length) {
        for (let i = 0; i < cells.length; i += 7) { const y = ceilAt(...cells[i]); if (y == null) uncovered++; else { hmin = Math.min(hmin, y); hmax = Math.max(hmax, y); } }
        for (const w of walls) for (const t of [0.15, 0.5, 0.85]) { const y = ceilAt(w.a[0] + (w.b[0] - w.a[0]) * t + 0.003, w.a[1] + (w.b[1] - w.a[1]) * t + 0.003); if (y == null) uncovered++; else gap = Math.max(gap, y - 4); }
      } else uncovered += cells.length;
      if (!OLD) {
        const b = base[`${type}|${sz}|${seed}`], left = sortedSigs(ents);
        let missing = 0;
        for (const s of b) { const i = left.indexOf(s); if (i < 0) missing++; else left.splice(i, 1); }
        const extras = left.map(s => JSON.parse(s)).filter(e => !NEW.test(e.primitive || ''));
        check(!missing && !extras.length, `${size} ${seed}: ${missing} entidades da base sumiram/mudaram; novas fora da lista: ${extras.map(e => e.primitive || e.kind).slice(0, 4)}`);
        lights[1] += b.map(s => JSON.parse(s)).filter(e => e.kind === 'light').length;
      }
    }
    console.log(`  ${size}: obj/100 m² de chão min ${dmin.toFixed(1)} média ${(dsum / n).toFixed(1)} · colunas min ${colMin} · poças min ${poolMin} · coluna até a parede ≥ ${colNear.toFixed(1)} m, até a entrada ≥ ${startNear.toFixed(1)} m · pontos perdidos r0,45: ${lost} · teto ${hmin.toFixed(2)}–${hmax.toFixed(2)} m, sem teto ${uncovered}, fresta máx sobre a parede ${gap.toFixed(2)} m · estalactite mais baixa ${lowest.toFixed(2)} m · faces para cima no alto ${upFaces} · luzes ${lights[0]}${OLD ? '' : '/' + lights[1]} · malhas novas máx ${maxMesh}, triângulos máx ${Math.round(maxTris)}`);
    check(dmin >= 9, `${size}: menos de 9 objetos por 100 m²`);
    check(colMin >= WANT[size] && poolMin >= WANT[size], `${size}: colunas/poças abaixo de ${WANT[size]}`);
    check(colNear >= 2.2 && startNear >= 3, `${size}: coluna perto demais da parede ou da entrada`);
    check(!lost, `${size}: coluna fechou passagem`);
    check(hmin >= 3.95 && hmax <= 5.55 && !uncovered, `${size}: teto fora de 4–5,5 m ou com buraco`);
    check(lowest >= 2.25, `${size}: estalactite baixa demais`);
    check(!upFaces, `${size}: face virada para cima no alto`);
    if (!OLD) { check(lights[0] === lights[1], 'contagem de luzes mudou'); check(maxMesh <= 40, `${size}: ${maxMesh} malhas novas (> 40)`); }
  }
}

console.log(fails ? `\nREPROVOU (${fails})` : '\nPASSOU');
process.exit(fails ? 1 : 0);
