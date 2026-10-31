// V5 pacote G — pedidos 40 e 34: ficha aleatória coerente com o sistema para fichas e tokens novos, NPCs/inimigos/
// aliados/montarias gerados com ficha própria, sem sobrescrever fichas preenchidas, "rolar de novo", desligar,
// limpeza ao apagar e a jogadora sem permissão. Prints: v5g-sheet-new.png, v5g-sheet-npc.png, v5g-actors.png.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const run = async code => { const x = await mainEval(page, `const app = window.vtt, st = app.store, s = app.socket; const { createEntity } = await import('/js/shared/entities.js'); const wait = ms => new Promise(r => setTimeout(r, ms)); ${code}`, 120000); return x.ok ? x : { r: { err: x.e } }; };

  // 40: "Nova ficha" pela interface (D&D) → atributos 4d6, PV pelo dado de vida, classe/raça
  await run(`await s.request('room.settings', { changes: { defaultSystem: 'dnd5e' } }); await wait(300); return 1;`);
  out.dialog = (await run(`
    const m = await import('/js/ui/panels/actorsPanel.js');
    const p = m.createActorDialog(app, { name: 'Aventureira' });
    await wait(400); [...document.querySelectorAll('.modal button')].find(b => b.textContent.trim() === 'Criar').click();
    const id = await p; await wait(700);
    const a = st.actor(id); const at = a.data.atributos;
    return { id, classe: a.data.classe, raca: a.data.raca, at, pv: a.data.pv, ca: a.data.ca, po: a.data.moedas?.po, atk: (a.data.ataques || []).map(x => x.name), allTen: Object.values(at).every(v => v === 10) };`)).r;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/v5g-sheet-new.png` });
  await run(`document.querySelectorAll('.window .win-close, .window .close, .window [title=Fechar]').forEach(b => b.click()); return 1;`);

  // ficha já preenchida (exemplo do sistema) NÃO é sorteada
  out.sample = (await run(`
    const sys = st.system('dnd5e'); const ex = sys.sampleActors.find(a => a.type === 'monstro');
    const { createActorData } = await import('/js/ui/sheet.js'); const { deepMerge, deepClone } = await import('/js/core/util.js');
    const base = createActorData(sys, ex.type);
    const r = await s.request('actor.create', { actor: { name: ex.name + ' (exemplo)', systemId: 'dnd5e', type: ex.type, data: deepMerge(deepClone(base.data), deepClone(ex.data)) } });
    await wait(300); const a = st.actor(r.id);
    return { same: JSON.stringify(a.data.atributos) === JSON.stringify(ex.data.atributos), pv: a.data.pv };`)).r;

  // 34: tokens novos sem ficha → ficha de NPC própria + dinheiro; colar (cópia) ganha outra ficha
  out.tokens = (await run(`
    const r = await st.createEntities([
      createEntity('token', { name: 'Bandido', position: [2, 0, 0], disposition: 'hostile' }),
      createEntity('token', { name: 'Guarda aliado', position: [3, 0, 0], disposition: 'friendly' }),
      createEntity('token', { name: 'Vendedor', position: [4, 0, 0], disposition: 'neutral', npc: { role: 'vendor' } }),
      createEntity('token', { name: 'Lobo', position: [5, 0, 0], disposition: 'hostile' }),
    ]);
    await wait(600);
    const info = r.ids.map(id => { const t = st.entity(id); const a = st.actor(t.actorId); return { name: t.name, type: a?.type, folder: a?.folder, nd: a?.data?.nd, pv: a?.data?.pv, at: a?.data?.atributos, atk: (a?.data?.ataques || []).map(x => x.name).join(','), money: (t.inventory?.items || []).filter(i => i.kind === 'money').map(i => i.qty + ' ' + i.data.coin).join(' ') }; });
    const copy = await st.createEntities([{ ...st.snapshotEntity(r.ids[0]), id: undefined, position: [2, 0, 2] }]);
    await wait(500);
    const c = st.entity(copy.ids[0]);
    return { ids: r.ids, info, copyOwn: c.actorId && c.actorId !== st.entity(r.ids[0]).actorId };`)).r;
  out.npcSheet = (await run(`app.openSheet(st.entity(${JSON.stringify(out.tokens.ids[0])}).actorId); await wait(700); return 1;`)).r;
  await page.screenshot({ path: `${outDir}/v5g-sheet-npc.png` });
  await run(`document.querySelectorAll('.window .win-close, .window .close, .window [title=Fechar]').forEach(b => b.click()); return 1;`);

  // montaria gerada (prop mount:*) também ganha ficha
  out.mount = (await run(`
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const r = await st.createEntities(primitiveEntities('mount:horse', [8, 0, 2]));
    await wait(600); const m = Object.values(st.scene.entities).find(e => e.primitive === 'mount:horse');
    const a = m && st.actor(m.actorId);
    return { has: !!a, name: a?.name, tipo: a?.data?.tipo, at: a?.data?.atributos };`)).r;

  // a jogadora não rola ficha de ninguém
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  out.player = (await mainEval(P.page, `const app = window.vtt; const a = Object.values(app.store.state.actors)[0];
    const t = async f => { try { await f(); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    return { reroll: await t(() => app.socket.request('sheet.randomize', { actorId: a.id })), auto: await t(() => app.socket.request('sheet.autoToken', { sceneId: app.store.viewSceneId, tokenIds: [] })) };`)).r;
  await P.ctx.close();

  // mapa gerado (shopping): NPCs dos estabelecimentos ganham fichas
  out.gen = (await run(`
    const { generateMap } = await import('/js/engine/generators.js'); await import('/js/build/establishments.js');
    const m = generateMap('mall', { size: 'small', seed: 11 });
    const npcs = m.entities.filter(e => e.kind === 'token').length;
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await wait(2500);
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.npc);
    return { npcs, created: toks.length, withSheet: toks.filter(t => st.actor(t.actorId)).length, withMoney: toks.filter(t => (t.inventory?.items || []).some(i => i.kind === 'money')).length };`)).r;

  // rolar de novo e apagar (ficha automática sem mudanças some junto)
  out.reroll = (await run(`
    const t = st.entity(${JSON.stringify(out.tokens.ids[1])}); const before = JSON.stringify(st.actor(t.actorId).data.atributos);
    await s.request('sheet.randomize', { actorId: t.actorId }); await wait(400);
    return { changed: JSON.stringify(st.actor(t.actorId).data.atributos) !== before };`)).r;
  out.cleanup = (await run(`
    const t = st.entity(${JSON.stringify(out.tokens.ids[3])}); const aid = t.actorId;
    await st.deleteEntities([t.id]); await wait(600);
    return { gone: !st.actor(aid) };`)).r;

  // outros sistemas: Ordem Paranormal, Tormenta20, Chamado de Cthulhu
  out.systems = (await run(`
    const res = {};
    for (const sys of ['ordem-paranormal', 'tormenta20', 'coc7', 'generic']) {
      await s.request('room.settings', { changes: { defaultSystem: sys } }); await wait(200);
      const r = await st.createEntities([createEntity('token', { name: 'Cultista ' + sys, position: [0, 0, 6], disposition: 'hostile' }), createEntity('token', { name: 'Ajudante ' + sys, position: [1, 0, 6], disposition: 'friendly' })]);
      await wait(400);
      res[sys] = r.ids.map(id => { const a = st.actor(st.entity(id).actorId); return { type: a?.type, at: a?.data?.atributos || a?.data?.caracteristicas, pv: a?.data?.pv }; });
    }
    await s.request('room.settings', { changes: { defaultSystem: 'dnd5e' } });
    return res;`)).r;

  // desligado: token novo fica sem ficha
  out.off = (await run(`
    await s.request('room.settings', { changes: { 'autoSheets.tokens': false, 'autoSheets.actors': false } }); await wait(200);
    const r = await st.createEntities([createEntity('token', { name: 'Sem ficha', position: [0, 0, 9] })]); await wait(400);
    const a = await s.request('actor.create', { actor: { name: 'Modelo puro', systemId: 'dnd5e', type: 'personagem', data: (await import('/js/ui/sheet.js')).createActorData(st.system('dnd5e'), 'personagem').data } }); await wait(300);
    const res = { tokenActor: st.entity(r.ids[0]).actorId || null, attrs: st.actor(a.id).data.atributos };
    await s.request('room.settings', { changes: { 'autoSheets.tokens': true, 'autoSheets.actors': true } });
    // menu "Criar ficha aleatória" para o token antigo
    await s.request('sheet.autoToken', { sceneId: st.viewSceneId, tokenIds: [r.ids[0]] }); await wait(400);
    res.later = !!st.actor(st.entity(r.ids[0]).actorId);
    return res;`)).r;

  const i = await mainEval(page, `const app = window.vtt; const i = app.sideTabs.buttons.findIndex(b => b.title === 'Fichas'); app.sideTabs.select(i); await new Promise(r => setTimeout(r, 400)); return [...document.querySelectorAll('.group-title')].map(x => x.textContent);`);
  out.groups = i.r;
  await page.screenshot({ path: `${outDir}/v5g-actors.png` });


  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  const inf = out.tokens.info;
  const okAttrs = at => at && Object.values(at).every(v => Number.isFinite(v));
  out.checks = {
    nova_ficha: !out.dialog.allTen && out.dialog.pv?.max >= 1 && !!out.dialog.classe && out.dialog.atk.length > 0,
    exemplo_intacto: out.sample.same,
    npcs: inf.every(x => x.type === 'monstro' && x.folder && okAttrs(x.at) && x.pv?.max > 0 && x.atk),
    dinheiro_npc: !!inf[2].money && !inf[3].money,
    copia_propria: out.tokens.copyOwn,
    montaria: out.mount.has,
    gerado: out.gen.npcs > 0 && out.gen.created > 1 && out.gen.withSheet === out.gen.created && out.gen.withMoney === out.gen.created,
    rolar_de_novo: out.reroll.changed,
    limpeza: out.cleanup.gone,
    sistemas: Object.values(out.systems).every(l => l.every(x => x.type && x.pv?.max > 0 && x.at)),
    desligado: out.off.tokenActor === null && Object.values(out.off.attrs).every(v => v === 10) && out.off.later,
    grupo_automaticas: out.groups.some(g => /Automáticas/.test(g)),
    jogadora_recusada: Object.values(out.player).every(r => r.startsWith('ERRO')),
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
