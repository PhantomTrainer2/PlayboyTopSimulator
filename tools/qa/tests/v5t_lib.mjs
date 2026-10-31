// Ajudantes dos testes do pacote T1 (V5: cidades grandes, formatos e vilas de terror).
// Igual ao F_HELPERS do pacote F, mais: gerar pelo mesmo caminho do diálogo (lotes de 80 + vestir NPCs) medindo o tempo
// e os quadros longos durante a criação, e contagens por tipo de construção/NPC.
export const T_HELPERS = `
  window.__t = {
    app: window.vtt,
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    async clear() {
      const st = window.vtt.store;
      const ids = Object.keys(st.scene?.entities || {});
      for (let i = 0; i < ids.length; i += 400) await st.deleteEntities(ids.slice(i, i + 400));
      await new Promise(r => setTimeout(r, 600));
    },
    async mods() {
      const G = await import('/js/engine/generators.js');
      await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js');
      try { await import('/js/build/city.js'); } catch (err) { console.warn('[t] city.js', err.message); }
      return G;
    },
    /** Só gera (sem criar): { map, ms }. */
    async make(type, opts = {}) {
      const G = await this.mods();
      const t0 = performance.now();
      const map = G.generateMap(type, opts);
      return { map, ms: Math.round(performance.now() - t0) };
    },
    /** Gera e cria na cena atual como o diálogo (lotes de 80, NPCs vestidos antes). Mede tempo e quadros longos. */
    async gen(type, opts = {}) {
      const st = window.vtt.store, app = window.vtt;
      const { map, ms } = await this.make(type, opts);
      let ents = structuredClone(map.entities);
      try { const f = await import('/js/npc/cityFolk.js'); await f.dressGenerated(app, ents); } catch (err) { console.warn('[t] cityFolk', err.message); }
      let worst = 0, last = performance.now(), run = true, long = 0;
      const loop = () => { const now = performance.now(); const d = now - last; last = now; if (d > worst) worst = d; if (d > 100) long++; if (run) requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
      const t0 = performance.now();
      for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
      const created = Math.round(performance.now() - t0);
      for (let i = 0; i < 300 && app.scenes.views.size < ents.length * 0.9; i++) await this.sleep(50);
      const viewsMs = Math.round(performance.now() - t0);
      await this.sleep(1500);
      run = false;
      return { map, genMs: ms, createMs: created, viewsMs, worstFrame: Math.round(worst), longFrames: long, n: ents.length };
    },
    count(ents) {
      const k = {}; for (const e of ents) k[e.kind] = (k[e.kind] || 0) + 1; return k;
    },
    cam(px, py, pz, tx, ty, tz) {
      const app = window.vtt;
      app.cameras.setMode('orbit');
      app.engine.camera.position.set(px, py, pz);
      app.cameras.controls.target.set(tx, ty, tz); app.cameras.controls.update();
    },
    async quality(q) {
      const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
      if (QUALITY_PRESETS?.[q]) window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS[q] });
    },
    async frames(n = 30) { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); },
    /** Mede n quadros: intervalo (CPU+espera), CPU do PostFX, GPU (consulta de tempo), desenhos/triângulos. */
    async measure(n = 180) {
      const app = window.vtt, P = app.engine.postfx, R = app.engine.renderer;
      const gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const gpu = [], cpu = [], frame = [], pend = [], calls = [], tris = [];
      const orig = P.render;
      P.render = function (...a) {
        let q = null; if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
        const t = performance.now();
        R.info.autoReset = false; R.info.reset();
        try { return orig.apply(this, a); } finally { cpu.push(performance.now() - t); calls.push(R.info.render.calls); tris.push(R.info.render.triangles); R.info.autoReset = true; if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q); } }
      };
      const collect = () => { for (let i = pend.length - 1; i >= 0; i--) { const q = pend[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); pend.splice(i, 1); } } };
      let last = performance.now();
      for (let i = 0; i < n; i++) { await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); frame.push(now - last); last = now; if (ext) collect(); }
      await new Promise(r => setTimeout(r, 200)); if (ext) collect();
      P.render = orig;
      const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(2) : null; };
      const p90 = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[Math.floor(s.length * 0.9)].toFixed(2) : null; };
      return { frame: med(frame), frame90: p90(frame), cpu: med(cpu), gpu: med(gpu), gpu90: p90(gpu), calls: med(calls), tris: med(tris), programs: R.info.programs?.length };
    },
  };
`;
