// V7 W2c (item 16) — feirinhas: 17 tipos × 4 estilos montam (triângulos, malhas, geometria compartilhada), programas
// de shader novos ao aquecer tudo (app.scenes.warmObject), fotos da grade e de perto, e o jogo: uma jogadora pega
// mercadoria da barraca pelo menu (não pago, 🧾), quem está longe é recusado, paga no balcão e devolve ao estoque.
// pass = todos os tipos e estilos montam, ≤ 3 programas novos, compra/recusa/pagamento/devolução corretos, sem erro.
// OLHE os PNGs: outDir/stalls-grid.png, outDir/stalls-close_<tipo>.png, outDir/stalls-window.png.
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
import { look, shot, ev } from './v5l_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const pre = `const app = window.vtt, st = app.store, s = app.socket, inv = app.inventory; const wait = ms => new Promise(r => setTimeout(r, ms));`;
  const gm = async code => { const x = await mainEval(page, `${pre} const { createEntity } = await import('/js/shared/entities.js'); ${code}`); return x.ok ? x.r : { err: x.e }; };

  // 1) todos os tipos e estilos montam; conta triângulos/malhas/geometrias e programas antes e depois de aquecer
  await page.waitForTimeout(9000); // deixa o aquecimento de fundo da sala terminar (não é das barracas)
  // controle: a 1ª chamada do warmObject numa sessão a frio compila o que a cena já usa (vértices coloridos, sombras):
  // medimos o acréscimo das barracas DEPOIS de uma estátua (mesma família de material) já aquecida. O frio fica em out.coldNote.
  out.emptyWarm = await ev(page, `const app = window.vtt; const THREE = await import('three'); const A = await import('/js/engine/assetStatues.js');
    const a = app.engine.renderer.info.programs.length; const c = A.buildStatue({ kind: 'warrior', material: 'marble' }); app.engine.scene.add(c);
    await app.scenes.warmObject(c); const b = app.engine.renderer.info.programs.length; app.engine.scene.remove(c); return { before: a, afterStatue: b, statueDelta: b - a };`, 120000);
  out.progBefore = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  out.build = await gm(`
    const S = await import('/js/engine/assetStalls.js'); const D = await import('/js/places/stallGoods.js');
    const THREE = await import('three');
    const root = new THREE.Group(); root.name = 'v7w2c-stalls';
    const rows = [], geoIds = new Set(); let tris = 0, meshes = 0;
    D.STALL_ORDER.forEach((k, i) => Object.keys(D.STALL_STYLES).forEach((sty, j) => {
      const g = S.buildStall({ kind: k, style: sty });
      let t = 0, m = 0;
      g.traverse(o => { if (o.isMesh) { m++; const gg = o.geometry; t += (gg.index ? gg.index.count : gg.attributes.position.count) / 3; geoIds.add(gg.uuid); } });
      rows.push({ k, sty, t: Math.round(t), m }); tris += t; meshes += m;
      g.position.set(i * 3.2 - 25, 0, j * 4 - 6);
      root.add(g);
    }));
    app.engine.scene.add(root); window.__v7w2cStalls = root;
    const t0 = performance.now(); await app.scenes.warmObject(root); const warmMs = Math.round(performance.now() - t0);
    return { n: rows.length, tris: Math.round(tris), meshes, geoUnique: geoIds.size, minT: Math.min(...rows.map(r => r.t)), maxT: Math.max(...rows.map(r => r.t)), warmMs, rows };
  `);
  out.progAfter = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  out.newPrograms = out.progAfter - out.progBefore;

  // fotos: grade geral e um close por tipo (estilo medieval)
  await look(page, [0.6, 0, 0], { yaw: 0, dist: 34, height: 12, aim: 0.8, wait: 2500 });
  await shot(page, outDir + '/stalls-grid.png', { frames: 3 });
  const kinds = ['fruit', 'bread', 'fish', 'butcher', 'flowers', 'smith', 'spices', 'toys', 'wine', 'pottery', 'jeweler', 'books', 'herbs', 'cloth', 'curio', 'healer', 'exotic'];
  const pos = await ev(page, `
    const root = window.__v7w2cStalls; const out = {};
    root.children.forEach((g, i) => { g.visible = true; });
    return ${JSON.stringify(kinds)}.map(k => { const i = ${JSON.stringify(kinds)}.indexOf(k); const g = root.children[i * 4]; return [k, g.position.x, g.position.y, g.position.z]; });
  `);
  for (const [k, x, y, z] of pos.slice(0, 4)) {
    await look(page, [x, y, z], { yaw: 25, dist: 3.4, height: 2.7, aim: 0.9, wait: 1200 });
    await shot(page, outDir + '/stalls-close_' + k + '.png', { frames: 2 });
  }
  await ev(page, `const root = window.__v7w2cStalls; window.vtt.engine.scene.remove(root); return true;`);

  // 2) jogo: Ana (jogadora) e barracas reais na sala (fruta perto, pão longe), dinheiro para pagar
  const P = await joinAsPlayer(browser, base, roomId, 'Ana', msgs);
  out.setup = await gm(`
    const ana = Object.values(st.state.users).find(u => u.name === 'Ana').id;
    const { shopData } = await import('/js/build/catalog.js');
    const r = await st.createEntities([
      createEntity('token', { name: 'Ana', position: [0, 0, 0], ownerIds: [ana], disposition: 'friendly' }),
      createEntity('prop', { name: 'Barraca: Frutas e verduras', primitive: 'pack:market-stall', position: [0, 0, 2.4], params: { kind: 'fruit', style: 'medieval' }, interact: { type: 'shop', state: 'closed', shop: shopData('general', 'medieval') } }),
      createEntity('prop', { name: 'Barraca: Pães e queijos', primitive: 'pack:market-stall', position: [14, 0, 0], params: { kind: 'bread', style: 'medieval' }, interact: { type: 'shop', state: 'closed', shop: shopData('general', 'medieval') } }),
      createEntity('prop', { name: 'Barraca de horror', primitive: 'pack:market-stall', position: [0, 0, -3], params: { kind: 'curio', style: 'medieval' } }),
    ]);
    await wait(800);
    const [tok, fruit, far, horror] = r.ids;
    await s.request('money.give', { sceneId: st.viewSceneId, tokenId: tok, amount: 60 }); await wait(400);
    return { tok, fruit, far, horror };`);
  const { tok, fruit, far, horror } = out.setup;
  await P.page.waitForTimeout(700);

  // a jogadora abre a barraca pelo menu e pega 2 maçãs pelo botão
  out.take = await mainEval(P.page, `
    const app = window.vtt, st = app.store, inv = app.inventory; const wait = ms => new Promise(r => setTimeout(r, ms));
    const e = st.entity(${JSON.stringify(fruit)});
    const menu = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } });
    const it = menu.find(x => /Pegar mercadoria/.test(x.label)); if (!it) return { err: 'sem menu' };
    it.action(); await wait(500);
    const rows = [...document.querySelectorAll('.shelf-win .shelf-row')];
    const row = rows.find(r => /Maçãs/.test(r.textContent)); if (!row) return { err: 'sem linha da maçã', n: rows.length };
    row.querySelector('button.primary').click(); await wait(600);
    row.querySelector('button.primary').click(); await wait(700);
    const items = inv.get(${JSON.stringify(tok)}).items.filter(i => i.data?.unpaid);
    return { rows: rows.length, items: items.map(i => ({ name: i.name, qty: i.qty, unpaid: i.data.unpaid, prop: i.data.prop?.primitive, price: i.data.price })), taken: st.entity(${JSON.stringify(fruit)}).shelf?.taken };`, 60000);
  await P.page.screenshot({ path: `${outDir}/stalls-window.png` });

  // longe: recusa; horror (sem loja): recusa; estoque; devolução
  out.refuse = await mainEval(P.page, `
    const s = window.vtt.socket, st = window.vtt.store, tokId = ${JSON.stringify(tok)};
    const tr = async m => { try { await s.request('stall.take', { sceneId: st.viewSceneId, tokenId: tokId, qty: 1, ...m }); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    return { longe: await tr({ stallId: ${JSON.stringify(far)}, goodId: 'pao' }), horror: await tr({ stallId: ${JSON.stringify(horror)}, goodId: 'bola' }), mercadoria: await tr({ stallId: ${JSON.stringify(fruit)}, goodId: 'inexistente' }) };`);

  out.pay = await mainEval(P.page, `
    const s = window.vtt.socket, st = window.vtt.store, inv = window.vtt.inventory, tokId = ${JSON.stringify(tok)};
    const money = () => inv.get(tokId).items.filter(i => i.kind === 'money').reduce((a, i) => a + i.qty, 0);
    const before = money();
    const r = await s.request('shelf.pay', { sceneId: st.viewSceneId, tokenId: tokId });
    await new Promise(res => setTimeout(res, 600));
    return { total: r.total, n: r.n, before, after: money(), still: inv.get(tokId).items.filter(i => i.data?.unpaid).length };`);

  out.ret = await mainEval(P.page, `
    const s = window.vtt.socket, st = window.vtt.store, inv = window.vtt.inventory, tokId = ${JSON.stringify(tok)}, fid = ${JSON.stringify(fruit)};
    await s.request('stall.take', { sceneId: st.viewSceneId, stallId: fid, goodId: 'maca', qty: 1, tokenId: tokId });
    await new Promise(res => setTimeout(res, 400));
    const t0 = st.entity(fid).shelf.taken['st-fruit-maca'];
    await s.request('shelf.unpaid', { sceneId: st.viewSceneId, tokenId: tokId, mode: 'return' });
    await new Promise(res => setTimeout(res, 500));
    return { t0, t1: st.entity(fid).shelf.taken['st-fruit-maca'], left: inv.get(tokId).items.filter(i => /Maçã/.test(i.name) && i.data?.unpaid).length };`);
  await P.ctx.close();

  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m) && !/favicon|WebGL|GPU/i.test(m)).slice(0, 25);
  const b = out.build || {};
  const TK = out.take.r || {}, RF = out.refuse.r || {}, PY = out.pay.r || {}, RT = out.ret.r || {};
  out.coldNote = 'a frio (barracas antes de qualquer outro objeto) o aquecimento acrescenta mais programas: ver relatório';
  out.coldNote = 'a frio (barracas antes de qualquer outro objeto) o 1º aquecimento acrescenta mais programas: ver relatório';
  out.checks = {
    tipos: b.n === 68,
    programas: out.newPrograms <= 3,
    compra: (TK.items || []).length === 1 && TK.items[0].qty === 2 && TK.items[0].prop === 'pack:stall-good' && TK.items[0].unpaid === fruit,
    recusas: /ERRO/.test(RF.longe) && /ERRO/.test(RF.horror) && /ERRO/.test(RF.mercadoria),
    pagamento: PY.total > 0 && PY.after < PY.before && PY.still === 0,
    devolucao: RT.t1 === RT.t0 - 1 && RT.left === 0,
  };
  out.pass = !out.errors.length && Object.values(out.checks).every(Boolean);
  return out;
};
