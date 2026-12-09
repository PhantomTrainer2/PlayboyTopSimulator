// V8 (J-C, Fase 7) — Tóquio e cyberpunk: gera o mapa na cena, confere erros de console, determinismo, desempenho (A/B contra o
// último commit com HEAD=1) e tira as capturas pedidas. Um navegador por vez (trava do run.mjs).
// Env: TYPE=japan-modern|cyberpunk  SIZE=small|medium|large  SEED=3  STEPS=gen,det,perf,shots,bloom  Q=alta|ultra  HEAD=1 (baseline)
// Saídas: out/<pasta>/*.png e o JSON com { gen, det, perf, shots, bloom, errors, pass }.
import { writeFileSync } from 'node:fs';
import { setup, genScene, ev, cam, whiteFrac, errs } from './x5_jc_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

const HEAD_FILES = ['build/themeCity.js', 'build/cyberTowers.js', 'build/cyberBlocks.js', 'build/cyberAtmos.js', 'build/cyberBlockAssets.js', 'build/assetsAsia.js', 'engine/environment.js', 'engine/entities/windowView.js'];

export default async ({ page, base, outDir, msgs }) => {
  const TYPE = process.env.TYPE || 'cyberpunk', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3), Q = process.env.Q || 'alta';
  const STEPS = (process.env.STEPS || 'gen,det,perf,shots').split(','), HEAD = process.env.HEAD === '1';
  const out = { TYPE, SIZE, SEED, Q, HEAD, steps: STEPS, shots: [] };
  if (HEAD) out.swapped = await routeSwap(page, {}, HEAD_FILES.filter(f => !(TYPE === 'cyberpunk' && f === 'build/assetsAsia.js')));
  await setup(page, base, Q);
  const shot = async (name, p, t, settle = 2500) => {
    await cam(page, p, t, settle);
    const buf = await page.screenshot({ timeout: 150000 });
    writeFileSync(`${outDir}/${TYPE}_${SIZE}_s${SEED}_${HEAD ? 'head_' : ''}${name}.png`, buf);
    out.shots.push(name);
    return buf;
  };
  const g = await genScene(page, TYPE, SIZE, SEED);
  out.gen = { n: g.n, genMs: g.genMs, createMs: g.createMs, viewsMs: g.viewsMs, worstFrame: g.worstFrame, kinds: g.kinds, bounds: g.bounds, night: g.night };
  out.prims = Object.fromEntries(Object.entries(g.prims).filter(([k]) => /tokyo-tower|jp-mirror|jp-yokocho|jp-viaduct|cy-mega|cyber-tower|cyber-facade|cy-shack|steam|jp-sign|crosswalk|train-jp|cy-floors/.test(k)));
  await ev(page, `await window.__t.sleep(3000); return 1;`);
  const B = g.bounds, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2, S = B.size;
  // posições das peças novas (para as câmeras)
  out.ykNear = await ev(page, `const m = window.__t.map, y = m.entities.find(e => e.primitive === 'pack:jp-yokocho'); if (!y) return null; return m.entities.filter(e => e !== y && Math.hypot(e.position[0]-y.position[0], e.position[2]-y.position[2]) < 14).map(e => [e.kind, e.primitive, e.position.map(v=>+v.toFixed(1)), e.params && Object.keys(e.params).length ? 1 : 0]).slice(0, 40);`);
  const where = await ev(page, `const m = window.__t.map, f = id => m.entities.filter(e => e.primitive === 'pack:' + id).map(e => ({ p: e.position, r: e.rotation?.[1] || 0, params: e.params })); return { tower: f('tokyo-tower'), mirror: f('jp-mirror-tower'), yk: f('jp-yokocho'), via: f('jp-viaduct'), mega: f('cy-mega'), tw: f('cyber-tower') };`);
  out.where = { tower: where.tower[0] || null, mirror: where.mirror.length, yk: where.yk.length, via: where.via[0] || null, mega: where.mega.length, tw: where.tw.length };

  if (STEPS.includes('det')) { // mesma semente → mesmo mapa (posições e primitivas; ids aleatórios ficam de fora)
    out.det = await ev(page, `
      const G = await import('/js/engine/generators.js');
      const sig = m => { let h = 7; const L = m.entities.map(e => [e.kind, e.primitive || '', ...(e.position || []).map(v => Math.round(v * 100)), Math.round((e.rotation?.[1] || 0) * 100)].join(',')).sort(); for (const s of L.join('|')) h = (h * 31 + s.charCodeAt(0)) | 0; return { n: L.length, h }; };
      const a = sig(G.generateMap(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED} })), b = sig(G.generateMap(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED} }));
      const c = sig(G.generateMap(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED + 1} }));
      return { same: a.h === b.h && a.n === b.n, a, b, otherSeedDiffers: a.h !== c.h };`, 600000);
  }

  if (STEPS.includes('perf')) {
    const views = TYPE === 'cyberpunk'
      ? { street: [[cx + 4, 2.6, cz + 30], [cx, 9, cz - 10]], sky: [[cx + S * 0.18, 30, cz + S * 0.22], [cx, 40, cz - S * 0.1]] }
      : { street: [[cx + 4, 2.6, cz + 30], [cx, 5, cz - 10]], sky: [[cx + S * 0.18, 30, cz + S * 0.22], [cx, 20, cz - S * 0.1]] };
    out.perf = {};
    for (const [vn, [p, t]] of Object.entries(views)) { await cam(page, p, t, 2500); out.perf[vn] = await ev(page, `return await window.__t.measure(120);`, 300000); }
  }

  if (STEPS.includes('bloom') && TYPE === 'cyberpunk') {
    // antes/depois do bloom na mesma cena e câmera: "antes" = limiar 0,85 e força 0,32 (o que o cyberpunk usava); "depois" = o da cena
    out.bloom = [];
    const views = { sky: [[cx + S * 0.18, 30, cz + S * 0.22], [cx, 40, cz - S * 0.1]], street: [[cx + 4, 2.6, cz + 30], [cx, 9, cz - 10]], close: [[cx + 18, 10, cz + 28], [cx + 6, 14, cz + 6]] };
    for (const [vn, [p, t]] of Object.entries(views)) {
      await cam(page, p, t, 2500);
      for (const [lab, th, st] of [['antes', 0.85, 0.32], ['depois', 2.0, 0.22]]) {
        await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.bloomThreshold': ${th}, 'environment.bloomStrength': ${st} }); await window.__t.frames(25); return 1;`);
        const buf = await page.screenshot({ timeout: 150000 });
        writeFileSync(`${outDir}/${TYPE}_${SIZE}_s${SEED}_bloom_${vn}_${lab}.png`, buf);
        out.bloom.push({ view: vn, lab, th, st, ...(await whiteFrac(page, buf, [0.04, 0.12, 0.74, 0.95], 225)), whiter: (await whiteFrac(page, buf, [0.04, 0.12, 0.74, 0.95], 245)).white });
      }
    }
    await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.bloomThreshold': 2.0, 'environment.bloomStrength': 0.22 }); return 1;`);
  }

  if (STEPS.includes('shots')) {
    if (TYPE === 'japan-modern') {
      await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22, 'environment.sky': true }); await window.__t.sleep(2500); return 1;`);
      const T = where.tower[0];
      if (T) {
        const H = T.params.h, tx = T.p[0], tz = T.p[2];
        await shot('tower_close', [tx - H * 0.4, H * 0.16, tz + H * 0.62], [tx, H * 0.36, tz], 3500);
        const dx = cx - tx, dz = cz - tz, dl = Math.hypot(dx, dz) || 1;
        await shot('tower_street', [cx + dx / dl * 14, 2.2, cz + dz / dl * 14 + 6], [tx, H * 0.4, tz], 3500);
        await shot('tower_far', [cx, 22, cz + S * 0.3], [tx, H * 0.45, tz], 3500);
      } else out.noTower = true;
      const Y = where.yk[0];
      if (Y) { const a = Y.r, W = (lx, lz) => [Y.p[0] + lx * Math.cos(a) + lz * Math.sin(a), Y.p[2] - lx * Math.sin(a) + lz * Math.cos(a)]; const c0 = W(-10.5, 4.8), t0 = W(3, 3.5); await shot('yokocho_night', [c0[0], 1.8, c0[1]], [t0[0], 4.2, t0[1]], 3500); const c1 = W(-3, 6.2), t1 = W(1, 3.5); const c2 = W(-6, 9), t2 = W(-4, 2); await shot('yokocho_high', [c2[0], 6.5, c2[1]], [t2[0], 0.5, t2[1]], 2500); await shot('yokocho_facade', [c1[0], 1.7, c1[1]], [t1[0], 3.2, t1[1]], 2500); }
      const V = where.via[0];
      if (V) { await shot('viaduct_a', [V.p[0] - 14, 3.4, V.p[2] + 14], [V.p[0] + 6, 7.2, V.p[2]], 1500); await ev(page, `await window.__t.sleep(5000); return 1;`); await shot('viaduct_b', [V.p[0] + 8, 5.5, V.p[2] + 16], [V.p[0] - 2, 8, V.p[2]], 800); }
      // arranha-céus de vidro de dia
      await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13, 'environment.sky': true, 'weather.type': 'none' }); await window.__t.sleep(2500); return 1;`);
      const M = where.mirror[0];
      const mp = M ? M.p : [cx, 0, cz - S * 0.3];
      await shot('mirror_day_far', [cx, 24, cz + S * 0.3], [mp[0], 35, mp[2]], 3000);
      await shot('mirror_day_near', [mp[0] + 26, 8, mp[2] + 30], [mp[0], 26, mp[2]], 3000);
      await shot('city_day', [cx + S * 0.1, 40, cz + S * 0.42], [cx, 6, cz], 3000);
    } else {
      const Mg = where.mega[0];
      if (Mg) {
        await shot('mega_close', [Mg.p[0] + 30, 9, Mg.p[2] + 32], [Mg.p[0], 22, Mg.p[2]], 3500);
        await shot('mega_street', [Mg.p[0] + 22, 2.2, Mg.p[2] + 26], [Mg.p[0], 15, Mg.p[2]], 3500);
        await shot('mega_top', [Mg.p[0] + 40, 70, Mg.p[2] + 44], [Mg.p[0], 45, Mg.p[2]], 3500);
      } else out.noMega = true;
      await shot('skyline', [cx + S * 0.18, 30, cz + S * 0.22], [cx, 40, cz - S * 0.1]);
      await shot('street_wet', [cx + 3, 1.7, cz + 26], [cx + 2, 1.2, cz - 12]);
      if (Q !== 'ultra') { await ev(page, `await window.__t.quality('ultra'); return 1;`); await shot('street_wet_ultra', [cx + 3, 1.7, cz + 26], [cx + 2, 1.2, cz - 12], 4000); await ev(page, `await window.__t.quality('${Q}'); return 1;`); }
      await shot('plaza_neon', [cx - 10, 4, cz + 18], [cx + 6, 6, cz - 4]);
    }
  }
  out.errors = errs(msgs);
  out.pass = out.errors.length === 0 && (!out.det || out.det.same);
  return out;
};
