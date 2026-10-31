// V5 (pacote X, pedido 7) — dados do DESENHO de mapa do mestre (prancheta 2D estilo Dungeon Alchemist).
// Módulo leve, sem imports: constantes, desenho vazio, limpeza (normalizeDrawing — também usada pelo servidor em
// server/mods/mapDraw.js) e geometria 2D (simplificar traço, suavizar, ponto no polígono, área, elipse).
//
// Desenho (coordenadas de MUNDO em metros; na prancheta o z cresce para baixo, como na planta do gerador):
//   d = { v, id?, name, size, center:[x,z], style:'medieval'|'modern', horror, night, seed,
//         roads:    [{ id, kind:'dirt'|'stone'|'street', width, pts:[[x,z]…] }],
//         waters:   [{ id, kind:'river', width, pts } | { id, kind:'lake'|'swamp', cx, cz, rx, rz, rot } | { id, kind:'sea', x0, z0, x1, z1 }],
//         zones:    [{ id, type, pts:[[x,z]…], est?, house?, count?, variant? }],
//         buildings:[{ id, style?, material?, roof?, rooms:[{ x0, z0, x1, z1, type }] }],
//         points:   [{ id, type, x, z, rot (graus), monster? }],
//         relief:   [{ id, mode:'raise'|'lower', radius, height, pts }],
//         auto:     { fill, counts:{ tipo: n }, trees:'none'|'few'|'normal'|'many', npcs, furnish, lights } }
// Elementos com src:'scene' vieram do mapa atual ("Desenhar sobre o mapa atual"): já existem na cena.

export const DRAW_VERSION = 1;
export const ROAD_KINDS = [['dirt', 'Trilha de terra', '#a07d4f'], ['stone', 'Estrada de pedra', '#8f8c86'], ['street', 'Rua de cidade', '#3f4146']];
export const WATER_TOOLS = [['river', 'Rio (traço)', '🏞️'], ['lake', 'Lago (arrastar)', '💧'], ['swamp', 'Pântano (arrastar)', '🐸'], ['sea', 'Mar (retângulo na borda)', '🌊']];
export const ZONE_TYPES = {
  house: { label: 'Casas', icon: '🏠', color: '#e0a458' },
  shop: { label: 'Estabelecimento', icon: '🏪', color: '#ef7b5a' },
  plaza: { label: 'Praça', icon: '⛲', color: '#c9c9c9' },
  forest: { label: 'Floresta', icon: '🌲', color: '#2f7a52' },
  field: { label: 'Campo', icon: '🌾', color: '#a7c957' },
  farm: { label: 'Plantação', icon: '🥕', color: '#c08a5a' },
  cemetery: { label: 'Cemitério', icon: '🪦', color: '#8a9099' },
  camp: { label: 'Acampamento', icon: '🏕️', color: '#f4a261' },
  horror: { label: 'Área de terror', icon: '🩸', color: '#c1121f' },
  dungeon: { label: 'Masmorra / catacumbas', icon: '🗝️', color: '#7b2cbf' },
};
export const HOUSE_KINDS = [['auto', 'Automático (pelo tamanho)'], ['house-small', 'Pequenas'], ['house-large', 'Grandes'], ['mansion', 'Mansões / casarões'], ['apartment', 'Prédios (moderno)']];
export const ZONE_VARIANTS = {
  plaza: [['auto', 'Automática (pelo estilo)'], ['park', 'Praça arborizada'], ['market', 'Praça da feira (calçada, poço, barracas)']],
  camp: [['travel', 'Viajantes (barracas e fogueira)'], ['monster', 'Monstros (paliçada, tendas)']],
  horror: [['auto', 'Sorteado'], ['ritual', 'Círculo ritual'], ['hanging', 'Árvore dos enforcados'], ['massgrave', 'Vala comum'], ['gallows', 'Praça da tortura']],
  forest: [['normal', 'Normal'], ['sparse', 'Rala'], ['dense', 'Densa'], ['dead', 'Morta (terror)']],
  field: [['meadow', 'Campo florido'], ['pasture', 'Pasto (feno, cerca)']],
};
export const POINT_TYPES = {
  npc: { label: 'NPC', icon: '🧑' }, monster: { label: 'Monstro', icon: '👹' }, chest: { label: 'Baú', icon: '🧰' },
  campfire: { label: 'Fogueira', icon: '🔥' }, well: { label: 'Poço', icon: '🪣' }, bridge: { label: 'Ponte', icon: '🌉' },
  tree: { label: 'Árvore', icon: '🌳' }, lamp: { label: 'Poste / lampião', icon: '🏮' }, cart: { label: 'Carroça / carro', icon: '🛒' },
  tent: { label: 'Barraca', icon: '⛺' }, statue: { label: 'Estátua', icon: '🗿' }, stall: { label: 'Barraca de feira', icon: '🧺' },
  boulder: { label: 'Rochedo', icon: '🪨' }, fountain: { label: 'Chafariz', icon: '⛲' },
};
export const TREE_AMT = [['none', 'Nenhuma'], ['few', 'Poucas'], ['normal', 'Normal'], ['many', 'Muitas']];
/** Tipos de cômodo mais usados primeiro (o resto vem de ROOM_TYPES, registrado pelos estabelecimentos). */
export const COMMON_ROOMS = ['living', 'kitchen', 'bedroom', 'bathroom', 'office', 'storage', 'hall', 'tavern', 'corridor', 'lobby', 'apartment'];
export const ROOM_GRID = 0.75; // cômodos encaixam nesta grade (metros)

const LIM = { size: [30, 600], items: 1500, pts: 1500, rooms: 200 };
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = v => Math.round(v * 100) / 100;
const str = (v, n = 60) => String(v ?? '').slice(0, n);
const pt = p => (Array.isArray(p) && p.length >= 2 && Number.isFinite(+p[0]) && Number.isFinite(+p[1]) ? [r2(+p[0]), r2(+p[1])] : null);
const pts = (a, min = 1) => { const out = (Array.isArray(a) ? a : []).slice(0, LIM.pts).map(pt).filter(Boolean); return out.length >= min ? out : null; };
let _n = 0;
export const newId = (p = 'd') => p + Date.now().toString(36).slice(-5) + (++_n).toString(36) + Math.floor(Math.random() * 1296).toString(36);

/** Desenho vazio. */
export function emptyDrawing(o = {}) {
  return {
    v: DRAW_VERSION, name: o.name || 'Meu mapa', size: o.size || 120, center: o.center || [0, 0], style: o.style || 'medieval',
    horror: !!o.horror, night: !!o.night, seed: o.seed || Math.floor(Math.random() * 999999) + 1,
    roads: [], waters: [], zones: [], buildings: [], points: [], relief: [],
    auto: { fill: o.fill ?? true, counts: { ...(o.counts || {}) }, trees: o.trees || 'normal', npcs: true, furnish: true, lights: true },
  };
}

/** Limpa/valida um desenho (cliente e servidor): só campos conhecidos, números finitos, listas limitadas. */
export function normalizeDrawing(d) {
  d = d && typeof d === 'object' ? d : {};
  const src = e => (e?.src === 'scene' ? { src: 'scene' } : {});
  const id = (e, p) => str(e?.id || newId(p), 40);
  const out = {
    v: DRAW_VERSION, name: str(d.name, 80) || 'Meu mapa', size: clampN(Math.round(num(d.size, 120)), LIM.size[0], LIM.size[1]),
    center: pt(d.center) || [0, 0], style: d.style === 'modern' ? 'modern' : 'medieval', horror: !!d.horror, night: !!d.night,
    seed: Math.max(1, Math.round(num(d.seed, 1))) % 1e9,
    roads: [], waters: [], zones: [], buildings: [], points: [], relief: [],
    auto: {
      fill: d.auto?.fill !== false, trees: TREE_AMT.some(t => t[0] === d.auto?.trees) ? d.auto.trees : 'normal',
      npcs: d.auto?.npcs !== false, furnish: d.auto?.furnish !== false, lights: d.auto?.lights !== false, counts: {},
    },
  };
  if (d.id) out.id = str(d.id, 40);
  for (const [k, v] of Object.entries(d.auto?.counts || {}).slice(0, 40)) if (/^[\w-]{1,30}$/.test(k) && v !== '' && v !== null && Number.isFinite(+v)) out.auto.counts[k] = clampN(Math.round(+v), 0, 80);
  for (const r of (d.roads || []).slice(0, LIM.items)) {
    const p = pts(r?.pts, 2); if (!p) continue;
    out.roads.push({ id: id(r, 'r'), kind: ROAD_KINDS.some(k => k[0] === r.kind) ? r.kind : 'dirt', width: clampN(r2(num(r.width, 4)), 1, 30), pts: p, ...src(r) });
  }
  for (const w of (d.waters || []).slice(0, LIM.items)) {
    if (w?.kind === 'river') { const p = pts(w.pts, 2); if (p) out.waters.push({ id: id(w, 'w'), kind: 'river', width: clampN(r2(num(w.width, 6)), 1.5, 60), pts: p, ...src(w) }); }
    else if (w?.kind === 'lake' || w?.kind === 'swamp') {
      const rx = clampN(r2(num(w.rx, 6)), 1, 200), rz = clampN(r2(num(w.rz, 4)), 1, 200);
      out.waters.push({ id: id(w, 'w'), kind: w.kind, cx: r2(num(w.cx)), cz: r2(num(w.cz)), rx, rz, rot: r2(num(w.rot)), ...src(w) });
    } else if (w?.kind === 'sea') {
      const x0 = num(w.x0), x1 = num(w.x1), z0 = num(w.z0), z1 = num(w.z1);
      if (Math.abs(x1 - x0) >= 2 && Math.abs(z1 - z0) >= 2) out.waters.push({ id: id(w, 'w'), kind: 'sea', x0: r2(Math.min(x0, x1)), x1: r2(Math.max(x0, x1)), z0: r2(Math.min(z0, z1)), z1: r2(Math.max(z0, z1)), ...src(w) });
    }
  }
  for (const z of (d.zones || []).slice(0, LIM.items)) {
    const p = pts(z?.pts, 3); if (!p || !ZONE_TYPES[z.type]) continue;
    const o = { id: id(z, 'z'), type: z.type, pts: p, ...src(z) };
    if (z.est) o.est = str(z.est, 40);
    if (z.house) o.house = str(z.house, 20);
    if (z.variant) o.variant = str(z.variant, 20);
    if (z.count !== undefined && z.count !== null && z.count !== '' && Number.isFinite(+z.count)) o.count = clampN(Math.round(+z.count), 0, 60);
    out.zones.push(o);
  }
  for (const b of (d.buildings || []).slice(0, 300)) {
    const rooms = [];
    for (const r of (b?.rooms || []).slice(0, LIM.rooms)) {
      const x0 = num(r?.x0), x1 = num(r?.x1), z0 = num(r?.z0), z1 = num(r?.z1);
      if (Math.abs(x1 - x0) < 1.5 || Math.abs(z1 - z0) < 1.5) continue;
      rooms.push({ x0: r2(Math.min(x0, x1)), x1: r2(Math.max(x0, x1)), z0: r2(Math.min(z0, z1)), z1: r2(Math.max(z0, z1)), type: /^[\w-]{1,30}$/.test(r.type || '') ? r.type : 'living' });
    }
    if (!rooms.length) continue;
    const o = { id: id(b, 'b'), rooms, ...src(b) };
    if (b.style === 'modern' || b.style === 'medieval') o.style = b.style;
    if (b.material) o.material = str(b.material, 20);
    if (b.roof) o.roof = str(b.roof, 20);
    out.buildings.push(o);
  }
  for (const p of (d.points || []).slice(0, LIM.items)) {
    if (!POINT_TYPES[p?.type] || !Number.isFinite(+p.x) || !Number.isFinite(+p.z)) continue;
    const o = { id: id(p, 'p'), type: p.type, x: r2(+p.x), z: r2(+p.z), rot: r2(num(p.rot) % 360), ...src(p) };
    if (p.monster) o.monster = str(p.monster, 40);
    if (p.name) o.name = str(p.name, 60);
    out.points.push(o);
  }
  for (const r of (d.relief || []).slice(0, LIM.items)) {
    const p = pts(r?.pts, 1); if (!p) continue;
    out.relief.push({ id: id(r, 'h'), mode: r.mode === 'lower' ? 'lower' : 'raise', radius: clampN(r2(num(r.radius, 6)), 1, 60), height: clampN(r2(num(r.height, 1.5)), 0.1, 20), pts: p, ...src(r) });
  }
  return out;
}

// ------------------------------------------------------------------ geometria 2D
/** Douglas–Peucker. */
export function simplify(points, tol = 0.3) {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length); keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) { const dd = segDist(points[i], points[a], points[b]); if (dd > best) { best = dd; bi = i; } }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return points.filter((_, i) => keep[i]);
}
/** Suavização de Chaikin (mantém as pontas). */
export function chaikin(points, iter = 2) {
  let p = points;
  for (let k = 0; k < iter && p.length > 2; k++) {
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1];
      out.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}
/** Traço à mão → polilinha limpa (simplifica, suaviza, simplifica de novo). */
export function cleanStroke(points, tol = 0.35) {
  const s = simplify(points, tol);
  return s.length > 2 ? simplify(chaikin(s, 2), tol * 0.4).map(([x, z]) => [r2(x), r2(z)]) : s.map(([x, z]) => [r2(x), r2(z)]);
}
export function segDist(p, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 ? clampN(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2, 0, 1) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t));
}
export function polyDist(p, line) {
  if (line.length === 1) return Math.hypot(p[0] - line[0][0], p[1] - line[0][1]);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) best = Math.min(best, segDist(p, line[i - 1], line[i]));
  return best;
}
export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-9) + xi) inside = !inside;
  }
  return inside;
}
export function polyArea(poly) { let a = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]); return Math.abs(a / 2); }
export function polyBox(poly) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { x0, x1, z0, z1 };
}
export function polyCentroid(poly) {
  let a = 0, cx = 0, cz = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]; a += f; cx += (poly[j][0] + poly[i][0]) * f; cz += (poly[j][1] + poly[i][1]) * f; }
  if (Math.abs(a) < 1e-6) { const b = polyBox(poly); return [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]; }
  return [cx / (3 * a), cz / (3 * a)];
}
export function polyLength(line) { let l = 0; for (let i = 1; i < line.length; i++) l += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); return l; }
/** Ponto dentro da elipse girada (rot em radianos). */
export function inEllipse(x, z, w) {
  const c = Math.cos(w.rot || 0), s = Math.sin(w.rot || 0), dx = x - w.cx, dz = z - w.cz;
  const u = dx * c + dz * s, v = -dx * s + dz * c;
  return (u * u) / (w.rx * w.rx) + (v * v) / (w.rz * w.rz) <= 1;
}
/** Interseção de segmentos → [x,z] ou null. */
export function segHit(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + r[0] * t, a[1] + r[1] * t, t] : null;
}
/** Contagem de elementos de um desenho (para o resumo). */
export function drawingStats(d) {
  const n = k => (d?.[k] || []).filter(e => e.src !== 'scene').length;
  return { roads: n('roads'), waters: n('waters'), zones: n('zones'), buildings: n('buildings'), rooms: (d?.buildings || []).reduce((s, b) => s + (b.src === 'scene' ? 0 : b.rooms.length), 0), points: n('points'), relief: n('relief') };
}
