// V8 (J-C, Fase 7) — Tóquio contemporânea: arranha-céus de vidro espelhado, fileira de izakayas de 3 a 5 andares num yokochō
// (janelas com interior falso, chōchin, letreiros verticais de kanji, fios de poste) e viaduto de trem elevado com trem que anda.
// Tudo é geometria fundida por material (corpo, brilho, letreiros, interiores): 2 a 5 desenhos por peça, sem sombra, sem luz real.
// Brilho de noite dos vidros e dos letreiros por materiais COMPARTILHADOS atualizados por um setInterval (sem variante de shader).
// Primitivas: 'jp-mirror-tower', 'jp-yokocho', 'jp-viaduct' (e 'pack:<id>', que é o que os geradores gravam nos mapas).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { mat, ctex, rng } from './kit3d.js';
import { Acc } from './jcGeo.js';
import { fakeInteriorGeometry, fakeInteriorMaterial } from '../engine/fakeInterior.js';
import { redBeacon } from './assetsTokyoTower.js';

registerFootprints({
  'jp-mirror-tower': [14, 14, 1, 'Arranha-céu de vidro', 'box'],
  'jp-yokocho': [16, 7, 1, 'Yokochō (fileira de izakayas)', 'box'],
  'jp-viaduct': [40, 6.4, 0, 'Viaduto de trem', 'none'],
});

// ------------------------------------------------------------------ brilho de noite (materiais compartilhados)
const NIGHT_MATS = []; // { m, day, night, prop }
let timer = 0, lastDay = -1;
function tickDay() {
  const d = globalThis.vtt?.environment?.daylight, day = typeof d === 'number' ? Math.min(1, Math.max(0, d)) : 0;
  if (Math.abs(day - lastDay) < 0.01) return;
  lastDay = day;
  const k = day * day * (3 - 2 * day);
  for (const q of NIGHT_MATS) { const v = q.night + (q.day - q.night) * k; if (q.prop === 'emissiveIntensity') q.m.emissiveIntensity = v; else q.m.color.setScalar(v); }
}
function night(m, prop, nightV, dayV) {
  if (!timer && typeof setInterval === 'function') { timer = setInterval(tickDay, 500); timer?.unref?.(); }
  NIGHT_MATS.push({ m, prop, night: nightV, day: dayV });
  return m;
}

// ------------------------------------------------------------------ arranha-céu de vidro espelhado
const PANES = 8, PANE_W = 1.5, FLOOR_H = 3.6; // textura de 8×8 painéis: 12 m × 28,8 m antes de repetir
const MIR_TINT = ['#ffffff', '#dff3e8', '#e8dcc8'];
function mirrorAtlas(emi) {
  return ctex('jpmirror-v8-' + (emi ? 'emi' : 'alb'), 512, 512, (c, W, H) => {
    const S = W / PANES, r = rng(4242);
    c.fillStyle = emi ? '#000000' : '#1b2027'; c.fillRect(0, 0, W, H);
    for (let j = 0; j < PANES; j++) for (let i = 0; i < PANES; i++) {
      const x = i * S, y = j * S, sp = Math.round(S * 0.2), mx = 2;
      const lit = r() < 0.28, warm = r() < 0.55, k = 0.9 + r() * 0.2;
      if (!emi) {
        c.fillStyle = '#3a4048'; c.fillRect(x, y, S, S);                     // laje / peitoril metálico
        const gr = c.createLinearGradient(0, y, 0, y + S - sp);              // vidro espelhado: céu claro em cima, escuro embaixo
        gr.addColorStop(0, `rgb(${Math.round(150 * k)},${Math.round(190 * k)},${Math.round(225 * k)})`);
        gr.addColorStop(0.5, `rgb(${Math.round(60 * k)},${Math.round(96 * k)},${Math.round(136 * k)})`);
        gr.addColorStop(1, `rgb(${Math.round(24 * k)},${Math.round(38 * k)},${Math.round(58 * k)})`);
        c.fillStyle = gr; c.fillRect(x + mx, y, S - 2 * mx, S - sp);
        c.fillStyle = '#0f1318'; c.fillRect(x, y, mx, S - sp); c.fillRect(x + S - mx, y, mx, S - sp); // montantes
      } else if (lit) {
        const gr = c.createLinearGradient(0, y, 0, y + S - sp);
        const [a, b] = warm ? ['#ffe9b8', '#e8b867'] : ['#f2f8ff', '#b9d3ee'];
        gr.addColorStop(0, a); gr.addColorStop(1, b);
        c.fillStyle = gr; c.fillRect(x + mx, y + 1, S - 2 * mx, S - sp - 1);
      }
    }
  }, { repeat: [1, 1] }); // repete (as UVs passam de 1)
}
function mirrorMat(tint) {
  return mat('jpmirror-mat' + tint, () => {
    const m = new THREE.MeshStandardMaterial({ color: MIR_TINT[tint] || MIR_TINT[0], map: mirrorAtlas(false), emissiveMap: mirrorAtlas(true), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.5, roughness: 0.16, metalness: 0.4, envMapIntensity: 1.6 });
    return night(m, 'emissiveIntensity', 1.5, 0.12);
  });
}
const DARK_UV = [0.06, 0.012]; // faixa de peitoril da última linha do atlas: cor lisa para topos e partes sem janela

/** Construtor de faixas de fachada com UV por metro (u = metros / 12, v = metros / 28,8) + deslocamento aleatório por prédio. */
class Mir {
  constructor(seed) { const r = rng(seed); this.uo = r(); this.vo = Math.floor(r() * PANES) / PANES; this.P = []; this.N = []; this.U = []; this.I = []; }
  _v(p, n, u, v) { this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.U.push(u, v); return this.P.length / 3 - 1; }
  /** Prisma de n lados (n=4: caixa alinhada aos eixos) de largura w, profundidade d, de y0 a y1, centrado em (cx, cz). */
  prism(cx, cz, w, d, n, y0, y1, top = true) {
    const pts = [];
    for (let i = 0; i < n; i++) { const a = Math.PI / n + (i / n) * Math.PI * 2; pts.push([cx + Math.cos(a) * (w / 2) * (n === 4 ? Math.SQRT2 : 1), cz + Math.sin(a) * (d / 2) * (n === 4 ? Math.SQRT2 : 1)]); }
    let s = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const nx = (q[1] - p[1]) / L, nz = -(q[0] - p[0]) / L;
      const u0 = s / (PANES * PANE_W) + this.uo, u1 = (s + L) / (PANES * PANE_W) + this.uo, v0 = y0 / (PANES * FLOOR_H) + this.vo, v1 = y1 / (PANES * FLOOR_H) + this.vo;
      const a = this._v([p[0], y0, p[1]], [nx, 0, nz], u0, v0), b = this._v([q[0], y0, q[1]], [nx, 0, nz], u1, v0), c = this._v([q[0], y1, q[1]], [nx, 0, nz], u1, v1), e = this._v([p[0], y1, p[1]], [nx, 0, nz], u0, v1);
      this.I.push(a, c, b, a, e, c);
      s += L;
    }
    if (top) { // topo liso (peitoril escuro): triângulos em leque
      const c0 = this._v([cx, y1, cz], [0, 1, 0], DARK_UV[0], DARK_UV[1]);
      const ring = pts.map(p => this._v([p[0], y1, p[1]], [0, 1, 0], DARK_UV[0], DARK_UV[1]));
      for (let i = 0; i < n; i++) this.I.push(c0, ring[(i + 1) % n], ring[i]);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setIndex(this.I);
    g.computeBoundingSphere();
    return g;
  }
}

function buildMirrorTower(p) {
  const w = Math.max(8, +p.w || 14), d = Math.max(8, +p.d || 14), h = Math.min(220, Math.max(30, +p.h || 80));
  const sil = ['slab', 'crown', 'twin', 'round'].includes(p.sil) ? p.sil : 'slab', seed = Math.round(+p.seed || (w * 31 + d * 17 + h)) | 0, tint = (+p.tint || 0) % 3;
  const M = new Mir(seed), T = new Acc(), RB = new Acc(); // T: aço e topos escuros; RB: luzes de aviação
  const g = new THREE.Group();
  const podH = Math.min(10.8, h * 0.14);
  M.prism(0, 0, w * 1.1, d * 1.1, 4, 0, podH, true);            // pódio (saguão) um pouco mais largo
  if (sil === 'slab') {
    M.prism(0, 0, w, d, 4, podH, h);
    M.prism(0, 0, w * 0.62, d * 0.62, 4, h, h + 3.6);            // casa de máquinas no topo
    T.box(w * 0.2, h + 5.2, d * 0.1, 0.5, 3.2, 0.5, '#2c2f35');   // antena curta
  } else if (sil === 'crown') {
    const h1 = h * 0.86;
    M.prism(0, 0, w, d, 4, podH, h1);
    M.prism(0, 0, w * 0.82, d * 0.82, 4, h1, h1 + h * 0.05);
    M.prism(0, 0, w * 0.6, d * 0.6, 4, h1 + h * 0.05, h1 + h * 0.1);
    M.prism(0, 0, w * 0.36, d * 0.36, 4, h1 + h * 0.1, h1 + h * 0.14);
    T.rod([0, h1 + h * 0.14, 0], [0, h1 + h * 0.14 + h * 0.16, 0], 0.18, '#aeb2b8');
  } else if (sil === 'twin') {
    const tw = w * 0.44;
    M.prism(-w * 0.28, 0, tw, d, 4, podH, h);
    M.prism(w * 0.28, 0, tw, d, 4, podH, h * 0.8);
    M.prism(0, 0, w * 0.2, d * 0.5, 4, h * 0.55, h * 0.55 + 2.8, true); // passarela entre as torres
    T.rod([-w * 0.28, h, 0], [-w * 0.28, h + 9, 0], 0.15, '#9ea2a8');
  } else { // round
    M.prism(0, 0, w, d, 14, podH, h);
    M.prism(0, 0, w * 0.7, d * 0.7, 14, h, h + h * 0.04);
    T.rod([0, h + h * 0.04, 0], [0, h + h * 0.04 + 10, 0], 0.16, '#9ea2a8');
  }
  const topY = sil === 'crown' ? h * 1.0 + h * 0.16 - h * 0.02 : sil === 'round' ? h + h * 0.04 + 10 : sil === 'twin' ? h + 9 : h + 5.2;
  RB.box(sil === 'slab' ? w * 0.2 : 0, topY + 0.35, sil === 'slab' ? d * 0.1 : 0, 0.5, 0.5, 0.5, '#ff2a1d');
  const mk = (geom, m) => { const o = new THREE.Mesh(geom, m); o.castShadow = false; o.receiveShadow = false; o.userData.noAO = true; g.add(o); return o; };
  mk(M.geometry(), mirrorMat(tint));
  if (T.P.length) mk(T.geometry(), mat('jpmir-steel', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.6 })));
  mk(RB.geometry(), redBeacon());
  return { object: g };
}
const defMirror = { label: 'Arranha-céu de vidro (Tóquio)', category: 'Tóquio', icon: '🏙️', collider: 'box', defaults: { w: 14, d: 14, h: 80, sil: 'slab', seed: 1, tint: 0 }, build: buildMirrorTower };
registerPrimitive('jp-mirror-tower', defMirror);
registerPrimitive('pack:jp-mirror-tower', { ...defMirror, hidden: true });

// ------------------------------------------------------------------ yokochō: fileira de izakayas de 3 a 5 andares
const SIGN_TXT = ['居酒屋', 'ラーメン', '焼鳥', 'カラオケ', 'スナック', '寿司', 'BAR', '麺処'];
const SIGN_BG = ['#fdf6e3', '#d62828', '#fdf6e3', '#1d3557', '#fdf6e3', '#e9a416', '#2b2d31', '#fdf6e3'];
const SIGN_FG = ['#c1121f', '#fdf6e3', '#1d3557', '#fdf6e3', '#7b2cbf', '#2b2d31', '#ff4fd8', '#0a7d4d'];
const SIGN_CELL_W = 128, SIGN_CELL_H = 640;
function signAtlas() {
  return ctex('jpyk-signs-v8', SIGN_CELL_W * SIGN_TXT.length, SIGN_CELL_H, (c, W, H) => {
    SIGN_TXT.forEach((t, i) => {
      const x = i * SIGN_CELL_W, chars = [...t];
      c.fillStyle = SIGN_BG[i]; c.fillRect(x, 0, SIGN_CELL_W, H);
      c.strokeStyle = SIGN_FG[i]; c.lineWidth = 8; c.strokeRect(x + 5, 5, SIGN_CELL_W - 10, H - 10);
      c.fillStyle = SIGN_FG[i]; c.textAlign = 'center'; c.textBaseline = 'middle';
      const fs = Math.min(92, (H - 40) / chars.length - 4);
      c.font = `bold ${fs}px "Yu Gothic", "Meiryo", "MS Gothic", "Noto Sans CJK JP", sans-serif`;
      chars.forEach((ch, k) => c.fillText(ch, x + SIGN_CELL_W / 2, 24 + (k + 0.5) * ((H - 40) / chars.length), SIGN_CELL_W - 20));
    });
  });
}
const signMat = () => mat('jpyk-signmat', () => night(new THREE.MeshStandardMaterial({ map: signAtlas(), emissiveMap: signAtlas(), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.25, roughness: 0.6, side: THREE.DoubleSide }), 'emissiveIntensity', 1.25, 0.25));
const ykGlowMat = () => mat('jpyk-glow', () => night(new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.4, 2.4, 2.4) }), 'color', 2.4, 0.7));
const ykBodyMat = () => mat('jpyk-body', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.08 }));
const poolMat = () => mat('jpyk-pool', () => {
  const t = ctex('jpyk-pool', 128, 128, (c, W, H) => { const gr = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2); gr.addColorStop(0, 'rgba(255,170,80,0.95)'); gr.addColorStop(0.45, 'rgba(255,120,50,0.35)'); gr.addColorStop(1, 'rgba(255,100,40,0)'); c.fillStyle = gr; c.fillRect(0, 0, W, H); });
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(0.9, 0.9, 0.9), polygonOffset: true, polygonOffsetFactor: -2 });
  return night(m, 'color', 0.9, 0.0);
});

const STUCCO = ['#6b5b4b', '#7a4e3a', '#556070', '#8a7a62', '#4d5a4f', '#6e4a52', '#7d6f5a', '#5a5f66'];
const NOREN = ['#1d3557', '#c1121f', '#2b2d31', '#0a7d4d', '#7b2cbf'];
const FL = 3.1; // altura do andar

function buildYokocho(p) {
  const seed = Math.round(+p.seed || 1) | 0, R = rng(seed * 7 + 13), L = 16, D = 7, n = Math.max(3, Math.min(5, Math.round(+p.n || 4)));
  const B = new Acc(), G = new Acc(), SG = { P: [], N: [], U: [], I: [] }, cards = [];
  // larguras dos prédios (soma = L)
  const raw = Array.from({ length: n }, () => 0.75 + R() * 0.5), sum = raw.reduce((a, b) => a + b, 0), ws = raw.map(v => v / sum * L);
  let x = -L / 2;
  const zF = D / 2; // face da frente
  const sign = (xc, y, hh, idx, dir) => { // placa vertical perpendicular à fachada, duas faces (dir = lado de x que a placa mostra primeiro)
    const w = 0.5, z0 = zF + 0.04, z1 = zF + 0.7, u0 = idx / SIGN_TXT.length, u1 = (idx + 1) / SIGN_TXT.length;
    for (const [sx, flip] of [[xc + 0.06, 0], [xc - 0.06, 1]]) {
      const b = SG.P.length / 3, nx = flip ? -1 : 1;
      const zs = flip ? [z1, z0] : [z0, z1];
      SG.P.push(sx, y, zs[0], sx, y, zs[1], sx, y + hh, zs[1], sx, y + hh, zs[0]);
      for (let k = 0; k < 4; k++) SG.N.push(nx, 0, 0);
      SG.U.push(u0, 0, u1, 0, u1, 1, u0, 1);
      SG.I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    void w; void dir;
    B.box(xc, y + hh + 0.06, zF + 0.37, 0.14, 0.05, 0.7, '#2b2d31'); // braço de ferro
    B.box(xc, y - 0.03, zF + 0.37, 0.14, 0.05, 0.7, '#2b2d31');
  };
  for (let i = 0; i < n; i++) {
    const w = ws[i], cx = x + w / 2, F = 3 + Math.floor(R() * 3), H = F * FL, col = STUCCO[Math.floor(R() * STUCCO.length)];
    B.box(cx, H / 2, 0, w - 0.06, H, D, col);                                     // corpo
    B.box(cx, H + 0.14, 0, w + 0.08, 0.28, D + 0.2, '#3a3d44');                   // beiral/parapeito
    // cada piso: faixa de laje escura
    for (let f = 1; f < F; f++) B.box(cx, f * FL, zF + 0.015, w - 0.02, 0.14, 0.06, '#2a2d33');
    // térreo: moldura da porta, noren, janela de papel acesa, chōchin
    const dx = cx + (R() < 0.5 ? -1 : 1) * w * 0.16, ndx = NOREN[Math.floor(R() * NOREN.length)];
    B.box(dx, 1.1, zF + 0.03, 1.3, 2.2, 0.06, '#3a2a20');
    B.box(dx, 1.0, zF + 0.065, 1.08, 1.96, 0.03, '#1d1a17');
    for (const k of [-0.36, 0, 0.36]) B.box(dx + k, 1.85, zF + 0.14, 0.33, 0.62, 0.02, ndx); // noren (3 faixas)
    B.box(dx, 2.24, zF + 0.1, 1.4, 0.1, 0.12, '#3a2a20');
    const wx = dx + (dx > cx ? -1 : 1) * (w * 0.33 + 0.1);
    if (Math.abs(wx - cx) < w / 2 - 0.45) G.box(wx, 1.15, zF + 0.04, Math.min(0.9, w * 0.22), 0.9, 0.03, R() < 0.7 ? '#ffd79a' : '#ffb870'); // janela de papel
    for (const k of [-0.5, 0.5]) { // chōchin pendurados
      const lx = dx + k * 0.95;
      B.box(lx, 2.62, zF + 0.4, 0.02, 0.3, 0.02, '#201a16');
      G.box(lx, 2.36, zF + 0.4, 0.26, 0.4, 0.26, '#c8140c');
    }
    // andares de cima: janelas com interior falso, às vezes sacada, ar-condicionado
    const nw = w > 4.1 ? 2 : 1;
    for (let f = 1; f < F; f++) for (let k = 0; k < nw; k++) {
      const wcx = nw === 1 ? cx : cx + (k ? 1 : -1) * w * 0.25, ww = nw === 1 ? Math.min(1.5, w - 1.2) : 1.05, wh = 1.2, wy = f * FL + 0.8 + wh / 2;
      B.box(wcx, wy, zF + 0.02, ww + 0.2, wh + 0.2, 0.04, '#23262c');             // moldura escura
      cards.push([wcx, wy, zF + 0.05, 0, 1, ww, wh, Math.floor(R() * 8), R() < 0.55 ? 1 : 0, 3.0, 3.0, -0.8, 2.9, 0]);
      if (R() < 0.35) { // sacada com grade
        B.box(wcx, f * FL + 0.5, zF + 0.4, ww + 0.5, 0.05, 0.05, '#4a4d54'); B.box(wcx, f * FL + 0.25, zF + 0.4, ww + 0.5, 0.04, 0.04, '#4a4d54');
        for (const sx of [-1, 1]) B.box(wcx + sx * (ww / 2 + 0.2), f * FL + 0.38, zF + 0.2, 0.04, 0.55, 0.4, '#4a4d54');
        B.box(wcx, f * FL + 0.05, zF + 0.22, ww + 0.5, 0.06, 0.44, '#33363c');
      } else if (R() < 0.4) B.box(wcx + ww * 0.55, f * FL + 0.55, zF + 0.22, 0.6, 0.4, 0.3, '#c9ccd1'); // ar-condicionado
    }
    // topo: caixa d'água e unidades de ar
    if (R() < 0.7) { B.box(cx - w * 0.2, H + 0.28 + 0.6, -0.8, 1.2, 1.2, 1.2, '#7a7f86'); B.box(cx - w * 0.2, H + 0.28 + 1.35, -0.8, 1.3, 0.12, 1.3, '#4a4d54'); }
    B.box(cx + w * 0.22, H + 0.28 + 0.3, 0.6, 0.9, 0.6, 0.5, '#c9ccd1');
    // placas verticais (1 ou 2 por prédio), uma na quina esquerda e às vezes outra na direita
    const idx = Math.floor(R() * SIGN_TXT.length);
    sign(x + 0.28, 3.4 + R() * 0.3, 2.6 + R() * 1.0, idx, 1);
    if (R() < 0.5) sign(x + w - 0.3, 4.2 + R() * 0.6, 2.4 + R() * 0.8, (idx + 3) % SIGN_TXT.length, -1);
    x += w;
  }
  // piso da vielinha (pedra molhada) à frente e fios de poste ao longo da rua, com consolos na fachada
  B.box(0, 0.05, zF + 0.85, L + 0.4, 0.1, 1.7, '#25272e');
  const wy = 6.3;
  for (const off of [0.55, 1.05]) {
    const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([-L / 2 + t * L, wy - 0.35 * 4 * t * (1 - t) - off * 0.1, zF + off]); }
    for (let i = 0; i < 12; i++) B.rod(pts[i], pts[i + 1], 0.012, '#0d0d0d');
  }
  for (let i = 0; i <= 4; i++) { const px = -L / 2 + (i / 4) * L; B.box(px, wy + 0.1, zF + 0.4, 0.06, 0.06, 0.8, '#4a4d54'); }
  const g = new THREE.Group();
  const mk = (geom, m, noRay) => { const o = new THREE.Mesh(geom, m); o.castShadow = false; o.receiveShadow = false; o.userData.noAO = true; if (noRay) o.raycast = () => { }; g.add(o); return o; };
  mk(B.geometry(), ykBodyMat());
  mk(G.geometry(), ykGlowMat());
  { const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(SG.P, 3)); sg.setAttribute('normal', new THREE.Float32BufferAttribute(SG.N, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(SG.U, 2)); sg.setIndex(SG.I); sg.computeBoundingSphere(); mk(sg, signMat()); }
  if (cards.length) { const fm = mk(fakeInteriorGeometry(cards), fakeInteriorMaterial(), true); fm.userData.noPick = true; }
  // poças de luz alaranjada no chão da vielinha (um quad por 3 m, aditivo, só de noite)
  const pg = new THREE.BufferGeometry(), PP = [], PU = [], PI = [];
  for (let i = 0; i < 5; i++) { const px = -L / 2 + 1.6 + i * 3.2, b = PP.length / 3, s = 1.7, zc = zF + 0.9; PP.push(px - s, 0.115, zc - s, px + s, 0.115, zc - s, px + s, 0.115, zc + s, px - s, 0.115, zc + s); PU.push(0, 0, 1, 0, 1, 1, 0, 1); PI.push(b, b + 2, b + 1, b, b + 3, b + 2); }
  pg.setAttribute('position', new THREE.Float32BufferAttribute(PP, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(PU, 2)); pg.setIndex(PI);
  { const nn = new Float32Array(PP.length); for (let i = 0; i < nn.length; i += 3) nn[i + 1] = 1; pg.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); }
  pg.computeBoundingSphere();
  mk(pg, poolMat(), true);
  return { object: g };
}
const defYokocho = { label: 'Yokochō (fileira de izakayas)', category: 'Tóquio', icon: '🏮', collider: 'box', defaults: { n: 4, seed: 1 }, build: buildYokocho };
registerPrimitive('jp-yokocho', defYokocho);
registerPrimitive('pack:jp-yokocho', { ...defYokocho, hidden: true });

// ------------------------------------------------------------------ viaduto de trem elevado com trem em movimento
const VIA_ROW = 0.0; // (reservado)
const viaBody = () => mat('jpvia-body', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.1 }));
const trainBody = () => mat('jpvia-train', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5 }));
const trainGlow = () => mat('jpvia-trainglow', () => night(new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.6, 1.6, 1.6) }), 'color', 1.6, 1.0));

function buildViaduct(p) {
  const Lv = Math.max(20, Math.min(200, +p.l || 60)), Y = Math.max(5.5, Math.min(12, +p.y || 7.4)), Wd = Math.max(4, Math.min(8, +p.w || 6.2)), gapMask = Array.isArray(p.skip) ? p.skip : [];
  const B = new Acc(), g = new THREE.Group();
  // tabuleiro (laje) com guarda-corpo e barreira acústica, brita e trilhos
  B.box(0, Y - 0.35, 0, Lv, 0.7, Wd, '#8b8d90');
  B.box(0, Y - 0.72, 0, Lv, 0.14, Wd * 0.58, '#6e7075');                         // viga central mais funda sob o tabuleiro
  for (const s of [-1, 1]) { B.box(0, Y + 0.45, s * (Wd / 2 - 0.1), Lv, 0.9, 0.18, '#a5a7aa'); B.box(0, Y + 0.95, s * (Wd / 2 - 0.1), Lv, 0.08, 0.2, '#4a4d54'); }
  B.box(0, Y + 0.08, 0, Lv, 0.16, Wd - 0.5, '#5f5e5b');                          // brita
  for (let q = -Lv / 2 + 0.3; q < Lv / 2; q += 0.7) B.box(q, Y + 0.19, 0, 0.14, 0.06, 2.0, '#4a3a2c'); // dormentes
  for (const s of [-0.72, 0.72]) B.box(0, Y + 0.26, s, Lv, 0.08, 0.08, '#b1b4b9'); // trilhos
  // pilares em T no eixo (o vão fica livre dos dois lados da rua); pulados nos cruzamentos (p.skip = [[x0, x1], …] em coordenadas locais)
  const span = 10;
  for (let x = -Lv / 2 + span / 2; x < Lv / 2; x += span) {
    if (gapMask.some(([a, b]) => x > a && x < b)) continue;
    B.box(x, (Y - 0.7) / 2, 0, 0.9, Y - 0.7, 0.9, '#8b8d90');
    B.box(x, Y - 0.9, 0, 1.3, 0.4, Wd * 0.8, '#8b8d90');
    B.box(x, 0.2, 0, 1.4, 0.4, 1.4, '#6e7075');
  }
  // postes de catenária e fio de contato
  for (let x = -Lv / 2 + 4; x < Lv / 2; x += 18) {
    for (const s of [-1, 1]) B.box(x, Y + 2.2, s * (Wd / 2 - 0.12), 0.16, 4.4, 0.16, '#4a4d54');
    B.box(x, Y + 4.35, 0, 0.1, 0.1, Wd - 0.2, '#4a4d54');
  }
  B.box(0, Y + 4.0, 0, Lv, 0.04, 0.04, '#222');
  const body = new THREE.Mesh(B.geometry(), viaBody()); body.castShadow = false; body.receiveShadow = false; body.userData.noAO = true; g.add(body);
  g.userData.animated = true;
  // trem de 4 vagões (prata, faixa verde, janelas acesas) que atravessa o viaduto e reaparece na outra ponta
  const NC = 4, CL = 6.2, TL = NC * CL + 0.2, T = new Acc(), TG = new Acc();
  for (let i = 0; i < NC; i++) {
    const cx = -TL / 2 + CL * (i + 0.5);
    T.box(cx, 0.35 + 1.7, 0, CL - 0.18, 3.1, 2.7, '#d9dde1');
    T.box(cx, 0.35 + 1.0, 0, CL - 0.16, 0.5, 2.74, '#78b92a');                    // faixa verde
    T.box(cx, 0.35 + 3.3, 0, CL - 0.3, 0.14, 2.3, '#4a4d54');                     // teto
    T.box(cx, 0.35 + 0.15, 0, CL - 0.5, 0.3, 2.4, '#2b2d31');                     // chassi
    for (let k = 0; k < 4; k++) for (const s of [-1, 1]) TG.box(cx - CL / 2 + 0.75 + k * 1.4, 0.35 + 2.15, s * 1.37, 0.95, 0.95, 0.03, '#ffe8b0'); // janelas
    if (i === 0 || i === NC - 1) TG.box(cx + (i ? 1 : -1) * (CL / 2 - 0.08), 0.35 + 1.0, 0, 0.04, 0.3, 1.2, '#ffffff'); // faróis
  }
  const train = new THREE.Group();
  for (const [geom, m] of [[T.geometry(), trainBody()], [TG.geometry(), trainGlow()]]) { const o = new THREE.Mesh(geom, m); o.castShadow = false; o.receiveShadow = false; o.userData.noAO = true; train.add(o); }
  train.position.y = Y - 0.05; // a base do chassi (0,35) apoia nos trilhos (topo em Y + 0,30)
  g.add(train);
  const dir = (+p.dir || 1) < 0 ? -1 : 1, speed = 9, cycle = (Lv + TL + 18) / speed;
  const tick = () => {
    const t = (Date.now() / 1000) % cycle, s = t * speed - TL / 2 - 4;
    train.position.x = dir * (-Lv / 2 + s);
    train.rotation.y = dir > 0 ? 0 : Math.PI;
    const xl = -Lv / 2 + s; train.visible = xl > -Lv / 2 - TL / 2 - 2 && xl < Lv / 2 + TL / 2 + 2;
  };
  tick();
  return { object: g, tick };
}
const defVia = { label: 'Viaduto de trem (Tóquio)', category: 'Tóquio', icon: '🚆', collider: 'none', defaults: { l: 60, y: 7.4, w: 6.2 }, build: buildViaduct };
registerPrimitive('jp-viaduct', defVia);
registerPrimitive('pack:jp-viaduct', { ...defVia, hidden: true });
void VIA_ROW;
export { buildMirrorTower, buildYokocho, buildViaduct };
