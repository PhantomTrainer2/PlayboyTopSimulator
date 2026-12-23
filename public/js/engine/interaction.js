// Interação com a cena: seleção, arrasto de tokens (colisão/gravidade/grade), gizmos de
// transformação, ferramentas de construção, régua 3D, áreas de efeito, pings e alvos.
import { getPrimitive } from './primitives.js';
import { TRAP_PRESETS } from '../shared/traps.js';
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { Emitter } from '../core/events.js';
import { throttle, uid } from '../core/util.js';
import { cellMeters, sceneDistance, UNIT_LABEL, createEntity } from '../shared/entities.js';
import { TemplateView } from './entities/miscViews.js';

export const TOOLS = [
  // V8 (1.4): as teclas das ferramentas moram no registro único (engine/keys.js: tool.select/measure/template/ping)
  { id: 'select', icon: '🖐️', label: 'Selecionar / mover' },
  { id: 'measure', icon: '📏', label: 'Régua 3D' },
  { id: 'template', icon: '🔺', label: 'Área de efeito' },
  { id: 'ping', icon: '📍', label: 'Marcar ponto (ping)' },
  { id: 'wall', icon: '🧱', label: 'Paredes', gm: true },
  { id: 'door', icon: '🚪', label: 'Porta', gm: true },
  { id: 'window', icon: '🪟', label: 'Janela', gm: true },
  { id: 'light', icon: '💡', label: 'Luz', gm: true },
  { id: 'prop', icon: '📦', label: 'Objeto / interativo', gm: true },
  { id: 'note', icon: '📜', label: 'Nota espacial', gm: true },
  { id: 'sound', icon: '🔊', label: 'Som espacial', gm: true },
  { id: 'reverb', icon: '🎚️', label: 'Zona de reverb', gm: true },
  { id: 'zone', icon: '⚠️', label: 'Zona / armadilha', gm: true },
  { id: 'emitter', icon: '✨', label: 'Partículas', gm: true },
  { id: 'water', icon: '🌊', label: 'Água', gm: true },
  { id: 'mirror', icon: '🪞', label: 'Espelho', gm: true },
  { id: 'probe', icon: '🔮', label: 'Sonda de reflexo', gm: true },
  { id: 'token', icon: '♟️', label: 'Token vazio', gm: true },
];

const DRAG_SEND_MS = 33;

export class Interaction extends Emitter {
  constructor({ engine, scenes, store, socket, rtc, physics, cameras, audio, vfx, dom }) {
    super();
    Object.assign(this, { engine, scenes, store, socket, rtc, physics, cameras, audio, vfx, dom });
    this.tool = 'select';
    this.options = { primitive: 'chest', templateShape: 'sphere', lightType: 'point', wallHeight: 3, wallMaterial: 'stone', zoneTrap: 'spikes', gizmo: false, snap: true, surfaceSnap: true, uniformScale: true, gravity: true, emitterEffect: 'fire', coneAngle: 53 };
    this.selected = new Set();
    this.hover = null;
    this.drag = null;
    this.pointer = new THREE.Vector2();
    this.downInfo = null;
    this.draw = null; // estado de desenho (paredes, áreas)
    this.rulers = new Map(); // userId → Ruler
    this.lastClick = { t: 0, id: null };
    this.customTools = new Map(); // ferramentas registradas por módulos (pincel de terreno, casas…)

    this.preview = new THREE.Group();
    this.preview.userData.helper = true;
    this.preview.userData.noAO = true;
    engine.scene.add(this.preview);

    this._setupGizmo();
    this._bindDom();
    this._bindNet();
    this.sendDrag = throttle((id, position, facing, hover, walk, foot) => this._sendDrag(id, position, facing, hover, walk, foot), DRAG_SEND_MS);
    engine.onUpdate((dt, t) => this._tick(dt, t), 5);
  }

  // ---------------------------------------------------------------- utilidades
  get scene() { return this.store.scene; }
  get cell() { return cellMeters(this.scene); }
  ndc(ev) {
    if (document.pointerLockElement === this.dom) return this.pointer.set(0, 0).clone(); // V9 (2.3e): câmera pelo mouse/mira — vale o centro (a retícula)
    const r = this.dom.getBoundingClientRect();
    return this.pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1).clone();
  }
  snapPoint(p, mode = 'center', force = false) {
    const g = this.scene?.grid;
    if ((!this.options.snap && !force) || !g || g.type === 'none') return p;
    const cs = this.cell;
    const ox = g.offsetX || 0, oz = g.offsetZ || 0;
    if (mode === 'vertex') {
      p.x = Math.round((p.x - ox) / (cs / 2)) * (cs / 2) + ox;
      p.z = Math.round((p.z - oz) / (cs / 2)) * (cs / 2) + oz;
    } else {
      p.x = (Math.floor((p.x - ox) / cs) + 0.5) * cs + ox;
      p.z = (Math.floor((p.z - oz) / cs) + 0.5) * cs + oz;
    }
    return p;
  }
  canControl(e) {
    if (!e || this.store.isSpectator) return false;
    if (this.store.isGM) return true;
    if (e.kind === 'token') return this.store.ownsEntity(e) && !e.locked;
    if (e.kind === 'template') return (e.ownerIds || []).includes(this.store.user.id);
    return false;
  }
  /**
   * Registra ferramenta personalizada: { id, icon, label, gm, key?, onActivate?, onDeactivate?,
   * onPointerDown?(ev, ndc), onPointerMove?(ev, ndc), onPointerUp?(ev, ndc), renderOptions?(el), cursor? }
   */
  registerTool(def) {
    this.customTools.set(def.id, def);
    this.emit('tools');
  }

  setTool(id) {
    // jogador: só as ferramentas que o mestre liberou (V5; app.toolAllowed) — as "gm" nunca
    if (id !== 'select' && (this.toolsLocked?.() || (this.toolAllowed && !this.toolAllowed(id)))) return;
    this.cancelDraw();
    const prevCustom = this.customTools.get(this.tool);
    if (prevCustom && this.tool !== id) { try { prevCustom.onDeactivate?.(); } catch (e) { console.warn(e); } }
    this.tool = id;
    const ct = this.customTools.get(id);
    if (ct) { try { ct.onActivate?.(); } catch (e) { console.warn(e); } }
    this.dom.style.cursor = id === 'select' ? '' : (ct?.cursor || 'crosshair');
    if (id !== 'select') this.detachGizmo();
    this.emit('tool', id);
  }

  // ---------------------------------------------------------------- gizmo de transformação
  _setupGizmo() {
    this.gizmo = new TransformControls(this.engine.camera, this.dom);
    this.gizmo.setSize(0.85);
    this.gizmoHelper = this.gizmo.getHelper();
    this.gizmoHelper.userData.helper = true;
    this.gizmoHelper.userData.noAO = true;
    this.engine.scene.add(this.gizmoHelper);
    this.gizmoProxy = new THREE.Object3D();
    this.engine.scene.add(this.gizmoProxy);
    this.gizmo.addEventListener('dragging-changed', ev => {
      this.cameras.controls.enabled = !ev.value && (this.cameras.mode === 'orbit' || this.cameras.mode === 'iso');
      // valores do início do arrasto: a escala proporcional é sempre relativa a eles (sem "pulos")
      if (ev.value) this._gizmoStart = { scale: this.gizmoProxy.scale.clone(), position: this.gizmoProxy.position.clone() };
      if (!ev.value) this._commitGizmo();
      this.gizmoActive = ev.value;
    });
    this.gizmo.addEventListener('objectChange', () => this._gizmoChanged());
    this.gizmoTarget = null;
    this.followHooks = []; // movimento em 3ª pessoa: módulos (pulo, nado, veículo...) — ver _tick
  }

  attachGizmo(id) {
    const v = this.scenes.view(id);
    if (!v || !this.store.isGM) return this.detachGizmo();
    const k = v.e.kind;
    if (['wall', 'door', 'window'].includes(k)) { this.detachGizmo(); this._showHandles(v); return; }
    if (k === 'template') { this.detachGizmo(); return; }
    this._hideHandles();
    this.gizmoTarget = id;
    this.gizmoProxy.position.copy(v.root.position);
    if (k === 'token') this.gizmoProxy.position.copy(v.displayPos);
    this.gizmoProxy.rotation.copy(v.root.rotation);
    this.gizmoProxy.scale.copy(v.root.scale);
    this.gizmo.attach(this.gizmoProxy);
    this._applySnapSettings();
    this.emit('gizmo', id);
  }
  detachGizmo() {
    this.gizmo.detach();
    this.gizmoTarget = null;
    this._hideHandles();
    this.emit('gizmo', null);
  }
  setGizmoMode(mode) { this.gizmo.setMode(mode); this._applySnapSettings(); this.emit('gizmo.mode', mode); }
  /** Liga/desliga o gizmo (setas de mover/girar/escalar) ao selecionar. */
  setGizmoEnabled(on) {
    this.options.gizmo = !!on;
    this._syncSelection();
    this.emit('gizmo.enabled', this.options.gizmo);
  }
  _applySnapSettings() {
    const snap = this.options.snap;
    this.gizmo.setTranslationSnap(snap ? this.cell / 2 : null);
    this.gizmo.setRotationSnap(snap ? THREE.MathUtils.degToRad(15) : null);
    this.gizmo.setScaleSnap(snap ? 0.1 : null);
  }
  _gizmoChanged() {
    const v = this.scenes.view(this.gizmoTarget);
    if (!v) return;
    const p = this.gizmoProxy;
    const start = this._gizmoStart?.scale || v.root.scale;
    if (this.gizmo.mode === 'scale' && (this.options.uniformScale || v.e.kind === 'token')) {
      // escala proporcional (trava de aspecto): fator do eixo que mais mudou desde o INÍCIO do arrasto
      const s = p.scale;
      const d = [s.x / (start.x || 1), s.y / (start.y || 1), s.z / (start.z || 1)];
      let k = d.reduce((a, b) => (Math.abs(b - 1) > Math.abs(a - 1) ? b : a), 1);
      k = Math.max(0.05, k);
      p.scale.copy(start).multiplyScalar(k);
    }
    // nunca escala negativa / zero
    p.scale.set(Math.max(0.02, p.scale.x), Math.max(0.02, p.scale.y), Math.max(0.02, p.scale.z));
    if (this.gizmo.mode === 'translate' && this.options.surfaceSnap && v.e.kind !== 'light') {
      p.position.y = this.scenes.surfaceHeightAt(p.position.x, p.position.z, p.position.y + 2, v.e.id);
    }
    if (v.e.kind === 'token') {
      v.displayPos.copy(p.position); v.targetPos.copy(p.position);
      if (this.gizmo.mode === 'scale') v.anim.scale.setScalar(p.scale.x / (start.x || 1));
    } else { v.root.position.copy(p.position); v.root.rotation.copy(p.rotation); v.root.scale.copy(p.scale); }
  }
  _commitGizmo() {
    const v = this.scenes.view(this.gizmoTarget);
    if (!v) return;
    const p = this.gizmoProxy;
    const r3 = n => Math.round(n * 1000) / 1000;
    const changes = { position: p.position.toArray().map(r3) };
    if (v.e.kind !== 'token') { changes.rotation = [p.rotation.x, p.rotation.y, p.rotation.z].map(r3); changes.scale = p.scale.toArray().map(r3); }
    else {
      changes.facing = r3(-p.rotation.y);
      if (this.gizmo.mode === 'scale') {
        // token: a escala vira tamanho do billboard/modelo e do colisor
        const k = p.scale.x / (this._gizmoStart?.scale.x || 1);
        if (Math.abs(k - 1) > 0.01) {
          const [w, hh] = v.e.size || [1, 1.6];
          changes.size = [r3(w * k), r3(hh * k)];
          changes['collider.radius'] = r3((v.e.collider?.radius ?? 0.35) * k);
          changes['collider.height'] = r3((v.e.collider?.height ?? 1.7) * k);
        }
        v.anim.scale.setScalar(1);
        p.scale.set(1, 1, 1);
      }
    }
    if (v.e.kind === 'light' && v.e.type !== 'point') {
      // move o alvo junto
      const d = p.position.clone().sub(new THREE.Vector3(...v.e.position));
      changes.target = (v.e.target || [v.e.position[0], 0, v.e.position[2]]).map((n, i) => r3(n + d.getComponent(i)));
    }
    this.store.updateEntity(v.e.id, changes).catch(err => this.emit('error', err.message));
  }

  // alças para segmentos (parede/porta/janela)
  _showHandles(v) {
    this._hideHandles();
    const g = new THREE.SphereGeometry(0.16, 16, 12);
    const mk = (pt, key) => {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffcc33, depthTest: false, toneMapped: false }));
      m.position.set(pt[0], (v.e.height ?? 2) + 0.15, pt[1]);
      m.renderOrder = 30;
      m.userData.handle = { id: v.e.id, key };
      this.preview.add(m);
      return m;
    };
    this.handles = [mk(v.e.a, 'a'), mk(v.e.b, 'b')];
  }
  _hideHandles() {
    if (this.handles) for (const h of this.handles) { h.removeFromParent(); h.material.dispose(); }
    this.handles = null;
  }

  // ---------------------------------------------------------------- seleção
  select(ids, additive = false) {
    if (!additive) this.selected.clear();
    for (const id of ids) this.selected.add(id);
    this._syncSelection();
  }
  toggleSelect(id) {
    if (this.selected.has(id)) this.selected.delete(id); else this.selected.add(id);
    this._syncSelection();
  }
  clearSelection() { this.selected.clear(); this._syncSelection(); }
  _syncSelection() {
    this.scenes.selection = this.selected; // V7 (P6): props selecionados saem do grupo de instâncias (engine/instancing.js)
    for (const v of this.scenes.tokens()) {
      const s = this.selected.has(v.e.id);
      if (v.selected !== s) { v.selected = s; v._plateKey = ''; v.drawPlate(); }
    }
    // gizmo só quando ligado na barra lateral (ou G/R/B); paredes/portas sempre mostram as alças
    const one = this.selected.size === 1 ? this.scenes.view([...this.selected][0]) : null;
    // ferramentas de módulo com selectGizmo (V5: modo criativo) também mostram o gizmo/alças da seleção
    if (one && (this.tool === 'select' || this.customTools.get(this.tool)?.selectGizmo) && (this.options.gizmo || ['wall', 'door', 'window'].includes(one.e?.kind))) this.attachGizmo(one.e.id);
    else this.detachGizmo();
    this.emit('selection', [...this.selected]);
  }
  selectedEntities() { return [...this.selected].map(id => this.scenes.view(id)?.e).filter(Boolean); }

  setTargets(ids) {
    this.socket.send('target', { tokenIds: ids });
  }
  toggleTarget(id) {
    const mine = new Set(this.store.state.users[this.store.user.id]?.targets || []);
    if (mine.has(id)) mine.delete(id); else mine.add(id);
    this.setTargets([...mine]);
  }
  myTargets() { return (this.store.state.users[this.store.user.id]?.targets || []).filter(id => this.scenes.view(id)); }

  // ---------------------------------------------------------------- DOM
  _bindDom() {
    const d = this.dom;
    d.addEventListener('contextmenu', ev => ev.preventDefault());
    d.addEventListener('pointerdown', ev => this._onDown(ev));
    d.addEventListener('pointermove', ev => this._onMove(ev));
    d.addEventListener('pointerup', ev => this._onUp(ev));
    d.addEventListener('dblclick', ev => this._onDouble(ev));
    window.addEventListener('keydown', ev => this._onKey(ev));
  }

  /**
   * V8 (1.4): atalhos da mesa pelo registro único de teclas (app.keys) — ferramentas, alvo, gizmo, esconder,
   * desfazer/refazer e copiar/colar. Antes eram letras fixas aqui (e brigavam com habilidades, veículos, pesca…).
   */
  bindKeys(keys) {
    const gm = () => this.store.isGM;
    keys.on('target.toggle', () => { if (!this.hover) return false; this.toggleTarget(this.hover); return true; });
    for (const id of ['select', 'measure', 'template', 'ping']) {
      keys.on('tool.' + id, () => { const t = TOOLS.find(x => x.id === id); if (t.gm && !gm()) return false; this.setTool(id); return true; });
    }
    for (const [id, mode] of [['move', 'translate'], ['rotate', 'rotate'], ['scale', 'scale']]) {
      keys.on('gizmo.' + id, () => { if (!gm()) return false; this.setGizmoEnabled(true); this.setGizmoMode(mode); return true; });
    }
    keys.on('edit.hide', () => {
      if (!gm() || !this.selected.size) return false;
      const ents = this.selectedEntities();
      const to = !ents.every(e => e.hidden);
      this.store.updateEntities(ents.map(e => ({ id: e.id, changes: { hidden: to } })));
      return true;
    });
    keys.on('edit.duplicate', () => { if (!gm() || !this.selected.size) return false; this.duplicateSelected(); return true; });
    keys.on('edit.copy', () => { if (!gm() || !this.selected.size) return false; this.copySelected(false); return true; });
    keys.on('edit.cut', () => { if (!gm() || !this.selected.size) return false; this.copySelected(true); return true; });
    keys.on('edit.paste', () => { if (!gm()) return false; this.paste(); return true; });
    const hist = redo => {
      (redo ? this.store.redo() : this.store.undo()).then(msg => this.emit('toast', msg ? (redo ? '↪️ Refeito: ' : '↩️ Desfeito: ') + msg : (redo ? 'Nada para refazer.' : 'Nada para desfazer.'))).catch(err => this.emit('toast', err.message));
      return true;
    };
    keys.on('undo', () => hist(false));
    keys.on('redo', () => hist(true));
  }

  /**
   * V8 (1.6a): cancela qualquer arrasto/captura de ponteiro em curso (janela sem foco, aba oculta, pointercancel,
   * lostpointercapture, entrar/sair de veículo). Arrasto de token = solta onde está (como um pointerup); o resto só é abandonado.
   */
  resetPointer() {
    const d = this.drag, info = this.downInfo;
    this.downInfo = null;
    clearTimeout(this._hoverTimer);
    if (d) {
      this.drag = null;
      try {
        if (d.type === 'move') this._endDrag(d, { shiftKey: false, altKey: false, pointerId: d.pointerId });
        else if (d.type === 'box') this.emit('boxselect', null);
        else this.cancelDraw();
      } catch (e) { console.warn('[reset do ponteiro]', e); }
      try { if (d.pointerId != null) this.dom.releasePointerCapture?.(d.pointerId); } catch { }
    }
    if (d || info) this.cameras.controls.enabled = (this.cameras.mode === 'orbit' || this.cameras.mode === 'iso') && !this.cameras.locked;
  }

  _onDown(ev) {
    if (this.suspended) return; // modo ação (armas) ou câmera cinematográfica controlam o mouse
    if (this.gizmoActive || this.gizmo.dragging) return;
    const ndc = this.ndc(ev);
    this.downInfo = { x: ev.clientX, y: ev.clientY, button: ev.button, ndc: ndc.clone(), time: performance.now(), shift: ev.shiftKey, alt: ev.altKey, ctrl: ev.ctrlKey || ev.metaKey };
    const ct = this.customTools.get(this.tool);
    if (ct && !this.store.isSpectator) {
      if (ev.button === 0) { this.cameras.controls.enabled = false; this.dom.setPointerCapture?.(ev.pointerId); }
      try { ct.onPointerDown?.(ev, ndc); } catch (e) { console.warn('[ferramenta]', e); }
      return;
    }
    if (ev.button !== 0) return;
    if (this.store.isSpectator) return;

    // alças de segmentos
    if (this.handles) {
      const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, this.engine.camera);
      const hit = rc.intersectObjects(this.handles)[0];
      if (hit) { this.drag = { type: 'handle', ...hit.object.userData.handle, mesh: hit.object }; this.dom.setPointerCapture(ev.pointerId); this.cameras.controls.enabled = false; return; }
    }

    if (ev.altKey && this.tool === 'select') { if (!this.toolAllowed || this.toolAllowed('ping')) this._ping(ndc, ev.shiftKey); return; }

    switch (this.tool) {
      case 'select': return this._downSelect(ev, ndc);
      case 'measure': return this._downMeasure(ev, ndc);
      case 'template': return this._downTemplate(ev, ndc);
      case 'ping': return this._ping(ndc, ev.shiftKey);
      case 'wall': case 'door': case 'window': return this._downSegment(ev, ndc);
      case 'zone': case 'reverb': case 'water': return this._downRect(ev, ndc);
      default: return this._downPlace(ev, ndc);
    }
  }

  _downSelect(ev, ndc) {
    const fid = !this.store.isGM && this.cameras.mode === 'follow' ? this.cameras.followTarget?.e?.id : null; // V9 (2.3e): 3ª pessoa clica "através" do próprio personagem
    const hit = this.scenes.pick(ndc, fid ? (x => x.id !== fid) : null);
    if (!hit) {
      if (!ev.shiftKey) this.clearSelection();
      // arrastar no vazio com Shift = seleção em caixa
      if (ev.shiftKey && this.store.isGM) this.drag = { type: 'box', start: { x: ev.clientX, y: ev.clientY } };
      return;
    }
    const e = hit.entity;
    // jogadores: clique em porta/janela/objeto interativo interage
    if (e.kind === 'prop' && (e.primitive === 'stairs' || e.stairs) && !this.store.isGM) { this.emit('open', e); return; }
    if (!this.store.isGM && (['door', 'window'].includes(e.kind) || (e.kind === 'prop' && e.interact?.type && e.interact.type !== 'none'))) { this.interactWith(e); return; }
    if (!this.store.isGM && e.kind === 'prop') return; // mobília/decoração: nada a fazer
    if (e.kind === 'note' && !this.store.isGM) { this.emit('open', e); return; }
    if (ev.shiftKey) this.toggleSelect(e.id);
    else if (!this.selected.has(e.id)) this.select([e.id]);
    if (!this.canControl(e)) return;
    if (e.kind === 'token') {
      const gate = this.moveGate?.(e);
      if (gate && !gate.ok) { this.emit('toast', '⏳ ' + gate.reason); return; }
    }
    if (e.kind === 'token' || e.kind === 'template' || (this.store.isGM && !['wall', 'door', 'window'].includes(e.kind) && ev.ctrlKey)) {
      const ids = [...this.selected].filter(id => { const x = this.scenes.view(id)?.e; return x && this.canControl(x) && (x.kind === 'token' || x.kind === e.kind); });
      const ground = this.scenes.groundPoint(ndc, e.id);
      if (!ground) return;
      const views = ids.map(id => this.scenes.view(id));
      this.drag = {
        type: 'move', ids, anchor: e.id, start: ground.point.clone(), started: false,
        origins: new Map(views.map(v => [v.e.id, (v.e.kind === 'token' ? v.displayPos : v.root.position).clone()])),
        last: new Map(), pointerId: ev.pointerId,
      };
      this.dom.setPointerCapture(ev.pointerId);
      this.cameras.controls.enabled = false;
    }
  }

  _onMove(ev) {
    const ndc = this.ndc(ev);
    this._lastNdc = ndc;
    const ct = this.customTools.get(this.tool);
    if (ct) { try { ct.onPointerMove?.(ev, ndc); } catch (e) { console.warn('[ferramenta]', e); } return; }
    if (this.drag) {
      if (this.drag.type === 'move') return this._moveDrag(ev, ndc);
      if (this.drag.type === 'handle') return this._moveHandle(ev, ndc);
      if (this.drag.type === 'box') return this.emit('boxselect', { x0: this.drag.start.x, y0: this.drag.start.y, x1: ev.clientX, y1: ev.clientY });
      if (this.drag.type === 'template') return this._moveTemplate(ndc);
      if (this.drag.type === 'rect') return this._moveRect(ndc);
    }
    if (this.tool === 'measure' && this.measure) this._moveMeasure(ndc);
    if (this.draw?.type === 'segment') this._moveSegment(ndc, ev);
    // cursor
    if (this.tool === 'select' && !this.drag) {
      // V6 (23): o "hover" fazia um raycast na cena inteira a CADA movimento do mouse (2–20 ms numa cidade): girar a
      // câmera ficava lento fora do Modo Criativo (que já limitava o dele). Agora nada com botão apertado (girando ou
      // arrastando a câmera) e no máximo ~16 por segundo, com um último depois que o mouse para.
      clearTimeout(this._hoverTimer);
      if (ev.buttons) return;
      const now = performance.now();
      if (now - (this._hoverT || 0) < 60) { this._hoverTimer = setTimeout(() => this._hoverPick(ndc, ev), 70); return; }
      this._hoverPick(ndc, ev);
    }
  }
  _hoverPick(ndc, ev) {
    if (this.tool !== 'select' || this.drag) return;
    this._hoverT = performance.now();
    const hit = this.scenes.pick(ndc);
    const e = hit?.entity;
    const interactive = e && (['door', 'window', 'note'].includes(e.kind) || (e.kind === 'prop' && e.interact?.type && e.interact.type !== 'none'));
    this.dom.style.cursor = e ? (this.canControl(e) ? 'grab' : interactive ? 'pointer' : '') : '';
    if (this.hover !== (e?.id || null)) { this.hover = e?.id || null; this.emit('hover', e || null, ev); }
  }

  _moveDrag(ev, ndc) {
    const d = this.drag;
    if (!d.started) {
      if (Math.hypot(ev.clientX - this.downInfo.x, ev.clientY - this.downInfo.y) < 4) return;
      d.started = true;
      for (const id of d.ids) { const v = this.scenes.view(id); if (v) v.dragging = true; }
      // V8 (1.6e): arrastar um token sentado/deitado/escondido LIBERA o assento antes de mover (mesmo caminho do "levantar":
      // servidor limpa pose/furniture/ocupante); Y volta para o piso e a colisão parte do chão, não de dentro do móvel
      for (const id of d.ids) {
        const v = this.scenes.view(id);
        if (!v || v.e.kind !== 'token' || !this.standForDrag?.(v.e)) continue;
        const p = v.displayPos;
        const fy = this.scenes.surfaceHeightAt(p.x, p.z, p.y + 0.3, id);
        const dep = this.physics.depenetrate(v.e, [p.x, fy, p.z]);
        d.last.set(id, dep);
        v.displayPos.y = fy; v.targetPos.y = fy;
      }
      this.dom.style.cursor = 'grabbing';
    }
    const ground = this.scenes.groundPoint(ndc, d.anchor);
    if (!ground) return;
    const delta = ground.point.clone().sub(d.start);
    const bypass = this.store.isGM && ev.altKey;
    for (const id of d.ids) {
      const v = this.scenes.view(id);
      if (!v) continue;
      const o = d.origins.get(id);
      const target = o.clone().add(delta);
      // V7 (12): jogador — o token corre atrás do mouse na velocidade de corrida (mods/dragLimit.js)
      if (v.e.kind === 'token' && this.dragChase?.(v, d, id, target, bypass)) continue;
      if (v.e.kind === 'token') {
        // arrastar = andar pelo chão (não "erguer" o token); a levitação do token (mestre) decide o quanto
        // ele pode subir: 1 = só degraus; 10 = passa por cima do que for mais alto (telhados, 2º andar)
        const from = d.last.get(id) || o.toArray();
        const surf = this.scenes.surfaceHeightAt(target.x, target.z, from[1] + this.liftReach(v.e, bypass), id);
        const { pos } = this.physics.constrain(v.e, from, [target.x, surf, target.z], bypass);
        const L = v.e.lift ?? 1;
        const hover = L >= 6 ? (L - 5) * 0.05 : 0;
        v.displayPos.set(pos[0], surf + hover, pos[2]);
        v.targetPos.copy(v.displayPos);
        const dx = pos[0] - from[0], dz = pos[2] - from[2];
        if (Math.hypot(dx, dz) > 0.02) v.e.facing = Math.atan2(dz, dx);
        d.last.set(id, [pos[0], surf, pos[2]]);
        v.hovering = hover > 0.05; // levitando: sem som de passos
        v.dragRun = true; // animação de corrida enquanto é arrastado
        this.sendDrag(id, [pos[0], surf + hover, pos[2]], v.e.facing, v.hovering);
        v.lastMoveTime = this.engine.elapsed;
      } else {
        v.root.position.copy(target);
        d.last.set(id, target.toArray());
      }
    }
    // régua automática do arrasto: só no combate por turnos
    const av = this.scenes.view(d.anchor);
    if (av && d.started && this.store.state.combat?.active) {
      const a = d.origins.get(d.anchor), b = d.last.get(d.anchor);
      if (b) this._dragRuler(a, new THREE.Vector3(...b));
    }
  }

  _onUp(ev) {
    const info = this.downInfo;
    this.downInfo = null;
    const moved = info ? Math.hypot(ev.clientX - info.x, ev.clientY - info.y) : 99;
    // clique direito sem arrastar = menu de contexto
    if (info && info.button === 2 && moved < 5) {
      if (this.tool === 'measure') { this.clearMeasure(); return; }
      if (this.draw) { this.cancelDraw(); return; }
      // 3ª pessoa: o próprio token (colado na câmera) não atrapalha o clique em portas/objetos
      const fid = this.cameras.mode === 'follow' ? this.cameras.followTarget?.e?.id : null;
      const hit = this.scenes.pick(this.ndc(ev), fid ? (e => e.id !== fid) : null);
      const ground = this.scenes.groundPoint(this.ndc(ev));
      this.emit('contextmenu', { entity: hit?.entity || null, x: ev.clientX, y: ev.clientY, point: ground?.point || null });
      return;
    }
    const ct = this.customTools.get(this.tool);
    if (ct) {
      this.cameras.controls.enabled = this.cameras.mode === 'orbit' || this.cameras.mode === 'iso';
      try { this.dom.releasePointerCapture?.(ev.pointerId); } catch { }
      try { ct.onPointerUp?.(ev, this.ndc(ev)); } catch (e) { console.warn('[ferramenta]', e); }
      return;
    }
    const d = this.drag;
    this.drag = null;
    this.cameras.controls.enabled = this.cameras.mode === 'orbit' || this.cameras.mode === 'iso';
    if (!d) return;
    try { this.dom.releasePointerCapture(ev.pointerId); } catch { }
    if (d.type === 'move') return this._endDrag(d, ev);
    if (d.type === 'handle') return this._endHandle(d);
    if (d.type === 'box') { this.emit('boxselect', null); return this._boxSelect(d.start, { x: ev.clientX, y: ev.clientY }, ev.shiftKey); }
    if (d.type === 'template') return this._endTemplate(d);
    if (d.type === 'rect') return this._endRect(d);
  }

  _endDrag(d, ev) {
    this._clearDragRuler();
    if (!d.started) {
      for (const id of d.ids) { const v = this.scenes.view(id); if (v) v.dragging = false; }
      return;
    }
    const updates = [];
    for (const id of d.ids) {
      const v = this.scenes.view(id);
      if (!v) continue;
      v.dragging = false;
      if (v.e.kind === 'token' && this.dragChaseEnd?.(v, d, id, ev)) continue; // V7 (12): termina de correr até o ponto
      const last = d.last.get(id);
      if (!last) continue;
      if (v.e.kind === 'token') {
        let p = new THREE.Vector3(...last);
        if (!ev.shiftKey) this.snapPoint(p);
        let pos = [p.x, p.y, p.z];
        pos = this.physics.depenetrate(v.e, pos);
        // se encaixe na grade causou colisão, mantém posição livre
        const chk = this.physics.constrain(v.e, last, pos, this.store.isGM && ev.altKey);
        pos = chk.pos;
        const floorY = this.scenes.surfaceHeightAt(pos[0], pos[2], last[1] + 0.3, id);
        pos[1] = Math.round(floorY * 1000) / 1000;
        pos[0] = Math.round(pos[0] * 1000) / 1000; pos[2] = Math.round(pos[2] * 1000) / 1000;
        if (v.e.gravity !== false && this.options.gravity) v.startFall(v.displayPos.y);
        v.targetPos.set(...pos);
        v.lastMoveTime = this.engine.elapsed;
        v.hovering = false;
        v.dragRun = false;
        this.store.moveToken(id, pos, v.e.facing).catch(err => { this.emit('error', err.message); v.targetPos.set(...d.origins.get(id).toArray()); });
        this.scenes.playStep(pos, v);
      } else {
        updates.push({ id, changes: { position: last.map(n => Math.round(n * 1000) / 1000) } });
      }
    }
    if (updates.length) this.store.updateEntities(updates).catch(err => this.emit('error', err.message));
  }

  _onDouble(ev) {
    if (this.suspended) return;
    if (this.tool !== 'select') { if (this.draw?.type === 'segment') this.cancelDraw(); return; }
    const follow = this.cameras.mode === 'follow';
    const hit = this.scenes.pick(this.ndc(ev), follow ? (e => e.id !== this.cameras.followTarget?.e?.id) : null);
    if (!hit) return;
    const e = hit.entity;
    const act = this.defaultActionFor?.(e, ev);
    if (act) { act(); return; }
    // 3ª pessoa: duplo clique só interage (nada de abrir ficha/inspetor — isso é na câmera tática)
    if (follow && !(['door', 'window'].includes(e.kind) || (e.kind === 'prop' && ((e.interact?.type && e.interact.type !== 'none') || e.primitive === 'stairs' || e.stairs)))) return;
    if (e.kind === 'prop' && (e.primitive === 'stairs' || e.stairs)) return this.emit('open', e);
    if (['door', 'window'].includes(e.kind) || (e.kind === 'prop' && e.interact?.type && e.interact.type !== 'none')) return this.interactWith(e);
    this.emit('open', e);
  }

  /** Interage com porta/janela/objeto (via servidor, que valida e difunde). */
  interactWith(e, action = 'toggle', value) {
    this.store.interact(e.id, action, value).then(res => {
      if (res?.result === 'locked') { this.emit('toast', '🔒 Está trancada.'); this.audio?.playOneShot('lock', { position: [(e.a?.[0] ?? e.position[0]), 1, (e.a?.[1] ?? e.position[2])] }); }
      if (res?.result === 'press') this.scenes.view(e.id)?.press?.();
    }).catch(err => this.emit('toast', err.message));
  }

  _boxSelect(a, b, additive) {
    const r = this.dom.getBoundingClientRect();
    const x0 = Math.min(a.x, b.x) - r.left, x1 = Math.max(a.x, b.x) - r.left, y0 = Math.min(a.y, b.y) - r.top, y1 = Math.max(a.y, b.y) - r.top;
    const ids = [];
    for (const v of this.scenes.tokens()) {
      if (!v.root.visible) continue;
      const s = this.engine.toScreen(v.displayPos);
      if (s.visible && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1) ids.push(v.e.id);
    }
    this.select(ids, additive);
  }

  // ---------------------------------------------------------------- alças de segmentos
  _moveHandle(ev, ndc) {
    const g = this.scenes.groundPoint(ndc);
    if (!g) return;
    const p = ev.shiftKey ? g.point : this.snapPoint(g.point.clone(), 'vertex');
    this.drag.mesh.position.x = p.x; this.drag.mesh.position.z = p.z;
    this.drag.point = [p.x, p.z];
  }
  _endHandle(d) {
    if (!d.point) return;
    this.store.updateEntity(d.id, { [d.key]: d.point.map(n => Math.round(n * 1000) / 1000) }).then(() => {
      const v = this.scenes.view(d.id); if (v) this._showHandles(v);
    });
  }

  // ---------------------------------------------------------------- desenho de segmentos
  /** Projeta o ponto na parede mais próxima (portas/janelas encaixam na parede). */
  _wallSnap(p, onlyWall = null) {
    let best = null, bd = onlyWall ? Infinity : 0.9;
    const y = p.y ?? 0;
    for (const v of this.scenes.viewsOf('wall')) {
      const w = v.e;
      if (onlyWall && w.id !== onlyWall.id) continue;
      // prédios: só a parede do andar onde se clicou
      if (!onlyWall && (y < (w.bottom || 0) - 0.3 || y > (w.bottom || 0) + (w.height ?? 3) - 0.3)) continue;
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
      const l2 = dx * dx + dz * dz;
      if (l2 < 1e-4) continue;
      let t = ((p.x - w.a[0]) * dx + (p.z - w.a[1]) * dz) / l2;
      t = Math.max(0, Math.min(1, t));
      const cx = w.a[0] + dx * t, cz = w.a[1] + dz * t;
      const d = Math.hypot(p.x - cx, p.z - cz);
      if (d < bd) { bd = d; best = { x: cx, z: cz, wall: w }; }
    }
    return best;
  }
  _segmentPoint(ev, g) {
    const p = ev?.shiftKey ? g.point.clone() : this.snapPoint(g.point.clone(), 'vertex');
    const kind = this.draw?.kind || this.tool;
    if (kind === 'door' || kind === 'window') {
      const w = this._wallSnap(p, this.draw?.wall || null);
      if (w) { p.x = w.x; p.z = w.z; return { p, wall: w.wall }; }
    }
    return { p, wall: null };
  }

  _downSegment(ev, ndc) {
    const g = this.scenes.groundPoint(ndc);
    if (!g) return;
    const { p, wall } = this._segmentPoint(ev, g);
    if (!this.draw) {
      this.draw = { type: 'segment', kind: this.tool, a: [p.x, p.z], wall, y: g.point.y };
      this._ensureSegPreview();
      return;
    }
    const a = this.draw.a, b = [p.x, p.z];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) return;
    const kind = this.draw.kind;
    const wm = this.options.wallMaterial;
    // base no andar: porta/janela herdam a base da parede; parede desenhada sobre um piso alto nasce nele
    const host = this.draw.wall;
    const base = host ? (host.bottom || 0) : (this.draw.y > 0.25 ? Math.round(this.draw.y * 100) / 100 : 0);
    const ent = createEntity(kind, { a, b, ...(base ? { bottom: base } : {}), ...(kind === 'wall' ? { height: this.options.wallHeight, ...(wm && wm !== 'none' ? { material: wm } : {}) } : {}) });
    this.store.createEntity(ent).catch(err => this.emit('error', err.message));
    if (kind === 'wall') this.draw.a = b; // continua a corrente
    else this.cancelDraw();
  }
  _ensureSegPreview() {
    if (this.segPreview) return;
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.segPreview = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffd23f, depthTest: false, toneMapped: false }));
    this.segPreview.renderOrder = 40;
    this.segLabel = makeLabel('');
    this.preview.add(this.segPreview, this.segLabel);
  }
  _moveSegment(ndc, ev) {
    const g = this.scenes.groundPoint(ndc);
    if (!g || !this.segPreview) return;
    const { p } = this._segmentPoint(ev, g);
    const a = this.draw.a;
    const pos = this.segPreview.geometry.attributes.position;
    pos.setXYZ(0, a[0], 0.05, a[1]); pos.setXYZ(1, p.x, 0.05, p.z); pos.needsUpdate = true;
    this.segPreview.geometry.computeBoundingSphere();
    const dist = sceneDistance(this.scene, a[0], a[1], p.x, p.z);
    setLabel(this.segLabel, `${dist.toFixed(1)} ${UNIT_LABEL[this.scene.grid?.unit] || 'm'}`);
    this.segLabel.position.set((a[0] + p.x) / 2, 0.6, (a[1] + p.z) / 2);
  }
  cancelDraw() {
    this.draw = null;
    if (this.segPreview) { this.segPreview.removeFromParent(); this.segPreview.geometry.dispose(); this.segPreview = null; }
    if (this.segLabel) { this.segLabel.removeFromParent(); this.segLabel = null; }
    if (this.rectPreview) { this.rectPreview.removeFromParent(); this.rectPreview = null; }
    if (this.templatePreview) { this.templatePreview.dispose(); this.templatePreview = null; }
  }

  // ---------------------------------------------------------------- retângulos (zona, reverb, água)
  _downRect(ev, ndc) {
    const g = this.scenes.groundPoint(ndc);
    if (!g) return;
    const p = this.snapPoint(g.point.clone(), 'vertex');
    this.drag = { type: 'rect', start: p.clone(), end: p.clone(), kind: this.tool };
    const mat = new THREE.MeshBasicMaterial({ color: this.tool === 'water' ? 0x3bb3c3 : this.tool === 'reverb' ? 0x55aaff : 0xff4466, transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false });
    this.rectPreview = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat);
    this.rectPreview.position.y = 0.04;
    this.preview.add(this.rectPreview);
    this.cameras.controls.enabled = false;
  }
  _moveRect(ndc) {
    const g = this.scenes.groundPoint(ndc);
    if (!g) return;
    const p = this.snapPoint(g.point.clone(), 'vertex');
    this.drag.end.copy(p);
    const s = this.drag.start;
    this.rectPreview.position.set((s.x + p.x) / 2, s.y + 0.04, (s.z + p.z) / 2);
    this.rectPreview.scale.set(Math.max(0.1, Math.abs(p.x - s.x)), 1, Math.max(0.1, Math.abs(p.z - s.z)));
  }
  _endRect(d) {
    if (this.rectPreview) { this.rectPreview.removeFromParent(); this.rectPreview = null; }
    const s = d.start, e = d.end;
    let w = Math.abs(e.x - s.x), h = Math.abs(e.z - s.z);
    if (w < 0.3 || h < 0.3) { w = Math.max(w, this.cell * 2); h = Math.max(h, this.cell * 2); }
    const center = [(s.x + e.x) / 2, s.y, (s.z + e.z) / 2];
    if (w === this.cell * 2) { center[0] = s.x; center[2] = s.z; }
    let ent;
    // V5 (S): água com corpo — 1,6 m de fundo (bacia real, chão recortado), clara; selecionada, as alças ▲▼ esticam
    if (d.kind === 'water') ent = createEntity('water', { position: [center[0], s.y + 0.15, center[2]], size: [w, h], depth: 1.6, waterKind: 'lake', clarity: 0.75, groundY: Math.round(s.y * 100) / 100 });
    else if (d.kind === 'reverb') ent = createEntity('reverb', { position: center, size: [w, 4, h] });
    else {
      // armadilha pronta (preset) ou zona só de evento (scripts "Token entrou numa zona")
      const preset = TRAP_PRESETS.find(p => p.id === (this.options.zoneTrap ?? 'spikes'));
      ent = createEntity('zone', {
        position: center, size: [w, 3, h],
        name: preset ? preset.label.replace(/^\S+\s/, '') : 'Zona de evento',
        trap: preset ? { ...preset.trap, enabled: true, armed: true, once: true, preset: preset.id } : { enabled: false },
      });
    }
    this.store.createEntity(ent).then(r => {
      this.select(r.ids);
      if (d.kind !== 'water' && d.kind !== 'reverb') this.emit('zone.created', { id: r.ids[0], trap: ent.trap?.enabled });
    }).catch(err => this.emit('error', err.message));
  }

  // ---------------------------------------------------------------- posicionar objetos
  _downPlace(ev, ndc) {
    const tool = this.tool;
    let ent;
    if (tool === 'note' || tool === 'mirror') {
      const s = this.scenes.anySurfacePoint(ndc);
      if (!s) return;
      const n = s.normal;
      if (tool === 'note') ent = createEntity('note', { position: s.point.toArray(), normal: n.toArray(), hidden: true });
      else {
        const yaw = Math.abs(n.y) > 0.7 ? Math.atan2(this.engine.camera.position.x - s.point.x, this.engine.camera.position.z - s.point.z) : Math.atan2(n.x, n.z);
        ent = createEntity('mirror', { position: [s.point.x + n.x * 0.03, Math.abs(n.y) > 0.7 ? s.point.y : s.point.y - 1.1, s.point.z + n.z * 0.03], rotation: [0, yaw, 0] });
      }
    } else {
      const g = this.scenes.groundPoint(ndc);
      if (!g) return;
      const p = this.snapPoint(g.point.clone());
      const pos = [p.x, p.y, p.z];
      switch (tool) {
        case 'light': ent = createEntity('light', { type: this.options.lightType, position: [p.x, p.y + 2.4, p.z], target: [p.x + 2, p.y, p.z], ...(this.options.lightType === 'directional' ? { intensity: 1.5, useKelvin: true, kelvin: 6000, castShadow: true, shadowRes: 2048 } : this.options.lightType === 'spot' ? { intensity: 12 } : {}) }); break;
        case 'prop': {
          const prim = this.options.primitive;
          if (this.onSpawnPrimitive && getPrimitive(prim)) { this.onSpawnPrimitive(prim, pos).catch(err => this.emit('error', err.message)); return; }
          const it = { chest: 'chest', lever: 'lever', button: 'button' }[prim];
          ent = createEntity('prop', { position: pos, primitive: prim, name: PROP_NAMES[prim] || 'Objeto', interact: it ? { type: it, state: it === 'lever' ? 'off' : 'closed' } : undefined, collider: prim === 'plane' ? 'none' : 'box' });
          break;
        }
        case 'sound': ent = createEntity('sound', { position: [p.x, p.y + 1, p.z] }); break;
        case 'emitter': ent = createEntity('emitter', { position: pos, effect: this.options.emitterEffect }); break;
        case 'probe': ent = createEntity('probe', { position: [p.x, p.y + 1, p.z] }); break;
        case 'token': ent = createEntity('token', { position: pos, name: 'Token', disposition: 'hostile' }); break;
        default: return;
      }
    }
    this.store.createEntity(ent).then(r => { if (this.tool !== 'note') this.select(r.ids); else this.emit('open', { ...ent, id: r.ids[0] }); }).catch(err => this.emit('error', err.message));
  }

  // ---------------------------------------------------------------- régua
  _downMeasure(ev, ndc) {
    const g = this.scenes.groundPoint(ndc);
    if (!g) return;
    const p = ev.shiftKey ? g.point.clone() : this.snapPoint(g.point.clone());
    if (!this.measure) this.measure = { points: [p.clone()] };
    this.measure.points.push(p.clone());
    this._moveMeasure(ndc);
  }
  _moveMeasure(ndc) {
    const g = this.scenes.groundPoint(ndc);
    if (!g || !this.measure) return;
    const p = this.snapPoint(g.point.clone());
    const pts = [...this.measure.points.slice(0, -1), p];
    this.measure.points[this.measure.points.length - 1] = p;
    this._drawRuler(this.store.user.id, pts.map(v => v.toArray()), this.store.user.color);
    this.socket.send('ruler', { sceneId: this.store.viewSceneId, points: pts.map(v => v.toArray().map(n => +n.toFixed(2))) });
  }
  clearMeasure() {
    this.measure = null;
    this._drawRuler(this.store.user.id, null);
    this.socket.send('ruler', { sceneId: this.store.viewSceneId, points: null });
  }
  _dragRuler(a, b) {
    this._drawRuler('__drag', [a.toArray(), b.toArray()], '#ffd23f');
  }
  _clearDragRuler() { this._drawRuler('__drag', null); }

  /** Desenha (ou remove) uma régua 3D com rótulo de distância por trecho e total. */
  _drawRuler(key, points, color = '#ffd23f') {
    let r = this.rulers.get(key);
    if (r) { r.group.removeFromParent(); r.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.rulers.delete(key); }
    if (!points || points.length < 2) return;
    const group = new THREE.Group();
    const vs = points.map(p => new THREE.Vector3(p[0], p[1] + 0.08, p[2]));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(vs), new THREE.LineBasicMaterial({ color, depthTest: false, toneMapped: false, linewidth: 2 }));
    line.renderOrder = 40;
    group.add(line);
    let total = 0;
    const unit = UNIT_LABEL[this.scene?.grid?.unit] || 'm';
    for (let i = 1; i < vs.length; i++) {
      const a = vs[i - 1], b = vs[i];
      const d2 = sceneDistance(this.scene, a.x, a.z, b.x, b.z);
      const dy = Math.abs(b.y - a.y) / (this.scene?.grid?.unit === 'ft' ? 0.3048 : this.scene?.grid?.unit === 'in' ? 0.0254 : 1);
      total += Math.hypot(d2, dy > 0.3 ? dy : 0);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshBasicMaterial({ color, depthTest: false, toneMapped: false }));
      dot.position.copy(b); dot.renderOrder = 41;
      group.add(dot);
    }
    const lbl = makeLabel(`${total.toFixed(1)} ${unit}`, color);
    lbl.position.copy(vs[vs.length - 1]).add(new THREE.Vector3(0, 0.7, 0));
    group.add(lbl);
    group.userData.helper = true;
    this.engine.scene.add(group);
    this.rulers.set(key, { group });
  }

  // ---------------------------------------------------------------- áreas de efeito
  _downTemplate(ev, ndc) {
    const g = this.scenes.groundPoint(ndc);
    if (!g) return;
    const p = ev.shiftKey ? g.point.clone() : this.snapPoint(g.point.clone(), this.options.templateShape === 'sphere' || this.options.templateShape === 'cylinder' ? 'vertex' : 'vertex');
    this.drag = { type: 'template', origin: p.clone(), shape: this.options.templateShape, end: p.clone() };
    this.cameras.controls.enabled = false;
  }
  _moveTemplate(ndc) {
    const g = this.scenes.groundPoint(ndc);
    if (!g) return;
    const d = this.drag;
    d.end.copy(g.point);
    const len = Math.max(this.cell, d.origin.distanceTo(new THREE.Vector3(g.point.x, d.origin.y, g.point.z)));
    const cs = this.cell;
    d.length = this.options.snap ? Math.max(cs, Math.round(len / cs) * cs) : len;
    const dir = new THREE.Vector3(g.point.x - d.origin.x, 0, g.point.z - d.origin.z);
    if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
    dir.normalize();
    if (d.shape === 'cone' || d.shape === 'line') dir.y = 0;
    d.direction = dir.toArray().map(n => +n.toFixed(4));
    const ent = createEntity('template', { shape: d.shape, position: [d.origin.x, d.origin.y + (d.shape === 'cone' || d.shape === 'line' ? 1 : 0), d.origin.z], length: +d.length.toFixed(2), direction: d.direction, angle: this.options.coneAngle, color: this.store.user.color });
    if (!this.templatePreview) {
      this.templatePreview = new TemplateView(this.scenes.ctx, { ...ent, id: '__tpl' });
      this.engine.scene.add(this.templatePreview.root);
    } else this.templatePreview.update({ ...ent, id: '__tpl' });
    // destaca tokens contidos
    const inside = this.tokensInTemplate(this.templatePreview);
    this.emit('template.preview', inside);
    setLabel(this._tplLabel || (this._tplLabel = makeLabel('')), `${(sceneDistance(this.scene, 0, 0, d.length, 0)).toFixed(1)} ${UNIT_LABEL[this.scene.grid?.unit] || 'm'}`);
    if (!this._tplLabel.parent) this.preview.add(this._tplLabel);
    this._tplLabel.position.set(g.point.x, d.origin.y + 1.2, g.point.z);
  }
  _endTemplate(d) {
    if (this._tplLabel) { this._tplLabel.removeFromParent(); this._tplLabel = null; }
    if (!this.templatePreview) return;
    const e = { ...this.templatePreview.e };
    delete e.id;
    this.templatePreview.dispose();
    this.templatePreview = null;
    this.emit('template.preview', []);
    this.store.createEntity(e).then(r => { this.emit('template.created', r.ids[0]); }).catch(err => this.emit('error', err.message));
  }
  /** Tokens dentro de uma view de área de efeito. */
  tokensInTemplate(tv) {
    const out = [];
    for (const v of this.scenes.tokens()) {
      if (!v.root.visible) continue;
      const c = v.displayPos.clone().add(new THREE.Vector3(0, (v.e.size?.[1] ?? 1.6) * 0.5, 0));
      const feet = v.displayPos.clone().add(new THREE.Vector3(0, 0.1, 0));
      if (tv.contains(c.toArray()) || tv.contains(feet.toArray())) out.push(v.e);
    }
    return out;
  }

  // ---------------------------------------------------------------- ping
  _ping(ndc, focus) {
    const g = this.scenes.groundPoint(ndc);
    if (!g) return;
    this.socket.send('ping', { sceneId: this.store.viewSceneId, position: g.point.toArray().map(n => +n.toFixed(2)), focus });
  }
  showPing(position, color = '#ffd23f') {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.32, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, depthTest: false, toneMapped: false }));
    ring.position.set(position[0], position[1] + 0.05, position[2]);
    ring.renderOrder = 50;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 8, 1, true).translate(0, 1.5, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, opacity: 0.6, toneMapped: false, depthWrite: false }));
    ring.add(pillar);
    this.engine.scene.add(ring);
    this.audio?.playOneShot('ping', { position, volume: 0.6 });
    const start = this.engine.elapsed;
    const off = this.engine.onUpdate((dt, t) => {
      const k = (t - start) / 2.2;
      ring.scale.setScalar(1 + k * 8);
      ring.material.opacity = Math.max(0, 1 - k);
      pillar.material.opacity = Math.max(0, 0.6 * (1 - k));
      if (k >= 1) { off(); ring.removeFromParent(); ring.geometry.dispose(); ring.material.dispose(); pillar.geometry.dispose(); pillar.material.dispose(); }
    });
  }

  // ---------------------------------------------------------------- rede (arrasto em tempo real)
  _sendDrag(id, position, facing, hover = false, walk = false, foot = false) {
    const e = this.scenes.view(id)?.e;
    if (!e) return;
    const msg = { t: 'drag', sceneId: this.store.viewSceneId, id, position: position.map(n => +n.toFixed(3)), facing, hover: !!hover, walk: !!walk, foot: !!foot }; // V9 (3.2c): foot = andando em 3ª pessoa (server/mods/livePos.js)
    const hidden = !!e.hidden;
    const toGMOnly = p => this.store.state.users[p.userId]?.role === 'gm';
    if (this.rtc?.allChannelsOpen()) {
      this.rtc.broadcast(msg, hidden ? toGMOnly : null);
      // V7 (12): pelo P2P o servidor não vê o caminho; uma amostra a cada ~0,4 s (só conferência, não é repassada)
      const now = performance.now();
      // V9 (3.2c): o mestre também amostra (posição viva); `auditMs` encurta o intervalo perto de um veículo prestes a explodir
      if (now - (this._auditT || 0) > (this.auditMs || 400)) { this._auditT = now; this.socket.send('drag', { ...msg, audit: true }); }
    } else this.socket.send('drag', msg);
  }
  /** Quanto o token pode subir ao ser arrastado (m acima da altura atual), pela levitação 1..10 do token. */
  liftReach(e, bypass = false) {
    if (bypass) return 60;
    const L = Math.max(1, Math.min(10, Number(e?.lift) || 1));
    return L <= 1 ? 0.45 : 0.45 + ((L - 1) / 9) ** 2 * 40;
  }

  _applyRemoteDrag(m) {
    if (m.sceneId !== this.store.viewSceneId) return;
    const v = this.scenes.view(m.id);
    if (!v || v.dragging) return;
    v.targetPos.set(...m.position);
    v.hovering = !!m.hover;
    v.dragRun = !m.walk; // arrastado pelo mouse (corre); 3ª pessoa manda walk
    if (typeof m.facing === 'number') v.e.facing = m.facing;
    v.lastMoveTime = this.engine.elapsed;
  }
  _bindNet() {
    this.store.on('drag', m => this._applyRemoteDrag(m));
    this.rtc?.on('data', m => { if (m.t === 'drag') this._applyRemoteDrag(m); });
    this.store.on('ruler', m => {
      if (m.sceneId !== this.store.viewSceneId) return;
      this._drawRuler(m.by, m.points, m.color);
    });
    this.store.on('ping', m => {
      if (m.sceneId !== this.store.viewSceneId) return;
      this.showPing(m.position, m.color);
      if (m.focus) this.cameras.focusOn(m.position);
    });
  }

  // ---------------------------------------------------------------- teclado
  _onKey(ev) {
    if (ev.defaultPrevented) return; // já tratada por um módulo (ex.: atalhos do veículo)
    const a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
    const k = ev.key.toLowerCase();
    if (ev.key === 'Escape') { this.cancelDraw(); this.clearMeasure(); if (this.tool !== 'select') this.setTool('select'); else this.clearSelection(); return; }
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.selected.size) {
      const ids = this.selectedEntities().filter(e => this.store.isGM || (e.kind === 'template' && this.canControl(e))).map(e => e.id);
      if (ids.length) { this.store.deleteEntities(ids).catch(err => this.emit('error', err.message)); this.clearSelection(); }
      return;
    }
    // V8 (1.4): Ctrl+Z/Y/D/C/X/V, T, gizmo, esconder e as ferramentas agora vêm do registro de teclas (bindKeys)
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    for (const t of [...TOOLS, ...this.customTools.values()]) if (t.key && t.key.toLowerCase() === k && (!t.gm || this.store.isGM)) { this.setTool(t.id); return; }
  }

  duplicateSelected() {
    const ents = this.selectedEntities().map(e => {
      const c = JSON.parse(JSON.stringify(e));
      delete c.id;
      const off = this.cell;
      if (c.position) c.position = [c.position[0] + off, c.position[1], c.position[2] + off];
      if (c.a) { c.a = [c.a[0] + off, c.a[1] + off]; c.b = [c.b[0] + off, c.b[1] + off]; }
      if (c.kind === 'token') { c.vehicleId = c.seat = c.mountId = c.furniture = c.carry = c.ride = c.board = null; } // V9 (3.2c): a cópia não nasce presa ao carro/móvel do original
      return c;
    });
    if (ents.length) this.store.createEntities(ents).then(r => this.select(r.ids));
  }

  // ---------------------------------------------------------------- área de transferência (Ctrl+C / Ctrl+X / Ctrl+V)
  /** Copia (ou recorta) a seleção — inclusive luzes/emissores companheiros — para colar em qualquer cena. */
  copySelected(cut = false) {
    const sel = this.selectedEntities();
    if (!sel.length) return;
    const ids = new Set(sel.map(e => e.id));
    const all = Object.values(this.store.scene?.entities || {});
    const list = [...sel, ...all.filter(e => e.companionOf && ids.has(e.companionOf) && !ids.has(e.id))];
    const pts = list.map(e => e.position || (e.a ? [(e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2] : null)).filter(Boolean);
    const center = pts.reduce((c, p) => [c[0] + p[0] / pts.length, Math.min(c[1], p[1]), c[2] + p[2] / pts.length], [0, Infinity, 0]);
    if (!isFinite(center[1])) center[1] = 0;
    this.clipboard = { ents: JSON.parse(JSON.stringify(list)), center };
    try { localStorage.setItem('vtt:clipboard', JSON.stringify(this.clipboard)); } catch { }
    if (cut) {
      this.store.deleteEntities(list.map(e => e.id)).catch(err => this.emit('error', err.message));
      this.clearSelection();
    }
    this.emit('toast', `${cut ? '✂️ Recortado' : '📋 Copiado'}: ${sel.length} objeto(s). Ctrl+V cola onde está o mouse.`);
  }

  /** Cola o que foi copiado no ponto do chão sob o mouse (mantém a disposição relativa). */
  paste(at = null) {
    let clip = this.clipboard;
    if (!clip) { try { clip = JSON.parse(localStorage.getItem('vtt:clipboard') || 'null'); } catch { clip = null; } }
    if (!clip?.ents?.length) { this.emit('toast', 'Nada copiado. Selecione e aperte Ctrl+C.'); return; }
    let p = at;
    if (!p) { const g = this._lastNdc && this.scenes.groundPoint(this._lastNdc); p = g ? g.point.toArray() : this.cameras.target.toArray(); }
    const dx = p[0] - clip.center[0], dy = p[1] - clip.center[1], dz = p[2] - clip.center[2];
    // ids novos (e grupos de construção novos), com as referências internas remapeadas
    const idMap = new Map(clip.ents.map(e => [e.id, uid('e')]));
    const groupMap = new Map();
    for (const e of clip.ents) if (e.groupId && !groupMap.has(e.groupId)) groupMap.set(e.groupId, uid('g'));
    // toda referência interna é trocada: companionOf, attachTo, generatorFor, links[].target(Id), e os
    // ids de circuito "<grupo>:<andar>:<cômodo>" — nos interruptores e como CHAVES no quadro de luz —,
    // para a cópia não ficar ligada à original. Referências a quem não foi copiado continuam iguais.
    const remapStr = s => {
      if (idMap.has(s)) return idMap.get(s);
      if (s.length < 200) for (const [g0, g1] of groupMap) if (s.includes(g0)) s = s.split(g0).join(g1);
      return s;
    };
    const remapDeep = o => {
      if (typeof o === 'string') return remapStr(o);
      if (Array.isArray(o)) return o.map(remapDeep);
      if (o && typeof o === 'object') { const out = {}; for (const [k, v] of Object.entries(o)) out[remapStr(k)] = remapDeep(v); return out; }
      return o;
    };
    const ents = clip.ents.map(src => {
      const c = remapDeep(src);
      if (c.position) c.position = [c.position[0] + dx, c.position[1] + dy, c.position[2] + dz];
      if (c.a) { c.a = [c.a[0] + dx, c.a[1] + dz]; c.b = [c.b[0] + dx, c.b[1] + dz]; if (typeof c.bottom === 'number') c.bottom += dy; }
      if (c.kind === 'token') { c.vehicleId = null; c.seat = null; c.furniture = null; c.carry = null; c.ride = null; c.mountId = null; c.board = null; }
      if (c.footprint) c.footprint = { ...c.footprint, minX: c.footprint.minX + dx, maxX: c.footprint.maxX + dx, minZ: c.footprint.minZ + dz, maxZ: c.footprint.maxZ + dz };
      return c;
    });
    this.store.createEntities(ents).then(r => { this.select(r.ids.filter(id => !ents.find(e => e.id === id)?.companionOf)); this.emit('toast', `📋 Colado: ${r.ids.length} objeto(s).`); })
      .catch(err => this.emit('error', err.message));
  }

  // ---------------------------------------------------------------- quadro a quadro
  _tick(dt) {
    // movimento em terceira pessoa (WASD com colisão)
    let dir = this.cameras.followMoveInput();
    const v = this.cameras.followTarget;
    const gate = dir && v ? this.moveGate?.(v.e) : null;
    // ganchos de módulos (pulo, agachar, nadar, dirigir...): ctx.speed/ctx.dir/ctx.yFn ou ctx.handled = true
    let ctx = null;
    if (v && this.followHooks?.length && this.canControl(v.e) && !this.cameras.spectate && !(gate && !gate.ok)) {
      const run = this.cameras.bindings ? this.cameras.bindings.isDown('move.run') : this.cameras.keys.has('ShiftLeft');
      ctx = { view: v, dir, dt, run, speed: 3.2 * (run ? 1.8 : 1), yFn: null, handled: false, interaction: this };
      for (const h of this.followHooks) { try { h(ctx); } catch (err) { console.warn('[movimento]', err); } if (ctx.handled) break; }
      if (ctx.handled) return this._tickGizmoFollow();
      dir = ctx.dir;
    }
    if (gate && !gate.ok) { if (!this._gateWarned) { this._gateWarned = true; this.emit('toast', '⏳ ' + gate.reason); setTimeout(() => { this._gateWarned = false; }, 3000); } }
    else if (dir && v && this.canControl(v.e)) {
      const run = ctx ? ctx.run : (this.cameras.bindings ? this.cameras.bindings.isDown('move.run') : this.cameras.keys.has('ShiftLeft')); // V8 (2.1e): o gancho do modo de andar pode proibir a corrida (exausto)
      const speed = ctx ? ctx.speed : 3.2 * (run ? 1.8 : 1);
      const from = [v.displayPos.x, v.targetPos.y, v.displayPos.z];
      const to = [from[0] + dir.x * speed * dt, from[1], from[2] + dir.z * speed * dt];
      let y = this.scenes.surfaceHeightAt(to[0], to[2], from[1] + 0.6, v.e.id);
      if (ctx?.yFn) y = ctx.yFn(y);
      const { pos } = this.physics.constrain(v.e, from, [to[0], y, to[2]]);
      v.dragging = true;
      v.dragRun = run; // 3ª pessoa: corre só com Shift
      v.displayPos.set(pos[0], y, pos[2]);
      v.targetPos.copy(v.displayPos);
      v.e.facing = this.faceDir?.(v, dir) ?? Math.atan2(dir.z, dir.x); // V7 (1): mirando, o corpo segue a mira (strafe)
      v.lastMoveTime = this.engine.elapsed;
      this.sendDrag(v.e.id, [pos[0], y, pos[2]], v.e.facing, false, !run, true);
      this._followMoving = true;
      clearTimeout(this._followCommit);
      this._followCommit = setTimeout(() => {
        v.dragging = false;
        const p = v.displayPos.toArray().map(n => Math.round(n * 1000) / 1000);
        this.store.moveToken(v.e.id, p, v.e.facing).catch(() => { });
      }, 250);
    }
    this._tickGizmoFollow();
  }

  _tickGizmoFollow() {
    // a câmera segue o gizmo quando o objeto é movido remotamente
    if (this.gizmoTarget && !this.gizmo.dragging) {
      const gv = this.scenes.view(this.gizmoTarget);
      if (!gv) this.detachGizmo();
      else if (gv.e.kind === 'token') this.gizmoProxy.position.copy(gv.displayPos);
      else { this.gizmoProxy.position.copy(gv.root.position); this.gizmoProxy.rotation.copy(gv.root.rotation); this.gizmoProxy.scale.copy(gv.root.scale); }
    }
  }
}

const PROP_NAMES = { chest: 'Baú', lever: 'Alavanca', button: 'Botão', barrel: 'Barril', pillar: 'Pilar', table: 'Mesa', box: 'Caixa', cylinder: 'Cilindro', sphere: 'Esfera', plane: 'Plano' };

/** Rótulo em sprite (canvas). */
export function makeLabel(text, color = '#ffd23f') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false, transparent: true }));
  s.scale.set(1.6, 0.4, 1);
  s.renderOrder = 45;
  s.userData.canvas = c;
  s.userData.color = color;
  setLabel(s, text);
  return s;
}
export function setLabel(s, text) {
  const c = s.userData.canvas;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  g.font = 'bold 34px Inter, system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(250, g.measureText(text).width + 24);
  g.fillStyle = 'rgba(10,10,14,0.82)';
  g.beginPath(); g.roundRect?.(128 - w / 2, 6, w, 52, 14); g.fill();
  g.fillStyle = s.userData.color || '#ffd23f';
  g.fillText(text, 128, 34);
  s.material.map.needsUpdate = true;
}

export { uid };
