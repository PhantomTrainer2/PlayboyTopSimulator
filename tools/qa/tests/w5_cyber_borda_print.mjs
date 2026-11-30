// W5 item 3: print de cima do mapa cyberpunk (tamanho SIZE, semente SEED) para ver se as quadras da borda norte ficam escuras.
// Sem neblina (para enxergar longe). Prints: topo geral e as 4 bordas.
import { writeFileSync, mkdirSync } from 'node:fs';
import { sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 1);
export default async ({ page, base, outDir }) => {
  const res = { size: SIZE, seed: SEED };
  res.setup = await setup(page, base, 'cyberpunk', { size: SIZE, seed: SEED });
  const B = res.setup.bounds, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.fog': { enabled: false } }); return 1;`, 60000);
  const snap = async (name, pos, tgt) => {
    await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.cameras.flight = null;
      app.engine.camera.position.set(${pos[0]}, ${pos[1]}, ${pos[2]}); app.cameras.controls.target.set(${tgt[0]}, ${tgt[1]}, ${tgt[2]}); app.cameras.controls.update(); return 1;`);
    await sleep(3500);
    const r = await ev(page, `
      const app = window.vtt, cv = app.engine.renderer.domElement;
      const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
      await new Promise(res => { let k = 0; const off = app.engine.on('rendered', () => { if (++k >= 2) { c.getContext('2d').drawImage(cv, 0, 0); off(); res(); } }); });
      return c.toDataURL('image/png');`, 60000);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(`${outDir}/${name}.png`, Buffer.from(r.split(',')[1], 'base64'));
  };
  const H = B.size * 1.05;
  await snap('topo', [cx, H, cz + 1], [cx, 0, cz]);
  const h2 = B.size * 0.55;
  await snap('norte', [cx, h2, B.minZ + B.size * 0.2 + 1], [cx, 0, B.minZ + B.size * 0.2]);
  await snap('sul', [cx, h2, B.minZ + B.size * 0.8 + 1], [cx, 0, B.minZ + B.size * 0.8]);
  res.pass = true;
  return res;
};
