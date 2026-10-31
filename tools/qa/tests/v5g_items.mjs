// V5 pacote G — pedidos 18, 39 e 114: biblioteca de itens do mestre, arrastar item/arma para o chão ou para o token
// da jogadora, a jogadora pega o saquinho, valor/raridade no inventário e o servidor recusa item criado pela jogadora.
// Prints: v5g-lib-cats.png, v5g-lib-list.png, v5g-drop-gm.png, v5g-inv-player.png.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  // mesa de D&D (moeda em pc/pp/po), jogadora com token próprio, câmera olhando para a origem
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    await app.socket.request('room.settings', { changes: { defaultSystem: 'dnd5e' } });
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const r = await st.createEntities([createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [pid], disposition: 'friendly' })]);
    app.cameras.focusOn?.([1.5, 0, 1]);
    await new Promise(r => setTimeout(r, 1500));
    return { pid, tok: r.ids[0], actor: st.entity(r.ids[0])?.actorId || null };`)).r;
  const tok = out.setup.tok;

  // 18: aba Itens com categorias, busca e lista
  out.lib = (await mainEval(page, `
    const app = window.vtt; app.itemLib.open(); await new Promise(r => setTimeout(r, 500));
    const cats = [...document.querySelectorAll('.il-cat')].map(b => b.textContent.trim());
    const all = app.itemLib.entries();
    const by = {}; for (const e of all) by[e.cat] = (by[e.cat] || 0) + 1;
    const has = n => all.some(e => e.item.name === n);
    return { cats: cats.length, total: all.length, by, lanterna: has('Lanterna'), cerveja: has('Cerveja'), oculos: has('Óculos de visão noturna'), espada: all.some(e => e.src === 'weapon' && /Espada/.test(e.item.name)), chave: has('Chave-mestra'), livro: has('Grimório'), joia: has('Rubi'), dinheiro: has('Peças de ouro'), achados: has('Pé de cabra') };`)).r;
  await page.screenshot({ path: `${outDir}/v5g-lib-cats.png` });
  out.search = (await mainEval(page, `
    const s = document.querySelector('.il-tools input[type=search]'); s.value = 'lanterna'; s.dispatchEvent(new Event('input'));
    await new Promise(r => setTimeout(r, 300));
    return [...document.querySelectorAll('.il-row .nm')].map(x => x.textContent);`)).r;
  await page.screenshot({ path: `${outDir}/v5g-lib-list.png` });

  // projeta um ponto do mundo na tela e solta um arrasto de verdade (DragEvent) da linha da biblioteca no canvas
  const drop = (rowName, world) => mainEval(page, `
    const app = window.vtt; const THREE = await import('three');
    const s = document.querySelector('.il-tools input[type=search]'); s.value = ${JSON.stringify(rowName)}; s.dispatchEvent(new Event('input'));
    await new Promise(r => setTimeout(r, 200));
    const row = [...document.querySelectorAll('.il-row')].find(x => x.querySelector('.nm').firstChild.textContent === ${JSON.stringify(rowName)});
    if (!row) throw new Error('linha não encontrada');
    const v = new THREE.Vector3(...${JSON.stringify(world)}).project(app.engine.camera);
    const rc = app.engine.canvas.getBoundingClientRect();
    const x = rc.left + (v.x + 1) / 2 * rc.width, y = rc.top + (1 - v.y) / 2 * rc.height;
    const dt = new DataTransfer();
    row.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
    app.engine.canvas.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    app.engine.canvas.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 900));
    return { x: Math.round(x), y: Math.round(y) };`);

  // 39: item no chão (saquinho) e item no token da jogadora
  out.dropGround = (await drop('Lanterna tática', [2.6, 0, 1.2])).r;
  out.sack = (await mainEval(page, `
    const st = window.vtt.store; const s = Object.values(st.scene.entities).find(e => e.kind === 'prop' && e.inventory?.dropped && /Lanterna/.test(e.name));
    return s ? { id: s.id, pos: s.position.map(n => Math.round(n * 10) / 10), item: s.inventory.items[0].name, prim: s.primitive } : null;`)).r;
  out.dropToken = (await drop('Cerveja', [0, 0.9, 0])).r;
  out.tokInv = (await mainEval(page, `return (window.vtt.store.entity(${JSON.stringify(tok)}).inventory?.items || []).map(i => i.name + ' x' + i.qty);`)).r;
  // arma do arsenal arrastada para o token
  out.weapon = (await mainEval(page, `
    const app = window.vtt; const THREE = await import('three');
    const i = app.sideTabs.buttons.findIndex(b => b.title === 'Arsenal'); if (i < 0) return 'sem aba Arsenal'; app.sideTabs.select(i); await new Promise(r => setTimeout(r, 500));
    const card = [...document.querySelectorAll('.ars-item')].find(c => /Espada longa/.test(c.textContent));
    if (!card?.draggable) return 'cartão não arrastável';
    const v = new THREE.Vector3(0, 0.9, 0).project(app.engine.camera); const rc = app.engine.canvas.getBoundingClientRect();
    const x = rc.left + (v.x + 1) / 2 * rc.width, y = rc.top + (1 - v.y) / 2 * rc.height; const dt = new DataTransfer();
    card.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
    app.engine.canvas.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 900));
    return (app.store.entity(${JSON.stringify(tok)}).inventory?.items || []).find(it => it.kind === 'weapon')?.data?.weaponId || 'não chegou';`)).r;
  await page.screenshot({ path: `${outDir}/v5g-drop-gm.png` });

  // a jogadora vai até o saquinho e pega (menu "Pegar")
  await mainEval(page, `await window.vtt.store.updateEntity(${JSON.stringify(tok)}, { position: [2.0, 0, 1.0] }); return 1;`);
  await P.page.waitForTimeout(800);
  out.pick = (await mainEval(P.page, `
    const app = window.vtt, st = app.store; const sack = st.entity(${JSON.stringify(out.sack?.id || '')});
    if (!sack) return 'saquinho não visto';
    const items = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: sack }) || []; } catch { return []; } });
    const it = items.find(x => /mochila/.test(x.label)); if (!it) return 'sem menu Guardar na mochila: ' + items.map(x => x.label).join('|');
    await it.action(); await new Promise(r => setTimeout(r, 900));
    return { label: it.label, mine: (st.entity(${JSON.stringify(tok)}).inventory?.items || []).map(i => i.name), sackGone: !st.entity(sack.id) };`)).r;

  // 114: valor e raridade no inventário (dica, detalhes) e o mestre muda o valor
  out.values = (await mainEval(P.page, `
    const app = window.vtt; const inv = app.inventory; const t = ${JSON.stringify(tok)};
    await inv.open(t); await new Promise(r => setTimeout(r, 500));
    const cells = [...document.querySelectorAll('.inv-slot.filled')];
    const tips = cells.map(c => c.title.split('\\n').find(l => l.startsWith('💰')));
    const beer = cells.find(c => c.title.startsWith('Cerveja')); beer?.click(); await new Promise(r => setTimeout(r, 300));
    const det = [...document.querySelectorAll('.inv-details .inv-stat')].map(x => x.textContent).find(t => t.includes('Valor'));
    return { tips, det };`)).r;
  out.gmPrice = (await mainEval(page, `
    const app = window.vtt; const inv = app.inventory; const t = ${JSON.stringify(tok)};
    const it = inv.get(t).items.find(i => i.kind === 'weapon');
    await inv.edit(t, it.id, { data: { ...it.data, price: 2500 } });
    await new Promise(r => setTimeout(r, 400));
    const it2 = inv.get(t).items.find(i => i.kind === 'weapon');
    return { price: it2.data.price, txt: app.economy.format(app.economy.valueOf(it2)), rarity: app.economy.rarityOf(it2).label };`)).r;
  await P.page.waitForTimeout(500);
  await mainEval(P.page, `const c = [...document.querySelectorAll('.inv-slot.filled')].find(c => /Espada/.test(c.title)); c?.click(); await new Promise(r => setTimeout(r, 300)); return 1;`);
  await P.page.screenshot({ path: `${outDir}/v5g-inv-player.png` });

  // a jogadora tenta criar itens pelo console → o servidor recusa
  out.refuse = (await mainEval(P.page, `
    const app = window.vtt, st = app.store, s = app.socket; const t = ${JSON.stringify(tok)};
    const tr = async f => { try { await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    return {
      spawn: await tr(() => s.request('items.spawn', { sceneId: st.viewSceneId, item: { kind: 'potion', name: 'Poção grátis' }, position: [1, 0, 1] })),
      addPotion: await tr(() => app.inventory.add(t, { kind: 'potion', name: 'Poção de cura', qty: 5 })),
      addFood: await tr(() => app.inventory.add(t, { kind: 'food', name: 'Pão', qty: 3 })),
      editPrice: await tr(() => app.inventory.edit(t, app.inventory.get(t).items[0].id, { data: { price: 99999 } })),
      wallet: await tr(() => s.request('npc.wallet', { sceneId: st.viewSceneId, entityId: t, amount: 100000 })),
    };`)).r;
  await P.ctx.close();
  // o mestre muda o valor de um item da biblioteca (✏️ → salva uma versão dele)
  out.libEdit = (await mainEval(page, `
    const app = window.vtt; app.itemLib.open(); await new Promise(r => setTimeout(r, 300));
    const s = document.querySelector('.il-tools input[type=search]'); s.value = 'Cerveja'; s.dispatchEvent(new Event('input'));
    await new Promise(r => setTimeout(r, 200));
    const row = [...document.querySelectorAll('.il-row')].find(x => x.querySelector('.nm').firstChild.textContent === 'Cerveja');
    [...row.querySelectorAll('button')].find(b => b.textContent === '✏️').click(); await new Promise(r => setTimeout(r, 300));
    const val = [...document.querySelectorAll('.modal input')].find(i => (i.placeholder || '').startsWith('padrão'));
    val.value = '5 pp'; [...document.querySelectorAll('.modal button')].find(b => /Salvar/.test(b.textContent)).click();
    await new Promise(r => setTimeout(r, 900));
    const e = app.itemLib.entries().find(x => x.item.name === 'Cerveja' && x.cat === 'Bebidas');
    const row2 = [...document.querySelectorAll('.il-row')].find(x => x.querySelector('.nm').firstChild.textContent === 'Cerveja');
    return { edited: !!e?.edited, price: e?.item?.data?.price, shown: row2?.querySelector('.val')?.textContent };`)).r;
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  const no = r => String(r).startsWith('ERRO');
  out.checks = {
    biblioteca: out.lib.cats >= 14 && out.lib.total > 300 && out.lib.lanterna && out.lib.cerveja && out.lib.oculos && out.lib.espada && out.lib.chave && out.lib.livro && out.lib.joia && out.lib.dinheiro,
    busca: out.search.length >= 3 && out.search.every(n => /lanterna/i.test(n)),
    chao: !!out.sack && out.sack.prim === 'pack:sack' && out.sack.item === 'Lanterna tática',
    token: out.tokInv.some(x => /Cerveja/.test(x)),
    arma: out.weapon === 'tpl:espada',
    jogadora_pega: out.pick?.sackGone === true && out.pick.mine.includes('Lanterna tática'),
    valor: out.values.tips.every(Boolean) && /4 pc/.test(out.values.det || ''),
    mestre_valor: out.gmPrice.price === 2500 && out.gmPrice.txt === '25 po',
    servidor_recusa: Object.values(out.refuse).every(no),
    biblioteca_valor: out.libEdit?.edited === true && out.libEdit.price === 50 && out.libEdit.shown === '5 pp',
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
