// V7 pacote P (desempenho) — ajudantes: mesa com mapa pesado gerado como o diálogo, token de uma jogadora de verdade,
// medição de quadros (média, p95, pior, tempo de script por quadro) e perfil de CPU (CDP) por cenário.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
export { mainEval, joinAsGM, joinAsPlayer };

/**
 * "Antes" (A/B na mesma máquina): serve a versão anterior à V7 dos arquivos que o pacote P mudou — os que só o P
 * mexeu vêm do último commit; nos outros, só os trechos do P são trocados de volta.
 */
export const BEFORE_HEAD = ['engine/vision.js', 'state/store.js', 'engine/physics.js', 'engine/sceneManager.js', 'engine/xray.js', 'actions/footsteps.js'];
export const BEFORE_SWAPS = {
  'app.js': [[`    // V7: oclusão do som pela grade de segmentos (só os perto da linha; antes, todos os da cena por som)
    const sndGrids = new WeakMap();
    this.audio.setOcclusionFn((a, b) => {
      const segs = this.scenes.segments;
      let g = sndGrids.get(segs);
      if (!g) sndGrids.set(segs, g = new SegGrid(segs, { cell: 4, filter: s => s.sound }));
      return g.countCrossings(a[0], a[2], b[0], b[2], null);
    });`, `    this.audio.setOcclusionFn((a, b) => countCrossings(a[0], a[2], b[0], b[2], this.scenes.segments, 'sound'));`]],
  'engine/entities/propView.js': [[`    // V7 (4): objeto sem nada animável (a maioria numa cidade: ~3 mil por quadro) sai já — \`anim\` é posto no update()
    const p = this.parts;
    if (!this.mixer && !p.lid && !p.glow && !p.stick && !p.button) return;
`, '']],
};
export async function beforeRoutes(page) {
  const extra = JSON.parse(process.env.BEFORE_EXTRA || '{}'); // trocas extras { arquivo: [[novo, velho]] }
  const swaps = { ...BEFORE_SWAPS };
  for (const [k, v] of Object.entries(extra)) swaps[k] = [...(swaps[k] || []), ...v];
  return routeSwap(page, swaps, BEFORE_HEAD);
}

/** Jogadora entrando (como lib.joinAsPlayer), com `prep(page)` antes de abrir a página (rotas do A/B). */
export async function joinPlayer(browser, base, roomId, name, msgs, prep = null) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const pp = await ctx.newPage();
  if (prep) await prep(pp);
  pp.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); });
  pp.on('pageerror', e => msgs.push(`[P pageerror] ${e.message}`));
  pp.on('console', m => { if (m.type() === 'error') msgs.push(`[P error] ${m.text().slice(0, 300)}`); });
  await pp.goto(base + '/?room=' + roomId, { waitUntil: 'domcontentloaded' });
  await pp.waitForSelector('.join-form');
  await pp.fill('.join-form input[type=text]', name);
  await pp.click('.join-form button[type=submit]');
  await pp.waitForSelector('.scene-canvas', { timeout: 60000 });
  await pp.waitForTimeout(1500);
  return { ctx, page: pp };
}

/** JS (para mainEval) que define window.__p na página. */
export const P_HELPERS = `
  window.__p ||= {
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    async quality(q) {
      const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
      const app = window.vtt;
      if (QUALITY_PRESETS?.[q]) app.engine.applyGraphics({ ...app.engine.settings, ...QUALITY_PRESETS[q], preset: q });
    },
    /** Liga o cronômetro dos atualizadores (engine.onUpdate) e do render: ms de script por quadro. */
    instrument() {
      const app = window.vtt, E = app.engine;
      if (E.__qaInst) return;
      E.__qaInst = { upd: 0, pre: 0, rend: 0, n: 0 };
      const S = E.__qaInst;
      const loop0 = E._loop;
      const self = this;
      E.renderer.setAnimationLoop(function () {
        const t0 = performance.now();
        loop0();
        S.tot = (S.tot || 0) + performance.now() - t0; S.n++;
        if (S.rec) S.frames.push(performance.now() - t0);
      });
      const r0 = E.postfx.render.bind(E.postfx), R = E.renderer;
      const gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      S.gpu = []; S.pend = [];
      E.postfx.render = function (...a) {
        const t = performance.now(); R.info.autoReset = false; R.info.reset();
        let q = null; if (ext && S.rec && !S.pend.length) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
        try { return r0(...a); } finally {
          S.rend += performance.now() - t; S.calls = R.info.render.calls; S.tris = R.info.render.triangles; R.info.autoReset = true;
          if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); S.pend.push(q); }
          // resultado da consulta anterior (GPU), sem esperar
          const p = S.pend[0];
          if (p && p !== q && gl.getQueryParameter(p, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) S.gpu.push(gl.getQueryParameter(p, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(p); S.pend.shift(); }
        }
      };
    },
    /** Mede ms quadros: intervalo entre quadros (FPS real), ms do laço (script+render na CPU), pior quadro. */
    async measure(ms = 4000) {
      const app = window.vtt, E = app.engine;
      this.instrument();
      const S = E.__qaInst; S.frames = []; S.rec = true; S.tot = 0; S.n = 0; S.rend = 0; S.gpu = [];
      const R = E.renderer, gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const iv = []; let last = performance.now(); const t0 = last;
      await new Promise(res => { const f = () => { const n = performance.now(); iv.push(n - last); last = n; if (n - t0 < ms) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
      S.rec = false;
      iv.shift();
      const s = iv.slice().sort((a, b) => a - b), q = p => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1);
      const avg = iv.reduce((a, b) => a + b, 0) / iv.length;
      const lf = S.frames.slice().sort((a, b) => a - b);
      return { fps: +(1000 / avg).toFixed(1), avgMs: +avg.toFixed(1), p95: q(0.95), worst: +s[s.length - 1].toFixed(1), long50: iv.filter(x => x > 50).length,
        loopMs: +(S.tot / Math.max(1, S.n)).toFixed(2), loopP95: lf.length ? +lf[Math.floor(lf.length * 0.95)].toFixed(2) : null, renderMs: +(S.rend / Math.max(1, S.n)).toFixed(2),
        calls: S.calls, tris: S.tris, programs: R.info.programs.length,
        gpuMs: S.gpu.length ? +S.gpu.slice().sort((a, b) => a - b)[S.gpu.length >> 1].toFixed(2) : null };
    },
    /** Ponto livre perto do centro do mapa (longe de paredes, no chão do terreno/rua). */
    freeSpot(cx = 0, cz = 0) {
      const app = window.vtt, segs = app.scenes.segments.filter(s => s.move);
      const { distPointSegment } = window.__geo;
      let best = null;
      for (let r = 0; r < 80; r += 2) for (let a = 0; a < 16; a++) {
        const x = cx + Math.cos(a / 16 * Math.PI * 2) * r, z = cz + Math.sin(a / 16 * Math.PI * 2) * r;
        let dmin = 99; for (const s of segs) { const d = distPointSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]).d; if (d < dmin) dmin = d; if (dmin < 4) break; }
        if (dmin >= 4) { const y = app.scenes.surfaceHeightAt(x, z, 30); if (y < 1.5) return [x, y, z]; }
      }
      return best || [cx, 0, cz];
    },
  };
  window.__geo ||= await import('/js/shared/geometry.js');
`;

/**
 * Gera o mapa na cena ativa como o diálogo (ambiente/clima/limites, NPCs vestidos, lotes de 80) e espera as vistas.
 * Devolve { n, views, segs, lights, ms }.
 */
export async function genMap(page, map = 'city', size = 'medium', seed = 7) {
  return (await mainEval(page, `
    const app = window.vtt, st = app.store;
    ${P_HELPERS}
    await import('/js/ui/generatorDialog.js');
    const G = await import('/js/engine/generators.js');
    const t0 = performance.now();
    const res = G.generateMap(${JSON.stringify(map)}, { size: ${JSON.stringify(size)}, seed: ${JSON.stringify(seed)} });
    let ents = structuredClone(res.entities);
    try { const f = await import('/js/npc/cityFolk.js'); await f.dressGenerated(app, ents); } catch (err) { console.warn('[p] cityFolk', err.message); }
    const sid = st.viewSceneId;
    const ch = {};
    for (const k of ['environment', 'weather']) if (res.scene?.[k]) for (const [sub, v] of Object.entries(res.scene[k])) ch[k + '.' + sub] = v;
    if (res.scene?.bounds) ch.bounds = res.scene.bounds;
    await st.updateScene(sid, ch).catch(e => console.warn('[p] cena', e.message));
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    for (let i = 0; i < 600 && app.scenes.views.size < ents.length * 0.9; i++) await __p.sleep(50);
    await __p.sleep(6000);
    return { n: ents.length, views: app.scenes.views.size, segs: app.scenes.segments.length, lights: app.scenes.visionLights().length, bounds: st.scene.bounds, ms: Math.round(performance.now() - t0) };`, 400000)).r;
}

/** Mesa completa: mestre + mapa + jogadora com token próprio. Devolve { roomId, P, tokenId, pos, gen }. */
export async function setupRoom({ page, browser, base, msgs, map = 'city', size = 'medium', seed = 7, quality = 'media' }) {
  const before = !!process.env.BEFORE;
  if (before) await beforeRoutes(page);
  const roomId = await joinAsGM(page, base);
  // a jogadora entra antes (entrar numa cidade média já pronta passa de 60 s sem janela) e recebe o mapa ao vivo
  const P = await joinPlayer(browser, base, roomId, 'Jogadora', msgs, before ? beforeRoutes : null);
  // qualidade escolhida ANTES do mapa (como quem já joga no "médio": os shaders aquecem na variante certa)
  if (quality) for (const pg of [page, P.page]) await mainEval(pg, `${P_HELPERS} await __p.quality(${JSON.stringify(quality)}); await __p.sleep(800); return 1;`, 60000);
  const gen = await genMap(page, map, size, seed);
  const tk = (await mainEval(page, `
    const app = window.vtt, st = app.store; ${P_HELPERS}
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const c = st.scene.bounds ? [st.scene.bounds.minX + st.scene.bounds.size / 2, st.scene.bounds.minZ + st.scene.bounds.size / 2] : [0, 0];
    const pos = __p.freeSpot(c[0], c[1]);
    const r = await st.createEntities([createEntity('token', { name: 'Heroína', position: pos, ownerIds: [pid] })]);
    return { id: r.ids[0], pos, pid };`, 60000)).r;
  // espera a jogadora carregar a cena inteira (vistas) e o token
  await mainEval(P.page, `const app = window.vtt; for (let i = 0; i < 1200 && (!app.scenes.view(${JSON.stringify(tk.id)}) || app.scenes.views.size < ${gen.views} * 0.9); i++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 8000)); return app.scenes.views.size;`, 200000);
  return { roomId, P, tokenId: tk.id, pos: tk.pos, pid: tk.pid, gen };
}

/** Câmera tática olhando para o token de cima/lado (como a jogadora arrastando). */
export async function camOnToken(page, id, dist = 14, h = 11) {
  return (await mainEval(page, `
    const app = window.vtt, v = app.scenes.view(${JSON.stringify(id)});
    app.cameras.setMode('orbit');
    const p = v.displayPos;
    app.engine.camera.position.set(p.x + ${dist * 0.6}, p.y + ${h}, p.z + ${dist * 0.8});
    app.cameras.controls.target.set(p.x, p.y, p.z); app.cameras.controls.update();
    for (let i = 0; i < 10; i++) await new Promise(r => requestAnimationFrame(r));
    const c = document.querySelector('.scene-canvas').getBoundingClientRect();
    const s = app.engine.toScreen(p.clone().setY(p.y + 0.8));
    return { x: c.left + s.x, y: c.top + s.y };`, 30000)).r;
}

/** Perfil de CPU (CDP) enquanto `during()` roda: top funções e arquivos por tempo próprio. */
export async function cpuProfile(ctx, page, during, { interval = 500, topN = 30 } = {}) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval });
  await cdp.send('Profiler.start');
  let ret;
  try { ret = await during(); } finally { }
  const { profile } = await cdp.send('Profiler.stop');
  await cdp.detach().catch(() => { });
  const dt = profile.timeDeltas, samples = profile.samples, byId = new Map(profile.nodes.map(n => [n.id, n]));
  const self = new Map();
  for (let i = 0; i < samples.length; i++) self.set(samples[i], (self.get(samples[i]) || 0) + (dt[i] || 0));
  const fn = new Map(), file = new Map();
  let total = 0, idle = 0;
  for (const [id, us] of self) {
    const cf = byId.get(id).callFrame;
    total += us;
    if (cf.functionName === '(idle)' || cf.functionName === '(program)') idle += cf.functionName === '(idle)' ? us : 0;
    const f = (cf.url || '').replace(/^.*\/js\//, '').replace(/^.*\/vendor\//, 'vendor/') || '(' + cf.functionName + ')';
    const k = (cf.functionName || '(anon)') + ' @ ' + f + ':' + (cf.lineNumber + 1);
    fn.set(k, (fn.get(k) || 0) + us); file.set(f, (file.get(f) || 0) + us);
  }
  // tempo inclusivo por função (pilhas): quem chama o que pesa
  const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const incl = new Map();
  for (const [id, us] of self) {
    const seen = new Set();
    for (let x = id; x != null; x = parent.get(x)) {
      const cf = byId.get(x).callFrame;
      if (!cf.url) continue;
      const k = (cf.functionName || '(anon)') + ' @ ' + cf.url.replace(/^.*\/js\//, '').replace(/^.*\/vendor\//, 'vendor/') + ':' + (cf.lineNumber + 1);
      if (seen.has(k)) continue; seen.add(k);
      incl.set(k, (incl.get(k) || 0) + us);
    }
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `${Math.round(us / 1000)} ms  ${k}`);
  return { ret, totalMs: Math.round(total / 1000), idleMs: Math.round(idle / 1000), topFiles: top(file, 15), topFns: top(fn, topN), topIncl: top(incl, topN) };
}

/** Arrasta o token com o mouse de verdade (pointer events) em zigue-zague por `ms`. */
export async function dragToken(page, at, ms = 4000, radius = 120) {
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  const t0 = Date.now(); let k = 0;
  while (Date.now() - t0 < ms) {
    k++;
    const a = k * 0.06;
    await page.mouse.move(at.x + Math.sin(a) * radius, at.y + Math.sin(a * 0.5) * radius * 0.5);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}

/** Roda um trecho na página sem usar o canal do mainEval (pode correr junto com uma medição). */
export async function inject(page, code) {
  await page.evaluate((code) => { const s = document.createElement('script'); s.textContent = code; document.head.appendChild(s); s.remove(); }, code);
}

/** Anda em 3ª pessoa (W segurado, girando a câmera aos poucos) por `ms`. */
export async function walkThird(page, id, ms = 4000, run = false) {
  await inject(page, `window.vtt.cameras.setMode('follow', { view: window.vtt.scenes.view(${JSON.stringify(id)}) });`);
  await page.waitForTimeout(300);
  if (run) await page.keyboard.down('ShiftLeft');
  // gira a câmera aos poucos pela própria página (mainEval em paralelo com a medição usaria o mesmo canal)
  await inject(page, 'window.__qaYaw = setInterval(() => { window.vtt.cameras.followYaw += 0.25; }, 250);');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(ms);
  await page.keyboard.up('KeyW');
  await inject(page, 'clearInterval(window.__qaYaw);');
  if (run) await page.keyboard.up('ShiftLeft');
}
