// V7 W2c (item 24) — estátuas modeladas: monta os tipos de engine/assetStatues.js numa grade, conta triângulos
// e tira fotos (grade + closes). pass = todos os tipos montam, triângulos dentro de 150..2500 e sem erro de página.
// OLHE os PNGs: outDir/grid.png e outDir/close_<tipo>.png.
import { writeFileSync } from 'node:fs';
import { joinAsGM, mainEval } from '../lib.mjs';
import { look, shot, ev } from './v5l_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await page.waitForTimeout(2500);
  const info = await ev(page, `
    const THREE = await import('three');
    const S = await import('/js/engine/assetStatues.js');
    const app = window.vtt;
    const kinds = S.STATUE_KINDS;
    const root = new THREE.Group(); root.name = 'v7w2c-statues';
    const tris = {}, built = [];
    kinds.forEach((k, i) => {
      const mat = ['marble', 'stone', 'bronze', 'gold', 'ice'][i % 5];
      const g = S.buildStatue({ kind: k, material: mat, seed: i });
      let t = 0; g.traverse(o => { if (o.isMesh) { const gg = o.geometry; t += (gg.index ? gg.index.count : gg.attributes.position.count) / 3; } });
      tris[k] = Math.round(t);
      g.position.set((i % 4 - 1.5) * 3.4, 0, (Math.floor(i / 4) - 1.5) * 3.4);
      g.userData.kind = k;
      root.add(g); built.push(k);
    });
    app.engine.scene.add(root);
    window.__v7w2cRoot = root;
    return { n: built.length, tris };
  `, 120000);
  if (info.n !== 16) return { pass: false, err: 'tipos montados: ' + info.n };
  await look(page, [0, 0, 0], { yaw: 35, dist: 19, height: 9, aim: 1.2, wait: 2500 });
  const lum = await shot(page, outDir + '/grid.png', { frames: 3 });
  // closes: cada tipo isolado
  const closes = ['warrior', 'king', 'angel', 'foo', 'samurai', 'equestrian', 'monk', 'sphinx'];
  for (const k of closes) {
    const idx = await ev(page, `
      const root = window.__v7w2cRoot;
      let found = null;
      root.children.forEach(g => { const on = g.userData.kind === ${JSON.stringify(k)}; g.visible = on; if (on) found = g; });
      const p = found.position;
      return [p.x, p.y, p.z];
    `);
    await look(page, idx, { yaw: 25, dist: k === 'equestrian' ? 9 : 5.5, height: 1.4, aim: k === 'equestrian' ? 1.0 : 1.2, wait: 1500 });
    await shot(page, outDir + '/close_' + k + '.png', { frames: 2 });
  }
  await ev(page, `const root = window.__v7w2cRoot; root.children.forEach(g => g.visible = true); window.vtt.engine.scene.remove(root); return true;`);
  const errors = msgs.filter(m => /error/i.test(m) && !/AudioContext/i.test(m)).slice(0, 10);
  const counts = Object.values(info.tris);
  const bad = Object.entries(info.tris).filter(([, t]) => t < 150 || t > 2500).map(([k, t]) => k + ':' + t);
  return { pass: !errors.length && !bad.length, tris: info.tris, min: Math.min(...counts), max: Math.max(...counts), bad, lum, errors, png: outDir + '/grid.png' };
};
