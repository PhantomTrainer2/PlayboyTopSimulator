// V7 pacote R — itens 8, 9 e 10: inventário único (mochila = ficha), dinheiro do mestre que funciona na loja,
// venda, troca entre jogadoras, pegar do chão, ficha mostra os mesmos itens, mesa antiga migrada; e fichas privadas
// (a outra jogadora não recebe a ficha; o mestre libera as barras / a ficha inteira).
// Prints: v7r-inv-sheet.png (ficha + mochila da jogadora), v7r-inv-migrated.png (mesa antiga, mestre).
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const A = await joinAsPlayer(browser, base, roomId, 'Ana', msgs);
  const B = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket, inv = app.inventory; const wait = ms => new Promise(r => setTimeout(r, ms));`;
  const gm = async code => { const x = await mainEval(page, `${pre} const { createEntity } = await import('/js/shared/entities.js'); ${code}`); return x.ok ? x.r : { err: x.e }; };
  const pa = async code => { const x = await mainEval(A.page, `${pre} ${code}`); return x.ok ? x.r : { err: x.e }; };
  const pb = async code => { const x = await mainEval(B.page, `${pre} ${code}`); return x.ok ? x.r : { err: x.e }; };

  // V8 (1.3d): a venda ao NPC espera o mestre e dar item a outra jogadora espera o aceite dela — o teste aceita sozinho (x5_s1_econ cobre as telas)
  await gm(`app.socket.on('sell.request', m => { app.socket.request('shop.decide', { requestId: m.request.id, approve: true }).catch(() => { }); });`);
  await pb(`app.socket.on('inv.offer', m => { app.socket.request('inv.accept', { offerId: m.offer.id, accept: true }).catch(() => { }); });`);
  out.setup = await gm(`
    await s.request('room.settings', { changes: { defaultSystem: 'dnd5e', 'economy.currency': 'auto' } }); await wait(200);
    const { shopData } = await import('/js/build/catalog.js');
    const users = Object.values(st.state.users);
    const ana = users.find(u => u.name === 'Ana').id, bia = users.find(u => u.name === 'Bia').id;
    const r = await st.createEntities([
      createEntity('token', { name: 'Ana', position: [0, 0, 0], ownerIds: [ana], disposition: 'friendly' }),
      createEntity('token', { name: 'Bia', position: [1.4, 0, 0], ownerIds: [bia], disposition: 'friendly' }),
      createEntity('token', { name: 'Lojista', position: [2.6, 0, 0], disposition: 'neutral', npc: { role: 'vendor' }, shop: shopData('general', 'medieval') }),
    ]);
    await wait(900);
    const [ta, tb, shop] = r.ids;
    const ea = st.entity(ta), eb = st.entity(tb);
    app.cameras.focusOn?.([1, 0, 0]);
    return { ta, tb, shop, actorA: ea.actorId, actorB: eb.actorId, linkedA: ea.invMirror === ea.actorId, linkedB: eb.invMirror === eb.actorId, moedas0: st.actor(ea.actorId).data.moedas };`);
  const { ta, tb, shop, actorA, actorB } = out.setup;
  const J = JSON.stringify;
  await A.page.waitForTimeout(600);

  // 9: o mestre dá dinheiro (arrastando moedas da biblioteca = inv.add no token, e pelo menu "Dar dinheiro")
  out.give = await gm(`
    const { coinItem } = await import('/js/items/values.js');
    await inv.add(${J(ta)}, coinItem('po', 20)); await wait(400);
    const r = await s.request('money.give', { sceneId: st.viewSceneId, tokenId: ${J(ta)}, amount: 500 }); await wait(400);
    const menu = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: st.entity(${J(ta)}) }) || []; } catch { return []; } }).filter(x => /dinheiro/i.test(x.label)).map(x => x.label);
    return { moedas: st.actor(${J(actorA)}).data.moedas, text: r.text, menu };`);
  out.playerSees = await pa(`return { moedas: st.actor(${J(actorA)}).data.moedas, coins: inv.get(${J(ta)}).items.filter(i => i.kind === 'money').map(i => i.qty + ' ' + i.data.coin), wallet: app.economy.walletText(st.actor(${J(actorA)})) };`);

  // a jogadora compra na loja (paga com as moedas que o mestre deu) e vende de volta
  out.buy = await pa(`
    const e = st.entity(${J(shop)}); const item = e.shop.items.filter(i => i.price > 0 && !i.service && !i.spawn).sort((a, b) => b.price - a.price).find(i => i.price <= 20) || e.shop.items.find(i => i.price > 0 && !i.spawn);
    const po0 = st.actor(${J(actorA)}).data.moedas.po;
    const r = await s.request('shop.buy', { sceneId: st.viewSceneId, entityId: e.id, itemId: item.id, actorId: ${J(actorA)}, qtd: 1, path: 'inventario' });
    await wait(700);
    const a = st.actor(${J(actorA)});
    return { item: item.name, price: item.price, paid: r.paid, unit: r.unit, po0, moedas: a.data.moedas, inMochila: inv.get(${J(ta)}).items.some(i => i.name === item.name), inFicha: (a.data.inventario || []).some(i => i.name === item.name) };`);
  out.sell = await pa(`
    const it = inv.get(${J(ta)}).items.find(i => i.name === ${J(out.buy.item)});
    const before = JSON.stringify(st.actor(${J(actorA)}).data.moedas);
    const r = await s.request('npc.sell', { sceneId: st.viewSceneId, tokenId: ${J(ta)}, targetId: ${J(shop)}, itemId: it.id, qty: 1 });
    await wait(700);
    const a = st.actor(${J(actorA)});
    return { text: r.text, where: r.where, before, moedas: a.data.moedas, gone: !inv.get(${J(ta)}).items.some(i => i.id === it.id) && !(a.data.inventario || []).some(i => i.id === it.id) };`);

  // pegar do chão (saquinho do mestre) → mochila = ficha
  out.ground = await gm(`
    const r = await s.request('items.spawn', { sceneId: st.viewSceneId, item: { kind: 'flashlight', name: 'Lanterna tática', icon: '🔦', weight: 0.4, data: { battery: 1 } }, position: [0.6, 0, 0.6] });
    await wait(500); return r.id;`);
  out.pick = await pa(`
    const sack = st.entity(${J(out.ground)}); const it = sack.inventory.items[0];
    await inv.move(sack.id, ${J(ta)}, it.id, it.qty, { as: ${J(ta)} }); await wait(700);
    const a = st.actor(${J(actorA)});
    return { mochila: inv.get(${J(ta)}).items.map(i => i.name), ficha: (a.data.inventario || []).map(i => i.name), sackGone: !st.entity(${J(out.ground)}) };`);

  // troca entre jogadoras: item + dinheiro
  out.b0 = await pb(`return st.actor(${J(actorB)}).data.moedas;`);
  out.trade = await pa(`
    const it = inv.get(${J(ta)}).items.find(i => i.name === 'Lanterna tática');
    await inv.move(${J(ta)}, ${J(tb)}, it.id, 1, { as: ${J(ta)} }); await wait(1200);
    const r = await s.request('money.pay', { sceneId: st.viewSceneId, fromId: ${J(ta)}, toId: ${J(tb)}, amount: 300 }); await wait(600);
    return { text: r.text, poA: st.actor(${J(actorA)}).data.moedas.po };`);
  out.tradeB = await pb(`
    const a = st.actor(${J(actorB)});
    return { moedas: a.data.moedas, mochila: inv.get(${J(tb)}).items.map(i => i.name + ' x' + i.qty), ficha: (a.data.inventario || []).map(i => i.name) };`);

  // a ficha mostra os mesmos itens (tabela do inventário) + mochila aberta
  await gm(`await inv.add(${J(ta)}, { kind: 'generic', name: 'Corda de cânhamo', icon: '🪢', weight: 5 }); await inv.add(${J(ta)}, { kind: 'potion', name: 'Poção de cura', icon: '🧪', qty: 2 }); await wait(500); return 1;`);
  out.sheet = await pa(`
    app.openSheet(${J(actorA)}); await wait(900);
    const win = document.querySelector('.sheet-win') || document.body;
    const tab = [...win.querySelectorAll('.sh-tab, .sh-tabs button, [role=tab]')].find(b => /invent/i.test(b.textContent)); tab?.click(); await wait(400);
    const rows = [...win.querySelectorAll('.sh-items-table tbody tr')].map(tr => [...tr.querySelectorAll('input')].map(i => i.value).join('|') || tr.textContent);
    await inv.open(${J(ta)}); await wait(700);
    const note = document.querySelector('.inv-linknote')?.textContent || '';
    return { rows, bar: !!win.querySelector('.sh-invlink'), barText: win.querySelector('.sh-invlink')?.textContent, mochila: inv.get(${J(ta)}).items.filter(i => i.kind !== 'money').map(i => i.name), note, sheetBlock: !!document.querySelector('.inv-sheet') };`);
  await A.page.screenshot({ path: `${outDir}/v7r-inv-sheet.png` });

  // 8: a Bia não recebe a ficha da Ana; o mestre libera as barras e depois a ficha
  out.priv0 = await pb(`
    const a = st.actor(${J(actorA)});
    app.openSheet(${J(actorA)}); await wait(300);
    return { stub: !!a.stub, dataKeys: Object.keys(a.data || {}).length, win: !!document.querySelector('.sheet-win'), listed: Object.values(st.state.actors).filter(x => !x.stub).map(x => x.name), own: !st.actor(${J(actorB)}).stub };`);
  await gm(`await st.updateActor(${J(actorA)}, { barsPublic: true }); await wait(600); return 1;`);
  out.priv1 = await pb(`const a = st.actor(${J(actorA)}); return { stub: !!a.stub, pubBars: a.pubBars || null, bars: app.scenes.getBars(st.entity(${J(ta)})) };`);
  await gm(`await st.updateActor(${J(actorA)}, { visibility: 'public' }); await wait(600); return 1;`);
  out.priv2 = await pb(`const a = st.actor(${J(actorA)}); return { stub: !!a.stub, hasData: !!a.data?.atributos };`);
  await gm(`await st.updateActor(${J(actorA)}, { visibility: 'owners', barsPublic: false }); await wait(500); return 1;`);
  out.priv3 = await pb(`const a = st.actor(${J(actorA)}); return { stub: !!a.stub, pubBars: a.pubBars || null };`);

  // mesa antiga: ficha com itens + moedas e token com mochila própria (um item repetido nos dois) → migra sem perder nem duplicar
  out.export = await gm(`
    const j = await fetch('/api/rooms/' + st.state.id + '/export', { headers: { 'x-session': app.session } }).then(r => r.json());
    const sid = j.activeSceneId; const tok = j.scenes[sid].entities[${J(ta)}]; const act = j.actors[${J(actorA)}];
    delete tok.invMirror;
    tok.inventory = { slots: 12, items: [{ id: 'dup1', kind: 'potion', name: 'Poção de cura', icon: '🧪', qty: 2 }, { id: 'tk1', kind: 'generic', name: 'Mapa velho', icon: '🗺️', qty: 1 }, { id: 'm1', kind: 'money', name: 'Peças de ouro', icon: '🪙', qty: 3, data: { coin: 'po' } }] };
    act.data.inventario = [{ id: 'old1', name: 'Corda (15 m)', qtd: 1, peso: 5, formula: '' }, { id: 'dup1', name: 'Poção de cura', qtd: 2, formula: '2d4+2' }];
    act.data.moedas = { pc: 4, pp: 0, pe: 0, po: 7, pl: 0 };
    for (const sc of Object.values(j.scenes)) for (const e of Object.values(sc.entities)) if (e.kind === 'token' && e.id !== ${J(ta)}) delete sc.entities[e.id];
    const r = await fetch('/api/rooms/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: j, gmPassword: 'gm123' }) }).then(r => r.json());
    return r.id;`);
  await A.ctx.close(); await B.ctx.close();
  await page.goto(base + '/?room=' + out.export, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.join-form', { timeout: 15000 });
  await page.fill('.join-form input[type=text]', 'Mestre QA');
  await page.check('.join-form input[type=checkbox]');
  await page.fill('.join-form input[type=password]:visible', 'gm123');
  await page.click('.join-form button[type=submit]');
  await page.waitForSelector('.scene-canvas', { timeout: 60000 });
  await page.waitForTimeout(2500);
  out.migrated = await gm(`
    await s.request('time.sync', { clientTime: Date.now() }).catch(() => {}); await wait(1200);
    const t = st.entity(${J(ta)}); const a = st.actor(${J(actorA)});
    await inv.open(t.id); await wait(500);
    return { linked: t.invMirror === a.id, ficha: (a.data.inventario || []).map(i => i.name + ' x' + i.qtd + (i.formula ? ' [' + i.formula + ']' : '')), moedas: a.data.moedas, mochila: t.inventory.items.map(i => i.name + ' x' + i.qty) };`);
  await page.screenshot({ path: `${outDir}/v7r-inv-migrated.png` });

  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m) && !/favicon|WebGL|GPU|ws:\/\//i.test(m)).slice(0, 25);
  const m0 = out.setup.moedas0 || {};
  const g = out.give.moedas || {};
  const mig = out.migrated || {};
  out.checks = {
    ligado: out.setup.linkedA && out.setup.linkedB,
    mestre_deu_dinheiro: g.po === (m0.po || 0) + 25 && out.give.menu?.length >= 2,
    jogadora_ve_dinheiro: out.playerSees.moedas?.po === g.po && out.playerSees.coins?.some(c => c === `${g.po} po`),
    comprou: out.buy.paid > 0 && out.buy.inMochila && out.buy.inFicha && (out.buy.moedas.po * 100 + (out.buy.moedas.pp || 0) * 10 + (out.buy.moedas.pc || 0)) < (out.buy.po0 * 100 + (g.pp || 0) * 10 + (g.pc || 0)),
    vendeu: !!out.sell.text && out.sell.gone && JSON.stringify(out.sell.moedas) !== out.sell.before,
    pegou_do_chao: out.pick.mochila.includes('Lanterna tática') && out.pick.ficha.includes('Lanterna tática') && out.pick.sackGone,
    troca: out.tradeB.mochila.some(x => /Lanterna/.test(x)) && out.tradeB.ficha.includes('Lanterna tática') && out.trade.poA === out.sell.moedas.po - 3 && out.tradeB.moedas?.po === (out.b0?.po || 0) + 3,
    ficha_mostra: out.sheet.bar && out.sheet.mochila.length >= 2 && out.sheet.mochila.every(n => out.sheet.rows.some(r => r.includes(n))) && !out.sheet.sheetBlock && /Mesmo inventário/.test(out.sheet.note),
    ficha_privada: out.priv0.stub && out.priv0.dataKeys === 0 && !out.priv0.win && !out.priv0.listed.includes('Ana') && out.priv0.own,
    barras_publicas: out.priv1.stub && Array.isArray(out.priv1.pubBars) && out.priv1.pubBars.length > 0 && out.priv1.bars.length > 0,
    ficha_liberada: !out.priv2.stub && out.priv2.hasData && out.priv3.stub && !out.priv3.pubBars,
    migrou: mig.linked && mig.ficha?.some(x => /^Corda/.test(x)) && mig.ficha?.filter(x => /^Poção de cura/.test(x)).length === 1 && mig.ficha?.some(x => /Poção de cura x2 \[2d4\+2\]/.test(x)) && mig.ficha?.some(x => /^Mapa velho/.test(x)) && mig.moedas?.po === 10 && mig.moedas?.pc === 4,
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
