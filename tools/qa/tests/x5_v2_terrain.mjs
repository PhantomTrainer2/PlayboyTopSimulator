// V8 (V2, 3.3c) — chão com relevo: terreno 60 m com trilha de terra, praça de pedra, areia, paredes (faixa de terra no pé) e vistas rasantes.
// ORIG=1 mede o código de antes. Prints: terr-*.png. Mede programas antes/depois de pintar todas as camadas e andar.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup, cam, routeOrigV2, measureGpu } from './x5_v2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const orig = await routeOrigV2(page);
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = { orig };
  out.build = await ev(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const ops = [{ op: 'fill', layer: 'grass' },
      { op: 'stroke', layer: 'dirt', mode: 'paint', points: [[-28, -4], [-10, 2], [4, -3], [26, 6]], radius: 1.8, strength: 1 },
      { op: 'stroke', layer: 'stone', mode: 'paint', points: [[10, 10], [14, 12], [18, 10]], radius: 3, strength: 1 },
      { op: 'stroke', layer: 'sand', mode: 'paint', points: [[-14, 12], [-8, 14], [-5, 10]], radius: 3.5, strength: 1 },
      { op: 'stroke', layer: 'dirt', mode: 'paint', points: [[-14, -14], [-6, -16]], radius: 3.5, strength: 0.6 }];
    const t = G.terrainEntity(60, ops, { biome: 'medieval', density: 22 });
    const ents = [createEntity('terrain', t)];
    const wall = (a, b) => createEntity('wall', { a, b, bottom: 0, height: 2.6, thickness: 0.3, color: '#8a8378', texture: 'stone' });
    ents.push(wall([-4, -12], [8, -12]), wall([8, -12], [8, -4]), wall([-4, -12], [-4, -6]));
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 4000));
    const tv = app.scenes.viewsOf('terrain')[0];
    return { terrain: !!tv, walls: tv?._walls?.length, wallN: tv?._wallU?.uWallN.value };`, 120000);
  out.wait = await settleWarm(page, 60000);
  out.progs0 = (await ev(page, `return window.vtt.engine.renderer.info.programs.length;`));
  // pintar as 4 camadas ao vivo (mesma via do pincel: _applyOp + _commitRegion) e criar uma parede: 0 programas novos
  out.paint = await ev(page, `
    const app = window.vtt, st = app.store, tv = app.scenes.viewsOf('terrain')[0], P = () => app.engine.renderer.info.programs.length, r = { p0: P() };
    const R = tv.res;
    for (const [layer, x, z] of [['dirt', -20, 22], ['stone', -10, 22], ['sand', 0, 22], ['grass', 10, 22]]) {
      tv._applyOp({ op: 'stroke', layer, mode: 'paint', points: [[x, z], [x + 4, z + 2]], radius: 3, strength: 1 });
      const i = Math.floor((x - tv.minX) / tv.step), j = Math.floor((z - tv.minZ) / tv.step), rr = Math.ceil(5 / tv.step);
      tv._commitRegion(Math.max(0, i - rr), Math.max(0, j - rr), Math.min(R - 1, i + rr + 6), Math.min(R - 1, j + rr + 6), true);
      await new Promise(res => setTimeout(res, 700));
    }
    r.afterPaint = P();
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('wall', { a: [-20, 8], b: [-12, 8], bottom: 0, height: 2.4, thickness: 0.25, color: '#8a8378', texture: 'stone' })]);
    await new Promise(res => setTimeout(res, 1500));
    r.afterWall = P(); r.wallN = tv._wallU?.uWallN.value;
    return r;`, 60000);
  const views = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : [
    ['graze', [0, 0.9, 10], [0, 0.2, -3]],            // chão de perto em ângulo rasante (trilha de terra + grama)
    ['wall', [3, 1.2, -7.2], [3, 0.1, -12]],           // junto à parede
    ['wall2', [1.5, 2.2, -8.5], [2.5, 0.2, -12.2]],
    ['stone', [14, 1.1, 18], [14, 0.1, 11]],           // praça de pedra / transição
    ['sand', [-9, 1.0, 20], [-9, 0.1, 12]],
    ['top', [0, 26, 14], [0, 0, 0]],
    ['mid', [-16, 6, 22], [0, 0, 0]],
  ];
  out.shots = {};
  for (const [name, pos, tgt] of views) {
    await cam(page, pos, tgt, 2800);
    out.shots[name] = await ev(page, `const R = window.vtt.engine.renderer; return { progs: R.info.programs.length };`);
    await page.screenshot({ path: `${outDir}/terr-${name}.png` });
    // mesmo quadro sem a flora: o chão nu (relevo, transições, faixa de terra)
    await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; if (tv.floraGroup) tv.floraGroup.visible = false; await new Promise(r => setTimeout(r, 500)); return 1;`);
    await page.screenshot({ path: `${outDir}/terr-${name}-bare.png` });
    await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; if (tv.floraGroup) tv.floraGroup.visible = true; return 1;`);
  }
  out.gpu = await measureGpu(page, 3000);
  out.progsEnd = (await ev(page, `return window.vtt.engine.renderer.info.programs.length;`));
  out.errors = msgs.filter(m => /pageerror|\[error\]|shader|GL|WebGL/i.test(m)).slice(0, 8);
  out.pass = !out.errors.length && out.progsEnd === out.progs0 && out.paint.afterPaint === out.paint.p0 && out.paint.afterWall === out.paint.p0;
  return out;
};
