// V5 pacote F — itens 6 (terreno sem limite), 46 (grama controlável/editável) e 45 (sem grama dentro das casas).
//  1) vila gerada (terreno 60 m): blocos da malha com LOD, nenhuma lâmina de grama dentro de piso/casa;
//  2) ✂️ cortar grama e 📏 grama alta pelo pincel → sincroniza (campo 'g' dos blocos) e some/cresce de verdade;
//  3) pincel além da borda AMPLIA o terreno: a estrada pintada continua no mesmo lugar (mesmo passo);
//  4) "📐 Área" para 800 m mantendo a pintura; prints de cima.
import { mainEval, joinAsGM } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS);
  const out = {};
  const shot = async (name) => { await page.waitForTimeout(300); await page.screenshot({ path: `${outDir}/${name}.png` }); };
  await mainEval(page, `await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 13, 'environment.timeSpeed': 0 });`);

  // ---------------- 1) vila: grama fora das casas
  out.village = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    await f.gen('village', { size: 'small', seed: 5 });
    await f.hideRoofs(true);
    await f.sleep(6000);
    const v = f.app.scenes.viewsOf('terrain')[0];
    const { noGrassRect } = await import('/js/engine/terrain.js');
    // câmera sobre uma casa para ativar os blocos de grama dali
    const fl = Object.values(st.scene.entities).find(e => e.primitive === 'floor' && e.groupId && (e.params?.w || 0) * (e.params?.d || 0) > 12);
    f.cam(fl.position[0] + 7, 9, fl.position[2] + 9, fl.position[0], 0, fl.position[2]);
    await f.sleep(2500); await f.frames(30);
    const rects = Object.values(st.scene.entities).map(noGrassRect).filter(Boolean);
    let blades = 0, inside = 0;
    // V8: a grama agora vive em camadas globais do anel (v.flora.layers[].off/rnd), não mais em blocos v.gch[].mesh
    const flo = function* (v) { for (const L of v.flora?.layers || []) { const o = L.off.array, r = L.rnd.array, n = L.geo.instanceCount; for (let k = 0; k < n; k++) if (o[k * 4] < 1e6) yield { x: o[k * 4], z: o[k * 4 + 1], rh: 0.5 + 2 * r[k * 4 + 1] / 255 }; } };
    for (const { x, z } of flo(v)) {
      blades++;
      if (rects.some(q => { const dx = x - q.cx, dz = z - q.cz, u = dx * q.c - dz * q.s, w = dx * q.s + dz * q.c; return Math.abs(u) <= q.hw - 0.05 && Math.abs(w) <= q.hd - 0.05; })) inside++;
    }
    return { stats: v.stats(), blades, inside, rects: rects.length };`, 150000)).r;
  await shot('v5f_village_grass');

  // ---------------- 2) cortar grama / grama alta (pincel)
  out.cut = (await mainEval(page, `
    const f = window.__f, st = f.app.store, tool = f.app.terrain.tool, v = tool.view;
    // ponto de grama longe de casas
    let px = null, pz = null;
    const { noGrassRect } = await import('/js/engine/terrain.js');
    const rects = Object.values(st.scene.entities).map(noGrassRect).filter(Boolean);
    for (let k = 0; k < 400 && px === null; k++) {
      const x = v.minX + 6 + Math.random() * (v.size - 12), z = v.minZ + 6 + Math.random() * (v.size - 12);
      if (v._layerWeightAt(x, z, 0) > 0.9 && !rects.some(q => Math.abs(x - q.cx) < q.hw + 5 && Math.abs(z - q.cz) < q.hd + 5)) { px = x; pz = z; }
    }
    f.cam(px + 4, 4, pz + 4, px, 0, pz);
    await f.sleep(2500); await f.frames(20);
    // V8: a grama agora vive em camadas globais do anel (v.flora.layers[].off/rnd), não mais em blocos v.gch[].mesh
    const flo = function* (v) { for (const L of v.flora?.layers || []) { const o = L.off.array, r = L.rnd.array, n = L.geo.instanceCount; for (let k = 0; k < n; k++) if (o[k * 4] < 1e6) yield { x: o[k * 4], z: o[k * 4 + 1], rh: 0.5 + 2 * r[k * 4 + 1] / 255 }; } };
const near = () => { let n = 0; for (const b of flo(v)) if (Math.hypot(b.x - px, b.z - pz) < 1.5) n++; return n; };
    const before = near();
    tool.modeId = 'cut'; tool.radius = 2.5; tool.strength = 1;
    for (let i = 0; i < 4; i++) for (const k of v.applyBrush({ x: px, z: pz, radius: 2.5, strength: 1, mode: 'cut' })) tool.dirty.add(k);
    tool.flush();
    await f.sleep(1500); await f.frames(10);
    const after = near();
    const key = Math.floor((px - v.minX) / v.step / 32) + '_' + Math.floor((pz - v.minZ) / v.step / 32);
    const synced = !!st.entity(v.e.id).tiles?.[key]?.g;
    return { px, pz, before, after, synced };`, 120000)).r;
  await shot('v5f_grass_cut');
  out.tall = (await mainEval(page, `
    const f = window.__f, st = f.app.store, tool = f.app.terrain.tool, v = tool.view;
    const px = ${out.cut?.px ?? 0} + 5, pz = ${out.cut?.pz ?? 0};
    // V8: a grama agora vive em camadas globais do anel (v.flora.layers[].off/rnd), não mais em blocos v.gch[].mesh
    const flo = function* (v) { for (const L of v.flora?.layers || []) { const o = L.off.array, r = L.rnd.array, n = L.geo.instanceCount; for (let k = 0; k < n; k++) if (o[k * 4] < 1e6) yield { x: o[k * 4], z: o[k * 4 + 1], rh: 0.5 + 2 * r[k * 4 + 1] / 255 }; } };
    const meanH = () => { let s = 0, n = 0; for (const b of flo(v)) if (Math.hypot(b.x - px, b.z - pz) < 1.2) { s += b.rh; n++; } return n ? +(s / n).toFixed(3) : null; };
    const h0 = meanH();
    for (let i = 0; i < 6; i++) for (const k of v.applyBrush({ x: px, z: pz, radius: 2, strength: 1, mode: 'tall' })) tool.dirty.add(k);
    tool.flush();
    await f.sleep(1200); await f.frames(10);
    return { h0, h1: meanH() };`, 60000)).r;
  await shot('v5f_grass_tall');

  // ---------------- 3) pincel além da borda amplia o terreno (pintura preservada)
  out.grow = (await mainEval(page, `
    const f = window.__f, st = f.app.store, tool = f.app.terrain.tool, v = tool.view;
    const before = { size: v.size, step: v.step, minX: v.minX };
    // amostra de referência (estrada de terra da vila) antes
    let rx = null, rz = null;
    for (let k = 0; k < 2000 && rx === null; k++) { const x = v.minX + 4 + Math.random() * (v.size - 8), z = v.minZ + 4 + Math.random() * (v.size - 8); if (v.surfaceTypeAt(x, z) === 'dirt') { rx = x; rz = z; } }
    const sig = () => { const i = Math.round((rx - v.minX) / v.step), j = Math.round((rz - v.minZ) / v.step), p = (j * v.res + i) * 4; return [v.splat[p], v.splat[p + 1], v.splat[p + 2], v.splat[p + 3], v.heights[j * v.res + i].toFixed(3)].join(','); };
    const s0 = sig();
    // um traço de terra que sai pela borda leste
    const p = { x: v.minX + v.size + 25, z: 0 };
    tool.modeId = 'dirt';
    const t0 = performance.now();
    await tool.grow(p);
    for (let i = 0; i < 100 && v.size === before.size; i++) await f.sleep(50);
    const ms = Math.round(performance.now() - t0);
    for (let i = 0; i < 4; i++) for (const k of v.applyBrush({ x: p.x, z: p.z, radius: 3, strength: 1, mode: 'paint', layer: 'dirt' })) tool.dirty.add(k);
    tool.flush();
    await f.sleep(1500);
    const s1 = sig();
    f.cam(v.center[0], 70, v.center[1] + 45, v.center[0], 0, v.center[1]);
    await f.sleep(2500); await f.frames(20);
    return { before, after: { size: v.size, step: v.step, minX: v.minX, res: v.res }, ms, refSame: s0 === s1, newPainted: v.surfaceTypeAt(p.x, p.z), stats: v.stats() };`, 120000)).r;
  await shot('v5f_terrain_grown');

  // ---------------- 4) área grande (800 m) mantendo a pintura; desempenho de cima
  out.big = (await mainEval(page, `
    const f = window.__f, st = f.app.store, tool = f.app.terrain.tool, v = tool.view;
    const t0 = performance.now();
    const prev = v.size;
    const step = v.step, res = Math.min(2049, Math.round(800 / step) + 1), size = (res - 1) * step;
    await tool.resize({ minX: v.minX + Math.round((v.center[0] - size / 2 - v.minX) / step) * step, minZ: v.minZ + Math.round((v.center[1] - size / 2 - v.minZ) / step) * step, size, res });
    for (let i = 0; i < 200 && v.size === prev; i++) await f.sleep(50);
    const ms = Math.round(performance.now() - t0);
    const village = v.surfaceTypeAt(0, 0);
    f.cam(0, 120, 160, 0, 0, 0);
    await f.sleep(3000);
    const m = await f.measure(150);
    return { ms, size: v.size, res: v.res, stats: v.stats(), m, center: village, tiles: Object.keys(st.entity(v.e.id).tiles || {}).length };`, 180000)).r;
  await shot('v5f_terrain_800m');

  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !!(out.village?.blades > 200 && out.village.inside === 0
    && out.cut?.before > 20 && out.cut.after < out.cut.before * 0.2 && out.cut.synced
    && out.tall?.h1 > out.tall.h0 * 1.3
    && out.grow?.after.size > out.grow.before.size && Math.abs(out.grow.after.step - out.grow.before.step) < 1e-6 && out.grow.refSame && out.grow.newPainted === 'dirt'
    && out.big?.size >= 790 && out.big.stats.chunks > 50
    && !out.errors.length);
  return out;
};
