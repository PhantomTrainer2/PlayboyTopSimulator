// V5-R (84/83 desempenho): luta longa — 60 golpes de espada com sangue no sentido do corte, na qualidade alta e na
// ultra: ms por quadro (p50/p95/máx) antes × durante × depois, programas de shader (nenhum novo depois do 1º golpe),
// decalques na camada (teto de 1400 com fusão das manchas antigas) e mortes com ragdoll no meio.
// Uso: node run.mjs <base> tests/v5r_perf.mjs out/v5r   (Q=high|ultra; padrão: as duas)
import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep, decals } from './v5r_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const S = await arena(page, {
    table: [1.6, 0, -2.4],
    tokens: [{ name: 'Espadachim', kind: 'doll', at: [0, 0, 0], facing: 0, hp: 999 }, { name: 'Saco', kind: 'doll', at: [1.2, 0, 0], facing: Math.PI, hp: 99999 },
      { name: 'M1', kind: 'image', at: [-3, 0, 2], hp: 3 }, { name: 'M2', kind: 'doll', at: [3, 0, 2.5], hp: 3 }, { name: 'M3', kind: 'doll', at: [-3, 0, -2.5], hp: 3 }],
  });
  const I = S.ids;
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(I.Espadachim)}, 'tpl:espada'); window.vtt.cameras.setMode('orbit'); window.vtt.engine.camera.position.set(1, 7, 7); window.vtt.cameras.controls.target.set(0.5, 0, -0.5); window.vtt.cameras.controls.update(); return 1;`);
  await sleep(5000);
  const frames = (ms) => ev(page, `const d = []; let last = performance.now(); const t0 = last;
    await new Promise(r => { const f = () => { const n = performance.now(); d.push(n - last); last = n; if (n - t0 > ${ms}) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    d.sort((a, b) => a - b); const q = k => +d[Math.min(d.length - 1, Math.floor(d.length * k))].toFixed(1);
    return { n: d.length, p50: q(0.5), p95: q(0.95), max: +d[d.length - 1].toFixed(1) };`, ms + 20000);
  const programs = () => ev(page, `return window.vtt.engine.renderer.info.programs?.length || 0;`);
  for (const Q of (process.env.Q ? [process.env.Q] : ['high', 'ultra'])) {
    const R = {};
    await ev(page, `const app = window.vtt, Rr = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...Rr.QUALITY_PRESETS[${JSON.stringify(Q)}], preset: ${JSON.stringify(Q)} }); return 1;`);
    await sleep(4000);
    R.idle = await frames(3000);
    // 1º golpe (aquecimento: o que o pacote E/R usa já foi moldado no carregamento)
    const p0 = await programs();
    await ev(page, `await window.vtt.arms.attackTarget(${JSON.stringify(I.Espadachim)}, ${JSON.stringify(I.Saco)}, { style: 'slash', formula: '1', visibleRoll: false, approach: false }); return 1;`, 30000);
    await sleep(1500);
    R.programsFirstHit = (await programs()) - p0;
    const p1 = await programs();
    // 60 golpes alternando estilos, com o quadro medido durante a luta; 3 mortes (ragdoll) no meio
    // (a luta roda solta na página: o mainEval tem um só "canal" de resposta, duas chamadas ao mesmo tempo se misturam)
    const done = async () => { for (let i = 0; i < 200 && !(await ev(page, `return !!window.__qaFight;`)); i++) await sleep(250); };
    await ev(page, `window.__qaFight = false; (async () => { const app = window.vtt, I = ${JSON.stringify(I)}; const st = ['slash', 'overhead', 'thrust'];
      for (let i = 0; i < 60; i++) {
        app.arms.attackTarget(I.Espadachim, I.Saco, { style: st[i % 3], formula: '1', visibleRoll: false, approach: false });
        if (i === 20) app.actions.kill(I.M1, { ask: false }); if (i === 30) app.actions.kill(I.M2, { ask: false }); if (i === 40) app.actions.kill(I.M3, { ask: false });
        await new Promise(r => setTimeout(r, 330));
      } window.__qaFight = true; })(); return 1;`);
    R.fight = await frames(19000);
    await done();
    await sleep(2500);
    R.after = await frames(3000);
    R.programsDuringFight = (await programs()) - p1;
    R.decals = (await decals(page)).n;
    // A/B na mesma máquina (há outros testes rodando): mesma luta SEM sangue (quantidade 0) × COM sangue
    const fight2 = async (level) => {
      await ev(page, `await window.vtt.socket.request('destr.cfg', { sceneId: window.vtt.store.viewSceneId, changes: { 'gore.level': ${level} } }); return 1;`);
      await sleep(600);
      await ev(page, `window.__qaFight = false; (async () => { const app = window.vtt, I = ${JSON.stringify(I)}; const st = ['slash', 'overhead', 'thrust'];
        for (let i = 0; i < 24; i++) { app.arms.attackTarget(I.Espadachim, I.Saco, { style: st[i % 3], formula: '1', visibleRoll: false, approach: false }); await new Promise(r => setTimeout(r, 330)); } window.__qaFight = true; })(); return 1;`);
      const fr = await frames(7600); await done(); await sleep(1500); return fr;
    };
    R.abNoBlood = await fight2(0); R.abBlood = await fight2(1); R.abNoBlood2 = await fight2(0); R.abBlood2 = await fight2(1);
    // custo de refazer a camada inteira (1 vez por atualização da camada)
    R.rebuildMs = await ev(page, `const v = window.vtt.scenes.viewsOf('decals')[0]; const t0 = performance.now(); for (let i = 0; i < 20; i++) { v._visKey = 'x'; v._rebuild(); } return +((performance.now() - t0) / 20).toFixed(3);`);
    out[Q] = R;
  }
  // teto e fusão: injeta manchas até passar do teto (mestre) e confere que a camada não passa de 1400
  out.fill = await ev(page, `const app = window.vtt, now = Date.now(); let sent = 0;
    for (let k = 0; k < 40; k++) { const items = []; for (let i = 0; i < 40; i++) items.push([(Math.random() - 0.5) * 12, 0.01, (Math.random() - 0.5) * 8, 0.3, 0, i % 2, now - 60000, i, 0]);
      try { await app.socket.request('gore.add', { sceneId: app.store.viewSceneId, items }); sent += 40; } catch (e) { await new Promise(r => setTimeout(r, 4100)); k--; } }
    await new Promise(r => setTimeout(r, 1500));
    const L = Object.values(app.store.scene.entities).find(e => e.kind === 'decals'); const n = (L.list || []).filter(Array.isArray).length;
    const big = (L.list || []).filter(d => Array.isArray(d) && d[3] > 0.6).length;
    return { sent, n, ring: L.n, merged: big, inst: app.scenes.viewsOf('decals')[0]?.mesh?.count };`, 240000);
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  const ok = R => R && R.programsDuringFight <= 0 && R.fight.p95 < Math.max(40, R.idle.p95 * 2.5);
  out.pass = Object.keys(out).filter(k => k === 'high' || k === 'ultra').every(k => ok(out[k])) && out.fill.n <= 1400 && out.fill.sent >= 1600 && !out.pageErrors.length;
  return out;
};
