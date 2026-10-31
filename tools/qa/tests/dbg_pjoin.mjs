// Diagnóstico: jogadora entrando numa mesa com vila gerada — o que acontece com .scene-canvas.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    return 1;`, 120000);
  const tabT = {};
  if (process.env.TABS) {
    const n = await page.evaluate(() => document.querySelectorAll('.sidebar .tab-btn, .sidebar .tabs button, .sidebar [role=tab]').length);
    for (let i = 0; i < n; i++) {
      const t0 = Date.now();
      const label = await page.evaluate(i => { const b = [...document.querySelectorAll('.sidebar .tab-btn, .sidebar .tabs button, .sidebar [role=tab]')][i]; b?.click(); return b?.title || b?.textContent?.trim(); }, i);
      await page.waitForTimeout(300);
      // quanto o quadro do mestre demora logo depois de abrir a aba
      const ms = await page.evaluate(() => new Promise(r => { const t = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => r(Math.round(performance.now() - t)))); }));
      tabT[label] = ms;
    }
  }
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const pp = await ctx.newPage();
  const plog = [];
  pp.on('console', m => plog.push(`[${m.type()}] ${m.text()}`.slice(0, 300)));
  pp.on('pageerror', e => plog.push(`[pageerror] ${e.message} ${(e.stack || '').split('\n').slice(0, 3).join(' | ')}`));
  await pp.goto(base + '/?room=' + roomId, { waitUntil: 'domcontentloaded' });
  await pp.waitForSelector('.join-form');
  await pp.fill('.join-form input[type=text]', 'Jogadora');
  await pp.click('.join-form button[type=submit]');
  const t0 = Date.now(); let visAt = null;
  for (let i = 0; i < 120 && visAt == null; i++) { await pp.waitForTimeout(1000); if (await pp.evaluate(() => { const c = document.querySelector('.scene-canvas'); const r = c?.getBoundingClientRect(); return !!(r && r.width > 0 && getComputedStyle(c).visibility !== 'hidden'); })) visAt = Date.now() - t0; }
  const st = await pp.evaluate(() => {
    const c = document.querySelector('.scene-canvas');
    const r = c?.getBoundingClientRect();
    const cs = c && getComputedStyle(c);
    const chain = [];
    for (let x = c; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); chain.push(`${x.tagName}.${x.className}|d=${s.display}|v=${s.visibility}|o=${s.opacity}`); }
    return { exists: !!c, rect: r && [r.x, r.y, r.width, r.height], display: cs?.display, visibility: cs?.visibility, chain, canvases: [...document.querySelectorAll('canvas')].map(k => k.className + ' ' + k.width + 'x' + k.height) };
  });
  await pp.screenshot({ path: `${outDir}/dbg_pjoin.png` });
  await ctx.close();
  return { visAt, tabT, st, plog: plog.filter(l => !/\[debug\]/.test(l)).slice(0, 40) };
};
