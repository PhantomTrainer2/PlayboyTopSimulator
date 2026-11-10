// V5 pacote J — item 55: sacudir/bater na árvore derruba frutas (macieira com frutas maduras) ou flores (cerejeira
// florida). A jogadora sacode, as frutas caem no chão (objetos 'fruit:drop'), a árvore fica com menos frutas, e ela
// pega a fruta do chão (ação padrão = E / duplo clique) para a mochila. Longe da árvore, o servidor recusa.
// Prints: v5j-trees-fall.png (frutas caindo + pétalas), v5j-trees-ground.png (frutas no chão).
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  out.ids = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const tree = (name, x, z, params) => createEntity('prop', { name, primitive: 'tree', collider: 'markers', surface: 'grass', position: [x, 0, z], rotation: [0, 0.4, 0], noCompanions: true, params: { height: 5, seed: 1234, wind: 0.6, leafColor: '', blossomColor: '', ...params } });
    await st.createEntities([
      tree('Macieira', 0, 0, { species: 'oak', fruit: 'apple', life: 'green' }),
      tree('Cerejeira florida', 9, 0, { species: 'sakura', fruit: '', life: 'bloom', blossomColor: 'pink' }),
      createEntity('token', { name: 'Colhedora', position: [1.6, 0, 1.2], ownerIds: [pid] }),
    ]);
    await new Promise(r => setTimeout(r, 2500));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { apple: E('Macieira'), sakura: E('Cerejeira florida'), tok: E('Colhedora') };`, 60000);
  const { apple, sakura, tok } = out.ids;
  await P.page.waitForTimeout(2500);
  out.before = await ev(P.page, `return window.vtt.nature.fruitState('${apple}');`);
  // câmera dos prints (mestre)
  await ev(page, `const app = window.vtt; app.cameras.focusOn([3, 0, 1]); await new Promise(r => setTimeout(r, 800)); const cam = app.engine.camera; cam.position.set(3.5, 4.2, 10.5); app.cameras.controls.target.set(3.5, 1.4, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 800)); return 1;`);
  const petals0 = await ev(page, `return window.vtt.nature.particles.sets.petal?.n ?? null;`);
  // jogadora sacode a macieira (pelo menu: mesma chamada) e o mestre sacode a cerejeira florida
  out.shakeApple = await ev(P.page, `return window.vtt.nature.shakeTree('${apple}', '${tok}');`);
  // sacudir de novo logo em seguida: recarga de 1,5 s (não derruba de novo)
  await sleep(300);
  out.busy = await ev(P.page, `return await window.vtt.socket.request('nature.shake', { sceneId: window.vtt.store.viewSceneId, treeId: '${apple}', tokenId: '${tok}' });`);
  await ev(page, `window.vtt.nature.shakeTree('${sakura}', null); return 1;`);
  await sleep(450);
  await page.screenshot({ path: `${outDir}/v5j-trees-fall.png` });
  out.petals = { antes: petals0, depois: await ev(page, `return window.vtt.nature.particles.sets.petal?.n ?? null;`) };
  await sleep(2500);
  out.drops = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.primitive === 'fruit:drop').map(e => ({ id: e.id, item: e.inventory?.items?.[0]?.name, kind: e.inventory?.items?.[0]?.kind, d: +Math.hypot(e.position[0], e.position[2]).toFixed(2) }));`);
  out.after = await ev(P.page, `return window.vtt.nature.fruitState('${apple}');`);
  await page.screenshot({ path: `${outDir}/v5j-trees-ground.png` });
  // jogadora pega a fruta mais perto (ação padrão)
  if (out.drops.length) {
    await ev(page, `const d = window.vtt.store.entity('${out.drops[0].id}'); await window.vtt.store.updateEntity('${tok}', { position: [d.position[0] + 0.6, 0, d.position[2]] }); return 1;`);
    await P.page.waitForTimeout(900);
    out.pick = await ev(P.page, `
      const app = window.vtt, e = app.store.entity('${out.drops[0].id}');
      const label = app.interactLabelProviders.map(f => { try { return f(e); } catch { return null; } }).find(Boolean);
      const act = app.interaction.defaultActionFor(e, {}); if (!act) return { label, err: 'sem ação' };
      await act(); await new Promise(r => setTimeout(r, 900));
      return { label, inv: (app.inventory.get('${tok}')?.items || []).map(i => i.name + '×' + (i.qty || 1)), left: !!app.store.entity('${out.drops[0].id}') };`);
  }
  // longe da árvore: o servidor recusa
  await ev(page, `await window.vtt.store.updateEntity('${tok}', { position: [20, 0, 20] }); return 1;`);
  await P.page.waitForTimeout(700);
  out.far = await ev(P.page, `try { await window.vtt.socket.request('nature.shake', { sceneId: window.vtt.store.viewSceneId, treeId: '${apple}', tokenId: '${tok}' }); return 'OK'; } catch (e) { return 'ERRO ' + e.message; }`);
  await P.ctx.close();
  out.checks = {
    frutas_cairam: out.drops.length >= 1 && out.drops.every(d => d.kind === 'fruit' && d.item === 'Maçã' && d.d < 4),
    arvore_perdeu_frutas: out.after.left === out.before.left - out.drops.length,
    flores_cairam: out.petals.depois > (out.petals.antes || 0),
    recarga: out.busy?.fell === 0 && out.busy?.busy === true,
    pegou_do_chao: !!out.pick && /Pegar\W+(?:\S+\s+)?maçã/i.test(out.pick.label || '') /* V7-Q: rótulo da V6 (item 11) = "Pegar — 🍎 maçã (caída) · B guarda na mochila" */ && out.pick.inv.some(s => s.startsWith('Maçã')) && out.pick.left === false,
    longe_recusa: String(out.far).startsWith('ERRO'),
  };
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 15);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
