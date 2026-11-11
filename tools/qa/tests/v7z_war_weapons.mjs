// V7-Z (item 45): armas de guerra no arsenal de combate. Fuzil de plasma, espada de energia e lança-granadas: cada uma
// cai na categoria certa (rifle, espada, rifle), a arma nova dispara ou golpeia e CAUSA DANO (PV do alvo cai), gasta
// munição quando é de fogo e toca a animação da categoria (shoot_ ou atk_). Pass = todas as três fazem dano.
import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep } from './v5r_lib.mjs';

const CASES = [
  { w: 'tpl:fuzil_plasma', cat: 'rifle', ranged: true, anim: /^shoot_/ },
  { w: 'tpl:espada_energia', cat: 'long', ranged: false, anim: /^(atk_|attack_)/ },
  { w: 'tpl:lanca_granadas', cat: 'rifle', ranged: true, anim: /^shoot_/ },
];
const POS = [[-5, 0, -3, 1, 0, -3], [-5, 0, 0, -3.8, 0, 0], [-5, 0, 3, 1, 0, 3]];

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const tokens = [];
  CASES.forEach((c, i) => {
    const [ax, , az, vx, , vz] = POS[i];
    tokens.push({ name: 'A' + i, kind: 'doll', at: [ax, 0, az], facing: 0, hp: 30 }, { name: 'V' + i, kind: 'doll', at: [vx, 0, vz], facing: Math.PI, hp: 30 });
  });
  const S = await arena(page, { tokens });
  const I = S.ids;
  out.categories = await ev(page, `
    const { weaponCategory } = await import('/js/gore/config.js'); const { resolveWeapon } = await import('/js/engine/weapons.js');
    return ${JSON.stringify(CASES.map(c => c.w))}.map(w => { const d = resolveWeapon(window.vtt, w); return d ? { w, kind: d.kind, cat: weaponCategory(d), range: d.range, damageType: d.damageType } : { w, missing: true }; });`);
  out.cases = [];
  for (let i = 0; i < CASES.length; i++) {
    const c = CASES[i], A = I['A' + i], V = I['V' + i];
    await ev(page, `await window.vtt.arms.equip(${JSON.stringify(A)}, ${JSON.stringify(c.w)}); await new Promise(r => setTimeout(r, 1200)); return 1;`, 60000);
    const before = await ev(page, `const st = window.vtt.store, a = st.entity(${JSON.stringify(A)}), v = st.entity(${JSON.stringify(V)});
      return { ammo: a.equipped?.ammo ?? null, hp: st.actor(v.actorId)?.data?.pv?.value ?? null };`);
    // amostra as animações do atacante durante os golpes
    await ev(page, `window.__qaAnim = new Set(); let run = true; const av = window.vtt.scenes.view(${JSON.stringify(A)});
      const loop = () => { const n = av?.custom?.controller?.curAnim; if (n) window.__qaAnim.add(n); if (run) requestAnimationFrame(loop); };
      window.__qaRun = () => { run = false; }; loop(); return 1;`);
    const shots = [];
    for (let k = 0; k < 6; k++) {
      const r = await ev(page, `const st = window.vtt.store, a = st.entity(${JSON.stringify(A)}), v = st.entity(${JSON.stringify(V)});
        const res = await window.vtt.arms.attackTarget(${JSON.stringify(A)}, ${JSON.stringify(V)}, {}).catch(e => ({ err: e.message }));
        await new Promise(r => setTimeout(r, 2600));
        return { ammo: st.entity(${JSON.stringify(A)}).equipped?.ammo ?? null, hp: st.actor(st.entity(${JSON.stringify(V)}).actorId)?.data?.pv?.value ?? null, ok: !!res && !res.err, err: res?.err || null };`, 90000);
      shots.push(r);
      if (r.hp != null && before.hp != null && r.hp < before.hp) break;
    }
    const anims = await ev(page, `window.__qaRun?.(); return [...(window.__qaAnim || [])];`);
    const last = shots[shots.length - 1];
    out.cases.push({ w: c.w, before, shots: shots.length, last, anims, hpDrop: before.hp - (last.hp ?? before.hp), ammoUsed: before.ammo != null ? before.ammo - (last.ammo ?? before.ammo) : null });
    await ev(page, `window.vtt.cameras?.setMode?.('orbit'); return 1;`);
    await sleep(800);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.checks = {
    // cada arma cai na categoria de coreografia certa (e existe no arsenal)
    categories: out.categories.every((r, i) => !r.missing && r.cat === CASES[i].cat),
    // a arma nova causa dano no alvo
    damage: out.cases.every(x => x.hpDrop > 0),
    // as de fogo gastam munição; a espada não tem munição
    ammo: out.cases.every((x, i) => (CASES[i].ranged ? x.ammoUsed > 0 : x.ammoUsed === null)),
    // o atacante toca a animação da categoria (tiro ou golpe)
    anim: out.cases.every((x, i) => x.anims.some(n => CASES[i].anim.test(n))),
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
