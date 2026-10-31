// Escrita de sangue (pedido 63): texto editável pelo mestre, com fontes, cor, escorridos, brilho molhado
// e estilos (dedo, pincel, arranhado, spray). Substitui o desenho da primitiva 'pack:wall-writing' das casas
// de terror (mesmos parâmetros: params.text) e acrescenta 'destr:blood-text' (catálogo / ferramenta 🎨 →
// "Escrever com sangue"). A textura é gerada uma vez por texto (cache com contagem de uso).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { h, openWindow, closeWindow, buildForm } from '../ui/dom.js';
import { moldMaterial } from './warm.js';

/** Fontes (do sistema — nada de CDN). Cada uma com alternativas caso a principal não exista. */
export const BLOOD_FONTS = [
  ['dedo', 'Dedo (garrancho)', '"Segoe Print", "Ink Free", "Comic Sans MS", cursive'],
  ['pincel', 'Pincel', '"Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive'],
  ['assustadora', 'Assustadora', '"Chiller", "Jokerman", "Papyrus", "Segoe Print", fantasy'],
  ['gotica', 'Gótica', '"Old English Text MT", "Goudy Old Style", "Times New Roman", serif'],
  ['bastao', 'Bastão (grossa)', 'Impact, "Arial Black", "Segoe UI Black", sans-serif'],
  ['maquina', 'Máquina de escrever', '"Courier New", "Lucida Console", monospace'],
  ['serifa', 'Serifa', 'Georgia, "Times New Roman", serif'],
  ['infantil', 'Infantil', '"Comic Sans MS", "Segoe Print", cursive'],
  ['cursiva', 'Cursiva fina', '"Segoe Script", "Lucida Handwriting", "Brush Script MT", cursive'],
];
export const BLOOD_STYLES = [['dedo', 'Dedo / mão (borrado)'], ['pincel', 'Pincel'], ['arranhado', 'Arranhado (riscado)'], ['spray', 'Spray (pichação)']];
export const BLOOD_COLORS = [['#8a0a12', 'Sangue fresco'], ['#4a0a08', 'Sangue velho'], ['#1c0605', 'Sangue seco (quase preto)'], ['#101010', 'Carvão / tinta preta'], ['#e8e2d4', 'Giz / tinta branca'], ['custom', 'Outra cor…']];
const DEFAULTS = { text: 'SAIA', font: 'dedo', style: 'dedo', color: '#8a0a12', size: 0.42, drips: 0.6, wet: 0.7, splatter: 0.4, shake: 0.4, seed: 7 };

function rng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hex = c => { const n = parseInt(String(c || '#7d0610').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** Desenha a escrita num canvas. → { canvas, aspect, lines } */
export function renderBloodText(p0) {
  const p = { ...DEFAULTS, ...(p0 || {}) };
  const lines = String(p.text ?? 'SAIA').replace(/\r/g, '').split('\n').map(l => l.slice(0, 40)).slice(0, 5);
  if (!lines.some(l => l.trim())) lines[0] = ' ';
  const fam = (BLOOD_FONTS.find(f => f[0] === p.font) || BLOOD_FONTS[0])[2];
  const R = rng((p.seed | 0) + lines.join('').length * 131);
  let fs = 112;
  const meas = document.createElement('canvas').getContext('2d');
  const weight = p.font === 'bastao' || p.font === 'maquina' ? '' : 'bold ';
  meas.font = `${weight}${fs}px ${fam}`;
  let maxW = Math.max(...lines.map(l => meas.measureText(l).width), fs);
  const lineH = fs * 1.15;
  const dripRoom = lineH * (0.35 + 1.1 * p.drips);
  const pad = fs * 0.5;
  let W = maxW + pad * 2, H = lines.length * lineH + dripRoom + pad;
  const k = Math.min(1, 1600 / W, 900 / H);
  W = Math.ceil(W * k); H = Math.ceil(H * k); fs *= k;
  const lh = lineH * k, pd = pad * k;
  // 1) máscara do texto
  const mask = document.createElement('canvas'); mask.width = W; mask.height = H;
  const g = mask.getContext('2d', { willReadFrequently: true });
  g.textBaseline = 'alphabetic'; g.textAlign = 'center';
  g.font = `${weight}${fs}px ${fam}`;
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineCap = 'round';
  const jit = p.shake * fs * 0.03;
  lines.forEach((ln, i) => {
    const y = pd * 0.6 + lh * (i + 0.85);
    if (p.style === 'arranhado') {
      g.lineWidth = Math.max(1.2, fs * 0.018);
      for (let pass = 0; pass < 3; pass++) { g.save(); g.translate((R() - 0.5) * jit * 2, (R() - 0.5) * jit * 2); g.strokeText(ln, W / 2, y); g.restore(); }
    } else {
      // dedo: várias passadas tremidas = traço grosso e irregular; pincel/spray: traço mais limpo
      const passes = p.style === 'dedo' ? 6 : p.style === 'spray' ? 3 : 2;
      for (let pass = 0; pass < passes; pass++) {
        g.save(); g.translate((R() - 0.5) * jit * 2.5, (R() - 0.5) * jit * 2.5); g.rotate((R() - 0.5) * 0.01 * p.shake);
        g.fillText(ln, W / 2, y);
        if (p.style === 'dedo') { g.lineWidth = fs * 0.05; g.globalAlpha = 0.6; g.strokeText(ln, W / 2, y); g.globalAlpha = 1; }
        g.restore();
      }
    }
  });
  // 2) escorridos: das bordas de baixo das letras descem filetes que terminam numa gota
  const md = g.getImageData(0, 0, W, H).data;
  const drips = [];
  if (p.drips > 0 && p.style !== 'arranhado') {
    const step = Math.max(2, Math.round(fs * 0.035));
    for (let x = 0; x < W; x += step) {
      for (let y = H - 2; y > 0; y--) {
        if (md[(y * W + x) * 4 + 3] > 140) {
          if (R() < 0.16 * p.drips) drips.push([x, y, (0.15 + Math.pow(R(), 1.6) * 1.1) * lh * p.drips, Math.max(1.5, fs * (0.02 + R() * 0.035))]);
          break;
        }
      }
    }
    for (const [x, y, len, w] of drips) {
      const end = Math.min(H - w * 1.6, y + len);
      g.beginPath();
      g.moveTo(x - w / 2, y - 2); g.lineTo(x + w / 2, y - 2);
      g.quadraticCurveTo(x + w * 0.3, (y + end) / 2, x + w * 0.22, end);
      g.lineTo(x - w * 0.22, end);
      g.quadraticCurveTo(x - w * 0.3, (y + end) / 2, x - w / 2, y - 2);
      g.fill();
      g.beginPath(); g.arc(x, end, w * 0.62, 0, 6.283); g.fill();
    }
  }
  // 3) respingos em volta (spray/dedo)
  const spl = p.style === 'spray' ? 1.6 * p.splatter + 0.4 : p.splatter;
  if (spl > 0 && p.style !== 'arranhado') {
    const n = Math.round(260 * spl);
    for (let i = 0; i < n; i++) {
      const x = R() * W, y = R() * (H - pd * 0.4);
      const near = md[((Math.min(H - 1, y | 0)) * W + (x | 0)) * 4 + 3] > 0 || R() < 0.12;
      if (!near) continue;
      const r = p.style === 'spray' ? 0.5 + R() * 1.6 : 0.8 + R() * 3.2;
      g.globalAlpha = 0.5 + R() * 0.5;
      g.beginPath(); g.arc(x + (R() - 0.5) * fs * 0.3, y + (R() - 0.5) * fs * 0.3, r, 0, 6.283); g.fill();
    }
    g.globalAlpha = 1;
  }
  // 4) cor: miolo grosso mais escuro, bordas finas mais vivas e "anel de café" seco; brilho molhado
  const blur = document.createElement('canvas'); blur.width = W; blur.height = H;
  const bg = blur.getContext('2d', { willReadFrequently: true });
  bg.filter = `blur(${Math.max(1, fs * 0.03)}px)`;
  bg.drawImage(mask, 0, 0);
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const og = out.getContext('2d');
  const img = og.createImageData(W, H);
  const m2 = g.getImageData(0, 0, W, H).data, b2 = bg.getImageData(0, 0, W, H).data, o = img.data;
  const [cr, cg, cb] = hex(p.color);
  const scratch = p.style === 'arranhado';
  const dark = [cr * 0.42, cg * 0.35, cb * 0.35], bright = [Math.min(255, cr * 1.35 + 18), Math.min(255, cg * 1.2), Math.min(255, cb * 1.2)];
  for (let i = 0; i < o.length; i += 4) {
    const a = m2[i + 3];
    if (!a) continue;
    const thick = b2[i + 3] / 255;                       // ~1 no miolo, menor na borda
    const edge = Math.max(0, Math.min(1, (0.85 - thick) * 2.2));
    const n = (Math.sin(i * 0.000731) * 43758.5453) % 1; // ruído barato
    const t = scratch ? 0.3 : 0.22 + 0.45 * thick;
    let r = bright[0] + (dark[0] - bright[0]) * t, gg = bright[1] + (dark[1] - bright[1]) * t, bb = bright[2] + (dark[2] - bright[2]) * t;
    if (!scratch) { const ring = edge * 0.55 * (1 - p.wet * 0.5); r *= 1 - ring * 0.5; gg *= 1 - ring * 0.5; bb *= 1 - ring * 0.5; } // borda seca escurece
    r *= 0.92 + n * 0.16; gg *= 0.92 + n * 0.16; bb *= 0.92 + n * 0.16;
    o[i] = r; o[i + 1] = gg; o[i + 2] = bb;
    o[i + 3] = scratch ? Math.min(255, a * 0.95) : Math.min(255, a * (0.8 + 0.2 * thick));
  }
  og.putImageData(img, 0, 0);
  if (p.wet > 0.05 && !scratch) {
    // reflexo do molhado: realce suave no alto das letras
    og.globalCompositeOperation = 'source-atop';
    const hg = og.createLinearGradient(0, 0, 0, H);
    hg.addColorStop(0, `rgba(255,190,190,${0.18 * p.wet})`); hg.addColorStop(0.35, 'rgba(255,190,190,0)');
    og.fillStyle = hg; og.fillRect(0, 0, W, H);
    og.globalCompositeOperation = 'source-over';
  }
  return { canvas: out, aspect: W / H, lines: lines.length, heightM: (H / lh) * p.size };
}

// ---------------------------------------------------------------- cache (uma textura por texto)
const _cache = new Map(); // chave → { tex, mat, refs, aspect, heightM }
function keyOf(p) { return JSON.stringify([p.text, p.font, p.style, p.color, p.size, p.drips, p.wet, p.splatter, p.shake, p.seed]); }
function acquire(p) {
  const k = keyOf(p);
  let c = _cache.get(k);
  if (!c) {
    const r = renderBloodText(p);
    const tex = new THREE.CanvasTexture(r.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.85 - 0.65 * (p.wet ?? 0.6), metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    c = { tex, mat, refs: 0, aspect: r.aspect, heightM: r.heightM, k };
    _cache.set(k, c);
  }
  c.refs++;
  return c;
}
function release(c) {
  if (--c.refs > 0) return;
  setTimeout(() => { if (c.refs > 0) return; _cache.delete(c.k); c.tex.dispose(); c.mat.dispose(); }, 4000);
}
let _plane = null;
const plane = () => (_plane ||= new THREE.PlaneGeometry(1, 1));

/** Constrói a escrita. anchor: { y, z } (as casas do gerador põem a escrita a 1,5 m do pé do objeto). */
function buildBloodText(params, anchor) {
  const p = { ...DEFAULTS, ...(params || {}) };
  const c = acquire(p);
  const g = new THREE.Group();
  const m = new THREE.Mesh(plane(), c.mat);
  const hgt = c.heightM, wid = hgt * c.aspect;
  m.scale.set(wid, hgt, 1);
  m.position.set(0, anchor.y + (anchor.top ? -hgt * 0.35 : 0), anchor.z);
  m.receiveShadow = true;
  m.userData.noAO = true;
  m.userData.packId = 'wall-writing';
  g.add(m);
  return { object: g, dispose: () => release(c) };
}

export function installBloodText(app) {
  const st = app.store;
  const def = { category: 'Terror', icon: '🩸', collider: 'none', holdable: false, defaults: { ...DEFAULTS } };
  // as escritas das casas de terror (pacote G) passam a usar este desenho — e ficam editáveis
  registerPrimitive('pack:wall-writing', { ...def, label: 'Escrita de sangue', build: p => buildBloodText(p, { y: 1.5, z: 0.02, top: true }) });
  registerPrimitive('destr:blood-text', { ...def, category: 'Destruição', label: 'Escrita de sangue (editável)', build: p => buildBloodText(p, { y: 0, z: 0.012 }) });
  // molde: mesmo programa do material das escritas
  { const c = document.createElement('canvas'); c.width = c.height = 4; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; moldMaterial(new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true })); }

  const isText = e => e?.kind === 'prop' && (e.primitive === 'pack:wall-writing' || e.primitive === 'destr:blood-text');

  /** Editor com prévia ao vivo (o objeto na cena muda enquanto digita). */
  function edit(id) {
    const e = st.entity(id);
    if (!isText(e) || !st.isGM) return;
    const o = { ...DEFAULTS, ...(e.params || {}) };
    o.colorSel = BLOOD_COLORS.some(c => c[0] === o.color) ? o.color : 'custom';
    let t = null;
    const push = () => { clearTimeout(t); t = setTimeout(() => { const ch = {}; for (const k of Object.keys(DEFAULTS)) ch['params.' + k] = o[k]; st.updateEntity(id, ch).catch(err => app.toast(err.message, 'error')); }, 260); };
    const prev = h('canvas', { style: { width: '100%', maxHeight: '160px', objectFit: 'contain', background: 'repeating-conic-gradient(#d9d2c4 0% 25%, #cfc7b8 0% 50%) 50% / 16px 16px', borderRadius: '8px' } });
    const draw = () => { const r = renderBloodText(o); prev.width = r.canvas.width; prev.height = r.canvas.height; prev.getContext('2d').drawImage(r.canvas, 0, 0); };
    const form = buildForm(o, [
      { path: 'text', label: 'Texto (Enter = nova linha)', type: 'textarea', rows: 3 },
      { path: 'font', label: 'Fonte', type: 'select', options: BLOOD_FONTS.map(f => [f[0], f[1]]) },
      { path: 'style', label: 'Estilo', type: 'select', options: BLOOD_STYLES },
      { path: 'colorSel', label: 'Cor', type: 'select', options: BLOOD_COLORS },
      { path: 'color', label: 'Cor personalizada', type: 'color', show: x => x.colorSel === 'custom' },
      { path: 'size', label: 'Altura da letra (m)', type: 'range', min: 0.1, max: 1.4, step: 0.02 },
      { path: 'drips', label: 'Escorridos', type: 'range', min: 0, max: 1, step: 0.05 },
      { path: 'wet', label: 'Molhado / brilho', type: 'range', min: 0, max: 1, step: 0.05 },
      { path: 'splatter', label: 'Respingos', type: 'range', min: 0, max: 1, step: 0.05 },
      { path: 'shake', label: 'Mão tremida', type: 'range', min: 0, max: 1, step: 0.05 },
      { type: 'button', text: '🎲 Outra variação', action: () => { o.seed = Math.floor(Math.random() * 1e5); draw(); push(); } },
    ], (path, v) => {
      if (path === 'colorSel') { if (v !== 'custom') o.color = v; o.colorSel = v; }
      else o[path] = v;
      form.refresh(); draw(); push();
    });
    // texto: atualiza enquanto digita (o campo do formulário só avisa ao sair)
    form.querySelector('textarea')?.addEventListener('input', ev => { o.text = ev.target.value; draw(); push(); });
    const wid = 'blood-text-' + id;
    openWindow(wid, { title: '🩸 Escrita de sangue', width: 380, content: h('div', prev, form, h('div', { style: { display: 'flex', justifyContent: 'flex-end', marginTop: '8px' } }, h('button.primary', { onclick: () => closeWindow(wid) }, 'Pronto'))) });
    draw();
  }

  /** Cria uma escrita no ponto, virada para a normal da superfície, e abre o editor. */
  async function place(point, normal, params = {}) {
    if (!st.isGM) return app.toast('Só o mestre escreve com sangue.', 'info');
    const n = normal ? normal.clone().normalize() : new THREE.Vector3(0, 1, 0);
    let rotation;
    if (Math.abs(n.y) > 0.7) {
      // chão: deitada, lida a partir da câmera
      const cam = app.engine.camera.position;
      const yaw = Math.atan2(point.x - cam.x, point.z - cam.z);
      rotation = [-Math.PI / 2, 0, Math.PI - yaw];
    } else rotation = [0, Math.atan2(n.x, n.z), 0];
    const pos = point.clone().addScaledVector(n, 0.004);
    const res = await st.createEntities([{ kind: 'prop', name: 'Escrita de sangue', primitive: 'destr:blood-text', position: pos.toArray().map(x => +x.toFixed(3)), rotation: rotation.map(x => +x.toFixed(4)), scale: [1, 1, 1], params: { ...DEFAULTS, seed: Math.floor(Math.random() * 1e5), ...params }, collider: 'none', castShadow: false }]).catch(err => { app.toast(err.message, 'error'); return null; });
    const id = res?.ids?.[0];
    if (id) setTimeout(() => edit(id), 150);
    return id;
  }

  app.bloodText = { edit, place, render: renderBloodText, fonts: BLOOD_FONTS, isText };
  return app.bloodText;
}
