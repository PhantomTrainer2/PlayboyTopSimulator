// V8 (W, 8.1) — MUNDO-FORTALEZA GÓTICO EM GUERRA (tipo de mapa 'war-fortress'). Ruínas monumentais de uma basílica gótica de pedra escura
// fundidas a bunkers de concreto armado, trincheiras com estrados de madeira e parapeitos de sacos de areia, arame farpado, passarelas
// metálicas enferrujadas, estátuas gigantes de cavaleiros, colunas quebradas, vitrais estilhaçados, blindados destruídos, braseiros e
// holofotes industriais, crateras fumegantes, céu coberto de fumaça com cinzas caindo e névoa azul fria contra incêndios laranja.
// Mesmo padrão de warMaps.js (dados puros + Builder/Occupancy; tropas pelo mesmo createArmies; nenhum Math.random). Peças em build/warGothicAssets.js.
// 'war' (themeWar.js) e war_cidade/industrial/deserto (warMaps.js) não são tocados.
import {
  registerMapType, r3, bySize, terrainEntity, Builder, Occupancy, linkFire, distToPoly, PACK_FOOTPRINTS as PACK,
} from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { warRoleRecipe } from './themeWar.js';
import { WAR_CREATURE_PRESETS, warCreatureToken } from './warCreatures.js';
import { WAR_LAYOUTS } from '../characters/warFactions.js';
import { createArmies } from './warFactionsMap.js';
import { basilicaPlan } from './warGothicAssets.js'; // registra as peças 'pack:wf-*'
import './church.js';        // banco e altar de igreja
import './assetsFire.js';    // fogueira, braseiro
import './assetsSilent.js';  // barricadas, monte de terra
import './cyberBlockAssets.js'; // escombros (cy-rubble)

const PI = Math.PI;
/** Fundo da trincheira em relação ao terreno plano (m): medido no navegador (8 repetições de 'lower', raio 1,5). */
export const TRENCH_FLOOR = -0.82;   // medido no navegador (x5_w_fortress floor): fundo real da trincheira = -0,74 m; o estrado (0,117 m de altura) fica ~0,04 m acima do chão

const ACT = { soldier: 'war_fire', sergeant: 'war_fire', sniper: 'war_fire', heavy: 'war_reload', officer: 'club_guard', medic: 'clin_wait', beast: 'club_guard' };
const NAMES = {
  soldier: ['Soldado Vance', 'Cabo Rhoa', 'Soldado Kade', 'Soldado Mira', 'Cabo Dorn'], sergeant: ['Sargento Hale', 'Sargento Oren'], sniper: ['Atiradora Ilse', 'Atirador Kell'],
  heavy: ['Pesado Gorm'], medic: ['Médica Yara', 'Médico Tobin'], officer: ['Oficial Ardan', 'Capitã Veyl'], beast: ['Criatura da Cratera', 'Bestial de Trincheira', 'Predador de Ferro'],
};

/** Gerador. o: { size, seed, layout }; R: rng do mapa. */
function genFortress(o, R) {
  const size = bySize(o, [64, 84, 104]), half = size / 2, k = size / 84, n = c => Math.max(1, Math.round(c * k));
  const AR = createArmies(o); // null no formato clássico (tropas de ordem); senão as facções do conflito
  const S0 = R.int(1, 90000);
  const B = new Builder({ groupId: null, theme: 'modern' });
  const occ = new Occupancy();
  const ops = [{ op: 'fill', layer: 'dirt' }];
  const P2 = (x, z) => [r3(x), r3(z)];

  // ---- layout: basílica ao norte (fachada voltada para a linha de frente ao sul), trincheiras A (nossa) e B (inimiga) em E–O
  const W = Math.round(17 * k), L = Math.round(34 * k), facadeZ = r3(-0.05 * size), bz = r3(facadeZ - L / 2);
  const plan = basilicaPlan({ W, L, seed: S0 });
  const zTA = r3(size * 0.09), zTB = r3(size * 0.36);
  const trench = (z, wob) => [[-half + 8, z], [-half * 0.45, z + R.range(-wob, wob)], [0, z], [half * 0.45, z + R.range(-wob, wob)], [half - 8, z]].map(([x, zz]) => P2(x, zz));
  const trA = trench(zTA, 0.9), trB = trench(zTB, 0.9);
  const comm = [-1, 1].map(s => [P2(s * size * 0.34, zTA - 1.0), P2(s * size * 0.34, zTA - size * 0.10), P2(s * size * 0.31, zTA - size * 0.19)]);
  const trenches = [trA, trB, ...comm];
  const nearTrench = (x, z, m = 3.4) => trenches.some(t => distToPoly(x, z, t) < m);
  const box = (cx, cz, w, d, rot = 0, pad = 0) => { const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)), hw = (w * c + d * s) / 2 + pad, hd = (w * s + d * c) / 2 + pad; return { x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd }; };
  const reserve = (cx, cz, w, d, rot = 0, pad = 0) => { const b = box(cx, cz, w, d, rot, pad); if (!occ.free(b)) return false; occ.add(b); return true; };
  const free = (cx, cz, hw, hd = hw) => occ.free({ x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd });
  const ok = (x, z, hw = 0.8) => Math.abs(x) < half - 4 && Math.abs(z) < half - 4 && !nearTrench(x, z) && free(x, z, hw);
  const spot = (zMin, zMax, hw = 0.8, tries = 50) => { for (let i = 0; i < tries; i++) { const x = R.range(-half + 6, half - 6), z = R.range(zMin, zMax); if (ok(x, z, hw)) return P2(x, z); } return null; };

  // passarelas: posições fixas sobre as trincheiras (reservadas já, antes das crateras e das demais peças)
  const zAt = (t, x) => { for (let i = 1; i < t.length; i++) if (x >= t[i - 1][0] && x <= t[i][0]) { const u = (x - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * u; } return t[0][1]; };
  const walkSpots = [[r3(-size * 0.27), r3(zAt(trA, -size * 0.27)), 'Passarela da trincheira (nossa linha)'], [r3(size * 0.2), r3(zAt(trB, size * 0.2)), 'Passarela da trincheira (linha inimiga)']];
  for (const [x, tz] of walkSpots) reserve(x, tz, 3.4, 9 + 2 * 4.4 + 1);
  // reservas fixas: basílica (com torres e contrafortes)
  reserve(0, bz, W + 4, L + 2);
  // faixa de cada trecho de trincheira (fundo + parapeitos das duas bordas): nada mais nasce nela
  for (const t of trenches) for (let i = 1; i < t.length; i++) { const dx = t[i][0] - t[i - 1][0], dz = t[i][1] - t[i - 1][1]; occ.add(box((t[i][0] + t[i - 1][0]) / 2, (t[i][1] + t[i - 1][1]) / 2, Math.hypot(dx, dz), 4.8, Math.atan2(dz, dx))); }
  // arame farpado: duas cinturas no campo aberto, planejadas e reservadas cedo (antes das crateras e das demais peças); vãos nas passarelas
  const wireRuns = [];
  for (const [bz0, dbl] of [[zTA + 5.6, true], [zTB - 5.6, false]]) {
    const step = 6.4, runs = Math.floor((size - 12) / step);
    for (let q = 0; q < runs; q++) {
      const x = r3(-half + 6 + step * (q + 0.5)), z = r3(bz0 + R.range(-0.5, 0.5)), rot = r3(R.range(-0.08, 0.08));
      if (q % 4 === 3 || Math.abs(x) < 2.6) continue;                                   // vãos de passagem
      if (!reserve(x, z, 6.2, 1.8, rot)) continue;                                        // passarela, bunker etc. no caminho: sem arame
      wireRuns.push({ x, z, rot, dbl, seed: S0 + q });
    }
  }
  // blindados destruídos no campo aberto (planejados já, antes do arame e das crateras)
  const wreckSpecs = [];
  for (let q = 0, c = 0, want = n(4); q < 600 && c < want; q++) {
    const x = R.range(-half + 8, half - 8), z = R.range(zTA + 4, q > 150 ? zTB + 9 : zTB + 3), rot = R.range(0, 6.28), kind = c % 3 === 1 ? 'apc' : 'tank';
    if (Math.abs(x) < (z > zTB + 1 ? 7 : 3) || nearTrench(x, z, 3.8) || !reserve(x, z, 4.2, 6.8, rot)) continue;
    wreckSpecs.push({ x, z, rot, kind, c }); c++;
  }
  // ---- terreno: terra revirada, lajes de pedra no pátio da basílica, trincheiras e crateras rebaixadas (como themeWar.js)
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [P2(0, bz - L / 2 + 2), P2(0, facadeZ + 1)], radius: r3(W / 2 + 2), strength: 1 });
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [P2(0, facadeZ + 2), P2(0, zTA - 1)], radius: 3.4, strength: 1 });
  for (const t of trenches) for (let rep = 0; rep < 8; rep++) ops.push({ op: 'stroke', layer: 'dirt', mode: 'lower', points: t, radius: 1.5, strength: 1 });
  const craters = [];
  for (let q = 0, want = n(9); q < want * 40 && craters.length < want; q++) {
    const x = R.range(-half + 9, half - 9), z = R.range(-half + 10, half - 9), rad = R.range(2.0, 3.6);
    if (nearTrench(x, z, rad + 2.6) || !free(x, z, rad + 0.6)) continue;
    occ.add(box(x, z, rad * 2, rad * 2));
    craters.push([r3(x), r3(z), r3(rad)]);
    for (let rep = 0; rep < 10; rep++) ops.push({ op: 'stroke', layer: 'dirt', mode: 'lower', points: [P2(x, z)], radius: r3(rad), strength: 1 });
  }
  B.ents = [terrainEntity(size, ops, { density: 1, height: 0.12 })];
  // ---- passarelas metálicas sobre as trincheiras (tabuleiro a 3 m; escadas 'stairs' de verdade nas duas pontas)
  const walkways = [];
  const walkway = (x, tz, name) => {
    const D = 9, len = 4.4, h = 3, zc = tz, zN = zc - D / 2 - len, zS = zc + D / 2 + len;
    B.prop('pack:wf-walkway', x, 0, zc, 0, { name, collider: 'none', surface: 'metal', level: 1, params: { w: 1.8, D, h } });
    const mk = (z0, rot, label) => B.prop('stairs', x, 0.02, z0, rot, {
      name: label, collider: 'box', level: 0, surface: 'metal',
      params: { w: 1.4, length: len, height: r3(h - 0.02), steps: 15, material: 'rusty-metal', rail: true },
      extra: { stairs: rot === 0 ? { fromLevel: 0, toLevel: 1, bottom: B.V(x, 0.02, z0 - 0.55), top: B.V(x, h, z0 + len + 0.55) } : { fromLevel: 0, toLevel: 1, bottom: B.V(x, 0.02, z0 + 0.55), top: B.V(x, h, z0 - len - 0.55) } },
    });
    mk(zN, 0, 'Escada da passarela (norte)'); mk(zS, PI, 'Escada da passarela (sul)');
    walkways.push({ x, zc, D, zN, zS, h });
  };
  for (const [x, tz, name] of walkSpots) walkway(x, tz, name);
  // ---- basílica em ruínas (peça única) + remendos: altar, bancos caídos
  B.prop('pack:wf-basilica', 0, 0, bz, 0, { name: 'Basílica gótica em ruínas', collider: 'none', surface: 'stone', params: { W, L, seed: S0 } });
  const zA = bz + plan.zA, z0 = bz + plan.z0;
  B.item('church-altar', 0, 0, zA - 1.0, 0, { name: 'Altar-mor em ruínas', params: { style: 'medieval' } });
  for (let z = zA + 3.4; z < z0 - 2.6; z += 2.4) for (const s of [-1, 1]) if (R.range(0, 1) < 0.55 && !plan.zj.some(zz => Math.abs(bz + zz - z) < 1.2)) B.item('pew', s * (plan.Wn / 2 - 1.9), 0, z, PI + R.range(-0.12, 0.12) * (R.range(0, 1) < 0.3 ? 3 : 1), { name: 'Banco de igreja' });
  for (const s of [-1, 1]) B.item('candelabra', s * 1.4, 0, zA + 0.4, 0, {});
  B.item('skull-pile', -2.6, 0, zA + 3.0, 0, {});
  // ---- bunkers de concreto fundidos às laterais (alinhados às brechas da nave lateral)
  const bunkW = 8, bunkD = 6;
  for (const s of [-1, 1]) {
    const i = s < 0 ? plan.brL : plan.brR, zc = bz + (plan.zj[i - 1] + plan.zj[i]) / 2, cx = s * (W / 2 + bunkW / 2);
    B.prop('pack:wf-bunker', cx, 0, zc, 0, { name: s < 0 ? 'Bunker oeste de concreto armado' : 'Bunker leste de concreto armado', collider: 'none', surface: 'stone', params: { w: bunkW, d: bunkD, h: 3.2, door: s < 0 ? 'e' : 'w', slits: 3, skulls: 1, seed: S0 + (s < 0 ? 1 : 2) } });
    occ.add(box(cx, zc, bunkW + 0.6, bunkD + 0.6));
    // ninho de sacos de areia diante da seteira e braseiro na lateral
    B.prop('pack:wf-sandbags', cx + s * 1.0, 0, zc + bunkD / 2 + 1.4, 0, { name: 'Posto de sacos de areia', collider: 'none', surface: 'dirt', params: { L: 6.4, h: 3, gaps: [[-0.4, 0.8]], seed: S0 + 7 + (s < 0 ? 0 : 1) } });
    occ.add(box(cx + s * 1.0, zc + bunkD / 2 + 1.4, 7, 1.4));
    const bx = s * (W / 2 + bunkW + 1.4);
    B.item('brazier', bx, 0, zc - 1.2, 0, { name: 'Braseiro do bunker' });
    occ.add(box(bx, zc - 1.2, 1.4, 1.4));
  }
  // ---- cavaleiros gigantes ao pé das torres da fachada (voltados para o campo) + sentinelas quebrados no campo
  const kh = r3(9 * Math.sqrt(k) + 0.3);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - plan.tw / 2), z = facadeZ + 3.4;
    B.prop('pack:wf-knight', x, 0, z, 0, { name: 'Cavaleiro gigante de pedra', collider: 'none', surface: 'stone', params: { h: kh, broken: s > 0 ? 1 : 0, seed: S0 + 10 + s } });
    reserve(x, z, 3.8 * kh / 8.5, 3.8 * kh / 8.5);
    if (s < 0) B.item('skull-pile', x + s * 2.2, 0, z + 1.6, R.range(0, 6), {});
  }
  const sentinels = [];
  for (const [sx, tz] of [[-0.36, 0.22], [0.33, 0.25]]) {
    const x = size * sx, z = size * tz, h = 6 + R.range(0, 1.5);
    if (nearTrench(x, z, 3.6) || !reserve(x, z, 2.8, 2.8)) continue;
    B.prop('pack:wf-knight', x, 0, z, sx < 0 ? 0.3 : PI - 0.3, { name: 'Cavaleiro de pedra tombando', collider: 'none', surface: 'stone', params: { h: r3(h), broken: 1, seed: S0 + 20 + sentinels.length } });
    sentinels.push([x, z]);
  }
  // ---- portal: braseiros dos dois lados e holofotes industriais (3 a 4), com cone de luz emissivo
  const fires = [], lights = [];
  const fire = (x, z, name, light = false, rot = 0) => {
    const f = B.item('brazier', r3(x), 0, r3(z), rot, { name });
    const em = B.emitter(r3(x), 1.05, r3(z), { size: [0.5, 0.8, 0.5], intensity: 0.7, name: 'Fogo do braseiro' });
    const parts = [em];
    if (light) { const lt = B.light(r3(x), 1.5, r3(z), { color: '#ff7a2a', useKelvin: false, intensity: 5.5, distance: 13, animation: 'flicker', name: 'Luz do braseiro' }); parts.push(lt); lights.push(lt); }
    linkFire(f, ...parts); fires.push([x, z]);
    return f;
  };
  for (const s of [-1, 1]) { fire(s * (plan.wc / 2 + 1.5), facadeZ + 5.2, 'Braseiro do portal', true); reserve(s * (plan.wc / 2 + 1.5), facadeZ + 5.2, 1.4, 1.4); }
  const flood = (x, z, rot, light) => {
    for (const [dx, dz] of [[0, 0], [-2.5, 2], [2.5, 2], [0, 4], [-4, -2], [4, -2], [-6, 3], [6, 3], [0, 8], [-8, 0], [8, 0], [0, -6]]) {
      const fx = x + dx, fz = z + dz;
      if (nearTrench(fx, fz, 2.4) || !reserve(fx, fz, 1.8, 1.8)) continue;
      B.prop('pack:wf-floodlight', r3(fx), 0, r3(fz), rot, { name: 'Holofote industrial', collider: 'none', surface: 'metal', params: { seed: 1, beam: 1 } });
      if (light) { const lx = fx + Math.sin(rot) * 3, lz = fz + Math.cos(rot) * 3; lights.push(B.light(r3(lx), 6.8, r3(lz), { color: '#cfe0ff', useKelvin: false, intensity: 6, distance: 22, name: 'Luz do holofote' })); }
      return true;
    }
    return false;
  };
  flood(-(W / 2 + bunkW + 3.2), facadeZ + 1.5, 0.12, true);
  flood(W / 2 + bunkW + 3.2, facadeZ + 1.5, -0.12, false);
  flood(-size * 0.12, zTB + 7.5, PI, false);
  if (size >= 84) flood(size * 0.34, zTB + 6.5, PI, false);
  // luz laranja dentro da nave (fogo da basílica) — 4ª luz do mapa
  lights.push(B.light(0, 4.2, r3(bz + (plan.z0 + plan.zA) / 2), { color: '#ff8a3d', useKelvin: false, intensity: 5, distance: 15, animation: 'flicker', name: 'Fogo dentro da nave' }));
  B.emitter(0, 0.3, r3(bz + (plan.z0 + plan.zA) / 2 + 2), { size: [1.4, 1.6, 1.4], intensity: 0.55, name: 'Fogo na nave' });
  // ---- trincheiras: estrado no fundo e parapeitos de sacos de areia nas duas bordas (com vãos de passagem)
  const seg = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); return { a, b, len, dx: dx / len, dz: dz / len, ang: Math.atan2(-dz, dx), mx: (a[0] + b[0]) / 2, mz: (a[1] + b[1]) / 2 }; };
  const parapet = (t, frontSide, tag, cuts = []) => {
    for (let i = 1; i < t.length; i++) {
      const g = seg(t[i - 1], t[i]); if (g.len < 4) continue;
      const nx = -g.dz, nz = g.dx;
      B.prop('pack:wf-duckboards', g.mx, TRENCH_FLOOR, g.mz, g.ang, { name: 'Estrado da trincheira', collider: 'none', surface: 'wood', params: { L: r3(g.len), w: 1.1, seed: S0 + i + tag } });
      for (const side of [-1, 1]) {
        const front = side === frontSide, Lr = r3(g.len - 1.0);
        const gaps = []; const ng = Math.max(1, Math.floor(Lr / 11));
        for (let q = 0; q < ng; q++) { const c = -Lr / 2 + (q + 0.5) * Lr / ng + R.range(-1, 1); gaps.push([r3(c - 1.1), r3(c + 1.1)]); }
        for (const [cx, cz] of cuts) { const u = (cx - g.mx) * g.dx + (cz - g.mz) * g.dz, off = (cx - g.mx) * nx * side + (cz - g.mz) * nz * side; if (Math.abs(off - 1.95) < 2.6 && Math.abs(u) < Lr / 2 + 2.8) gaps.push([r3(u - 2.9), r3(u + 2.9)]); } // boca de uma trincheira de ligação: sem parapeito
        B.prop('pack:wf-sandbags', r3(g.mx + nx * side * 1.95), 0, r3(g.mz + nz * side * 1.95), g.ang, { name: front ? 'Parapeito de sacos de areia' : 'Parapeito de trás (parados)', collider: 'none', surface: 'dirt', params: { L: Lr, h: front ? 3 : 2, gaps, seed: S0 + i * 3 + tag + side } });
      }
    }
  };
  parapet(trA, 1, 100, comm.map(t => t[0])); parapet(trB, -1, 200);
  for (let c = 0; c < comm.length; c++) parapet(comm[c], 0, 300 + c * 10);
  // ---- bunker inimigo na linha B (porta para a retaguarda) e arame farpado em duas cinturas no campo aberto
  { const x = -size * 0.02, z = zTB + 6.6;
    if (!nearTrench(x, z, 4.8) && reserve(x, z, 8.6, 6.6, PI)) B.prop('pack:wf-bunker', r3(x), 0, r3(z), PI, { name: 'Bunker inimigo', collider: 'none', surface: 'stone', params: { w: 8, d: 6, h: 3.0, door: 'n', slits: 3, skulls: 1, seed: S0 + 3 } }); }
  for (const wr of wireRuns) B.prop('pack:wf-wire', wr.x, 0, wr.z, wr.rot, { name: 'Arame farpado', collider: 'none', surface: 'dirt', params: { L: 6, c2: wr.dbl ? 1 : 0, seed: wr.seed } });
  // ---- colunas góticas quebradas, janelas de vitral soltas, blindados destruídos, escombros e cavalos de frisa
  for (let q = 0, c = 0, want = n(6); q < 80 && c < want; q++) {
    const x = R.range(-half + 6, half - 6), z = R.range(-half * 0.55, zTA + 6);
    if (nearTrench(x, z, 3) || !reserve(x, z, 4.4, 3.2)) continue;
    B.prop('pack:wf-column', r3(x), 0, r3(z), R.range(0, 6.28), { name: 'Coluna gótica quebrada', collider: 'none', surface: 'stone', params: { h: r3(3 + R.range(0, 5.5)), seed: S0 + 30 + c } });
    c++;
  }
  for (let q = 0, c = 0, want = n(3); q < 300 && c < want; q++) {
    const x = R.range(-half + 6, half - 6), z = R.range(-half * 0.6, zTA - 4);
    const rot = R.range(-0.4, 0.4) + (R.range(0, 1) < 0.5 ? 0 : PI);
    if (nearTrench(x, z, 3.2) || !reserve(x, z, 4.8, 2.4, rot)) continue;
    B.prop('pack:wf-stained-glass', r3(x), 0, r3(z), rot, { name: 'Janela gótica com vitral estilhaçado', collider: 'none', surface: 'stone', params: { kind: c % 2 ? 'cut' : 'full', seed: S0 + 40 + c } });
    c++;
  }
  const wrecks = [];
  for (const { x, z, rot, kind, c } of wreckSpecs) {
    B.prop('pack:wf-wreck', r3(x), 0, r3(z), rot, { name: kind === 'tank' ? 'Carro de combate destruído' : 'Blindado de transporte destruído', collider: 'none', surface: 'metal', params: { kind, seed: S0 + 50 + c } });
    B.emitter(r3(x), 1.6, r3(z), { effect: 'smoke', size: [1.4, 2.6, 1.4], intensity: 0.3, color: '#4a4a52', name: 'Fumaça do blindado' });
    if (c < 2) B.emitter(r3(x), 1.3, r3(z), { size: [0.9, 1.0, 0.9], intensity: 0.5, name: 'Incêndio no blindado' });
    wrecks.push([x, z]);
  }
  for (const [id, cnt, z0, z1] of [['cy-rubble', n(6), -half + 8, zTB + 8], ['spike-barricade', n(6), zTA + 3, zTB - 3], ['skull-pile', 1, zTA, zTB]]) {
    for (let q = 0, c = 0; q < cnt * 8 && c < cnt; q++) { const p = spot(z0, z1, 1.3); if (p && occ.take(id, p[0], p[1], 0, 0.2) && PACK[id]) { B.item(id, p[0], 0, p[1], R.range(-0.4, 0.4), {}); c++; } }
  }
  // ---- crateras: mancha de queimado, fumaça e incêndio em algumas
  craters.forEach(([x, z, rad], i) => {
    B.prop('pack:wf-scorch', x, 0, z, R.range(0, 6.28), { name: 'Queimado', collider: 'none', surface: 'dirt', params: { r: r3(rad * 1.7) } });
    if (i < 6) B.emitter(x, 0.2, z, { effect: 'smoke', size: [1.6, 2.6, 1.6], intensity: 0.28, color: '#5a5a62', name: 'Cratera fumegante' });
    if (i === 1 || i === 4) B.emitter(x, 0.15, z, { size: [1.1, 1.2, 1.1], intensity: 0.55, name: 'Incêndio na cratera' });
  });
  // ---- tropas: lado norte (ordem ou facções) atrás do parapeito da trincheira A e junto aos bunkers; inimigos ao sul da linha B
  const NPC = [];
  const place = (role, x, z, rot, hostile = false, Fo = null) => {
    const kk = Math.floor(R.range(0, 3)), fem = R.range(0, 1) < 0.4;
    const F = AR ? (Fo || AR.next(hostile ? 'b' : 'a')) : null;
    const recipe = F ? (AR.isCreature(F) ? null : AR.recipe(F, role, kk, fem)) : warRoleRecipe(role, fem, kk, hostile ? null : 'legiao');
    const names = NAMES[role] || ['Tropa'];
    const [X, Z] = B.P(x, z);
    const dx = Math.sin(rot), dz = Math.cos(rot), wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
    if (F && AR.isCreature(F)) { const ec = B.push(AR.creature(F, role, kk, { x: X, y: B.baseY, z: Z, facing: r3(Math.atan2(wz, wx)), groupId: B.groupId, hostile })); NPC.push(ec); return ec; }
    const H = r3(recipe.body.height * 1.25);
    const e = B.push(createEntity('token', {
      name: F ? AR.name(F, NPC.length + kk) : names[Math.floor(R.range(0, names.length))], position: [r3(X), r3(B.baseY + 0.02), r3(Z)], facing: r3(Math.atan2(wz, wx)),
      disposition: hostile ? 'hostile' : 'neutral', level: 0, groupId: B.groupId,
      npc: { role, seed: Math.floor(R.range(1, 1e9)), era: 'guerra' }, showName: false, vision: { enabled: false, range: 10, mode: 'normal' },
      media: { type: 'doll', recipe }, size: [r3(H * 0.72), H], collider: { radius: F ? 0.3 : 0.25, height: +recipe.body.height.toFixed(2) },
      ...(ACT[role] ? { clinic: { anim: ACT[role] } } : {}),
    }));
    NPC.push(e); return e;
  };
  // posição livre mais próxima do ponto desejado (grade de 1,2 m): fora de trincheira, parapeito e peças já colocadas
  const placeNear = (role, x, z, rot, hostile = false) => {
    for (const r of [0, 1.3, 2.6, 3.9]) for (let a = 0; a < (r ? 8 : 1); a++) {
      const px = x + Math.cos(a * PI / 4) * r, pz = z + Math.sin(a * PI / 4) * r;
      if (!ok(px, pz, 0.7)) continue;
      occ.add(box(px, pz, 1.2, 1.2)); return place(role, r3(px), r3(pz), rot, hostile);
    }
    return null;
  };
  const rowZ = zTA - 3.6;
  const cols = [-0.5, -0.32, -0.16, 0.16, 0.32, 0.5].map(f => f * size).slice(0, size >= 84 ? 6 : 4);
  for (const x of cols) placeNear(R.range(0, 1) < 0.2 ? 'sergeant' : 'soldier', x, rowZ, 0);
  placeNear('sniper', -W / 2 - bunkW - 2.4, facadeZ + 4.5, 0.3); placeNear('sniper', W / 2 + bunkW + 2.4, facadeZ + 4.5, -0.3);
  placeNear('officer', 0, facadeZ + 6.5, PI);                                               // oficial no pátio da basílica, de olho no campo
  placeNear('heavy', -W / 2 - 2.2, facadeZ + 6.8, 0); placeNear('medic', W / 2 + 2.2, facadeZ + 6.2, 0);
  const enemyZ = [zTB + 3.5, half - 4];
  for (let q = 0, c = 0, want = Math.max(n(6), AR ? AR.conflict.b.length : 0); q < want * 10 && c < want; q++) { const p = spot(enemyZ[0], enemyZ[1], 0.9); if (p) { occ.add(box(p[0], p[1], 1.4, 1.4)); place('beast', p[0], p[1], PI, true); c++; } }
  // criaturas alienígenas ou invasores das facções, voltados para o norte
  const cFace = (() => { const dx = Math.sin(PI), dz = Math.cos(PI); return r3(Math.atan2(-dx * B.s + dz * B.c, dx * B.c + dz * B.s)); })();
  const [cLo, cHi] = bySize(o, [[2, 3], [3, 5], [5, 7]]);
  let left = R.int(cLo, cHi);
  if (AR) {
    for (let g = 0, made = 0; g < 80 && made < left; g++) {
      const c = spot(enemyZ[0], enemyZ[1], 1.0); if (!c) continue;
      occ.add(box(c[0], c[1], 1.8, 1.8));
      const F = AR.next('b'), [X, Z] = B.P(c[0], c[1]);
      if (AR.isCreature(F)) B.push(AR.creature(F, ['sergeant', 'heavy', 'soldier', 'sniper'][made % 4], made, { x: X, y: B.baseY, z: Z, facing: cFace, groupId: B.groupId, hostile: true }));
      else place(['sergeant', 'heavy'][made % 2], c[0], c[1], PI, true, F);
      made++;
    }
    left = 0;
    AR.placeStatues(B, occ, side => side === 'a' ? spot(-half + 8, zTA - 5, 1.2) : spot(enemyZ[0], enemyZ[1], 1.2));
  }
  for (let guard = 0; left > 0 && guard < 60; guard++) {
    const c = spot(enemyZ[0], enemyZ[1], 1.0); if (!c) continue;
    const pr = R.pick(WAR_CREATURE_PRESETS), big = pr.id === 'war_colosso' || pr.id === 'war_brutamontes', hw = big ? 1 : 0.6, pack = big ? 1 : Math.min(left, R.int(1, 3));
    let made = 0;
    for (let m = 0; m < pack * 8 && made < pack; m++) {
      const x = r3(c[0] + (made ? R.range(-2, 2) : 0)), z = r3(c[1] + (made ? R.range(-2, 2) : 0));
      if (!ok(x, z, hw)) { if (!made) break; continue; }
      occ.add({ x0: x - hw, x1: x + hw, z0: z - hw, z1: z + hw });
      const [X, Z] = B.P(x, z);
      B.push(warCreatureToken(pr.id, { x: X, y: B.baseY, z: Z, facing: cFace, groupId: B.groupId, hostile: true }));
      made++; left--;
    }
  }
  return {
    entities: B.ents,
    fortress: { size, W, L, bz, facadeZ, zTA, zTB, trA, trB, comm, walkways, lights: lights.length, plan: { brL: plan.brL, brR: plan.brR, N: plan.N }, wrecks, craters: craters.length },
    scene: {
      name: 'Mundo-fortaleza gótico',
      environment: { vista: 'mountains', sky: true, skyPreset: 'cloudy', timeOfDay: 15.6, ambient: 0.9, fog: { enabled: true, color: '#3d4c66', density: 0.013, height: 3.6, falloff: 0.45, noise: 0.6 } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.3, layers: [{ type: 'ash', intensity: 0.65 }, { type: 'embers', intensity: 0.14 }] },
      background: { color: '#1b222c' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 4, minZ: -half - 4, size: size + 8 },
    },
  };
}

registerMapType({
  id: 'war-fortress', label: 'Mundo-fortaleza gótico', icon: '🏰', cat: 'tema', era: 'guerra', layouts: WAR_LAYOUTS, layoutsAuto: 'Ordens clássicas (padrão)', layoutsLabel: 'Facções em conflito',
  desc: 'Mundo-fortaleza gótico em guerra: ruínas monumentais de uma basílica de pedra escura fundida a bunkers de concreto armado, trincheiras com estrados de madeira, sacos de areia e arame farpado, passarelas enferrujadas, estátuas gigantes de cavaleiros, vitrais estilhaçados, blindados destruídos, braseiros e holofotes, crateras fumegantes e cinzas caindo sob névoa azul fria',
}, genFortress);
export { genFortress };
