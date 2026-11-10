// V5 pacote E — pedido 53: letreiros (inclusive os gerados nas fachadas) editáveis pelo mestre: texto, cor, fonte.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir; const roomId = await joinAsGM(page, base);
  const out = { roomId };
  // a jogadora entra antes do mapa (entrar num mapa pronto no headless sem GPU demora)
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  // restaurante gerado (letreiro de loja e neon na fachada) + um de cada tipo numa fileira
  const genR = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    await import('/js/build/establishments.js');
    const m = generateMap('restaurant', { size: 'small', seed: 11, style: 'modern', culture: 'italian' });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    const kinds = ['store-sign', 'neon-sign', 'neon-anim', 'jp-sign', 'chochin', 'chalkboard', 'wall-writing', 'menu-board', 'banner'];
    const row = []; kinds.forEach((k, i) => row.push(...primitiveEntities('pack:' + k, [-60 + i * 3.2, 0, -60])));
    const r = await st.createEntities(row);
    await new Promise(r => setTimeout(r, 4000));
    const gen = Object.values(st.scene.entities).filter(e => app.signs.spec(e) && !r.ids.includes(e.id));
    return { total: app.signs.all().length, generated: gen.length, genKinds: [...new Set(gen.map(e => e.primitive))], rowIds: r.ids };`, 180000);
  if (!genR.ok) return { pass: false, genError: genR.e };
  out.gen = genR.r;
  // menu de contexto e editor
  out.menu = (await mainEval(page, `
    const app = window.vtt, st = app.store; const THREE = await import('three');
    const e = Object.values(st.scene.entities).find(x => x.primitive === 'pack:store-sign');
    app._contextMenu({ entity: e, x: 300, y: 300, point: new THREE.Vector3(...e.position) }); await new Promise(r => setTimeout(r, 100));
    const a = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(x => x.textContent.trim()); document.querySelector('.ctx-menu')?.remove();
    app._contextMenu({ entity: null, x: 300, y: 300, point: new THREE.Vector3(0, 0, 0) }); await new Promise(r => setTimeout(r, 100));
    const b = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(x => x.textContent.trim()).filter(t => t.includes('Letreiros')); document.querySelector('.ctx-menu')?.remove();
    return { sign: a.filter(t => t.includes('letreiro')), ground: b };`)).r;
  // canvas do letreiro antes/depois (prova que a textura muda)
  const snap = `const canvasOf = id => { const v = window.vtt.scenes.view(id); let url = null; v?.root.traverse(o => { if (!url && o.isMesh && o.material?.map?.image?.toDataURL) url = o.material.map.image.toDataURL().slice(-80); }); return url; };`;
  out.edit = (await mainEval(page, `
    const app = window.vtt, st = app.store; ${snap}
    const ids = ${JSON.stringify(out.gen.rowIds)};
    const byPrim = p => ids.map(id => st.entity(id)).find(e => e?.primitive === p);
    const res = {};
    const edit = async (prim, fill) => {
      const e = byPrim(prim);
      // V7-Q: o letreiro só ganha malha depois do pré-aquecimento dos shaders (máquina carregada: > 4 s) — espera a textura
      for (let i = 0; i < 80 && !canvasOf(e.id); i++) await new Promise(r => setTimeout(r, 250));
      const before = canvasOf(e.id);
      app.signs.open(e.id); await new Promise(r => setTimeout(r, 200));
      const w = document.querySelector('.sign-editor');
      await fill(w);
      await new Promise(r => setTimeout(r, 2200));
      res[prim] = { params: st.entity(e.id).params, changed: before !== canvasOf(e.id) };
      w.closest('.window').querySelector('.win-btn[title=Fechar]').click();
    };
    const typ = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    const sel = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    await edit('pack:store-sign', w => { typ(w.querySelector('input[type=text]'), 'TAVERNA DO JAVALI'); typ(w.querySelectorAll('input[type=color]')[0], '#22ddff'); sel(w.querySelectorAll('select')[0], 'serif'); });
    await edit('pack:neon-anim', w => { typ(w.querySelector('input[type=text]'), 'ABERTO 24H'); sel(w.querySelectorAll('select')[0], 'scroll'); });
    await edit('pack:banner', w => { typ(w.querySelector('textarea'), 'Javali' + String.fromCharCode(10) + 'Dourado'); sel(w.querySelectorAll('select')[0], 'medieval'); });
    await edit('pack:chalkboard', w => { typ(w.querySelector('textarea'), ['Plano de fuga', '1. Porão', '2. Túnel'].join(String.fromCharCode(10))); });
    await edit('pack:menu-board', w => { typ(w.querySelector('input[type=text]'), 'Bar do Zé'); typ(w.querySelector('textarea'), 'Pastel  8' + String.fromCharCode(10) + 'Caldo  12'); });
    await edit('pack:jp-sign', w => { typ(w.querySelector('input[type=text]'), 'バー'); });
    return res;`, 60000)).r;
  // letreiro gerado na fachada: editar pela lista da cena
  out.list = (await mainEval(page, `
    const app = window.vtt, st = app.store; ${snap}
    app.signs.list(); await new Promise(r => setTimeout(r, 200));
    const rows = [...document.querySelectorAll('.sign-row')];
    const rowIds = ${JSON.stringify(out.gen.rowIds)};
    const signs = Object.values(st.scene.entities).filter(e => app.signs.spec(e));
    const gen = signs.find(e => e.primitive === 'pack:store-sign' && !rowIds.includes(e.id));
    if (!gen) return { rows: rows.length, gen: null };
    const before = canvasOf(gen.id), oldText = gen.params?.text;
    const inp = rows[signs.indexOf(gen)].querySelector('input'); inp.value = 'FARMÁCIA V5'; inp.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 2500));
    document.querySelectorAll('.window .win-btn[title=Fechar]').forEach(b => b.click());
    const p = gen.position; app.cameras.focusOn([p[0], 2.4, p[2]], 7);
    return { rows: rows.length, oldText, newText: st.entity(gen.id).params.text, changed: before !== canvasOf(gen.id), id: gen.id };`, 30000)).r;
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${outDir}/v5e-signs-facade.png` });
  // a fileira de teste de perto
  await mainEval(page, `window.vtt.cameras.focusOn([-47, 1.5, -60], 16); return 1;`);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${outDir}/v5e-signs-row.png` });
  for (const [name, x, y] of [['banner', -34.4, 1.8], ['store', -60, 2.4], ['neon', -53.6, 3]]) {
    await mainEval(page, `window.vtt.cameras.focusOn([${x}, ${y}, -60], 4.5); return 1;`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${outDir}/v5e-signs-${name}.png` });
  }
  // jogadora não consegue mudar o letreiro (servidor recusa) e não vê o item de menu
  out.player = (await mainEval(P.page, `
    const app = window.vtt, st = app.store; const THREE = await import('three');
    const e = Object.values(st.scene.entities).find(x => x.primitive === 'pack:store-sign');
    let srv; try { await st.updateEntity(e.id, { 'params.text': 'HACK' }); srv = 'OK'; } catch (err) { srv = 'ERRO ' + err.message; }
    app._contextMenu({ entity: e, x: 300, y: 300, point: new THREE.Vector3(...e.position) }); await new Promise(r => setTimeout(r, 100));
    const items = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(x => x.textContent.trim()); document.querySelector('.ctx-menu')?.remove();
    return { srv, menu: items.filter(t => /letreiro/i.test(t)), text: st.entity(e.id).params?.text };`)).r;
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  const ed = out.edit || {};
  out.checks = {
    gerados: out.gen.generated > 0,
    menu: out.menu.sign.length === 1 && out.menu.ground.length === 1,
    editou: ['pack:store-sign', 'pack:neon-anim', 'pack:banner', 'pack:chalkboard', 'pack:menu-board', 'pack:jp-sign'].every(k => ed[k]?.changed),
    params: ed['pack:store-sign']?.params?.text === 'TAVERNA DO JAVALI' && ed['pack:store-sign']?.params?.font === 'serif' && ed['pack:neon-anim']?.params?.mode === 'scroll',
    fachada: !!out.list.changed && out.list.newText === 'FARMÁCIA V5',
    jogadora: String(out.player.srv).startsWith('ERRO') && out.player.menu.length === 0,
    sem_erros: out.errors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
