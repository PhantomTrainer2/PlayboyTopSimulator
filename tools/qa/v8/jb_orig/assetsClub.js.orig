// V5 (pacote P) — objetos da boate (102/103) e da fonte termal (88). As luzes do show são materiais compartilhados
// animados pelo controlador (places/show.js): cada objeto só gira as próprias peças (cabeças, lasers, globo);
// cor/brilho/estrobo/pista de LED mudam no material, para todos de uma vez, sem trocar shader.
import * as THREE from 'three';
import { PI, geo, mat, std, glow, vcol, glass, box, cyl, sph, plane, M, grp, CM, colored, ctex, rng, part, liveEntity } from '../build/kit3d.js';
import { signFont } from '../engine/signFonts.js';
import { SHOW, mats, ledUV } from './show.js';
import { ONSEN_WATER_Y } from './onsenData.js';

export const CLUB_DEFS = {};
const def = (id, d) => { CLUB_DEFS[id] = d; };
const hash = s => { let h = 2166136261; for (const ch of String(s || '')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const noShadow = o => { o.castShadow = false; o.receiveShadow = false; o.userData.noAO = true; return o; };

/** Malha de quadradinhos de LED (pista/painel): cada quadrado aponta para um texel da textura 16×16. */
function ledGrid(key, nx, ny, w, h, gap = 0.06, vertical = false) {
  return geo('pp-led:' + key, () => {
    const pos = [], uv = [], nor = [], idx = [];
    const cw = w / nx, ch = h / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x0 = -w / 2 + i * cw + cw * gap / 2, x1 = x0 + cw * (1 - gap), y0 = -h / 2 + j * ch + ch * gap / 2, y1 = y0 + ch * (1 - gap);
      const [u, v] = ledUV(i, j), b = pos.length / 3;
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
        if (vertical) { pos.push(x, y, 0); nor.push(0, 0, 1); } else { pos.push(x, 0, -y); nor.push(0, 1, 0); }
        uv.push(u, v);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeBoundingSphere();
    return g;
  });
}

// ------------------------------------------------------------------ boate
def('dance-floor', {
  label: 'Pista de dança (LED)', category: 'Boate', icon: '🕺', collider: 'none', surface: 'tile', defaults: { w: 6, d: 5 },
  build: p => {
    const g = grp(); const w = Math.max(1, +p.w || 6), d = Math.max(1, +p.d || 5);
    const nx = Math.max(2, Math.round(w / 0.5)), nz = Math.max(2, Math.round(d / 0.5));
    M(g, box(w + 0.1, 0.03, d + 0.1), std('#0b0b10', 0.3, 0.4), 0, 0.015, 0).castShadow = false;
    const t = M(g, ledGrid(`f${nx}x${nz}`, nx, nz, w, d), mats.led(), 0, 0.032, 0); noShadow(t); t.receiveShadow = false;
    return g;
  },
});
def('dj-booth', {
  label: 'Cabine do DJ', category: 'Boate', icon: '🎧', collider: 'box',
  build: (p, ctx) => {
    const g = grp();
    CM(g, 'pp-djbooth', (add, k) => {
      k.box(2.2, 1.05, 0.8, '#121216', 0, 0, 0); k.box(2.3, 0.05, 0.9, '#1d1d24', 0, 1.05, 0); k.box(2.2, 0.04, 0.04, '#c9ced6', 0, 1.0, 0.42);
      for (const x of [-0.65, 0.65]) { k.box(0.5, 0.06, 0.4, '#2b2b33', x, 1.1, -0.05); k.cyl(0.015, 0.015, 0.03, '#c9ced6', x + 0.2, 1.16, -0.18, 6); k.box(0.03, 0.02, 0.22, '#c9ced6', x + 0.18, 1.18, -0.05, 0.2); }
      k.box(0.42, 0.07, 0.36, '#1a1a20', 0, 1.1, -0.05); for (let i = 0; i < 12; i++) k.cyl(0.012, 0.012, 0.02, '#8a8f96', -0.15 + (i % 4) * 0.1, 1.17, -0.18 + Math.floor(i / 4) * 0.09, 8);
      for (let i = 0; i < 3; i++) k.box(0.02, 0.012, 0.08, '#e9ecef', -0.1 + i * 0.1, 1.17, 0.07);
      k.box(0.34, 0.012, 0.24, '#2b2b33', 0.0, 1.17, -0.32); k.box(0.34, 0.22, 0.012, '#2b2b33', 0.0, 1.18, -0.44, 0, -0.3);
      k.torus(0.08, 0.012, '#1a1a1a', -0.95, 1.12, 0.25, 0, 0.6, PI); k.sph(0.035, '#1a1a1a', -1.03, 1.1, 0.25); k.sph(0.035, '#1a1a1a', -0.87, 1.1, 0.25);
    }, 0.4, 0.3);
    const panel = M(g, ledGrid('dj', 16, 3, 2.0, 0.6, 0.12, true), mats.led(), 0, 0.5, 0.405); noShadow(panel);
    const scr = M(g, plane(0.3, 0.19), glow('#00e5ff', 1.6, '#06121a'), 0.0, 1.28, -0.43, -0.3); noShadow(scr);
    const plats = [];
    for (const x of [-0.65, 0.65]) { const pl = part(grp()); pl.position.set(x - 0.05, 1.165, -0.05); g.add(pl); CM(pl, 'pp-platter', (a, k) => { k.cyl(0.15, 0.15, 0.012, '#0d0d0d', 0, 0, 0, 24); k.cyl(0.04, 0.04, 0.014, '#c8102e', 0, 0.001, 0, 12); k.box(0.12, 0.003, 0.01, '#3a3a40', 0.06, 0.013, 0); }, 0.3); plats.push(pl); }
    g.userData.animated = true;
    return { object: g, tick: dt => { const sp = SHOW.on ? 3.5 : 0; for (const pl of plats) pl.rotation.y += dt * sp; } };
  },
});
def('club-speaker', {
  label: 'Caixa de som (boate)', category: 'Boate', icon: '🔊', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'pp-speaker', (add, k) => {
      k.box(0.7, 1.8, 0.6, '#141418', 0, 0, 0); k.box(0.72, 0.03, 0.62, '#2b2b33', 0, 1.8, 0);
      for (const [y, r] of [[0.45, 0.24], [1.05, 0.24], [1.55, 0.09]]) { k.cyl(r, r, 0.04, '#0a0a0c', 0, y, 0.29, 24, PI / 2); k.cyl(r * 0.45, r * 0.3, 0.06, '#2a2a30', 0, y, 0.3, 16, PI / 2); k.sph(r * 0.18, '#3a3a40', 0, y, 0.32); }
    }, 0.6, 0.2);
    for (const [y, r] of [[0.45, 0.25], [1.05, 0.25]]) noShadow(M(g, geo('pp-ring' + r, () => new THREE.TorusGeometry(r, 0.012, 6, 32)), mats.ring(), 0, y, 0.315));
    return g;
  },
});
def('moving-head', {
  label: 'Moving head (luz móvel)', category: 'Boate', icon: '🔦', collider: 'none', defaults: { y: 2.9 },
  build: (p, ctx) => {
    const g = grp(); const y = +p.y || 2.9; const id = ctx?.entity?.id || ''; const slot = hash(id) % 4, ph = (hash(id + 'p') % 1000) / 159;
    CM(g, 'pp-mhbase', (a, k) => { k.box(0.32, 0.06, 0.32, '#16161a', 0, -0.06, 0); k.cyl(0.04, 0.04, 0.06, '#16161a', 0, -0.12, 0, 8); }, 0.4, 0.4, 0, y, 0);
    const yoke = part(grp()); yoke.position.y = y - 0.14; g.add(yoke);
    CM(yoke, 'pp-mhyoke', (a, k) => { k.box(0.3, 0.03, 0.08, '#202026', 0, -0.03, 0); for (const s of [-1, 1]) k.box(0.025, 0.22, 0.06, '#202026', s * 0.14, -0.24, 0); }, 0.4, 0.4);
    const head = part(grp()); head.position.y = -0.2; yoke.add(head);
    CM(head, 'pp-mhhead', (a, k) => { k.cyl(0.11, 0.09, 0.26, '#1a1a20', 0, -0.13, 0, 14); k.cyl(0.085, 0.085, 0.01, '#0d0d10', 0, -0.135, 0, 14); }, 0.35, 0.5);
    noShadow(M(head, geo('pp-mhlens', () => new THREE.CircleGeometry(0.075, 14).rotateX(PI / 2)), mats.lens(slot), 0, -0.136, 0));
    const beam = M(head, geo('pp-beam', () => { const c = new THREE.CylinderGeometry(0.06, 0.55, 4.2, 18, 1, true); c.translate(0, -2.1 - 0.14, 0); return c; }), mats.beam(slot)); noShadow(beam); beam.renderOrder = 4; beam.userData.noDepth = true;
    g.userData.animated = true;
    return {
      object: g,
      tick: () => {
        const S = SHOW, t = S.t;
        if (!S.on) { yoke.rotation.y += (0 - yoke.rotation.y) * 0.05; head.rotation.x += (0.0 - head.rotation.x) * 0.05; return; }
        if (S.mode === 'balada' || S.mode === 'strobe') { const k = (S.beatN + slot) % 4; const tp = [0.9, -0.9, 2.2, -2.2][k], tt = [0.55, 0.35, 0.7, 0.25][(k + 1) % 4]; yoke.rotation.y += (tp + ph - yoke.rotation.y) * 0.12; head.rotation.x += (tt - head.rotation.x) * 0.12; }
        else { yoke.rotation.y = Math.sin(t * 0.7 + ph) * 1.6 + ph; head.rotation.x = 0.35 + Math.sin(t * 1.1 + ph * 2) * 0.35; }
      },
    };
  },
});
def('laser-fx', {
  label: 'Laser (leque)', category: 'Boate', icon: '🟢', collider: 'none', defaults: { y: 2.85 },
  build: (p, ctx) => {
    const g = grp(); const y = +p.y || 2.85; const slot = hash(ctx?.entity?.id || 'l') % 4;
    CM(g, 'pp-laserbox', (a, k) => { k.box(0.3, 0.12, 0.22, '#1a1a20', 0, -0.12, 0); k.box(0.06, 0.04, 0.02, '#00ff88', 0, -0.08, 0.115); }, 0.4, 0.4, 0, y, 0);
    const fan = part(grp()); fan.position.set(0, y - 0.07, 0.11); g.add(fan);
    const lg = geo('pp-laserbeam6', () => new THREE.PlaneGeometry(0.014, 6).translate(0, -3, 0));
    const beams = [];
    for (let i = 0; i < 7; i++) { const b = M(fan, lg, mats.laser(slot), 0, 0, 0, 0, 0, (i - 3) * 0.14); noShadow(b); b.renderOrder = 4; const b2 = M(fan, lg, mats.laser(slot), 0, 0, 0, 0, PI / 2, (i - 3) * 0.14); noShadow(b2); b2.renderOrder = 4; beams.push(b, b2); }
    fan.rotation.x = -0.9;
    g.userData.animated = true;
    return { object: g, tick: () => { const t = SHOW.t; fan.rotation.y = Math.sin(t * 0.8 + slot) * 1.1; fan.rotation.x = -0.75 - Math.sin(t * 1.9 + slot) * 0.35; const spread = 0.12 + Math.sin(t * 0.6) * 0.05; for (let i = 0; i < beams.length; i++) beams[i].rotation.z = (Math.floor(i / 2) - 3) * spread; } };
  },
});
def('mirror-ball', {
  label: 'Globo espelhado', category: 'Boate', icon: '🪩', collider: 'none', defaults: { y: 2.6, r: 6 },
  build: p => {
    const g = grp(); const y = +p.y || 2.6, R = Math.max(2, +p.r || 6);
    CM(g, 'pp-ballrod', (a, k) => { k.cyl(0.008, 0.008, 3.0 - y, '#c9ced6', 0, y, 0, 6); k.cyl(0.05, 0.05, 0.03, '#2b2b2b', 0, 2.97, 0, 10); }, 0.4, 0.6);
    const tex = ctex('pp-facets', 256, 128, (c, w, h) => { const r = rng(3); for (let j = 0; j < 16; j++) for (let i = 0; i < 32; i++) { const v = 120 + r() * 135 | 0; c.fillStyle = `rgb(${v},${v},${v + 10})`; c.fillRect(i * 8, j * 8, 7, 7); } });
    const ball = part(grp()); ball.position.y = y - 0.25; g.add(ball);
    M(ball, sph(0.25, 24, 16), mat('pp-ballm', () => new THREE.MeshStandardMaterial({ map: tex, metalness: 1, roughness: 0.12, emissiveMap: tex, emissive: new THREE.Color('#202020') })));
    // pontinhos de luz refletidos no CHÃO (disco em volta do globo): girar em torno do eixo vertical os mantém no piso
    const pts = geo(`pp-ballspots${R}|${y}`, () => { const r = rng(7); const a = []; for (let i = 0; i < 150; i++) { const th = r() * PI * 2, rr = Math.sqrt(0.05 + r() * 0.95) * R; a.push(Math.cos(th) * rr, -(y - 0.25) + 0.06, Math.sin(th) * rr); } const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); b.computeBoundingSphere(); return b; });
    const spots = new THREE.Points(pts, mats.spot()); spots.frustumCulled = false; spots.userData.noAO = true; spots.userData.noDepth = true; spots.renderOrder = 4; ball.add(spots);
    g.userData.animated = true;
    return { object: g, tick: dt => { ball.rotation.y += dt * (SHOW.on ? 0.6 * SHOW.speed : 0.05); } };
  },
});
def('strobe-light', {
  label: 'Estrobo', category: 'Boate', icon: '⚡', collider: 'none', defaults: { y: 2.85 },
  build: p => { const g = grp(); const y = +p.y || 2.85; CM(g, 'pp-strobe', (a, k) => { k.box(0.4, 0.16, 0.14, '#1a1a20', 0, y - 0.22, 0); k.box(0.04, 0.08, 0.04, '#2b2b33', 0, y - 0.08, 0); }, 0.4, 0.4); noShadow(M(g, plane(0.34, 0.1), mats.strobe(), 0, y - 0.14, 0.071)); noShadow(M(g, plane(0.34, 0.1), mats.strobe(), 0, y - 0.221, 0, PI / 2)); return g; },
});
def('led-bar', {
  label: 'Fita de LED (parede/teto)', category: 'Boate', icon: '💡', collider: 'none', defaults: { l: 4, y: 2.9 },
  build: p => { const g = grp(); const l = Math.max(0.5, +p.l || 4), y = +p.y || 2.9; noShadow(M(g, box(l, 0.025, 0.025), mats.ring(), 0, y, 0.02)); return g; },
});
def('truss', {
  label: 'Treliça de luzes', category: 'Boate', icon: '🏗️', collider: 'none', defaults: { l: 6, y: 2.88 },
  build: p => { const g = grp(); const l = Math.max(1, +p.l || 6), y = +p.y || 2.88; CM(g, 'pp-truss' + l, (a, k) => { for (const z of [-0.12, 0.12]) for (const yy of [0, 0.22]) k.rod([-l / 2, y - yy, z], [l / 2, y - yy, z], 0.018, '#2b2b33'); const n = Math.round(l / 0.3); for (let i = 0; i < n; i++) { const x0 = -l / 2 + i * l / n, x1 = x0 + l / n; k.rod([x0, y, -0.12], [x1, y - 0.22, -0.12], 0.008, '#3a3a44'); k.rod([x0, y, 0.12], [x1, y - 0.22, 0.12], 0.008, '#3a3a44'); } }, 0.4, 0.6); return g; },
});
def('velvet-rope', {
  label: 'Corda de isolamento (VIP)', category: 'Boate', icon: '🎗️', collider: 'none', defaults: { l: 2 },
  build: p => { const g = grp(); const l = Math.max(0.6, +p.l || 2); CM(g, 'pp-rope' + l, (a, k) => { for (const x of [-l / 2, l / 2]) { k.cyl(0.14, 0.16, 0.03, '#c9a227', x, 0, 0, 14); k.cyl(0.025, 0.025, 0.9, '#c9a227', x, 0.03, 0, 10); k.sph(0.045, '#c9a227', x, 0.95, 0); } const n = 10; for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, sag = s => 0.88 - Math.sin(s * PI) * 0.22; k.rod([-l / 2 + t0 * l, sag(t0), 0], [-l / 2 + t1 * l, sag(t1), 0], 0.02, '#8c1023'); } }, 0.4, 0.5); return g; },
});

// ------------------------------------------------------------------ fonte termal (onsen)
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
/** Vapor da água quente: sprites grandes e ralos subindo devagar (GPU; 1 desenho por piscina). */
const onsenSteamMat = () => mat('pp-onsensteam', () => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 } },
  vertexShader: `attribute vec2 corner; attribute float seed; uniform float uTime; varying vec2 vUv; varying float vA;
    void main(){
      float life = fract(uTime * 0.09 + seed);
      vec3 c = position;
      c.y += life * 1.7;
      c.x += sin(uTime * 0.4 + seed * 12.0) * 0.25 * life;
      c.z += cos(uTime * 0.33 + seed * 7.0) * 0.25 * life;
      float size = 0.22 + life * 0.75;
      vec4 mv = modelViewMatrix * vec4(c, 1.0);
      mv.xy += corner * size;
      vA = smoothstep(0.0, 0.25, life) * (1.0 - life) * 0.16;
      vUv = corner;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `varying vec2 vUv; varying float vA;
    void main(){ float d = length(vUv); float a = smoothstep(1.0, 0.0, d) * vA; if (a < 0.003) discard; gl_FragColor = vec4(0.96, 0.96, 0.95, a); }`,
  transparent: true, depthWrite: false,
}));
function onsenSteamGeo(n, ax, az) {
  return geo(`pp-onsensteamg${n}|${ax.toFixed(2)}|${az.toFixed(2)}`, () => {
    const R = rng(n * 13 + 7);
    const pos = [], corner = [], seed = [], idx = [];
    for (let i = 0; i < n; i++) {
      const a = R() * PI * 2, d = Math.sqrt(R());
      for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(Math.cos(a) * d * ax, 0, Math.sin(a) * d * az); corner.push(cx, cy); seed.push(i / n + R() * 0.05); }
      const b = i * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), Math.max(ax, az) + 1.5);
    return g;
  });
}
/** Piscina de pedras com água quente e vapor. params: w, d (m). Assentos: ver places/onsen.js (seatsOf). */
def('onsen-pool', {
  label: 'Fonte termal (onsen)', category: 'Japão', icon: '♨️', collider: 'box', surface: 'stone', defaults: { w: 4.4, d: 3.4 },
  build: (p, ctx) => {
    const g = grp(); const w = Math.max(2, +p.w || 4.4), d = Math.max(2, +p.d || 3.4);
    const rx = w / 2, rz = d / 2;
    CM(g, `pp-onsenrocks${w}x${d}`, (a, k) => {
      const r = rng(11 + Math.round(w * 10 + d));
      const n = Math.round((PI * (rx + rz)) / 0.42);
      for (let i = 0; i < n; i++) {
        const t = (i / n) * PI * 2, s = 0.24 + r() * 0.16, ex = Math.cos(t) * (rx - 0.18), ez = Math.sin(t) * (rz - 0.18);
        const col = ['#6d6862', '#7d776e', '#5a5650', '#8a8378', '#646058'][Math.floor(r() * 5)];
        k.sph(s, col, ex, 0.28 + r() * 0.12, ez, 1.3, 0.95 + r() * 0.3, 1.1, 10, 7);
        if (r() < 0.45) k.sph(s * 0.6, col, ex * 1.05, 0.62 + r() * 0.08, ez * 1.05, 1.2, 0.7, 1, 8, 6);
      }
      // fundo e banco submerso (onde se senta)
      a(new THREE.CylinderGeometry(1, 1, 0.06, 28), '#3f4a48', 0, 0.03, 0, 0, 0, 0, rx - 0.2, 1, rz - 0.2);
      a(new THREE.CylinderGeometry(1, 1, 0.14, 28, 1, true), '#4a5552', 0, 0.12, 0, 0, 0, 0, rx - 0.45, 1, rz - 0.45);
      // bica de bambu despejando água
      k.rod([rx - 0.1, 0.95, 0], [rx - 0.55, 0.85, 0], 0.035, '#a9b56a');
    }, 0.85, 0);
    const rip = ctex('pp-onsenrip2', 256, 256, (c, W, H) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); const r = rng(5); c.strokeStyle = 'rgba(120,170,165,.28)'; for (let i = 0; i < 26; i++) { c.lineWidth = 1 + r() * 2; c.beginPath(); c.ellipse(r() * W, r() * H, 10 + r() * 40, 4 + r() * 14, r() * PI, 0, PI * 2); c.stroke(); } }, { repeat: [2, 2] });
    const wm = mat('pp-onsenwater', () => new THREE.MeshStandardMaterial({ color: '#86cfc4', map: rip, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.74, depthWrite: false, emissive: new THREE.Color('#0d3a36'), emissiveIntensity: 0.6 }));
    const water = M(g, geo('pp-onsensurf', () => new THREE.CircleGeometry(1, 36).rotateX(-PI / 2)), wm, 0, ONSEN_WATER_Y, 0, 0, 0, 0, rx - 0.22, 1, rz - 0.22);
    water.castShadow = false; water.renderOrder = 2;
    const st = new THREE.Mesh(onsenSteamGeo(Math.round(clampN(w * d * 2.2, 12, 60)), rx - 0.4, rz - 0.4), onsenSteamMat());
    st.position.y = ONSEN_WATER_Y; st.frustumCulled = false; st.castShadow = false; st.receiveShadow = false; st.renderOrder = 3;
    st.userData.noAO = true; st.userData.noDepth = true; st.userData.part = true; g.add(st);
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { st.material.uniforms.uTime.value = t; rip.offset.x = (t * 0.01) % 1; rip.offset.y = (t * 0.007) % 1; } };
  },
});
def('bamboo-fence', {
  label: 'Cerca de bambu', category: 'Japão', icon: '🎋', collider: 'box', defaults: { l: 4, h: 2 },
  build: p => {
    const g = grp(); const l = Math.max(0.5, +p.l || 4), h = Math.max(0.8, +p.h || 2);
    CM(g, `pp-bamboo${l}x${h}`, (a, k) => {
      const r = rng(Math.round(l * 7 + h)); const n = Math.round(l / 0.065);
      for (let i = 0; i < n; i++) { const x = -l / 2 + (i + 0.5) * l / n, hh = h * (0.96 + r() * 0.06); const c = ['#a9b56a', '#b8c27a', '#98a45c', '#c2b97a'][Math.floor(r() * 4)]; k.cyl(0.03, 0.03, hh, c, x, 0, 0, 6); for (let s = 0.45; s < hh; s += 0.45) k.cyl(0.034, 0.034, 0.02, '#8a9450', x, s, 0, 6); }
      for (const y of [0.3, h * 0.55, h - 0.2]) { k.box(l, 0.05, 0.05, '#3a2a18', 0, y, 0.05); k.box(l, 0.05, 0.05, '#3a2a18', 0, y, -0.05); }
      for (const x of [-l / 2, l / 2]) k.box(0.1, h + 0.1, 0.1, '#3a2a18', x, 0, 0);
    }, 0.75);
    return g;
  },
});
def('wash-station', {
  label: 'Estação de banho (onsen)', category: 'Japão', icon: '🚿', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'pp-washst', (a, k) => {
      k.box(0.9, 1.6, 0.06, '#d8d2c4', 0, 0, -0.27); k.box(0.9, 0.05, 0.2, '#c9c2b2', 0, 0.75, -0.17);
      k.rod([0.25, 0.85, -0.24], [0.25, 1.75, -0.24], 0.012, '#c9ced6'); k.cyl(0.05, 0.03, 0.03, '#c9ced6', 0.25, 1.73, -0.2, 10, 0.5);
      k.box(0.08, 0.04, 0.06, '#c9ced6', -0.1, 0.8, -0.2); k.rod([-0.1, 0.82, -0.17], [-0.1, 0.72, -0.12], 0.01, '#c9ced6');
      k.box(0.32, 0.22, 0.24, '#b8864e', 0, 0, 0.12); k.box(0.34, 0.03, 0.26, '#a8784a', 0, 0.22, 0.12);
      k.cyl(0.13, 0.11, 0.17, '#c49a5e', 0.3, 0, 0.18, 14); k.torus(0.125, 0.008, '#3a2a18', 0.3, 0.12, 0.18); k.cyl(0.115, 0.115, 0.005, '#bfe8ff', 0.3, 0.13, 0.18, 14);
      k.cyl(0.03, 0.03, 0.14, '#f4f4f2', -0.28, 0.8, -0.18, 10); k.cyl(0.025, 0.025, 0.12, '#2a9d8f', -0.36, 0.8, -0.18, 10);
    }, 0.6);
    M(g, plane(0.5, 0.6), std('#aeb8c2', 0.06, 0.95), 0, 1.2, -0.235).castShadow = false;
    return g;
  },
});
def('basket-shelf', {
  label: 'Prateleira de cestos (vestiário)', category: 'Japão', icon: '🧺', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'pp-basketshelf', (a, k) => {
      for (const y of [0, 0.45, 0.9, 1.35]) k.box(1.4, 0.03, 0.42, '#a8784a', 0, y, 0); for (const x of [-0.7, -0.233, 0.233, 0.7]) k.box(0.03, 1.38, 0.42, '#a8784a', x, 0, 0); k.box(1.4, 1.38, 0.02, '#8a6440', 0, 0, -0.2);
      const r = rng(8);
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const x = -0.466 + i * 0.466, y = 0.03 + j * 0.45; k.box(0.38, 0.22, 0.34, '#c49a5e', x, y, 0.02); for (let s = 0; s < 3; s++) k.box(0.385, 0.012, 0.345, '#a8784a', x, y + 0.05 + s * 0.06, 0.02); if (r() < 0.6) k.box(0.3, 0.07, 0.24, ['#f4f4f2', '#bde0fe', '#f8c8dc'][Math.floor(r() * 3)], x, y + 0.2, 0.02); }
    }, 0.8);
    return g;
  },
});
def('onsen-sign', {
  label: 'Noren do onsen (♨)', category: 'Japão', icon: '♨️', collider: 'none', defaults: { text: 'ゆ', color: '#1d3557', font: '' },
  build: p => {
    const g = grp(); const text = String(p.text || 'ゆ').slice(0, 8), color = p.color || '#1d3557', font = p.font || '';
    M(g, cyl(0.015, 0.015, 1.3, 8), std('#3a2416', 0.6), 0, 2.15, 0.05, 0, 0, PI / 2);
    const tex = ctex(`pp-noren:${text}:${color}:${font}`, 256, 192, (c, w, h) => { c.fillStyle = color; c.fillRect(0, 0, w, h); c.fillStyle = '#f4efe6'; for (let i = 1; i < 3; i++) c.fillRect((w / 3) * i - 2, 30, 4, h); c.font = `bold 44px ${signFont(font, '"Yu Gothic", "Meiryo", sans-serif')}`; c.textAlign = 'center'; c.fillText('♨', w / 2, 52); c.font = `bold ${text.length > 2 ? 46 : 84}px ${signFont(font, '"Yu Gothic", "Meiryo", sans-serif')}`; c.fillText(text, w / 2, 150, w - 20); });
    M(g, geo('pp-norencloth', () => { const pg = new THREE.PlaneGeometry(1.2, 0.85, 6, 4); const pa = pg.attributes.position; for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.sin(pa.getX(i) * 9) * 0.012); pg.computeVertexNormals(); return pg; }), mat(`pp-norenm:${text}:${color}:${font}`, () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide })), 0, 1.72, 0.05).castShadow = false;
    return g;
  },
});
