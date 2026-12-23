// V9 (3.2g): linha do metrô elevado — contas puras (sem three nem DOM) usadas IGUAIS no servidor e no cliente.
// A posição do trem é função só do relógio do servidor (Date.now() no servidor, app.socket.serverNow() no cliente):
// nenhuma mensagem por quadro.
//
// Line = { v?, style, h, floor, loop, R, path: [['l',x0,z0,x1,z1] | ['a',cx,cz,r,a0,a1]…], len,
//          st: [{ s, side: 1|-1, name }…] (s crescente), trains, cars }
// run  = { on, t0, off }  (ms; andando: relógio = agora − t0; parada pelo mestre: relógio = off)
// ride = { line, t: trem, c: vagão, x, z, f: giro local, seat: null | n }   (campo do token)
//
// Eixos: s anda ao longo de path. No vagão, x local = sentido crescente de s (mesmo no vai e vem: o vagão não vira),
// z local = lateral; `side` da estação = +1 quando a plataforma fica em z local positivo. rotation.y do three = yaw.
// Ângulo de "facing" dos tokens = atan2(dz, dx); giro local `f` é o mesmo ângulo no referencial do vagão.

export const SPEC = Object.freeze({
  H: 6.2, FLOOR: 7.15,                       // fundo do tabuleiro; piso do trem E da plataforma
  R: 10, R_TIGHT: 8.5,                       // raio das curvas (ruas < 9 m: 8,5)
  DECK_HALF: 1.9, VOL_Y0: 5.2, VOL_Y1: 10,   // meia largura do tabuleiro; volume que o trem varre
  CAR_LEN: 8.4, CAR_W: 2.7, CAR_H: 2.5, CAR_PITCH: 8.8, BOGIE: 2.9, // truques a ±2,9 do centro (5,8 m)
  CARS: 2,
  V_STRAIGHT: 10, V_CURVE: 4.5, ACCEL: 1,
  DWELL: 18, DOOR_OPEN: 1, DOOR_CHIME: 14, DOOR_CLOSING: 15.5, DOOR_CLOSED: 16.5,
  LONG_LAP: 270,                             // volta acima disto (s) leva 3 trens
  PLAT_LEN: 18.4, PLAT_W: 3.2, PLAT_EDGE: 1.42,
  IN_X: 4.1, IN_Z: 1.25,                     // meio comprimento e meia largura por dentro
  DOOR_X: Object.freeze([-2.1, 2.1]), DOOR_W: 1.3,
  WALK_R: 0.25,                              // raio do token andando dentro do vagão
});

const TAU = Math.PI * 2;
const mod = (a, b) => ((a % b) + b) % b;
const r3 = n => Math.round(n * 1000) / 1000;

// ------------------------------------------------------------------ traçado
/** Laço retangular de cantos arredondados sobre os eixos x0..x1 × z0..z1. `turn` 1 ou -1 escolhe o sentido. */
export function buildPath(rect, R = SPEC.R, turn = 1) {
  const { x0, z0, x1, z1 } = rect, H = Math.PI / 2;
  // sentido 1: +x em z0, +z em x1, −x em z1, −z em x0
  const path = [
    ['l', x0 + R, z0, x1 - R, z0],
    ['a', x1 - R, z0 + R, R, -H, 0],
    ['l', x1, z0 + R, x1, z1 - R],
    ['a', x1 - R, z1 - R, R, 0, H],
    ['l', x1 - R, z1, x0 + R, z1],
    ['a', x0 + R, z1 - R, R, H, Math.PI],
    ['l', x0, z1 - R, x0, z0 + R],
    ['a', x0 + R, z0 + R, R, Math.PI, Math.PI + H],
  ];
  const fwd = path.map(p => p.map((v, i) => (i ? Math.round(v * 1e6) / 1e6 : v)));
  if (turn >= 0) return fwd;
  return fwd.reverse().map(p => (p[0] === 'l' ? ['l', p[3], p[4], p[1], p[2]] : ['a', p[1], p[2], p[3], p[5], p[4]]));
}

export const pieceLength = p => (p[0] === 'l' ? Math.hypot(p[3] - p[1], p[4] - p[2]) : p[3] * Math.abs(p[5] - p[4]));

const GEOM = new WeakMap(); // path → { at: s inicial de cada peça, len }
function geom(path) {
  let g = GEOM.get(path);
  if (!g) {
    const at = [];
    let len = 0;
    for (const p of path) { at.push(len); len += pieceLength(p); }
    GEOM.set(path, (g = { at, len }));
  }
  return g;
}
export const pathLength = path => geom(path).len;

/** Ponto e direção (sentido crescente de s) na distância s. No laço s dá a volta; no vai e vem para nas pontas. */
export function poseAt(line, s, out = {}) {
  const path = line.path, g = geom(path);
  s = line.loop ? mod(s, g.len) : Math.max(0, Math.min(g.len, s));
  let i = path.length - 1;
  while (i > 0 && g.at[i] > s) i--;
  const p = path[i], u = s - g.at[i], L = pieceLength(p) || 1;
  if (p[0] === 'l') {
    const dx = (p[3] - p[1]) / L, dz = (p[4] - p[2]) / L;
    out.x = p[1] + dx * u; out.z = p[2] + dz * u; out.dx = dx; out.dz = dz; out.curve = false;
  } else {
    const dir = p[5] >= p[4] ? 1 : -1, a = p[4] + dir * u / p[3], c = Math.cos(a), sn = Math.sin(a);
    out.x = p[1] + p[3] * c; out.z = p[2] + p[3] * sn; out.dx = -sn * dir; out.dz = c * dir; out.curve = true;
  }
  return out;
}

/** Ponto do traçado mais perto de (x, z): { s, d, x, z }. `straight` = só trechos retos (sobre a rua). */
export function nearestS(line, x, z, straight = false) {
  const path = line.path, g = geom(path), best = { s: 0, d: Infinity, x: 0, z: 0 }, tmp = {};
  for (let i = 0; i < path.length; i++) {
    const p = path[i], L = pieceLength(p);
    if (p[0] === 'l') {
      const dx = (p[3] - p[1]) / (L || 1), dz = (p[4] - p[2]) / (L || 1);
      const u = Math.max(0, Math.min(L, (x - p[1]) * dx + (z - p[2]) * dz)), px = p[1] + dx * u, pz = p[2] + dz * u, d = Math.hypot(x - px, z - pz);
      if (d < best.d) { best.d = d; best.s = g.at[i] + u; best.x = px; best.z = pz; }
    } else if (!straight) {
      for (let k = 0; k <= 16; k++) {
        const s = g.at[i] + L * k / 16;
        poseAt(line, s, tmp);
        const d = Math.hypot(x - tmp.x, z - tmp.z);
        if (d < best.d) { best.d = d; best.s = s; best.x = tmp.x; best.z = tmp.z; }
      }
    }
  }
  return best;
}

// ------------------------------------------------------------------ horários
/** Trechos de aceleração constante de p a q (p < q), parando nas pontas e limitando a velocidade nas curvas. */
function profile(p, q, curves) {
  const a2 = 2 * SPEC.ACCEL, vm = SPEC.V_STRAIGHT ** 2, vc = SPEC.V_CURVE ** 2;
  const zones = curves.filter(([c0, c1]) => c1 > p - 60 && c0 < q + 60);
  // cada limite de v² é uma reta [inclinação, termo]; o perfil é o mínimo de todos
  const lines = [[0, vm], [a2, -a2 * p], [-a2, a2 * q]];
  const cuts = [p, q];
  for (const [c0, c1] of zones) { lines.push([0, vc], [-a2, vc + a2 * c0], [a2, vc - a2 * c1]); cuts.push(c0, c1); }
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const dm = lines[i][0] - lines[j][0];
    if (dm) cuts.push((lines[j][1] - lines[i][1]) / dm);
  }
  const v2 = u => {
    let y = Math.min(vm, a2 * (u - p), a2 * (q - u));
    for (const [c0, c1] of zones) y = Math.min(y, vc + a2 * Math.max(0, c0 - u, u - c1));
    return Math.max(0, y);
  };
  const us = cuts.filter(u => u >= p && u <= q).sort((x, y) => x - y), out = [];
  for (let i = 1; i < us.length; i++) {
    const u0 = us[i - 1], ds = us[i] - u0;
    if (ds < 1e-6) continue;
    const y0 = v2(u0), y1 = v2(us[i]), v0 = Math.sqrt(y0), v1 = Math.sqrt(y1);
    if (v0 + v1 < 1e-9) continue;
    out.push({ u: u0, v: v0, a: (y1 - y0) / (2 * ds), dur: 2 * ds / (v0 + v1) });
  }
  return out;
}

const TT = new WeakMap(); // line → tabela de uma volta
/** { T, segs: [{ t, dur, s, v, a, dir, dwell, st }], trains } — st = estação parada (dwell) ou a próxima. */
export function timetable(line) {
  let tt = TT.get(line);
  if (tt) return tt;
  const g = geom(line.path), n = line.st.length, segs = [], curves = [];
  line.path.forEach((p, i) => { if (p[0] === 'a') curves.push([g.at[i], g.at[i] + pieceLength(p)]); });
  if (line.loop) for (const [c0, c1] of curves.slice()) curves.push([c0 + g.len, c1 + g.len], [c0 - g.len, c1 - g.len]);
  // ordem das paradas: laço = 0…n−1; vai e vem = 0…n−1…1
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  if (!line.loop) for (let i = n - 2; i > 0; i--) order.push(i);
  let t = 0;
  for (let k = 0; k < order.length; k++) {
    const i = order[k], j = order[(k + 1) % order.length], from = line.st[i].s;
    let to = line.st[j].s;
    segs.push({ t, dur: SPEC.DWELL, s: from, v: 0, a: 0, dir: 1, dwell: true, st: i });
    t += SPEC.DWELL;
    if (line.loop && to <= from) to += g.len;
    const dir = to >= from ? 1 : -1;
    const parts = dir > 0 ? profile(from, to, curves) : profile(to, from, curves).reverse();
    for (const q of parts) {
      // de trás para a frente, o trecho começa na outra ponta com a velocidade final dele
      const end = q.u + q.v * q.dur + q.a * q.dur * q.dur / 2, v1 = q.v + q.a * q.dur;
      segs.push(dir > 0 ? { t, dur: q.dur, s: q.u, v: q.v, a: q.a, dir, dwell: false, st: j } : { t, dur: q.dur, s: end, v: -v1, a: q.a, dir, dwell: false, st: j });
      t += q.dur;
    }
  }
  tt = { T: t, segs };
  TT.set(line, tt);
  return tt;
}

/** Relógio da linha em ms (parada pelo mestre: congelado). */
export const clockMs = (run, now) => (run && run.on === false ? (run.off || 0) : now - (run?.t0 || 0));
export const stoppedByGM = run => run?.on === false;
/** Parada pelo mestre → { on:false }; volta a andar de onde parou. */
export const stopRun = (run, now) => (stoppedByGM(run) ? run : { on: false, t0: run?.t0 || 0, off: now - (run?.t0 || 0) });
export const goRun = (run, now) => (stoppedByGM(run) ? { on: true, t0: now - (run.off || 0), off: 0 } : run);

export function doorsAt(tau) {
  if (tau < 0 || tau >= SPEC.DOOR_CLOSED) return 0;
  if (tau < SPEC.DOOR_OPEN) return tau / SPEC.DOOR_OPEN;
  if (tau < SPEC.DOOR_CLOSING) return 1;
  return (SPEC.DOOR_CLOSED - tau) / (SPEC.DOOR_CLOSED - SPEC.DOOR_CLOSING);
}

function segAt(segs, u) {
  let lo = 0, hi = segs.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (segs[m].t <= u) lo = m; else hi = m - 1; }
  return lo;
}

/**
 * Trem i no instante `now` (ms do servidor): { s (centro), v (m/s), dir, station, side, dwell, tau (s parado),
 * doors 0..1, chime, left (s até sair, se parado; até chegar, se andando), lap }.
 */
export function trainAt(line, run, i, now, out = {}) {
  const tt = timetable(line), x = clockMs(run, now) / 1000 + i * tt.T / (line.trains || 1), u = mod(x, tt.T);
  const k = segAt(tt.segs, u), q = tt.segs[k], tau = u - q.t;
  out.s = q.s + q.v * tau + q.a * tau * tau / 2;
  if (line.loop) out.s = mod(out.s, geom(line.path).len);
  out.v = Math.abs(q.v + q.a * tau); out.dir = q.dir; out.station = q.st; out.side = line.st[q.st]?.side ?? 1;
  out.dwell = q.dwell; out.lap = Math.floor(x / tt.T);
  out.tau = q.dwell ? tau : 0;
  out.doors = q.dwell ? doorsAt(tau) : 0;
  out.chime = q.dwell && tau >= SPEC.DOOR_CHIME && tau < SPEC.DOOR_CLOSED;
  if (q.dwell) out.left = q.dur - tau;
  else {
    let j = k;
    while (j < tt.segs.length && !tt.segs[j].dwell) j++;
    out.left = (j < tt.segs.length ? tt.segs[j].t : tt.T) - u;
  }
  return out;
}

/** Segundos até o próximo trem abrir as portas na estação (0 = há um parado nela agora). null = linha parada. */
export function nextArrival(line, run, station, now) {
  const tt = timetable(line);
  let best = Infinity;
  for (let i = 0; i < (line.trains || 1); i++) {
    const u = mod(clockMs(run, now) / 1000 + i * tt.T / (line.trains || 1), tt.T);
    for (const q of tt.segs) {
      if (!q.dwell || q.st !== station) continue;
      if (u >= q.t && u < q.t + q.dur) return 0;
      best = Math.min(best, mod(q.t - u, tt.T));
    }
  }
  return stoppedByGM(run) || !Number.isFinite(best) ? null : best;
}

// ------------------------------------------------------------------ vagão
/** s do centro do vagão c num trem com centro em s. */
export const carS = (line, s, c) => s + (c - ((line.cars || SPEC.CARS) - 1) / 2) * SPEC.CAR_PITCH;

const P0 = {}, P1 = {};
/** Vagão c do trem com centro em s: corda entre os dois truques. { x, z, y (piso), dx, dz, yaw (rotation.y) }. */
export function carPose(line, s, c, out = {}) {
  const m = carS(line, s, c);
  poseAt(line, m + SPEC.BOGIE, P0); poseAt(line, m - SPEC.BOGIE, P1);
  let dx = P0.x - P1.x, dz = P0.z - P1.z;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  out.x = (P0.x + P1.x) / 2; out.z = (P0.z + P1.z) / 2; out.y = line.floor; out.dx = dx; out.dz = dz; out.yaw = Math.atan2(-dz, dx);
  return out;
}
/** Local do vagão → mundo (XZ). */
export function toWorld(pose, lx, lz, out = {}) {
  out.x = pose.x + pose.dx * lx - pose.dz * lz;
  out.z = pose.z + pose.dz * lx + pose.dx * lz;
  return out;
}
/** Mundo (XZ) → local do vagão. */
export function toLocal(pose, x, z, out = {}) {
  const rx = x - pose.x, rz = z - pose.z;
  out.x = rx * pose.dx + rz * pose.dz;
  out.z = -rx * pose.dz + rz * pose.dx;
  return out;
}
export const facingWorld = (pose, f) => mod(f + Math.atan2(pose.dz, pose.dx) + Math.PI, TAU) - Math.PI;
export const facingLocal = (pose, facing) => mod(facing - Math.atan2(pose.dz, pose.dx) + Math.PI, TAU) - Math.PI;

/** Posição no mundo de quem está em `ride` (piso do vagão): { x, y, z, facing, pose }. */
const RT = {}; // rascunho de ridePose (o cliente chama por quadro)
export function ridePose(line, run, ride, now, out = {}) {
  const T = trainAt(line, run, ride.t, now, RT), P = carPose(line, T.s, ride.c, out.pose || (out.pose = {}));
  toWorld(P, ride.x, ride.z, out);
  out.y = line.floor; out.facing = facingWorld(P, ride.f || 0);
  return out;
}

/** Portas do vagão no lado `side` (±1), em coordenadas locais (centro do vão, na parede). */
export const doorPoints = side => SPEC.DOOR_X.map(x => ({ x, z: side * SPEC.CAR_W / 2 }));

// Interior em coordenadas locais. Paredes com os 4 vãos, portas (só valem fechadas), bancos (frente e laterais) e barras.
const INNER_BUILD = () => {
  const W = SPEC.IN_Z, X = SPEC.IN_X, hw = SPEC.DOOR_W / 2, bench = 0.8, segs = [], doors = [];
  const add = (ax, az, bx, bz, kind) => segs.push({ a: [r3(ax), r3(az)], b: [r3(bx), r3(bz)], kind });
  add(-X, -W, -X, W, 'wall'); add(X, -W, X, W, 'wall');
  const [d0, d1] = SPEC.DOOR_X;
  const spans = [[-X, d0 - hw], [d0 + hw, d1 - hw], [d1 + hw, X]]; // trechos de parede entre os vãos = bancos
  for (const side of [-1, 1]) {
    for (const [a, b] of spans) {
      add(a, side * W, b, side * W, 'wall');
      add(a, side * bench, b, side * bench, 'bench');
      for (const x of [a, b]) if (Math.abs(x) < X - 0.01) add(x, side * bench, x, side * W, 'bench');
    }
    SPEC.DOOR_X.forEach((x, k) => doors.push({ side, k, a: [r3(x - hw), side * W], b: [r3(x + hw), side * W], x }));
  }
  const poles = [-3.4, 0, 3.4].map(x => ({ x, z: 0, r: 0.04 }));
  return Object.freeze({ segs, doors, poles });
};
export const INNER = INNER_BUILD();

/** 16 lugares nos bancos longitudinais: { x, z, f (olhando para o corredor) }. */
export const SEATS = Object.freeze([-1, 1].flatMap(side => [-3.7, -3.1, -1.05, -0.35, 0.35, 1.05, 3.1, 3.7]
  .map(x => Object.freeze({ x, z: side * 1.02, f: -side * Math.PI / 2 }))));

function segDist(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
}
function segCross(ax, az, bx, bz, c, d) {
  const o = (px, pz, qx, qz, rx, rz) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px));
  return o(ax, az, bx, bz, c[0], c[1]) !== o(ax, az, bx, bz, d[0], d[1]) && o(c[0], c[1], d[0], d[1], ax, az) !== o(c[0], c[1], d[0], d[1], bx, bz);
}
/**
 * (x, z) local é um lugar válido para um corpo de raio r? `openSide` = ±1 (portas desse lado abertas), 0 = todas
 * fechadas, 2 = os dois lados abertos (linha parada entre estações).
 */
export function innerFree(x, z, r = SPEC.WALK_R, openSide = 0) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > SPEC.IN_X || Math.abs(z) > SPEC.CAR_W / 2) return false;
  const shut = side => openSide !== 2 && openSide !== side;
  for (const s of INNER.segs) if (segDist(x, z, s.a, s.b) < r - 1e-6) return false;
  for (const d of INNER.doors) if (shut(d.side) && (segDist(x, z, d.a, d.b) < r - 1e-6 || (Math.abs(x - d.x) <= SPEC.DOOR_W / 2 && z * d.side > SPEC.IN_Z))) return false;
  for (const p of INNER.poles) if (Math.hypot(x - p.x, z - p.z) < r + p.r - 1e-6) return false;
  return true;
}
/** O passo reto de (x0,z0) a (x1,z1) atravessa parede, banco ou porta fechada? */
export function innerCrosses(x0, z0, x1, z1, openSide = 0) {
  if (x0 === x1 && z0 === z1) return false;
  for (const s of INNER.segs) if (segCross(x0, z0, x1, z1, s.a, s.b)) return true;
  if (openSide !== 2) for (const d of INNER.doors) if (openSide !== d.side && segCross(x0, z0, x1, z1, d.a, d.b)) return true;
  return false;
}

// ------------------------------------------------------------------ entidades
export const isLine = e => !!e?.metro?.line?.path;
/** Entidades-linha de uma cena (objeto id → entidade, ou lista). */
export const linesOf = entities => (Array.isArray(entities) ? entities : Object.values(entities || {})).filter(isLine);
/** Centro da parada i: { x, z, dx, dz, yaw, side }. */
export function stationPose(line, i, out = {}) {
  poseAt(line, line.st[i].s, out);
  out.yaw = Math.atan2(-out.dz, out.dx); out.side = line.st[i].side;
  return out;
}
/** Linha e parada que ficam em (x, z) — a entidade da estação não guarda id de linha (cópia de cena troca os ids). */
export function lineOfStation(entities, station) {
  const [x, , z] = station.position, p = {};
  for (const e of linesOf(entities)) {
    const line = e.metro.line;
    for (let i = 0; i < line.st.length; i++) { stationPose(line, i, p); if (Math.hypot(p.x - x, p.z - z) < 1) return { id: e.id, entity: e, st: i }; }
  }
  return null;
}
/** Quantos trens a linha leva: vai e vem (via única) só 1; laço 2, ou 3 quando a volta passa de LONG_LAP. */
export function trainCount(line) {
  if (!line.loop) return 1;
  return timetable({ ...line }).T > SPEC.LONG_LAP ? 3 : 2;
}
