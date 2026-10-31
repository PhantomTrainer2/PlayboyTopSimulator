// Poças reais (pedido 32):
//  - Poças de CHUVA: aparecem nos pontos mais fundos do mesmo ruído do chão molhado (engine/groundCover.js),
//    só ao ar livre, no chão/piso plano (ruas, terreno, quintais), crescem com a chuva e secam depois.
//  - Poças do MESTRE: objeto "💧 Poça d'água" no catálogo (sempre molhada, tamanho/forma ajustáveis).
//  - Visual: espelho de verdade (PBR quase sem rugosidade + mapa de ambiente da cena + reflexo de tela
//    quando o SSR está ligado), borda suave, anéis das gotas de chuva e ONDAS que se espalham quando alguém
//    pisa (até 8 ondas simultâneas no shader), além de respingos (gotas) que sobem e caem.
//  - API: app.water.puddleAt(x, z) → 0..1 · app.water.splash([x, y, z], { strength, silent }).
// Desempenho: 1 InstancedMesh para todas as poças de chuva (1 draw call), cálculo do campo de ruído fatiado
// em pedaços (requestIdleCallback), nada de luzes.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { noPointShadow } from '../engine/optimize.js';
import { playWaterSound } from './sounds.js';

// ---- ruído espelhado de groundCover.js (mesmo campo das manchas molhadas do pacote F)
const fract = x => x - Math.floor(x);
function hash(px, py) { let x = fract(px * 0.1031), y = fract(py * 0.1031), z = x; const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33); x += d; y += d; z += d; return fract((x + y) * z); }
function vnoise(px, py) { const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy; const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy); const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1); return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy; }
function fbm(px, py) { let v = 0, a = 0.5; for (let i = 0; i < 4; i++) { v += a * vnoise(px, py); px = px * 2.03 + 1.7; py = py * 2.03 + 9.2; a *= 0.5; } return v / 0.9375; }
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const puddleNoise = (x, z) => fbm(x * 0.23 + 31, z * 0.23 + 7);
/** Limiar da poça de chuva para um nível de chão molhado (0..1): mais alto que o do pacote F (poça dentro da mancha). */
const rainThreshold = wet => 1 - wet * 0.42 + 0.045;
const MIN_PEAK = 0.69;   // só os "fundos" do ruído viram poça de verdade
const MAX_RAIN = 120;

// ---- shader (MeshStandard + recorte por ruído + ondas)
const PUD_COMMON = /* glsl */`
uniform float uPdWet, uPdRain, uPdTime, uPdMode, uPdSeed, uPdSkyK;
uniform vec3 uPdZen, uPdHor;
varying float vPdR;
uniform vec4 uPdSplash[8];
varying vec3 vPdW;
float pdHash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float pdNoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(pdHash(i), pdHash(i + vec2(1.0, 0.0)), u.x), mix(pdHash(i + vec2(0.0, 1.0)), pdHash(i + vec2(1.0, 1.0)), u.x), u.y); }
float pdFbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * pdNoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v / 0.9375; }
// máscara da poça: 1 dentro, borda suave
float pdMask(vec2 w, vec2 c) {
  if (uPdMode < 0.5) {
    float n = pdFbm(w * 0.23 + vec2(31.0, 7.0));
    float t = 1.0 - uPdWet * 0.42 + 0.045;
    return smoothstep(t, t + 0.035, n);
  }
  vec2 d = w - c;
  float a = atan(d.y, d.x);
  float sd = pdHash(c * 0.37) * 99.0; // forma pela posição: um material só para todas as poças
  float r = vPdR / 1.1 * (0.72 + 0.2 * pdNoise(vec2(a * 1.6 + sd, sd)) + 0.12 * pdNoise(vec2(a * 4.0 - sd, 3.0)));
  return 1.0 - smoothstep(r - 0.12, r, length(d));
}
// gradiente: anéis de gotas de chuva + ondas de quem pisou
vec2 pdWaves(vec2 w) {
  vec2 g = vec2(0.0);
  if (uPdRain > 0.01) {
    for (int k = 0; k < 2; k++) {
      vec2 p = w * 2.6 + float(k) * vec2(0.37, 0.71);
      vec2 c = floor(p) + float(k) * 13.1;
      vec2 f = fract(p);
      float r = pdHash(c);
      vec2 ctr = 0.25 + 0.5 * vec2(pdHash(c + 3.7), pdHash(c + 9.1));
      float t = fract(uPdTime * (0.9 + 0.4 * r) + r);
      vec2 d = f - ctr;
      float dist = max(length(d), 1e-4);
      float x = (dist - t * 0.45) / 0.05;
      float h = exp(-x * x) * (1.0 - t) * (1.0 - t) * step(r, 0.35 + 0.6 * uPdRain);
      g += (-2.0 * x / 0.05 * h * 0.006) * (d / dist);
    }
  }
  for (int i = 0; i < 8; i++) {
    vec4 s = uPdSplash[i];
    float age = uPdTime - s.z;
    if (s.w <= 0.0 || age < 0.0 || age > 2.2) continue;
    vec2 d = w - s.xy;
    float dist = max(length(d), 1e-4);
    float front = age * 1.1;
    float x = (dist - front) / 0.09;
    float env = exp(-x * x) * exp(-age * 1.6) * s.w;
    g += sin(x * 3.0) * env * 0.09 * (d / dist);
  }
  return g;
}
`;

function puddleMaterial(U, mode = 0) {
  const m = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.035, metalness: 0, transparent: true, depthWrite: false });
  m.userData.noWeather = true;
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPdW;\nvarying vec2 vPdC;\nvarying float vPdR;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 pw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          pw = instanceMatrix * pw;
          vPdC = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
        #else
          vPdC = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
        #endif
          vPdR = length(modelMatrix[0].xyz);
          vPdW = (modelMatrix * pw).xyz; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PUD_COMMON + '\nvarying vec2 vPdC;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 pg = pdWaves(vPdW.xz);
          vec3 nW = normalize(vec3(-pg.x, 1.0, -pg.y));
          normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz); }`)
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
        { float pm = pdMask(vPdW.xz, vPdC);
          if (pm < 0.01) discard;
          diffuseColor.a *= pm * 0.96; }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { // espelho do céu: gradiente zênite/horizonte pelo raio refletido, forte em ângulo rasante (Fresnel)
          vec3 pV = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
          vec3 pN = inverseTransformDirection(normal, viewMatrix);
          vec3 pR = reflect(-pV, pN);
          float pFr = pow(1.0 - clamp(dot(pN, pV), 0.0, 1.0), 5.0);
          vec3 sky = mix(uPdHor, uPdZen, pow(clamp(pR.y, 0.0, 1.0), 0.5));
          totalEmissiveRadiance += sky * (0.18 + 0.82 * pFr) * uPdSkyK; }`);
  };
  m.customProgramCacheKey = () => 'wd-puddle-2' + mode;
  return m;
}

export function installPuddles(app, world, fx) {
  const st = app.store;
  const splashes = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -99, 0));
  let sp = 0;
  const U = {
    uPdWet: { value: 0 }, uPdRain: { value: 0 }, uPdTime: { value: 0 }, uPdMode: { value: 0 }, uPdSeed: { value: 0 },
    uPdZen: { value: new THREE.Color(0.32, 0.5, 0.8) }, uPdHor: { value: new THREE.Color(0.75, 0.82, 0.9) }, uPdSkyK: { value: 1 },
    uPdSplash: { value: splashes },
  };
  // ---- poças de chuva (instanciadas)
  const disc = new THREE.CircleGeometry(1, 28);
  disc.rotateX(-Math.PI / 2);
  disc.userData.shared = true;
  const rainMat = puddleMaterial(U, 0);
  const rain = new THREE.InstancedMesh(disc, rainMat, MAX_RAIN);
  rain.count = 0;
  rain.frustumCulled = false;
  rain.renderOrder = 2;
  rain.receiveShadow = true;
  rain.raycast = () => { };
  Object.assign(rain.userData, { noPick: true, noCover: true, isPuddle: true, isWater: true });
  noPointShadow(rain);
  rain.visible = false;
  app.engine.scene.add(rain);
  let rainList = [];   // { x, y, z, r }
  let job = null, dirtyAt = 0, doneKey = '';
  const sceneKey = () => { const b = st.scene?.bounds; return st.viewSceneId + ':' + (b ? b.minX + ',' + b.minZ + ',' + b.size : ''); };

  /** Mapa de ruído sobre a área da cena → picos (fundos) → poças candidatas; fatiado. */
  function recompute() {
    const sc = st.scene;
    if (!sc) return;
    const b = sc.bounds || { minX: -50, minZ: -50, size: 100 };
    const step = 0.5;
    const N = Math.min(500, Math.ceil(b.size / step));
    const field = new Float32Array(N * N);
    let row = 0;
    const token = {};
    job = token;
    const slice = deadline => {
      if (job !== token) return;
      while (row < N && (!deadline || deadline.timeRemaining() > 3)) {
        for (let i = 0; i < N; i++) field[row * N + i] = puddleNoise(b.minX + (i + 0.5) * step, b.minZ + (row + 0.5) * step);
        row++;
      }
      if (row < N) { schedule(slice); return; }
      // picos locais (raio 3 células) acima do limiar
      const peaks = [];
      for (let j = 3; j < N - 3; j++) for (let i = 3; i < N - 3; i++) {
        const v = field[j * N + i];
        if (v < MIN_PEAK) continue;
        let top = true;
        for (let dj = -3; dj <= 3 && top; dj++) for (let di = -3; di <= 3; di++) { if ((di || dj) && field[(j + dj) * N + i + di] > v) { top = false; break; } }
        if (top) peaks.push([i, j, v]);
      }
      peaks.sort((a, c) => c[2] - a[2]);
      const out = [];
      const minT = rainThreshold(1);
      for (const [i, j, v] of peaks) {
        if (out.length >= MAX_RAIN * 2) break;
        // raio: até onde o campo continua acima do limiar máximo (8 direções)
        let r = 0;
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
          let d = 0;
          for (let s = 1; s <= 10; s++) { const ii = Math.round(i + ca * s), jj = Math.round(j + sa * s); if (ii < 0 || jj < 0 || ii >= N || jj >= N || field[jj * N + ii] < minT) break; d = s; }
          r = Math.max(r, (d + 1) * step);
        }
        out.push({ x: b.minX + (i + 0.5) * step, z: b.minZ + (j + 0.5) * step, r: Math.min(3.5, r + 0.3), v });
      }
      place(out, token);
    };
    schedule(slice);
  }
  const schedule = fn => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 200 }) : setTimeout(() => fn(null), 16));

  const rcUp = new THREE.Raycaster(), rcDown = new THREE.Raycaster(), UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0), _o = new THREE.Vector3();
  /**
   * Só ao ar livre, fora da água, em chão plano. FATIADO em momentos ociosos (poucas candidatas por vez) e com a
   * lista de superfícies calculada uma vez: uma entidade nova nunca dispara trabalho pesado síncrono.
   */
  function place(cands, token) {
    const sc = app.scenes;
    const surf = sc.surfaces();
    const roofs = surf.filter(o => o !== sc.ground && o !== sc.mapPlane);
    const vis = o => o === sc.ground || sc.isVisibleObject(o);
    const heightAt = (x, z, from) => {
      _o.set(x, from, z); rcDown.set(_o, DOWN); rcDown.far = from + 10;
      for (const h of rcDown.intersectObjects(surf, true)) if (vis(h.object)) return h.point.y;
      return 0;
    };
    const list = [];
    let i = 0;
    const step = deadline => {
      if (job !== token) return;
      while (i < cands.length && list.length < MAX_RAIN && (!deadline || deadline.timeRemaining() > 2)) {
        const c = cands[i++];
        if (world.query(c.x, c.z)) continue;
        const y0 = heightAt(c.x, c.z, 3);
        if (y0 > 2.5) continue;
        let flat = true;
        for (const [dx, dz] of [[c.r * 0.7, 0], [-c.r * 0.7, 0], [0, c.r * 0.7], [0, -c.r * 0.7]]) {
          if (Math.abs(heightAt(c.x + dx, c.z + dz, y0 + 0.6) - y0) > 0.04) { flat = false; break; }
        }
        if (!flat) continue;
        _o.set(c.x, y0 + 0.25, c.z);
        rcUp.set(_o, UP); rcUp.far = 40;
        if (roofs.length && rcUp.intersectObjects(roofs, true).length) continue;
        list.push({ x: c.x, y: y0 + 0.008, z: c.z, r: c.r });
      }
      if (i < cands.length && list.length < MAX_RAIN) { schedule(step); return; }
      rainList = list;
      doneKey = sceneKey();
      const m = new THREE.Matrix4();
      list.forEach((p, k) => { m.makeScale(p.r, 1, p.r).setPosition(p.x, p.y, p.z); rain.setMatrixAt(k, m); });
      rain.count = list.length;
      rain.instanceMatrix.needsUpdate = true;
      job = null;
      app.scenes.ctx?.onReflectiveChanged?.();
    };
    schedule(step);
  }

  // refaz quando a cena muda (entidades/limites), com atraso
  const touch = () => { dirtyAt = performance.now() + 2500; };
  const RELEVANT = new Set(['prop', 'model', 'terrain', 'water']);
  app.scenes.on('loaded', () => { rainList = []; rain.count = 0; job = null; touch(); });
  st.on('entity.created', (sid, e) => { if (sid === st.viewSceneId && RELEVANT.has(e?.kind) && rainList.length) touch(); });
  st.on('entity.deleted', sid => { if (sid === st.viewSceneId && rainList.length) touch(); });
  st.on('entity.updated', (sid, e, ch) => { if (sid === st.viewSceneId && ch && RELEVANT.has(e?.kind) && ('position' in ch || 'scale' in ch || 'rotation' in ch)) touch(); });

  // ---- poças do mestre (objeto do catálogo): material e alvo de clique compartilhados
  let _manual = null;
  const manualMat = () => { if (!_manual) { _manual = puddleMaterial({ ...U, uPdMode: { value: 1 } }, 1); _manual.userData.shared = true; } return _manual; };
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  hitMat.userData.shared = true;
  registerPrimitive('water:puddle', {
    label: "Poça d'água", category: 'Água', icon: '💧', collider: 'none', surface: 'water',
    defaults: { radius: 0.9, seed: 1 },
    build(params) {
      const r = Math.max(0.2, Number(params.radius) || 0.9);
      const mat = manualMat();
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(disc, mat);
      mesh.scale.set(r * 1.1, 1, r * 1.1);
      mesh.position.y = 0.008;
      mesh.renderOrder = 2;
      mesh.receiveShadow = true;
      mesh.userData.isPuddle = true;
      mesh.userData.isWater = true;
      mesh.userData.noMerge = true;
      // alvo de clique fino (invisível) para o mestre selecionar
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.03, 16), hitMat);
      hit.position.y = 0.015;
      g.add(mesh, hit);
      return { object: g, dispose() { hit.geometry.dispose(); } };
    },
  });
  const manual = () => {
    const out = [];
    for (const v of app.scenes.views.values()) if (v.e?.kind === 'prop' && v.e.primitive === 'water:puddle' && !v.e.hidden) out.push(v.e);
    return out;
  };
  let manualCache = [], manualT = 9;

  /** 0..1: quanto o ponto está dentro de uma poça (chuva ao ar livre ou do mestre). */
  function puddleAt(x, z) {
    let best = 0;
    for (const e of manualCache) {
      const r = Math.max(0.2, Number(e.params?.radius) || 0.9) * (e.scale?.[0] ?? 1);
      const dx = x - e.position[0], dz = z - e.position[2];
      const d = Math.hypot(dx, dz);
      if (d > r * 1.1) continue;
      const a = Math.atan2(dz, dx), s = hash(e.position[0] * 0.37, e.position[2] * 0.37) * 99;
      const rr = r * (0.72 + 0.2 * vnoise(a * 1.6 + s, s) + 0.12 * vnoise(a * 4 - s, 3));
      best = Math.max(best, 1 - smooth(rr - 0.12, rr, d));
    }
    const wet = U.uPdWet.value;
    if (wet > 0.15 && best < 1) {
      for (const p of rainList) {
        const dx = x - p.x, dz = z - p.z;
        if (dx * dx + dz * dz > p.r * p.r) continue;
        const t = rainThreshold(wet);
        best = Math.max(best, smooth(t, t + 0.035, puddleNoise(x, z)));
      }
    }
    return best;
  }

  /** Respingo: gotas que sobem e caem + ondas espalhando na poça/água + anéis. */
  function splash(pos, { strength = 1, silent = true } = {}) {
    const [x, y, z] = Array.isArray(pos) ? pos : [pos.x, pos.y, pos.z];
    const k = Math.max(0.2, Math.min(2, strength));
    const n = Math.round(10 + 16 * k);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = (0.5 + Math.random() * 1.2) * k;
      fx.drop(x + Math.cos(a) * 0.08, y + 0.03, z + Math.sin(a) * 0.08, Math.cos(a) * sp, 1.2 * k + Math.random() * 1.8 * k, Math.sin(a) * sp, y - 0.01, 0.8 + Math.random() * 0.6, 1.2);
    }
    fx.ring(x, y, z, { r0: 0.12, r1: 0.55 + 0.45 * k, dur: 0.9, alpha: 0.45 });
    fx.ring(x, y, z, { r0: 0.05, r1: 0.3 + 0.3 * k, dur: 0.6, alpha: 0.35 });
    const s = splashes[sp];
    sp = (sp + 1) % splashes.length;
    s.set(x, z, U.uPdTime.value, Math.min(1.5, 0.6 + k * 0.5));
    if (!silent) playWaterSound(app, 'puddle', [x, y, z], 0.5 + 0.3 * k);
  }

  // passos: respingo ao pisar em poça (o som dos passos é do pacote B; sem ele, tocamos o nosso)
  app.scenes.on('token.step', ({ view, position }) => {
    if (app.water?.autoStepSplash === false || !position) return;
    const p = puddleAt(position[0], position[2]);
    if (p < 0.35) return;
    const cam = app.engine.camera.position;
    if (cam.distanceToSquared(new THREE.Vector3(position[0], position[1], position[2])) > 45 * 45) return;
    const run = view?.e?.gait === 'run' || (view && app.keys?.isDown?.('move.run') && app.cameras?.followTarget === view);
    const y = (view?.displayPos?.y ?? position[1]) + 0.012;
    splash([position[0], y, position[2]], { strength: (run ? 1 : 0.6) * (0.6 + 0.4 * p), silent: !!app.actions });
  });

  // por quadro: molhado/chuva/tempo/ambiente
  let envT = 0;
  app.frameHooks.push((dt, t) => {
    const gc = app.groundCover;
    const wet = gc?.wetAmount || 0;
    const w = st.scene?.weather || {};
    const raining = w.type === 'rain' ? (w.intensity ?? 0.5) : Math.max(0, ...(w.layers || []).filter(l => l.type === 'rain').map(l => l.intensity ?? 0.5));
    U.uPdWet.value = wet;
    U.uPdRain.value += (raining - U.uPdRain.value) * Math.min(1, dt * 2);
    U.uPdTime.value = t;
    rain.visible = wet > 0.15 && rain.count > 0;
    if ((manualT += dt) > 1) { manualT = 0; manualCache = manual(); }
    if (dirtyAt && performance.now() > dirtyAt && (wet > 0.02 || raining > 0)) {
      dirtyAt = 0;
      if (!job) recompute(); else dirtyAt = performance.now() + 1000;
    } else if (!dirtyAt && !job && (wet > 0.02 || raining > 0) && doneKey !== sceneKey()) touch();
    if ((envT += dt) > 1) {
      envT = 0;
      // cor do céu (mesma fonte do reflexo da água) e luz do dia
      const sky = app.environment?.sky?.uniforms;
      const k = sky?.intensity?.value ?? 1;
      if (sky?.zenith) { U.uPdZen.value.copy(sky.zenith.value).multiplyScalar(k); U.uPdHor.value.copy(sky.horizon.value).multiplyScalar(k); }
      U.uPdSkyK.value = 0.35 + 0.65 * (app.environment?.daylight ?? 1);
      const env = app.engine.scene.environment || null;
      for (const m of [rainMat, _manual]) if (m && m.envMap !== env) { m.envMap = env; m.envMapIntensity = 1.2; m.needsUpdate = true; }
    }
  });
  touch();
  return { puddleAt, splash, get list() { return rainList; }, recompute, mesh: rain, manualMat };
}
