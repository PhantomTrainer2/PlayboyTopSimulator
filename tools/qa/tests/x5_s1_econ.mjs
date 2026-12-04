// V8 S1 — 1.3d (sem venda forçada) e 1.3e (economia unificada): ida e volta comprar → vender (aprovado pelo mestre) →
// dar (aceito pelo outro jogador) → pagar, conferindo a cada passo que a soma da FICHA == soma do TOKEN (espelho) e que
// nada duplicou. Recusas: venda recusada pelo mestre, oferta recusada, dono do destino offline.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId, steps: [] };
  const P1 = await joinAsPlayer(browser, base, roomId, 'Jogadora1', msgs);
  const P2 = await joinAsPlayer(browser, base, roomId, 'Jogador2', msgs);
  const P3 = await joinAsPlayer(browser, base, roomId, 'Jogador3', msgs);
  await P3.ctx.close(); // fica offline
  const pre = `const app = window.vtt, st = app.store, s = app.socket, inv = app.inventory; const wait = ms => new Promise(r => setTimeout(r, ms));
    const V = await import('/js/items/values.js'); const t = async f => { try { const r = await f(); return r ?? 'OK'; } catch (e) { return 'ERRO ' + e.message; } };`;
  const run = pg => async code => { const x = await mainEval(pg, pre + code); return x.ok ? x.r : { err: x.e }; };
  const gm = run(page), p1 = run(P1.page), p2 = run(P2.page);

  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js'); const { createActorData } = await import('/js/ui/sheet.js'); const { shopData } = await import('/js/build/catalog.js');
    await s.request('room.settings', { changes: { defaultSystem: 'dnd5e' } }); await wait(200);
    const users = Object.values(st.state.users).filter(u => u.role === 'player'); const byName = n => users.find(u => u.name === n).id;
    const [u1, u2, u3] = [byName('Jogadora1'), byName('Jogador2'), byName('Jogador3')];
    const base = createActorData(st.system('dnd5e'), 'personagem');
    const mkA = async (name, owner) => (await s.request('actor.create', { actor: { name, systemId: 'dnd5e', type: base.type, data: base.data, ownerIds: [owner], visibility: 'owners' } })).id;
    const [a1, a2, a3] = [await mkA('Ana', u1), await mkA('Beto', u2), await mkA('Caio', u3)];
    const r = await st.createEntities([
      createEntity('token', { name: 'Ana', actorId: a1, position: [0, 0, 0], ownerIds: [u1] }),
      createEntity('token', { name: 'Beto', actorId: a2, position: [1, 0, 0], ownerIds: [u2] }),
      createEntity('token', { name: 'Caio', actorId: a3, position: [1.2, 0, 0.8], ownerIds: [u3] }),
      createEntity('token', { name: 'Comerciante Bia', position: [-1.5, 0, 0], disposition: 'neutral', npc: { role: 'vendor' }, shop: shopData('general', 'medieval') }),
    ]);
    await wait(1000);
    const [t1, t2, t3, bia] = r.ids;
    const shop = st.entity(bia).shop; const item = shop.items.find(i => i.price > 0 && !(i.stock === 0));
    return { u1, u2, u3, a1, a2, a3, t1, t2, t3, bia, itemId: item.id, itemName: item.name, itemPrice: item.price };`);
  const { t1, t2, t3, bia, a1, a2, itemId, itemName, itemPrice } = out.setup;
  await P1.page.waitForTimeout(800);

  // soma (em pc) da ficha e do espelho do token + itens com um nome
  const snap = async (pg, tok, actor, name = null) => (await pg(`
    const a = st.actor(${JSON.stringify(actor)}); const m = a.data.moedas || {};
    const fields = (m.pc||0) + (m.pp||0)*10 + (m.pe||0)*50 + (m.po||0)*100 + (m.pl||0)*1000;
    const items = inv.get(${JSON.stringify(tok)})?.items || [];
    const mirror = V.moneyTotal(items);
    const name = ${JSON.stringify(name)};
    return { fields, mirror, sheetCount: name ? (a.data.inventario || []).filter(x => x.name === name).reduce((s, x) => s + (Number(x.qtd) || 1), 0) : 0, tokenCount: name ? items.filter(x => x.name === name).reduce((s, x) => s + (x.qty || 1), 0) : 0, moedas: m };`));
  const funds = async () => (await gm(`return (await s.request('npc.funds', { sceneId: st.viewSceneId, entityId: ${JSON.stringify(bia)} })).total;`));
  const same = x => x.fields === x.mirror;

  // 0) o mestre dá 20 po à Ana
  await gm(`await s.request('money.give', { sceneId: st.viewSceneId, tokenId: ${JSON.stringify(t1)}, amount: 2000 }); await wait(500);`);
  out.s0 = await snap(gm, t1, a1);
  out.steps.push('s0 dinheiro inicial ' + out.s0.fields);

  // 1) comprar na loja (a loja medieval cobra em po)
  const f0 = await funds();
  out.buy = await p1(`return await t(() => s.request('shop.buy', { sceneId: st.viewSceneId, entityId: ${JSON.stringify(bia)}, itemId: ${JSON.stringify(itemId)}, actorId: ${JSON.stringify(a1)}, qtd: 1 }));`);
  await P1.page.waitForTimeout(600);
  out.s1 = await snap(gm, t1, a1, itemName);
  out.f1 = await funds();

  // 2) vender o item ao NPC: pendente até o mestre aceitar (tela do mestre)
  const it = await gm(`const it = inv.get(${JSON.stringify(t1)}).items.find(i => i.name === ${JSON.stringify(itemName)}); return it ? { id: it.id, qty: it.qty } : null;`);
  out.sellRes = await p1(`return await t(() => s.request('npc.sell', { sceneId: st.viewSceneId, tokenId: ${JSON.stringify(t1)}, targetId: ${JSON.stringify(bia)}, itemId: ${JSON.stringify(it?.id)}, qty: 1 }));`);
  await page.waitForTimeout(800);
  out.modalGM = await gm(`const m = document.querySelector('.modal'); return m ? m.textContent.slice(0, 200) : null;`);
  await page.screenshot({ path: `${outDir}/x5s1-sell-request-gm.png` });
  out.s2pend = await snap(gm, t1, a1, itemName); out.f2pend = await funds();
  // recusa primeiro: nada muda
  await gm(`[...document.querySelectorAll('.modal .modal-actions button')].find(b => /Recusar/.test(b.textContent))?.click(); await wait(600);`);
  out.s2no = await snap(gm, t1, a1, itemName); out.f2no = await funds();
  // pede de novo e o mestre aceita
  await p1(`return await t(() => s.request('npc.sell', { sceneId: st.viewSceneId, tokenId: ${JSON.stringify(t1)}, targetId: ${JSON.stringify(bia)}, itemId: ${JSON.stringify(it?.id)}, qty: 1 }));`);
  await page.waitForTimeout(800);
  await gm(`[...document.querySelectorAll('.modal .modal-actions button')].find(b => /Aceitar/.test(b.textContent))?.click(); await wait(800);`);
  out.s2ok = await snap(gm, t1, a1, itemName); out.f2ok = await funds();
  out.sellToast = await p1(`return [...document.querySelectorAll('.toast')].map(x => x.textContent).slice(-3);`);

  // 3) dar item a outro jogador: oferta com aceite do destinatário. (1 po de troco: compra de novo para ter o item)
  await p1(`return await t(() => s.request('shop.buy', { sceneId: st.viewSceneId, entityId: ${JSON.stringify(bia)}, itemId: ${JSON.stringify(itemId)}, actorId: ${JSON.stringify(a1)}, qtd: 1 }));`);
  await P1.page.waitForTimeout(500);
  const it2 = await gm(`const it = inv.get(${JSON.stringify(t1)}).items.find(i => i.name === ${JSON.stringify(itemName)}); return it ? { id: it.id } : null;`);
  out.give = await p1(`return await t(async () => { const r = await inv.move(${JSON.stringify(t1)}, ${JSON.stringify(t2)}, ${JSON.stringify(it2?.id)}, 1, { as: ${JSON.stringify(t1)} }); return JSON.stringify({ pending: r?.pending, moved: r?.moved }); });`);
  await P2.page.waitForTimeout(900);
  out.offerModal = await p2(`const m = document.querySelector('.modal'); return m ? m.textContent.slice(0, 160) : null;`);
  await P2.page.screenshot({ path: `${outDir}/x5s1-offer-p2.png` });
  out.g_pend = { a: await snap(gm, t1, a1, itemName), b: await snap(gm, t2, a2, itemName) };
  // recusa
  await p2(`[...document.querySelectorAll('.modal .modal-actions button')].find(b => /Recusar/.test(b.textContent))?.click(); await wait(600);`);
  out.g_no = { a: await snap(gm, t1, a1, itemName), b: await snap(gm, t2, a2, itemName) };
  // de novo, aceita
  await p1(`return await t(() => inv.move(${JSON.stringify(t1)}, ${JSON.stringify(t2)}, ${JSON.stringify(it2?.id)}, 1, { as: ${JSON.stringify(t1)} }));`);
  await P2.page.waitForTimeout(900);
  await p2(`[...document.querySelectorAll('.modal .modal-actions button')].find(b => /Aceitar/.test(b.textContent))?.click(); await wait(900);`);
  out.g_ok = { a: await snap(gm, t1, a1, itemName), b: await snap(gm, t2, a2, itemName) };
  // dono offline
  await p1(`return await t(() => s.request('shop.buy', { sceneId: st.viewSceneId, entityId: ${JSON.stringify(bia)}, itemId: ${JSON.stringify(itemId)}, actorId: ${JSON.stringify(a1)}, qtd: 1 }));`);
  const it3 = await gm(`const it = inv.get(${JSON.stringify(t1)}).items.find(i => i.name === ${JSON.stringify(itemName)}); return it ? { id: it.id } : null;`);
  out.offline = await p1(`return await t(() => inv.move(${JSON.stringify(t1)}, ${JSON.stringify(t3)}, ${JSON.stringify(it3?.id)}, 1, { as: ${JSON.stringify(t1)} }));`);
  out.s3 = { a: await snap(gm, t1, a1, itemName), b: await snap(gm, t3, out.setup.a3, itemName) };

  // 4) entregar dinheiro continua direto (não é venda forçada) e conserva a soma
  const before = { a: await snap(gm, t1, a1), b: await snap(gm, t2, a2) };
  out.pay = await p1(`return await t(() => s.request('money.pay', { sceneId: st.viewSceneId, fromId: ${JSON.stringify(t1)}, toId: ${JSON.stringify(t2)}, amount: 150 }));`);
  const after = { a: await snap(gm, t1, a1), b: await snap(gm, t2, a2) };
  out.payCheck = { before, after };

  const price = Math.round(itemPrice * 100);
  const errs = msgs.filter(m => !/favicon|WebGL|GPU|net::ERR|Failed to load resource|Sem permiss|Longe|offline/i.test(m)).slice(0, 5);
  out.errors = errs;
  out.checks = {
    inicial_igual: same(out.s0) && out.s0.fields >= 2000,
    compra_debita_uma_vez: out.buy?.ok === true,
    compra_valor: out.s0.fields - out.s1.fields === price && same(out.s1),
    compra_item_sem_duplicar: out.s1.sheetCount === 1 && out.s1.tokenCount === 1,
    loja_recebeu: out.f1 - f0 === price,
    venda_pendente: out.sellRes?.pending === true && out.s2pend.tokenCount === 1 && out.s2pend.fields === out.s1.fields && out.f2pend === out.f1,
    mestre_viu_pedido: /vender/i.test(out.modalGM || ''),
    venda_recusada_nada_muda: out.s2no.tokenCount === 1 && out.s2no.fields === out.s1.fields && out.f2no === out.f1,
    venda_aceita: out.s2ok.tokenCount === 0 && out.s2ok.sheetCount === 0 && out.s2ok.fields > out.s1.fields && same(out.s2ok) && out.f2ok < out.f1,
    dar_exige_aceite: /pending":true/.test(out.give) && out.g_pend.a.tokenCount === 1 && out.g_pend.b.tokenCount === 0 && /dar|Aceitar|oferta|quer/i.test(out.offerModal || ''),
    dar_recusado: out.g_no.a.tokenCount === 1 && out.g_no.b.tokenCount === 0,
    dar_aceito: out.g_ok.a.tokenCount === 0 && out.g_ok.b.tokenCount === 1 && out.g_ok.b.sheetCount === 1 && same(out.g_ok.a) && same(out.g_ok.b),
    dono_offline_recusa: /offline/.test(String(out.offline)) && out.s3.b.tokenCount === 0,
    dinheiro_direto_conserva: out.pay?.ok === true && before.a.fields + before.b.fields === after.a.fields + after.b.fields && after.b.fields - before.b.fields === 150 && same(after.a) && same(after.b),
    sem_erros: errs.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
