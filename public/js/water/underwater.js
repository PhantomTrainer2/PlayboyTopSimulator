// Câmera debaixo d'água (pedido 20): quad de tela inteira (1 draw call, só quando submersa) que usa a
// profundidade real da cena (pré-passe da água: bacia, decoração, tokens e objetos) para:
//  - névoa pela distância com a cor/transparência do TIPO de água (piscina cristalina, mar azul, rio
//    esverdeado, pântano turvo), limitada pela superfície (olhando para cima aparece a janela de Snell);
//  - cáusticas (luz dançando) em TUDO o que está submerso — fundo, pedras, tokens e objetos jogados;
//  - raios de luz descendo da superfície, escurecendo com a profundidade.
// Mais: partículas em suspensão em volta da câmera e bolhas (da câmera e de quem está mergulhado).
// Tudo sem luzes novas; o leito real é de water/basin.js.
import * as THREE from 'three';
import { bedLook, waterTime, CAUSTICS_GLSL } from '../engine/water.js';
import { WB_STATE, WB_U, GROUND_Y } from './basin.js';
import { diveGear } from './breath.js';

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = /* glsl */`
uniform sampler2D tDepth;
uniform float uHasDepth;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
uniform float uGroundHide;
uniform vec3 uColor;
uniform vec3 uLight;
uniform vec3 uSunDir;
uniform float uAmount;
uniform float uTime;
uniform float uLevel;
uniform float uDensity;
uniform float uCaus;
uniform vec2 uTexel;
varying vec2 vUv;
${CAUSTICS_GLSL}
// distância até a cena num ponto da tela (profundidade do pré-passe, meia resolução)
float sceneDist(vec2 uv, out vec3 wpo, out float hitO) {
  hitO = 0.0;
  wpo = vec3(0.0);
  float d = texture2D(tDepth, uv).x;
  if (d >= 0.99999) return 120.0;
  vec4 vp = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vp /= vp.w;
  wpo = (uCamWorld * vec4(vp.xyz, 1.0)).xyz;
  hitO = 1.0;
  return length(vp.xyz);
}
void main() {
  vec3 cp = (uCamWorld * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec4 fp = uProjInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize((uCamWorld * vec4(fp.xyz / fp.w, 0.0)).xyz);
  float dist = 120.0;
  bool hit = false;
  vec3 wp = cp + dir * dist;
  float toSurf = dir.y > 1e-3 ? (uLevel - cp.y) / dir.y : 1e9;
  float fog = 1.0 - exp(-min(dist, max(toSurf, 0.0)) * uDensity);
  float fd = min(dist, max(toSurf, 0.0));
  if (uHasDepth > 0.5) {
    float h0;
    dist = sceneDist(vUv, wp, h0);
    hit = h0 > 0.5;
    // chão padrão (plano y = 0) visto de cima por uma câmera submersa acima dele: some na névoa
    if (hit && uGroundHide > 0.5 && abs(wp.y - ${GROUND_Y.toFixed(2)}) < 0.05 + dist * 0.03 && cp.y > wp.y) { dist = 120.0; hit = false; }
    fd = min(dist, max(toSurf, 0.0));
    // a profundidade é de meia resolução: a névoa é a média de 4 vizinhos (bordas dos objetos sem serrilhado)
    vec3 tw; float th;
    float f4 = 0.0;
    for (int k = 0; k < 4; k++) {
      vec2 o = vec2(k == 1 || k == 3 ? 0.5 : -0.5, k >= 2 ? 0.5 : -0.5) * uTexel;
      float dk = sceneDist(vUv + o, tw, th);
      if (th > 0.5 && uGroundHide > 0.5 && abs(tw.y - ${GROUND_Y.toFixed(2)}) < 0.05 + dk * 0.03 && cp.y > tw.y) dk = 120.0;
      f4 += 1.0 - exp(-min(dk, max(toSurf, 0.0)) * uDensity);
    }
    fog = mix(1.0 - exp(-fd * uDensity), f4 * 0.25, 0.75);
  }
  float a = clamp(0.06 + fog * 0.94, 0.0, 0.985) * uAmount;
  // cor: mais escura no fundo, mais clara olhando para cima
  float camDepth = max(uLevel - cp.y, 0.0);
  vec3 col = uColor * uLight * mix(0.55, 1.25, smoothstep(-0.4, 0.8, dir.y)) * exp(-camDepth * 0.045);
  // raios de luz (4 amostras ao longo do raio, padrão projetado do sol a partir da superfície)
  vec3 add = vec3(0.0);
  float rays = 0.0;
  float span = min(fd, 22.0);
  for (int i = 0; i < 4; i++) {
    float t = (float(i) + 0.5) / 4.0 * span;
    vec3 p = cp + dir * t;
    float dd = max(uLevel - p.y, 0.0);
    vec2 q = p.xz + uSunDir.xz / max(uSunDir.y, 0.25) * dd;
    float s = wbNoise(q * 0.3 + vec2(uTime * 0.1, uTime * 0.06));
    rays += smoothstep(0.55, 0.85, s) * exp(-dd * 0.12) * exp(-t * uDensity * 1.5);
  }
  add += uLight * vec3(0.55, 0.75, 0.8) * rays * 0.04 * uCaus;
  // cáusticas no que está submerso (fundo, pedras, tokens, objetos)
  if (hit && wp.y < uLevel) {
    float dd = uLevel - wp.y;
    float c = wbCaustics(wp.xz * 0.9, uTime) * exp(-dd * 0.14) * exp(-dist * uDensity) * smoothstep(0.0, 0.25, dd);
    add += uLight * vec3(0.8, 0.95, 1.0) * c * 0.22 * uCaus * (1.0 - a);
  }
  // pré-multiplicado: névoa por cima + luz somada
  gl_FragColor = vec4(col * a + add * uAmount, a);
}`;

const P_VERT = /* glsl */`
attribute float aSeed;
uniform vec3 uCenter;
uniform float uBox;
uniform float uTime;
uniform float uScale;
uniform float uLevel;
varying float vA;
void main() {
  vec3 p = position;
  p.y += uTime * (0.03 + aSeed * 0.05);
  p.x += sin(uTime * 0.3 + aSeed * 40.0) * 0.3;
  vec3 rel = mod(p - uCenter + uBox * 0.5, uBox) - uBox * 0.5;
  vec3 w = uCenter + rel;
  vec4 mv = modelViewMatrix * vec4(w, 1.0);
  float d = length(rel);
  vA = (1.0 - smoothstep(uBox * 0.3, uBox * 0.5, d)) * step(w.y, uLevel - 0.05);
  gl_PointSize = (1.0 + aSeed * 2.0) * uScale / max(-mv.z, 0.2);
  gl_Position = projectionMatrix * mv;
}`;
const P_FRAG = /* glsl */`
uniform vec3 uColor;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5 || vA <= 0.0) discard;
  gl_FragColor = vec4(uColor, smoothstep(0.5, 0.1, d) * vA * 0.55);
}`;
const B_VERT = /* glsl */`
attribute float aLife;
attribute float aSize;
uniform float uScale;
varying float vL;
void main() {
  vL = aLife;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(-mv.z, 0.15);
  gl_Position = projectionMatrix * mv;
}`;
const B_FRAG = /* glsl */`
varying float vL;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5 || vL <= 0.0) discard;
  float ring = smoothstep(0.32, 0.45, d) * (1.0 - smoothstep(0.45, 0.5, d));
  float hi = smoothstep(0.16, 0.0, length(c - vec2(-0.14, 0.14)));
  gl_FragColor = vec4(vec3(0.85, 0.95, 1.0), (ring * 0.8 + hi * 0.9 + 0.08) * min(vL * 2.0, 1.0));
}`;
const MAX_B = 220;

export function installUnderwater(app, world) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tDepth: { value: null }, uHasDepth: { value: 0 }, uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uGroundHide: { value: 0 },
      uColor: { value: new THREE.Color(0.02, 0.12, 0.16) }, uLight: { value: new THREE.Color(1, 1, 1) }, uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.4).normalize() },
      uAmount: { value: 0 }, uTime: { value: 0 }, uLevel: { value: 0 }, uDensity: { value: 0.06 }, uCaus: { value: 1 }, uTexel: { value: new THREE.Vector2(1 / 800, 1 / 450) },
    },
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  quad.renderOrder = 10000;
  quad.visible = false;
  Object.assign(quad.userData, { noAO: true, noDepth: true, helper: true, noPick: true });
  quad.raycast = () => { };
  app.engine.scene.add(quad);

  // ---- partículas em suspensão (caixa de 24 m em volta da câmera, enroladas no shader)
  const NP = 700, box = 24;
  const pg = new THREE.BufferGeometry();
  const pp = new Float32Array(NP * 3), ps = new Float32Array(NP);
  for (let i = 0; i < NP; i++) { pp[i * 3] = Math.random() * box; pp[i * 3 + 1] = Math.random() * box; pp[i * 3 + 2] = Math.random() * box; ps[i] = Math.random(); }
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  pg.setAttribute('aSeed', new THREE.BufferAttribute(ps, 1));
  pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const pmat = new THREE.ShaderMaterial({
    uniforms: { uCenter: { value: new THREE.Vector3() }, uBox: { value: box }, uTime: { value: 0 }, uScale: { value: 300 }, uLevel: { value: 0 }, uColor: { value: new THREE.Color(0.7, 0.8, 0.75) } },
    vertexShader: P_VERT, fragmentShader: P_FRAG, transparent: true, depthWrite: false,
  });
  const motes = new THREE.Points(pg, pmat);
  motes.frustumCulled = false; motes.visible = false; motes.renderOrder = 7;
  Object.assign(motes.userData, { noAO: true, noDepth: true, noPick: true });
  app.engine.scene.add(motes);

  // ---- bolhas
  const bg = new THREE.BufferGeometry();
  const bpos = new THREE.BufferAttribute(new Float32Array(MAX_B * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const blife = new THREE.BufferAttribute(new Float32Array(MAX_B), 1).setUsage(THREE.DynamicDrawUsage);
  const bsize = new THREE.BufferAttribute(new Float32Array(MAX_B), 1).setUsage(THREE.DynamicDrawUsage);
  bg.setAttribute('position', bpos); bg.setAttribute('aLife', blife); bg.setAttribute('aSize', bsize);
  bg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const bmat = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 300 } }, vertexShader: B_VERT, fragmentShader: B_FRAG, transparent: true, depthWrite: false });
  const bubbles = new THREE.Points(bg, bmat);
  bubbles.frustumCulled = false; bubbles.visible = false; bubbles.renderOrder = 8;
  Object.assign(bubbles.userData, { noAO: true, noDepth: true, noPick: true });
  app.engine.scene.add(bubbles);
  const B = { x: new Float32Array(MAX_B), y: new Float32Array(MAX_B), z: new Float32Array(MAX_B), vy: new Float32Array(MAX_B), life: new Float32Array(MAX_B), top: new Float32Array(MAX_B), ph: new Float32Array(MAX_B), next: 0, alive: 0 };
  const bubble = (x, y, z, top, size = 1) => {
    const i = B.next; B.next = (B.next + 1) % MAX_B;
    B.x[i] = x; B.y[i] = y; B.z[i] = z; B.vy[i] = 0.5 + Math.random() * 0.5; B.life[i] = 6; B.top[i] = top; B.ph[i] = Math.random() * 6.28;
    bsize.array[i] = (0.5 + Math.random() * 0.9) * size;
    bubbles.visible = true;
  };

  const col = new THREE.Color(), tmp = new THREE.Color(), tmp2 = new THREE.Color(), light = new THREE.Color();
  const sunDir = new THREE.Vector3(), fwd = new THREE.Vector3();
  let amount = 0, breath = 1.5, tokAcc = 0;
  const maskC = { id: null, t: -9, on: false };
  const opts = app.water.options;
  let screenFxOn = false;

  app.frameHooks.push((dt, t) => {
    const cam = app.engine.camera;
    const p = cam.position;
    const wt = waterTime();
    WB_U.uWbTime.value = wt;
    // luz do sol/ambiente para as cáusticas da bacia
    const env = app.environment;
    const day = env?.daylight ?? 1;
    if (env?.sun) {
      sunDir.copy(env.sun.position).sub(env.sun.target.position).normalize();
      light.copy(env.sun.color).multiplyScalar(Math.min(2.5, env.sun.intensity) * 0.45);
      if (env.hemi) light.add(tmp.copy(env.hemi.color).multiplyScalar(env.hemi.intensity * 0.35));
    } else { sunDir.set(0.3, 0.8, 0.4).normalize(); light.setRGB(1, 1, 1); }
    WB_U.uWbCaus.value.copy(light).multiplyScalar((opts.caustics === false ? 0 : 0.55) * (0.25 + 0.75 * day));

    let target = 0, q = null;
    if (opts.underwater !== false) {
      q = world.query(p.x, p.z, p.y);
      if (q) {
        const surf = q.info.level + world.wave(q.e, p.x, p.z).y;
        const bottom = q.info.level - Math.max(q.info.bed, 0.5) - 3;
        if (p.y < surf - 0.03 && p.y > bottom) target = 1;
      }
    }
    if (q) { WB_U.uWbLevelG.value = q.info.level; WB_U.uWbFlow.value.set(q.info.flow[0], q.info.flow[1]); }
    else {
      const w0 = world.waters[0];
      if (w0) WB_U.uWbLevelG.value = w0.position[1];
      WB_U.uWbFlow.value.set(0, 0);
    }
    WB_STATE.under = target > 0;
    amount += (target - amount) * Math.min(1, dt * 10);
    if (target === 0 && amount < 0.01) amount = 0;
    quad.visible = amount > 0.005;
    motes.visible = quad.visible;
    // efeito de tela do pacote F (se existir)
    const wantFx = amount > 0.05;
    if (wantFx !== screenFxOn && app.screenFx) {
      screenFxOn = wantFx;
      try { if (wantFx) app.screenFx.set?.('underwater', { strength: 1 }); else app.screenFx.clear?.('underwater'); } catch { }
    }
    // bolhas: da câmera (respiração) e de tokens mergulhados
    if (quad.visible && q) {
      breath -= dt;
      if (breath <= 0) {
        breath = 2.2 + Math.random() * 2;
        cam.getWorldDirection(fwd);
        for (let k = 0; k < 7; k++) bubble(p.x + fwd.x * 0.6 + (Math.random() - 0.5) * 0.2, p.y - 0.25 - Math.random() * 0.2, p.z + fwd.z * 0.6 + (Math.random() - 0.5) * 0.2, q.info.level, 1);
      }
    }
    if ((tokAcc += dt) > 0.5) {
      tokAcc = 0;
      for (const v of app.scenes.tokens()) {
        const s = v._wst;
        if (!s?.q || !v.root.visible) continue;
        const tp = v.displayPos, lvl = s.q.info.level;
        const h = Math.max(0.4, v.e.size?.[1] ?? 1.6);
        if (tp.y + h * 0.85 < lvl && cam.position.distanceToSquared(tp) < 30 * 30 && Math.random() < 0.6) {
          for (let k = 0; k < 3; k++) bubble(tp.x + (Math.random() - 0.5) * 0.25, tp.y + h * 0.85, tp.z + (Math.random() - 0.5) * 0.25, lvl, 0.8);
        }
      }
    }
    if (bubbles.visible) {
      let alive = 0;
      for (let i = 0; i < MAX_B; i++) {
        if (B.life[i] <= 0) { blife.array[i] = 0; continue; }
        B.life[i] -= dt;
        B.vy[i] = Math.min(1.3, B.vy[i] + dt * 0.6);
        B.y[i] += B.vy[i] * dt;
        B.x[i] += Math.sin(t * 5 + B.ph[i]) * 0.12 * dt;
        if (B.y[i] >= B.top[i] - 0.02) B.life[i] = 0;
        blife.array[i] = Math.max(0, B.life[i]);
        bpos.array[i * 3] = B.x[i]; bpos.array[i * 3 + 1] = B.y[i]; bpos.array[i * 3 + 2] = B.z[i];
        if (B.life[i] > 0) alive++;
      }
      bpos.needsUpdate = blife.needsUpdate = bsize.needsUpdate = true;
      bmat.uniforms.uScale.value = (app.engine.renderer.domElement.height || 900) * 0.03;
      if (!alive) bubbles.visible = false;
    }
    if (!quad.visible) return;
    const u = mat.uniforms;
    u.uAmount.value = amount;
    u.uTime.value = wt;
    u.uProjInv.value.copy(cam.projectionMatrixInverse);
    u.uCamWorld.value.copy(cam.matrixWorld);
    u.uGroundHide.value = q && q.info.bed > 0 && p.y > GROUND_Y ? 1 : 0;
    u.uSunDir.value.copy(sunDir);
    u.uCaus.value = opts.caustics === false ? 0 : 1;
    const drt = app.scenes._depthRT;
    const dtex = drt?.depthTexture || null;
    u.tDepth.value = dtex;
    if (drt) u.uTexel.value.set(1 / Math.max(1, drt.width), 1 / Math.max(1, drt.height));
    u.uHasDepth.value = dtex ? 1 : 0;
    if (q) {
      const L = bedLook(q.e);
      u.uLevel.value = q.info.level;
      // cor da água pelo tipo, iluminada pelo dia/noite
      col.set(L.fogColor).lerp(tmp.set(q.e.deepColor || '#0b2a4a'), 0.35);
      const v = app.scenes.view(q.e.id);
      const wu = v?.water?.material?.uniforms;
      if (wu) col.multiply(tmp.copy(wu.uAmbient.value).add(tmp2.copy(wu.uSunColor.value).multiplyScalar(0.35))).multiplyScalar(1.5);
      u.uColor.value.copy(col);
      u.uLight.value.setRGB(1, 1, 1).multiplyScalar(0.35 + 0.65 * day);
      const rough = (q.e.waveHeight ?? 0.08) > 0.25 ? 1.3 : 1;
      u.uDensity.value = L.fog * rough * (typeof q.e.clarity === 'number' ? Math.max(0.15, 2 - q.e.clarity * 2) : 1);
      // V5 (S): máscara de mergulho no token seguido (3ª pessoa) → enxerga mais longe debaixo d'água
      const me = app.cameras?.mode === 'follow' ? app.cameras.followTarget?.e : null;
      if (me && (me.id !== maskC.id || t - maskC.t > 1)) { maskC.id = me.id; maskC.t = t; maskC.on = diveGear(me).mask; }
      if (me && maskC.on) u.uDensity.value *= 0.55;
      pmat.uniforms.uLevel.value = q.info.level;
      pmat.uniforms.uColor.value.copy(col).multiplyScalar(2.2).addScalar(0.15);
    }
    pmat.uniforms.uCenter.value.copy(p);
    pmat.uniforms.uTime.value = t;
    pmat.uniforms.uScale.value = (app.engine.renderer.domElement.height || 900) * 0.02;
  });
  return { get amount() { return amount; }, bubble, warmTargets: [quad, motes, bubbles] };
}
