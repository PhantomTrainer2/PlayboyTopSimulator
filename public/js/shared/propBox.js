// V9 (F3P-1): caixa de colisão dos objetos conhecida pelo SERVIDOR e pelo cliente (mesma conta), para empurrar móveis.
// A tabela PROP_BOXES (shared/propBoxes.js) é GERADA por tools/qa/tests/y9_f3p_boxes.mjs (WRITE=1): id da primitiva → [x0, z0, x1, z1, y0, y1]
// (caixa local, com os parâmetros padrão) + [w, d, h] padrão quando a primitiva tem esses parâmetros.
import { PROP_BOXES } from './propBoxes.js';
import { inRect, walkRect } from './mapEdge.js';
import { openingClosed } from './reach.js';
export const LIFTABLE = /table|mesa|desk|crate|caixote|caixa|box|barrel|barril|rock|pedra|stone|boulder|rocha|shelf|estante|bookcase|cabinet|arm[aá]rio|chest|ba[uú]|sof[aá]|bench|banco|trunk/i;
export const NEVER = /(^|:)(floor|roof|stairs?)\b|^(veh|mount):|\b(bed|cama|bunk|beliche|mattress|colch[aã]o)\b/i;
const num = (v, d) => (Number.isFinite(+v) ? +v : d);

/** O tipo de objeto pode ser levantado/empurrado (sem olhar quem está em cima)? prop.liftable do mestre vence. */
export function isLiftableProp(e) {
  if (!e || e.kind !== 'prop' || e.liftable === false || e.interact?.locked || e.gmOnly) return false;
  if (e.liftable === true) return true;
  const id = String(e.primitive || ''), nm = String(e.name || '');
  return !NEVER.test(id) && !NEVER.test(nm) && (LIFTABLE.test(id) || LIFTABLE.test(nm));
}

/** Caixa local já com parâmetros e escala: { x0, z0, x1, z1, y0, y1 } ou null (modelo importado / primitiva fora da tabela). */
export function boxOf(e) {
  if (!e || e.kind !== 'prop' || e.model) return null;
  const T = PROP_BOXES[e.primitive === 'chest' ? 'pack:chest' : e.primitive]; if (!T) return null;
  const s = e.scale || [1, 1, 1], p = e.params || {}, k = (n, i) => (T[6 + i] > 0 && num(p[n], 0) > 0 ? num(p[n], 0) / T[6 + i] : 1);
  const sx = num(s[0], 1) * k('w', 0), sy = num(s[1], 1) * k('h', 2), sz = num(s[2], 1) * k('d', 1);
  return { x0: Math.min(T[0] * sx, T[2] * sx), z0: Math.min(T[1] * sz, T[3] * sz), x1: Math.max(T[0] * sx, T[2] * sx), z1: Math.max(T[1] * sz, T[3] * sz), y0: T[4] * sy, y1: T[5] * sy };
}

/** CD de Força pelo volume (m³): null = pesado demais; undefined = tamanho desconhecido. prop.liftDc do mestre vence. */
export function liftDcOf(e) {
  if (e?.liftDc != null && Number.isFinite(+e.liftDc)) return +e.liftDc;
  const b = boxOf(e); if (!b) return undefined;
  const v = (b.x1 - b.x0) * (b.y1 - b.y0) * (b.z1 - b.z0);
  return v < 0.15 ? 10 : v < 0.6 ? 13 : v < 1.5 ? 15 : v < 3.5 ? 18 : null;
}

// ------------------------------------------------------------------ retângulos orientados no chão: { x, z, ux, uz, hx, hz, y0, y1 }
export function rectOf(e, pos = e.position) {
  const b = boxOf(e); if (!b || !Array.isArray(pos)) return null;
  const r = num(e.rotation?.[1], 0), c = Math.cos(r), s = Math.sin(r), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  return { x: pos[0] + cx * c + cz * s, z: pos[2] - cx * s + cz * c, ux: c, uz: -s, hx: (b.x1 - b.x0) / 2, hz: (b.z1 - b.z0) / 2, y0: pos[1] + b.y0, y1: pos[1] + b.y1 };
}
export function segRect(e) {
  const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz) || 1, b = e.bottom || 0;
  return { x: (e.a[0] + e.b[0]) / 2, z: (e.a[1] + e.b[1]) / 2, ux: dx / l, uz: dz / l, hx: l / 2, hz: Math.max(0.02, (e.thickness ?? (e.kind === 'wall' ? 0.2 : 0.1)) / 2), y0: b, y1: b + (e.height ?? (e.kind === 'door' ? 2.2 : 3)) };
}
/**
 * Retângulos sólidos de uma parede: a entidade da parede atravessa o vão da porta inteiro, então cada porta encaixada (aberta OU fechada) abre um
 * buraco; sobram os pedaços dos lados, a verga e o que houver embaixo. A porta fechada é obstáculo próprio (segRect dela). Janela não corta: o
 * peitoril barra. Mesmas tolerâncias de shared/reach.js (inOpening). doors = entidades de porta da cena.
 */
export function wallRects(w, doors) {
  const full = segRect(w), L = full.hx * 2, ax = w.a[0], az = w.a[1], tol = Math.max(0.15, full.hz + 0.1), holes = [];
  for (const d of doors) {
    if (!d.a || !d.b) continue;
    const pr = p => [(p[0] - ax) * full.ux + (p[1] - az) * full.uz, -(p[0] - ax) * full.uz + (p[1] - az) * full.ux], A = pr(d.a), B = pr(d.b);
    if (Math.abs(A[1]) > tol || Math.abs(B[1]) > tol) continue;
    const q = segRect(d), t0 = Math.max(0, Math.min(A[0], B[0])), t1 = Math.min(L, Math.max(A[0], B[0]));
    if (t1 - t0 > 0.05 && q.y0 < full.y1 - 0.05 && q.y1 > full.y0 + 0.05) holes.push([t0, t1, q.y0, q.y1]);
  }
  if (!holes.length) return [full];
  const out = [], part = (t0, t1, y0, y1) => { if (t1 - t0 > 0.02 && y1 - y0 > 0.02) out.push({ ...full, x: ax + full.ux * (t0 + t1) / 2, z: az + full.uz * (t0 + t1) / 2, hx: (t1 - t0) / 2, y0, y1 }); };
  holes.sort((a, b) => a[0] - b[0]);
  let at = 0;
  for (const [t0, t1, y0, y1] of holes) { part(at, t0, full.y0, full.y1); part(Math.max(at, t0), t1, y1, full.y1); part(Math.max(at, t0), t1, full.y0, y0); at = Math.max(at, t1); }
  part(at, L, full.y0, full.y1);
  return out;
}
/** Penetração (m) de dois retângulos orientados (≤ 0 = separados). */
export function overlap2(a, b, ox = 0, oz = 0) {
  const dx = b.x - a.x - ox, dz = b.z - a.z - oz; let best = Infinity;
  for (const r of [a, b]) for (let k = 0; k < 2; k++) {
    const nx = k ? -r.uz : r.ux, nz = k ? r.ux : r.uz;
    const ra = a.hx * Math.abs(a.ux * nx + a.uz * nz) + a.hz * Math.abs(-a.uz * nx + a.ux * nz), rb = b.hx * Math.abs(b.ux * nx + b.uz * nz) + b.hz * Math.abs(-b.uz * nx + b.ux * nz);
    const d = ra + rb - Math.abs(dx * nx + dz * nz); if (d < best) best = d; if (best <= 0) return best;
  }
  return best;
}
export const STEP = 0.05, PUSH = 1, MIN_PUSH = 0.15, SNAP = Math.cos(25 * Math.PI / 180);

/** Direção do empurrão: do token para o centro do móvel; a ≤ 25° de um eixo do móvel, segue o eixo (desliza rente à parede). */
export function pushDir(e, from) {
  const r = rectOf(e); if (!r) return null;
  let dx = r.x - from[0], dz = r.z - from[2]; const l = Math.hypot(dx, dz); if (l < 0.05) return null; dx /= l; dz /= l;
  for (const [ax, az] of [[r.ux, r.uz], [-r.ux, -r.uz], [-r.uz, r.ux], [r.uz, -r.ux]]) if (ax * dx + az * dz >= SNAP) return [ax, az];
  return [dx, dz];
}
/** Quanto o móvel anda (m, múltiplo de STEP) e o que segurou. obst = [{ rect, why }]; inside = retângulo andável do mapa. Encostado agora não prende, mas nunca entra mais fundo. */
export function sweepPush(rect, dir, max, obst, inside = null) {
  const near = [], R = Math.hypot(rect.hx, rect.hz) + max + 0.1;
  for (const o of obst) { const q = o.rect; if (!q || q.y1 <= rect.y0 + 0.06 || q.y0 >= rect.y1 - 0.02 || Math.hypot(q.x - rect.x, q.z - rect.z) > R + Math.hypot(q.hx, q.hz)) continue; near.push({ o, d0: Math.max(0, overlap2(rect, q)) }); }
  const n = Math.round(max / STEP); let i = 1, why = null;
  for (; i <= n; i++) {
    const ox = dir[0] * STEP * i, oz = dir[1] * STEP * i;
    const hit = near.find(({ o, d0 }) => overlap2(rect, o.rect, ox, oz) > d0 + 0.01); if (hit) { why = hit.o.why; break; }
    if (inside) { let out = false; for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (!inRect(inside, rect.x + ox + a * rect.hx * rect.ux - b * rect.hz * rect.uz, rect.z + oz + a * rect.hx * rect.uz + b * rect.hz * rect.ux)) out = true; if (out) { why = 'edge'; break; } }
  }
  return { dist: +((i - 1) * STEP).toFixed(2), why };
}

// ------------------------------------------------------------------ V9 (F3P-1): plano do empurrão — a MESMA conta no servidor (autoridade)
// e no cliente (recusa antes de gastar o dado). Funções puras sobre a cena { entities, bounds, background }.
export const PUSH_REACH = 1.2;   // m até a BORDA do móvel (uma mesa comprida tem o centro longe)
export const MAX_CARRIED = 24;   // itens que podem ir junto
const UNKNOWN = 0.5, TOKEN_SIDE = 0.3; // lado (m) do quadrado de prop fora da tabela e de um token
const PINNED = new Set(['breaker', 'switch', 'generator', 'fuel-pump', 'vehicle', 'puzzle', 'plate', 'lever', 'button', 'trapdoor']);
const SLAB = /(^|:)(floor|roof)\b/;
export const PUSH_WHY = { wall: '🧱 Bateu na parede.', door: '🚪 A porta está no caminho.', window: '🪟 A janela está no caminho.', prop: '📦 Tem outro móvel no caminho.', token: '🧍 Tem alguém no caminho.', edge: '🗺️ Fim do mapa.' };

const square = (e, side) => {
  const hx = side / 2 * Math.abs(num(e.scale?.[0], 1)), hz = side / 2 * Math.abs(num(e.scale?.[2], 1)), r = num(e.rotation?.[1], 0), p = e.position;
  return { x: p[0], z: p[2], ux: Math.cos(r), uz: -Math.sin(r), hx, hz, y0: p[1], y1: p[1] + 1 };
};
const inside2 = (r, x, z) => {
  const dx = x - r.x, dz = z - r.z;
  return Math.abs(dx * r.ux + dz * r.uz) <= r.hx && Math.abs(-dx * r.uz + dz * r.ux) <= r.hz;
};
/** Distância no chão (m) do ponto `from` até a borda do móvel; sem caixa conhecida usa o quadrado padrão. */
export function edgeDist(e, from) {
  const r = rectOf(e) || square(e, UNKNOWN), dx = from[0] - r.x, dz = from[2] - r.z;
  return Math.hypot(Math.max(0, Math.abs(dx * r.ux + dz * r.uz) - r.hx), Math.max(0, Math.abs(-dx * r.uz + dz * r.ux) - r.hz));
}
/** CD de empurrar: a de levantar − 3 (mínimo 8); pesado demais para levantar = 18; tamanho desconhecido = 8. */
export function pushDcOf(e) {
  const d = liftDcOf(e);
  return d === null ? 18 : d === undefined ? 8 : Math.max(8, d - 3);
}

/** O que vai junto: objetos apoiados em cima (até 3 níveis) e as luzes/efeitos deles. `token` = alguém em cima (oculto só conta para o mestre). */
function carried(all, prop, rect, gm) {
  const got = new Set([prop.id]), items = [];
  let level = [rect];
  for (let n = 0; n < 3 && level.length; n++) {
    const next = [];
    for (const e of all) {
      if (e.kind !== 'prop' || got.has(e.id) || !Array.isArray(e.position) || SLAB.test(String(e.primitive || ''))) continue;
      const r = rectOf(e), x = r ? r.x : e.position[0], z = r ? r.z : e.position[2], base = r ? r.y0 : e.position[1];
      if (!level.some(s => inside2(s, x, z) && base >= s.y0 + 0.1 && base <= s.y1 + 0.6)) continue;
      got.add(e.id); items.push(e); if (r) next.push(r);
    }
    level = next;
  }
  for (const e of all) if (e.companionOf && got.has(e.companionOf) && !got.has(e.id) && Array.isArray(e.position)) items.push(e);
  const token = all.some(t => t.kind === 'token' && (gm || !t.hidden) && Array.isArray(t.position) && inside2(rect, t.position[0], t.position[2]) && t.position[1] >= rect.y0 + 0.1 && t.position[1] <= rect.y1 + 0.6);
  return { items, token };
}

/** Paredes, portas/janelas fechadas, objetos com colisão e tokens perto do retângulo. skip = ids que não contam.
 *  Para o jogador, token e objeto OCULTOS não barram: a recusa denunciaria a emboscada (e o cliente dele nem os conhece). */
function obstacles(all, rect, skip, gm) {
  const out = [], R = Math.hypot(rect.hx, rect.hz) + PUSH + 0.1;
  const close = q => Math.hypot(q.x - rect.x, q.z - rect.z) <= R + Math.hypot(q.hx, q.hz);
  const add = (q, why) => { if (q && close(q)) out.push({ rect: q, why }); };
  const doors = all.filter(e => e.kind === 'door' && e.a && e.b);
  for (const e of all) {
    if (skip.has(e.id) || (!gm && e.hidden && (e.kind === 'token' || e.kind === 'prop'))) continue;
    if (e.kind === 'wall' && e.a && e.b) {
      if (e.state === 'destroyed' || e.state === 'open' || e.blocksMove === false) continue;
      for (const q of wallRects(e, doors)) add(q, 'wall');
    } else if ((e.kind === 'door' || e.kind === 'window') && e.a && e.b) {
      if (openingClosed(e)) add(segRect(e), e.kind);
    } else if (e.kind === 'prop' && Array.isArray(e.position)) {
      if (e.collider === 'none' || e.wreck?.s === 'toppled' || (e.interact?.type === 'destructible' && e.interact.state === 'destroyed') || SLAB.test(String(e.primitive || ''))) continue;
      const id = String(e.primitive || '');
      if (/(^|:)(torii|arched-bridge)$/.test(id)) continue; // passa-se por dentro: a caixa inteira prenderia o móvel
      add((e.collider !== 'markers' && !/^tree(-|$)/.test(id) && rectOf(e)) || square(e, UNKNOWN), 'prop'); // árvore: o tronco, não a copa
    } else if (e.kind === 'token' && Array.isArray(e.position)) {
      const p = e.position, h = num(e.collider?.height, 1.7);
      add({ x: p[0], z: p[2], ux: 1, uz: 0, hx: TOKEN_SIDE / 2, hz: TOKEN_SIDE / 2, y0: p[1], y1: p[1] + h }, 'token');
    }
  }
  return out;
}

/**
 * Plano do empurrão de `prop` pelo token `tok`: { error } (frase para o jogador) ou { dir, dist, why, items }.
 * `gm`: o mestre empurra também objeto sem caixa conhecida (anda PUSH sem varredura).
 */
export function pushPlan(scene, prop, tok, { gm = false } = {}) {
  const all = Object.values(scene?.entities || {});
  if (prop.pushable === false || prop.locked || prop.wreck || prop.interact?.puzzle || PINNED.has(prop.interact?.type)) return { error: 'Isso está preso no lugar.' };
  if (all.some(t => t.kind === 'token' && (t.furniture?.id === prop.id || t.carry?.id === prop.id))) return { error: 'Tem alguém usando esse móvel.' };
  const rect = rectOf(prop);
  if (!rect && !gm) return { error: 'Esse objeto não dá para empurrar.' };
  let dir;
  if (rect) dir = pushDir(prop, tok.position);
  else {
    const dx = prop.position[0] - tok.position[0], dz = prop.position[2] - tok.position[2], l = Math.hypot(dx, dz);
    dir = l < 0.05 ? null : [dx / l, dz / l];
  }
  if (!dir) return { error: 'Chegue de um dos lados do móvel.' };
  if (!rect) return { dir, dist: PUSH, why: null, items: all.filter(e => e.companionOf === prop.id && Array.isArray(e.position)) };
  const { items, token } = carried(all, prop, rect, gm);
  if (items.length > MAX_CARRIED) return { error: 'Tem coisa demais em cima.' };
  if (token) return { error: 'Tem alguém em cima.' };
  const skip = new Set([tok.id, prop.id, ...items.map(e => e.id)]);
  const inside = walkRect(scene, all.filter(e => e.kind === 'terrain'));
  const q = sweepPush(rect, dir, PUSH, obstacles(all, rect, skip, gm), inside);
  if (q.dist < MIN_PUSH) return { error: PUSH_WHY[q.why] || 'Não dá para empurrar.' };
  return { dir, dist: q.dist, why: q.why, items };
}
