// Moto (naked V2) com geometria de direção de verdade: o garfo, a roda dianteira, o para-lama, o farol,
// o painel e o guidão ficam num grupo que gira em torno do EIXO DE DIREÇÃO inclinado (cáster de 25°),
// então o guidão vira para os lados (como numa moto real) e não "sobe". A moto inclina nas curvas,
// empina (Shift + W) e faz cavalo de pau (Shift + A/D parada ou devagar) — física em physics.js.
import * as THREE from 'three';
import { PI, M, rbox, box, cyl, sph, tor, plane, P, part, mergePart, noShadow, rod, tubeGeo, extrude, tireGeo, rimGeo, plateTex, gaugeTex, geo } from './kit.js';

const RAKE = 25 * PI / 180;

/** Roda individual (pneu + aro) que gira em X. */
function wheel(parent, r, w, rimMat, name) {
  const g = new THREE.Group(); g.name = name; parent.add(g);
  const spin = new THREE.Group(); g.add(spin);
  P(spin, tireGeo(r, w), M.tire());
  const rim = P(spin, rimGeo(r, w, 'alloy'), rimMat);
  rim.castShadow = true;
  // disco de freio
  P(spin, cyl(r * 0.52, r * 0.52, 0.006, 24), M.steel(), w * 0.42, 0, 0, 0, 0, PI / 2).castShadow = false;
  return { g, spin };
}

export function motorcycle(p = {}) {
  const root = new THREE.Group();
  const paint = M.paint(p.color || '#b3151d'), dark = M.plastic('#17181b'), frameM = M.paint('#232428'), chrome = M.chrome(), alloy = M.alloy();
  const r = 0.31, wb = 1.42, fz = wb / 2, rz = -wb / 2;
  const parts = { lamps: {}, noWheelSet: true };
  const body = new THREE.Group(); body.name = 'body'; root.add(body);

  // ---------------- eixo de direção
  const H = new THREE.Vector3(0, 0.94, 0.39);                 // topo da caixa de direção
  const pivot = part(root, 'steer-pivot', H.x, H.y, H.z);
  pivot.rotation.x = -RAKE;                                   // eixo local Y = eixo de direção (para cima e para trás)
  const steer = new THREE.Group(); steer.name = 'steer'; steer.userData.part = true; pivot.add(steer);
  const toLocal = v => v.clone().sub(H).applyAxisAngle(new THREE.Vector3(1, 0, 0), RAKE);
  const axle = toLocal(new THREE.Vector3(0, r, fz));        // eixo da roda no sistema do guidão
  // garfo telescópico: canos cromados em cima, botas pretas embaixo
  for (const s of [1, -1]) {
    rod(steer, [s * 0.085, 0.06, 0.02], [s * 0.085, axle.y * 0.45, axle.z * 0.5 + 0.01], 0.022, chrome, 12);
    rod(steer, [s * 0.085, axle.y * 0.45, axle.z * 0.5 + 0.01], [s * 0.085, axle.y + 0.02, axle.z], 0.029, dark, 12);
  }
  P(steer, rbox(0.26, 0.035, 0.09, 0.012), alloy, 0, 0.06, 0.02);          // mesa superior
  P(steer, rbox(0.26, 0.04, 0.085, 0.012), alloy, 0, -0.1, 0.03);          // mesa inferior
  // roda dianteira (gira junto com o guidão)
  const front = wheel(steer, r, 0.13, M.plastic('#202124'), 'front-wheel');
  front.g.position.copy(axle);
  // para-lama dianteiro (segue o garfo)
  // arco por cima da roda, no plano da roda (YZ do guidão): de ~20° à frente até ~130° (atrás do garfo)
  const fender = new THREE.Mesh(geo('moto-fender2', () => { const g = new THREE.TorusGeometry(r + 0.045, 0.055, 6, 22, PI * 0.6); g.rotateZ(PI * 0.25); g.rotateY(-PI / 2); g.scale(1.6, 1, 1); return g; }), paint);
  fender.position.copy(axle);
  fender.castShadow = true; steer.add(fender);
  // farol redondo, aro cromado e setas
  const lampY = -0.13, lampZ = 0.17;
  P(steer, cyl(0.105, 0.09, 0.12, 22), dark, 0, lampY, lampZ - 0.04, PI / 2 + RAKE, 0, 0);
  P(steer, tor(0.1, 0.012, 6, 24), chrome, 0, lampY, lampZ + 0.02, RAKE, 0, 0);
  const fl = part(steer, 'lamp-head');
  P(fl, cyl(0.092, 0.092, 0.012, 22), M.lamp('head0'), 0, lampY, lampZ + 0.025, PI / 2 + RAKE, 0, 0);
  parts.lamps.head = noShadow(mergePart(fl)).children[0];
  for (const s of [1, -1]) rod(steer, [s * 0.09, lampY + 0.02, lampZ - 0.06], [s * 0.15, lampY + 0.03, lampZ - 0.04], 0.008, dark, 6);
  const sigF = { L: part(steer, 'lamp-sigFL'), R: part(steer, 'lamp-sigFR') };
  for (const [s, g] of [[1, sigF.L], [-1, sigF.R]]) { P(g, sph(1, 10, 8), M.lamp('sig0'), s * 0.17, lampY + 0.03, lampZ - 0.03, 0, 0, 0, 0.028, 0.022, 0.035); noShadow(mergePart(g)); }
  // painel (velocímetro redondo) e guidão
  P(steer, cyl(0.055, 0.05, 0.035, 18), dark, 0, 0.12, 0.01, -0.5, 0, 0);
  P(steer, plane(0.085, 0.085), M.emissiveTex('gauges', gaugeTex(), 0.8), 0, 0.137, 0.02, -0.5 - PI / 2 + PI / 2 - PI / 2 + PI / 2, 0, 0).rotation.set(-PI / 2 + 0.5 + RAKE * 0, 0, 0);
  // risers e guidão tubular com leve subida e recuo
  for (const s of [1, -1]) P(steer, cyl(0.016, 0.018, 0.05, 8), alloy, s * 0.05, 0.095, 0.0);
  const barPts = [];
  for (let i = 0; i <= 10; i++) { const u = i / 10 * 2 - 1; const a = Math.abs(u); barPts.push([u * 0.36, 0.125 + 0.035 * Math.min(1, a * 1.4) - 0.012 * a, -0.02 - 0.11 * a * a]); }
  P(steer, tubeGeo('moto-bar', barPts, 0.012, 30, 8), M.steel());
  for (const s of [1, -1]) {
    const gx = s * 0.33, gz = -0.02 - 0.11 * 0.84;
    P(steer, cyl(0.018, 0.018, 0.11, 10), M.rubber(), gx, 0.155, gz, 0, -s * 0.28, PI / 2);                      // manopla
    P(steer, rbox(0.05, 0.035, 0.04, 0.01), dark, s * 0.25, 0.158, gz + 0.03);                                     // punho de comandos
    rod(steer, [s * 0.24, 0.16, gz + 0.04], [s * 0.37, 0.15, gz + 0.06], 0.006, alloy, 6);                         // manete
    rod(steer, [s * 0.22, 0.16, gz + 0.02], [s * 0.27, 0.32, gz - 0.02], 0.006, M.steel(), 6);                     // haste do retrovisor
    P(steer, cyl(0.045, 0.045, 0.015, 16), dark, s * 0.275, 0.33, gz - 0.025, PI / 2 - 0.15, 0, 0);
    P(steer, cyl(0.04, 0.04, 0.004, 16), M.mirror(), s * 0.275, 0.33, gz - 0.034, PI / 2 - 0.15, 0, 0);
  }
  mergePart(steer);

  // ---------------- quadro, tanque, banco, rabeta
  const rail = (a, b, rr = 0.02) => rod(body, a, b, rr, frameM, 8);
  for (const s of [1, -1]) {
    rail([s * 0.05, 0.92, 0.36], [s * 0.12, 0.62, -0.05]);
    rail([s * 0.06, 0.86, 0.36], [s * 0.1, 0.42, 0.25]);
    rail([s * 0.12, 0.62, -0.05], [s * 0.11, 0.82, -0.62], 0.016);
    rail([s * 0.12, 0.62, -0.05], [s * 0.11, 0.46, -0.12], 0.02);
  }
  P(body, cyl(0.04, 0.04, 0.2, 12), frameM, 0, 0.88, 0.37, -RAKE, 0, 0);                    // caixa de direção
  // tanque em gota
  const tank = P(body, geo('moto-tank', () => { const g = new THREE.SphereGeometry(1, 24, 16); const pos = g.attributes.position; for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i), y = pos.getY(i); pos.setX(i, pos.getX(i) * (1 - 0.25 * Math.max(0, -z))); pos.setY(i, y * (y < 0 ? 0.65 : 1) + 0.18 * z * 0.3); } g.computeVertexNormals(); return g; }), paint, 0, 0.89, 0.12, 0.12, 0, 0, 0.17, 0.13, 0.27);
  tank.castShadow = true;
  P(body, cyl(0.035, 0.035, 0.012, 14), chrome, 0, 1.02, 0.14);                             // tampa do tanque
  P(body, plane(0.12, 0.05), M.tex('moto-logo', (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 48; const g = c.getContext('2d'); g.fillStyle = '#e8e8e8'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText('VTT', 64, 36); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })(), { transparent: true }), 0.172, 0.88, 0.12, 0, PI / 2, 0);
  // banco em dois níveis
  P(body, extrude('moto-seat', [[-0.1, 0.84], [-0.48, 0.83], [-0.52, 0.9], [-0.78, 0.94], [-0.82, 0.9], [-0.5, 0.86], [-0.46, 0.89], [-0.12, 0.9]], -0.13, 0.13, { bevel: 0.03 }), M.leather('#141414'));
  // rabeta e lanterna
  P(body, extrude('moto-tail2', [[-0.55, 0.8], [-0.86, 0.9], [-0.92, 0.88], [-0.6, 0.76]], -0.09, 0.09, { bevel: 0.02 }), paint);
  P(body, rbox(0.14, 0.05, 0.14, 0.02), dark, 0, 0.74, -0.92);                               // suporte da placa
  P(body, plane(0.17, 0.09), M.tex('plate', plateTex()), 0, 0.66, -0.97, -0.25, PI, 0);
  parts.lamps.tail = (() => { const g = part(root, 'lamp-tail'); P(g, rbox(0.1, 0.035, 0.03, 0.012), M.lamp('tail0'), 0, 0.88, -0.925); return noShadow(mergePart(g)).children[0]; })();
  const sigR = { L: part(root, 'lamp-sigRL'), R: part(root, 'lamp-sigRR') };
  for (const [s, g] of [[1, sigR.L], [-1, sigR.R]]) { rod(body, [s * 0.05, 0.76, -0.9], [s * 0.13, 0.77, -0.92], 0.006, dark, 6); P(g, sph(1, 10, 8), M.lamp('sig0'), s * 0.14, 0.77, -0.92, 0, 0, 0, 0.026, 0.02, 0.032); noShadow(mergePart(g)); }
  // ligação das setas dianteiras e traseiras num material só por lado (o gerenciador troca o material)
  parts.lamps.sigL = [sigF.L.children[0], sigR.L.children[0]];
  parts.lamps.sigR = [sigF.R.children[0], sigR.R.children[0]];

  // ---------------- motor V2 (cilindros com aletas), cárter, escapamento
  const eng = new THREE.Group(); body.add(eng);
  parts.engBody = eng; // V8 (E): some quando a visão do motor está aberta (o motor de inspeção toma o lugar)
  P(eng, rbox(0.24, 0.22, 0.38, 0.05), M.steel(), 0, 0.42, 0.04);                          // cárter
  P(eng, cyl(0.1, 0.1, 0.04, 20), chrome, 0.125, 0.42, 0.02, 0, 0, PI / 2);                 // tampa do alternador
  for (const [a, z0] of [[0.42, 0.14], [-0.42, -0.08]]) {
    const cylG = new THREE.Group(); cylG.position.set(0, 0.52, z0); cylG.rotation.x = a; eng.add(cylG);
    P(cylG, cyl(0.075, 0.075, 0.26, 16), M.alloy(), 0, 0.13, 0);
    for (let i = 0; i < 7; i++) P(cylG, cyl(0.1, 0.1, 0.012, 16), M.alloy(), 0, 0.04 + i * 0.03, 0).castShadow = false;
    P(cylG, rbox(0.17, 0.06, 0.15, 0.02), M.steel(), 0, 0.29, 0);                            // cabeçote
  }
  P(eng, tubeGeo('moto-hdr1', [[-0.06, 0.62, 0.3], [-0.1, 0.42, 0.36], [-0.12, 0.26, 0.2], [-0.13, 0.3, -0.25]], 0.025, 24, 8), chrome);
  P(eng, tubeGeo('moto-hdr2', [[-0.06, 0.62, -0.2], [-0.12, 0.5, -0.26], [-0.13, 0.36, -0.3]], 0.025, 16, 8), chrome);
  P(eng, cyl(0.06, 0.05, 0.42, 16), M.alloy(), -0.16, 0.42, -0.55, PI / 2 - 0.28, 0, 0);       // silencioso
  P(eng, cyl(0.045, 0.045, 0.02, 14), M.trim(), -0.16, 0.478, -0.765, PI / 2 - 0.28, 0, 0);
  // filtro de ar (lado esquerdo)
  P(eng, cyl(0.08, 0.08, 0.05, 18), chrome, 0.12, 0.62, 0.03, 0, 0, PI / 2);
  // pedaleiras e pedais
  for (const s of [1, -1]) { P(body, cyl(0.014, 0.014, 0.1, 8), M.rubber(), s * 0.16, 0.36, -0.1, 0, 0, PI / 2); P(body, cyl(0.014, 0.014, 0.08, 8), M.rubber(), s * 0.15, 0.48, -0.5, 0, 0, PI / 2); }

  // ---------------- balança traseira, amortecedores, roda traseira, corrente
  const swing = part(root, 'swingarm', 0, 0.44, -0.12);
  const ra = new THREE.Vector3(0, r - 0.44, rz + 0.12);
  for (const s of [1, -1]) rod(swing, [s * 0.1, 0, 0], [s * 0.1, ra.y, ra.z], 0.025, alloy, 10);
  const rear = wheel(swing, r, 0.16, M.plastic('#202124'), 'rear-wheel');
  rear.g.position.copy(ra);
  P(swing, tor(0.075, 0.008, 4, 24), M.steel(), 0.11, ra.y, ra.z, 0, PI / 2, 0);              // coroa
  P(swing, rbox(0.012, 0.03, Math.abs(ra.z) + 0.05, 0.005), M.trim(), 0.115, ra.y / 2 + 0.03, ra.z / 2).castShadow = false;
  for (const s of [1, -1]) rod(body, [s * 0.11, 0.38, -0.6], [s * 0.11, 0.76, -0.4], 0.018, M.paint('#d8a51c'), 8); // amortecedores
  P(body, sph(1, 14, 8), paint, 0, 0.66, rz + 0.05, 0, 0, 0, 0.08, 0.03, 0.22).castShadow = true;      // para-lama traseiro curto
  // descanso lateral (esquerdo)
  const stand = part(root, 'stand', 0.13, 0.36, -0.1);
  rod(stand, [0, 0, 0], [0.12, -0.36, -0.1], 0.012, frameM);

  // ---------------- animação
  const _q = new THREE.Quaternion();
  parts.animate = st => {
    const parked = !st.riders && Math.abs(st.speed) < 0.05 && !st.chase;
    stand.visible = parked;
    if (parked) st.root.rotation.z = -0.13;
    // direção: muito à vista em manobra, quase nada em velocidade (a moto inclina em vez de virar)
    const sk = Math.min(1, Math.abs(st.speed) / 14);
    const want = (st.extra?.donut ? st.steer * 0.55 : st.steer * 0.55 * (1 - 0.75 * sk));
    steer.rotation.y += (want - steer.rotation.y) * Math.min(1, st.dt * 10);
    // rodas
    const spinF = st.speed / r * st.dt;
    front.spin.rotation.x += spinF;
    rear.spin.rotation.x += spinF * (st.extra?.donut ? 3 : 1) + (st.extra?.burn || 0) * st.dt * 40;
    // empinando: a balança acompanha (a roda traseira fica no chão)
    swing.rotation.x = 0;
    void _q;
  };
  const meta = {
    type: 'bike', bikeKind: 'moto',
    seats: [
      { pos: [0, 0.83, -0.28], pose: 'ride', scale: 0.85, dy: -0.3, lean: true, label: 'Piloto', exit: [0.9, 0, -0.1], grip: [0, 1.03, 0.22] }, // grip: centro do guidão (V5, 3)
      { pos: [0, 0.9, -0.62], pose: 'ride', scale: 0.82, dy: -0.3, lean: true, label: 'Garupa', exit: [-0.9, 0, -0.5] },
    ],
    size: [0.82, 1.25, 2.15], wheelbase: wb, wheelR: r, rearAxle: rz,
    headlight: [0, 0.82, 0.64], lightAngle: 0.45, lightPower: 70, smoke: [0, 0.6, 0.1], exhaust: [-0.17, 0.5, -0.78],
    cam: { dist: 4.6, height: 1.6, look: 1.0 },
    phys: { maxSpeed: 50, accel: 9, brake: 12, grip: 9, steer: 0.42 },
    fuel: 15, hp: 60, sound: 'twin', horn: 'moto', dmgScale: 1.2, key: true, lights: true, signals: true, wheelie: true,
    boxes: [[0, 0, 0.18, 0.95, 0.15, 1.15]], trunkSlots: 2, trunkLabel: 'baú', boardTime: 0.8, boardAnim: 'mount_up', exitAnim: 'dismount',
    // V8 (E): motor exposto: a inspeção mostra o motor em 3D no lugar do V2 de série (sem capô: 'hideOnly')
    engineBay: { key: 'moto', engine: 'moto', zc: 0.02, yb: 0.31, hw: 0.14, batX: 0.13, batZ: 0.2, batBase: 0.3, hideOnly: true, hide: ['engBody'], camX: 1.0, camZ: 0.15 },
  };
  return { root, parts, meta };
}
