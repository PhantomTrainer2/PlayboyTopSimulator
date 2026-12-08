// V8 (J-B, Fase 7 item 2) — MAPA "Fonte termal (onsen)": aldeia de banhos numa encosta, ao entardecer. Pavilhão aberto de cipreste (hinoki)
// sobre postes, com telhado de verdade, piscina e estações de banho; atrás, TERRAÇOS de pedra em degraus (escada no eixo) com piscinas
// laterais de água azul-leitosa / esmeralda / jade cercadas de rochas vulcânicas molhadas; biombos de bambu trançado, baldes (oke) com
// toalha, bicas de bambu (kakei e shishi-odoshi) despejando água, vapor denso + névoa baixa, lanternas acesas, bambuzais que balançam,
// cerejeiras/bordos/pinheiros orgânicos soltando pétalas ao vento e campos de flores animados.
// Substitui o tipo de mapa 'onsen' (o estabelecimento genOnsen de places/gen.js continua existindo e é o que a vila feudal embute:
// generateEstablishment('onsen', { layout: 'feudal' }) não muda). As piscinas são 'pack:onsen-pool' reais: "Entrar na fonte termal"
// (places/onsen.js) funciona em todas, nos terraços também (o ponto de saída cai no piso do terraço).
import { registerMapType, MAP_TYPES, makeRng, r3, bySize, Builder, terrainEntity } from '../engine/generators.js';
import './gen.js'; // registra o tipo 'onsen' antigo ANTES, para este vir por cima (e herdar rótulo/layouts)
import './assetsOnsen.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { onsenMenu } from './products.js';
import { seatsOf, SEAT_H } from './onsenData.js';

const PETALS = [{ k: 'petal', c: ['#f8c3d6', '#f4a6c2', '#ffd6e4'] }, { k: 'petal', c: ['#ffffff', '#fdeef4', '#fbd9e6'] }];
const TREES = {
  sakura: { season: 'spring', h: [4.6, 6.8], name: 'Cerejeira (sakura)' },
  momiji: { season: 'autumn', h: [4.4, 6.2], name: 'Bordo (momiji)' },
  matsu: { season: 'summer', h: [5, 7.4], name: 'Pinheiro japonês (matsu)' },
};
const overlap = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;

function genOnsenMap(o, R) {
  const feudal = (o.layout || 'feudal') !== 'modern';
  const si = { small: 0, medium: 1, large: 2 }[o.size] ?? 1;
  const size = bySize(o, [62, 74, 90]), half = size / 2;
  const PZ = 10, PW = 11, PD = 7.6, DECK = 0.28; // pavilhão (centro z, largura, profundidade) e altura do piso do deque
  const ops = [{ op: 'fill', layer: 'grass' }];
  const ents = [terrainEntity(size, ops, { density: 5, height: 0.3 })];
  const B = new Builder({ groupId: null, theme: feudal ? 'feudal' : 'japan' });
  B.ents = ents;
  const lights = o.lights !== false, furnish = o.furnish !== false;
  const era = feudal ? 'feudal' : null;
  const used = [];
  const free = b => !used.some(u => overlap(b, u));
  const take = b => { if (!free(b)) return false; used.push(b); return true; };
  const box = (x, z, w, d) => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });

  // ------------------------------------------------------------ terraços (stone steps up the slope, -Z = behind) + pavilhão
  const tiers = [{ y: 0, z: -0.5, w: 22, d: 8 }, { y: 0.5, z: -7.5, w: 17, d: 5.5 }];
  if (si >= 1) tiers.push({ y: 1.0, z: -12.4, w: 12.5, d: 4.6 });
  const backZ = Math.min(...tiers.map(t => t.z - t.d / 2));
  for (const t of tiers) {
    B.prop('pack:onsen-terrace', 0, t.y, t.z, 0, { name: 'Terraço de pedra', collider: 'none', surface: 'stone', params: { w: t.w, d: t.d, h: 0.5, deck: 'stone', seed: R.int(1, 99), stairW: 2.2 } });
    used.push(box(0, t.z, t.w + 1, t.d + 1.5));
  }
  B.prop('pack:onsen-pavilion', 0, 0, PZ, 0, { name: 'Pavilhão de cipreste (hinoki)', collider: 'markers', surface: 'wood', params: { w: PW, d: PD, h: 3.3, seed: R.int(1, 99) } });
  used.push(box(0, PZ, PW + 4, PD + 4));
  // chão sob tudo: pedra molhada nos terraços e no pátio, caminho de lajes da entrada até o pavilhão
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [[-9, -4], [9, -4]], radius: 8, strength: 1 });
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [[-5, PZ], [5, PZ]], radius: 6, strength: 1 });
  ops.push({ op: 'stroke', layer: feudal ? 'dirt' : 'stone', mode: 'paint', points: [[0, half - 2], [0, PZ + PD / 2 + 1]], radius: 1.7, strength: 1 });

  // ------------------------------------------------------------ piscinas
  const variants = R.shuffle(['milky', 'emerald', 'jade']);
  let vi = 0;
  const pools = [];
  const addPool = (x, y, z, w, d, name, vv) => {
    const pool = B.item('onsen-pool', x, y + 0.01, z, 0, { name, params: { w: r3(w), d: r3(d), variant: vv || variants[vi++ % 3] } });
    pool.id ||= uid('e');
    pool.heat = { power: 14, radius: r3(Math.max(w, d) / 2 + 0.6), melt: 1.5 }; // água quente: fonte de calor do pacote O
    pools.push({ pool, px: x, py: y, pz: z, pw: w, pd: d });
    return pool;
  };
  addPool(0, DECK, PZ + 0.1, 5.2, 3.2, 'Fonte termal (pavilhão)', 'jade');
  for (const s of [-1, 1]) addPool(s * 6.2, 0.5, -0.8, 5, 3.4, s < 0 ? 'Fonte termal (terraço baixo, esquerda)' : 'Fonte termal (terraço baixo, direita)');
  for (const s of [-1, 1]) addPool(s * 5.2, 1.0, -7.6, 5.4, 3.2, s < 0 ? 'Fonte termal (terraço médio, esquerda)' : 'Fonte termal (terraço médio, direita)');
  if (si >= 1) addPool(0, 1.5, -12.4, 6, 3, 'Fonte termal (terraço alto)');

  // ------------------------------------------------------------ objetos do pavilhão
  if (furnish) {
    for (const x of [-3.8, -2.45, 2.45, 3.8]) B.item('wash-station', x, DECK, PZ - 2.75, 0, {});
    for (const s of [-1, 1]) B.item('basket-shelf', s * 4.78, DECK, PZ - 1.1, -s * Math.PI / 2, {});
    B.item('bench-wood', 3.4, DECK, PZ + 3.05, Math.PI, {});
    for (const x of [-3.4, 3.4]) B.item('oke', x, DECK, PZ + 1.0, R.range(0, 6.28), { collider: 'none', params: { towel: 1, water: R.chance(0.4) ? 1 : 0 } });
    for (const [x, z] of [[-1.7, PZ - 1.0], [1.7, PZ + 2.3]]) B.item('chochin', x, DECK, z, 0, { collider: 'none', params: { text: '湯', y: 2.75 } });
    // recepção: balcão com atendente (a mesma loja do onsen em construção)
    const shop = { kind: 'general', name: 'Recepção do onsen', style: 'modern', items: onsenMenu() };
    B.item('shop-counter', -3.95, DECK, PZ + 2.8, Math.PI / 2, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Recepção' });
    if (o.npcs !== false) {
      const sd = Math.floor(R.next() * 1e9);
      B.push(createEntity('token', {
        name: `Atendente ${R.pick(['Yumi', 'Kenta', 'Hana', 'Daichi', 'Sakura'])}`, position: [-4.85, DECK, r3(PZ + 2.8)], facing: 0, disposition: 'neutral', level: 0, groupId: null,
        npc: { role: 'cashier', seed: sd, ...(era ? { era } : {}) }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, shop,
      }));
    }
    if (!feudal) B.item('vending-jp', 4.9, DECK, PZ + 2.9, -Math.PI / 2, {});
  }
  B.item('onsen-sign', 1.68, DECK, PZ + PD / 2 - 0.25, 0, { name: 'Noren do onsen', params: { text: 'ゆ', color: feudal ? '#1d3557' : '#7a1f24' } });

  // ------------------------------------------------------------ decoração dos terraços
  const poolsOnTier = t => pools.filter(p => Math.abs(p.py - t.y - 0.5) < 0.01 && p.pz > t.z - t.d / 2 && p.pz < t.z + t.d / 2);
  tiers.forEach((t, ti) => {
    const top = t.y + 0.5;
    // lanternas de pedra dos dois lados da escada que sobe para o terraço (a luz de verdade só em algumas: orçamento)
    for (const s of [-1, 1]) {
      const lz = t.z + t.d / 2 + 0.55, lx = s * 1.95;
      B.item('stone-lantern', lx, t.y, lz, 0, {});
      if (lights && (ti === 0 || s < 0)) B.light(lx, t.y + 1.3, lz, { kelvin: feudal ? 2000 : 2600, intensity: 2.8, distance: 9, animation: 'flicker', animStrength: 0.25, name: 'Lanterna de pedra' });
    }
    // rochas vulcânicas molhadas nas quinas, baldes e biombos de bambu trançado nas bordas laterais
    for (const s of [-1, 1]) {
      B.item('volcanic-rock', s * (t.w / 2 - 1.1), top, t.z + t.d / 2 - 1.0, R.range(0, 6.28), { collider: 'none', params: { seed: R.int(1, 99), n: 7, r: 0.7 } });
      B.item('volcanic-rock', s * (t.w / 2 - 1.3), top, t.z - t.d / 2 + 0.9, R.range(0, 6.28), { collider: 'none', params: { seed: R.int(1, 99), n: 5, r: 0.5 } });
      if (furnish) for (const zz of [-t.d * 0.26, t.d * 0.26]) B.item('bamboo-screen', s * (t.w / 2 - 0.35), top, t.z + zz, Math.PI / 2, { params: { l: r3(Math.min(3, t.d * 0.46)), h: 1.8 } });
    }
    for (const p of poolsOnTier(t)) {
      if (!furnish) break;
      const sgn = Math.sign(p.px) || 1;
      B.item('oke', p.px + sgn * (p.pw / 2 + 0.95), top, p.pz + R.range(-0.5, 0.9), R.range(0, 6.28), { collider: 'none', params: { towel: 1, water: R.chance(0.5) ? 1 : 0 } });
      B.item('oke', p.px - sgn * (p.pw / 2 + 0.95), top, p.pz + p.pd / 2 + 0.7, R.range(0, 6.28), { collider: 'none', params: { towel: R.chance(0.7) ? 1 : 0 } });
    }
    // névoa de vapor baixa sobre o terraço (1 desenho)
    B.item('onsen-mist', 0, top + 0.05, t.z - 0.2, 0, { collider: 'none', params: { w: r3(t.w * 0.8), d: r3(t.d * 0.8), y: 0 } });
  });
  // bicas shishi-odoshi: nas pontas do terraço alto (ou do médio, no mapa pequeno), viradas para a água
  if (furnish) {
    const hi = tiers[tiers.length - 1], hy = hi.y + 0.5;
    if (si >= 1) for (const s of [-1, 1]) B.item('shishi-odoshi', s * 4.9, hy, hi.z + 0.1, -s * Math.PI / 2, { params: { seed: R.int(1, 40) } });
    else for (const s of [-1, 1]) B.item('shishi-odoshi', s * 7.9, hy, -7.5, -s * Math.PI / 2, { params: { seed: R.int(1, 40) } });
  }
  // vapor do pavilhão
  B.item('onsen-mist', 0, DECK + 0.05, PZ, 0, { collider: 'none', params: { w: 8, d: 5, y: 0 } });
  // luzes do pavilhão (lanternas de papel penduradas)
  if (lights) for (const s of [-1, 1]) B.light(s * 3.2, 2.7, PZ - 0.4, { kelvin: feudal ? 2300 : 2900, intensity: 3.6, distance: 9.5, animation: 'flicker', animStrength: 0.15, name: 'Luz do pavilhão' });

  // ------------------------------------------------------------ vegetação: bambuzais, campos de flores e árvores orgânicas
  const nTrees = bySize(o, [10, 14, 18]);
  // bambuzais ao fundo (atrás do terraço mais alto) e nas laterais
  const gz = backZ - 3.2;
  for (let k = 0, n = si + 4; k < n; k++) {
    const x = -half * 0.55 + (k + 0.5) * (half * 1.1 / n) + R.range(-1, 1), w = r3(R.range(5.2, 7.2)), d = r3(R.range(3.2, 4.6)), zz = r3(gz - R.range(0, 1.4));
    if (Math.abs(x) > half - 4 || !take(box(x, zz, w, d))) continue;
    B.item('bamboo-grove', x, 0, zz, 0, { name: 'Bambuzal', collider: 'none', params: { w, d, h: r3(R.range(6, 8)), seed: R.int(1, 99) } });
  }
  for (const s of [-1, 1]) for (let k = 0; k < si + 2; k++) {
    const x = s * (tiers[0].w / 2 + 3.2 + R.range(0, 3.5)), z = R.range(backZ + 1, 5), w = r3(R.range(3.2, 4.6)), d = r3(R.range(5, 7.5));
    if (!take(box(x, z, w, d))) continue;
    B.item('bamboo-grove', x, 0, z, 0, { name: 'Bambuzal', collider: 'none', params: { w, d, h: r3(R.range(5.6, 7.6)), seed: R.int(1, 99) } });
  }
  // campos de flores animados no gramado da frente (os dois lados do caminho)
  for (let k = 0, n = 2 + si; k < n; k++) {
    const s = k % 2 ? 1 : -1, r = r3(R.range(3.8, 5.2)), x = s * R.range(8.5, 13), z = PZ + PD / 2 + 3.5 + Math.floor(k / 2) * 9 + R.range(0, 2);
    if (z + r > half - 3 || !take(box(x, z, r * 2 + 1, r * 2 + 1))) continue;
    B.item('flower-field', x, 0, z, R.range(0, 6.28), { collider: 'none', params: { seed: R.int(1, 99), r } });
  }
  used.push(box(0, (PZ + PD / 2 + half) / 2, 4, half - PZ - PD / 2 + 4)); // corredor do caminho
  // árvores orgânicas (mesmo gerador da vila medieval) em volta
  for (let k = 0, t = 0; k < nTrees && t < 400; t++) {
    const x = R.range(-half + 3, half - 3), z = R.range(-half + 3, half - 3), sp = R.pick(['sakura', 'sakura', 'sakura', 'momiji', 'matsu']), jt = TREES[sp];
    if (!take(box(x, z, 3.4, 3.4))) continue;
    B.prop('tree', x, 0, z, R.range(0, 6.28), { name: jt.name, collider: 'markers', surface: 'grass', params: { species: sp, season: jt.season, height: r3(R.range(jt.h[0], jt.h[1])), seed: R.int(1, 99999), wind: 0.6 } });
    k++;
  }

  // ------------------------------------------------------------ banhistas sentados na água
  if (o.npcs !== false) {
    for (const { pool, px, py, pz } of pools) {
      const seats = seatsOf(pool), n = Math.min(seats.length, R.int(1, 3));
      for (let k = 0; k < n; k++) {
        const sl = (k * 3) % seats.length, s = seats[sl];
        B.push(createEntity('token', {
          name: `Banhista ${R.pick(['Takeshi', 'Mei', 'Haruki', 'Aoi', 'Sora', 'Ren', 'Yuki'])}`, position: [r3(px + s.seat[0]), r3(py + 0.01), r3(pz + s.seat[1])], facing: r3(Math.atan2(-s.seat[1], -s.seat[0])),
          disposition: 'neutral', level: 0, npc: { role: 'bather', seed: Math.floor(R.next() * 1e9), era }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' },
          pose: 'sit', expression: 'serene', furniture: { id: pool.id, slot: sl, mode: 'sit', h: SEAT_H, recline: 0.18, stand: [r3(px + s.out[0]), r3(py + 0.01), r3(pz + s.out[1])] },
        }));
      }
    }
  }
  const name = R.pick(['Onsen Yukemuri', 'Termas Kawaguchi', 'Onsen da Montanha', 'Sentō Sakura-yu', 'Onsen Tsuki-no-Yu']);
  B.note(0, half - 3, { name: 'Entrada', title: name, text: 'Ao entardecer: vapor subindo das pedras molhadas, lanternas acesas, bambu balançando e pétalas ao vento. Clique numa fonte → "♨️ Entrar na fonte termal". O pavilhão tem recepção e vestiário aberto; as fontes em terraços sobem pela escada do meio.', icon: '♨️', hidden: false });
  // queda de pétalas de sakura ao redor da câmera, sincronizada com o vento (driver grass.fall de mods/nature.js)
  ents[0].grass = { ...ents[0].grass, biome: 'japan', fall: { rate: 2.4, items: PETALS } };
  return {
    entities: B.ents,
    scene: {
      name,
      environment: { sky: true, skyPreset: 'afternoon', timeOfDay: 18.9, ambient: 0.85, vista: 'mountains', fog: { enabled: true, color: '#c9bfcf', density: 0.014, height: 3.6, falloff: 0.4, noise: 0.6 } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.5, layers: [], wind: [0.9, 0.35], gust: 0.55, windRandom: 0.45 },
      background: { color: '#3d5a30' }, grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 5, minZ: -half - 5, size: size + 10 },
    },
  };
}

// o tipo 'onsen' (rótulo, ícone, layouts) vem do estabelecimento; aqui só a descrição e o gerador novo
const prev = MAP_TYPES.find(t => t.id === 'onsen');
registerMapType({
  ...(prev || { id: 'onsen', label: 'Fonte termal (onsen)', icon: '♨️', cat: 'tema', layouts: [['feudal', 'Japão feudal'], ['modern', 'Japão moderno']] }),
  desc: 'Casa de banho ao entardecer: pavilhão aberto de cipreste com telhado de telhas, piscinas em terraços de pedra (água azul-leitosa, esmeralda e jade) cercadas de rochas vulcânicas molhadas, bicas de bambu, vapor denso, lanternas, biombos de bambu trançado, bambuzais balançando e cerejeiras soltando pétalas',
}, genOnsenMap);
export { genOnsenMap };
