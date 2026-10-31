// Pipeline de assets: carregamento assíncrono com cache (texturas, vídeos com alfa, modelos 3D)
// e extração de metadados de mapas (Blender/Unity → GLTF/.vttmap).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { fileExt } from '../core/util.js';

export class AssetLoader {
  constructor(renderer) {
    this.renderer = renderer;
    this.textures = new Map();
    this.models = new Map();
    this.videos = new Map();
    this.texLoader = new THREE.TextureLoader();
    this.texLoader.setCrossOrigin('anonymous');

    const draco = new DRACOLoader();
    draco.setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/');
    const ktx2 = new KTX2Loader();
    ktx2.setTranscoderPath('/vendor/three/examples/jsm/libs/basis/');
    ktx2.detectSupport(renderer);
    this.gltf = new GLTFLoader();
    this.gltf.setDRACOLoader(draco);
    this.gltf.setKTX2Loader(ktx2);
    this.gltf.setMeshoptDecoder(MeshoptDecoder);
    this.fbx = new FBXLoader();
    this.obj = new OBJLoader();
    this.stl = new STLLoader();
    this.maxAniso = renderer.capabilities.getMaxAnisotropy();
  }

  /** Textura com cache (sRGB). */
  loadTexture(url, { srgb = true, repeat = false } = {}) {
    if (!url) return Promise.resolve(null);
    const key = url + (srgb ? '' : '#lin') + (repeat ? '#rep' : '');
    if (!this.textures.has(key)) {
      this.textures.set(key, new Promise((resolve) => {
        this.texLoader.load(url, tex => {
          tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.anisotropy = Math.min(8, this.maxAniso);
          if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
          resolve(tex);
        }, undefined, err => { console.warn('[assets] textura falhou', url, err); this.textures.delete(key); resolve(null); });
      }));
    }
    return this.textures.get(key);
  }

  /** Vídeo (WebM VP8/VP9 com alfa, MP4, MOV HEVC-alfa no Safari) como textura em loop. */
  loadVideo(url) {
    if (this.videos.has(url)) {
      const v = this.videos.get(url);
      v.refs++;
      return Promise.resolve(v);
    }
    return new Promise(resolve => {
      const video = document.createElement('video');
      video.src = url;
      video.crossOrigin = 'anonymous';
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.preload = 'auto';
      const done = () => {
        const texture = new THREE.VideoTexture(video);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        const entry = { video, texture, refs: 1, width: video.videoWidth || 512, height: video.videoHeight || 512 };
        this.videos.set(url, entry);
        video.play().catch(() => {
          // autoplay pode exigir gesto do usuário: tenta de novo no próximo clique
          const retry = () => { video.play().catch(() => { }); window.removeEventListener('pointerdown', retry); };
          window.addEventListener('pointerdown', retry);
        });
        resolve(entry);
      };
      video.addEventListener('loadeddata', done, { once: true });
      video.addEventListener('error', () => { console.warn('[assets] vídeo falhou', url); resolve(null); }, { once: true });
    });
  }

  releaseVideo(url) {
    const v = this.videos.get(url);
    if (!v) return;
    if (--v.refs <= 0) {
      v.video.pause();
      v.video.removeAttribute('src');
      v.video.load();
      v.texture.dispose();
      this.videos.delete(url);
    }
  }

  /** Carrega modelo e devolve { scene (clone independente), animations, markers }. */
  async loadModel(url, nameHint = '') {
    if (!this.models.has(url)) this.models.set(url, this._loadModelRaw(url, nameHint).catch(e => { this.models.delete(url); throw e; }));
    const base = await this.models.get(url);
    const scene = SkeletonUtils.clone(base.scene);
    scene.traverse(o => {
      if (o.isMesh) {
        // materiais clonados por instância para permitir overrides (opacidade da camada do mestre etc.)
        o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
      }
    });
    return { scene, animations: base.animations };
  }

  /**
   * Carrega apenas um nó do modelo (caminho de índices "0/3/1"), com transformação local zerada —
   * usado na importação de cenas inteiras, onde cada objeto raiz vira um item editável.
   */
  async loadModelNode(url, path, nameHint = '') {
    if (!this.models.has(url)) this.models.set(url, this._loadModelRaw(url, nameHint).catch(e => { this.models.delete(url); throw e; }));
    const base = await this.models.get(url);
    const node = nodeAtPath(base.scene, path);
    if (!node) throw new Error('Objeto não encontrado no arquivo: ' + path);
    const clone = SkeletonUtils.clone(node);
    clone.position.set(0, 0, 0);
    clone.quaternion.identity();
    clone.scale.set(1, 1, 1);
    clone.updateMatrix();
    clone.traverse(o => {
      if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
    });
    // só as faixas de animação que pertencem a este nó
    const names = new Set();
    clone.traverse(o => names.add(o.name));
    const animations = base.animations.map(c => {
      const tracks = c.tracks.filter(t => names.has(t.name.split('.')[0]));
      return tracks.length ? new THREE.AnimationClip(c.name, c.duration, tracks) : null;
    }).filter(Boolean);
    return { scene: clone, animations };
  }

  async _loadModelRaw(url, nameHint) {
    const ext = fileExt(nameHint) || fileExt(url);
    let scene, animations = [];
    if (ext === 'glb' || ext === 'gltf' || ext === 'vttmap') {
      const g = await this.gltf.loadAsync(url);
      scene = g.scene || g.scenes[0];
      animations = g.animations || [];
    } else if (ext === 'fbx') {
      scene = await this.fbx.loadAsync(url);
      animations = scene.animations || [];
      // FBX geralmente em centímetros (ex.: Mixamo)
      const box = new THREE.Box3().setFromObject(scene);
      const h = box.max.y - box.min.y;
      if (h > 40) scene.scale.multiplyScalar(0.01);
    } else if (ext === 'obj') {
      scene = await this.obj.loadAsync(url);
    } else if (ext === 'stl') {
      const geo = await this.stl.loadAsync(url);
      scene = new THREE.Group();
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb0b0b0, roughness: 0.6, metalness: 0.1 }));
      mesh.rotation.x = -Math.PI / 2; // STL costuma ser Z-up
      scene.add(mesh);
    } else {
      throw new Error('Formato de modelo não suportado: .' + ext);
    }
    fixupGeometry(scene);
    return { scene, animations };
  }
}

/** Nó pelo caminho de índices a partir da raiz ("" = a própria raiz). */
export function nodeAtPath(root, path) {
  let node = root;
  for (const part of String(path || '').split('/').filter(p => p !== '')) {
    node = node?.children?.[Number(part)];
  }
  return node || null;
}

/** Caminho de índices de um nó até a raiz. */
export function pathOf(node, root) {
  const parts = [];
  let o = node;
  while (o && o !== root) {
    const parent = o.parent;
    if (!parent) return null;
    parts.unshift(parent.children.indexOf(o));
    o = parent;
  }
  return o === root ? parts.join('/') : null;
}

/** Corrige normais/UVs ausentes e configura sombras. */
export function fixupGeometry(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv && g.attributes.position) generateBoxUVs(g);
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      if (m.map) m.map.anisotropy = 8;
    }
  });
}

/** Projeção cúbica de UVs (para modelos sem coordenadas de textura). */
function generateBoxUVs(g) {
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const size = new THREE.Vector3();
  bb.getSize(size);
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  const s = Math.max(size.x, size.y, size.z) || 1;
  for (let i = 0; i < pos.count; i++) {
    const x = (pos.getX(i) - bb.min.x) / s, y = (pos.getY(i) - bb.min.y) / s, z = (pos.getZ(i) - bb.min.z) / s;
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    if (nx >= ny && nx >= nz) { uv[i * 2] = z; uv[i * 2 + 1] = y; }
    else if (ny >= nx && ny >= nz) { uv[i * 2] = x; uv[i * 2 + 1] = z; }
    else { uv[i * 2] = x; uv[i * 2 + 1] = y; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// ------------------------------------------------------------------ metadados de mapas
const PREFIXES = { SCENE: 'scene', COL: 'collider', WALL: 'wall', DOOR: 'door', WINDOW: 'window', LIGHT: 'light', SPAWN: 'spawn', NOTE: 'note', SOUND: 'sound', REVERB: 'reverb', WATER: 'water', MIRROR: 'mirror', GLASS: 'glass', TRAP: 'trap' };
const BARE_WORDS = {
  door: { open: { state: 'open' }, closed: { state: 'closed' }, locked: { state: 'locked' }, destroyed: { state: 'destroyed' } },
  light: { flicker: { animation: 'flicker' }, pulse: { animation: 'pulse' }, strobe: { animation: 'strobe' }, none: { animation: 'none' }, spot: { type: 'spot' }, directional: { type: 'directional' }, point: { type: 'point' } },
  reverb: { cave: { preset: 'cave' }, carpet: { preset: 'carpet' }, metal: { preset: 'metal' }, hall: { preset: 'hall' }, bathroom: { preset: 'bathroom' }, forest: { preset: 'forest' } },
  window: { curtains: { curtains: true } },
  sound: { noloop: { loop: false } },
};

/** Lê o nome original do nó (three.js remove [ ] . : / dos nomes). */
function originalName(o) {
  return o.userData?.name || o.userData?.originalName || o.name || '';
}

/** Interpreta "DOOR_Entrada[locked,swing=-1].001" → { type:'door', label:'Entrada', params:{state:'locked', swing:-1} } */
export function parseMarkerName(name) {
  const m = /^([A-Z]+)_([^[]*?)(?:\[([^\]]*)\])?(?:\.\d+)?$/.exec(name || '');
  if (!m || !PREFIXES[m[1]]) return null;
  const type = PREFIXES[m[1]];
  const params = {};
  if (m[3]) {
    for (let tok of m[3].split(',')) {
      tok = tok.trim();
      if (!tok) continue;
      const eq = tok.indexOf('=');
      if (eq > 0) {
        const k = tok.slice(0, eq).trim();
        let v = decodeURIComponent(tok.slice(eq + 1).trim());
        if (/^-?\d+(\.\d+)?$/.test(v)) v = Number(v);
        else if (v === 'true' || v === 'false') v = v === 'true';
        params[k] = v;
      } else {
        const w = BARE_WORDS[type]?.[tok.toLowerCase()];
        if (w) Object.assign(params, w);
        else if (tok === 'hidden') params.hidden = true;
      }
    }
  }
  return { type, label: m[2] || type, params };
}

function readVtt(o) {
  let v = o.userData?.vtt;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  return v && typeof v === 'object' && v.type ? v : null;
}

/**
 * Varre um modelo e devolve marcadores { type, object, params, label, obb } — usados para criar
 * portas, luzes, notas etc. como entidades editáveis, e colisores/paredes em tempo de execução.
 */
export function extractMarkers(root) {
  root.updateMatrixWorld(true);
  const out = [];
  const seen = new Set();
  root.traverse(o => {
    if (seen.has(o)) return;
    let info = null;
    const vtt = readVtt(o);
    if (vtt) info = { type: vtt.type, label: vtt.name || originalName(o), params: { ...vtt } };
    else {
      const p = parseMarkerName(originalName(o));
      if (p) info = p;
    }
    if (o.isLight) {
      // luz KHR_lights_punctual: pode estar sob um nó com extras.vtt (fromBlenderLight)
      let anc = o.parent, ancVtt = null;
      while (anc && !ancVtt) { ancVtt = readVtt(anc); anc = anc.parent; }
      const params = lightParamsFromThree(o);
      if (ancVtt?.type === 'light') Object.assign(params, ancVtt.light || {}, ancVtt);
      out.push({ type: 'light', object: o, params, label: originalName(o.parent) || 'Luz', obb: obbOf(o) });
      o.visible = false;
      return;
    }
    if (!info) return;
    if (info.type === 'light' && info.params.fromBlenderLight) return; // a luz KHR filha cuida disso
    if (info.type === 'light' && info.params.light) Object.assign(info.params, info.params.light);
    o.traverse(c => seen.add(c));
    out.push({ ...info, object: o, obb: obbOf(o) });
  });
  return out;
}

function lightParamsFromThree(l) {
  const c = '#' + l.color.getHexString();
  const p = { color: c, useKelvin: false, intensity: l.intensity, distance: l.distance || 0, decay: l.decay ?? 2 };
  if (l.isSpotLight) Object.assign(p, { type: 'spot', angle: l.angle * 2, penumbra: l.penumbra });
  else if (l.isDirectionalLight) p.type = 'directional';
  else p.type = 'point';
  return p;
}

/** Caixa orientada no mundo: centro, meia-extensão local, rotação Y, base/topo. */
export function obbOf(o) {
  const box = new THREE.Box3();
  const local = new THREE.Box3();
  let has = false;
  o.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
  o.traverse(c => {
    if (c.isMesh && c.geometry) {
      c.geometry.computeBoundingBox();
      const b = c.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld));
      local.union(b);
      has = true;
    }
  });
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
  o.matrixWorld.decompose(pos, quat, scl);
  if (!has) {
    box.setFromCenterAndSize(pos, new THREE.Vector3(0.5, 0.5, 0.5));
    return { center: pos.clone(), half: new THREE.Vector3(0.25, 0.25, 0.25), rotY: new THREE.Euler().setFromQuaternion(quat, 'YXZ').y, bottom: pos.y - 0.25, top: pos.y + 0.25, size: new THREE.Vector3(0.5, 0.5, 0.5) };
  }
  const lc = new THREE.Vector3(); local.getCenter(lc);
  const ls = new THREE.Vector3(); local.getSize(ls);
  const center = lc.clone().applyMatrix4(o.matrixWorld);
  const size = ls.clone().multiply(scl);
  const rotY = new THREE.Euler().setFromQuaternion(quat, 'YXZ').y;
  // base/topo pelo bbox no mundo
  box.setFromObject(o);
  return { center, half: size.clone().multiplyScalar(0.5), rotY, bottom: box.min.y, top: box.max.y, size };
}
