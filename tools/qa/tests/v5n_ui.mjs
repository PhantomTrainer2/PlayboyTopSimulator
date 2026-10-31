// V5-N: interface do mestre — Ajustes → 🍖 Necessidades (clique real em "+4 h" passa o tempo e a fome sobe),
// editor dos estados da mesa (muda o alívio do quente no resfriado), menu do botão direito no token, editor de item
// com a nutrição, e a seção na janela "Condições…". Prints.
import { mainEval, joinAsGM } from '../lib.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function ev(page, code, timeout = 60000) { const r = await mainEval(page, code, timeout); if (!r.ok) throw new Error(r.e); return r.r; }

export default async ({ page, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  await joinAsGM(page, base);
  const id = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntity(createEntity('token', { name: 'Teo', position: [0, 0, 0], needsOn: true }));
    await new Promise(r => setTimeout(r, 1800));
    return Object.values(st.scene.entities).find(e => e.name === 'Teo').id;
  `);
  const h0 = await ev(page, `return window.vtt.store.entity('${id}').needs;`);
  // Ajustes → seção → "+4 h"
  const click = await ev(page, `
    const app = window.vtt;
    const i = app.sideTabs.buttons.findIndex(b => b.title === 'Ajustes'); app.sideTabs.select(i); await new Promise(r => setTimeout(r, 400));
    const d = [...document.querySelectorAll('details.mod-settings')].find(x => x.querySelector('summary')?.textContent.includes('Necessidades'));
    if (!d) return null;
    d.open = true; d.scrollIntoView();
    const b = [...d.querySelectorAll('button')].find(x => x.textContent.trim() === '+4 h');
    b.click();
    await new Promise(r => setTimeout(r, 1800));
    return { found: true, rows: d.querySelectorAll('.nd-row').length };
  `);
  await page.screenshot({ path: `${outDir}/n-ui-settings.png` });
  const h1 = await ev(page, `return window.vtt.store.entity('${id}').needs;`);
  S.settings = { click, before: h0, after: h1, ok: !!click?.found && click.rows >= 4 && h1.hunger > h0.hunger + 10 };
  // editor dos estados da mesa: resfriado → quentes baixam 0,5
  const ed = await ev(page, `
    const app = window.vtt; app.needs.states(); await new Promise(r => setTimeout(r, 400));
    const w = [...document.querySelectorAll('.window')].find(x => /Estados da mesa/.test(x.textContent));
    const det = [...w.querySelectorAll('details.nd-sd')].find(x => x.querySelector('summary').textContent.includes('Resfriado'));
    det.open = true;
    const lab = [...det.querySelectorAll('label')].find(l => l.textContent.includes('Quentes baixam'));
    const inp = lab.querySelector('input'); inp.value = '0.5'; inp.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 700));
    return { cfg: app.store.state.settings.needs?.states?.resfriado || null, summary: [...document.querySelectorAll('.window details.nd-sd summary')].find(s => s.textContent.includes('Resfriado'))?.textContent };
  `);
  await page.screenshot({ path: `${outDir}/n-ui-states-editor.png` });
  S.statesEditor = { ...ed, ok: ed.cfg?.cureHot === 0.5 && /ajustado/.test(ed.summary || '') };
  // menu do botão direito (mestre) no token
  const menu = await ev(page, `
    const app = window.vtt; document.querySelectorAll('.window .win-close, .window [title=Fechar]').forEach(b => b.click());
    const items = []; for (const p of app.contextMenuProviders) { try { const r = p({ entity: app.store.entity('${id}') }); if (r) items.push(...r.filter(Boolean).map(x => x.label || x.header || '')); } catch { } }
    return items.filter(l => /Necessidades|estado|Dormir|Descansar/i.test(l));
  `);
  S.menu = { items: menu, ok: menu.some(l => /Necessidades e estados/.test(l)) && menu.some(l => /Aplicar estado/.test(l)) };
  // editor de item: campos de nutrição
  const item = await ev(page, `
    const app = window.vtt, inv = app.inventory;
    const v = { kind: 'drink', name: 'Café quente', data: {} };
    const els = []; for (const fn of inv.editorExtras || []) { const x = fn(v, { row: () => null, isNew: true, redraw() {} }); if (x) els.push(...[].concat(x).filter(Boolean)); }
    const txt = els.map(e => e.textContent).join(' ');
    return { text: txt.slice(0, 200), inputs: els.reduce((n, e) => n + e.querySelectorAll('input,select').length, 0) };
  `);
  S.itemEditor = { ...item, ok: /Nutrição/.test(item.text) && /quente/.test(item.text) && item.inputs >= 5 };
  // "Condições…" do token: estados do mestre lá dentro
  await ev(page, `window.vtt.conditionsDialog('${id}'); return true;`);
  await sleep(500);
  const cond = await ev(page, `const w = [...document.querySelectorAll('.window')].find(x => /Condições/.test(x.textContent)); const b = [...w.querySelectorAll('.nd-state')].find(x => x.textContent.includes('Tonto')); b.click(); await new Promise(r => setTimeout(r, 900)); return { tonto: !!window.vtt.store.entity('${id}').states?.tonto, on: w.querySelectorAll('.nd-state.on').length };`);
  await page.screenshot({ path: `${outDir}/n-ui-conditions.png` });
  S.conditions = { ...cond, ok: cond.tonto && cond.on === 1 };
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.pass = Object.values(S).every(x => x?.ok !== false) && !out.pageErrors.length;
  return out;
};
