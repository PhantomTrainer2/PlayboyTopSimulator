// V8 (P-WAR, 4.2) — receitas do boneco 2,5D das facções de guerra. Humanoides (Vanguarda do Bastion, Horda da Sucata, Renegados do
// Abismo) saem de um conjunto de roupa de warFactions.js + corpo/traços do papel; criaturas (Enxame Quitinoso, Legião do Sepulcro)
// saem do pipeline de monstros (warCreatures.js). Usado pelos mapas de guerra, pelo criador de personagem e pelos testes.
import { randomRecipe, applyOutfit, normalize } from './catalog.js';
import { WAR_FACTIONS, VG_ORDERS, FACTION_BODY, WEAPON_COLOR, SC_SKINS, warFactionById, warFactionSetId, vgOrderById } from './warFactions.js';
import { FACTION_CREATURE_PRESETS, factionCreatureRecipe, creatureForRole } from '../build/warCreatures.js';

const clone = o => JSON.parse(JSON.stringify(o));

/** Papéis de cada facção humanoide (o criador lista esses). */
export const factionRoles = id => warFactionById(id)?.roles || [];
/** Papel de mapa (soldier/sergeant/heavy/officer/sniper/medic) → papel da facção. */
export const MAP_ROLE = {
  vanguarda: { soldier: 'assalto', sergeant: 'escudeiro', heavy: 'martelo', officer: 'capitao', sniper: 'plasma', medic: 'assalto', beast: 'assalto' },
  sucata: { soldier: 'brutamonte', sergeant: 'marreteiro', heavy: 'marreteiro', officer: 'chefe', sniper: 'brutamonte', medic: 'brutamonte', beast: 'brutamonte' },
  renegados: { soldier: 'cavaleiro', sergeant: 'carrasco', heavy: 'carrasco', officer: 'profeta', sniper: 'cavaleiro', medic: 'cavaleiro', beast: 'cavaleiro' },
};

/**
 * Aplica uma facção humanoide a uma receita: conjunto de roupa (Ordem na Vanguarda), corpo maciço (altura própria), traços
 * de raça, marcas e armas com a cor de metal de cada tipo. `base` = receita de partida (aleatória do papel, ou a do criador).
 */
export function applyFaction(base, factionId, role, { order = null, k = 0 } = {}) {
  const F = warFactionById(factionId);
  if (!F || F.kind !== 'humanoid') return base;
  const roles = F.roles, rl = roles.includes(role) ? role : roles[0];
  const ord = factionId === 'vanguarda' ? vgOrderById(order).id : '';
  let r = applyOutfit(base, warFactionSetId(factionId, rl, ord), { extras: true });
  r = clone(r);
  const B = FACTION_BODY[factionId];
  r.body = { ...r.body, height: +(B.height + (k % 3) * 0.04).toFixed(2), muscle: B.muscle, weight: B.weight, shoulders: B.shoulders, waist: B.waist, hips: B.hips, legs: B.legs, neck: B.neck, breasts: Math.min(r.body.breasts ?? 0, 0.3) };
  if (factionId === 'sucata') r.body.skin = SC_SKINS[k % 3];
  else if (factionId === 'renegados') r.body.skin = B.skin;
  r.feat = { ...(r.feat || {}), ...B.feat };
  if (B.marks.length) r.marks = [...new Set([...(r.marks || []), ...B.marks])];
  r.weapons = (r.weapons || []).map(w => ({ ...w, color: WEAPON_COLOR[w.type] || w.color }));
  if (factionId === 'sucata') { // xadrez tribal na camisa e na calça (padrão de tecido do criador); armadura assimétrica = ombreira só pelo lado do conjunto
    for (const s of ['top', 'bottom']) if (r.clothes?.[s] && r.clothes[s].id !== 'none') { r.clothes[s].pat = 'check'; r.clothes[s].color2 = '#1e1814'; }
    r.hair = { ...(r.hair || {}), style: ['mohawk', 'bald', 'buzz'][k % 3] };
  }
  if (factionId === 'renegados') r.hair = { ...(r.hair || {}), style: ['long', 'bald', 'messy'][k % 3], color: '#1a1412' };
  r.style = { ...(r.style || {}), light: factionId === 'renegados' ? 'paranormal' : 'neutral' };
  r.name = '';
  return normalize(r);
}

/** Receita de uma unidade da facção (qualquer tipo): humanoide ou criatura. `role` = papel de mapa ou da facção. */
export function factionUnitRecipe(factionId, role, { order = null, k = 0, fem = false, seed = 9000 } = {}) {
  const F = warFactionById(factionId);
  if (!F) return null;
  if (F.kind === 'creature') return factionCreatureRecipe(creatureForRole(factionId, role, k).design);
  const fr = MAP_ROLE[factionId]?.[role] || role;
  const base = randomRecipe(seed + (k % 3) * 131 + (fem ? 17 : 0), { era: 'guerra', base: fem ? 'fem' : 'masc' });
  return applyFaction(base, factionId, fr, { order, k });
}

export { WAR_FACTIONS, VG_ORDERS, FACTION_CREATURE_PRESETS };
