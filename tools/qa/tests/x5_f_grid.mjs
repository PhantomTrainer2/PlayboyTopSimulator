// V8 F (3.3b) — Grade inteligente: 0,05 parada; opacidade da cena sob o cursor e ao redor de token selecionado; cheia em combate e
// ao construir; desligável pelo mestre (Ajustes); jogador (cliente) também; sem programa de shader novo; contrato app.smartGrid.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = {}, checks = [];
  const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); };
  const P = await joinAsPlayer(browser, base, roomId, 'Espiã', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms));
    const gu = () => app.scenes.gridMat.uniforms;
    const snap = () => { const u = gu(), g = app.smartGrid; return { base: +g.base.toFixed(4), boost: g.boost, enabled: g.enabled, op: +u.opacity.value.toFixed(5), uBase: +u.uBase.value.toFixed(4), n: u.uFocusN.value, focus: g.focus.map(f => ({ x: +f.x.toFixed(2), z: +f.z.toFixed(2), r: +f.r.toFixed(2) })), lk: app.environment?.lightK ?? 1 }; };`;
  const gm = (code, t) => ev(page, PRE + code, t);
  const pl = (code, t) => ev(P.page, PRE + code, t);

  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    await st.createEntities([
      createEntity('token', { name: 'Espiã', position: [3, 0, 2], ownerIds: [pid] }),
      createEntity('token', { name: 'Outro', position: [-6, 0, -5], ownerIds: [pid] }),
    ]);
    await wait(2000);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { a: E('Espiã'), b: E('Outro'), op: st.scene.grid.opacity, smart: st.scene.grid.smart };`);
  const I = out.setup;
  out.contract = await gm(`const g = app.smartGrid; return { has: !!g, keys: g && Object.keys(g).sort(), focusIsArray: Array.isArray(g?.focus), uniforms: !!gu().uFocus && !!gu().uBase && gu().uFocusN !== undefined };`);
  ck('contrato app.smartGrid {enabled, base, boost, focus[]} + uniforms do GridShader', out.contract.has && out.contract.focusIsArray && out.contract.uniforms && ['base', 'boost', 'enabled', 'focus'].every(k => out.contract.keys.includes(k)), out.contract);

  // 1) parada: 0,05 (× luz do dia como antes), sem focos
  await gm(`app.interaction.clearSelection?.(); app.interaction.setTool('select'); await wait(2500); return 1;`);
  out.idle = await gm(`return snap();`);
  const lk = 0.2 + 0.8 * out.idle.lk;
  ck('grade parada: opacidade efetiva ~0,05 (× fator de luz) e nenhum foco', out.idle.op <= 0.055 * lk + 0.001 && out.idle.op >= 0.04 * lk && out.idle.n === 0 && out.idle.boost === false, out.idle);
  ck('fator base = 0,05 / opacidade da cena', Math.abs(out.idle.base - 0.05 / (I.op ?? 0.22)) < 0.01, { base: out.idle.base, sceneOp: I.op });
  await page.screenshot({ path: `${outDir}/x5f-grid-parada.png` });

  // 2) cursor: foco de ~6 m sob o ponteiro
  await page.mouse.move(600, 450); await page.waitForTimeout(150); await page.mouse.move(640, 470); await page.waitForTimeout(1500);
  out.cursor = await gm(`return snap();`);
  ck('cursor sobre o mapa: 1 foco de ~6 m', out.cursor.n === 1 && Math.abs(out.cursor.focus[0].r - 6) < 0.2, out.cursor);
  await page.screenshot({ path: `${outDir}/x5f-grid-cursor.png` });
  // parado por muito tempo o foco do cursor some
  await page.waitForTimeout(5500);
  out.cursorGone = await gm(`return snap();`);
  ck('ponteiro parado: foco do cursor some', out.cursorGone.n === 0, out.cursorGone);

  // 3) token selecionado: ~4 m ao redor
  out.sel = await gm(`app.interaction.select(['${I.a}']); await wait(1200); const r = snap(); const v = app.scenes.view('${I.a}'); r.tok = [+v.displayPos.x.toFixed(2), +v.displayPos.z.toFixed(2)]; return r;`);
  ck('token selecionado: foco de ~4 m na posição dele', out.sel.n === 1 && Math.abs(out.sel.focus[0].r - 4) < 0.2 && Math.abs(out.sel.focus[0].x - out.sel.tok[0]) < 0.1 && Math.abs(out.sel.focus[0].z - out.sel.tok[1]) < 0.1, out.sel);
  await page.screenshot({ path: `${outDir}/x5f-grid-selecionado.png` });
  out.sel2 = await gm(`app.interaction.select(['${I.a}', '${I.b}']); await wait(1000); return snap();`);
  ck('dois tokens selecionados: 2 focos', out.sel2.n === 2, out.sel2);
  await gm(`app.interaction.clearSelection?.(); await wait(800); return 1;`);

  // 4) ferramenta de construção: grade cheia
  const progs0 = await gm(`return app.engine.renderer.info.programs.length;`);
  out.build = await gm(`app.interaction.setTool('wall'); await wait(1500); const r = snap(); app.interaction.setTool('select'); return r;`);
  ck('construção (ferramenta Paredes): base 1 e opacidade da cena', out.build.boost === true && out.build.base === 1 && out.build.op >= (I.op ?? 0.22) * (0.2 + 0.8 * out.build.lk) * 0.97, out.build);
  await page.waitForTimeout(1200);
  out.passive = await gm(`app.interaction.setTool('measure'); await wait(1200); const r = snap(); app.interaction.setTool('select'); return r;`);
  ck('régua (ferramenta passiva) não conta como construção', out.passive.boost === false && out.passive.base < 0.5, out.passive);

  // 5) combate ativo: cheia (inclusive no jogador)
  await gm(`await s.request('combat.update', { changes: { active: true } }); await wait(1800); return 1;`);
  out.combat = await gm(`return snap();`);
  out.combatPl = await pl(`await wait(1000); return snap();`);
  ck('combate ativo: grade cheia (mestre e jogador)', out.combat.boost === true && out.combat.base === 1 && out.combatPl.boost === true && out.combatPl.base === 1, { gm: out.combat, pl: out.combatPl });
  await page.screenshot({ path: `${outDir}/x5f-grid-combate.png` });
  await gm(`await s.request('combat.update', { changes: { active: false } }); await wait(2500); return 1;`);
  out.after = await gm(`return snap();`);
  ck('fim do combate: volta a 0,05', out.after.boost === false && out.after.base < 0.3, out.after);

  // 6) jogador também (parada)
  out.plIdle = await pl(`await wait(1500); return snap();`);
  ck('jogador: grade parada em 0,05 (× luz)', out.plIdle.op <= 0.055 * (0.2 + 0.8 * out.plIdle.lk) + 0.001 && out.plIdle.base < 0.3, out.plIdle);

  // 7) toggle do mestre (Ajustes → Grade inteligente) e sem programa novo
  out.section = await gm(`return app.settingsSections.some(x => /Grade inteligente/.test(x.title) && x.gm);`);
  ck('seção "Grade inteligente" nos Ajustes do mestre', out.section === true, out.section);
  await gm(`await st.updateScene(st.viewSceneId, { 'grid.smart': false }); await wait(2500); return 1;`);
  out.off = await gm(`return snap();`);
  out.offPl = await pl(`await wait(800); return snap();`);
  ck('desligada: grade cheia (opacidade da cena) e sem focos, nos dois clientes', out.off.enabled === false && out.off.base === 1 && out.off.n === 0 && out.offPl.enabled === false && out.offPl.base === 1, { gm: out.off, pl: out.offPl });
  await gm(`await st.updateScene(st.viewSceneId, { 'grid.smart': true }); await wait(2500); return 1;`);
  out.on = await gm(`return snap();`);
  ck('religada: volta ao 0,05', out.on.enabled === true && out.on.base < 0.3, out.on);
  const progs1 = await gm(`return app.engine.renderer.info.programs.length;`);
  ck('alternar modos não cria programa de shader', progs1 === progs0, { progs0, progs1 });

  const errs = msgs.filter(m => /error|erro/i.test(m) && !/favicon|ResizeObserver|WebGL|GPU stall/i.test(m));
  ck('sem erros de página', errs.length === 0, errs.slice(0, 5));
  const pass = checks.every(c => c.ok);
  return { pass, checks, out, msgs: msgs.slice(0, 20) };
};
