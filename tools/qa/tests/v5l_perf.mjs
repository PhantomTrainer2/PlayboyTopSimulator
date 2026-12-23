// V5-L — custo dos efeitos novos (pedido 1) numa cidade com rio, qualidade Q (ultra/alta), dia e noite.
// A/B no MESMO quadro em blocos de 4 quadros com o lado sorteado (o ruído da GPU dividida com outros testes se cancela):
//   "antes" = passes volumétrico e DoF desligados (enabled = false; nada recompila) e o alimentador parado;
//   "agora" = tudo ligado. GPU por EXT_disjoint_timer_query_webgl2 em volta do PostFX.render inteiro; CPU do
//   alimentador (escolha de luzes/janelas, foco do DoF) e do PostFX por performance.now; quadro inteiro (p50).
// Também confere: nenhum programa de shader novo durante a medição. Env: Q (ultra), FRAMES (500), TIME (day|night).
import { joinAsGM } from '../lib.mjs';
import { ev, genMap, RETRY } from './v5l_lib.mjs';

export default async ({ page, base, msgs }) => {
  const Q = process.env.Q || 'ultra', TIME = process.env.TIME || 'night';
  await joinAsGM(page, base);
  const r = await ev(page, `
    const app = window.vtt, st = app.store, THREE = await import('three');
    ${RETRY}
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    ${genMap('city', 3, 'medium', "app.water?.decorateMap?.(m, { kind: 'river', seed: 3 });")}
    await retry(() => st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ${TIME === 'day' ? 16.5 : 21.5}, 'environment.timeSpeed': 0 }));
    // um carro com faróis e um token com lanterna no centro
    const { createEntity } = await import('/js/shared/entities.js');
    await retry(() => st.createEntities([createEntity('prop', { name: 'Carro P', primitive: 'veh:sedan', position: [2, 0, 2], rotation: [0, 0.6, 0] }),
      createEntity('token', { name: 'Lanterna P', position: [0, 0, 0], facing: 0.4, gear: { flashlight: { on: true, onAt: Date.now(), battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10 } } })]));
    // os efeitos ligados (em "alta" DoF e volumétrica vêm desligados: mede o custo de quem liga nos Ajustes)
    await app.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}', dof: true, volumetric: true, lightBeams: true, inkTrails: true });
    // V7-P2: os passes ligam quando a compilação em segundo plano termina (postfx._prepPass): espera ligarem
    for (let i = 0; i < 200 && !(app.engine.postfx.volPass?.enabled && app.engine.postfx.dofPass?.enabled); i++) await new Promise(r => setTimeout(r, 300));
    await new Promise(r => setTimeout(r, 2000));
    const car = Object.values(st.scene.entities).find(e => e.name === 'Carro P');
    await retry(() => st.updateEntity(car.id, { 'vehicle.lights': true }));
    app.scenes.captureProbes?.(true);
    const C = app.cameras; C.setMode('orbit');
    app.engine.camera.position.set(14, 16, 18); C.controls.target.set(0, 0, 0); C.controls.update();
    await new Promise(r => setTimeout(r, 4000));
    const P = app.engine.postfx, V = app.visualFx.vol;
    if (!P.volPass || !P.dofPass) return { error: 'passes ausentes', vol: !!P.volPass, dof: !!P.dofPass };
    const gl = app.engine.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const T = { old: { gpu: [], cpuPf: [], cpuFeed: [], frame: [] }, new: { gpu: [], cpuPf: [], cpuFeed: [], frame: [], volGpu: [], dofGpu: [] } };
    // custo isolado de cada passe (consultas aninhadas não são permitidas: só quando PART pede o passe sozinho)
    const passT = [];
    const wrapPass = (pass, key) => { const orig = pass.render; pass.render = function (...a) { let q = null; if (ext && on && PASS_ONLY) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); } try { return orig.apply(pass, a); } finally { if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); passT.push([q, key]); } } }; return () => { pass.render = orig; }; };
    const PASS_ONLY = '${process.env.PART || 'all'}' === 'pass';
    const unV = wrapPass(P.volPass, 'volGpu'), unD = wrapPass(P.dofPass, 'dofGpu');
    const pend = []; let mode = 'new', on = false, n = 0, last = performance.now();
    const pfRender = P.render;
    P.render = function (...a) {
      let q = null; if (ext && on && !PASS_ONLY) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
      const t = performance.now();
      try { return pfRender.apply(P, a); } finally { if (on) T[mode].cpuPf.push(performance.now() - t); if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push([q, mode]); } }
    };
    const feed = V.frame;
    V.frame = function (dt) { if (mode === 'old') return; const t = performance.now(); try { return feed.call(V, dt); } finally { if (on) T[mode].cpuFeed.push(performance.now() - t); } };
    const collectP = () => { for (let i = passT.length - 1; i >= 0; i--) { const [q, key] = passT[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) T.new[key].push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); passT.splice(i, 1); } } };
    const collect = () => { collectP(); for (let i = pend.length - 1; i >= 0; i--) { const [q, md] = pend[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) T[md].gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); pend.splice(i, 1); } } };
    const off = app.engine.onUpdate(() => {
      collect();
      const now = performance.now(); if (on) T[mode].frame.push(now - last); last = now;
      if (n++ % 4 === 0) mode = Math.random() < 0.5 ? 'old' : 'new';
      const PART = '${process.env.PART || 'all'}';
      if (PART === 'pass') { mode = 'new'; P.volPass.enabled = P.dofPass.enabled = true; return; }
      P.volPass.enabled = PART === 'dof' ? true : mode === 'new';
      P.dofPass.enabled = PART === 'vol' ? true : mode === 'new';
    }, -1000);
    await new Promise(r => setTimeout(r, 1500));
    const prog0 = app.engine.renderer.info.programs.length;
    on = true;
    await new Promise(res => { const t0 = performance.now(); const f = () => { if (n > ${Number(process.env.FRAMES || 500)} + 100 || performance.now() - t0 > 90000) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    on = false; off(); await new Promise(r => setTimeout(r, 300)); collect();
    P.render = pfRender; V.frame = feed; unV(); unD(); P.volPass.enabled = P.dofPass.enabled = true;
    const prog1 = app.engine.renderer.info.programs.length;
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(3) : null; };
    const S = {}; for (const md of ['old', 'new']) S[md] = Object.fromEntries(Object.entries(T[md]).map(([k, v]) => [k, med(v)]));
    S.samples = { old: T.old.gpu.length, new: T.new.gpu.length };
    S.programs = [prog0, prog1];
    S.stats = { ...V.stats };
    S.entities = Object.keys(st.scene.entities).length;
    return S;`, 400000);
  const d = k => +(((r.new?.[k] ?? 0) - (r.old?.[k] ?? 0))).toFixed(3);
  const out = { Q, TIME, PART: process.env.PART || 'all', S: r, delta: { gpu: d('gpu'), cpuPf: d('cpuPf'), frame: d('frame'), feedCpu: r.new?.cpuFeed } };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = !r.error && r.programs?.[1] <= r.programs?.[0] && !out.errors.length; // nenhum programa NOVO durante a medição
  return out;
};
