// V5-N (itens 25 e 87): fome/sede/cansaço/estômago com o tempo de jogo, limite do estômago, dormir (descanso longo pelas
// regras do sistema — Ordem Paranormal e D&D 5e), cansaço imediato do mestre, condições do sistema nos limiares,
// HUD do dono e recusas do servidor quando a jogadora tenta mudar as próprias barras pelo console.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function ev(page, code, timeout = 60000) { const r = await mainEval(page, code, timeout); if (!r.ok) throw new Error(r.e); return r.r; }

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  const roomId = await joinAsGM(page, base);
  const J = await joinAsPlayer(browser, base, roomId, 'Ana', msgs);
  const P = J.page;
  const uid = await ev(P, `return window.vtt.store.user.id;`);
  // ficha de Ordem com PV/PE baixos + token da jogadora (boneco) + NPC sem dono
  const ids = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const r = await app.socket.request('actor.create', { actor: { name: 'Ana (Ordem)', type: 'agente', systemId: 'ordem-paranormal', ownerIds: ['${uid}'], data: { classe: 'Combatente', nex: 35, atributos: { AGI: 2, FOR: 2, INT: 1, PRE: 2, VIG: 2 }, pv: { value: 5, max: 40 }, pe: { value: 1, max: 20 }, san: { value: 10, max: 30 } } } });
    const R = C.DEFAULT_RECIPE;
    await st.createEntities([
      createEntity('token', { name: 'Ana', actorId: r.id, ownerIds: ['${uid}'], position: [0, 0, 0], media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } }),
      createEntity('token', { name: 'NPC', position: [3, 0, 0], disposition: 'neutral' }),
    ]);
    await new Promise(r => setTimeout(r, 2500));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { ana: by('Ana'), npc: by('NPC'), actor: r.id, scene: st.state.activeSceneId, tod: st.scene.environment?.timeOfDay };
  `);
  out.ids = ids;
  const tok = async (pg = page) => ev(pg, `const e = window.vtt.store.entity('${ids.ana}'); return { needs: e.needs || null, states: e.states || null, rest: e.rest || null, pose: e.pose || null };`);
  const actor = async (pg = page) => ev(pg, `const a = window.vtt.store.actor('${ids.actor}'); return { pv: a.data.pv, pe: a.data.pe, san: a.data.san, effects: (a.effects || []).map(f => f.conditionId + ':' + (f.source || '')) };`);
  // 1) token novo já nasce com as barras (jogadora: sim; NPC: não por padrão)
  await sleep(1500);
  const t0 = await tok();
  const npc0 = await ev(page, `return window.vtt.store.entity('${ids.npc}').needs || null;`);
  // V7-Q: o banheiro (V5, pacote Q) liga "NPCs também" por padrão — todo token gerado nasce com as barras; a fome/sede do
  // N para NPC continua desligada (passo "npcs" abaixo). Sem o padrão do banheiro, o NPC nasce sem barras.
  const bathNpcs = await ev(page, `return !!(await import('/js/bathroom/model.js')).BATH_DEFAULT?.npcs;`);
  S.born = { ana: t0.needs, npc: npc0, bathNpcs, ok: !!t0.needs && (bathNpcs ? !!npc0 : npc0 === null) };
  // 2) avançar 4 h → fome/sede/cansaço sobem, estômago digere
  await ev(page, `await window.vtt.socket.request('needs.advance', { hours: 4 });`);
  await sleep(1300);
  const t1 = await tok();
  S.advance4h = { before: t0.needs, after: t1.needs, ok: t1.needs.hunger > t0.needs.hunger + 14 && t1.needs.thirst > t0.needs.thirst + 22 && t1.needs.fatigue > t0.needs.fatigue + 14 && t1.needs.stomach < t0.needs.stomach };
  // HUD da jogadora (print)
  await ev(P, `window.vtt.interaction.select(['${ids.ana}']); window.vtt.needs.drawHud();`);
  await sleep(800);
  S.hud = await ev(P, `const h = document.querySelector('.needs-hud'); return h && h.style.display !== 'none' ? h.innerText.replace(/\\s+/g, ' ').slice(0, 200) : null;`);
  await P.screenshot({ path: `${outDir}/n-hud-player.png` });
  // 3) comer até o limite: ensopado (ocupa ~30%) — o 4º é recusado
  await ev(page, `await window.vtt.inventory.add('${ids.ana}', { kind: 'food', name: 'Ensopado de carne', qty: 6 }); await window.vtt.inventory.add('${ids.ana}', { kind: 'drink', name: 'Chá quente', qty: 3 }); await window.vtt.inventory.add('${ids.ana}', { kind: 'drink', name: 'Água', qty: 3 });`);
  await sleep(600);
  const eat = await ev(P, `
    const app = window.vtt, inv = app.inventory, out = [];
    for (let i = 0; i < 6; i++) {
      const it = inv.find('${ids.ana}', x => x.name === 'Ensopado de carne');
      if (!it) break;
      try { await inv.use('${ids.ana}', it.id, { by: '${ids.ana}' }); await new Promise(r => setTimeout(r, 200)); out.push('ok ' + Math.round(app.store.entity('${ids.ana}').needs?.stomach ?? -1)); }
      catch (e) { out.push('recusado: ' + e.message); break; }
      await new Promise(r => setTimeout(r, 250));
    }
    return out;
  `);
  const t2 = await tok();
  S.eatLimit = { log: eat, needs: t2.needs, ok: eat.some(x => x.startsWith('recusado')) && eat.filter(x => x.startsWith('ok')).length >= 2 && t2.needs.hunger < t1.needs.hunger };
  // 4) mestre: cansaço imediato → condição do sistema (Ordem: fatigado)
  await ev(page, `await window.vtt.socket.request('needs.set', { sceneId: '${ids.scene}', tokenIds: ['${ids.ana}'], values: { fatigue: 92 } });`);
  await sleep(1500);
  const a1 = await actor();
  const t3 = await tok();
  S.fatigueNow = { fatigue: t3.needs.fatigue, effects: a1.effects, ok: t3.needs.fatigue >= 91 && a1.effects.some(x => x.startsWith('fatigado:needs')) };
  // 5) dormir 8 h → descanso longo (Ordem: PV e PE += limite de PE = 7), cansaço baixa
  const a0 = await actor();
  const sl = await ev(P, `try { await window.vtt.socket.request('needs.rest', { sceneId: '${ids.scene}', tokenId: '${ids.ana}', kind: 'long' }); return 'ok'; } catch (e) { return e.message; }`);
  await sleep(1300);
  const tSleep = await tok();
  await ev(page, `await window.vtt.socket.request('needs.advance', { hours: 8.5 });`);
  await sleep(1600);
  const a2 = await actor();
  const t4 = await tok();
  const chat = await ev(page, `return window.vtt.store.state.chat.slice(-12).map(m => m.text).filter(Boolean);`);
  S.sleepLong = { req: sl, pose: tSleep.pose, rest: t4.rest, pvBefore: a0.pv, pvAfter: a2.pv, peBefore: a0.pe, peAfter: a2.pe, fatigue: t4.needs.fatigue, effects: a2.effects, chat: chat.filter(x => /descanso/.test(x)),
    ok: sl === 'ok' && tSleep.pose === 'sleep' && a2.pv.value > a0.pv.value && a2.pe.value > a0.pe.value && t4.needs.fatigue < 20 && t4.rest?.done === 'long' && !a2.effects.some(x => x.startsWith('fatigado:needs')) };
  await P.screenshot({ path: `${outDir}/n-sleep-player.png` });
  // acordar
  await ev(P, `await window.vtt.socket.request('needs.rest', { sceneId: '${ids.scene}', tokenId: '${ids.ana}', kind: 'stop' });`);
  // 5b) comida NA MÃO (pacote B): come mordida por mordida e para quando o estômago enche (o resto fica na mão);
  //     beber água do rio com o estômago cheio é recusado
  await ev(page, `await window.vtt.socket.request('needs.set', { sceneId: '${ids.scene}', tokenIds: ['${ids.ana}'], values: { stomach: 60, hunger: 80 } });
    await window.vtt.store.updateEntity('${ids.ana}', { held: { name: 'Banquete do rei', icon: '🍗', left: 1, consumable: { kind: 'food', bites: 5 } } });`);
  await sleep(600);
  const held = await ev(P, `
    const app = window.vtt; await app.actions.eat('${ids.ana}', true);
    await new Promise(r => setTimeout(r, 500));
    const e = app.store.entity('${ids.ana}');
    let water = 'ACEITO';
    try { const r = await app.socket.request('actions.drinkWater', { sceneId: app.store.viewSceneId, tokenId: '${ids.ana}' }); water = r?.ok === false ? 'ignorado (5 s)' : 'ACEITO'; } catch (err) { water = 'recusado: ' + err.message; }
    return { left: e.held?.left ?? null, stomach: e.needs.stomach, hunger: e.needs.hunger, water, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).filter(t => /Estômago|cabe/.test(t)).slice(-1)[0] || null };
  `, 90000);
  S.heldBites = { ...held, ok: held.left != null && held.left > 0 && held.stomach >= 95 && held.hunger < 80 && held.water.startsWith('recusado') };
  // 6) D&D 5e: descanso longo agora (mestre) enche PV e espaços; curto rola dado de vida
  const dnd = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const r = await app.socket.request('actor.create', { actor: { name: 'Mago D&D', type: 'personagem', systemId: 'dnd5e', ownerIds: ['${uid}'], data: { nivel: 3, dadosVida: '1d6', atributos: { for: 8, des: 14, con: 14, int: 16, sab: 12, car: 10 }, pv: { value: 2, max: 17, temp: 0 }, espacos: { n1: { value: 0, max: 4 }, n2: { value: 0, max: 2 } } } } });
    await st.createEntity(createEntity('token', { name: 'Mago', actorId: r.id, ownerIds: ['${uid}'], position: [-3, 0, 0] }));
    await new Promise(r => setTimeout(r, 1500));
    const t = Object.values(st.scene.entities).find(e => e.name === 'Mago');
    await app.socket.request('needs.rest', { sceneId: st.viewSceneId, tokenId: t.id, kind: 'short', now: true });
    await new Promise(r => setTimeout(r, 400));
    const afterShort = JSON.parse(JSON.stringify(st.actor(r.id).data));
    await app.socket.request('needs.rest', { sceneId: st.viewSceneId, tokenId: t.id, kind: 'long', now: true });
    await new Promise(r => setTimeout(r, 400));
    const d = st.actor(r.id).data;
    return { shortPv: afterShort.pv.value, longPv: d.pv.value, n1: d.espacos.n1.value, n2: d.espacos.n2.value, fatigue: t.needs?.fatigue ?? null };
  `);
  S.dnd = { ...dnd, ok: dnd.shortPv > 2 && dnd.longPv === 17 && dnd.n1 === 4 && dnd.n2 === 2 };
  // 7) jogadora tenta mudar as próprias barras / estados / descanso pelo console → servidor recusa
  const cheat = await ev(P, `
    const app = window.vtt, s = app.socket, sid = app.store.viewSceneId, out = {};
    const t = async (k, f) => { try { await f(); out[k] = 'ACEITO'; } catch (e) { out[k] = 'recusado: ' + e.message; } };
    await t('entityNeeds', () => s.request('entity.update', { sceneId: sid, id: '${ids.ana}', changes: { 'needs.hunger': 0, 'needs.fatigue': 0 } }));
    await t('entityNeedsObj', () => s.request('entity.update', { sceneId: sid, id: '${ids.ana}', changes: { needs: { hunger: 0 } } }));
    await t('entityStates', () => s.request('entity.update', { sceneId: sid, id: '${ids.ana}', changes: { states: null } }));
    await t('entityRest', () => s.request('entity.update', { sceneId: sid, id: '${ids.ana}', changes: { rest: { k: 'long', h0: -999 } } }));
    await t('needsSet', () => s.request('needs.set', { sceneId: sid, tokenIds: ['${ids.ana}'], values: { hunger: 0 } }));
    await t('needsState', () => s.request('needs.state', { sceneId: sid, tokenIds: ['${ids.ana}'], id: 'resfriado', s: null }));
    await t('restNow', () => s.request('needs.rest', { sceneId: sid, tokenId: '${ids.ana}', kind: 'long', now: true }));
    await t('cfg', () => s.request('needs.cfg', { changes: { on: false } }));
    await t('advance', () => s.request('needs.advance', { hours: 5 }));
    await t('needsOff', () => s.request('entity.update', { sceneId: sid, id: '${ids.ana}', changes: { needsOff: true } }));
    return out;
  `);
  S.cheat = { ...cheat, ok: Object.values(cheat).every(v => v.startsWith('recusado')) };
  // 8) NPCs também (mesa) → o NPC ganha barras
  await ev(page, `await window.vtt.socket.request('needs.cfg', { changes: { npcs: true } });`);
  await sleep(1500);
  const npc1 = await ev(page, `return window.vtt.store.entity('${ids.npc}').needs || null;`);
  S.npcs = { needs: npc1, ok: !!npc1 };
  await ev(page, `window.vtt.interaction.select(['${ids.ana}']); window.vtt.needs.dialog(['${ids.ana}']);`);
  await sleep(700);
  await page.screenshot({ path: `${outDir}/n-gm-dialog.png` });
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.pass = Object.values(S).every(x => x?.ok !== false) && !out.pageErrors.length;
  await J.ctx.close();
  return out;
};
