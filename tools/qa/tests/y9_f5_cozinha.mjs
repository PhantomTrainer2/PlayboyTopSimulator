// V9 (F5-P7) — cozinha, poção e arma compradas (navegador: mestre + jogadora).
//   node run.mjs http://localhost:<porta> tests/y9_f5_cozinha.mjs out/y9_f5_cozinha
// 1) fogueira acesa cozinha; 2) apagada: servidor recusa sem gastar ingrediente, janela e menu de contexto desabilitados com o
//    mesmo texto; 3) acender com a janela aberta libera o botão; 4) fogão sem `state` cozinha; 5) poção comprada na loja cura;
// 6) arma comprada na loja empunha e ataca (PV do alvo cai). No código do último commit o item 2 (e 5/6) tem que FALHAR.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = {}, checks = {};
  const ck = (n, ok, d) => { checks[n] = !!ok; if (!ok) out['falha_' + n] = d; };
  const P = await joinAsPlayer(browser, base, roomId, 'Cozinheira', msgs);
  const ev = async (pg, code, t = 90000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms)); const t = async f => { try { const r = await f(); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; } }; `;
  const gm = (code, t) => ev(page, PRE + code, t);
  const pl = (code, t) => ev(P.page, PRE + code, t);
  const MSG = 'A fogueira está apagada. Acenda primeiro.';

  const I = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const { linkFire } = await import('/js/engine/generators.js');
    const { shopData } = await import('/js/build/catalog.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const fire = createEntity('prop', { name: 'Fogueira', primitive: 'pack:campfire', position: [0, 0, 0] });
    const lt = createEntity('light', { name: 'Luz', position: [0, 0.8, 0] }), em = createEntity('emitter', { name: 'Fogo', effect: 'fire', position: [0, 0.1, 0] });
    linkFire(fire, lt, em);
    const stove = primitiveEntities('pack:commercial-stove', [12, 0, 0], { rotY: 0 })[0];
    delete stove.interact;
    const vendor = (kind, x) => createEntity('token', { name: 'Vende ' + kind, position: [x, 0, 6], disposition: 'neutral', npc: { role: 'vendor' }, shop: { ...shopData(kind, 'medieval'), free: true } });
    const list = [createEntity('token', { name: 'Cozinheira', position: [0, 0, 1.4], ownerIds: [pid] }), createEntity('token', { name: 'Boneco', position: [6, 0, 6] }),
      fire, lt, em, stove, vendor('potions', -4), vendor('weapons', -6)];
    const r = await st.createEntities(list);
    await wait(2500);
    const [tok, alvo, fid, , eid, stv, vp, vw] = r.ids;
    for (const id of [tok, alvo]) { const a = st.actor(st.entity(id).actorId); await s.request('actor.update', { id: a.id, changes: { 'data.pv': { value: 50, max: 100 } } }); }
    for (let k = 0; k < 6; k++) await app.inventory.add(tok, { kind: 'food', name: 'Frango cru', icon: '🍗', qty: 1, weight: 0.3 });
    await wait(800);
    return { tok, alvo, fid, eid, stv, vp, vw };`);
  await P.page.waitForTimeout(1500);
  const frangos = () => gm(`return app.inventory.get('${I.tok}').items.filter(i => i.name === 'Frango cru').reduce((n, i) => n + i.qty, 0)`);
  const cook = station => pl(`const it = app.inventory.get('${I.tok}').items.find(i => i.name === 'Frango cru');
    return await t(() => s.request('cook.make', { sceneId: st.viewSceneId, tokenId: '${I.tok}', stationId: '${station}', items: [{ id: it.id, qty: 1 }] }));`);
  const toggle = () => gm(`await s.request('interact', { sceneId: st.viewSceneId, entityId: '${I.fid}', action: 'toggle' }); await wait(900); return { state: st.entity('${I.fid}').interact.state, off: !!st.entity('${I.eid}').off };`);
  const janela = () => pl(`const w = [...document.querySelectorAll('.window')].filter(w => w.querySelector('.inv-pot')).pop();
    const b = [...w.querySelectorAll('button')].find(b => /Cozinhar/.test(b.textContent));
    return { disabled: b.disabled, title: b.title, hint: w.querySelector('.hint').textContent };`);
  const menu = () => pl(`const e = st.entity('${I.fid}'); app.interaction.select([]);
    return app.contextMenuProviders.flatMap(p => { try { return p({ entity: e, point: null }) || []; } catch { return []; } }).filter(x => x?.icon === '🍳').map(x => ({ label: x.label, disabled: !!x.disabled }));`);

  // 1) acesa
  out.acesa = await cook(I.fid);
  ck('acesaCozinha', out.acesa.ok, out.acesa);
  await pl(`app.items.openCooking({ tokenId: '${I.tok}', stationId: '${I.fid}' }); await wait(700);
    const w = [...document.querySelectorAll('.window')].filter(w => w.querySelector('.inv-pot')).pop();
    [...w.querySelectorAll('.inv-grid.compact .inv-slot')].find(g => g.title.startsWith('Frango cru')).click(); await wait(300); return 1;`);
  out.janelaAcesa = await janela();

  // 2) apagada
  out.apagou = await toggle();
  await P.page.waitForTimeout(900);
  const n0 = await frangos();
  out.apagada = await cook(I.fid);
  const n1 = await frangos();
  out.janelaApagada = await janela();
  out.menuApagada = await menu();
  await P.page.screenshot({ path: `${outDir}/y9f5-cozinha-apagada.png` });
  ck('apagadaRecusa', !out.apagada.ok && out.apagada.e === MSG && n0 === n1, { r: out.apagada, n0, n1, apagou: out.apagou });
  ck('janelaDesabilitada', out.janelaAcesa.disabled === false && out.janelaApagada.disabled && out.janelaApagada.title === MSG && out.janelaApagada.hint.includes(MSG), { a: out.janelaAcesa, b: out.janelaApagada });
  ck('menuDesabilitado', out.menuApagada.some(x => x.disabled && x.label === MSG), out.menuApagada);

  // 3) acender com a janela aberta
  out.acendeu = await toggle();
  await P.page.waitForTimeout(900);
  out.janelaReacesa = await janela();
  out.menuAceso = await menu();
  out.reacesa = await cook(I.fid);
  ck('acenderLibera', out.janelaReacesa.disabled === false && out.menuAceso.some(x => !x.disabled) && out.reacesa.ok, { j: out.janelaReacesa, m: out.menuAceso, r: out.reacesa });
  await pl(`document.querySelectorAll('.window .win-btn[title="Fechar"]').forEach(b => b.click()); return 1;`);

  // 4) fogão sem state
  await gm(`await st.updateEntity('${I.tok}', { position: [12, 0, 1.3] }); await wait(900); return 1;`);
  await P.page.waitForTimeout(900);
  out.fogao = { r: await cook(I.stv), interact: await gm(`return st.entity('${I.stv}').interact ?? null`) };
  ck('fogaoSemStateCozinha', out.fogao.r.ok, out.fogao);

  // 5) poção comprada cura (5 e 6 isolados: uma falha aqui não perde os itens 1 a 4)
  try {
  const buy = (vendor, nome) => pl(`const it = st.entity('${vendor}').shop.items.find(i => i.name === ${JSON.stringify(nome)});
    const r = await t(() => s.request('shop.buy', { sceneId: st.viewSceneId, entityId: '${vendor}', itemId: it.id, tokenId: '${I.tok}' }));
    await wait(900); const got = app.inventory.get('${I.tok}').items.find(i => i.name === ${JSON.stringify(nome)});
    return { r, got: got ? { id: got.id, kind: got.kind, data: got.data } : null };`);
  const pv = id => gm(`return st.actor(st.entity('${id}').actorId)?.data?.pv?.value ?? null`);
  await gm(`const a = st.actor(st.entity('${I.tok}').actorId); await s.request('actor.update', { id: a.id, changes: { 'data.pv': { value: 40, max: 100 } } }); await wait(500); return 1;`);
  out.pocao = await buy(I.vp, 'Poção de cura');
  const hp0 = await pv(I.tok);
  if (out.pocao.got) out.pocao.uso = await pl(`return await t(() => s.request('inv.use', { sceneId: st.viewSceneId, entityId: '${I.tok}', itemId: '${out.pocao.got.id}', by: '${I.tok}' }));`);
  await P.page.waitForTimeout(1200);
  const hp1 = await pv(I.tok);
  out.pocao.pv = [hp0, hp1];
  ck('pocaoCompradaCura', out.pocao.got?.kind === 'potion' && hp1 > hp0, out.pocao);
  } catch (e) { ck('pocaoCompradaCura', false, String(e.message || e)); }
  try {
  const buy = (vendor, nome) => pl(`const it = st.entity('${vendor}').shop.items.find(i => i.name === ${JSON.stringify(nome)});
    const r = await t(() => s.request('shop.buy', { sceneId: st.viewSceneId, tokenId: '${I.tok}', entityId: '${vendor}', itemId: it.id }));
    await wait(900); const got = app.inventory.get('${I.tok}').items.find(i => i.name === ${JSON.stringify(nome)});
    return { r, got: got ? { id: got.id, kind: got.kind, data: got.data } : null };`);
  const pv = id => gm(`return st.actor(st.entity('${id}').actorId)?.data?.pv?.value ?? null`);

  // 6) arma comprada ataca
  await gm(`await st.updateEntity('${I.tok}', { position: [4.9, 0, 6] }); await wait(900); return 1;`);
  await P.page.waitForTimeout(900);
  out.arma = await buy(I.vw, 'Espada longa');
  if (out.arma.got) {
    out.arma.uso = await pl(`const tok = st.entity('${I.tok}'), it = app.inventory.get(tok.id).items.find(i => i.name === 'Espada longa'); const k = app.inventory.kinds?.get?.('weapon');
      const r = await t(() => k.use({ token: tok, item: it })); await wait(1500); return { r, equipped: st.entity(tok.id).equipped?.weaponId ?? null };`);
    const a0 = await pv(I.alvo), chat0 = await gm(`return st.state.chat.length`);
    for (let k = 0; k < 6 && (await pv(I.alvo)) >= a0; k++) {
      await pl(`const THREE = await import('three'); const a = st.entity('${I.alvo}'); await app.arms.action.attackWith('${I.tok}', new THREE.Vector3(a.position[0], 1, a.position[2])); return 1;`);
      await P.page.waitForTimeout(1800);
    }
    out.arma.alvo = [a0, await pv(I.alvo)];
    out.arma.chat = await gm(`return st.state.chat.slice(${chat0}).map(m => (m.text || '').slice(0, 100)).slice(0, 6)`);
  }
  ck('armaCompradaAtaca', out.arma.got?.kind === 'weapon' && out.arma.uso?.equipped === 'tpl:espada' && out.arma.alvo?.[1] < out.arma.alvo?.[0], out.arma);
  } catch (e) { ck('armaCompradaAtaca', false, String(e.message || e)); }

  const bad = msgs.filter(m => /pageerror/i.test(m));
  return { pass: Object.values(checks).every(Boolean) && !bad.length, checks, out, bad: bad.slice(0, 5) };
};
