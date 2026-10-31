// Ajudantes dos testes do pacote F (V5): limpar a cena, gerar um mapa na cena atual, posicionar a câmera.
export const F_HELPERS = `
  window.__f = {
    app: window.vtt,
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    async clear() {
      const st = window.vtt.store;
      const ids = Object.keys(st.scene?.entities || {});
      for (let i = 0; i < ids.length; i += 400) await st.deleteEntities(ids.slice(i, i + 400));
      await new Promise(r => setTimeout(r, 400));
    },
    async gen(type, opts = {}) {
      const st = window.vtt.store;
      const { generateMap } = await import('/js/engine/generators.js');
      await import('/js/build/establishments.js'); await import('/js/build/church.js');
      const m = generateMap(type, opts);
      for (let i = 0; i < m.entities.length; i += 300) await st.createEntities(m.entities.slice(i, i + 300));
      return m;
    },
    async hideRoofs(on = true) {
      const st = window.vtt.store;
      const roofs = Object.values(st.scene.entities).filter(e => e.roof);
      if (roofs.length) await st.updateEntities(roofs.map(e => ({ id: e.id, changes: { roofHidden: on } })));
    },
    cam(px, py, pz, tx, ty, tz) {
      const app = window.vtt;
      app.cameras.setMode('orbit');
      app.engine.camera.position.set(px, py, pz);
      app.cameras.controls.target.set(tx, ty, tz); app.cameras.controls.update();
    },
    async frames(n = 30) { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); },
    /** Mede n quadros: intervalo entre quadros (CPU), GPU do PostFX inteiro (consulta de tempo) e desenhos/triângulos. */
    async measure(n = 180) {
      const app = window.vtt, P = app.engine.postfx, R = app.engine.renderer;
      const gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const gpu = [], cpu = [], frame = [], pend = [];
      const orig = P.render;
      P.render = function (...a) {
        let q = null; if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
        const t = performance.now();
        try { return orig.apply(this, a); } finally { cpu.push(performance.now() - t); if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q); } }
      };
      const collect = () => { for (let i = pend.length - 1; i >= 0; i--) { const q = pend[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); pend.splice(i, 1); } } };
      let last = performance.now();
      for (let i = 0; i < n; i++) { await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); frame.push(now - last); last = now; if (ext) collect(); }
      await new Promise(r => setTimeout(r, 200)); if (ext) collect();
      P.render = orig;
      const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(2) : null; };
      const p90 = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[Math.floor(s.length * 0.9)].toFixed(2) : null; };
      return { frame: med(frame), frame90: p90(frame), cpu: med(cpu), gpu: med(gpu), gpu90: p90(gpu), calls: R.info.render.calls, tris: R.info.render.triangles, programs: R.info.programs?.length };
    },
  };
`;
