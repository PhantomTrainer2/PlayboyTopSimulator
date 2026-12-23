// V7-Y (1): relevo da cidade medieval. Usa o relevo de relief.js (makeRelief) já com as estradas e o rio
// (addPath) e ajusta as entidades geradas em medieval.js ao chão:
//  - castelo num morro (platô sob a muralha interna, com a torre e o torreão);
//  - prédios (grupos com paredes) em platôs: o piso fica no nível médio sob a pegada, a encosta cai ao redor;
//  - muralha e portões: a base de cada lanço é a MENOR altura do terreno ao longo dele (a parede pode afundar
//    no morro, mas não flutua); ameias seguem a base do lanço; torres usam a menor altura da pegada;
//  - todo o resto (árvores, poço, gente, cavalos, carroças, tochas): altura do relevo + altura relativa.
// Sem three.js (roda também no servidor, via generators.js).
import { reliefTiles, snapTokens } from './relief.js';

const r3 = v => Math.round(v * 1000) / 1000;
const ABS_PRIMS = new Set(['pack:city-quay', 'pack:city-pier', 'pack:city-boat', 'pack:city-bridge']);

/**
 * Ajusta `ents` ao relevo `rel` (makeRelief). `castleHalf` = meia-largura do castelo (m); `terr` = entidade do terreno.
 * Acrescenta os platôs (castelo e prédios) ao `rel`. → { maxHeight, tiles } para o terreno.
 */
export function fitMedievalRelief({ ents, rel, terr, castleHalf, castleY: castleYOpt = null, castleFall = 14 }) {
  // ---- castelo: platô de 2,5 m acima da média do terreno (um morro baixo com a fortaleza em cima)
  // (a média de um anel em volta, a ~12 m além da muralha interna, é o "chão" do entorno; o castelo fica 3 m acima)
  const cb = { x0: -castleHalf - 4, x1: castleHalf + 4, z0: -castleHalf - 4, z1: castleHalf + 4 };
  let ringSum = 0;
  for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, r = castleHalf + 12; ringSum += rel.at(Math.cos(a) * r, Math.sin(a) * r); }
  const castleY = castleYOpt !== null ? r3(castleYOpt) : r3(ringSum / 24 + 3); // V8 (D3b): colina da cidadela (+18..+30 m) passa a altura
  rel.addPad(cb, castleY, castleFall, true); // V8 (D3b): `castleFall` menor (6 m) na cidade monumental: a colina de níveis já desce pelo macro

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
  // caixas (aabb) de todos os prédios com paredes: a margem da torre só cresce onde não há vizinho
  const groupBox = new Map();
  for (const [id, g] of groups) {
    if (g.walls < 2) continue;
    groupBox.set(id, { x0: Math.min(...g.pts.map(p => p[0])), x1: Math.max(...g.pts.map(p => p[0])), z0: Math.min(...g.pts.map(p => p[1])), z1: Math.max(...g.pts.map(p => p[1])) });
  }
  const buildings = new Set();
  const padY = new Map(); // V7-Y (2): altura do platô de cada prédio (todas as paredes dele usam esta)
  const HALF_PI = Math.PI / 2;
  for (const [id, g] of groups) {
    if (g.walls < 2) continue; // paredes soltas (cercas) não são prédio
    // V7-Y8: o referencial do prédio gira por -ângulo da parede (com +ângulo as paredes ficavam inclinadas no referencial e a caixa do platô sobrava)
    const phi = ((-g.ang % HALF_PI) + HALF_PI) % HALF_PI, c = Math.cos(phi), s = Math.sin(phi);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [x, z] of g.pts) { const lx = x * c - z * s, lz = x * s + z * c; if (lx < x0) x0 = lx; if (lx > x1) x1 = lx; if (lz < z0) z0 = lz; if (lz > z1) z1 = lz; }
    if (x1 - x0 > 60 || z1 - z0 > 60) continue;
    buildings.add(id);
    // V7-Y7: a torre entrável (torre-…) tem margem plana de 2,5 m (com 0,8 m a borda caía dentro da pegada: o terreno
    // é amostrado em grade de ~1,4 m e interpolado; 0,27 m de desvio no piso). Só onde nenhum outro prédio chega perto
    // (um platô vizinho sobreposto venceria dentro da pegada); senão, 0,8 m como antes.
    // (margem do vizinho: 2,5 m se for torre, 0,8 m se for prédio comum; a escolha é conservadora)
    // Torre encostada no platô do castelo (torre de canto do castelo): ela sobe ao nível do platô (sem degrau entre
    // os dois, que caía dentro da pegada na grade do terreno); o platô do castelo não entra como vizinho.
    let mg = 0.8, towerY = null;
    if (/^torre-/.test(id)) {
      const ax0 = Math.min(...g.pts.map(p => p[0])), ax1 = Math.max(...g.pts.map(p => p[0]));
      const az0 = Math.min(...g.pts.map(p => p[1])), az1 = Math.max(...g.pts.map(p => p[1]));
      const onCastle = ax1 >= cb.x0 - 0.5 && ax0 <= cb.x1 + 0.5 && az1 >= cb.z0 - 0.5 && az0 <= cb.z1 + 0.5;
      if (onCastle) towerY = castleY;
      for (const cand of [2.5, 2.0, 1.5, 1.2, 1.0]) {
        const clash = [...groupBox].some(([o, b]) => {
          if (o === id) return false;
          const mo = /^torre-/.test(o) ? 2.5 : 0.8;
          return b.x1 + mo > ax0 - cand && b.x0 - mo < ax1 + cand && b.z1 + mo > az0 - cand && b.z0 - mo < az1 + cand;
        }) || (!onCastle && cb.x1 > ax0 - cand && cb.x0 < ax1 + cand && cb.z1 > az0 - cand && cb.z0 < az1 + cand);
        if (!clash) { mg = cand; break; }
      }
    }
    // V8-W2 C2: torre entrável: o platô é o retângulo da PEGADA INTEIRA (telhado) + 1 m, alinhado aos eixos. Com o
    // retângulo das paredes, um canto do hall ficava ~5 m abaixo do piso (o token não subia ao pé da escada).
    const fpE = /^torre-/.test(id) ? ents.find(e => e.groupId === id && e.footprint) : null;
    if (fpE) {
      const f = fpE.footprint, fb = { x0: f.minX, x1: f.maxX, z0: f.minZ, z1: f.maxZ };
      const box = { x0: fb.x0 - 1, x1: fb.x1 + 1, z0: fb.z0 - 1, z1: fb.z1 + 1 };
      const pr = rel.probe(box, 0);
      const py = towerY !== null ? towerY : r3(pr.mean);
      padY.set(id, py);
      rel.addPad(box, py, Math.max(2.5, (pr.hi - pr.lo) * 1.2), true, 0, fb);
      continue;
    }
    const box = { x0: x0 - mg, x1: x1 + mg, z0: z0 - mg, z1: z1 + mg };
    const pr = rel.probe(box, phi);
    const py = towerY !== null ? towerY : r3(pr.mean);
    padY.set(id, py);
    rel.addPad(box, py, Math.max(2.5, (pr.hi - pr.lo) * 1.2), true, phi, { x0: x0, x1: x1, z0: z0, z1: z1 });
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
    if (Array.isArray(e.wallMid)) base = baseOfWall(e.wallMid[0], e.wallMid[1]) ?? rel.at(x, z); // P5 (5.6): pedaço de talude: a base é a do MEIO do lanço (baseOfWall só acha o meio, raio 0,8 m)
    else if (e.primitive === 'pack:battlement' || e.primitive === 'pack:city-talus') base = baseOfWall(x, z); // V8 (D3b): o talude acompanha a base do lanço
    else if (e.primitive === 'pack:castle-tower') { const h = rel.probe({ x0: x - 2.6, x1: x + 2.6, z0: z - 2.6, z1: z + 2.6 }); base = h.lo; }
    else if (e.primitive === 'pack:city-tower' && !e.params?.stage) { const r = (+e.params?.r || 3.4) + 0.6, h = rel.probe({ x0: x - r, x1: x + r, z0: z - r, z1: z + r }); base = h.lo; } // V8 (D3b): torre de 16 m maciça: base no ponto mais baixo da pegada
    else if (ABS_PRIMS.has(e.primitive)) base = 0; // V8 (D3b): cais, píer, barco e ponte do porto: altura absoluta (a água fica em 0,15 m; o leito está abaixo)
    else base = null;
    // V8-W2 C2: peças de dentro de um prédio (piso, escada, móveis, telhado) usam o platô do prédio, como as paredes;
    // senão o piso do andar térreo ficava no terreno e a escada (com extra.stairs) saía do degrau real
    if ((base === null || base === undefined) && e.groupId && padY.has(e.groupId)) base = padY.get(e.groupId);
    if (base === null || base === undefined) base = rel.at(x, z);
    e.position[1] = r3(base + y);
    if (e.stairs) { // pontas da escada em coordenadas de mundo: acompanham a altura nova
      const dy = base; // a geração põe a escada com base de prédio em y = 0
      if (Array.isArray(e.stairs.bottom)) e.stairs.bottom[1] = r3(e.stairs.bottom[1] + dy);
      if (Array.isArray(e.stairs.top)) e.stairs.top[1] = r3(e.stairs.top[1] + dy);
    }
  }

  // ---- terreno: tiles de altura (o splat vem das ops do terreno)
  const T = reliefTiles(terr.size, terr.res, terr.center, rel.at);
  terr.maxHeight = T.maxHeight;
  terr.tiles = T.tiles;
  snapTokens(ents, T, rel.at); // V9 (3.1): guardas e gente apoiados no terreno desenhado
  return T;
}
