// Pipeline de pós-processamento: cena HDR (MSAA + profundidade) → GTAO → SSR (opcional) →
// Atmosfera (névoa volumétrica de altura + névoa de guerra + modos de visão) → Bloom → Vinheta → ACES/sRGB.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SSRPass } from 'three/addons/postprocessing/SSRPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GradeShader, resolveGrade, setToon, applyScreenFx, SCREEN_FX } from './grading.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { VolumetricPass, DoFPass } from './lightVolumes.js';

/** Renderiza a cena num alvo HDR com MSAA e textura de profundidade, depois copia para o composer. */
class ScenePass extends Pass {
  constructor(scene, camera, samples = 4) {
    super();
    this.scene = scene;
    this.camera = camera;
    const depthTexture = new THREE.DepthTexture(1, 1);
    depthTexture.type = THREE.UnsignedIntType;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthTexture, depthBuffer: true });
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial(CopyShader));
    this.needsSwap = true;
    this.clearColor = new THREE.Color(0x000000);
  }
  get depthTexture() { return this.rt.depthTexture; }
  setSize(w, h) { this.rt.setSize(w, h); }
  setSamples(n) { this.rt.samples = n; this.rt.dispose(); }
  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    this.copy.material.uniforms.tDiffuse.value = this.rt.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.copy.render(renderer);
  }
  dispose() { this.rt.dispose(); this.copy.dispose(); }
}

/**
 * Teto do HDR da cena (cor linear), aplicado antes do bloom e na cor lida pelo SSR. Reflexos especulares do sol em
 * vidro/verniz chegavam a ~900 e, com luz encostada em folhas/lataria, ao limite do half-float (65504; em alguns
 * drivers Inf/NaN): o bloom fazia uma "bola" da cor da superfície (verde nas folhas, rosa no verniz vermelho) do
 * tamanho de meia tela, que piscava com o vento. Até HDR_KNEE nada muda (emissivos ≤ ~9); acima, comprime suave até
 * HDR_MAX mantendo o tom (disco do sol 16 → ~11). NaN e negativos viram 0.
 */
export const HDR_KNEE = 6, HDR_MAX = 12;
const HDR_SAFE_GLSL = /* glsl */`
  vec3 vttHdrSafe(vec3 c) {
    c = min(max(c, vec3(0.0)), vec3(60000.0));
    c = mix(c, vec3(0.0), vec3(isnan(c)));
    float m = max(max(c.r, c.g), max(c.b, 1e-4));
    float r = ${(HDR_MAX - HDR_KNEE).toFixed(1)};
    float k = m <= ${HDR_KNEE.toFixed(1)} ? m : ${HDR_KNEE.toFixed(1)} + r * (1.0 - exp((${HDR_KNEE.toFixed(1)} - m) / r));
    return c * (k / m);
  }
`;

/**
 * Mistura do AO com máscara de profundidade: o g-buffer do GTAO não tem os billboards dos tokens nem efeitos
 * (noAO), então o AO das quinas/caixas ATRÁS de um token era multiplicado por cima dele (contornos pretos
 * "atravessando", token parecendo transparente). Onde a profundidade da cena está na frente da do g-buffer,
 * o pixel é de algo fora do AO → sem escurecer.
 */
const AOBlendMaskedShader = {
  uniforms: {
    tDiffuse: { value: null }, intensity: { value: 1 },
    tAODepth: { value: null }, tSceneDepth: { value: null }, useMask: { value: 0 },
    cameraNear: { value: 0.1 }, cameraFar: { value: 1000 }, depthTol: { value: 2e-5 },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
    #include <packing>
    uniform float intensity; uniform sampler2D tDiffuse; uniform sampler2D tAODepth; uniform sampler2D tSceneDepth;
    uniform float useMask; uniform float cameraNear; uniform float cameraFar; uniform float depthTol;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      texel.rgb = mix(texel.rgb, vec3(1.0), vec3(isnan(texel.rgb))); // AO inválido (normal degenerada) = sem oclusão
      float k = intensity;
      if (useMask > 0.5) {
        float zs = -perspectiveDepthToViewZ(texture2D(tSceneDepth, vUv).x, cameraNear, cameraFar);
        float za = -perspectiveDepthToViewZ(texture2D(tAODepth, vUv).x, cameraNear, cameraFar);
        // folga: 4 cm + precisão da profundidade (16 bits no alvo do SSR: cresce com z²)
        float tol = 0.04 + zs * zs * depthTol;
        k *= 1.0 - smoothstep(tol, tol * 2.0, za - zs);
      }
      gl_FragColor = vec4(mix(vec3(1.0), clamp(texel.rgb, 0.0, 1.0), k), texel.a);
    }`,
};

/** GTAO que ignora billboards, partículas, água e gizmos (userData.noAO) — e não escurece o que ficou fora dele. */
class VTTGTAOPass extends GTAOPass {
  constructor(...args) {
    super(...args);
    const b = this.blendMaterial;
    this.blendMaterial = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(AOBlendMaskedShader.uniforms),
      vertexShader: AOBlendMaskedShader.vertexShader, fragmentShader: AOBlendMaskedShader.fragmentShader,
      transparent: true, depthTest: false, depthWrite: false,
      blending: b.blending, blendSrc: b.blendSrc, blendDst: b.blendDst, blendEquation: b.blendEquation,
      blendSrcAlpha: b.blendSrcAlpha, blendDstAlpha: b.blendDstAlpha, blendEquationAlpha: b.blendEquationAlpha,
    });
    b.dispose();
    this.blendMaterial.uniforms.tAODepth.value = this.depthTexture;
  }
  /** Profundidade da cena deste quadro (do ScenePass ou do SSR; `coarse` = 16 bits). */
  setSceneDepth(tex, coarse) {
    const u = this.blendMaterial.uniforms;
    u.tSceneDepth.value = tex || null;
    u.useMask.value = tex ? 1 : 0;
    u.depthTol.value = coarse ? 3e-4 : 2e-5;
    u.cameraNear.value = this.camera.near;
    u.cameraFar.value = this.camera.far;
  }
  _overrideVisibility() {
    const cache = this._visibilityCache;
    this.scene.traverse(o => {
      if (o.visible && (o.isPoints || o.isLine || o.isLine2 || o.isSprite || o.userData.noAO)) {
        o.visible = false;
        cache.push(o);
      }
    });
  }
  /** g-buffer (normais + profundidade SEM água/partículas) — também serve de profundidade para a água. */
  renderGBuffer(renderer) {
    this._overrideVisibility();
    try { this._renderOverride(renderer, this.normalMaterial, this.normalRenderTarget, 0x7777ff, 1.0); }
    finally { this._restoreVisibility(); this.scene.overrideMaterial = null; }
  }
  render(renderer, writeBuffer, readBuffer, dt, mask) {
    // um erro no meio não pode deixar a cena escondida ou com o material de normais
    try { super.render(renderer, writeBuffer, readBuffer, dt, mask); }
    finally { if (this._visibilityCache.length) this._restoreVisibility(); if (this.scene.overrideMaterial === this.normalMaterial) this.scene.overrideMaterial = null; }
  }
}

/**
 * Normais do g-buffer do SSR com o recorte por alfa do material original (`object._ssrSrc`): só para os poucos
 * billboards com recorte (tokens), desenhados à parte. O resto da cena continua com o MeshNormalMaterial — um
 * `discard` no material de todos desligava o early-Z e custava ~2 ms de GPU numa cidade.
 */
function alphaNormalMaterial() {
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const m = new THREE.ShaderMaterial({
    uniforms: { uAlphaMap: { value: white }, uAlphaTest: { value: 0 }, uAlphaUv: { value: new THREE.Matrix3() } },
    vertexShader: /* glsl */`
      #include <common>
      #include <batching_pars_vertex>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      #include <clipping_planes_pars_vertex>
      uniform mat3 uAlphaUv;
      varying vec3 vSsrN;
      varying vec2 vSsrUv;
      void main() {
        vSsrUv = (uAlphaUv * vec3(uv, 1.0)).xy;
        #include <batching_vertex>
        #include <beginnormal_vertex>
        #include <morphinstance_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        vSsrN = normalize(transformedNormal);
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        #include <logdepthbuf_vertex>
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uAlphaMap; uniform float uAlphaTest;
      varying vec3 vSsrN; varying vec2 vSsrUv;
      #include <logdepthbuf_pars_fragment>
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        #include <logdepthbuf_fragment>
        if (uAlphaTest > 0.0 && texture2D(uAlphaMap, vSsrUv).a < uAlphaTest) discard;
        gl_FragColor = vec4(normalize(vSsrN) * 0.5 + 0.5, 1.0);
      }`,
    blending: THREE.NoBlending,
  });
  const u = m.uniforms;
  m.onBeforeRender = (renderer, scene, camera, geometry, object) => {
    const src = object._ssrSrc;
    const map = src && src.alphaTest > 0 ? src.map : null;
    const at = map ? src.alphaTest : 0;
    let dirty = false;
    if (map) {
      if (map.matrixAutoUpdate) map.updateMatrix();
      if (u.uAlphaMap.value !== map) { u.uAlphaMap.value = map; dirty = true; }
      if (!u.uAlphaUv.value.equals(map.matrix)) { u.uAlphaUv.value.copy(map.matrix); dirty = true; }
    }
    if (u.uAlphaTest.value !== at) { u.uAlphaTest.value = at; dirty = true; }
    if (dirty) m.uniformsNeedUpdate = true;
  };
  return m;
}

/**
 * SSR com a troca de materiais à prova de erro. O passe de "metalness" do three troca `child.material` de TODO
 * objeto visível e só desfaz depois do render: se qualquer onBeforeRender lançasse erro (a água lia
 * `this.material.uniforms`), a cena inteira ficava presa com o material do SSR e tudo quebrava a cada quadro
 * (o navegador do mestre, em qualidade ultra, travava ao olhar para a água). Aqui a lista de trocas é guardada e
 * desfeita num `finally`; os selecionados viram um Set (antes: `includes` num array para cada objeto).
 */
class VTTSSRPass extends SSRPass {
  constructor(opts) {
    super(opts);
    // a cor refletida vem do alvo HDR: limitada (um pico especular de ~900 virava um borrão no reflexo)
    const fs = this.ssrMaterial.fragmentShader;
    const rs = fs.replace('void main(){', HDR_SAFE_GLSL + '\nvoid main(){')
      .replace('vec4 reflectColor=texture2D(tDiffuse,uv);', 'vec4 reflectColor=texture2D(tDiffuse,uv); reflectColor.rgb=vttHdrSafe(reflectColor.rgb);');
    if (rs !== fs) { this.ssrMaterial.fragmentShader = rs; this.ssrMaterial.needsUpdate = true; }
    // normais com recorte por alfa (billboards dos tokens): sem isso o retângulo inteiro da imagem entrava
    // no g-buffer do SSR e aparecia um "quadrado" em volta do token no reflexo
    this._alphaNormal = alphaNormalMaterial();
    this._alphaOff = new WeakMap();
    this._skip = []; this._alpha = []; this._hid = [];
    this._ghosts = Object.assign(new THREE.Group(), { matrixWorldAutoUpdate: false });
    this._warmAlpha(opts.renderer, opts.camera);
  }
  /** Metal "desligado" com o recorte por alfa do material original (cópia por material, mesmo programa). */
  _alphaOffFor(src) {
    let a = this._alphaOff.get(src);
    if (!a) { a = new THREE.MeshBasicMaterial({ color: 0x000000, side: src.side, map: src.map, alphaTest: src.alphaTest }); this._alphaOff.set(src, a); }
    if (a.map !== src.map) a.map = src.map;
    a.alphaTest = src.alphaTest;
    return a;
  }
  /** Compila já (no alvo certo) as variantes novas: normais com alfa e metal com alfa — sem travada no 1º reflexo. */
  _warmAlpha(renderer, camera) {
    try {
      const s = new THREE.Scene(), g = new THREE.PlaneGeometry(1, 1);
      const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); tex.needsUpdate = true;
      const src = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
      const a = new THREE.Mesh(g, this._alphaNormal), b = new THREE.Mesh(g, this._alphaOffFor(src));
      s.add(a, b);
      const prev = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(this.normalRenderTarget); s.remove(b); renderer.compile(s, camera);
        renderer.setRenderTarget(this.metalnessRenderTarget); s.remove(a); s.add(b); renderer.compile(s, camera);
      } finally { renderer.setRenderTarget(prev); }
    } catch (e) { console.warn('[ssr] pré-compilação', e); }
  }
  _renderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha) {
    // fora do passe de normais: partículas/efeitos (sem normais; com o material de substituição viravam um quadrado
    // de 1 m na origem do mapa), sprites e linhas; e os billboards com recorte, desenhados depois com o alfa deles.
    // Listas colhidas no passe de metal do quadro anterior (sem varrer a cena mais uma vez)
    const normals = overrideMaterial === this.normalMaterial;
    const hidden = this._hid, cut = this._ghosts.children;
    if (normals) {
      for (const o of this._skip) if (o.visible) { o.visible = false; hidden.push(o); }
      for (const o of this._alpha) if (o.visible && o.parent) { o.visible = false; hidden.push(o); const p = Object.create(o); p._ssrSrc = o.material; p.material = this._alphaNormal; p.visible = true; p.children = []; cut.push(p); }
    }
    try {
      super._renderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha);
      if (cut.length) {
        // "fantasmas" (mesma geometria e matrizes) num grupo próprio, sobre a profundidade do passe de normais
        const auto = renderer.autoClear;
        renderer.setRenderTarget(renderTarget);
        renderer.autoClear = false;
        try { renderer.render(this._ghosts, this.camera); } finally { renderer.autoClear = auto; }
      }
    } finally {
      for (const o of hidden) o.visible = true;
      hidden.length = 0; cut.length = 0;
      if (this.scene.overrideMaterial === overrideMaterial) this.scene.overrideMaterial = null;
    }
  }
  /** Map objeto → 1 (fora do g-buffer: partícula, sprite, linha, sem normais, noDepth) | 2 (malha com recorte por alfa). */
  _classify() {
    const map = new Map();
    this.scene.traverse(o => {
      const m = o.material;
      if (!m) return;
      if (!o.isMesh || o.userData.noDepth || !o.geometry?.attributes?.normal) map.set(o, 1);
      else if (m.alphaTest > 0 && m.map && !o.isInstancedMesh && !o.isSkinnedMesh && !o.isBatchedMesh) map.set(o, 2);
    });
    return map;
  }
  _renderMetalness(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha) {
    this.originalClearColor.copy(renderer.getClearColor(this.tempColor));
    const originalClearAlpha = renderer.getClearAlpha(this.tempColor);
    const originalAutoClear = renderer.autoClear;
    const originalBackground = this.scene.background;
    const originalFog = this.scene.fog;
    renderer.setRenderTarget(renderTarget);
    renderer.autoClear = false;
    this.scene.background = null;
    this.scene.fog = null;
    clearColor = overrideMaterial.clearColor || clearColor;
    clearAlpha = overrideMaterial.clearAlpha || clearAlpha;
    if (clearColor !== undefined && clearColor !== null) {
      renderer.setClearColor(clearColor);
      renderer.setClearAlpha(clearAlpha || 0.0);
      renderer.clear();
    }
    const sel = new Set(this._selects || []);
    const swapped = [], skip = this._skip, alpha = this._alpha;
    skip.length = 0; alpha.length = 0;
    const none = (this._noneMat ||= new THREE.MeshBasicMaterial({ visible: false }));
    // quem fica fora (1) ou tem recorte por alfa (2): reclassificado a cada 15 quadros — conferir tudo isso objeto a
    // objeto em todo quadro custava ~0,4 ms de CPU numa cidade (objeto novo usa o caminho antigo por < 0,3 s)
    if (!this._spec || ++this._specAge > 15) { this._specAge = 0; this._spec = this._classify(); }
    const spec = this._spec;
    this.scene.traverseVisible(child => {
      const m = child.material;
      if (!m) return;
      swapped.push(child, m);
      if (sel.has(child)) { child.material = this.metalnessOnMaterial; return; }
      const k = spec.get(child);
      if (k === 1) { skip.push(child); child.material = none; }
      // billboard com recorte (token): só a parte opaca tapa o metal do que está atrás
      else if (k === 2 && m.alphaTest > 0 && m.map) { alpha.push(child); child.material = this._alphaOffFor(m); }
      else child.material = this.metalnessOffMaterial;
    });
    try {
      renderer.render(this.scene, this.camera);
    } finally {
      for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1];
      renderer.autoClear = originalAutoClear;
      renderer.setClearColor(this.originalClearColor);
      renderer.setClearAlpha(originalClearAlpha);
      this.scene.background = originalBackground;
      this.scene.fog = originalFog;
    }
  }
}

const AtmosphereShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    projInv: { value: new THREE.Matrix4() },
    camWorld: { value: new THREE.Matrix4() },
    cameraPos: { value: new THREE.Vector3() },
    time: { value: 0 },
    // névoa volumétrica de altura
    fogEnabled: { value: 0 },
    fogColor: { value: new THREE.Color(0.6, 0.65, 0.7) },
    fogDensity: { value: 0.03 },
    fogHeight: { value: 2.5 },
    fogFalloff: { value: 0.6 },
    fogNoise: { value: 0.5 },
    fogLight: { value: new THREE.Color(1, 1, 1) },
    // névoa de guerra
    fowEnabled: { value: 0 },
    fowGM: { value: 0 },
    tVision: { value: null },
    tLight: { value: null },
    tExplored: { value: null },
    tHeat: { value: null },
    heatEnabled: { value: 0 },
    boundsMin: { value: new THREE.Vector2(-50, -50) },
    boundsSize: { value: 100 },
    globalLight: { value: 1 },
    exploredBrightness: { value: 0.28 },
    // contorno (cel-shading)
    outline: { value: 0 },
    outlineColor: { value: new THREE.Color(0.06, 0.05, 0.08) },
    resolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform mat4 projInv; uniform mat4 camWorld; uniform vec3 cameraPos; uniform float time;
    uniform float fogEnabled; uniform vec3 fogColor; uniform float fogDensity; uniform float fogHeight;
    uniform float fogFalloff; uniform float fogNoise; uniform vec3 fogLight;
    uniform float fowEnabled; uniform float fowGM;
    uniform sampler2D tVision; uniform sampler2D tLight; uniform sampler2D tExplored; uniform sampler2D tHeat;
    uniform float heatEnabled; uniform vec2 boundsMin; uniform float boundsSize; uniform float globalLight;
    uniform float exploredBrightness;
    uniform float outline; uniform vec3 outlineColor; uniform vec2 resolution;
    varying vec2 vUv;
    ${HDR_SAFE_GLSL}
    float viewZ(vec2 uv) {
      float d = texture2D(tDepth, uv).x;
      vec4 v = projInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      return -v.z / v.w;
    }

    float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 x) {
      vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    vec3 thermal(float t) {
      t = clamp(t, 0.0, 1.0);
      vec3 c = mix(vec3(0.02, 0.0, 0.18), vec3(0.45, 0.0, 0.6), smoothstep(0.0, 0.3, t));
      c = mix(c, vec3(0.95, 0.15, 0.1), smoothstep(0.25, 0.55, t));
      c = mix(c, vec3(1.0, 0.85, 0.1), smoothstep(0.5, 0.8, t));
      return mix(c, vec3(1.0), smoothstep(0.8, 1.0, t));
    }
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      // 1º passe depois da cena (antes do bloom): picos especulares limitados e NaN/Inf zerados
      vec3 col = vttHdrSafe(base.rgb);
      float depth = texture2D(tDepth, vUv).x;
      vec4 clip = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec4 view = projInv * clip; view /= view.w;
      vec3 world = (camWorld * vec4(view.xyz, 1.0)).xyz;
      bool sky = depth >= 0.999999;
      if (sky) world = cameraPos + normalize(world - cameraPos) * 500.0;

      // --- contornos (cel-shading): silhuetas (salto de profundidade) e vincos (laplaciano)
      if (outline > 0.001 && !sky) {
        vec2 px = 1.0 / resolution;
        float zc = -view.z;
        float zl = viewZ(vUv - vec2(px.x, 0.0)), zr = viewZ(vUv + vec2(px.x, 0.0));
        float zd = viewZ(vUv - vec2(0.0, px.y)), zu = viewZ(vUv + vec2(0.0, px.y));
        float sil = max(max(zl, zr), max(zd, zu)) - zc;
        float lap = abs(zl + zr - 2.0 * zc) + abs(zu + zd - 2.0 * zc);
        float e1 = smoothstep(0.045, 0.09, sil / max(zc, 0.5));
        float e2 = smoothstep(0.012, 0.03, lap / max(zc, 0.5));
        float edge = max(e1, e2 * 0.7) * (1.0 - smoothstep(60.0, 140.0, zc));
        if (isnan(edge) || isinf(edge)) edge = 0.0;
        col = max(mix(col, outlineColor * (0.3 + 0.2 * col), clamp(edge * outline, 0.0, 0.9)), vec3(0.0));
      }

      // --- névoa de altura (integral analítica de densidade exponencial ao longo do raio)
      if (fogEnabled > 0.5) {
        vec3 rd = world - cameraPos;
        float dist = length(rd);
        float k = max(fogFalloff, 0.001);
        float h0 = cameraPos.y - fogHeight;
        float dy = rd.y;
        float integral;
        if (abs(dy) < 0.001) integral = exp(-k * h0) * dist;
        else integral = (exp(-k * h0) - exp(-k * (h0 + dy))) / (k * dy) * dist;
        float n = mix(1.0, noise(world * 0.25 + vec3(time * 0.15, 0.0, time * 0.08)) * 1.6, fogNoise);
        float amount = 1.0 - exp(-fogDensity * max(integral, 0.0) * n);
        if (sky) amount *= 0.6;
        col = mix(col, fogColor * fogLight, clamp(amount, 0.0, 1.0));
      }

      // --- névoa de guerra e modos de visão
      if (fowEnabled > 0.5 && !sky) {
        vec3 toCam = cameraPos - world;
        vec2 off = normalize(vec2(toCam.x, toCam.z) + 1e-5) * 0.12;
        vec2 muv = (world.xz + off - boundsMin) / boundsSize;
        float inside = step(0.0, muv.x) * step(0.0, muv.y) * step(muv.x, 1.0) * step(muv.y, 1.0);
        vec4 vis = texture2D(tVision, muv) * inside;
        float light = clamp(texture2D(tLight, muv).r + globalLight, 0.0, 1.0);
        float explored = texture2D(tExplored, muv).r * inside;
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 gray = vec3(lum);
        float seeNormal = clamp(vis.r * light, 0.0, 1.0);
        float seeDark = clamp(vis.g, 0.0, 1.0);
        float seeThermal = clamp(vis.b, 0.0, 1.0);
        vec3 memory = gray * exploredBrightness * explored;
        if (fowGM > 0.5) memory = mix(col * 0.35, memory, 0.5);
        vec3 outc = memory;
        outc = mix(outc, gray * 1.15 + vec3(0.0, 0.01, 0.02), seeDark * (1.0 - seeNormal));
        outc = mix(outc, col, seeNormal);
        if (seeThermal > 0.0) {
          float heat = heatEnabled > 0.5 ? texture2D(tHeat, vUv).r : 0.0;
          float t = clamp(lum * 0.35 + heat * 0.75, 0.0, 1.0);
          outc = mix(outc, thermal(t), seeThermal);
        }
        col = outc;
      } else if (fowEnabled > 0.5 && sky) {
        col *= 0.85;
      }
      gl_FragColor = vec4(col, base.a);
    }
  `,
};

export class PostFX {
  constructor(renderer, scene, camera, settings) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.settings = settings;
    this.composer = null;
    this.ssrSelects = [];
    this.build();
  }

  build() {
    const { renderer, scene, camera, settings } = this;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(1, size.x), h = Math.max(1, size.y);
    if (this.composer) this.dispose();

    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(1);
    this.composer.setSize(w, h);

    if (settings.ssr) {
      this.ssrPass = new VTTSSRPass({ renderer, scene, camera, width: w, height: h, selects: this.ssrSelects, groundReflector: null });
      this.ssrPass.thickness = 0.02;
      this.ssrPass.infiniteThick = false;
      this.ssrPass.maxDistance = 12;
      this.ssrPass.opacity = 0.6;
      this.ssrPass.blur = true;
      this.composer.addPass(this.ssrPass);
      // reserva: sem nada refletivo/água na tela, o SSR (3 desenhos da cena) dá lugar a 1 desenho comum
      this.scenePass = new ScenePass(scene, camera, settings.msaa ?? 4);
      this.scenePass.setSize(w, h);
      this.scenePass.enabled = false;
      this.composer.addPass(this.scenePass);
    } else {
      this.scenePass = new ScenePass(scene, camera, settings.msaa ?? 4);
      this.scenePass.setSize(w, h);
      this.composer.addPass(this.scenePass);
      this.ssrPass = null;
    }

    if (settings.ssao) {
      this.gtaoPass = new VTTGTAOPass(scene, camera, w, h);
      this.gtaoPass.blendIntensity = settings.ssaoIntensity ?? 1;
      this.gtaoPass.updateGtaoMaterial({ radius: 0.85, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 12 });
      this.gtaoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.composer.addPass(this.gtaoPass);
    } else this.gtaoPass = null;

    this.atmosphere = new ShaderPass(AtmosphereShader);
    this.atmosphere.uniforms.resolution.value.set(w, h);
    this.composer.addPass(this.atmosphere);
    this._size = [w, h];

    if (settings.bloom) {
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), settings.bloomStrength ?? 0.32, 0.4, settings.bloomThreshold ?? 2.4);
      this.composer.addPass(this.bloomPass);
    } else this.bloomPass = null;

    // gradação final (tone mapping + filtros + vinheta + impact frame) → sRGB
    this.gradePass = new ShaderPass(GradeShader);
    // o shader faz o próprio tone mapping (ACES/AgX/neutro): sem o prefixo do three (evita redefinições)
    this.gradePass.material.toneMapped = false;
    const gu = this.gradePass.uniforms;
    gu.resolution.value = new THREE.Vector2(w, h);
    gu.shadowsTint.value = new THREE.Vector3(1, 1, 1);
    gu.highlightsTint.value = new THREE.Vector3(1, 1, 1);
    gu.colorize.value = new THREE.Vector3(1, 1, 1);
    gu.impactColor.value = new THREE.Vector3(1, 1, 1);
    this.composer.addPass(this.gradePass);
    this.setGrade(this._grade || {});
    this.volPass = null; this.dofPass = null;
    this.applyExtras();
  }

  /**
   * V5 (1): luz volumétrica/fachos (antes da atmosfera: a névoa de guerra e a névoa cobrem os feixes) e profundidade de
   * campo (depois da atmosfera, antes do bloom). Cria/remove os passes conforme os ajustes deste cliente — sem refazer
   * o resto do pipeline; os programas são compilados na criação (só ao mudar o ajuste, nunca no meio do jogo).
   */
  applyExtras() {
    const s = this.settings, c = this.composer;
    if (!c || !this.atmosphere) return;
    const [w, h] = this._size || [1, 1];
    const wantVol = !!(s.volumetric || s.lightBeams);
    if (wantVol && !this.volPass) {
      this.volPass = new VolumetricPass(this.renderer, this.camera);
      this.volPass.setSize(w, h);
      c.insertPass(this.volPass, c.passes.indexOf(this.atmosphere));
      this._prepPass(this.volPass);
    } else if (!wantVol && this.volPass) { this._drop(this.volPass); this.volPass = null; }
    if (s.dof && !this.dofPass) {
      this.dofPass = new DoFPass(this.renderer, this.camera);
      this.dofPass.setSize(w, h);
      c.insertPass(this.dofPass, c.passes.indexOf(this.atmosphere) + 1);
      this._prepPass(this.dofPass);
    } else if (!s.dof && this.dofPass) { this._drop(this.dofPass); this.dofPass = null; }
    this.dofPass?.setParams(s.dofStrength ?? 0.45, s.dofRange ?? 0.35);
  }

  /**
   * V7-P2: o passe novo nasce DESLIGADO e só liga quando os programas dele terminaram de compilar em segundo plano
   * (prepare → compileAsync). Antes, o 1º quadro com DoF/volumétrica compilava ~40 programas de uma vez (travava).
   * Se o passe for removido enquanto compila, não liga.
   */
  _prepPass(pass) {
    pass.enabled = false;
    const on = () => { if (pass === this.volPass || pass === this.dofPass) pass.enabled = true; };
    Promise.resolve(pass.prepare?.()).then(on, on);
  }

  /** V7-P2: tira o passe da cadeia já; o dispose espera a compilação dele (senão o compileAsync consulta programa apagado). */
  _drop(pass) {
    this.composer.removePass(pass);
    Promise.resolve(pass._ready).then(() => pass.dispose());
  }

  /** Os fachos de spot (lanterna/faróis) estão sendo desenhados pelo passe volumétrico? (o cone antigo some) */
  get beamsActive() { return !!(this.volPass?.enabled && this.settings.lightBeams); }

  /** Luz ambiente extra deste cliente (óculos de visão noturna amplificam a luz residual). */
  get fxAmbient() { return (this._resolved?.nv || 0) * 0.55; }

  /** Aplica a gradação da cena (filtros/ajustes). */
  setGrade(g = {}) {
    this._grade = g;
    this._sceneResolved = resolveGrade(g);
    this._applyGrade();
  }

  /**
   * Efeitos de tela deste cliente (óculos de visão noturna, embriaguez, debaixo d'água, P&B, sépia, terror),
   * somados ao filtro da cena. Só mexe em uniforms — nunca recompila. Ver SCREEN_FX em grading.js.
   */
  get screenFx() {
    if (this._screenFxApi) return this._screenFxApi;
    const fx = (this._fx ||= new Map());
    const api = {
      set: (id, params = {}) => { fx.set(String(id), { ...(params || {}) }); this._applyGrade(); return api; },
      clear: id => { if (id === undefined) fx.clear(); else fx.delete(String(id)); this._applyGrade(); return api; },
      get: id => fx.get(String(id)) || null,
      has: id => fx.has(String(id)),
      list: () => [...fx.keys()],
      ids: Object.keys(SCREEN_FX),
    };
    return (this._screenFxApi = api);
  }

  _applyGrade() {
    const r = applyScreenFx(this._sceneResolved || resolveGrade({}), this._fx);
    this._resolved = r;
    const u = this.gradePass?.uniforms;
    if (!u) return;
    u.toneMapper.value = r.toneMapper;
    for (const k of ['contrast', 'saturation', 'temperature', 'tint', 'brightness', 'grain', 'noir', 'sepia', 'aberration', 'distortion', 'scanlines', 'flicker', 'scratches', 'posterize',
      'pixelate', 'halftone', 'paper', 'letterbox', 'horror', 'nv', 'nvNoise', 'drunk', 'underwater']) u[k].value = r[k] || 0;
    u.vignette.value = Math.min(2, r.vignette + (this.settings.vignette ? (this.settings.vignetteDarkness ?? 1) * 0.35 : 0));
    u.shadowsTint.value.set(...r.shadows);
    u.highlightsTint.value.set(...r.highlights);
    u.useColorize.value = r.colorize ? 1 : 0;
    if (r.colorize) u.colorize.value.set(...r.colorize);
    if (this.bloomPass) this.bloomPass.strength = (this.settings.bloomStrength ?? 0.35) * r.bloom * (r.toon > 0 ? 1.35 : 1);
    // cel-shading: luz em faixas nos materiais + contorno + céu pintado (lido pelo ambiente)
    setToon({ enabled: r.toon > 0, strength: r.toon, shadow: r.toonShadow, rim: r.toonRim });
    if (this.atmosphere) this.atmosphere.uniforms.outline.value = r.outline;
    this.toonSky = r.toonSky || 0;
  }

  /** "Impact frame" (0..1) — quadro de alto contraste nos golpes. */
  setImpact(v, color = [1, 1, 1]) {
    const u = this.gradePass?.uniforms;
    if (!u) return;
    u.impact.value = v;
    u.impactColor.value.set(...color);
  }

  get depthTexture() {
    return this.ssrPass?.enabled ? this.ssrPass.beautyRenderTarget.depthTexture : this.scenePass?.depthTexture;
  }

  /** Algum objeto refletivo/água (lista do SSR) está visível no campo da câmera? */
  _ssrVisible() {
    const list = this.ssrSelects;
    if (!list?.length) return false;
    const fr = (this._fr ||= new THREE.Frustum());
    fr.setFromProjectionMatrix((this._pm ||= new THREE.Matrix4()).multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    for (const o of list) {
      let on = !!o.parent;
      for (let p = o; p && on; p = p.parent) if (!p.visible) on = false;
      if (!on) continue;
      if (!o.geometry?.boundingSphere && o.geometry?.computeBoundingSphere) o.geometry.computeBoundingSphere();
      if (!o.geometry?.boundingSphere || fr.intersectsObject(o)) return true;
    }
    return false;
  }

  /**
   * Desenha AGORA o g-buffer do GTAO (antes do quadro): a água usa essa profundidade em vez de um pré-passe
   * próprio da cena inteira, e o GTAO deste quadro reaproveita o g-buffer. false = sem GTAO (use o pré-passe).
   */
  renderAOGBufferEarly() {
    const g = this.gtaoPass;
    if (!g || !g.enabled) return null;
    const r = this.renderer, sh = r.shadowMap.needsUpdate, prev = r.getRenderTarget();
    r.shadowMap.needsUpdate = false; // sombras são do passe principal
    try { g.renderGBuffer(r); } finally { r.shadowMap.needsUpdate = sh; r.setRenderTarget(prev); }
    g._renderGBuffer = false;
    this._gbufEarly = true;
    return { depthTexture: g.depthTexture, width: g.width, height: g.height };
  }

  setSSRSelects(list) {
    this.ssrSelects = list;
    if (this.ssrPass) this.ssrPass.selects = list;
  }

  setSize(w, h) {
    this._size = [w, h];
    this.composer.setSize(w, h);
    this.atmosphere?.uniforms.resolution.value.set(w, h);
    this.gradePass?.uniforms.resolution.value?.set(w, h);
    this.scenePass?.setSize(w, h);
  }

  render(dt, elapsed) {
    const u = this.atmosphere.uniforms;
    u.tDepth.value = this.depthTexture;
    u.projInv.value.copy(this.camera.projectionMatrixInverse);
    u.camWorld.value.copy(this.camera.matrixWorld);
    u.cameraPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    u.time.value = elapsed;
    const gu = this.gradePass?.uniforms;
    if (gu) {
      gu.time.value = elapsed;
      const comp = (this._resolved?.toneMapper ?? 2) === 0 ? 1 : 1.5;
      gu.toneMappingExposure.value = this.renderer.toneMappingExposure * (this._resolved?.exposure ?? 1) * comp;
    }
    this.renderer.shadowMap.needsUpdate = true; // consumido pelo 1º passe da cena (ScenePass/SSR)
    if (this.ssrPass) {
      const on = this._ssrVisible();
      this.ssrPass.enabled = on;
      if (this.scenePass) this.scenePass.enabled = !on;
      u.tDepth.value = this.depthTexture;
    }
    this.gtaoPass?.setSceneDepth?.(this.depthTexture, !!this.ssrPass?.enabled);
    if (this.volPass) { this.volPass.shared.tDepth.value = u.tDepth.value; this.volPass.shared.uTime.value = elapsed; }
    if (this.dofPass) this.dofPass.common.tDepth.value = u.tDepth.value;
    try { this.composer.render(dt); }
    finally { if (this._gbufEarly) { this._gbufEarly = false; this.gtaoPass._renderGBuffer = true; } }
  }

  dispose() {
    for (const p of this.composer.passes) p.dispose?.();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
  }
}
