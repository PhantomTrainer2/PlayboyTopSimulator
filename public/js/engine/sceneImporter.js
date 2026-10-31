// Importação de cenas inteiras (Blender .vttmap, Unity GLB, glTF/FBX/OBJ):
// cada objeto raiz vira um item editável; marcadores viram portas, luzes, notas, sons, reverb,
// armadilhas, água e espelhos; câmeras viram shots do Diretor; SCENE_/extras viram as
// configurações da cena (céu, hora, grade, névoa).
import * as THREE from 'three';
import { extractMarkers, parseMarkerName, pathOf } from './assets.js';
import { createEntity, createScene } from '../shared/entities.js';
import { SKY_PRESETS } from './sky.js';
import { uid } from '../core/util.js';

const MAX_UNITS = 400;
// marcadores que viram entidades próprias (não são itens de geometria)
const ENTITY_MARKERS = new Set(['door', 'light', 'note', 'spawn', 'sound', 'reverb', 'trap', 'water', 'mirror', 'scene']);
const r3 = n => Math.round(n * 1000) / 1000;

function markerInfo(o) {
  let v = o.userData?.vtt;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  if (v?.type) return { type: v.type, params: v };
  return parseMarkerName(o.userData?.name || o.name || '');
}

function hasMesh(o) {
  let found = false;
  o.traverse(c => { if (c.isMesh && !found) found = true; });
  return found;
}

/** Analisa um modelo carregado (cena na origem): unidades editáveis, marcadores, câmeras e configurações. */
export function analyzeModel(scene) {
  scene.updateMatrixWorld(true);
  // desce enquanto houver um único filho "contêiner" (comum em exports do Unity)
  let root = scene;
  while (root.children.length === 1 && !root.children[0].isMesh && !markerInfo(root.children[0]) && root.children[0].children.length > 0) root = root.children[0];

  // configurações da cena: extras do Blender (scenes[0].extras.vtt_scene) ou nó SCENE_ (Unity)
  let settings = null;
  const ex = scene.userData?.vtt_scene;
  if (ex && typeof ex === 'object') settings = { ...ex };
  scene.traverse(o => {
    const info = markerInfo(o);
    if (info?.type === 'scene' && !settings) settings = { name: info.label, ...info.params };
  });

  const markers = extractMarkers(scene);
  const units = [];
  for (const child of root.children) {
    if (child.isLight || child.isCamera) continue;
    const info = markerInfo(child);
    if (info && ENTITY_MARKERS.has(info.type)) continue;
    if (!hasMesh(child)) continue;
    units.push({ object: child, name: (info?.label || child.userData?.name || child.name || 'Objeto').replace(/\[.*$/, ''), path: pathOf(child, scene), marker: info?.type || null });
  }

  const cameras = [];
  scene.traverse(o => {
    if (!o.isCamera) return;
    const pos = o.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
    cameras.push({ name: o.userData?.name || o.parent?.userData?.name || o.name || 'Câmera', position: pos.toArray().map(r3), target: pos.clone().addScaledVector(dir, 10).toArray().map(r3), fov: o.fov || 50 });
  });
  return { root, units, markers, cameras, settings };
}

/** Converte marcadores em entidades do VTT. `src` = { url, modelName, scene } para portas com malha original. */
export function markerEntities(markers, src = null) {
  const ents = [];
  for (const mk of markers) {
    const o = mk.obb;
    const p = mk.params || {};
    const c = o.center;
    const along = o.half.x >= o.half.z;
    const hl = along ? o.half.x : o.half.z;
    const cs = Math.cos(o.rotY), sn = Math.sin(o.rotY);
    const dir = along ? [cs, -sn] : [sn, cs];
    const a = [r3(c.x - dir[0] * hl), r3(c.z - dir[1] * hl)], b = [r3(c.x + dir[0] * hl), r3(c.z + dir[1] * hl)];
    const name = mk.label || mk.type;
    switch (mk.type) {
      case 'door': {
        const d = createEntity('door', { name, a, b, height: r3(o.top - o.bottom) || 2.2, state: p.state || 'closed', swing: p.swing === -1 ? -1 : 1, hidden: !!p.hidden });
        // usa a malha do arquivo como folha da porta: matriz relativa ao quadro da dobradiça
        if (src?.url && src.scene) {
          const path = pathOf(mk.object, src.scene);
          if (path !== null) {
            const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
            const frame = new THREE.Matrix4().compose(new THREE.Vector3(a[0], 0, a[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -ang, 0)), new THREE.Vector3(1, 1, 1));
            const rel = frame.invert().multiply(mk.object.matrixWorld);
            Object.assign(d, { model: src.url, modelName: src.modelName, node: path, panelMatrix: rel.toArray().map(n => Math.round(n * 1e5) / 1e5) });
          }
        }
        ents.push(d);
        break;
      }
      case 'light': {
        const wp = mk.object.getWorldPosition(new THREE.Vector3());
        const lp = { name, position: wp.toArray().map(r3), type: p.type || 'point', useKelvin: !!p.kelvin, kelvin: p.kelvin || 3000, color: p.color || '#ffcc88', intensity: p.intensity ?? 6, distance: p.distance ?? 10, animation: p.animation || 'none', castShadow: p.castShadow ?? false };
        if (p.angle) lp.angle = p.angle;
        if (p.animSpeed) lp.animSpeed = p.animSpeed;
        if (p.animStrength) lp.animStrength = p.animStrength;
        if (lp.type !== 'point') { const d = new THREE.Vector3(0, 0, -1).applyQuaternion(mk.object.getWorldQuaternion(new THREE.Quaternion())); lp.target = wp.clone().addScaledVector(d, 5).toArray().map(r3); }
        ents.push(createEntity('light', lp));
        break;
      }
      case 'note': case 'spawn': ents.push(createEntity('note', { name, title: p.title || name, text: p.text || (mk.type === 'spawn' ? 'Ponto de spawn' : ''), icon: p.icon || (mk.type === 'spawn' ? '🚩' : '📜'), position: [r3(c.x), r3(o.bottom), r3(c.z)], hidden: true })); break;
      case 'sound': ents.push(createEntity('sound', { name, url: p.url || null, volume: p.volume ?? 0.8, loop: p.loop !== false, position: [r3(c.x), r3(c.y), r3(c.z)], refDistance: p.refDistance ?? 2, maxDistance: p.maxDistance ?? 40 })); break;
      case 'reverb': ents.push(createEntity('reverb', { name, preset: p.preset || 'cave', wet: p.wet ?? 0.6, position: [r3(c.x), r3(o.bottom), r3(c.z)], size: [r3(o.size.x), r3(o.size.y), r3(o.size.z)] })); break;
      case 'trap': ents.push(createEntity('zone', { name, position: [r3(c.x), r3(o.bottom), r3(c.z)], size: [r3(o.size.x), Math.max(1, r3(o.size.y)), r3(o.size.z)], rotation: [0, r3(o.rotY), 0], trap: { enabled: true, armed: true, once: p.once !== false, damage: p.damage || '', message: p.message || '', saveFormula: p.saveFormula || '', dc: p.dc ?? 12, sound: p.sound || 'trap', vfx: p.vfx || 'explosion' } })); break;
      case 'water': ents.push(createEntity('water', { name, position: [r3(c.x), r3(o.top), r3(c.z)], rotation: [0, r3(o.rotY), 0], size: [r3(o.size.x), r3(o.size.z)], shallowColor: p.shallowColor || '#3bb3c3', deepColor: p.deepColor || '#0b2a4a', waveHeight: p.waveHeight ?? 0.08, waveSpeed: p.waveSpeed ?? 1, foam: p.foam !== false })); break;
      case 'mirror': ents.push(createEntity('mirror', { name, position: [r3(c.x), r3(o.bottom), r3(c.z)], rotation: [0, r3(o.rotY), 0], size: [r3(Math.max(o.size.x, o.size.z)), r3(o.size.y)] })); break;
      default: break;
    }
  }
  return ents;
}

/** Converte configurações exportadas em overrides de cena. */
export function settingsToScene(s) {
  if (!s) return {};
  const out = { grid: {}, environment: { fog: {} }, weather: {} };
  const preset = SKY_PRESETS.find(p => p.id === s.sky);
  if (preset) {
    out.environment.skyPreset = preset.id;
    if (preset.time !== undefined) out.environment.timeOfDay = preset.time;
    if (preset.weather) out.weather = { ...preset.weather };
  }
  if (typeof s.time === 'number') out.environment.timeOfDay = s.time;
  if (s.indoor !== undefined) out.environment.sky = !(s.indoor === true || s.indoor === 'true' || s.indoor === 1);
  if (typeof s.ambient === 'number') out.environment.ambient = s.ambient;
  if (s.fog !== undefined) out.environment.fog.enabled = s.fog === true || s.fog === 'true' || s.fog === 1;
  if (typeof s.fogDensity === 'number') out.environment.fog.density = s.fogDensity;
  if (s.fogColor) out.environment.fog.color = s.fogColor;
  if (typeof s.grid === 'number') out.grid.size = s.grid;
  if (['m', 'ft', 'in'].includes(s.unit)) out.grid.unit = s.unit;
  if (s.showGrid !== undefined) out.grid.show = !(s.showGrid === false || s.showGrid === 'false' || s.showGrid === 0);
  return out;
}

/**
 * Importa arquivos 3D como cena.
 * opts: { mode: 'objects' | 'map', target: 'new' | 'current', name, activate }
 * Retorna { sceneId, units, markers, shots }.
 */
export async function importScene(app, assets, { mode = 'objects', target = 'new', name = '', activate = false, onProgress = null } = {}) {
  const st = app.store;
  const ents = [];
  const shots = [];
  let settings = null;
  const box = new THREE.Box3();
  let units = 0, markers = 0;
  for (const a of assets) {
    onProgress?.(`Lendo ${a.name}…`);
    const { scene } = await app.assets.loadModel(a.url, a.name);
    scene.updateMatrixWorld(true);
    const info = analyzeModel(scene);
    settings ||= info.settings;
    scene.traverse(o => { if (o.isMesh && o.visible) box.expandByObject(o); });
    const separate = mode === 'objects' && info.units.length > 0 && info.units.length <= MAX_UNITS;
    if (separate) {
      for (const u of info.units) {
        const pos = new THREE.Vector3(), q = new THREE.Quaternion(), scl = new THREE.Vector3();
        u.object.matrixWorld.decompose(pos, q, scl);
        const eul = new THREE.Euler().setFromQuaternion(q, 'XYZ');
        const isStructure = u.marker === 'wall' || u.marker === 'collider' || u.marker === 'window';
        ents.push(createEntity('prop', {
          name: u.name, model: a.url, modelName: a.name, node: u.path, primitive: null,
          position: pos.toArray().map(r3), rotation: [r3(eul.x), r3(eul.y), r3(eul.z)], scale: scl.toArray().map(r3),
          collider: 'markers', blocksVision: false, material: { preset: 'standard' }, locked: isStructure,
        }));
      }
      units += info.units.length;
    } else {
      ents.push(createEntity('model', { name: (name || a.name).replace(/\.[^.]+$/, ''), url: a.url, modelName: a.name, position: [0, 0, 0], markersImported: true }));
      units += 1;
    }
    const mEnts = markerEntities(info.markers, { url: a.url, modelName: a.name, scene });
    markers += mEnts.length;
    ents.push(...mEnts);
    shots.push(...info.cameras);
  }

  let sceneId = st.viewSceneId;
  const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
  if (target === 'new') {
    const size = box.isEmpty() ? 100 : Math.ceil(Math.max(box.max.x - box.min.x, box.max.z - box.min.z) + 20);
    const sceneName = name || settings?.name || assets[0]?.name?.replace(/\.[^.]+$/, '') || 'Cena importada';
    const sc = createScene({ name: sceneName, ...settingsToScene(settings), bounds: { minX: Math.floor(center.x - size / 2), minZ: Math.floor(center.z - size / 2), size: Math.max(60, size) } });
    const r = await app.socket.request('scene.create', { scene: sc });
    sceneId = r.id;
  }
  // envia em lotes para não estourar mensagens grandes
  for (let i = 0; i < ents.length; i += 80) {
    onProgress?.(`Criando objetos ${i + 1}–${Math.min(ents.length, i + 80)} de ${ents.length}…`);
    await st.createEntities(ents.slice(i, i + 80), sceneId);
  }
  if (shots.length && st.isGM) {
    const changes = {};
    for (const s of shots) { const id = uid('shot'); changes['shots.' + id] = { id, ...s }; }
    await app.socket.request('director.update', { changes });
  }
  if (st.viewSceneId !== sceneId) st.viewScene(sceneId);
  if (activate) await app.socket.request('scene.activate', { id: sceneId });
  // enquadra a câmera no conteúdo importado
  if (!box.isEmpty()) {
    const radius = Math.max(8, box.getSize(new THREE.Vector3()).length() * 0.45);
    app.cameras.flyTo([center.x + radius * 0.7, center.y + radius * 0.8, center.z + radius * 0.9], center.toArray(), 1.2);
  }
  return { sceneId, units, markers, shots: shots.length };
}
