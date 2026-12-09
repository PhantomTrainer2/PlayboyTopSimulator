// V8 (J-B, Fase 7 item 2) — peças do mapa "Fonte termal (onsen)" e da piscina de onsen renovada: rochas vulcânicas FACETADAS e
// molhadas (roughness 0.15, nada de esferas), vapor denso (nuvens que sobem + camada de névoa baixa, tudo em 1 malha de billboards,
// sem passe novo), água azul-leitosa / esmeralda / jade com ondulação (mapa de normais que corre), bica de bambu com água caindo,
// pavilhão aberto de hinoki com telhado de verdade, terraços de pedra com escada, biombos de bambu trançado, baldes (oke) com toalha,
// bica shishi-odoshi que balança e névoa de vapor em área. Os ids são registrados como "pack:<id>" por mods/places.js (registerPlaces).
// As medidas/assentos da piscina (places/onsenData.js, places/onsen.js) NÃO mudam: entrar/sair da fonte funciona igual.
import * as THREE from 'three';
import { registerFootprints } from '../engine/generators.js';
import { surfaceMaterial, surfaceInfo } from '../engine/proceduralTextures.js';
import { PI, geo, mat, std, glow, M, grp, CM, ctex, rng, part } from '../build/kit3d.js';
import { ONSEN_WATER_Y } from './onsenData.js';

export const ONSEN_DEFS = {};
const def = (id, d) => { ONSEN_DEFS[id] = d; };

// V8: pegadas nominais para o validador (o biombo mede ate 3 m, mas dois biombos lado a lado nao podem contar como sobrepostos)
registerFootprints({
  'volcanic-rock': [1.5, 1.3, 0, 'Rochas vulcânicas molhadas'], 'onsen-terrace': [8, 6, 0, 'Terraço de pedra', 'none'], 'onsen-pavilion': [11, 7.6, 1, 'Pavilhão de hinoki (onsen)', 'markers'],
  'bamboo-screen': [1.8, 0.14, 1, 'Biombo de bambu trançado'], oke: [0.4, 0.4, 0, 'Balde de madeira (oke)', 'none'], 'shishi-odoshi': [0.9, 0.9, 0, 'Bica de bambu (shishi-odoshi)'],
  'onsen-mist': [6, 4, 0, 'Névoa de vapor', 'none'],
});

const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];

// ------------------------------------------------------------------ rochas facetadas
/** hash 0..1 do ponto (arredondado) + semente: vértices coincidentes (cantos compartilhados) se movem juntos, sem rachaduras. */
function hsh(x, y, z, s) {
  let h = (Math.round(x * 997) * 73856093) ^ (Math.round(y * 997) * 19349663) ^ (Math.round(z * 997) * 83492791) ^ Math.imul(s + 1, 2654435761);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Rocha vulcânica de raio 1: icosaedro (não indexado → normais planas, facetas) com vértices sacudidos e a base achatada. */
export function rockGeo(seed = 0, detail = 1) {
  return geo(`jb-rock${seed}|${detail}`, () => {
    let g = new THREE.IcosahedronGeometry(1, detail);
    if (g.index) g = g.toNonIndexed();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.76 + 0.46 * hsh(x, y, z, seed);
      p.setXYZ(i, x * k, y * k * (y < 0 ? 0.55 : 1), z * k);
    }
    g.computeVertexNormals();
    return g;
  });
}
export const ROCK_COLS = ['#34353a', '#3f4044', '#2c2d31', '#4a4a4e', '#3a3834', '#55524c', '#303236'];
const MOSS = ['#46662c', '#3f5c2a', '#587a34'];
/** Uma rocha na peça fundida (add do colored): sx/sy/sz = tamanho; rotação em y aleatória. */
export function addRock(add, seed, detail, col, x, y, z, sx, sy, sz, ry) { add(rockGeo(seed, detail), col, x, y, z, 0, ry, 0, sx, sy, sz); }

// ------------------------------------------------------------------ água (ondulação)
const WATER = {
  jade: { color: '#86cfc4', emissive: '#0d3a36', ei: 0.6, op: 0.74, rough: 0.06 },
  milky: { color: '#a9d3e6', emissive: '#2b5e7c', ei: 0.55, op: 0.9, rough: 0.12 },       // azul-leitosa
  emerald: { color: '#33b58f', emissive: '#07503c', ei: 0.7, op: 0.84, rough: 0.05 },      // verde-esmeralda
};
export const WATER_VARIANTS = Object.keys(WATER);
let _rip = null, _ripN = null;
function rippleTextures() {
  if (_rip) return [_rip, _ripN];
  _rip = ctex('pp-onsenrip2', 256, 256, (c, W, H) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); const r = rng(5); c.strokeStyle = 'rgba(120,170,165,.28)'; for (let i = 0; i < 26; i++) { c.lineWidth = 1 + r() * 2; c.beginPath(); c.ellipse(r() * W, r() * H, 10 + r() * 40, 4 + r() * 14, r() * PI, 0, PI * 2); c.stroke(); } }, { repeat: [2, 2] });
  // mapa de normais de ondinhas (soma de senos com períodos inteiros → emenda sem costura)
  _ripN = ctex('jb-onsenripn', 128, 128, (c, W, H) => {
    const id = c.createImageData(W, H), waves = [[3, 1, 0.3], [-2, 3, 1.7], [1, -4, 2.9], [5, 2, 4.1]], hgt = (x, y) => { let h = 0; for (const [kx, ky, ph] of waves) h += Math.sin(((kx * x + ky * y) / W) * PI * 2 + ph); return h * 0.25; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = hgt((x + 1) % W, y) - hgt((x - 1 + W) % W, y), dy = hgt(x, (y + 1) % H) - hgt(x, (y - 1 + H) % H), l = Math.hypot(dx * 3, dy * 3, 1), q = (y * W + x) * 4;
      id.data[q] = (-dx * 3 / l * 0.5 + 0.5) * 255; id.data[q + 1] = (-dy * 3 / l * 0.5 + 0.5) * 255; id.data[q + 2] = (1 / l * 0.5 + 0.5) * 255; id.data[q + 3] = 255;
    }
    c.putImageData(id, 0, 0);
  }, { srgb: false, repeat: [3, 3] });
  return [_rip, _ripN];
}
export function onsenWaterMat(variant) {
  const v = WATER[variant] ? variant : 'jade', W = WATER[v];
  return mat('jb-onsenwater-' + v, () => {
    const [rip, ripN] = rippleTextures();
    return new THREE.MeshStandardMaterial({ color: W.color, map: rip, normalMap: ripN, normalScale: new THREE.Vector2(0.32, 0.32), roughness: W.rough, metalness: 0.15, transparent: true, opacity: W.op, depthWrite: false, emissive: new THREE.Color(W.emissive), emissiveIntensity: W.ei });
  });
}
/** Faz as ondinhas correrem (as texturas são compartilhadas: chamar de qualquer piscina por quadro é barato e idempotente). */
export function onsenRipples(t) {
  if (!_rip) return;
  _rip.offset.x = (t * 0.01) % 1; _rip.offset.y = (t * 0.007) % 1;
  _ripN.offset.x = (t * 0.022) % 1; _ripN.offset.y = (-t * 0.015) % 1;
}

// ------------------------------------------------------------------ vapor denso (nuvens + névoa baixa; 1 desenho)
const steamMat = () => mat('jb-onsensteam', () => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 } },
  vertexShader: `attribute vec2 corner; attribute float seed; attribute float kind; uniform float uTime; varying vec2 vUv; varying float vA; varying float vS;
    void main(){
      float life = fract(uTime * mix(0.075, 0.03, kind) + seed);
      vec3 c = position;
      c.y += life * mix(2.5, 0.5, kind) + kind * 0.1;
      c.x += sin(uTime * 0.4 + seed * 12.0) * 0.32 * life + kind * cos(uTime * 0.12 + seed * 9.0) * 0.4;
      c.z += cos(uTime * 0.33 + seed * 7.0) * 0.32 * life + kind * sin(uTime * 0.10 + seed * 5.0) * 0.4;
      float size = mix(0.3 + life * 1.0, 0.95 + life * 0.8, kind);
      float ca = cos(seed * 40.0), sa = sin(seed * 40.0);
      vec2 rc = vec2(corner.x * ca - corner.y * sa, corner.x * sa + corner.y * ca);
      vec4 mv = modelViewMatrix * vec4(c, 1.0);
      mv.xy += rc * size;
      vA = smoothstep(0.0, 0.2, life) * (1.0 - life) * mix(0.13, 0.1, kind);
      vUv = corner; vS = seed;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `varying vec2 vUv; varying float vA; varying float vS;
    void main(){
      float d = length(vUv);
      float n = 0.88 + 0.12 * sin(vUv.x * 5.0 + vS * 40.0) * sin(vUv.y * 4.0 + vS * 23.0);
      float a = exp(-d * d * 3.4) * smoothstep(1.0, 0.7, d) * vA * n;
      if (a < 0.003) discard;
      gl_FragColor = vec4(0.95, 0.96, 0.97, a);
    }`,
  transparent: true, depthWrite: false,
}));
/** n nuvens (kind 0, sobem 2,5 m) + m manchas de névoa baixa (kind 1), espalhadas numa elipse (ax × az). */
function steamGeo(n, m, ax, az) {
  return geo(`jb-steamg${n}|${m}|${ax.toFixed(2)}|${az.toFixed(2)}`, () => {
    const R = rng(n * 13 + m * 7 + 7), pos = [], corner = [], seed = [], kind = [], idx = [];
    let b = 0;
    const one = (k, i, cnt) => {
      const a = R() * PI * 2, d = Math.sqrt(R()) * (k ? 1.1 : 1);
      for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(Math.cos(a) * d * ax, 0, Math.sin(a) * d * az); corner.push(cx, cy); seed.push(i / cnt + R() * 0.05); kind.push(k); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3); b += 4;
    };
    for (let i = 0; i < n; i++) one(0, i, n);
    for (let i = 0; i < m; i++) one(1, i, m);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), Math.max(ax, az) * 1.1 + 2.2);
    return g;
  });
}
export function steamMesh(ax, az, n, m, y = 0) {
  const st = new THREE.Mesh(steamGeo(n, m, ax, az), steamMat());
  st.position.y = y; st.frustumCulled = false; st.castShadow = false; st.receiveShadow = false; st.renderOrder = 3;
  st.userData.noAO = true; st.userData.noDepth = true; st.userData.part = true;
  return st;
}

// ------------------------------------------------------------------ jato de água + marolas
const streamMat = () => mat('jb-onsenstream', () => new THREE.MeshBasicMaterial({
  map: ctex('jb-streak', 32, 128, (c, W, H) => { const r = rng(9); c.clearRect(0, 0, W, H); for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H, l = 12 + r() * 40; const gr = c.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${0.5 + r() * 0.5})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(x, y, 1.5 + r() * 2, l); } }, { repeat: [1, 1] }),
  color: '#dff2ff', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide,
}));
const streamGeo = () => geo('jb-streamg', () => { const a = new THREE.PlaneGeometry(0.075, 1).translate(0, -0.5, 0), b = a.clone().rotateY(PI / 2); const g = new THREE.BufferGeometry(); const m = [a, b]; const pos = [], uv = [], idx = []; let o = 0; for (const q of m) { pos.push(...q.attributes.position.array); uv.push(...q.attributes.uv.array); idx.push(...[...q.index.array].map(i => i + o)); o += 4; } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; });
const ringMat = i => mat('jb-onsenring' + i, () => new THREE.MeshBasicMaterial({ color: '#eaf6ff', transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }));
const ringGeo = () => geo('jb-ringg', () => new THREE.RingGeometry(0.09, 0.13, 20).rotateX(-PI / 2));
function noShadow(o) { o.castShadow = false; o.receiveShadow = false; o.userData.noAO = true; return o; }
/** Jato de água de `top` até `bot` (m) na posição x,z do grupo + dois anéis de marola no nível `bot`. Devolve o tick(t). */
function addStream(g, x, z, top, bot) {
  const [sm1, sm2] = [ringMat(0), ringMat(1)];
  const s = noShadow(M(g, streamGeo(), streamMat(), x, top, z)); s.scale.y = Math.max(0.05, top - bot); s.renderOrder = 4; s.userData.noDepth = true; part(s);
  const r1 = noShadow(M(g, ringGeo(), sm1, x, bot + 0.006, z)), r2 = noShadow(M(g, ringGeo(), sm2, x, bot + 0.006, z)); r1.renderOrder = r2.renderOrder = 4; part(r1); part(r2);
  const tex = streamMat().map;
  return { stream: s, rings: [r1, r2], tick: t => {
    tex.offset.y = (-t * 1.7) % 1;
    for (let i = 0; i < 2; i++) { const k = (t * 0.8 + i * 0.5) % 1, sc = 0.55 + k * 2.4; (i ? r2 : r1).scale.set(sc, 1, sc); (i ? sm2 : sm1).opacity = (1 - k) * (1 - k) * 0.5; }
  } };
}

// ------------------------------------------------------------------ piscina (chamada por places/assetsClub.js: def 'onsen-pool')
export function buildOnsenPool(p) {
  const g = grp();
  const w = Math.max(2, +p.w || 4.4), d = Math.max(2, +p.d || 3.4), variant = WATER[p.variant] ? p.variant : 'jade';
  const rx = w / 2, rz = d / 2;
  CM(g, `jb-onsenrocks2|${w}x${d}`, (add, k) => {
    const r = rng(11 + Math.round(w * 10 + d));
    const n = Math.round((PI * (rx + rz)) / 0.42);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * PI * 2, s = 0.22 + r() * 0.17, ex = Math.cos(t) * (rx - 0.18), ez = Math.sin(t) * (rz - 0.18), col = pick(r, ROCK_COLS);
      const sx = s * (1.15 + r() * 0.35), sy = s * (0.78 + r() * 0.32), sz = s * (1 + r() * 0.3), y = 0.28 + r() * 0.1;
      addRock(add, i % 6, 1, col, ex, y, ez, sx, sy, sz, r() * 6.28);
      if (r() < 0.45) addRock(add, (i + 3) % 6, 1, pick(r, ROCK_COLS), ex * 1.04, 0.58 + r() * 0.08, ez * 1.04, sx * 0.6, sy * 0.62, sz * 0.6, r() * 6.28);
      if (r() < 0.22) addRock(add, 2, 0, pick(r, MOSS), ex, y + sy * 0.78, ez, sx * 0.62, sy * 0.2, sz * 0.62, r() * 6.28); // musgo no topo
    }
    // pedrinhas soltas fora do anel (ficam a menos de 0,4 m das rochas: o ponto de saída continua livre)
    for (let i = 0; i < Math.round(n * 0.35); i++) {
      const t = r() * PI * 2, s = 0.06 + r() * 0.07;
      addRock(add, i % 6, 0, pick(r, ROCK_COLS), Math.cos(t) * (rx + 0.12 + r() * 0.12), 0.04, Math.sin(t) * (rz + 0.12 + r() * 0.12), s * 1.3, s * 0.8, s, r() * 6.28);
    }
    // fundo e banco submerso (onde se senta)
    add(new THREE.CylinderGeometry(1, 1, 0.06, 28), '#3f4a48', 0, 0.03, 0, 0, 0, 0, rx - 0.2, 1, rz - 0.2);
    add(new THREE.CylinderGeometry(1, 1, 0.14, 28, 1, true), '#4a5552', 0, 0.12, 0, 0, 0, 0, rx - 0.45, 1, rz - 0.45);
    // bica de bambu (kakei): pilha de rochas na borda, cano inclinado com nós e boca aberta, apoio em V
    const mx = rx + 0.04;
    addRock(add, 1, 1, '#3a3b40', mx, 0.5, 0.0, 0.34, 0.42, 0.34, 0.4); addRock(add, 4, 1, '#2f3034', mx - 0.12, 0.45, 0.3, 0.24, 0.3, 0.24, 1.2); addRock(add, 0, 1, '#47484d', mx - 0.12, 0.45, -0.3, 0.24, 0.32, 0.24, 2.4);
    const A = [mx, 1.0, 0], B = [rx - 0.62, 0.84, 0], tp = (a, b, rt, rb, col) => { const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()), e = new THREE.Euler().setFromQuaternion(q); add(new THREE.CylinderGeometry(rt, rb, va.distanceTo(vb), 8), col, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, e.x, e.y, e.z); };
    tp(A, B, 0.04, 0.047, '#a9b56a');
    for (const f of [0.18, 0.5, 0.82]) { const q = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, 0]; tp([q[0] + 0.012, q[1], 0], [q[0] - 0.012, q[1], 0], 0.052, 0.052, '#6b7a38'); }
    tp(B, [B[0] - 0.03, B[1] - 0.012, 0], 0.052, 0.052, '#3a2a18'); // boca escura
    tp([mx - 0.05, 0.7, 0.16], [mx - 0.26, 0.93, 0.02], 0.016, 0.016, '#7a6a3a'); tp([mx - 0.05, 0.7, -0.16], [mx - 0.26, 0.93, -0.02], 0.016, 0.016, '#7a6a3a');
  }, 0.15, 0);
  // água com ondinhas que correm (mapa de normais)
  const water = M(g, geo('pp-onsensurf', () => new THREE.CircleGeometry(1, 36).rotateX(-PI / 2)), onsenWaterMat(variant), 0, ONSEN_WATER_Y, 0, 0, 0, 0, rx - 0.22, 1, rz - 0.22);
  water.castShadow = false; water.renderOrder = 2;
  const jet = addStream(g, rx - 0.66, 0, 0.82, ONSEN_WATER_Y);
  // vapor denso: nuvens que sobem + névoa baixa em volta da piscina
  const st = steamMesh(rx - 0.3, rz - 0.3, Math.round(clampN(w * d * 2.2, 18, 56)), Math.round(clampN(w * d * 0.8, 8, 20)), ONSEN_WATER_Y);
  g.add(st);
  g.userData.animated = true;
  return { object: g, tick: (dt, t) => { st.material.uniforms.uTime.value = t; onsenRipples(t); jet.tick(t); } };
}

// ------------------------------------------------------------------ rochas vulcânicas em grupo
def('volcanic-rock', {
  label: 'Rochas vulcânicas molhadas', category: 'Japão', icon: '🪨', collider: 'box', surface: 'stone', defaults: { seed: 1, n: 6, r: 0.55 },
  build: p => {
    const g = grp(); const seed = (p.seed | 0) || 1, n = clampN(p.n | 0 || 6, 2, 16), R = clampN(+p.r || 0.55, 0.2, 2);
    CM(g, `jb-vrock|${seed}|${n}|${R}`, (add) => {
      const r = rng(seed * 53 + n);
      for (let i = 0; i < n; i++) {
        const a = r() * PI * 2, dd = i === 0 ? 0 : Math.sqrt(r()) * R, s = (i === 0 ? 0.36 : 0.14 + r() * 0.2) * (R / 0.55 * 0.5 + 0.5), c = pick(r, ROCK_COLS);
        addRock(add, (seed + i) % 6, 1, c, Math.cos(a) * dd, s * 0.55, Math.sin(a) * dd, s * (1.1 + r() * 0.4), s * (0.7 + r() * 0.4), s * (1 + r() * 0.3), r() * 6.28);
        if (r() < 0.25) addRock(add, 2, 0, pick(r, MOSS), Math.cos(a) * dd, s * 1.05, Math.sin(a) * dd, s * 0.7, s * 0.18, s * 0.7, r() * 6.28);
      }
    }, 0.15, 0);
    return g;
  },
});

// ------------------------------------------------------------------ terraço de pedra (muro de rochas facetadas + piso + escada)
const slabMat = (kind, w, d) => mat(`jb-terr-${kind}|${w.toFixed(1)}|${d.toFixed(1)}`, () => { const sc = surfaceInfo(kind)?.scale || 2; return surfaceMaterial(kind, { repeat: [Math.max(0.2, w / sc), Math.max(0.2, d / sc)] }); });
def('onsen-terrace', {
  label: 'Terraço de pedra (onsen)', category: 'Japão', icon: '🪨', collider: 'none', surface: 'stone', defaults: { w: 12, d: 6, h: 0.5, deck: 'stone', seed: 1, stairW: 2.2, stairs: 1 },
  build: p => {
    const g = grp(); const w = clampN(+p.w || 12, 2, 40), d = clampN(+p.d || 6, 2, 30), h = clampN(+p.h || 0.5, 0.2, 1.2), seed = (p.seed | 0) || 1;
    const wood = p.deck === 'wood', sw = clampN(+p.stairW || 2.2, 1, 5), hasStairs = p.stairs !== 0 && p.stairs !== false;
    // núcleo escuro + muro de rochas facetadas (fileiras) + coroamento + escada
    CM(g, `jb-terrwall|${w}|${d}|${h}|${seed}|${hasStairs ? sw : 0}`, (add) => {
      const r = rng(seed * 71 + Math.round(w * 3 + d));
      add(new THREE.BoxGeometry(w - 0.1, h - 0.12, d - 0.1), '#26272b', 0, (h - 0.12) / 2, 0);
      const rows = Math.max(1, Math.ceil(h / 0.42));
      const face = (len, x0, z0, dx, dz, ry, skip) => {
        const n = Math.max(2, Math.round(len / 0.62));
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n - 0.5, lx = x0 + dx * t * len, lz = z0 + dz * t * len;
          if (skip && Math.abs(t * len) < skip) continue;
          for (let rr = 0; rr < rows; rr++) {
            const s = 0.3 + r() * 0.12, y = (rr + 0.5) * (h / rows) + (r() - 0.5) * 0.05;
            addRock(add, (i + rr * 3) % 6, 0, pick(r, ROCK_COLS), lx + (r() - 0.5) * 0.1 - dz * 0.02, y, lz + (r() - 0.5) * 0.1 + dx * 0.02, s * (1.2 + r() * 0.3) * (len / n) / 0.55 * 0.62, Math.max(0.16, (h / rows) * 0.62 + r() * 0.06), s * 0.9, ry + (r() - 0.5) * 0.4);
          }
        }
      };
      face(w, 0, d / 2 - 0.1, 1, 0, 0, hasStairs ? sw / 2 : 0); face(w, 0, -d / 2 + 0.1, 1, 0, 0, 0); face(d, -w / 2 + 0.1, 0, 0, 1, PI / 2, 0); face(d, w / 2 - 0.1, 0, 0, 1, PI / 2, 0);
      // coroamento: pedras chatas na borda do piso
      const nb = Math.round((w + d) * 2 / 0.7);
      for (let i = 0; i < nb; i++) {
        let u = (i / nb) * (2 * (w + d)), x, z;
        if (u < w) { x = -w / 2 + u; z = d / 2 - 0.08; } else if (u < w + d) { x = w / 2 - 0.08; z = d / 2 - (u - w); } else if (u < 2 * w + d) { x = w / 2 - (u - w - d); z = -d / 2 + 0.08; } else { x = -w / 2 + 0.08; z = -d / 2 + (u - 2 * w - d); }
        if (hasStairs && z > d / 2 - 0.2 && Math.abs(x) < sw / 2) continue;
        addRock(add, i % 6, 0, pick(r, ROCK_COLS), x, h - 0.03, z, 0.3 + r() * 0.1, 0.09 + r() * 0.04, 0.25 + r() * 0.08, r() * 6.28);
      }
      if (hasStairs) {
        const n = Math.max(2, Math.ceil(h / 0.18)), rise = (h - 0.02) / n, run = 0.42;
        for (let i = 0; i < n; i++) {
          const top = (i + 1) * rise, z = d / 2 + (n - 1 - i) * run + run / 2 - 0.02;
          add(new THREE.BoxGeometry(sw, top, run), i % 2 ? '#4a4b50' : '#55565b', 0, top / 2, z);
        }
        for (const sx of [-1, 1]) addRock(add, 3 + (sx > 0 ? 1 : 0), 1, '#303136', sx * (sw / 2 + 0.2), 0.2, d / 2 + 0.5, 0.3, 0.26, 0.4, sx);
      }
    }, 0.15, 0);
    // piso: lajes de pedra molhada ou deque de madeira (UV em metros)
    const top = M(g, geo(`jb-terrtop|${w}|${d}`, () => new THREE.PlaneGeometry(w - 0.1, d - 0.1).rotateX(-PI / 2)), slabMat(wood ? 'planks' : 'cobblestone', w - 0.1, d - 0.1), 0, h, 0);
    top.castShadow = false;
    return g;
  },
});

// ------------------------------------------------------------------ pavilhão aberto de hinoki (postes, vigas, mísulas e telhado curvo de kawara)
const HINOKI = ['#c9a56a', '#bf9a5e', '#d2b07a'], HDARK = '#8a6338', HBEAM = '#a67c46';
/** Telhado de quatro águas côncavo (beiral levantado), com espessura: topo (UV em m), fundo e fachada. Origem: plano das vigas em y=0. */
const roofFn = (L, H, rise, kick) => (x, z) => { const u = clampN(Math.min(L - Math.abs(x), H - Math.abs(z)) / H, 0, 1); return rise * Math.pow(u, 1.55) + kick * Math.pow(1 - u, 5); };
const roofCache = new Map();
function roofSet(key, L, H, rise, kick, thick) {
  let s = roofCache.get(key);
  if (!s) { s = roofGeometry(L, H, rise, kick, thick); for (const k of ['top', 'under', 'edge']) s[k].userData.shared = true; roofCache.set(key, s); }
  return s;
}
function roofGeometry(L, H, rise, kick, thick) {
  const nx = 28, nz = 18;
  const hf = roofFn(L, H, rise, kick);
  const sc = surfaceInfo('roof-kawara')?.scale || 1.5;
  const P = [], B = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = -L + (2 * L * i) / nx, z = -H + (2 * H * j) / nz, y = hf(x, z); P.push([x, y, z]); B.push([x, y - thick, z]); }
  const id = (i, j) => j * (nx + 1) + i;
  const pos = [], uv = [], idx = [];
  const push = (v, u0, u1) => { pos.push(v[0], v[1], v[2]); uv.push(u0, u1); return pos.length / 3 - 1; };
  // topo
  const topI = P.map(v => push(v, v[0] / sc, v[2] / sc));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) idx.push(topI[id(i, j)], topI[id(i, j + 1)], topI[id(i + 1, j)], topI[id(i + 1, j)], topI[id(i, j + 1)], topI[id(i + 1, j + 1)]);
  // fundo (madeira) e fachada nas 4 bordas
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const gb = new THREE.BufferGeometry(), bp = [], bi = [];
  B.forEach(v => bp.push(v[0], v[1], v[2]));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) bi.push(id(i, j), id(i + 1, j), id(i, j + 1), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
  const edge = [];
  for (let i = 0; i < nx; i++) edge.push([id(i, 0), id(i + 1, 0), 0], [id(i + 1, nz), id(i, nz), 1]);
  for (let j = 0; j < nz; j++) edge.push([id(0, j + 1), id(0, j), 2], [id(nx, j), id(nx, j + 1), 3]);
  const fp = [], fi = [];
  for (const [a, b] of edge) { const o = fp.length / 3; for (const q of [P[a], P[b], B[b], B[a]]) fp.push(q[0], q[1], q[2]); fi.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  gb.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); gb.setIndex(bi); gb.computeVertexNormals();
  const gf = new THREE.BufferGeometry(); gf.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); gf.setIndex(fi); gf.computeVertexNormals();
  return { top: g, under: gb, edge: gf, hf };
}
const colInv = () => mat('jb-colinv', () => new THREE.MeshBasicMaterial({ visible: false }));
def('onsen-pavilion', {
  label: 'Pavilhão aberto de cipreste (onsen)', category: 'Japão', icon: '🏯', collider: 'markers', surface: 'wood', defaults: { w: 11, d: 7.6, h: 3.3, seed: 1 },
  build: p => {
    const g = grp(); const w = clampN(+p.w || 11, 5, 24), d = clampN(+p.d || 7.6, 4, 16), h = clampN(+p.h || 3.3, 2.6, 5), seed = (p.seed | 0) || 1;
    const DECK = 0.3, ov = 1.15, L = w / 2 + ov, H = d / 2 + ov, rise = Math.min(L, H) * 0.5, kick = 0.2;
    const nxp = Math.max(4, 2 * Math.round(w / 6.2)), px = i => -w / 2 + 0.45 + (i * (w - 0.9)) / (nxp - 1), pz = d / 2 - 0.45;
    CM(g, `jb-pav|${w}|${d}|${h}|${seed}`, (add, k) => {
      const r = rng(seed * 17 + 3);
      // plataforma de deque sobre pedras de apoio (tsubo-ishi) e degraus na frente
      for (let i = 0; i < nxp; i++) for (const sz of [-1, 1]) addRock(add, i % 6, 0, pick(r, ROCK_COLS), px(i), 0.1, sz * pz, 0.3, 0.2, 0.3, r() * 6);
      k.box(w + 0.7, 0.14, d + 0.7, HDARK, 0, DECK - 0.18, 0);
      for (let i = 0; i < Math.round((d + 0.7) / 0.16); i++) k.box(w + 0.68, 0.04, 0.14, pick(r, HINOKI), 0, DECK - 0.06, -(d + 0.7) / 2 + 0.08 + i * 0.16);
      for (let s = 0; s < 2; s++) k.box(2.4, 0.14 + s * 0.13, 0.34, HBEAM, 0, 0.0, (d + 0.7) / 2 + 0.17 + (1 - s) * 0.34, 0, 0, 0); // degraus (2)
      // postes (hinoki) com base de pedra, vigas (hari) e mísulas em camadas (tokyo)
      for (let i = 0; i < nxp; i++) for (const sz of [-1, 1]) {
        const x = px(i), z = sz * pz;
        k.box(0.22, h - DECK, 0.22, pick(r, HINOKI), x, DECK, z);
        k.box(0.3, 0.1, 0.3, HDARK, x, DECK, z);
        for (let s = 0; s < 3; s++) k.box(0.3 + s * 0.2, 0.08, 0.3 + s * 0.2, HBEAM, x, h - 0.2 + s * 0.09, z); // mísula em 3 camadas
      }
      for (const sz of [-1, 1]) { k.box(w + 0.5, 0.22, 0.24, HBEAM, 0, h + 0.06, sz * pz); k.box(w + 0.2, 0.12, 0.14, HDARK, 0, h - 0.6, sz * pz); } // viga-mestra e travessa (nuki)
      for (const sx of [-1, 1]) { k.box(0.24, 0.22, d + 0.2, HBEAM, sx * (w / 2 - 0.45), h + 0.06, 0); }
      for (let i = 0; i < nxp; i++) k.box(0.16, 0.18, d - 0.3, HBEAM, px(i), h + 0.28, 0); // caibros (aparecem sob o telhado)
      // pendurais (tsuka) do caibro central até a cumeeira/água do telhado: o telhado não flutua
      const rf = roofFn(L, H, rise, kick);
      for (let i = 0; i < nxp; i++) for (const zz of [-H * 0.28, 0, H * 0.28]) { const top = h + 0.14 + rf(px(i), zz) - 0.2, y0 = h + 0.37; if (top > y0 + 0.05) k.box(0.13, top - y0, 0.13, HBEAM, px(i), y0, zz); }
      k.box(Math.max(0.4, 2 * (L - H)) + 0.2, 0.16, 0.2, HDARK, 0, h + 0.14 + rise - 0.34, 0); // terça da cumeeira
      // travessas laterais de segurança (altura 0,9) nos lados, com abertura na frente: dá cara de casa de banho
      for (const sx of [-1, 1]) k.box(0.1, 0.1, d - 0.7, HDARK, sx * (w / 2 - 0.45), DECK + 0.95, 0);
      // cumeeira: telha de topo e onigawara nas pontas
      const rl = Math.max(0, L - H);
      k.box(2 * rl + 1.0, 0.2, 0.34, '#2a2b30', 0, h + 0.14 + rise + 0.02, 0);
      for (const sx of [-1, 1]) { k.box(0.34, 0.36, 0.4, '#2a2b30', sx * (rl + 0.5), h + 0.14 + rise + 0.14, 0); k.cone(0.12, 0.2, '#3a3b40', sx * (rl + 0.56), h + 0.14 + rise + 0.45, 0, 6); }
    }, 0.7, 0);
    // telhado: topo de kawara (PBR), fundo de madeira e fachada escura
    const RG = roofSet(`${w}|${d}|${h}`, L, H, rise, kick, 0.2);
    const kaw = mat('jb-kawara', () => surfaceMaterial('roof-kawara', { repeat: [1, 1] }));
    M(g, RG.top, kaw, 0, h + 0.14, 0); M(g, RG.under, std('#6b4d2e', 0.8), 0, h + 0.14, 0).receiveShadow = false; M(g, RG.edge, std('#2a2b30', 0.6), 0, h + 0.14, 0);
    // colisores dos postes (marcadores invisíveis)
    for (let i = 0; i < nxp; i++) for (const sz of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.34, h, 0.34), colInv()); c.name = 'COL_poste'; c.visible = false; c.position.set(px(i), h / 2, sz * pz); g.add(c); }
    return g;
  },
});

// ------------------------------------------------------------------ biombo de bambu trançado
def('bamboo-screen', {
  label: 'Biombo de bambu trançado', category: 'Japão', icon: '🎋', collider: 'box', defaults: { l: 3, h: 1.8 },
  build: p => {
    const g = grp(); const l = clampN(+p.l || 3, 0.8, 12), h = clampN(+p.h || 1.8, 0.8, 3);
    CM(g, `jb-bscreen|${l}|${h}`, (add, k) => {
      const r = rng(Math.round(l * 7 + h * 3));
      const nv = Math.round(l / 0.085);
      for (let i = 0; i < nv; i++) k.cyl(0.015, 0.016, h - 0.2, pick(r, ['#c9c27a', '#bfb86c', '#d4cc86', '#b4ad62']), -l / 2 + (i + 0.5) * l / nv, 0.1, -0.012, 5);
      const nh = Math.round((h - 0.2) / 0.085);
      for (let j = 0; j < nh; j++) k.box(l - 0.1, 0.034, 0.016, pick(r, ['#a9a35a', '#b8b266', '#9d9852']), 0, 0.1 + j * (h - 0.2) / nh + 0.01, 0.016);
      for (let i = 0; i <= Math.ceil(l / 1.5); i++) k.cyl(0.05, 0.055, h + 0.1, '#7a8a3a', -l / 2 + (i * l) / Math.ceil(l / 1.5), 0, 0, 7);
      for (const y of [0.05, h - 0.06]) k.box(l, 0.07, 0.1, '#6b5a2e', 0, y, 0);
      for (let i = 0; i <= Math.ceil(l / 1.5); i++) k.cyl(0.058, 0.058, 0.03, '#4e6a26', -l / 2 + (i * l) / Math.ceil(l / 1.5), h - 0.03, 0, 7);
    }, 0.7);
    return g;
  },
});

// ------------------------------------------------------------------ balde de madeira com toalha (oke)
def('oke', {
  label: 'Balde de madeira com toalha (oke)', category: 'Japão', icon: '🪣', collider: 'none', defaults: { towel: 1, water: 0 },
  build: p => {
    const g = grp(); const towel = p.towel !== 0 && p.towel !== false, water = !!p.water;
    CM(g, 'jb-oke', (add, k) => {
      k.cyl(0.16, 0.13, 0.2, '#c9a56a', 0, 0, 0, 16);
      for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2; k.box(0.012, 0.19, 0.012, '#a67c46', Math.cos(a) * 0.1475, 0.005, Math.sin(a) * 0.1475, -a); }
      k.torus(0.155, 0.007, '#6b7a38', 0, 0.05, 0); k.torus(0.15, 0.007, '#6b7a38', 0, 0.15, 0);
      k.cyl(0.158, 0.158, 0.012, '#8a6338', 0, 0.2, 0, 16); // aro de cima
    }, 0.7);
    if (towel) CM(g, 'jb-oketowel', (add, k) => { k.box(0.24, 0.05, 0.17, '#f2f0ea', 0, 0.2, 0, 0.3); k.box(0.24, 0.012, 0.17, '#3a5f8a', 0, 0.25, 0, 0.3); k.cyl(0.035, 0.035, 0.2, '#e8e6de', 0, 0.23, 0.02, 10, 0, PI / 2); }, 0.95);
    if (water) M(g, geo('jb-okewater', () => new THREE.CircleGeometry(0.13, 14).rotateX(-PI / 2)), onsenWaterMat('jade'), 0, 0.17, 0).castShadow = false;
    return g;
  },
});

// ------------------------------------------------------------------ bica shishi-odoshi (tubo de bambu que enche, tomba e bate na pedra)
def('shishi-odoshi', {
  label: 'Bica de bambu (shishi-odoshi)', category: 'Japão', icon: '🎋', collider: 'box', surface: 'stone', defaults: { seed: 1 },
  build: p => {
    const g = grp();
    CM(g, 'jb-shishi', (add, k) => {
      // bacia de pedra facetada
      for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2; addRock(add, i % 6, 1, ROCK_COLS[i % ROCK_COLS.length], Math.cos(a) * 0.34, 0.12, Math.sin(a) * 0.34 + 0.15, 0.17, 0.14, 0.17, a); }
      add(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 14), '#2c3a3a', 0, 0.06, 0.15);
      // pedra onde o tubo bate + apoios de bambu
      addRock(add, 3, 1, '#47484d', 0, 0.2, 0.5, 0.14, 0.16, 0.14, 0.5);
      k.cyl(0.03, 0.035, 0.62, '#7a8a3a', -0.2, 0, -0.15, 6); k.cyl(0.03, 0.035, 0.62, '#7a8a3a', 0.2, 0, -0.15, 6);
      k.box(0.46, 0.03, 0.04, '#6b5a2e', 0, 0.6, -0.15);
      // cano de alimentação vindo de trás (inclinado)
      const va = new THREE.Vector3(0, 1.05, -0.62), vb = new THREE.Vector3(0, 0.82, -0.12), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()), e = new THREE.Euler().setFromQuaternion(q);
      add(new THREE.CylinderGeometry(0.035, 0.04, va.distanceTo(vb), 8), '#a9b56a', 0, (va.y + vb.y) / 2, (va.z + vb.z) / 2, e.x, e.y, e.z);
      k.cyl(0.028, 0.03, 0.95, '#7a8a3a', 0, 0, -0.62, 6);
    }, 0.45);
    // tubo basculante (pivô entre os apoios): corpo com nó fechado atrás, boca aberta na frente
    const pivot = part(grp()); pivot.position.set(0, 0.6, -0.15); g.add(pivot);
    CM(pivot, 'jb-shishitube', (add) => {
      const A = [0, 0.04, -0.2], B = [0, -0.02, 0.28], v = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()), e = new THREE.Euler().setFromQuaternion(q);
      add(new THREE.CylinderGeometry(0.05, 0.046, v.length(), 9), '#a9b56a', 0, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2, e.x, e.y, e.z);
      add(new THREE.CylinderGeometry(0.056, 0.056, 0.03, 9), '#6b7a38', 0, 0.01, 0.02, e.x, e.y, e.z); // nó
      add(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 9), '#3a2a18', 0, -0.02, 0.28, e.x, e.y, e.z); // boca
    }, 0.6);
    const jet = addStream(g, 0, -0.12, 0.8, 0.66); // do cano até a boca do tubo (enche)
    jet.stream.position.set(0, 0.8, -0.12);
    const out = noShadow(M(g, streamGeo(), streamMat(), 0, 0.5, 0.1)); out.scale.y = 0.4; out.renderOrder = 4; out.userData.noDepth = true; part(out); out.visible = false; // água que cai quando o tubo tomba
    const splash = noShadow(M(g, ringGeo(), ringMat(0), 0, 0.095 + 0.006, 0.12)); part(splash);
    // jato da bica de baixo: anéis de marola na bacia
    jet.rings[0].position.set(0, 0.095, 0.15); jet.rings[1].position.set(0, 0.095, 0.15);
    g.userData.animated = true;
    const period = 7, ph = ((p.seed | 0) * 1.7) % period;
    return { object: g, tick: (dt, t) => {
      const k = ((t + ph) % period) / period;
      let ang = -0.18 + k * 0.22; // enchendo: levanta a boca devagar... (rotação em x positiva = boca para baixo)
      let fill = 1, pour = 0;
      if (k > 0.78 && k < 0.84) { const u = (k - 0.78) / 0.06; ang = -0.04 + u * 0.62; fill = 0; pour = u; }
      else if (k >= 0.84 && k < 0.9) { ang = 0.58; fill = 0; pour = 1 - (k - 0.84) / 0.06; }
      else if (k >= 0.9) { ang = 0.58 * (1 - (k - 0.9) / 0.1) - 0.18 * ((k - 0.9) / 0.1); fill = k > 0.95 ? 1 : 0; }
      pivot.rotation.x = ang;
      jet.stream.visible = fill > 0; out.visible = pour > 0.05;
      jet.tick(t); onsenRipples(t);
      splash.visible = pour > 0.3; if (splash.visible) { const s = 0.6 + (1 - pour) * 3; splash.scale.set(s, 1, s); }
    } };
  },
});

// ------------------------------------------------------------------ névoa de vapor em área (camada baixa de manchas + nuvens ralas)
def('onsen-mist', {
  label: 'Névoa de vapor (onsen)', category: 'Japão', icon: '♨️', collider: 'none', defaults: { w: 6, d: 4, y: 0 },
  build: p => {
    const g = grp(); const w = clampN(+p.w || 6, 1.5, 30), d = clampN(+p.d || 4, 1.5, 30), a = w * d;
    const st = steamMesh(w / 2, d / 2, Math.round(clampN(a * 0.22, 4, 26)), Math.round(clampN(a * 0.55, 8, 44)), +p.y || 0);
    g.add(st); g.userData.animated = true;
    return { object: g, tick: (dt, t) => { st.material.uniforms.uTime.value = t; } };
  },
});
