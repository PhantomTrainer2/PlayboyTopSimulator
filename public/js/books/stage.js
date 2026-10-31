// Palco 3D local (V5, pedidos 89 e 90): o objeto "flutua" no centro da tela de quem abriu — examinar objetos,
// ler notas e folhear livros. Só local: nada vai para a rede e o objeto real não muda.
//
// Desenha no MESMO canvas do jogo, depois do pós-processamento (evento 'rendered' do Engine): fundo escurecido +
// a cena do palco, com o tone mapping do renderer. O pipeline (PostFX, SSR, GTAO) não é tocado e não há um segundo
// contexto WebGL. Os materiais do objeto examinado são CÓPIAS (o objeto do mapa nunca troca de variante de shader);
// os programas novos compilam em paralelo (compileAsync) antes de aparecer.
//
// stage.show({ title, subtitle, object, controller, onClose }) — controller (opcional):
//   { rotate: 'free'|'limited'|false, autoSpin, float, minZoom, maxZoom, ui: HTMLElement, hint,
//     update(dt, t, stage), onClick(ev, ndc, stage) → true se tratou, onKey(ev, stage) → true se tratou, dispose() }
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { h } from '../ui/dom.js';

const BG_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BG_FS = 'uniform float uA; varying vec2 vUv; void main(){ float d = distance(vUv, vec2(0.5)); float a = mix(0.76, 0.95, smoothstep(0.1, 0.8, d)) * uA; gl_FragColor = vec4(0.025, 0.03, 0.045, a); }';

let styleDone = false;
function ensureStyle() {
  if (styleDone) return;
  styleDone = true;
  const s = document.createElement('style');
  s.textContent = `
.vtt-stage { position: absolute; inset: 0; z-index: 58; cursor: grab; user-select: none; touch-action: none; }
.vtt-stage.drag { cursor: grabbing; }
.vtt-stage .st-head { position: absolute; top: 62px; left: 50%; transform: translateX(-50%); text-align: center; pointer-events: none; text-shadow: 0 2px 6px #000; max-width: 80%; }
.vtt-stage .st-title { font-size: 20px; font-weight: 700; color: #f3e6c4; }
.vtt-stage .st-sub { font-size: 12px; color: #c9c2b0; margin-top: 2px; }
.vtt-stage .st-close { position: absolute; top: 58px; right: 14px; width: 36px; height: 36px; border-radius: 50%; font-size: 18px; background: rgba(20,22,28,.8); border: 1px solid rgba(255,255,255,.2); color: #fff; cursor: pointer; }
.vtt-stage .st-close:hover { background: #b33; }
.vtt-stage .st-hint { position: absolute; bottom: 12px; left: 50%; transform: translateX(-50%); font-size: 12px; color: #d8d2c4; background: rgba(0,0,0,.45); padding: 5px 12px; border-radius: 999px; pointer-events: none; white-space: nowrap; }
.vtt-stage .st-ui { position: absolute; bottom: 44px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px; align-items: center; flex-wrap: wrap; justify-content: center; max-width: 92%; }
.vtt-stage .st-ui button { background: rgba(20,22,28,.85); border: 1px solid rgba(255,255,255,.22); color: #f1ead8; border-radius: 8px; padding: 6px 12px; cursor: pointer; font-size: 13px; }
.vtt-stage .st-ui button:hover:not(:disabled) { border-color: var(--accent, #e8b04b); }
.vtt-stage .st-ui button:disabled { opacity: .4; cursor: default; }
.vtt-stage .st-ui .st-pg { color: #f1ead8; font-size: 13px; min-width: 90px; text-align: center; text-shadow: 0 1px 3px #000; }
.vtt-stage .st-load { position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%); color: #ddd; font-size: 14px; pointer-events: none; }
.vtt-stage .st-text { position: absolute; top: 104px; right: 14px; bottom: 90px; width: min(420px, 40%); overflow: auto; background: rgba(250,244,228,.97); color: #2a1d12; border-radius: 8px; padding: 14px 16px; white-space: pre-wrap; font: 15px/1.5 Georgia, serif; cursor: auto; user-select: text; box-shadow: 0 6px 24px rgba(0,0,0,.5); }
.vtt-stage .st-text h4 { margin: 10px 0 4px; font-size: 13px; color: #7a5a2a; }
.vtt-stage .st-text .st-h1 { font-size: 19px; font-weight: 700; text-align: center; margin: 4px 0; }
.vtt-stage .st-text .st-h2 { font-size: 16px; font-weight: 700; margin: 4px 0; }
`;
  document.head.appendChild(s);
}

export class Stage {
  constructor(app) {
    this.app = app;
    this.active = null;
    this._v2 = new THREE.Vector2();
    this._q = new THREE.Quaternion();
    this._Y = new THREE.Vector3(0, 1, 0);
    this._X = new THREE.Vector3(1, 0, 0);
    this._box = new THREE.Box3();
    this._tmpBox = new THREE.Box3();
    this._onKey = this._onKey.bind(this);
  }
  get isOpen() { return !!this.active; }

  _init() {
    if (this.scene) return;
    const r = this.app.engine.renderer;
    this.scene = new THREE.Scene();
    // luz de estúdio + reflexos de uma sala neutra (gerados uma vez)
    const pm = new THREE.PMREMGenerator(r);
    const room = new RoomEnvironment();
    this.envRT = pm.fromScene(room, 0.04);
    pm.dispose();
    room.dispose?.();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;
    this.scene.add(new THREE.HemisphereLight(0xfff4e2, 0x2a2e38, 0.7));
    const key = new THREE.DirectionalLight(0xfff8ee, 1.7); key.position.set(2, 3, 4);
    const rim = new THREE.DirectionalLight(0xcfdcff, 1.0); rim.position.set(-3, 1.5, -2.5);
    this.scene.add(key, rim);
    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 200);
    this.camera.position.set(0, 0, 3);
    // fundo escurecido (desenhado antes, sem profundidade)
    this.bgMat = new THREE.ShaderMaterial({ vertexShader: BG_VS, fragmentShader: BG_FS, uniforms: { uA: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false });
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bgMat);
    bg.frustumCulled = false;
    this.bgScene = new THREE.Scene();
    this.bgScene.add(bg);
    this.bgCam = new THREE.Camera();
    this.app.engine.on('rendered', dt => { if (this.active) this._render(dt); });
  }

  /** Abre o palco com um objeto (Object3D pronto). Fecha o anterior. */
  async show({ title = '', subtitle = '', object, controller = {}, onClose = null, hint = null } = {}) {
    this.close();
    this._init();
    ensureStyle();
    const ctl = { rotate: 'free', autoSpin: true, float: true, minZoom: 0.45, maxZoom: 3, ...controller };
    const layer = h('div.vtt-stage');
    const loading = h('div.st-load', 'Preparando…');
    layer.append(...[
      h('div.st-head', h('div.st-title', title), subtitle ? h('div.st-sub', subtitle) : null),
      h('button.st-close', { title: 'Fechar (Esc)', onclick: ev => { ev.stopPropagation(); this.close(); } }, '✕'),
      loading,
      ctl.ui ? h('div.st-ui', ctl.ui) : null,
      h('div.st-hint', hint || ctl.hint || 'Arraste para girar · roda do mouse aproxima · duplo clique centraliza · Esc fecha'),
    ].filter(Boolean));
    (this.app.viewport || this.app.engine.container).appendChild(layer);
    // janelas flutuantes (inventário, fichas…) e HUDs ficariam por cima do objeto (o palco é desenhado no canvas):
    // somem enquanto o palco está aberto e voltam ao fechar
    const hidden = [];
    for (const w of document.querySelectorAll('.window, .hud-box, .hotbar, .hud-toggle, .tp-hint, .stairs-hint, .level-widget')) if (w.style.visibility !== 'hidden') { w.style.visibility = 'hidden'; hidden.push(w); }
    const holder = new THREE.Group();
    holder.add(object);
    this.pivot.quaternion.identity();
    this.pivot.position.set(0, 0, 0);
    this.pivot.add(holder);
    const st = this.active = { hidden, title, object, holder, layer, loading, ctl, onClose, t: 0, ready: false, fade: 0, dist: 3, zoom: 1, zoomT: 1, yaw: 0, pitch: 0, vel: [0, 0], touched: false, pan: new THREE.Vector2() };
    this.fit();
    this._bindInput(st);
    window.addEventListener('keydown', this._onKey, true);
    // compila os programas do palco em paralelo antes de mostrar (sem travar o jogo)
    const r = this.app.engine.renderer;
    const prev = r.getRenderTarget();
    let p = null;
    try { r.setRenderTarget(null); p = r.compileAsync(this.scene, this.camera); } catch (e) { console.warn('[palco] compilação', e); } finally { r.setRenderTarget(prev); }
    if (p) await Promise.race([p.catch(() => { }), new Promise(res => setTimeout(res, 5000))]);
    if (this.active !== st) return;
    st.ready = true;
    loading.remove();
  }

  /** Enquadra o objeto (centro na origem, distância pela esfera que o envolve). */
  fit(keepZoom = false) {
    const st = this.active;
    if (!st) return;
    st.holder.position.set(0, 0, 0);
    st.holder.updateMatrixWorld(true);
    const box = this._box.makeEmpty();
    const fixed = st.object.userData.fitSize; // tamanho fixo (livro: o enquadramento é o do livro aberto)
    if (fixed) box.setFromCenterAndSize(new THREE.Vector3(), fixed);
    else st.object.traverseVisible(o => {
      if (!(o.isMesh || o.isSprite) || o.userData.noFit) return;
      const g = o.geometry;
      if (o.isInstancedMesh) { o.computeBoundingBox?.(); if (o.boundingBox) box.union(this._tmpBox.copy(o.boundingBox).applyMatrix4(o.matrixWorld)); return; }
      if (!g) return;
      if (!g.boundingBox) g.computeBoundingBox();
      box.union(this._tmpBox.copy(g.boundingBox).applyMatrix4(o.matrixWorld));
    });
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    st.holder.position.copy(c).negate();
    const radius = Math.max(0.02, size.length() / 2);
    st.radius = radius;
    st.dist = radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.05;
    if (!keepZoom) { st.zoom = st.zoomT = 1; st.pan.set(0, 0); }
    this.camera.near = Math.max(0.005, st.dist * 0.02);
    this.camera.far = st.dist * 20;
    this.camera.updateProjectionMatrix();
  }

  /** Painel lateral aberto (px): o objeto se centraliza no espaço que sobra à esquerda. */
  setSidePanel(px) { if (this.active) this.active.shiftT = Math.max(0, px || 0) / 2; }

  /** Volta à pose inicial. */
  reset() {
    const st = this.active;
    if (!st) return;
    this.pivot.quaternion.identity();
    st.yaw = st.pitch = 0; st.vel = [0, 0]; st.zoomT = 1; st.pan.set(0, 0);
  }

  close() {
    const st = this.active;
    if (!st) return;
    this.active = null;
    window.removeEventListener('keydown', this._onKey, true);
    st.layer.remove();
    for (const w of st.hidden || []) if (w.isConnected) w.style.visibility = '';
    this.pivot.remove(st.holder);
    try { st.ctl.dispose?.(); } catch (e) { console.warn('[palco]', e); }
    try { st.onClose?.(); } catch (e) { console.warn('[palco]', e); }
  }

  _bindInput(st) {
    const el = st.layer;
    let drag = null;
    // nada do palco chega à câmera/ferramentas do mapa (o viewport escuta arrasto e roda do mouse)
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'click', 'dblclick', 'mousedown', 'mouseup', 'mousemove', 'contextmenu']) el.addEventListener(t, ev => ev.stopPropagation());
    el.addEventListener('contextmenu', ev => ev.preventDefault());
    el.addEventListener('pointerdown', ev => {
      if (ev.target.closest('button, input, select, textarea, .st-text, .st-ui')) return;
      el.setPointerCapture?.(ev.pointerId);
      drag = { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, pan: ev.button === 2 || ev.shiftKey, t: performance.now() };
      el.classList.add('drag');
    });
    el.addEventListener('pointermove', ev => {
      if (!drag) return;
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      drag.x = ev.clientX; drag.y = ev.clientY;
      st.touched = true;
      if (drag.pan) { const k = st.dist * st.zoom / Math.max(200, el.clientHeight); st.pan.x += dx * k; st.pan.y -= dy * k; return; }
      this._rotate(st, dx * 0.008, dy * 0.008);
      st.vel = [dx * 0.008, dy * 0.008];
    });
    const up = ev => {
      if (!drag) return;
      const moved = Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0);
      const quick = performance.now() - drag.t < 350;
      drag = null;
      el.classList.remove('drag');
      if (moved < 5 && quick && ev.button === 0 && st.ctl.onClick) {
        const rc = el.getBoundingClientRect();
        const ndc = { x: ((ev.clientX - rc.left) / rc.width) * 2 - 1, y: -((ev.clientY - rc.top) / rc.height) * 2 + 1 };
        st.ctl.onClick(ev, ndc, this);
      }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', ev => {
      if (ev.target.closest('.st-text')) return;
      ev.preventDefault();
      st.touched = true;
      st.zoomT = THREE.MathUtils.clamp(st.zoomT * Math.exp(ev.deltaY * 0.0012), st.ctl.minZoom, st.ctl.maxZoom);
    }, { passive: false });
    el.addEventListener('dblclick', ev => { if (!ev.target.closest('button, .st-ui, .st-text')) this.reset(); });
  }

  _rotate(st, dx, dy) {
    const mode = st.ctl.rotate;
    if (!mode) return;
    if (mode === 'limited') {
      st.yaw = THREE.MathUtils.clamp(st.yaw + dx, -0.75, 0.75);
      st.pitch = THREE.MathUtils.clamp(st.pitch + dy, -0.6, 0.6);
      return;
    }
    // giro livre (trackball): em volta do "para cima" da tela e do "para o lado" da tela
    this.pivot.quaternion.premultiply(this._q.setFromAxisAngle(this._Y, dx));
    this.pivot.quaternion.premultiply(this._q.setFromAxisAngle(this._X, dy));
  }

  _onKey(ev) {
    const st = this.active;
    if (!st) return;
    const tag = ev.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || ev.target?.isContentEditable) return;
    // o jogo não recebe as teclas enquanto o palco está aberto (WASD não anda com o personagem)
    ev.stopPropagation();
    if (st.ctl.onKey?.(ev, this)) { ev.preventDefault(); return; }
    if (ev.key === 'Escape') { ev.preventDefault(); this.close(); return; }
    const step = 0.12;
    if (ev.key === 'ArrowLeft') this._rotate(st, -step, 0);
    else if (ev.key === 'ArrowRight') this._rotate(st, step, 0);
    else if (ev.key === 'ArrowUp') this._rotate(st, 0, -step);
    else if (ev.key === 'ArrowDown') this._rotate(st, 0, step);
    else if (ev.key === '+' || ev.key === '=') st.zoomT = Math.max(st.ctl.minZoom, st.zoomT / 1.15);
    else if (ev.key === '-') st.zoomT = Math.min(st.ctl.maxZoom, st.zoomT * 1.15);
    else if (ev.key === 'r' || ev.key === 'R') this.reset();
    else return;
    st.touched = true;
    ev.preventDefault();
  }

  _render(dt) {
    const st = this.active;
    const r = this.app.engine.renderer;
    st.t += dt;
    st.fade = Math.min(1, st.fade + dt * 4);
    this.bgMat.uniforms.uA.value = st.fade;
    const size = r.getSize(this._v2);
    const aspect = size.x / Math.max(1, size.y);
    if (Math.abs(this.camera.aspect - aspect) > 1e-4) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
    // inércia, giro automático, flutuar
    if (st.ready) {
      if (st.ctl.rotate === 'free' && Math.abs(st.vel[0]) + Math.abs(st.vel[1]) > 1e-4) {
        const k = Math.pow(0.02, dt);
        st.vel[0] *= k; st.vel[1] *= k;
        if (!this._dragging(st)) this._rotate(st, st.vel[0] * dt * 60, st.vel[1] * dt * 60);
      }
      if (st.ctl.autoSpin && !st.touched) this._rotate(st, dt * 0.35, 0);
      if (st.ctl.rotate === 'limited') {
        this._q2 ||= new THREE.Quaternion();
        this.pivot.quaternion.setFromAxisAngle(this._Y, st.yaw).multiply(this._q2.setFromAxisAngle(this._X, st.pitch));
      }
      st.zoom += (st.zoomT - st.zoom) * Math.min(1, dt * 10);
      try { st.ctl.update?.(dt, st.t, this); } catch (e) { console.warn('[palco]', e); }
    }
    const bob = st.ctl.float ? Math.sin(st.t * 1.3) * 0.035 * (st.radius || 0.5) : 0;
    const appear = 0.85 + 0.15 * st.fade;
    this.pivot.position.set(st.pan.x, st.pan.y + bob, 0);
    this.pivot.scale.setScalar(appear);
    this.camera.position.set(0, 0, st.dist * st.zoom);
    this.camera.lookAt(0, 0, 0);
    // painel de texto à direita: desloca a projeção (o objeto vai para o centro do espaço livre)
    st.shift = (st.shift || 0) + ((st.shiftT || 0) - (st.shift || 0)) * Math.min(1, dt * 8);
    if (st.shift > 0.5) this.camera.setViewOffset(size.x, size.y, st.shift, 0, size.x, size.y);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    // desenha por cima do quadro já pronto (sem limpar a cor)
    const ac = r.autoClear, exp = r.toneMappingExposure;
    try {
      r.autoClear = false;
      r.toneMappingExposure = 1;
      r.setRenderTarget(null);
      r.setScissorTest(false);
      r.render(this.bgScene, this.bgCam);
      if (st.ready) { r.clearDepth(); r.render(this.scene, this.camera); }
    } catch (e) { console.warn('[palco] desenho', e); }
    finally { r.autoClear = ac; r.toneMappingExposure = exp; }
  }
  _dragging(st) { return st.layer.classList.contains('drag'); }
}

// ---------------------------------------------------------------- cópia segura de um objeto do mapa
const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap', 'specularMap', 'clearcoatMap', 'clearcoatNormalMap', 'sheenColorMap', 'transmissionMap', 'thicknessMap', 'iridescenceMap', 'anisotropyMap'];
/** Cópia do material para o palco: sem envMap do mapa (usa a sala do palco), sem texturas de render target. */
export function stageMaterial(m) {
  if (!m) return m;
  if (m.isShaderMaterial || m.isRawShaderMaterial) {
    const col = m.uniforms?.diffuse?.value || m.uniforms?.uColor?.value || m.uniforms?.color?.value;
    return new THREE.MeshStandardMaterial({ color: col?.isColor ? col.clone() : new THREE.Color(0x9a9a9a), roughness: 0.7, metalness: 0.1, side: m.side });
  }
  const c = m.clone();
  c.userData = { stage: true };
  if (m.userData?._ghost) { c.transparent = m.userData._ghost.transparent; c.opacity = m.userData._ghost.opacity; }
  if ('envMap' in c) c.envMap = null;
  for (const k of TEX_KEYS) if (c[k] && (c[k].isRenderTargetTexture || c[k].isFramebufferTexture || c[k].isDepthTexture)) c[k] = null;
  return c;
}
/** Clona o conteúdo de um objeto (geometrias compartilhadas, materiais copiados). Devolve { object, dispose }. */
export async function cloneForStage(src) {
  let obj;
  let skinned = false;
  src.traverse(o => { if (o.isSkinnedMesh) skinned = true; });
  if (skinned) {
    const { clone } = await import('three/addons/utils/SkeletonUtils.js');
    obj = clone(src);
  } else obj = src.clone(true);
  const mats = [];
  obj.traverse(o => {
    if (!o.isMesh && !o.isSprite && !o.isPoints && !o.isLine) return;
    if (o.isPoints || o.isLine) { o.visible = false; return; } // partículas/linhas auxiliares ficam de fora
    if (o.userData?.isCollider || o.name?.startsWith?.('COL_')) { o.visible = false; return; }
    const conv = m => { const c = stageMaterial(m); if (c !== m) mats.push(c); return c; };
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
    o.castShadow = false;
    o.receiveShadow = false;
  });
  return { object: obj, dispose: () => { for (const m of mats) m.dispose(); } };
}
