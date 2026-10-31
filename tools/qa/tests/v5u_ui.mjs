// Pacote U: interface do mestre — aba 👹 Monstros do criador (cartões com billboard, ficha, sorteio por ND,
// exército), arrastar um monstro para o mapa (DragEvent real no canvas), menu do chão, Ajustes → regra das raças,
// itens de D&D na biblioteca 🧺 e preço; jogadora não cria monstro (servidor). Prints: u_ui_*.png.
import { joinGMdnd, joinAsPlayer, mainEval } from './v5u_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  const roomId = await joinGMdnd(page, base);
  // aba Monstros pelo menu do chão (o mesmo que "👹 Monstro aqui…")
  const menu = await mainEval(page, `const app = window.vtt; const THREE = await import('three'); const items = app.contextMenuProviders.flatMap(f => f({ entity: null, point: new THREE.Vector3(2, 0, 2) }) || []); const it = items.find(x => /Monstro aqui/.test(x.label)); it?.action(); return !!it;`);
  ok('menu do chão abre o bestiário', menu.ok && menu.r);
  await page.waitForSelector('.dnd-mon', { timeout: 15000 });
  await page.waitForTimeout(2500); // miniaturas pintadas no worker
  await page.locator('.dnd-mon', { hasText: 'Dragão vermelho jovem' }).first().click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}/u_ui_monsters_tab.png` });
  const stat = await page.locator('.dnd-box:has(.dnd-mon-prev)').first().innerText();
  ok('ficha do monstro no criador', /CA\s*18/.test(stat) && /PV\s*178/.test(stat), stat.slice(0, 200));
  await page.locator('button', { hasText: '🎲 Sortear' }).click();
  await page.waitForTimeout(800);
  const rnd = await page.locator('.dnd-box', { hasText: 'Inimigos aleatórios' }).innerText();
  ok('sorteio mostra XP', /XP/.test(rnd), rnd.slice(0, 200));
  await page.screenshot({ path: `${outDir}/u_ui_random.png` });
  // arrastar um monstro para o mapa: DragEvent real com DataTransfer no canvas
  const drop = await mainEval(page, `
    const app = window.vtt, c = app.engine.canvas, r = c.getBoundingClientRect();
    const n0 = Object.values(app.store.scene.entities).filter(e => e.monster?.id === 'kobold').length;
    const dt = new DataTransfer(); dt.setData(app.bestiary.MIME, JSON.stringify({ id: 'kobold', count: 5, formation: 'cunha' }));
    const ev = new DragEvent('drop', { bubbles: true, cancelable: true, clientX: r.left + r.width * 0.45, clientY: r.top + r.height * 0.6, dataTransfer: dt });
    c.dispatchEvent(ev);
    await new Promise(res => setTimeout(res, 3000));
    const ks = Object.values(app.store.scene.entities).filter(e => e.monster?.id === 'kobold');
    return { n: ks.length - n0, sheets: ks.filter(e => app.store.actor(e.actorId)?.data?.monstroId === 'kobold').length };`, 60000);
  ok('arrastar para o mapa cria 5 kobolds com ficha', drop.ok && drop.r.n === 5 && drop.r.sheets === 5, drop.r || drop.e);
  // Ajustes: regra das raças
  const rule = await mainEval(page, `await window.vtt.socket.request('room.settings', { changes: { 'dnd.asi': 'flexivel' } }); await new Promise(r => setTimeout(r, 400)); return window.vtt.store.state.settings.dnd.asi;`);
  ok('regra das raças nos ajustes', rule.ok && rule.r === 'flexivel');
  // biblioteca de itens (pacote G) com o equipamento de D&D e preço em po
  const lib = await mainEval(page, `const L = await import('/js/items/library.js'); const V = await import('/js/items/values.js'); const e = L.entries({}); const f = n => e.find(x => x.item.name === n); return { ga: f('Machado grande') && V.formatValue(V.unitValue(f('Machado grande').item, 'dnd'), 'dnd'), rope: f('Corda de seda (15 m)') && V.formatValue(V.unitValue(f('Corda de seda (15 m)').item, 'dnd'), 'dnd'), n: e.filter(x => x.id.startsWith('x:dnd-')).length };`);
  ok('biblioteca 🧺 com equipamento de D&D e preço', lib.ok && lib.r.ga === '30 po' && lib.r.rope === '10 po' && lib.r.n > 100, lib.r);
  // jogadora: o servidor recusa monstro criado por ela (sem ficha dela) e o criador não mostra a aba Monstros
  const P = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  const pr = await mainEval(P.page, `
    let refused = false;
    try { await window.vtt.bestiary.spawn('goblin', { position: [0, 0, 0] }); } catch (e) { refused = /mestre/i.test(e.message); }
    let srv = false;
    try { await window.vtt.store.createEntity({ kind: 'token', name: 'X', monster: { id: 'goblin' }, media: { type: 'monster', id: 'goblin' }, position: [0, 0, 0] }); } catch (e) { srv = true; }
    window.vtt.openCharacterCreator({});
    await new Promise(r => setTimeout(r, 800));
    const tabs = [...document.querySelectorAll('.cc2 .tab')].map(b => b.title);
    return { refused, srv, tabs };`, 30000);
  ok('jogadora não cria monstros', pr.ok && pr.r.refused && pr.r.srv && !pr.r.tabs.includes('Monstros') && pr.r.tabs.includes('Raça'), pr.r || pr.e);
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m) && !/Sem permissão/.test(m)).slice(0, 10);
  out.pass = Object.values(out.checks).every(v => v === true) && !out.errors.length;
  return out;
};
