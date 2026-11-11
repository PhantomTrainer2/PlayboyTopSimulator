// V7-X3 (42) — manutenção de veículos: o servidor valida tudo. Cobre: jogadora longe é recusada; sem o item de
// reposição é recusada; mestre e jogadora (sem minigame) não mudam peça por veh.part.action; o handshake do minigame
// (nonce, tempo mínimo, taxa, nonce único) muda o estado da peça e gasta o item só com sucesso; score baixo não gasta;
// mestre desliga os minigames e a perícia rola no servidor; mecânico NPC cobra da ficha e conserta depois do prazo;
// o painel do motor mostra diagnóstico e Esc não fecha a visão com minigame aberto; as oficinas são geradas sem erro.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep } from './v5d_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {}, errors: [] };
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora QA', msgs);
  await P.page.waitForTimeout(800);

  // ---------------------------------------------------------------- cenário (mestre)
  const setup = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const { createActorData } = await import('/js/ui/sheet.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    // ficha com dinheiro (D&D: moedas em po) do jogador, para o mecânico cobrar
    const sys = st.system('dnd5e');
    const base0 = createActorData(sys, Object.keys(sys.actorTypes || {})[0]);
    const actor = await app.socket.request('actor.create', { actor: { name: 'Ficha QA', systemId: 'dnd5e', type: base0.type, data: { ...base0.data, moedas: { pc: 0, pp: 0, pe: 0, po: 500, pl: 0 } }, ownerIds: [pid], visibility: 'all' } });
    await st.createEntities([
      createEntity('prop', { name: 'Esportivo Z', primitive: 'veh:sports', position: [0, 0, 0], rotation: [0, 0, 0], interact: { type: 'vehicle', state: 'closed', hp: 100, maxHp: 100 } }),
      createEntity('token', { name: 'Jogadora Perto', position: [0.5, 0, 2.0], ownerIds: [pid], actorId: actor.id }),
      createEntity('token', { name: 'Jogadora Longe', position: [30, 0, 0], ownerIds: [pid] }),
      createEntity('token', { name: 'Seu Antônio', position: [2.6, 0, 2.6], disposition: 'neutral', npc: { role: 'mechanic', seed: 7 } }),
    ]);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n);
    const vid = E('Esportivo Z')?.id, near = E('Jogadora Perto')?.id, far = E('Jogadora Longe')?.id, mech = E('Seu Antônio')?.id;
    for (let i = 0; i < 240 && !app.vehicles.manager.metaOf(vid); i++) await new Promise(r => setTimeout(r, 250));
    // itens de reposição no token perto (peça de bloco e óleo)
    await app.socket.request('inv.add', { sceneId: st.viewSceneId, entityId: near, item: { kind: 'generic', name: 'Bloco de reposição', icon: '🧱', qty: 1, data: { partKind: 'block' } } });
    await app.socket.request('inv.add', { sceneId: st.viewSceneId, entityId: near, item: { kind: 'generic', name: 'Óleo', icon: '🛢️', qty: 1, data: { partKind: 'oil' } } });
    // capô aberto (mestre abre o motor pela visão) e uma peça estragada para ver a mudança
    await app.vehicles.inspectEngine(vid);
    await app.socket.request('veh.part.set', { sceneId: st.viewSceneId, id: vid, partId: 'block', state: 20 });
    await app.socket.request('veh.part.set', { sceneId: st.viewSceneId, id: vid, partId: 'oil', state: 30, level: 40 });
    app.vehicles.engineView.close();
    return { vid, near, far, mech, pid, actor: actor.id, sid: st.viewSceneId };
  `, 180000);
  out.setup = setup;
  const S = JSON.stringify(setup);

  // ---------------------------------------------------------------- jogadora (servidor recusa)
  const req = (type, payload) => `let e = null, r = null; try { r = await window.vtt.socket.request(${JSON.stringify(type)}, ${JSON.stringify(payload)}); } catch (x) { e = String(x.message || x); } return { e, r };`;
  const pl = (type, payload) => ev(P.page, req(type, payload), 60000);
  const base0 = { sceneId: setup.sid, vehicleId: setup.vid };
  out.checks.farRefused = await pl('veh.maint.start', { ...base0, partId: 'block', action: 'replace', tokenId: setup.far, mode: 'game' });
  out.checks.noItemRefused = await pl('veh.maint.start', { ...base0, partId: 'plugs', action: 'replace', tokenId: setup.near, mode: 'game' });
  out.checks.directReplaceRefused = await pl('veh.part.action', { ...base0, partId: 'block', action: 'replace' });
  out.checks.cfgRefused = await pl('veh.maint.cfg', { cfg: { minigames: false } });

  // handshake do minigame: início → "done" cedo demais → taxa → done válido → nonce único
  const start = await pl('veh.maint.start', { ...base0, partId: 'block', action: 'replace', tokenId: setup.near, mode: 'game' });
  out.checks.startGame = start.r ?? { err: start.e };
  const nonce = start.r?.nonce;
  out.checks.tooEarly = await pl('veh.maint.done', { nonce, score: 1 });
  out.checks.rateLimited = await pl('veh.maint.start', { ...base0, partId: 'block', action: 'replace', tokenId: setup.near, mode: 'game' });
  await sleep(2700);
  out.checks.done = await pl('veh.maint.done', { nonce, score: 0.9 });
  out.checks.reuse = await pl('veh.maint.done', { nonce, score: 1 });
  out.afterBlock = await ev(page, `const e = window.vtt.store.entity(${JSON.stringify(setup.vid)}); const inv = window.vtt.store.entity(${JSON.stringify(setup.near)})?.inventory?.items || []; return { block: (e.vehicle.parts || []).find(p => p.id === 'block')?.state ?? null, spare: inv.filter(i => i.name === 'Bloco de reposição').length };`, 30000);
  // óleo com score baixo: falha e o óleo continua no inventário
  await sleep(1600);
  const sOil = await pl('veh.maint.start', { ...base0, partId: 'oil', action: 'oil', tokenId: setup.near, mode: 'game' });
  await sleep(2700);
  out.checks.lowScore = await pl('veh.maint.done', { nonce: sOil.r?.nonce, score: 0.05 });
  out.afterLow = await ev(page, `const e = window.vtt.store.entity(${JSON.stringify(setup.vid)}); const inv = window.vtt.store.entity(${JSON.stringify(setup.near)})?.inventory?.items || []; return { oil: (e.vehicle.parts || []).find(p => p.id === 'oil'), oilItems: inv.filter(i => i.name === 'Óleo').length };`, 30000);

  // perícia: mestre desliga os minigames → o servidor rola direto; depois liga de novo
  await ev(page, `await window.vtt.socket.request('veh.maint.cfg', { cfg: { minigames: false } }); return true;`, 30000);
  await sleep(1600);
  out.checks.rollMode = await pl('veh.maint.start', { ...base0, partId: 'oil', action: 'oil', tokenId: setup.near, mode: 'game' });
  await ev(page, `await window.vtt.socket.request('veh.maint.cfg', { cfg: { minigames: true, timeScale: 0.01 } }); return true;`, 30000);
  // a perícia pode ter gasto o óleo: repõe um para o minigame da tela
  await ev(page, `await window.vtt.socket.request('inv.add', { sceneId: window.vtt.store.viewSceneId, entityId: ${JSON.stringify(setup.near)}, item: { kind: 'generic', name: 'Óleo', icon: '🛢️', qty: 1, data: { partKind: 'oil' } } }); return true;`, 30000);

  // mecânico NPC: cobra da ficha (80 po do óleo) e conserta depois do prazo (120 s × 0,01 = 1,2 s)
  await sleep(1600);
  const hire = await pl('veh.maint.hire', { sceneId: setup.sid, vehicleId: setup.vid, tokenId: setup.near, mechanicId: setup.mech, service: 'oil' });
  out.checks.hire = hire;
  await sleep(1800);
  out.afterJob = await ev(page, `const v = window.vtt.store.entity(${JSON.stringify(setup.vid)}); return { job: v.vehicle.service || null, oil: (v.vehicle.parts || []).find(p => p.id === 'oil') };`, 30000);
  // dinheiro: a ficha tinha 500 po; o óleo custa 80 (o servidor debita pela carteira da ficha)
  out.money = await ev(page, `return window.vtt.store.state.actors?.[${JSON.stringify(setup.actor)}]?.data?.moedas?.po ?? null;`, 30000);

  // ---------------------------------------------------------------- painel e minigame na tela da jogadora
  out.ui = await ev(P.page, `
    const app = window.vtt, vid = ${JSON.stringify(setup.vid)};
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    await app.vehicles.inspectEngine(vid).catch(() => null);
    await sleep(900);
    const open = app.vehicles.engineView.open(vid);
    await sleep(600);
    const diag = document.querySelector('.eng-diag');
    const maintBtns = document.querySelectorAll('[data-maint]').length;
    // avisos da interface (toast) durante o serviço de óleo
    const toasts = [], origToast = app.toast;
    app.toast = (m, t) => { toasts.push(String(m)); return origToast?.call(app, m, t); };
    document.querySelector('[data-maint="oil"]')?.click();
    await sleep(500);
    const overlayOil = !!document.querySelector('.mg-ov');
    // medidor: três apertos rápidos (o minigame termina sozinho; o cliente espera o mínimo antes de enviar)
    for (let i = 0; i < 3; i++) { window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true })); await sleep(350); }
    await sleep(3800);
    const oilDone = toasts.some(m => /Feito|Não deu certo/.test(m)) && !toasts.some(m => /calma/i.test(m));
    const overlayAfterOil = !!document.querySelector('.mg-ov');
    // filtro (sem peça de reposição): abre o minigame e o Esc cancela o minigame, não a visão
    document.querySelector('[data-maint="filter"]')?.click();
    await sleep(500);
    const overlayFilter = !!document.querySelector('.mg-ov');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(400);
    const overlayGone = !document.querySelector('.mg-ov');
    const stillOpen = app.vehicles.engineView.current === vid;
    app.toast = origToast;
    return { open, diag: !!diag, odo: /Quilometragem/.test(diag?.textContent || ''), maintBtns, overlayOil, oilDone, toasts: toasts.slice(0, 6), overlayAfterOil, overlayFilter, overlayGone, stillOpen };
  `, 120000);
  await P.page.waitForTimeout(500);
  await P.page.screenshot({ path: `${outDir}/v7z-maint-panel.png` }).catch(() => {});
  await ev(P.page, `window.vtt.vehicles.engineView.close(); return true;`, 20000).catch(() => {});

  // ---------------------------------------------------------------- oficinas geradas (mestre)
  out.shops = await ev(page, `
    const { generateEstablishment } = await import('/js/build/establishments.js');
    await import('/js/places/gen.js');
    const res = {};
    for (const [id, opts] of [['garage', { seed: 3, size: 'medium' }], ['cybergarage', { seed: 5, size: 'medium', layout: 'cyber' }]]) {
      try { const g = generateEstablishment(id, opts); const ents = g?.entities || []; res[id] = { ok: ents.length > 20, n: ents.length, mechanics: ents.filter(e => e.npc?.role === 'mechanic').length, lift: ents.some(e => e.name === 'Elevador de carro') }; }
      catch (e) { res[id] = { ok: false, err: String(e.message || e).slice(0, 200) }; }
    }
    return res;`, 180000);

  // ---------------------------------------------------------------- critérios
  const c = out.checks;
  out.pass = !!c.farRefused?.e && /perto/i.test(c.farRefused.e)
    && !!c.noItemRefused?.e && /Falta/i.test(c.noItemRefused.e)
    && !!c.directReplaceRefused?.e && /mestre/i.test(c.directReplaceRefused.e)
    && !!c.cfgRefused?.e && /mestre/i.test(c.cfgRefused.e)
    && !!c.startGame?.nonce && c.startGame.game === 'bolt'
    && !!c.tooEarly?.e && /calma/i.test(c.tooEarly.e)
    && !!c.rateLimited?.e && /Calma/i.test(c.rateLimited.e)
    && c.done?.r?.ok === true && c.done.r.q > 0
    && !!c.reuse?.e
    && out.afterBlock?.block >= 70 && out.afterBlock?.spare === 0
    && c.lowScore?.r?.ok === false && out.afterLow?.oilItems === 1
    && c.rollMode?.r?.mode === 'roll' && typeof c.rollMode.r.d20 === 'number'
    && c.hire?.r?.ok === true
    && out.afterJob?.job === null && out.afterJob?.oil?.level === 100
    && out.money === 420
    && out.ui?.open === true && out.ui?.diag === true && out.ui?.odo === true && out.ui?.maintBtns > 0
    && out.ui?.overlayOil === true && out.ui?.oilDone === true && out.ui?.overlayFilter === true && out.ui?.overlayGone === true && out.ui?.stillOpen === true
    && out.shops?.garage?.ok === true && out.shops?.garage?.mechanics >= 1 && out.shops?.garage?.lift === true
    && out.shops?.cybergarage?.ok === true && out.shops?.cybergarage?.mechanics >= 1;
  out.errors = msgs.filter(m => /pageerror|GL_INVALID|Uncaught/i.test(m)).slice(0, 8);
  await P.ctx?.close?.().catch(() => {});
  return out;
};
