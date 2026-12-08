// V7 (X3, 42): oficina mecânica tradicional — 🏠 estabelecimento 'garage'. Galpão com porta de garagem, elevador de
// carro (W4: duas colunas com braços, build/garageAssets.js), bancadas, pneus, compressor, tambores, armários de ferramenta, caixas e dois mecânicos NPC (role 'mechanic', uniforme de
// serviceOutfits.js: camisa azul, calça cargo e boné). V8 (w2E2): um carro de passeio sobe no elevador (erguido, capô
// fechado). Os mecânicos consertam o veículo do jogador por veh.maint.hire (pago).
// Extras entram pelo gancho plan.decorate (B já no lugar: origem/rotação do lote), então funcionam também na cidade.
// Só dados (sem THREE): usa assemble/Builder/createEntity, como as outras lojas. garageKind(cyber) é reaproveitado
// pela garagem cyberpunk (build/cyberGarage.js) e pelo lote da cidade (EXTRA_BUILDINGS.garage).
import { makeRng, bySize, r3, pickCar, EXTRA_BUILDINGS, Occupancy, itemBox, registerRoomType } from '../engine/generators.js';
import { assemble, registerEstablishment } from './establishments.js';
import { createEntity } from '../shared/entities.js';
import { serviceMedia } from '../characters/serviceOutfits.js';
import './garageAssets.js'; // W4 (estabelecimentos): elevador de duas colunas, pneus, bancada, compressor, macaco, tambor e manchas de óleo
import '../places/assetsUC.js'; // V8 (U-C, 17/18): capela do portão, braço de solda, holograma de peças, portas blindadas, vigas, hovercar, moto, piso molhado
import { KEL } from '../places/assetsUC.js';
import { decorGarage } from '../places/ucDecor.js'; // V8 (U-C): portões de enrolar abertos, placa e desgaste

// V8 (U-C, 17/18): salões próprios (sem o enchimento aleatório do depósito). Oficina: 4 pontuais 4500 K + painéis de LED; cyberpunk: 4 pontuais ciano/magenta/âmbar/branca fria.
const garageLights = cyber => ctx => {
  const { B, L, by, rect: r, circuit } = ctx;
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, dx = (r.x1 - r.x0) / 4, dz = (r.z1 - r.z0) / 4;
  const cols = cyber ? [{ color: '#00e5ff' }, { color: '#ff2fb0' }, { color: '#ffb000' }, { color: '#cfe8ff' }] : [{}, {}, {}, {}];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], k) => B.light(cx + sx * dx, by + 2.6, cz + sz * dz, { kelvin: 4500, ...cols[k], intensity: cyber ? 4.2 : 5.5, distance: cyber ? 10 : 11, level: L, circuit, name: cyber ? 'Luz neon da garagem' : 'Luz da oficina (4500 K)' }));
};
const garageRoom = cyber => ({ label: cyber ? 'Garagem cyberpunk' : 'Oficina', hub: true, noFill: true, floor: { modern: 'concrete', medieval: 'planks' }, lights: garageLights(cyber),
  furnish(ctx) { const i = ctx.F.inner; ctx.F.deco('uc-ceiling-leds', (i.x0 + i.x1) / 2, (i.z0 + i.z1) / 2, 0, { y: 2.96, params: { w: r3(i.x1 - i.x0 - 1.4), d: r3(i.z1 - i.z0 - 1.6), rows: 4, color: cyber ? '#9fdcff' : KEL.k4500, i: cyber ? 1.8 : 2.6 } }); } });
registerRoomType('garage-floor', garageRoom(false));
registerRoomType('cygarage-floor', garageRoom(true));

const TITLES = ['Oficina do Zé', 'Auto Center Dourado', 'Mecânica Ponte Velha', 'Oficina Rápida Sul', 'Oficina Central'];
// W4 (estabelecimentos): elevador de duas colunas (pack:car-lift); o carro fica erguido com as rodas a LIFT_RAISE do piso
const LIFT_RAISE = 1.0;

/** V8 (E): mecânico cyberpunk: boneco com braço cibernético (acc.cyberarm, lado pelo seed). Sem uniforme de comércio. */
function cyberMechMedia(seed, name) {
  const m = serviceMedia('mechanic', seed, name, { era: 'cyberpunk' });
  if (!m?.recipe) return m;
  const acc = { ...(m.recipe.acc || {}), cyberarm: { id: seed % 2 ? 'left' : 'right', color: '#8a8f97' } };
  return { ...m, recipe: { ...m.recipe, acc } };
}

/** Conteúdo da oficina dentro do galpão (B já no lugar: B.V/B.R convertem coordenadas locais). */
function decorateGarage(B, { W, D, cyber, lite, R2, title }) {
  if (!lite) decorGarage(title, { cyber })(B, { W, D }); // V8 (U-C): portões de enrolar (ou blindados), capelas/molduras, placa e desgaste das paredes
  const hx = W / 2 - 1.8, hz = -D / 2 + 1.6; // canto do fundo (bancadas e armários)
  // elevador de carro: duas colunas com braços e apoios no centro da oficina (o carro fica erguido sobre ele)
  B.item('car-lift', 0, 0.02, 0, 0, { name: 'Elevador de carro', params: { raise: LIFT_RAISE, color: cyber ? '#00b8d9' : '#d9a21b' } });
  B.item('tool-cabinet', -hx, 0, hz, 0, {});
  B.item('tool-cabinet', -hx + 1.2, 0, hz, 0, {});
  B.item('crate-wood', hx, 0, hz, 0, {});
  B.item('crate-wood', hx - 0.9, 0, hz, 0, {});
  B.item('crate-wood', hx, 0, hz + 0.9, 0, {});
  B.item('crate-wood', -hx, 0, -hz - 0.4, 0, {});
  // W4 (estabelecimentos): bancadas com ferramentas na parede leste, compressor, macaco, pneus, tambores e manchas de óleo. Cada peça tenta
  // uma lista de lugares e só entra onde não bate no mobiliário que o cômodo já tem (o galpão da cidade ganha armários/freezer sorteados).
  const occ = new Occupancy();
  for (const e of B.ents) {
    if (e.kind !== 'prop' || !String(e.primitive || '').startsWith('pack:') || (e.collider || 'box') === 'none') continue;
    const X = e.position[0], Z = e.position[2];
    occ.add(itemBox(e.primitive.slice(5), (X - B.ox) * B.c - (Z - B.oz) * B.s, (X - B.ox) * B.s + (Z - B.oz) * B.c, (e.rotation?.[1] || 0) - B.th, 0.1));
  }
  occ.add({ x0: -1.6, x1: 1.6, z0: -1.4, z1: 1.4 }); // área do elevador
  const put = (id, cands, rot, opts = {}, box = null) => {
    for (const [x, z] of cands) {
      const b = box ? { x0: x - box[0] / 2, x1: x + box[0] / 2, z0: z - box[1] / 2, z1: z + box[1] / 2 } : itemBox(id, x, z, rot, 0.1);
      if (!occ.free(b)) continue;
      occ.add(b);
      B.item(id, x, 0.02, z, rot, opts);
      return true;
    }
    return false;
  };
  const wx = W / 2 - 0.62, zmax = D / 2 - 1.6, east = [-0.9, 1.2, -3.1, 3.3, -5.2, 5.4, -7.0, 7.2].filter(z => Math.abs(z) <= zmax).map(z => [wx, z]);
  put('workbench', east, -Math.PI / 2); put('workbench', east, -Math.PI / 2);
  const back = [1.3, 2.1, 3.0, 4.4, -3.6, -4.6, 5.4, 6.0].filter(x => Math.abs(x) <= W / 2 - 1).map(x => [x, -D / 2 + 0.75]);
  put('tire-stack', back, 0, { params: { n: 4, seed: 0 } });
  put('tire-stack', back, 0.3, { params: { n: 3, seed: 1 } });
  put('tire-stack', back.map(([x, z]) => [x + 0.5, z]), 0, { params: { n: 4, stand: 1, seed: 2 } }, [1.7, 0.6]);
  if (!lite) {
    put('air-compressor', east, -Math.PI / 2);
    put('floor-jack', [[2.4, 2.5], [-2.4, -2.5], [3.0, -2.8]], 0.5);
    const drums = [-2.4, -1.7, -3.2, -4.0, -5.0].filter(x => Math.abs(x) <= W / 2 - 1).map(x => [x, -D / 2 + 0.72]);
    put('oil-drum', drums, 0, { params: { color: cyber ? '#6a2a8a' : '#2a4f8a' } });
    put('oil-drum', drums, 0, { params: { color: '#a02a2a' } });
    for (const [x, z, sd] of [[0.5, 0.6, 0], [-0.9, -1.7, 1], [1.2, D / 2 - 2.6, 2], [wx - 1.4, 0.4, 3]]) B.item('oil-stain', x, 0.045, z, x * 1.7, { params: { seed: sd } });
    if (!cyber) for (const [x, z, sd, k] of [[-2.6, 2.4, 2, 1.8], [1.8, -2.9, 0, 1.6], [3.4, D / 2 - 3.6, 3, 1.9], [-W / 2 + 3, -1.0, 1, 1.7], [0, D / 2 - 1.8, 0, 2.2]]) B.item('oil-stain', x, 0.05, z, x * 2.1, { scale: [k, 1, k], params: { seed: sd } }); // V8 (U-C, 17): manchas de óleo grandes e espalhadas
  }
  // diagnóstico holográfico e letreiro de neon (só props que já existem). lite = lote da cidade: sem eles (orçamento de desenhos)
  if (cyber && !lite) {
    // V8 (U-C, 18): vigas de aço, dutos e cabos no forro; piso de concreto molhado (roughness 0,25); poças refletivas; braços de solda, hologramas de peças, hovercar e moto; neons ciano/magenta/âmbar
    B.prop('pack:uc-cy-beams', 0, 2.95, 0, 0, { name: 'Vigas, dutos e cabos', collider: 'none', params: { w: r3(W - 0.6), d: r3(D - 0.6) } });
    B.prop('pack:uc-cy-wetfloor', 0, 0.02, 0, 0, { name: 'Piso molhado', collider: 'none', params: { w: r3(W - 0.5), d: r3(D - 0.5) } });
    for (const [x, z, s] of [[-3.4, 3.8, 2.4], [3.6, -3.4, 2.0], [-1.2, -4.4, 1.6], [4.4, 3.6, 2.2], [0.8, 2.6, 1.4], [-5.2, -1.0, 1.8]]) if (Math.abs(x) < W / 2 - 1 && Math.abs(z) < D / 2 - 1) B.item('puddle', x, 0.03, z, x * 1.3 + z, { collider: 'none', params: { s } });
    put('uc-cy-arm', [[3.6, -0.4], [3.6, 1.6], [4.6, -2.2]], -Math.PI / 2, { params: { color: '#ffb000' } });
    put('uc-cy-arm', [[-3.6, -0.4], [-3.6, 1.6], [-4.6, -2.2]], Math.PI / 2, { params: { color: '#00b8d9' } });
    put('uc-cy-holo', [[-W / 2 + 1.6, D / 2 - 2.6], [-W / 2 + 1.6, D / 2 - 4.0], [W / 2 - 1.6, D / 2 - 2.6]], 0, { params: { y: 1.05 } });
    put('uc-cy-holo', [[W / 2 - 1.6, D / 2 - 2.6], [W / 2 - 1.6, D / 2 - 4.2], [-W / 2 + 1.6, D / 2 - 4.2]], 0, { params: { y: 1.05 } });
    put('uc-cy-hovercar', [[-W / 2 + 1.7, -D / 2 + 3.3], [-W / 2 + 1.7, -D / 2 + 3.3 + 4.4]], 0, { params: { color: '#1b2030', glow: '#00e5ff' } });
    put('uc-cy-bike', [[W / 2 - 1.0, -D / 2 + 1.9], [W / 2 - 1.0, -D / 2 + 3.9], [W / 2 - 2.0, -D / 2 + 1.9]], Math.PI, { params: { color: '#2a1a3a', glow: '#ff2fb0' } });
    for (const [y, c, l] of [[2.05, '#00e5ff', W - 2.4], [2.4, '#ff2fb0', W - 4], [1.7, '#ffb000', W - 5]]) B.item('uc-cy-neon', 0, y, -D / 2 + 0.17, 0, { collider: 'none', params: { l: r3(l), color: c } });
    for (const s of [-1, 1]) B.item('uc-cy-neon', s * (W / 2 - 0.17), 2.2, 0, -s * Math.PI / 2, { collider: 'none', params: { l: r3(D - 3), color: s < 0 ? '#ff2fb0' : '#00e5ff' } });
    // W4 (estabelecimentos): o letreiro ficava flutuando (y 2,4 + y do modelo 3 = 5,4 m e de lado para a parede): agora encostado
    // na parede oeste, virado para o salão (braços de fixação tocam a parede), altura 2,5 m
    B.item('neon-anim', -W / 2 + 0.5, 0, -3.5, Math.PI / 2, { params: { text: 'OFICINA', color: '#00e5ff', mode: 'flicker', w: 3, y: 2.5 } });
  }
  // dois mecânicos NPC: um em cada lado do elevador, de frente para a porta
  const mech = (x, z, name, nm) => {
    const seed = Math.floor(R2.next() * 1e9);
    const [px, py, pz] = B.V(x, 0.02, z);
    B.push(B._g(createEntity('token', {
      name, position: [r3(px), r3(py), r3(pz)], facing: B.R(Math.PI / 2), disposition: 'neutral', level: 0,
      npc: { role: 'mechanic', seed, ...(cyber ? { era: 'cyberpunk' } : {}) }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' },
      media: cyber ? cyberMechMedia(seed, name) : serviceMedia('mechanic', seed, name),
    })));
  };
  const names = cyber ? ['Bolt', 'Nyx'] : ['Seu Antônio', 'Dona Lúcia', 'Tiãozinho'];
  mech(-2.3, 0.7, names[0]); // W4 (estabelecimentos): ao lado das colunas do elevador (x ±1,35)
  mech(2.3, -0.7, names[1]);
  // carro de passeio sobre o elevador (erguido nos apoios, capô fechado: o motor se vê pela visão do motor)
  const v = pickCar(R2);
  const car = B.vehicle(v.kind === 'police' || v.kind === 'taxi' || v.kind === 'motorcycle' ? 'sedan' : v.kind, 0, LIFT_RAISE - 0.02, 0, 0, { color: v.color, name: 'Carro no elevador' });
  if (car && B.groupId) car.groupId = B.groupId;
  if (!cyber) B.note?.(0, -D / 2 + 0.6, { name: 'Oficina', title, text: 'Cheiro de óleo e borracha. Chegue perto de um mecânico com o seu token e clique no carro (ou no motor, com o capô aberto) para contratar o conserto.', icon: '🔧', hidden: false });
}

/** Gerador de oficina. cyber = true troca o letreiro, a luz e os NPCs (ver build/cyberGarage.js). */
export function garageKind({ cyber = false, lite = false } = {}) {
  return (o, R) => {
    const W = bySize(o, [14, 17, 20]), D = bySize(o, [14, 17, 20]);
    const title = cyber ? R.pick(['Garagem Cromo Neon', 'Ponto Zero Motors', 'Chrome & Circuito']) : R.pick(TITLES);
    // V8 (U-C): salão próprio (garage-floor / cygarage-floor); o lote cyberpunk enxuto (lite) segue com o depósito de antes
    const rooms = [{ x0: -W / 2, x1: W / 2, z0: -D / 2, z1: D / 2, type: lite ? 'stockroom' : cyber ? 'cygarage-floor' : 'garage-floor', storefront: true }];
    const extraDoors = lite ? [] : [{ axis: 'z', c: D / 2, t0: r3(-W / 2 + 1.2), t1: r3(-W / 2 + 4.2), name: 'Portão de enrolar (esquerdo)' }, { axis: 'z', c: D / 2, t0: r3(W / 2 - 4.2), t1: r3(W / 2 - 1.2), name: 'Portão de enrolar (direito)' }];
    const R2 = makeRng(`garage-${o.seed ?? 1}-${title}`);
    const decorate = (B, ctx) => decorateGarage(B, { W: ctx.W, D: ctx.D, cyber, lite, R2, title });
    const base = assemble({ ...o, style: 'modern' }, R, {
      W, D, floors: [{ rooms, extraDoors }], entrance: { x: W / 2, width: 3.6 }, title, shopName: title, signColor: cyber ? '#00e5ff' : '#ffd23f', decorate,
      facade: cyber && lite ? null : 'garage', // V8 (U-C): fachada própria (portões + placa em ucDecor.decorGarage); o lote cyber enxuto segue com o neon
    }, { title });
    if (cyber) base.scene = { ...base.scene, environment: { sky: true, skyPreset: 'night', timeOfDay: 23, ambient: 0.55, fog: { enabled: true, color: '#1b2236', density: 0.014, height: 5, falloff: 0.25, noise: 0.5 } } };
    return base;
  };
}

registerEstablishment({
  id: 'garage', label: 'Oficina mecânica', icon: '🔧',
  desc: 'Galpão com porta de garagem, elevador de carro, armários de ferramenta, caixas empilhadas e dois mecânicos',
  fn: garageKind(), modernOnly: true,
});

// Lote da cidade moderna (city.js: CITY_KINDS.garage, AUTO_CITY). A cidade passa origem/rotação soltas: viram o.place.
const GARAGE_CITY = garageKind();
EXTRA_BUILDINGS.garage = o => GARAGE_CITY({ ...o, place: { origin: o.origin, rotation: o.rotation, baseY: o.baseY, theme: o.theme } }, makeRng(`garage-city-${o.seed}`));
// Lote cyberpunk da cidade (themeCity.js 'cy-garage'): versão enxuta (sem holograma e neon), para caber no orçamento de desenhos.
export const cyberLotGarage = garageKind({ cyber: true, lite: true });
