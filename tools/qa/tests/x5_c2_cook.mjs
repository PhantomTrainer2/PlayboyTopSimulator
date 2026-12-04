// V8 C2 (2.4e) — cozinhar algo não comestível: a panela explode (dano configurável, 0 = só cômico), deixa fuligem,
// consome os ingredientes; comida normal continua virando prato. Config em room.settings.cooking.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = {}, checks = [];
  const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); };
  const P = await joinAsPlayer(browser, base, roomId, 'Cozinheira', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms)); const t = async f => { try { const r = await f(); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; } }; `;
  const gm = (code, t) => ev(page, PRE + code, t);
  const pl = (code, t) => ev(P.page, PRE + code, t);
  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const stove = primitiveEntities('pack:commercial-stove', [0, 0, 0], { rotY: 0 })[0];
    const chair = primitiveEntities('pack:chair-wood', [1.2, 0, 0.6], { rotY: 0 })[0];
    const list = [createEntity('token', { name: 'Cozinheira', position: [0, 0, 1.3], ownerIds: [pid] }), createEntity('token', { name: 'Curiosa', position: [-1.4, 0, 0.4] }), stove, chair];
    const r = await st.createEntities(list);
    await wait(1500);
    const [tok, other, stv, ch] = r.ids;
    for (const id of [tok, other]) { const a = st.actor(st.entity(id).actorId); await s.request('actor.update', { id: a.id, changes: { 'data.pv': { value: 100, max: 100 } } }); }
    await wait(500);
    return { tok, other, stv, ch, stoveCook: st.entity(stv)?.primitive };`);
  const I = out.setup;
  await P.page.waitForTimeout(1200);
  const pv = id => gm(`return st.actor(st.entity('${id}').actorId)?.data?.pv?.value ?? null`);
  const give = items => gm(`for (const it of ${JSON.stringify(items)}) await app.inventory.add('${I.tok}', it); await wait(500); return app.inventory.get('${I.tok}').items.map(i => i.name + '×' + i.qty);`);
  const cook = names => pl(`
    const items = app.inventory.get('${I.tok}').items; const pick = ${JSON.stringify(names)}.map(n => { const it = items.find(i => i.name === n); return it ? { id: it.id, qty: 1 } : null; });
    if (pick.includes(null)) return { err: 'faltou item', have: items.map(i => i.name) };
    return await t(() => s.request('cook.make', { sceneId: st.viewSceneId, tokenId: '${I.tok}', stationId: '${I.stv}', items: pick }));`);

  // 1) picker: qualquer item aparece na janela da panela (inclui arma)
  out.inv = await give([{ kind: 'weapon', name: 'Pistola de teste', icon: '🔫', qty: 1, weight: 1 }, { kind: 'food', name: 'Frango cru', icon: '🍗', qty: 3, weight: 0.5 }, { kind: 'battery', name: 'Pilha velha', icon: '🔋', qty: 2 }, { kind: 'food', name: 'Maçã', icon: '🍎', qty: 2 }]);
  out.picker = await pl(`
    app.items?.openCooking?.({ tokenId: '${I.tok}', stationId: '${I.stv}' });
    await wait(800);
    const grid = [...document.querySelectorAll('.inv-grid.compact .inv-slot')];
    return { has: !!app.items?.openCooking, slots: grid.length, titles: grid.map(g => (g.title || '').split(String.fromCharCode(10))[0]), warn: grid.filter(g => /não comestível/i.test(g.title || '')).length };`);
  ck('janela da panela lista a arma e a pilha (com aviso)', out.picker?.warn >= 2 && out.picker.titles.some(x => /Pistola/.test(x)), out.picker);
  await P.page.screenshot({ path: `${outDir}/x5c2-cook-picker.png` });
  await pl(`document.querySelectorAll('.window .close, .win-close, .window-close').forEach(b => b.click()); return 1`);

  // 2) comida normal continua sendo prato
  const hp0 = await pv(I.tok), hpO0 = await pv(I.other);
  out.normal = await cook(['Frango cru']);
  ck('frango sozinho vira prato (sem explosão)', out.normal.ok && !out.normal.r?.boom, out.normal);

  // 3) arma + carne: explode (dano 2d6 padrão), ingredientes consumidos, sem prato, fuligem
  const chat0 = await gm(`return st.state.chat.length`);
  out.boom = await cook(['Pistola de teste', 'Frango cru']);
  await P.page.waitForTimeout(1800);
  out.after = await gm(`const inv = app.inventory.get('${I.tok}').items.map(i => i.name + '×' + i.qty);
    return { inv, chair: st.entity('${I.ch}')?.wreck ?? null, chat: st.state.chat.slice(${chat0}).map(m => (m.text || '').slice(0, 120)), decals: Object.values(st.scene.entities).filter(e => e.kind === 'decals').map(e => e.n ?? (e.list ? e.list.length : 0)) };`);
  const hp1 = await pv(I.tok), hpO1 = await pv(I.other);
  out.hp = { cook: [hp0, hp1], other: [hpO0, hpO1] };
  await page.screenshot({ path: `${outDir}/x5c2-cook-boom-gm.png` });
  ck('servidor respondeu boom e consumiu pistola+frango', out.boom.ok && out.boom.r?.boom === true && !out.after.inv.some(n => /Pistola/.test(n)), { boom: out.boom, inv: out.after.inv });
  ck('cozinheira levou dano (2d6 padrão)', hp1 < hp0 && hp0 - hp1 <= 14, out.hp);
  ck('mensagem de explosão no chat', out.after.chat.some(x => /BUM/.test(x)), out.after.chat);
  ck('fuligem (decals no chão)', (out.after.decals[0] || 0) > 0, out.after.decals);

  // 4) dano 0 = só cômico
  await gm(`await s.request('room.settings', { changes: { 'cooking.damage': '0' } }); await wait(300); return 1;`);
  const hp2 = await pv(I.tok);
  out.zero = await cook(['Pilha velha']);
  await P.page.waitForTimeout(1200);
  const hp3 = await pv(I.tok);
  ck('dano 0: explode sem ferir', out.zero.ok && out.zero.r?.boom && hp3 === hp2, { hp2, hp3, r: out.zero });

  // 5) quiet + dano fixo: fere só pessoas
  await gm(`await s.request('room.settings', { changes: { 'cooking.damage': '5', 'cooking.quiet': true, 'cooking.radius': 3 } }); await wait(300); return 1;`);
  await give([{ kind: 'phone', name: 'Celular de teste', icon: '📱', qty: 1 }]);
  const hpq = await pv(I.tok), hpqo = await pv(I.other);
  out.quiet = await cook(['Celular de teste']);
  await P.page.waitForTimeout(1200);
  const hpq1 = await pv(I.tok), hpqo1 = await pv(I.other);
  ck('quiet com dano 5: cozinheira perde exatamente 5', out.quiet.r?.boom && hpq - hpq1 === 5, { hpq, hpq1, hpqo, hpqo1 });
  ck('quiet: quem está ao redor leva menos ou igual', hpqo - hpqo1 <= 5, { hpqo, hpqo1 });

  // 6) boom desligado: gororoba de sempre
  await gm(`await s.request('room.settings', { changes: { 'cooking.boom': false } }); await wait(300); return 1;`);
  await give([{ kind: 'weapon', name: 'Faca de teste', icon: '🔪', qty: 1 }]);
  out.off = await cook(['Faca de teste']);
  ck('boom desligado: vira Gororoba duvidosa', out.off.ok && !out.off.r?.boom && /Gororoba/.test(out.off.r?.result?.name || ''), out.off);

  // 7) cenário: explosão cheia (sem quiet) numa cozinha — cadeira ao lado
  await gm(`await s.request('room.settings', { changes: { 'cooking.boom': true, 'cooking.quiet': false, 'cooking.damage': '2d6', 'cooking.radius': 2.5 } }); await wait(300); return 1;`);
  await give([{ kind: 'grenade', name: 'Granada de teste', icon: '💣', qty: 1 }]);
  out.full = await cook(['Granada de teste']);
  await P.page.waitForTimeout(1500);
  out.full2 = await gm(`const c = st.entity('${I.ch}'); return { chair: c?.wreck?.s ?? null, chairHp: c?.interact?.hp ?? null, stove: st.entity('${I.stv}')?.wreck?.s ?? null, windows: Object.values(st.scene.entities).filter(e => e.kind === 'window' && e.state).length };`);
  await page.screenshot({ path: `${outDir}/x5c2-cook-full.png` });

  const pass = checks.every(c => c.ok);
  return { pass, checks, out, msgs: msgs.slice(0, 20) };
};
