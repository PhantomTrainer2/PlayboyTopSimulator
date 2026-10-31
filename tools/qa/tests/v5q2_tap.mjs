// V5-Q2 (item 79): torneira ligada pela jogadora (fio d'água + som), encher cantil na pia, beber do cantil (sede baixa),
// encher balde no lago e copo (item comum pelo nome) no poço, jogar água: cantil não apaga a cadeira em chamas, balde
// apaga; copo d'água num NPC molha; jogadora recusada ao escrever torneira/tanque direto; inventário com o medidor.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, look, q2Scene, vessels, tryReq, waitFor, ent } from './v5q2_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  const roomId = await joinAsGM(page, base);
  const J = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  const P = J.page;
  const uid = await ev(P, `return window.vtt.store.user.id;`);
  const id = await q2Scene(page, {
    terrain: false, lake: [-12, 0, 2, 8, 8],
    props: [
      { name: 'Pia QA', prim: 'pack:sink-kitchen', at: [2, 0, -2] }, { name: 'Pia banheiro QA', prim: 'pack:sink-bathroom', at: [4.5, 0, -2] },
      { name: 'Poço QA', prim: 'pack:well', at: [8, 0, -2] }, { name: 'Cadeira QA', prim: 'pack:chair-wood', at: [2, 0, 5] },
    ],
    tokens: [{ name: 'Bia', sex: 'f', at: [0, 0, 0], owner: uid }, { name: 'Zé', sex: 'm', at: [6, 0, 6] }],
  });
  out.ids = id;
  await sleep(16000); // objetos novos só aparecem depois do pré-aquecimento (até 15 s nesta máquina)
  await ev(page, `const inv = window.vtt.inventory;
    await inv.add('${id.Bia}', { kind: 'vessel', name: 'Cantil', icon: '🧴', qty: 1, data: { cap: 1, water: 0 } });
    await inv.add('${id.Bia}', { kind: 'vessel', name: 'Balde', icon: '🪣', qty: 1, data: { cap: 10, water: 0 } });
    await inv.add('${id.Bia}', { kind: 'generic', name: 'Copo de vidro', icon: '🥛', qty: 1 });
    await window.vtt.socket.request('needs.set', { sceneId: window.vtt.store.viewSceneId, tokenIds: ['${id.Bia}'], values: { thirst: 80, stomach: 10 }, quiet: true });
    return true;`);
  await sleep(1200);
  const v0 = await vessels(P, id.Bia);
  S.vessels0 = { v0, ok: v0.Cantil?.cap === 1 && v0.Balde?.cap === 10 && v0['Copo de vidro']?.cap === 0.3 };

  // 1) torneira: a jogadora abre (anda até a pia), fio d'água
  await ev(P, `const app = window.vtt; await app.firewater.tapToggle(app.store.entity('${id['Pia QA']}')); return true;`);
  await waitFor(page, `return !!window.vtt.store.entity('${id['Pia QA']}').tap?.on;`, 8000);
  const tap = await ent(page, id['Pia QA'], 'e => e.tap');
  await look(P, [2, 0.6, -2], { yaw: 25, dist: 2.6, height: 1.5, wait: 1800 });
  await P.screenshot({ path: `${outDir}/q2-tap-on.png` });
  const loop = await ev(P, `return [...(window.vtt.audio._spotStates?.keys?.() || [])].filter(k => k.startsWith('fwtap-')).length;`);
  S.tap = { tap, loop, ok: tap?.on === true && loop === 1 };

  // 2) encher o cantil na pia e 3) beber (sede baixa)
  const f1 = await ev(P, `const app = window.vtt; const tok = app.store.entity('${id.Bia}'); const it = app.firewater.vessels(tok.id).find(i => i.name === 'Cantil'); return await app.firewater.fill(tok, it.id, { src: app.store.entity('${id['Pia QA']}') });`);
  await sleep(700);
  await P.screenshot({ path: `${outDir}/q2-fill-sink.png` });
  const th0 = await ent(page, id.Bia, 'e => e.needs?.thirst');
  const d1 = await ev(P, `const app = window.vtt; const tok = app.store.entity('${id.Bia}'); const it = app.firewater.vessels(tok.id).find(i => i.name === 'Cantil'); return await app.firewater.drink(tok, it);`);
  await sleep(1500);
  const th1 = await ent(page, id.Bia, 'e => e.needs?.thirst');
  const v1 = await vessels(P, id.Bia);
  S.fillDrink = { f1, d1, thirst: [th0, th1], cantil: v1.Cantil, ok: f1?.water === 1 && v1.Cantil?.water === 0.75 && th1 < th0 - 10 };

  // 4) balde no lago, copo (item comum) no poço
  const lake = await ev(P, `const app = window.vtt; const tok = app.store.entity('${id.Bia}'); const it = app.firewater.vessels(tok.id).find(i => i.name === 'Balde'); return await app.firewater.fill(tok, it.id, { at: [-8.5, 0, 2] });`);
  await sleep(600);
  await look(P, await ev(P, `return window.vtt.store.entity('${id.Bia}').position;`), { yaw: 120, dist: 4, height: 1.6, wait: 800 });
  await P.screenshot({ path: `${outDir}/q2-fill-lake.png` });
  const well = await ev(P, `const app = window.vtt; const tok = app.store.entity('${id.Bia}'); const it = app.firewater.vessels(tok.id).find(i => /copo/i.test(i.name)); return await app.firewater.fill(tok, it.id, { src: app.store.entity('${id['Poço QA']}') });`);
  const v2 = await vessels(P, id.Bia);
  S.lakeWell = { lake, well, v2, ok: v2.Balde?.water === 10 && v2['Copo de vidro']?.water === 0.3 };

  // 5) fogo na cadeira: cantil (0,75 L) não basta; balde (10 L) apaga
  await ev(page, `await window.vtt.socket.request('destr.ignite', { sceneId: window.vtt.store.viewSceneId, id: '${id['Cadeira QA']}', force: true }); return true;`);
  await waitFor(page, `return !!window.vtt.store.entity('${id['Cadeira QA']}').burn;`, 5000);
  await sleep(1500);
  const p1 = await ev(P, `const app = window.vtt; const tok = app.store.entity('${id.Bia}'); const it = app.firewater.vessels(tok.id).find(i => i.name === 'Cantil'); return await app.firewater.pour(tok, it, [2, 0, 5], 'throw');`);
  await sleep(800);
  const still = !!(await ent(page, id['Cadeira QA'], 'e => e.burn'));
  await ev(page, `await window.vtt.store.updateEntity('${id.Bia}', { position: [2, 0, 8], facing: -Math.PI / 2 }); return true;`);
  await sleep(1200);
  await look(P, [2, 0, 6.5], { yaw: -60, dist: 5.5, height: 2.0, wait: 500 });
  await P.screenshot({ path: `${outDir}/q2-fire-before.png` });
  const p2p = ev(P, `const app = window.vtt; const tok = app.store.entity('${id.Bia}'); const it = app.firewater.vessels(tok.id).find(i => i.name === 'Balde'); return await app.firewater.pour(tok, it, [2, 0, 5], 'throw');`);
  await sleep(330);
  await P.screenshot({ path: `${outDir}/q2-throw-fire.png` });
  const p2 = await p2p;
  await sleep(1200);
  const out2 = !(await ent(page, id['Cadeira QA'], 'e => e.burn'));
  await P.screenshot({ path: `${outDir}/q2-fire-out.png` });
  S.fire = { p1, stillBurningAfterCantil: still, p2, extinguished: out2, ok: still && out2 && p2?.fires === 1 };

  // 6) copo d'água no Zé (NPC) → molhado (visto pelo mestre)
  const p3 = await ev(P, `const app = window.vtt; const tok = app.store.entity('${id.Bia}'); const it = app.firewater.vessels(tok.id).find(i => /copo/i.test(i.name)); return await app.firewater.pour(tok, it, app.store.entity('${id['Zé']}').position, 'throw');`);
  await sleep(1500);
  const wet = await ev(page, `return +(window.vtt.scenes.view('${id['Zé']}')._wet?.wet || 0).toFixed(2);`);
  S.wetNpc = { p3, wet, ok: p3?.tokens >= 1 && wet > 0.2 };

  // 7) segurança: jogadora não escreve torneira/tanque/barro direto nem configura
  const r1 = await tryReq(P, 'entity.update', { id: id['Pia QA'], changes: { 'tap.on': false } });
  const r2 = await tryReq(P, 'entity.update', { id: id.Bia, changes: { mud: { f: 1, b: 1 } } });
  const r3 = await tryReq(P, 'fw.cfg', { changes: { hoseLen: 99 } });
  const r4 = await tryReq(P, 'fw.fill', { tokenId: id.Bia, itemId: v2.Balde.id, srcId: id['Poço QA'] }); // longe do poço
  S.refused = { r1, r2, r3, r4, ok: !r1.ok && !r2.ok && !r3.ok && !r4.ok };

  // 8) inventário: medidor de água e botões
  await ev(P, `window.vtt.inventory.open('${id.Bia}'); return true;`);
  await sleep(800);
  S.invClick = await ev(P, `const el = [...document.querySelectorAll('.inv-slot.filled')].find(x => /Cantil/.test(x.title || '')); el?.click(); return !!el;`);
  await sleep(600);
  await P.screenshot({ path: `${outDir}/q2-inventory.png` });
  S.invUi = await ev(P, `return !!document.querySelector('.inv-meter') && /Água/.test(document.body.innerText);`);

  // 9) fechar a torneira
  await ev(P, `const app = window.vtt; await app.firewater.tapToggle(app.store.entity('${id['Pia QA']}')); return true;`);
  await sleep(800);
  S.tapOff = !(await ent(page, id['Pia QA'], 'e => e.tap?.on'));
  out.pass = Object.values(S).every(s => (typeof s === 'object' ? s.ok !== false : s !== false));
  await J.ctx.close();
  return out;
};
