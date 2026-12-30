// V9 (F7) — spinner: carro voador pilotável (veh:spinner, -taxi, -police).
//  - stepSpinner: física de voo pura (roda em Node): mantém a altura sem comando, freia sozinho, não atravessa piso, teto
//    nem laje (amostras de chão/teto em 5 pontos do casco) e para na borda do mapa sem dano. Paredes são do `collide`.
//  - buildSpinner: o modelo (casco em cunha facetado, cabine de vidro com interior, portas que abrem para cima, 4 dutos).
// Convenções dos veículos: frente = +Z, esquerda = +X, chão em y = 0; pitch positivo = nariz para baixo.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { M, mat, geo, ctex, rbox, box, cyl, tor, P, part } from './kit.js';

export const SPINNER = Object.freeze({ len: 4.9, wid: 2.1, hgt: 1.75, vMax: 28, accel: 9, climb: 6, sink: 5, ceiling: 120, spool: 1.5, drag: 0.9 });

/** Degrau que ele sobe sozinho (também é a "linha do piso" das sondas). */
const STEP = 0.45;
/** Folga entre o teto do AV e o que houver em cima. */
const HEAD_GAP = 0.12;
/** Altura sobre o piso a partir da qual está no ar (anda e gira). */
const AIR = 0.15;
/** Sondas do casco (locais [x, z]): centro, bico, traseira e os dois lados. */
const PROBES = [[0, 0], [0, 2.2], [0, -2.2], [0.92, 0], [-0.92, 0]];

/** Ajustes já misturados com os padrões, um por objeto de física (o passo roda todo quadro: nada de alocar). */
const TUNED = new WeakMap();
const tuned = P => { if (!P) return SPINNER; let k = TUNED.get(P); if (!k) TUNED.set(P, (k = { ...SPINNER, ...P })); return k; };
const AT_CEIL = Object.freeze({ impact: 0, ceil: true });
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const wander = (t, s) => Math.sin(t * 1.31 + s) * 0.55 + Math.sin(t * 2.71 + s * 2.3) * 0.3 + Math.sin(t * 5.3 + s * 4.1) * 0.15;

/**
 * Sondas em (x, z, yaw) com o fundo do AV em y: piso de apoio (o mais alto até a linha do piso), teto mais baixo acima
 * dela e se há algo dentro da faixa do casco (laje, tabuleiro, marquise).
 */
function probe(env, x, z, yaw, y, hgt, out) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  let floor = -Infinity, ceil = Infinity, block = false;
  for (let i = 0; i < PROBES.length; i++) {
    const lx = PROBES[i][0], lz = PROBES[i][1];
    const px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
    let g = env.solidGround(px, pz, y + hgt);
    if (g > y + STEP) { block = true; g = env.solidGround(px, pz, y + STEP); }
    if (g > floor) floor = g;
    const h = env.solidCeil(px, pz, y + STEP, 8);
    if (h < ceil) ceil = h;
  }
  if (ceil < y + hgt) block = true;
  out.x = x; out.y = y; out.z = z; out.yaw = yaw; out.floor = floor; out.ceil = ceil; out.block = block;
  return out;
}

/**
 * Um passo de voo. inp = { fwd, back, left, right, up, down }. env = { solidGround(x, z, fromY) → y,
 * solidCeil(x, z, fromY, max) → y | Infinity, bounds?: { x0, z0, x1, z1 }, skill }. Devolve null | { impact, land?, ceil? }.
 */
export function stepSpinner(sim, inp, meta, P, env, dt, canDrive) {
  const K = tuned(P);
  const vMax = P?.maxSpeed ?? K.vMax; // peças do motor (manager) reduzem maxSpeed/accel
  const hgt = meta.size?.[1] ?? SPINNER.hgt;
  let st = sim.sp;
  if (!st) {
    st = sim.sp = { cur: {}, next: {}, vf: 0 };
    probe(env, sim.x, sim.z, sim.yaw, sim.y, hgt, st.cur);
    // assumido no ar (troca de piloto, reconexão): o giro já vem cheio, senão cairia enquanto acelera
    if (canDrive && sim.y - st.cur.floor > 0.3) sim.rpm = 1;
    sim.tilt = 0;
  }
  let cur = st.cur;
  // a colisão com paredes (ou o servidor) pode ter movido o AV depois do passo anterior
  if (cur.x !== sim.x || cur.z !== sim.z || cur.y !== sim.y || cur.yaw !== sim.yaw) probe(env, sim.x, sim.z, sim.yaw, sim.y, hgt, cur);
  const spool = dt / K.spool;
  sim.rpm = clamp((sim.rpm || 0) + clamp((canDrive ? 1 : 0) - (sim.rpm || 0), -spool, spool), 0, 1);
  const lift = canDrive && sim.rpm >= 0.75;
  const air = sim.y - cur.floor > AIR;
  const fwdIn = (inp.fwd ? 1 : 0) - (inp.back ? 1 : 0);
  const steerIn = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
  const vIn = (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
  sim.steer += (steerIn - sim.steer) * damp(8, dt);

  // ------------------------------------------------ horizontal (no sistema do casco)
  let fx = Math.sin(sim.yaw), fz = Math.cos(sim.yaw);
  let vf = sim.vx * fx + sim.vz * fz;
  const before = vf;
  if (air && lift && fwdIn > 0) vf = vf < -0.3 ? Math.min(0, vf + 12 * dt) : Math.min(vMax, vf + K.accel * dt);
  else if (air && lift && fwdIn < 0) vf = vf > 0.3 ? Math.max(0, vf - 12 * dt) : Math.max(-8, vf - K.accel * 0.6 * dt);
  else {
    const slow = air ? (K.drag * Math.abs(vf) + (lift ? 5 : 1)) * dt : (8 * Math.abs(vf) + 6) * dt;
    vf = Math.abs(vf) <= slow ? 0 : vf - Math.sign(vf) * slow;
  }
  const lowC = 1 - (env.skill ?? 0.6);
  let rate = 0;
  if (air && lift) {
    rate = steerIn * 1.5 * (1 - 0.5 * Math.min(1, Math.abs(vf) / vMax));
    // perícia baixa: o nariz balança em velocidade (a altura não muda)
    rate += wander(sim.t * 0.8, sim.seed) * lowC * lowC * 0.35 * Math.min(1, Math.abs(vf) / 15);
  }
  if (air) sim.yawRate += (rate - sim.yawRate) * damp(6, dt); else sim.yawRate = 0;
  if (Math.abs(sim.yawRate) < 1e-3 && !rate) sim.yawRate = 0;
  // velocidade lateral: a que já existia, amortecida (derrapa um pouco na curva)
  let vl = sim.vx * fz - sim.vz * fx;
  vl *= 1 - damp(air ? 3 : 10, dt);
  if (Math.abs(vl) < 0.02) vl = 0;
  sim.vx = fx * vf + fz * vl; sim.vz = fz * vf - fx * vl;
  const yaw1 = sim.yaw + sim.yawRate * dt;

  // ------------------------------------------------ vertical: sem comando, mantém a altura
  if (lift) {
    const target = vIn > 0 ? K.climb : vIn < 0 && air ? -K.sink : 0;
    sim.vy += (target - sim.vy) * damp(6, dt);
    if (!vIn && Math.abs(sim.vy) < 0.05) sim.vy = 0;
  } else if (air) sim.vy += (-3 - sim.vy) * damp(3, dt); // sem motor no ar: desce devagar
  else sim.vy = Math.min(0, sim.vy);
  // perto de um teto (ou do teto de voo) a subida morre aos poucos, sem batida
  let res = null;
  const top = Math.min(cur.ceil - HEAD_GAP - hgt, K.ceiling);
  if (sim.vy > 0) {
    const max = Math.max(0, (top - sim.y) * 5);
    if (sim.vy > max) { sim.vy = max; res = AT_CEIL; }
  }

  // ------------------------------------------------ posição
  let nx = sim.x + sim.vx * dt, nz = sim.z + sim.vz * dt;
  let ny = sim.y + sim.vy * dt;
  if (sim.vy > 0 && ny > top) { ny = Math.max(sim.y, top); sim.vy = 0; res = AT_CEIL; }
  sim.edge = false;
  const b = env.bounds;
  if (b) {
    const pad = SPINNER.len / 2;
    // quem já está fora de um lado pode voltar ou deslizar, nunca se afastar
    const cx = clamp(nx, Math.min(b.x0 + pad, sim.x), Math.max(b.x1 - pad, sim.x));
    const cz = clamp(nz, Math.min(b.z0 + pad, sim.z), Math.max(b.z1 - pad, sim.z));
    if (cx !== nx || cz !== nz) { nx = cx; nz = cz; sim.vx = 0; sim.vz = 0; sim.edge = true; }
  }
  const next = probe(env, nx, nz, yaw1, ny, hgt, st.next);
  if (next.block && !cur.block && (nx !== sim.x || nz !== sim.z || yaw1 !== sim.yaw)) {
    // laje, tabuleiro ou marquise na altura do casco: não entra
    const v = Math.hypot(sim.vx, sim.vz);
    if (v > 0.5) res = { impact: v };
    sim.vx = 0; sim.vz = 0; sim.yawRate = 0;
    probe(env, sim.x, sim.z, sim.yaw, ny, hgt, next);
  }
  if (ny <= next.floor + 1e-4) {
    if (sim.vy < -6) res = { impact: -sim.vy, land: true };
    ny = next.floor; sim.vy = Math.max(0, sim.vy);
  }
  sim.x = next.x; sim.z = next.z; sim.yaw = next.yaw; sim.y = ny;
  next.y = ny;
  st.cur = next; st.next = cur; cur = next;

  // ------------------------------------------------ estado para o resto do jogo
  fx = Math.sin(sim.yaw); fz = Math.cos(sim.yaw);
  sim.speed = sim.vx * fx + sim.vz * fz;
  sim.alt = sim.y - cur.floor;
  sim.air = sim.alt > AIR;
  sim.ground = cur.floor;
  const acc = clamp((sim.speed - before) / Math.max(dt, 1e-3) / K.accel, -1, 1);
  // os dutos inclinam até 35° conforme a aceleração
  sim.tilt = (sim.tilt || 0) + ((sim.air ? acc : 0) * 0.61 - (sim.tilt || 0)) * damp(5, dt);
  const pitch = sim.air ? acc * 0.06 + (sim.speed / vMax) * 0.03 : 0;
  sim.pitch += (pitch - sim.pitch) * damp(4, dt);
  const roll = sim.air ? clamp(-sim.yawRate * (0.08 + Math.abs(sim.speed) * 0.007), -0.25, 0.25) : 0;
  sim.roll += (roll - sim.roll) * damp(4, dt);
  sim.slip = Math.abs(vl);
  sim.throttle = canDrive ? clamp(0.3 * sim.rpm + 0.45 * Math.abs(fwdIn) + 0.3 * Math.max(0, vIn) + 0.1 * (sim.air ? 1 : 0), 0, 1) : 0;
  return res;
}

// ================================================================= V9 (F7): modelo
/** As 4 cores civis: grafite, branco-sujo, vinho e azul-petróleo. */
export const SPINNER_COLORS = Object.freeze(['#3a3d42', '#cfccc2', '#5e1a28', '#14505a']);
const TAXI_COLOR = '#c99a12', POLICE_BODY = '#0c0e13', POLICE_DOOR = '#e6e6e2';

/** Seções do casco, do bico à cauda: [z, fundo, quina, ombro, centro do convés, meia-largura no fundo, na quina, no ombro, cabine]. */
const HULL = [
  [2.45, 0.55, 0.62, 0.69, 0.71, 0.24, 0.44, 0.31],
  [2.30, 0.48, 0.62, 0.76, 0.80, 0.44, 0.70, 0.53],
  [1.95, 0.46, 0.68, 0.87, 0.93, 0.58, 0.90, 0.73],
  [1.62, 0.52, 0.72, 0.95, 1.01, 0.52, 0.92, 0.82],
  [1.27, 0.38, 0.71, 1.03, 1.09, 0.80, 1.01, 0.90],
  [1.25, 0.38, 0.71, 1.03, 1.09, 0.80, 1.01, 0.90, 1],
  [0.55, 0.36, 0.70, 1.02, 1.02, 0.84, 1.04, 0.93, 1],
  [-0.15, 0.36, 0.70, 1.02, 1.02, 0.84, 1.04, 0.93, 1],
  [-0.85, 0.37, 0.72, 1.05, 1.05, 0.84, 1.03, 0.92, 1],
  [-0.87, 0.37, 0.72, 1.06, 1.18, 0.84, 1.03, 0.92],
  [-1.30, 0.42, 0.75, 1.11, 1.21, 0.72, 0.98, 0.88],
  [-1.66, 0.52, 0.78, 1.11, 1.19, 0.52, 0.93, 0.82],
  [-2.02, 0.44, 0.76, 1.08, 1.14, 0.72, 0.96, 0.77],
  [-2.30, 0.49, 0.76, 1.03, 1.07, 0.68, 0.90, 0.69],
  [-2.45, 0.56, 0.76, 0.98, 1.01, 0.60, 0.80, 0.60],
];
const FLOOR = 0.46;
/** Vão das portas no casco (z) e a altura da soleira (quina + 5,5 cm). */
const DOOR_Z0 = 1.17, DOOR_Z1 = -0.80, SILL = 0.757;
/** Segmentos do anel entre a soleira e o peitoril, dos dois lados: onde há porta, o casco fica aberto. */
const DOOR_SEG = new Set([4, 5, 6, 7, 12, 13, 14, 15]);

/** Meio anel (lado +X), do fundo central ao topo central: 11 pontos [x, y]. */
function halfSection(S) {
  const [, yb, yc, yt, yd, wb, w, wt, cab] = S;
  const low = [[0, yb], [wb * 0.7, yb], [wb, yb + 0.04], [w * 0.975, yc - 0.075], [w, yc], [w * 0.965, yc + 0.055], [wt, yt], [wt - 0.09, yt + 0.022]];
  return cab
    ? [...low, [wt - 0.13, yt - 0.03], [wt - 0.17, FLOOR], [0, FLOOR]]
    : [...low, [wt * 0.62, yt + (yd - yt) * 0.75], [wt * 0.3, yd], [0, yd]];
}

/** Seção interpolada em z (para encostar peças na superfície do casco). */
function hullAt(z) {
  let i = 0;
  while (i < HULL.length - 2 && z < HULL[i + 1][0]) i++;
  const a = HULL[i], b = HULL[i + 1], t = Math.max(0, Math.min(1, (a[0] - z) / Math.max(1e-6, a[0] - b[0])));
  return a.slice(0, 8).map((v, k) => v + (b[k] - v) * t);
}
/** Meia-largura do casco na altura y em z. */
function hullX(z, y) {
  const [, yb, yc, yt, , wb, w, wt] = hullAt(z);
  const pts = [[wb, yb + 0.04], [w * 0.975, yc - 0.075], [w, yc], [w * 0.965, yc + 0.055], [wt, yt]];
  if (y <= pts[0][1]) return wb;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    if (y <= y1) return x0 + (x1 - x0) * (y - y0) / Math.max(1e-6, y1 - y0);
  }
  return wt;
}

// ------------------------------------------------ ajudantes de geometria (tudo sem índice: position, normal, uv)
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
function clean(g) {
  const out = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') out.deleteAttribute(k);
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  out.clearGroups();
  return out;
}
function place(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const out = clean(g);
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
  out.applyMatrix4(_m);
  return out;
}
/** Triângulos soltos (lista de [a, b, c]) com uv opcional. */
function tris(list, uvs) {
  const pos = [], uv = [];
  list.forEach((t, i) => { for (let k = 0; k < 3; k++) { pos.push(...t[k]); uv.push(...(uvs?.[i]?.[k] || [0, 0])); } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** Quadrilátero a-b-c-d com a face virada para `dir`. */
function quad(a, b, c, d, dir) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const flip = nx * dir[0] + ny * dir[1] + nz * dir[2] < 0;
  const list = flip ? [[a, d, c], [a, c, b]] : [[a, b, c], [a, c, d]];
  const U = [[0, 0], [1, 0], [1, 1], [0, 1]], uvs = flip ? [[U[0], U[3], U[2]], [U[0], U[2], U[1]]] : [[U[0], U[1], U[2]], [U[0], U[2], U[3]]];
  return tris(list, uvs);
}
/** Barra retangular entre dois pontos (frisos, colunas, vãos). */
function bar(a, b, w, h = w) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
  const g = clean(new THREE.BoxGeometry(w, h, len));
  _m.lookAt(_p.set(dx, dy, dz), _s0.set(0, 0, 0), _up);
  _m.setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  g.applyMatrix4(_m);
  return g;
}
const _s0 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const chain = (pts, w, h) => pts.slice(1).map((p, i) => bar(pts[i], p, w, h));
const merge = list => { const g = mergeGeometries(list, false); g.computeBoundingSphere(); return g; };
const mirrorX = p => [-p[0], p[1], p[2]];

// ------------------------------------------------ atlas (peças escuras, interior, telas, cores chapadas e letreiros)
const AW = 512, AH = 256;
const CELLS = {
  dark: [0, 0], fabric: [1, 0], floor: [2, 0], amber: [3, 0], stripe: [4, 0], c0: [5, 0], c1: [6, 0], c2: [7, 0],
  c3: [0, 1], taxi: [1, 1], black: [2, 1], white: [3, 1], glass: [4, 1], red: [5, 1], head: [6, 1], metal: [7, 1],
  scr1: [0, 2], scr2: [1, 2], scr3: [2, 2], signTaxi: [0, 3, 3], signPolice: [4, 3, 4],
};
function atlasMat() {
  const rect = k => { const [c, r, n = 1] = CELLS[k]; return [c * 64, r * 64, n * 64, 64]; };
  const flat = { dark: '#16171a', fabric: '#2d2b31', floor: '#0f1012', amber: '#d98a10', stripe: '#101012', c0: SPINNER_COLORS[0], c1: SPINNER_COLORS[1], c2: SPINNER_COLORS[2], c3: SPINNER_COLORS[3], taxi: TAXI_COLOR, black: POLICE_BODY, white: POLICE_DOOR, glass: '#223038', red: '#8a0f0c', head: '#dfe8ee', metal: '#6c737b' };
  const screen = (g, x, y, hue, seed) => {
    g.fillStyle = '#04141a'; g.fillRect(x, y, 64, 64);
    g.strokeStyle = hue; g.fillStyle = hue; g.lineWidth = 1.5;
    if (seed === 0) { for (const r of [9, 18, 27]) { g.beginPath(); g.arc(x + 32, y + 32, r, 0, Math.PI * 2); g.stroke(); } g.fillRect(x + 31, y + 6, 2, 52); g.fillRect(x + 6, y + 31, 52, 2); }
    else if (seed === 1) { for (let i = 0; i < 7; i++) g.fillRect(x + 6 + i * 8, y + 56 - (12 + (i * 17) % 36), 5, 12 + (i * 17) % 36); g.fillRect(x + 6, y + 8, 40, 3); }
    else { g.beginPath(); for (let i = 0; i <= 52; i += 4) g[i ? 'lineTo' : 'moveTo'](x + 6 + i, y + 34 + Math.sin(i * 0.35) * 14); g.stroke(); for (let i = 0; i < 3; i++) g.fillRect(x + 8, y + 6 + i * 6, 20 + i * 9, 2); }
  };
  const sign = (g, k, text, bg, fg) => {
    const [x, y, w, h] = rect(k);
    g.fillStyle = bg; g.fillRect(x, y, w, h);
    g.fillStyle = fg; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x + w / 2, y + h / 2 + 2);
  };
  const map = ctex('spinner-atlas', AW, AH, g => {
    g.fillStyle = '#16171a'; g.fillRect(0, 0, AW, AH);
    for (const [k, c] of Object.entries(flat)) { g.fillStyle = c; g.fillRect(...rect(k)); }
    // trama do banco
    const [fx, fy] = rect('fabric'); g.fillStyle = 'rgba(255,255,255,0.05)'; for (let i = 0; i < 64; i += 4) g.fillRect(fx, fy + i, 64, 1);
    screen(g, ...rect('scr1').slice(0, 2), '#4fd8ff', 0); screen(g, ...rect('scr2').slice(0, 2), '#ffb347', 1); screen(g, ...rect('scr3').slice(0, 2), '#6dff9c', 2);
    sign(g, 'signTaxi', 'TÁXI', '#f2c230', '#141414'); sign(g, 'signPolice', 'POLÍCIA', '#10141c', '#e8eef6');
  });
  const glow = ctex('spinner-atlas-glow', AW, AH, g => {
    g.fillStyle = '#000000'; g.fillRect(0, 0, AW, AH);
    for (const [k, c] of [['amber', '#ff9a10'], ['red', '#c01008'], ['head', '#e8f4ff']]) { g.fillStyle = c; g.fillRect(...rect(k)); }
    screen(g, ...rect('scr1').slice(0, 2), '#4fd8ff', 0); screen(g, ...rect('scr2').slice(0, 2), '#ffb347', 1); screen(g, ...rect('scr3').slice(0, 2), '#6dff9c', 2);
    sign(g, 'signTaxi', 'TÁXI', '#8a6c14', '#000000'); sign(g, 'signPolice', 'POLÍCIA', '#000000', '#8c9098');
  });
  return mat('spinner-atlas', () => new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: '#ffffff', emissiveIntensity: 1.5, roughness: 0.55, metalness: 0.25 }));
}
/** Aponta o uv da geometria para uma célula do atlas (cor chapada no centro; `fit` mapeia o uv 0..1 na célula inteira). */
function cell(g, name, fit = false) {
  const [c, r, n = 1] = CELLS[name], uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = fit ? 0.02 + uv.getX(i) * 0.96 : 0.5, v = fit ? 0.02 + uv.getY(i) * 0.96 : 0.5;
    uv.setXY(i, (c * 64 + u * n * 64) / AW, 1 - (r * 64 + (1 - v) * 64) / AH);
  }
  return g;
}

/** Pintura com verniz, riscos e fuligem (o verniz faz o manager tratar como lataria: queima junto com o veículo). */
function paintMat(color) {
  const tex = ctex('spinner-grime', 512, 512, (g, w, h) => {
    let seed = 41; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    // u dá a volta na seção (bordas = barriga): fuligem embaixo, mais forte na cauda
    for (const x0 of [0, w]) { const gr = g.createLinearGradient(x0, 0, x0 ? w * 0.72 : w * 0.28, 0); gr.addColorStop(0, 'rgba(20,18,16,0.55)'); gr.addColorStop(1, 'rgba(20,18,16,0)'); g.fillStyle = gr; g.fillRect(x0 ? w * 0.72 : 0, 0, w * 0.28, h); }
    for (let i = 0; i < 240; i++) { const x = r() * w, y = r() * h; g.fillStyle = `rgba(30,26,22,${0.03 + r() * 0.07})`; g.beginPath(); g.ellipse(x, y, 2 + r() * 14, 1 + r() * 8, r() * 3, 0, Math.PI * 2); g.fill(); }
    for (let i = 0; i < 150; i++) { const x = r() * w, y = r() * h; g.strokeStyle = r() < 0.6 ? `rgba(120,112,104,${0.25 + r() * 0.35})` : `rgba(255,255,255,${0.6})`; g.lineWidth = 0.6 + r() * 0.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 10, y + 6 + r() * 30); g.stroke(); }
  });
  return mat('spinpaint' + color, () => new THREE.MeshPhysicalMaterial({ color, map: tex, metalness: 0.45, roughness: 0.4, clearcoat: 0.9, clearcoatRoughness: 0.12 }));
}

// ------------------------------------------------ casco
/** Casco: faces de fora (pintura) e de dentro da cabine (atlas) separadas. */
function hullGeos() {
  const rings = HULL.map(S => {
    const h = halfSection(S), z = S[0];
    return [...h.map(([x, y]) => [x, y, z]), ...h.slice(1, -1).reverse().map(([x, y]) => [-x, y, z])];
  });
  const n = rings[0].length, m = rings.length, outer = [], outerUv = [], inner = [], innerUv = [];
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < n; i++) {
    const a = rings[j][i], b = rings[j][(i + 1) % n], c = rings[j + 1][i], d = rings[j + 1][(i + 1) % n];
    if (HULL[j][8] && HULL[j + 1][8] && DOOR_SEG.has(i)) continue;
    const inside = (HULL[j][8] || HULL[j + 1][8]) && i >= 7 && i <= 12;
    const u0 = i / n, u1 = (i + 1) / n, v0 = j / (m - 1), v1 = (j + 1) / (m - 1);
    (inside ? inner : outer).push([a, c, b], [b, c, d]);
    (inside ? innerUv : outerUv).push([[u0, v0], [u0, v1], [u1, v0]], [[u1, v0], [u0, v1], [u1, v1]]);
  }
  // tampas do bico e da cauda (leque)
  for (const [j, rev] of [[0, true], [m - 1, false]]) {
    const R = rings[j], c = [0, (HULL[j][1] + HULL[j][4]) / 2, HULL[j][0]];
    for (let i = 0; i < n; i++) {
      const a = R[i], b = R[(i + 1) % n];
      outer.push(rev ? [c, a, b] : [c, b, a]);
      outerUv.push([[0.5, j ? 1 : 0], [i / n, j ? 1 : 0], [(i + 1) / n, j ? 1 : 0]]);
    }
  }
  return { outer: toCreasedNormals(tris(outer, outerUv), 0.55), inner: toCreasedNormals(tris(inner, innerUv), 0.4) };
}

// pontos da cabine (lado +X); x do vidro lateral por altura
const sideX = y => 0.915 - (y - 1.03) * (0.915 - 0.63) / 0.66;
const WIN = {
  a0: [0, 1.10, 1.44], a: [0.89, 1.045, 1.27], b0: [0, 1.72, 0.66], b: [0.63, 1.665, 0.58],
  c0: [0, 1.74, -0.55], c: [0.63, 1.70, -0.53], d0: [0, 1.22, -1.29], d: [0.87, 1.115, -1.17], e: [0.905, 1.065, -0.82],
};

function glassGeo() {
  const W = WIN, out = [];
  for (const s of [1, -1]) {
    const f = p => (s > 0 ? p : mirrorX(p));
    out.push(quad(W.a0, f(W.a), f(W.b), W.b0, [s * 0.2, 0.7, 0.7]));      // para-brisa (vinco no meio)
    out.push(quad(W.c0, f(W.c), f(W.d), W.d0, [s * 0.2, 0.75, -0.6]));    // vidro traseiro
    out.push(clean(tris([s > 0 ? [W.e, W.d, W.c] : [mirrorX(W.e), mirrorX(W.c), mirrorX(W.d)]])));  // vigia traseira
  }
  return merge(out.map(clean));
}

/** Peças pintadas do casco: teto, colunas, para-lamas sobre os dutos e tomadas de ar. */
function paintGeos(hull) {
  const W = WIN, out = [hull];
  for (const s of [1, -1]) {
    const f = p => (s > 0 ? p : mirrorX(p));
    // teto abaulado (duas águas) e colunas
    const up = p => [p[0], p[1] + 0.035, p[2]];
    out.push(quad(up(W.b0), up(f(W.b)), up(f(W.c)), up(W.c0), [s * 0.1, 1, 0]), quad(W.b0, f(W.b), f(W.c), W.c0, [0, -1, 0]));
    out.push(quad(W.b0, f(W.b), up(f(W.b)), up(W.b0), [0, 0, 1]), quad(W.c0, f(W.c), up(f(W.c)), up(W.c0), [0, 0, -1]));
    out.push(bar(f(W.a), f(W.b), 0.075, 0.07), bar(f(W.b), f(W.c), 0.085, 0.08), bar(f(W.c), f(W.d), 0.1, 0.075), bar(f(W.e), f(W.c), 0.08, 0.07), bar(f(W.d0), f(W.d), 0.07, 0.05), bar(f(W.d), f(W.e), 0.07, 0.05));
  }
  // para-lamas em arco sobre os 4 dutos (perfil z,y extrudado em x)
  for (const z0 of [1.62, -1.66]) {
    const prof = [[0.56, 0.50], [0.47, 0.74], [0.26, 0.90], [-0.26, 0.90], [-0.47, 0.74], [-0.56, 0.50], [-0.40, 0.50], [-0.30, 0.66], [-0.15, 0.73], [0.15, 0.73], [0.30, 0.66], [0.40, 0.50]];
    for (const s of [1, -1]) {
      const shape = new THREE.Shape(prof.map(([z, y]) => new THREE.Vector2(z, y)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 1 });
      g.rotateY(-Math.PI / 2); // (z, y, extrusão) → (x = -extrusão, y, z)
      // a saia afina para fora: a peça acompanha o casco em cunha
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.13, y = p.getY(i); p.setXYZ(i, s * (0.90 + x - Math.max(0, y - 0.72) * 0.45), y, z0 + p.getZ(i)); }
      if (s < 0) for (let i = 0; i < p.count; i += 3) { const bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1); p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, bx, by, bz); }
      g.computeVertexNormals();
      out.push(clean(g));
    }
  }
  // batentes: o casco fecha entre o fim do vão (seções) e a borda da porta
  for (const s of [1, -1]) for (const [za, zb] of [[1.25, DOOR_Z0], [DOOR_Z1, -0.85]]) {
    const ys = [SILL, 0.89, 1.04];
    for (let k = 1; k < ys.length; k++) out.push(quad([s * hullX(za, ys[k - 1]), ys[k - 1], za], [s * hullX(zb, ys[k - 1]), ys[k - 1], zb], [s * hullX(zb, ys[k]), ys[k], zb], [s * hullX(za, ys[k]), ys[k], za], [s, 0, 0]));
  }
  // aletas das tomadas de ar e lábio superior
  for (const s of [1, -1]) {
    for (let i = 0; i < 4; i++) { const z = -0.93 - i * 0.085; out.push(bar([s * (hullX(z, 0.80) + 0.016), 0.80, z], [s * (hullX(z - 0.05, 0.99) + 0.016), 0.99, z - 0.05], 0.03, 0.03)); }
    out.push(bar([s * (hullX(-0.86, 1.015) + 0.02), 1.015, -0.86], [s * (hullX(-1.32, 1.04) + 0.02), 1.04, -1.32], 0.05, 0.035));
  }
  // aerofólio baixo na cauda cortada
  out.push(place(new THREE.BoxGeometry(1.36, 0.035, 0.2), 0, 1.09, -2.36, -0.16));
  return out;
}

/** Peças do atlas: interior, vãos de painel, grades, lâmpadas âmbar, trem de pouso à parte. */
function atlasGeos(inner, variant) {
  const out = [cell(inner, 'floor')];
  const add = (g, name) => out.push(cell(clean(g), name));
  // bancos: 2 na frente, 2 atrás
  for (const [x, z, back] of [[0.40, 0.36, -0.25], [-0.40, 0.36, -0.25], [0.38, -0.50, -0.24], [-0.38, -0.50, -0.24]]) {
    add(place(rbox(0.46, 0.11, 0.44, 0.04, 1), x, 0.555, z + 0.02), 'fabric');
    add(place(rbox(0.44, 0.52, 0.11, 0.045, 1), x, 0.86, z + back, -0.16), 'fabric');
    add(place(rbox(0.22, 0.15, 0.09, 0.035, 1), x, 1.19, z + back - 0.055, -0.12), 'fabric');
    add(place(box(0.07, 0.09, 0.4), x + 0.21, 0.62, z + 0.02), 'dark');
    add(place(box(0.07, 0.09, 0.4), x - 0.21, 0.62, z + 0.02), 'dark');
  }
  // painel com 3 telas emissivas, console e soleiras
  add(place(rbox(1.5, 0.16, 0.26, 0.05), 0, 0.955, 1.1, 0.12), 'dark');
  add(place(rbox(1.56, 0.04, 0.34, 0.015, 1), 0, 1.055, 1.12, 0.1), 'dark');
  for (const [x, name] of [[0.42, 'scr1'], [0, 'scr2'], [-0.42, 'scr3']]) out.push(cell(place(new THREE.PlaneGeometry(0.34, 0.17), x, 0.99, 0.945, 0.22, Math.PI), name, true));
  add(place(rbox(0.2, 0.2, 1.3, 0.04, 1), 0, 0.56, 0.1), 'dark');
  add(place(new THREE.PlaneGeometry(0.12, 0.22), 0, 0.664, 0.55, -Math.PI / 2), 'metal');
  // vão das portas: soleira até a parede de dentro e as faces dos batentes
  for (const s of [1, -1]) {
    const zs = [1.25, 0.55, -0.15, -0.85], inX = 0.73;
    for (let j = 1; j < zs.length; j++) out.push(cell(quad([s * hullX(zs[j - 1], SILL), SILL, zs[j - 1]], [s * hullX(zs[j], SILL), SILL, zs[j]], [s * inX, SILL, zs[j]], [s * inX, SILL, zs[j - 1]], [0, 1, 0]), 'dark'));
    for (const [z, d] of [[DOOR_Z0, -1], [DOOR_Z1, 1]]) out.push(cell(quad([s * inX, SILL, z], [s * hullX(z, SILL), SILL, z], [s * hullX(z, 1.04), 1.04, z], [s * inX, 1.04, z], [0, 0, d]), 'dark'));
  }
  // vãos entre painéis: contorno das portas, convés do bico e tampa traseira
  const gap = (pts, w = 0.014) => { for (const g of chain(pts, w, w)) out.push(cell(g, 'dark')); };
  for (const s of [1, -1]) {
    const side = (z, y, o = 0.006) => [s * (hullX(z, y) + o), y, z];
    gap([side(1.19, 1.03), side(1.19, 0.74), side(1.12, 0.52), side(0.45, 0.52), side(-0.15, 0.52), side(-0.80, 0.54), side(-0.82, 0.74), side(-0.82, 1.045)]);
    // friso da quina, do bico à cauda
    gap(HULL.filter(S => S[0] < -2 || S[0] > 1.9).filter(S => S[0] > 0).map(S => [s * (S[6] + 0.004), S[2], S[0]]), 0.026);
    gap(HULL.filter(S => S[0] < -1.9).map(S => [s * (S[6] + 0.004), S[2], S[0]]), 0.026);
    const deck = z => { const h = halfSection(hullAt(z)); return [6, 8, 9].map(i => [s * h[i][0], h[i][1] + 0.006, z]).concat([[0, h[10][1] + 0.006, z]]); };
    gap(deck(1.66)); gap(deck(-1.45));
    gap([1.66, 1.95, 2.30].map(z => { const h = halfSection(hullAt(z)); return [s * h[9][0], h[9][1] + 0.006, z]; }));
    // fundo das tomadas de ar
    out.push(cell(quad([s * (hullX(-0.89, 0.80) + 0.006), 0.80, -0.89], [s * (hullX(-1.3, 0.80) + 0.006), 0.80, -1.3], [s * (hullX(-1.3, 1.0) + 0.006), 1.0, -1.3], [s * (hullX(-0.89, 1.0) + 0.006), 1.0, -0.89], [s, 0, 0]), 'floor'));
    // âmbar lateral
    for (const [z, y] of [[2.12, 0.755], [-2.2, 0.90]]) add(place(new THREE.BoxGeometry(0.03, 0.035, 0.13), s * (hullX(z, y) + 0.008), y, z, 0, z > 0 ? -s * 0.6 : s * 0.35), 'amber');
    // soquete dos dutos
    for (const z of [1.62, -1.66]) add(place(cyl(0.11, 0.11, 0.24, 8), s * 0.62, 0.55, z, 0, 0, Math.PI / 2), 'dark');
  }
  // grade do bico, saída traseira e molduras das lâmpadas
  add(place(new THREE.BoxGeometry(0.56, 0.055, 0.02), 0, 0.605, 2.455), 'dark');
  add(place(new THREE.BoxGeometry(0.8, 0.055, 0.03), 0, 0.665, 2.447), 'dark');
  add(place(new THREE.BoxGeometry(1.42, 0.12, 0.03), 0, 0.90, -2.458), 'dark');
  for (let i = -3; i <= 3; i++) add(place(new THREE.BoxGeometry(0.09, 0.14, 0.03), i * 0.13, 0.70, -2.452), i % 2 ? 'metal' : 'dark');
  // borrachas do para-brisa e do vidro traseiro
  for (const s of [1, -1]) { const f = p => (s > 0 ? p : mirrorX(p)); out.push(cell(bar(WIN.a0, f(WIN.a), 0.05, 0.035), 'dark'), cell(bar(WIN.a0, WIN.b0, 0.014, 0.014), 'dark')); }
  if (variant === 'taxi') {
    for (const s of [1, -1]) {
      const zs = [1.62, 1.27, 0.55, -0.15, -0.85, -1.3, -1.66, -2.02]; // só onde o ombro passa de 0,9 m
      for (let i = 1; i < zs.length; i++) { const a = zs[i - 1], b = zs[i]; if (a <= 1.19 && b >= -0.85) continue; out.push(cell(quad([s * (hullX(a, 0.80) + 0.008), 0.80, a], [s * (hullX(b, 0.80) + 0.008), 0.80, b], [s * (hullX(b, 0.90) + 0.008), 0.90, b], [s * (hullX(a, 0.90) + 0.008), 0.90, a], [s, 0, 0]), 'stripe')); }
    }
    add(place(rbox(0.66, 0.19, 0.2, 0.04), 0, 1.875, 0.02), 'dark');
    for (const [z, ry] of [[0.125, 0], [-0.085, Math.PI]]) out.push(cell(place(new THREE.PlaneGeometry(0.58, 0.14), 0, 1.875, z, 0, ry), 'signTaxi', true));
  }
  if (variant === 'police') {
    add(place(rbox(1.1, 0.055, 0.26, 0.02), 0, 1.795, 0.02), 'dark');
    for (const s of [1, -1]) out.push(cell(place(new THREE.PlaneGeometry(0.66, 0.15), s * (hullX(-1.66, 0.99) + 0.075), 0.985, -1.68, 0, s * Math.PI / 2), 'signPolice', true));
    out.push(cell(place(new THREE.PlaneGeometry(0.7, 0.16), 0, 1.16, -2.20, -Math.PI / 2 + 0.2, 0, Math.PI), 'signPolice', true));
  }
  return out;
}

/** Porta (lado s): chapa de fora e de dentro acompanhando o casco, moldura pintada e vidro; dobradiça na frente. */
function buildDoor(root, s, paint) {
  const zH = 1.2, yH = 1.04, hinge = [s * hullX(zH, yH), yH, zH];
  const door = part(root, s > 0 ? 'doorL' : 'doorR', ...hinge);
  const rel = p => [p[0] - hinge[0], p[1] - hinge[1], p[2] - hinge[2]];
  const zs = [1.17, 0.55, -0.15, -0.80], ys = [0.54, 0.72, 0.88, 1.045];
  const zAt = (j, y) => (j === 0 && y < 0.6 ? 1.10 : zs[j]);
  const skin = [];
  const pt = (j, k, o) => rel([s * (hullX(zAt(j, ys[k]), ys[k]) + o), ys[k], zAt(j, ys[k])]);
  for (let j = 0; j < zs.length - 1; j++) for (let k = 0; k < ys.length - 1; k++) {
    skin.push(quad(pt(j, k, 0.028), pt(j + 1, k, 0.028), pt(j + 1, k + 1, 0.028), pt(j, k + 1, 0.028), [s, 0, 0]));
    skin.push(quad(pt(j, k, 0.012), pt(j + 1, k, 0.012), pt(j + 1, k + 1, 0.012), pt(j, k + 1, 0.012), [-s, 0, 0]));
  }
  for (let j = 0; j < zs.length - 1; j++) for (const [k, d] of [[0, -1], [ys.length - 1, 1]]) skin.push(quad(pt(j, k, 0.012), pt(j + 1, k, 0.012), pt(j + 1, k, 0.028), pt(j, k, 0.028), [0, d, 0]));
  for (let k = 0; k < ys.length - 1; k++) for (const [j, d] of [[0, 1], [zs.length - 1, -1]]) skin.push(quad(pt(j, k, 0.012), pt(j, k + 1, 0.012), pt(j, k + 1, 0.028), pt(j, k, 0.028), [0, 0, d]));
  // moldura do vidro e maçaneta embutida
  const frame = [[1.19, 1.045], [0.56, 1.655], [-0.49, 1.69], [-0.77, 1.075]].map(([z, y]) => rel([s * (sideX(y) + 0.022), y, z]));
  for (const g of chain([...frame, frame[0]], 0.045, 0.05)) skin.push(g);
  skin.push(place(new THREE.BoxGeometry(0.03, 0.035, 0.17), ...rel([s * (hullX(-0.55, 0.9) + 0.035), 0.9, -0.55])));
  const body = P(door, merge(skin.map(clean)), paint);
  const gl = [[1.16, 1.06], [0.55, 1.635], [-0.48, 1.67], [-0.74, 1.085]].map(([z, y]) => rel([s * (sideX(y) + 0.012), y, z]));
  P(door, merge([clean(quad(gl[0], gl[1], gl[2], gl[3], [s, 0.3, 0]))]), M.glass()).castShadow = false;
  door.userData.axis = 'x'; door.userData.angle = 1.22; door.userData.dir = 1; door.userData.side = s;
  return { door, body };
}

// ------------------------------------------------ dutos, chamas, trem e manche
const DUCT_R = 0.26, DUCT_AT = [[0.80, 0.42, 1.62], [-0.80, 0.42, 1.62], [0.80, 0.42, -1.66], [-0.80, 0.42, -1.66]];
function ductGeo() {
  return geo('spinner:duct', () => {
    const out = [cell(clean(new THREE.LatheGeometry([[0.205, -0.155], [0.238, -0.12], [0.262, -0.01], [0.27, 0.09], [0.248, 0.14], [0.212, 0.125], [0.198, 0.04], [0.178, -0.09], [0.205, -0.155]].map(p => new THREE.Vector2(...p)), 18)), 'dark')];
    out.push(cell(clean(new THREE.LatheGeometry([[0.268, 0.02], [0.284, 0.035], [0.284, 0.075], [0.268, 0.09]].map(p => new THREE.Vector2(...p)), 18)), 'metal'));
    out.push(cell(place(cyl(0.05, 0.035, 0.1, 8), 0, -0.02, 0), 'metal'));
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; out.push(cell(place(new THREE.BoxGeometry(0.155, 0.075, 0.014), Math.cos(a) * 0.115, -0.015, -Math.sin(a) * 0.115, 0.55, a, 0), 'metal')); }
    return merge(out);
  });
}
function flameGeo() {
  return geo('spinner:flame', () => {
    const g = new THREE.ConeGeometry(0.155, 1, 14, 4, true).rotateX(Math.PI).translate(0, -0.5, 0);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const k = Math.pow(Math.max(0, 1 + p.getY(i)), 1.6); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
}
const ringMat = (taxi, on) => mat(`spinner-ring${taxi ? 'T' : ''}${on ? 1 : 0}`, () => new THREE.MeshStandardMaterial({ color: on ? (taxi ? '#ffcf7a' : '#bfe8ff') : '#1c252b', emissive: taxi ? '#ff9a14' : '#3fc4ff', emissiveIntensity: on ? 4 : 0.08, roughness: 0.3 }));
const flameMat = taxi => mat('spinner-flame' + (taxi ? 'T' : ''), () => new THREE.MeshBasicMaterial({ color: taxi ? '#ff9422' : '#4cc2ff', vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));

function buildThrusters(root, taxi, atlas) {
  const make = (g, m, name) => {
    const im = new THREE.InstancedMesh(g, m, DUCT_AT.length);
    im.name = name; im.userData.noMerge = true;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(im);
    return im;
  };
  const duct = make(ductGeo(), atlas, 'ducts'), glow = make(geo('spinner:ring', () => new THREE.TorusGeometry(0.19, 0.022, 5, 18).rotateX(Math.PI / 2)), ringMat(taxi, false), 'rings'), flame = make(flameGeo(), flameMat(taxi), 'flames');
  duct.castShadow = true;
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), o = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3(), m = new THREE.Matrix4(), X = new THREE.Vector3(1, 0, 0);
  let lastTilt = NaN, lastLen = NaN;
  const pose = (tilt, len) => {
    if (Math.abs(tilt - lastTilt) < 0.004 && Math.abs(len - lastLen) < 0.006) return;
    lastTilt = tilt; lastLen = len;
    q.setFromAxisAngle(X, tilt); // bocal para trás ao acelerar
    for (let i = 0; i < DUCT_AT.length; i++) {
      p.fromArray(DUCT_AT[i]);
      duct.setMatrixAt(i, m.compose(p, q, one));
      glow.setMatrixAt(i, m.compose(o.set(0, -0.125, 0).applyQuaternion(q).add(p), q, one));
      flame.setMatrixAt(i, m.compose(o.set(0, -0.15, 0).applyQuaternion(q).add(p), q, sc.set(1, Math.max(0.001, len), 1)));
    }
    duct.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = flame.instanceMatrix.needsUpdate = true;
  };
  pose(0, 0.2);
  for (const im of [duct, glow, flame]) { im.computeBoundingSphere(); im.boundingSphere.radius += 1; }
  flame.visible = false;
  return { duct, glow, flame, pose };
}

/** Trem de pouso: 3 sapatas (uma no bico, duas atrás). */
function gearGeo() {
  return geo('spinner:gear', () => {
    const out = [];
    for (const [x, z] of [[0, 1.55], [0.46, -1.15], [-0.46, -1.15]]) {
      out.push(cell(place(cyl(0.035, 0.035, 0.36, 8), x, 0.24, z), 'metal'));
      out.push(cell(place(cyl(0.055, 0.055, 0.14, 8), x, 0.37, z), 'dark'));
      out.push(cell(place(cyl(0.12, 0.15, 0.055, 10), x, 0.028, z), 'dark'));
      out.push(cell(bar([x, 0.36, z - 0.2], [x, 0.09, z], 0.025, 0.025), 'metal'));
    }
    return merge(out);
  });
}
function yokeGeo() {
  return geo('spinner:yoke', () => merge([
    cell(place(tor(0.13, 0.022, 6, 16, Math.PI * 1.3), 0, 0, 0, 0, 0, -Math.PI * 1.15), 'dark'),
    cell(place(new THREE.BoxGeometry(0.2, 0.03, 0.03)), 'metal'),
    cell(bar([0, 0, 0], [0, -0.06, 0.2], 0.035, 0.035), 'dark'),
  ]));
}

/** Modelo de longe: uma malha só, no material do atlas (≤ 1,5 mil triângulos). */
function farGeo(variant, colorCell) {
  return geo(`spinner:far:${variant}:${colorCell}`, () => {
    const secs = [0, 2, 4, 10, 12, 14].map(i => HULL[i]);
    const rings = secs.map(S => { const [z, yb, yc, yt, yd, wb, w, wt] = S; return [[0, yb, z], [wb, yb + 0.04, z], [w, yc, z], [wt, yt, z], [0, yd, z], [-wt, yt, z], [-w, yc, z], [-wb, yb + 0.04, z]]; });
    const list = [], n = 8;
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = rings[j][i], b = rings[j][(i + 1) % n], c = rings[j + 1][i], d = rings[j + 1][(i + 1) % n]; list.push([a, c, b], [b, c, d]); }
    for (const [j, rev] of [[0, true], [rings.length - 1, false]]) { const c = [0, (secs[j][1] + secs[j][4]) / 2, secs[j][0]]; for (let i = 0; i < n; i++) list.push(rev ? [c, rings[j][i], rings[j][(i + 1) % n]] : [c, rings[j][(i + 1) % n], rings[j][i]]); }
    const out = [cell(tris(list), colorCell)];
    const W = WIN;
    for (const s of [1, -1]) {
      const f = p => (s > 0 ? p : mirrorX(p));
      out.push(cell(quad(W.a0, f(W.a), f(W.b), W.b0, [s * 0.2, 0.7, 0.7]), 'glass'), cell(quad(W.b0, f(W.b), f(W.c), W.c0, [0, 1, 0]), colorCell), cell(quad(W.c0, f(W.c), f(W.d), W.d0, [0, 0.7, -0.6]), 'glass'));
      out.push(cell(quad(f(W.a), f(W.b), f(W.c), f(W.d), [s, 0.2, 0]), 'glass'));
      for (const z of [1.62, -1.66]) {
        out.push(cell(place(cyl(0.27, 0.22, 0.28, 8), s * 0.80, 0.42, z), 'dark'));
        out.push(cell(place(new THREE.BoxGeometry(0.28, 0.2, 0.9), s * 0.92, 0.78, z), colorCell));
      }
      out.push(cell(place(new THREE.PlaneGeometry(0.28, 0.05), s * 0.22, 0.665, 2.47), 'head'));
    }
    out.push(cell(place(new THREE.PlaneGeometry(1.34, 0.07), 0, 0.90, -2.48, 0, Math.PI), 'red'));
    if (variant === 'taxi') out.push(cell(place(new THREE.BoxGeometry(0.66, 0.19, 0.2), 0, 1.875, 0.02), 'amber'));
    if (variant === 'police') { out.push(cell(place(new THREE.BoxGeometry(0.5, 0.1, 0.24), 0.28, 1.83, 0.02), 'red'), cell(place(new THREE.BoxGeometry(0.5, 0.1, 0.24), -0.28, 1.83, 0.02), 'c3')); }
    return merge(out.map(g => (g.index || !g.attributes.normal ? clean(g) : g)));
  });
}

/** A cor civil permitida mais próxima da pedida. */
function civilColor(c) {
  if (!c) return 0;
  const want = new THREE.Color(c);
  let best = 0, d = Infinity;
  SPINNER_COLORS.forEach((x, i) => { const k = new THREE.Color(x), v = (k.r - want.r) ** 2 + (k.g - want.g) ** 2 + (k.b - want.b) ** 2; if (v < d) { d = v; best = i; } });
  return best;
}

/** Spinner: variant 'civil' | 'taxi' | 'police'. → { root, parts, meta } (formato de vehicles/models.js). */
export function buildSpinner({ variant = 'civil', color } = {}) {
  const taxi = variant === 'taxi', police = variant === 'police';
  const idx = civilColor(color);
  const body = police ? POLICE_BODY : taxi ? TAXI_COLOR : SPINNER_COLORS[idx];
  const colorCell = police ? 'black' : taxi ? 'taxi' : 'c' + idx;
  const root = new THREE.Group();
  const atlas = atlasMat(), paint = paintMat(body), doorPaint = police ? paintMat(POLICE_DOOR) : paint;
  const parts = { doors: [], lamps: {}, paintMeshes: [] };

  const hm = P(root, geo('spinner:paint', () => merge(paintGeos(hullGeos().outer).map(clean))), paint);
  parts.paintMeshes.push(hm);
  P(root, geo('spinner:atlas:' + variant, () => merge(atlasGeos(hullGeos().inner, variant))), atlas);
  P(root, geo('spinner:glass', glassGeo), M.glass()).castShadow = false;
  for (const s of [1, -1]) { const d = buildDoor(root, s, doorPaint); parts.doors.push(d.door); parts.paintMeshes.push(d.body); }

  // lâmpadas: 2 tiras brancas na frente, 1 barra vermelha atrás
  const head = P(root, geo('spinner:head', () => merge([1, -1].map(s => place(new THREE.BoxGeometry(0.28, 0.034, 0.022), s * 0.23, 0.665, 2.462)))), M.lamp('head0'));
  const tail = P(root, geo('spinner:tail', () => merge([place(new THREE.BoxGeometry(1.34, 0.055, 0.022), 0, 0.915, -2.476)])), M.lamp('tail0'));
  head.castShadow = tail.castShadow = false; head.name = 'lampHead'; tail.name = 'lampTail';
  parts.lamps.head = head; parts.lamps.tail = tail;
  if (police) {
    const r = P(root, geo('spinner:beacon-r', () => merge([place(rbox(0.5, 0.095, 0.22, 0.04), 0.28, 1.86, 0.02)])), M.lamp('red0'));
    const b = P(root, geo('spinner:beacon-b', () => merge([place(rbox(0.5, 0.095, 0.22, 0.04), -0.28, 1.86, 0.02)])), M.lamp('blue0'));
    r.castShadow = b.castShadow = false; r.name = 'beaconR'; b.name = 'beaconB';
    parts.lamps.beaconR = r; parts.lamps.beaconB = b;
  }

  const gear = P(root, gearGeo(), atlas); gear.name = 'gear'; gear.userData.noMerge = true;
  const yoke = part(root, 'steer', 0.40, 0.95, 0.80);
  noShadowMesh(P(yoke, yokeGeo(), atlas));
  parts.steer = yoke;
  const thr = buildThrusters(root, taxi, atlas);

  const far = P(root, farGeo(variant, colorCell), atlas);
  far.name = 'far'; far.visible = false; far.userData.noMerge = true; far.castShadow = true;
  parts.far = far;
  parts.gear = gear;
  parts.thrusters = thr;

  let tilt = 0, gearUp = 0, power = 0;
  parts.animate = S => {
    const dt = Math.min(0.1, S.dt || 0.016), x = S.extra || {};
    const on = (S.rpm || 0) > 0.05 && !S.vehicle?.wreck;
    tilt += ((on ? x.tilt || 0 : 0) - tilt) * Math.min(1, dt * 6);
    // trem recolhe acima de 1,5 m
    const up = (x.alt || 0) > 1.5 ? 1 : 0;
    if (gearUp !== up) { gearUp = up > gearUp ? Math.min(1, gearUp + dt * 1.6) : Math.max(0, gearUp - dt * 1.6); gear.position.y = gearUp * 0.34; gear.visible = gearUp < 0.999; }
    power = on ? Math.min(1, (S.rpm || 0) * (0.4 + Math.abs(tilt) / 0.61 * 0.4 + (x.air ? 0.2 : 0))) : 0;
    thr.flame.visible = on;
    const want = ringMat(taxi, on);
    if (thr.glow.material !== want) thr.glow.material = want;
    thr.pose(tilt, on ? (0.2 + 0.7 * power) * (1 + Math.sin((S.t || 0) * 37) * 0.04) : 0.2);
  };

  const seat = (x, z, pose, label, extra = {}) => ({ pos: [x, 0.60, z], pose, door: x > 0 ? 0 : 1, exit: [x > 0 ? 1.75 : -1.75, 0, z], label, headY: 1.66, ...extra });
  const meta = {
    type: 'spinner',
    seats: [seat(0.40, 0.36, 'drive', 'Piloto', { grip: [0.40, 0.95, 0.80] }), seat(-0.40, 0.36, 'sit', 'Carona'), seat(0.38, -0.48, 'sit', 'Traseiro esq.'), seat(-0.38, -0.48, 'sit', 'Traseiro dir.')],
    doorLabels: ['porta esquerda', 'porta direita'],
    size: [SPINNER.wid, SPINNER.hgt, SPINNER.len],
    headlight: [0, 0.66, 2.52], lightAngle: 0.55, lightRange: 55, lightPower: 120, smoke: [0, 1.2, -2.1],
    cam: { dist: 9.5, height: 3.2, look: 1.1 }, phys: { maxSpeed: SPINNER.vMax, accel: SPINNER.accel }, fuel: 120, hp: 130,
    sound: 'rotor', horn: 'car', key: true, lights: true, signals: false, siren: police, skill: 'piloting',
    trunkSlots: 6, trunkLabel: 'porta-malas', noLid: true, boxes: [[0, 0, 1.05, 2.45, 0.35, 1.75]],
    boardTime: 1.2, boardAnim: 'enter_car', exitAnim: 'exit_car',
  };
  return { root, parts, meta };
}
const noShadowMesh = o => { o.castShadow = false; return o; };
