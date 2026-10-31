// Livros e papéis em 3D (V5, pedidos 68/89/90): livro fechado (objeto no mapa e no palco), livro aberto que vira
// as páginas (folha que se curva ao virar) e as notas (papel amassado, pergaminho que desenrola, cartas, bilhete,
// folha de caderno). Tudo local; texturas em canvas (paper.js). Cada construtor devolve dispose().
import * as THREE from 'three';
import { styleOf } from './model.js';
import { pageTexture, coverTexture, makeTexture, drawPage, drawSeal, pageSize } from './paper.js';

const W = 0.15, H = 0.22;        // página do livro (m)
const BW = W + 0.008, BH = H + 0.012, BT = 0.0035; // capa dura
const DZ = 0.00032;              // espessura de uma folha
const ALPHA = 0.13;              // abertura do "V" do livro aberto

function std(color, rough = 0.85, extra = {}) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra }); }

// ---------------------------------------------------------------- livro fechado
/** Livro fechado em pé (capa para +z). opts: { pages } — define a grossura. Devolve { object, dispose }. */
export function buildClosedBook(book, { pages = null } = {}) {
  const n = pages ?? book.pages?.length ?? 40;
  const T = Math.min(0.06, Math.max(0.012, 0.006 + Math.ceil(n / 2) * DZ));
  const g = new THREE.Group();
  const front = coverTexture(book, 'front', 512), back = coverTexture(book, 'back', 512), spine = coverTexture(book, 'spine', 512);
  const board = std(book.coverColor || '#6b1d24', 0.6);
  const mFront = std('#ffffff', 0.55, { map: front }), mBack = std('#ffffff', 0.55, { map: back }), mSpine = std('#ffffff', 0.55, { map: spine });
  const paper = std('#efe4c8', 0.95);
  const geos = [];
  const box = (w, h, d, mats, x, y, z) => { const geo = new THREE.BoxGeometry(w, h, d); geos.push(geo); const m = new THREE.Mesh(geo, mats); m.position.set(x, y, z); g.add(m); return m; };
  // +x, -x, +y, -y, +z, -z
  box(BW, BH, BT, [board, board, board, board, mFront, board], 0, 0, T / 2 - BT / 2);
  box(BW, BH, BT, [board, board, board, board, board, mBack], 0, 0, -T / 2 + BT / 2);
  box(BT, BH, T, [board, mSpine, board, board, board, board], -BW / 2 + BT / 2, 0, 0);
  box(W, H, T - BT * 2, paper, BT / 2 + 0.001, 0, 0);
  const mats = [board, mFront, mBack, mSpine, paper];
  return { object: g, thickness: T, dispose: () => { for (const m of mats) { m.map?.dispose(); m.dispose(); } for (const x of geos) x.dispose(); } };
}

// ---------------------------------------------------------------- folha que curva
function leafGeometry(n) {
  const pos = new THREE.BufferAttribute(new Float32Array((n + 1) * 2 * 3), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  const uvF = new Float32Array((n + 1) * 2 * 2), uvB = new Float32Array((n + 1) * 2 * 2);
  const idx = [];
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j < 2; j++) {
      const k = i * 2 + j;
      uvF[k * 2] = i / n; uvF[k * 2 + 1] = j === 0 ? 1 : 0;
      uvB[k * 2] = 1 - i / n; uvB[k * 2 + 1] = j === 0 ? 1 : 0;
    }
    if (i < n) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, b, d, c); }
  }
  const f = new THREE.BufferGeometry(), bk = new THREE.BufferGeometry();
  f.setAttribute('position', pos); f.setAttribute('uv', new THREE.BufferAttribute(uvF, 2)); f.setIndex(idx);
  bk.setAttribute('position', pos); bk.setAttribute('uv', new THREE.BufferAttribute(uvB, 2)); bk.setIndex(idx);
  return { front: f, back: bk, pos, n };
}
/**
 * Folha de largura 1 e altura 1 girada `phi` em volta da lombada (eixo y em x = 0), curvada por `bend`.
 * `twist` faz a borda de cima atrasar mais que a de baixo (a página é puxada pelo canto): a folha nunca fica de
 * perfil para a câmera no meio da virada.
 */
function bendLeaf(L, phi, bend, twist = 0) {
  const a = L.pos.array, n = L.n;
  for (let row = 0; row < 2; row++) {
    const b = bend * (row === 0 ? 1 + twist : 1 - twist);
    let x = 0, z = 0;
    for (let i = 0; i <= n; i++) {
      const k = i * 6 + row * 3;
      a[k] = x; a[k + 1] = row === 0 ? 0.5 : -0.5; a[k + 2] = z;
      if (i < n) { const u = (i + 0.5) / n; const th = phi + b * u * u; x += Math.cos(th) / n; z += Math.sin(th) / n; }
    }
  }
  L.pos.needsUpdate = true;
  L.front.computeVertexNormals();
  L.front.computeBoundingSphere();
  L.back.attributes.normal = L.front.attributes.normal;
  L.back.boundingSphere = L.front.boundingSphere;
}

// ---------------------------------------------------------------- livro aberto (leitor)
export class OpenBook {
  constructor(book, { onTurn = null, app = null } = {}) {
    this.book = book;
    this.app = app;
    this.onTurn = onTurn;
    const n = Math.max(1, book.pages?.length || 1);
    this.m = Math.ceil(n / 2); // folhas com páginas
    this.L = this.m + 2;       // + capa e contracapa
    this.t = 0;                // folhas viradas (0 = fechado mostrando a capa)
    this.turn = null;          // { leaf, dir, p }
    this.queue = 0;
    this.tex = new Map();      // chave → { tex, used }
    this.geos = [];
    this.mats = [];
    const g = this.object = new THREE.Group();
    this.inner = new THREE.Group();
    g.add(this.inner);
    this.board = this._mat(std(book.coverColor || '#6b1d24', 0.6));
    this.edge = this._mat(std('#efe4c8', 0.95));
    const boardGeo = this._geo(new THREE.BoxGeometry(BW, BH, BT));
    const blockGeo = this._geo(new THREE.BoxGeometry(1, 1, 1));
    const planeGeo = this._geo(new THREE.PlaneGeometry(1, 1));
    const half = sign => {
      const s = { group: new THREE.Group(), sign };
      s.group.rotation.y = sign > 0 ? -ALPHA : ALPHA;
      s.boardB = new THREE.Mesh(boardGeo, this.board); s.boardB.position.set(sign * BW / 2, 0, -BT / 2);
      s.block = new THREE.Mesh(blockGeo, this.edge);
      s.boardT = new THREE.Mesh(boardGeo, this.board);
      s.topMat = this._mat(std('#ffffff', 0.8, { map: this._blank() }));
      s.top = new THREE.Mesh(planeGeo, s.topMat);
      s.group.add(s.boardB, s.block, s.boardT, s.top);
      this.inner.add(s.group);
      return s;
    };
    this.right = half(1);
    this.left = half(-1);
    // folha que vira (frente e verso compartilham as posições)
    this.leaf = leafGeometry(24);
    this.geos.push(this.leaf.front, this.leaf.back);
    this.turnF = new THREE.Mesh(this.leaf.front, this._mat(std('#ffffff', 0.8, { map: this._blank(), side: THREE.FrontSide })));
    this.turnB = new THREE.Mesh(this.leaf.back, this._mat(std('#ffffff', 0.8, { map: this._blank(), side: THREE.BackSide })));
    this.turnG = new THREE.Group();
    this.turnG.add(this.turnF, this.turnB);
    this.turnG.visible = false;
    this.inner.add(this.turnG);
    this.offset = this._offsetFor(0);
    this.inner.position.x = this.offset;
    this.inner.rotation.x = -0.32; // inclinado como sobre a mesa: a folha que vira aparece (de frente ela ficaria de perfil)
    this._layout(0, 0);
  }

  _mat(m) { this.mats.push(m); return m; }
  _geo(g) { this.geos.push(g); return g; }
  _blank() {
    if (!this._blankTex) { this._blankTex = makeTexture(8, 8, cv => { const c = cv.getContext('2d'); c.fillStyle = '#efe4c8'; c.fillRect(0, 0, 8, 8); }); }
    return this._blankTex;
  }

  /** Textura de uma face: folha i, 'front' | 'back'. */
  _face(i, face) {
    const key = `${i}|${face}`;
    let rec = this.tex.get(key);
    if (!rec) {
      let tex;
      const last = this.L - 1;
      if (i === 0) tex = coverTexture(this.book, face === 'front' ? 'front' : 'inner');
      else if (i === last) tex = coverTexture(this.book, face === 'front' ? 'inner' : 'back');
      else {
        const p = (i - 1) * 2 + (face === 'front' ? 0 : 1);
        tex = p < (this.book.pages?.length || 0) ? pageTexture(this.book, p, face === 'front' ? 1 : -1) : this._emptyPage(face);
      }
      rec = { tex, used: 0 };
      this.tex.set(key, rec);
      this._gc();
    }
    rec.used = performance.now();
    return rec.tex;
  }
  _emptyPage(face) {
    const k = '_empty' + face;
    if (!this[k]) { const { w, h } = pageSize('book', 256); this[k] = makeTexture(w, h, cv => drawPage(cv, this.book, null, { side: face === 'front' ? 1 : -1 })); }
    return this[k];
  }
  _gc() {
    if (this.tex.size <= 12) return;
    const inUse = new Set([this.right.topMat.map, this.left.topMat.map, this.turnF.material.map, this.turnB.material.map]);
    const old = [...this.tex.entries()].filter(([, r]) => !inUse.has(r.tex)).sort((a, b) => a[1].used - b[1].used);
    for (const [k, r] of old.slice(0, this.tex.size - 10)) { r.tex.dispose(); this.tex.delete(k); }
  }
  _isCover(i) { return i === 0 || i === this.L - 1; }
  _offsetFor(t) { return t <= 0 ? -BW / 2 * Math.cos(ALPHA) : t >= this.L ? BW / 2 * Math.cos(ALPHA) : 0; }

  /** Arruma as duas pilhas: direita como se `rt` folhas estivessem viradas, esquerda com `lt`. */
  _layout(rt, lt) {
    const L = this.L, m = this.m;
    // direita: folhas de página ainda não viradas, capa dura de trás embaixo, capa da frente em cima (fechado)
    {
      const s = this.right;
      const on = rt <= L - 1;
      s.group.visible = on;
      if (on) {
        const pagesR = Math.max(0, m - Math.max(1, rt) + 1);
        const th = pagesR * DZ;
        s.block.visible = th > 0;
        s.block.scale.set(W, H, Math.max(1e-4, th)); s.block.position.set(W / 2 + 0.002, 0, th / 2);
        s.boardB.visible = true;
        s.boardT.visible = rt === 0;
        s.boardT.position.set(BW / 2, 0, th + BT / 2);
        const cover = this._isCover(rt);
        const z = th + (rt === 0 ? BT : 0) + 0.0005;
        s.top.scale.set(cover ? BW : W, cover ? BH : H, 1);
        s.top.position.set((cover ? BW : W) / 2 + (cover ? 0 : 0.002), 0, z);
        s.topMat.map = this._face(rt, 'front');
        s.topZ = z;
      }
    }
    // esquerda: folhas já viradas (mostra o verso da última)
    {
      const s = this.left;
      const on = lt >= 1;
      s.group.visible = on;
      if (on) {
        const pagesL = Math.max(0, Math.min(lt - 1, m));
        const th = pagesL * DZ;
        s.block.visible = th > 0;
        s.block.scale.set(W, H, Math.max(1e-4, th)); s.block.position.set(-W / 2 - 0.002, 0, th / 2);
        s.boardB.visible = true;
        s.boardT.visible = lt === L;
        s.boardT.position.set(-BW / 2, 0, th + BT / 2);
        const i = lt - 1;
        const cover = this._isCover(i);
        const z = th + (lt === L ? BT : 0) + 0.0005;
        s.top.scale.set(cover ? BW : W, cover ? BH : H, 1);
        s.top.position.set(-(cover ? BW : W) / 2 - (cover ? 0 : 0.002), 0, z);
        s.topMat.map = this._face(i, 'back');
        s.topZ = z;
      }
    }
    this._gc();
  }

  get atStart() { return this.t <= 0 && !this.turn; }
  get atEnd() { return this.t >= this.L && !this.turn; }
  /** Páginas visíveis agora: { left, right } (índices de página, -1 = capa/guarda). */
  visiblePages() {
    const L = this.L, t = this.t;
    const pageOf = (i, face) => (i <= 0 || i >= L - 1 ? -1 : (i - 1) * 2 + (face === 'front' ? 0 : 1));
    return { left: t >= 1 ? pageOf(t - 1, 'back') : null, right: t <= L - 1 ? pageOf(t, 'front') : null };
  }
  label() {
    const t = this.t, L = this.L, n = this.book.pages?.length || 0;
    if (t <= 0) return 'Capa';
    if (t >= L) return 'Contracapa';
    const v = this.visiblePages();
    const ps = [v.left, v.right].filter(x => x != null && x >= 0 && x < n).map(x => x + 1);
    return ps.length ? `Página${ps.length > 1 ? 's' : ''} ${ps.join('–')} de ${n}` : (t === 1 ? 'Primeira página' : 'Fim');
  }

  next() { if (this.turn) { this.queue = Math.min(3, this.queue + 1); return true; } if (this.t >= this.L) return false; this._start(1); return true; }
  prev() { if (this.turn) { this.queue = Math.max(-3, this.queue - 1); return true; } if (this.t <= 0) return false; this._start(-1); return true; }
  goto(t) { this.turn = null; this.queue = 0; this.t = Math.max(0, Math.min(this.L, t)); this.turnG.visible = false; this._layout(this.t, this.t); this.offset = this._offsetFor(this.t); this.onTurn?.(this); }

  _start(dir) {
    const leaf = dir > 0 ? this.t : this.t - 1;
    this.turn = { leaf, dir, p: 0 };
    if (dir > 0) this._layout(this.t + 1, this.t); else this._layout(this.t, this.t - 1);
    const cover = this._isCover(leaf);
    this.turnF.material.map = this._face(leaf, 'front');
    this.turnB.material.map = this._face(leaf, 'back');
    const w = cover ? BW : W, hh = cover ? BH : H;
    this.turnG.scale.set(w, hh, w);
    this.turnG.position.set(0, 0, Math.max(this.right.topZ || 0, this.left.topZ || 0) + 0.002);
    this.turnG.visible = true;
    this._bend(dir > 0 ? 0 : 1, cover, dir);
    this.offsetTarget = this._offsetFor(this.t + dir);
    playPageSound(this.app);
  }
  _bend(p, cover, dir = 1) {
    // ângulo da folha: ALPHA (aberta à direita, borda para a câmera) → π − ALPHA (à esquerda); passa "em pé" (+z)
    const phi = ALPHA + (Math.PI - 2 * ALPHA) * p;
    const sp = Math.sin(p * Math.PI) * (dir > 0 ? 1 : -1); // a ponta atrasa em relação ao sentido da virada
    const bend = cover ? -0.08 * sp : -1.3 * sp;
    bendLeaf(this.leaf, phi, bend, cover ? 0 : 0.55);
  }

  update(dt) {
    const tr = this.turn;
    if (tr) {
      tr.p = Math.min(1, tr.p + dt / (this.queue ? 0.32 : 0.62) * (this.speed ?? 1)); // speed: câmera lenta (testes)
      const e = tr.p * tr.p * (3 - 2 * tr.p);
      this._bend(tr.dir > 0 ? e : 1 - e, this._isCover(tr.leaf), tr.dir);
      if (tr.p >= 1) {
        this.t += tr.dir;
        this.turn = null;
        this.turnG.visible = false;
        this._layout(this.t, this.t);
        this.onTurn?.(this);
        if (this.queue > 0) { this.queue--; this.next(); } else if (this.queue < 0) { this.queue++; this.prev(); }
      }
    }
    const target = this.turn ? this.offsetTarget : this._offsetFor(this.t);
    this.offset += (target - this.offset) * Math.min(1, dt * 6);
    this.inner.position.x = this.offset;
  }

  dispose() {
    for (const r of this.tex.values()) r.tex.dispose();
    this._blankTex?.dispose(); this._emptyfront?.dispose(); this._emptyback?.dispose();
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
  }
}

// ---------------------------------------------------------------- som de página (sintetizado)
let pageBuf = null;
export function playPageSound(app) {
  const a = app?.audio;
  const ctx = a?.ctx;
  if (!ctx || ctx.state !== 'running') return;
  try {
    if (!pageBuf) {
      const len = Math.round(ctx.sampleRate * 0.32);
      pageBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = pageBuf.getChannelData(0);
      let s = 1;
      for (let i = 0; i < len; i++) { s = (s * 16807) % 2147483647; const t = i / len; d[i] = ((s / 2147483647) * 2 - 1) * Math.sin(Math.PI * t) ** 1.5 * (0.6 + 0.4 * Math.sin(t * 40)); }
    }
    const src = ctx.createBufferSource(); src.buffer = pageBuf; src.playbackRate.value = 0.85 + Math.random() * 0.3;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.7;
    const g = ctx.createGain(); g.gain.value = 0.22;
    src.connect(bp); bp.connect(g); g.connect(a.buses?.effects || a.master || ctx.destination);
    src.start();
  } catch { }
}

// ---------------------------------------------------------------- notas
/** Ruído suave determinístico (para o papel amassado). */
function noise2(seed) {
  const r = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  const sm = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const a = r(xi, yi), b = r(xi + 1, yi), c = r(xi, yi + 1), d = r(xi + 1, yi + 1);
    return a + (b - a) * sm(xf) + (c - a) * sm(yf) + (a - b - c + d) * sm(xf) * sm(yf);
  };
}

/**
 * Nota em 3D. Devolve { object, update(dt), flip(), dispose, hasBack }. O pergaminho desenrola ao abrir;
 * o papel amassado tem vincos de verdade (vértices deslocados).
 */
export function buildNote(book, app = null) {
  const s = styleOf(book.style);
  const w = s.w, h = s.h;
  const geos = [], mats = [], texs = [];
  const g = new THREE.Group();
  const size = pageSize(book.style, 1024);
  const front = makeTexture(size.w, size.h, (cv, img, first) => drawPage(cv, book, book.pages?.[0], { index: 0, img, loading: first }), book.pages?.[0]?.img || null);
  const hasBack = !!(book.pages?.[1] && (book.pages[1].text?.trim() || book.pages[1].img));
  const back = makeTexture(hasBack ? size.w : 256, hasBack ? size.h : Math.round(256 * size.h / size.w), (cv, img, first) => drawPage(cv, book, hasBack ? book.pages[1] : null, { index: 1, img, loading: first }), hasBack ? book.pages[1]?.img || null : null);
  texs.push(front, back);
  const rough = book.style === 'letter-modern' ? 0.7 : 0.92;
  const mF = std('#ffffff', rough, { map: front, side: THREE.FrontSide });
  const mB = std('#ffffff', rough, { map: back, side: THREE.BackSide });
  mats.push(mF, mB);
  let sheet = null, upd = null;
  // folha: grade de vértices (curvatura, amassado)
  const sx = book.style === 'crumpled' ? 48 : 16, sy = book.style === 'crumpled' ? Math.round(48 * h / w) : 8;
  const geo = new THREE.PlaneGeometry(w, h, sx, sy);
  const pos = geo.attributes.position;
  const n2 = noise2((book.id || 'x').length * 13.7);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    let z = 0;
    if (book.style === 'crumpled') {
      const u = x / w, v = y / h;
      z = (n2(u * 4, v * 4) - 0.5) * 0.018 + (n2(u * 9 + 3, v * 9) - 0.5) * 0.006;
      for (const [ax, ay, k] of [[0.8, 0.6, 7], [-0.5, 0.9, 5], [0.95, -0.3, 9]]) z += Math.abs(Math.sin((u * ax + v * ay) * k + 1.3)) * 0.004 - 0.002;
    } else if (book.style === 'letter-modern') {
      const v = (y / h) + 0.5; // dobras em três
      z = Math.abs(((v * 3) % 1) - 0.5) * 0.006;
    } else if (book.style === 'ticket' || book.style === 'notebook') {
      z = Math.pow(x / w, 2) * 0.012; // leve curvatura
    } else if (book.style === 'letter-medieval') {
      z = Math.pow(x / w, 2) * 0.012;
    }
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  const geoB = geo.clone();
  const uvB = geoB.attributes.uv;
  for (let i = 0; i < uvB.count; i++) uvB.setX(i, 1 - uvB.getX(i));
  geos.push(geo, geoB);
  sheet = new THREE.Group();
  sheet.add(new THREE.Mesh(geo, mF), new THREE.Mesh(geoB, mB));
  g.add(sheet);

  if (book.style === 'letter-medieval') { // lacre em relevo
    const sg = new THREE.CylinderGeometry(w * 0.075, w * 0.08, 0.004, 28);
    geos.push(sg);
    const sm = std(book.seal || '#9a1b1b', 0.35, { metalness: 0.05 });
    // tampa com o desenho do lacre (mesmo do papel), lados de cera lisa
    const capTex = makeTexture(128, 128, cv => { const c = cv.getContext('2d'); c.fillStyle = book.seal || '#9a1b1b'; c.fillRect(0, 0, 128, 128); drawSeal(c, 64, 64, 58, book.seal || '#9a1b1b'); });
    texs.push(capTex);
    const capM = std('#ffffff', 0.35, { map: capTex });
    mats.push(sm, capM);
    const seal = new THREE.Mesh(sg, [sm, capM, sm]);
    seal.rotation.x = Math.PI / 2;
    seal.position.set(0, -h / 2 + h * 0.1, 0.004);
    g.add(seal);
  }

  if (book.style === 'scroll') {
    // pergaminho: bastões de madeira em cima e embaixo; o de baixo desce enquanto o papel desenrola
    const wood = std('#5a3a1e', 0.55); mats.push(wood);
    const knob = std('#c9a227', 0.35, { metalness: 0.6 }); mats.push(knob);
    const rodG = new THREE.CylinderGeometry(0.008, 0.008, w + 0.03, 16); geos.push(rodG);
    const knobG = new THREE.SphereGeometry(0.011, 12, 8); geos.push(knobG);
    const rollG = new THREE.CylinderGeometry(1, 1, w * 0.98, 24, 1, true); geos.push(rollG);
    const rollM = std('#e0c690', 0.9, { side: THREE.DoubleSide }); mats.push(rollM);
    const rod = () => { const r = new THREE.Group(); const c = new THREE.Mesh(rodG, wood); c.rotation.z = Math.PI / 2; r.add(c); for (const sx2 of [-1, 1]) { const k = new THREE.Mesh(knobG, knob); k.position.x = sx2 * (w / 2 + 0.017); r.add(k); } return r; };
    const top = rod(); top.position.set(0, h / 2, 0.004); g.add(top);
    const bottom = rod(); g.add(bottom);
    const roll = new THREE.Mesh(rollG, rollM); roll.rotation.z = Math.PI / 2; g.add(roll);
    let p = 0;
    front.repeat.set(1, 0.001); back.repeat.set(1, 0.001);
    upd = dt => {
      if (p >= 1) return;
      p = Math.min(1, p + dt / 1.3);
      const e = 1 - Math.pow(1 - p, 3);
      const vis = Math.max(0.001, e);
      sheet.scale.y = vis;
      sheet.position.y = h / 2 - (h * vis) / 2;
      // revela de cima para baixo sem esticar o texto
      for (const t of [front, back]) { t.repeat.y = vis; t.offset.y = 1 - vis; }
      const rr = 0.012 + (1 - e) * 0.03;
      roll.scale.set(rr, 1, rr);
      roll.position.set(0, h / 2 - h * vis - rr * 0.6, 0.004 + rr * 0.3);
      bottom.position.set(0, h / 2 - h * vis - rr * 0.6, 0.004 + rr * 0.3);
      roll.visible = e < 0.995;
    };
    upd(0);
  }

  g.userData.fitSize = new THREE.Vector3(w * 1.12 + (book.style === 'scroll' ? 0.05 : 0), h * 1.08, 0.06); // enquadra a folha inteira (o rolo começa enrolado)
  // virar a nota (frente/verso)
  let flipT = null;
  const flip = () => { flipT = { from: g.rotation.y, to: g.rotation.y + Math.PI, p: 0 }; if (app) playPageSound(app); };
  const update = dt => {
    upd?.(dt);
    if (flipT) { flipT.p = Math.min(1, flipT.p + dt / 0.5); const e = flipT.p * flipT.p * (3 - 2 * flipT.p); g.rotation.y = flipT.from + (flipT.to - flipT.from) * e; if (flipT.p >= 1) flipT = null; }
  };
  return { object: g, update, flip, hasBack, dispose: () => { for (const t of texs) t.dispose(); for (const m of mats) m.dispose(); for (const x of geos) x.dispose(); } };
}

// ---------------------------------------------------------------- objeto no mapa ("vtt:book")
/** Livro/papel largado no chão: livro deitado, papel dobrado, rolo de pergaminho ou envelope. params: { style, cover, color, title } */
export function buildMapBook(params = {}) {
  const style = params.style || 'book';
  const fake = { id: 'map:' + (params.title || ''), title: params.title || '', coverColor: params.color || '#6b1d24', cover: params.cover || null, style, paper: 'cream', font: 'serif' };
  const g = new THREE.Group();
  if (style === 'book') {
    const b = buildClosedBook(fake, { pages: 120 });
    b.object.rotation.x = -Math.PI / 2;
    b.object.position.y = b.thickness / 2;
    g.add(b.object);
    return { object: g, dispose: b.dispose };
  }
  const geos = [], mats = [], texs = [];
  if (style === 'scroll') {
    const pg = new THREE.CylinderGeometry(0.022, 0.022, 0.26, 16); geos.push(pg);
    const pm = std('#e0c690', 0.9); mats.push(pm);
    const roll = new THREE.Mesh(pg, pm); roll.rotation.z = Math.PI / 2; roll.position.y = 0.022; g.add(roll);
    const rg = new THREE.TorusGeometry(0.0235, 0.004, 6, 20); geos.push(rg);
    const rm = std('#8a1c1c', 0.6); mats.push(rm);
    const ribbon = new THREE.Mesh(rg, rm); ribbon.rotation.y = Math.PI / 2; ribbon.position.y = 0.022; g.add(ribbon);
  } else {
    const s = styleOf(style);
    const tex = makeTexture(256, Math.round(256 * s.h / s.w), cv => drawPage(cv, { ...fake, paper: style === 'letter-medieval' ? 'aged' : 'white', style }, { text: '' }, {}));
    texs.push(tex);
    const pm = std('#ffffff', 0.9, { map: tex }); mats.push(pm);
    const pg = new THREE.PlaneGeometry(s.w, s.h, 4, 1);
    const p = pg.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) < 1e-6 ? 0.012 : 0); // dobrado ao meio
    pg.computeVertexNormals();
    geos.push(pg);
    const m = new THREE.Mesh(pg, pm); m.rotation.x = -Math.PI / 2; m.position.y = 0.002; g.add(m);
    if (style === 'letter-medieval') {
      const sg = new THREE.CylinderGeometry(0.016, 0.017, 0.004, 20); geos.push(sg);
      const sm = std('#9a1b1b', 0.35); mats.push(sm);
      const seal = new THREE.Mesh(sg, sm); seal.position.set(0, 0.016, -s.h * 0.3); g.add(seal);
    }
  }
  return { object: g, dispose: () => { for (const t of texs) t.dispose(); for (const m of mats) m.dispose(); for (const x of geos) x.dispose(); } };
}
