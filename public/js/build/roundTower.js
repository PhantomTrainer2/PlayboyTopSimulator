// V8 (D2, 5.2b) — TORRE REDONDA REAL. Cilindro de pedra com relevo 3D (cada pedra é uma peça de verdade, não só textura),
// talude na base, seteiras, escada em caracol andável por dentro, parapeito com ameias e bandeira ao vento.
// Estrutura: UMA primitiva 'pack:round-tower' (malha fundida em cache por R/andares/semente: 3 desenhos) + paredes de colisão
// invisíveis (polígono, render:false) + porta + luzes/móveis por andar. Mesmo contrato de retorno do buildTower quadrado
// ({ ents, W, D, H, floors, door, groupId, kind }), então medieval.js continua igual (shape 'round' é o padrão; 'square' = antiga).
// Geometria (eixos: θ = ângulo a partir de +Z para +X; porta em θ = 0; x = r·sinθ, z = r·cosθ):
//   R raio externo; núcleo (tubo) em R−0.3; raio interno r_in = R−0.85; escada entre rs0 = r_in−1.25 e r_in.
//   Cada andar tem 3 m (FLOOR_H); lance = 20 degraus de 0,15 m em 270°; o lance f começa em θ = 90° + 270°·f.
//   A laje do andar f+1 tem um vão (sobre a escada) de θ0+67,5° a θ0+270° (cabeça livre de 1,9 m); resto fechado.
import * as THREE from 'three';
import { Builder, FLOOR_H, r3, linkFire } from '../engine/generators.js';
import { registerPrimitive } from '../engine/primitives.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import { colored, mat, vcol, rng, grp, M, part } from './kit3d.js';
import { uid } from '../core/util.js';

const PI = Math.PI, TAU = PI * 2, DEG = PI / 180;
const STONE = '#d2c8b6', STONE2 = '#b8ad98', STONE3 = '#a39a88', INNER = '#cdc4b2', WOODC = '#5e3c22', WOOD2C = '#4e331d';
const M_STEPS = 20, RISE = FLOOR_H / M_STEPS, SLAB = 0.25, STEP_ARC = 270 * DEG / M_STEPS;
export const SLOT_FROM = 67.5 * DEG, SLOT_TO = 270 * DEG;
const DOOR_W = 1.3, DOOR_H = 2.35;

/** mesmo material de pedra do castelo (chave idêntica: compartilha o programa e a textura procedural em cache) */
const texV = id => mat('castlev:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
const mixc = (a, b, t) => { const A = new THREE.Color(a), B = new THREE.Color(b); return '#' + A.lerp(B, t).getHexString(); };
const tmp = g => { g.userData.temp = true; return g; };

/** Dimensões derivadas do raio e dos andares. */
export function towerDims(R, n) {
  const rIn = R - 0.85, rs0 = rIn - 1.25, yTop = n * FLOOR_H, yPar = yTop + 1.0;
  return { R, n, rIn, rs0, rCore: R - 0.3, yTop, yPar, flights: n };
}
/** Ângulo inicial do lance f e faixa de vão da laje seguinte. */
export const flightStart = f => 90 * DEG + 270 * DEG * f;

// ---------------------------------------------------------------- geometrias
function flipWinding(g) {
  const idx = g.index;
  for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); }
  const nr = g.attributes.normal;
  for (let i = 0; i < nr.count; i++) nr.setXYZ(i, -nr.getX(i), -nr.getY(i), -nr.getZ(i));
}
/** Faixa de cilindro (aberta) de y0 a y1, arco [th0, th0+len]; UV em metros/2 (a textura de pedra não estica). */
export function tube(r, y0, y1, th0, len, inward) {
  const seg = Math.max(2, Math.ceil(len / TAU * 40));
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, seg, 1, true, th0, len);
  g.translate(0, (y0 + y1) / 2, 0);
  const uv = g.attributes.uv, arc = r * len, h = y1 - y0;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * arc / 2, uv.getY(i) * h / 2 + y0 / 2);
  if (inward) flipWinding(g);
  return tmp(g);
}
const phi = th => th - PI / 2;
/** Setor de anel (r0..r1, θ a..b) extrudado para cima: topo em yTop, espessura depth. */
export function sector(r0, r1, a, b, yTop, depth) {
  const s = new THREE.Shape(), pa = phi(a), pb = phi(b);
  s.moveTo(r0 * Math.cos(pa), r0 * Math.sin(pa));
  s.absarc(0, 0, r1, pa, pb, false);
  s.lineTo(r0 * Math.cos(pb), r0 * Math.sin(pb));
  s.absarc(0, 0, r0, pb, pa, true);
  return lay(s, yTop, depth, Math.max(2, Math.ceil((b - a) / (PI / 12))));
}
export function lay(shape, yTop, depth, curve = 24) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: curve });
  g.rotateX(-PI / 2); g.translate(0, yTop - depth, 0);
  return tmp(g);
}
/** Laje: disco de raio R1 menos o vão anular (rs0..R1, de a0 a a1). slot=null = disco inteiro. */
export function slab(R1, rs0, slot, yTop, depth) {
  const s = new THREE.Shape();
  if (!slot) { s.absarc(0, 0, R1, 0, TAU, false); return lay(s, yTop, depth, 40); }
  const [a0, a1] = slot, p0 = phi(a0), p1 = phi(a1);
  s.moveTo(R1 * Math.cos(p1), R1 * Math.sin(p1));
  s.absarc(0, 0, R1, p1, p0 + TAU, false);
  s.lineTo(rs0 * Math.cos(p0), rs0 * Math.sin(p0));
  s.absarc(0, 0, rs0, p0, p1, false);
  s.closePath();
  return lay(s, yTop, depth, 40);
}
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };

// ---------------------------------------------------------------- preenchimentos (dentro do fill de colored())
function fillStone(add, k, D, seed) {
  const { R, n, rIn, rs0, rCore, yTop, yPar } = D, Rn = rng(seed * 7919 + 13);
  const thd = Math.asin(Math.min(0.9, (DOOR_W / 2) / rCore)), thd2 = Math.asin(Math.min(0.9, (DOOR_W / 2 + 0.1) / (R + 0.3)));
  // núcleo: tubo externo (com vão da porta), tubo interno (claro) e verga acima da porta
  add(tube(rCore, 0, yPar, thd, TAU - 2 * thd, false), STONE3);
  add(tube(rCore, DOOR_H, yPar, -thd, 2 * thd, false), STONE3);
  add(tube(rIn, 0, yPar, thd, TAU - 2 * thd, true), INNER);
  add(tube(rIn, DOOR_H, yPar, -thd, 2 * thd, true), INNER);
  // talude da base (aberto no vão da porta)
  add(tmp((() => { const g = new THREE.CylinderGeometry(R - 0.02, R + 0.45, 1.0, 40, 1, true, thd2, TAU - 2 * thd2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * R * 3, uv.getY(i) * 0.5); g.translate(0, 0.5, 0); return g; })()), STONE2);
  // cordão de pedra no alto do talude. V9 (3.1): ANEL aberto na porta (era um disco fechado que cortava o térreo a 1,1 m do chão)
  add(sector(rCore - 0.05, R + 0.06, thd2, TAU - thd2, 1.12, 0.16), STONE);
  // piso do térreo (laje de pedra) e soleira
  add(slab(rIn + 0.1, 0, null, 0.08, 0.2), '#a79f8e');
  k.box(DOOR_W + 0.2, 0.1, R - rIn + 0.55, STONE2, 0, 0, (R + rIn) / 2 + 0.15);
  // portal: ombreiras e verga em pedra
  const Rm = (R + rIn) / 2 - 0.05, depth = R - rIn + 0.1;
  for (const s of [-1, 1]) k.box(0.26, DOOR_H + 0.05, depth, STONE, s * (DOOR_W / 2 + 0.13), 0, Rm);
  k.box(DOOR_W + 0.78, 0.38, depth, STONE, 0, DOOR_H, Rm);
  // seteiras: 3 por andar, giradas a cada andar (longe da porta no térreo)
  const slits = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
    let th = ((100 + i * 57 + j * 120) % 360) * DEG;
    if (i === 0 && Math.abs(angDiff(th, 0)) < 28 * DEG) th += 40 * DEG;
    slits.push({ th, y0: i * FLOOR_H + 1.25, y1: i * FLOOR_H + 2.15 });
  }
  // pedras: fiadas de ~0,3 m, deslocadas meia pedra, com pequenas variações de recuo, cor e altura (relevo real)
  const hcs = [0.42, 0.48, 0.38, 0.45];
  let y = 1.0, c = 0;
  while (y + 0.26 < yPar) {
    const hc = Math.min(hcs[c % 4], yPar - y), ring = Math.abs(((y + hc / 2) % FLOOR_H)) < 0.2 && y > 1.2;   // cinta de pedra sob cada laje
    const nc = Math.round(TAU * (R - 0.15) / 0.86), off = (c % 2) * 0.5, bw = TAU * (R - 0.1) / nc;
    for (let j = 0; j < nc; j++) {
      const th = (j + off) / nc * TAU, x = Math.sin(th), z = Math.cos(th);
      if (z > 0 && Math.abs(R * x) < DOOR_W / 2 + 0.5 && y < DOOR_H + 0.55) continue;
      let cut = false;
      for (const s of slits) if (y + hc > s.y0 && y < s.y1 && Math.abs(angDiff(th, s.th)) * R < 0.17 + bw / 2) { cut = true; break; }
      if (cut) continue;
      const prot = (Rn() - 0.5) * 0.07 + (ring ? 0.07 : 0), dep = 0.34;
      const col = Rn() < 0.1 ? mixc(STONE, '#5a5246', 0.35 + Rn() * 0.2) : Rn() < 0.1 ? mixc(STONE, '#e8e0d0', 0.25) : mixc(STONE, Rn() < 0.5 ? '#7a7264' : '#d8d0c0', Rn() * 0.28);
      const rr = R - dep / 2 + prot;
      k.box(bw * 0.93, hc * 0.9, dep, col, rr * x, y, rr * z, th, 0, 0, [0, 1, 3, 5]);
    }
    y += hc; c++;
  }
  // seteiras: fenda escura no núcleo
  for (const s of slits) { const r = rCore + 0.02; k.box(0.17, s.y1 - s.y0, 0.1, '#0e0c0a', r * Math.sin(s.th), s.y0, r * Math.cos(s.th), s.th); }
  // mísulas (corbels) sob o parapeito, ameias no alto
  const nm = Math.max(8, Math.round(TAU * R / 1.5));
  for (let j = 0; j < nm * 2; j++) { const th = (j + 0.5) / (nm * 2) * TAU, r = R + 0.1; k.box(0.34, 0.36, 0.34, STONE2, r * Math.sin(th), yTop - 0.38, r * Math.cos(th), th); }
  // cordão da laje de cima. V9 (3.1): ANEL (o disco fechado tapava o vão da escada e enterrava 12 cm os pés de quem está no terraço)
  for (let q = 0; q < 2; q++) add(sector(rCore - 0.05, R + 0.17, q * PI, (q + 1) * PI, yTop + 0.12, 0.16), STONE2);
  // (as ameias agora são do coroamento: primitiva 'pack:round-tower-roof', a entidade `roof` da torre)
}
/** V8: degraus de pedra (setores) de UM lance — primitiva própria ('pack:round-tower-flight') para o lance ser uma entidade `stairs`. */
export function fillFlight(add, D, f, seed) {
  const { rIn, rs0 } = D, Rn = rng(seed * 7919 + f * 131 + 5);
  for (let q = 0; q < M_STEPS; q++) {
    const a = flightStart(f) + q * STEP_ARC, top = f * FLOOR_H + (q + 1) * RISE;
    add(sector(rs0 - 0.02, rIn + 0.12, a, a + STEP_ARC + 0.025, top, 0.34), mixc('#c4baa8', Rn() < 0.5 ? '#8a8272' : '#e6dece', Rn() * 0.25));
  }
}
function fillPlanks(add, k, D, seed) {
  const { rIn, rs0, n } = D, R1 = rIn + 0.12;
  for (let i = 1; i <= n; i++) {
    const a0 = flightStart(i - 1) + SLOT_FROM, a1 = flightStart(i - 1) + SLOT_TO;
    add(slab(R1, rs0, [a0, a1], i * FLOOR_H, SLAB), i === n ? '#8a7a66' : '#a8885a');
  }
}
function fillWood(add, k, D) {
  const { rIn, rs0, n } = D;
  // balaustrada do vão (a cada laje) e do corrimão interno da escada (postes + corrimões)
  const post = (x, y, z, h = 0.95) => k.box(0.07, h, 0.07, WOODC, x, y, z);
  const rail = (a, ya, b, yb, r = 0.028) => k.rod([a[0], ya, a[1]], [b[0], yb, b[1]], r, WOOD2C, 5);
  for (let i = 1; i <= n; i++) {
    const a0 = flightStart(i - 1) + SLOT_FROM, a1 = flightStart(i - 1) + SLOT_TO, len = (a1 - a0) * rs0, m = Math.max(2, Math.ceil(len / 0.6));
    let prev = null;
    for (let j = 0; j <= m; j++) { const th = a0 + (a1 - a0) * j / m, p = [rs0 * Math.sin(th), rs0 * Math.cos(th)]; post(p[0], i * FLOOR_H, p[1]); if (prev) { rail(prev, i * FLOOR_H + 0.95, p, i * FLOOR_H + 0.95); rail(prev, i * FLOOR_H + 0.5, p, i * FLOOR_H + 0.5); } prev = p; }
  }
  for (let f = 0; f < n; f++) {
    let prev = null;
    for (let q = 0; q < M_STEPS; q += 2) {
      const th = flightStart(f) + (q + 0.5) * STEP_ARC, r = rs0 + 0.05, y = f * FLOOR_H + (q + 1) * RISE, p = [r * Math.sin(th), r * Math.cos(th)];
      post(p[0], y, p[1], 0.95);
      if (prev) rail(prev.p, prev.y + 0.95, p, y + 0.95);
      prev = { p, y };
    }
  }
  // porta: lintel de madeira sobre a verga (a folha vem da entidade 'door')
  k.box(DOOR_W + 0.6, 0.12, 0.2, WOOD2C, 0, DOOR_H + 0.38, (D.R + D.rIn) / 2 + 0.3);
}

// ---------------------------------------------------------------- primitiva
const hex = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#7a1420');
registerPrimitive('pack:round-tower', {
  label: 'Torre redonda (entrável)', category: 'Torres', icon: '🏰', hidden: true, collider: 'none', surface: 'stone',
  defaults: { R: 4, n: 2, seed: 1, flag: '#7a1420' },
  build(p) {
    const R = Math.max(2.6, Math.min(7, +p.R || 4)), n = Math.max(1, Math.min(4, p.n | 0 || 2)), seed = (p.seed | 0) || 1;
    const D = towerDims(R, n), flag = hex(p.flag);
    const g = grp();
    M(g, colored(`rt:${R}:${n}:${seed}`, (add, k) => fillStone(add, k, D, seed)), texV('stone'));
    M(g, colored(`rtp:${R}:${n}`, (add, k) => fillPlanks(add, k, D, seed)), texV('planks'));
    M(g, colored(`rtw:${R}:${n}`, (add, k) => fillWood(add, k, D)), vcol(0.85, 0));
    // bandeira ao vento: mastro fixo + 4 painéis articulados animados por tick (sem alocação por quadro)
    const poleAng = 225 * DEG, px = (R - 0.9) * Math.sin(poleAng), pz = (R - 0.9) * Math.cos(poleAng), py = D.yTop;
    M(g, colored(`rtm:${R}:${n}`, (add, k) => k.rod([px, py, pz], [px, py + 3.6, pz], 0.045, '#3a3a3a', 6)), vcol(0.6, 0.3));
    const panel = colored(`rtf:${flag}`, (add, k) => { k.box(0.34, 0.62, 0.025, flag, 0.17, -0.31, 0); k.box(0.34, 0.09, 0.03, '#d8a93c', 0.17, -0.5, 0); });
    const fm = vcol(0.9, 0), pivots = [];
    let parent = new THREE.Group(); parent.position.set(px, py + 3.5, pz); g.add(parent);
    for (let j = 0; j < 4; j++) {
      const m = M(null, panel, fm, 0, 0, 0); m.userData.part = true; part(m);
      const pv = new THREE.Group(); pv.userData.part = true; pv.add(m);
      if (j) pv.position.set(0.34, 0, 0);
      parent.add(pv); parent = pv; pivots.push(pv);
    }
    g.userData.animated = true;
    const base = pivots[0].parent;
    const tick = (dt, t) => {
      base.rotation.y = 0.35 + Math.sin(t * 0.7) * 0.12;
      for (let j = 0; j < 4; j++) pivots[j].rotation.y = Math.sin(t * 2.4 + j * 0.9) * (0.22 + j * 0.05);
    };
    return { object: g, tick };
  },
});

// V8: UM lance da escada em caracol (20 degraus). É uma entidade `stairs` (extra.stairs.helix) para o menu "Subir/Descer", o
// duplo clique e o andar do token continuarem funcionando; a malha é o chão (o token anda por ela como antes).
registerPrimitive('pack:round-tower-flight', {
  label: 'Lance da escada em caracol', category: 'Torres', icon: '🪜', hidden: true, collider: 'none', surface: 'stone',
  defaults: { R: 4, n: 2, f: 0, seed: 1 },
  build(p) {
    const R = Math.max(2.6, Math.min(7, +p.R || 4)), n = Math.max(1, Math.min(4, p.n | 0 || 2)), f = Math.max(0, p.f | 0), seed = (p.seed | 0) || 1;
    const D = towerDims(R, n), g = grp();
    M(g, colored(`rts:${R}:${n}:${f}:${seed}`, add => fillFlight(add, D, f, seed)), texV('stone'));
    return g;
  },
});
// V8: coroamento da torre = entidade `roof` (como o telhado da quadrada: pegada, LOD da cidade, capina da grama, teto/temperatura, some ao entrar):
// ameias do parapeito + (opcional, cone:true) cobertura cônica de ardósia vermelha sobre o parapeito
registerPrimitive('pack:round-tower-roof', {
  label: 'Coroamento / telhado da torre redonda', category: 'Torres', icon: '🏰', hidden: true, collider: 'none', surface: 'tile',
  defaults: { R: 4, n: 2, seed: 1, cone: false },
  build(p) {
    const R = Math.max(2.6, Math.min(7, +p.R || 4)), n = Math.max(1, Math.min(4, p.n | 0 || 2)), seed = (p.seed | 0) || 1, D = towerDims(R, n), g = grp();
    // coordenadas locais: y = 0 é o nível do terraço (a entidade fica em baseY + n·3); o parapeito sobe 1 m
    const yp = D.yPar - D.yTop, Rn = rng(seed * 7919 + 99), nm = Math.max(8, Math.round(TAU * R / 1.5));
    M(g, colored(`rtc:${R}:${n}:${seed}`, (add, k) => { for (let j = 0; j < nm; j++) { const th = (j + 0.25) / nm * TAU, r = R - 0.24; k.box(0.82, 0.62, 0.48, mixc(STONE, '#d8d0c0', Rn() * 0.2), r * Math.sin(th), yp, r * Math.cos(th), th); } }), texV('stone'));
    if (p.cone) M(g, colored(`rtr:${R}:${n}`, (add, k) => { k.cone(R * 1.18, R * 1.05, '#7a2a24', 0, yp + 1.7, 0, 24); for (const th of [0, 1, 2, 3, 4, 5].map(i => i * PI / 3 + 0.3)) k.box(0.3, 1.7, 0.3, WOODC, (R - 0.5) * Math.sin(th), yp, (R - 0.5) * Math.cos(th)); }), vcol(0.8, 0));
    return g;
  },
});

// ---------------------------------------------------------------- entidades
/** Tamanho (diâmetro) da torre → raio externo. */
const radiusFor = W => Math.max(3.0, W / 2);

/** Baú com itens (mesmo padrão do towers.js). */
function chestOf(B, x, y, z, rot, level, name, items, ctx) {
  if (ctx.loot === false && !ctx.chests) return null;
  return B.prop('chest', x, y, z, rot, { name, level, extra: { interact: { type: 'chest', state: 'closed', items: items.map(([nm, icon, qty, d]) => ({ id: uid('it'), name: nm, icon, qty, description: d })) } } });
}

/**
 * Torre redonda pronta (mesmas opções do buildTower: kind, size, floors, seed, origin, facing, banner, groupId, furnish,
 * locked, people, loot, chests, baseY + roof:'cone' opcional).
 */
export function buildRoundTower(o, H) {
  const { TOWER_KINDS, fuseDecor } = H, maxF = Math.min(3, H.maxFloors ?? 2);   // V8: mesmo teto de andares do quadrado (TOWER_MAX_FLOORS); a escada em espiral foi testada até 3
  const kind = TOWER_KINDS[o.kind] ? o.kind : 'vigia';
  const SIDE = { small: 7, medium: 8, large: 9 };
  const W = typeof o.size === 'number' ? o.size : (SIDE[o.size] ?? 8);
  const R = radiusFor(W), n = Math.max(2, Math.min(maxF, o.floors ?? 2));
  const D = towerDims(R, n);
  const groupId = o.groupId || uid('torre-');
  const seedNum = [...String(o.seed ?? 'torre')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7) >>> 0 || 1;
  // V8: a porta da torre quadrada ficava deslocada na face (1,05 a 2,55 m do eixo, para o lado −x), fora do eixo; a redonda gira o conjunto (porta, escada,
  // mobília) para a porta cair a 1,5 m do eixo (num canto de castelo, no eixo ela abriria contra a muralha de 1,4 m; um ângulo maior jogaria a saída
  // para fora da plataforma). A pegada continua só com o `facing`.
  const dOff = Math.asin(Math.max(-0.9, Math.min(0.9, -1.5 / (R - 0.55)))) / DEG, f0 = (o.facing ?? 0) * DEG, org = o.origin || [0, 0];
  const B = new Builder({ groupId, origin: org, rotation: (o.facing ?? 0) + dOff, baseY: o.baseY || 0, theme: 'medieval' });
  const banner = o.banner || '#7a1420', ctx = { loot: o.loot, chests: o.chests };
  // 1) casco (primitiva) — sem colisão própria: as paredes invisíveis abaixo seguram os tokens
  const shell = B.prop('pack:round-tower', 0, 0, 0, 0, { name: 'Torre redonda', collider: 'none', level: 0, params: { R, n, seed: seedNum % 100000, flag: banner }, surface: 'stone', extra: { noCompanions: true, lodKeep: true } });
  // (a pegada fica na entidade `roof` mais abaixo, como a do telhado da torre quadrada)
  // V8: um lance da espiral = uma entidade `stairs` (menu Subir/Descer, duplo clique, andar do token); helix = pontos pela espiral (levels.js)
  const rm = (D.rs0 + D.rIn) / 2;
  for (let f = 0; f < n; f++) {
    const a0 = flightStart(f), a1 = a0 + 270 * DEG, y0 = f === 0 ? 0.08 : f * FLOOR_H, y1 = (f + 1) * FLOOR_H;
    B.prop('pack:round-tower-flight', 0, 0, 0, 0, {
      name: 'Escada em caracol', collider: 'none', level: f, surface: 'stone', params: { R, n, f, seed: seedNum % 100000, w: 1.2, length: 4.5, height: r3(y1 - y0) },
      extra: { noCompanions: true, stairs: { fromLevel: f, toLevel: f + 1, bottom: B.V(rm * Math.sin(a0), y0, rm * Math.cos(a0)), top: B.V(rm * Math.sin(a1), y1, rm * Math.cos(a1)), helix: { rm: r3(rm), a0: r3(a0), sweep: r3(a1 - a0), y0: r3(y0), y1: r3(y1) } } },
    });
  }
  // V8: entidade `roof` SEMPRE (como o telhado da quadrada): leva a pegada IGUAL à da quadrada (quadrado de lado W + 0,5 de folga, em caixa alinhada
  // aos eixos: o gerador da cidade reserva `footprint` + folga e o relevo faz o platô com ela; mesma pegada = mesmas casas e mesmo RNG fora das
  // torres). O LOD da cidade, a capina da grama, o teto/temperatura e o "esconder telhado" dependem de `roof` + `footprint`. Fica no terraço (n·3 m):
  // token acima dele está EM CIMA da torre. Padrão = ameias abertas; roof:'cone' soma a cobertura cônica.
  { const hw = W / 2 + 0.5, topY = n * FLOOR_H, pts = [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]].map(([x, z]) => [r3((org[0] || 0) + x * Math.cos(f0) + z * Math.sin(f0)), r3((org[1] || 0) - x * Math.sin(f0) + z * Math.cos(f0))]), cone = o.roof === 'cone';
    const rf = B.prop('pack:round-tower-roof', 0, topY, 0, 0, { name: 'Telhado', collider: 'none', level: n, surface: cone ? 'tile' : 'stone', params: { R, n, seed: seedNum % 100000, cone }, extra: { roof: true, roofHidden: false, noCompanions: true } });
    rf.footprint = { minX: r3(Math.min(...pts.map(q => q[0]))), maxX: r3(Math.max(...pts.map(q => q[0]))), minZ: r3(Math.min(...pts.map(q => q[1]))), maxZ: r3(Math.max(...pts.map(q => q[1]))), bottom: r3(B.baseY), top: r3(B.baseY + topY + Math.max(1.2, Math.min(3.6, W * 0.38))) }; }
  // 2) colisão: polígono de paredes invisíveis (a aresta 0, no +Z, vira a porta)
  const Rc = D.R - 0.5, N = Math.max(12, Math.floor(PI / Math.asin(Math.min(0.99, 0.6 / Rc))));
  const V = j => { const th = (-PI / N) + j * TAU / N; return [Rc * Math.sin(th), Rc * Math.cos(th)]; };
  const hTot = D.yPar;
  for (let j = 0; j < N; j++) {
    if (j === 0) { B.wall(V(0), V(1), { name: 'Verga da torre', bottom: DOOR_H, height: hTot - DOOR_H, thickness: 0.5, render: false, material: 'stone' }); continue; }
    B.wall(V(j), V((j + 1) % N), { name: 'Muro da torre', bottom: 0, height: hTot, thickness: 0.5, render: false, material: 'stone', color: '#b4ab9c' });
  }
  const door = B.door(V(0), V(1), { name: o.locked ? 'Porta da prisão' : 'Porta da torre', height: 2.2, state: o.locked ? 'locked' : 'closed', color: '#5a3a1a' });
  door.lodKeep = true;   // a porta fica na fachada (o retângulo da pegada a pegaria como interior e o LOD da cidade a tiraria de longe: vão vazio)
  // 3) luzes (uma real por andar) e mobília por andar
  const ang = (d, r) => [r * Math.sin(d * DEG), r * Math.cos(d * DEG)];
  const faceC = (x, z) => Math.atan2(-x, -z);
  const y0 = lv => (lv === 0 ? 0.08 : lv * FLOOR_H);
  const ringR = D.rIn - 0.5;
  /** item encostado na parede (ângulo em graus, ring) voltado ao centro */
  const wallItem = (id, deg, lv, op = {}) => { const [x, z] = ang(deg, op.r ?? ringR); return B.item(id, x, y0(lv), z, faceC(x, z) + (op.rot || 0), { level: lv, ...(op.o || {}) }); };
  const centerItem = (id, lv, x = 0, z = 0, rot = 0, op = {}) => B.item(id, x, y0(lv), z, rot, { level: lv, ...op });
  const sec = lv => { const f = lv - 1, s = (flightStart(f) + SLOT_TO) / DEG; return s; };   // início (°) da parte fechada da laje do andar lv (lv >= 1)
  const free = (lv, pct) => sec(lv) + 8 + (157.5 - 16) * pct / 100;   // ângulo (°) dentro da faixa fechada da laje do andar lv
  // pessoa com ficha: coordenadas de MUNDO (origem/rotação da torre aplicadas)
  const person = (x, z, y, op) => { if (!o.people) return null; const [wx, wz] = B.P(x, z); return o.people(wx, y + (o.baseY || 0), wz, op); };
  for (let lv = 0; lv < n; lv++) B.light(0, y0(lv) + 2.4, 0, { kelvin: 1900, intensity: 4.5, distance: 9, animation: 'flicker', level: lv, name: 'Luz da torre' });
  const furn = o.furnish !== false;
  if (furn) {
    if (kind === 'vigia') {
      centerItem('table-long', 0, 0, 0.2, 0); centerItem('stool', 0, -0.7, 1.0, 0, { }); centerItem('stool', 0, 0.7, 1.0, 0, { }); centerItem('rug', 0, 0, 0.2, 0);
      wallItem('weapon-rack', 25, 0); wallItem('barrel-wine', 62, 0, { r: ringR - 0.1 });
      { const [x, z] = ang(45, ringR); chestOf(B, x, y0(0), z, faceC(x, z), 0, 'Baú da guarita', [['Cordas', '🪢', 2, 'Corda de cânhamo.'], ['Tocha', '🔥', 4, 'Para a parede.'], ['Pão', '🍞', 3, '']], ctx); }
      wallItem('armor-stand', free(1, 20), 1); wallItem('armor-stand', free(1, 55), 1); wallItem('weapon-rack', free(1, 90), 1);
      { const [x, z] = ang(free(1, 100), ringR); chestOf(B, x, y0(1), z, faceC(x, z), 1, 'Baú de armas', [['Espada curta', '🗡️', 1, 'Aço bem afiado.'], ['Escudo de madeira', '🛡️', 1, ''], ['Flechas', '🏹', 20, 'Aljava cheia.']], ctx); }
      centerItem('rug', 1, 0, 0, 0);
    } else if (kind === 'mago') {
      const c = B.item('cauldron', ...(() => { const [x, z] = ang(40, ringR - 0.1); return [x, y0(0), z, faceC(x, z)]; })(), { level: 0 });
      if (c && o.loot !== false) { const [x, z] = ang(40, ringR - 0.1); B.emitter(x, y0(0) + 0.9, z, { size: [0.4, 0.5, 0.4], intensity: 0.45, color: '#7dff9a', level: 0, name: 'Vapor do caldeirão' }); }
      wallItem('bookshelf-old', 75, 0); wallItem('candelabra', 18, 0, { r: ringR - 0.2 }); centerItem('table-long', 0, 0, 0.3, PI / 2); centerItem('stool', 0, -0.9, 0.3, 0);
      centerItem('globe', 0, 0.2, 0.3, 0, {});
      { const [x, z] = ang(52, ringR); chestOf(B, x, y0(0), z, faceC(x, z), 0, 'Baú do mago', [['Poção de cura', '🧪', 2, 'Cura 2d4 + 2 PV.'], ['Pergaminho', '📜', 1, 'Escrita antiga.'], ['Tinta', '🖋️', 1, '']], ctx); }
      wallItem('library-shelf', free(1, 25), 1); wallItem('library-shelf', free(1, 70), 1); centerItem('reading-table', 1, 0, 0.2, 0); centerItem('chair-wood', 1, 0, 1.0, PI);
      { const [x, z] = ang(free(1, 100), ringR); chestOf(B, x, y0(1), z, faceC(x, z), 1, 'Baú da biblioteca', [['Livro raro', '📖', 1, 'Capa de couro.']], ctx); }
    } else {
      // prisão: térreo com cela improvisada (palha, ossos, banco); prisioneiro se houver quem gere pessoas
      wallItem('hay-bale', 55, 0); wallItem('bench-wood', 25, 0, { r: ringR - 0.1 });
      if (!(o.people && person(...ang(70, ringR - 1.2), y0(0), { role: 'prisoner', name: 'Prisioneiro', facing: 0, level: 0 }))) centerItem('bones', 0, -0.6, 0.6, 0);
      { const [x, z] = ang(40, ringR); chestOf(B, x, y0(0), z, faceC(x, z), 0, 'Baú do carcereiro', [['Pão de cevada', '🍞', 3, ''], ['Moedas de cobre', '🪙', 12, 'Dinheiro do carcereiro.'], ['Algemas de reserva', '⛓️', 1, 'Ferro velho.']], ctx); }
      centerItem('bed-medieval', 1, 0, 0.1, 0); centerItem('barrel-wine', 1, 1.3, -0.5, 0);   // V8: cama e barril têm colisão real: no centro, longe da escada que sobe rente à parede
      { const [x, z] = ang(free(1, 100), ringR); chestOf(B, x, y0(1), z, faceC(x, z), 1, 'Baú do dormitório', [['Roupa de lã', '🧥', 2, ''], ['Moedas de prata', '🪙', 35, 'Economias do guarda.']], ctx); }
    }
    // V8: ambientação comum (tochas nas paredes de cada andar, saco no térreo, tapeçaria no andar de cima): a torre quadrada tinha > 20 itens por andar
    for (let lv = 0; lv < n; lv++) { wallItem('torch-wall', lv === 0 ? 20 : free(lv, 12), lv, { r: ringR + 0.42 }); wallItem('torch-wall', lv === 0 ? 112 : free(lv, 96), lv, { r: ringR + 0.42 }); }
    wallItem('sack', 66, 0, { r: ringR - 0.1 });
    wallItem('tapestry', free(1, 40), 1, { r: ringR + 0.45, o: { params: { color: banner } } });
    if (n >= 3) { centerItem('rug', 2, 0, 0, 0); centerItem('bed-medieval', 2, 0, 0.1, 0); wallItem('chest-drawers-old', free(2, 58), 2); }
    // topo: bacia de sinal com luz (e fogo se não for torre de muralha sem saque), guarda se houver quem gere pessoas
    const [bx, bz] = ang(sec(n) + 40, D.rIn - 0.8);
    const br = B.item('brazier', bx, y0(n), bz, 0, { level: n });
    // (torres pequenas, W < 8: só o braseiro, sem a luz de verdade — a quadrada também não tinha a bacia acesa nas de canto)
    if (br && W >= 8) { const lt = B.light(bx, y0(n) + 1.3, bz, { kelvin: 1800, intensity: 3.5, distance: 8, animation: 'flicker', level: n, name: 'Bacia de sinal' }); if (o.loot !== false) { const em = B.emitter(bx, y0(n) + 0.95, bz, { size: [0.4, 0.6, 0.4], intensity: 0.55, level: n, name: 'Fogo do sinal' }); linkFire(br, lt, em); } }
    if (o.people) { const [gx, gz] = ang(sec(n) + 95, D.rIn - 1.0); person(gx, gz, y0(n), { role: 'guard', dress: 'guard', name: 'Vigia da torre', facing: PI, force: true, level: n }); }
  }
  const ents = fuseDecor(B.ents, groupId);
  // V8: o terraço é aberto (a quadrada tinha telhado por cima): o braseiro e a luz dele ficam à vista de fora e não podem sumir com o LOD da cidade (`cityLod` esconde o interior de longe)
  for (const e of ents) if ((e.level ?? 0) >= n && !e.roof) e.lodKeep = true;
  return { ents, W: R * 2, D: R * 2, H: D.yPar + 1.2, floors: n, door, groupId, kind, shape: 'round', R, terraceY: y0(n) }; // V9 (3.1): piso do terraço
}
