// V5 pacote C — custo exato das partes novas do pós-processamento, alternando antes/agora A CADA QUADRO (o ruído de
// outros testes na mesma GPU se cancela). Cidade com rio em ultra (SSR + GTAO ligados), olhando a água.
// Partes medidas (GPU por EXT_disjoint_timer_query_webgl2 e CPU por performance.now):
//   - GTAO: mistura antiga × mistura com máscara de profundidade (pedido 10);
//   - SSR normais: MeshNormalMaterial × material com recorte por alfa + partículas fora (pedido 11);
//   - SSR metal: laço antigo × laço com recorte por alfa e lista de pulos.
// Env: FRAMES (600), VIEW (water). Saída: pass (cada parte ≤ +0,3 ms de GPU e ≤ +0,3 ms de CPU).
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeOrigAlias, KEEP_SSR } from './v5c_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await routeOrigAlias(page, base);
  await joinAsGM(page, base);
  const VIEW = process.env.VIEW || 'water';
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, THREE = await import('three');
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS.ultra });
    ${KEEP_SSR}
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('city', { size: 'medium', seed: 3 });
    app.water.decorateMap(m, { kind: 'river', seed: 3 });
    for (let i = 0; i < m.entities.length; i += 200) await st.createEntities(m.entities.slice(i, i + 200));
    const w = Object.values(st.scene.entities).find(e => e.kind === 'water');
    let wp = [0, 0, 0];
    if (w?.path?.length) { const p = w.path[Math.floor(w.path.length / 2)]; wp = [p[0], 0, p[1]]; } else if (w) wp = w.position;
    const toks = []; for (let i = 0; i < 6; i++) toks.push(createEntity('token', { name: 'T' + i, position: [wp[0] + 2 + i, 0, wp[2] + 3] }));
    await st.createEntities(toks);
    const PART = '${process.env.PART || 'postfx'}';
    // PART=env: tempo correndo + vento aleatório (o PostFX fica o atual nos dois lados)
    await st.updateScene(st.viewSceneId, PART === 'env' ? { 'environment.timeOfDay': 15, 'environment.timeSpeed': 2, 'weather.wind': [1.2, 0.5], 'weather.windRandom': 0.6 } : { 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
    await new Promise(r => setTimeout(r, 12000));
    app.scenes.captureProbes(true);
    const C = app.cameras; C.setMode('orbit');
    if ('${VIEW}' === 'away') C.focusOn([wp[0] + 60, 0, wp[2] + 60]); else C.focusOn(wp);
    await new Promise(r => setTimeout(r, 3000));
    const P = app.engine.postfx, ssr = P.ssrPass, ao = P.gtaoPass;
    if (!ssr || !ao) return { error: 'sem SSR/GTAO' };
    // peças "antes"
    const Old = await import('/__orig/js/engine/postfx.js');
    const tmp = new Old.PostFX(app.engine.renderer, app.engine.scene, app.engine.camera, app.engine.settings);
    const oldSSR = Object.getPrototypeOf(tmp.ssrPass);
    const oldOverride = oldSSR._renderOverride, oldMetal = oldSSR._renderMetalness;
    tmp.dispose();
    const { GTAOBlendShader } = await import('three/addons/shaders/GTAOShader.js');
    const nb = ao.blendMaterial;
    const oldBlend = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(GTAOBlendShader.uniforms), vertexShader: GTAOBlendShader.vertexShader, fragmentShader: GTAOBlendShader.fragmentShader, transparent: true, depthTest: false, depthWrite: false, blending: nb.blending, blendSrc: nb.blendSrc, blendDst: nb.blendDst, blendEquation: nb.blendEquation, blendSrcAlpha: nb.blendSrcAlpha, blendDstAlpha: nb.blendDstAlpha, blendEquationAlpha: nb.blendEquationAlpha });
    // (PostFX.render chama gtaoPass.setSceneDepth todo quadro: a mistura antiga ganha os uniforms sem uso)
    Object.assign(oldBlend.uniforms, { tSceneDepth: { value: null }, useMask: { value: 0 }, depthTol: { value: 0 }, cameraNear: { value: 0.1 }, cameraFar: { value: 1 } });
    const oldNormal = new THREE.MeshNormalMaterial(); oldNormal.blending = THREE.NoBlending;
    const newNormal = ssr.normalMaterial, newOverride = ssr._renderOverride, newMetal = ssr._renderMetalness, newBlend = nb;
    const gl = app.engine.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const T = { old: { ao: [], nrm: [], met: [], cAo: [], cNrm: [], cMet: [], frame: [] }, new: { ao: [], nrm: [], met: [], cAo: [], cNrm: [], cMet: [], frame: [] } };
    const pend = [];
    let mode = 'new', on = false;
    const timed = (key, fn) => function (...a) {
      let q = null; if (ext && on) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
      const t = performance.now();
      try { return fn.apply(this, a); } finally {
        if (on) T[mode]['c' + key[0].toUpperCase() + key.slice(1)].push(performance.now() - t);
        if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push([q, mode, key]); }
      }
    };
    // TOTAL=1: uma consulta só em volta do PostFX.render inteiro (as consultas por passe "vazam" tempo entre si)
    const TOTAL = ${process.env.TOTAL ? 'true' : 'false'};
    const aoRender = ao.render, pfRender = P.render;
    if (TOTAL) P.render = timed('ao', function (...a) { return pfRender.apply(P, a); });
    else ao.render = timed('ao', function (...a) { return aoRender.apply(ao, a); });
    ssr._renderOverride = function (renderer, mat, ...rest) {
      const isN = mat === newNormal || mat === oldNormal;
      const impl = mode === 'old' ? oldOverride : newOverride;
      return isN && !TOTAL ? timed('nrm', impl).call(ssr, renderer, mode === 'old' ? oldNormal : newNormal, ...rest) : impl.call(ssr, renderer, isN ? (mode === 'old' ? oldNormal : newNormal) : mat, ...rest);
    };
    ssr._renderMetalness = function (...a) { return TOTAL ? (mode === 'old' ? oldMetal : newMetal).apply(ssr, a) : timed('met', mode === 'old' ? oldMetal : newMetal).apply(ssr, a); };
    const collect = () => { for (let i = pend.length - 1; i >= 0; i--) { const [q, md, key] = pend[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) T[md][key].push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); pend.splice(i, 1); } } };
    let n = 0, last = performance.now();
    const EnvOld = (await import('/__orig/js/engine/environment.js')).Environment, EnvNew = (await import('/js/engine/environment.js')).Environment;
    const SmOld = (await import('/__orig/js/engine/sceneManager.js')).SceneManager, SmNew = (await import('/js/engine/sceneManager.js')).SceneManager;
    const WU = (await import('/js/engine/wind.js')).WIND_U;
    // o gancho da natureza regrava uWindTurb todo quadro: no lado "antes" zera depois dele
    app.engine.onUpdate(() => { if (PART === 'env' && mode === 'old') WU.uWindTurb.value = 0; }, 1000);
    const off = app.engine.onUpdate(() => {
      collect();
      const now = performance.now(); if (on) T[mode].frame.push(now - last); last = now;
      // blocos de 4 quadros com o lado sorteado: a sombra do sol redesenha a cada 2 (ou 8) quadros e com alternância
      // fixa ela caía sempre mais num lado só (viés de ~1 ms)
      if (n++ % 4 === 0) mode = Math.random() < 0.5 ? 'old' : 'new';
      if (PART === 'env') {
        app.environment.update = (mode === 'old' ? EnvOld : EnvNew).prototype.update;
        app.scenes._throttleSunShadow = (mode === 'old' ? SmOld : SmNew).prototype._throttleSunShadow;
        WU.uWindTurb.value = mode === 'old' ? 0 : 0.6;
      } else {
        ssr.normalMaterial = mode === 'old' ? oldNormal : newNormal;
        ao.blendMaterial = mode === 'old' ? oldBlend : newBlend;
      }
    }, -1000);
    await new Promise(r => setTimeout(r, 1500)); // aquece os dois lados
    on = true;
    await new Promise(res => { const t0 = performance.now(); const f = () => { if (n > ${Number(process.env.FRAMES || 600)} + 100 || performance.now() - t0 > 90000) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    on = false; off(); await new Promise(r => setTimeout(r, 300)); collect();
    ssr.normalMaterial = newNormal; ao.blendMaterial = newBlend; ssr._renderOverride = newOverride; ssr._renderMetalness = newMetal; ao.render = aoRender; P.render = pfRender;
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(3) : null; };
    const S = {}; for (const md of ['old', 'new']) S[md] = Object.fromEntries(Object.entries(T[md]).map(([k, v]) => [k, med(v)]));
    S.samples = { old: T.old.ao.length, new: T.new.ao.length };
    return S;`, 300000);
  const S = r.ok ? r.r : { error: r.e };
  const d = k => (S.new?.[k] ?? 0) - (S.old?.[k] ?? 0);
  // TOTAL: 'ao' = GPU do PostFX inteiro e 'cAo' = CPU dele
  const pass = !S.error && (process.env.TOTAL ? d('ao') <= 1.5 && d('cAo') <= 0.5 : ['ao', 'nrm', 'met'].every(k => d(k) <= 0.3) && ['cAo', 'cNrm', 'cMet'].every(k => d(k) <= 0.3));
  return { pass, VIEW, S, delta: Object.fromEntries(['ao', 'nrm', 'met', 'cAo', 'cNrm', 'cMet'].map(k => [k, +d(k).toFixed(3)])), errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
