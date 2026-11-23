// V8 pacote B2 (itens 3 e 4) — capturas do izakaya e do idoso com cachorro em Tóquio (japan-modern).
// Conta entidades do gerador (scene.n, antes de cortar tokens) e acha o balcão 'izakaya-bar' e o 'dog-jp'.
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
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 20 });
    const g = await t.gen('japan-modern', { size: '${SIZE}', seed: ${SEED} });
    const E = Object.values(st.scene.entities);
    const bar = E.find(e => e.kind === 'prop' && e.primitive === 'pack:izakaya-bar');
    const dog = E.find(e => e.kind === 'prop' && e.primitive === 'pack:dog-jp');
    const sitters = E.filter(e => e.kind === 'token' && e.npc?.role === 'customer').length;
    const cooks = E.filter(e => e.kind === 'token' && e.npc?.role === 'cook').length;
    await t.sleep(2500);
    for (let k = 0; k < 120; k++) { const busy = [...document.querySelectorAll('*')].some(e => e.childElementCount === 0 && /Preparando gráficos/.test(e.textContent || '')); if (!busy) break; await t.sleep(500); }
    await t.sleep(1500);
    // perto do balcão (raio 3,5 m): quantos sentados, cozinheiros e props (banquetas, lanternas)
    const near = bar ? (p => Math.hypot(p[0] - bar.position[0], p[2] - bar.position[2]) < 3.5) : () => false;
    const nearTok = bar ? E.filter(e => e.kind === 'token' && e.position && near(e.position)) : [];
    const nearProps = bar ? E.filter(e => e.kind === 'prop' && e.position && near(e.position)).map(e => String(e.primitive)) : [];
    return { n: g.n, bar: bar ? bar.position : null, dog: dog ? dog.position : null, sitters, cooks,
      nearSit: nearTok.filter(e => e.pose === 'sit').length, nearCook: nearTok.filter(e => e.npc?.role === 'cook').length, nearTokRoles: nearTok.map(e => e.npc?.role), nearProps };`, 900000)).r;
  const shots = {};
  if (g.bar) shots.izakaya = [g.bar[0] + 3.2, 2.0, g.bar[2] + 4.2, g.bar[0], 1.2, g.bar[2]];
  if (g.dog) shots.dog = [g.dog[0] + 2.4, 1.6, g.dog[2] + 3.0, g.dog[0], 0.6, g.dog[2]];
  const names = [];
  for (const [k, c] of Object.entries(shots)) {
    await mainEval(page, `window.__t.cam(${c.join(',')}); await window.__t.sleep(2500); await window.__t.frames(20); return 1;`, 240000);
    await page.screenshot({ path: `${outDir}/japan-modern_${SIZE}_${SEED}_${k}.png` });
    names.push(k);
  }
  return { n: g.n, bar: !!g.bar, dog: !!g.dog, sitters: g.sitters, cooks: g.cooks, nearSit: g.nearSit, nearCook: g.nearCook, nearTokRoles: g.nearTokRoles, nearProps: g.nearProps, shots: names };
};
