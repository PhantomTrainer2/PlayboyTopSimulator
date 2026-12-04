// V6-C (11): guardar na mochila o que se pega do cenário. Jogadora em 3ª pessoa diante de velas no chão:
// "E — Pegar … · B guarda na mochila"; B pega e guarda direto (toast com espaço); E pega na mão → etiqueta "✋ Na mão"
// com Guardar/Largar; ARRASTA a etiqueta para a mochila aberta → guardado; mochila cheia → aviso e a vela fica no chão;
// menu do botão direito tem "Guardar direto na mochila"; pelo console o servidor recusa (longe, de outro, móvel
// grande, mochila cheia). Prints: v6c-stow-hint.png, v6c-stow-chip.png, v6c-stow-drag.png, v6c-stow-full.png
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pp = P.page;
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  out.ids = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    await st.createEntities([
      createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [pid], facing: Math.PI / 2 }),
      createEntity('token', { name: 'Outro', position: [3, 0, 0] }),
    ]);
    const c1 = await app.spawnPrimitive('pack:candle', [0, 0, 1.1]);
    const c2 = await app.spawnPrimitive('pack:candle', [0.3, 0, 1.0]);
    const c3 = await app.spawnPrimitive('pack:candle', [-0.4, 0, 1.0]);
    const far = await app.spawnPrimitive('pack:candle', [12, 0, 0]);
    const ward = await app.spawnPrimitive('pack:wardrobe-old', [-2, 0, 1.5]);
    await new Promise(r => setTimeout(r, 1500));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { tok: E('Heroína'), other: E('Outro'), c1, c2, c3, far, ward };`);
  const { tok, other, c1, c2, c3, far, ward } = out.ids;
  await pp.waitForTimeout(1500);
  const toasts = () => ev(pp, `return [...document.querySelectorAll('.toast, .toasts > *')].map(x => x.textContent.trim()).slice(-3);`);
  // 1) 3ª pessoa de frente para as velas: o "E" lembra a tecla
  out.hint = await ev(pp, `
    const app = window.vtt; const v = app.scenes.view('${tok}');
    app.interaction.select(['${tok}']); app.cameras.setMode('follow', { view: v }); app.cameras.followYaw = Math.PI; app.cameras.followPitch = 0.45;
    const shown = () => { const el = document.querySelector('.tp-hint'); return el && el.style.display !== 'none' ? el.textContent : null; };
    for (let i = 0; i < 40 && !shown(); i++) await new Promise(r => setTimeout(r, 150));
    return shown();`);
  await pp.screenshot({ path: `${outDir}/v6c-stow-hint.png` });
  // 2) B pega e guarda direto
  await pp.mouse.click(120, 420); // foco na tela (chão vazio)
  await pp.keyboard.press('KeyB');
  await pp.waitForTimeout(1500);
  out.afterB = await ev(pp, `const st = window.vtt.store; const t = st.entity('${tok}'); return { left: [${JSON.stringify(c1)}, ${JSON.stringify(c2)}, ${JSON.stringify(c3)}].filter(id => st.entity(id)).length, items: (t.inventory?.items || []).map(i => i.name + '×' + i.qty + (i.weight ? ' ' + i.weight + 'kg' : '')), held: t.held?.name || null };`);
  out.toastB = await toasts();
  // 3) E pega na mão → etiqueta; abre a mochila; arrasta a etiqueta para dentro
  await pp.keyboard.press('KeyF');
  await pp.waitForTimeout(1600);
  out.held = await ev(pp, `const t = window.vtt.store.entity('${tok}'); const c = document.querySelector('.stow-chip'); return { held: t.held?.name || null, chip: c && c.style.display !== 'none' ? c.textContent : null };`);
  await pp.screenshot({ path: `${outDir}/v6c-stow-chip.png` });
  await ev(pp, `window.vtt.inventory.open('${tok}'); await new Promise(r => setTimeout(r, 600)); return 1;`);
  out.card = await ev(pp, `const c = document.querySelector('.stow-card'); return c ? c.textContent : null;`);
  await pp.screenshot({ path: `${outDir}/v6c-stow-drag.png` });
  let dragOk = 'n/a';
  try { await pp.dragAndDrop('.stow-chip', '.inv-grid', { timeout: 5000 }); dragOk = 'mouse'; }
  catch (e) {
    dragOk = 'sintético';
    await ev(pp, `const dt = new DataTransfer(); const src = document.querySelector('.stow-chip'), dst = document.querySelector('.inv-grid');
      src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt })); return 1;`);
  }
  await pp.waitForTimeout(1200);
  out.afterDrag = await ev(pp, `const t = window.vtt.store.entity('${tok}'); return { how: ${JSON.stringify(dragOk)}, held: t.held?.name || null, items: (t.inventory?.items || []).map(i => i.name + '×' + i.qty) };`);
  out.toastDrag = await toasts();
  // 4) menu do botão direito na vela que sobrou
  out.menu = await ev(pp, `const app = window.vtt; app._contextMenu({ entity: app.store.entity('${c3}'), x: 500, y: 300, point: null }); await new Promise(r => setTimeout(r, 300));
    const m = [...document.querySelectorAll('.ctx-menu > *')].map(x => x.textContent.trim()); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return m;`);
  // 5) mochila cheia (mestre limita a 2 espaços) → aviso, a vela fica no chão
  out.slotsSet = await ev(page, `const app = window.vtt; await app.store.updateEntity('${c3}', { name: 'Vela vermelha' });
    const n = (app.store.entity('${tok}').inventory?.items || []).length; await app.inventory.setSlots('${tok}', Math.max(1, n)); return n;`);
  await pp.waitForTimeout(800);
  await pp.keyboard.press('KeyB');
  await pp.waitForTimeout(1500);
  out.full = { c3: await ev(pp, `return !!window.vtt.store.entity('${c3}');`), toast: await toasts() };
  await pp.screenshot({ path: `${outDir}/v6c-stow-full.png` });
  // 6) pelo console
  out.cheat = await ev(pp, `
    const app = window.vtt, s = app.socket, sid = app.store.viewSceneId;
    const t = async (f) => { try { const r = await f(); return 'OK ' + JSON.stringify(r ?? '').slice(0, 80); } catch (e) { return 'ERRO ' + e.message; } };
    return {
      full: await t(() => s.request('inv.pickStow', { sceneId: sid, tokenId: '${tok}', propId: '${c3}', meta: { name: 'Vela' } })),
      far: await t(() => s.request('inv.pickStow', { sceneId: sid, tokenId: '${tok}', propId: '${far}', meta: {} })),
      notMine: await t(() => s.request('inv.pickStow', { sceneId: sid, tokenId: '${other}', propId: '${c3}', meta: {} })),
      big: await t(() => s.request('inv.pickStow', { sceneId: sid, tokenId: '${tok}', propId: '${ward}', meta: {} })),
    };`);
  out.c3still = await ev(page, `return !!window.vtt.store.entity('${c3}');`);
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 20);
  const C = out.cheat;
  out.pass = /B guarda na mochila/.test(out.hint || '') && out.afterB.left === 2 && out.afterB.items.length === 1 && out.toastB.some(x => /Guardado na mochila/.test(x))
    && !!out.held.held && /Guardar/.test(out.held.chip || '') && /Na mão/.test(out.card || '')
    && !out.afterDrag.held && (out.afterDrag.items.length === 2 || out.afterDrag.items.join().includes('×2'))
    && out.menu.some(x => /Guardar direto na mochila/.test(x))
    && out.full.c3 && out.full.toast.some(x => /Não cabe/.test(x))
    && /^ERRO .*Não cabe/.test(C.full) && /^ERRO .*Longe/.test(C.far) && /^ERRO/.test(C.notMine) && /^ERRO/.test(C.big) && out.c3still && !out.errors.length;
  return out;
};
