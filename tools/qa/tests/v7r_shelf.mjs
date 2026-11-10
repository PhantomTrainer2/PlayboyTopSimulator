// V7 pacote R — item 27: tirar produtos das prateleiras do mercado (nome, ícone, peso, preço, formato 3D) para o
// inventário; o que sai sem pagar fica marcado; paga no caixa; devolve; o mestre considera furto e repõe; longe não pega.
// Também confere um supermercado gerado de verdade (gôndolas com produtos).
// Prints: v7r-shelf-window.png (janela da gôndola), v7r-shelf-inv.png (mochila com 🧾).
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Ana', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket, inv = app.inventory; const wait = ms => new Promise(r => setTimeout(r, ms));`;
  const gm = async code => { const x = await mainEval(page, `${pre} const { createEntity } = await import('/js/shared/entities.js'); ${code}`); return x.ok ? x.r : { err: x.e }; };
  const pl = async code => { const x = await mainEval(P.page, `${pre} ${code}`); return x.ok ? x.r : { err: x.e }; };
  const J = JSON.stringify;

  out.setup = await gm(`
    const { shopData } = await import('/js/build/catalog.js');
    const ana = Object.values(st.state.users).find(u => u.name === 'Ana').id;
    const r = await st.createEntities([
      createEntity('token', { name: 'Ana', position: [0, 0, 0], ownerIds: [ana], disposition: 'friendly' }),
      createEntity('prop', { name: 'Gôndola de bebidas', primitive: 'pack:grocery-shelf', position: [1.4, 0, 0], params: { group: 'drinks' } }),
      createEntity('prop', { name: 'Caixa', primitive: 'pack:checkout-counter', position: [0, 0, 3.2], interact: { type: 'shop', state: 'closed', shop: shopData('general', 'modern') } }),
      createEntity('prop', { name: 'Gôndola longe', primitive: 'pack:grocery-shelf', position: [14, 0, 0], params: { group: 'snacks' } }),
    ]);
    await wait(800);
    const [tok, shelf, caixa, far] = r.ids;
    await s.request('money.give', { sceneId: st.viewSceneId, tokenId: tok, amount: 60 }); await wait(400);
    app.cameras.focusOn?.([1, 0, 1]);
    return { tok, shelf, caixa, far, money0: app.economy.walletText(st.actor(st.entity(tok).actorId), st.entity(tok)) };`);
  const { tok, shelf, caixa, far } = out.setup;
  await P.page.waitForTimeout(700);

  // a jogadora abre a gôndola pelo menu e pega 2 latas pelo botão
  out.take = await pl(`
    const e = st.entity(${J(shelf)});
    const menu = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } });
    const it = menu.find(x => /Pegar produtos/.test(x.label)); if (!it) return 'sem menu';
    it.action(); await wait(500);
    const rows = [...document.querySelectorAll('.shelf-win .shelf-row')];
    const row = rows.find(r => /Koka-Lola \\(lata\\)/.test(r.textContent));
    row.querySelector('button.primary').click(); await wait(600);
    row.querySelector('button.primary').click(); await wait(700);
    const items = inv.get(${J(tok)}).items.filter(i => i.data?.preset);
    const a = st.actor(st.entity(${J(tok)}).actorId);
    return { rows: rows.length, items: items.map(i => ({ name: i.name, qty: i.qty, icon: i.icon, w: i.weight, unpaid: !!i.data.unpaid, prop: i.data.prop?.primitive })), ficha: (a.data.inventario || []).filter(r => /Koka/.test(r.name)).map(r => r.name + ' x' + r.qtd), taken: e.shelf?.taken };`);
  await P.page.screenshot({ path: `${outDir}/v7r-shelf-window.png` });
  out.gmChat = await gm(`await wait(300); return st.state.chat.slice(-6).map(m => m.text).filter(t => /🛒/.test(t));`);
  out.inv = await pl(`await inv.open(${J(tok)}); await wait(600); return [...document.querySelectorAll('.inv-slot .inv-tag')].map(t => t.textContent);`);
  await P.page.screenshot({ path: `${outDir}/v7r-shelf-inv.png` });

  // paga no caixa (a 3,2 m)
  out.pay = await pl(`
    const caixa = st.entity(${J(caixa)});
    const menu = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: caixa }) || []; } catch { return []; } });
    const m = menu.find(x => /Pagar a cesta/.test(x.label));
    const before = inv.get(${J(tok)}).items.filter(i => i.kind === 'money').reduce((s, i) => s + i.qty, 0);
    const r = await s.request('shelf.pay', { sceneId: st.viewSceneId, tokenId: ${J(tok)} }); await wait(600);
    const after = inv.get(${J(tok)}).items.filter(i => i.kind === 'money').reduce((s, i) => s + i.qty, 0);
    return { menu: m?.label || null, total: r.total, before, after, still: inv.get(${J(tok)}).items.filter(i => i.data?.unpaid).length };`);

  // pega mais uma: o mestre considera furto; outra: devolve (estoque volta)
  out.steal = await pl(`await s.request('shelf.take', { sceneId: st.viewSceneId, shelfId: ${J(shelf)}, productId: 'redboi', qty: 1, tokenId: ${J(tok)} }); await wait(400); return inv.get(${J(tok)}).items.filter(i => i.data?.unpaid).map(i => i.name);`);
  out.stealGM = await gm(`
    const e = st.entity(${J(tok)});
    const menu = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } }).map(x => x.label).filter(l => /furto|Cobrar/.test(l));
    await s.request('shelf.unpaid', { sceneId: st.viewSceneId, tokenId: ${J(tok)}, mode: 'steal' }); await wait(500);
    return { menu, unpaid: st.entity(${J(tok)}).inventory.items.filter(i => i.data?.unpaid).length, has: st.entity(${J(tok)}).inventory.items.some(i => /Red Boi/.test(i.name)) };`);
  out.ret = await pl(`
    await s.request('shelf.take', { sceneId: st.viewSceneId, shelfId: ${J(shelf)}, productId: 'agua-500', qty: 3, tokenId: ${J(tok)} }); await wait(400);
    const t0 = st.entity(${J(shelf)}).shelf.taken['agua-500'];
    await s.request('shelf.unpaid', { sceneId: st.viewSceneId, tokenId: ${J(tok)}, mode: 'return' }); await wait(500);
    return { t0, t1: st.entity(${J(shelf)}).shelf.taken['agua-500'], left: inv.get(${J(tok)}).items.filter(i => /Cristalzinha/.test(i.name)).length };`);
  out.refuse = await pl(`
    const tr = async m => { try { await s.request('shelf.take', { sceneId: st.viewSceneId, tokenId: ${J(tok)}, qty: 1, ...m }); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    return { longe: await tr({ shelfId: ${J(far)}, productId: 'dorinhos' }), outro: await tr({ shelfId: ${J(shelf)}, productId: 'dorflexo' }), furtoJogador: await s.request('shelf.take', { sceneId: st.viewSceneId, shelfId: ${J(shelf)}, productId: 'pepsei-lata', qty: 1, tokenId: ${J(tok)} }).then(() => s.request('shelf.unpaid', { sceneId: st.viewSceneId, tokenId: ${J(tok)}, mode: 'steal' })).then(() => 'OK', e => 'ERRO ' + e.message) };`);

  // supermercado gerado: as gôndolas têm produtos de verdade
  out.market = await gm(`
    const E = await import('/js/build/establishments.js'); const PR = await import('/js/places/products.js');
    const m = E.generateEstablishment('market-big', { seed: 'v7r', style: 'modern', size: 'medium' });
    const shelves = m.entities.filter(e => PR.SHELF_PRIMS.has(e.primitive));
    return { shelves: shelves.length, withProducts: shelves.filter(e => PR.shelfProductIds(e).length > 0).length, sample: PR.shelfProductIds(shelves[0] || {}).slice(0, 5) };`);
  await P.ctx.close();

  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m) && !/favicon|WebGL|GPU/i.test(m)).slice(0, 25);
  const k = out.take.items?.find(i => /Koka/.test(i.name));
  out.checks = {
    janela: out.take.rows >= 5,
    pegou: !!k && k.qty === 2 && k.unpaid && k.icon && k.w > 0 && k.prop === 'pack:product' && out.take.ficha?.length === 1 && out.take.taken?.['koka-lata'] === 2,
    mestre_ve: out.gmChat.some(t => /não pago/.test(t)),
    etiqueta: out.inv.includes('🧾'),
    pagou: !!out.pay.menu && out.pay.total > 0 && out.pay.before - out.pay.after === out.pay.total && out.pay.still === 0,
    furto: out.steal.some(n => /Red Boi/.test(n)) && out.stealGM.menu.length === 2 && out.stealGM.unpaid === 0 && out.stealGM.has,
    devolveu: out.ret.t0 === 3 && out.ret.t1 === 0 && out.ret.left === 0,
    recusas: /^ERRO/.test(out.refuse.longe) && /^ERRO/.test(out.refuse.outro) && /Só o mestre/.test(out.refuse.furtoJogador),
    mercado_gerado: out.market.shelves > 0 && out.market.withProducts === out.market.shelves,
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
