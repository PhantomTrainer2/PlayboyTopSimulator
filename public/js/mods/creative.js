// V5 (pedidos 48, 49 e 22) — 🛠️ Modo Criativo do mestre (estilo "modo construção" do The Sims).
// F4 (ou o 🛠️ da barra de ferramentas) liga/desliga. Só o mestre: o servidor confirma a entrada (creative.mode,
// server/mods/creative.js) e já recusa para jogadores toda criação/alteração/exclusão (entity.*, scene.update).
//
// No modo:
//   • clique seleciona QUALQUER coisa (objetos, paredes/pisos/telhados gerados, árvores e arbustos, luzes, sons, zonas,
//     emissores, água, tokens, veículos…); clique no chão = terreno e grama; Shift+clique soma; Ctrl+clique pega a
//     construção inteira (groupId); arrastar no vazio = seleção em caixa;
//   • arrastar com o botão esquerdo move (encaixe na grade, Shift solta; Alt = altura); gizmo G/R/B; , . giram;
//     [ ] tamanho; PgUp/PgDn altura; Del apaga; Ctrl+D duplica; Ctrl+C/X/V; Ctrl+Z/Y desfaz/refaz; H oculta; Esc sai;
//   • barra de baixo: ferramentas + catálogo por categoria (objetos, natureza, construção, luz/som/efeitos, itens,
//     monstros, terror, personagens) com busca — clique e clique no mapa, ou arraste para o mapa;
//   • janela "Editor": todos os campos do que está selecionado (inspetor + parâmetros da primitiva + "todos os dados"),
//     edição em lote de vários; janela "Cena": cena, luz/céu, natureza/vento, terreno/grama, painéis do mestre e o resto
//     dos dados da cena.
// Desempenho: desligado não custa nada por quadro (sem ganchos de quadro; os eventos da cena só são ouvidos com o modo
// ligado). O clique usa esferas envolventes em cache (preenchidas aos poucos) para raycast só nos candidatos; o arrasto
// usa um plano (sem raycast por evento); a passada do mouse consulta no máximo ~11×/s.
import * as THREE from 'three';
import { h, clear, openWindow, closeWindow, isWindowOpen, buildForm, tabs } from '../ui/dom.js';
import { buildInspector, inspectorFields, openInspector } from '../ui/inspector.js';
import { KIND_LABELS, createEntity } from '../shared/entities.js';
import { TOOLS } from '../engine/interaction.js';
import { listPrimitives, primitiveCategories, getPrimitive } from '../engine/primitives.js';
import { paramFields, kindFields, terrainFields, dataFields, coveredPaths, jsonView, batchFields } from '../ui/creativeFields.js';
import { renderScenePanel, SCENE_FIELDS } from '../ui/panels/scenePanel.js';
import { renderLighting, renderNatureControls } from '../ui/panels/lightingPanel.js';
import { debounce, deepClone, getPath, setPath } from '../core/util.js';

// "camadas" da cena (sem posição própria): não entram em arrasto/caixa
const LAYER_KINDS = new Set(['terrain', 'decals', 'paint', 'filth', 'wildfire', 'rubble']);
const SEGMENT = new Set(['wall', 'door', 'window']);
const MAX_BOXES = 200;
const KIND_ICON = { token: '♟️', prop: '📦', wall: '🧱', door: '🚪', window: '🪟', light: '💡', sound: '🔊', reverb: '🎚️', note: '📜', zone: '⚠️', emitter: '✨', template: '🔺', model: '🗿', water: '🌊', mirror: '🪞', probe: '🔮', terrain: '🏔️', signal: '📶' };
const r3 = n => Math.round(n * 1000) / 1000;
const isTyping = () => { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable); };
const label = e => `${KIND_LABELS[e.kind] || e.kind}${e.name ? ': ' + e.name : ''}`;

const CATS = [
  { id: 'obj', icon: '📦', label: 'Objetos' },
  { id: 'nature', icon: '🌳', label: 'Natureza' },
  { id: 'build', icon: '🧱', label: 'Construção' },
  { id: 'fx', icon: '💡', label: 'Luz, som e efeitos' },
  { id: 'items', icon: '🎒', label: 'Itens' },
  { id: 'monsters', icon: '👹', label: 'Monstros D&D' },
  { id: 'horror', icon: '🧟', label: 'Terror' },
  { id: 'actors', icon: '♟️', label: 'Personagens' },
];
// entidades rápidas (clique no mapa ou arraste): [ícone, rótulo, tipo, dados]
const FX = [
  ['💡', 'Luz pontual (lâmpada)', 'light', { type: 'point', intensity: 6, distance: 10, offsetY: 2.4 }],
  ['🔥', 'Tocha (luz tremulante)', 'light', { type: 'point', animation: 'flicker', useKelvin: true, kelvin: 2000, intensity: 5, distance: 9, offsetY: 2.2 }],
  ['🔦', 'Holofote', 'light', { type: 'spot', intensity: 12, offsetY: 3 }],
  ['🔮', 'Luz mágica pulsante', 'light', { type: 'point', animation: 'pulse', color: '#8a6bff', intensity: 4, distance: 8, offsetY: 1.6 }],
  ['🔊', 'Som espacial', 'sound', { offsetY: 1 }],
  ['🎵', 'Música de área', 'sound', { area: true, radius: 12, inner: 4, offsetY: 1 }],
  ['🔥', 'Partículas: fogo', 'emitter', { effect: 'fire' }],
  ['💨', 'Partículas: fumaça', 'emitter', { effect: 'smoke' }],
  ['✨', 'Partículas: faíscas', 'emitter', { effect: 'sparks' }],
  ['🪄', 'Partículas: magia', 'emitter', { effect: 'magic' }],
  ['🌟', 'Vaga-lumes', 'emitter', { effect: 'fireflies' }],
  ['🌧️', 'Chuva local', 'emitter', { effect: 'rain', size: [6, 6, 6] }],
  ['❄️', 'Neve local', 'emitter', { effect: 'snow', size: [6, 6, 6] }],
  ['🌫️', 'Neblina rasteira', 'emitter', { effect: 'groundfog', size: [8, 2, 8] }],
  ['📜', 'Nota do mestre', 'note', { hidden: true }],
  ['🪞', 'Espelho', 'mirror', { offsetY: 0.9 }],
  ['🔮', 'Sonda de reflexo', 'probe', { offsetY: 1 }],
];

export function install(app) {
  const cr = new Creative(app);
  app.creative = cr;
  // campos extras no inspetor (também fora do modo): parâmetros das primitivas, terreno, fogo, veículo…
  (app.inspectorFieldProviders ||= []).push(e => paramFields(e), e => kindFields(e, app));
  app.interaction.registerTool(cr.tool);
  app.keys?.register('creative.toggle', { label: '🛠️ Modo Criativo (mestre)', keys: ['F4'], group: 'Edição' });
  app.keys?.on('creative.toggle', () => { cr.toggle(); return true; });
  app.interaction.on('selection', () => cr._selChanged());
  app.interaction.on('tool', id => cr._toolChanged(id));
  app.socket.on('creative.mode', m => { if (app.store.isGM && m.userId !== app.store.user?.id) app.toast(`🛠️ ${m.name || 'Outro mestre'} ${m.on ? 'entrou no' : 'saiu do'} Modo Criativo.`, 'info'); });
  injectStyle();
}

class Creative {
  constructor(app) {
    this.app = app;
    this.on = false;          // ferramenta ativa
    this.resume = false;      // saiu só para usar uma ferramenta de construção do catálogo (volta no Esc)
    this.opts = { settle: true };
    this.spheres = new Map(); // id → { center, r2 } (esfera envolvente no mundo, para o clique)
    this.rc = new THREE.Raycaster();
    this._v = new THREE.Vector3();
    this._list = [];
    this.cat = 'obj';
    this.sub = '';
    this.offs = [];
    this.tool = {
      id: 'creative', icon: '🛠️', label: 'Modo Criativo — mover e editar TUDO (F4)', gm: true, selectGizmo: true, cursor: 'default',
      onActivate: () => this._activate(),
      onDeactivate: () => this._deactivate(),
      onPointerDown: (ev, ndc) => this._down(ev, ndc),
      onPointerMove: (ev, ndc) => this._move(ev, ndc),
      onPointerUp: ev => this._up(ev),
      renderOptions: box => box.append(h('span.hint', '🛠️ Modo Criativo — F4 ou Esc sai')),
    };
    window.addEventListener('keydown', ev => this._key(ev), true);
  }
  get st() { return this.app.store; }
  get it() { return this.app.interaction; }
  get scenes() { return this.app.scenes; }
  get camera() { return this.app.engine.camera; }

  // ================================================================ entrar / sair
  toggle() { if (this.on || this.resume) this.exit(); else this.enter(); }
  enter() {
    if (!this.st.isGM) { this.app.toast('🛠️ O Modo Criativo é só do mestre.', 'error'); return false; }
    if (!this.on) this.it.setTool('creative');
    return this.on;
  }
  exit() {
    const was = this.on;
    this.resume = false;
    if (this.it.tool !== 'select') this.it.setTool('select');
    if (!was) this._teardown();
  }
  /** Usa uma ferramenta de construção (parede, porta, pincel…) e volta ao modo criativo quando ela terminar (Esc). */
  useTool(id) {
    if (!this.st.isGM) return;
    if (!this.on && !this.resume) this.enter();
    this.resume = true;
    this.it.setTool(id);
    if (this.it.tool !== id) this.resume = false;
    this._markCat();
  }
  _toolChanged(id) {
    if (this.resume && id === 'select') { this.resume = false; setTimeout(() => this.enter(), 0); }
  }

  _activate() {
    if (!this.st.isGM) { setTimeout(() => this.it.setTool('select'), 0); return; }
    this.on = true;
    this.resume = false;
    document.body.classList.add('creative-on');
    // o servidor confirma (só mestre); recusou → sai
    this.app.socket.request('creative.mode', { on: true }).catch(err => { this.app.toast('🛠️ ' + err.message, 'error'); this.exit(); });
    if (!this._prev) {
      this._prev = { helpers: this.scenes.showHelpers, gizmo: this.it.options.gizmo };
      this.app.toast('🛠️ Modo Criativo: clique seleciona qualquer coisa, arraste move (Alt = altura), , . giram, [ ] tamanho, Del apaga, Ctrl+Z desfaz, F4/Esc sai.', 'info', 7000);
    }
    this.scenes.setHelpersVisible(true); // luzes, sons, zonas… com marcador clicável
    this.it.options.gizmo = true;
    this._bind();
    this._showBar();
    this._openEditor();
    this._warmSpheres();
    // gizmo/alças na seleção atual (depois: o setTool desliga o gizmo logo após ativar a ferramenta)
    setTimeout(() => { if (this.on) { this.it._syncSelection(); this._syncToolBtns(); } }, 0);
  }
  _deactivate() {
    this.on = false;
    this._cancelPlace();
    if (this.drag?.type === 'move') this._revert(this.drag);
    this.drag = null;
    this.it.emit('boxselect', null);
    this._unbind();
    this._clearBoxes();
    this.it.dom.style.cursor = '';
    if (!this.resume) this._teardown();
  }
  _teardown() {
    if (!this._prev && !document.body.classList.contains('creative-on')) return;
    if (this._prev) {
      this.scenes.setHelpersVisible(this._prev.helpers);
      this.it.options.gizmo = this._prev.gizmo;
      this._prev = null;
      this.app.socket.request('creative.mode', { on: false }).catch(() => { });
    }
    document.body.classList.remove('creative-on');
    if (this.bar) this.bar.style.display = 'none';
    closeWindow('cr-edit');
    this.special = null;
    this.spheres.clear();
    clearTimeout(this._warmT);
    setTimeout(() => this.it._syncSelection(), 0);
  }

  _bind() {
    this._unbind();
    const sc = this.scenes, st = this.st;
    this.offs.push(
      sc.on('entity.changed', e => { if (!e) return; this.spheres.delete(e.id); if (this.it.selected.has(e.id) || this.special?.id === e.id) this._selDirty(); }),
      sc.on('entity.removed', id => this.spheres.delete(id)),
      st.on('view.scene', () => { this.spheres.clear(); this.special = null; this._warmSpheres(); this._renderEditor(); }),
      st.on('entity.created', () => this._warmSpheres()),
    );
  }
  _unbind() { for (const off of this.offs) { try { off?.(); } catch { } } this.offs = []; }

  // ================================================================ seleção rápida (clique)
  /** Esferas envolventes calculadas aos poucos (≤4 ms por vez) — o clique só faz raycast nos candidatos. */
  _warmSpheres() {
    clearTimeout(this._warmT);
    const iter = this.scenes.views.values();
    const box = new THREE.Box3(), sph = new THREE.Sphere();
    const step = () => {
      if (!this.on) return;
      const t0 = performance.now();
      for (;;) {
        const n = iter.next();
        if (n.done) return;
        const v = n.value;
        if (!v?.e || this.spheres.has(v.e.id) || LAYER_KINDS.has(v.e.kind) || v.e.kind === 'token') continue;
        this._sphere(v, box, sph);
        if (performance.now() - t0 > 4) break;
      }
      this._warmT = setTimeout(step, 20);
    };
    this._warmT = setTimeout(step, 50);
  }
  _sphere(v, box = new THREE.Box3(), sph = new THREE.Sphere()) {
    try {
      box.setFromObject(v.root);
      if (box.isEmpty()) return;
      box.getBoundingSphere(sph);
      const r = sph.radius * 1.25 + 0.3; // folga: porta abrindo, árvore balançando
      this.spheres.set(v.e.id, { center: sph.center.clone(), r2: r * r });
    } catch { /* view sem geometria pronta: continua candidata sempre */ }
  }

  /** Igual a scenes.pick, mas só nos objetos cuja esfera cruza o raio. full = se não achar, tenta o pick completo. */
  pick(ndc, { full = false, filter = null } = {}) {
    const rc = this.rc, sc = this.scenes;
    rc.setFromCamera(ndc, this.camera);
    const ray = rc.ray, list = this._list;
    list.length = 0;
    for (const v of sc.views.values()) {
      if (!v.root?.visible || v._shadowOnly) continue;
      if (!sc.layerAllows(v.e?.kind)) continue; // V8: camada de edição do mestre (zonas de áudio/efeito não atrapalham o clique fora da camada)
      const s = v.e && v.e.kind !== 'token' ? this.spheres.get(v.e.id) : null;
      if (s && ray.distanceSqToPoint(s.center) > s.r2) continue;
      const p = v.pickables;
      if (p) for (const o of p) if (o) list.push(o);
    }
    const bm = sc.layer !== 'audio' ? sc.batcher?.meshes?.() : null; // V8: na camada de Áudio só valem as zonas de áudio (como em scenes.pickables)
    if (bm) for (const m of bm) list.push(m);
    let res = null;
    for (const hit of rc.intersectObjects(list, true)) {
      let o = hit.object, id = null;
      if (o.isInstancedMesh && o.userData.batch) id = o.userData.batch.owners[hit.instanceId] || null;
      while (o && !id) { id = o.userData.entityId; o = o.parent; }
      if (!id || !sc.isVisibleObject(hit.object)) continue;
      if (hit.object.userData.billboard && sc._alphaAt(hit) < 0.25) continue;
      const v = sc.views.get(id);
      if (!v || (filter && !filter(v.e))) continue;
      res = { id, point: hit.point, object: hit.object, entity: v.e, view: v, distance: hit.distance };
      break;
    }
    list.length = 0;
    if (!res && full) res = sc.pick(ndc, filter);
    return res;
  }
  _terrainAt(ndc) {
    for (const tv of this.scenes.viewsOf('terrain')) {
      const obj = tv.content || tv.root;
      if (!obj) continue;
      this.rc.setFromCamera(ndc, this.camera);
      const hit = this.rc.intersectObject(obj, true)[0];
      if (hit) return { e: tv.e, point: hit.point };
    }
    return null;
  }

  // ================================================================ mouse
  _down(ev, ndc) {
    if (ev.button !== 0 || !this.on) return;
    // clicou no mapa: a busca/campo do editor perde o foco (Del, Ctrl+Z e as teclas do modo voltam a valer)
    if (isTyping()) document.activeElement.blur();
    if (this.placing) { this._place(ev, ndc); return; }
    // alças das pontas de parede/porta/janela selecionada
    if (this.it.handles?.length) {
      this.rc.setFromCamera(ndc, this.camera);
      const hit = this.rc.intersectObjects(this.it.handles)[0];
      if (hit) { this.drag = { type: 'handle', ...hit.object.userData.handle, mesh: hit.object }; return; }
    }
    const hit = this.pick(ndc, { full: true });
    if (!hit || LAYER_KINDS.has(hit.entity.kind)) {
      if (!ev.shiftKey) this.it.clearSelection();
      const terr = !ev.shiftKey && this._terrainAt(ndc);
      if (terr) { this.special = { kind: 'terrain', id: terr.e.id }; this._renderEditor(); }
      this.drag = { type: 'box', x0: ev.clientX, y0: ev.clientY, additive: ev.shiftKey };
      return;
    }
    const e = hit.entity;
    this.special = null;
    if (ev.shiftKey) { this.it.toggleSelect(e.id); return; }
    if ((ev.ctrlKey || ev.metaKey) && e.groupId) this.selectGroup(e.groupId, false);
    else if (!this.it.selected.has(e.id)) this.it.select([e.id]);
    this._startMove(ev, hit);
  }

  _startMove(ev, hit) {
    const ids = [...this.it.selected];
    const set = new Set(ids);
    const items = [];
    let locked = 0;
    for (const id of ids) {
      const v = this.scenes.view(id);
      if (!v?.e || LAYER_KINDS.has(v.e.kind)) continue;
      if (v.e.locked) { locked++; continue; }
      items.push(this._item(v));
    }
    if (locked) this.app.toast(`🔒 ${locked} objeto(s) travado(s) não se movem (destrave no Editor).`, 'info');
    if (!items.length) return;
    // luz/chama companheira acompanha na tela (quem grava a posição dela é o anfitrião do mestre)
    for (const k of ['light', 'emitter']) for (const v of this.scenes.viewsOf(k)) if (v.e.companionOf && set.has(v.e.companionOf) && !set.has(v.e.id)) items.push({ ...this._item(v), companion: true });
    // "no chão": ao soltar, assenta na superfície do lugar novo (até 20 objetos)
    if (this.opts.settle && items.length <= 20) {
      for (const it of items) {
        const e = it.v.e;
        if (it.companion || SEGMENT.has(e.kind) || e.kind === 'light' || !Array.isArray(e.position)) continue;
        const y = this.scenes.surfaceHeightAt(e.position[0], e.position[2], e.position[1] + 1.5, e.id);
        it.grounded = Math.abs(y - e.position[1]) < 0.06;
      }
    }
    const fov = THREE.MathUtils.degToRad(this.camera.fov || 50);
    const dist = this.camera.position.distanceTo(hit.point);
    this.drag = {
      type: 'move', items, x0: ev.clientX, y0: ev.clientY, lastY: ev.clientY, started: false,
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -hit.point.y), p0: hit.point.clone(),
      hx: 0, hz: 0, vy: 0, delta: new THREE.Vector3(), mpp: 2 * dist * Math.tan(fov / 2) / Math.max(1, this.it.dom.clientHeight),
    };
  }
  _item(v) { return { v, root0: v.root.position.clone(), disp0: v.e.kind === 'token' && v.displayPos ? v.displayPos.clone() : null }; }

  _move(ev, ndc) {
    const d = this.drag;
    if (!d) { this._hover(ev, ndc); return; }
    if (d.type === 'box') { this.it.emit('boxselect', { x0: d.x0, y0: d.y0, x1: ev.clientX, y1: ev.clientY }); return; }
    if (d.type === 'handle') {
      const e = this.st.entity(d.id);
      this.rc.setFromCamera(ndc, this.camera);
      const p = this.rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(e?.bottom || 0)), this._v);
      if (!p) return;
      const q = ev.shiftKey ? p.clone() : this.it.snapPoint(p.clone(), 'vertex');
      d.mesh.position.x = q.x; d.mesh.position.z = q.z;
      d.point = [q.x, q.z];
      return;
    }
    if (d.type !== 'move') return;
    if (!d.started) {
      if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 4) return;
      d.started = true;
      for (const it of d.items) if (it.disp0) it.v.dragging = true;
      this.it.dom.style.cursor = 'grabbing';
    }
    const dyPx = ev.clientY - d.lastY;
    d.lastY = ev.clientY;
    if (ev.altKey) d.vy -= dyPx * d.mpp; // Alt: sobe/desce
    else {
      this.rc.setFromCamera(ndc, this.camera);
      const p = this.rc.ray.intersectPlane(d.plane, this._v);
      if (p) { d.hx = p.x - d.p0.x; d.hz = p.z - d.p0.z; }
    }
    let dx = d.hx, dz = d.hz, dy = d.vy;
    if (this.it.options.snap && !ev.shiftKey) {
      const s = this.it.cell / 2 || 0.75;
      dx = Math.round(dx / s) * s; dz = Math.round(dz / s) * s; dy = Math.round(dy / 0.05) * 0.05;
    }
    d.delta.set(dx, dy, dz);
    this._applyDelta(d);
  }
  _applyDelta(d) {
    for (const it of d.items) {
      const v = it.v;
      if (it.disp0) { v.displayPos.copy(it.disp0).add(d.delta); v.targetPos?.copy(v.displayPos); v.lastMoveTime = this.app.engine.elapsed; continue; }
      v.root.position.copy(it.root0).add(d.delta);
      if (!v.root.matrixAutoUpdate) v.root.updateMatrix();
      v.root.matrixWorldNeedsUpdate = true;
    }
    this._writeBoxes(d.delta);
  }
  _revert(d) {
    for (const it of d.items || []) {
      const v = it.v;
      if (it.disp0) { v.displayPos.copy(it.disp0); v.targetPos?.copy(it.disp0); v.dragging = false; continue; }
      v.root.position.copy(it.root0);
      if (!v.root.matrixAutoUpdate) v.root.updateMatrix();
      v.root.matrixWorldNeedsUpdate = true;
    }
    this._writeBoxes(null);
  }

  _up(ev) {
    const d = this.drag;
    this.drag = null;
    if (!d || !this.on) return;
    this.it.dom.style.cursor = '';
    if (d.type === 'box') {
      this.it.emit('boxselect', null);
      if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) > 5) this._boxSelect(d, ev);
      return;
    }
    if (d.type === 'handle') {
      if (d.point) this.st.updateEntity(d.id, { [d.key]: d.point.map(r3) }).then(() => { if (this.it.selected.has(d.id)) this.it.attachGizmo(d.id); }).catch(err => this.app.toast(err.message, 'error'));
      return;
    }
    if (d.type === 'move') {
      for (const it of d.items) if (it.disp0) it.v.dragging = false;
      if (d.started) this._commitMove(d);
    }
  }

  _commitMove(d) {
    const { x: dx, y: dy, z: dz } = d.delta;
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-6) { this._revert(d); return; }
    const updates = [];
    for (const it of d.items) {
      if (it.companion) continue;
      const e = it.v.e;
      if (SEGMENT.has(e.kind) && e.a && e.b) {
        const ch = { a: [r3(e.a[0] + dx), r3(e.a[1] + dz)], b: [r3(e.b[0] + dx), r3(e.b[1] + dz)] };
        if (dy) ch.bottom = r3((e.bottom || 0) + dy);
        updates.push({ id: e.id, changes: ch });
      } else if (Array.isArray(e.position)) {
        const x = e.position[0] + dx, z = e.position[2] + dz;
        let y = e.position[1] + dy;
        if (it.grounded && !dy) y = this.scenes.surfaceHeightAt(x, z, y + 1.5, e.id);
        const pos = [r3(x), r3(y), r3(z)];
        const ch = { position: pos };
        if (e.kind === 'light' && Array.isArray(e.target)) ch.target = [r3(e.target[0] + dx), r3(e.target[1] + dy), r3(e.target[2] + dz)];
        if (it.disp0) { it.v.displayPos.set(...pos); it.v.targetPos?.set(...pos); }
        updates.push({ id: e.id, changes: ch });
      }
    }
    if (!updates.length) { this._revert(d); return; }
    this.st.updateEntities(updates).then(() => this._selDirty()).catch(err => { this.app.toast(err.message, 'error'); this._revert(d); });
  }

  _boxSelect(d, ev) {
    const r = this.it.dom.getBoundingClientRect();
    const x0 = Math.min(d.x0, ev.clientX) - r.left, x1 = Math.max(d.x0, ev.clientX) - r.left;
    const y0 = Math.min(d.y0, ev.clientY) - r.top, y1 = Math.max(d.y0, ev.clientY) - r.top;
    const v3 = this._v, ids = [];
    for (const v of this.scenes.views.values()) {
      const e = v.e;
      if (!e || !v.root?.visible || v._shadowOnly || LAYER_KINDS.has(e.kind)) continue;
      const s = this.spheres.get(e.id);
      if (e.kind === 'token' && v.displayPos) v3.copy(v.displayPos);
      else if (s) v3.copy(s.center);
      else if (Array.isArray(e.position)) v3.set(e.position[0], e.position[1], e.position[2]);
      else if (e.a && e.b) v3.set((e.a[0] + e.b[0]) / 2, (e.bottom || 0) + 1, (e.a[1] + e.b[1]) / 2);
      else continue;
      v3.project(this.camera);
      if (v3.z > 1 || v3.z < -1) continue;
      const sx = (v3.x + 1) / 2 * r.width, sy = (1 - v3.y) / 2 * r.height;
      if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) ids.push(e.id);
    }
    this.special = null;
    this.it.select(ids, d.additive);
    if (ids.length) this.app.toast(`▭ ${ids.length} selecionado(s).`, 'info', 1500);
  }

  _hover(ev, ndc) {
    const now = performance.now();
    if (now - (this._hoverT || 0) < 90) return;
    this._hoverT = now;
    if (this.placing) { this.it.dom.style.cursor = 'copy'; return; }
    const hit = this.pick(ndc);
    this.it.dom.style.cursor = hit ? 'grab' : '';
    if (this.statusEl) this.statusEl.textContent = hit ? '👆 ' + label(hit.entity) : '';
  }

  // ================================================================ teclado
  _key(ev) {
    if ((!this.on && !this.resume) || ev.defaultPrevented || isTyping()) return;
    if (ev.key === 'Escape') {
      if (!this.on) return; // ferramenta de construção: a interação volta ao "selecionar" e o modo criativo retorna
      let used = true;
      if (this.placing) this._cancelPlace();
      else if (this.drag?.type === 'move') { this._revert(this.drag); for (const it of this.drag.items) if (it.disp0) it.v.dragging = false; this.drag = null; }
      else if (this.it.selected.size || this.special) { this.special = null; this.it.clearSelection(); }
      else used = false; // nada para cancelar: deixa o Esc sair do modo
      if (used) { ev.preventDefault(); ev.stopPropagation(); }
      return;
    }
    if (!this.on || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const big = ev.shiftKey;
    switch (ev.code) {
      case 'Comma': this.rotateSel(big ? 90 : 15); break;
      case 'Period': this.rotateSel(big ? -90 : -15); break;
      case 'BracketLeft': this.scaleSel(big ? 0.5 : 1 / 1.1); break;
      case 'BracketRight': this.scaleSel(big ? 2 : 1.1); break;
      case 'PageUp': this.raiseSel(big ? 1 : 0.25); break;
      case 'PageDown': this.raiseSel(big ? -1 : -0.25); break;
      default: return;
    }
    ev.preventDefault(); ev.stopPropagation();
  }

  // ================================================================ transformações (seleção inteira, 1 passo de desfazer)
  _movable() { return this.it.selectedEntities().filter(e => !LAYER_KINDS.has(e.kind) && !e.locked); }
  _center(ents) {
    let x = 0, z = 0, n = 0;
    for (const e of ents) {
      if (e.a && e.b) { x += (e.a[0] + e.b[0]) / 2; z += (e.a[1] + e.b[1]) / 2; n++; } else if (Array.isArray(e.position)) { x += e.position[0]; z += e.position[2]; n++; }
    }
    return n ? [x / n, z / n] : [0, 0];
  }
  _send(updates, what) {
    if (!updates.length) return;
    this.st.updateEntities(updates).then(() => { this._selDirty(); if (what) this._status(what); }).catch(err => this.app.toast(err.message, 'error'));
  }
  /** Gira a seleção (graus; positivo = anti-horário visto de cima) em volta do próprio centro. */
  rotateSel(deg) {
    const ents = this._movable();
    if (!ents.length) return;
    const ang = deg * Math.PI / 180, cs = Math.cos(ang), sn = Math.sin(ang);
    const [cx, cz] = this._center(ents);
    const many = ents.length > 1;
    const rot = (x, z) => { const dx = x - cx, dz = z - cz; return [r3(cx + dx * cs + dz * sn), r3(cz - dx * sn + dz * cs)]; };
    const ups = [];
    for (const e of ents) {
      const ch = {};
      if (e.a && e.b) { ch.a = rot(e.a[0], e.a[1]); ch.b = rot(e.b[0], e.b[1]); }
      else {
        if (many && Array.isArray(e.position)) { const [x, z] = rot(e.position[0], e.position[2]); ch.position = [x, e.position[1], z]; }
        if (e.kind === 'token') ch.facing = r3((e.facing || 0) - ang);
        else { const r = e.rotation || [0, 0, 0]; ch.rotation = [r[0], r3(r[1] + ang), r[2]]; }
        if (e.kind === 'light' && Array.isArray(e.target) && Array.isArray(e.position)) {
          const p = ch.position || e.position;
          const dx = e.target[0] - e.position[0], dz = e.target[2] - e.position[2];
          ch.target = [r3(p[0] + dx * cs + dz * sn), e.target[1], r3(p[2] - dx * sn + dz * cs)];
        }
      }
      ups.push({ id: e.id, changes: ch });
    }
    this._send(ups, `⟳ ${deg > 0 ? '+' : ''}${deg}°`);
  }
  /** Muda o tamanho (fator k): objetos = escala; token = tamanho e colisor; parede/porta/janela = comprimento; volumes = size. */
  scaleSel(k) {
    const ents = this._movable();
    if (!ents.length) return;
    const ups = [];
    const mul = (arr, n) => arr.map(x => r3(Math.max(0.02, x * k))).slice(0, n);
    for (const e of ents) {
      const ch = {};
      if (e.a && e.b) {
        const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
        ch.a = [r3(mx + (e.a[0] - mx) * k), r3(mz + (e.a[1] - mz) * k)];
        ch.b = [r3(mx + (e.b[0] - mx) * k), r3(mz + (e.b[1] - mz) * k)];
      } else if (e.kind === 'token') {
        const [w, hh] = e.size || [1, 1.6];
        ch.size = [r3(w * k), r3(hh * k)];
        ch['collider.radius'] = r3((e.collider?.radius ?? 0.35) * k);
        ch['collider.height'] = r3((e.collider?.height ?? 1.7) * k);
      } else if (e.kind === 'light') ch.distance = r3(Math.max(0.5, (e.distance || 8) * k));
      else if (e.kind === 'sound') { if (e.area) ch.radius = r3((e.radius || 12) * k); else ch.maxDistance = r3((e.maxDistance || 20) * k); }
      else if (e.kind === 'probe') ch.radius = r3((e.radius || 8) * k);
      else if (['zone', 'reverb', 'emitter', 'water', 'mirror', 'signal'].includes(e.kind) && Array.isArray(e.size)) ch.size = mul(e.size, e.size.length);
      else if (Array.isArray(e.scale) || e.kind === 'prop' || e.kind === 'model') ch.scale = mul(e.scale || [1, 1, 1], 3);
      if (Object.keys(ch).length) ups.push({ id: e.id, changes: ch });
    }
    this._send(ups, `⤢ ×${k.toFixed(2)}`);
  }
  /** Sobe/desce (m). */
  raiseSel(dy) {
    const ents = this._movable();
    const ups = [];
    for (const e of ents) {
      if (e.a && e.b) ups.push({ id: e.id, changes: { bottom: r3((e.bottom || 0) + dy) } });
      else if (Array.isArray(e.position)) {
        const ch = { position: [e.position[0], r3(e.position[1] + dy), e.position[2]] };
        if (e.kind === 'light' && Array.isArray(e.target)) ch.target = [e.target[0], r3(e.target[1] + dy), e.target[2]];
        ups.push({ id: e.id, changes: ch });
      }
    }
    this._send(ups, `${dy > 0 ? '⬆' : '⬇'} ${Math.abs(dy)} m`);
  }

  // ================================================================ seleções úteis
  selectGroup(groupId, toast = true) {
    const ids = Object.values(this.st.scene?.entities || {}).filter(e => e.groupId === groupId && !LAYER_KINDS.has(e.kind)).map(e => e.id);
    this.special = null;
    this.it.select(ids);
    if (toast) this.app.toast(`🏠 Construção inteira: ${ids.length} peça(s) — arraste para mover tudo junto.`, 'info');
  }
  selectSame(e0) {
    const sig = e => `${e.kind}|${e.primitive || ''}`;
    const s = sig(e0);
    const ids = Object.values(this.st.scene?.entities || {}).filter(e => sig(e) === s).map(e => e.id);
    this.special = null;
    this.it.select(ids);
    this.app.toast(`🔁 ${ids.length} iguais selecionados — o Editor edita todos juntos.`, 'info');
  }
  openData(id) { this._openData = id; this.special = null; this.it.select([id]); this._renderEditor(); }

  // ================================================================ caixas da seleção (uma só malha de linhas)
  _selChanged() {
    if (!this.on && !this.resume) return;
    if (this.it.selected.size) this.special = null;
    this._updateBoxes();
    this._renderEditor();
  }
  _selDirty() {
    clearTimeout(this._dirtyT);
    this._dirtyT = setTimeout(() => {
      if (!this.on) return;
      if (!this.drag) this._updateBoxes();
      const w = document.querySelector('.cr-edit');
      if (!w || !w.contains(document.activeElement)) this._renderEditor();
    }, 300);
  }
  _updateBoxes() {
    if (!this.on) return this._clearBoxes();
    const out = [];
    const b = new THREE.Box3();
    for (const id of this.it.selected) {
      if (out.length >= MAX_BOXES) break;
      const v = this.scenes.view(id);
      if (!v?.root || LAYER_KINDS.has(v.e?.kind)) continue;
      try { b.setFromObject(v.root); } catch { b.makeEmpty(); }
      if (b.isEmpty() && Array.isArray(v.e.position)) b.setFromCenterAndSize(this._v.set(...v.e.position), new THREE.Vector3(0.6, 0.6, 0.6));
      if (!b.isEmpty()) out.push(b.clone().expandByScalar(0.03));
    }
    this._boxes = out;
    this._writeBoxes(null);
  }
  _writeBoxes(delta) {
    const boxes = this._boxes || [];
    if (!this.selLines) {
      if (!boxes.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_BOXES * 24 * 3), 3));
      const mat = new THREE.LineBasicMaterial({ color: 0xffd23f, depthTest: false, transparent: true, opacity: 0.85, toneMapped: false });
      this.selLines = new THREE.LineSegments(geo, mat);
      this.selLines.renderOrder = 61;
      this.selLines.frustumCulled = false;
      this.selLines.userData.helper = true;
      this.selLines.userData.noAO = true;
      this.it.preview.add(this.selLines);
    }
    const a = this.selLines.geometry.attributes.position.array;
    const dx = delta?.x || 0, dy = delta?.y || 0, dz = delta?.z || 0;
    let i = 0;
    const P = (x, y, z) => { a[i++] = x + dx; a[i++] = y + dy; a[i++] = z + dz; };
    for (const b of boxes) {
      const { min: m, max: M } = b;
      const c = [[m.x, m.y, m.z], [M.x, m.y, m.z], [M.x, m.y, M.z], [m.x, m.y, M.z], [m.x, M.y, m.z], [M.x, M.y, m.z], [M.x, M.y, M.z], [m.x, M.y, M.z]];
      for (const [p, q] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) { P(...c[p]); P(...c[q]); }
    }
    this.selLines.geometry.setDrawRange(0, boxes.length * 24);
    this.selLines.geometry.attributes.position.needsUpdate = true;
    this.selLines.visible = boxes.length > 0;
  }
  _clearBoxes() { this._boxes = []; if (this.selLines) this.selLines.visible = false; }

  // ================================================================ catálogo: colocar
  _startPlace(entry) {
    if (entry.t === 'tool') return this.useTool(entry.id);
    if (entry.t === 'gen') return this._openGenerator();
    this.placing = entry;
    this.it.dom.style.cursor = 'copy';
    this._status(`📍 ${entry.label}: clique no mapa para colocar (Shift: vários · Esc cancela)`);
    this._markCat();
  }
  _cancelPlace() {
    if (!this.placing) return;
    this.placing = null;
    this.it.dom.style.cursor = '';
    this._status('');
    this._markCat();
  }
  async _place(ev, ndc) {
    const P = this.placing;
    const g = this.scenes.groundPoint(ndc);
    if (!P || !g) return;
    const p = (ev.altKey ? g.point.clone() : this.it.snapPoint(g.point.clone())).toArray().map(r3);
    if (!ev.shiftKey) this._cancelPlace();
    try {
      const ids = await this.spawn(P, p);
      if (ids?.length) { this.special = null; this.it.select(ids); }
    } catch (err) { this.app.toast(err.message, 'error'); }
  }
  /** Cria o que a entrada do catálogo descreve no ponto p (mesmos caminhos do arrastar-e-soltar). */
  async spawn(P, p) {
    const app = this.app, st = this.st;
    switch (P.t) {
      case 'prim': { const id = await app.spawnPrimitive(P.id, p); return id ? [id] : []; }
      case 'quick': {
        const data = deepClone(P.data || {});
        const off = data.offsetY || 0; delete data.offsetY;
        if (P.kind === 'light' && data.type && data.type !== 'point') data.target = [p[0] + 2, p[1], p[2]];
        const r = await st.createEntity(createEntity(P.kind, { ...data, position: [p[0], r3(p[1] + off), p[2]] }));
        return r.ids;
      }
      case 'item': await app.itemLib?.spawn(P.item, 1, p); return [];
      case 'monster': return (await app.bestiary?.spawn(P.id, { position: p })) || [];
      case 'horror': return (await app.horror?.spawn(P.design, { position: p })) || [];
      case 'actor': await app.spawnActorToken(P.id, p); return [];
    }
    return [];
  }
  _dragData(ev, en) {
    const dt = ev.dataTransfer;
    dt.effectAllowed = 'copy';
    switch (en.t) {
      case 'prim': dt.setData('application/x-vtt-prim', en.id); break;
      case 'quick': dt.setData('application/x-vtt-quick', JSON.stringify({ kind: en.kind, data: en.data })); break;
      case 'item': this.app.itemLib?.dragStart(ev, en.item, 1); break;
      case 'monster': dt.setData(this.app.bestiary?.MIME || 'application/x-vtt-monster', JSON.stringify({ id: en.id })); break;
      case 'horror': dt.setData(this.app.horror?.MIME || 'application/x-vtt-horror', JSON.stringify({ id: en.design?.id, design: en.design })); break;
      case 'actor': dt.setData('application/x-vtt-actor', en.id); break;
      default: ev.preventDefault();
    }
  }
  _openGenerator() {
    const i = this.app.sideTabs?.buttons.findIndex(b => /constr|gerad/i.test(b.title || ''));
    if (i >= 0) { this.app.toggleSidebar?.(false); this.app.sideTabs.select(i); } else this.useTool('house');
  }

  /** Entradas de uma categoria do catálogo: { t, id?, kind?, data?, icon, label, sub? } */
  entries(cat) {
    const app = this.app, it = this.it;
    const prim = d => ({ t: 'prim', id: d.id, icon: d.icon || '📦', label: d.label, sub: d.category, badge: d.light ? '💡' : d.emitter ? '🔥' : '' });
    const tool = (id, icon, lbl) => ({ t: 'tool', id, icon, label: lbl, sub: 'Ferramenta' });
    try {
      switch (cat) {
        case 'obj': return listPrimitives().filter(d => d.category !== 'Natureza').map(prim);
        case 'nature': return [
          ...listPrimitives().filter(d => d.category === 'Natureza').map(prim),
          tool('terrain', '🖌️', 'Pincel: relevo, estradas, grama'), tool('water', '🌊', 'Água (lago, piscina)'),
          ...(it.customTools.has('river') ? [tool('river', '🏞️', 'Rio')] : []),
        ];
        case 'build': {
          const core = TOOLS.filter(t => ['wall', 'door', 'window', 'zone', 'reverb', 'water'].includes(t.id)).map(t => tool(t.id, t.icon, t.label));
          const mods = [...it.customTools.values()].filter(t => t.id !== 'creative' && !core.some(c => c.id === t.id)).map(t => tool(t.id, t.icon || '🧰', String(t.label || t.id).split(':')[0]));
          return [...core, ...mods, { t: 'gen', icon: '🗺️', label: 'Gerar mapa ou casa…', sub: 'Geradores' }];
        }
        case 'fx': return FX.map(([icon, lbl, kind, data]) => ({ t: 'quick', kind, data, icon, label: lbl, sub: KIND_LABELS[kind] }));
        case 'items': return (app.itemLib?.entries?.() || []).map(x => ({ t: 'item', item: x.item, icon: x.item?.icon || '🎒', label: x.item?.name || x.id, sub: x.cat }));
        case 'monsters': return (app.bestiary?.list?.() || []).map(m => ({ t: 'monster', id: m.id, icon: '👹', label: m.name, sub: m.type || '' }));
        case 'horror': {
          const ds = [...(app.horror?.designs?.() || []), ...(app.horror?.PRESETS || []).map(p => p.design)];
          return ds.filter(Boolean).map(d => ({ t: 'horror', design: d, icon: '🧟', label: d.name, sub: 'Terror' }));
        }
        case 'actors': return [
          { t: 'quick', kind: 'token', data: { name: 'Token', disposition: 'hostile' }, icon: '♟️', label: 'Token vazio', sub: 'Token' },
          ...Object.values(this.st.state.actors || {}).filter(a => !a.stub).map(a => ({ t: 'actor', id: a.id, icon: '🧑', label: a.name, sub: 'Ficha' })),
        ];
      }
    } catch (err) { console.warn('[criativo] catálogo', err); }
    return [];
  }

  // ================================================================ barra de baixo (ferramentas + catálogo)
  _showBar() {
    if (!this.bar) this._buildBar();
    this.bar.style.display = '';
    this._drawCat();
    this._syncToolBtns();
  }
  _buildBar() {
    const it = this.it, st = this.st;
    const btn = (icon, title, fn, cls = '') => h('button' + cls, { title, onclick: ev => { ev.preventDefault(); fn(ev); this._syncToolBtns(); } }, icon);
    this.modeBtns = {
      translate: btn('✥', 'Mover (G) — ou só arraste o objeto', () => { it.setGizmoEnabled(true); it.setGizmoMode('translate'); }),
      rotate: btn('⟳', 'Girar (R) — ou , e .', () => { it.setGizmoEnabled(true); it.setGizmoMode('rotate'); }),
      scale: btn('⤢', 'Redimensionar (B) — ou [ e ]', () => { it.setGizmoEnabled(true); it.setGizmoMode('scale'); }),
    };
    this.snapBtn = btn('🧲', 'Encaixar na grade (Shift ao arrastar ignora)', () => { it.options.snap = !it.options.snap; it._applySnapSettings(); });
    this.settleBtn = btn('⬇️', 'Assentar no chão/superfície ao soltar (o que estava apoiado)', () => { this.opts.settle = !this.opts.settle; });
    this.statusEl = h('span.cr-status');
    const tools = h('div.cr-tools',
      h('b.cr-title', '🛠️ Criativo'),
      ...Object.values(this.modeBtns), this.snapBtn, this.settleBtn,
      h('span.cr-sep'),
      btn('📑', `Duplicar (${this.app.keys?.label('edit.duplicate') || 'Ctrl+D'})`, () => it.duplicateSelected()),
      btn('🗑', 'Apagar seleção (Del)', () => { const ids = it.selectedEntities().map(e => e.id); if (ids.length) { st.deleteEntities(ids).catch(err => this.app.toast(err.message, 'error')); it.clearSelection(); } }),
      btn('↩️', `Desfazer (${this.app.keys?.label('undo') || 'Ctrl+Z'})`, () => st.undo().then(m => this._status(m ? '↩️ ' + m : 'Nada para desfazer.'))),
      btn('↪️', `Refazer (${this.app.keys?.label('redo')?.split(' / ')[0] || 'Ctrl+Shift+Z'})`, () => st.redo().then(m => this._status(m ? '↪️ ' + m : 'Nada para refazer.'))),
      h('span.cr-sep'),
      btn('🧾', 'Abrir o Editor (campos da seleção)', () => this._openEditor(true)),
      btn('🗺️', 'Cena: grade, mapa, céu, clima, luz, natureza, vento, terreno, grama e o resto dos dados', () => this.openScene()),
      this.statusEl,
      btn('▾', 'Esconder/mostrar o catálogo', () => this.bar.classList.toggle('collapsed')),
      btn('✕ Sair', 'Sair do Modo Criativo (F4)', () => this.exit(), '.cr-exit'),
    );
    this.catBtns = CATS.map(c => h('button.cr-cat', { title: c.label, dataset: { cat: c.id }, onclick: () => { this.cat = c.id; this.sub = ''; this._drawCat(); } }, h('span.cr-cat-ic', c.icon), h('small', c.label)));
    this.search = h('input.cr-search', { type: 'search', placeholder: '🔎 Buscar (sofá, tocha, carro, árvore, goblin…)', oninput: () => this._drawGrid() });
    this.chips = h('div.cr-chips');
    this.grid = h('div.cr-grid');
    this.bar = h('div.cr-bar', tools, h('div.cr-body', h('div.cr-cats', this.catBtns), h('div.cr-main', h('div.cr-searchrow', this.search, this.chips), this.grid)));
    // a barra não deixa cliques "vazarem" para o mapa
    this.bar.addEventListener('pointerdown', ev => ev.stopPropagation());
    document.body.appendChild(this.bar);
  }
  _syncToolBtns() {
    if (!this.bar) return;
    const mode = this.it.gizmo?.mode || 'translate';
    for (const [m, b] of Object.entries(this.modeBtns)) b.classList.toggle('on', mode === m);
    this.snapBtn.classList.toggle('on', !!this.it.options.snap);
    this.settleBtn.classList.toggle('on', !!this.opts.settle);
  }
  _drawCat() {
    if (!this.bar) return;
    for (const b of this.catBtns) b.classList.toggle('active', b.dataset.cat === this.cat);
    this._entries = this.entries(this.cat);
    clear(this.chips);
    const subs = [...new Set(this._entries.map(e => e.sub).filter(Boolean))];
    if (subs.length > 1 && subs.length <= 30) {
      this.chips.append(h('button.chip' + (!this.sub ? '.active' : ''), { onclick: () => { this.sub = ''; this._drawCat(); } }, 'Todos'),
        ...subs.map(s => h('button.chip' + (this.sub === s ? '.active' : ''), { onclick: () => { this.sub = s; this._drawCat(); } }, s)));
    }
    this._drawGrid();
  }
  _drawGrid() {
    if (!this.grid) return;
    clear(this.grid);
    const q = (this.search.value || '').trim().toLowerCase();
    const list = (this._entries || []).filter(e => (!this.sub || e.sub === this.sub) && (!q || `${e.label} ${e.sub || ''} ${e.id || ''}`.toLowerCase().includes(q)));
    for (const en of list.slice(0, 300)) {
      const el = h('div.cr-item', {
        draggable: en.t !== 'tool' && en.t !== 'gen',
        title: `${en.label}${en.sub ? ' — ' + en.sub : ''}\n${en.t === 'tool' || en.t === 'gen' ? 'Clique para usar' : 'Clique e depois clique no mapa — ou arraste para o mapa'}`,
        onclick: () => (this.placing === en ? this._cancelPlace() : this._startPlace(en)),
      }, h('span.ic', en.icon), h('small', en.label), en.badge ? h('span.ci-badge', en.badge) : null);
      el._entry = en;
      el.addEventListener('dragstart', ev => this._dragData(ev, en));
      this.grid.append(el);
    }
    if (!list.length) this.grid.append(h('div.empty', 'Nada encontrado.'));
    else if (list.length > 300) this.grid.append(h('div.hint', `… e mais ${list.length - 300} (use a busca)`));
    this._markCat();
  }
  _markCat() {
    if (!this.grid) return;
    for (const el of this.grid.children) el.classList?.toggle('placing', !!this.placing && el._entry === this.placing);
  }
  _status(t) { if (this.statusEl) this.statusEl.textContent = t || ''; }

  // ================================================================ janela Editor
  _openEditor(force = false) {
    if (!force && isWindowOpen('cr-edit')) return this._renderEditor();
    openWindow('cr-edit', { title: '🛠️ Editor', content: h('div.cr-edit'), width: 370, x: 66, y: 54, className: 'cr-edit-win' });
    this._renderEditor();
  }
  _renderEditor() { clearTimeout(this._edT); this._edT = setTimeout(() => this._drawEditor(), 40); }
  _drawEditor() {
    if (!this.on || !isWindowOpen('cr-edit')) return;
    const ents = this.it.selectedEntities();
    let body, title = '🛠️ Editor';
    try {
      if (this.special?.kind === 'terrain' && this.st.entity(this.special.id)) { body = this._terrainEditor(this.special.id); title += ' — Terreno e grama'; }
      else if (this.special?.kind === 'layer' && this.st.entity(this.special.id)) { body = this._layerEditor(this.special.id); title += ' — ' + label(this.st.entity(this.special.id)); }
      else if (!ents.length) body = this._emptyEditor();
      else if (ents.length === 1) { body = this._singleEditor(ents[0]); title += ' — ' + label(ents[0]); }
      else { body = this._batchEditor(ents); title += ` — ${ents.length} selecionados`; }
    } catch (err) { console.warn('[criativo] editor', err); body = h('div.hint', 'Erro ao montar o editor: ' + err.message); }
    openWindow('cr-edit', { title, content: h('div.cr-edit', body) });
  }

  _emptyEditor() {
    const ents = Object.values(this.st.scene?.entities || {});
    const by = {};
    const K = id => this.app.keys?.label(id) || '—'; // V8 (1.4): dicas de tecla pelo registro
    for (const e of ents) by[e.kind] = (by[e.kind] || 0) + 1;
    return h('div',
      h('div.hint', 'Clique em QUALQUER coisa do cenário para editar: objetos, paredes, pisos, telhados, árvores, arbustos, luzes, sons, zonas, água, tokens, veículos… Clique no chão para o terreno e a grama.'),
      h('div.cr-row', h('button', { onclick: () => this.openScene() }, '🗺️ Cena, clima e luz…'), h('button', { onclick: () => this.openScene(3) }, '🏔️ Terreno e grama…'), h('button', { onclick: () => this.openScene(4) }, '🧩 Painéis do mestre…')),
      h('div.cr-help',
        h('div', '🖱️ Arraste move · Alt+arraste: altura · Shift: sem grade'),
        h('div', '⇧ Shift+clique soma · Ctrl+clique: construção inteira · arraste no vazio: caixa'),
        h('div', `⌨️ ${K('gizmo.move')}/${K('gizmo.rotate')}/${K('gizmo.scale')} gizmo · , . giram · [ ] tamanho · PgUp/PgDn altura`),
        h('div', `Del apaga · ${K('edit.duplicate')} duplica · ${K('edit.copy')}/${K('edit.cut')}/${K('edit.paste')} · ${K('undo')}/${K('redo')} · ${K('edit.hide')} oculta · Esc/F4 sai`)),
      h('div.hint', 'Nesta cena: ' + Object.entries(by).map(([k, n]) => `${KIND_ICON[k] || ''} ${n} ${KIND_LABELS[k] || k}`).join(' · ')),
      this._layersSection(ents),
    );
  }

  /** Camadas sem clique próprio (terreno, sangue/marcas, spray, sujeira, fogo na vegetação, entulho): editar ou limpar. */
  _layersSection(ents) {
    const layers = ents.filter(e => LAYER_KINDS.has(e.kind));
    if (!layers.length) return null;
    return h('div', h('div.form-section', 'Camadas da cena'),
      ...layers.map(e => h('div.cr-row', h('span', { style: { flex: '1' } }, `${KIND_ICON[e.kind] || '🗂️'} ${e.name || KIND_LABELS[e.kind] || e.kind}`),
        h('button', { onclick: () => { this.special = { kind: e.kind === 'terrain' ? 'terrain' : 'layer', id: e.id }; this._renderEditor(); } }, '✏️ Editar'),
        h('button.danger', { title: 'Apaga a camada inteira (Ctrl+Z desfaz)', onclick: () => this.st.deleteEntities([e.id]).then(() => this._renderEditor()).catch(err => this.app.toast(err.message, 'error')) }, e.kind === 'terrain' ? '🗑' : '🧹 Limpar'))));
  }
  _layerEditor(id) {
    const e = this.st.entity(id);
    return h('div',
      h('div.cr-head', h('span.cr-ic', KIND_ICON[e.kind] || '🗂️'), h('div', h('b', e.name || KIND_LABELS[e.kind] || e.kind), h('small', ' camada da cena'))),
      h('div.cr-row', h('button.danger', { onclick: () => { this.special = null; this.st.deleteEntities([id]).then(() => this._renderEditor()).catch(err => this.app.toast(err.message, 'error')); } }, '🧹 Limpar tudo (Ctrl+Z desfaz)'), h('button', { onclick: () => { this.special = null; this._renderEditor(); } }, '↩ Voltar')),
      this._dataSection(id, true));
  }

  _actionRow(ents) {
    const st = this.st, it = this.it;
    const ids = ents.map(e => e.id);
    const allHidden = ents.every(e => e.hidden), allLocked = ents.every(e => e.locked);
    const g = ents[0].groupId && ents.every(e => e.groupId === ents[0].groupId) ? ents[0].groupId : null;
    const same = ents.length === 1 ? Object.values(st.scene?.entities || {}).filter(x => x.kind === ents[0].kind && (x.primitive || '') === (ents[0].primitive || '')).length : 0;
    return h('div.cr-row',
      h('button', { title: `Duplicar (${this.app.keys?.label('edit.duplicate') || 'Ctrl+D'})`, onclick: () => it.duplicateSelected() }, '📑 Duplicar'),
      h('button.danger', { title: 'Apagar (Del) — Ctrl+Z desfaz', onclick: () => { st.deleteEntities(ids).catch(err => this.app.toast(err.message, 'error')); it.clearSelection(); } }, '🗑 Apagar'),
      h('button', { title: `Camada do mestre (${this.app.keys?.label('edit.hide') || '—'})`, onclick: () => st.updateEntities(ids.map(id => ({ id, changes: { hidden: !allHidden } }))) }, allHidden ? '👁 Mostrar' : '🙈 Ocultar'),
      h('button', { title: 'Travado não se move no modo criativo', onclick: () => st.updateEntities(ids.map(id => ({ id, changes: { locked: !allLocked } }))) }, allLocked ? '🔓 Destravar' : '🔒 Travar'),
      g ? h('button', { title: 'Seleciona todas as peças desta construção (paredes, pisos, telhado, portas, móveis, luzes)', onclick: () => this.selectGroup(g) }, '🏠 Construção') : null,
      same > 1 ? h('button', { title: 'Seleciona todos deste tipo na cena (edição em lote)', onclick: () => this.selectSame(ents[0]) }, `🔁 Iguais (${same})`) : null,
      h('button', { title: 'Levar a câmera até aqui', onclick: () => { const e = ents[0]; const p = e.position || (e.a ? [(e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2] : null); if (p) this.app.cameras.focusOn?.(p); } }, '🎯'),
      ents.length === 1 ? h('button', { title: 'Abrir o inspetor numa janela separada', onclick: () => openInspector(this.app, ids[0]) }, '⚙️') : null,
    );
  }
  _transformRow() {
    const b = (t, title, fn) => h('button', { title, onclick: fn }, t);
    return h('div.cr-row.cr-tr', h('span.cr-lbl', 'Ajustar:'),
      b('⟲ 15°', 'Girar à esquerda (,) — Shift: 90°', () => this.rotateSel(15)), b('⟳ 15°', 'Girar à direita (.)', () => this.rotateSel(-15)),
      b('➖', 'Diminuir 10% ([)', () => this.scaleSel(1 / 1.1)), b('➕', 'Aumentar 10% (])', () => this.scaleSel(1.1)),
      b('⬇', 'Descer 25 cm (PgDn)', () => this.raiseSel(-0.25)), b('⬆', 'Subir 25 cm (PgUp)', () => this.raiseSel(0.25)));
  }

  _singleEditor(e) {
    const prim = e.primitive ? getPrimitive(e.primitive) : null;
    const box = h('div',
      h('div.cr-head', h('span.cr-ic', prim?.icon || KIND_ICON[e.kind] || '📦'), h('div', h('b', e.name || KIND_LABELS[e.kind] || e.kind), h('small', ` ${KIND_LABELS[e.kind] || e.kind}${prim ? ' · ' + prim.label : ''}${e.groupId ? ' · 🏠 construção' : ''}`))),
      this._actionRow([e]),
      LAYER_KINDS.has(e.kind) ? null : this._transformRow(),
    );
    const ins = buildInspector(this.app, e.id, { onDeleted: () => this._renderEditor(), rebuild: () => this._renderEditor() });
    if (ins) box.append(ins.el);
    box.append(this._dataSection(e.id, this._openData === e.id));
    this._openData = null;
    return box;
  }

  /** "Todos os dados": o que os formulários não cobrem, gerado dos dados da entidade (montado só ao abrir). */
  _dataSection(id, open = false) {
    const det = h('details.cr-data', h('summary', '🧬 Todos os dados (avançado)'));
    const build = () => {
      if (det._built) return;
      det._built = true;
      const e = this.st.entity(id);
      if (!e) return;
      const exclude = coveredPaths(inspectorFields(e, this.app));
      if (e.kind === 'terrain') for (const k of ['size', 'center', 'res', 'tiles', 'ops', 'layers']) exclude.add(k);
      det.append(this._dataForm(e, exclude, ch => this.st.updateEntity(id, ch)));
    };
    det.addEventListener('toggle', () => { if (det.open) build(); });
    if (open) { det.open = true; build(); }
    return det;
  }
  _dataForm(obj, exclude, send, skipTop) {
    const { fields, skipped } = dataFields(obj, { exclude, ...(skipTop ? { skipTop } : {}) });
    if (!fields.length) return h('div.hint', 'Nada além do que já está no formulário acima.');
    // cópia sem os blocos grandes (entidades da cena, pintura do terreno…)
    const view = {};
    const tops = new Set(fields.filter(f => f.path).map(f => f.path.split('.')[0]));
    for (const k of tops) view[k] = deepClone(obj[k]);
    jsonView(view, fields);
    const pending = {};
    const flush = debounce(() => { const ch = { ...pending }; for (const k of Object.keys(pending)) delete pending[k]; if (Object.keys(ch).length) send(ch)?.catch?.(err => this.app.toast(err.message, 'error')); }, 250);
    const form = buildForm(view, fields, (path, value) => {
      const f = fields.find(x => x.path === path);
      if (f?.json && typeof value === 'string') { try { value = value.trim() ? JSON.parse(value) : null; } catch { this.app.toast('JSON inválido', 'error'); return; } }
      if (f && / \(vazio\)$/.test(f.label) && value === '') value = null;
      setPath(view, path, value);
      pending[path] = value;
      flush();
    }, { pickAsset: t => this.app.pickAsset(t) });
    return h('div', form, skipped.length ? h('div.hint', 'Grandes demais para editar à mão: ' + skipped.join(', ')) : null);
  }

  _batchEditor(ents) {
    const app = this.app, st = this.st;
    const by = new Map();
    for (const e of ents) { const k = KIND_LABELS[e.kind] || e.kind; by.set(k, (by.get(k) || 0) + 1); }
    const sig = e => `${e.kind}|${e.primitive || ''}|${e.interact?.type || ''}|${e.model ? 1 : 0}`;
    const reps = [...new Map(ents.map(e => [sig(e), e])).values()];
    const types = new Map();
    for (const e of ents) { const k = `${e.kind}|${e.primitive || ''}`; const t = types.get(k) || { e, n: 0 }; t.n++; types.set(k, t); }
    const box = h('div',
      h('div.cr-head', h('span.cr-ic', '🗂️'), h('div', h('b', `${ents.length} selecionados`), h('small', ' ' + [...by].map(([k, n]) => `${n} ${k}`).join(' · ')))),
      this._actionRow(ents),
      this._transformRow(),
    );
    if (types.size > 1 && types.size <= 24) {
      box.append(h('div.cr-row', h('span.cr-lbl', 'Só:'), ...[...types.values()].map(({ e, n }) => {
        const p = e.primitive ? getPrimitive(e.primitive) : null;
        return h('button.chip', { title: 'Fica só com estes na seleção', onclick: () => this.it.select(ents.filter(x => x.kind === e.kind && (x.primitive || '') === (e.primitive || '')).map(x => x.id)) }, `${p?.icon || KIND_ICON[e.kind] || ''} ${p?.label || KIND_LABELS[e.kind] || e.kind} (${n})`);
      })));
    }
    const { fields, mixed } = batchFields(reps, e => inspectorFields(e, app), ents);
    if (!fields.length) { box.append(h('div.hint', 'Sem campos em comum — use "Só:" para editar um tipo de cada vez.')); return box; }
    const view = deepClone(ents[0]);
    for (const f of fields) {
      if (f.default !== undefined && getPath(view, f.path) === undefined) setPath(view, f.path, deepClone(f.default));
      if (mixed.has(f.path)) f.label += ' (vários)';
    }
    const ids = ents.map(e => e.id);
    const pending = {};
    const flush = debounce(() => {
      const ch = { ...pending };
      for (const k of Object.keys(pending)) delete pending[k];
      if (Object.keys(ch).length) st.updateEntities(ids.map(id => ({ id, changes: { ...ch } }))).then(() => this._status(`✏️ ${Object.keys(ch).join(', ')} → ${ids.length} objeto(s)`)).catch(err => app.toast(err.message, 'error'));
    }, 250);
    box.append(h('div.form-section', `✏️ Edição em lote (${ids.length})`),
      buildForm(view, fields, (path, value) => { setPath(view, path, value); pending[path] = value; flush(); }, { pickAsset: t => app.pickAsset(t) }));
    return box;
  }

  _terrainEditor(id) {
    const app = this.app, st = this.st;
    const e = st.entity(id);
    const fields = terrainFields(app);
    // sem copiar a pintura do terreno (blocos grandes): só o que o formulário usa
    const view = { grass: deepClone(e.grass || {}), maxHeight: e.maxHeight };
    for (const f of fields) if (f.path && f.default !== undefined && getPath(view, f.path) === undefined) setPath(view, f.path, f.default);
    const pending = {};
    const flush = debounce(() => { const ch = { ...pending }; for (const k of Object.keys(pending)) delete pending[k]; st.updateEntity(id, ch).catch(err => app.toast(err.message, 'error')); }, 250);
    const form = buildForm(view, fields, (path, value) => {
      setPath(view, path, value);
      pending[path] = value;
      // grama: prévia local na hora
      const tv = this.scenes.view(id);
      if (path.startsWith('grass.') && tv?._applyGrassSettings) { try { tv._applyGrassSettings({ ...(tv.grassCfg || {}), [path.slice(6)]: value }); } catch { } }
      flush();
    });
    return h('div',
      h('div.cr-head', h('span.cr-ic', '🏔️'), h('div', h('b', 'Terreno e grama'), h('small', ` ${Math.round(e.size || 0)} m de lado`))),
      form, this._dataSection(id));
  }

  // ================================================================ janela Cena (tudo o que é da cena)
  openScene(tab = 0) {
    if (!this.st.isGM) return;
    if (!this._sceneTabs) {
      this._sceneTabs = tabs([
        { icon: '🗺️', label: 'Cena', render: el => renderScenePanel(this.app, el) },
        { icon: '💡', label: 'Luz e céu', render: el => renderLighting(this.app, el) },
        { icon: '🌿', label: 'Natureza e vento', render: el => renderNatureControls(this.app, el) },
        { icon: '🏔️', label: 'Terreno e grama', onShow: el => this._terrainTab(el) },
        { icon: '🧩', label: 'Painéis do mestre', onShow: el => this._panelsTab(el) },
        { icon: '🧬', label: 'Outros dados', onShow: el => this._sceneDataTab(el) },
      ], 0);
      this._sceneTabs.classList.add('cr-scene');
    }
    openWindow('cr-scene', { title: '🗺️ Cena — tudo o que dá para ajustar', content: this._sceneTabs, width: 430, x: Math.max(10, innerWidth - 830), y: 54, className: 'cr-scene-win' });
    this._sceneTabs.select(tab);
  }
  _terrainTab(el) {
    clear(el);
    const tv = this.scenes.viewsOf('terrain')[0];
    if (!tv) {
      el.append(h('div.hint', 'Esta cena ainda não tem terreno. O pincel cria um no primeiro traço (grama, estradas, relevo, plataformas).'),
        h('button', { onclick: () => this.useTool('terrain') }, '🖌️ Pincel de terreno (Y)'));
      return;
    }
    el.append(this._terrainEditor(tv.e.id));
  }
  _panelsTab(el) {
    clear(el);
    const app = this.app;
    const open = lbl => { const i = app.sideTabs?.buttons.findIndex(b => b.title === lbl); if (i >= 0) { app.toggleSidebar?.(false); app.sideTabs.select(i); } };
    const core = [['♟️', 'Tokens'], ['🗺️', 'Cenas'], ['🗂️', 'Biblioteca'], ['⚔️', 'Combate'], ['🎵', 'Áudio'], ['⚡', 'Macros'], ['👥', 'Jogadores'], ['🎬', 'Diretor'], ['📚', 'Sistemas']];
    el.append(h('div.hint', 'Todas as configurações do mestre ficam nestas abas (abrem na barra da direita). Os ajustes da mesa (permissões, gore, temperatura, D&D…) estão em ⚙️ Ajustes.'),
      h('div.cr-panels', ...core.map(([i, l]) => h('button', { onclick: () => open(l) }, `${i} ${l}`)),
        ...app.extraPanels.map(p => h('button', { onclick: () => open(p.label) }, `${p.icon || '🧩'} ${p.label}`)),
        h('button', { onclick: () => open('Ajustes') }, '⚙️ Ajustes'),
        h('button', { onclick: () => this.openScene(1) }, '🌤️ Iluminação global')),
      h('div.form-section', 'Ajustes da mesa (⚙️)'),
      h('div.hint', (app.settingsSections || []).filter(s => s.gm).map(s => s.title).join(' · ') || '—'));
  }
  _sceneDataTab(el) {
    clear(el);
    const sc = this.st.scene;
    if (!sc) return;
    el.append(h('div.hint', 'Tudo o que está guardado nesta cena e não aparece nas outras abas (módulos: água, temperatura, show, fogo, veículos…).'),
      this._dataForm(sc, coveredPaths(SCENE_FIELDS), ch => this.st.updateScene(sc.id, ch), ['id', 'entities']));
  }
}

function injectStyle() {
  if (document.getElementById('cr-style')) return;
  const s = document.createElement('style');
  s.id = 'cr-style';
  s.textContent = `
body.creative-on .hotbar { display: none; }
.cr-bar { position: absolute; left: 66px; right: calc(var(--side-w) + 12px); bottom: 10px; z-index: 56; background: var(--panel); border: 1px solid var(--accent); border-radius: 14px; box-shadow: var(--shadow); padding: 6px 8px; display: flex; flex-direction: column; gap: 5px; }
body.side-collapsed .cr-bar { right: 12px; }
.cr-tools { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; }
.cr-tools button { padding: 3px 9px; font-size: 16px; line-height: 1.2; }
.cr-tools button.on { background: var(--accent); border-color: var(--accent); color: #fff; }
.cr-tools .cr-exit { font-size: 13px; }
.cr-title { margin-right: 4px; white-space: nowrap; }
.cr-sep { width: 1px; height: 22px; background: var(--border); margin: 0 3px; }
.cr-status { flex: 1; color: var(--text-dim); font-size: 12px; min-width: 60px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cr-body { display: flex; gap: 8px; min-height: 0; }
.cr-bar.collapsed .cr-body { display: none; }
.cr-cats { display: grid; grid-template-columns: repeat(2, 1fr); gap: 3px; align-content: start; }
.cr-cat { display: flex; flex-direction: column; align-items: center; gap: 0; padding: 3px 4px; width: 74px; }
.cr-cat small { font-size: 10px; line-height: 1.1; text-align: center; color: var(--text-dim); }
.cr-cat.active { background: rgba(124, 92, 255, .3); border-color: var(--accent); }
.cr-cat.active small { color: var(--text); }
.cr-cat-ic { font-size: 22px; line-height: 1.1; }
.cr-main { flex: 1; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cr-searchrow { display: flex; gap: 6px; align-items: flex-start; }
.cr-search { width: 230px; flex: none; padding: 4px 8px; background: var(--panel-2); border: 1px solid var(--border); border-radius: 8px; }
.cr-chips { display: flex; gap: 3px; flex-wrap: wrap; max-height: 48px; overflow-y: auto; }
.cr-chips .chip { padding: 1px 8px; font-size: 11px; }
.cr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(78px, 1fr)); gap: 4px; height: 148px; overflow-y: auto; padding-right: 2px; align-content: start; }
.cr-item { position: relative; background: var(--panel-2); border: 1px solid var(--border); border-radius: 9px; display: flex; flex-direction: column; align-items: center; padding: 4px 2px; cursor: pointer; user-select: none; }
.cr-item:hover { border-color: var(--accent); }
.cr-item.placing { outline: 2px solid var(--accent); background: rgba(124, 92, 255, .25); }
.cr-item .ic { font-size: 26px; line-height: 1.15; }
.cr-item small { font-size: 10px; text-align: center; line-height: 1.15; max-height: 2.3em; overflow: hidden; }
.cr-edit { max-height: calc(100vh - 390px); overflow-y: auto; padding-right: 2px; }
.cr-head { display: flex; gap: 8px; align-items: center; margin-bottom: 4px; }
.cr-head .cr-ic { font-size: 28px; }
.cr-head small { color: var(--text-dim); }
.cr-row { display: flex; flex-wrap: wrap; gap: 3px; margin: 4px 0; align-items: center; }
.cr-row button { padding: 3px 7px; font-size: 12px; }
.cr-lbl { font-size: 11px; color: var(--text-dim); margin-right: 2px; }
.cr-help { font-size: 11px; color: var(--text-dim); background: var(--panel-2); border-radius: 8px; padding: 6px 8px; margin: 6px 0; display: grid; gap: 2px; }
.cr-data { margin-top: 8px; border-top: 1px solid var(--border); padding-top: 4px; }
.cr-data summary { cursor: pointer; font-weight: 600; }
.cr-panels { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px; margin: 6px 0; }
.cr-panels button { text-align: left; font-size: 12px; }
.cr-scene .tabs-body { flex: none; height: calc(100vh - 250px); max-height: 680px; }
.cr-edit .form-row > button:only-child, .cr-scene .form-row > button:only-child { grid-column: 1 / -1; text-align: left; }
.cr-scene .tab { font-size: 16px; }
.cr-scene .tab .tab-label { display: block; font-size: 10px; color: var(--text-dim); }
.cr-scene .tab.active .tab-label { color: var(--text); }
`;
  document.head.append(s);
}
