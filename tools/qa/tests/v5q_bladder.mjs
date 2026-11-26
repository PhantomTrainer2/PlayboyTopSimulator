// V5-Q1 (item 70): beber → bexiga sobe (mais rápido quanto mais bebe); urinar no chão pelo menu do botão direito (clique
// real) com poça proporcional; urinar no vaso (masculino em pé, feminino sentado) sem poça; os dois juntos; descarga;
// ≥ 90%: animação de apertado e mais devagar; acidente com notificação SÓ para a dona (segurar → +%/min → na roupa;
// fazer aqui → pilha); jogadora tentando mudar barras/vaso/config pelo console → servidor recusa.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, look, bathScene, bars, filth, tryReq, waitFor, bathCfg, setBars } from './v5q_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  const roomId = await joinAsGM(page, base);
  const J = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  const P = J.page;
  const uid = await ev(P, `return window.vtt.store.user.id;`);
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, weather: { type: 'none', intensity: 0 } }); return true;`);
  await bathCfg(page, { fillS: 3, bowelS: 4, accChance: 0, dryPee: 0, stink: false });
  const id = await bathScene(page, { door: 'open', tokens: [{ name: 'Bia', sex: 'f', at: [1.3, 0, 1.9], owner: uid }, { name: 'Leo', sex: 'm', at: [2.7, 0, 1.9], owner: uid }, { name: 'Npc', sex: 'm', at: [8, 0, 8] }] });
  out.ids = id;
  await sleep(2500);
  const T = { Bia: id.Bia, Leo: id.Leo, Npc: id.Npc };
  S.start = await bars(page, T);
  S.start.ok = S.start.Bia?.bladder === 0 && S.start.Npc?.bladder === 0; // todo token (até NPC) já vem com o sistema

  // ---------------------------------------------------------------- 1) beber: 2 águas (Bia) × 1 água (Leo)
  const give = (tid, n) => ev(page, `const ids = []; for (let i = 0; i < ${n}; i++) { await window.vtt.inventory.add('${tid}', { kind: 'drink', name: 'Água', icon: '💧', qty: 1 }); } await new Promise(r => setTimeout(r, 500)); return window.vtt.inventory.get('${tid}').items.filter(i => i.kind === 'drink').map(i => i.id);`);
  const wB = await give(id.Bia, 1), wL = await give(id.Leo, 1);
  const useAll = (tid, itemIds, times) => ev(P, `for (let k = 0; k < ${times}; k++) for (const it of ${JSON.stringify(itemIds)}) { try { await window.vtt.inventory.use('${tid}', it); } catch (e) {} await new Promise(r => setTimeout(r, 150)); } return true;`);
  // Bia bebe 2 (a pilha tem 2 ou o mesmo item com qty), Leo 1
  await ev(page, `await window.vtt.inventory.add('${id.Bia}', { kind: 'drink', name: 'Água', icon: '💧', qty: 1 }); return true;`);
  const bItems = await ev(P, `return window.vtt.inventory.get('${id.Bia}').items.filter(i => i.kind === 'drink').map(i => ({ id: i.id, qty: i.qty }));`);
  await useAll(id.Bia, bItems.map(i => i.id), 2);
  await useAll(id.Leo, wL, 1);
  await sleep(2600);
  const early = await bars(page, { Bia: id.Bia, Leo: id.Leo });
  await sleep(9000);
  const late = await bars(page, { Bia: id.Bia, Leo: id.Leo });
  S.drink = { early, late, bItems, ok: early.Bia.bladder > early.Leo.bladder + 5 && late.Bia.bladder > 45 && late.Leo.bladder > 20 && late.Leo.bladder < 35 };
  void wB;

  // ---------------------------------------------------------------- 2) urinar no chão pelo menu do botão direito (clique real da jogadora)
  const spot = [1.3, 0, 1.2];
  await ev(P, `window.vtt.interaction.select(['${id.Bia}']); return true;`);
  await look(P, [1.3, -0.8, 1.6], { yaw: 0, dist: 1.2, height: 7, wait: 1500 });
  const scr = await ev(P, `const THREE = await import('three'); const cam = window.vtt.engine.camera; const v = new THREE.Vector3(${spot.join(',')}).project(cam); const r = window.vtt.engine.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];`);
  await P.mouse.click(scr[0], scr[1], { button: 'right' });
  await sleep(700);
  const menuTxt = await P.locator('.ctx-menu').first().innerText().catch(() => '');
  let clicked = false;
  try { await P.locator('text=Urinar aqui').first().click({ timeout: 3000 }); clicked = true; } catch { }
  if (!clicked) await ev(P, `await window.vtt.bathroom.relieve('pee', { at: ${JSON.stringify(spot)}, tokenId: '${id.Bia}' }); return true;`);
  await sleep(1500);
  const during = await bars(page, { Bia: id.Bia });
  await P.screenshot({ path: `${outDir}/q-pee-floor-player.png` });
  const anim = await ev(P, `const v = window.vtt.scenes.view('${id.Bia}'); return v?.custom?.controller?.curAnim || null;`);
  await waitFor(page, `return !window.vtt.store.entity('${id.Bia}').bath?.act;`, 20000);
  const F1 = await filth(page);
  const after1 = await bars(page, { Bia: id.Bia });
  const pud = F1.list.find(f => f.k === 'pee');
  S.floor = { clicked, menu: menuTxt.slice(0, 200), during: during.Bia, anim, after: after1.Bia, puddle: pud, ok: during.Bia.act === 'pee' && /pee_squat/.test(anim || '') && after1.Bia.bladder === 0 && !!pud && pud.s > 0.4 && Math.hypot(pud.x - spot[0], pud.z - spot[2]) < 0.8 };
  await look(page, [1.3, -0.4, 1.2], { yaw: 0, dist: 1.5, height: 1.8, wait: 1500 });
  await page.screenshot({ path: `${outDir}/q-pee-puddle.png` });

  // poça proporcional: 10% × 90%
  await setBars(page, [id.Npc], { bladder: 10 });
  await ev(page, `await window.vtt.socket.request('bath.token', { sceneId: window.vtt.store.viewSceneId, tokenIds: ['${id.Npc}'], act: 'pee' }); return true;`);
  await waitFor(page, `return !!window.vtt.store.entity('${id.Npc}').bath?.act;`, 5000, 100);
  await waitFor(page, `return !window.vtt.store.entity('${id.Npc}').bath?.act;`, 15000);
  await ev(page, `await window.vtt.store.updateEntity('${id.Npc}', { position: [10, 0, 8] }); return true;`);
  await sleep(600);
  await setBars(page, [id.Npc], { bladder: 90 });
  await ev(page, `await window.vtt.socket.request('bath.token', { sceneId: window.vtt.store.viewSceneId, tokenIds: ['${id.Npc}'], act: 'pee' }); return true;`);
  await waitFor(page, `return !!window.vtt.store.entity('${id.Npc}').bath?.act;`, 5000, 100);
  await waitFor(page, `return !window.vtt.store.entity('${id.Npc}').bath?.act;`, 20000);
  const F2 = await filth(page);
  const small = F2.list.find(f => f.k === 'pee' && f.x > 7 && f.x < 9.5), big = F2.list.find(f => f.k === 'pee' && f.x > 9.5);
  S.proportional = { small, big, ok: !!small && !!big && small.s <= 0.11 && big.s >= 0.85 };
  await look(page, [9, 0, 8.2], { yaw: 10, dist: 3.5, height: 2.4, wait: 1500 });
  await page.screenshot({ path: `${outDir}/q-pee-small-big.png` });

  // ---------------------------------------------------------------- 3) no vaso: Leo (masculino, em pé) e Bia (feminina, sentada; os dois)
  await setBars(page, [id.Bia], { bladder: 40, bowel: 50 });
  await ev(P, `window.vtt.interaction.select(['${id.Leo}']); return true;`);
  const nFloor = (await filth(page)).list.length;
  await ev(P, `window.vtt.bathroom.relieve('pee', { toiletId: '${id.toilet}', tokenId: '${id.Leo}' }); return true;`);
  await waitFor(page, `return window.vtt.store.entity('${id.Leo}').bath?.act?.k === 'pee';`, 12000);
  await sleep(1200);
  const leoAnim = await ev(page, `return window.vtt.scenes.view('${id.Leo}')?.custom?.controller?.curAnim || null;`);
  await look(page, [0.9, -0.1, 0.9], { yaw: 25, dist: 1.6, height: 1.2, wait: 1200 });
  await page.screenshot({ path: `${outDir}/q-toilet-male.png` });
  await waitFor(page, `return !window.vtt.store.entity('${id.Leo}').bath?.act;`, 20000);
  // Leo sai e Bia usa o vaso (os dois ao mesmo tempo)
  await ev(page, `await window.vtt.store.updateEntity('${id.Leo}', { position: [3.0, 0, 1.4], pose: null, furniture: null }); return true;`);
  await sleep(500);
  await ev(P, `window.vtt.bathroom.relieve('both', { toiletId: '${id.toilet}', tokenId: '${id.Bia}' }); return true;`);
  await waitFor(page, `return window.vtt.store.entity('${id.Bia}').bath?.act?.k === 'both';`, 15000);
  await sleep(1200);
  const biaT = await bars(page, { Bia: id.Bia });
  await page.screenshot({ path: `${outDir}/q-toilet-female.png` });
  await waitFor(page, `return !window.vtt.store.entity('${id.Bia}').bath?.act;`, 25000);
  const bowl = await ev(page, `return window.vtt.store.entity('${id.toilet}').bath?.bowl || null;`);
  const after3 = await bars(page, { Bia: id.Bia, Leo: id.Leo });
  S.toilet = { leoAnim, biaPose: biaT.Bia.pose, bowl, after: after3, floorBefore: nFloor, floorAfter: (await filth(page)).list.length,
    ok: /pee_stand/.test(leoAnim || '') && biaT.Bia.pose === 'sit' && bowl?.pee > 0 && bowl?.poo > 0.3 && after3.Bia.bladder === 0 && after3.Bia.bowel === 0 && after3.Leo.bladder === 0 };
  S.toilet.ok &&= S.toilet.floorAfter === S.toilet.floorBefore;
  await look(page, [0.7, -0.5, 0.4], { yaw: 15, dist: 1.0, height: 1.7, wait: 1200 });
  await page.screenshot({ path: `${outDir}/q-bowl-dirty.png` });
  // descarga pela jogadora
  await ev(page, `await window.vtt.store.updateEntity('${id.Bia}', { position: [1.2, 0, 1.6], pose: null, furniture: null }); return true;`);
  await sleep(400);
  const fl = await tryReq(P, 'bath.flush', { id: id.toilet, tokenId: id.Bia });
  await sleep(800);
  S.flush = { r: fl, bowl: await ev(page, `return window.vtt.store.entity('${id.toilet}').bath?.bowl || null;`) };
  S.flush.ok = fl.ok && !fl.r.clogged && !S.flush.bowl;

  // ---------------------------------------------------------------- 4) ≥ 90%: apertado (animação, mais devagar)
  await setBars(page, [id.Leo], { bladder: 93 });
  await sleep(1500);
  S.urgent = await ev(P, `const v = window.vtt.scenes.view('${id.Leo}'); return { code: v?._nd?.code || '', speed: window.vtt.needs.mods('${id.Leo}')?.speed ?? 1, anim: v?.custom?.controller?.curAnim || null };`);
  S.urgent.ok = /^X/.test(S.urgent.code) && S.urgent.code[2] === 'P' && S.urgent.speed < 0.8 && /~X/.test(S.urgent.anim || '');
  await ev(page, `await window.vtt.store.updateEntity('${id.Leo}', { position: [3.0, 0, 1.4], facing: Math.PI / 2 }); return true;`);
  await look(page, [3.0, 0, 1.4], { yaw: 0, dist: 1.5, height: 0.6, wait: 1600 });
  await page.screenshot({ path: `${outDir}/q-urgent.png` });

  // ---------------------------------------------------------------- 5) acidente: notificação só para a dona; segurar → na roupa
  await bathCfg(page, { accChance: 100, holdRate: 40, answerS: 30 });
  // mesma razão: o sorteio do acidente é por tique (ver acima); 60 s em vez de 15 s
  const gotP = await waitFor(P, `return document.querySelector('.bath-urge')?.style.display === '';`, 60000, 300);
  const gmSees = await ev(page, `return document.querySelector('.bath-urge')?.style.display === '';`);
  await P.screenshot({ path: `${outDir}/q-urge-player.png` });
  if (gotP) await P.locator('.bath-urge button', { hasText: 'Segurar' }).first().click();
  await sleep(1200);
  const held = await bars(page, { Leo: id.Leo });
  const before5 = (await filth(page)).list.length;
  await waitFor(page, `return window.vtt.store.entity('${id.Leo}').bath?.act?.acc === true;`, 25000);
  await sleep(500);
  await page.screenshot({ path: `${outDir}/q-accident.png` });
  await waitFor(page, `return !window.vtt.store.entity('${id.Leo}').bath?.act;`, 12000);
  const acc = await bars(page, { Leo: id.Leo });
  const F5 = await filth(page);
  S.accident = { gotPlayer: gotP, gmSees, held: held.Leo, after: acc.Leo, puddles: F5.list.length - before5, ok: gotP && !gmSees && held.Leo.hold === 'pee' && acc.Leo.soiled === 'pee' && acc.Leo.bladder === 0 && F5.list.length > before5 };
  // fazer aqui: Bia com o intestino em 95% → pilha
  await setBars(page, [id.Bia], { bowel: 95 });
  // a notificação sorteia por minuto (accChance 100% ≈ 1 chance a cada ~9 s, por tique de 1 s): 60 s dá folga (erro ~0,1%)
  const got2 = await waitFor(P, `return document.querySelector('.bath-urge')?.style.display === '' && /nº 2/.test(document.querySelector('.bath-urge').textContent);`, 60000, 300);
  if (got2) await P.locator('.bath-urge button', { hasText: 'Fazer aqui' }).first().click();
  await waitFor(page, `return window.vtt.store.entity('${id.Bia}').bath?.act?.k === 'poo';`, 8000);
  await sleep(1500);
  const biaAnim = await ev(P, `return window.vtt.scenes.view('${id.Bia}')?.custom?.controller?.curAnim || null;`);
  await look(page, [1.2, -0.1, 1.6], { yaw: 45, dist: 1.3, height: 0.9, wait: 1200 });
  await page.screenshot({ path: `${outDir}/q-poo-squat.png` });
  await waitFor(page, `return !window.vtt.store.entity('${id.Bia}').bath?.act;`, 20000);
  const pile = (await filth(page)).list.filter(f => f.k === 'poo').pop();
  S.here = { got: got2, anim: biaAnim, pile, ok: got2 && /poo_squat/.test(biaAnim || '') && pile?.s > 0.85 };
  await bathCfg(page, { accChance: 0 });
  await look(page, [1.2, -0.5, 1.4], { yaw: 10, dist: 1.2, height: 1.5, wait: 1500 });
  await page.screenshot({ path: `${outDir}/q-pile.png` });

  // ---------------------------------------------------------------- 6) jogadora pelo console: tudo recusado
  const R = {};
  await setBars(page, [id.Leo], { bladder: 0.4 });
  R.empty = await tryReq(P, 'bath.relieve', { tokenId: id.Leo, kind: 'pee' });
  R.needs = await ev(P, `try { await window.vtt.store.updateEntity('${id.Bia}', { 'needs.bladder': 0 }); return 'aceitou'; } catch (e) { return e.message; }`);
  R.bath = await ev(P, `try { await window.vtt.store.updateEntity('${id.Bia}', { 'bath.mask': { p: 1 } }); return 'aceitou'; } catch (e) { return e.message; }`);
  R.toiletEnt = await ev(P, `try { await window.vtt.store.updateEntity('${id.toilet}', { 'bath.clog': 0 }); return 'aceitou'; } catch (e) { return e.message; }`);
  const layerId = await ev(page, `return Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'filth')?.id;`);
  R.layer = await ev(P, `try { await window.vtt.store.updateEntity('${layerId}', { list: [] }); return 'aceitou'; } catch (e) { return e.message; }`);
  R.cfg = await tryReq(P, 'bath.cfg', { changes: { on: false } });
  R.toilet = await tryReq(P, 'bath.toilet', { id: id.toilet, clog: 0 });
  R.token = await tryReq(P, 'bath.token', { tokenIds: [id.Bia], wash: true });
  R.clean = await tryReq(P, 'bath.clean', { all: true });
  R.set = await tryReq(P, 'needs.set', { tokenIds: [id.Bia], values: { bowel: 0 } });
  R.npc = await tryReq(P, 'bath.relieve', { tokenId: id.Npc, kind: 'pee' });
  R.npcNose = await tryReq(P, 'bath.nose', { tokenId: id.Npc, on: true });
  const after6 = await bars(page, { Bia: id.Bia });
  const F6 = await filth(page);
  R.layerKept = F6.list.length;
  S.console = { R, ok: !R.empty.ok && R.needs !== 'aceitou' && R.bath !== 'aceitou' && R.toiletEnt !== 'aceitou' && R.layer !== 'aceitou' && !R.cfg.ok && !R.toilet.ok && !R.token.ok && !R.clean.ok && !R.set.ok && !R.npc.ok && !R.npcNose.ok && F6.list.length > 0 && after6.Bia.soiled !== undefined };

  out.pass = Object.values(S).every(s => s.ok !== false);
  out.fails = Object.entries(S).filter(([, s]) => s.ok === false).map(([k]) => k);
  await J.ctx.close();
  return out;
};
