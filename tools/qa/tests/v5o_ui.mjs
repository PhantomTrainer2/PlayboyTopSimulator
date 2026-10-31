// V5-O: interface do mestre — Ajustes → 🌡️ Temperatura (digita no campo real), roupas quentes, fontes de calor (raio
// da lareira de pedra pela tabela), clima da cena, janela do token (de onde vem o frio), configurar aparelho,
// alcance no chão (lareira numa sala com porta fechada), editor de item (roupa e resistência), catálogo e biblioteca,
// casa moderna gerada com ar-condicionado + controle na gaveta, aba 🔊 Sons com os ids. Prints.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, look, build, info } from './v5o_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  await joinAsGM(page, base);
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 20, weather: { type: 'snow', intensity: 0.5, wind: [0.5, 0] }, temperature: { mode: 'fixed', base: -10, day: 0 } }); return true;`);
  await sleep(2500);
  const id = await build(page, [
    { t: 'wall', name: 'W1', a: [0, 0], b: [6, 0] }, { t: 'wall', name: 'W2', a: [6, 0], b: [6, 5] }, { t: 'wall', name: 'W3', a: [0, 5], b: [0, 0] },
    { t: 'wall', name: 'W4', a: [0, 5], b: [2.55, 5] }, { t: 'wall', name: 'W5', a: [3.45, 5], b: [6, 5] },
    { t: 'door', name: 'Porta', a: [2.55, 5], b: [3.45, 5], state: 'closed' },
    { t: 'catalog', name: 'Lareira QA', prim: 'pack:fireplace', at: [3, 0, 0.6] },
    { t: 'catalog', name: 'Aquecedor QA', prim: 'pack:heater-panel', at: [9, 0, 2] },
    { t: 'catalog', name: 'Radiador QA', prim: 'pack:heater-oil', at: [10, 0, 2] },
    { t: 'catalog', name: 'Portátil QA', prim: 'pack:ac-portable', at: [11, 0, 2] },
    { t: 'catalog', name: 'Split QA', prim: 'pack:ac-split', at: [12.5, 0, 2] },
    { t: 'doll', name: 'Teo', noCoat: true, at: [3, 0, 3], extra: { needsOn: true } },
  ]);
  out.ids = id;
  const openSettings = await ev(page, `
    const app = window.vtt;
    const i = app.sideTabs.buttons.findIndex(b => b.title === 'Ajustes'); app.sideTabs.select(i); await new Promise(r => setTimeout(r, 400));
    const d = [...document.querySelectorAll('details.mod-settings')].find(x => x.querySelector('summary')?.textContent.includes('Temperatura'));
    if (!d) return null;
    d.open = true; d.scrollIntoView();
    const lab = [...d.querySelectorAll('label.form-row')].find(l => l.textContent.includes('Segundos reais'));
    lab.querySelector('input').value = '20'; lab.querySelector('input').dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 900));
    return { found: true, checks: d.querySelectorAll('input[type=checkbox]').length, tau: app.store.state.settings.temperature?.tau };`);
  await page.screenshot({ path: `${outDir}/o-ui-settings.png` });
  S.settings = { ...openSettings, ok: openSettings?.found && openSettings.checks >= 5 && openSettings.tau === 20 };
  // fontes de calor: raio da lareira de pedra 7 → 1,5 m pela tabela
  const src = await ev(page, `
    const app = window.vtt; app.temperature.sourcesDialog(); await new Promise(r => setTimeout(r, 500));
    const w = [...document.querySelectorAll('.window')].find(x => /Fontes de calor/.test(x.textContent));
    const row = [...w.querySelectorAll('.tp-rule')].find(r => r.textContent.includes('Lareira de pedra'));
    const inp = row.querySelectorAll('input')[1]; inp.value = '1.5'; inp.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 900));
    return app.store.state.settings.temperature?.sources?.fireplace || null;`);
  await page.screenshot({ path: `${outDir}/o-ui-sources.png` });
  await sleep(2500);
  const Iteo = await info(page, id.Teo);
  await ev(page, `await window.vtt.socket.request('temp.cfg', { changes: { sources: { fireplace: null } } }); return true;`);
  await sleep(500);
  const Iteo2 = await info(page, id.Teo);
  const fireOf = I => I.sources.filter(s => s.kind === 'fire').map(s => s.eff)[0] ?? 0;
  S.sources = { cfg: src, small: fireOf(Iteo), back: fireOf(Iteo2), inside: Iteo2.inside, ok: src?.radius === 1.5 && fireOf(Iteo) === 0 && fireOf(Iteo2) > 10 };
  // roupas quentes (janela)
  await ev(page, `document.querySelectorAll('.window .win-close, .window [title=Fechar]').forEach(b => b.click()); window.vtt.temperature.clothesDialog(); await new Promise(r => setTimeout(r, 500)); return true;`);
  await page.screenshot({ path: `${outDir}/o-ui-clothes.png` });
  S.clothes = { rows: await ev(page, `return document.querySelectorAll('.window .tp-rule:not(.head)').length;`) };
  S.clothes.ok = S.clothes.rows >= 15;
  // clima da cena
  await ev(page, `document.querySelectorAll('.window .win-close, .window [title=Fechar]').forEach(b => b.click()); window.vtt.temperature.sceneDialog(); await new Promise(r => setTimeout(r, 500)); return true;`);
  await page.screenshot({ path: `${outDir}/o-ui-scene.png` });
  S.scene = { text: await ev(page, `return [...document.querySelectorAll('.window')].find(x => /Clima da cena/.test(x.textContent))?.querySelector('.tp-now')?.textContent || '';`) };
  S.scene.ok = /-?\d+ °C/.test(S.scene.text);
  // janela do token
  await ev(page, `document.querySelectorAll('.window .win-close, .window [title=Fechar]').forEach(b => b.click()); window.vtt.temperature.tokenDialog('${id.Teo}'); await new Promise(r => setTimeout(r, 1500)); return true;`);
  await page.screenshot({ path: `${outDir}/o-ui-token.png` });
  S.token = { text: (await ev(page, `return [...document.querySelectorAll('.window')].find(x => /Temperatura — Teo/.test(x.textContent))?.innerText || '';`)).slice(0, 400) };
  S.token.ok = /Sentida/.test(S.token.text) && /Lareira/.test(S.token.text) && /dentro de casa|entre paredes/.test(S.token.text);
  // aparelho: configurar (mestre) e menu do botão direito
  await ev(page, `document.querySelectorAll('.window .win-close, .window [title=Fechar]').forEach(b => b.click()); window.vtt.temperature.deviceConfig('${id['Split QA']}'); await new Promise(r => setTimeout(r, 500)); return true;`);
  await page.screenshot({ path: `${outDir}/o-ui-device.png` });
  const menu = await ev(page, `const app = window.vtt; const items = []; for (const p of app.contextMenuProviders) { try { const r = p({ entity: app.store.entity('${id['Split QA']}') }); if (r) items.push(...r.filter(Boolean).map(x => x.label || '')); } catch { } }
    const t = []; for (const p of app.contextMenuProviders) { try { const r = p({ entity: app.store.entity('${id.Teo}') }); if (r) t.push(...r.filter(Boolean).map(x => x.label || '')); } catch { } }
    const f = []; for (const p of app.contextMenuProviders) { try { const r = p({ entity: app.store.entity('${id['Lareira QA']}') }); if (r) f.push(...r.filter(Boolean).map(x => x.label || '')); } catch { } }
    return { dev: items.filter(l => /ar-condicionado|Ajustar|Configurar/.test(l)), tok: t.filter(l => /Temperatura|roupas/.test(l)), fire: f.filter(l => /Fonte de calor/.test(l)), label: app.interactLabelProviders.map(p => { try { return p(app.store.entity('${id['Split QA']}')); } catch { return null; } }).filter(Boolean) };`);
  S.menu = { ...menu, ok: menu.dev.length >= 3 && menu.tok.length >= 1 && menu.fire.length === 1 && menu.label.some(l => /Ligar o ar-condicionado/.test(l)) };
  // alcance da lareira (porta fechada): só a sala — vista de cima
  await ev(page, `document.querySelectorAll('.window .win-close, .window [title=Fechar]').forEach(b => b.click()); await window.vtt.temperature.showRange(window.vtt.store.entity('${id['Lareira QA']}')); return true;`);
  await look(page, [3, 0, 3], { yaw: 0, dist: 2.5, height: 14, wait: 2200 });
  await page.screenshot({ path: `${outDir}/o-ui-range-fireplace.png` });
  await ev(page, `window.vtt.temperature.hideRange(); return true;`);
  // aparelhos de perto (ligados)
  await ev(page, `const st = window.vtt.store; for (const n of ['Aquecedor QA', 'Radiador QA', 'Portátil QA', 'Split QA']) await window.vtt.socket.request('temp.device', { sceneId: st.viewSceneId, id: ${JSON.stringify(id)}[n], on: true }); return true;`);
  await look(page, [10.7, 0.9, 2], { yaw: 0, dist: 4.2, height: 0.6, wait: 2500 });
  await page.screenshot({ path: `${outDir}/o-ui-devices.png` });
  // editor de item: roupa (generic) e resistência (sorvete)
  const ed = await ev(page, `
    const inv = window.vtt.inventory;
    const run = v => { const els = []; for (const fn of inv.editorExtras || []) { const x = fn(v, { row: () => null, isNew: true, redraw() {} }); if (x) els.push(...[].concat(x).filter(Boolean)); } return els.map(e => e.textContent).join(' | '); };
    return { coat: run({ kind: 'generic', name: 'Casaco de lã', data: {} }), ice: run({ kind: 'food', name: 'Sorvete de morango', data: {} }) };`);
  S.editor = { coat: ed.coat.slice(0, 200), ice: ed.ice.slice(0, 300), ok: /Roupa quente/.test(ed.coat) && /regra "Casaco/.test(ed.coat) && /Resistência ao calor/.test(ed.ice) && /\+8 °C por 6 min/.test(ed.ice) };
  // catálogo e biblioteca
  S.catalog = await ev(page, `const { listPrimitives } = await import('/js/engine/primitives.js'); const { entries, CATS } = await import('/js/items/library.js');
    const L = entries(); return { prims: listPrimitives().filter(d => d.category === 'Climatização').map(d => d.label), gel: L.filter(e => /Gelados/.test(e.cat)).length, quente: L.filter(e => /Quentes/.test(e.cat)).length, remote: L.some(e => e.item.kind === 'remote'), coats: L.filter(e => e.item.data?.warm).length, cats: CATS.map(c => c[0]).filter(c => /Gelados|Quentes/.test(c)) };`);
  S.catalog.ok = S.catalog.prims.length === 4 && S.catalog.gel >= 8 && S.catalog.quente >= 6 && S.catalog.remote && S.catalog.coats >= 10;
  // casa moderna gerada: ar-condicionado na parede + controle numa gaveta
  S.gen = await ev(page, `const G = await import('/js/engine/generators.js'); let ac = 0, rem = 0, linked = 0;
    for (let s = 0; s < 4; s++) { const h = G.generateHouse({ style: 'modern', material: 'concrete', width: 12, depth: 10, floors: 1, roof: 'flat', seed: 'o' + s, furnish: true, detail: 'full' });
      const acs = h.entities.filter(e => e.primitive === 'pack:ac-split'); ac += acs.length;
      for (const e of h.entities) for (const it of e.inventory?.items || []) if (it.kind === 'remote') { rem++; if (acs.some(a => it.data.deviceIds.includes(a.id))) linked++; } }
    return { ac, rem, linked };`);
  S.gen.ok = S.gen.ac >= 3 && S.gen.linked === S.gen.rem && S.gen.rem >= 1;
  // aba 🔊 Sons: categoria nova com os 7 sons
  S.sounds = await ev(page, `const { SOUND_DEFS } = await import('/js/sounds/catalog.js'); return { ids: SOUND_DEFS.filter(d => d.cat === 'aparelhos').map(d => d.id), previews: Object.keys(window.vtt.sfxPreviews || {}).filter(k => k.startsWith('aparelho.')).length };`);
  S.sounds.ok = S.sounds.ids.length === 7 && S.sounds.previews === 7;
  out.pass = Object.values(S).every(v => v.ok);
  out.errors = msgs.filter(m => /pageerror|\[error\]/.test(m)).slice(0, 12);
  return out;
};
