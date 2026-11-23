// V8 pacote B2 (item 2) — queda de pétalas/folhas perto da câmera (japan-feudal): A/B na mesma sessão.
// Liga e desliga window.__noLeaves (o driver em mods/nature.js respeita a flag a cada quadro) e mede partículas vivas
// (app.nature.debug().particles), desenhos, programas e entidades. Captura uma imagem com a queda ligada.
// Env: SIZE (medium), SEED (4), Q (media), TAG (pasta = outDir).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'media';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); try { await import('/js/build/themeCity.js'); } catch (err) {}
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}' }); await window.__t.sleep(800); return 1;`, 120000);
  const g = (await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 });
    const g = await t.gen('japan-feudal', { size: '${SIZE}', seed: ${SEED} });
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const extra = toks.slice(20).map(e => e.id);
    if (extra.length) await st.deleteEntities(extra);
    await t.sleep(3000);
    for (let k = 0; k < 120; k++) { const busy = [...document.querySelectorAll('*')].some(e => e.childElementCount === 0 && /Preparando gráficos/.test(e.textContent || '')); if (!busy) break; await t.sleep(500); }
    await t.sleep(2000);
    const pts = Object.values(st.scene.entities).filter(e => e.kind === 'token').map(e => e.position).filter(Boolean);
    const sak = Object.values(st.scene.entities).find(e => e.kind === 'prop' && /sakura/.test(String(e.primitive || '')))?.position || null;
    return { n: g.n, first: pts[0] || [0, 0, 0], sak };`, 900000)).r;
  // vista de rua ao ar livre, perto de uma cerejeira (o primeiro token pode nascer dentro de uma casa)
  const s = g.sak || g.first;
  await mainEval(page, `window.__t.cam(${s[0] + 3.5}, 1.7, ${s[2] + 3.5}, ${s[0]}, 2.2, ${s[2]}); await window.__t.sleep(2500); return 1;`, 240000);
  const measure = async (label) => (await mainEval(page, `
    const t = window.__t, app = t.app, R = app.engine.renderer, info = R.info;
    info.autoReset = false; info.reset();
    const calls = [], parts = [];
    const off = app.engine.on('rendered', () => { calls.push(info.render.calls); parts.push(app.nature.debug().particles); info.reset(); });
    await new Promise(res => { const iv = setInterval(() => { if (calls.length >= 90) { clearInterval(iv); res(); } }, 50); });
    off(); info.autoReset = true;
    const avg = a => +(a.slice(5).reduce((x, y) => x + y, 0) / Math.max(1, a.length - 5)).toFixed(1);
    return { label: '${label}', calls: avg(calls), particlesMax: Math.max(...parts), particlesAvg: avg(parts), programs: info.programs?.length ?? null, ents: Object.keys(app.store.scene?.entities || {}).length, noLeaves: !!window.__noLeaves };`, 300000)).r;
  await mainEval(page, `window.__noLeaves = false; await window.__t.sleep(4000); return 1;`, 60000);
  const on = await measure('fall-on');
  await page.screenshot({ path: `${outDir}/feudal_${SIZE}_${SEED}_fall_on.png` });
  // as partículas já emitidas levam ~26 s para sumir: espera o decaimento antes de medir o "desligado"
  await mainEval(page, `window.__noLeaves = true; await window.__t.sleep(32000); return 1;`, 120000);
  const off = await measure('fall-off');
  return { n: g.n, on, off };
};
