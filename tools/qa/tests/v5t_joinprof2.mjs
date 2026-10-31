// V5 T1 (diagnóstico, cópia de joinprof.mjs): de onde vem o onFirstUse (pilha) na entrada da jogadora.
// Perfil de CPU da entrada de uma jogadora numa mesa com vila gerada (CDP Profiler): tempo até o canvas aparecer e
// as funções/arquivos que mais gastam CPU na thread principal da jogadora. TABS=1: o mestre abre todas as abas antes.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, browser, base, outDir }) => {
  const roomId = await joinAsGM(page, base);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap(${JSON.stringify(process.env.MAP || 'village')}, { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    return 1;`, 120000);
  if (process.env.TABS) {
    const n = await page.evaluate(() => document.querySelectorAll('.sidebar .tab-btn, .sidebar .tabs button, .sidebar [role=tab]').length);
    for (let i = 0; i < n; i++) { await page.evaluate(i => [...document.querySelectorAll('.sidebar .tab-btn, .sidebar .tabs button, .sidebar [role=tab]')][i]?.click(), i); await page.waitForTimeout(300); }
  }
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const pp = await ctx.newPage();
  await pp.goto(base + '/?room=' + roomId, { waitUntil: 'domcontentloaded' });
  await pp.waitForSelector('.join-form');
  await pp.fill('.join-form input[type=text]', 'Jogadora');
  const cdp = await ctx.newCDPSession(pp);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  const t0 = Date.now();
  await pp.click('.join-form button[type=submit]');
  let visAt = null;
  for (let i = 0; i < 150 && visAt == null; i++) { await pp.waitForTimeout(500); if (await pp.evaluate(() => { const c = document.querySelector('.scene-canvas'); const r = c?.getBoundingClientRect(); return !!(r && r.width > 0); })) visAt = Date.now() - t0; }
  await pp.waitForTimeout(3000);
  const { profile } = await cdp.send('Profiler.stop');
  // tempo próprio por nó → agrega por função+arquivo e por arquivo
  const dt = profile.timeDeltas, samples = profile.samples, byId = new Map(profile.nodes.map(n => [n.id, n]));
  const self = new Map();
  for (let i = 0; i < samples.length; i++) self.set(samples[i], (self.get(samples[i]) || 0) + (dt[i] || 0));
  const fn = new Map(), file = new Map();
  for (const [id, us] of self) {
    const n = byId.get(id); const cf = n.callFrame;
    const f = (cf.url || '').replace(/^.*\/js\//, '').replace(/^.*\/vendor\//, 'vendor/') || '(' + cf.functionName + ')';
    const k = (cf.functionName || '(anon)') + ' @ ' + f + ':' + cf.lineNumber;
    fn.set(k, (fn.get(k) || 0) + us); file.set(f, (file.get(f) || 0) + us);
  }
  // pilhas que terminam em onFirstUse (caminho de chamadas, 8 níveis)
  const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const stacks = new Map();
  for (const [id, us] of self) {
    const n = byId.get(id); if (n.callFrame.functionName !== 'onFirstUse') continue;
    const chain = []; for (let p = parent.get(id), k = 0; p != null && k < 12; p = parent.get(p), k++) { const cf = byId.get(p).callFrame; chain.push((cf.functionName || '(anon)') + ':' + (cf.url || '').split('/').pop() + ':' + cf.lineNumber); }
    const key = chain.join(' < ');
    stacks.set(key, (stacks.get(key) || 0) + us);
  }
  const firstUse = [...stacks.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, us]) => Math.round(us / 1000) + ' ms ' + k);
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `${Math.round(us / 1000)} ms  ${k}`);
  await ctx.close();
  return { firstUse, visAt, totalMs: Math.round([...self.values()].reduce((a, b) => a + b, 0) / 1000), topFiles: top(file, 25), topFns: top(fn, 30) };
};
