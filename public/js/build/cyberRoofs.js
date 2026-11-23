// V7 (U, 1 e 3): telhados e fachadas extras do cyberpunk. Telhado plano de loja/prédio ganha caixa d'água, antena com
// farol vermelho, parabólica, horta, letreiro de neon e (no centro) heliponto. Prédio de vários andares ganha escada de
// incêndio na frente (andável só pela aparência: sem colisão). Determinístico por construção (RNG próprio, não mexe no
// RNG do mapa). Sem three.
import { makeRng, FLOOR_H } from '../engine/generators.js';

/**
 * p: construção de city.js ({ it, res, rect, side, cx, cz, baseY, blk }); isHouse: casa/moradia (sem telhado de loja).
 * H = { item(id,x,y,z,rot,o), put(id,x,y,z,rot,o,pad) } (put checa a ocupação da rua; devolve null se houver conflito).
 */
export function cyberRoofs(p, isHouse, H, opt = {}) {
  // Cyber 9: semente pelo item (p.it.seed é fixo por mapa); o groupId vem de uid() e mudava a cada execução
  const R = makeRng('roof-' + (p.it?.seed ?? (p.res?.groupId || p.it.kind + Math.round(p.cx) + ',' + Math.round(p.cz))));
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
  if (!opt.fireOnly && !isHouse && w > 4 && d > 4) {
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
  // V7 (Cyber 7, 3): escada de incêndio ANDÁVEL em prédio alto (3+ andares): da calçada até a altura do telhado
  // (footprint.top do próprio telhado da construção), com patamares e corrimão de colisão (cyberBlockAssets.js).
  // Fica na frente (centro a 0,75 m da fachada, 5 m de largura), longe das portas do térreo. put() evita conflitos.
  // Cyber 8: 0,85 (antes 0,7): com menos prédios de borda o mapa ficou sem escada em algumas sementes (o sorteio não muda os demais)
  // Cyber 9: opt.force garante a escada (passagem de reforço em cyberStreet, sem sorteio)
  if (fl >= 3 && (opt.force || R.chance(0.85)) && !globalThis.__cyNoWalk) { // __cyNoWalk: só para o A/B de orçamento
    const roofEnt = (p.res?.entities || []).find(e => e.roof && e.footprint && Number.isFinite(e.footprint.top));
    const along = (p.side === 'S' || p.side === 'N') ? w : d;
    if (roofEnt && along >= 7) {
      const Hh = roofEnt.footprint.top - p.baseY;
      const half = 2.5 / along; // a escada tem 5 m; o centro fica dentro da fachada
      const sn = p.side === 'S' || p.side === 'N';
      const line = sn ? (p.side === 'S' ? r.z1 : r.z0) : (p.side === 'E' ? r.x1 : r.x0); // a fachada desta face
      // porta térrea NESTA fachada (perto da linha da face) a menos de 3,4 m do centro da escada: não cabe
      const doorClear = (x, z) => (p.res?.entities || []).every(e => {
        if (e.kind !== 'door' || !Array.isArray(e.a) || !Array.isArray(e.b) || (e.level | 0) !== 0) return true;
        const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
        if (Math.abs((sn ? mz : mx) - line) > 1.0) return true;
        return Math.abs((sn ? mx : mz) - (sn ? x : z)) > 3.4;
      });
      for (let t = 0; t < 4; t++) { // até 4 posições ao longo da fachada
        const u = R.range(half + 0.03, 1 - half - 0.03);
        const [x, z] = frontAt(p, u, 0.75);
        if (!doorClear(x, z)) continue;
        // Cyber 8: a escada (1,5 m de profundidade fora da fachada) não pode encostar em outro prédio: a parede dele
        // ficaria a menos de raio + 0,25 m do patamar. Sem folga, a escada não entra (outra posição ou nenhuma).
        if (H.fits && !H.fits('cy-fire-escape', r3(x), r3(z), face, 0.2)) continue; // corpo a 0,95 do centro da parede de fora + 0,25
        if (H.put('cy-fire-escape', r3(x), p.baseY, r3(z), face, { params: { H: r3(Hh) } }, 0.05)) { n++; break; }
      }
    }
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
