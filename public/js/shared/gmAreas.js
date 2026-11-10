// V6 (27/28) — áreas do mestre (entidade `gmarea`), puro: usado no cliente e no servidor.
//   mode 'lock'     → área travada "one way": entrar é livre; token de jogador que está dentro não sai (nem pula,
//                     escala, vaulta, teleporta ou sai de veículo) até o mestre desligar a área ou liberar o token.
//   mode 'teleport' → Área de teleporte (ATP1, ATP2… numeração global da mesa, sem reaproveitar): quem entra vai
//                     para o destino escolhido pelo mestre (qualquer ATP de qualquer cena; nada é linkado à força).
// Forma: polígono `pts` ([x, z] relativos a `position`, girados por rotation[1] e escalados por scale[0]/[2]);
// vale de position[1] − 1,5 m até position[1] + height.
import { registerEntityKind } from './entities.js';

export const AREA_DEFAULTS = () => ({
  name: 'Área travada', mode: 'lock', on: true,
  pts: [[-3, -3], [3, -3], [3, 3], [-3, 3]], height: 4,
  free: [],              // lock: tokens liberados pelo mestre
  num: null,             // teleport: número da ATP (servidor)
  dest: null,            // teleport: id da ATP de destino (qualquer cena)
  who: 'players',        // teleport: 'players' (tokens de jogadores) | 'all' (qualquer token, inclusive movido pelo mestre)
  cross: 'party',        // teleport para outra cena: 'party' (mesa vai + todos os personagens de jogadores) | 'table' (mesa vai, só quem entrou) | 'token' (só o token)
});
registerEntityKind('gmarea', AREA_DEFAULTS, 'Área do mestre');

export const atpLabel = e => (e?.num ? `ATP${e.num}` : 'ATP');
export const areaTitle = e => (e?.mode === 'teleport' ? `${atpLabel(e)}${e.name && !/^ATP\d+$/.test(e.name) ? ' — ' + e.name : ''}` : (e?.name || 'Área travada'));

/** Pontos do polígono no mundo: [[x, z], …]. */
export function worldPts(e) {
  const p = e.position || [0, 0, 0];
  const a = -(e.rotation?.[1] || 0), c = Math.cos(a), s = Math.sin(a);
  const sx = e.scale?.[0] || 1, sz = e.scale?.[2] || 1;
  return (Array.isArray(e.pts) ? e.pts : []).filter(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).map(([x, z]) => {
    const lx = x * sx, lz = z * sz;
    return [p[0] + lx * c - lz * s, p[2] + lx * s + lz * c];
  });
}

function inPoly(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-12) + xi) inside = !inside;
  }
  return inside;
}

/** O ponto [x, y, z] está dentro da área (no plano e na faixa de altura)? */
export function areaContains(e, p, wp = null) {
  if (!e || !Array.isArray(p)) return false;
  const pts = wp || worldPts(e);
  if (pts.length < 3) return false;
  const y0 = (e.position?.[1] || 0) - 1.5, y1 = (e.position?.[1] || 0) + Math.max(0.5, Number(e.height) || 4);
  const y = p[1] || 0;
  if (y < y0 || y > y1) return false;
  return inPoly(p[0], p[2], pts);
}

/** Centro (média dos pontos) no mundo: [x, y, z]. */
export function areaCenter(e) {
  const pts = worldPts(e);
  if (!pts.length) return (e.position || [0, 0, 0]).slice();
  let x = 0, z = 0;
  for (const q of pts) { x += q[0]; z += q[1]; }
  x /= pts.length; z /= pts.length;
  if (!inPoly(x, z, pts)) { // polígono côncavo: usa o meio da 1ª diagonal que fica dentro
    for (let i = 2; i < pts.length; i++) { const mx = (pts[0][0] + pts[i][0]) / 2, mz = (pts[0][1] + pts[i][1]) / 2; if (inPoly(mx, mz, pts)) { x = mx; z = mz; break; } }
  }
  return [x, e.position?.[1] || 0, z];
}

/** Bordas da área como segmentos de colisão (cliente: o token preso desliza na borda). */
export function areaEdges(e) {
  const pts = worldPts(e);
  const out = [];
  for (let i = 0; i < pts.length; i++) out.push({ id: e.id, gmarea: true, a: pts[i], b: pts[(i + 1) % pts.length], bottom: -1e4, top: 1e4, thickness: 0, move: true, vision: false, light: false, sound: false });
  return out;
}

/** Ponto de chegada número k (0, 1, 2…) em volta do centro, dentro da área. */
export function arrivalPoint(e, k = 0) {
  const c = areaCenter(e);
  if (!k) return c;
  const pts = worldPts(e);
  for (let tries = 0; tries < 3; tries++) {
    const r = 0.75 * (1 + Math.floor((k - 1) / 6) + tries * 0.5), a = ((k - 1) % 6) / 6 * Math.PI * 2 + tries;
    const x = c[0] + Math.cos(a) * r, z = c[2] + Math.sin(a) * r;
    if (inPoly(x, z, pts)) return [x, c[1], z];
  }
  return c;
}

/** O token pertence a um jogador (dono direto ou pela ficha)? users = room.state.users / store.state.users. */
export function isPlayerToken(e, users, actors) {
  if (!e || e.kind !== 'token') return false;
  const owners = [...(e.ownerIds || []), ...((e.actorId && actors?.[e.actorId]?.ownerIds) || [])];
  return owners.some(id => users?.[id]?.role === 'player');
}

/** Área travada que prende este token (pela posição p, ou a atual), ou null. */
export function lockingArea(entities, tok, p = tok?.position) {
  if (!tok || !Array.isArray(p)) return null;
  for (const e of entities) {
    if (e?.kind !== 'gmarea' || e.mode !== 'lock' || e.on === false) continue;
    if ((e.free || []).includes(tok.id)) continue;
    if (areaContains(e, p)) return e;
  }
  return null;
}
