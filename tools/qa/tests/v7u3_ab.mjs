// V7 (U-atmosfera2, item 5): A/B de desempenho da atmosfera cyberpunk (ligada x desligada).
// Mesma cena (cidade grande, semente 4, alta), duas vistas (rua e topo), 3 repetições com a ordem alternada
// (ligada-desligada, desligada-ligada, ...) para espalhar o ruído da máquina carregada. Desligada = app.settings.cyberAtmos.on = false.
// Medida principal: DRAW CALLS por quadro (determinística); também quadro (ms) e CPU do PostFX (ms), com mediana.
// pass = as 12 medições saíram (3 reps x 2 condições x 2 vistas).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', REPS = +(process.env.REPS || 3);
  const out = { SIZE, SEED, Q, REPS, runs: [] };
  await joinAsGM(page, base);
  // máquina carregada: o timeout de 15 s do socket estoura; só no harness, 120 s por padrão
  await mainEval(page, `const s = window.vtt.socket; if (!s.__slow) { const o = s.request.bind(s); s.request = (t, p = {}, to = 120000) => o(t, p, to); s.__slow = true; } return 1;`, 30000);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  const made = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) }, 120000);
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('cyberpunk', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const B = m.scene.bounds, mx = B.minX + B.size / 2, mz = B.minZ + B.size / 2;
    const street = m.entities.filter(p => p.kind === 'prop' && p.primitive === 'floor' && /Rua|Avenida/.test(p.name || '') && Math.max(p.params.w, p.params.d) > 30)
      .sort((a, b) => Math.hypot(a.position[0] - mx, a.position[2] - mz) - Math.hypot(b.position[0] - mx, b.position[2] - mz))[0];
    window.__t.bounds = B; window.__t.street = street ? { x: street.position[0], z: street.position[2], w: street.params.w, d: street.params.d } : null;
    return { n: m.entities.length, size: B.size };`, 900000);
  out.made = made.r || { error: String(made.e || '').slice(0, 300) };
  if (!made.r) { out.pass = false; return out; }
  await new Promise(r => setTimeout(r, +(process.env.WAIT || 20000))); // a cidade aparece aos poucos
  const bb = (await mainEval(page, `return { b: window.__t.bounds, s: window.__t.street };`)).r;
  const B = bb.b, S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
  const st = bb.s || { x: cx, z: cz, w: 8, d: 8 };
  const along = st.w >= st.d ? [1, 0] : [0, 1];
  const L = Math.min(Math.max(st.w, st.d) / 2 - 3, 25);
  const VIEWS = {
    rua: [st.x - along[0] * L, 1.7, st.z - along[1] * L, st.x + along[0] * 10, 1.6, st.z + along[1] * 10],
    topo: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz],
  };
  const setAtmos = on => mainEval(page, `window.vtt.settings.cyberAtmos = { on: ${on} }; window.vtt.cyberAtmos?.refresh?.(); await window.__t.sleep(1500); return 1;`, 60000);
  for (const [k, c] of Object.entries(VIEWS)) {
    await mainEval(page, `window.__t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await window.__t.sleep(2000); return 1;`, 60000);
    for (let rep = 0; rep < REPS; rep++) {
      const order = rep % 2 === 0 ? [true, false] : [false, true]; // alterna a ordem a cada repetição
      for (const on of order) {
        await setAtmos(on);
        const m = (await mainEval(page, `return await window.__t.measure(90);`, 300000)).r;
        out.runs.push({ view: k, rep: rep + 1, atmos: on ? 'ligada' : 'desligada', ...(m || {}) });
      }
    }
    await setAtmos(true);
  }
  const med = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
  out.medianas = {};
  for (const k of Object.keys(VIEWS)) for (const cond of ['ligada', 'desligada']) {
    const rows = out.runs.filter(r => r.view === k && r.atmos === cond);
    out.medianas[k + '_' + cond] = { calls: med(rows.map(r => r.calls)), frame: med(rows.map(r => r.frame)), cpu: med(rows.map(r => r.cpu)), n: rows.length };
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 6);
  out.pass = out.runs.length === REPS * 2 * Object.keys(VIEWS).length && out.runs.every(r => r.calls != null);
  return out;
};
