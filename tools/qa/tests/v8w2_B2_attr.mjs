// V8 pacote B2 — atribuição de desenhos (japan-modern): na vista de rua do primeiro token (mesma do v9p_base, sem cortar
// NPCs), mede desenhos com tudo, e com cada família nova escondida (balcão, banquetas, cachorro, NPCs do izakaya, idoso).
// Usa userData.entityId dos objetos da cena para achar os de cada entidade. Env: SIZE (medium), SEED (6), Q (media).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 6), Q = process.env.Q || 'media';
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
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 15 });
    await t.gen('japan-modern', { size: '${SIZE}', seed: ${SEED} });
    await t.sleep(3000);
    for (let k = 0; k < 120; k++) { const busy = [...document.querySelectorAll('*')].some(e => e.childElementCount === 0 && /Preparando gráficos/.test(e.textContent || '')); if (!busy) break; await t.sleep(500); }
    const E = Object.values(st.scene.entities);
    const toks = E.filter(e => e.kind === 'token' && e.position);
    const first = toks[0].position;
    const bar = E.find(e => e.kind === 'prop' && e.primitive === 'pack:izakaya-bar');
    const near = p => bar && Math.hypot(p[0] - bar.position[0], p[2] - bar.position[2]) < 3.5;
    const fam = {
      balcao: bar ? [bar.id] : [],
      banquetas: E.filter(e => e.kind === 'prop' && e.primitive === 'pack:stool' && near(e.position)).map(e => e.id),
      cachorro: E.filter(e => e.kind === 'prop' && e.primitive === 'pack:dog-jp').map(e => e.id),
      npcIzakaya: E.filter(e => e.kind === 'token' && e.position && near(e.position)).map(e => e.id),
      idoso: E.filter(e => e.kind === 'token' && /cachorro\\)/.test(e.name || '')).map(e => e.id),
    };
    window.__fam = fam;
    return { first, fam: Object.fromEntries(Object.entries(fam).map(([k, v]) => [k, v.length])), tokens: toks.length };`, 900000)).r;
  // vista de rua igual à do v9p_base (primeiro token, 6 m atrás, 1,6 m de altura)
  const measure = async (hide, label) => (await mainEval(page, `
    const t = window.__t, app = t.app, R = app.engine.renderer, info = R.info;
    t.cam(${g.first[0]}, 1.6, ${g.first[2] - 6}, ${g.first[0]}, 1.6, ${g.first[2]});
    await t.sleep(2500); await t.frames(30);
    const ids = new Set(${JSON.stringify(hide)});
    const touched = [];
    app.engine.scene.traverse(o => { let p = o; while (p && !p.userData?.entityId) p = p.parent; if (p && ids.has(p.userData.entityId) && o.visible) { o.visible = false; touched.push(o); } });
    info.autoReset = false; info.reset();
    const calls = [];
    const off = app.engine.on('rendered', () => { calls.push(info.render.calls); info.reset(); });
    await new Promise(res => { const iv = setInterval(() => { if (calls.length >= 40) { clearInterval(iv); res(); } }, 50); });
    off(); info.autoReset = true;
    for (const o of touched) o.visible = true;
    const a = calls.slice(5).sort((x, y) => x - y);
    return { label: '${label}', calls: a[a.length >> 1], hiddenMeshes: touched.length };`, 300000)).r;
  const all = await measure([], 'todos');
  const out = { g, all };
  for (const k of Object.keys(g.fam)) {
    const ids = (await mainEval(page, `return window.__fam['${k}'];`, 60000)).r;
    if (ids.length) out[k] = await measure(ids, k);
  }
  return out;
};
