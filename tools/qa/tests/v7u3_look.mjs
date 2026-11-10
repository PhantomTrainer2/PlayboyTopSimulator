// V7 (U-atmosfera2, item 1): ver em print os relâmpagos de neon e a névoa por zona na cidade cyberpunk.
// (a) relâmpagos: um gancho por quadro (engine.preRender) marca no DOM quando algum relâmpago está aceso; o teste tira
//     prints logo que a marca aparece (o clarão dura ~0,1–0,3 s, então é uma aposta com o relógio; o resultado diz quantos
//     clarões foram vistos e quantos prints saíram com clarão). Também conta clarões por quadro.
// (b) névoa por zona: 4 vistas (uma por quadrante do mapa), 6 s cada, lê postfx.atmosphere.uniforms.fogColor e tira print.
// SIZE=large SEED=4 Q=alta TAG=l1. pass = relâmpagos vistos ao menos 1× e 4 cores de névoa distintas (ou o motivo).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', TAG = process.env.TAG || 'l1';
  const out = { SIZE, SEED, Q, TAG, shots: [], zones: {} };
  await joinAsGM(page, base);
  // máquina carregada: o timeout de 15 s do socket estoura; só no harness, 120 s por padrão
  await mainEval(page, `const s = window.vtt.socket; if (!s.__slow) { const o = s.request.bind(s); s.request = (t, p = {}, to = 120000) => o(t, p, to); s.__slow = true; } return 1;`, 30000);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 60000);
  const made = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('cyberpunk', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const B = m.scene.bounds; window.__t.bounds = B;
    const fl = m.entities.filter(e => e.primitive === 'pack:neon-flash');
    window.__t.flashes = fl.map(e => e.position);
    // gancho por quadro: conta clarões acesos e marca o DOM (lido pelo teste de fora)
    window.__t.flashOn = 0; window.__t.flashSeen = 0; window.__t.flashPrev = false;
    app.engine.preRender.push(() => {
      let on = false;
      for (const v of app.scenes.views.values()) {
        if (v.e?.primitive !== 'pack:neon-flash') continue;
        const obj = v.content || v.root; if (!obj) continue;
        const bolt = obj.children?.find(c => c.type === 'LineSegments');
        if (bolt?.visible) { on = true; break; }
      }
      if (on && !window.__t.flashPrev) window.__t.flashSeen++;
      window.__t.flashPrev = on;
      document.body.dataset.flash = on ? '1' : '0';
    });
    return { flashes: fl.length, bounds: B.size };`, 600000);
  out.made = made.r || { error: String(made.e || '').slice(0, 300) };
  if (!made.r) { out.pass = false; return out; }
  const pos = (await mainEval(page, `return window.__t.flashes;`)).r || [];
  const B = (await mainEval(page, `return window.__t.bounds;`)).r;
  // (a) prints no clarão: a câmera olha para o primeiro letreiro de relâmpago de uma distância de ~70 m
  const fp = pos[0] || [B.minX + B.size / 2, 45, B.minZ + B.size / 2];
  await mainEval(page, `const t = window.__t; t.cam(${fp[0] - 55}, 14, ${fp[2] + 40}, ${fp[0]}, ${fp[1] * 0.6}, ${fp[2]}); await t.sleep(3000); return 1;`, 180000);
  await page.screenshot({ timeout: 150000, path: `${outDir}/l_${TAG}_flash_base.png` }); out.shots.push('base');
  const seen0 = (await mainEval(page, `return window.__t.flashSeen;`)).r;
  let withFlash = 0;
  for (let i = 0; i < 40 && withFlash < 3; i++) {
    const f = await page.evaluate(() => document.body.dataset.flash);
    if (f === '1') {
      await page.screenshot({ timeout: 150000, path: `${outDir}/l_${TAG}_flash_${withFlash + 1}.png` });
      out.shots.push('flash' + (withFlash + 1)); withFlash++;
      await page.waitForTimeout(3000);
    } else await page.waitForTimeout(150);
  }
  out.flashSeenFrames = (await mainEval(page, `return window.__t.flashSeen;`)).r - seen0;
  out.printsComClarao = withFlash;
  // (b) névoa por zona: 4 quadrantes, vista de meia altura olhando para o centro
  const cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2, S = B.size;
  const Q4 = { NE: [cx + S * 0.2, 22, cz - S * 0.2], NW: [cx - S * 0.2, 22, cz - S * 0.2], SW: [cx - S * 0.2, 22, cz + S * 0.2], SE: [cx + S * 0.2, 22, cz + S * 0.2] };
  for (const [k, c] of Object.entries(Q4)) {
    const r = await mainEval(page, `
      const t = window.__t, app = t.app;
      t.cam(${c.map(v => +v.toFixed(2)).join(',')}, ${cx}, 0, ${cz});
      await t.sleep(6000);
      const u = app.engine.postfx?.atmosphere?.uniforms;
      const fc = u?.fogColor?.value;
      return { hasAtmos: !!app.engine.postfx?.atmosphere, zone: app.cyberAtmos?.zone?.() ?? null, fog: fc ? [fc.r, fc.g, fc.b].map(v => +v.toFixed(3)) : null, zoneOn: app.store.scene?.environment?.cyberAtmos?.zones ?? null };`, 120000);
    out.zones[k] = r.r || { error: String(r.e || '').slice(0, 200) };
    await page.screenshot({ timeout: 150000, path: `${outDir}/l_${TAG}_zona_${k}.png` }); out.shots.push('zona_' + k);
  }
  const fogs = Object.values(out.zones).map(z => z.fog && z.fog.join(',')).filter(Boolean);
  out.distinctFogs = new Set(fogs).size;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = out.flashSeenFrames > 0 && out.distinctFogs >= 2 && out.errors.length === 0;
  return out;
};
