// V7 (X3, 42): oficina mecânica tradicional — 🏠 estabelecimento 'garage'. Galpão com porta de garagem, elevador de
// carro (plataforma), armários de ferramenta, caixas empilhadas e dois mecânicos NPC (role 'mechanic', uniforme de
// serviceOutfits.js: camisa azul, calça cargo e boné). V8 (w2E2): um carro de passeio sobe no elevador (erguido, capô
// fechado). Os mecânicos consertam o veículo do jogador por veh.maint.hire (pago).
// Extras entram pelo gancho plan.decorate (B já no lugar: origem/rotação do lote), então funcionam também na cidade.
// Só dados (sem THREE): usa assemble/Builder/createEntity, como as outras lojas. garageKind(cyber) é reaproveitado
// pela garagem cyberpunk (build/cyberGarage.js) e pelo lote da cidade (EXTRA_BUILDINGS.garage).
import { makeRng, bySize, r3, pickCar, EXTRA_BUILDINGS } from '../engine/generators.js';
import { assemble, registerEstablishment } from './establishments.js';
import { createEntity } from '../shared/entities.js';
import { serviceMedia } from '../characters/serviceOutfits.js';

const TITLES = ['Oficina do Zé', 'Auto Center Dourado', 'Mecânica Ponte Velha', 'Oficina Rápida Sul', 'Oficina Central'];
const PLATFORM_TOP = 0.16; // topo do elevador (plataforma de 0,14 m sobre o piso)

/** V8 (E): mecânico cyberpunk: boneco com braço cibernético (acc.cyberarm, lado pelo seed). Sem uniforme de comércio. */
function cyberMechMedia(seed, name) {
  const m = serviceMedia('mechanic', seed, name, { era: 'cyberpunk' });
  if (!m?.recipe) return m;
  const acc = { ...(m.recipe.acc || {}), cyberarm: { id: seed % 2 ? 'left' : 'right', color: '#8a8f97' } };
  return { ...m, recipe: { ...m.recipe, acc } };
}

/** Conteúdo da oficina dentro do galpão (B já no lugar: B.V/B.R convertem coordenadas locais). */
function decorateGarage(B, { W, D, cyber, lite, R2, title }) {
  const hx = W / 2 - 1.8, hz = -D / 2 + 1.6; // canto do fundo (bancadas e armários)
  // elevador de carro: plataforma de concreto no centro da oficina (o carro sobe sobre ela)
  B.prop('floor', 0, 0.02, 0, 0, { name: 'Elevador de carro', collider: 'none', surface: 'stone', params: { w: 2.4, d: 5, thickness: 0.14, material: 'concrete', color: cyber ? '#3c4150' : '#7d848d' } });
  // bancadas e ferramentas
  B.item('tool-cabinet', -hx, 0, hz, 0, {});
  B.item('tool-cabinet', -hx + 1.2, 0, hz, 0, {});
  B.item('crate-wood', hx, 0, hz, 0, {});
  B.item('crate-wood', hx - 0.9, 0, hz, 0, {});
  B.item('crate-wood', hx, 0, hz + 0.9, 0, {});
  B.item('crate-wood', -hx, 0, -hz - 0.4, 0, {});
  // diagnóstico holográfico e letreiro de neon (só props que já existem). lite = lote da cidade: sem eles (orçamento de desenhos)
  if (cyber && !lite) {
    B.item('hologram', 0, 1.8, -2.4, 0, {});
    B.item('neon-anim', -W / 2 + 0.6, 2.4, 0, 0, {});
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
  mech(-1.6, 0.6, names[0]);
  mech(1.6, -0.6, names[1]);
  // carro de passeio sobre o elevador (erguido, capô fechado: o motor se vê pela visão do motor)
  const v = pickCar(R2);
  const car = B.vehicle(v.kind === 'police' || v.kind === 'taxi' || v.kind === 'motorcycle' ? 'sedan' : v.kind, 0, PLATFORM_TOP, 0, 0, { color: v.color, name: 'Carro no elevador' });
  if (car && B.groupId) car.groupId = B.groupId;
  if (!cyber) B.note?.(0, -D / 2 + 0.6, { name: 'Oficina', title, text: 'Cheiro de óleo e borracha. Chegue perto de um mecânico com o seu token e clique no carro (ou no motor, com o capô aberto) para contratar o conserto.', icon: '🔧', hidden: false });
}

/** Gerador de oficina. cyber = true troca o letreiro, a luz e os NPCs (ver build/cyberGarage.js). */
export function garageKind({ cyber = false, lite = false } = {}) {
  return (o, R) => {
    const W = bySize(o, [14, 17, 20]), D = bySize(o, [14, 17, 20]);
    const title = cyber ? R.pick(['Garagem Cromo Neon', 'Ponto Zero Motors', 'Chrome & Circuito']) : R.pick(TITLES);
    const rooms = [{ x0: -W / 2, x1: W / 2, z0: -D / 2, z1: D / 2, type: 'stockroom', storefront: true }];
    const R2 = makeRng(`garage-${o.seed ?? 1}-${title}`);
    const decorate = (B, ctx) => decorateGarage(B, { W: ctx.W, D: ctx.D, cyber, lite, R2, title });
    const base = assemble({ ...o, style: 'modern' }, R, {
      W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 3.6 }, title, shopName: title, signColor: cyber ? '#00e5ff' : '#ffd23f', decorate,
      facade: cyber ? null : 'garage', // V8 (W2 D6): oficina moderna com fachada fundida (a cyber segue com o neon)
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
