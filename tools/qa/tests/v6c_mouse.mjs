// V6-C (23): mouse lento depois de sair do Modo Criativo. Numa cidade, o "hover" do modo selecionar fazia um raycast
// na cena inteira a cada movimento do mouse (inclusive girando a câmera com o botão direito) — o Modo Criativo já
// limitava o dele, por isso dentro dele o mouse ficava leve e, ao sair, pesado. Mede: custo dos ouvintes de
// pointermove sem botão / com botão direito (girando), antes e depois de entrar/sair do criativo (F4), contra o custo
// de um pick completo; giro da câmera por pixel igual antes/depois; estado limpo (controles, gizmo, ponteiro).
// Print: v6c-mouse.png
import { joinAsGM, mainEval } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const R = {};
  const ev = async (code, t = 60000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS + 'return 1;');
  R.gen = await ev(`const m = await __f.gen(${JSON.stringify(process.env.MAP || 'city')}, { size: 'small', seed: 7 }); await __f.sleep(6000); __f.cam(0, 45, 55, 0, 0, 0); await __f.sleep(2500); return m.entities.length;`, 240000);
  const box = await page.evaluate(() => { const r = document.querySelector('.scene-canvas').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const measure = async tag => {
    const m = await ev(`
      const T = await import('three'); const d = vtt.interaction.dom, rc = d.getBoundingClientRect();
      const run = (buttons) => { const t0 = performance.now(); for (let i = 0; i < 120; i++) d.dispatchEvent(new PointerEvent('pointermove', { clientX: rc.left + 200 + (i % 60) * 12, clientY: rc.top + 220 + (i % 9) * 25, buttons, bubbles: true, pointerId: 1, pointerType: 'mouse' })); return (performance.now() - t0) / 120; };
      const hover = run(0), rotating = run(2);
      let t0 = performance.now(); for (let i = 0; i < 40; i++) vtt.scenes.pick(new T.Vector2(-0.6 + (i % 20) / 16, -0.2 + (i % 5) / 12)); const pick = (performance.now() - t0) / 40;
      await new Promise(r => setTimeout(r, 200));
      const c = vtt.cameras.controls, it = vtt.interaction;
      return { hover: +hover.toFixed(3), rotating: +rotating.toFixed(3), pick: +pick.toFixed(3),
        clean: { tool: it.tool, ctl: c.enabled, ptrs: c._pointers?.length || 0, state: c.state, gz: !!it.gizmo?.dragging, axis: it.gizmo?.axis ?? null, drag: it.drag?.type || null, lock: !!document.pointerLockElement, look: vtt.cameras.mouseLook, cap: d.hasPointerCapture?.(1) || false } };`);
    // giro real com o botão direito: radianos por pixel
    const az0 = await ev(`return vtt.cameras.controls.getAzimuthalAngle();`);
    await page.mouse.move(box.x, box.y); await page.mouse.down({ button: 'right' });
    const t0 = Date.now();
    for (let i = 1; i <= 30; i++) await page.mouse.move(box.x + i * 8, box.y);
    const dragMs = Date.now() - t0;
    await page.mouse.up({ button: 'right' }); await page.keyboard.press('Escape');
    await page.waitForTimeout(1200);
    const az1 = await ev(`return vtt.cameras.controls.getAzimuthalAngle();`);
    await ev(`__f.cam(0, 45, 55, 0, 0, 0); return 1;`);
    await page.waitForTimeout(500);
    R[tag] = { ...m, radPerPx: +((az1 - az0) / 240).toFixed(5), dragMs };
  };
  await measure('before');
  await measure('before2');
  await measure('before3');
  // entra no criativo, clica e arrasta algo, sai (F4); de novo saindo com Esc
  for (const how of ['F4', 'Escape']) {
    await page.mouse.click(box.x, box.y + 120);
    await page.keyboard.press('F4'); await page.waitForTimeout(1500);
    R['in' + how] = await ev(`const d = vtt.interaction.dom, rc = d.getBoundingClientRect(); const t0 = performance.now(); for (let i = 0; i < 120; i++) d.dispatchEvent(new PointerEvent('pointermove', { clientX: rc.left + 200 + (i % 60) * 12, clientY: rc.top + 300, bubbles: true, pointerId: 1, pointerType: 'mouse' })); return +((performance.now() - t0) / 120).toFixed(3);`);
    await page.mouse.click(box.x + 40, box.y + 40); await page.waitForTimeout(300);
    await page.mouse.move(box.x - 80, box.y + 80); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(box.x - 80 + i * 6, box.y + 80);
    await page.mouse.up(); await page.waitForTimeout(600);
    if (how === 'F4') await page.keyboard.press('F4');
    else { await page.keyboard.press('Escape'); await page.waitForTimeout(200); await page.keyboard.press('Escape'); }
    await page.waitForTimeout(1000);
    await measure('after' + how);
  }
  // em 3ª pessoa
  R.follow = await ev(`const v = [...vtt.scenes.viewsOf('token')][0]; vtt.cameras.setMode('follow', { view: v }); await __f.sleep(1200);
    const d = vtt.interaction.dom, rc = d.getBoundingClientRect(); const t0 = performance.now(); for (let i = 0; i < 120; i++) d.dispatchEvent(new PointerEvent('pointermove', { clientX: rc.left + 200 + (i % 60) * 12, clientY: rc.top + 300, bubbles: true, pointerId: 1, pointerType: 'mouse' }));
    const r = +((performance.now() - t0) / 120).toFixed(3); vtt.cameras.setMode('orbit'); return r;`);
  // o hover ainda funciona (o último movimento é atendido depois que o mouse para)
  R.hoverWorks = await ev(`__f.cam(0, 45, 55, 0, 0, 0); await __f.sleep(400); const it = vtt.interaction; const T = await import('three');
    const t = Object.values(vtt.store.scene.entities).find(e => e.kind === 'token'); const v = vtt.scenes.view(t.id); const p = v.displayPos.clone(); p.y += 0.9; p.project(vtt.engine.camera);
    const rc = it.dom.getBoundingClientRect(); const x = rc.left + (p.x + 1) / 2 * rc.width, y = rc.top + (1 - p.y) / 2 * rc.height;
    it.hover = null; it.dom.dispatchEvent(new PointerEvent('pointermove', { clientX: x - 30, clientY: y, bubbles: true, pointerId: 1, pointerType: 'mouse' }));
    it.dom.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, pointerId: 1, pointerType: 'mouse' }));
    await __f.sleep(250); return { hover: it.hover, want: t.id, direct: vtt.scenes.pick(new T.Vector2(p.x, p.y))?.id || null };`);
  await page.screenshot({ path: `${outDir}/v6c-mouse.png` });
  R.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  const b = R.before, a1 = R.afterF4, a2 = R.afterEscape;
  const sameRot = x => Math.abs(x.radPerPx - b.radPerPx) <= Math.abs(b.radPerPx) * 0.1;
  const clean = x => x.clean.tool === 'select' && x.clean.ctl && !x.clean.ptrs && !x.clean.gz && x.clean.axis == null && !x.clean.drag && !x.clean.lock && !x.clean.cap;
  R.pass = [b, a1, a2].every(x => x.rotating < 0.25 && x.hover < Math.max(0.3, x.pick * 0.35)) && sameRot(a1) && sameRot(a2) && clean(a1) && clean(a2)
    && (R.hoverWorks.hover === R.hoverWorks.direct) && !R.errors.length;
  return R;
};
