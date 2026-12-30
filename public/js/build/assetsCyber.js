// Objetos cyberpunk (pacote G, pedido 8): arranha-céus de fundo com janelas acesas, letreiros neon animados
// (piscando, rolando, trocando de cor), hologramas giratórios, poças que refletem o neon, grade de vapor,
// drone, fliperama, cápsula de dormir (guarda itens), cadeira de ripperdoc, prateleira de próteses,
// jukebox holográfica e barraca de comida de rua. Tudo por emissivo + bloom (sem luzes dentro dos objetos);
// os poucos pontos de luz colorida são entidades 'light' do gerador, dentro do orçamento.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { noPointShadow } from '../engine/optimize.js';
import { PI, geo, mat, std, glow, M, grp, CM, ctex, rng, part, plane, box, cyl, sph, openAnimator } from './kit3d.js';
import './themeFootprints.js';
import { GM } from './glowKit.js';
import { signFont } from '../engine/signFonts.js';

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const NEON = ['#ff2fb0', '#00e5ff', '#b6ff00', '#ffd23f', '#9b5cff', '#ff4d4d', '#2bffb8'];
const FONT = '"Segoe UI", "Yu Gothic", "Meiryo", sans-serif';
const SCROLL_TEX = new Map();

/** Fachada com janelas acesas aleatórias (cyan/âmbar/magenta) — textura grande em cache por variação. */
function towerTex(v) {
  return ctex('ctower' + v, 256, 1024, (c, w, h) => {
    c.fillStyle = '#07080c'; c.fillRect(0, 0, w, h);
    const r = rng(700 + v * 31);
    const cols = 8, rows = 64;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const lit = r() < 0.38;
      c.fillStyle = lit ? ['#7fe8ff', '#ffd38a', '#ff8ad8', '#c9f7ff', '#fff3c4'][Math.floor(r() * 5)] : '#11141c';
      c.globalAlpha = lit ? 0.55 + r() * 0.45 : 1;
      c.fillRect(i * (w / cols) + 4, j * (h / rows) + 3, w / cols - 8, h / rows - 6);
    }
    c.globalAlpha = 1;
  });
}
def('megatower', {
  label: 'Arranha-céu (fundo)', category: 'Cyberpunk', icon: '🏙️', collider: 'box', defaults: { w: 14, d: 14, h: 60, v: 0, neon: '#00e5ff' },
  build: p => {
    const g = grp();
    const w = +p.w || 14, d = +p.d || 14, h = +p.h || 60, v = (p.v | 0) % 4, neon = p.neon || '#00e5ff';
    // textura e material compartilhados por variação; a repetição das janelas vai nas UVs da geometria
    const sideM = mat('ctowm' + v, () => { const t = towerTex(v); t.wrapS = t.wrapT = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ color: '#202533', map: t, emissiveMap: t, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.1, roughness: 0.35, metalness: 0.5 }); });
    const body = M(g, geo(`ctowg${w}|${d}|${h}`, () => {
      const b = new THREE.BoxGeometry(w, h, d); b.translate(0, h / 2, 0);
      const uv = b.attributes.uv, n = b.attributes.normal;
      for (let i = 0; i < uv.count; i++) { const side = Math.abs(n.getY(i)) < 0.5; const ru = side ? Math.max(1, Math.round((Math.abs(n.getX(i)) > 0.5 ? d : w) / 6)) : 1, rv = side ? Math.max(1, h / 30) : 1; uv.setXY(i, uv.getX(i) * ru, uv.getY(i) * rv); }
      return b;
    }), sideM);
    body.castShadow = false; noPointShadow(body);
    // faixas de neon nas quinas e no topo
    const strip = glow(neon, 1.6, '#050505');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const s = M(g, box(0.12, h, 0.12), strip, sx * (w / 2 + 0.05), h / 2, sz * (d / 2 + 0.05)); s.castShadow = false; }
    const crown = M(g, box(w + 0.3, 0.25, d + 0.3), strip, 0, h, 0); crown.castShadow = false;
    CM(g, 'ctowtop', (add, k) => { k.box(w * 0.4, 3, d * 0.4, '#151821', 0, h, 0); k.cyl(0.15, 0.25, 9, '#3a3d42', w * 0.1, h + 3, 0, 6); }, 0.5, 0.6);
    const beacon = M(g, sph(0.35, 10, 8), glow('#ff2030', 4, '#200000'), w * 0.1, h + 12.2, 0);
    beacon.userData.part = true;
    g.userData.animated = true;
    let t = Math.random() * 3;
    return { object: g, tick: dt => { t += dt; beacon.visible = (t % 1.6) < 0.25; } };
  },
});
/** Letreiro neon animado: piscando (falha), rolando (marquise) ou trocando de cor. Material próprio por objeto. */
def('neon-anim', {
  label: 'Letreiro neon animado', category: 'Cyberpunk', icon: '🌈', collider: 'none', defaults: { text: 'NEON', color: '#ff2fb0', mode: 'flicker', w: 2.4, y: 3 },
  build: p => {
    const g = grp();
    const text = String(p.text || 'NEON').slice(0, 18), color = p.color || '#ff2fb0', mode = p.mode || 'flicker', w = +p.w || 2.4, y = +p.y || 3, font = p.font || '';
    const tex = ctex(`cneon:${text}:${color}:${mode}${font ? ':' + font : ''}`, 1024, 192, (c, W, H) => {
      c.clearRect(0, 0, W, H); c.font = `bold ${text.length > 9 ? 96 : 128}px ${signFont(font, FONT)}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      const draw = x => { c.shadowColor = color; c.shadowBlur = 30; c.strokeStyle = color; c.lineWidth = 9; c.strokeText(text, x, H / 2); c.shadowBlur = 10; c.fillStyle = '#ffffff'; c.fillText(text, x, H / 2); };
      if (mode === 'scroll') { draw(W * 0.25); draw(W * 0.75); } else draw(W / 2);
      c.shadowBlur = 0; c.strokeStyle = color; c.lineWidth = 5; c.strokeRect(8, 8, W - 16, H - 16);
    });
    // material e textura COMPARTILHADOS por texto/cor/modo (letreiros iguais animam juntos) — nada de material por objeto
    const key = `${text}:${color}:${mode}${font ? ':' + font : ''}`;
    const t2 = mode === 'scroll' ? (SCROLL_TEX.get(key) || SCROLL_TEX.set(key, (() => { const c = tex.clone(); c.wrapS = THREE.RepeatWrapping; c.needsUpdate = true; c.userData.shared = true; return c; })()).get(key)) : tex;
    const m = mat('cneonm:' + key, () => new THREE.MeshStandardMaterial({ map: t2, emissiveMap: t2, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 2.4, transparent: true, depthWrite: false, roughness: 0.4 }));
    CM(g, 'cneonbox' + w, (add, k) => { k.box(w + 0.1, w * 0.2, 0.08, '#0b0c10', 0, y - w * 0.1, -0.05); k.box(0.05, 0.05, 0.4, '#3a3d42', -w / 3, y + w * 0.08, -0.25); k.box(0.05, 0.05, 0.4, '#3a3d42', w / 3, y + w * 0.08, -0.25); }, 0.5, 0.5);
    const sign = M(g, plane(w, w * 0.1875), m, 0, y, 0.0); sign.castShadow = false;
    g.userData.animated = true;
    const ph = (text.length * 13 + color.length) % 7;
    const hsl = {}; new THREE.Color(color).getHSL(hsl);
    return {
      object: g,
      // animação pelo relógio global: várias cópias atualizam o mesmo material com o mesmo valor
      tick: () => {
        const t = performance.now() / 1000 + ph;
        if (mode === 'scroll') t2.offset.x = (t * 0.12) % 1;
        else if (mode === 'cycle') m.emissive.setHSL((hsl.h + t * 0.08) % 1, 1, 0.6);
        else { const fail = Math.sin(t * 0.7) > 0.93; m.emissiveIntensity = fail ? (Math.sin(t * 60) > 0 ? 2.4 : 0.15) : 2.4; }
      },
    };
  },
});
// ------------------------------------------------------------------ V9 (F7): retrato em linhas de varredura
// Anúncio com um rosto (busto: cabelo, olhos com implante, nariz, boca, pescoço e gola) desenhado só com traços horizontais:
// no lugar dos "bonecos de traços" (dançarina) dos hologramas. A forma vem de elipses e de uma luz de cima à esquerda.
function portraitLevel(u, v, blink, tilt) {
  const ell = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
  const x = u - 0.5 - tilt * (0.56 - Math.min(v, 0.56)), y = v, ax = Math.abs(x);
  // ombros e gola alta
  if (y > 0.64) {
    const half = 0.095 + 0.33 * Math.sqrt(Math.min(1, (y - 0.64) / 0.3));   // ombros arredondados
    if (ax > half && !(y < 0.74 && ax < 0.135)) return 0;
    if (ax > half - 0.014) return 0.8;                                       // contorno do ombro
    if (ax < 0.012 + Math.max(0, y - 0.7) * 0.42 && y < 0.9) return y > 0.72 ? 0.16 : 0.45;   // decote em V
    if (ax > 0.085 && ax < 0.135 && y < 0.76) return 0.85 - (ax - 0.085) * 4;  // gola
    return 0.34 - x * 0.35 - (y - 0.7) * 0.4 + (Math.abs(ax - 0.27) < 0.012 ? 0.35 : 0);          // jaqueta com costura
  }
  const fy = (y - 0.375) / 0.235, rx = 0.19 * (1 - 0.5 * Math.max(0, (y - 0.42) / 0.19) ** 2), fx = x / rx;
  const face = fx * fx + fy * fy < 1;
  const fringe = y < 0.245 + 0.028 * Math.sin((x + 0.03) * 34) + x * 0.12;   // franja assimétrica
  const hair = ell(x, y, 0, 0.3, 0.255, 0.245) < 1 || (ax > 0.13 && ax < 0.262 - Math.max(0, y - 0.55) * 0.5 && y > 0.3 && y < 0.62);
  if (hair && (!face || fringe)) {
    const streak = Math.sin(x * 95 + y * 14) * Math.sin(x * 37 - y * 9);
    return 0.14 + Math.max(0, streak) * 0.34 + (ell(x, y, -0.09, 0.17, 0.09, 0.035) < 1 ? 0.25 : 0);
  }
  if (!face) {
    if (ax < 0.078 && y > 0.5) return y < 0.615 ? 0.2 + (y - 0.56) * 1.5 : 0.5 - x * 1.2;   // pescoço (sombra do queixo)
    return 0;
  }
  const nz = Math.sqrt(Math.max(0, 1 - fx * fx - fy * fy));
  let b = 0.3 + 0.68 * Math.max(0, -0.42 * fx - 0.34 * fy + 0.84 * nz);
  for (const s of [-1, 1]) {
    const ex = s * 0.078, e = ell(x, y, ex, 0.352, 0.05, blink ? 0.006 : 0.023);
    if (ell(x, y, ex, 0.352, 0.07, 0.042) < 1) b *= 0.72;                    // órbita
    if (Math.abs(y - (0.303 + 3.2 * (x - ex) * (x - ex) - (s > 0 ? 0.004 : 0))) < 0.009 && Math.abs(x - ex) < 0.055) return 0.08;   // sobrancelha
    if (e < 1) {
      if (blink) return 0.1;
      const d = Math.hypot(x - ex, (y - 0.352) * 1.1);
      if (s > 0) return d < 0.008 ? 1 : d < 0.014 ? 0.1 : d < 0.023 ? 1 : 0.35;   // implante: íris em anel
      return d < 0.007 ? 1 : d < 0.02 ? 0.1 : 0.85;
    }
    if (e < 1.7 && y < 0.352) return 0.07;                                     // cílios
  }
  if (y > 0.33 && y < 0.438 && Math.abs(x + 0.008) < 0.011) b = Math.min(1, b + 0.3);        // dorso do nariz
  if (y > 0.34 && y < 0.44 && x > 0.008 && x < 0.028) b *= 0.62;
  if (ell(x, y, 0.002, 0.448, 0.032, 0.01) < 1) b *= 0.4;
  if (ell(x, y, 0, 0.497, 0.075, 0.02) < 1 && y < 0.5 + 0.004 * Math.cos(x * 90)) return 0.22;   // lábio de cima
  if (ell(x, y, 0, 0.516, 0.062, 0.022) < 1) return y < 0.508 ? 0.05 : ell(x, y, -0.012, 0.515, 0.022, 0.007) < 1 ? 1 : 0.68;   // boca e lábio de baixo
  if (x > 0.05 && Math.abs(x - (0.168 - (y - 0.34) * 0.62)) < 0.005 && y > 0.385 && y < 0.53) return 1;   // emenda do implante
  if (x > 0.05 && Math.abs(y - 0.43) < 0.004 && x > 0.11) return 1;
  if (nz < 0.24) b = Math.max(b, 0.7);                                        // contorno aceso
  return b;
}
/** Desenha o retrato na caixa (x0, y0, w, h) com traços horizontais na cor `col`. ph = fase da animação (0..2π). */
export function drawScanPortrait(c, x0, y0, w, h, col, ph = 0) {
  const ROWS = 72, COLS = 96, dy = h / ROWS, dx = w / COLS;
  const blink = Math.abs(ph - PI) < 0.1, tilt = 0.05 * Math.sin(ph), bar = 0.08 + 0.86 * ((ph / (PI * 2) + 0.12) % 1);
  c.fillStyle = col;
  for (let r = 0; r < ROWS; r++) {
    const v = (r + 0.5) / ROWS, shift = Math.abs(v - bar) < 0.02 ? w * 0.022 : 0, boost = Math.abs(v - bar) < 0.035 ? 0.22 : 0;
    let start = 0, level = 0;
    for (let i = 0; i <= COLS; i++) {
      const l = i < COLS ? portraitLevel((i + 0.5) / COLS, v, blink, tilt) : 0;
      const q = l > 0 ? Math.min(8, Math.max(1, Math.round((l + boost) * 8))) : 0;
      if (q === level) continue;
      if (level) { c.globalAlpha = level / 8; c.fillRect(x0 + start * dx + shift, y0 + r * dy, (i - start) * dx, Math.max(1, dy * 0.72)); }
      start = i; level = q;
    }
  }
  c.globalAlpha = 1;
}

/** Holograma: figura/propaganda translúcida aditiva que gira e treme. */
function holoTex(kind) {
  return ctex('choloT' + kind, 256, 512, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(120,240,255,.95)'); gr.addColorStop(1, 'rgba(120,180,255,.4)');
    c.fillStyle = gr; c.strokeStyle = 'rgba(200,250,255,.9)'; c.lineWidth = 4;
    if (kind === 0) { // V9 (F7): anúncio com rosto em linhas de varredura (era uma dançarina de traços)
      drawScanPortrait(c, 0, 6, w, 372, '#9ff4ff', 0);
      c.fillStyle = 'rgba(120,240,255,.95)'; c.fillRect(20, 386, w - 40, 3); c.fillRect(20, 476, w - 40, 3);
      c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `bold 34px ${FONT}`; c.fillText('PELE NOVA', w / 2, 426);
      c.fillStyle = 'rgba(255,110,190,.95)'; c.font = `bold 26px ${FONT}`; c.fillText('NEXUS · ¥ 990', w / 2, 462);
      c.fillStyle = gr;
    } else if (kind === 1) { // carpa
      c.beginPath(); c.ellipse(w / 2, h / 2, 60, 150, 0, 0, PI * 2); c.fill(); c.beginPath(); c.moveTo(w / 2, h / 2 + 140); c.lineTo(w / 2 - 70, h - 20); c.lineTo(w / 2 + 70, h - 20); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,90,160,.9)'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(w / 2 + (i % 2 ? 20 : -20), 160 + i * 50, 18, 0, PI * 2); c.fill(); }
    } else { // propaganda
      c.font = `bold 64px ${FONT}`; c.textAlign = 'center'; c.fillText('NEO', w / 2, 120); c.fillText('COLA', w / 2, 190); c.beginPath(); c.arc(w / 2, 330, 90, 0, PI * 2); c.stroke(); c.font = `bold 40px ${FONT}`; c.fillText('¥99', w / 2, 345);
    }
    c.fillStyle = 'rgba(0,0,0,.35)'; for (let y = kind === 0 ? 384 : 0; y < h; y += 6) c.fillRect(0, y, w, 2); // linhas de varredura (V9 (F7): o retrato já tem as suas)
  });
}
def('hologram', {
  label: 'Holograma', category: 'Cyberpunk', icon: '💠', collider: 'none', defaults: { kind: 0, h: 2.2 },
  build: p => {
    const g = grp(); const kind = (p.kind | 0) % 3, hh = +p.h || 2.2;
    CM(g, 'cholobase', (add, k) => { k.cyl(0.32, 0.38, 0.14, '#1d2129', 0, 0, 0, 16); k.cyl(0.2, 0.2, 0.03, '#2b3240', 0, 0.14, 0, 16); }, 0.4, 0.7);
    M(g, cyl(0.18, 0.18, 0.02, 16), glow('#7fe8ff', 3.5), 0, 0.165, 0);
    const m = mat('cholom' + kind, () => new THREE.MeshBasicMaterial({ map: holoTex(kind), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    const spin = part(grp()); spin.position.y = 0.2; g.add(spin);
    for (const a of [0, PI / 2]) { const q = new THREE.Mesh(plane(hh * 0.5, hh), m); q.position.y = hh / 2; q.rotation.y = a; q.castShadow = false; q.receiveShadow = false; spin.add(q); }
    const cone = new THREE.Mesh(geo('cholocone', () => new THREE.CylinderGeometry(0.55, 0.18, 1, 16, 1, true).translate(0, 0.5, 0)), mat('cholocm', () => new THREE.MeshBasicMaterial({ color: '#3fd8ff', transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })));
    cone.scale.y = hh; cone.position.y = 0.17; cone.castShadow = false; g.add(cone);
    g.userData.animated = true;
    let t = Math.random() * 4;
    return { object: g, tick: dt => { t += dt; spin.rotation.y += dt * 0.6; const T = performance.now() / 1000 + kind; m.opacity = 0.6 + Math.sin(T * 23) * 0.06 + (Math.sin(T * 1.3) > 0.97 ? -0.4 : 0); spin.position.x = Math.sin(t * 31) > 0.98 ? 0.03 : 0; } };
  },
});
def('puddle', {
  label: 'Poça (reflexo)', category: 'Cyberpunk', icon: '💧', collider: 'none', surface: 'water', defaults: { s: 2 },
  build: p => {
    const g = grp(); const s = +p.s || 2;
    const m = mat('cpuddle', () => new THREE.MeshStandardMaterial({ color: '#0a0d14', roughness: 0.04, metalness: 0.85, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }));
    const pg = geo('cpuddleg', () => { const sh = new THREE.Shape(); const r = rng(3); for (let i = 0; i <= 14; i++) { const a = (i / 14) * PI * 2, rr = 0.5 * (0.7 + r() * 0.35); i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } const sg = new THREE.ShapeGeometry(sh); sg.rotateX(-PI / 2); return sg; });
    const mm = M(g, pg, m, 0, 0.014, 0, 0, 0, 0, s, 1, s * 0.7); mm.castShadow = false;
    return g;
  },
});
def('steam-vent', { label: 'Grade de vapor', category: 'Cyberpunk', icon: '♨️', collider: 'none', build: () => { const g = grp(); CM(g, 'cvent', (add, k) => { k.box(0.9, 0.04, 0.9, '#2b2d31', 0, 0, 0); for (let i = 0; i < 7; i++) k.box(0.06, 0.05, 0.8, '#151619', -0.36 + i * 0.12, 0.01, 0); }, 0.5, 0.7); return g; } });
def('drone', {
  label: 'Drone', category: 'Cyberpunk', icon: '🛸', collider: 'none', defaults: { y: 4 },
  build: p => {
    const g = grp(); const fly = part(grp()); fly.position.y = +p.y || 4; g.add(fly);
    CM(fly, 'cdrone', (add, k) => { k.box(0.4, 0.1, 0.4, '#1d2129', 0, 0, 0); for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) { k.rod([0, 0.05, 0], [x, 0.05, z], 0.02, '#2b3240'); k.cyl(0.14, 0.14, 0.01, '#3a3d42', x, 0.09, z, 12); } k.sph(0.06, '#0b0c10', 0, -0.05, 0.15); }, 0.4, 0.6);
    const led = M(fly, sph(0.03, 6, 4), glow('#ff2030', 4), 0, 0.02, -0.21); led.userData.part = true;
    const cam = M(fly, sph(0.025, 6, 4), glow('#00e5ff', 3), 0, -0.05, 0.21); void cam;
    g.userData.animated = true;
    let t = Math.random() * 6;
    const y0 = +p.y || 4;
    return { object: g, tick: dt => { t += dt; fly.position.set(Math.sin(t * 0.4) * 1.5, y0 + Math.sin(t * 1.7) * 0.15, Math.cos(t * 0.3) * 1.2); fly.rotation.y = Math.sin(t * 0.2) * 1.5; led.visible = (t % 1) < 0.15; } };
  },
});
def('arcade-cabinet', {
  label: 'Fliperama', category: 'Cyberpunk', icon: '🕹️', collider: 'box', defaults: { color: '#9b5cff' },
  build: p => {
    const g = grp(); const c = p.color || '#9b5cff';
    CM(g, 'carc' + c, (add, k) => { k.box(0.7, 1.75, 0.75, '#15161c', 0, 0, 0); k.box(0.72, 0.22, 0.78, c, 0, 1.6, 0.02); k.box(0.66, 0.08, 0.3, '#22242c', 0, 0.95, 0.38); k.cyl(0.02, 0.02, 0.1, '#c9ced6', -0.15, 1.0, 0.42, 6); k.sph(0.035, '#ff2030', -0.15, 1.1, 0.42); for (let i = 0; i < 4; i++) k.cyl(0.03, 0.03, 0.02, NEON[i], 0.04 + i * 0.07, 1.0, 0.45, 10); for (const s of [-1, 1]) k.box(0.02, 1.7, 0.7, c, s * 0.36, 0.02, 0); }, 0.4, 0.3);
    const scr = ctex('carcscr', 256, 192, (cc, w, h) => { cc.fillStyle = '#05060a'; cc.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { cc.fillStyle = NEON[i % NEON.length]; cc.fillRect(Math.random() * w, Math.random() * h, 6, 6); } cc.fillStyle = '#fff'; cc.font = 'bold 28px monospace'; cc.fillText('INSERT COIN', 30, h - 20); });
    const sm = mat('carcscrm', () => new THREE.MeshBasicMaterial({ map: scr, toneMapped: false }));
    const screen = M(g, plane(0.55, 0.42), sm, 0, 1.3, 0.38, -0.25); screen.castShadow = false;
    g.userData.animated = true;
    return { object: g, tick: () => { const T = performance.now() / 1000; sm.color.setScalar(0.75 + Math.sin(T * 9) * 0.1 + (Math.sin(T * 2.3) > 0.9 ? 0.25 : 0)); } };
  },
});
def('capsule-pod', {
  label: 'Cápsula de dormir', category: 'Cyberpunk', icon: '🛏️', collider: 'box', interact: { type: 'storage', state: 'closed', furniture: 'locker', hideSpot: true },
  build: (p, ctx) => {
    const g = grp();
    CM(g, 'cpod', (add, k) => { k.box(1.25, 1.15, 2.1, '#d9dcdf', 0, 0, 0); k.box(1.05, 0.95, 2.0, '#22262e', 0, 0.1, 0.05); k.box(0.95, 0.12, 1.9, '#3a86ff', 0, 0.12, 0.0); k.box(0.5, 0.1, 0.35, '#e8e4dc', 0, 0.24, -0.7); }, 0.4, 0.2);
    M(g, box(0.9, 0.03, 0.03), glow('#00e5ff', 3), 0, 1.0, 1.03);
    const shutter = part(grp()); shutter.position.set(0, 1.05, 1.06); g.add(shutter);
    M(shutter, box(1.0, 0.95, 0.03), std('#8d959e', 0.4, 0.6), 0, -0.475, 0);
    g.userData.animated = true;
    return { object: g, tick: openAnimator(ctx, k => { shutter.scale.y = Math.max(0.05, 1 - k * 0.95); }) };
  },
});
def('ripper-chair', {
  label: 'Cadeira de ripperdoc', category: 'Cyberpunk', icon: '🦾', collider: 'box',
  build: () => { const g = grp(); CM(g, 'crip', (add, k) => { k.cyl(0.25, 0.3, 0.5, '#2b2d31', 0, 0, 0, 12); k.box(0.7, 0.12, 1.9, '#4a4d55', 0, 0.55, 0, 0.0, 0.18); k.box(0.65, 0.08, 1.7, '#7a1f24', 0, 0.68, 0.02, 0, 0.18); for (const s of [-1, 1]) { k.rod([s * 0.5, 0.9, -0.6], [s * 0.6, 1.9, -0.3], 0.03, '#c9ced6'); k.rod([s * 0.6, 1.9, -0.3], [s * 0.3, 2.0, 0.2], 0.025, '#c9ced6'); k.cone(0.04, 0.12, '#c9ced6', s * 0.3, 1.88, 0.2, 6, PI); } }, 0.35, 0.5); M(g, sph(0.05, 8, 6), glow('#ff2fb0', 3), 0, 2.02, -0.3); return g; },
});
def('cyber-limbs', {
  label: 'Prateleira de próteses', category: 'Cyberpunk', icon: '🦿', collider: 'box',
  build: () => { const g = grp(); CM(g, 'climbs', (add, k) => { k.box(1.6, 1.9, 0.4, '#15161c', 0, 0, 0); for (const y of [0.5, 1.0, 1.5]) k.box(1.5, 0.03, 0.35, '#3a3d42', 0, y, 0.02); for (let i = 0; i < 3; i++) { k.box(0.1, 0.42, 0.1, '#c9ced6', -0.5 + i * 0.5, 1.05, 0.05, 0, 0, 0.1); k.sph(0.06, '#9aa1a8', -0.5 + i * 0.5, 1.48, 0.05); k.box(0.12, 0.38, 0.12, '#8a8f96', -0.45 + i * 0.45, 0.55, 0.05, 0, 0, -0.1); } k.sph(0.12, '#c9ced6', 0.55, 1.65, 0.05); }, 0.3, 0.8); for (let i = 0; i < 3; i++) M(g, box(1.4, 0.02, 0.02), glow(NEON[i + 1], 2.5), 0, 0.53 + i * 0.5, 0.21); return g; },
});
def('holo-jukebox', {
  label: 'Jukebox holográfica', category: 'Cyberpunk', icon: '🎵', collider: 'box',
  build: () => { const g = grp(); CM(g, 'cjuke', (add, k) => { k.box(0.9, 1.4, 0.55, '#15161c', 0, 0, 0); k.cyl(0.45, 0.45, 0.55, '#15161c', 0, 1.4, 0, 20, PI / 2); }, 0.4, 0.4); for (let i = 0; i < 5; i++) M(g, box(0.06, 1.2, 0.02), glow(NEON[i], 3), -0.3 + i * 0.15, 0.75, 0.28); M(g, cyl(0.38, 0.38, 0.02, 20), glow('#ff2fb0', 2.5), 0, 1.4, 0.28, PI / 2); return g; },
});
// ------------------------------------------------------------------ V9 (F7): barraca de comida refeita (mesma área e colisor)
// Balcão chanfrado de metal amassado (aberto atrás, com prateleira e botijões), chapa quente com espetos, toldo de lona
// técnica curva com costuras e barrado, 3 lâmpadas pendentes, painel de LED com preços e cabo até o chão. 2 desenhos:
// corpo (cor por vértice) + emissivo. `params.color` tinge só o LED. A caixa (x ±1,2; y 0..2,4; z −0,75..0,575) é o colisor.

/** V9 (F7): chapa/lona curva com espessura: y = yf(x, z) sobre a grade xs × zs; faces para fora (topo, fundo e bordas). */
export function thickSheet(xs, zs, yf, t = 0.02) {
  const P = [], n = xs.length - 1, m = zs.length - 1;
  const quad = (a, b, c, d) => P.push(...a, ...b, ...c, ...a, ...c, ...d);   // a→b→c→d anti-horário visto de fora
  const T = (i, j) => [xs[i], yf(xs[i], zs[j]), zs[j]], B = (i, j) => [xs[i], yf(xs[i], zs[j]) - t, zs[j]];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    quad(T(i, j), T(i, j + 1), T(i + 1, j + 1), T(i + 1, j));
    quad(B(i, j), B(i + 1, j), B(i + 1, j + 1), B(i, j + 1));
  }
  for (let i = 0; i < n; i++) { quad(T(i, 0), T(i + 1, 0), B(i + 1, 0), B(i, 0)); quad(T(i + 1, m), T(i, m), B(i, m), B(i + 1, m)); }
  for (let j = 0; j < m; j++) { quad(T(0, j + 1), T(0, j), B(0, j), B(0, j + 1)); quad(T(n, j), T(n, j + 1), B(n, j + 1), B(n, j)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  g.userData.temp = true;
  return g;
}
/** V9 (F7): pontos igualmente espaçados de a até b (n trechos). */
export const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
/** V9 (F7): perfil convexo (z, y) esticado em x (balcão com quinas chanfradas). */
function chamferX(poly, x0, x1) {
  const sh = new THREE.Shape(poly.map(([z, y]) => new THREE.Vector2(-z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: x1 - x0, bevelEnabled: false });
  g.rotateY(PI / 2); g.translate(x0, 0, 0); g.userData.temp = true;
  return g;
}
/** V9 (F7): folha amassada de frente (+z): grade com amassados determinísticos, sombreado facetado. */
function dented(w, h, seed) {
  const r = rng(seed), pg = new THREE.PlaneGeometry(w, h, 5, 4), a = pg.attributes.position;
  for (let i = 0; i < a.count; i++) { const edge = Math.abs(a.getX(i)) > w / 2 - 0.01 || Math.abs(a.getY(i)) > h / 2 - 0.01; a.setZ(i, edge ? 0 : (r() - 0.25) * 0.022); }
  const g = pg.toNonIndexed(); pg.dispose(); g.computeVertexNormals(); g.userData.temp = true;
  return g;
}
const WARM = '#ffd9a0', EMBER = '#ff6a1a';
/** V9 (F7): arco do toldo (topo 2,40 em z = −0,15; atrás 2,27; frente 2,17) e barriga da lona entre as costelas. */
const RIBS = [-1.2, -0.4, 0.4, 1.2];
const arcY = z => (z < -0.15 ? 2.4 - 0.13 * ((-0.15 - z) / 0.6) ** 2 : 2.4 - 0.23 * ((z + 0.15) / 0.67) ** 2);
const sagY = x => 0.035 * Math.abs(Math.sin(PI * (x + 1.2) / 0.8));
const canopyY = (x, z) => arcY(z) - sagY(x);
const CANOPY_Z = [-0.75, -0.57, -0.39, -0.15, 0.04, 0.22, 0.38, 0.52];

function stallBody(add, k) {
  const BODY = '#39424f', TRIM = '#8b95a3', DARK2 = '#1a1e26', STEELD = '#5b636e';
  // ---- balcão: frente chanfrada, laterais, fundo aberto com prateleira
  add(chamferX([[0.12, 0.08], [0.38, 0.08], [0.44, 0.17], [0.44, 0.9], [0.37, 1.0], [0.12, 1.0]], -1.1, 1.1), '#252b35');
  for (const s of [-1, 1]) {
    add(chamferX([[-0.45, 0.08], [0.12, 0.08], [0.12, 1.0], [-0.45, 1.0]], s * 1.1 - 0.04, s * 1.1 + 0.04), BODY);
    for (let i = 0; i < 5; i++) k.box(0.012, 0.035, 0.34, DARK2, s * 1.144, 0.3 + i * 0.09, -0.16);   // venezianas laterais
  }
  k.box(2.18, 0.05, 0.6, DARK2, 0, 0.08, -0.14); k.box(2.14, 0.035, 0.55, STEELD, 0, 0.6, -0.16);
  for (let i = 0; i < 3; i++) {                                                               // 3 folhas amassadas + nervuras
    const x = -0.66 + i * 0.66;
    add(dented(0.6, 0.6, 11 + i * 7), i === 1 ? '#4a5564' : BODY, x, 0.54, 0.447);
    for (const [dx, dy] of [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27]]) k.box(0.028, 0.028, 0.012, TRIM, x + dx, 0.526 + dy, 0.462);
  }
  for (const x of [-0.99, -0.33, 0.33, 0.99]) k.box(0.05, 0.7, 0.035, STEELD, x, 0.19, 0.447);
  k.box(2.04, 0.035, 0.035, TRIM, 0, 0.19, 0.447); k.box(2.04, 0.035, 0.035, TRIM, 0, 0.855, 0.447);
  for (const x of [-1.1, 1.1]) k.cyl(0.05, 0.05, 0.92, TRIM, x, 0.08, 0.39, 6);               // cantos arredondados
  for (const x of [-1.02, 1.02]) for (const z of [-0.38, 0.33]) k.cyl(0.05, 0.065, 0.08, DARK2, x, 0, z, 6);
  // tampo de aço com beiral
  add(chamferX([[-0.5, 1.0], [0.47, 1.0], [0.5, 1.025], [0.5, 1.045], [0.47, 1.062], [-0.5, 1.062]], -1.15, 1.15), '#9aa4b2');
  // ---- sob o balcão: 2 botijões e caixas
  for (const [x, c] of [[-0.74, '#8a3226'], [-0.4, '#2f5d74']]) {
    k.lathe([[0.001, 0], [0.11, 0], [0.14, 0.05], [0.14, 0.34], [0.11, 0.41], [0.001, 0.43]], c, x, 0.12, -0.24, 8);
    k.cyl(0.03, 0.03, 0.05, TRIM, x, 0.54, -0.24, 6); k.box(0.13, 0.018, 0.02, STEELD, x, 0.585, -0.24);
  }
  for (const [x, w, c] of [[0.3, 0.42, '#5a4a2c'], [0.78, 0.34, '#2f4438']]) { k.box(w, 0.26, 0.36, c, x, 0.13, -0.2); k.box(w + 0.02, 0.025, 0.38, DARK2, x, 0.39, -0.2); }
  for (let i = 0; i < 6; i++) k.cyl(0.045, 0.04, 0.12 + (i % 3) * 0.03, ['#c9b37a', '#7a9a8a', '#b05a48'][i % 3], -0.1 + i * 0.17, 0.635, -0.3, 6);
  // ---- chapa quente com grade e 5 espetos
  k.box(0.9, 0.075, 0.52, DARK2, 0.6, 1.06, -0.03); for (const z of [-0.29, 0.23]) k.box(0.94, 0.03, 0.035, STEELD, 0.6, 1.135, z);
  for (const x of [0.14, 1.06]) k.box(0.035, 0.03, 0.55, STEELD, x, 1.135, -0.03);
  for (let i = 0; i < 6; i++) k.rod([0.17, 1.158, -0.24 + i * 0.085], [1.03, 1.158, -0.24 + i * 0.085], 0.009, '#6a717c', 4);
  for (let i = 0; i < 5; i++) {
    const x = 0.26 + i * 0.17;
    k.rod([x, 1.182, -0.3], [x + 0.02, 1.182, 0.3], 0.007, '#c9b083', 3);
    for (let q = 0; q < 3; q++) k.box(0.062, 0.04, 0.07, ['#8a3d1c', '#b35a24', '#4f7a2c', '#c99436'][(i + q * 3) % 4], x + 0.004 * q, 1.165, -0.14 + q * 0.11, 0.3 * ((i + q) % 3 - 1));
  }
  // ---- panela com tampa, tigelas e molhos
  k.lathe([[0.001, 0], [0.15, 0], [0.175, 0.04], [0.175, 0.22], [0.19, 0.235], [0.17, 0.245], [0.09, 0.28], [0.001, 0.29]], '#aab3bf', -0.76, 1.062, -0.08, 10);
  k.cyl(0.025, 0.025, 0.035, DARK2, -0.76, 1.35, -0.08, 6);
  for (const s of [-1, 1]) k.box(0.05, 0.02, 0.09, DARK2, -0.76 + s * 0.2, 1.25, -0.08);
  for (let i = 0; i < 4; i++) k.lathe([[0.001, 0], [0.045, 0], [0.092, 0.05], [0.07, 0.035], [0.001, 0.02]], i % 2 ? '#e4ddd0' : '#c8503c', -0.36, 1.062 + i * 0.028, 0.2, 8);
  for (const [x, c] of [[-0.46, '#a3241c'], [-0.34, '#3b2416'], [-0.22, '#c99a1e']]) k.lathe([[0.001, 0], [0.038, 0], [0.04, 0.12], [0.015, 0.16], [0.015, 0.2], [0.001, 0.2]], c, x, 1.062, -0.3, 6);
  // ---- postes de trás, mãos-francesas e costelas do toldo
  for (const x of [-1.1, 1.1]) {
    k.cyl(0.032, 0.032, 1.22, TRIM, x, 1.06, -0.45, 6); k.cyl(0.05, 0.05, 0.05, DARK2, x, 1.06, -0.45, 6);
    k.rod([x, 1.86, -0.45], [x, 2.1, 0.4], 0.018, STEELD);
  }
  for (const x of RIBS) for (const [a, b] of [[-0.73, -0.39], [-0.39, 0.04], [0.04, 0.5]]) k.rod([x * 0.985, arcY(a) - 0.04, a], [x * 0.985, arcY(b) - 0.04, b], 0.014, STEELD, 4);
  // ---- lona técnica: 3 panos com barriga, costuras claras e um remendo
  for (let i = 0; i < 3; i++) add(thickSheet(span(RIBS[i], RIBS[i + 1], 4), CANOPY_Z, canopyY, 0.022), i === 1 ? '#3d4a5e' : '#2a3241');
  for (const x of RIBS) add(thickSheet([Math.max(-1.2, x - 0.022), Math.min(1.2, x + 0.022)], CANOPY_Z, (_, z) => arcY(z) + 0.002, 0.006), '#9aa6b8');
  add(thickSheet(span(0.52, 0.98, 3), [-0.52, -0.4, -0.27], (x, z) => canopyY(x, z) + 0.006, 0.006), '#6b5a48');
  // barrado ondulado na frente
  for (let i = 0; i < 9; i++) {
    const w = 2.4 / 9, x = -1.2 + w * (i + 0.5), sh = new THREE.Shape();
    sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, -0.07); sh.quadraticCurveTo(0, -0.19, -w / 2, -0.07); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: false, curveSegments: 3 }); g.userData.temp = true;
    add(g, i % 2 ? '#8d99ab' : '#3d4a5e', x, arcY(0.52) - 0.02 - sagY(x) * 0.5, 0.505);
  }
  // ---- cúpulas das 3 lâmpadas e fios
  for (const x of [-0.68, 0.04, 0.78]) {
    k.rod([x, canopyY(x, 0.2) - 0.02, 0.2], [x, 2.08, 0.2], 0.006, DARK2, 4);
    k.lathe([[0.012, 0.11], [0.048, 0.07], [0.128, 0], [0.11, 0.006], [0.012, 0.085]], '#c98a2e', x, 1.98, 0.2, 9);
  }
  // ---- painel de preços (moldura; os dígitos são emissivos)
  k.box(1.14, 0.5, 0.05, '#4a525f', -0.3, 1.42, -0.44); k.box(1.06, 0.43, 0.012, '#07090d', -0.3, 1.455, -0.411);
  for (const x of [-0.78, 0.18]) k.rod([x, 1.92, -0.44], [x, arcY(-0.44) - 0.04, -0.44], 0.01, STEELD, 4);
  for (let i = 0; i < 5; i++) k.box(0.7, 0.018, 0.012, DARK2, -0.3, 1.52 + i * 0.07, -0.47);
  // ---- caixa de força no chão e cabos
  k.box(0.22, 0.24, 0.16, '#3c4450', 0.96, 0, -0.64); k.box(0.14, 0.02, 0.1, DARK2, 0.96, 0.24, -0.64);
  const cab = [[1.1, 2.18, -0.49], [1.16, 1.7, -0.52], [1.15, 1.1, -0.54], [1.13, 0.55, -0.62], [1.04, 0.2, -0.64]];
  for (let i = 0; i + 1 < cab.length; i++) k.rod(cab[i], cab[i + 1], 0.014, '#0d0f13', 3);
  for (const [a, b] of [[[0.86, 0.05, -0.66], [0.5, 0.016, -0.73]], [[0.5, 0.016, -0.73], [0.05, 0.016, -0.65]], [[0.05, 0.016, -0.65], [-0.5, 0.016, -0.7]]]) k.rod(a, b, 0.014, '#0d0f13', 3);
}

/** V9 (F7): dígito de 7 segmentos com caixinhas (preços do painel, sem textura). */
const SEG7 = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abfgcd'];
function digit(k, d, x, y, z, c, h = 0.075) {
  const w = h * 0.52, t = h * 0.12, half = h / 2;
  const S = { a: [0, h - t, w, t], g: [0, half - t / 2, w, t], d: [0, 0, w, t], f: [-w / 2 + t / 2, half, t, half], b: [w / 2 - t / 2, half, t, half], e: [-w / 2 + t / 2, 0, t, half], c: [w / 2 - t / 2, 0, t, half] };
  for (const s of SEG7[d]) { const [dx, dy, bw, bh] = S[s]; k.box(bw, bh, 0.006, c, x + dx, y + dy, z); }
}
function stallGlow(c) {
  return (add, k) => {
    k.box(2.34, 0.035, 0.05, c, 0, arcY(0.52) - 0.04, 0.55);                                    // fita do toldo (frente)
    k.box(2.08, 0.024, 0.02, c, 0, 0.972, 0.462); for (const x of [-1.147, 1.147]) k.box(0.012, 0.024, 0.55, c, x, 0.93, -0.14);
    k.box(0.98, 0.04, 0.008, c, -0.3, 1.825, -0.401);                                           // título do painel
    for (let r = 0; r < 3; r++) {                                                               // 3 linhas: nome + preço
      const y = 1.71 - r * 0.11;
      let x = -0.76;
      for (const w of [[0.12, 0.07, 0.1], [0.08, 0.16], [0.14, 0.05, 0.06]][r]) { k.box(w, 0.032, 0.006, '#cfe8ff', x + w / 2, y + 0.02, -0.402); x += w + 0.03; }
      const price = [[1, 2], [8], [2, 5]][r];
      price.forEach((d, i) => digit(k, d, 0.13 - (price.length - 1 - i) * 0.062, y, -0.402, c));
      k.box(0.03, 0.009, 0.006, c, 0.04 - (price.length - 1) * 0.062 - 0.012, y + 0.033, -0.402);
    }
    for (const x of [-0.68, 0.04, 0.78]) k.sph(0.04, WARM, x, 1.998, 0.2, 1, 1.2, 1, 6, 4);
    k.box(0.86, 0.006, 0.46, EMBER, 0.6, 1.136, -0.03);                                          // brasa sob a grade
    k.box(0.03, 0.03, 0.006, '#46ff8a', 1.02, 0.17, -0.722);
  };
}
def('street-stall', {
  label: 'Barraca de comida de rua', category: 'Cyberpunk', icon: '🍢', collider: 'box', defaults: { color: '#00e5ff' },
  build: p => {
    const g = grp(), c = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#00e5ff';
    CM(g, 'cstall2', stallBody, 0.5, 0.3);
    GM(g, 'cstall2g' + c, stallGlow(c), 3);
    return g;
  },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
export const CYBER_IDS = Object.keys(DEFS);
