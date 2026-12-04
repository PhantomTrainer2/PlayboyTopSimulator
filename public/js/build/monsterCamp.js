// V5 (66) — pacote T2: ACAMPAMENTO DE MONSTROS (goblins, orcs, kobolds, gnolls, bugbears). Dados puros (sem DOM),
// determinístico pela semente. Usado:
//   - sozinho: tipo de mapa "👺 Acampamento de monstros" (aba 🏗️ → Mapas) com terreno, trilha e floresta em volta;
//   - dentro de outros mapas: ferramenta 🏠 (lista "Construção"), "Cena atual" do gerador e a cidade medieval
//     (build/medieval.js chama buildMonsterCamp com origem/giro, sem terreno).
// O acampamento: paliçada circular de estacas pontiagudas (crânios espetados) com portão entre dois totens e tochas,
// barricadas de estacas na frente, fogueira grande com espeto de javali e troncos, tendas de peles em roda, tenda do
// chefe com estandartes e montes de saque, torres de vigia (com arqueiro em cima), jaulas com prisioneiro, tambor de
// guerra, suporte de armas, ossos e caixotes. Monstros do bestiário (pacote U, dnd/monsters.js) como tokens 'monster'
// — cada um ganha a SUA ficha automática no servidor (server/mods/dnd.js → npcsheets.js) e leva as armas da ficha
// no inventário (itens de D&D do pacote U: cimitarra, arco curto, machado grande…).
import { makeRng, r3, Builder, terrainEntity, circlePts, addTrees, Occupancy, linkFire, PACK_FOOTPRINTS as PACK } from '../engine/generators.js';
import { registerEstablishment } from './establishments.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { monsterById } from '../dnd/monsters.js';
import { monsterTokenFields } from '../dnd/build.js';
import { EQUIPMENT, weaponLine } from '../dnd/equipment.js';
import './campAssets.js';
import './assetsFire.js';

const PI = Math.PI;
/** Tribos: capangas, elite, chefe, feras, cor do estandarte e nomes. */
export const TRIBES = {
  goblin: { label: 'Goblins', grunt: ['goblin'], elite: 'hobgoblin', boss: 'bugbear', beast: 'lobo', color: '#4f6b1f', clans: ['Clã Dente-Podre', 'Tribo Orelha-Rasgada', 'Bando do Olho Vesgo'], bossNames: ['Grak, o Chefe', 'Snaga Quebra-Ossos', 'Rei Goblin Muk'] },
  orc: { label: 'Orcs', grunt: ['orc'], elite: 'orc', boss: 'ogro', beast: 'lobo-atroz', color: '#7a1414', clans: ['Horda da Mão Vermelha', 'Clã Presa-de-Ferro', 'Tribo Crânio Partido'], bossNames: ['Gorruk, Senhor da Guerra', 'Ugluk Machado-Sangrento', 'Thrakka, a Brutal'] },
  kobold: { label: 'Kobolds', grunt: ['kobold'], elite: 'kobold', boss: 'filhote-dragao-vermelho', beast: 'rato-gigante', color: '#a3471c', clans: ['Ninhada da Escama Rubra', 'Covil do Rabo-Torto'], bossNames: ['Filhote Ignis', 'Pequena Brasa'] },
  gnoll: { label: 'Gnolls', grunt: ['gnoll'], elite: 'gnoll', boss: 'gnoll', beast: 'lobo', color: '#6b5a1a', clans: ['Matilha Riso-Rouco', 'Bando da Lua Faminta'], bossNames: ['Yeenok, Líder da Matilha', 'Ghaar Dente-Negro'] },
  bugbear: { label: 'Bugbears e goblins', grunt: ['goblin', 'goblin', 'bugbear'], elite: 'bugbear', boss: 'bugbear', beast: 'lobo-atroz', color: '#3a2a5a', clans: ['Clã Pelo-Sujo', 'Bando da Emboscada'], bossNames: ['Hruggek Pata-Grande', 'Klarg, o Bugbear'] },
};
export const CAMP_TRIBES = Object.entries(TRIBES).map(([id, t]) => [id, t.label]);
const SIZES = { small: { R: 10.5, grunts: 5, elites: 1, beasts: 1, tents: 4, towers: 1, cages: 1 }, medium: { R: 13, grunts: 8, elites: 2, beasts: 2, tents: 6, towers: 2, cages: 1 }, large: { R: 16.5, grunts: 12, elites: 3, beasts: 3, tents: 10, towers: 2, cages: 2 } };
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Itens de arma (D&D, pacote U) para as armas da ficha do monstro (cimitarra, arco curto…). */
export function weaponItemsFor(m) {
  const out = [];
  for (const [name] of m?.attacks || []) {
    const n = norm(name);
    // nome exato; senão o nome de arma mais comprido que começa o do ataque ("Maça estrela" ≠ "Maça")
    const x = EQUIPMENT.find(e => e.dmg && norm(e.name) === n)
      || EQUIPMENT.filter(e => e.dmg && (n.startsWith(norm(e.name)) || norm(e.name).startsWith(n + ' '))).sort((p, q) => q.name.length - p.name.length)[0];
    if (!x || out.some(o => o.data?.dnd === x.id)) continue;
    out.push({ id: uid('it'), kind: x.tpl ? 'weapon' : 'generic', name: x.name, icon: x.icon || '🗡️', qty: 1, weight: x.kg, desc: weaponLine(x), data: { ...(x.tpl ? { weaponId: 'tpl:' + x.tpl, weaponBase: x.tpl } : {}), preset: 'dnd-' + x.id, dnd: x.id, dmg: x.dmg, dtype: x.dtype } });
  }
  return out;
}

/** Token de monstro do bestiário (dados): posição de mundo, virado para `facing`. */
export function monsterToken(id, pos, facing, o = {}) {
  const m = monsterById(id);
  if (!m) return null;
  const f = monsterTokenFields(m, { position: pos.map(r3), name: o.name || m.name, disposition: o.disposition || 'hostile' });
  const items = weaponItemsFor(m);
  return createEntity('token', {
    ...f, facing: r3(facing), level: o.level ?? 0, ...(o.groupId ? { groupId: o.groupId } : {}),
    ...(items.length ? { inventory: { slots: 8, items } } : {}),
    camp: o.camp || null, showName: !!o.show,
  });
}

/**
 * Acampamento de monstros (dados). o: { tribe, size, seed, origin:[x,z], rotation (graus; o portão olha para +Z
 * local), lights, monsters, furnish, groupId, outside } → { entities, groupId, radius, size:[W,D], monsters, tribe, name }
 * Arrumação em coordenadas polares com "discos" (círculo que envolve cada objeto): nada se sobrepõe nem encosta
 * na paliçada; o caminho do portão até a fogueira fica livre de objetos.
 */
export function buildMonsterCamp(o = {}) {
  const R = makeRng(`acampamento-monstros-${o.seed ?? 1}`);
  const tribeId = TRIBES[o.tribe] ? o.tribe : R.pick(Object.keys(TRIBES));
  const T = TRIBES[tribeId];
  const S = SIZES[o.size] || SIZES.medium;
  const Rr = S.R;
  const groupId = o.groupId || uid('acampamento-');
  const B = new Builder({ groupId, origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0, theme: 'medieval' });
  const name = R.pick(T.clans);
  const lights = o.lights !== false;
  const spin = R.range(-0.25, 0.25); // variação da roda de tendas pela semente
  // ângulo do portão: +Z local (a = π/2)
  const GATE = PI / 2, gateHalf = 1.9 / Rr; // meia abertura (rad) ≈ 1,9 m
  const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const facingTo = (x, z, tx, tz) => Math.atan2(tz - z, tx - x);
  const worldFacing = f => { const dx = Math.cos(f), dz = Math.sin(f); const th = B.th; return Math.atan2(-dx * Math.sin(th) + dz * Math.cos(th), dx * Math.cos(th) + dz * Math.sin(th)); };
  // ---- ocupação por discos
  const disks = [];
  const ringIn = Rr - 0.5; // face de dentro da paliçada
  const inPath = (x, z, r) => Math.abs(x) < 1.3 + r && z > 2.2 - r; // corredor do portão até a fogueira
  const fits = (x, z, r, { path = true } = {}) => Math.hypot(x, z) + r <= ringIn && !disks.some(d => Math.hypot(d.x - x, d.z - z) < d.r + r) && !(path && inPath(x, z, r));
  const diskOf = (id, opt) => { const m = PACK[id] || [1, 1]; return opt.r ?? ((opt.round ? Math.max(m[0], m[1]) / 2 : Math.hypot(m[0], m[1]) / 2) + (opt.pad ?? 0.1)); };
  const put = (id, x, z, rot, opt = {}) => {
    const r = diskOf(id, opt);
    if (!opt.force && !fits(x, z, r)) return null;
    disks.push({ x, z, r });
    return B.item(id, x, 0, z, rot, opt);
  };
  /** Ponto livre perto de (x, z) para um disco de raio r. */
  const near = (x, z, r = 0.4, rad = 1.6, tries = 28) => {
    if (fits(x, z, r, { path: false })) return [x, z];
    for (let i = 0; i < tries; i++) { const a = R.range(0, PI * 2), d = R.range(0.5, rad * (1 + i / 10)); const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (fits(px, pz, r, { path: false })) return [px, pz]; }
    return null;
  };

  // ---- paliçada (segmentos tangentes ao círculo, pontas para fora) com crânios espetados
  const n = Math.ceil((2 * PI * Rr) / 2.85);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2 + PI / 2 + PI / n; // simétrica em relação ao portão
    if (angDist(a, GATE) < gateHalf + PI / n * 0.9) continue;
    const x = Math.cos(a) * Rr, z = Math.sin(a) * Rr;
    B.item('spike-palisade', x, 0, z, PI / 2 - a, { params: { length: 3, height: 2.6, seed: i % 4, skulls: i % 5 === 2 ? 2 : i % 7 === 4 ? 1 : 0 }, extra: { blocksVision: true } });
  }
  // ---- portão: totens, tochas e barricadas do lado de fora
  for (const s of [-1, 1]) {
    const tx = s * 2.3, tz = Rr + 0.2;
    B.item('skull-totem', tx, 0, tz, 0, { params: { seed: s > 0 ? 1 : 2 } });
    if (lights) { B.item('torch-wall', tx + s * 0.55, 0, tz + 0.35, 0, {}); /* V6 (16): o modelo já sobe 1,55 m */ B.light(tx + s * 0.55, 2.0, tz + 0.8, { kelvin: 1800, intensity: 4, distance: 9, animation: 'flicker', name: 'Tocha do portão' }); }
  }
  if (o.outside !== false) for (const [x, z, r] of [[-4.4, Rr + 3.2, 0.35], [4.4, Rr + 3.2, -0.35], [0, Rr + 6.3, 0]]) B.item('spike-barricade', x, 0, z, r, { params: { length: 2.8 } });

  // ---- fogueira central com espeto, troncos e tambor
  const fire = B.item('bonfire', 0, 0, 0, 0, { name: 'Fogueira do acampamento' });
  B.item('spit-roast', 0, 0, 0, 0.3, { collider: 'none' });
  if (lights) {
    const lt = B.light(0, 1.0, 0, { kelvin: 1700, intensity: 7, distance: 14, animation: 'flicker', castShadow: true, name: 'Fogueira' });
    const em = B.emitter(0, 0.15, 0, { size: [1.0, 1.3, 1.0], intensity: 0.85, name: 'Fogo' });
    linkFire(fire, lt, em);
  } else linkFire(fire);
  for (let k = 0; k < 4; k++) { const a = (k / 4) * PI * 2 + PI / 4; B.item('log', Math.cos(a) * 2.45, 0, Math.sin(a) * 2.45, PI / 2 - a, { name: 'Tronco (banco)', collider: 'none' }); }
  disks.push({ x: 0, z: 0, r: 2.75 }); // fogueira + roda de troncos
  put('war-drum', 3.6, -2.3, 0.4, { round: true });

  // ---- tenda do chefe (fundo, oposta ao portão), estandartes, saque e suporte de armas
  const cA = -PI / 2, cR = Rr - 3.4;
  const cx = 0, cz = -cR;
  B.item('chief-tent', cx, 0, cz, 0, { params: { color: T.color }, extra: { blocksVision: true } });
  disks.push({ x: cx, z: cz, r: 2.6 });
  for (const s of [-1, 1]) put('tribe-banner', cx + s * 3.0, cz + 2.0, 0, { params: { color: T.color }, collider: 'none', r: 0.5 });
  const lootItems = () => [
    { id: uid('it'), kind: 'generic', name: 'Moedas de ouro', icon: '🪙', qty: R.int(30, 180), weight: 0.01 },
    { id: uid('it'), kind: 'generic', name: 'Moedas de prata', icon: '🥈', qty: R.int(40, 300), weight: 0.01 },
    ...(R.chance(0.6) ? [{ id: uid('it'), kind: 'potion', name: 'Poção de cura', icon: '🧪', qty: 1, weight: 0.5, desc: 'Cura 2d4 + 2 PV.' }] : []),
    ...(R.chance(0.5) ? [{ id: uid('it'), kind: 'generic', name: R.pick(['Cálice de prata', 'Anel de ouro', 'Colar com rubi', 'Coroa amassada']), icon: '💍', qty: 1, weight: 0.2 }] : []),
  ];
  const nLoot = o.size === 'large' ? 3 : o.size === 'small' ? 1 : 2;
  for (let k = 0, placed = 0; k < 8 && placed < nLoot; k++) {
    const s = k % 2 ? 1 : -1, a = cA + s * (0.36 + Math.floor(k / 2) * 0.16);
    const x = Math.cos(a) * (cR + 0.6), z = Math.sin(a) * (cR + 0.6);
    if (put('loot-pile', x, z, R.range(0, 6.28), { round: true, params: { seed: k }, name: 'Monte de saque', extra: { inventory: { slots: 12, items: lootItems() } } })) placed++;
  }
  { const p = near(cx + 4.2, cz + 2.6, 0.75, 1.5); if (p) put('weapon-rack', p[0], p[1], -PI / 2, { r: 0.75, force: true }); }

  // ---- torres de vigia (dos lados do portão, por dentro), jaulas (laterais)
  const towers = [];
  for (let k = 0; k < S.towers; k++) {
    const side = k % 2 ? 1 : -1;
    for (const da of [0.62, 0.8, 1.0, 1.25]) {
      const a = GATE + side * (gateHalf + da * 9 / Rr);
      const rr = ringIn - 2.15;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (!put('watchtower-log', x, z, Math.atan2(-Math.cos(a), -Math.sin(a)), { r: 2.1, params: { height: 4.5 } })) continue;
      towers.push({ x, z, a });
      break;
    }
  }
  const cages = [];
  for (let k = 0; k < S.cages; k++) {
    const a = (k % 2 ? 0 : PI) + (k > 1 ? 0.4 : -0.15) + spin * 0.5;
    const rr = ringIn - 1.0;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (put('cage', x, z, Math.atan2(-Math.cos(a), -Math.sin(a)), { r: 0.95, name: 'Jaula' })) cages.push({ x, z, a });
  }

  // ---- tendas de peles em roda (entrada virada para a fogueira), metade de cada lado
  const tentA = [];
  const tr = 1.75; // raio do disco da tenda
  const rings = [ringIn - tr - 0.1, ringIn - 2 * tr - 0.6];
  for (let k = 0, made = 0; made < S.tents && k < 56; k++) {
    const ring = rings[Math.floor(k / 14) % 2];
    const step = (2 * tr + 0.35) / ring;
    const j = Math.floor((k % 14) / 2), side = k % 2 ? -1 : 1;
    const a = side > 0 ? cA + 0.75 + j * step + spin : PI - (cA + 0.75 + j * step + spin);
    if (angDist(a, GATE) < gateHalf + 0.25) continue;
    const x = Math.cos(a) * ring, z = Math.sin(a) * ring;
    if (!put('hide-tent', x, z, Math.atan2(-Math.cos(a), -Math.sin(a)), { r: tr, params: { seed: made % 3, size: made % 3 === 0 ? 1.15 : 1 }, extra: { blocksVision: true } })) continue;
    tentA.push({ a, x, z });
    made++;
    const id = R.pick(['crate-wood', 'sack', 'barrel-wine', 'bones', 'skull-pile']);
    const p = near(x - Math.cos(a) * 2.2, z - Math.sin(a) * 2.2, 0.5, 1.0);
    if (p) put(id, p[0], p[1], R.range(0, 6.28), { r: 0.5 });
  }
  // ossos, caixotes e restos espalhados
  for (let k = 0, made = 0; k < 30 && made < (o.size === 'large' ? 10 : 6); k++) {
    const a = R.range(0, PI * 2), rr = R.range(3.2, ringIn - 0.6);
    if (put(R.pick(['bones', 'skull-pile', 'crate-wood', 'sack', 'barrel-wine', 'bones']), Math.cos(a) * rr, Math.sin(a) * rr, R.range(0, 6.28), { round: true })) made++;
  }
  B.note(0, Rr - 1.5, { name: 'Entrada', title: name, text: `${name} (${T.label.toLowerCase()}) — acampamento gerado com a semente ${o.seed ?? 1}. O chefe fica diante da tenda grande; o saque está nos montes ao lado dela.`, icon: '👺' });

  // ---- monstros (tokens do bestiário, cada um com a sua ficha no servidor)
  let made = 0;
  const spawn = (id, x, z, face, opt = {}) => {
    if (o.monsters === false || !Number.isFinite(x)) return null;
    if (!opt.force) { if (!fits(x, z, 0.4, { path: false })) return null; disks.push({ x, z, r: 0.4 }); }
    const pos = B.V(x, opt.y || 0, z);
    const t = monsterToken(id, pos, worldFacing(face), { ...opt, groupId: null, camp: groupId });
    if (!t) return null;
    B.push(t);
    made++;
    return t;
  };
  const at = (id, x, z, rad, face, opt) => { const p = near(x, z, 0.4, rad); return p ? spawn(id, p[0], p[1], face ?? facingTo(p[0], p[1], 0, 0), opt) : null; };
  // chefe diante da tenda grande
  const boss = at(T.boss, cx, cz + 3.4, 1.2, null, { name: R.pick(T.bossNames), show: true });
  if (boss) boss.size = boss.size.map(v => r3(v * 1.08));
  // guardas do portão (por dentro), olhando para fora
  for (const s of [-1, 1]) at(T.elite, s * 1.6, Rr - 1.6, 0.8, GATE, { name: `${monsterById(T.elite)?.name} (guarda)` });
  // arqueiro em cima de cada torre
  towers.forEach((tw, k) => { const g = T.grunt[0]; spawn(g, tw.x, tw.z, GATE, { y: 4.62, force: true, name: `${monsterById(g)?.name} vigia ${k + 1}` }); });
  // capangas: roda em volta da fogueira (virados para ela) e o resto perto das tendas
  let gi = 0;
  const atFire = Math.ceil(S.grunts * 0.55);
  for (let k = 0; k < S.grunts; k++) {
    const id = T.grunt[k % T.grunt.length];
    let t;
    if (k < atFire) { const a = (k / atFire) * PI * 2 + 0.35; t = at(id, Math.cos(a) * 3.3, Math.sin(a) * 3.3, 0.9, null, { name: `${monsterById(id)?.name} ${gi + 1}` }); }
    else { const tt = tentA[k % Math.max(1, tentA.length)]; t = tt ? at(id, tt.x * 0.72, tt.z * 0.72, 1.8, null, { name: `${monsterById(id)?.name} ${gi + 1}` }) : at(id, 0, -4, 3, null, { name: `${monsterById(id)?.name} ${gi + 1}` }); }
    if (t) gi++;
  }
  // elite extra perto do chefe
  for (let k = 2; k <= S.elites; k++) at(T.elite, cx + (k % 2 ? 2 : -2), cz + 3.2, 1.6, null, { name: `${monsterById(T.elite)?.name} ${k}` });
  // feras presas perto das jaulas (ou do portão)
  for (let k = 0; k < S.beasts; k++) {
    const c = cages[k % Math.max(1, cages.length)];
    if (c) at(T.beast, c.x * 0.82, c.z * 0.82, 1.6, facingTo(c.x, c.z, 0, Rr), { name: `${monsterById(T.beast)?.name} ${k + 1}` });
    else at(T.beast, (k % 2 ? 3 : -3), Rr * 0.45, 2, GATE, { name: `${monsterById(T.beast)?.name} ${k + 1}` });
  }
  // prisioneiros dentro das jaulas (NPC humano, amigável) — não conta como monstro
  for (const c of cages) {
    if (o.monsters === false) break;
    const [X, Y, Z] = B.V(c.x, 0.02, c.z);
    B.push(createEntity('token', {
      name: R.pick(['Mercador capturado', 'Camponesa capturada', 'Escudeiro capturado', 'Peregrino capturado']), position: [r3(X), r3(Y), r3(Z)], facing: r3(worldFacing(facingTo(c.x, c.z, 0, 0))),
      disposition: 'friendly', level: 0, npc: { role: 'prisoner', seed: Math.floor(R.next() * 1e9), era: 'medieval' }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' },
    }));
  }
  return { entities: B.ents, groupId, radius: Rr, size: [r3(Rr * 2 + 8), r3(Rr * 2 + 14)], monsters: made, tribe: tribeId, name, builder: B };
}

/** Pintura do chão do acampamento (terra batida dentro da paliçada, trilha do portão, sem grama) em coordenadas
 *  de mundo — para o terreno do mapa gerado ou para app.terrain.mergeGenerated (acampamento posto num mapa). */
export function campGroundOps(camp) {
  const B = camp.builder, Rr = camp.radius;
  const P = pts => pts.map(([x, z]) => B.P(x, z));
  const ring = n => Array.from({ length: n + 1 }, (_, i) => [Math.cos(i / n * Math.PI * 2), Math.sin(i / n * Math.PI * 2)]);
  const trail = [[0, Rr - 1], [0.6, Rr + 5], [-0.8, Rr + 9]];
  return [
    { op: 'stroke', layer: 'dirt', mode: 'paint', points: P(ring(18).map(([c, s]) => [c * Rr * 0.55, s * Rr * 0.55])), radius: r3(Rr * 0.5), strength: 1 },
    { op: 'stroke', layer: 'dirt', mode: 'paint', points: P(ring(28).map(([c, s]) => [c * (Rr - 0.5), s * (Rr - 0.5)])), radius: 2.2, strength: 0.85 },
    { op: 'stroke', layer: 'dirt', mode: 'paint', points: P(trail), radius: 1.4, strength: 1 },
    { op: 'stroke', layer: 'grass', mode: 'cut', points: P(ring(18).map(([c, s]) => [c * Rr * 0.5, s * Rr * 0.5])), radius: r3(Rr * 0.5), strength: 1 },
  ];
}

// ------------------------------------------------------------------ tipo de mapa / estabelecimento
/** Mapa inteiro (terreno + floresta em volta) ou só o acampamento (ferramenta 🏠: o.traps não vem definido). */
function genMonsterCamp(o, R) {
  const site = o.site || o.traps === undefined; // generateEstablishment (ferramenta 🏠) não manda `traps`
  const camp = buildMonsterCamp({ tribe: o.layout || o.tribe, size: o.size, seed: o.seed, lights: o.lights, monsters: o.monsters, furnish: o.furnish });
  const ents = camp.entities;
  if (site) return { entities: ents, scene: { name: camp.name, bounds: { minX: -camp.size[0] / 2 - 4, minZ: -camp.size[1] / 2 - 4, size: camp.size[0] + 8 } }, building: { size: camp.size, floors: 1, groupId: camp.groupId }, camp };
  const Rr = camp.radius;
  const size = Math.ceil(Rr * 2 + 36);
  const half = size / 2;
  const trail = [[0, Rr + 1], [R.range(-2, 2), Rr + 8], [R.range(-4, 4), half * 0.75], [R.range(-3, 3), half - 1]].map(([x, z]) => [r3(x), r3(z)]);
  const ops = [{ op: 'fill', layer: 'grass' }, ...campGroundOps(camp), { op: 'stroke', layer: 'dirt', mode: 'paint', points: trail, radius: 1.4, strength: 1 }];
  const terr = terrainEntity(size, ops, { density: 6 });
  const all = [terr, ...ents];
  const occ = new Occupancy();
  occ.add({ x0: -Rr - 5, x1: Rr + 5, z0: -Rr - 5, z1: Rr + 9 });
  addTrees(all, R, { count: o.size === 'large' ? 60 : o.size === 'small' ? 30 : 44, half, minR: Rr + 6, avoid: (x, z) => Math.abs(x - trail[2][0]) < 3 && z > Rr, species: ['pine', 'pine', 'oak', 'dead'], season: o.season, undergrowth: 0.6, occ });
  return {
    entities: all,
    camp,
    scene: {
      name: camp.name,
      environment: { vista: 'forest', sky: true, skyPreset: 'afternoon', timeOfDay: 17.2, ambient: 1, fog: { enabled: true, color: '#8a8f86', density: 0.006, height: 2.5, falloff: 0.5, noise: 0.6 } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.4, layers: [{ type: 'embers', intensity: 0.15 }] },
      background: { color: '#3a4a2a' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 4, minZ: -half - 4, size: size + 8 },
    },
  };
}

registerEstablishment({
  id: 'monster-camp', label: 'Acampamento de monstros', icon: '👺', cat: 'mapa', styles: null, layouts: CAMP_TRIBES,
  desc: 'Paliçada de estacas pontiagudas, tendas de peles, totens de crânios, fogueira com espeto, jaulas, torres de vigia e saque — goblins, orcs, kobolds ou gnolls com ficha e arma (também na ferramenta 🏠 para pôr dentro de outros mapas)',
  fn: genMonsterCamp,
});
export { genMonsterCamp };
