// Luzes, sons espaciais, zonas de reverb, notas, zonas/armadilhas, emissores, áreas de efeito,
// água, espelhos (reflexo planar) e sondas de reflexo cúbicas.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createThreeLight, configureLight, animateLight } from './lightUtil.js';
import { WaterSurface, waterShape, shoreOf, waterFlow, waterInfo, waterTime, bedLook } from '../water.js';
import { WaterBasin, WB_STATE, holeOn, isCarved } from '../../water/basin.js';
import { WaterBody } from '../../water/body.js';
import { snowLift } from '../groundCover.js';

const iconCache = new Map();
export function iconTexture(emoji, bg = null) {
  const key = emoji + '|' + bg;
  if (iconCache.has(key)) return iconCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 5; g.stroke(); }
  g.font = '76px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(emoji, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  iconCache.set(key, t);
  return t;
}

export function iconSprite(emoji, size = 0.5, { bg = null, depthTest = true } = {}) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(emoji, bg), depthTest, depthWrite: false, toneMapped: false, transparent: true }));
  s.scale.set(size, size, 1);
  s.renderOrder = 12;
  return s;
}

function disposeTree(o) {
  o.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => { if (m.map && !iconCacheHas(m.map)) m.map.dispose(); m.dispose(); });
  });
}
function iconCacheHas(t) { for (const v of iconCache.values()) if (v === t) return true; return false; }

class BaseView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.helper = new THREE.Group();
    this.helper.userData.helper = true;
    this.root.add(this.helper);
    this.e = e;
  }
  get pickables() { return this.helper.children.length && this.helper.visible ? [this.helper] : []; }
  placeRoot(e) {
    this.root.position.set(...e.position);
    this.root.rotation.set(...(e.rotation || [0, 0, 0]));
  }
  tagPick() { this.root.traverse(o => { if (o.isMesh || o.isSprite) o.userData.entityId = this.e.id; }); }
  dispose() { disposeTree(this.root); this.root.removeFromParent(); }
}

// ------------------------------------------------------------------ luz
export class LightView extends BaseView {
  constructor(ctx, e) {
    super(ctx, e);
    this.icon = iconSprite('💡', 0.45, { bg: 'rgba(30,30,30,0.6)' });
    this.helper.add(this.icon);
    this.update(e);
  }
  update(e) {
    const typeChanged = this.e.type !== e.type || !this.light;
    this.e = e;
    this.placeRoot(e);
    if (typeChanged) {
      if (this.light) { this.ctx.unregisterLight(this.light); this.root.remove(this.light); this.light.dispose(); }
      this.light = createThreeLight(e);
      this.root.add(this.light);
    } else configureLight(this.light, e);
    if (this.light.target && e.type !== 'point') {
      const t = e.target || [e.position[0], 0, e.position[2]];
      this.light.target.position.set(t[0] - e.position[0], t[1] - e.position[1], t[2] - e.position[2]);
    }
    this.icon.material.map = iconTexture(e.type === 'spot' ? '🔦' : e.type === 'directional' ? '☀️' : '💡', 'rgba(30,30,30,0.6)');
    this.ctx.registerLight(this.light);
    this.tagPick();
  }
  tick(dt, t) { animateLight(this.light, t); }
  dispose() { this.ctx.unregisterLight(this.light); this.light.dispose(); super.dispose(); }
}

// ------------------------------------------------------------------ som espacial
export class SoundView extends BaseView {
  constructor(ctx, e) {
    super(ctx, e);
    this.helper.add(iconSprite('🔊', 0.45, { bg: 'rgba(30,60,90,0.7)' }));
    this.update(e);
  }
  update(e) {
    this.e = e;
    this.placeRoot(e);
    // música de área (V5): sem direção, volume pela distância até o raio; pode abaixar a música geral (duck)
    const opts = { url: e.url, position: e.position, volume: e.volume, loop: e.loop, playing: e.playing && !!e.url, refDistance: e.refDistance, maxDistance: e.maxDistance, rolloff: e.rolloff, rolloffFactor: e.rolloff, distanceModel: e.distanceModel, startedAt: e.startedAt,
      area: !!e.area, radius: e.radius ?? 12, inner: e.inner ?? 3, bus: e.bus || (e.area ? 'music' : 'effects'), duck: e.area ? (+e.duck || 0) : 0 };
    if (!this.added) { this.ctx.audio?.addSpot(e.id, opts); this.added = true; }
    else this.ctx.audio?.updateSpot(e.id, opts);
    this._areaRings(e);
    this.tagPick();
  }
  /** Círculos no chão mostrando o raio e o "volume cheio" da música de área (só ajudante do mestre, sem clique). */
  _areaRings(e) {
    const key = e.area ? `${e.radius ?? 12}|${e.inner ?? 3}` : '';
    if (key === this._ringKey) return;
    this._ringKey = key;
    for (const r of this._rings || []) { this.helper.remove(r); r.geometry.dispose(); r.material.dispose(); }
    this._rings = [];
    if (!e.area) return;
    const ring = (rad, color, opacity) => {
      const pts = [];
      for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * rad, 0, Math.sin(a) * rad)); }
      const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      l.position.y = -0.95;
      l.raycast = () => {};
      l.userData.noAO = true;
      l.visible = false; // aparece depois de pré-compilado (warmObject): nada de travada no 1º quadro
      this.helper.add(l);
      this._rings.push(l);
      const show = () => { l.visible = true; };
      if (this.ctx.warmObject) Promise.race([Promise.resolve(this.ctx.warmObject(l)).catch(() => { }), new Promise(r => setTimeout(r, 2500))]).then(show, show);
      else show();
    };
    ring(Math.max(0.5, e.radius ?? 12), 0x55aaff, 0.85);
    if ((e.inner ?? 3) > 0) ring(Math.min(e.inner ?? 3, (e.radius ?? 12) * 0.95), 0x9fd0ff, 0.45);
  }
  dispose() { this.ctx.audio?.removeSpot(this.e.id); super.dispose(); }
}

// ------------------------------------------------------------------ zona de reverb
export class ReverbView extends BaseView {
  constructor(ctx, e) { super(ctx, e); this.update(e); }
  update(e) {
    this.e = e;
    this.placeRoot(e);
    disposeTree(this.helper);
    this.helper.clear();
    const [x, y, z] = e.size || [8, 4, 8];
    const box = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), new THREE.MeshBasicMaterial({ color: 0x55aaff, transparent: true, opacity: 0.06, depthWrite: false }));
    box.position.y = y / 2;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: 0x55aaff }));
    edges.position.y = y / 2;
    const icon = iconSprite('🎚️', 0.5, { bg: 'rgba(30,60,90,0.7)' });
    icon.position.y = y + 0.3;
    this.helper.add(box, edges, icon);
    this.tagPick();
    this.ctx.onReverbChanged?.();
  }
  zone() { const e = this.e; return { id: e.id, center: [e.position[0], e.position[1] + (e.size?.[1] ?? 4) / 2, e.position[2]], size: e.size || [8, 4, 8], preset: e.preset, wet: e.wet }; }
  dispose() { super.dispose(); this.ctx.onReverbChanged?.(); }
}

// ------------------------------------------------------------------ nota espacial
export class NoteView extends BaseView {
  constructor(ctx, e) { super(ctx, e); this.update(e); }
  get pickables() { return [this.pin]; }
  update(e) {
    this.e = e;
    this.placeRoot(e);
    if (this.pin) { this.root.remove(this.pin); this.pin.material.dispose(); }
    this.pin = iconSprite(e.icon || '📜', 0.6, { bg: e.hidden ? 'rgba(80,20,90,0.75)' : 'rgba(120,85,30,0.85)' });
    const n = new THREE.Vector3(...(e.normal || [0, 1, 0])).normalize();
    this.pin.position.copy(n.multiplyScalar(0.25));
    if (Math.abs(e.normal?.[1] ?? 1) > 0.7) this.pin.position.y += 0.35;
    this.pin.material.opacity = e.hidden ? 0.65 : 1;
    this.pin.userData.entityId = e.id;
    this.root.add(this.pin);
  }
  tick(dt, t) { this.pin.position.y += Math.sin(t * 2 + this.e.position[0]) * 0.0015; }
}

// ------------------------------------------------------------------ zona / armadilha
export class ZoneView extends BaseView {
  constructor(ctx, e) { super(ctx, e); this.update(e); }
  update(e) {
    this.e = e;
    this.placeRoot(e);
    disposeTree(this.helper);
    this.helper.clear();
    const [sx, sy, sz] = e.size || [3, 3, 3];
    const trap = e.trap?.enabled;
    const color = trap ? (e.trap.armed ? 0xff3355 : 0x888888) : 0x44ddaa;
    const geo = e.shape === 'cylinder' ? new THREE.CylinderGeometry(sx / 2, sx / 2, sy, 32) : new THREE.BoxGeometry(sx, sy, sz);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
    m.position.y = sy / 2;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 }));
    edges.position.y = sy / 2;
    const icon = iconSprite(trap ? '⚠️' : '🎯', 0.5, { bg: 'rgba(40,10,10,0.7)' });
    icon.position.y = sy + 0.3;
    this.helper.add(m, edges, icon);
    this.helper.traverse(o => { o.userData.noAO = true; });
    this.tagPick();
  }
  contains(p) {
    const e = this.e;
    const [sx, sy, sz] = e.size || [3, 3, 3];
    const lx = p[0] - e.position[0], ly = p[1] - e.position[1], lz = p[2] - e.position[2];
    const ry = -(e.rotation?.[1] || 0);
    const x = lx * Math.cos(ry) + lz * Math.sin(ry), z = -lx * Math.sin(ry) + lz * Math.cos(ry);
    if (ly < -0.2 || ly > sy) return false;
    if (e.shape === 'cylinder') return x * x + z * z <= (sx / 2) ** 2;
    return Math.abs(x) <= sx / 2 && Math.abs(z) <= sz / 2;
  }
}

// ------------------------------------------------------------------ emissor de partículas
export class EmitterView extends BaseView {
  constructor(ctx, e) {
    super(ctx, e);
    this.helper.add(iconSprite('✨', 0.45, { bg: 'rgba(60,30,80,0.7)' }));
    this.update(e);
  }
  update(e) {
    this.e = e;
    this.placeRoot(e);
    const opts = { effect: e.effect, position: e.position, size: e.size, intensity: e.off ? 0 : e.intensity, color: e.color };
    if (!this.added) { this.ctx.weather?.addEmitter(e.id, opts); this.added = true; }
    else this.ctx.weather?.updateEmitter(e.id, opts);
    this.tagPick();
  }
  dispose() { this.ctx.weather?.removeEmitter(this.e.id); super.dispose(); }
}

// ------------------------------------------------------------------ área de efeito (AoE)
export class TemplateView extends BaseView {
  constructor(ctx, e) { super(ctx, e); this.update(e); }
  get pickables() { return this.shape ? [this.shape] : []; }
  update(e) {
    this.e = e;
    this.root.position.set(...e.position);
    this._liftKey = ''; this._lift = 0; this._liftT = 0;
    disposeTree(this.root);
    for (const c of [...this.root.children]) if (c !== this.helper) this.root.remove(c);
    const color = new THREE.Color(e.color || '#ff5050');
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const L = Math.max(0.1, e.length || 6);
    const dir = new THREE.Vector3(...(e.direction || [1, 0, 0]));
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    let geo;
    const holder = new THREE.Group();
    switch (e.shape) {
      case 'cone': {
        const r = L * Math.tan(THREE.MathUtils.degToRad((e.angle || 53) / 2));
        geo = new THREE.ConeGeometry(r, L, 48, 1, true);
        geo.translate(0, -L / 2, 0);
        geo.rotateX(Math.PI); // ápice na origem, abrindo em +Y
        holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        break;
      }
      case 'line': {
        const w = e.width || 1.5;
        geo = new THREE.BoxGeometry(w, L, w);
        geo.translate(0, L / 2, 0);
        holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        break;
      }
      case 'cylinder': {
        const h = e.height || 6;
        geo = new THREE.CylinderGeometry(L, L, h, 48, 1, true);
        geo.translate(0, h / 2, 0);
        break;
      }
      case 'cube': {
        geo = new THREE.BoxGeometry(L, L, L);
        geo.translate(0, L / 2, 0);
        const flat = new THREE.Vector3(dir.x, 0, dir.z);
        if (flat.lengthSq() > 1e-6) { flat.normalize(); holder.position.copy(flat.multiplyScalar(L / 2)); holder.rotation.y = Math.atan2(-dir.z, dir.x); }
        break;
      }
      default:
        geo = new THREE.SphereGeometry(L, 48, 24);
    }
    this.shape = new THREE.Mesh(geo, mat);
    this.shape.renderOrder = 5;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false }));
    holder.add(this.shape, edges);
    // marca no chão
    if (e.shape === 'sphere' || e.shape === 'cylinder' || !e.shape) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(L - 0.05, L, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false }));
      // V9 (1.4c): o anel acompanha a superfície sob o centro (antes ficava em y = 0,03 absoluto: enterrado em colina) e a neve (root sobe junto)
      let gy = 0;
      try { gy = this.ctx.surfaceHeightAt?.(e.position[0], e.position[2], (e.position[1] || 0) + 0.6) ?? 0; } catch { gy = 0; }
      ring.position.y = gy + 0.03 - (e.position[1] || 0);
      holder.add(ring);
    }
    holder.traverse(o => { o.userData.noAO = true; o.userData.entityId = e.id; });
    this.holder = holder;
    this.root.add(holder);
    this._dir = dir;
    this._applyLift(true);
  }
  /**
   * V9 (1.4c): sobe o indicador pela altura da neve acumulada (mais margem) para não ficar enterrado — a malha de neve escreve profundidade.
   * Segue a neve enquanto acumula/derrete (tick a cada ~0,4 s). depthTest continua ligado: parede segue escondendo.
   */
  _applyLift(force = false) {
    const e = this.e, p = e.position;
    const round = e.shape === 'cone' || e.shape === 'line' ? 0 : Math.max(0.1, e.length || 6);
    const lift = snowLift(p[0], p[2], p[1] || 0, round);
    const key = lift.toFixed(3);
    if (!force && key === this._liftKey) return;
    this._liftKey = key; this._lift = lift;
    this.root.position.y = (p[1] || 0) + lift;
  }
  tick(dt) {
    if ((this._liftT += dt) < 0.4) return;
    this._liftT = 0;
    this._applyLift();
  }
  /** Ponto (mundo) está dentro do volume? */
  contains(p) {
    const e = this.e;
    const L = e.length || 6;
    const o = new THREE.Vector3(...e.position);
    const v = new THREE.Vector3(...p).sub(o);
    const dir = this._dir;
    switch (e.shape) {
      case 'cone': {
        const along = v.dot(dir);
        if (along < 0 || along > L) return false;
        const ang = v.angleTo(dir);
        return ang <= THREE.MathUtils.degToRad((e.angle || 53) / 2) + 1e-3;
      }
      case 'line': {
        const along = v.dot(dir);
        if (along < 0 || along > L) return false;
        const perp = v.clone().sub(dir.clone().multiplyScalar(along)).length();
        return perp <= (e.width || 1.5) / 2 + 0.3;
      }
      case 'cylinder':
        return Math.hypot(v.x, v.z) <= L && v.y >= -0.5 && v.y <= (e.height || 6);
      case 'cube': {
        const local = v.clone().sub(this.holder.position);
        local.applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.holder.rotation.y);
        return Math.abs(local.x) <= L / 2 && Math.abs(local.z) <= L / 2 && local.y >= -0.5 && local.y <= L;
      }
      default:
        return v.length() <= L + 0.2;
    }
  }
}

// ------------------------------------------------------------------ água
// Retângulo (raso ou fundo), rio por caminho (`path`) ou oceano infinito (`infinite`, com ilha).
// Campos extras (opcionais, do pacote de água): depth (profundidade, m), shore (rampa da margem),
// floorColor, flowSpeed/flowAngle (correnteza), path/width (rio), infinite/island (oceano),
// waterKind ('lake'|'river'|'sea'|'pool'|'swamp'), round + coast (lago de margem orgânica), clarity (0..1).
// Com profundidade, a água ganha bacia REAL (water/basin.js): fundo/paredes, casca de terra e decoração.
export class WaterView extends BaseView {
  constructor(ctx, e) { super(ctx, e); this.update(e); }
  get pickables() {
    if (!this.water) return [];
    if (this.water.shape === 'ocean') return this.helper.visible && this.helper.children.length ? [this.helper] : [];
    return [this.water];
  }
  _options(e, shape) {
    return {
      shape, width: e.size?.[0] ?? 10, depth: e.size?.[1] ?? 10,
      shallowColor: e.shallowColor, deepColor: e.deepColor, waveHeight: e.waveHeight, waveSpeed: e.waveSpeed, foam: e.foam, opacity: e.opacity,
      bedDepth: Math.max(0, Number(e.depth) || 0), shore: shoreOf(e), floorColor: e.floorColor || '#8c7b5a',
      flow: waterFlow(e), flowSpeed: Number(e.flowSpeed) || 0,
      path: e.path || null, riverWidth: e.width ?? 4,
      island: e.island || null, islandCenter: [e.position[0], e.position[2]], islandRot: e.rotation?.[1] || 0,
      look: bedLook(e), round: !!e.round && shape === 'rect', coast: e.coast ?? 0.45,
      seeThrough: holeOn(e) || isCarved(e), // V5 (S): chão recortado — a bacia real aparece pela água (V8 C3: ou o terreno escavado)
    };
  }
  update(e) {
    const shape = waterShape(e);
    this.e = e;
    this.placeRoot(e);
    if (shape === 'ocean') this.root.rotation.set(0, 0, 0); // a grade do oceano é alinhada ao mundo
    const opts = this._options(e, shape);
    const geoKey = JSON.stringify([shape, shape === 'rect' ? e.size : null, shape === 'path' ? [e.path, e.width] : null]);
    if (!this.water || geoKey !== this.geoKey) {
      this.geoKey = geoKey;
      if (this.water) { this.water.dispose(); this.water = null; }
      this.water = new WaterSurface(opts);
      this.water.userData.noAO = true;
      this.water.userData.isWater = true;
      this.water.userData.entityId = e.id;
      const env = this.ctx.engine.scene.environment;
      if (env) { this.water.setEnvMap(env, 0.8); this._env = env; }
      this.root.add(this.water);
      // pré-compila o shader antes do 1º quadro (senão a água nova trava ao aparecer)
      if (this.ctx.warmObject) {
        const w = this.water;
        w.visible = false;
        const show = () => { if (this.water === w) w.visible = true; };
        Promise.race([Promise.resolve(this.ctx.warmObject(w)).catch(() => { }), new Promise(r => setTimeout(r, 2500))]).then(show, show);
      }
      this.ctx.onWaterChanged?.();
    } else this.water.setOptions(opts);
    // bacia real (fundo e paredes de verdade, casca de terra por fora, decoração submersa)
    if (!this.basin) { this.basin = new WaterBasin(this); this.root.add(this.basin.group); }
    this.basin.update(e);
    // V5 (S): corpo d'água acima do chão em volta (paredes transparentes; fundo se flutuar)
    if (!this.body) { this.body = new WaterBody(this); this.root.add(this.body.group); }
    this.body.update(e, this.water);
    // oceano: ícone (só do mestre) para selecionar/editar — a superfície infinita não é clicável
    if (shape === 'ocean' && !this.icon) {
      this.icon = iconSprite('🌊', 0.6, { bg: 'rgba(20,70,110,0.75)' });
      this.icon.position.y = 0.6;
      this.helper.add(this.icon);
    } else if (shape !== 'ocean' && this.icon) {
      this.helper.remove(this.icon); this.icon.material.dispose(); this.icon = null;
    }
    this.tagPick();
  }
  /** Água neste ponto (mundo): { level, bed, edge, flow, shape } ou null. */
  infoAt(x, z) { return waterInfo(this.e, x, z); }
  /** O ponto está dentro do volume de água? (para passos/superfície) */
  containsPoint(x, y, z) {
    // V6: congelada (gelo firme) não é água para os passos; em cima de ponte/píer (pés acima do nível) também não
    if (this.frozen) return false;
    const i = waterInfo(this.e, x, z);
    return !!i && y < i.level + 0.2 && y > i.level - Math.max(1.5, i.bed + 0.5);
  }
  tick(dt, t, cam) {
    if (!this.water) return;
    this.water.update(waterTime());
    this.water._mat.uniforms.uCamOut.value = WB_STATE.under ? 0 : 1;
    if (this.water.shape === 'ocean') this.water.follow(cam);
    if (this.basin && cam) this.basin.tick(dt, t, cam, WB_STATE.under);
  }
  dispose() {
    if (this.basin) { this.basin.dispose(); this.basin = null; }
    if (this.body) { this.body.dispose(); this.body = null; }
    if (this.water) { this.water.dispose(); this.water = null; }
    super.dispose();
    this.ctx.onWaterChanged?.();
  }
}

// ------------------------------------------------------------------ espelho (reflexo planar)
export class MirrorView extends BaseView {
  constructor(ctx, e) { super(ctx, e); this.update(e); }
  get pickables() { return [this.frame].filter(Boolean); }
  update(e) {
    this.e = e;
    this.placeRoot(e);
    const key = JSON.stringify(e.size);
    if (key === this.key) return;
    this.key = key;
    for (const c of [...this.root.children]) if (c !== this.helper) { this.root.remove(c); disposeTree(c); }
    const [w, h] = e.size || [1.5, 2.2];
    const pr = Math.min(2, window.devicePixelRatio || 1);
    this.mirror = new Reflector(new THREE.PlaneGeometry(w, h), { clipBias: 0.003, textureWidth: Math.round(768 * pr), textureHeight: Math.round(768 * pr * h / w), color: 0xc8c8c8 });
    this.mirror.position.y = h / 2;
    this.mirror.userData.noAO = true;
    this.frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.05), new THREE.MeshStandardMaterial({ color: 0x3a2c1a, roughness: 0.5, metalness: 0.3 }));
    this.frame.position.set(0, h / 2, -0.03);
    this.frame.castShadow = true;
    this.root.add(this.mirror, this.frame);
    this.tagPick();
  }
}

// ------------------------------------------------------------------ sonda de reflexo cúbica
export class ProbeView extends BaseView {
  constructor(ctx, e) {
    super(ctx, e);
    this.rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cam = new THREE.CubeCamera(0.1, 200, this.rt);
    this.root.add(this.cam);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 16), new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0, envMap: this.rt.texture }));
    ball.position.y = 0.3;
    this.helper.add(ball);
    this.dirty = true;
    this.update(e);
  }
  get texture() { return this.rt.texture; }
  update(e) { this.e = e; this.placeRoot(e); this.dirty = true; this.tagPick(); }
  /** Renderiza o cubemap (chamado pelo gerenciador quando necessário). */
  capture(renderer, scene) {
    this.helper.visible = false;
    const hidden = [];
    scene.traverse(o => { if (o.visible && (o.userData.helper || o.isPoints || o.userData.isWater)) { o.visible = false; hidden.push(o); } });
    this.cam.position.set(0, 1, 0);
    try { this.cam.update(renderer, scene); } finally { // nunca deixa a cena escondida se o render falhar
      for (const o of hidden) o.visible = true;
      this.helper.visible = this.ctx.helpersVisible();
    }
    this.dirty = false;
  }
  dispose() { this.rt.dispose(); super.dispose(); }
}
