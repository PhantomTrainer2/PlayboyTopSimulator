// Gerenciador da cena 3D: sincroniza o estado (store) com as views, mantém segmentos de
// colisão/visão, luzes, sondas de reflexo, água, clima e oferece picking/superfícies.
import * as THREE from 'three';
import { Emitter } from '../core/events.js';
import { getPath, logLimited } from '../core/util.js';
import { cellMeters, createEntity } from '../shared/entities.js';
import { TokenView } from './entities/tokenView.js';
import { WallView, DoorView, WindowView } from './entities/structureViews.js';
import { PropView, ModelView } from './entities/propView.js';
import { LightView, SoundView, ReverbView, NoteView, ZoneView, EmitterView, TemplateView, WaterView, MirrorView, ProbeView } from './entities/miscViews.js';
import { effectiveRadius } from './entities/lightUtil.js';
import { TerrainView } from './terrain.js';
import { InstanceBatcher } from './batcher.js';
import { StaticLots } from './staticLots.js';
import { Instancing } from './instancing.js'; // V7 (P5)
import { Occlusion } from './occlusion.js'; // V9: recorte por oclusão em software
import { ProgressiveWarm } from './progressiveWarm.js'; // Pacote K: aquecimento progressivo
/** Pacote K: o que muda o nº/variante de programas (troca de preset, sombras, pós-processamento, luzes). */
const gfxProgramSig = s => ['preset', 'shadows', 'shadowType', 'ssao', 'ssr', 'bloom', 'msaa', 'maxLights', 'maxShadowLights', 'dof', 'volumetric', 'lightBeams']
  .map(k => String(s?.[k])).join('|');
import { getPrimitive } from './primitives.js';
import { computeDerived, getBars as sheetBars } from '../ui/sheet.js';

const VIEW_CLASSES = {
  token: TokenView, wall: WallView, door: DoorView, window: WindowView, prop: PropView, model: ModelView,
  light: LightView, sound: SoundView, reverb: ReverbView, note: NoteView, zone: ZoneView, emitter: EmitterView,
  template: TemplateView, water: WaterView, mirror: MirrorView, probe: ProbeView, terrain: TerrainView,
};
/** Módulos podem registrar novos tipos de entidade com sua view. */
export function registerViewClass(kind, C) { VIEW_CLASSES[kind] = C; }
const STRUCTURAL = new Set(['wall', 'door', 'window', 'prop', 'model']);
const OPENING_KINDS = new Set(['door', 'window', 'wall']);
const DEAD_IDS = new Set(['dead', 'morto', 'morta', 'morte', 'unconscious-dead']);
const DOWN_IDS = new Set(['caido', 'caído', 'prone']); // V8 (2.1d): condição Caído (vivo, mas sem agir)
const MAX_SHADOW_LIGHTS = 4;
const EMPTY_REVEALS = []; // V7 (X2-fix): sem faróis extra na névoa
const SHADOW_REFRESH = 12; // quadros entre redesenhos "de garantia" das sombras de luzes pontuais paradas
// V7 (4): índice espacial das superfícies caminháveis (consultas de altura/superfície num ponto)
const SURF_KINDS = new Set(['prop', 'model', 'terrain']);
const SURF_CELL = 8;
const SURF_KEY = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);
// V7 (4): tipos que podem sair do pré-passe de profundidade da água quando estão longe dela
const WATER_CULL_KINDS = new Set(['prop', 'wall', 'door', 'window', 'model']);
// assinatura da malha no aquecimento (warmObject): o que, além do material, muda o programa (instâncias, ossos, morph, uv1, tipo)
const warmSig = o => (o.isInstancedMesh ? 'i' + (o.instanceColor ? 'c' : '') : '') + (o.isSkinnedMesh ? 's' : '') + (o.morphTargetInfluences ? 'm' : '') + (o.geometry?.attributes?.uv1 ? 'u' : '') + (o.isMesh ? '' : o.type);

const GridShader = {
  uniforms: {
    cell: { value: 1.5 }, color: { value: new THREE.Color(1, 1, 1) }, opacity: { value: 0.22 },
    fadeCenter: { value: new THREE.Vector3() }, fadeDist: { value: 60 },
    // V8 (3.3b): grade inteligente (mods/smartGrid.js) — `opacity` já vem multiplicada por uBase (mods/nature.js); nos focos (x, z, raio)
    // a grade volta à opacidade cheia (opacity / uBase), com borda suave. Padrão (uBase 1, 0 focos) = grade de antes.
    uFocus: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] }, uFocusN: { value: 0 }, uBase: { value: 1 },
  },
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `
    uniform float cell; uniform vec3 color; uniform float opacity; uniform vec3 fadeCenter; uniform float fadeDist; varying vec3 vW;
    uniform vec3 uFocus[4]; uniform float uFocusN; uniform float uBase;
    void main(){
      vec2 c = vW.xz / cell;
      vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
      float line = 1.0 - min(min(g.x, g.y), 1.0);
      float fade = 1.0 - smoothstep(fadeDist * 0.6, fadeDist, distance(vW.xz, fadeCenter.xz));
      float f = 0.0;
      for (int i = 0; i < 4; i++) { if (float(i) < uFocusN) f = max(f, 1.0 - smoothstep(uFocus[i].z * 0.5, uFocus[i].z, distance(vW.xz, uFocus[i].xy))); }
      float a = min(line * opacity * fade * mix(1.0, 1.0 / max(uBase, 0.02), f), 1.0);
      if (a < 0.003) discard;
      gl_FragColor = vec4(color, a);
    }`,
};

// V8 (1.2c): camadas de edição do mestre. O mestre escolhe em qual camada trabalha (mods/layers.js); o clique (pick) e o
// auxiliar visual de cada zona obedecem a camada. Jogadores ficam SEMPRE na camada de jogo e nunca pegam auxiliares.
//   game    (padrão): zonas de voz/reverb/sinal e áreas de efeito (gmarea/zona) ficam ocultas e SEM raycast
//   audio   : só zonas de reverb/voz/sinal (+ fontes de som) aparecem e são pegáveis — criar, mover, redimensionar
//   scenery : edição de cenário (móveis, containers, luzes, sons, puzzles) + áreas de efeito; zonas de áudio ocultas e sem raycast
export const LAYERS = ['game', 'audio', 'scenery'];
const AUDIO_ZONE_KINDS = new Set(['reverb', 'signal']);   // zonas acústicas (reverb/voz 3D) e de sinal
const EFFECT_AREA_KINDS = new Set(['gmarea', 'zone']);    // áreas travadas/teleporte e zonas de armadilha
const AUDIO_PICK_KINDS = new Set(['reverb', 'signal', 'sound']);

export class SceneManager extends Emitter {
  constructor({ engine, store, assets, audio, weather, vfx, environment, notify }) {
    super();
    this.engine = engine;
    this.store = store;
    this.assets = assets;
    this.audio = audio;
    this.weather = weather;
    this.vfx = vfx;
    this.environment = environment;
    this.notify = notify || (() => { });
    this.views = new Map();
    this._kindCache = new Map(); // kind -> views (invalidado ao criar/remover/limpar)
    this.root = new THREE.Group();
    this.root.name = 'entities';
    engine.scene.add(this.root);
    this.segments = [];
    this.soundPortals = []; // V8 (1.5c)
    this.lights = new Set();
    this.warmers = new Map(); // V8 (P5): aquecedores de módulos (addWarmer) — rodam em cada pedido de aquecimento
    this.overrideWarm = new Set(); // V8 (P5): materiais que um módulo usa como scene.overrideMaterial (addOverrideMaterial)
    this.showHelpers = true;
    this.pickLayer = 'game'; // V8 (1.2c)
    this.sceneData = null;
    this._segDirty = true;
    this._barsCache = new Map();
    this.raycaster = new THREE.Raycaster();
    this.raycaster.layers.enableAll();
    this.raycaster.layers.disable(30); // V5 (T1): camada do LOD de construções (mods/cityLod.js) — escondido não é clicável

    this._buildGround();
    this._buildCtx();
    this._bindStore();

    engine.onUpdate((dt, t) => this._tick(dt, t), 10);
    engine.preRender.push((dt, t) => this._preRender(dt, t));
    this.occlusion = new Occlusion(engine, this, this.store); // V9: não desenha o que está atrás de paredes, pisos e telhados (Ajustes → Gráficos)
    // V8 (P5): passes do g-buffer NOVOS (SSR/GTAO ligados com a cena aberta) trazem materiais de substituição novos: reaquece a cena com eles
    // (um fantasma por tipo de malha, warmGbuffer). Tipo C: devolve a promessa — o postfx só põe o passe no quadro depois dela
    if (engine.postfx) engine.postfx.onGbufferBuilt = () => this.warmGbuffer();
    this._depthRT = null;
  }

  // ---------------------------------------------------------------- chão, mapa e grade
  _buildGround() {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.95, metalness: 0 });
    this.ground = new THREE.Mesh(g, this.groundMat);
    this.ground.receiveShadow = true;
    this.ground.userData.ground = true;
    this.ground.scale.set(400, 1, 400);
    this.ground.position.y = -0.004;
    this.engine.scene.add(this.ground);

    this.mapMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
    this.surfaceHooks = []; // (x, y, z, atual) → 'snow' | 'water' | ... (neve acumulada, terreno etc.)
    this.stepHandlers = []; // ({ view, position, surface }) → true se tocou o som do passo
    this.heightHooks = [];  // (x, z, fromY, y, excludeId) → altura corrigida (V5, 28: degraus das escadas, engine/levels.js)
    this.batcher = null; // criado junto com this.root (instanciamento de peças estáticas iguais)
    this.mapPlane = new THREE.Mesh(g.clone(), this.mapMat);
    this.mapPlane.position.y = 0.001;
    this.mapPlane.receiveShadow = true;
    this.mapPlane.userData.ground = true;
    this.mapPlane.visible = false;
    this.engine.scene.add(this.mapPlane);

    this.gridMat = new THREE.ShaderMaterial({ ...GridShader, uniforms: THREE.UniformsUtils.clone(GridShader.uniforms), transparent: true, depthWrite: false, extensions: {} });
    this.grid = new THREE.Mesh(g.clone(), this.gridMat);
    this.grid.position.y = 0.006;
    this.grid.scale.set(400, 1, 400);
    this.grid.renderOrder = 1;
    this.grid.userData.noAO = true;
    this.engine.scene.add(this.grid);
  }

  async applySceneSettings(sc) {
    this.sceneData = sc;
    const bg = sc.background || {};
    this.groundMat.color.set(bg.color || '#3b3d40');
    const size = Math.max(100, (sc.bounds?.size || 100) * 2);
    this.ground.scale.set(size, 1, size);
    this.grid.scale.set(size, 1, size);
    if (bg.image) {
      const tex = await this.assets.loadTexture(bg.image);
      if (tex && this.sceneData === sc) {
        this.mapMat.map = tex;
        this.mapMat.needsUpdate = true;
        this.mapPlane.scale.set(bg.width || 30, 1, bg.height || 30);
        this.mapPlane.position.set(bg.offsetX || 0, 0.001, bg.offsetZ || 0);
        this.mapPlane.visible = true;
      }
    } else {
      this.mapPlane.visible = false;
    }
    const gr = sc.grid || {};
    this.grid.visible = gr.type !== 'none' && gr.show !== false;
    this.gridMat.uniforms.cell.value = cellMeters(sc);
    this.gridBase = new THREE.Color(gr.color || '#ffffff');
    this.gridMat.uniforms.color.value.copy(this.gridBase);
    this.gridMat.uniforms.opacity.value = gr.opacity ?? 0.22;
    this.grid.position.x = (gr.offsetX || 0);
    this.grid.position.z = (gr.offsetZ || 0);
    this.environment.apply(sc.environment || {}, sc.id, sc); // V8 (S): a cena inteira (nome/fundo) ajuda o anel de cenário a escolher o perfil
    this.engine.postfx.setGrade(sc.grade || {});
    this.environment.wind = sc.weather?.wind || [0.5, 0.2];
    this.weather?.setWeather({ ...(sc.weather || { type: 'none' }), intensity: (sc.weather?.intensity ?? 0.5) * (this.engine.settings.particles ?? 1) });
    this.emit('scene.settings', sc);
  }

  // ---------------------------------------------------------------- contexto das views
  _buildCtx() {
    const self = this;
    this.ctx = {
      engine: this.engine,
      warmObject: obj => this.warmObject(obj),
      assets: this.assets,
      store: this.store,
      get audio() { return self.audio; },
      get weather() { return self.weather; },
      get vfx() { return self.vfx; },
      isGM: () => this.store.isGM,
      helpersVisible: () => this.store.isGM && this.showHelpers,
      notify: (m, t) => this.notify(m, t),
      getBars: e => this.getBars(e),
      getEffects: e => this.getEffects(e),
      isDead: e => this.isDead(e),
      isDown: e => this.isDown(e),
      isPlayerOwned: e => this.isPlayerOwned(e),
      ownerColor: e => this.ownerColor(e),
      registerLight: l => { this.lights.add(l); this._lightsDirty = true; },
      unregisterLight: l => { this.lights.delete(l); this._lightsDirty = true; },
      onSegmentsChanged: () => { this._segDirty = true; },
      onReverbChanged: () => { this._reverbDirty = true; },
      onWaterChanged: () => { this._waterDirty = true; this._reflectDirty = true; }, // a água entra na lista do SSR
      // objeto novo sem material refletivo/água e cena sem sondas: nada a recapturar nem reatribuir
      onReflectiveChanged: v => {
        if (v?.content && !this.viewsOf('probe').length) {
          let refl = false;
          v.content.traverse(o => { if (!refl && (o.userData.isWater || [].concat(o.material || []).some(m => m?.userData?.reflective))) refl = true; });
          if (!refl) return;
        }
        this._reflectDirty = true;
      },
      envFor: p => this.envFor(p),
      openingsFor: w => (this._wallOpenings?.get(w.id) && !this._wallsDirty ? this._wallOpenings.get(w.id) : this.openingsFor(w)),
      batcher: () => (this.batcher ||= new InstanceBatcher(this.root)),
      // V7 (P3): lote estático de paredes (engine/staticLots.js)
      staticLots: () => (this._lots ||= new StaticLots(this)),
      // V7 (P5): instanciamento de props idênticos (engine/instancing.js)
      instancing: () => (this._inst ||= new Instancing(this)),
      surfaceHeightAt: (x, z, fromY) => this.surfaceHeightAt(x, z, fromY),
      hostWallFor: e => this.hostWallFor(e),
      onMediaReady: v => this.emit('token.media', v),
      onLand: v => this.playStep(v.e.position, v),
      onStep: v => this.playStep([v.displayPos.x, v.displayPos.y, v.displayPos.z], v),
      onModelLoaded: v => this.emit('model.loaded', v),
    };
    // gráficos mudaram (sombras, qualidade): os programas do token-modelo são outros — pré-compila de novo
    this._gfxPreset = this.engine.settings?.preset;
    this._gfxSig = gfxProgramSig(this.engine.settings); // a assinatura inicial já existe (o 'graphics' inicial é anterior a este ouvinte)
    this.engine.on?.('graphics', (s) => {
      this._lightsDirty = true; // V9 (F3P-4): orçamento de luzes refeito antes do 1º quadro da qualidade nova
      this._shKinds = null; if (this._lp) this._lp.t = -1e9; // V8 (P5): lista de luzes/sombras do aquecimento refeita com os enchimentos da qualidade nova
      // K3: com preWarm ligado, token-modelo e auxiliares entram na fila (progressive.request); timers só no modo antigo
      if (!this.progressive?.enabled) { if (this._tokTemplate) this._warmTokenTemplate(); this._warmStatic(); }
      // Pacote K: só troca de preset/qualidade que muda programas pede o overlay (controles como exposição não)
      // V8 (P5, tipo C): só o SSR desligou (o vigia de FPS de app.js ou o checkbox dos Ajustes, que também vira o preset para 'custom'): os passes
      // que ficam são os mesmos (postfx.build incremental), nenhum programa novo — sem o overlay "Preparando gráficos…" no meio do jogo.
      // O preset anterior entra na comparação: 'ultra' → 'custom' com todas as outras chaves iguais não muda programa; qualquer outra chave muda
      const sig = gfxProgramSig(s), ssrOffOnly = !s.ssr && gfxProgramSig({ ...s, ssr: true, preset: this._gfxPreset }) === this._gfxSig;
      if (this._gfxSig !== undefined && sig !== this._gfxSig && !ssrOffOnly) this.progressive.request('graphics', { overlay: !this._gfxReady || this.progressive.overlayMode }); // V9 (F3P-4): qualidade já aquecida não cobre a tela (mas nunca larga um overlay aberto)
      this._gfxSig = sig; this._gfxPreset = s.preset;
    });
    this.progressive = new ProgressiveWarm(this); // Pacote K (engine/progressiveWarm.js)
  }

  // ---------------------------------------------------------------- sincronização com o store
  _bindStore() {
    const s = this.store;
    s.on('load', () => this.loadScene());
    s.on('view.scene', () => this.loadScene());
    s.on('entity.created', (sid, e) => { if (sid === s.viewSceneId) this.addEntity(e); });
    s.on('entity.updated', (sid, e, changes, msg) => { if (sid === s.viewSceneId) this.updateEntity(e, changes, msg); });
    s.on('entity.deleted', (sid, ids) => { if (sid === s.viewSceneId) for (const id of ids) this.removeEntity(id); });
    s.on('scene.updated', (id) => { if (id === s.viewSceneId) this.applySceneSettings(s.scene); });
    s.on('actor.updated', a => {
      for (const v of this.views.values()) if (v.e?.kind === 'token' && v.e.actorId === a.id) { this._barsCache.delete(v.e.id); v.drawPlate(); }
    });
    s.on('systems', () => { this._barsCache.clear(); for (const v of this.views.values()) if (v.drawPlate) { v._plateKey = ''; v.drawPlate(); } });
    s.on('users', () => { this.refreshTargets(); for (const v of this.tokens()) v.update(v.e, {}); });
  }

  loadScene() {
    const sc = this.store.scene;
    const nx = this.cancelPrewarm(); // V9 (F3P-4): trocou de cena durante a preparação: aplica direto (a entrada de cena já tem overlay)
    this.clear();
    if (nx) { this.engine.pending = null; this.engine.nextRatio = 1; this.engine.applyGraphics(nx); }
    if (!sc) return;
    this.applySceneSettings(sc);
    for (const e of Object.values(sc.entities)) this.addEntity(e);
    this._segDirty = true;
    this._reverbDirty = true;
    this.emit('loaded', sc);
    if (!this.progressive.enabled) { this._warmTokenTemplate(); this._warmStatic(); }
    this.progressive.request('scene'); // Pacote K: overlay "Preparando gráficos…" (só se demorar >300 ms)
  }

  /**
   * V8 (P5): aquecedor de um módulo (natureza…), rodado em CADA pedido de aquecimento (progressiveWarm.collect):
   * ao carregar a cena e ao trocar a qualidade. Antes os módulos só aqueciam no 'loaded'; trocando alta→ultra
   * com a cena aberta, as variantes de sombra das árvores ficavam com a contagem de luzes antiga e nasciam em jogo.
   */
  addWarmer(name, fn) { this.warmers.set(name, fn); }

  /**
   * V8 (P5): registra um material que um módulo põe em `scene.overrideMaterial` num render próprio (ex.: a máscara de cobertura de chuva/neve,
   * groundCover.CoverMask). O programa dele depende do TIPO da malha (instâncias, ossos, morph), então o warmObject compila uma variante por tipo
   * (kind 4, chave 'O'+uuid+tipo): objetos novos (carro, prop) entram pelo caminho normal; os já na cena, pelo aquecedor do módulo (warmGbuffer).
   */
  addOverrideMaterial(mat) { if (mat) this.overrideWarm.add(mat); }

  /**
   * Tokens aparecem na hora (o jogo precisa responder) e não passam pelo warmObject. Sem isto, o 1º token da
   * sessão compilava dezenas de shaders de uma vez no 1º desenho (cena vazia: ~1,2 s em alta, ~2,7 s em ultra de
   * tela parada para todos). Um token-modelo fica guardado FORA da cena e é pré-compilado em segundo plano quando
   * a cena carrega e quando os gráficos mudam. Ele não é descartado: descartar os materiais liberaria os
   * programas que ele acabou de compilar.
   */
  _warmTokenTemplate() {
    clearTimeout(this._tokWarmT);
    this._tokWarmT = setTimeout(() => this.warmTokenNow(), 1200);
  }

  /** Pacote K: versão sem o atraso de 1,2 s (usada pelo aquecimento progressivo). */
  async warmTokenNow() {
    let v = this._tokTemplate;
    if (!v) {
      try { v = this._tokTemplate = new TokenView(this.ctx, createEntity('token', { id: '__warm_token__', name: 'Token', position: [0, -500, 0] })); }
      catch (err) { logLimited('warn', '[cena] token-modelo', err); return; }
      // K4 (A): a mídia do token é montada de forma assíncrona. Espera (até 3 s) e então emite 'token.media' — o mesmo
      // evento que um token real recebe — para que os remendos de molhado (ws2b), tingimento (tp1), ferimentos e lama
      // entrem no molde ANTES de compilar. Idempotente: quem já tiver remendo não é remendado de novo.
      const tw = performance.now();
      for (let i = 0; i < 60 && !v.mesh && !v.model; i++) await new Promise(r => setTimeout(r, 50));
      this._tokStat = { waitMs: Math.round(performance.now() - tw) }; // K7: diagnóstico (espera pela mídia do molde)
      if (v.mesh) this.emit('token.media', v);
      if (v.model) this.emit('model.loaded', v);
    }
    v.root.updateMatrixWorld(true);
    const tc = performance.now(), p0 = this.engine.renderer.info.programs.length, mats = new Set(); v.root.traverse(o => { if (o.material) [].concat(o.material).forEach(m => mats.add(m.uuid)); });
    try { await this.warmObject(v.root); } catch (err) { logLimited('warn', '[cena] token-modelo', err); }
    if (this._tokStat) Object.assign(this._tokStat, { compileMs: Math.round(performance.now() - tc), progs: this.engine.renderer.info.programs.length - p0, mats: mats.size });
  }

  /**
   * V7 (H): os auxiliares da cena (gizmo de transformação, pré-visualização de ferramentas: userData.helper) começam
   * escondidos e só aparecem ao selecionar. Sem isto, o 1º token criado (que o mestre seleciona na hora) compilava
   * os materiais do gizmo no 1º quadro em que ele aparece. Aquecidos em segundo plano, sem depender de estarem
   * visíveis (warmObject não olha a visibilidade dos materiais principais).
   */
  _warmStatic() {
    clearTimeout(this._statWarmT);
    this._statWarmT = setTimeout(() => this.warmStaticNow(), 1500);
  }

  /** Pacote K: auxiliares (gizmo, pré-visualização) sem o atraso de 1,5 s. */
  async warmStaticNow() {
    const list = this.engine.scene.children.filter(o => o !== this.root && o.userData?.helper);
    for (const o of list) {
      try { await this.warmObject(o); } catch (err) { logLimited('warn', '[cena] estáticos', err); }
    }
  }

  clear() {
    for (const v of this.views.values()) v.dispose();
    this.views.clear();
    this._kindCache.clear();
    this.batcher?.clear();
    this.lights.clear();
    this._barsCache.clear();
    this._surfIdx = null; this._surfDirty = null;
    this.segments = [];
    this.soundPortals = [];
    this.weather?.setWeather({ type: 'none' });
    this.audio?.clearSpots?.();
  }

  addEntity(e) {
    if (this.views.has(e.id)) return this.updateEntity(e, null);
    const C = VIEW_CLASSES[e.kind];
    if (!C) return;
    let v;
    try { v = new C(this.ctx, e); } catch (err) { console.error('[cena] falha ao criar', e.kind, err); return; }
    this.views.set(e.id, v);
    // V5 (T1): a lista em cache do tipo cresce no lugar (antes era refeita varrendo TODAS as vistas a cada objeto
    // criado — O(N²) ao abrir uma cena grande, quando alguém pergunta viewsOf durante a carga)
    const kc = this._kindCache.get(e.kind);
    if (kc) kc.push(v);
    this.root.add(v.root);
    if (v.helper) v.helper.visible = this.helperOn(v);
    if (e.kind !== 'prop' && e.kind !== 'token') this._hideUntilWarm(v.root);
    if (STRUCTURAL.has(e.kind)) this._segDirty = true;
    if (SURF_KINDS.has(e.kind)) this._surfMark(e.id);
    if (OPENING_KINDS.has(e.kind)) { this._wallsDirty = true; this._opIdx = null; this._hostMap = null; }
    if (e.kind === 'probe') this._reflectDirty = true;
    // objetos se pré-compilam sozinhos (warmObject antes de aparecer); o resto passa pela compilação geral
    // V7 (H): token não dispara a varredura da cena (o token-modelo já cobre os materiais dele)
    if (e.kind !== 'prop' && e.kind !== 'token') this._warmAt = performance.now() + 900;
    this.emit('entity.added', e, v);
  }

  updateEntity(e, changes, msg) {
    const v = this.views.get(e.id);
    if (!v) return this.addEntity(e);
    this._barsCache.delete(e.id);
    // arrasto local do próprio usuário: não sobrescreve posição exibida
    if (v.dragging && changes && 'position' in changes && msg?.by === this.store.user.id) {
      v.e = e;
    } else {
      v.update(e, changes);
    }
    if (e.kind === 'token' && msg?.moved && changes?.position) {
      // gravidade: se veio de cima, cai suavemente
      // V5 (28): cai a partir de onde o token ESTÁ na tela — quem já o viu descer (andando/arrastado pela escada, ao vivo)
      // não o vê "teleportar" de volta para cima e cair de novo
      if (e.gravity !== false && msg.from && msg.from[1] > e.position[1] + 0.3 && !v.dragging && v.displayPos.y > e.position[1] + 0.3) v.startFall(Math.min(msg.from[1], v.displayPos.y));
    }
    if (STRUCTURAL.has(e.kind)) this._segDirty = true;
    if (SURF_KINDS.has(e.kind)) this._surfMark(e.id);
    v._wVer = (v._wVer || 0) + 1; // V7: caixa do recorte do pré-passe da água refeita
    if (OPENING_KINDS.has(e.kind) && (!changes || Object.keys(changes).some(k => /^(a|b|height|sill|thickness|bottom)$/.test(k.split('.')[0])))) { this._wallsDirty = true; this._opIdx = null; this._hostMap = null; }
    if (e.kind === 'probe') this._reflectDirty = true;
    this.emit('entity.changed', e, changes, msg);
  }

  removeEntity(id) {
    const v = this.views.get(id);
    if (!v) return;
    const kind = v.e?.kind;
    v.dispose();
    this.views.delete(id);
    const kc = this._kindCache.get(kind);
    if (kc) { const i = kc.indexOf(v); if (i >= 0) kc.splice(i, 1); else this._kindCache.delete(kind); }
    this._barsCache.delete(id);
    this._surfDrop(id);
    if (STRUCTURAL.has(kind)) this._segDirty = true;
    if (OPENING_KINDS.has(kind)) { this._wallsDirty = true; this._opIdx = null; this._hostMap = null; }
    this.emit('entity.removed', id, kind);
  }

  /**
   * V5 (T1): paredes, portas, janelas, terreno, água… (tudo que não é objeto nem token) só entram no desenho depois
   * de os shaders estarem prontos (compileAsync em paralelo). Antes, o 1º quadro com eles parava a página esperando a
   * placa compilar — e, como a fila do driver é uma só, esperava TAMBÉM tudo o que os objetos tinham pedido antes
   * (a entrada da jogadora numa vila levava ~50 s parada em onFirstUse). Esconde pela camada da câmera (não mexe em
   * visible/material de ninguém); o que já está compilado volta no microtask seguinte.
   */
  _hideUntilWarm(root) {
    if (!root || !this.engine.renderer.compileAsync) return;
    const HIDE = 1 << 29, list = [];
    root.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.layers.mask !== HIDE) { list.push(o, o.layers.mask); o.layers.mask = HIDE; } });
    if (!list.length) return;
    // V9 (1.1a): se o cityLod escondeu o objeto enquanto aquecia, a máscara guardada por ele era a do aquecimento: ao reaparecer ficava invisível para sempre
    const show = () => { for (let i = 0; i < list.length; i += 2) { const o = list[i]; if (o.layers.mask === HIDE) o.layers.mask = list[i + 1]; else if (o.userData._lodMask === HIDE) o.userData._lodMask = list[i + 1]; } };
    // passa na frente dos objetos na fila de compilação; no máximo ~2,5 s escondido (aparece mesmo se não aquecer)
    Promise.race([this.warmObject(root, { priority: true }), new Promise(r => setTimeout(r, 2500))]).then(show, show);
  }
  /** Malhas instanciadas novas do batcher (janelas/portas iguais) também esperam o shader antes de aparecer. */
  _warmBatches() {
    if (!this.batcher?.groups) return;
    for (const g of this.batcher.groups.values()) {
      const m = g.mesh;
      if (!m || m.userData._warmReq) continue;
      m.userData._warmReq = true;
      this._hideUntilWarm(m);
    }
  }

  view(id) { return this.views.get(id); }
  tokens() { return this.viewsOf('token'); }
  // cópia de uma lista em cache (quem chama pode ordenar/alterar à vontade)
  viewsOf(kind) {
    let a = this._kindCache.get(kind);
    if (!a) { a = []; for (const v of this.views.values()) if (v.e?.kind === kind) a.push(v); this._kindCache.set(kind, a); }
    return a.slice();
  }

  setHelpersVisible(on) {
    this.showHelpers = on;
    for (const v of this.views.values()) if (v.helper) v.helper.visible = this.helperOn(v);
  }

  /** V8 (1.2c): camada efetiva (jogador = sempre "game"). */
  get layer() { return this.store.isGM ? this.pickLayer : 'game'; }

  /** V8 (1.2c): o auxiliar desta view deve aparecer agora? (GM + camada + chave "mostrar auxiliares") */
  helperOn(v) {
    if (!this.store.isGM) return false;
    const k = v.e?.kind, L = this.pickLayer;
    if (AUDIO_ZONE_KINDS.has(k)) return L === 'audio' && this.showHelpers;
    if (EFFECT_AREA_KINDS.has(k)) return L === 'scenery' && this.showHelpers;
    return this.showHelpers;
  }

  /** V8 (1.2c): troca a camada de edição (só o mestre). Reaplica a visibilidade dos auxiliares das zonas. */
  setPickLayer(name) {
    const L = LAYERS.includes(name) ? name : 'game';
    if (!this.store.isGM && L !== 'game') return this.pickLayer;
    if (L === this.pickLayer) return L;
    this.pickLayer = L;
    for (const v of this.views.values()) if (v.helper) v.helper.visible = this.helperOn(v);
    this.emit('layer', L);
    return L;
  }

  /** V8 (1.2c): a camada atual aceita clicar em objetos deste tipo? */
  layerAllows(kind) {
    const L = this.layer;
    if (L === 'audio') return AUDIO_PICK_KINDS.has(kind);
    if (AUDIO_ZONE_KINDS.has(kind)) return false;
    if (L === 'game' && EFFECT_AREA_KINDS.has(kind)) return false;
    return true;
  }

  // ---------------------------------------------------------------- dados das fichas para os tokens
  getActorData(actor) {
    if (!actor || actor.stub) return null;
    const sys = this.store.system(actor.systemId);
    try { return computeDerived(actor, sys); } catch { return actor.data; }
  }

  getBars(e) {
    if (this._barsCache.has(e.id)) return this._barsCache.get(e.id);
    let bars = [];
    const actor = this.store.actor(e.actorId);
    // V7 (8): ficha liberada pelo mestre ('public') ou só as barras (pubBars no resumo da ficha alheia)
    const canSee = this.store.isGM || this.store.ownsEntity(e) || (actor && (actor.barsPublic || actor.visibility === 'public'));
    if (actor?.stub && Array.isArray(actor.pubBars) && e.bars !== false) {
      bars = actor.pubBars.filter(b => b && (b.max > 0 || b.value)).map(b => ({ label: b.label, value: b.value, max: b.max, color: b.color }));
    } else if (actor && !actor.stub && canSee && e.bars !== false) {
      const sys = this.store.system(actor.systemId);
      try {
        bars = sheetBars(actor, sys, this.getActorData(actor)).filter(b => b.max > 0 || b.value).map(b => ({ label: b.label, value: b.value, max: b.max, color: b.color }));
      } catch (err) { console.warn('[barras]', err); }
    } else if (e.stats?.hp && canSee !== false && (this.store.isGM || this.store.ownsEntity(e))) {
      bars.push({ label: 'PV', value: e.stats.hp.value, max: e.stats.hp.max, color: '#c0392b' });
    }
    this._barsCache.set(e.id, bars);
    return bars;
  }

  getEffects(e) {
    const actor = this.store.actor(e.actorId);
    const list = (actor ? actor.effects : e.effects) || [];
    const sys = this.store.system(actor?.systemId);
    return list.map(f => {
      const c = sys?.conditions?.find(x => x.id === f.conditionId);
      return { ...f, icon: f.icon || c?.icon || '❗', label: f.label || c?.label || f.conditionId };
    });
  }

  isDead(e) {
    const effects = (this.store.actor(e.actorId)?.effects || e.effects || []);
    if (effects.some(f => DEAD_IDS.has(String(f.conditionId).toLowerCase()))) return true;
    if (e.disposition === 'hostile') {
      const b = this.getBars(e)[0];
      if (b && b.max > 0 && b.value <= 0) return true;
    }
    return false;
  }

  /**
   * V8 (2.1d): "fora de combate sem estar morto" — morto OU com a condição Caído. Usado SÓ para bloquear ações (andar, atacar, usar
   * item…). Não muda isDead: visual de morte, sangue, "VOCÊ MORREU" e glória continuam só para quem morreu de verdade.
   * Chama this.isDead (death.js acrescenta a pose 'dead' ao método da instância).
   */
  isDown(e) {
    if (!e) return false;
    if (this.isDead(e)) return true;
    const effects = (this.store.actor(e.actorId)?.effects || e.effects || []);
    return effects.some(f => DOWN_IDS.has(String(f.conditionId).toLowerCase()));
  }

  isPlayerOwned(e) {
    const users = this.store.state?.users || {};
    const owners = [...(e.ownerIds || []), ...(this.store.actor(e.actorId)?.ownerIds || [])];
    return owners.some(id => users[id] && users[id].role === 'player');
  }

  /** Cor do primeiro jogador dono do token (anel da base). */
  ownerColor(e) {
    const users = this.store.state?.users || {};
    const owners = [...(e.ownerIds || []), ...(this.store.actor(e.actorId)?.ownerIds || [])];
    const u = owners.map(id => users[id]).find(x => x && x.role === 'player');
    return u ? u.color : null;
  }

  refreshTargets() {
    const users = this.store.state?.users || {};
    const map = new Map();
    for (const u of Object.values(users)) for (const id of u.targets || []) {
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(u.id);
    }
    for (const v of this.tokens()) v.targetedBy = map.get(v.e.id) || [];
  }

  // ---------------------------------------------------------------- segmentos (paredes etc.)
  rebuildSegments() {
    const segs = [];
    const portals = []; // V8 (1.5c): portas abertas (não bloqueiam, mas o som só passa em parte) — usado pelo áudio
    for (const v of this.views.values()) if (v.segments && STRUCTURAL.has(v.e?.kind)) {
      try { segs.push(...v.segments()); if (v.soundPortal) { const pt = v.soundPortal(); if (pt) portals.push(pt); } } catch (err) { console.warn(err); }
    }
    this.segments = segs;
    this.soundPortals = portals;
    this._segDirty = false;
    this.emit('segments', segs);
  }

  /** Luzes para a máscara de iluminação da névoa de guerra. */
  visionLights() {
    const out = [];
    // V7: só as vistas de luz e de token (antes: todas as vistas da cena, todo quadro, com a névoa ligada)
    const p = this._vlPos || (this._vlPos = new THREE.Vector3());
    for (const list of [this.viewsOf('light'), this.viewsOf('token')]) for (const v of list) {
      const e = v.e;
      if (!e) continue;
      if (e.kind === 'light' && e.type !== 'directional' && (e.intensity || 0) > 0 && !e.off) {
        v.root.getWorldPosition(p);
        const item = { x: p.x, z: p.z, radius: effectiveRadius(e), intensity: Math.min(1, (v.light?.intensity ?? 1) / Math.max(1e-3, v.light?.userData.baseIntensity || 1)) };
        if (e.type === 'spot') {
          const t = e.target || [e.position[0], 0, e.position[2]];
          const dx = t[0] - p.x, dz = t[2] - p.z;
          if (Math.hypot(dx, dz) > 0.2) { item.dir = [dx, dz]; item.angle = (e.angle ?? 0.6) * 1.15; }
        }
        out.push(item);
      } else if (e.kind === 'token' && e.light && e.light.intensity > 0) {
        out.push({ x: v.displayPos.x, z: v.displayPos.z, radius: effectiveRadius({ type: 'point', ...e.light }), intensity: 1, token: e.id });
      }
    }
    // luzes de módulos (faróis de veículo, lanternas...) marcadas com userData.reveals clareiam a névoa
    const wp = new THREE.Vector3(), tp = new THREE.Vector3();
    for (const l of this.lights) {
      if (!l.userData?.reveals || !l.visible || l.intensity <= 0.05 || !this.isVisibleObject(l)) continue;
      l.getWorldPosition(wp);
      const item = { x: wp.x, z: wp.z, radius: Math.max(3, l.distance || 20), intensity: 1 };
      if (l.isSpotLight && l.target) {
        l.target.getWorldPosition(tp);
        const dx = tp.x - wp.x, dz = tp.z - wp.z;
        if (Math.hypot(dx, dz) > 0.2) { item.dir = [dx, dz]; item.angle = l.angle * 2 * 1.15; }
      }
      out.push(item);
    }
    // V7 (X2-fix): faróis de carros ligados sem spot do pool (manager preenche `vehicleReveals` a cada quadro)
    for (const it of this.vehicleReveals || EMPTY_REVEALS) out.push(it);
    return out;
  }

  // ---------------------------------------------------------------- aberturas em paredes
  /** Portas/janelas alinhadas sobre a parede → [{ t0, t1, bottom, top, id, kind }] (metros ao longo de a→b). */
  /** Índice espacial (grade XZ) das portas/janelas — evita varrer a cena inteira por parede. */
  _openingIndex() {
    if (this._opIdx) return this._opIdx;
    const cell = 4, grid = new Map();
    for (const v of this.views.values()) {
      const e = v.e;
      if (!e || (e.kind !== 'door' && e.kind !== 'window') || !e.a || !e.b) continue;
      const x0 = Math.floor(Math.min(e.a[0], e.b[0]) / cell), x1 = Math.floor(Math.max(e.a[0], e.b[0]) / cell);
      const z0 = Math.floor(Math.min(e.a[1], e.b[1]) / cell), z1 = Math.floor(Math.max(e.a[1], e.b[1]) / cell);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const k = cx + ',' + cz;
        let list = grid.get(k);
        if (!list) grid.set(k, list = []);
        list.push(e);
      }
    }
    return (this._opIdx = { cell, grid });
  }

  /** Vãos (portas/janelas) sobre uma parede — em altura ABSOLUTA, só os do mesmo andar. */
  openingsFor(wall) {
    const ax = wall.a[0], az = wall.a[1];
    const len = Math.hypot(wall.b[0] - ax, wall.b[1] - az);
    if (len < 0.05) return [];
    const ux = (wall.b[0] - ax) / len, uz = (wall.b[1] - az) / len;
    const tol = Math.max(0.15, (wall.thickness ?? 0.2) / 2 + 0.1);
    const wb = wall.bottom || 0, wt = wb + (wall.height ?? 3);
    const { cell, grid } = this._openingIndex();
    const x0 = Math.floor((Math.min(ax, wall.b[0]) - tol) / cell), x1 = Math.floor((Math.max(ax, wall.b[0]) + tol) / cell);
    const z0 = Math.floor((Math.min(az, wall.b[1]) - tol) / cell), z1 = Math.floor((Math.max(az, wall.b[1]) + tol) / cell);
    const seen = new Set();
    const out = [];
    const perp = p => (p[0] - ax) * -uz + (p[1] - az) * ux;
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      for (const e of grid.get(cx + ',' + cz) || []) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        if (Math.abs(perp(e.a)) > tol || Math.abs(perp(e.b)) > tol) continue;
        const eb = e.bottom || 0;
        const bottom = e.kind === 'door' ? eb : eb + (e.sill ?? 0.9);
        const top = e.kind === 'door' ? eb + (e.height ?? 2.2) + 0.08 : eb + (e.sill ?? 0.9) + (e.height ?? 1.2);
        if (bottom >= wt - 0.05 || top <= wb + 0.05) continue; // outro andar
        let t0 = (e.a[0] - ax) * ux + (e.a[1] - az) * uz;
        let t1 = (e.b[0] - ax) * ux + (e.b[1] - az) * uz;
        if (t0 > t1) [t0, t1] = [t1, t0];
        t0 = Math.max(0, t0); t1 = Math.min(len, t1);
        if (t1 - t0 < 0.05) continue;
        out.push({ t0: +t0.toFixed(3), t1: +t1.toFixed(3), bottom: +bottom.toFixed(3), top: +top.toFixed(3), id: e.id, kind: e.kind });
      }
    }
    return out.sort((p, q) => p.t0 - q.t0);
  }

  /** Parede onde uma porta/janela está encaixada (ou null) — via cache montado em _rebuildWalls. */
  hostWallFor(e) {
    if (!this._hostMap) this._buildHostMap();
    const id = this._hostMap.get(e.id);
    return id ? this.views.get(id)?.e || null : null;
  }

  _buildHostMap() {
    this._hostMap = new Map();
    this._wallOpenings = new Map();
    for (const v of this.views.values()) {
      if (v.e?.kind !== 'wall') continue;
      const ops = this.openingsFor(v.e);
      this._wallOpenings.set(v.e.id, ops);
      for (const o of ops) if (!this._hostMap.has(o.id)) this._hostMap.set(o.id, v.e.id);
    }
  }

  _rebuildWalls() {
    this._wallsDirty = false;
    this._opIdx = null;
    this._buildHostMap();
    for (const v of this.views.values()) {
      const k = v.e?.kind;
      if (k === 'wall') {
        const key = JSON.stringify(this._wallOpenings.get(v.e.id) || []);
        if (key !== v._openKey) { v.update(v.e); this._segDirty = true; }
      } else if (k === 'door' || k === 'window') {
        const host = this.hostWallFor(v.e);
        const hk = host ? host.id + ':' + host.thickness : '';
        if (hk !== v._hostKey) { v._hostKey = hk; v.update(v.e); }
      }
    }
  }

  // ---------------------------------------------------------------- reflexos (sondas)
  envFor(pos) {
    let best = null, bd = Infinity;
    for (const v of this.views.values()) {
      if (v.e?.kind !== 'probe') continue;
      const d = Math.hypot(v.e.position[0] - pos[0], v.e.position[2] - pos[2]);
      if (d < (v.e.radius || 10) && d < bd) { bd = d; best = v; }
    }
    return best ? best.texture : null;
  }

  captureProbes(force = false) {
    for (const v of this.views.values()) if (v.e?.kind === 'probe' && (v.dirty || force)) { try { v.capture(this.engine.renderer, this.engine.scene); } catch (err) { logLimited('warn', '[sonda] captura falhou', err); } }
    // reatribui envMaps aos materiais refletivos
    const ssr = [], changed = new Set(), seen = new Set(), rl = [];
    const assign = o => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      let refl = false;
      for (const m of mats) if (m?.userData?.reflective) {
        refl = true;
        const p = o.getWorldPosition(new THREE.Vector3());
        const env = this.envFor([p.x, p.y, p.z]);
        if (m.envMap !== env) { m.envMap = env; m.needsUpdate = true; changed.add(o); }
      }
      if (refl) rl.push(o);
      if (refl || o.userData.isWater) ssr.push(o);
    };
    this.engine.scene.traverse(o => { seen.add(o); assign(o); });
    // V8 (P11): também o conteúdo das vistas de objeto que NÃO está na cena agora (destacado pelo LOD/andar): o material é compartilhado e,
    // sem isto, o espelho que voltava à cena depois da última captura ficava sem envMap (intermitente)
    for (const v of this.views.values()) if (v.content && v.e?.kind === 'prop') v.content.traverse(o => { if (!seen.has(o)) assign(o); });
    this.engine.postfx.setSSRSelects(ssr);
    this._reflObjs = rl; this._reflCapN = this._reflVisibleCount(); this._reflCapT = performance.now(); // o que a captura acima viu da sala (ver _reflNeedsRecapture)
    // envMap novo muda o programa do material: aquece ANTES de aparecer (o aquecimento já feito é por uuid do material e não o refaria)
    if (changed.size && this._warmSets) {
      const uuids = new Set();
      for (const o of changed) for (const m of [].concat(o.material || [])) if (m?.userData?.reflective) uuids.add(m.uuid);
      // V9 (F3P-4): os conjuntos de todas as épocas ficam guardados: a chave sai de todos
      for (const set of this._warmSets.values()) for (const k of [...set]) for (const u of uuids) if (k.includes(u)) { set.delete(k); break; }
    }
    for (const o of changed) this._hideUntilWarm(o);
  }

  /** V8 (P11): quantos objetos refletivos (colhidos em captureProbes) estão no desenho agora: ligados à cena e sem ancestral escondido. Sem alocar. */
  _reflVisibleCount() {
    const L = this._reflObjs, sc = this.engine.scene;
    let n = 0;
    const cl = this.engine.camera.layers; // o cityLod esconde andares pela máscara de camada (mods/cityLod.js): a captura do cubo também não os desenha
    if (L) for (let i = 0; i < L.length; i++) { let a = L[i]; while (a && a !== sc && a.visible) a = a.parent; if (a === sc && L[i].layers.test(cl)) n++; }
    return n;
  }

  /**
   * V8 (P11): o cubemap da sonda é estático e foi capturado com o que estava no desenho naquele instante. Se a sala dos espelhos estava fora da cena
   * (andar escondido/destacado pelo LOD, ou ainda não construída) o reflexo saía sem a sala, e variava de uma carga para outra. Pede nova captura
   * quando MAIS espelhos estão no desenho do que na última captura, ou quando um espelho no desenho está sem envMap e há sonda que o alcance.
   * (no máximo a cada 4 s; ~2 vezes por segundo, só percorre a lista de refletivos)
   */
  _reflNeedsRecapture() {
    const L = this._reflObjs;
    if (!L || !L.length || performance.now() - (this._reflCapT || 0) < 4000 || !this.viewsOf('probe').length) return false;
    // a sala volta aos poucos (o LOD religa as vistas em parcelas): espera a contagem parar de subir por 1,5 s antes de capturar
    const vn = this._reflVisibleCount(), now = performance.now();
    if (vn > (this._reflCapN || 0)) {
      if (vn !== this._reflPendN) { this._reflPendN = vn; this._reflPendT = now; } else if (now - this._reflPendT > 1500) return true;
    } else this._reflPendN = 0;
    const sc = this.engine.scene, cl = this.engine.camera.layers;
    for (let i = 0; i < L.length; i++) {
      const o = L[i];
      let a = o; while (a && a !== sc && a.visible) a = a.parent;
      if (a !== sc || !o.layers.test(cl)) continue;
      const m = o.material;
      if (!m || Array.isArray(m) || m.envMap || !m.userData?.reflective) continue;
      const e = o.matrixWorld.elements;
      if (this.envFor([e[12], e[13], e[14]])) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- picking
  pickables() {
    const list = [];
    const audio = this.layer === 'audio';
    for (const v of this.views.values()) {
      if (!v.root.visible || v._shadowOnly) continue; // telhado/andar escondido (só sombra) não recebe clique
      if (!this.layerAllows(v.e?.kind)) continue; // V8 (1.2c): camada de edição do mestre
      for (const p of v.pickables || []) if (p) list.push(p);
    }
    if (this.batcher && !audio) list.push(...this.batcher.meshes());
    return list;
  }

  /** Alfa do pixel atingido num sprite/billboard (0..1) — ou 1 se não dá para ler. */
  _alphaAt(hit) {
    const m = hit.object.material, tex = m?.map, img = tex?.image;
    if (!hit.uv || !img || !(img.width > 0) || m.userData?.noAlphaPick) return 1;
    let c = this._alphaCanvases?.get(img);
    if (c === undefined) {
      this._alphaCanvases ||= new WeakMap();
      try {
        const w = Math.min(512, img.width), hh = Math.max(1, Math.round(img.height * w / img.width));
        const cv = document.createElement('canvas'); cv.width = w; cv.height = hh;
        const g = cv.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, w, hh);
        c = { g, w, h: hh };
      } catch { c = null; }
      this._alphaCanvases.set(img, c);
    }
    if (!c) return 1;
    const u = hit.uv.x * tex.repeat.x + tex.offset.x, v = hit.uv.y * tex.repeat.y + tex.offset.y;
    const x = Math.min(c.w - 1, Math.max(0, Math.floor((u - Math.floor(u)) * c.w)));
    const y = Math.min(c.h - 1, Math.max(0, Math.floor((tex.flipY !== false ? 1 - (v - Math.floor(v)) : v - Math.floor(v)) * c.h)));
    try { return c.g.getImageData(x, y, 1, 1).data[3] / 255; } catch { return 1; }
  }

  /** Objeto sob o cursor (NDC) → { id, point, object } */
  pick(ndc, filter = null) {
    this.raycaster.setFromCamera(ndc, this.engine.camera);
    const hits = this.raycaster.intersectObjects(this.pickables(), true);
    for (const h of hits) {
      let o = h.object, id = null;
      if (o.isInstancedMesh && o.userData.batch) id = o.userData.batch.owners[h.instanceId] || null;
      while (o && !id) { id = o.userData.entityId; o = o.parent; }
      if (!id) continue;
      if (!this.isVisibleObject(h.object)) continue;
      // billboard de token: área transparente da imagem não conta como clique no token
      if (h.object.userData.billboard && this._alphaAt(h) < 0.25) continue;
      const v = this.views.get(id);
      if (!v || (filter && !filter(v.e))) continue;
      return { id, point: h.point, object: h.object, entity: v.e, view: v, distance: h.distance };
    }
    return null;
  }

  isVisibleObject(o) {
    // V7 (P3): malha original de parede dentro de um lote estático fica invisível de propósito, mas segue clicável
    while (o) { if (!o.visible && !o.userData?.lotHidden) return false; o = o.parent; }
    return true;
  }

  /**
   * Superfícies "caminháveis" (chão, mapa, props, modelos). V7 (4): com `at` = [x, z], só as que podem estar sob/sobre
   * esse ponto (raios verticais: altura do chão, tipo de piso, teto) — pelo índice espacial, em vez de todos os
   * objetos da cena (arrastar e andar em 3ª pessoa consultavam a altura a cada movimento/quadro).
   */
  surfaces(excludeId = null, at = null) {
    if (at) return this._surfacesAt(at[0], at[1], excludeId);
    const list = [this.ground];
    if (this.mapPlane.visible) list.push(this.mapPlane);
    for (const v of this.views.values()) {
      const k = v.e?.kind;
      // V5 (28): escada é chão (sobe/desce andando); os degraus também valem pelo gancho de altura (levels.js)
      if ((k === 'prop' || k === 'model' || k === 'terrain') && v.e.id !== excludeId && v.content && v.root.visible && !v._shadowOnly) list.push(v.content);
    }
    return list;
  }

  _surfMark(id) { (this._surfDirty ||= new Set()).add(id); }
  _surfDrop(id) {
    this._surfDirty?.delete(id);
    const S = this._surfIdx, en = S?.entries.get(id);
    if (!en) return;
    this._surfUncell(S, en);
    S.entries.delete(id);
  }
  _surfUncell(S, en) {
    for (const k of en.cells) S.cells.get(k)?.delete(en.v);
    en.cells.length = 0;
    S.big.delete(en.v); S.pending.delete(en.v);
  }
  /** (Re)põe uma vista no índice: caixa XZ do conteúdo → células de 8 m (grande demais = lista "sempre testa"). */
  _surfIndexView(S, v) {
    const id = v.e?.id;
    let en = S.entries.get(id);
    if (en) this._surfUncell(S, en);
    else S.entries.set(id, en = { v, content: null, cells: [], tryAt: 0 });
    en.v = v; en.content = v.content || null;
    if (!v.content) { S.pending.add(v); return; }
    // W3: matriz de mundo em dia ANTES de medir. Sem isso, um piso indexado logo ao ganhar conteúdo (antes do 1º
    // updateMatrixWorld do quadro) ficava com a caixa em y ≈ 0 (medido: Piso L0 em y 3,16 com caixa [-0,1; 0]) e fora
    // da célula certa; o raycast não o achava e o token caía até o terreno (subida de torres, 11/34 em 1 de 3 execuções).
    v.root?.updateWorldMatrix(true, true);
    const box = (this._surfBox ||= new THREE.Box3()).setFromObject(v.content);
    if (box.isEmpty()) { en.tryAt = performance.now(); S.pending.add(v); return; }
    const x0 = Math.floor((box.min.x - 0.05) / SURF_CELL), x1 = Math.floor((box.max.x + 0.05) / SURF_CELL);
    const z0 = Math.floor((box.min.z - 0.05) / SURF_CELL), z1 = Math.floor((box.max.z + 0.05) / SURF_CELL);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 256) { S.big.add(v); return; }
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const k = SURF_KEY(ix, iz);
      let c = S.cells.get(k);
      if (!c) S.cells.set(k, c = new Set());
      c.add(v); en.cells.push(k);
    }
  }
  _surfacesAt(x, z, excludeId) {
    const S = (this._surfIdx ||= { cells: new Map(), entries: new Map(), big: new Set(), pending: new Set(), q: 0 });
    const dirty = this._surfDirty;
    const list = [this.ground];
    if (this.mapPlane.visible) list.push(this.mapPlane);
    const q = ++S.q;
    const push = v => {
      if (!v || v._surfQ === q) return;
      v._surfQ = q;
      if (v.e?.id === excludeId || !v.content || !v.root.visible || v._shadowOnly || !SURF_KINDS.has(v.e?.kind)) return;
      list.push(v.content);
    };
    // o que mudou: no máximo ~200 por consulta entram no índice; o resto é testado direto (correto, só mais lento)
    if (dirty?.size) {
      let n = 0;
      for (const id of dirty) {
        const v = this.views.get(id);
        if (n < 200) { dirty.delete(id); if (v) { this._surfIndexView(S, v); n++; } else this._surfDrop(id); }
        else push(v);
      }
    }
    // pendentes (sem conteúdo ainda / sem malha): entram no índice quando o conteúdo aparece
    if (S.pending.size) {
      const now = performance.now();
      for (const v of [...S.pending]) {
        const en = S.entries.get(v.e?.id);
        if (v.content && (!en || en.content !== v.content || now - en.tryAt > 1000)) this._surfIndexView(S, v);
        if (S.pending.has(v)) push(v);
      }
    }
    for (const v of S.big) push(v);
    const c = S.cells.get(SURF_KEY(Math.floor(x / SURF_CELL), Math.floor(z / SURF_CELL)));
    if (c) for (const v of c) {
      const en = S.entries.get(v.e?.id);
      // conteúdo trocado sem aviso (mídia recarregada, LOD): testa agora e refaz a caixa na próxima consulta
      if (en && en.content !== v.content) this._surfMark(v.e.id);
      push(v);
    }
    return list;
  }

  /** Ponto no chão/superfície sob o cursor. */
  groundPoint(ndc, excludeId = null) {
    this.raycaster.setFromCamera(ndc, this.engine.camera);
    const hits = this.raycaster.intersectObjects(this.surfaces(excludeId), true);
    for (const h of hits) if (this.isVisibleObject(h.object) || h.object === this.ground) return { point: h.point, normal: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0), object: h.object };
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const p = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(plane, p)) return { point: p, normal: new THREE.Vector3(0, 1, 0) };
    return null;
  }

  /** Qualquer superfície (inclui paredes) — usado para fixar notas em paredes. */
  anySurfacePoint(ndc) {
    this.raycaster.setFromCamera(ndc, this.engine.camera);
    const objs = [...this.surfaces(), ...this.viewsOf('wall').map(v => v.root), ...this.viewsOf('door').map(v => v.root)];
    const hits = this.raycaster.intersectObjects(objs, true);
    for (const h of hits) if (h.face) return { point: h.point, normal: h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize() };
    return this.groundPoint(ndc);
  }

  /**
   * Tipo de superfície sob um ponto (para sons de passos e rastros): água > objeto/terreno/piso
   * (userData.surface do material, campo "surface" da entidade, terreno pintado) > ganchos > chão da cena.
   */
  surfaceTypeAt(x, y, z) {
    for (const v of this.viewsOf('water')) {
      const e = v.e;
      if (v.containsPoint) { if (v.containsPoint(x, y, z)) return 'water'; continue; }
      const [w, d] = e.size || [10, 10];
      const a = -(e.rotation?.[1] || 0);
      const lx = (x - e.position[0]) * Math.cos(a) - (z - e.position[2]) * Math.sin(a);
      const lz = (x - e.position[0]) * Math.sin(a) + (z - e.position[2]) * Math.cos(a);
      if (Math.abs(lx) <= w / 2 && Math.abs(lz) <= d / 2 && Math.abs(y - e.position[1]) < 1.2) return 'water';
    }
    let surface = null;
    const rc = this._surfRc || (this._surfRc = new THREE.Raycaster());
    rc.set(new THREE.Vector3(x, y + 0.6, z), new THREE.Vector3(0, -1, 0));
    rc.far = 2.5;
    const hits = rc.intersectObjects(this.surfaces(null, [x, z]), true);
    for (const h of hits) {
      if (h.object !== this.ground && !this.isVisibleObject(h.object)) continue;
      if (h.object === this.ground || h.object === this.mapPlane) break;
      let o = h.object, id = null, onTerrain = false;
      while (o && !surface) {
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        surface = o.userData?.surface || m?.userData?.surface || null;
        id ||= o.userData?.entityId;
        onTerrain ||= !!o.userData?.terrain;
        o = o.parent;
      }
      if (onTerrain && !surface) for (const tv of this.viewsOf('terrain')) { surface = tv.surfaceTypeAt?.(x, z) || null; if (surface) break; }
      const v = id && this.views.get(id);
      // a superfície da entidade vence só se o mestre escolheu: o catálogo copia o padrão da primitiva
      // (ex.: "Piso / laje" = madeira) e isso não pode anular o material escolhido (metal, carpete…)
      if (v?.e?.surface && (!surface || v.e.surface !== getPrimitive(v.e.primitive)?.surface)) surface = v.e.surface;
      if (!surface && v?.surfaceTypeAt) surface = v.surfaceTypeAt(x, z);
      if (!surface && v?.e?.kind === 'prop') surface = /wood|madeira|tabua|plank|crate|caixa|table|mesa|bridge|ponte|floor-wood/i.test(`${v.e.primitive} ${v.e.name}`) ? 'wood' : 'stone';
      break;
    }
    for (const hook of this.surfaceHooks || []) {
      try { const r = hook(x, y, z, surface); if (r) { surface = r; break; } } catch { }
    }
    if (!surface) {
      const sc = this.store.scene;
      surface = sc?.environment?.groundSurface || (sc?.weather?.type === 'snow' && (sc.weather.intensity ?? 0.5) > 0.3 ? 'snow' : null) || 'stone';
    }
    return surface;
  }

  /** Toca um passo no ponto (com a superfície certa) e avisa ouvintes (rastros na neve etc.). */
  playStep(pos, view = null) {
    const surface = this.surfaceTypeAt(pos[0], pos[1], pos[2]);
    // módulos podem tocar o próprio som de passo (variações, molhado, passos calmos): true = já tratado
    let handled = false;
    for (const h of this.stepHandlers) { try { if (h({ view, position: pos, surface })) { handled = true; break; } } catch (err) { console.warn('[passo]', err); } }
    if (!handled) this.audio?.playFootstep(pos, { surface });
    this.emit('token.step', { view, position: pos, surface });
    return surface;
  }

  /** Altura da superfície mais alta abaixo de (x, yTop, z). */
  surfaceHeightAt(x, z, fromY = 50, excludeId = null) {
    const rc = new THREE.Raycaster(new THREE.Vector3(x, fromY, z), new THREE.Vector3(0, -1, 0), 0, fromY + 10);
    const hits = rc.intersectObjects(this.surfaces(excludeId, [x, z]), true);
    let y = 0;
    for (const h of hits) if (h.object === this.ground || this.isVisibleObject(h.object)) { y = h.point.y; break; }
    for (const fn of this.heightHooks) { try { const r = fn(x, z, fromY, y, excludeId); if (Number.isFinite(r)) y = r; } catch { /* gancho com erro não derruba o movimento */ } }
    return y;
  }

  // ---------------------------------------------------------------- quadro a quadro
  /**
   * Transparente + dupla face = o three desenha em 2 passes trocando material.side e marcando
   * needsUpdate (2× por objeto por quadro) → reavalia o programa de todos. Um passe só basta aqui.
   */
  _singlePassSweep() {
    this.engine.scene.traverse(o => {
      const mats = o.material;
      if (!mats) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) if (m && m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) m.forceSinglePass = true;
    });
  }

  /**
   * Compila de uma vez (em paralelo, se o navegador deixar) os shaders de tudo o que entrou na cena,
   * inclusive o que está fora da tela: senão o 1º quadro em que a câmera vê um material novo trava
   * (≈1 s numa cidade gerada).
   */
  /**
   * Compila os shaders de um objeto novo em paralelo (KHR_parallel_shader_compile) ANTES de ele entrar na
   * cena — senão o 1º quadro em que ele aparece compila na hora e trava todos os clientes.
   */
  async warmObject(obj, opts = {}) {
    // V9 (F3P-4): durante a preparação de outra qualidade a placa recebe um lote por vez: o que nasce em jogo passa na frente
    await this._warmObj(obj, this._nextGfx ? { ...opts, priority: true } : opts, null);
    // qualidade pedida e ainda não aplicada: o que nasce agora também sai pronto para ela. Quem chamou não espera por isso (o objeto aparece
    // na qualidade da tela); quem espera é a preparação, antes de trocar (_nxJobs)
    const nx = this._nextGfx;
    if (!nx) return;
    const job = this._warmObj(obj, { ...opts, priority: true }, nx).catch(err => logLimited('warn', '[cena] preparação de objeto novo', err));
    const jobs = (this._nxJobs ||= new Set());
    jobs.add(job);
    job.finally(() => jobs.delete(job));
  }

  /**
   * V9 (F3P-4): compila tudo o que está na cena para a qualidade `next` com o jogo rodando na atual. Resolve true quando os programas estão
   * prontos e false se o pedido foi cancelado (cancelPrewarm: outro pedido, troca de cena ou teto de tempo).
   */
  async prewarmGraphics(next) {
    const R = this.engine.renderer, off = () => !!this._gfxCanceled?.has(next);
    this.cancelPrewarm();
    this._nextGfx = next;
    await this._warmObj(this.engine.scene, {}, next);
    if (!off()) await this.warmTokenNow?.();
    for (const fn of this.warmers.values()) { if (off()) break; try { await fn(); } catch { /* um módulo não para os outros */ } }
    while (!off() && this._nxJobs?.size) await Promise.all(this._nxJobs); // o que nasceu durante a preparação
    // compileAsync confere material.currentProgram, que o quadro em andamento devolve ao programa atual: quem manda é a lista de programas
    while (!off() && !R.info.programs.every(p => !p.isReady || p.isReady())) await new Promise(res => setTimeout(res, 30));
    return !off();
  }

  /** V9 (F3P-4): desiste da preparação em andamento (os lotes ainda na fila saem sem compilar). Devolve a qualidade que estava sendo preparada. */
  cancelPrewarm() {
    const nx = this._nextGfx;
    if (!nx) return null;
    (this._gfxCanceled ||= new WeakSet()).add(nx);
    this._nextGfx = null;
    return nx;
  }

  /** V9 (F3P-4): espera os programas de um lote ficarem prontos (programa já descartado não conta; teto de 10 s por lote). */
  async _programsReady(list, nx) {
    const R = this.engine.renderer, end = performance.now() + 10000;
    while (performance.now() < end && !this._gfxCanceled?.has(nx) && !list.every(p => !R.info.programs.includes(p) || !p.isReady || p.isReady())) await new Promise(res => setTimeout(res, 16));
  }

  /** V9 (F3P-4): "cena" de luzes com a CONTAGEM da qualidade `nx` (as atuais mais/menos enchimentos vazios), para o compile gerar o programa dela. */
  _nextProxy(nx) {
    const sc = this.engine.scene, st = this.engine.settings;
    this._lightProxy();
    const bud = s => { const p = s.shadows ? Math.min(MAX_SHADOW_LIGHTS, s.maxShadowLights ?? 2) : 0, m = s.maxLights ?? 12; return { sp: p, ss: Math.min(1, p), p: m, s: Math.max(2, Math.round(m / 3)) }; };
    const A = bud(st), B = bud(nx), src = this._lp.lights, out = [];
    let nP = 0, nS = 0, nPs = 0, nSs = 0;
    for (const l of src) {
      if (l.isPointLight) { nP++; if (l.castShadow) nPs++; } else if (l.isSpotLight) { nS++; if (l.castShadow) nSs++; }
      else { const g = Object.create(l); g.castShadow = l.isDirectionalLight ? !!(nx.shadows && (l.castShadow || l.userData.wantsShadow)) : l.castShadow; out.push(g); }
    }
    const P = nP + B.p + B.sp - A.p - A.sp, PS = Math.max(0, nPs + B.sp - A.sp), S = nS + B.s + B.ss - A.s - A.ss, SS = Math.max(0, nSs + B.ss - A.ss);
    const pool = (this._nxPool ||= { p: [], s: [] });
    const mk = (k, i, sh) => {
      const a = pool[k];
      while (a.length <= i) { const l = k === 'p' ? new THREE.PointLight(0xffffff, 0, 0.01, 2) : new THREE.SpotLight(0xffffff, 0, 0.01, 0.3, 0, 2); l.position.set(0, -9999, 0); l.shadow.mapSize.set(16, 16); l.updateMatrixWorld(); a.push(l); }
      a[i].castShadow = sh;
      return a[i];
    };
    for (let i = 0; i < P; i++) out.push(mk('p', i, i < PS));
    for (let i = 0; i < S; i++) out.push(mk('s', i, i < SS));
    const px = Object.create(sc);
    px.traverseVisible = cb => { for (const l of out) cb(l); };
    return px;
  }

  /** Corpo do warmObject. nx = qualidade a preparar (null = a atual, na tela). */
  async _warmObj(obj, { priority = false, gbuffer = false } = {}, nx = null) {
    const r = this.engine.renderer;
    if (!r.compileAsync || !obj) return;
    const cfg = nx || this.engine.settings, shOn = nx ? !!nx.shadows : r.shadowMap.enabled;
    if (!nx) this._ensurePads(); // K5: a contagem de luzes do programa precisa dos enchimentos (ver _ensurePads)
    // Cada par (malha, material) vira um "fantasma" (Object.create: herda geometria, instâncias, ossos)
    // com o material a compilar. Também entram as variantes do passe de SOMBRA (profundidade para sol/
    // spots, distância para luzes pontuais), que o compileAsync não cobre e que senão compilam no 1º
    // quadro em que o objeto projeta sombra. Compila em lotes pequenos e cede a vez sempre que a tarefa passa
    // de ~6 ms: nenhum quadro longo (antes ~90 ms de uma vez num carro com vários materiais), e o que já está
    // em cache não atrasa o objeto.
    const sh = nx ? { depth: shOn, dist: shOn && (nx.maxShadowLights ?? 2) > 0 } : this._shadowKindsCached();
    // V5 (T1): pares (material, variante) já compilados neste estado de sombras/luzes não passam de novo pelo
    // compileAsync — cada chamada dele varre a cena inteira atrás das luzes, e numa cidade gerada (milhares de
    // objetos com os mesmos materiais) isso virava O(N²): ~13 ms por objeto e minutos para criar/abrir a cena.
    const epoch = `${sh.depth ? 1 : 0}${sh.dist ? 1 : 0}${shOn ? 1 : 0}|${r.shadowMap.type}|${r.toneMapping}|${cfg?.maxLights ?? ''}|${shOn ? Math.min(MAX_SHADOW_LIGHTS, cfg.maxShadowLights ?? 2) : 0}`;
    const sets = (this._warmSets ||= new Map()); // V9 (F3P-4): um conjunto de "já aquecidos" por época (a qualidade preparada é outra época)
    if (!sets.has(epoch)) sets.set(epoch, new Set());
    if (!nx && this._warmEpoch !== epoch) { this._warmEpoch = epoch; this._warmed = sets.get(epoch); this._variantTried = null; if (this._lp) this._lp.t = -1e9; } // (as variantes já tentadas valem só para a época em que foram aquecidas)
    const done = sets.get(epoch);
    const jobs = [], seen = new Set();
    const sig = warmSig;
    // V8 (P5): malha com ossos (montaria/veículo) no g-buffer (SSR e GTAO): normais e metal com `skinning` são programas próprios; sem este aquecimento
    // nasciam em RENDER no 1º quadro em que uma montaria entrava na tela (kind 4 = material de substituição do g-buffer no lugar do material do objeto)
    // idem para malha SEM normais (porta/janela/vidro de geometria própria): sem o atributo o programa muda (-vertexNormals) e o passe de metal do SSR
    // (ultra) usa metalnessOff nela por até 15 quadros, até a classificação pegar o objeto novo — nascia em RENDER (metalnessOn só vai para refletivos)
    const ssrMats = this.engine.postfx?.gbufferOverrideMaterials?.() || null;
    const ssrMatsNoN = ssrMats && this.engine.postfx.gbufferOverrideMaterials({ noNormals: true });
    const ssrP = this.engine.postfx?.ssrPass, alphaOff = ssrP?._alphaOffFor ? x => ssrP._alphaOffFor(x) : null;
    // V8 (P5): no passe de metal do SSR (postfx.js _classify/_renderMetalness) malha com mapa + alphaTest vira o "metal desligado com alfa"
    // (_alphaOffFor). O _warmAlpha só o compilava numa cena vazia (0 luzes, sem sombras) — na cena real a chave é outra e o token billboard
    // compilava no 1º quadro. Aquecido aqui (kind 4, luzes/sombras reais pelo _lightProxy), uma vez por programa (lado, canal do mapa, vídeo).
    obj.traverse(o => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || o.isBatchedMesh) return;
      // tipo C: com `gbuffer` (warmGbuffer) toda malha com normais entra no g-buffer, não só as com ossos
      // V8 (P5): instanciadas (pneus/aros dos veículos, folhas no chão) também: o programa `instancing` do g-buffer é próprio e nascia em RENDER no 1º carro
      if (ssrMats && (o.isSkinnedMesh || o.isInstancedMesh || (gbuffer && o.isMesh && o.geometry?.attributes?.normal))) for (const sm of ssrMats) { const k4 = 'S' + sm.uuid + sig(o); if (!seen.has(k4)) { seen.add(k4); if (!done.has(k4)) jobs.push([o, sm, 4, null, k4]); } }
      else if (ssrMatsNoN && o.isMesh && !o.geometry?.attributes?.normal) for (const sm of ssrMatsNoN) { const k4 = 'S' + sm.uuid + sig(o) + 'n'; if (!seen.has(k4)) { seen.add(k4); if (!done.has(k4)) jobs.push([o, sm, 4, null, k4]); } }
      // V8 (P5): materiais de substituição dos módulos (máscara de cobertura): mesma regra do render deles (sem ajudantes, céu, água, sem profundidade)
      if (this.overrideWarm.size && o.isMesh && !o.userData.helper && !o.userData.isSky && !o.userData.isWater && !o.userData.noCover && !o.userData.noDepth && o.onBeforeRender === THREE.Object3D.prototype.onBeforeRender) {
        for (const om of this.overrideWarm) { const ko = 'O' + om.uuid + sig(o) + (o.geometry?.attributes?.normal ? '' : 'n'); if (!seen.has(ko)) { seen.add(ko); if (!done.has(ko)) jobs.push([o, om, 4, null, ko]); } }
      }
      for (const m of [].concat(o.material || [])) {
        if (!m) continue;
        // mesma regra da varredura (_singlePassSweep), já antes de compilar: senão o three desenha em 2 passadas
        // alternando o lado e compila variantes que só existem até a varredura pegar o material
        if (!gbuffer) { // tipo C: no reaquecimento do g-buffer o material próprio e as sombras já estão aquecidos
          if (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) m.forceSinglePass = true;
          const k = m.uuid + sig(o) + (m.transparent ? 't' : '') + m.side;
          if (!seen.has(k)) { seen.add(k); if (!done.has(k)) jobs.push([o, m, 0, null, k]); }
        }
        if (alphaOff && o.isMesh && !Array.isArray(o.material) && !o.isInstancedMesh && !o.isSkinnedMesh && !o.userData.noDepth && o.geometry?.attributes?.normal && m.alphaTest > 0 && m.map) { const ka = 'A' + m.side + (m.map.channel || 0) + (m.map.isVideoTexture ? 'v' : '') + sig(o); if (!seen.has(ka)) { seen.add(ka); if (!done.has(ka)) jobs.push([o, alphaOff(m), 4, null, ka]); } }
        if (gbuffer || !o.castShadow || !o.isMesh || !m.visible) continue;
        for (const dist of [false, true]) {
          if (!(dist ? sh.dist : sh.depth)) continue;
          const custom = dist ? o.customDistanceMaterial : o.customDepthMaterial;
          const ks = (custom ? custom.uuid : (dist ? 'D' : 'd') + m.uuid) + sig(o) + m.side;
          if (!seen.has(ks)) { seen.add(ks); if (!done.has(ks)) jobs.push(custom ? [o, custom, 3, m, ks] : [o, m, dist ? 2 : 1, null, ks]); }
        }
      }
    });
    if (!jobs.length) return;
    const yieldTask = () => new Promise(res => setTimeout(res, 0));
    let slice = performance.now();
    // texturas novas sobem para a GPU uma por tarefa (senão o 1º quadro envia todas de uma vez: modelos
    // com várias texturas 2K travam centenas de ms)
    if (r.initTexture) {
      const texs = new Set();
      for (const [, m] of jobs) for (const k in m) { const t = m[k]; if (t?.isTexture && !t.isRenderTargetTexture && t.version > 0 && t.image && t.image.complete !== false && !r.properties.get(t).__webglInit) texs.add(t); }
      for (const t of texs) { try { r.initTexture(t); } catch { } if (performance.now() - slice > 6) { await yieldTask(); slice = performance.now(); } }
    }
    this._warmRT ||= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const waits = []; let proxy = null;
    for (let i = 0; i < jobs.length; i += 2) {
      if (nx && this._gfxCanceled?.has(nx)) break;
      if (performance.now() - slice > 6) { await yieldTask(); slice = performance.now(); } // só cede a vez quando a tarefa pesou (lotes já em cache saem de graça)
      const batch = jobs.slice(i, i + 2);
      // V5 (T1): poucos lotes na placa de cada vez (fila de compilação curta). Com centenas de pedidos de uma vez, o 1º
      // shader que alguém usasse sem pré-aquecer (névoa, céu, sombra…) esperava a fila TODA — dezenas de segundos parados
      waits.push(this._compileGate(priority, () => {
        if (nx && this._gfxCanceled?.has(nx)) return null; // V9 (F3P-4): pedido cancelado: o lote sai sem compilar
        const g = new THREE.Group();
        const temps = [];
        for (const [o, m, kind, src] of batch) {
          const p = Object.create(o);
          p.children = [];
          // material de sombra próprio do objeto: o passe de sombra também copia lado/mapa/alphaTest para ele
          if (kind === 3) { this._shadowState(m, src); p.material = m; }
          else p.material = kind === 4 ? m : kind ? this._shadowMirror(m, kind === 2, temps.length) : m;
          if (kind === 1 || kind === 2) temps.push(p.material);
          g.children.push(p);
        }
        const prev = r.getRenderTarget();
        r.setRenderTarget(this._warmRT); // variante do alvo HDR (cor linear, sem tonemapping), a que a cena usa
        let pr;
        const en = r.shadowMap.enabled, nPr = r.info.programs.length;
        if (nx) r.shadowMap.enabled = shOn; // sem nx vale o estado da hora, como antes
        try { pr = Promise.resolve(r.compileAsync(g, this.engine.camera, nx ? (proxy ||= this._nextProxy(nx)) : this._lightProxy())).catch(() => { }); } catch { pr = Promise.resolve(); }
        r.shadowMap.enabled = en;
        r.setRenderTarget(prev);
        // V9 (F3P-4): o quadro em andamento devolve material.currentProgram ao programa atual e o compileAsync resolve cedo: a vez só passa quando ESTES programas ficam prontos
        if (nx) { for (const j of batch) done.add(j[4]); pr = this._programsReady(r.info.programs.slice(nPr), nx); }
        // o espelho de sombra é reaproveitado: não segura texturas do objeto
        for (const t of temps) { t.map = t.alphaMap = t.displacementMap = null; t.clippingPlanes = null; }
        return pr;
      }));
    }
    await Promise.all(waits);
    if (!nx && this._warmEpoch === epoch) for (const j of jobs) done.add(j[4]); // (com nx as chaves entram lote a lote, só as compiladas)
  }

  /**
   * V8 (P5, tipo C): passes do g-buffer novos (SSR/GTAO ligados com a cena aberta). O programa de um material de substituição (normais,
   * metal ligado/desligado) depende só do TIPO da malha (instâncias, ossos, morph, normais) e das luzes da cena — o do metal com alfa
   * (_alphaOffFor), também do lado e do canal do mapa. Um fantasma por tipo basta: varre a cena e os andares destacados pelo LOD.
   * Devolve a promessa do fim (o postfx só liga o passe novo depois dela).
   */
  warmGbuffer() {
    const g = new THREE.Group(), seen = new Set();
    const add = o => {
      if (!o.isMesh || o.isBatchedMesh || !o.material) return;
      const m = Array.isArray(o.material) ? null : o.material;
      const a = m && m.alphaTest > 0 && m.map && !o.isInstancedMesh && !o.isSkinnedMesh ? 'A' + m.side + (m.map.channel || 0) + (m.map.isVideoTexture ? 'v' : '') : '';
      const k = warmSig(o) + (o.geometry?.attributes?.normal ? '' : 'n') + (o.morphTargetInfluences?.length || '') + a + (o.userData.helper || o.userData.isSky || o.userData.isWater || o.userData.noCover || o.userData.noDepth ? 'x' : '');
      if (seen.has(k)) return;
      seen.add(k);
      const p = Object.create(o); // fantasma (mesma geometria, instâncias, ossos), como warmXray
      p.children = [];
      g.children.push(p);
    };
    this.engine.scene.traverse(add);
    for (const v of this.views.values()) if (v._lodDetached) (v.content || v.root)?.traverse?.(add);
    return g.children.length ? this.warmObject(g, { gbuffer: true }).catch(() => { }) : Promise.resolve();
  }

  /**
   * V8: o material de substituição `m` (variante da bolha transparente, engine/xray.js) já está compilado para a malha `o`? Se não, pede o
   * aquecimento (fantasma da malha com `m`, mesma chave de programa: luzes, instâncias, ossos) uma única vez e devolve false: quem chama deixa a
   * malha com o material atual até o compile terminar, em vez de compilar no quadro (programa RENDER). Sem compileAsync não há o que esperar.
   */
  variantReady(o, m) {
    const r = this.engine.renderer;
    if (!r.compileAsync) return true;
    const k = m.uuid + warmSig(o) + (m.transparent ? 't' : '') + m.side;
    if (this._warmed?.has(k) || this._variantTried?.has(k)) return true;
    const pend = (this._variantPend ||= new Set());
    if (pend.has(k)) return false;
    pend.add(k);
    const g = new THREE.Group(), p = Object.create(o);
    p.children = []; p.material = m;
    g.children.push(p);
    const tried = (this._variantTried ||= new Set()); // preso à época atual: um aquecimento da época anterior que termina tarde escreve no conjunto descartado
    this.warmObject(g).catch(() => { }).finally(() => { pend.delete(k); tried.add(k); }); // uma tentativa por época: se falhar não fica tentando para sempre
    return false;
  }

  /**
   * V5 (T1): "cena" para o compile do three só com as luzes (cache de 1 s), herdando névoa/ambiente da cena real. O
   * compile percorre a cena-alvo inteira atrás das luzes a CADA chamada; com milhares de objetos e um lote por vez,
   * isso somava minutos ao criar uma cidade.
   */
  _lightProxy() {
    const sc = this.engine.scene, now = performance.now();
    let L = this._lp;
    if (!L || L.scene !== sc) {
      const proxy = Object.create(sc);
      L = this._lp = { proxy, scene: sc, lights: [], t: -1e9 };
      proxy.traverseVisible = cb => { for (const l of L.lights) cb(l); };
    }
    if (now - L.t > 1000) { const list = []; sc.traverseVisible(o => { if (o.isLight) list.push(o); }); L.lights = list; L.t = now; }
    return L.proxy;
  }

  /** No máximo 2 lotes de compilação pendentes de cada vez (os outros esperam a vez, em ordem). */
  _compileGate(priority, fn) {
    const q = (this._cq ||= { busy: 0, wait: [] });
    const run = () => {
      q.busy++;
      let p;
      try { p = fn(); } catch { p = null; }
      return Promise.resolve(p).finally(() => { q.busy--; const n = q.wait.shift(); if (n) n(); });
    };
    if (q.busy < (this._nextGfx ? 1 : (this._gateMax || 2))) return run(); // Pacote K: 4 lotes durante o overlay de aquecimento; V9 (F3P-4): 1 enquanto prepara outra qualidade
    return new Promise(res => { const go = () => res(run()); if (priority) q.wait.unshift(go); else q.wait.push(go); });
  }

  /** _shadowKinds com validade curta (varre a cena; warmObject roda uma vez por objeto criado). */
  _shadowKindsCached() {
    const now = performance.now();
    if (!this._shKinds || now - this._shKindsT > 250) { this._shKinds = this._shadowKinds(); this._shKindsT = now; }
    return this._shKinds;
  }

  /** Que passes de sombra existem agora (os enchimentos de _padLights garantem o mesmo nº sempre). */
  _shadowKinds() {
    const out = { depth: false, dist: false };
    if (!this.engine.renderer.shadowMap.enabled) return out;
    this.engine.scene.traverseVisible(o => {
      if (!o.isLight || !o.castShadow) return;
      if (o.isPointLight) out.dist = true; else out.depth = true;
    });
    return out;
  }

  /** Material de profundidade/distância com o mesmo estado que o WebGLShadowMap montaria para `m`. */
  _shadowMirror(m, dist, slot) {
    const mats = (this._shadowMirrors ||= new Map());
    // poucos materiais reaproveitados (um por vaga do lote): o programa sai das propriedades, não da instância
    const key = (dist ? 'D' : 'd') + slot;
    let t = mats.get(key);
    if (!t) { t = dist ? new THREE.MeshDistanceMaterial() : new THREE.MeshDepthMaterial(); mats.set(key, t); }
    return this._shadowState(t, m);
  }

  /** Copia para `t` o estado que o WebGLShadowMap aplica ao material de sombra de quem usa `m`. */
  _shadowState(t, m) {
    const flip = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
    t.visible = m.visible;
    t.wireframe = m.wireframe;
    t.side = m.shadowSide ?? flip[m.side];
    t.alphaMap = m.alphaMap;
    t.alphaTest = m.alphaToCoverage === true ? 0.5 : m.alphaTest;
    t.map = m.map;
    t.clipShadows = m.clipShadows;
    t.clippingPlanes = m.clippingPlanes;
    t.clipIntersection = m.clipIntersection;
    t.displacementMap = m.displacementMap;
    t.displacementScale = m.displacementScale;
    t.displacementBias = m.displacementBias;
    return t;
  }

  _warmShaders() {
    const r = this.engine.renderer;
    // a cena é desenhada num alvo HDR (cor linear, sem tonemapping): compila ESSA variante, não a da tela
    this._warmRT ||= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const prev = r.getRenderTarget();
    r.setRenderTarget(this._warmRT);
    try { (r.compileAsync ? r.compileAsync(this.engine.scene, this.engine.camera) : Promise.resolve(r.compile(this.engine.scene, this.engine.camera))).catch(() => { }); } catch { }
    r.setRenderTarget(prev);
  }

  _tick(dt, t) {
    if ((this._sweepT = (this._sweepT || 0) + dt) > 1) { this._sweepT = 0; this._singlePassSweep(); }
    if (this._warmAt && performance.now() > this._warmAt) { this._warmAt = 0; this._singlePassSweep(); this.progressive.enqueue('varredura', async () => this._warmShaders()); this.progressive.start(); } // K3: pela fila, não síncrono no quadro
    if (this._wallsDirty) this._rebuildWalls();
    if (this._segDirty) this.rebuildSegments();
    this._warmBatches();
    const cam = this.engine.camera;
    for (const v of this.views.values()) {
      if (v.tick && !v._lodSleep) { // _lodSleep: NPC dentro de construção escondida pelo LOD (mods/cityLod.js)
        // V7 (P6): prop tirado da cena pelo LOD não é desenhado; anda só a cada ~0,5 s, com o tempo acumulado (a volta
        // à vista recebe o estado certo de uma vez). Antes, ~2.100 props fora da cena eram chamados todo quadro.
        let d = dt;
        // (fase inicial aleatória: sem ela, todos os props saídos juntos batiam no mesmo quadro — um pico de chamadas)
        if (v._lodDetached && v.e?.kind === 'prop') { if ((v._lodAcc = (v._lodAcc ?? Math.random() * 0.5) + dt) < 0.5) continue; d = v._lodAcc; v._lodAcc = 0; }
        try { v.tick(d, t, cam); } catch (err) { logLimited('error', '[tick] ' + (v.e?.kind || ''), err); }
      }
    }
    // luzes presas a tokens
    for (const v of this.viewsOf('light')) {
      const att = v.e.attachTo && this.views.get(v.e.attachTo);
      if (att) v.root.position.copy(att.displayPos).add(new THREE.Vector3(0, 1.5, 0));
    }
    // chão padrão some quando há um mapa 3D importado (evita z-fighting); continua servindo para raycast
    const hasMap = this.viewsOf('model').some(v => v.content);
    this.groundMat.visible = !hasMap;
    if (this._reverbDirty) {
      this._reverbDirty = false;
      this.audio?.setReverbZones(this.viewsOf('reverb').map(v => v.zone()));
    }
    if (!this._reflectDirty && (this._rcT = (this._rcT || 0) + dt) > 0.5) { this._rcT = 0; if (this._reflNeedsRecapture()) this._reflectDirty = true; }
    if (this._reflectDirty) {
      this._reflectDirty = false;
      setTimeout(() => this.captureProbes(true), 400);
    }
    this._updateShadowBudget();
    this._throttlePointShadows();
    // grade acompanha a luz do dia e o foco da câmera
    if (this.gridBase) this.gridMat.uniforms.color.value.copy(this.gridBase).multiplyScalar(0.3 + 0.7 * (this.environment.daylight ?? 1));
    this.gridMat.uniforms.fadeCenter.value.copy(this.focus || new THREE.Vector3());
    this.gridMat.uniforms.fadeDist.value = Math.max(40, cam.position.distanceTo(this.focus || new THREE.Vector3()) * 2.5);
  }

  /** Limita luzes pontuais/spot com sombra às N mais próximas do foco (estável para evitar recompilar). */
  _updateShadowBudget() {
    this._budgetT = (this._budgetT || 0) + 1;
    if (this._budgetT % 15 !== 0 && !this._lightsDirty) return;
    this._lightsDirty = false;
    const shadowsOn = this.engine.settings.shadows;
    const focus = this.focus || new THREE.Vector3();
    this._applyLightBudget(focus);
    // luz desligada (intensidade base 0: disjuntor, entulho) não disputa sombra — o enchimento completa a contagem
    const wants = [...this.lights].filter(l => l.visible && l.userData.wantsShadow && !l.isDirectionalLight && (l.userData.baseIntensity ?? l.intensity) > 0);
    // histerese: quem já projeta sombra leva vantagem (evita luzes "piscando" a sombra ao mover a câmera)
    const score = l => l.getWorldPosition(new THREE.Vector3()).distanceTo(focus) * (l.castShadow ? 0.7 : 1);
    wants.sort((a, b) => score(a) - score(b));
    // cada sombra de luz pontual ocupa uma unidade de textura em TODO material iluminado (limite: 16);
    // muitas sombras + materiais com várias texturas (terreno) estouram o limite e o shader não compila.
    // Pontuais e spots têm orçamentos separados para o nº de cada tipo ficar fixo (ver _padLights).
    const { point: budget, spot: budgetS } = this._shadowBudgets();
    let nP = 0, nS = 0;
    for (const l of wants) l.castShadow = l.isSpotLight ? nS++ < budgetS : nP++ < budget;
    // direcionais de entidade (o sol do ambiente fica fora desta lista): no máximo 1 com sombra — cada sombra ocupa
    // uma unidade de textura em TODO material e o limite da GPU é 16 (estourar = shader que não liga)
    let nD = 0;
    for (const l of this.lights) if (!l.userData.wantsShadow || l.isDirectionalLight) l.castShadow = shadowsOn && !!l.userData.wantsShadow && (!l.isDirectionalLight || nD++ < 1);
  }

  _shadowBudgets() {
    if (!this.engine.settings.shadows) return { point: 0, spot: 0 };
    const p = Math.min(MAX_SHADOW_LIGHTS, this.engine.settings.maxShadowLights ?? 2);
    return { point: p, spot: Math.min(1, p) };
  }

  /**
   * Nº de luzes do shader SEMPRE constante: cada material compila com o número de luzes pontuais, spots e
   * sombras da cena — se ele muda (o mestre cria uma tocha, uma luz some pela visão/andar), TODOS os
   * materiais recompilam e todo mundo trava segundos. Completa com luzes "vazias" (intensidade 0, longe)
   * até o orçamento da qualidade. Roda logo antes de desenhar, depois de tudo que mexe em visibilidade.
   */
  /**
   * K5: o programa leva a contagem de luzes da cena INCLUINDO os enchimentos de _padLights (alta: 17 pontuais, 5 spots,
   * 2 + 1 com sombra). Um molde compilado antes de existirem enchimentos saía com 6 pontuais e 0 spots, e o 1º token
   * real compilava de novo na 1ª visualização (~1 s). Antes de qualquer compilação, os enchimentos são montados (é
   * idempotente: os pools são reaproveitados) e a lista de luzes do compile é refeita se algum enchimento nasceu agora.
   */
  _ensurePads() {
    const count = () => { let c = 0; for (const a of Object.values(this._pads || {})) c += a.length; return c; };
    const before = count();
    // K5: o mapa de ambiente também entra na chave (envMap). Ele só nasce no 1º update do ambiente (quadro); um
    // molde compilado antes sai sem ele e o 1º token real compilava de novo. Monta-o aqui se ainda não existe.
    if (!this.engine.scene.environment && this.environment?.settings) this.environment.update(0);
    if (!this._padsBudgeted) { this._padsBudgeted = true; this._applyLightBudget(this.focus || new THREE.Vector3()); }
    this._padLights();
    if (count() !== before && this._lp) this._lp.t = -1e9;
  }

  _padLights() {
    const st = this.engine.settings;
    const maxP = st.maxLights ?? 12, maxS = Math.max(2, Math.round(maxP / 3));
    const { point: shP, spot: shS } = this._shadowBudgets();
    let rP = 0, rS = 0, rPsh = 0, rSsh = 0;
    for (const l of this.lights) {
      if (!l.visible || !(l.isPointLight || l.isSpotLight)) continue;
      // V8 (P17): só conta a luz que está DENTRO da cena (a cadeia de pais chega a engine.scene): a vista destacada pelo
      // cityLod (NPC com luz própria escondido) tem pais visíveis mas fica fora do desenho; contá-la tiraria um enchimento e
      // mudaria o nº de luzes do shader (todos os materiais recompilariam = travada)
      let on = !!l.parent, top = l;
      for (let p = l.parent; p; p = p.parent) { top = p; if (!p.visible) { on = false; break; } }
      if (!on || top !== this.engine.scene) continue;
      if (l.isSpotLight) { rS++; if (l.castShadow && st.shadows) rSsh++; } else { rP++; if (l.castShadow && st.shadows) rPsh++; }
    }
    const pool = (key, n, make) => {
      const arr = (this._pads ||= {})[key] ||= [];
      while (arr.length < n) { const l = make(); l.userData._pad = true; this.engine.scene.add(l); if (l.target) this.engine.scene.add(l.target); arr.push(l); }
      return arr;
    };
    const mkP = shadow => () => {
      const l = new THREE.PointLight(0xffffff, 0, 0.01, 2);
      l.position.set(0, -9999, 0);
      l.castShadow = shadow;
      if (shadow) { l.shadow.mapSize.set(16, 16); l.shadow.camera.far = 0.02; l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; }
      return l;
    };
    const mkS = shadow => () => {
      const l = new THREE.SpotLight(0xffffff, 0, 0.01, 0.3, 0, 2);
      l.position.set(0, -9999, 0); l.target.position.set(0, -10000, 0);
      l.castShadow = shadow;
      if (shadow) { l.shadow.mapSize.set(16, 16); l.shadow.camera.far = 0.02; l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; }
      return l;
    };
    // sombras primeiro (também contam como luzes do tipo), depois as comuns até o total fixo
    const fill = (key, need, max, make) => { const arr = pool(key, max, make); arr.forEach((l, i) => { l.visible = i < need; }); return Math.max(0, Math.min(need, max)); };
    const padPsh = fill('psh', Math.max(0, shP - rPsh), shP, mkP(true));
    const padSsh = fill('ssh', Math.max(0, shS - rSsh), shS, mkS(true));
    fill('p', Math.max(0, maxP + shP - rP - padPsh), maxP + shP, mkP(false));
    fill('s', Math.max(0, maxS + shS - rS - padSsh), maxS + shS, mkS(false));
  }

  /**
   * Sombra de luz pontual = a cena desenhada 6 vezes (cubo). Tochas e lâmpadas quase nunca se mexem,
   * então o cubo só é redesenhado quando algo muda no alcance da luz: a própria luz, um token/veículo
   * (ou a câmera, se há token perto — o billboard gira com ela), uma porta/janela abrindo; e, por
   * garantia, a cada SHADOW_REFRESH quadros (animações de objetos).
   */
  /**
   * V7 (4): vistas que podem mexer e afetar sombras (tokens, portas, janelas, água, objetos com animação/veículos) e
   * as árvores (vento). Antes, as duas checagens de sombra varriam TODAS as vistas por quadro (e por luz com sombra),
   * pedindo a posição no mundo de cada uma — ~3 mil objetos parados numa cidade. Refeita a cada ~0,5 s ou se o nº de
   * vistas mudar; um objeto parado que o mestre move entra pela atualização "de garantia" das sombras.
   */
  _moverList() {
    const now = performance.now();
    if (this._movers && this._moversN === this.views.size && now - this._moversT < 500) return this._movers;
    const movers = [], trees = [];
    for (const v of this.views.values()) {
      const e = v.e, k = e?.kind;
      if (k === 'token') { movers.push(v); continue; }
      if (!v.tick || k === 'light' || k === 'note' || v._lodDetached) continue; // V7 (P6): fora da cena não projeta sombra
      if (k === 'prop') {
        if (e.primitive === 'tree') trees.push(v);
        const p = v.parts;
        if (!(v._primTick || v.mixer || (p && (p.lid || p.glow || p.stick || p.button)) || /^(veh|mount):/.test(e.primitive || ''))) continue;
      }
      movers.push(v);
    }
    this._movers = movers; this._trees = trees; this._moversN = this.views.size; this._moversT = now;
    return movers;
  }

  _throttlePointShadows() {
    const f = (this._shF = (this._shF || 0) + 1);
    const lp = (this._shLp ||= new THREE.Vector3()), tp = (this._shTp ||= new THREE.Vector3());
    const cam = this.engine.camera.position;
    let due = null;
    for (const l of this.lights) {
      if (l.isDirectionalLight || l.isHemisphereLight || !l.shadow) continue;
      const sh = l.shadow, u = l.userData;
      sh.autoUpdate = false;
      if (!l.castShadow) { u._shSig = null; continue; }
      l.getWorldPosition(lp);
      const r = (l.distance || 15) + 1.5, r2 = r * r;
      let sig = lp.x * 7.13 + lp.y * 13.37 + lp.z * 3.71 + sh.mapSize.x, near = false;
      for (const v of this._moverList()) {
        const tok = v.e?.kind === 'token';
        if (!tok && !v.tick) continue;
        v.root.getWorldPosition(tp);
        if (tp.distanceToSquared(lp) > r2 || !v.root.visible) continue;
        sig += tp.x * 1.31 + tp.y * 2.93 + tp.z * 5.17 + v.root.rotation.y * 0.71 + (v.openT ?? v.angle ?? 0) * 17.3 + (v.e?.facing || 0) * 0.37;
        if (tok) near = true;
      }
      if (near) sig += cam.x * 0.37 + cam.y * 0.91 + cam.z * 0.53;
      if (sig !== u._shSig) {
        u._shSig = sig; u._shF = f;
        sh.needsUpdate = true;
      } else if (f - (u._shF || 0) >= SHADOW_REFRESH && (!due || u._shF < due.userData._shF)) due = l;
    }
    // atualização "por garantia": uma luz por quadro (a mais antiga) — antes todas venciam juntas e aquele
    // quadro desenhava vários cubos de sombra de uma vez (um soluço a cada 12 quadros)
    if (due) { due.userData._shF = f; due.shadow.needsUpdate = true; }
  }

  /**
   * Sombra do sol = a cena inteira desenhada de cima a cada quadro (numa cidade, ~15% do quadro). Agora só é
   * redesenhada quando muda algo que a afeta — direção do sol, foco/alcance da sombra, algo que se move no
   * alcance (tokens, veículos, portas) ou a câmera, se há token perto (os billboards giram com ela) — e, por
   * garantia, a cada 2 quadros com tokens/vento (animações, árvores balançando) ou a cada 8 com tudo parado.
   */
  _throttleSunShadow() {
    const sun = this.environment?.sun;
    if (!sun?.shadow) return;
    const sh = sun.shadow;
    sh.autoUpdate = false;
    if (!sun.castShadow || !sun.visible || !this.engine.renderer.shadowMap.enabled) return;
    const f = (this._sunF = (this._sunF || 0) + 1);
    const sp = sun.position, tp = sun.target.position, sc = sh.camera;
    // direção quantizada: o sol andando com o relógio não refaz a cada quadro. Com o relógio correndo
    // (environment.timeRunning) os passos são 4× menores (sombra desliza em vez de pular), mas o sol sozinho
    // redesenha no máximo a cada 3 quadros — o custo cresce com a velocidade do tempo, não com o FPS
    const run = !!this.environment.timeRunning, qk = run ? 2000 : 500;
    const q = v => Math.round(v * qk) / qk;
    const dl = Math.hypot(sp.x - tp.x, sp.y - tp.y, sp.z - tp.z) || 1;
    const sunSig = q((sp.x - tp.x) / dl) * 7.1 + q((sp.y - tp.y) / dl) * 13.3 + q((sp.z - tp.z) / dl) * 3.7 + tp.x * 1.9 + tp.z * 5.3;
    let sig = sc.right * 11.7;
    const r2 = (sc.right * 1.2) ** 2, w = (this._sunW ||= new THREE.Vector3());
    let movers = false, trees = false;
    const list = this._moverList();
    // árvores balançam com o vento também na sombra
    for (const v of this._trees) if (v.e?.position && (v.e.position[0] - tp.x) ** 2 + (v.e.position[2] - tp.z) ** 2 <= r2) { trees = true; break; }
    for (const v of list) {
      const tok = v.e?.kind === 'token';
      if (!tok && !v.tick) continue;
      if (!v.root.visible) continue;
      v.root.getWorldPosition(w);
      if ((w.x - tp.x) ** 2 + (w.z - tp.z) ** 2 > r2) continue;
      sig += w.x * 1.31 + w.y * 2.93 + w.z * 5.17 + v.root.rotation.y * 0.71 + (v.openT ?? v.angle ?? 0) * 17.3 + (v.e?.facing || 0) * 0.37;
      if (tok) movers = true;
    }
    if (movers) { const c = this.engine.camera; sig += c.position.x * 0.37 + c.position.y * 0.91 + c.position.z * 0.53 + c.rotation.y * 3.3; }
    const wind = this.environment.wind;
    // V7 (P3): com token perto, a garantia era a cada 2 quadros (metade dos quadros); agora a cada 4 (medido 50% → 25%)
    const period = movers ? 4 : (trees && wind && Math.hypot(wind[0] || 0, wind[1] || 0) > 0.05) ? 2 : 8;
    const gap = f - (this._sunLast || 0);
    // V7 (P3): com alguém se mexendo perto da sombra, a assinatura muda quase todo quadro (posição/giro de NPC e
    // câmera) e o sol era redesenhado em ~metade dos quadros (medido 50%). Agora essa mudança espera 3 quadros; a
    // direção do sol e a garantia de período continuam como antes.
    const minGap = movers ? 3 : 1;
    // W3: a posição do alvo oscila no último bit (±1e-15) a cada quadro (ajuste do OrbitControls), então a
    // comparação exata marcava a sombra em todo quadro. Diferença abaixo de 1e-6 não muda nada visível.
    const dirMoved = this._sunDirSig === undefined || Math.abs(sunSig - this._sunDirSig) > 1e-6;
    if ((sig !== this._sunSig && gap >= minGap) || (dirMoved && (!run || gap >= 3)) || gap >= period) {
      this._sunSig = sig; this._sunDirSig = sunSig; this._sunLast = f;
      sh.needsUpdate = true;
    }
  }

  /**
   * Orçamento de luzes: só as N luzes pontuais (e M spots) mais relevantes para a câmera ficam
   * acesas no shader. O número de luzes visíveis fica CONSTANTE (troca-se quais), então os
   * shaders não recompilam ao andar pelo mapa — e cada pixel calcula no máximo N luzes.
   */
  _applyLightBudget(focus) {
    const maxP = this.engine.settings.maxLights ?? 12;
    const maxS = Math.max(2, Math.round(maxP / 3));
    const pts = [], spots = [];
    const wp = new THREE.Vector3();
    for (const l of this.lights) {
      if (l.isDirectionalLight || l.isHemisphereLight || l.isAmbientLight) continue;
      let on = true;
      for (let p = l.parent; p; p = p.parent) if (!p.visible) { on = false; break; }
      if (!on) continue;
      (l.isSpotLight ? spots : pts).push(l);
    }
    const pick = (list, n) => {
      if (list.length <= n) { for (const l of list) { l.visible = true; l.userData.budgetDimT = 1; } return; }
      const score = l => {
        const d = l.getWorldPosition(wp).distanceTo(focus);
        const reach = Math.max(2, l.distance || 12);
        const off = (l.userData.baseIntensity ?? l.intensity) <= 0 ? 1000 : 0; // desligadas por último
        return off + d / reach * (l.visible ? 0.85 : 1); // histerese
      };
      for (const l of list) l.userData._bs = score(l);
      list.sort((a, b) => a.userData._bs - b.userData._bs);
      // luzes perto do limite do orçamento ficam mais fracas: quando uma troca de lugar com outra,
      // as duas estão quase apagadas — nada de "pontos de luz piscando" ao mover a câmera
      const next = list[n].userData._bs;
      list.forEach((l, i) => {
        const was = l.visible;
        l.visible = i < n;
        const m = Math.max(0, Math.min(1, (next - l.userData._bs) / 0.35));
        l.userData.budgetDimT = l.visible ? m * m * (3 - 2 * m) : 0;
        if (l.visible && !was) l.userData.budgetDim = 0; // entra apagada e acende aos poucos
      });
    };
    pick(pts, maxP);
    pick(spots, maxS);
  }

  /**
   * V7 (4): raízes de objetos/paredes/portas/janelas/modelos cuja caixa não toca a região da água na tela (com
   * folga) — escondidas só durante o pré-passe (quem chama devolve `visible`). Caixas em cache por vista (refeitas
   * quando a entidade muda ou o conteúdo troca; no máximo 300 por quadro). Raiz com luz dentro nunca sai (mudaria a
   * contagem de luzes do shader); veículos/montarias e animados também ficam.
   */
  _waterCull(waters) {
    const out = [];
    if (this.waterCull === false || waters.some(v => v.water.shape === 'ocean')) return out; // waterCull = false: tudo (comparação)
    const box = (this._wBox ||= new THREE.Box3()).makeEmpty(), tmp = (this._wBox2 ||= new THREE.Box3());
    for (const v of waters) box.union(tmp.setFromObject(v.root));
    if (box.isEmpty()) return out;
    box.min.x -= 2; box.min.z -= 2; box.max.x += 2; box.max.z += 2; box.min.y -= 10; box.max.y += 3;
    let budget = 300;
    for (const v of this.views.values()) {
      if (!WATER_CULL_KINDS.has(v.e?.kind) || !v.root.visible || !v.root.parent) continue;
      let c = v._wCull;
      if (!c || c.content !== v.content || c.ver !== v._wVer) {
        if (budget-- <= 0) continue;
        if (v.mixer || v._primTick || /^(veh|mount):/.test(v.e.primitive || '')) { v._wCull = { skip: true, content: v.content, ver: v._wVer }; continue; }
        let light = false;
        v.root.traverse(o => { if (o.isLight) light = true; });
        const b = tmp.setFromObject(v.root);
        c = v._wCull = { content: v.content, ver: v._wVer, skip: light || b.isEmpty(), box: b.isEmpty() ? null : b.clone() };
      }
      if (c.skip || c.box.intersectsBox(box)) continue;
      v.root.visible = false;
      out.push(v.root);
    }
    return out;
  }

  /** V7 (4): caixa XZ (com folga) de cada água, em cache por vista (refeita quando a entidade muda). */
  _waterBoxes(waters) {
    const out = (this._wbOut ||= []);
    out.length = 0;
    const tmp = (this._wBox3 ||= new THREE.Box3());
    for (const v of waters) {
      if (!v._wbox || v._wboxVer !== v._wVer || v._wboxW !== v.water) {
        tmp.setFromObject(v.root);
        v._wbox = tmp.isEmpty() || v.water?.shape === 'ocean' ? null : [tmp.min.x - 1, tmp.min.z - 1, tmp.max.x + 1, tmp.max.z + 1]; // oceano: sem caixa (segue a câmera)
        v._wboxVer = v._wVer; v._wboxW = v.water;
      }
      out.push(v._wbox);
    }
    return out;
  }

  /** Pré-passe de profundidade (sem água/partículas) para espuma e cáusticas da água. */
  _preRender() {
    this._lots?.sync(); // V7 (P3): lotes de paredes refeitos antes de desenhar
    this._inst?.sync(); // V7 (P5): instâncias de props refeitas antes de desenhar
    this._padLights();
    this._throttleSunShadow();
    const cam = this.engine.camera;
    // só com água NA TELA: o pré-passe redesenha a cena inteira (era ~1/4 do quadro com um lago fora de vista)
    const fr = (this._wFr ||= new THREE.Frustum());
    fr.setFromProjectionMatrix((this._wPm ||= new THREE.Matrix4()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const waters = this.viewsOf('water').filter(v => v.water && v.root.visible && (v.water.shape === 'ocean' || !v.water.geometry?.boundingSphere || fr.intersectsObject(v.water)));
    if (!waters.length) return;
    // com GTAO ligado, o g-buffer dele (profundidade sem água/partículas) já serve à água: desenhado agora e
    // reaproveitado pelo GTAO — um desenho da cena inteira a menos por quadro. Ele não tem os billboards dos tokens
    // (noAO), então com alguém DENTRO d'água (espuma em volta, parte submersa) usa o pré-passe completo abaixo.
    // V7 (4): caixa da água antes do teste exato (rio = distância a cada trecho do traçado; ~190 NPCs × cada água por quadro)
    const wb = this._waterBoxes(waters);
    let wading = false, wsig = 0;
    for (const t of this.tokens()) {
      if (!t.root.visible) continue;
      const p = t.displayPos;
      if (waters.some((v, i) => { const b = wb[i]; return (!b || (p.x >= b[0] && p.x <= b[2] && p.z >= b[1] && p.z <= b[3])) && v.containsPoint?.(p.x, p.y + 0.1, p.z); })) {
        wading = true; wsig += p.x * 7.13 + p.y * 3.31 + p.z * 1.79 + (t.e.facing || 0) * 0.37;
      }
    }
    const gb = wading ? null : this.engine.postfx?.renderAOGBufferEarly?.();
    if (gb) {
      for (const v of waters) v.water.setSceneDepth?.(gb.depthTexture, cam, gb.width, gb.height);
      return;
    }
    const r = this.engine.renderer;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(1, Math.floor(size.x / 2)), h = Math.max(1, Math.floor(size.y / 2));
    if (!this._depthRT) {
      const dt = new THREE.DepthTexture(w, h);
      dt.type = THREE.UnsignedIntType;
      this._depthRT = new THREE.WebGLRenderTarget(w, h, { depthTexture: dt, depthBuffer: true });
      this._depthMat = new THREE.MeshBasicMaterial({ colorWrite: false });
    }
    if (this._depthRT.width !== w || this._depthRT.height !== h) this._depthRT.setSize(w, h);
    // V7 (4): só o que está em volta da água entra no pré-passe (a espuma e a cor comparam, pixel a pixel, a
    // profundidade da cena com a da superfície: o que está longe dela não muda nada) — antes a cena inteira era
    // desenhada de novo, ~1/6 do quadro andando perto de um chafariz numa cidade. Oceano: tudo, como antes.
    // V7 (4): câmera parada e ninguém mexendo dentro d'água → a profundidade do pré-passe anterior continua valendo
    // (refeita a cada 6 quadros por garantia: barcos, NPCs, portas perto da água). Parado olhando um rio, era a cena 2×
    // por quadro.
    const ck = (this._wCam ||= new Float64Array(27)), cp = cam.position, cq = cam.quaternion, pe = cam.projectionMatrix.elements;
    let same = this.waterReuse !== false && Math.abs(wsig - ck[26]) < 0.01 && ck[23] === w && ck[24] === h && ck[25] === waters.length && ck[0] === cp.x && ck[1] === cp.y && ck[2] === cp.z &&
      ck[3] === cq.x && ck[4] === cq.y && ck[5] === cq.z && ck[6] === cq.w;
    for (let i = 0; i < 16 && same; i++) if (ck[7 + i] !== pe[i]) same = false;
    if (same && ++this._wSkip < 6) {
      for (const v of waters) v.water.setSceneDepth?.(this._depthRT.depthTexture, cam, w, h);
      return;
    }
    this._wSkip = 0;
    ck[0] = cp.x; ck[1] = cp.y; ck[2] = cp.z; ck[3] = cq.x; ck[4] = cq.y; ck[5] = cq.z; ck[6] = cq.w;
    for (let i = 0; i < 16; i++) ck[7 + i] = pe[i];
    ck[23] = w; ck[24] = h; ck[25] = waters.length; ck[26] = wsig;
    const hidden = this._waterCull(waters);
    this.engine.scene.traverseVisible(o => {
      if (o.visible && (o.userData.isWater || o.userData.isSky || o.isPoints || o.isSprite || o.userData.helper || o.userData.noDepth)) { o.visible = false; hidden.push(o); }
    });
    // malhas com recorte por alfa (tokens, folhagem): fora do passe com material único e desenhadas
    // depois com um material de profundidade que respeita o alfa da textura
    const alpha = [];
    this.engine.scene.traverseVisible(o => {
      const m = o.material;
      if (o.isMesh && m && !Array.isArray(m) && m.alphaTest > 0 && m.map) { alpha.push(o); o.visible = false; }
    });
    const prevOverride = this.engine.scene.overrideMaterial;
    const prevBg = this.engine.scene.background;
    // os mapas de sombra são do passe principal: este pré-passe nunca os redesenha
    const shNeeds = r.shadowMap.needsUpdate;
    r.shadowMap.needsUpdate = false;
    this.engine.scene.overrideMaterial = this._depthMat;
    this.engine.scene.background = null;
    // try/finally: um erro no meio do render não pode deixar a cena escondida ou com o material de profundidade
    try {
      r.setRenderTarget(this._depthRT);
      r.clear();
      r.render(this.engine.scene, cam);
      this.engine.scene.overrideMaterial = prevOverride;
      if (alpha.length) {
        // todas numa chamada só (antes: um render() por malha — centenas numa floresta). Os "fantasmas"
        // (Object.create: mesma geometria, matrizes e instâncias) ficam num grupo próprio, com estado de render
        // próprio: a cena principal não perde as luzes nem troca de versão (senão todo material reavaliaria o shader)
        this._alphaDepth ||= new WeakMap();
        const g = (this._alphaGroup ||= Object.assign(new THREE.Group(), { matrixWorldAutoUpdate: false }));
        g.children.length = 0;
        for (const o of alpha) {
          const src = o.material;
          let dm = this._alphaDepth.get(src);
          if (!dm) { dm = new THREE.MeshBasicMaterial({ colorWrite: false, side: src.side }); this._alphaDepth.set(src, dm); }
          dm.map = src.map; dm.alphaTest = src.alphaTest;
          const p = Object.create(o);
          p.material = dm; p.visible = true; p.children = [];
          g.children.push(p);
        }
        const auto = r.autoClear;
        r.autoClear = false;
        try { r.render(g, cam); } finally { r.autoClear = auto; g.children.length = 0; }
      }
    } finally {
      this.engine.scene.overrideMaterial = prevOverride;
      for (const o of alpha) o.visible = true;
      r.shadowMap.needsUpdate = shNeeds;
      r.setRenderTarget(null);
      this.engine.scene.background = prevBg;
      for (const o of hidden) o.visible = true;
    }
    for (const v of waters) v.water.setSceneDepth?.(this._depthRT.depthTexture, this.engine.camera, w, h);
  }
}
