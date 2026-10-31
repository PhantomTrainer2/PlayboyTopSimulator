// V5-N (item 112): estados com animação aplicados pelo mestre — boneco pintado, personagem de PNG e imagem comum:
// mancando (compõe com o estilo de andar do pacote K), com frio (abraça e treme), braço ferido, resfriado (espirra/tosse),
// tonto; bebida QUENTE baixa o resfriado (gelado não, até o mestre ligar 🧊 no token); jogadora vê a mesma animação;
// velocidade reduzida; prints.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { setup, look, anims, ev, sleep } from './v5k_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  const roomId = await joinAsGM(page, base);
  const J = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  const P = J.page;
  const uid = await ev(P, `return window.vtt.store.user.id;`);
  const sc = await setup(page, { tokens: [
    { name: 'Manca', kind: 'doll', at: [-3, 0, 0], facing: Math.PI / 2, owner: uid },
    { name: 'Frio', kind: 'doll', at: [-1.5, 0, 0], facing: Math.PI / 2 },
    { name: 'Braco', kind: 'doll', at: [0, 0, 0], facing: Math.PI / 2 },
    { name: 'Gripe', kind: 'doll', at: [1.5, 0, 0], facing: Math.PI / 2, owner: uid },
    { name: 'PNG', kind: 'png', at: [3, 0, 0], facing: Math.PI / 2 },
    { name: 'Img', kind: 'image', at: [4.5, 0, 0], facing: Math.PI / 2 },
  ], wallZ: -8, tree: null });
  const id = sc.ids;
  out.puppetOk = sc.puppetOk;
  const state = (tokenIds, sid, extra = {}) => ev(page, `await window.vtt.socket.request('needs.state', { sceneId: window.vtt.store.viewSceneId, tokenIds: ${JSON.stringify(tokenIds)}, id: '${sid}', ...${JSON.stringify(extra)} }); return true;`);
  await ev(page, `await window.vtt.store.updateEntity('${id.Manca}', { walkStyle: 'feminine' });`);
  await state([id.Manca, id.PNG], 'mancando');
  await state([id.Frio], 'frio');
  await state([id.Braco], 'braco_ferido');
  await state([id.Gripe], 'resfriado');
  await state([id.Img], 'mancando');
  await state([id.Img], 'tonto');
  await sleep(2500);
  // parado: animação composta no boneco/PNG
  const idleG = await anims(page, id);
  const idleP = await anims(P, id);
  S.idle = { gm: idleG, player: idleP, ok: /^idle~L/.test(idleG.Manca) && /^idle~__CS/.test(idleG.Frio) && /^idle~__A_/.test(idleG.Braco) && (/~___S$/.test(idleG.Gripe) || ['sneeze', 'cough'].includes(idleG.Gripe)) && /^idle~L/.test(idleG.PNG || '') && idleP.Frio === idleG.Frio && idleP.Manca === idleG.Manca };
  // prints nítidos: sem profundidade de campo (pacote L) só neste teste
  await ev(page, `const pf = window.vtt.engine.postfx; if (pf?.settings) { pf.settings.dof = false; pf.applyExtras?.(); } return true;`);
  await look(page, [0.75, 0, 0], { yaw: 0, dist: 7.5, height: 1.2, wait: 2500 });
  await page.screenshot({ path: `${outDir}/n-states-front.png` });
  await look(page, [-1.5, 0, 0], { yaw: 0, dist: 3.2, height: 0.6, wait: 2500 });
  await page.screenshot({ path: `${outDir}/n-states-close.png` });
  // andando: Manca (estilo feminino) manca POR CIMA do estilo; a imagem comum balança
  const walk = await ev(page, `
    const app = window.vtt, st = app.store;
    const v = app.scenes.view('${id.Manca}'), vi = app.scenes.view('${id.Img}');
    st.moveToken('${id.Manca}', [-3, 0, 9], Math.PI / 2);
    st.moveToken('${id.Img}', [4.5, 0, 9], Math.PI / 2);
    const seen = new Set(); let tilt = 0;
    for (let i = 0; i < 24; i++) { await new Promise(r => setTimeout(r, 80)); seen.add(v.custom?.controller?.curAnim); const q = vi.act?.group?.quaternion; if (q) tilt = Math.max(tilt, Math.abs(q.z) + Math.abs(q.x)); }
    return { anims: [...seen], imgTilt: +tilt.toFixed(3), speedMul: app.needs.mods('${id.Manca}').speed };
  `);
  S.walk = { ...walk, ok: walk.anims.some(a => a === 'walk_feminine~L___') && walk.imgTilt > 0.02 && walk.speedMul < 0.8 };
  // andando devagar (passos curtos, como em 3ª pessoa) de lado para a câmera: prints no meio do ciclo
  await ev(page, `window.vtt.store.moveToken('${id.Manca}', [-3, 0, 6], -Math.PI / 2); return true;`);
  await sleep(2500);
  await look(page, [-3, 0, 3], { yaw: 90, dist: 4.2, height: 0.5, wait: 400 });
  for (let k = 0; k < 3; k++) {
    await ev(page, `const st = window.vtt.store; for (let i = 1; i <= 6; i++) { st.moveToken('${id.Manca}', [-3, 0, ${6 - k * 2} - i * 0.33], -Math.PI / 2); await new Promise(r => setTimeout(r, 115)); } return true;`);
    await page.screenshot({ path: `${outDir}/n-limp-walk${k}.png` });
  }
  await sleep(1500);
  // resfriado: espirro/tosse de vez em quando (animação de uma vez no boneco)
  const shots = await ev(page, `
    const app = window.vtt; const v = app.scenes.view('${id.Gripe}'); const seen = new Set();
    for (let i = 0; i < 90; i++) { await new Promise(r => setTimeout(r, 200)); const a = v.custom?.controller?.curAnim; if (a) seen.add(a); if (seen.has('sneeze') || seen.has('cough')) break; }
    return [...seen];
  `, 60000);
  S.sneeze = { seen: shots, ok: shots.includes('sneeze') || shots.includes('cough') };
  // bebida quente baixa o resfriado; gelada não (até o mestre ligar 🧊 neste token)
  await ev(page, `await window.vtt.inventory.add('${id.Gripe}', { kind: 'drink', name: 'Chá quente', qty: 2 }); await window.vtt.inventory.add('${id.Gripe}', { kind: 'drink', name: 'Refrigerante gelado', qty: 3 });`);
  await sleep(500);
  const drink = await ev(P, `
    const app = window.vtt, inv = app.inventory, s = () => app.store.entity('${id.Gripe}').states?.resfriado?.s ?? 0;
    const use = async n => { const it = inv.find('${id.Gripe}', x => x.name === n); await inv.use('${id.Gripe}', it.id, { by: '${id.Gripe}' }); await new Promise(r => setTimeout(r, 400)); return s(); };
    const s0 = s(); const afterHot = await use('Chá quente'); const afterCold = await use('Refrigerante gelado');
    return { s0, afterHot, afterCold };
  `);
  await state([id.Gripe], 'resfriado', { cold: 0.2 });
  const cold2 = await ev(P, `
    const app = window.vtt, inv = app.inventory; const it = inv.find('${id.Gripe}', x => x.name === 'Refrigerante gelado');
    await inv.use('${id.Gripe}', it.id, { by: '${id.Gripe}' }); await new Promise(r => setTimeout(r, 400));
    return app.store.entity('${id.Gripe}').states?.resfriado?.s ?? 0;
  `);
  S.hotCold = { ...drink, coldAfterGmToggle: cold2, ok: drink.afterHot < drink.s0 - 0.2 && Math.abs(drink.afterCold - drink.afterHot) < 0.01 && cold2 < drink.afterCold - 0.15 };
  // jogadora não aplica nem tira estados
  const cheat = await ev(P, `try { await window.vtt.socket.request('needs.state', { sceneId: window.vtt.store.viewSceneId, tokenIds: ['${id.Manca}'], id: 'mancando', s: null }); return 'ACEITO'; } catch (e) { return 'recusado: ' + e.message; }`);
  S.cheat = { r: cheat, ok: cheat.startsWith('recusado') };
  // a janela "Condições…" do mestre mostra os estados
  await ev(page, `window.vtt.conditionsDialog('${id.Frio}'); return true;`);
  await sleep(500);
  S.condDialog = await ev(page, `const w = [...document.querySelectorAll('.window')].find(x => /Condições/.test(x.textContent)); return w ? { states: w.querySelectorAll('.nd-state').length, on: w.querySelectorAll('.nd-state.on').length } : null;`);
  S.condDialog.ok = S.condDialog.states >= 11 && S.condDialog.on === 1;
  await page.screenshot({ path: `${outDir}/n-cond-dialog.png` });
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.pass = Object.values(S).every(x => x?.ok !== false) && !out.pageErrors.length;
  await J.ctx.close();
  return out;
};
