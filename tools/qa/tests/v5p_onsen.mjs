// V5 pacote P (88) — fonte termal: banhistas gerados sentados na água, mestre põe um token de molho (anda até a
// borda, pula para dentro, senta encostado com rosto sereno), o servidor alivia o cansaço mais rápido que sentado
// fora, a jogadora entra com o token dela e sai. Prints: banhistas relaxando (OLHAR).
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const shot = async (pg, name) => { await pg.waitForTimeout(500); await pg.screenshot({ path: `${outDir}/${name}.png` }); };
  const out = {};
  out.gen = (await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 17, 'environment.timeSpeed': 0 });
    await f.clear();
    await f.gen('onsen', { size: 'medium', seed: 4, layout: 'feudal' }); await f.hideRoofs(true);
    const dressed = await f.dress(); await f.ready();
    const pools = f.byPrim('onsen-pool');
    const bathers = f.ents(e => e.kind === 'token' && pools.some(p => p.id === e.furniture?.id));
    // dois tokens do mestre para o teste: A vai para a fonte, B fica sentado fora (controle)
    const { createEntity } = await import('/js/shared/entities.js');
    const p0 = pools[0];
    const C = await import('/js/characters/catalog.js');
    const mk = (name, x, z, seed) => createEntity('token', { name, position: [x, 0.02, z], media: { type: 'doll', recipe: { ...C.randomRecipe(seed), name } }, size: [1, 1.7] });
    await st.createEntities([mk('Kenji', p0.position[0] + 3, p0.position[2] + 3.2, 11), mk('Controle', p0.position[0] - 3, p0.position[2] + 4, 12)]);
    await f.sleep(1500);
    const A = f.ents(e => e.name === 'Kenji')[0], B = f.ents(e => e.name === 'Controle')[0];
    await window.vtt.socket.request('needs.set', { sceneId: st.viewSceneId, tokenIds: [A.id, B.id], on: true, values: { fatigue: 60 } });
    await f.sleep(600);
    return { pools: pools.length, heat: pools.map(p => p.heat?.power), bathers: bathers.map(b => [b.pose, b.expression, b.furniture?.h]), dressed, A: A.id, B: B.id, pool: p0.id };`, 180000)).r;
  // banhistas relaxando (gerados)
  await mainEval(page, `const f = window.__f; const p = f.byPrim('onsen-pool')[1] || f.byPrim('onsen-pool')[0]; f.look(p, 3.6, 2.4, 0.5, 1.2); await f.frames(50);`);
  await shot(page, 'p_onsen_bathers');
  out.soak = (await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    const { A, B, pool } = ${JSON.stringify(out.gen)};
    const t0 = performance.now();
    await app.places.soak(A, pool);
    await f.sleep(2500);
    const a = st.entity(A), p = st.entity(pool);
    const dx = a.position[0] - p.position[0], dz = a.position[2] - p.position[2];
    const inside = (dx * dx) / ((p.params.w / 2) ** 2) + (dz * dz) / ((p.params.d / 2) ** 2) < 1;
    const v = app.scenes.view(A);
    const { setPose } = await import('/js/actions/movement.js');
    await setPose(app, B, 'sit_floor');
    await f.sleep(500);
    const before = [st.entity(A).needs?.fatigue, st.entity(B).needs?.fatigue];
    await app.socket.request('needs.advance', { hours: 2 });
    await f.sleep(800);
    const after = [st.entity(A).needs?.fatigue, st.entity(B).needs?.fatigue];
    f.look(p, 2.6, 1.6, 0.6, -1.4); await f.frames(40);
    return { pose: a.pose, furn: a.furniture?.id === pool, expr: a.expression, inside, anim: v?.animState || v?.anim?.name || null, before, after, ms: Math.round(performance.now() - t0) };`, 120000)).r;
  await shot(page, 'p_onsen_soak');
  // jogadora entra e sai com o próprio token
  const { ctx: pctx, page: pp } = await joinAsPlayer(browser, base, roomId, 'Yuna', msgs);
  out.player = (await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    const u = Object.values(st.state.users).find(x => x.name === 'Yuna');
    const { createEntity } = await import('/js/shared/entities.js');
    const C = await import('/js/characters/catalog.js');
    const p = f.byPrim('onsen-pool')[1];
    await st.createEntities([createEntity('token', { name: 'Yuna', position: [p.position[0] + 2.5, p.position[1] + 0.02, p.position[2] + 3], ownerIds: [u.id], media: { type: 'doll', recipe: { ...C.randomRecipe(77), name: 'Yuna' } }, size: [1, 1.7] })]);
    await f.sleep(1200);
    return { user: u.id, pool: p.id, tok: f.ents(e => e.name === 'Yuna')[0]?.id };`)).r;
  await pp.waitForTimeout(1500);
  out.playerSoak = (await mainEval(pp, `
    const app = window.vtt, st = app.store;
    const { pool, tok } = ${JSON.stringify(out.player)};
    const items = [];
    for (const fn of app.contextMenuProviders) { try { const r = fn({ entity: st.entity(pool) }); if (r) items.push(...r.map(i => i.label)); } catch {} }
    await app.places.soak(tok, pool);
    await new Promise(r => setTimeout(r, 2500));
    const e = st.entity(tok);
    const r1 = { pose: e.pose, furn: e.furniture?.id === pool, expr: e.expression };
    await app.places.leave(tok);
    await new Promise(r => setTimeout(r, 1500));
    const e2 = st.entity(tok);
    let clubErr = null; try { await app.socket.request('scene.update', { id: st.viewSceneId, changes: { club: { on: false } } }); } catch (err) { clubErr = err.message; }
    return { menu: items, in: r1, out: { pose: e2.pose, furn: !!e2.furniture, expr: e2.expression }, clubErr };`, 60000)).r;
  await pctx.close();
  const ok = out.gen.pools >= 2 && out.gen.bathers.length >= 2 && out.gen.bathers.every(b => b[0] === 'sit')
    && out.soak.pose === 'sit' && out.soak.furn && out.soak.inside && out.soak.expr === 'serene'
    && out.soak.after[0] < out.soak.before[0] - 20 && out.soak.after[1] > out.soak.after[0] + 15
    && out.playerSoak.in.pose === 'sit' && out.playerSoak.in.furn && !out.playerSoak.out.furn && !!out.playerSoak.clubErr;
  const bad = msgs.filter(m => /pageerror|\[error\]/.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: ok && !bad.length, out, bad: bad.slice(0, 8) };
};
