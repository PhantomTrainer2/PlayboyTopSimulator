// V8 (S, 3.1b + 3.3a): painel "Céu" de 1 clique (chips de hora, cobertura, cor, clima), persistência para outro cliente,
// nuvens em camadas se movendo, resolução da sombra por preset (sem programa novo) e sol ≤ 45° ao meio-dia.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId, checks: {} };
  const ck = (k, v) => { out.checks[k] = !!v; };
  const P = await joinAsPlayer(browser, base, roomId, 'JogadoraQA', msgs);
  const gm = code => mainEval(page, code, 60000).then(r => (r.ok ? r.r : { err: r.e }));
  const pl = code => mainEval(P.page, code, 60000).then(r => (r.ok ? r.r : { err: r.e }));
  const sky = `const u = window.vtt.environment.sky.uniforms; const e = window.vtt.store.scene.environment;`;

  // --- painel pelo botão da barra
  out.btn = await page.evaluate(() => !!document.querySelector('.sky-btn-top'));
  ck('botaoNaBarra', out.btn);
  await page.click('.sky-btn-top');
  await page.waitForSelector('.sky-pop [data-sky=hour]', { timeout: 5000 });
  out.chips = await page.evaluate(() => ({ hours: [...document.querySelectorAll('.sky-pop [data-sky=hour]')].map(b => b.textContent.trim()), weather: [...document.querySelectorAll('.sky-pop [data-sky=weather]')].map(b => b.textContent.trim()) }));
  ck('chipsHora5', out.chips.hours.length === 5 && /Alvorada/.test(out.chips.hours[0]) && /Golden/.test(out.chips.hours.join()) && /Crep/.test(out.chips.hours.join()));
  ck('chipsClima4', out.chips.weather.length === 4);

  // --- chips de hora (persistem para o outro cliente)
  const hours = {};
  for (let i = 0; i < 5; i++) {
    await page.evaluate(i => document.querySelectorAll('.sky-pop [data-sky=hour]')[i].click(), i);
    await page.waitForTimeout(900);
    hours[out.chips.hours[i]] = { gm: await gm(`return window.vtt.store.scene.environment.timeOfDay;`), player: await pl(`return window.vtt.store.scene.environment.timeOfDay;`) };
    if (i === 2) await page.screenshot({ path: `${outDir}/sky-golden.png` });
  }
  out.hours = hours;
  ck('horaPersiste', Object.values(hours).every(h => h.gm === h.player) && hours[out.chips.hours[1]].player === 12 && hours[out.chips.hours[4]].player === 22);

  // --- cobertura de nuvens
  await page.evaluate(() => { const r = document.querySelector('.sky-pop [data-sky=cover]'); r.value = '0.65'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(1200);
  out.cover = { gm: await gm(`${sky} return { env: e.cloudCover, u: +u.coverage.value.toFixed(3) };`), player: await pl(`${sky} return { env: e.cloudCover, u: +u.coverage.value.toFixed(3) };`) };
  ck('coberturaPersiste', out.cover.player.env === 0.65 && Math.abs(out.cover.player.u - 0.65) < 0.01 && Math.abs(out.cover.gm.u - 0.65) < 0.01);
  await page.evaluate(() => [...document.querySelectorAll('.sky-pop .mini')].find(b => /autom/.test(b.textContent) && b.closest('.lp-section')?.textContent.includes('nuvens'))?.click());
  await page.waitForTimeout(900);
  out.coverAuto = await pl(`${sky} return { env: e.cloudCover ?? null, u: +u.coverage.value.toFixed(3) };`);
  ck('coberturaAuto', out.coverAuto.env === null && out.coverAuto.u < 0.5);

  // --- cor do céu
  const zBefore = await pl(`${sky} return [u.zenith.value.r, u.zenith.value.g, u.zenith.value.b].map(v => +v.toFixed(3));`);
  await page.evaluate(() => { const c = document.querySelector('.sky-pop [data-sky=color]'); c.value = '#ff2060'; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(1200);
  out.color = await pl(`${sky} return { env: e.skyColor, z: [u.zenith.value.r, u.zenith.value.g, u.zenith.value.b].map(v => +v.toFixed(3)) };`);
  out.zBefore = zBefore;
  ck('corPersiste', out.color.env === '#ff2060' && out.color.z[0] > out.color.z[2]);
  await page.screenshot({ path: `${outDir}/sky-cor.png` });
  await page.evaluate(() => document.querySelector('.sky-pop [data-sky=colorAuto]').click());
  await page.waitForTimeout(900);
  out.colorAuto = await pl(`${sky} return { env: e.skyColor ?? null, z: [u.zenith.value.r, u.zenith.value.g, u.zenith.value.b].map(v => +v.toFixed(3)) };`);
  ck('corAuto', out.colorAuto.env === null && Math.abs(out.colorAuto.z[0] - zBefore[0]) < 0.05);

  // --- clima: chuva / neve / neblina / limpo (preset de céu preservado, névoa anterior restaurada)
  const wx = id => page.evaluate(id => document.querySelector(`.sky-pop [data-sky=weather][data-id=${id}]`).click(), id).then(() => page.waitForTimeout(900));
  const state = `const e = window.vtt.store.scene.environment, w = window.vtt.store.scene.weather || {}; return { type: w.type || 'none', fog: !!e.fog?.enabled, chip: !!e.fogChip, cov: e.cloudCover ?? null, preset: e.skyPreset };`;
  await gm(`await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'environment.skyPreset': 'day' }); return 1;`);
  await wx('rain'); out.rain = await pl(state);
  await wx('snow'); out.snow = await pl(state);
  await wx('fog'); out.fog = await pl(state);
  await page.screenshot({ path: `${outDir}/sky-neblina.png` });
  await wx('clear'); out.clear = await pl(state);
  ck('chuva', out.rain.type === 'rain' && !out.rain.fog && out.rain.preset === 'day');
  ck('neve', out.snow.type === 'snow');
  ck('neblina', out.fog.fog && out.fog.chip && out.fog.type === 'none');
  ck('limpo', out.clear.type === 'none' && !out.clear.fog && !out.clear.chip && out.clear.cov === 0.1);

  // --- nuvens se movem sempre (camadas média/alta/baixa) e há 3 camadas no shader
  const o1 = await gm(`${sky} return [u.cloudOffA.value.x, u.cloudOffB.value.x, u.cloudOffC.value.x];`);
  await page.waitForTimeout(2000);
  const o2 = await gm(`${sky} return [u.cloudOffA.value.x, u.cloudOffB.value.x, u.cloudOffC.value.x];`);
  out.clouds = { o1, o2 };
  ck('nuvensMovem', o2.every((v, i) => v > o1[i]) && o2[2] - o1[2] > (o2[1] - o1[1]));

  // --- prints do céu: dia com nuvens em camadas e noite (lua/estrelas) — painel fechado
  await page.evaluate(() => document.querySelector('.sky-pop')?.remove());
  await gm(`
    const app = window.vtt, st = app.store;
    await st.updateScene(st.viewSceneId, { 'environment.cloudCover': 0.55, 'environment.timeOfDay': 11, 'environment.skyPreset': 'auto', 'environment.fog': { enabled: false } });
    app.engine.applyGraphics({ ...app.engine.settings, fov: 88 });
    app.cameras.setMode?.('orbit'); app.cameras.target.set(0, 12, 0); app.engine.camera.position.set(0, 3, 40); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 2500)); return 1;`);
  await page.screenshot({ path: `${outDir}/sky-nuvens-dia.png` });
  await gm(`const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 23, 'environment.cloudCover': 0.2 }); await new Promise(r => setTimeout(r, 3000)); return 1;`);
  await page.screenshot({ path: `${outDir}/sky-noite.png` });
  await gm(`const app = window.vtt; app.engine.applyGraphics({ ...app.engine.settings, fov: 50 }); return 1;`);

  // --- sol: ≤ 45° ao meio-dia por padrão; sunElevationMax muda
  const sunY = async () => gm(`const e = window.vtt.environment; await new Promise(r => setTimeout(r, 1200)); const d = e.sun.position.clone().sub(e.sun.target.position).normalize(); return { deg: +(Math.asin(d.y) * 180 / Math.PI).toFixed(1), moon: e.keyIsMoon };`);
  await gm(`const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 12, 'environment.sunElevationMax': null }); return 1;`);
  out.sunDefault = await sunY();
  await gm(`const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.sunElevationMax': 70 }); return 1;`);
  out.sun70 = await sunY();
  await gm(`const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.sunElevationMax': null }); return 1;`);
  ck('sol45', out.sunDefault.deg <= 45.2 && out.sunDefault.deg > 40 && !out.sunDefault.moon);
  ck('sunElevationMaxMuda', out.sun70.deg > 65 && out.sun70.deg <= 70.2);

  // --- resolução da sombra por preset, sem programa novo ao mudar só a resolução
  const R = await gm(`
    const app = window.vtt, E = app.engine, env = app.environment;
    const Q = await import('/js/engine/renderer.js');
    const res = {};
    const wait = ms => new Promise(r => setTimeout(r, ms));
    for (const id of ['media', 'alta', 'ultra', 'baixa', 'media']) {
      E.applyGraphics({ ...E.settings, ...Q.QUALITY_PRESETS[id], preset: id });
      await wait(2500);
      res[id + (res[id] ? '2' : '')] = { size: env.sun.shadow.mapSize.x, rt: env.sun.shadow.map?.width ?? null, radius: +env.sun.shadow.radius.toFixed(2), grass: [E.settings.grassDensity, E.settings.grassRadius] };
    }
    // só a resolução (mesmo preset): nenhum programa novo
    E.applyGraphics({ ...E.settings, ...Q.QUALITY_PRESETS.alta, preset: 'alta' }); await wait(3000);
    const p0 = E.renderer.info.programs.length;
    E.applyGraphics({ ...E.settings, shadowRes: 1024 }); await wait(2500);
    const a = { size: env.sun.shadow.mapSize.x, rt: env.sun.shadow.map?.width ?? null, programs: E.renderer.info.programs.length - p0 };
    E.applyGraphics({ ...E.settings, shadowRes: 4096 }); await wait(2500);
    const b = { size: env.sun.shadow.mapSize.x, rt: env.sun.shadow.map?.width ?? null, programs: E.renderer.info.programs.length - p0 };
    return { res, only: { a, b }, bias: env.sun.shadow.bias, type: E.renderer.shadowMap.type };`);
  out.shadow = R;
  const r = R.res || {};
  ck('mapSizePreset', r.media?.size === 2048 && r.alta?.size === 4096 && r.ultra?.size === 4096 && r.baixa?.size === 1024 && r.media2?.size === 2048);
  ck('rtSegue', r.alta?.rt === 4096 && r.media2?.rt === 2048);
  ck('semProgramaNovo', R.only?.a.size === 1024 && R.only.a.rt === 1024 && R.only.a.programs === 0 && R.only.b.rt === 4096 && R.only.b.programs === 0);
  ck('grassNosPresets', r.media?.grass?.join() === '0.6,60' && r.alta?.grass?.join() === '1,80' && r.ultra?.grass?.join() === '1.6,100' && r.baixa?.grass?.join() === '0.35,40');
  ck('pcfBias', R.bias === -0.0005 && R.type === 1);

  await P.ctx.close();
  out.errors = (msgs || []).filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 10);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
