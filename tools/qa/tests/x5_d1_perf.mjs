// V8 (D1, 5.1c) — desempenho: masmorra modular (média) contra a masmorra antiga 'dungeon' (média), com e sem o teto novo.
// Mede desenhos, triângulos, tempo de GPU/CPU e quadro numa vista INTERIOR (câmera dentro das 2 maiores salas, olhando
// para o centro), pois de cima só se vê o teto. SEED=7 Q=high
import { joinGMsys, T2, D1, ev } from './x5_d1_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const seed = Number(process.env.SEED || 7), Q = process.env.Q || 'high';
  const out = { seed, quality: Q, runs: {}, checks: {} };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D1);
  await ev(page, `await __t2.quality(${JSON.stringify(Q)}); return 1;`);
  const configs = [
    ['legacy-sem-teto', 'dungeon', true],
    ['dungeon-com-teto', 'dungeon', false],
    ['modular', 'dungeon-modular', false],
  ];
  for (const [tag, type, strip] of configs) {
    await ev(page, `await __t2.clear(); return 1;`, 120000);
    const g = await ev(page, `
      const st = window.vtt.store, app = window.vtt;
      const { map, ms } = await __t2.make(${JSON.stringify(type)}, { size: 'medium', seed: ${seed} });
      let ents = structuredClone(map.entities);
      if (${strip}) ents = ents.filter(e => e.primitive !== 'dungeon-ceiling');
      if (map.scene) { const s = { ...map.scene }; delete s.bounds; await st.updateScene(st.viewSceneId, Object.fromEntries(Object.entries(s).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).map(([kk, vv]) => [k + '.' + kk, vv]) : [[k, v]]))); }
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
      const t0 = performance.now();
      for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
      for (let i = 0; i < 600 && app.scenes.views.size < ents.length * 0.95; i++) await __t2.sleep(50);
      await __t2.sleep(2500);
      const lights = ents.filter(e => e.kind === 'light');
      return { genMs: ms, n: ents.length, createMs: Math.round(performance.now() - t0), lights: lights.length, shadowLights: lights.filter(l => l.castShadow).length, kinds: __t2.count(ents) };`, 240000);
    // duas vistas interiores: 2 maiores pisos
    const views = await ev(page, `
      const f = __d1.floors().map(x => ({ ...x, a: x.hw * x.hd })).sort((a, b) => b.a - a.a).slice(0, 2);
      return f.map(x => ({ x: x.x, z: x.z, hw: x.hw, hd: x.hd }));`);
    const m = [];
    for (const v of views) {
      await ev(page, `__t2.cam(${v.x - v.hw + 1}, 1.7, ${v.z - v.hd + 1}, ${v.x}, 1.3, ${v.z}); await __t2.frames(40); return 1;`);
      m.push(await ev(page, `return await __t2.measure(160);`, 120000));
    }
    const avg = k => +(m.reduce((a, r) => a + (r[k] ?? 0), 0) / m.length).toFixed(2);
    out.runs[tag] = { ...g, views: m.length, calls: avg('calls'), tris: avg('tris'), frame: avg('frame'), frame90: avg('frame90'), cpu: avg('cpu'), gpu: avg('gpu'), programs: m[0]?.programs, raw: m };
    await page.screenshot({ path: `${outDir}/d1_perf_${tag}.png` });
  }
  const L = out.runs['legacy-sem-teto'], M = out.runs['modular'], R = out.runs['dungeon-com-teto'];
  out.ratio = { callsModularVsLegacy: +(M.calls / L.calls).toFixed(2), framesModularVsLegacy: +(M.frame / L.frame).toFixed(2), gpuModularVsLegacy: L.gpu ? +(M.gpu / L.gpu).toFixed(2) : null };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  ok('modular: quadro ≤ 1,25× o da masmorra antiga (ou ≤ 18 ms)', M.frame <= L.frame * 1.25 || M.frame <= 18, out.ratio);
  ok('modular: desenhos ≤ 2,0× a antiga', M.calls <= L.calls * 2.0, out.ratio);
  ok('teto novo na masmorra antiga custa ≤ 15% do quadro', R.frame <= L.frame * 1.15 + 1, { R: R.frame, L: L.frame });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = Object.values(out.checks).every(v => v === true) && !out.errors.length;
  return out;
};
