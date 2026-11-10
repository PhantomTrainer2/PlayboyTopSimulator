// V5 (pacote X, pedido 7) — ✏️ Prancheta de desenho de mapa (estilo Dungeon Alchemist), só do mestre.
// Tela cheia por cima da mesa, canvas 2D vista de cima do tamanho escolhido do terreno (sem Three; a cena 3D para de
// desenhar enquanto a prancheta está aberta). Ferramentas:
//   🖐️ selecionar/mover · 🛣️ estrada (traço à mão ou clique-a-clique; terra, pedra ou rua; largura) · 🌊 água (rio com
//   largura, lago/pântano arrastando, mar na borda) · 🟩 zonas (retângulo, polígono ou laço: casas, estabelecimento,
//   praça, floresta, campo, plantação, cemitério, acampamento, terror, masmorra) · 🏠 cômodos (retângulos na grade de
//   0,75 m; encostados viram a mesma construção) · 📍 pontos (NPC, monstro, baú, fogueira, poço, ponte…) · ⛰️ relevo
//   (elevar/rebaixar) · 🧽 borracha · ✋ vista. Desfazer/refazer (Ctrl+Z/Y), roda do mouse = zoom, botão do meio/direito
//   ou Espaço = arrastar a vista.
// "✨ Gerar mapa" usa build/fromDrawing.js (dados puros) e cria pelo mesmo caminho do gerador (lotes de 80, NPCs
// vestidos antes, terreno ampliado na cena atual). "🖍️ Do mapa atual" lê a cena (estradas, água, construções e florestas
// detectadas, marcadas como "da cena") para desenhar por cima. Salvar/abrir: no estado da mesa (server/mods/mapDraw.js).
import { h, clear, confirm } from './dom.js';
import { createScene, ENTITY_KINDS, cellMeters } from '../shared/entities.js';
import * as D from '../build/drawingData.js';
import { generateFromDrawing, drawingFromScene, sceneObstacles, establishmentChoices, roomTypeChoices, autoCountChoices, MONSTERS } from '../build/fromDrawing.js';
import { offsetEntities } from '../engine/generators.js';
import { dressNpcs, createInBatches } from './generatorDialog.js';

const TOOLS = [
  ['select', '🖐️', 'Selecionar e mover (V) — Del apaga, R gira o ponto'],
  ['road', '🛣️', 'Estrada (E) — arraste para desenhar à mão; clique-a-clique e duplo clique termina'],
  ['water', '🌊', 'Água (A) — rio (traço), lago/pântano (arrastar), mar (retângulo na borda)'],
  ['zone', '🟩', 'Zona (Z) — casas, loja, praça, floresta, campo, plantação, cemitério…'],
  ['room', '🏠', 'Cômodos (C) — arraste retângulos; encostados viram uma construção'],
  ['point', '📍', 'Pontos (P) — NPC, monstro, baú, fogueira, poço, ponte…'],
  ['relief', '⛰️', 'Relevo (H) — elevar / rebaixar'],
  ['erase', '🧽', 'Borracha (X) — clique ou arraste por cima'],
  ['pan', '✋', 'Mover a vista (Espaço + arrastar, botão do meio ou direito)'],
];
const KEYS = { v: 'select', e: 'road', a: 'water', z: 'zone', c: 'room', p: 'point', h: 'relief', x: 'erase' };
const GRASS_AMT = [['none', 'Nenhuma'], ['few', 'Pouca'], ['normal', 'Normal'], ['many', 'Muita'], ['dense', 'Densa']];
const GRASS_K = { none: 0, few: 0.5, normal: 1, many: 2, dense: 4 };
const SNAP = D.ROOM_GRID;
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = v => Math.round(v * 100) / 100;
const snap = v => Math.round(v / SNAP) * SNAP;
const ROAD_COLOR = Object.fromEntries(D.ROAD_KINDS.map(k => [k[0], k[2]]));
const hue = s => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x % 360; };

// ------------------------------------------------------------------ estado (uma prancheta por página)
const S = {
  app: null, el: null, cv: null, g: null, dpr: 1, side: null, stat: null, hint: null, topName: null,
  d: null, mode: 'new', bgEnts: null, bg: null, prevImg: null, showPrev: true, lastRes: null,
  view: { cx: 0, cz: 0, k: 4 }, tool: 'road', sel: null, draft: null, drag: null, pan: null, space: false,
  undo: [], redo: [], dest: 'new', sky: true, grass: { amt: 'normal', h: 0 }, busy: false, raf: 0,
  o: { roadKind: 'dirt', roadWidth: 4, water: 'river', riverWidth: 7, zoneShape: 'rect', zoneType: 'house', est: 'shop', house: 'auto', count: '', variant: '', roomType: 'living', bStyle: '', pointType: 'npc', monster: 'goblin', pointRot: 0, reliefMode: 'raise', reliefRadius: 8, reliefHeight: 2 },
};
export const isOpen = () => !!S.el;

function injectStyle() {
  if (document.getElementById('mapdraw-style')) return;
  document.head.append(h('style#mapdraw-style', `
.md-overlay { position: fixed; inset: 0; z-index: 8000; display: flex; flex-direction: column; background: #0d0f13; color: var(--text); font-size: 12px; }
.md-top { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--border); background: var(--panel-solid); flex-wrap: wrap; }
.md-top .md-title { font-weight: 700; font-size: 14px; margin-right: 6px; }
.md-top input[type=text] { width: 160px; } .md-top input[type=number] { width: 66px; }
.md-top label { display: flex; align-items: center; gap: 4px; }
.md-main { flex: 1; display: flex; min-height: 0; }
.md-tools { display: flex; flex-direction: column; gap: 4px; padding: 6px; border-right: 1px solid var(--border); background: var(--panel-solid); }
.md-tools button { width: 42px; height: 42px; font-size: 20px; border-radius: 10px; padding: 0; }
.md-tools button.active { border-color: var(--accent); background: rgba(124, 92, 255, .28); }
.md-wrap { flex: 1; position: relative; min-width: 0; }
.md-wrap canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; cursor: crosshair; touch-action: none; }
.md-stat { position: absolute; left: 8px; bottom: 6px; color: #cfd3dc; text-shadow: 0 1px 2px #000; pointer-events: none; font-variant-numeric: tabular-nums; }
.md-hint { position: absolute; left: 50%; top: 8px; transform: translateX(-50%); background: rgba(10,10,16,.82); border: 1px solid var(--accent); padding: 5px 12px; border-radius: 999px; pointer-events: none; display: none; }
.md-side { width: 330px; overflow-y: auto; padding: 8px 10px 16px; border-left: 1px solid var(--border); background: var(--panel-solid); }
.md-side h4 { margin: 10px 0 5px; font-size: 12.5px; }
.md-grid { display: grid; grid-template-columns: auto 1fr; gap: 5px 8px; align-items: center; }
.md-grid select, .md-grid input[type=number], .md-grid input[type=text] { width: 100%; }
.md-counts { display: grid; grid-template-columns: auto 52px auto 52px; gap: 4px 6px; align-items: center; }
.md-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-top: 6px; }
.md-row button { flex: 1; }
.md-dim { color: var(--text-dim); }
.md-report { margin-top: 6px; padding: 6px 8px; border: 1px solid var(--border); border-radius: 8px; background: rgba(255,255,255,.03); line-height: 1.45; }
.md-pop { position: fixed; z-index: 9600; background: var(--panel-solid); border: 1px solid var(--border); border-radius: 10px; padding: 6px; box-shadow: var(--shadow); max-height: 60vh; overflow-y: auto; min-width: 280px; }
.md-pop .md-it { display: flex; gap: 6px; align-items: center; padding: 3px 2px; }
.md-pop .md-it span { flex: 1; }
`));
}

// ------------------------------------------------------------------ vista
const w2s = (x, z) => [(x - S.view.cx) * S.view.k + S.cv.clientWidth / 2, (z - S.view.cz) * S.view.k + S.cv.clientHeight / 2];
const s2w = (px, py) => [(px - S.cv.clientWidth / 2) / S.view.k + S.view.cx, (py - S.cv.clientHeight / 2) / S.view.k + S.view.cz];
function fit() {
  const W = S.cv.clientWidth || 800, H = S.cv.clientHeight || 600;
  S.view = { cx: S.d.center[0], cz: S.d.center[1], k: Math.max(0.2, Math.min(W, H) * 0.92 / S.d.size) };
  render();
}
function render() { if (!S.raf && S.el) S.raf = requestAnimationFrame(() => { S.raf = 0; draw(); }); }
function resize() {
  if (!S.cv) return;
  S.dpr = Math.min(2, window.devicePixelRatio || 1);
  S.cv.width = Math.round(S.cv.clientWidth * S.dpr); S.cv.height = Math.round(S.cv.clientHeight * S.dpr);
  render();
}

// ------------------------------------------------------------------ desenho do canvas
function pathPoly(g, pts, close = true) { g.beginPath(); pts.forEach(([x, z], i) => { const [a, b] = w2s(x, z); if (i) g.lineTo(a, b); else g.moveTo(a, b); }); if (close) g.closePath(); }
function strokeLine(g, pts, width, color, cap = 'round') {
  g.lineCap = cap; g.lineJoin = 'round'; g.strokeStyle = color; g.lineWidth = Math.max(1.5, width);
  pathPoly(g, pts.length === 1 ? [pts[0], [pts[0][0] + 0.01, pts[0][1]]] : pts, false); g.stroke();
}
const scene = e => e.src === 'scene';

/** Planta das entidades (fundo do mapa atual / prévia do resultado) num canvas do tamanho do mapa. */
function entitiesImage(ents, d, opts = {}) {
  const N = 1400, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), k = N / d.size, x0 = d.center[0] - d.size / 2, z0 = d.center[1] - d.size / 2;
  const X = x => (x - x0) * k, Z = z => (z - z0) * k;
  const rect = (e, w, dd, fill) => { g.save(); g.translate(X(e.position[0]), Z(e.position[2])); g.rotate(-(e.rotation?.[1] || 0)); g.fillStyle = fill; g.fillRect(-w / 2 * k, -dd / 2 * k, w * k, dd * k); g.restore(); };
  const LAY = { dirt: 'rgba(160,125,80,.85)', stone: 'rgba(150,148,142,.85)', sand: 'rgba(214,196,140,.85)' };
  for (const e of ents) if (e.kind === 'terrain') for (const op of e.ops || []) {
    if (op.op !== 'stroke' || op.mode !== 'paint' || !LAY[op.layer] || !op.points?.length) continue;
    g.strokeStyle = LAY[op.layer]; g.lineWidth = (op.radius || 1) * 2 * k; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); op.points.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); if (op.points.length === 1) g.lineTo(X(op.points[0][0]) + 0.5, Z(op.points[0][1])); g.stroke();
  }
  for (const e of ents) if (e.kind === 'water') {
    if (Array.isArray(e.path)) { g.strokeStyle = 'rgba(45,127,168,.95)'; g.lineWidth = (e.width || 5) * k; g.lineCap = 'round'; g.beginPath(); e.path.forEach(([x, z], i) => (i ? g.lineTo(X(x + e.position[0]), Z(z + e.position[2])) : g.moveTo(X(x + e.position[0]), Z(z + e.position[2])))); g.stroke(); }
    else if (e.round) { g.save(); g.translate(X(e.position[0]), Z(e.position[2])); g.rotate(-(e.rotation?.[1] || 0)); g.fillStyle = 'rgba(47,134,176,.9)'; g.beginPath(); g.ellipse(0, 0, (e.size?.[0] || 4) / 2 * k, (e.size?.[1] || 4) / 2 * k, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
    else if (!e.infinite) rect(e, e.size?.[0] || 3, e.size?.[1] || 3, 'rgba(31,111,154,.9)');
  }
  for (const e of ents) if (e.kind === 'prop' && e.primitive === 'floor' && !(e.level > 0)) rect(e, e.params?.w || 1, e.params?.d || 1, e.params?.material === 'asphalt' ? '#34363b' : '#77706a');
  for (const e of ents) if (e.kind === 'prop' && /^tree/.test(e.primitive || '')) { g.fillStyle = e.params?.species === 'dead' ? '#5b4a3a' : 'rgba(25,60,22,.95)'; g.beginPath(); g.arc(X(e.position[0]), Z(e.position[2]), Math.max(1.5, 1.6 * k), 0, Math.PI * 2); g.fill(); }
  for (const e of ents) if (e.kind === 'prop' && !e.roof && e.primitive !== 'floor' && !/^tree/.test(e.primitive || '') && e.position && !(e.level > 0)) { g.fillStyle = 'rgba(190,160,110,.75)'; g.fillRect(X(e.position[0]) - 0.35 * k, Z(e.position[2]) - 0.35 * k, 0.7 * k, 0.7 * k); }
  g.lineCap = 'butt';
  for (const e of ents) if ((e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') && e.a && e.b && !(e.level > 0)) {
    g.strokeStyle = e.kind === 'wall' ? '#e8e2d6' : e.kind === 'door' ? '#ff9a3c' : '#7fd8ff'; g.lineWidth = Math.max(1.2, (e.thickness || 0.2) * k * (e.kind === 'wall' ? 1 : 1.4));
    g.beginPath(); g.moveTo(X(e.a[0]), Z(e.a[1])); g.lineTo(X(e.b[0]), Z(e.b[1])); g.stroke();
  }
  if (opts.tokens) for (const e of ents) if (e.kind === 'token' && e.position) { g.fillStyle = e.monster ? '#ff4d6d' : '#c77dff'; g.beginPath(); g.arc(X(e.position[0]), Z(e.position[2]), Math.max(2, 0.45 * k), 0, Math.PI * 2); g.fill(); }
  return c;
}

function draw() {
  const g = S.g, cv = S.cv;
  if (!g) return;
  const W = cv.clientWidth, H = cv.clientHeight, k = S.view.k, d = S.d, half = d.size / 2;
  g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  g.fillStyle = '#101216'; g.fillRect(0, 0, W, H);
  const [ax, ay] = w2s(d.center[0] - half, d.center[1] - half);
  g.fillStyle = d.horror ? '#343a2c' : '#3c5a2d'; g.fillRect(ax, ay, d.size * k, d.size * k);
  if (S.bg) { g.globalAlpha = 0.85; g.drawImage(S.bg, ax, ay, d.size * k, d.size * k); g.globalAlpha = 1; }
  // grade (10 m; 1,5 m de perto)
  g.lineWidth = 1;
  for (const [step, col] of [[1.5, 'rgba(255,255,255,.05)'], [10, 'rgba(255,255,255,.13)']]) {
    if (step * k < 7) continue;
    g.strokeStyle = col; g.beginPath();
    const s0 = Math.ceil((d.center[0] - half) / step) * step;
    for (let x = s0; x <= d.center[0] + half; x += step) { const [px] = w2s(x, 0); g.moveTo(px, ay); g.lineTo(px, ay + d.size * k); }
    const t0 = Math.ceil((d.center[1] - half) / step) * step;
    for (let z = t0; z <= d.center[1] + half; z += step) { const [, py] = w2s(0, z); g.moveTo(ax, py); g.lineTo(ax + d.size * k, py); }
    g.stroke();
  }
  const dim = e => { g.globalAlpha = scene(e) ? 0.5 : 1; g.setLineDash(scene(e) ? [6, 4] : []); };
  // relevo
  for (const r of d.relief) { dim(r); strokeLine(g, r.pts, r.radius * 2 * k, r.mode === 'raise' ? 'rgba(150,110,60,.45)' : 'rgba(30,40,100,.45)'); }
  // água
  for (const w of d.waters) {
    dim(w);
    if (w.kind === 'river') { strokeLine(g, w.pts, w.width * k + 4, 'rgba(214,196,140,.7)'); strokeLine(g, w.pts, w.width * k, '#2d7fa8'); }
    else if (w.kind === 'sea') { const [x0, y0] = w2s(w.x0, w.z0); g.fillStyle = '#1f6f9a'; g.fillRect(x0, y0, (w.x1 - w.x0) * k, (w.z1 - w.z0) * k); }
    else { const [cx, cy] = w2s(w.cx, w.cz); g.fillStyle = w.kind === 'swamp' ? '#4e6b3a' : '#2f86b0'; g.beginPath(); g.ellipse(cx, cy, w.rx * k, w.rz * k, w.rot || 0, 0, Math.PI * 2); g.fill(); }
  }
  g.setLineDash([]); g.globalAlpha = 1;
  // zonas
  for (const z of d.zones) {
    const T = D.ZONE_TYPES[z.type] || {};
    pathPoly(g, z.pts);
    g.globalAlpha = scene(z) ? 0.12 : 0.28; g.fillStyle = T.color || '#888'; g.fill();
    g.globalAlpha = scene(z) ? 0.6 : 1; g.setLineDash([6, 4]); g.strokeStyle = T.color || '#888'; g.lineWidth = 2; g.stroke(); g.setLineDash([]);
    const [cx, cy] = w2s(...D.polyCentroid(z.pts));
    g.font = '15px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff';
    const label = z.type === 'shop' ? (establishmentChoices(d.style).find(e => e[0] === z.est)?.[1] || '🏪 Estabelecimento') : `${T.icon} ${T.label}${z.count != null ? ` ×${z.count}` : ''}`;
    g.fillText(label, cx, cy + 5);
    g.globalAlpha = 1;
  }
  // estradas
  for (const r of d.roads) { dim(r); strokeLine(g, r.pts, r.width * k, ROAD_COLOR[r.kind] || '#999'); if (r.kind === 'street' && k > 2) { g.setLineDash([8, 8]); strokeLine(g, r.pts, 1.2, 'rgba(242,233,160,.8)'); g.setLineDash([]); } }
  g.setLineDash([]); g.globalAlpha = 1;
  // construções (cômodos)
  const RL = Object.fromEntries(roomTypeChoices());
  for (const b of d.buildings) {
    dim(b);
    for (const r of b.rooms) {
      const [x0, y0] = w2s(r.x0, r.z0), w = (r.x1 - r.x0) * k, hh = (r.z1 - r.z0) * k;
      g.fillStyle = `hsla(${hue(r.type)}, 45%, 62%, .85)`; g.fillRect(x0, y0, w, hh);
      g.strokeStyle = '#f3efe6'; g.lineWidth = Math.max(1.5, 0.25 * k); g.strokeRect(x0, y0, w, hh);
      if (w > 30 && hh > 14) { g.fillStyle = '#1b1d22'; g.font = `${clampN(k * 1.2, 10, 14)}px sans-serif`; g.textAlign = 'center'; g.fillText(RL[r.type] || r.type, x0 + w / 2, y0 + hh / 2 + 4, w - 4); }
    }
  }
  g.setLineDash([]); g.globalAlpha = 1;
  // prévia do resultado (por cima, translúcida)
  if (S.prevImg && S.showPrev) { g.globalAlpha = 0.9; g.drawImage(S.prevImg, ax, ay, d.size * k, d.size * k); g.globalAlpha = 1; }
  // pontos
  const fs = clampN(k * 1.8, 14, 30);
  g.font = `${fs}px sans-serif`; g.textAlign = 'center';
  for (const p of d.points) {
    dim(p);
    const [px, py] = w2s(p.x, p.z);
    g.fillText(D.POINT_TYPES[p.type]?.icon || '•', px, py + fs * 0.35);
    const a = (p.rot || 0) * Math.PI / 180; g.strokeStyle = '#ffd166'; g.lineWidth = 2; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.sin(a) * fs * 0.8, py + Math.cos(a) * fs * 0.8); g.stroke();
  }
  g.globalAlpha = 1; g.setLineDash([]);
  // seleção
  const sel = S.sel && findSel(S.sel);
  if (sel) { g.save(); g.strokeStyle = '#ffd60a'; g.lineWidth = 2.5; g.setLineDash([5, 3]); outline(g, sel); g.restore(); }
  // rascunho em andamento
  const dr = S.draft;
  if (dr) {
    g.save(); g.setLineDash([4, 4]); g.strokeStyle = '#fff'; g.lineWidth = 2;
    if (dr.pts && (dr.type === 'stroke' || dr.type === 'polyline')) strokeLine(g, dr.cursor ? [...dr.pts, dr.cursor] : dr.pts, Math.max(2, (dr.width || 0.5) * k), dr.color || 'rgba(255,255,255,.55)');
    if (dr.type === 'lasso' || dr.type === 'poly') { pathPoly(g, dr.cursor ? [...dr.pts, dr.cursor] : dr.pts, dr.type === 'lasso'); g.strokeStyle = '#fff'; g.stroke(); for (const p of dr.pts) { const [a, b] = w2s(...p); g.fillStyle = '#fff'; g.fillRect(a - 3, b - 3, 6, 6); } }
    if (dr.type === 'box') {
      const bx = dr.snapRect ? [[dr.snapRect.x0, dr.snapRect.z0], [dr.snapRect.x1, dr.snapRect.z1]] : [dr.a, dr.b];
      const [x0, y0] = w2s(Math.min(bx[0][0], bx[1][0]), Math.min(bx[0][1], bx[1][1])), w = Math.abs(bx[1][0] - bx[0][0]) * k, hh = Math.abs(bx[1][1] - bx[0][1]) * k;
      g.strokeStyle = dr.bad ? '#ff4d4d' : '#fff';
      if (dr.ellipse) { g.beginPath(); g.ellipse(x0 + w / 2, y0 + hh / 2, w / 2, hh / 2, 0, 0, Math.PI * 2); g.stroke(); } else g.strokeRect(x0, y0, w, hh);
      g.setLineDash([]); g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.textAlign = 'center'; g.fillText(`${r2(w / k)} × ${r2(hh / k)} m`, x0 + w / 2, y0 - 6);
    }
    if (dr.type === 'aim') { const [a, b] = w2s(...dr.at), [c, e] = w2s(...dr.cursor); g.beginPath(); g.moveTo(a, b); g.lineTo(c, e); g.stroke(); }
    g.restore();
  }
  // borda do mapa e escala
  g.strokeStyle = '#e9c46a'; g.lineWidth = 2; g.setLineDash([]); g.strokeRect(ax, ay, d.size * k, d.size * k);
  const meters = [1.5, 5, 10, 20, 50, 100].find(m => m * k >= 60) || 100;
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(W - 20 - meters * k, H - 18, meters * k, 3); g.font = '11px sans-serif'; g.textAlign = 'right'; g.fillText(`${meters} m`, W - 20, H - 24);
  g.textAlign = 'left';
}
function outline(g, s) {
  const k = S.view.k;
  if (s.kind === 'roads' || s.kind === 'relief' || (s.kind === 'waters' && s.el.kind === 'river')) { strokeLine(g, s.el.pts, ((s.el.width || s.el.radius * 2 || 2) * k) + 6, 'rgba(255,214,10,.35)'); return; }
  if (s.kind === 'waters' && s.el.kind === 'sea') { const [x0, y0] = w2s(s.el.x0, s.el.z0); g.strokeRect(x0, y0, (s.el.x1 - s.el.x0) * k, (s.el.z1 - s.el.z0) * k); return; }
  if (s.kind === 'waters') { const [cx, cy] = w2s(s.el.cx, s.el.cz); g.beginPath(); g.ellipse(cx, cy, s.el.rx * k + 3, s.el.rz * k + 3, s.el.rot || 0, 0, Math.PI * 2); g.stroke(); return; }
  if (s.kind === 'zones') { pathPoly(g, s.el.pts); g.stroke(); return; }
  if (s.kind === 'rooms') { for (const r of s.b.rooms) { const [x0, y0] = w2s(r.x0, r.z0); g.strokeRect(x0, y0, (r.x1 - r.x0) * k, (r.z1 - r.z0) * k); } const r = s.el; const [x0, y0] = w2s(r.x0, r.z0); g.lineWidth = 4; g.strokeRect(x0, y0, (r.x1 - r.x0) * k, (r.z1 - r.z0) * k); return; }
  if (s.kind === 'points') { const [px, py] = w2s(s.el.x, s.el.z); g.beginPath(); g.arc(px, py, clampN(k * 1.8, 14, 30) * 0.75, 0, Math.PI * 2); g.stroke(); }
}

// ------------------------------------------------------------------ seleção / acerto
function findSel(sel) {
  const d = S.d;
  if (sel.kind === 'rooms') { const b = d.buildings.find(q => q.id === sel.bid); const el = b?.rooms[sel.idx]; return el ? { ...sel, b, el } : null; }
  const el = (d[sel.kind] || []).find(e => e.id === sel.id);
  return el ? { ...sel, el } : null;
}
function hitTest(x, z) {
  const d = S.d, tol = 6 / S.view.k;
  for (let i = d.points.length - 1; i >= 0; i--) { const p = d.points[i]; if (Math.hypot(p.x - x, p.z - z) < Math.max(1.2, 14 / S.view.k)) return { kind: 'points', id: p.id }; }
  for (const b of d.buildings) { const idx = b.rooms.findIndex(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1); if (idx >= 0) return { kind: 'rooms', bid: b.id, idx }; }
  for (let i = d.roads.length - 1; i >= 0; i--) { const r = d.roads[i]; if (D.polyDist([x, z], r.pts) <= r.width / 2 + tol) return { kind: 'roads', id: r.id }; }
  for (let i = d.waters.length - 1; i >= 0; i--) {
    const w = d.waters[i];
    if (w.kind === 'river' ? D.polyDist([x, z], w.pts) <= w.width / 2 + tol : w.kind === 'sea' ? (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) : D.inEllipse(x, z, w)) return { kind: 'waters', id: w.id };
  }
  for (let i = d.relief.length - 1; i >= 0; i--) { const r = d.relief[i]; if (D.polyDist([x, z], r.pts) <= r.radius * 0.8) return { kind: 'relief', id: r.id }; }
  for (let i = d.zones.length - 1; i >= 0; i--) { const q = d.zones[i]; if (D.pointInPoly(x, z, q.pts)) return { kind: 'zones', id: q.id }; }
  return null;
}
function removeSel(sel) {
  const d = S.d;
  if (sel.kind === 'rooms') {
    const b = d.buildings.find(q => q.id === sel.bid); if (!b) return;
    b.rooms.splice(sel.idx, 1);
    if (!b.rooms.length) d.buildings = d.buildings.filter(q => q !== b);
    return;
  }
  d[sel.kind] = d[sel.kind].filter(e => e.id !== sel.id);
}
function translate(s, dx, dz) {
  const e = s.el, mv = p => [r2(p[0] + dx), r2(p[1] + dz)];
  if (s.kind === 'rooms') { for (const r of s.b.rooms) { r.x0 += dx; r.x1 += dx; r.z0 += dz; r.z1 += dz; } return; }
  if (e.pts) e.pts = e.pts.map(mv);
  if (e.cx !== undefined) { e.cx = r2(e.cx + dx); e.cz = r2(e.cz + dz); }
  if (e.x0 !== undefined) { e.x0 += dx; e.x1 += dx; e.z0 += dz; e.z1 += dz; }
  if (e.x !== undefined && e.z !== undefined) { e.x = r2(e.x + dx); e.z = r2(e.z + dz); }
}

// ------------------------------------------------------------------ alterações (desfazer)
function snapshot() { S.undo.push(JSON.stringify(S.d)); if (S.undo.length > 120) S.undo.shift(); S.redo.length = 0; }
function commit(fn) { snapshot(); fn(S.d); changed(); }
function changed() { S.app.mapDraw.current = S.d; S.prevImg = null; S.lastRes = null; renderSide(); render(); }
function undo() { if (!S.undo.length) return; S.redo.push(JSON.stringify(S.d)); S.d = JSON.parse(S.undo.pop()); S.sel = null; changed(); }
function redo() { if (!S.redo.length) return; S.undo.push(JSON.stringify(S.d)); S.d = JSON.parse(S.redo.pop()); S.sel = null; changed(); }

// ------------------------------------------------------------------ criação de elementos
function addStroke(pts) {
  const clean = D.cleanStroke(pts);
  if (D.polyLength(clean) < 1.5) return;
  const o = S.o;
  if (S.tool === 'road') commit(d => d.roads.push({ id: D.newId('r'), kind: o.roadKind, width: o.roadWidth, pts: clean }));
  else if (S.tool === 'water') commit(d => d.waters.push({ id: D.newId('w'), kind: 'river', width: o.riverWidth, pts: clean }));
}
function addZone(pts) {
  if (pts.length < 3 || D.polyArea(pts) < 4) return S.app.toast('Zona pequena demais.', 'info');
  const o = S.o;
  const z = { id: D.newId('z'), type: o.zoneType, pts: pts.map(p => p.map(r2)) };
  if (o.zoneType === 'shop') z.est = o.est;
  if (o.zoneType === 'house' && o.house !== 'auto') z.house = o.house;
  if ((o.zoneType === 'house' || o.zoneType === 'shop') && o.count !== '') z.count = Math.max(0, Math.round(+o.count) || 0);
  if (o.variant && D.ZONE_VARIANTS[o.zoneType]?.some(v => v[0] === o.variant)) z.variant = o.variant;
  commit(d => d.zones.push(z));
}
const overlaps = (a, b) => a.x0 < b.x1 - 0.01 && a.x1 > b.x0 + 0.01 && a.z0 < b.z1 - 0.01 && a.z1 > b.z0 + 0.01;
const touches = (a, b) => {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  return (Math.abs(ox) < 0.01 && oz >= SNAP - 0.01) || (Math.abs(oz) < 0.01 && ox >= SNAP - 0.01);
};
function roomRect(a, b) { return { x0: snap(Math.min(a[0], b[0])), x1: snap(Math.max(a[0], b[0])), z0: snap(Math.min(a[1], b[1])), z1: snap(Math.max(a[1], b[1])) }; }
function addRoom(r) {
  if (r.x1 - r.x0 < 1.5 || r.z1 - r.z0 < 1.5) return S.app.toast('Cômodo pequeno demais (mínimo 1,5 × 1,5 m).', 'info');
  if (S.d.buildings.some(b => b.rooms.some(q => overlaps(q, r)))) return S.app.toast('Cômodos não podem se sobrepor — encoste um no outro.', 'info');
  const room = { x0: r2(r.x0), x1: r2(r.x1), z0: r2(r.z0), z1: r2(r.z1), type: S.o.roomType };
  commit(d => {
    const near = d.buildings.filter(b => !scene(b) && b.rooms.some(q => touches(q, room)));
    if (!near.length) { const b = { id: D.newId('b'), rooms: [room] }; if (S.o.bStyle) b.style = S.o.bStyle; d.buildings.push(b); return; }
    const main = near[0];
    main.rooms.push(room);
    for (const o of near.slice(1)) { main.rooms.push(...o.rooms); d.buildings = d.buildings.filter(q => q !== o); }
  });
}

// ------------------------------------------------------------------ ponteiro
function onDown(ev) {
  if (S.busy) return;
  S.cv.setPointerCapture(ev.pointerId);
  const [x, z] = s2w(ev.offsetX, ev.offsetY);
  if (ev.button === 1) ev.preventDefault();
  if (ev.button === 1 || ev.button === 2 || S.tool === 'pan' || S.space) { S.pan = { sx: ev.offsetX, sy: ev.offsetY, cx: S.view.cx, cz: S.view.cz }; return; }
  if (ev.button !== 0) return;
  const o = S.o, t = S.tool;
  // traço clique-a-clique em andamento
  if (S.draft?.type === 'polyline' || S.draft?.type === 'poly') {
    const dr = S.draft, first = dr.pts[0], [fx, fy] = w2s(...first);
    if (dr.type === 'poly' && dr.pts.length >= 3 && Math.hypot(fx - ev.offsetX, fy - ev.offsetY) < 10) { finishDraft(); return; }
    dr.pts.push([x, z]); render(); return;
  }
  if (t === 'select') {
    const hit = hitTest(x, z);
    S.sel = hit; renderSide(); render();
    if (hit) S.drag = { at: [x, z], sx: ev.offsetX, sy: ev.offsetY, moved: false, sum: [0, 0] };
    return;
  }
  if (t === 'erase') { S.drag = { erase: true, any: false }; eraseAt(x, z); return; }
  if (t === 'road' || (t === 'water' && o.water === 'river') || t === 'relief') {
    S.draft = { type: 'stroke', pts: [[x, z]], sx: ev.offsetX, sy: ev.offsetY, moved: false, width: t === 'road' ? o.roadWidth : t === 'relief' ? o.reliefRadius * 2 : o.riverWidth, color: t === 'road' ? ROAD_COLOR[o.roadKind] : t === 'relief' ? 'rgba(150,110,60,.45)' : 'rgba(45,127,168,.8)' };
    return;
  }
  if (t === 'water' || t === 'room' || (t === 'zone' && o.zoneShape === 'rect')) { S.draft = { type: 'box', a: [x, z], b: [x, z], ellipse: t === 'water' && o.water !== 'sea' }; return; }
  if (t === 'zone' && o.zoneShape === 'lasso') { S.draft = { type: 'lasso', pts: [[x, z]] }; return; }
  if (t === 'zone') { S.draft = { type: 'poly', pts: [[x, z]] }; setHint('Clique para acrescentar cantos · clique no 1º ponto, duplo clique ou Enter fecha · Esc cancela'); render(); return; }
  if (t === 'point') { S.draft = { type: 'aim', at: [x, z], cursor: [x, z], sx: ev.offsetX, sy: ev.offsetY }; render(); }
}
function onMove(ev) {
  const [x, z] = s2w(ev.offsetX, ev.offsetY);
  S.stat.textContent = `x ${x.toFixed(1)} · z ${z.toFixed(1)} m · zoom ${S.view.k.toFixed(1)} px/m`;
  if (S.pan) { S.view.cx = S.pan.cx - (ev.offsetX - S.pan.sx) / S.view.k; S.view.cz = S.pan.cz - (ev.offsetY - S.pan.sy) / S.view.k; render(); return; }
  const dr = S.draft;
  if (S.drag?.erase && ev.buttons & 1) { eraseAt(x, z); return; }
  if (S.drag && S.sel && ev.buttons & 1) {
    const s = findSel(S.sel); if (!s || scene(s.b || s.el)) return;
    if (!S.drag.moved && Math.hypot(ev.offsetX - S.drag.sx, ev.offsetY - S.drag.sy) < 4) return; // clique, não arrasto
    if (s.kind === 'rooms') {
      // a construção inteira anda na grade dos cômodos
      S.drag.sum[0] += x - S.drag.at[0]; S.drag.sum[1] += z - S.drag.at[1]; S.drag.at = [x, z];
      const sn = [snap(S.drag.sum[0]), snap(S.drag.sum[1])], prev = S.drag.sumSnap || [0, 0];
      const dx = sn[0] - prev[0], dz = sn[1] - prev[1];
      if (!dx && !dz) return;
      if (!S.drag.moved) { snapshot(); S.drag.moved = true; }
      translate(s, dx, dz); S.drag.sumSnap = sn;
    } else {
      if (!S.drag.moved) { snapshot(); S.drag.moved = true; }
      translate(s, x - S.drag.at[0], z - S.drag.at[1]); S.drag.at = [x, z];
    }
    S.prevImg = null; render();
    return;
  }
  if (!dr) return;
  if (dr.type === 'stroke') {
    if (Math.hypot(ev.offsetX - dr.sx, ev.offsetY - dr.sy) > 4) dr.moved = true;
    const last = dr.pts[dr.pts.length - 1];
    if (Math.hypot(last[0] - x, last[1] - z) > Math.max(0.4, 3 / S.view.k)) dr.pts.push([x, z]);
  } else if (dr.type === 'box') {
    dr.b = [x, z];
    if (S.tool === 'room') { const r = roomRect(dr.a, dr.b); dr.snapRect = r; dr.bad = S.d.buildings.some(b => b.rooms.some(q => overlaps(q, r))); }
  } else if (dr.type === 'lasso') { const last = dr.pts[dr.pts.length - 1]; if (Math.hypot(last[0] - x, last[1] - z) > Math.max(0.5, 4 / S.view.k)) dr.pts.push([x, z]); }
  else if (dr.type === 'polyline' || dr.type === 'poly') dr.cursor = [x, z];
  else if (dr.type === 'aim') dr.cursor = [x, z];
  render();
}
function onUp(ev) {
  if (S.pan) { S.pan = null; return; }
  if (S.drag) {
    const s = S.drag.moved && S.sel && findSel(S.sel);
    // construção movida por cima de outra: volta
    if (s?.kind === 'rooms' && S.d.buildings.some(b => b !== s.b && b.rooms.some(q => s.b.rooms.some(r => overlaps(q, r))))) { S.drag = null; undo(); S.app.toast('A construção ficaria por cima de outra.', 'info'); return; }
    if (S.drag.moved) changed();
    S.drag = null; return;
  }
  const dr = S.draft;
  if (!dr) return;
  const t = S.tool, o = S.o;
  if (dr.type === 'stroke') {
    if (!dr.moved) {
      if (t === 'relief') { S.draft = null; commit(d => d.relief.push({ id: D.newId('h'), mode: o.reliefMode, radius: o.reliefRadius, height: o.reliefHeight, pts: [dr.pts[0].map(r2)] })); return; }
      S.draft = { type: 'polyline', pts: [dr.pts[0]], width: dr.width, color: dr.color };
      setHint('Clique para acrescentar pontos · duplo clique ou Enter termina · Esc cancela'); render(); return;
    }
    S.draft = null;
    if (t === 'relief') commit(d => d.relief.push({ id: D.newId('h'), mode: o.reliefMode, radius: o.reliefRadius, height: o.reliefHeight, pts: D.cleanStroke(dr.pts, 0.6) }));
    else addStroke(dr.pts);
    render(); return;
  }
  if (dr.type === 'box') {
    S.draft = null;
    const [a, b] = [dr.a, dr.b];
    if (Math.abs(b[0] - a[0]) < 0.8 && Math.abs(b[1] - a[1]) < 0.8) { render(); return; }
    if (t === 'room') addRoom(roomRect(a, b));
    else if (t === 'zone') { const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]); addZone([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]); }
    else if (t === 'water' && o.water === 'sea') {
      const half = S.d.size / 2, [CX, CZ] = S.d.center, e = 4;
      let x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
      if (x0 < CX - half + e) x0 = CX - half; if (x1 > CX + half - e) x1 = CX + half; if (z0 < CZ - half + e) z0 = CZ - half; if (z1 > CZ + half - e) z1 = CZ + half;
      commit(d => d.waters.push({ id: D.newId('w'), kind: 'sea', x0: r2(x0), x1: r2(x1), z0: r2(z0), z1: r2(z1) }));
    } else if (t === 'water') {
      let rx = Math.abs(b[0] - a[0]) / 2, rz = Math.abs(b[1] - a[1]) / 2;
      if (ev.shiftKey) rx = rz = Math.max(rx, rz);
      commit(d => d.waters.push({ id: D.newId('w'), kind: o.water === 'swamp' ? 'swamp' : 'lake', cx: r2((a[0] + b[0]) / 2), cz: r2((a[1] + b[1]) / 2), rx: r2(Math.max(1.5, rx)), rz: r2(Math.max(1.5, rz)), rot: 0 }));
    }
    render(); return;
  }
  if (dr.type === 'lasso') { S.draft = null; addZone(D.simplify(dr.pts, 0.5)); render(); return; }
  if (dr.type === 'aim') {
    S.draft = null;
    const moved = Math.hypot(ev.offsetX - dr.sx, ev.offsetY - dr.sy) > 8;
    const rot = moved ? Math.round(Math.atan2(dr.cursor[0] - dr.at[0], dr.cursor[1] - dr.at[1]) * 180 / Math.PI / 15) * 15 : o.pointRot;
    const p = { id: D.newId('p'), type: o.pointType, x: r2(dr.at[0]), z: r2(dr.at[1]), rot: ((rot % 360) + 360) % 360 };
    if (o.pointType === 'monster') p.monster = o.monster;
    commit(d => d.points.push(p));
  }
}
function finishDraft() {
  const dr = S.draft;
  S.draft = null; setHint(null);
  if (!dr) return render();
  const pts = dr.pts.filter((p, i) => !i || Math.hypot(p[0] - dr.pts[i - 1][0], p[1] - dr.pts[i - 1][1]) > 0.3);
  if (dr.type === 'poly') addZone(pts);
  else if (dr.type === 'polyline' && pts.length >= 2) {
    if (S.tool === 'relief') commit(d => d.relief.push({ id: D.newId('h'), mode: S.o.reliefMode, radius: S.o.reliefRadius, height: S.o.reliefHeight, pts: pts.map(p => p.map(r2)) }));
    else { const o = S.o; const clean = pts.map(p => p.map(r2)); if (S.tool === 'road') commit(d => d.roads.push({ id: D.newId('r'), kind: o.roadKind, width: o.roadWidth, pts: clean })); else commit(d => d.waters.push({ id: D.newId('w'), kind: 'river', width: o.riverWidth, pts: clean })); }
  }
  render();
}
function eraseAt(x, z) {
  const hit = hitTest(x, z);
  if (!hit) return;
  if (!S.drag.any) { snapshot(); S.drag.any = true; }
  removeSel(hit);
  S.sel = null;
  S.prevImg = null; S.app.mapDraw.current = S.d; renderSide(); render();
}
function onWheel(ev) {
  ev.preventDefault();
  const [x, z] = s2w(ev.offsetX, ev.offsetY);
  const f = Math.exp(-ev.deltaY * 0.0015);
  S.view.k = clampN(S.view.k * f, 0.15, 60);
  S.view.cx = x - (ev.offsetX - S.cv.clientWidth / 2) / S.view.k;
  S.view.cz = z - (ev.offsetY - S.cv.clientHeight / 2) / S.view.k;
  render();
}
function onKey(ev) {
  if (!S.el) return;
  ev.stopPropagation(); // a mesa não recebe atalhos enquanto a prancheta está aberta
  const typing = ev.target?.closest?.('input, textarea, select, [contenteditable]');
  if (ev.type === 'keyup') { if (ev.code === 'Space') S.space = false; return; }
  if (typing) { if (ev.key === 'Escape') ev.target.blur(); return; }
  const k = ev.key.toLowerCase();
  if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k === 'y') { ev.preventDefault(); redo(); return; }
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.code === 'Space') { S.space = true; ev.preventDefault(); return; }
  if (ev.key === 'Escape') { ev.preventDefault(); if (S.draft) { S.draft = null; setHint(null); } else S.sel = null; renderSide(); render(); return; }
  if (ev.key === 'Enter') { if (S.draft?.type === 'poly' || S.draft?.type === 'polyline') { ev.preventDefault(); finishDraft(); } return; }
  if (ev.key === 'Delete' || ev.key === 'Backspace') {
    ev.preventDefault();
    if (S.draft?.pts?.length > 1 && (S.draft.type === 'poly' || S.draft.type === 'polyline')) { S.draft.pts.pop(); render(); return; }
    if (S.sel && findSel(S.sel)) { const sel = S.sel; S.sel = null; commit(() => removeSel(sel)); }
    return;
  }
  if (k === 'r') {
    const s = S.sel && findSel(S.sel);
    if (s?.kind === 'points') { commit(() => { s.el.rot = ((s.el.rot || 0) + (ev.shiftKey ? 315 : 45)) % 360; }); return; }
    if (S.tool === 'point') { S.o.pointRot = (S.o.pointRot + (ev.shiftKey ? 315 : 45)) % 360; renderSide(); }
    return;
  }
  if (KEYS[k]) { setTool(KEYS[k]); return; }
  if (/^[1-9]$/.test(ev.key) && TOOLS[+ev.key - 1]) setTool(TOOLS[+ev.key - 1][0]);
}
function setHint(text) { if (!S.hint) return; S.hint.textContent = text || ''; S.hint.style.display = text ? 'block' : 'none'; }
export function setTool(id) {
  if (!TOOLS.some(t => t[0] === id)) return;
  S.tool = id; S.draft = null; setHint(null);
  for (const b of S.el?.querySelectorAll('.md-tools button') || []) b.classList.toggle('active', b.dataset.tool === id);
  S.cv && (S.cv.style.cursor = id === 'pan' ? 'grab' : id === 'select' ? 'default' : 'crosshair');
  renderSide(); render();
}

// ------------------------------------------------------------------ painel lateral
const sel = (options, value, onchange, attrs = {}) => { const s = h('select', { onchange: e => onchange(e.target.value), ...attrs }, options.map(([v, l]) => h('option', { value: v }, l))); s.value = value; return s; };
const num = (value, min, max, step, onchange, attrs = {}) => h('input', { type: 'number', value: String(value), min: String(min), max: String(max), step: String(step), onchange: e => onchange(+e.target.value), ...attrs });
const chk = (label, value, onchange, attrs = {}) => h('label', h('input', { type: 'checkbox', checked: !!value, onchange: e => onchange(e.target.checked), ...attrs }), ' ', label);
function zoneExtras(t, get, set) {
  const out = [];
  if (t === 'shop') out.push(h('span', 'Tipo'), sel(establishmentChoices(S.d.style), get('est') || 'shop', v => set('est', v), { 'data-opt': 'est' }));
  if (t === 'house') out.push(h('span', 'Casas'), sel(D.HOUSE_KINDS.filter(k => S.d.style === 'modern' || k[0] !== 'apartment'), get('house') || 'auto', v => set('house', v), { 'data-opt': 'house' }));
  if (t === 'house' || t === 'shop') out.push(h('span', 'Quantas'), h('input', { type: 'number', min: '0', max: '60', placeholder: t === 'house' ? 'auto (enche)' : '1', value: get('count') ?? '', 'data-opt': 'count', onchange: e => set('count', e.target.value === '' ? '' : Math.max(0, Math.round(+e.target.value) || 0)) }));
  if (D.ZONE_VARIANTS[t]) out.push(h('span', 'Variante'), sel(D.ZONE_VARIANTS[t], get('variant') || D.ZONE_VARIANTS[t][0][0], v => set('variant', v), { 'data-opt': 'variant' }));
  return out;
}
function toolPanel() {
  const o = S.o, t = S.tool, box = h('div');
  const set = (k, v) => { o[k] = v; renderSide(); };
  const g = h('div.md-grid');
  if (t === 'road') g.append(h('span', 'Tipo'), sel(D.ROAD_KINDS.map(k => [k[0], k[1]]), o.roadKind, v => set('roadKind', v), { 'data-opt': 'roadKind' }), h('span', 'Largura (m)'), num(o.roadWidth, 1, 30, 0.5, v => set('roadWidth', clampN(v || 4, 1, 30)), { 'data-opt': 'roadWidth' }));
  if (t === 'water') {
    g.append(h('span', 'Água'), sel(D.WATER_TOOLS.map(w => [w[0], `${w[2]} ${w[1]}`]), o.water, v => set('water', v), { 'data-opt': 'water' }));
    if (o.water === 'river') g.append(h('span', 'Largura (m)'), num(o.riverWidth, 1.5, 60, 0.5, v => set('riverWidth', clampN(v || 6, 1.5, 60)), { 'data-opt': 'riverWidth' }));
  }
  if (t === 'zone') {
    g.append(h('span', 'Forma'), sel([['rect', '▭ Retângulo (arrastar)'], ['poly', '⬠ Polígono (clique a clique)'], ['lasso', '✍️ Livre (laço)']], o.zoneShape, v => set('zoneShape', v), { 'data-opt': 'zoneShape' }),
      h('span', 'Zona'), sel(Object.entries(D.ZONE_TYPES).map(([k, z]) => [k, `${z.icon} ${z.label}`]), o.zoneType, v => { o.variant = ''; set('zoneType', v); }, { 'data-opt': 'zoneType' }),
      ...zoneExtras(o.zoneType, k => o[k], set));
  }
  if (t === 'room') g.append(h('span', 'Cômodo'), sel(roomTypeChoices(), o.roomType, v => set('roomType', v), { 'data-opt': 'roomType' }), h('span', 'Construção'), sel([['', 'Estilo do mapa'], ['medieval', 'Medieval'], ['modern', 'Moderna']], o.bStyle, v => set('bStyle', v), { 'data-opt': 'bStyle' }));
  if (t === 'point') {
    g.append(h('span', 'Ponto'), sel(Object.entries(D.POINT_TYPES).map(([k, p]) => [k, `${p.icon} ${p.label}`]), o.pointType, v => set('pointType', v), { 'data-opt': 'pointType' }));
    if (o.pointType === 'monster') g.append(h('span', 'Monstro'), sel(MONSTERS.map(m => [m.id, m.name]), o.monster, v => set('monster', v), { 'data-opt': 'monster' }));
    g.append(h('span', 'Virado para'), h('span.md-dim', `${o.pointRot}° (R gira; arraste ao clicar para apontar)`));
  }
  if (t === 'relief') g.append(h('span', 'Modo'), sel([['raise', '⬆️ Elevar (morro)'], ['lower', '⬇️ Rebaixar (vale/fosso)']], o.reliefMode, v => set('reliefMode', v), { 'data-opt': 'reliefMode' }),
    h('span', 'Raio (m)'), num(o.reliefRadius, 1, 60, 0.5, v => set('reliefRadius', clampN(v || 6, 1, 60)), { 'data-opt': 'reliefRadius' }), h('span', 'Altura (m)'), num(o.reliefHeight, 0.1, 20, 0.1, v => set('reliefHeight', clampN(v || 1, 0.1, 20)), { 'data-opt': 'reliefHeight' }));
  const tip = { select: 'Clique para selecionar; arraste para mover; Del apaga. Cômodos movem a construção inteira (na grade).', erase: 'Clique ou arraste por cima do que quer apagar.', pan: 'Arraste para mover a vista; roda do mouse = zoom.', road: 'Arraste para desenhar à mão (fica suave). Clique sem arrastar = clique a clique; duplo clique ou Enter termina.', water: 'Rio: traço como a estrada. Lago/pântano: arraste a caixa (Shift = redondo). Mar: retângulo; perto da borda gruda nela.', zone: 'Zonas sem número enchem sozinhas (casas pelo tamanho; 1 estabelecimento).', room: 'Arraste retângulos (grade de 0,75 m). Cômodos encostados viram uma construção, com portas entre vizinhos e mobília pelo tipo.', point: 'Clique no mapa; arraste ao clicar para escolher a direção.', relief: 'Arraste para um espinhaço/vale; clique = morro redondo.' }[t];
  box.append(h('h4', TOOLS.find(x => x[0] === t)?.slice(1, 2)[0] + ' ' + (TOOLS.find(x => x[0] === t)?.[2].split(' (')[0] || '')), g, tip ? h('div.hint', tip) : null);
  return box;
}
function selPanel() {
  const s = S.sel && findSel(S.sel);
  if (!s) return null;
  const e = s.el, box = h('div');
  const upd = (fn) => commit(() => fn());
  const g = h('div.md-grid');
  if (scene(s.b || e)) g.append(h('span', '📌'), h('span.md-dim', 'Veio do mapa atual (já existe; não é gerado de novo sobre ele).'));
  if (s.kind === 'roads') g.append(h('span', 'Tipo'), sel(D.ROAD_KINDS.map(k => [k[0], k[1]]), e.kind, v => upd(() => { e.kind = v; })), h('span', 'Largura (m)'), num(e.width, 1, 30, 0.5, v => upd(() => { e.width = clampN(v || 4, 1, 30); })));
  if (s.kind === 'waters' && e.kind === 'river') g.append(h('span', 'Largura (m)'), num(e.width, 1.5, 60, 0.5, v => upd(() => { e.width = clampN(v || 6, 1.5, 60); })));
  if (s.kind === 'waters' && (e.kind === 'lake' || e.kind === 'swamp')) g.append(h('span', 'Tipo'), sel([['lake', 'Lago'], ['swamp', 'Pântano']], e.kind, v => upd(() => { e.kind = v; })), h('span', 'Raio X (m)'), num(e.rx, 1, 200, 0.5, v => upd(() => { e.rx = clampN(v || 3, 1, 200); })), h('span', 'Raio Z (m)'), num(e.rz, 1, 200, 0.5, v => upd(() => { e.rz = clampN(v || 3, 1, 200); })), h('span', 'Giro (°)'), num(Math.round((e.rot || 0) * 180 / Math.PI), -180, 180, 5, v => upd(() => { e.rot = r2((v || 0) * Math.PI / 180); })));
  if (s.kind === 'zones') {
    const set = (k, v) => upd(() => { if (v === '' || v === undefined) delete e[k]; else e[k] = v; });
    g.append(h('span', 'Zona'), sel(Object.entries(D.ZONE_TYPES).map(([k, z]) => [k, `${z.icon} ${z.label}`]), e.type, v => upd(() => { e.type = v; delete e.variant; })), ...zoneExtras(e.type, k => e[k], set));
  }
  if (s.kind === 'rooms') {
    const b = s.b;
    g.append(h('span', 'Cômodo'), sel(roomTypeChoices(), e.type, v => upd(() => { e.type = v; }), { 'data-sel': 'roomType' }), h('span', 'Tamanho'), h('span.md-dim', `${r2(e.x1 - e.x0)} × ${r2(e.z1 - e.z0)} m · ${b.rooms.length} cômodo(s) na construção`),
      h('span', 'Estilo'), sel([['', 'Do mapa'], ['medieval', 'Medieval'], ['modern', 'Moderna']], b.style || '', v => upd(() => { if (v) b.style = v; else delete b.style; })),
      h('span', 'Material'), sel([['', 'Automático'], ['wood', 'Madeira'], ['stone', 'Pedra'], ['brick', 'Tijolo'], ['plaster', 'Reboco'], ['concrete', 'Concreto']], b.material || '', v => upd(() => { if (v) b.material = v; else delete b.material; })),
      h('span', 'Telhado'), sel([['', 'Automático'], ['gable', 'Duas águas'], ['hip', 'Quatro águas'], ['flat', 'Laje'], ['shed', 'Uma água'], ['none', 'Sem telhado']], b.roof || '', v => upd(() => { if (v) b.roof = v; else delete b.roof; })));
  }
  if (s.kind === 'points') {
    g.append(h('span', 'Ponto'), sel(Object.entries(D.POINT_TYPES).map(([k, p]) => [k, `${p.icon} ${p.label}`]), e.type, v => upd(() => { e.type = v; })));
    if (e.type === 'monster') g.append(h('span', 'Monstro'), sel(MONSTERS.map(m => [m.id, m.name]), e.monster || 'goblin', v => upd(() => { e.monster = v; })));
    g.append(h('span', 'Nome'), h('input', { type: 'text', value: e.name || '', placeholder: '(automático)', onchange: ev => upd(() => { if (ev.target.value.trim()) e.name = ev.target.value.trim().slice(0, 60); else delete e.name; }) }), h('span', 'Giro (°)'), num(e.rot || 0, 0, 359, 15, v => upd(() => { e.rot = ((Math.round(v) % 360) + 360) % 360; })));
  }
  if (s.kind === 'relief') g.append(h('span', 'Modo'), sel([['raise', 'Elevar'], ['lower', 'Rebaixar']], e.mode, v => upd(() => { e.mode = v; })), h('span', 'Raio (m)'), num(e.radius, 1, 60, 0.5, v => upd(() => { e.radius = clampN(v || 4, 1, 60); })), h('span', 'Altura (m)'), num(e.height, 0.1, 20, 0.1, v => upd(() => { e.height = clampN(v || 1, 0.1, 20); })));
  const label = { roads: 'Estrada', waters: 'Água', zones: 'Zona', rooms: 'Cômodo', points: 'Ponto', relief: 'Relevo' }[s.kind];
  box.append(h('h4', `✳️ Selecionado: ${label}`), g, h('div.md-row',
    h('button', { 'data-act': 'del-sel', onclick: () => { const x = S.sel; S.sel = null; commit(() => removeSel(x)); } }, '🗑 Apagar'),
    s.kind === 'rooms' ? h('button', { onclick: () => { const bid = s.b.id; S.sel = null; commit(d => { d.buildings = d.buildings.filter(q => q.id !== bid); }); } }, '🗑 Construção inteira') : null));
  return box;
}
function autoPanel() {
  const d = S.d, a = d.auto;
  const set = (fn) => { snapshot(); fn(); changed(); };
  const counts = h('div.md-counts');
  for (const [id, label, icon, auto] of autoCountChoices(d.style, d.size)) {
    counts.append(h('span', { title: label }, `${icon} ${label}`), h('input', { type: 'number', min: '0', max: id.startsWith('house') ? '80' : '30', placeholder: `${auto} auto`, value: a.counts[id] ?? '', 'data-count': id, onchange: e => set(() => { if (e.target.value === '') delete a.counts[id]; else a.counts[id] = Math.max(0, Math.round(+e.target.value) || 0); }) }));
  }
  const det = h('details', ...(Object.keys(a.counts).length ? [{ open: true }] : []),
    h('summary', '🏢 Quantas de cada (o desenhado conta)'), counts,
    h('div.hint', 'O que você desenhou entra na conta (ex.: 3 zonas de casa = 3 casas a menos no automático). O resto vai ao longo das estradas, fora das zonas.'));
  return h('div',
    h('h4', '⚙️ Automático e opções'),
    h('div.md-grid',
      h('span', 'Completar'), chk('preencher o que não desenhei', a.fill, v => set(() => { a.fill = v; }), { 'data-opt': 'autofill' }),
      h('span', 'Árvores soltas'), sel(D.TREE_AMT, a.trees, v => set(() => { a.trees = v; }), { 'data-opt': 'trees' }),
      h('span', '🌾 Grama'), sel(GRASS_AMT, S.grass.amt, v => { S.grass.amt = v; }, { 'data-opt': 'grass' }),
      h('span', 'Incluir'), h('div', chk('NPCs', a.npcs, v => set(() => { a.npcs = v; })), ' ', chk('mobília', a.furnish, v => set(() => { a.furnish = v; })), ' ', chk('luzes', a.lights, v => set(() => { a.lights = v; }))),
    ),
    a.fill ? det : null);
}
function genPanel() {
  const st = D.drawingStats(S.d);
  const destOpts = [['new', 'Nova cena'], ['here', S.mode === 'over' ? 'Cena atual (sobre o mapa)' : 'Cena atual (no centro da vista)']];
  const status = h('div.md-dim', { 'data-out': 'status' });
  const rep = S.lastRes?.report;
  return h('div',
    h('h4', '✨ Gerar'),
    h('div.md-dim', `Desenhado: ${st.roads} estrada(s) · ${st.waters} água(s) · ${st.zones} zona(s) · ${st.buildings} construção(ões) com ${st.rooms} cômodo(s) · ${st.points} ponto(s) · ${st.relief} relevo(s)`),
    h('div.md-grid', { style: { marginTop: '6px' } },
      h('span', 'Destino'), sel(destOpts, S.dest, v => { S.dest = v; }, { 'data-opt': 'dest' }),
      h('span', 'Céu e clima'), chk('aplicar (dia/noite, névoa)', S.sky, v => { S.sky = v; })),
    h('div.md-row',
      h('button', { 'data-act': 'preview', title: 'Gera na memória e mostra por cima do desenho (paredes, árvores, pisos)', onclick: () => preview() }, S.prevImg && S.showPrev ? '🙈 Esconder prévia' : '👁 Prévia'),
      h('button.primary', { 'data-act': 'generate', onclick: () => generate(status) }, '✨ Gerar mapa')),
    status,
    rep ? h('div.md-report', { 'data-out': 'report' }, reportText(rep)) : null);
}
function reportText(r) {
  const zl = r.zones.map(z => `${D.ZONE_TYPES[z.type]?.icon || ''} ${z.fill ? `${z.placed} (encheu)` : `${z.placed}/${z.wanted}`}`).join(' · ');
  const ak = Object.entries(r.auto.kinds || {}).map(([k, n]) => `${k} ${n}`).join(', ');
  return [
    `${r.entities} objetos · ${r.npcs} NPCs · ${r.trees} árvores · ${r.bridges} ponte(s)`,
    zl ? `Zonas: ${zl}` : null,
    r.buildings.length ? `Cômodos: ${r.buildings.map(b => `${b.rooms} cômodos, ${b.doors} portas, ${b.furniture} móveis`).join(' · ')}` : null,
    r.auto.wanted ? `Automático: ${r.auto.placed}/${r.auto.wanted} construções${ak ? ` (${ak})` : ''}${r.auto.placed < r.auto.wanted ? ' — desenhe mais estradas ou aumente o mapa' : ''}` : null,
    r.warnings.length ? `⚠️ ${r.warnings.join(' · ')}` : null,
  ].filter(Boolean).map(t => h('div', t));
}
function renderSide() {
  if (!S.side) return;
  const top = S.side.scrollTop;
  clear(S.side);
  S.side.append(toolPanel(), selPanel() || '', autoPanel(), genPanel());
  S.side.scrollTop = top;
  syncTop();
}

// ------------------------------------------------------------------ barra de cima
function syncTop() {
  const t = S.el?.querySelector('.md-top');
  if (!t) return;
  const q = s => t.querySelector(s);
  if (document.activeElement !== q('[data-top=name]')) q('[data-top=name]').value = S.d.name;
  if (document.activeElement !== q('[data-top=size]')) q('[data-top=size]').value = String(S.d.size);
  q('[data-top=style]').value = S.d.style;
  q('[data-top=horror]').checked = !!S.d.horror;
  q('[data-top=night]').checked = !!S.d.night;
  if (document.activeElement !== q('[data-top=seed]')) q('[data-top=seed]').value = String(S.d.seed);
  q('[data-act=undo]').disabled = !S.undo.length; q('[data-act=redo]').disabled = !S.redo.length;
}
function topBar() {
  const upd = fn => { snapshot(); fn(); changed(); };
  return h('div.md-top',
    h('span.md-title', '✏️ Desenhar mapa'),
    h('input', { type: 'text', 'data-top': 'name', title: 'Nome do desenho', onchange: e => upd(() => { S.d.name = e.target.value.slice(0, 80) || 'Meu mapa'; }) }),
    h('label', 'Terreno', h('input', { type: 'number', min: '30', max: '600', step: '10', 'data-top': 'size', title: 'Lado do terreno (m)', onchange: e => upd(() => { S.d.size = clampN(Math.round(+e.target.value || 120), 30, 600); if (S.mode === 'over') refreshBg(); fit(); }) }), 'm'),
    h('label', 'Estilo', sel([['medieval', 'Medieval (vila)'], ['modern', 'Moderno (cidade)']], 'medieval', v => upd(() => { S.d.style = v; }), { 'data-top': 'style' })),
    h('label', h('input', { type: 'checkbox', 'data-top': 'horror', onchange: e => upd(() => { S.d.horror = e.target.checked; }) }), '🩸 Terror'),
    h('label', h('input', { type: 'checkbox', 'data-top': 'night', onchange: e => upd(() => { S.d.night = e.target.checked; }) }), '🌙 Noite'),
    h('label', 'Semente', h('input', { type: 'number', min: '1', 'data-top': 'seed', style: { width: '80px' }, onchange: e => upd(() => { S.d.seed = Math.max(1, Math.round(+e.target.value) || 1); }) }),
      h('button.mini', { title: 'Outra semente (mesmo desenho, detalhes diferentes)', onclick: () => upd(() => { S.d.seed = Math.floor(Math.random() * 999999) + 1; }) }, '🎲')),
    h('span', { style: { flex: '1' } }),
    h('button', { 'data-act': 'undo', title: 'Desfazer (Ctrl+Z)', onclick: undo }, '↶'),
    h('button', { 'data-act': 'redo', title: 'Refazer (Ctrl+Y)', onclick: redo }, '↷'),
    h('button', { title: 'Ajustar a vista ao mapa', onclick: fit }, '🔍'),
    h('button', { 'data-act': 'new', title: 'Desenho em branco', onclick: newDrawing }, '📄 Novo'),
    h('button', { 'data-act': 'save', title: 'Salvar na mesa (só o mestre vê)', onclick: save }, '💾 Salvar'),
    h('button', { 'data-act': 'open', title: 'Abrir um desenho salvo nesta mesa', onclick: ev => openList(ev.currentTarget) }, '📂 Abrir'),
    h('button', { 'data-act': 'over', title: 'Começar do mapa da cena atual (estradas, água, construções e florestas detectadas)', onclick: () => fromScene(true) }, '🖍️ Do mapa atual'),
    h('button', { 'data-act': 'close', title: 'Fechar (o desenho fica guardado até recarregar a página)', onclick: closeMapDraw }, '✕ Fechar'),
  );
}
async function newDrawing() {
  if (hasContent() && !(await confirm('Novo desenho', 'Apagar o desenho atual da prancheta? (o que foi salvo na mesa continua salvo)'))) return;
  snapshot();
  S.d = D.emptyDrawing({ size: S.d.size, style: S.d.style, counts: S.d.auto.counts });
  S.mode = 'new'; S.bg = null; S.bgEnts = null; S.dest = 'new'; S.sel = null;
  changed(); fit();
}
const hasContent = () => { const s = D.drawingStats(S.d); return s.roads + s.waters + s.zones + s.buildings + s.points + s.relief > 0; };
async function save() {
  try {
    const r = await S.app.socket.request('mapdraw.save', { drawing: S.d });
    S.d.id = r.id; S.app.mapDraw.current = S.d;
    S.app.toast(`💾 Desenho "${S.d.name}" salvo na mesa.`, 'ok');
  } catch (err) { S.app.toast('Não deu para salvar: ' + err.message, 'error'); }
}
async function openList(btn) {
  document.querySelector('.md-pop')?.remove();
  let list = [];
  try { list = (await S.app.socket.request('mapdraw.list', {})).list || []; } catch (err) { return S.app.toast(err.message, 'error'); }
  const pop = h('div.md-pop');
  const close = () => { pop.remove(); window.removeEventListener('pointerdown', out, true); };
  const out = ev => { if (!pop.contains(ev.target)) close(); };
  if (!list.length) pop.append(h('div.md-dim', 'Nenhum desenho salvo nesta mesa.'));
  for (const it of list) {
    pop.append(h('div.md-it', h('span', `${it.name} · ${it.size} m · ${new Date(it.updatedAt).toLocaleString('pt-BR')}`),
      h('button.mini', { 'data-open': it.id, onclick: async () => { close(); await loadSaved(it.id); } }, 'Abrir'),
      h('button.mini', { title: 'Apagar da mesa', onclick: async () => { if (!(await confirm('Apagar desenho', `Apagar "${it.name}" desta mesa?`))) return; try { await S.app.socket.request('mapdraw.delete', { id: it.id }); close(); S.app.toast('Desenho apagado.', 'ok'); } catch (err) { S.app.toast(err.message, 'error'); } } }, '🗑')));
  }
  document.body.append(pop);
  const r = btn.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth)) + 'px'; pop.style.top = (r.bottom + 4) + 'px';
  setTimeout(() => window.addEventListener('pointerdown', out, true), 0);
}
async function loadSaved(id) {
  try {
    const r = await S.app.socket.request('mapdraw.get', { id });
    snapshot();
    S.d = D.normalizeDrawing(r.drawing); S.d.id = id;
    S.mode = S.d.zones.concat(S.d.roads, S.d.waters, S.d.buildings).some(scene) ? 'over' : 'new';
    S.sel = null;
    if (S.mode === 'over') refreshBg(); else { S.bg = null; S.bgEnts = null; }
    changed(); fit();
    S.app.toast(`📂 "${S.d.name}" aberto.`, 'ok');
  } catch (err) { S.app.toast(err.message, 'error'); }
}
const sceneEntities = () => Object.values(S.app.store.scene?.entities || {});
function refreshBg() { S.bgEnts = sceneEntities(); S.bg = S.bgEnts.length ? entitiesImage(S.bgEnts, S.d) : null; }
async function fromScene(ask) {
  const ents = sceneEntities();
  if (!ents.length) return S.app.toast('A cena atual está vazia — desenhe do zero.', 'info');
  if (ask && hasContent() && !(await confirm('Desenhar sobre o mapa atual', 'Trocar o desenho da prancheta pelo que foi detectado na cena atual?'))) return;
  snapshot();
  const keepAuto = S.d.auto;
  S.d = drawingFromScene(ents, { name: `${S.app.store.scene?.name || 'Mapa'} (desenho)` });
  S.d.auto = { ...keepAuto, fill: false, trees: 'none' };
  S.mode = 'over'; S.dest = 'here'; S.sky = false; S.sel = null;
  refreshBg();
  changed(); fit();
  const st = D.drawingStats({ ...S.d, roads: S.d.roads.map(r => ({ ...r, src: null })), waters: S.d.waters.map(r => ({ ...r, src: null })), zones: S.d.zones.map(r => ({ ...r, src: null })) });
  S.app.toast(`🖍️ Detectado: ${st.roads} estrada(s), ${st.waters} água(s), ${st.zones} construção(ões)/floresta(s). Desenhe por cima; "Gerar" cria só o que é novo.`, 'ok', 6000);
}

// ------------------------------------------------------------------ prévia e geração
function runGenerator() {
  const over = S.mode === 'over' && S.dest === 'here';
  return generateFromDrawing(S.d, { skipScene: over, obstacles: over ? sceneObstacles(sceneEntities()) : [] });
}
function preview() {
  if (S.prevImg && S.showPrev) { S.showPrev = false; renderSide(); render(); return; }
  try {
    const t0 = performance.now();
    S.lastRes = runGenerator();
    S.prevImg = entitiesImage(S.lastRes.entities, S.d, { tokens: true });
    S.showPrev = true;
    S.lastRes.ms = Math.round(performance.now() - t0);
  } catch (err) { console.error('[desenho] prévia', err); S.app.toast('Falha na prévia: ' + err.message, 'error'); }
  renderSide(); render();
}
function applyGrass(ents) {
  const k = GRASS_K[S.grass.amt] ?? 1;
  for (const e of ents) {
    if (e.kind !== 'terrain') continue;
    const g = (e.grass ||= {});
    if (k === 0) g.enabled = false; else { g.enabled = true; g.density = Math.min(60, Math.round((g.density ?? 22) * k * 10) / 10); }
    if (S.grass.h > 0) g.height = S.grass.h;
  }
}
async function generate(status) {
  if (S.busy) return;
  const app = S.app, st = app.store;
  if (!st.isGM) return app.toast('Só o mestre gera mapas.', 'error');
  if (!hasContent() && !S.d.auto.fill) return app.toast('Desenhe alguma coisa (ou ligue o preenchimento automático).', 'info');
  S.busy = true;
  const say = t => { if (status) status.textContent = t; };
  try {
    say('Gerando…');
    const t0 = performance.now();
    const over = S.mode === 'over' && S.dest === 'here';
    let dx = 0, dz = 0;
    // "cena atual" sem ser sobre o mapa: o centro do desenho vai para o centro da vista
    if (S.dest === 'here' && !over) { const t = app.cameras.target, cs = cellMeters(st.scene); dx = Math.round(t.x / cs) * cs - S.d.center[0]; dz = Math.round(t.z / cs) * cs - S.d.center[1]; }
    const obstacles = S.dest === 'here' ? sceneObstacles(sceneEntities()).map(r => ({ x0: r.x0 - dx, x1: r.x1 - dx, z0: r.z0 - dz, z1: r.z1 - dz })) : [];
    const res = generateFromDrawing(S.d, { skipScene: over, obstacles });
    res.ms = Math.round(performance.now() - t0);
    S.lastRes = res;
    let ents = structuredClone(res.entities).filter(e => ENTITY_KINDS.includes(e.kind));
    applyGrass(ents);
    if (dx || dz) offsetEntities(ents, dx, dz);
    let sceneId;
    if (S.dest === 'new') {
      const base = S.sky ? res.scene : { bounds: res.scene.bounds, grid: res.scene.grid, background: res.scene.background };
      const r = await app.socket.request('scene.create', { scene: createScene({ ...base, name: S.d.name || 'Mapa desenhado' }) });
      sceneId = r.id;
    } else {
      sceneId = st.viewSceneId;
      if (!sceneId) throw new Error('Nenhuma cena aberta');
      if (sceneEntities().some(e => e.kind === 'terrain')) {
        const tNew = ents.find(e => e.kind === 'terrain');
        ents = ents.filter(e => e.kind !== 'terrain');
        if (tNew && app.terrain?.mergeGenerated) { say('Ampliando o terreno…'); await app.terrain.mergeGenerated(tNew).catch(err => console.warn('[desenho] terreno', err)); }
      }
      if (S.sky) { const out = {}; for (const k of ['environment', 'weather']) for (const [sub, v] of Object.entries(res.scene[k] || {})) out[`${k}.${sub}`] = v; await st.updateScene(sceneId, out); }
    }
    // V6 (26): NPCs easter egg (raros, 1 de cada por mapa) — ponto central: npc/easterEggs.js
    try { const { eggsForGenerated } = await import('../npc/easterEggs.js'); await eggsForGenerated(app, ents, { sceneId: S.dest === 'new' ? null : sceneId }); } catch (err) { console.warn('[desenho] easter eggs', err); }
    // NPCs vestidos antes de criar (mesmo elenco do gerador) e arte dos monstros pré-aquecida
    try { const { dressGenerated } = await import('../npc/cityFolk.js'); await dressGenerated(app, ents); } catch (err) { console.warn('[desenho] NPCs', err); }
    for (const id of new Set(ents.filter(e => e.monster?.id).map(e => e.monster.id))) await app.bestiary?.warm?.(id)?.catch?.(() => { });
    closeMapDraw();
    if (S.dest === 'new') st.viewScene(sceneId);
    const ids = await createInBatches(app, ents, sceneId, (n, total) => { say(`Criando objetos ${n}/${total}…`); app.mapDraw.progress = [n, total]; });
    setTimeout(() => dressNpcs(app, sceneId, ids), 300);
    app.mapDraw.lastGenerated = { sceneId, ids, report: res.report, ms: res.ms, at: Date.now() };
    // sobre o mapa: o que foi gerado agora já existe na cena (gerar de novo não duplica)
    if (over) { for (const k of ['roads', 'waters', 'zones', 'buildings', 'points', 'relief']) for (const e of S.d[k]) e.src = 'scene'; app.mapDraw.current = S.d; }
    const r = res.report;
    app.toast(`✏️ Mapa gerado do desenho: ${ents.length} objetos (${r.zones.reduce((a, z) => a + z.placed, 0)} nas zonas${r.auto.wanted ? `, automático ${r.auto.placed}/${r.auto.wanted}` : ''}). Reabra a prancheta para ajustar.`, 'ok', 6000);
    if (r.warnings.length) app.toast('⚠️ ' + r.warnings.slice(0, 3).join(' · '), 'info', 7000);
  } catch (err) {
    console.error('[desenho] gerar', err);
    app.toast('Erro ao gerar o mapa: ' + err.message, 'error');
    say('');
  } finally { S.busy = false; }
}

// ------------------------------------------------------------------ abrir / fechar
/**
 * Abre a prancheta. opts: { size, style, horror, counts, grass, sky, seed } (do diálogo do gerador) ou { over: true }
 * (começa do mapa da cena atual). Sem opções, continua o último desenho.
 */
export function openMapDraw(app, opts = {}) {
  S.app = app;
  if (!app.store.isGM) { app.toast('Só o mestre desenha mapas.', 'info'); return; }
  if (S.el) return;
  injectStyle();
  const prev = app.mapDraw.current;
  S.d = prev ? D.normalizeDrawing(prev) : D.emptyDrawing({ size: opts.size || 120, style: opts.style || 'medieval', horror: opts.horror, counts: opts.counts, seed: opts.seed });
  if (prev?.id) S.d.id = prev.id;
  if (!prev && opts.grass) S.grass = { ...opts.grass };
  if (opts.sky !== undefined) S.sky = opts.sky;
  S.undo = []; S.redo = []; S.sel = null; S.draft = null; S.prevImg = null; S.lastRes = null;
  // pausa a cena 3D por trás (a prancheta cobre a tela toda)
  S.wasPaused = !!app.engine?.paused;
  if (app.engine) app.engine.paused = true;
  const tools = h('div.md-tools', TOOLS.map(([id, ic, title], i) => h('button', { 'data-tool': id, title: `${i + 1} · ${title}`, onclick: () => setTool(id) }, ic)));
  S.cv = h('canvas');
  S.stat = h('div.md-stat');
  S.hint = h('div.md-hint');
  const wrap = h('div.md-wrap', S.cv, S.stat, S.hint);
  S.side = h('div.md-side');
  S.el = h('div.md-overlay', topBar(), h('div.md-main', tools, wrap, S.side));
  document.body.append(S.el);
  S.g = S.cv.getContext('2d');
  S.cv.addEventListener('pointerdown', onDown);
  S.cv.addEventListener('pointermove', onMove);
  S.cv.addEventListener('pointerup', onUp);
  S.cv.addEventListener('dblclick', ev => { if (S.draft?.type === 'poly' || S.draft?.type === 'polyline') { S.draft.pts.pop(); finishDraft(); } ev.preventDefault(); });
  S.cv.addEventListener('contextmenu', ev => ev.preventDefault());
  S.cv.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  S.ro = new ResizeObserver(resize);
  S.ro.observe(wrap);
  resize();
  if (S.mode === 'over' && prev) refreshBg(); else if (!prev) { S.mode = 'new'; S.bg = null; }
  setTool(S.tool);
  fit();
  if (opts.over) fromScene(false);
}
export function closeMapDraw() {
  if (!S.el) return;
  window.removeEventListener('keydown', onKey, true);
  window.removeEventListener('keyup', onKey, true);
  S.ro?.disconnect();
  document.querySelector('.md-pop')?.remove();
  S.el.remove();
  S.el = null; S.cv = null; S.g = null; S.side = null;
  if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
  try { if (S.app?.engine) S.app.engine.paused = !!S.wasPaused; } catch { }
}

// ------------------------------------------------------------------ ajudas para testes (window.vtt.mapDraw.api)
/** Coordenadas de tela (página) de um ponto do mundo na prancheta. */
export function toClient(x, z) { const r = S.cv.getBoundingClientRect(); const [a, b] = w2s(x, z); return { x: r.left + a, y: r.top + b }; }
export function state() { return { d: S.d, tool: S.tool, view: { ...S.view }, sel: S.sel, mode: S.mode, dest: S.dest, report: S.lastRes?.report || null, undo: S.undo.length, redo: S.redo.length, open: !!S.el }; }
export function setDrawing(d) { snapshot(); S.d = D.normalizeDrawing(d); changed(); fit(); }
