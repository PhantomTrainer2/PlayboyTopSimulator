// V7 (Z, item 2, desempenho): A/B do pós-passo de pisos soltos (build/themeCity.js, mergeLooseFloors) na MESMA sessão.
// Gera o mesmo cyberpunk duas vezes: 'antes' (window.__cyNoMerge = true: pisos como entidades soltas) e 'depois' (padrão).
// Mede callsFull (quadro inteiro) nas vistas topo/meia/rua e a altura do chão (surfaceHeightAt) em pontos de rua e de lote,
// para confirmar que o token continua no mesmo nível. pass = depois <= antes nas vistas (com folga de 3%) e alturas iguais (±1 cm).
// SIZE=large SEED=4 Q=alta node run.mjs http://localhost:3500 tests/v7z_floors_ab.mjs out/v7z_floors
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta';
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 60000);
  const out = { SIZE, SEED, Q, modes: {}, pass: false };
  for (const mode of ['antes', 'piso', 'depois']) {
    // antes: nada fundido; piso: só pisos (poças como antes); depois: pisos e poças
    const g = await mainEval(page, `
      const t = window.__t, st = t.app.store, app = t.app;
      window.__cyNoMerge = ${mode === 'antes'}; window.__cyNoPud = ${mode === 'piso'};
      const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
      const { createScene } = await import('/js/shared/entities.js');
      const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
      st.viewScene(sc.id); await t.sleep(1500);
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
      const T0 = performance.now();
      const gen = await t.gen('cyberpunk', { size: '${SIZE}', seed: ${SEED} });
      const createMs = Math.round(performance.now() - T0);
      window.__cyNoMerge = false; window.__cyNoPud = false;
      const m = gen.map, E = m.entities;
      const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
      flat['vision.fogOfWar'] = false;
      await st.updateScene(st.viewSceneId, flat);
      // rua: piso 'floor' nomeado Rua/Avenida (antes) ou célula cy-floors chamada Rua (depois): centro do primeiro retângulo
      let street = null;
      const sf = E.find(e => e.kind === 'prop' && e.primitive === 'floor' && /Rua|Avenida/.test(e.name || '') && Math.max(e.params.w, e.params.d) > 30);
      if (sf) street = { x: sf.position[0], z: sf.position[2], w: sf.params.w, d: sf.params.d };
      else { const cf = E.find(e => e.kind === 'prop' && e.primitive === 'pack:cy-floors' && e.name === 'Rua' && e.params?.r?.length >= 6); if (cf) { const r = cf.params.r; street = { x: cf.position[0] + r[0], z: cf.position[2] + r[1], w: r[2], d: r[3] }; } }
      // pontos de teste de altura: MESMAS coordenadas nos dois modos (grade 3x3 no centro do mapa, espaçamento 25 m)
      const pts = []; const bb = m.scene.bounds, cxp = bb.minX + bb.size / 2, czp = bb.minZ + bb.size / 2;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) pts.push([cxp + i * 25 + 0.5, czp + j * 25 + 0.5]);
      window.__t.bounds = m.scene.bounds; window.__t.street = street;
      window.__t.pts = pts;
      const nFloor = E.filter(e => e.kind === 'prop' && e.primitive === 'floor' && !e.groupId).length;
      const nCy = E.filter(e => e.kind === 'prop' && e.primitive === 'pack:cy-floors').length;
      return { n: E.length, createMs, nFloor, nCy, street, pts, bounds: m.scene.bounds.size };
    `, 900000);
    if (!g.r) { out.modes[mode] = { error: String(g.e).slice(0, 400) }; continue; }
    await page.waitForTimeout(+(process.env.WAIT || 25000));
    const b = await mainEval(page, `return { b: window.__t.bounds, s: window.__t.street, pts: window.__t.pts };`, 240000);
    const B = b.r.b, S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
    const stt = b.r.s || { x: cx, z: cz, w: 8, d: 8 };
    const along = stt.w >= stt.d ? [1, 0] : [0, 1];
    const L = Math.min(Math.max(stt.w, stt.d) / 2 - 3, 25);
    const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6], street: [stt.x - along[0] * L, 1.7, stt.z - along[1] * L, stt.x + along[0] * 10, 1.6, stt.z + along[1] * 10] };
    const M = { n: g.r.n, createMs: g.r.createMs, nFloor: g.r.nFloor, nCy: g.r.nCy, views: {}, heights: [] };
    // altura do chão nos pontos de teste (mesma consulta que o token usa para andar)
    const h = await mainEval(page, `const app = window.__t.app; return (window.__t.pts || []).map(([x, z]) => app.scenes.surfaceHeightAt(x, z, 5));`, 120000);
    M.heights = h.r || [];
    for (const [k, c] of Object.entries(VIEWS)) {
      await mainEval(page, `window.__t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await window.__t.sleep(2500); return 1;`, 300000);
      const mf = (await mainEval(page, `
        const t = window.__t, app = t.app, R = app.engine.renderer, P = app.engine.postfx, E = app.engine;
        const full = []; const origRender = P.render;
        const hA = () => { R.info.autoReset = false; R.info.reset(); };
        P.render = function (...a) { const r = origRender.apply(this, a); full.push(R.info.render.calls); return r; };
        E.preRender.unshift(hA);
        try { for (let i = 0; i < 60; i++) await new Promise(r => requestAnimationFrame(r)); }
        finally { P.render = origRender; E.preRender.splice(E.preRender.indexOf(hA), 1); R.info.autoReset = true; }
        const s = full.slice().sort((x, y) => x - y);
        return { callsFull: s.length ? s[s.length >> 1] : null, nFull: full.length };
      `, 240000)).r;
      M.views[k] = mf;
    }
    out.modes[mode] = M;
  }
  const a = out.modes.antes, d = out.modes.depois, pz = out.modes.piso;
  if (pz?.views) out.piso = Object.fromEntries(Object.keys(pz.views).map(k => [k, pz.views[k].callsFull]));
  if (a?.views && d?.views) {
    out.delta = Object.fromEntries(Object.keys(a.views).map(k => [k, [a.views[k].callsFull, d.views[k].callsFull]]));
    out.heightDiff = a.heights.map((v, i) => Math.round(Math.abs(v - (d.heights[i] ?? NaN)) * 1000) / 1000);
    const okV = Object.keys(a.views).every(k => d.views[k].callsFull <= a.views[k].callsFull * 1.03);
    const okH = out.heightDiff.length > 0 && out.heightDiff.every(v => v <= 0.01);
    out.pass = okV && okH;
  }
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 5);
  return out;
};
