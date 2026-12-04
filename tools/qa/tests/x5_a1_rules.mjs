// V8 A1 — regras de combate: 2.1a (distância antes dos dados), 2.1b (economia de ações), 2.1c (ação livre), 2.1d (Caído).
// Mestre + 1 jogadora. Tudo pelo app de verdade (window.vtt); o servidor é quem recusa nas rotas.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms));
    const ids = ${JSON.stringify({})};`;
  const gm = async code => { const x = await mainEval(page, pre + code, 90000); return x.ok ? x.r : { err: x.e }; };
  const pl = async code => { const x = await mainEval(P.page, pre + code, 90000); return x.ok ? x.r : { err: x.e }; };
  const SPY = `if (!window.__spy) { window.__spy = { toasts: [], rolls: 0 }; const a = window.vtt; const ot = a.toast.bind(a); a.toast = (m, ...r) => { window.__spy.toasts.push(String(m)); return ot(m, ...r); };
    const orf = a.rollFormula.bind(a); a.rollFormula = (...x) => { window.__spy.rolls++; return orf(...x); }; a.settings.dice3d = false; }
    window.__spy.toasts.length = 0; window.__spy.rolls = 0;`;
  const T = ok => (ok ? 'PASS' : 'FAIL');

  // ---------------------------------------------------------------- setup
  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js'); const { createActorData } = await import('/js/ui/sheet.js');
    await s.request('room.settings', { changes: { defaultSystem: 'dnd5e' } }); await wait(200);
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const sys = st.system('dnd5e'); const base = createActorData(sys, 'personagem');
    const a1 = (await s.request('actor.create', { actor: { name: 'Heroína', systemId: 'dnd5e', type: base.type, data: { ...base.data, pv: { value: 30, max: 30 } }, ownerIds: [pid], visibility: 'owners' } })).id;
    const a2 = (await s.request('actor.create', { actor: { name: 'Goblin', systemId: 'dnd5e', type: base.type, data: { ...base.data, pv: { value: 300, max: 300 }, ca: 12 }, ownerIds: [], visibility: 'public' } })).id;
    const r = await st.createEntities([
      createEntity('token', { name: 'Heroína', actorId: a1, position: [0, 0, 0], ownerIds: [pid] }),
      createEntity('token', { name: 'Aliada', position: [1, 0, 1], ownerIds: [pid] }),
      createEntity('token', { name: 'Goblin', actorId: a2, position: [20, 0, 0], disposition: 'hostile' }),
    ]);
    await wait(1200);
    const [H, H2, G] = r.ids;
    await app.arms.equip(H, 'tpl:espada');
    return { pid, a1, a2, H, H2, G };`);
  const { a1, a2, H, H2, G } = out.setup;
  const K = `const H = ${JSON.stringify(H)}, H2 = ${JSON.stringify(H2)}, G = ${JSON.stringify(G)}, a1 = ${JSON.stringify(a1)}, a2 = ${JSON.stringify(a2)};
    const moveG = async (x, z) => { await st.updateEntity(G, { position: [x, 0, z] }); for (let i = 0; i < 60; i++) { await wait(100); const v = app.scenes.view(G); if (v && Math.hypot(v.displayPos.x - x, v.displayPos.z - z) < 0.05) break; } await wait(150); };
    const settle = async (id, x, z) => { for (let i = 0; i < 60; i++) { const v = app.scenes.view(id); if (v && Math.hypot(v.displayPos.x - x, v.displayPos.z - z) < 0.05) return; await wait(100); } };`;
  await P.page.waitForTimeout(1800);
  await mainEval(P.page, pre + K + SPY + ` return 1;`);
  await mainEval(page, pre + K + SPY + ` return 1;`);

  // ---------------------------------------------------------------- 2.1a — portão de distância das rolagens da ficha
  // alvo marcado a 20 m: nenhuma rolagem, nenhum cartão no chat, a mensagem aparece
  out.a_far = await pl(K + SPY + `
    app.interaction.setTargets([G]); await wait(500);
    const chat0 = st.state.chat.length;
    const ctx = app._sheetCtx(st.actor(a1));
    await ctx.roll('1d20 + 3', { flavor: 'Espada longa — ataque corpo a corpo' });
    const rollsCtx = window.__spy.rolls;
    await app.useItem(a1, { name: 'Espada', description: 'Corpo a corpo, alcance 1,5 m.', formula: '1d20 + 3', damage: true });
    const rollsItem = window.__spy.rolls;
    await app.useItem(a1, { name: 'Raio', description: 'Alcance 9 m. Dispara um raio.', formula: '1d10', damage: true });
    // sem alcance conhecido NÃO bloqueia (teste de atributo)
    window.__spy.rolls = 0;
    await ctx.roll('1d20 + 2', { flavor: 'Teste de Acrobacia' });
    const unknownRolled = window.__spy.rolls;
    return { rollsCtx, rollsItem, rollsAfterRaio: window.__spy.rolls - unknownRolled, toasts: [...new Set(window.__spy.toasts)], chatAdded: st.state.chat.length - chat0, unknownRolled };`);
  // o "Teste de Acrobacia" rolou (1) e nada mais; chat só com a rolagem desse teste
  out.a_far.pass = out.a_far.rollsCtx === 0 && out.a_far.rollsItem === 0 && out.a_far.unknownRolled === 1
    && out.a_far.toasts.includes('Longe demais para realizar esta ação') && out.a_far.chatAdded === 1;

  // a 1,5 m rola; magia de 9 m a 5 m rola, a 15 m não
  await gm(K + `await moveG(1.5, 0); return 1;`);
  out.a_near = await pl(K + SPY + `
    const ctx = app._sheetCtx(st.actor(a1));
    await ctx.roll('1d20 + 3', { flavor: 'Espada longa — ataque corpo a corpo' });
    const melee = window.__spy.rolls;
    window.__spy.rolls = 0;
    await app.useItem(a1, { name: 'Espada', description: 'Corpo a corpo, alcance 1,5 m.', formula: '1d20 + 3', damage: true });
    return { melee, item: window.__spy.rolls, toasts: [...window.__spy.toasts] };`);
  out.a_near.pass = out.a_near.melee >= 1 && out.a_near.item >= 1 && out.a_near.toasts.length === 0;
  await gm(K + `await moveG(15, 0); return 1;`);
  out.a_spell = await pl(K + SPY + `
    await app.useItem(a1, { name: 'Raio', description: 'Alcance 9 m. Dispara um raio.', formula: '1d10', damage: true });
    const far = window.__spy.rolls; const t1 = [...window.__spy.toasts]; window.__spy.rolls = 0;
    await app.useItem(a1, { name: 'Flecha', description: 'Alcance 30 m.', formula: '1d6', damage: true });
    return { far, farToasts: t1, ok30: window.__spy.rolls };`);
  out.a_spell.pass = out.a_spell.far === 0 && out.a_spell.farToasts.includes('Longe demais para realizar esta ação') && out.a_spell.ok30 >= 1;

  // ---------------------------------------------------------------- 2.1a — ataque dirigido em ação livre fora do alcance
  await gm(K + `await moveG(20, 0); return 1;`);
  out.a_attack = await pl(K + SPY + `
    const hp0 = st.actor(a2).data.pv.value;
    const r1 = await app.arms.attackTarget(H, G, { approach: false });
    const melee = { res: r1, rolls: window.__spy.rolls, toasts: [...window.__spy.toasts] };
    window.__spy.rolls = 0; window.__spy.toasts.length = 0;
    return { melee, hp0, hp1: st.actor(a2).data.pv.value };`);
  // a jogadora não equipa arma pelo atalho acima se o mestre travou: o mestre equipa a pistola e põe o alvo a 60 m
  await gm(K + `await app.arms.equip(H, 'tpl:pistola'); await moveG(60, 0); return 1;`);
  out.a_attack2 = await pl(K + SPY + `
    await wait(300);
    const r = await app.arms.attackTarget(H, G, { approach: false });
    return { res: r, rolls: window.__spy.rolls, toasts: [...window.__spy.toasts], hp: st.actor(a2).data.pv.value };`);
  if (out.a_attack?.err || out.a_attack2?.err) return { fail: 'a_attack', out };
  out.a_attack.pass = out.a_attack.melee.res === null && out.a_attack.melee.rolls === 0 && out.a_attack.melee.toasts.includes('Longe demais para realizar esta ação') && out.a_attack.hp1 === out.a_attack.hp0;
  out.a_attack2.pass = out.a_attack2.res === null && out.a_attack2.rolls === 0 && out.a_attack2.toasts.includes('Longe demais para realizar esta ação') && out.a_attack2.hp === 300;

  // ---------------------------------------------------------------- 2.1a — habilidade de classe (cliente e servidor)
  out.a_cast = await gm(K + `
    const { CLASSES } = await import('/js/classes/catalog.js');
    let pick = null;
    for (const c of CLASSES) for (const a of c.abilities) if (!pick && a.tgt === 'one' && a.range >= 9 && a.range <= 40 && (a.lvl || 1) <= 1 && a.cond && !a.cost && !(a.slot > 0)) pick = { cls: c.id, ab: a.id, key: a.classId + '--' + a.id, range: a.range, cond: a.cond };
    let pick2 = null;
    for (const c of CLASSES) for (const a of c.abilities) if (!pick2 && a.tgt === 'one' && a.range >= 9 && a.range <= 40 && (a.lvl || 1) <= 1 && a.dmg && !a.cost && !(a.slot > 0)) pick2 = { cls: c.id, ab: a.id, key: a.classId + '--' + a.id, range: a.range };
    const use = pick2 || pick;
    if (use) await app.classes.applyClass(H, use.cls, 5);
    await wait(500);
    return { pick, pick2, hasClass: !!st.entity(H).class };`);
  if (out.a_cast.pick || out.a_cast.pick2) {
    const use = out.a_cast.pick2 || out.a_cast.pick;
    await gm(K + `await app.arms.equip(H, 'tpl:espada'); await moveG(${use.range + 25}, 0); return 1;`);
    out.a_cast2 = await pl(K + SPY + `
      const ab = app.classes.abilityById(${JSON.stringify(use.ab)}, ${JSON.stringify(use.cls)});
      const res = await app.classes.cast(H, ab, { targets: [G] });
      const farCast = { res: res, rolls: window.__spy.rolls, toasts: [...window.__spy.toasts] };
      return farCast;`);
    out.a_cast2.pass = out.a_cast2.res === null && out.a_cast2.rolls === 0 && out.a_cast2.toasts.includes('Longe demais para realizar esta ação');
    // servidor: a rota recusa quem tenta contornar o cliente (alvo além do alcance + 1,5 m)
    if (out.a_cast.pick) {
      await gm(K + `await moveG(${out.a_cast.pick.range + 5}, 0); return 1;`);
      out.a_srv = await pl(K + `
        const t = async (f) => { try { await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
        const key = ${JSON.stringify(out.a_cast.pick.key)};
        const far = await t(() => s.request('classes.cond', { sceneId: st.viewSceneId, casterId: H, targetId: G, cond: { id: 'lento', rounds: 1 }, ab: key }));
        return { far, rangeAb: ${out.a_cast.pick.range} };`);
      await gm(K + `await moveG(2, 0); return 1;`);
      out.a_srv.near = await pl(K + `
        const t = async (f) => { try { await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
        return await t(() => s.request('classes.cond', { sceneId: st.viewSceneId, casterId: H, targetId: G, cond: { id: 'lento', rounds: 1 }, ab: ${JSON.stringify(out.a_cast.pick.key)} }));`);
      out.a_srv.pass = /Longe demais/.test(out.a_srv.far) && out.a_srv.near === 'OK';
      await gm(K + `await app.removeCondition(G, 'lento').catch(() => 0); return 1;`);
    }
  }

  // ---------------------------------------------------------------- 2.1b — economia de ações no combate tático
  await gm(K + `await app.arms.equip(H, 'tpl:espada'); await moveG(1.4, 0); return 1;`);
  await gm(K + `
    await app.combat.addTokens([H, G]); await wait(400);
    const c = st.state.combat; const cH = c.combatants.find(x => x.tokenId === H), cG = c.combatants.find(x => x.tokenId === G);
    await app.combat.patchCombatant(cH.id, { initiative: 20 }); await app.combat.patchCombatant(cG.id, { initiative: 5 });
    await app.combat.setSettings({ restrict: true }); await app.combat.start(); await wait(700);
    return { turn: st.state.combat.turn, active: st.state.combat.active };`);
  await P.page.waitForTimeout(800);
  const CAST_REF = out.a_cast.pick2 ? `window.__spy.toasts.length = 0; const abx = app.classes.abilityById(${JSON.stringify(out.a_cast.pick2.ab)}, ${JSON.stringify(out.a_cast.pick2.cls)}); const rc = await app.classes.cast(H, abx, { targets: [G] }); castRefused = { res: rc, toasts: [...window.__spy.toasts] };` : '';
  out.econ = await pl(K + SPY + `
    const t = async (f) => { try { await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    const r1 = await app.arms.attackTarget(H, G, { approach: false });
    const first = { res: !!r1, rolls: window.__spy.rolls };
    window.__spy.rolls = 0; window.__spy.toasts.length = 0;
    const r2 = await app.arms.attackTarget(H, G, { approach: false });
    const second = { res: r2, rolls: window.__spy.rolls, toasts: [...window.__spy.toasts] };
    // habilidade de Ação também gasta a ação do turno (mesma economia)
    let castRefused = null;
    ${CAST_REF}
    // servidor: contornando o cliente
    const srvAction = await t(() => s.request('combat.spend', { tokenId: H, kind: 'action' }));
    const srvBonus1 = await t(() => s.request('combat.spend', { tokenId: H, kind: 'bonus' }));
    const srvBonus2 = await t(() => s.request('combat.spend', { tokenId: H, kind: 'bonus' }));
    const srvOther = await t(() => s.request('combat.spend', { tokenId: G, kind: 'action' }));
    await wait(400);
    const cb = st.state.combat.combatants.find(x => x.tokenId === H);
    const chip = document.querySelector('.tl-act')?.textContent || null;
    return { castRefused, first, second, srvAction, srvBonus1, srvBonus2, srvOther, acted: cb.acted, bonus: cb.bonus, chip };`);
  out.econ.pass = out.econ.first.res && out.econ.first.rolls >= 1 && out.econ.second.res === null && out.econ.second.rolls === 0
    && out.econ.second.toasts.includes('Ação já usada neste turno') && /Ação já usada/.test(out.econ.srvAction) && out.econ.srvBonus1 === 'OK'
    && /Ação bônus já usada/.test(out.econ.srvBonus2) && /Aguarde o seu turno/.test(out.econ.srvOther) && out.econ.acted === 1 && out.econ.bonus === 1
    && /Ação ✗ · Bônus ✗/.test(out.econ.chip || '')
    && (!out.a_cast.pick2 || (out.econ.castRefused?.res === null && out.econ.castRefused.toasts.includes('Ação já usada neste turno')));
  // turno seguinte: o jogador encerra, o mestre encerra o do goblin, volta a vez do jogador com a ação zerada
  await pl(K + `await app.combat.next(); await wait(900); return st.state.combat.turn;`);
  await gm(K + `await app.combat.next(); await wait(900); return st.state.combat.turn;`);
  await P.page.waitForTimeout(600);
  out.econ2 = await pl(K + SPY + `
    const cb = st.state.combat.combatants.find(x => x.tokenId === H);
    const r = await app.arms.attackTarget(H, G, { approach: false });
    return { turn: st.state.combat.turn, round: st.state.combat.round, acted0: cb.acted || 0, bonus0: cb.bonus || 0, res: !!r, rolls: window.__spy.rolls };`);
  out.econ2.pass = out.econ2.turn === 0 && out.econ2.acted0 === 0 && out.econ2.bonus0 === 0 && out.econ2.res && out.econ2.rolls >= 1;
  // mestre ajusta "ataques por ação" = 2 → segundo ataque passa, terceiro não
  await gm(K + `await app.combat.setSettings({ attacksPerAction: 2 }); await wait(500); return 1;`);
  await P.page.waitForTimeout(500);
  out.econ3 = await pl(K + SPY + `
    const r2 = await app.arms.attackTarget(H, G, { approach: false });
    const second = !!r2; window.__spy.toasts.length = 0;
    const r3 = await app.arms.attackTarget(H, G, { approach: false });
    return { second, third: r3, toasts: [...window.__spy.toasts] };`);
  out.econ3.pass = out.econ3.second && out.econ3.third === null && out.econ3.toasts.includes('Ação já usada neste turno');
  // o mestre é isento
  out.econ_gm = await gm(K + SPY + `const g = await app.combatSpend(G, 'action'); const g2 = await app.combatSpend(H, 'action'); return { g, g2 };`);
  out.econ_gm.pass = out.econ_gm.g.ok && out.econ_gm.g2.ok;

  // arma automática: um gatilho pressionado = 1 ação (os tiros seguintes da mesma rajada não pagam de novo)
  await pl(K + `await app.combat.next(); await wait(900); return 1;`);
  await gm(K + `await app.combat.next(); await wait(700); await app.combat.setSettings({ attacksPerAction: 1 }); await app.arms.equip(H, 'tpl:fuzil'); await wait(700); return st.state.combat.turn;`);
  await P.page.waitForTimeout(600);
  out.econ_auto = await pl(K + SPY + `
    const am = app.arms.action; const aim = app.scenes.view(G).displayPos.clone();
    const e0 = st.entity(H).equipped;
    am.firing = true; let shots = 0;
    for (let i = 0; i < 4; i++) { const r = await am.attackWith(H, aim.clone(), {}); if (r) shots++; await wait(260); }
    const acted = st.state.combat.combatants.find(x => x.tokenId === H).acted || 0;
    am.firing = false; am._burst = null; await wait(300); window.__spy.toasts.length = 0;
    const again = await am.attackWith(H, aim.clone(), {});
    return { weapon: e0?.weaponId, shots, acted, again, toasts: [...window.__spy.toasts] };`);
  out.econ_auto.pass = out.econ_auto.shots >= 3 && out.econ_auto.acted === 1 && out.econ_auto.again === null && out.econ_auto.toasts.includes('Ação já usada neste turno');
  await gm(K + `await app.arms.equip(H, 'tpl:espada'); await wait(500); return 1;`);

  // ---------------------------------------------------------------- 2.1d — Caído dentro do combate: não ataca, mas encerra o turno
  await gm(K + `await app.applyCondition(H, 'caido', null); await wait(600); return 1;`);
  await P.page.waitForTimeout(500);
  out.down = await pl(K + SPY + `
    const t = async (f) => { try { await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    const e = st.entity(H);
    const base = { isDown: app.scenes.isDown(e), isDead: app.scenes.isDead(e), deadGate: app.deadGate(e), deadGateWeapon: app.deadGate(e, { weapon: true }) };
    const move = app.interaction.moveGate(e);
    const atk = await app.arms.attackTarget(H, G, { approach: false });
    const attackToasts = [...window.__spy.toasts];
    const drag = await t(() => s.request('entity.update', { sceneId: st.viewSceneId, id: H, changes: { position: [0.4, 0, 0.4] } }));
    const overlay = document.body.innerText.includes('VOCÊ MORREU');
    const poseDead = e.pose === 'dead';
    // o teste de item/pegar do servidor
    return { base, move, atk, attackToasts, drag, overlay, poseDead };`);
  // servidor: pegar objeto como caído (ação do "mundo"); precisa de um prop — o mestre cria
  out.down_srv = await gm(K + `
    const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('prop', { name: 'Caixa', position: [0.8, 0, 0], primitive: 'box', size: [0.3, 0.3, 0.3] })]);
    await wait(600); return { prop: r.ids[0] };`);
  out.down.srvPickUp = await pl(K + `
    const t = async (f) => { try { await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    return await t(() => s.request('actions.pickUp', { sceneId: st.viewSceneId, tokenId: H, propId: ${JSON.stringify(out.down_srv.prop)} }));`);
  out.down.srvStow = await pl(K + `
    const t = async (f) => { try { await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    return await t(() => s.request('interact', { entityId: ${JSON.stringify(out.down_srv.prop)}, action: 'toggle', value: { tokenId: H }, sceneId: st.viewSceneId }));`);
  // encerrar o turno continua possível (caído)
  out.down.endTurn = await pl(K + `
    const before = st.state.combat.turn; await app.combat.next(); await wait(900); return { before, after: st.state.combat.turn };`);
  out.down.pass = out.down.base.isDown === true && out.down.base.isDead === false && /Caído/.test(out.down.base.deadGate || '') && /Caído/.test(out.down.move?.reason || '')
    && out.down.atk === null && out.down.attackToasts.some(m => /Caído — peça ajuda para levantar/.test(m))
    && /ERRO/.test(out.down.drag) && out.down.overlay === false && out.down.poseDead === false
    && /ERRO.*Caído/.test(out.down.srvPickUp) && /ERRO.*Caído/.test(out.down.srvStow) && out.down.endTurn.before === 0 && out.down.endTurn.after === 1;
  await gm(K + `await app.combat.end(); await wait(500); return 1;`);

  // ---------------------------------------------------------------- 2.1d — "Ajudar a levantar" e cura
  out.help = await pl(K + `
    const t = async (f) => { try { await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    // aliada longe (>2 m): recusa; chega perto: levanta
    await s.request('entity.update', { sceneId: st.viewSceneId, id: H2, changes: { position: [6, 0, 0] } }); await wait(500);
    const far = await t(() => s.request('actions.helpUp', { sceneId: st.viewSceneId, helperId: H2, targetId: H }));
    await s.request('entity.update', { sceneId: st.viewSceneId, id: H2, changes: { position: [1.2, 0, 0.5] } }); await wait(500);
    const self = await t(() => s.request('actions.helpUp', { sceneId: st.viewSceneId, helperId: H, targetId: H }));
    const stillDown = app.scenes.isDown(st.entity(H));
    const menu = app.contextMenuProviders.flatMap(f => { try { return f({ entity: st.entity(H), point: null }) || []; } catch { return []; } }).map(i => i.label || '').filter(Boolean);
    const near = await t(() => s.request('actions.helpUp', { sceneId: st.viewSceneId, helperId: H2, targetId: H }));
    await wait(700);
    const notDown = await t(() => s.request('actions.helpUp', { sceneId: st.viewSceneId, helperId: H2, targetId: H }));
    return { far, self, stillDown, near, down: app.scenes.isDown(st.entity(H)), notDown, effects: (st.actor(a1).effects || []).map(f => f.conditionId) };`);
  out.help.pass = /Longe demais/.test(out.help.far) && /ERRO/.test(out.help.self) && out.help.stillDown === true && out.help.near === 'OK' && out.help.down === false && /não está caído/.test(out.help.notDown);
  // cura: caído com PV 0 → curado acima de 0 → de pé (condição removida pelo servidor)
  out.heal = await gm(K + `
    await app.applyCondition(H, 'caido', null); await wait(400);
    await s.request('actor.applyDelta', { id: a1, path: 'data.pv.value', delta: -999, min: 0 }); await wait(400);
    const mid = { down: app.scenes.isDown(st.entity(H)), pv: st.actor(a1).data.pv.value, fx: (st.actor(a1).effects || []).map(f => f.conditionId) };
    await app.applyDamage(H, -6); await wait(700);
    return { mid, after: { pv: st.actor(a1).data.pv.value, fx: (st.actor(a1).effects || []).map(f => f.conditionId), down: app.scenes.isDown(st.entity(H)), dead: app.scenes.isDead(st.entity(H)) } };`);
  out.heal.pass = out.heal.mid.down === true && out.heal.after.pv === 6 && !out.heal.after.fx.includes('caido') && out.heal.after.down === false && out.heal.after.dead === false;

  // ---------------------------------------------------------------- 2.1a — melee fora do alcance, fora de combate: ANDA até o alvo e só então rola
  out.approach = [];
  for (const d of [7, 15]) {
    await gm(K + `await app.arms.equip(H, 'tpl:espada'); await st.updateEntity(H, { position: [0, 0, 0] }); await settle(H, 0, 0); await moveG(0, ${d}); return 1;`);
    await P.page.waitForTimeout(400);
    out.approach.push(await pl(K + SPY + `
      const hp0 = st.actor(a2).data.pv.value;
      const r = await app.arms.attackTarget(H, G);
      await wait(400);
      const vH = app.scenes.view(H), vG = app.scenes.view(G);
      return { d: ${d}, res: !!r, missed: !!r?.missed, rolls: window.__spy.rolls, toasts: [...new Set(window.__spy.toasts)], gap: +Math.hypot(vH.displayPos.x - vG.displayPos.x, vH.displayPos.z - vG.displayPos.z).toFixed(2), hpDrop: hp0 - st.actor(a2).data.pv.value };`));
  }
  const apprOk = o => o.res && o.rolls >= 1 && !o.toasts.includes('Longe demais para realizar esta ação') && o.gap < 2.4;
  out.approach_pass = { pass: out.approach.every(apprOk) };

  // ---------------------------------------------------------------- 2.1c — Modo de Ação Livre
  await gm(K + `await app.arms.equip(H, 'tpl:espada'); await st.updateEntity(H, { position: [0, 0, 0] }); await settle(H, 0, 0); await moveG(1.3, 0); await s.request('actor.applyDelta', { id: a1, path: 'data.pv.value', delta: 24 }); return 1;`);
  await gm(K + `await s.request('room.settings', { changes: { freeAction: false } }); await wait(500); return st.state.settings.freeAction;`);
  await P.page.waitForTimeout(500);
  out.free_off = await pl(K + SPY + `
    const t = async (f) => { try { await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    const hp0 = st.actor(a2).data.pv.value;
    const r = await app.arms.attackTarget(H, G, { approach: false });
    const playerToggle = await t(() => s.request('room.settings', { changes: { freeAction: true } }));
    const melee = { res: r, rolls: window.__spy.rolls, toasts: [...new Set(window.__spy.toasts)], hp: st.actor(a2).data.pv.value, hp0 };
    // modo ação (golpe do atalho) também não causa dano
    window.__spy.toasts.length = 0; window.__spy.rolls = 0;
    const rs = await app.arms.action.attackWith(H, null, {}).catch(e => 'ERRO ' + e.message);
    await wait(500);
    return { melee, playerToggle, stillOff: st.state.settings.freeAction, strike: { rs, rolls: window.__spy.rolls, toasts: [...new Set(window.__spy.toasts)], hp: st.actor(a2).data.pv.value } };`);
  // arma de fogo (fireShot) também fica sem efeito com a ação livre desligada
  await gm(K + `await app.arms.equip(H, 'tpl:pistola'); await wait(500); return 1;`);
  await P.page.waitForTimeout(2300);
  out.free_off_gun = await pl(K + SPY + `
    const hp0 = st.actor(a2).data.pv.value;
    const r = await app.arms.attackTarget(H, G, { approach: false });
    await wait(600);
    return { res: r, rolls: window.__spy.rolls, toasts: [...new Set(window.__spy.toasts)], hpDrop: hp0 - st.actor(a2).data.pv.value };`);
  out.free_off_gun.pass = out.free_off_gun.res === null && out.free_off_gun.rolls === 0 && out.free_off_gun.toasts.includes('Modo de Ação Livre desligado pelo mestre') && out.free_off_gun.hpDrop === 0;
  await gm(K + `await app.arms.equip(H, 'tpl:espada'); await wait(400); return 1;`);
  out.free_off.pass = out.free_off.melee.res === null && out.free_off.melee.hp === out.free_off.melee.hp0 && out.free_off.melee.toasts.includes('Modo de Ação Livre desligado pelo mestre')
    && /ERRO/.test(out.free_off.playerToggle) && out.free_off.stillOff === false && out.free_off.strike.hp === out.free_off.melee.hp0;
  // ligado: d20 visível no chat; o dano só quando acerta (CA 100 quase sempre erra; CA 1 quase sempre acerta)
  await gm(K + `await s.request('room.settings', { changes: { freeAction: true } }); await s.request('actor.update', { id: a2, changes: { 'data.ca': 100 } }); await wait(600); return st.state.settings.freeAction;`);
  await P.page.waitForTimeout(500);
  out.free_on_hi = await pl(K + SPY + `
    const { defenseOf } = await import('/js/classes/rules.js');
    const ac = defenseOf(app, G); const hp0 = st.actor(a2).data.pv.value; const chat0 = st.state.chat.length;
    const rs = []; for (let i = 0; i < 6; i++) rs.push(await app.arms.attackTarget(H, G, { approach: false }));
    await wait(2200);
    const txt = st.state.chat.slice(chat0).map(m => m.text || '').join(' | ');
    const hp1 = st.actor(a2).data.pv.value;
    const dmg = rs.filter(r => r && !r.missed).reduce((a, r) => a + (r.damage || 0), 0);
    return { ac, misses: rs.filter(r => r?.missed).length, hits: rs.filter(r => r && !r.missed).length, d20Lines: (txt.match(/d20 \\(/g) || []).length, hpDrop: hp0 - hp1, dmg, sample: txt.slice(0, 260) };`);
  await gm(K + `await s.request('actor.update', { id: a2, changes: { 'data.ca': 1 } }); await wait(600); return 1;`);
  await P.page.waitForTimeout(400);
  out.free_on_lo = await pl(K + SPY + `
    const { defenseOf } = await import('/js/classes/rules.js');
    const ac = defenseOf(app, G); const hp0 = st.actor(a2).data.pv.value;
    const rs = []; for (let i = 0; i < 6; i++) rs.push(await app.arms.attackTarget(H, G, { approach: false }));
    await wait(1500);
    const hp1 = st.actor(a2).data.pv.value;
    const dmg = rs.filter(r => r && !r.missed).reduce((a, r) => a + (r.damage || 0), 0);
    return { ac, misses: rs.filter(r => r?.missed).length, hits: rs.filter(r => r && !r.missed).length, hpDrop: hp0 - hp1, dmg };`);
  out.free_on_hi.pass = out.free_on_hi.ac >= 100 && out.free_on_hi.d20Lines === 6 && out.free_on_hi.hpDrop === out.free_on_hi.dmg && out.free_on_hi.misses >= 4;
  out.free_on_lo.pass = out.free_on_lo.ac <= 5 && out.free_on_lo.hits >= 4 && out.free_on_lo.hpDrop === out.free_on_lo.dmg && out.free_on_lo.hpDrop > 0;
  // tiro com pistola em ação livre ligada: d20 no lugar do sorteio da chance
  await gm(K + `await app.arms.equip(H, 'tpl:pistola'); await wait(500); return 1;`);
  out.free_shot = await pl(K + SPY + `
    const hp0 = st.actor(a2).data.pv.value; const chat0 = st.state.chat.length;
    const r = await app.arms.attackTarget(H, G, { approach: false });
    await wait(1800);
    const txt = st.state.chat.slice(chat0).map(m => m.text || '').join(' | ');
    return { res: !!r, d20: /d20 \\(/.test(txt), hpDrop: hp0 - st.actor(a2).data.pv.value, toasts: [...window.__spy.toasts], txt: txt.slice(0, 200) };`);
  out.free_shot.pass = out.free_shot.res && out.free_shot.d20;

  out.pass = [out.a_far, out.a_near, out.a_spell, out.a_attack, out.a_attack2, out.a_cast2 || { pass: true }, out.a_srv || { pass: true }, out.econ, out.econ2, out.econ3, out.econ_gm, out.econ_auto, out.down, out.help, out.heal, out.approach_pass, out.free_off, out.free_off_gun, out.free_on_hi, out.free_on_lo, out.free_shot].every(x => x.pass === true);
  out.summary = Object.fromEntries(Object.entries(out).filter(([k, v]) => v && typeof v === 'object' && 'pass' in v).map(([k, v]) => [k, T(v.pass)]));
  out.consoleErrors = msgs.slice(0, 20);
  await page.screenshot({ path: `${outDir}/x5_a1_gm.png` });
  await P.page.screenshot({ path: `${outDir}/x5_a1_player.png` });
  return out;
};
