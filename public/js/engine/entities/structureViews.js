// Paredes, portas inteligentes (aberta/fechada/trancada/destruída) e janelas (com cortinas).
import * as THREE from 'three';
import { windowGlassMaterial } from '../materials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceMaterial, getSurfaceTextures, surfaceInfo } from '../proceduralTextures.js';
import { sharedGeometry, sharedMaterial, boxesGeometry, disposeObject } from '../optimize.js';
import { segFrame, tagPick } from './structureUtil.js';

/** Materiais de parede com texturas procedurais (UVs da parede estão em metros). */
export const WALL_MATERIALS = [
  { id: '', label: 'Cor lisa' },
  { id: 'plaster', label: 'Reboco' }, { id: 'brick', label: 'Tijolo' }, { id: 'stone', label: 'Pedra' },
  { id: 'wood', label: 'Madeira' }, { id: 'planks', label: 'Tábuas' }, { id: 'metal', label: 'Metal' },
  { id: 'rusty-metal', label: 'Metal enferrujado' }, { id: 'concrete', label: 'Concreto' }, { id: 'tiles', label: 'Azulejo' },
  { id: 'wallpaper', label: 'Papel de parede' }, { id: 'rock', label: 'Rocha / caverna' }, { id: 'marble', label: 'Mármore' },
  { id: 'stone-wet', label: 'Pedra úmida (masmorra)' }, // V9 (5.10)
];
/** Como cada material reage a dano/destruição. */
const MATERIAL_FX = {
  wood: 'wood', planks: 'wood', parquet: 'wood',
  metal: 'metal', 'rusty-metal': 'metal',
  brick: 'masonry', stone: 'masonry', 'stone-wet': 'masonry', rock: 'masonry', concrete: 'masonry', marble: 'masonry', tiles: 'masonry',
  plaster: 'masonry', wallpaper: 'masonry',
};
const DEBRIS_COLOR = { wood: '#6b4a2b', metal: '#8a9097', masonry: '#8b8178' };

let _crackTex = null;
const _dummy = new THREE.Object3D();
/** Textura de rachaduras (transparente) para paredes danificadas. */
// materiais de dano compartilhados (criar um por atualização gerava lixo e, no metal, um programa novo no 1º dano)
let _crackMat = null, _tearMat = null;
const crackMat = () => (_crackMat ||= Object.assign(new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), { userData: { keep: true } }));
const tearMat = () => (_tearMat ||= Object.assign(new THREE.MeshBasicMaterial({ color: 0x050505 }), { userData: { keep: true } }));

function crackTexture() {
  if (_crackTex) return _crackTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = 'rgba(20,16,12,0.9)'; g.lineCap = 'round';
  for (let k = 0; k < 7; k++) {
    let x = 128 + (rnd() - 0.5) * 60, y = 128 + (rnd() - 0.5) * 60, a = rnd() * Math.PI * 2;
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(x, y);
    for (let i = 0; i < 14; i++) {
      a += (rnd() - 0.5) * 1.1; x += Math.cos(a) * 9; y += Math.sin(a) * 9;
      g.lineTo(x, y); g.lineWidth = Math.max(0.6, 3 - i * 0.2);
    }
    g.stroke();
  }
  // lascas
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < 30; i++) { g.beginPath(); g.arc(128 + (rnd() - 0.5) * 140, 128 + (rnd() - 0.5) * 140, rnd() * 3 + 1, 0, 7); g.fill(); }
  _crackTex = new THREE.CanvasTexture(c);
  _crackTex.colorSpace = THREE.SRGBColorSpace;
  return _crackTex;
}

// ------------------------------------------------------------------ parede
/** Peça retangular da parede no espaço local (x ao longo da parede, y altura) com UV em metros. */
function wallPiece(x0, x1, y0, y1, t, len) {
  const w = x1 - x0, h = y1 - y0;
  if (w < 0.005 || h < 0.005) return null;
  const g = new THREE.BoxGeometry(w, h, t);
  g.translate((x0 + x1) / 2 - len / 2, (y0 + y1) / 2, 0);
  const uv = g.attributes.uv, pos = g.attributes.position, nor = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const x = pos.getX(i) + len / 2, y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
    if (ny > 0.5) uv.setXY(i, x, z);
    else if (nx > 0.5) uv.setXY(i, z, y);
    else uv.setXY(i, x, y);
  }
  return g;
}

export class WallView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.openings = [];
    this.update(e);
  }
  get pickables() { return [this.mesh, this.handle].filter(Boolean); }
  // K7: descarte adiado. Material trocado com o programa ainda compilando (aquecimento) era apagado no meio da
  // compilação: o driver/ANGLE então emitia GL_INVALID_VALUE glGetProgramiv (ver tools/qa/out/k7/delc3.json).
  _disposeMat(m) { setTimeout(() => { for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k] && !m[k].userData?.shared && m[k] !== _crackTex) m[k].dispose(); m.dispose(); }, 3000); }
  async update(e) {
    const prev = this.e;
    this.e = e;
    this._lotOff = false; // V7 (P3): atualização da parede volta a permitir o lote (ver engine/staticLots.js)
    if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this._disposeMat(this.mesh.material); this.mesh = null; }
    if (this.handle) { this.root.remove(this.handle); this.handle.geometry.dispose(); this.handle.material.dispose(); this.handle = null; }
    for (const o of [this.cracks, this.dents]) if (o) { o.removeFromParent(); o.traverse(c => { if (c.isMesh) { c.geometry.dispose(); if (!c.material.userData?.keep && c.material !== this.mesh?.material) c.material.dispose(); } }); }
    this.cracks = this.dents = null;
    const { len, angle, mx, mz } = segFrame(e.a, e.b);
    this._len = len;
    this.root.matrixAutoUpdate = false;
    const state = e.state || 'intact';
    // transições animadas (tremer, destruir, abrir/descer) — o store altera a entidade no lugar,
    // então guardamos o estado anterior aqui
    const prevState = this._state;
    this._state = state;
    if (prevState !== undefined && prevState !== state) this._onStateChange(prevState, state, e, len);
    if (e.anim?.name === 'shake' && e.anim.t !== this._lastShake) { const first = this._lastShake === undefined; this._lastShake = e.anim.t; if (!first || Date.now() - e.anim.t < 3000) this.shake(0.6); }
    this.root.position.set(mx, 0, mz);
    this.root.rotation.set(0, -angle, 0);
    this.root.updateMatrix();
    const bottom = e.bottom || 0;
    const h = Math.max(0.05, e.height ?? 3), t = Math.max(0.02, e.thickness ?? 0.2);
    const top = bottom + h;
    // portas e janelas sobre esta parede abrem buracos nela
    this.openings = this.ctx.openingsFor?.(e) || [];
    this._openKey = JSON.stringify(this.openings);
    if (e.render !== false) {
      const ext = t * 0.25; // sobra nas pontas para fechar cantos
      const pieces = [];
      let cursor = -ext;
      for (const o of this.openings) {
        if (o.t0 > cursor) pieces.push(wallPiece(cursor, o.t0, bottom, top, t, len));
        if (o.bottom > bottom + 0.01) pieces.push(wallPiece(o.t0, o.t1, bottom, Math.min(o.bottom, top), t, len));
        if (o.top < top - 0.01) pieces.push(wallPiece(o.t0, o.t1, Math.max(o.top, bottom), top, t, len));
        cursor = Math.max(cursor, o.t1);
      }
      if (cursor < len + ext) pieces.push(wallPiece(cursor, len + ext, bottom, top, t, len));
      const parts = pieces.filter(Boolean);
      const geo = parts.length > 1 ? mergeGeometries(parts.map(g => g.toNonIndexed()), false) : (parts[0] || wallPiece(0, 0.01, 0, 0.01, 0.01, len));
      for (const g of parts) if (g !== geo) g.dispose();
      let mat;
      if (e.material && surfaceInfo(e.material) && !e.texture) {
        const sc = (getSurfaceTextures(e.material).scale || 2) * (e.textureScale || 1);
        // tinge a textura com a cor da parede só se o mestre escolheu uma cor diferente do padrão
        const tint = e.color && e.color !== '#6b6560' ? e.color : null;
        mat = surfaceMaterial(e.material, { repeat: [1 / sc, 1 / sc], color: tint });
      } else {
        mat = new THREE.MeshStandardMaterial({ color: e.color || '#6b6560', roughness: 0.85 });
        if (e.texture) {
          const tex = await this.ctx.assets.loadTexture(e.texture, { repeat: true });
          if (tex && this.e === e) { mat.map = tex; mat.needsUpdate = true; }
        }
      }
      if (this.e !== e) { geo.dispose(); this._disposeMat(mat); return; }
      this.mesh = new THREE.Mesh(geo, mat);
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = true;
      this.mesh.userData.entityId = e.id;
      if (mat.userData.surface) this.mesh.userData.surface = mat.userData.surface;
      this.root.add(this.mesh);
      // estados: parede aberta (passagem secreta) desce no chão; destruída some; danificada ganha rachaduras/amassados
      this._targetSink = state === 'open' ? h + 0.02 : 0;
      if (this._sink == null) this._sink = this._targetSink;
      this.mesh.position.y = -this._sink;
      this.root.updateMatrix();
      if (state === 'destroyed') this.mesh.visible = false;
      if (state === 'damaged') this._addDamage(e, len, bottom, h, t);
    } else if (this.ctx.isGM()) {
      // parede invisível: mostra linha tracejada só para o mestre
      const geo = new THREE.BoxGeometry(len, 0.06, 0.06);
      geo.translate(0, 0.05, 0);
      this.handle = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff66cc, transparent: true, opacity: 0.7, toneMapped: false }));
      this.handle.userData.entityId = e.id;
      this.handle.userData.noAO = true;
      this.handle.userData.helper = true;
      this.root.add(this.handle);
    }
    this.ctx.staticLots?.()?.markDirty(this); // V7 (P3): refaz o lote desta quadra (se a parede entrar/sair dele)
  }
  _addDamage(e, len, bottom, h, t) {
    const kind = MATERIAL_FX[e.material] || 'masonry';
    const frac = 1 - (e.hp ?? 0) / Math.max(1, e.maxHp ?? 1);
    let seed = [...e.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 3) >>> 0;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const n = 2 + Math.round(frac * 4);
    if (kind === 'metal') {
      // amassados (calotas achatadas) e rasgos escuros
      const g = new THREE.Group();
      const dm = this.mesh.material; // o próprio material da parede (um clone perdia os ganchos e compilava outro programa)
      for (let i = 0; i < n; i++) {
        const r = 0.15 + rnd() * 0.25;
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), dm);
        const side = rnd() > 0.5 ? 1 : -1;
        s.rotation.x = side * Math.PI / 2;
        s.scale.set(1, 1, 0.25);
        s.position.set((rnd() - 0.5) * (len - 0.4), bottom + 0.3 + rnd() * (h - 0.6), side * (t / 2 - r * 0.05));
        g.add(s);
        if (frac > 0.5 && rnd() > 0.5) {
          const tear = new THREE.Mesh(new THREE.PlaneGeometry(0.08 + rnd() * 0.1, 0.3 + rnd() * 0.4), tearMat());
          tear.position.set(s.position.x, s.position.y, side * (t / 2 + 0.003));
          tear.rotation.set(0, side < 0 ? Math.PI : 0, (rnd() - 0.5) * 1.2);
          g.add(tear);
        }
      }
      this.dents = g; this.root.add(g);
    } else {
      const g = new THREE.Group();
      const cm = crackMat();
      for (let i = 0; i < n; i++) {
        const sz = 0.8 + rnd() * 1.2;
        for (const side of [1, -1]) {
          const p = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), cm);
          p.position.set((rnd() - 0.5) * (len - sz * 0.5), bottom + Math.min(h - 0.3, 0.4 + rnd() * h), side * (t / 2 + 0.004));
          p.rotation.set(0, side < 0 ? Math.PI : 0, rnd() * 6.28);
          p.userData.noAO = true;
          g.add(p);
        }
      }
      this.cracks = g; this.root.add(g);
    }
  }

  /** Tremor (terremoto, golpe forte, mecanismo). */
  shake(amount = 0.5, duration = 0.9) { this._shake = { t: 0, duration, amount }; }

  _onStateChange(from, to, e, len) {
    const kind = MATERIAL_FX[e.material] || 'masonry';
    const mid = [(e.a[0] + e.b[0]) / 2, (e.bottom || 0) + 1.2, (e.a[1] + e.b[1]) / 2];
    const audio = this.ctx.audio, vfx = this.ctx.vfx;
    if (to === 'destroyed') {
      this._spawnDebris(e, len, kind);
      vfx?.spawn('smoke', { position: [mid[0], (e.bottom || 0) + 0.5, mid[2]], scale: Math.max(1, len / 3), color: kind === 'masonry' ? '#a89f94' : '#777' });
      vfx?.spawn(kind === 'wood' ? 'wood-splinters' : kind === 'metal' ? 'metal-sparks' : 'stone-debris', { position: mid, scale: Math.max(1, len / 2.5) });
      vfx?.spawn('dust-impact', { position: [mid[0], e.bottom || 0, mid[2]], scale: Math.max(1, len / 2) });
      audio?.playOneShot(kind === 'metal' ? 'metal-hit' : kind === 'wood' ? 'wood-break' : 'rubble', { position: mid });
      this.ctx.shakeCamera?.(0.25, 0.4);
    } else if (to === 'damaged') {
      this.shake(0.35, 0.5);
      audio?.playOneShot(kind === 'metal' ? 'metal-hit' : kind === 'wood' ? 'wood-hit' : 'stone-hit', { position: mid });
      vfx?.spawn(kind === 'wood' ? 'wood-splinters' : kind === 'metal' ? 'metal-sparks' : 'stone-debris', { position: mid, scale: 0.6 });
    } else if (to === 'open' || from === 'open') {
      this.shake(0.15, 1.2);
      audio?.playOneShot('stone-slide', { position: mid });
    } else if (from === 'destroyed') {
      this._clearDebris();
    }
  }

  _clearDebris() {
    if (!this.debris) return;
    this.debris.removeFromParent();
    // geometria/material dos destroços são compartilhados; só a InstancedMesh e a pilha são desta parede
    this.debris.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh && !o.geometry.userData?.shared) o.geometry.dispose(); });
    this.debris = null;
    this._deb = null;
  }

  /**
   * Destroços que voam e caem (pedaços de tijolo, lascas de madeira, chapas de metal): UMA InstancedMesh
   * por parede (1 draw call), cada pedaço pousa na superfície de baixo (piso do andar, terreno...).
   */
  _spawnDebris(e, len, kind) {
    this._clearDebris();
    const h = e.height ?? 3, t = e.thickness ?? 0.2, bottom = e.bottom || 0;
    const g = new THREE.Group();
    const color = new THREE.Color(DEBRIS_COLOR[kind]);
    if (e.material && surfaceInfo(e.material)) color.lerp(new THREE.Color(e.color || '#ffffff'), 0.2);
    const mat = sharedMaterial(`debris|${kind}|${color.getHexString()}`, () => new THREE.MeshStandardMaterial({ color, roughness: kind === 'metal' ? 0.45 : 0.9, metalness: kind === 'metal' ? 0.8 : 0, side: kind === 'metal' ? THREE.DoubleSide : THREE.FrontSide }));
    const geo = kind === 'metal'
      ? sharedGeometry('debris|metal', () => { const q = new THREE.PlaneGeometry(1, 1, 3, 3); const p = q.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, (Math.sin(k * 12.9898) * 43758.5453 % 1) * 0.18 - 0.09); q.computeVertexNormals(); return q; })
      : sharedGeometry('debris|box', () => new THREE.BoxGeometry(1, 1, 1));
    const count = Math.min(48, Math.max(8, Math.round(len * h * 2)));
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    const D = { inst, n: count, p: [], v: [], r: [], w: [], sc: [], floor: [], done: 0 };
    const wp = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const sc = kind === 'wood' ? [0.06 + Math.random() * 0.08, 0.04, 0.4 + Math.random() * 0.9]
        : kind === 'metal' ? [0.3 + Math.random() * 0.5, 0.3 + Math.random() * 0.5, 1]
          : [0.12 + Math.random() * 0.25, 0.08 + Math.random() * 0.15, 0.1 + Math.random() * 0.2];
      const side = Math.random() > 0.5 ? 1 : -1;
      const p = new THREE.Vector3((Math.random() - 0.5) * len, bottom + Math.random() * h, (Math.random() - 0.5) * t);
      const v = new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random() * 2.5, side * (0.8 + Math.random() * 2.5));
      // onde vai pousar: superfície abaixo do ponto de queda previsto (piso deste andar, terreno, objeto)
      wp.set(p.x + v.x * 0.5, 0, p.z + v.z * 0.5).applyMatrix4(this.root.matrix);
      const surf = this.ctx.surfaceHeightAt?.(wp.x, wp.z, bottom + 0.6);
      D.floor.push((surf != null && isFinite(surf) ? Math.min(surf, bottom + 0.5) : bottom) + 0.02 + Math.random() * 0.03);
      D.p.push(p); D.v.push(v); D.sc.push(sc);
      D.r.push(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      D.w.push(new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    }
    this._deb = D;
    this._writeDebris(true);
    g.add(inst);
    // pilha de entulho que fica no lugar
    if (kind !== 'metal') {
      const pile = new THREE.Mesh(sharedGeometry('debris|pile', () => new THREE.ConeGeometry(1, 0.35, 7, 1)), mat);
      const rad = Math.min(1.2, len / 2);
      pile.scale.set(rad * (len / Math.min(2.4, len)) * 0.9, 1, rad * 0.8);
      pile.position.set(0, bottom + 0.17, 0);
      pile.receiveShadow = true;
      g.add(pile);
    }
    this.debris = g;
    this.root.add(g);
  }

  _writeDebris(all = false) {
    const D = this._deb;
    const o = _dummy;
    for (let i = 0; i < D.n; i++) {
      if (!all && !D.v[i]) continue;
      o.position.copy(D.p[i]); o.rotation.copy(D.r[i]); o.scale.set(...D.sc[i]);
      o.updateMatrix();
      D.inst.setMatrixAt(i, o.matrix);
    }
    D.inst.instanceMatrix.needsUpdate = true;
  }

  tick(dt) {
    if (this._shake && this.mesh) {
      const s = this._shake;
      s.t += dt;
      const k = Math.max(0, 1 - s.t / s.duration);
      this.mesh.position.x = Math.sin(s.t * 60) * 0.04 * s.amount * k;
      this.mesh.position.z = Math.cos(s.t * 47) * 0.03 * s.amount * k;
      if (this.cracks) this.cracks.position.copy(this.mesh.position).setY(0);
      if (s.t >= s.duration) { this._shake = null; this.mesh.position.x = this.mesh.position.z = 0; }
    }
    if (this.mesh && this._sink != null && Math.abs(this._sink - this._targetSink) > 0.001) {
      this._sink += Math.sign(this._targetSink - this._sink) * Math.min(Math.abs(this._targetSink - this._sink), dt * 1.4);
      this.mesh.position.y = -this._sink;
    }
    const D = this._deb;
    if (D && D.done < D.n) {
      let moving = 0;
      for (let i = 0; i < D.n; i++) {
        const v = D.v[i];
        if (!v) continue;
        v.y -= 9.8 * dt;
        D.p[i].addScaledVector(v, dt);
        const r = D.r[i], w = D.w[i];
        r.x += w.x * dt; r.y += w.y * dt; r.z += w.z * dt;
        if (D.p[i].y <= D.floor[i]) {
          D.p[i].y = D.floor[i];
          if (Math.abs(v.y) < 1) { D.v[i] = null; D.done++; continue; }
          v.y *= -0.3; v.x *= 0.5; v.z *= 0.5; w.multiplyScalar(0.4);
        }
        moving++;
      }
      this._writeDebris(false);
      if (!moving) D.done = D.n;
    }
  }

  /** Segmentos sólidos: os vãos de portas/janelas ficam por conta delas (porta aberta deixa passar). */
  segments() {
    const e = this.e;
    if (e.state === 'destroyed' || e.state === 'open') return [];
    const base = {
      id: e.id, bottom: e.bottom || 0, top: (e.bottom || 0) + (e.height ?? 3), thickness: e.thickness ?? 0.2,
      move: e.blocksMove !== false, vision: e.blocksVision !== false, light: e.blocksLight !== false, sound: e.blocksSound !== false,
    };
    if (!this.openings.length) return [{ ...base, a: e.a, b: e.b }];
    const { len } = segFrame(e.a, e.b);
    const ux = (e.b[0] - e.a[0]) / len, uz = (e.b[1] - e.a[1]) / len;
    const at = t => [e.a[0] + ux * t, e.a[1] + uz * t];
    const out = [];
    let cursor = 0;
    for (const o of this.openings) {
      if (o.t0 - cursor > 0.01) out.push({ ...base, a: at(cursor), b: at(o.t0) });
      cursor = Math.max(cursor, o.t1);
    }
    if (len - cursor > 0.01) out.push({ ...base, a: at(cursor), b: at(len) });
    return out;
  }

  /** V9 (F3P-2): verga e peitoril dos vãos, SÓ para a câmera de 3ª pessoa (segments() abre o vão do chão ao teto; colisão, visão e som ficam como estão). */
  camSegments() {
    const e = this.e;
    if (!this.openings.length || e.state === 'destroyed' || e.state === 'open') return [];
    const bottom = e.bottom || 0, top = bottom + (e.height ?? 3), { len } = segFrame(e.a, e.b), out = [];
    const at = t => [e.a[0] + (e.b[0] - e.a[0]) * t / len, e.a[1] + (e.b[1] - e.a[1]) * t / len];
    const add = (o, y0, y1) => { if (y1 - y0 > 0.01) out.push({ id: e.id, a: at(o.t0), b: at(o.t1), bottom: y0, top: y1, thickness: e.thickness ?? 0.2 }); };
    for (const o of this.openings) { add(o, bottom, Math.min(o.bottom, top)); add(o, Math.max(o.top, bottom), top); }
    return out;
  }
  dispose() {
    this.e = null;
    this.ctx.staticLots?.()?.markDirty(this); // V7 (P3): sai do lote antes de as malhas serem descartadas
    for (const o of [this.mesh, this.handle]) if (o) { o.geometry.dispose(); this._disposeMat(o.material); }
    this._clearDebris();
    for (const o of [this.cracks, this.dents]) if (o) o.traverse(c => { if (c.isMesh) { c.geometry.dispose(); if (!c.material.userData?.keep && c.material !== this.mesh?.material) c.material.dispose(); } });
    this.root.removeFromParent();
  }
}

export { DoorView } from './doorView.js';
export { WindowView } from './windowView.js';
