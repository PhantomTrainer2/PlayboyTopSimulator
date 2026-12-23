// Núcleo de renderização: WebGLRenderer, cena, câmera, laço principal e qualidade gráfica.
import * as THREE from 'three';
import { Emitter } from '../core/events.js';
import { logLimited } from '../core/util.js';
import { PostFX } from './postfx.js';

export const QUALITY_PRESETS = {
  baixa: { pixelRatio: 0.75, shadows: false, shadowRes: 1024, grassDensity: 0.35, grassRadius: 50, ssao: false, ssr: false, bloom: false, vignette: true, msaa: 0, particles: 0.5, fowRes: 512, maxLights: 6, maxShadowLights: 0, dof: false, volumetric: false, lightBeams: false, inkTrails: false, staticLots: false, instancing: false, occlusion: true },
  media: { pixelRatio: 1, shadows: true, shadowRes: 2048, grassDensity: 0.6, grassRadius: 85, ssao: false, ssr: false, bloom: true, vignette: true, msaa: 4, particles: 0.8, fowRes: 1024, maxLights: 8, maxShadowLights: 1, dof: false, volumetric: false, lightBeams: true, inkTrails: true, staticLots: false, instancing: false, occlusion: true },
  alta: { pixelRatio: 1, shadows: true, shadowRes: 4096, grassDensity: 1, grassRadius: 110, ssao: true, ssr: false, bloom: true, vignette: true, msaa: 4, particles: 1, fowRes: 1024, maxLights: 12, maxShadowLights: 2, dof: false, volumetric: false, lightBeams: true, inkTrails: true, staticLots: false, instancing: false, occlusion: true },
  ultra: { pixelRatio: 1.5, shadows: true, shadowRes: 4096, grassDensity: 1.6, grassRadius: 130, ssao: true, ssr: true, bloom: true, vignette: true, msaa: 4, particles: 1, fowRes: 2048, maxLights: 16, maxShadowLights: 3, dof: true, volumetric: true, lightBeams: true, inkTrails: true, staticLots: false, instancing: false, occlusion: true },
};
/** V5 (1, 41): efeitos novos (por cliente). DoF e luz volumétrica só no "ultra" (em "alta" custavam ~1–2 ms: ficam
 *  opcionais em Ajustes); fachos só custam com lanterna/farol aceso na tela; nada no "baixa". Quem já tinha ajustes
 *  salvos ganha o padrão do preset dele, não o da "ultra" — ver fillFxDefaults. */
export const FX_KEYS = ['dof', 'volumetric', 'lightBeams', 'inkTrails'];
/** V8 (S): chaves numéricas novas dos presets (densidade/alcance da grama — lidas pela vegetação em engine.settings;
 *  resolução da sombra do sol — segue o preset, ver Environment.setShadowRes). Ajustes antigos herdam do preset. */
export const FX_NUM_KEYS = ['grassDensity', 'grassRadius'];
export function fillFxDefaults(s) {
  const p = QUALITY_PRESETS[s.preset] || (s.ssao ? QUALITY_PRESETS.alta : s.shadows ? QUALITY_PRESETS.media : QUALITY_PRESETS.baixa);
  for (const k of FX_KEYS) if (typeof s[k] !== 'boolean') s[k] = p[k];
  for (const k of FX_NUM_KEYS) if (typeof s[k] !== 'number') s[k] = p[k];
  // a resolução da sombra não tem campo em Ajustes: com preset conhecido ela é a do preset (ajustes salvos antes traziam 1024/2048)
  if (QUALITY_PRESETS[s.preset]) { s.shadowRes = QUALITY_PRESETS[s.preset].shadowRes; s.grassRadius = QUALITY_PRESETS[s.preset].grassRadius; } // V9 (1.1b): o alcance da grama também segue o preset (ajustes salvos tinham o antigo)
  else if (typeof s.shadowRes !== 'number') s.shadowRes = p.shadowRes;
  return s;
}
const _altaBase = Object.fromEntries(Object.entries(QUALITY_PRESETS.alta).filter(([k]) => !FX_KEYS.includes(k) && !FX_NUM_KEYS.includes(k)));

export const DEFAULT_GRAPHICS = {
  preset: 'alta',
  ..._altaBase,
  // Pacote K: compila a cena antes de o jogador agir (overlay "Preparando gráficos…"); desligado = só compila sob demanda
  preWarm: true,
  // P2: densidade da vegetação própria, independente do preset ('auto' = segue a Qualidade; baixa|media|alta|ultra = fixa)
  floraDensity: 'auto',
  // intensidades (0..1/2) de cada jogador/mestre — DoF, luz volumétrica e fachos
  dofStrength: 0.45,
  dofRange: 0.35,
  volumetricStrength: 1,
  lightBeamsStrength: 1,
  shadowType: 'pcfsoft',
  bloomStrength: 0.32,
  bloomThreshold: 2.4,
  ssaoIntensity: 1,
  vignetteDarkness: 1.05,
  exposure: 1,
  fov: 50,
};

export class Engine extends Emitter {
  constructor(container, graphics = {}) {
    super();
    this.container = container;
    this.settings = fillFxDefaults({ ...DEFAULT_GRAPHICS, ...graphics });

    const canvas = document.createElement('canvas');
    canvas.className = 'scene-canvas';
    container.appendChild(canvas);
    this.canvas = canvas;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    } catch (e) {
      throw new Error('Seu navegador/GPU não suporta WebGL2. Atualize o navegador ou drivers de vídeo.');
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true;
    // three r186 removeu o PCFSoft (vira PCF no 1º render de sombra): usar PCF direto — senão o que compila entre um
    // applyGraphics e a próxima sombra (pré-aquecimento, passes novos) sai com a chave errada e recompila no 1º uso
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // mapas de sombra: 1× por quadro (PostFX.render liga needsUpdate). Com autoUpdate, cada passe extra
    // da cena (normais do GTAO, profundidade da água) redesenhava todas as sombras de novo.
    renderer.shadowMap.autoUpdate = false;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    // matrizes do mundo: 1× por quadro em _loop. Cada renderer.render(scene) refazia a cena inteira, e um quadro
    // tem ~6 passes (SSR: cor/normais/metal, normais do GTAO, profundidade da água) — numa cidade era 1/4 do quadro
    this.scene.matrixWorldAutoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.1, 6000);
    this.camera.position.set(12, 14, 12);
    this.camera.layers.enable(1); // camada 1 = elementos só do mestre / auxiliares

    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.updaters = []; // { fn, order }
    this.preRender = [];
    this.paused = false;
    this.pending = null; this.nextRatio = 1; // V9 (F3P-4): qualidade pedida e ainda em preparação (app.applyGraphics) e a razão de resolução dela
    this.overrideCamera = null;

    this.postfx = new PostFX(renderer, this.scene, this.camera, this.settings);
    this.applyGraphics(this.settings, true);

    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(container);
    this.resize();

    this._fps = 0; this._fpsFrames = 0; this._fpsTime = 0;
    this._loop = this._loop.bind(this);
    renderer.setAnimationLoop(this._loop);
  }

  /** Registra função chamada a cada quadro: fn(dt, elapsed). Retorna função de remoção. */
  onUpdate(fn, order = 0) {
    const item = { fn, order };
    this.updaters.push(item);
    this.updaters.sort((a, b) => a.order - b.order);
    return () => { const i = this.updaters.indexOf(item); if (i >= 0) this.updaters.splice(i, 1); };
  }

  applyGraphics(g, initial = false) {
    const prev = { ...this.settings };
    Object.assign(this.settings, g);
    const s = this.settings;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * (s.pixelRatio ?? 1));
    this.renderer.shadowMap.enabled = !!s.shadows;
    this.renderer.shadowMap.type = s.shadowType === 'vsm' ? THREE.VSMShadowMap : THREE.PCFShadowMap; // (PCFSoft = PCF no r186)
    this.camera.fov = s.fov ?? 50;
    this.camera.updateProjectionMatrix();
    const rebuild = ['ssao', 'ssr', 'bloom', 'msaa'].some(k => prev[k] !== s[k]);
    if (!initial && rebuild) {
      this.postfx.settings = s;
      this.postfx.build();
      this.resize();
    } else if (!initial) {
      if (this.postfx.bloomPass) {
        this.postfx.bloomPass.strength = s.bloomStrength;
        this.postfx.bloomPass.threshold = s.bloomThreshold;
      }
      if (this.postfx.gtaoPass) this.postfx.gtaoPass.blendIntensity = s.ssaoIntensity;
      this.postfx.setGrade(this.postfx._grade || {});
      this.postfx.applyExtras?.(); // V5 (1): DoF / luz volumétrica / fachos — liga, desliga e ajusta sem refazer o resto
    }
    // materiais precisam recompilar quando o tipo de sombra muda
    if (!initial && (prev.shadowType !== s.shadowType || prev.shadows !== s.shadows)) {
      this.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
    }
    this.emit('graphics', s);
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.postfx.setSize(size.x, size.y);
    this.emit('resize', w, h);
  }

  get width() { return this.container.clientWidth; }
  get height() { return this.container.clientHeight; }

  _loop() {
    this.frameNo = (this.frameNo || 0) + 1; // V9: nº do quadro (recorte por oclusão: 1 buffer por quadro)
    const dt = Math.min(0.1, this.clock.getDelta());
    this.elapsed += dt;
    this._fpsFrames++; this._fpsTime += dt;
    if (this._fpsTime >= 1) { this._fps = this._fpsFrames / this._fpsTime; this._fpsFrames = 0; this._fpsTime = 0; this.emit('fps', this._fps); }
    for (const u of this.updaters) {
      try { u.fn(dt, this.elapsed); } catch (e) { logLimited('error', '[update]', e); }
    }
    if (this.paused) return;
    this.scene.updateMatrixWorld();
    for (const fn of this.preRender) {
      try { fn(dt, this.elapsed); } catch (e) { logLimited('error', '[preRender]', e); }
    }
    try { this.postfx.render(dt, this.elapsed); } catch (e) { logLimited('error', '[render]', e); }
    this.emit('rendered', dt);
  }

  /** Converte coordenada de tela (px relativos ao container) em NDC. */
  toNDC(x, y, out = new THREE.Vector2()) {
    out.set((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
    return out;
  }

  /** Projeta ponto do mundo para pixels do container. */
  toScreen(v3, out = { x: 0, y: 0, visible: false }) {
    const p = v3.clone().project(this.camera);
    out.x = (p.x * 0.5 + 0.5) * this.width;
    out.y = (-p.y * 0.5 + 0.5) * this.height;
    out.visible = p.z > -1 && p.z < 1;
    return out;
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this._resizeObserver.disconnect();
    this.postfx.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
