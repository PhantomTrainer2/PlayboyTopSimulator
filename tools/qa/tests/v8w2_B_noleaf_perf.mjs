// V9 otimização (média/alta): linha de base por mapa e câmera, na mesma sessão.
// Por quadro inteiro (evento 'rendered'): p50/p95/pior do intervalo, desenhos e triângulos; GPU do pós-processamento
// (consulta de tempo); programas, geometrias, texturas, heap JS; tempo de criação (createMs/viewsMs) como proxy de entrada.
// Env: MAP (id do gerador), SIZE, SEED, Q (media|alta), NPCS (máx. tokens na cena, padrão 20), CAMS (top,mid,street), N (quadros).
// Ex.: MAP=cyberpunk SIZE=large SEED=4 Q=media TAG=base node run.mjs http://localhost:3501 tests/v9p_base.mjs out/v9p
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

// Agrega o perfil de CPU (CDP) por função: tempo próprio (self) em ms, somado por função+arquivo:linha.
function summarize(profile, top = 30) {
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const self = new Map();
  for (let i = 0; i < profile.samples.length; i++) { const id = profile.samples[i]; self.set(id, (self.get(id) || 0) + (profile.timeDeltas[i] || 0)); }
  const agg = new Map(); let total = 0;
  for (const [id, us] of self) {
    const n = byId.get(id), cf = n.callFrame; const key = `${cf.functionName || '(anon)'} ${(cf.url || '').split('/').slice(-2).join('/')}:${cf.lineNumber + 1}`;
    agg.set(key, (agg.get(key) || 0) + us); total += us;
  }
  return { totalMs: Math.round(total / 1000), top: [...agg].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, us]) => [k, +(us / 1000).toFixed(1)]) };
}

export default async ({ page, ctx, base, outDir, msgs }) => {
  const MAP = process.env.MAP || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4);
  const Q = process.env.Q || 'media', NPCS = +(process.env.NPCS || 20), N = +(process.env.N || 180);
  const CAMS = (process.env.CAMS || 'top,mid,street').split(',');
  const TAG = process.env.TAG || 'x';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `window.__noLeaves = true; await window.__t.mods(); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {}
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}' });
    await window.__t.sleep(1000); return 1;`, 120000);
  const g = (await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 15 });
    const g = await t.gen('${MAP}', { size: '${SIZE}', seed: ${SEED} });
    // ~NPCS tokens: remove os excedentes (a cena de teste tem poucos personagens)
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const extra = toks.slice(${NPCS}).map(e => e.id);
    if (extra.length) await st.deleteEntities(extra);
    await t.sleep(3000);
    // espera o aquecimento de shaders do preset terminar (overlay "Preparando gráficos")
    for (let k = 0; k < 120; k++) { const busy = [...document.querySelectorAll('*')].some(e => e.childElementCount === 0 && /Preparando gráficos/.test(e.textContent || '')); if (!busy) break; await t.sleep(500); }
    await t.sleep(2000);
    const toksNow = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const pts = toksNow.map(e => e.position).filter(Boolean);
    const cx = pts.reduce((a, p) => a + p[0], 0) / Math.max(1, pts.length), cz = pts.reduce((a, p) => a + p[2], 0) / Math.max(1, pts.length);
    const first = pts[0] || [cx, 0, cz];
    return { createMs: g.createMs, viewsMs: g.viewsMs, genMs: g.genMs, n: g.n, tokens: toksNow.length, center: [cx, cz], first, bounds: g.map.scene.bounds?.size ?? null, longFrames: g.longFrames, worstFrame: g.worstFrame };
  `, 900000)).r;
  const camDef = {
    top: [g.center[0], 60, g.center[1] + 2, g.center[0], 0, g.center[1]],
    mid: [g.center[0], 14, g.center[1] + 30, g.center[0], 1, g.center[1]],
    street: [g.first[0], 1.6, g.first[2] - 6, g.first[0], 1.6, g.first[2]],
  };
  const out = { cfg: { MAP, SIZE, SEED, Q, NPCS, TAG }, scene: g, cams: {}, prof: {} };
  const PROF = process.env.PROF ? process.env.PROF.split(',') : [];
  let cdp = null;
  for (const c of CAMS) {
    const [px, py, pz, tx, ty, tz] = camDef[c];
    if (PROF.includes(c)) { cdp = await ctx.newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await cdp.send('Profiler.start'); }
    const r = (await mainEval(page, `
      const t = window.__t, app = t.app, R = app.engine.renderer, info = R.info, P = app.engine.postfx;
      t.cam(${px}, ${py}, ${pz}, ${tx}, ${ty}, ${tz});
      await t.sleep(2500); await t.frames(40);
      const gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      info.autoReset = false; info.reset();
      // cpu = tempo de JS do laço do motor por quadro (atualizações + pré-render + pós-processamento);
      // gpu = consulta de tempo em volta do laço inteiro (custo real de GPU do quadro, sem o teto de 60 Hz).
      const ft = [], calls = [], tris = [], gpu = [], cpu = [], pend = [];
      let last = performance.now(), c0 = info.render.calls, t0 = info.render.triangles;
      if (${JSON.stringify(process.env.FREEZE || '0')} === '1') { let n = 0; app.engine.scene.traverse(o => { if (o.matrixAutoUpdate) { o.matrixAutoUpdate = false; n++; } }); window.__frozen = n; }
      const origLoop = app.engine._loop;
      const wrapped = () => {
        let q = null; if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
        const t = performance.now();
        try { return origLoop(); } finally { cpu.push(performance.now() - t); if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q); } }
      };
      const collect = () => { for (let i = pend.length - 1; i >= 0; i--) { const q = pend[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); pend.splice(i, 1); } } };
      R.setAnimationLoop(wrapped);
      const off = app.engine.on('rendered', () => {
        calls.push(info.render.calls - c0); tris.push(info.render.triangles - t0);
        const now = performance.now(); ft.push(now - last); last = now;
        c0 = info.render.calls; t0 = info.render.triangles;
        if (ext) collect();
      });
      await new Promise(res => { const iv = setInterval(() => { if (ft.length >= ${N}) { clearInterval(iv); res(); } }, 50); });
      off(); R.setAnimationLoop(origLoop); info.autoReset = true; await t.sleep(300); if (ext) collect();
      const q = (a, p) => { const s = a.slice(1).sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };
      const mem = info.memory || {};
      return { fps: +(1000 / q(ft, 0.5)).toFixed(1), p50: q(ft, 0.5), p95: q(ft, 0.95), worst: q(ft, 1), cpu50: q(cpu, 0.5), cpu95: q(cpu, 0.95), gpu50: q(gpu, 0.5), gpu95: q(gpu, 0.95), calls: q(calls, 0.5), tris: q(tris, 0.5),
        programs: info.programs?.length ?? null, geometries: mem.geometries ?? null, textures: mem.textures ?? null,
        heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, frames: ft.length };
    `, 900000)).r;
    out.cams[c] = r;
    if (cdp) { const { profile } = await cdp.send('Profiler.stop'); out.prof[c] = summarize(profile); await cdp.detach(); cdp = null; }
  }
  const meta = await mainEval(page, `const app = window.vtt; return { q: app.engine.settings.preset, ents: Object.keys(app.store.scene?.entities || {}).length, shadows: app.engine.settings.shadows, pixelRatio: app.engine.settings.pixelRatio, dpr: devicePixelRatio, vw: innerWidth, vh: innerHeight };`, 60000);
  out.meta = meta.r;
  out.errors = msgs.filter(m => /error|pageerror/i.test(m)).slice(0, 10);
  return out;
};
