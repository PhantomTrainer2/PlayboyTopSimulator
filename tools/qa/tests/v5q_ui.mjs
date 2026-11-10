// V5-Q1: interface do mestre — Ajustes → 🚽 Banheiro e higiene (digita no campo real), tamanho dos itens por tipo,
// janela do token (sliders das barras, sexo da animação) pelo menu do botão direito, painel do vaso do mestre
// (slider de entupimento), editor de item (tamanho / máscara / desentupidor), slider de quanto a comida enche a
// bexiga/intestino no editor de nutrição, biblioteca (máscara, desentupidor), aba 🔊 Sons (categoria banheiro). Prints.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, look, bathScene, bars, tryReq } from './v5q_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  await joinAsGM(page, base);
  const id = await bathScene(page, { door: 'open', tokens: [{ name: 'Teo', sex: 'm', at: [2, 0, 1.6] }] });
  out.ids = id;
  await sleep(1500);
  // ---------------------------------------------------------------- Ajustes
  const st1 = await ev(page, `
    const app = window.vtt;
    const i = app.sideTabs.buttons.findIndex(b => b.title === 'Ajustes'); app.sideTabs.select(i); await new Promise(r => setTimeout(r, 400));
    const d = [...document.querySelectorAll('details.mod-settings')].find(x => x.querySelector('summary')?.textContent.includes('Banheiro'));
    if (!d) return null;
    d.open = true; d.scrollIntoView();
    const lab = [...d.querySelectorAll('label.form-row')].find(l => l.textContent.includes('Chance de acidente'));
    lab.querySelector('input').value = '35'; lab.querySelector('input').dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 900));
    return { found: true, checks: d.querySelectorAll('input[type=checkbox]').length, nums: d.querySelectorAll('input[type=number]').length, acc: app.store.state.settings.bath?.accChance };`);
  await page.screenshot({ path: `${outDir}/q-ui-settings.png` });
  S.settings = { ...st1, ok: st1?.found && st1.checks >= 9 && st1.nums >= 20 && st1.acc === 35 };
  // tamanhos por tipo
  const sz = await ev(page, `
    const app = window.vtt; app.bathroom.sizesDialog(); await new Promise(r => setTimeout(r, 400));
    const w = [...document.querySelectorAll('.window')].find(x => /Tamanho dos itens/.test(x.textContent));
    const row = [...w.querySelectorAll('label.form-row')].find(r => r.textContent.startsWith('Livro'));
    const inp = row.querySelector('input'); inp.value = '1.1'; inp.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 800));
    return { rows: w.querySelectorAll('label.form-row').length, book: app.store.state.settings.bath?.sizes?.book };`);
  await page.screenshot({ path: `${outDir}/q-ui-sizes.png` });
  S.sizes = { ...sz, ok: sz.rows >= 20 && sz.book === 1.1 };
  await ev(page, `document.querySelectorAll('.window .win-close, .window [title=Fechar]').forEach(b => b.click()); return true;`);

  // ---------------------------------------------------------------- menu do botão direito no token → janela do mestre (clique real)
  await look(page, [2, -0.6, 1.6], { yaw: 0, dist: 0.5, height: 6, wait: 1500 });
  const scr = await ev(page, `const THREE = await import('three'); const v = new THREE.Vector3(2, 0.9, 1.6).project(window.vtt.engine.camera); const r = window.vtt.engine.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];`);
  await page.mouse.click(scr[0], scr[1], { button: 'right' });
  await sleep(600);
  // V7 (43): o menu do token vem em grupos — abre o grupo que tem o item (clique real no grupo)
  const grp = await ev(page, `const b = [...document.querySelectorAll('.ctx-menu .ctx-sub .ctx-item')].find(x => /Banheiro e higiene/.test(x.textContent)); const g = b?.closest('.ctx-sub')?.previousElementSibling; return g && b.closest('.ctx-sub').hidden ? g.querySelector('.ctx-glabel')?.textContent : null;`);
  if (grp) { await page.locator('.ctx-menu .ctx-group', { hasText: grp }).first().click(); await sleep(300); }
  const menu = await page.locator('.ctx-menu').first().innerText().catch(() => '');
  let opened = false;
  try { await page.locator('.ctx-menu >> text=Banheiro e higiene').first().click({ timeout: 3000 }); opened = true; } catch { await ev(page, `window.vtt.bathroom.tokenDialog(['${id.Teo}']); return true;`); }
  await page.waitForSelector('.bath-dlg', { timeout: 6000 });
  // slider da bexiga → 72 e sexo feminino
  await ev(page, `const w = [...document.querySelectorAll('.window')].find(x => /Banheiro e higiene —/.test(x.textContent));
    const r = [...w.querySelectorAll('.nd-row')].find(x => x.textContent.includes('Bexiga')).querySelector('input[type=range]'); r.value = '72'; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change'));
    const sel = w.querySelector('select'); sel.value = 'f'; sel.dispatchEvent(new Event('change')); return true;`);
  await sleep(1500);
  await page.screenshot({ path: `${outDir}/q-ui-token.png` });
  const tb = (await bars(page, { Teo: id.Teo })).Teo;
  const sex = await ev(page, `return window.vtt.store.entity('${id.Teo}').bath?.sex || null;`);
  S.token = { menu: menu.slice(0, 300), opened, bladder: tb.bladder, sex, ok: /Banheiro e higiene/.test(menu) && opened && tb.bladder === 72 && sex === 'f' };
  await ev(page, `document.querySelectorAll('.window .win-close, .window [title=Fechar]').forEach(b => b.click()); return true;`);

  // ---------------------------------------------------------------- painel do vaso (mestre): slider de entupimento
  await ev(page, `window.vtt.bathroom.toiletPanel('${id.toilet}'); return true;`);
  await page.waitForSelector('.bath-dlg', { timeout: 6000 });
  await ev(page, `const w = [...document.querySelectorAll('.window')].find(x => x.querySelector('.bath-status'));
    const r = [...w.querySelectorAll('label.bath-row')].find(x => x.textContent.includes('Definir')).querySelector('input'); r.value = '100'; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); return true;`);
  await sleep(1200);
  await page.screenshot({ path: `${outDir}/q-ui-toilet-gm.png` });
  const clog = await ev(page, `return window.vtt.store.entity('${id.toilet}').bath?.clog ?? null;`);
  const status = await ev(page, `return document.querySelector('.bath-status')?.textContent || '';`);
  S.toiletGM = { clog, status, ok: clog === 1 && /ENTUPIDO/.test(status) };
  await ev(page, `document.querySelectorAll('.window .win-close, .window [title=Fechar]').forEach(b => b.click()); return true;`);

  // ---------------------------------------------------------------- editor de item: tamanho, máscara, desentupidor; nutrição (bexiga/intestino)
  const ed = await ev(page, `
    const app = window.vtt, inv = app.inventory;
    const v1 = { kind: 'generic', name: 'Panela', data: {} };
    const x1 = inv.editorExtras.map(fn => { try { return fn(v1, {}); } catch (e) { return null; } }).filter(Boolean).flat();
    const box = document.createElement('div'); x1.forEach(n => box.append(n));
    const rng = [...box.querySelectorAll('label.form-row')].find(l => l.textContent.includes('Tamanho'))?.querySelector('input[type=range]');
    rng.value = '140'; rng.dispatchEvent(new Event('input'));
    const sel = [...box.querySelectorAll('label.form-row')].find(l => l.textContent.includes('Máscara'))?.querySelector('select');
    sel.value = '1'; sel.dispatchEvent(new Event('change'));
    const v2 = { kind: 'drink', name: 'Cerveja', data: {} };
    const x2 = inv.editorExtras.map(fn => { try { return fn(v2, {}); } catch (e) { return null; } }).filter(Boolean).flat();
    const box2 = document.createElement('div'); x2.forEach(n => box2.append(n));
    const fr = [...box2.querySelectorAll('label.form-row')].find(l => l.textContent.includes('Enche a bexiga'))?.querySelector('input[type=range]');
    fr.value = '45'; fr.dispatchEvent(new Event('input'));
    const { itemNutrition } = await import('/js/needs/nutrition.js');
    const { itemSize, maskPower } = await import('/js/bathroom/model.js');
    return { size: v1.data.size, sz: itemSize(v1), mask: maskPower(v1), nutri: v2.data.nutri, bl: itemNutrition(v2).bladder, defBl: itemNutrition({ kind: 'drink', name: 'Cerveja' }).bladder };`);
  S.editor = { ...ed, ok: ed.size === 1.4 && ed.sz === 1.4 && ed.mask === 1 && ed.bl === 45 && ed.defBl > 0 && ed.defBl !== 45 };
  // biblioteca e sons
  const lib = await ev(page, `const { entries } = await import('/js/items/library.js'); const e = entries({}); return e.filter(x => /plunger|mask|toilet-paper/.test(x.id)).map(x => x.item.name);`);
  const snd = await ev(page, `const { SOUND_DEFS } = await import('/js/sounds/catalog.js'); return SOUND_DEFS.filter(d => d.cat === 'banheiro').map(d => d.id);`);
  S.library = { lib, snd, ok: lib.length >= 5 && snd.length === 8 };
  // prévia de um som (sem erro)
  S.preview = { ok: await ev(page, `try { window.vtt.audio.unlock?.(); window.vtt.sfxPreviews['banheiro.descarga'](false); window.vtt.sfxPreviews['banheiro.chuveiro'](false); return true; } catch (e) { return String(e); }`) === true };
  await sleep(1500);
  out.pass = Object.values(S).every(s => s.ok !== false);
  out.fails = Object.entries(S).filter(([, s]) => s.ok === false).map(([k]) => k);
  return out;
};
