// V9 (W3): pedestres visuais nas calçadas do cyberpunk. Só no cliente: nada é salvo, nada vai para a rede, nenhuma
// entidade é criada. Um único InstancedMesh (um draw call) de billboards com um atlas 128×256 gerado em código (2 quadros
// de passada: corpo em vermelho no canal R, LED do implante em verde no canal G, lido como ciano).
// Posição = função pura do relógio do cliente: cada pedestre tem um anel (calçada = retângulo das quadras com inset 1,5 m,
// vindo de scene.traffic.walks, gerado por build/cyberGraph.js) e fase, velocidade e cor fixas pelo índice (hash).
// Sem estado de simulação: o que muda a cada quadro é só a conta da posição. Cada pedestre some (escala 0) além de 60 m.
// Lista montada uma vez por cena (ordem fixa: a densidade só aumenta ou diminui o prefixo ativo). Teto 60.
// Ativo só com environment.cyberAtmos, ajuste 'walk' ligado (cfg.walk, padrão CONFORME DEFAULT_ON) e densidade
// (cfg.walk_int 0..1, padrão DEFAULT_DENS). Desligado: o mesh sai da cena (0 instâncias, 0 draw call).
// Não bloqueia carros, não é atropelado, não colide: só aparece. Medição: app.cyberPedestrians.stats.
import * as THREE from 'three';
import { logLimited } from '../core/util.js';

const MAX = 60;                       // teto de pedestres ao mesmo tempo
const CULL = 60;                      // m: além disso o pedestre vira escala 0 (some)
const SPEED = 1.2;                    // m/s (média; cada um varia ±15%)
const PER_M = 0.04;                   // pedestres por metro de calçada na densidade 1 (cortado em MAX)
const DEFAULT_ON = true;              // padrão do ajuste 'walk': ligado (a medição passou o orçamento; tools/qa/v7/w3_pedestres.md)
const DEFAULT_DENS = 0.2;             // padrão da densidade (cfg.walk_int)
const FLOOR_Y = 0.06;                 // altura do piso da calçada (build/city.js)
const QUAD_W = 0.5, QUAD_H = 1.8;     // m: largura e altura do billboard
const FRAME_HZ = 2;                   // troca de quadro de passada (vezes por segundo)
const TINTS = ['#2b2f3a', '#7a1c22', '#1f5c6b', '#c9ccd1', '#5a2a7a', '#d8a51c', '#3a2a22', '#0d0d10'].map(c => new THREE.Color(c));

/** Hash 0..1 de (índice, canal): determinístico, sem gastar nenhum gerador. */
function H(i, k) { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }

/** Atlas 128×256: dois quadros de passada (64 px cada). R = corpo, G = LED do implante; alpha = silhueta. */
function makeAtlas() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  for (let f = 0; f < 2; f++) {
    const ox = f * 64, dl = f === 0 ? 0 : -4, dr = f === 0 ? 0 : 4; // quadro 1: pernas abertas
    g.fillStyle = 'rgb(255,0,0)';
    g.beginPath(); g.arc(ox + 32, 26, 12, 0, Math.PI * 2); g.fill();      // cabeça
    g.fillRect(ox + 19, 42, 26, 86);                                       // torso
    g.fillRect(ox + 12, 48, 7, 74); g.fillRect(ox + 45, 48, 7, 74);        // braços
    g.fillRect(ox + 20 + dl, 126, 10, 114); g.fillRect(ox + 34 + dr, 126, 10, 114); // pernas
    g.fillStyle = 'rgb(0,255,0)';
    g.fillRect(ox + 39, 22, 4, 3);                                         // LED na têmpora
  }
  return c;
}

const VERT = `
attribute float aFrame;
attribute vec3 aTint;
varying vec2 vUv;
varying vec3 vTint;
void main() {
  vec4 c = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
  float s = length(instanceMatrix[0].xyz);          // escala 0 = longe (cull)
  c.xy += position.xy * s;                          // billboard: quad alinhado à tela, base no ponto
  vUv = vec2((aFrame + position.x / ${QUAD_W} + 0.5) / 2.0, position.y / ${QUAD_H});
  vTint = aTint;
  gl_Position = projectionMatrix * c;
}`;
const FRAG = `
uniform sampler2D uTex;
varying vec2 vUv;
varying vec3 vTint;
void main() {
  vec4 t = texture2D(uTex, vUv);
  if (t.a < 0.5) discard;
  gl_FragColor = vec4(t.r * vTint * 0.9 + t.g * vec3(0.0, 0.9, 1.0) * 1.6, 1.0);
}`;

/** Lista de pedestres da cena: anel, posição inicial no anel, velocidade, quadro, cor (fixos por índice). */
function buildList(walks) {
  const rings = walks.map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1, per: 2 * ((x1 - x0) + (z1 - z0)) }));
  const total = rings.reduce((s, r) => s + r.per, 0);
  const peds = [];
  for (let i = 0; i < MAX; i++) {
    const target = H(i, 1) * total;
    let k = 0, acc = 0;
    while (k < rings.length - 1 && acc + rings[k].per <= target) { acc += rings[k].per; k++; }
    const col = TINTS[Math.floor(H(i, 4) * TINTS.length)];
    peds.push({ k, s0: H(i, 2) * rings[k].per, v: SPEED * (0.85 + 0.3 * H(i, 3)), ph: H(i, 5) * 10, col });
  }
  return { rings, total, peds };
}

export function install(app) {
  const S = {
    sid: null, key: '', list: null, N: 0, mesh: null, geo: null, mat: null, aFrame: null, aTint: null,
    msSum: 0, msN: 0, ms: 0, on: false,
  };

  /** Cria o mesh uma vez (geometria, atlas, material). Nunca descartado (como os moradores). */
  function shared() {
    if (S.mesh) return S;
    const geo = new THREE.PlaneGeometry(QUAD_W, QUAD_H).translate(0, QUAD_H / 2, 0);
    S.aFrame = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    S.aTint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    geo.setAttribute('aFrame', S.aFrame);
    geo.setAttribute('aTint', S.aTint);
    const tex = new THREE.CanvasTexture(makeAtlas());
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    S.mat = new THREE.ShaderMaterial({ uniforms: { uTex: { value: tex } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, toneMapped: false });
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

  function hide() {
    if (S.mesh?.parent) S.mesh.parent.remove(S.mesh);
    S.N = 0; if (S.mesh) S.mesh.count = 0; S.on = false;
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

  const _p = [0, 0];
  app.frameHooks.push(dt => {
    const t0 = performance.now();
    try { tick(dt); } catch (err) { logLimited('error', '[cyberPedestrians]', err); }
    S.msSum += performance.now() - t0; S.msN++;
    if (S.msN >= 120) { S.ms = S.msSum / S.msN; S.msSum = 0; S.msN = 0; }
  });

  function tick() {
    const st = app.store;
    const sc = st?.scene;
    const walks = sc?.traffic?.walks;
    const cyber = !!(sc && sc.environment?.cyberAtmos) && !globalThis.__cyNoPed; // __cyNoPed: só para o A/B de orçamento
    const { on, dens } = settings(st);
    if (!cyber || !on || !Array.isArray(walks) || !walks.length || dens <= 0 || !app.engine?.scene) { hide(); return; }
    // cena nova (ou anéis mudaram): monta a lista uma vez
    const key = (st.viewSceneId || '') + ':' + walks.length;
    if (key !== S.key) { S.key = key; S.list = buildList(walks); }
    preWarm(key);   // pré-compila o programa antes do 1º pedestre aparecer (não na 1ª vez que aparece)
    if (!S.ready) { hide(); return; }
    const { rings, total, peds } = S.list;
    const N = Math.min(MAX, Math.round(total * PER_M * dens));
    if (N <= 0) { hide(); return; }
    shared();
    if (!S.mesh.parent) app.engine.scene.add(S.mesh);
    S.mesh.visible = true; S.mesh.count = N; S.N = N; S.on = true;
    const cam = app.engine.camera?.position;
    const t = performance.now() / 1000;   // relógio do cliente: a posição é função pura de t
    const M = S.mesh.instanceMatrix.array;
    for (let i = 0; i < N; i++) {
      const p = peds[i], R = rings[p.k];
      ringPoint(R, (p.s0 + p.v * t) % R.per, _p);
      const x = _p[0], z = _p[1];
      const d = cam ? Math.hypot(x - cam.x, z - cam.z) : 0;
      const s = d > CULL ? 0 : 1;
      const o = i * 16;
      M[o] = s; M[o + 1] = 0; M[o + 2] = 0; M[o + 3] = 0;
      M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0;
      M[o + 8] = 0; M[o + 9] = 0; M[o + 10] = s; M[o + 11] = 0;
      M[o + 12] = x; M[o + 13] = FLOOR_Y; M[o + 14] = z; M[o + 15] = 1;
      S.aFrame.array[i] = Math.floor(t * FRAME_HZ + p.ph) & 1;
      S.aTint.array[i * 3] = p.col.r; S.aTint.array[i * 3 + 1] = p.col.g; S.aTint.array[i * 3 + 2] = p.col.b;
    }
    S.mesh.instanceMatrix.needsUpdate = true;
    S.aFrame.needsUpdate = true; S.aTint.needsUpdate = true;
  }

  app.cyberPedestrians = {
    get stats() {
      return { on: S.on, count: S.N, max: MAX, rings: S.list?.rings.length || 0, perimeterM: Math.round(S.list?.total || 0), msPerFrame: +S.ms.toFixed(3), programs: S.mat ? 1 : 0, sceneKey: S.key };
    },
  };
}
