// Pacote V (pedidos 48/49/22): Modo Criativo do mestre — teste no navegador com mestre + jogadora.
// Mouse de verdade: mover objeto, parede gerada, árvore e luz; girar/redimensionar (botões do Editor e teclas);
// alças da parede; arrastar do catálogo; clicar-e-colocar; apagar e desfazer; edição em lote; formulário de token,
// porta, veículo, fogueira, terreno e cena; jogadora vê as mudanças e não entra no modo (servidor recusa).
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';
import { V_HELPERS } from './v5v_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const R = { steps: {} };
  const ok = (k, v, extra) => { R.steps[k] = extra === undefined ? !!v : { ok: !!v, ...extra }; return v; };
  const ev = async (code, t = 60000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const shot = n => page.screenshot({ path: `${outDir}/${n}.png` });
  const roomId = await joinAsGM(page, base);
  await mainEval(page, F_HELPERS + V_HELPERS + 'return 1;');
  // jogadora entra antes do mapa (entrada numa vila pronta é lenta nesta máquina)
  const pmsgs = [];
  const { page: pp } = await joinAsPlayer(browser, base, roomId, 'Jogadora', pmsgs);
  await mainEval(pp, V_HELPERS + 'return 1;');
  const pev = async (code, t = 60000) => { const r = await mainEval(pp, code, t); if (!r.ok) throw new Error(r.e); return r.r; };

  // lotes de 60 (não 300): cada pedido 'entity.create' tem o limite de 15 s do socket da app; uma vila grande em lotes
  // de 300 estourava 'Tempo esgotado' (socket.js request) nesta máquina. Mesmo conteúdo, pedidos menores.
  R.gen = await ev(`await __f.clear(); const { generateMap } = await import('/js/engine/generators.js'); await import('/js/build/establishments.js'); await import('/js/build/church.js'); const m = generateMap('village', {}); for (let i = 0; i < m.entities.length; i += 60) await vtt.store.createEntities(m.entities.slice(i, i + 60)); await __f.sleep(5000); return Object.keys(vtt.store.scene.entities).length;`, 300000);

  // ---------------------------------------------------------------- entrar (F4)
  await page.mouse.move(700, 400);
  await page.keyboard.press('F4');
  await page.waitForTimeout(800);
  const st0 = await ev(`return { on: vtt.creative.on, tool: vtt.interaction.tool, bar: !!document.querySelector('.cr-bar') && document.querySelector('.cr-bar').style.display !== 'none', editor: !!document.querySelector('.cr-edit'), items: document.querySelectorAll('.cr-grid .cr-item').length };`);
  ok('enter', st0.on && st0.tool === 'creative' && st0.bar && st0.editor && st0.items > 20, st0);

  // escolhe alvos que o clique acerta (sem parede/telhado na frente): objeto, parede gerada, árvore, luz
  const T = await ev(`
    const ents = Object.values(vtt.store.scene.entities);
    const F = {
      // V8: a vila medieval nova põe caixas/barris/sacos (os 40 primeiros do filtro) dentro das casas, fora do alcance do clique; objetos ao ar livre primeiro
      prop: e => e.kind === 'prop' && /market-stall|hay|well/.test(e.primitive || ''),
      wall: e => e.kind === 'wall' && !!e.groupId && Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) > 3,
      tree: e => e.kind === 'prop' && e.primitive === 'tree',
      light: e => e.kind === 'light' && !e.companionOf,
    };
    const out = {};
    for (const [k, f] of Object.entries(F)) out[k] = await __v.findVisible(f);
    if (!out.light) {
      // nenhuma luz livre à vista (todas dentro das casas): põe um poste de luz numa clareira perto da árvore
      const t = vtt.store.entity(out.tree);
      const r = await vtt.store.createEntity({ kind: 'light', name: 'Luz do teste', type: 'point', position: [t.position[0] + 4, 2.4, t.position[2] + 3], intensity: 6, distance: 10 });
      await __v.sleep(500); out.light = r.ids[0]; out.lightCreated = true;
    }
    const door = ents.find(e => e.kind === 'door');
    let veh = ents.find(e => e.interact?.type === 'vehicle');
    if (!veh) {
      // a vila gerada nem sempre traz veículo/montaria (a semente muda): põe uma carroça (tem animal de tração,
      // por isso o formulário mostra "Animal") numa clareira perto da árvore
      const t = vtt.store.entity(out.tree);
      const { vehicleEntity } = await import('/js/engine/generators.js');
      const r = await vtt.store.createEntities([vehicleEntity('cart', [t.position[0] - 3, 0, t.position[2] + 3], 0, {})]);
      await __v.sleep(500); veh = vtt.store.entity(r.ids[0]); out.vehCreated = true;
    }
    const fire = ents.find(e => e.interact?.type === 'fire');
    const token = ents.find(e => e.kind === 'token');
    return { ...out, door: door?.id, veh: veh?.id, fire: fire?.id, token: token?.id };
  `, 180000);
  R.targets = T;

  // ---------------------------------------------------------------- mover com o mouse (arrastar com o botão esquerdo)
  async function dragMove(key, dxPx = 90, dyPx = 0, mods = []) {
    const id = T[key];
    await ev(`__v.look(vtt.store.entity(${JSON.stringify(id)})); await __v.frames(8); return 1;`);
    await page.waitForTimeout(300);
    const s = await ev(`return await __v.screenOf(${JSON.stringify(id)});`);
    const before = await ev(`return JSON.parse(JSON.stringify(vtt.store.entity(${JSON.stringify(id)})));`);
    for (const m of mods) await page.keyboard.down(m);
    await page.mouse.move(s.x, s.y);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(s.x + dxPx * i / 12, s.y + dyPx * i / 12);
    await page.waitForTimeout(100);
    await page.mouse.up();
    for (const m of mods) await page.keyboard.up(m);
    await page.waitForTimeout(900);
    const after = await ev(`return JSON.parse(JSON.stringify(vtt.store.entity(${JSON.stringify(id)})));`);
    const sel = await ev(`return [...vtt.interaction.selected];`);
    const moved = before.a ? (before.a[0] !== after.a[0] || before.a[1] !== after.a[1]) : (before.position.some((v, i) => Math.abs(v - after.position[i]) > 0.01));
    return { hitOk: s.ok, moved, selected: sel.includes(id), before: before.a ? [before.a, before.b, before.bottom] : before.position, after: after.a ? [after.a, after.b, after.bottom] : after.position };
  }
  const mv = {};
  for (const k of ['prop', 'wall', 'tree', 'light']) {
    mv[k] = await dragMove(k);
    ok('move_' + k, mv[k].moved && mv[k].selected, mv[k]);
    await shot('move_' + k);
  }
  // Alt + arrastar = altura (objeto)
  const up = await dragMove('prop', 0, -60, ['Alt']);
  ok('move_alt_height', up.after[1] > up.before[1] + 0.2, up);

  // ---------------------------------------------------------------- girar / redimensionar (botões do Editor com o mouse + teclas)
  let selDiag = null;
  async function selectByClick(id) {
    // V8: o muro movido em 'move_wall' pode ficar atrás de outro muro/telhado da vila nova nesse ângulo: tenta outros ângulos/distâncias até o clique acertar
    let s;
    for (const [d, hh] of [[9, 7], [6, 11], [13, 5], [4, 16], [18, 9], [3, 22]]) {
      await ev(`__v.look(vtt.store.entity(${JSON.stringify(id)}), ${d}, ${hh}); await __v.frames(8); return 1;`);
      await page.waitForTimeout(250);
      s = await ev(`return await __v.screenOf(${JSON.stringify(id)});`);
      if (s.ok) break;
    }
    // diagnóstico: posição viva da entidade, o que o pick acerta no ponto do clique e o que ficou selecionado
    const pre = await ev(`const e = vtt.store.entity(${JSON.stringify(id)}); return { pos: e?.position ?? null, a: e?.a ?? null, kind: e?.kind };`);
    await page.mouse.click(s.x, s.y);
    await page.waitForTimeout(500);
    const post = await ev(`const r = vtt.interaction.dom.getBoundingClientRect(); const T3 = await import('three');
      const hit = vtt.creative.pick(new T3.Vector2(((${s.x} - r.left) / r.width) * 2 - 1, -((${s.y} - r.top) / r.height) * 2 + 1), { full: true });
      return { sel: [...vtt.interaction.selected], hit: hit ? { id: hit.id, kind: hit.kind } : null };`);
    selDiag = { screen: s, pre, ...post };
    return ev(`return vtt.interaction.selected.has(${JSON.stringify(id)});`);
  }
  async function clickEditorBtn(title) {
    const b = page.locator(`.cr-edit button[title^="${title}"]`).first();
    await b.click();
    await page.waitForTimeout(600);
  }
  const rs = {};
  // o passo move_light pode deixar a luz atrás de outro objeto (a vila muda com a semente: uma porta, depois a copa de
  // outra árvore ficaram na frente da luz e recebem o clique). Devolve a luz para o lado do prop, que já é clicável.
  R.lightMoved = await ev(`const t = vtt.store.entity(${JSON.stringify(T.prop)}); await vtt.store.updateEntity(${JSON.stringify(T.light)}, { position: [t.position[0] + 2, 2.4, t.position[2] + 2] }); await __v.frames(4); return vtt.store.entity(${JSON.stringify(T.light)}).position;`);
  for (const k of ['prop', 'wall', 'tree', 'light']) {
    const id = T[k];
    const selOk = await selectByClick(id);
    const b0 = await ev(`return JSON.parse(JSON.stringify(vtt.store.entity(${JSON.stringify(id)})));`);
    await clickEditorBtn('Girar à esquerda');
    await clickEditorBtn('Aumentar 10%');
    const b1 = await ev(`return JSON.parse(JSON.stringify(vtt.store.entity(${JSON.stringify(id)})));`);
    let rotated, scaled;
    if (b0.a) { rotated = JSON.stringify(b0.a) !== JSON.stringify(b1.a); const L = e => Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]); scaled = L(b1) > L(b0) * 1.05; }
    else if (k === 'light') { rotated = JSON.stringify(b0.rotation) !== JSON.stringify(b1.rotation); scaled = (b1.distance || 0) > (b0.distance || 8) * 1.05; }
    else { rotated = Math.abs((b1.rotation?.[1] || 0) - (b0.rotation?.[1] || 0)) > 0.2; scaled = (b1.scale?.[0] || 1) > (b0.scale?.[0] || 1) * 1.05; }
    // teclas , e [ voltam
    await page.keyboard.press('Period'); await page.keyboard.press('BracketLeft');
    await page.waitForTimeout(700);
    const b2 = await ev(`return JSON.parse(JSON.stringify(vtt.store.entity(${JSON.stringify(id)})));`);
    const keysBack = b0.a ? Math.abs(Math.hypot(b2.b[0] - b2.a[0], b2.b[1] - b2.a[1]) - Math.hypot(b0.b[0] - b0.a[0], b0.b[1] - b0.a[1])) < 0.05 : (k === 'light' ? Math.abs((b2.distance || 8) - (b0.distance || 8)) < 0.1 : Math.abs((b2.rotation?.[1] || 0) - (b0.rotation?.[1] || 0)) < 0.01);
    rs[k] = { selOk, rotated, scaled, keysBack, ...(selOk ? {} : { diag: selDiag }) };
    ok('rotscale_' + k, selOk && rotated && scaled && keysBack, rs[k]);
  }
  await shot('rotscale_tree');
  // árvore: a instância da floresta acompanha (altura real cresce com a escala)
  R.treeForest = await ev(`const rec = vtt.nature?.forest?.byEntity?.get(${JSON.stringify(T.tree)}); const e = vtt.store.entity(${JSON.stringify(T.tree)}); return rec ? { recX: +rec.pos.x.toFixed(2), entX: e.position[0], realH: +rec.realH.toFixed(2) } : null;`);
  ok('tree_instance_follows', R.treeForest && Math.abs(R.treeForest.recX - R.treeForest.entX) < 0.05, R.treeForest);

  // alça da ponta da parede (arrastar a esfera amarela)
  await selectByClick(T.wall);
  // V8: com a vila nova o ângulo escolhido pela seleção pode deixar a alça fora da tela/sob o painel: aproxima a câmera da alça antes de arrastar
  await ev(`const h = vtt.interaction.handles?.[0]; if (h) { __v.look({ kind: 'light', position: [h.position.x, h.position.y, h.position.z] }, 5, 5); await __v.frames(8); } return 1;`);
  const hd = await ev(`const it = vtt.interaction; const h = it.handles?.[0]; if (!h) return null; await __v.frames(2); const T3 = await import('three'); const r = it.dom.getBoundingClientRect(); const w = h.position.clone().project(vtt.engine.camera); return { x: r.left + (w.x + 1) / 2 * r.width, y: r.top + (1 - w.y) / 2 * r.height, a: vtt.store.entity(${JSON.stringify(T.wall)}).a, top: (document.elementFromPoint(r.left + (w.x + 1) / 2 * r.width, r.top + (1 - w.y) / 2 * r.height)?.className || '').toString().slice(0, 40), vw: [innerWidth, innerHeight] };`);
  if (hd) {
    await page.mouse.move(hd.x, hd.y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(hd.x - 6 * i, hd.y + 4 * i);
    await page.mouse.up(); await page.waitForTimeout(800);
    const a2 = await ev(`return vtt.store.entity(${JSON.stringify(T.wall)}).a;`);
    ok('wall_handle', JSON.stringify(a2) !== JSON.stringify(hd.a), { before: hd.a, after: a2, at: [Math.round(hd.x), Math.round(hd.y)], top: hd.top, vw: hd.vw });
  } else ok('wall_handle', false, { reason: 'sem alças' });

  // ---------------------------------------------------------------- catálogo: arrastar para o mapa e clicar-e-colocar
  await ev(`__f.cam(0, 30, 30, 0, 0, 0); await __v.frames(5); return 1;`);
  await page.fill('.cr-search', 'barril');
  await page.waitForTimeout(300);
  const nBefore = await ev(`return Object.keys(vtt.store.scene.entities).length;`);
  const src = await page.locator('.cr-grid .cr-item').first().boundingBox();
  const primId = await ev(`return document.querySelector('.cr-grid .cr-item')?._entry?.id || null;`);
  await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 15; i++) await page.mouse.move(src.x + (700 - src.x) * i / 15, src.y + (350 - src.y) * i / 15);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  const dropped = await ev(`const ids = Object.values(vtt.store.scene.entities).filter(e => e.primitive === ${JSON.stringify(primId)}).map(e => e.id); return { n: Object.keys(vtt.store.scene.entities).length, sel: [...vtt.interaction.selected], ids };`);
  const dropId = dropped.sel.find(id => dropped.ids.includes(id));
  ok('catalog_drag', dropped.n > nBefore && !!dropId, { primId, nBefore, ...dropped, dropId });
  await shot('catalog_drag');
  // clicar no catálogo (tocha) e clicar no mapa
  await page.fill('.cr-search', 'tocha');
  await page.waitForTimeout(300);
  await page.locator('.cr-grid .cr-item').first().click();
  const placing = await ev(`return vtt.creative.placing?.label || null;`);
  const n2 = await ev(`return Object.keys(vtt.store.scene.entities).length;`);
  await page.mouse.click(820, 380);
  await page.waitForTimeout(1500);
  const n3 = await ev(`return { n: Object.keys(vtt.store.scene.entities).length, placing: !!vtt.creative.placing };`);
  ok('catalog_click_place', !!placing && n3.n > n2 && !n3.placing, { placing, n2, ...n3 });
  await page.fill('.cr-search', '');

  // ---------------------------------------------------------------- apagar (Del) e desfazer (Ctrl+Z)
  if (dropId) {
    await ev(`vtt.interaction.select([${JSON.stringify(dropId)}]); document.activeElement?.blur?.(); return 1;`);
    await page.mouse.move(700, 450);
    await page.keyboard.press('Delete');
    await page.waitForTimeout(800);
    const gone = await ev(`return !vtt.store.entity(${JSON.stringify(dropId)});`);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(1200);
    const back = await ev(`return !!vtt.store.entity(${JSON.stringify(dropId)});`);
    ok('delete_undo', gone && back, { gone, back });
  } else ok('delete_undo', false, { reason: 'sem objeto do catálogo' });
  // desfazer o arrasto da árvore? (Ctrl+Z várias vezes não é preciso) — refazer funciona:
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(900);
  R.redo = await ev(`return !vtt.store.entity(${JSON.stringify(dropId || '')});`);

  // ---------------------------------------------------------------- edição em lote: todas as árvores → outono
  await selectByClick(T.tree);
  await page.locator('.cr-edit button', { hasText: 'Iguais' }).first().click();
  await page.waitForTimeout(800);
  const nTrees = await ev(`return vtt.interaction.selected.size;`);
  const seasonSel = page.locator('.cr-edit .form-row').filter({ has: page.locator('span.form-label', { hasText: /^Estação/ }) }).locator('select').first();
  await seasonSel.selectOption('autumn');
  await page.waitForTimeout(1500);
  const batch = await ev(`const t = Object.values(vtt.store.scene.entities).filter(e => e.primitive === 'tree'); return { n: t.length, autumn: t.filter(e => e.params?.season === 'autumn').length };`);
  ok('batch_edit', nTrees > 5 && batch.autumn === batch.n, { nTrees, ...batch });
  await shot('batch_trees');
  // desfaz o lote num passo só
  await page.mouse.move(700, 450);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(1500);
  R.batchUndo = await ev(`const t = Object.values(vtt.store.scene.entities).filter(e => e.primitive === 'tree'); return t.filter(e => e.params?.season === 'autumn').length;`);
  ok('batch_undo', R.batchUndo === 0, { autumnAfterUndo: R.batchUndo });

  // ---------------------------------------------------------------- formulário: token, porta, veículo, fogueira, terreno, cena
  const formOf = async (key, expect) => {
    const id = T[key];
    await ev(`vtt.interaction.select([${JSON.stringify(id)}]); return 1;`);
    await page.waitForTimeout(700);
    const txt = await ev(`return (document.querySelector('.cr-edit')?.textContent || '').toLowerCase();`);
    const miss = expect.filter(s => !txt.includes(s.toLowerCase()));
    ok('form_' + key, !miss.length, { miss, len: txt.length });
    return txt;
  };
  await formOf('token', ['Disposição', 'Visão', 'Luz própria', 'Todos os dados']);
  await formOf('door', ['Modelo', 'Abre para', 'Porta do mestre', 'Dobradiça']);
  await formOf('veh', ['Veículo', 'PV do veículo', 'Parâmetros', 'Animal']);
  await ev(`__v.look(vtt.store.entity(${JSON.stringify(T.veh)})); return 1;`); await page.waitForTimeout(500); await shot('form_vehicle');
  await formOf('fire', ['Fogo', 'Apagar', 'Dá para cozinhar']);
  // "todos os dados" do veículo abre e tem campos
  await ev(`vtt.creative.openData(${JSON.stringify(T.veh)}); return 1;`);
  await page.waitForTimeout(700);
  R.vehData = await ev(`const d = document.querySelector('.cr-edit details.cr-data'); return { open: !!d?.open, rows: d ? d.querySelectorAll('.form-row').length : 0 };`);
  ok('vehicle_all_data', R.vehData.open && R.vehData.rows > 3, R.vehData);
  // terreno: clique no chão
  await ev(`vtt.interaction.clearSelection(); __f.cam(30, 25, 40, 30, 0, 20); await __v.frames(6); return 1;`);
  const stillOn = await ev(`return vtt.creative.on;`);
  if (!stillOn) { await page.keyboard.press('F4'); await page.waitForTimeout(600); }
  const ground = await ev(`const T3 = await import('three'); const r = vtt.interaction.dom.getBoundingClientRect(); for (let y = 0.3; y < 0.9; y += 0.05) for (let x = 0.2; x < 0.8; x += 0.05) { const ndc = new T3.Vector2(x * 2 - 1, -(y * 2 - 1)); const px = r.left + x * r.width, py = r.top + y * r.height; if (document.elementFromPoint(px, py) !== vtt.interaction.dom) continue; if (!vtt.creative.pick(ndc, { full: true }) && vtt.creative._terrainAt(ndc)) return { x: px, y: py }; } return null;`);
  if (ground) {
    await page.mouse.click(ground.x, ground.y);
    await page.waitForTimeout(800);
    const txt = await ev(`return (document.querySelector('.cr-edit')?.textContent || '').toLowerCase();`);
    ok('form_terrain', txt.includes('grama') && txt.includes('densidade'), { len: txt.length });
    await shot('form_terrain');
  } else ok('form_terrain', false, { reason: 'sem chão livre na tela' });
  // cena
  await page.locator('.cr-tools button[title^="Cena:"]').click();
  await page.waitForTimeout(1000);
  const sceneTxt = await ev(`return (document.querySelector('.cr-scene')?.textContent || '').toLowerCase();`);
  const paneH = await ev(`return document.querySelector('.cr-scene .tab-pane.active')?.clientHeight || 0;`);
  ok('form_scene', paneH > 200 && ['grade', 'hora do dia', 'névoa', 'clima', 'vento'].every(s => sceneTxt.includes(s)), { len: sceneTxt.length, paneH });
  await shot('form_scene');
  for (const [i, nm] of [[1, 'scene_light'], [2, 'scene_nature'], [5, 'scene_data']]) { await ev(`vtt.creative.openScene(${i}); return 1;`); await page.waitForTimeout(500); if (i === 5) await shot(nm); }
  R.sceneData = await ev(`return document.querySelector('.cr-scene .tab-pane.active')?.querySelectorAll('.form-row').length || 0;`);
  await ev(`vtt.creative.openScene(3); return 1;`); await page.waitForTimeout(500); await shot('scene_terrain');
  await ev(`(await import('/js/ui/dom.js')).closeWindow('cr-scene'); return 1;`);

  // ---------------------------------------------------------------- jogadora: vê as mudanças e não entra no modo
  await page.waitForTimeout(1500);
  const gmPos = await ev(`const g = id => JSON.parse(JSON.stringify(vtt.store.entity(id))); return { prop: g(${JSON.stringify(T.prop)}).position, wall: g(${JSON.stringify(T.wall)}).a, tree: g(${JSON.stringify(T.tree)}).position, light: g(${JSON.stringify(T.light)})?.position };`);
  const plPos = await pev(`const g = id => { const e = vtt.store.entity(id); return e ? JSON.parse(JSON.stringify(e)) : null; }; return { prop: g(${JSON.stringify(T.prop)})?.position, wall: g(${JSON.stringify(T.wall)})?.a, tree: g(${JSON.stringify(T.tree)})?.position, light: g(${JSON.stringify(T.light)})?.position };`);
  const same = ['prop', 'wall', 'tree'].every(k => JSON.stringify(gmPos[k]) === JSON.stringify(plPos[k]));
  ok('player_sees', same, { gmPos, plPos });
  await pp.mouse.move(600, 400);
  await pp.keyboard.press('F4');
  await pp.waitForTimeout(600);
  const pl = await pev(`
    const out = { on: vtt.creative.on, tool: vtt.interaction.tool, bar: !!document.querySelector('.cr-bar'), toolBtn: [...document.querySelectorAll('.toolbar .tool')].some(b => b.textContent === '🛠️') };
    vtt.interaction.setTool('creative'); out.afterSetTool = vtt.interaction.tool;
    try { await vtt.socket.request('creative.mode', { on: true }); out.server = 'aceitou'; } catch (e) { out.server = e.message; }
    try { await vtt.store.updateEntity(${JSON.stringify(T.wall)}, { a: [0, 0] }); out.update = 'aceitou'; } catch (e) { out.update = e.message; }
    try { await vtt.store.deleteEntities([${JSON.stringify(T.tree)}]); out.del = 'aceitou'; } catch (e) { out.del = e.message; }
    try { await vtt.store.createEntity({ kind: 'prop', primitive: 'pack:crate-wood', position: [0, 0, 0] }); out.create = 'aceitou'; } catch (e) { out.create = e.message; }
    try { await vtt.store.updateScene(vtt.store.state.activeSceneId, { 'environment.timeOfDay': 3 }); out.scene = 'aceitou'; } catch (e) { out.scene = e.message; }
    return out;`);
  ok('player_refused', !pl.on && pl.afterSetTool !== 'creative' && !pl.bar && !pl.toolBtn && /mestre/i.test(pl.server) && /permiss/i.test(pl.update) && /permiss/i.test(pl.del) && /permiss/i.test(pl.create) && /mestre/i.test(pl.scene), pl);
  // sem névoa de guerra (a jogadora não tem token) para o print mostrar a cena editada
  await ev(`await vtt.store.updateScene(vtt.store.viewSceneId, { 'vision.fogOfWar': false }); return 1;`);
  await pev(`__v.look(vtt.store.entity(${JSON.stringify(T.wall)}), 16, 11); return 1;`);
  await pp.waitForTimeout(1500);
  await pp.screenshot({ path: `${outDir}/player_view.png` });

  // ---------------------------------------------------------------- sair (Esc) e custo zero desligado
  await page.mouse.move(700, 450);
  await ev(`vtt.interaction.clearSelection(); vtt.creative.special = null; return 1;`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  R.exit = await ev(`return { on: vtt.creative.on, tool: vtt.interaction.tool, bar: document.querySelector('.cr-bar')?.style.display, editor: !!document.querySelector('.cr-edit'), body: document.body.classList.contains('creative-on'), offs: vtt.creative.offs.length };`);
  ok('exit', !R.exit.on && R.exit.tool === 'select' && R.exit.bar === 'none' && !R.exit.editor && !R.exit.body && R.exit.offs === 0, R.exit);

  R.pass = Object.values(R.steps).every(s => (typeof s === 'object' ? s.ok : s));
  R.playerErrors = pmsgs.slice(0, 10);
  R.pageErrors = msgs.filter(m => /pageerror|\[error\]/.test(m)).slice(0, 15);
  return R;
};
