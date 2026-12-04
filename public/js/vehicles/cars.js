// Carros procedurais: carroceria por perfil lateral extrudado e deformado (afunilamento em planta,
// laterais abauladas, capô curvo), estufa com colunas/teto/vidros transparentes, portas, capô e
// porta-malas articulados, faróis/lanternas/setas trocando de material, interior completo
// (painel com instrumentos, volante, bancos, console) e rodas instanciadas.
import * as THREE from 'three';
import {
  PI, M, clamp, lerp, smooth, extrude, surface, panel, tubeGeo, rbox, box, cyl, plane, P, part, mergePart, noShadow,
  arc, bez, wheelSet, plateTex, gaugeTex, textTex, decalMat, ctex, geo,
} from './kit.js';
import { ENGINE_LAYOUT } from './engine.js'; // V7 (X2)
import { engineOf } from '../shared/vehicleParts.js';

// ------------------------------------------------------------------ especificações
// L comprimento, W largura, wb entre-eixos, fo balanço dianteiro, wr/ww raio/largura do pneu,
// sill base da carroceria, nose altura do bico, hood altura do capô no para-brisa, belt linha de
// cintura, deck tampa traseira, roof teto; ws0/ws1 para-brisa (base/topo, em z), rr1/rr0 vidro
// traseiro (topo/base), zB coluna B, zRS fim da porta traseira.
export const CAR_SPECS = {
  sedan: { L: 4.72, W: 1.84, wb: 2.74, fo: 0.98, wr: 0.33, ww: 0.225, sill: 0.31, nose: 0.68, hood: 0.93, belt: 0.97, deck: 1.0, roof: 1.45, ws0: 0.92, ws1: 0.06, rr1: -0.98, rr0: -1.6, zB: -0.14, zRS: -0.97, doors: 4, kind: 'sedan', color: '#7a1c22', interior: '#3b3530' },
  hatch: { L: 4.06, W: 1.77, wb: 2.52, fo: 0.84, wr: 0.31, ww: 0.205, sill: 0.31, nose: 0.68, hood: 0.92, belt: 0.98, deck: 0.98, roof: 1.47, ws0: 0.76, ws1: -0.06, rr1: -1.58, rr0: -1.86, zB: -0.52, zRS: -1.3, doors: 2, kind: 'hatch', tailgate: true, color: '#2a5d8f', interior: '#2c2d31' },
  sports: { L: 4.45, W: 1.9, wb: 2.6, fo: 1.0, wr: 0.34, ww: 0.265, sill: 0.24, nose: 0.52, hood: 0.78, belt: 0.83, deck: 0.86, roof: 1.22, ws0: 0.62, ws1: -0.32, rr1: -0.95, rr0: -1.72, zB: -0.62, doors: 2, kind: 'sports', color: '#d8a51c', interior: '#1d1d1f', rimStyle: 'alloy' },
  suv: { L: 4.78, W: 1.94, wb: 2.82, fo: 0.95, wr: 0.38, ww: 0.255, sill: 0.47, nose: 0.94, hood: 1.17, belt: 1.21, deck: 1.21, roof: 1.8, ws0: 1.0, ws1: 0.18, rr1: -2.06, rr0: -2.3, zB: -0.12, zRS: -1.08, doors: 4, kind: 'suv', tailgate: true, rails: true, color: '#3a3f38', interior: '#4a4038' },
  pickup: { L: 5.35, W: 1.92, wb: 3.2, fo: 0.95, wr: 0.39, ww: 0.265, sill: 0.5, nose: 0.98, hood: 1.19, belt: 1.22, deck: 1.22, roof: 1.84, ws0: 1.25, ws1: 0.45, rr1: -0.82, rr0: -0.9, zB: 0.22, zRS: -0.86, doors: 4, kind: 'pickup', bed: true, color: '#e8e6e0', interior: '#3a3a3c' },
  van: { L: 5.2, W: 1.98, wb: 3.25, fo: 0.92, wr: 0.36, ww: 0.235, sill: 0.42, nose: 0.9, hood: 1.1, belt: 1.12, deck: 1.12, roof: 2.12, ws0: 1.85, ws1: 1.22, rr1: -2.5, rr0: -2.56, zB: 0.55, zRS: -0.55, doors: 4, kind: 'van', tailgate: true, slide: true, tumble: 0.05, color: '#f1f1ee', interior: '#3c3e42', rows: 3 },
};
CAR_SPECS.police = { ...CAR_SPECS.sedan, kind: 'police', police: true, color: '#f4f4f2', interior: '#26272a' };
CAR_SPECS.taxi = { ...CAR_SPECS.sedan, kind: 'taxi', taxi: true, color: '#f2c21b', interior: '#3a3a3a' };

/** Altura do contorno da estufa em z (para-brisa → teto → vidro traseiro). */
function makeGTop(S) {
  return z => {
    if (z >= S.ws1) { const t = clamp((S.ws0 - z) / (S.ws0 - S.ws1), 0, 1); return S.belt + (S.roof - S.belt) * (t + 0.18 * t * (1 - t)); }
    if (z >= S.rr1) return S.roof + 0.012 * Math.sin(PI * (z - S.rr1) / (S.ws1 - S.rr1));
    const t = clamp((z - S.rr0) / (S.rr1 - S.rr0), 0, 1);
    return S.belt + (S.roof - S.belt) * (t + 0.12 * t * (1 - t));
  };
}

/** Deformação da carroceria: afunila nas pontas, abaula a lateral, curva o capô. */
function makeDeform(S) {
  const hw = S.W / 2, zf = S.L / 2, zr = -S.L / 2;
  return v => {
    const ty = clamp((v.y - S.sill) / (S.belt - S.sill), 0, 1.25);
    let s = 1 + 0.03 * Math.sin(PI * clamp(ty, 0, 1)) - 0.05 * smooth(0.82, 1.12, ty);
    const tf = smooth(zf - 0.8, zf + 0.02, v.z), tr = smooth(zr + 0.65, zr - 0.02, v.z);
    s *= 1 - 0.1 * tf * tf - 0.05 * tf * ty - 0.07 * tr * tr - 0.03 * tr * ty;
    v.x *= s;
    if (v.y > S.sill + 0.18) v.y += 0.028 * (1 - Math.min(1, (v.x / hw) ** 2)) * smooth(S.belt - 0.4, S.belt, v.y);
  };
}

const band = (curve, t) => [...curve, ...curve.slice().reverse().map(([z, y]) => [z, y - t])];
const key = (S, n) => `${S.kind}:${n}`;

/**
 * Constrói o carro. Retorna { root, parts, meta } — parts: doors[], hood, trunk, wheels, steer,
 * lamps { head, tail, sigL, sigR, rev, beaconR?, beaconB? }, paintMeshes (para amassados).
 */
export function buildCar(kind, params = {}) {
  const S = CAR_SPECS[kind] || CAR_SPECS.sedan;
  const color = params.color || S.color;
  const root = new THREE.Group();
  const body = new THREE.Group(); body.name = 'body'; root.add(body);
  const inside = part(root, 'interior'); // interior: escondido de longe
  const paint = M.paint(color);
  const trim = M.trim(), chrome = M.chrome(), glass = M.glass();
  const intMat = M.fabric(S.interior), dash = M.plastic('#26282c'), carpet = M.fabric('#1d1d1f');
  const hw = S.W / 2, zF = S.L / 2, zR = -S.L / 2;
  const fz = zF - S.fo, rz = fz - S.wb, ar = S.wr + 0.07, acy = S.wr + 0.02;
  const deform = makeDeform(S);
  const gTop = makeGTop(S);
  const zFW = S.ws0 - 0.03;
  const zRS = S.zRS ?? (S.tailgate ? S.rr0 + 0.25 : S.zB);
  const gw0 = hw * 0.92, gw1 = gw0 * (1 - (S.tumble ?? 0.17));
  const hwG = y => lerp(gw0, gw1, clamp((y - S.belt) / (S.roof - S.belt), 0, 1));
  const parts = { doors: [], lamps: {}, paintMeshes: [] };
  const sides = [1, -1];
  const hoodT = 0.035;
  const twoTone = S.police ? M.paint('#121315') : paint;

  // ---------------- bloco dianteiro + capô
  const hoodCurve = [[zF - 0.13, S.nose + 0.012], ...bez([zF - 0.13, S.nose + 0.012], [(zF + zFW) / 2, S.hood + 0.03], [zFW, S.hood], null, 10)];
  const front = [
    [zFW, S.sill], [fz - ar, S.sill], ...arc(fz, acy, ar, PI, 0, 12), [fz + ar, S.sill + 0.03], [zF - 0.24, S.sill + 0.05],
    ...bez([zF - 0.24, S.sill + 0.05], [zF + 0.03, S.sill + 0.08], [zF + 0.03, (S.sill + S.nose) / 2], [zF, S.nose - 0.1], 6),
    ...bez([zF, S.nose - 0.1], [zF - 0.005, S.nose + 0.005], [zF - 0.13, S.nose + 0.012], null, 4),
    ...hoodCurve.slice(1).map(([z, y]) => [z, y - hoodT - 0.1 * smooth(zF - 0.25, zF - 0.5, z)]),
  ];
  paintMesh(body, extrude(key(S, 'front'), front, -hw, hw, { bevel: 0.03, deform }), paint, parts);
  const hoodAt = z => { for (let i = 1; i < hoodCurve.length; i++) { const [z0, y0] = hoodCurve[i - 1], [z1, y1] = hoodCurve[i]; if ((z - z0) * (z - z1) <= 0) return lerp(y0, y1, (z - z0) / ((z1 - z0) || 1)); } return S.hood; };
  const fZ = y => surfZ(front, y, 1) + 0.03, at = (x, y, z) => { const v = new THREE.Vector3(x, y, z); deform(v); return v; };
  const hood = part(root, 'hood', 0, S.hood, zFW);
  const hoodMesh = paintMesh(hood, extrude(key(S, 'hood'), band(hoodCurve.slice(1), hoodT), -hw + 0.04, hw - 0.04, { bevel: 0.012, deform }), paint, parts);
  hoodMesh.position.set(0, -S.hood, -zFW);
  parts.hood = hood;
  // V7 (X2): motor sob o capô: malha montada pelo gerenciador (vehicles/engine.js) só com o capô aberto e perto.

  // ---------------- bloco traseiro (porta-malas ou tampa traseira)
  let deckCurve, rZ = () => zR;
  if (S.tailgate) {
    const floorY = S.sill + 0.3;
    const rearLow = [[zRS, S.sill], [zRS, floorY], [zR + 0.08, floorY], ...bez([zR + 0.08, floorY], [zR - 0.03, floorY - 0.05], [zR - 0.02, S.sill + 0.16], [zR + 0.18, S.sill + 0.05], 6), [rz - ar, S.sill + 0.03], ...arc(rz, acy, ar, PI, 0, 12), [rz + ar, S.sill]];
    paintMesh(body, extrude(key(S, 'rear'), rearLow, -hw, hw, { bevel: 0.035, deform }), paint, parts);
    rZ = y => (y > floorY ? zR + 0.0 : surfZ(rearLow, y, -1) - 0.035);
    const wall = [[zRS, floorY - 0.02], [zRS, S.belt], [zR + 0.1, S.belt], [zR + 0.05, S.belt - 0.08], [zR + 0.05, floorY - 0.02]];
    for (const s of sides) paintMesh(body, extrude(key(S, 'rwall' + s), wall, s > 0 ? hw - 0.06 : -hw, s > 0 ? hw : -hw + 0.06, { bevel: 0.012, deform }), paint, parts);
    P(body, box(S.W - 0.2, 0.02, zRS - zR - 0.1), carpet, 0, floorY + 0.01, (zRS + zR) / 2 + 0.03);
    // tampa traseira: vidro + painel, dobradiça no teto
    const hz = S.rr1, hy = S.roof;
    const tg = part(root, 'trunk', 0, hy, hz);
    const inner = new THREE.Group(); inner.position.set(0, -hy, -hz); tg.add(inner);
    const tgPanel = extrude(key(S, 'tgate'), [[zR + 0.0, floorY + 0.02], [zR + 0.0, S.belt], [zR + 0.06, S.belt + 0.02], [zR + 0.06, floorY + 0.02]], -hw + 0.08, hw - 0.08, { bevel: 0.015, deform });
    paintMesh(inner, tgPanel, paint, parts);
    P(inner, surface(key(S, 'rglass'), 6, 4, (u, v, o) => { const z = lerp(S.rr0 - 0.01, S.rr1, v); const y = gTop(z); o.set((2 * u - 1) * hwG(y) * 0.97, y, z - 0.012 * (1 - (2 * u - 1) ** 2)); }), glass);
    P(inner, plane(0.4, 0.13), M.tex('plate', plateTex()), 0, S.sill + 0.43, zR - 0.004, 0, PI);
    rearLamps(S, inner, parts, true, false, rZ, at);
    parts.trunk = tg; parts.trunkAxis = 1;
  } else if (S.bed) {
    const floorY = S.sill + 0.28;
    const rearLow = [[zRS, S.sill], [zRS, floorY], [zR + 0.04, floorY], [zR, floorY - 0.05], [zR - 0.02, S.sill + 0.12], [zR + 0.15, S.sill + 0.04], [rz - ar, S.sill + 0.03], ...arc(rz, acy, ar, PI, 0, 12), [rz + ar, S.sill]];
    paintMesh(body, extrude(key(S, 'rear'), rearLow, -hw, hw, { bevel: 0.03, deform }), paint, parts);
    rZ = y => (y > floorY ? zR + 0.03 : surfZ(rearLow, y, -1) - 0.03);
    const wall = [[zRS - 0.1, floorY - 0.02], [zRS - 0.1, S.belt], [zR + 0.06, S.belt], [zR + 0.06, floorY - 0.02]];
    for (const s of sides) paintMesh(body, extrude(key(S, 'bwall' + s), wall, s > 0 ? hw - 0.06 : -hw, s > 0 ? hw : -hw + 0.06, { bevel: 0.015, deform }), paint, parts);
    paintMesh(body, extrude(key(S, 'bfront'), [[zRS - 0.02, floorY - 0.02], [zRS - 0.02, S.belt], [zRS - 0.1, S.belt], [zRS - 0.1, floorY - 0.02]], -hw + 0.04, hw - 0.04, { bevel: 0.01 }), paint, parts);
    P(body, box(S.W - 0.14, 0.02, zRS - zR - 0.18), M.plastic('#202022'), 0, floorY + 0.01, (zRS + zR) / 2 - 0.02);
    for (let i = -3; i <= 3; i++) P(body, box(0.03, 0.02, zRS - zR - 0.2), M.plastic('#2c2c2e'), i * 0.24, floorY + 0.025, (zRS + zR) / 2 - 0.02);
    const tg = part(root, 'trunk', 0, floorY, zR + 0.03);
    const inner = new THREE.Group(); inner.position.set(0, -floorY, -(zR + 0.03)); tg.add(inner);
    paintMesh(inner, extrude(key(S, 'tgate'), [[zR, floorY], [zR, S.belt], [zR + 0.06, S.belt], [zR + 0.06, floorY]], -hw + 0.07, hw - 0.07, { bevel: 0.012, deform }), paint, parts);
    P(inner, rbox(0.3, 0.05, 0.03, 0.01), chrome, 0, S.belt - 0.1, zR - 0.01);
    parts.trunk = tg; parts.trunkAxis = -1;
    { const y = S.sill + 0.2; P(body, plane(0.4, 0.13), M.tex('plate', plateTex()), 0, y, rZ(y) - 0.006, 0, PI); }
    rearLamps(S, body, parts, false, true, rZ, at);
    if (S.kind === 'pickup') P(body, rbox(S.W - 0.1, 0.05, 0.06, 0.02), chrome, 0, S.belt + 0.03, zRS - 0.06); // santo antônio
  } else {
    deckCurve = [[S.rr0, S.belt], ...bez([S.rr0, S.belt], [S.rr0 - 0.3, S.deck + 0.03], [zR + 0.3, S.deck], null, 8)];
    const rear = [
      [zRS, S.sill], [zRS, S.belt], ...deckCurve.slice(0, 1), ...deckCurve.slice(1).map(([z, y]) => [z, y - hoodT]),
      ...bez([zR + 0.3, S.deck - hoodT], [zR + 0.03, S.deck - 0.02], [zR, S.deck - 0.2], null, 5),
      ...bez([zR, S.deck - 0.2], [zR - 0.04, S.sill + 0.16], [zR + 0.2, S.sill + 0.05], null, 5),
      [rz - ar, S.sill + 0.03], ...arc(rz, acy, ar, PI, 0, 12), [rz + ar, S.sill],
    ];
    paintMesh(body, extrude(key(S, 'rear'), rear, -hw, hw, { bevel: 0.035, deform }), paint, parts);
    rZ = y => surfZ(rear, y, -1) - 0.035;
    const lid = part(root, 'trunk', 0, S.belt, S.rr0 - 0.02);
    const lm = paintMesh(lid, extrude(key(S, 'lid'), band(deckCurve.slice(1), hoodT), -hw + 0.06, hw - 0.06, { bevel: 0.012, deform }), paint, parts);
    lm.position.set(0, -S.belt, -(S.rr0 - 0.02));
    parts.trunk = lid; parts.trunkAxis = 1;
    P(body, box(S.W - 0.4, 0.02, Math.abs(zR + 0.3 - S.rr0)), carpet, 0, S.deck - hoodT - 0.03, (zR + 0.3 + S.rr0) / 2);
    { const y = S.sill + 0.3; P(body, plane(0.4, 0.13), M.tex('plate', plateTex()), 0, y, rZ(y) - 0.006, 0, PI); }
    rearLamps(S, body, parts, false, false, rZ, at);
  }

  // ---------------- cabine: soleiras, assoalho, portas
  const doorBot = S.sill + 0.11;
  const rocker = [[zRS, S.sill], [zFW, S.sill], [zFW, doorBot], [zRS, doorBot]];
  for (const s of sides) paintMesh(body, extrude(key(S, 'rock' + s), rocker, s > 0 ? hw - 0.1 : -hw, s > 0 ? hw : -hw + 0.1, { bevel: 0.015, deform }), s ? paint : paint, parts);
  P(body, box(S.W - 0.1, 0.06, zFW - zRS), carpet, 0, S.sill + 0.06, (zFW + zRS) / 2);
  if (S.doors < 4 && zRS < S.zB - 0.02) {
    const q = [[zRS, doorBot - 0.01], [S.zB - 0.006, doorBot - 0.01], [S.zB - 0.006, S.belt], [zRS, S.belt]];
    for (const s of sides) paintMesh(body, extrude(key(S, 'quarter' + s), q, s > 0 ? hw - 0.07 : -hw, s > 0 ? hw : -hw + 0.07, { bevel: 0.014, deform }), paint, parts);
  }
  P(body, box(S.W - 0.2, 0.02, S.L - 0.5), trim, 0, S.sill + 0.005, 0).castShadow = false;
  // caixas de roda (bloqueiam a visão através do arco)
  for (const z of [fz, rz]) P(body, cyl(ar - 0.01, ar - 0.01, S.W - 2 * S.ww - 0.28, 16), trim, 0, acy, z, 0, 0, PI / 2).castShadow = false;

  // janelas laterais: contornos
  const winFront = (s) => {
    const pts = [[S.zB + 0.045, S.belt + 0.02], [zFW - 0.09, S.belt + 0.02]];
    for (let i = 0; i <= 6; i++) { const z = lerp(zFW - 0.09, S.zB + 0.045, i / 6); pts.push([z, Math.min(gTop(z + 0.06) - 0.05, gTop(z) - 0.05)]); }
    return pts;
  };
  const winRange = (z0, z1) => {
    const pts = [[z0, S.belt + 0.02], [z1, S.belt + 0.02]];
    for (let i = 0; i <= 6; i++) { const z = lerp(z1, z0, i / 6); pts.push([z, gTop(z) - 0.05 - (z < S.rr1 || z > S.ws1 ? 0.025 : 0)]); }
    return pts;
  };
  const windows = [];
  const doorDefs = [];
  if (S.doors >= 2) for (const s of sides) doorDefs.push({ s, z0: S.zB, z1: zFW, win: winFront(s), front: true });
  if (S.doors >= 4) for (const s of sides) {
    if (S.slide && s < 0) doorDefs.push({ s, z0: zRS, z1: S.zB, win: winRange(zRS + 0.05, S.zB - 0.05), slide: true });
    else doorDefs.push({ s, z0: zRS, z1: S.zB, win: winRange(zRS + 0.05, S.zB - 0.05) });
  }
  // vidros fixos traseiros (hatch/suv/van)
  const fixedWins = [];
  const qz1 = S.doors >= 4 ? zRS - 0.05 : S.zB - 0.05;
  if (qz1 - (S.rr0 + 0.08) > 0.18 && !S.bed) fixedWins.push(winRange(S.rr0 + 0.08 + (S.tailgate ? 0.02 : 0.12), qz1));
  // laterais da estufa: painel pintado com furos nas janelas (vira as colunas A/B/C)
  const outline = [];
  for (let i = 0; i <= 24; i++) { const z = lerp(S.ws0 - 0.01, S.rr0 + 0.01, i / 24); outline.push([z, gTop(z)]); }
  const frame = [[S.rr0 + 0.01, S.belt - 0.005], [S.ws0 - 0.01, S.belt - 0.005], ...outline];
  for (const s of sides) {
    const holes = [...doorDefs.filter(d => d.s === s).map(d => d.win), ...fixedWins];
    const map = (z, y) => [s * (hwG(y) + 0.004), y, z];
    const mapIn = (z, y) => [s * (hwG(y) - 0.012), y, z];
    P(body, panelHoles(key(S, 'gframe' + s), frame, holes, map, [s, 0, 0]), paint);
    noShadow(P(body, panelHoles(key(S, 'gframeIn' + s), frame, holes, mapIn, [-s, 0, 0]), dash));
    for (const w of fixedWins) P(body, panel(key(S, 'fw' + s + w[0][0]), w, (z, y) => [s * hwG(y), y, z]), M.glassDark());
    // contorno tubular (espessura das colunas e calha do teto)
    const tpts = outline.filter((_, i) => i % 2 === 0).map(([z, y]) => [s * hwG(y), y + 0.006, z]);
    P(body, tubeGeo(key(S, 'rail' + s), tpts, 0.026, 40, 6), paint);
    if (S.rails) P(body, tubeGeo(key(S, 'roofbar' + s), [[s * (hwG(S.roof) - 0.08), S.roof + 0.05, S.ws1 - 0.15], [s * (hwG(S.roof) - 0.08), S.roof + 0.07, (S.ws1 + S.rr1) / 2], [s * (hwG(S.roof) - 0.08), S.roof + 0.05, S.rr1 + 0.15]], 0.02, 12, 6), M.alloy());
    // coluna B escura
    const yb = gTop(S.zB);
    P(body, panel(key(S, 'bpil' + s), [[S.zB - 0.045, S.belt], [S.zB + 0.045, S.belt], [S.zB + 0.045, yb - 0.02], [S.zB - 0.045, yb - 0.02]], (z, y) => [s * (hwG(y) + 0.007), y, z], [s, 0, 0]), trim);
  }
  // para-brisa, teto, forro
  P(body, surface(key(S, 'wshield'), 8, 4, (u, v, o) => { const z = lerp(S.ws0, S.ws1, v); const y = gTop(z); const x = (2 * u - 1); o.set(x * hwG(y) * 0.995, y, z + 0.05 * (1 - x * x) * (1 - v * 0.6)); }), glass);
  if (!S.tailgate) P(body, surface(key(S, 'rglass'), 8, 4, (u, v, o) => { const z = lerp(S.rr0, S.rr1, v); const y = gTop(z); const x = (2 * u - 1); o.set(x * hwG(y) * 0.995, y, z - 0.035 * (1 - x * x)); }), glass);
  const roofS = (dy, flip) => surface(key(S, 'roof' + dy + flip), 8, 10, (u, v, o) => { const z = lerp(S.ws1 + 0.02, S.rr1 - 0.02, v); const x = 2 * u - 1; o.set(x * (hwG(S.roof) + 0.012), gTop(z) + 0.012 + 0.035 * (1 - x * x) + dy, z); }, { flip });
  paintMesh(body, roofS(0, false), paint, parts);
  noShadow(P(body, roofS(-0.04, true), M.fabric('#bdb8ae')));
  // fechamento do teto sobre o para-brisa/vidro traseiro (faixas pintadas)
  P(body, surface(key(S, 'roofF'), 8, 1, (u, v, o) => { const x = 2 * u - 1; const z = S.ws1 + 0.02 + v * 0.06; o.set(x * hwG(S.roof) * 1.0, gTop(z) + 0.012 + 0.035 * (1 - x * x) * (1 - v) + 0.002, z); }, { flip: true }), paint);

  // portas
  doorDefs.forEach((d, i) => buildDoor(S, root, parts, d, i, { paint: S.police && !d.slide ? twoTone : paint, trim, chrome, intMat, dash, deform, hwG, doorBot }));
  if (S.police) for (const d of doorDefs.filter(d => d.front)) {
    const door = parts.doors.find(x => x.userData.def === d);
    const p = new THREE.Mesh(plane(0.9, 0.22), decalMat('pol', textTex('pol', 'POLÍCIA', { color: '#ffffff', font: 'bold 84px sans-serif' })));
    const zc = (d.z0 + d.z1) / 2, yc = (doorBot + S.belt) / 2;
    p.position.set(d.s * (hw * 1.035 + 0.006) - door.position.x, yc - door.position.y, zc - door.position.z);
    p.rotation.y = d.s * PI / 2;
    door.add(p);
  }

  // ---------------- frente: grade, faróis, setas, para-choque
  const gy = (S.sill + S.nose) / 2 + 0.02, gh = S.nose - S.sill - 0.24;
  P(body, rbox(S.W * 0.42, gh, 0.08, 0.025), M.trim(), 0, gy, fZ(gy) - 0.03);
  for (let i = 0; i < 4; i++) { const y = gy - gh / 2 + 0.03 + i * (gh - 0.06) / 3; P(body, box(S.W * 0.4, 0.012, 0.02), chrome, 0, y, fZ(y) - 0.01).castShadow = false; }
  P(body, rbox(S.W * 0.44, 0.02, 0.03, 0.008), chrome, 0, gy + gh / 2 + 0.01, fZ(gy + gh / 2) - 0.01);
  { const y = S.sill + 0.11; P(body, rbox(S.W * 0.62, 0.07, 0.06, 0.02), M.trim(), 0, y, fZ(y) - 0.03); }
  { const y = S.sill + 0.21; P(body, plane(0.4, 0.13), M.tex('plate', plateTex()), 0, y, fZ(y) + 0.008); }
  const head = part(root, 'lamp-head');
  const sigFL = [], sigFR = [];
  const hy = S.nose - 0.07;
  for (const s of sides) {
    const p = at(s * (hw - 0.27), hy, fZ(hy) - 0.04);
    P(head, rbox(0.32, 0.075, 0.06, 0.028), M.lamp('head0'), p.x, hy, p.z, -0.25, s * -0.2, 0);
    P(body, rbox(0.36, 0.1, 0.05, 0.03), M.trim(), p.x, hy, p.z - 0.02, -0.25, s * -0.2, 0);
    const q = at(s * (hw - 0.05), hy - 0.01, fZ(hy) - 0.14);
    (s > 0 ? sigFL : sigFR).push([q.x, hy - 0.01, q.z]);
  }
  head.children.forEach(c => { c.castShadow = false; });
  parts.lamps.head = mergePart(head).children[0] || head;
  parts.lamps.headGroup = head;
  // setas (frente + traseira) e lanternas são grupos com uma malha cada
  const sigs = { L: part(root, 'lamp-sigL'), R: part(root, 'lamp-sigR') };
  for (const [s, list] of [[1, sigFL], [-1, sigFR]]) {
    const g = sigs[s > 0 ? 'L' : 'R'];
    for (const [x, y, z] of list) P(g, rbox(0.06, 0.06, 0.16, 0.02), M.lamp('sig0'), x, y, z, 0, 0, 0);
    for (const [x, y, z] of parts._rearSig?.[s] || []) P(g, rbox(0.12, 0.05, 0.05, 0.015), M.lamp('sig0'), x, y, z);
    noShadow(mergePart(g));
  }
  parts.lamps.sigL = sigs.L.children[0]; parts.lamps.sigR = sigs.R.children[0];
  // espelhos nas portas dianteiras e maçanetas: dentro de buildDoor

  // ---------------- interior
  const seatY = S.sill + (S.kind === 'sports' ? 0.2 : S.kind === 'suv' || S.kind === 'pickup' || S.kind === 'van' ? 0.36 : 0.27);
  const dx = gw0 * 0.47;
  const zFs = S.kind === 'van' ? S.zB + 0.25 : S.zB + 0.33;
  const rows = [];
  rows.push(zFs);
  if (S.doors >= 4 || S.kind === 'hatch') rows.push(S.kind === 'hatch' ? zFs - 0.85 : zRS + 0.42);
  if (S.rows === 3) rows.push(zRS - 0.6);
  // painel
  const dashPts = [[S.ws0 + 0.02, S.sill + 0.12], [S.ws0 + 0.02, S.belt + 0.02], [S.ws0 - 0.16, S.belt + 0.07], [S.ws0 - 0.4, S.belt + 0.04], [S.ws0 - 0.47, S.belt - 0.1], [S.ws0 - 0.36, S.belt - 0.2], [S.ws0 - 0.2, S.sill + 0.12]];
  P(inside, extrude(key(S, 'dash'), dashPts, -gw0 + 0.02, gw0 - 0.02, { bevel: 0.025 }), dash);
  P(inside, plane(0.34, 0.12), M.emissiveTex('gauges', gaugeTex(), 0.9), dx, S.belt - 0.03, S.ws0 - 0.405, -0.35, 0, 0);
  P(inside, rbox(0.4, 0.05, 0.12, 0.02), dash, dx, S.belt + 0.04, S.ws0 - 0.38);
  P(inside, plane(0.22, 0.13), M.emissiveTex('screen', textTex('scr', '♪  12:34', { bg: '#0b1a2a', color: '#6fd3ff', font: 'bold 54px sans-serif', w: 256, h: 150 }), 0.8), 0, S.belt - 0.06, S.ws0 - 0.455, -0.2, 0, 0);
  P(inside, rbox(0.22, 0.25, 0.6, 0.04), dash, 0, S.sill + 0.22, zFs + 0.1);
  P(inside, cyl(0.012, 0.012, 0.14, 6), chrome, 0, S.sill + 0.4, zFs + 0.3, -0.3, 0, 0);
  P(inside, sphLike(), M.leather('#111'), 0, S.sill + 0.47, zFs + 0.32);
  // volante
  const steer = part(inside, 'steer', dx, S.belt - 0.03, S.ws0 - 0.58);
  steer.rotation.x = -0.42;
  const wheelG = new THREE.Group(); steer.add(wheelG); wheelG.name = 'wheel';
  P(wheelG, geo('swheel', () => new THREE.TorusGeometry(0.18, 0.02, 8, 28)), M.leather('#141414'));
  P(wheelG, cyl(0.05, 0.05, 0.05, 14), dash, 0, 0, 0, PI / 2);
  for (const a of [PI / 2 + 0.05, PI + 0.4, -0.4]) P(wheelG, box(0.16, 0.025, 0.015), dash, Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0, 0, 0, a);
  P(steer, cyl(0.025, 0.03, 0.4, 8), dash, 0, 0, 0.2, PI / 2);
  noShadow(mergePart(wheelG));
  parts.steer = wheelG;
  // bancos
  const leather = M.leather(S.interior);
  rows.forEach((z, r) => {
    const front = r === 0 && S.kind !== 'van' ? true : r === 0;
    if (front) for (const s of sides) seat(inside, s * dx, seatY, z, leather, intMat);
    else bench(inside, gw0 * 1.8, seatY, z, leather, intMat);
  });
  P(inside, box(S.W - 0.2, 0.03, zFW - zRS - 0.1), carpet, 0, S.sill + 0.1, (zFW + zRS) / 2);
  if (!S.tailgate && !S.bed) P(inside, box(gw0 * 1.9, 0.02, 0.35), dash, 0, S.belt + 0.02, S.rr0 + 0.2);
  P(inside, rbox(0.06, 0.02, 0.22, 0.008), M.trim(), 0, S.belt + 0.06, (S.ws0 + S.ws1) / 2 - 0.05); // retrovisor interno
  noShadow(mergePart(inside));
  parts.interior = inside;

  // ---------------- rodas
  const wl = [];
  for (const [z, steerK] of [[fz, 1], [rz, 0]]) for (const s of sides) wl.push({ x: s * (hw - S.ww / 2 - 0.05), y: S.wr, z, r: S.wr, w: S.ww, steer: steerK });
  parts.wheels = wheelSet(root, wl, { rimMat: S.kind === 'pickup' || S.kind === 'van' ? M.steel() : M.alloy(), style: S.kind === 'van' ? 'steel' : 'alloy' });

  // ---------------- extras
  for (const s of sides) P(body, cyl(0.004, 0.004, 0.55, 4), trim, s * 0.35, S.belt + 0.04, S.ws0 + 0.08, PI / 2 - 0.25, 0, s * 0.1).castShadow = false; // limpadores
  P(body, cyl(0.035, 0.04, 0.16, 10), chrome, -hw * 0.6, S.sill + 0.06, rZ(S.sill + 0.06) + 0.02, PI / 2); // escapamento
  if (S.police) policeBar(S, root, parts, gTop);
  if (S.taxi) {
    P(body, rbox(0.56, 0.16, 0.22, 0.04), M.emissiveTex('taxi', textTex('taxi', 'TÁXI', { bg: '#f4d33a', color: '#141414', font: 'bold 80px sans-serif', w: 256, h: 96 }), 0.6), 0, S.roof + 0.13, (S.ws1 + S.rr1) / 2);
    for (const s of sides) P(body, plane(1.6, 0.07), decalMat('check', ctex('checker', 256, 16, (g, w, h) => { for (let x = 0; x < w; x += 16) for (let y = 0; y < h; y += 8) { g.fillStyle = (x / 16 + y / 8) % 2 ? '#111' : '#fff'; g.fillRect(x, y, 16, 8); } })), s * (hw * 1.03 + 0.004), S.belt - 0.12, -0.1, 0, s * PI / 2);
  }

  const meta = carMeta(S, { dx, zRows: rows, seatY, zFW, zRS, gTop, steerAt: [dx, S.belt - 0.03, S.ws0 - 0.58] });
  // V7 (X2): vão do motor. zc = centro do motor (logo atrás do radiador), yb = base do motor (sob o capô, em
  // hoodAt - espessura), radZ/radBase/radTop = radiador e ventoinha na frente, bat = bateria na lateral.
  {
    const eng = engineOf('veh:' + S.kind, {});
    if (eng) {
      const Lg = ENGINE_LAYOUT[eng];
      const zRad = Math.min(zFW + 0.45 + Lg.D / 2 + 0.1, zF - 0.2);
      const zc = Math.min(zFW + 0.45, zRad - Lg.D / 2 - 0.1);
      // o piso do vão é a face de baixo do capô (carroceria sólida): o motor apoia nele e sobe acima da linha do
      // capô; a malha só aparece com o capô aberto, então não há conflito quando fechado.
      const floorAt = z => hoodAt(z) - hoodT;
      const yb = floorAt(zc) - 0.01;
      const radBase = floorAt(zRad) - 0.02, radTop = radBase + 0.2;
      meta.engineBay = { key: S.kind, engine: eng, zc, yb, hw: hw, radZ: zRad, radBase, radTop, batX: -hw * 0.62, batZ: zc - 0.05, batBase: floorAt(zc) - 0.02 };
    }
  }
  return { root, parts, meta, spec: S };
}

/** Malha pintada (registrada para amassados). */
function paintMesh(parent, g, m, parts) {
  const o = P(parent, g, m);
  parts.paintMeshes.push(o);
  return o;
}

/** Painel plano com furos (janelas). */
function panelHoles(k, outer, holes, map, dir) {
  return geo('ph:' + k, () => {
    const shape = new THREE.Shape(outer.map(([u, v]) => new THREE.Vector2(u, v)));
    for (const h of holes) shape.holes.push(new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, v))));
    const g = new THREE.ShapeGeometry(shape, 6);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const q = map(p.getX(i), p.getY(i)); p.setXYZ(i, q[0], q[1], q[2]); }
    g.computeVertexNormals();
    const n = g.attributes.normal;
    if (n.getX(0) * dir[0] < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); }
    return g;
  });
}

const sphLike = () => geo('knob', () => new THREE.SphereGeometry(0.03, 10, 8));

function buildDoor(S, root, parts, d, i, { paint, trim, chrome, intMat, dash, deform, hwG, doorBot }) {
  const hw = S.W / 2;
  const s = d.s;
  const hx = s * (hw - 0.04), hz = d.slide ? d.z1 : d.z1;
  const door = part(root, 'door' + i, hx, 0, hz);
  door.userData.def = d;
  door.userData.side = s;
  door.userData.slide = !!d.slide;
  door.userData.slideLen = (d.z1 - d.z0) * 0.95;
  const inner = new THREE.Group(); inner.position.set(-hx, 0, -hz); door.add(inner);
  const prof = [[d.z0 + 0.006, doorBot], [d.z1 - 0.006, doorBot], [d.z1 - 0.006, S.belt], [d.z0 + 0.006, S.belt]];
  const g = extrude(`${S.kind}:door${i}`, prof, s > 0 ? hw - 0.075 : -hw, s > 0 ? hw : -hw + 0.075, { bevel: 0.014, deform });
  const o = P(inner, g, paint); parts.paintMeshes.push(o);
  // painel interno, apoio de braço
  P(inner, box(0.02, S.belt - doorBot - 0.06, d.z1 - d.z0 - 0.08), dash, s * (hw - 0.09), (S.belt + doorBot) / 2, (d.z0 + d.z1) / 2).castShadow = false;
  P(inner, rbox(0.07, 0.04, (d.z1 - d.z0) * 0.5, 0.015), intMat, s * (hw - 0.12), doorBot + (S.belt - doorBot) * 0.55, (d.z0 + d.z1) / 2).castShadow = false;
  // vidro
  P(inner, panel(`${S.kind}:dwin${i}`, d.win, (z, y) => [s * (hwG(y) + 0.0), y, z]), M.glass());
  // friso, maçaneta
  P(inner, box(0.012, 0.012, d.z1 - d.z0 - 0.02), chrome, s * (hw * 0.975 + 0.008), S.belt + 0.003, (d.z0 + d.z1) / 2).castShadow = false;
  P(inner, rbox(0.03, 0.03, 0.14, 0.012), chrome, s * (hw * 1.03 + 0.012), doorBot + (S.belt - doorBot) * 0.78, d.z0 + 0.16);
  if (d.front) {
    const mz = d.z1 - 0.12, my = S.belt + 0.08;
    P(inner, rbox(0.12, 0.11, 0.17, 0.04), paint, s * (hw + 0.1), my, mz);
    P(inner, plane(0.13, 0.09), M.mirror(), s * (hw + 0.1), my, mz - 0.087, 0, PI, 0);
    P(inner, box(0.1, 0.03, 0.05), trim, s * (hw + 0.03), my - 0.02, mz + 0.02);
  }
  mergePart(door);
  parts.doors.push(door);
}

function seat(g, x, y, z, leather, fabric) {
  P(g, rbox(0.5, 0.13, 0.5, 0.05), leather, x, y - 0.03, z);
  P(g, rbox(0.38, 0.06, 0.4, 0.03), fabric, x, y + 0.035, z + 0.02);
  const b = P(g, rbox(0.5, 0.64, 0.13, 0.05), leather, x, y + 0.31, z - 0.27, -0.2, 0, 0);
  P(g, rbox(0.38, 0.5, 0.05, 0.02), fabric, x, y + 0.3, z - 0.21, -0.2, 0, 0);
  P(g, rbox(0.26, 0.17, 0.09, 0.04), leather, x, y + 0.72, z - 0.37, -0.15, 0, 0);
  return b;
}
function bench(g, w, y, z, leather, fabric) {
  P(g, rbox(w, 0.14, 0.52, 0.05), leather, 0, y - 0.03, z);
  P(g, rbox(w, 0.6, 0.13, 0.05), leather, 0, y + 0.3, z - 0.28, -0.18, 0, 0);
  for (const x of [-w / 3, 0, w / 3]) P(g, rbox(0.24, 0.15, 0.08, 0.03), leather, x, y + 0.66, z - 0.36, -0.15, 0, 0);
}

/** Lanternas traseiras (tail/brake/rev) e setas traseiras (guardadas para o grupo das setas). */
function rearLamps(S, parent, parts, onTailgate, high, rZ, at) {
  const hw = S.W / 2;
  const y = high ? S.belt - 0.14 : (onTailgate ? S.belt - 0.1 : S.deck - 0.13);
  const tail = part(parent, 'lamp-tail'), rev = part(parent, 'lamp-rev');
  parts._rearSig = { 1: [], [-1]: [] };
  for (const s of [1, -1]) {
    if (high) {
      const p = at(s * (hw - 0.07), y - 0.1, rZ(y - 0.1));
      P(tail, rbox(0.07, 0.32, 0.05, 0.02), M.lamp('tail0'), p.x, y - 0.1, p.z + 0.01);
      parts._rearSig[s].push([p.x, y + 0.1, p.z + 0.01]);
      P(rev, rbox(0.06, 0.05, 0.04, 0.015), M.lamp('rev0'), p.x, y - 0.3, p.z + 0.01);
    } else {
      const p = at(s * (hw - 0.25), y, rZ(y) + 0.015);
      P(tail, rbox(0.4, 0.09, 0.05, 0.03), M.lamp('tail0'), p.x, y, p.z, 0, s * 0.15, 0);
      const q = at(s * (hw - 0.09), y - 0.075, rZ(y - 0.075) + 0.02);
      parts._rearSig[s].push([q.x, y - 0.075, q.z]);
      const r = at(s * (hw - 0.52), y - 0.02, rZ(y - 0.02) + 0.015);
      P(rev, rbox(0.1, 0.05, 0.04, 0.015), M.lamp('rev0'), r.x, y - 0.02, r.z);
    }
  }
  if (onTailgate) P(tail, rbox(0.3, 0.03, 0.03, 0.01), M.lamp('tail0'), 0, S.roof - 0.05, S.rr1 - 0.04);
  else if (!high) P(tail, rbox(0.3, 0.03, 0.03, 0.01), M.lamp('tail0'), 0, S.roof - 0.03, S.rr1 - 0.05);
  noShadow(mergePart(tail)); noShadow(mergePart(rev));
  parts.lamps.tail = tail.children[0]; parts.lamps.rev = rev.children[0];
}

/** z da superfície do polígono (z, y) na altura y: dir 1 = maior z (frente), -1 = menor (traseira). */
function surfZ(poly, y, dir) {
  let best = null;
  for (let i = 0; i < poly.length; i++) {
    const [z0, y0] = poly[i], [z1, y1] = poly[(i + 1) % poly.length];
    if ((y - y0) * (y - y1) > 0 || y0 === y1) continue;
    const z = z0 + (z1 - z0) * (y - y0) / (y1 - y0);
    if (best === null || (dir > 0 ? z > best : z < best)) best = z;
  }
  return best ?? 0;
}

function policeBar(S, root, parts, gTop) {
  const z = (S.ws1 + S.rr1) / 2 + 0.15, y = S.roof + 0.06;
  const base = new THREE.Group(); root.add(base);
  P(base, rbox(1.15, 0.06, 0.28, 0.02), M.trim(), 0, y, z);
  const r = part(root, 'beaconR'), b = part(root, 'beaconB');
  P(r, rbox(0.5, 0.09, 0.24, 0.04), M.lamp('red0'), 0.29, y + 0.07, z);
  P(b, rbox(0.5, 0.09, 0.24, 0.04), M.lamp('blue0'), -0.29, y + 0.07, z);
  noShadow(r); noShadow(b);
  parts.lamps.beaconR = r.children[0]; parts.lamps.beaconB = b.children[0];
}

/** Assentos, saídas, câmera, física e posições de luz do carro. */
function carMeta(S, { dx, zRows, seatY, zFW, zRS: zRS0, gTop = null, steerAt = null }) {
  const hw = S.W / 2;
  const seats = [];
  const doorOf = (row, s) => (S.doors >= 4 ? (row === 0 ? (s > 0 ? 0 : 1) : (s > 0 ? 2 : 3)) : (s > 0 ? 0 : 1));
  zRows.forEach((z, r) => {
    const cols = r === 0 ? [1, -1] : [1, 0, -1];
    // V5 (3): headY = forro do teto acima de onde a cabeça fica (um pouco atrás do assento); grip = volante do motorista
    const headY = gTop ? Math.min(gTop(z - 0.45), gTop(z - 0.3), gTop(z - 0.15), gTop(z - 0.05)) - 0.06 : undefined;
    for (const s of cols) seats.push({ pos: [s * dx * (r === 0 ? 1 : 1.05), seatY, z - 0.05], pose: r === 0 && s > 0 ? 'drive' : 'sit', door: s === 0 ? doorOf(r, 1) : doorOf(r, s), exit: [s >= 0 ? hw + 0.7 : -hw - 0.7, 0, z], label: r === 0 ? (s > 0 ? 'Motorista' : 'Carona') : (s > 0 ? 'Traseiro esq.' : s < 0 ? 'Traseiro dir.' : 'Traseiro meio'), headY, grip: r === 0 && s > 0 && steerAt ? steerAt : undefined });
  });
  // caçamba da picape: dá para ir sentado lá atrás (e a carga aparece no assoalho)
  const zF = S.L / 2, zR = -S.L / 2, zRS = zRS0 ?? -S.L / 2;
  let cargo = null;
  // V8 (2.3d): colisor ESCALONADO (antes uma caixa única na altura do teto): capô baixo, teto só sobre a cabine e tampa do porta-malas.
  // Os topos ficam ~7 cm ABAIXO da superfície visível — quem está em cima (pés na malha) nunca "entra" na caixa e não é expulso
  // (manager._follow ignora quem tem os pés a menos de 10 cm do topo). A pé: o pulo agarra capô/porta-malas (actions/movement.js ledgeTop).
  const hwB = hw * 0.98, hoodTop = S.hood - 0.07, roofTop = S.roof - 0.08, deckTop = S.deck - 0.07;
  const stairs = zBack => [[0, (zF + S.ws0) / 2, hwB, (zF - S.ws0) / 2, 0.15, hoodTop], [0, (S.ws0 + zBack) / 2, hwB, (S.ws0 - zBack) / 2, 0.15, roofTop]];
  const boxes = stairs(zR);
  if (!S.bed && S.rr0 - zR >= 0.3) { boxes.length = 0; boxes.push(...stairs(S.rr0), [0, (S.rr0 + zR) / 2, hwB, (S.rr0 - zR) / 2, 0.15, deckTop]); }
  if (S.bed) {
    const floorY = S.sill + 0.28, zb0 = zR + 0.12, zb1 = zRS - 0.16;
    cargo = { x0: -hw + 0.14, x1: hw - 0.14, z0: zb0, z1: zb1, y: floorY + 0.02, h: 0.9 };
    for (const [x, zz] of [[0.42, (zb0 + zb1) / 2 + 0.35], [-0.42, (zb0 + zb1) / 2 + 0.35], [0.42, (zb0 + zb1) / 2 - 0.45], [-0.42, (zb0 + zb1) / 2 - 0.45]]) seats.push({ pos: [x, floorY + 0.02, zz], pose: 'sit_floor', scale: 0.62, label: 'Caçamba', exit: [x > 0 ? hw + 0.7 : -hw - 0.7, 0, zz], cargoSeat: true });
    boxes.length = 0;
    boxes.push(...stairs(zRS), [hw - 0.03, (zRS + zR) / 2, 0.04, (zRS - zR) / 2, 0.15, S.belt], [-hw + 0.03, (zRS + zR) / 2, 0.04, (zRS - zR) / 2, 0.15, S.belt], [0, (zRS + zR) / 2, hw, (zRS - zR) / 2, 0.15, floorY - 0.03], [0, zR + 0.03, hw, 0.04, 0.15, S.belt, 'closed']);
  }
  const big = S.kind === 'suv' || S.kind === 'pickup' || S.kind === 'van';
  const doorLabels = S.doors >= 4 ? ['porta do motorista', 'porta do carona', 'porta traseira esq.', S.slide ? 'porta lateral' : 'porta traseira dir.'] : ['porta do motorista', 'porta do carona'];
  return {
    type: 'car', seats, doorLabels, trunkLabel: S.bed ? 'tampa da caçamba' : S.tailgate ? 'tampa traseira' : 'porta-malas',
    size: [S.W, S.roof + 0.1, S.L],
    wheelbase: S.wb, wheelR: S.wr,
    headlight: [0, S.nose - 0.06, S.L / 2 + 0.05],
    smoke: [0, S.hood, S.L / 2 - 0.6],
    exhaust: [-hw * 0.6, S.sill + 0.08, -S.L / 2 - 0.05],
    cam: { dist: 6 + S.L * 0.4, height: 1.6 + S.roof * 0.4 },
    phys: S.kind === 'sports' ? { maxSpeed: 68, accel: 9.5, brake: 14, grip: 9, steer: 0.55, mass: 1350, drift: 0.85 }
      : big ? { maxSpeed: 48, accel: 5.2, brake: 10, grip: 6.5, steer: 0.52, mass: 2100, drift: 0.7 }
        : S.police ? { maxSpeed: 60, accel: 7.8, brake: 12, grip: 8, steer: 0.55, mass: 1600, drift: 0.8 }
          : { maxSpeed: 52, accel: 6.5, brake: 11, grip: 7.5, steer: 0.56, mass: 1400, drift: 0.75 },
    fuel: big ? 80 : S.kind === 'hatch' ? 45 : 55,
    hp: big ? 160 : 120,
    siren: !!S.police,
    sound: { sedan: 'car4', hatch: 'car3', sports: 'sport', suv: 'v6', pickup: 'diesel4', van: 'diesel4', police: 'v6', taxi: 'car4' }[S.kind] || 'car4',
    horn: { sports: 'car-hi', suv: 'car-lo', pickup: 'car-lo', van: 'car-lo', hatch: 'compact' }[S.kind] || 'car',
    key: true, lights: true, signals: true, gears: S.kind === 'sports' ? 6 : 5,
    boxes, cargo, trunkSlots: S.kind === 'van' ? 24 : big ? 16 : S.kind === 'hatch' ? 8 : 12, noLid: false,
    // V7 (41): área de carga do porta-malas (sedã/esportivo: assoalho sobre o deck; hatch/SUV/van: assoalho da tampa).
    // Só aparece com a tampa aberta (manager: rt.cargo.group.visible = trunkA > 0.2).
    trunkCargo: S.bed ? null : S.tailgate
      ? { x0: -hw + 0.12, x1: hw - 0.12, z0: zR + 0.14, z1: Math.min(zRS - 0.06, zR + 1.9), y: S.sill + 0.32, h: S.belt + 0.25 - S.sill - 0.32 }
      : { x0: -hw + 0.16, x1: hw - 0.16, z0: zR + 0.1, z1: S.rr0 - 0.04, y: S.deck + 0.01, h: 0.3 },
    boardTime: big ? 1.3 : 1.1, boardAnim: 'enter_car', exitAnim: 'exit_car',
  };
}
