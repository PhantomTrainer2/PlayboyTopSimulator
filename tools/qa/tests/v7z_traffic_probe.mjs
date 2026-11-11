// V7 (item 26) — sonda do tráfego: gera o cyberpunk, grava o grafo na cena e mede o que chega ao cliente.
// Diagnóstico (sem pass/fail rígido): contagem de nós/arestas, carros do servidor, quadros recebidos, custo do tick.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 60000);
  const r = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    const g = await t.gen('cyberpunk', { size: 'medium', seed: 4 });
    const m = g.map;
    const tr = m.scene.traffic;
    await st.updateScene(st.viewSceneId, { traffic: tr });
    await app.socket.request('scene.activate', { id: st.viewSceneId }, 20000);
    await t.sleep(6000);
    const stats = await app.socket.request('traffic.stats', {}, 20000).catch(e => ({ err: String(e.message || e) }));
    const rows1 = app.trafficCyber.rows;
    await t.sleep(2000);
    const rows2 = app.trafficCyber.rows;
    const moved = rows1.filter(([id, r]) => { const q = rows2.find(x => x[0] === id); return q && Math.hypot(q[1].x - r.x, q[1].z - r.z) > 0.5; }).length;
    return { nodes: tr?.nodes?.length, edges: tr?.edges?.length, hasKey: !!tr, stats, seen: rows1.length, seen2: rows2.length, moved, clientStats: app.trafficCyber.stats, frameSample: rows2.slice(0, 2) };
  `, 900000);
  await mainEval(page, `const rows = window.vtt.trafficCyber.rows; const r = rows.find(([id, q]) => !q.fly) || rows[0]; if (r) { const q = r[1]; window.__t.cam(q.x - 9, 6, q.z + 14, q.x, 0.6, q.z); } await window.__t.sleep(2500); return 1;`, 60000);
  const shot = await page.screenshot({ path: `${outDir}/traffic_probe.png` }).catch(() => null);
  return { pass: !!(r.r && r.r.edges > 0), probe: r.r || null, e: r.e || null, shot: !!shot, msgs: (msgs || []).slice(-20) };
};
