// V8 (D1, 5.1b) — construtor de puzzles de ponta a ponta no servidor real:
// o mestre monta uma sala (porta trancada + chave num caixote + 2 placas + alçapão + baú escondido) só com pb.*,
// liga causa→efeito, e um jogador de verdade pisa nas placas (token.move): alçapão abre, baú aparece, quem cai no
// alçapão sofre dano; chave destranca a porta; ▶ testar / ↺ resetar desfazem; modelo salvo e recolocado com ids novos;
// e o jogador é barrado em TODAS as rotas pb.*.
import { joinGMsys, joinAsPlayer, mainEval, T2 } from './v5t2_lib.mjs';
import { ev } from './x5_d1_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  const roomId = await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2);
  await ev(page, `await __t2.clear(); window.__b = {
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    req: (t, x = {}) => window.vtt.socket.request(t, { sceneId: window.vtt.store.viewSceneId, ...x }),
    ent: id => window.vtt.store.entity(id),
    count: () => Object.keys(window.vtt.store.scene.entities).length,
  }; return 1;`, 120000);
  const G = (code, t) => ev(page, code, t);

  // ---------------------------------------------------------------- montagem
  const room = await G(`const r = await __b.req('pb.place', { type: 'room', x: 0, z: 0, w: 8, d: 8, doorSide: 'S' }); return r;`);
  out.room = { ids: room.ids.length, meta: room.meta };
  ok('sala criada com porta trancada e chave', !!room.meta.doorId && !!room.meta.keyId && room.ids.length >= 10, out.room);
  const DOOR = room.meta.doorId, CRATE = room.meta.keyId;
  const place = (type, x, z, o = {}) => G(`return await __b.req('pb.place', { type: ${JSON.stringify(type)}, x: ${x}, z: ${z}, ...${JSON.stringify(o)} });`);
  const p1 = await place('plate', -2, -1.5, { sym: 0 });
  const p2 = await place('plate', 2, -1.5, { sym: 1 });
  const trap = await place('trapdoor', 0, -2.4, { damage: '1d4' });
  const chest = await place('chest', 3, -3, { hidden: true });
  const lever = await place('lever', -3.4, 1.0, {});
  ok('peças colocadas', [p1, p2, trap, chest, lever].every(r => r?.primary), { p1: p1?.primary });
  // ligações causa → efeito
  const lk = (c, t, action, when) => G(`return await __b.req('pb.link', { causeId: ${JSON.stringify(c)}, targetId: ${JSON.stringify(t)}, action: ${JSON.stringify(action)}${when ? `, when: ${JSON.stringify(when)}` : ''} });`);
  await lk(p1.primary, trap.primary, 'open', 'on');
  await lk(p2.primary, chest.primary, 'reveal', 'on');
  await lk(lever.primary, DOOR, 'unlock', 'on');
  const bad = await G(`try { await __b.req('pb.link', { causeId: ${JSON.stringify(p1.primary)}, targetId: ${JSON.stringify(p1.primary)}, action: 'open' }); return 'aceitou'; } catch (e) { return e.message; }`);
  ok('ligar uma peça a si mesma é recusado', /si mesma/.test(bad), bad);
  const list = await G(`return await __b.req('pb.list');`);
  const itP1 = list.items.find(i => i.id === p1.primary);
  ok('pb.list mostra os vínculos', itP1 && itP1.links.length === 1, itP1);

  // ---------------------------------------------------------------- jogador de verdade pisando nas placas
  const P = await joinAsPlayer(browser, base, roomId, 'Lia', msgs);
  const pp = P.page;
  await pp.waitForTimeout(2500);
  const mk = await G(`
    const st = window.vtt.store;
    const pid = Object.values(st.state.users).find(u => u.name === 'Lia')?.id;
    const r = await st.createEntities([{ kind: 'token', name: 'Lia', position: [0, 0.02, 3], ownerIds: [pid], disposition: 'friendly', vision: { enabled: true, range: 30, mode: 'normal' } }]);
    await __b.sleep(1800);
    const t = st.entity(r.ids[0]);
    return { tok: r.ids[0], actor: t?.actorId };`);
  const TOK = mk.tok;
  await ev(pp, `window.__p = { tok: ${JSON.stringify(TOK)}, sleep: ms => new Promise(r => setTimeout(r, ms)),
    async go(x, z) { await window.vtt.store.moveToken(this.tok, [x, 0.02, z], 0); await this.sleep(500); },
    hp() { const st = window.vtt.store; const a = st.actor(st.entity(this.tok)?.actorId); return a?.data?.pv?.value ?? a?.data?.pv ?? a?.hp ?? null; },
    async req(t, x = {}) { try { const r = await window.vtt.socket.request(t, { sceneId: window.vtt.store.viewSceneId, ...x }); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; } } }; return 1;`);
  const st = async () => G(`return { p1: __b.ent(${JSON.stringify(p1.primary)}).interact.state, p2: __b.ent(${JSON.stringify(p2.primary)}).interact.state, trap: __b.ent(${JSON.stringify(trap.primary)}).interact.state, chestHidden: !!__b.ent(${JSON.stringify(chest.primary)}).hidden, door: __b.ent(${JSON.stringify(DOOR)}).state };`);
  const s0 = await st();
  ok('estado inicial: placas acima, alçapão fechado, baú escondido, porta trancada', s0.p1 === 'up' && s0.trap === 'closed' && s0.chestHidden && s0.door === 'locked', s0);
  const hp0 = (await mainEval(pp, `return __p.hp();`)).r;
  await mainEval(pp, `await __p.go(-2, -1.5); return 1;`);
  const s1 = await st();
  ok('pisar na placa 1 → placa afunda e o alçapão abre', s1.p1 === 'down' && s1.trap === 'open', s1);
  await mainEval(pp, `await __p.go(0, -2.4); return 1;`);
  await pp.waitForTimeout(600);
  const hp1 = (await mainEval(pp, `return __p.hp();`)).r;
  ok('cair no alçapão aberto fere o token', hp0 === null || hp1 === null ? 'hp ilegível' === 0 : hp1 < hp0, { hp0, hp1 });
  await mainEval(pp, `await __p.go(2, -1.5); return 1;`);
  const s2 = await st();
  ok('placa 2 (token saiu da placa 1) → placa 1 sobe e o baú aparece', s2.p1 === 'up' && s2.p2 === 'down' && !s2.chestHidden, s2);
  // chave: sem a chave o jogador não destranca; com a chave sim
  await G(`await window.vtt.store.updateEntity(${JSON.stringify(TOK)}, { position: [0, 0.02, 3.2] }); await __b.sleep(300); return 1;`);
  const noKey = (await mainEval(pp, `try { const r = await window.vtt.store.interact(${JSON.stringify(DOOR)}, 'key.unlock', { tokenId: __p.tok }); return 'ok:' + JSON.stringify(r); } catch (e) { return 'ERR:' + e.message; }`)).r;
  const doorLocked = (await st()).door === 'locked';
  ok('sem a chave a porta continua trancada', doorLocked, noKey);
  const crate = await G(`const c = __b.ent(${JSON.stringify(CRATE)}); return { items: c.inventory.items.map(i => ({ kind: i.kind, doors: i.data?.doorIds })), hasDoor: c.inventory.items.some(i => (i.data?.doorIds || []).includes(${JSON.stringify(DOOR)})) };`);
  ok('a chave do caixote aponta para a porta', crate.hasDoor, crate);
  // dá a chave ao token (mão do token) e destranca de verdade
  const keyItem = await G(`return __b.ent(${JSON.stringify(CRATE)}).inventory.items[0];`);
  await G(`await window.vtt.store.updateEntity(${JSON.stringify(TOK)}, { 'held.item': ${JSON.stringify(keyItem)} }); await __b.sleep(300); return 1;`);
  const withKey = (await mainEval(pp, `try { const r = await window.vtt.store.interact(${JSON.stringify(DOOR)}, 'key.unlock', { tokenId: __p.tok }); return 'ok:' + JSON.stringify(r); } catch (e) { return 'ERR:' + e.message; }`)).r;
  const s3 = await st();
  ok('com a chave a porta destranca', s3.door !== 'locked', { withKey, s3 });
  // a alavanca (causa de 'unlock') também funciona: tranca de novo pelo GM e liga a alavanca
  await G(`await window.vtt.store.updateEntity(${JSON.stringify(DOOR)}, { state: 'locked' }); await __b.sleep(200);
    await window.vtt.store.interact(${JSON.stringify(lever.primary)}, 'toggle'); await __b.sleep(500); return 1;`);
  ok('alavanca ligada destranca a porta (vínculo unlock)', (await st()).door !== 'locked', await st());

  // ---------------------------------------------------------------- testar / resetar
  const t1 = await G(`await __b.req('pb.reset'); const r = await __b.req('pb.test', { causeId: ${JSON.stringify(p2.primary)} }); await __b.sleep(300); return { r, hid: !!__b.ent(${JSON.stringify(chest.primary)}).hidden };`);
  ok('▶ testar a placa 2 revela o baú', t1.r.changed.some(c => c.id === chest.primary) && !t1.hid, t1);
  const rs = await G(`const r = await __b.req('pb.reset'); await __b.sleep(300); return { r, ...{ p1: __b.ent(${JSON.stringify(p1.primary)}).interact.state, p2: __b.ent(${JSON.stringify(p2.primary)}).interact.state, hid: !!__b.ent(${JSON.stringify(chest.primary)}).hidden, door: __b.ent(${JSON.stringify(DOOR)}).state, trap: __b.ent(${JSON.stringify(trap.primary)}).interact.state } };`);
  ok('↺ resetar: placas acima, baú escondido, porta trancada, alçapão fechado', rs.p1 === 'up' && rs.p2 === 'up' && rs.hid && rs.door === 'locked' && rs.trap === 'closed', rs);

  // ---------------------------------------------------------------- modelos
  const allIds = room.ids.concat([p1, p2, trap, chest, lever].flatMap(r => r.ids));
  const tpl = await G(`return await __b.req('pb.template.save', { name: 'Sala do alçapão', ids: ${JSON.stringify(allIds)} });`);
  ok('modelo salvo', !!tpl.id && tpl.count >= allIds.length - 1, tpl);
  const before = await G(`return __b.count();`);
  const placed = await G(`return await __b.req('pb.template.place', { id: ${JSON.stringify(tpl.id)}, x: 40, z: 0, rot: 90 });`);
  await G(`await __b.sleep(500); return 1;`);
  const after = await G(`return __b.count();`);
  const chk = await G(`
    const M = ${JSON.stringify(placed.map)}; const newIds = new Set(Object.values(M));
    const oldIds = new Set(Object.keys(M));
    const plate = __b.ent(M[${JSON.stringify(p1.primary)}]);
    const links = plate?.interact?.links || [];
    return { overlap: [...oldIds].filter(i => newIds.has(i)).length, links: links.map(l => ({ t: l.targetId, mapped: newIds.has(l.targetId), old: oldIds.has(l.targetId) })), pos: plate?.position };`);
  ok('modelo recolocado: ids novos, mesmo nº de objetos', after - before === allIds.length && chk.overlap === 0, { before, after, n: allIds.length, chk });
  ok('vínculos do modelo apontam só para os ids novos', chk.links.length === 1 && chk.links.every(l => l.mapped && !l.old), chk);
  const tplDel = await G(`return await __b.req('pb.template.delete', { id: ${JSON.stringify(tpl.id)} });`);
  ok('modelo apagado', tplDel.ok === true, tplDel);

  // ---------------------------------------------------------------- jogador não usa as rotas
  const routes = [
    ['pb.place', { type: 'lever', x: 1, z: 1 }], ['pb.link', { causeId: p1.primary, targetId: trap.primary, action: 'open' }],
    ['pb.unlink', { causeId: p1.primary, targetId: trap.primary }], ['pb.test', { causeId: p1.primary }], ['pb.reset', {}], ['pb.list', {}],
    ['pb.template.save', { name: 'x', ids: [p1.primary] }], ['pb.template.list', {}], ['pb.template.delete', { id: 'x' }], ['pb.template.place', { id: 'x', x: 0, z: 0 }],
  ];
  const n0 = await G(`return __b.count();`);
  const denied = {};
  for (const [r, extra] of routes) denied[r] = (await mainEval(pp, `return await __p.req(${JSON.stringify(r)}, ${JSON.stringify(extra)});`)).r;
  const n1 = await G(`return __b.count();`);
  ok('jogador barrado em todas as rotas pb.*', Object.values(denied).every(d => d.ok === false) && n1 === n0, denied);
  out.denied = Object.fromEntries(Object.entries(denied).map(([k, v]) => [k, v.ok ? 'PERMITIDO' : v.e]));

  // ---------------------------------------------------------------- UI do mestre abre sem erro
  const ui = await G(`window.vtt.puzzleBuilder.open(); await __b.sleep(600); const w = document.querySelector('.win, .window'); return { api: Object.keys(window.vtt.puzzleBuilder), open: !!document.body.textContent.includes('Construtor') };`).catch(e => ({ err: String(e.message || e) }));
  ok('janela do construtor abre', !ui.err && ui.open, ui);
  await page.screenshot({ path: `${outDir}/d1_builder_ui.png` });

  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = Object.values(out.checks).every(v => v === true) && !out.errors.length;
  return out;
};
