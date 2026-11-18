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
