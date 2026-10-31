// V5 pacote J — item 116: portas trancadas com chave, porta do mestre, arrombar (destrutível × indestrutível) e PV.
// Mestre + jogadora. Tudo o que a jogadora tenta "pelo console" tem que ser recusado pelo SERVIDOR.
// Prints: v5j-doors-gm.png (porta + chave no chão + janela de configuração), v5j-doors-player-menu.png (menu da jogadora),
//         v5j-doors-broken.png (porta arrombada).
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  // cenário: parede com 3 portas (A trancada com chave, B destrutível 10 PV, C indestrutível) + porta-objeto D
  out.ids = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    await st.createEntities([
      createEntity('wall', { name: 'Parede QA', a: [-8, 0], b: [8, 0], height: 3 }),
      createEntity('door', { name: 'Porta A', a: [-6, 0], b: [-5, 0], height: 2.2, state: 'closed', doorType: 'wood' }),
      createEntity('door', { name: 'Porta B', a: [-1, 0], b: [0, 0], height: 2.2, state: 'locked', doorType: 'wood', maxHp: 10 }),
      createEntity('door', { name: 'Porta C', a: [3, 0], b: [4, 0], height: 2.2, state: 'locked', doorType: 'metal', indestructible: true }),
      createEntity('prop', { name: 'Porta D', primitive: 'door:wood', params: { w: 0.95, h: 2.15, color: null, slide: 'right' }, position: [6.5, 0, 3], rotation: [0, 0, 0], collider: 'box', interact: { type: 'door', state: 'closed', doorType: 'wood' } }),
      createEntity('token', { name: 'Heroína', position: [-5.5, 0, 1.2], ownerIds: [pid] }),
      createEntity('wall', { name: 'Divisória QA', a: [-8, 0], b: [-8, 6], height: 3 }),
    ]);
    await new Promise(r => setTimeout(r, 1200));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { A: E('Porta A'), B: E('Porta B'), C: E('Porta C'), D: E('Porta D'), tok: E('Heroína'), pid };`);
  const { A, B, C, D, tok } = out.ids;
  await P.page.waitForTimeout(1500);
  const pTry = (code) => ev(P.page, `
    const app = window.vtt, st = app.store, s = app.socket;
    const t = async (f) => { try { const r = await f(); return 'OK ' + (r?.result || ''); } catch (e) { return 'ERRO ' + e.message; } };
    return (async () => { ${code} })();`);
  const doorState = id => ev(page, `const e = window.vtt.store.entity('${id}'); return e.kind === 'door' ? e.state : (e.interact.broken ? 'broken' : e.interact.locked ? 'locked' : e.interact.state);`);

  // 1) GM tranca A; jogadora não abre, nem "pelo console"
  await ev(page, `await window.vtt.store.interact('${A}', 'lock'); return 1;`);
  out.locked = await pTry(`return {
    toggle: await t(() => st.interact('${A}', 'toggle', { tokenId: '${tok}' })),
    unlock: await t(() => st.interact('${A}', 'unlock')),
    update: await t(() => st.updateEntity('${A}', { state: 'open' })),
    keyUnlock: await t(() => st.interact('${A}', 'key.unlock', { tokenId: '${tok}' })),
    forgeKey: await t(() => s.request('inv.add', { sceneId: st.viewSceneId, entityId: '${tok}', item: { kind: 'key', name: 'Chave falsa', data: { doorIds: ['${A}'] } } })),
    createKey: await t(() => s.request('door.key.create', { sceneId: st.viewSceneId, doorIds: ['${A}'], tokenId: '${tok}' })),
    gmUpdate: await t(() => st.updateEntity('${A}', { gmOnly: true })),
  };`);
  out.stateA1 = await doorState(A);

  // 2) GM cria a chave no chão ao lado da porta; jogadora pega (E/duplo clique) e abre
  out.keyCreate = await ev(page, `return await window.vtt.doorLocks.createKey(['${A}'], { name: 'Chave da cripta', position: [-5.2, 0, 1.6] });`);
  await P.page.waitForTimeout(800);
  out.pick = await ev(P.page, `
    const app = window.vtt, st = app.store;
    const k = Object.values(st.scene.entities).find(e => e.primitive === 'key:drop');
    if (!k) return 'sem chave no chão';
    const act = app.interaction.defaultActionFor(k, {});
    if (!act) return 'sem ação padrão';
    await act();
    await new Promise(r => setTimeout(r, 900));
    const inv = app.inventory.get('${tok}');
    return { items: (inv?.items || []).map(i => i.name + ':' + (i.data?.doorIds || []).join(',')), floorLeft: !!st.entity(k.id) };`);
  // menu da jogadora perto da porta trancada (com a chave) — print
  await ev(P.page, `const app = window.vtt; app._contextMenu({ entity: app.store.entity('${A}'), x: 650, y: 400, point: null }); return 1;`);
  await P.page.waitForTimeout(400);
  out.playerMenu = await ev(P.page, `return [...document.querySelectorAll('.ctx-menu .ctx-item')].map(x => x.textContent.trim());`);
  await P.page.screenshot({ path: `${outDir}/v5j-doors-player-menu.png` });
  await ev(P.page, `document.querySelector('.ctx-menu')?.remove(); return 1;`);
  out.withKey = await pTry(`return {
    open: await t(() => st.interact('${A}', 'toggle', { tokenId: '${tok}' })),
  };`);
  await sleep(500);
  out.stateA2 = await doorState(A);
  out.withKey2 = await pTry(`return {
    close: await t(() => st.interact('${A}', 'toggle', { tokenId: '${tok}' })),
    lock: await t(() => st.interact('${A}', 'key.lock', { tokenId: '${tok}' })),
  };`);
  await sleep(400);
  out.stateA3 = await doorState(A);
  out.withKey3 = await pTry(`return { unlock: await t(() => st.interact('${A}', 'key.unlock', { tokenId: '${tok}' })) };`);
  await sleep(400);
  out.stateA4 = await doorState(A);
  // 3) porta do mestre: nem com a chave
  await ev(page, `await window.vtt.store.updateEntity('${A}', { gmOnly: true }); await window.vtt.store.interact('${A}', 'lock'); return 1;`);
  await P.page.waitForTimeout(500);
  out.gmOnly = await pTry(`return {
    toggle: await t(() => st.interact('${A}', 'toggle', { tokenId: '${tok}' })),
    keyUnlock: await t(() => st.interact('${A}', 'key.unlock', { tokenId: '${tok}' })),
    picklock: await t(() => s.request('rules.unlock', { sceneId: st.viewSceneId, entityId: '${A}', tokenId: '${tok}', skipped: true })),
  };`);
  out.stateA5 = await doorState(A);
  // mestre tranca/destranca livremente
  out.gmFree = await ev(page, `const st = window.vtt.store; const r = []; await st.interact('${A}', 'unlock'); r.push(st.entity('${A}').state); await st.interact('${A}', 'toggle'); await new Promise(x => setTimeout(x, 300)); r.push(st.entity('${A}').state); await st.interact('${A}', 'lock'); r.push(st.entity('${A}').state); await st.updateEntity('${A}', { gmOnly: null }); return r;`);

  // 4) arrombar: B (10 PV) até quebrar; C indestrutível não quebra
  await ev(page, `await window.vtt.store.updateEntity('${tok}', { position: [-0.5, 0, 1.0] }); return 1;`);
  await P.page.waitForTimeout(700);
  out.forceB = [];
  for (let i = 0; i < 8; i++) {
    const r = await pTry(`return await t(() => st.interact('${B}', 'force', { tokenId: '${tok}' }));`);
    const hp = await ev(page, `const e = window.vtt.store.entity('${B}'); return [e.state, e.hp];`);
    out.forceB.push([r, ...hp]);
    if (hp[0] === 'destroyed') break;
    await sleep(1200);
  }
  out.stateB = await doorState(B);
  out.spam = await pTry(`await t(() => st.interact('${C}', 'force', { tokenId: '${tok}' })); return await t(() => st.interact('${C}', 'force', { tokenId: '${tok}' }));`); // longe de C → recusa
  await ev(page, `await window.vtt.store.updateEntity('${tok}', { position: [3.5, 0, 1.0] }); return 1;`);
  await P.page.waitForTimeout(1300); // o chute tem recarga por token (1,1 s)
  out.forceC = [];
  for (let i = 0; i < 4; i++) { out.forceC.push(await pTry(`return await t(() => st.interact('${C}', 'force', { tokenId: '${tok}' }));`)); await sleep(1200); }
  out.stateC = await doorState(C);
  out.hugeDamage = await pTry(`return await t(() => st.interact('${C}', 'damage', { amount: 99999, type: 'explosao' }));`);
  out.stateC2 = await doorState(C);
  // dano de arma de jogador tem teto por golpe (porta destrutível de 100 PV leva no máx. 40)
  await ev(page, `await window.vtt.store.updateEntity('${C}', { indestructible: null, maxHp: 100, hp: 100 }); return 1;`);
  await P.page.waitForTimeout(400);
  out.capped = await pTry(`return await t(() => st.interact('${C}', 'damage', 99999));`);
  out.hpC = await ev(page, `const e = window.vtt.store.entity('${C}'); return [e.state, e.hp];`);

  // 5) porta-objeto D: tranca, chave no inventário, abre com a chave, arromba
  await ev(page, `const st = window.vtt.store; await st.updateEntity('${tok}', { position: [6.5, 0, 4.1] }); await st.interact('${D}', 'lock'); await window.vtt.doorLocks.createKey(['${D}'], { tokenId: '${tok}', name: 'Chave do galpão' }); return 1;`);
  await P.page.waitForTimeout(800);
  out.propDoor = await pTry(`const a = await t(() => st.interact('${D}', 'toggle', { tokenId: '${tok}' })); await new Promise(r => setTimeout(r, 300)); const b = await t(() => st.interact('${D}', 'key.lock', { tokenId: '${tok}' })); return { open: a, lock: b, state: st.entity('${D}').interact };`);
  out.hpD0 = await ev(page, `return window.vtt.store.entity('${D}').interact.maxHp;`);
  await ev(page, `await window.vtt.store.updateEntity('${D}', { 'interact.maxHp': 6, 'interact.hp': 6, 'interact.hpSet': true }); return 1;`);
  out.forceD = [];
  for (let i = 0; i < 4; i++) { out.forceD.push(await pTry(`return await t(() => st.interact('${D}', 'force', { tokenId: '${tok}' }));`)); if ((await doorState(D)) === 'broken') break; await sleep(1200); }
  out.stateD = await doorState(D);
  out.keysA = await ev(page, `return (await window.vtt.doorLocks.keysOf('${A}')).map(k => k.name + ' @ ' + k.holder);`);

  // prints: mestre com a janela de configuração da porta A e a porta B arrombada
  await ev(page, `
    const app = window.vtt; app.cameras.setMode?.('orbit'); app.cameras.focusOn([-3, 0, 1]);
    await new Promise(r => setTimeout(r, 600));
    const cam = app.engine.camera; cam.position.set(-3, 5.5, 9); app.cameras.controls.target.set(-3, 0.8, 0); app.cameras.controls.update();
    await window.vtt.doorLocks.createKey(['${B}'], { name: 'Chave de teste', position: [-0.4, 0, 1.4] });
    app.doors.openConfig('${A}');
    await new Promise(r => setTimeout(r, 1200)); return 1;`);
  await page.screenshot({ path: `${outDir}/v5j-doors-gm.png` });
  await ev(P.page, `const app = window.vtt; app.cameras.focusOn([-0.5, 0, 0]); const cam = app.engine.camera; cam.position.set(-0.5, 3.2, 5); app.cameras.controls.target.set(-0.5, 1, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  await P.page.screenshot({ path: `${outDir}/v5j-doors-broken.png` });
  await P.ctx.close();

  const ok = s => String(s).startsWith('OK'), no = s => String(s).startsWith('ERRO');
  out.checks = {
    trancada_jogadora_nao_abre: out.locked.toggle === 'OK locked' && out.stateA1 === 'locked',
    console_recusado: no(out.locked.unlock) && no(out.locked.update) && no(out.locked.keyUnlock) && no(out.locked.forgeKey) && no(out.locked.createKey) && no(out.locked.gmUpdate),
    pegou_chave_do_chao: Array.isArray(out.pick?.items) && out.pick.items.some(s => s.startsWith('Chave da cripta:' + A)) && out.pick.floorLeft === false,
    menu_com_chave: out.playerMenu.some(s => /Destrancar com Chave da cripta/.test(s)),
    chave_abre: out.withKey.open === 'OK key-open' && out.stateA2 === 'open',
    chave_tranca_destranca: out.stateA3 === 'locked' && out.withKey3.unlock === 'OK key-unlock' && out.stateA4 === 'closed',
    porta_do_mestre: out.gmOnly.toggle === 'OK gmonly' && out.gmOnly.keyUnlock === 'OK gmonly' && no(out.gmOnly.picklock) && out.stateA5 === 'locked',
    mestre_livre: JSON.stringify(out.gmFree) === JSON.stringify(['closed', 'open', 'locked']),
    arromba_destrutivel: out.stateB === 'destroyed' && out.forceB.some(x => /kicked|forced/.test(x[0])),
    indestrutivel_nao_quebra: out.forceC.every(s => s === 'OK indestructible') && out.stateC === 'locked' && out.stateC2 === 'locked' && no(out.spam),
    teto_dano_jogador: out.hpC[1] === 60,
    porta_objeto: out.propDoor.open === 'OK key-open' && out.propDoor.lock === 'OK key-lock' && out.propDoor.state.locked === true && out.stateD === 'broken',
    lista_chaves: out.keysA.length === 1,
  };
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 20);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
