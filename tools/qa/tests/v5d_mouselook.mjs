// V5-D (17): 3ª pessoa — Y liga a "câmera pelo mouse" (Pointer Lock: mover o mouse gira a câmera sem segurar botão),
// Esc solta; desligada, o botão direito arrastando continua girando como antes. Print: mouselook.png
import { joinAsGM } from '../lib.mjs';
import { ev, follow, sleep } from './v5d_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const T = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('token', { name: 'Câmera', position: [0, 0, 0], media: C.media(C.DEFAULT_RECIPE), size: C.tokenSize(C.DEFAULT_RECIPE) })]);
    await new Promise(r => setTimeout(r, 1500));
    return Object.values(st.scene.entities).find(e => e.name === 'Câmera').id;`);
  await follow(page, T);
  const cam = `(() => { const c = window.vtt.cameras; return { yaw: +c.followYaw.toFixed(4), pitch: +c.followPitch.toFixed(4), look: c.mouseLook, locked: document.pointerLockElement === window.vtt.engine.renderer.domElement || document.pointerLockElement === c.dom, chip: document.querySelector('.tp-look')?.textContent || null }; })()`;
  const box = await page.evaluate(() => { const r = document.querySelector('.scene-canvas canvas, canvas.scene-canvas, .scene-canvas')?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : { x: 600, y: 400 }; });
  await page.mouse.move(box.x, box.y);
  await page.mouse.click(box.x, box.y); // foco na tela (gesto do usuário)
  const c0 = await ev(page, `return ${cam};`);
  // 1) Y liga a câmera pelo mouse
  await page.keyboard.press('KeyY');
  await sleep(500);
  const c1 = await ev(page, `return ${cam};`);
  // mover o mouse SEM botão
  for (let i = 1; i <= 10; i++) { await page.mouse.move(box.x + i * 15, box.y + i * 4); await sleep(30); }
  await sleep(300);
  const c2 = await ev(page, `return ${cam};`);
  await page.screenshot({ path: `${outDir}/mouselook.png` });
  // 2) Esc solta
  await page.keyboard.press('Escape');
  await sleep(500);
  const c3 = await ev(page, `return ${cam};`);
  // mover sem botão agora não gira
  for (let i = 1; i <= 6; i++) { await page.mouse.move(box.x - i * 15, box.y); await sleep(30); }
  const c4 = await ev(page, `return ${cam};`);
  // 3) botão direito arrastando continua funcionando
  await page.mouse.move(box.x, box.y);
  await page.mouse.down({ button: 'right' });
  for (let i = 1; i <= 8; i++) { await page.mouse.move(box.x + i * 12, box.y); await sleep(30); }
  await page.mouse.up({ button: 'right' });
  await page.keyboard.press('Escape'); // fecha menu de contexto, se abriu
  const c5 = await ev(page, `return ${cam};`);
  // 4) o mesmo por código (caso o navegador sem janela não deixe travar o ponteiro): look() gira
  const c6 = await ev(page, `const c = window.vtt.cameras; const y0 = c.followYaw; c.look(100, 0); return { d: +(c.followYaw - y0).toFixed(4) };`);
  out.steps = { c0, c1, c2, c3, c4, c5, c6 };
  const lockOk = c1.look && c1.locked;
  out.lockSupported = lockOk;
  out.pass = c1.look && (lockOk ? Math.abs(c2.yaw - c1.yaw) > 0.1 : true) && !c3.look && Math.abs(c4.yaw - c3.yaw) < 1e-4 && Math.abs(c5.yaw - c4.yaw) > 0.1 && c6.d !== 0 && /mouse/.test(c0.chip || '');
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  if (out.errors.length) out.pass = false;
  return out;
};
