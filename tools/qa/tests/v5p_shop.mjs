// V5 pacote P (110/111) — comprar sorvete e café de um vendedor gerado: a jogadora abre a loja (janela), pede,
// o mestre aprova (mesa sem dinheiro na ficha), o pedido aparece no balcão com nutrição gelada/quente e etiquetas,
// a jogadora come/bebe e as necessidades mudam. Prints da janela da loja e dos pedidos no balcão (OLHAR).
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const out = {};
  const { ctx: pctx, page: pp } = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  await mainEval(pp, P_HELPERS);
  const shot = async (pg, name) => { await pg.waitForTimeout(500); await pg.screenshot({ path: `${outDir}/${name}.png` }); };
  for (const [kind, seed, item, prim] of [['icecream', 5, 'cone-morango', 'food-icecream-cone'], ['cafe', 7, 'cappuccino', 'food-coffee-cappuccino']]) {
    const g = (await mainEval(page, `
      const f = window.__f, st = window.vtt.store;
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 14, 'environment.timeSpeed': 0 });
      await f.clear();
      await f.gen('${kind}', { size: 'medium', seed: ${seed} }); await f.hideRoofs(true); await f.ready();
      const c = f.ents(e => e.interact?.type === 'shop' && e.interact.shop?.kind === '${kind}')[0];
      const r = c.rotation[1], fx = Math.sin(r), fz = Math.cos(r);
      const u = Object.values(st.state.users).find(x => x.name === 'Bia');
      const { createEntity } = await import('/js/shared/entities.js');
      const C = await import('/js/characters/catalog.js');
      await st.createEntities([createEntity('token', { name: 'Bia', position: [c.position[0] + fx * 1.3, 0.02, c.position[2] + fz * 1.3], ownerIds: [u.id], media: { type: 'doll', recipe: { ...C.randomRecipe(31), name: 'Bia' } }, size: [1, 1.7] })]);
      await f.sleep(1500);
      return { counter: c.id, pos: c.position, rot: r, tok: f.ents(e => e.name === 'Bia')[0].id };`, 150000)).r;
    await pp.waitForTimeout(2500);
    // a jogadora abre a loja (como no duplo clique) e faz o pedido
    const req = (await mainEval(pp, `
      const app = window.vtt, st = app.store, f = window.__f;
      const c = st.entity('${g.counter}');
      document.querySelectorAll('.window .win-btn[title=Fechar]').forEach(b => b.click());
      app.interaction.interactWith(c);
      await f.sleep(1500);
      const win = [...document.querySelectorAll('.window, .win, [class*=window]')].map(w => w.textContent).find(t => /R\\$|Casquinha|Cappuccino|Sorvete|Caf/.test(t)) || '';
      const t = st.entity('${g.tok}');
      const before = { ...(t.needs || {}) };
      let r; try { r = await app.socket.request('shop.buy', { sceneId: st.viewSceneId, entityId: c.id, itemId: '${item}', actorId: null, qtd: 1, path: null, at: [c.position[0], (c.position[1] || 0) + 1.05, c.position[2]] }); } catch (err) { r = { err: err.message }; }
      return { r, before, win: win.slice(0, 300) };`, 60000)).r;
    await shot(pp, `p_shop_${kind}_window`);
    out[kind] = { gen: g, req };
    if (req.r?.pending) await mainEval(page, `await window.vtt.socket.request('shop.decide', { requestId: '${req.r.requestId}', approve: true });`);
    await page.waitForTimeout(1500);
    out[kind].served = (await mainEval(pp, `
      const app = window.vtt, st = app.store, f = window.__f;
      await f.sleep(800);
      const p = Object.values(st.scene.entities).find(e => e.primitive === 'pack:${prim}' && e.food?.nutri);
      if (!p) return null;
      document.querySelectorAll('.window .win-btn[title=Fechar]').forEach(b => b.click());
      f.look({ position: p.position, rotation: [0, ${g.rot}, 0] }, 0.6, 0.35, 0.05); await f.frames(40);
      return { name: p.name, food: p.food, id: p.id, servedTo: p.servedTo ?? null };`, 30000)).r;
    await shot(pp, `p_shop_${kind}_served`);
    out[kind].eat = (await mainEval(pp, `
      const app = window.vtt, st = app.store, f = window.__f;
      const id = ${JSON.stringify(out[kind].served?.id || '')};
      let r; try { r = await app.socket.request('food.consume', { sceneId: st.viewSceneId, entityId: id, amount: 1 }); } catch (err) { r = { err: err.message }; }
      await f.sleep(1200);
      const t = st.entity('${g.tok}');
      return { r, needs: t.needs, tbuff: t.tbuff || null };`, 30000)).r;
  }
  await pctx.close();
  const ok = ['icecream', 'cafe'].every(k => out[k].served?.food?.nutri?.temp === (k === 'icecream' ? 'cold' : 'hot') && !out[k].eat?.r?.err)
    && out.icecream.served?.food?.tags?.includes('sorvete') && out.cafe.served?.food?.drink === true;
  const bad = msgs.filter(m => /pageerror|\[error\]/.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: ok && !bad.length, out, bad: bad.slice(0, 8) };
};
