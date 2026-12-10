// V5 pacote I — pedido 89 (examinar objetos): a jogadora examina uma estante do mapa pelo menu "🔍 Examinar",
// gira arrastando o mouse, aproxima com a roda, as teclas do jogo ficam bloqueadas (I não abre a mochila), Esc
// fecha e as janelas voltam. Os materiais do objeto real não mudam (o palco usa cópias). Itens do inventário com
// forma 3D (objeto pego do chão = data.prop, arma do arsenal) também se examinam. Prints: v5i-examine-*.png
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket, inv = app.inventory; const { createEntity } = await import('/js/shared/entities.js'); const wait = ms => new Promise(r => setTimeout(r, ms));`;
  const gm = async code => { const x = await mainEval(page, `${pre} ${code}`, 60000); return x.ok ? x.r : { err: x.e }; };
  const pl = async code => { const x = await mainEval(P.page, `${pre} ${code}`, 60000); return x.ok ? x.r : { err: x.e }; };

  out.setup = await gm(`
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const r = await st.createEntities([createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [pid] }), ...primitiveEntities('pack:bookshelf-old', [1.6, 0, -0.5]), ...primitiveEntities('pack:anvil', [-1.5, 0, 0.5])]);
    await wait(800);
    const [tok, shelf, anvil] = r.ids;
    const W = await import('/js/engine/weapons.js');
    const wid = W.weaponList(app).find(w => /espada|sword/i.test(w.name || w.id))?.id || W.weaponList(app)[0]?.id;
    await inv.add(tok, { kind: 'generic', name: 'Barril pequeno', icon: '🛢️', data: { prop: { primitive: 'pack:barrel-wine', scale: [0.6, 0.6, 0.6] } } });
    await inv.add(tok, { kind: 'weapon', name: 'Espada', icon: '🗡️', data: { weaponId: wid } });
    await inv.add(tok, { kind: 'generic', name: 'Pedrinha sem forma', icon: '🪨' });
    return { tok, shelf, anvil, wid };`);
  const { tok, shelf, anvil } = out.setup;
  await P.page.waitForTimeout(1500);

  // materiais do objeto real antes
  const matSig = `(() => { const v = app.scenes.view(${JSON.stringify(shelf)}); const ids = []; v?.content?.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) ids.push(m.uuid + ':' + m.version); }); return ids.join('|'); })()`;
  out.before = await pl(`await wait(500); return { sig: ${matSig}, programs: app.engine.renderer.info.programs.length };`);

  // menu do botão direito → Examinar
  out.open = await pl(`
    await inv.open(${JSON.stringify(tok)}); await wait(400);
    const e = st.entity(${JSON.stringify(shelf)});
    const items = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } });
    const it = items.find(x => /Examinar/.test(x.label));
    if (!it) return 'sem menu: ' + items.map(x => x.label).join('|');
    it.action(); await wait(2500);
    const winHidden = [...document.querySelectorAll('.window')].every(w => w.style.visibility === 'hidden');
    return { label: it.label, open: app.examine.isOpen, title: document.querySelector('.vtt-stage .st-title')?.textContent, winHidden, dist: app.examine.stage.camera.position.z };`);
  await P.page.screenshot({ path: `${outDir}/v5i-examine-open.png` });

  // gira arrastando e aproxima com a roda (mouse de verdade)
  // V8: a tela 'Preparando gráficos…' (engine/progressiveWarm.js, z-index 60) cobre o palco enquanto compila os shaders da cena maior; o mouse só chega ao palco depois que ela some
  await P.page.waitForFunction(() => !document.querySelector('.warm-overlay'), undefined, { timeout: 90000 });
  const vp = await P.page.evaluate(() => { const r = document.querySelector('.vtt-stage').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await P.page.mouse.move(vp.x - 100, vp.y); await P.page.mouse.down();
  for (let i = 1; i <= 8; i++) await P.page.mouse.move(vp.x - 100 + i * 12, vp.y - i * 4);
  await P.page.mouse.up();
  for (let i = 0; i < 1; i++) { await P.page.mouse.wheel(0, -200); await P.page.waitForTimeout(60); }
  await P.page.waitForTimeout(900);
  await P.page.keyboard.press('KeyI'); // atalho do inventário: não pode vazar para o jogo
  await P.page.waitForTimeout(300);
  out.rotated = await pl(`const q = app.examine.stage.pivot.quaternion; return { q: [q.x, q.y, q.z, q.w].map(v => +v.toFixed(3)), dist: +app.examine.stage.camera.position.z.toFixed(3), invWin: !!document.querySelector('.window:not([style*="hidden"])') };`);
  await P.page.screenshot({ path: `${outDir}/v5i-examine-rotated.png` });
  await P.page.keyboard.press('Escape');
  await P.page.waitForTimeout(400);
  out.closed = await pl(`return { open: app.examine.isOpen, layer: !!document.querySelector('.vtt-stage'), winBack: [...document.querySelectorAll('.window')].some(w => w.style.visibility !== 'hidden'), sig: ${matSig} };`);

  // item do inventário com forma (data.prop) e arma; item sem forma não tem o botão
  out.itemBtn = await pl(`
    const items = inv.get(${JSON.stringify(tok)}).items;
    const cells = [...document.querySelectorAll('.inv-slot.filled')];
    const res = {};
    for (const name of ['Barril pequeno', 'Espada', 'Pedrinha sem forma']) {
      const c = cells.find(x => x.title.startsWith(name)); c?.click(); await wait(250);
      res[name] = !![...document.querySelectorAll('.inv-details button')].find(b => /Examinar/.test(b.textContent));
    }
    return res;`);
  out.item = await pl(`
    const cells = [...document.querySelectorAll('.inv-slot.filled')];
    cells.find(x => x.title.startsWith('Barril pequeno')).click(); await wait(250);
    [...document.querySelectorAll('.inv-details button')].find(b => /Examinar/.test(b.textContent)).click(); await wait(2500);
    return { open: app.examine.isOpen, title: document.querySelector('.vtt-stage .st-title')?.textContent };`);
  await P.page.screenshot({ path: `${outDir}/v5i-examine-item.png` });
  out.weapon = await pl(`
    app.examine.close(); await wait(300);
    const it = inv.get(${JSON.stringify(tok)}).items.find(i => i.kind === 'weapon');
    await app.examine.item(it); await wait(2500);
    return { open: app.examine.isOpen, title: document.querySelector('.vtt-stage .st-title')?.textContent };`);
  await P.page.screenshot({ path: `${outDir}/v5i-examine-weapon.png` });
  out.after = await pl(`app.examine.close(); await wait(500); return { programs: app.engine.renderer.info.programs.length, fps: app.engine._fps };`);
  // o mestre examina a bigorna (objeto de outro pacote de assets)
  out.gm = await gm(`await app.examine.entity(st.entity(${JSON.stringify(anvil)})); await wait(2500); return { open: app.examine.isOpen };`);
  await page.screenshot({ path: `${outDir}/v5i-examine-gm.png` });
  await gm(`app.examine.close(); return 1;`);

  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 20);
  const q = out.rotated?.q || [0, 0, 0, 1];
  out.pass = !!(out.open?.open && out.open.winHidden && Math.abs(q[3]) < 0.995 && out.rotated.dist < out.open.dist * 0.9 && !out.rotated.invWin
    && out.closed && !out.closed.open && !out.closed.layer && out.closed.winBack && out.closed.sig === out.before.sig && out.before.sig
    && out.itemBtn?.['Barril pequeno'] && out.itemBtn?.Espada && !out.itemBtn?.['Pedrinha sem forma'] && out.item?.open && out.weapon?.open && out.gm?.open && !out.errors.length);
  return out;
};
