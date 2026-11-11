// V7-Z (item 44): cada tipo de arma executa a SUA coreografia (prefixo da variante), a vítima morre (Matar) ou perde a
// cabeça (Decapitar), há "hit stop" no impacto e a execução não deixa a vítima presa. Cobre: espada, adaga, machado,
// martelo, lança, pistola, fuzil, arco, cajado (magia), motosserra (decapitação) e mãos nuas.
import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep, req } from './v5r_lib.mjs';

const CASES = [
  { w: 'tpl:espada', cat: 'lg_', choice: 'kill' }, { w: 'tpl:adaga', cat: 'sk_', choice: 'kill' }, { w: 'tpl:machado', cat: 'hv_', choice: 'decap' },
  { w: 'tpl:martelo', cat: 'bl_', choice: 'kill' }, { w: 'tpl:lanca', cat: 'sp_', choice: 'kill' }, { w: 'tpl:pistola', cat: 'ps_', choice: 'kill' },
  { w: 'tpl:fuzil', cat: 'rf_', choice: 'kill' }, { w: 'tpl:arco', cat: 'bw_', choice: 'kill' }, { w: 'tpl:cajado', cat: 'mg_', choice: 'kill' }, { w: 'tpl:motosserra', cat: 'ch_', choice: 'decap' },
  { w: null, cat: 'ua_', choice: 'kill' },
];

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  await req(page, 'room.settings', { changes: { 'gore.glory': true, 'gore.gloryWho': 'all', 'gore.gloryCam': false, 'gore.gloryCooldown': 0 } });
  const tokens = [];
  CASES.forEach((c, i) => { const x = -6 + (i % 5) * 2.8, z = i < 5 ? -2 : 1.2; tokens.push({ name: 'A' + i, kind: 'doll', at: [x, 0, z], facing: 0, hp: 30 }, { name: 'V' + i, kind: 'doll', at: [x + 1.15, 0, z], facing: Math.PI, hp: 6 }); });
  const S = await arena(page, { tokens });
  const I = S.ids;
  await ev(page, `const app = window.vtt;
    ${CASES.map((c, i) => (c.w ? `await app.arms.equip(${JSON.stringify(I['A' + i])}, ${JSON.stringify(c.w)});` : '')).join('\n')}
    window.__qaGlory = []; const h = app.fxHandlers.get('gore.glory'); app.registerFx('gore.glory', (fx, m) => { window.__qaGlory.push({ v: fx.v, variant: fx.variant, choice: fx.choice }); return h(fx, m); }); return 1;`);
  await sleep(3500);
  out.cases = [];
  for (let i = 0; i < CASES.length; i++) {
    const c = CASES[i], A = I['A' + i], V = I['V' + i];
    await ev(page, `
      const app = window.vtt, st = app.store, a = st.entity(${JSON.stringify(A)}), v = st.entity(${JSON.stringify(V)});
      const g = await app.glory.check(a, v, 999);
      if (!g) return { err: 'sem escolha' };
      await new Promise(r => setTimeout(r, 300));
      await app.glory.choose(v.id, ${JSON.stringify(c.choice)});
      const av = app.scenes.view(a.id), vv = app.scenes.view(v.id), seen = { a: new Set(), v: new Set(), hs: 0 };
      let run = true; const loop = () => { seen.a.add(av.custom?.controller?.curAnim); seen.v.add(vv.custom?.controller?.curAnim); if (vv._hitStop > performance.now()) seen.hs++; if (run) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
      window.__qaSeen = seen; window.__qaRun = () => { run = false; };
      return { ok: true };`, 30000);
    await sleep(4800);
    const res = await ev(page, `window.__qaRun?.(); const s = window.__qaSeen || { a: new Set(), v: new Set() }; const st = window.vtt.store, v = st.entity(${JSON.stringify(V)});
      const fx = (window.__qaGlory || []).filter(x => x.v === v.id).pop();
      return { variant: fx?.variant || null, a: [...s.a].filter(Boolean), v: [...s.v].filter(Boolean), hs: s.hs, pose: v.pose || null, glory: !!v.glory, head: !!(v.limbs?.head || (typeof v.limbs === 'string' && v.limbs.includes('h'))) };`);
    out.cases.push({ w: c.w, choice: c.choice, ...res });
    await ev(page, `window.vtt.cameras?.setMode?.('orbit'); return 1;`);
    await sleep(1200);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.checks = {
    // cada arma usou a coreografia da SUA categoria (não a de outra)
    category: out.cases.every((x, i) => x.variant && x.variant.startsWith(CASES[i].cat)),
    // o atacante tocou uma animação de golpe/disparo própria (não só a idle)
    attackerAnim: out.cases.every(x => x.a.some(n => /^(gk_|atk_|attack_|shoot_)/.test(n))),
    victimReact: out.cases.every(x => x.v.some(n => /^(gkv_|hurt|stagger|death|dead|lie)/.test(n))),
    hitStop: out.cases.every(x => x.hs > 0),
    // Matar: morta e sem o flag de glory preso; Decapitar: cabeça arrancada
    dead: out.cases.every(x => x.pose === 'dead' && !x.glory),
    decapHead: out.cases.filter(x => x.choice === 'decap').every(x => x.head),
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
