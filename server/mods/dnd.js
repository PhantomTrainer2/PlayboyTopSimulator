// V5 — pacote U (pedidos 63–65): fichas de D&D feitas no servidor.
//  - Token de monstro do bestiário (raw.monster = { id, rollHp }) → ficha 'monstro' do bestiário (CA, PV médios ou
//    rolados, ataques, ND, traços), uma por token (exércitos: cada goblin com os próprios PV).
//  - Token criado pelo mestre no criador de personagens com raça/equipamento (raw.dndBuild) → ficha aleatória do
//    sistema + raça e equipamento aplicados.
// Os provedores entram em api.autoSheetProviders (lidos pelas fichas automáticas do pacote G: server/mods/npcsheets.js,
// que carrega depois deste arquivo).
import { rollSheet, npcTypeFor } from '../../public/js/npc/randomSheet.js';
import { monsterById } from '../../public/js/dnd/monsters.js';
import { monsterData, applyBuild } from '../../public/js/dnd/build.js';

export function register(api) {
  api.autoSheetProviders ||= [];
  api.autoSheetProviders.push((room, raw, sys, ctx = {}) => {
    if (sys?.id !== 'dnd5e') {
      if (raw?.dndBuild) delete raw.dndBuild;
      return null;
    }
    // monstro do bestiário
    const mid = raw?.monster?.id;
    if (mid) {
      const m = monsterById(mid);
      if (!m) return null;
      const type = sys.actorTypes?.monstro ? 'monstro' : sys.defaultActorType;
      return { type, name: raw.name || m.name, data: monsterData(m, { roll: !!raw.monster.rollHp || !!ctx.reroll }) };
    }
    // personagem do criador (mestre, token sem ficha)
    const build = raw?.dndBuild;
    if (build && typeof build === 'object') {
      delete raw.dndBuild;
      const type = npcTypeFor(sys, raw.disposition || 'neutral', { human: true });
      const data = rollSheet(sys, type, { npc: true, disposition: raw.disposition || 'neutral', name: raw.name });
      try { applyBuild(data, type, sanitize(build, room)); } catch (err) { console.warn('[dnd] aplicar raça/equipamento', err); }
      return { type, name: raw.name, data };
    }
    return null;
  });
}

/** Só os campos conhecidos (vem do cliente). */
function sanitize(b, room) {
  const str = v => (typeof v === 'string' ? v.slice(0, 40) : null);
  const out = { rule: room.state.settings?.dnd?.asi || 'classico' };
  if (b.race && typeof b.race === 'object') {
    out.race = { id: str(b.race.id), sub: str(b.race.sub) };
    if (b.race.chosen && typeof b.race.chosen === 'object') out.race.chosen = Object.fromEntries(Object.entries(b.race.chosen).filter(([k, v]) => /^(for|des|con|int|sab|car)$/.test(k) && [1, 2].includes(Number(v))).map(([k, v]) => [k, Number(v)]));
  }
  if (b.equip && typeof b.equip === 'object') {
    const e = b.equip;
    out.equip = {
      armor: str(e.armor), shield: !!e.shield, helmet: str(e.helmet),
      weapons: (Array.isArray(e.weapons) ? e.weapons : []).map(str).filter(Boolean).slice(0, 8),
      items: (Array.isArray(e.items) ? e.items : []).filter(x => Array.isArray(x)).map(([id, q]) => [str(id), Math.max(1, Math.min(99, Number(q) || 1))]).filter(x => x[0]).slice(0, 60),
      pay: false,
    };
  }
  return out;
}
