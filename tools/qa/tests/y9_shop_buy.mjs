// V9 (1.5b) — compra em loja entra no inventário (o mesmo do furto), desconta de uma vez, UI na hora.
// Matriz jogando COMO JOGADOR, pela interface (janela da loja → botão Comprar), em vários sistemas/lojas. Cada caso confere:
// ficha (actor.data.inventario) == mochila do token (espelho) sem duplicar, dinheiro, estoque, mochila e ficha ABERTAS na tela
// (atualizam na hora) e a mensagem para o jogador.
// ANTES (código do último commit): servidor antigo + cliente antigo (OLD=1 serve mods/shops.js do HEAD) — tem que FALHAR nos casos do defeito.
//   OLD=1 node run.mjs http://localhost:<servidor com shops.js antigo> tests/y9_shop_buy.mjs out/y9_shop_old
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { execFileSync } from 'node:child_process';
import { shelfProductIds } from '../../../public/js/places/products.js';
import { PRODUCTS } from '../../../public/js/places/products.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const headFile = rel => execFileSync('git', ['show', 'HEAD:' + rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const OLD = process.env.OLD === '1';
  if (OLD) { // o cliente também volta para o do último commit (nos contextos criados depois daqui)
    const body = headFile('public/js/mods/shops.js');
    const orig = browser.newContext.bind(browser);
    browser.newContext = async (o) => { const c = await orig(o); await c.route('**/js/mods/shops.js', r => r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body })); return c; };
  }
  const roomId = await joinAsGM(page, base);
  const out = { roomId, old: OLD, cases: {} };
  const P1 = await joinAsPlayer(browser, base, roomId, 'Jogadora1', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket, inv = app.inventory; const wait = ms => new Promise(r => setTimeout(r, ms));
    const V = await import('/js/items/values.js'); const t = async f => { try { const r = await f(); return r ?? 'OK'; } catch (e) { return 'ERRO ' + e.message; } };`;
  const run = pg => async code => { const x = await mainEval(pg, pre + code); return x.ok ? x.r : { err: x.e }; };
  const gm = run(page), p1 = run(P1.page);
  const u1 = await gm(`return Object.values(st.state.users).find(u => u.name === 'Jogadora1').id;`);
  await gm(`await s.request('room.settings', { changes: { defaultSystem: 'dnd5e' } }); await wait(200);`);

  // ------------------------------------------------------------------ montagem (mestre)
  const mkActor = (name, sys, owners = [u1]) => gm(`
    const { createActorData } = await import('/js/ui/sheet.js');
    const base = createActorData(st.system(${JSON.stringify(sys)}), st.system(${JSON.stringify(sys)}).defaultActorType || 'personagem');
    return (await s.request('actor.create', { actor: { name: ${JSON.stringify(name)}, systemId: ${JSON.stringify(sys)}, type: base.type, data: base.data, ownerIds: ${JSON.stringify(owners)}, visibility: 'owners' } })).id;`);
  const mkTok = (name, actorId, pos, owners = [u1]) => gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('token', { name: ${JSON.stringify(name)}, ${actorId ? `actorId: ${JSON.stringify(actorId)},` : ''} position: ${JSON.stringify(pos)}, ownerIds: ${JSON.stringify(owners)} })]);
    await wait(500); return r.ids[0];`);
  const mkVendor = (kind, style, pos, mode = 'token', items = null) => gm(`
    const { createEntity } = await import('/js/shared/entities.js'); const { shopData } = await import('/js/build/catalog.js');
    const sd = shopData(${JSON.stringify(kind)}, ${JSON.stringify(style)}); ${items ? `sd.items = ${JSON.stringify(items)};` : ''}
    const e = ${JSON.stringify(mode)} === 'token'
      ? createEntity('token', { name: 'Vendedor', position: ${JSON.stringify(pos)}, disposition: 'neutral', npc: { role: 'vendor' }, shop: sd })
      : createEntity('prop', { name: 'Balcão', primitive: 'pack:counter', position: ${JSON.stringify(pos)}, interact: { type: 'shop', shop: sd } });
    const r = await st.createEntities([e]); await wait(500); return r.ids[0];`);
  const give = (tokId, amount) => gm(`await s.request('money.give', { sceneId: st.viewSceneId, tokenId: ${JSON.stringify(tokId)}, amount: ${amount} }); await wait(400);`);
  const itemOf = (vendorId, pred) => gm(`const e = st.entity(${JSON.stringify(vendorId)}); const sh = e.kind === 'token' ? e.shop : e.interact.shop; const it = sh.items.find(${pred}); return it ? { id: it.id, name: it.name, price: it.price, stock: it.stock } : null;`);
  const STACK = 'x => x.price > 0 && x.price <= 5 && !x.service && !x.spawn && /Corda|Tocha|Ra[cç][aã]o|Cobertor|Pederneira|Vela|Gancho/i.test(x.name)';
  const ANY = 'x => x.price > 0 && !x.service && !x.spawn';
  const stockOf = (vendorId, itemId) => gm(`const e = st.entity(${JSON.stringify(vendorId)}); const sh = e.kind === 'token' ? e.shop : e.interact.shop; return sh.items.find(i => i.id === ${JSON.stringify(itemId)})?.stock ?? null;`);
  const setStock = (vendorId, itemId, n) => gm(`const e = st.entity(${JSON.stringify(vendorId)}); const base = e.kind === 'token' ? 'shop' : 'interact.shop'; const items = (e.kind === 'token' ? e.shop : e.interact.shop).items.map(i => i.id === ${JSON.stringify(itemId)} ? { ...i, stock: ${n} } : i); await st.updateEntity(e.id, { [base + '.items']: items }); await wait(300); return 1;`);

  // ------------------------------------------------------------------ jogador (interface)
  const closeAll = () => p1(`document.querySelectorAll('.window .win-btn[title="Fechar"]').forEach(b => b.click()); await wait(120); return 1;`);
  /** Abre a loja, escolhe quem compra (texto da opção; null = o que a interface escolheu sozinha) e clica no botão do item. */
  const uiBuy = (vendorId, itemName, { pick = null, btn = 0, times = 1, select = null } = {}) => p1(`
    app.interaction.select(${select ? `[${JSON.stringify(select)}]` : '[]'}); await wait(250);
    app.shops.open(${JSON.stringify(vendorId)}); await wait(450);
    const win = [...document.querySelectorAll('.window')].filter(w => w.querySelector('.chest-win')).pop();
    const sel = win.querySelector('select');
    const opts = sel ? [...sel.options].map(o => o.textContent + (o.selected ? '*' : '')) : [];
    ${pick ? `if (sel) { const o = [...sel.options].find(o => o.textContent.includes(${JSON.stringify(pick)})); if (o) { sel.value = o.value; sel.dispatchEvent(new Event('change')); await wait(300); } }` : ''}
    const w2 = [...document.querySelectorAll('.window')].filter(w => w.querySelector('.chest-win')).pop();
    const row = [...w2.querySelectorAll('.chest-item')].find(r => r.querySelector('b')?.textContent === ${JSON.stringify(itemName)});
    if (!row) return { err: 'item não está na janela', opts };
    const b = row.querySelectorAll('button')[${btn}]; if (!b || b.disabled) return { err: 'botão indisponível', opts, n: row.querySelectorAll('button').length };
    const seen = new Set([...document.querySelectorAll('.toasts .toast')].map(x => x.textContent));
    for (let i = 0; i < ${times}; i++) { b.click(); await wait(500); }
    await wait(250);
    const toasts = [...document.querySelectorAll('.toasts .toast')].map(x => x.textContent).filter(x => !seen.has(x));
    return { clicked: true, opts, toasts, nBtn: row.querySelectorAll('button').length };`);
  /** Estado: ficha, mochila (espelho), dinheiro. */
  const snap = (tokId, actorId, name) => p1(`
    const a = ${JSON.stringify(actorId)} ? st.actor(${JSON.stringify(actorId)}) : null;
    const rows = (a?.data?.inventario || []).filter(x => x && x.name === ${JSON.stringify(name)});
    const sheetQty = rows.reduce((q, x) => q + (Number(x.qtd) || 1), 0);
    const items = ${tokId ? `(inv.get(${JSON.stringify(tokId)})?.items || [])` : `(${JSON.stringify(actorId)} ? inv.get('actor:' + ${JSON.stringify(actorId)})?.items || [] : [])`};
    const tokQty = ${tokId ? `items.filter(x => x.name === ${JSON.stringify(name)}).reduce((q, x) => q + (x.qty || 1), 0)` : '0'};
    const m = a?.data?.moedas; const fields = m ? (m.pc||0) + (m.pp||0)*10 + (m.pe||0)*50 + (m.po||0)*100 + (m.pl||0)*1000 : null;
    const money = ${tokId ? 'V.moneyTotal(items)' : 'null'};
    return { sheetQty, tokQty, rows: rows.length, fields, money, nItems: items.length, tibares: a?.data?.tibares ?? null, plates: Object.values(st.scene.entities).filter(e => e.kind === 'prop' && e.food && e.name === ${JSON.stringify(name)}).length };`);
  /** Mochila e ficha ABERTAS antes de comprar: o DOM atualiza sem fechar/reabrir? */
  const openViews = (tokId, actorId) => p1(`app.openSheet(${JSON.stringify(actorId)}); inv.open(${JSON.stringify(tokId)}); await wait(700);
    [...document.querySelectorAll('.sheet-win button')].find(b => /Invent/.test(b.textContent))?.click(); await wait(300); return 1;`);
  const liveViews = name => p1(`const bag = [...document.querySelectorAll('.inv-slot.filled')].filter(c => (c.title || '').includes(${JSON.stringify(name)})).length;
    const w = document.querySelector('.sheet-win'); const sheet = w ? [...w.querySelectorAll('input')].filter(i => i.value === ${JSON.stringify(name)}).length : -1; return { bag, sheet };`);
  const wait = ms => P1.page.waitForTimeout(ms);
  const approveAsGM = () => gm(`const b = [...document.querySelectorAll('.modal .modal-actions button')].find(x => /Aprovar/.test(x.textContent)); if (!b) return 'sem modal'; b.click(); await wait(900); return 'aprovado';`);

  let x = 0; const nextX = () => (x += 7);
  const fails = [];
  const check = (cname, checks) => { out.cases[cname].checks = checks; for (const [k, v] of Object.entries(checks)) if (!v) fails.push(`${cname}:${k}`); };
  const C = (name, v) => (out.cases[name] = v);

  // ==================================================================== C1: D&D, token com ficha + vendedor NPC; mochila e ficha ABERTAS
  {
    const n = 'C1_dnd_token_ficha_npc_UI_na_hora';
    const a = await mkActor('Ana', 'dnd5e'); const tk = await mkTok('Ana', a, [nextX(), 0, 0]);
    const v = await mkVendor('general', 'medieval', [x + 1.5, 0, 0]); await give(tk, 5000);
    const it = await itemOf(v, STACK); const b0 = await snap(tk, a, it.name);
    await openViews(tk, a);
    const r = await uiBuy(v, it.name);
    await wait(350);
    const live = await liveViews(it.name); const s1 = await snap(tk, a, it.name);
    C(n, { it, r, live, b0, s1 });
    check(n, {
      entrou_ficha_e_token_sem_duplicar: s1.sheetQty === 1 && s1.tokQty === 1,
      cobrou_certo: b0.fields - s1.fields === Math.round(it.price * 100),
      mochila_aberta_atualizou: live.bag === 1,
      ficha_aberta_atualizou: live.sheet === 1,
      avisou_jogador: (r.toasts || []).some(t => /mochila/i.test(t)),
    });
    await closeAll();
  }
  // C2: loja de balcão (prop), mesma compra duas vezes → soma a quantidade (uma linha)
  {
    const n = 'C2_dnd_balcao_repetido';
    const a = await mkActor('Beto', 'dnd5e'); const tk = await mkTok('Beto', a, [nextX(), 0, 0]);
    const v = await mkVendor('general', 'medieval', [x + 1.5, 0, 0], 'prop'); await give(tk, 5000);
    const it = await itemOf(v, STACK); const b0 = await snap(tk, a, it.name);
    const r = await uiBuy(v, it.name, { times: 2 }); const s1 = await snap(tk, a, it.name);
    C(n, { it, r, b0, s1 });
    check(n, { somou_quantidade: s1.sheetQty === 2 && s1.tokQty === 2 && s1.rows === 1, cobrou_duas_vezes: b0.fields - s1.fields === 2 * Math.round(it.price * 100) });
    await closeAll();
  }
  // C3: Tormenta20 (tibares)
  {
    const n = 'C3_tormenta20_tibares';
    const a = await mkActor('Caio', 'tormenta20'); const tk = await mkTok('Caio', a, [nextX(), 0, 0]);
    const v = await mkVendor('general', 'medieval', [x + 1.5, 0, 0]); await give(tk, 5000);
    const it = await itemOf(v, STACK); const b0 = await snap(tk, a, it.name);
    const r = await uiBuy(v, it.name); const s1 = await snap(tk, a, it.name);
    C(n, { it, r, b0, s1 });
    check(n, { entrou: s1.sheetQty === 1 && s1.tokQty === 1, cobrou: (b0.tibares ?? 0) - (s1.tibares ?? 0) === it.price || s1.money < b0.money });
    await closeAll();
  }
  // C4: Ordem Paranormal COM dinheiro (notas/moedas no inventário)
  {
    const n = 'C4_ordem_com_dinheiro_no_inventario';
    const a = await mkActor('Dani', 'ordem-paranormal'); const tk = await mkTok('Dani', a, [nextX(), 0, 0]);
    const v = await mkVendor('general', 'modern', [x + 1.5, 0, 0]); await give(tk, 100000);
    const it = await itemOf(v, ANY); const b0 = await snap(tk, a, it.name);
    const r = await uiBuy(v, it.name); const s1 = await snap(tk, a, it.name);
    C(n, { it, r, b0, s1 });
    check(n, { entrou: s1.sheetQty === 1 && s1.tokQty === 1, cobrou: b0.money - s1.money === it.price });
    await closeAll();
  }
  // C5: sistema/ficha SEM dinheiro → o mestre aprova (shop.decide) → o item entra
  {
    const n = 'C5_sem_dinheiro_mestre_aprova';
    const a = await mkActor('Edu', 'ordem-paranormal'); const tk = await mkTok('Edu', a, [nextX(), 0, 0]);
    const v = await mkVendor('general', 'modern', [x + 1.5, 0, 0]);
    const it = await itemOf(v, ANY);
    const r = await uiBuy(v, it.name); await wait(500);
    const mid = await snap(tk, a, it.name);
    const ap = await approveAsGM(); await wait(600);
    const toastP = await p1(`return [...document.querySelectorAll('.toasts .toast')].map(x => x.textContent);`);
    const s1 = await snap(tk, a, it.name);
    C(n, { it, r, mid, ap, toastP, s1 });
    check(n, { pediu_ao_mestre: (r.toasts || []).some(t => /mestre/i.test(t)) && mid.sheetQty === 0, aprovado_entrou: s1.sheetQty === 1 && s1.tokQty === 1, jogador_viu_aprovacao: toastP.some(t => /aprovada/i.test(t) && /mochila/i.test(t)) });
    await closeAll();
  }
  // C6: ficha SEM token na cena, criada pelo próprio jogador
  {
    const n = 'C6_ficha_do_jogador_sem_token';
    const a = await p1(`const { createActorData } = await import('/js/ui/sheet.js'); const base = createActorData(st.system('dnd5e'), st.system('dnd5e').defaultActorType || 'personagem');
      return (await s.request('actor.create', { actor: { name: 'Fabi', systemId: 'dnd5e', type: base.type, data: base.data } })).id;`);
    await gm(`await s.request('actor.update', { id: ${JSON.stringify(a)}, changes: { 'data.moedas.po': 80 } }); await wait(400);`);
    const v = await mkVendor('general', 'medieval', [nextX() + 1.5, 0, 0], 'prop');
    const it = await itemOf(v, STACK); const b0 = await snap(null, a, it.name);
    const r = await uiBuy(v, it.name, { pick: 'Fabi' }); const s1 = await snap(null, a, it.name);
    C(n, { it, r, b0, s1 });
    check(n, { entrou_na_ficha: s1.sheetQty === 1, cobrou: b0.fields - s1.fields === Math.round(it.price * 100) });
    await closeAll();
  }
  // C7 (DEFEITO): o jogador é dono do TOKEN mas não da FICHA (o furto funciona assim, a compra recusava)
  {
    const n = 'C7_dono_do_token_nao_da_ficha';
    const a = await mkActor('Gabi', 'dnd5e', []); const tk = await mkTok('Gabi', a, [nextX(), 0, 0], [u1]);
    const v = await mkVendor('general', 'medieval', [x + 1.5, 0, 0]); await give(tk, 5000);
    const it = await itemOf(v, STACK); const b0 = await snap(tk, a, it.name);
    const r = await uiBuy(v, it.name, { select: tk }); const s1 = await snap(tk, a, it.name);
    C(n, { it, r, b0, s1 });
    check(n, { entrou: s1.tokQty === 1, cobrou: b0.money - s1.money === Math.round(it.price * 100) });
    await closeAll();
  }
  // C8 (DEFEITO): token SEM ficha (fichas automáticas desligadas) com dinheiro na mochila
  {
    const n = 'C8_token_sem_ficha';
    await gm(`await s.request('room.settings', { changes: { autoSheets: { actors: false, tokens: false } } }); await wait(250);`);
    const tk = await mkTok('Hugo', null, [nextX(), 0, 0], [u1]);
    await gm(`await s.request('room.settings', { changes: { autoSheets: { actors: true, tokens: true } } }); await wait(200);`);
    const hasActor = await gm(`return !!st.entity(${JSON.stringify(tk)}).actorId;`);
    const v = await mkVendor('general', 'modern', [x + 1.5, 0, 0]); await give(tk, 100000);
    const it = await itemOf(v, ANY); const b0 = await snap(tk, null, it.name);
    const r = await uiBuy(v, it.name, { select: tk }); const s1 = await snap(tk, null, it.name);
    C(n, { hasActor, it, r, b0, s1 });
    check(n, { token_sem_ficha_mesmo: hasActor === false, entrou_na_mochila: s1.tokQty === 1, cobrou: b0.money - s1.money === it.price });
    await closeAll();
  }
  // C9: duas fichas — o personagem selecionado (o segundo) é quem recebe
  {
    const n = 'C9_duas_fichas_o_selecionado_recebe';
    const a1 = await mkActor('Iara', 'dnd5e'), a2 = await mkActor('Jair', 'dnd5e');
    const t1 = await mkTok('Iara', a1, [nextX(), 0, 0]), t2 = await mkTok('Jair', a2, [x + 1, 0, 0]);
    const v = await mkVendor('general', 'medieval', [x + 2.5, 0, 0]); await give(t1, 5000); await give(t2, 5000);
    const it = await itemOf(v, STACK);
    const r = await uiBuy(v, it.name, { select: t2 }); const s1 = await snap(t1, a1, it.name), s2 = await snap(t2, a2, it.name);
    C(n, { it, r, s1, s2 });
    check(n, { foi_para_o_selecionado: s2.sheetQty === 1 && s2.tokQty === 1, nao_foi_para_o_outro: s1.sheetQty === 0 && s1.tokQty === 0 });
    await closeAll();
  }
  // C10 (DEFEITO): lanchonete — o prato é para LEVAR: vai para a mochila (antes só aparecia uma comida na mesa)
  {
    const n = 'C10_lanchonete_prato_vai_para_a_mochila';
    const a = await mkActor('Lia', 'ordem-paranormal'); const tk = await mkTok('Lia', a, [nextX(), 0, 0]);
    const v = await mkVendor('snacks', 'modern', [x + 1.5, 0, 0]); await give(tk, 100000);
    const it = await itemOf(v, 'x => x.spawn && x.price > 0'); const b0 = await snap(tk, a, it.name);
    const r = await uiBuy(v, it.name); const s1 = await snap(tk, a, it.name);
    C(n, { it, r, b0, s1 });
    check(n, { entrou_na_mochila: s1.sheetQty === 1 && s1.tokQty === 1, sem_prato_na_mesa: s1.plates === 0, cobrou: b0.money - s1.money === it.price, tem_opcao_na_mesa: r.nBtn === 2 });
    await closeAll();
  }
  // C11: restaurante — "Pedir" serve na mesa (por desenho); "🎒 Levar" manda para a mochila
  {
    const n = 'C11_restaurante_mesa_e_levar';
    const a = await mkActor('Maya', 'ordem-paranormal'); const tk = await mkTok('Maya', a, [nextX(), 0, 0]);
    const v = await mkVendor('restaurant', 'modern', [x + 1.5, 0, 0]); await give(tk, 100000);
    const it = await itemOf(v, 'x => x.spawn && x.price > 0'); const b0 = await snap(tk, a, it.name);
    const r1 = await uiBuy(v, it.name); await wait(300); const s1 = await snap(tk, a, it.name);
    await closeAll();
    const r2 = await uiBuy(v, it.name, { btn: 1 }); await wait(300); const s2 = await snap(tk, a, it.name);
    C(n, { it, r1, r2, b0, s1, s2 });
    check(n, { pedir_serve_na_mesa: s1.plates === 1 && s1.sheetQty === 0, avisou_mesa: (r1.toasts || []).some(t => /mesa/i.test(t)), levar_vai_para_a_mochila: s2.sheetQty === 1 && s2.tokQty === 1 && s2.plates === 1, cobrou_duas: b0.money - s2.money === 2 * it.price });
    await closeAll();
  }
  // C12: estoque — baixa exatamente a quantidade comprada
  {
    const n = 'C12_estoque';
    const a = await mkActor('Nina', 'dnd5e'); const tk = await mkTok('Nina', a, [nextX(), 0, 0]);
    const v = await mkVendor('general', 'medieval', [x + 1.5, 0, 0]); await give(tk, 5000);
    const it = await itemOf(v, STACK); await setStock(v, it.id, 3);
    const r = await uiBuy(v, it.name, { times: 2 }); const st1 = await stockOf(v, it.id); const s1 = await snap(tk, a, it.name);
    C(n, { it, r, st1, s1 });
    check(n, { estoque_3_menos_2: st1 === 1, entrou_2: s1.sheetQty === 2 && s1.tokQty === 2 });
    await closeAll();
  }
  // C13: sem dinheiro — mensagem clara; nada entra, nada sai do estoque
  {
    const n = 'C13_sem_dinheiro';
    const a = await mkActor('Otto', 'dnd5e'); const tk = await mkTok('Otto', a, [nextX(), 0, 0]);
    const v = await mkVendor('general', 'medieval', [x + 1.5, 0, 0]); await gm(`await s.request('actor.update', { id: ${JSON.stringify(a)}, changes: { 'data.moedas': { pc: 20, pp: 0, pe: 0, po: 0, pl: 0 } } }); await wait(500);`); // só 20 pc (0,2 po): não paga nada acima disso
    const it = await itemOf(v, 'x => x.price >= 5 && !x.service && !x.spawn'); await setStock(v, it.id, 5);
    const b0 = await snap(tk, a, it.name); const r = await uiBuy(v, it.name); const st1 = await stockOf(v, it.id); const s1 = await snap(tk, a, it.name);
    C(n, { it, r, st1, b0, s1 });
    check(n, { mensagem_clara: (r.toasts || []).some(t => /Dinheiro insuficiente/i.test(t)), nada_entrou: s1.sheetQty === 0 && s1.tokQty === 0, estoque_intacto: st1 === 5, dinheiro_intacto: s1.money === b0.money });
    await closeAll();
  }
  // C14 (DEFEITO): mochila CHEIA — recusa com mensagem clara, não cobra, não mexe no estoque (antes cobrava e empurrava para a ficha)
  {
    const n = 'C14_mochila_cheia_nao_cobra';
    const a = await mkActor('Paulo', 'dnd5e'); const tk = await mkTok('Paulo', a, [nextX(), 0, 0]);
    const v = await mkVendor('general', 'medieval', [x + 1.5, 0, 0]); await give(tk, 5000);
    const it = await itemOf(v, STACK); await setStock(v, it.id, 4);
    // enche: chaves (não empilham) até o último espaço, e fixa o nº de espaços = nº de itens
    await gm(`for (let i = 0; i < 14; i++) { try { await inv.add(${JSON.stringify(tk)}, { kind: 'key', name: 'Chave ' + i, qty: 1 }); } catch (e) { break; } }
      await wait(500); const n = inv.get(${JSON.stringify(tk)}).items.length; await inv.setSlots(${JSON.stringify(tk)}, n); await wait(500); return n;`);
    const full = await gm(`const i = inv.get(${JSON.stringify(tk)}); return { slots: i.slots, n: i.items.length };`);
    const b0 = await snap(tk, a, it.name); const r = await uiBuy(v, it.name); const st1 = await stockOf(v, it.id); const s1 = await snap(tk, a, it.name);
    C(n, { it, full, r, st1, b0, s1 });
    check(n, { cheia_de_verdade: full.slots === full.n, mensagem_clara: (r.toasts || []).some(t => /Sem espaço/i.test(t)), nada_entrou: s1.sheetQty === 0 && s1.tokQty === 0, nao_cobrou: s1.money === b0.money, estoque_intacto: st1 === 4 });
    await closeAll();
  }
  // C15: roupa (item de loja com `outfit`) entra na mochila e cobra
  {
    const n = 'C15_roupa';
    const a = await mkActor('Rita', 'dnd5e'); const tk = await mkTok('Rita', a, [nextX(), 0, 0]);
    const v = await mkVendor('clothes', 'medieval', [x + 1.5, 0, 0]); await give(tk, 20000);
    const it = await itemOf(v, 'x => x.outfit && x.price > 0'); const b0 = await snap(tk, a, it.name);
    const r = await uiBuy(v, it.name); const s1 = await snap(tk, a, it.name);
    C(n, { it, r, b0, s1 });
    check(n, { entrou: s1.sheetQty === 1 && s1.tokQty === 1, cobrou: b0.money - s1.money === Math.round(it.price * 100) });
    await closeAll();
  }
  // C16: pegar do móvel (storage.take) — mesmo caminho; sem espaço não tira do móvel
  {
    const n = 'C16_storage_take';
    const a = await mkActor('Sara', 'dnd5e'); const tk = await mkTok('Sara', a, [nextX(), 0, 0]);
    const box = await gm(`const { createEntity } = await import('/js/shared/entities.js');
      const e = createEntity('prop', { name: 'Armário', primitive: 'pack:wardrobe', position: [${x + 1.2}, 0, 0], interact: { type: 'storage', state: 'open' }, inventory: { slots: 8, items: [{ id: 'si1', kind: 'generic', name: 'Cobertor velho', icon: '🛏️', qty: 2 }, { id: 'si2', kind: 'generic', name: 'Vela de sebo', icon: '🕯️', qty: 1 }] } });
      const r = await st.createEntities([e]); await wait(500); return r.ids[0];`);
    const b0 = await snap(tk, a, 'Cobertor velho');
    const r = await p1(`return await t(() => s.request('storage.take', { sceneId: st.viewSceneId, entityId: ${JSON.stringify(box)}, itemId: 'si1', actorId: ${JSON.stringify(a)}, tokenId: ${JSON.stringify(tk)}, qtd: 1 }));`); await wait(500);
    const s1 = await snap(tk, a, 'Cobertor velho');
    const left = await gm(`return st.entity(${JSON.stringify(box)}).inventory.items.map(i => i.name + ':' + i.qty);`);
    // enche a mochila e tenta de novo: nada sai do móvel
    await gm(`for (let i = 0; i < 14; i++) { try { await inv.add(${JSON.stringify(tk)}, { kind: 'key', name: 'Chave ' + i, qty: 1 }); } catch (e) { break; } }
      await wait(500); const n = inv.get(${JSON.stringify(tk)}).items.length; await inv.setSlots(${JSON.stringify(tk)}, n); await wait(500);`);
    const r2 = await p1(`return await t(() => s.request('storage.take', { sceneId: st.viewSceneId, entityId: ${JSON.stringify(box)}, itemId: 'si2', actorId: ${JSON.stringify(a)}, tokenId: ${JSON.stringify(tk)}, qtd: 1 }));`); await wait(400);
    const left2 = await gm(`return st.entity(${JSON.stringify(box)}).inventory.items.map(i => i.name + ':' + i.qty);`);
    C(n, { r, left, b0, s1, r2, left2 });
    check(n, { entrou_1: s1.sheetQty === 1 && s1.tokQty === 1, saiu_do_movel: left.join() === 'Cobertor velho:1,Vela de sebo:1', cheia_recusa: /Sem espaço/.test(String(r2)), movel_intacto: left2.join() === 'Cobertor velho:1,Vela de sebo:1' });
  }

  // C17: prateleira de mercado (shelf.take → "não pago") e pagamento no caixa (shelf.pay): o mesmo inventário, sem duplicar
  {
    const n = 'C17_prateleira_e_caixa';
    const a = await mkActor('Tina', 'dnd5e'); const tk = await mkTok('Tina', a, [nextX(), 0, 0]); await give(tk, 5000);
    const pid = shelfProductIds({ primitive: 'pack:product-shelf', params: { group: 'snacks' } })[0]; const pname = PRODUCTS[pid].full;
    const sh = await gm(`const { createEntity } = await import('/js/shared/entities.js'); const r = await st.createEntities([createEntity('prop', { name: 'Prateleira', primitive: 'pack:product-shelf', params: { group: 'snacks' }, position: [${x + 1}, 0, 0] }), createEntity('prop', { name: 'Caixa', primitive: 'pack:counter', position: [${x + 1}, 0, 1.5], interact: { type: 'shop', shop: { kind: 'market', name: 'Mercado', style: 'modern', items: [] } } })]); await wait(500); return r.ids[0];`);
    const b0 = await snap(tk, a, pname);
    const r = await p1(`return await t(() => s.request('shelf.take', { sceneId: st.viewSceneId, shelfId: ${JSON.stringify(sh)}, productId: ${JSON.stringify(pid)}, qty: 2, tokenId: ${JSON.stringify(tk)} }));`); await wait(500);
    const s1 = await snap(tk, a, pname);
    const unpaid = await gm(`return inv.get(${JSON.stringify(tk)}).items.filter(i => i.data?.unpaid).length;`);
    const r2 = await p1(`return await t(() => s.request('shelf.pay', { sceneId: st.viewSceneId, tokenId: ${JSON.stringify(tk)} }));`); await wait(600);
    const s2 = await snap(tk, a, pname);
    const unpaid2 = await gm(`return inv.get(${JSON.stringify(tk)}).items.filter(i => i.data?.unpaid).length;`);
    C(n, { pname, r, r2, b0, s1, s2, unpaid, unpaid2 });
    check(n, { pegou_na_ficha_e_no_token: s1.sheetQty === 2 && s1.tokQty === 2, marcado_nao_pago: unpaid >= 1, pagou_no_caixa: s2.money < b0.money && unpaid2 === 0, sem_duplicar: s2.sheetQty === 2 && s2.tokQty === 2 });
  }
  // C18: barraca de feira (stall.take)
  {
    const n = 'C18_barraca';
    const a = await mkActor('Ugo', 'dnd5e'); const tk = await mkTok('Ugo', a, [nextX(), 0, 0]);
    const st1 = await gm(`const { createEntity } = await import('/js/shared/entities.js'); const r = await st.createEntities([createEntity('prop', { name: 'Barraca', primitive: 'pack:market-stall', params: { kind: 'fruit' }, position: [${x + 1}, 0, 0], interact: { type: 'shop', shop: { kind: 'general', name: 'Barraca', style: 'medieval', items: [] } } })]); await wait(500); return r.ids[0];`);
    const r = await p1(`return await t(() => s.request('stall.take', { sceneId: st.viewSceneId, stallId: ${JSON.stringify(st1)}, goodId: 'maca', qty: 1, tokenId: ${JSON.stringify(tk)} }));`); await wait(500);
    const s1 = await snap(tk, a, 'Maçãs (3)');
    C(n, { r, s1 });
    check(n, { entrou_ficha_e_token: s1.sheetQty === 1 && s1.tokQty === 1 });
  }

  const errs = msgs.filter(m => !/favicon|WebGL|GPU|net::ERR|Failed to load resource|Sem espaço|Dinheiro insuficiente|Esgotado|license|ResizeObserver/i.test(m)).slice(0, 6);
  out.errors = errs;
  out.fails = fails;
  out.pass = fails.length === 0 && errs.length === 0;
  return out;
};
