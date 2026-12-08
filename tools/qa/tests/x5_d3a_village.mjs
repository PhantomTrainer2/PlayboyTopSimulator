// V8 (D3a) — vila medieval: small/medium/large × sementes (sem erros), fotos (visão geral, rua, praça, ferreiro, casa), custo vs gerador antigo
// (__legacyVillage), caminhada real do token (praça → ponte → porta → dentro de casa), tetos/andares, luz Golden Hour, programas.
// Env: SIZES=small,medium,large  SEEDS=1,2,3  SHOTS_SEED=1
import { joinGMsys, T2, D2, ev, genMap } from './x5_d2_lib.mjs';

// Altura do terreno (sem telhados) para posicionar câmeras: gera o mesmo mapa no Node (determinístico) e amostra os tiles de altura como o motor.
const JS = new URL('../../../public/js/', import.meta.url);
async function nodeMap(seed) {
  const G = await import(new URL('engine/generators.js', JS));
  await import(new URL('build/establishments.js', JS)); await import(new URL('build/monsterCamp.js', JS)); await import(new URL('build/city.js', JS)); await import(new URL('build/medievalVillage.js', JS));
  const w = console.warn; console.warn = () => {}; let m; try { m = G.generateMap('village', { size: 'medium', seed, relief: 'hills' }); } finally { console.warn = w; }
  const t = m.entities.find(e => e.kind === 'terrain'), R = t.res, size = t.size, step = size / (R - 1), minX = t.center[0] - size / 2, minZ = t.center[1] - size / 2, mh = Number(t.maxHeight) || 3, hR = mh * 1.25, hO = -mh * 0.25 + 0.01, H = new Float32Array(R * R);
  for (const [key, tl] of Object.entries(t.tiles || {})) { const [ti, tj] = key.split('_').map(Number), hb = Buffer.from(tl.h, 'base64'); for (let jj = 0; jj < 32; jj++) for (let ii = 0; ii < 32; ii++) { const i = ti * 32 + ii, j = tj * 32 + jj; if (i < R && j < R) H[j * R + i] = hb[jj * 32 + ii] / 255 * hR + hO; } }
  const sy = (x, z) => { const fx = (x - minX) / step, fz = (z - minZ) / step; if (fx < 0 || fz < 0 || fx > R - 1 || fz > R - 1) return 0; const i = Math.min(R - 2, Math.floor(fx)), j = Math.min(R - 2, Math.floor(fz)), tx = fx - i, tz = fz - j, a = H[j * R + i], b = H[j * R + i + 1], c = H[(j + 1) * R + i], d = H[(j + 1) * R + i + 1]; return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz; };
  return { city: m.city, sy };
}

export default async ({ page, outDir, base, msgs }) => {
  const SIZES = (process.env.SIZES || 'small,medium,large').split(','), SEEDS = (process.env.SEEDS || '1,2,3').split(',').map(Number), SS = Number(process.env.SHOTS_SEED || 1);
  const out = { runs: [], checks: {} };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); return 1;`);
  const prog0 = await ev(page, `return __d2.info().programs;`);
  const errCount = () => msgs.filter(m => /pageerror|\[error\]/i.test(m)).length;
  const e0 = errCount();
  // ---- A/B medium seed SS: gerador antigo (custo de base)
  const measureAt = async () => ev(page, `__t2.cam(0, 38, 62, 0, 0, 0); await __t2.frames(40); return await __t2.measure(150);`, 120000);
  await ev(page, `await __t2.clear(); globalThis.__legacyVillage = true; return 1;`, 120000);
  const lg = await genMap(page, 'village', { size: 'medium', seed: SS, relief: 'hills' });
  out.legacy = { gen: lg, perf: await measureAt() };
  await ev(page, `globalThis.__legacyVillage = false; await __t2.clear(); return 1;`, 120000);
  for (const size of SIZES) for (const seed of SEEDS) {
    const eb = errCount(), t0 = Date.now(), fallBase = await page.evaluate(() => document.body.innerText.split(String.fromCharCode(10)).filter(l => /caiu de/.test(l)).length);   // quedas do __t2.clear() do mapa anterior (terreno some antes das pessoas) não contam
    const g = await genMap(page, 'village', { size, seed, relief: 'hills' });
    const run = { size, seed, ...g, ms: Date.now() - t0 };
    if (size === 'medium' || seed === SS) { run.perf1 = await measureAt(); await ev(page, `await __d2.sleep(2500); return 1;`); run.perf = await measureAt(); }
    if (seed === SS) await page.screenshot({ path: `${outDir}/overview_${size}.png` });
    // pessoas no ar: token com o pé mais de 0,6 m acima do chão/piso sob ele (cairia ao ser criado: "caiu de X m")
    run.floating = await ev(page, `const app = window.vtt, out = []; for (const e of Object.values(app.store.scene.entities)) { if (e.kind !== 'token') continue; const y = e.position[1], g = app.scenes.surfaceHeightAt(e.position[0], e.position[2], y + 0.3, e.id); if (y - g > 0.6) out.push([e.name, +y.toFixed(2), +g.toFixed(2), +e.position[0].toFixed(1), +e.position[2].toFixed(1)]); } return out.slice(0, 8);`);
    run.fallLines = await page.evaluate(() => document.body.innerText.split(String.fromCharCode(10)).filter(l => /caiu de/.test(l))); run.chatFalls = run.fallLines.length - fallBase;
    run.errors = errCount() - eb;
    out.runs.push(run);
    await ev(page, `await __t2.clear(); await __d2.sleep(2500); return 1;`, 180000);
  }
  // ---- fotos e testes na medium seed SS (se não estiver carregada, gera de novo)
  await ev(page, `await __t2.clear(); return 1;`, 180000);
  await genMap(page, 'village', { size: 'medium', seed: SS, relief: 'hills' });
  const NM = await nodeMap(SS);
  const info = await ev(page, `
    const app = window.vtt, sc = app.store.scene;
    const sun = app.engine.environment?.sun || app.environment?.sun;
    return { sun: sun ? [sun.color.r, sun.color.g, sun.color.b].map(v => +v.toFixed(3)) : null, grid: sc.grid, env: sc.environment };`, 120000);
  info.city = NM.city;
  out.info = { sun: info.sun, grid: info.grid, env: info.env, counts: info.city.counts, wanted: info.city.wanted, placed: info.city.placed, size: info.city.size };
  const C = info.city, main = C.roads[0].pts;
  const at = async (x, z) => NM.sy(x, z);
  const shot = async (name, p, t) => { await ev(page, `__t2.cam(${p[0]}, ${p[1]}, ${p[2]}, ${t[0]}, ${t[1]}, ${t[2]}); await __t2.frames(45); return 1;`); await page.screenshot({ path: `${outDir}/${name}.png` }); };
  let ia = 0; for (let i = 0; i < main.length; i++) if (Math.hypot(main[i][0], main[i][1]) > 22) { ia = i; break; }
  const a = main[ia], b = main[Math.min(main.length - 1, ia + 4)], ya = await at(a[0], a[1]);
  await shot('street', [a[0], ya + 1.7, a[1]], [b[0], ya + 1.5, b[1]]);
  await shot('square', [-11, (await at(-11, 11)) + 5.5, 11.5], [2, (await at(0, 0)) + 1.0, -2]);
  await shot('square_low', [10, (await at(10, 10)) + 1.7, 10], [-3, (await at(0, 0)) + 1.6, -3]);
  const smith = C.buildings.find(x => x.type === 'casa-C');
  if (smith) {
    const ys = await at(smith.x, smith.z), d = smith.doorOut, k = smith.door;
    const fr = (h, dist, up, side) => { const n = Math.hypot(h.doorOut[0] - h.door[0], h.doorOut[1] - h.door[1]) || 1, nx = (h.doorOut[0] - h.door[0]) / n, nz = (h.doorOut[1] - h.door[1]) / n; return [h.x + nx * dist - nz * side, up, h.z + nz * dist + nx * side]; };
    const fp = fr(smith, 15, 0, 5); await shot('blacksmith', [fp[0], ys + 7, fp[2]], [smith.x, ys + 1.2, smith.z]);
    await shot('blacksmith_in', [k[0] - (d[0] - k[0]) * 0.5, ys + 1.6, k[1] - (d[1] - k[1]) * 0.5], [smith.x, ys + 1.0, smith.z]);
  }
  const hp = C.hill; await shot('hill', [hp.x - 30, (await at(hp.x, hp.z)) + 12, hp.z + 24], [hp.x, (await at(hp.x, hp.z)) + 6, hp.z]);
  if (C.bridge) await shot('bridge', [C.bridge.x - 7, (await at(C.bridge.x, C.bridge.z)) + 3.2, C.bridge.z + 8], [C.bridge.x, (await at(C.bridge.x, C.bridge.z)) + 0.8, C.bridge.z]);
  const hs = C.buildings.filter(x => /^casa-[AB]$/.test(x.type));
  for (const h of [hs.find(x => x.type === 'casa-A'), hs.find(x => x.type === 'casa-B')].filter(Boolean)) {
    const y = await at(h.x, h.z), d = h.doorOut, k = h.door;
    const n = Math.hypot(d[0] - k[0], d[1] - k[1]) || 1, nx = (d[0] - k[0]) / n, nz = (d[1] - k[1]) / n;
    await shot('house_' + h.type, [h.x + nx * 14 - nz * 5, y + 6.5, h.z + nz * 14 + nx * 5], [h.x, y + 1.6, h.z]);
  }
  // ---- caminhada real (física do motor): praça → fim da estrada principal (cruza a ponte) e praça → porta → dentro de casa
  const target = hs.find(x => x.road === 'main') || hs[0];
  out.walkTarget = target ? { kind: target.type, road: target.road, door: target.door } : null;
  out.walk = await ev(page, `
    const app = window.vtt, st = app.store, sid = st.viewSceneId, C = ${JSON.stringify({ roads: C.roads.map(r => ({ kind: r.kind, pts: r.pts })), tgt: target, bridge: C.bridge })};
    const { createEntity } = await import('/js/shared/entities.js');
    const surf = (x, z, y = 30) => app.scenes.surfaceHeightAt(x, z, y, null);
    await st.createEntities([createEntity('token', { name: 'Andarilha', position: [0, surf(0, 0) + 8, 0], facing: 0 })], sid);
    await new Promise(r => setTimeout(r, 1500));
    const tokId = Object.values(st.state.scenes[sid].entities).find(e => e.name === 'Andarilha')?.id, tk = st.entity(tokId);
    const walk = (pts, y0) => {
      let x = pts[0][0], z = pts[0][1], y = y0 ?? surf(x, z, 30);
      const s = { blocked: 0, tooHigh: 0, maxY: y, steps: 0, at: [] };
      for (let i = 1; i < pts.length; i++) {
        const tx = pts[i][0], tz = pts[i][1], cnt = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
        for (let q = 0; q < cnt; q++) {
          const nx = x + (tx - x) / (cnt - q), nz = z + (tz - z) / (cnt - q);
          const tv = app.scenes.view(tokId); if (tv?.displayPos) tv.displayPos.set(x, y, z);
          const yg = surf(nx, nz, y + 0.6);
          const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
          if (c.blocked) { s.blocked++; if (s.at.length < 5) s.at.push([+nx.toFixed(2), +y.toFixed(2), +nz.toFixed(2), i]); }
          const ny = surf(c.pos[0], c.pos[2], y + 0.6);
          if (ny - y > 0.62) s.tooHigh++;
          x = c.pos[0]; z = c.pos[2]; y = ny; s.steps++; if (y > s.maxY) s.maxY = y;
        }
      }
      s.end = [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)]; return s;
    };
    const main = C.roads[0].pts, near = (p) => { let bi = 0, bd = 1e9; main.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; bi = i; } }); return bi; };
    // ponto de partida: no eixo da estrada, a ≥ 5,5 m do centro da praça (poço no meio) e do lado para onde se vai
    const sideI = (sg) => { let bi = -1; main.forEach((q, i) => { if (Math.hypot(q[0], q[1]) >= 5.5 && Math.abs(q[0]) < 9 && Math.sign(q[0]) === sg && (bi < 0 || Math.hypot(q[0], q[1]) < Math.hypot(main[bi][0], main[bi][1]))) bi = i; }); return bi; };
    const iB = C.bridge ? near([C.bridge.x, C.bridge.z]) : main.length - 1, res = {};
    const sgB = Math.sign(main[iB][0]) || 1, i0 = sideI(sgB), S0 = main[i0], far = iB >= i0 ? main.length - 1 : 0, step = far > i0 ? 1 : -1, leg = [S0];
    for (let i = i0; step > 0 ? i <= far : i >= far; i += step * 2) leg.push(main[i]);
    res.road = walk(leg, surf(S0[0], S0[1])); res.roadEnd = main[far]; res.bridgeCrossed = C.bridge ? (step > 0 ? iB <= far : iB >= far) : null;
    if (C.tgt) {
            const t = C.tgt, ib = near(t.doorOut), i1 = sideI(Math.sign(main[ib][0]) || 1), S1 = main[i1], pts = [S1];
      { const dr = Object.values(st.scene.entities).find(e => e.kind === 'door' && e.a && Math.hypot((e.a[0] + e.b[0]) / 2 - t.door[0], (e.a[1] + e.b[1]) / 2 - t.door[1]) < 1.3); res.doorFound = !!dr; if (dr) { await st.updateEntity(dr.id, { state: 'open' }); await new Promise(r => setTimeout(r, 600)); } }
      for (let i = i1; i !== ib; i += (ib > i1 ? 1 : -1)) pts.push(main[i]);
      pts.push(main[ib], t.doorOut, t.door, [t.door[0] + (t.door[0] - t.doorOut[0]) * 1.2, t.door[1] + (t.door[1] - t.doorOut[1]) * 1.2]);
      const r = walk(pts, surf(S1[0], S1[1])); res.house = r; res.houseInside = Math.hypot(r.end[0] - t.x, r.end[2] - t.z);
    }
    return res;`, 600000);
  // ---- prédio da casa alvo: entidades por tipo e níveis
  out.levels = await ev(page, `
    const st = window.vtt.store, C = ${JSON.stringify(target ? { x: target.x, z: target.z } : {})};
    const all = Object.values(st.scene.entities), w = all.find(e => e.kind === 'wall' && e.groupId && Math.hypot((e.a[0] + e.b[0]) / 2 - C.x, (e.a[1] + e.b[1]) / 2 - C.z) < 6), gid = w?.groupId;
    const ents = all.filter(e => gid && e.groupId === gid);
    const roofs = ents.filter(e => e.roof || e.extra?.roof || e.primitive === 'roof' || /roof/.test(e.primitive || ''));
    const lv = [...new Set(ents.map(e => e.level ?? 0))].sort();
    // ocultar telhado (botão do mestre): todas as peças com roof (telhado do motor + kit do telhado da vila) entram no conjunto oculto
    const rf = ents.filter(e => e.roof);
    for (const e of rf) await st.updateEntity(e.id, { roofHidden: true });
    await new Promise(r => setTimeout(r, 500));
    const hid = window.vtt.levels._compute(), roofHides = rf.length > 0 && rf.every(e => hid.has(e.id));
    for (const e of rf) await st.updateEntity(e.id, { roofHidden: false });
    return { roofHides, roofEntities: rf.length, n: ents.length, roofs: roofs.length, levels: lv, kinds: ents.reduce((a, e) => { a[e.kind] = (a[e.kind] || 0) + 1; return a; }, {}) };`);
  out.progs = { before: prog0, after: await ev(page, `return __d2.info().programs;`) };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(e0, e0 + 15);
  const med = out.runs.find(r => r.size === 'medium' && r.perf);
  out.vs = med && out.legacy.perf ? { callsNew: med.perf.calls, callsOld: out.legacy.perf.calls, ratioCalls: +(med.perf.calls / out.legacy.perf.calls).toFixed(2), frameNew: med.perf.frame, frameOld: out.legacy.perf.frame, trisNew: med.perf.tris, trisOld: out.legacy.perf.tris } : null;
  out.checks.noFalls = out.runs.every(r => !r.chatFalls);
  out.checks.noFloating = out.runs.every(r => !r.floating?.length);
  out.checks.noErrors = !out.errors.length;
  out.checks.walkRoad = out.walk.road.blocked === 0 && out.walk.road.tooHigh === 0;
  out.checks.walkHouse = !out.walk.house || (out.walk.house.blocked <= 2 && out.walk.houseInside < 6);
  out.checks.drawCalls = !out.vs || out.vs.ratioCalls <= 1.25;
  out.checks.roofHide = !!out.levels.roofHides && out.levels.roofEntities >= 2;
  out.checks.sun = !!(info.sun && info.sun[0] > info.sun[2]);
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
