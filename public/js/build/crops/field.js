// V9 (4.3, P3): CAMPO de plantação = solo com sulcos (1 desenho) + 3 InstancedMesh (perto, médio, longe). A cada 1,5 m de
// câmera, no máximo 1 campo por quadro redistribui as plantas entre os níveis (histerese de 1 m; quem troca de nível cresce de
// 0,85 a 1 em 0,3 s). Só o nível perto faz sombra (parada: material de profundidade padrão) e nenhum entra na sombra das tochas.
// Também: arrozal (diques de barro arredondados com capim + touceiras). mods/crops.js dá a altura do chão, a câmera e o laço.
import * as THREE from 'three';
import { grp } from '../kit3d.js';
import { newOut, patch, toGeometry, leafStrip, rgb, prng } from '../plantKit.js';
import { noPointShadow } from '../../engine/optimize.js';
import { cropMat, atlasUV, TINT } from './atlas.js';
import { CROPS, cropKind, plantGeometry, STAGES } from './plants.js';

export { CROPS };

const TAU = Math.PI * 2;
const GROW_S = 0.3;            // duração do "crescer" de quem troca de nível
const STEP2 = 1.5 * 1.5;       // câmera andou 1,5 m → redistribui
const ALL_FAR = 45;            // além disso: tudo longe, sem trabalho

let heightSource = null, cameraSource = null;
export function setCropHeightSource(fn) { heightSource = typeof fn === 'function' ? fn : null; }
export function setCropCameraSource(fn) { cameraSource = typeof fn === 'function' ? fn : null; }

/** Campos vivos (na ordem de criação) — usado pelo laço e pelos testes. */
export const cropFields = [];
export const cropStats = { redist: [], rebuilt: 0 };

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hashStr = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h >>> 0; };
const hash2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const tri = v => { const f = v / 2 - Math.floor(v / 2); return 1 - Math.abs(f * 2 - 1); };   // ida e volta 0..1 (terra sem emenda)

// ---------------------------------------------------------------- contorno (poly)
function normPoly(p) {
  if (!Array.isArray(p)) return null;
  const out = p.filter(q => Array.isArray(q) && Number.isFinite(+q[0]) && Number.isFinite(+q[1])).map(q => [+q[0], +q[1]]);
  return out.length >= 3 ? out : null;
}
function inPoly(poly, x, z) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function edgeDist(poly, x, z) {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return d;
}

// ---------------------------------------------------------------- relevo e posição no mundo
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();

/** Posição/giro/escala do campo: o root da view quando já está na cena; antes disso, a entidade. */
function readPose(F) {
  const root = F.object.parent;
  if (root) { F.pose.compose(root.position, root.quaternion, root.scale); return; }
  const e = F.entity;
  if (!e?.position) { F.pose.identity(); return; }
  _p.set(e.position[0], e.position[1], e.position[2]);
  _e.set(e.rotation?.[0] || 0, e.rotation?.[1] || 0, e.rotation?.[2] || 0); _q.setFromEuler(_e);
  _s.set(e.scale?.[0] || 1, e.scale?.[1] || 1, e.scale?.[2] || 1);
  F.pose.compose(_p, _q, _s);
}
const PROBES = [[0, 0], [-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]];
/** Altura local do chão em (x, z) local; 0 quando não há terreno. */
function groundAt(F, x, z) {
  if (F.flat || !heightSource) return 0;
  _v.set(x, 0, z).applyMatrix4(F.pose);
  const h = heightSource(_v.x, _v.z);
  if (!Number.isFinite(h)) return 0;
  const el = F.pose.elements;
  return (h - el[13]) / (Math.hypot(el[4], el[5], el[6]) || 1);
}
const probeSig = F => { let s = 0, k = 1; for (const [x, z] of PROBES) s += groundAt(F, x * F.W, z * F.D) * (k += 0.37); return s; };

// ---------------------------------------------------------------- solo com sulcos
/** Camalhão: período P (várias fileiras estreitas dividem um só) e meia-largura do topo plano. */
function ridgeOf(row, nRows) {
  const k = row >= 0.6 ? 1 : Math.ceil(0.66 / row - 1e-6);
  return { P: row * k, c0: -(nRows - 1) * row / 2 + (k - 1) * row / 2, plateau: k > 1 ? (k - 1) / (2 * k) : 0.1 };
}
function soilY(F, x, z) {
  const { P, c0, plateau } = F.ridge;
  const u = Math.abs((((z - c0) / P + 0.5) % 1 + 1) % 1 - 0.5);
  const crest = 0.15 + 0.03 * Math.sin(x * 1.7 + Math.round((z - c0) / P) * 2.1);
  const y = 0.06 + (crest - 0.06) * (1 - sstep(plateau, 0.5, u));
  const d = Math.min(x + F.W / 2, F.W / 2 - x, z + F.D / 2, F.D / 2 - z);
  return -0.1 + (y + 0.1) * sstep(0, 0.4, d);   // borda que afunda 10 cm no terreno em 0,4 m
}
const uniq = list => { const s = list.sort((a, b) => a - b), out = [s[0]]; for (let i = 1; i < s.length; i++) if (s[i] - out[out.length - 1] > 0.04) out.push(s[i]); else if (i === s.length - 1) out[out.length - 1] = s[i]; return out; };
function samples(half, step, origin = 0) {
  const l = [-half, half, -half + 0.4, half - 0.4];
  for (let v = origin + Math.ceil((-half - origin) / step) * step; v < half; v += step) l.push(v);
  return uniq(l.filter(v => v >= -half && v <= half));
}

/** Acrescenta uma grade do solo a `out` (xs × zs). */
function soilGrid(F, out, xs, zs) {
  const P = [], C = [], U = [], T = [], { P: per, c0 } = F.ridge, nx = xs.length;
  for (const z of zs) for (const x of xs) {
    const edge = Math.min(x + F.W / 2, F.W / 2 - x, z + F.D / 2, F.D / 2 - z);
    const n = hash2(Math.round(x * 20), Math.round(z * 20));
    const base = soilY(F, x, z), y = base + (edge > 0.05 ? (n - 0.5) * 0.03 : 0);
    P.push([x, y + groundAt(F, x, z), z]);
    const k = (0.74 + 0.4 * clamp((base - 0.05) / 0.11, 0, 1)) * (0.93 + 0.14 * hash2(x * 3.1, z * 2.7));
    C.push([k, k, k]);
    U.push(atlasUV('soil', tri(x), tri((z - c0) / per)));
  }
  for (let i = 0; i + 1 < zs.length; i++) for (let j = 0; j + 1 < nx; j++) {
    if (F.poly && !inPoly(F.poly, (xs[j] + xs[j + 1]) / 2, (zs[i] + zs[i + 1]) / 2)) continue;
    const a = i * nx + j, b = a + 1, c = a + nx, d = c + 1;
    T.push([a, c, b], [b, c, d]);
  }
  patch(out, P, T, C, { up: [0, 1, 0], uv: U });
}

/** Solo do campo: índice fino (perto) seguido de um grosso (longe), trocados por drawRange. */
function soilGeometry(F) {
  const out = newOut({ aSway: 4, aCrop: 3 });
  const { P, c0 } = F.ridge;
  soilGrid(F, out, samples(F.W / 2, 0.5), samples(F.D / 2, P / 4, c0));
  const fine = out.idx.length;
  soilGrid(F, out, samples(F.W / 2, 2), samples(F.D / 2, P / 2, c0));
  const g = toGeometry(out, { indexed: true });
  g.userData.fine = fine; g.userData.coarse = out.idx.length - fine;
  return g;
}

// ---------------------------------------------------------------- plantas
/** Posições, giros, tamanhos e cores (uma vez por construção; refeito se o campo mudar de lugar ou o relevo mudar). */
function layout(F) {
  const c = CROPS[F.kind], R = prng(F.seed * 2654435761 + 17);
  const mx = clamp(c.step / 2, 0.2, 0.55), mz = clamp(c.row / 2, 0.2, 0.45), inset = F.paddy ? 0.5 : 0;
  const nz = Math.max(1, Math.floor((F.D - 2 * Math.max(mz, inset)) / c.row) + 1);
  const nx = Math.max(1, Math.floor((F.W - 2 * Math.max(mx, inset)) / c.step) + 1);
  if (!F.paddy) F.ridge = ridgeOf(c.row, nz);
  const list = [];
  for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) {
    const r1 = R(), r2 = R(), r3 = R(), r4 = R(), r5 = R(), r6 = R();
    const x = (j - (nx - 1) / 2) * c.step + (r1 - 0.5) * c.step * 0.22;
    const z = (i - (nz - 1) / 2) * c.row + (r2 - 0.5) * Math.min(0.06, c.row * 0.2);
    if (F.poly && (!inPoly(F.poly, x, z) || edgeDist(F.poly, x, z) < 0.3)) continue;
    // milho: as duas fileiras de folhas ficam mais ou menos atravessadas na fileira; o resto gira à vontade
    const yaw = F.kind === 'corn' ? Math.PI / 2 + (r3 - 0.5) * 1.8 + (r3 > 0.5 ? Math.PI : 0) : r3 * TAU;
    list.push([x, z, yaw, 0.9 + 0.2 * r4, 0.9 + 0.2 * r5, r6, R()]);
  }
  const n = list.length;
  F.n = n;
  F.pos = new Float32Array(n * 3); F.mats = new Float32Array(n * 16); F.cols = new Float32Array(n * 3);
  list.forEach(([x, z, yaw, s, sy, hue, bright], i) => {
    const y = F.paddy ? 0.0 : soilY(F, x, z) + groundAt(F, x, z) - 0.012;
    F.pos[i * 3] = x; F.pos[i * 3 + 1] = y; F.pos[i * 3 + 2] = z;
    _e.set(0, yaw, 0); _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(s, sy, s));
    _m.toArray(F.mats, i * 16);
    const k = 0.92 + 0.16 * bright, h = (hue - 0.5) * 0.12;   // ±8% de brilho e ±3° de matiz
    F.cols[i * 3] = k * (1 + h); F.cols[i * 3 + 1] = k; F.cols[i * 3 + 2] = k * (1 - h);
  });
}

function fieldBounds(F) {
  const c = CROPS[F.kind];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < F.n; i++) { const y = F.pos[i * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
  if (!F.n) lo = hi = 0;
  const pad = 0.9;
  F.box.min.set(-F.W / 2 - pad, lo - 0.3, -F.D / 2 - pad);
  F.box.max.set(F.W / 2 + pad, hi + c.h * 1.2 + 0.2, F.D / 2 + pad);
  F.box.getBoundingSphere(F.sphere);
  // a esfera (descarte por câmera) tem folga para o vento e o pisoteio; a caixa é a do campo, W×D: é ela que o editor, a
  // seleção e a colocação medem (Box3.setFromObject lê a boundingBox das instanciadas)
  const tight = new THREE.Box3(new THREE.Vector3(-F.W / 2, lo, -F.D / 2), new THREE.Vector3(F.W / 2, hi + c.h * 1.05, F.D / 2));
  for (const m of F.meshes) { m.boundingBox = tight.clone(); m.boundingSphere = F.sphere.clone(); }
}

/** Nível de uma planta pela distância² à câmera, com histerese de 1 m. t = [(perto−0,5)², (perto+0,5)², (médio−0,5)², (médio+0,5)²]. */
function levelFor(l, d2, t) {
  if (l === 0) return d2 > t[1] ? (d2 > t[3] ? 2 : 1) : 0;
  if (l === 1) return d2 < t[0] ? 0 : d2 > t[3] ? 2 : 1;
  return d2 < t[2] ? (d2 < t[0] ? 0 : 1) : 2;
}

function flag(attr, len) { attr.clearUpdateRanges(); attr.addUpdateRange(0, len); attr.needsUpdate = true; }

/**
 * Redistribui as plantas entre os três níveis pela distância à câmera (coordenadas locais). `now` (s) liga o "crescer"
 * de quem trocou de nível; sem ele (primeira montagem) não há transição.
 */
function distribute(F, cam, now = 0, force = false) {
  const [near, mid] = CROPS[F.kind].lod;
  const t = [(near - 0.5) ** 2, (near + 0.5) ** 2, (mid - 0.5) ** 2, (mid + 0.5) ** 2];
  const { n, pos, level, slot, mats, cols, who, used } = F, cx = cam.x, cy = cam.y - 0.3, cz = cam.z;
  const M = [F.meshes[0].instanceMatrix.array, F.meshes[1].instanceMatrix.array, F.meshes[2].instanceMatrix.array];
  const C = [F.meshes[0].instanceColor.array, F.meshes[1].instanceColor.array, F.meshes[2].instanceColor.array];
  // só giro em Y + escala + posição: o resto da matriz é sempre o da identidade com que o InstancedMesh nasce
  const put = (l, s, i) => {
    const a = M[l], c = C[l], o = s * 16, q = i * 16;
    a[o] = mats[q]; a[o + 2] = mats[q + 2]; a[o + 5] = mats[q + 5]; a[o + 8] = mats[q + 8]; a[o + 10] = mats[q + 10];
    a[o + 12] = mats[q + 12]; a[o + 13] = mats[q + 13]; a[o + 14] = mats[q + 14];
    c[s * 3] = cols[i * 3]; c[s * 3 + 1] = cols[i * 3 + 1]; c[s * 3 + 2] = cols[i * 3 + 2];
    who[l][s] = i; slot[i] = s;
  };
  let changed = force;
  for (let i = 0; i < n; i++) {
    const dx = pos[i * 3] - cx, dy = pos[i * 3 + 1] - cy, dz = pos[i * 3 + 2] - cz;
    const l0 = level[i], l = levelFor(l0, dx * dx + dy * dy + dz * dz, t);
    if (l === l0) continue;
    level[i] = l; changed = true;
    if (now) { if (F.born[i] === 0) F.anim.push(i); F.born[i] = now; }
    // só quem trocou anda nos buffers: o último do nível antigo ocupa a vaga e a planta vai para o fim do novo
    if (!force) { const s = slot[i], last = --used[l0]; if (s !== last) put(l0, s, who[l0][last]); put(l, used[l]++, i); }
  }
  if (!changed) return;
  if (force) { used.fill(0); for (let i = 0; i < n; i++) put(level[i], used[level[i]]++, i); }   // posições mudaram: refaz tudo
  for (let l = 0; l < 3; l++) {
    const m = F.meshes[l], count = used[l];
    m.count = count; m.visible = count > 0;
    if (count) { flag(m.instanceMatrix, count * 16); flag(m.instanceColor, count * 3); }
  }
  if (F.anim.length) grow(F, now);
}

/** Transição de nível: escala 0,85 → 1 nas plantas que acabaram de trocar (só a parte 3×3 da matriz). */
function grow(F, now) {
  const dirty = [false, false, false];
  let w = 0;
  for (let j = 0; j < F.anim.length; j++) {
    const i = F.anim[j], t = clamp((now - F.born[i]) / GROW_S, 0, 1), k = 0.85 + 0.15 * t;
    const l = F.level[i], a = F.meshes[l].instanceMatrix.array, o = F.slot[i] * 16, q = i * 16;
    for (let r = 0; r < 12; r++) if (r % 4 !== 3) a[o + r] = F.mats[q + r] * k;
    dirty[l] = true;
    if (t < 1) F.anim[w++] = i; else F.born[i] = 0;
  }
  F.anim.length = w;
  for (let l = 0; l < 3; l++) if (dirty[l] && F.meshes[l].count) flag(F.meshes[l].instanceMatrix, F.meshes[l].count * 16);
}

function setSoilDetail(F, far) {
  const g = F.soil.geometry;
  if (F.paddy || F.soilFar === far) return;
  F.soilFar = far;
  if (far) g.setDrawRange(g.userData.fine, g.userData.coarse); else g.setDrawRange(0, g.userData.fine);
}

// ---------------------------------------------------------------- laço (1 campo por quadro)
const _cam = new THREE.Vector3(), _inv = new THREE.Matrix4(), _pose = new THREE.Matrix4(), _near = new THREE.Vector3();
let _turn = 0, _probeAt = 0, _probe = 0;

/** Câmera (mundo) no espaço local do campo. */
function localCam(F, world) { return _cam.copy(world).applyMatrix4(_inv.copy(F.pose).invert()); }

/** Precisa redistribuir? Cuida também do "tudo longe" e do solo grosso, sem trabalho por planta. */
function update(F, cam, now) {
  if (!F.dirty && F.last.distanceToSquared(cam) < STEP2) return false;
  F.last.copy(cam);
  const dist = F.box.clampPoint(cam, _near).distanceTo(cam);
  setSoilDetail(F, dist > 30);
  if (dist > ALL_FAR && F.allFar && !F.dirty) return false;
  const t0 = performance.now();
  distribute(F, cam, F.dirty === 2 ? 0 : now, F.dirty > 0);
  F.allFar = F.meshes[2].count === F.n;
  F.dirty = 0;
  const l = cropStats.redist; l.push(performance.now() - t0); if (l.length > 600) l.shift();
  return true;
}

/** Refaz relevo/posição de um campo (mudou de lugar, girou, ou o terreno chegou/foi esculpido). */
export function rebuildCropField(F) {
  readPose(F);
  layout(F);                                   // nº de plantas não muda: os buffers das instâncias continuam
  if (!F.paddy) { const old = F.soil.geometry; F.soil.geometry = soilGeometry(F); old.dispose(); F.soil.geometry.setDrawRange(0, F.soil.geometry.userData.fine); F.soilFar = false; }
  F.probe = probeSig(F);
  fieldBounds(F);
  F.anim.length = 0; F.born.fill(0); F.dirty = 2;
  F.object.updateMatrixWorld(true);
  cropStats.rebuilt++;
}

/** Chamado uma vez por quadro (mods/crops.js). `camWorld` = posição da câmera. */
export function updateCropFields(camWorld) {
  const n = cropFields.length;
  if (!n || !camWorld) return;
  const now = performance.now() / 1000;
  for (const F of cropFields) {
    if (F.anim.length) grow(F, now);
    const root = F.object.parent;
    if (!root) continue;
    // mover/girar/escalar não reconstrói o objeto: o campo confere a própria pose
    _pose.compose(root.position, root.quaternion, root.scale);
    if (!_pose.equals(F.pose)) rebuildCropField(F);
  }
  if (now > _probeAt) {   // um campo por vez confere o relevo (terreno que chega depois ou é esculpido)
    _probeAt = now + 0.5;
    const F = cropFields[_probe++ % n];
    if (!F.flat && F.object.parent && Math.abs(probeSig(F) - F.probe) > 0.02) rebuildCropField(F);
  }
  for (let k = 0; k < n; k++) {
    const F = cropFields[(_turn + k) % n];
    if (!F.object.parent) continue;
    if (update(F, localCam(F, camWorld), now)) { _turn = (_turn + k + 1) % n; return; }
  }
}

// ---------------------------------------------------------------- montagem
function instances(F) {
  const names = ['perto', 'medio', 'longe'];
  return [0, 1, 2].map(l => {
    const m = new THREE.InstancedMesh(plantGeometry(F.kind, l, F.look, F.stage), cropMat(), Math.max(1, F.n));
    m.name = 'cultura-' + names[l];
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, F.n) * 3).fill(1), 3);
    m.count = 0; m.visible = false;
    m.castShadow = l === 0; m.receiveShadow = true;
    // fora do AO/g-buffer: os materiais de substituição não aplicam o vento e deixariam um fantasma parado
    m.userData.noAO = true; m.userData.noDepth = true; m.userData.noMerge = true;
    m.raycast = () => { };   // clique/terreno: só o solo (milhares de instâncias tornariam o raio caro)
    noPointShadow(m);
    return m;
  });
}

function register(F) {
  F.meshes = instances(F);
  for (const m of F.meshes) F.object.add(m);
  F.level = new Uint8Array(F.n).fill(2); F.slot = new Uint32Array(F.n); F.who = [0, 1, 2].map(() => new Uint32Array(F.n)); F.used = [0, 0, 0]; F.born = new Float64Array(F.n); F.anim = [];
  fieldBounds(F);
  F.last = new THREE.Vector3(1e9, 0, 0); F.allFar = false; F.dirty = 2;
  F.probe = probeSig(F);
  // já nasce distribuído para a câmera de agora (sem ela: tudo longe até o laço rodar)
  const cam = cameraSource?.();
  if (cam) { update(F, localCam(F, cam), 0); } else distribute(F, _cam.set(0, 1e5, 0), 0, true);
  cropFields.push(F);
}

function baseRecord(p, ctx, W, D, kind, stage, paddy) {
  const e = ctx?.entity || null;
  const seed = Number.isFinite(+p.seed) && p.seed !== null && p.seed !== '' ? Math.abs(Math.floor(+p.seed)) : hashStr(e?.id || `${W}:${D}:${kind}`);
  const F = {
    W, D, kind, stage, paddy, look: p.look === 'seco' ? 'seco' : 'normal', seed, poly: paddy ? null : normPoly(p.poly), flat: paddy, entity: e,
    object: grp(), pose: new THREE.Matrix4(), box: new THREE.Box3(), sphere: new THREE.Sphere(), soilFar: false,
  };
  F.object.userData.noMerge = true;
  readPose(F);
  return F;
}
function disposer(F) {
  return () => {
    const i = cropFields.indexOf(F);
    if (i >= 0) cropFields.splice(i, 1);
    for (const m of F.meshes) m.dispose();
    if (F.soil) F.soil.geometry.dispose();
  };
}
function soilMesh(F, geometry) {
  const m = new THREE.Mesh(geometry, cropMat());
  m.name = 'cultura-solo'; m.castShadow = false; m.receiveShadow = true; m.userData.noMerge = true;
  F.object.add(m);
  return m;
}

/** Contrato §4.3: buildCropField(params, ctx) → { object, tick, dispose }. params: w, d, kind, seed, look, stage, poly. */
export function buildCropField(p = {}, ctx = {}) {
  const W = clamp(Math.round(+p.w || 10), 2, 24), D = clamp(Math.round(+p.d || 8), 2, 24);
  const F = baseRecord(p, ctx, W, D, cropKind(p.kind), STAGES.includes(p.stage) ? p.stage : 'maduro', false);
  layout(F);
  F.soil = soilMesh(F, soilGeometry(F));
  F.soil.geometry.setDrawRange(0, F.soil.geometry.userData.fine);
  register(F);
  return { object: F.object, tick: null, dispose: disposer(F), field: F };
}

// ---------------------------------------------------------------- arrozal
/** Barro do fundo e diques de perfil arredondado, com capim na crista (sem caixas). */
function paddyGeometry(F) {
  const out = newOut({ aSway: 4, aCrop: 3 }), R = prng(F.seed + 5);
  const W = F.W, D = F.D;
  // fundo de barro (a água fica 4 cm acima)
  {
    const P = [[-W / 2 + 0.2, 0, -D / 2 + 0.2], [W / 2 - 0.2, 0, -D / 2 + 0.2], [-W / 2 + 0.2, 0, D / 2 - 0.2], [W / 2 - 0.2, 0, D / 2 - 0.2]];
    patch(out, P, [[0, 2, 1], [1, 2, 3]], [0.62, 0.55, 0.45], { up: [0, 1, 0], uv: [atlasUV('soil', 0, 0), atlasUV('soil', 1, 0), atlasUV('soil', 0, 1), atlasUV('soil', 1, 1)] });
  }
  // perfil do dique: [afastamento para fora, altura, tom]
  const prof = [[-0.3, -0.02, 0.5], [-0.17, 0.13, 0.72], [-0.02, 0.21, 1.08], [0.11, 0.16, 0.95], [0.2, -0.06, 0.66]];
  const hw = W / 2 - 0.22, hd = D / 2 - 0.22;
  const sides = [[[-hw, -hd], [hw, -hd], [0, -1]], [[hw, -hd], [hw, hd], [1, 0]], [[hw, hd], [-hw, hd], [0, 1]], [[-hw, hd], [-hw, -hd], [-1, 0]]];
  for (const [a, b, nrm] of sides) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(len / 0.5));
    const P = [], C = [], U = [], T = [], m = prof.length;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      // cantos em meia-esquadria: cada fiada do perfil estica/encolhe junto com o afastamento
      const corner = i === 0 ? -1 : i === n ? 1 : 0, along = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      for (let j = 0; j < m; j++) {
        const [o, y, k] = prof[j];
        const wob = i === 0 || i === n ? 0 : (hash2(x * 7 + j, z * 7) - 0.5) * 0.05;
        P.push([x + nrm[0] * (o + wob) + along[0] * corner * o, y + wob * 0.6, z + nrm[1] * (o + wob) + along[1] * corner * o]);
        C.push([k, k * 0.97, k * 0.93]);
        U.push(atlasUV('soil', i % 2, j / (m - 1)));
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j + 1 < m; j++) {
      const q = i * m + j, r = q + m;
      T.push([q, q + 1, r], [r, q + 1, r + 1]);
    }
    patch(out, P, T, C, { up: [nrm[0] * 0.3, 1, nrm[1] * 0.3], uv: U });
  }
  // capim na crista: tufos de 3 lâminas, balançando de leve
  const green = ['#5f8a34', '#76a040', '#8a9a48'].map(c => { const v = rgb(c); return [v[0] * TINT, v[1] * TINT, v[2] * TINT]; });
  const uvStrip = atlasUV('leafLong', 0.3, 0.5);
  out.tag.aCrop = [0.22, 2, 0];
  out.tag.aSway = q => [clamp((q[1] - 0.16) / 0.22, 0, 1), 0, 0, 0];
  for (const [a, b, nrm] of sides) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(len / 0.28);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.2 + 0.6 * R()) / n, off = -0.1 + 0.2 * R();
      const base = [a[0] + (b[0] - a[0]) * t + nrm[0] * off, 0.17, a[1] + (b[1] - a[1]) * t + nrm[1] * off];
      for (let k = 0; k < 3; k++) {
        const from = out.pos.length / 3;
        leafStrip(out, { base, yaw: R() * TAU, el: 0.75 + R() * 0.7, len: 0.09 + R() * 0.13, width: 0.014, droop: 0.5 + R(), fold: 0, segs: 2, cols: 2, both: false, color: green[(R() * 3) | 0], dark: 0.25 });
        for (let v = from; v < out.pos.length / 3; v++) { out.uv[v * 2] = uvStrip[0]; out.uv[v * 2 + 1] = uvStrip[1]; }
      }
    }
  }
  return toGeometry(out, { indexed: true });
}

/** Arrozal: diques + touceiras em 3 níveis (a lâmina d'água é de quem chama). params: w, d, seed, stage ('verde'|'maduro'). */
export function buildRicePaddy(p = {}, ctx = {}) {
  const W = clamp(+p.w || 8, 3, 16), D = clamp(+p.d || 6, 3, 16);
  const F = baseRecord(p, ctx, W, D, 'rice', STAGES.includes(p.stage) ? p.stage : 'verde', true);
  F.ridge = null;
  layout(F);
  F.soil = soilMesh(F, paddyGeometry(F));
  register(F);
  return { object: F.object, tick: null, dispose: disposer(F), field: F };
}

// ---------------------------------------------------------------- meda de feno
const HAY = new Map();
/** Montão irregular de palha: perfil torto, faixas soltas nas bordas e estaca torta. Geometria em cache por variante. */
export function haystackGeometry(v = 0) {
  const key = ((v | 0) % 4 + 4) % 4;
  let g = HAY.get(key);
  if (g) return g;
  const out = newOut({ aSway: 4, aCrop: 3 }), R = prng(311 + key * 97);
  const tint = c => { const q = rgb(c); return [q[0] * TINT, q[1] * TINT, q[2] * TINT]; };
  const gold = tint('#d2b25a'), dark = tint('#8d7330'), light = tint('#e6cd7c'), wood = tint('#5a4028');
  // perfil [raio, altura]
  // (os recuos entre um par e outro são os degraus das camadas de palha)
  const prof = [[0.9, 0], [1.02, 0.2], [0.9, 0.5], [1.0, 0.57], [0.8, 0.98], [0.91, 1.05], [0.6, 1.46], [0.69, 1.53], [0.3, 1.85], [0.02, 2.0]];
  const n = 18, P = [], C = [], U = [], T = [];
  const radiusAt = (a, i) => prof[i][0] * (1 + 0.07 * Math.sin(a * 3 + key + i * 0.9) + 0.05 * Math.sin(a * 7 - i * 1.7)) + (i && i < prof.length - 1 ? (hash2(a * 9, i * 5 + key) - 0.5) * 0.12 : 0);
  const lean = y => [y * y * 0.022 * Math.cos(key * 2), y * y * 0.022 * Math.sin(key * 2)];
  for (let i = 0; i < prof.length; i++) for (let j = 0; j <= n; j++) {
    const a = j / n * TAU, r = radiusAt((j % n) / n * TAU, i), y = prof[i][1] + (i ? (hash2(j % n, i + key) - 0.5) * 0.07 : 0), [lx, lz] = lean(prof[i][1]);
    P.push([Math.cos(a) * r + lx, y, Math.sin(a) * r + lz]);
    const k = (i === 0 ? 0.5 : 0.72 + 0.36 * (i / prof.length)) * (0.9 + 0.2 * hash2(j % n * 3, i * 7));
    C.push([gold[0] * k, gold[1] * k, gold[2] * k]);
    U.push(atlasUV('straw', j % 2 ? 0.95 : 0.05, i % 2 ? 0.9 : 0.1));
  }
  for (let i = 0; i + 1 < prof.length; i++) for (let j = 0; j < n; j++) {
    const a = i * (n + 1) + j, b = a + 1, c = a + n + 1, d = c + 1;
    T.push([a, c, b], [b, c, d]);
  }
  patch(out, P, T, C, { uv: U });   // a ordem [a, c, b] já vira as faces para fora
  // camadas de palha em faixas soltas
  const uvS = () => atlasUV('straw', R(), R());
  const strip = (base, yaw, el, len, width, droop, color) => {
    const from = out.pos.length / 3;
    leafStrip(out, { base, yaw, el, len, width, droop, fold: 0, segs: 3, cols: 2, both: false, color, dark: 0.1, twist: (R() - 0.5) * 2, profile: s => s >= 1 ? 0 : 1 - s * 0.45 });
    const u0 = uvS();
    for (let k = from; k < out.pos.length / 3; k++) { out.uv[k * 2] = u0[0]; out.uv[k * 2 + 1] = u0[1]; }
  };
  for (let tier = 0; tier < 4; tier++) {
    const i = [1, 3, 5, 7][tier], count = [34, 44, 36, 26][tier];
    for (let k = 0; k < count; k++) {
      const a = k / count * TAU + R() * 0.2, r = radiusAt(a, i) * 0.97, [lx, lz] = lean(prof[i][1]);
      const c = R() < 0.3 ? dark : R() < 0.6 ? light : gold;
      strip([Math.cos(a) * r + lx, prof[i][1] + 0.02 + R() * 0.1, Math.sin(a) * r + lz], a + (R() - 0.5) * 0.7, -0.7 - R() * 0.6, 0.24 + R() * 0.2, 0.026 + R() * 0.024, 0.35, c);
    }
  }
  for (let k = 0; k < 14; k++) strip([lean(1.95)[0], 1.94, lean(1.95)[1]], R() * TAU, 0.15 + R() * 1.1, 0.18 + R() * 0.2, 0.018, 1.4, R() < 0.5 ? light : gold);
  // palha caída no chão em volta
  for (let k = 0; k < 16; k++) { const a = R() * TAU, r = 0.86 + R() * 0.1; strip([Math.cos(a) * r, 0.015, Math.sin(a) * r], a + (R() - 0.5) * 2.4, 0.05, 0.14 + R() * 0.1, 0.02, 0.1, R() < 0.5 ? dark : gold); }
  // estaca torta
  const pts = [[lean(1.7)[0], 1.7, lean(1.7)[1]], [0.07, 2.02, 0.01], [0.055, 2.18, -0.02], [0.11, 2.3, -0.03]];
  const rows = pts.map((q, i) => Array.from({ length: 5 }, (_, j) => { const a = j / 5 * TAU, r = 0.045 - i * 0.008; return [q[0] + Math.cos(a) * r, q[1], q[2] + Math.sin(a) * r]; }));
  const SP = rows.flat(), ST = [], SC = SP.map((_, i) => { const k = 0.8 + 0.3 * ((i * 7) % 5) / 4; return [wood[0] * k, wood[1] * k, wood[2] * k]; });
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < 5; j++) { const a = i * 5 + j, b = i * 5 + (j + 1) % 5, c = a + 5, d = b + 5; ST.push([a, c, b], [b, c, d]); }
  patch(out, SP, ST, SC, { uv: SP.map((_, i) => atlasUV('stalk', (i % 5) / 4, 0.2 + (i / 5 | 0) * 0.25)) });
  // pegada da peça antiga (2,1 m, ±10%) e nada abaixo do chão
  for (let i = 0; i < out.pos.length / 3; i++) { out.pos[i * 3] *= 0.885; out.pos[i * 3 + 2] *= 0.885; if (out.pos[i * 3 + 1] < 0.006) out.pos[i * 3 + 1] = 0.006; }
  g = toGeometry(out, { indexed: true });
  g.userData.shared = true;
  HAY.set(key, g);
  return g;
}
/** Meda de feno: uma malha só, com o material das culturas. */
export function buildHaystack(p = {}, ctx = {}) {
  const seed = Number.isFinite(+p.seed) && p.seed !== null && p.seed !== '' ? Math.abs(Math.floor(+p.seed)) : hashStr(ctx?.entity?.id || '');
  const g = grp();
  const m = new THREE.Mesh(haystackGeometry(seed), cropMat());
  m.name = 'meda'; m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  return { object: g, tick: null, dispose: null };
}
