// Pacote F (diagnóstico): jogadora entrando numa cidade gerada (com veículos de verdade e igreja).
// V=all|nochurch|novehicles|onecat|onegen|kinds|k:<tipo>; DIAG=1 linha do tempo + pilhas (CDP) enquanto a página trava;
// FR=1 quadros depois de entrar; STACK=1 pilhas depois de entrar. pass = a jogadora entrou e a página responde.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const V = process.env.V || 'all';
  const out = { V };
  out.gen = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    await import('/js/build/church.js');
    const m = generateMap(${JSON.stringify(process.env.MAP || 'city')}, { size: 'small', seed: 7, church: ${V === 'nochurch' ? 'false' : 'true'} });
    let ents = m.entities;
    if ('${V}' === 'onecat') { const { primitiveEntities } = await import('/js/ui/objectCatalog.js'); ents = primitiveEntities('veh:sedan', [0, 0, 0]); }
    if ('${V}' === 'onegen') { const { vehicleEntity } = await import('/js/engine/generators.js'); ents = [vehicleEntity('sedan', [0, 0, 0], 0)]; }
    if ('${V}' === 'kinds') { const { vehicleEntity } = await import('/js/engine/generators.js'); ents = ['sedan', 'hatch', 'suv', 'pickup', 'van', 'taxi', 'sports', 'police', 'motorcycle'].map((k, i) => vehicleEntity(k, [i * 4, 0, 0], 0)); }
    if (/^k:/.test('${V}')) { const { vehicleEntity } = await import('/js/engine/generators.js'); ents = [vehicleEntity('${V}'.slice(2), [0, 0, 0], 0)]; }
    if ('${V}' === 'novehicles') ents = ents.filter(e => !(e.primitive || '').startsWith('veh:'));
    for (let i = 0; i < ents.length; i += 400) await st.createEntities(ents.slice(i, i + 400));
    await new Promise(r => setTimeout(r, 4000));
    return { n: ents.length };`, 120000)).r;
  const t0 = Date.now();
  if (process.env.DIAG) {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 } });
    const pp = await ctx.newPage();
    const log = [];
    pp.on('console', m => log.push(`[${((Date.now() - t0) / 1000).toFixed(1)}s ${m.type()}] ${m.text().slice(0, 200)}`));
    pp.on('pageerror', e => log.push('[pageerror] ' + e.message));
    pp.on('websocket', ws => { log.push(`[${((Date.now() - t0) / 1000).toFixed(1)}s ws open]`); ws.on('framereceived', f => { const s = typeof f.payload === 'string' ? f.payload : ''; if (/"t":"(welcome|error)"/.test(s.slice(0, 40))) log.push(`[${((Date.now() - t0) / 1000).toFixed(1)}s ws ${s.slice(0, 40)} ${s.length}B]`); }); });
    await pp.goto(base + '/?room=' + roomId, { waitUntil: 'domcontentloaded' });
    await pp.waitForSelector('.join-form');
    await pp.fill('.join-form input[type=text]', 'Jogadora');
    await pp.click('.join-form button[type=submit]');
    const cdp = await ctx.newCDPSession(pp);
    await cdp.send('Debugger.enable');
    for (let k = 0; k < 14; k++) {
      await new Promise(r => setTimeout(r, 2500));
      const got = new Promise(res => cdp.once('Debugger.paused', ev => res(ev)));
      await cdp.send('Debugger.pause').catch(() => {});
      const ev = await Promise.race([got, new Promise(r => setTimeout(() => r(null), 6000))]);
      if (ev) log.push(`[${((Date.now() - t0) / 1000).toFixed(1)}s pilha] ` + ev.callFrames.slice(0, 9).map(f => `${f.functionName || '?'}@${(f.url || '').split('/js/')[1] || (f.url || '').split('/').pop()}:${f.location.lineNumber + 1}`).join(' < '));
      await cdp.send('Debugger.resume').catch(() => {});
      const st = await Promise.race([pp.evaluate(() => ({ canvas: !!document.querySelector('.scene-canvas'), busy: !!document.querySelector('.lobby.busy, .busy') })), new Promise(r => setTimeout(() => r('BLOQUEADA'), 4000))]);
      log.push(`[${((Date.now() - t0) / 1000).toFixed(1)}s estado] ${JSON.stringify(st)}`);
      if (st?.canvas) break;
    }
    out.log = log.filter(l => !/Download the React|DevTools/.test(l)).slice(0, 60);
    await ctx.close();
    return out;
  }
  try {
    const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
    out.joinMs = Date.now() - t0;
    if (process.env.FR) {
      out.fr = [];
      for (let k = 0; k < 4; k++) out.fr.push((await mainEval(P.page, `const fr = []; let last = performance.now(); const t0 = last; await new Promise(res => { const f = () => { const n = performance.now(); fr.push(Math.round(n - last)); last = n; if (n - t0 < 4000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); }); fr.sort((a, b) => a - b); return { n: fr.length, med: fr[fr.length >> 1], max: fr[fr.length - 1], calls: window.vtt.engine.renderer.info.render.calls };`, 60000)).r);
    }
    if (process.env.STACK) {
      const cdp = await P.ctx.newCDPSession(P.page);
      await cdp.send('Debugger.enable');
      out.stacks = [];
      for (let k = 0; k < 6; k++) {
        await new Promise(r => setTimeout(r, 1500));
        const got = new Promise(res => cdp.once('Debugger.paused', ev => res(ev)));
        await cdp.send('Debugger.pause');
        const ev = await Promise.race([got, new Promise(r => setTimeout(() => r(null), 8000))]);
        if (ev) out.stacks.push(ev.callFrames.slice(0, 12).map(f => `${f.functionName || '?'} @${(f.url || '').split('/js/')[1] || f.url}:${f.location.lineNumber + 1}`));
        await cdp.send('Debugger.resume').catch(() => {});
      }
      await cdp.send('Debugger.disable').catch(() => {});
    }
    out.p = (await mainEval(P.page, `return { views: window.vtt.scenes.views.size };`, 20000)).r;
    await P.page.screenshot({ path: `${outDir}/pjoin_${V}.png`, timeout: 15000 });
    await P.ctx.close();
  } catch (e) { out.fail = String(e.message).slice(0, 200); out.joinMs = Date.now() - t0; }
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 12);
  out.pass = !out.fail && !!out.p?.views && !out.errors.length;
  return out;
};
