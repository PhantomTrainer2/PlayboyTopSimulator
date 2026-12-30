// Catálogo: registra veículos ('veh:*'), montarias ('mount:*') e objetos de combustível como
// primitivas do catálogo de objetos (categorias "Veículos", "Montarias", "Posto e combustível").
import { registerPrimitive, getPrimitive } from '../engine/primitives.js';
import { buildCar, CAR_SPECS } from './cars.js';
import { bicycle, helicopter, airplane, speedboat, ship, carriage, cart, fuelPump, gasStation, jerrycan, ramp } from './models.js';
import { motorcycle } from './moto.js';
import { buildTruck } from './trucks.js';
import { buildFireTruck } from '../firewater/firetruck.js';
import { buildWarTank, buildWarWalker, buildWarColossus, buildWarArtillery, buildWarTransport, buildWarFighter } from './warVehicles.js'; // V7 (Z, 45): tanque de guerra genérico; V8 W2 (H): máquinas de guerra
import { skateboard } from './skate.js';
import { psychicElephant } from './psychic.js';
import { buildMount } from './mounts.js';
import { buildSpinner, SPINNER_COLORS } from './spinner.js'; // V9 (F7)
import { M } from './kit.js';
import { mergeStatic } from '../engine/optimize.js';

/** Vidros ficam separados (cada janela quebra sozinha): não entram na junção estática do PropView. */
function tagGlass(root) {
  const glass = M.glass(), dark = M.glassDark();
  root.traverse(o => { if (o.isMesh && (o.material === glass || o.material === dark)) { o.userData.noMerge = true; o.userData.glass = true; } });
}

/**
 * V7 (V4, 3): carro parado com menos desenhos. As peças estáticas (sem animação e sem referência de código: pintura
 * com verniz, vidros, faróis/lanternas, portas, capô e tampa, e tudo que é parte animada) ficam como estão; o resto
 * vira uma malha por material (mergeStatic). Antes eram ~25 malhas por carro, cada uma com a sua passada de sombra.
 */
function fuseCar(root, parts) {
  const mark = o => { if (o && o.isObject3D) o.userData.noMerge = true; };
  for (const m of parts?.paintMeshes || []) mark(m);
  for (const d of parts?.doors || []) mark(d);
  for (const v of Object.values(parts?.lamps || {})) (Array.isArray(v) ? v : [v]).forEach(mark);
  root.traverse(o => {
    if (o.name && /lamp|sig|hood|trunk|door|head|tail|beacon|wheel|tire|rim/i.test(o.name)) mark(o);
    if (o.isMesh && o.material?.isMeshPhysicalMaterial && o.material.clearcoat > 0) mark(o);
  });
  mergeStatic(root, { minGroup: 2 });
}

export const VEHICLES = new Map(); // id → { id, label, icon, build(params) → { root, parts, meta } }

function def(id, label, icon, build, { category = 'Veículos', defaults = {}, collider = 'box', surface = 'metal', hp = 100, fuse = false } = {}) {
  // o colisor dos veículos é calculado pelo gerenciador (caixas do meta, acompanhando o movimento)
  VEHICLES.set(id, { id, label, icon, build });
  registerPrimitive(id, {
    label, category, icon, defaults, collider, surface,
    interact: { type: 'vehicle', state: 'closed', hp, maxHp: hp },
    build(params, ctx) {
      const res = build(params || {}, ctx);
      const root = res.root;
      tagGlass(root);
      if (fuse) fuseCar(root, res.parts); // V7 (V4, 3)
      root.userData.animated = true;
      root.userData.veh = { id, parts: res.parts, meta: res.meta, entityId: ctx?.entity?.id };
      return root;
    },
  });
}

export const isVehiclePrim = id => typeof id === 'string' && VEHICLES.has(id);

export function registerAll() {
  if (VEHICLES.size) return;
  const cars = [
    ['sedan', 'Sedã', '🚗'], ['hatch', 'Hatch', '🚙'], ['sports', 'Esportivo', '🏎️'], ['suv', 'SUV', '🚙'],
    ['pickup', 'Picape', '🛻'], ['van', 'Van', '🚐'], ['police', 'Viatura policial', '🚓'], ['taxi', 'Táxi', '🚕'],
  ];
  for (const [k, label, icon] of cars) def('veh:' + k, label, icon, p => buildCar(k, p), { defaults: { color: CAR_SPECS[k].color }, hp: ['suv', 'pickup', 'van'].includes(k) ? 160 : 120, fuse: true });
  // V9 (F7): spinner (carro voador pilotável)
  def('veh:spinner', 'Spinner (carro voador)', '🛸', p => buildSpinner({ color: p.color }), { defaults: { color: SPINNER_COLORS[0] }, hp: 130 });
  def('veh:spinner-taxi', 'Spinner táxi', '🛸', () => buildSpinner({ variant: 'taxi' }), { hp: 130 });
  def('veh:spinner-police', 'Spinner policial', '🚨', () => buildSpinner({ variant: 'police' }), { hp: 150 });
  def('veh:motorcycle', 'Moto', '🏍️', motorcycle, { defaults: { color: '#b3151d' }, hp: 60 });
  def('veh:truck', 'Caminhão baú', '🚚', p => buildTruck('box', p), { defaults: { color: '#f2f2ee' }, hp: 320 });
  def('veh:dump-truck', 'Caminhão caçamba (basculante)', '🚛', p => buildTruck('dump', p), { defaults: { color: '#e9a21a' }, hp: 340 });
  def('veh:flatbed', 'Caminhão carroceria', '🚛', p => buildTruck('flatbed', p), { defaults: { color: '#2a5d8f' }, hp: 300 });
  def('veh:war-tank', 'Tanque de guerra', '🪖', buildWarTank, { defaults: { color: '#4f5a3c' }, hp: 420 }); // V7 (Z, 45)
  // V8 W2 (H): máquinas de guerra genéricas (warVehicles.js; mesmo material do tanque)
  def('veh:war-walker', 'Andador de guerra', '🦿', buildWarWalker, { defaults: { color: '#4f5a3c' }, hp: 520 });
  def('veh:war-colossus', 'Colosso andante', '🗼', buildWarColossus, { defaults: { color: '#4a4f44' }, hp: 1400 });
  def('veh:war-artillery', 'Canhão de cerco', '💣', buildWarArtillery, { defaults: { color: '#4f5a3c' }, hp: 300 });
  def('veh:war-transport', 'Transporte blindado', '🚐', buildWarTransport, { defaults: { color: '#4f5a3c' }, hp: 360 });
  def('veh:war-fighter', 'Caça de baixo custo', '🛩️', buildWarFighter, { defaults: { color: '#5a5f55' }, hp: 110 });
  def('veh:firetruck', 'Caminhão de bombeiros', '🚒', p => buildFireTruck(p), { defaults: { color: '#c3171b' }, hp: 360 }); // V5 (Q2)
  def('veh:skate', 'Skate', '🛹', skateboard, { defaults: { color: '#d8432b' }, hp: 15, surface: 'wood', collider: 'none' });
  def('veh:bicycle', 'Bicicleta', '🚲', bicycle, { defaults: { color: '#1f7a46' }, hp: 25 });
  def('veh:helicopter', 'Helicóptero', '🚁', helicopter, { defaults: { color: '#c8202a' }, hp: 150 });
  def('veh:plane', 'Avião monomotor', '🛩️', airplane, { defaults: { color: '#f2f2ee', stripe: '#1d4f9a' }, hp: 140 });
  def('veh:speedboat', 'Lancha', '🚤', speedboat, { defaults: { color: '#f3f3f0', stripe: '#173f7a' }, hp: 100 });
  def('veh:ship', 'Navio a vela', '⛵', ship, { defaults: { sail: '#efe6d0' }, surface: 'wood', hp: 450 });
  def('veh:carriage', 'Carruagem', '🐎', carriage, { defaults: { color: '#1c2a22', coat: 'baio' }, surface: 'wood', hp: 130 });
  def('veh:cart', 'Carroça', '🛒', cart, { defaults: { animal: 'donkey' }, surface: 'wood', hp: 80 });

  const mounts = [
    ['horse', 'Cavalo', '🐎', { coat: 'baio', tack: 'medieval' }], ['warhorse', 'Cavalo de guerra', '🛡️', { coat: 'preto', tack: 'guerra' }, 'horse'],
    ['horse-modern', 'Cavalo (sela moderna)', '🏇', { coat: 'tordilho', tack: 'moderna' }, 'horse'], ['pinto', 'Cavalo malhado', '🐴', { coat: 'malhado', tack: 'moderna' }, 'horse'],
    ['donkey', 'Mula', '🫏', { tack: 'medieval' }], ['camel', 'Camelo', '🐪', { tack: 'moderna' }], ['wolf', 'Lobo gigante', '🐺', { tack: 'moderna' }], ['elephant', 'Elefante com liteira', '🐘', {}],
    ['bear', 'Urso de guerra', '🐻', { tack: 'guerra', coat: 'urso' }], // V5 (30)
  ];
  def('mount:psychic-elephant', 'Elefante psíquico de guerra', '🔮', psychicElephant, { category: 'Montarias', defaults: { glow: '#ff4fd8', coat: 'mamute' }, surface: 'dirt', hp: 340 });
  for (const [id, label, icon, defaults, species] of mounts) {
    const sp = species || id;
    def('mount:' + id, label, icon, p => buildMount(sp, p), { category: 'Montarias', defaults, surface: 'dirt', hp: sp === 'elephant' ? 220 : sp === 'bear' ? 110 : sp === 'wolf' || sp === 'camel' ? 70 : 60 });
  }

  const C = 'Posto e combustível';
  registerPrimitive('veh:gas-station', { label: 'Posto de gasolina (completo)', category: C, icon: '⛽', collider: 'markers', surface: 'stone', defaults: { color: '#d11f2a' }, interact: { type: 'fuel-pump', state: 'closed', range: 14 }, light: { color: '#eef3ff', intensity: 9, distance: 22, offset: [0, 4.6, -1], kelvin: 5600 }, build: p => gasStation(p) });
  registerPrimitive('veh:fuel-pump', { label: 'Bomba de combustível', category: C, icon: '⛽', collider: 'box', surface: 'stone', defaults: { color: '#d11f2a' }, interact: { type: 'fuel-pump', state: 'closed', range: 9 }, build: p => fuelPump(p) });
  registerPrimitive('veh:jerrycan', { label: 'Galão de gasolina', category: C, icon: '🛢️', collider: 'none', surface: 'metal', defaults: { color: '#c4161c' }, interact: { type: 'jerrycan', state: 'closed', fuel: 20, capacity: 20 }, build: p => jerrycan(p) });
  registerPrimitive('veh:ramp', { label: 'Rampa de salto', category: 'Veículos', icon: '📐', collider: 'none', surface: 'metal', defaults: { length: 4, height: 1, width: 2.6 }, build: p => ramp(p) });
}

export { getPrimitive };
