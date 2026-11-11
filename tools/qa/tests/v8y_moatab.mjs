// V8-Y (item 2): A/B do fosso NA MESMA PÁGINA e na mesma cidade (sem gerar de novo entre as variantes).
// Variantes: 'on' (fosso visível) e 'root' (a vista da água do fosso oculta: sai do pré-passe, do teste de
// "dentro d'água" e da malha). Por vista (do alto e da rua): pior quadro, p95, mediana, quadros > 100 ms, draw calls
// e passes renderer.render() por quadro. Além disso, 'wade': custo de CPU por quadro do teste de água
// (containsPoint de cada token × cada água visível, que o pré-passe da cena faz a cada quadro).
// Env: SIZE (large), SEED (4), FRAMES (150), VARIANTS (on,root,on,root). Saída: JSON em stdout.
import { mainEval, joinAsGM } from '../lib.mjs';

export default async ({ page, base }) => {
  const E = process.env, SIZE = E.SIZE || 'large', SEED = Number(E.SEED || 4), FR = Number(E.FRAMES || 150);
  const out = { size: SIZE, seed: SEED, frames: FR, variants: {} };
  await joinAsGM(page, base);
  const g = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createScene } = await import('/js/shared/entities.js');
    const { createInBatches } = await import('/js/ui/generatorDialog.js');
    const old = Object.keys(st.scene.entities);
    for (let i = 0; i < old.length; i += 400) await st.deleteEntities(old.slice(i, i + 400));
    const m = generateMap('medieval-city', { size: '${SIZE}', seed: ${SEED}, relief: 'hills', moat: 'on', cave: true });
    const r = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'Cidade A/B fosso' }) });
    await createInBatches(app, m.entities, r.id);
    st.viewScene(r.id);
    await app.socket.request('scene.activate', { id: r.id });
    await st.updateScene(r.id, { 'environment.timeOfDay': 11, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    await new Promise(res => setTimeout(res, 12000));
    return { n: m.entities.length, moat: !!m.city.moat, bridges: m.city.moat?.bridges ?? 0 };
  `, 900000);
  if (!g.ok) { out.error = g.e; return out; }
  Object.assign(out, g.r);

  // a água do fosso é a superfície 'path' de maior área (o anel envolve a muralha)
  const find = await mainEval(page, `
    const app = window.vtt; const ws = []; app.engine.scene.traverse(o => { if (o.isWaterSurface) ws.push(o); });
    const size = o => { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; return Math.max(b.max.x - b.min.x, b.max.z - b.min.z); };
    const det = ws.map(o => ({ shape: o.shape, kind: o.options?.waterKind, size: +size(o).toFixed(0), vis: o.visible }));
    const paths = ws.filter(o => o.shape === 'path').sort((x, y) => size(y) - size(x));
    window.__moat = paths.slice(0, 1);
    window.__moatViews = app.scenes.viewsOf('water').filter(v => v.water && window.__moat.includes(v.water));
    return { waters: ws.length, det, moatViews: window.__moatViews.length };
  `);
  out.water = find.ok ? find.r : find.e;

  const wade = async () => (await mainEval(page, `
    const app = window.vtt; const waters = app.scenes.viewsOf('water').filter(v => v.water && v.root.visible);
    const toks = [...app.scenes.tokens()]; const t0 = performance.now(); let hits = 0;
    for (let k = 0; k < 20; k++) for (const t of toks) { const p = t.displayPos; for (const v of waters) if (v.containsPoint(p.x, p.y + 0.1, p.z)) hits++; }
    return { ms: +((performance.now() - t0) / 20).toFixed(2), tokens: toks.length, waters: waters.length, hits };
  `)).r;

  const view = async (cam, tgt) => {
    const r = await mainEval(page, `
      const app = window.vtt, R = app.engine.renderer;
      app.cameras.setMode('orbit');
      app.engine.camera.position.set(${cam.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 2500));
      const dts = []; let last = performance.now(); const calls = []; let passes = 0;
      const orig = R.render; R.render = function (...a) { passes++; return orig.apply(this, a); };
      if (R?.info) R.info.autoReset = false;
      try {
        for (let k = 0; k < ${FR}; k++) {
          if (R?.info) R.info.reset();
          await new Promise(r => requestAnimationFrame(r));
          const now = performance.now(); dts.push(now - last); last = now;
          if (R?.info && k < 6) calls.push(R.info.render.calls);
        }
      } finally { R.render = orig; if (R?.info) R.info.autoReset = true; }
      const s = [...dts].sort((a, b) => a - b);
      return { worst: Math.round(s[s.length - 1]), p95: Math.round(s[Math.floor(s.length * 0.95)]), median: Math.round(s[s.length >> 1]), over100: dts.filter(d => d > 100).length, drawCalls: calls[calls.length - 1], passesPerFrame: +(passes / ${FR}).toFixed(2) };
    `, 300000);
    return r.ok ? r.r : { error: r.e };
  };
  // 'root': a view da água do fosso sai da cena (visible = false na raiz); 'on': volta
  const setMoat = async vis => (await mainEval(page, `(window.__moatViews || []).forEach(v => { v.root.visible = ${vis}; }); return (window.__moatViews || []).length;`)).r;
  const views = { topo: [[0, 170, 170], [0, 0, 0]], rua: [[0, 2.5, 60], [0, 2, 0]] };
  for (const variant of (E.VARIANTS || 'on,root,on,root').split(',')) {
    const vis = variant !== 'root';
    out.moatViewsSet = await setMoat(vis);
    const res = { wade: await wade() };
    for (const [vn, [c, t]] of Object.entries(views)) res[vn] = await view(c, t);
    (out.variants[variant] ||= []).push(res);
  }
  await setMoat(true);
  out.pass = Object.values(out.variants).every(arr => arr.every(v => Object.values(v).every(x => !x.error)));
  return out;
};
