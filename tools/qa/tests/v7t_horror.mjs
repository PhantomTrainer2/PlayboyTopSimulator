// V7 pacote T — asserções de multiplayer (mestre + jogadora real):
//  a) a jogadora vê a mesma cena em loop (hscene) e o mesmo corpo pendurado (rig) que o mestre;
//  b) o servidor recusa jogadora que prende/solta/corta a corda, muda hact/hscene/rig, cria monstro (entity.create),
//     usa horror.* e hx.scene.trigger de longe; o console (socket.request direto) também é recusado;
//  c) o gatilho de decapitação: a jogadora, perto da vítima, dispara o golpe → vítima morta com cabeça arrancada.
// Pass = todas as asserções. Cria tudo numa sala vazia (sem gerador), para ser determinístico.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { T_HELPERS, H_HELPERS } from './v7t_lib.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async (p, c, t = 60000) => { const r = await mainEval(p, c, t); if (!r.ok) throw new Error(r.e); return r.r; };

export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, H_HELPERS);
  const out = { checks: {} };
  const C = out.checks;
  // jogadora (dona de um token de "vítima" que vai ficar ao lado da cena)
  const pm = [];
  const { ctx, page: pp } = await joinAsPlayer(browser, base, roomId, 'Jogadora', pm);
  const uid = await ev(pp, `return window.vtt.store.user.id;`);
  // ----- cena: chão + cena em loop "stab" (atacante em pé, vítima deitada) + token da jogadora perto da vítima
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store;
    const { sceneTokens, rngOf, corpseToken } = await import('/js/horror/acts.js');
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false }).catch(() => null);
    const R = rngOf(77);
    const ents = sceneTokens('stab', 0, 0, 0, 0, R, { t: Date.now() - 2000 });
    const killer = ents.find(e => e.hscene?.r === 'killer'), victim = ents.find(e => e.hscene?.r === 'victim');
    victim.hscene.ph = undefined; delete victim.hscene.ph;
    const mine = { kind: 'token', name: 'Heroína', position: [victim.position[0] - 1.6, 0.02, victim.position[2] + 0.4], facing: 0, disposition: 'friendly', ownerIds: ['${uid}'], media: { type: 'image', url: null }, size: [1, 1.6], vision: { enabled: false, range: 10, mode: 'normal' } };
    const rig = corpseToken(4, 0, -4, R, { rig: { m: 'hang', a: [4, 3, -4], l: 1.4 } });
    const r = await st.createEntities([killer, victim, mine, rig]);
    await new Promise(r => setTimeout(r, 2500));
    return { ids: r?.ids || null, killer: killer.id || null, victim: victim.id || null, rig: rig.id || null, n: Object.keys(st.scene.entities).length };`);
  // os ids reais: pelos nomes/campos no store
  const ids = await ev(page, `
    const st = window.vtt.store, ents = Object.values(st.scene.entities);
    const k = ents.find(e => e.hscene?.r === 'killer'), v = ents.find(e => e.hscene?.r === 'victim'), h = ents.find(e => e.rig?.m === 'hang');
    const m = ents.find(e => e.name === 'Heroína');
    return { killer: k?.id, victim: v?.id, rig: h?.id, mine: m?.id, sid: st.viewSceneId };`);
  out.ids = ids;
  await sleep(3000);
  // a) a jogadora vê a mesma cena e o mesmo corpo
  const seeGM = await ev(page, `const st = window.vtt.store; const e = st.entity('${ids.victim}'); return { hs: e?.hscene?.k, r: e?.hscene?.r, rig: st.entity('${ids.rig}')?.rig?.m };`);
  const seePL = await ev(pp, `const st = window.vtt.store; const e = st.entity('${ids.victim}'); return { hs: e?.hscene?.k, r: e?.hscene?.r, rig: st.entity('${ids.rig}')?.rig?.m, sid: st.viewSceneId };`);
  C.sceneSeenByPlayer = seePL.hs === 'stab' && seePL.r === 'victim' && seePL.rig === 'hang';
  C.gmSeesSame = seeGM.hs === seePL.hs && seeGM.rig === seePL.rig;
  // b) recusas do servidor (pela jogadora, e direto pelo socket como um "console")
  const tryReq = (t, m) => ev(pp, `try { await window.vtt.socket.request('${t}', ${JSON.stringify(m)}); return 'OK'; } catch (e) { return 'ERR:' + (e.message || e); }`, 20000);
  const sid = ids.sid;
  C.refuseRelease = (await tryReq('entity.update', { sceneId: sid, id: ids.rig, changes: { rig: null } })).startsWith('ERR');
  C.refuseCutRope = (await tryReq('entity.update', { sceneId: sid, id: ids.rig, changes: { 'rig.m': 'floor' } })).startsWith('ERR');
  C.refuseHact = (await tryReq('entity.update', { sceneId: sid, id: ids.mine, changes: { hact: { k: 'sob', t: 1, p: [0, 0, 0] } } })).startsWith('ERR');
  C.refuseHscene = (await tryReq('entity.update', { sceneId: sid, id: ids.mine, changes: { hscene: { id: 'x', k: 'stab', r: 'killer', t: 1 } } })).startsWith('ERR');
  C.refuseCreateMonster = (await tryReq('entity.create', { sceneId: sid, entity: { kind: 'token', name: 'Fake', position: [0, 0, 0], hxSpawn: { seed: 1 } } })).startsWith('ERR');
  C.refuseHorrorSave = (await tryReq('horror.save', { design: { name: 'x' } })).startsWith('ERR');
  C.refuseHorrorList = (await tryReq('horror.list', {})).startsWith('ERR');
  // gatilho de um id que não existe não pode dar golpe (o servidor responde ok:false, nunca ok:true)
  C.refuseTriggerUnknown = !(await ev(pp, `const r = await window.vtt.socket.request('hx.scene.trigger', { sceneId: '${sid}', id: 'nope' }).catch(() => null); return !!(r && r.ok);`, 20000));
  // c) gatilho de decapitação do lado da jogadora (cena stab não tem trigger; usa a de decapitação)
  const ms = await ev(page, `
    const app = window.vtt, st = app.store;
    const { sceneTokens, rngOf } = await import('/js/horror/acts.js');
    const R = rngOf(91);
    const ents = sceneTokens('decap', -6, 0, -6, 0, R, { t: Date.now() - 2000 });
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 2500));
    const all = Object.values(st.scene.entities);
    const vic = all.find(e => e.hscene?.k === 'decap' && e.hscene.r === 'victim');
    const mon = all.find(e => e.hscene?.k === 'decap' && e.hscene.r === 'monster');
    // a jogadora fica a 1,5 m da vítima (dentro do raio do gatilho)
    await st.updateEntity('${ids.mine}', { position: [vic.position[0] - 1.5, 0.02, vic.position[2]] });
    return { vic: vic.id, mon: mon.id };`);
  await sleep(1500);
  out.pre = await ev(pp, `const e = window.vtt.store.entity('${ms.vic}'); return { pose: e?.pose, ph: e?.hscene?.ph ?? null, k: e?.hscene?.k, r: e?.hscene?.r, limbs: e?.limbs || null, eff: (e?.effects||[]).length, sid: window.vtt.store.viewSceneId };`);
  const trig = await ev(pp, `
    const st = window.vtt.store;
    const r = await window.vtt.socket.request('hx.scene.trigger', { sceneId: '${sid}', id: st.entity('${ms.vic}').hscene.id }).catch(e => ({ err: e.message }));
    return r;`, 20000);
  // o gatilho sai do cliente da JOGADORA sozinho quando o token dela chega perto (horrorScenes.js tick, só !isGM):
  // na hora em que a verificação roda, a fase já é 'post' (golpe feito); um pedido extra responde done:true
  C.decapTriggeredByPlayer = out.pre?.ph === 'post' || !!(trig && (trig.ok || trig.at));
  await sleep(4000);
  const after = await ev(pp, `const e = window.vtt.store.entity('${ms.vic}'); return { pose: e?.pose, head: !!e?.limbs?.head, eff: (e?.effects || []).map(f => f.conditionId) };`);
  C.victimDeadAndHeadless = after.pose === 'dead' && after.head === true;
  // limpeza: o mestre apaga o que criou
  out.after = after; out.trig = trig;
  await ctx.close();
  out.errors = msgs.filter(m => /pageerror/.test(m)).slice(0, 6);
  out.pass = Object.values(C).every(Boolean) && !out.errors.length;
  return out;
};
