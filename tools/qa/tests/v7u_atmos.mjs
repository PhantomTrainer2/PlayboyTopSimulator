// V7 (U-atmosfera, blocos 1–3) — mapa cyberpunk: conta as peças novas (hologramas, telões, letreiros suspensos,
// enxames, blimps, carros ao longe, chaminés), tira prints de rua / meia altura / topo e mede draw calls e FPS com a
// atmosfera LIGADA e DESLIGADA (app.settings.cyberAtmos.on = false esconde os objetos: é o custo que a atmosfera põe).
// SIZE=large SEED=4 Q=alta TAG=u1. pass = sem erro de página, peças presentes e medição feita nas 3 vistas.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', TAG = process.env.TAG || 'u1';
  const out = { SIZE, SEED, Q, TAG, views: {} };
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 60000);
  const made = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('cyberpunk', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map, E = m.entities, props = E.filter(e => e.kind === 'prop');
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const cnt = re => props.filter(p => re.test(String(p.primitive || ''))).length;
    const B0 = m.scene.bounds, mx = B0.minX + B0.size / 2, mz = B0.minZ + B0.size / 2;
    const street = props.filter(p => p.primitive === 'floor' && /Rua|Avenida/.test(p.name || '') && Math.max(p.params.w, p.params.d) > 30).sort((a, b) => Math.hypot(a.position[0] - mx, a.position[2] - mz) - Math.hypot(b.position[0] - mx, b.position[2] - mz))[0];
    window.__t.bounds = m.scene.bounds; window.__t.street = street ? { x: street.position[0], z: street.position[2], w: street.params.w, d: street.params.d } : null;
    return { n: E.length, genMs: g.genMs, bounds: m.scene.bounds.size,
      holo: cnt(/^pack:holo-big$/), led: cnt(/^pack:led-wall$/), span: cnt(/^pack:neon-span$/), swarm: cnt(/^pack:air-swarm$/),
      blimp: cnt(/^pack:air-blimp$/), flyers: cnt(/^pack:air-flyers$/), chimneys: E.filter(e => e.kind === 'emitter' && e.name === 'Chaminé').length,
      kinds: t.count(E) };`, 600000);
  out.made = made.r || { error: String(made.e || '').slice(0, 500) };
  if (!made.r) { out.pass = false; return out; }
  await page.waitForTimeout(+(process.env.WAIT || 25000)); // a cidade aparece aos poucos
  const b = await mainEval(page, `return { b: window.__t.bounds, s: window.__t.street };`);
  const B = b.r.b, S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
  const st = b.r.s || { x: cx, z: cz, w: 8, d: 8 };
  const along = st.w >= st.d ? [1, 0] : [0, 1];
  const L = Math.min(Math.max(st.w, st.d) / 2 - 3, 25);
  const VIEWS = {
    top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz],
    mid: [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6],
    street: [st.x - along[0] * L, 1.7, st.z - along[1] * L, st.x + along[0] * 10, 1.6, st.z + along[1] * 10],
  };
  // estado da atmosfera: 'on' = ligada (padrão), 'off' = objetos escondidos pelo módulo
  const setAtmos = on => mainEval(page, `window.vtt.settings.cyberAtmos = { on: ${on} }; window.vtt.cyberAtmos?.refresh?.(); await window.__t.sleep(1200); return 1;`, 30000);
  for (const [k, c] of Object.entries(VIEWS)) {
    const row = { };
    for (const phase of ['on', 'off', 'on2', 'off2']) {
      await setAtmos(phase.startsWith('on'));
      row[phase] = (await mainEval(page, `const t = window.__t; t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(2500); return await t.measure(120);`, 120000)).r;
      if (phase === 'on') await page.screenshot({ path: `${outDir}/e_${TAG}_cyberpunk_${k}.png` });
    }
    await setAtmos(true);
    out.views[k] = row;
  }
  // vista extra: holograma de perto (para ver a animação e a leitura)
  const hol = await mainEval(page, `
    const v = [...window.vtt.scenes.views.values()].find(v => /holo-big/.test(v.e?.primitive || '') && v.content);
    if (!v) return { none: true };
    const p = v.e.position; window.__t.cam(p[0] + 9, 4.5, p[2] + 9, p[0], p[1] + 5, p[2]); await window.__t.sleep(2000); return { pos: p };`, 60000);
  if (hol.r && !hol.r.none) { await page.waitForTimeout(400); await page.screenshot({ path: `${outDir}/e_${TAG}_cyberpunk_holo.png` }); }
  out.holoNear = hol.r || null;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length && (out.made.holo + out.made.led + out.made.span + out.made.swarm) > 0
    && ['top', 'mid', 'street'].every(k => out.views[k]?.on?.frame && out.views[k]?.off?.frame);
  return out;
};
