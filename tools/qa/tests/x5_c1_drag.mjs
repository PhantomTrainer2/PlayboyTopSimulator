// V8 C1 (2.4c) — arrastar itens do inventário sobre objetos do mapa (arrasto de verdade: eventos de drag no canvas).
//   chave → porta trancada (consome a chave) · chave NA MÃO · chave errada (não consome) · chave-mestra · tábuas → janela/porta
//   (barricada no lado certo, até 3, porta barricada não abre, quebrar com dano, tirar tábuas só do mesmo lado) ·
//   fusível → gerador (disjuntor longe) · controle remoto → ar-condicionado (abre o painel, item continua).
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = {};
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const gm = (code, t) => ev(page, `const app = window.vtt, st = app.store; const wait = ms => new Promise(r => setTimeout(r, ms)); ${code}`, t);
  const pl = (code, t) => ev(P.page, `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms)); const t = async f => { try { const r = await f(); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; } }; ${code}`, t);
  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const door = (name, a, b, extra = {}) => createEntity('door', { name, a, b, height: 2.2, state: 'locked', doorType: 'wood', ...extra });
    const br = primitiveEntities('pack:breaker-panel', [-12, 0, 12], { rotY: 0 })[0];
    const gen = primitiveEntities('pack:generator', [-12, 0, 2], { rotY: 0 })[0];
    const ac = primitiveEntities('pack:ac-split', [-16, 0, 0], { rotY: 0 })[0];
    const r = await st.createEntities([
      createEntity('wall', { name: 'Parede QA', a: [-8, 0], b: [10, 0], height: 3 }),
      door('Porta A', [-6, 0], [-5, 0]), door('Porta B', [-3, 0], [-2, 0]), door('Porta C', [0, 0], [1, 0]), door('Porta D', [2, 0], [3, 0]),
      createEntity('window', { name: 'Janela W', a: [4, 0], b: [5, 0], sill: 0.9, height: 1.2 }),
      door('Porta E', [6, 0], [7, 0], { state: 'closed' }),
      createEntity('token', { name: 'Heroína', position: [-5.5, 0, 1.2], ownerIds: [pid] }),
      br, gen, ac,
    ]);
    await wait(1500);
    const ids = r.ids;
    await st.updateEntity(ids[9], { generatorFor: ids[8] });
    const E = n => ids[['wall', 'A', 'B', 'C', 'D', 'W', 'E', 'tok', 'br', 'gen', 'ac'].indexOf(n)];
    return { A: E('A'), B: E('B'), C: E('C'), D: E('D'), W: E('W'), E: E('E'), tok: E('tok'), br: E('br'), gen: E('gen'), ac: E('ac') };`);
  const I = out.setup;
  // itens do jogador (o mestre entrega)
  await gm(`
    const inv = app.inventory;
    const add = it => inv.add('${I.tok}', it);
    await add({ kind: 'key', name: 'Chave A', icon: '🗝️', qty: 1, weight: 0.05, data: { doorIds: ['${I.A}'] } });
    await add({ kind: 'key', name: 'Chave B', icon: '🔑', qty: 1, weight: 0.05, data: { doorIds: ['${I.B}'] } });
    await add({ kind: 'key', name: 'Chave-mestra', icon: '🗝️', qty: 1, weight: 0.05, data: { master: true } });
    await add({ kind: 'key', name: 'Chave errada', icon: '🔑', qty: 1, weight: 0.05, data: { doorIds: ['${I.A}'] } });
    await add({ kind: 'generic', name: 'Tábuas de madeira', icon: '🪵', qty: 5, weight: 1.5, data: { plank: true } });
    await add({ kind: 'fuse', name: 'Cilindro de energia', icon: '🔋', qty: 1, weight: 1.5, data: { charge: 1 } });
    await add({ kind: 'remote', name: 'Controle do ar-condicionado', icon: '🎛️', qty: 1, weight: 0.1, data: { deviceIds: [] } });
    await wait(800); return 1;`);
  await P.page.waitForTimeout(1500);

  const tp = (x, z) => gm(`await st.updateEntity('${I.tok}', { position: [${x}, 0, ${z}] }); await wait(500); return 1;`);
  const look = (x, y, z) => pl(`app.cameras.flyTo([${x} + 0.5, 5.5, ${z} + 5], [${x}, 1, ${z}], 0.05); await wait(900); return 1;`);
  /** Arrasta o item (célula da mochila, ou a etiqueta ✋ Na mão) até um ponto do mundo. */
  const drag = (match, world, { hand = false } = {}) => pl(`
    const T = await import('three');
    const dt = new DataTransfer();
    let src;
    if (${hand}) src = document.querySelector('.stow-chip');
    else {
      await app.inventory.open('${I.tok}'); await wait(500);
      src = [...document.querySelectorAll('.inv-slot.filled')].find(c => c.title.includes(${JSON.stringify(match)}));
    }
    if (!src) return { err: 'origem não encontrada' };
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const cv = app.engine.canvas, r = cv.getBoundingClientRect();
    const v = new T.Vector3(...${JSON.stringify(world)}).project(app.engine.camera);
    const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height;
    cv.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
    cv.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
    src.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    return { x: Math.round(x), y: Math.round(y) };`);
  const state = id => gm(`const e = st.entity('${id}'); return e.kind === 'door' ? e.state : e.kind === 'window' ? (e.open ? 'open' : 'closed') : null;`);
  const names = () => gm(`return app.inventory.get('${I.tok}').items.map(i => i.name + '×' + i.qty);`);

  // 1) chave A → porta A
  await look(-5.5, 0, 0);
  out.keyA = await drag('Chave A', [-5.5, 1.1, 0]);
  await P.page.waitForTimeout(2200);
  out.afterKeyA = { door: await state(I.A), inv: await names() };
  // chave errada → porta D (longe de A: teleporta perto da D) : recusa e NÃO consome
  await tp(2.5, 1.2); await look(2.5, 0, 0);
  out.wrong = await drag('Chave errada', [2.5, 1.1, 0]);
  await P.page.waitForTimeout(1800);
  out.afterWrong = { door: await state(I.D), inv: await names() };
  // 2) chave na MÃO → porta B
  await tp(-2.5, 1.2); await look(-2.5, 0, 0);
  out.hold = await pl(`return await t(() => app.inventory.hold('${I.tok}', app.inventory.get('${I.tok}').items.find(i => i.name === 'Chave B').id));`);
  await P.page.waitForTimeout(1500);
  out.heldChip = await pl(`return { chip: !!document.querySelector('.stow-chip') && document.querySelector('.stow-chip').style.display !== 'none', held: st.entity('${I.tok}').held?.name };`);
  out.keyB = await drag('', [-2.5, 1.1, 0], { hand: true });
  await P.page.waitForTimeout(2200);
  out.afterKeyB = { door: await state(I.B), held: await gm(`return st.entity('${I.tok}').held?.name ?? null;`) };
  // 3) chave-mestra → porta C
  await tp(0.5, 1.2); await look(0.5, 0, 0);
  out.master = await drag('Chave-mestra', [0.5, 1.1, 0]);
  await P.page.waitForTimeout(2200);
  out.afterMaster = { door: await state(I.C), inv: await names() };

  // 4) tábuas → janela W (lado da frente, z > 0)
  await tp(4.5, 1.2); await look(4.5, 0, 0);
  for (let i = 0; i < 3; i++) { await drag('Tábuas', [4.5, 1.5, 0]); await P.page.waitForTimeout(3200); }
  out.win = await gm(`const w = st.entity('${I.W}'); return { barricade: w.barricade };`);
  out.win4 = await drag('Tábuas', [4.5, 1.5, 0]); await P.page.waitForTimeout(3000);
  out.win4n = await gm(`return { planks: st.entity('${I.W}').barricade?.front?.planks, inv: app.inventory.get('${I.tok}').items.filter(i => /Tábuas/.test(i.name)).map(i => i.qty) };`);
  await page.screenshot({ path: `${outDir}/x5c1-drag-gm.png` });
  for (const [nm, z] of [['front', 3.2], ['back', -3.2]]) {
    await gm(`app.cameras.flyTo([4.5, 2.0, ${z}], [4.5, 1.4, 0], 0.05); await wait(1200); return 1;`);
    await page.screenshot({ path: `${outDir}/x5c1-planks-${nm}.png` });
  }
  out.planksMeshes = await gm(`const v = app.scenes.view('${I.W}'); let n = 0; v.root.traverse(o => { if (o.isMesh && o.parent?.name === 'barricade') n++; }); return n;`);
  // porta E: 1 tábua do lado de trás (token em z<0), depois tenta abrir
  await tp(6.5, -1.2); await look(6.5, 0, 0);
  await drag('Tábuas', [6.5, 1.1, 0]); await P.page.waitForTimeout(3000);
  out.doorE = await gm(`const e = st.entity('${I.E}'); return { barricade: e.barricade, state: e.state };`);
  out.openE = await pl(`return await t(() => st.interact('${I.E}', 'toggle', { tokenId: '${I.tok}' }));`);
  out.updE = await pl(`return await t(() => st.updateEntity('${I.E}', { state: 'open' }));`);
  out.stateE = await state(I.E);
  // remover do lado errado (frente) → recusa; do lado certo (trás) → ok e devolve as tábuas
  await tp(6.5, 1.2);
  out.rmWrong = await pl(`return await t(() => s.request('door.barricade.remove', { sceneId: st.viewSceneId, doorId: '${I.E}', tokenId: '${I.tok}' }));`);
  await tp(6.5, -1.2);
  out.rmRight = await pl(`return await t(() => s.request('door.barricade.remove', { sceneId: st.viewSceneId, doorId: '${I.E}', tokenId: '${I.tok}' }));`);
  out.afterRm = await gm(`await wait(500); return { barricade: st.entity('${I.E}').barricade ?? null, planks: app.inventory.get('${I.tok}').items.filter(i => /Tábuas/.test(i.name)).map(i => i.qty) };`);
  // dano quebra tábuas da janela (3 tábuas = 45 PV): 20 de dano → 2 tábuas
  out.dmg = await gm(`await st.interact('${I.W}', 'damage', 20); await wait(500); return st.entity('${I.W}').barricade;`);
  // porta E fecha de novo e abre normal (sem barricada)
  out.openE2 = await pl(`return await t(() => st.interact('${I.E}', 'toggle', { tokenId: '${I.tok}' }));`);

  // 5) fusível → gerador (disjuntor a 10 m)
  await tp(-12, 3.4); await look(-12, 0, 2);
  out.fuse = await drag('Cilindro', [-12, 0.6, 2]);
  await P.page.waitForTimeout(2000);
  out.afterFuse = await gm(`return { brFuses: (st.entity('${I.br}').inventory?.items || []).filter(i => i.kind === 'fuse').length, inv: app.inventory.get('${I.tok}').items.filter(i => i.kind === 'fuse').length };`);
  // 6) controle remoto → ar-condicionado (abre o painel, o item continua)
  await tp(-14, 1.5); await look(-16, 0, 0);
  out.remote = await drag('Controle', [-16, 2.35, 0]);
  await P.page.waitForTimeout(1800);
  out.afterRemote = await pl(`const D = await import('/js/ui/dom.js'); return { panel: D.isWindowOpen('temp-dev'), remote: app.inventory.get('${I.tok}').items.filter(i => i.kind === 'remote').length };`);
  await P.page.screenshot({ path: `${outDir}/x5c1-drag-remote.png` });

  out.pass = out.afterKeyA.door === 'closed' && !out.afterKeyA.inv.join().includes('Chave A')
    && out.afterWrong.door === 'locked' && out.afterWrong.inv.join().includes('Chave errada')
    && out.hold.ok && out.afterKeyB.door === 'closed' && out.afterKeyB.held === null
    && out.afterMaster.door === 'closed' && !out.afterMaster.inv.join().includes('Chave-mestra')
    && out.win.barricade?.front?.planks === 3 && out.planksMeshes === 3 && out.win4n.planks === 3 && out.win4n.inv[0] === 2
    && out.doorE.barricade?.back?.planks === 1 && out.openE.r?.result === 'barricaded' && out.updE.ok === false && out.stateE === 'closed'
    && out.rmWrong.ok === false && out.rmRight.ok && !out.afterRm.barricade && out.afterRm.planks[0] === 2
    && out.dmg?.front?.planks === 2 && out.openE2.r?.result !== 'barricaded'
    && out.afterFuse.brFuses === 1 && out.afterFuse.inv === 0
    && out.afterRemote.panel === true && out.afterRemote.remote === 1;
  out.errors = msgs.filter(m => /error|pageerror/i.test(m)).slice(0, 8);
  return out;
};
