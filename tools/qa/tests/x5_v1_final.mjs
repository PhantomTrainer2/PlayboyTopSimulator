// V8 (V1) — verificação final: desenhos por quadro medidos (onAfterRender), máscaras exatas, instâncias perdidas, pisoteio, troca de preset em jogo,
// campo do mestre (contagem x ffCount + print). MAP=village. Prints: fin-field.png
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup, genMap, routeOrigV1 } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await routeOrigV1(page); await joinAsGM(page, base); await setup(page, { Q: 'alta' });
  const out = {}; out.gen = await genMap(page, process.env.MAP || 'village', 7); out.wait = await settleWarm(page, 60000);
  const camTo = (pos, tgt, wait = 4000) => ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); return 1;`, 30000);
  // 1) desenhos da flora por quadro (contador onAfterRender em cada malha flora-*), 3 vistas
  out.draws = {};
  for (const [n, pos, tgt] of [['low', [8, 1.7, 12], [0, 0.5, 0]], ['top', [0.1, 45, 0.1], [0, 0, 0]], ['mid', [-20, 9, 25], [0, 0, 0]]]) {
    await camTo(pos, tgt, 3500);
    out.draws[n] = await ev(page, `
      const app = window.vtt, R = app.engine.renderer, tv = app.scenes.viewsOf('terrain')[0];
      let cnt = 0; const ms = tv.flora.layers.map(L => L.mesh); const old = ms.map(m => m.onAfterRender);
      ms.forEach(m => { m.onAfterRender = () => { cnt++; }; });
      R.info.autoReset = false; R.info.reset();
      let fr = 0; await new Promise(res => { const f = () => { if (++fr >= 40) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
      const r = { floraDrawsPerFrame: +(cnt / fr).toFixed(2), totalCallsPerFrame: +(R.info.render.calls / fr).toFixed(1), frames: fr };
      ms.forEach((m, i) => { m.onAfterRender = old[i]; }); return r;`, 60000);
  }
  // 2) máscaras + instâncias perdidas no estado estável (vista de cima, raio cheio)
  await camTo([0.1, 14, 18], [0, 0, 0], 7000);
  out.lost = await ev(page, `const fl = window.vtt.scenes.viewsOf('terrain')[0].flora; fl._lost = 0; fl.invalidateAll(); await new Promise(r => setTimeout(r, 12000)); const s = fl.stats(); const LS = ['ground', 'tuft', 'tall', 'reed', 'fern', 'bush', 'weed', 'rock', 'cup', 'spike', 'bouquet', 'jp', 'small']; const cur = {}; let curTot = 0; for (const c of fl.cells.values()) for (let li = 0; li < 13; li++) { const l = Math.max(0, (c.counts[li] || 0) - (c.pages[li] ? c.pages[li].length * 32 : 0)); if (l) { cur[LS[li]] = (cur[LS[li]] || 0) + l; curTot += l; } } return { lostNow: curTot, lostNowByLayer: cur, instances: s.instances, pending: s.pending, hwm: Object.fromEntries(fl.layers.map(L => [L.name, L.hwm + '/' + L.pages])) };`, 60000);
  out.masks = await ev(page, `
    const tv = window.vtt.scenes.viewsOf('terrain')[0], fl = tv.flora; let total = 0; const bad = { ng: 0, splat: 0, water: 0 }, worst = [];
    for (const L of fl.layers) {
      if (L.name === 'jp') continue; const A = L.off.array;
      for (let i = 0; i < L.hwm * 32; i++) {
        const x = A[i * 4]; if (!(x < 1e6)) continue; const z = A[i * 4 + 1]; total++;
        if (tv._ng?.some(q => fl._ngHit(q, x, z))) bad.ng++;
        if (L.name !== 'reed') { const w = tv._layerWeightAt(x, z, 0); if (w < 0.02) { bad.splat++; if (worst.length < 4) worst.push([L.name, +x.toFixed(1), +z.toFixed(1), +w.toFixed(3)]); } }
        const lv = fl._waterLevel(x, z), gy = tv.surfaceHeightAt(x, z); if (lv !== null && gy !== null && lv - gy > 0.05 && L.name !== 'reed' && L.name !== 'tall') bad.water++;
      }
    }
    return { total, bad, worst };`);
  // 3) pisoteio: um token atravessa o capim (o displayPos desliza) e depois para
  out.trample = await ev(page, `
    const app = window.vtt, st = app.store; const { GRASS_SHARED } = await import('/js/engine/nature.js');
    const tid = Object.values(st.scene?.entities || st.state?.scene?.entities || {}).find(e => e.kind === 'token')?.id; if (!tid) return { error: 'sem token' };
    const tv = app.scenes.tokens().find(v => v.e.id === tid); const log = [];
    const T = performance.now(); let go = true;
    app.frameHooks.push(() => { const t = (performance.now() - T) / 1000; if (!go) return; const a = GRASS_SHARED.uTramplePositions.value, c = GRASS_SHARED.uTrampleCount.value; let mw = 0; for (let i = 0; i < c; i++) { mw = Math.max(mw, a[i].w); } log.push([+t.toFixed(2), c, +mw.toFixed(2), +tv.displayPos.x.toFixed(1), +tv.displayPos.z.toFixed(1)]); });
    await st.updateEntity(tid, { position: [10, tv.e.position[1], 10] }); await new Promise(r => setTimeout(r, 2500));
    await st.updateEntity(tid, { position: [14, tv.e.position[1], 10] }); await new Promise(r => setTimeout(r, 4500));
    go = false; const sample = log.filter((_, i) => i % 12 === 0);
    return { n: log.length, maxW: Math.max(...log.map(l => l[2])), maxCount: Math.max(...log.map(l => l[1])), endCount: log[log.length - 1][1], endW: log[log.length - 1][2], sample: sample.slice(0, 14) };`, 60000);
  // 4) troca de preset em jogo (alta -> media -> alta): programas novos e pior quadro
  out.preset = await ev(page, `
    const app = window.vtt, R = app.engine.renderer, E = app.engine; const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    const run = async (name) => { const p0 = R.info.programs.length; const fts = []; let last = performance.now(); const off = E.onUpdate(() => { const n = performance.now(); fts.push(n - last); last = n; }, 1e9);
      E.applyGraphics({ ...QUALITY_PRESETS[name] }); await new Promise(r => setTimeout(r, 6000)); if (off) off(); const sorted = [...fts].sort((a, b) => a - b);
      const fl = app.scenes.viewsOf('terrain')[0].flora;
      return { name, newPrograms: R.info.programs.length - p0, worst: +Math.max(...fts).toFixed(1), p99: +sorted[Math.floor(sorted.length * 0.99)].toFixed(1), frames: fts.length, radius: fl.R, density: +fl.D.toFixed(2) }; };
    return [await run('media'), await run('alta')];`, 90000);
  await setup(page, { Q: 'alta' });
  // 5) campo do mestre: ponto aberto (peso da grama alto, sem árvores/estruturas), contagem x ffCount, print baixo
  out.field = await ev(page, `
    const app = window.vtt, st = app.store; const tv = app.scenes.viewsOf('terrain')[0], fl = tv.flora; fl._trees();
    const { createEntity } = await import('/js/shared/entities.js'); const { ffCount } = await import('/js/build/flowerField.js');
    let pick = null;
    for (let x = -50; x <= 50 && !pick; x += 5) for (let z = -50; z <= 50 && !pick; z += 5) {
      let ok = true; for (let a = 0; a < 12 && ok; a++) { const px = x + Math.cos(a / 12 * 6.283) * 6, pz = z + Math.sin(a / 12 * 6.283) * 6; if (tv._layerWeightAt(px, pz, 0) < 0.9 || fl._shadeAt(px, pz) > 0.02 || (tv._ng || []).some(q => fl._ngDist(q, px, pz) < 3)) ok = false; }
      if (ok && fl._shadeAt(x, z) < 0.02 && !(tv._ng || []).some(q => fl._ngDist(q, x, z) < 3)) pick = [x, z];
    }
    if (!pick) return { error: 'sem ponto aberto' };
    const params = { shape: 'round', w: 10, d: 10, density: 6, palette: 'mix', seed: 11 };
    const ent = createEntity('prop', { name: 'Campo teste', primitive: 'flowerfield', params, position: [pick[0], tv.surfaceHeightAt(pick[0], pick[1]) || 0, pick[1]], collider: 'none', castShadow: false, receiveShadow: true, surface: 'grass', noCompanions: true });
    await st.createEntity(ent); await new Promise(r => setTimeout(r, 1000));
    const c = window.vtt.engine.camera; app.cameras.setMode('orbit'); c.position.set(pick[0] + 7, 3.2, pick[1] + 9); app.cameras.controls.target.set(pick[0], 0.2, pick[1]); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 6000));
    let n = 0; for (const L of fl.layers) { if (!['cup', 'spike', 'bouquet', 'small', 'jp'].includes(L.name)) continue; const A = L.off.array; for (let i = 0; i < L.hwm * 32; i++) { const x = A[i * 4]; if (x < 1e6 && Math.hypot(x - pick[0], A[i * 4 + 1] - pick[1]) <= 5) n++; } }
    return { pick, flowersInField: n, ffCount: ffCount(params) };`, 90000);
  await page.screenshot({ path: `${outDir}/fin-field.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return out;
};
