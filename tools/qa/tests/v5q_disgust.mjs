// V5-Q1 (itens 70 e 86): fedor → nojo (mais rápido perto da origem; máscara anula; tapar o nariz pelo prompt com clique
// real reduz; Vigor alto resiste) → vômito (poça) e TODOS os atributos −1 por alguns minutos, que depois voltam;
// sujeira alta fede para quem está perto; correr suja; o chuveiro (ligado pela jogadora) limpa, com animação de banho.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, look, bathScene, bars, filth, tryReq, waitFor, bathCfg, setBars } from './v5q_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  const roomId = await joinAsGM(page, base);
  const J = await joinAsPlayer(browser, base, roomId, 'Ana', msgs);
  const P = J.page;
  const uid = await ev(P, `return window.vtt.store.user.id;`);
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, weather: { type: 'none', intensity: 0 } }); return true;`);
  await bathCfg(page, { accChance: 0, dryPee: 0, dryVomit: 0, disgustMul: 1.8, vomitMin: 0.3, disgustDecay: 2 });
  const id = await bathScene(page, { door: 'open', tokens: [
    { name: 'Ana', sex: 'f', at: [10, 0, 6], owner: uid }, { name: 'Rui', sex: 'm', at: [12, 0, 6], owner: uid },
    { name: 'Zeca', sex: 'm', at: [11, 0, 10] }, { name: 'Fraco', sex: 'm', at: [-6, 0, 10] }, { name: 'Forte', sex: 'm', at: [-4, 0, 10] }, { name: 'Vizinho', sex: 'm', at: [-8, 0, 2] },
  ] });
  out.ids = id;
  await sleep(2000);
  // Vigor diferente (Ordem Paranormal: VIG 1 × 4)
  await ev(page, `const st = window.vtt.store; await st.updateActor('${id['Forte:actor']}', { 'data.atributos.VIG': 4 }); await st.updateActor('${id['Fraco:actor']}', { 'data.atributos.VIG': 1 }); return true;`);

  // ---------------------------------------------------------------- 1) pilha grande (100%) e quem está perto
  await setBars(page, [id.Zeca], { bowel: 99 });
  await ev(page, `await window.vtt.socket.request('bath.token', { sceneId: window.vtt.store.viewSceneId, tokenIds: ['${id.Zeca}'], act: 'poo' }); return true;`);
  await waitFor(page, `return !!window.vtt.store.entity('${id.Zeca}').bath?.act;`, 5000, 100);
  await waitFor(page, `return !window.vtt.store.entity('${id.Zeca}').bath?.act;`, 20000);
  const pile = (await filth(page)).list.find(f => f.k === 'poo');
  await ev(page, `await window.vtt.store.updateEntity('${id.Zeca}', { position: [30, 0, 30] }); return true;`);
  S.pile = { pile, ok: pile?.s >= 0.95 };
  // Ana a 0,6 m da pilha; Rui a 0,6 m com máscara de gás (posta pela jogadora); Fraco/Forte a 1,6 m de uma segunda pilha
  const px = pile.x, pz = pile.z;
  await ev(page, `const st = window.vtt.store; await st.updateEntity('${id.Ana}', { position: [${px - 0.6}, 0, ${pz}], facing: 0 }); await st.updateEntity('${id.Rui}', { position: [${px + 0.6}, 0, ${pz}], facing: Math.PI });
    await window.vtt.inventory.add('${id.Rui}', { kind: 'generic', name: 'Máscara de gás', icon: '😷', qty: 1, data: { mask: 1 } }); return true;`);
  await sleep(500);
  const maskId = await ev(P, `return window.vtt.inventory.get('${id.Rui}').items.find(i => /máscara/i.test(i.name))?.id;`);
  const putMask = await tryReq(P, 'bath.mask', { tokenId: id.Rui, itemId: maskId });
  await ev(P, `window.vtt.interaction.select(['${id.Ana}']); return true;`);
  await sleep(4000);
  const b1 = await bars(page, { Ana: id.Ana, Rui: id.Rui });
  // prompt de tapar o nariz na tela da jogadora (clique real)
  const pill = await ev(P, `const b = document.querySelector('.bath-nose'); return b && b.style.display === '' ? b.textContent : null;`);
  await P.screenshot({ path: `${outDir}/q-nose-prompt.png` });
  if (pill) await P.locator('.bath-nose').click();
  await sleep(1200);
  const n0 = (await bars(page, { Ana: id.Ana })).Ana.disgust;
  await sleep(4000);
  const n1 = (await bars(page, { Ana: id.Ana })).Ana;
  const noseRate = (n1.disgust - n0) / 4;
  const animNose = await ev(page, `return window.vtt.scenes.view('${id.Ana}')?.custom?.controller?.curAnim || null;`);
  await look(page, [px - 0.6, 0, pz], { yaw: 60, dist: 1.6, height: 0.9, wait: 1500 });
  await page.screenshot({ path: `${outDir}/q-nose-hold.png` });
  // solta o nariz (clique de novo) e mede a taxa sem
  await P.locator('.bath-nose').click().catch(() => { });
  await sleep(1500);
  const m0 = (await bars(page, { Ana: id.Ana })).Ana.disgust;
  await sleep(3000);
  const m1 = (await bars(page, { Ana: id.Ana })).Ana.disgust;
  const freeRate = (m1 - m0) / 3;
  S.stink = { putMask, first: b1, pill, nose: n1.nose, noseRate: +noseRate.toFixed(2), freeRate: +freeRate.toFixed(2), animNose,
    ok: putMask.ok && b1.Ana.disgust > 10 && b1.Rui.disgust === 0 && b1.Rui.mask && !!pill && n1.nose === true && noseRate < freeRate * 0.5 && /~..N/.test(animNose || '') };

  // ---------------------------------------------------------------- 2) vômito → poça + atributos −1 → voltam
  const attr = aid => ev(page, `const st = window.vtt.store; const { computeDerived } = await import('/js/ui/sheet.js'); const a = st.actor('${aid}'); const d = computeDerived(a, st.system(a.systemId)); return { ...d.atributos, fx: (a.effects || []).filter(f => f.source === 'bath').map(f => f.label) };`);
  const before = await attr(id['Ana:actor']);
  const vomited = await waitFor(page, `return window.vtt.store.entity('${id.Ana}').bath?.act?.k === 'vomit';`, 40000, 300);
  let vAnim = null;
  for (let i = 0; i < 12 && !/vomit/.test(vAnim || ''); i++) { await sleep(250); vAnim = await ev(page, `return window.vtt.scenes.view('${id.Ana}')?.custom?.controller?.curAnim || null;`); }
  await look(page, [px - 0.4, 0, pz], { yaw: 120, dist: 1.8, height: 0.8, wait: 300 });
  await page.screenshot({ path: `${outDir}/q-vomit.png` });
  await waitFor(page, `return !window.vtt.store.entity('${id.Ana}').bath?.act;`, 12000);
  await sleep(800);
  const during = await attr(id['Ana:actor']);
  const vom = (await filth(page)).list.find(f => f.k === 'vomit');
  const afterV = (await bars(page, { Ana: id.Ana })).Ana;
  // sai de perto: o nojo cai
  await ev(page, `await window.vtt.store.updateEntity('${id.Ana}', { position: [${px - 9}, 0, ${pz}] }); return true;`);
  await sleep(6000);
  const awayB = (await bars(page, { Ana: id.Ana })).Ana;
  const away = awayB.disgust;
  out.awayPos = awayB.pos;
  const back = await waitFor(page, `const st = window.vtt.store; return !(st.actor('${id['Ana:actor']}').effects || []).some(f => f.source === 'bath');`, 30000, 1000);
  const restored = await attr(id['Ana:actor']);
  const keysA = Object.keys(before).filter(k => k !== 'fx');
  S.vomit = { vomited, anim: vAnim, before, during, restored, puddle: vom, afterDisgust: afterV.disgust, away,
    ok: vomited && /vomit/.test(vAnim || '') && keysA.every(k => during[k] === before[k] - 1) && during.fx.length === 1 && back && keysA.every(k => restored[k] === before[k]) && !!vom && afterV.disgust <= 60 && away < afterV.disgust - 3 };
  await look(page, [px - 0.2, 0, pz], { yaw: 20, dist: 2.2, height: 1.8, wait: 1500 });
  await page.screenshot({ path: `${outDir}/q-pile-vomit.png` });

  // ---------------------------------------------------------------- 3) Vigor alto resiste (mesma distância de outra pilha)
  await setBars(page, [id.Zeca], { bowel: 99 });
  await ev(page, `const st = window.vtt.store; await st.updateEntity('${id.Zeca}', { position: [-5, 0, 12] }); return true;`);
  await sleep(600);
  await ev(page, `await window.vtt.socket.request('bath.token', { sceneId: window.vtt.store.viewSceneId, tokenIds: ['${id.Zeca}'], act: 'poo' }); return true;`);
  await waitFor(page, `return !!window.vtt.store.entity('${id.Zeca}').bath?.act;`, 5000, 100);
  await waitFor(page, `return !window.vtt.store.entity('${id.Zeca}').bath?.act;`, 20000);
  await ev(page, `const st = window.vtt.store; await st.updateEntity('${id.Zeca}', { position: [30, 0, 30] }); await st.updateEntity('${id.Fraco}', { position: [-6.4, 0, 11.6] }); await st.updateEntity('${id.Forte}', { position: [-3.6, 0, 11.6] }); return true;`);
  out.vigorFilth = (await filth(page)).list.filter(f => f.k === 'poo');
  out.vigorZeca = (await bars(page, { Zeca: id.Zeca })).Zeca;
  await sleep(6000);
  const vg = await bars(page, { Fraco: id.Fraco, Forte: id.Forte });
  S.vigor = { fraco: vg.Fraco.disgust, forte: vg.Forte.disgust, pos: [vg.Fraco.pos, vg.Forte.pos], ok: vg.Fraco.disgust > 3 && vg.Forte.disgust < vg.Fraco.disgust * 0.8 };

  // ---------------------------------------------------------------- 4) sujeira alta fede para quem está perto
  await ev(page, `const st = window.vtt.store; await st.updateEntity('${id.Ana}', { position: [-8.6, 0, 2] }); return true;`);
  await setBars(page, [id.Ana], { dirt: 97, disgust: 0 });
  await setBars(page, [id.Vizinho], { disgust: 0 });
  await sleep(6000);
  const vz = await bars(page, { Vizinho: id.Vizinho, Ana: id.Ana });
  S.dirtStink = { vizinho: vz.Vizinho.disgust, ana: vz.Ana.disgust, ok: vz.Vizinho.disgust > 2 && vz.Ana.disgust < 1 };

  // ---------------------------------------------------------------- 5) correr suja (atividade)
  const d0 = (await bars(page, { Rui: id.Rui })).Rui.dirt;
  for (let i = 0; i < 12; i++) { await ev(page, `await window.vtt.store.updateEntity('${id.Rui}', { position: [${i % 2 ? 14 : 20}, 0, 3] }); return true;`); await sleep(1000); }
  const d1 = (await bars(page, { Rui: id.Rui })).Rui.dirt;
  S.activity = { d0, d1, ok: d1 > d0 + 0.4 };

  // ---------------------------------------------------------------- 6) chuveiro: a jogadora toma banho (menu) → limpa, animação
  const shower = await ev(P, `return window.vtt.store.entity('${id.shower}');`);
  await ev(page, `await window.vtt.store.updateEntity('${id.Ana}', { position: [3.0, 0, 1.6] }); return true;`);
  await sleep(800);
  await ev(P, `const st = window.vtt.store; window.vtt.bathroom.takeShower(st.entity('${id.shower}'), st.entity('${id.Ana}')); return true;`);
  await waitFor(page, `return !!window.vtt.store.entity('${id.shower}').bath?.on;`, 10000);
  await sleep(3500);
  const sAnim = await ev(P, `return window.vtt.scenes.view('${id.Ana}')?.custom?.controller?.curAnim || null;`);
  await look(page, [3.45, 0, 0.55], { yaw: -25, dist: 1.7, height: 0.8, wait: 1500 });
  await page.screenshot({ path: `${outDir}/q-shower.png` });
  await waitFor(page, `return (window.vtt.store.entity('${id.Ana}').needs?.dirt ?? 100) < 5;`, 15000);
  const clean = (await bars(page, { Ana: id.Ana })).Ana;
  const loop = await ev(page, `const a = window.vtt.audio; return { has: !!a._spotStates?.has('bathshw-${id.shower}'), sid: a._spotStates?.get('bathshw-${id.shower}')?.sid || null };`);
  S.shower = { anim: sAnim, dirt: clean.dirt, loop, ok: /shower/.test(sAnim || '') && clean.dirt < 5 && loop.has && loop.sid === 'banheiro.chuveiro' };
  await tryReq(P, 'bath.shower', { id: id.shower, tokenId: id.Ana, on: false });
  void shower;

  // ---------------------------------------------------------------- 7) banho em água grande (lago): o cliente da dona avisa; fora da água, recusado
  await ev(page, `const st = window.vtt.store; const { createEntity } = await import('/js/shared/entities.js'); await st.createEntities([createEntity('water', { name: 'Lago QA', position: [40, 0, 0], size: [14, 14], depth: 2.5 })]); return true;`);
  await sleep(2500);
  const lake = await ev(page, `return Object.values(window.vtt.store.scene.entities).find(e => e.name === 'Lago QA')?.id;`);
  await setBars(page, [id.Ana], { dirt: 80 });
  await ev(page, `await window.vtt.store.updateEntity('${id.Ana}', { position: [40, 0, 0] }); return true;`);
  await sleep(1500);
  const surf = await ev(P, `const v = window.vtt.scenes.view('${id.Ana}'); const p = v.displayPos; const s = window.vtt.water?.surfaceAt?.(p.x, p.z, { y: p.y }); return s ? { id: s.entityId, y: +s.y.toFixed(2), depth: s.depth, swim: !!window.vtt.water.isSwimming?.(v), py: +p.y.toFixed(2) } : null;`);
  const washedLake = await waitFor(page, `return (window.vtt.store.entity('${id.Ana}').needs?.dirt ?? 100) < 40;`, 15000);
  const outside = await tryReq(P, 'bath.wash', { tokenId: id.Rui, waterId: lake });
  S.lake = { surf, dirt: (await bars(page, { Ana: id.Ana })).Ana.dirt, outside, ok: washedLake && !outside.ok };

  out.pass = Object.values(S).every(s => s.ok !== false);
  out.fails = Object.entries(S).filter(([, s]) => s.ok === false).map(([k]) => k);
  await J.ctx.close();
  return out;
};
