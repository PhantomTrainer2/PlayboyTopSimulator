// W4 (itens 14/44) — SONDA dos golpes: avalia os clipes REAIS de combatAnims.js/anims.js (fora do jogo, sem navegador) com o IK da lâmina de rig.js
// (armR.bladeAz/bladeEl em rad; referencial do token: x+ = esquerda, z+ = frente, y+ = cima; bladeEl > 90° = passou da vertical para trás).
// Imprime quadro a quadro e confere os critérios; sai com código 1 se falhar.
//   node tools/qa/tests/w4_diag_anim_recipes.mjs [nome]
// Critérios: contato az ±15° (±8° estocadas), el −35..+10° (±10° estocadas), erro do IK ≤ 3° no contato e ≤ 15° em qualquer quadro,
// wrist −0,6..0,3, borda ≤ 0,45 u, tronco no contato −35..0° (por cima ±10°) e nunca > 55°, |Δpronação| entre quadros ≤ 1,2 rad;
// glory kills: ±15° (az e el) do alvo de cada batida.
import { A, evalAnim, show } from './w4_diag_anim_kit.mjs';

const N = n => A.ANIMS[n];
// [def, tipo, batidas?]: batidas = [{ f: quadro, az, el }] (alvo da lâmina; glory kills e adaga com duas estocadas)
const gk = (n, hits) => [N(n), 'glory', hits.map(([t, az, el]) => ({ f: Math.round(t * (N(n).frames - 1)), az, el }))];
const RECIPES = {
  atk_sword: [N('atk_sword'), 'slash'], attack_thrust: [N('attack_thrust'), 'thrust'], attack_overhead: [N('attack_overhead'), 'chop'], atk_heavy: [N('atk_heavy'), 'chop'], atk_spear: [N('atk_spear'), 'thrust'],
  attack_slash: [N('attack_slash'), 'slash'], atk_blunt: [N('atk_blunt'), 'slash'], atk_heavy_sweep: [N('atk_heavy_sweep'), 'slash'], atk_blunt_smash: [N('atk_blunt_smash'), 'chop'],
  atk_dagger: [N('atk_dagger'), 'thrust', [{ f: 4, az: 0, el: -5 }, { f: 8, az: 0, el: 10 }]],
  atk_jab_cross: [N('atk_jab_cross'), 'fist'], punch: [N('punch'), 'fist'], throw: [N('throw'), 'fist'], grab: [N('grab'), 'free'], atk_kick: [N('atk_kick'), 'free'],
};
// glory kills (batidas = [t, az, el] alvo da lâmina; z = quadro mais próximo de t) e as sem lâmina (borda/tronco)
Object.assign(RECIPES, {
  gk_grab_stab: gk('gk_grab_stab', [[0.175, 0, -10], [0.375, 0, -10], [0.575, 0, -10], [0.75, 0, 60]]),
  gk_throat: gk('gk_throat', [[0.4, 20, 0]]),
  gk_impale: gk('gk_impale', [[0.14, 0, -10]]),
  gk_spin_slash: gk('gk_spin_slash', [[0.55, 0, 0]]),
  gk_overhead_big: gk('gk_overhead_big', [[0.44, 0, -10]]),
  gk_uppercut: gk('gk_uppercut', [[0.3, 0, -40], [0.45, 0, 45]]),
  gk_lift: gk('gk_lift', [[0, 0, -5], [0.4, 0, 45]]),
  gk_stab_down: gk('gk_stab_down', [[0.4, 0, -75]]),
  gk_uppercut_fist: [N('gk_uppercut_fist'), 'free'], gk_aim_down: [N('gk_aim_down'), 'free'], gk_buttstroke: [N('gk_buttstroke'), 'free'], gk_stomp: [N('gk_stomp'), 'free'], gk_neck_snap: [N('gk_neck_snap'), 'free'],
});
const NOCHEST = new Set(['gk_spin_slash']); // volta de 360°: o tronco passa de 55° por definição
const only = process.argv[2];
let fails = 0;
for (const [n, [d, kind, hits]] of Object.entries(RECIPES)) {
  if (only && only !== n) continue;
  const rows = evalAnim(d), c0 = d.contact != null ? Math.round(d.contact * (d.frames - 1)) : -1, c = rows[c0] || rows[0];
  show(n, d, rows);
  const blade = rows.some(r => r.err != null), bad = [];
  const azMax = kind === 'thrust' ? 8 : 15;
  if (blade && kind !== 'glory') {
    for (const h of hits || [{ f: c0, az: 0, el: null }]) {
      const r = rows[h.f];
      if (Math.abs(r.az - h.az) > azMax) bad.push('contactAz@q' + h.f);
      if (h.el != null ? Math.abs(r.el - h.el) > 10 : kind === 'thrust' ? Math.abs(r.el) > 10 : (r.el < -35 || r.el > 10)) bad.push('contactEl@q' + h.f);
      if (r.err > 3) bad.push('contactErr@q' + h.f);
    }
  }
  if (kind === 'glory') for (const h of hits) { const r = rows[h.f]; if (Math.abs(r.az - h.az) > 15 || Math.abs(r.el - h.el) > 15 || r.err > 3) bad.push('batida@q' + h.f + '(az' + r.az + ' el' + r.el + ' err' + r.err + ')'); }
  if (blade && !rows.every(r => r.err == null || r.err <= 15)) bad.push('errAll'); // quadros de transição: o IK satura e erra até 15°
  if (!rows.every(r => r.edge <= 0.45 || (n === 'gk_spin_slash' && r.t < 0.5))) bad.push('edge'); // volta de 360°: braços abertos giram para a borda
  if (kind !== 'free' && kind !== 'glory') {
    const ok = kind === 'chop' ? Math.abs(c.chestYaw) <= 10 : c.chestYaw <= 0 && c.chestYaw >= -35;
    if (!ok) bad.push('chestYaw@contato');
  }
  if (!NOCHEST.has(n) && !rows.every(r => Math.abs(r.chestYaw) <= 55)) bad.push('chest>55');
  if (blade && !rows.every(r => r.w == null || (r.w >= -0.6 && r.w <= 0.3))) bad.push('wrist');
  let dp = 0; for (let i = 1; i < rows.length; i++) if (rows[i].pron != null && rows[i - 1].pron != null) dp = Math.max(dp, Math.abs(rows[i].pron - rows[i - 1].pron));
  if (dp > 1.2) bad.push('pronDelta=' + dp.toFixed(2));
  console.log('   →', n, bad.length ? 'FALHA: ' + bad.join(', ') : 'ok', '| contato q' + c0, 'el', c.el, 'az', c.az, 'err', c.err, '| |Δpron| máx', dp.toFixed(2), '| borda máx', Math.max(...rows.map(r => r.edge)), '| tronco no contato', c.chestYaw);
  fails += bad.length ? 1 : 0;
}
process.exit(fails ? 1 : 0);
