// V7 (item 26) — diagnóstico do atropelamento: trajeto de um carro com um token 3 m à frente (sem asserções).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 60000);
  const setup = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    const R = window.__tr || (window.__tr = {}); R.hurts = []; R.sleep = ms => new Promise(r => setTimeout(r, ms));
    app.socket.on('destr.hurt', m => { for (const h of m.list || []) R.hurts.push({ id: h.id, amount: h.amount, at: performance.now() }); });
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    const g = await t.gen('cyberpunk', { size: 'medium', seed: 4 });
    const m = g.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false; flat.traffic = m.scene.traffic;
    await st.updateScene(st.viewSceneId, flat);
    await app.socket.request('scene.activate', { id: st.viewSceneId }, 20000);
    R.sid = st.viewSceneId;
    await t.sleep(5000);
    return { cars: app.trafficCyber.rows.filter(([, q]) => !q.fly).length, host: st.isAutomationHost };
  `, 900000);
  if (!setup.r) return { pass: false, e: String(setup.e || '').slice(0, 300) };
  const trace = await mainEval(page, `
    const t = window.__t, R = window.__tr, app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const ground = () => app.trafficCyber.rows.filter(([, q]) => !q.fly);
    // carro com a maior sequência de deslocamento: escolhe o primeiro que anda
    const A = new Map(ground().map(([id, q]) => [id, q]));
    await t.sleep(600);
    const B = ground();
    const mv = B.find(([id, q]) => A.has(id) && q.v >= 5);
    if (!mv) return { none: true };
    const [mid] = mv;
    const q0 = app.trafficCyber.rows.find(([id]) => id === mid)[1]; const tk = [q0.x + Math.sin(q0.yaw) * 3, 0, q0.z + Math.cos(q0.yaw) * 3];
    const v = [Math.sin(q0.yaw), Math.cos(q0.yaw)];
    const tok = createEntity('token', { name: 'Diag', position: [q0.x + v[0] * 3, 0, q0.z + v[1] * 3] });
    tok.id = 'ztrdiag' + Date.now();
    await st.createEntities([tok], R.sid);
    const log = [];
    const h0 = R.hurts.length;
    for (let k = 0; k < 25; k++) {
      await t.sleep(120);
      const c = app.trafficCyber.rows.find(([id]) => id === mid);
      log.push(c ? [Math.round(c[1].x * 100) / 100, Math.round(c[1].z * 100) / 100, Math.round(Math.hypot(c[1].x - tok.position[0], c[1].z - tok.position[2]) * 100) / 100, Math.round(c[1].v * 10) / 10] : null);
    }
    const hurts = R.hurts.slice(h0).filter(h => h.id === tok.id);
    await app.socket.request('entity.delete', { sceneId: R.sid, ids: [tok.id] }).catch(() => null);
    return { mid, tokPos: tok.position, startYaw: q0.yaw, log, hurts, hostFlag: st.isAutomationHost, tokInScene: !!st.scene.entities?.[tok.id] };
  `, 120000);
  return { pass: true, setup: setup.r, trace: trace.r || { e: String(trace.e || '').slice(0, 300) } };
};
