// V8 (V2, 3.3c) — Meio-fio nas calçadas das cidades modernas. Geometria pura (sem three): recebe os retângulos das calçadas e das
// ruas e devolve as faixas de meio-fio só nas bordas que encostam em RUA (some onde outra calçada cobre a borda, como nas esquinas
// e no anel das quadras). Não toca build/city.js: lê as entidades já geradas (Calçada + Rua/Avenida). Tudo vira UMA malha.
const EPS = 0.06;           // tolerância para "encostar"
const OUT = 0.12;           // largura do meio-fio para fora da borda (sobre a rua)
const IN = 0.1;             // e para dentro da calçada
const LIP = 0.07;           // quanto o topo do meio-fio sobe acima do piso da calçada

function subtract(list, a, b) {
  const out = [];
  for (const [s, e] of list) {
    if (b <= s || a >= e) { out.push([s, e]); continue; }
    if (a > s) out.push([s, a]);
    if (b < e) out.push([b, e]);
  }
  return out;
}

/**
 * @param {{x0:number,z0:number,x1:number,z1:number,y:number}[]} walks retângulos de calçada (y = topo)
 * @param {{x0:number,z0:number,x1:number,z1:number,y:number}[]} roads retângulos de rua (y = topo)
 * @param {{x0:number,z0:number,x1:number,z1:number}[]} gaps V8 (U-A): faixas de pedestres — o meio-fio abre onde elas encostam na calçada (rampa)
 * @returns {{x0:number,z0:number,x1:number,z1:number,y0:number,y1:number}[]} caixas do meio-fio (não giradas)
 */
export function curbBoxes(walks, roads, gaps = []) {
  const boxes = [];
  for (const w of walks) {
    // 4 bordas por calçada: n = normal para fora; ax = eixo constante da borda
    const edges = [
      { ax: 'z', at: w.z0, n: -1, a: w.x0, b: w.x1 }, { ax: 'z', at: w.z1, n: 1, a: w.x0, b: w.x1 },
      { ax: 'x', at: w.x0, n: -1, a: w.z0, b: w.z1 }, { ax: 'x', at: w.x1, n: 1, a: w.z0, b: w.z1 },
    ];
    for (const ed of edges) {
      const probe = ed.at + ed.n * 0.2; // ponto 20 cm fora da borda
      const lo = e => ed.ax === 'z' ? [e.x0, e.x1] : [e.z0, e.z1];
      const covers = e => ed.ax === 'z' ? (e.z0 < probe && probe < e.z1) : (e.x0 < probe && probe < e.x1);
      let segs = [];
      let yRoad = w.y;
      for (const r of roads) {
        if (!covers(r)) continue;
        const [s, e] = lo(r);
        const a = Math.max(s, ed.a), b = Math.min(e, ed.b);
        if (b - a > 0.2) { segs.push([a, b]); yRoad = Math.min(yRoad, r.y); }
      }
      if (!segs.length) continue;
      for (const o of walks) {
        if (o === w || !covers(o)) continue;
        const [s, e] = lo(o);
        segs = subtract(segs, s - EPS, e + EPS);
      }
      // V8 (U-A): abre o meio-fio na frente de cada faixa de pedestres (a faixa termina ~0,4 m antes da borda)
      for (const g of gaps) {
        const along = ed.ax === 'z' ? [g.x0, g.x1] : [g.z0, g.z1], across = ed.ax === 'z' ? [g.z0, g.z1] : [g.x0, g.x1];
        if (across[0] - 0.6 < ed.at && ed.at < across[1] + 0.6) segs = subtract(segs, along[0] - 0.05, along[1] + 0.05);
      }
      for (const [a, b] of segs) {
        if (b - a < 0.2) continue;
        const lo2 = ed.at - (ed.n > 0 ? IN : OUT), hi2 = ed.at + (ed.n > 0 ? OUT : IN);
        const y0 = yRoad, y1 = w.y + LIP;
        boxes.push(ed.ax === 'z' ? { x0: a, x1: b, z0: lo2, z1: hi2, y0, y1 } : { x0: lo2, x1: hi2, z0: a, z1: b, y0, y1 });
      }
    }
  }
  return boxes;
}

/** Caixas para buffers (posição + normal) de uma malha única: topo, face de fora/dentro e as duas pontas (sem fundo). */
export function curbBuffers(boxes) {
  const pos = [], nor = [];
  const quad = (p0, p1, p2, p3, n) => { for (const p of [p0, p1, p2, p0, p2, p3]) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); } };
  for (const b of boxes) {
    const { x0, x1, z0, z1, y0, y1 } = b;
    quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]);
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor) };
}
