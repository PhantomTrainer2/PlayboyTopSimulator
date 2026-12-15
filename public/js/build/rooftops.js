// V8 (U-B, 6.1) — equipamento do teto e interiores falsos das janelas altas: PLANEJAMENTO (dados puros, sem THREE).
// A malha vem de build/rooftopKit.js (teto) e engine/fakeInterior.js (interior com profundidade); o registro das primitivas e o
// brilho noturno ficam em mods/buildingsU.js. Tudo é emitido por buildFromPlan (engine/generators.js), então QUALQUER construção
// moderna gerada por ele (estabelecimentos, casas e prédios da cidade, oficina, boate, lojas 24h…) ganha as duas camadas sem chamar nada.
//
// API para quem monta um plano (opcional):
//   plan.rooftop = false                    → sem equipamento no teto desta construção
//   plan.rooftop = { avoid: [{x0,x1,z0,z1}], seedTag, tanks, antennas, sky: {w,d} }  → zonas livres (coords locais da construção: origem no centro,
//                                              +Z = rua) que o equipamento não pode ocupar (heliponto, cúpula, claraboia própria…)
//   plan.fakeInterior = false               → sem interiores falsos nesta construção
//   addFakeInteriors(B, list, opts)         → põe interiores falsos em janelas ESCOLHIDAS (ex.: faixa alta de um galpão):
//        list = [{ x, z, y, w, h, nx, nz }] (coords locais: centro da janela, base y da abertura, largura, altura, normal para fora)
//   addRooftop(B, {...})                    → põe o equipamento do teto (já chamado pelo gerador)
import { seededRandom } from '../core/util.js';

const r2 = v => Math.round(v * 100) / 100;
const hashSeed = seed => {
  let h = 2166136261;
  for (const ch of String(seed ?? '1')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
};
export const ROOFTOP_PRIM = 'pack:bld-rooftop';
export const FAKEINT_PRIM = 'pack:bld-fakeint';
/** Variantes de cômodo do atlas (engine/fakeInterior.js) — o planejador sorteia entre elas. */
export const FAKEINT_VARIANTS = 8;

// ------------------------------------------------------------------ teto
/**
 * Sorteia o equipamento do teto. Itens: [tipo, x, z, rot, a, b, c, v] (x/z locais; sem alocar em laço quente: roda só na geração).
 * Tipos: 'hvac' (a×b×c, v = comprimento do duto), 'tank' (caixa d'água: a = raio, b = altura), 'mast' (antena: a = altura, c = tipo),
 * 'sky' (claraboia a×b), 'bulk' (casa de máquinas/escada a×b×c), 'vent' (exaustor: a = raio, b = altura).
 */
export function planRooftop({ seed, W, D, floors = 1, avoid = [], tanks = null, antennas = null, sky = null, margin = 1.0 }) {
  const rnd = seededRandom(hashSeed(`${seed}|teto`));
  const R = (a, b) => a + (b - a) * rnd();
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const x0 = -W / 2 + margin, x1 = W / 2 - margin, z0 = -D / 2 + margin, z1 = D / 2 - margin;
  if (x1 - x0 < 1.6 || z1 - z0 < 1.6) return [];
  const area = (x1 - x0) * (z1 - z0);
  const taken = avoid.map(a => ({ ...a }));
  const items = [];
  const free = (b, pad) => b.x0 >= x0 - 0.01 && b.x1 <= x1 + 0.01 && b.z0 >= z0 - 0.01 && b.z1 <= z1 + 0.01
    && !taken.some(t => b.x0 - pad < t.x1 && b.x1 + pad > t.x0 && b.z0 - pad < t.z1 && b.z1 + pad > t.z0);
  /** tenta até 40 posições; devolve a caixa reservada ou null */
  const place = (hw, hd, pad = 0.5, zone = null) => {
    for (let k = 0; k < 40; k++) {
      let cx, cz;
      if (zone) { cx = R(zone.x0 + hw, zone.x1 - hw); cz = R(zone.z0 + hd, zone.z1 - hd); }
      else { cx = R(x0 + hw, x1 - hw); cz = R(z0 + hd, z1 - hd); }
      if (!(cx >= x0 + hw - 0.01 && cx <= x1 - hw + 0.01 && cz >= z0 + hd - 0.01 && cz <= z1 - hd + 0.01)) continue;
      const b = { x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd };
      if (!free(b, pad)) continue;
      taken.push(b);
      return { cx, cz, b };
    }
    return null;
  };
  const tall = floors >= 3;
  // claraboia grande pedida pelo plano (ex.: biblioteca): primeiro, no centro da laje
  if (sky) { const w = Math.min(sky.w || 4.5, x1 - x0 - 0.5), d = Math.min(sky.d || 3.2, z1 - z0 - 0.5), p = place(w / 2, d / 2, 0.5, { x0: -w, x1: w, z0: -d, z1: d }); if (p) items.push(['sky', r2(p.cx), r2(p.cz), 0, r2(w), r2(d), 0.5, 0]); }
  // casa de máquinas / saída da escada (prédios altos ou lajes grandes): num canto do fundo
  if (tall || area > 180) {
    const w = R(2.2, 3.0), d = R(2.0, 2.6), p = place(w / 2, d / 2, 0.4, { x0, x1, z0, z1: z0 + d + 1.4 });
    if (p) items.push(['bulk', r2(p.cx), r2(p.cz), 0, r2(w), r2(d), r2(R(2.3, 2.7)), 0]);
  }
  // caixas d'água (prédios de apartamento sempre; lojas às vezes)
  const nTank = tanks ?? (tall ? 1 + (rnd() < 0.5 ? 1 : 0) : rnd() < 0.4 ? 1 : 0);
  for (let i = 0; i < nTank; i++) {
    const r = R(0.7, 1.0), h = R(1.2, 1.8), p = place(r + 0.15, r + 0.15, 0.6);
    if (p) items.push(['tank', r2(p.cx), r2(p.cz), 0, r2(r), r2(h), r2(R(0.7, 1.0)), Math.floor(rnd() * 3)]);
  }
  // unidades de ar-condicionado (com duto em parte delas)
  const nH = Math.max(1, Math.min(7, Math.round(area / 52 + R(-0.6, 0.9))));
  for (let i = 0; i < nH; i++) {
    const rot = rnd() < 0.5 ? 0 : Math.PI / 2;
    const w = R(1.3, 2.3), d = R(0.9, 1.3), h = R(0.85, 1.2), duct = rnd() < 0.65 ? R(1.8, 4.5) : 0;
    const sw = rot ? d : w, sd = rot ? w : d;
    // o duto sai da lateral +x local da unidade (com rot = π/2 o +x local aponta para −z): reserva a faixa inteira
    const ex = duct ? duct + 0.5 : 0;
    const hw = (rot ? sw : sw + ex) / 2, hd = (rot ? sd + ex : sd) / 2;
    const p = place(hw, hd, 0.55);
    if (!p) continue;
    // centro da unidade (a caixa reservada inclui o duto do lado +x / +z)
    const ux = rot ? p.cx : p.cx - ex / 2, uz = rot ? p.cz + ex / 2 : p.cz;
    items.push(['hvac', r2(ux), r2(uz), rot, r2(w), r2(d), r2(h), r2(duct)]);
  }
  // exaustores
  const nV = 1 + Math.floor(rnd() * (tall ? 4 : 3));
  for (let i = 0; i < nV; i++) {
    const r = R(0.18, 0.32), p = place(r + 0.1, r + 0.1, 0.35);
    if (p) items.push(['vent', r2(p.cx), r2(p.cz), 0, r2(r), r2(R(0.5, 1.0)), 0, Math.floor(rnd() * 2)]);
  }
  // claraboias (lajes grandes)
  const nS = area > 360 ? 2 : area > 110 ? 1 : 0;
  for (let i = 0; i < nS; i++) {
    const w = R(1.6, 2.6), d = R(1.4, 2.2), p = place(w / 2, d / 2, 0.5);
    if (p) items.push(['sky', r2(p.cx), r2(p.cz), 0, r2(w), r2(d), r2(R(0.35, 0.55)), 0]);
  }
  // antenas (1, ou 2 em prédio alto): perto de uma borda
  const nA = antennas ?? (tall ? 2 : rnd() < 0.7 ? 1 : 0);
  for (let i = 0; i < nA; i++) {
    const p = place(0.5, 0.5, 0.3);
    if (p) items.push(['mast', r2(p.cx), r2(p.cz), R(0, Math.PI), r2(R(tall ? 3.5 : 2.4, tall ? 6 : 4)), Math.floor(R(2, 4)), pick([0, 1, 1, 2]), Math.floor(rnd() * 3)]);
  }
  return items;
}

/**
 * Põe o equipamento do teto como UMA entidade (uma malha fundida). `topY` = altura do piso do teto (local), `level` = andar do teto.
 * Já com roof:true (some com o telhado) e sem footprint (não vira teto sólido para escalada).
 */
export function addRooftop(B, { seed, W, D, floors, level, topY, slabTop = 0.25, avoid = [], tanks = null, antennas = null, sky = null }) {
  const items = planRooftop({ seed, W, D, floors, avoid, tanks, antennas, sky });
  if (!items.length) return null;
  return B.prop(ROOFTOP_PRIM, 0, topY + slabTop, 0, 0, { name: 'Equipamentos do teto', collider: 'none', level, params: { items, seed: hashSeed(seed) % 100000 }, extra: { roof: true, roofHidden: false, castShadow: true } });
}

// ------------------------------------------------------------------ interiores falsos
/**
 * Põe interiores falsos (engine/fakeInterior.js) em janelas escolhidas. UMA entidade por andar (some com o andar).
 * list: [{ x, z, y, w, h, nx, nz, level? }] em coords locais; nx/nz = normal para fora (eixo, ±1). `depthIn` = recuo do cartão
 * para dentro da parede em relação ao eixo da janela (m). Só dados: a luz acesa é por hash (determinístico, igual para todos).
 */
export function addFakeInteriors(B, list, { seed = 1, depthIn = 0.1 } = {}) {
  const byLevel = new Map();
  for (const it of list) {
    const L = it.level ?? 0;
    if (!byLevel.has(L)) byLevel.set(L, []);
    byLevel.get(L).push(it);
  }
  const made = [];
  for (const [L, arr] of byLevel) {
    const cards = [];
    arr.forEach((it, k) => {
      const rnd = seededRandom(hashSeed(`${seed}|int|${L}|${k}|${r2(it.x)}|${r2(it.z)}`));
      const rw = Math.max(3.0, it.w + 1.0 + rnd() * 1.6), spare = (rw - it.w) * 0.4;
      const roomH = 2.75, floorY = -(Math.max(0.1, (it.sill ?? 0.8) - 0.05));
      cards.push([
        r2(it.x - it.nx * depthIn), r2(it.y + it.h / 2), r2(it.z - it.nz * depthIn), it.nx, it.nz, r2(it.w), r2(it.h),
        Math.floor(rnd() * FAKEINT_VARIANTS), rnd() < (it.litChance ?? 0.5) ? 1 : 0, r2(3.0 + rnd() * 2.2), r2(rw), r2(floorY), roomH, r2((rnd() * 2 - 1) * spare),
      ]);
    });
    if (cards.length) made.push(B.prop(FAKEINT_PRIM, 0, 0, 0, 0, { name: 'Interiores das janelas', collider: 'none', level: L, params: { cards }, extra: { castShadow: false } }));
  }
  return made;
}

/** Janelas externas de andares altos (level ≥ minLevel) já emitidas em B.ents → itens para addFakeInteriors (coords locais). */
export function upperWindows(B, { W, D, minLevel = 1, names = /^Janela/, roofs = null } = {}) {
  const c = B.c ?? 1, s = B.s ?? 0, ox = B.ox ?? 0, oz = B.oz ?? 0, base = B.baseY ?? 0;
  const loc = p => { const dx = p[0] - ox, dz = p[1] - oz; return [dx * c - dz * s, dx * s + dz * c]; };
  // V8 (P17, E7): roofs = retângulos de plan.shape.roofs (contorno em L/H…). Com ele, janela externa = um lado dela cai dentro da união e o outro fora
  // (a normal sai desse teste): cobre também os lados côncavos, voltados para o pátio. Sem roofs, só as 4 faces da caixa (caminho original).
  const inShape = roofs?.length ? (x, z) => roofs.some(q => x > q.x0 + 1e-6 && x < q.x1 - 1e-6 && z > q.z0 + 1e-6 && z < q.z1 - 1e-6) : null;
  const out = [];
  for (const e of B.ents) {
    if (e.kind !== 'window' || (e.level ?? 0) < minLevel || !names.test(e.name || '') || e.state === 'broken' || e.state === 'destroyed') continue;
    const a = loc(e.a), b = loc(e.b), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.5) continue;
    let nx = 0, nz = 0;
    if (inShape) {
      const k = 0.4; // parede ao longo de x → normal em z, e vice-versa (paredes alinhadas aos eixos)
      if (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1])) { if (inShape(mx, mz - k) && !inShape(mx, mz + k)) nz = 1; else if (inShape(mx, mz + k) && !inShape(mx, mz - k)) nz = -1; }
      else if (inShape(mx - k, mz) && !inShape(mx + k, mz)) nx = 1; else if (inShape(mx + k, mz) && !inShape(mx - k, mz)) nx = -1;
      if (!nx && !nz) continue; // não é parede externa
    } else if (Math.abs(mz - D / 2) < 0.05) nz = 1; else if (Math.abs(mz + D / 2) < 0.05) nz = -1;
    else if (Math.abs(mx - W / 2) < 0.05) nx = 1; else if (Math.abs(mx + W / 2) < 0.05) nx = -1;
    else continue; // não é parede externa
    const sill = e.sill ?? 0.9;
    out.push({ x: mx, z: mz, y: (e.bottom ?? 0) - base + sill + 0.04, w: len - 0.12, h: (e.height ?? 1.2) - 0.08, nx, nz, level: e.level ?? 0, sill });
  }
  return out;
}

/**
 * Gancho do gerador: equipamento do teto + interiores falsos (só construções modernas "normais": não cyberpunk, terror nem estilo medieval).
 * Nunca derruba a geração.
 */
export function addBuildingExtras(B, { o = {}, plan = {}, W, D, floors, wallT = 0.25, topY, roofStyle, seed }) {
  try {
    if (o.style !== 'modern' || o.theme === 'cyber' || o.theme === 'horror') return;
    if (roofStyle === 'flat' && plan.rooftop !== false) {
      const rt = plan.rooftop || {};
      addRooftop(B, { seed: `${seed}|${plan.title || ''}`, W, D, floors, level: floors, topY, avoid: rt.avoid || [], tanks: rt.tanks ?? null, antennas: rt.antennas ?? null, sky: rt.sky ?? null });
    }
    if (plan.fakeInterior !== false && floors >= 2) {
      const list = upperWindows(B, { W, D, minLevel: 1, roofs: plan.shape?.roofs ?? null });
      if (list.length) addFakeInteriors(B, list, { seed: `${seed}`, depthIn: Math.max(0.05, wallT / 2 - 0.04) });
    }
  } catch (err) { console.warn('[prédio] extras do teto/janelas', err); }
}
