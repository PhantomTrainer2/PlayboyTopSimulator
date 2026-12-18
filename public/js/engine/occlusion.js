// V9 (otimização): recorte por oclusão em software. Paredes (retângulos maciços entre as aberturas) e faces planas convexas de
// pisos/telhados são rasterizadas num buffer pequeno de profundidade, de forma CONSERVADORA: um pixel do buffer só conta como
// tapado se o quadrado inteiro está dentro do oclusor, e com a profundidade mais distante do oclusor naquele quadrado.
// Uma malha de objeto, porta ou janela só deixa de ser desenhada se TODOS os pixels do retângulo da caixa dela na tela estão
// tapados por algo mais perto que o ponto mais perto dela. Paredes e tokens NUNCA são recortados. Vale só para a câmera do jogo
// desenhando a cena do jogo (passe principal, g-buffer do AO, SSR, pré-passe da água); sombras, reflexos e retratos não usam.
// Nada é guardado entre quadros além de caches que se validam sozinhos: o buffer é refeito com o estado vivo da cena (e só é
// reaproveitado quando a câmera e todos os polígonos oclusores são exatamente os mesmos).
// Liga/desliga: Ajustes → Gráficos (engine.settings.occlusion) ou, na sessão, app.occlusion.off = true.
import * as THREE from 'three';
import { logLimited } from '../core/util.js';

const W = 256, H = 144, TW = W >> 3, TH = H >> 3, NEAR = 0.1;
const buf = new Float32Array(W * H), tmin = new Float32Array(TW * TH);
const KIND_OK = new Set(['prop', 'door', 'window']);
const MIDX = [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14];
const vp = new THREE.Matrix4(), frustum = new THREE.Frustum();
let m = vp.elements;
let INST = null;      // instância ativa: os ganchos de Mesh.prototype são de página, não de instância
let HOOKED = false;

// ------------------------------------------------------------------ lista de polígonos do mundo (pontos x,y,z)
const mkSet = () => ({ pp: new Float64Array(4096), pn: 0, pc: new Int32Array(512), cn: 0 });
let cur = mkSet(), prev = mkSet(), prevOk = false;
function reserve(S, n) {
  const need = (S.pn + n) * 3;
  if (need > S.pp.length) { const a = new Float64Array(Math.max(need, S.pp.length * 2)); a.set(S.pp); S.pp = a; }
  if (S.cn + 1 > S.pc.length) { const a = new Int32Array(S.pc.length * 2); a.set(S.pc); S.pc = a; }
  S.pc[S.cn++] = n; const o = S.pn * 3; S.pn += n; return o;
}
function sameSet(a, b) {
  if (a.pn !== b.pn || a.cn !== b.cn) return false;
  const n = a.pn * 3, x = a.pp, y = b.pp; for (let i = 0; i < n; i++) if (x[i] !== y[i]) return false;
  const c = a.cn, p = a.pc, q = b.pc; for (let i = 0; i < c; i++) if (p[i] !== q[i]) return false;
  return true;
}
/** retângulo local (x ao longo, y altura) da parede, levado ao mundo pela matriz da malha */
function pushQuad(S, e, xa, xb, ya, yb) {
  const o = reserve(S, 4), pp = S.pp;
  for (let i = 0; i < 4; i++) { const x = (i === 1 || i === 2) ? xb : xa, y = i >= 2 ? yb : ya; pp[o + i * 3] = e[0] * x + e[4] * y + e[12]; pp[o + i * 3 + 1] = e[1] * x + e[5] * y + e[13]; pp[o + i * 3 + 2] = e[2] * x + e[6] * y + e[14]; }
}

// ------------------------------------------------------------------ rasterização conservadora de um polígono convexo
const cx = new Float64Array(16), cy = new Float64Array(16), cw = new Float64Array(16), qx = new Float64Array(16), qy = new Float64Array(16), qw = new Float64Array(16);
const sx = new Float64Array(16), sy = new Float64Array(16), si = new Float64Array(16);
let rasterPx = 0;
function poly(pts, off, n) {
  let k = 0;
  for (let i = 0; i < n; i++) { const o = off + i * 3, x = pts[o], y = pts[o + 1], z = pts[o + 2]; cx[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; cy[i] = m[1] * x + m[5] * y + m[9] * z + m[13]; cw[i] = m[3] * x + m[7] * y + m[11] * z + m[15]; }
  // recorte pelo plano de perto (w >= NEAR)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = cw[i] - NEAR, b = cw[j] - NEAR;
    if (a >= 0) { qx[k] = cx[i]; qy[k] = cy[i]; qw[k] = cw[i]; k++; }
    if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); qx[k] = cx[i] + (cx[j] - cx[i]) * t; qy[k] = cy[i] + (cy[j] - cy[i]) * t; qw[k] = NEAR; k++; }
  }
  if (k < 3) return;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, area = 0;
  for (let i = 0; i < k; i++) { const w = qw[i]; sx[i] = (qx[i] / w * 0.5 + 0.5) * W; sy[i] = (qy[i] / w * 0.5 + 0.5) * H; si[i] = 1 / w; if (sx[i] < x0) x0 = sx[i]; if (sx[i] > x1) x1 = sx[i]; if (sy[i] < y0) y0 = sy[i]; if (sy[i] > y1) y1 = sy[i]; }
  for (let i = 0; i < k; i++) { const j = (i + 1) % k; area += sx[i] * sy[j] - sx[j] * sy[i]; }
  if (Math.abs(area) < 8 || x1 < 0 || y1 < 0 || x0 > W || y0 > H) return;
  const sg = area > 0 ? 1 : -1;
  // plano de 1/w na tela pelo maior triângulo do leque
  let bi = 1, ba = 0; for (let i = 1; i < k - 1; i++) { const a2 = Math.abs((sx[i] - sx[0]) * (sy[i + 1] - sy[0]) - (sx[i + 1] - sx[0]) * (sy[i] - sy[0])); if (a2 > ba) { ba = a2; bi = i; } }
  const ax = sx[bi] - sx[0], ay = sy[bi] - sy[0], bx = sx[bi + 1] - sx[0], by = sy[bi + 1] - sy[0], di = ax * by - bx * ay; if (Math.abs(di) < 1e-6) return;
  const ia = si[bi] - si[0], ib = si[bi + 1] - si[0];
  const pa = (ia * by - ib * ay) / di, pb = (ib * ax - ia * bx) / di, pc = si[0] - pa * sx[0] - pb * sy[0], half = 0.5 * (Math.abs(pa) + Math.abs(pb));
  const ry0 = Math.max(0, Math.floor(y0)), ry1 = Math.min(H - 1, Math.ceil(y1) - 1);
  for (let y = ry0; y <= ry1; y++) {
    const yc = y + 0.5; let lo = 0, hi = W - 1, ok = true;
    for (let i = 0; i < k && ok; i++) {
      const j = (i + 1) % k, A = (sy[i] - sy[j]) * sg, B = (sx[j] - sx[i]) * sg, C = (sx[i] * sy[j] - sx[j] * sy[i]) * sg, kk = 0.5 * (Math.abs(A) + Math.abs(B)) - B * yc - C;
      if (A > 1e-9) { const v = Math.ceil(kk / A - 0.5); if (v > lo) lo = v; } else if (A < -1e-9) { const v = Math.floor(kk / A - 0.5); if (v < hi) hi = v; } else if (kk > 0) ok = false;
    }
    if (!ok || lo > hi) continue;
    let i = y * W + lo; const dy = pb * yc + pc - half;
    for (let x = lo; x <= hi; x++, i++) { const d = pa * (x + 0.5) + dy; if (d > buf[i]) buf[i] = d; }
    rasterPx += hi - lo + 1;
  }
}
function rasterize(S) {
  buf.fill(0); rasterPx = 0;
  let o = 0; for (let i = 0; i < S.cn; i++) { const n = S.pc[i]; poly(S.pp, o * 3, n); o += n; }
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) { let mn = Infinity; for (let y = ty << 3; y < (ty << 3) + 8; y++) { let i = y * W + (tx << 3); for (let x = 0; x < 8; x++, i++) if (buf[i] < mn) mn = buf[i]; } tmin[ty * TW + tx] = mn; }
}

// ------------------------------------------------------------------ faces planas convexas de pisos/telhados (da geometria, 1× por geometria)
const FACES = new WeakMap();
function facesOf(g) {
  let f = FACES.get(g); if (f !== undefined) return f; f = [];
  const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : (pos ? pos.count : 0);
  if (pos && n / 3 <= 900) {
    const grp = new Map(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), t1 = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
      A.fromBufferAttribute(pos, ia); B.fromBufferAttribute(pos, ib); C.fromBufferAttribute(pos, ic);
      N.subVectors(B, A).cross(t1.subVectors(C, A)); const ar = N.length() / 2; if (ar < 1e-6) continue; N.normalize();
      const d = N.dot(A), key = Math.round(N.x * 500) + ',' + Math.round(N.y * 500) + ',' + Math.round(N.z * 500) + ',' + Math.round(d * 200);
      let q = grp.get(key); if (!q) grp.set(key, q = { n: N.clone(), pts: [], area: 0 }); q.pts.push(A.clone(), B.clone(), C.clone()); q.area += ar;
    }
    for (const q of grp.values()) {
      if (q.area < 0.5) continue;
      const u = Math.abs(q.n.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(q.n).normalize() : new THREE.Vector3(1, 0, 0).cross(q.n).normalize(), w = new THREE.Vector3().crossVectors(q.n, u);
      const p2 = q.pts.map(p => [p.dot(u), p.dot(w), p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lo = [], up = []; for (const p of p2) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 1e-9) lo.pop(); lo.push(p); }
      for (let i = p2.length - 1; i >= 0; i--) { const p = p2[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 1e-9) up.pop(); up.push(p); }
      const hull = lo.slice(0, -1).concat(up.slice(0, -1)); if (hull.length < 3 || hull.length > 12) continue;
      let ha = 0; for (let i = 0; i < hull.length; i++) { const a = hull[i], b = hull[(i + 1) % hull.length]; ha += a[0] * b[1] - b[0] * a[1]; } ha = Math.abs(ha) / 2;
      if (Math.abs(ha - q.area) > 0.002 * ha + 1e-4) continue; // a face tem buraco, sobreposição ou pedaços soltos: não serve
      const out = new Float64Array(hull.length * 3); hull.forEach((h, i) => { out[i * 3] = h[2].x; out[i * 3 + 1] = h[2].y; out[i * 3 + 2] = h[2].z; });
      f.push({ pts: out, n: hull.length, nx: q.n.x, ny: q.n.y, nz: q.n.z });
    }
  }
  FACES.set(g, f); return f;
}

// ------------------------------------------------------------------ material e malha
const solidMat = mt => mt && !Array.isArray(mt) && mt.visible !== false && !mt.transparent && mt.opacity >= 1 && mt.depthWrite !== false && mt.depthTest !== false && mt.colorWrite !== false && !(mt.alphaTest > 0) && !mt.userData?.xray && !mt.userData?.shadowOnly && !mt.wireframe;
const own = q => Object.prototype.hasOwnProperty.call(q, 'onBeforeCompile');
const unsafeMat = q => q.depthTest === false || own(q) || q.isShaderMaterial; // shader próprio pode deslocar vértices (vento, pano, raio-X): fica

export class Occlusion {
  constructor(engine, scenes, store) {
    this.engine = engine; this.scenes = scenes; this.store = store;
    this.off = false;
    this.adapt = true;           // V9: sem ganho (pouco a esconder), descansa REST quadros desenhando tudo — sempre correto, só não economiza
    this._rest = 0; this._was = false; this._cutF = 0; this._bF = 0; this._fno = -1;            // true: desligado na sessão (também é o que a proteção de erro faz)
    this.active = false;         // true só durante um render da cena do jogo com a câmera do jogo (fora das sombras)
    this.ver = 0;                // 1 por montagem (quadro ou câmera nova): invalida o resultado por malha
    this.epoch = 0;              // 1 por rasterização de verdade: invalida o que depende do conteúdo do buffer
    this.hiddenSet = null;       // QA: se for um Set, recebe as malhas recortadas
    this.timing = false;         // QA: mede o tempo dos testes por malha
    this.stats = {};
    this.resetStats();
    this._frame = -1; this._cam = null; this._key = new Float64Array(32);
    this._wallList = null; this._wallT = -1e9; this._wallN = -1; this._wallHash = NaN; this._ends = new Map();
    this._slabList = null; this._slabT = -1e9; this._slabN = -1;
    this._okIds = new Set(); this._draw = [];
    this._kind = new WeakMap();
    this.install();
  }

  get enabled() { return this.engine.settings?.occlusion !== false && !this.off; }

  resetStats() { this.stats = { oclusores: 0, px: 0, testadas: 0, cacheadas: 0, recortadas: 0, buildMs: 0, testMs: 0, quadros: 0, reaproveitados: 0 }; }

  _fail(err) { this.off = true; this.active = false; logLimited('error', '[occlusion] desligado nesta sessão', err); }

  // ---------------------------------------------------------------- ganchos
  install() {
    INST = this;
    if (!HOOKED) {
      HOOKED = true;
      const MP = THREE.Mesh.prototype, orig = MP.intersectsFrustum;
      MP.intersectsFrustum = function (fr) {
        if (!orig.call(this, fr)) return false;
        const I = INST; if (!I || !I.active) return true;
        if (this._occV === I.ver) return !this._occH;
        return !I._test(this);
      };
    }
    const R = this.engine.renderer;
    if (R.__occHooked) return; R.__occHooked = true;
    const r0 = R.render, E = this.engine;
    R.render = function (scene, cam) {
      const I = INST, prevA = I.active;
      if (I._fno !== E.frameNo) { // V9: 1× por quadro — o recorte pagou o próprio custo no último quadro ativo? (~0,008 ms por malha poupada x montagem + testes ≈ 2 × montagem)
        I._fno = E.frameNo;
        if (I._rest > 0) I._rest--;
        else if (I._was && I.adapt && I._cutF * 0.008 < 2 * I._bF) { I._rest = 30; I.stats.descansos = (I.stats.descansos || 0) + 1; }
        I._was = I._rest === 0; I._cutF = 0;
      }
      if (I._rest > 0 || !I.enabled || scene !== E.scene || cam !== E.camera) { I.active = false; try { return r0.apply(this, arguments); } finally { I.active = prevA; } }
      try { I._prepare(cam); } catch (err) { I._fail(err); return r0.apply(this, arguments); }
      I.active = true;
      try { return r0.apply(this, arguments); } finally { I.active = prevA; }
    };
    const sm0 = R.shadowMap.render;
    R.shadowMap.render = function () { const a = INST.active; INST.active = false; try { return sm0.apply(this, arguments); } finally { INST.active = a; } };
  }

  // ---------------------------------------------------------------- montagem do buffer para a câmera do quadro
  _prepare(cam) {
    const E = this.engine, key = this._key;
    if (cam.parent === null && cam.matrixWorldAutoUpdate) cam.updateMatrixWorld(); // câmera do quadro (não depender de outro gancho)
    const a = cam.matrixWorldInverse.elements, p = cam.projectionMatrix.elements;
    let camSame = this._cam === cam; for (let i = 0; i < 16 && camSame; i++) if (key[i] !== a[i] || key[16 + i] !== p[i]) camSame = false;
    if (camSame && this._frame === E.frameNo) return; // outro passe do mesmo quadro: mesmo buffer, mesmos resultados por malha
    const t0 = performance.now();
    this._frame = E.frameNo; this._cam = cam; for (let i = 0; i < 16; i++) { key[i] = a[i]; key[16 + i] = p[i]; }
    this.ver++;
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); m = vp.elements; frustum.setFromProjectionMatrix(vp);
    const S = cur; S.pn = 0; S.cn = 0;
    this._gatherWalls(cam, S);
    this._gatherSlabs(cam, S);
    if (camSame && prevOk && sameSet(S, prev)) this.stats.reaproveitados++; // câmera parada e oclusores iguais: o buffer continua valendo
    else { rasterize(S); this.epoch++; this.stats.px = rasterPx; const t = cur; cur = prev; prev = t; prevOk = true; }
    this._bF = performance.now() - t0;
    this.stats.oclusores = S.cn; this.stats.quadros++; this.stats.buildMs += this._bF;
  }

  // ---------------------------------------------------------------- paredes
  _walls() {
    const now = performance.now(), sc = this.scenes;
    if (this._wallList && now - this._wallT < 1000 && this._wallN === sc.views.size) return this._wallList;
    this._wallT = now; this._wallN = sc.views.size; const list = this._wallList = sc.viewsOf('wall');
    // assinatura das pontas: a vizinhança (canto em L ou T) só é refeita quando alguma parede mudou de lugar/tamanho
    let hs = list.length; for (const v of list) { const e = v.e; if (e?.a && e.b) hs += e.a[0] * 1.1 + e.a[1] * 1.3 + e.b[0] * 1.7 + e.b[1] * 1.9 + (e.thickness ?? 0.2) * 2.3 + (e.bottom || 0) * 2.9 + (e.height ?? 3) * 3.1; }
    if (hs === this._wallHash) return list;
    this._wallHash = hs;
    const segs = list.map(v => v.e).filter(e => e && e.a && e.b);
    const cell = 4, grid = new Map(), gk = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
    for (const e of segs) { const x0 = Math.floor(Math.min(e.a[0], e.b[0]) / cell), x1 = Math.floor(Math.max(e.a[0], e.b[0]) / cell), z0 = Math.floor(Math.min(e.a[1], e.b[1]) / cell), z1 = Math.floor(Math.max(e.a[1], e.b[1]) / cell); for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = x + ',' + z; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(e); } }
    this._ends.clear();
    // candidatos de vizinho por ponta; quem usa confere de novo no quadro (_ext)
    for (const e of segs) {
      const r = { a: null, b: null };
      for (const [p, k] of [[e.a, 'a'], [e.b, 'b']]) for (const w of grid.get(gk(p[0], p[1])) || []) if (w !== e && this._on(p, w, e)) (r[k] ||= []).push(w.id);
      this._ends.set(e.id, r);
    }
    return list;
  }

  /** o ponto p (ponta da parede e) está sobre a parede w, que cobre a altura de e e não tem abertura a menos de 0,35 m do canto */
  _on(p, w, e) {
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], l2 = dx * dx + dz * dz || 1, t = ((p[0] - w.a[0]) * dx + (p[1] - w.a[1]) * dz) / l2;
    if (t < -0.01 || t > 1.01) return false;
    const ex = w.a[0] + dx * t - p[0], ez = w.a[1] + dz * t - p[1]; if (ex * ex + ez * ez > 0.02 * 0.02) return false;
    const b0 = w.bottom || 0, b1 = b0 + (w.height ?? 3), c0 = e.bottom || 0, c1 = c0 + (e.height ?? 3);
    if (!(b0 <= c0 + 0.01 && b1 >= c1 - 0.01)) return false;
    const s = t * Math.sqrt(l2), ow = this.scenes.views.get(w.id)?.openings || [];
    return !ow.some(o => o.t0 - 0.35 < s && o.t1 + 0.35 > s && o.bottom < c1 && o.top > c0);
  }

  /** metade da espessura do vizinho mais grosso que AINDA agora é maciço nessa ponta e foi desenhado neste quadro (0 se nenhum) */
  _ext(e, p, ids) {
    if (!ids) return 0; let x = 0;
    for (const id of ids) {
      if (!this._okIds.has(id)) continue; const w = this.scenes.views.get(id)?.e; if (!w?.a || !w.b) continue;
      const h = (w.thickness ?? 0.2) / 2; if (h > x && this._on(p, w, e)) x = h;
    }
    return x;
  }

  _gatherWalls(cam, S) {
    const list = this._walls(), okIds = this._okIds, draw = this._draw; okIds.clear(); draw.length = 0;
    for (const v of list) {
      const me = v.mesh; if (!me || !v.e || v._state !== 'intact' || v._shake || v._lodHidden || v._shadowOnly || me.position.y !== 0 || !solidMat(me.material) || !this._drawn(me, cam)) continue;
      okIds.add(v.e.id); draw.push(v);
    }
    const cp = cam.matrixWorld.elements;
    for (const v of draw) {
      const g = v.mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      if (!frustum.intersectsObject(v.mesh)) continue;
      this._wallOcc(v, cp, S);
    }
  }

  _wallOcc(v, cp, S) {
    const e = v.e, me = v.mesh;
    const len = v._len || Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), t = Math.max(0.02, e.thickness ?? 0.2), b = e.bottom || 0, top = b + Math.max(0.05, e.height ?? 3), ext = t * 0.25;
    const mw = me.matrixWorld, el = mw.elements;
    // câmera dentro (ou quase) da caixa da parede: ela não tapa nada (a face de dentro não é desenhada)
    const ox = cp[12] - el[12], oy = cp[13] - el[13], oz = cp[14] - el[14];
    const lx = (ox * el[0] + oy * el[1] + oz * el[2]), lz = (ox * el[8] + oy * el[9] + oz * el[10]), ly = (ox * el[4] + oy * el[5] + oz * el[6]);
    if (Math.abs(lz) < t / 2 + 0.25 && lx > -len / 2 - 0.5 && lx < len / 2 + 0.5 && ly > b - 0.5 && ly < top + 0.5) return;
    const r = this._ends.get(e.id), op = v.openings || [];
    const xa = -len / 2 - Math.max(ext, r ? this._ext(e, e.a, r.a) : 0), xb = len / 2 + Math.max(ext, r ? this._ext(e, e.b, r.b) : 0);
    if (!op.length) { pushQuad(S, el, xa, xb, b, top); return; }
    // pilares (altura inteira) = complemento das aberturas
    const segsX = []; let c = xa;
    for (const o of op) { const o0 = o.t0 - len / 2, o1 = o.t1 - len / 2; if (o0 > c) segsX.push([c, o0]); c = Math.max(c, o1); }
    if (c < xb) segsX.push([c, xb]);
    for (const [p0, p1] of segsX) if (p1 - p0 > 0.01) pushQuad(S, el, p0, p1, b, top);
    // faixas acima/abaixo de cada abertura, invadindo os pilares vizinhos (sem costura), se não cobrirem outra abertura
    for (const o of op) {
      const o0 = o.t0 - len / 2, o1 = o.t1 - len / 2;
      const L = segsX.find(s => Math.abs(s[1] - o0) < 1e-3), Rr = segsX.find(s => Math.abs(s[0] - o1) < 1e-3);
      const x0 = L ? Math.max(L[0], o0 - 0.3) : o0, x1 = Rr ? Math.min(Rr[1], o1 + 0.3) : o1;
      for (const [y0, y1] of [[b, Math.min(o.bottom, top)], [Math.max(o.top, b), top]]) {
        if (y1 - y0 < 0.01) continue;
        if (op.some(q => q !== o && q.t0 - len / 2 < x1 && q.t1 - len / 2 > x0 && q.bottom < y1 && q.top > y0)) continue;
        pushQuad(S, el, x0, x1, y0, y1);
      }
    }
  }

  _drawn(o, cam) { // cadeia visível até a cena do jogo e na camada da câmera
    if (!o.layers.test(cam.layers)) return false;
    const sc = this.engine.scene; for (let p = o; p; p = p.parent) { if (!p.visible) return false; if (p === sc) return true; } return false;
  }

  // ---------------------------------------------------------------- pisos e telhados
  _slabs() {
    const now = performance.now(), sc = this.scenes;
    if (this._slabList && now - this._slabT < 1000 && this._slabN === sc.views.size) return this._slabList;
    this._slabT = now; this._slabN = sc.views.size;
    return (this._slabList = sc.viewsOf('prop').filter(v => v.e && (v.e.primitive === 'floor' || v.e.primitive === 'roof' || v.e.roof)));
  }

  _gatherSlabs(cam, S) {
    const cp = cam.matrixWorld.elements;
    for (const v of this._slabs()) {
      if (!v.e || !v.content || v._lodHidden || v._shadowOnly) continue;
      v.content.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !solidMat(o.material) || !this._drawn(o, cam)) return;
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        if (!frustum.intersectsObject(o)) return;
        this._slabOcc(o, cp, S);
      });
    }
  }

  _slabOcc(o, cp, S) {
    const mt = o.material, fs = facesOf(o.geometry); if (!fs.length) return;
    const e = o.matrixWorld.elements, det = o.matrixWorld.determinant() < 0 ? -1 : 1;
    for (const f of fs) {
      const off = reserve(S, f.n), PW = S.pp;
      for (let i = 0; i < f.n; i++) { const x = f.pts[i * 3], y = f.pts[i * 3 + 1], z = f.pts[i * 3 + 2]; PW[off + i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; PW[off + i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; PW[off + i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
      if (mt.side !== THREE.DoubleSide) {
        // normal no mundo pelos pontos transformados (espelhamento inverte o enrolamento e o three inverte a face da frente)
        const ax = PW[off + 3] - PW[off], ay = PW[off + 4] - PW[off + 1], az = PW[off + 5] - PW[off + 2], bx = PW[off + 6] - PW[off], by = PW[off + 7] - PW[off + 1], bz = PW[off + 8] - PW[off + 2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const gx = e[0] * f.nx + e[4] * f.ny + e[8] * f.nz, gy = e[1] * f.nx + e[5] * f.ny + e[9] * f.nz, gz = e[2] * f.nx + e[6] * f.ny + e[10] * f.nz;
        if (nx * gx + ny * gy + nz * gz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        if (det < 0) { nx = -nx; ny = -ny; nz = -nz; } // three: frontFaceCW com determinante negativo
        const s = nx * (cp[12] - PW[off]) + ny * (cp[13] - PW[off + 1]) + nz * (cp[14] - PW[off + 2]);
        if (mt.side === THREE.FrontSide ? s <= 1e-6 : s >= -1e-6) { S.pn -= f.n; S.cn--; } // de costas: não tapa (desfaz a reserva)
      }
    }
  }

  // ---------------------------------------------------------------- teste da caixa de uma malha
  _kindOf(o) {
    const c = this._kind.get(o); if (c && c.p === o.parent) return c.k;
    let k = 0, done = true; const ents = this.store.scene?.entities || {};
    for (let p = o; p; p = p.parent) { const id = p.userData?.entityId; if (id) { const e = ents[id]; if (e) k = KIND_OK.has(e.kind) ? 1 : 0; else done = false; break; } }
    if (done) this._kind.set(o, { k, p: o.parent });
    return k;
  }

  /** chamado pelo gancho de Mesh.intersectsFrustum: true = recortada (não desenhar) */
  _test(o) {
    let h = false;
    try {
      const t0 = this.timing ? performance.now() : 0;
      h = this._hidden(o);
      if (this.timing) this.stats.testMs += performance.now() - t0;
    } catch (err) { this._fail(err); h = false; }
    o._occV = this.ver; o._occH = h;
    if (h) { this._cutF++; this.stats.recortadas++; this.hiddenSet?.add(o); }
    return h;
  }

  _hidden(o) {
    if (!this._kindOf(o) || o.isSkinnedMesh || o.isInstancedMesh || o.isBatchedMesh || o.morphTargetInfluences) return false;
    const mt = o.material; if (Array.isArray(mt) ? mt.some(unsafeMat) : unsafeMat(mt)) return false;
    const g = o.geometry, pv = g.attributes.position?.version, e = o.matrixWorld.elements;
    // mesma matriz, mesma geometria e o mesmo buffer da última vez: o resultado é o mesmo (câmera parada)
    let M = o._occM;
    if (M && o._occE === this.epoch && o._occP === pv && o._occG === g) { let same = true; for (let i = 0; i < 12; i++) if (M[i] !== e[MIDX[i]]) { same = false; break; } if (same) { this.stats.cacheadas++; return o._occH; } }
    this.stats.testadas++;
    if (!g.boundingBox || g._occPV !== pv) { g.computeBoundingBox(); g._occPV = pv; } // geometria deformada na CPU: caixa refeita
    const r = this._boxHidden(g.boundingBox, e);
    if (!M) M = o._occM = new Float64Array(12);
    for (let i = 0; i < 12; i++) M[i] = e[MIDX[i]];
    o._occE = this.epoch; o._occP = pv; o._occG = g;
    return r;
  }

  _boxHidden(bb, e) {
    // caixa do mundo direto pelo centro e meia-extensão (|M|·e), com folga de 0,1 m
    const lx = (bb.min.x + bb.max.x) / 2, ly = (bb.min.y + bb.max.y) / 2, lz = (bb.min.z + bb.max.z) / 2, hx = (bb.max.x - bb.min.x) / 2, hy = (bb.max.y - bb.min.y) / 2, hz = (bb.max.z - bb.min.z) / 2;
    const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12], wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13], wz = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
    const ex = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz + 0.1, ey = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz + 0.1, ez = Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz + 0.1;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, iw = 0;
    for (let c = 0; c < 8; c++) {
      const x = c & 1 ? wx + ex : wx - ex, y = c & 2 ? wy + ey : wy - ey, z = c & 4 ? wz + ez : wz - ez;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w <= NEAR) return false;
      const px = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, py = ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5 + 0.5) * H;
      if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; if (1 / w > iw) iw = 1 / w;
    }
    const ix0 = Math.max(0, Math.floor(x0)), ix1 = Math.min(W - 1, Math.ceil(x1) - 1), iy0 = Math.max(0, Math.floor(y0)), iy1 = Math.min(H - 1, Math.ceil(y1) - 1);
    if (ix0 > ix1 || iy0 > iy1) return false;
    for (let ty = iy0 >> 3; ty <= iy1 >> 3; ty++) for (let tx = ix0 >> 3; tx <= ix1 >> 3; tx++) {
      const px0 = Math.max(ix0, tx << 3), px1 = Math.min(ix1, (tx << 3) + 7), py0 = Math.max(iy0, ty << 3), py1 = Math.min(iy1, (ty << 3) + 7);
      if (tmin[ty * TW + tx] > iw) continue; // bloco inteiro tapado mais perto
      for (let y = py0; y <= py1; y++) { let i = y * W + px0; for (let x = px0; x <= px1; x++, i++) if (!(buf[i] > iw)) return false; }
    }
    return true;
  }
}
