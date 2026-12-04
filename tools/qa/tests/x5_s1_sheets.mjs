// V8 S1 — 1.1a/1.1b: fichas legíveis em TODOS os sistemas e paletas (contraste medido com getComputedStyle, compondo
// fundos/opacidades pelos ancestrais), editor de cores (presets, restaurar, persistência) e cor das barras.
// Prints: x5s1-<sistema>-<paleta>.png (D&D e CoC: padrão + 2 presets).
import { mainEval, joinAsGM } from '../lib.mjs';

const MEASURE = `
const toRGBA = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d', { willReadFrequently: true });
  return col => { x.clearRect(0, 0, 1, 1); x.fillStyle = '#000'; x.fillStyle = col; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; }; })();
const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const over = (fg, bg) => [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
function bgOf(el) { // fundo efetivo: compõe do ancestral mais alto para o elemento
  const chain = []; for (let e = el; e; e = e.parentElement) chain.push(e);
  let base = [14, 15, 19]; // fundo do app
  for (const e of chain.reverse()) { const c = toRGBA(getComputedStyle(e).backgroundColor); if (c[3] > 0) base = over(c, base); }
  return base;
}
function opacityOf(el) { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; }
const root = document.querySelector('.sheet-win .sheet');
const bad = [], all = [];
let min = 21;
const els = [...root.querySelectorAll('*')];
for (const el of els) {
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') continue;
  const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
  let text = '';
  const isField = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
  if (isField) { if (el.type === 'checkbox' || el.type === 'range' || el.type === 'color') continue; text = el.tagName === 'SELECT' ? el.selectedOptions[0]?.textContent || '' : el.value || ''; if (!text && el.placeholder) text = '(ph)' + el.placeholder; }
  else text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
  if (!/[\\p{L}\\p{N}]/u.test(text)) continue;
  const fg0 = toRGBA(cs.color); const op = opacityOf(el);
  const bg = bgOf(el);
  const fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * op], bg);
  const c = ratio(fg, bg);
  const ph = text.startsWith('(ph)');
  all.push(c); if (!ph) min = Math.min(min, c);
  if (c < (ph ? 3 : 4.5)) bad.push({ c: +c.toFixed(2), cls: (el.className || el.tagName).toString().slice(0, 40), t: text.slice(0, 24) });
}
return { n: all.length, min: +min.toFixed(2), bad: bad.slice(0, 8), nbad: bad.length };`;

export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId, res: {} };
  const SYS = [['dnd5e', 'personagem'], ['coc7', 'investigador'], ['tormenta20', 'personagem'], ['ordem-paranormal', 'agente'], ['generic', 'personagem']];
  const ids = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createActorData } = await import('/js/ui/sheet.js'); const out = {};
    for (const [sid, type] of ${JSON.stringify(SYS)}) {
      const sys = st.system(sid); if (!sys) { out[sid] = null; continue; }
      const base = createActorData(sys, type);
      const r = await app.socket.request('actor.create', { actor: { name: 'Teste ' + sid, systemId: sid, type: base.type, data: base.data, visibility: 'owners' } });
      out[sid] = r.id;
    }
    await new Promise(r => setTimeout(r, 600));
    return out;`)).r;
  out.ids = ids;
  const PALS = ['default', 'parchment', 'grimoire', 'obsidian', 'neon', 'contrast'];
  const SHOT = { dnd5e: ['default', 'parchment', 'neon'], coc7: ['default', 'parchment', 'neon'] };
  for (const [sid] of SYS) {
    if (!ids[sid]) { out.res[sid] = 'sistema ausente'; continue; }
    await mainEval(page, `const app = window.vtt; app.openSheet(${JSON.stringify(ids[sid])}); await new Promise(r => setTimeout(r, 700));`);
    out.res[sid] = {};
    for (const p of PALS) {
      await mainEval(page, `const T = await import('/js/ui/sheetTheme.js'); const P = T.PRESETS.find(x => x.id === ${JSON.stringify(p)}); T.setPalette(${p === 'default' ? 'null' : '{ preset: P.id, colors: P.colors }'}); await new Promise(r => setTimeout(r, 250));`);
      // percorre as abas da ficha para medir tudo (cada aba é um painel que só existe/aparece ao abrir)
      const tabCount = (await mainEval(page, `return document.querySelectorAll('.sheet-win .sh-tab').length;`)).r || 0;
      let worst = { min: 21, nbad: 0, bad: [], n: 0 };
      for (let i = 0; i < Math.max(1, tabCount); i++) {
        if (tabCount) await mainEval(page, `document.querySelectorAll('.sheet-win .sh-tab')[${i}].click(); await new Promise(r => setTimeout(r, 120));`);
        const m = (await mainEval(page, MEASURE)).r;
        worst.n += m.n; worst.nbad += m.nbad; worst.min = Math.min(worst.min, m.min); worst.bad.push(...m.bad);
      }
      worst.bad = worst.bad.slice(0, 6);
      out.res[sid][p] = worst;
      if (SHOT[sid]?.includes(p)) { await mainEval(page, `document.querySelector('.sheet-win .sh-tab')?.click();`); await page.locator('.sheet-win').first().screenshot({ path: `${outDir}/x5s1-${sid}-${p}.png` }); }
    }
    await mainEval(page, `const m = await import('/js/ui/dom.js'); m.closeWindow('sheet-' + ${JSON.stringify(ids[sid])});`);
  }
  await mainEval(page, `(await import('/js/ui/sheetTheme.js')).setPalette(null);`);

  // HUD de combate compacta: barras na cor da paleta, texto/fundo da HUD intactos (print com 3 paletas)
  out.hud = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js'); const T = await import('/js/ui/sheetTheme.js'); const wait = ms => new Promise(r => setTimeout(r, ms));
    const r = await st.createEntities([createEntity('token', { name: 'Teste HUD', actorId: ${JSON.stringify(ids.dnd5e)}, position: [0, 0, 0] })]); await wait(800);
    app.interaction.select([r.ids[0]]); app._updateHud?.(true); await wait(600);
    const out = {};
    for (const p of ['default', 'parchment', 'neon']) {
      const P = T.PRESETS.find(x => x.id === p); T.setPalette(p === 'default' ? null : { preset: P.id, colors: P.colors }); await wait(250);
      const bar = document.querySelector('.chud-bar'); out[p] = { hasHud: !!document.querySelector('.chud'), bar: bar ? getComputedStyle(bar).getPropertyValue('--c').trim() : null };
    }
    T.setPalette(null);
    return out;`)).r;
  for (const p of ['default', 'parchment', 'neon']) {
    await mainEval(page, `const T = await import('/js/ui/sheetTheme.js'); const P = T.PRESETS.find(x => x.id === ${JSON.stringify(p)}); T.setPalette(${p === 'default' ? 'null' : '{ preset: P.id, colors: P.colors }'}); await new Promise(r => setTimeout(r, 300));`);
    await page.screenshot({ path: `${outDir}/x5s1-hud-${p}.png`, clip: { x: 0, y: 560, width: 700, height: 340 } });
  }
  await mainEval(page, `(await import('/js/ui/sheetTheme.js')).setPalette(null);`);

  // editor de cores: presets, cor livre, restaurar, persistência e cor das barras
  out.editor = (await mainEval(page, `
    const T = await import('/js/ui/sheetTheme.js'); const app = window.vtt; const wait = ms => new Promise(r => setTimeout(r, ms));
    app.openSheet(${JSON.stringify(ids.dnd5e)}); await wait(600);
    T.openPaletteEditor(app); await wait(300);
    const win = document.querySelector('.sheet-pal'); const r = { open: !!win, presets: [...document.querySelectorAll('.sheet-pal-preset')].map(b => b.title), fields: document.querySelectorAll('.sheet-pal-field input[type=color]').length };
    [...document.querySelectorAll('.sheet-pal-preset')].find(b => b.title === 'Cyberpunk Neon').click(); await wait(300);
    const sheet = document.querySelector('.sheet-win .sheet');
    r.neonClass = sheet.classList.contains('sh-custom'); r.neonBg = getComputedStyle(sheet).backgroundColor;
    const bar = sheet.querySelector('.sh-resource'); r.barColor = bar ? getComputedStyle(bar).getPropertyValue('--res-color').trim() : null; r.barLabel = bar?.querySelector('.sh-res-label')?.textContent;
    const ls = JSON.parse(localStorage.getItem('vtt:sheetPalette') || 'null'); r.saved = ls?.preset;
    // cor livre: muda o fundo
    const inp = document.querySelector('.sheet-pal-field input[type=color]'); inp.value = '#223344'; inp.dispatchEvent(new Event('input', { bubbles: true })); await wait(200);
    r.customBg = getComputedStyle(sheet).backgroundColor; r.savedCustom = JSON.parse(localStorage.getItem('vtt:sheetPalette') || 'null')?.preset;
    [...document.querySelectorAll('.sheet-pal button')].find(b => /Restaurar Padr/.test(b.textContent)).click(); await wait(250);
    r.afterReset = { cls: sheet.classList.contains('sh-custom'), bg: getComputedStyle(sheet).backgroundColor, ls: localStorage.getItem('vtt:sheetPalette') };
    return r;`)).r;
  await page.screenshot({ path: `${outDir}/x5s1-editor.png` });
  out.errors = msgs.filter(m => !/favicon|WebGL|GPU|net::ERR/i.test(m)).slice(0, 5);
  const resOk = Object.values(out.res).every(s => typeof s === 'string' || Object.values(s).every(m => m.nbad === 0 && m.n > 10));
  const e = out.editor;
  out.checks = {
    contraste_todas_as_fichas: resOk,
    editor_presets: e.open && e.presets.length === 6 && e.fields === 9,
    preset_aplica: e.neonClass && e.saved === 'neon' && /^rgb\(10, 10, 22\)$/.test(e.neonBg),
    barra_usa_paleta: !!e.barColor && /ff2b6a|ff2b6a/i.test(e.barColor.replace(/\s/g, '')) || /255, ?43, ?106/.test(String(e.barColor)),
    cor_livre: /rgb\(34, 51, 68\)/.test(e.customBg) && e.savedCustom === 'custom',
    restaurar: !e.afterReset.cls && e.afterReset.ls === null,
    hud_barras_da_paleta: !!out.hud.neon?.hasHud && /ff2b6a/i.test(out.hud.neon.bar) && /b3261e/i.test(out.hud.parchment.bar),
    sem_erros: out.errors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
