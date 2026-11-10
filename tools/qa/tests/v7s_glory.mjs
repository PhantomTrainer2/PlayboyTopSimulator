// V7-S (item 44): finalizações POR ARMA e golpes com peso.
//  A) golpes comuns: espada → 'atk_sword' no boneco; o alvo reage pelo lado (hurt_l/hurt_r/hurt_back/stagger); "hit stop".
//  B) finalizações: para cada arma (espada, adaga, machado, martelo, lança, pistola, fuzil, mãos nuas) a coreografia vem da
//     categoria certa (lg_/sk_/hv_/bl_/sp_/ps_/rf_/ua_), quem executa e a vítima tocam as animações próprias (gk_*, gkv_*),
//     há "hit stop", e no fim a vítima está morta (Matar) ou sem cabeça (Decapitar).
// Prints: s-glory-<arma>.png (no meio da execução, câmera cinematográfica)
import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep, req } from './v5r_lib.mjs';

const CASES = [
  { w: 'tpl:espada', cat: 'lg_', choice: 'kill' }, { w: 'tpl:adaga', cat: 'sk_', choice: 'kill' }, { w: 'tpl:machado', cat: 'hv_', choice: 'decap' },
  { w: 'tpl:martelo', cat: 'bl_', choice: 'kill' }, { w: 'tpl:lanca', cat: 'sp_', choice: 'kill' }, { w: 'tpl:pistola', cat: 'ps_', choice: 'kill' },
  { w: 'tpl:fuzil', cat: 'rf_', choice: 'kill' }, { w: null, cat: 'ua_', choice: 'kill' }, { w: 'tpl:katana', cat: 'lg_', choice: 'decap' },
];

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  await req(page, 'room.settings', { changes: { 'gore.glory': true, 'gore.gloryWho': 'all', 'gore.gloryCam': true } });
  const tokens = [{ name: 'Golpeador', kind: 'doll', at: [-4, 0, 3], facing: 0, hp: 30 }, { name: 'Saco', kind: 'doll', at: [-2.8, 0, 3], facing: 0, hp: 900 }];
  CASES.forEach((c, i) => { const x = -5 + (i % 5) * 2.6, z = i < 5 ? -2 : 0.6; tokens.push({ name: 'A' + i, kind: 'doll', at: [x, 0, z], facing: 0, hp: 30 }, { name: 'V' + i, kind: 'doll', at: [x + 1.15, 0, z], facing: Math.PI, hp: 6 }); });
  const S = await arena(page, { tokens });
  const I = S.ids;
  await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(I.Golpeador)}, 'tpl:espada');
    ${CASES.map((c, i) => (c.w ? `await app.arms.equip(${JSON.stringify(I['A' + i])}, ${JSON.stringify(c.w)});` : '')).join('\n')}
    window.__qaGlory = []; const h = app.fxHandlers.get('gore.glory'); app.registerFx('gore.glory', (fx, m) => { window.__qaGlory.push({ v: fx.v, variant: fx.variant, choice: fx.choice }); return h(fx, m); }); return 1;`);
  await sleep(3500);
  // ------------------------------------------------------------ A) golpe comum com espada: animação da arma, reação pelo lado, hit stop
  out.normal = await ev(page, `
    const app = window.vtt, a = app.scenes.view(${JSON.stringify(I.Golpeador)}), t = app.scenes.view(${JSON.stringify(I.Saco)});
    const seen = { a: new Set(), t: new Set(), hs: 0 };
    let run = true; const loop = () => { seen.a.add(a.custom?.controller?.curAnim); seen.t.add(t.custom?.controller?.curAnim); if (t._hitStop > performance.now() || a._hitStop > performance.now()) seen.hs++; if (run) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    await app.arms.attackTarget(a.e.id, t.e.id, { style: 'slash', formula: '2', visibleRoll: false, approach: false });
    await new Promise(r => setTimeout(r, 900));
    // golpe vindo das costas do alvo
    await app.store.updateEntity(t.e.id, { facing: 0 }); await new Promise(r => setTimeout(r, 300));
    await app.arms.attackTarget(a.e.id, t.e.id, { style: 'thrust', formula: '2', visibleRoll: false, approach: false });
    await new Promise(r => setTimeout(r, 900)); run = false;
    return { a: [...seen.a].filter(Boolean), t: [...seen.t].filter(Boolean), hs: seen.hs };`, 30000);
  // ------------------------------------------------------------ B) finalizações por arma
  out.cases = [];
  for (let i = 0; i < CASES.length; i++) {
    const c = CASES[i], A = I['A' + i], V = I['V' + i];
    const r = await ev(page, `
      const app = window.vtt, st = app.store, a = st.entity(${JSON.stringify(A)}), v = st.entity(${JSON.stringify(V)});
      const g = await app.glory.check(a, v, 999);
      if (!g) return { err: 'sem escolha' };
      await new Promise(r => setTimeout(r, 300));
      await app.glory.choose(v.id, ${JSON.stringify(c.choice)});
      const av = app.scenes.view(a.id), vv = app.scenes.view(v.id), seen = { a: new Set(), v: new Set(), hs: 0 };
      let run = true; const loop = () => { seen.a.add(av.custom?.controller?.curAnim); seen.v.add(vv.custom?.controller?.curAnim); if (vv._hitStop > performance.now()) seen.hs++; if (run) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
      window.__qaSeen = seen; window.__qaRun = () => { run = false; };
      return { ok: true };`, 30000);
    await sleep(1150);
    await page.screenshot({ path: `${outDir}/s-glory-${(c.w || 'maos').replace('tpl:', '')}${c.choice === 'decap' ? '-decap' : ''}.png` });
    await sleep(3600);
    const res = await ev(page, `window.__qaRun?.(); const s = window.__qaSeen || { a: new Set(), v: new Set() }; const st = window.vtt.store, v = st.entity(${JSON.stringify(V)});
      const fx = (window.__qaGlory || []).filter(x => x.v === v.id).pop();
      return { variant: fx?.variant || null, a: [...s.a].filter(Boolean), v: [...s.v].filter(Boolean), hs: s.hs, pose: v.pose || null, glory: !!v.glory, head: !!(v.limbs?.head || (typeof v.limbs === 'string' && v.limbs.includes('h'))) };`);
    out.cases.push({ w: c.w, choice: c.choice, ...r, ...res });
    await ev(page, `const app = window.vtt; app.cameras.stopRail?.(); app.cameras.setMode('orbit'); return 1;`);
    await sleep(1500);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  const N = out.normal;
  out.checks = {
    normalAnim: N.a.includes('atk_sword'),
    normalReact: N.t.some(n => /^(hurt_l|hurt_r|hurt_back|stagger|hurt)$/.test(n)) && N.t.includes('hurt_back'),
    normalHitStop: N.hs > 0,
    cases: out.cases.every((x, i) => x.variant && x.variant.startsWith(CASES[i].cat) && x.a.some(n => /^(gk_|atk_|attack_|shoot_)/.test(n)) && x.v.some(n => /^(gkv_|hurt|stagger|death|dead)/.test(n)) && x.hs > 0 && x.pose === 'dead' && !x.glory),
    decapHead: out.cases.filter(x => x.choice === 'decap').every(x => x.head),
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
