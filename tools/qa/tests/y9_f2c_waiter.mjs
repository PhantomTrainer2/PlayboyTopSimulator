// V9 (2.3a extra) — garçom/barista MORTO não anda. Gera um restaurante, espera um garçom (npcWalkers) estar ANDANDO com a câmera perto,
// mata (actions.kill, pose 'dead') e confere que view._walk.walking fica false em ≤ 2 s e continua false por 4 s. Controle: antes de
// matar, walking era true. Código do último commit: o garçom morto continuava andando (suspeita por leitura; este teste mede).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const g = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    await t.gen('restaurant', { size: 'medium', seed: 1, style: 'modern' });
    await t.sleep(2500);
    const toks = app.scenes.tokens().filter(v => v.e?.npc?.role === 'waiter' || v.e?.npc?.role === 'barista');
    let pick = null;
    for (const v of toks) {
      const p = v.targetPos; t.cam(p.x + 4, p.y + 3, p.z + 4, p.x, p.y + 1, p.z); await t.sleep(700);
      if (v._walk?.r) { pick = v.e.id; break; }
    }
    if (!pick) return { pick: null, candidates: toks.length };
    // espera (até 70 s) o garçom estar andando
    let walking = false;
    for (let i = 0; i < 280 && !walking; i++) { walking = !!app.scenes.view(pick)._walk?.walking; if (!walking) await t.sleep(250); }
    if (!walking) return { pick, walking: false };
    await app.actions.kill(pick, { ask: false });
    const t0 = performance.now(); let stoppedAt = null, back = false;
    while (performance.now() - t0 < 6000) {
      const w = !!app.scenes.view(pick)._walk?.walking;
      if (!w && stoppedAt === null) stoppedAt = Math.round(performance.now() - t0);
      if (w && stoppedAt !== null) back = true;
      await t.sleep(100);
    }
    return { pick, walking: true, dead: app.scenes.isDead(app.store.entity(pick)), stoppedAt, back };`, 300000);
  const r = g.r || {};
  const pass = !!r.walking && !!r.dead && r.stoppedAt !== null && r.stoppedAt <= 2000 && !r.back;
  return { g, pass, PASS: pass };
};
