// V8 (H1, 8.2.1) — peças do terror psicológico (layout 'psycho' do tipo 'horror', build/horrorPsycho.js): TV com estática azulada animada,
// janela tapada com tábuas diagonais e frestas de luar azul-gelo, espelho de aspecto refletivo, quadro torto, arranhões, papel de parede
// rasgado, azulejos rachados, poça escura (roughness 0,1), lâmpada pendurada e as variantes enferrujadas/tombadas da cadeira de rodas e da maca.
// Barato: geometrias fundidas por cor de vértice (CM/GM), texturas de canvas e materiais em cache (userData.shared), UM ShaderMaterial para
// todas as TVs (uniform de tempo atualizado no tick; nada alocado por quadro), nenhum passe de render extra (espelho = plano metálico com
// o ambiente da cena e uma textura de brilho; o "reflexo" dos pontos de luz vem do próprio PBR). Registradas como 'pack:psy-…'.
import * as THREE from 'three';
import { registerPrimitive, buildPrimitive } from '../engine/primitives.js';
import { PI, mat, M, grp, CM, ctex, plane, rng } from './kit3d.js';
import { GM } from './glowKit.js';
import '../engine/assetPack.js'; // cadeira de rodas e maca (base das variantes enferrujadas)
import './horrorPsycho.js';      // registra o layout 'psycho' e as pegadas (tamanhos) destas peças

const DEFS = {};
const def = (id, d) => { DEFS[id] = { category: 'Terror', ...d }; };
const clampN = (v, a, b, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : dflt; };

/** Decalque: plano com textura de canvas e alfa, sem escrever profundidade, colado à superfície por polygonOffset. */
const decalMat = (key, tex, extra = {}) => mat('psydec' + key, () => new THREE.MeshStandardMaterial({
  map: tex, transparent: true, depthWrite: false, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide, ...extra,
}));

// ---------------------------------------------------------------- texturas (canvas, cache por chave, determinísticas)
function mirrorTex(v) {
  return ctex('psy-mir' + v, 128, 256, (c, w, h) => {
    const r = rng(77 + v * 13);
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#26363d'); g.addColorStop(0.42, '#8ea3ac'); g.addColorStop(0.54, '#c9d8de'); g.addColorStop(1, '#233036');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // estrias de limpeza e prata descascada nas bordas
    for (let i = 0; i < 14; i++) { c.fillStyle = `rgba(255,255,255,${0.025 + r() * 0.04})`; c.fillRect(r() * w, 0, 2 + r() * 5, h); }
    for (let i = 0; i < 38; i++) {
      const x = r() < 0.5 ? r() * w * 0.2 : w - r() * w * 0.2, y = r() * h, q = 4 + r() * 16;
      const rg = c.createRadialGradient(x, y, 0, x, y, q); rg.addColorStop(0, 'rgba(6,12,14,0.6)'); rg.addColorStop(1, 'rgba(6,12,14,0)');
      c.fillStyle = rg; c.beginPath(); c.arc(x, y, q, 0, PI * 2); c.fill();
    }
    if (v === 1) {            // rachadura em estrela a partir de um impacto
      const ix = w * (0.3 + r() * 0.4), iy = h * (0.3 + r() * 0.25);
      c.strokeStyle = 'rgba(10,14,16,0.85)'; c.lineWidth = 1.4;
      for (let i = 0; i < 9; i++) {
        let x = ix, y = iy, a = (i / 9) * PI * 2 + r() * 0.4;
        c.beginPath(); c.moveTo(x, y);
        for (let s = 0; s < 6; s++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * (10 + r() * 22); y += Math.sin(a) * (10 + r() * 22); c.lineTo(x, y); }
        c.stroke();
      }
    } else if (v === 2) {     // um vulto pálido, quase invisível, atrás do vidro
      const fg = c.createLinearGradient(0, h * 0.25, 0, h * 0.95); fg.addColorStop(0, 'rgba(215,232,240,0.2)'); fg.addColorStop(1, 'rgba(215,232,240,0.03)');
      c.fillStyle = fg;
      c.beginPath(); c.ellipse(w * 0.52, h * 0.3, 13, 17, 0, 0, PI * 2); c.fill();
      c.beginPath(); c.moveTo(w * 0.28, h * 0.95); c.quadraticCurveTo(w * 0.3, h * 0.48, w * 0.52, h * 0.46); c.quadraticCurveTo(w * 0.74, h * 0.48, w * 0.76, h * 0.95); c.fill();
    }
  });
}

function frameTex(v) {
  return ctex('psy-frame' + v, 128, 160, (c, w, h) => {
    const r = rng(500 + v * 31);
    const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#6b5a42'); g.addColorStop(1, '#2f271c');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // manchas de umidade
    for (let i = 0; i < 12; i++) { c.fillStyle = `rgba(20,16,10,${0.1 + r() * 0.18})`; c.beginPath(); c.arc(r() * w, r() * h, 8 + r() * 28, 0, PI * 2); c.fill(); }
    c.fillStyle = '#17120d';
    const k = v % 6;
    if (k === 0 || k === 3) {   // retrato: busto escuro, rosto riscado
      c.beginPath(); c.ellipse(w / 2, h * 0.38, 20, 26, 0, 0, PI * 2); c.fill();
      c.beginPath(); c.moveTo(w * 0.18, h); c.quadraticCurveTo(w * 0.2, h * 0.62, w / 2, h * 0.6); c.quadraticCurveTo(w * 0.8, h * 0.62, w * 0.82, h); c.fill();
      c.strokeStyle = 'rgba(150,120,90,0.55)'; c.lineWidth = 1.5; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(w / 2 - 20 + i * 3, h * 0.28); c.lineTo(w / 2 + 14 - i * 2, h * 0.5); c.stroke(); }
    } else if (k === 1 || k === 4) {   // casa isolada num campo
      c.fillRect(0, h * 0.72, w, h * 0.28); c.fillRect(w * 0.3, h * 0.46, w * 0.4, h * 0.26);
      c.beginPath(); c.moveTo(w * 0.26, h * 0.47); c.lineTo(w / 2, h * 0.28); c.lineTo(w * 0.74, h * 0.47); c.fill();
      c.fillStyle = 'rgba(210,190,120,0.7)'; c.fillRect(w * 0.44, h * 0.55, 8, 12);
    } else {                           // grupo de crianças sem rosto
      for (let i = 0; i < 4; i++) { const x = w * (0.2 + i * 0.2); c.beginPath(); c.arc(x, h * 0.45, 9, 0, PI * 2); c.fill(); c.fillRect(x - 8, h * 0.52, 16, h * 0.4); }
    }
    c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 1; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(r() * w, 0); c.lineTo(r() * w, h); c.stroke(); }
  });
}

function scratchTex(v) {
  return ctex('psy-scr' + v, 256, 256, (c, w, h) => {
    const r = rng(900 + v * 7);
    c.clearRect(0, 0, w, h);
    const n = 4 + (v % 2), x0 = 70 + r() * 40;
    for (let pass = 0; pass < 2; pass++) {
      c.strokeStyle = pass === 0 ? 'rgba(205,200,184,0.6)' : 'rgba(14,11,9,0.92)'; c.lineWidth = pass === 0 ? 6 : 3.2; c.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const x = x0 + i * 24 + (pass === 0 ? 2 : 0);
        c.beginPath(); c.moveTo(x + r() * 6, 18 + r() * 10);
        c.bezierCurveTo(x + 14 + r() * 12, 80, x - 12 + r() * 14, 150, x + 8 + r() * 18, 235 - r() * 22);
        c.stroke();
      }
    }
    // lascas de reboco no pé das marcas
    c.fillStyle = 'rgba(190,185,170,0.55)'; for (let i = 0; i < 14; i++) c.fillRect(x0 + r() * 110, 225 + r() * 22, 2 + r() * 4, 1.5);
  });
}

function peelTex(v) {
  return ctex('psy-peel' + v, 256, 384, (c, w, h) => {
    const r = rng(1300 + v * 11);
    c.clearRect(0, 0, w, h);
    // pedaço rasgado: reboco exposto, mofo e a aba enrolada de papel
    const cx = w * 0.5, cy = h * 0.46, pts = [];
    for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2, rr = (0.75 + r() * 0.35) * (i % 2 ? 0.7 : 1); pts.push([cx + Math.cos(a) * w * 0.36 * rr, cy + Math.sin(a) * h * 0.4 * rr]); }
    c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
    c.fillStyle = 'rgba(84,80,70,0.92)'; c.fill(); c.strokeStyle = 'rgba(24,22,18,0.9)'; c.lineWidth = 3; c.stroke();
    for (let i = 0; i < 26; i++) {
      const x = cx + (r() - 0.5) * w * 0.6, y = cy + (r() - 0.5) * h * 0.6, q = 8 + r() * 26;
      const g = c.createRadialGradient(x, y, 0, x, y, q); g.addColorStop(0, `rgba(14,26,18,${0.35 + r() * 0.3})`); g.addColorStop(1, 'rgba(14,26,18,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, q, 0, PI * 2); c.fill();
    }
    // aba enrolada pendurada no alto
    c.fillStyle = 'rgba(148,144,124,0.9)'; c.beginPath(); c.moveTo(w * 0.22, h * 0.14); c.quadraticCurveTo(w * 0.5, h * 0.06, w * 0.78, h * 0.16); c.lineTo(w * 0.7, h * 0.27); c.quadraticCurveTo(w * 0.5, h * 0.2, w * 0.3, h * 0.28); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.moveTo(w * 0.3, h * 0.28); c.quadraticCurveTo(w * 0.5, h * 0.2, w * 0.7, h * 0.27); c.lineTo(w * 0.68, h * 0.31); c.quadraticCurveTo(w * 0.5, h * 0.24, w * 0.32, h * 0.32); c.closePath(); c.fill();
    // fiapos soltos e pontinhos de mofo em volta
    c.strokeStyle = 'rgba(120,116,100,0.7)'; c.lineWidth = 2; for (let i = 0; i < 5; i++) { const x = w * (0.2 + r() * 0.6); c.beginPath(); c.moveTo(x, h * 0.78 + r() * 8); c.lineTo(x + (r() - 0.5) * 14, h * 0.92 + r() * 20); c.stroke(); }
    for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(18,28,20,${0.15 + r() * 0.3})`; c.beginPath(); c.arc(r() * w, r() * h, 1 + r() * 3, 0, PI * 2); c.fill(); }
  });
}

function crackTex(v) {
  return ctex('psy-crack' + v, 256, 256, (c, w, h) => {
    const r = rng(1700 + v * 19);
    c.clearRect(0, 0, w, h);
    const g = c.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w * 0.48); g.addColorStop(0, 'rgba(0,0,0,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // azulejos faltando
    for (let i = 0; i < 3 + (v % 2); i++) {
      const x = 50 + r() * 140, y = 50 + r() * 140, s = 18 + r() * 22;
      c.fillStyle = 'rgba(11,12,12,0.82)'; c.save(); c.translate(x, y); c.rotate((Math.round(r() * 3) * PI) / 2 * 0 + (r() - 0.5) * 0.08); c.fillRect(-s / 2, -s / 2, s, s); c.strokeStyle = 'rgba(190,196,192,0.55)'; c.lineWidth = 2; c.strokeRect(-s / 2, -s / 2, s, s); c.restore();
    }
    // rachaduras ramificadas
    c.strokeStyle = 'rgba(6,6,6,0.9)'; c.lineCap = 'round';
    const branch = (x, y, a, len, lw) => {
      if (len < 10 || lw < 0.5) return;
      c.lineWidth = lw; c.beginPath(); c.moveTo(x, y);
      let px = x, py = y;
      for (let s = 0; s < 4; s++) { a += (r() - 0.5) * 0.9; px += Math.cos(a) * len / 4; py += Math.sin(a) * len / 4; c.lineTo(px, py); }
      c.stroke();
      if (r() < 0.8) branch(px, py, a + (r() < 0.5 ? 0.7 : -0.7), len * 0.6, lw * 0.65);
      if (r() < 0.45) branch(px, py, a, len * 0.7, lw * 0.7);
    };
    for (let i = 0; i < 3; i++) branch(w * (0.3 + r() * 0.4), h * (0.3 + r() * 0.4), r() * PI * 2, 70 + r() * 50, 3);
    c.fillStyle = 'rgba(70,66,58,0.5)'; for (let i = 0; i < 30; i++) c.fillRect(30 + r() * 190, 30 + r() * 190, 1 + r() * 3, 1 + r() * 3);
  });
}

const puddleAlpha = () => ctex('psy-pud', 128, 128, (c, w, h) => {
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
  const g = c.createRadialGradient(w / 2, h / 2, w * 0.18, w / 2, h / 2, w * 0.5); g.addColorStop(0, '#fff'); g.addColorStop(0.7, '#d8d8d8'); g.addColorStop(1, '#000');
  c.fillStyle = g; c.beginPath(); c.ellipse(w / 2, h / 2, w * 0.5, h * 0.46, 0.3, 0, PI * 2); c.fill();
}, { srgb: false });

// ---------------------------------------------------------------- TV de estática azulada (UM ShaderMaterial, uniform de tempo)
const TVU = { uTime: { value: 0 } };
const tvMat = () => mat('psytv-static', () => new THREE.ShaderMaterial({
  uniforms: TVU, fog: false,
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform float uTime; varying vec2 vUv;
    float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      float t = floor(uTime * 24.0);
      vec2 g = floor(vUv * vec2(110.0, 80.0));
      float n = h21(g + t * 1.37);
      float row = h21(vec2(floor(vUv.y * 80.0), t));
      float v = n * 0.72 + row * 0.28;
      float roll = smoothstep(0.0, 0.09, abs(fract(vUv.y * 0.8 - uTime * 0.28) - 0.5) - 0.38);
      v = mix(v, v * 0.35 + 0.4, 1.0 - roll);
      float scan = 0.84 + 0.16 * sin(vUv.y * 240.0);
      vec2 q = vUv - 0.5;
      vec3 col = vec3(0.30, 0.58, 1.0) * (0.22 + v * 1.18) * scan * (1.0 - dot(q, q) * 1.9);
      gl_FragColor = vec4(col, 1.0);
    }`,
}));
let _tvAcc = 0;
def('psy-tv', {
  label: 'TV com estática azulada', icon: '📺', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'psy-tv-body', (a, k) => {
      for (const [x, z] of [[-0.24, -0.2], [0.24, -0.2], [-0.24, 0.2], [0.24, 0.2]]) k.cyl(0.014, 0.014, 0.78, '#3b3f43', x, 0, z, 6);
      k.box(0.56, 0.04, 0.5, '#2d3033', 0, 0.78, 0);
      k.box(0.52, 0.02, 0.46, '#26292c', 0, 0.34, 0);
      k.box(0.6, 0.44, 0.48, '#1c1d1e', 0, 0.82, 0);
      k.box(0.54, 0.38, 0.02, '#0b0b0c', 0, 0.85, 0.245);
      k.rod([-0.05, 1.26, -0.05], [-0.26, 1.58, -0.12], 0.006, '#b4b8bb', 4);
      k.rod([0.05, 1.26, -0.05], [0.24, 1.55, -0.1], 0.006, '#b4b8bb', 4);
      k.box(0.05, 0.03, 0.02, '#3a3a3a', 0.22, 0.88, 0.25);
    }, 0.6, 0.3);
    const s = M(g, plane(0.44, 0.32), tvMat(), 0, 1.04, 0.262);
    s.castShadow = false; s.receiveShadow = false;
    return { object: g, tick: () => { _tvAcc++; TVU.uTime.value = performance.now() * 0.001; } };
  },
});

// ---------------------------------------------------------------- janela tapada com tábuas diagonais e frestas de luar
def('psy-boarded', {
  label: 'Janela tapada com tábuas (luar azul-gelo)', icon: '🪟', collider: 'none', defaults: { w: 1.1, h: 1.5, v: 0 },
  build: p => {
    const w = clampN(p.w, 0.6, 2.2, 1.1), h = clampN(p.h, 0.6, 2.4, 1.5), v = (p.v | 0) % 4;
    const key = `psyboard${w},${h},${v}`;
    const g = grp();
    const r = rng(300 + v * 17 + Math.round(w * 10) + Math.round(h * 10));
    const cols = ['#3a2d22', '#463727', '#2f261d', '#51402e'];
    CM(g, key + 'w', (a, k) => {
      const dk = '#241c15';
      k.box(w + 0.2, 0.1, 0.09, dk, 0, h, 0.045);
      k.box(w + 0.28, 0.08, 0.13, dk, 0, -0.08, 0.065);
      k.box(0.1, h, 0.09, dk, -(w / 2 + 0.05), 0, 0.045);
      k.box(0.1, h, 0.09, dk, w / 2 + 0.05, 0, 0.045);
      const sgn = v % 2 ? 1 : -1, th = sgn * (0.62 + r() * 0.22), n = 3 + (v & 1);
      const len = Math.hypot(w, h) + 0.3, pitch = 0.3 + r() * 0.05;
      const ux = Math.cos(th), uy = Math.sin(th), px = -uy, py = ux;
      for (let i = 0; i < n; i++) {
        const off = (i - (n - 1) / 2) * pitch, bw = 0.17 + r() * 0.06;
        k.box(len * (0.92 + r() * 0.08), bw, 0.04, cols[(i + v) % 4], px * off, h / 2 + py * off - bw / 2, 0.075, 0, 0, th);
      }
      if (v >= 2) { const th2 = -th * (0.9 + r() * 0.2); k.box(len * 0.8, 0.15, 0.04, cols[(v + 2) % 4], 0, h / 2 - 0.075, 0.115, 0, 0, th2); }
    }, 0.92, 0);
    GM(g, key + 'g', (a) => { a(new THREE.PlaneGeometry(w - 0.04, h - 0.04), '#4a86e0', 0, h / 2, 0.03); }, 1.5); // frestas de luar azul-gelo (HDR baixo: não estoura em branco)
    return g;
  },
});

// ---------------------------------------------------------------- espelho (plano metálico; sem passe extra de render)
// V8 (P11): com `refl` o vidro é REFLETIVO (userData.reflective): o motor atribui o cubemap da sonda mais próxima (a sala de espelhos tem uma, capturada
// na geração) e o SSR do ultra o inclui. O brilho emissivo cai para o reflexo mandar; sem `refl` o material continua idêntico ao de antes.
const mirrorMat = (v, refl = false) => mat((refl ? 'psymirrorR' : 'psymirror') + v, () => {
  const t = mirrorTex(v);
  if (!refl) return new THREE.MeshStandardMaterial({ map: t, color: '#c4d2d8', metalness: 0.94, roughness: 0.07, envMapIntensity: 2.4, emissive: new THREE.Color('#7f9aa6'), emissiveMap: t, emissiveIntensity: 0.5 });
  const m = new THREE.MeshStandardMaterial({ map: t, color: '#d4dfe3', metalness: 1, roughness: 0.04, envMapIntensity: 1.7, emissive: new THREE.Color('#7f9aa6'), emissiveMap: t, emissiveIntensity: 0.14 });
  m.userData.reflective = true;
  return m;
});
def('psy-mirror', {
  label: 'Espelho antigo (moldura escura)', icon: '🪞', collider: 'none', defaults: { w: 0.95, h: 1.9, v: 0, refl: 0 },
  build: p => {
    const w = clampN(p.w, 0.4, 2, 0.95), h = clampN(p.h, 0.6, 2.4, 1.9), v = (p.v | 0) % 3, refl = !!p.refl;
    const g = grp();
    CM(g, `psymir${w},${h}`, (a, k) => {
      const fr = '#241a13', f = 0.09;
      k.box(w, f, 0.07, fr, 0, h - f, 0.035);
      k.box(w, f, 0.07, fr, 0, 0, 0.035);
      k.box(f, h - 2 * f, 0.07, fr, -(w / 2 - f / 2), f, 0.035);
      k.box(f, h - 2 * f, 0.07, fr, w / 2 - f / 2, f, 0.035);
      k.box(w * 0.5, 0.1, 0.05, '#3a2c20', 0, h, 0.035);
      k.box(w * 0.22, 0.06, 0.04, '#3a2c20', 0, h + 0.1, 0.03);
    }, 0.8, 0.1);
    const gl = M(g, plane(w - 2 * 0.09, h - 2 * 0.09), mirrorMat(v, refl), 0, h / 2, 0.045);
    gl.castShadow = false;
    return g;
  },
});

// ---------------------------------------------------------------- quadro torto
def('psy-frame', {
  label: 'Quadro torto e manchado', icon: '🖼️', collider: 'none', defaults: { v: 0, tilt: 0.1 },
  build: p => {
    const v = (p.v | 0) % 6, tilt = clampN(p.tilt, -0.4, 0.4, 0.1);
    const g = grp();
    CM(g, 'psyframe-f', (a, k) => {
      const fr = '#2a1f16', W = 0.5, H = 0.64, f = 0.05;
      k.box(W + 2 * f, f, 0.05, fr, 0, H / 2, 0.025); k.box(W + 2 * f, f, 0.05, fr, 0, -H / 2 - f, 0.025);
      k.box(f, H, 0.05, fr, -(W / 2 + f / 2), -H / 2, 0.025); k.box(f, H, 0.05, fr, W / 2 + f / 2, -H / 2, 0.025);
    }, 0.85, 0.1);
    const pic = M(g, plane(0.5, 0.64), mat('psyframepic' + v, () => new THREE.MeshStandardMaterial({ map: frameTex(v), roughness: 0.78 })), 0, 0, 0.02);
    pic.castShadow = false;
    g.rotation.z = tilt;
    return g;
  },
});

// ---------------------------------------------------------------- decalques de parede e piso
def('psy-scratches', {
  label: 'Arranhões na parede', icon: '🩸', collider: 'none', defaults: { v: 0 },
  build: p => {
    const v = (p.v | 0) % 3, g = grp();
    const m = M(g, plane(0.9, 0.9), decalMat('scr' + v, scratchTex(v)), 0, 0.45, 0.012); m.castShadow = false;
    return g;
  },
});
def('psy-peel', {
  label: 'Papel de parede rasgado e mofado', icon: '🧻', collider: 'none', defaults: { w: 1.6, h: 2.3, v: 0 },
  build: p => {
    const v = (p.v | 0) % 3, w = clampN(p.w, 0.5, 3, 1.6), h = clampN(p.h, 0.5, 3, 2.3), g = grp();
    const m = M(g, plane(w, h), decalMat('peel' + v, peelTex(v)), 0, h / 2, 0.01); m.castShadow = false;
    return g;
  },
});
def('psy-crack', {
  label: 'Azulejos rachados', icon: '⬜', collider: 'none', defaults: { v: 0, s: 1.8 },
  build: p => {
    const v = (p.v | 0) % 4, s = clampN(p.s, 0.6, 3.5, 1.8), g = grp();
    const m = M(g, plane(s, s), decalMat('crk' + v, crackTex(v), { roughness: 0.85 }), 0, 0, 0, -PI / 2); m.castShadow = false;
    return g;
  },
});
def('psy-puddle', {
  label: 'Poça escura (roughness 0,1)', icon: '💧', collider: 'none', defaults: { r: 0.7, v: 0 },
  build: p => {
    const r = clampN(p.r, 0.2, 2.5, 0.7), g = grp();
    const pm = mat('psypuddle', () => new THREE.MeshStandardMaterial({ color: '#04070a', roughness: 0.1, metalness: 0.35, envMapIntensity: 1.6, alphaMap: puddleAlpha(), transparent: true, opacity: 0.96, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const m = M(g, plane(2 * r, 2 * r * (0.75 + ((p.v | 0) % 3) * 0.12)), pm, 0, 0, 0, -PI / 2); m.castShadow = false;
    return g;
  },
});

// ---------------------------------------------------------------- lâmpada pendurada (origem no teto; o brilho é emissivo, a luz é uma entidade do gerador)
def('psy-bulb', {
  label: 'Lâmpada pendurada (cordão)', icon: '💡', collider: 'none', defaults: { drop: 1 },
  build: p => {
    const d = clampN(p.drop, 0.3, 2, 1), g = grp();
    CM(g, 'psybulb' + d, (a, k) => {
      k.cyl(0.006, 0.006, d - 0.1, '#141414', 0, -(d - 0.1), 0, 5);
      k.cyl(0.026, 0.03, 0.07, '#2c2824', 0, -d - 0.03, 0, 8);
      k.box(0.12, 0.012, 0.12, '#2a2622', 0, -0.012, 0);
    }, 0.8, 0.2);
    GM(g, 'psybulbg' + d, (a, k) => { k.sph(0.056, '#ffd7a0', 0, -d - 0.1, 0, 1, 1.25, 1); }, 3.4);
    return g;
  },
});

// ---------------------------------------------------------------- variantes enferrujadas/tombadas das peças do hospital
const _rust = new THREE.Color('#6a3a22'), RUST = new Map();
function rustMat(src) {
  if (!src || !src.isMeshStandardMaterial) return src;
  let m = RUST.get(src.uuid);
  if (!m) {
    m = src.clone(); m.userData = { ...(m.userData || {}), shared: true };
    m.color.lerp(_rust, 0.62); m.roughness = Math.max(0.88, m.roughness); m.metalness = Math.min(0.3, m.metalness);
    RUST.set(src.uuid, m);
  }
  return m;
}
function rustify(obj) {
  obj.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(rustMat) : rustMat(o.material); });
  return obj;
}
def('psy-wheelchair', {
  label: 'Cadeira de rodas enferrujada', icon: '🦽', collider: 'box',
  build: (p, ctx) => {
    const b = buildPrimitive('pack:wheelchair', {}, ctx);
    if (!b) return grp();
    rustify(b.object);
    return { object: b.object, tick: b.tick, dispose: b.dispose };
  },
});
def('psy-stretcher', {
  label: 'Maca enferrujada (tombada)', icon: '🩼', collider: 'box', defaults: { over: false },
  build: (p, ctx) => {
    const g = grp();
    const b = buildPrimitive('pack:stretcher', {}, ctx);
    if (!b) return g;
    rustify(b.object);
    if (p.over) { b.object.rotation.z = PI - 0.16; b.object.position.set(0.05, 0.86, 0); }
    g.add(b.object);
    return { object: g, tick: b.tick, dispose: b.dispose };
  },
});

export const PSY_PROP_IDS = Object.keys(DEFS);
for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
