// V7 (Z, item 45) — tanque de guerra genérico ('veh:war-tank'). Casco, esteiras, rodas de apoio e canhão com
// torre giratória. Poucas centenas de triângulos; o casco e a torre são UMA malha cada, com cor de vértice (um material
// compartilhado: duas chamadas de desenho para o tanque inteiro). Dirige pelo mesmo sistema do carro (type 'car', com
// seats e boarding), com tuning de tanque: lento, pesado, vira firme. A torre gira só de forma cosmética: parada, varre
// devagar; em marcha, alinha com a direção do casco.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sharedMaterial } from '../engine/optimize.js';

const TURRET_Y = 1.45;

/** Geometria de uma peça, sem UV, com cor de vértice (todas as peças têm os mesmos atributos para a fusão). */
function piece(geo, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  geo.deleteAttribute('uv');
  geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  const c = new THREE.Color(hex), n = geo.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
const fuse = list => mergeGeometries(list, false);

/** Tanque: root (casco + esteiras), torre (pivô com canhão). Frente = +Z, esquerda = +X, chão em y = 0. */
export function buildWarTank(params = {}) {
  const paint = params.color || '#4f5a3c', dark = '#2a2c26', steel = '#3b3f37', gun = '#23261f';
  const hull = fuse([
    piece(new THREE.BoxGeometry(2.4, 0.7, 4.4), paint, 0, 0.5, 0),                 // casco
    piece(new THREE.BoxGeometry(2.2, 0.22, 1.0), paint, 0, 0.82, 2.0, -0.45, 0, 0), // placa frontal inclinada
    piece(new THREE.BoxGeometry(2.0, 0.12, 1.4), paint, 0, 0.9, -1.5),             // convés traseiro
    piece(new THREE.BoxGeometry(0.7, 0.38, 0.5), steel, 0, 1.0, -2.2),            // caixa do motor
    piece(new THREE.BoxGeometry(0.62, 0.2, 0.12), steel, 0.72, 1.0, 1.9),         // grade lateral (lado direito)
    piece(new THREE.BoxGeometry(0.62, 0.2, 0.12), steel, -0.72, 1.0, 1.9),        // grade lateral (esquerdo)
    piece(new THREE.BoxGeometry(0.66, 0.9, 4.9), dark, 1.7, 0.42, 0),              // esteira direita
    piece(new THREE.BoxGeometry(0.66, 0.9, 4.9), dark, -1.7, 0.42, 0),             // esteira esquerda
    ...[-1.9, -1.2, -0.5, 0.2, 0.9, 1.6].flatMap(z => [
      piece(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 8), steel, 1.7, 0.3, z, 0, 0, Math.PI / 2),  // roda de apoio direita
      piece(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 8), steel, -1.7, 0.3, z, 0, 0, Math.PI / 2), // roda de apoio esquerda
    ]),
  ]);
  // torre: pivô em TURRET_Y; geometria relativa ao pivô
  const turret = fuse([
    piece(new THREE.CylinderGeometry(0.95, 1.05, 0.55, 12), paint, 0, 0, -0.1),    // corpo da torre
    piece(new THREE.CylinderGeometry(0.36, 0.36, 0.14, 10), dark, 0, 0.34, -0.3),   // cúpula do comandante
    piece(new THREE.BoxGeometry(0.3, 0.22, 0.6), dark, -0.45, 0.1, 0.1),            // caixa do sistema de mira
    piece(new THREE.BoxGeometry(0.26, 0.26, 2.4), gun, 0, 0.0, 1.45),               // canhão
    piece(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 8), gun, 0, 0.0, 2.7, Math.PI / 2, 0, 0), // freio de boca
  ]);
  const mat = sharedMaterial('veh:war-tank', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.25 }));
  const root = new THREE.Group();
  root.name = 'body';
  const hullMesh = new THREE.Mesh(hull, mat); hullMesh.name = 'war-hull'; root.add(hullMesh);
  const pivot = new THREE.Group(); pivot.name = 'turret'; pivot.position.set(0, TURRET_Y, 0);
  pivot.userData.noMerge = true; // a torre gira: o mergeStatic do prop (propView) não pode fundi-la no casco
  const turretMesh = new THREE.Mesh(turret, mat); turretMesh.name = 'war-turret'; pivot.add(turretMesh); root.add(pivot);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  let aim = 0;
  const parts = {
    turret: pivot, lamps: {}, doors: [],
    // cosmético: parada, a torre varre devagar; em marcha, volta para a frente do casco
    animate(S) {
      const moving = Math.abs(S.speed || 0) > 0.3;
      const target = moving ? 0 : 0.7 * Math.sin((S.t || 0) * 0.25);
      aim += (target - aim) * Math.min(1, (S.dt || 0.016) * 2);
      pivot.rotation.y = aim;
    },
  };
  const meta = {
    type: 'car', seats: [
      { pos: [-0.95, 1.0, 0.9], pose: 'drive', exit: [-2.3, 0, 0.9], label: 'Motorista' },
      { pos: [0.95, 1.0, -0.9], pose: 'sit', exit: [2.3, 0, -0.9], label: 'Artilheiro' },
    ],
    doorLabels: [], trunkLabel: 'compartimento', size: [2.9, 2.2, 4.9],
    wheelbase: 3.4, wheelR: 0.3,
    headlight: [0, 0.7, 2.4], smoke: [0, 1.2, -2.2], exhaust: [-0.9, 0.5, -2.5],
    cam: { dist: 9, height: 2.8 },
    // tuning de tanque: lento, pesado, vira firme e não derrapa
    phys: { maxSpeed: 15, accel: 2.8, brake: 7, grip: 9, steer: 0.7, mass: 9000, drift: 0.15 },
    fuel: 120, hp: 420, siren: false,
    sound: 'diesel4', horn: 'car-lo', key: true, lights: false, signals: false, gears: 4,
    boxes: [[0, 0, 1.45, 2.45, 0.15, 2.0]], cargo: null, trunkSlots: 0, noLid: true,
    boardTime: 1.6, boardAnim: 'enter_car', exitAnim: 'exit_car',
    dmgScale: 0.6,
  };
  return { root, parts, meta };
}

// ---------------------------------------------------------------- V8 W2 (H): máquinas de guerra
// Todas usam o MESMO material compartilhado do tanque ('veh:war-tank': cor de vértice, padrão), então não criam
// programa de sombreador novo. Pivôs animados (pernas, braços, canos) ficam com noMerge: não podem ser fundidos.
const WAR_MAT = () => sharedMaterial('veh:war-tank', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.25 }));
/** Monta a malha de um conjunto de peças (mesmo material) e devolve o Mesh. */
function warMesh(name, geo) { const m = new THREE.Mesh(geo, WAR_MAT()); m.name = name; m.castShadow = true; m.receiveShadow = true; return m; }
/** Pivô com a geometria das peças (coordenadas relativas ao pivô). */
function pivot(name, x, y, z, geo) { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); g.userData.noMerge = true; g.add(warMesh(name + '-mesh', geo)); return g; }

/**
 * Andador bípede (k = escala). Duas pernas com pivô no quadril, torso com cabine (motorista), braços com canos nos
 * ombros. As pernas balançam conforme a velocidade; os canos varrem devagar (cosmético).
 */
function bipedal(k, { paint, dark, steel, gun, seats, phys, size, cam, hp, label }) {
  const root = new THREE.Group(); root.name = 'body';
  const body = fuse([
    piece(new THREE.BoxGeometry(2.0 * k, 1.6 * k, 1.6 * k), paint, 0, 2.2 * k, 0),     // torso
    piece(new THREE.BoxGeometry(1.5 * k, 0.9 * k, 0.9 * k), dark, 0, 2.7 * k, 0.5 * k), // cabine (vidro escuro)
    piece(new THREE.BoxGeometry(1.2 * k, 0.4 * k, 0.5 * k), steel, 0, 3.25 * k, -0.2 * k), // coletor de sensores
    piece(new THREE.BoxGeometry(1.0 * k, 0.5 * k, 1.0 * k), steel, 0, 1.45 * k, 0),    // bacia
  ]);
  root.add(warMesh('war-torso', body));
  const legs = [-1, 1].map(s => {
    const leg = fuse([
      piece(new THREE.BoxGeometry(0.44 * k, 1.3 * k, 0.44 * k), paint, 0, -0.65 * k, 0),   // coxa e canela
      piece(new THREE.BoxGeometry(0.5 * k, 0.22 * k, 0.9 * k), dark, 0, -1.4 * k, 0.2 * k), // pé
    ]);
    const p = pivot(s < 0 ? 'war-leg-l' : 'war-leg-r', s * 0.5 * k, 1.35 * k, 0, leg);
    root.add(p); return p;
  });
  const arms = [-1, 1].map(s => {
    const arm = fuse([piece(new THREE.BoxGeometry(0.4 * k, 1.3 * k, 0.4 * k), paint, 0, -0.65 * k, 0)]);
    const cannon = piece(new THREE.CylinderGeometry(0.16 * k, 0.16 * k, 1.4 * k, 8), gun, 0, -1.2 * k, 0.5 * k, Math.PI / 2, 0, 0);
    const arm2 = fuse([arm, cannon]);
    const p = pivot(s < 0 ? 'war-arm-l' : 'war-arm-r', s * 1.2 * k, 2.9 * k, 0, arm2);
    root.add(p); return p;
  });
  let ph = 0, aim = 0;
  const parts = {
    turret: null, lamps: {}, doors: [],
    animate(S) {
      const dt = S.dt || 0.016, sp = Math.abs(S.speed || 0);
      ph += sp * dt * 1.4;                                             // passo proporcional ao caminho andado
      const swing = Math.min(1, sp / 4) * 0.35;
      legs[0].rotation.x = Math.sin(ph) * swing; legs[1].rotation.x = -Math.sin(ph) * swing;
      const target = sp > 0.3 ? 0 : 0.5 * Math.sin((S.t || 0) * 0.3);  // parado: canos varrem; andando: alinha à frente
      aim += (target - aim) * Math.min(1, dt * 2);
      arms[0].rotation.x = -0.25 * (sp > 0.3 ? 0 : 1) + aim * 0.2;
      arms[1].rotation.x = -0.25 * (sp > 0.3 ? 0 : 1) - aim * 0.2;
    },
  };
  const meta = {
    type: 'car', seats, doorLabels: [], trunkLabel: 'compartimento', size, wheelbase: 2.2 * k, wheelR: 0.3 * k,
    headlight: [0, 2.7 * k, 1.3 * k], smoke: [0, 1.2 * k, -0.9 * k], exhaust: [0, 0.5 * k, -0.9 * k],
    cam: cam || { dist: 9 * k, height: 3 * k },
    phys, fuel: 90, hp, siren: false, sound: 'diesel4', horn: 'car-lo', key: true, lights: false, signals: false, gears: 3,
    boxes: [[0, 2.0 * k, 0, size[0], size[1], size[2]]], cargo: null, trunkSlots: 0, noLid: true,
    boardTime: 1.8, boardAnim: 'enter_car', exitAnim: 'exit_car', dmgScale: 0.6, label,
  };
  return { root, parts, meta };
}

/** Andador de guerra: um piloto, passo lento e pesado (veh:war-walker). */
export function buildWarWalker(params = {}) {
  const paint = params.color || '#4f5a3c', dark = '#2a2c26', steel = '#3b3f37', gun = '#23261f';
  return bipedal(1, {
    paint, dark, steel, gun, label: 'Andador de guerra',
    seats: [{ pos: [0, 2.6, 0.3], pose: 'drive', exit: [2.2, 0, 0], label: 'Piloto' }],
    phys: { maxSpeed: 8, accel: 2.4, brake: 6, grip: 8, steer: 0.8, mass: 6000, drift: 0.12 },
    size: [3.2, 3.6, 2.6], hp: 520,
  });
}

/** Colosso andante (veh:war-colossus): o andador em escala 2, com dois assentos (piloto e artilheiro). */
export function buildWarColossus(params = {}) {
  const paint = params.color || '#4a4f44', dark = '#24261f', steel = '#383c34', gun = '#1c1e18';
  return bipedal(2, {
    paint, dark, steel, gun, label: 'Colosso andante',
    seats: [
      { pos: [0, 5.2, 0.6], pose: 'drive', exit: [4.4, 0, 0], label: 'Piloto' },
      { pos: [-1.2, 4.6, 0.4], pose: 'sit', exit: [-4.4, 0, 0], label: 'Artilheiro' },
    ],
    phys: { maxSpeed: 6, accel: 1.8, brake: 5, grip: 9, steer: 0.6, mass: 30000, drift: 0.1 },
    size: [6.4, 7.2, 5.2], hp: 1400, cam: { dist: 18, height: 6 },
  });
}

/** Canhão de cerco (veh:war-artillery): chassi com 4 rodas, canhão com giro e elevação (cosmético), 2 operadores. */
export function buildWarArtillery(params = {}) {
  const paint = params.color || '#4f5a3c', dark = '#2a2c26', steel = '#3b3f37', gun = '#23261f';
  const chassis = fuse([
    piece(new THREE.BoxGeometry(2.2, 0.5, 3.6), paint, 0, 0.7, 0),              // chassi
    piece(new THREE.BoxGeometry(1.2, 0.5, 1.5), steel, 0, 1.2, -0.6),           // berço
    piece(new THREE.BoxGeometry(2.0, 1.1, 0.12), paint, 0, 1.6, 0.9),           // escudo do canhão
    ...[[-1.2, 1.3], [1.2, 1.3], [-1.2, -1.3], [1.2, -1.3]].map(([x, z]) =>
      piece(new THREE.CylinderGeometry(0.55, 0.55, 0.3, 10), dark, x, 0.55, z, 0, 0, Math.PI / 2)), // rodas
  ]);
  const root = new THREE.Group(); root.name = 'body';
  root.add(warMesh('war-artillery-chassis', chassis));
  const yaw = new THREE.Group(); yaw.name = 'turret'; yaw.position.set(0, 1.5, -0.3); yaw.userData.noMerge = true;
  const barrelGeo = fuse([
    piece(new THREE.CylinderGeometry(0.22, 0.26, 3.6, 10), gun, 0, 0, 1.6, Math.PI / 2, 0, 0),   // cano
    piece(new THREE.BoxGeometry(0.5, 0.5, 0.8), dark, 0, 0, -0.2),                                 // culatra
    piece(new THREE.CylinderGeometry(0.3, 0.3, 0.3, 10), dark, 0, 0, 3.3, Math.PI / 2, 0, 0),     // freio de boca
  ]);
  const elev = new THREE.Group(); elev.name = 'elevation'; elev.userData.noMerge = true;
  elev.add(warMesh('war-artillery-barrel', barrelGeo));
  yaw.add(elev); root.add(yaw);
  let aim = 0;
  const parts = {
    turret: yaw, lamps: {}, doors: [],
    animate(S) {
      const moving = Math.abs(S.speed || 0) > 0.3;
      const tgt = moving ? 0 : 0.4 * Math.sin((S.t || 0) * 0.2);
      aim += (tgt - aim) * Math.min(1, (S.dt || 0.016) * 2);
      yaw.rotation.y = aim;
      elev.rotation.x = moving ? 0.2 : -0.2 + 0.08 * Math.sin((S.t || 0) * 0.3); // parado: eleva e oscila
    },
  };
  const meta = {
    type: 'car', seats: [
      { pos: [-0.8, 1.0, -0.9], pose: 'drive', exit: [-2.3, 0, -0.9], label: 'Operador' },
      { pos: [0.8, 1.0, -0.9], pose: 'sit', exit: [2.3, 0, -0.9], label: 'Carregador' },
    ], doorLabels: [], trunkLabel: 'caixa de munição', size: [2.6, 2.2, 4.4], wheelbase: 2.4, wheelR: 0.55,
    headlight: [0, 0.7, 2.2], smoke: [0, 1.2, -2.0], exhaust: [0, 0.5, -2.0], cam: { dist: 9, height: 3 },
    phys: { maxSpeed: 6, accel: 1.6, brake: 5, grip: 8, steer: 0.6, mass: 5000, drift: 0.1 },
    fuel: 80, hp: 300, siren: false, sound: 'diesel4', horn: 'car-lo', key: true, lights: false, signals: false, gears: 2,
    boxes: [[0, 0.8, 0.4, 2.2, 1.6, 4.2]], cargo: null, trunkSlots: 0, noLid: true, boardTime: 1.6, boardAnim: 'enter_car', exitAnim: 'exit_car', dmgScale: 0.6,
  };
  return { root, parts, meta };
}

/** Transporte blindado (veh:war-transport): casco de 6 rodas, cabine à frente e 4 assentos (motorista, copiloto e 2 atrás). */
export function buildWarTransport(params = {}) {
  const paint = params.color || '#4f5a3c', dark = '#2a2c26', steel = '#3b3f37';
  const hull = fuse([
    piece(new THREE.BoxGeometry(2.4, 1.1, 5.2), paint, 0, 1.1, 0),               // casco
    piece(new THREE.BoxGeometry(2.2, 0.8, 1.4), paint, 0, 1.85, 1.8),            // cabine
    piece(new THREE.BoxGeometry(2.3, 0.35, 1.0), dark, 0, 1.95, 2.15),           // vidro da cabine
    piece(new THREE.CylinderGeometry(0.25, 0.25, 0.12, 10), steel, 0, 2.5, -0.5), // escotilha
    ...[-1.8, 0, 1.8].flatMap(z => [
      piece(new THREE.CylinderGeometry(0.5, 0.5, 0.36, 10), dark, 1.25, 0.5, z, 0, 0, Math.PI / 2),
      piece(new THREE.CylinderGeometry(0.5, 0.5, 0.36, 10), dark, -1.25, 0.5, z, 0, 0, Math.PI / 2),
    ]),
  ]);
  const root = new THREE.Group(); root.name = 'body';
  root.add(warMesh('war-transport-hull', hull));
  const meta = {
    type: 'car', seats: [
      { pos: [-0.6, 1.7, 2.0], pose: 'drive', exit: [-2.4, 0, 2.0], label: 'Motorista' },
      { pos: [0.6, 1.7, 2.0], pose: 'sit', exit: [2.4, 0, 2.0], label: 'Copiloto' },
      { pos: [-0.6, 1.2, -1.2], pose: 'sit', exit: [-2.4, 0, -1.2], label: 'Tropa' },
      { pos: [0.6, 1.2, -1.2], pose: 'sit', exit: [2.4, 0, -1.2], label: 'Tropa' },
    ], doorLabels: [], trunkLabel: 'compartimento', size: [2.7, 2.4, 5.4], wheelbase: 3.6, wheelR: 0.5,
    headlight: [0, 1.2, 2.7], smoke: [0, 1.2, -2.6], exhaust: [-0.9, 0.5, -2.6], cam: { dist: 10, height: 3.2 },
    phys: { maxSpeed: 20, accel: 3.5, brake: 8, grip: 10, steer: 0.9, mass: 7000, drift: 0.12 },
    fuel: 110, hp: 360, siren: false, sound: 'diesel4', horn: 'car-lo', key: true, lights: false, signals: false, gears: 5,
    boxes: [[0, 1.2, 0, 2.5, 1.2, 5.2]], cargo: null, trunkSlots: 0, noLid: true, boardTime: 1.6, boardAnim: 'enter_car', exitAnim: 'exit_car', dmgScale: 0.7,
  };
  return { root, parts: { turret: null, lamps: {}, doors: [] }, meta };
}

/** Caça de baixo custo (veh:war-fighter): fuselagem, asas, cauda e um piloto; voa pelo sistema de avião ('plane'). */
export function buildWarFighter(params = {}) {
  const paint = params.color || '#5a5f55', dark = '#24262a', steel = '#3b3f37';
  const shape = fuse([
    piece(new THREE.CylinderGeometry(0.45, 0.45, 5.6, 10), paint, 0, 0.8, 0.2, Math.PI / 2, 0, 0), // fuselagem
    piece(new THREE.ConeGeometry(0.45, 1.0, 10), paint, 0, 0.8, 3.2, Math.PI / 2, 0, 0),            // nariz (ponta em +Z)
    piece(new THREE.BoxGeometry(6.0, 0.08, 1.4), paint, 0, 0.8, -0.2),                               // asas
    piece(new THREE.BoxGeometry(0.08, 1.0, 1.0), paint, 0, 1.3, -2.5),                                // deriva
    piece(new THREE.BoxGeometry(2.0, 0.08, 0.7), paint, 0, 1.0, -2.5),                                // estabilizador
    piece(new THREE.BoxGeometry(0.6, 0.35, 1.1), dark, 0, 1.2, 1.2),                                  // cabine
    piece(new THREE.CylinderGeometry(0.3, 0.34, 0.4, 10), steel, 0, 0.8, -3.1, Math.PI / 2, 0, 0),    // bocal
  ]);
  const root = new THREE.Group(); root.name = 'body';
  root.add(warMesh('war-fighter-shape', shape));
  const meta = {
    type: 'plane', seats: [{ pos: [0, 1.2, 1.0], pose: 'sit', scale: 0.6, label: 'Piloto', exit: [1.4, 0, 1.0], headY: 1.9 }],
    size: [6.6, 2.0, 7.4], smoke: [0, 0.8, -3.2], cam: { dist: 12, height: 3, look: 1.2 },
    phys: { maxSpeed: 75, accel: 9, vRot: 28, ceiling: 350 }, fuel: 120, hp: 110, sound: 'prop', horn: null, key: true, lights: false, signals: false, skill: 'piloting',
    trunkSlots: 0, trunkLabel: 'compartimento', noLid: true, boxes: [[0, 0.8, 0.2, 2.0, 0.6, 6.0]], boardTime: 1.3, boardAnim: 'enter_car', exitAnim: 'exit_car',
  };
  return { root, parts: { turret: null, lamps: {}, doors: [] }, meta };
}
