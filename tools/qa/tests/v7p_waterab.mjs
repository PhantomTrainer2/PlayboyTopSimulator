// V7 pacote P: fotos da água com e sem o reuso da profundidade (câmera parada) e com/sem o recorte — para olhar.
// MAP=city SIZE=small
import { mainEval, joinAsGM, P_HELPERS, genMap } from './v7p_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, `${P_HELPERS} await __p.quality(${JSON.stringify(process.env.Q || 'media')}); return 1;`);
  const out = { gen: await genMap(page, process.env.MAP || 'city', process.env.SIZE || 'small') };
  out.at = (await mainEval(page, `
    const app = window.vtt, ws = app.scenes.viewsOf('water').filter(v => v.water && v.water.shape !== 'ocean');
    if (!ws.length) return null;
    const THREE = await import('three'), b = new THREE.Box3().setFromObject(ws[0].root), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    app.cameras.setMode('orbit');
    const r = Math.max(4, Math.max(s.x, s.z) * 0.9);
    app.engine.camera.position.set(c.x + r * 0.7, c.y + r * 0.6, c.z + r * 0.9);
    app.cameras.controls.target.copy(c); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 2500));
    return c.toArray();`, 60000)).r;
  const shot = async (name, code) => { await mainEval(page, `const sm = window.vtt.scenes; ${code}; for (let i = 0; i < 12; i++) await new Promise(r => requestAnimationFrame(r)); return 1;`); await page.screenshot({ path: `${outDir}/v7p_wab_${name}.png` }); };
  await shot('1_reuso', 'sm.waterReuse = true; sm.waterCull = true');
  await shot('2_sem_reuso', 'sm.waterReuse = false; sm.waterCull = true');
  await shot('3_nada', 'sm.waterReuse = false; sm.waterCull = false');
  await shot('4_reuso', 'sm.waterReuse = true; sm.waterCull = true');
  return out;
};
