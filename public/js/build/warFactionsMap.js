// V8 (P-WAR, 4.2) — as 5 facções nos mapas de guerra (themeWar.js e warMaps.js). Só dados e escolhas determinísticas: NÃO usa o rng
// do mapa (a escolha do conflito vem da semente; a distribuição das unidades é por contador), então o "Formato" clássico
// (sem facções) e as posições de tudo que o rng já sorteava continuam iguais. Exporta as estátuas de cada facção para o campo.
import { warConflictFor, warFactionById, VG_ORDERS } from '../characters/warFactions.js';
import { factionUnitRecipe } from '../characters/warFactionRecipe.js';
import { factionCreatureToken } from './warCreatures.js';

/** Tipo de estátua (engine/assetStatuesWar.js) de cada facção. */
export const STATUE_OF = { vanguarda: 'vg_warrior', enxame: 'enx_creature', sepulcro: 'sep_automaton', sucata: 'sc_brute', renegados: 'rn_renegade' };
const UNIT_NAME = { vanguarda: 'Vanguardista', sucata: 'Bruto da Sucata', renegados: 'Renegado do Abismo' };
const TAIL = ['Hale', 'Rhoa', 'Kade', 'Mira', 'Dorn', 'Ansel', 'Lio', 'Brisa', 'Oren'];

/**
 * Exércitos do mapa para o formato escolhido (`o.layout`). Retorna null no formato clássico (o mapa segue o caminho de antes).
 * side 'a' = tropa do norte, 'b' = invasores do sul; as unidades de cada lado alternam entre as facções do lado.
 */
export function createArmies(o) {
  const conflict = warConflictFor(o.layout, o.seed);
  if (!conflict) return null;
  const cnt = { a: 0, b: 0 }, ordN = { n: 0 }, cache = new Map();
  const A = {
    conflict,
    /** Próxima facção do lado (alternando). */
    next(side) { const l = conflict[side]; return l[cnt[side]++ % l.length]; },
    isCreature: F => warFactionById(F)?.kind === 'creature',
    /** Receita do boneco de uma unidade humanoide da facção (cache por facção/papel/Ordem/variação). */
    recipe(F, role, k, fem) {
      const order = F === 'vanguarda' ? VG_ORDERS[(ordN.n++) % VG_ORDERS.length].id : null;
      const key = `${F}|${role}|${order || ''}|${k % 3}|${fem ? 'f' : 'm'}`;
      let r = cache.get(key);
      if (!r) { r = factionUnitRecipe(F, role, { order, k, fem, seed: 9100 + (k % 3) * 131 + role.charCodeAt(0) * 7 }); cache.set(key, r); }
      return r;
    },
    /** Nome de uma unidade (humanoides). */
    name(F, i) { return `${UNIT_NAME[F] || warFactionById(F)?.label || 'Tropa'} ${TAIL[i % TAIL.length]}`; },
    /** Token de criatura da facção para um papel (Enxame / Sepulcro). */
    creature(F, role, k, opts) { return factionCreatureToken(F, role, k, opts); },
    /** Estátuas: uma por facção do conflito (lado A voltado ao sul, lado B ao norte) e dois monólitos se o Sepulcro estiver presente. */
    placeStatues(B, occ, findSpot) {
      for (const side of ['a', 'b']) for (const F of conflict[side]) {
        const kinds = [STATUE_OF[F], ...(F === 'sepulcro' ? ['war_monolith', 'war_monolith'] : [])];
        for (const kind of kinds) {
          for (let i = 0; i < 30; i++) {
            const p = findSpot(side); if (!p) continue;
            const wide = kind === 'enx_creature';
            const bx = { x0: p[0] - (wide ? 1.3 : 0.9), x1: p[0] + (wide ? 1.3 : 0.9), z0: p[1] - (wide ? 1.3 : 0.9), z1: p[1] + (wide ? 1.3 : 0.9) };
            if (!occ.free(bx)) continue;
            occ.add(bx);
            B.item('statue', p[0], 0, p[1], side === 'a' ? 0 : Math.PI, { name: warFactionStatueName(kind, F), params: { kind } });
            break;
          }
        }
      }
    },
  };
  return A;
}
const warFactionStatueName = (kind, F) => kind === 'war_monolith' ? 'Monólito flutuante' : `Estátua: ${warFactionById(F)?.label || ''}`;
