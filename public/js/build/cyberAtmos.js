// V7 (U-atmosfera, blocos 1 e 2): hologramas grandes com quadros animados (atlas por UV), telões LED nas fachadas,
// letreiros suspensos sobre a rua, blimps de propaganda com telão, enxame de drones em órbita (InstancedMesh animado no
// cliente, 2 malhas por enxame), carros voadores à distância (linhas de rastro + pontos, 2 malhas) e chaminés com fumaça.
// Regras de desempenho: nenhuma luz real (só emissivo/aditivo), nenhum shader novo (MeshBasic/Standard compartilhados
// por tipo; cada instância só clona o material e a textura para ter o próprio quadro), nada alocado por quadro (um
// Object3D e um Color de uso geral), e o volume de objetos é fixo por mapa (poucos de cada tipo).
import * as THREE from 'three';
import { createEntity } from '../shared/entities.js';
import { registerPrimitive } from '../engine/primitives.js';
import { PI, mat, geo, rng, std, glow, M, grp, ctex, part, box, sph, plane, cyl, finishStatic } from './kit3d.js';
import './themeFootprints.js';

const NEON = ['#ff2fb0', '#00e5ff', '#b6ff00', '#ffd23f', '#9b5cff', '#ff4d4d', '#2bffb8'];
const FONT = '"Yu Gothic", "Segoe UI", "Meiryo", sans-serif';
const FS = 256; // lado de um quadro de holograma (px)
const LED_FS = 512; // largura de um quadro de telão LED (px); altura 256
const LED_N = 4;
const LED_KINDS = ['ads', 'stock', 'news'];
const _d = new THREE.Object3D(), _e = new THREE.Object3D(), _col = new THREE.Color();
const _black = new THREE.Color(0, 0, 0);
const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ hologramas (quadros desenhados uma vez, em cache)
// Cada desenho recebe a origem x do quadro, o lado do quadro, a fase (0..2π), a cor e o índice do quadro.
const P = (ox, s, fx, fy) => [ox + fx * s, fy * s];
function strokePts(c, pts, w) {
  c.lineWidth = w; c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}
const HOLO = {
  dancer: { n: 4, fps: 5, col: '#ff5ad6', draw(c, ox, s, ph, col) {
    const cs = Math.cos(ph), sn = Math.sin(ph);
    c.fillStyle = col; c.strokeStyle = col; c.lineCap = 'round';
    c.beginPath(); c.arc(...P(ox, s, 0.5, 0.18), s * 0.055, 0, PI * 2); c.fill();
    strokePts(c, [P(ox, s, 0.5, 0.25), P(ox, s, 0.5, 0.55)], s * 0.045);
    strokePts(c, [P(ox, s, 0.5, 0.3), P(ox, s, 0.5 + 0.25 * cs, 0.3 + 0.22 * sn)], s * 0.035);
    strokePts(c, [P(ox, s, 0.5, 0.3), P(ox, s, 0.5 - 0.25 * cs, 0.3 - 0.22 * sn)], s * 0.035);
    strokePts(c, [P(ox, s, 0.5, 0.55), P(ox, s, 0.5 + 0.2 * sn, 0.9 - 0.04 * Math.abs(cs))], s * 0.04);
    strokePts(c, [P(ox, s, 0.5, 0.55), P(ox, s, 0.5 - 0.2 * sn, 0.9 - 0.04 * Math.abs(cs))], s * 0.04);
    c.beginPath(); c.moveTo(...P(ox, s, 0.5, 0.55)); c.lineTo(...P(ox, s, 0.36, 0.72)); c.lineTo(...P(ox, s, 0.64, 0.72)); c.closePath(); c.globalAlpha = 0.6; c.fill(); c.globalAlpha = 1;
  } },
  dragon: { n: 4, fps: 6, col: '#2bffb8', draw(c, ox, s, ph, col) {
    c.fillStyle = col;
    for (let i = 0; i <= 30; i++) {
      const u = i / 30, x = ox + s * (0.08 + 0.8 * u), y = s * (0.5 + 0.17 * Math.sin(u * PI * 2.4 - ph));
      c.beginPath(); c.arc(x, y, s * 0.035 * (1 - 0.6 * u), 0, PI * 2); c.fill();
    }
    const hx = ox + s * 0.9, hy = s * (0.5 + 0.17 * Math.sin(PI * 2.4 - ph));
    c.beginPath(); c.moveTo(hx, hy - s * 0.05); c.lineTo(hx + s * 0.1, hy); c.lineTo(hx, hy + s * 0.05); c.closePath(); c.fill();
  } },
  logo: { n: 1, fps: 1, col: '#00e5ff', spin: true, draw(c, ox, s, ph, col) {
    c.strokeStyle = col; c.fillStyle = '#ffffff'; c.shadowColor = col; c.shadowBlur = 14;
    c.lineWidth = s * 0.03; c.beginPath(); c.arc(ox + s / 2, s / 2, s * 0.38, 0, PI * 2); c.stroke();
    c.font = `bold ${Math.floor(s * 0.24)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('NEO', ox + s / 2, s / 2);
  } },
  fish: { n: 4, fps: 4, col: '#ffd23f', draw(c, ox, s, ph, col) {
    const wag = Math.sin(ph) * 0.05;
    c.fillStyle = col; c.beginPath(); c.ellipse(...P(ox, s, 0.46, 0.5), s * 0.28, s * 0.14, 0, 0, PI * 2); c.fill();
    c.beginPath(); c.moveTo(...P(ox, s, 0.7, 0.5)); c.lineTo(...P(ox, s, 0.92, 0.35 + wag)); c.lineTo(...P(ox, s, 0.92, 0.65 + wag)); c.closePath(); c.fill();
    c.fillStyle = '#05060a'; c.beginPath(); c.arc(...P(ox, s, 0.3, 0.46), s * 0.02, 0, PI * 2); c.fill();
  } },
  kanji: { n: 2, fps: 8, col: '#ff2fb0', draw(c, ox, s, ph, col, f) {
    c.font = `bold ${Math.floor(s * 0.5)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = f ? '#00e5ff' : col; c.shadowColor = col; c.shadowBlur = 16;
    c.fillText('電脳', ox + s / 2 + (f ? s * 0.03 : 0), s / 2);
  } },
  soda: { n: 4, fps: 4, col: '#ff4d4d', draw(c, ox, s, ph, col) {
    c.fillStyle = col; c.shadowColor = col; c.shadowBlur = 10;
    c.beginPath(); c.roundRect(...P(ox, s, 0.3, 0.2), s * 0.4, s * 0.7, s * 0.05); c.fill();
    c.fillStyle = '#ffffff'; c.font = `bold ${Math.floor(s * 0.12)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('NEO', ox + s / 2, s * 0.4); c.font = `bold ${Math.floor(s * 0.09)}px ${FONT}`; c.fillText('COLA', ox + s / 2, s * 0.52);
    c.strokeStyle = '#ffffff'; c.lineWidth = s * 0.012;
    for (let i = 0; i < 5; i++) { const u = (ph / (PI * 2) + i * 0.2) % 1; c.beginPath(); c.arc(...P(ox, s, 0.4 + 0.04 * i, 0.9 - u * 0.6), s * 0.02, 0, PI * 2); c.stroke(); }
  } },
};

/** Textura de quadros (atlas horizontal) do holograma, com linhas de varredura feitas de transparência. */
function holoTex(kind) {
  const K = HOLO[kind];
  return ctex('v7holo' + kind, FS * K.n, FS, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    for (let f = 0; f < K.n; f++) K.draw(c, f * FS, FS, (f / K.n) * PI * 2, K.col, f);
    c.shadowBlur = 0; c.globalCompositeOperation = 'destination-out'; c.fillStyle = 'rgba(0,0,0,0.5)';
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 2); // linhas de varredura: buraco no alfa (o aditivo some ali)
    c.globalCompositeOperation = 'source-over';
  });
}
const holoMat = kind => mat('v7holom' + kind, () => new THREE.MeshBasicMaterial({ map: holoTex(kind), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
/** Material e textura PRÓPRIOS da instância (mesmo programa de shader: só clona; quadro e opacidade por instância). */
function ownMat(base, n) {
  const m = base.clone(); m.map = base.map.clone(); m.map.repeat.set(1 / n, 1);
  return m;
}

def('holo-big', {
  label: 'Holograma grande', category: 'Cyberpunk', icon: '💠', collider: 'none', defaults: { kind: 'dancer', h: 8, b: 5 },
  build: p => {
    const kind = HOLO[p.kind] ? p.kind : 'dancer', K = HOLO[kind], h = +p.h || 8, b = +p.b || 5;
    const g = grp();
    const base = grp(); // poste e base do projetor: estáticos, fundidos numa malha por material
    M(base, cyl(0.1, 0.12, b, 6), std('#20242e', 0.5, 0.6), 0, b / 2, 0);
    M(base, cyl(0.7, 0.8, 0.25, 14), std('#1d2129', 0.6, 0.4), 0, 0.12, 0);
    M(base, cyl(0.35, 0.35, 0.02, 14), glow(K.col, 3), 0, 0.26, 0);
    finishStatic(base); g.add(base);
    const spin = part(grp()); spin.position.y = b; g.add(spin);
    const m = ownMat(holoMat(kind), K.n), tex = m.map;
    const q = new THREE.Mesh(plane(h, h), m); q.position.y = h / 2; q.castShadow = false; q.receiveShadow = false;
    spin.add(q);
    g.userData.animated = true;
    let t = Math.random() * 10; const ph = Math.random() * 6;
    return { object: g, tick: dt => {
      t += dt;
      tex.offset.x = (Math.floor(t * K.fps) % K.n) / K.n; // quadro da animação: só a UV muda (sem recompilar)
      m.opacity = 0.92 + Math.sin(t * 23) * 0.05 - (Math.sin(t * 1.3 + ph) > 0.985 ? 0.6 : 0); // cintilação e falha
      if (K.spin) spin.rotation.y += dt * 0.9;
    } };
  },
});

// ------------------------------------------------------------------ telões LED (atlas animado em loop)
function drawLed(c, ox, kind, f) {
  const W = LED_FS, H = 256;
  c.fillStyle = kind === 'news' && f % 2 ? '#3a0508' : '#05060a'; c.fillRect(ox, 0, W, H);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (kind === 'ads') {
    c.fillStyle = NEON[(f * 2) % NEON.length]; c.font = `bold 96px ${FONT}`; c.fillText(['NEO COLA', 'SAKE 24H', 'ARMAS', '電脳'][f], ox + W / 2, H * 0.42);
    c.fillStyle = '#ffffff'; c.font = `bold 52px ${FONT}`; c.fillText(['¥99', '¥120', 'DESC. 30%', 'HOJE'][f], ox + W / 2, H * 0.78);
  } else if (kind === 'stock') {
    for (let i = 0; i < 20; i++) { const hgt = 30 + ((i * 37 + f * 53) % 150); c.fillStyle = i % 3 ? '#2bffb8' : '#ff4d4d'; c.fillRect(ox + 20 + i * 24, H - 30 - hgt, 16, hgt); }
    c.fillStyle = '#ffd23f'; c.font = `bold 40px ${FONT}`; c.textAlign = 'left'; c.fillText(`▲ 2,${4 + f}%   NEO-TOKYO`, ox + 20 + f * 12, 30);
  } else {
    c.fillStyle = '#ff4d4d'; c.font = `bold 92px ${FONT}`; c.fillText(f % 2 ? 'ALERTA' : '電脳', ox + W / 2, H * 0.45);
    c.fillStyle = '#ffffff'; c.font = `bold 40px ${FONT}`; c.fillText('Distrito 9: tumulto na ponte', ox + W / 2, H * 0.8);
  }
  c.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < H; y += 6) c.fillRect(ox, y, W, 2); // varredura
}
function ledTex(kind) {
  return ctex('v7led' + kind, LED_FS * LED_N, 256, c => { for (let f = 0; f < LED_N; f++) drawLed(c, f * LED_FS, kind, f); });
}
/** Material do telão: opaco e emissivo (sem aditivo), uma textura por tipo, clonada por instância. */
const ledMat = kind => mat('v7ledm' + kind, () => new THREE.MeshBasicMaterial({ map: ledTex(kind), toneMapped: false, side: THREE.FrontSide }));

def('led-wall', {
  label: 'Telão LED (prédio)', category: 'Cyberpunk', icon: '📺', collider: 'none', defaults: { w: 6, h: 2.6, kind: 'ads' },
  build: p => {
    const w = +p.w || 6, h = +p.h || 2.6, kind = LED_KINDS.includes(p.kind) ? p.kind : 'ads';
    const g = grp();
    const rim = grp();
    M(rim, box(w + 0.3, h + 0.3, 0.15), std('#15161c', 0.7, 0.4), 0, 0, -0.08);
    finishStatic(rim); g.add(rim);
    const m = ownMat(ledMat(kind), LED_N), tex = m.map;
    const face = new THREE.Mesh(plane(w, h), m); face.castShadow = false; face.receiveShadow = false;
    const fp = part(grp()); fp.add(face); g.add(fp);
    g.userData.animated = true;
    let t = Math.random() * 4;
    return { object: g, tick: dt => { t += dt; tex.offset.x = (Math.floor(t * 2) % LED_N) / LED_N; } };
  },
});

// ------------------------------------------------------------------ letreiro suspenso que cruza a rua
def('neon-span', {
  label: 'Letreiro suspenso', category: 'Cyberpunk', icon: '🪧', collider: 'none', defaults: { text: 'HOTEL', color: '#ff2fb0', len: 16 },
  build: p => {
    const L = +p.len || 16, col = p.color || '#ff2fb0', text = String(p.text || 'NEO').slice(0, 12);
    const H = L / 8; // faixa 8:1 (textura 1024×128)
    const g = grp();
    const tex = ctex('v7span' + text + col, 1024, 128, (c, w, h) => {
      c.fillStyle = '#05060a'; c.fillRect(0, 0, w, h);
      c.font = `bold ${Math.floor(h * 0.62)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = col; c.shadowBlur = 18; c.fillStyle = '#ffffff'; c.fillText(text, w / 2, h / 2 + 4);
      c.shadowBlur = 0; c.strokeStyle = col; c.lineWidth = 6; c.strokeRect(4, 4, w - 8, h - 8);
    });
    const sm = mat('v7spanm' + text + col, () => new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide }));
    const sign = new THREE.Mesh(plane(L, H), sm); sign.castShadow = false; sign.receiveShadow = false; g.add(sign);
    // tubos de neon nas bordas (material próprio para piscar)
    const tm = glow(col, 3.5).clone();
    for (const s of [-1, 1]) { const tube = new THREE.Mesh(box(L, 0.07, 0.07), tm); tube.position.y = s * (H / 2 + 0.05); tube.castShadow = false; g.add(tube); }
    g.userData.animated = true;
    let t = Math.random() * 9; const base = tm.emissiveIntensity;
    return { object: g, tick: dt => {
      t += dt;
      tm.emissiveIntensity = base * (0.85 + Math.sin(t * 17) * 0.1 - (Math.sin(t * 2.1) > 0.97 ? 0.7 : 0));
    } };
  },
});

// ------------------------------------------------------------------ enxame de drones (instanciado, órbitas circulares)
def('air-swarm', {
  label: 'Enxame de drones', category: 'Cyberpunk', icon: '🛸', collider: 'none', defaults: { n: 8, r: 11, y: 22 },
  build: p => {
    const n = clamp((p.n | 0) || 8, 3, 16), R = +p.r || 11, Y = +p.y || 22;
    const g = grp();
    const body = new THREE.InstancedMesh(box(1, 0.18, 1), std('#1d2129', 0.6, 0.3), n);
    const led = new THREE.InstancedMesh(sph(0.09, 6, 4), mat('v7ledb', () => new THREE.MeshBasicMaterial({ toneMapped: false })), n);
    const ph = [], rr = [], sp = [], yy = [], lc = [];
    for (let i = 0; i < n; i++) {
      ph.push(i / n * PI * 2 + i * 0.37); rr.push(R * (0.6 + 0.4 * (((i * 7) % 5) / 4))); sp.push(0.35 + ((i * 3) % 4) * 0.08); yy.push(Y + ((i * 5) % 4) * 1.5);
      lc.push(new THREE.Color(NEON[i % NEON.length])); led.setColorAt(i, lc[i]);
    }
    body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, Y, 0), R + 4); // o InstancedMesh não sabe o raio da órbita
    led.boundingSphere = body.boundingSphere;
    body.castShadow = false; led.castShadow = false;
    g.add(body, led);
    const place = t => {
      for (let i = 0; i < n; i++) {
        const a = ph[i] + t * sp[i], x = Math.cos(a) * rr[i], z = Math.sin(a) * rr[i], y = yy[i] + Math.sin(t * 1.3 + i) * 0.4;
        _d.position.set(x, y, z); _d.rotation.set(0, -a, 0); _d.updateMatrix(); body.setMatrixAt(i, _d.matrix);
        _e.position.set(x, y - 0.14, z); _e.rotation.set(0, -a, 0); _e.updateMatrix(); led.setMatrixAt(i, _e.matrix);
      }
      body.instanceMatrix.needsUpdate = true; led.instanceMatrix.needsUpdate = true;
    };
    const blink = t => { // poucos com luz piscando (cor ou preto: sem luz real)
      for (let i = 0; i < Math.min(n, 3); i++) led.setColorAt(i, Math.sin(t * 5 + i * 2) > 0.2 ? lc[i] : _black);
      led.instanceColor.needsUpdate = true;
    };
    let t = Math.random() * 20;
    place(t); blink(t);
    g.userData.animated = true;
    return { object: g, tick: dt => { t += dt; place(t); blink(t); } };
  },
});

// ------------------------------------------------------------------ blimp de propaganda com telão nas laterais
def('air-blimp', {
  label: 'Blimp de propaganda', category: 'Cyberpunk', icon: '🎈', collider: 'none', defaults: { len: 24, r: 60, y: 60, spd: 0.025, kind: 'ads' },
  build: p => {
    const L = +p.len || 24, R = +p.r || 60, Y = +p.y || 60, spd = +p.spd || 0.025, kind = LED_KINDS.includes(p.kind) ? p.kind : 'ads';
    const g = grp(); const fly = part(grp()); g.add(fly);
    const hull = std('#3a3f4c', 0.55, 0.1), rad = 3.2;
    M(fly, sph(1, 20, 14), hull, 0, 0, 0, 0, 0, 0, rad, rad, L / 2);
    M(fly, box(0.15, 3, 2.6), hull, 0, 1.6, -L / 2 + 1.5);
    M(fly, box(6, 0.15, 2.6), hull, 0, 0, -L / 2 + 1.5);
    M(fly, box(4, 0.9, 6), std('#15161c', 0.7, 0.4), 0, -rad - 0.5, 0);
    const m = ownMat(ledMat(kind), LED_N), tex = m.map;
    const sw = Math.min(L * 0.6, 14);
    for (const s of [-1, 1]) { // telão nos dois lados (normal para fora)
      const sc = new THREE.Mesh(plane(sw, 2.6), m); sc.position.set(s * (rad + 0.05), 0.3, 0); sc.rotation.y = s * PI / 2; sc.castShadow = false; fly.add(sc);
    }
    const nl = M(fly, sph(0.25, 6, 4), glow('#ff2030', 4), 0, 0, L / 2 - 0.3);
    g.userData.animated = true;
    let t = Math.random() * 30;
    const place = () => { const a = t * spd; fly.position.set(Math.cos(a) * R, Y, Math.sin(a) * R); fly.rotation.y = -a; };
    place();
    return { object: g, tick: dt => {
      t += dt; place(); tex.offset.x = (Math.floor(t * 2) % LED_N) / LED_N; nl.visible = (t % 2) < 0.2;
    } };
  },
});

// ------------------------------------------------------------------ carros voadores distantes (rastro + ponto)
def('air-flyers', {
  label: 'Carros voadores (ao longe)', category: 'Cyberpunk', icon: '🚗', collider: 'none', defaults: { n: 18, r: 90, y: 34 },
  build: p => {
    const n = clamp((p.n | 0) || 18, 4, 40), R = +p.r || 90, Y = +p.y || 34;
    const g = grp();
    const pos = new Float32Array(n * 6), col = new Float32Array(n * 6);
    const ph = [], rr = [], sp = [], yy = [];
    for (let i = 0; i < n; i++) {
      ph.push(Math.random() * PI * 2); rr.push(R * (0.55 + 0.45 * Math.random())); sp.push((0.02 + 0.03 * Math.random()) * (Math.random() < 0.5 ? 1 : -1)); yy.push(Y + Math.random() * 14);
      _col.set(NEON[i % NEON.length]);
      col.set([_col.r * 0.12, _col.g * 0.12, _col.b * 0.12, _col.r, _col.g, _col.b], i * 6); // rastro escuro, cabeça acesa
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, Y, 0), R + 20);
    const lines = new THREE.LineSegments(geo, mat('v7flyl', () => new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
    const dots = new THREE.Points(geo, mat('v7flyp', () => new THREE.PointsMaterial({ size: 1.6, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
    lines.castShadow = false; dots.castShadow = false;
    g.add(lines, dots);
    const upd = t => {
      for (let i = 0; i < n; i++) {
        const a = ph[i] + t * sp[i], rv = rr[i], back = a - Math.sign(sp[i]) * 6 / rv, o = i * 6;
        pos[o] = Math.cos(back) * rv; pos[o + 1] = yy[i]; pos[o + 2] = Math.sin(back) * rv;
        pos[o + 3] = Math.cos(a) * rv; pos[o + 4] = yy[i]; pos[o + 5] = Math.sin(a) * rv;
      }
      geo.attributes.position.needsUpdate = true;
    };
    let t = Math.random() * 10; upd(t);
    g.userData.animated = true;
    return { object: g, tick: dt => { t += dt; upd(t); } };
  },
});

// ------------------------------------------------------------------ V7 (U-atmosfera2, bloco 1): brilho de poluição no horizonte
// Um cilindro aberto por dentro, com faixa de cor (verde ácido, laranja, magenta) e transparência embaixo. 1 malha.
def('horizon-glow', {
  label: 'Horizonte poluído', category: 'Cyberpunk', icon: '🌫️', collider: 'none', defaults: { r: 300, h: 70 },
  build: p => {
    const R = +p.r || 300, Hh = +p.h || 70;
    const tex = ctex('v7horizon', 512, 64, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, '#8cff3a'); gr.addColorStop(0.28, '#ff8a2a'); gr.addColorStop(0.52, '#ff2fb0');
      gr.addColorStop(0.76, '#2bffb8'); gr.addColorStop(1, '#8cff3a');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = 'destination-in'; // o alfa some em direção ao topo do cilindro
      const v = c.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.55, 'rgba(0,0,0,0.6)'); v.addColorStop(1, 'rgba(0,0,0,1)');
      c.fillStyle = v; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over';
    });
    const m = mat('v7horizonm', () => new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, toneMapped: false }));
    const g = grp();
    const cyl0 = new THREE.Mesh(geo('v7hcyl' + R + ',' + Hh, () => new THREE.CylinderGeometry(R, R, Hh, 48, 1, true)), m);
    cyl0.position.y = Hh / 2 - 4; cyl0.castShadow = false; cyl0.receiveShadow = false; g.add(cyl0);
    return { object: g };
  },
});

// ------------------------------------------------------------------ relâmpago de neon distante (zigue-zague + clarão; pisca 1×/5–14 s)
def('neon-flash', {
  label: 'Relâmpago de neon (ao longe)', category: 'Cyberpunk', icon: '⚡', collider: 'none', defaults: { col: '#ff2fb0', w: 160, y: 45, seed: 1 },
  build: p => {
    const col = p.col || '#ff2fb0', W = +p.w || 160, Y = +p.y || 45;
    const rnd = rng(((+p.seed || 1) * 9301 + 49297) | 0);
    const g = grp();
    // zigue-zague (14 trechos) desenhado uma vez; só a visibilidade muda
    const N = 14, pos = new Float32Array(N * 6);
    let x = 0, y = Y + 6;
    for (let i = 0; i < N; i++) {
      const nx = x + (rnd() - 0.5) * W * 0.12 + (W * 0.02), ny = y - (Y + 6) / N * (0.7 + rnd() * 0.6);
      pos.set([x, y, 0, nx, ny, 0], i * 6); x = nx; y = ny;
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const bolt = new THREE.LineSegments(lg, mat('v7flashl' + col, () => new THREE.LineBasicMaterial({ color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
    const glowM = mat('v7flashg' + col, () => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    const sky = new THREE.Mesh(plane(W * 1.4, Y * 1.6), glowM); sky.position.y = Y * 0.6; sky.castShadow = false;
    bolt.castShadow = false; bolt.visible = false; sky.visible = false;
    g.add(sky, bolt);
    g.userData.animated = true;
    let t = rnd() * 6, next = 4 + rnd() * 6, t0 = -1;
    return { object: g, tick: dt => {
      t += dt;
      if (t0 < 0 && t >= next) { t0 = t; } // começa um clarão
      let on = false;
      if (t0 >= 0) {
        const ph = t - t0; // duas batidas curtas (0–0,1 s e 0,16–0,26 s), depois apaga e agenda o próximo
        on = ph < 0.1 || (ph > 0.16 && ph < 0.26);
        if (ph > 0.3) { t0 = -1; next = t + 5 + rnd() * 9; }
      }
      if (bolt.visible !== on) { bolt.visible = on; sky.visible = on; }
    } };
  },
});

// ------------------------------------------------------------------ monotrilho elevado (viga com LED, pilares e trens que passam)
// Os trens andam por posição (um Group por trem, sem recriar nada); a viga e os pilares são uma malha só (fundidos).
def('monorail', {
  label: 'Monotrilho elevado', category: 'Cyberpunk', icon: '🚝', collider: 'none', defaults: { len: 80, y: 9, spd: 9, n: 2 },
  build: p => {
    const L = clamp(+p.len || 80, 20, 220), Y = +p.y || 9, spd = +p.spd || 9, n = clamp((p.n | 0) || 2, 1, 3);
    const g = grp();
    const base = grp();
    M(base, box(L, 0.5, 1.2), std('#2a2f3b', 0.6, 0.5), 0, Y, 0);
    M(base, box(L, 0.12, 0.2), glow('#00e5ff', 1.5), 0, Y - 0.35, 0.65);
    for (let x = -L / 2 + 6; x < L / 2 - 3; x += 14) M(base, box(0.7, Y, 0.7), std('#20242e', 0.5, 0.6), x, Y / 2, 0);
    finishStatic(base); g.add(base);
    const cols = ['#ff2fb0', '#00e5ff', '#ffd23f'];
    const trains = [];
    for (let i = 0; i < n; i++) {
      const tr = part(grp()); g.add(tr);
      const body = M(tr, box(6, 2.2, 2.4), std('#3b4352', 0.5, 0.4), 0, Y + 1.2, 0);
      const win = M(tr, box(5.6, 0.6, 2.5), glow(cols[i % cols.length], 2.2), 0, Y + 1.5, 0);
      body.castShadow = false; win.castShadow = false;
      trains.push({ tr, ph: i / n * L });
    }
    g.userData.animated = true;
    let t = Math.random() * 40;
    const wrap = v => ((v % L) + L) % L - L / 2;
    return { object: g, tick: dt => {
      t += dt;
      for (const q of trains) q.tr.position.x = wrap(q.ph + t * spd);
    } };
  },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);

/**
 * Espalha a atmosfera no mapa cyberpunk (chamado por cyberStreet, build/themeCity.js). `ctx` é o da rua (ents, R, segs,
 * built, total, si) e `H` traz os ajudantes do próprio themeCity (put, item, facadeAt, FACE, crossings) para manter a
 * mesma ocupação e as mesmas regras de fachada. Quantidades fixas por mapa; nada aqui cria luz real.
 */
export function cyberAtmosStreet(ctx, H) {
  const { ents, R, segs, built, total, si } = ctx;
  const r3 = n => Math.round(n * 1000) / 1000;
  const cross = H.crossings(segs);
  const ORDER = ['dancer', 'dragon', 'logo', 'fish', 'kanji', 'soda'];
  const TXT = ['HOTEL', 'NOODLES', 'ARMAS', '電脳', 'BAR', '24H', 'CLINICA', 'CYBER', 'ネオン'];
  // 1) hologramas grandes nos cantos de cruzamentos (até 14)
  let holos = 0;
  for (const c of cross) {
    if (holos >= 14 || !R.chance(0.45)) continue;
    const x = c.x + (R.chance(0.5) ? 1 : -1) * (c.wx / 2 + 2.2), z = c.z + (R.chance(0.5) ? 1 : -1) * (c.wz / 2 + 2.2);
    if (H.put(ctx, 'holo-big', x, 0.06, z, 0, { name: 'Holograma', params: { kind: ORDER[holos % ORDER.length], h: r3(R.range(7, 9)), b: r3(R.range(4.5, 6)) } }, 0.8)) holos++;
  }
  // 2) telões LED em prédios de 3+ andares (até 16)
  let leds = 0;
  for (const p of built) {
    if (leds >= 16) break;
    if ((p.it.floors || 1) < 3 || !R.chance(0.3)) continue;
    const r0 = p.rect, fw = (p.side === 'S' || p.side === 'N') ? r0.x1 - r0.x0 : r0.z1 - r0.z0;
    const [x, z] = H.facadeAt(p, R.chance(0.5) ? 0.3 : 0.7, 0.12);
    H.item(ents, 'led-wall', x, p.baseY + 3.6, z, H.FACE[p.side], { params: { w: r3(Math.min(fw * 0.4, 9)), h: 2.6, kind: R.pick(LED_KINDS) }, collider: 'none' });
    leds++;
  }
  // 3) letreiros suspensos cruzando a rua (até 8), na altura dos andares de cima
  let spans = 0;
  for (const c of cross) {
    if (spans >= 8 || !R.chance(0.3)) continue;
    const rot = R.chance(0.5) ? 0 : PI / 2; // 0: texto ao longo do eixo x (cruza a rua de z, largura wx)
    H.item(ents, 'neon-span', c.x, 8.5, c.z, rot, { params: { text: R.pick(TXT), color: R.pick(NEON), len: r3((rot ? c.wz : c.wx) + 8) }, collider: 'none' });
    spans++;
  }
  // 4) enxames de drones em órbita sobre os cruzamentos (2, 4 ou 6 por mapa, conforme o tamanho)
  // (validate.js: duplicada = mesmo tipo/primitiva/posição/andar; por isso cada enxame usa um cruzamento diferente)
  const swarms = Math.min([2, 4, 6][si] ?? 4, cross.length);
  const picked = R.shuffle(cross.map((c, i) => i)).slice(0, swarms);
  for (const i of picked) {
    const c = cross[i];
    H.item(ents, 'air-swarm', c.x, 0.06, c.z, 0, { params: { n: 6 + R.int(0, 4), r: r3(R.range(9, 13)), y: r3(R.range(20, 26)) }, collider: 'none' });
  }
  // 5) blimps de propaganda e carros voadores ao longe. Cada blimp orbita a PRÓPRIA posição de entidade: os dois
  // ficam em pontos distintos (dentro do mapa, em diagonal) para não colidirem na validação. Carros: na origem, único.
  const half = Math.max(total.x, total.z) / 2;
  H.item(ents, 'air-blimp', r3(-half * 0.3), 0, r3(-half * 0.3), 0, { params: { len: 24, r: r3(half * 0.25), y: 60, spd: 0.025, kind: 'ads' }, collider: 'none' });
  H.item(ents, 'air-blimp', r3(half * 0.3), 0, r3(half * 0.3), 0, { params: { len: 30, r: r3(half * 0.2), y: 78, spd: -0.016, kind: 'news' }, collider: 'none' });
  H.item(ents, 'air-flyers', 0, 0, 0, 0, { params: { n: 18, r: r3(half + 26), y: 34 }, collider: 'none' });
  // 6) chaminés com fumaça em prédios altos (emissor de fumaça existente, poucos)
  let stacks = 0;
  for (const p of built) {
    if (stacks >= 5) break;
    const fl = p.it.floors || 1;
    if (fl < 6 || !R.chance(0.2)) continue;
    const r0 = p.rect;
    ents.push(createEntity('emitter', { name: 'Chaminé', effect: 'smoke', position: [r3((r0.x0 + r0.x1) / 2), r3(p.baseY + fl * 3 + 0.5), r3((r0.z0 + r0.z1) / 2)], size: [1.2, 4, 1.2], intensity: 0.45, color: '#9a9aa8', level: 0 }));
    stacks++;
  }
  // 7) V7 (U-atmosfera2): monotrilho sobre a avenida mais longa (eixo x), horizonte poluído e relâmpagos de neon ao longe
  const avenues = segs.filter(s => s.axis === 'x' && !s.river).sort((p, q) => (q.b - q.a) - (p.b - p.a));
  let rails = 0;
  if (avenues[0] && avenues[0].b - avenues[0].a > 30) {
    const s = avenues[0];
    H.item(ents, 'monorail', r3((s.a + s.b) / 2), 0, r3(s.c), 0, { params: { len: r3(Math.min(s.b - s.a - 4, 200)), y: 9, spd: 9, n: 2 }, collider: 'none' });
    rails = 1;
  }
  H.item(ents, 'horizon-glow', 0, 0, 0, 0, { params: { r: r3(half + 120), h: 70 }, collider: 'none' });
  H.item(ents, 'neon-flash', r3(-half - 200), 0, r3(-half * 0.5), PI / 2, { params: { col: '#ff2fb0', w: 160, y: 45, seed: 3 }, collider: 'none' });
  H.item(ents, 'neon-flash', r3(half * 0.6 + 120), 0, r3(-half - 200), 0, { params: { col: '#00e5ff', w: 140, y: 50, seed: 7 }, collider: 'none' });
  // 8) V7 (U-atmosfera2): vapor de bueiro em alguns cruzamentos (emissor de fumaça, poucos: cada um custa partículas)
  let steam = 0;
  for (const c of cross) {
    if (steam >= ([4, 7, 10][si] ?? 7) || !R.chance(0.5)) continue; // V8 (J-C, A5): vapor de bueiro mais presente (teto por tamanho de mapa)
    ents.push(createEntity('emitter', { name: 'Vapor de bueiro', effect: 'smoke', position: [r3(c.x), 0.3, r3(c.z)], size: [1.6, 0.6, 1.6], intensity: 0.25, color: '#c9d2dc', level: 0 }));
    steam++;
  }
  return { holos, leds, spans, swarms, stacks, rails, steam };
}
