// V7 face6 — menu do token "Expressão do rosto…" (botão direito) com jogador não-mestre, no navegador:
// 1) a jogadora abre o menu do PRÓPRIO token, entra em "Expressão do rosto…" e escolhe "Feliz" pela interface;
//    a mudança aparece no navegador da jogadora e no do mestre;
// 2) a jogadora manda, direto pela API, trocar a expressão de um token ALHEIO (do mestre): o servidor recusa e o
//    token do mestre fica como estava.
// Pass = checks todos true e sem erro de página.
// node run.mjs http://localhost:3499 tests/v7z_face_expr.mjs out/v7z_face_expr
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const out = {};
  const ids = await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    await st.createEntities([
      createEntity('token', { name: 'Minha', position: [0, 0, 0], ownerIds: [pid] }),
      createEntity('token', { name: 'Alheia', position: [2, 0, 0] }),
    ]);
    await new Promise(r => setTimeout(r, 800));
    const ents = Object.values(st.scene.entities);
    return { pid, mine: ents.find(e => e.name === 'Minha')?.id || null, alien: ents.find(e => e.name === 'Alheia')?.id || null };`);
  if (!ids.ok) throw new Error(ids.e);
  const { mine, alien } = ids.r;
  out.ids = { mine: !!mine, alien: !!alien };
  await P.page.waitForTimeout(1500);

  // 1) jogadora: menu do próprio token -> Expressão do rosto -> Feliz
  const menu = await mainEval(P.page, `
    const app = window.vtt, st = app.store; const THREE = await import('three');
    const e = st.scene.entities['${mine}'];
    app._contextMenu({ entity: e, x: 300, y: 300, point: new THREE.Vector3(0, 0, 0) });
    await new Promise(r => setTimeout(r, 150));
    const top = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(x => x.textContent.trim());
    const sub = [...document.querySelectorAll('.ctx-menu .ctx-item')].find(x => x.textContent.includes('Expressão do rosto'));
    if (!sub) return { top, subFound: false };
    sub.click();
    await new Promise(r => setTimeout(r, 200));
    const items = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(x => x.textContent.trim());
    const happy = [...document.querySelectorAll('.ctx-menu .ctx-item')].find(x => x.textContent.includes('Feliz'));
    if (!happy) return { top, subFound: true, items, happyFound: false };
    happy.click();
    await new Promise(r => setTimeout(r, 1200));
    document.querySelector('.ctx-menu')?.remove();
    return { top, subFound: true, items, happyFound: true, playerExpr: st.scene.entities['${mine}']?.expression || null };`);
  if (!menu.ok) throw new Error(menu.e);
  out.menu = menu.r;
  await page.waitForTimeout(1500);
  const gmSeesOwn = await mainEval(page, `const st = window.vtt.store; return st.scene.entities['${mine}']?.expression || null;`);
  out.gmSeesOwn = gmSeesOwn.r;

  // 2) jogadora tenta trocar o token alheio direto pela API: o servidor deve recusar
  const refuse = await mainEval(P.page, `
    const st = window.vtt.store;
    let err = null;
    try { await st.updateEntity('${alien}', { expression: 'angry' }); } catch (e) { err = String(e.message || e); }
    await new Promise(r => setTimeout(r, 1000));
    return { err, playerView: st.scene.entities['${alien}']?.expression || null };`);
  if (!refuse.ok) throw new Error(refuse.e);
  out.refuse = refuse.r;
  const gmAlien = await mainEval(page, `return window.vtt.store.scene.entities['${alien}']?.expression || null;`);
  out.gmAlien = gmAlien.r;

  await P.page.screenshot({ path: `${outDir}/v7z_face_expr-player.png` });
  await P.ctx.close();
  out.pageErrors = msgs.filter(m => m.startsWith('[pageerror]')).slice(0, 5);
  out.checks = {
    menuTemProximo: !!menu.r.subFound,
    trocaPropria: menu.r.happyFound === true && out.gmSeesOwn === 'happy',
    servidorRecusa: out.gmAlien !== 'angry' && out.refuse.playerView !== 'angry',
    semErroDePagina: out.pageErrors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
