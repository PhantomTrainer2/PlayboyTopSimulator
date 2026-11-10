// V7-Y (1): relevo da cidade medieval. Usa o relevo de relief.js (makeRelief) já com as estradas e o rio
// (addPath) e ajusta as entidades geradas em medieval.js ao chão:
//  - castelo num morro (platô sob a muralha interna, com a torre e o torreão);
//  - prédios (grupos com paredes) em platôs: o piso fica no nível médio sob a pegada, a encosta cai ao redor;
//  - muralha e portões: a base de cada lanço é a MENOR altura do terreno ao longo dele (a parede pode afundar
//    no morro, mas não flutua); ameias seguem a base do lanço; torres usam a menor altura da pegada;
//  - todo o resto (árvores, poço, gente, cavalos, carroças, tochas): altura do relevo + altura relativa.
// Sem three.js (roda também no servidor, via generators.js).
import { reliefTiles } from './relief.js';

const r3 = v => Math.round(v * 1000) / 1000;

/**
 * Ajusta `ents` ao relevo `rel` (makeRelief). `castleHalf` = meia-largura do castelo (m); `terr` = entidade do terreno.
 * Acrescenta os platôs (castelo e prédios) ao `rel`. → { maxHeight, tiles } para o terreno.
 */
export function fitMedievalRelief({ ents, rel, terr, castleHalf }) {
  // ---- castelo: platô de 2,5 m acima da média do terreno (um morro baixo com a fortaleza em cima)
  // (a média de um anel em volta, a ~12 m além da muralha interna, é o "chão" do entorno; o castelo fica 3 m acima)
  const cb = { x0: -castleHalf - 4, x1: castleHalf + 4, z0: -castleHalf - 4, z1: castleHalf + 4 };
  let ringSum = 0;
  for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, r = castleHalf + 12; ringSum += rel.at(Math.cos(a) * r, Math.sin(a) * r); }
  rel.addPad(cb, r3(ringSum / 24 + 3), 14, true);

  // ---- prédios: grupos com paredes (casas, lojas, taverna, igreja…). Muralha e castelo ficam de fora.
  // V7-Y (2): o platô de cada prédio é uma caixa ORIENTADA pelo ângulo da parede mais longa (casa girada 45°
  // numa caixa alinhada aos eixos invadia a casa vizinha e a deixava com 1 m de degrau).
  const groups = new Map();
  for (const e of ents) {
    if (!e.groupId || e.kind === 'terrain' || e.kind === 'water' || /^(castelo|muralha)/.test(e.groupId)) continue;
    let g = groups.get(e.groupId);
    if (!g) groups.set(e.groupId, g = { pts: [], walls: 0, ang: 0, len2: -1 });
    // portas e janelas têm position [0,0,0] (ficam nas paredes por a/b): não entram na caixa do prédio
    if (e.a && e.b) {
      g.pts.push(e.a, e.b);
      if (e.kind === 'wall') {
        g.walls++;
        const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l2 = dx * dx + dz * dz;
        if (l2 > g.len2) { g.len2 = l2; g.ang = Math.atan2(dz, dx); }
      }
    } else if (Array.isArray(e.position)) g.pts.push([e.position[0], e.position[2]]);
  }
  const buildings = new Set();
  const padY = new Map(); // V7-Y (2): altura do platô de cada prédio (todas as paredes dele usam esta)
  const HALF_PI = Math.PI / 2;
  for (const [id, g] of groups) {
    if (g.walls < 2) continue; // paredes soltas (cercas) não são prédio
    const phi = ((g.ang % HALF_PI) + HALF_PI) % HALF_PI, c = Math.cos(phi), s = Math.sin(phi);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [x, z] of g.pts) { const lx = x * c - z * s, lz = x * s + z * c; if (lx < x0) x0 = lx; if (lx > x1) x1 = lx; if (lz < z0) z0 = lz; if (lz > z1) z1 = lz; }
    if (x1 - x0 > 60 || z1 - z0 > 60) continue;
    buildings.add(id);
    const box = { x0: x0 - 0.8, x1: x1 + 0.8, z0: z0 - 0.8, z1: z1 + 0.8 };
    const pr = rel.probe(box, phi);
    padY.set(id, r3(pr.mean));
    rel.addPad(box, r3(pr.mean), Math.max(2.5, (pr.hi - pr.lo) * 1.2), true, phi, { x0: x0, x1: x1, z0: z0, z1: z1 });
  }

  // ---- muralha, portões, paredes e cercas: base = menor altura ao longo do lanço (ou do prédio, no platô)
  const minAlong = (a, b) => {
    const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
    let m = Infinity;
    for (let k = 0; k <= n; k++) { const t = k / n; m = Math.min(m, rel.at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)); }
    return m;
  };
  const wallBase = []; // { x, z, y } por lanço de muralha (para as ameias acharem a base)
  for (const e of ents) {
    if (!(e.a && e.b && typeof e.bottom === 'number') || e.kind === 'terrain' || e.kind === 'water') continue;
    const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
    const base = padY.has(e.groupId) ? padY.get(e.groupId) : minAlong(e.a, e.b);
    e.bottom = r3(base + e.bottom);
    if (e.kind === 'wall') wallBase.push({ x: mx, z: mz, y: e.bottom });
  }
  const baseOfWall = (x, z) => {
    let best = null, bd = 0.8;
    for (const w of wallBase) { const d = Math.hypot(w.x - x, w.z - z); if (d < bd) { bd = d; best = w; } }
    return best ? best.y : null;
  };

  // ---- objetos com posição: ameias, torres, o resto ao chão (y relativo preservado)
  for (const e of ents) {
    if (e.kind === 'terrain' || e.kind === 'water' || !Array.isArray(e.position) || (e.a && e.b)) continue;
    const [x, y, z] = e.position;
    let base;
    if (e.primitive === 'pack:battlement') base = baseOfWall(x, z);
    else if (e.primitive === 'pack:castle-tower') { const h = rel.probe({ x0: x - 2.6, x1: x + 2.6, z0: z - 2.6, z1: z + 2.6 }); base = h.lo; }
    else base = null;
    if (base === null || base === undefined) base = rel.at(x, z);
    e.position[1] = r3(base + y);
  }

  // ---- terreno: tiles de altura (o splat vem das ops do terreno)
  const T = reliefTiles(terr.size, terr.res, terr.center, rel.at);
  terr.maxHeight = T.maxHeight;
  terr.tiles = T.tiles;
  return T;
}
