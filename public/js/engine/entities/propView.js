// Objetos de cenário (primitivas e modelos), interativos (baú, alavanca, botão, destrutível)
// e mapas importados (GLTF/.vttmap/FBX/OBJ) com colisores derivados dos metadados.
import * as THREE from 'three';
import { createMaterial, applyMaterialOverride } from '../materials.js';
import { extractMarkers } from '../assets.js';
import { rectSegments } from '../../shared/geometry.js';
import { buildPrimitive as buildRegistered, getPrimitive } from '../primitives.js';
import { mergeStatic } from '../optimize.js';
const _topAxis = new THREE.Vector3(); // V8 (2.3a): eixo da queda de poste/cerca

/**
 * Escada andável (V5, 28): sobe-se pela frente (pé da escada) e sai-se pelo topo; bloqueia as laterais (corrimão) e
 * o fundo alto só para quem está embaixo dela (no andar de baixo). Mesma geometria de architecture.js/buildStairs
 * (degraus de z = 0 a length, subindo para +Z local) e de levels.js/stairEnds.
 */
function stairSegments(e, root) {
  const p = e.position || [0, 0, 0];
  const ry = root?.rotation?.y ?? e.rotation?.[1] ?? 0;
  const sc = root?.scale || { x: 1, y: 1, z: 1 };
  const w = (e.params?.w ?? 1.2) * Math.abs(sc.x), len = (e.params?.length ?? 4.5) * Math.abs(sc.z), hgt = (e.params?.height ?? 3) * Math.abs(sc.y);
  const c = Math.cos(ry), s = Math.sin(ry);
  const W = (x, z) => [p[0] + x * c + z * s, p[2] - x * s + z * c];
  const base = { id: e.id, move: true, vision: !!e.blocksVision, light: !!e.blocksVision, sound: false };
  const y0 = p[1];
  // P5 (5.6): `stairs.openSide` ('left' = x−, 'right' = x+) tira o corrimão desse lado (escada do adarve encostada na muralha, que já é o limite);
  // `stairs.closedTop` fecha o topo (a escada termina numa laje alta, não no andar de cima). Sem esses campos nada muda.
  const open = e.stairs?.openSide, closedTop = !!e.stairs?.closedTop;
  // com `closedTop` a tampa fica 0,12 m ALÉM do último degrau: o token empurrado contra ela para a ~0,13 m da borda do degrau (raio 0,25), ainda em cima do último degrau (y = topo), e segue para a muralha; colada em len ele parava 0,25 m antes, no degrau de baixo
  const capZ = closedTop ? len + 0.12 : len;
  return [
    ...(open === 'left' ? [] : [{ a: W(-w / 2, 0), b: W(-w / 2, len), bottom: y0, top: y0 + hgt + 0.9, ...base }]),
    ...(open === 'right' ? [] : [{ a: W(w / 2, 0), b: W(w / 2, len), bottom: y0, top: y0 + hgt + 0.9, ...base }]),
    { a: W(-w / 2, capZ), b: W(w / 2, capZ), bottom: y0, top: closedTop ? y0 + hgt + 0.9 : y0 + Math.max(0.3, hgt - 0.6), ...base },
  ];
}

const HIDDEN_MARKERS = ['collider', 'door', 'water', 'mirror', 'spawn', 'note', 'sound', 'reverb', 'trap', 'scene'];

/** Esconde nós-marcadores (colisores, portas, etc.) e aplica vidro; retorna os marcadores. */
export function prepareMarkerContent(content) {
  const markers = extractMarkers(content);
  for (const mk of markers) {
    if (HIDDEN_MARKERS.includes(mk.type)) mk.object.visible = false;
    if (mk.type === 'glass') applyMaterialOverride(mk.object, { preset: 'glass', color: mk.params.color || '#ddeeff', ior: mk.params.ior, roughness: mk.params.roughness, dispersion: mk.params.dispersion });
  }
  return markers;
}

/** Segmentos de colisão/visão a partir de COL_/WALL_/WINDOW_ dentro do conteúdo (posição de mundo atual). */
export function markerSegments(content, id) {
  const segs = [];
  content.updateMatrixWorld(true);
  for (const mk of extractMarkers(content)) {
    if (!['collider', 'wall', 'window'].includes(mk.type)) continue;
    const o = mk.obb;
    if (mk.type === 'collider') {
      segs.push(...rectSegments(o.center.x, o.center.z, Math.max(0.02, o.half.x), Math.max(0.02, o.half.z), o.rotY, { id, bottom: o.bottom, top: o.top, move: true, vision: !!mk.params.blocksVision, light: !!mk.params.blocksVision, sound: true }));
    } else {
      const alongX = o.half.x >= o.half.z;
      const hl = alongX ? o.half.x : o.half.z;
      const c = Math.cos(o.rotY), s = Math.sin(o.rotY);
      const dir = alongX ? [c, -s] : [s, c];
      const a = [o.center.x - dir[0] * hl, o.center.z - dir[1] * hl];
      const b = [o.center.x + dir[0] * hl, o.center.z + dir[1] * hl];
      const isWin = mk.type === 'window';
      const blocksV = isWin ? !!mk.params.curtains : mk.params.blocksVision !== false;
      segs.push({ id, a, b, bottom: o.bottom, top: o.top, thickness: Math.min(o.half.x, o.half.z) * 2, move: true, vision: blocksV, light: blocksV, sound: true });
    }
  }
  return segs;
}

function std(color, extra = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra }); }

/** Constrói primitivas procedurais; retorna { group, parts } (parts = partes animadas). */
function buildPrimitive(kind, mat) {
  const g = new THREE.Group();
  const parts = {};
  const mesh = (geo, m = mat) => { const x = new THREE.Mesh(geo, m); x.castShadow = x.receiveShadow = true; return x; };
  switch (kind) {
    case 'cylinder': { const m = mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 32)); m.position.y = 0.5; g.add(m); break; }
    case 'sphere': { const m = mesh(new THREE.SphereGeometry(0.5, 32, 16)); m.position.y = 0.5; g.add(m); break; }
    case 'plane': { mat.side = THREE.DoubleSide; mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -1; /* V8 (P3): plano fino de face única: visível por baixo; colado ao piso */ const m = mesh(new THREE.PlaneGeometry(1, 1)); m.rotation.x = -Math.PI / 2; m.position.y = 0.005; g.add(m); break; }
    case 'pillar': {
      const m = mesh(new THREE.CylinderGeometry(0.3, 0.35, 3, 24)); m.position.y = 1.5; g.add(m);
      const c1 = mesh(new THREE.BoxGeometry(0.85, 0.2, 0.85)); c1.position.y = 0.1; g.add(c1);
      const c2 = c1.clone(); c2.position.y = 2.9; g.add(c2);
      break;
    }
    case 'barrel': {
      const geo = new THREE.CylinderGeometry(0.38, 0.38, 1, 24, 6);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); const k = 1 + 0.12 * (1 - (2 * y) ** 2); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
      geo.computeVertexNormals();
      const m = mesh(geo, std(0x7b5a36)); m.position.y = 0.5; g.add(m);
      for (const y of [0.15, 0.85]) { const r = mesh(new THREE.TorusGeometry(0.41, 0.02, 6, 32), std(0x333333, { metalness: 0.8, roughness: 0.4 })); r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r); }
      break;
    }
    case 'table': {
      const top = mesh(new THREE.BoxGeometry(1.6, 0.08, 0.9), std(0x6b4a2b)); top.position.y = 0.76; g.add(top);
      for (const [x, z] of [[-0.7, -0.35], [0.7, -0.35], [-0.7, 0.35], [0.7, 0.35]]) { const l = mesh(new THREE.BoxGeometry(0.08, 0.72, 0.08), std(0x5a3d22)); l.position.set(x, 0.36, z); g.add(l); }
      break;
    }
    case 'chest': {
      const wood = std(0x6e4724), metal = std(0x9a8048, { metalness: 0.9, roughness: 0.35 });
      const inner = std(0x3a2412, { roughness: 0.95 });
      // caixa oca: fundo + 4 paredes (dá para ver o interior com a tampa aberta)
      const T = 0.05;
      const bottom = mesh(new THREE.BoxGeometry(1, T, 0.6), wood); bottom.position.y = T / 2; g.add(bottom);
      for (const [w, d, x, z] of [[1, T, 0, 0.3 - T / 2], [1, T, 0, -0.3 + T / 2], [T, 0.6, 0.5 - T / 2, 0], [T, 0.6, -0.5 + T / 2, 0]]) {
        const wall = mesh(new THREE.BoxGeometry(w, 0.5, d), wood); wall.position.set(x, 0.25, z); g.add(wall);
      }
      const floor = mesh(new THREE.PlaneGeometry(1 - 2 * T, 0.6 - 2 * T), inner); floor.rotation.x = -Math.PI / 2; floor.position.y = T + 0.002; g.add(floor);
      // aro de metal na borda (moldura, não tampa a abertura)
      for (const [w, d, x, z] of [[1.02, 0.03, 0, 0.305], [1.02, 0.03, 0, -0.305], [0.03, 0.62, 0.505, 0], [0.03, 0.62, -0.505, 0]]) {
        const b = mesh(new THREE.BoxGeometry(w, 0.06, d), metal); b.position.set(x, 0.46, z); g.add(b);
      }
      // tampa: meio-cilindro (cúpula para cima) com face interna escura e tampas laterais
      const lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.5, -0.3); g.add(lidPivot);
      const lidGeo = new THREE.CylinderGeometry(0.3, 0.3, 1, 16, 1, true, 0, Math.PI); lidGeo.rotateZ(Math.PI / 2);
      const lid = mesh(lidGeo, wood); lid.position.set(0, 0, 0.3);
      const lidIn = mesh(lidGeo.clone(), std(0x3a2412, { roughness: 0.95, side: THREE.BackSide })); lidIn.position.copy(lid.position); lidIn.scale.setScalar(0.995);
      for (const sx of [-0.5, 0.5]) {
        const cap = mesh(new THREE.CircleGeometry(0.3, 16, 0, Math.PI), std(0x6e4724, { side: THREE.DoubleSide }));
        cap.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        cap.position.set(sx, 0, 0.3);
        lidPivot.add(cap);
      }
      for (const x of [-0.3, 0.3]) { const strap = mesh(new THREE.TorusGeometry(0.305, 0.015, 6, 16, Math.PI), metal); strap.rotation.y = Math.PI / 2; strap.position.set(x, 0, 0.3); lidPivot.add(strap); }
      lidPivot.add(lid, lidIn);
      const lock = mesh(new THREE.BoxGeometry(0.12, 0.14, 0.04), metal); lock.position.set(0, 0.42, 0.31); g.add(lock);
      // tesouro visível quando há itens dentro
      const treasure = new THREE.Group();
      const gold = std(0xd4a531, { metalness: 1, roughness: 0.3, emissive: 0x3a2600 });
      const pile = mesh(new THREE.SphereGeometry(0.32, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold); pile.scale.set(1.25, 0.45, 0.68); pile.position.y = T; treasure.add(pile);
      for (let i = 0; i < 7; i++) { const c = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 14), gold); c.position.set((Math.random() - 0.5) * 0.7, T + 0.09 + Math.random() * 0.05, (Math.random() - 0.5) * 0.35); c.rotation.set(Math.random() - 0.5, 0, Math.random() - 0.5); treasure.add(c); }
      treasure.visible = false;
      g.add(treasure);
      // brilho interno quando aberto
      // brilho interno quando aberto: emissivo (sem PointLight — mantém o nº de luzes do shader estável)
      const glowMat = new THREE.MeshBasicMaterial({ color: 0xffc860, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
      const glow = mesh(new THREE.PlaneGeometry(0.85, 0.45), glowMat); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.3; glow.castShadow = glow.receiveShadow = false;
      g.add(glow);
      parts.lid = lidPivot; parts.glow = glow; parts.treasure = treasure;
      break;
    }
    case 'lever': {
      const metal = std(0x555a60, { metalness: 0.8, roughness: 0.4 });
      const base = mesh(new THREE.BoxGeometry(0.4, 0.15, 0.3), metal); base.position.y = 0.075; g.add(base);
      const pivot = new THREE.Group(); pivot.position.y = 0.15; g.add(pivot);
      const stick = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), metal); stick.position.y = 0.3; pivot.add(stick);
      const knob = mesh(new THREE.SphereGeometry(0.06, 12, 8), std(0xaa2222)); knob.position.y = 0.6; pivot.add(knob);
      parts.stick = pivot;
      break;
    }
    case 'button': {
      const ped = mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.9, 16), std(0x777777)); ped.position.y = 0.45; g.add(ped);
      const btn = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 16), std(0xcc3333, { emissive: 0x440000 })); btn.position.y = 0.94; g.add(btn);
      parts.button = btn;
      break;
    }
    default: { const m = mesh(new THREE.BoxGeometry(1, 1, 1)); m.position.y = 0.5; g.add(m); }
  }
  return { group: g, parts };
}

export class PropView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.content = null;
    this.parts = {};
    this.anim = 0;
    this.mixer = null;
    this.key = null;
    this.update(e);
  }
  get pickables() { return this.content ? [this.content] : []; }

  async update(e, changes) {
    const prev = this.e;
    this.e = e;
    this.root.position.set(...e.position);
    this.root.rotation.set(...e.rotation);
    this.root.scale.set(...e.scale);
    // campo de flores: a altura de cada flor depende da posição e da rotação da entidade (relevo amostrado na origem),
    // então mover ou girar reconstrói a malha (só essa primitiva; os demais props não mudam)
    const key = JSON.stringify([e.model, e.node, e.primitive, e.params, e.material, e.castShadow, e.receiveShadow, ['flowerfield', 'pack:flower-field'].includes(e.primitive) ? [e.position, e.rotation, e.scale] : null]);
    if (key !== this.key) {
      this.key = key;
      await this._build();
    }
    this._applyGhost();
    this._applyTopple(); // V8 (2.3a)
    if (this.parts.treasure) this.parts.treasure.visible = (e.interact?.items?.length || 0) > 0;
    const prevI = this._istate;
    this._istate = e.interact?.state;
    if (prev && changes && prevI !== this._istate) this._onStateChange(prevI, this._istate);
  }

  /** V8 (C3): o baú LEGADO (primitiva 'chest', já espalhado nos mapas salvos) usa a vista do 'pack:chest' (oco, tampa de cúpula,
   *  conteúdo 3D do inventário: invOf já lê o `interact.items` antigo). Mesma pegada 1×0,6×0,5 e mesmo collider: mapas intactos. */
  _regPrim(e) { return e.primitive === 'chest' && !e.model && getPrimitive('pack:chest') ? 'pack:chest' : e.primitive; }

  async _build() {
    const e = this.e;
    const token = (this._bt = (this._bt || 0) + 1);
    this._disposeContent();
    let content, parts = {};
    if (e.model) {
      try {
        const hasNode = e.node !== undefined && e.node !== null && e.node !== '';
        const { scene, animations } = hasNode ? await this.ctx.assets.loadModelNode(e.model, e.node, e.modelName) : await this.ctx.assets.loadModel(e.model, e.modelName);
        if (token !== this._bt) return;
        content = scene;
        prepareMarkerContent(content);
        if (e.material?.preset && e.material.preset !== 'standard') applyMaterialOverride(content, e.material, { envMap: this.ctx.envFor?.(e.position) });
        if (animations.length) {
          this.mixer = new THREE.AnimationMixer(content);
          this.clips = animations;
          const loopClip = animations.find(c => /idle|loop/i.test(c.name));
          if (loopClip) this.mixer.clipAction(loopClip).play();
        }
      } catch (err) {
        console.warn('[prop] modelo falhou', err);
        content = buildPrimitive('box', std(0xff00ff)).group;
      }
    } else if (getPrimitive(this._regPrim(e))) {
      // primitiva registrada (pacote de assets, arquitetura, natureza...)
      try {
        const reg = buildRegistered(this._regPrim(e), e.params || {}, { envMap: this.ctx.envFor?.(e.position), assets: this.ctx.assets, entity: e, isGM: this.ctx.isGM(), material: e.material });
        content = reg.object;
        // materiais do cache ficam compartilhados (menos programas/trocas de estado); só viram cópia
        // desta instância quando precisam mudar (fantasma do mestre) — ver _ownMaterials()
        // objetos sem animação: junta as malhas por material (bem menos draw calls)
        if (!reg.tick && e.merge !== false) mergeStatic(content);
        this._primTick = reg.tick;
        this._primDispose = reg.dispose;
        if (e.material?.preset && e.material.preset !== 'standard') applyMaterialOverride(content, e.material, { envMap: this.ctx.envFor?.(e.position) });
      } catch (err) {
        console.warn('[prop] primitiva falhou', e.primitive, err);
        content = buildPrimitive('box', std(0xff00ff)).group;
      }
    } else {
      const mat = createMaterial(e.material, { envMap: this.ctx.envFor?.(e.position) });
      const p = buildPrimitive(e.primitive || 'box', mat);
      content = p.group; parts = p.parts;
    }
    // V7 (P3): prop pequeno (maior lado < 0,6 m: tocha, caixote, flor, placa) não projeta sombra — some na escala do
    // mapa e cada um era uma malha a mais na passada de sombra. Só vale sem castShadow explícito na entidade.
    const smallProp = e.castShadow === undefined && (() => { const s = new THREE.Box3().setFromObject(content).getSize(new THREE.Vector3()); return Math.max(s.x, s.y, s.z) < 0.6; })();
    content.traverse(o => {
      if (o.isMesh) {
        // V7 (V4, 3): piso térreo (rua, calçada, pátio: y < 0,3 m) não projeta sombra: é uma lâmina no chão, e cada um
        // era uma passada de sombra (Tóquio tem dezenas de faixas de rua e calçadas)
        const groundFloor = e.primitive === 'floor' && (e.position?.[1] ?? 0) < 0.3;
        o.castShadow = e.castShadow !== false && o.castShadow !== false && !smallProp && !groundFloor;
        o.receiveShadow = e.receiveShadow !== false;
        o.userData.entityId = e.id;
      }
    });
    // shaders novos compilam em paralelo antes do objeto aparecer. Melhor ele surgir um pouco depois do que
    // entrar com o shader ainda compilando: o 1º desenho esperaria a GPU e todo mundo travaria (até ~2 s num
    // PC ocupado). O limite longo é só garantia contra uma compilação que nunca termina.
    if (this.ctx.warmObject) {
      await Promise.race([this.ctx.warmObject(content), new Promise(r => setTimeout(r, 15000))]);
      if (token !== this._bt) return; // reconstruído/apagado enquanto compilava
    }
    this.content = content;
    this.parts = parts;
    if (parts.treasure) parts.treasure.visible = (e.interact?.items?.length || 0) > 0;
    this.root.add(content);
    this.ctx.staticLots?.()?.markDirty(this); // V7 (P3): piso/telhado sem animação pode entrar no lote (engine/staticLots.js)
    this.ctx.instancing?.()?.markDirty(this); // V7 (P5): malhas idênticas podem virar instância (engine/instancing.js)
    // conteúdo sem peças animadas: matrizes fixas (o three não recalcula todo quadro)
    if (!this._primTick && !this.mixer && !Object.keys(parts).length && !content.userData.animated) {
      content.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; });
    }
    this.anim = (e.interact?.state === 'open' || e.interact?.state === 'on') ? 1 : 0;
    this._applyTopple(); // V8 (2.3a): poste/cerca tombado fica deitado também depois de recarregar a página
    this.ctx.onReflectiveChanged?.(this);
    // V6: o conteúdo entra depois do pré-aquecimento — os segmentos calculados antes (sem conteúdo) saíram vazios
    if (e.collider !== 'none' || getPrimitive(e.primitive)?.segments) this.ctx.onSegmentsChanged?.();
  }

  /**
   * V8 (2.3a): poste/semáforo/cerca tombado (e.wreck.s === 'toppled', dir = [x, z] da queda): o conteúdo gira em torno da base até
   * ficar deitado. this._tk = progresso 0..1 da animação (mods/destruction.js); indefinido = já caído. Desfaz quando o reparo limpa o wreck.
   */
  _applyTopple() {
    const e = this.e, c = this.content;
    const on = e?.wreck?.s === 'toppled';
    if (!c || (!on && !this._toppleOn)) return;
    if (!on) { c.quaternion.identity(); c.position.y = this._cy0 ?? 0; c.updateMatrix(); this._toppleOn = false; this._tk = undefined; this._instOff = false; return; }
    if (this._cy0 === undefined) this._cy0 = c.position.y;
    this._toppleOn = true; this._instOff = true; // fora do agrupamento por instâncias (a rotação do conteúdo não entraria)
    const k = this._tk === undefined ? 1 : Math.max(0, Math.min(1, this._tk));
    const dir = Array.isArray(e.wreck.dir) ? e.wreck.dir : [1, 0];
    const ry = this.root.rotation.y, cs = Math.cos(ry), sn = Math.sin(ry);
    // direção da queda do mundo para o espaço local do objeto; eixo = cima × direção (gira o topo para a direção)
    const lx = dir[0] * cs - dir[1] * sn, lz = dir[0] * sn + dir[1] * cs;
    _topAxis.set(lz, 0, -lx);
    if (_topAxis.lengthSq() < 1e-6) _topAxis.set(0, 0, -1);
    _topAxis.normalize();
    c.quaternion.setFromAxisAngle(_topAxis, (Math.PI / 2 - 0.03) * k);
    c.position.y = this._cy0 + 0.07 * k;
    c.updateMatrix();
  }

  /** Troca materiais compartilhados por cópias desta instância (antes de alterá-los). */
  _ownMaterials() {
    if (this._ownedMats || !this.content) return;
    this._ownedMats = true;
    const own = m => { if (!m?.userData?.shared) return m; const c = m.clone(); c.userData = { ...m.userData, shared: false }; return c; };
    this.content.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material); });
  }

  _applyGhost() {
    const ghost = !!this.e.hidden;
    if (ghost) this._ownMaterials();
    this.content?.traverse(o => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (ghost && !m.userData._ghost) { m.userData._ghost = { transparent: m.transparent, opacity: m.opacity }; m.transparent = true; m.opacity = 0.4; m.needsUpdate = true; }
        else if (!ghost && m.userData._ghost) { Object.assign(m, m.userData._ghost); delete m.userData._ghost; m.needsUpdate = true; }
      }
    });
    const destroyed = this.e.interact?.type === 'destructible' && this.e.interact.state === 'destroyed';
    if (this.content) this.content.visible = !destroyed;
  }

  _onStateChange(from, to) {
    if (from === to) return;
    const pos = this.e.position;
    const it = this.e.interact || {};
    const sound = it.sound || { chest: 'chest', lever: 'lever', button: 'lever', destructible: 'hit' }[it.type];
    if (sound) this.ctx.audio?.playOneShot(sound, { position: pos });
    if (it.vfx) this.ctx.vfx?.spawn(it.vfx, { position: [pos[0], pos[1] + 0.8, pos[2]] });
    if (it.type === 'destructible' && to === 'destroyed') {
      this.ctx.vfx?.spawn('explosion', { position: [pos[0], pos[1] + 0.5, pos[2]], scale: 0.6 });
      this.ctx.audio?.playOneShot('explosion', { position: pos, volume: 0.6 });
    }
    // modelos com clipes: open/close/on/off
    if (this.mixer && this.clips) {
      const clip = this.clips.find(c => c.name.toLowerCase().includes(to)) || this.clips.find(c => /open|use|activate|abrir/i.test(c.name));
      if (clip) {
        const a = this.mixer.clipAction(clip);
        a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
        a.timeScale = (to === 'closed' || to === 'off') && !clip.name.toLowerCase().includes(to) ? -1 : 1;
        if (a.timeScale < 0) a.time = clip.duration;
        a.play();
      }
    }
  }

  /** Pressiona botão (animação momentânea). */
  press() { this.pressT = 1; this.ctx.audio?.playOneShot('lever', { position: this.e.position, volume: 0.5 }); }

  tick(dt, t) {
    if (this._primTick) { try { this._primTick(dt, t); } catch (err) { console.warn('[prop] tick', err); this._primTick = null; } }
    // V7 (4): objeto sem nada animável (a maioria numa cidade: ~3 mil por quadro) sai já — `anim` é posto no update()
    const p = this.parts;
    if (!this.mixer && !p.lid && !p.glow && !p.stick && !p.button) return;
    const st = this.e.interact?.state;
    const target = st === 'open' || st === 'on' ? 1 : 0;
    this.anim += (target - this.anim) * Math.min(1, dt * 4);
    if (this.parts.lid) this.parts.lid.rotation.x = -this.anim * 1.9;
    if (this.parts.glow) this.parts.glow.material.opacity = this.anim * 0.55;
    if (this.parts.stick) this.parts.stick.rotation.z = (this.anim * 2 - 1) * 0.7;
    if (this.parts.button) {
      this.pressT = Math.max(0, (this.pressT || 0) - dt * 3);
      this.parts.button.position.y = 0.94 - this.pressT * 0.04;
    }
    this.mixer?.update(dt);
  }

  segments() {
    const e = this.e;
    if (e.wreck?.s === 'toppled') return []; // V8 (2.3a): poste/cerca caído no chão não bloqueia
    // V6: primitiva com contorno próprio (ponte: só os corrimãos bloqueiam, o tabuleiro é chão) — vale com collider 'none'
    // V9 (2.2b): com `ownBox` o contorno próprio vale justamente para collider 'box' (chafariz: borda baixa + coluna)
    const P = this.content && e.collider !== 'markers' ? getPrimitive(e.primitive) : null;
    const own = P && (P.ownBox ? e.collider === 'box' : e.collider !== 'box') ? P.segments : null;
    if (own) { try { return own(e, this.root) || []; } catch (err) { console.warn('[prop] contorno', e.primitive, err); return []; } }
    if (this.content && e.collider === 'markers') { this.root.updateMatrixWorld(true); return markerSegments(this.content, e.id); }
    if (!this.content || e.collider === 'none' || e.material?.preset === 'invisible' && e.collider === 'none') return [];
    if (e.interact?.type === 'destructible' && e.interact.state === 'destroyed') return [];
    this.root.updateMatrixWorld(true);
    // qualquer mudança de objeto refaz os segmentos da cena inteira: o contorno de quem não mexeu
    // (mesmo conteúdo, mesma transformação e estado) sai do cache em vez de percorrer as malhas de novo
    const key = this.mixer ? null : `${this.content.id}|${this.anim}|${!!e.blocksVision}|${this.root.matrixWorld.elements.join(',')}`;
    if (key && key === this._segKey) return this._segCache;
    const segs = this._segments(e);
    this._segKey = key; this._segCache = segs;
    return segs;
  }

  _segments(e) {
    if (e.stairs?.helix) return [];   // V8: lance da torre redonda — a malha é o chão; sem as 3 paredes da escada reta
    if (e.primitive === 'stairs' || e.stairs) return stairSegments(e, this.root);
    const box = new THREE.Box3().setFromObject(this.content);
    if (box.isEmpty()) return [];
    // contorno orientado: usa bbox local do conteúdo
    const inv = new THREE.Box3();
    const m = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    this.content.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); inv.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(m, o.matrixWorld))); } });
    const c = new THREE.Vector3(); inv.getCenter(c);
    const s = new THREE.Vector3(); inv.getSize(s);
    s.multiply(this.root.scale);
    const wc = c.clone().applyMatrix4(this.root.matrixWorld);
    if (s.x < 0.05 || s.z < 0.05) return [];
    return rectSegments(wc.x, wc.z, s.x / 2, s.z / 2, this.root.rotation.y, { id: e.id, bottom: box.min.y, top: box.max.y, move: true, vision: !!e.blocksVision, light: !!e.blocksVision, sound: false });
  }

  /** Topo do objeto para pousar tokens em cima. */
  _disposeContent() {
    if (!this.content) return;
    this.content.removeFromParent();
    // recursos marcados como compartilhados (cache dos pacotes) não são descartados
    this.content.traverse(o => {
      if (!o.isMesh || o.userData.shared) return;
      if (!o.geometry?.userData?.shared) o.geometry?.dispose?.();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m && !m.userData?.shared) m.dispose(); });
    });
    try { this._primDispose?.(); } catch { }
    this._primTick = null; this._primDispose = null;
    this._ownedMats = false;
    this._cy0 = undefined; this._toppleOn = false; // V8 (2.3a)
    this.content = null;
    this.ctx.staticLots?.()?.markDirty(this); // V7 (P3): sai do lote antes do conteúdo ser descartado
    this.ctx.instancing?.()?.markDirty(this); // V7 (P5): sai do grupo de instâncias antes do conteúdo ser descartado
    this.mixer?.stopAllAction();
    this.mixer = null;
  }
  dispose() { this._bt++; this._disposeContent(); this.root.removeFromParent(); }
}

// ------------------------------------------------------------------ mapa importado
export class ModelView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.content = null;
    this.markers = [];
    this.segs = [];
    this.key = null;
    this.update(e);
  }
  get pickables() { return this.content ? [this.content] : []; }

  async update(e) {
    this.e = e;
    this.root.position.set(...e.position);
    this.root.rotation.set(...e.rotation);
    this.root.scale.set(...e.scale);
    const key = JSON.stringify([e.url, e.materialOverride, e.castShadow, e.receiveShadow]);
    if (key !== this.key) { this.key = key; await this._build(); }
    else this._computeSegments();
    this._applyGhost();
  }

  async _build() {
    const e = this.e;
    const t = (this._bt = (this._bt || 0) + 1);
    if (this.content) { this.content.removeFromParent(); this.content = null; }
    if (!e.url) return;
    try {
      const { scene, animations } = await this.ctx.assets.loadModel(e.url, e.modelName || e.name);
      if (t !== this._bt) return;
      this.content = scene;
      this.root.add(scene);
      this.root.updateMatrixWorld(true);
      this.markers = prepareMarkerContent(scene);
      if (e.materialOverride) applyMaterialOverride(scene, e.materialOverride, {});
      scene.traverse(o => {
        if (o.isMesh) { o.castShadow = e.castShadow !== false; o.receiveShadow = e.receiveShadow !== false; o.userData.entityId = e.id; }
      });
      if (animations.length) {
        this.mixer = new THREE.AnimationMixer(scene);
        for (const c of animations) this.mixer.clipAction(c).play();
      }
      this._computeSegments();
      this.ctx.onSegmentsChanged?.();
      this.ctx.onModelLoaded?.(this);
    } catch (err) {
      console.warn('[mapa] falhou', err);
      this.ctx.notify?.('Falha ao carregar modelo: ' + err.message, 'error');
    }
  }

  _computeSegments() {
    this.segs = [];
    if (!this.content || this.e.collision === false) return;
    this.root.updateMatrixWorld(true);
    this.segs = markerSegments(this.content, this.e.id);
  }

  _applyGhost() {
    if (!this.content) return;
    const ghost = !!this.e.hidden;
    this.content.traverse(o => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (ghost && !m.userData._ghost) { m.userData._ghost = { transparent: m.transparent, opacity: m.opacity }; m.transparent = true; m.opacity = 0.4; }
        else if (!ghost && m.userData._ghost) { Object.assign(m, m.userData._ghost); delete m.userData._ghost; }
      }
    });
  }

  tick(dt) { this.mixer?.update(dt); }
  segments() { return this.segs; }
  dispose() {
    this._bt++;
    if (this.content) this.content.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); });
    this.root.removeFromParent();
  }
}
