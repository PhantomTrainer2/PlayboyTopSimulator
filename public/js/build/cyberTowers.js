// V7 (U, 2; U3 marco 1): arranha-céu cyberpunk barato — uma primitiva ('cyber-tower') que monta o prédio com poucas malhas
// e já as funde por material (finishStatic → mergeStatic): corpo com janelas de um ATLAS emissivo compartilhado, faixas de
// neon por cor compartilhada, recuos/torres gêmeas/agulha, helipad ou antena com farol, e variante "destruído".
// V7 (U3): UM material para a pele do prédio. O atlas tem a área de janelas (metade esquerda) e a área de letreiros e LED
// (metade direita); a aço e a fuligem usam a célula escura do próprio atlas. Assim letreiro, LED, aço e fuligem são fundidos
// com a pele: um draw call por prédio em vez de ~10. Cada janela é um quad com UV de UMA célula (sem repetição de textura,
// então nada vaza para a área de letreiros). Nenhum shader novo: os materiais são criados e pré-aquecidos com o objeto.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { PI, geo, mat, glow, M, grp, ctex, rng, cyl, finishStatic } from './kit3d.js';
import './themeFootprints.js';

const NEON = ['#ff2fb0', '#00e5ff', '#b6ff00', '#ffd23f', '#9b5cff', '#ff4d4d', '#2bffb8'];
const NEON_HI = ['#ff2fb0', '#00e5ff', '#ff7a1a', '#b6ff00', '#9b5cff', '#ffd23f'];
const FLOOR_H = 3.4, WIN_W = 3.2; // metros por andar e por coluna de janela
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

/** W2-B: uma janela acesa com 1 ou 2 moradores (silhueta escura) e, às vezes, um implante de LED na têmpora ou na nuca. */
function figureCell(c, x0, y0, cw, chh, rf) {
  const warm = rf() < 0.6;
  c.globalAlpha = 0.95; c.fillStyle = warm ? '#ffcf8a' : '#bfe6ff'; c.fillRect(x0 + 3, y0 + 2, cw - 6, chh - 5);
  const n = rf() < 0.35 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const fx = x0 + (n === 1 ? cw / 2 + (rf() - 0.5) * 10 : cw * (k ? 0.7 : 0.3)), s = 0.85 + rf() * 0.25;
    c.fillStyle = '#0a0b12';
    c.beginPath(); c.arc(fx, y0 + chh * 0.36, 5.5 * s, 0, Math.PI * 2); c.fill(); // cabeça
    c.beginPath(); c.moveTo(fx - 10 * s, y0 + chh); c.quadraticCurveTo(fx - 9 * s, y0 + chh * 0.6, fx - 4 * s, y0 + chh * 0.55); c.lineTo(fx + 4 * s, y0 + chh * 0.55); c.quadraticCurveTo(fx + 9 * s, y0 + chh * 0.6, fx + 10 * s, y0 + chh); c.fill(); // ombros
    if (rf() < 0.5) { c.fillStyle = rf() < 0.5 ? '#00e5ff' : '#ff2fb0'; c.shadowColor = c.fillStyle; c.shadowBlur = 6; c.beginPath(); c.arc(fx + (rf() < 0.5 ? -4.5 : 4.5) * s, y0 + chh * 0.32, 1.8, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0; } // implante (LED)
  }
  c.globalAlpha = 1;
}

/** Atlas único da pele: janelas (16×16 células, a última escura), letreiros (6) e painéis de LED (2). */
function atlas() {
  const t = ctex('cybertower-atlas-u3', AW, AH, (c) => {
    c.fillStyle = '#05060a'; c.fillRect(0, 0, AW, AH);
    const r = rng(9001), N = 16, cw = WIN_PX / N, chh = AH / N, lit = new Uint8Array(N * N);
    const COLS = ['#ff2fb0', '#00e5ff', '#ff7a1a', '#b6ff00', '#cfe8ff', '#9b5cff', '#ffd23f', '#ffffff'];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const roll = r();
      if (i === N - 1 && j === N - 1) { c.globalAlpha = 1; c.fillStyle = '#0b0e16'; c.fillRect(i * cw, j * chh, cw, chh); continue; }
      if (roll < 0.62) { c.globalAlpha = 0.8 + r() * 0.2; c.fillStyle = COLS[Math.floor(r() * COLS.length)]; lit[j * N + i] = 1; }
      else if (roll < 0.72) { c.globalAlpha = 0.45; c.fillStyle = '#3a4a66'; } // persiana/tela
      else { c.globalAlpha = 1; c.fillStyle = '#0b0e16'; }
      c.fillRect(i * cw + 3, j * chh + 2, cw - 6, chh - 5);
    }
    c.globalAlpha = 1;
    // W2-B: moradores nas janelas acesas (silhueta com implante): só pintura da célula, mesmo material e mesma malha
    const rf = rng(9002);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (lit[j * N + i] && rf() < 0.16) figureCell(c, i * cw, j * chh, cw, chh, rf);
    for (let s = 0; s < SIGN_SLOTS; s++) signSlot(c, WIN_PX + s * SLOT_PX, s);
    for (let s = 0; s < LED_SLOTS; s++) ledSlot(c, WIN_PX + (SIGN_SLOTS + s) * SLOT_PX, NEON_HI[(s * 2 + 1) % NEON_HI.length]);
  });
  return t;
}
// V7 (Z, item 2 bairros): cor da fachada por prédio (p.wall, uma por bairro): o material é um por cor, compartilhado
let TOWER_WALL = null;
const facadeMat = () => { const c = TOWER_WALL || '#1d2230'; return mat('cybertower-facade-u3' + (TOWER_WALL ? '-' + c : ''), () => new THREE.MeshStandardMaterial({ color: c, map: atlas(), emissiveMap: atlas(), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 3.6, roughness: 0.55, metalness: 0.1 })); };
const fireMat = () => glow('#ff7a1a', 2.2, '#140800');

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

/** Fachada em grade: um quad por janela (cada um com UMA célula aleatória do atlas), e o topo na célula escura.
 *  Origem = centro da base; faces com normal para fora; y ∈ [0, h]. */
function facadeGeo(w, h, d) {
  return geo(`ctowq|${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`, () => {
    const P = [], N = [], U = [], I = [], rr = rng(Math.round(w * 31 + d * 17 + h * 3) + 7);
    const quad = (c0, c1, c2, c3, n, u0, u1, v0, v1, flip) => {
      const b = P.length / 3;
      for (const c of [c0, c1, c2, c3]) { P.push(c[0], c[1], c[2]); N.push(n[0], n[1], n[2]); }
      U.push(u0, v0, u1, v0, u1, v1, u0, v1);
      if (flip) I.push(b, b + 2, b + 1, b, b + 3, b + 2); else I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const sides = [[0, 0, 1, d / 2], [0, 0, -1, d / 2], [1, 0, 0, w / 2], [-1, 0, 0, w / 2]];
    for (const [nx, ny, nz, half] of sides) {
      const span = nx ? d : w, nc = Math.max(1, Math.round(span / WIN_W)), nr = Math.max(1, Math.round(h / FLOOR_H));
      const R = [nz, 0, -nx]; // direita vista de fora (up × n)
      const pt = (s, y) => [nx * half + R[0] * s, y, nz * half + R[2] * s];
      for (let c = 0; c < nc; c++) for (let r = 0; r < nr; r++) {
        const s0 = -span / 2 + c * span / nc, s1 = s0 + span / nc, y0 = r * h / nr, y1 = (r + 1) * h / nr;
        const ci = Math.floor(rr() * 16), rj = Math.floor(rr() * 16);
        quad(pt(s0, y0), pt(s1, y0), pt(s1, y1), pt(s0, y1), [nx, ny, nz], ci / 32, (ci + 1) / 32, 1 - (rj + 1) / 16, 1 - rj / 16, false);
      }
    }
    // topo: célula escura (a borda superior fica com o neon do próprio prédio)
    quad([-w / 2, h, -d / 2], [-w / 2, h, d / 2], [w / 2, h, d / 2], [w / 2, h, -d / 2], [0, 1, 0], DARK[0] - 0.015, DARK[0] + 0.015, DARK[1] - 0.02, DARK[1] + 0.02, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I);
    return g;
  });
}

function neonGlowMat(color) { return glow(color, 1.6, '#050505'); }
function neonEdges(g, x0, z0, w, d, h, color) {
  const m = neonGlowMat(color);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) M(g, geo('ctow-nb|' + h.toFixed(1), () => new THREE.BoxGeometry(0.14, h, 0.14)), m, x0 + sx * (w / 2), h / 2, z0 + sz * (d / 2));
  M(g, geo(`ctow-nr|${w.toFixed(1)}|${d.toFixed(1)}`, () => new THREE.BoxGeometry(w + 0.3, 0.22, d + 0.3)), m, x0, h, z0);
}

/** Corpo de um volume (pele + letreiro + LED + aço/fuligem, todos no material da pele). */
function volume(g, x, z, w, d, h, neon, dmg) {
  M(g, facadeGeo(w, h, d), facadeMat(), x, 0, z);
  neonEdges(g, x, z, w, d, h, neon);
  const key = Math.round(w * 7 + d * 3 + h);
  if (w >= 8 && h >= 20) {
    const sw = Math.min(5, w * 0.4), sh = Math.min(16, h * 0.22);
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
      M(g, cyl(Math.min(w, d) * 0.3, Math.min(w, d) * 0.3, 0.05, 20, true), glow('#ffd23f', 2.5, '#111'), 0, top + 0.18, 0);
    } else {
      const ax = w * 0.15;
      M(g, dcyl(0.1, 0.16, 8, 6), facadeMat(), ax, top + 4, 0);
      M(g, dbox(0.06, 0.06, 2.4), facadeMat(), ax, top + 8, 0);
      M(g, cyl(0.28, 0.28, 0.4, 8), glow('#ff2030', 4, '#200000'), ax, top + 8.3, 0); // farol vermelho (aviação)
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
  defaults: { w: 10, h: 7, base: 0, neon: '#ff2fb0', sign: 'NEON', glow: 4 },
  build: p => {
    const g = grp();
    const w = Math.max(3, +p.w || 10), h = Math.max(FLOOR_H, +p.h || FLOOR_H), base = +p.base || 0;
    const neon = p.neon || NEON_HI[0], skinH = h - FLOOR_H;
    if (skinH > 0.5) {
      M(g, facadeGeo(w * 0.96, skinH, 0.12), facadeMat(), 0, FLOOR_H, 0.06);
      M(g, geo(`ctow-top|${w.toFixed(1)}`, () => new THREE.BoxGeometry(w, 0.2, 0.24)), neonGlowMat(neon), 0, h, 0.06); // faixa de neon no topo
      for (const sx of [-1, 1]) M(g, geo('ctow-q|' + skinH.toFixed(1), () => new THREE.BoxGeometry(0.14, skinH, 0.16)), neonGlowMat(neon), sx * w * 0.48, FLOOR_H + skinH / 2, 0.08); // quinas
    }
    if (skinH >= 8) { // letreiro vertical e painel de LED (mesmo material da pele)
      const key = Math.round(w * 5 + h);
      const sw = Math.min(3.4, w * 0.32), sh = Math.min(15, skinH * 0.7);
      M(g, slotGeo(key % SIGN_SLOTS, sw, sh), facadeMat(), -w * 0.26, FLOOR_H + skinH * 0.55, 0.16);
      M(g, slotGeo(SIGN_SLOTS + (key & 1), w * 0.4, 1.8), facadeMat(), w * 0.22, h - 2.2, 0.15);
    }
    // brilho de cor no chão, em frente (sobre a calçada: topo em 0.06; fica acima dela)
    const r = Math.min(6, Math.max(2, +p.glow || 4));
    M(g, geo('cglowg|' + r.toFixed(1), () => new THREE.PlaneGeometry(r * 2, r * 2)), groundGlowMat(neon), 0, Math.max(0.02, 0.09 - base), 2.4, -PI / 2, 0, 0);
    return { object: finishStatic(g) };
  },
});
