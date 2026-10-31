// Linha de visão dinâmica e névoa de guerra 3D.
// Calcula polígonos de visibilidade (paredes/portas bloqueiam) para cada fonte de visão e luz,
// rasteriza em máscaras no espaço do mundo (XZ) e o passe de atmosfera projeta sobre a cena.
import * as THREE from 'three';
import { visibilityPolygon, hasLineOfSight, pointInPolygon } from '../shared/geometry.js';

const PolyShader = {
  uniforms: {
    boundsMin: { value: new THREE.Vector2(-50, -50) },
    boundsSize: { value: 100 },
    center: { value: new THREE.Vector2() },
    radius: { value: 10 },
    color: { value: new THREE.Vector4(1, 0, 0, 1) },
    mode: { value: 0 }, // 0 = visão (borda suave), 1 = luz (queda radial)
  },
  vertexShader: `
    uniform vec2 boundsMin; uniform float boundsSize; varying vec2 vXZ;
    void main(){ vXZ = position.xz; vec2 n = (position.xz - boundsMin) / boundsSize * 2.0 - 1.0; gl_Position = vec4(n, 0.0, 1.0); }`,
  fragmentShader: `
    uniform vec2 center; uniform float radius; uniform vec4 color; uniform float mode; varying vec2 vXZ;
    void main(){
      float d = distance(vXZ, center);
      float a;
      if (mode < 0.5) a = 1.0 - smoothstep(radius - 0.75, radius, d);
      else a = 1.0 - smoothstep(radius * 0.45, radius, d);
      gl_FragColor = color * a;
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
    this.dirty = true;
    this.sourcePolys = [];
    this.lightPolys = [];
    this._lastKey = '';
    this._exploredChanged = false;
    this._saveTimer = 0;
    this.memory = new Set(); // ids de notas/objetos já vistos

    scenes.on('segments', () => { this.dirty = true; });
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
      const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
      this.clearExploredSilent();
      r.setClearColor(cc, ca);
      this._exploredChanged = false;
    } catch (err) { console.warn('[névoa] pré-compilação', err); }
  }

  _makeTargets() {
    const opts = { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    for (const k of ['rtVision', 'rtLight', 'rtExplored']) this[k]?.dispose();
    this.rtVision = new THREE.WebGLRenderTarget(this.res, this.res, { ...opts, samples: 4 });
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

  /** A névoa está ativa para este cliente? */
  get active() {
    const sc = this.store.scene;
    if (!sc || sc.vision?.fogOfWar === false) return false;
    if (this.store.isGM) return this.mode === 'party' || this.mode === 'selected';
    // transmissão sem tokens do grupo na cena: mostra tudo (evita tela preta no OBS)
    if (this.store.isSpectator && !this.sources().length) return false;
    return true;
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

  _setFan(mesh, ox, oz, poly) {
    const n = poly.length / 2;
    const pos = new Float32Array(n * 9);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pos[k++] = ox; pos[k++] = 0; pos[k++] = oz;
      pos[k++] = poly[i * 2]; pos[k++] = 0; pos[k++] = poly[i * 2 + 1];
      pos[k++] = poly[j * 2]; pos[k++] = 0; pos[k++] = poly[j * 2 + 1];
    }
    mesh.geometry.dispose();
    mesh.geometry = new THREE.BufferGeometry();
    mesh.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  }

  update(dt, t) {
    const atm = this.engine.postfx.atmosphere?.uniforms;
    if (!atm) return;
    const active = this.active;
    atm.fowEnabled.value = active ? 1 : 0;
    atm.fowGM.value = this.store.isGM ? 1 : 0;
    if (!active) {
      for (const v of this.scenes.tokens()) { v.root.visible = true; v.superAura.visible = false; }
      return;
    }
    const b = this.bounds;
    const sources = this.sources();
    if (!sources.length && !this.store.isGM && !this._warnedNoToken) {
      this._warnedNoToken = true;
      setTimeout(() => this.store.emit('vision.notoken'), 1500);
    }
    const lights = this.scenes.visionLights();
    // chave de mudança: posições das fontes + luzes
    const key = sources.map(v => `${v.e.id}:${v.displayPos.x.toFixed(2)},${v.displayPos.z.toFixed(2)}:${JSON.stringify(v.e.vision)}`).join('|') + '#' +
      lights.map(l => `${l.x.toFixed(2)},${l.z.toFixed(2)},${l.radius.toFixed(1)}`).join('|') + '#' + b.minX + ',' + b.minZ + ',' + b.size;
    const gl = this.globalLight();
    if (key !== this._lastKey || this.dirty || Math.abs(gl - (this._lastGL ?? -1)) > 0.02) {
      this._lastKey = key;
      this._lastGL = gl;
      this.dirty = false;
      this._recompute(sources, lights, b);
      this._render(b, gl);
    }
    atm.tVision.value = this.rtVision.texture;
    atm.tLight.value = this.rtLight.texture;
    atm.tExplored.value = this.rtExplored.texture;
    atm.boundsMin.value.set(b.minX, b.minZ);
    atm.boundsSize.value = b.size;
    atm.globalLight.value = gl;
    const thermal = this.sourcePolys.some(s => s.thermal > 0);
    atm.heatEnabled.value = thermal ? 1 : 0;
    if (thermal) { this._renderHeat(); atm.tHeat.value = this.heatRT.texture; }
    this._updateTokenVisibility(sources, lights, gl);
    this._saveTimer += dt;
    if (this._exploredChanged && this._saveTimer > 6) { this._saveTimer = 0; this._exploredChanged = false; this._saveExplored(); }
  }

  _recompute(sources, lights, b) {
    const segs = this.scenes.segments;
    const vSegs = segs.filter(s => s.vision);
    const lSegs = segs.filter(s => s.light);
    this.sourcePolys = [];
    let i = 0;
    for (const v of sources) {
      const vis = v.e.vision || {};
      const ox = v.displayPos.x, oz = v.displayPos.z, oy = v.displayPos.y;
      const range = Math.max(0.5, vis.range ?? 40);
      // só bloqueiam a visão as paredes na altura dos olhos deste token (andares diferentes não)
      const eye = oy + 1.5;
      const mySegs = vSegs.filter(s => (s.bottom ?? 0) <= eye && (s.top ?? 99) >= oy + 0.4);
      const polyN = visibilityPolygon(ox, oz, mySegs, range);
      this.sourcePolys.push({ id: v.e.id, ox, oz, oy, range, poly: polyN, dark: 0, thermal: 0, detect: vis.detectRange || 0, mode: vis.mode });
      const add = (poly, radius, color) => {
        const m = this._polyMesh(this.pool, this.polyScene, i++);
        this._setFan(m, ox, oz, poly);
        m.material.uniforms.center.value.set(ox, oz);
        m.material.uniforms.radius.value = radius;
        m.material.uniforms.color.value.set(...color);
        m.material.uniforms.mode.value = 0;
      };
      add(polyN, range, [1, 0, 0, 1]);
      const darkR = vis.mode === 'darkvision' ? (vis.darkRange || 18) : (vis.darkRange || 0);
      if (darkR > 0) {
        const p = visibilityPolygon(ox, oz, mySegs, darkR);
        add(p, darkR, [0, 1, 0, 1]);
        this.sourcePolys[this.sourcePolys.length - 1].dark = darkR;
        this.sourcePolys[this.sourcePolys.length - 1].darkPoly = p;
      }
      const thermR = vis.mode === 'thermal' ? (vis.thermalRange || 18) : (vis.thermalRange || 0);
      if (thermR > 0) {
        const p = visibilityPolygon(ox, oz, mySegs, thermR);
        add(p, thermR, [0, 0, 1, 1]);
        this.sourcePolys[this.sourcePolys.length - 1].thermal = thermR;
        this.sourcePolys[this.sourcePolys.length - 1].thermalPoly = p;
      }
      if (vis.mode === 'supernatural' && !vis.detectRange) this.sourcePolys[this.sourcePolys.length - 1].detect = 24;
    }
    for (let k = i; k < this.pool.length; k++) this.pool[k].visible = false;

    this.lightPolys = [];
    let j = 0;
    for (const l of lights) {
      const poly = visibilityPolygon(l.x, l.z, lSegs, l.radius, l.dir ? { dir: l.dir, angle: l.angle } : {});
      this.lightPolys.push({ ...l, poly });
      const m = this._polyMesh(this.lightPool, this.lightScene, j++);
      this._setFan(m, l.x, l.z, poly);
      m.material.blendEquation = THREE.AddEquation;
      m.material.uniforms.center.value.set(l.x, l.z);
      m.material.uniforms.radius.value = l.radius;
      m.material.uniforms.color.value.set(1, 1, 1, 1).multiplyScalar(Math.max(0.3, l.intensity));
      m.material.uniforms.mode.value = 1;
    }
    for (let k = j; k < this.lightPool.length; k++) this.lightPool[k].visible = false;
  }

  _render(b, gl) {
    const r = this.engine.renderer;
    const prevColor = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    const prevAutoClear = r.autoClear;
    r.autoClear = false;
    for (const m of [...this.pool, ...this.lightPool]) {
      m.material.uniforms.boundsMin.value.set(b.minX, b.minZ);
      m.material.uniforms.boundsSize.value = b.size;
    }
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.rtVision); r.clear(); r.render(this.polyScene, this.dummyCam);
    r.setRenderTarget(this.rtLight); r.clear(); r.render(this.lightScene, this.dummyCam);
    // acumula área explorada (não limpa)
    this.accumQuad.material.uniforms.tVision.value = this.rtVision.texture;
    this.accumQuad.material.uniforms.tLight.value = this.rtLight.texture;
    this.accumQuad.material.uniforms.globalLight.value = gl;
    r.setRenderTarget(this.rtExplored); r.render(this.accumScene, this.dummyCam);
    r.setRenderTarget(null);
    r.setClearColor(prevColor, prevAlpha);
    r.autoClear = prevAutoClear;
    this._exploredChanged = true;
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
      if (Math.hypot(x - l.x, z - l.z) > l.radius * 0.92) continue;
      if (pointInPolygon(x, z, l.poly)) return true;
    }
    return false;
  }

  _updateTokenVisibility(sources, lights, gl) {
    const st = this.store;
    const segs = this.scenes.segments;
    const ownIds = new Set(sources.map(v => v.e.id));
    for (const v of this.scenes.tokens()) {
      const e = v.e;
      v.superAura.visible = false;
      if (ownIds.has(e.id) || (!st.isGM && st.ownsEntityStrict(e))) { v.root.visible = true; continue; }
      const x = v.displayPos.x, z = v.displayPos.z;
      let visible = false, detected = false;
      for (const s of this.sourcePolys) {
        if (s.oy != null && Math.abs(v.displayPos.y - s.oy) > 2.4) continue; // outro andar
        const d = Math.hypot(x - s.ox, z - s.oz);
        if (d <= s.range && pointInPolygon(x, z, s.poly) && this.isLit(x, z, gl)) { visible = true; break; }
        if (s.dark && d <= s.dark && s.darkPoly && pointInPolygon(x, z, s.darkPoly)) { visible = true; break; }
        if (s.thermal && d <= s.thermal && s.thermalPoly && pointInPolygon(x, z, s.thermalPoly)) { visible = true; break; }
      }
      if (!visible && e.supernatural) {
        for (const s of this.sourcePolys) if (s.detect && Math.hypot(x - s.ox, z - s.oz) <= s.detect) { detected = true; break; }
      }
      v.root.visible = visible || detected || (st.isGM && this.mode !== 'off' && false);
      if (st.isGM) v.root.visible = true; // mestre sempre vê (a pré-visualização só escurece o cenário)
      v.superAura.visible = detected || (visible && e.supernatural && this.sourcePolys.some(s => s.detect));
    }
  }

  /** Teste de visibilidade usado por macros/áudio: algum token meu vê o ponto? */
  canSee(x, z) {
    if (!this.active) return true;
    return this.sourcePolys.some(s => Math.hypot(x - s.ox, z - s.oz) <= s.range && pointInPolygon(x, z, s.poly));
  }

  hasLOS(ax, az, bx, bz) { return hasLineOfSight(ax, az, bx, bz, this.scenes.segments, 'vision'); }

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

  _saveExplored() {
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
