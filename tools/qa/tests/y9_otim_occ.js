// V9 (otimização) — PROTÓTIPO de recorte por oclusão em software (injetado pelo teste; não é código do jogo).
// Paredes (retângulos maciços entre as aberturas) e faces planas convexas de pisos/telhados são rasterizadas num buffer
// pequeno de profundidade, de forma CONSERVADORA: um pixel do buffer só conta como tapado se o quadrado inteiro está dentro
// do oclusor, e com a profundidade mais distante do oclusor naquele quadrado. Uma malha (objeto, porta, janela) só deixa de ser
// desenhada se TODOS os pixels do retângulo da caixa dela na tela estão tapados por algo mais perto que o ponto mais perto
// dela. Vale só para a câmera do jogo desenhando a cena do jogo (passe principal, g-buffer do AO, SSR, pré-passe da água);
// as sombras nunca usam o recorte. Liga/desliga em window.__occ.on.
(function () {
  const app = window.vtt, E = app.engine, R = E.renderer, S = app.scenes;
  if (window.__occ) return;
  const T = window.__THREE;
  const W = 256, H = 144, buf = new Float32Array(W * H), TW = W >> 3, TH = H >> 3, tmin = new Float32Array(TW * TH);
  const O = window.__occ = { on: false, walls: true, slabs: true, toks: false, wallsCull: true, ver: 0, active: false, st: { occ: 0, tested: 0, hidden: 0, buildMs: 0, frames: 0, testMs: 0 }, hiddenSet: null, W, H, buf };
  const KIND_OK = new Set(['prop', 'door', 'window']);
  const vp = new T.Matrix4(); let m = vp.elements;
  const keyArr = new Float64Array(32); let keyF = -1;
  const NEAR = 0.1;
  // ---------------------------------------------------------------- rasterização conservadora de um polígono convexo (mundo)
  const cx = new Float64Array(16), cy = new Float64Array(16), cw = new Float64Array(16), qx = new Float64Array(16), qy = new Float64Array(16), qw = new Float64Array(16);
  const sx = new Float64Array(16), sy = new Float64Array(16), si = new Float64Array(16);
  function poly(pts, n) { // pts: Float64Array [x,y,z,...] mundo
    let k = 0;
    for (let i = 0; i < n; i++) { const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2]; cx[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; cy[i] = m[1] * x + m[5] * y + m[9] * z + m[13]; cw[i] = m[3] * x + m[7] * y + m[11] * z + m[15]; }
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
      O.st.px += hi - lo + 1;
    }
    O.st.occ++;
  }
  // ---------------------------------------------------------------- paredes: retângulos maciços (local: x ao longo, y altura)
  const P4 = new Float64Array(12), v3 = new T.Vector3();
  function quad(mw, xa, xb, ya, yb) {
    const e = mw.elements, c = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]];
    for (let i = 0; i < 4; i++) { const x = c[i][0], y = c[i][1]; P4[i * 3] = e[0] * x + e[4] * y + e[12]; P4[i * 3 + 1] = e[1] * x + e[5] * y + e[13]; P4[i * 3 + 2] = e[2] * x + e[6] * y + e[14]; }
    poly(P4, 4);
  }
  const drawnChain = (o, cam) => { if (!o.layers.test(cam.layers)) return false; for (let p = o; p; p = p.parent) { if (!p.visible) return false; if (p === E.scene) return true; } return false; };
  const solidMat = mt => mt && !Array.isArray(mt) && mt.visible !== false && !mt.transparent && mt.opacity >= 1 && mt.depthWrite !== false && mt.depthTest !== false && mt.colorWrite !== false && !(mt.alphaTest > 0) && !mt.userData?.xray && !mt.userData?.shadowOnly && !mt.wireframe;
  let wallList = null, wallT = -1e9, wallN = -1;
  const ends = new Map(); // id -> { ea, eb } extensão segura nas pontas (metade da espessura do vizinho)
  function walls() {
    const now = performance.now();
    if (wallList && now - wallT < 2000 && wallN === S.views.size) return wallList;
    wallT = now; wallN = S.views.size; wallList = S.viewsOf('wall');
    // pontas encostadas em outra parede (canto em L ou T): a faixa até metade da espessura do vizinho é maciça
    const segs = wallList.map(v => v.e).filter(e => e && e.a && e.b);
    const cell = 4, grid = new Map(); const gk = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
    for (const e of segs) { const x0 = Math.floor(Math.min(e.a[0], e.b[0]) / cell), x1 = Math.floor(Math.max(e.a[0], e.b[0]) / cell), z0 = Math.floor(Math.min(e.a[1], e.b[1]) / cell), z1 = Math.floor(Math.max(e.a[1], e.b[1]) / cell); for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = x + ',' + z; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(e); } }
    const on = (p, w, e) => { const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], l2 = dx * dx + dz * dz || 1, t = ((p[0] - w.a[0]) * dx + (p[1] - w.a[1]) * dz) / l2; if (t < -0.01 || t > 1.01) return false; const ex = w.a[0] + dx * t - p[0], ez = w.a[1] + dz * t - p[1]; if (ex * ex + ez * ez > 0.02 * 0.02) return false; const b0 = w.bottom || 0, b1 = b0 + (w.height ?? 3), c0 = e.bottom || 0, c1 = c0 + (e.height ?? 3); if (!(b0 <= c0 + 0.01 && b1 >= c1 - 0.01)) return false; const s = t * Math.sqrt(l2), ow = S.views.get(w.id)?.openings || []; return !ow.some(o => o.t0 - 0.35 < s && o.t1 + 0.35 > s && o.bottom < c1 && o.top > c0); }; // o vizinho não pode ter abertura no canto
    ends.clear();
    for (const e of segs) { const r = { ea: 0, eb: 0, na: null, nb: null }; for (const [p, k] of [[e.a, 'a'], [e.b, 'b']]) for (const w of grid.get(gk(p[0], p[1])) || []) if (w !== e && on(p, w, e)) { const x = (w.thickness ?? 0.2) / 2; if (x > r['e' + k]) { r['e' + k] = x; r['n' + k] = w.id; } } ends.set(e.id, r); }
    return wallList;
  }
  function wallOcc(v, cam, cp, okIds) {
    const e = v.e, me = v.mesh; if (!me) return;
    const len = v._len || Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), t = Math.max(0.02, e.thickness ?? 0.2), b = e.bottom || 0, top = b + Math.max(0.05, e.height ?? 3), ext = t * 0.25;
    const mw = me.matrixWorld;
    // câmera dentro (ou quase) da caixa da parede: ela não tapa nada (a face de dentro não é desenhada)
    const el = mw.elements, ox = cp.x - el[12], oy = cp.y - el[13], oz = cp.z - el[14];
    const lx = (ox * el[0] + oy * el[1] + oz * el[2]), lz = (ox * el[8] + oy * el[9] + oz * el[10]), ly = (ox * el[4] + oy * el[5] + oz * el[6]);
    if (Math.abs(lz) < t / 2 + 0.25 && lx > -len / 2 - 0.5 && lx < len / 2 + 0.5 && ly > b - 0.5 && ly < top + 0.5) return;
    const r = ends.get(e.id) || { ea: 0, eb: 0 };
    const xa = -len / 2 - Math.max(ext, r.na && okIds.has(r.na) ? r.ea : 0), xb = len / 2 + Math.max(ext, r.nb && okIds.has(r.nb) ? r.eb : 0);
    const op = v.openings || [];
    if (!op.length) { quad(mw, xa, xb, b, top); return; }
    // pilares (altura inteira) = complemento das aberturas
    const segsX = []; let cur = xa;
    for (const o of op) { const o0 = o.t0 - len / 2, o1 = o.t1 - len / 2; if (o0 > cur) segsX.push([cur, o0]); cur = Math.max(cur, o1); }
    if (cur < xb) segsX.push([cur, xb]);
    for (const [p0, p1] of segsX) if (p1 - p0 > 0.01) quad(mw, p0, p1, b, top);
    // faixas acima/abaixo de cada abertura, invadindo os pilares vizinhos (sem costura), se não cobrirem outra abertura
    for (const o of op) {
      const o0 = o.t0 - len / 2, o1 = o.t1 - len / 2;
      const L = segsX.find(s => Math.abs(s[1] - o0) < 1e-3), Rr = segsX.find(s => Math.abs(s[0] - o1) < 1e-3);
      const x0 = L ? Math.max(L[0], o0 - 0.3) : o0, x1 = Rr ? Math.min(Rr[1], o1 + 0.3) : o1;
      for (const [y0, y1] of [[b, Math.min(o.bottom, top)], [Math.max(o.top, b), top]]) {
        if (y1 - y0 < 0.01) continue;
        if (op.some(q => q !== o && q.t0 - len / 2 < x1 && q.t1 - len / 2 > x0 && q.bottom < y1 && q.top > y0)) continue;
        quad(mw, x0, x1, y0, y1);
      }
    }
  }
  // ---------------------------------------------------------------- faces planas convexas de pisos/telhados (da geometria)
  const FACES = new WeakMap();
  function facesOf(g) {
    let f = FACES.get(g); if (f !== undefined) return f; f = [];
    const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count;
    if (pos && n / 3 <= 900) {
      const grp = new Map(), A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3(), N = new T.Vector3(), t1 = new T.Vector3();
      for (let i = 0; i < n; i += 3) {
        const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
        A.fromBufferAttribute(pos, ia); B.fromBufferAttribute(pos, ib); C.fromBufferAttribute(pos, ic);
        N.subVectors(B, A).cross(t1.subVectors(C, A)); const ar = N.length() / 2; if (ar < 1e-6) continue; N.normalize();
        const d = N.dot(A), key = Math.round(N.x * 500) + ',' + Math.round(N.y * 500) + ',' + Math.round(N.z * 500) + ',' + Math.round(d * 200);
        let q = grp.get(key); if (!q) grp.set(key, q = { n: N.clone(), pts: [], area: 0 }); q.pts.push(A.clone(), B.clone(), C.clone()); q.area += ar;
      }
      for (const q of grp.values()) {
        if (q.area < 0.5) continue;
        const u = Math.abs(q.n.y) < 0.9 ? new T.Vector3(0, 1, 0).cross(q.n).normalize() : new T.Vector3(1, 0, 0).cross(q.n).normalize(), w = new T.Vector3().crossVectors(q.n, u);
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
  const PW = new Float64Array(36);
  function slabOcc(o, cp) {
    const mt = o.material, fs = facesOf(o.geometry); if (!fs.length) return;
    const e = o.matrixWorld.elements, det = o.matrixWorld.determinant() < 0 ? -1 : 1;
    for (const f of fs) {
      for (let i = 0; i < f.n; i++) { const x = f.pts[i * 3], y = f.pts[i * 3 + 1], z = f.pts[i * 3 + 2]; PW[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; PW[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; PW[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
      if (mt.side !== T.DoubleSide) {
        // normal no mundo pelos pontos transformados (espelhamento inverte o enrolamento e o three inverte a face da frente)
        const ax = PW[3] - PW[0], ay = PW[4] - PW[1], az = PW[5] - PW[2], bx = PW[6] - PW[0], by = PW[7] - PW[1], bz = PW[8] - PW[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        // sinal: a normal da face (geometria) transformada aponta como nx,ny,nz? usa a normal da geometria para orientar
        const gx = e[0] * f.nx + e[4] * f.ny + e[8] * f.nz, gy = e[1] * f.nx + e[5] * f.ny + e[9] * f.nz, gz = e[2] * f.nx + e[6] * f.ny + e[10] * f.nz;
        if (nx * gx + ny * gy + nz * gz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        if (det < 0) { nx = -nx; ny = -ny; nz = -nz; } // three: frontFaceCW com determinante negativo
        const s = nx * (cp.x - PW[0]) + ny * (cp.y - PW[1]) + nz * (cp.z - PW[2]);
        if (mt.side === T.FrontSide ? s <= 1e-6 : s >= -1e-6) continue;
      }
      poly(PW, f.n);
    }
  }
  // ---------------------------------------------------------------- montagem do buffer para a câmera do quadro
  const okIds = new Set(); let slabList = null, slabT = -1e9, slabN = -1;
  const slabs = () => { const now = performance.now(); if (slabList && now - slabT < 2000 && slabN === S.views.size) return slabList; slabT = now; slabN = S.views.size; slabList = S.viewsOf('prop').filter(v => v.e && (v.e.primitive === 'floor' || v.e.primitive === 'roof' || v.e.roof)); return slabList; };
  function build(cam) {
    const t0 = performance.now();
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); m = vp.elements;
    buf.fill(0); O.ver++; O.st.occ = 0; O.st.px = 0;
    const cp = cam.getWorldPosition(v3).clone();
    const fr = new T.Frustum().setFromProjectionMatrix(vp);
    if (O.walls) {
      const list = walls(); okIds.clear(); const draw = [];
      for (const v of list) { const me = v.mesh; if (!me || !v.e || v._state !== 'intact' || v._shake || v._lodHidden || v._shadowOnly || me.position.y !== 0 || !solidMat(me.material) || !drawnChain(me, cam)) continue; okIds.add(v.e.id); draw.push(v); }
      for (const v of draw) { if (!v.mesh.geometry.boundingSphere) v.mesh.geometry.computeBoundingSphere(); if (!fr.intersectsObject(v.mesh)) continue; wallOcc(v, cam, cp, okIds); }
    }
    if (O.slabs) for (const v of slabs()) {
      const e = v.e; if (!e || !v.content || v._lodHidden || v._shadowOnly) continue;
      v.content.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !solidMat(o.material) || !drawnChain(o, cam)) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (!fr.intersectsObject(o)) return; slabOcc(o, cp); });
    }
    for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) { let mn = Infinity; for (let y = ty << 3; y < (ty << 3) + 8; y++) { let i = y * W + (tx << 3); for (let x = 0; x < 8; x++, i++) if (buf[i] < mn) mn = buf[i]; } tmin[ty * TW + tx] = mn; }
    O.st.buildMs += performance.now() - t0;
  }
  // ---------------------------------------------------------------- teste da caixa de uma malha
  const bx = new T.Box3();
  const KIND = new WeakMap();
  function kindOf(o) {
    let k = KIND.get(o); if (k !== undefined) return k;
    k = 0; const ents = app.store.scene?.entities || {};
    for (let p = o; p; p = p.parent) { const id = p.userData?.entityId; if (id) { const e = ents[id]; k = e && (KIND_OK.has(e.kind) || e.kind === 'wall') ? (e.kind === 'wall' ? 2 : 1) : 0; break; } }
    KIND.set(o, k); return k;
  }
  const own = q => Object.prototype.hasOwnProperty.call(q, 'onBeforeCompile');
  function hidden(o) {
    const k = kindOf(o); if (!k || (k === 2 && !O.wallsCull) || o.isSkinnedMesh || o.isInstancedMesh || o.isBatchedMesh || o.morphTargetInfluences) return false;
    const mt = o.material; if (Array.isArray(mt) ? mt.some(q => q.depthTest === false || own(q) || q.isShaderMaterial) : (mt.depthTest === false || own(mt) || mt.isShaderMaterial)) return false; // shader próprio pode deslocar vértices (vento, pano): fica
    const g = o.geometry, pv = g.attributes.position?.version; if (!g.boundingBox || g._occPV !== pv) { g.computeBoundingBox(); g._occPV = pv; } // geometria deformada na CPU: caixa refeita
    // caixa do mundo direto pelo centro e meia-extensão (|M|·e), com folga de 0,1 m
    const bb = g.boundingBox, e = o.matrixWorld.elements, lx = (bb.min.x + bb.max.x) / 2, ly = (bb.min.y + bb.max.y) / 2, lz = (bb.min.z + bb.max.z) / 2, hx = (bb.max.x - bb.min.x) / 2, hy = (bb.max.y - bb.min.y) / 2, hz = (bb.max.z - bb.min.z) / 2;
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
  // ---------------------------------------------------------------- ganchos
  const MP = T.Mesh.prototype, orig = MP.intersectsFrustum;
  MP.intersectsFrustum = function (fr) {
    if (!orig.call(this, fr)) return false;
    if (!O.active) return true;
    if (O.oracle) return !O.oracle.has(this);
    if (this._occV !== O.ver) { this._occV = O.ver; if (O.timing) { const t = performance.now(); this._occH = hidden(this); O.st.testMs += performance.now() - t; } else this._occH = hidden(this); O.st.tested++; if (this._occH) { O.st.hidden++; O.hiddenSet?.add(this); } }
    return !this._occH;
  };
  const r0 = R.render;
  let lastCam = null, lastF = -1; O.frame = 0;
  E.preRender.unshift(() => { O.frame++; });
  R.render = function (scene, cam) {
    const prev = O.active;
    if (!O.on || scene !== E.scene || !cam?.isPerspectiveCamera) { O.active = false; try { return r0.apply(this, arguments); } finally { O.active = prev; } }
    if (cam.parent === null && cam.matrixWorldAutoUpdate) cam.updateMatrixWorld(); // câmera do quadro (não depender de outro gancho)
    let same = lastF === O.frame && lastCam === cam;
    if (same) { const a = cam.matrixWorldInverse.elements, p = cam.projectionMatrix.elements; for (let i = 0; i < 16 && same; i++) if (keyArr[i] !== a[i] || keyArr[16 + i] !== p[i]) same = false; }
    if (!same && O.oracle) same = true;
    if (!same) { lastF = O.frame; lastCam = cam; const a = cam.matrixWorldInverse.elements, p = cam.projectionMatrix.elements; for (let i = 0; i < 16; i++) { keyArr[i] = a[i]; keyArr[16 + i] = p[i]; } build(cam); O.st.frames++; }
    O.active = true;
    try { return r0.apply(this, arguments); } finally { O.active = prev; }
  };
  const sm0 = R.shadowMap.render;
  R.shadowMap.render = function () { const a = O.active; O.active = false; try { return sm0.apply(this, arguments); } finally { O.active = a; } };
  O.reset = () => { O.st = { occ: 0, px: 0, tested: 0, hidden: 0, buildMs: 0, frames: 0, testMs: 0 }; };
  O.reset();
})();
