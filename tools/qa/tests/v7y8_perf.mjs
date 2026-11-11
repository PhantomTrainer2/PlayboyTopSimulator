// V7-Y8 (item 40, medição 3): desempenho EM REGIME da cidade medieval grande com fosso e caverna (ou sem os dois).
// Gera a cidade (mesma chamada do diálogo), cria em lotes, assenta 12 s e mede, com a câmera parada:
//  - pior quadro e mediana (rAF) em 2 vistas: do alto e da rua (câmera a 1,7 m);
//  - draw calls e triângulos por quadro (renderer.info, 6 quadros por vista);
//  - tempo de criação (lotes).
// Env: VAR = on (fosso + caverna, padrão) | off (sem fosso, sem caverna); SIZE (large), SEED (4), FRAMES (240 por vista).
import { mainEval, joinAsGM } from '../lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const E = process.env, VAR = E.VAR || 'on', SIZE = E.SIZE || 'large', SEED = Number(E.SEED || 4), FR = Number(E.FRAMES || 240);
  const moat = VAR === 'on' ? "'on'" : "'off'", cave = VAR === 'on' ? 'true' : 'false';
  const out = { var: VAR, size: SIZE, seed: SEED, views: {} };
  await joinAsGM(page, base);
  const g = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createScene } = await import('/js/shared/entities.js');
    const { createInBatches } = await import('/js/ui/generatorDialog.js');
    const old = Object.keys(st.scene.entities);
    for (let i = 0; i < old.length; i += 400) await st.deleteEntities(old.slice(i, i + 400));
    const m = generateMap('medieval-city', { size: '${SIZE}', seed: ${SEED}, relief: 'hills', moat: ${moat}, cave: ${cave} });
    const r = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'Cidade perf (${VAR})' }) });
    const sid = r.id;
    const t1 = performance.now();
    await createInBatches(app, m.entities, sid);
    const createMs = Math.round(performance.now() - t1);
    st.viewScene(sid);
    await app.socket.request('scene.activate', { id: sid });
    await st.updateScene(sid, { 'environment.timeOfDay': 11, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    await new Promise(res => setTimeout(res, 12000));
    return { createMs, n: m.entities.length, moat: !!m.city.moat, cave: !!m.city.cave, bridges: m.city.moat?.bridges ?? 0, tokens: m.city.tokens, sid };
  `, 900000);
  if (!g.ok) return { ...out, error: g.e };
  Object.assign(out, g.r);

  const view = async (name, cam, tgt) => {
    const r = await mainEval(page, `
      const app = window.vtt, R = app.engine.renderer;
      app.cameras.setMode('orbit');
      app.engine.camera.position.set(${cam.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 2500));
      // quadros: intervalo entre rAFs (pior e mediana); draw calls e triângulos por quadro
      const dts = []; let last = performance.now(); const calls = [], tris = [];
      if (R?.info) R.info.autoReset = false;
      for (let k = 0; k < ${FR}; k++) {
        if (R?.info) { R.info.reset(); }
        await new Promise(r => requestAnimationFrame(r));
        const now = performance.now(); dts.push(now - last); last = now;
        if (R?.info && k < 6) { calls.push(R.info.render.calls); tris.push(R.info.render.triangles); }
      }
      if (R?.info) R.info.autoReset = true;
      const s = [...dts].sort((a, b) => a - b);
      return { worst: Math.round(s[s.length - 1]), p95: Math.round(s[Math.floor(s.length * 0.95)]), median: Math.round(s[s.length >> 1]), over100: dts.filter(d => d > 100).length, calls, tris };
    `, 300000);
    out.views[name] = r.ok ? r.r : { error: r.e };
  };
  await view('topo', [0, 170, 170], [0, 0, 0]);
  await view('rua', [0, 2.5, 60], [0, 2, 0]);
  const errs = msgs.filter(m => /\[(error|pageerror)\]/.test(m) && !/favicon|ERR_NAME/.test(m));
  out.errors = errs.length;
  out.pass = !!g.ok && Object.values(out.views).every(v => !v.error);
  return out;
};
