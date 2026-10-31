// V5 pacote P — desempenho: boate com o show ligado × desligado (blocos alternados no mesmo quadro de câmera) e
// shopping com sorveteria + cafeteria; desenhos/triângulos/programas; nenhum shader novo ao ligar/desligar o show
// nem ao trocar de modo. Env: Q (alta|ultra), N (quadros por bloco, 120), ROUNDS (3).
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
const Q = process.env.Q || 'alta', N = +process.env.N || 120, ROUNDS = +process.env.ROUNDS || 3;
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const ev = async (code, t = 180000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  await ev(`
    const app = window.vtt, st = app.store;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    { const ag = app.engine.applyGraphics.bind(app.engine); app.engine.applyGraphics = (g, i) => (g && Object.keys(g).length === 1 && (g.ssr === false || g.ssao === false)) ? null : ag(g, i); }
    await st.updateScene(st.viewSceneId, { 'environment.timeSpeed': 0, 'environment.timeOfDay': 23, 'vision.fogOfWar': false });`);
  const out = { Q };
  // ---------------- boate
  if (process.env.ONLY !== 'mall') out.club = await ev(`
    const f = window.__f, st = window.vtt.store, app = window.vtt, R = app.engine.renderer;
    await f.clear();
    const m = await f.gen('nightclub', { size: 'medium', seed: 3, layout: 'modern' }); await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { club: { ...m.scene.club, on: true } });
    await f.ready(); await f.sleep(3000);
    const fl = f.byPrim('dance-floor')[0];
    f.look(fl, (fl.params?.d || 4) / 2 + 2.4, 2.55, 0.9); await f.frames(60);
    const set = on => st.updateScene(st.viewSceneId, { club: { ...app.places.show.state().cfg, on } });
    const prog0 = R.info.programs.length;
    const A = [], B = [];
    for (let k = 0; k < ${ROUNDS}; k++) {
      await set(true); await f.frames(20); A.push({ ...(await f.measure(${N})), ...(await f.drawn()) });
      await set(false); await f.frames(20); B.push({ ...(await f.measure(${N})), ...(await f.drawn()) });
    }
    await set(true);
    for (const mode of ['disco', 'arcoiris', 'chill', 'mono', 'strobe', 'balada']) { await st.updateScene(st.viewSceneId, { club: { ...app.places.show.state().cfg, mode } }); await f.frames(15); }
    const prog1 = R.info.programs.length;
    const med = (L, k) => { const a = L.map(x => x[k]).filter(v => v != null).sort((p, q) => p - q); return a.length ? a[a.length >> 1] : null; };
    const pick = L => ({ frame: med(L, 'frame'), cpu: med(L, 'cpu'), gpu: med(L, 'gpu'), calls: med(L, 'calls'), tris: med(L, 'tris') });
    return { on: pick(A), off: pick(B), programs: [prog0, prog1], ents: Object.keys(st.scene.entities).length };`, 600000);
  if (out.club) await page.screenshot({ path: `${outDir}/p_perf_club_${Q}.png` });
  // ---------------- shopping com sorveteria e cafeteria
  out.mall = await ev(`
    const f = window.__f, st = window.vtt.store, app = window.vtt, R = app.engine.renderer;
    await f.clear();
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 14 });
    await f.gen('mall', { size: 'medium', seed: 9, mustStores: ['store-icecream', 'store-cafe'] }); await f.hideRoofs(true);
    await f.ready(); await f.sleep(3000);
    const ice = f.byPrim('gelato-case')[0], cafe = f.byPrim('cafe-counter')[0];
    const res = { ice: !!ice, cafe: !!cafe, shelves: f.byPrim('grocery-shelf').length };
    const prog0 = R.info.programs.length;
    f.cam(0.01, 34, 26, 0, 0, 0); await f.frames(40); res.overview = { ...(await f.measure(${N})), ...(await f.drawn()) };
    if (ice) { f.look(ice, 4.5, 2.6, 0.9); await f.frames(40); res.icecream = { ...(await f.measure(${N})), ...(await f.drawn()) }; }
    if (cafe) { f.look(cafe, 4.5, 2.6, 0.9); await f.frames(40); res.cafeView = { ...(await f.measure(${N})), ...(await f.drawn()) }; }
    // A/B no mesmo quadro: objetos do pacote P (sorveteria/cafeteria/produtos) visíveis × escondidos
    const P = /^pack:(gelato-case|icecream-sign|topping-bar|bistro-table|bistro-chair|espresso-machine|coffee-grinder|pastry-case|cafe-counter|coffee-sacks|pendant-lamp|product-shelf|grocery-shelf|display-fridge|food-)/;
    const views = Object.values(st.scene.entities).filter(e => P.test(e.primitive || '')).map(e => app.scenes.view(e.id)).filter(Boolean);
    const vis = on => { for (const v of views) v.root.visible = on; };
    const A = [], B = [];
    for (let k = 0; k < ${ROUNDS}; k++) { vis(true); await f.frames(10); A.push(await f.measure(${N})); vis(false); await f.frames(10); B.push(await f.measure(${N})); }
    vis(true);
    const med = (L, k) => { const a = L.map(x => x[k]).filter(v => v != null).sort((p, q) => p - q); return a.length ? a[a.length >> 1] : null; };
    res.ab = { objs: views.length, withP: { gpu: med(A, 'gpu'), cpu: med(A, 'cpu'), frame: med(A, 'frame') }, withoutP: { gpu: med(B, 'gpu'), cpu: med(B, 'cpu'), frame: med(B, 'frame') } };
    res.programs = [prog0, R.info.programs.length];
    return res;`, 600000);
  await page.screenshot({ path: `${outDir}/p_perf_mall_${Q}.png` });
  const bad = msgs.filter(m => /pageerror|\[error\]/.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: !bad.length && (!out.club || out.club.programs[0] === out.club.programs[1]), out, bad: bad.slice(0, 8) };
};
