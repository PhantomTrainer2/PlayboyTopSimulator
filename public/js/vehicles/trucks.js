// Caminhões de cabine avançada (estilo brasileiro): cabine oca com interior, portas articuladas, degraus,
// retrovisores de braço, para-choque com faróis, chassi com longarinas, tanque, rodas traseiras duplas.
// Carrocerias: 'box' (baú de alumínio com portas traseiras), 'dump' (caçamba basculante que tomba e despeja
// a carga) e 'flatbed' (carroceria de madeira com tampa traseira). A área de carga (meta.cargo) mostra os
// itens do inventário do veículo em tamanho real (cargo.js). Frente em +Z, esquerda em +X.
import * as THREE from 'three';
import { PI, M, extrude, panel, rbox, box, cyl, plane, P, part, mergePart, noShadow, wheelSet, plateTex, textTex, decalMat, ctex, gaugeTex, geo, rod } from './kit.js';

const SPECS = {
  box: { L: 8.1, W: 2.46, wb: 4.4, fo: 1.32, r: 0.52, color: '#f2f2ee', label: 'VTT TRANSPORTES' },
  dump: { L: 8.3, W: 2.5, wb: 3.7, fo: 1.32, r: 0.53, tandem: 1.36, color: '#e9a21a' },
  flatbed: { L: 7.6, W: 2.44, wb: 4.0, fo: 1.32, r: 0.52, color: '#2a5d8f' },
  fire: { L: 8.6, W: 2.5, wb: 4.5, fo: 1.35, r: 0.53, color: '#c3171b' }, // V5 (Q2): chassi do caminhão de bombeiros (carroceria em firewater/firetruck.js)
};

function ribTex() {
  return ctex('truck-ribs', 256, 64, (g, w, h) => {
    g.fillStyle = '#d9dde1'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, 0, 3, h); g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(x + 3, 0, 2, h); }
  }, { repeat: [6, 1] });
}
function plankTex() {
  return ctex('truck-planks', 256, 128, (g, w, h) => {
    g.fillStyle = '#8a6038'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { g.fillStyle = `rgba(40,20,5,${0.25 + (y % 32 ? 0.05 : 0.15)})`; g.fillRect(0, y, w, 2); }
    for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(50,28,10,${0.06 + Math.random() * 0.1})`; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 3, w * 0.6, y - 3, w, y + Math.random() * 3); g.stroke(); }
  }, { repeat: [3, 1] });
}

export function buildTruck(kind = 'box', p = {}) {
  const S = SPECS[kind] || SPECS.box;
  const root = new THREE.Group();
  const body = new THREE.Group(); body.name = 'body'; root.add(body);
  const parts = { doors: [], lamps: {}, paintMeshes: [] };
  const paint = M.paint(p.color || S.color), trim = M.trim(), chrome = M.chrome(), steel = M.steel(), dark = M.plastic('#1d1e21'), glass = M.glass();
  const W = S.W, hw = W / 2, L = S.L, zF = L / 2, zR = -L / 2;
  const fz = zF - S.fo, rz = fz - S.wb;
  const D = 1.95, zC = zF - D;                 // fundo da cabine
  const y0 = 1.02, yFl = 1.32, yB = 1.95, yR = 3.0;
  const zD1 = zF - 0.3, zD0 = zF - 1.42;       // vão da porta
  const pm = (parent, g, m, ...at) => { const o = P(parent, g, m, ...at); if (m === paint) parts.paintMeshes.push(o); return o; };
  const K = n => `trk:${kind}:${L}:${W}:` + n; // chave do cache de geometria (cada caminhão tem medidas próprias)

  // V8 (E): capô = frente da cabine (bloco sólido com a grade e o logo). Sem rotação: some ao abrir e o motor diesel aparece.
  const hood = part(root, 'hood');
  parts.hood = hood;
  // ---------------- cabine (oca)
  pm(hood, extrude(K('cabF'), [[zD1, y0], [zF - 0.06, y0], [zF - 0.01, y0 + 0.2], [zF + 0.02, yB], [zD1, yB]], -hw, hw, { bevel: 0.05 }), paint);
  pm(body, extrude(K('cabR'), [[zC, y0], [zD0, y0], [zD0, yB], [zC, yB]], -hw, hw, { bevel: 0.05 }), paint);
  P(hood, box(W - 0.12, 0.06, zD1 - zD0 + 0.04), M.fabric('#262626'), 0, yFl, (zD0 + zD1) / 2); // V8 (E): tapete no capô: some ao abrir (o motor fica sob ele)
  pm(body, extrude(K('cabRW'), [[zC, yB - 0.02], [zC + 0.1, yB - 0.02], [zC + 0.1, yR - 0.06], [zC, yR - 0.1]], -hw, hw, { bevel: 0.03 }), paint);
  for (const s of [1, -1]) pm(body, extrude(K('cabQ') + s, [[zC + 0.08, yB - 0.02], [zD0, yB - 0.02], [zD0, yR - 0.06], [zC + 0.08, yR - 0.06]], s > 0 ? hw - 0.06 : -hw, s > 0 ? hw : -hw + 0.06, { bevel: 0.02 }), paint);
  pm(body, rbox(W, 0.14, D + 0.06, 0.07), paint, 0, yR - 0.02, zF - D / 2 - 0.02);
  P(body, rbox(W - 0.2, 0.05, D - 0.25, 0.02), M.fabric('#bdb8ae'), 0, yR - 0.1, zF - D / 2 - 0.05).castShadow = false; // forro
  // colunas A (inclinadas) e B
  for (const s of [1, -1]) {
    rod(body, [s * (hw - 0.06), yB, zF - 0.0], [s * (hw - 0.07), yR - 0.08, zF - 0.1], 0.055, paint, 8);
    pm(body, rbox(0.1, yR - yB, 0.1, 0.03), paint).position.set(s * (hw - 0.05), (yR + yB) / 2 - 0.04, zD0 + 0.04);
  }
  // para-brisa (levemente inclinado) com moldura de borracha
  const wsZ = y => zF + 0.02 - 0.09 * (y - yB) / (yR - yB);
  P(body, panel(K('ws'), [[-hw + 0.12, yB + 0.05], [hw - 0.12, yB + 0.05], [hw - 0.12, yR - 0.15], [-hw + 0.12, yR - 0.15]], (x, y) => [x, y, wsZ(y) + 0.006], [0, 0, 1]), glass);
  P(body, rbox(W - 0.14, 0.05, 0.05, 0.02), M.rubber(), 0, yB + 0.035, wsZ(yB) + 0.01);
  P(body, rbox(W - 0.14, 0.05, 0.05, 0.02), M.rubber(), 0, yR - 0.14, wsZ(yR - 0.14) + 0.01);
  P(body, rbox(W - 0.1, 0.06, 0.32, 0.02), M.plastic('#2a2b2f'), 0, yR + 0.02, zF + 0.1, 0.12, 0, 0); // quebra-sol
  // frente: grade, logotipo, para-choque, faróis
  P(hood, rbox(W - 0.5, 0.48, 0.05, 0.02), dark, 0, 1.55, zF + 0.035);
  for (let i = 0; i < 5; i++) P(hood, box(W - 0.56, 0.025, 0.02), M.plastic('#3a3b3f'), 0, 1.36 + i * 0.09, zF + 0.065).castShadow = false;
  P(hood, plane(0.7, 0.16), M.tex('trk-logo', textTex('trk-logo', 'VTT', { color: '#e8e8e8', font: 'bold 96px sans-serif', w: 256, h: 64 }), { transparent: true }), 0, 1.86, zF + 0.04);
  P(body, rbox(W + 0.02, 0.36, 0.32, 0.06), M.plastic('#55585e'), 0, 0.66, zF + 0.04);
  P(body, rbox(W - 0.4, 0.06, 0.12, 0.02), trim, 0, 0.47, zF + 0.1);
  const head = part(root, 'lamp-head');
  for (const s of [1, -1]) {
    P(head, rbox(0.38, 0.14, 0.04, 0.03), M.lamp('head0'), s * (hw - 0.36), 0.74, zF + 0.2);
    P(body, rbox(0.42, 0.18, 0.04, 0.03), trim, s * (hw - 0.36), 0.74, zF + 0.19);
  }
  parts.lamps.head = noShadow(mergePart(head)).children[0];
  // degraus e pegadores
  for (const s of [1, -1]) {
    for (const [y, d] of [[0.5, 0.36], [0.88, 0.32]]) P(body, rbox(0.34, 0.05, 0.62, 0.02), M.alloy(), s * (hw - 0.12), y, (zD0 + zD1) / 2 + 0.05).castShadow = false;
    rod(body, [s * (hw + 0.02), 1.4, zD0 + 0.02], [s * (hw + 0.02), 2.4, zD0 + 0.02], 0.018, chrome, 6);
  }
  // retrovisores de braço
  for (const s of [1, -1]) {
    rod(body, [s * (hw - 0.02), 2.35, zF - 0.06], [s * (hw + 0.3), 2.42, zF - 0.02], 0.016, dark, 6);
    rod(body, [s * (hw - 0.02), 1.98, zF - 0.06], [s * (hw + 0.3), 2.0, zF - 0.02], 0.016, dark, 6);
    P(body, rbox(0.08, 0.5, 0.18, 0.03), dark, s * (hw + 0.33), 2.2, zF - 0.03);
    P(body, plane(0.14, 0.44), M.mirror(), s * (hw + 0.33), 2.2, zF - 0.125, 0, PI, 0);
  }
  // portas (dobradiça na frente)
  [1, -1].forEach((s, i) => {
    const d = part(root, 'door' + i, s * (hw - 0.03), 0, zD1);
    d.userData.side = s; d.userData.angle = 1.25;
    const inner = new THREE.Group(); inner.position.set(-s * (hw - 0.03), 0, -zD1); d.add(inner);
    const o = P(inner, extrude(K('door') + s, [[zD0 + 0.012, y0 + 0.05], [zD1 - 0.012, y0 + 0.05], [zD1 - 0.012, yB], [zD0 + 0.012, yB]], s > 0 ? hw - 0.07 : -hw, s > 0 ? hw : -hw + 0.07, { bevel: 0.02 }), paint);
    parts.paintMeshes.push(o);
    P(inner, panel(K('dwin') + s, [[zD0 + 0.06, yB + 0.03], [zD1 - 0.06, yB + 0.03], [zD1 - 0.06, yR - 0.16], [zD0 + 0.06, yR - 0.16]], (z, y) => [s * (hw - 0.025), y, z]), glass);
    P(inner, rbox(0.05, 0.06, zD1 - zD0 - 0.04, 0.02), paint, s * (hw - 0.03), yR - 0.12, (zD0 + zD1) / 2);
    P(inner, rbox(0.04, yR - yB - 0.1, 0.06, 0.02), paint, s * (hw - 0.03), (yR + yB) / 2 - 0.04, zD1 - 0.03);
    P(inner, rbox(0.03, 0.05, 0.2, 0.015), chrome, s * (hw + 0.012), 1.82, zD0 + 0.2);
    P(inner, box(0.02, yB - yFl - 0.1, zD1 - zD0 - 0.1), M.plastic('#2c2d31'), s * (hw - 0.085), (yB + yFl) / 2, (zD0 + zD1) / 2).castShadow = false;
    mergePart(d);
    parts.doors.push(d);
  });
  // interior: painel, volante, bancos
  const inside = part(root, 'interior');
  P(inside, extrude(K('dash'), [[zF - 0.02, yFl + 0.1], [zF - 0.02, yB + 0.08], [zF - 0.3, yB + 0.12], [zF - 0.5, yB - 0.05], [zF - 0.42, yFl + 0.25]], -hw + 0.08, hw - 0.08, { bevel: 0.02 }), M.plastic('#2a2b2e'));
  P(inside, plane(0.42, 0.14), M.emissiveTex('gauges', gaugeTex(), 0.9), hw - 0.62, yB + 0.06, zF - 0.42, -0.6, PI, 0).rotation.set(-0.6, PI, 0);
  const steerG = part(inside, 'steer', hw - 0.62, yB + 0.14, zF - 0.62); // V5 (3): na altura das mãos do motorista sentado
  steerG.rotation.x = -1.05;
  const wheelG = new THREE.Group(); steerG.add(wheelG);
  P(wheelG, geo('trk-swheel', () => new THREE.TorusGeometry(0.24, 0.022, 8, 30)), M.leather('#141414'));
  P(wheelG, cyl(0.06, 0.06, 0.05, 14), M.plastic('#2a2b2e'), 0, 0, 0, PI / 2);
  for (const a of [PI / 2, PI + 0.5, -0.5]) P(wheelG, box(0.22, 0.028, 0.016), M.plastic('#2a2b2e'), Math.cos(a) * 0.11, Math.sin(a) * 0.11, 0, 0, 0, a);
  noShadow(mergePart(wheelG));
  parts.steer = wheelG; parts.steerAxis = 'z';
  for (const s of [1, -1]) {
    P(inside, rbox(0.55, 0.14, 0.55, 0.05), M.leather('#3a3c40'), s * (hw - 0.62), yFl + 0.42, zF - 1.05);
    P(inside, rbox(0.55, 0.75, 0.14, 0.05), M.leather('#3a3c40'), s * (hw - 0.62), yFl + 0.85, zF - 1.36, -0.12, 0, 0);
  }
  P(inside, rbox(0.4, 0.5, 0.5, 0.04), M.plastic('#2a2b2e'), 0, yFl + 0.25, zF - 0.95);
  noShadow(mergePart(inside));
  parts.interior = inside;

  // ---------------- chassi, tanques, para-lamas, para-choque traseiro
  const chassisEnd = zR + 0.15;
  for (const s of [1, -1]) P(body, rbox(0.13, 0.28, zF - 0.4 - chassisEnd, 0.02), M.plastic('#1a1a1c'), s * 0.45, 0.98, (zF - 0.4 + chassisEnd) / 2);
  for (let z = zF - 1.2; z > chassisEnd; z -= 1.3) P(body, box(0.9, 0.1, 0.1), M.plastic('#1a1a1c'), 0, 0.98, z).castShadow = false;
  P(body, cyl(0.3, 0.3, 1.1, 18), M.alloy(), -(hw - 0.42), 0.78, (fz + rz) / 2 + 0.3, PI / 2, 0, 0);       // tanque de diesel
  P(body, cyl(0.31, 0.31, 0.04, 18), M.steel(), -(hw - 0.42), 0.78, (fz + rz) / 2 + 0.86, PI / 2, 0, 0);
  P(body, cyl(0.31, 0.31, 0.04, 18), M.steel(), -(hw - 0.42), 0.78, (fz + rz) / 2 - 0.26, PI / 2, 0, 0);
  P(body, rbox(0.5, 0.42, 0.55, 0.03), M.plastic('#2a2b2f'), hw - 0.45, 0.8, (fz + rz) / 2 + 0.2);         // caixa de bateria
  P(body, cyl(0.12, 0.12, 0.7, 12), M.steel(), hw - 0.5, 0.86, (fz + rz) / 2 - 0.6, PI / 2, 0, 0);       // reservatório de ar
  P(body, cyl(0.08, 0.08, 0.5, 10), M.steel(), -(hw - 0.15), 0.58, zC - 0.25, PI / 2, 0, 0).castShadow = false; // escapamento
  // para-lamas dianteiros (na cabine) e traseiros
  for (const s of [1, -1]) P(body, geo(K('arch'), () => { const g = new THREE.CylinderGeometry(S.r + 0.1, S.r + 0.1, 0.36, 18, 1, true, 0, PI); g.rotateZ(PI / 2); return g; }), M.plastic('#2a2b2f'), s * (hw - 0.2), S.r, fz, 0, 0, 0).castShadow = false;
  const rearAxles = S.tandem ? [rz + S.tandem / 2, rz - S.tandem / 2] : [rz];
  const yRearDeck = 1.18;
  for (const s of [1, -1]) {
    const zr0 = Math.min(...rearAxles) - S.r - 0.12, zr1 = Math.max(...rearAxles) + S.r + 0.12;
    P(body, rbox(0.62, 0.05, zr1 - zr0, 0.02), M.plastic('#2a2b2f'), s * (hw - 0.32), S.r * 2 + 0.12, (zr0 + zr1) / 2).castShadow = false;
    P(body, plane(0.55, 0.5), M.plastic('#141414'), s * (hw - 0.32), 0.42, zr0 - 0.02, 0, PI, 0).castShadow = false; // apara-barro
  }
  P(body, rbox(W - 0.3, 0.14, 0.12, 0.03), M.plastic('#2a2b2f'), 0, 0.62, zR + 0.06);
  P(body, plane(0.4, 0.13), M.tex('plate', plateTex()), 0, 0.82, zR + 0.0, 0, PI, 0);
  // lanternas, ré e setas traseiras (no para-choque)
  const tail = part(root, 'lamp-tail'), rev = part(root, 'lamp-rev'), sigL = part(root, 'lamp-sigL'), sigR = part(root, 'lamp-sigR');
  for (const s of [1, -1]) {
    P(tail, rbox(0.22, 0.12, 0.04, 0.02), M.lamp('tail0'), s * (hw - 0.3), 0.66, zR - 0.01);
    P(rev, rbox(0.1, 0.1, 0.04, 0.02), M.lamp('rev0'), s * (hw - 0.52), 0.66, zR - 0.01);
    P(s > 0 ? sigL : sigR, rbox(0.12, 0.1, 0.04, 0.02), M.lamp('sig0'), s * (hw - 0.12), 0.66, zR - 0.01);
    P(s > 0 ? sigL : sigR, rbox(0.06, 0.14, 0.12, 0.02), M.lamp('sig0'), s * (hw + 0.005), 0.74, zF + 0.1);
  }
  for (const g of [tail, rev, sigL, sigR]) noShadow(mergePart(g));
  parts.lamps.tail = tail.children[0]; parts.lamps.rev = rev.children[0]; parts.lamps.sigL = sigL.children[0]; parts.lamps.sigR = sigR.children[0];

  // ---------------- rodas (dianteiras simples; traseiras duplas)
  const wl = [];
  for (const s of [1, -1]) wl.push({ x: s * (hw - 0.2), y: S.r, z: fz, r: S.r, w: 0.3, steer: 1 });
  for (const z of rearAxles) for (const s of [1, -1]) { wl.push({ x: s * (hw - 0.18), y: S.r, z, r: S.r, w: 0.28 }); wl.push({ x: s * (hw - 0.48), y: S.r, z, r: S.r, w: 0.28 }); }
  parts.wheels = wheelSet(root, wl, { rimMat: M.paint('#c9ccd0'), style: 'steel' });

  // ---------------- carroceria
  const zBed1 = zC - 0.15, zBed0 = zR + 0.05;
  const bedLen = zBed1 - zBed0, zBedC = (zBed0 + zBed1) / 2;
  const seatsCargo = [];
  let cargo = null;
  const boxes = [[0, zF - D / 2, hw, D / 2, 0.35, yR - 0.08]]; // V8 (2.3d): teto da cabine 13 cm abaixo (a caixa antiga passava do teto visível)
  if (kind === 'box') {
    const fy = 1.24, H = 3.45, t = 0.05;
    const side = M.tex('trk-ribs', ribTex(), { roughness: 0.45, metalness: 0.5 });
    P(body, box(W, 0.1, bedLen), M.plastic('#2a2b2f'), 0, fy - 0.05, zBedC);
    for (const s of [1, -1]) P(body, box(t, H - fy, bedLen), side, s * (hw - t / 2), (H + fy) / 2, zBedC);
    P(body, box(W, H - fy, t), side, 0, (H + fy) / 2, zBed1 - t / 2);
    P(body, box(W + 0.02, 0.08, bedLen + 0.02), M.alloy(), 0, H, zBedC);
    for (const s of [1, -1]) for (const z of [zBed0 + 0.04, zBed1 - 0.04]) P(body, box(0.08, H - fy + 0.08, 0.08), M.alloy(), s * (hw - 0.02), (H + fy) / 2, z);
    P(body, box(W - 0.1, 0.02, bedLen - 0.1), M.wood('#7a5a3a'), 0, fy + 0.005, zBedC).castShadow = false;
    for (const s of [1, -1]) P(body, plane(bedLen * 0.7, 0.7), decalMat('trk-side', textTex('trk-side', S.label, { color: '#1d4f9a', font: 'bold 64px sans-serif', w: 1024, h: 128 })), s * (hw + 0.006), (H + fy) / 2 + 0.2, zBedC, 0, s * PI / 2, 0).castShadow = false;
    // portas traseiras (duas folhas)
    const tg = part(root, 'trunk', 0, 0, zBed0);
    const leaves = [];
    for (const s of [1, -1]) {
      const leaf = new THREE.Group(); leaf.position.set(s * (hw - 0.02), 0, 0); tg.add(leaf);
      P(leaf, box(hw - 0.04, H - fy - 0.04, 0.05), side, -s * (hw - 0.04) / 2, (H + fy) / 2, -0.01);
      P(leaf, rbox(0.04, 1.2, 0.04, 0.01), chrome, -s * (hw - 0.3), (H + fy) / 2, -0.05);
      leaves.push([leaf, s]);
    }
    mergePart(tg);
    parts.trunk = tg;
    parts.trunkAnim = a => { for (const [leaf, s] of leaves) leaf.rotation.y = s * a * 1.62; };
    cargo = { x0: -hw + 0.12, x1: hw - 0.12, z0: zBed0 + 0.12, z1: zBed1 - 0.12, y: fy + 0.02, h: H - fy - 0.1 };
    boxes.push([hw - 0.03, zBedC, 0.04, bedLen / 2, 0.35, H], [-hw + 0.03, zBedC, 0.04, bedLen / 2, 0.35, H], [0, zBed1, hw, 0.05, 0.35, H], [0, zBedC, hw, bedLen / 2, 0.35, fy - 0.04], [0, zBed0, hw, 0.05, 0.35, H, 'closed']); // V8 (2.3d): piso 4 cm abaixo da malha (quem está em cima não é expulso)
    for (const [x, z] of [[0.6, -0.8], [-0.6, -0.8], [0.6, 0.8], [-0.6, 0.8]]) seatsCargo.push({ pos: [x, fy + 0.02, zBedC + z], pose: 'sit_floor', scale: 0.7, label: 'Baú', exit: [x > 0 ? 0.6 : -0.6, 0, zR - 0.9], cargoSeat: true });
  } else if (kind === 'dump') {
    const fy = 1.3, H = 1.15;
    const bed = part(root, 'bed', 0, fy - 0.04, zBed0 + 0.1);                 // gira na dobradiça traseira
    const inner = new THREE.Group(); inner.position.set(0, -(fy - 0.04), -(zBed0 + 0.1)); bed.add(inner);
    const tub = M.paint(p.bed || '#3d4146');
    const t = 0.06;
    pm(inner, extrude(K('tubS'), [[zBed0, fy], [zBed1 - 0.25, fy], [zBed1, fy + 0.35], [zBed1, fy + H + 0.3], [zBed0, fy + H]], hw - t, hw, { bevel: 0.015 }), tub);
    pm(inner, extrude(K('tubS2'), [[zBed0, fy], [zBed1 - 0.25, fy], [zBed1, fy + 0.35], [zBed1, fy + H + 0.3], [zBed0, fy + H]], -hw, -hw + t, { bevel: 0.015 }), tub);
    pm(inner, extrude(K('tubF'), [[zBed1 - 0.25, fy], [zBed1 - 0.25 + t, fy], [zBed1 + t, fy + 0.35], [zBed1 + t, fy + H + 0.3], [zBed1, fy + H + 0.3], [zBed1, fy + 0.35]], -hw, hw, { bevel: 0.015 }), tub);
    P(inner, box(W - 0.02, 0.08, zBed1 - zBed0 - 0.2), tub, 0, fy - 0.04, (zBed0 + zBed1 - 0.25) / 2);
    pm(inner, rbox(W + 0.06, 0.08, 0.7, 0.03), tub, 0, fy + H + 0.32, zBed1 + 0.32);                       // protetor da cabine
    for (const s of [1, -1]) for (let z = zBed0 + 0.5; z < zBed1 - 0.3; z += 0.9) P(inner, box(0.05, H - 0.1, 0.07), tub, s * (hw + 0.025), fy + H / 2, z);
    P(inner, rbox(W + 0.04, 0.08, 0.08, 0.02), tub, 0, fy + H, zBed0);
    // tampa traseira (dobradiça em cima: abre ao bascular)
    const gate = new THREE.Group(); gate.position.set(0, fy + H, zBed0); inner.add(gate);
    P(gate, box(W - 0.14, H - 0.05, 0.06), tub, 0, -H / 2, -0.03);
    mergePart(inner);
    // cilindro hidráulico (estica com a caçamba)
    const ram = new THREE.Mesh(cyl(0.07, 0.07, 1, 12), M.chrome()); ram.userData.part = true; body.add(ram);
    const ramBase = new THREE.Vector3(0, 1.05, zBed1 - 0.7), ramTop0 = new THREE.Vector3(0, fy - 0.02, zBed1 - 0.75);
    const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0);
    parts.bed = bed;
    parts.tip = a => {
      bed.rotation.x = -a * 0.85;
      gate.rotation.x = a * 0.7;
      // ponta do pistão acompanha a caçamba
      const top = _a.copy(ramTop0).sub(bed.position).applyAxisAngle(_X, bed.rotation.x).add(bed.position);
      ram.position.copy(ramBase).add(top).multiplyScalar(0.5);
      const len = ramBase.distanceTo(top);
      ram.scale.set(1, Math.max(0.2, len), 1);
      ram.quaternion.setFromUnitVectors(_Y, _b.copy(top).sub(ramBase).normalize());
    };
    parts.tip(0);
    cargo = { x0: -hw + 0.12, x1: hw - 0.12, z0: zBed0 + 0.12, z1: zBed1 - 0.4, y: fy + 0.0, h: H, attach: bed, local: inner };
    boxes.push([hw - 0.03, zBedC, 0.05, bedLen / 2, 0.35, fy + H], [-hw + 0.03, zBedC, 0.05, bedLen / 2, 0.35, fy + H], [0, zBed1, hw, 0.1, 0.35, fy + H + 0.3], [0, zBedC, hw, bedLen / 2, 0.35, fy - 0.04], [0, zBed0, hw, 0.05, 0.35, fy + H]);
    for (const [x, z] of [[0.6, -1.2], [-0.6, -1.2], [0.6, 0.6], [-0.6, 0.6]]) seatsCargo.push({ pos: [x, fy + 0.02, zBedC + z], pose: 'sit_floor', scale: 0.7, label: 'Caçamba', exit: [x > 0 ? hw + 0.7 : -hw - 0.7, 0, zBedC + z], cargoSeat: true });
  } else if (kind !== 'fire') {
    const fy = 1.28, Hs = 0.62;
    const wood = M.tex('trk-planks', plankTex(), { roughness: 0.85 });
    P(body, box(W, 0.1, bedLen), wood, 0, fy - 0.05, zBedC);
    for (const s of [1, -1]) {
      P(body, box(0.06, Hs, bedLen), wood, s * (hw - 0.03), fy + Hs / 2, zBedC);
      for (let z = zBed0 + 0.3; z < zBed1; z += 1.1) P(body, box(0.09, Hs + 0.06, 0.09), M.plastic('#3a2a1a'), s * (hw + 0.01), fy + Hs / 2, z);
    }
    P(body, box(W, Hs + 0.35, 0.08), wood, 0, fy + (Hs + 0.35) / 2, zBed1 - 0.04);
    const tg = part(root, 'trunk', 0, fy, zBed0 + 0.03);
    P(tg, box(W - 0.06, Hs, 0.06), wood, 0, Hs / 2, 0);
    mergePart(tg);
    parts.trunk = tg; parts.trunkAxis = -1;
    cargo = { x0: -hw + 0.1, x1: hw - 0.1, z0: zBed0 + 0.12, z1: zBed1 - 0.14, y: fy, h: 1.4 };
    boxes.push([hw - 0.03, zBedC, 0.04, bedLen / 2, 0.35, fy + Hs], [-hw + 0.03, zBedC, 0.04, bedLen / 2, 0.35, fy + Hs], [0, zBed1, hw, 0.05, 0.35, fy + Hs + 0.35], [0, zBedC, hw, bedLen / 2, 0.35, fy - 0.04], [0, zBed0, hw, 0.04, 0.35, fy + Hs, 'closed']);
    for (const [x, z] of [[0.7, -1.4], [-0.7, -1.4], [0.7, 0.2], [-0.7, 0.2], [0, 1.4]]) seatsCargo.push({ pos: [x, fy, zBedC + z], pose: 'stand', scale: 0.95, label: 'Carroceria', exit: [x >= 0 ? hw + 0.7 : -hw - 0.7, 0, zBedC + z], cargoSeat: true, standOn: true });
  }

  // ---------------- meta
  const seats = [
    // V5 (3): headY = teto da cabine; grip = volante (o boneco encaixa as mãos nele)
    { pos: [hw - 0.62, yFl + 0.48, zF - 1.02], pose: 'drive', scale: 0.62, door: 0, label: 'Motorista', exit: [hw + 0.8, 0, zF - 0.9], headY: yR - 0.12, grip: [hw - 0.62, yB + 0.14, zF - 0.62] },
    { pos: [-(hw - 0.62), yFl + 0.48, zF - 1.02], pose: 'sit', scale: 0.62, door: 1, label: 'Carona', exit: [-hw - 0.8, 0, zF - 0.9], headY: yR - 0.12 },
    ...seatsCargo,
  ];
  const meta = {
    type: 'car', truck: true, body: kind, seats,
    doorLabels: ['porta do motorista', 'porta do carona'],
    trunkLabel: kind === 'box' ? 'portas do baú' : kind === 'dump' ? 'caçamba' : 'tampa da carroceria',
    // V8 (E): motor diesel de caminhão sob a cabine (capô 'hideOnly': a frente da cabine some ao abrir)
    // interior (painel e bancos) fica entre a câmera e o motor: some com a visão aberta (corte da cabine)
    engineBay: { key: 'trk', engine: 'diesel', zc: zF - 0.6, yb: 0.95, hw, batX: hw - 0.45, batZ: zF - 0.8, batBase: 0.95, hideOnly: true, hide: ['interior'], camZ: 1.3 },
    size: [W, kind === 'box' ? 3.5 : yR + 0.1, L],
    wheelbase: S.wb, wheelR: S.r,
    headlight: [0, 0.75, zF + 0.25], lightRange: 46, lightPower: 110,
    smoke: [0, 1.6, zF - 0.6], exhaust: [-(hw - 0.15), 0.58, zC - 0.5],
    cam: { dist: 11 + L * 0.3, height: 4.2, look: 2.2 },
    phys: { maxSpeed: kind === 'dump' ? 24 : 27, accel: 2.4, brake: 6.5, grip: 6, steer: 0.5, mass: 9000 },
    gears: 8, fuel: 260, hp: 320, sound: 'diesel6', horn: 'air', beeper: true, airbrake: true, dmgScale: 0.55,
    key: true, lights: true, signals: true, boxes, cargo,
    trunkSlots: kind === 'box' ? 40 : kind === 'dump' ? 30 : 30, noLid: kind === 'dump', tip: kind === 'dump',
    boardTime: 1.45, boardAnim: 'enter_car', exitAnim: 'exit_car',
  };
  return { root, parts, meta };
}
