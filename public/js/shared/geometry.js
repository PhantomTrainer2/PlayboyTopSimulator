// Geometria 2D no plano XZ: visibilidade (linha de visão), colisão de cápsulas e oclusão.
// Segmento: { a:[x,z], b:[x,z], bottom, top, move, vision, light, sound, id }

const EPS = 1e-9;

/** Interseção de raio (o + t·d) com segmento [a,b]. Retorna t (>=0) ou Infinity. */
export function raySegment(ox, oz, dx, dz, ax, az, bx, bz) {
  const sx = bx - ax, sz = bz - az;
  const den = dx * sz - dz * sx;
  if (Math.abs(den) < EPS) return Infinity;
  const qx = ax - ox, qz = az - oz;
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * dz - qz * dx) / den;
  if (t >= 0 && u >= -1e-7 && u <= 1 + 1e-7) return t;
  return Infinity;
}

/** Interseção estrita entre segmentos p1p2 e p3p4 (exclui extremidades tocando levemente). */
export function segmentsIntersect(p1x, p1z, p2x, p2z, p3x, p3z, p4x, p4z) {
  const d1x = p2x - p1x, d1z = p2z - p1z, d2x = p4x - p3x, d2z = p4z - p3z;
  const den = d1x * d2z - d1z * d2x;
  if (Math.abs(den) < EPS) return false;
  const qx = p3x - p1x, qz = p3z - p1z;
  const t = (qx * d2z - qz * d2x) / den;
  const u = (qx * d1z - qz * d1x) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}

export function distPointSegment(px, pz, ax, az, bx, bz) {
  const sx = bx - ax, sz = bz - az;
  const l2 = sx * sx + sz * sz;
  let t = l2 > 0 ? ((px - ax) * sx + (pz - az) * sz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + sx * t, cz = az + sz * t;
  return { d: Math.hypot(px - cx, pz - cz), cx, cz, t };
}

/**
 * Polígono de visibilidade a partir de `origin` limitado a `radius`.
 * `opts.angle`/`opts.dir` restringem a um cone (luz spot). Retorna array plano [x0,z0,x1,z1,...]
 * em ordem angular (leque centrado na origem).
 */
export function visibilityPolygon(ox, oz, segments, radius, opts = {}) {
  const r2 = (radius + 0.5) * (radius + 0.5);
  const segs = [];
  for (const s of segments) {
    const d = distPointSegment(ox, oz, s.a[0], s.a[1], s.b[0], s.b[1]).d;
    if (d * d <= r2) segs.push(s);
  }
  const cone = opts.angle && opts.angle < Math.PI * 2 - 1e-3;
  const dirA = cone ? Math.atan2(opts.dir[1], opts.dir[0]) : 0;
  const half = cone ? opts.angle / 2 : Math.PI;

  const angles = [];
  const ringSteps = Math.max(24, Math.min(96, Math.round(radius * 3)));
  for (let i = 0; i < ringSteps; i++) angles.push(-Math.PI + (i / ringSteps) * Math.PI * 2);
  for (const s of segs) {
    for (const p of [s.a, s.b]) {
      const a = Math.atan2(p[1] - oz, p[0] - ox);
      angles.push(a - 0.0001, a, a + 0.0001);
    }
  }
  if (cone) { angles.push(dirA - half, dirA + half); }

  const pts = [];
  for (let a of angles) {
    if (cone) {
      let rel = a - dirA;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      if (rel < -half - 1e-6 || rel > half + 1e-6) continue;
      a = dirA + rel;
    }
    const dx = Math.cos(a), dz = Math.sin(a);
    let best = radius;
    for (const s of segs) {
      const t = raySegment(ox, oz, dx, dz, s.a[0], s.a[1], s.b[0], s.b[1]);
      if (t < best) best = t;
    }
    pts.push({ a: cone ? a - dirA : a, x: ox + dx * best, z: oz + dz * best });
  }
  pts.sort((p, q) => p.a - q.a);
  const out = [];
  if (cone) out.push(ox, oz);
  for (const p of pts) out.push(p.x, p.z);
  return out;
}

export function pointInPolygon(x, z, poly) {
  let inside = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2], zi = poly[i * 2 + 1], xj = poly[j * 2], zj = poly[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + EPS) + xi) inside = !inside;
  }
  return inside;
}

/** Existe linha de visão direta entre dois pontos? (considera apenas segmentos com flag `key`) */
export function hasLineOfSight(ax, az, bx, bz, segments, key = 'vision') {
  for (const s of segments) {
    if (!s[key]) continue;
    if (segmentsIntersect(ax, az, bx, bz, s.a[0], s.a[1], s.b[0], s.b[1])) return false;
  }
  return true;
}

/** Conta quantos segmentos (com flag `key`) cruzam a linha — usado na oclusão acústica. */
export function countCrossings(ax, az, bx, bz, segments, key = 'sound') {
  let n = 0;
  for (const s of segments) {
    if (!s[key]) continue;
    if (segmentsIntersect(ax, az, bx, bz, s.a[0], s.a[1], s.b[0], s.b[1])) n++;
  }
  return n;
}

/** Empurra um círculo para fora dos segmentos (resolução de penetração). */
export function resolveCircle(x, z, radius, segments, yMin = -Infinity, yMax = Infinity) {
  for (let iter = 0; iter < 4; iter++) {
    let moved = false;
    for (const s of segments) {
      if (!s.move) continue;
      if (s.top !== undefined && (s.top <= yMin + 0.05 || s.bottom >= yMax)) continue;
      const { d, cx, cz } = distPointSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]);
      const pad = radius + (s.thickness || 0) / 2;
      if (d < pad) {
        let nx = x - cx, nz = z - cz;
        let len = Math.hypot(nx, nz);
        if (len < 1e-6) {
          // centro exatamente sobre a linha: usa a normal do segmento
          nx = -(s.b[1] - s.a[1]); nz = s.b[0] - s.a[0];
          len = Math.hypot(nx, nz) || 1;
        }
        x = cx + (nx / len) * pad;
        z = cz + (nz / len) * pad;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return [x, z];
}

/**
 * Move uma cápsula de `from` até `to` deslizando pelas paredes, sem atravessar geometria.
 * Retorna { x, z, blocked }.
 */
export function sweepCapsule(fromX, fromZ, toX, toZ, radius, segments, yMin = -Infinity, yMax = Infinity) {
  const dist = Math.hypot(toX - fromX, toZ - fromZ);
  const step = Math.max(0.05, radius * 0.4);
  const n = Math.max(1, Math.ceil(dist / step));
  let x = fromX, z = fromZ;
  let blocked = false;
  for (let i = 1; i <= n; i++) {
    const tx = fromX + ((toX - fromX) * i) / n;
    const tz = fromZ + ((toZ - fromZ) * i) / n;
    // nunca cruza uma parede de uma vez (túnel)
    let crosses = false;
    for (const s of segments) {
      if (!s.move) continue;
      if (s.top !== undefined && (s.top <= yMin + 0.05 || s.bottom >= yMax)) continue;
      if (segmentsIntersect(x, z, tx, tz, s.a[0], s.a[1], s.b[0], s.b[1])) { crosses = true; break; }
    }
    let nx = tx, nz = tz;
    if (crosses) { nx = x; nz = z; blocked = true; }
    const r = resolveCircle(nx, nz, radius, segments, yMin, yMax);
    if (Math.hypot(r[0] - tx, r[1] - tz) > 0.01) blocked = true;
    x = r[0]; z = r[1];
  }
  return { x, z, blocked };
}

// V9 (2.1e): colisão contínua "colide e desliza" (só TokenPhysics.constrain usa; sweepCapsule/resolveCircle ficam para climb.js e depenetrate).
// Cada segmento que bloqueia é o retângulo da parede (a–b × espessura) inflado pelo raio do corpo (faces, pontas retas e cantos
// arredondados; objeto sem espessura = cápsula). O centro anda em linha reta até o 1º contato (tempo de impacto exato), para 1 mm antes,
// tira da sobra a componente contra a normal do contato (desliza) e repete (até 5 vezes). Nunca atravessa: não há "empurrão".
// Já dentro de uma cápsula (estado antigo, teleporte): só o avanço PARA DENTRO é barrado. Dentro do contorno fechado de um objeto: ele é ignorado.
// Mesma assinatura e retorno do sweepCapsule: { x, z, blocked }.
const SWEEP_EPS = 1e-3;

function _insideClosed(x, z, list) {
  // só contorno FECHADO (cada ponta encosta na ponta de outro segmento do mesmo objeto): a escada (3 lados, aberta) não conta
  const near = (p, q) => Math.abs(p[0] - q[0]) < 1e-3 && Math.abs(p[1] - q[1]) < 1e-3;
  for (const s of list) for (const P of [s.a, s.b]) if (!list.some(o => o !== s && (near(P, o.a) || near(P, o.b)))) return false;
  // convexo (retângulo orientado de propView/rectSegments): mesmo lado de todas as arestas
  let sign = 0;
  for (const s of list) {
    const c = (s.b[0] - s.a[0]) * (z - s.a[1]) - (s.b[1] - s.a[1]) * (x - s.a[0]);
    if (Math.abs(c) < 1e-9) return false;
    const sg = c > 0 ? 1 : -1;
    if (sign && sg !== sign) return false;
    sign = sg;
  }
  return true;
}

/**
 * Tempo (0..1) do 1º contato do centro p + t·d com a PAREDE (retângulo a–b de meia-espessura hw) inflada pelo raio r do corpo:
 * as duas faces compridas, as duas pontas retas e os quatro cantos arredondados (soma de Minkowski exata; hw = 0 = cápsula).
 * → { t, nx, nz } (normal do contato no mundo) ou null.
 */
function _toiWall(px, pz, dx, dz, s, r) {
  const ax = s.a[0], az = s.a[1], sx = s.b[0] - ax, sz = s.b[1] - az, L = Math.hypot(sx, sz);
  if (L < 1e-6) return null;
  const ux = sx / L, uz = sz / L, mx = -uz, mz = ux, hw = (s.thickness || 0) / 2;
  // coordenadas locais: u ao longo da parede (0..L), h na normal (-hw..hw)
  const pu = (px - ax) * ux + (pz - az) * uz, ph = (px - ax) * mx + (pz - az) * mz;
  const du = dx * ux + dz * uz, dh = dx * mx + dz * mz;
  const toWorld = (nu, nh) => ({ nx: ux * nu + mx * nh, nz: uz * nu + mz * nh });
  // já dentro da área proibida (estado antigo/teleporte): barra só o avanço para dentro
  const qx = Math.abs(pu - L / 2) - L / 2, qy = Math.abs(ph) - hw;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), dist = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0);
  if (dist < r - 1e-7) {
    let nu, nh;
    if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); nu = Math.sign(pu - L / 2) * qx / l; nh = Math.sign(ph || 1) * qy / l; }
    else if (qx > qy) { nu = Math.sign(pu - L / 2) || 1; nh = 0; } else { nu = 0; nh = Math.sign(ph) || 1; }
    return du * nu + dh * nh < 0 ? { t: 0, ...toWorld(nu, nh) } : null;
  }
  let best = Infinity, bu = 0, bh = 0;
  // t ≥ 0 forçado: encostado EXATAMENTE na face (ph = R com erro de arredondamento) conta como contato em t = 0, não como "ainda longe"
  const face = (t, nu, nh, ok) => { if (t >= 0 && t <= 1 && t < best && ok) { best = t; bu = nu; bh = nh; } };
  const R = hw + r;
  if (dh < 0 && ph >= R - 1e-9) { const t = Math.max(0, (R - ph) / dh); const u = pu + du * t; face(t, 0, 1, u >= 0 && u <= L); }
  if (dh > 0 && ph <= -R + 1e-9) { const t = Math.max(0, (-R - ph) / dh); const u = pu + du * t; face(t, 0, -1, u >= 0 && u <= L); }
  if (hw > 0) {
    if (du > 0 && pu <= -r + 1e-9) { const t = Math.max(0, (-r - pu) / du); const h = ph + dh * t; face(t, -1, 0, h >= -hw && h <= hw); }
    if (du < 0 && pu >= L + r - 1e-9) { const t = Math.max(0, (L + r - pu) / du); const h = ph + dh * t; face(t, 1, 0, h >= -hw && h <= hw); }
  }
  const A = du * du + dh * dh;
  if (A > 1e-12) for (const cu of [0, L]) for (const ch of hw > 0 ? [-hw, hw] : [0]) {
    const oxx = pu - cu, ohh = ph - ch, B = oxx * du + ohh * dh;
    if (B >= 0) continue;
    const C = oxx * oxx + ohh * ohh - r * r, disc = B * B - A * C;
    if (disc < 0) continue;
    const t = (-B - Math.sqrt(disc)) / A;
    if (t >= 0 && t <= 1 && t < best) { const hu = oxx + du * t, hh = ohh + dh * t, l = Math.hypot(hu, hh) || 1; best = t; bu = hu / l; bh = hh / l; }
  }
  return best <= 1 ? { t: best, ...toWorld(bu, bh) } : null;
}

export function sweepCircle(fromX, fromZ, toX, toZ, radius, segments, yMin = -Infinity, yMax = Infinity) {
  // segmentos que valem: bloqueiam o movimento, na faixa de altura do corpo, e não são o objeto em que o token já está dentro
  const live = [];
  const byId = new Map();
  for (const s of segments) {
    if (!s.move) continue;
    if (s.top !== undefined && (s.top <= yMin + 0.05 || s.bottom >= yMax)) continue;
    live.push(s);
    if (!s.thickness && s.id) { let l = byId.get(s.id); if (!l) byId.set(s.id, l = []); l.push(s); }
  }
  let skip = null;
  for (const [id, l] of byId) if (l.length >= 3 && _insideClosed(fromX, fromZ, l)) (skip ||= new Set()).add(id);
  let x = fromX, z = fromZ, rx = toX - fromX, rz = toZ - fromZ, blocked = false;
  for (let it = 0; it < 5; it++) {
    const len = Math.hypot(rx, rz);
    if (len < 1e-5) break;
    let hit = null;
    for (const s of live) {
      if (skip && !s.thickness && skip.has(s.id)) continue;
      const h = _toiWall(x, z, rx, rz, s, radius);
      if (h && (!hit || h.t < hit.t)) hit = h;
    }
    if (!hit) { x += rx; z += rz; break; }
    blocked = true;
    const t = Math.max(0, hit.t - SWEEP_EPS / len);
    x += rx * t; z += rz * t;
    rx *= 1 - t; rz *= 1 - t;
    const vn = rx * hit.nx + rz * hit.nz;
    if (vn < 0) { rx -= hit.nx * vn; rz -= hit.nz * vn; } // desliza: tira só a parte que entra
  }
  return { x, z, blocked };
}

/** Segmentos (4) do contorno de um retângulo orientado no plano XZ. */
export function rectSegments(cx, cz, hw, hd, rotY, base = {}) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const corner = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  const p = [corner(-hw, -hd), corner(hw, -hd), corner(hw, hd), corner(-hw, hd)];
  return [0, 1, 2, 3].map(i => ({ ...base, a: p[i], b: p[(i + 1) % 4] }));
}

/** Área (sinal) de polígono plano — usado em testes. */
export function polygonArea(poly) {
  let a = 0;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) a += (poly[j * 2] + poly[i * 2]) * (poly[j * 2 + 1] - poly[i * 2 + 1]);
  return a / 2;
}
