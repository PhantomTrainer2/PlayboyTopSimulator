// V6 (A, item 3) — água do mar e vida marinha embaixo de terra: vila com MAR (W=sea, ou W=island) + um morro do
// terreno dentro do mar. Mede (A/B no mesmo quadro-a-quadro) o oceano com o recorte novo × a malha inteira de antes:
// triângulos da água, chamadas, ms de GPU; confere que a decoração do fundo (corais, algas, pedras) e o leito não nascem
// embaixo do morro/da ilha. Prints: v6a-sea-*.png (sem buracos na água perto da costa, morro sem água por cima).
import { joinAsGM } from '../lib.mjs';
import { ev, setup, sleep, genWithWater, measureGpu, measureAB, errorsOf } from './v5s_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const W = process.env.W || 'sea';
  const out = { W };
  out.gen = await genWithWater(page, 'village', W, 7);
  // morro do terreno dentro do mar (perto da costa, dentro do terreno de 120 m)
  out.hill = await ev(page, `
    const app = window.vtt, st = app.store;
    const { waterInfo } = await import('/js/engine/water.js');
    const sea = Object.values(st.scene.entities).find(e => e.kind === 'water' && e.infinite);
    const t = Object.values(st.scene.entities).find(e => e.kind === 'terrain');
    let best = null;
    for (let a = 0; a < 72; a++) { const dx = Math.cos(a / 72 * 6.283), dz = Math.sin(a / 72 * 6.283);
      for (let r = 2; r < 260; r += 1) { const x = dx * r, z = dz * r; if (waterInfo(sea, x, z)) { if (!best || r < best.r) best = { r, x, z, dx, dz }; break; } } }
    if (!best) return null;
    // ponto do terreno mais dentro do mar (longe da costa e da borda do terreno)
    let hb = null;
    for (let x = -50; x <= 50; x += 2) for (let z = -50; z <= 50; z += 2) { const q = waterInfo(sea, x, z); if (q && (!hb || q.edge > hb.e)) hb = { x, z, e: q.edge }; }
    const hx = hb ? hb.x : best.x, hz = hb ? hb.z : best.z;
    if (hb) {
      const ops = [...(t.ops || [])];
      for (let k = 0; k < 70; k++) ops.push({ op: 'stroke', mode: 'raise', points: [[hx, hz]], radius: 7, strength: 1 });
      await st.updateEntity(t.id, { ops });
      await new Promise(r => setTimeout(r, 5000));
    }
    const tv = app.scenes.viewsOf('terrain')[0];
    return { coast: best, hill: [hx, hz], hillEdge: hb?.e ?? null, top: tv.surfaceHeightAt(hx, hz), level: sea.position[1] };`, 120000);
  const H = out.hill;
  const cam = async (pos, tgt, wait = 1500) => ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); return 1;`);
  const oceanStats = () => ev(page, `const v = window.vtt.scenes.viewsOf('water').find(v => v.water?.shape === 'ocean'); return v ? { ...v.water.culled, range: v.water.geometry.drawRange.count } : null;`);
  const OFF = `for (const v of window.vtt.scenes.viewsOf('water')) { const w = v.water; if (!w) continue; if (!('__cov' in w)) w.__cov = w._cover; w._islandTest = () => null; w._cover = null; w._coverVer++; }`;
  const ON = `for (const v of window.vtt.scenes.viewsOf('water')) { const w = v.water; if (!w) continue; delete w._islandTest; if ('__cov' in w) { w._cover = w.__cov; delete w.__cov; } w._coverVer++; }`;
  const b = out.gen.bounds, cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
  const views = {
    top: [[cx + 1, b.size * 1.3, cz + 1], [cx, 0, cz]],
    coast: [[H.coast.x - H.coast.dx * 30, 18, H.coast.z - H.coast.dz * 30], [H.coast.x + H.coast.dx * 10, 0, H.coast.z + H.coast.dz * 10]],
    low: [[H.coast.x - H.coast.dx * 8 - H.coast.dz * 4, 2.2, H.coast.z - H.coast.dz * 8 + H.coast.dx * 4], [H.hill[0], 0.6, H.hill[1]]],
  };
  out.views = {};
  for (const [name, [p, t]] of Object.entries(views)) {
    await cam(p, t, 2500);
    const on = await measureGpu(page, 2500);
    const stOn = await oceanStats();
    await page.screenshot({ path: `${outDir}/v6a-sea-${W}-${name}.png` });
    await ev(page, OFF); await sleep(400);
    const off = await measureGpu(page, 2500);
    const stOff = await oceanStats();
    if (name === 'low') await page.screenshot({ path: `${outDir}/v6a-sea-${W}-${name}-antes.png` });
    await ev(page, ON); await sleep(400);
    const ab = await measureAB(page, ON, OFF, { blocks: 14, blockMs: 450 });
    out.views[name] = { trisOn: on.tris, trisOff: off.tris, callsOn: on.calls, callsOff: off.calls, oceanTrisOn: stOn?.drawn, oceanTrisOff: stOff?.drawn, gpuOn: ab.gpuA, gpuOff: ab.gpuB, dGpuOffMinusOn: ab.dGpu, cpuOn: ab.cpuA, cpuOff: ab.cpuB };
  }
  // custo do recorte (a cada passo de 8 m da câmera): tempo de CPU de refazer o índice do oceano
  out.cullMs = await ev(page, `const v = window.vtt.scenes.viewsOf('water').find(v => v.water?.shape === 'ocean'); const w = v.water, oc = w._oc; const ts = [];
    for (let k = 0; k < 6; k++) { const t = performance.now(); w._cullOcean(oc.cx + 8 * k, oc.cz, oc.level); ts.push(performance.now() - t); }
    w._coverVer++; ts.sort((a, b) => a - b); return { median: +ts[3].toFixed(2), max: +ts[5].toFixed(2) };`);
  // vida marinha: câmera debaixo d'água perto do morro → decoração do fundo em volta (células de 16 m)
  const DECOR = `
    const app = window.vtt, tv = app.scenes.viewsOf('terrain')[0];
    const v = app.scenes.viewsOf('water').find(v => v.water?.shape === 'ocean');
    const level = v.e.position[1];
    let n = 0, buried = 0;
    const p = new (await import('three')).Vector3();
    for (const im of v.basin.inst.values()) { if (!im.parent) continue; for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, window.__m4 ||= new (await import('three')).Matrix4()); p.setFromMatrixPosition(window.__m4); n++; const y = tv.surfaceHeightAt(p.x, p.z); if (y !== null && y > level) buried++; } }
    const sb = v.basin.seabed; const g = sb?.geometry;
    return { n, buried, seabedTris: g ? Math.min(g.drawRange.count, g.index.count) / 3 : null, seabedAll: g ? g.index.count / 3 : null };`;
  // câmera no mar, 11 m do morro (do lado do mar aberto), olhando para ele
  const ux = H.hill[0] - H.coast.x, uz = H.hill[1] - H.coast.z, ul = Math.hypot(ux, uz) || 1;
  await cam([H.hill[0] + ux / ul * 11, -0.8, H.hill[1] + uz / ul * 11], [H.hill[0], -1.5, H.hill[1]], 3500);
  out.decorAfter = await ev(page, DECOR);
  await page.screenshot({ path: `${outDir}/v6a-sea-${W}-under.png` });
  await ev(page, `const { BASIN_HOOKS } = await import('/js/water/basin.js'); window.__bur = BASIN_HOOKS.buried; BASIN_HOOKS.buried = null; const v = window.vtt.scenes.viewsOf('water').find(v => v.water?.shape === 'ocean'); v.basin.oceanCell = null; v.basin._sbCell = null; return 1;`);
  await sleep(1500);
  out.decorBefore = await ev(page, DECOR);
  await page.screenshot({ path: `${outDir}/v6a-sea-${W}-under-antes.png` });
  await ev(page, `const { BASIN_HOOKS } = await import('/js/water/basin.js'); BASIN_HOOKS.buried = window.__bur; const v = window.vtt.scenes.viewsOf('water').find(v => v.water?.shape === 'ocean'); v.basin.oceanCell = null; v.basin._sbCell = null; return 1;`);
  out.errors = errorsOf(msgs);
  const top = out.views.top;
  out.pass = !!H && top.oceanTrisOn < top.oceanTrisOff && out.decorAfter.buried === 0 && !out.errors.length;
  return out;
};
