// V5 (pacote O, item 107) — ar-condicionado split nos cômodos MODERNOS dos geradores (casas, prédios, estabelecimentos
// que usam buildFromPlan): na parede, a ~2,2 m, longe de portas e janelas, desligado. O controle remoto vai para um
// móvel com gavetas/portas do mesmo cômodo; sem móvel, o aparelho aceita os botões (sem exigir controle).
// Dados puros (sem THREE).
import { uid } from '../core/util.js';

const SKIP = new Set(['bathroom', 'storage', 'corridor', 'stairhall', 'stairs', 'closet', 'freezer', 'cold-room', 'garage']);

/** ctx = contexto do cômodo em buildFromPlan ({ F, room, R, type, area, L }). Retorna a entidade criada ou null. */
export function acForRoom(ctx) {
  const { F, room, R, type } = ctx;
  if (globalThis.__vttNoAC) return null; // testes A/B (tools/qa/tests/v5o_genperf.mjs)
  if (SKIP.has(type) || !(ctx.area >= 7)) return null;
  if (!R.chance(type === 'living' || type === 'bedroom' || type === 'office' ? 0.7 : 0.55)) return null;
  const i = F.inner;
  const W = 1.0; // largura ocupada na parede (com folga)
  const blocked = (side, t) => [...(room.openings || []), ...(room.windows || [])].some(o => o.side === side && o.t0 < t + W / 2 + 0.15 && o.t1 > t - W / 2 - 0.15);
  const sides = R.shuffle(['back', 'left', 'right', 'front']);
  for (const side of sides) {
    const horiz = side === 'back' || side === 'front';
    const lo = (horiz ? i.x0 : i.z0) + W / 2 + 0.1, hi = (horiz ? i.x1 : i.z1) - W / 2 - 0.1;
    if (hi < lo) continue;
    const mid = (lo + hi) / 2;
    for (const t of [mid, lo + (hi - lo) * 0.25, lo + (hi - lo) * 0.75, lo, hi]) {
      if (blocked(side, t)) continue;
      const d = 0.13;
      const [x, z, rot] = side === 'back' ? [t, i.z0 + d, 0] : side === 'front' ? [t, i.z1 - d, Math.PI] : side === 'left' ? [i.x0 + d, t, Math.PI / 2] : [i.x1 - d, t, -Math.PI / 2];
      const e = F.deco('ac-split', x, z, rot, { name: 'Ar-condicionado', extra: { interact: { type: 'climate', device: 'ac', state: 'off', mode: 'cool', set: 22, remote: true } } });
      e.id = uid('eac'); // id fixo: o controle remoto aponta para ele (o servidor mantém ids válidos)
      // V9 (1.5d): o aparelho entra no circuito do cômodo (ac-split não está em POWERED, então Builder.item não o ligava): sem energia no quadro,
      // disjuntor ou gerador o servidor o desliga (server/mods/power.js). O interruptor de luz NÃO o corta (lá só os quadros contam).
      if (ctx.circuit) { e.circuit = ctx.circuit; e.powered = true; }
      // controle remoto numa gaveta/armário do cômodo
      const box = F.items.find(it => it.ents?.[0]?.inventory && Array.isArray(it.ents[0].inventory.items) && it.ents[0].inventory.items.length < (it.ents[0].inventory.slots || 8));
      if (box) box.ents[0].inventory.items.push({ id: uid('it'), kind: 'remote', name: 'Controle do ar-condicionado', icon: '🎛️', qty: 1, weight: 0.1, data: { deviceIds: [e.id] } });
      else e.interact.remote = false;
      return e;
    }
  }
  return null;
}
