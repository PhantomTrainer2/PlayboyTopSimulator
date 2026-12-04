// V8 C1 (2.4a) — seletor de conteúdo do mestre (container.fill) e os gatilhos ao um JOGADOR abrir:
// refém / pessoa / vampiro / mímico viram token; armadilha fere uma vez; ouro/ossos/cadáver/tesouro/armas viram itens reais;
// jogador não escolhe conteúdo; lixeira guarda e devolve; sacola de lixo carregada mantém os itens.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = {};
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const gm = (code, t) => ev(page, code, t);
  const pl = (code, t) => ev(P.page, `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms)); const t = async f => { try { const r = await f(); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; } }; ${code}`, t);
  out.setup = await gm(`
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const mk = (id, x, z) => primitiveEntities(id, [x, 0, z], { rotY: 0 })[0];
    const list = [createEntity('token', { name: 'Heroína', position: [0, 0, 1.2], ownerIds: [pid] }),
      mk('pack:chest', -1.5, 0), mk('pack:chest', -3, 0), mk('pack:chest', 0, 0), mk('pack:chest', 3, 0), mk('pack:chest', 6, 0), mk('pack:coffin', 9, 0), mk('pack:sarcophagus', 12, 0), mk('pack:trash-can', -9, 0), mk('pack:trash-bag', -9, 2)];
    const r = await st.createEntities(list);
    await new Promise(res => setTimeout(res, 1500));
    const [tok, trap, hostage, mimic, vamp, gold, coffin, sarco, can, bag] = r.ids;
    return { tok, trap, hostage, mimic, vamp, gold, coffin, sarco, can, bag, pid };`);
  const I = out.setup;
  await P.page.waitForTimeout(1500);
  const fill = (id, category) => gm(`return await window.vtt.socket.request('container.fill', { sceneId: window.vtt.store.viewSceneId, id: '${id}', category: '${category}' });`);

  // 1) jogador não escolhe o conteúdo
  out.playerFill = await pl(`return await t(() => s.request('container.fill', { sceneId: st.viewSceneId, id: '${I.trap}', category: 'gold' }));`);

  // 2) categorias que viram itens reais
  out.gold = await fill(I.gold, 'gold');
  out.goldItems = await gm(`const e = window.vtt.store.entity('${I.gold}'); return { n: e.inventory.items.length, kinds: e.inventory.items.map(i => i.kind + ':' + i.name), fill: e.container?.fill };`);
  out.bones = await fill(I.coffin, 'bones');
  out.coffinState = await gm(`const e = window.vtt.store.entity('${I.coffin}'); return { visual: e.container?.visual, items: e.inventory.items.map(i => i.name) };`);
  out.corpse = await fill(I.sarco, 'corpse');
  out.sarcoState = await gm(`const e = window.vtt.store.entity('${I.sarco}'); return { visual: e.container?.visual, items: e.inventory.items.map(i => i.name) };`);
  out.treasure = await fill(I.gold, 'treasure'); out.arms = await fill(I.gold, 'arms');
  out.armsItems = await gm(`return window.vtt.store.entity('${I.gold}').inventory.items.map(i => i.kind + ':' + i.name);`);
  out.empty = await fill(I.gold, 'empty');
  out.emptyState = await gm(`const e = window.vtt.store.entity('${I.gold}'); return { n: e.inventory.items.length, container: e.container ?? null };`);

  // 3) gatilhos
  await fill(I.trap, 'trap'); await fill(I.hostage, 'hostage'); await fill(I.mimic, 'mimic'); await fill(I.vamp, 'vampire');
  const chatCount = () => gm(`return (window.vtt.store.state.chat || []).filter(m => /Era uma armadilha/i.test(m.text || '')).length;`);
  const tokens = () => gm(`return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'token').map(e => e.name + '|' + (e.monster?.id || '') + '|' + (e.npc?.role || ''));`);
  const hp0 = await gm(`const t = window.vtt.store.entity('${I.tok}'); const a = window.vtt.store.actor(t.actorId); return JSON.stringify(a?.data?.pv || a?.data?.hp || a?.data?.pontos_vida || null);`);
  out.openTrap = await pl(`return await t(() => st.interact('${I.trap}', 'open', { tokenId: '${I.tok}' }));`);
  await page.waitForTimeout(2500);
  out.trapAfter = await gm(`const e = window.vtt.store.entity('${I.trap}'); const a = window.vtt.store.actor(window.vtt.store.entity('${I.tok}').actorId); return { armed: e.container?.trap?.armed, hp: JSON.stringify(a?.data?.pv || a?.data?.hp || a?.data?.pontos_vida || null), chat: (window.vtt.store.state.chat || []).filter(m => /armadilha/i.test(m.text || '')).map(m => m.text.slice(0, 90)) };`);
  out.trapHp = { before: hp0, after: out.trapAfter.hp };
  // fecha e abre de novo: não dispara outra vez
  await pl(`await t(() => st.interact('${I.trap}', 'close', { tokenId: '${I.tok}' })); await wait(500); return 1;`);
  await pl(`return await t(() => st.interact('${I.trap}', 'open', { tokenId: '${I.tok}' }));`);
  await page.waitForTimeout(1500);
  out.trapTwice = await chatCount();

  out.tokens0 = await tokens();
  await pl(`return await t(() => st.interact('${I.hostage}', 'open', { tokenId: '${I.tok}' }));`);
  await pl(`return await t(() => st.interact('${I.mimic}', 'open', { tokenId: '${I.tok}' }));`);
  await pl(`return await t(() => st.interact('${I.vamp}', 'open', { tokenId: '${I.tok}' }));`);
  await page.waitForTimeout(3500);
  out.tokens1 = await tokens();
  out.mimicGone = await gm(`return !window.vtt.store.entity('${I.mimic}');`);
  out.gmWhisper = await gm(`return (window.vtt.store.state.chat || []).filter(m => /saiu|Armadilha disparada/i.test(m.text || '')).map(m => m.text.slice(0, 80));`);
  out.hostageState = await gm(`const e = window.vtt.store.entity('${I.hostage}'); return { spent: e.container?.spent, spawn: e.container?.spawn ?? null };`);
  await page.screenshot({ path: `${outDir}/x5c1-fill-gm.png` });

  out.menu = await gm(`const e = window.vtt.store.entity('${I.hostage}'); const items = window.vtt.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } }); return { header: items.filter(x => x.header).map(x => x.header), n: items.filter(x => x.action).length, labels: items.filter(x => x.label).map(x => x.label).slice(0, 12) };`);
  // 4) lixeira: guarda e devolve
  out.can = await gm(`
    const app = window.vtt, inv = app.inventory;
    await inv.add('${I.tok}', { kind: 'generic', name: 'Lata vazia', icon: '🥫', qty: 3, weight: 0.05 });
    await new Promise(r => setTimeout(r, 400));
    return { tokItems: inv.get('${I.tok}').items.map(i => i.name + '×' + i.qty) };`);
  await pl(`await t(() => st.updateEntity('${I.tok}', { position: [-9, 0, 1.2] })); await wait(600); return 1;`);
  out.canOpen = await pl(`return await t(() => st.interact('${I.can}', 'open', { tokenId: '${I.tok}' }));`);
  await pl(`await wait(500); return 1;`);
  out.canPut = await pl(`const it = app.inventory.get('${I.tok}').items.find(i => i.name === 'Lata vazia'); return await t(() => app.inventory.move('${I.tok}', '${I.can}', it.id, 2, { as: '${I.tok}' }));`);
  out.canNow = await pl(`await wait(500); return { can: (app.inventory.get('${I.can}')?.items || []).map(i => i.name + '×' + i.qty), tok: app.inventory.get('${I.tok}').items.map(i => i.name + '×' + i.qty) };`);
  out.canTake = await pl(`const it = app.inventory.get('${I.can}').items.find(i => i.name === 'Lata vazia'); return await t(() => app.inventory.move('${I.can}', '${I.tok}', it.id, 2, { as: '${I.tok}' }));`);
  out.canBack = await pl(`await wait(500); return { can: (app.inventory.get('${I.can}')?.items || []).map(i => i.name + '×' + i.qty), tok: app.inventory.get('${I.tok}').items.map(i => i.name + '×' + i.qty) };`);
  out.canLid = await gm(`return window.vtt.store.entity('${I.can}').interact.state;`);

  // 5) sacola de lixo: itens dentro, pegar nas mãos, largar de volta (conteúdo mantido); guardar na mochila é recusado
  await gm(`const inv = window.vtt.app?.inventory || window.vtt.inventory; await inv.add('${I.bag}', { kind: 'generic', name: 'Bilhete', icon: '📃', qty: 1 }); await inv.add('${I.bag}', { kind: 'generic', name: 'Pistas', icon: '🔍', qty: 2 }); await new Promise(r => setTimeout(r, 500)); return 1;`);
  out.bagItems = await gm(`return window.vtt.store.entity('${I.bag}').inventory.items.map(i => i.name + '×' + i.qty);`);
  out.stowBag = await pl(`return await t(() => s.request('inv.pickStow', { sceneId: st.viewSceneId, tokenId: '${I.tok}', propId: '${I.bag}', meta: { name: 'Sacola de lixo' } }));`);
  out.hold = await pl(`return await t(() => s.request('actions.pickUp', { sceneId: st.viewSceneId, tokenId: '${I.tok}', propId: '${I.bag}', meta: { name: 'Sacola de lixo', icon: '🛍️' } }));`);
  out.held = await pl(`await wait(500); const e = st.entity('${I.tok}'); return { held: e.held?.name, n: e.held?.entity?.inventory?.items?.length, propGone: !st.entity('${I.bag}') };`);
  out.stowHeldBag = await pl(`return await t(() => s.request('inv.stow', { sceneId: st.viewSceneId, tokenId: '${I.tok}' }));`);
  out.drop = await pl(`return await t(() => s.request('actions.drop', { sceneId: st.viewSceneId, tokenId: '${I.tok}', position: [-8.2, 0, 1.6], rotY: 0 }));`);
  out.dropped = await gm(`await new Promise(r => setTimeout(r, 600)); const b = Object.values(window.vtt.store.scene.entities).find(e => e.primitive === 'pack:trash-bag'); return { items: (b?.inventory?.items || []).map(i => i.name + '×' + i.qty), pos: b?.position };`);

  const tk = (list, pat) => list.filter(x => pat.test(x));
  out.pass = out.playerFill.ok === false && /mestre/i.test(out.playerFill.e || '')
    && out.goldItems.n >= 1 && out.goldItems.kinds.some(k => k.startsWith('money:'))
    && out.coffinState.visual === 'skeleton' && out.coffinState.items.includes('Ossos')
    && out.sarcoState.visual === 'corpse' && out.sarcoState.items.length >= 1
    && out.armsItems.some(i => i.startsWith('weapon:')) && out.emptyState.n === 0 && out.emptyState.container === null
    && out.trapAfter.armed === false && out.trapHp.before !== out.trapHp.after && out.trapAfter.chat.length === 2 && out.trapTwice === 1
    && tk(out.tokens1, /^Refém/).length === 1 && tk(out.tokens1, /^Mímico\|mimico/).length === 1 && tk(out.tokens1, /^Vampiro\|vampiro/).length === 1 && out.mimicGone
    && out.hostageState.spent === true && out.hostageState.spawn === null && out.gmWhisper.length >= 3
    && out.menu.header.some(h => /Conteúdo/.test(h)) && out.menu.n >= 11 && out.canPut.ok && out.canNow.can.join().includes('Lata vazia×2') && out.canTake.ok && out.canBack.can.length === 0 && out.canBack.tok.join().includes('×3')
    && out.canLid === 'open'
    && out.stowBag.ok === false && out.hold.ok && out.held.n === 2 && out.held.propGone && out.stowHeldBag.ok === false && out.drop.ok && out.dropped.items.length === 2;
  out.errors = msgs.filter(m => /error|pageerror/i.test(m)).slice(0, 8);
  return out;
};
