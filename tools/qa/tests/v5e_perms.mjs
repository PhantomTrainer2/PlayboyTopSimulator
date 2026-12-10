// V5 pacote E — pedido 21: ferramentas do mestre bloqueadas para jogadores até o mestre liberar.
// Prova pelo console da jogadora que o SERVIDOR recusa (template/ping/régua/macro, além de objetos/paredes/cena).
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir; const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  out.pid = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    await st.createEntities([createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [pid] })]);
    return pid;`)).r;
  await P.page.waitForTimeout(1200);
  const state = pg => mainEval(pg, `
    const app = window.vtt, it = app.interaction;
    const r = { toolbar: [...document.querySelectorAll('.toolbar .tool')].map(b => b.title), tabs: [...document.querySelectorAll('.sidebar .tab')].filter(b => b.style.display !== 'none').map(b => b.title), toolbarVisible: app.toolbar.style.display !== 'none' };
    // V8: teclas por event.code no registro único (M=régua, ' = área (antes X), / = ping (antes P)); mantemos as chaves m/x/p do resultado
    r.keys = {}; for (const [k, code] of [['m','KeyM'],['x','Quote'],['p','Slash']]) { it.setTool('select'); window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code })); r.keys[k] = it.tool; }
    r.direct = {}; for (const t of ['wall','prop','terrain','house','destr-spray','river','measure','template','ping']) { it.setTool('select'); it.setTool(t); r.direct[t] = it.tool; }
    it.setTool('select');
    const THREE = await import('three'); app._contextMenu({ entity: null, x: 300, y: 300, point: new THREE.Vector3(1, 0, 1) }); await new Promise(r => setTimeout(r, 100));
    r.groundMenu = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(x => x.textContent.trim()); document.querySelector('.ctx-menu')?.remove();
    return r;`);
  const srv = pg => mainEval(pg, `
    const app = window.vtt, st = app.store, s = app.socket; const { createEntity } = await import('/js/shared/entities.js');
    const t = async (n, f) => { try { await f(); return [n, 'OK']; } catch (e) { return [n, 'ERRO ' + e.message]; } };
    return Object.fromEntries([
      await t('template', () => st.createEntity(createEntity('template', { position: [3, 0, 3] }))),
      await t('ping', () => s.request('ping', { sceneId: st.viewSceneId, position: [1, 0, 1] })),
      await t('ruler', () => s.request('ruler', { sceneId: st.viewSceneId, points: [[0,0,0],[1,0,1]] })),
      await t('macro', () => s.request('macro.save', { macro: { name: 'x', code: 'return 1' } })),
      await t('prop', () => st.createEntity(createEntity('prop', { primitive: 'barrel', position: [3, 0, 3] }))),
      await t('wall', () => st.createEntity(createEntity('wall', { a: [0, 0], b: [2, 0] }))),
      await t('scene', () => st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 3 })),
      await t('settings', () => s.request('room.settings', { changes: { 'playerTools.measure': true } })),
    ]);`);
  const ok = r => r === 'OK', no = r => String(r).startsWith('ERRO');
  out.p0 = (await state(P.page)).r; out.srv0 = (await srv(P.page)).r;
  await mainEval(page, `await window.vtt.socket.request('room.settings', { changes: { 'playerTools.measure': true, 'playerTools.combat': true, 'playerToolsUser.${out.pid}.template': true } }); return 1;`);
  await P.page.waitForTimeout(900);
  out.p1 = (await state(P.page)).r; out.srv1 = (await srv(P.page)).r;
  await mainEval(page, `const app = window.vtt; const i = app.sideTabs.buttons.findIndex(b => b.title === 'Ajustes'); app.sideTabs.select(i); await new Promise(r => setTimeout(r, 400)); const d = [...document.querySelectorAll('details.mod-settings')].find(x => x.querySelector('summary').textContent.includes('Ferramentas e abas')); d.open = true; d.scrollIntoView(); return !!d;`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/v5e-perms-gm.png` });
  await P.page.screenshot({ path: `${outDir}/v5e-perms-player.png` });
  await mainEval(page, `await window.vtt.socket.request('room.settings', { changes: { playersFullUI: false, playerTools: { measure: false, template: false, ping: false, library: false, combat: false, audio: false, macros: false, players: false }, playerToolsUser: null } }); return 1;`);
  await P.page.waitForTimeout(900);
  out.p2 = (await state(P.page)).r; out.srv2 = (await srv(P.page)).r;
  await mainEval(page, `await window.vtt.socket.request('room.settings', { changes: { playersFullUI: true } }); return 1;`);
  await P.page.waitForTimeout(900);
  out.p3 = (await state(P.page)).r; out.srv3 = (await srv(P.page)).r;
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  const gmOnlyBlocked = r => ['wall', 'prop', 'terrain', 'house', 'destr-spray', 'river'].every(k => r.direct[k] === 'select');
  const srvGM = s => no(s.prop) && no(s.wall) && no(s.scene) && no(s.settings);
  out.checks = {
    padrao_sem_barra: !out.p0.toolbarVisible && out.p0.keys.m === 'select' && out.p0.keys.x === 'select' && gmOnlyBlocked(out.p0),
    padrao_servidor: no(out.srv0.template) && ok(out.srv0.ping) && no(out.srv0.ruler) && no(out.srv0.macro) && srvGM(out.srv0),
    liberado: out.p1.keys.m === 'measure' && out.p1.keys.x === 'template' && out.p1.tabs.includes('Combate') && !out.p1.tabs.includes('Macros') && gmOnlyBlocked(out.p1),
    liberado_servidor: ok(out.srv1.template) && ok(out.srv1.ruler) && no(out.srv1.macro) && srvGM(out.srv1),
    // V7-Q: o token da jogadora ganha a ficha automática (pacote G, V5) → o chão oferece "Novo personagem 2D aqui"
    // (criar o próprio personagem não é ferramenta do mestre); bloqueado = sem Ping/ferramentas no menu do chão
    bloqueado: out.p2.keys.p === 'select' && !out.p2.groundMenu.some(t => /Ping|Régua|Área/.test(t)) && no(out.srv2.ping) && srvGM(out.srv2),
    tudo: out.p3.tabs.includes('Macros') && ok(out.srv3.macro) && gmOnlyBlocked(out.p3) && srvGM(out.srv3),
    sem_erros: out.errors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
