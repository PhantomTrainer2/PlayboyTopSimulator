// V5-Q1 (itens 71–77): jogar itens no vaso pelo painel (cliques reais) e dar descarga; tamanho do item entope
// (padrão por tipo/nome e definido pelo mestre por item e por tipo); entupido + descarga → a água se espalha SÓ no
// cômodo com a porta fechada (porta aberta: passa); desentupidor (sem ele, recusado); vaso destruído → jato para
// cima e a água aumenta até o mestre fechar o registro; consertar; secar.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, look, bathScene, bars, filth, floodBox, tryReq, waitFor, bathCfg } from './v5q_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  const roomId = await joinAsGM(page, base);
  const J = await joinAsPlayer(browser, base, roomId, 'Leo', msgs);
  const P = J.page;
  const uid = await ev(P, `return window.vtt.store.user.id;`);
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, weather: { type: 'none', intensity: 0 } }); return true;`);
  await bathCfg(page, { accChance: 0, floodFlush: 6, floodDry: 0, stink: false });
  const id = await bathScene(page, { door: 'closed', tokens: [{ name: 'Leo', sex: 'm', at: [1.6, 0, 1.4], owner: uid }] });
  out.ids = id;
  const T = id.toilet;
  const give = (name, kind, data = {}) => ev(page, `await window.vtt.inventory.add('${id.Leo}', { kind: '${kind}', name: ${JSON.stringify(name)}, icon: '📦', qty: 1, data: ${JSON.stringify(data)} }); return true;`);
  await give('Moeda de ouro', 'money');
  await give('Espada longa', 'weapon');
  await give('Adaga', 'weapon');
  await give('Bigorna de papel', 'generic', { size: 1.5 });
  await sleep(800);
  const tb = () => ev(page, `return JSON.parse(JSON.stringify(window.vtt.store.entity('${T}').bath || {}));`);

  // ---------------------------------------------------------------- 1) moeda pelo painel (cliques reais) + descarga
  await ev(P, `window.vtt.interaction.select(['${id.Leo}']); window.vtt.bathroom.toiletPanel('${T}'); return true;`);
  await P.waitForSelector('.bath-dlg', { timeout: 8000 });
  await P.locator('.bath-dlg button', { hasText: 'Jogar item no vaso' }).first().click();
  await sleep(600);
  await P.screenshot({ path: `${outDir}/q-toss-list.png` });
  const sizes = await ev(P, `return [...document.querySelectorAll('.bath-dlg .bath-item')].map(e => e.textContent.replace(/\\s+/g, ' ').trim()).slice(0, 6);`);
  await P.locator('.bath-item', { hasText: 'Moeda de ouro' }).locator('button').first().click();
  await sleep(1500);
  const withCoin = await tb();
  await P.locator('.bath-dlg button', { hasText: 'Dar descarga' }).first().click();
  await sleep(1500);
  const afterCoin = await tb();
  S.coin = { sizes, withCoin: withCoin.items?.map(i => [i.n, i.s]), afterCoin, ok: withCoin.items?.length === 1 && withCoin.items[0].s <= 0.05 && !afterCoin.items && (afterCoin.clog || 0) < 0.05 && !afterCoin.leak };

  // ---------------------------------------------------------------- 2) espada → entope → a água fica no banheiro (porta fechada)
  const sword = await ev(P, `return window.vtt.inventory.get('${id.Leo}').items.find(i => i.name === 'Espada longa').id;`);
  const t1 = await tryReq(P, 'bath.toss', { id: T, tokenId: id.Leo, itemId: sword });
  const f1 = await tryReq(P, 'bath.flush', { id: T, tokenId: id.Leo });
  await sleep(9000);
  const box1 = await floodBox(page, T);
  await tryReq(P, 'bath.flush', { id: T, tokenId: id.Leo });
  await sleep(7000);
  await tryReq(P, 'bath.flush', { id: T, tokenId: id.Leo });
  await sleep(8000);
  const box2 = await floodBox(page, T);
  const inside = b => b && b.x0 >= 0 && b.x1 <= 4 && b.z0 >= 0 && b.z1 <= 3;
  S.clog = { toss: t1, flush: f1, box1, box2, bath: await tb(), ok: t1.ok && t1.r.size >= 1 && f1.ok && f1.r.clogged && box1?.area > 3 && inside(box1) && inside(box2) && box2.area > box1.area && box2.full === 1 };
  await look(page, [2, -1, 1.6], { yaw: 0, dist: 0.6, height: 7.5, wait: 1500 });
  await page.screenshot({ path: `${outDir}/q-flood-closed.png` });
  // porta aberta: a próxima descarga passa da porta
  await ev(page, `await window.vtt.store.updateEntity('${id.door}', { state: 'open' }); return true;`);
  await tryReq(P, 'bath.flush', { id: T, tokenId: id.Leo });
  await sleep(9000);
  const box3 = await floodBox(page, T);
  S.door = { box3, ok: !!box3 && box3.z1 > 3.2 && box3.area > box2.area };
  await look(page, [2, -1, 2.6], { yaw: 0, dist: 0.6, height: 9, wait: 1500 });
  await page.screenshot({ path: `${outDir}/q-flood-open.png` });
  await look(page, [1.4, -0.3, 1.2], { yaw: 25, dist: 1.4, height: 1.3, wait: 1200 });
  await page.screenshot({ path: `${outDir}/q-flood-close.png` });

  // ---------------------------------------------------------------- 3) desentupidor
  const noPl = await tryReq(P, 'bath.plunge', { id: T, tokenId: id.Leo });
  await give('Desentupidor', 'generic', { plunger: true });
  await sleep(600);
  const tries = [];
  let ok3 = false;
  for (let i = 0; i < 8 && !ok3; i++) {
    const r = await tryReq(P, 'bath.plunge', { id: T, tokenId: id.Leo });
    if (i === 0) {
      await sleep(900);
      out.plungeAnim = await ev(P, `return window.vtt.scenes.view('${id.Leo}')?.custom?.controller?.curAnim || null;`);
      await look(page, [0.9, -0.1, 0.9], { yaw: 40, dist: 1.6, height: 1.0, wait: 400 });
      await page.screenshot({ path: `${outDir}/q-plunge.png` });
    }
    await waitFor(page, `return !window.vtt.store.entity('${id.Leo}').bath?.act;`, 6000, 200);
    const c = (await tb()).clog;
    let fl = null;
    if (c < 1) { fl = await tryReq(P, 'bath.flush', { id: T, tokenId: id.Leo }); ok3 = fl.ok && !fl.r.clogged; await sleep(500); }
    tries.push({ r: r.ok ? r.r.clog : r.e, flush: fl?.r?.clogged ?? null });
  }
  S.plunger = { noPlunger: noPl, tries, anim: out.plungeAnim, bath: await tb(), ok: !noPl.ok && ok3 && /plunge/.test(out.plungeAnim || '') };

  // ---------------------------------------------------------------- 4) tamanhos: mestre por tipo (arma = 0,1) e por item (papel 1,5)
  await bathCfg(page, { sizes: { weapon: 0.1 } });
  await ev(page, `await window.vtt.socket.request('bath.toilet', { sceneId: window.vtt.store.viewSceneId, id: '${T}', clog: 0, clear: true }); return true;`);
  const dag = await ev(P, `return window.vtt.inventory.get('${id.Leo}').items.find(i => i.name === 'Adaga').id;`);
  const td = await tryReq(P, 'bath.toss', { id: T, tokenId: id.Leo, itemId: dag });
  const fd = await tryReq(P, 'bath.flush', { id: T, tokenId: id.Leo });
  const pap = await ev(P, `return window.vtt.inventory.get('${id.Leo}').items.find(i => i.name === 'Bigorna de papel').id;`);
  const tp = await tryReq(P, 'bath.toss', { id: T, tokenId: id.Leo, itemId: pap });
  const fp = await tryReq(P, 'bath.flush', { id: T, tokenId: id.Leo });
  S.sizes = { dagger: td.r?.size, daggerFlush: fd.r?.clogged, paper: tp.r?.size, paperFlush: fp.r?.clogged, ok: td.r?.size === 0.1 && fd.r?.clogged === false && tp.r?.size === 1.5 && fp.r?.clogged === true };
  await ev(page, `await window.vtt.socket.request('bath.toilet', { sceneId: window.vtt.store.viewSceneId, id: '${T}', clog: 0, clear: true, dry: true }); return true;`);
  await sleep(1500);

  // ---------------------------------------------------------------- 5) vaso destruído: jato para cima até fechar o registro
  await ev(page, `await window.vtt.destruction.damage('${T}', 999); return true;`);
  const wrecked = await waitFor(page, `return !!window.vtt.store.entity('${T}').wreck;`, 8000);
  await sleep(4000);
  const g1 = await floodBox(page, T);
  const spot = await ev(page, `const a = window.vtt.audio; return { has: !!a._spotStates?.has('bathgey-${T}'), sid: a._spotStates?.get('bathgey-${T}')?.sid || null, gey: window.vtt.bathroom.render.toilets.some(t => t.id === '${T}' && t.wreck) };`);
  await look(page, [0.9, 0.4, 0.9], { yaw: 35, dist: 2.4, height: 1.2, wait: 1200 });
  await page.screenshot({ path: `${outDir}/q-geyser.png` });
  await sleep(5000);
  const g2 = await floodBox(page, T);
  await ev(page, `await window.vtt.socket.request('bath.toilet', { sceneId: window.vtt.store.viewSceneId, id: '${T}', shut: true }); return true;`);
  await sleep(4000);
  const g3 = await floodBox(page, T);
  await sleep(4000);
  const g4 = await floodBox(page, T);
  const spotOff = await ev(page, `return !!window.vtt.audio._spotStates?.has('bathgey-${T}');`);
  await ev(page, `await window.vtt.socket.request('bath.toilet', { sceneId: window.vtt.store.viewSceneId, id: '${T}', repair: true, dry: true }); return true;`);
  await sleep(1500);
  const fixed = await ev(page, `const e = window.vtt.store.entity('${T}'); return { wreck: !!e.wreck, shut: !!e.bath?.shut };`);
  const dried = await filth(page);
  S.geyser = { wrecked, spot, g1: g1?.a, g2: g2?.a, g3: g3?.a, g4: g4?.a, spotOff, fixed, floods: Object.keys(dried.floods).length,
    ok: wrecked && spot.has && spot.sid === 'banheiro.jato' && g1?.a > 0.5 && g2?.a > g1.a + 1 && g4?.a <= g3?.a + 0.01 && !spotOff && !fixed.wreck && !fixed.shut && Object.keys(dried.floods).length === 0 };

  out.pass = Object.values(S).every(s => s.ok !== false);
  out.fails = Object.entries(S).filter(([, s]) => s.ok === false).map(([k]) => k);
  await J.ctx.close();
  return out;
};
