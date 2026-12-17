// Linha de visão dinâmica e névoa de guerra 3D.
// Calcula polígonos de visibilidade (paredes/portas bloqueiam) para cada fonte de visão e luz,
// rasteriza em máscaras no espaço do mundo (XZ) e o passe de atmosfera projeta sobre a cena.
import * as THREE from 'three';
import { hasLineOfSight, pointInPolygon } from '../shared/geometry.js';
import { SegGrid, visibilityPolygonGrid, polyBox } from '../shared/segGrid.js';
import { levelOf } from './levels.js';

// V7 (4, 5): quanto a fonte precisa andar (m) para o polígono dela ser refeito — a borda da névoa é suave (0,75 m)
const SOURCE_STEP = 0.08;
const inBox = (b, x, z) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];

// V8 (3.2): editor de névoa — campos novos de scene.vision e seus padrões (o padrão reproduz o visual de antes: tático, preto)
export const FOW_STYLES = ['tactical', 'volumetric', 'blur'];
export const FOW_DEFAULTS = { style: 'tactical', color: '#000000', density: 1, exploredBrightness: 0.28, globalRange: 0, edge: 0.75 };
const num = (v, d, lo, hi) => { const n = typeof v === 'number' && isFinite(v) ? v : d; return Math.min(hi, Math.max(lo, n)); };

const PolyShader = {
  uniforms: {
    boundsMin: { value: new THREE.Vector2(-50, -50) },
    boundsSize: { value: 100 },
    center: { value: new THREE.Vector2() },
    radius: { value: 10 },
    color: { value: new THREE.Vector4(1, 0, 0, 1) },
    mode: { value: 0 }, // 0 = visão (borda suave), 1 = luz (queda radial)
    edge: { value: 0.75 }, // V8 (3.2): largura (m) da borda suave da visão
  },
  vertexShader: `
    uniform vec2 boundsMin; uniform float boundsSize; varying vec2 vXZ;
    void main(){ vXZ = position.xz; vec2 n = (position.xz - boundsMin) / boundsSize * 2.0 - 1.0; gl_Position = vec4(n, 0.0, 1.0); }`,
  fragmentShader: `
    uniform vec2 center; uniform float radius; uniform vec4 color; uniform float mode; uniform float edge; varying vec2 vXZ;
    void main(){
      float d = distance(vXZ, center);
      float a;
      if (mode < 0.5) a = 1.0 - smoothstep(max(radius - edge, 0.0), radius, d);
      else a = 1.0 - smoothstep(radius * 0.45, radius, d);
      // P14: na visão (mode 0) o alfa guarda a COBERTURA dura do polígono (1 em tudo que ele cobre), sem a queda radial:
      // é ela que o passe de suavização (BlurShader) borra para fazer a borda por parede macia sem vazar visão.
      gl_FragColor = vec4(color.rgb * a, mode < 0.5 ? 1.0 : color.a * a);
    }`,
};

// P14 (3.2): borda por parede suave. A cobertura (alfa) da máscara de visão é borrada (gaussiana separável, 17 taps) e o
// RGB duro é multiplicado por clamp(2*B - 1): numa parede reta vale 0 na linha da parede e sobe ~0,2 m (sigma) para o lado
// visível; onde o RGB duro é 0 (atrás da parede) o resultado é 0 de verdade, então a suavização só escurece o lado visível.
const BlurShader = {
  uniforms: { tSrc: { value: null }, tHard: { value: null }, dir: { value: new THREE.Vector2(1, 0) }, finalPass: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tSrc; uniform sampler2D tHard; uniform vec2 dir; uniform float finalPass; varying vec2 vUv;
    void main(){
      float acc = 0.0, wsum = 0.0;
      for (int i = -8; i <= 8; i++) {
        float k = float(i);
        float w = exp(-k * k * 0.0703125); // sigma = 8/3 taps
        acc += w * texture2D(tSrc, vUv + dir * k).a;
        wsum += w;
      }
      acc /= wsum;
      if (finalPass < 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, acc); return; }
      vec4 h = texture2D(tHard, vUv);
      gl_FragColor = vec4(h.rgb * clamp(2.0 * acc - 1.0, 0.0, 1.0), 1.0);
    }`,
};

const AccumShader = {
  uniforms: { tVision: { value: null }, tLight: { value: null }, globalLight: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tVision; uniform sampler2D tLight; uniform float globalLight; varying vec2 vUv;
    void main(){
      vec4 v = texture2D(tVision, vUv);
      float lit = clamp(texture2D(tLight, vUv).r + globalLight, 0.0, 1.0);
      float e = max(max(v.r * step(0.15, lit), v.g), v.b);
      gl_FragColor = vec4(e, e, e, 1.0);
    }`,
};

export class VisionSystem {
  constructor({ engine, scenes, store }) {
    this.engine = engine;
    this.scenes = scenes;
    this.store = store;
    this.mode = 'auto'; // auto | off | party | selected
    this.selectedIds = [];
    this.res = engine.settings.fowRes || 1024;
    this._makeTargets();
    this.polyScene = new THREE.Scene();
    this.lightScene = new THREE.Scene();
    this.dummyCam = new THREE.Camera();
    this.pool = [];
    this.lightPool = [];
    this.accumQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      ...AccumShader, uniforms: THREE.UniformsUtils.clone(AccumShader.uniforms),
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false,
    }));
    this.accumScene = new THREE.Scene();
    this.accumScene.add(this.accumQuad);
    this.accumQuad.frustumCulled = false;
    // P14: passe de suavização da borda por parede (criado já aqui; o programa é compilado no _prewarm, nunca no jogo)
    this.blurQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      ...BlurShader, uniforms: THREE.UniformsUtils.clone(BlurShader.uniforms), blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    }));
    this.blurQuad.frustumCulled = false;
    this.blurScene = new THREE.Scene();
    this.blurScene.add(this.blurQuad);
    this.dirty = true;
    this.sourcePolys = [];
    this.lightPolys = [];
    // V7 (4, 5): caches — polígono de cada fonte (por id) e de cada luz (por posição/raio/cone), refeitos só quando
    // aquela fonte/luz muda ou as paredes mudam; cada um tem as próprias malhas (só a que mudou sobe para a placa)
    this._srcCache = new Map(); // id → { x, z, oy, sig, epoch, entry, meshes: [] }
    this._lightCache = new Map(); // chave → { epoch, item, mesh }
    this._freeSrc = []; this._freeLight = [];
    this._segEpoch = 0;
    this._visVer = 0;
    this._lastKey = '';
    this._exploredChanged = false;
    this._saveTimer = 0;
    this.memory = new Set(); // ids de notas/objetos já vistos

    // V7: paredes mudaram → a grade é refeita e só os polígonos perto do que mudou são recalculados (_syncGrids)
    scenes.on('segments', () => { this._segsChanged = true; });
    // V9 (1.4b): caixas das construções de vários andares (o corte por altura da visão só vale dentro delas) — refeitas quando a cena muda
    const dropStoreys = (_sid, e) => { if (e?.kind !== 'token') this._storeys = null; }; // token andando não muda construção (evita varrer a cena a cada passo)
    for (const ev of ['entity.created', 'entity.deleted', 'entity.updated', 'view.scene', 'load']) store.on(ev, dropStoreys);
    scenes.on('loaded', () => { this.dirty = true; this._loadExplored(); });
    store.on('fog.reset', sid => { if (sid === store.viewSceneId) this.clearExplored(); });
    engine.on('graphics', g => { if ((g.fowRes || 1024) !== this.res) { this.res = g.fowRes || 1024; this._makeTargets(); this.dirty = true; this._loadExplored(); } });
    engine.onUpdate((dt, t) => this.update(dt, t), 20);
    this._prewarm();
  }

  /**
   * V5 (T1): compila já na criação (em paralelo) os 2 shaders da névoa, no mesmo alvo em que serão usados. Antes o
   * 1º desenho da névoa acontecia no meio da carga de uma cena e esperava a fila INTEIRA de compilação da placa (os
   * objetos da cena pedindo shaders): a entrada da jogadora numa vila ficava ~30 s parada aqui.
   */
  _prewarm() {
    const r = this.engine.renderer;
    if (!r) return;
    try {
      // um desenho de verdade (triângulo minúsculo) em cada alvo, na abertura do app: a variante exata do programa
      // fica pronta antes de existir fila de compilação (custo único de ~2 shaders pequenos)
      const a = this._polyMesh(this.pool, this.polyScene, 0), b = this._polyMesh(this.lightPool, this.lightScene, 0);
      for (const m of [a, b]) this._setFan(m, 0, 0, [0.001, 0, 0, 0.001, -0.001, 0]);
      this._render({ minX: -1, minZ: -1, size: 2 }, 0);
      a.visible = false; b.visible = false;
      this._freeSrc.push(a); this._freeLight.push(b);
      // V7: o shader da cópia reduzida (gravação da área explorada) também fica pronto já
      this._ensureSaveTarget();
      r.setRenderTarget(this._saveRT); r.render(this._copyScene, this.dummyCam); r.setRenderTarget(null);
      const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
      this.clearExploredSilent();
      r.setClearColor(cc, ca);
      this._exploredChanged = false;
    } catch (err) { console.warn('[névoa] pré-compilação', err); }
  }

  _makeTargets() {
    const opts = { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    for (const k of ['rtVision', 'rtLight', 'rtExplored', 'rtVisionTmp', 'rtVisionSoft']) this[k]?.dispose();
    this.rtVision = new THREE.WebGLRenderTarget(this.res, this.res, { ...opts, samples: 4 });
    // P14: máscara de visão com a borda por parede suave (e o intermediário do borrão separável); sem MSAA, reaproveitados
    this.rtVisionTmp = new THREE.WebGLRenderTarget(this.res, this.res, opts);
    this.rtVisionSoft = new THREE.WebGLRenderTarget(this.res, this.res, opts);
    this.rtLight = new THREE.WebGLRenderTarget(this.res, this.res, { ...opts, samples: 4 });
    this.rtExplored = new THREE.WebGLRenderTarget(this.res, this.res, opts);
    const r = this.engine.renderer;
    r.setRenderTarget(this.rtExplored); r.setClearColor(0x000000, 1); r.clear();
    r.setRenderTarget(null);
  }

  get bounds() {
    const b = this.store.scene?.bounds || { minX: -50, minZ: -50, size: 100 };
    return b;
  }

  /** V8 (3.2): configuração do editor de névoa da cena (com padrões e limites); objeto reaproveitado, sem alocação por quadro. */
  fowCfg() {
    const v = this.store.scene?.vision || {};
    const c = this._cfg || (this._cfg = { style: 0, color: FOW_DEFAULTS.color, density: 1, eb: 0.28, globalRange: 0, edge: 0.75 });
    const si = FOW_STYLES.indexOf(v.style);
    c.style = si < 0 ? 0 : si;
    c.color = typeof v.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(v.color) ? v.color : FOW_DEFAULTS.color;
    c.density = num(v.density, 1, 0, 1);
    c.eb = num(v.exploredBrightness, 0.28, 0, 1);
    c.globalRange = num(v.globalRange, 0, 0, 500);
    c.edge = num(v.edge, 0.75, 0.05, 8);
    return c;
  }

  /** A névoa está ativa para este cliente? */
  get active() {
    const sc = this.store.scene;
    if (!sc || sc.vision?.fogOfWar === false) return false;
    if (this.store.isGM) return this.mode === 'party' || this.mode === 'selected';
    // transmissão sem tokens do grupo na cena: mostra tudo (evita tela preta no OBS)
    if (this.store.isSpectator && !this.sources().length) return false;
    return true;
  }

  /**
   * V9 (1.4a): este cliente é um JOGADOR (não mestre nem transmissão) com a câmera em 3ª pessoa (`app.cameras.mode === 'follow'`)?
   * Só então a sobreposição da névoa fica de fora; a pré-visualização do mestre não muda.
   */
  _thirdPerson() {
    const st = this.store;
    return !st.isGM && !st.isSpectator && this.cameras?.mode === 'follow';
  }

  /** Tokens que fornecem visão para este cliente. */
  sources() {
    const out = [];
    const st = this.store;
    for (const v of this.scenes.tokens()) {
      const e = v.e;
      if (!e.vision?.enabled) continue;
      let use = false;
      if (st.isGM) {
        if (this.mode === 'party') use = this.scenes.isPlayerOwned(e) && !e.hidden;
        else if (this.mode === 'selected') use = this.selectedIds.includes(e.id);
      } else if (st.isSpectator) use = this.scenes.isPlayerOwned(e);
      else use = st.ownsEntityStrict(e);
      if (use) out.push(v);
    }
    return out;
  }

  globalLight() {
    const sc = this.store.scene;
    if (sc?.vision?.globalLight === false) return 0;
    return this.scenes.environment.daylight ?? 1;
  }

  _polyMesh(pool, scene, i) {
    if (!pool[i]) {
      const mat = new THREE.ShaderMaterial({
        ...PolyShader, uniforms: THREE.UniformsUtils.clone(PolyShader.uniforms),
        blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      m.frustumCulled = false;
      pool[i] = m;
      scene.add(m);
    }
    pool[i].visible = true;
    return pool[i];
  }

  /** V7: malha de leque livre (reaproveitada) ou nova. */
  _takeMesh(free, pool, scene) {
    const m = free.pop() || this._polyMesh(pool, scene, pool.length);
    m.visible = true;
    return m;
  }

  /** V7: devolve as malhas de uma entrada de cache (escondidas) para reuso. */
  _release(free, meshes) { for (const m of meshes) { m.visible = false; free.push(m); } }

  _setFan(mesh, ox, oz, poly) {
    const n = poly.length / 2;
    const need = n * 9;
    // V7: o buffer do leque é reaproveitado (antes: geometria nova + dispose a cada recálculo, de cada fonte e luz)
    let g = mesh.geometry, attr = g.getAttribute('position');
    if (!attr || attr.array.length < need) {
      g.dispose();
      g = mesh.geometry = new THREE.BufferGeometry();
      attr = new THREE.BufferAttribute(new Float32Array(Math.ceil(need * 1.5 / 9) * 9 + 9), 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', attr);
    }
    const pos = attr.array;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pos[k++] = ox; pos[k++] = 0; pos[k++] = oz;
      pos[k++] = poly[i * 2]; pos[k++] = 0; pos[k++] = poly[i * 2 + 1];
      pos[k++] = poly[j * 2]; pos[k++] = 0; pos[k++] = poly[j * 2 + 1];
    }
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, need);
    attr.needsUpdate = true;
    g.setDrawRange(0, n * 3);
  }

  /**
   * V7: grades de segmentos (visão e luz) acompanham `scenes.segments`. Quando as paredes mudam (porta abriu, objeto
   * criado), só as fontes/luzes cujo alcance toca o que mudou são recalculadas.
   */
  _syncGrids() {
    const segs = this.scenes.segments;
    if (segs === this._gridSrc && this.vGrid) return;
    this._gridSrc = segs;
    this._segsChanged = false;
    const key = s => `${s.a[0]},${s.a[1]},${s.b[0]},${s.b[1]},${s.bottom ?? 0},${s.top ?? 99},${s.vision ? 1 : 0}${s.light ? 1 : 0}`;
    const keys = new Map();
    for (const s of segs) if (s.vision || s.light) keys.set(key(s), s);
    const old = this._segKeys;
    this._segKeys = keys;
    this.vGrid = new SegGrid(segs, { cell: 4, filter: s => s.vision });
    this.lGrid = new SegGrid(segs, { cell: 4, filter: s => s.light });
    if (!old) { this._segEpoch++; return; }
    const changed = [];
    for (const [k, s] of keys) if (!old.has(k)) changed.push(s);
    for (const [k, s] of old) if (!keys.has(k)) changed.push(s);
    if (!changed.length) return;
    if (changed.length > 400) { this._segEpoch++; return; }
    const boxes = changed.map(s => [Math.min(s.a[0], s.b[0]), Math.min(s.a[1], s.b[1]), Math.max(s.a[0], s.b[0]), Math.max(s.a[1], s.b[1])]);
    const touches = (x, z, r) => boxes.some(b => x + r >= b[0] && x - r <= b[2] && z + r >= b[1] && z - r <= b[3]);
    for (const c of this._srcCache.values()) if (touches(c.x, c.z, c.reach)) c.stale = true;
    for (const c of this._lightCache.values()) if (touches(c.item.x, c.item.z, c.item.radius + 0.5)) c.stale = true;
  }

  update(dt, t) {
    const atm = this.engine.postfx.atmosphere?.uniforms;
    if (!atm) return;
    const active = this.active;
    // V9 (1.4a): 3ª pessoa de um jogador = sem névoa na tela (escurecimento) nem tokens escondidos por ela. `active` NÃO muda
    // (canSee etc. dependem dele) e os polígonos/área explorada seguem atualizando por baixo — a volta à câmera tática não vem preta.
    const tp = active && this._thirdPerson();
    this._tp = tp;
    atm.fowEnabled.value = active && !tp ? 1 : 0;
    atm.fowGM.value = this.store.isGM ? 1 : 0;
    // V8 (3.2): estilo/cor/densidade/brilho/borda/raio global da cena — só uniforms (sem trocar variante de shader)
    const cfg = this.fowCfg();
    this._gr = cfg.globalRange;
    atm.fowDensity.value = cfg.density;
    atm.exploredBrightness.value = cfg.eb;
    atm.fowSoft.value = cfg.edge;
    if (cfg.color !== this._colorStr) { this._colorStr = cfg.color; this._fogColor = this._fogColor || new THREE.Color(); this._fogColor.set(cfg.color); atm.fowColor.value.copy(this._fogColor); }
    const P = this.engine.postfx;
    if (!active) {
      P.setFowBlur?.(0);
      for (const v of this.scenes.tokens()) { v.root.visible = true; v.superAura.visible = false; }
      return;
    }
    // estilo 3 (desfoque): o passe dedicado só liga depois de pré-compilado; antes disso vale o tático
    const blurOn = cfg.style === 2 && !tp && P.setFowBlur?.(cfg.density);
    if (cfg.style !== 2 || tp) P.setFowBlur?.(0); // V9 (1.4a): em 3ª pessoa o passe de desfoque também fica desligado
    atm.fowStyle.value = cfg.style === 2 && !blurOn ? 0 : cfg.style;
    if (cfg.edge !== this._edge) { this._edge = cfg.edge; this._forceRender = true; }
    const b = this.bounds;
    const sources = this.sources();
    if (!sources.length && !this.store.isGM && !this._warnedNoToken) {
      this._warnedNoToken = true;
      setTimeout(() => this.store.emit('vision.notoken'), 1500);
    }
    const lights = this.scenes.visionLights();
    this._syncGrids();
    // dirty (cena carregada, mestre trocou o modo, inspetor mudou a visão…) = refaz tudo
    if (this.dirty) { this.dirty = false; this._segEpoch++; this._forceRender = true; }
    const bKey = b.minX + ',' + b.minZ + ',' + b.size;
    const boundsChanged = bKey !== this._lastBounds;
    this._lastBounds = bKey;
    // V7 (4, 5): antes, qualquer fonte que se mexesse (todo quadro enquanto um token anda) refazia o polígono de TODAS
    // as fontes e de TODAS as luzes da cena, varrendo todos os segmentos — aqui só o que mudou
    const srcChanged = this._updateSources(sources);
    const lightChanged = this._updateLights(lights);
    const gl = this.globalLight();
    if (srcChanged || lightChanged || boundsChanged || this._forceRender || Math.abs(gl - (this._lastGL ?? -1)) > 0.02) {
      this._lastGL = gl;
      this._visVer++;
      this._render(b, gl, lightChanged || boundsChanged || this._forceRender);
      this._forceRender = false;
    }
    atm.tVision.value = this.rtVision.texture;
    atm.tLight.value = this.rtLight.texture;
    if (atm.tVisionSoft) atm.tVisionSoft.value = this.rtVisionSoft.texture; // P14
    atm.tExplored.value = this.rtExplored.texture;
    atm.boundsMin.value.set(b.minX, b.minZ);
    atm.boundsSize.value = b.size;
    atm.globalLight.value = gl;
    const thermal = !tp && this.sourcePolys.some(s => s.thermal > 0);
    atm.heatEnabled.value = thermal ? 1 : 0;
    if (thermal) { this._renderHeat(); atm.tHeat.value = this.heatRT.texture; }
    this._updateTokenVisibility(sources, lights, gl);
    this._saveTimer += dt;
    if (this._exploredChanged && this._saveTimer > 6) { this._saveTimer = 0; this._exploredChanged = false; this._saveExplored(); }
  }

  /** V7: polígonos das fontes, por fonte (cache por id). Devolve true se algum mudou (ou o conjunto mudou). */
  _updateSources(sources) {
    const now = performance.now();
    let changed = false;
    const seen = this._seenSrc || (this._seenSrc = new Set());
    seen.clear();
    const list = [];
    for (const v of sources) {
      const e = v.e, vis = e.vision || {};
      const ox = v.displayPos.x, oz = v.displayPos.z, oy = v.displayPos.y;
      const sig = JSON.stringify(vis) + '|' + (this._gr || 0); // V8 (3.2): o raio global entra na assinatura
      seen.add(e.id);
      let c = this._srcCache.get(e.id);
      const moved = c ? Math.hypot(ox - c.x, oz - c.z) : Infinity;
      const redo = !c || c.stale || c.epoch !== this._segEpoch || c.sig !== sig || Math.abs(oy - c.oy) > 0.05 ||
        moved > SOURCE_STEP || (moved > 0.005 && now - c.at > 250); // parou: assenta na posição exata
      if (redo) {
        if (!c) this._srcCache.set(e.id, c = { meshes: [] });
        this._computeSource(c, e.id, vis, ox, oz, oy, sig, now);
        changed = true;
      }
      list.push(c.entry);
    }
    for (const [id, c] of this._srcCache) if (!seen.has(id)) { this._release(this._freeSrc, c.meshes); this._srcCache.delete(id); changed = true; }
    this.sourcePolys = list;
    return changed;
  }

  _computeSource(c, id, vis, ox, oz, oy, sig, now) {
    // V8 (3.2): raio global (todos os tokens; 0 = cada token usa o seu) — também limita visão no escuro/térmica/detecção
    const gr = this._gr || 0;
    const range = Math.max(0.5, gr > 0 ? gr : (vis.range ?? 40));
    // só bloqueiam a visão as paredes na altura dos olhos deste token (andares diferentes não)
    const yLo = oy + 0.4, yHi = oy + 1.5;
    const poly = (r) => visibilityPolygonGrid(ox, oz, this.vGrid, r, { yLo, yHi });
    const entry = { id, ox, oz, oy, range, poly: poly(range), dark: 0, thermal: 0, detect: vis.detectRange || 0, mode: vis.mode };
    entry.box = polyBox(entry.poly);
    const fans = [[entry.poly, range, 1, 0, 0]];
    let darkR = vis.mode === 'darkvision' ? (vis.darkRange || 18) : (vis.darkRange || 0); if (gr > 0 && darkR > gr) darkR = gr;
    if (darkR > 0) { entry.dark = darkR; entry.darkPoly = poly(darkR); entry.darkBox = polyBox(entry.darkPoly); fans.push([entry.darkPoly, darkR, 0, 1, 0]); }
    let thermR = vis.mode === 'thermal' ? (vis.thermalRange || 18) : (vis.thermalRange || 0); if (gr > 0 && thermR > gr) thermR = gr;
    if (thermR > 0) { entry.thermal = thermR; entry.thermalPoly = poly(thermR); entry.thermalBox = polyBox(entry.thermalPoly); fans.push([entry.thermalPoly, thermR, 0, 0, 1]); }
    if (vis.mode === 'supernatural' && !vis.detectRange) entry.detect = 24;
    if (gr > 0 && entry.detect > gr) entry.detect = gr;
    // malhas: uma por leque (visão normal, escura, térmica)
    while (c.meshes.length > fans.length) this._release(this._freeSrc, [c.meshes.pop()]);
    while (c.meshes.length < fans.length) c.meshes.push(this._takeMesh(this._freeSrc, this.pool, this.polyScene));
    fans.forEach(([p, radius, r, g, b], k) => {
      const m = c.meshes[k];
      this._setFan(m, ox, oz, p);
      m.material.uniforms.center.value.set(ox, oz);
      m.material.uniforms.radius.value = radius;
      m.material.uniforms.color.value.set(r, g, b, 1);
      m.material.uniforms.mode.value = 0;
    });
    Object.assign(c, { x: ox, z: oz, oy, sig, epoch: this._segEpoch, stale: false, at: now, entry, reach: Math.max(range, darkR, thermR) + 0.5 });
  }

  /** V7: polígonos das luzes, por luz (posição/raio/cone). Luz parada nunca é refeita. Devolve true se algo mudou. */
  _updateLights(lights) {
    let changed = false;
    const stamp = (this._lightStamp = (this._lightStamp || 0) + 1);
    const dup = this._lightDup || (this._lightDup = new Map());
    dup.clear();
    for (const l of lights) {
      let key = `${l.x.toFixed(2)},${l.z.toFixed(2)},${l.radius.toFixed(1)}`;
      if (l.dir) key += `,${l.dir[0].toFixed(2)},${l.dir[1].toFixed(2)},${(l.angle || 0).toFixed(2)}`;
      const n = dup.get(key) || 0; dup.set(key, n + 1);
      if (n) key += '#' + n; // duas luzes iguais no mesmo lugar somam (como antes)
      let c = this._lightCache.get(key);
      if (c && !c.stale && c.epoch === this._segEpoch) { c.stamp = stamp; c.item.intensity = l.intensity; continue; }
      if (!c) { this._lightCache.set(key, c = { mesh: this._takeMesh(this._freeLight, this.lightPool, this.lightScene) }); c.mesh.material.blendEquation = THREE.AddEquation; }
      const poly = visibilityPolygonGrid(l.x, l.z, this.lGrid, l.radius, l.dir ? { dir: l.dir, angle: l.angle } : {});
      c.item = { ...l, poly, box: polyBox(poly) };
      c.epoch = this._segEpoch; c.stale = false; c.stamp = stamp;
      const m = c.mesh;
      this._setFan(m, l.x, l.z, poly);
      m.material.uniforms.center.value.set(l.x, l.z);
      m.material.uniforms.radius.value = l.radius;
      m.material.uniforms.mode.value = 1;
      changed = true;
    }
    for (const [k, c] of this._lightCache) if (c.stamp !== stamp) { this._release(this._freeLight, [c.mesh]); this._lightCache.delete(k); changed = true; }
    if (changed || !this._lightList) {
      this._lightList = [...this._lightCache.values()].map(c => c.item);
      this.lightPolys = this._lightList;
    }
    return changed;
  }

  _render(b, gl, lightsToo = true) {
    const r = this.engine.renderer;
    const prevColor = r.getClearColor(this._tmpColor || (this._tmpColor = new THREE.Color()));
    const prevAlpha = r.getClearAlpha();
    const prevAutoClear = r.autoClear;
    r.autoClear = false;
    const edge = this._edge ?? 0.75;
    for (const m of this.pool) { m.material.uniforms.boundsMin.value.set(b.minX, b.minZ); m.material.uniforms.boundsSize.value = b.size; m.material.uniforms.edge.value = edge; }
    for (const m of this.lightPool) { m.material.uniforms.boundsMin.value.set(b.minX, b.minZ); m.material.uniforms.boundsSize.value = b.size; }
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.rtVision); r.clear(); r.render(this.polyScene, this.dummyCam);
    this._softenVision(b);
    // V7: a máscara de luz só é redesenhada quando alguma luz muda (antes: toda vez que uma fonte andava)
    if (lightsToo) {
      for (const c of this._lightCache.values()) c.mesh.material.uniforms.color.value.set(1, 1, 1, 1).multiplyScalar(Math.max(0.3, c.item.intensity));
      r.setRenderTarget(this.rtLight); r.clear(); r.render(this.lightScene, this.dummyCam);
    }
    // acumula área explorada (não limpa)
    // P14: a área explorada acumula a máscara com a borda por parede suave (a dura deixaria um degrau de 28% de brilho na borda)
    this.accumQuad.material.uniforms.tVision.value = this.rtVisionSoft.texture;
    this.accumQuad.material.uniforms.tLight.value = this.rtLight.texture;
    this.accumQuad.material.uniforms.globalLight.value = gl;
    r.setRenderTarget(this.rtExplored); r.render(this.accumScene, this.dummyCam);
    r.setRenderTarget(null);
    r.setClearColor(prevColor, prevAlpha);
    r.autoClear = prevAutoClear;
    this._exploredChanged = true;
  }

  /**
   * P14: borda por parede suave. 2 passes de tela cheia (horizontal e vertical) só quando a máscara de visão é refeita (não por
   * quadro parado); sigma em metros acompanha a suavidade da borda da cena (0,75 m → ~0,2 m). Sem alocação: alvos e material fixos.
   */
  _softenVision(b) {
    const r = this.engine.renderer, u = this.blurQuad.material.uniforms;
    const sigma = Math.min(0.6, Math.max(0.05, (this._edge ?? 0.75) * 0.27));
    const step = sigma / b.size / (8 / 3); // sigma = 8/3 taps (BlurShader)
    u.tSrc.value = this.rtVision.texture; u.tHard.value = null; u.dir.value.set(step, 0); u.finalPass.value = 0;
    r.setRenderTarget(this.rtVisionTmp); r.render(this.blurScene, this.dummyCam);
    u.tSrc.value = this.rtVisionTmp.texture; u.tHard.value = this.rtVision.texture; u.dir.value.set(0, step); u.finalPass.value = 1;
    r.setRenderTarget(this.rtVisionSoft); r.render(this.blurScene, this.dummyCam);
  }

  /** Máscara de calor em espaço de tela: tokens (seres vivos) brancos, resto preto (com oclusão). */
  _renderHeat() {
    const r = this.engine.renderer;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(1, size.x >> 1), hgt = Math.max(1, size.y >> 1);
    if (!this.heatRT) {
      this.heatRT = new THREE.WebGLRenderTarget(w, hgt, { type: THREE.UnsignedByteType });
      this.heatBlack = new THREE.MeshBasicMaterial({ color: 0x000000 });
      this.heatWhite = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, alphaTest: 0.5 });
    }
    if (this.heatRT.width !== w || this.heatRT.height !== hgt) this.heatRT.setSize(w, hgt);
    this._heatFrame = (this._heatFrame || 0) + 1;
    if (this._heatFrame % 2) return;
    const scene = this.engine.scene;
    const swapped = [];
    const hidden = [];
    const tokenMeshes = new Set();
    for (const v of this.scenes.tokens()) {
      if (!v.root.visible || this.scenes.isDead(v.e)) continue;
      for (const o of [v.mesh, v.model]) o?.traverse(m => { if (m.isMesh) tokenMeshes.add(m); });
    }
    scene.traverse(o => {
      if (!o.visible) return;
      if (o.isPoints || o.isSprite || o.isLine || o.userData.helper || o.userData.noDepth) { o.visible = false; hidden.push(o); return; }
      if (o.isMesh) {
        swapped.push([o, o.material]);
        if (tokenMeshes.has(o)) {
          const m = this.heatWhite.clone();
          m.map = o.material.map || null; m.alphaTest = o.material.map ? 0.5 : 0;
          o.material = m;
        } else o.material = o.material.transparent ? this._heatClear || (this._heatClear = new THREE.MeshBasicMaterial({ visible: false })) : this.heatBlack;
      }
    });
    const bg = scene.background, env = scene.environment;
    scene.background = null;
    const prevClear = r.getClearColor(new THREE.Color()), prevA = r.getClearAlpha();
    r.setClearColor(0x000000, 1);
    // sempre desfaz as trocas (um erro no meio do render deixaria a cena inteira com o material térmico)
    try {
      r.setRenderTarget(this.heatRT);
      r.clear();
      r.render(scene, this.engine.camera);
    } finally {
      r.setRenderTarget(null);
      r.setClearColor(prevClear, prevA);
      scene.background = bg; scene.environment = env;
      for (const [o, m] of swapped) { if (o.material !== this.heatBlack && o.material !== this._heatClear) o.material.dispose(); o.material = m; }
      for (const o of hidden) o.visible = true;
    }
  }

  /** O ponto está iluminado (luz própria ou global)? */
  isLit(x, z, gl) {
    if (gl > 0.35) return true;
    for (const l of this.lightPolys) {
      if (l.box && !inBox(l.box, x, z)) continue;
      if (Math.hypot(x - l.x, z - l.z) > l.radius * 0.92) continue;
      if (pointInPolygon(x, z, l.poly)) return true;
    }
    return false;
  }

  _updateTokenVisibility(sources, lights, gl) {
    const st = this.store;
    const own = this._ownIds || (this._ownIds = new Set());
    own.clear();
    for (const v of sources) own.add(v.e.id);
    // V7: o resultado de cada token só é refeito se ele andou ou se algum polígono/luz mudou (antes: todo quadro,
    // cada token × cada fonte × cada luz, com polígonos de milhares de pontos)
    const ver = this._visVer + (gl > 0.35 ? 'd' : 'n');
    const anyDetect = this.sourcePolys.some(s => s.detect);
    for (const v of this.scenes.tokens()) {
      const e = v.e;
      v.superAura.visible = false;
      if (own.has(e.id) || (!st.isGM && st.ownsEntityStrict(e))) { v.root.visible = true; continue; }
      // V9 (1.4a): 3ª pessoa de jogador — a névoa não esconde ninguém (token oculto pelo mestre continua oculto; o servidor nem o envia)
      if (this._tp) { v.root.visible = !e.hidden; v._fowVis = null; continue; }
      const x = v.displayPos.x, z = v.displayPos.z, y = v.displayPos.y;
      const c = v._fowVis;
      if (c && c.ver === ver && Math.abs(c.x - x) < 0.02 && Math.abs(c.z - z) < 0.02 && Math.abs(c.y - y) < 0.05 && c.sup === !!e.supernatural) {
        v.root.visible = st.isGM || c.visible || c.detected;
        v.superAura.visible = c.detected || (c.visible && !!e.supernatural && anyDetect);
        continue;
      }
      let visible = false, detected = false;
      for (const s of this.sourcePolys) {
        // V9 (1.4b): "outro andar" só vale com uma construção de vários andares no meio — ladeira/colina ao ar livre (ou criatura
        // voando) 3 m acima do jogador estava sendo cortada como se fosse outro piso e o token sumia dentro do campo de visão
        if (s.oy != null && Math.abs(y - s.oy) > 2.4 && this._otherStorey(s.ox, s.oz, x, z)) continue;
        const d = Math.hypot(x - s.ox, z - s.oz);
        if (d <= s.range && (!s.box || inBox(s.box, x, z)) && pointInPolygon(x, z, s.poly) && this.isLit(x, z, gl)) { visible = true; break; }
        if (s.dark && d <= s.dark && s.darkPoly && pointInPolygon(x, z, s.darkPoly)) { visible = true; break; }
        if (s.thermal && d <= s.thermal && s.thermalPoly && pointInPolygon(x, z, s.thermalPoly)) { visible = true; break; }
      }
      if (!visible && e.supernatural) {
        for (const s of this.sourcePolys) if (s.detect && Math.hypot(x - s.ox, z - s.oz) <= s.detect) { detected = true; break; }
      }
      v._fowVis = { ver, x, z, y, visible, detected, sup: !!e.supernatural };
      v.root.visible = visible || detected;
      if (st.isGM) v.root.visible = true; // mestre sempre vê (a pré-visualização só escurece o cenário)
      v.superAura.visible = detected || (visible && e.supernatural && anyDetect);
    }
  }

  /**
   * V9 (1.4b): caixas (x/z) das construções com mais de um andar (grupo com alguma peça fora do térreo, menos o telhado) e lajes altas soltas.
   * Cache refeito quando entidades mudam. Sem alocação por quadro depois de montado.
   */
  _storeyBoxes() {
    if (this._storeys) return this._storeys;
    const map = new Map(), loose = [];
    for (const e of Object.values(this.store.scene?.entities || {})) {
      const g = e.groupId;
      if (!g) { // piso alto montado à mão (laje solta, sem grupo): a própria laje conta como outro andar
        const sc = e.kind === 'prop' && !e.roof && e.scale;
        if (sc && sc[0] * sc[2] >= 4 && levelOf(e) !== 0) { const q = Math.max(sc[0], sc[2]) / 2; loose.push([e.position[0] - q, e.position[2] - q, e.position[0] + q, e.position[2] + q]); }
        continue;
      }
      let f = map.get(g);
      if (!f) map.set(g, f = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity, fixed: false, multi: false });
      if (!e.roof && levelOf(e) !== 0) f.multi = true; // porão (nível negativo) também é outro andar
      if (e.footprint && !f.fixed) Object.assign(f, { minX: e.footprint.minX, minZ: e.footprint.minZ, maxX: e.footprint.maxX, maxZ: e.footprint.maxZ, fixed: true });
      else if (!f.fixed && e.kind === 'wall') for (const p of [e.a, e.b]) { f.minX = Math.min(f.minX, p[0]); f.maxX = Math.max(f.maxX, p[0]); f.minZ = Math.min(f.minZ, p[1]); f.maxZ = Math.max(f.maxZ, p[1]); }
    }
    const out = loose;
    for (const f of map.values()) if (f.multi && isFinite(f.minX)) out.push([f.minX - 0.3, f.minZ - 0.3, f.maxX + 0.3, f.maxZ + 0.3]);
    return (this._storeys = out);
  }

  /** V9 (1.4b): há outro andar entre os dois pontos? (algum deles dentro de uma construção de vários andares) */
  _otherStorey(ax, az, bx, bz) {
    for (const b of this._storeyBoxes()) if (inBox(b, ax, az) || inBox(b, bx, bz)) return true;
    return false;
  }

  /** Teste de visibilidade usado por macros/áudio: algum token meu vê o ponto? */
  canSee(x, z) {
    if (!this.active) return true;
    return this.sourcePolys.some(s => Math.hypot(x - s.ox, z - s.oz) <= s.range && pointInPolygon(x, z, s.poly));
  }

  hasLOS(ax, az, bx, bz) {
    // V7: pela grade (só os segmentos perto da linha)
    this._syncGrids();
    return this.vGrid ? this.vGrid.hasLineOfSight(ax, az, bx, bz, 'vision') : hasLineOfSight(ax, az, bx, bz, this.scenes.segments, 'vision');
  }

  // ---------------------------------------------------------------- persistência da exploração
  _storageKey() {
    const st = this.store;
    const who = st.isGM ? 'gm-' + this.mode : st.isSpectator ? 'stream' : st.user?.id;
    return `vtt:fow:${st.state?.id}:${st.viewSceneId}:${who}`;
  }

  clearExplored() {
    const r = this.engine.renderer;
    r.setRenderTarget(this.rtExplored);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.setRenderTarget(null);
    try { localStorage.removeItem(this._storageKey()); } catch { }
    this.dirty = true;
  }

  /**
   * V7 (4, 5): grava a área explorada sem travar o jogo. Antes, a cada 6 s andando: leitura SÍNCRONA de 1024² da
   * placa (espera a GPU terminar tudo), PNG codificado na thread principal e redução no canvas. Agora a redução para
   * 512² é feita na placa, a leitura é assíncrona (readRenderTargetPixelsAsync) e o PNG sai por toBlob.
   */
  _saveExplored() {
    const r = this.engine.renderer;
    if (this._saving) return;
    if (!r.readRenderTargetPixelsAsync) return this._saveExploredSync();
    const S = 512, key = this._storageKey();
    try {
      this._ensureSaveTarget();
      const prevAuto = r.autoClear;
      this._copyQuad.material.uniforms.t.value = this.rtExplored.texture;
      r.autoClear = true;
      r.setRenderTarget(this._saveRT); r.render(this._copyScene, this.dummyCam); r.setRenderTarget(null);
      r.autoClear = prevAuto;
      const buf = new Uint8Array(S * S * 4);
      this._saving = true;
      const done = () => { this._saving = false; };
      r.readRenderTargetPixelsAsync(this._saveRT, 0, 0, S, S, buf).then(() => {
        const c = document.createElement('canvas');
        c.width = c.height = S;
        const g = c.getContext('2d');
        const img = g.createImageData(S, S);
        img.data.set(buf);
        g.putImageData(img, 0, 0);
        c.toBlob(blob => {
          if (!blob) return done();
          const fr = new FileReader();
          fr.onload = () => { try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), img: fr.result })); } catch { /* quota */ } done(); };
          fr.onerror = done;
          fr.readAsDataURL(blob);
        }, 'image/png');
      }).catch(done);
    } catch (e) { this._saving = false; }
  }

  _ensureSaveTarget() {
    if (this._saveRT) return;
    this._saveRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this._copyQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { t: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, 1.0); }',
      depthTest: false, depthWrite: false,
    }));
    this._copyQuad.frustumCulled = false;
    this._copyScene = new THREE.Scene();
    this._copyScene.add(this._copyQuad);
  }

  _saveExploredSync() {
    try {
      const w = this.rtExplored.width, h = this.rtExplored.height;
      const buf = new Uint8Array(w * h * 4);
      this.engine.renderer.readRenderTargetPixels(this.rtExplored, 0, 0, w, h, buf);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      const img = g.createImageData(w, h);
      img.data.set(buf);
      g.putImageData(img, 0, 0);
      const small = document.createElement('canvas');
      small.width = small.height = 512;
      small.getContext('2d').drawImage(c, 0, 0, 512, 512);
      localStorage.setItem(this._storageKey(), JSON.stringify({ at: Date.now(), img: small.toDataURL('image/png') }));
    } catch (e) { /* quota/indisponível: ignora */ }
  }

  _loadExplored() {
    this.clearExploredSilent();
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this._storageKey()) || 'null'); } catch { }
    if (!saved?.img) return;
    const resetAt = this.store.state?.fogResetAt?.[this.store.viewSceneId] || 0;
    if (saved.at < resetAt) return;
    const img = new Image();
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.needsUpdate = true;
      tex.flipY = false;
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: { t: { value: tex } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vec2(vUv.x, vUv.y)).rgb, 1.0); }',
        depthTest: false, depthWrite: false,
        blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      }));
      quad.frustumCulled = false;
      const s = new THREE.Scene(); s.add(quad);
      const r = this.engine.renderer;
      const prev = r.autoClear;
      r.autoClear = false;
      r.setRenderTarget(this.rtExplored);
      r.render(s, this.dummyCam);
      r.setRenderTarget(null);
      r.autoClear = prev;
      tex.dispose(); quad.geometry.dispose(); quad.material.dispose();
    };
    img.src = saved.img;
  }

  clearExploredSilent() {
    const r = this.engine.renderer;
    r.setRenderTarget(this.rtExplored);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.setRenderTarget(null);
  }
}
