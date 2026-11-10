// V7 (U, 1 e 3): telhados e fachadas extras do cyberpunk. Telhado plano de loja/prédio ganha caixa d'água, antena com
// farol vermelho, parabólica, horta, letreiro de neon e (no centro) heliponto. Prédio de vários andares ganha escada de
// incêndio na frente (andável só pela aparência: sem colisão). Determinístico por construção (RNG próprio, não mexe no
// RNG do mapa). Sem three.
import { makeRng, FLOOR_H } from '../engine/generators.js';

/**
 * p: construção de city.js ({ it, res, rect, side, cx, cz, baseY, blk }); isHouse: casa/moradia (sem telhado de loja).
 * H = { item(id,x,y,z,rot,o), put(id,x,y,z,rot,o,pad) } (put checa a ocupação da rua; devolve null se houver conflito).
 */
export function cyberRoofs(p, isHouse, H) {
  const R = makeRng('roof-' + (p.res?.groupId || p.it.kind + Math.round(p.cx) + ',' + Math.round(p.cz)));
  const r = p.rect, w = r.x1 - r.x0, d = r.z1 - r.z0;
  // andares realmente construídos (paredes/janelas/portas com 'level'); o telhado fica no andar seguinte
  let top0 = 0; for (const e of p.res?.entities || []) if ((e.kind === 'wall' || e.kind === 'window' || e.kind === 'door') && (e.level | 0) > top0) top0 = e.level | 0;
  const fl = top0 + 1, top = p.baseY + fl * FLOOR_H;
  // andar do telhado = acima do último andar construído (o validador e o corte de andares usam esse nível)
  const RT = (id, x, y, z, rot, o = {}) => H.item(id, x, y, z, rot, { ...o, extra: { level: fl } });
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
  // posição livre no telhado (sem sobrepor outro item do mesmo telhado; 'half' = metade da pegada)
  const taken = [];
  const at = (half = 0.6) => {
    for (let t = 0; t < 8; t++) {
      const x = r3(cx + R.range(-w / 2 + 1.6, w / 2 - 1.6)), z = r3(cz + R.range(-d / 2 + 1.6, d / 2 - 1.6));
      if (taken.every(q => Math.abs(q.x - x) > q.h + half || Math.abs(q.z - z) > q.h + half)) { taken.push({ x, z, h: half }); return [x, z]; }
    }
    return null;
  };
  const face = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 }[p.side] || 0;
  let n = 0;
  if (!isHouse && w > 4 && d > 4) {
    if (R.chance(0.5)) { const q = at(1.2); if (q) { RT('cy-tank', q[0], top, q[1], 0, {}); n++; } }
    if (R.chance(0.4)) { const q = at(0.3); if (q) { RT('cy-antenna', q[0], top, q[1], 0, { params: { h: R.int(6, 10) } }); n++; } }
    if (R.chance(0.3)) { const q = at(0.8); if (q) { RT('cy-dish', q[0], top, q[1], R.range(0, 6.28), {}); n++; } }
    if (R.chance(0.25)) { const q = at(1.6); if (q) { RT('cy-hydro', q[0], top, q[1], 0, {}); n++; } }
    if (R.chance(0.3)) { // letreiro de neon sobre o telhado (virado para a rua)
      const t = R.pick(['NEO', 'BAR', 'HOTEL', '24H', 'CHIP', 'DRONES']);
      H.item('neon-anim', r3(cx), p.baseY, r3(cz), face, { params: { text: t, color: R.pick(['#ff2fb0', '#00e5ff', '#b6ff00', '#ffd23f']), mode: 'cycle', w: 3, y: r3(top - p.baseY + 0.9) } }); n++;
    }
    if (p.blk?.region === 'corp' && w >= 12 && d >= 12 && R.chance(0.35)) { RT('cy-heli', r3(cx), top, r3(cz), 0, {}); n++; }
  }
  // escada de incêndio na frente de prédio com 2 andares ou mais (fica na calçada, na frente da construção)
  if (fl >= 2 && R.chance(0.4)) {
    const u = R.chance(0.5) ? 0.2 : 0.8;
    const [x, z] = frontAt(p, u, 0.6);
    H.put('cy-fire-escape', r3(x), p.baseY, r3(z), face, { params: { h: r3(top - p.baseY) } }, 0.05);
    n++;
  }
  return n;
}

/** Ponto na frente da construção (u = 0..1 ao longo da fachada, off = metros para fora). */
function frontAt(p, u, off) {
  const r = p.rect;
  return p.side === 'S' ? [r.x0 + u * (r.x1 - r.x0), r.z1 + off] : p.side === 'N' ? [r.x1 - u * (r.x1 - r.x0), r.z0 - off]
    : p.side === 'E' ? [r.x1 + off, r.z1 - u * (r.z1 - r.z0)] : [r.x0 - off, r.z0 + u * (r.z1 - r.z0)];
}
const r3 = v => Math.round(v * 1000) / 1000;
