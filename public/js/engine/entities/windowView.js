// Janela (entidade 'window'): moldura, folhas com dobradiça, vidro (instanciado quando fechada), cortinas.
// Estados de destruição (pacote E): vidro rachado (glassHp < máximo), 'broken' (sem vidro, moldura de pé)
// e 'destroyed' (moldura caiu: vão livre na parede — também quando a parede hospedeira é destruída).
import * as THREE from 'three';
import { windowMaxHp } from '../../destruction/rules.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sharedGeometry, sharedMaterial, boxesGeometry, disposeObject } from '../optimize.js';
import { segFrame, tagPick } from './structureUtil.js';
import { windowGlassMaterial } from '../materials.js';
import { buildBarricade } from './doorView.js'; // V8 (2.4c)

// ------------------------------------------------------------------ vidro rachado (compartilhado)
let _crackTex = null;
function crackTexture() {
  if (_crackTex) return _crackTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  let seed = 7;
  const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.lineCap = 'round';
  for (const [cx, cy] of [[90, 110], [180, 170]]) {
    for (let k = 0; k < 11; k++) {
      let x = cx, y = cy, a = (k / 11) * Math.PI * 2 + R() * 0.4;
      g.beginPath(); g.moveTo(x, y);
      const n = 6 + (R() * 6 | 0);
      for (let i = 0; i < n; i++) { a += (R() - 0.5) * 0.7; const l = 8 + R() * 22; x += Math.cos(a) * l; y += Math.sin(a) * l; g.lineTo(x, y); }
      g.strokeStyle = `rgba(255,255,255,${0.55 + R() * 0.35})`; g.lineWidth = 0.8 + R() * 1.4; g.stroke();
    }
    for (let r = 10; r < 60; r += 14 + R() * 10) {
      g.beginPath();
      for (let k = 0; k <= 14; k++) { const a = (k / 14) * 6.283, rr = r * (0.8 + R() * 0.4); if (k) g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.8; g.stroke();
    }
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, 14); gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(cx - 14, cy - 14, 28, 28);
  }
  _crackTex = new THREE.CanvasTexture(c);
  _crackTex.colorSpace = THREE.SRGBColorSpace;
  return _crackTex;
}
/** Material das rachaduras do vidro (exportado para a pré-compilação de shaders do pacote E). */
/** V7 (U): vidro aceso do cyberpunk — padrão 4×4 de cores neon (determinístico, igual em todos os clientes), emissivo. */
export function windowLitMaterial() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  // V8 (J-C, A5): branco frio e âmbar, só um ciano e um magenta (antes lima/laranja/roxo: confete) e metade das células acesas
  const COLS = ['#e8f2ff', '#ffc27a', '#dcecff', '#ffb455', '#f2f7ff', '#ffcf8a', '#d4e6f7', '#ffa94a', '#cfe0f0', '#00e5ff', '#ffd39c', '#ff2fb0'];
  g.fillStyle = '#05060a'; g.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { if (((i * 7 + j * 13) % 10) < 5) { g.fillStyle = COLS[(i * 3 + j * 5) % COLS.length]; g.fillRect(i * 64 + 6, j * 64 + 6, 52, 52); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ color: '#15182a', map: t, emissiveMap: t, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.8, roughness: 0.2, metalness: 0.2, transparent: true, opacity: 0.95 });
}
export const windowCrackMaterial = () => sharedMaterial('wcrack', () => new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 0.9 }));

// ------------------------------------------------------------------ janela
export class WindowView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.openT = e.open ? 1 : 0;
    this.update(e);
  }
  get pickables() { return this._bar ? [...(this.meshes || []), ...this._bar.children] : (this.meshes || []); }
  /** V8 (2.4c): tábuas da barricada por lado — fora do cache da moldura (refeitas quando `barricade` muda ou a janela é reconstruída). */
  _syncBar(e, force = false) {
    const k = JSON.stringify(e.barricade || null);
    if (!force && k === this._barKey) return;
    this._barKey = k;
    this._bar?.removeFromParent(); this._bar = null;
    if (!e.barricade || e.state === 'destroyed') return;
    const { len } = segFrame(e.a, e.b);
    const sill = e.sill ?? 0.9, h = e.height ?? 1.2;
    const fd = Math.max(0.16, (this.ctx.hostWallFor?.(e)?.thickness ?? 0) + 0.04);
    this._bar = buildBarricade(e.barricade, { x0: -len / 2, len, ys: [sill + h * 0.5, sill + h * 0.2, sill + h * 0.8], off: fd / 2 + 0.03, entityId: e.id });
    this.root.add(this._bar);
  }
  update(e) {
    const pos = [(e.a[0] + e.b[0]) / 2, (e.bottom || 0) + (e.sill ?? 0.9) + 0.5, (e.a[1] + e.b[1]) / 2];
    if (this._open !== undefined && this._open !== !!e.open) this.ctx.audio?.playOneShot(e.open ? 'door-open' : 'door-close', { position: pos, volume: 0.5, sid: e.open ? 'janela.abrir' : 'janela.fechar' });
    const destroyed = e.state === 'destroyed';
    const broken = destroyed || e.state === 'broken';
    if (this._broken !== undefined && !this._broken && broken) {
      // vidro estilhaçando: cacos caem dos dois lados
      this.ctx.vfx?.spawn('glass-shatter', { position: pos, scale: 1 });
      this.ctx.audio?.playOneShot('glass', { position: pos, sid: 'janela.quebrar' });
    }
    if (this._destroyed !== undefined && !this._destroyed && destroyed) {
      this.ctx.vfx?.spawn('wood-splinters', { position: pos, scale: 1.2, color: e.color || '#5b4a3a' });
      this.ctx.audio?.playOneShot('wood-break', { position: pos, volume: 0.8 });
    }
    this._open = !!e.open;
    this._broken = broken;
    this._destroyed = destroyed;
    const cracked = !broken && typeof e.glassHp === 'number' && e.glassHp < windowMaxHp(e);
    const key = JSON.stringify([e.a, e.b, e.bottom, e.sill, e.height, e.color, e.curtains, e.state, cracked, !!e.open, this.ctx.hostWallFor?.(e)?.thickness, !!e.lit, e.glass || '']);
    this.e = e;
    // nada que mude o desenho (ex.: só os PV da moldura baixaram): mantém as malhas/instâncias
    if (key === this._key && !this._articulated && this.meshes) { this._syncBar(e); return; }
    this._key = key;
    // geometria/material são compartilhados entre janelas iguais (cache): nada a descartar aqui
    this.root.clear();
    for (const hd of this._handles || []) hd.remove();
    this._handles = [];
    this._bVis = true;
    if (destroyed) {
      // moldura caiu: vão livre na parede (os pedaços voam pelo efeito do pacote E)
      const fr = segFrame(e.a, e.b);
      this.root.position.set(fr.mx, e.bottom || 0, fr.mz);
      this.root.rotation.set(0, -fr.angle, 0);
      this.root.updateMatrix(); this.root.matrixAutoUpdate = false;
      this.sashes = [];
      this.meshes = [];
      this._articulated = false;
      this._bar = null; this._barKey = null;
      return;
    }
    const { len, angle, mx, mz } = segFrame(e.a, e.b);
    this.root.position.set(mx, e.bottom || 0, mz);
    this.root.rotation.set(0, -angle, 0);
    this.root.updateMatrix(); this.root.matrixAutoUpdate = false;
    const sill = e.sill ?? 0.9, h = e.height ?? 1.2;
    const host = this.ctx.hostWallFor?.(e);
    const fd = Math.max(0.16, (host?.thickness ?? 0) + 0.04); // moldura cobre a espessura da parede
    const r = n => Math.round(n * 100) / 100;
    const fm = sharedMaterial('wframe|' + (e.color || '#5b4a3a'), () => new THREE.MeshStandardMaterial({ color: new THREE.Color(e.color || '#5b4a3a'), roughness: 0.8 }));
    const glassMat = e.lit ? sharedMaterial('wglassL', () => windowLitMaterial()) : e.glass ? sharedMaterial('wglassT|' + e.glass, () => { const m = windowGlassMaterial(); m.color.set(e.glass); return m; }) : sharedMaterial('wglass', () => windowGlassMaterial()); // V8 (U-B): e.glass = vidro tingido (hospital: azul-esverdeado), mesmo programa de shader // V7 (U): janela acesa (cyberpunk)
    const meshes = [];
    // janelas não projetam sombra (a moldura fina quase não aparece e economiza um draw por janela no passe de sombra)
    const mk = (parent, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = false; m.receiveShadow = true; m.userData.entityId = e.id; parent.add(m); meshes.push(m); return m; };
    // moldura (4 peças numa geometria só)
    mk(this.root, sharedGeometry(`wf|${r(len)}|${r(h)}|${r(fd)}|${r(sill)}`, () => boxesGeometry([
      [len + 0.08, 0.08, fd + 0.04, 0, sill, 0],
      [len + 0.08, 0.08, fd, 0, sill + h, 0],
      [0.08, h, fd, -len / 2, sill + h / 2, 0],
      [0.08, h, fd, len / 2, sill + h / 2, 0],
    ])), fm);
    // duas folhas com dobradiças nas laterais — abrem para fora (+z)
    this.sashes = [];
    const w = len / 2;
    this._articulated = !!e.open || this.openT > 0.001;
    // fechada + instanciamento disponível: moldura/folhas/vidro viram instâncias compartilhadas por
    // TODAS as janelas iguais do mapa (1 draw call para todas)
    const batcher = !this._articulated && this.ctx.batcher?.();
    const inst = (geo, mat, flags = {}) => this._handles.push(batcher.add(geo, mat, this.root.matrix, { entityId: e.id, receiveShadow: true, ...flags }));
    if (batcher) {
      for (const m of meshes.splice(0)) { m.removeFromParent(); inst(m.geometry, m.material); }
    }
    if (!this._articulated) {
      // fechada (o caso comum): moldura das folhas + vidro em 2 malhas, sem dobradiças
      (batcher ? (p, geo, mat) => inst(geo, mat) : mk)(this.root, sharedGeometry(`wsc|${r(len)}|${r(h)}|${r(sill)}`, () => {
        const boxes = [];
        for (const side of [-1, 1]) {
          const hx = side * len / 2, sx = -side * w / 2;
          for (const [bw, bh, bd, x, y] of [[w, 0.05, 0.05, sx, h / 2 - 0.025], [w, 0.05, 0.05, sx, -h / 2 + 0.025], [0.05, h, 0.05, sx + side * (w / 2 - 0.025), 0], [0.035, h, 0.05, -side * (w - 0.02), 0], [w, 0.03, 0.04, sx, 0]]) boxes.push([bw, bh, bd, hx + x, sill + h / 2 + y, 0]);
        }
        return boxesGeometry(boxes);
      }), fm);
      if (!broken) {
        const gGeo = sharedGeometry(`wgc|${r(len)}|${r(h)}|${r(sill)}`, () => {
          const parts = [-1, 1].map(side => { const g = new THREE.PlaneGeometry(w - 0.06, h - 0.06); g.translate(side * len / 2 - side * w / 2, sill + h / 2, 0); return g; });
          const g = mergeGeometries(parts, false); parts.forEach(x => x.dispose()); return g;
        });
        if (batcher) inst(gGeo, glassMat, { noAO: true, glass: true });
        else { const glass = mk(this.root, gGeo, glassMat); glass.userData.noAO = true; glass.userData.glass = true; }
        if (cracked) {
          const cGeo = sharedGeometry(`wck|${r(len)}|${r(h)}|${r(sill)}`, () => {
            const parts = [-1, 1].map(side => { const g = new THREE.PlaneGeometry(w - 0.06, h - 0.06); g.translate(side * len / 2 - side * w / 2, sill + h / 2, 0.004); return g; });
            const g = mergeGeometries(parts, false); parts.forEach(x => x.dispose()); return g;
          });
          if (batcher) inst(cGeo, windowCrackMaterial(), { noAO: true });
          else { const ck = mk(this.root, cGeo, windowCrackMaterial()); ck.userData.noAO = true; }
        }
      }
    }
    for (const side of (this._articulated ? [-1, 1] : [])) {
      const hinge = new THREE.Group();
      hinge.position.set(side * len / 2, sill + h / 2, 0);
      hinge.userData.side = side;
      this.root.add(hinge);
      const sx = -side * w / 2; // centro da folha relativo à dobradiça
      mk(hinge, sharedGeometry(`ws|${r(w)}|${r(h)}|${side}`, () => boxesGeometry([
        [w, 0.05, 0.05, sx, h / 2 - 0.025, 0],
        [w, 0.05, 0.05, sx, -h / 2 + 0.025, 0],
        [0.05, h, 0.05, sx + side * (w / 2 - 0.025), 0, 0],
        [0.035, h, 0.05, -side * (w - 0.02), 0, 0],
        [w, 0.03, 0.04, sx, 0, 0],
      ])), fm);
      if (!broken) {
        const glass = mk(hinge, sharedGeometry(`wg|${r(w)}|${r(h)}|${side}`, () => { const g = new THREE.PlaneGeometry(w - 0.06, h - 0.06); g.translate(sx, 0, 0); return g; }), glassMat);
        glass.userData.noAO = true;
        glass.userData.glass = true;
      }
      this.sashes.push(hinge);
    }
    this._applyOpen();
    // cortinas (as duas metades numa geometria)
    if (e.curtains) {
      const cm = sharedMaterial('wcurtain', () => new THREE.MeshStandardMaterial({ color: 0x6d1f2a, roughness: 0.95, side: THREE.DoubleSide }));
      (batcher ? (p, geo, mat) => inst(geo, mat) : mk)(this.root, sharedGeometry(`wc|${r(len)}|${r(h)}|${r(fd)}|${r(sill)}`, () => {
        const parts = [-1, 1].map(s => {
          const g = new THREE.PlaneGeometry(len / 2 + 0.1, h + 0.2, 12, 1);
          const p = g.attributes.position;
          for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 18) * 0.03);
          g.translate(s * len / 4, sill + h / 2, fd / 2 + 0.04);
          return g;
        });
        const g = mergeGeometries(parts, false); parts.forEach(x => x.dispose()); g.computeVertexNormals(); return g;
      }), cm);
    }
    this.meshes = meshes;
    this._syncBar(e, true); // root.clear() levou as tábuas junto
  }
  _applyOpen() {
    for (const s of this.sashes || []) s.rotation.y = s.userData.side * this.openT * (Math.PI * 0.55);
  }
  /**
   * V8 (2.4g): batida forte — a janela inteira (moldura + vidro) treme: deslocamento transitório da matriz da raiz
   * (instâncias do batcher recebem a matriz tremida por setMatrix; sem batcher a matriz da raiz é reescrita).
   * Nenhum material/malha novo é criado.
   */
  shake(power = 1, hits = [0, 0.45, 0.95]) {
    if (this._destroyed || this.e?.state === 'destroyed') return;
    if (!this._shk) this._shkBase = this.root.matrix.clone();
    this._shk = { t: 0, power, hits, end: (hits[hits.length - 1] || 0) + 0.9 };
  }
  _applyShake() {
    const S = this._shk;
    const base = this._shkBase || this.root.matrix;
    if (!S) { if (this._shkOn) { this._shkOn = false; this._pushMatrix(base); } return; }
    let v = 0;
    for (const h of S.hits) { const d = S.t - h; if (d >= 0) v += Math.exp(-d * 10) * Math.sin(d * 52); }
    v *= S.power;
    const e = this.e, sill = e.sill ?? 0.9, h = e.height ?? 1.2;
    const m = (this._shkM ||= new THREE.Matrix4()), l = (this._shkL ||= new THREE.Matrix4()), r = (this._shkR ||= new THREE.Matrix4());
    // folga do vidro na moldura: balanço no plano (rotação em torno do centro) e um solavanco para fora/dentro da parede
    l.makeTranslation(0, sill + h / 2, v * 0.012);
    r.makeRotationZ(v * 0.012);
    l.multiply(r);
    r.makeTranslation(0, -(sill + h / 2), 0);
    l.multiply(r);
    m.copy(base).multiply(l);
    this._shkOn = true;
    this._pushMatrix(m);
  }
  _pushMatrix(m) {
    if (this._handles?.length) for (const hd of this._handles) hd.setMatrix(m);
    else { this.root.matrix.copy(m); this.root.matrixWorldNeedsUpdate = true; }
  }
  tick(dt) {
    if (this._shk) {
      this._shk.t += dt;
      if (this._shk.t >= this._shk.end) this._shk = null;
      this._applyShake();
    }
    // andar oculto (telhado/andares) ou entidade oculta: as instâncias acompanham a visibilidade da raiz
    if (this._handles?.length) {
      let vis = true;
      for (let p = this.root; p; p = p.parent) if (!p.visible) { vis = false; break; }
      if (vis !== this._bVis) { this._bVis = vis; for (const hd of this._handles) hd.setVisible(vis); }
    }
    const target = this.e?.open ? 1 : 0;
    if (Math.abs(this.openT - target) < 0.001) {
      // terminou de fechar: volta para a versão estática (2 malhas)
      if (target === 0 && this._articulated) { this.openT = 0; this._key = null; this.update(this.e); }
      return;
    }
    if (this._destroyed) { this.openT = target; return; }
    if (!this._articulated) { this.openT = Math.max(this.openT, 0.002); this._key = null; this.update(this.e); }
    this.openT += (target - this.openT) * Math.min(1, dt * 4);
    if (Math.abs(this.openT - target) < 0.002) this.openT = target;
    this._applyOpen();
  }
  segments() {
    const e = this.e;
    const b0 = e.bottom || 0;
    const gone = e.state === 'destroyed';
    const view = this;
    // V8 (1.5c): janela aberta (ou quebrada) deixa passar parte do som; `open` é lido na hora (animação da abertura)
    return [{ id: e.id, window: true, leak: 0.8, get open() { return view.e?.state === 'broken' ? 1 : view.openT; }, broken: e.state === 'broken' || gone, destroyed: gone, a: e.a, b: e.b, bottom: b0, top: b0 + (e.sill ?? 0.9) + (e.height ?? 1.2), thickness: this.ctx.hostWallFor?.(e)?.thickness ?? 0.16, move: e.state !== 'broken' && !gone, vision: !!e.curtains && !gone, light: !!e.curtains && !gone, sound: !gone }];
  }
  dispose() { for (const hd of this._handles || []) hd.remove(); this._handles = []; disposeObject(this.root); this.root.removeFromParent(); }
}
