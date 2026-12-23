// V9 (F3P-4) — trocar a qualidade gráfica no meio do jogo sem congelar. Vila pequena (semente 7) + 24 bonecos a 3,4–23 m; troca pelo mesmo caminho dos
// Ajustes (app.applyGraphics). Sequência alta → ultra → alta → ultra → média, navegador novo. Em TODAS: nenhum quadro > 200 ms a partir da troca; durante
// a preparação nenhum > 1,2 s, no máximo 5 acima de 250 ms e média <= 40 ms; nenhum boneco em meia resolução por mais de 0,5 s; preset certo no painel e no
// localStorage. Mais: troca dupla rápida (ultra e, 200 ms depois, média) e, só no código novo, objeto criado/apagado durante a espera, troca de cena durante
// a espera (vários pedidos seguidos = 1 aviso só) e o teto de tempo.
// OLD=1 serve os 5 arquivos do último commit (tem que FALHAR). ONLY=seq pula os casos extras; ONLY=ultra para depois da 1ª troca (diagnóstico).
// Uso: GPU=1 node run.mjs http://localhost:<porta> tests/y9_f3p_preset.mjs out/f3p_preset
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM } from '../lib.mjs';
import { routeProbe, N_HELPERS, ev } from './y9_npc_lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FILES = ['engine/sceneManager.js', 'engine/renderer.js', 'app.js', 'characters/dollMedia.js', 'ui/panels/settingsPanel.js'];
const N = 24;

const PAGE = `
  const app = window.vtt, E = app.engine, S = app.scenes;
  const M = window.__m = { frames: [], tReq: 0, tSwitch: null, armed: false, half: new Map(), halfMax: 0, overlay: 0, toasts: 0, watchdog: 0 };
  const o = E.applyGraphics;
  E.applyGraphics = function (g, ...r) {
    if (g && Object.keys(g).length === 1 && g.ssr === false) { M.watchdog++; return; } // o vigia de FPS fica de fora
    if (M.armed && M.tSwitch == null) M.tSwitch = performance.now();
    return o.call(this, g, ...r);
  };
  // diagnóstico: lotes da preparação (quanto a placa levou em cada um) e quem consulta programa já descartado
  M.lotes = { n: 0, somaMs: 0, maxMs: 0, teto10s: 0, programas: 0 };
  const pr = S._programsReady;
  if (pr) S._programsReady = function (list, nx) {
    const t0 = performance.now();
    return pr.call(this, list, nx).then(() => { const d = performance.now() - t0, L = M.lotes; L.n++; L.somaMs += d; L.programas += list.length; if (d > L.maxMs) L.maxMs = d; if (d > 9900) L.teto10s++; });
  };
  const gl = E.renderer.getContext(), gpp = gl.getProgramParameter.bind(gl);
  M.glNull = [];
  gl.getProgramParameter = (p, q) => { const v = gpp(p, q); if (v === null && M.glNull.length < 4) M.glNull.push(new Error().stack.split(String.fromCharCode(10)).slice(2, 8).map(x => x.trim().split('/js/').pop()).join(' < ')); return v; };
  new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.textContent?.includes('Preparando a nova qualidade') && n.classList?.contains('toast')) M.toasts++; }).observe(document.body, { childList: true, subtree: true });
  let last = performance.now();
  const loop = () => {
    const now = performance.now(), dt = now - last; last = now;
    if (M.armed) {
      M.frames.push([now, dt]);
      if (M.tSwitch == null) M.fila = [S._cq?.wait?.length ?? 0, S._nxJobs?.size ?? 0]; // [lotes na fila, objetos novos em preparo] no último quadro antes da troca
      if (document.querySelector('.warm-overlay')) M.overlay++;
      for (const x of window.__n.list(30)) {
        const bad = !x.shown || x.shown < x.want * 0.55;
        const s = bad ? (M.half.get(x.id) || 0) + dt : 0;
        M.half.set(x.id, s); if (s > M.halfMax) M.halfMax = s;
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  M.request = async (name, extra = {}) => {
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    const g = { ...(E.pending || E.settings) }; // como o painel de Ajustes
    if (QUALITY_PRESETS[name]) Object.assign(g, QUALITY_PRESETS[name], { preset: name });
    Object.assign(g, extra);
    app.applyGraphics(g);
  };
  // quadro médio do jogo ANTES do pedido (referência da mesma sessão)
  M.base = async () => { const t0 = performance.now(); let n = 0; while (performance.now() - t0 < 3000) { await new Promise(r => requestAnimationFrame(r)); n++; } return +((performance.now() - t0) / n).toFixed(1); };
  M.arm = () => { M.frames.length = 0; M.half.clear(); M.halfMax = 0; M.overlay = 0; M.toasts = 0; M.tSwitch = null; M.lotes = { n: 0, somaMs: 0, maxMs: 0, teto10s: 0, programas: 0 }; M.armed = true; M.tReq = performance.now(); };
  M.panel = async () => {
    const m = await import('/js/ui/panels/settingsPanel.js'), el = document.createElement('div');
    m.renderSettingsPanel(app, el);
    return [...el.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'ultra') && [...s.options].some(o => o.value === 'custom'))?.value ?? null;
  };
  M.state = () => ({
    preset: E.settings.preset, pending: E.pending ? E.pending.preset : null, nextRatio: E.nextRatio ?? null, ssr: E.settings.ssr,
    saved: JSON.parse(localStorage.getItem('vtt:settings') || '{}').graphics?.preset ?? null,
    busy: S._cq?.busy ?? 0, wait: S._cq?.wait?.length ?? 0, overlayOn: !!document.querySelector('.warm-overlay'), programs: E.renderer.info.programs.length,
  });
  // um quadro entra se COMEÇA dentro da janela: o congelamento antigo é um quadro só, maior que a própria janela
  M.report = () => {
    const sw = M.tSwitch ?? Infinity, before = M.frames.filter(f => f[0] < sw).map(f => f[1]), after = M.frames.filter(f => f[0] >= sw && f[0] - f[1] < sw + 10000).map(f => f[1]);
    const max = a => a.length ? Math.round(Math.max(...a)) : 0;
    return { esperaMs: M.tSwitch == null ? null : Math.round(M.tSwitch - M.tReq),
      prep: { quadros: before.length, maxMs: max(before), acima250: before.filter(x => x > 250).length, mediaMs: before.length ? +(before.reduce((a, b) => a + b, 0) / before.length).toFixed(1) : 0, longos: before.filter(x => x > 250).map(Math.round) },
      troca: { quadros: after.length, maxMs: max(after), acima200: after.filter(x => x > 200).map(Math.round) },
      lotes: { ...M.lotes, somaMs: Math.round(M.lotes.somaMs), maxMs: Math.round(M.lotes.maxMs) },
      filaNaTroca: M.fila,
      npcMeiaResMs: Math.round(M.halfMax), overlayQuadros: M.overlay, avisos: M.toasts };
  };
  return 1;`;

export default async ({ page, base, msgs, outDir }) => {
  const OLD = process.env.OLD === '1';
  const head = OLD ? Object.fromEntries(FILES.map(f => [f, execFileSync('git', ['show', 'HEAD:public/js/' + f], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })])) : {};
  // NXAWAIT=1 (A/B): quem cria o objeto volta a esperar a passada da qualidade nova (como no protótipo)
  const patches = process.env.NXAWAIT === '1' ? { 'engine/sceneManager.js': [["const job = this._warmObj(obj, { ...opts, priority: true }, nx).catch(err => logLimited('warn', '[cena] preparação de objeto novo', err));\n    const jobs = (this._nxJobs ||= new Set());\n    jobs.add(job);\n    job.finally(() => jobs.delete(job));", 'await this._warmObj(obj, { ...opts, priority: true }, nx);']] } : {};
  await routeProbe(page, patches, head);
  await joinAsGM(page, base);
  await ev(page, N_HELPERS);
  const out = { OLD, NXAWAIT: process.env.NXAWAIT === '1' };
  const t0 = Date.now();
  out.cena = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters, sc = app.scenes, info = app.engine.renderer.info;
    const { generateMap } = await import('/js/engine/generators.js'), { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400)).catch(() => 0);
    const L = [];
    for (let i = 0; i < ${N}; i++) {
      const row = i / 4 | 0, col = i % 4, z = 3.4 + row * 3.9, x = (col - 1.5) * z * 0.26, r = C.randomRecipe(90001 + i * 37, {});
      L.push(createEntity('token', { name: 'B' + i, position: [+x.toFixed(2), 0, +z.toFixed(2)], facing: -Math.PI / 2, media: C.media(r), size: C.tokenSize(r), collider: { radius: 0.25, height: 1.7 } }));
    }
    await st.createEntities(L);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, 'environment.weather': 'clear' });
    window.__t.cam(0, 1.75, 0, 0, 1.35, 6);
    let last = -1, still = 0; for (let i = 0; i < 120 && still < 6; i++) { await window.__t.sleep(1000); const n = info.programs.length + sc.views.size; still = n === last ? still + 1 : 0; last = n; }
    const settle = await sc.progressive.settle(180000);
    return { vistas: sc.views.size, programas: info.programs.length, preset: app.engine.settings.preset, settle };`, 420000);
  out.cena.cargaMs = Date.now() - t0;
  if (process.env.ONLY === 'load') { out.pass = true; return out; } // só o tempo de carga da cena (A/B)
  await ev(page, PAGE);

  /** Dispara a troca e acompanha por consultas (sem um evaluate preso durante a preparação). */
  const until = async (name, maxMs = 260000) => {
    const t0 = Date.now();
    for (;;) {
      await page.waitForTimeout(2000);
      const s = await ev(page, `const M = window.__m, s = M.state(); s.afterMs = M.tSwitch == null ? -1 : performance.now() - M.tSwitch; return s;`, 240000);
      if (!s.pending && s.preset === name && s.afterMs > 10000) return s;
      if (Date.now() - t0 > maxMs) return { ...s, timeout: true };
    }
  };
  const run = async (name, during = null) => {
    const base = await ev(page, `return await window.__m.base();`, 240000);
    await ev(page, `window.__m.arm(); await window.__m.request('${name}'); return 1;`, 240000);
    const extra = during ? await during() : undefined;
    const panel = await ev(page, `return await window.__m.panel();`, 240000);
    const end = await until(name);
    const r = await ev(page, `const M = window.__m; const r = M.report(); M.armed = false; return r;`);
    r.quadroAntesMs = base; r.painelNaEspera = panel; r.painelFim = await ev(page, `return await window.__m.panel();`); r.fim = end; if (extra) r.extra = extra;
    await ev(page, `await window.vtt.scenes.progressive.settle(120000); return 1;`, 180000);
    return r;
  };

  // objeto criado e outro apagado no meio da 1ª preparação (a mais longa)
  const propsDuring = OLD ? null : async () => {
    await page.waitForTimeout(4000);
    return ev(page, `
      const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
      const pend = !!app.engine.pending, all = Object.values(st.scene.entities).filter(e => e.kind === 'prop' && app.scenes.view(e.id)?.content);
      const src = all.find(e => /barrel|crate|table|chest/i.test(e.primitive)) || all[0];
      const e = createEntity('prop', { ...structuredClone(src), id: undefined, position: [1.6, 0, 2.6] });
      const t0 = performance.now(); await st.createEntities([e]);
      const id = Object.values(st.scene.entities).filter(x => x.kind === 'prop' && Math.abs(x.position[0] - 1.6) < 0.01 && Math.abs(x.position[2] - 2.6) < 0.01)[0]?.id;
      for (let i = 0; i < 400 && !app.scenes.view(id)?.content; i++) await new Promise(r => setTimeout(r, 50));
      const ms = Math.round(performance.now() - t0), visivel = !!app.scenes.view(id)?.content;
      const del = all.find(x => x.id !== src.id); await st.deleteEntities([del.id]);
      return { naEspera: pend, primitiva: src.primitive, apareceuMs: ms, visivel, apagado: !app.scenes.view(del.id) };`, 120000);
  };

  out.seq = {};
  out.seq.ultra1 = await run('ultra', process.env.ONLY === 'ultra' ? null : propsDuring);
  // ONLY=ultra: diagnóstico curto (só a 1ª troca)
  if (process.env.ONLY === 'ultra') { out.glProgramaDescartado = await ev(page, `return window.__m.glNull;`); return out; }
  await page.screenshot({ path: `${outDir}/preset_${OLD ? 'old' : 'new'}_ultra.png` });
  out.seq.alta1 = await run('alta');
  out.seq.ultra2 = await run('ultra');
  out.seq.media = await run('media');
  await page.screenshot({ path: `${outDir}/preset_${OLD ? 'old' : 'new'}_media.png` });

  // troca dupla rápida
  out.alta2 = await run('alta');
  await ev(page, `window.__m.arm(); await window.__m.request('ultra'); await new Promise(r => setTimeout(r, 200)); await window.__m.request('media'); return 1;`, 240000);
  const dEnd = await until('media');
  out.dupla = { ...(await ev(page, `const M = window.__m; const r = M.report(); M.armed = false; return r;`)), fim: dEnd };

  if (!OLD && process.env.ONLY !== 'seq') {
    // troca de cena durante a espera (baixa: sem sombras = programas novos), com 3 pedidos seguidos no meio
    await ev(page, `window.__m.arm(); await window.__m.request('baixa'); return 1;`);
    await page.waitForTimeout(1500);
    for (const x of [1.05, 1.1, 1.15]) { await ev(page, `await window.__m.request(null, { exposure: ${x} }); return 1;`); await page.waitForTimeout(900); }
    out.cenaNaEspera = await ev(page, `
      const app = window.vtt, st = app.store, M = window.__m; const { createScene } = await import('/js/shared/entities.js');
      app.applyGraphics({ particles: 0.77 }); // ajuste avulso: soma-se à qualidade em preparação, sem cancelá-la, e já vale na tela
      const antes = { ...M.state(), exposure: app.engine.settings.exposure, particles: app.engine.settings.particles };
      const r = await app.socket.request('scene.create', { scene: createScene({ name: 'Vazia QA' }) });
      const id = r?.id || r?.sceneId || Object.values(st.state.scenes).find(s => s.name === 'Vazia QA')?.id;
      const t0 = performance.now(); st.viewScene(id);
      for (let i = 0; i < 400 && (app.engine.pending || app.engine.settings.preset !== 'baixa'); i++) await new Promise(r => setTimeout(r, 25));
      const ms = Math.round(performance.now() - t0);
      return { antes: { pending: antes.pending, preset: antes.preset, exposure: antes.exposure, particles: antes.particles }, particles: app.engine.settings.particles, aplicouMs: ms, avisos: M.toasts, exposure: app.engine.settings.exposure, viu: st.viewSceneId === id };`, 240000);
    out.cenaNaEspera.settle = await ev(page, `return await window.vtt.scenes.progressive.settle(120000);`, 180000);
    await page.waitForTimeout(3000);
    out.cenaNaEspera.fim = await ev(page, `window.__m.armed = false; return window.__m.state();`);
    // teto de tempo: o temporizador de 300 s encurtado para 250 ms (só neste teste)
    out.teto = await ev(page, `
      const app = window.vtt, M = window.__m, o = window.setTimeout;
      window.setTimeout = (f, ms, ...a) => o(f, ms === 300000 ? 250 : ms, ...a);
      M.arm();
      try { await M.request(null, { preset: 'custom', shadows: true, maxLights: 9, maxShadowLights: 1 }); } finally { window.setTimeout = o; }
      for (let i = 0; i < 1200 && app.engine.pending; i++) await new Promise(r => o(r, 25));
      const r = { trocouMs: M.tSwitch == null ? null : Math.round(M.tSwitch - M.tReq), ...M.state() };
      M.armed = false; return r;`, 240000);
    out.teto.settle = await ev(page, `return await window.vtt.scenes.progressive.settle(120000);`, 180000);
    out.teto.fim = await ev(page, `return window.__m.state();`);
  }

  out.watchdog = await ev(page, `return window.__m.watchdog;`);
  out.glProgramaDescartado = await ev(page, `return window.__m.glNull;`);
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 10);

  const seq = [...Object.entries(out.seq), ['alta2', out.alta2]];
  const limpo = s => !s.pending && s.nextRatio !== 0 && (s.nextRatio == null || s.nextRatio === 1) && !s.busy && !s.wait && !s.overlayOn;
  const c = out.checks = {};
  for (const [k, r] of seq) {
    const want = k.replace(/\d$/, '');
    c[k + '_troca'] = r.troca.maxMs <= 200 && !r.fim.timeout;
    c[k + '_prep'] = r.prep.maxMs <= 1200 && r.prep.acima250 <= 5 && r.prep.mediaMs <= Math.max(40, 1.3 * (Number(r.quadroAntesMs) || 0)); // quem sai do ultra já roda acima de 40 ms nesta máquina: vale a proporção
    c[k + '_npc'] = r.npcMeiaResMs <= 500;
    c[k + '_preset'] = r.fim.preset === want && r.fim.saved === want && r.painelFim === want && r.painelNaEspera === want && limpo(r.fim);
  }
  c.dupla = out.dupla.fim.preset === 'media' && out.dupla.fim.saved === 'media' && !out.dupla.fim.timeout && out.dupla.troca.maxMs <= 200 && limpo(out.dupla.fim);
  if (!OLD && process.env.ONLY !== 'seq') {
    const x = out.seq.ultra1.extra, k = out.cenaNaEspera, t = out.teto;
    c.objetoNaEspera = x.naEspera && x.visivel && x.apareceuMs <= 5000 && x.apagado;
    c.ajusteNaEspera = k.antes.pending === 'baixa' && k.antes.preset !== 'baixa' && k.antes.exposure === 1.15 && k.antes.particles === 0.77 && k.particles === 0.77;
    c.cenaNaEspera = k.antes.pending === 'baixa' && k.viu && k.aplicouMs <= 5000 && k.avisos === 1 && k.exposure === 1.15 && k.fim.preset === 'baixa' && limpo(k.fim);
    c.teto = t.trocouMs != null && t.trocouMs < 5000 && !t.pending && limpo(t.fim);
  }
  c.semErros = out.errors.length === 0;
  out.pass = Object.values(c).every(Boolean);
  return out;
};
