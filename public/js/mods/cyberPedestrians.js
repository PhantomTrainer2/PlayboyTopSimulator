// V9 (W3): pedestres visuais nas calçadas do cyberpunk. Só no cliente: nada é salvo, nada vai para a rede, nenhuma
// entidade é criada. Um único InstancedMesh (um draw call) de billboards com um atlas gerado em código.
// W4 (cyber, item 2): atlas 256×1024 = 4 roupas (jaqueta, capuz, sobretudo, macacão) × 4 quadros de passada. Canais:
// R = roupa (sombreada, × cor da roupa × luz), B = pele, G = brilho (LED do implante e frisos, × cor de neon do pedestre,
// sem luz), A = silhueta. A luz vem da cena (hemisfério e luz do dia, 2×/s): à noite viram silhuetas escuras com contorno
// e frisos de neon. Roupa e quadro vão juntos no atributo aFrame (roupa × 4 + quadro).
// Posição = função pura do relógio do cliente: cada pedestre tem um anel (calçada = retângulo das quadras com inset 1,5 m,
// vindo de scene.traffic.walks, gerado por build/cyberGraph.js) e fase, velocidade e cor fixas pelo índice (hash).
// Sem estado de simulação: o que muda a cada quadro é só a conta da posição. Cada pedestre some (escala 0) além de 60 m.
// Lista montada uma vez por cena (ordem fixa: a densidade só aumenta ou diminui o prefixo ativo). Teto 60.
// Ativo só com environment.cyberAtmos, ajuste 'walk' ligado (cfg.walk, padrão CONFORME DEFAULT_ON) e densidade
// (cfg.walk_int 0..1, padrão DEFAULT_DENS). Desligado: o mesh sai da cena (0 instâncias, 0 draw call).
// Não bloqueia carros, não é atropelado, não colide: só aparece. Medição: app.cyberPedestrians.stats.
import * as THREE from 'three';
import { logLimited } from '../core/util.js';
import { freeLen, gridOf } from '../shared/npcRoute.js';

const MAX = 60;                       // teto de pedestres ao mesmo tempo
const CULL = 60;                      // m: além disso o pedestre vira escala 0 (some)
const SPEED = 1.2;                    // m/s (média; cada um varia ±15%)
const PER_M = 0.04;                   // pedestres por metro de calçada na densidade 1 (cortado em MAX)
const DEFAULT_ON = true;              // padrão do ajuste 'walk': ligado (a medição passou o orçamento; tools/qa/v7/w3_pedestres.md)
const DEFAULT_DENS = 0.2;             // padrão da densidade (cfg.walk_int)
const FLOOR_Y = 0.06;                 // altura do piso da calçada (build/city.js)
const QUAD_W = 0.5, QUAD_H = 1.8;     // m: largura e altura do billboard
const STEP_M = 0.3375;                // V9 (3.1): metros por quadro de passada (4 quadros = 1,35 m, como A.walk)
// W4 (cyber, item 2): atlas de 4 roupas × 4 quadros; células de 64×256 px
const FRAMES = 4, OUTFITS = 4, CELL_W = 64, CELL_H = 256;
const ATLAS_W = CELL_W * FRAMES, ATLAS_H = CELL_H * OUTFITS;
const LIGHT_MS = 500;                 // W4 (cyber, item 2): a luz da cena é relida 2×/s (não por quadro)
// W4 (cyber, item 2): cores urbanas escuras (a roupa); o neon fica no friso, no LED e no contorno
const TINTS = ['#1d2230', '#2a1f2d', '#17313a', '#3a3f4a', '#4a1d26', '#22262e', '#3b3226', '#101014', '#2d3b2f', '#4b3a58', '#7d8590', '#8a2b34'].map(c => new THREE.Color(c));
const NEONS = ['#00e5ff', '#ff2fb0', '#b6ff00', '#ffd23f', '#9b5cff', '#ff7a1a'].map(c => new THREE.Color(c));

/** Hash 0..1 de (índice, canal): determinístico, sem gastar nenhum gerador. */
function H(i, k) { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }

/** W4 (cyber, item 2): atlas 256×1024. Linha = roupa, coluna = quadro de passada (contato, passando, contato, passando).
 *  R = roupa (com sombreado pintado), B = pele, G = brilho (LED/friso), alpha = silhueta. Margem de 4 px em cada célula. */
function makeAtlas() {
  const c = document.createElement('canvas'); c.width = ATLAS_W; c.height = ATLAS_H;
  const g = c.getContext('2d');
  const R = v => `rgb(${v},0,0)`, GL = 'rgb(0,255,0)', SK = 'rgb(0,0,255)';
  const poly = (pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  const ell = (x, y, rx, ry, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
  for (let o = 0; o < OUTFITS; o++) for (let f = 0; f < FRAMES; f++) {
    g.save(); g.translate(f * CELL_W, o * CELL_H);
    g.beginPath(); g.rect(0, 0, CELL_W, CELL_H); g.clip();
    const contact = f % 2 === 0, spread = contact ? 7 : 0;
    const aLx = 25 - spread, aRx = 39 + spread, ayL = 242 - (f === 1 ? 6 : 0), ayR = 242 - (f === 3 ? 6 : 0);
    const swing = f === 0 ? 4 : f === 2 ? -4 : 0, bob = contact ? 0 : -2;
    const coat = o === 2, suit = o === 3;
    // pernas (calça) e sapatos
    const pants = suit ? 95 : coat ? 85 : 135, pw = suit ? 5 : 6;
    poly([[suit ? 20 : 18, 124], [31, 124], [aLx + pw, ayL], [aLx - pw, ayL]], R(pants));
    poly([[33, 124], [suit ? 44 : 46, 124], [aRx + pw, ayR], [aRx - pw, ayR]], R(pants));
    poly([[28, 124], [31, 124], [aLx + pw, ayL], [aLx + pw - 3, ayL]], R(pants - 35)); // vinco interno (sombra)
    ell(aLx, ayL + 5, 8, 5, R(suit ? 70 : 45)); ell(aRx, ayR + 5, 8, 5, R(suit ? 70 : 45));
    if (suit) {
      g.fillStyle = GL; g.fillRect(aLx - 8, ayL + 8, 16, 1.6); g.fillRect(aRx - 8, ayR + 8, 16, 1.6);   // sola de neon
      poly([[21, 126], [23, 126], [aLx + 1, ayL], [aLx - 1, ayL]], GL); poly([[41, 126], [43, 126], [aRx + 1, ayR], [aRx - 1, ayR]], GL); // costura nas pernas
    }
    g.save(); g.translate(0, bob);
    // tronco
    if (coat) {
      poly([[13, 48], [51, 48], [53, 62], [57, 198], [7, 198]], R(205));
      poly([[40, 62], [53, 62], [57, 198], [44, 198]], R(150));             // lado em sombra
      g.fillStyle = R(70); g.fillRect(31, 150, 2, 48);                      // abertura do sobretudo
      poly([[22, 48], [32, 74], [42, 48], [42, 44], [22, 44]], R(235));     // gola alta
      g.fillStyle = GL; g.fillRect(8, 192, 48, 2.2);                        // friso na barra
    } else if (suit) {
      poly([[16, 50], [48, 50], [47, 128], [17, 128]], R(120));
      poly([[38, 54], [48, 50], [47, 128], [40, 128]], R(80));
      g.fillStyle = GL; g.fillRect(31, 52, 2, 74);                          // costura de neon no peito
      ell(15, 53, 8, 5, R(200)); ell(49, 53, 8, 5, R(200));                 // ombreiras
    } else {
      poly([[12, 50], [52, 50], [53, 64], [49, 128], [15, 128]], R(o === 1 ? 215 : 230));
      poly([[40, 56], [52, 50], [49, 128], [41, 128]], R(o === 1 ? 150 : 165)); // lado em sombra
      if (o === 1) {                                                        // moletom: bolso canguru e cordões
        g.strokeStyle = GL; g.lineWidth = 1.6; g.strokeRect(21, 96, 22, 16);
        g.fillStyle = GL; g.fillRect(28, 52, 1.6, 14); g.fillRect(34, 52, 1.6, 14);
      } else {                                                              // jaqueta: zíper e friso na barra
        g.fillStyle = R(110); g.fillRect(31, 52, 2, 74);
        g.fillStyle = GL; g.fillRect(16, 123, 32, 2.2);
      }
    }
    // braços (mangas), mãos e frisos
    const cl = suit ? 110 : coat ? 190 : o === 1 ? 190 : 205;
    const armL = suit ? [[8, 52], [15, 49], [15, 124 + swing], [8, 126 + swing]] : [[4, 52], [13, 49], [14, 124 + swing], [5, 126 + swing]];
    const armR = [[CELL_W - armL[0][0], 52], [CELL_W - armL[1][0], 49], [CELL_W - armL[2][0], 124 - swing], [CELL_W - armL[3][0], 126 - swing]];
    poly(armL, R(cl)); poly(armR, R(cl - 40));
    const hx = suit ? 11.5 : 9.5;
    ell(hx, 132 + swing, 4.6, 5.4, SK); ell(CELL_W - hx, 132 - swing, 4.6, 5.4, SK);
    if (!suit && !coat) { poly([[4, 52], [6.4, 50], [7, 124 + swing], [5, 126 + swing]], GL); poly([[60, 52], [57.6, 50], [57, 124 - swing], [59, 126 - swing]], GL); } // friso nas mangas
    if (o === 0) { g.fillStyle = GL; g.fillRect(6, 104 + swing, 4, 12); }   // implante no antebraço
    if (o === 1) { g.strokeStyle = GL; g.lineWidth = 1.4; g.beginPath(); g.arc(CELL_W - hx, 132 - swing, 5.4, 0, Math.PI * 2); g.stroke(); } // aro na mão (mão ciborgue)
    // pescoço, cabeça
    g.fillStyle = SK; g.fillRect(28, 38, 8, 12);
    if (o === 1) { ell(32, 25, 17, 18, R(215)); ell(32, 28, 9, 12, R(40)); ell(32, 29, 8, 11, SK); }       // capuz levantado
    else ell(32, 24, 11, 14, SK);
    if (o === 0) { g.fillStyle = R(35); g.beginPath(); g.ellipse(32, 20, 12.5, 14, 0, Math.PI, Math.PI * 2); g.fill(); g.fillRect(19.5, 18, 3, 9); g.fillRect(41.5, 18, 3, 9); } // cabelo curto
    if (o === 2) { g.fillStyle = R(30); g.beginPath(); g.ellipse(32, 19, 12, 12.5, 0, Math.PI, Math.PI * 2); g.fill(); } // cabelo penteado para trás
    if (o === 3) { g.fillStyle = R(35); g.beginPath(); g.ellipse(32, 18, 11.5, 11, 0, Math.PI, Math.PI * 2); g.fill(); poly([[28, 9], [36, 9], [34, 1], [30, 1]], GL); g.fillStyle = GL; g.fillRect(21, 22, 22, 4.4); } // moicano de neon + viseira
    if (o !== 3) { g.fillStyle = R(0); g.fillRect(27, 25, 2.4, 2.4); g.fillRect(35, 25, 2.4, 2.4); }        // olhos
    g.fillStyle = GL;
    if (o === 0) g.fillRect(41, 22, 3.5, 3.5);        // LED na têmpora
    if (o === 1) g.fillRect(38, 36, 4, 2.6);          // LED no queixo
    if (o === 2) g.fillRect(43, 24, 3, 6);            // implante na orelha
    g.restore();
    g.restore();
  }
  return c;
}

const VERT = `
attribute float aFrame;
attribute vec3 aTint;
attribute vec3 aNeon;
varying vec2 vUv;
varying vec3 vTint;
varying vec3 vNeon;
varying float vH;
void main() {
  vec4 c = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
  float s = length(instanceMatrix[0].xyz);          // escala 0 = longe (cull)
  c.xy += position.xy * s;                          // billboard: quad alinhado à tela, base no ponto
  float row = floor(aFrame / ${FRAMES}.0);             // W4 (cyber, item 2): roupa (linha) e quadro de passada (coluna)
  float col = aFrame - row * ${FRAMES}.0;
  vH = position.y / ${QUAD_H};
  vUv = vec2((col + position.x / ${QUAD_W} + 0.5) / ${FRAMES}.0, (${OUTFITS - 1}.0 - row + vH) / ${OUTFITS}.0);
  vTint = aTint; vNeon = aNeon;
  gl_Position = projectionMatrix * c;
}`;
// W4 (cyber, item 2): R = roupa × cor × luz da cena; B = pele × luz; G = brilho (LED/friso) na cor de neon, sem luz.
// Contorno de neon (2 amostras do alfa dos vizinhos) e reflexo do chão na parte de baixo, mais fortes à noite (uNight).
const FRAG = `
uniform sampler2D uTex;
uniform vec3 uAmb;
uniform float uNight;
varying vec2 vUv;
varying vec3 vTint;
varying vec3 vNeon;
varying float vH;
void main() {
  vec4 t = texture2D(uTex, vUv);
  if (t.a < 0.5) discard;
  vec3 skin = mix(vec3(0.60, 0.40, 0.30), vec3(0.28, 0.17, 0.12), fract(dot(vTint, vec3(137.0, 71.0, 33.0))));
  vec3 col = (t.r * vTint + t.b * skin) * uAmb;
  float dx = 2.0 / ${ATLAS_W}.0;
  float aL = texture2D(uTex, vUv - vec2(dx, 0.0)).a;
  float aR = texture2D(uTex, vUv + vec2(dx, 0.0)).a;
  float k = 0.12 + 0.88 * uNight;
  col += (vNeon * (1.0 - aL) * 0.38 + vNeon.bgr * (1.0 - aR) * 0.28) * k;    // contorno de neon (luz da rua dos dois lados)
  col += vNeon * (1.0 - vH) * (1.0 - vH) * 0.10 * k;                        // reflexo do chão molhado de neon
  col += t.g * vNeon * 1.7;                                                  // LED e frisos (emissivo)
  gl_FragColor = vec4(col, 1.0);
}`;

/** V9 (3.1): anel livre de objetos parados: o da calçada, ou 0,4 / 0,8 m para dentro ou para fora; nenhum → null. Lados em pedaços de até 4 m (a grade consulta quadrados). */
function freeRing(grid, [x0, z0, x1, z1]) {
  for (const d of [0, 0.4, -0.4, 0.8, -0.8]) {
    const a = x0 + d, b = z0 + d, c = x1 - d, e = z1 - d, C = [[a, b], [c, b], [c, e], [a, e], [a, b]], P = [C[0]]; if (c <= a || e <= b) continue;
    for (let i = 1; i < 5; i++) { const p = C[i - 1], q = C[i], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 4)); for (let k = 1; k <= n; k++) P.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); }
    if (freeLen(grid, P, { r: 0.24, y: FLOOR_Y, h: 1.7 }) === Infinity) return [a, b, c, e];
  }
  return null;
}

/** Posição no anel (perímetro do retângulo, sentido horário), para o parâmetro s em [0, per). */
function ringPoint(R, s, out) {
  const W = R.x1 - R.x0, D = R.z1 - R.z0;
  if (s < W) { out[0] = R.x0 + s; out[1] = R.z0; return out; }
  s -= W;
  if (s < D) { out[0] = R.x1; out[1] = R.z0 + s; return out; }
  s -= D;
  if (s < W) { out[0] = R.x1 - s; out[1] = R.z1; return out; }
  s -= W;
  out[0] = R.x0; out[1] = R.z1 - s; return out;
}

const GAP = 0.5; // m: pedaço do anel conferido por vez
/** V9 (3.1): calçada sem desvio possível: marca só os pedaços ocupados (o pedestre dá meia-volta diante deles; antes o quarteirão inteiro esvaziava).
 *  Sobra livre com menos de 3 m conta como ocupada (ninguém fica indo e vindo num canto). */
function gapsOf(grid, R) {
  const n = Math.max(1, Math.ceil(R.per / GAP)), step = R.per / n, B = new Uint8Array(n), a = [0, 0], b = [0, 0];
  for (let i = 0; i < n; i++) {
    ringPoint(R, i * step, a); ringPoint(R, Math.min(R.per - 1e-6, (i + 1) * step), b);
    if (freeLen(grid, [[a[0], a[1]], [b[0], b[1]]], { r: 0.24, y: FLOOR_Y, h: 1.7 }) !== Infinity) B[i] = 1;
  }
  const first = B.indexOf(1); if (first < 0) return null;
  for (let k = 1, run = 0; k <= n; k++) { const i = (first + k) % n; if (!B[i]) { run++; continue; } if (run && run * step < 3) for (let q = 1; q <= run; q++) B[(i - q + n) % n] = 1; run = 0; }
  return B;
}

/** Lista de pedestres da cena: anel, posição inicial no anel, velocidade, quadro, cor (fixos por índice).
 *  prev = lista anterior da MESMA cena: cada um segue de onde estava (objeto movido não faz ninguém saltar). */
function buildList(walks, physics, prev = null) {
  const g = gridOf(physics), still = { near: (x0, z0, x1, z1, pad) => g.near(x0, z0, x1, z1, pad, []).filter(s => !s.vehicle && !s.dyn) }; // carro em movimento não fecha a calçada
  const rings = walks.map(w => { const f = freeRing(still, w), [x0, z0, x1, z1] = f || w; const R = { x0, z0, x1, z1, per: 2 * ((x1 - x0) + (z1 - z0)), B: null }; if (!f) R.B = gapsOf(still, R); return R; });
  const per0 = walks.map(([x0, z0, x1, z1]) => 2 * ((x1 - x0) + (z1 - z0))), total = per0.reduce((s, p) => s + p, 0); // sorteio pela calçada original: desvio não troca ninguém de quarteirão
  const peds = [];
  for (let i = 0; i < MAX; i++) {
    const target = H(i, 1) * total;
    let k = 0, acc = 0;
    while (k < rings.length - 1 && acc + per0[k] <= target) { acc += per0[k]; k++; }
    const col = TINTS[Math.floor(H(i, 4) * TINTS.length)];
    // W4 (cyber, item 2): roupa e cor de neon fixas por índice
    const old = prev?.peds[i], u = old ? old.s / prev.rings[old.k].per : H(i, 2);
    peds.push({ k, s: Math.min(u, 0.999999) * rings[k].per, dir: old?.dir ?? 1, m: old?.m ?? 0, v: SPEED * (0.85 + 0.3 * H(i, 3)), ph: H(i, 5) * 10, col, outfit: Math.floor(H(i, 6) * OUTFITS), neon: NEONS[Math.floor(H(i, 7) * NEONS.length)] });
  }
  return { rings, total, peds };
}

export function install(app) {
  app.scenes.on('segments', () => { S.dirty = true; }); // V9 (3.1): objeto movido: confere as calçadas de novo (no máx. a cada 5 s)
  const S = {
    sid: null, key: '', list: null, dirty: false, builtAt: -1e9, N: 0, mesh: null, geo: null, mat: null, aFrame: null, aTint: null, aNeon: null,
    msSum: 0, msN: 0, ms: 0, on: false, uAmb: new THREE.Color(0.2, 0.2, 0.3), uNight: { value: 1 }, lightT: -1e9,
  };

  /** Cria o mesh uma vez (geometria, atlas, material). Nunca descartado (como os moradores). */
  function shared() {
    if (S.mesh) return S;
    const geo = new THREE.PlaneGeometry(QUAD_W, QUAD_H).translate(0, QUAD_H / 2, 0);
    S.aFrame = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    S.aTint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    S.aNeon = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);   // W4 (cyber, item 2)
    geo.setAttribute('aFrame', S.aFrame);
    geo.setAttribute('aTint', S.aTint);
    geo.setAttribute('aNeon', S.aNeon);
    const tex = new THREE.CanvasTexture(makeAtlas());
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    S.mat = new THREE.ShaderMaterial({ uniforms: { uTex: { value: tex }, uAmb: { value: S.uAmb }, uNight: S.uNight }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, toneMapped: false });
    S.geo = geo;
    S.mesh = new THREE.InstancedMesh(geo, S.mat, MAX);
    S.mesh.name = 'pedestres-cyber';
    S.mesh.frustumCulled = false;   // a esfera do mesh não acompanha os pedestres: nunca cortar
    S.mesh.count = 0;
    return S;
  }

  /** Ajustes da sala (mestre): ligado/desligado e densidade. Default conforme DEFAULT_ON / DEFAULT_DENS. */
  function settings(st) {
    const cfg = st?.state?.settings?.cyberAtmos || {};
    const on = DEFAULT_ON ? cfg.walk !== false : cfg.walk === true;
    const dens = typeof cfg.walk_int === 'number' && isFinite(cfg.walk_int) ? Math.min(1, Math.max(0, cfg.walk_int)) : DEFAULT_DENS;
    return { on, dens };
  }

  /** Pré-compila o programa do pedestre (1 ShaderMaterial) ao montar a lista da cena, antes do 1º pedestre aparecer.
   *  Um InstancedMesh fantasma com a MESMA geometria e o MESMO material, fora da cena (sem draw call); warmObject
   *  gera o mesmo programa (instanciado, sem sombra, mesmo lado). Uma vez por cena (chave da lista). */
  // S.ready: o programa já está compilado; o mesh só entra na cena depois disso (o 1º pedestre não compila nada).
  let warmKey = null;
  function preWarm(key) {
    if (warmKey === key) return;
    warmKey = key;
    shared();
    const dummy = new THREE.InstancedMesh(S.geo, S.mat, 1);
    dummy.name = 'pedestres-cyber-warm';
    dummy.frustumCulled = false;
    dummy.castShadow = false; dummy.receiveShadow = false;
    S.warmDummy = dummy;
    let p;
    try { p = Promise.resolve(app.scenes?.warmObject?.(dummy)); } catch { p = null; }
    // teto de espera: se a compilação demorar, o pedestre aparece mesmo assim (não trava a mesa)
    const cap = new Promise(r => setTimeout(r, 4000));
    Promise.race([p ? p.catch(() => { }) : Promise.resolve(), cap]).then(() => { S.ready = true; });
  }

  /** W4 (cyber, item 2): luz da cena para os pedestres (2×/s): cor e nível do hemisfério e quanto é noite. Só valores de
   *  uniform: não muda o programa. Sem ambiente (testes), fica o último valor. */
  function updateLight() {
    const env = app.environment || app.engine?.environment;
    const hemi = env?.hemi;
    if (!hemi) return;
    const k = Math.min(1.5, Math.max(0.25, hemi.intensity / 0.45)) * 0.95;
    S.uAmb.copy(hemi.color).multiplyScalar(k).addScalar(0.03);
    S.uNight.value = 1 - Math.min(1, Math.max(0, env.daylight ?? 1));
  }

  function hide() {
    if (S.mesh?.parent) S.mesh.parent.remove(S.mesh);
    S.N = 0; if (S.mesh) S.mesh.count = 0; S.on = false;
  }

  /** Um quadro de caminhada: avança pelo anel e dá meia-volta diante de pedaço ocupado. Devolve false se está em cima de um (o objeto caiu ali): some até sair. */
  function walkOn(p, R, dt) {
    const B = R.B, cell = s => Math.min(B.length - 1, Math.floor(s / R.per * B.length)), d = p.v * dt, s = ((p.s + p.dir * d) % R.per + R.per) % R.per;
    p.m += d;
    if (B && B[cell(s)] && !B[cell(p.s)]) { p.dir = -p.dir; return true; }
    p.s = s;
    return !B || !B[cell(s)];
  }

  const _p = [0, 0];
  app.frameHooks.push(dt => {
    const t0 = performance.now();
    try { tick(dt); } catch (err) { logLimited('error', '[cyberPedestrians]', err); }
    S.msSum += performance.now() - t0; S.msN++;
    if (S.msN >= 120) { S.ms = S.msSum / S.msN; S.msSum = 0; S.msN = 0; }
  });

  function tick(dt) {
    const st = app.store;
    const sc = st?.scene;
    const walks = sc?.traffic?.walks;
    const cyber = !!(sc && sc.environment?.cyberAtmos) && !globalThis.__cyNoPed; // __cyNoPed: só para o A/B de orçamento
    const { on, dens } = settings(st);
    if (!cyber || !on || !Array.isArray(walks) || !walks.length || dens <= 0 || !app.engine?.scene) { hide(); return; }
    // cena nova (ou anéis mudaram): monta a lista uma vez
    const key = (st.viewSceneId || '') + ':' + walks.length;
    if (key !== S.key || (S.dirty && performance.now() - S.builtAt > 5000)) { S.list = buildList(walks, app.physics, key === S.key ? S.list : null); S.key = key; S.dirty = false; S.builtAt = performance.now(); }
    preWarm(key);   // pré-compila o programa antes do 1º pedestre aparecer (não na 1ª vez que aparece)
    if (!S.ready) { hide(); return; }
    const { rings, total, peds } = S.list;
    const N = Math.min(MAX, Math.round(total * PER_M * dens));
    if (N <= 0) { hide(); return; }
    shared();
    if (!S.mesh.parent) app.engine.scene.add(S.mesh);
    S.mesh.visible = true; S.mesh.count = N; S.N = N; S.on = true;
    const cam = app.engine.camera?.position;
    const now = performance.now();
    if (now - S.lightT >= LIGHT_MS) { S.lightT = now; updateLight(); }
    const step = Math.min(0.1, dt || 0); // V9 (3.1): cada um guarda onde está (só neste cliente, como antes)
    const M = S.mesh.instanceMatrix.array;
    for (let i = 0; i < N; i++) {
      const p = peds[i], R = rings[p.k], clear = walkOn(p, R, step);
      ringPoint(R, p.s, _p);
      const x = _p[0], z = _p[1];
      const d = cam ? Math.hypot(x - cam.x, z - cam.z) : 0;
      const s = d > CULL || !clear ? 0 : 1;
      const o = i * 16;
      M[o] = s; M[o + 1] = 0; M[o + 2] = 0; M[o + 3] = 0;
      M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0;
      M[o + 8] = 0; M[o + 9] = 0; M[o + 10] = s; M[o + 11] = 0;
      M[o + 12] = x; M[o + 13] = FLOOR_Y; M[o + 14] = z; M[o + 15] = 1;
      S.aFrame.array[i] = p.outfit * FRAMES + (Math.floor(p.m / STEP_M + p.ph) % FRAMES); // V9 (3.1): a passada segue os metros andados
      S.aTint.array[i * 3] = p.col.r; S.aTint.array[i * 3 + 1] = p.col.g; S.aTint.array[i * 3 + 2] = p.col.b;
      S.aNeon.array[i * 3] = p.neon.r; S.aNeon.array[i * 3 + 1] = p.neon.g; S.aNeon.array[i * 3 + 2] = p.neon.b;
    }
    S.mesh.instanceMatrix.needsUpdate = true;
    S.aFrame.needsUpdate = true; S.aTint.needsUpdate = true; S.aNeon.needsUpdate = true;
  }

  app.cyberPedestrians = {
    get stats() {
      return { on: S.on, count: S.N, max: MAX, rings: S.list?.rings.length || 0, perimeterM: Math.round(S.list?.total || 0), msPerFrame: +S.ms.toFixed(3), programs: S.mat ? 1 : 0, sceneKey: S.key };
    },
  };
}
