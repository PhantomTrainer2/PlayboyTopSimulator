// V6-C (20): interação através de paredes. Parede reta em z=0; do lado de lá (z>0) cadeira, guarda-roupa, baú e uma
// garrafa; do lado de cá (z<0) a heroína da jogadora e uma cadeira de controle. Porta fechada no meio da parede.
// Confere: sem "E" através da parede; menu mostra só o aviso; servidor recusa TUDO pelo console (abrir baú/armário,
// sentar, pegar, abrir inventário do armário); do mesmo lado funciona; com a porta aberta e o token no vão, alcança;
// o mestre continua livre. Prints: v6c-reach-player.png, v6c-reach-menu.png
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  out.ids = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    await st.createEntities([
      createEntity('wall', { name: 'Parede QA', a: [-8, 0], b: [8, 0], height: 3 }),
      createEntity('door', { name: 'Porta QA', a: [3, 0], b: [4, 0], height: 2.2, state: 'closed' }),
      createEntity('prop', { name: 'Baú QA', primitive: 'chest', position: [-1.6, 0, 0.7], interact: { type: 'chest', state: 'closed', items: [{ id: 'i1', name: 'Moeda', qtd: 3 }] } }),
      createEntity('token', { name: 'Heroína', position: [0, 0, -0.75], ownerIds: [pid], facing: Math.PI / 2 }),
    ]);
    const chair = await app.spawnPrimitive('pack:chair-wood', [0.1, 0, 0.75]);
    const ward = await app.spawnPrimitive('pack:wardrobe-old', [1.3, 0, 0.75]);
    const bottle = await app.spawnPrimitive('pack:candle', [-0.6, 0, 0.6]).catch(() => null);
    const chair3 = await app.spawnPrimitive('pack:chair-wood', [5.5, 0, -1.6]);
    const chair2 = await app.spawnPrimitive('pack:chair-wood', [-3, 0, -1.6]);
    await new Promise(r => setTimeout(r, 1500));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { chest: E('Baú QA'), door: E('Porta QA'), tok: E('Heroína'), chair, ward, bottle, chair2, chair3, pid };`);
  const { chest, door, tok, chair, ward, bottle, chair2, chair3 } = out.ids;
  await P.page.waitForTimeout(1500);
  // 1) jogadora em 3ª pessoa de frente para a parede: nenhum "E"
  out.hint = await ev(P.page, `
    const app = window.vtt; const v = app.scenes.view('${tok}');
    app.interaction.select(['${tok}']); app.cameras.setMode('follow', { view: v }); app.cameras.followYaw = Math.PI; app.cameras.followPitch = 0.5;
    await new Promise(r => setTimeout(r, 1500));
    const el = document.querySelector('.tp-hint');
    return { shown: el && el.style.display !== 'none' ? el.textContent : null,
      blockedChair: app.reach.blocked(app.store.entity('${tok}'), app.store.entity('${chair}')), checkWard: app.reach.check(app.store.entity('${ward}')) };`);
  await P.page.screenshot({ path: `${outDir}/v6c-reach-player.png` });
  out.hintSame = await ev(P.page, `
    const app = window.vtt; await app.store.updateEntity('${tok}', { position: [5.5, 0, -0.9], facing: -Math.PI / 2 });
    await new Promise(r => setTimeout(r, 1200)); app.cameras.followYaw = 0;
    await new Promise(r => setTimeout(r, 800));
    const el = document.querySelector('.tp-hint'); const shown = el && el.style.display !== 'none' ? el.textContent : null;
    await app.store.updateEntity('${tok}', { position: [0, 0, -0.75], facing: Math.PI / 2 }); await new Promise(r => setTimeout(r, 600));
    return shown;`);
  // 2) menu do botão direito no guarda-roupa: só o aviso
  out.menu = await ev(P.page, `
    const app = window.vtt; const e = app.store.entity('${ward}');
    app._contextMenu({ entity: e, x: 600, y: 300, point: null });
    await new Promise(r => setTimeout(r, 300));
    const items = [...document.querySelectorAll('.ctx-menu > *')].map(x => x.textContent.trim()).filter(Boolean);
    return items;`);
  await P.page.screenshot({ path: `${outDir}/v6c-reach-menu.png` });
  await ev(P.page, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); document.body.click(); return 1;`);
  // 3) "pelo console": tudo recusado pelo servidor
  const pTry = code => ev(P.page, `
    const app = window.vtt, st = app.store, s = app.socket, sid = st.viewSceneId;
    const t = async (f) => { try { const r = await f(); return 'OK ' + JSON.stringify(r ?? '').slice(0, 60); } catch (e) { return 'ERRO ' + e.message; } };
    return (async () => { ${code} })();`);
  out.cheat = await pTry(`return {
    chest: await t(() => s.request('interact', { sceneId: sid, entityId: '${chest}', action: 'toggle' })),
    ward: await t(() => s.request('interact', { sceneId: sid, entityId: '${ward}', action: 'toggle' })),
    chestTake: await t(() => s.request('chest.take', { sceneId: sid, entityId: '${chest}', itemId: 'i1', actorId: null })),
    sit: await t(() => st.updateEntity('${tok}', { furniture: { id: '${chair}', slot: 0, mode: 'sit', h: 0.5 }, pose: 'sit' })),
    pick: ${bottle ? `await t(() => s.request('actions.pickUp', { sceneId: sid, tokenId: '${tok}', propId: '${bottle}', meta: {} }))` : "'sem garrafa'"},
    inv: await t(() => s.request('inv.move', { sceneId: sid, from: '${ward}', to: '${tok}', itemId: 'x', qty: 1, as: '${tok}' })),
    sitApi: await t(async () => { await app.actions?.sit?.('${tok}', '${chair}'); return st.entity('${tok}').pose || 'em pé'; }),
  };`);
  out.after = await ev(page, `const st = window.vtt.store; return { chest: st.entity('${chest}').interact.state, ward: st.entity('${ward}').interact.state, pose: st.entity('${tok}').pose || null, furniture: st.entity('${tok}').furniture?.id || null, bottle: ${bottle ? `!!st.entity('${bottle}')` : 'null'} };`);
  // 4) do mesmo lado funciona (cadeira de controle) — anda até ela e senta
  out.same = await pTry(`await st.updateEntity('${tok}', { position: [-3, 0, -2.4] }); await new Promise(r => setTimeout(r, 600));
    return await t(() => s.request('entity.update', { sceneId: sid, id: '${tok}', changes: { furniture: { id: '${chair2}', slot: 0, mode: 'sit', h: 0.5 }, pose: 'sit' } }));`);
  await pTry(`await st.updateEntity('${tok}', { furniture: null, pose: null, position: [3.5, 0, -0.6] }); return 1;`);
  // 5) porta: fechada bloqueia o baú do outro lado; aberta (token no vão) alcança
  out.door = await pTry(`
    const a = await t(() => s.request('interact', { sceneId: sid, entityId: '${ward}', action: 'toggle' }));
    const op = await t(() => s.request('interact', { sceneId: sid, entityId: '${door}', action: 'toggle' }));
    await st.updateEntity('${tok}', { position: [3.5, 0, 0.1] }); await new Promise(r => setTimeout(r, 500));
    const b = await t(() => s.request('interact', { sceneId: sid, entityId: '${ward}', action: 'toggle' }));
    return { closedDoor: a, openDoor: op, throughDoor: b };`);
  // 6) mestre livre
  out.gm = await ev(page, `try { await window.vtt.store.interact('${chest}', 'toggle'); return window.vtt.store.entity('${chest}').interact.state; } catch (e) { return 'ERRO ' + e.message; }`);
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 20);
  const c = out.cheat, refused = x => /^ERRO .*(parede|porta|janela)/i.test(x);
  out.pass = !out.hint.shown && /Sentar/.test(out.hintSame || '') && !!out.hint.blockedChair && !!out.hint.checkWard && out.menu.some(x => /parede/i.test(x)) && out.menu.length <= 3
    && refused(c.chest) && refused(c.ward) && refused(c.sit) && (bottle ? refused(c.pick) : true) && /^ERRO/.test(c.inv) && refused(c.chestTake)
    && out.after.chest === 'closed' && out.after.ward === 'closed' && !out.after.furniture
    && /^OK/.test(out.same) && /^OK/.test(out.door.openDoor) && /^OK/.test(out.door.throughDoor) && out.gm === 'open' && !out.errors.length;
  return out;
};
