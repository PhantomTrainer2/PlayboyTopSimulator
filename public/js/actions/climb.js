// Escalada estilo Breath of the Wild (pedido 80): paredes e objetos grandes podem ser escalados; cada estrutura tem
// "escalabilidade" (campo `climb` 0..1 ou false, editável pelo mestre; sem valor = padrão). Fôlego (stamina) gasta
// escalando e volta no chão; o mestre define o máximo (`staminaMax`, 1 = normal). Sem fôlego → cai.
// Na chuva/neve (ao ar livre) escorrega de vez em quando. Teste de Escalar do pacote K ao agarrar (se ligado).
//
// 3ª pessoa: V9 (2.2a): de frente para a parede aparece "F — 🧗 Escalar"; só a tecla Escalar (= Interagir) agarra, nunca
// andar/pular (outra ação de F mais perto, à frente, tem prioridade). W/S sobe/desce, A/D anda de
// lado, Espaço = impulso para cima (custa fôlego; com S = salta para trás), C/Ctrl solta. No topo: sobe em cima
// (objetos/passarelas) ou passa por cima do muro. Tabuleiro: botão direito → "🧗 Escalar" (sobe sozinho).
// Token: `climbing = { id, side, h }` (sincronizado), `stamina` 0..1, `staminaMax` (mestre).
//
// V5: o token fica TRAVADO enquanto o dado do teste de Escalar rola (50) — falhou → cai como sem fôlego; queda alta
// (sem fôlego / falhou) → cai deitado e toma dano de queda pelo servidor (51, regra do mestre em settings.falls);
// a escalada não atravessa paredes nem telhados/pisos (24): teto acima limita a subida, parede no caminho bloqueia o
// lado, paredes empilhadas (térreo → 1º andar) continuam a escalada e "subir no topo" só com caminho e espaço livres.
import * as THREE from 'three';
import { h, openWindow, closeWindow } from '../ui/dom.js';
import { B, r3, rawUpdate, inVehicle, flatDist, synth, sleep, tokenH } from './util.js';
import { place, startFall, commitNow, runScript, scheduleCommit } from './movement.js';
import { localBox } from './furniture.js';
import { playLayerAt, sheltered } from './footsteps.js';
import { showBubble } from './poses.js';
import { sweepCapsule } from '../shared/geometry.js';
import { fallConfig, fallDice, fallRuleText, M_TO_FT } from '../shared/falls.js';
import { enduranceOf } from './skills.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const NO_PROP = /tree|[aá]rvore|veh:|mount:|glass|vidro|window|janela|door|porta|stairs|escada|rug|tapete|decal|blood|sangue|water|agua|água|grass|grama|bush|arbusto|flower|flor|lamp|poste|fence|cerca/i;

// ---------------------------------------------------------------------------------------------- valores
/** Escalabilidade 0..1 (0 = não escala). Parede sem valor: padrão da cena (`scene.climbDefault`, 0,5). */
export function climbValue(app, e) {
  if (!e) return 0;
  const c = e.climb;
  if (c === false) return 0;
  if (typeof c === 'number') return clamp(c, 0, 1);
  if (e.kind === 'wall') {
    if (e.state === 'destroyed' || e.state === 'open' || e.blocksMove === false || e.render === false) return 0;
    const d = app.store.scene?.climbDefault;
    return typeof d === 'number' ? clamp(d, 0, 1) : 0.5;
  }
  if (e.kind === 'prop') {
    if (e.locked && e.groupId && /floor|roof|piso|telhado/i.test(`${e.primitive} ${e.name}`)) return 0;
    if (NO_PROP.test(`${e.primitive || ''} ${e.name || ''}`) || e.stairs) return 0;
    return 0.55; // objeto grande (pedra, caixa, contêiner…): a altura mínima é checada na hora
  }
  return 0;
}
// V8 (2.1e): sem `staminaMax` do mestre, o máximo (multiplicador da resistência) vem de Constituição/Vigor da ficha (0,6–1,8; sem ficha 1)
const staminaMax = e => clamp(Number(e?.staminaMax) || (B.app && e?.id ? enduranceOf(B.app, e.id) : 1), 0.1, 5);
/** Altura do corpo (cabeça): o quadro do boneco/PNG tem folga acima da cabeça (size ≈ 1,25 × corpo). */
const bodyH = e => Math.min(tokenH(e), Number(e?.collider?.height) || tokenH(e) * (e?.media?.type === 'doll' || e?.media?.type === 'puppet' ? 0.8 : 1));

const ST = new Map(); // tokenId → { v, synced, idle, syncAt, drainAt, exh, fromClimb } fôlego local dos tokens que eu controlo
const nowMs = app => (app.socket?.serverNow ? app.socket.serverNow() : Date.now());
export const EXHAUST_MS = 5000; // V8 (2.1e): tempo parado e ofegante ao zerar o fôlego correndo
export function staminaOf(app, e) {
  if (!e) return 1;
  const C = B.climbs.get(e.id);
  if (C) return C.stamina;
  const s = ST.get(e.id);
  return s ? s.v : (typeof e.stamina === 'number' ? e.stamina : 1);
}
function setStamina(app, id, v) {
  let s = ST.get(id);
  if (!s) { s = { v: 1, synced: app.store.entity(id)?.stamina ?? 1, idle: 0, t: 0, syncAt: 0, drainAt: 0, exh: null, fromClimb: false, lx: 0, lz: 0 }; ST.set(id, s); }
  s.v = clamp(v, 0, 1);
  return s;
}
/** V8 (2.1e): no máximo 1×/s e só com variação > 0,05; as bordas (0 e 1) saem na hora. */
function syncStamina(app, id, force = false) {
  const s = ST.get(id);
  if (!s) return;
  const want = Math.round(s.v * 100) / 100;
  const edge = (want >= 1 && s.synced < 1) || (want <= 0 && s.synced > 0);
  const now = performance.now();
  if (force || edge || (Math.abs(want - s.synced) > 0.05 && now - s.syncAt >= 1000)) {
    s.synced = want; s.syncAt = now;
    rawUpdate(app, id, { stamina: want >= 1 ? null : want });
  }
}

// ---------------------------------------------------------------------------------------------- V8 (2.1e): correr gasta fôlego
/** O token usa o fôlego novo (correr/atacar escalando)? Override do mestre `e.staminaOn`; senão settings.stamina { tokens: true, monsters: false }. */
export function usesStamina(app, e) {
  if (!e || e.kind !== 'token') return false;
  if (e.staminaOn === true || e.staminaOn === false) return e.staminaOn;
  const c = app.store.state?.settings?.stamina || {};
  return e.monster ? c.monsters === true : c.tokens !== false;
}
export const isExhausted = (app, e) => { const ts = Number(e?.exhausted); if (!ts) return false; const d = nowMs(app) - ts; return d >= -1500 && d < EXHAUST_MS; };
/** Estado de exaustão local: 'pant' (parado 5 s), 'walk' (só anda até 0,3) ou null. */
export function exhaustState(app, id) { const s = ST.get(id); if (!s?.exh) return null; return s.exh.walk ? 'walk' : 'pant'; }
/** Fator de velocidade da corrida pelo fôlego: 0,55 + 0,45·min(1, st/0,4). */
export const runFactor = st => 0.55 + 0.45 * Math.min(1, Math.max(0, st) / 0.4);

function startExhaust(app, e, s) {
  s.v = 0; s.exh = { until: performance.now() + EXHAUST_MS, walk: false };
  s.synced = 0; s.syncAt = performance.now();
  rawUpdate(app, e.id, { exhausted: Math.round(nowMs(app)), stamina: 0 });
  const v = app.scenes.view(e.id);
  if (v) showBubble(v, '😮‍💨', 2.6);
  app.toast(`😮‍💨 ${e.name || 'Personagem'} ficou sem fôlego — recupere o ar antes de correr de novo.`, 'info', 2600);
}
/**
 * Gasta fôlego do token (amt em unidades de fôlego, já dividido pelo máximo). Escalando: mexe no fôlego da escalada (e solta da
 * parede em 0); no chão: no fôlego local e, ao zerar, dispara a exaustão. Devolve o fôlego restante (0..1).
 */
export function drainStamina(app, id, amt) {
  const e = app.store.entity(id);
  if (!e || !(amt > 0)) return staminaOf(app, e);
  const C = B.climbs.get(id);
  if (C) {
    C.stamina = Math.max(0, C.stamina - amt / staminaMax(e));
    if (C.stamina <= 0) {
      app.toast(`😮‍💨 ${e.name || 'Personagem'} ficou sem fôlego e caiu!`, 'info');
      const v = app.scenes.view(id); if (v) showBubble(v, '😵', 1.8);
      letGo(app, id, { slip: true, hurt: 'stamina' });
      return 0;
    }
    return C.stamina;
  }
  const s = ST.get(id) || setStamina(app, id, staminaOf(app, e));
  s.v = Math.max(0, s.v - amt / staminaMax(e));
  s.drainAt = performance.now(); s.idle = 0;
  if (s.v <= 0 && !s.exh) startExhaust(app, e, s);
  else syncStamina(app, id);
  return s.v;
}
/**
 * Corrida no chão (gancho do modo de andar): devolve { run, mul, halt }. `halt` = parado ofegante; `run` = pode correr;
 * `mul` = fator de velocidade pelo fôlego. Gasta enquanto corre e anda.
 */
export function runStamina(app, v, wantRun, moving, dt) {
  const e = v.e, id = e.id;
  if (!usesStamina(app, e)) return { run: wantRun, mul: 1, halt: false };
  let s = ST.get(id);
  if (!s) {
    if (!wantRun || !moving) return { run: wantRun, mul: wantRun ? runFactor(staminaOf(app, e)) : 1, halt: false }; // sem estado local: nada a gastar (evita criar/apagar a cada quadro)
    s = setStamina(app, id, staminaOf(app, e));
  }
  const now = performance.now();
  if (s.exh && !s.exh.walk && now < s.exh.until) return { run: false, mul: 1, halt: true };
  if (s.exh) return { run: false, mul: 1, halt: false }; // só caminha até recuperar 0,3
  if (wantRun && moving) {
    s.v = Math.max(0, s.v - 0.09 * dt / staminaMax(e));
    s.drainAt = now; s.idle = 0;
    if (s.v <= 0) { startExhaust(app, e, s); return { run: false, mul: 1, halt: true }; }
    syncStamina(app, id);
  }
  return { run: wantRun, mul: wantRun ? runFactor(s.v) : 1, halt: false };
}

// ---------------------------------------------------------------------------------------------- faces
/** Face de parede mais perto do ponto: { kind, id, ax, az (início da face), ux, uz (tangente), nx, nz (normal para fora),
 *  len, t (posição lateral), dist (distância da face), bottom, top, depth (espessura), side }. */
function wallFace(app, e, p) {
  if (!e.a || !e.b) return null;
  const [ax, az] = e.a, [bx, bz] = e.b;
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  if (len < 0.3) return null;
  const ux = dx / len, uz = dz / len;
  const t = (p[0] - ax) * ux + (p[2] - az) * uz;
  if (t < -0.2 || t > len + 0.2) return null;
  const side = Math.sign((p[0] - ax) * -uz + (p[2] - az) * ux) || 1;
  const nx = -uz * side, nz = ux * side, th = e.thickness ?? 0.2;
  const cx = ax + ux * t, cz = az + uz * t;
  const dist = (p[0] - cx) * nx + (p[2] - cz) * nz - th / 2;
  const bottom = e.bottom || 0;
  return { kind: 'wall', id: e.id, ax: ax + nx * th / 2, az: az + nz * th / 2, ux, uz, nx, nz, len, t: clamp(t, 0, len), dist, bottom, top: bottom + (e.height ?? 3), depth: th, side };
}
const _m = new THREE.Matrix4(), _c = new THREE.Vector3(), _bx = new THREE.Vector3(), _bz = new THREE.Vector3(), _sc = new THREE.Vector3(), _q = new THREE.Quaternion();
/** Face do objeto (caixa orientada) virada para o ponto. */
function propFace(app, v, p) {
  if (!v.content || !v.root.visible) return null;
  const box = localBox(v);
  if (box.isEmpty()) return null;
  v.root.updateMatrixWorld();
  v.root.matrixWorld.decompose(_c, _q, _sc);
  _bx.set(1, 0, 0).applyQuaternion(_q); _bx.y = 0; _bx.normalize();
  _bz.set(0, 0, 1).applyQuaternion(_q); _bz.y = 0; _bz.normalize();
  const cen = box.getCenter(new THREE.Vector3()).applyMatrix4(v.root.matrixWorld);
  const hx = (box.max.x - box.min.x) / 2 * Math.abs(_sc.x), hz = (box.max.z - box.min.z) / 2 * Math.abs(_sc.z);
  const bottom = cen.y - (box.max.y - box.min.y) / 2 * Math.abs(_sc.y), top = cen.y + (box.max.y - box.min.y) / 2 * Math.abs(_sc.y);
  if (top - bottom < 1.0 || hx > 30 || hz > 30 || hx < 0.2 || hz < 0.2) return null;
  const dx = p[0] - cen.x, dz = p[2] - cen.z;
  const lx = dx * _bx.x + dz * _bx.z, lz = dx * _bz.x + dz * _bz.z;
  const ox = Math.abs(lx) - hx, oz = Math.abs(lz) - hz;
  let n, u, half, depth, t;
  if (ox >= oz) { const s = Math.sign(lx) || 1; n = [_bx.x * s, _bx.z * s]; u = [_bz.x, _bz.z]; half = hz; depth = 2 * hx; t = lz + hz; }
  else { const s = Math.sign(lz) || 1; n = [_bz.x * s, _bz.z * s]; u = [_bx.x, _bx.z]; half = hx; depth = 2 * hz; t = lx + hx; }
  const dist = Math.max(ox, oz);
  const fx = cen.x + n[0] * (depth / 2) - u[0] * half, fz = cen.z + n[1] * (depth / 2) - u[1] * half;
  return { kind: 'prop', id: v.e.id, ax: fx, az: fz, ux: u[0], uz: u[1], nx: n[0], nz: n[1], len: 2 * half, t: clamp(t, 0, 2 * half), dist, bottom, top, depth, side: Math.round(Math.atan2(n[1], n[0]) * 100) / 100, cx: cen.x, cz: cen.z };
}

const _rh = new THREE.Raycaster(), _rd = new THREE.Vector3(), _ro2 = new THREE.Vector3();
_rh.layers.enableAll(); // V9 (2.2c): o aquecimento de shader/LOD escondem por camada — o raio mede a malha mesmo assim
/** V9 (2.2c): material que conta como sólido (visível, não transparente-zero): usado no teto e no teste "a malha está atrás da face". */
const solidMat = o => [].concat(o.material || []).every(m => m && m.visible !== false && !(m.transparent && (m.opacity ?? 1) < 0.05));
/** V9 (2.2c): a malha do objeto está logo atrás da face (≤ 0,6 m) na altura do peito? Caixa de objeto vazado = ar. */
function meshBehind(v, f, p) {
  const y = Math.max(p[1], f.bottom) + 1.2;                                 // peito (mesma altura do teste)
  if (y > f.top - 0.1) return true;                                          // objeto baixo: as mãos pegam o topo — sem raio
  _rh.set(_ro2.set(p[0], y, p[2]), _rd.set(-f.nx, 0, -f.nz)); _rh.far = Math.max(0, f.dist) + 0.6;
  return _rh.intersectObject(v.content, true).some(h => h.object.isMesh && solidMat(h.object));
}

/** A face escalável mais perto (de frente para `dir` se dado). `doorMargin`: folga lateral de PORTA (V9 2.2a: o F perto da porta abre a porta). */
export function findClimbable(app, p, { dir = null, reach = 0.6, minFacing = 0.5, id = null, air = false, doorMargin = 0.25 } = {}) {
  let best = null;
  const consider = (f, cv, pv = null) => {                  // pv = vista do objeto (só props)
    if (!f || cv <= 0) return;
    if (f.dist > reach || f.dist < -0.35) return;
    if (air ? (f.top < p[1] + 0.6 || f.bottom > p[1] + 0.4) : (f.top < p[1] + 1.0 || f.bottom > p[1] + 0.6)) return;
    if (f.t < 0.15 || f.t > f.len - 0.15) return;
    if (dir && (dir[0] * -f.nx + dir[1] * -f.nz) < minFacing) return;
    if (best && f.dist >= best.dist) return;
    if (pv && !meshBehind(pv, f, p)) return;                 // V9 (2.2c): caixa de objeto vazado = ar (1 raio, só em face já aprovada)
    f.cv = cv; best = f;
  };
  for (const v of app.scenes.viewsOf('wall')) {
    const e = v.e;
    if (id && e.id !== id) continue;
    if (!id && Math.min(flatDist([e.a[0], 0, e.a[1]], p), flatDist([e.b[0], 0, e.b[1]], p)) > Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) + 2) continue;
    const cv = climbValue(app, e);
    if (cv <= 0) continue;
    const f = wallFace(app, e, p);
    if (!f) continue;
    // vão de porta/janela bem na frente: não escala (porta: passa; janela: pula)
    const ops = app.scenes.openingsFor?.(e) || [];
    if (ops.some(o => { const m = o.kind === 'door' ? doorMargin : 0.25; return f.t > o.t0 - m && f.t < o.t1 + m && o.bottom < p[1] + 1.2; })) continue; // V9 (2.2a): porta perto = F abre a porta
    consider(f, cv);
  }
  for (const v of app.scenes.viewsOf('prop')) {
    const e = v.e;
    if (id && e.id !== id) continue;
    if (!id && flatDist(e.position, p) > 25) continue;
    if (B.carriers.has(e.id) || (e.hidden && !app.store.isGM)) continue;
    const cv = climbValue(app, e);
    if (cv <= 0) continue;
    consider(propFace(app, v, p), cv, v);
  }
  return best;
}

// ---------------------------------------------------------------------------------------------- estado local
function weatherWet(app, v, pos) {
  const w = app.store.scene?.weather || {};
  let k = 0;
  if (w.type === 'rain') k = 0.35 + 0.65 * (w.intensity ?? 0.5);
  else if (w.type === 'snow') k = 0.3 + 0.5 * (w.intensity ?? 0.5);
  const gw = app.groundCover?.wetAmount || 0;
  k = Math.max(k, gw * 0.5);
  if (k > 0 && sheltered(app, v, pos)) k = 0;
  return clamp(k, 0, 1);
}
function facePoint(C, out = [0, 0, 0]) {
  const F = C.face;
  out[0] = F.ax + F.ux * C.t + F.nx * (C.r + 0.03);
  out[1] = C.y;
  out[2] = F.az + F.uz * C.t + F.nz * (C.r + 0.03);
  return out;
}
const _fp = [0, 0, 0];
function placeClimber(app, v, C) {
  facePoint(C, _fp);
  place(app, v, _fp[0], _fp[1], _fp[2], Math.atan2(-C.face.nz, -C.face.nx));
}

// ---------------------------------------------------------------------------------------------- obstáculos (V5, 24)
const _rc = new THREE.Raycaster(), _ro = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);
_rc.layers.enableAll(); // V9 (2.2c): aquecimento de shader/LOD escondem por camada — o teto continua valendo
// V9 (2.2c): pais visíveis (ou escondidos só porque o lote estático desenha), e a vista do objeto dono da malha
const chainVis = o => { for (; o; o = o.parent) if (!o.visible && !o.userData?.lotHidden) return false; return true; };
const ownerView = (app, o) => { for (; o; o = o.parent) { const id = o.userData?.entityId; if (id) return app.scenes.view(id); } return null; };
const RX_CEIL = /floor|piso|roof|telhado|laje|slab|ceiling|teto|balc|varanda|awning|toldo|marquise|platform|plataforma|deck|mezanino/i;
/** Objetos sólidos perto do escalador — inclusive telhados/andares escondidos ("só sombra"): continuam lá. */
function nearSolids(app, C, x, z) {
  const now = performance.now();
  if (C.solids && now - C.solidsT < 1000 && Math.hypot(x - C.solidsX, z - C.solidsZ) < 3) return C.solids;
  const list = [];
  for (const v of app.scenes.viewsOf('prop')) {
    const e = v.e;
    if (!v.content || B.carriers.has(e.id) || /^(veh|mount):/.test(e.primitive || '')) continue;
    // enfeites sem colisão (luminária, interruptor, sujeira, placa…) não são teto; piso/telhado/laje são
    if (e.collider === 'none' && !e.roof && !RX_CEIL.test(`${e.primitive || ''} ${e.name || ''}`)) continue;
    if (Math.hypot(e.position[0] - x, e.position[2] - z) > (e.roof ? 30 : 12)) continue;
    list.push(v.content);
  }
  C.solids = list; C.solidsT = now; C.solidsX = x; C.solidsZ = z;
  return list;
}
/** Altura do primeiro obstáculo ACIMA de (x, y, z) (piso de cima, telhado, beiral, laje) — Infinity se livre. */
export function ceilingAt(app, C, x, z, y, far = 4) {
  let best = Infinity;
  _rc.set(_ro.set(x, y, z), _UP);
  _rc.far = far;
  // V9 (2.2c): o material "só sombra" (levels.js) é de face única: o raio de baixo pega o verso e não o enxerga — vale como dupla face durante o raio
  const now = performance.now();
  if (!C.soMats || now - (C.soT || 0) > 1000) {
    const set = new Set();
    for (const v of app.scenes.viewsOf('prop')) if (v._shadowOnly && v.content) v.content.traverse(o => { if (o.isMesh && o.material?.userData?.shadowOnly) set.add(o.material); });
    C.soMats = [...set]; C.soT = now;
  }
  for (const m of C.soMats) { m.userData._side = m.side; m.side = THREE.DoubleSide; }
  let hits;
  try { hits = _rc.intersectObjects(nearSolids(app, C, x, z), true); } finally { for (const m of C.soMats) m.side = m.userData._side; }
  // V9 (2.2c): só malha sólida e visível (sem linha/ponto/sprite/material invisível); escondida só vale se for telhado, andar cortado pela visão ou lote estático
  const okHit = o => {
    if (!o.isMesh || o.isLine || o.isPoints || o.isSprite || o.userData?.helper || !solidMat(o)) return false;
    if (chainVis(o)) return true;
    const ov = ownerView(app, o); return !!(ov?.e?.roof || ov?._shadowOnly);
  };
  for (const h of hits) if (okHit(h.object)) { best = h.point.y; break; }
  // telhado gerado SEM malha carregada: o contorno (com beiral) vale como antes; com malha, o raio acima já mediu a altura real
  for (const v of app.scenes.viewsOf('prop')) {
    const e = v.e, f = e.roof && e.footprint;
    if (!f) continue;
    if (v.content) continue;                                          // com malha carregada (visível ou cortado) o raio mediu a altura real (o "só sombra" conta como dupla face acima)
    const eave = e.position[1];
    if (eave > y && eave < best && x >= f.minX - 0.15 && x <= f.maxX + 0.15 && z >= f.minZ - 0.15 && z <= f.maxZ + 0.15) best = eave;
  }
  return best;
}
/** Movimento horizontal do escalador cruza parede/objeto? (mesmo teste de colisão do andar) */
function blockedAlong(app, e, a, b, y) {
  if (!app.physics?.collides?.(e)) return false;
  const r = app.physics.radiusOf(e), h = e.collider?.height ?? tokenH(e);
  const res = sweepCapsule(a[0], a[2], b[0], b[2], r * 0.9, app.scenes.segments, y + 0.06, y + h);
  return res.blocked || Math.hypot(res.x - b[0], res.z - b[2]) > 0.01;
}
/** Parede empilhada logo acima da face (térreo → 1º andar, mesma fachada): a escalada continua nela. */
function faceAbove(app, C, e) {
  const F = C.face;
  if (F.kind !== 'wall') return null;
  facePoint(C, _fp);
  for (const v of app.scenes.viewsOf('wall')) {
    const w = v.e;
    if (w.id === F.id || Math.abs((w.bottom || 0) - F.top) > 0.25) continue;
    const cv = climbValue(app, w);
    if (cv <= 0) continue;
    const f = wallFace(app, w, _fp);
    if (!f || f.nx * F.nx + f.nz * F.nz < 0.9 || Math.abs(f.dist - (C.r + 0.03)) > 0.25 || f.t < 0.15 || f.t > f.len - 0.15) continue;
    // janela/porta bem acima das mãos: por ali não continua (dá para ir de lado até sair do vão)
    const ops = app.scenes.openingsFor?.(w) || [];
    if (ops.some(o => f.t > o.t0 - 0.25 && f.t < o.t1 + 0.25 && o.bottom < f.bottom + bodyH(e))) continue;
    f.cv = cv;
    return f;
  }
  return null;
}

export function startClimb(app, v, face, { jump = false, source = 'keys', air = false } = {}) {
  const e = v.e;
  if (!face || B.climbs.has(e.id) || inVehicle(e) || app.scenes.isDead(e)) return false;
  const stam = staminaOf(app, e);
  if (stam < 0.06) { app.toast('😮‍💨 Sem fôlego para escalar — descanse um pouco.', 'info'); return false; }
  const r = Math.min(e.collider?.radius ?? 0.25, 0.42);
  const C = {
    face, t: clamp(face.t, r * 0.8, face.len - r * 0.8), y: v.displayPos.y + (jump ? 0.45 : 0.06), r, cv: face.cv ?? climbValue(app, app.store.entity(face.id)),
    source, stamina: stam, slipT: rnd(1, 2.2), slip: 0, syncT: 0, gripAcc: 0, input: null, start: performance.now(), synced: false, mantling: false,
  };
  B.climbs.set(e.id, C);
  B.jumps.delete(e.id);
  ST.delete(e.id);
  placeClimber(app, v, C);
  const ch = { climbing: { id: face.id, side: face.side, h: r3(C.y - face.bottom) }, stamina: r3(stam) };
  if (e.pose === 'crouch') ch.pose = null;
  rawUpdate(app, e.id, ch).then(() => { C.synced = true; });
  playLayerAt(app, _fp, 'scuff', 1.2);
  synth(app, 'grab', _fp, 0.5);
  // teste de Escalar (pacote K, se ligado): CD pela escalabilidade. V5 (50): enquanto o dado rola o token fica preso
  // na parede (não sobe nem anda de lado); falhou → escorrega e cai como sem fôlego (com dano se estiver alto)
  const dc = Math.round(6 + (1 - C.cv) * 16);
  let willRoll = false;
  try { willRoll = !!(app.rules?.wants?.('climb') && app.rules?.skill?.(e.id, 'climb')); } catch { willRoll = false; }
  if (willRoll) { C.pending = true; showBubble(v, '🎲', 30); }
  const done = () => { if (C.pending) { C.pending = false; if (v.act?.bubbleCh === '🎲') v.act.bubbleT = Math.min(v.act.bubbleT, v.act.bubbleAge + 0.3); } };
  try {
    const p = app.rules?.check?.(e.id, 'climb', { dc, label: 'Escalar', action: 'climb' });
    if (p?.then) p.then(res => {
      if (B.climbs.get(e.id) !== C) return;
      done();
      if (res && res.ok === false) {
        if (res.cancelled) { app.toast('🧗 Desistiu de escalar.', 'info'); letGo(app, e.id); return; }
        FAIL_CD.set(e.id, performance.now() + 2500); // empurrando contra a parede não agarra (e rola) de novo na hora
        app.toast(`😖 ${e.name || 'Personagem'} escorregou — falhou no teste de Escalar e caiu!`, 'info');
        showBubble(v, '😵', 1.8);
        letGo(app, e.id, { slip: true, hurt: 'check' });
      }
    }, done);
    else done();
  } catch { done(); /* sem regras */ }
  return true;
}

/** Solta da parede e cai (C/Ctrl, sem fôlego, falhou no teste, objeto apagado). hurt: 'stamina' | 'check' (dano de queda). */
export function letGo(app, id, { slip = false, push = 0.9, vy = 0, silent = false, hurt = false } = {}) {
  const C = B.climbs.get(id);
  B.climbs.delete(id);
  const v = app.scenes.view(id);
  if (!v) return;
  const s = setStamina(app, id, C ? C.stamina : staminaOf(app, v.e));
  s.idle = 0; s.fromClimb = true;
  rawUpdate(app, id, { climbing: null, stamina: s.v >= 1 ? null : r3(s.v) });
  s.synced = Math.round(s.v * 100) / 100;
  const ground = app.scenes.surfaceHeightAt(v.displayPos.x, v.displayPos.z, v.displayPos.y + 0.3, id);
  if (v.displayPos.y - ground < 0.15) { place(app, v, v.displayPos.x, ground, v.displayPos.z); commitNow(app, v); return; }
  const n = C?.face ? [C.face.nx, C.face.nz] : [0, 0];
  startFall(app, v, { vx: n[0] * push, vz: n[1] * push, vy, hurt });
  if (!silent && slip) playLayerAt(app, v.displayPos.toArray(), 'scuff', 1.4);
}

/** Desce até o chão e para de escalar. */
function endClimb(app, id) {
  const C = B.climbs.get(id);
  B.climbs.delete(id);
  const v = app.scenes.view(id);
  if (!v) return;
  const s = setStamina(app, id, C ? C.stamina : 1);
  s.idle = 0; s.fromClimb = true;
  s.synced = Math.round(s.v * 100) / 100;
  commitNow(app, v, { climbing: null, stamina: s.v >= 1 ? null : r3(s.v) });
}

/** No topo: sobe em cima (se houver superfície) ou passa por cima do muro e cai do outro lado. */
function mantle(app, v, C) {
  const F = C.face, id = v.e.id;
  facePoint(C, _fp);
  const inX = -F.nx, inZ = -F.nz;
  const onTop = [_fp[0] + inX * (C.r + 0.03 + Math.min(0.5, Math.max(0.15, F.depth / 2))), 0, _fp[2] + inZ * (C.r + 0.03 + Math.min(0.5, Math.max(0.15, F.depth / 2)))];
  const topY = app.scenes.surfaceHeightAt(onTop[0], onTop[2], F.top + 0.6, id);
  const stand = Math.abs(topY - F.top) < 0.4;
  let target, over = false;
  if (stand) target = [onTop[0], topY, onTop[2]];
  else if (F.kind === 'wall' || F.depth < 2.5) {
    // muro/objeto fino: passa por cima e desce do outro lado
    const d = C.r + 0.03 + F.depth + C.r + 0.25;
    target = [_fp[0] + inX * d, F.top + 0.08, _fp[2] + inZ * d];
    over = true;
  } else return false;
  // V5 (24): não sobe atravessando parede (andar de cima, muro mais alto atrás) nem para baixo de telhado/piso
  const v0 = v.e;
  if (blockedAlong(app, v0, _fp, target, F.top)) return false;
  const need = bodyH(v0) * 0.85;
  if (ceilingAt(app, C, target[0], target[2], target[1] + 0.05) < target[1] + need) return false;
  if (ceilingAt(app, C, _fp[0], _fp[2], F.top - 0.1) < F.top + 0.5) return false;
  C.mantling = true;
  const start = [_fp[0], C.y, _fp[2]];
  const f = Math.atan2(inZ, inX);
  const rise = Math.max(0.2, F.top + 0.05 - start[1]);
  const T1 = clamp(rise / 1.6, 0.25, 0.6), T2 = 0.35;
  B.climbs.delete(id);
  synth(app, 'grab', _fp, 0.6);
  runScript(app, id, {
    update(view, t) {
      if (t < T1) { const k = t / T1; place(app, view, start[0] + inX * 0.05 * k, start[1] + rise * (1 - (1 - k) * (1 - k)), start[2] + inZ * 0.05 * k, f); if (view.act) view.act.climbMove = 0.2; return false; }
      const k = Math.min(1, (t - T1) / T2), e2 = k * k * (3 - 2 * k);
      const y0 = start[1] + rise;
      place(app, view, start[0] + (target[0] - start[0]) * e2, y0 + (target[1] - y0) * e2 + Math.sin(k * Math.PI) * 0.12, start[2] + (target[2] - start[2]) * e2, f);
      if (view.act) view.act.vault = 0.2;
      return k >= 1;
    },
    end(view) {
      const s = setStamina(app, id, C.stamina);
      s.idle = 0; s.synced = Math.round(s.v * 100) / 100;
      if (over) {
        rawUpdate(app, id, { climbing: null, stamina: s.v >= 1 ? null : r3(s.v) });
        startFall(app, view, { vx: inX * 1.1, vz: inZ * 1.1, vy: 1.2 });
      }
    },
    extra: over ? null : { climbing: null, stamina: r3(C.stamina) },
    noCommit: over,
    cancel() { rawUpdate(app, id, { climbing: null }); },
  });
  return true;
}

// ---------------------------------------------------------------------------------------------- por quadro
const NO_INPUT = Object.freeze({ up: 0, lat: 0 }), AUTO_INPUT = Object.freeze({ up: 1, lat: 0 });
const _fp0 = [0, 0, 0];
function tickClimb(app, dt) {
  for (const [id, C] of B.climbs) {
    const v = app.scenes.view(id), e = app.store.entity(id);
    // V9: solta o `dragging` que o place() ligou, senão o corpo de quem morreu pendurado ignora a posição do servidor e fica na parede
    if (!v || !e || inVehicle(e) || app.scenes.isDead(e) || !app.interaction.canControl(e)) { if (v) v.dragging = false; B.climbs.delete(id); continue; }
    // o objeto escalado sumiu ou o servidor limpou `climbing` (objeto apagado / mestre): cai
    if (!app.store.entity(C.face.id) || (C.synced && !e.climbing)) { letGo(app, id, { silent: true }); continue; }
    const auto = C.source === 'auto';
    // V5 (50): esperando o dado do teste → parado na parede
    const inp = C.pending ? NO_INPUT : auto ? AUTO_INPUT : (C.input || NO_INPUT);
    if (!auto && app.cameras.followTarget?.e?.id !== id) C.input = null; // saiu da 3ª pessoa: fica pendurado
    const wet = weatherWet(app, v, facePoint(C, _fp));
    const drunk = e.drunk || 0;
    const sp = (0.45 + 0.85 * C.cv) * (1 - wet * 0.3) * (1 - drunk * 0.4) * (C.boost > 0 ? 2.6 : 1);
    let dy = inp.up * sp * dt, dl = inp.lat * sp * 0.8 * dt;
    if (C.pending) { dy = 0; dl = 0; }
    if (C.boost > 0) { C.boost -= dt; dy = Math.max(dy, 2.6 * dt); }
    if (C.slip > 0) { C.slip -= dt; dy = -1.4 * dt; dl = 0; }
    C.y += dy;
    // V5 (24): de lado não atravessa parede/objeto que encosta na face escalada
    if (dl) {
      const t0 = C.t;
      facePoint(C, _fp0);
      C.t = clamp(C.t + dl, C.r * 0.8, C.face.len - C.r * 0.8);
      facePoint(C, _fp);
      if (C.t !== t0 && blockedAlong(app, e, _fp0, _fp, C.y)) { C.t = t0; dl = 0; }
    }
    facePoint(C, _fp);
    // teto acima (piso do andar de cima, beiral do telhado, laje): a cabeça não passa dele
    if (dy > 0) {
      const lim = ceilingAt(app, C, _fp[0], _fp[2], C.y - dy + 0.3) - 0.03 - bodyH(e);
      if (C.y > lim) {
        C.y = Math.max(lim, C.y - dy); dy = 0; // não sobe mais (não empurra para baixo de uma vez)
        if (!C.ceilToast && inp.up > 0) { C.ceilToast = true; app.toast('🧱 Tem teto/telhado logo acima — não dá para subir mais por aqui.', 'info'); }
      }
    }
    const moving = Math.abs(dy) + Math.abs(dl) > 1e-5;
    const ground = app.scenes.surfaceHeightAt(_fp[0], _fp[2], C.y + 0.3, id);
    // (esperando o dado: continua agarrado mesmo encostado no chão — senão soltava e agarrava de novo, rolando outra vez)
    if (C.y <= ground + 0.02 && dy <= 0 && !C.pending && performance.now() - C.start > 350) { C.y = ground; placeClimber(app, v, C); endClimb(app, id); continue; }
    C.y = Math.max(C.y, ground);
    // topo: as mãos alcançam a borda
    const reach = tokenH(e) * 0.82;
    if (C.y + reach >= C.face.top) {
      const up = inp.up > 0 && C.slip <= 0;
      // parede empilhada (fachada do andar de cima): continua escalando nela
      const above = up ? faceAbove(app, C, e) : null;
      if (above) {
        C.face = above; C.cv = above.cv; C.t = clamp(above.t, C.r * 0.8, above.len - C.r * 0.8);
        rawUpdate(app, id, { climbing: { id: above.id, side: above.side, h: r3(C.y - above.bottom), hang: C.hang || null } });
      } else {
        if (up && mantle(app, v, C)) continue;
        C.y = C.face.top - reach;
        if (up && !C.topToast) { C.topToast = true; app.toast('🧗 Não dá para subir no topo por aqui (parede/telhado no caminho). Ande de lado ou desça.', 'info'); }
      }
    }
    // fôlego (o mestre ajusta o máximo: staminaMax)
    const drain = (moving && dy >= 0 ? 0.06 * (1.3 - C.cv) : 0.015 * (1.2 - C.cv)) * (1 + wet * 0.4 + drunk * 0.5) / staminaMax(e);
    if (!C.pending) C.stamina -= drain * dt;
    if (C.stamina <= 0) {
      C.stamina = 0;
      app.toast(`😮‍💨 ${e.name || 'Personagem'} ficou sem fôlego e caiu!`, 'info');
      showBubble(v, '😵', 1.8);
      letGo(app, id, { slip: true, hurt: 'stamina' });
      continue;
    }
    // chuva/neve: escorrega de vez em quando subindo
    if (wet > 0 && inp.up > 0 && C.slip <= 0) {
      C.slipT -= dt;
      if (C.slipT <= 0) {
        C.slipT = rnd(1.0, 2.2);
        if (Math.random() < wet * (1.15 - C.cv) * 0.85) {
          C.slip = rnd(0.2, 0.4); C.stamina -= 0.03 / staminaMax(e);
          playLayerAt(app, _fp, 'scuff', 1.3);
          if (!C.slipToast) { C.slipToast = true; app.toast('🌧️ A parede está molhada — escorregando!', 'info'); }
        }
      }
    }
    placeClimber(app, v, C);
    if (moving && v.act) v.act.climbMove = 0.25;
    if (moving) {
      C.gripAcc += Math.abs(dy) + Math.abs(dl);
      if (C.gripAcc > 0.42) { C.gripAcc = 0; playLayerAt(app, [_fp[0], _fp[1] + tokenH(e) * 0.8, _fp[2]], 'scuff', 0.7, e.gait === 'sneak' ? 'sneak' : 'walk'); }
      scheduleCommit(app, v, 600);
    }
    // sincroniza fôlego/altura ~1 Hz
    C.syncT += dt;
    const hang = C.stamina < 0.25 || C.slip > 0;
    if (C.syncT > 1 || hang !== !!C.hang) {
      C.syncT = 0; C.hang = hang;
      rawUpdate(app, id, { stamina: r3(C.stamina), 'climbing.h': r3(C.y - C.face.bottom), 'climbing.hang': hang || null });
    }
  }
  // fôlego volta no chão (depois de 1 s parado de escalar)
  const now = performance.now();
  for (const [id, s] of ST) {
    const e = app.store.entity(id);
    if (!e) { ST.delete(id); continue; }
    s.idle += dt;
    // V8 (2.1e): fim dos 5 s ofegantes → só caminha; volta a correr com fôlego ≥ 0,3
    if (s.exh) {
      if (!s.exh.walk && now >= s.exh.until) { s.exh.walk = true; rawUpdate(app, id, { exhausted: null }); }
      else if (s.exh.walk && s.v >= 0.3) s.exh = null;
    }
    const vw = app.scenes.view(id);
    let moving = false;
    if (vw) { moving = Math.hypot(vw.displayPos.x - s.lx, vw.displayPos.z - s.lz) > 0.4 * dt; s.lx = vw.displayPos.x; s.lz = vw.displayPos.z; }
    const panting = !!s.exh && !s.exh.walk;
    // V8 (2.1e): devagar andando (~0,05/s), mais parado (~0,12/s); depois de escalar volta mais rápido (0,22/s, como antes)
    if (!panting && s.v < 1 && (now - s.drainAt > 800) && (s.idle > 1 || !s.fromClimb)) {
      const rate = s.fromClimb ? 0.22 : moving ? 0.05 : 0.12;
      s.v = Math.min(1, s.v + dt * rate * Math.sqrt(staminaMax(e)));
      if (s.v >= 1) s.fromClimb = false;
      syncStamina(app, id);
    }
    if (s.v >= 1 && s.synced >= 1 && !s.exh) ST.delete(id);
  }
}

// ---------------------------------------------------------------------------------------------- entrada (3ª pessoa)
const _cam = new THREE.Vector3();
function climbInput(app, v, ctx) {
  const C = B.climbs.get(v.e.id);
  if (!C || C.source === 'auto') return;
  const K = app.keys;
  const up = (K.isDown('move.forward') ? 1 : 0) - (K.isDown('move.back') ? 1 : 0);
  let lat = (K.isDown('move.right') ? 1 : 0) - (K.isDown('move.left') ? 1 : 0);
  if (lat) {
    app.engine.camera.getWorldDirection(_cam);
    const rx = -_cam.z, rz = _cam.x; // direita da câmera
    lat *= Math.sign(rx * C.face.ux + rz * C.face.uz) || 1;
  }
  C.input = { up, lat };
  void ctx;
}

function climbJump(app, v) {
  const C = B.climbs.get(v.e.id);
  if (!C || C.slip > 0 || C.boost > 0 || C.pending) return true;
  if (app.keys.isDown('move.back')) { // salta para trás, longe da parede
    C.stamina -= 0.08 / staminaMax(v.e);
    letGo(app, v.e.id, { push: 3.2, vy: 4.2 });
    return true;
  }
  const cost = 0.12 / staminaMax(v.e);
  if (C.stamina < cost) { showBubble(v, '😮‍💨', 1.4); return true; }
  C.stamina -= cost;
  C.boost = 0.32;
  playLayerAt(app, v.displayPos.toArray(), 'scuff', 1.1);
  return true;
}

/** V9 (2.2a): agarrar só pela tecla Escalar (F = Interagir), de frente para a parede/objeto — nunca andando nem pulando. */
const FAIL_CD = new Map(); // tokenId → até quando não agarra depois de falhar no teste (ms)
const RESTING_POSES = new Set(['sit', 'sit_floor', 'lie', 'sleep']);
/** V9 (2.2a): face que a tecla Escalar agarraria agora (de frente; no ar só no pulo, alcance menor) — ou null. */
export function climbTarget(app, v, { ignoreFail = false } = {}) {
  const e = v.e, J = B.jumps.get(e.id);
  if (B.climbs.has(e.id) || inVehicle(e) || e.ride || e.mountId || e.carry?.id || B.carriers.has(e.id) || B.scripts.has(e.id)) return null;
  if (e.pose === 'swim' || RESTING_POSES.has(e.pose || '') || app.scenes.isDead?.(e)) return null;
  if (J && (J.fall || J.t < 0.12)) return null;              // caindo não agarra (igual a antes)
  if (!ignoreFail && (FAIL_CD.get(e.id) || 0) > performance.now()) return null;
  const f = e.facing || 0, air = !!J;
  // "encarando": perto e de frente (no chão 0,6 m e ~32°; no ar 0,55 m e ~45°)
  return findClimbable(app, v.displayPos.toArray(), { dir: [Math.cos(f), Math.sin(f)], reach: air ? 0.55 : 0.6, minFacing: air ? 0.7 : 0.85, air, doorMargin: 0.6 });
}
const _na = new THREE.Vector3(), _nb = new THREE.Vector3(), _nf = new THREE.Vector3();
/**
 * V9 (2.2a): há OUTRA ação de F (abrir porta/janela, levantar ou empurrar móvel, armário, NPC…) à frente do personagem e MAIS PERTO que a
 * parede? Então o F faz ela, não escala. Mesma regra de alcance/rótulo do aviso do thirdPerson.js (2,1 m, labelFor, sem parede no meio).
 * Se a própria face é o objeto que tem a ação (armário, móvel), a ação do objeto vale (não dá para abri-lo se o F escalasse sempre).
 */
export function nearerAction(app, v, face) {
  const tp = app.thirdPerson;
  if (!tp?.labelFor) return false;
  const p = v.displayPos, f = v.e.facing || 0;
  _nf.set(Math.cos(f), 0, Math.sin(f));
  const lim = Math.max(face.dist, 0);
  for (const w of app.scenes.views.values()) {
    const e = w.e;
    if (!e || e.id === v.e.id || !w.root.visible || !(e.kind === 'door' || e.kind === 'window' || e.kind === 'prop' || e.kind === 'token')) continue;
    if (/^(veh|mount):/.test(e.primitive || '') || (e.kind === 'prop' && e.primitive === 'stairs')) continue;
    if (e.kind === 'token') _na.copy(w.displayPos).setY(w.displayPos.y + 1);
    else if (e.a && e.b) _na.set((e.a[0] + e.b[0]) / 2, (e.bottom || 0) + 1, (e.a[1] + e.b[1]) / 2);
    else w.root.getWorldPosition(_na);
    if (Math.abs(_na.y - 1 - p.y) > 1.6) continue;
    _na.y = p.y;
    const d = _na.distanceTo(p);
    if (d > 2.1 || (e.id !== face.id && d >= lim)) continue;   // mais longe que a parede (a menos que seja o próprio objeto escalado)
    const dot = d > 0.01 ? _nb.copy(_na).sub(p).normalize().dot(_nf) : 1;
    if (dot < 0.3) continue;                                    // só "à frente"
    if (!tp.labelFor(e)) continue;
    if (app.reach?.blocked(v.e, e)) continue;
    return true;
  }
  return false;
}
/** V9 (2.2a): o que o F faz agora de frente para uma parede: a face que ele escalaria, ou null (outra ação, ou nada). */
export function climbDecision(app, v) {
  const face = climbTarget(app, v);
  return face && !nearerAction(app, v, face) ? face : null;
}
function tryClimb(app, v) { const face = climbDecision(app, v); return face ? startClimb(app, v, face, { air: B.jumps.has(v.e.id) }) : false; }

// ---------------------------------------------------------------------------------------------- tabuleiro
/** Botão direito → Escalar: vai até a parede/objeto e sobe sozinho até o topo. */
export async function climbFrom(app, tokenId, targetId, point = null) {
  const v = app.scenes.view(tokenId), e = v?.e;
  if (!e) return;
  if (B.climbs.has(tokenId)) return letGo(app, tokenId);
  const near = point ? [point.x, e.position[1], point.z] : e.position;
  let face = findClimbable(app, near, { id: targetId, reach: 30, minFacing: -2 });
  if (!face) return app.toast('🧗 Não dá para escalar por aqui (baixo demais, porta/janela no caminho ou não escalável).', 'info');
  // ponto de partida: na base da face, do lado do token
  const fx = face.ax + face.ux * face.t + face.nx * 0.45, fz = face.az + face.uz * face.t + face.nz * 0.45;
  const fy = app.scenes.surfaceHeightAt(fx, fz, Math.max(e.position[1], face.bottom) + 0.6, tokenId);
  if (flatDist(e.position, [fx, 0, fz]) > 0.6) {
    B.suppressStand.add(tokenId);
    try { await app.store.moveToken(tokenId, [r3(fx), r3(fy), r3(fz)], Math.atan2(-face.nz, -face.nx)); } catch (err) { return app.toast(err.message, 'error'); }
    await sleep(Math.min(1500, 300 + flatDist(e.position, [fx, 0, fz]) * 120));
    setTimeout(() => B.suppressStand.delete(tokenId), 600);
  }
  const v2 = app.scenes.view(tokenId);
  if (!v2) return;
  face = findClimbable(app, v2.displayPos.toArray(), { id: targetId, reach: 1.2, minFacing: -2 }) || face;
  startClimb(app, v2, face, { source: 'auto' });
}

// ---------------------------------------------------------------------------------------------- mestre
export function climbDialog(app, ids) {
  const st = app.store;
  const ents = ids.map(id => st.entity(id)).filter(e => e && (e.kind === 'wall' || e.kind === 'prop'));
  if (!ents.length || !st.isGM) return;
  const e0 = ents[0];
  const wid = 'act-climb-' + e0.id;
  let mode = e0.climb === false ? 'no' : typeof e0.climb === 'number' ? 'set' : 'auto';
  let val = typeof e0.climb === 'number' ? e0.climb : climbValue(app, e0) || 0.5;
  const out = h('span', { style: { width: '48px', textAlign: 'right' } });
  const slider = h('input', { type: 'range', min: 0.05, max: 1, step: 0.05, value: val, style: { flex: 1 }, oninput: ev => { val = +ev.target.value; mode = 'set'; sel.value = 'set'; upd(); } });
  const sel = h('select', { style: { width: '100%' }, onchange: ev => { mode = ev.target.value; upd(); } },
    h('option', { value: 'auto', selected: mode === 'auto' }, 'Padrão (automático)'), h('option', { value: 'set', selected: mode === 'set' }, 'Definido'), h('option', { value: 'no', selected: mode === 'no' }, 'Não escalável'));
  const desc = h('div', { style: { fontSize: '12px', opacity: 0.8, minHeight: '32px' } });
  const upd = () => {
    out.textContent = mode === 'no' ? '—' : `${Math.round((mode === 'auto' ? climbValue(app, { ...e0, climb: undefined }) : val) * 100)}%`;
    slider.disabled = mode !== 'set';
    const v = mode === 'auto' ? climbValue(app, { ...e0, climb: undefined }) : val;
    desc.textContent = mode === 'no' ? 'Ninguém consegue escalar (vidro, liso, proibido).'
      : v >= 0.8 ? 'Fácil (pedras, treliça, cordas): sobe rápido e gasta pouco fôlego.' : v >= 0.45 ? 'Normal: tijolo, madeira, pedra.' : v >= 0.2 ? 'Difícil: liso, poucos apoios — lento, gasta muito fôlego, escorrega na chuva.' : 'Quase impossível.';
  };
  upd();
  const apply = () => {
    const value = mode === 'no' ? false : mode === 'auto' ? null : r3(val);
    st.updateEntities(ents.map(e => ({ id: e.id, changes: { climb: value } }))).catch(err => app.toast(err.message, 'error'));
    closeWindow(wid);
  };
  const scDef = st.scene?.climbDefault;
  const defRow = h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', marginTop: '10px', fontSize: '12px' } }, 'Padrão das paredes desta cena:',
    h('input', { type: 'number', min: 0, max: 1, step: 0.05, value: typeof scDef === 'number' ? scDef : 0.5, style: { width: '64px' }, onchange: ev => st.updateScene?.(st.viewSceneId, { climbDefault: clamp(+ev.target.value || 0, 0, 1) })?.catch?.(() => { }) }));
  openWindow(wid, {
    title: `🧗 Escalabilidade — ${ents.length > 1 ? ents.length + ' estruturas' : e0.name || (e0.kind === 'wall' ? 'Parede' : 'Objeto')}`, width: 380,
    content: h('div', h('div', { style: { margin: '6px 0' } }, sel),
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '6px 0' } }, h('span', { style: { fontSize: '12px', opacity: 0.8 } }, 'Difícil'), slider, h('span', { style: { fontSize: '12px', opacity: 0.8 } }, 'Fácil'), out), desc,
      e0.kind === 'wall' ? defRow : null,
      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '12px' } }, h('button.primary', { onclick: apply }, 'Aplicar'))),
  });
}

export function staminaDialog(app, ids) {
  const st = app.store;
  const toks = ids.map(id => st.entity(id)).filter(e => e?.kind === 'token');
  if (!toks.length || !st.isGM) return;
  const t0 = toks[0];
  const wid = 'act-stam-' + t0.id;
  let max = staminaMax(t0), cur = staminaOf(app, t0);
  const max0 = max; // V8 (2.1e): só grava o máximo se o mestre mexer (senão continua vindo de Constituição/Vigor)
  const o1 = h('span', { style: { width: '54px', textAlign: 'right' } }, `${max.toFixed(2)}×`), o2 = h('span', { style: { width: '54px', textAlign: 'right' } }, `${Math.round(cur * 100)}%`);
  const row = (label, input, out) => h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '6px 0' } }, h('span', { style: { flex: '0 0 130px' } }, label), input, out);
  const s1 = h('input', { type: 'range', min: 0.25, max: 3, step: 0.05, value: max, style: { flex: 1 }, oninput: ev => { max = +ev.target.value; o1.textContent = `${max.toFixed(2)}×`; } });
  const s2 = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: cur, style: { flex: 1 }, oninput: ev => { cur = +ev.target.value; o2.textContent = `${Math.round(cur * 100)}%`; } });
  // V8 (2.1e): o fôlego ao correr/atacar escalando vale para tokens e não para monstros; aqui o mestre decide por token (padrão = regra da mesa)
  const onSel = h('select', { style: { flex: 1 } }, ...[['', 'Padrão da mesa (tokens sim, monstros não)'], ['1', 'Ligado neste token'], ['0', 'Desligado neste token']].map(([v, l]) => h('option', { value: v, selected: (t0.staminaOn === true ? '1' : t0.staminaOn === false ? '0' : '') === v }, l)));
  const apply = () => {
    const on = onSel.value === '1' ? true : onSel.value === '0' ? false : null;
    st.updateEntities(toks.map(e => ({ id: e.id, changes: { ...(Math.abs(max - max0) > 0.001 ? { staminaMax: Math.abs(max - 1) < 0.01 ? null : r3(max) } : {}), stamina: cur >= 1 ? null : r3(cur), staminaOn: on } }))).catch(err => app.toast(err.message, 'error'));
    for (const e of toks) { const C = B.climbs.get(e.id); if (C) C.stamina = cur; else if (ST.has(e.id)) { const s = ST.get(e.id); s.v = cur; s.synced = cur; } }
    closeWindow(wid);
  };
  openWindow(wid, {
    title: `🫁 Fôlego — ${toks.length > 1 ? toks.length + ' tokens' : t0.name || 'token'}`, width: 400,
    content: h('div', h('div', { style: { fontSize: '12px', opacity: 0.8 } }, 'Fôlego gasta escalando (mais em superfícies difíceis e na chuva), correndo e atacando na parede, e volta no chão. O máximo é a resistência: 2× aguenta o dobro antes de cansar (sem valor, vem de Constituição/Vigor da ficha).'),
      row('Fôlego máximo', s1, o1), row('Fôlego agora', s2, o2), row('Fôlego (correr)', onSel, h('span')),
      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '12px' } }, h('button.primary', { onclick: apply }, 'Aplicar'))),
  });
}

// ---------------------------------------------------------------------------------------------- dano de queda (V5, 51)
/** V9: água de 1 m ou mais no ponto de pouso amortece a queda (tokenWater: quem pousa numa ponte sobre o rio não está na água). */
export function deepWaterAt(app, e, p) { return (app.water?.world?.tokenWater?.(e, p[0], p[2], p[1])?.depth || 0) >= 1; }
/** Pouso de uma queda: se a regra da mesa der dano, o servidor rola, aplica, deixa deitado e grava a posição. */
function onLanded(app, v, { drop, fall, hurt, at }) {
  const e = v.e;
  if (!app.interaction.canControl(e) || e.vehicleId || e.mountId) return false;
  if (deepWaterAt(app, e, at || v.displayPos.toArray())) return true; // água funda: sem dano; `true` = movement.js não escreve "caiu de X m"
  if (app.scenes.isDead?.(e)) return false; // V9 (2.2d): pulo voluntário também é queda (quem decide: hurt || cfg.any); corpo caindo é do 2.3b
  const cfg = fallConfig(app.store.state?.settings);
  if (!cfg.on || !(hurt || cfg.any) || !fallDice(cfg, drop)) return false;
  // a gravação comum da posição (60 ms depois) faria o token "levantar" (andar = levantar): vai tudo junto aqui
  clearTimeout(app.interaction._followCommit); clearTimeout(v._actCommit);
  B.suppressStand.add(e.id);
  const pos = (at || v.displayPos.toArray()).map(r3);
  app.socket.request('climb.fall', { sceneId: app.store.viewSceneId, id: e.id, height: r3(drop), position: pos, facing: r3(e.facing || 0), cause: hurt === 'stamina' || hurt === 'check' ? hurt : 'fall' })
    .then(res => {
      v.dragging = false;
      if (!res?.ok) { commitNow(app, v); return; }
      const p = v.displayPos;
      app.playFx({ type: 'float', position: [p.x, p.y + 0.9, p.z], text: `-${res.damage}`, color: '#ff4d4d' });
      app.playFx({ type: 'vfx', vfx: 'dust-impact', position: [p.x, p.y + 0.1, p.z], scale: 0.7 });
      showBubble(v, '🤕', 2.2);
    })
    .catch(err => { v.dragging = false; console.warn('[escalada] queda', err?.message || err); commitNow(app, v); })
    .finally(() => setTimeout(() => B.suppressStand.delete(e.id), 900));
  return true;
}

/** Janela do mestre: liga/desliga e ajusta o dano de queda (gravado na mesa: settings.falls). */
export function fallDialog(app) {
  const st = app.store;
  if (!st.isGM) return;
  const wid = 'act-falls';
  const c = fallConfig(st.state?.settings);
  const row = (label, input, hint = '') => h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '6px 0' }, title: hint }, h('span', { style: { flex: '0 0 170px' } }, label), input);
  const on = h('input', { type: 'checkbox', checked: c.on });
  const minFt = h('input', { type: 'number', min: 1, max: 500, step: 1, value: c.minFt, style: { width: '80px' } });
  const perFt = h('input', { type: 'number', min: 1, max: 500, step: 1, value: c.perFt, style: { width: '80px' } });
  const die = h('select', { style: { width: '80px' } }, ...[4, 6, 8, 10, 12, 20].map(d => h('option', { value: d, selected: d === c.die }, 'd' + d)));
  const maxDice = h('input', { type: 'number', min: 1, max: 100, step: 1, value: c.maxDice, style: { width: '80px' } });
  const prone = h('input', { type: 'checkbox', checked: c.prone });
  const any = h('input', { type: 'checkbox', checked: c.any });
  const prev = h('div', { style: { fontSize: '12px', opacity: 0.85, minHeight: '34px', marginTop: '6px' } });
  const read = () => ({ on: on.checked, minFt: +minFt.value || 10, perFt: +perFt.value || 10, die: +die.value || 6, maxDice: +maxDice.value || 20, prone: prone.checked, any: any.checked, v: 2 });
  const upd = () => { const f = fallConfig({ falls: read() }); prev.textContent = `${fallRuleText(f)} Ex.: 6 m (${Math.round(6 * M_TO_FT)} pés) → ${fallDice(f, 6) || 0}d${f.die}.`; };
  for (const el of [on, minFt, perFt, die, maxDice, prone, any]) el.addEventListener('input', upd);
  upd();
  const apply = () => {
    app.socket.request('room.settings', { changes: { falls: read() } }).catch(err => app.toast(err.message, 'error'));
    closeWindow(wid);
  };
  openWindow(wid, {
    title: '🤕 Dano de queda', width: 430,
    content: h('div',
      h('div', { style: { fontSize: '12px', opacity: 0.8 } }, 'Quem fica sem fôlego ou falha no teste de Escalar num lugar alto cai deitado no chão e toma dano (rolado e aplicado pelo servidor na ficha do token).'),
      row('Ligado', on), row('Altura mínima (pés)', minFt, '10 pés ≈ 3 m'), row('1 dado a cada (pés)', perFt), row('Dado', die), row('Máximo de dados', maxDice),
      row('Cai deitado', prone), row('Qualquer queda alta', any, 'Também ao soltar da parede de propósito, pular de lugares altos etc.'), prev,
      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '12px' } }, h('button.primary', { onclick: apply }, 'Aplicar'))),
  });
}

// ---------------------------------------------------------------------------------------------- instalação
export function installClimb(app) {
  B.hooks.climbInput = (v, ctx) => climbInput(app, v, ctx);
  B.hooks.climbJump = v => climbJump(app, v);
  B.hooks.tryClimb = v => tryClimb(app, v);
  // V9 (2.2a): aviso "F — 🧗 Escalar" (estilo .tp-hint) e a tecla Escalar (alias de Interagir), só de frente para a face.
  // Uma decisão só (climbDecision): o aviso e a tecla fazem a mesma coisa; escada e veículo têm prioridade; outra ação de F
  // mais perto, à frente (porta, janela, móvel…), também — aí o aviso do thirdPerson.js aparece no lugar deste.
  app.keys?.register?.('act.climb', { label: 'Escalar (de frente para parede/objeto escalável)', group: 'Movimento (3ª pessoa)' });
  const hint = h('div.tp-hint.climb-hint'); hint.style.display = 'none'; (app.viewport || document.body).append(hint);
  const otherHint = () => document.querySelector('.stairs-hint')?.style.display === '' || !!document.querySelector('.veh-hint.on');
  const mine = () => { const c = app.cameras, v = c.mode === 'follow' && !c.spectate ? c.followTarget : null;
    return v && app.interaction.canControl(v.e) && !v.e.vehicleId ? v : null; };
  let hT = 0, hKey = '', hAt = 0, hFace = null;
  app.frameHooks.push(dt => {
    if ((hT += dt) < 0.15) return; hT = 0;
    const v = mine();
    if (!v || otherHint()) { hFace = null; hKey = ''; }
    else {
      const p = v.displayPos, now = performance.now(), k = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)},${(v.e.facing || 0).toFixed(2)},${B.jumps.has(v.e.id)}`;
      if (k !== hKey || now - hAt > 600) { hKey = k; hAt = now; hFace = climbDecision(app, v); }   // parado e virado para o mesmo lado: só revê a cada 0,6 s (uma porta pode abrir)
    }
    if (hFace) {
      hint.textContent = `${app.keys?.label('act.climb') || 'F'} — 🧗 Escalar`; hint.style.display = '';
      const tpHint = document.querySelector('.tp-hint:not(.climb-hint):not(.swim-hint)'); if (tpHint) tpHint.style.display = 'none'; // um aviso só: o do thirdPerson.js cede na hora (ele já cede no quadro seguinte)
    } else hint.style.display = 'none';
  });
  app.keys?.on('act.climb', () => { const v = mine(); if (!v || otherHint()) return false; hKey = ''; return !!tryClimb(app, v); });
  B.hooks.exhausted = e => isExhausted(app, e); // V8 (2.1e): movement.js (moveGate) consulta sem importar este arquivo
  B.hooks.letGo = (id, o) => letGo(app, id, o); // V8 (2.1e): repassa as opções (slip, hurt)
  B.hooks.landed = (v, info) => onLanded(app, v, info);
  app.frameHooks.push(dt => { if (app.store.state) tickClimb(app, Math.min(dt, 0.05)); });
  // ao carregar a cena com um token meu marcado como escalando (recarregou a página): cai até o chão
  let checked = false;
  app.scenes.on('loaded', () => { checked = false; });
  app.frameHooks.push(() => {
    if (checked || !app.store.state) return;
    checked = true;
    for (const e of app.store.myTokens?.() || []) {
      if (!e.climbing || B.climbs.has(e.id) || !app.interaction.canControl(e)) continue;
      const v = app.scenes.view(e.id);
      rawUpdate(app, e.id, { climbing: null });
      if (v) startFall(app, v);
    }
  });
}
