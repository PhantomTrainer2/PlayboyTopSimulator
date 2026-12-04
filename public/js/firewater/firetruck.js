// V5 (pacote Q2, item 78) — caminhão de bombeiros 'veh:firetruck': o chassi e a cabine são os do caminhão de cabine
// avançada (vehicles/trucks.js, tipo 'fire' = sem carroceria); aqui a carroceria de bombeiro: baú vermelho com portas
// de enrolar (alumínio), painel da bomba com manômetros, faixas refletivas, letreiro "BOMBEIROS", escada no teto,
// carretel de mangueira na traseira, estribo traseiro (dá para ir em pé), barra de luzes e giroflexes que piscam
// (vermelho/branco) com a sirene. Medidas compartilhadas com o servidor em model.js (FT: carretel, bomba).
// Frente em +Z, esquerda em +X. Sirene própria (som do catálogo 'bombeiros.sirene'; meta.sirenSound = false).
import * as THREE from 'three';
import { buildTruck } from '../vehicles/trucks.js';
import { M, P, part, mergePart, noShadow, rbox, box, cyl, plane, textTex, decalMat, ctex, rod } from '../vehicles/kit.js';
import { FT } from './model.js';

function rollTex() {
  return ctex('ft-roll', 128, 256, (g, w, h) => {
    g.fillStyle = '#c9ced4'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 10) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(0, y + 2, w, 2); }
    g.fillStyle = '#8d939a'; g.fillRect(0, h - 14, w, 14);
    g.fillStyle = '#e8eaed'; g.fillRect(w * 0.38, h - 10, w * 0.24, 5);
  }, { repeat: [1, 1] });
}
function hoseTex() {
  return ctex('ft-hose', 64, 128, (g, w, h) => {
    g.fillStyle = '#8f1a14'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,220,200,0.15)'; g.fillRect(0, y + 3, w, 1); }
  }, { repeat: [6, 1] });
}
function gaugePanelTex() {
  return ctex('ft-pump', 256, 160, (g, w, h) => {
    g.fillStyle = '#d9dde2'; g.fillRect(0, 0, w, h);
    for (const [x, y, r] of [[48, 44, 30], [128, 44, 30], [208, 44, 30], [64, 118, 20], [192, 118, 20]]) {
      g.fillStyle = '#20232a'; g.beginPath(); g.arc(x, y, r + 4, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f7f7f2'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#c3171b'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r - 5, Math.PI * 0.8, Math.PI * 1.25); g.stroke();
      g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(-0.6) * r * 0.8, y + Math.sin(-0.6) * r * 0.8); g.stroke();
    }
    g.fillStyle = '#c3171b'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.fillText('BOMBA', 128, 122);
  });
}

export function buildFireTruck(p = {}) {
  const res = buildTruck('fire', { ...p, color: p.color || '#c3171b' });
  const { root, parts, meta } = res;
  const body = root.getObjectByName('body') || root;
  const paint = M.paint(p.color || '#c3171b');
  const W = FT.W, hw = W / 2, L = FT.L, zF = L / 2, zR = -L / 2;
  const zC = zF - 1.95;                         // fundo da cabine
  const z1 = zC - 0.14, z0 = zR + 0.06;         // carroceria
  const fy = 1.12, H = 2.84;
  const rz = zF - 1.35 - 4.5;                   // eixo traseiro
  const pm = (g, m, ...at) => { const o = P(body, g, m, ...at); if (m === paint) parts.paintMeshes?.push(o); return o; };

  // ---------------- baú (corpo) e saias laterais fora do arco da roda
  const len = z1 - z0, zc = (z0 + z1) / 2;
  pm(rbox(W, H - fy, len, 0.05), paint, 0, (H + fy) / 2, zc);
  const arch0 = rz - 0.78, arch1 = rz + 0.78;
  for (const [a, b] of [[z1, arch1], [arch0, z0]]) pm(box(W - 0.02, fy - 0.56, a - b), paint, 0, (fy + 0.56) / 2, (a + b) / 2);
  P(body, box(W + 0.02, 0.07, len + 0.02), M.chrome(), 0, H + 0.02, zc);                       // friso do teto
  // portas de enrolar (alumínio) dos dois lados
  const roll = M.tex('ft-roll', rollTex(), { roughness: 0.38, metalness: 0.65 });
  const doors = [[z1 - 0.06, 1.22, 0.6], [arch1 - 0.05, arch0 + 0.05, fy + 0.08], [arch0 - 0.06, z0 + 0.1, 0.6]];
  for (const s of [1, -1]) {
    for (const [a, b, y0] of doors) {
      const zz = (a + b) / 2, wz = Math.abs(a - b), y1 = 2.52;
      P(body, plane(wz, y1 - y0), roll, s * (hw + 0.006), (y0 + y1) / 2, zz, 0, s * Math.PI / 2, 0).castShadow = false;
      P(body, box(0.03, y1 - y0 + 0.06, 0.05), M.alloy(), s * (hw + 0.012), (y0 + y1) / 2, a).castShadow = false;
      P(body, box(0.03, y1 - y0 + 0.06, 0.05), M.alloy(), s * (hw + 0.012), (y0 + y1) / 2, b).castShadow = false;
    }
    // faixas refletivas (branca em cima, amarela embaixo) e letreiro
    P(body, box(0.012, 0.09, len), M.matte('#f4f4ee', 0.35), s * (hw + 0.008), 2.62, zc).castShadow = false;
    P(body, box(0.012, 0.07, len), M.matte('#f2c21a', 0.35), s * (hw + 0.008), 0.66, zc).castShadow = false;
    P(body, plane(len * 0.55, 0.2), decalMat('ft-name', textTex('ft-name', 'BOMBEIROS', { color: '#ffffff', font: 'bold 88px sans-serif', w: 1024, h: 128, stroke: '#7a0c0c' })), s * (hw + 0.014), 2.74, zc, 0, s * Math.PI / 2, 0).castShadow = false;
  }
  // painel da bomba (lado esquerdo, entre a cabine e as portas): manômetros, registros e saídas
  const pz = FT.pump[2];
  P(body, plane(1.0, 0.8), M.tex('ft-pump', gaugePanelTex(), { roughness: 0.35, metalness: 0.5 }), hw + 0.008, 1.95, pz, 0, Math.PI / 2, 0).castShadow = false;
  for (const dz of [-0.28, 0.28]) {
    P(body, cyl(0.07, 0.07, 0.16, 12), M.chrome(), hw + 0.08, FT.pump[1], pz + dz, 0, 0, Math.PI / 2);
    P(body, cyl(0.09, 0.09, 0.04, 12), M.matte('#d22a1e', 0.4, 0.3), hw + 0.16, FT.pump[1], pz + dz, 0, 0, Math.PI / 2);
  }
  for (const dz of [-0.36, -0.12, 0.12, 0.36]) rod(body, [hw + 0.02, 1.38, pz + dz], [hw + 0.12, 1.38, pz + dz], 0.018, M.chrome(), 6, false);
  // escada no teto (duas longarinas + degraus) e escotilha do tanque
  const lad = new THREE.Group(); body.add(lad);
  for (const x of [-0.36, 0.36]) P(lad, box(0.06, 0.08, len - 0.5), M.alloy(), x, H + 0.3, zc - 0.1);
  for (let z = z1 - 0.4; z > z0 + 0.2; z -= 0.32) P(lad, box(0.66, 0.03, 0.03), M.alloy(), 0, H + 0.3, z).castShadow = false;
  for (const z of [z1 - 0.5, zc, z0 + 0.5]) for (const x of [-0.36, 0.36]) P(lad, box(0.05, 0.26, 0.05), M.steel(), x, H + 0.15, z).castShadow = false;
  P(body, cyl(0.24, 0.24, 0.05, 18), M.plastic('#1d1e21'), -0.85, H + 0.06, z1 - 0.6);
  // traseira: carretel de mangueira num nicho, estribo, grade de apoio, lanternas altas
  P(body, plane(W - 0.3, 1.1), M.plastic('#15161a'), 0, 1.75, zR + 0.045, 0, Math.PI, 0).castShadow = false;
  const reel = new THREE.Group(); reel.position.set(0, 1.78, zR + 0.32); body.add(reel);
  P(reel, cyl(0.31, 0.31, 0.92, 22), M.tex('ft-hose', hoseTex(), { roughness: 0.8 }), 0, 0, 0, 0, 0, Math.PI / 2);
  for (const x of [-0.48, 0.48]) P(reel, cyl(0.42, 0.42, 0.03, 22), M.chrome(), x, 0, 0, 0, 0, Math.PI / 2);
  P(reel, cyl(0.05, 0.05, 1.05, 10), M.steel(), 0, 0, 0, 0, 0, Math.PI / 2).castShadow = false;
  P(body, cyl(0.05, 0.05, 0.22, 10), M.chrome(), FT.reel[0], FT.reel[1], FT.reel[2] + 0.12, Math.PI / 2, 0, 0);          // bocal (onde a mangueira sai)
  P(body, box(W - 0.2, 0.06, 0.5), M.alloy(), 0, 0.62, zR - 0.2);                                                      // estribo
  for (const x of [-0.95, 0.95]) rod(body, [x, 1.25, zR - 0.02], [x, 2.35, zR - 0.02], 0.02, M.chrome(), 6, false);    // pegadores
  // barra de luzes na cabine e giroflexes nos cantos de trás: A pisca com a sirene (núcleo), B e o branco aqui
  const yBar = 3.05, zBar = zF - 0.62;
  P(body, rbox(1.85, 0.07, 0.34, 0.02), M.trim(), 0, yBar, zBar);
  const gA = part(root, 'ftBeaconA'), gB = part(root, 'ftBeaconB'), gW = part(root, 'ftStrobe');
  P(gA, rbox(0.62, 0.11, 0.28, 0.04), M.lamp('red0'), 0.58, yBar + 0.09, zBar);
  P(gB, rbox(0.62, 0.11, 0.28, 0.04), M.lamp('red0'), -0.58, yBar + 0.09, zBar);
  P(gW, rbox(0.42, 0.1, 0.26, 0.04), M.lamp('lamp0'), 0, yBar + 0.09, zBar);
  P(gA, cyl(0.1, 0.11, 0.16, 14), M.lamp('red0'), hw - 0.18, H + 0.1, z0 + 0.18);
  P(gB, cyl(0.1, 0.11, 0.16, 14), M.lamp('red0'), -hw + 0.18, H + 0.1, z0 + 0.18);
  for (const s of [1, -1]) P(s > 0 ? gA : gB, rbox(0.05, 0.12, 0.3, 0.02), M.lamp('red0'), s * (hw + 0.01), 2.3, z1 - 0.1); // pisca lateral
  for (const g of [gA, gB, gW]) noShadow(mergePart(g));
  const meshes = g => g.children.filter(c => c.isMesh);
  parts.lamps ||= {};
  parts.lamps.beaconR = meshes(gA);
  const lampB = meshes(gB), lampW = meshes(gW);
  // variantes acesas pré-compiladas junto com o caminhão (nada compila quando a sirene liga): peças minúsculas
  // dentro do baú, invisíveis de fora
  const warm = new THREE.Group(); body.add(warm);
  for (const k of ['red1', 'lamp1']) P(warm, box(0.01, 0.01, 0.01), M.lamp(k), 0, 1.6, zc).castShadow = false;

  const setL = (list, k) => { const m = M.lamp(k); for (const o of list) if (o.material !== m) o.material = m; };
  parts.animate = S => {
    const on = !!S.vehicle?.siren && !S.dead;
    const ph = (S.t * 3) % 1;
    setL(lampB, on && ph >= 0.5 ? 'red1' : 'red0');
    setL(lampW, on && (S.t * 7) % 1 < 0.22 ? 'lamp1' : 'lamp0');
  };

  // ---------------- meta: colisão do baú, estribo traseiro, sirene própria, tanque, carretel e bomba
  meta.size = [W, H + 0.42, L];
  meta.boxes.push([0, zc, hw, len / 2, 0.35, H + 0.28]); // V8 (2.3d): topo 8 cm abaixo (quem sobe no baú não é expulso)
  for (const s of [1, -1]) meta.seats.push({ pos: [s * 0.55, 0.66, zR - 0.24], pose: 'stand', scale: 0.95, label: 'Estribo traseiro', exit: [s * 0.7, 0, zR - 1.1], cargoSeat: true, standOn: true });
  // V8 (B2, 2.3e): canhão (monitor) no teto, do lado direito da escada: pedestal fixo + cabeça que gira (yaw) com o cano que sobe/desce (pitch).
  // As duas peças animadas são giradas por firewater/render.js a partir da mira de quem opera (token com nozzle.cannon); só materiais já usados no caminhão.
  const [cx, cy0, cz] = FT.cannon;
  P(body, cyl(0.1, 0.13, cy0 - H - 0.2, 12), M.steel(), cx, (cy0 + H + 0.2) / 2 - 0.1, cz);
  P(body, cyl(0.2, 0.2, 0.06, 14), M.alloy(), cx, H + 0.09, cz);
  const gunYaw = part(body, 'ftCannon', cx, cy0, cz);
  P(gunYaw, cyl(0.09, 0.09, 0.2, 12), M.chrome(), 0, -0.12, 0);
  const gunPitch = part(gunYaw, 'ftCannonGun', 0, 0, 0);
  P(gunPitch, cyl(0.1, 0.1, 0.2, 12), M.chrome(), 0, 0, 0, 0, 0, Math.PI / 2);
  P(gunPitch, cyl(0.055, 0.075, 0.5, 12), M.chrome(), 0, 0, 0.3, Math.PI / 2, 0, 0);
  P(gunPitch, cyl(0.07, 0.055, 0.12, 12), M.matte('#d22a1e', 0.4, 0.3), 0, 0, 0.58, Math.PI / 2, 0, 0);
  P(gunPitch, box(0.04, 0.04, 0.3), M.steel(), 0, -0.1, -0.2).castShadow = false; // cabo de apoio do operador
  meta.seats.push({ pos: FT.cannonSeat.slice(), pose: 'stand', scale: 0.95, label: 'Canhão do teto (operador)', exit: [-hw - 0.7, 0, FT.cannonSeat[2]], cargoSeat: true, standOn: true });
  Object.assign(meta, {
    siren: true, sirenSound: false, fire: { reel: FT.reel, pump: FT.pump, tank: FT.tank, cannon: FT.cannon },
    trunkLabel: 'compartimentos', trunkSlots: 20, noLid: true, tip: false,
    cam: { dist: 11 + L * 0.3, height: 4.4, look: 2.2 },
    phys: { ...meta.phys, maxSpeed: 25, mass: 12000 },
    hp: 360,
  });
  return res;
}
