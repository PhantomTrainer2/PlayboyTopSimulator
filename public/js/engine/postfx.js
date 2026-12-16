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
    this._alphaReady = this._warmAlpha(opts.renderer, opts.camera);
  }
  /** Metal "desligado" com o recorte por alfa do material original (cópia por material, mesmo programa). */
  _alphaOffFor(src) {
    let a = this._alphaOff.get(src);
    if (!a) { a = new THREE.MeshBasicMaterial({ color: 0x000000, side: src.side, map: src.map, alphaTest: src.alphaTest }); this._alphaOff.set(src, a); }
    if (a.map !== src.map) a.map = src.map;
    a.alphaTest = src.alphaTest;
    return a;
  }
  /** Compila já (no alvo certo, em paralelo) as variantes novas: normais com alfa e metal com alfa — sem travada no 1º reflexo. */
  _warmAlpha(renderer, camera) {
    const ps = [];
    try {
      const s = new THREE.Scene(), g = new THREE.PlaneGeometry(1, 1);
      const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); tex.needsUpdate = true;
      const src = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
      const a = new THREE.Mesh(g, this._alphaNormal), b = new THREE.Mesh(g, this._alphaOffFor(src));
      s.add(a, b);
      const prev = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(this.normalRenderTarget); s.remove(b); ps.push(renderer.compileAsync(s, camera));
        renderer.setRenderTarget(this.metalnessRenderTarget); s.remove(a); s.add(b); ps.push(renderer.compileAsync(s, camera));
      } finally { renderer.setRenderTarget(prev); }
    } catch (e) { console.warn('[ssr] pré-compilação', e); }
    return Promise.all(ps).catch(() => { });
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
    tVisionSoft: { value: null }, // P14: máscara de visão com a borda por parede suave (vision.js _softenVision)
    tLight: { value: null },
    tExplored: { value: null },
    tHeat: { value: null },
    heatEnabled: { value: 0 },
    boundsMin: { value: new THREE.Vector2(-50, -50) },
    boundsSize: { value: 100 },
    globalLight: { value: 1 },
    exploredBrightness: { value: 0.28 },
    // V8 (3.2): editor de névoa — estilo (0 tático, 1 volumétrico, 2 desfoque), cor, densidade e suavidade da borda (m); só uniforms
    fowStyle: { value: 0 },
    fowColor: { value: new THREE.Color(0, 0, 0) },
    fowDensity: { value: 1 },
    fowSoft: { value: 0.75 },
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
    uniform sampler2D tVision; uniform sampler2D tVisionSoft; uniform sampler2D tLight; uniform sampler2D tExplored; uniform sampler2D tHeat;
    uniform float heatEnabled; uniform vec2 boundsMin; uniform float boundsSize; uniform float globalLight;
    uniform float exploredBrightness; uniform float fowStyle; uniform vec3 fowColor; uniform float fowDensity; uniform float fowSoft;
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
      // P14 (névoa de guerra): normal da superfície pelas derivadas da posição — faces verticais (paredes) usam a máscara de visão
      // dura (a face visível da parede fica a ~0,27 m da linha da parede, dentro da faixa suave); chão e tampos usam a suave
      vec3 wN = cross(dFdx(world), dFdy(world));
      float wallness = 1.0 - smoothstep(0.35, 0.8, abs(wN.y) / max(length(wN), 1e-8));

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
        // V8 (3.2, estilo volumétrico): a amostra da máscara é deformada por ruído animado → borda fofa, como fumaça
        float fogN = 0.0;
        if (fowStyle > 0.5 && fowStyle < 1.5) {
          fogN = noise(vec3(world.x * 0.22, world.y * 0.45 + time * 0.07, world.z * 0.22 + time * 0.05));
          vec2 wp = vec2(noise(vec3(world.xz * 0.55, time * 0.16)), noise(vec3(world.zx * 0.55 + 7.3, time * 0.13))) - 0.5;
          muv += wp * (fowSoft * 1.8 / boundsSize);
        }
        vec4 vis = mix(texture2D(tVisionSoft, muv), texture2D(tVision, muv), wallness) * inside;
        float light = clamp(texture2D(tLight, muv).r + globalLight, 0.0, 1.0);
        float explored = texture2D(tExplored, muv).r * inside;
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 gray = vec3(lum);
        float seeNormal = clamp(vis.r * light, 0.0, 1.0);
        float seeDark = clamp(vis.g, 0.0, 1.0);
        float seeThermal = clamp(vis.b, 0.0, 1.0);
        vec3 memory;
        if (fowStyle < 0.5) {
          // 1 = tático clássico: o escurecimento de sempre (cor e densidade; padrão = preto, densidade 1)
          memory = fowColor + gray * exploredBrightness * explored;
          if (fowGM > 0.5) memory = mix(col * 0.35, memory, 0.5);
          memory = mix(col, memory, fowDensity);
        } else if (fowStyle < 1.5) {
          // 2 = névoa volumétrica: neblina densa e animada fora do campo de visão (a área explorada fica mais rala)
          float seeAny = max(max(seeNormal, seeDark), seeThermal);
          float amt = (1.0 - seeAny) * fowDensity * (0.74 + 0.26 * fogN) * (1.0 - clamp(exploredBrightness * 2.0, 0.0, 0.9) * explored);
          amt *= mix(1.0, 0.7, smoothstep(0.0, 8.0, world.y));
          if (fowGM > 0.5) amt *= 0.55;
          memory = mix(col, fowColor * (0.85 + 0.3 * fogN), clamp(amt, 0.0, 1.0));
        } else {
          // 3 = desfoque: o passe de desfoque (FowBlurPass) borra o que está fora do alcance; aqui só escurece de leve
          float shade = fowDensity * (1.0 - 0.45 * explored);
          memory = mix(col, fowColor, 0.28 * shade) * (1.0 - 0.34 * shade);
          if (fowGM > 0.5) memory = mix(memory, col, 0.4);
        }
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

/**
 * V8 (2.4g): lente do OLHO MÁGICO — passe próprio (NÃO mexe no GradeShader): fisheye (as bordas encolhem), vinheta escura
 * CIRCULAR, anel metálico, leve aberração e reflexo curvo de vidro. RawShaderMaterial: o programa não depende do alvo de
 * desenho (cor/tonemapping), então o que se compila no ócio (precompilePeephole) é exatamente o que roda na tela — ativar
 * é só ligar o passe e subir o uniform `amount`; nenhum programa novo no meio do jogo.
 */
const PEEP_VERT = `
precision highp float;
attribute vec3 position; attribute vec2 uv;
uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const PEEP_FRAG = `
precision highp float;
uniform sampler2D tDiffuse; uniform float aspect; uniform float amount; uniform float time;
varying vec2 vUv;
void main() {
  vec4 src = texture2D(tDiffuse, vUv);
  vec2 ar = vec2(aspect, 1.0);
  vec2 p = (vUv - 0.5) * ar * 2.0;            // y em [-1,1]; x em [-aspect, aspect]
  const float R = 0.93;                        // raio do círculo da lente (fração da meia-altura)
  float r = length(p), rn = r / R;
  vec3 col;
  if (rn < 1.0) {
    float s = rn * (0.6 + 0.4 * rn * rn);      // fisheye: centro ampliado, bordas comprimidas
    vec2 dir = r > 1e-4 ? p / r : vec2(0.0);
    vec2 q = dir * s * R;
    vec2 uvq = q / (ar * 2.0) + 0.5;
    float ca = 0.006 * rn * rn;                // aberração cromática nas bordas
    vec2 off = dir / (ar * 2.0) * ca * R;
    col = vec3(texture2D(tDiffuse, uvq + off).r, texture2D(tDiffuse, uvq).g, texture2D(tDiffuse, uvq - off).b);
    col *= 1.0 - 0.88 * smoothstep(0.5, 1.0, rn);       // vinheta circular escura
    col = mix(col, col * vec3(0.93, 0.98, 1.04), 0.6);   // vidro levemente frio
    vec2 g = p / R;
    float spot = smoothstep(0.5, 0.0, length((g - vec2(-0.36, 0.40)) * vec2(1.0, 2.4)));   // reflexo curvo do vidro
    float arc = exp(-pow((length(g) - 0.80) * 22.0, 2.0)) * smoothstep(0.55, 0.95, dot(normalize(g + 1e-4), vec2(-0.707, 0.707)));
    col += vec3(0.55, 0.65, 0.78) * (spot * 0.14 + arc * 0.16);
    col = mix(vec3(0.0), col, smoothstep(1.0, 0.975, rn)); // borda interna suave
  } else {
    col = vec3(0.0);
    float ring = smoothstep(1.0, 1.006, rn) * (1.0 - smoothstep(1.018, 1.034, rn)); // anel metálico do olho mágico
    col += vec3(0.30, 0.30, 0.33) * ring;
  }
  gl_FragColor = vec4(mix(src.rgb, col, amount), 1.0);
}`;

/**
 * V8 (3.2, estilo "desfoque"): passe DEDICADO da névoa de guerra — borra o que está fora do alcance visual (usa as mesmas
 * máscaras do AtmosphereShader, por profundidade → posição no mundo → máscara). RawShaderMaterial (o programa não depende do
 * alvo) pré-compilado no ócio (precompileFowBlur, modelo do olho mágico); ligar/desligar é só `enabled` + uniform `amount`.
 */
const FOWB_FRAG = `
precision highp float;
uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform sampler2D tVision; uniform sampler2D tLight; uniform sampler2D tExplored;
uniform mat4 projInv; uniform mat4 camWorld; uniform vec3 cameraPos; uniform vec2 boundsMin; uniform float boundsSize; uniform float globalLight;
uniform vec2 resolution; uniform float amount; uniform float maxPx;
varying vec2 vUv;
void main() {
  vec4 src = texture2D(tDiffuse, vUv);
  float depth = texture2D(tDepth, vUv).x;
  if (depth >= 0.999999) { gl_FragColor = src; return; }
  vec4 view = projInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); view /= view.w;
  vec3 world = (camWorld * vec4(view.xyz, 1.0)).xyz;
  vec3 toCam = cameraPos - world;
  vec2 muv = (world.xz + normalize(toCam.xz + 1e-5) * 0.12 - boundsMin) / boundsSize;
  float inside = step(0.0, muv.x) * step(0.0, muv.y) * step(muv.x, 1.0) * step(muv.y, 1.0);
  vec4 vis = texture2D(tVision, muv) * inside;
  float light = clamp(texture2D(tLight, muv).r + globalLight, 0.0, 1.0);
  float see = max(max(clamp(vis.r * light, 0.0, 1.0), clamp(vis.g, 0.0, 1.0)), clamp(vis.b, 0.0, 1.0));
  float expl = texture2D(tExplored, muv).r * inside;
  float r = (1.0 - see) * (1.0 - 0.3 * expl) * amount * maxPx;
  if (r < 0.5) { gl_FragColor = src; return; }
  float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  vec3 acc = src.rgb; float wsum = 1.0;
  for (int i = 0; i < 16; i++) {
    float fi = float(i) + 0.5;
    float a = fi * 2.39996323 + rot;
    vec2 o = vec2(cos(a), sin(a)) * (sqrt(fi / 16.0) * r) / resolution;
    acc += texture2D(tDiffuse, vUv + o).rgb; wsum += 1.0;
  }
  gl_FragColor = vec4(acc / wsum, src.a);
}`;

export class PostFX {
  constructor(renderer, scene, camera, settings) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.settings = settings;
    this.composer = null;
    this.ssrSelects = [];
    // V8 (P5): chave de programa da hora da montagem; se o app remendar Material.prototype depois (mods/nature.js), os
    // passes pré-compilados agora são preparados de novo (_refreshPrecompiled)
    this._keyFn = THREE.Material.prototype.customProgramCacheKey; this._obcFn = THREE.Material.prototype.onBeforeCompile;
    this.build();
  }

  /**
   * Monta a cadeia de passes. V8 (P5, tipo C): só a 1ª chamada cria tudo; depois a troca é INCREMENTAL — o que não mudou (cena, GTAO,
   * atmosfera, bloom, gradação, extras) fica com os mesmos materiais e programas, só sai o passe desligado e só entra o ligado. Antes
   * build() descartava tudo e refazia: os programas liberados nasciam de novo em RENDER (o vigia de FPS de app.js desligando o SSR no
   * meio do jogo = ~15 programas). Passe que entra com o jogo rodando fica fora do quadro até os programas dele estarem prontos
   * (_gatePass); o SSR que sai continua desenhando até a cena comum estar pronta para assumir.
   */
  build() {
    const { renderer, scene, camera, settings } = this;
    const first = !this.composer;
    if (first) {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      const w = Math.max(1, size.x), h = Math.max(1, size.y);
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
      this.composer = new EffectComposer(renderer, rt);
      this.composer.setPixelRatio(1);
      this.composer.setSize(w, h);
      this._size = [w, h];
      this.ssrPass = this.gtaoPass = this.bloomPass = null;
      // cena comum: sempre existe — com SSR é a reserva (sem nada refletivo/água na tela, 1 desenho comum no lugar dos 3 do SSR)
      this.scenePass = new ScenePass(scene, camera, settings.msaa ?? 4);
      this.scenePass.setSize(w, h);
      this.composer.addPass(this.scenePass);
      this.atmosphere = new ShaderPass(AtmosphereShader);
      this.atmosphere.uniforms.resolution.value.set(w, h);
      this.composer.addPass(this.atmosphere);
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
      this.volPass = null; this.dofPass = null; this.peepPass = null; this.fowBlurPass = null;
    } else if (this.scenePass.rt.samples !== (settings.msaa ?? 4)) this.scenePass.setSamples(settings.msaa ?? 4); // MSAA: só o alvo muda
    const c = this.composer, [w, h] = this._size, gate = [];
    if (settings.ssr && this._ssrRetiring) this._ssrRetiring = null; // religado enquanto saía: fica
    if (settings.ssr && !this.ssrPass) {
      const p = this.ssrPass = new VTTSSRPass({ renderer, scene, camera, width: w, height: h, selects: this.ssrSelects, groundReflector: null });
      p.thickness = 0.02;
      p.infiniteThick = false;
      p.maxDistance = 12;
      p.opacity = 0.6;
      p.blur = true;
      c.insertPass(p, 0);
      if (!first) gate.push([p, [p.ssrMaterial, p.blurMaterial, p.blurMaterial2, p.copyMaterial], p._alphaReady, true]);
    } else if (!settings.ssr && this.ssrPass && !this._ssrRetiring) this._retireSSR();
    if (settings.ssao && !this.gtaoPass) {
      const g = this.gtaoPass = new VTTGTAOPass(scene, camera, w, h);
      g.updateGtaoMaterial({ radius: 0.85, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 12 });
      g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      c.insertPass(g, c.passes.indexOf(this.scenePass) + 1);
      if (!first) gate.push([g, [g.gtaoMaterial, g.pdMaterial, g.copyMaterial, g.blendMaterial], null, true]);
    } else if (!settings.ssao && this.gtaoPass) { this._drop(this.gtaoPass); this.gtaoPass = null; }
    if (this.gtaoPass) this.gtaoPass.blendIntensity = settings.ssaoIntensity ?? 1;
    if (settings.bloom && !this.bloomPass) {
      const b = this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), settings.bloomStrength ?? 0.32, 0.4, settings.bloomThreshold ?? 2.4);
      c.insertPass(b, c.passes.indexOf(this.gradePass));
      if (!first) gate.push([b, [b.materialHighPassFilter, ...b.separableBlurMaterials, b.compositeMaterial, b.blendMaterial], null, false]);
    } else if (!settings.bloom && this.bloomPass) { this._drop(this.bloomPass); this.bloomPass = null; }
    else if (this.bloomPass) this.bloomPass.threshold = settings.bloomThreshold ?? 2.4;
    // V8 (P5): passes do g-buffer novos trazem materiais de substituição novos (normais/metal): o sceneManager reaquece a cena com eles
    // (onGbufferBuilt devolve a promessa) e o passe só entra no quadro depois. Numa microtarefa: o 'graphics' (luzes/enchimentos da
    // qualidade nova, sceneManager) roda antes, no mesmo applyGraphics.
    const gw = gate.some(x => x[3]) && this.onGbufferBuilt ? Promise.resolve().then(() => this.onGbufferBuilt()) : null;
    for (const [p, mats, extra, gb] of gate) this._gatePass(p, mats, extra, gb ? gw : null);
    this.setGrade(this._grade || {});
    this.applyExtras();
  }

  /**
   * V8 (P5, tipo C): passe que entra com o jogo rodando fica fora do quadro (`_live` falso) até os programas dele estarem prontos: os
   * materiais de tela cheia compilados em paralelo (_compileFsq) e, nos passes do g-buffer, o reaquecimento da cena com os materiais
   * de substituição novos. Antes o 1º quadro compilava tudo de uma vez (RENDER) e travava.
   */
  _gatePass(pass, mats, ...extra) {
    pass._live = false;
    pass.enabled = false; // o SSR é ligado/desligado a cada quadro em render(), olhando _live
    const ready = Promise.all([this._compileFsq(mats), ...extra.filter(Boolean)]).catch(() => { });
    pass._ready = ready;
    ready.then(() => {
      pass._live = true;
      if (pass === this.gtaoPass || pass === this.bloomPass) pass.enabled = true;
    });
  }

  /**
   * V8 (P5, tipo C): o SSR sai e a cena comum assume — mas só depois que o programa da cópia dela está pronto (compilado em paralelo; quase
   * sempre já existe, e aí a troca acontece antes do próximo quadro). Até lá o SSR continua desenhando: o vigia de FPS (app.js) não pode
   * trocar uma queda de FPS por uma travada de compilação. Religado antes de terminar: fica.
   */
  _retireSSR() {
    const old = this.ssrPass, tok = this._ssrRetiring = {};
    this._compileFsq([this.scenePass.copy.material]).then(() => {
      if (this._ssrRetiring !== tok) return;
      this._ssrRetiring = null;
      if (this.ssrPass !== old) return;
      this.ssrPass = null;
      this._drop(old);
      this.scenePass.enabled = true;
    });
  }

  /**
   * Compila em paralelo (compileAsync) materiais de passes de tela cheia — mesma geometria (triângulo sem normais) e câmera do
   * FullScreenQuad, num alvo interno 2×2 (a chave do programa só depende de desenhar num alvo ou na tela). Resolve quando prontos.
   */
  _compileFsq(mats) {
    const list = mats.filter(m => m?.isMaterial);
    if (!list.length) return Promise.resolve();
    const r = this.renderer, prev = r.getRenderTarget(), g = new THREE.Group(), geo = this.scenePass.copy._mesh.geometry;
    for (const m of list) { const q = new THREE.Mesh(geo, m); q.frustumCulled = false; g.add(q); }
    let p;
    try {
      r.setRenderTarget(this._fsqRT ||= new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType }));
      p = r.compileAsync(g, this._fsqCam ||= new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
    } catch (e) { console.warn('[pós] pré-compilação', e); }
    finally { r.setRenderTarget(prev); }
    return Promise.resolve(p).catch(() => { });
  }

  /**
   * V8 (2.4g): passe do olho mágico — criado junto com os extras (build() refaz tudo quando os gráficos mudam), DESLIGADO e
   * depois da gradação (a lente age sobre a imagem já em sRGB). precompilePeephole() compila o programa no ócio.
   */
  _ensurePeephole() {
    if (this.peepPass || !this.composer) return;
    const mat = new THREE.RawShaderMaterial({
      uniforms: { tDiffuse: { value: null }, aspect: { value: 1.78 }, amount: { value: 0 }, time: { value: 0 } },
      vertexShader: PEEP_VERT, fragmentShader: PEEP_FRAG, depthTest: false, depthWrite: false,
    });
    const pass = new ShaderPass(mat);
    pass.enabled = false;
    this.peepPass = pass;
    this.composer.addPass(pass);
    const idle = globalThis.requestIdleCallback || (fn => setTimeout(fn, 1500));
    idle(() => this.precompilePeephole(), { timeout: 6000 });
  }
  /**
   * Compila no ócio TUDO que o olho mágico faz o pipeline usar: o programa da lente e a variante do GradeShader que passa a
   * desenhar num alvo (quando a lente vira o último passe, o grade deixa de ir à tela). Sem desenhar nada: só renderer.compile
   * com cada alvo (tela / alvo interno) — a chave do programa depende do alvo atual, então se compila nos dois.
   */
  precompilePeephole() {
    const pass = this.peepPass;
    if (!pass || pass._ready) return;
    const r = this.renderer, prev = r.getRenderTarget();
    // mesma geometria/câmera do FullScreenQuad (só position+uv): a chave do programa depende dos atributos da malha
    const rt = new THREE.WebGLRenderTarget(2, 2), geo = new THREE.BufferGeometry(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    try {
      for (const mat of [pass.material, this.gradePass?.material]) {
        if (!mat) continue;
        const m = new THREE.Mesh(geo, mat); // como o FullScreenQuad: a própria malha é a "cena"
        m.frustumCulled = false;
        for (const tgt of [null, rt]) { r.setRenderTarget(tgt); r.compile(m, cam); }
      }
      pass._ready = true;
    } catch (err) { console.warn('[olho mágico] pré-compilação falhou', err); }
    finally { r.setRenderTarget(prev); rt.dispose(); geo.dispose(); }
  }
  /** v (0..1): intensidade da lente; 0 desliga o passe (nada é desenhado). */
  setPeephole(v) {
    if (!this.peepPass) this._ensurePeephole();
    const p = this.peepPass;
    if (!p) return;
    if (v > 0.001 && !p._ready) this.precompilePeephole();
    p.uniforms.amount.value = Math.max(0, Math.min(1, v));
    p.enabled = v > 0.001;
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
    this._ensurePeephole(); // V8 (2.4g)
    this._ensureFowBlur(); // V8 (3.2)
  }

  /**
   * V8 (3.2): passe de desfoque da névoa — criado DESLIGADO logo depois da atmosfera, compartilhando os uniforms de máscara/profundidade
   * dela (mesmos objetos: atualizam sozinhos). Pré-compila no ócio; sem estar pronto, o estilo "desfoque" cai no tático.
   */
  _ensureFowBlur() {
    if (this.fowBlurPass || !this.composer || !this.atmosphere) return;
    const au = this.atmosphere.uniforms;
    const mat = new THREE.RawShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, tDepth: au.tDepth, tVision: au.tVision, tLight: au.tLight, tExplored: au.tExplored,
        projInv: au.projInv, camWorld: au.camWorld, cameraPos: au.cameraPos, boundsMin: au.boundsMin, boundsSize: au.boundsSize,
        globalLight: au.globalLight, resolution: au.resolution, amount: { value: 0 }, maxPx: { value: 14 },
      },
      vertexShader: PEEP_VERT, fragmentShader: FOWB_FRAG, depthTest: false, depthWrite: false,
    });
    const pass = new ShaderPass(mat);
    pass.enabled = false;
    this.fowBlurPass = pass;
    this.composer.insertPass(pass, this.composer.passes.indexOf(this.atmosphere) + 1);
    const idle = globalThis.requestIdleCallback || (fn => setTimeout(fn, 1500));
    idle(() => this.precompileFowBlur(), { timeout: 6000 });
  }
  /** Compila o programa do desfoque nas duas chaves (tela / alvo interno), como a lente do olho mágico (sem desenhar nada). */
  precompileFowBlur() {
    const pass = this.fowBlurPass;
    if (!pass || pass._ready) return;
    const r = this.renderer, prev = r.getRenderTarget();
    const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType }), geo = new THREE.BufferGeometry(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    try {
      const m = new THREE.Mesh(geo, pass.material);
      m.frustumCulled = false;
      for (const tgt of [null, rt]) { r.setRenderTarget(tgt); r.compile(m, cam); }
      pass._ready = true;
    } catch (err) { console.warn('[névoa] pré-compilação do desfoque falhou', err); }
    finally { r.setRenderTarget(prev); rt.dispose(); geo.dispose(); }
  }
  /** amount 0..1 (0 desliga o passe). Devolve true se o passe está pronto (pré-compilado); falso = o chamador usa o estilo tático. */
  setFowBlur(amount) {
    const p = this.fowBlurPass;
    if (!p) return false;
    if (amount <= 0.001) { if (p.enabled) p.enabled = false; return !!p._ready; }
    if (!p._ready) { this.precompileFowBlur(); if (!p._ready) return false; }
    p.uniforms.amount.value = Math.min(1, amount);
    p.uniforms.maxPx.value = Math.max(6, (this._size?.[1] || 1080) * 0.013);
    p.enabled = true;
    return true;
  }

  /**
   * V7-P2: o passe novo nasce DESLIGADO e só liga quando os programas dele terminaram de compilar em segundo plano
   * (prepare → compileAsync). Antes, o 1º quadro com DoF/volumétrica compilava ~40 programas de uma vez (travava).
   * Se o passe for removido enquanto compila, não liga.
   */
  _prepPass(pass) {
    pass.enabled = false;
    const tok = pass._prepTok = {}; // só a preparação mais recente religa o passe
    const on = () => { if (pass._prepTok === tok && (pass === this.volPass || pass === this.dofPass)) pass.enabled = true; };
    Promise.resolve(pass.prepare?.()).then(on, on);
  }
  /**
   * V8 (P5): o motor monta os passes no construtor, ANTES de o app remendar Material.prototype (mods/nature.js troca
   * onBeforeCompile e customProgramCacheKey). O que foi pré-compilado nessa hora ficou com a chave velha, e o 1º quadro de
   * verdade (luz volumétrica acesa, DoF...) recalcularia a chave e compilaria em RENDER. Ao ver o remendo (render(): só
   * comparação de identidade), prepara de novo; volumétrica/DoF ficam desligados até o programa novo ficar pronto.
   */
  _refreshPrecompiled() {
    const MP = THREE.Material.prototype, r = this.renderer;
    this._keyFn = MP.customProgramCacheKey; this._obcFn = MP.onBeforeCompile;
    const cc = r.getClearColor(this._ccRefresh ||= new THREE.Color()), ca = r.getClearAlpha(); // DoFPass.prepare limpa em (0,0,0,0)
    try {
      for (const p of [this.volPass, this.dofPass]) if (p?._warmed) { p._warmed = false; this._prepPass(p); }
      if (this.peepPass?._ready) { this.peepPass._ready = false; this.precompilePeephole(); }
      if (this.fowBlurPass?._ready) { this.fowBlurPass._ready = false; this.precompileFowBlur(); }
      if (this.ssrPass?._warmAlpha) this.ssrPass._alphaReady = this.ssrPass._warmAlpha(r, this.camera);
    } finally { r.setClearColor(cc, ca); }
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

  /**
   * V8 (P5): materiais de substituição do g-buffer (normais do SSR e do GTAO, metal desligado/ligado do SSR). O aquecimento de objetos com ossos
   * (sceneManager.warmObject) compila a variante `skinning` de cada um: sem isso ela nascia em RENDER quando uma montaria entrava na tela.
   */
  gbufferOverrideMaterials({ noNormals = false } = {}) {
    const s = this.ssrPass, a = this.gtaoPass;
    // malha sem normais: o metal "ligado" só vai para refletivos/água (que têm normais), então fica de fora
    const list = [s?.normalMaterial, s?.metalnessOffMaterial, noNormals ? null : s?.metalnessOnMaterial, a?.normalMaterial].filter(Boolean);
    return list.length ? list : null;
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
    const MP = THREE.Material.prototype;
    if (MP.customProgramCacheKey !== this._keyFn || MP.onBeforeCompile !== this._obcFn) this._refreshPrecompiled();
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
      const on = this.ssrPass._live !== false && this._ssrVisible(); // V8 (P5, tipo C): SSR novo só desenha com os programas prontos
      this.ssrPass.enabled = on;
      this.scenePass.enabled = !on;
      u.tDepth.value = this.depthTexture;
    }
    this.gtaoPass?.setSceneDepth?.(this.depthTexture, !!this.ssrPass?.enabled);
    if (this.volPass) { this.volPass.shared.tDepth.value = u.tDepth.value; this.volPass.shared.uTime.value = elapsed; }
    if (this.dofPass) this.dofPass.common.tDepth.value = u.tDepth.value;
    if (this.peepPass?.enabled) { this.peepPass.uniforms.aspect.value = (this._size?.[0] || 16) / (this._size?.[1] || 9); this.peepPass.uniforms.time.value = elapsed; }
    try { this.composer.render(dt); }
    finally { if (this._gbufEarly) { this._gbufEarly = false; this.gtaoPass._renderGBuffer = true; } }
  }

  dispose() {
    for (const p of this.composer.passes) p.dispose?.();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    this._fsqRT?.dispose(); // V8 (P5): alvo 2×2 do aquecimento dos passes de tela cheia (_compileFsq)
  }
}
