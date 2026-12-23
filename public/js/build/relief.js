// V7-Y (1): relevo das vilas medievais — colinas, morros e vales, com platôs planos sob as construções
// (casas, igreja) e estradas de perfil suave (sem degrau nem subida íngreme). y = 0 é o chão da praça
// (fica plana no centro). O gerador usa makeRelief() para posicionar tudo e reliefTiles() para gravar a
// altura no terreno (tiles só com 'h'; o splat vem das ops do terreno). Sem dependência de three.js
// (este módulo também roda no servidor, via generators.js).

/** Amplitude (m) por opção "Relevo" do diálogo do gerador. "colinas" é o padrão. */
export const RELIEF_AMP = { plain: 0, soft: 1.8, hills: 3.6 };

const TILE = 32; // mesmo bloco de 32×32 amostras do terreno (terrain.js)

function strHash(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
function cellH(ix, iz, s) {
  let h = (Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, z, s) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = cellH(ix, iz, s), b = cellH(ix + 1, iz, s), c = cellH(ix, iz + 1, s), d = cellH(ix + 1, iz + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function b64encode(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * Relevo determinístico (mesma semente = mesmo terreno).
 * Devolve { at(x,z) → altura (m), addPad(box, y, fall), addPath(pts, half, fall), probe(box) → {mean,lo,hi} }.
 *  - addPad: platô plano (y) dentro da caixa; cai para o relevo em `fall` metros.
 *  - addPath: estrada (polilinha): perfil suavizado ao longo do caminho; achata a faixa de meia largura `half`.
 */
export function makeRelief({ seed = 'vila', amp = RELIEF_AMP.hills, flatR = 9, rampR = 28, macro = null } = {}) {
  const s = strHash(String(seed));
  const pads = [], paths = [];
  const noise = (x, z) => {
    // colinas largas (46 m), morros médios (22 m) e ondulação (9 m)
    const n = 0.55 * vnoise(x / 46, z / 46, s) + 0.3 * vnoise(x / 22, z / 22, s + 101) + 0.15 * vnoise(x / 9, z / 9, s + 202);
    const y = amp * 2.4 * (n - 0.45);
    return y < 0 ? y * 0.5 : y; // vales rasos
  };
  // centro plano (praça, poço, barracas) e relevo cheio a partir de rampR
  // V8 (D3b): macro(x, z) opcional soma um relevo de grande escala (colina da cidadela, níveis da cidade monumental); sem ele, nada muda
  const base = macro ? (x, z) => noise(x, z) * sstep(flatR, rampR, Math.hypot(x, z)) + macro(x, z) : (x, z) => noise(x, z) * sstep(flatR, rampR, Math.hypot(x, z));

  // solid: prédio (o que está dentro dele mantém a altura que o gerador deu); plano comum: objetos reassentam
  // V7-Y (2): o platô pode ser uma caixa ORIENTADA (ry = ângulo do prédio): `box` fica no referencial girado,
  // (lx, lz) = (x·c − z·s, x·s + z·c). Caixa alinhada aos eixos (ry = 0) é o caso comum.
  // `inner` = parede a parede do prédio (sem a margem): só dentro dela o platô sólido manda na altura (a margem é encosta).
  const addPad = (box, y, fall = 2, solid = false, ry = 0, inner = box) => pads.push({ x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1, ix0: inner.x0, ix1: inner.x1, iz0: inner.z0, iz1: inner.z1, y, fall, solid, c: Math.cos(ry), s: Math.sin(ry) });
  /** Ponto dentro do miolo do platô (parede a parede), no referencial do platô. */
  const inRaw = (p, x, z) => { const lx = x * p.c - z * p.s, lz = x * p.s + z * p.c; return lx >= p.ix0 && lx <= p.ix1 && lz >= p.iz0 && lz <= p.iz1; };
  /** Distância de (x, z) até a caixa do platô p (0 = dentro). */
  const padD = (p, x, z) => { const lx = x * p.c - z * p.s, lz = x * p.s + z * p.c; const dx = Math.max(p.x0 - lx, 0, lx - p.x1), dz = Math.max(p.z0 - lz, 0, lz - p.z1); return Math.sqrt(dx * dx + dz * dz); };
  /** Ponto a no máximo `r` metros da caixa de um prédio (fachada, porta, luminária presa na parede). */
  const nearSolid = (x, z, r) => pads.some(p => p.solid && padD(p, x, z) <= r);
  /** Ponto dentro de um prédio (platô sólido), sem contar a borda suave. */
  const inSolid = (x, z) => pads.some(p => p.solid && inRaw(p, x, z));

  const addPath = (pts, half = 1.8, fall = 1.2, y0 = null) => {
    const S = [];
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1], [bx, bz] = pts[k];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
      for (let q = 0; q < n; q++) S.push([ax + (bx - ax) * q / n, az + (bz - az) * q / n]);
    }
    S.push(pts[pts.length - 1]);
    const Y = S.map(([x, z]) => (y0 !== null ? y0 : base(x, z)));
    // média móvel de ±7 m (duas passadas): a estrada acompanha o morro sem degraus
    let P = Y;
    for (let pass = 0; pass < (y0 !== null ? 0 : 2); pass++) {
      P = P.map((_, i) => {
        let a = 0, c = 0;
        for (let k = Math.max(0, i - 7); k <= Math.min(P.length - 1, i + 7); k++) { a += P[k]; c++; }
        return a / c;
      });
    }
    const segs = [];
    for (let i = 1; i < S.length; i++) {
      const ax = S[i - 1][0], az = S[i - 1][1], bx = S[i][0], bz = S[i][1];
      segs.push({ ax, az, bx, bz, ya: P[i - 1], yb: P[i], x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) });
    }
    paths.push({ segs, half, fall });
  };

  const at = (x, z) => {
    let y = base(x, z);
    for (let k = 0; k < pads.length; k++) {
      const p = pads[k];
      const d = padD(p, x, z);
      if (d < p.fall) y += (p.y - y) * (1 - sstep(0, p.fall, d));
    }
    for (let k = 0; k < paths.length; k++) {
      const pa = paths[k], lim = pa.half + pa.fall;
      let best = Infinity, yp = y;
      for (let q = 0; q < pa.segs.length; q++) {
        const g = pa.segs[q];
        if (x < g.x0 - lim || x > g.x1 + lim || z < g.z0 - lim || z > g.z1 + lim) continue;
        const dx = g.bx - g.ax, dz = g.bz - g.az, l2 = dx * dx + dz * dz || 1;
        const t = Math.min(1, Math.max(0, ((x - g.ax) * dx + (z - g.az) * dz) / l2));
        const d = Math.hypot(x - (g.ax + dx * t), z - (g.az + dz * t));
        if (d < best) { best = d; yp = g.ya + (g.yb - g.ya) * t; }
      }
      if (best < lim) y += (yp - y) * (1 - sstep(pa.half, lim, best));
    }
    // V7-Y (1): prédio sólido (platô) manda dentro da sua caixa, também sobre estradas que passam perto
    // platô sólido: plano dentro da caixa com margem; o miolo (parede a parede) de cada prédio vence a margem de vizinho
    for (let k = 0; k < pads.length; k++) { const p = pads[k]; if (p.solid && padD(p, x, z) === 0) y = p.y; }
    for (let k = 0; k < pads.length; k++) { const p = pads[k]; if (p.solid && inRaw(p, x, z)) y = p.y; }
    return y;
  };

  /** Média, mínimo e máximo do relevo numa caixa (5×5 amostras): decide se cabe um platô ali. */
  const probe = (box, ry = 0) => {
    let sum = 0, lo = Infinity, hi = -Infinity, n = 0;
    const c = Math.cos(ry), s = Math.sin(ry); // caixa no referencial girado (ry) → mundo
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) {
      const lx = box.x0 + (box.x1 - box.x0) * a / 4, lz = box.z0 + (box.z1 - box.z0) * b / 4;
      const y = at(lx * c + lz * s, -lx * s + lz * c);
      sum += y; n++; if (y < lo) lo = y; if (y > hi) hi = y;
    }
    return { mean: sum / n, lo, hi };
  };

  return { at, addPad, addPath, probe, inSolid, nearSolid };
}

/**
 * Tiles de altura do terreno (só 'h') a partir de y(x,z) em metros. Escolhe maxHeight para caber o relevo
 * (y = 0 continua sendo o chão). → { maxHeight, tiles }. Mesma grade do TerrainView (res amostras por lado).
 */
export function reliefTiles(size, res, center, yAt) {
  const step = size / (res - 1), minX = center[0] - size / 2, minZ = center[1] - size / 2;
  const Y = new Float32Array(res * res);
  let lo = 0, hi = 0;
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const y = yAt(minX + i * step, minZ + j * step);
    Y[j * res + i] = y;
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  const Q = new Float32Array(res * res); // V9 (3.1): altura já arredondada em 8 bits, a que o terreno desenha
  const mh = Math.max(3, hi + 0.3, -lo * 4 + 0.3);
  const hR = mh * 1.25, hO = -mh * 0.25 + 0.01;
  const tps = Math.ceil(res / TILE), tiles = {};
  for (let tj = 0; tj < tps; tj++) for (let ti = 0; ti < tps; ti++) {
    const hb = new Uint8Array(TILE * TILE);
    for (let jj = 0; jj < TILE; jj++) for (let ii = 0; ii < TILE; ii++) {
      const i = ti * TILE + ii, j = tj * TILE + jj;
      if (i >= res || j >= res) continue;
      const v = hb[jj * TILE + ii] = Math.round(Math.min(1, Math.max(0, (Y[j * res + i] - hO) / hR)) * 255); Q[j * res + i] = hO + hR * v / 255;
    }
    tiles[ti + '_' + tj] = { h: b64encode(hb) };
  }
  // V9 (3.1): a MESMA conta do terreno desenhado (grade + interpolação bilinear); null fora da grade
  const groundAt = (x, z) => {
    const fx = (x - minX) / step, fz = (z - minZ) / step;
    if (fx < 0 || fz < 0 || fx > res - 1 || fz > res - 1) return null;
    const i = Math.min(res - 2, Math.floor(fx)), j = Math.min(res - 2, Math.floor(fz)), tx = fx - i, tz = fz - j;
    const a = Q[j * res + i], b = Q[j * res + i + 1], c = Q[(j + 1) * res + i], d = Q[(j + 1) * res + i + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  };
  return { maxHeight: mh, tiles, groundAt };
}

/** V9 (3.1): quem estava apoiado no relevo analítico `yAt` passa para o terreno desenhado; em piso, muralha ou móvel não mexe. → nº ajustados */
export function snapTokens(ents, T, yAt) {
  let n = 0;
  for (const e of ents) {
    if (e.kind !== 'token' || !Array.isArray(e.position) || e.furniture || e.vehicleId || e.mountId) continue;
    const [x, y, z] = e.position;
    if (Math.abs(y - (yAt(x, z) + 0.02)) > 0.035) continue;
    const g = T.groundAt(x, z);
    if (g !== null) { e.position[1] = Math.round((g + 0.02) * 1000) / 1000; n++; }
  }
  return n;
}
