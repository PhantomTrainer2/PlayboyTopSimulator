// V8 C1 (2.4b) — item no chão com o MODELO 3D real: 1 item = modelo (deitado, tamanho natural); 2 no mesmo ponto = UMA entidade
// com pilha/saco; longe = outra entidade; pegar continua funcionando (inv.pickStow / actions.pickUp). Mede travada/shaders novos
// (mesmas métricas do spawnhitch.mjs) ao largar o 1º item com modelo e ao abrir um baú com conteúdo.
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
    const lt = createEntity('light', { name: 'Luz QA', type: 'point', position: [0, 6, 4], intensity: 40, distance: 60, decay: 1.2, color: '#ffffff' });
    const chest = primitiveEntities('pack:chest', [-4, 0, 0], { rotY: 0 })[0];
    const chest2 = primitiveEntities('pack:chest', [-7, 0, 0], { rotY: 0 })[0];
    const r = await st.createEntities([lt, createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [pid] }), chest, chest2]);
    await wait(1500);
    const tok = r.ids[1];
    const inv = app.inventory;
    await inv.add(tok, { kind: 'drink', name: 'Garrafa de vinho', icon: '🍷', qty: 2, weight: 0.5 });
    await inv.add(tok, { kind: 'weapon', name: 'Adaga', icon: '🗡️', qty: 1, weight: 0.5, data: { weaponId: 'tpl:adaga' } });
    await inv.add(tok, { kind: 'generic', name: 'Coisa qualquer', icon: '❓', qty: 1, weight: 0.3 });
    await inv.add(tok, { kind: 'generic', name: 'Coroa antiga', icon: '👑', qty: 1, weight: 1 });
    await inv.add(tok, { kind: 'generic', name: 'Rubi', icon: '💎', qty: 1, weight: 0.05 });
    await inv.add(tok, { kind: 'money', name: 'Peças de ouro', icon: '🪙', qty: 30, weight: 0.009, data: { coin: 'po' } });
    for (const it of [{ kind: 'generic', name: 'Cálice de ouro', icon: '🏆', qty: 1 }, { kind: 'generic', name: 'Barra de ouro', icon: '🥇', qty: 1 }, { kind: 'generic', name: 'Coroa antiga', icon: '👑', qty: 1 }, { kind: 'money', name: 'Peças de ouro', icon: '🪙', qty: 25, weight: 0.009, data: { coin: 'po' } }]) await inv.add(r.ids[2], it);
    await wait(600);
    return { tok, chest: r.ids[2], chest2: r.ids[3] };`);
  const I = out.setup;
  await P.page.waitForTimeout(1500);
  // mede o pior quadro + programas de shader novos durante uma ação (mesmas métricas do spawnhitch.mjs), na tela do mestre
  const measure = async (label, action) => {
    await gm(`
      const m = window.__qaM = { ts: [], last: performance.now(), stop: false, p0: app.engine.renderer.info.programs.length };
      const loop = () => { const n = performance.now(); m.ts.push(n - m.last); m.last = n; if (!m.stop) requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
      await wait(1000); m.before = m.ts.length; return 1;`);
    await action();
    return gm(`
      const m = window.__qaM; await wait(3500); m.stop = true;
      const post = m.ts.slice(m.before);
      return { label: ${JSON.stringify(label)}, postMax: Math.round(Math.max(...post)), slow: post.filter(x => x > 100).length, newPrograms: app.engine.renderer.info.programs.length - m.p0 };`, 120000);
  };
  const look = (x, z) => gm(`app.cameras.flyTo([${x} + 0.4, 2.2, ${z} + 1.8], [${x}, 0.1, ${z}], 0.05); await wait(900); return 1;`);
  const ground = () => gm(`return Object.values(st.scene.entities).filter(e => e.primitive === 'pack:sack').map(e => ({ id: e.id, name: e.name, n: e.inventory.items.length, items: e.inventory.items.map(i => i.name + '×' + i.qty), pos: e.position.map(v => +v.toFixed(2)) }));`);
  const probe = id => gm(`
    const v = app.scenes.view('${id}');
    const root = v.content || v.root.children[0];
    const sack = root?.children?.[0], model = root?.children?.[1];
    let meshes = 0; model?.traverse(o => { if (o.isMesh) meshes++; });
    return { sackVisible: !!sack?.visible, modelVisible: !!model?.visible, meshes, tagged: (() => { let ok = true; model?.traverse(o => { if (o.isMesh && o.userData.entityId !== '${id}') ok = false; }); return ok; })() };`);
  const waitModel = async id => { for (let i = 0; i < 60; i++) { const p = await probe(id); if (p.modelVisible) return p; await page.waitForTimeout(500); } return probe(id); };
  const itemId = name => pl(`return app.inventory.get('${I.tok}').items.find(i => i.name === ${JSON.stringify(name)}).id;`);

  // 1) 1 item → modelo real (a garrafa fica deitada); mede
  await page.waitForTimeout(22000); // o pré-carregamento dos módulos acontece ~15 s depois de abrir a mesa (como numa sessão de verdade)
  const bid = await itemId('Garrafa de vinho');
  let d1;
  out.measure1 = await measure('largar garrafa (1º modelo no chão)', async () => { d1 = await pl(`return await t(() => app.inventory.drop('${I.tok}', '${bid}', 1, [1.5, 0, 0], { as: '${I.tok}' }));`); });
  out.drop1 = d1.ok;
  await page.waitForTimeout(800);
  const g1 = await ground();
  out.ground1 = g1;
  const e1 = g1[0]?.id;
  out.model1 = e1 ? await waitModel(e1) : null;
  await look(1.5, 0);
  await page.screenshot({ path: `${outDir}/x5c1-ground-1.png` });

  // 2) outro item no MESMO ponto (≤ 0,4 m) → junta na mesma entidade; a vista vira o saco
  const rid = await itemId('Rubi');
  const d2 = await pl(`return await t(() => app.inventory.drop('${I.tok}', '${rid}', 1, [1.6, 0, 0.1], { as: '${I.tok}' }));`);
  await page.waitForTimeout(1500);
  out.ground2 = await ground();
  out.drop2 = d2;
  out.view2 = e1 ? await probe(e1) : null;
  await page.screenshot({ path: `${outDir}/x5c1-ground-2.png` });

  // controle A/B (mesma rodada, mesmo mecanismo): item SEM modelo (fica saco) × 2º item COM modelo (módulos já carregados)
  const cid = await itemId('Coisa qualquer');
  out.measureCtl = await measure('controle: item sem modelo (saco)', async () => { await pl(`return await t(() => app.inventory.drop('${I.tok}', '${cid}', 1, [-2, 0, 2], { as: '${I.tok}' }));`); });
  const crid = await itemId('Coroa antiga');
  out.measureModel = await measure('2º modelo no chão (coroa)', async () => { await pl(`return await t(() => app.inventory.drop('${I.tok}', '${crid}', 1, [-2, 0, -2], { as: '${I.tok}' }));`); });
  await page.waitForTimeout(1500);

  // 3) item longe (> 0,4 m) → outra entidade; arma (modelo async) e moedas
  const aid = await itemId('Adaga');
  await pl(`return await t(() => app.inventory.drop('${I.tok}', '${aid}', 1, [3.2, 0, 0], { as: '${I.tok}' }));`);
  const mid = await itemId('Peças de ouro');
  await pl(`return await t(() => app.inventory.drop('${I.tok}', '${mid}', 30, [-1.5, 0, 1.2], { as: '${I.tok}' }));`);
  await page.waitForTimeout(1500);
  out.ground3 = await ground();
  const ids3 = out.ground3.filter(g => g.n === 1 && !/Coisa/.test(g.name)).map(g => g.id);
  out.models3 = [];
  for (const id of ids3) out.models3.push(await waitModel(id));
  await look(1.2, 0.3);
  await page.screenshot({ path: `${outDir}/x5c1-ground-3.png` });

  // 4) pegar continua funcionando: pilha (2 itens) pela mochila; adaga com actions.pickUp (vai para a mão)
  await pl(`await t(() => st.updateEntity('${I.tok}', { position: [1.5, 0, 0.8] })); await wait(500); return 1;`).catch(() => { });
  out.pickPile = await pl(`return await t(() => s.request('inv.pickStow', { sceneId: st.viewSceneId, tokenId: '${I.tok}', propId: '${e1}', meta: {} }));`);
  const dag = out.ground3.find(g => g.items.join().includes('Adaga'));
  out.pickDagger = dag ? await pl(`await t(() => st.updateEntity('${I.tok}', { position: [3.0, 0, 0.8] })); await wait(500); return await t(() => s.request('actions.pickUp', { sceneId: st.viewSceneId, tokenId: '${I.tok}', propId: '${dag.id}', meta: { name: 'Adaga', icon: '🗡️' } }));`) : null;
  out.afterPick = await gm(`await wait(700); const t = st.entity('${I.tok}'); return { inv: app.inventory.get('${I.tok}').items.map(i => i.name + '×' + i.qty), held: t.held?.name ?? null, sacks: Object.values(st.scene.entities).filter(e => e.primitive === 'pack:sack').length };`);

  // 5) baú com conteúdo (já tem 4 itens): mede a abertura
  out.measureChestEmpty = await measure('controle: abrir baú VAZIO', async () => { await gm(`await st.interact('${I.chest2}', 'open'); const D = await import('/js/ui/dom.js'); await wait(1500); D.closeWindow('inv-${I.chest2}'); return 1;`); });
  out.measureChestCold = await measure('abrir baú com conteúdo (1ª vez)', async () => { await gm(`await st.interact('${I.chest}', 'open'); const D = await import('/js/ui/dom.js'); await wait(1500); D.closeWindow('inv-${I.chest}'); return 1;`); });
  await gm(`await st.interact('${I.chest}', 'close'); await wait(1500); return 1;`);
  out.measure2 = await measure('reabrir baú com conteúdo', async () => { await gm(`await st.interact('${I.chest}', 'open'); const D = await import('/js/ui/dom.js'); await wait(1500); D.closeWindow('inv-${I.chest}'); return 1;`); });
  await look(-4, 0);
  await page.screenshot({ path: `${outDir}/x5c1-ground-chest.png` });

  out.pass = out.drop1 === true && out.ground1.length === 1 && out.model1?.modelVisible === true && out.model1?.sackVisible === false && out.model1?.meshes > 0 && out.model1?.tagged
    && out.ground2.length === 1 && out.ground2[0].n === 2 && /Itens largados/.test(out.ground2[0].name) && out.view2?.sackVisible === true && out.view2?.modelVisible === false
    && out.ground3.length === 5 && out.models3.length === 3 && out.models3.every(m => m.modelVisible && m.meshes > 0)
    && out.pickPile.ok && out.pickDagger?.ok && out.afterPick.held === 'Adaga' && out.afterPick.sacks === 3
    && out.measure2.slow <= out.measureChestEmpty.slow + 1 && out.measure2.newPrograms === 0 && out.measureModel.slow <= out.measureCtl.slow + 1 && out.measureModel.newPrograms <= out.measureCtl.newPrograms + 2;
  out.errors = msgs.filter(m => /error|pageerror/i.test(m)).slice(0, 8);
  return out;
};
