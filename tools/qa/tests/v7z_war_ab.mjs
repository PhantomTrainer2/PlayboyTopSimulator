// V7 pacote Z (item 45) — A/B de pintura: personagens de guerra (papéis do campo) contra o E2 (roupa moderna comum)
// em PARES ALTERNADOS na mesma página (a ordem inverte a cada par), 448 px, frente, parado. Cada lado mede 3 quadros
// por par; a razão de cada par é guerra/E2 (mediana dos quadros). pass = mediana das razões <= 1,10 (+10%).
import { mainEval } from '../lib.mjs';

export default async ({ page, base, msgs }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const I = await import('/js/characters/index.js');
    const TW = await import('/js/build/themeWar.js');
    const C = await import('/js/characters/catalog.js');
    const roles = ['soldier', 'sergeant', 'sniper', 'heavy', 'medic', 'officer', 'beast'];
    const war = () => I.renderFrame(TW.warRoleRecipe(roles[(window.__wi = ((window.__wi || 0) + 1)) % roles.length], false, 1), { dir: 0, anim: 'idle', frame: 0, height: 448 });
    const e2 = k => I.renderFrame(C.randomRecipe(4242 + k, { era: 'moderno' }), { dir: 0, anim: 'idle', frame: 0, height: 448 });
    const time = fn => { const t0 = performance.now(); fn(); return performance.now() - t0; };
    // aquecimento (fora da medição): todos os papéis duas vezes (um papel frio inflava a mediana)
    for (const role of roles) for (let k = 0; k < 2; k++) { I.renderFrame(TW.warRoleRecipe(role, false, 1), { dir: 0, anim: 'idle', frame: 0, height: 448 }); e2(k); }
    // por papel (mediana de 3 quadros, depois do aquecimento) para ver quem pesa
    const perRole = {};
    for (const role of roles) { const s = []; for (let q = 0; q < 3; q++) s.push(time(() => I.renderFrame(TW.warRoleRecipe(role, false, 1), { dir: 0, anim: 'idle', frame: 0, height: 448 }))); perRole[role] = +s.sort((x, y) => x - y)[1].toFixed(1); }
    const e2Solo = []; for (let q = 0; q < 3; q++) e2Solo.push(time(() => e2(q))); e2Solo.sort((x, y) => x - y);
    const pairs = [];
    for (let p = 0; p < 6; p++) {
      const warFirst = p % 2 === 0;
      const w = [], e = [];
      for (let q = 0; q < 3; q++) {
        if (warFirst) { w.push(time(war)); e.push(time(() => e2(p * 3 + q))); }
        else { e.push(time(() => e2(p * 3 + q))); w.push(time(war)); }
      }
      const med = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
      pairs.push({ order: warFirst ? 'guerra primeiro' : 'E2 primeiro', warMs: +med(w).toFixed(1), e2Ms: +med(e).toFixed(1), ratio: +(med(w) / med(e)).toFixed(3) });
    }
    const ratios = pairs.map(x => x.ratio).sort((a, b) => a - b);
    return { pairs, perRole, e2SoloMs: +e2Solo[1].toFixed(1), medianRatio: ratios[Math.floor(ratios.length / 2)], ok: true };`, 300000);
  if (!r.ok) throw new Error(r.e);
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { ...r.r, errors, pass: !errors.length && r.r.medianRatio <= 1.10 };
};
