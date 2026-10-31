// Pacote V: desempenho do Modo Criativo numa cidade grande (MAP=city; MAP=village para a vila).
// Mede: custo por quadro com o modo desligado (antes de entrar × depois de sair), clique (pick rápido × pick
// completo do núcleo), passada do mouse e arrasto de uma construção inteira (Ctrl+clique) com o mouse de verdade.
import { joinAsGM, mainEval } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';
import { V_HELPERS } from './v5v_lib.mjs';

export default async ({ page, base, outDir }) => {
  const ev = async (code, t = 60000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS + V_HELPERS + 'return 1;');
  const R = {};
  R.gen = await ev(`await __f.clear(); await __f.gen(${JSON.stringify(process.env.MAP || 'city')}, {}); await __f.sleep(8000); return { n: Object.keys(vtt.store.scene.entities).length, views: vtt.scenes.views.size };`, 300000);
  await ev(`__f.cam(0, 70, 70, 0, 0, 0); await __f.frames(60); return 1;`);
  const hooks = () => ev(`return { frameHooks: vtt.frameHooks?.length ?? null, engineUpd: vtt.engine.updaters?.length ?? null, sceneListeners: [...vtt.scenes._handlers.values()].reduce((a, s) => a + s.size, 0), storeListeners: [...vtt.store._handlers.values()].reduce((a, s) => a + s.size, 0) };`);
  R.before = { ...(await ev(`return await __f.measure(150);`, 120000)), ...(await hooks()) };

  await page.mouse.move(800, 420);
  await page.keyboard.press('F4');
  await page.waitForTimeout(3000); // esferas preenchidas aos poucos
  R.spheres = await ev(`return { cached: vtt.creative.spheres.size, views: vtt.scenes.views.size };`);
  R.pick = await ev(`
    const T = await import('three'); const pts = [];
    for (let i = 0; i < 60; i++) pts.push(new T.Vector2(Math.random() * 1.6 - 0.8, Math.random() * 1.4 - 0.7));
    let t0 = performance.now(); let hitsA = 0; for (const p of pts) if (vtt.creative.pick(p)) hitsA++; const fast = (performance.now() - t0) / pts.length;
    t0 = performance.now(); let hitsB = 0, same = 0; for (const p of pts) { const b = vtt.scenes.pick(p); if (b) hitsB++; if ((b?.id || null) === (vtt.creative.pick(p)?.id || null)) same++; } const full = (performance.now() - t0) / pts.length;
    return { fastMs: +fast.toFixed(2), fullPlusFastMs: +full.toFixed(2), hitsA, hitsB, sameResult: same + '/' + pts.length };
  `);
  // quadros com o modo ligado e o mouse passando por cima do mapa
  const hover = ev(`return await __f.measure(120);`, 120000);
  for (let i = 0; i < 60; i++) { await page.mouse.move(300 + i * 15, 250 + (i % 10) * 25); await page.waitForTimeout(16); }
  R.onHover = await hover;

  // arrastar uma construção inteira (Ctrl+clique numa parede) com o mouse
  const wall = await ev(`return await __v.findVisible(e => e.kind === 'wall' && !!e.groupId && Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) > 3);`, 120000);
  if (wall) {
    const s = await ev(`return await __v.screenOf(${JSON.stringify(wall)});`);
    const g = await ev(`const e = vtt.store.entity(${JSON.stringify(wall)}); return { group: e.groupId, n: Object.values(vtt.store.scene.entities).filter(x => x.groupId === e.groupId).length, a: e.a };`);
    await page.keyboard.down('Control');
    await page.mouse.move(s.x, s.y); await page.mouse.down();
    await page.keyboard.up('Control');
    const m = ev(`return await __f.measure(40);`, 60000);
    for (let i = 1; i <= 30; i++) { await page.mouse.move(s.x + i * 4, s.y + i * 2); await page.waitForTimeout(16); }
    R.dragFrames = await m;
    const t0 = Date.now();
    await page.mouse.up();
    await page.waitForTimeout(1500);
    const after = await ev(`const e = vtt.store.entity(${JSON.stringify(wall)}); const all = Object.values(vtt.store.scene.entities).filter(x => x.groupId === ${JSON.stringify(g.group)}); return { a: e.a, sel: vtt.interaction.selected.size, n: all.length };`);
    R.groupDrag = { pieces: g.n, selected: after.sel, before: g.a, after: after.a, moved: JSON.stringify(g.a) !== JSON.stringify(after.a), commitMs: Date.now() - t0 };
    await page.screenshot({ path: `${outDir}/perf_group_drag.png` });
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(2500);
    R.groupUndo = await ev(`return JSON.stringify(vtt.store.entity(${JSON.stringify(wall)}).a) === ${JSON.stringify(JSON.stringify(g.a))};`);
  }
  // sair e medir de novo (desligado = zero custo)
  await ev(`vtt.interaction.clearSelection(); return 1;`);
  await page.keyboard.press('F4');
  await page.waitForTimeout(1000);
  R.after = { ...(await ev(`return await __f.measure(150);`, 120000)), ...(await hooks()), on: await ev(`return vtt.creative.on;`) };
  return R;
};
