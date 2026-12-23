// V9 F3A (3.1, A4): um lugar, uma pessoa, no navegador (mestre + jogadora). Restaurante gerado (médio, semente 2: tem fregueses sentados).
//   A) a jogadora usa "Sentar" (a mesma função do item do menu) na cadeira de um cliente gerado → aviso, ninguém no mesmo ponto
//   B) numa cadeira livre ela senta normalmente
//   C) mestre e jogadora mandam, sem esperar, o mesmo móvel e o mesmo lugar → só um fica (servidor, mestre e jogadora)
//   node run.mjs http://localhost:3511 tests/y9_f3a_seat.mjs out/y9_f3a_seat
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const ev = async (pg, code, t = 180000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const room = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, room, 'Jogadora F3A', msgs);
  const uid = await ev(P.page, `return window.vtt.store.userId || window.vtt.store.me?.id || window.vtt.store.user?.id || null;`);

  const S = await ev(page, `
    const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
    const { generateMap } = await import('/js/engine/generators.js'), { createEntity } = await import('/js/shared/entities.js'), C = app.characters;
    const m = generateMap('restaurant', { size: 'medium', seed: 2 }); // o pequeno de semente 1 nasce sem fregueses
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    const uid = ${JSON.stringify(uid)} || Object.values(st.state.users).find(u => u.role === 'player')?.id;
    const E = Object.values(st.scene.entities), byId = new Map(E.map(e => [e.id, e]));
    const chairs = E.filter(e => e.kind === 'prop' && /^pack:chair/.test(e.primitive));
    const sitters = E.filter(e => e.kind === 'token' && e.furniture?.id && /^pack:chair/.test(byId.get(e.furniture.id)?.primitive || ''));
    const taken = new Set(sitters.map(t => t.furniture.id));
    const npc = sitters[0], chair = byId.get(npc.furniture.id);
    const far = c => sitters.every(t => Math.hypot(t.position[0] - c.position[0], t.position[2] - c.position[2]) > 0.7);
    const free = chairs.filter(c => !taken.has(c.id) && far(c))[0];
    const doll = (name, pos, owner) => createEntity('token', { name, position: pos, facing: 0, media: C.media(C.DEFAULT_RECIPE), size: C.tokenSize(C.DEFAULT_RECIPE), collider: { radius: 0.25, height: 1.7 }, ownerIds: owner ? [owner] : [] });
    const near = c => [c.position[0] + 0.9, c.position[1], c.position[2]];
    const P1 = doll('Jogadora A', near(chair), uid);
    const bench = createEntity('prop', { name: 'Banco QA', primitive: 'pack:bench-wood', position: [30, 0, 30], rotation: [0, 0, 0] });
    const P2 = doll('Jogadora B', [30, 0, 31.2], uid), G2 = doll('Figurante', [31, 0, 31.2], null);
    await st.createEntities([P1, bench, P2, G2]);
    await wait(6000);
    const find = n => Object.values(st.scene.entities).find(e => e.name === n);
    return { uid, npc: npc.id, npcName: npc.name, chair: chair.id, npcPos: npc.position, chairPos: chair.position, sitters: sitters.length, free: free?.id || null, freePos: free?.position || null,
      p1: find('Jogadora A').id, p2: find('Jogadora B').id, g2: find('Figurante').id, bench: find('Banco QA').id };
  `);
  await P.page.waitForTimeout(8000);

  const trySit = (tokenId, propId) => ev(P.page, `
    const app = window.vtt, wait = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 60 && !(app.scenes.view('${propId}') && app.store.entity('${tokenId}')); i++) await wait(500);
    const { sit } = await import('/js/actions/furniture.js');
    const toasts = [], old = app.toast; app.toast = (m, ...a) => { toasts.push(String(m)); return old.call(app, m, ...a); };
    try { await sit(app, '${tokenId}', '${propId}'); } finally { await wait(2500); app.toast = old; }
    const t = app.store.entity('${tokenId}');
    return { toasts, furniture: t.furniture || null, position: t.position, pose: t.pose || '' };
  `);
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const A = await trySit(S.p1, S.chair);
  A.distToNpc = +flat(A.position, S.npcPos).toFixed(3);
  await page.evaluate(() => 0);
  const shot = async name => { await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); const p = ${JSON.stringify(S.chairPos)}; app.engine.camera.position.set(p[0] + 1.8, p[1] + 2.2, p[2] + 1.8); app.cameras.controls.target.set(p[0], p[1] + 0.8, p[2]); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 2500)); return 1;`); await page.screenshot({ path: `${outDir}/${name}.png` }); };
  await shot('seat_ocupada');
  // a jogadora volta para o lado de uma cadeira livre e senta
  const reset = await ev(P.page, `
    const app = window.vtt, p = ${JSON.stringify(S.freePos)}, seen = {}; const h = m => { if (typeof m.data !== 'string') return; const t = JSON.parse(m.data).t; seen[t] = (seen[t] || 0) + 1; };
    app.store.socket.ws.addEventListener('message', h); const t0 = performance.now(); let erro = null;
    try { await app.store.socket.request('entity.update', { sceneId: app.store.viewSceneId, id: '${S.p1}', changes: { position: [p[0] + 0.9, p[1], p[2]], furniture: null, pose: '' } }, 90000); } catch (e) { erro = String(e.message || e); }
    app.store.socket.ws.removeEventListener('message', h); return { ms: Math.round(performance.now() - t0), erro, seen };
  `);
  await P.page.waitForTimeout(2000);
  const B = await trySit(S.p1, S.free);

  // C) corrida: os dois clientes mandam o mesmo lugar do mesmo banco sem esperar um pelo outro
  const send = (pg, id, dx) => ev(pg, `
    const app = window.vtt;
    try { await app.store.updateEntity('${id}', { position: [${30 + dx}, 0, 30], pose: 'sit', furniture: { id: '${S.bench}', slot: 1, mode: 'sit', h: 0.45 } }); return { ok: true }; }
    catch (e) { return { ok: false, error: String(e.message || e) }; }
  `);
  const [g, p] = await Promise.all([send(page, S.g2, 0), send(P.page, S.p2, 0.02)]);
  await page.waitForTimeout(2500);
  const onBench = `const E = window.vtt.store.scene.entities; return ['${S.g2}', '${S.p2}'].filter(id => E[id]?.furniture?.id === '${S.bench}');`;
  const seenGM = await ev(page, onBench), seenPlayer = await ev(P.page, onBench);
  const C = { gm: g, player: p, seenGM, seenPlayer };

  const checks = {
    haClienteGerado: S.sitters > 0 && !!S.free,
    ocupadaRecusa: A.furniture?.id !== S.chair && A.toasts.some(t => /lugar|ocupad/i.test(t)),
    ninguemNoMesmoPonto: A.distToNpc >= 0.45,
    livreSenta: B.furniture?.id === S.free && B.pose === 'sit',
    corridaSoUm: seenGM.length === 1 && seenPlayer.length === 1 && seenGM[0] === seenPlayer[0] && [g.ok, p.ok].filter(Boolean).length === 1,
  };
  return { pass: Object.values(checks).every(Boolean), checks, S, reset, A, B, C, erros: msgs.filter(m => /pageerror|\[P /.test(m)).slice(0, 8) };
};
