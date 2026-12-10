// V8 C2 (2.4d) — vaso/pia quebrados: cacos 3D persistentes + toco de cano com o jato saindo da PONTA; sem programa de shader novo;
// jogador sem ferramenta não conserta; com ferramenta + teste (verificado no servidor) conserta; mestre conserta direto.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = {}, checks = [];
  const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); };
  const P = await joinAsPlayer(browser, base, roomId, 'Encanadora', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms)); const t = async f => { try { const r = await f(); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; } }; `;
  const gm = (code, t) => ev(page, PRE + code, t);
  const pl = (code, t) => ev(P.page, PRE + code, t);
  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js'); const { createActorData } = await import('/js/ui/sheet.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    await s.request('room.settings', { changes: { defaultSystem: 'dnd5e' } }); await wait(200);
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const sys = st.system('dnd5e'); const base = createActorData(sys, 'personagem');
    const a1 = (await s.request('actor.create', { actor: { name: 'Encanadora', systemId: 'dnd5e', type: base.type, data: base.data, ownerIds: [pid], visibility: 'owners' } })).id;
    await s.request('actor.update', { id: a1, changes: { 'data.atributos.des': 30 } });
    const mk = (id, x, z, rot = 0) => primitiveEntities(id, [x, 0, z], { rotY: rot })[0];
    const list = [createEntity('wall', { name: 'Parede', a: [-3, -0.4], b: [8, -0.4], height: 3, thickness: 0.2, material: 'brick' }), mk('pack:toilet', 0, 0), mk('pack:sink-bathroom', 3, 0), mk('pack:fire-hydrant', 6, 1),
      createEntity('token', { name: 'Encanadora', actorId: a1, position: [0, 0, 1.6], ownerIds: [pid] })];
    const r = await st.createEntities(list);
    await wait(2500);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const ids = r.ids; const by = p => ids.find(id => st.entity(id)?.primitive === p);
    return { toilet: by('pack:toilet'), sink: by('pack:sink-bathroom'), hyd: by('pack:fire-hydrant'), tok: ids[ids.length - 1], a1 };`);
  const I = out.setup;
  await P.page.waitForTimeout(1500);
  out.warm0 = await settleWarm(page);
  out.progs0 =await gm(`return app.engine.renderer.info.programs.length;`);

  // 1) quebra o vaso e a pia (dano grande pelo caminho normal) — o hidrante fica para o conserto do mestre
  await gm(`await st.interact('${I.toilet}', 'damage', 500); await st.interact('${I.sink}', 'damage', 500); await wait(3500); return 1;`);
  out.wreck = await gm(`return { toilet: st.entity('${I.toilet}')?.wreck?.s, sink: st.entity('${I.sink}')?.wreck?.s };`);
  ck('vaso e pia quebraram', out.wreck.toilet === 'broken' && out.wreck.sink === 'broken', out.wreck);
  const probe = id => `
    const v = app.scenes.view('${id}'); const g = v?.root.children.find(c => c.name === 'v8-wreck');
    if (!g) return { has: false, hidden: v?.content?.visible === false };
    const meshes = g.children.filter(c => c.isMesh); const sh = meshes[0], pm = meshes[1];
    sh.geometry.computeBoundingBox(); const bb = sh.geometry.boundingBox;
    const pos = v.root.position.toArray();
    const e = st.entity('${id}');
    return { has: true, hidden: v.content?.visible === false, meshes: meshes.length, shardTris: sh.geometry.attributes.position.count / 3, shardMinY: bb.min.y, shardMaxY: bb.max.y, pipe: !!pm, pickable: v.pickables.includes(g), tag: g.userData.entityId === '${id}', pos, wreckT: e.wreck?.t };`;
  out.toiletView = await gm(probe(I.toilet)); out.sinkView = await gm(probe(I.sink));
  ck('cacos + cano no vaso (e o modelo fica escondido)', out.toiletView.has && out.toiletView.hidden && out.toiletView.pipe && out.toiletView.shardTris >= 20 && out.toiletView.shardMinY > -0.01 && out.toiletView.shardMaxY < 0.15, out.toiletView);
  ck('cacos + cano na pia', out.sinkView.has && out.sinkView.pipe, out.sinkView);
  ck('cacos clicáveis (pickables)', out.toiletView.pickable && out.toiletView.tag, out.toiletView);
  out.warm1 = await settleWarm(page);
  out.progs1 = await gm(`return app.engine.renderer.info.programs.length;`);
  ck('nenhum programa de shader novo ao quebrar', out.progs1 === out.progs0 && out.warm0?.settled !== false && out.warm1?.settled !== false, { antes: out.progs0, depois: out.progs1, warm0: out.warm0, warm1: out.warm1 });

  // 2) o jato sai da ponta do cano: pipeOf (world) coincide com a malha do cano; e há inundação no servidor
  out.pipe = await gm(`
    const { pipeOf } = await import('/js/bathroom/model.js');
    const e = st.entity('${I.toilet}'); const p = pipeOf(e);
    const v = app.scenes.view('${I.toilet}'); const g = v.root.children.find(c => c.name === 'v8-wreck'); const pm = g.children[1];
    pm.geometry.computeBoundingBox(); const top = pm.geometry.boundingBox.max.clone(); v.root.updateMatrixWorld(true); const w = top.applyMatrix4(v.root.matrixWorld);
    const se = st.entity('${I.sink}'); const ps = pipeOf(se);
    return { tip: p.tip, base: p.base, meshTopY: w.y, tipY: p.tip[1], sinkTip: ps.tip, sinkDir: ps.dir };`);
  ck('ponta do cano (pipeOf) = topo da malha do cano', Math.abs(out.pipe.meshTopY - out.pipe.tipY) < 0.04 && out.pipe.tipY > 0.2, out.pipe);
  await gm(`app.cameras.flyTo([0.2, 1.3, 1.9], [0, 0.25, 0], 0.05); await wait(1800); return 1;`);
  await page.screenshot({ path: `${outDir}/x5c2-leaks-toilet-gm.png` });
  await gm(`app.cameras.flyTo([3.1, 1.3, 1.7], [3, 0.5, 0], 0.05); await wait(1500); return 1;`);
  await page.screenshot({ path: `${outDir}/x5c2-leaks-sink-gm.png` });
  out.floods = await gm(`await wait(2500); const L = Object.values(st.scene.entities).find(e => e.kind === 'filth'); return { floods: Object.keys(L?.floods || {}), toilet: !!L?.floods?.['${I.toilet}'], sink: !!L?.floods?.['${I.sink}'] };`);
  ck('água se espalha pelo servidor (vaso e pia)', out.floods.toilet && out.floods.sink, out.floods);
  // clique: o raio sobre os cacos acha o vaso
  out.pick = await gm(`
    app.cameras.flyTo([0.1, 1.6, 1.4], [0, 0.1, 0], 0.05); await wait(1200);
    const v = app.scenes.view('${I.toilet}'); const g = v.root.children.find(c => c.name === 'v8-wreck'); const sh = g.children[0];
    sh.geometry.computeBoundingSphere(); const c = sh.geometry.boundingSphere.center.clone(); v.root.updateMatrixWorld(true); sh.localToWorld(c);
    const cam = app.engine.camera; cam.updateMatrixWorld(true); const ndc = c.clone().project(cam);
    const hit = app.scenes.pick({ x: ndc.x, y: ndc.y, isVector2: true, set() { return this; }, clone() { return this; } });
    return { ndc: [ndc.x, ndc.y], id: hit?.id || null, hitObj: hit?.object?.parent?.name || hit?.object?.name || null };`);
  ck('clicar nos cacos seleciona o vaso', out.pick.id === I.toilet, out.pick);

  // 3) quem entra depois (equivale a recarregar) vê os cacos: estado derivado
  const P2 = await joinAsPlayer(browser, base, roomId, 'Tardia', msgs);
  await P2.page.waitForTimeout(3000);
  const late = await ev(P2.page, PRE + probe(I.toilet));
  ck('quem entra depois vê os cacos (persistem)', late.has && late.pipe && late.wreckT === out.toiletView.wreckT, late);
  await P2.page.screenshot({ path: `${outDir}/x5c2-leaks-late.png` });
  await P2.ctx.close();

  // 4) jogador sem ferramenta não conserta (servidor)
  const rep = (extra = '') => pl(`return await t(() => s.request('leak.repair', { sceneId: st.viewSceneId, id: '${I.toilet}', tokenId: '${I.tok}' ${extra} }));`);
  out.noTool = await rep();
  ck('sem ferramenta: recusado pelo servidor', out.noTool.ok === false && /ferramenta/i.test(out.noTool.e || ''), out.noTool);
  out.menuNoTool = await pl(`const e = st.entity('${I.toilet}'); const items = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } }); return items.filter(x => x.label && /Consertar/.test(x.label)).map(x => x.label + (x.disabled ? ' [off]' : ''));`);
  ck('menu do jogador mostra consertar desabilitado (sem ferramenta)', out.menuNoTool.length === 1 && /off/.test(out.menuNoTool[0]), out.menuNoTool);
  out.menuGm = await gm(`const e = st.entity('${I.toilet}'); const items = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } }); return items.filter(x => x.label && /onsert/.test(x.label)).map(x => x.label);`);
  ck('menu do mestre: UMA ação "Consertar (mestre)"', out.menuGm.length === 1 && /mestre/.test(out.menuGm[0]), out.menuGm);

  // 5) com ferramenta: longe → recusa; rolagem falsa → recusa; teste de verdade → conserta
  await gm(`await app.inventory.add('${I.tok}', { kind: 'generic', name: 'Caixa de ferramentas', icon: '🧰', qty: 1, weight: 4, data: { tool: 'repair' } }); await wait(600); return 1;`);
  await gm(`await st.updateEntity('${I.tok}', { position: [-6, 0, 6] }); await wait(500); return 1;`);
  out.far = await rep(`, rollId: 'x', skipped: true`);
  ck('com ferramenta mas longe: recusado', out.far.ok === false && /perto/i.test(out.far.e || ''), out.far);
  await gm(`await st.updateEntity('${I.tok}', { position: [0, 0, 1.6] }); await wait(600); return 1;`);
  out.forged = await rep(`, rollId: 'rolagem-falsa'`);
  ck('rolagem forjada: recusada', out.forged.ok === false && /teste/i.test(out.forged.e || ''), out.forged);
  let done = null, tries = 0;
  while (!done && tries < 5) {
    tries++;
    const r = await pl(`
      const tok = st.entity('${I.tok}'); const e = st.entity('${I.toilet}');
      const sk = app.rules.skill('${I.tok}', 'repair');
      const ck = await app.rules.check('${I.tok}', 'repair', { action: 'repair', dc: 12, force: true, label: 'Consertar o vaso' });
      let rq = null;
      if (ck.ok) rq = await t(() => s.request('leak.repair', { sceneId: st.viewSceneId, id: '${I.toilet}', tokenId: '${I.tok}', rollId: ck.rollId, skipped: !!ck.skipped }));
      return { mod: sk?.mod ?? null, label: sk?.label || null, ck: { ok: ck.ok, skipped: ck.skipped, total: ck.total, natural: ck.natural, rollId: !!ck.rollId }, rq };`, 30000);
    out['repair' + tries] = r;
    if (r.rq?.ok) done = r;
    else await P.page.waitForTimeout(2600);
  }
  ck('com ferramenta + teste (d20+10 vs CD 12) o servidor conserta', !!done && done.ck.rollId && !done.ck.skipped, out.repair1);
  await page.waitForTimeout(2500);
  out.afterRepair = await gm(`const e = st.entity('${I.toilet}'); const v = app.scenes.view('${I.toilet}'); const L = Object.values(st.scene.entities).find(x => x.kind === 'filth');
    return { wreck: e.wreck ?? null, shut: e.bath?.shut ?? null, group: !!v.root.children.find(c => c.name === 'v8-wreck'), contentVisible: v.content?.visible !== false, flood: !!L?.floods?.['${I.toilet}'], collider: e.collider };`);
  ck('vaso restaurado: sem cacos, modelo de volta, sem jato', out.afterRepair.wreck === null && !out.afterRepair.group && out.afterRepair.contentVisible, out.afterRepair);
  // o mesmo teste não vale duas vezes
  out.reuse = await pl(`return await t(() => s.request('leak.repair', { sceneId: st.viewSceneId, id: '${I.sink}', tokenId: '${I.tok}', rollId: ${JSON.stringify(done?.rq ? 'reuse' : 'x')} }));`);
  await P.page.screenshot({ path: `${outDir}/x5c2-leaks-repaired-pl.png` });

  // 6) mestre conserta direto (pia) e hidrante (rota única); jogador não chama leak.fix
  out.playerFix = await pl(`return await t(() => s.request('leak.fix', { sceneId: st.viewSceneId, id: '${I.sink}' }));`);
  ck('jogador não chama leak.fix', out.playerFix.ok === false && /mestre/i.test(out.playerFix.e || ''), out.playerFix);
  await gm(`await st.interact('${I.hyd}', 'damage', 500); await wait(2500); return 1;`);
  out.hydBroken = await gm(`return st.entity('${I.hyd}')?.wreck?.s ?? null;`);
  out.fixSink = await gm(`return await t(() => s.request('leak.fix', { sceneId: st.viewSceneId, id: '${I.sink}' }));`);
  out.fixHyd = await gm(`return await t(() => s.request('leak.fix', { sceneId: st.viewSceneId, id: '${I.hyd}' }));`);
  await page.waitForTimeout(2500);
  out.afterGm = await gm(`const v = app.scenes.view('${I.sink}'); return { sink: st.entity('${I.sink}')?.wreck ?? null, sinkGroup: !!v.root.children.find(c => c.name === 'v8-wreck'), hyd: st.entity('${I.hyd}')?.wreck ?? null, hydBroken: ${JSON.stringify('x')} };`);
  ck('mestre conserta pia e hidrante com a ação única', out.fixSink.ok && out.fixHyd.ok && out.afterGm.sink === null && !out.afterGm.sinkGroup && out.afterGm.hyd === null && out.hydBroken === 'broken', { out: out.afterGm, hydBroken: out.hydBroken, fixSink: out.fixSink, fixHyd: out.fixHyd });

  const pass = checks.every(c => c.ok);
  return { pass, checks, out, msgs: msgs.slice(0, 20) };
};
