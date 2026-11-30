// W5 (cyber): periferia escura. Mapa cyberpunk medio (SEED), sem neblina: draw calls/programas/entidades e prints de cima/obliquos
// da cidade inteira e de uma quadra de cada regiao de borda (docks, industrial, favela, ruins).
// Mesmo codigo nos dois casos: NOGLOW=1 liga o flag globalThis.__cyNoEdgeGlow (sem brilho novo = base). TAG=antes|depois -> out/<TAG>-*.png
// Tambem grava progs-<TAG>.json (cacheKey dos programas do renderizador) para comparar programas novos.
import { writeFileSync, mkdirSync } from 'node:fs';
import { sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 1), TAG = process.env.TAG || 'antes';
export default async ({ page, base, outDir }) => {
  const res = { size: SIZE, seed: SEED, tag: TAG };
  if (process.env.NOGLOW) await page.addInitScript('globalThis.__cyNoEdgeGlow = true;');
  // W5 (revisão): NOFX=1 desliga letreiros/holograma/LED das quadras (A/B da correção clearPre da fase C)
  if (process.env.NOFX) await page.addInitScript('globalThis.__cyNoFx = true; globalThis.__cyNoLed = true;');
  res.setup = await setup(page, base, 'cyberpunk', { size: SIZE, seed: SEED });
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.fog': { enabled: false } }); return 1;`, 60000);
  res.ents = await ev(page, `const e = globalThis.__w4.entities; return { n: e.length, fxItems: e.filter(x => x.primitive === 'pack:cy-blockfx').reduce((s, x) => s + x.params.items.length / 8, 0), neonAnim: e.filter(x => /neon-anim/.test(x.primitive || '')).length };`, 30000);
  const lots = await ev(page, `return (globalThis.__w4.city?.lots || []).map(l => ({ region: l.region, box: l.box }));`, 30000);
  res.nLots = lots.length;
  mkdirSync(outDir, { recursive: true });
  const view = async (name, pos, tgt, shot = true) => {
    await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.cameras.flight = null;
      app.engine.camera.position.set(${pos[0]}, ${pos[1]}, ${pos[2]}); app.cameras.controls.target.set(${tgt[0]}, ${tgt[1]}, ${tgt[2]}); app.cameras.controls.update(); return 1;`);
    await sleep(3500);
    res['meas_' + name] = await ev(page, `const r = await window.__t.measure(90); return { calls: r.calls, programs: r.programs, tris: r.tris, frame: r.frame };`, 120000);
    if (!shot) return;
    const r = await ev(page, `
      const app = window.vtt, cv = app.engine.renderer.domElement;
      const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
      await new Promise(res => { let k = 0; const off = app.engine.on('rendered', () => { if (++k >= 2) { c.getContext('2d').drawImage(cv, 0, 0); off(); res(); } }); });
      return c.toDataURL('image/png');`, 60000);
    writeFileSync(`${outDir}/${TAG}-${name}.png`, Buffer.from(r.split(',')[1], 'base64'));
  };
  // cidade inteira: o mapa tem terreno vazio em volta, entao centra na caixa das quadras
  const X0 = Math.min(...lots.map(l => l.box[0])), X1 = Math.max(...lots.map(l => l.box[2])), Z0 = Math.min(...lots.map(l => l.box[1])), Z1 = Math.max(...lots.map(l => l.box[3]));
  const cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, ext = Math.max(X1 - X0, Z1 - Z0);
  await view('topo', [cx, ext * 1.0, cz + 1], [cx, 0, cz]);
  res.progs = await ev(page, `const R = window.vtt.engine.renderer; return (R.info.programs || []).map(p => p.cacheKey);`, 60000);
  writeFileSync(`${outDir}/progs-${TAG}.json`, JSON.stringify(res.progs)); res.nProgs = res.progs.length; delete res.progs;
  // uma quadra de cada regiao de borda (a mais afastada do centro), vista obliqua de ~40 m
  for (const reg of (process.env.REGS || 'docks,industrial,favela,ruins').split(',')) {
    const cand = lots.filter(l => l.region === reg).sort((p, q) => Math.hypot(q.box[0] - cx, q.box[1] - cz) - Math.hypot(p.box[0] - cx, p.box[1] - cz))[0];
    if (!cand) continue;
    const [a, b, c, d] = cand.box, qx = (a + c) / 2, qz = (b + d) / 2;
    await view(reg, process.env.CLOSE ? [qx, 9, qz + 14] : [qx, 42, qz + 38], [qx, 0, qz]);
  }
  res.pass = true;
  return res;
};
