// V8 (J-C, Fase 7) — Torre de Tóquio: treliça cônica de verdade (nunca cubos empilhados). Quatro pernas que se curvam para
// dentro, painéis em X em cada face, anéis horizontais, faixas laranja-internacional e branco, deque principal (dois andares)
// e deque superior, antena com luzes de aviação piscando e uma "Foot Town" (prédio baixo) entre as pernas.
// Desempenho: tudo é geometria fundida com cor por vértice (uma malha para a estrutura, uma para o que brilha, duas para as
// luzes de aviação) = 4 desenhos por torre, sem sombra. O brilho do dia/noite e o pisca ficam em materiais COMPARTILHADOS
// atualizados por um setInterval (nenhum programa novo, nada por quadro). Registrada como 'tokyo-tower' e 'pack:tokyo-tower'.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { mat } from './kit3d.js';
import { Acc } from './jcGeo.js';

const ORANGE = '#e0491b', WHITE = '#f3efe6', STEEL = '#8d8f93', GLASS = '#26323f';

registerFootprints({ 'tokyo-tower': [29, 29, 0, 'Torre de Tóquio', 'none'] });

// ---- luzes: um temporizador para o brilho de noite/dia e o pisca (materiais compartilhados, escritos só quando mudam)
const GLOW_MATS = new Set(), BEACON = [], STROBE = [];
let timer = 0, phase = 0, lastK = -1;
function tick() {
  phase++;
  const d = globalThis.vtt?.environment?.daylight, day = typeof d === 'number' ? Math.min(1, Math.max(0, d)) : 0;
  const k = 3.4 - 2.7 * day * day * (3 - 2 * day); // noite 3,4 … dia 0,7
  if (Math.abs(k - lastK) > 0.03) { lastK = k; for (const m of GLOW_MATS) m.color.setScalar(m.userData.base * k / 3.4); }
  const on = phase % 4 < 2; // ~1,6 s por ciclo (400 ms por passo)
  for (const m of BEACON) m.color.copy(m.userData.base).multiplyScalar(on ? 5.5 : 0.35);
  for (const m of STROBE) m.color.copy(m.userData.base).multiplyScalar(phase % 8 < 2 ? 6 : 0.4);
}
function ensureTimer() { if (!timer && typeof setInterval === 'function') { timer = setInterval(tick, 400); timer?.unref?.(); } }
const glowMat = (key, base = 3.4) => mat('ttglow' + key, () => { ensureTimer(); const m = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(base, base, base) }); m.userData.base = base; GLOW_MATS.add(m); return m; });
const beaconMat = (key, col, list) => mat('ttbc' + key, () => { ensureTimer(); const m = new THREE.MeshBasicMaterial({ color: col }); m.userData.base = new THREE.Color(col); m.color.multiplyScalar(5.5); list.push(m); return m; });
const bodyMat = () => mat('ttbody', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 }));

/** Meia-largura da torre na altura y (curva côncava: larga na base, fina no topo). */
const halfW = (y, H, yTop) => { const t = Math.min(1, y / yTop); return 0.013 * H + (0.12 * H - 0.013 * H) * Math.pow(1 - t, 1.35); };

const N_PAN = 20, MAIN_AT = 12; // 20 painéis até o deque superior; o deque principal fica no painel 12 (0,6 da treliça = 0,45 da altura)
const BAND = ['o', 'o', 'w', 'w', 'o', 'o', 'w', 'w', 'o', 'o', 'w', 'w', 'o', 'o', 'w', 'w', 'o', 'o', 'w', 'w'];
const bandCol = i => (BAND[i] === 'o' ? ORANGE : WHITE);

function buildTower(H) {
  const yTop = 0.75 * H, yMain = yTop * MAIN_AT / N_PAN;
  const S = new Acc(), G = new Acc(), RB = new Acc(), WB = new Acc();
  const ys = [], ws = [];
  for (let i = 0; i <= N_PAN; i++) { ys.push(yTop * i / N_PAN); ws.push(halfW(ys[i], H, yTop)); }
  const rP = 0.0034 * H, rD = 0.0017 * H, rR = 0.0022 * H;
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const at = (k, i, o = 0) => [C[k][0] * (ws[i] + o), ys[i], C[k][1] * (ws[i] + o)];
  for (let i = 0; i < N_PAN; i++) {
    const col = bandCol(i);
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      S.rod(at(k, i), at(k, i + 1), rP, col);                       // montante do canto (curvo, em 20 trechos)
      S.rod(at(k, i), at(k2, i + 1), rD, col);                      // diagonais em X de cada face
      S.rod(at(k2, i), at(k, i + 1), rD, col);
      if (i % 2 === 0 && i < MAIN_AT) S.rod([(at(k, i)[0] + at(k2, i + 1)[0]) / 2, (ys[i] + ys[i + 1]) / 2, (at(k, i)[2] + at(k2, i + 1)[2]) / 2], [(at(k, i + 1)[0] + at(k2, i)[0]) / 2, (ys[i] + ys[i + 1]) / 2, (at(k, i + 1)[2] + at(k2, i)[2]) / 2], rD * 0.8, col); // travessa no cruzamento do X (painéis de baixo)
    }
  }
  for (let i = 0; i <= N_PAN; i++) for (let k = 0; k < 4; k++) S.rod(at(k, i), at((k + 1) % 4, i), rR, bandCol(Math.min(i, N_PAN - 1)));
  // brilho laranja ao longo dos quatro montantes (iluminação da torre à noite)
  for (let i = 0; i < N_PAN; i++) for (let k = 0; k < 4; k++) G.rod(at(k, i, rP * 1.1), at(k, i + 1, rP * 1.1), rP * 0.42, '#ff9a3a');

  // ---- deque principal: dois andares (faixa laranja com janelas acesas e andar branco acima), laje e beiral
  const wm = ws[MAIN_AT], hwM = wm * 1.55, hM = 0.026 * H;
  S.box(0, yMain, 0, hwM * 2, hM, hwM * 2, ORANGE);
  S.box(0, yMain + hM * 0.5 + hM * 0.34, 0, hwM * 1.84, hM * 0.68, hwM * 1.84, WHITE);
  S.box(0, yMain + hM * 0.5 + hM * 0.68 + 0.004 * H, 0, hwM * 2.1, 0.008 * H, hwM * 2.1, STEEL);   // laje do teto
  S.box(0, yMain - hM * 0.5 - 0.004 * H, 0, hwM * 1.7, 0.008 * H, hwM * 1.7, STEEL);              // piso inferior
  const wy = yMain, wh = hM * 0.52;
  for (const [sx, sz, ax] of [[0, 1, 0], [0, -1, 0], [1, 0, 1], [-1, 0, 1]]) { // faixa de janelas nas quatro faces do deque principal
    const off = hwM + 0.0012 * H;
    G.box(sx * off, wy, sz * off, ax ? 0.002 * H : hwM * 1.8, wh, ax ? hwM * 1.8 : 0.002 * H, '#ffe3a3');
    G.box(sx * (hwM * 0.92 + 0.0012 * H), yMain + hM * 0.5 + hM * 0.34, sz * (hwM * 0.92 + 0.0012 * H), ax ? 0.002 * H : hwM * 1.5, hM * 0.36, ax ? hwM * 1.5 : 0.002 * H, '#cfe6ff');
  }
  // ---- deque superior (menor) e mastro
  const wt = ws[N_PAN], hwT = Math.max(wt * 1.9, 0.02 * H), hT = 0.02 * H;
  S.box(0, yTop, 0, hwT * 2, hT, hwT * 2, ORANGE);
  S.box(0, yTop + hT * 0.5 + 0.005 * H, 0, hwT * 2.15, 0.01 * H, hwT * 2.15, STEEL);
  for (const [sx, sz, ax] of [[0, 1, 0], [0, -1, 0], [1, 0, 1], [-1, 0, 1]]) {
    const off = hwT + 0.0012 * H;
    G.box(sx * off, yTop, sz * off, ax ? 0.002 * H : hwT * 1.7, hT * 0.5, ax ? hwT * 1.7 : 0.002 * H, '#ffe3a3');
  }
  const yM0 = yTop + hT * 0.5 + 0.01 * H, mastH = 0.9 * H - yM0, nSeg = 10;
  for (let s = 0; s < nSeg; s++) { // mastro em faixas vermelha e branca, afinando para cima
    const y0 = yM0 + mastH * s / nSeg, y1 = yM0 + mastH * (s + 1) / nSeg, r0 = 0.0042 * H * (1 - 0.55 * s / nSeg), r1 = 0.0042 * H * (1 - 0.55 * (s + 1) / nSeg);
    S.rod([0, y0, 0], [0, y1, 0], (r0 + r1) / 2, s % 2 ? WHITE : '#d6281d');
  }
  S.rod([0, 0.9 * H - 0.001 * H, 0], [0, H, 0], 0.0013 * H, '#c9ccd1'); // agulha final
  S.box(0, yM0 + mastH * 0.5, 0, 0.012 * H, 0.0025 * H, 0.012 * H, STEEL);   // plataforma de antenas no meio do mastro
  for (const sx of [-1, 1]) S.rod([sx * 0.003 * H, yM0 + mastH * 0.45, 0], [sx * 0.003 * H, yM0 + mastH * 0.8, 0], 0.0006 * H, '#aeb2b8'); // pratos finos
  // ---- Foot Town: prédio baixo de 3 andares entre as pernas, base da torre
  const hF = 0.05 * H, wF = ws[0] * 0.66;
  S.box(0, hF / 2, 0, wF * 2, hF, wF * 2, '#dedbd2');
  S.box(0, hF + 0.004 * H, 0, wF * 2.1, 0.008 * H, wF * 2.1, STEEL);
  for (const [sx, sz, ax] of [[0, 1, 0], [0, -1, 0], [1, 0, 1], [-1, 0, 1]]) {
    for (let f = 0; f < 3; f++) G.box(sx * (wF + 0.0008 * H), hF * (0.2 + 0.3 * f), sz * (wF + 0.0008 * H), ax ? 0.0015 * H : wF * 1.7, hF * 0.14, ax ? wF * 1.7 : 0.0015 * H, '#ffe9bd');
  }
  // base: quatro sapatas de concreto
  for (let k = 0; k < 4; k++) S.box(C[k][0] * ws[0], 0.008 * H, C[k][1] * ws[0], 0.02 * H, 0.016 * H, 0.02 * H, '#6b6d72');
  // ---- luzes de aviação: vermelha no alto (pisca), estroboscópica branca nos cantos do deque principal e no meio do mastro
  RB.box(0, H + 0.003 * H, 0, 0.007 * H, 0.007 * H, 0.007 * H, '#ff2a1d');
  RB.box(0, yM0 + mastH * 0.5 + 0.004 * H, 0, 0.006 * H, 0.006 * H, 0.006 * H, '#ff2a1d');
  for (const [sx, sz] of C) WB.box(sx * hwM * 1.05, yMain + hM * 0.5 + hM * 0.68 + 0.011 * H, sz * hwM * 1.05, 0.006 * H, 0.006 * H, 0.006 * H, '#ffffff');
  return { S, G, RB, WB };
}

const CACHE = new Map();
function geometries(H) {
  const key = Math.round(H);
  let g = CACHE.get(key);
  if (!g) {
    const { S, G, RB, WB } = buildTower(key);
    g = { S: S.geometry(), G: G.geometry(), RB: RB.geometry(), WB: WB.geometry(), tris: S.tris + G.tris + RB.tris + WB.tris };
    for (const q of [g.S, g.G, g.RB, g.WB]) q.userData.shared = true;
    CACHE.set(key, g);
  }
  return g;
}

const DEF = {
  label: 'Torre de Tóquio', category: 'Tóquio', icon: '🗼', collider: 'none', defaults: { h: 120 },
  build: p => {
    const H = Math.min(300, Math.max(60, Math.round(+p.h || 120)));
    const g = new THREE.Group();
    const G = geometries(H);
    const mk = (geom, m) => { const o = new THREE.Mesh(geom, m); o.castShadow = false; o.receiveShadow = false; o.userData.noAO = true; g.add(o); return o; };
    mk(G.S, bodyMat());
    mk(G.G, glowMat('a'));
    mk(G.RB, beaconMat('red', '#ff2a1d', BEACON));
    mk(G.WB, beaconMat('white', '#ffffff', STROBE));
    return { object: g };
  },
};
registerPrimitive('tokyo-tower', DEF);
registerPrimitive('pack:tokyo-tower', { ...DEF, hidden: true });
export const redBeacon = () => beaconMat('red', '#ff2a1d', BEACON); // luz de aviação vermelha compartilhada (também nos arranha-céus de vidro)
export { buildTower };
