// V6 (20): alcance através de paredes — "dá para tocar/usar este objeto daqui?".
// A linha vai da mão do token (pés + 1 m) até o ponto de toque do objeto; parede, porta fechada ou janela fechada
// no caminho (na altura em que a linha passa) bloqueia. Vão de porta aberta / janela aberta ou quebrada deixa passar.
// Puro (sem three): usado no cliente (prompt "E", menus) e no servidor (recusa das mensagens de interação).

const STRUCT = new Set(['wall', 'door', 'window']);
const HAND = 1.0;   // altura da mão (m acima dos pés)
const PULL = 0.15;  // o toque "entra" um pouco no objeto: coisa encostada do MEU lado da parede continua alcançável

/** Ponto de toque [x, y, z] de uma entidade (porta/janela: meio do vão; objeto/token: um pouco acima da base). */
export function touchPoint(e) {
  if (!e) return null;
  if (e.a && e.b) {
    const b0 = e.bottom || 0;
    const y = e.kind === 'window' ? b0 + (e.sill ?? 0.9) + Math.min(0.5, (e.height ?? 1.2) / 2) : b0 + HAND;
    return [(e.a[0] + e.b[0]) / 2, y, (e.a[1] + e.b[1]) / 2];
  }
  const p = e.position;
  if (!Array.isArray(p)) return null;
  return [p[0], (p[1] || 0) + (e.kind === 'token' ? HAND : 0.5), p[2]];
}

/** Porta/janela fechada (bloqueia a passagem do braço)? */
export function openingClosed(o) {
  if (o.kind === 'door') return o.state !== 'open' && o.state !== 'destroyed';
  if (o.kind === 'window') return !(o.open || o.state === 'broken' || o.state === 'destroyed');
  return false;
}
function openingSpan(o) {
  const b0 = o.bottom || 0;
  return o.kind === 'door' ? [b0, b0 + (o.height ?? 2.2)] : [b0, b0 + (o.sill ?? 0.9) + (o.height ?? 1.2)];
}

/** Parâmetro s (0..1) em que a linha A→B cruza o segmento P→Q (estrito), ou -1. */
function crossing(ax, az, bx, bz, px, pz, qx, qz) {
  const dx = bx - ax, dz = bz - az, sx = qx - px, sz = qz - pz;
  const den = dx * sz - dz * sx;
  if (Math.abs(den) < 1e-9) return -1;
  const wx = px - ax, wz = pz - az;
  const s = (wx * sz - wz * sx) / den;
  const u = (wx * dz - wz * dx) / den;
  return s > 1e-4 && s < 1 - 1e-4 && u >= -1e-4 && u <= 1 + 1e-4 ? s : -1;
}

/** O ponto (px, pz) da parede w cai dentro do vão de uma porta/janela encaixada nela? */
function inOpening(w, px, pz, openings) {
  const ax = w.a[0], az = w.a[1];
  const len = Math.hypot(w.b[0] - ax, w.b[1] - az);
  if (len < 0.05) return false;
  const ux = (w.b[0] - ax) / len, uz = (w.b[1] - az) / len;
  const tol = Math.max(0.15, (w.thickness ?? 0.2) / 2 + 0.1);
  const wb = w.bottom || 0, wt = wb + (w.height ?? 3);
  const perp = (x, z) => (x - ax) * -uz + (z - az) * ux;
  const along = (x, z) => (x - ax) * ux + (z - az) * uz;
  const tp = along(px, pz);
  for (const o of openings) {
    if (Math.abs(perp(o.a[0], o.a[1])) > tol || Math.abs(perp(o.b[0], o.b[1])) > tol) continue;
    const [ob, ot] = openingSpan(o);
    if (ob >= wt - 0.05 || ot <= wb + 0.05) continue; // outro andar
    let t0 = along(o.a[0], o.a[1]), t1 = along(o.b[0], o.b[1]);
    if (t0 > t1) [t0, t1] = [t1, t0];
    if (tp >= t0 - 0.05 && tp <= t1 + 0.05) return true;
  }
  return false;
}

/**
 * Primeira parede/porta/janela entre `from` e `to` ([x, y, z], alturas já na linha) — ou null se o caminho está livre.
 * entities: lista (ou iterável) de entidades da cena; ignore: ids que não contam (o próprio alvo).
 */
export function structureBetween(entities, from, to, ignore = null) {
  const [ax, ay, az] = from, [bx, by, bz] = to;
  const minX = Math.min(ax, bx) - 0.4, maxX = Math.max(ax, bx) + 0.4, minZ = Math.min(az, bz) - 0.4, maxZ = Math.max(az, bz) + 0.4;
  const walls = [], openings = [];
  for (const e of entities) {
    if (!e || !STRUCT.has(e.kind) || !e.a || !e.b) continue;
    if (Math.max(e.a[0], e.b[0]) < minX || Math.min(e.a[0], e.b[0]) > maxX || Math.max(e.a[1], e.b[1]) < minZ || Math.min(e.a[1], e.b[1]) > maxZ) continue;
    if (e.kind === 'wall') walls.push(e); else openings.push(e);
  }
  if (!walls.length && !openings.length) return null;
  for (const o of openings) {
    if (ignore?.has?.(o.id) || !openingClosed(o)) continue;
    const s = crossing(ax, az, bx, bz, o.a[0], o.a[1], o.b[0], o.b[1]);
    if (s < 0) continue;
    const y = ay + (by - ay) * s;
    const [b0, t0] = openingSpan(o);
    if (y >= b0 - 0.05 && y <= t0 + 0.05) return { id: o.id, kind: o.kind, name: o.name || null };
  }
  for (const w of walls) {
    if (ignore?.has?.(w.id) || w.state === 'destroyed' || w.state === 'open') continue;
    if (w.blocksMove === false && w.blocksVision === false) continue;
    const s = crossing(ax, az, bx, bz, w.a[0], w.a[1], w.b[0], w.b[1]);
    if (s < 0) continue;
    const y = ay + (by - ay) * s;
    const wb = w.bottom || 0, wt = wb + (w.height ?? 3);
    if (y < wb - 0.02 || y > wt + 0.02) continue;
    if (openings.length && inOpening(w, ax + (bx - ax) * s, az + (bz - az) * s, openings)) continue; // quem decide é a porta/janela
    return { id: w.id, kind: 'wall', name: w.name || null };
  }
  return null;
}

/**
 * O token `tok` alcança a entidade `target` sem parede no meio? Devolve null (livre) ou { id, kind } do que bloqueia.
 * entities: lista das entidades da cena (todas; o filtro é feito aqui).
 */
export function reachBlocked(entities, tok, target) {
  if (!tok?.position || !target) return null;
  const to = touchPoint(target);
  if (!to) return null;
  const from = [tok.position[0], (tok.position[1] || 0) + HAND, tok.position[2]];
  // objeto: o toque entra PULL m no objeto (vindo do token) — encostado na parede do meu lado continua alcançável
  if (!(target.a && target.b) && target.kind !== 'token') {
    const dx = to[0] - from[0], dz = to[2] - from[2], d = Math.hypot(dx, dz);
    if (d > PULL * 2) { to[0] -= dx / d * PULL; to[2] -= dz / d * PULL; }
  }
  return structureBetween(entities, from, to, new Set([target.id, tok.id]));
}

/** Texto do aviso para o jogador. */
export function reachMessage(hit) {
  if (!hit) return null;
  return hit.kind === 'door' ? '🚪 A porta está fechada no caminho.' : hit.kind === 'window' ? '🪟 A janela está fechada no caminho.' : '🧱 Tem uma parede no caminho — dê a volta.';
}
