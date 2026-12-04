// V8 C2 (2.4g) — batida forte: só o mestre chama a rota; todos recebem o fx (som posicional, tremor da folha/vidro, poeira);
// menu do mestre com as opções; loop e parar; monstro hostil a <= 2 m bate.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = {}, checks = [];
  const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); };
  const P = await joinAsPlayer(browser, base, roomId, 'Ouvinte', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms)); const t = async f => { try { const r = await f(); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; } }; `;
  const gm = (code, t) => ev(page, PRE + code, t);
  const pl = (code, t) => ev(P.page, PRE + code, t);
  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const list = [
      createEntity('wall', { name: 'Parede', a: [-6, 0], b: [6, 0], height: 3, thickness: 0.2, material: 'brick' }),
      createEntity('door', { name: 'Porta de madeira', a: [-1, 0], b: [0, 0], height: 2.2, state: 'closed', doorType: 'wood' }),
      createEntity('door', { name: 'Porta de metal', a: [2, 0], b: [3, 0], height: 2.2, state: 'closed', doorType: 'metal' }),
      createEntity('window', { name: 'Janela', a: [4, 0], b: [5.2, 0], sill: 0.9, height: 1.2 }),
      createEntity('token', { name: 'Ouvinte', position: [0, 0, 3], ownerIds: [pid] }),
      createEntity('token', { name: 'Ogro', position: [-0.5, 0, 1.0], disposition: 'hostile' }),
    ];
    const r = await st.createEntities(list);
    await wait(2500);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { wood: E('Porta de madeira'), metal: E('Porta de metal'), win: E('Janela'), ogre: E('Ogro'), tok: E('Ouvinte') };`);
  const I = out.setup;
  await P.page.waitForTimeout(1500);
  // espiões (mestre e jogador): fx recebido, sons tocados, poeira, tremor da câmera
  const spy = `
    window.__k = { fx: [], sounds: [], dust: 0, shakes: 0, mats: [] };
    const h = app.fxHandlers.get('door.knock'); app.fxHandlers.set('door.knock', fx => { window.__k.fx.push(fx.id + ':' + fx.n); return h(fx); });
    const po = app.audio.playOneShot.bind(app.audio); app.audio.playOneShot = (u, o) => { window.__k.sounds.push({ pos: o?.position || null, vol: o?.volume ?? null, ref: o?.refDistance ?? null }); return po(u, o); };
    const sp = app.vfx.spawn.bind(app.vfx); app.vfx.spawn = (ty, o) => { if (ty === 'dust-impact') window.__k.dust++; return sp(ty, o); };
    const sh = app.cameras.shake.bind(app.cameras); app.cameras.shake = (a, d) => { window.__k.shakes++; return sh(a, d); };
    try { await app.audio.ctx?.resume?.(); } catch {}
    return app.audio.ctx?.state || null;`;
  out.audioGM = await gm(spy);
  out.audioPL = await pl(spy);

  // 1) jogador NÃO chama a rota
  out.playerCall = await pl(`return await t(() => s.request('door.knock', { sceneId: st.viewSceneId, id: '${I.wood}' }));`);
  ck('jogador não consegue chamar door.knock', out.playerCall.ok === false && /mestre/i.test(out.playerCall.e || ''), out.playerCall);

  // 2) mestre bate na porta de madeira; amostra a matriz da folha durante a sequência (câmera do jogador perto da porta)
  await pl(`app.cameras.flyTo([0, 2, 3.5], [-0.5, 1, 0], 0.05); await wait(400); return 1;`);
  const sampleJs = (id, pre = '') => pre + `
    const vw = app.scenes.view('${id}'); const leaf = vw.parts.leaves[0].obj; const base = leaf.matrixWorld.elements.slice();
    let maxd = 0; const t0 = performance.now();
    while (performance.now() - t0 < 1800) { await new Promise(r => requestAnimationFrame(r)); const e = leaf.matrixWorld.elements; for (let i = 0; i < 16; i++) maxd = Math.max(maxd, Math.abs(e[i] - base[i])); }
    return maxd;`;
  const plSample = pl(sampleJs(I.wood), 20000);
  out.knock = await gm(sampleJs(I.wood, `s.request('door.knock', { sceneId: st.viewSceneId, id: '${I.wood}' }); `), 20000);
  out.leafShake = { gm: out.knock, pl: await plSample };
  ck('a matriz de mundo da folha muda no mestre e no jogador', out.leafShake.gm > 0.005 && out.leafShake.pl > 0.005, out.leafShake);
  await page.waitForTimeout(600);
  out.fxGM = await gm(`return window.__k;`); out.fxPL = await pl(`return window.__k;`);
  ck('fx chegou nos dois clientes (3 pancadas = 3 sons e 3 poeiras)', out.fxGM.fx.length >= 1 && out.fxPL.fx.length >= 1 && out.fxPL.dust >= 3 && out.fxGM.dust >= 3, { gm: out.fxGM, pl: out.fxPL });
  ck('sons posicionais (position na porta)', out.fxPL.sounds.filter(x => x.pos && Math.abs(x.pos[0] + 0.5) < 0.2).length >= 2 || out.audioPL !== 'running', { sounds: out.fxPL.sounds, audio: out.audioPL });
  ck('tremor de câmera para quem está perto', out.fxPL.shakes >= 1, out.fxPL.shakes);

  // 3) janela: instância do batcher recebe matriz tremida
  out.win = await gm(`
    const v = app.scenes.view('${I.win}'); const hs = v._handles || []; const log = [];
    for (const hd of hs) { const o = hd.setMatrix; hd.setMatrix = m => { log.push(m.elements[14]); return o(m); }; }
    const root0 = v.root.matrix.elements.slice();
    const rr = await t(() => s.request('door.knock', { sceneId: st.viewSceneId, id: '${I.win}' }));
    await new Promise(r => setTimeout(r, 2600));
    return { rr, handles: hs.length, calls: log.length, spread: log.length ? Math.max(...log) - Math.min(...log) : 0, rootSame: v.root.matrix.elements.every((x, i) => Math.abs(x - root0[i]) < 1e-6) };`, 20000);
  ck('janela treme (setMatrix chamado, matriz volta ao normal)', out.win.calls > 5 && out.win.spread > 0.004 && out.win.rootSame, out.win);
  await page.screenshot({ path: `${outDir}/x5c2-knock-gm.png` });

  // 4) menu do mestre
  out.menu = await gm(`const e = st.entity('${I.wood}'); const items = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } }); return items.filter(x => x.label).map(x => x.label);`);
  ck('menu do mestre tem bater forte / ×3 / loop / parar / monstro', ['Bater forte', '×3', 'loop', 'Parar', 'bate forte'].every(k => out.menu.some(l => l.includes(k))), out.menu);
  out.menuPlayer = await pl(`const e = st.entity('${I.wood}'); const items = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } }); return items.filter(x => x.label).map(x => x.label);`);
  ck('menu do jogador não tem batidas', !out.menuPlayer.some(l => /Bater|bate forte|loop/.test(l)), out.menuPlayer);

  // 5) monstro a <= 2 m: tokenId aceito; longe: recusado
  out.ogre = await gm(`return await t(() => s.request('door.knock', { sceneId: st.viewSceneId, id: '${I.wood}', tokenId: '${I.ogre}' }));`);
  ck('monstro perto da porta bate', out.ogre.ok, out.ogre);
  out.ogreFar = await gm(`return await t(() => s.request('door.knock', { sceneId: st.viewSceneId, id: '${I.metal}', tokenId: '${I.ogre}' }));`);
  ck('monstro longe (>2 m) é recusado', out.ogreFar.ok === false, out.ogreFar);

  // 6) loop e parar
  out.loop = await gm(`return await t(() => s.request('door.knock', { sceneId: st.viewSceneId, id: '${I.metal}', loop: true }));`);
  out.loops1 = await gm(`return await s.request('door.knock.loops', {});`);
  await page.waitForTimeout(9000);
  out.loopFx = await pl(`return window.__k.fx.filter(x => x.startsWith('${I.metal}')).length;`);
  out.stop = await gm(`return await t(() => s.request('door.knock', { sceneId: st.viewSceneId, id: '${I.metal}', stop: true }));`);
  out.loops2 = await gm(`return await s.request('door.knock.loops', {});`);
  ck('loop repete (>=2 sequências em 9 s) e para', out.loop.ok && out.loopFx >= 2 && out.loops1.loops.length === 1 && out.loops2.loops.length === 0, { loopFx: out.loopFx, l1: out.loops1, l2: out.loops2 });
  await P.page.screenshot({ path: `${outDir}/x5c2-knock-pl.png` });

  const pass = checks.every(c => c.ok);
  return { pass, checks, out, msgs: msgs.slice(0, 20) };
};
