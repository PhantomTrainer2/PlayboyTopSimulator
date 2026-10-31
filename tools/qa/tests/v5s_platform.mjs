// Pacote S — plataforma elevada e água rebaixada (pincel 🧱 do terreno) + alças ▲▼ arrastadas com o mouse.
//  - pincel "Plataforma" ergue um platô de 2 m com borda íngreme; altura 5 m amplia a faixa do terreno (maxHeight)
//    sem mudar o relevo já feito; fosso de −1,2 m;
//  - água em cima da plataforma (chão em volta = 2 m) e água dentro do fosso (nível abaixo do chão, barranco);
//  - mestre seleciona um volume e ARRASTA a alça ▲ com o mouse: o topo sobe, o fundo fica, groundY é gravado.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup, shot, errorsOf } from './v5s_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = {};
  out.terrain = await ev(page, `
    const app = window.vtt, st = app.store;
    const { terrainEntity } = await import('/js/engine/generators.js');
    await st.createEntities([terrainEntity(70, [{ op: 'fill', layer: 'grass' }], { density: 10, height: 0.3 })]);
    await new Promise(r => setTimeout(r, 3000));
    const T = app.terrain.tool, v = T.view;
    T.modeId = 'platform'; T.radius = 3; T.strength = 1;
    const stroke = (pts, h) => { T.platH = h; T._begin(v, pts[0]); for (const p of pts.slice(1)) T._apply(p, true); T._end(); };
    const line = (x0, z0, x1, z1, n = 12) => Array.from({ length: n + 1 }, (_, k) => ({ x: x0 + (x1 - x0) * k / n, z: z0 + (z1 - z0) * k / n }));
    // plataforma 2 m: faixa de ~8 m de largura
    for (let z = -6; z <= 6; z += 3) stroke(line(-8, z, 8, z), 2);
    stroke(line(16, 0, 24, 0), -0.6); stroke(line(16, 3, 24, 3), -0.6);
    await new Promise(r => setTimeout(r, 1500));
    const h = (x, z) => +(v.surfaceHeightAt(x, z) ?? NaN).toFixed(2);
    const before = { top: h(0, 0), edge: h(12.5, 0), pit: h(20, 1.5), max: v.e.maxHeight ?? 3 };
    // altura 5 m: amplia a faixa (maxHeight) mantendo o que já foi feito
    T.platH = 5;
    const box = document.createElement('div'); T._platformOptions((l, a, b, c, g, s) => document.createElement('span'));
    const tv = T.view; const need = 5;
    await T.resize({ minX: tv.minX, minZ: tv.minZ, size: tv.size, res: tv.res, maxHeight: Math.ceil(need + 0.5) });
    await new Promise(r => setTimeout(r, 2500));
    const v2 = T.view;
    const h2 = (x, z) => +(v2.surfaceHeightAt(x, z) ?? NaN).toFixed(2);
    stroke(line(-4, -14, 4, -14, 4), 5);
    const pitMid = h2(20, 1.5);
    stroke(line(16, 0, 24, 0), -1.2); stroke(line(16, 3, 24, 3), -1.2);
    await new Promise(r => setTimeout(r, 1500));
    const after = { top: h2(0, 0), pit: pitMid, deep: h2(20, 1.5), tower: h2(0, -14), max: v2.e.maxHeight };
    return { before, after };`, 120000);
  out.water = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const L = app.water.presets.find(p => p.id === 'lago').ch;
    await st.createEntities([
      createEntity('water', { ...L, round: null, name: 'Água na plataforma', position: [0, 2.15, 0], size: [8, 5], depth: 1.6, groundY: 2, clarity: 0.9 }),
      createEntity('water', { ...L, round: null, name: 'Água no fosso', position: [20, -1.05, 1.5], size: [6, 4], depth: 1.6, groundY: -1.2, clarity: 0.9 }),
      createEntity('water', { ...app.water.presets.find(p => p.id === 'volume').ch, name: 'Volume', position: [0, 1.5, 22], size: [6, 4], groundY: 0 }),
    ]);
    await new Promise(r => setTimeout(r, 5000));
    const w = n => Object.values(st.scene.entities).find(e => e.name === n);
    const vp = app.scenes.view(w('Água na plataforma').id), vf = app.scenes.view(w('Água no fosso').id);
    return { platBasin: !!vp.basin.active, platHole: vp.basin.hole, pitWalls: vf.basin.meshes.length, pitHole: vf.basin.hole, volId: w('Volume').id };`);
  await shot(page, `${outDir}/s-platform.png`, [13, 5, 10], [0, 1.5, 0], 2500);
  await shot(page, `${outDir}/s-pit.png`, [27, 3.5, 8], [20, -1, 1.5], 2500);
  // alça ▲ do volume arrastada com o mouse
  const id = out.water.volId;
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(9, 3, 31); app.cameras.controls.target.set(0, 1, 22); app.cameras.controls.update(); app.interaction.setTool('select'); app.interaction.select(['${id}']); await new Promise(r => setTimeout(r, 800)); return 1;`);
  const scr = await ev(page, `
    const app = window.vtt, H = app.water.handles.group;
    const top = H.children.find(c => c.userData.which === 'top');
    H.updateMatrixWorld(true);
    const p = top.getWorldPosition(new (top.position.constructor)()).project(app.engine.camera);
    const r = app.engine.canvas.getBoundingClientRect();
    return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height, vis: H.visible };`);
  out.handle = { scr };
  const before = await ev(page, `const e = window.vtt.store.entity('${id}'); return { level: e.position[1], depth: e.depth, groundY: e.groundY ?? null };`);
  await page.mouse.move(scr.x, scr.y);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) { await page.mouse.move(scr.x, scr.y - k * 9); await sleep(40); }
  await page.mouse.up();
  await sleep(1500);
  const after = await ev(page, `const e = window.vtt.store.entity('${id}'); return { level: e.position[1], depth: e.depth, groundY: e.groundY ?? null, sel: [...window.vtt.interaction.selected] };`);
  out.handle.before = before; out.handle.after = after;
  await page.screenshot({ path: `${outDir}/s-handle-drag.png` });
  out.errors = errorsOf(msgs);
  const b = out.terrain.before, a = out.terrain.after;
  out.checks = {
    platform: Math.abs(b.top - 2) < 0.08 && b.edge < 0.3,
    pit: Math.abs(b.pit + 0.6) < 0.08 && a.deep < -1.1,
    remapKeeps: Math.abs(a.top - b.top) < 0.08 && Math.abs(a.pit - b.pit) < 0.1 && a.max >= 5,
    tower: a.tower > 4.6,
    waterOnPlatform: out.water.platBasin && out.water.platHole,
    waterInPit: out.water.pitHole && out.water.pitWalls >= 2,
    dragTop: after.level > before.level + 0.2 && Math.abs((after.level - after.depth) - (before.level - before.depth)) < 0.06 && after.groundY === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
