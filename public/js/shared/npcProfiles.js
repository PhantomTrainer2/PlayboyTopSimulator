// V9 (3.1): perfis de reação dos NPCs (sorteio com pesos). Puro: o servidor sorteia; o cliente só usa os nomes no menu do mestre.
export const REACTIONS = { flee: '🏃 Fugir correndo', scared: '😨 Manter distância, assustado', chase: '😡 Perseguir gritando', counter: '👊 Contra-atacar' };
const W = (flee, scared, chase, counter) => ({ flee, scared, chase, counter });
export const PROFILES = {
  crianca: W(70, 30, 0, 0), fragil: W(35, 60, 5, 0), medroso: W(45, 35, 12, 8), comum: W(35, 25, 22, 18),
  bravo: W(15, 20, 35, 30), nobre: W(30, 45, 20, 5), armado: W(0, 8, 37, 55), preso: W(0, 100, 0, 0),
};
const G = (p, s) => s.split(' ').map(r => [r, p]);
const BY_ROLE = new Map([
  ...G('crianca', 'child'),
  ...G('fragil', 'patient bather monk miko priest washer'),
  ...G('medroso', 'visitor student librarian teacher faithful tourist receptionist secretary nurse lab xray anesthetist pharmacist jeweler tailor scholar bard herald guest dancer harajuku salaryman herbalist servant'),
  ...G('bravo', 'butcher blacksmith smith gunsmith mechanic dockworker mason farmer fisherman fisher angler stablehand shepherd cook innkeeper gravedigger coach delivery potter cobbler driver'),
  ...G('nobre', 'noble king queen prince vip'),
  ...G('armado', 'guard security soldier sergeant sniper heavy officer medic samurai cultist killer executioner beast'),
  ...G('preso', 'prisoner victim'),
]);
/** Papéis que nunca reagem (corpo). */
export const NEVER = new Set(['corpse', 'morgue']);
export const profileOf = role => BY_ROLE.get(role) || 'comum';
/** Sorteio com pesos; allow = reações possíveis; rnd() em [0, 1). */
export function pickReaction(role, rnd, allow = null) {
  const w = PROFILES[profileOf(role)], ks = Object.keys(w).filter(k => w[k] > 0 && (!allow || allow.includes(k))), sum = ks.reduce((a, k) => a + w[k], 0);
  if (!sum) return allow?.includes('scared') === false ? null : 'scared';
  let x = rnd() * sum; for (const k of ks) { x -= w[k]; if (x < 0) return k; }
  return ks.at(-1);
}
/** NPC que pode reagir: o gerado (tem `npc`) ou o que o mestre pôs na mão. Inimigo sem papel (criatura de guerra/terror, "Inimigo" da biblioteca) só com reação escolhida no menu. */
export const isReactor = t => !!t && t.kind === 'token' && !t.monster && !t.hxSpawn && (t.npc ? !NEVER.has(t.npc.role) : t.disposition !== 'hostile' || !!REACTIONS[t.npcReact]);
