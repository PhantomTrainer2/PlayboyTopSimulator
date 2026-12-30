// V9 (4.3, P7): culturas das fazendas geradas — sorteio, nomes e lugar livre para um campo. Só dados (sem three/DOM).
// Quem usa: medieval.js, medievalVillage.js, themeFeudal.js, horrorVillageV8.js e fromDrawing.js, sempre com um sorteio
// PRÓPRIO (makeRng(semente + '-culturas')): o sorteio do resto do mapa não anda e ele sai igual ao de antes.
import { PACK_FOOTPRINTS as PACK, r3 } from '../engine/generators.js';

/** [cultura, peso] por região. */
const REGION_CROPS = {
  europa: [['corn', 2], ['wheat', 2], ['cabbage', 1], ['pumpkin', 1], ['carrot', 1], ['turnip', 1], ['leek', 1]],
  japao: [['rice', 1], ['daikon', 1], ['negi', 1], ['hakusai', 1], ['cabbage', 1]],
  terror: [['corn', 4], ['pumpkin', 1]],   // milho seco 80%, abóbora 20%
};
const CROP_NAMES = {
  corn: 'Milharal', wheat: 'Campo de trigo', cabbage: 'Horta de repolhos', pumpkin: 'Canteiro de abóboras', carrot: 'Canteiro de cenouras',
  turnip: 'Canteiro de nabos', leek: 'Canteiro de alho-poró', negi: 'Canteiro de cebolinha negi', daikon: 'Canteiro de daikon',
  hakusai: 'Horta de acelga hakusai', rice: 'Arrozal',
};

/** n culturas da região, sorteadas pelo peso, sem repetir até acabar a lista. */
export function pickCrops(rng, region, n) {
  const table = REGION_CROPS[region] || REGION_CROPS.europa, out = [];
  let bag = [];
  while (out.length < n) {
    if (!bag.length) bag = table.slice();
    let t = rng.next() * bag.reduce((s, e) => s + e[1], 0), i = 0;
    while (i < bag.length - 1 && (t -= bag[i][1]) >= 0) i++;
    out.push(bag.splice(i, 1)[0][0]);
  }
  return out;
}

/** Nome do objeto e parâmetros de uma cultura (milho de terror é o seco). */
export function cropProps(kind, region = 'europa') {
  const dry = region === 'terror' && kind === 'corn';
  return { name: dry ? 'Milharal seco' : CROP_NAMES[kind] || 'Plantação', params: { kind, ...(dry ? { look: 'seco' } : {}) } };
}

/** Corta a grama debaixo de um campo w×d girado de `a` (a grama do terreno esconderia a plantação). */
export function cutUnder(x, z, a, w, d) {
  const n = Math.max(1, Math.ceil(d / 2.4)), r = d / n * 0.68, c = Math.cos(a), s = Math.sin(a), hl = Math.max(0, w / 2 - r * 0.7), ops = [];
  for (let k = 0; k < n; k++) {
    const lz = -d / 2 + (k + 0.5) * d / n;
    ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: [-hl, hl].map(lx => [r3(x + lx * c + lz * s), r3(z - lx * s + lz * c)]), radius: r3(r), strength: 1 });
  }
  return ops;
}

// ---------------------------------------------------------------- lugar livre (caixas orientadas, giro na convenção do three)
export function boxAt(x, z, hx, hz, ry = 0) { const c = Math.cos(ry), s = Math.sin(ry); return { x, z, hx, hz, ux: c, uz: -s, vx: s, vz: c }; }
function segBox(a, b, r) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), ux = l ? dx / l : 1, uz = l ? dz / l : 0;
  return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, hx: l / 2 + r, hz: r, ux, uz, vx: -uz, vz: ux };
}
export function lineBoxes(pts, r) { const out = []; for (let i = 1; i < pts.length; i++) out.push(segBox(pts[i - 1], pts[i], r)); return out; }
/** Caminhos pintados no terreno (porta → estrada, moinho, estábulo, castelo…): só existem nas ops, não são entidades. */
export function pathBoxes(ops) {
  const out = [];
  for (const op of ops) if (op.op === 'stroke' && op.mode === 'paint' && (op.layer === 'dirt' || op.layer === 'stone') && op.points.length > 1) out.push(...lineBoxes(op.points, op.radius));
  return out;
}
function hit(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const ax of [[a.ux, a.uz], [a.vx, a.vz], [b.ux, b.uz], [b.vx, b.vz]]) {
    const ra = a.hx * Math.abs(ax[0] * a.ux + ax[1] * a.uz) + a.hz * Math.abs(ax[0] * a.vx + ax[1] * a.vz);
    const rb = b.hx * Math.abs(ax[0] * b.ux + ax[1] * b.uz) + b.hz * Math.abs(ax[0] * b.vx + ax[1] * b.vz);
    if (Math.abs(dx * ax[0] + dz * ax[1]) > ra + rb) return false;
  }
  return true;
}
/** Mato baixo: a plantação pode passar por cima quando não há lugar completamente vazio. */
const SOFT = /^pack:(bush|flowers|fern|mushroom|mushroom-glow|h3-tuft|h3-crow|vv-puddle)$/;

/**
 * Tudo o que ocupa chão numa lista de entidades já geradas: paredes, água, cercas, pisos, telhados e objetos (pela pegada do
 * pacote). Estradas não são entidades: quem chama acrescenta `lineBoxes(pontos, meia-largura)`.
 */
export function obstaclesOf(ents) {
  const out = [];
  const add = (b, soft = false) => { b.soft = soft; out.push(b); };
  const chain = (pts, x, z, r) => { for (const b of lineBoxes(pts.map(p => [x + p[0], z + p[p.length - 1]]), r)) add(b); };
  const prop = (id, p, x, z, ry, scale = 1) => {
    const soft = SOFT.test(id) || (id === 'pack:vv-prop' && /fern|reeds/.test(p.k || ''));
    if (id === 'pack:vv-ruts') return;
    if (p.pts) return chain(p.pts, x, z, 0.4);
    if (id === 'tree') return add(boxAt(x, z, 1.2, 1.2));
    if (id === 'fence') return add(boxAt(x, z, (p.length || 2) / 2, 0.2, ry));
    if (id === 'floor') return add(boxAt(x, z, (p.w || 1) / 2, (p.d || 1) / 2, ry));
    if (id === 'pack:flower-field') return add(boxAt(x, z, (p.r || 4) * scale, (p.r || 4) * scale));
    if (id === 'pack:vv-puddle') return add(boxAt(x, z, p.r || 1, p.r || 1), true);
    if (id === 'pack:vv-clothesline' || id === 'pack:vv-bridge') return add(boxAt(x, z, (p.len || 4) / 2, (p.len || 4) / 2));
    if (id === 'pack:vv-windmill') return add(boxAt(x, z, 3.5, 3.5));
    const key = String(id).replace(/^pack:/, ''), m = PACK[key];
    const w = key === 'crop-field' || key === 'rice-paddy' ? p.w : m?.[0], d = key === 'crop-field' || key === 'rice-paddy' ? p.d : m?.[1];
    add(boxAt(x, z, (w || 1.2) * scale / 2, (d || 1.2) * scale / 2, ry), soft);
  };
  for (const e of ents) {
    if (e.kind === 'terrain' || e.kind === 'emitter' || e.kind === 'note' || e.kind === 'light') continue;
    if (e.kind === 'water') {
      if (e.path?.length > 1) for (const b of lineBoxes(e.path, (e.width || 2) / 2 + 0.5)) add(b);
      else if (e.size) add(boxAt(e.position[0], e.position[2], e.size[0] / 2 + 0.5, e.size[1] / 2 + 0.5));
      continue;
    }
    if (e.footprint) { const f = e.footprint; add(boxAt((f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2, (f.maxX - f.minX) / 2, (f.maxZ - f.minZ) / 2)); }
    if (e.a && e.b) { add(segBox(e.a, e.b, 0.3)); continue; }
    if (!e.position) continue;
    const [x, , z] = e.position;
    if (e.kind === 'token') { add(boxAt(x, z, 0.6, 0.6)); continue; }
    if (e.primitive === 'pack:tower-decor') {   // objetinhos fundidos: cada peça no seu lugar
      for (const it of e.params?.items || []) prop(it.id, it.p || {}, x + it.x, z + it.z, it.r || 0);
      continue;
    }
    if (e.kind === 'prop' && !e.footprint) prop(e.primitive || '', e.params || {}, x, z, e.rotation?.[1] || 0, e.scale?.[0] || 1);
  }
  return out;
}

/**
 * Lugar para um campo w×d: varre o mapa numa grade embaralhada pelo sorteio próprio, deitado ou em pé. 1ª passada recusa
 * qualquer objeto; a 2ª tolera só mato baixo. accept(caixa) e height(x, z) (desnível ≤ maxSlope) são do gerador. → { x, z, a } | null
 */
export function findFieldSpot(rng, { half, w, d, obstacles, accept = null, height = null, maxSlope = 1.5, margin = 4, step = 2 }) {
  const spots = [];
  for (let x = -half + margin + 3; x <= half - margin - 3; x += step) for (let z = -half + margin + 3; z <= half - margin - 3; z += step) spots.push([x, z]);
  const list = rng.shuffle(spots), angles = rng.shuffle([0, Math.PI / 2]);
  const big = obstacles.map(o => Math.hypot(o.hx, o.hz));
  const level = b => {
    if (!height) return true;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      const u = (i / 4 * 2 - 1) * b.hx, v = (j / 4 * 2 - 1) * b.hz, y = height(b.x + u * b.ux + v * b.vx, b.z + u * b.uz + v * b.vz);
      if (y < lo) lo = y; if (y > hi) hi = y;
    }
    return hi - lo <= maxSlope;
  };
  for (const hard of [false, true]) {
    for (const [x, z] of list) for (const a of angles) {
      const b = boxAt(x, z, w / 2 + 0.6, d / 2 + 0.6, a), rr = Math.hypot(b.hx, b.hz);
      const ex = b.hx * Math.abs(b.ux) + b.hz * Math.abs(b.vx), ez = b.hx * Math.abs(b.uz) + b.hz * Math.abs(b.vz);
      if (Math.abs(x) + ex > half - margin || Math.abs(z) + ez > half - margin) continue;
      let clash = false;
      for (let i = 0; i < obstacles.length && !clash; i++) {
        const o = obstacles[i];
        if ((hard && o.soft) || Math.abs(o.x - x) > rr + big[i] || Math.abs(o.z - z) > rr + big[i]) continue;
        clash = hit(b, o);
      }
      if (clash || (accept && !accept(b)) || !level(b)) continue;
      return { x: r3(x), z: r3(z), a: r3(a) };
    }
  }
  return null;
}

// ---------------------------------------------------------------- acerto final dos campos
const FIELD = /^pack:(crop-field|rice-paddy)$/;
/** Paredes, telhados e água: onde nenhum campo pode entrar (sem folga; é o que o teste confere). */
function builtBoxes(ents) {
  const out = [];
  for (const e of ents) {
    if (e.kind === 'water') { if (e.path?.length > 1) out.push(...lineBoxes(e.path, (e.width || 2) / 2)); else if (e.size?.[0]) out.push(boxAt(e.position[0], e.position[2], e.size[0] / 2, e.size[1] / 2)); }
    if (e.kind === 'wall' && e.a && e.b) out.push(segBox(e.a, e.b, 0.1));
    if (e.footprint) { const f = e.footprint; out.push(boxAt((f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2, (f.maxX - f.minX) / 2, (f.maxZ - f.minZ) / 2)); }
  }
  return out;
}
/**
 * Depois de o mapa pronto: campo que encosta em estrada, água, parede ou telhado (a plantação também não em caminho pintado)
 * encolhe e/ou anda pouco (até 2 m além do contorno antigo, e aí só para chão vazio). Mexe só no campo e no espantalho dele: nada é sorteado.
 * `roads` = [{ pts, half }]; sem ele valem as faixas pintadas com força cheia. `height(x, z)` = chão do gerador.
 */
export function trimFields(ents, ops, { roads = null, height = null } = {}) {
  const paint = ops.filter(o => o.op === 'stroke' && o.mode === 'paint' && (o.layer === 'dirt' || o.layer === 'stone') && o.points.length > 1);
  const street = roads ? roads.flatMap(rd => lineBoxes(rd.pts, rd.half)) : paint.filter(o => (o.strength ?? 1) >= 0.9).flatMap(o => lineBoxes(o.points, o.radius));
  const fixed = [...street, ...builtBoxes(ents)], paths = paint.flatMap(o => lineBoxes(o.points, o.radius));
  for (const e of ents.filter(q => FIELD.test(q.primitive || ''))) {
    const paddy = e.primitive === 'pack:rice-paddy', W = e.params.w, D = e.params.d, a = e.rotation?.[1] || 0, x0 = e.position[0], z0 = e.position[2];
    const home = boxAt(x0, z0, W / 2, D / 2, a), reach = Math.hypot(W, D) / 2 + 4;
    const near = list => list.filter(o => Math.abs(o.x - x0) < reach + Math.hypot(o.hx, o.hz) && Math.abs(o.z - z0) < reach + Math.hypot(o.hx, o.hz));
    const bad = near(paddy ? fixed : [...fixed, ...paths]);
    if (!bad.some(o => hit(home, o))) continue;
    // para andar além do contorno antigo o chão tem de estar vazio (objetos e outros campos)
    const others = near(obstaclesOf(ents.filter(q => q !== e && q.primitive !== 'pack:scarecrow' && q.kind !== 'token')));
    // o espantalho e a gente que estavam no campo continuam dentro, se der
    const inner = ents.filter(q => q.position && (q.primitive === 'pack:scarecrow' || q.kind === 'token')).map(q => {
      const dx = q.position[0] - x0, dz = q.position[2] - z0;
      return [dx * home.ux + dz * home.uz, dx * home.vx + dz * home.vz];
    }).filter(([u, v]) => Math.abs(u) < W / 2 && Math.abs(v) < D / 2);
    let best = null;
    for (const min of [4, 3]) {
      for (let w = Math.floor(W); w >= min; w--) for (let d = Math.floor(D); d >= min; d--) {
        if (best && w * d + 2 * inner.length <= best.score) continue;
        const su = (W - w) / 2, sv = (D - d) / 2;
        for (let du = -su - 2; du <= su + 2.01; du += 0.25) for (let dv = -sv - 2; dv <= sv + 2.01; dv += 0.25) {
          const out = Math.max(0, Math.abs(du) - su) + Math.max(0, Math.abs(dv) - sv);
          const kept = inner.filter(([u, v]) => Math.abs(u - du) < w / 2 - 0.4 && Math.abs(v - dv) < d / 2 - 0.4).length;
          const score = w * d + 2 * kept - out * 6 - (Math.abs(du) + Math.abs(dv)) * 0.1;
          if (best && score <= best.score) continue;
          const b = boxAt(x0 + du * home.ux + dv * home.vx, z0 + du * home.uz + dv * home.vz, w / 2 + 0.03, d / 2 + 0.03, a);
          if (bad.some(o => hit(b, o)) || (out > 0.001 && others.some(o => hit(b, o)))) continue;
          best = { score, w, d, x: r3(b.x), z: r3(b.z), out };
        }
      }
      if (best) break;
    }
    if (!best) continue;
    e.params = { ...e.params, w: best.w, d: best.d };
    e.position = [best.x, height ? r3(height(best.x, best.z)) : e.position[1], best.z];
    if (!paddy && best.out > 0.001) ops.push(...cutUnder(best.x, best.z, a, best.w, best.d));
    // o espantalho do campo acompanha: puxado para dentro do contorno novo (senão ficaria na estrada)
    for (const q of ents) {
      if (q.primitive !== 'pack:scarecrow') continue;
      const dx = q.position[0] - x0, dz = q.position[2] - z0;
      if (Math.abs(dx * home.ux + dz * home.uz) >= W / 2 || Math.abs(dx * home.vx + dz * home.vz) >= D / 2) continue;
      const ex = q.position[0] - best.x, ez = q.position[2] - best.z, lim = (v, m) => Math.max(-m, Math.min(m, v));
      const u0 = ex * home.ux + ez * home.uz, v0 = ex * home.vx + ez * home.vz, u = lim(u0, best.w / 2 - 0.6), v = lim(v0, best.d / 2 - 0.6);
      if (u === u0 && v === v0) continue;
      const x = r3(best.x + u * home.ux + v * home.vx), z = r3(best.z + u * home.uz + v * home.vz);
      q.position = [x, height ? r3(height(x, z)) : q.position[1], z];
    }
  }
}
