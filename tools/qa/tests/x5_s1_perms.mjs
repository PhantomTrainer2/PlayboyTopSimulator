// V8 S1 — 1.1c (trava de ficha + condições só do mestre), 1.2d (listas de tokens), 1.3a (jogador não cria 2D) e
// 1.3b (sem aba de equipamento com preço para o jogador). A jogadora tenta tudo pelo console: o SERVIDOR é quem recusa.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms));
    const t = async (f) => { try { const r = await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };`;
  const gm = async code => { const x = await mainEval(page, pre + code); return x.ok ? x.r : { err: x.e }; };
  const pl = async code => { const x = await mainEval(P.page, pre + code); return x.ok ? x.r : { err: x.e }; };

  out.setup = await gm(`
    const { createEntity, createScene } = await import('/js/shared/entities.js'); const { createActorData } = await import('/js/ui/sheet.js');
    await s.request('room.settings', { changes: { defaultSystem: 'dnd5e' } }); await wait(200);
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const sys = st.system('dnd5e'); const base = createActorData(sys, 'personagem');
    const a1 = (await s.request('actor.create', { actor: { name: 'Heroína', systemId: 'dnd5e', type: base.type, data: base.data, ownerIds: [pid], visibility: 'owners' } })).id;
    const a2 = (await s.request('actor.create', { actor: { name: 'Sem token', systemId: 'dnd5e', type: base.type, data: base.data, ownerIds: [pid], visibility: 'owners' } })).id;
    const r = await st.createEntities([createEntity('token', { name: 'Heroína', actorId: a1, position: [0, 0, 0], ownerIds: [pid] }), createEntity('token', { name: 'Goblin', position: [3, 0, 0], disposition: 'hostile' })]);
    const sB = (await s.request('scene.create', { scene: { name: 'Cena B' } })).id;
    await s.request('entity.create', { sceneId: sB, entity: createEntity('token', { name: 'Orc distante', position: [1, 0, 1] }) });
    await wait(800);
    return { pid, a1, a2, tok: r.ids[0], gob: r.ids[1], sB };`);
  const { a1, a2, tok, sB } = out.setup;
  await P.page.waitForTimeout(1500);

  // ---------------- 1.1c: ficha livre (antes da trava), condições
  out.free = await pl(`
    const a = ${JSON.stringify(a1)};
    return { edit: await t(() => s.request('actor.update', { id: a, changes: { 'data.nivel': 2 } })),
      spend: await t(() => s.request('actor.applyDelta', { id: a, path: 'data.pv.value', delta: -1 })),
      setLockSelf: await t(() => s.request('actor.update', { id: a, changes: { sheetLocked: true } })),
      lockedAfter: !!st.actor(a).sheetLocked,
      addCondFx: await t(() => s.request('actor.update', { id: a, changes: { effects: [{ id: 'fx1', conditionId: 'envenenado', label: 'Envenenado', icon: '☠️', rounds: null }] } })),
      addToken: await t(() => s.request('entity.update', { sceneId: st.viewSceneId, id: ${JSON.stringify(tok)}, changes: { effects: [{ id: 'fx2', conditionId: 'cego', label: 'Cego' }] } })),
      selfKill: await t(() => s.request('actor.update', { id: a, changes: { effects: [{ id: 'fxd', conditionId: 'dead', label: 'Morto', icon: '💀' }] } })) };`);
  // limpa o auto-gravado (a morte própria é permitida) para os próximos testes
  await gm(`await s.request('actor.update', { id: ${JSON.stringify(a1)}, changes: { effects: [] } }); await wait(200);`);

  // ---------------- trava
  await gm(`await s.request('actor.update', { id: ${JSON.stringify(a1)}, changes: { sheetLocked: true } }); await wait(500);`);
  out.locked = await pl(`
    const a = ${JSON.stringify(a1)};
    return { locked: !!st.actor(a).sheetLocked,
      edit: await t(() => s.request('actor.update', { id: a, changes: { 'data.nivel': 9 } })),
      heal: await t(() => s.request('actor.applyDelta', { id: a, path: 'data.pv.value', delta: 5 })),
      spend: await t(() => s.request('actor.applyDelta', { id: a, path: 'data.pv.value', delta: -1 })),
      unlockSelf: await t(() => s.request('actor.update', { id: a, changes: { sheetLocked: false } })),
      selfKill: await t(() => s.request('actor.update', { id: a, changes: { effects: [{ id: 'fxd2', conditionId: 'dead', label: 'Morto' }] } })),
      tokenFx: await t(() => s.request('entity.update', { sceneId: st.viewSceneId, id: ${JSON.stringify(tok)}, changes: { effects: [{ id: 'fx3', conditionId: 'morto', label: 'Morto' }] } })),
      nivel: st.actor(a).data.nivel, stillLocked: !!st.actor(a).sheetLocked };`);
  // UI com ficha travada
  out.lockedUI = await pl(`
    window.vtt.openSheet(${JSON.stringify(a1)}); await wait(800);
    const sheet = document.querySelector('.sheet-win .sheet');
    return { readonly: sheet?.classList.contains('readonly'), banner: !!sheet?.querySelector('.sh-lock-banner'), inputsDisabled: [...sheet.querySelectorAll('input.sh-input:not(.sh-skill-search)')].filter(i => !i.readOnly && !i.disabled).length,
      toolbar: [...document.querySelectorAll('.sheet-win .sheet-toolbar button')].map(b => b.textContent.trim()), condAdd: !!sheet.querySelector('.sh-cond-add') };`);
  await P.page.screenshot({ path: `${outDir}/x5s1-locked-player.png` });
  // o mestre libera: a ficha aberta do jogador volta a ser editável na hora, mas SEM adicionar condição
  await gm(`await s.request('actor.update', { id: ${JSON.stringify(a1)}, changes: { sheetLocked: false } }); await wait(700);`);
  out.unlockedUI = await pl(`
    const sheet = document.querySelector('.sheet-win .sheet');
    return { editable: sheet?.classList.contains('editable'), banner: !!sheet?.querySelector('.sh-lock-banner'), condAdd: !!sheet?.querySelector('.sh-cond-add'),
      toolbarCond: [...document.querySelectorAll('.sheet-win .sheet-toolbar button')].some(b => /Condi/.test(b.textContent)),
      edit: await t(() => s.request('actor.update', { id: ${JSON.stringify(a1)}, changes: { 'data.nivel': 3 } })) };`);
  out.condUI = await pl(`
    const toasts0 = document.querySelectorAll('.toast').length; app.conditionsDialog(${JSON.stringify(tok)}); await wait(200);
    const dlg = !!document.querySelector('[id^="win-cond-"], .win[data-id^="cond-"]');
    const menu = (() => { const e = st.entity(${JSON.stringify(tok)}); return app.contextMenuProviders.length >= 0; })();
    const hud = document.querySelector('.chud-cond-btn');
    return { dialogOpened: dlg, hudBtn: !!hud };`);
  out.gmCondUI = await gm(`
    window.vtt.openSheet(${JSON.stringify(a1)}); await wait(700);
    const sheet = document.querySelector('.sheet-win .sheet');
    return { condAdd: !!sheet?.querySelector('.sh-cond-add'), toolbarCond: [...document.querySelectorAll('.sheet-win .sheet-toolbar button')].some(b => /Condi/.test(b.textContent)), lockBtn: [...document.querySelectorAll('.sheet-win .sheet-toolbar button')].some(b => /Travar|Travada/.test(b.textContent)) };`);

  // ---------------- 1.1c (regras): tique de rodada, habilidade de classe com condição, rota classes.cond
  await gm(`
    const a = ${JSON.stringify(a1)};
    await s.request('actor.update', { id: a, changes: { effects: [{ id: 'fxa', conditionId: 'lento', label: 'Lento', icon: '🐌', rounds: 2 }, { id: 'fxb', conditionId: 'cego', label: 'Cego', icon: '🙈', rounds: null }] } });
    await s.request('combat.update', { changes: { active: true, round: 1, turn: 0, combatants: [{ id: 'cb1', tokenId: ${JSON.stringify(tok)}, actorId: a, name: 'Heroína', initiative: 10 }] } });
    await s.request('actor.update', { id: a, changes: { sheetLocked: true } }); await wait(600);`);
  out.tick = await pl(`
    const a = ${JSON.stringify(a1)}; const cb = { id: 'cb1', actorId: a, tokenId: ${JSON.stringify(tok)}, name: 'Heroína' };
    const fx = () => (st.actor(a).effects || []).map(f => f.conditionId + ':' + f.rounds).join(',');
    const r = { antes: fx() };
    r.erro1 = await t(() => app.combat._tickEffects(cb)); await wait(500); r.depois1 = fx();
    r.erro2 = await t(() => app.combat._tickEffects(cb)); await wait(500); r.depois2 = fx();
    r.livre = await t(() => s.request('actor.update', { id: a, changes: { effects: [{ id: 'fxb', conditionId: 'cego', label: 'Cego', icon: '🙈', rounds: 9 }] } }));
    r.remover = await t(() => s.request('actor.update', { id: a, changes: { effects: [] } }));
    return r;`);
  await gm(`await s.request('actor.update', { id: ${JSON.stringify(a1)}, changes: { sheetLocked: false, effects: [] } });
    await s.request('combat.update', { changes: { active: false } });
    await s.request('entity.update', { sceneId: st.viewSceneId, id: ${JSON.stringify(tok)}, changes: { class: { id: 'guerreiro', level: 1, active: {} } } }); await wait(600);`);
  out.setup.nc = (await gm(`const { createEntity } = await import('/js/shared/entities.js'); const r = await st.createEntities([createEntity('token', { name: 'SemClasse', position: [1, 0, 2], ownerIds: [${JSON.stringify(out.setup.pid)}] })]); await wait(700); return r.ids[0];`));
  await P.page.waitForTimeout(500);
  out.classCond = await pl(`
    const R = await import('/js/classes/rules.js'); const gob = ${JSON.stringify(out.setup.gob)}; const me = ${JSON.stringify(tok)};
    const fx = id => ((st.actor(st.entity(id).actorId)?.effects) || st.entity(id).effects || []).map(f => f.conditionId + ':' + f.rounds).join(',');
    const r = {};
    r.habilidade = await t(() => R.applyCond(app, gob, { id: 'lento', label: 'Lento', icon: '🐌', rounds: 3 }, me)); await wait(600); r.npcFx = fx(gob);
    const call = (c, o = {}) => t(() => s.request('classes.cond', { sceneId: st.viewSceneId, casterId: me, targetId: gob, cond: c, ...o }));
    r.morto = await call({ id: 'morto', label: 'Morto' });
    r.inconsciente = await call({ id: 'Inconsciente', label: 'x' });
    r.semClasse = await t(() => s.request('classes.cond', { sceneId: st.viewSceneId, casterId: ${JSON.stringify(out.setup.nc)}, targetId: gob, cond: { id: 'lento' } }));
    r.casterAlheio = await t(() => s.request('classes.cond', { sceneId: st.viewSceneId, casterId: gob, targetId: me, cond: { id: 'lento' } }));
    r.idRuim = await call({ id: 'a b;<' });
    return r;`);
  await gm(`await s.request('entity.update', { sceneId: st.viewSceneId, id: ${JSON.stringify(out.setup.gob)}, changes: { position: [200, 0, 0] } }); await wait(600);`);
  out.classFar = await pl(`return await t(() => s.request('classes.cond', { sceneId: st.viewSceneId, casterId: ${JSON.stringify(tok)}, targetId: ${JSON.stringify(out.setup.gob)}, cond: { id: 'lento', rounds: 2 } }));`);
  out.freeEdit = await pl(`return await t(() => s.request('entity.update', { sceneId: st.viewSceneId, id: ${JSON.stringify(out.setup.gob)}, changes: { effects: [{ id: 'z', conditionId: 'cego' }] } }));`);
  await gm(`await s.request('entity.update', { sceneId: st.viewSceneId, id: ${JSON.stringify(out.setup.gob)}, changes: { position: [3, 0, 0] } }); await wait(300);`);

  // ---------------- 1.3a: criar personagens
  out.create = await pl(`
    const { createEntity } = await import('/js/shared/entities.js');
    const sid = st.viewSceneId;
    const mk = actorId => s.request('entity.create', { sceneId: sid, entity: createEntity('token', { name: 'Novo', position: [5, 0, 5], actorId }) });
    return { second: await t(() => mk(${JSON.stringify(a1)})), noActor: await t(() => mk(null)), first: await t(() => mk(${JSON.stringify(a2)})), firstAgain: await t(() => mk(${JSON.stringify(a2)})) };`);
  out.menu = await pl(`
    const THREE = await import('three');
    app._contextMenu({ entity: null, x: 300, y: 300, point: new THREE.Vector3(2, 0, 2) }); await wait(150);
    const items = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(x => x.textContent.trim()); document.querySelector('.ctx-menu')?.remove();
    return items;`);
  out.menuGM = await gm(`
    const THREE = await import('three');
    app._contextMenu({ entity: null, x: 300, y: 300, point: new THREE.Vector3(2, 0, 2) }); await wait(150);
    const items = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(x => x.textContent.trim()); document.querySelector('.ctx-menu')?.remove();
    return items;`);

  // ---------------- 1.3b: criador de personagem
  out.creatorP = await pl(`
    await app.openCharacterCreator({ tokenId: ${JSON.stringify(tok)} }); await wait(1200);
    const tabs = [...document.querySelectorAll('.cc2-right .tabs button, .cc2 .tab-btn, .cc2 [role=tab]')].map(b => b.textContent.trim());
    return { tabs, hasEquip: tabs.some(x => /Equipamento/.test(x)), hasRace: tabs.some(x => /Ra[çc]a/.test(x)) };`);
  await P.page.screenshot({ path: `${outDir}/x5s1-creator-player.png` });
  await pl(`(await import('/js/ui/dom.js')).closeWindow('char-creator'); document.querySelectorAll('.win').forEach(w => w.querySelector('.win-close')?.click());`);
  out.creatorGM = await gm(`
    await app.openCharacterCreator({ tokenId: ${JSON.stringify(tok)} }); await wait(1200);
    const tabs = [...document.querySelectorAll('.cc2-right .tabs button, .cc2 .tab-btn, .cc2 [role=tab]')].map(b => b.textContent.trim());
    return { hasEquip: tabs.some(x => /Equipamento/.test(x)) };`);

  // ---------------- 1.2d: listas de tokens
  out.listGM = await gm(`
    const tab = [...document.querySelectorAll('.sidebar .tab')].find(b => /Tokens/.test(b.title)); tab?.click(); await wait(400);
    const names = () => [...document.querySelectorAll('.token-list .token-name')].map(x => x.textContent.trim());
    const sel = [...document.querySelectorAll('.panel-toolbar select')].find(x => [...x.options].some(o => /Campanha/.test(o.textContent)));
    const scene = names();
    sel.value = 'campaign'; sel.dispatchEvent(new Event('change')); await wait(300);
    const camp = names(); const where = [...document.querySelectorAll('.token-list .token-where')].map(x => x.textContent.trim()).filter(x => /🗺️/.test(x));
    return { hasScope: !!sel, scene, camp, where };`);
  out.listP = await pl(`
    const tabs = [...document.querySelectorAll('.sidebar .tab')].map(b => b.title);
    const mine = [...document.querySelectorAll('.sidebar .tab')].find(b => /Meus tokens/.test(b.title)); mine?.click(); await wait(500);
    return { tabs, hasMine: !!mine, rows: [...document.querySelectorAll('.token-list .token-name')].map(x => x.textContent.trim()), myTokens: st.myTokens().map(e => e.name) };`);

  const L = out.locked, F = out.free;
  const no = x => typeof x === 'string' && x.startsWith('ERRO');
  const ok = x => x === 'OK';
  out.errors = msgs.filter(m => !/favicon|WebGL|GPU|net::ERR|Failed to load resource|Sem permiss|travou|Só o mestre|Longe/i.test(m)).slice(0, 5);
  out.checks = {
    livre_edita: ok(F.edit) && ok(F.spend),
    jogador_nao_trava_sozinho: !F.lockedAfter,
    condicao_do_jogador_recusada: no(F.addCondFx) && no(F.addToken),
    morte_propria_por_regra: ok(F.selfKill),
    travada_servidor: L.locked && no(L.edit) && no(L.heal) && ok(L.spend) && no(L.unlockSelf) && no(L.selfKill) && no(L.tokenFx) && L.nivel !== 9 && L.stillLocked,
    travada_ui: out.lockedUI.readonly && out.lockedUI.banner && out.lockedUI.inputsDisabled === 0 && !out.lockedUI.condAdd,
    libera_ao_vivo: out.unlockedUI.editable && !out.unlockedUI.banner && ok(out.unlockedUI.edit),
    jogador_sem_botao_condicoes: !out.unlockedUI.condAdd && !out.unlockedUI.toolbarCond && !out.condUI.dialogOpened,
    mestre_com_condicoes_e_trava: out.gmCondUI.condAdd && out.gmCondUI.toolbarCond && out.gmCondUI.lockBtn,
    sem_criar_2d_menu: !out.menu.some(x => /Novo personagem 2D/.test(x)) && out.menuGM.some(x => /Novo personagem 2D/.test(x)),
    sem_criar_2d_servidor: no(out.create.second) && no(out.create.noActor) && no(out.create.firstAgain),
    primeiro_token_proprio_ok: ok(out.create.first),
    sem_aba_equipamento_jogador: !out.creatorP.hasEquip && out.creatorGM.hasEquip,
    mestre_filtro_campanha: out.listGM.hasScope && out.listGM.camp.includes('Orc distante') && !out.listGM.scene.includes('Orc distante') && out.listGM.where.length > 0,
    tique_de_rodada: out.tick.antes === 'lento:2,cego:null' && ok(out.tick.erro1) && out.tick.depois1 === 'lento:1,cego:null' && ok(out.tick.erro2) && out.tick.depois2 === 'cego:null' && no(out.tick.livre) && no(out.tick.remover),
    habilidade_aplica_condicao: ok(out.classCond.habilidade) && out.classCond.npcFx === 'lento:3',
    classes_cond_recusa: no(out.classCond.morto) && no(out.classCond.inconsciente) && no(out.classCond.semClasse) && no(out.classCond.casterAlheio) && no(out.classCond.idRuim) && no(out.classFar),
    edicao_livre_recusada: no(out.freeEdit),
    jogador_so_os_seus: out.listP.hasMine && !out.listP.tabs.some(x => /^Tokens$/.test(x)) && out.listP.rows.length === out.listP.myTokens.length && out.listP.rows.includes('Heroína') && !out.listP.rows.includes('Goblin'),
    sem_erros: out.errors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
