// V6 item 10 — pulo: passa por cima de cerca (1,2 m) e sobe no teto de carro, correndo e pulando em 3ª pessoa.
// Compara com o pulo antigo (0,95 m, sem "agarrar a borda").
import { joinAsGM, mainEval } from '../lib.mjs';
const ev = async (page, code, t = 120000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const S = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const tok = (name, x, z) => createEntity('token', { name, position: [x, 0, z], media: C.media(C.DEFAULT_RECIPE), size: C.tokenSize(C.DEFAULT_RECIPE), collider: { radius: 0.25, height: 1.7 } });
    await st.createEntities([
      createEntity('prop', { name: 'Cerca', primitive: 'fence', params: { length: 6, height: 1.2, style: 'wood' }, position: [0, 0, 0], rotation: [0, 0, 0], collider: 'box' }),
      createEntity('prop', { name: 'Carro', primitive: 'veh:sedan', position: [10, 0, 0], rotation: [0, 0, 0] }),
      tok('Saltadora', 0, -1.6), tok('Velha', 3, -1.6), tok('Subidora', 7.2, 0), tok('VelhaCarro', 7.2, 1.5),
    ]);
    const ids = {};
    for (let i = 0; i < 80; i++) {
      for (const e of Object.values(st.scene.entities)) ids[e.name] = e.id;
      const car = app.scenes.view(ids.Carro);
      if (car?.content && ['Saltadora', 'Velha', 'Subidora', 'VelhaCarro'].every(n => app.scenes.view(ids[n]))) break;
      await new Promise(r => setTimeout(r, 500));
    }
    await new Promise(r => setTimeout(r, 1500));
    app.scenes.rebuildSegments();
    return ids;
  `);
  const run = async (name, vx, vz, old) => ev(page, `
    const app = window.vtt, st = app.store;
    const { B } = await import('/js/actions/util.js');
    const M = await import('/js/actions/movement.js');
    const id = ${JSON.stringify(S[name])};
    const v = app.scenes.view(id), e = st.entity(id);
    const vy = Math.sqrt(2 * M.GRAVITY * (${old} ? 0.95 : 1.15)); // altura padrão (sem ficha): antiga x nova
    // corre 0,35 s até a borda e pula (como Espaço correndo)
    B.jumps.set(id, { vy, vx: ${vx}, vz: ${vz}, y: v.displayPos.y, t: 0, top: v.displayPos.y, mantled: ${old} });
    v.dragging = true;
    let top = 0;
    for (let i = 0; i < 60 && B.jumps.has(id); i++) { await new Promise(r => setTimeout(r, 50)); top = Math.max(top, v.displayPos.y); }
    await new Promise(r => setTimeout(r, 300));
    return { name: ${JSON.stringify(name)}, end: v.displayPos.toArray().map(n => Math.round(n * 100) / 100), top: Math.round(top * 100) / 100, h: Math.round(vy * vy / (2 * M.GRAVITY) * 100) / 100, sheet: Math.round(M.jumpVelocity(app, e) ** 2 / (2 * M.GRAVITY) * 100) / 100 };
  `);
  const out = {};
  out.newFence = await run('Saltadora', 0, 5.2, false);
  out.oldFence = await run('Velha', 0, 5.2, true);
  out.newCar = await run('Subidora', 3.2, 0, false);
  out.oldCar = await run('VelhaCarro', 3.2, 0, true);
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(4, 4, -9); app.cameras.controls.target.set(5, 0.8, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  await page.screenshot({ path: `${outDir}/jump.png` });
  const pass = out.newFence.end[2] > 0.4 && out.oldFence.end[2] < 0 && out.newCar.end[1] > 1.3 && out.oldCar.end[1] < 0.2;
  return { ...out, pass };
};
