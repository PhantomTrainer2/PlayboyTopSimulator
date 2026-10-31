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
