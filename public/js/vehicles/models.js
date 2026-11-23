// Demais veículos procedurais: moto, bicicleta, helicóptero, avião, lancha, navio a vela, carruagem
// e carroça (puxadas por cavalos animados), e os objetos de combustível (bomba, posto, galão, rampa).
// Frente em +Z, esquerda em +X, chão em y = 0. Peças animadas em grupos userData.part.
import * as THREE from 'three';
import {
  PI, M, clamp, lerp, extrude, surface, panel, tubeGeo, rbox, box, cyl, sph, tor, cone, plane, P, part, mergePart, noShadow,
  rod, wheelSet, plateTex, gaugeTex, textTex, decalMat, ctex, geo, mat, loftGeometry, ring, lathe,
} from './kit.js';
import { buildAnimal, animateRig } from './mounts.js';

const lampPart = (parent, name, k, list) => {
  const g = part(parent, name);
  for (const [gg, x, y, z, rx = 0, ry = 0, rz = 0] of list) P(g, gg, M.lamp(k), x, y, z, rx, ry, rz);
  return noShadow(mergePart(g)).children[0];
};
const seatMesh = (g, x, y, z, c, w = 0.48) => {
  P(g, rbox(w, 0.12, 0.48, 0.05), M.leather(c), x, y - 0.03, z);
  P(g, rbox(w, 0.6, 0.12, 0.05), M.leather(c), x, y + 0.3, z - 0.26, -0.18, 0, 0);
};

// ================================================================== bicicleta
export function bicycle(p = {}) {
  const root = new THREE.Group();
  const paint = M.paint(p.color || '#1f7a46');
  const r = 0.34, fz = 0.54, rz = -0.52;
  const parts = { lamps: {} };
  parts.wheels = wheelSet(root, [{ x: 0.0001, y: r, z: fz, r, w: 0.04, steer: 1 }, { x: 0.0001, y: r, z: rz, r, w: 0.04 }], { tireMat: M.rubber(), rimMat: M.alloy(), style: 'spoke' });
  const body = new THREE.Group(); root.add(body);
  const BB = [0, 0.32, 0], H0 = [0, 0.8, 0.44], H1 = [0, 0.92, 0.42], S = [0, 0.9, -0.16], RA = [0, r, rz];
  rod(body, BB, H0, 0.022, paint); rod(body, S, H1, 0.018, paint); rod(body, BB, [0, 0.95, -0.18], 0.019, paint);
  for (const s of [1, -1]) { rod(body, [s * 0.035, BB[1], BB[2]], [s * 0.05, RA[1], RA[2]], 0.011, paint); rod(body, [s * 0.025, S[1] - 0.02, S[2] + 0.01], [s * 0.05, RA[1], RA[2]], 0.01, paint); }
  rod(body, [0, 0.95, -0.18], [0, 1.0, -0.2], 0.012, M.alloy());
  P(body, rbox(0.12, 0.05, 0.26, 0.025), M.leather('#141414'), 0, 1.03, -0.21);
  P(body, tor(0.1, 0.006, 4, 24), M.alloy(), 0.05, BB[1], BB[2], 0, PI / 2, 0);
  const fork = part(root, 'steer', ...H1);
  for (const s of [1, -1]) rod(fork, [s * 0.03, -0.12, 0.01], [s * 0.035, r - H1[1], fz - H1[2]], 0.01, M.alloy());
  rod(fork, [0, 0, 0], [0, 0.16, -0.04], 0.013, M.alloy());
  rod(fork, [-0.27, 0.16, -0.06], [0.27, 0.16, -0.06], 0.011, M.alloy());
  for (const s of [1, -1]) P(fork, cyl(0.016, 0.016, 0.1, 8), M.rubber(), s * 0.25, 0.16, -0.06, 0, 0, PI / 2);
  P(fork, sph(0.03, 10, 8), M.chrome(), 0.2, 0.16, -0.04); // campainha
  const fl = part(fork, 'lamp-head');
  P(fl, cyl(0.03, 0.03, 0.03, 12), M.lamp('head0'), 0, 0.06, 0.05, PI / 2, 0, 0);
  parts.lamps.head = noShadow(mergePart(fl)).children[0];
  mergePart(fork);
  parts.lamps.tail = lampPart(root, 'lamp-tail', 'tail0', [[rbox(0.05, 0.03, 0.02, 0.008), 0, 0.92, -0.25]]);
  const crank = part(root, 'crank', 0, BB[1], BB[2]);
  const pedals = [];
  for (const s of [1, -1]) {
    const arm = new THREE.Group(); arm.rotation.x = s > 0 ? 0 : PI; crank.add(arm);
    P(arm, box(0.015, 0.17, 0.025), M.alloy(), s * 0.08, -0.085, 0);
    const ped = new THREE.Group(); ped.position.set(s * 0.12, -0.17, 0); arm.add(ped); pedals.push(ped);
    P(ped, rbox(0.09, 0.02, 0.06, 0.008), M.plastic('#111'), 0, 0, 0);
  }
  const stand = part(root, 'stand', 0.05, 0.3, -0.18);
  rod(stand, [0, 0, 0], [0.1, -0.3, -0.05], 0.008, M.alloy());
  parts.animate = st => {
    crank.rotation.x += st.speed / r * st.dt * 0.42;
    for (const p2 of pedals) p2.rotation.x = -crank.rotation.x - p2.parent.rotation.x;
    const parked = !st.riders && Math.abs(st.speed) < 0.05 && !st.chase;
    stand.visible = parked;
    if (parked) st.root.rotation.z = -0.1;
    fork.rotation.y = st.steer * 0.5;
  };
  const meta = {
    type: 'bike', seats: [{ pos: [0, 1.0, -0.15], pose: 'ride', scale: 0.86, dy: -0.38, label: 'Ciclista', exit: [0.8, 0, 0] }],
    size: [0.6, 1.2, 1.75], wheelbase: 1.06, wheelR: r, cam: { dist: 4, height: 1.5, look: 1.0 },
    phys: { maxSpeed: 10, accel: 2.6, brake: 6, grip: 8, steer: 0.5 }, fuel: 0, hp: 25, sound: null, horn: 'bell', dmgScale: 1.5, key: false, lights: true, signals: false, pedal: true, noEngine: true, noLid: true, trunkSlots: 2, trunkLabel: 'cestinha', boxes: [[0, 0, 0.12, 0.8, 0.2, 1.05]], boardTime: 0.6, boardAnim: 'mount_up', exitAnim: 'dismount',
  };
  return { root, parts, meta };
}

// ================================================================== helicóptero
export function helicopter(p = {}) {
  const root = new THREE.Group();
  const paint = M.paint(p.color || '#c8202a'), glass = M.glass(), trim = M.trim(), dark = M.plastic('#202226');
  const parts = { lamps: {}, doors: [] };
  const body = new THREE.Group(); root.add(body);
  const C = [0, 1.32, 0.35], SC = [0.95, 0.85, 1.65];
  const shell = (key, phi0, phiL, th0, thL) => geo('heli-' + key, () => { const g = new THREE.SphereGeometry(1, 32, 14, phi0, phiL, th0, thL); g.scale(...SC); return g; });
  const eq = PI / 2 + 0.2;
  P(body, shell('low', 0, PI * 2, eq, PI - eq), paint, ...C);
  P(body, shell('glass', 0.62, 1.9, 0, eq), glass, ...C);
  P(body, shell('rear', 3.55, 2.32, 0, eq), paint, ...C);
  P(body, tor(1, 0.03, 6, 48), trim, C[0], C[1] - Math.cos(eq) * SC[1] * 0.0 + 0.0, C[2], PI / 2, 0, 0, SC[0] * 1.0, SC[2] * 1.0, 1).castShadow = false;
  // portas (vidro em bolha) com dobradiça na frente
  for (const [s, phi0] of [[1, 2.52], [-1, 5.87]]) {
    const ph = s > 0 ? 2.52 : 5.87;
    const hx = -Math.cos(s > 0 ? 2.52 : 6.79) * SC[0], hz = Math.sin(s > 0 ? 2.52 : 6.79) * SC[2];
    const hinge = s > 0 ? [-Math.cos(2.52) * SC[0] + C[0], C[1], Math.sin(2.52) * SC[2] + C[2]] : [-Math.cos(0.62) * SC[0] + C[0], C[1], Math.sin(0.62) * SC[2] + C[2]];
    const d = part(root, 'door' + (s > 0 ? 0 : 1), ...hinge);
    d.userData.side = s; d.userData.angle = 1.1;
    const inner = new THREE.Group(); inner.position.set(-hinge[0], -hinge[1], -hinge[2]); d.add(inner);
    P(inner, shell('door' + s, s > 0 ? 2.52 : 5.87, 1.03, 0.18, eq - 0.18), glass, ...C);
    P(inner, shell('doorL' + s, s > 0 ? 2.52 : 5.87, 1.03, eq - 0.02, 0.3), paint, C[0], C[1] - 0.001, C[2]);
    mergePart(d);
    parts.doors.push(d);
    void ph; void hx; void hz; void phi0;
  }
  // cone de cauda, deriva, estabilizador
  P(body, geo('heli-boom', () => { const g = new THREE.CylinderGeometry(0.1, 0.24, 4.3, 14); g.rotateX(PI / 2); return g; }), paint, 0, 1.55, -3.35, -0.04, 0, 0);
  P(body, extrude('heli-fin', [[-5.0, 1.5], [-5.6, 2.55], [-5.85, 2.55], [-5.55, 1.45]], -0.03, 0.03, { bevel: 0.01 }), paint);
  P(body, rbox(1.3, 0.04, 0.35, 0.015), paint, 0, 1.6, -4.75);
  P(body, rbox(0.7, 0.36, 1.3, 0.12), paint, 0, 2.17, -0.55);
  P(body, cyl(0.07, 0.09, 0.4, 10), M.steel(), 0, 2.45, -0.15);
  P(body, cyl(0.06, 0.07, 0.25, 10), dark, -0.25, 2.05, -1.15, PI / 2 - 0.3, 0, 0);
  // esquis
  for (const s of [1, -1]) {
    P(body, tubeGeo('skid' + s, [[s * 0.78, 0.06, -1.0], [s * 0.78, 0.05, 0.6], [s * 0.78, 0.06, 1.25], [s * 0.78, 0.2, 1.6]], 0.035, 16, 8), trim);
    for (const z of [-0.45, 0.85]) rod(body, [s * 0.78, 0.06, z], [s * 0.45, 0.62, z], 0.03, trim);
  }
  // rotores
  const rotor = part(root, 'rotor', 0, 2.68, -0.15);
  P(rotor, cyl(0.12, 0.12, 0.12, 12), M.steel());
  for (const a of [0, PI / 2]) P(rotor, rbox(0.26, 0.035, 10.2, 0.015), M.plastic('#18191b'), 0, 0.05, 0, 0, a, 0);
  mergePart(rotor);
  const blur = new THREE.Mesh(geo('heli-blur', () => { const g = new THREE.CircleGeometry(5.1, 40); g.rotateX(-PI / 2); return g; }), mat('heli-blur', () => new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0, depthWrite: false })));
  blur.position.set(0, 2.72, -0.15); blur.userData.part = true; blur.castShadow = false; root.add(blur);
  const trot = part(root, 'tailrotor', 0.1, 2.2, -5.7);
  for (const a of [0, PI / 2]) P(trot, rbox(0.03, 1.1, 0.1, 0.01), M.plastic('#18191b'), 0, 0, 0, a, 0, 0);
  mergePart(trot);
  // interior
  const inside = part(root, 'interior');
  P(inside, box(1.5, 0.05, 2.4), M.fabric('#262626'), 0, 0.55, 0.3);
  seatMesh(inside, 0.33, 0.85, 0.65, '#3a3d42', 0.46); seatMesh(inside, -0.33, 0.85, 0.65, '#3a3d42', 0.46);
  P(inside, rbox(1.2, 0.14, 0.5, 0.05), M.leather('#3a3d42'), 0, 0.82, -0.3); P(inside, rbox(1.2, 0.6, 0.12, 0.05), M.leather('#3a3d42'), 0, 1.12, -0.58, -0.1, 0, 0);
  P(inside, rbox(1.1, 0.28, 0.25, 0.05), dark, 0, 1.12, 1.35, -0.5, 0, 0);
  P(inside, plane(0.5, 0.17), M.emissiveTex('gauges', gaugeTex(), 0.9), 0, 1.2, 1.24, -0.5 - PI / 2 + PI / 2 - 0.5, 0, 0);
  for (const s of [1, -1]) rod(inside, [s * 0.33, 0.6, 1.0], [s * 0.33, 1.05, 0.95], 0.015, dark);
  noShadow(mergePart(inside));
  parts.interior = inside;
  // luzes
  parts.lamps.head = lampPart(root, 'lamp-head', 'head0', [[sph(0.07, 10, 8), 0, 0.5, 1.75]]);
  P(body, sph(0.05, 8, 6), M.lamp('red1'), 0.98, 1.4, 0.2); P(body, sph(0.05, 8, 6), M.lamp('sig1'), -0.98, 1.4, 0.2);
  parts.lamps.beaconR = lampPart(root, 'beacon', 'red0', [[sph(0.06, 8, 6), 0, 2.58, -1.05], [sph(0.05, 8, 6), 0, 2.58, -5.85]]);
  P(body, plane(0.9, 0.22), decalMat('heliid', textTex('heliid', 'PR-VTT', { color: '#ffffff', font: 'bold 80px sans-serif' })), 0, 1.65, -2.3, 0, PI / 2, 0).castShadow = false;
  parts.animate = st => {
    rotor.rotation.y += st.rpm * st.dt * 26;
    trot.rotation.x += st.rpm * st.dt * 70;
    blur.material.opacity = clamp((st.rpm - 0.35) * 0.35, 0, 0.22);
    const show = st.rpm < 0.75;
    rotor.visible = true; void show;
    if (st.vehicle?.lights === undefined) { /* nada */ }
    const L = parts.lamps.beaconR;
    if (L) L.material = M.lamp(st.rpm > 0.05 && (st.t * 1.2) % 1 < 0.15 ? 'red1' : 'red0');
  };
  const meta = {
    type: 'heli', seats: [{ pos: [0.33, 0.82, 0.62], pose: 'sit', scale: 0.6, label: 'Piloto', door: 0, exit: [1.7, 0, 0.6] }, { pos: [-0.33, 0.82, 0.62], pose: 'sit', scale: 0.6, label: 'Copiloto', door: 1, exit: [-1.7, 0, 0.6] },
      { pos: [0.33, 0.85, -0.3], pose: 'sit', scale: 0.6, label: 'Passageiro esq.', door: 0, exit: [1.7, 0, -0.3] }, { pos: [-0.33, 0.85, -0.3], pose: 'sit', scale: 0.6, label: 'Passageiro dir.', door: 1, exit: [-1.7, 0, -0.3] }],
    doorLabels: ['porta esquerda', 'porta direita'],
    size: [2.0, 2.8, 7.4], headlight: [0, 0.45, 1.85], lightAngle: 0.5, lightRange: 60, lightPower: 160, smoke: [0, 2.2, -0.6],
    cam: { dist: 13, height: 4.5, look: 1.5 }, phys: { accel: 9, climb: 6, ceiling: 160 }, fuel: 220, hp: 150, sound: 'rotor', horn: null, key: true, lights: true, signals: false, skill: 'piloting', trunkSlots: 6, trunkLabel: 'bagageiro', noLid: true, boxes: [[0, 0.35, 0.95, 1.7, 0.1, 2.6], [0, -3.4, 0.25, 2.3, 1.2, 2.2]], boardTime: 1.2, boardAnim: 'enter_car', exitAnim: 'exit_car',
  };
  return { root, parts, meta };
}

// ================================================================== avião monomotor
export function airplane(p = {}) {
  const root = new THREE.Group();
  const paint = M.paint(p.color || '#f2f2ee'), stripe = M.paint(p.stripe || '#1d4f9a'), glass = M.glass(), trim = M.trim(), dark = M.plastic('#202226');
  const parts = { lamps: {}, doors: [] };
  const body = new THREE.Group(); root.add(body);
  const cy = 1.3;
  const st = [[3.25, 0.06, 0.32, 0.3], [3.05, 0.0, 0.42, 0.4], [2.6, 0.0, 0.5, 0.48], [1.95, 0.02, 0.56, 0.55]];
  const nose = loftGeometry(st.map(([z, dy, rx, ry]) => ring(16, 0, cy + dy, z, rx, ry, 1.3)), { caps: true });
  // V8 (E): o nariz é o capô do motor (grupo 'hood', sem rotação: some ao abrir e o motor de pistão aparece no lugar)
  const hood = part(root, 'hood');
  P(hood, geo('pl-nose', () => nose), paint);
  parts.hood = hood;
  // cabine: base pintada (metade de baixo), vidros e teto
  const half = (z, rx, ry, y0) => { const out = []; for (let i = 0; i <= 10; i++) { const a = PI + (i / 10) * PI; out.push([Math.cos(a) * rx, y0 + Math.sin(a) * ry, z]); } return out; };
  P(body, geo('pl-cab', () => loftGeometry([half(1.95, 0.56, 0.55, cy + 0.02), half(1.2, 0.6, 0.6, cy + 0.02), half(0.0, 0.58, 0.58, cy + 0.05)], { closeRing: false, caps: false })), paint);
  const tail = [[0.0, 0.05, 0.58, 0.62], [-0.8, 0.1, 0.48, 0.52], [-2.0, 0.2, 0.3, 0.36], [-3.3, 0.32, 0.1, 0.14]];
  P(body, geo('pl-tail', () => loftGeometry(tail.map(([z, dy, rx, ry]) => ring(16, 0, cy + dy, z, rx, ry, 1.3)), { caps: true })), paint);
  P(body, geo('pl-stripe', () => loftGeometry(tail.slice(0, 3).map(([z, dy, rx, ry]) => ring(16, 0, cy + dy - 0.05, z, rx * 1.01, ry * 0.25, 1.3)), { caps: false })), stripe);
  P(body, surface('pl-ws', 6, 3, (u, v, o) => { const x = 2 * u - 1; o.set(x * 0.5, lerp(cy + 0.25, cy + 0.66, v), lerp(1.95, 1.35, v) + 0.06 * (1 - x * x)); }), glass);
  P(body, rbox(1.1, 0.06, 1.45, 0.03), paint, 0, cy + 0.7, 0.62);
  P(body, surface('pl-rw', 4, 2, (u, v, o) => { const x = 2 * u - 1; o.set(x * 0.52, lerp(cy + 0.22, cy + 0.66, v), lerp(-0.05, 0.05, v)); }), glass);
  // portas laterais (metade de baixo pintada + vidro) com dobradiça na frente
  for (const s of [1, -1]) {
    const d = part(root, 'door' + (s > 0 ? 0 : 1), s * 0.58, 0, 1.3);
    d.userData.side = s; d.userData.angle = 1.0;
    const inner = new THREE.Group(); inner.position.set(-s * 0.58, 0, -1.3); d.add(inner);
    P(inner, panel('pl-dwin' + s, [[0.15, cy + 0.2], [1.25, cy + 0.2], [1.3, cy + 0.62], [0.15, cy + 0.66]], (z, y) => [s * 0.6, y, z]), glass);
    P(inner, rbox(0.03, 0.08, 1.15, 0.01), paint, s * 0.6, cy + 0.66, 0.72);
    mergePart(d);
    parts.doors.push(d);
  }
  // asas e empenagem
  const air = [[1.55, 0], [1.42, 0.07], [1.1, 0.1], [0.5, 0.08], [0.0, 0.0], [0.5, -0.015], [1.1, -0.02], [1.42, -0.01]];
  const wy = cy + 0.74;
  P(body, extrude('pl-wing', air.map(([z, y]) => [z, wy + y]), -5.3, 5.3, { bevel: 0.01 }), paint);
  for (const s of [1, -1]) { P(body, rbox(0.5, 0.012, 0.25, 0.005), stripe, s * 4.6, wy + 0.08, 1.0).castShadow = false; rod(body, [s * 0.55, cy - 0.25, 0.95], [s * 2.6, wy - 0.02, 0.85], 0.03, trim); }
  const ail = [];
  for (const s of [1, -1]) {
    const a = part(root, 'aileron' + s, s * 3.8, wy, 0.0);
    P(a, rbox(1.9, 0.03, 0.32, 0.01), paint, 0, 0, -0.14);
    mergePart(a); ail.push([a, s]);
  }
  P(body, extrude('pl-hstab', [[-2.65, cy + 0.32], [-2.8, cy + 0.36], [-3.25, cy + 0.36], [-3.3, cy + 0.3]], -1.75, 1.75, { bevel: 0.01 }), paint);
  const elev = part(root, 'elevator', 0, cy + 0.33, -3.3);
  P(elev, rbox(3.3, 0.03, 0.3, 0.01), paint, 0, 0, -0.14); mergePart(elev);
  P(body, extrude('pl-fin', [[-2.55, cy + 0.35], [-3.1, cy + 1.55], [-3.45, cy + 1.55], [-3.35, cy + 0.35]], -0.03, 0.03, { bevel: 0.01 }), stripe);
  const rudder = part(root, 'rudder', 0, 0, -3.42);
  P(rudder, extrude('pl-rud', [[0, cy + 0.38], [0, cy + 1.5], [-0.28, cy + 1.45], [-0.25, cy + 0.38]], -0.025, 0.025, { bevel: 0.008 }), paint); mergePart(rudder);
  // hélice
  const prop = part(root, 'prop', 0, cy + 0.06, 3.32);
  P(prop, cone(0.16, 0.3, 16), M.plastic('#c62b2b'), 0, 0, 0.15, PI / 2, 0, 0);
  for (const a of [0, PI]) P(prop, rbox(0.12, 0.95, 0.03, 0.01), M.plastic('#1b1b1d'), 0, 0, 0.04, 0.25, 0, a);
  mergePart(prop);
  const pblur = new THREE.Mesh(geo('pl-blur', () => new THREE.CircleGeometry(0.95, 32)), mat('heli-blur', () => new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0, depthWrite: false })));
  pblur.position.set(0, cy + 0.06, 3.36); pblur.userData.part = true; pblur.castShadow = false; root.add(pblur);
  // trem de pouso
  parts.wheels = wheelSet(root, [{ x: 1.1, y: 0.25, z: 0.4, r: 0.25, w: 0.14 }, { x: -1.1, y: 0.25, z: 0.4, r: 0.25, w: 0.14 }, { x: 0.0001, y: 0.21, z: 2.6, r: 0.21, w: 0.12, steer: 1 }], { rimMat: M.alloy(), style: 'steel' });
  for (const s of [1, -1]) { rod(body, [s * 0.45, cy - 0.35, 0.5], [s * 1.1, 0.28, 0.4], 0.035, trim); P(body, sph(1, 12, 8), paint, s * 1.1, 0.33, 0.42, 0, 0, 0, 0.1, 0.18, 0.38); }
  rod(body, [0, cy - 0.35, 2.55], [0, 0.22, 2.6], 0.035, M.steel());
  // interior
  const inside = part(root, 'interior');
  P(inside, box(1.0, 0.04, 2.0), M.fabric('#2a2a2a'), 0, cy - 0.38, 0.8);
  seatMesh(inside, 0.26, cy - 0.12, 1.0, '#5a4a3a', 0.44); seatMesh(inside, -0.26, cy - 0.12, 1.0, '#5a4a3a', 0.44);
  P(inside, rbox(0.95, 0.14, 0.45, 0.05), M.leather('#5a4a3a'), 0, cy - 0.12, 0.25);
  P(inside, rbox(1.0, 0.24, 0.2, 0.05), dark, 0, cy + 0.12, 1.75);
  P(inside, plane(0.5, 0.15), M.emissiveTex('gauges', gaugeTex(), 0.9), 0, cy + 0.15, 1.645, 0, PI, 0);
  noShadow(mergePart(inside));
  parts.interior = inside;
  parts.lamps.head = lampPart(root, 'lamp-head', 'head0', [[rbox(0.18, 0.06, 0.04, 0.02), 1.6, wy + 0.02, 1.52]]);
  P(body, sph(0.05, 8, 6), M.lamp('red1'), 5.32, wy, 0.8); P(body, sph(0.05, 8, 6), M.lamp('sig1'), -5.32, wy, 0.8);
  parts.lamps.beaconR = lampPart(root, 'beacon', 'red0', [[sph(0.05, 8, 6), 0, cy + 1.58, -3.3]]);
  parts.animate = s => {
    prop.rotation.z += s.rpm * s.dt * 90;
    pblur.material.opacity = clamp((s.rpm - 0.25) * 0.3, 0, 0.2);
    for (const [a, side] of ail) a.rotation.x = s.steer * 0.35 * side;
    rudder.rotation.y = -s.steer * 0.3;
    elev.rotation.x = clamp((s.extra?.pitchIn || 0) * 0.3, -0.3, 0.3);
    if (parts.lamps.beaconR) parts.lamps.beaconR.material = M.lamp(s.rpm > 0.05 && (s.t * 1.1) % 1 < 0.12 ? 'red1' : 'red0');
  };
  const meta = {
    // headY: forro da cabine (V5, 3 — a cabeça não sai pelo teto)
    type: 'plane', seats: [{ pos: [0.26, cy - 0.15, 1.0], pose: 'sit', scale: 0.6, label: 'Piloto', door: 0, exit: [1.4, 0, 1.0], headY: cy + 0.64 }, { pos: [-0.26, cy - 0.15, 1.0], pose: 'sit', scale: 0.6, label: 'Copiloto', door: 1, exit: [-1.4, 0, 1.0], headY: cy + 0.64 },
      { pos: [0.24, cy - 0.15, 0.25], pose: 'sit', scale: 0.6, label: 'Passageiro esq.', door: 0, exit: [1.4, 0, 0.2], headY: cy + 0.64 }, { pos: [-0.24, cy - 0.15, 0.25], pose: 'sit', scale: 0.6, label: 'Passageiro dir.', door: 1, exit: [-1.4, 0, 0.2], headY: cy + 0.64 }],
    doorLabels: ['porta esquerda', 'porta direita'],
    // V8 (E): motor de pistão sob o nariz (capô 'hideOnly': o nariz some ao abrir)
    engineBay: { key: 'pl', engine: 'piston', zc: 2.55, yb: cy - 0.2, hw: 0.35, batX: 0.3, batZ: 2.2, batBase: cy - 0.2, hideOnly: true, camZ: 1.2 },
    size: [10.6, 2.9, 7.3], headlight: [0, cy - 0.1, 3.4], lightRange: 70, lightPower: 140, smoke: [0, cy + 0.3, 2.8],
    cam: { dist: 15, height: 4, look: 1.6 }, phys: { maxSpeed: 62, accel: 7, vRot: 24, ceiling: 400 }, fuel: 160, hp: 140, sound: 'prop', horn: null, key: true, lights: true, signals: false, skill: 'piloting', trunkSlots: 6, trunkLabel: 'bagageiro', noLid: true, boxes: [[0, 0.5, 0.6, 2.8, 0.3, 2.1], [0, 0.9, 5.3, 0.8, 1.9, 2.15]], boardTime: 1.3, boardAnim: 'enter_car', exitAnim: 'exit_car',
  };
  return { root, parts, meta };
}

// ================================================================== lancha
function hullRings(L, B, n, { deck, keel, sheer = 0.3, bowRise = 0.4, deadrise = 0.3, rounded = false, transom = 0.85 }) {
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;                        // 0 popa → 1 proa
    const z = -L / 2 + L * t;
    const bow = Math.max(0, (t - 0.55) / 0.45);
    const hw = B / 2 * (t < 0.55 ? lerp(transom, 1, Math.sin(t / 0.55 * PI / 2)) : Math.cos(bow * PI / 2) ** 0.9) + 0.001;
    const top = deck + sheer * (bow ** 2) + (rounded ? 0.25 * (1 - t) ** 3 : 0);
    const bot = keel + bowRise * bow ** 1.6;
    const pts = [];
    const m = 8;
    for (let k = 0; k <= m; k++) {
      const a = k / m; // 0 borda esq → 1 borda dir
      const s = Math.cos(a * PI);
      let x, y;
      if (rounded) { x = s * hw; y = bot + (top - bot) * (1 - Math.sin(a * PI) ** 0.6); }
      else { const sa = Math.abs(s); x = s * hw * (sa > 0.55 ? 1 : 0.55 + (sa / 0.55) * 0.45); y = sa > 0.55 ? lerp(bot + deadrise * 0.7, top, (sa - 0.55) / 0.45) : bot + deadrise * (sa / 0.55); }
      pts.push([x, y, z]);
    }
    rings.push(pts);
  }
  return rings;
}

export function speedboat(p = {}) {
  const root = new THREE.Group();
  const paint = M.paint(p.color || '#f3f3f0'), stripe = M.paint(p.stripe || '#173f7a'), glass = M.glass(), white = M.leather('#eeeae2'), teak = M.wood('#a07040');
  const parts = { lamps: {} };
  const body = new THREE.Group(); root.add(body);
  const L = 6.8, B = 2.3;
  const rings = hullRings(L, B, 18, { deck: 1.0, keel: 0.0, sheer: 0.25, bowRise: 0.55, deadrise: 0.35 });
  P(body, geo('sb-hull', () => loftGeometry(rings, { closeRing: false, caps: false })), paint);
  P(body, geo('sb-hullin', () => loftGeometry(rings.map(r => r.map(([x, y, z]) => [x * 0.95, y + 0.06, z]).reverse()), { closeRing: false, caps: false })), M.matte('#d9d4ca'));
  P(body, geo('sb-stripe', () => loftGeometry(rings.slice(1, 17).map(r => [r[1], r[0]].map(([x, y, z], i) => [x * 1.005, y - 0.12 + i * 0.12, z])), { closeRing: false, caps: false })), stripe);
  P(body, geo('sb-stripe2', () => loftGeometry(rings.slice(1, 17).map(r => [r[8], r[7]].map(([x, y, z], i) => [x * 1.005, y - 0.12 + (1 - i) * 0.12, z]).reverse()), { closeRing: false, caps: false })), stripe);
  // popa (espelho), convés de proa, piso
  const tr = rings[0];
  P(body, panel('sb-transom', tr.map(([x, y]) => [x, y]), (x, y) => [x, y, -L / 2], [0, 0, -1]), paint);
  P(body, surface('sb-bowdeck', 6, 8, (u, v, o) => { const i = Math.round(lerp(11, 18, v)); const r = rings[Math.min(18, i)]; const x = 2 * u - 1; o.set(x * Math.abs(r[0][0]) * 0.99, r[0][1] + 0.05 * (1 - x * x), r[0][2]); }, { flip: true }), paint);
  P(body, box(B * 0.82, 0.04, L * 0.6), teak, 0, 0.32, -0.6);
  for (const s of [1, -1]) P(body, tubeGeo('sb-gun' + s, rings.filter((_, i) => i % 2 === 0).map(r => [s > 0 ? r[0][0] : r[8][0], r[0][1] + 0.02, r[0][2]]), 0.035, 30, 6), M.plastic('#202022'));
  // para-brisa e console
  P(body, surface('sb-ws', 8, 3, (u, v, o) => { const x = 2 * u - 1; o.set(x * 0.95, lerp(1.05, 1.5, v), 0.95 - v * 0.25 + 0.25 * (x * x)); }), glass);
  P(body, tubeGeo('sb-wsf', [[-0.95, 1.5, 0.95], [-0.5, 1.5, 0.78], [0, 1.5, 0.7], [0.5, 1.5, 0.78], [0.95, 1.5, 0.95]], 0.018, 20, 6), M.chrome());
  P(body, rbox(0.6, 0.55, 0.45, 0.06), paint, 0.42, 0.62, 0.55);
  P(body, plane(0.36, 0.13), M.emissiveTex('gauges', gaugeTex(), 0.9), 0.42, 0.88, 0.33, -0.4, PI, 0);
  const steer = part(root, 'steer', 0.42, 0.95, 0.28); steer.rotation.x = 0.9;
  const sw = new THREE.Group(); steer.add(sw);
  P(sw, geo('swheel', () => new THREE.TorusGeometry(0.18, 0.02, 8, 28)), M.chrome());
  P(sw, cyl(0.04, 0.04, 0.05, 12), M.plastic('#111'), 0, 0, 0, PI / 2);
  mergePart(sw); parts.steer = sw;
  seatMesh(body, 0.42, 0.62, -0.05, '#eeeae2', 0.5); seatMesh(body, -0.42, 0.62, -0.05, '#eeeae2', 0.5);
  P(body, rbox(B * 0.85, 0.16, 0.55, 0.06), white, 0, 0.55, -2.4); P(body, rbox(B * 0.85, 0.5, 0.14, 0.06), white, 0, 0.8, -2.72);
  P(body, rbox(1.4, 0.08, 1.1, 0.06), white, 0, 1.06, 2.1); // solário
  for (const s of [1, -1]) P(body, tubeGeo('sb-rail' + s, [[s * 0.7, 1.2, 1.4], [s * 0.6, 1.25, 2.5], [s * 0.25, 1.32, 3.25], [0, 1.34, 3.35]], 0.014, 16, 6), M.chrome());
  // motor de popa (gira com o leme)
  const ob = part(root, 'outboard', 0, 0.8, -L / 2 - 0.12);
  P(ob, rbox(0.42, 0.55, 0.55, 0.12), M.plastic('#15161a'), 0, 0.25, -0.1);
  P(ob, rbox(0.12, 0.85, 0.16, 0.04), M.plastic('#15161a'), 0, -0.4, -0.1);
  const prop = new THREE.Group(); prop.position.set(0, -0.78, -0.02); ob.add(prop);
  for (const a of [0, 2.1, 4.2]) P(prop, rbox(0.04, 0.18, 0.08, 0.01), M.alloy(), 0, 0.09, 0, 0, 0, a).rotation.order = 'ZYX';
  parts.outboard = ob;
  parts.lamps.head = lampPart(root, 'lamp-head', 'head0', [[sph(0.06, 10, 8), 0, 1.28, 3.0]]);
  P(body, sph(0.04, 8, 6), M.lamp('red1'), 0.35, 1.25, 2.75); P(body, sph(0.04, 8, 6), M.lamp('sig1'), -0.35, 1.25, 2.75);
  parts.animate = st => { ob.rotation.y = -st.steer * 0.45; prop.rotation.z += st.rpm * st.dt * 60; };
  const meta = {
    type: 'boat', seats: [{ pos: [0.42, 0.6, -0.02], pose: 'sit', scale: 0.62, label: 'Piloto', exit: [2.0, 0, 0] }, { pos: [-0.42, 0.6, -0.02], pose: 'sit', scale: 0.62, label: 'Carona', exit: [-2.0, 0, 0] },
      { pos: [0.5, 0.55, -2.35], pose: 'sit', scale: 0.62, label: 'Popa esq.', exit: [2, 0, -2.3] }, { pos: [-0.5, 0.55, -2.35], pose: 'sit', scale: 0.62, label: 'Popa dir.', exit: [-2, 0, -2.3] }, { pos: [0, 1.1, 2.1], pose: 'lie', scale: 0.7, label: 'Solário', exit: [2, 0, 2] }],
    // V8 (E): motor de popa no espelho (capô 'hideOnly': o motor de popa de série some; a inspeção mostra o motor atrás)
    engineBay: { key: 'sb', engine: 'marine', zc: -3.6, yb: 0.5, hw: 0.2, batX: 0.25, batZ: 0.2, batBase: 0.9, hideOnly: true, hide: ['outboard'], camZ: -1.5 },
    size: [2.4, 1.6, 6.9], draft: 0.32, headlight: [0, 1.25, 3.1], lightRange: 45, smoke: [0, 1.0, -3.3],
    cam: { dist: 10, height: 3.2, look: 1.0 }, phys: { maxSpeed: 24, accel: 5, turn: 0.9, grip: 1.6, brake: 3 }, fuel: 120, hp: 100, sound: 'outboard', horn: 'ship-small', key: true, lights: true, signals: false, skill: 'piloting', trunkSlots: 8, trunkLabel: 'paiol', noLid: true, boxes: [], boardTime: 0.9, boardAnim: 'enter_car', exitAnim: 'exit_car',
  };
  return { root, parts, meta };
}

// ================================================================== navio a vela (bergantim)
export function ship(p = {}) {
  const root = new THREE.Group();
  const wood = M.wood(p.hull || '#5a3a20'), deckW = M.wood('#9c7650'), dark = M.wood('#3a2614'), sailM = M.canvas(p.sail || '#efe6d0'), iron = M.plastic('#1e1e20');
  const parts = { lamps: {} };
  const body = new THREE.Group(); root.add(body);
  const L = 18, B = 5.6, deckY = 2.7;
  const rings = hullRings(L, B, 22, { deck: deckY, keel: 0.0, sheer: 1.1, bowRise: 1.1, rounded: true, transom: 0.8 });
  P(body, geo('sh-hull', () => loftGeometry(rings, { closeRing: false, caps: false })), wood);
  P(body, geo('sh-hullin', () => loftGeometry(rings.map(r => r.map(([x, y, z]) => [x * 0.93, y + 0.15, z]).reverse()), { closeRing: false, caps: false })), dark);
  P(body, geo('sh-band', () => loftGeometry(rings.slice(1, 21).map(r => [r[0], r[1]].map(([x, y, z], i) => [x * 1.01, deckY - 0.75 + i * 0.25, z])), { closeRing: false, caps: false })), M.paint('#c9a23a'));
  P(body, geo('sh-band2', () => loftGeometry(rings.slice(1, 21).map(r => [r[8], r[7]].map(([x, y, z], i) => [x * 1.01, deckY - 0.75 + (1 - i) * 0.25, z]).reverse()), { closeRing: false, caps: false })), M.paint('#c9a23a'));
  P(body, panel('sh-transom', rings[0].map(([x, y]) => [x, y]), (x, y) => [x, y, -L / 2], [0, 0, -1]), wood);
  P(body, surface('sh-deck', 8, 20, (u, v, o) => { const i = Math.min(22, Math.round(v * 22)); const r = rings[i]; const x = 2 * u - 1; o.set(x * Math.abs(r[0][0]) * 0.97, deckY - 0.35 + 0.05 * (1 - x * x) + (i > 18 ? (i - 18) * 0.12 : 0), r[0][2]); }, { flip: true }), deckW);
  // castelo de popa (tombadilho) e cabine do capitão
  const qz0 = -L / 2 + 0.3, qz1 = -L / 2 + 4.6;
  P(body, box(B * 0.78, 1.5, qz1 - qz0), dark, 0, deckY + 0.35, (qz0 + qz1) / 2);
  P(body, box(B * 0.82, 0.08, qz1 - qz0 + 0.2), deckW, 0, deckY + 1.12, (qz0 + qz1) / 2);
  const win = part(root, 'lamp-lamp');
  for (const x of [-1.4, -0.6, 0.6, 1.4]) P(win, rbox(0.4, 0.45, 0.04, 0.02), M.lamp('lamp0'), x, deckY + 0.45, qz1 + 0.01);
  P(win, rbox(0.3, 0.45, 0.04, 0.02), M.lamp('lamp0'), 0, deckY + 0.95, -L / 2 - 0.02);
  parts.lamps.lamp = noShadow(mergePart(win)).children[0];
  P(body, rbox(0.7, 1.15, 0.06, 0.02), M.wood('#6e4a2a'), 0, deckY + 0.2, qz1 + 0.02);
  for (const s of [1, -1]) for (let z = qz0; z <= qz1; z += 0.45) P(body, cyl(0.035, 0.035, 0.6, 6), dark, s * B * 0.38, deckY + 1.45, z);
  for (const s of [1, -1]) P(body, box(0.08, 0.06, qz1 - qz0), dark, s * B * 0.38, deckY + 1.75, (qz0 + qz1) / 2);
  // balaústres no convés
  for (const s of [1, -1]) P(body, tubeGeo('sh-rail' + s, rings.filter((_, i) => i % 2 === 0 && i > 2).map(r => [(s > 0 ? r[0][0] : r[8][0]) * 0.97, r[0][1] + 0.55, r[0][2]]), 0.05, 30, 6), dark);
  // canhões decorativos
  for (const s of [1, -1]) for (const z of [-2.5, 0.5, 3.5]) { P(body, rbox(0.5, 0.35, 0.8, 0.05), dark, s * 1.9, deckY - 0.2, z); P(body, cyl(0.12, 0.15, 1.2, 12), iron, s * 2.3, deckY + 0.05, z, 0, 0, s * PI / 2); }
  // gurupés, mastros, vergas e velas
  rod(body, [0, deckY + 0.9, L / 2 - 1.0], [0, deckY + 2.6, L / 2 + 4.5], 0.13, dark, 10);
  const masts = [{ z: 3.6, h: 15 }, { z: -2.2, h: 17.5 }];
  const lines = [];
  const yards = [];
  const sails = [];
  for (const m of masts) {
    rod(body, [0, deckY - 0.5, m.z], [0, deckY + m.h, m.z], 0.22, dark, 12);
    P(body, cyl(0.6, 0.6, 0.1, 12), dark, 0, deckY + m.h * 0.62, m.z);
    for (const [hy, w, sh] of [[0.32, 8.0, 0.28], [0.6, 6.2, 0.24], [0.85, 4.4, 0.18]]) {
      const yg = part(root, 'yard', 0, deckY + m.h * (hy + sh), m.z);
      P(yg, cyl(0.1, 0.1, w, 8), dark, 0, 0, 0, 0, 0, PI / 2);
      const sail = new THREE.Group(); yg.add(sail); sail.position.y = -0.1;
      const hh = m.h * sh * 0.95;
      P(sail, surface(`sh-sail${w}`, 8, 6, (u, v, o) => { const x = (2 * u - 1) * w * 0.48 * (1 - v * 0.08); o.set(x, -v * hh, Math.sin(u * PI) * Math.sin(v * PI * 0.9) * 0.9 + 0.05); }), sailM).castShadow = true;
      sails.push(sail); yards.push(yg);
      lines.push([-w / 2, deckY + m.h * (hy + sh), m.z, -B * 0.42, deckY + 0.6, m.z - 1], [w / 2, deckY + m.h * (hy + sh), m.z, B * 0.42, deckY + 0.6, m.z - 1]);
    }
    for (const s of [1, -1]) for (let k = 0; k < 4; k++) lines.push([0, deckY + m.h * 0.62, m.z, s * B * 0.46, deckY + 0.5, m.z - 1.2 + k * 0.6]);
    lines.push([0, deckY + m.h, m.z, 0, deckY + m.h * 0.5, m.z + 5.5]);
  }
  // bujarrona
  const jib = part(root, 'jib');
  P(jib, panel('sh-jib', [[3.6, deckY + 12.5], [L / 2 + 3.8, deckY + 2.4], [3.9, deckY + 1.2]], (z, y) => [0, y, z]), sailM);
  mergePart(jib);
  lines.push([0, deckY + 14, 3.6, 0, deckY + 2.6, L / 2 + 4.5], [0, deckY + 17, -2.2, 0, deckY + 15, 3.6], [0, deckY + 17, -2.2, 0, deckY + 1.6, -L / 2 + 0.4]);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines.flat(), 3));
  const rig = new THREE.LineSegments(lg, mat('rigging', () => new THREE.LineBasicMaterial({ color: 0x1c140c })));
  rig.userData.part = true; root.add(rig);
  // bandeira
  const flag = part(root, 'flag', 0, deckY + 17.6, -2.2);
  P(flag, plane(1.6, 1.0), mat('flagm', () => new THREE.MeshStandardMaterial({ map: ctex('flag', 128, 80, (g, w, h) => { g.fillStyle = '#7a1414'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8c547'; g.beginPath(); g.arc(w / 2, h / 2, 22, 0, PI * 2); g.fill(); g.fillStyle = '#7a1414'; g.beginPath(); g.arc(w / 2 + 6, h / 2, 18, 0, PI * 2); g.fill(); }), side: THREE.DoubleSide, roughness: 0.9 })), -0.8, 0, 0, 0, PI / 2, 0);
  // leme e timão
  const rudder = part(root, 'rudder', 0, 0.9, -L / 2 - 0.05);
  P(rudder, box(0.15, 2.0, 1.0), dark, 0, 0, -0.5); mergePart(rudder);
  const helm = part(root, 'steer', 0, deckY + 1.95, qz1 - 1.2);
  const hw = new THREE.Group(); helm.add(hw);
  P(hw, tor(0.5, 0.04, 6, 24), M.wood('#6e4a2a'));
  for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; rod(hw, [0, 0, 0], [Math.cos(a) * 0.68, Math.sin(a) * 0.68, 0], 0.025, M.wood('#6e4a2a'), 5); }
  mergePart(hw); parts.steer = hw;
  P(body, rbox(0.25, 1.3, 0.25, 0.05), dark, 0, deckY + 1.45, qz1 - 1.05);
  P(body, cyl(0.15, 0.2, 0.5, 8), M.lamp('lamp1'), 0, deckY + 2.5, -L / 2 + 0.2);
  parts.animate = st => {
    const sails2 = clamp(st.riders ? (st.extra?.sails ?? st.vehicle?.sails ?? 0) : (st.vehicle?.sails ?? 0.6), 0, 1);
    const w = st.wind || { dir: [0, 1], strength: 0.5 };
    const yaw = st.root.rotation.y;
    let rel = Math.atan2(w.dir[0], w.dir[1]) - yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const brace = clamp(rel * 0.5, -0.7, 0.7);
    for (const y of yards) y.rotation.y += (brace - y.rotation.y) * Math.min(1, st.dt * 1.5);
    const belly = (0.3 + Math.min(1.2, w.strength) * 0.8) * (Math.cos(rel) > -0.3 ? 1 : 0.4);
    for (const s of sails) { const k = 0.08 + 0.92 * sails2; s.scale.y += (k - s.scale.y) * Math.min(1, st.dt * 2); s.scale.z = 0.2 + belly * sails2 + Math.sin(st.t * 2.2 + s.id) * 0.04 * w.strength; s.visible = s.scale.y > 0.1; }
    jib.visible = sails2 > 0.2;
    flag.rotation.y = rel + Math.sin(st.t * 5) * 0.12;
    rudder.rotation.y = -st.steer * 0.5;
    hw.rotation.z = -st.steer * 2.5;
  };
  const seats = [{ pos: [0, deckY + 1.15, qz1 - 1.75], pose: 'stand', scale: 1, label: 'Timoneiro', exit: [3.2, 0, -4] }];
  for (const [x, z] of [[1.2, 1], [-1.2, 1], [1.2, -1], [-1.2, -1], [0.8, 5], [-0.8, 5], [1.4, -6], [-1.4, -6]]) seats.push({ pos: [x, deckY - 0.3 + (z < -5 ? 1.45 : 0), z], pose: 'stand', scale: 1, label: `Convés ${seats.length}`, exit: [x > 0 ? 3.6 : -3.6, 0, z] });
  const meta = {
    type: 'boat', sail: true, seats, size: [5.6, 18, 19], draft: 1.45, smoke: [0, deckY, 0],
    cam: { dist: 30, height: 10, look: 4 }, phys: { accel: 1.5, maxSpeed: 9, turn: 0.28, grip: 1.2 }, fuel: 0, hp: 450, sound: null, horn: 'ship', dmgScale: 0.5, noEngine: true, key: false, lights: true, signals: false, skill: 'piloting', trunkSlots: 40, trunkLabel: 'porão', noLid: true, boxes: [], boardTime: 1.0, boardAnim: 'enter_car', exitAnim: 'exit_car',
  };
  return { root, parts, meta };
}

// ================================================================== carruagem e carroça (cavalos animados)
function team(root, list, params) {
  const horses = list.map(([x, z, species]) => {
    const rig = buildAnimal(species || 'horse', { coat: params.coat || 'baio', tack: 'nenhum' });
    rig.mesh.position.set(x, 0, z);
    root.add(rig.mesh);
    const col = new THREE.Mesh(tor(0.3 * rig.k, 0.06, 6, 16), M.leather('#2a1a0e'));
    col.position.set(x, rig.R.J.neck1[1] - 0.05, z + rig.R.J.neck1[2] - 0.05); col.rotation.x = PI / 2 - 0.6; col.castShadow = true;
    // V6 (F): coalheira em volta da base do pescoço do modelo novo (seção do corpo medida na montagem da malha)
    const C = rig.R.collar;
    if (C) { col.position.set(x, C.y, z + C.z); col.rotation.x = C.rx; col.scale.set(C.sx / (0.3 * rig.k), C.sy / (0.3 * rig.k), 1); }
    root.add(col);
    return rig;
  });
  return horses;
}

export function carriage(p = {}) {
  const root = new THREE.Group();
  const paint = M.paint(p.color || '#1c2a22'), gold = M.matte('#c9a24a', 0.35, 0.8), woodD = M.wood('#4a2f1a'), glass = M.glass(), velvet = M.fabric('#6a1622');
  const parts = { lamps: {}, doors: [] };
  const body = new THREE.Group(); root.add(body);
  const W = 1.5, y0 = 0.95, y1 = 2.25, z0 = -1.25, z1 = 0.55;
  const prof = [[z0, y0 + 0.2], [z0 + 0.1, y0], [z1 - 0.1, y0], [z1, y0 + 0.2], [z1 + 0.05, y1 - 0.2], [z1 - 0.1, y1], [z0 + 0.1, y1], [z0 - 0.05, y1 - 0.2]];
  // paredes laterais com porta no meio
  const dz0 = -0.65, dz1 = -0.05;
  for (const s of [1, -1]) {
    const x0 = s > 0 ? W / 2 - 0.05 : -W / 2, x1 = s > 0 ? W / 2 : -W / 2 + 0.05;
    P(body, extrude('cg-wallR' + s, [[z0, y0 + 0.2], [z0 + 0.1, y0], [dz0, y0], [dz0, y1], [z0 + 0.1, y1], [z0 - 0.05, y1 - 0.2]], x0, x1, { bevel: 0.01 }), paint);
    P(body, extrude('cg-wallF' + s, [[dz1, y0], [z1 - 0.1, y0], [z1, y0 + 0.2], [z1 + 0.05, y1 - 0.2], [z1 - 0.1, y1], [dz1, y1]], x0, x1, { bevel: 0.01 }), paint);
    P(body, panel('cg-win' + s, [[z0 + 0.15, y0 + 0.7], [dz0 - 0.08, y0 + 0.7], [dz0 - 0.08, y1 - 0.15], [z0 + 0.15, y1 - 0.15]], (z, y) => [s * (W / 2 + 0.006), y, z], [s, 0, 0]), M.glassDark());
    const d = part(root, 'door' + (s > 0 ? 0 : 1), s * W / 2, 0, dz1);
    d.userData.side = s; d.userData.angle = 1.4;
    const inner = new THREE.Group(); inner.position.set(-s * W / 2, 0, -dz1); d.add(inner);
    P(inner, extrude('cg-door' + s, [[dz0 + 0.005, y0 + 0.02], [dz1 - 0.005, y0 + 0.02], [dz1 - 0.005, y0 + 0.65], [dz0 + 0.005, y0 + 0.65]], x0, x1, { bevel: 0.008 }), paint);
    P(inner, panel('cg-dwin' + s, [[dz0 + 0.03, y0 + 0.65], [dz1 - 0.03, y0 + 0.65], [dz1 - 0.03, y1 - 0.12], [dz0 + 0.03, y1 - 0.12]], (z, y) => [s * (W / 2 - 0.025), y, z]), glass);
    P(inner, box(0.04, 0.04, dz1 - dz0), gold, s * (W / 2 + 0.01), y0 + 0.66, (dz0 + dz1) / 2);
    P(inner, box(0.04, 1.3, 0.04), gold, s * (W / 2 + 0.01), (y0 + y1) / 2, dz0 + 0.02);
    P(inner, box(0.04, 1.3, 0.04), gold, s * (W / 2 + 0.01), (y0 + y1) / 2, dz1 - 0.02);
    P(inner, sph(0.06, 10, 8), gold, s * (W / 2 + 0.03), y0 + 0.45, (dz0 + dz1) / 2);
    mergePart(d); parts.doors.push(d);
    P(body, box(0.05, 0.05, z1 - z0 + 0.1), gold, s * (W / 2 + 0.01), y1 - 0.2, (z0 + z1) / 2);
  }
  P(body, extrude('cg-front', [[z1 - 0.06, y0 + 0.2], [z1, y0 + 0.2], [z1 + 0.05, y1 - 0.2], [z1 - 0.01, y1 - 0.2]], -W / 2, W / 2, { bevel: 0.01 }), paint);
  P(body, panel('cg-fwin', [[-0.45, y0 + 0.8], [0.45, y0 + 0.8], [0.45, y1 - 0.3], [-0.45, y1 - 0.3]], (x, y) => [x, y, z1 + 0.06], [0, 0, 1]), M.glassDark());
  P(body, extrude('cg-back', [[z0 - 0.05, y0 + 0.2], [z0 + 0.01, y0 + 0.2], [z0 + 0.01, y1 - 0.2], [z0 - 0.06, y1 - 0.2]], -W / 2, W / 2, { bevel: 0.01 }), paint);
  P(body, surface('cg-roof', 6, 8, (u, v, o) => { const x = 2 * u - 1; o.set(x * (W / 2 + 0.06), y1 - 0.18 + 0.2 * (1 - x * x) * Math.sin(PI * (0.15 + 0.7 * v)) + 0.05, lerp(z1 + 0.1, z0 - 0.1, v)); }, { flip: false }), M.matte('#121212', 0.6));
  P(body, box(W - 0.1, 0.06, z1 - z0), woodD, 0, y0 + 0.03, (z0 + z1) / 2);
  P(body, box(W + 0.1, 0.04, 0.9), woodD, 0, y1 + 0.18, -0.4); // bagageiro
  for (const s of [1, -1]) P(body, box(0.04, 0.12, 0.9), gold, s * (W / 2 + 0.04), y1 + 0.24, -0.4);
  // interior (bancos frente a frente)
  const inside = part(root, 'interior');
  P(inside, rbox(W - 0.15, 0.14, 0.45, 0.04), velvet, 0, y0 + 0.42, z0 + 0.32); P(inside, rbox(W - 0.15, 0.6, 0.1, 0.04), velvet, 0, y0 + 0.75, z0 + 0.1);
  P(inside, rbox(W - 0.15, 0.14, 0.45, 0.04), velvet, 0, y0 + 0.42, z1 - 0.32); P(inside, rbox(W - 0.15, 0.6, 0.1, 0.04), velvet, 0, y0 + 0.75, z1 - 0.1);
  noShadow(mergePart(inside)); parts.interior = inside;
  // chassi, molas, boleia, lanternas
  rod(body, [0, 0.75, z0 - 0.4], [0, 0.75, 1.9], 0.06, woodD);
  for (const s of [1, -1]) { rod(body, [s * 0.4, 0.7, z0 - 0.5], [s * 0.4, 0.7, 1.5], 0.04, woodD); P(body, tor(0.12, 0.03, 6, 14, PI), M.steel(), s * 0.55, 0.8, z0 - 0.2, 0, PI / 2, 0); P(body, tor(0.12, 0.03, 6, 14, PI), M.steel(), s * 0.55, 0.8, 0.9, 0, PI / 2, 0); }
  P(body, rbox(1.3, 0.12, 0.5, 0.04), woodD, 0, 1.75, 1.05); P(body, rbox(1.3, 0.4, 0.08, 0.03), woodD, 0, 1.95, 0.82);
  P(body, rbox(1.2, 0.08, 0.45, 0.03), velvet, 0, 1.84, 1.05);
  P(body, box(1.2, 0.05, 0.5), woodD, 0, 1.2, 1.45, 0.5, 0, 0);
  const lan = part(root, 'lamp-lamp');
  for (const s of [1, -1]) { P(body, cyl(0.07, 0.09, 0.05, 8), gold, s * 0.72, 1.98, 0.85); P(lan, cyl(0.06, 0.06, 0.18, 8), M.lamp('lamp0'), s * 0.72, 2.1, 0.85); P(body, cone(0.09, 0.12, 8), gold, s * 0.72, 2.25, 0.85); }
  parts.lamps.lamp = noShadow(mergePart(lan)).children[0];
  // varais e cavalos
  for (const s of [1, -1]) rod(body, [s * 0.35, 0.85, 1.5], [s * 0.35, 1.0, 4.2], 0.035, woodD);
  const horses = team(root, [[0.62, 3.3], [-0.62, 3.3]], p);
  parts.wheels = wheelSet(root, [{ x: 0.82, y: 0.7, z: z0 - 0.15, r: 0.7, w: 0.08 }, { x: -0.82, y: 0.7, z: z0 - 0.15, r: 0.7, w: 0.08 }, { x: 0.78, y: 0.52, z: 1.15, r: 0.52, w: 0.08, steer: 1 }, { x: -0.78, y: 0.52, z: 1.15, r: 0.52, w: 0.08, steer: 1 }], { tireMat: M.steel(), rimMat: M.wood('#7a5230'), style: 'wood' });
  parts.rig = horses[0];
  parts.animate = st => { if (st.dist > 70) return; for (const h of horses) animateRig(h, { speed: st.speed, steer: st.steer, dt: st.dt, t: st.t + h.phase, ridden: true }); if (Math.abs(st.speed) > 0.3 && parts.onStep && st.near) { parts._ph = (parts._ph || 0) + Math.abs(st.speed) * st.dt; if (parts._ph > 0.9) { parts._ph = 0; parts.onStep(st.root); } } };
  const meta = {
    type: 'car', seats: [{ pos: [0.3, 1.84, 1.05], pose: 'sit', scale: 0.7, label: 'Cocheiro', exit: [1.4, 0, 1.2] }, { pos: [-0.3, 1.84, 1.05], pose: 'sit', scale: 0.7, label: 'Boleia (ao lado)', exit: [-1.4, 0, 1.2] },
      { pos: [0.35, y0 + 0.45, z0 + 0.35], pose: 'sit', scale: 0.62, door: 0, label: 'Banco de trás esq.', exit: [1.4, 0, -0.35] }, { pos: [-0.35, y0 + 0.45, z0 + 0.35], pose: 'sit', scale: 0.62, door: 1, label: 'Banco de trás dir.', exit: [-1.4, 0, -0.35] },
      { pos: [0.35, y0 + 0.45, z1 - 0.35], pose: 'sit', scale: 0.62, door: 0, label: 'Banco da frente esq.', exit: [1.4, 0, -0.35] }, { pos: [-0.35, y0 + 0.45, z1 - 0.35], pose: 'sit', scale: 0.62, door: 1, label: 'Banco da frente dir.', exit: [-1.4, 0, -0.35] }],
    doorLabels: ['porta esquerda', 'porta direita'],
    size: [1.9, 2.6, 7.2], wheelbase: 2.3, headlight: [0, 2.0, 1.0], lightPower: 25, lightRange: 18, lightAngle: 0.9, smoke: [0, 1.5, 0],
    cam: { dist: 9, height: 3.5, look: 1.6 }, phys: { maxSpeed: 9, accel: 2.4, brake: 5, grip: 6, steer: 0.5 }, fuel: 0, hp: 130, sound: null, horn: 'bell', noEngine: true, key: false, lights: true, signals: false, trunkSlots: 10, trunkLabel: 'bagageiro', noLid: true, boxes: [[0, -0.35, 0.8, 1.0, 0.4, 2.3], [0, 2.9, 0.8, 1.1, 0.0, 1.8]], boardTime: 1.2, boardAnim: 'enter_car', exitAnim: 'exit_car',
  };
  return { root, parts, meta };
}

export function cart(p = {}) {
  const root = new THREE.Group();
  const wood = M.wood('#8a6038'), woodD = M.wood('#5a3a20');
  const parts = { lamps: {} };
  const body = new THREE.Group(); root.add(body);
  P(body, box(1.5, 0.08, 2.4), wood, 0, 0.9, -0.4);
  for (const s of [1, -1]) { P(body, box(0.06, 0.45, 2.4), wood, s * 0.75, 1.15, -0.4); for (let z = -1.5; z <= 0.7; z += 0.55) P(body, box(0.08, 0.5, 0.08), woodD, s * 0.78, 1.15, z); }
  P(body, box(1.5, 0.45, 0.06), wood, 0, 1.15, -1.6);
  P(body, box(1.5, 0.45, 0.06), wood, 0, 1.15, 0.8);
  P(body, rbox(1.2, 0.1, 0.4, 0.03), woodD, 0, 1.45, 0.65);
  for (const [x, z, s2] of [[0.3, -1.0, 0.5], [-0.35, -0.6, 0.4], [0.2, -0.2, 0.45]]) P(body, cyl(s2 * 0.6, s2 * 0.6, s2, 12), M.canvas('#c9b48a'), x, 0.95 + s2 / 2, z);
  P(body, cyl(0.25, 0.22, 0.6, 12), woodD, -0.4, 1.25, -1.2);
  for (const s of [1, -1]) rod(body, [s * 0.35, 0.95, 0.8], [s * 0.35, 1.05, 3.4], 0.04, woodD);
  const species = p.animal || 'donkey';
  const horses = team(root, [[0, species === 'donkey' ? 2.5 : 2.7, species]], p);
  parts.wheels = wheelSet(root, [{ x: 0.86, y: 0.65, z: -0.4, r: 0.65, w: 0.09 }, { x: -0.86, y: 0.65, z: -0.4, r: 0.65, w: 0.09 }], { tireMat: M.steel(), rimMat: M.wood('#6e4a2a'), style: 'wood' });
  parts.rig = horses[0];
  parts.animate = st => { if (st.dist > 70) return; for (const h of horses) animateRig(h, { speed: st.speed, steer: st.steer, dt: st.dt, t: st.t, ridden: true }); if (Math.abs(st.speed) > 0.3 && parts.onStep && st.near) { parts._ph = (parts._ph || 0) + Math.abs(st.speed) * st.dt; if (parts._ph > 0.7) { parts._ph = 0; parts.onStep(st.root); } } };
  const meta = {
    type: 'car', seats: [{ pos: [0.3, 1.5, 0.65], pose: 'sit', scale: 0.7, label: 'Condutor', exit: [1.3, 0, 0.7] }, { pos: [-0.3, 1.5, 0.65], pose: 'sit', scale: 0.7, label: 'Ao lado', exit: [-1.3, 0, 0.7] },
      { pos: [0.35, 0.95, -0.9], pose: 'sit_floor', scale: 0.7, label: 'Caçamba esq.', exit: [1.3, 0, -0.9] }, { pos: [-0.35, 0.95, -0.9], pose: 'sit_floor', scale: 0.7, label: 'Caçamba dir.', exit: [-1.3, 0, -0.9] }],
    size: [1.8, 1.7, 5.2], wheelbase: 1.6, smoke: [0, 1.1, -0.4],
    cam: { dist: 8, height: 3, look: 1.4 }, phys: { maxSpeed: 7, accel: 2, brake: 4, grip: 6, steer: 0.55 }, fuel: 0, hp: 80, sound: null, horn: null, noEngine: true, key: false, lights: false, signals: false, trunkSlots: 16, trunkLabel: 'carroça', noLid: true, cargo: { x0: -0.65, x1: 0.65, z0: -1.5, z1: 0.6, y: 0.95, h: 1 }, boxes: [[0.76, -0.4, 0.05, 1.2, 0.3, 1.4], [-0.76, -0.4, 0.05, 1.2, 0.3, 1.4], [0, -0.4, 0.75, 1.2, 0.3, 0.94], [0, 2.6, 0.45, 0.9, 0.0, 1.4]], boardTime: 1.0, boardAnim: 'mount_up', exitAnim: 'dismount',
  };
  return { root, parts, meta };
}

// ================================================================== combustível
function pumpUnit(g, x, z, ry = 0, brand = '#d11f2a') {
  const u = new THREE.Group(); u.position.set(x, 0, z); u.rotation.y = ry; g.add(u);
  P(u, rbox(0.62, 1.75, 0.4, 0.04), M.matte('#eef0f2', 0.4), 0, 0.875 + 0.15, 0);
  P(u, rbox(0.64, 0.28, 0.42, 0.04), M.paint(brand), 0, 1.75 + 0.1, 0);
  P(u, plane(0.4, 0.25), M.emissiveTex('pumpdisp', textTex('pumpdisp', '0,00 L', { bg: '#081018', color: '#4cff9a', font: 'bold 70px monospace', w: 256, h: 160 }), 1.1), 0, 1.4, 0.205);
  P(u, plane(0.4, 0.25), M.emissiveTex('pumpdisp', textTex('pumpdisp', '0,00 L', { bg: '#081018', color: '#4cff9a', font: 'bold 70px monospace', w: 256, h: 160 }), 1.1), 0, 1.4, -0.205, 0, PI, 0);
  P(u, plane(0.5, 0.18), M.tex('pumplogo', textTex('pumplogo', 'GASOLINA', { bg: '#ffffff', color: brand, font: 'bold 64px sans-serif', w: 256, h: 96 })), 0, 1.86, 0.215);
  for (const s of [1, -1]) {
    P(u, rbox(0.08, 0.2, 0.1, 0.02), M.plastic('#202022'), s * 0.32, 1.0, 0.1);
    P(u, tubeGeo('hose' + s, [[s * 0.33, 1.0, 0.12], [s * 0.45, 0.6, 0.25], [s * 0.38, 0.35, 0.2], [s * 0.32, 0.9, 0.05]], 0.018, 16, 6), M.rubber());
  }
  P(u, rbox(0.9, 0.15, 0.7, 0.04), M.matte('#c9c6bf', 0.85), 0, 0.075, 0);
  return u;
}

export function fuelPump(p = {}) {
  const root = new THREE.Group();
  pumpUnit(root, 0, 0, 0, p.color || '#d11f2a');
  P(root, rbox(1.1, 0.18, 2.2, 0.05), M.matte('#b9b5ad', 0.9), 0, 0.09, 0);
  for (const s of [1, -1]) { P(root, cyl(0.07, 0.07, 0.9, 12), M.paint('#e8c21b'), 0, 0.45, s * 0.95); }
  return root;
}

export function gasStation(p = {}) {
  const root = new THREE.Group();
  const brand = p.color || '#d11f2a', brandM = M.paint(brand), white = M.matte('#f2f2ef', 0.5), conc = M.matte('#9b978f', 0.95), dark = M.plastic('#202226'), glass = M.glass();
  const col = (x, y, z, w, h, d) => { const m = P(root, box(w, h, d), M.trim(), x, y + h / 2, z); m.visible = false; m.name = 'COL_' + root.children.length; return m; };
  P(root, box(24, 0.06, 18), conc, 0, 0.03, 0).castShadow = false;
  P(root, plane(24, 18), decalMat('stationlines', ctex('stationlines', 512, 384, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 4; for (let x = 60; x < w - 40; x += 70) { g.beginPath(); g.moveTo(x, h - 20); g.lineTo(x, h - 100); g.stroke(); } g.fillStyle = 'rgba(30,30,30,0.35)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(80 + i * 45, 140 + (i % 3) * 30, 14, 8, 0.4, 0, PI * 2); g.fill(); } })), 0, 0.065, 0, -PI / 2, 0, 0).castShadow = false;
  // cobertura
  const cy = 5.2;
  P(root, box(13, 0.35, 9), white, 0, cy, -1);
  P(root, box(13.1, 0.7, 0.05), brandM, 0, cy + 0.05, 3.53);
  P(root, box(13.1, 0.7, 0.05), brandM, 0, cy + 0.05, -5.53);
  for (const s of [1, -1]) P(root, box(0.05, 0.7, 9.1), brandM, s * 6.53, cy + 0.05, -1);
  P(root, plane(5, 0.6), M.emissiveTex('brand', textTex('brand', 'POSTO VTT', { color: '#ffffff', font: 'bold 90px sans-serif', w: 512, h: 96 }), 1.4), 0, cy + 0.05, 3.57);
  for (let i = -2; i <= 2; i++) for (const z of [-3.5, -1, 1.5]) P(root, box(1.6, 0.04, 0.5), M.lamp('lamp1'), i * 2.4, cy - 0.19, z).castShadow = false;
  for (const [x, z] of [[-4, 1.5], [4, 1.5], [-4, -3.5], [4, -3.5]]) { P(root, box(0.45, cy, 0.45), white, x, cy / 2, z); col(x, 0, z, 0.5, cy, 0.5); }
  // ilhas com bombas
  for (const x of [-2.6, 2.6]) {
    P(root, rbox(1.2, 0.18, 5.2, 0.05), M.matte('#b9b5ad', 0.9), x, 0.09, -1);
    pumpUnit(root, x, 0.3, 0, brand); pumpUnit(root, x, -2.3, 0, brand);
    for (const z of [1.7, -3.7]) P(root, cyl(0.08, 0.08, 1, 10), M.paint('#e8c21b'), x, 0.5, z);
    col(x, 0, -1, 1.2, 1.9, 5.4);
  }
  // loja de conveniência
  const sx = 0, sz = -8.0, sw = 9, sd = 4.6, sh = 3.6;
  P(root, box(sw, 0.12, sd), M.matte('#d9d6cf', 0.6), sx, 0.12, sz);
  P(root, box(sw + 0.4, 0.4, sd + 0.4), white, sx, sh + 0.2, sz);
  P(root, box(sw + 0.42, 0.4, 0.05), brandM, sx, sh + 0.2, sz + sd / 2 + 0.2);
  P(root, plane(4, 0.36), M.emissiveTex('loja', textTex('loja', 'LOJA 24H', { color: '#ffffff', font: 'bold 80px sans-serif', w: 512, h: 96 }), 1.4), sx, sh + 0.2, sz + sd / 2 + 0.23);
  P(root, box(sw, sh, 0.2), M.matte('#e8e4dc', 0.85), sx, sh / 2, sz - sd / 2 + 0.1); col(sx, 0, sz - sd / 2 + 0.1, sw, sh, 0.2);
  for (const s of [1, -1]) { P(root, box(0.2, sh, sd), M.matte('#e8e4dc', 0.85), sx + s * (sw / 2 - 0.1), sh / 2, sz); col(sx + s * (sw / 2 - 0.1), 0, sz, 0.2, sh, sd); }
  // fachada de vidro com porta
  for (const [x0, x1] of [[-sw / 2 + 0.2, -0.8], [0.8, sw / 2 - 0.2]]) {
    P(root, plane(x1 - x0, sh - 0.4), glass, sx + (x0 + x1) / 2, sh / 2 + 0.1, sz + sd / 2 - 0.05);
    P(root, box(x1 - x0, 0.1, 0.12), dark, sx + (x0 + x1) / 2, 0.2, sz + sd / 2 - 0.05);
    col(sx + (x0 + x1) / 2, 0, sz + sd / 2 - 0.05, x1 - x0, sh, 0.12);
  }
  for (const x of [-0.8, 0.8, -sw / 2 + 0.2, sw / 2 - 0.2]) P(root, box(0.1, sh, 0.14), dark, sx + x, sh / 2, sz + sd / 2 - 0.05);
  P(root, box(1.6, 0.12, 0.14), dark, sx, sh - 0.3, sz + sd / 2 - 0.05);
  // interior: prateleiras, geladeira, balcão
  for (const x of [-2.6, 0, 2.6]) {
    for (const y of [0.4, 0.9, 1.4]) P(root, box(1.8, 0.04, 0.5), M.steel(), sx + x, y, sz - 0.6);
    P(root, plane(1.75, 1.3), M.tex('shelf', ctex('shelfgoods', 256, 192, (g, w, h) => { const cs = ['#d12f2f', '#2f6fd1', '#f0c419', '#2fae5a', '#e87d1f', '#7a3fb0', '#eeeeee']; for (let r = 0; r < 3; r++) for (let i = 0; i < 16; i++) { g.fillStyle = cs[(i * 7 + r * 3) % cs.length]; g.fillRect(i * 16 + 1, r * 64 + 12, 13, 46 - (i % 3) * 8); } })), sx + x, 1.05, sz - 0.34);
  }
  P(root, box(2.4, 2.0, 0.6), M.matte('#2a2d33', 0.4, 0.6), sx - 3.1, 1.0, sz - sd / 2 + 0.45);
  P(root, plane(2.2, 1.7), M.emissiveTex('fridge', ctex('fridge', 256, 192, (g, w, h) => { g.fillStyle = '#cfe8ff'; g.fillRect(0, 0, w, h); const cs = ['#c8102e', '#ffffff', '#1a5fd0', '#f2b705', '#0c8a3e']; for (let r = 0; r < 4; r++) for (let i = 0; i < 18; i++) { g.fillStyle = cs[(i + r * 2) % cs.length]; g.fillRect(i * 14 + 3, r * 48 + 10, 9, 32); } g.strokeStyle = '#8aa'; g.lineWidth = 3; for (let x = 0; x < w; x += 64) g.strokeRect(x, 0, 64, h); }), 0.8), sx - 3.1, 1.05, sz - sd / 2 + 0.76);
  P(root, rbox(2.2, 1.0, 0.7, 0.04), M.wood('#7a5a3a'), sx + 2.8, 0.5, sz + 1.2);
  P(root, rbox(0.4, 0.3, 0.3, 0.03), dark, sx + 2.5, 1.15, sz + 1.2);
  // totem de preços
  const tx = 9.5, tz = 6.5;
  P(root, box(0.3, 6.5, 0.3), white, tx, 3.25, tz);
  P(root, box(1.8, 2.6, 0.35), brandM, tx, 5.6, tz);
  P(root, plane(1.6, 2.3), M.emissiveTex('prices', ctex('prices', 256, 368, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText('POSTO VTT', w / 2, 46); g.textAlign = 'left'; const rows = [['GASOLINA', '5,89'], ['ETANOL', '3,99'], ['DIESEL', '6,15'], ['GNV', '4,49']]; rows.forEach(([n, v], i) => { g.fillStyle = '#e8e8e8'; g.font = 'bold 26px sans-serif'; g.fillText(n, 14, 110 + i * 68); g.fillStyle = '#ff3b2f'; g.font = 'bold 44px monospace'; g.fillText(v, 140, 112 + i * 68); }); }), 1.2), tx, 5.6, tz + 0.18);
  col(tx, 0, tz, 0.4, 6.5, 0.4);
  // calibrador e lixeira
  P(root, rbox(0.4, 1.2, 0.3, 0.04), M.paint('#1f5fbf'), 8.5, 0.6, -5.5);
  P(root, cyl(0.3, 0.28, 0.9, 14), M.plastic('#2e6b35'), -9, 0.45, 2.5);
  return root;
}

export function jerrycan(p = {}) {
  const root = new THREE.Group();
  const red = M.paint(p.color || '#c4161c');
  P(root, rbox(0.34, 0.45, 0.17, 0.035), red, 0, 0.225, 0);
  P(root, rbox(0.25, 0.04, 0.06, 0.015), red, -0.02, 0.48, 0);
  P(root, cyl(0.03, 0.035, 0.08, 10), M.plastic('#1a1a1a'), 0.12, 0.49, 0, 0, 0, -0.5);
  for (const s of [1, -1]) P(root, box(0.26, 0.01, 0.005), M.paint('#9a1015'), 0, 0.2 + s * 0.08, 0.087);
  return root;
}

export function ramp(p = {}) {
  const root = new THREE.Group();
  const L = p.length || 4, H = p.height || 1, W = p.width || 2.6;
  P(root, extrude(`ramp${L},${H}`, [[-L / 2, 0], [L / 2, 0], [L / 2, H], [L / 2 - 0.3, H]], -W / 2, W / 2, { bevel: 0.02 }), M.matte('#6b6f75', 0.6, 0.6));
  P(root, panel(`rampstripe${L},${H}`, [[-L / 2 + 0.2, -W / 2 + 0.1], [L / 2 - 0.35, -W / 2 + 0.1], [L / 2 - 0.35, -W / 2 + 0.35], [-L / 2 + 0.2, -W / 2 + 0.35]], (z, x) => [x, (z + L / 2) / (L - 0.3) * H + 0.025, z], [0, 1, 0]), M.paint('#f2c21b'));
  P(root, panel(`rampstripe2${L},${H}`, [[-L / 2 + 0.2, W / 2 - 0.35], [L / 2 - 0.35, W / 2 - 0.35], [L / 2 - 0.35, W / 2 - 0.1], [-L / 2 + 0.2, W / 2 - 0.1]], (z, x) => [x, (z + L / 2) / (L - 0.3) * H + 0.025, z], [0, 1, 0]), M.paint('#f2c21b'));
  return root;
}
