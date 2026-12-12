// V7 (P3): lote estático de construções. Malhas estáticas de paredes intactas e de pisos/telhados (props
// `floor`/`roof` sem animação) que caem na mesma quadra (célula de 24 m) e com o mesmo material viram UMA malha
// mesclada por quadra e material, em vez de uma malha por entidade (cidade média: ~140 paredes + ~60 telhados +
// ~55 pisos = centenas de chamadas de desenho por passe, e mais uma por sombra).
//   · A malha original fica escondida (mesh.visible=false + userData.lotHidden), mas continua no raio do clique:
//     three não olha `visible` no raycast, e isVisibleObject (sceneManager) aceita `lotHidden`. Clique, seleção e
//     `surfaces` seguem pelo objeto original.
//   · A unidade do lote é a MALHA. Cada view (parede ou piso/telhado) avisa com markDirty() quando muda (atualizar,
//     destruir, reconstruir o conteúdo, raio-X). A quadra suja é refeita no início do próximo quadro (antes de
//     desenhar), então não há fantasma. Mudança de visibilidade (root.visible, modo só-sombra, esconder por nível)
//     é vista em sync(), que roda todo quadro.
//   · `staticLots` (Ajustes → Gráficos → "Agrupar construções") desliga tudo e devolve as malhas originais.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toast } from '../ui/dom.js';
import { logLimited } from '../core/util.js';

const CELL = 24, CELL_PROP = 48;
// V7 (P4): proteção. Se a montagem de um quadro passar deste tempo, se der exceção ou erro de WebGL logo depois de
// montar, o agrupamento se desliga SOZINHO nesta sessão: as malhas originais voltam e aparece um aviso discreto.
const GUARD_MS = 500;
// V7 (P3): pisos/telhados no lote estão DESLIGADOS: na cidade média subiram as chamadas (943–959 → 1193–1243,
// medido em 3 rodadas); na vila e na medieval caíram. Causa não isolada; ligar com LOT_PROPS = true só depois de medir.
const LOT_PROPS = false;
const FLOOR_ROOF = new Set(['floor', 'roof']);
const _T = new THREE.Matrix4();

export class StaticLots {
  constructor(scenes) {
    this.scenes = scenes;
    this.parent = scenes.root;
    this.groups = new Map(); // chave da quadra -> Set<Mesh> elegíveis
    this.units = new Map(); // Mesh -> { v, key }
    this.viewMeshes = new Map(); // view -> Set<Mesh> (unidades desta view)
    this.batches = new Map(); // chave -> { mesh, hidden: [Mesh] }
    this.mats = new Map(); // assinatura -> material do lote (nunca descartado durante a sessão: descartar libera o programa)
    this.dirty = new Set();
    this.on = false;
    this.off = false; // V7 (P4): desligado pela proteção nesta sessão (ver _fail)
    this.offReason = null;
    this._vlist = null; this._vf = 0;
  }

  get enabled() { return !this.off && this.scenes.engine?.settings?.staticLots !== false; }

  /** V7 (P4): a proteção desliga o agrupamento nesta sessão e devolve as malhas originais. */
  _fail(reason, err) {
    if (this.off) return;
    this.off = true; this.offReason = reason; this.on = false;
    logLimited('warn', '[lotes] desligado pela proteção:', err || reason);
    this.clear();
    try { toast('Agrupamento de construções desligado nesta sessão (' + reason + '). A cena segue normal.', 'info', 6000); } catch (e) {}
  }

  /** Tipo de view que entra no lote: parede, ou prop de piso/telhado. */
  _candidate(v) {
    if (v._lotCand !== undefined) return v._lotCand;
    const e = v.e;
    v._lotCand = e?.kind === 'wall' || (LOT_PROPS && e?.kind === 'prop' && FLOOR_ROOF.has(e.primitive)) ? e.kind : false;
    return v._lotCand;
  }

  /** A view pode ter malhas no lote agora? (estado e visibilidade; a malha em si é checada em _meshesOf) */
  _viewOk(v) {
    const e = v.e;
    // V7 (Z): parede escondida pelo cityLod sai do grafo (root.parent nulo) ou tem _lodHidden: não entra no lote
    // (antes o lote a desenhava mesmo com o interior escondido, e o cityLod não mexe nas malhas do lote)
    if (!this.enabled || !e || e.render === false || v._lotOff || v._lodHidden || v._shake || v._shadowOnly || !v.root.visible || !v.root.parent) return false;
    // V7 (V4, 3): props que não são piso/telhado (ou não entram por LOT_PROPS) nunca vão ao lote. Antes, markDirty()
    // de qualquer prop juntava todas as malhas dele no lote (milhares de unidades com o agrupamento ligado de início).
    if (e.kind !== 'wall' && !this._candidate(v)) return false;
    if (e.kind === 'wall') {
      if (v._state !== 'intact' || v.cracks || v.dents || !v.mesh) return false;
      if (v.mesh.position.x || v.mesh.position.y || v.mesh.position.z) return false;
      return true;
    }
    return !v._primTick && !v.mixer && !v.content?.userData?.animated && !!v.content;
  }

  /** Malhas da view que podem ir ao lote, com a chave da quadra/material. */
  _compute(v) {
    const out = [];
    if (!this._viewOk(v)) return out;
    const root = v.root;
    const C = v.e.kind === 'wall' ? CELL : CELL_PROP; // pisos/telhados: quadra maior (um prédio tem poucos)
    const cell = `${Math.floor(root.position.x / C)},${Math.floor(root.position.z / C)}`;
    const meshes = v.e.kind === 'wall' ? [v.mesh] : (() => { const a = []; v.content.traverse(o => { if (o.isMesh) a.push(o); }); return a; })();
    for (const m of meshes) {
      if (!m.visible && !m.userData.lotHidden) continue;
      if (m.userData.noAO || m.userData.glass || m.userData.noPick || m.userData.helper) continue;
      const mat = m.material;
      if (Array.isArray(mat) || !mat || mat.transparent || mat.isShaderMaterial || Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile') || mat.userData?.xray || mat.userData?.reflective) continue;
      // textura: o clone de cada parede tem uuid próprio, mas compartilha a imagem (source) — por isso a chave usa a
      // imagem + repetição/deslocamento/rotação (a UV do lote sai igual)
      const tk = t => t ? [t.source?.uuid || t.uuid, t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.rotation, t.wrapS, t.wrapT].join(':') : '';
      const sig = [mat.type, mat.color?.getHexString(), mat.roughness, mat.metalness, mat.emissive?.getHexString(), mat.side, mat.opacity, mat.polygonOffset ? mat.polygonOffsetFactor + '/' + mat.polygonOffsetUnits : '', // V8 (P3): offset de piso/tapete não pode fundir com parede lisa
        tk(mat.map), tk(mat.normalMap), tk(mat.roughnessMap), mat.envMap?.uuid, mat.userData?.surface || '', Object.keys(m.geometry.attributes).sort().join(',')].join('|');
      out.push({ m, key: `${sig}@${cell}` });
    }
    return out;
  }

  /** Chamada pelas views (WallView e PropView) ao atualizar, reconstruir ou descartar: refaz as quadras afetadas. */
  markDirty(v) {
    const old = this.viewMeshes.get(v);
    if (old) {
      for (const m of old) {
        const u = this.units.get(m);
        if (u) { this.units.delete(m); this.groups.get(u.key)?.delete(m); this.dirty.add(u.key); }
      }
      this.viewMeshes.delete(v);
    }
    if (!this.enabled) return;
    const list = this._compute(v);
    if (!list.length) return;
    const set = new Set();
    for (const { m, key } of list) {
      let g = this.groups.get(key);
      if (!g) this.groups.set(key, g = new Set());
      g.add(m); this.units.set(m, { v, key }); set.add(m); this.dirty.add(key);
    }
    this.viewMeshes.set(v, set);
  }

  /** Raio-X atingiu uma malha escondida no lote: a view sai do lote e volta a ser malha própria (com o material do raio-X). */
  unlotMesh(mesh) {
    const v = this.scenes.views?.get(mesh.userData.entityId);
    if (!v) return;
    v._lotOff = true;
    this.markDirty(v);
    this.flush();
  }

  /** Início do quadro (antes de desenhar): liga/desliga, pega views que mudaram de visibilidade e refaz quadras sujas. */
  sync() {
    const on = this.enabled;
    if (on !== this.on) {
      this.on = on;
      if (on) for (const v of this._views()) this.markDirty(v);
      else this.clear();
    }
    if (!on) return;
    // a lista de views candidatas é refeita a cada 30 quadros (sem alocar por quadro); views novas já avisam markDirty
    if (!this._vlist || ++this._vf >= 30) { this._vf = 0; this._vlist = this._views(); }
    for (const v of this._vlist) {
      const vis = !!(v.root.visible && v.root.parent && !v._lodHidden && !v._shadowOnly && !v._lotOff);
      if (vis !== v._lotVis) { v._lotVis = vis; this.markDirty(v); }
    }
    this.flush();
  }

  _views() {
    const out = [];
    for (const v of this.scenes.viewsOf('wall')) out.push(v);
    for (const v of this.scenes.viewsOf('prop')) if (this._candidate(v) === 'prop') out.push(v);
    return out;
  }

  flush() {
    if (!this.dirty.size || this.off) return;
    const keys = [...this.dirty]; this.dirty.clear();
    // V7 (P4): erro de WebGL que já estava pendente (de outra parte do jogo) não é deste lote: esvazia a fila antes
    let gl = null;
    try { gl = this.scenes.engine?.renderer?.getContext?.() || null; if (gl) this._glDrain(gl); } catch (e) { gl = null; }
    const t0 = performance.now();
    try {
      for (const k of keys) { this._rebuild(k); if (this.off) return; }
    } catch (err) { this._fail('erro ao montar', err); return; }
    // V7 (P4): tempo do quadro de montagem e erro de WebGL logo depois (GL_INVALID_VALUE não lança exceção)
    if (performance.now() - t0 > GUARD_MS) { this._fail('quadro de ' + GUARD_MS + ' ms'); return; }
    if (gl) { const err = this._glDrain(gl); if (err) this._fail('erro de WebGL ' + err); }
  }

  /** Lê e zera os erros de WebGL pendentes; devolve o último (0 = nenhum). */
  _glDrain(gl) {
    let last = 0;
    for (let i = 0; i < 8; i++) { const e = gl.getError(); if (e === gl.NO_ERROR) break; last = e; }
    return last;
  }

  /** Matriz da malha até a raiz da view (o lote é desenhado em coordenadas do mundo). */
  _toRoot(m, v) {
    _T.identity();
    let o = m;
    while (o && o !== v.root) { o.updateMatrix(); _T.premultiply(o.matrix); o = o.parent; }
    v.root.updateMatrix();
    _T.premultiply(v.root.matrix);
    return _T.clone();
  }

  _rebuild(key) {
    const b = this.batches.get(key);
    if (b) {
      for (const m of b.hidden) { m.visible = true; delete m.userData.lotHidden; }
      b.mesh.removeFromParent(); b.mesh.geometry.dispose();
      this.batches.delete(key);
    }
    const g = this.groups.get(key);
    if (!g) return;
    if (!g.size) { this.groups.delete(key); return; }
    if (g.size < 2) return; // malha sozinha segue como objeto próprio
    const list = [...g];
    const geos = [];
    for (const m of list) {
      const u = this.units.get(m);
      const src = m.geometry;
      const x = src.index ? src.toNonIndexed() : src.clone();
      x.applyMatrix4(this._toRoot(m, u.v));
      geos.push(x);
    }
    const merged = mergeGeometries(geos, false);
    for (const x of geos) x.dispose();
    if (!merged) return;
    merged.computeBoundingSphere();
    // V8 (1.6d): folga na esfera de recorte (espessura das paredes/pisos): o lote nunca some na borda da tela por arredondamento
    if (merged.boundingSphere) merged.boundingSphere.radius += 0.5;
    // um material por assinatura (reaproveitado entre reconstruções): descartar o material de cada quadra a cada
    // reconstrução soltava o programa que o aquecimento ainda compilava (GL_INVALID_VALUE: glGetProgramiv)
    const sig = key.slice(0, key.lastIndexOf('@'));
    let mat = this.mats.get(sig);
    if (!mat) { mat = list[0].material.clone(); this.mats.set(sig, mat); }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.lot = key;
    for (const m of list) { m.visible = false; m.userData.lotHidden = true; }
    this.parent.add(mesh);
    this.batches.set(key, { mesh, hidden: list });
    // regra de desempenho: objeto novo passa pelo aquecimento
    // V7 (V4, 3): sem aquecimento aqui. O material do lote é um clone de um material de parede já aquecido (mesmo
    // programa); aquecer o lote na montagem dava erro de WebGL 1281 (glGetProgramiv) e desligava o agrupamento na sessão.
  }

  /** Desliga tudo: malhas originais voltam, lotes somem. */
  clear() {
    for (const k of [...this.batches.keys()]) {
      const b = this.batches.get(k);
      for (const m of b.hidden) { m.visible = true; delete m.userData.lotHidden; }
      b.mesh.removeFromParent(); b.mesh.geometry.dispose();
    }
    // V7 (P4): os materiais dos lotes NÃO são descartados aqui (dispose solta o programa, que pode estar compilando
    // = GL_INVALID_VALUE glGetProgramiv); ficam em `mats` e são reaproveitados se o lote voltar a ligar
    this.batches.clear(); this.groups.clear(); this.units.clear(); this.viewMeshes.clear(); this.dirty.clear();
  }
}
