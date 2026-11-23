// V7 (X2): motor visível sob o capô. Uma malha por motor (cor por vértice, material compartilhado 'veh:engine'),
// montada só com o capô aberto e a câmera perto (manager: _engineBay) e cacheada pela assinatura de estado das
// peças. Estado: nova = cor de fábrica; gasta = embaçada; quebrada = ferrugem e queimado; óleo/arrefecimento baixos
// = mancha de vazamento. Medidas em metros, coordenadas do carro (x: lateral, y: altura, z: frente = +z).
import * as THREE from 'three';
import { box, cyl, mat, mergeGeometries, clamp } from './kit.js';

/** Dimensões por motor (largura, profundidade, altura até a tampa de válvula; 'intake' fica por cima, +10%). */
export const ENGINE_LAYOUT = {
  i4: { W: 0.46, D: 0.4, H: 0.2, banks: 1, plugs: 4 },
  v6: { W: 0.56, D: 0.44, H: 0.22, banks: 2, plugs: 6 },
  v8: { W: 0.6, D: 0.48, H: 0.24, banks: 2, plugs: 8 },
  diesel: { W: 0.64, D: 0.52, H: 0.28, banks: 1, plugs: 6 },
  // V8 (E): motos (monocilíndrico exposto), avião (monomotor de pistão, boxer simplificado), lancha (motor de popa)
  moto: { W: 0.3, D: 0.36, H: 0.3, banks: 1, plugs: 1 },
  piston: { W: 0.5, D: 0.5, H: 0.3, banks: 1, plugs: 6 },
  marine: { W: 0.36, D: 0.4, H: 0.32, banks: 1, plugs: 3 },
};

/** V8 (E): completa a geometria do vão (campos ausentes viram valores seguros: sem NaN no raycast nem na mescla). */
export function normBay(b) {
  const zc = b.zc ?? 0, yb = b.yb ?? 0.3;
  return { ...b, zc, yb, hw: b.hw ?? 0.3, radZ: b.radZ ?? zc, radBase: b.radBase ?? yb, radTop: b.radTop ?? yb, batX: b.batX ?? 0, batZ: b.batZ ?? zc, batBase: b.batBase ?? yb };
}
/** Altura total ocupada pelo motor (bloco + cabeçotes + coletor), em múltiplos de H. */
export const ENGINE_TOP = 1.1;

const COL = {
  block: '#3b4048', head: '#a3261d', intake: '#c9ccd1', ceramic: '#ece7dc', rubber: '#17181b', steel: '#6d747c',
  alu: '#c4c8ce', plastic: '#1f2024', oilfilter: '#b4541a', cap: '#2a2a2e', yellow: '#e0b92a', hose: '#1b1b1b',
  coolant: '#5f9fd6', fan: '#23252a', battery: '#2a2c31', red: '#c81e1e', blue: '#1e4fc8', turbo: '#c7cbd0', oil: '#0d0b08',
};
const RUST = new THREE.Color('#7b4a25'), BURN = new THREE.Color('#1c1915');
const _c = new THREE.Color();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const CACHE = new Map(); // assinatura → geometria mesclada (máx. 14; a mais antiga sai e é descartada)
const CACHE_MAX = 14;

/** Cor da peça pelo estado (0..100): perto de nova = cor de fábrica; gasta = ferrugem; quebrada = queimada. */
export function tint(hex, state) {
  _c.set(hex);
  const s = clamp((state ?? 100) / 100, 0, 1);
  if (s < 0.7) {
    _c.lerp(RUST, 0.6 * clamp((0.7 - s) / 0.35, 0, 1));
    if (s < 0.35) _c.lerp(BURN, 0.4 * clamp((0.35 - s) / 0.35, 0, 1));
  }
  return _c;
}

/** Assinatura do visual: um valor por tipo de peça (estado arredondado de 4 em 4; nível de óleo/arrefecimento de 10 em 10). */
export function engineSig(bayKey, engine, parts) {
  const agg = {};
  for (const p of parts) {
    const a = agg[p.kind] ||= { s: 0, n: 0, l: 0, nl: 0 };
    a.s += clamp(Number(p.state ?? 100), 0, 100); a.n++;
    if (typeof p.level === 'number') { a.l += clamp(p.level, 0, 100); a.nl++; }
  }
  let out = bayKey + ':' + engine;
  for (const k of Object.keys(agg).sort()) {
    const a = agg[k];
    out += `|${k}${Math.round(a.s / a.n / 4)}${a.nl ? 'L' + Math.round(a.l / a.nl / 10) : ''}`;
  }
  return out;
}

/** Visual das peças: estado médio por tipo e nível médio (óleo/arrefecimento). */
function summarize(parts) {
  const S = {}, LV = {};
  const acc = (o, k, v) => { const a = o[k] ||= { s: 0, n: 0 }; a.s += v; a.n++; };
  for (const p of parts) {
    acc(S, p.kind, clamp(Number(p.state ?? 100), 0, 100));
    if (typeof p.level === 'number') acc(LV, p.kind, clamp(p.level, 0, 100));
  }
  const st = k => (S[k] ? S[k].s / S[k].n : 100);
  const lv = k => (LV[k] ? LV[k].s / LV[k].n : null);
  return { has: k => !!S[k], st, lv };
}

/** Peças do motor como lista de caixas/cilindros posicionados (uma por peça identificável). */
function items(bay0, engine, parts) {
  const bay = normBay(bay0);
  const L = ENGINE_LAYOUT[engine] || ENGINE_LAYOUT.i4;
  const { W, D, H } = L;
  const { zc, yb, hw } = bay;
  const sm = summarize(parts), has = sm.has, st = sm.st;
  const out = [];
  const put = (make, x, y, z, color, state, rx = 0, ry = 0, rz = 0) => out.push({ make, x, y, z, rx, ry, rz, color, state });
  const y0 = yb;
  if (has('block')) put(() => box(W, H * 0.7, D), 0, y0 + H * 0.35, zc, COL.block, st('block'));
  if (has('heads')) {
    if (L.banks === 1) put(() => box(W * 0.96, H * 0.22, D * 0.9), 0, y0 + H * 0.81, zc, COL.head, st('heads'));
    else for (const sx of [-1, 1]) put(() => box(W * 0.46, H * 0.22, D * 0.92), sx * W * 0.25, y0 + H * 0.81, zc, COL.head, st('heads'));
    put(() => box(W * 0.52, H * 0.12, D * 0.42), 0, y0 + H * 1.02, zc - D * 0.12, COL.intake, st('heads')); // coletor de admissão
  }
  if (has('plugs')) {
    const per = L.banks === 1 ? L.plugs : L.plugs / 2;
    for (let i = 0; i < L.plugs; i++) {
      const bank = L.banks === 1 ? 0 : (i < per ? -1 : 1);
      const k = L.banks === 1 ? i : i % per;
      const x = L.banks === 1 ? -W * 0.4 + k * (W * 0.8 / Math.max(1, L.plugs - 1)) : bank * W * 0.25 + (k - (per - 1) / 2) * W * 0.1;
      put(() => cyl(0.014, 0.014, 0.05, 8), x, y0 + H * 0.95, zc, COL.ceramic, st('plugs'));
    }
  }
  if (has('belt')) { // correia e polias na frente do motor
    put(() => box(W * 0.9, H * 0.5, 0.018), 0, y0 + H * 0.4, zc + D * 0.5 + 0.01, COL.rubber, st('belt'));
    for (const [x, y] of [[-W * 0.28, 0.25], [W * 0.3, 0.6], [0, 0.85]]) put(() => cyl(0.05, 0.05, 0.02, 16), x, y0 + H * y, zc + D * 0.5 + 0.035, COL.steel, st('belt'), Math.PI / 2);
  }
  if (has('alt')) put(() => cyl(0.045, 0.045, 0.1, 16), W * 0.5 + 0.03, y0 + H * 0.55, zc - D * 0.12, COL.alu, st('alt'), 0, 0, Math.PI / 2);
  if (has('airfilter')) {
    put(() => cyl(0.085, 0.085, 0.1, 18), -W * 0.5 - 0.06, y0 + H * 0.9, zc - D * 0.3, COL.plastic, st('airfilter'));
    put(() => cyl(0.035, 0.035, 0.12, 10), -W * 0.5 - 0.02, y0 + H * 1.0, zc - D * 0.2, COL.plastic, st('airfilter'), Math.PI / 2);
  }
  if (has('oilfilter')) put(() => cyl(0.05, 0.05, 0.09, 16), -W * 0.5 - 0.02, y0 + H * 0.3, zc + D * 0.22, COL.oilfilter, st('oilfilter'));
  if (has('oil')) {
    put(() => cyl(0.03, 0.03, 0.03, 12), -W * 0.2, y0 + H * 1.02, zc + D * 0.22, COL.cap, st('oil'));
    put(() => cyl(0.006, 0.006, 0.16, 6), -W * 0.42, y0 + H * 0.55, zc + D * 0.1, COL.yellow, st('oil'), 0, 0, 0.18); // vareta
  }
  if (has('turbo')) put(() => cyl(0.07, 0.09, 0.12, 14), W * 0.42, y0 + H * 0.9, zc - D * 0.1, COL.turbo, st('turbo'));
  if (has('radiator') || has('coolant')) put(() => cyl(0.016, 0.016, 0.22, 8), W * 0.1, y0 + H * 0.5, zc + D * 0.3, COL.hose, st('radiator'), Math.PI / 2);
  if (has('radiator') && bay.radTop > bay.radBase) {
    const h = bay.radTop - bay.radBase;
    put(() => box(W * 1.5, h, 0.03), 0, bay.radBase + h / 2, bay.radZ, COL.alu, st('radiator'));
    if (has('fan')) put(() => cyl(0.13, 0.13, 0.025, 20), 0, bay.radBase + h / 2, bay.radZ - 0.06, COL.fan, st('fan'), Math.PI / 2);
  }
  if (has('coolant')) put(() => box(0.12, 0.09, 0.07), -W * 0.62, y0 + H * 0.45, bay.radZ - 0.14, COL.coolant, st('coolant'));
  if (has('battery')) {
    put(() => box(0.24, 0.18, 0.17), bay.batX, bay.batBase + 0.09, bay.batZ, COL.battery, st('battery'));
    put(() => cyl(0.012, 0.012, 0.03, 8), bay.batX - 0.06, bay.batBase + 0.195, bay.batZ, COL.red, st('battery'));
    put(() => cyl(0.012, 0.012, 0.03, 8), bay.batX + 0.06, bay.batBase + 0.195, bay.batZ, COL.blue, st('battery'));
  }
  // V8 (E): corrente/coroa (moto), bomba d'água (lancha), escapamento (moto, lancha, avião)
  if (has('chain')) put(() => cyl(0.05, 0.05, 0.02, 14), W * 0.55, y0 + H * 0.4, zc, COL.steel, st('chain'), 0, 0, Math.PI / 2);
  if (has('pump')) put(() => box(0.08, 0.07, 0.07), -W * 0.5 - 0.05, y0 + H * 0.3, zc, COL.alu, st('pump'));
  if (has('exhaust')) put(() => cyl(0.018, 0.018, D * 0.9, 8), W * 0.5, y0 + H * 0.2, zc - D * 0.1, COL.steel, st('exhaust'), Math.PI / 2, 0, 0);
  // vazamento: pouco óleo ou pouco arrefecimento deixa mancha embaixo do bloco
  const oilL = sm.lv('oil'), coolL = sm.lv('coolant');
  if (oilL !== null && oilL < 50) put(() => box(0.06, 0.03, 0.06), -W * 0.5, y0 + 0.01, zc + D * 0.2, COL.oil, 100);
  if (coolL !== null && coolL < 50) put(() => box(0.06, 0.03, 0.06), W * 0.1, y0 - 0.01, zc + D * 0.35, COL.coolant, 100);
  return out;
}

/** Monta a malha do motor (uma só, cor por vértice). Cacheada pela assinatura. */
export function engineGeometry(bay, engine, parts) {
  const sig = engineSig(bay.key, engine, parts);
  const hit = CACHE.get(sig);
  if (hit) return hit;
  const list = [];
  for (const it of items(bay, engine, parts)) {
    const g = it.make().clone().toNonIndexed();
    _e.set(it.rx, it.ry, it.rz); _q.setFromEuler(_e); _s.set(1, 1, 1); _p.set(it.x, it.y, it.z);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    const c = tint(it.color, it.state);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    list.push(g);
  }
  const merged = mergeGeometries(list, false);
  for (const g of list) g.dispose();
  if (CACHE.size >= CACHE_MAX) { const old = CACHE.keys().next().value; CACHE.get(old)?.dispose(); CACHE.delete(old); }
  CACHE.set(sig, merged);
  return merged;
}

/** Material compartilhado do motor (cor por vértice). Entra no aquecimento de shaders (warmObject). */
export function engineMaterial() {
  return mat('engine', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.28 }));
}
export const engineWarmMaterial = engineMaterial;

/** Ponto de referência de cada peça (coordenadas do carro) para o destaque ao passar o mouse sobre o motor. */
export function anchorsOf(bay0, engine) {
  const bay = normBay(bay0);
  const L = ENGINE_LAYOUT[engine] || ENGINE_LAYOUT.i4;
  const { W, D, H } = L, { zc, yb } = bay, y = f => yb + H * f;
  const A = {
    block: [0, y(0.35), zc], heads: [0, y(0.81), zc], plugs: [0, y(0.95), zc - D * 0.1], belt: [0, y(0.4), zc + D * 0.5],
    alt: [W * 0.5 + 0.03, y(0.55), zc - D * 0.12], airfilter: [-W * 0.5 - 0.06, y(0.9), zc - D * 0.3], oilfilter: [-W * 0.5 - 0.02, y(0.3), zc + D * 0.22],
    oil: [-W * 0.2, y(1.02), zc + D * 0.22], turbo: [W * 0.42, y(0.9), zc - D * 0.1], radiator: [0, (bay.radBase + bay.radTop) / 2, bay.radZ],
    fan: [0, (bay.radBase + bay.radTop) / 2, bay.radZ - 0.06], coolant: [-W * 0.62, y(0.45), bay.radZ - 0.14],
    battery: [bay.batX, bay.batBase + 0.09, bay.batZ], exhaust: [W * 0.5, y(0.2), zc - D * 0.1],
    chain: [W * 0.55, y(0.4), zc], pump: [-W * 0.5 - 0.05, y(0.3), zc],
  };
  return A;
}
