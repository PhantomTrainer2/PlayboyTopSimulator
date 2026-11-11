// V5 pacote P (103) — controle do show de luzes: menu do mestre → janela; mudar modo/cores pela janela; a jogadora
// vê o mesmo estado; "sincronizar com a música": graves no barramento de música viram batidas (oscilador de 55 Hz
// pulsando 2×/s); desligar o show apaga feixes e devolve as luzes de verdade à cor/brilho originais.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const out = {};
  out.gen = (await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 23, 'environment.timeSpeed': 0 });
    await f.clear();
    const m = await f.gen('nightclub', { size: 'medium', seed: 8, layout: 'cyber' }); await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { club: m.scene.club }); await f.ready(); await f.sleep(1500);
    // V7 (fechamento): a boate grande/cyber põe o palco do DJ ('dj-stage-big'), não a cabine ('dj-booth'); ambos são o "show"
    const dj = f.byPrim('dj-booth')[0] || f.byPrim('dj-stage-big')[0];
    const items = []; for (const fn of app.contextMenuProviders) { try { const r = fn({ entity: dj }); if (r) items.push(...r); } catch {} }
    const it = items.find(i => /Show de luzes/.test(i.label)); it?.action();
    await f.sleep(800);
    const win = document.querySelector('.window select');
    if (win) { win.value = 'arcoiris'; win.dispatchEvent(new Event('change')); }
    await f.sleep(1200);
    return { menu: items.map(i => i.label), mode: st.scene.club?.mode, light: (() => { const l = f.ents(e => e.show === 'stage')[0]; const L = app.scenes.view(l.id)?.light; return L ? { col: '#' + L.color.getHexString(), dim: L.userData.dim } : null; })() };`, 150000)).r;
  await page.screenshot({ path: `${outDir}/p_show_window.png` });
  const { ctx: pctx, page: pp } = await joinAsPlayer(browser, base, roomId, 'Lia', msgs);
  await pp.waitForTimeout(3000);
  out.player = (await mainEval(pp, `const s = window.vtt.places.show.state(); return { on: s.on, mode: s.mode, fixtures: s.fixtures };`)).r;
  await pctx.close();
  // música: 55 Hz pulsando no barramento de música (o show segue os graves)
  out.sync = (await mainEval(page, `
    const app = window.vtt, A = app.audio, st = app.store, f = window.__f;
    try { await A.ctx.resume?.(); } catch {}
    const o = A.ctx.createOscillator(); o.frequency.value = 55; const g = A.ctx.createGain(); g.gain.value = 0;
    o.connect(g); g.connect(A.buses.music); o.start();
    const t0 = A.ctx.currentTime; for (let k = 0; k < 40; k++) { g.gain.setValueAtTime(0.9, t0 + k * 0.5); g.gain.setValueAtTime(0.0, t0 + k * 0.5 + 0.12); }
    await f.sleep(800);
    const b0 = app.places.show.state().beatN; let e = 0; for (let k = 0; k < 20; k++) { await f.sleep(150); e = Math.max(e, app.places.show.state().energy); }
    const b1 = app.places.show.state().beatN;
    o.stop();
    // desligar: feixes somem, luzes voltam
    await st.updateScene(st.viewSceneId, { club: { ...app.places.show.state().cfg, on: false } }); await f.sleep(800);
    const l = f.ents(e => e.show === 'stage')[0]; const L = app.scenes.view(l.id)?.light;
    const { mats } = await import('/js/places/show.js');
    return { ctxState: A.ctx.state, energy: e, beats: b1 - b0, off: { beamVisible: mats.beam(0).visible, laserVisible: mats.laser(0).visible, dim: L?.userData.dim, col: L ? '#' + L.color.getHexString() : null, entityColor: l.color } };`, 60000)).r;
  const ok = out.gen.menu.some(l => /Show de luzes/.test(l)) && out.gen.mode === 'arcoiris' && out.player.mode === 'arcoiris' && out.player.on
    && out.sync.off.beamVisible === false && out.sync.off.dim === 1 && (out.sync.ctxState !== 'running' || out.sync.beats >= 2);
  const bad = msgs.filter(m => /pageerror|\[error\]/.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: ok && !bad.length, out, bad: bad.slice(0, 8) };
};
