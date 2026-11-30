// W4 A1 (item 44): tabela do rate de sincronia (syncRate) por categoria de arma × trilha de ataque; marca os que batem no clamp (0,6 / 1,8).
//   node tools/qa/tests/w4_a1_sync_table.mjs
const base = new URL('../../../public/js/', import.meta.url).href;
const { ANIMS, resolveAnim } = await import(base + 'characters/anims.js');
const { attackAnimFor } = await import(base + 'characters/combatAnims.js');
const { CONTACT, animDuration } = await import(base + 'engine/tokenAnimator.js');
let clamped = 0;
for (const cat of ['short', 'long', 'heavy', 'blunt', 'spear', 'unarmed', 'pistol', 'rifle', null]) for (const tr of ['attack-slash', 'attack-thrust', 'attack-overhead']) {
  const m = attackAnimFor(tr, cat) || { 'attack-slash': 'attack_slash', 'attack-thrust': 'attack_thrust', 'attack-overhead': 'attack_overhead' }[tr];
  const def = ANIMS[resolveAnim(m)];
  const ev = CONTACT[tr] * animDuration(tr), cf = Math.round(def.contact * (def.frames - 1)), at = (cf + 0.5) / def.fps, raw = at / ev, r = Math.max(0.6, Math.min(1.8, raw));
  const shown = Math.min(def.frames - 1, Math.floor(ev * r * def.fps)), miss = shown !== cf; const flag = (raw !== r ? ' CLAMP' : '') + ' quadro-no-impacto ' + shown + '/' + cf + (miss ? ' ERRADO' : ''); if (miss) clamped++;
  console.log(String(cat).padEnd(8), tr.padEnd(16), m.padEnd(18), 'ev', ev.toFixed(3), 'at', at.toFixed(3), 'rate', raw.toFixed(2), flag);
}
process.exit(clamped ? 1 : 0);
