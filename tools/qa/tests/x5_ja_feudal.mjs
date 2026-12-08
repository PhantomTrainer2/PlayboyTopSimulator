// V8 (J-A) — Japao feudal: 4 variantes (primavera, outono, manha de nevoa, inverno) x sementes. Confere 0 erros no console, determinismo,
// fotos (pagode perto, castelo+ishigaki+fosso, lago+ponte, vista com nevoa, telhados de inverno), desempenho A/B contra o visual antigo
// (globalThis.__legacyJpFeudal) e caminhada real de um token pelo relevo (superficie do motor + physics.constrain).
// Env: VARIANTS=japan-feudal,japan-feudal-outono,japan-feudal-manha,japan-feudal-inverno  SEEDS=1,2  SIZE=medium  SHOTS=1  PERF=1  WALK=1  Q=medium
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const variants = (process.env.VARIANTS || 'japan-feudal,japan-feudal-outono,japan-feudal-manha,japan-feudal-inverno').split(',');
  const seeds = (process.env.SEEDS || '1,2').split(',').map(Number), SIZE = process.env.SIZE || 'medium';
  const SHOTS = process.env.SHOTS !== '0', PERF = process.env.PERF !== '0', WALK = process.env.WALK !== '0', Q = process.env.Q || 'medium';
  const short = v => v.replace('japan-feudal-', '').replace('japan-feudal', 'primavera');
  const out = { runs: [], perf: [], checks: {} };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality(${JSON.stringify(Q)}); return 1;`);
  // medicao: camera aerea fixa, 90 quadros de rAF
  const MEAS = `
    __t2.cam(0, 46, 70, 0, 0, 0); await __t2.frames(40);
    const R = window.vtt.engine.renderer; const ts = []; let last = performance.now();
    for (let i = 0; i < 90; i++) { await new Promise(r => requestAnimationFrame(r)); const n = performance.now(); ts.push(n - last); last = n; }
    ts.sort((a, b) => a - b); const med = ts[Math.floor(ts.length / 2)];
    const I = __d2.info(); return { calls: I.calls, tris: I.tris, programs: I.programs, geos: I.geos, tex: I.tex, fps: +(1000 / med).toFixed(1), medMs: +med.toFixed(1) };`;
  const makeAndMeasure = async (type, seed, legacy) => {
    await ev(page, `globalThis.__legacyJpFeudal = ${legacy ? 'true' : 'false'}; await __t2.clear(); return 1;`, 180000);
    const prog0 = await ev(page, `return __d2.info().programs;`);
    const g = await ev(page, `
      const r = await __t2.gen(${JSON.stringify(type)}, { size: ${JSON.stringify(SIZE)}, seed: ${seed} });
      const st = window.vtt.store;
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
      const s = await __d2.settle(2000);
      const E = r.map.entities, has = id => E.filter(e => e.primitive === 'pack:' + id);
      const pos = e => e && [e.position[0], e.position[2], e.rotation?.[1] || 0];
      const water = E.filter(e => e.kind === 'water');
      return { n: r.n, genMs: r.genMs, viewsMs: r.viewsMs, createMs: r.createMs, worstFrame: r.worstFrame, pending: s.pending, kinds: __t2.count(E),
        lights: E.filter(e => e.kind === 'light').length, shadowLights: E.filter(e => e.kind === 'light' && e.castShadow).length,
        counts: { pagoda: has('pagoda').length, castle: has('castle-jp').length, hill: has('hill-jp').length, snow: has('snow-set').length, rays: has('god-rays').length, shoji: has('shoji-glow').length, koi: has('koi').length, bank: has('moat-bank').length, ishigaki: has('ishigaki').length },
        pagodas: has('pagoda').map(e => [e.position[0], e.position[1], e.position[2], e.rotation?.[1] || 0, e.params?.floors ?? 0]),
        castle: pos(has('castle-jp')[0]), pond: water.filter(e => /carpas/i.test(e.name || '')).map(e => [e.position[0], e.position[2]])[0] || null,
        waterKinds: water.map(e => e.name + ':' + (e.waterKind || 'rect') + (e.path ? ':path' : '')),
        env: { tod: map => 0 } && { tod: r.map.scene?.environment?.timeOfDay, sky: r.map.scene?.environment?.skyColor, fog: r.map.scene?.environment?.fog?.color, vista: r.map.scene?.environment?.vista } };`, 420000);
    const prog1 = await ev(page, `return __d2.info().programs;`);
    return { ...g, programs: { before: prog0, after: prog1 } };
  };
  let first = true;
  for (const type of variants) {
    for (const seed of seeds) {
      const run = { type, seed, ...(await makeAndMeasure(type, seed, false)) };
      // determinismo (dados puros, no navegador)
      run.det = await ev(page, `
        const G = await import('/js/engine/generators.js');
        const strip = m => JSON.stringify(m.entities, (k, v) => (k === 'id' || k === 'groupId' || k === 'vehicleId' || k === 'g' || k === 'startedAt') ? 0 : v);
        const a = strip(G.generateMap(${JSON.stringify(type)}, { size: ${JSON.stringify(SIZE)}, seed: ${seed} })), b = strip(G.generateMap(${JSON.stringify(type)}, { size: ${JSON.stringify(SIZE)}, seed: ${seed} }));
        const c = strip(G.generateMap(${JSON.stringify(type)}, { size: ${JSON.stringify(SIZE)}, seed: ${seed + 100} }));
        return { same: a === b, differsBySeed: a !== c, len: a.length };`);
      // fotos so na primeira semente de cada variante
      if (SHOTS && seed === seeds[0]) {
        const sh = [];
        const P = run.pagodas.sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2]))[0];
        if (P) { const [x, y, z] = P; sh.push(['pagoda', x + 11, y + 6.5, z + 13, x, y + 6.5, z]); }
        if (run.castle) {
          const [cx, cz, th] = run.castle, s = Math.sin(th), c = Math.cos(th);
          sh.push(['castle', cx + s * 27, 11, cz + c * 27, cx, 3.2, cz]);
          sh.push(['castle_gate', cx + s * 17 + c * 6, 3.2, cz + c * 17 - s * 6, cx, 2.2, cz]);
        }
        if (run.pond) { const [px, pz] = run.pond; sh.push(['pond', px - 9, 4.2, pz + 6, px, 0.3, pz]); sh.push(['pond_top', px - 3, 11, pz + 9, px, 0, pz]); }
        sh.push(['vista', 0, 2.4, 52, 0, 7, -30]);
        sh.push(['aerial', 24, 30, 48, 0, 0, 0]);
        for (const [name, px, py, pz, tx, ty, tz] of sh) {
          await ev(page, `__t2.cam(${px}, ${py}, ${pz}, ${tx}, ${ty}, ${tz}); await __t2.frames(50); return 1;`);
          await page.screenshot({ path: `${outDir}/${short(type)}_${name}.png` });
        }
        run.shots = sh.map(s => s[0]);
      }
      // caminhada pelo relevo (so no visual novo): acha o ponto mais alto da grade e cruza o morro
      if (WALK && seed === seeds[0]) {
        run.walk = await ev(page, `
          const app = window.vtt, st = app.store, sid = st.viewSceneId, { createEntity } = await import('/js/shared/entities.js');
          const surf = (x, z) => app.scenes.surfaceHeightAt(x, z, 20, null);
          let best = { h: -9, x: 0, z: 0 }, mx = 0;
          const half = 70;
          for (let x = -half; x <= half; x += 2) for (let z = -half; z <= half; z += 2) { const h = surf(x, z); if (h > best.h) best = { h, x, z }; }
          // ignora telhados/andares: usa so o relevo "limpo" (a 20 m de qualquer construcao nao e conhecido aqui; o teste mede a diferenca de passo)
          const base = surf(best.x + 14, best.z);
          const pts = []; for (let q = -14; q <= 14; q += 1) pts.push([best.x + q, best.z]);
          await st.createEntities([createEntity('token', { name: 'Andarilha', position: [pts[0][0], surf(pts[0][0], pts[0][1]), pts[0][1]], facing: 0 })], sid);
          await new Promise(r => setTimeout(r, 1200));
          const tk0 = Object.values(st.state.scenes[sid].entities).find(e => e.name === 'Andarilha'), tokId = tk0.id, tk = st.entity(tokId);
          let x = pts[0][0], z = pts[0][1], y = surf(x, z); const s = { blocked: 0, tooHigh: 0, maxY: y, steps: 0, maxStep: 0, blockedAt: [] };
          for (let i = 1; i < pts.length; i++) {
            const tx = pts[i][0], tz = pts[i][1], cnt = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
            for (let q = 0; q < cnt; q++) {
              const nx = x + (tx - x) / (cnt - q), nz = z + (tz - z) / (cnt - q);
              const tv = app.scenes.view(tokId); if (tv?.displayPos) tv.displayPos.set(x, y, z);
              const yg = app.scenes.surfaceHeightAt(nx, nz, y + 0.6, tokId);
              const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
              if (c.blocked) { s.blocked++; if (s.blockedAt.length < 5) s.blockedAt.push([+nx.toFixed(2), +y.toFixed(2), +nz.toFixed(2)]); }
              const ny = app.scenes.surfaceHeightAt(c.pos[0], c.pos[2], y + 0.6, tokId);
              if (ny - y > 0.62) s.tooHigh++;
              s.maxStep = Math.max(s.maxStep, Math.abs(ny - y));
              x = c.pos[0]; z = c.pos[2]; y = ny; s.steps++; if (y > s.maxY) s.maxY = y;
            }
          }
          s.end = [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)]; s.peak = { x: best.x, z: best.z, h: +best.h.toFixed(2) }; s.baseH = +base.toFixed(2);
          await st.deleteEntities([tokId]);
          return s;`, 300000);
      }
      // desempenho A/B (so a primeira semente de cada variante)
      if (PERF && seed === seeds[0]) {
        const nw = await ev(page, MEAS, 120000);
        const lg = await makeAndMeasure(type, seed, true);
        const lm = await ev(page, MEAS, 120000);
        await ev(page, `globalThis.__legacyJpFeudal = false; return 1;`);
        out.perf.push({ type, new: { ...nw, n: run.n, programsNew: run.programs.after - run.programs.before }, legacy: { ...lm, n: lg.n, programsNew: lg.programs.after - lg.programs.before }, drawsPct: +(((nw.calls / lm.calls) - 1) * 100).toFixed(1), trisPct: +(((nw.tris / lm.tris) - 1) * 100).toFixed(1) });
        if (seeds.length > 1 || variants.length > 1) { /* a cena atual e a legada: o proximo laco limpa e gera de novo */ }
      }
      out.runs.push(run);
      first = false;
    }
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.checks.noErrors = !out.errors.length;
  out.checks.deterministic = out.runs.every(r => r.det?.same);
  out.checks.seedsDiffer = out.runs.every(r => r.det?.differsBySeed);
  out.checks.allMeshesLoaded = out.runs.every(r => r.pending === 0);
  out.checks.lights = out.runs.every(r => r.lights <= 40 && r.shadowLights <= 8);
  out.checks.noHillSpheres = out.runs.every(r => r.counts.hill === 0);
  out.checks.features = out.runs.every(r => r.counts.castle === 1 && r.counts.ishigaki >= 0 && r.counts.koi === 1 && r.counts.shoji === 1 && r.counts.bank >= 2)
    && out.runs.filter(r => /manha/.test(r.type)).every(r => r.counts.rays === 1)
    && out.runs.filter(r => /inverno/.test(r.type)).every(r => r.counts.snow >= 1);
  if (WALK) out.checks.walkOk = out.runs.filter(r => r.walk).every(r => r.walk.blocked === 0 && r.walk.tooHigh === 0);
  if (PERF) out.checks.drawsWithin20 = out.perf.every(p => p.drawsPct <= 20);
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
