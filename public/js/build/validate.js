// Validação dos cenários gerados (puro JS, roda no navegador e no Node):
//   - entidades duplicadas (mesmo tipo/posição/andar) e objetos com colisão um dentro do outro
//   - portas/janelas fora de parede ou sobrepostas
//   - alcance: a partir da entrada (lado de fora / nota "Entrada"), anda numa grade de 0,15 m
//     respeitando paredes (com vãos de porta), móveis com colisão e pisos de cada andar; escadas
//     ligam os andares. Todo cômodo precisa ser alcançável, toda ponta de escada precisa de patamar livre.
import { PACK_FOOTPRINTS as PACK, FLOOR_H } from '../engine/generators.js';

const CELL = 0.15;
const RAD = 0.2; // raio efetivo do token (folga)

const levelOf = e => (typeof e.level === 'number' ? e.level : Math.max(0, Math.floor((((e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') ? e.bottom : e.position?.[1]) || 0) + 0.6) / FLOOR_H));

/** Contorno orientado (centro, meia-largura, meia-profundidade, giro) dos objetos com colisão. */
export function propOBB(e) {
  if (e.kind !== 'prop' || e.collider === 'none' || e.roof || e.primitive === 'floor' || e.primitive === 'tree' || e.primitive === 'roof') return null;
  const p = e.params || {}, s = e.scale || [1, 1, 1];
  let w, d, oz = 0;
  const id = e.primitive || '';
  if (id.startsWith('pack:')) { const m = PACK[id.slice(5)]; if (!m) return null; [w, d] = m; }
  else if (id.startsWith('veh:')) { const m = PACK[id]; if (!m) return null; [w, d] = m; } // V5: veículos de verdade
  else if (id === 'fence') { w = p.length ?? 3; d = 0.12; }
  else if (id === 'chest') { w = 1; d = 0.6; }
  else if (id === 'stairs') { w = p.w ?? 1.2; d = p.length ?? 4.5; oz = d / 2; }
  else if (id === 'column') { w = d = (p.radius ?? 0.25) * 2.8; }
  else if (['barrel', 'pillar', 'lever', 'button'].includes(id)) { w = d = 0.8; }
  else if (id === 'table') { w = 1.6; d = 0.9; }
  else return null;
  const ry = e.rotation?.[1] || 0, c = Math.cos(ry), sn = Math.sin(ry);
  const cx = e.position[0] + oz * sn, cz = e.position[2] + oz * c;
  return { cx, cz, hw: (w * (s[0] || 1)) / 2, hd: (d * (s[2] || 1)) / 2, ry, id, e };
}

function obbCorners(o) {
  const c = Math.cos(o.ry), s = Math.sin(o.ry);
  return [[-o.hw, -o.hd], [o.hw, -o.hd], [o.hw, o.hd], [-o.hw, o.hd]].map(([x, z]) => [o.cx + x * c + z * s, o.cz - x * s + z * c]);
}
/** Interseção de dois retângulos orientados (SAT) com margem m (encolhe). */
export function obbOverlap(A, Bq, m = 0.04) {
  const a = { ...A, hw: Math.max(0.01, A.hw - m), hd: Math.max(0.01, A.hd - m) }, b = { ...Bq, hw: Math.max(0.01, Bq.hw - m), hd: Math.max(0.01, Bq.hd - m) };
  const ca = obbCorners(a), cb = obbCorners(b);
  for (const o of [a, b]) {
    const c = Math.cos(o.ry), s = Math.sin(o.ry);
    for (const [ax, az] of [[c, -s], [s, c]]) {
      const pa = ca.map(([x, z]) => x * ax + z * az), pb = cb.map(([x, z]) => x * ax + z * az);
      if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
    }
  }
  return true;
}
const inOBB = (o, x, z, pad = 0) => {
  const c = Math.cos(o.ry), s = Math.sin(o.ry);
  const dx = x - o.cx, dz = z - o.cz;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) <= o.hw + pad && Math.abs(lz) <= o.hd + pad;
};
function slabOBB(e) {
  const p = e.params || {};
  return { cx: e.position[0], cz: e.position[2], hw: (p.w || 1) / 2, hd: (p.d || 1) / 2, ry: e.rotation?.[1] || 0, e };
}
/** Pontas da escada (mesma fórmula de engine/levels.js). */
export function stairEnds(e) {
  const p = e.position || [0, 0, 0];
  const ry = e.rotation?.[1] || 0;
  const len = e.params?.length ?? 4.5, hgt = e.params?.height ?? FLOOR_H;
  const c = Math.cos(ry), s = Math.sin(ry);
  const W = (x, y, z) => [p[0] + x * c + z * s, p[1] + y, p[2] - x * s + z * c];
  const from = e.stairs?.fromLevel ?? levelOf(e);
  const hx = e.stairs?.helix;   // V8: lance em caracol da torre redonda (mesma fórmula de engine/levels.js)
  if (hx) { const at = (a, y) => W(hx.rm * Math.sin(a), y, hx.rm * Math.cos(a)); return { bottom: at(hx.a0, hx.y0), top: at(hx.a0 + hx.sweep, hx.y1), from, to: e.stairs?.toLevel ?? from + 1 }; }
  return { bottom: W(0, 0, -0.55), top: W(0, hgt, len + 0.55), from, to: e.stairs?.toLevel ?? from + 1 };
}

function segDist(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2));
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
}

/** Duplicadas, sobreposições e aberturas. */
export function checkEntities(ents) {
  const errors = [];
  // duplicadas
  const keys = new Map();
  const q = v => (Array.isArray(v) ? v.map(n => Math.round(n * 20) / 20).join(',') : String(v));
  for (const e of ents) {
    let k;
    if (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') { const [a, b] = [q(e.a), q(e.b)].sort(); k = `${e.kind}|${a}|${b}|${levelOf(e)}`; }
    else if (e.position) k = `${e.kind}|${e.primitive || e.name}|${q(e.position)}|${levelOf(e)}|${e.kind === 'prop' && e.primitive === 'floor' ? q([e.params?.w, e.params?.d]) : ''}`;
    else continue;
    if (keys.has(k)) errors.push(`duplicada: ${e.kind} ${e.name || ''} em ${q(e.position || e.a)}`);
    else keys.set(k, e);
  }
  // objetos com colisão sobrepostos (no mesmo andar)
  const obbs = ents.map(propOBB).filter(Boolean);
  const cellOf = o => `${Math.floor(o.cx / 4)},${Math.floor(o.cz / 4)}`;
  const buckets = new Map();
  for (const o of obbs) { const k = `${levelOf(o.e)}|${cellOf(o)}`; (buckets.get(k) || buckets.set(k, []).get(k)).push(o); }
  const seen = new Set();
  for (const o of obbs) {
    const L = levelOf(o.e), bx = Math.floor(o.cx / 4), bz = Math.floor(o.cz / 4);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const p of buckets.get(`${L}|${bx + dx},${bz + dz}`) || []) {
        if (p === o) continue;
        const pk = obbs.indexOf(o) < obbs.indexOf(p) ? `${obbs.indexOf(o)}-${obbs.indexOf(p)}` : `${obbs.indexOf(p)}-${obbs.indexOf(o)}`;
        if (seen.has(pk)) continue;
        seen.add(pk);
        if (o.id === 'stairs' && p.id === 'stairs') continue; // lances empilhados no mesmo poço
        if (obbOverlap(o, p, 0.05)) errors.push(`sobreposição: ${o.e.name} × ${p.e.name} (andar ${L}) em ${q([o.cx, o.cz])}`);
      }
    }
  }
  // portas/janelas: sobre uma parede do mesmo andar e sem se sobrepor
  const walls = ents.filter(e => e.kind === 'wall');
  const ops = ents.filter(e => e.kind === 'door' || e.kind === 'window');
  const sameL = (w, op) => Math.abs((w.bottom || 0) - (op.bottom || 0)) < 0.5;
  // sobre uma parede, ou preenchendo o vão entre duas paredes alinhadas (masmorra: corredor entrando na sala)
  const onWall = op => walls.some(w => sameL(w, op) && segDist(op.a[0], op.a[1], w.a, w.b) < 0.25 && segDist(op.b[0], op.b[1], w.a, w.b) < 0.25)
    || (op.kind === 'door' && [op.a, op.b].every(p => walls.some(w => sameL(w, op) && segDist(p[0], p[1], w.a, w.b) < 0.05)));
  for (const op of ops) if (!op.hostProp && !onWall(op)) errors.push(`${op.kind === 'door' ? 'porta' : 'janela'} fora de parede: ${op.name} ${q(op.a)}`);
  for (let i = 0; i < ops.length; i++) for (let j = i + 1; j < ops.length; j++) {
    const A = ops[i], Bq = ops[j];
    if (Math.abs((A.bottom || 0) - (Bq.bottom || 0)) > 0.5) continue;
    const L = Math.hypot(A.b[0] - A.a[0], A.b[1] - A.a[1]); if (L < 0.01) continue;
    const ux = (A.b[0] - A.a[0]) / L, uz = (A.b[1] - A.a[1]) / L;
    const perp = p => Math.abs((p[0] - A.a[0]) * -uz + (p[1] - A.a[1]) * ux);
    if (perp(Bq.a) > 0.3 || perp(Bq.b) > 0.3) continue;
    const t = p => (p[0] - A.a[0]) * ux + (p[1] - A.a[1]) * uz;
    const b0 = Math.min(t(Bq.a), t(Bq.b)), b1 = Math.max(t(Bq.a), t(Bq.b));
    if (Math.min(L, b1) - Math.max(0, b0) > 0.05) errors.push(`aberturas sobrepostas: ${A.name} × ${Bq.name} ${q(A.a)}`);
  }
  return errors;
}

/**
 * Alcance dentro de um grupo (construção/masmorra): retorna { errors, warnings, rooms, reached }.
 * Grupos sem paredes são ignorados. Andares sem escada que chegue são "lacrados" (prédios de fachada).
 */
export function checkReach(ents, { outsideSeed = true } = {}) {
  const errors = [], warnings = [];
  const walls = ents.filter(e => e.kind === 'wall' && e.render !== false && (e.state || 'intact') !== 'open' && e.state !== 'destroyed');
  if (!walls.length) return { errors, warnings, skipped: true };
  const slabs = ents.filter(e => e.kind === 'prop' && e.primitive === 'floor');
  const stairs = ents.filter(e => e.kind === 'prop' && (e.primitive === 'stairs' || e.stairs));
  const doors = ents.filter(e => e.kind === 'door');
  const props = ents.map(propOBB).filter(o => o && o.id !== 'stairs');
  const stairObbs = stairs.map(propOBB).filter(Boolean);
  // limites
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const w of walls) for (const p of [w.a, w.b]) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]); }
  minX -= 1.5; minZ -= 1.5; maxX += 1.5; maxZ += 1.5;
  const nx = Math.ceil((maxX - minX) / CELL), nz = Math.ceil((maxZ - minZ) / CELL);
  const X = j => minX + (j + 0.5) * CELL, Z = k => minZ + (k + 0.5) * CELL;
  const cellAt = (x, z) => { const j = Math.floor((x - minX) / CELL), k = Math.floor((z - minZ) / CELL); return j < 0 || k < 0 || j >= nx || k >= nz ? -1 : k * nx + j; };
  const levels = [...new Set([0, ...slabs.map(levelOf), ...walls.map(levelOf)])].sort((a, b) => a - b);
  const grids = new Map(); // L → { walk, block, seen }
  const entrance = ents.find(e => e.kind === 'note' && /entrada/i.test(e.name || ''));
  for (const L of levels) {
    const walk = new Uint8Array(nx * nz), block = new Uint8Array(nx * nz);
    const ls = slabs.filter(s => levelOf(s) === L).map(slabOBB);
    if (L === 0 && outsideSeed && !entrance) walk.fill(1); // térreo: chão em volta e dentro
    for (const o of ls) {
      const cs = obbCorners(o);
      const x0 = Math.min(...cs.map(c => c[0])), x1 = Math.max(...cs.map(c => c[0])), z0 = Math.min(...cs.map(c => c[1])), z1 = Math.max(...cs.map(c => c[1]));
      for (let k = Math.max(0, Math.floor((z0 - minZ) / CELL)); k <= Math.min(nz - 1, Math.floor((z1 - minZ) / CELL)); k++)
        for (let j = Math.max(0, Math.floor((x0 - minX) / CELL)); j <= Math.min(nx - 1, Math.floor((x1 - minX) / CELL)); j++)
          if (inOBB(o, X(j), Z(k), -0.02)) walk[k * nx + j] = 1;
    }
    // paredes (com vãos das portas deste andar)
    const lw = walls.filter(w => levelOf(w) === L);
    const ld = doors.filter(d => levelOf(d) === L && d.state !== 'locked-forever');
    const stamp = (a, b, rad) => {
      const x0 = Math.min(a[0], b[0]) - rad, x1 = Math.max(a[0], b[0]) + rad, z0 = Math.min(a[1], b[1]) - rad, z1 = Math.max(a[1], b[1]) + rad;
      for (let k = Math.max(0, Math.floor((z0 - minZ) / CELL)); k <= Math.min(nz - 1, Math.floor((z1 - minZ) / CELL)); k++)
        for (let j = Math.max(0, Math.floor((x0 - minX) / CELL)); j <= Math.min(nx - 1, Math.floor((x1 - minX) / CELL)); j++)
          if (segDist(X(j), Z(k), a, b) < rad) block[k * nx + j] = 1;
    };
    for (const w of lw) {
      const L2 = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); if (L2 < 0.01) continue;
      const ux = (w.b[0] - w.a[0]) / L2, uz = (w.b[1] - w.a[1]) / L2;
      const gaps = [];
      for (const d of ld) {
        if (segDist(d.a[0], d.a[1], w.a, w.b) > 0.25 || segDist(d.b[0], d.b[1], w.a, w.b) > 0.25) continue;
        const t = p => (p[0] - w.a[0]) * ux + (p[1] - w.a[1]) * uz;
        gaps.push([Math.min(t(d.a), t(d.b)), Math.max(t(d.a), t(d.b))]);
      }
      gaps.sort((a, b) => a[0] - b[0]);
      let t0 = 0;
      const P = t => [w.a[0] + ux * t, w.a[1] + uz * t];
      for (const [g0, g1] of gaps) { if (g0 > t0 + 0.01) stamp(P(t0), P(g0), (w.thickness || 0.2) / 2 + RAD); t0 = Math.max(t0, g1); }
      if (L2 > t0 + 0.01) stamp(P(t0), P(L2), (w.thickness || 0.2) / 2 + RAD);
    }
    for (const o of [...props.filter(p => levelOf(p.e) === L), ...stairObbs.filter(p => levelOf(p.e) === L)]) {
      const cs = obbCorners(o);
      const x0 = Math.min(...cs.map(c => c[0])) - RAD, x1 = Math.max(...cs.map(c => c[0])) + RAD, z0 = Math.min(...cs.map(c => c[1])) - RAD, z1 = Math.max(...cs.map(c => c[1])) + RAD;
      for (let k = Math.max(0, Math.floor((z0 - minZ) / CELL)); k <= Math.min(nz - 1, Math.floor((z1 - minZ) / CELL)); k++)
        for (let j = Math.max(0, Math.floor((x0 - minX) / CELL)); j <= Math.min(nx - 1, Math.floor((x1 - minX) / CELL)); j++)
          if (inOBB(o, X(j), Z(k), RAD)) block[k * nx + j] = 1;
    }
    grids.set(L, { walk, block, seen: new Uint8Array(nx * nz), slabs: ls });
  }
  const ok = (G, c) => c >= 0 && G.walk[c] && !G.block[c];
  const flood = (L, c) => {
    const G = grids.get(L); if (!G || !ok(G, c) || G.seen[c]) return 0;
    const st = [c]; G.seen[c] = 1; let n = 0;
    while (st.length) {
      const q = st.pop(); n++;
      const j = q % nx, k = (q / nx) | 0;
      if (j > 0 && !G.seen[q - 1] && ok(G, q - 1)) { G.seen[q - 1] = 1; st.push(q - 1); }
      if (j < nx - 1 && !G.seen[q + 1] && ok(G, q + 1)) { G.seen[q + 1] = 1; st.push(q + 1); }
      if (k > 0 && !G.seen[q - nx] && ok(G, q - nx)) { G.seen[q - nx] = 1; st.push(q - nx); }
      if (k < nz - 1 && !G.seen[q + nx] && ok(G, q + nx)) { G.seen[q + nx] = 1; st.push(q + nx); }
    }
    return n;
  };
  /** Célula livre mais próxima (até 0,3 m) de um ponto. */
  const near = (L, x, z, r = 0.3) => {
    const G = grids.get(L); if (!G) return -1;
    let best = -1, bd = Infinity;
    for (let dz = -r; dz <= r + 1e-6; dz += CELL) for (let dx = -r; dx <= r + 1e-6; dx += CELL) { const c = cellAt(x + dx, z + dz); if (ok(G, c) && Math.hypot(dx, dz) < bd) { bd = Math.hypot(dx, dz); best = c; } }
    return best;
  };
  // sementes: entrada (nota) ou a borda de fora no térreo
  if (entrance) flood(levelOf(entrance), near(levelOf(entrance), entrance.position[0], entrance.position[2], 1.5));
  else if (outsideSeed) { for (let j = 0; j < nx; j++) { flood(0, j); flood(0, (nz - 1) * nx + j); } for (let k = 0; k < nz; k++) { flood(0, k * nx); flood(0, k * nx + nx - 1); } }
  else if (slabs.length) { const s = slabs[0]; flood(levelOf(s), near(levelOf(s), s.position[0], s.position[2], 1)); }
  // escadas (subir/descer é ação explícita: liga as pontas)
  const ends = stairs.map(e => ({ e, ...stairEnds(e) }));
  for (const s of ends) {
    const cb = near(s.from, s.bottom[0], s.bottom[2]), ct = near(s.to, s.top[0], s.top[2]);
    if (cb < 0) errors.push(`escada sem patamar livre embaixo: ${s.e.name}`);
    if (ct < 0) errors.push(`escada sem patamar livre em cima: ${s.e.name}`);
    s.cb = cb; s.ct = ct;
  }
  for (let it = 0; it < 30; it++) {
    let changed = 0;
    for (const s of ends) {
      if (s.cb < 0 || s.ct < 0) continue;
      const gb = grids.get(s.from), gt = grids.get(s.to);
      if (!gb || !gt) continue;
      if (gb.seen[s.cb] && !gt.seen[s.ct]) changed += flood(s.to, s.ct);
      if (gt.seen[s.ct] && !gb.seen[s.cb]) changed += flood(s.from, s.cb);
    }
    if (!changed) break;
  }
  // andares que alguma escada alcança (os demais são lacrados: fachada de prédio)
  const served = new Set([0, ...ends.map(s => s.to), ...ends.map(s => s.from)]);
  const rooms = [];
  for (const [L, G] of grids) {
    if (!served.has(L)) continue;
    for (const o of G.slabs) {
      if (o.hw * o.hd * 4 > 400 || o.e.outdoor) continue; // pátios, ruas, chão de caverna; `outdoor` = terreno de fora (ex.: anel de terra do hospital psicológico)
      let free = 0, got = 0;
      const cs = obbCorners(o);
      const x0 = Math.min(...cs.map(c => c[0])), x1 = Math.max(...cs.map(c => c[0])), z0 = Math.min(...cs.map(c => c[1])), z1 = Math.max(...cs.map(c => c[1]));
      for (let k = Math.max(0, Math.floor((z0 - minZ) / CELL)); k <= Math.min(nz - 1, Math.floor((z1 - minZ) / CELL)); k++)
        for (let j = Math.max(0, Math.floor((x0 - minX) / CELL)); j <= Math.min(nx - 1, Math.floor((x1 - minX) / CELL)); j++) {
          if (!inOBB(o, X(j), Z(k), -0.02)) continue;
          const c = k * nx + j;
          if (!G.block[c]) { free++; if (G.seen[c]) got++; }
        }
      rooms.push({ L, name: o.e.name, free, got });
      if (free > 6 && got === 0) errors.push(`cômodo inalcançável: ${o.e.name} (${levelOf(o.e) === 0 ? 'térreo' : levelOf(o.e) + 'º andar'}) em ${o.cx.toFixed(1)},${o.cz.toFixed(1)}`);
      else if (free > 6 && got < free * 0.5) warnings.push(`cômodo meio bloqueado (${Math.round(got / free * 100)}%): ${o.e.name} andar ${L}`);
    }
  }
  // portas: os dois lados precisam estar alcançáveis (senão é porta para lugar nenhum ou bloqueada)
  for (const d of doors) {
    const L = levelOf(d);
    if (!served.has(L)) continue;
    const G = grids.get(L); if (!G) continue;
    const mx = (d.a[0] + d.b[0]) / 2, mz = (d.a[1] + d.b[1]) / 2;
    const len = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) || 1;
    const nxv = -(d.b[1] - d.a[1]) / len, nzv = (d.b[0] - d.a[0]) / len;
    const sides = [1, -1].map(sg => near(L, mx + nxv * 0.5 * sg, mz + nzv * 0.5 * sg, 0.25));
    const walkable = sides.map(c => c >= 0);
    const reached = sides.map(c => c >= 0 && G.seen[c]);
    if (walkable[0] && walkable[1] && reached[0] !== reached[1]) errors.push(`porta bloqueada/sem saída: ${d.name} ${mx.toFixed(1)},${mz.toFixed(1)} andar ${L}`);
    if (!walkable[0] || !walkable[1]) {
      // um lado sem chão livre: só é problema se o outro lado é interno (porta dando em parede/móvel)
      const G0 = grids.get(L);
      const pts = [1, -1].map(sg => cellAt(mx + nxv * 0.5 * sg, mz + nzv * 0.5 * sg));
      if (pts.every(c => c >= 0 && G0.walk[c])) errors.push(`porta obstruída: ${d.name} ${mx.toFixed(1)},${mz.toFixed(1)} andar ${L}`);
    }
  }
  return { errors, warnings, rooms };
}

const NOT_FURNITURE = /^(floor|roof|stairs|fence|column|pack:(light-switch|breaker-panel|ceiling-lamp|ceiling-panel|torch-wall|grime-wall|blood-smear|floor-stain|cobweb|wall-writing))$/;
/** "NUNCA estruturas vazias": todo cômodo (piso de construção) precisa ter ao menos um objeto. */
export function checkFurnished(ents) {
  const errors = [];
  const props = ents.filter(e => e.kind === 'prop' && !e.roof && !NOT_FURNITURE.test(e.primitive || ''));
  for (const s of ents) {
    if (s.kind !== 'prop' || s.primitive !== 'floor' || !s.groupId || !s.params) continue;
    const w = +s.params.w || 0, d = +s.params.d || 0;
    if (w * d < 2.5 || w * d > 260 || /corredor|passagem|rua|calçada|pátio|terreno|faixa|praça|jardim|quintal/i.test(s.name || '')) continue;
    const ry = s.rotation?.[1] || 0, c = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry));
    const hw = (w * c + d * sn) / 2, hd = (w * sn + d * c) / 2;
    const L = levelOf(s);
    const n = props.filter(p => levelOf(p) === L && Math.abs(p.position[0] - s.position[0]) <= hw && Math.abs(p.position[2] - s.position[2]) <= hd).length;
    if (!n) errors.push(`cômodo vazio: ${s.name || 'Piso'} (${L === 0 ? 'térreo' : L + 'º andar'}) em ${s.position[0].toFixed(1)},${s.position[2].toFixed(1)}`);
  }
  return errors;
}

/** Agrupa por groupId e valida tudo (mapa inteiro). */
export function validateMap(ents) {
  const errors = [...checkEntities(ents), ...checkFurnished(ents)];
  const warnings = [];
  const groups = new Map();
  for (const e of ents) if (e.groupId) (groups.get(e.groupId) || groups.set(e.groupId, []).get(e.groupId)).push(e);
  let checked = 0;
  for (const [gid, list] of groups) {
    const r = checkReach(list);
    if (r.skipped) continue;
    checked++;
    for (const m of r.errors) errors.push(`[${gid.replace(/[-_]?[0-9a-z]{10,}$/i, '')}] ${m}`);
    for (const m of r.warnings) warnings.push(`[${gid.replace(/[-_]?[0-9a-z]{10,}$/i, '')}] ${m}`);
  }
  return { errors, warnings, groups: checked };
}
