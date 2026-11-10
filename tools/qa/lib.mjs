// Ajudantes dos testes. O patchright roda page.evaluate num "mundo isolado": para alcançar window.vtt,
// mainEval injeta um <script> na página e devolve { ok, r } ou { ok: false, e }.
export async function mainEval(page, code, timeout = 30000) {
  await page.evaluate((code) => {
    document.body.dataset.qa = '';
    const s = document.createElement('script');
    s.textContent = `(async()=>{ try { const r = await (async()=>{${code}})(); document.body.dataset.qa = JSON.stringify({ok:true, r: r === undefined ? null : r}); } catch(e) { document.body.dataset.qa = JSON.stringify({ok:false, e: String(e && e.stack || e)}); } })()`;
    document.head.appendChild(s);
    s.remove();
  }, code);
  await page.waitForFunction(() => document.body.dataset.qa !== '', undefined, { timeout });
  return JSON.parse(await page.evaluate(() => document.body.dataset.qa));
}

/** Cria uma mesa (senha do mestre gm123) e entra como mestre. Devolve o id da mesa. */
export async function joinAsGM(page, base, name = 'Mestre QA') {
  const r = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Teste QA', gmPassword: 'gm123', system: 'ordem-paranormal' }) });
  const { id } = await r.json();
  await page.goto(base + '/?room=' + id, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.join-form', { timeout: 15000 });
  await page.fill('.join-form input[type=text]', name);
  await page.check('.join-form input[type=checkbox]');
  await page.fill('.join-form input[type=password]:visible', 'gm123');
  await page.click('.join-form button[type=submit]');
  await page.waitForSelector('.scene-canvas', { timeout: 60000 });
  await page.waitForTimeout(2500);
  return id;
}

/** Entra numa mesa como jogador em outro contexto do navegador. init = função rodada antes da página. */
export async function joinAsPlayer(browser, base, roomId, name = 'Jogadora', msgs = [], init = null) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  if (init) await ctx.addInitScript(init);
  const pp = await ctx.newPage();
  pp.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); }); // V6 (9): proteção da aba
  pp.on('pageerror', e => msgs.push(`[P pageerror] ${e.message}`));
  pp.on('console', m => { if (m.type() === 'error') msgs.push(`[P error] ${m.text().slice(0, 300)}`); });
  await pp.goto(base + '/?room=' + roomId, { waitUntil: 'domcontentloaded' });
  await pp.waitForSelector('.join-form');
  await pp.fill('.join-form input[type=text]', name);
  await pp.click('.join-form button[type=submit]');
  // mesa com mapa grande demora para carregar sem GPU
  try { await pp.waitForSelector('.scene-canvas', { timeout: 60000 }); }
  catch (e) { await pp.screenshot({ path: (globalThis.__outDir || '.') + '/join-fail.png' }); throw e; }
  await pp.waitForTimeout(1500);
  return { ctx, page: pp };
}
