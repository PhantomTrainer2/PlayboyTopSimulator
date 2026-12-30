// V7 (U, 2; U3 marco 1): arranha-céu cyberpunk barato — uma primitiva ('cyber-tower') que monta o prédio com poucas malhas
// e já as funde por material (finishStatic → mergeStatic): corpo com janelas de um ATLAS emissivo compartilhado, faixas de
// neon por cor compartilhada, recuos/torres gêmeas/agulha, helipad ou antena com farol, e variante "destruído".
// V7 (U3): UM material para a pele do prédio. O atlas tem a área de janelas (metade esquerda) e a área de letreiros e LED
// (metade direita); a aço e a fuligem usam a célula escura do próprio atlas. Assim letreiro, LED, aço e fuligem são fundidos
// com a pele: um draw call por prédio em vez de ~10. Cada janela é um quad com UV de UMA célula (sem repetição de textura,
// então nada vaza para a área de letreiros). Nenhum shader novo: os materiais são criados e pré-aquecidos com o objeto.
import * as THREE from 'three';
import { registerPrimitive, getPrimitive } from '../engine/primitives.js';
import { PI, geo, mat, glow, M, grp, ctex, rng, cyl, finishStatic } from './kit3d.js';
import './themeFootprints.js';
import { registerFootprints } from '../engine/generators.js'; // V8 (J-C): pegada da megaestrutura

const NEON = ['#ff2fb0', '#00e5ff', '#b6ff00', '#ffd23f', '#9b5cff', '#ff4d4d', '#2bffb8'];
const NEON_HI = ['#ff2fb0', '#00e5ff', '#ff7a1a', '#b6ff00', '#9b5cff', '#ffd23f'];
// W4 (cyber, item 2): a célula do atlas é UMA janela de ~1,6 m (antes 3,2 m = "cubo mágico"), com laje no alto e peitoril embaixo
const FLOOR_H = 3.4, WIN_W = 1.6; // metros por andar da torre e por coluna de janela
const FACADE_FH = 3.0;            // W4 (cyber, item 2): andar dos prédios de lote (themeCity.js: níveis a cada 3 m)
export const SKIN_Z = 0.2;        // W4 (cyber, item 2): face da pele da fachada à frente da parede (parede mais grossa: 0,15 m)
const SLAB = 0.125, SPAN = 0.3;   // W4 (cyber, item 2): fração da célula: laje no alto e peitoril embaixo (o vidro fica no meio)
// atlas V7 (U3): 2048×1024. Janelas em x∈[0,1024) (16×16 células de 64 px); letreiros e LED em colunas de 128 px.
const AW = 2048, AH = 1024, WIN_PX = 1024, SLOT_PX = 128, SIGN_SLOTS = 6, LED_SLOTS = 2;
const SIGN_WORDS = ['電脳', 'ネオン', 'ホテル', '薬局', '医療', '武器', '夜', 'NEO', 'CYBER', 'HOTEL', 'ARMAS', '24H'];
const DARK = [15.5 / 32, 1 - 15.5 / 16]; // centro da célula preta (coluna 15, linha 15): aço, fuligem e topo

function signSlot(c, x0, s) {
  const word = SIGN_WORDS[(s * 2 + 1) % SIGN_WORDS.length], color = NEON_HI[s % NEON_HI.length];
  const chars = [...word], W = SLOT_PX, H = AH;
  c.save(); c.beginPath(); c.rect(x0, 0, W, H); c.clip();
  c.fillStyle = '#05060a'; c.fillRect(x0, 0, W, H);
  c.font = `bold ${Math.floor(Math.min(W * 0.8, H / (chars.length + 0.6)))}px "Yu Gothic", "Segoe UI", sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.shadowColor = color; c.shadowBlur = 24; c.fillStyle = '#ffffff'; c.strokeStyle = color; c.lineWidth = 8;
  chars.forEach((ch, k) => { const y = H * (k + 0.6) / (chars.length + 0.6); c.strokeText(ch, x0 + W / 2, y); c.fillText(ch, x0 + W / 2, y); });
  c.shadowBlur = 0; c.lineWidth = 10; c.strokeRect(x0 + 6, 6, W - 12, H - 12);
  c.restore();
}
function ledSlot(c, x0, color) {
  c.fillStyle = '#06070b'; c.fillRect(x0, 0, SLOT_PX, AH);
  for (let y = 0; y < AH; y += 16) for (let x = 0; x < SLOT_PX; x += 16) {
    c.globalAlpha = 0.35 + ((x * 7 + y * 13) % 5) / 8; c.fillStyle = color; c.fillRect(x0 + x + 4, y + 4, 8, 8);
  }
  c.globalAlpha = 1;
}

// W4 (cyber, item 2): atlas em DUAS texturas de mesmo desenho: albedo (vidro escuro azulado, laje e montantes de concreto: é o que se
// vê de dia) e emissivo (preto, só com os vidros acesos, letreiros e LED). O brilho vem de UM emissiveIntensity compartilhado que o
// relógio do dia atualiza (sem recompilar shader). 'hi' = ~12% dos vidros em brilho cheio; o resto fica a ~1/3: de dia (intensidade
// baixa) só os 'hi' aparecem, à noite todos acendem em tons quentes/frios variados e alguns neon.
// V8 (J-C, A5): ~30% das janelas acesas (branco frio e âmbar; só de vez em quando ciano/magenta) e ~70% de vidro escuro refletivo.
// Antes: 56% acesas com acentos lima/laranja/vermelho (confete) e 12% em brilho cheio (virava mancha branca no bloom).
const WARM = ['#ffc27a', '#ffb455', '#ffcf8a', '#ffa94a', '#ffd39c'];
const COOL = ['#e8f2ff', '#d4e6f7', '#f2f7ff', '#cfe0f0', '#dcecff'];
const ACC = ['#00e5ff', '#ff2fb0'];
let PLAN = null;
/** Plano das 256 células de janela (idêntico nas duas texturas e para os moradores 3D): { t:'lit'|'dim'|'off'|'dark', col, b, fig }. */
function plan() {
  if (PLAN) return PLAN;
  const r = rng(9001), rf = rng(9002), N = 16;
  PLAN = new Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const idx = j * N + i;
    if (i === N - 1 && j === N - 1) { PLAN[idx] = { t: 'dark' }; continue; }
    const roll = r();
    if (roll < 0.30) {
      const k = r(), pool = k < 0.5 ? COOL : k < 0.93 ? WARM : ACC;
      const cell = { t: 'lit', col: pool[Math.floor(r() * pool.length)], b: r() < 0.1 ? 0.7 : 0.28 + r() * 0.2, fig: null };
      if (rf() < 0.2) { // W2-B: 1 ou 2 moradores pintados (silhueta, às vezes com implante de LED)
        const n = rf() < 0.35 ? 2 : 1, items = [];
        for (let q = 0; q < n; q++) items.push({ fx: n === 1 ? 0.5 + (rf() - 0.5) * 0.25 : (q ? 0.7 : 0.3), s: 0.85 + rf() * 0.25, imp: rf() < 0.5 ? { col: rf() < 0.5 ? '#00e5ff' : '#ff2fb0', side: rf() < 0.5 ? -1 : 1 } : null });
        cell.fig = items;
      }
      PLAN[idx] = cell;
    } else PLAN[idx] = { t: roll < 0.36 ? 'dim' : 'off' };
  }
  return PLAN;
}
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); return `rgb(${Math.round((n >> 16 & 255) * k)},${Math.round((n >> 8 & 255) * k)},${Math.round((n & 255) * k)})`; };

/** Uma célula (64 px) = janela de ~1,6 m × andar: laje no alto, peitoril embaixo, montantes dos lados; vidro no meio. */
function drawCell(c, emi, x0, y0, cw, chh, cell) {
  const mx = Math.max(3, Math.round(cw * 0.065)), top = Math.round(chh * SLAB), bot = Math.round(chh * SPAN);
  const px = x0 + mx, py = y0 + top, pw = cw - 2 * mx, ph = chh - top - bot;
  if (cell.t === 'dark') { c.fillStyle = emi ? '#000000' : '#0b0e16'; c.fillRect(x0, y0, cw, chh); return; }
  if (!emi) {
    c.fillStyle = '#272d3b'; c.fillRect(x0, y0, cw, chh);                  // concreto/aço: laje, montantes e peitoril
    c.fillStyle = '#343c4e'; c.fillRect(x0, y0 + top - 2, cw, 2);           // aresta clara da laje
    c.fillStyle = '#1a1f2a'; c.fillRect(x0 + mx, y0 + chh - bot, cw - 2 * mx, bot - 1); // painel do peitoril
    const gr = c.createLinearGradient(0, py, 0, py + ph); gr.addColorStop(0, '#6483ab'); gr.addColorStop(0.55, '#2c4262'); gr.addColorStop(1, '#162235'); // vidro espelhado: céu no alto
    c.fillStyle = gr; c.fillRect(px, py, pw, ph);
    return;
  }
  c.fillStyle = '#000000'; c.fillRect(x0, y0, cw, chh);
  if (cell.t === 'dim') { c.fillStyle = '#1b2840'; c.fillRect(px, py, pw, ph); return; } // persiana/tela apagada
  if (cell.t !== 'lit') return;
  const gr = c.createLinearGradient(0, py, 0, py + ph); gr.addColorStop(0, shade(cell.col, cell.b * 0.75)); gr.addColorStop(1, shade(cell.col, cell.b));
  c.fillStyle = gr; c.fillRect(px, py, pw, ph);
  for (const f of cell.fig || []) { // moradores: silhueta preta no vidro aceso (cabeça e ombros; o píxel é 2× mais alto que largo)
    const fx = px + pw * f.fx, s = f.s, base = py + ph, hy = base - ph * 0.42;
    c.fillStyle = '#000000';
    c.beginPath(); c.ellipse(fx, hy, 4 * s, 2.4 * s, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(fx - 11 * s, base); c.quadraticCurveTo(fx - 10 * s, hy + 3 * s, fx - 4 * s, hy + 2.6 * s); c.lineTo(fx + 4 * s, hy + 2.6 * s); c.quadraticCurveTo(fx + 10 * s, hy + 3 * s, fx + 11 * s, base); c.fill();
    if (f.imp) { c.fillStyle = f.imp.col; c.fillRect(fx + f.imp.side * 4.6 * s - 1, hy - 1, 2, 2); }
  }
}

/** Atlas da pele: janelas (16×16 células, a última escura), letreiros (6) e painéis de LED (2). emi=false: albedo; true: emissivo. */
function atlas(emi = false) {
  return ctex('cybertower-atlas-jc-' + (emi ? 'emi' : 'alb'), AW, AH, (c) => {
    c.fillStyle = emi ? '#000000' : '#05060a'; c.fillRect(0, 0, AW, AH);
    const N = 16, cw = WIN_PX / N, chh = AH / N, P = plan();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) drawCell(c, emi, i * cw, j * chh, cw, chh, P[j * N + i]);
    for (let s = 0; s < SIGN_SLOTS; s++) signSlot(c, WIN_PX + s * SLOT_PX, s);
    for (let s = 0; s < LED_SLOTS; s++) ledSlot(c, WIN_PX + (SIGN_SLOTS + s) * SLOT_PX, NEON_HI[(s * 2 + 1) % NEON_HI.length]);
  });
}
// V7 (Z, item 2 bairros): cor da fachada por prédio (p.wall, uma por bairro): o material é um por cor, compartilhado
let TOWER_WALL = null;
// W4 (cyber, item 2): brilho da pele por hora do dia. Um emissiveIntensity compartilhado por todos os materiais da pele, relido a
// cada 500 ms de app.environment.daylight (como cyberPedestrians.js faz com uAmb) e só escrito quando muda: nenhum programa novo.
// Dia ≈ 0,2 (só os vidros 'hi' aparecem, sem bloom); noite ≈ 2,2 (janelas, letreiros e LED fortes).
const SKIN_DAY = 0.2, SKIN_NIGHT = 2.2;
const SKIN_MATS = new Set();
let skinTimer = 0, skinLast = -1;
function skinIntensity() {
  const d = globalThis.vtt?.environment?.daylight;
  if (typeof d !== 'number') return skinLast >= 0 ? skinLast : SKIN_NIGHT;
  const k = Math.min(1, Math.max(0, d));
  return SKIN_NIGHT + (SKIN_DAY - SKIN_NIGHT) * k * k * (3 - 2 * k);
}
function updateSkinLight() {
  const v = skinIntensity();
  if (Math.abs(v - skinLast) < 0.02) return;
  skinLast = v;
  for (const m of SKIN_MATS) m.emissiveIntensity = v;
}
const facadeMat = () => {
  const c = TOWER_WALL || '#1d2230';
  return mat('cybertower-facade-w4' + (TOWER_WALL ? '-' + c : ''), () => {
    if (!skinTimer && typeof setInterval === 'function') { skinTimer = setInterval(updateSkinLight, 500); skinTimer?.unref?.(); }
    const tint = new THREE.Color('#ffffff').lerp(new THREE.Color(c), 0.35); // cor do bairro tinge o vidro/concreto (o atlas é escuro)
    const m = new THREE.MeshStandardMaterial({ color: tint, map: atlas(false), emissiveMap: atlas(true), emissive: new THREE.Color('#ffffff'), emissiveIntensity: skinIntensity(), roughness: 0.32, metalness: 0.4 });
    if (skinLast < 0) skinLast = m.emissiveIntensity;
    SKIN_MATS.add(m);
    return m;
  });
};
const fireMat = () => glow('#ff7a1a', 5, '#140800');
// V8 (J-C, A5): o bloom do cyberpunk agora tem limiar alto (2,0): o neon precisa passar dele. Multiplicador por cor = luminância alvo ~2,6 (limitado a 2..9).
const _lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const neonK = (hex, target = 2.6, lo = 2, hi = 9) => { const n = parseInt(String(hex).slice(1, 7), 16) || 0, lum = 0.2126 * _lin((n >> 16 & 255) / 255) + 0.7152 * _lin((n >> 8 & 255) / 255) + 0.0722 * _lin((n & 255) / 255); return Math.min(hi, Math.max(lo, +(target / Math.max(lum, 0.02)).toFixed(1))); };

/** Geometria com todas as UVs na célula escura (aço, fuligem): usa o material da pele sem brilho. */
function dark(key, make) {
  return geo('ctowdk|' + key, () => {
    const g = make(), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, DARK[0], DARK[1]);
    return g;
  });
}
const dbox = (w, h, d) => dark(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const dcyl = (rt, rb, h, s) => dark(`c${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));

/** Faixa de letreiro/LED: um plano com a UV presa à coluna do atlas (slot). */
function slotGeo(slot, sw, sh) {
  return geo(`ctow-slot|${slot}|${sw.toFixed(2)}|${sh.toFixed(2)}`, () => {
    const g = new THREE.PlaneGeometry(sw, sh), uv = g.attributes.uv;
    const u0 = (WIN_PX + slot * SLOT_PX) / AW, du = SLOT_PX / AW;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * du, uv.getY(i));
    return g;
  });
}

/** W4 (cyber, item 2): plano das janelas de uma fachada (uma célula do atlas por quad). Função pura e determinística: a mesma conta
 *  desenha a pele (facadeGeo) e diz aos moradores 3D onde há vidro aceso (skinLayout). w/h/d já arredondados a 2 casas.
 *  fh = altura do andar; front = só a face +z (fachada de lote). Retorna, por face: { nx, ny, nz, half, span, nc, nr, quads:[{c,r,ci,rj}] }. */
function cellLayout(w, h, d, fh, front) {
  const rr = rng(Math.round(w * 31 + d * 17 + h * 3) + 7);
  const sides = [[0, 0, 1, d / 2], [0, 0, -1, d / 2], [1, 0, 0, w / 2], [-1, 0, 0, w / 2]];
  return (front ? sides.slice(0, 1) : sides).map(([nx, ny, nz, half]) => {
    const span = nx ? d : w, nc = Math.max(1, Math.round(span / WIN_W)), nr = Math.max(1, Math.round(h / fh)), quads = [];
    for (let c = 0; c < nc; c++) for (let r = 0; r < nr; r++) quads.push({ c, r, ci: Math.floor(rr() * 16), rj: Math.floor(rr() * 16) });
    return { nx, ny, nz, half, span, nc, nr, quads };
  });
}
const r2 = v => +v.toFixed(2);

/** Fachada em grade: um quad por janela (cada um com UMA célula aleatória do atlas), e o topo na célula escura.
 *  Origem = centro da base; faces com normal para fora; y ∈ [0, h]. */
function facadeGeo(w, h, d, fh = FLOOR_H, front = false) {
  w = r2(w); h = r2(h); d = r2(d);
  return geo(`ctowq2|${w}|${h}|${d}|${fh}|${front ? 1 : 0}`, () => {
    const P = [], N = [], U = [], I = [];
    const quad = (c0, c1, c2, c3, n, u0, u1, v0, v1, flip) => {
      const b = P.length / 3;
      for (const c of [c0, c1, c2, c3]) { P.push(c[0], c[1], c[2]); N.push(n[0], n[1], n[2]); }
      U.push(u0, v0, u1, v0, u1, v1, u0, v1);
      if (flip) I.push(b, b + 2, b + 1, b, b + 3, b + 2); else I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    for (const { nx, ny, nz, half, span, nc, nr, quads } of cellLayout(w, h, d, fh, front)) {
      const R = [nz, 0, -nx]; // direita vista de fora (up × n)
      const pt = (s, y) => [nx * half + R[0] * s, y, nz * half + R[2] * s];
      for (const { c, r, ci, rj } of quads) {
        const s0 = -span / 2 + c * span / nc, s1 = s0 + span / nc, y0 = r * h / nr, y1 = (r + 1) * h / nr;
        quad(pt(s0, y0), pt(s1, y0), pt(s1, y1), pt(s0, y1), [nx, ny, nz], ci / 32, (ci + 1) / 32, 1 - (rj + 1) / 16, 1 - rj / 16, false);
      }
    }
    // topo: célula escura (a borda superior fica com o neon do próprio prédio); a pele de lote só tem a face da frente
    if (!front) quad([-w / 2, h, -d / 2], [-w / 2, h, d / 2], [w / 2, h, d / 2], [w / 2, h, -d / 2], [0, 1, 0], DARK[0] - 0.015, DARK[0] + 0.015, DARK[1] - 0.02, DARK[1] + 0.02, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I);
    return g;
  });
}

/** W4 (cyber, item 2): letreiro vertical e LED da fachada de lote (mesma conta para a pele e para os moradores). Local: u = ao longo
 *  da fachada (+x), y = altura, centro e meia-extensão. O letreiro mantém a proporção do slot do atlas (1:8) para o texto não esticar. */
function facadeSigns(w, h) {
  const skinH = h - FACADE_FH, out = { sign: null, led: null };
  if (skinH >= 8) {
    const key = Math.round(w * 5 + h);
    let sh = Math.min(15, skinH * 0.7), sw = Math.min(2.6, w * 0.2);
    sh = Math.min(sh, sw * 7); sw = sh / 7;
    out.sign = { slot: key % SIGN_SLOTS, u: -w * 0.26, y: FACADE_FH + skinH * 0.55, sw, sh };
    out.led = { slot: SIGN_SLOTS + (key & 1), u: w * 0.22, y: h - 2.2, sw: w * 0.4, sh: 1.8 };
  }
  return out;
}

/** W4 (cyber, item 2; V9 (F7): os moradores de janela saíram, a conta segue valendo para a pele): janelas da pele 'cyber-facade' de largura pw e altura ph.
 *  Retorna { w, floorH, nc, nr, y0, cells:[{ u, y, lit, fig }], rects:[{u,y,hw,hh}] }. u/y locais ao centro da fachada, no nível da rua
 *  (y = base do andar); lit = vidro aceso sem morador pintado; rects = letreiro/LED a evitar. null se a fachada não tem pele. */
export function skinLayout(pw, ph) {
  const w = Math.max(3, +pw || 10), h = Math.max(FACADE_FH, +ph || FACADE_FH), skinH = h - FACADE_FH;
  if (!(skinH > 0.5)) return null;
  const sw = r2(w * 0.96), sh = r2(skinH), L = cellLayout(sw, sh, 0, FACADE_FH, true)[0], P = plan(), cells = [];
  for (const q of L.quads) {
    const cell = P[q.rj * 16 + q.ci];
    if (cell.t !== 'lit') continue;
    cells.push({ u: -L.span / 2 + (q.c + 0.5) * L.span / L.nc, y: FACADE_FH + q.r * sh / L.nr, lit: !cell.fig, fig: !!cell.fig });
  }
  const sg = facadeSigns(w, h), rects = [];
  for (const k of [sg.sign, sg.led]) if (k) rects.push({ u: k.u, y: k.y, hw: k.sw / 2, hh: k.sh / 2 });
  return { w, floorH: sh / L.nr, nc: L.nc, nr: L.nr, cells, rects };
}

function neonGlowMat(color) { return glow(color, neonK(color), '#050505'); }
function neonEdges(g, x0, z0, w, d, h, color) {
  const m = neonGlowMat(color);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) M(g, geo('ctow-nb|' + h.toFixed(1), () => new THREE.BoxGeometry(0.14, h, 0.14)), m, x0 + sx * (w / 2), h / 2, z0 + sz * (d / 2));
  // W4 (cyber, item 2): o anel do topo era uma PLACA maciça emissiva cobrindo o telhado (vista de cima = tampa ciano estourada): agora 4 barras
  for (const sz of [-1, 1]) M(g, geo(`ctow-nrx|${w.toFixed(1)}`, () => new THREE.BoxGeometry(w + 0.3, 0.22, 0.22)), m, x0, h, z0 + sz * (d / 2));
  for (const sx of [-1, 1]) M(g, geo(`ctow-nrz|${d.toFixed(1)}`, () => new THREE.BoxGeometry(0.22, 0.22, d + 0.3)), m, x0 + sx * (w / 2), h, z0);
}

/** Corpo de um volume (pele + letreiro + LED + aço/fuligem, todos no material da pele). */
function volume(g, x, z, w, d, h, neon, dmg) {
  M(g, facadeGeo(w, h, d), facadeMat(), x, 0, z);
  neonEdges(g, x, z, w, d, h, neon);
  const key = Math.round(w * 7 + d * 3 + h);
  if (w >= 8 && h >= 20) {
    // W4 (cyber, item 2): letreiro vertical com a proporção do slot do atlas (1:8; antes esticava o texto 2,5×) e menor
    let sh = Math.min(14, h * 0.2), sw = Math.min(2.8, w * 0.2);
    sh = Math.min(sh, sw * 7); sw = sh / 7;
    M(g, slotGeo(key % SIGN_SLOTS, sw, sh), facadeMat(), x + w * 0.2, h * 0.6, z + d / 2 + 0.12);
    M(g, slotGeo(SIGN_SLOTS + (key & 1), w * 0.5, 2.2), facadeMat(), x - w * 0.2, h * 0.32, z + d / 2 + 0.1);
  }
  if (dmg) {
    // fuligem e janelas queimadas: placas escuras sobre a fachada e um andar com fogo
    M(g, dbox(w * 0.5, h * 0.4, 0.2), facadeMat(), x + w * 0.2, h * 0.5, z + d / 2 + 0.06);
    M(g, dbox(w * 0.3, h * 0.25, 0.2), facadeMat(), x - w * 0.2, h * 0.35, z - d / 2 - 0.06);
    M(g, geo('ctow-fire|' + (w * 0.3).toFixed(1), () => new THREE.BoxGeometry(w * 0.3, 1.1, 0.12)), fireMat(), x - w * 0.1, FLOOR_H * 1.2, z + d / 2 + 0.08);
  }
}

registerPrimitive('cyber-tower', {
  label: 'Arranha-céu cyberpunk', category: 'Cyberpunk', icon: '🏙️', collider: 'box',
  defaults: { w: 14, d: 14, h: 60, sil: 'slab', neon: '#00e5ff', pad: false, dmg: false },
  build: p => {
    const g = grp();
    TOWER_WALL = p.wall || null;
    const w = Math.max(6, +p.w || 14), d = Math.max(6, +p.d || 14), h = Math.min(180, Math.max(20, +p.h || 60));
    const neon = p.neon || NEON[0], sil = p.sil || 'slab', dmg = !!p.dmg;
    let top = h;
    if (sil === 'setback') {
      volume(g, 0, 0, w, d, h * 0.6, neon, dmg);
      volume(g, 0, 0, w * 0.7, d * 0.7, h * 0.85, neon, false);
      volume(g, 0, 0, w * 0.45, d * 0.45, h, neon, false);
    } else if (sil === 'twin') {
      const tw = w * 0.45;
      volume(g, -w * 0.27, 0, tw, d, h, neon, dmg);
      volume(g, w * 0.27, 0, tw, d, h * 0.82, neon, false);
      M(g, dbox(w * 0.5, 2.2, d * 0.35), facadeMat(), 0, h * 0.55, 0); // passarela entre as torres
    } else if (sil === 'spire') {
      volume(g, 0, 0, w, d, h, neon, dmg);
      M(g, dcyl(0.12, 0.35, h * 0.4, 6), facadeMat(), 0, h + h * 0.2, 0);
    } else {
      volume(g, 0, 0, w, d, h, neon, dmg);
    }
    // topo: helipad com anel de neon, ou antenas e farol
    if (p.pad && sil !== 'spire') {
      M(g, dcyl(Math.min(w, d) * 0.28, Math.min(w, d) * 0.28, 0.12, 20), facadeMat(), 0, top + 0.1, 0);
      M(g, cyl(Math.min(w, d) * 0.3, Math.min(w, d) * 0.3, 0.05, 20, true), glow('#ffd23f', neonK('#ffd23f'), '#111'), 0, top + 0.18, 0);
    } else {
      const ax = w * 0.15;
      M(g, dcyl(0.1, 0.16, 8, 6), facadeMat(), ax, top + 4, 0);
      M(g, dbox(0.06, 0.06, 2.4), facadeMat(), ax, top + 8, 0);
      M(g, cyl(0.28, 0.28, 0.4, 8), glow('#ff2030', 9, '#200000'), ax, top + 8.3, 0); // farol vermelho (aviação)
    }
    // AC no alto
    M(g, dbox(w * 0.3, 1.6, 1.4), facadeMat(), -w * 0.2, top + 0.8, d * 0.3);
    if (dmg) {
      // topo quebrado: blocos soltos em volta do topo
      const r2 = rng(Math.round(w * 13 + d * 7 + h));
      for (let k = 0; k < 4; k++) M(g, dbox(1.6 + r2() * 2, 1.2 + r2() * 2, 1.4), facadeMat(), (r2() - 0.5) * w * 0.8, top + 0.6, (r2() - 0.5) * d * 0.8, 0, r2() * PI);
    }
    TOWER_WALL = null;
    return { object: finishStatic(g) };
  },
});


/** V7 (U): brilho de cor no chão (sprite aditivo, sem luz real). Um plano, um material compartilhado por cor. */
function groundGlowMat(color) {
  const t = ctex('cglow2:' + color, 128, 128, (c, W, H) => {
    const gr = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    gr.addColorStop(0, color); gr.addColorStop(0.3, color + 'dd'); gr.addColorStop(0.65, color + '55'); gr.addColorStop(1, '#00000000');
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
  });
  // V7 (U3, 1): cor > 1 no material aditivo = brilho mais forte (o bloom pega acima do limiar)
  return mat('cglowm2:' + color, () => { const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 1 }); m.color.setScalar(2.6); return m; });
}
registerPrimitive('neon-glow', {
  label: 'Brilho de neon no chão', category: 'Cyberpunk', icon: '✨', collider: 'none', hidden: true,
  defaults: { color: '#ff2fb0', r: 2.4 },
  build: p => {
    const color = p.color || '#ff2fb0', r = Math.min(6, Math.max(1, +p.r || 2.4));
    const g = grp();
    const mesh = M(g, geo('cglowg|' + r.toFixed(1), () => new THREE.PlaneGeometry(r * 2, r * 2)), groundGlowMat(color), 0, 0, 0, -PI / 2, 0, 0);
    mesh.castShadow = false; mesh.receiveShadow = false;
    return { object: g };
  },
});

/** V7 (U): fachada cyberpunk de um prédio comum (uma árvore por prédio; finishStatic funde por material):
 *  pele de janelas acesas nos andares de cima (mesmo atlas da torre), letreiro e LED no mesmo material,
 *  faixa de neon no topo, quinas e brilho de cor no chão em frente.
 *  Origem = meio da fachada no nível da rua; +z local aponta para fora do prédio (mesmo FACE de themeCity.js). */
registerPrimitive('cyber-facade', {
  label: 'Fachada cyberpunk', category: 'Cyberpunk', icon: '🌆', collider: 'none', hidden: true,
  // V9 (F7): mapa salvo antigo pode ter a fachada com collider 'box' (bloqueava calçada e porta): contorno próprio vazio
  ownBox: true, segments: () => [],
  defaults: { w: 10, h: 7, base: 0, neon: '#ff2fb0', sign: 'NEON', glow: 4 },
  build: p => {
    const g = grp();
    const w = Math.max(3, +p.w || 10), h = Math.max(FACADE_FH, +p.h || FACADE_FH), base = +p.base || 0;
    const neon = p.neon || NEON_HI[0], skinH = h - FACADE_FH;
    if (skinH > 0.5) {
      // W4 (cyber, item 2): a pele ficava ENTERRADA na parede (z 0..0,12; a parede do lote tem 0,25-0,3 m centrada na linha da fachada,
      // face externa em +0,15): só letreiro e neon apareciam. Agora só a face da frente, em SKIN_Z (0,20), com andares de 3 m como o prédio.
      // Só a frente: de dentro do prédio (token no andar de cima) a pele some pelo culling e as janelas reais continuam visíveis.
      M(g, facadeGeo(w * 0.96, skinH, 0, FACADE_FH, true), facadeMat(), 0, FACADE_FH, SKIN_Z);
      M(g, geo(`ctow-top|${w.toFixed(1)}`, () => new THREE.BoxGeometry(w, 0.2, 0.24)), neonGlowMat(neon), 0, h, SKIN_Z); // faixa de neon no topo
      for (const sx of [-1, 1]) M(g, geo('ctow-q|' + skinH.toFixed(1), () => new THREE.BoxGeometry(0.14, skinH, 0.16)), neonGlowMat(neon), sx * w * 0.48, FACADE_FH + skinH / 2, SKIN_Z); // quinas
    }
    const sg = facadeSigns(w, h);
    if (sg.sign) { // letreiro vertical e painel de LED (mesmo material da pele), à frente da pele
      M(g, slotGeo(sg.sign.slot, sg.sign.sw, sg.sign.sh), facadeMat(), sg.sign.u, sg.sign.y, SKIN_Z + 0.07);
      M(g, slotGeo(sg.led.slot, sg.led.sw, sg.led.sh), facadeMat(), sg.led.u, sg.led.y, SKIN_Z + 0.06);
    }
    // brilho de cor no chão, em frente (sobre a calçada: topo em 0.06; fica acima dela)
    const r = Math.min(6, Math.max(2, +p.glow || 4));
    // V8 (J-C, A5): a poça de luz é esticada para a rua (faixa comprida, como o reflexo do neon no asfalto molhado); antes um círculo
    M(g, geo('cglows|' + r.toFixed(1), () => new THREE.PlaneGeometry(r * 1.5, r * 3.6)), groundGlowMat(neon), 0, Math.max(0.02, 0.09 - base), 2.4 + r * 0.55, -PI / 2, 0, 0);
    return { object: finishStatic(g) };
  },
});

// W4: os geradores (city.js item(), Builder.item) criam as entidades como 'pack:<id>'; sem estes nomes a view não achava
// a primitiva e desenhava só uma caixinha: os arranha-céus e as fachadas cyberpunk nunca apareciam no mapa.
for (const id of ['cyber-tower', 'cyber-facade']) { const d = getPrimitive(id); if (d) registerPrimitive('pack:' + id, { ...d, hidden: true }); }

// ------------------------------------------------------------------ V8 (J-C, A5): megaestrutura brutalista
// Favela vertical embaixo (núcleo de concreto escuro, lajes a cada 6 m e barracos de cores diferentes pendurados nas bordas, com
// telhas de zinco, dutos e barras de neon) e, em cima de um deque de transferência largo, uma torre corporativa de vidro escuro
// (a mesma pele de janelas: ~30% acesas) com torre satélite e passarela entre as duas, antena e farol. Poucos desenhos: tudo
// funde por material (núcleo/lajes/dutos no material escuro; um material por cor de barraco; a torre e as luzes).
const FAV_TINT = ['#7a5a3a', '#5f6b3a', '#6a5a6a', '#8a6e4a', '#4f6a72'];
function neonEdgesAt(g, x0, z0, w, d, y0, y1, color) {
  const m = neonGlowMat(color), h = y1 - y0;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) M(g, geo('ctow-nb|' + h.toFixed(1), () => new THREE.BoxGeometry(0.14, h, 0.14)), m, x0 + sx * (w / 2), y0 + h / 2, z0 + sz * (d / 2));
  for (const sz of [-1, 1]) M(g, geo(`ctow-nrx|${w.toFixed(1)}`, () => new THREE.BoxGeometry(w + 0.3, 0.22, 0.22)), m, x0, y1, z0 + sz * (d / 2));
  for (const sx of [-1, 1]) M(g, geo(`ctow-nrz|${d.toFixed(1)}`, () => new THREE.BoxGeometry(0.22, 0.22, d + 0.3)), m, x0 + sx * (w / 2), y1, z0);
}
function volumeAt(g, x, y0, z, w, d, h, neon) {
  M(g, facadeGeo(w, h, d), facadeMat(), x, y0, z);
  neonEdgesAt(g, x, z, w, d, y0, y0 + h, neon);
  if (w >= 8 && h >= 20) {
    const key = Math.round(w * 7 + d * 3 + h);
    let sh = Math.min(14, h * 0.2), sw = Math.min(2.8, w * 0.2);
    sh = Math.min(sh, sw * 7); sw = sh / 7;
    M(g, slotGeo(key % SIGN_SLOTS, sw, sh), facadeMat(), x + w * 0.2, y0 + h * 0.6, z + d / 2 + 0.12);
  }
}
function buildMega(p) {
  const g = grp();
  const w = Math.min(30, Math.max(12, +p.w || 18)), d = Math.min(30, Math.max(12, +p.d || 18)), h = Math.min(160, Math.max(40, +p.h || 80));
  const r = rng(Math.round(+p.seed || (w * 13 + d * 7 + h))), neon = p.neon || NEON[1];
  TOWER_WALL = p.wall || null;
  const T = Math.max(3, Math.round(h * 0.4 / 6)), H1 = T * 6;                // andares de 6 m na favela
  // núcleo escuro, lajes e pilares nos cantos (concreto bruto)
  M(g, dbox(w * 0.74, H1, d * 0.74), facadeMat(), 0, H1 / 2, 0);
  for (let t = 0; t <= T; t++) M(g, dbox(w * 0.97, 0.7, d * 0.97), facadeMat(), 0, t * 6 + 0.35, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) M(g, dbox(2.4, H1, 2.4), facadeMat(), sx * (w / 2 - 1.3), H1 / 2, sz * (d / 2 - 1.3));
  // barracos nas quatro faces de cada andar (cantilever até 1,2 m para fora; um material por cor)
  for (let t = 0; t < T; t++) for (let side = 0; side < 4; side++) {
    const alongX = side < 2, sgn = side % 2 ? 1 : -1, span = alongX ? w : d, face = (alongX ? d : w) / 2;
    let u = -span / 2 + 1.6;
    while (u < span / 2 - 3.5) {
      const sw = 3 + r() * 3.4, sd = 3 + r() * 1.8, sh = r() < 0.35 ? 5.6 : 2.9, tint = FAV_TINT[Math.floor(r() * FAV_TINT.length)], out = r() * 1.2;
      if (r() < 0.78) {
        const c = u + sw / 2, cx = alongX ? c : sgn * (face - sd / 2 + out), cz = alongX ? sgn * (face - sd / 2 + out) : c;
        TOWER_WALL = tint;
        M(g, facadeGeo(alongX ? sw : sd, sh, alongX ? sd : sw), facadeMat(), cx, t * 6 + 0.7, cz);
        TOWER_WALL = p.wall || null;
        M(g, dbox((alongX ? sw : sd) + 0.35, 0.14, (alongX ? sd : sw) + 0.35), facadeMat(), cx, t * 6 + 0.7 + sh + 0.07, cz); // telha de zinco
        if (r() < 0.22) M(g, geo('ctow-nbar|' + sh.toFixed(1), () => new THREE.BoxGeometry(0.12, sh * 0.8, 0.12)), neonGlowMat(NEON[Math.floor(r() * NEON.length)]), cx + (alongX ? sw / 2 : sgn * (sd / 2 + out * 0.1 + 0.05)), t * 6 + 0.7 + sh * 0.5, cz + (alongX ? sgn * (sd / 2 + 0.05) : sw / 2));
      }
      u += sw + 0.3 + r() * 1.4;
    }
  }
  // dutos horizontais enrolados nas faces (cilindros deitados no material escuro)
  for (let k = 0; k < 3; k++) {
    const y = 6 * (1 + Math.floor(r() * Math.max(1, T - 1))) + 5.8, sgn = k % 2 ? 1 : -1;
    M(g, dcyl(0.35, 0.35, w * 0.9, 8), facadeMat(), 0, y, sgn * (d / 2 + 0.2), 0, 0, PI / 2);
  }
  // deque de transferência (concreto) e torre corporativa por cima, com torre satélite e passarela
  const yD = H1, h2 = h - H1 - 2.4, y2 = yD + 2.4;
  M(g, dbox(w * 1.06, 2.4, d * 1.06), facadeMat(), 0, yD + 1.2, 0);
  const tx = -w * 0.17, tw = w * 0.5, td = d * 0.72;
  volumeAt(g, tx, y2, 0, tw, td, h2 * 0.78, neon);
  volumeAt(g, tx, y2 + h2 * 0.78, 0, tw * 0.62, td * 0.62, h2 * 0.22, neon);
  const sx = w * 0.33, sw2 = w * 0.26, sh2 = h2 * 0.58;
  volumeAt(g, sx, y2, -d * 0.08, sw2, d * 0.4, sh2, NEON[(NEON.indexOf(neon) + 3) % NEON.length]);
  M(g, dbox(sx - sw2 / 2 - (tx + tw / 2) + 0.6, 2.6, 3.2), facadeMat(), (sx - sw2 / 2 + tx + tw / 2) / 2, y2 + sh2 * 0.62, -d * 0.04); // passarela entre as torres
  M(g, dbox(sx - sw2 / 2 - (tx + tw / 2) + 0.6, 0.14, 3.4), neonGlowMat(neon), (sx - sw2 / 2 + tx + tw / 2) / 2, y2 + sh2 * 0.62 + 1.38, -d * 0.04);
  // antena com farol de aviação no topo da torre principal e heliponto no satélite
  const top = y2 + h2;
  M(g, dcyl(0.1, 0.16, 9, 6), facadeMat(), tx, top + 4.5, 0);
  M(g, cyl(0.28, 0.28, 0.4, 8), glow('#ff2030', 9, '#200000'), tx, top + 9.2, 0);
  M(g, dcyl(sw2 * 0.34, sw2 * 0.34, 0.12, 16), facadeMat(), sx, y2 + sh2 + 0.1, -d * 0.08);
  M(g, cyl(sw2 * 0.37, sw2 * 0.37, 0.05, 16, true), glow('#ffd23f', neonK('#ffd23f'), '#111'), sx, y2 + sh2 + 0.18, -d * 0.08);
  TOWER_WALL = null;
  return { object: finishStatic(g) };
}
registerFootprints({ 'cy-mega': [20, 20, 1, 'Megaestrutura brutalista', 'box'] });
const MEGA_DEF = { label: 'Megaestrutura brutalista (favela + torre)', category: 'Cyberpunk', icon: '🏗️', collider: 'box', defaults: { w: 18, d: 18, h: 80, neon: '#00e5ff', seed: 1 }, build: buildMega };
registerPrimitive('cy-mega', MEGA_DEF);
registerPrimitive('pack:cy-mega', { ...MEGA_DEF, hidden: true });
export { buildMega };
