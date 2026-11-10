// V7 W2b (item 31) — igreja: vão entre paredes e telhado. Fotos de perto por fora (junção parede-telhado) e por
// dentro (olhando o teto da nave). Sem pass/fail forte: pass = fotos saíram sem erro de página e o telhado existe.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const style = process.env.STYLE || 'medieval';
  const seed = +(process.env.SEED || 3);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    await f.clear();
    await f.gen('church', { size: 'medium', seed: ${seed}, style: '${style}' });
    await f.hideRoofs(false);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(30000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    const roof = ents.find(e => e.roof);
    const walls = ents.filter(e => e.kind === 'wall').map(w => ({ a: w.a, b: w.b, h: w.height, bottom: w.bottom, lvl: w.level }));
    const bell = ents.find(e => e.primitive === 'pack:bell-tower');
    return { roof: roof ? { p: roof.position, params: roof.params, fp: roof.footprint } : null, nWalls: walls.length, wallsSample: walls.slice(0, 4), bell: bell ? bell.position : null };
  `, 240000);
  const r = g.r;
  const shots = {};
  const shot = async (name, cam) => {
    await mainEval(page, `const f = window.__f; f.cam(${cam.join(',')}); await f.frames(40);`);
    await page.screenshot({ path: `${outDir}/${name}.png` }); shots[name] = `${name}.png`;
  };
  const fp = r.roof?.fp || { minX: -6, maxX: 6, minZ: -9, maxZ: 9 };
  const cx = (fp.minX + fp.maxX) / 2, cz = (fp.minZ + fp.maxZ) / 2, hw = (fp.maxX - fp.minX) / 2;
  const top = r.roof?.p?.[1] ?? 3; // topo das paredes = base do telhado
  // por fora: beirada do lado (junção parede-telhado), de baixo e de cima
  await shot('fora_lado', [cx + hw + 5, top + 0.4, cz, cx + hw - 0.5, top - 0.2, cz]);
  await shot('fora_quina', [cx + hw + 4, top + 2.5, cz + 6, cx + hw, top, cz]);
  await shot('fora_beirada', [cx + hw + 1.2, top + 0.3, fp.maxZ - 1.5, cx + hw, top, cz + 2]);
  // por dentro: olhando o teto da nave (do fundo para a frente) e lateral
  await shot('dentro_teto', [cx, 1.6, cz + 5, cx, top + 1.2, cz - 4]);
  await shot('dentro_parede', [cx - hw + 1.3, 1.7, cz + 2, cx - hw, top + 0.2, cz - 2]);
  await shot('dentro_lado', [cx - hw + 2, 2.0, cz, cx + hw, top, cz]);
  return { pass: Object.keys(shots).length >= 4 && !!r.roof, shots, roof: r.roof, nWalls: r.nWalls, bell: r.bell, errs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
