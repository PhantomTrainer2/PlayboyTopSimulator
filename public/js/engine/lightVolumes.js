// Pós-processamento da V5 (pacote L, pedido 1): luz volumétrica, fachos de luz e profundidade de campo.
//
// VolumetricPass — depois da cena (e do GTAO), antes da atmosfera/névoa de guerra e do bloom. Desenha, numa cena
// própria, três malhas INSTANCIADAS (3 draw calls no máximo) que só servem de "envelope" de cada volume; o fragmento
// calcula a luz espalhada no ar ANALITICAMENTE ao longo do raio da câmera, cortado pela profundidade da cena (nada de
// raymarch na tela inteira; nenhum material da cena muda):
//   - halo de luz pontual (tochas, postes, lareiras): integral exata de 1/d² (atan), some suave na borda;
//   - facho de spot (lanterna do token, faróis, refletores): interseção raio×cone + 6 amostras ponderadas por 1/d²
//     (abertura com penumbra, alcance, poeira animada);
//   - feixe de sol/lua pela janela: paralelepípedo (janela varrida na direção da luz) + 6 amostras com o MAPA DE SOMBRA
//     do sol (beiral, telhado, móveis e prédios vizinhos cortam o feixe).
// DoFPass — depois da atmosfera, antes do bloom: círculo de confusão pela profundidade, desfoque "bokeh" em meia
// resolução (32 amostras em espiral áurea, sem vazar fundo sobre a frente) e composição na resolução cheia. O foco
// anda suave na GPU (1×1 que se realimenta): no token seguido (distância passada pela CPU) ou no centro da tela.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const VOL_CAP = { point: 24, spot: 16, shaft: 24 };

const NOISE3 = /* glsl */`
float vH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vH(i), vH(i + vec3(1, 0, 0)), f.x), mix(vH(i + vec3(0, 1, 0)), vH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(vH(i + vec3(0, 0, 1)), vH(i + vec3(1, 0, 1)), f.x), mix(vH(i + vec3(0, 1, 1)), vH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

// distância (ao longo do raio) até o que a cena desenhou neste pixel
const SCENE_DIST = /* glsl */`
uniform sampler2D tDepth; uniform mat4 uProjInv; uniform vec2 uRes; uniform float uTime; uniform float uStrength;
float sceneDist() {
  vec2 suv = gl_FragCoord.xy / uRes;
  float d = texture2D(tDepth, suv).x;
  if (d >= 0.999999) return 1e6;
  vec4 v = uProjInv * vec4(suv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return length(v.xyz / v.w);
}
float ign() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
// luz no ar satura suave (não estoura o bloom nem esconde o que está atrás do facho)
vec3 volSat(vec3 v) { float m = max(max(v.r, v.g), v.b); return v / (1.0 + m * 0.6); }`;

const POINT_VERT = /* glsl */`
attribute vec4 iA; attribute vec4 iB;
varying vec3 vW; varying vec4 vA; varying vec4 vB;
void main() {
  vA = iA; vB = iB;
  vW = iA.xyz + position * iA.w * 1.1;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const POINT_FRAG = /* glsl */`
varying vec3 vW; varying vec4 vA; varying vec4 vB;
${SCENE_DIST}
${NOISE3}
void main() {
  vec3 rd = normalize(vW - cameraPosition);
  vec3 L = vA.xyz; float R = vA.w;
  vec3 oc = cameraPosition - L;
  float b = dot(oc, rd), c = dot(oc, oc) - R * R, h = b * b - c;
  if (h <= 0.0) discard;
  h = sqrt(h);
  float t0 = max(-b - h, 0.0), t1 = min(-b + h, sceneDist());
  if (t1 <= t0) discard;
  float tc = -b;
  float hd = sqrt(max(dot(oc, oc) - b * b, 0.0064));        // núcleo limitado (a lâmpada não vira um sol)
  float I = (atan((t1 - tc) / hd) - atan((t0 - tc) / hd)) / hd;
  float w = 1.0 - smoothstep(0.15 * R, R, hd); w *= w;
  vec3 P = cameraPosition + rd * clamp(tc, t0, t1);
  float n = 0.7 + 0.6 * vN(P * 1.7 + vec3(0.0, uTime * 0.25, uTime * 0.11));
  gl_FragColor = vec4(volSat(vB.rgb * (I * w * n * uStrength)), 1.0);
}`;

const SPOT_VERT = /* glsl */`
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC;
varying vec3 vW; varying vec4 vA; varying vec4 vB; varying vec4 vC;
void main() {
  vA = iA; vB = iB; vC = iC;
  vec3 D = iB.xyz;
  vec3 up = abs(D.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 X = normalize(cross(D, up)), Y = cross(D, X);
  float ca = clamp(iB.w, 0.05, 0.9999), ta = sqrt(1.0 - ca * ca) / ca;
  // cone unitário: ponta na origem, eixo +z, raio 1 em z = 1 (16 lados: folga para circunscrever)
  vW = iA.xyz + (X * position.x + Y * position.y) * ta * iA.w * 1.03 + D * position.z * iA.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const SPOT_FRAG = /* glsl */`
varying vec3 vW; varying vec4 vA; varying vec4 vB; varying vec4 vC;
${SCENE_DIST}
${NOISE3}
void main() {
  vec3 rd = normalize(vW - cameraPosition);
  vec3 A = vA.xyz; float H = vA.w; vec3 D = vB.xyz; float ca = clamp(vB.w, 0.05, 0.9999); float c2 = ca * ca;
  vec3 co = cameraPosition - A;
  float dv = dot(rd, D), cv = dot(co, D);
  float qa = dv * dv - c2, qb = 2.0 * (dv * cv - c2 * dot(rd, co)), qc = cv * cv - c2 * dot(co, co);
  float t0 = 1e9, t1 = -1e9;
  if (abs(qa) > 1e-6) {
    float disc = qb * qb - 4.0 * qa * qc;
    if (disc >= 0.0) {
      float sq = sqrt(disc);
      float r1 = (-qb - sq) / (2.0 * qa), r2 = (-qb + sq) / (2.0 * qa);
      float h1 = cv + r1 * dv, h2 = cv + r2 * dv;
      if (h1 >= 0.0 && h1 <= H) { t0 = min(t0, r1); t1 = max(t1, r1); }
      if (h2 >= 0.0 && h2 <= H) { t0 = min(t0, r2); t1 = max(t1, r2); }
    }
  }
  // tampa (fim do alcance)
  if (abs(dv) > 1e-5) {
    float tcap = (H - cv) / dv;
    vec3 p = co + rd * tcap;
    if (dot(p, p) - H * H <= H * H * (1.0 - c2) / c2) { t0 = min(t0, tcap); t1 = max(t1, tcap); }
  }
  // câmera dentro do cone
  if (cv >= 0.0 && cv <= H && cv * cv >= c2 * dot(co, co)) t0 = 0.0;
  t0 = max(t0, 0.0);
  t1 = min(t1, sceneDist());
  if (t1 <= t0) discard;
  // integral exata de 1/d² × média ponderada (abertura, alcance, poeira) em 6 amostras com jitter
  vec3 ap = A - cameraPosition;
  float tc = dot(ap, rd);
  float hd = sqrt(max(dot(ap, ap) - tc * tc, 0.0) + 0.09); // núcleo amaciado (30 cm): o facho aparece ao longo, não só na lâmpada
  float I = (atan((t1 - tc) / hd) - atan((t0 - tc) / hd)) / hd;
  float sw = 0.0, sf = 0.0, j = ign();
  float pen = clamp(vC.w, 0.02, 1.0);
  for (int i = 0; i < 5; i++) {
    float t = mix(t0, t1, (float(i) + j) / 5.0);
    vec3 q = cameraPosition + rd * t - A;
    float d2 = max(dot(q, q), 0.0025), d = sqrt(d2);
    float cosA = dot(q, D) / d;
    float ang = smoothstep(ca, mix(ca, 1.0, pen), cosA);
    float x = d / H; float cut = clamp(1.0 - x * x * x * x, 0.0, 1.0); cut *= cut;
    float w = 1.0 / (d2 + 0.09);
    sw += w; sf += w * ang * cut;
  }
  // poeira: 1 ruído por pixel, no ponto do raio mais perto da lâmpada
  float n = 0.65 + 0.7 * vN((cameraPosition + rd * clamp(tc, t0, t1)) * 2.1 + vec3(uTime * 0.3, uTime * 0.12, -uTime * 0.2));
  gl_FragColor = vec4(volSat(vC.rgb * (I * n * sf / max(sw, 1e-5) * uStrength)), 1.0);
}`;

const SHAFT_VERT = /* glsl */`
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD; attribute vec4 iE;
varying vec3 vW; varying vec3 vO; varying vec3 vM0; varying vec3 vM1; varying vec3 vM2; varying vec4 vE;
void main() {
  mat3 M = mat3(iB.xyz, iC.xyz, iD.xyz);
  mat3 Mi = inverse(M);
  vM0 = Mi[0]; vM1 = Mi[1]; vM2 = Mi[2];
  vO = iA.xyz; vE = iE;
  // caixa unitária [0,1]³ → paralelepípedo (janela × altura × direção da luz)
  vW = iA.xyz + M * position;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const SHAFT_FRAG = /* glsl */`
varying vec3 vW; varying vec3 vO; varying vec3 vM0; varying vec3 vM1; varying vec3 vM2; varying vec4 vE;
uniform sampler2DShadow uSunShadow; uniform mat4 uSunMatrix; uniform float uUseShadow; uniform float uShadowBias;
${SCENE_DIST}
${NOISE3}
float sunLit(vec3 P) {
  if (uUseShadow < 0.5) return 1.0;
  vec4 sc = uSunMatrix * vec4(P, 1.0);
  sc.xyz /= sc.w;
  if (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0) return 1.0;
  return texture(uSunShadow, vec3(sc.xy, sc.z + uShadowBias));
}
void main() {
  mat3 Mi = mat3(vM0, vM1, vM2);
  vec3 rd = normalize(vW - cameraPosition);
  vec3 ro = Mi * (cameraPosition - vO), rdu = Mi * rd;
  vec3 inv = 1.0 / (rdu + vec3(1e-7));
  vec3 ta = (vec3(0.0) - ro) * inv, tb = (vec3(1.0) - ro) * inv;
  vec3 tmn = min(ta, tb), tmx = max(ta, tb);
  float t0 = max(max(tmn.x, tmn.y), max(tmn.z, 0.0));
  float t1 = min(min(tmx.x, tmx.y), min(tmx.z, sceneDist()));
  if (t1 <= t0) discard;
  float acc = 0.0, j = ign(), dt = (t1 - t0) / 6.0;
  for (int i = 0; i < 6; i++) {
    float t = t0 + (float(i) + j) * dt;
    vec3 u = ro + rdu * t;
    float edge = smoothstep(0.0, 0.1, u.x) * smoothstep(1.0, 0.9, u.x) * smoothstep(0.0, 0.08, u.y) * smoothstep(1.0, 0.92, u.y);
    float fade = pow(clamp(1.0 - u.z, 0.0, 1.0), 1.4) * smoothstep(0.0, 0.04, u.z);
    acc += edge * fade * sunLit(cameraPosition + rd * t);
  }
  // poeira dançando no feixe: 2 ruídos por pixel (no meio do trecho), não por amostra
  vec3 Pm = cameraPosition + rd * (0.5 * (t0 + t1));
  float dust = 0.55 + 0.9 * vN(Pm * 3.1 + vec3(uTime * 0.07, -uTime * 0.05, uTime * 0.04)) * vN(Pm * 0.9 - vec3(0.0, uTime * 0.03, 0.0));
  gl_FragColor = vec4(volSat(vE.rgb * (acc * dust * dt * uStrength)), 1.0);
}`;

function instanced(base, attrs, cap) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.getAttribute('position'));
  const arr = {};
  for (const [name, size] of attrs) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, a);
    arr[name] = a;
  }
  g.instanceCount = 0;
  return { g, arr };
}

export class VolumetricPass extends Pass {
  constructor(renderer, camera) {
    super();
    this.needsSwap = false;
    this.renderer = renderer;
    this.camera = camera;
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = false;
    // mapa de sombra "vazio" (1×1 com comparação) para quando o sol não tem sombra: sampler2DShadow sempre válido
    this._dummyRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
    this._dummyRT.depthTexture = new THREE.DepthTexture(1, 1);
    this._dummyRT.depthTexture.compareFunction = THREE.LessEqualCompare;
    const shared = {
      tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 },
    };
    this.shared = shared;
    const mk = (vert, frag, strength, extra = {}) => new THREE.ShaderMaterial({
      uniforms: { ...shared, uStrength: { value: strength }, ...extra },
      vertexShader: vert, fragmentShader: frag,
      side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      toneMapped: false, fog: false,
    });
    const sphere = new THREE.IcosahedronGeometry(1, 1);
    const cone = new THREE.ConeGeometry(1, 1, 16, 1, false); cone.translate(0, -0.5, 0); cone.rotateX(-Math.PI / 2); // ponta na origem, base em z = 1
    const cube = new THREE.BoxGeometry(1, 1, 1); cube.translate(0.5, 0.5, 0.5);
    this.points = instanced(sphere, [['iA', 4], ['iB', 4]], VOL_CAP.point);
    this.spots = instanced(cone, [['iA', 4], ['iB', 4], ['iC', 4]], VOL_CAP.spot);
    this.shafts = instanced(cube, [['iA', 4], ['iB', 4], ['iC', 4], ['iD', 4], ['iE', 4]], VOL_CAP.shaft);
    this.pointMat = mk(POINT_VERT, POINT_FRAG, 1);
    this.spotMat = mk(SPOT_VERT, SPOT_FRAG, 1);
    this.shaftMat = mk(SHAFT_VERT, SHAFT_FRAG, 1, { uSunShadow: { value: this._dummyRT.depthTexture }, uSunMatrix: { value: new THREE.Matrix4() }, uUseShadow: { value: 0 }, uShadowBias: { value: -0.0015 } });
    for (const [o, m] of [[this.points, this.pointMat], [this.spots, this.spotMat], [this.shafts, this.shaftMat]]) {
      o.mesh = new THREE.Mesh(o.g, m);
      o.mesh.frustumCulled = false;
      o.mesh.matrixAutoUpdate = false;
      o.mesh.visible = false;
      this.scene.add(o.mesh);
    }
    this.counts = { point: 0, spot: 0, shaft: 0 };
    // V5 (1): os volumes são calculados em MEIA resolução (luz no ar é suave) e somados à imagem cheia num passe só
    this.scale = 0.5;
    this.lowRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.compose = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tVol: { value: this.lowRT.texture } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D tVol; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tVol, vUv).rgb, 1.0); }',
      depthTest: false, depthWrite: false, transparent: true, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this._cc = new THREE.Color();
    this._warmed = false; // compila no 1º quadro do passe (com os patches de material do app já instalados)
  }

  /**
   * Compila os 3 programas já (no alvo HDR) — ligar o efeito não trava o jogo depois.
   * V7-P2: compileAsync (KHR_parallel_shader_compile) em vez de compile síncrono: o driver compila em paralelo e o
   * quadro não espera. Devolve a promessa do fim; postfx só liga o passe depois dela (nada de programa no meio do jogo).
   */
  prepare() {
    if (this._warmed) return this._ready || Promise.resolve();
    this._warmed = true;
    const r = this.renderer, prev = r.getRenderTarget(), ps = [];
    let rt = null;
    try {
      r.setRenderTarget(this._dummyRT); r.clear(); // inicializa o mapa de sombra vazio
      rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      r.setRenderTarget(rt);
      for (const o of [this.points, this.spots, this.shafts]) { o.mesh.visible = true; o.g.instanceCount = 1; }
      ps.push(r.compileAsync(this.scene, this.camera));
      for (const o of [this.points, this.spots, this.shafts]) { o.mesh.visible = false; o.g.instanceCount = 0; }
      // mesma geometria do FullScreenQuad (triângulo sem normais): a chave do programa depende disso
      const s2 = new THREE.Scene(); s2.add(new THREE.Mesh(this.compose._mesh.geometry, this.compose.material));
      ps.push(r.compileAsync(s2, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)));
    } catch (e) { console.warn('[volumétrica] pré-compilação', e); }
    finally { r.setRenderTarget(prev); }
    const old = rt;
    this._ready = Promise.all(ps).catch(() => { }).then(() => old?.dispose());
    return this._ready;
  }

  get active() { return (this.counts.point + this.counts.spot + this.counts.shaft) > 0; }

  /** Escreve a lista do quadro. list: { points:[{p,r,c:[r,g,b]}], spots:[{p,d,h,cos,pen,c}], shafts:[{o,u,v,w,c}] } */
  setCounts(nP, nS, nW) {
    this.counts.point = nP; this.counts.spot = nS; this.counts.shaft = nW;
    for (const [o, n] of [[this.points, nP], [this.spots, nS], [this.shafts, nW]]) {
      o.g.instanceCount = n;
      o.mesh.visible = n > 0;
      if (n > 0) for (const a of Object.values(o.arr)) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    }
  }

  /** Sombra do sol para os feixes da janela (null = sem sombra: feixe inteiro). */
  setSun(light) {
    const u = this.shaftMat.uniforms;
    const tex = light?.castShadow ? light.shadow?.map?.depthTexture : null;
    if (tex && tex.compareFunction != null && this.renderer.shadowMap.enabled && !this.noShadow) {
      u.uSunShadow.value = tex; u.uUseShadow.value = 1; u.uSunMatrix.value.copy(light.shadow.matrix);
    } else { u.uSunShadow.value = this._dummyRT.depthTexture; u.uUseShadow.value = 0; }
  }

  setStrength(points, spots, shafts) {
    this.pointMat.uniforms.uStrength.value = points;
    this.spotMat.uniforms.uStrength.value = spots;
    this.shaftMat.uniforms.uStrength.value = shafts;
  }

  setSize(w, h) {
    const lw = Math.max(1, Math.round(w * this.scale)), lh = Math.max(1, Math.round(h * this.scale));
    this.lowRT.setSize(lw, lh);
    this.shared.uRes.value.set(lw, lh);
  }

  render(renderer, writeBuffer, readBuffer) {
    // pré-aquecimento: postfx chama prepare() ao criar o passe (o app já instalou o onBeforeCompile global quando
    // os ajustes são aplicados; antes, no construtor, a chave do programa mudaria). Este fallback só roda se ninguém chamou.
    if (!this._warmed) this.prepare();
    if (!this.active || !this.shared.tDepth.value) return;
    this.shared.uProjInv.value.copy(this.camera.projectionMatrixInverse);
    const auto = renderer.autoClear, cc = renderer.getClearColor(this._cc), ca = renderer.getClearAlpha();
    renderer.autoClear = false;
    try {
      renderer.setRenderTarget(this.lowRT);
      renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false);
      renderer.render(this.scene, this.camera);
      renderer.setRenderTarget(readBuffer);
      this.compose.render(renderer);
    } finally { renderer.autoClear = auto; renderer.setClearColor(cc, ca); }
  }

  dispose() {
    for (const o of [this.points, this.spots, this.shafts]) o.g.dispose();
    this.pointMat.dispose(); this.spotMat.dispose(); this.shaftMat.dispose();
    this._dummyRT.dispose(); this.lowRT.dispose(); this.compose.material.dispose(); this.compose.dispose();
  }
}

// ---------------------------------------------------------------------------------------------- profundidade de campo
const DOF_COMMON = /* glsl */`
uniform sampler2D tDepth; uniform sampler2D tFocus; uniform mat4 uProjInv;
uniform float uMaxCoc; uniform float uRange;
float viewDist(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  if (d >= 0.999999) return 1e5;
  vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return length(v.xyz / v.w);
}
// CdC com sinal (px da meia resolução): + longe, − perto; faixa nítida em volta do foco
float coc(float z) {
  float f = max(texture2D(tFocus, vec2(0.5)).x, 0.3);
  float band = f * uRange + 0.25;
  float dz = z - f;
  float k = sign(dz) * max(abs(dz) - band, 0.0) / max(z, 0.1);
  return clamp(k * 4.0, -1.0, 1.0) * uMaxCoc;
}`;

const FOCUS_FRAG = /* glsl */`
uniform sampler2D tDepth; uniform sampler2D tPrev; uniform mat4 uProjInv;
uniform float uMode; uniform float uTarget; uniform float uK;
varying vec2 vUv;
float viewDist(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  if (d >= 0.999999) return 400.0;
  vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return length(v.xyz / v.w);
}
void main() {
  float want = uTarget;
  if (uMode > 0.5) { // centro da tela: o mais perto de 5 pontos (o que está "na mira")
    want = viewDist(vec2(0.5));
    want = min(want, viewDist(vec2(0.5 + 0.03, 0.5)));
    want = min(want, viewDist(vec2(0.5 - 0.03, 0.5)));
    want = min(want, viewDist(vec2(0.5, 0.5 + 0.04)));
    want = min(want, viewDist(vec2(0.5, 0.5 - 0.04)));
  }
  float prev = texture2D(tPrev, vec2(0.5)).x;
  if (prev <= 0.0 || prev != prev) prev = want;
  // transição suave em escala logarítmica (de 2 m para 40 m não "pula")
  float f = exp(mix(log(max(prev, 0.1)), log(max(want, 0.1)), uK));
  gl_FragColor = vec4(f, 0.0, 0.0, 1.0);
}`;

const PREFILTER_FRAG = /* glsl */`
uniform sampler2D tColor; uniform vec2 uTexel;
varying vec2 vUv;
${DOF_COMMON}
void main() {
  // 4 amostras da resolução cheia: cor média + o CdC de quem está mais perto (a frente "vaza" por cima)
  vec2 o = uTexel * 0.5;
  vec2 u0 = vUv + vec2(-o.x, -o.y), u1 = vUv + vec2(o.x, -o.y), u2 = vUv + vec2(-o.x, o.y), u3 = vUv + vec2(o.x, o.y);
  vec3 c = (texture2D(tColor, u0).rgb + texture2D(tColor, u1).rgb + texture2D(tColor, u2).rgb + texture2D(tColor, u3).rgb) * 0.25;
  float z = min(min(viewDist(u0), viewDist(u1)), min(viewDist(u2), viewDist(u3)));
  float zf = max(max(viewDist(u0), viewDist(u1)), max(viewDist(u2), viewDist(u3)));
  float cn = coc(z), cf = coc(zf);
  float cc = cn < 0.0 ? cn : cf;
  c = min(c, vec3(64.0)); // picos não viram discos gigantes
  gl_FragColor = vec4(c, cc);
}`;

const BOKEH_FRAG = /* glsl */`
uniform sampler2D tHalf; uniform vec2 uTexel; uniform float uMaxCoc;
varying vec2 vUv;
void main() {
  vec4 center = texture2D(tHalf, vUv);
  float cs = abs(center.a);
  vec3 acc = center.rgb; float tot = 1.0;
  float near = max(-center.a, 0.0);
  const float GA = 2.39996323;
  for (int i = 1; i < 32; i++) {
    float fi = float(i);
    float r = sqrt(fi / 31.0) * uMaxCoc;
    vec2 off = vec2(cos(fi * GA), sin(fi * GA)) * r;
    vec4 s = texture2D(tHalf, vUv + off * uTexel);
    float ss = abs(s.a);
    // fundo não vaza sobre a frente nítida: atrás do centro conta só até o CdC do centro
    if (s.a > center.a) ss = min(ss, cs * 2.0);
    float m = smoothstep(r - 1.0, r + 1.0, ss);
    acc += mix(acc / tot, s.rgb, m);
    tot += 1.0;
    near = max(near, max(-s.a, 0.0) * smoothstep(r - 1.0, r + 1.0, -s.a));
  }
  gl_FragColor = vec4(acc / tot, near);
}`;

const COMPOSE_FRAG = /* glsl */`
uniform sampler2D tColor; uniform sampler2D tBlur; uniform float uScale; uniform float uMix;
varying vec2 vUv;
${DOF_COMMON}
void main() {
  vec4 sharp = texture2D(tColor, vUv);
  vec4 bl = texture2D(tBlur, vUv);
  float c = abs(coc(viewDist(vUv))) * uScale;           // px da resolução cheia
  float k = max(smoothstep(0.6, 2.2, c), smoothstep(0.4, 1.6, bl.a * uScale)); // frente desfocada cobre o fundo
  k *= uMix; // V6 (17): intensidade baixa mistura pouco da imagem em meia resolução (ela já é macia por si)
  gl_FragColor = vec4(mix(sharp.rgb, bl.rgb, k), sharp.a);
}`;

const QUAD_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

export class DoFPass extends Pass {
  constructor(renderer, camera) {
    super();
    this.renderer = renderer;
    this.camera = camera;
    this.needsSwap = true;
    const opts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.half = new THREE.WebGLRenderTarget(1, 1, opts);
    this.blur = new THREE.WebGLRenderTarget(1, 1, opts);
    const fo = { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.focusRT = [new THREE.WebGLRenderTarget(1, 1, fo), new THREE.WebGLRenderTarget(1, 1, fo)];
    this.fi = 0;
    const common = { tDepth: { value: null }, tFocus: { value: null }, uProjInv: { value: new THREE.Matrix4() }, uMaxCoc: { value: 8 }, uRange: { value: 0.35 } };
    this.common = common;
    const sm = (frag, u) => new THREE.ShaderMaterial({ uniforms: { ...common, ...u }, vertexShader: QUAD_VERT, fragmentShader: frag, depthTest: false, depthWrite: false, toneMapped: false });
    this.focusMat = sm(FOCUS_FRAG, { tPrev: { value: null }, uMode: { value: 1 }, uTarget: { value: 8 }, uK: { value: 0.1 } });
    this.preMat = sm(PREFILTER_FRAG, { tColor: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.bokehMat = sm(BOKEH_FRAG, { tHalf: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.compMat = sm(COMPOSE_FRAG, { tColor: { value: null }, tBlur: { value: null }, uScale: { value: 2 }, uMix: { value: 1 } });
    this.quad = new FullScreenQuad(null);
    this.focus = { mode: 1, target: 8, k: 0.1 };
    this._warmed = false;
  }

  /** V7-P2: compileAsync (em paralelo, sem travar o quadro); postfx liga o passe quando a promessa termina. */
  prepare() {
    if (this._warmed) return this._ready || Promise.resolve();
    this._warmed = true;
    const r = this.renderer, prev = r.getRenderTarget(), ps = [];
    try {
      const s = new THREE.Scene(), g = this.quad._mesh.geometry; // geometria do FullScreenQuad (sem normais)
      for (const m of [this.focusMat, this.preMat, this.bokehMat, this.compMat]) s.add(new THREE.Mesh(g, m));
      r.setRenderTarget(this.half);
      ps.push(r.compileAsync(s, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)));
      for (const t of this.focusRT) { r.setRenderTarget(t); r.setClearColor(0x000000, 0); r.clear(); }
    } catch (e) { console.warn('[dof] pré-compilação', e); }
    finally { r.setRenderTarget(prev); }
    this._ready = Promise.all(ps).catch(() => { });
    return this._ready;
  }

  /** strength 0..1 (abertura), range 0..1 (faixa nítida em volta do foco). */
  setParams(strength, range) {
    // V6 (17): 15% era 1,5 px de meia resolução com mistura total — o fundo inteiro virava a imagem borrada (nitidez
    // medida 21% da original). Agora o raio cresce em s^1,5 e a mistura com a imagem em meia resolução sobe aos poucos
    // até 80%: 15% leve, 45% (padrão) moderado, 100% forte (tools/qa/tests/v6_dof.mjs).
    const s = Math.min(1, Math.max(0, strength));
    this.common.uMaxCoc.value = Math.max(0.05, 12 * s ** 1.5);
    const t = Math.min(1, s / 0.8);
    this.compMat.uniforms.uMix.value = t * t * (3 - 2 * t);
    this.common.uRange.value = 0.05 + 0.6 * Math.min(1, Math.max(0, range));
  }

  /** Foco: mode 0 = distância dada (token seguido), 1 = centro da tela. k = fração por quadro (já com dt). */
  setFocus(mode, target, k) { this.focus.mode = mode; this.focus.target = target; this.focus.k = k; }

  setSize(w, h) {
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    this.half.setSize(hw, hh); this.blur.setSize(hw, hh);
    this.preMat.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.bokehMat.uniforms.uTexel.value.set(1 / hw, 1 / hh);
    this.compMat.uniforms.uScale.value = w / hw;
  }

  render(renderer, writeBuffer, readBuffer) {
    const c = this.common;
    if (!this._warmed) this.prepare();
    if (!c.tDepth.value) return;
    c.uProjInv.value.copy(this.camera.projectionMatrixInverse);
    // 1) foco (1×1 que se realimenta)
    const a = this.focusRT[this.fi], b = this.focusRT[1 - this.fi];
    const fu = this.focusMat.uniforms;
    fu.tPrev.value = a.texture; fu.uMode.value = this.focus.mode; fu.uTarget.value = this.focus.target; fu.uK.value = this.focus.k;
    this.quad.material = this.focusMat; renderer.setRenderTarget(b); this.quad.render(renderer);
    this.fi = 1 - this.fi;
    c.tFocus.value = b.texture;
    // 2) meia resolução: cor + CdC
    this.preMat.uniforms.tColor.value = readBuffer.texture;
    this.quad.material = this.preMat; renderer.setRenderTarget(this.half); this.quad.render(renderer);
    // 3) bokeh
    this.bokehMat.uniforms.tHalf.value = this.half.texture;
    this.quad.material = this.bokehMat; renderer.setRenderTarget(this.blur); this.quad.render(renderer);
    // 4) composição
    this.compMat.uniforms.tColor.value = readBuffer.texture; this.compMat.uniforms.tBlur.value = this.blur.texture;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.half.dispose(); this.blur.dispose(); for (const t of this.focusRT) t.dispose();
    for (const m of [this.focusMat, this.preMat, this.bokehMat, this.compMat]) m.dispose();
    this.quad.dispose();
  }
}
