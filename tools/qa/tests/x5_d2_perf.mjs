// V8 (D2) — desempenho ANTES/DEPOIS: taverna (tipo 'tavern'), torre avulsa ('tower') e vila medieval com barracas ('village').
// Mede desenhos, triângulos, GPU/CPU/quadro (p50) e programas numa vista externa e numa interna (taverna), numa vista
// da torre e em duas vistas da praça da vila. TAG=antes|depois (nome do arquivo de saída). Q=high.
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
import { writeFileSync } from 'node:fs';

export default async ({ page, outDir, base, msgs }) => {
  const TAG = process.env.TAG || 'run', Q = process.env.Q || 'high', SEED = Number(process.env.SEED || 5);
  const out = { tag: TAG, quality: Q, runs: {} };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality(${JSON.stringify(Q)}); await import('/js/build/towers.js'); try { await import('/js/build/tavern.js'); } catch (e) {} return 1;`);
  const cfgs = [['tavern', { size: 'medium', seed: SEED }], ['tower', { size: 'medium', seed: 3 }], ['village', { size: 'medium', seed: 7 }]];
  for (const [type, opts] of cfgs) {
    await ev(page, `await __t2.clear(); return 1;`, 120000);
    const g = await ev(page, `
      const G = await import('/js/engine/generators.js');
      const t0 = performance.now(); const m = G.generateMap(${JSON.stringify(type)}, ${JSON.stringify(opts)}); const genMs = Math.round(performance.now() - t0);
      const lights = m.entities.filter(e => e.kind === 'light');
      return { genMs, n: m.entities.length, lights: lights.length, shadowLights: lights.filter(l => l.castShadow).length, kinds: __t2.count(m.entities) };`);
    const mk = await ev(page, `
      const r = await __t2.gen(${JSON.stringify(type)}, ${JSON.stringify(opts)});
      const st = window.vtt.store;
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
      const s = await __d2.settle(2500);
      return { createMs: r.createMs, viewsMs: r.viewsMs, worstFrame: r.worstFrame, pending: s.pending };`, 300000);
    const run = { ...g, ...mk, views: {} };
    // vistas: caixa do prédio principal (grupo com mais paredes) ou do mapa
    const bx = await ev(page, `
      const ents = __d2.ents(); const cnt = {};
      for (const e of ents) if (e.kind === 'wall' && e.groupId) cnt[e.groupId] = (cnt[e.groupId] || 0) + 1;
      const gid = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || null;
      const b = __d2.box(gid);
      const stalls = ents.filter(e => e.primitive === 'pack:market-stall' || e.primitive === 'pack:market-tent').map(e => ({ id: e.id, p: e.position, prim: e.primitive, kind: e.params?.kind || e.params?.goods }));
      const towers = ents.filter(e => e.primitive === 'pack:castle-tower' || /^Porta da (torre|prisão)$/.test(e.name || '')).length;
      return { gid, b, stalls, towers };`);
    run.stallCount = bx.stalls.length; run.stallPrims = bx.stalls.reduce((a, s) => { a[s.prim] = (a[s.prim] || 0) + 1; return a; }, {}); run.towerDoors = bx.towers;
    const shots = [];
    const cx = (bx.b.x0 + bx.b.x1) / 2, cz = (bx.b.z0 + bx.b.z1) / 2, rad = Math.max(bx.b.x1 - bx.b.x0, bx.b.z1 - bx.b.z0, 8);
    if (type === 'tavern') {
      shots.push(['ext', cx + rad * 0.5, rad * 0.9, cz + rad * 1.35, cx, 2.5, cz]);
      shots.push(['int', bx.b.x0 + 1.3, 1.7, bx.b.z1 - 1.3, cx, 1.2, cz]);
    } else if (type === 'tower') {
      shots.push(['ext', cx + rad * 1.1, rad * 0.8, cz + rad * 1.6, cx, rad * 0.45, cz]);
    } else {
      // praça: média das barracas
      const st = bx.stalls; const ax = st.reduce((a, s) => a + s.p[0], 0) / (st.length || 1), az = st.reduce((a, s) => a + s.p[2], 0) / (st.length || 1);
      shots.push(['praca_alta', ax + 14, 14, az + 18, ax, 0.5, az]);
      if (st[0]) shots.push(['barraca', st[0].p[0] + 4, 2.2, st[0].p[2] + 5, st[0].p[0], 1.2, st[0].p[2]]);
    }
    for (const [name, px, py, pz, tx, ty, tz] of shots) {
      await ev(page, `__t2.cam(${px}, ${py}, ${pz}, ${tx}, ${ty}, ${tz}); await __t2.frames(45); return 1;`);
      const m = await ev(page, `return await __t2.measure(150);`, 120000);
      run.views[name] = m;
      await page.screenshot({ path: `${outDir}/${TAG}_${type}_${name}.png` });
    }
    out.runs[type] = run;
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  writeFileSync(`${outDir}/perf_${TAG}.json`, JSON.stringify(out, null, 1));
  out.pass = !out.errors.length;
  return out;
};
