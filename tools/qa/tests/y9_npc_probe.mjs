// V9 (1.3) — sonda: nitidez dos bonecos logo após a carga e depois (TIMES, s). Gera o mapa uma vez e recarrega a página para cada variante.
// Env: TYPE (city) SIZE (large) SEED (4) STYLE PRESET (alta) DPR (1) TAG TIMES (0,2,5,15) OUT (1 = NPCs de rua) DIST H ANG
//      VARS: base = arquivos atuais; all = patch proposto inteiro; only:PC = só essas letras do patch; no:C = patch sem essas letras. WALK=n passeia por n lugares (receitas órfãs)
import { joinAsGM } from '../lib.mjs';
import { writeFileSync } from 'node:fs';
import { routeProbe, N_HELPERS, ev, loadPatch } from './y9_npc_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
const E = process.env, LET = 'RPFCTH';
export default async ({ page: page0, browser, base, outDir, msgs }) => {
  const TYPE = E.TYPE || 'city', SIZE = E.SIZE || 'large', SEED = +(E.SEED || 4), PRESET = E.PRESET || 'alta', DPR = +(E.DPR || 1), TAG = E.TAG || `${TYPE}_${PRESET}_${DPR}`;
  let page = page0;
  if (DPR !== 1) { const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: DPR }); page = await ctx.newPage(); page.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); }); page.on('pageerror', e => msgs.push('[pageerror2] ' + e.message)); page.on('console', m => { if (m.type() === 'error') msgs.push('[error2] ' + m.text().slice(0, 300)); }); }
  await routeProbe(page);
  const out = { TYPE, SIZE, SEED, PRESET, DPR, V: {} };
  const room = await joinAsGM(page, base);
  await ev(page, N_HELPERS);
  await ev(page, `await window.__t.quality('${PRESET}'); window.__n.hook(); for (const m of ['themes', 'themeCity', 'themeFeudal', 'medievalVillage', 'hospital']) { try { await import('/js/build/' + m + '.js'); } catch (e) { } } return 1;`);
  out.gen = await ev(page, `
    const app = window.vtt, st = app.store;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    await window.__t.clear();
    const g = await window.__t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}${E.STYLE ? `, style: '${E.STYLE}'` : ''} });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, 'environment.weather': 'clear', 'environment.fog.enabled': false });
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const rk = new Set(toks.map(e => JSON.stringify(e.media?.recipe || null))), mt = {}; for (const e of toks) { const k = e.media?.type || '-'; mt[k] = (mt[k] || 0) + 1; }
    return { n: g.n, tokens: toks.length, recipes: rk.size, media: mt, createMs: g.createMs, worst: g.worstFrame };`, 400000);
  const spot = out.spot = await ev(page, `return window.__n.spot({ out: ${E.OUT === '1'} });`);
  const ang = +(E.ANG || 0.6), dist = +(E.DIST || 8), h = +(E.H || 3);
  const cam = out.cam = [spot.x + Math.sin(ang) * dist, spot.y + h, spot.z + Math.cos(ang) * dist, spot.x, spot.y + 1, spot.z].map(v => +v.toFixed(2));
  const enter = async () => { // o jogador que entra na mesa pronta: a câmera vai direto ao lugar cheio
    await page.goto(base + '/?room=' + room, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.join-form, .scene-canvas', { timeout: 30000 });
    if (await page.$('.join-form')) { await page.fill('.join-form input[type=text]', 'Mestre QA'); await page.check('.join-form input[type=checkbox]'); await page.fill('.join-form input[type=password]:visible', 'gm123'); await page.click('.join-form button[type=submit]'); }
    await page.waitForSelector('.scene-canvas', { timeout: 60000 });
    await ev(page, N_HELPERS);
    return ev(page, `const t0 = performance.now(); for (let i = 0; i < 600 && !(window.vtt.engine && window.__y9); i++) await new Promise(r => setTimeout(r, 50)); await window.__t.quality('${PRESET}'); window.__n.hook(); for (let i = 0; i < 1200 && window.vtt.scenes.viewsOf('token').length < ${out.gen.tokens} * 0.95; i++) await new Promise(r => setTimeout(r, 50)); return Math.round(performance.now() - t0);`, 120000);
  };
  for (const V of (E.VARS || 'base').split(',')) {
    const off = V === 'base' || V === 'all' ? '' : V.startsWith('only:') ? [...LET].filter(c => !V.slice(5).includes(c)).join('') : V.slice(3);
    await routeProbe(page, V === 'base' ? {} : loadPatch(), {}, off);
    const R = out.V[V] = { S: {} }; const tag = TAG + '_' + V.replace(':', '');
    const TT = (E.TIMES || '0,2,5,15').split(',').map(Number), last = TT[TT.length - 1];
    R.loadMs = await enter();
    await ev(page, `window.__t.cam(${cam.join(',')}); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); window.__n.rates(); window.__T0 = performance.now(); window.__trk = window.__n.track(${last * 1000}, ${+(E.MAXD || 30)}); return 1;`);
    const t0 = Date.now();
    for (const s of TT) {
      const wait = s * 1000 - (Date.now() - t0); if (wait > 0) await page.waitForTimeout(wait);
      if (s === last) R.track = await ev(page, `return await window.__trk;`, 90000);
      R.S[s] = await ev(page, `return { at: Math.round((performance.now() - window.__T0)), near: window.__n.sum(30), all: window.__n.sum(), svc: window.__n.rates(), fps: Math.round(window.vtt.engine._fps), orph: window.__n.orphans(), list: window.__n.list(30).slice(0, 8) };`);
      await page.screenshot({ path: `${outDir}/${tag}_t${s}.png` });
    }
    R.list = await ev(page, `return window.__n.list(30).slice(0, 12);`);
    R.main = await ev(page, `const s = window.__y9.service().stats; return { mainPainted: s.mainPainted, painted: s.painted, avg: +(s.paintMs / Math.max(1, s.painted + s.mainPainted)).toFixed(2) };`);
    for (const [i, x] of R.list.slice(0, 2).entries()) { const u = await ev(page, `return window.__n.shotTex(${JSON.stringify(x.id)});`); if (u) writeFileSync(`${outDir}/${tag}_tex${i}.png`, Buffer.from(u.split(',')[1], 'base64')); }
    if (E.WALK) {
      R.walk = await ev(page, `
        const app = window.vtt, V = app.scenes.viewsOf('token').filter(v => v.custom?.controller?.isDoll), W = [];
        const step = Math.max(1, Math.floor(V.length / ${+E.WALK}));
        for (let i = 0; i < V.length; i += step) { const p = V[i].displayPos; window.__t.cam(p.x + 4, p.y + 3, p.z + 6, p.x, p.y + 1, p.z); await window.__t.sleep(2500); if (W.length % 6 === 0 || i + step >= V.length) W.push({ i, ...window.__n.orphans() }); else W.push(0); }
        window.__t.cam(${cam.join(',')}); await window.__t.sleep(15000);
        return { passos: W.filter(Boolean), volta: window.__n.sum(30), orf: window.__n.orphans(), list: window.__n.list(30).slice(0, 8), svc: window.__n.rates() };`, 400000);
      await page.screenshot({ path: `${outDir}/${tag}_volta.png` });
    }
  }
  out.buf = await ev(page, `const c = window.vtt.engine.renderer.domElement; return [c.width, c.height, devicePixelRatio];`);
  return out;
};
