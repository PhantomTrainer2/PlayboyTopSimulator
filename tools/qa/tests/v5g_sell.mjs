// V5 pacote G — pedidos 113 e 114: NPCs com dinheiro no inventário; a jogadora vende itens ao NPC pelo valor
// (D&D: metade do preço do livro, paga em moedas na ficha); o NPC sem dinheiro, hostil ou longe recusa; a compra
// na loja paga o caixa do vendedor; mesa moderna (Ordem) paga em R$ no inventário e a compra usa esse dinheiro.
// Prints: v5g-sell-player.png, v5g-sell-npcinv.png.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const gm = async code => { const x = await mainEval(page, `const app = window.vtt, st = app.store, s = app.socket, inv = app.inventory; const { createEntity } = await import('/js/shared/entities.js'); const wait = ms => new Promise(r => setTimeout(r, ms)); ${code}`); return x.ok ? x.r : { err: x.e }; };
  const pl = async code => { const x = await mainEval(P.page, `const app = window.vtt, st = app.store, s = app.socket, inv = app.inventory; const wait = ms => new Promise(r => setTimeout(r, ms)); ${code}`); return x.ok ? x.r : { err: x.e }; };

  // V8 (1.3d): a venda do jogador agora espera o mestre — aqui o mestre aceita sozinho (o teste x5_s1_econ cobre a tela de aceite)
  await gm(`app.socket.on('sell.request', m => { app.socket.request('shop.decide', { requestId: m.request.id, approve: true }).catch(() => { }); setTimeout(() => document.querySelectorAll('.modal-back').forEach(x => x.remove()), 50); });`);
  out.setup = await gm(`
    await s.request('room.settings', { changes: { defaultSystem: 'dnd5e' } }); await wait(200);
    const { shopData } = await import('/js/build/catalog.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const r = await st.createEntities([
      createEntity('token', { name: 'Heroína', position: [1.5, 0, 0], ownerIds: [pid], disposition: 'friendly' }),
      createEntity('token', { name: 'Comerciante Bia', position: [3, 0, 0], disposition: 'neutral', npc: { role: 'vendor' }, shop: shopData('general', 'medieval') }),
      createEntity('token', { name: 'Bandido', position: [2, 0, 1.2], disposition: 'hostile' }),
      createEntity('token', { name: 'Fazendeiro distante', position: [25, 0, 0], disposition: 'neutral' }),
    ]);
    await wait(600);
    const [tok, npc, bandit, far] = r.ids;
    await inv.add(tok, { kind: 'weapon', name: 'Espada longa', icon: '⚔️', weight: 1.5, data: { weaponId: 'tpl:espada' } });
    await inv.add(tok, { kind: 'generic', name: 'Rubi', icon: '❤️', weight: 0.01 });
    await inv.add(tok, { kind: 'drink', name: 'Cerveja', icon: '🍺', qty: 3, data: { alcohol: 0.05, volume: 350 } });
    app.cameras.focusOn?.([2, 0, 0]); await wait(800);
    const money = id => (st.entity(id).inventory?.items || []).filter(i => i.kind === 'money').map(i => i.qty + ' ' + i.data.coin).join(' ');
    return { tok, npc, bandit, far, npcMoney: money(npc), banditMoney: money(bandit), moedas: st.actor(st.entity(tok).actorId).data.moedas };`);
  const { tok, npc, bandit, far } = out.setup;
  await P.page.waitForTimeout(800);

  // a jogadora abre "Vender itens…" pelo menu do NPC
  out.menu = await pl(`
    const e = st.entity(${JSON.stringify(npc)});
    const items = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } });
    const it = items.find(x => /Vender itens/.test(x.label)); if (!it) return 'sem menu: ' + items.map(x => x.label).join('|');
    await it.action(); await wait(900);
    return { label: it.label, head: document.querySelector('.sell-win .sell-head')?.textContent, rows: [...document.querySelectorAll('.sell-win .sell-row')].map(r => r.textContent) };`);
  await P.page.screenshot({ path: `${outDir}/v5g-sell-player.png` });

  // vende a espada (15 po → paga 7 po 5 pp)
  out.funds0 = await pl(`return (await s.request('npc.funds', { sceneId: st.viewSceneId, entityId: ${JSON.stringify(npc)} })).total;`);
  out.sell = await pl(`
    const it = inv.get(${JSON.stringify(tok)}).items.find(i => i.kind === 'weapon');
    const btn = [...document.querySelectorAll('.sell-win .sell-row')].find(r => /Espada/.test(r.textContent))?.querySelector('button');
    btn.click(); await wait(1200);
    const a = st.actor(st.entity(${JSON.stringify(tok)}).actorId);
    return { moedas: a.data.moedas, mine: inv.get(${JSON.stringify(tok)}).items.map(i => i.name), head: document.querySelector('.sell-win .sell-head')?.textContent };`);
  out.funds1 = await pl(`return (await s.request('npc.funds', { sceneId: st.viewSceneId, entityId: ${JSON.stringify(npc)} })).total;`);
  out.npcInv = await gm(`return inv.get(${JSON.stringify(npc)}).items.map(i => i.name + ' x' + i.qty);`);

  // recusas: rubi caro demais, NPC hostil, NPC longe, vender o próprio dinheiro
  out.refuse = await pl(`
    const t = ${JSON.stringify(tok)}; const items = inv.get(t).items;
    const tr = async m => { try { await s.request('npc.sell', { sceneId: st.viewSceneId, tokenId: t, ...m }); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    const rubi = items.find(i => i.name === 'Rubi'), beer = items.find(i => i.name === 'Cerveja');
    return {
      caro: await tr({ targetId: ${JSON.stringify(npc)}, itemId: rubi.id }),
      hostil: await tr({ targetId: ${JSON.stringify(bandit)}, itemId: beer.id }),
      longe: await tr({ targetId: ${JSON.stringify(far)}, itemId: beer.id }),
      outroToken: await tr({ tokenId: ${JSON.stringify(npc)}, targetId: ${JSON.stringify(npc)}, itemId: beer.id }),
    };`);
  // cerveja: 4 pc × 50% = 2 pc cada → vende 2
  out.beer = await pl(`
    const t = ${JSON.stringify(tok)}; const beer = inv.get(t).items.find(i => i.name === 'Cerveja');
    const r = await s.request('npc.sell', { sceneId: st.viewSceneId, tokenId: t, targetId: ${JSON.stringify(npc)}, itemId: beer.id, qty: 2 });
    await wait(400); return { text: r.text, left: inv.get(t).items.find(i => i.name === 'Cerveja')?.qty };`);

  // compra na loja do NPC: paga da ficha, o caixa do vendedor recebe
  out.buy = await pl(`
    const e = st.entity(${JSON.stringify(npc)}); const item = e.shop.items.find(i => i.price > 0);
    const before = (await s.request('npc.funds', { sceneId: st.viewSceneId, entityId: e.id })).total;
    const a = st.actor(st.entity(${JSON.stringify(tok)}).actorId);
    const r = await s.request('shop.buy', { sceneId: st.viewSceneId, entityId: e.id, itemId: item.id, actorId: a.id, qty: 1, path: 'inventario' });
    await wait(500);
    const after = (await s.request('npc.funds', { sceneId: st.viewSceneId, entityId: e.id })).total;
    return { item: item.name, price: item.price, paid: r.paid, before, after };`);
  // mestre vê o inventário do NPC (espada + moedas)
  await gm(`await inv.open(${JSON.stringify(npc)}); await wait(600); return 1;`);
  await page.screenshot({ path: `${outDir}/v5g-sell-npcinv.png` });

  // mesa moderna (Ordem Paranormal, R$): sem campo de dinheiro → notas no inventário; a compra usa esse dinheiro
  out.modern = await gm(`
    await s.request('room.settings', { changes: { defaultSystem: 'ordem-paranormal' } }); await wait(200);
    const { shopData } = await import('/js/build/catalog.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const r = await st.createEntities([
      createEntity('token', { name: 'Agente', position: [0, 0, 4], ownerIds: [pid], disposition: 'friendly' }),
      createEntity('token', { name: 'Lojista Rui', position: [1.2, 0, 4], disposition: 'neutral', shop: shopData('general', 'modern') }),
    ]);
    await wait(500);
    await inv.add(r.ids[0], { kind: 'phone', name: 'Celular', icon: '📱', weight: 0.2 });
    // V7: a carteira sorteada do lojista vai de R$ 300 a R$ 1.500 e o celular vende por R$ 750 — fixa o caixa (teste estável)
    await s.request('npc.wallet', { sceneId: st.viewSceneId, entityId: r.ids[1], amount: 3000 }); await wait(300);
    return { tok: r.ids[0], npc: r.ids[1], npcMoney: (st.entity(r.ids[1]).inventory?.items || []).filter(i => i.kind === 'money').map(i => i.qty + ' ' + i.data.coin).join(' ') };`);
  await P.page.waitForTimeout(600);
  out.modernSell = await pl(`
    const t = ${JSON.stringify(out.modern.tok)}, n = ${JSON.stringify(out.modern.npc)};
    const cel = inv.get(t).items.find(i => i.name === 'Celular');
    const r = await s.request('npc.sell', { sceneId: st.viewSceneId, tokenId: t, targetId: n, itemId: cel.id });
    await wait(500);
    const money = () => inv.get(t).items.filter(i => i.kind === 'money').reduce((s, i) => s + i.qty, 0);
    const got = money();
    const e = st.entity(n); const lant = e.shop.items.find(i => /Lanterna/.test(i.name));
    const b = await s.request('shop.buy', { sceneId: st.viewSceneId, entityId: n, itemId: lant.id, actorId: st.entity(t).actorId, qty: 1, path: 'inventario' });
    await wait(500);
    return { text: r.text, where: r.where, got, paid: b.paid, unit: b.unit, after: money(), wallet: app.economy.walletText(st.actor(st.entity(t).actorId)) };`);
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  const err = x => String(x).startsWith('ERRO');
  out.checks = {
    npc_com_dinheiro: !!out.setup.npcMoney && !!out.setup.banditMoney,
    menu_vender: !!out.menu?.label && out.menu.rows?.some(r => /Espada/.test(r) && /7 po 5 pp/.test(r)),
    vendeu_espada: out.sell.moedas?.po === (out.setup.moedas?.po || 0) + 7 && out.sell.moedas?.pp === (out.setup.moedas?.pp || 0) + 5 && !out.sell.mine.includes('Espada longa'),
    npc_pagou: Math.round(out.funds0 - out.funds1) === 750 && out.npcInv.some(x => /Espada longa/.test(x)),
    recusas: Object.values(out.refuse).every(err),
    cerveja: /aguardando/.test(out.beer.text) && out.beer.left === 1, // V8: a venda fica pendente e o mestre (auto-aceite do teste) conclui
    compra_paga_caixa: out.buy.paid > 0 && Math.round(out.buy.after - out.buy.before) === Math.round(out.buy.paid * 100),
    moderno: out.modernSell.got > 0 && out.modernSell.paid > 0 && out.modernSell.after === out.modernSell.got - out.modernSell.paid,
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
