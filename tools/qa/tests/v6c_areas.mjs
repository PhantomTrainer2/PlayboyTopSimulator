// V6-C (27/28): áreas do mestre. Mestre desenha com a ferramenta 🚧 (retângulo arrastando e polígono clicando);
// numeração ATP global sem reaproveitar; jogadora não vê as áreas nem recebe as ATPs; presa na área travada não sai
// andando (WASD em 3ª pessoa), nem pelo console (token.move, entity.update, entrar em veículo); mestre libera e ela
// sai; teleporte na mesma cena sem ping-pong; posição ao vivo (gmarea.at) dispara; teleporte para outra cena leva o
// grupo e troca a cena da mesa. Prints: v6c-areas-gm.png, v6c-areas-props.png, v6c-areas-player.png, v6c-areas-lock.png,
// v6c-areas-cross.png
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pp = P.page;
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const box = await page.evaluate(() => { const r = document.querySelector('.scene-canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  // ---------------------------------------------------------------- 1) mestre desenha com a ferramenta (mouse de verdade)
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 26, 14); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update(); app.interaction.setTool('gm-areas'); await new Promise(r => setTimeout(r, 500)); return 1;`);
  const scr = (x, z) => ev(page, `const T = await import('three'); const v = new T.Vector3(${x}, 0, ${z}).project(window.vtt.engine.camera); const r = window.vtt.interaction.dom.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];`);
  // retângulo travado: (-3,-3) a (3,3)
  let [ax, ay] = await scr(-3, -3), [bx, by] = await scr(3, 3);
  await page.mouse.move(ax, ay); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(ax + (bx - ax) * i / 10, ay + (by - ay) * i / 10);
  await page.mouse.up();
  await sleep(900);
  // polígono teleporte (ATP): 4 cliques + Enter, em volta de (10, 0)
  await ev(page, `window.vtt.interaction.setTool('select'); window.vtt.interaction.setTool('gm-areas'); return 1;`);
  await ev(page, `/* muda o tipo para teleporte e a forma para polígono pelos selects da barra */
    const sels = [...document.querySelectorAll('.toolbar select')]; const set = (s, v) => { s.value = v; s.dispatchEvent(new Event('change')); };
    set(sels.find(s => [...s.options].some(o => o.value === 'teleport')), 'teleport'); set([...document.querySelectorAll('.toolbar select')].find(s => [...s.options].some(o => o.value === 'poly')), 'poly'); return sels.length;`);
  for (const [x, z] of [[8.5, -1.5], [11.5, -1.5], [11.5, 1.5], [8.5, 1.5]]) { const [sx, sy] = await scr(x, z); await page.mouse.click(sx, sy); await sleep(120); }
  await page.keyboard.press('Enter');
  await sleep(900);
  out.drawn = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'gmarea').map(e => ({ id: e.id, mode: e.mode, name: e.name, num: e.num, n: e.pts.length, pos: e.position }));`);
  await ev(page, `for (const id of ['gmarea-' + Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'gmarea' && e.mode === 'teleport')?.id]) document.querySelectorAll('.window .win-btn').forEach(b => { if (b.title === 'Fechar') b.click(); }); window.vtt.interaction.setTool('select'); return 1;`);
  const lockId = out.drawn.find(a => a.mode === 'lock')?.id, atp1 = out.drawn.find(a => a.mode === 'teleport')?.id;
  // ---------------------------------------------------------------- 2) o resto pelo código: ATP2 (20,0), ATP-del, cena B com ATP, token da jogadora
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const sq = (x, z, r = 1.5) => [[-r, -r], [r, -r], [r, r], [-r, r]];
    const mk = async (x, z, extra = {}, sid) => (await st.createEntity(createEntity('gmarea', { mode: 'teleport', name: 'ATP', position: [x, 0, z], pts: sq(), ...extra }), sid)).ids[0];
    const atp2 = await mk(20, 0);
    const tmp = await mk(30, 0); const tmpNum = st.entity(tmp).num; await st.deleteEntities([tmp]);
    const atp4 = await mk(10, 10);
    const sB = (await app.socket.request('scene.create', { scene: { name: 'Cena B (porão)' } })).id;
    await new Promise(r => setTimeout(r, 400));
    const atp3 = await mk(0, 0, { name: 'Escada do porão' }, sB);
    await st.updateEntities([{ id: '${atp1}', changes: { dest: atp2 } }, { id: atp2, changes: { dest: '${atp1}' } }, { id: atp4, changes: { dest: atp3, cross: 'party' } }]);
    await st.createEntities([
      createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [pid], facing: 0 }),
      createEntity('token', { name: 'Parceiro', position: [-12, 0, 6], ownerIds: [pid] }),
      createEntity('prop', { name: 'Carroça QA', primitive: 'box', position: [1, 0, 1] }),
    ]);
    await new Promise(r => setTimeout(r, 900));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const nums = Object.values(st.state.scenes).flatMap(s => Object.values(s.entities)).filter(e => e.kind === 'gmarea' && e.mode === 'teleport').map(e => e.name + '#' + e.num);
    return { atp2, atp3, atp4, sB, tmpNum, tok: E('Heroína'), tok2: E('Parceiro'), cart: E('Carroça QA'), nums, sA: st.viewSceneId };`);
  const { atp2, atp3, atp4, sB, tok, tok2, cart, sA } = out.setup;
  await sleep(600);
  await page.screenshot({ path: `${outDir}/v6c-areas-gm.png` });
  // janela de propriedades da ATP1 (destino entre todas as ATPs, inclusive da outra cena)
  out.props = await ev(page, `window.vtt.gmAreas.openProps('${atp1}'); await new Promise(r => setTimeout(r, 400));
    const w = [...document.querySelectorAll('.window')].pop(); const s = [...w.querySelectorAll('select')].find(x => [...x.options].some(o => /ATP/.test(o.textContent)));
    return { title: w.querySelector('.win-title')?.textContent, options: s ? [...s.options].map(o => o.textContent) : [] };`);
  await page.screenshot({ path: `${outDir}/v6c-areas-props.png` });
  // ---------------------------------------------------------------- 3) jogadora: não vê ATPs; área travada chega mas não aparece
  await pp.waitForTimeout(1200);
  out.player = await ev(pp, `const app = window.vtt, st = app.store; const a = Object.values(st.scene.entities).filter(e => e.kind === 'gmarea');
    const v = a[0] && app.scenes.view(a[0].id);
    return { kinds: a.map(e => e.mode), helperVisible: v ? v.helper.visible : null, n: st.scene.gmAreasN };`);
  // ---------------------------------------------------------------- 4) presa: anda (W) para fora em 3ª pessoa e não sai
  await ev(pp, `const app = window.vtt; const v = app.scenes.view('${tok}'); app.interaction.select(['${tok}']); app.cameras.setMode('follow', { view: v }); app.cameras.followYaw = -Math.PI / 2; app.cameras.followPitch = 0.6; await new Promise(r => setTimeout(r, 800)); return 1;`);
  await pp.mouse.click(60, 500);
  await pp.keyboard.down('KeyW'); await sleep(2600); await pp.keyboard.up('KeyW');
  await sleep(900);
  out.walk = await ev(pp, `const v = window.vtt.scenes.view('${tok}'); return { x: +v.displayPos.x.toFixed(2), z: +v.displayPos.z.toFixed(2), server: window.vtt.store.entity('${tok}').position.map(n => +n.toFixed(2)) };`);
  await pp.screenshot({ path: `${outDir}/v6c-areas-lock.png` });
  out.gmServerPos = await ev(page, `return window.vtt.store.entity('${tok}').position.map(n => +n.toFixed(2));`);
  const pTry = code => ev(pp, `const app = window.vtt, st = app.store, s = app.socket, sid = st.viewSceneId;
    const t = async (f) => { try { const r = await f(); return 'OK ' + JSON.stringify(r ?? '').slice(0, 60); } catch (e) { return 'ERRO ' + e.message; } };
    return (async () => { ${code} })();`);
  out.cheat = await pTry(`return {
    move: await t(() => s.request('token.move', { sceneId: sid, id: '${tok}', position: [9, 0, 0] })),
    update: await t(() => s.request('entity.update', { sceneId: sid, id: '${tok}', changes: { position: [0, 0, 9] } })),
    jumpUp: await t(() => s.request('entity.update', { sceneId: sid, id: '${tok}', changes: { position: [0, 8, 0] } })),
    vehicle: await t(() => s.request('interact', { sceneId: sid, entityId: '${cart}', action: 'enter', value: { tokenId: '${tok}' } })),
    clientMove: await t(() => st.moveToken('${tok}', [9, 0, 0])),
    editArea: await t(() => st.updateEntity('${lockId}', { on: false })),
    makeArea: await t(() => s.request('entity.create', { sceneId: sid, entity: { kind: 'gmarea', mode: 'teleport', pts: [[0,0],[1,0],[1,1]] } })),
    inside: await t(() => s.request('token.move', { sceneId: sid, id: '${tok}', position: [1, 0, -1] })),
  };`);
  out.afterCheat = await ev(page, `return window.vtt.store.entity('${tok}').position.map(n => +n.toFixed(2));`);
  // mestre libera a Heroína → sai
  await ev(page, `await window.vtt.store.updateEntity('${lockId}', { free: ['${tok}'] }); return 1;`);
  await sleep(500);
  out.freed = await pTry(`return await t(() => s.request('token.move', { sceneId: sid, id: '${tok}', position: [6, 0, 0] }));`);
  // ---------------------------------------------------------------- 5) teleporte na mesma cena, sem ping-pong
  out.tp1 = await pTry(`await t(() => s.request('token.move', { sceneId: sid, id: '${tok}', position: [10, 0, 0.3] })); await new Promise(r => setTimeout(r, 500)); return st.entity('${tok}').position.map(n => +n.toFixed(2));`);
  out.tpStay = await pTry(`await t(() => s.request('token.move', { sceneId: sid, id: '${tok}', position: [20.4, 0, 0.4] })); await new Promise(r => setTimeout(r, 400)); return st.entity('${tok}').position.map(n => +n.toFixed(2));`);
  out.tpBack = await pTry(`await t(() => s.request('token.move', { sceneId: sid, id: '${tok}', position: [24, 0, 0] })); await new Promise(r => setTimeout(r, 300));
    await t(() => s.request('token.move', { sceneId: sid, id: '${tok}', position: [20, 0, 0] })); await new Promise(r => setTimeout(r, 500)); return st.entity('${tok}').position.map(n => +n.toFixed(2));`);
  // posição ao vivo (andando sem parar): gmarea.at dentro da ATP1
  out.live = await pTry(`await t(() => s.request('token.move', { sceneId: sid, id: '${tok}', position: [6, 0, 0] })); await new Promise(r => setTimeout(r, 300));
    const r = await t(() => s.request('gmarea.at', { sceneId: sid, id: '${tok}', p: [9.9, 0, 0.1] })); await new Promise(r => setTimeout(r, 400)); return { r, pos: st.entity('${tok}').position.map(n => +n.toFixed(2)) };`);
  // ---------------------------------------------------------------- 6) outra cena: ATP4 → ATP3 (cena B), leva o grupo e troca a cena da mesa
  await ev(pp, `const app = window.vtt; const v = app.scenes.view('${tok}'); app.cameras.setMode('follow', { view: v }); await new Promise(r => setTimeout(r, 1600)); return 1;`);
  out.cross0 = await pTry(`return await t(() => s.request('token.move', { sceneId: sid, id: '${tok}', position: [10, 0, 10.2] }));`);
  await sleep(3500);
  out.cross = await ev(pp, `const app = window.vtt, st = app.store; const e = st.entity('${tok}'), e2 = st.entity('${tok2}');
    return { active: st.state.activeSceneId === '${sB}', view: st.viewSceneId === '${sB}', tok: e ? e.position.map(n => +n.toFixed(2)) : null, tok2: e2 ? e2.position.map(n => +n.toFixed(2)) : null, cam: app.cameras.mode, follow: app.cameras.followTarget?.e?.id === '${tok}' };`);
  await pp.screenshot({ path: `${outDir}/v6c-areas-cross.png` });
  out.gmCross = await ev(page, `const st = window.vtt.store; return { inB: !!st.state.scenes['${sB}'].entities['${tok}'], inA: !!st.state.scenes['${sA}'].entities['${tok}'], active: st.state.activeSceneId === '${sB}' };`);
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 20);
  const C = out.cheat, near = (p, x, z, d = 1.6) => p && Math.hypot(p[0] - x, p[2] - z) <= d;
  out.checks = {
    drawn: !!lockId && !!atp1 && out.drawn.find(a => a.id === atp1)?.n === 4,
    numbering: out.setup.nums.length === 4 && !out.setup.nums.some(n => n.endsWith('#' + out.setup.tmpNum)) && new Set(out.setup.nums.map(n => n.split('#')[1])).size === 4,
    props: out.props.options.some(o => /porão/.test(o)) && out.props.options.length >= 3,
    playerHidden: out.player.kinds.every(k => k === 'lock') && out.player.helperVisible === false,
    walkInside: Math.abs(out.walk.x) < 3 && Math.abs(out.walk.z) < 3 && Math.abs(out.gmServerPos[0]) < 3,
    cheat: /^ERRO .*travada/.test(C.move) && /^ERRO .*travada/.test(C.update) && /^ERRO .*travada/.test(C.jumpUp) && /^ERRO .*travada/.test(C.vehicle) && /^OK ""/.test(C.clientMove) && JSON.stringify(out.afterCheat) === '[1,0,-1]' && /^ERRO/.test(C.editArea) && /^ERRO/.test(C.makeArea) && /^OK/.test(C.inside),
    freed: /^OK/.test(out.freed),
    tp1: near(out.tp1, 20, 0), tpStay: near(out.tpStay, 20.4, 0.4, 0.2), tpBack: near(out.tpBack, 10, 0),
    live: near(out.live.pos, 20, 0),
    cross: out.cross.active && out.cross.view && !!out.cross.tok && near(out.cross.tok, 0, 0) && !!out.cross.tok2 && out.cross.follow && out.gmCross.inB && !out.gmCross.inA,
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
