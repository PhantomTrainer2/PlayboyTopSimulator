// V7 (P5): instanciamento de repetidos idênticos. Props estáticos (kind 'prop', sem interação, animação, estado
// nem fantasma) cuja malha tem a MESMA geometria (comparada byte a byte) e o MESMO material viram UMA InstancedMesh
// por (geometria, material, quadra de 48 m): um desenho para o grupo, na passada principal e na de sombra.
//   · A malha original fica escondida (visible=false + userData.lotHidden) e continua no raio do clique: a
//     InstancedMesh não é pickable (raycast vazio), então clique, seleção e superfícies seguem pelo original.
//   · Entidade selecionada, editada (fantasma), com interação, animação, fora da cena ou com raio-X sai do grupo na
//     hora (a original volta) e é reavaliada a cada quadro. Se ela andar, a instância é reescrita.
//   · Grupo com menos de 2 instâncias não aparece (não ganharia nada e custaria um programa a mais). O grupo só
//     aparece depois de pré-compilado (warmObject): enquanto isso as originais seguem visíveis.
//   · Desliga-se sozinho (nesta sessão) se a montagem passar de 500 ms de quadro, lançar exceção ou sobrar erro de
//     WebGL logo depois. Ajustes → Gráficos → "Agrupar objetos repetidos" (settings.instancing === true).
import * as THREE from 'three';
import { toast } from '../ui/dom.js';
import { logLimited } from '../core/util.js';

const CELL = 48;       // quadra do grupo (m); 12 m testado: sem ganho extra
const BUDGET_MS = 3;   // trabalho de montagem por quadro (canonizar geometria, criar grupos)
const GUARD_MS = 500;  // quadro de montagem acima disto desliga o agrupamento nesta sessão
const WARM_MS = 2500;  // limite da pré-compilação de um grupo novo
const MIN_GROUP = 2;
const _IDENT = new THREE.Matrix4();
const _M = new THREE.Matrix4();

function noRaycast() { }

function sameAttr(a, b) {
  if (!a || !b) return a === b;
  if (a.itemSize !== b.itemSize || a.array.length !== b.array.length) return false;
  const x = a.array, y = b.array;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

function sameGeo(a, b) {
  const ka = Object.keys(a.attributes);
  if (ka.length !== Object.keys(b.attributes).length) return false;
  for (const k of ka) if (!sameAttr(a.attributes[k], b.attributes[k])) return false;
  return sameAttr(a.index, b.index);
}

function sameM(a, b) {
  for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Malha que pode virar instância: estática, de material simples e sem nada que mude por entidade. */
function meshOk(o, root) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || o.morphTargetInfluences || !o.visible) return false;
  const mat = o.material, g = o.geometry;
  if (!mat || Array.isArray(mat) || !g || !g.attributes.position) return false;
  if (g.morphAttributes && Object.keys(g.morphAttributes).length) return false;
  const ud = o.userData;
  if (ud.noPick || ud.helper || ud.glass || ud.noMerge || ud.part || ud.lotHidden) return false;
  for (let p = o.parent; p && p !== root; p = p.parent) if (p.userData.noMerge || p.userData.part || p.userData.animated) return false;
  if (mat.transparent || mat.isShaderMaterial || Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile')) return false;
  if (mat.userData?.xray || mat.userData?.reflective || mat.userData?.isWater) return false;
  return true;
}

/** Matriz da malha até a raiz da view (só os nós entre a malha e a view; a view entra em tempo de quadro). */
function chainOf(m, root) {
  const M = new THREE.Matrix4();
  for (let o = m; o && o !== root; o = o.parent) { o.updateMatrix(); M.premultiply(o.matrix); }
  return M;
}

export class Instancing {
  constructor(scenes) {
    this.scenes = scenes;
    this.parent = scenes.root;
    this.canon = new Map();   // assinatura (material, sombra, atributos, contagens) -> [{ id, geo }]
    this.groups = new Map();  // chave do grupo -> G
    this.items = new Map();   // view -> [I] (views com as malhas dela agrupadas; [] se nenhuma entra)
    this.queue = new Set();   // views a montar (orçamento por quadro)
    this.list = null; this._lf = 0; this._seq = 0;
    this.off = false; this.offReason = null;
    this.stats = { builds: 0, detaches: 0, groups: 0, grows: 0, drops: 0 }; // V7 (P5): contagem para diagnóstico
    this._pid = true;         // raiz de cena sem transformação (condição para o grupo ficar no mundo)
  }

  get enabled() { return !this.off && this.scenes.engine?.settings?.instancing === true; }

  /** A proteção desliga o agrupamento nesta sessão e devolve as malhas originais. */
  _fail(reason, err) {
    if (this.off) return;
    this.off = true; this.offReason = reason;
    logLimited('warn', '[instancing] desligado pela proteção:', err || reason);
    this.clear();
    try { toast('Agrupamento de objetos desligado nesta sessão (' + reason + '). A cena segue normal.', 'info', 6000); } catch (e) { }
  }

  /** View elegível agora (estado de entidade, de render e de malha). Checada a cada quadro. */
  _ok(v) {
    const e = v.e, c = v.content;
    // toda entidade traz interact (type 'none' = passivo); qualquer tipo de interação real fica de fora
    const it = e && e.interact;
    // v.root.parent: vista que saiu da cena (registro antigo) não é desenhada; agrupá-la criaria fantasmas
    return !!(e && e.kind === 'prop' && e.render !== false && !e.hidden && (!it || !it.type || it.type === 'none') && c && v.root.visible && v.root.parent === this.parent
      && !v.selected && !this.scenes.selection?.has(e.id) && !v._shake && !v._shadowOnly && !v._lotOff && !v._instOff && !v._ownedMats && !v._primTick && !v.mixer
      && !c.userData?.animated);
  }

  /** Estado do grupo: montado com 2+ instâncias e pré-compilado. Esconde/mostra as originais de acordo. */
  _setOn(G, on) {
    G.mesh.visible = on && G.n > 0;
    if (G.on === on) return;
    G.on = on;
    for (const I of G.items) if (on) this._hide(I); else this._show(I);
  }

  _hide(I) { if (I.hidden) return; I.hidden = true; I.m.visible = false; I.m.userData.lotHidden = true; }
  _show(I) { if (!I.hidden) return; I.hidden = false; I.m.visible = true; delete I.m.userData.lotHidden; }

  _grow(G, cap) {
    const mesh = new THREE.InstancedMesh(G.geo, G.mat, cap);
    mesh.castShadow = G.cast; mesh.receiveShadow = G.recv; mesh.renderOrder = G.ro;
    mesh.frustumCulled = true;   // grupo por quadra: a GPU/three descarta o que está fora da tela
    mesh.raycast = noRaycast;    // o clique é das malhas originais
    mesh.userData = { instGroup: true, noAO: G.noAO };
    if (G.n) mesh.instanceMatrix.array.set(G.mesh.instanceMatrix.array.subarray(0, G.n * 16));
    mesh.count = G.n;
    mesh.visible = G.on && G.n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (G.mesh) { G.mesh.removeFromParent(); G.mesh.dispose(); }
    G.mesh = mesh; G.cap = cap;
    this.parent.add(mesh);
  }

  _newGroup(I) {
    const m = I.m;
    const G = { key: I.gk, geo: I.c.geo, mat: I.mat, cast: m.castShadow, recv: m.receiveShadow, ro: m.renderOrder, noAO: !!m.userData.noAO,
      cap: 0, n: 0, items: [], mesh: null, ready: false, on: false, dropped: false };
    this._grow(G, 8);
    this.stats.groups++;
    this.groups.set(I.gk, G);
    // pré-compilação da variante instanciada (passada principal e de sombra) antes de o grupo aparecer
    const w = this.scenes.warmObject?.(G.mesh);
    const done = () => { if (G.dropped) return; G.ready = true; this._setOn(G, G.n >= MIN_GROUP); };
    Promise.race([Promise.resolve(w).catch(() => { }), new Promise(r => setTimeout(r, WARM_MS))]).then(done, done);
    return G;
  }

  _attach(I) {
    const G = this.groups.get(I.gk) || this._newGroup(I);
    if (G.n === G.cap) this._grow(G, G.cap * 2);
    I.G = G; I.i = G.n++; G.items[I.i] = I;
    G.mesh.count = G.n;
    this._put(G, I.i, I.M);
    if (G.on) this._hide(I);
    this._setOn(G, G.ready && G.n >= MIN_GROUP);
  }

  _put(G, i, M) {
    G.mesh.instanceMatrix.array.set(M.elements, i * 16);
    G.mesh.instanceMatrix.needsUpdate = true;
    G.mesh.boundingSphere = null;
  }

  _release(I) {
    const G = I.G;
    this._show(I);
    if (!G) return;
    I.G = null;
    const last = G.items[G.n - 1], i = I.i;
    if (last !== I) {
      G.items[i] = last; last.i = i;
      G.mesh.instanceMatrix.array.copyWithin(i * 16, (G.n - 1) * 16, G.n * 16);
    }
    G.items.length = G.n - 1; G.n--;
    G.mesh.count = G.n;
    G.mesh.instanceMatrix.needsUpdate = true; G.mesh.boundingSphere = null;
    if (G.n === 0) this._drop(G);
    else this._setOn(G, G.ready && G.n >= MIN_GROUP);
  }

  _drop(G) {
    this.stats.drops++;
    G.dropped = true;
    G.mesh.removeFromParent(); G.mesh.dispose();
    if (this.groups.get(G.key) === G) this.groups.delete(G.key);
  }

  _detach(v) {
    const its = this.items.get(v);
    if (!its) return;
    this.stats.detaches++;
    this.items.delete(v);
    for (const I of its) this._release(I);
  }

  /** Chamado pelas views (PropView) ao montar ou descartar o conteúdo: refaz a view no próximo quadro. */
  markDirty(v) {
    this._detach(v);
    this.queue.delete(v);
    if (this.enabled) this.queue.add(v);
  }

  /** Raio-X atingiu uma malha original agrupada: a view sai do agrupamento e fica própria (como o lote). */
  unlot(mesh) {
    const v = this.scenes.views?.get(mesh.userData.entityId);
    if (!v) return;
    v._instOff = true;
    this.markDirty(v);
  }

  _build(v) {
    const root = v.root;
    const cell = `${Math.floor(root.position.x / CELL)},${Math.floor(root.position.z / CELL)}`;
    root.updateMatrix();
    const its = [];
    v.content.traverse(o => {
      if (!meshOk(o, root)) return;
      const g = o.geometry, mat = o.material;
      const sig = `${mat.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.renderOrder}|${o.userData.noAO ? 1 : 0}|${Object.keys(g.attributes).sort().join(',')}|${g.attributes.position.count}|${g.index ? g.index.count : -1}`;
      let list = this.canon.get(sig);
      if (!list) this.canon.set(sig, list = []);
      let c = null;
      for (const x of list) if (sameGeo(x.geo, g)) { c = x; break; }
      if (!c) { c = { id: ++this._seq, geo: g.clone() }; c.geo.computeBoundingSphere(); list.push(c); }
      its.push({ m: o, mat, c, gk: `${c.id}|${cell}`, chain: chainOf(o, root), M: new THREE.Matrix4(), last: new Float32Array(16), G: null, i: -1, hidden: false });
    });
    const cur = [];
    this.stats.builds++;
    this.items.set(v, cur);
    if (!its.length || !this._pid) return;
    for (const I of its) {
      I.M.multiplyMatrices(root.matrix, I.chain);
      I.last.set(I.M.elements);
      cur.push(I);
      this._attach(I);
    }
  }

  /** Início do quadro (antes de desenhar): seleciona views, monta com orçamento e reescreve instâncias que andaram. */
  sync() {
    if (!this.enabled) { if (this.items.size || this.groups.size || this.queue.size) this.clear(); return; }
    if (!this.list || ++this._lf >= 30) { this._lf = 0; this.list = this.scenes.viewsOf('prop'); }
    const t0 = performance.now();
    let gl = null;
    try { gl = this.scenes.engine?.renderer?.getContext?.() || null; if (gl) this._glDrain(gl); } catch (e) { gl = null; }
    try {
      const P = this.parent; P.updateMatrix(); this._pid = sameM(P.matrix.elements, _IDENT.elements);
      if (!this._pid) { if (!this._warnedPid) { this._warnedPid = true; logLimited('warn', '[instancing] raiz de cena com transformação: agrupamento não aplicado'); } this.clear(); return; }
      // 1) quem deixou de ser elegível volta a ser malha própria
      for (const v of [...this.items.keys()]) if (!this._ok(v)) this._detach(v);
      // 2) quem entrou na fila
      for (const v of this.list) if (!this.items.has(v) && !this.queue.has(v) && this._ok(v)) this.queue.add(v);
      // 3) montagem com orçamento por quadro
      for (const v of this.queue) {
        if (performance.now() - t0 > BUDGET_MS) break;
        this.queue.delete(v);
        if (this._ok(v) && !this.items.has(v)) this._build(v);
      }
      // 4) instâncias de views que andaram/giraram (matriz da view × cadeia da malha)
      for (const [v, its] of this.items) {
        if (!its.length) continue;
        v.root.updateMatrix();
        for (const I of its) {
          _M.multiplyMatrices(v.root.matrix, I.chain);
          if (sameM(_M.elements, I.last)) continue;
          I.last.set(_M.elements);
          this._put(I.G, I.i, _M);
        }
      }
      if (gl) { const err = this._glDrain(gl); if (err) this._fail('erro de WebGL ' + err); }
      if (performance.now() - t0 > GUARD_MS) this._fail('quadro de ' + GUARD_MS + ' ms');
    } catch (err) {
      this._fail('erro ao montar', err);
    }
  }

  /** Lê e zera os erros de WebGL pendentes; devolve o último (0 = nenhum). */
  _glDrain(gl) {
    let last = 0;
    for (let i = 0; i < 8; i++) { const e = gl.getError(); if (e === gl.NO_ERROR) break; last = e; }
    return last;
  }

  /** Desliga tudo: as originais voltam e os grupos somem. */
  clear() {
    for (const v of [...this.items.keys()]) this._detach(v);
    for (const G of [...this.groups.values()]) this._drop(G);
    this.queue.clear();
  }
}
