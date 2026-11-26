// V7 (item 26, passo 1): grafo de ruas do mapa cyberpunk, para o tráfego de carros (server/mods/cyberTraffic.js).
// Entrada: os trechos de rua que o gerador de cidade já calculou (city.js: { axis:'x'|'z', c, w, a, b, river? }).
// Saída (guardada em scene.traffic, só no servidor e no cliente da cena): nós nos cruzamentos e nas pontas dos trechos,
// arestas por faixa (uma por sentido), com o ponto inicial já deslocado para a faixa da direita.
// Regras: ruas de 10 m (uma faixa por sentido, faixa a 2,5 m do eixo); avenidas (> 12 m, com canteiro de 3 m) têm
// duas faixas por sentido; ruas estreitas podem ser mão única (escolha por hash das coordenadas, sem consumir o
// gerador aleatório, então o mapa e as sementes não mudam). O trecho do rio fica de fora (sem arestas na faixa dele).
// Formato compacto (números em 2 casas): nodes = [x, z, grau, semáforo(0|1), fase(0|1)],
// edges = [de, para, x0, z0, ux, uz, len, eixo(0 = x, 1 = z), avenida(0|1)].

const r2 = n => Math.round(n * 100) / 100;

/** Hash determinístico das coordenadas (0..1), para escolher mão única e fase do semáforo sem gastar o RNG do mapa. */
function hash01(a, b) {
  let h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return h - Math.floor(h);
}

/** Constrói o grafo a partir dos trechos de rua. Puro: não lê o estado do mapa nem usa aleatoriedade. */
export function buildCyberGraph(segs) {
  const roads = (segs || []).filter(s => s && !s.river && Number.isFinite(s.c) && Number.isFinite(s.a) && Number.isFinite(s.b));
  const xs = roads.filter(s => s.axis === 'x'), zs = roads.filter(s => s.axis === 'z');
  // nós: cruzamentos (x-trecho × z-trecho) e pontas de cada trecho
  const nodeAt = new Map(), nodes = [];
  const key = (x, z) => Math.round(x * 100) + ',' + Math.round(z * 100);
  const node = (x, z) => {
    const k = key(x, z);
    let i = nodeAt.get(k);
    if (i === undefined) { i = nodes.length; nodeAt.set(k, i); nodes.push({ x, z, deg: 0, light: false, i }); }
    return i;
  };
  for (const h of xs) for (const v of zs) {
    // h: z = h.c, x em [h.a, h.b]; v: x = v.c, z em [v.a, v.b]
    if (v.c >= h.a - 0.1 && v.c <= h.b + 0.1 && h.c >= v.a - 0.1 && h.c <= v.b + 0.1) node(v.c, h.c);
  }
  for (const h of xs) { node(h.a, h.c); node(h.b, h.c); }
  for (const v of zs) { node(v.c, v.a); node(v.c, v.b); }
  // cada trecho: os nós sobre ele, em ordem, viram arestas entre vizinhos (duas faixas ou uma, se mão única)
  const edges = [];
  const addEdge = (from, to, x0, z0, ux, uz, len, axis, av) => {
    edges.push({ f: from, t: to, x0, z0, ux, uz, len, axis, av });
    nodes[from].deg++; nodes[to].deg++;
  };
  // nós sobre um trecho, em ordem ao longo dele
  const along = seg => {
    const isX = seg.axis === 'x';
    const pts = [];
    for (const n of nodes) {
      const onLine = isX ? Math.abs(n.z - seg.c) < 0.05 && n.x >= seg.a - 0.05 && n.x <= seg.b + 0.05 : Math.abs(n.x - seg.c) < 0.05 && n.z >= seg.a - 0.05 && n.z <= seg.b + 0.05;
      if (onLine) pts.push(n);
    }
    return pts.sort((p, q) => (isX ? p.x - q.x : p.z - q.z));
  };
  for (const seg of roads) {
    const pts = along(seg);
    if (pts.length < 2) continue;
    const isX = seg.axis === 'x';
    const avenue = seg.w > 12;
    // faixas por sentido: rua de 10 m = uma faixa a 2,5 m do eixo; avenida = duas faixas (2,5 m e 6 m), canteiro no meio
    const offs = avenue ? [2.5, 6] : [seg.w / 4];
    const oneWay = !avenue && hash01(seg.c, seg.a) < 0.3;
    const oneWaySgn = hash01(seg.c * 3.1, seg.b) < 0.5 ? 1 : -1;
    for (let k = 0; k + 1 < pts.length; k++) {
      const p = pts[k], q = pts[k + 1];
      const len = isX ? q.x - p.x : q.z - p.z;
      if (len < 0.5) continue;
      for (const sgn of [1, -1]) {
        if (oneWay && sgn !== oneWaySgn) continue;
        // sentido + (x ou z crescente) e - ; cada sentido anda do lado de sua faixa (a direita do sentido)
        const ux = isX ? sgn : 0, uz = isX ? 0 : sgn;
        const a = sgn > 0 ? p : q, b = sgn > 0 ? q : p;
        for (const o of offs) {
          const side = -sgn * o;
          const lx = isX ? 0 : side, lz = isX ? side : 0;
          addEdge(a.i, b.i, a.x + lx, a.z + lz, ux, uz, len, isX ? 'x' : 'z', avenue);
        }
      }
    }
  }
  // semáforo: cruzamento com 3 ou mais ruas; fase pela hash (cada nó tem a sua)
  for (const n of nodes) if (n.deg >= 6) n.light = true;
  // remove nós sem arestas (pontas isoladas) e renumera
  const used = nodes.map(n => n.deg > 0);
  const remap = new Array(nodes.length).fill(-1);
  const outNodes = [];
  nodes.forEach((n, i) => { if (used[i]) { remap[i] = outNodes.length; outNodes.push(n); } });
  const outEdges = edges.map(e => ({ ...e, f: remap[e.f], t: remap[e.t] }));
  const phase = outNodes.map(n => (hash01(n.x, n.z) < 0.5 ? 0 : 1));
  return {
    v: 1,
    nodes: outNodes.map((n, i) => [r2(n.x), r2(n.z), n.deg, n.light ? 1 : 0, phase[i]]),
    edges: outEdges.map(e => [e.f, e.t, r2(e.x0), r2(e.z0), r2(e.ux), r2(e.uz), r2(e.len), e.axis === 'x' ? 0 : 1, e.av ? 1 : 0]),
  };
}

// V9 (W3, pedestres): anéis das calçadas, para os pedestres visuais do cliente (public/js/mods/cyberPedestrians.js).
// Entrada: as quadras do mapa (city.js: { x0, x1, z0, z1 }, já sem as quadras 'gone'). Saída: um retângulo
// [x0, z0, x1, z1] por quadra, inset de 1,5 m da borda da quadra (dentro da calçada de 3 m, longe da pista e dos
// postes das esquinas). Quadra sem trecho útil (lados < 1 m depois do inset) não tem anel. Puro: sem aleatoriedade.
export const WALK_INSET = 1.5;
export function buildCyberWalks(blocks) {
  const out = [];
  for (const b of blocks || []) {
    if (!b || ![b.x0, b.x1, b.z0, b.z1].every(Number.isFinite)) continue;
    const x0 = b.x0 + WALK_INSET, x1 = b.x1 - WALK_INSET, z0 = b.z0 + WALK_INSET, z1 = b.z1 - WALK_INSET;
    if (x1 - x0 < 1 || z1 - z0 < 1) continue;
    out.push([r2(x0), r2(z0), r2(x1), r2(z1)]);
  }
  return out;
}
