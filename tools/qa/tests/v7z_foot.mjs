// V7-Z (2) — pegadas (mods/footprints.js): um token que anda sobre neve deixa pegadas de neve; o pool tem 120 e
// recicla; liga/desliga em Ajustes funciona; as pegadas somem depois de `life` segundos.
// Gera o japão feudal (médio, semente 4), põe neve acumulada e anda um token 8 m. pass = pegadas de neve aparecem
// ao andar, live ≤ 120 depois de 150 carimbos, nada aparece com o mod desligado e tudo some após a duração.
// SEED=4 SIZE=medium
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { genMap } from './v5l_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 4), SIZE = process.env.SIZE || 'medium', TYPE = process.env.TYPE || 'japan-feudal-inverno';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js');`, 120000);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    ${genMap(TYPE, SEED, SIZE)}
    return 1;`, 300000);
  await new Promise(r => setTimeout(r, 15000));
  // neve acumulada (clima de neve já com o chão coberto)
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    await st.updateScene(st.viewSceneId, { 'weather.type': 'snow', 'weather.intensity': 0.9, 'weather.snowCover': { enabled: true, maxHeight: 0.3, accumulateMinutes: 1, startedAt: Date.now() - 3600000 } });
    await new Promise(r => setTimeout(r, 6000));
    return 1;`, 120000);

  // token de teste, andando sobre o pátio (x de -4 a +4 m a partir do centro do mapa)
  const start = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const B = globalThis.__qaMap.scene.bounds, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('token', { name: 'Pegadas QA', position: [cx - 4, 0, cz], facing: 0, vision: { enabled: false } })]);
    await new Promise(r => setTimeout(r, 2500));
    const t = Object.values(st.scene.entities).find(e => e.name === 'Pegadas QA');
    window.__stepN = 0;
    window.__progs0 = app.engine.renderer.info.programs.length; // linha de base depois do token (que compila o próprio modelo)
    app.scenes.on('token.step', ({ view }) => { if (view?.e?.name === 'Pegadas QA') window.__stepN++; });
    return { id: t?.id || null, cx, cz };`, 60000);
  const S = start.r ?? start;
  // V8 (P5): o aquecimento em segundo plano (fila do progressiveWarm: variantes de bolha dos andares ocultos, aquecedores dos módulos) ainda pode estar
  // terminando; sem esperar, os programas PRECOMPILE dele entravam na conta da caminhada (+3..+18). A linha de base é tirada depois que assenta.
  await settleWarm(page, 120000);
  await mainEval(page, 'window.__progs0 = window.vtt.engine.renderer.info.programs.length; return 1;', 30000);
  // medição (depois de criar o token, que compila o próprio modelo): maior intervalo entre quadros (rAF) durante a caminhada
  const sampler = `window.__ft = { max: 0, last: 0, n: 0, on: true }; const tick = t => { if (window.__ft.last) window.__ft.max = Math.max(window.__ft.max, t - window.__ft.last); window.__ft.last = t; window.__ft.n++; if (window.__ft.on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); return 1;`;
  await mainEval(page, sampler, 60000);
  const walk = async (x0, z, n, dx) => mainEval(page, `
    const st = window.vtt.store;
    for (let i = 1; i <= ${n}; i++) { await st.updateEntity(${JSON.stringify(S.id)}, { position: [${x0} + ${dx} * i, 0, ${z}] }); await new Promise(r => setTimeout(r, 380)); }
    await new Promise(r => setTimeout(r, 1500));
    return 1;`, 120000);
  const probe = () => mainEval(page, `const app = window.vtt; return app.footprints.state();`, 30000);

  const res = { SEED, SIZE, id: S.id };
  // anda 8 m (16 passos de 0,5 m) sobre a neve
  await mainEval(page, `
    const app = window.vtt, st = app.store, B = globalThis.__qaMap.scene.bounds;
    const cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
    for (let i = 1; i <= 16; i++) { await st.updateEntity(${JSON.stringify(S.id)}, { position: [cx - 4 + i * 0.5, 0, cz] }); await new Promise(r => setTimeout(r, 380)); }
    await new Promise(r => setTimeout(r, 1500));
    return 1;`, 120000);
  const after = await probe();
  res.afterWalk = after.r ?? after;
  const perf = await mainEval(page, `const app = window.vtt; const r = { progs0: window.__progs0, progsWalk: app.engine.renderer.info.programs.length, maxFrameMs: Math.round(window.__ft.max), frames: window.__ft.n }; window.__ft.on = false; return r;`, 30000);
  res.perf = perf.r ?? perf;
  // mesma caminhada com o mod desligado, para comparar o pior quadro na mesma cena
  await mainEval(page, `window.vtt.footprints.clear(); window.vtt.footprints.setEnabled(false); ${sampler}`, 60000);
  res.steps = (await mainEval(page, 'return window.__stepN;', 20000));
  res.steps = res.steps.r ?? res.steps;
  res.snowAmount = (await mainEval(page, 'return window.vtt.groundCover?.snowAmount ?? null;', 20000));
  res.snowAmount = res.snowAmount.r ?? res.snowAmount;

  // limite do pool: 150 carimbos seguidos de neve → ao todo 120 vivas
  await mainEval(page, `
    const app = window.vtt, v = app.scenes.view(${JSON.stringify(S.id)});
    for (let i = 0; i < 150; i++) app.footprints.stamp(v, [${S.cx} + i * 0.02, 0, ${S.cz} + 1], 'snow', { hx: 1, hz: 0, side: i % 2 ? 1 : -1 });
    return 1;`, 60000);
  res.afterStamp = (await probe()).r ?? null;

  // desligado em Ajustes: nenhum passo novo
  await mainEval(page, `window.vtt.footprints.clear(); window.vtt.footprints.setEnabled(false); return 1;`, 30000);
  await mainEval(page, `
    const app = window.vtt, st = app.store, B = globalThis.__qaMap.scene.bounds;
    const cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
    for (let i = 1; i <= 6; i++) { await st.updateEntity(${JSON.stringify(S.id)}, { position: [cx + i * 0.5, 0, cz + 2] }); await new Promise(r => setTimeout(r, 380)); }
    await new Promise(r => setTimeout(r, 1500));
    return 1;`, 120000);
  const perfOff = await mainEval(page, `const r = { maxFrameMs: Math.round(window.__ft.max), frames: window.__ft.n }; window.__ft.on = false; return r;`, 30000);
  res.perfOff = perfOff.r ?? perfOff;
  res.disabled = (await probe()).r ?? (await probe());
  await mainEval(page, `window.vtt.footprints.setEnabled(true); window.vtt.footprints.setLife(20); return 1;`, 30000);

  // somem depois de `life` (20 s no teste)
  await new Promise(r => setTimeout(r, 24000));
  res.afterLife = (await probe()).r ?? (await probe());
  await mainEval(page, `window.vtt.footprints.setLife(60); return 1;`, 30000);

  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  const kinds = res.afterWalk?.kinds || {};
  res.pass = !res.errors.length
    && (kinds.snow || 0) > 0
    && res.afterWalk.live <= res.afterWalk.pool
    && res.afterStamp?.live === res.afterStamp?.pool
    && res.afterStamp?.live <= 120
    && res.disabled?.live === 0
    && res.afterLife?.live === 0
    && res.perf && (res.perf.progsWalk - res.perf.progs0) <= 1
    && res.perf.maxFrameMs < 100
    && res.perfOff?.maxFrameMs != null; // o pior quadro sem o mod fica registrado para comparação (não é critério)
  return res;
};
