// V5 pacote E — pedidos 9 (menus/HUDs móveis, posição lembrada, "lugar padrão", escalas) e 43 (HUD de combate
// compacta, ajustável: modo completo, partes, tamanho, arrastar, editar barra).
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir; const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const bad = []; for (const pg of [page, P.page]) pg.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  // fichas D&D (mestre e jogadora) com token
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js'); const { createActorData } = await import('/js/ui/sheet.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const sys = st.system('dnd5e'); const base = createActorData(sys, 'personagem');
    const mk = async (name, owners, img) => (await app.socket.request('actor.create', { actor: { name, systemId: 'dnd5e', type: base.type, ownerIds: owners, visibility: 'all', data: { ...base.data, pv: { value: 23, max: 30 } }, effects: [{ id: 'fx1', conditionId: 'envenenado', label: 'Envenenado', icon: '🤢', rounds: 3 }] } })).id;
    const aGM = await mk('Kael, o Vigia', []), aP = await mk('Lira', [pid]);
    const r = await st.createEntities([createEntity('token', { name: 'Kael', actorId: aGM, position: [0, 0, 0], disposition: 'friendly' }), createEntity('token', { name: 'Lira', actorId: aP, position: [2, 0, 0], ownerIds: [pid], disposition: 'friendly' })]);
    await new Promise(r => setTimeout(r, 800));
    app.interaction.select([r.ids[0]]);
    await new Promise(r => setTimeout(r, 600));
    return { aGM, aP, ids: r.ids, slim: !!document.querySelector('.hud-box .chud'), bars: [...document.querySelectorAll('.hud-box .chud-bar')].map(b => b.textContent), chips: [...document.querySelectorAll('.hud-box .chud-chip')].map(b => b.textContent) };`)).r;
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${outDir}/v5e-hud-slim.png`, clip: { x: 0, y: 600, width: 800, height: 300 } });
  // editar a barra (clique → número → Enter) e roda do mouse
  out.editBar = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const bar = document.querySelector('.hud-box .chud-bar'); bar.click(); await new Promise(r => setTimeout(r, 50));
    const inp = bar.querySelector('input'); inp.value = 17; inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await new Promise(r => setTimeout(r, 700));
    const v1 = st.actor(${JSON.stringify(out.setup.aGM)}).data.pv.value;
    document.querySelector('.hud-box .chud-bar').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 700));
    return { v1, v2: st.actor(${JSON.stringify(out.setup.aGM)}).data.pv.value, text: document.querySelector('.hud-box .chud-bar').textContent };`)).r;
  // arrastar a HUD pela alça ✥ (mouse de verdade)
  const hudBefore = await page.evaluate(() => { const r = document.querySelector('.hud-box').getBoundingClientRect(); return [r.left, r.top]; });
  await page.hover('.hud-box');
  const grip = await page.evaluate(() => { const r = document.querySelector('.chud-grip').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await page.mouse.move(grip[0], grip[1]); await page.mouse.down(); await page.mouse.move(grip[0] + 120, grip[1] - 150, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(300);
  const hudAfter = await page.evaluate(() => { const r = document.querySelector('.hud-box').getBoundingClientRect(); return [r.left, r.top]; });
  out.hudDrag = { before: hudBefore, after: hudAfter, saved: (await mainEval(page, 'return window.vtt.settings.ui.off.hud;')).r };
  // modo completo + esconder partes
  out.full = (await mainEval(page, `
    const app = window.vtt;
    app.combatHud.setMode('full'); await new Promise(r => setTimeout(r, 500));
    const full = !!document.querySelector('.hud-box .hud.sheet-hud') && !document.querySelector('.hud-box .chud');
    app.settings.chud.full.attrs = false; app._updateHud(true); await new Promise(r => setTimeout(r, 300));
    const attrsHidden = getComputedStyle(document.querySelector('.hud-box .sh-attrboxes') || document.body).display === 'none';
    return { full, attrsHidden };`)).r;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/v5e-hud-full.png` });
  await mainEval(page, `const app = window.vtt; app.settings.chud.full.attrs = true; app.combatHud.setMode('slim'); app.settings.chud.size = 1.25; app._updateHud(true); return 1;`);
  // janelas: arrastar a ficha, fechar e abrir de novo na mesma posição; "lugar padrão"
  await mainEval(page, `window.vtt.openSheet(${JSON.stringify(out.setup.aGM)}); return 1;`);
  await page.waitForTimeout(600);
  const head = await page.evaluate(() => { const w = [...document.querySelectorAll('.window')].pop(); const r = w.querySelector('.win-head').getBoundingClientRect(); return { x: r.left + 60, y: r.top + 12, left: w.offsetLeft, top: w.offsetTop }; });
  await page.mouse.move(head.x, head.y); await page.mouse.down(); await page.mouse.move(head.x - 200, head.y + 90, { steps: 5 }); await page.mouse.up();
  out.win = (await mainEval(page, `
    const app = window.vtt; const { closeWindow } = await import('/js/ui/dom.js');
    const id = 'sheet-' + ${JSON.stringify(out.setup.aGM)};
    const w1 = document.querySelector('.window.sheet-win'); const p1 = [w1.offsetLeft, w1.offsetTop];
    closeWindow(id); await new Promise(r => setTimeout(r, 100)); app.openSheet(${JSON.stringify(out.setup.aGM)}); await new Promise(r => setTimeout(r, 300));
    const w2 = document.querySelector('.window.sheet-win'); const p2 = [w2.offsetLeft, w2.offsetTop];
    app.layout.resetPositions(); await new Promise(r => setTimeout(r, 100));
    const p3 = [w2.offsetLeft, w2.offsetTop];
    closeWindow(id);
    return { p1, p2, p3, mem: Object.keys(app.settings.ui.win).length, hudOff: app.settings.ui.off.hud || null };`)).r;
  out.win.start = [head.left, head.top];
  // escalas
  out.scale = (await mainEval(page, `
    const app = window.vtt;
    app.layout.setScale('scale', 1.3); app.layout.setScale('text', 1.25); app.layout.setScale('hud', 1.2);
    app.openSheet(${JSON.stringify(out.setup.aGM)}); await new Promise(r => setTimeout(r, 400));
    const w = document.querySelector('.window.sheet-win');
    const r = { winScale: getComputedStyle(w).scale, bodyZoom: getComputedStyle(w.querySelector('.win-body')).zoom, tabsZoom: getComputedStyle(document.querySelector('.sidebar .tabs-body')).zoom, hudScale: getComputedStyle(document.querySelector('.hud-box')).scale };
    return r;`)).r;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/v5e-ui-scaled.png` });
  // organizar a tela: quadros sobre as HUDs; arrasta o da barra de ferramentas
  out.edit = (await mainEval(page, `
    const app = window.vtt; const { closeWindow } = await import('/js/ui/dom.js'); closeWindow('sheet-' + ${JSON.stringify(out.setup.aGM)});
    app.layout.startEdit(); await new Promise(r => setTimeout(r, 300));
    return [...document.querySelectorAll('.ul-box')].map(b => b.title);`)).r;
  const tb = await page.evaluate(() => { const b = [...document.querySelectorAll('.ul-box')].find(x => x.title === 'Barra de ferramentas'); const r = b.getBoundingClientRect(); return [r.left + 15, r.top + 40]; });
  await page.mouse.move(tb[0], tb[1]); await page.mouse.down(); await page.mouse.move(tb[0] + 300, tb[1] + 60, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/v5e-ui-organize.png` });
  out.edit2 = (await mainEval(page, `const app = window.vtt; const o = app.settings.ui.off.toolbar; app.layout.stopEdit(); const t = document.querySelector('.toolbar').getBoundingClientRect(); return { off: o, toolbarLeft: t.left, saved: JSON.parse(localStorage.getItem('vtt:settings')).ui.off.toolbar };`)).r;
  // jogadora: HUD compacta da ficha dela, Ajustes → Interface presente
  out.player = (await mainEval(P.page, `
    const app = window.vtt; await new Promise(r => setTimeout(r, 500));
    const tok = Object.values(app.store.scene.entities).find(e => e.name === 'Lira'); app.interaction.select([tok.id]); await new Promise(r => setTimeout(r, 500));
    const i = app.sideTabs.buttons.findIndex(b => b.title === 'Ajustes'); app.sideTabs.select(i); await new Promise(r => setTimeout(r, 300));
    return { slim: !!document.querySelector('.hud-box .chud'), name: document.querySelector('.hud-box .chud-name')?.textContent, layoutSection: [...document.querySelectorAll('details.mod-settings summary')].some(s => s.textContent.includes('Interface')), permsSection: [...document.querySelectorAll('details.mod-settings summary')].some(s => s.textContent.includes('Ferramentas e abas')) };`)).r;
  await P.page.screenshot({ path: `${outDir}/v5e-hud-player.png` });
  await mainEval(page, `const app = window.vtt; app.layout.resetSizes(); app.layout.resetPositions(); app.settings.chud.size = 1; app._updateHud(true); return 1;`);
  await P.ctx.close();
  out.http = bad;
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  const near = (a, b, d = 3) => Math.abs(a[0] - b[0]) <= d && Math.abs(a[1] - b[1]) <= d;
  out.checks = {
    hud_compacta: out.setup.slim && out.setup.bars.length > 0,
    editar_barra: out.editBar.v1 === 17 && out.editBar.v2 === 18,
    arrastar_hud: Math.abs(out.hudDrag.after[0] - out.hudDrag.before[0] - 120) < 6 && !!out.hudDrag.saved,
    completa: out.full.full && out.full.attrsHidden,
    janela_lembrada: !near(out.win.p1, out.win.start, 20) && near(out.win.p1, out.win.p2) && near(out.win.p3, out.win.start) && out.win.hudOff === null,
    escalas: out.scale.winScale === '1.3' && out.scale.bodyZoom === '1.25' && out.scale.tabsZoom === '1.25',
    organizar: out.edit.includes('HUD de combate') && out.edit.includes('Barra de ferramentas') && Math.abs(out.edit2.off?.[0] - 300) < 6 && !!out.edit2.saved,
    jogadora: out.player.slim && out.player.layoutSection && !out.player.permsSection,
    sem_erros: out.errors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
