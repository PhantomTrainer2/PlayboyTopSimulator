// V9 (otimização) — ajudantes de perfil e A/B: tempo de CPU e GPU por passe, chamadas por passe e tipo de objeto, e vazão
// (quadros seguidos com leitura de 1 pixel no fim: sem o teto de 60 Hz do navegador). Nada do jogo é alterado fora da medição.
import { ev, openMap, serve } from './y9_walls_lib.mjs';
import { setPreset } from './y9_walls_cost.mjs';
export { ev, openMap, serve, setPreset };

export const O_HELPERS = `
  window.__o = {
    med(a) { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; },
    avg(a) { return a.length ? a.reduce((p, q) => p + q, 0) / a.length : 0; },
    r2: v => +(+v).toFixed(2),
    /** malha -> 'tipo:primitiva' pela vista dona */
    labels() {
      const m = new Map(); const sc = window.vtt.scenes;
      for (const v of sc.views.values()) { if (!v.e || !v.root) continue; const e = v.e, l = e.kind === 'prop' ? 'prop:' + (e.primitive || '?').replace(/^(veh|mount):.*/, '$1') : e.kind; v.root.traverse(o => m.set(o, l)); }
      return m;
    },
    target() {
      const R = window.vtt.engine.renderer, P = window.vtt.engine.postfx, S = window.vtt.scenes, t = R.getRenderTarget();
      if (!t) return 'tela'; if (t === P.scenePass?.rt || t === P.ssrPass?.beautyRenderTarget) return 'principal';
      if (t === P.gtaoPass?.normalRenderTarget) return 'gbufAO'; if (t === P.ssrPass?.normalRenderTarget) return 'ssrNormal'; if (t === P.ssrPass?.metalnessRenderTarget) return 'ssrMetal';
      if (t === S._depthRT) return 'agua'; return t.isWebGLRenderTarget && t.samples > 0 && t !== P.scenePass?.rt ? 'transmissao?' : 'pos';
    },
    /** perfil: n quadros pelo laço normal do jogo */
    async prof(n = 60, detail = true) {
      const app = window.vtt, E = app.engine, R = E.renderer, P = E.postfx, gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), r2 = this.r2;
      const cpu = {}, gpu = {}, calls = {}, kinds = {}, pend = [], add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
      const lab = detail ? this.labels() : new Map(), drawn = new Set(), restore = [];
      let seg = null, inSh = false, q = null, shadowFrames = 0, frames = 0; const fr = [];
      const qb = k => { if (!ext) return; q = gl.createQuery(); q._k = k; gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }, qe = () => { if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q); q = null; } };
      const collect = () => { for (let i = pend.length - 1; i >= 0; i--) { const p = pend[i]; if (gl.getQueryParameter(p, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) add(gpu, p._k, gl.getQueryParameter(p, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(p); pend.splice(i, 1); } } };
      const wrap = (o, k, fn) => { const own = Object.prototype.hasOwnProperty.call(o, k), old = o[k]; o[k] = fn(old); restore.push(() => { if (own) o[k] = old; else delete o[k]; }); };
      wrap(R, 'renderBufferDirect', old => function (c, s, g, m, o, gp) {
        const k = inSh ? (c.isOrthographicCamera ? 'sombraSol' : 'sombraPonto') : seg; add(calls, k, 1);
        if (detail && k !== 'pos' && k !== 'tela') { const l = lab.get(o) || (o.userData?.isWater ? 'agua' : o.isInstancedMesh ? 'instanciado' : o.name ? 'outro:' + o.name.slice(0, 18) : 'outro'); (kinds[k] ||= {}); add(kinds[k], l, 1); if (k === 'principal') drawn.add(o); }
        return old.apply(this, arguments); });
      wrap(R, 'render', old => function (s, c) {
        const ps = seg; seg = window.__o.target(); if (s.isMesh && seg !== 'tela') seg = 'pos'; if (ps) return old.apply(this, arguments);
        const t = performance.now(), sh0 = cpu.sombra || 0; qb(seg); try { return old.apply(this, arguments); } finally { qe(); add(cpu, seg, performance.now() - t - ((cpu.sombra || 0) - sh0)); seg = ps; } });
      wrap(R.shadowMap, 'render', old => function (l, s, c) {
        if (!R.shadowMap.needsUpdate || !l.length) return old.apply(this, arguments);
        const k = seg; qe(); qb('sombra'); const t = performance.now(); inSh = true; if (l.some(x => x.shadow?.needsUpdate || x.shadow?.autoUpdate)) shadowFrames++;
        try { return old.apply(this, arguments); } finally { inSh = false; add(cpu, 'sombra', performance.now() - t); qe(); qb(k); } });
      wrap(E.scene, 'updateMatrixWorld', old => function () { const t = performance.now(); try { return old.apply(this, arguments); } finally { add(cpu, 'matrizes', performance.now() - t); } });
      wrap(P, 'render', old => function () { const t = performance.now(); try { return old.apply(this, arguments); } finally { add(cpu, '_postfxTotal', performance.now() - t); } });
      const nm = fn => (fn.name || String(fn).replace(/\\s+/g, ' ').slice(0, 46));
      const list = (arr, tag, get, set) => arr.forEach((u, i) => { const f = get(u), w = function (a, b) { const t = performance.now(); try { return f(a, b); } finally { add(cpu, tag + ':' + nm(f), performance.now() - t); } }; set(arr, i, w); restore.push(() => set(arr, i, f)); });
      list(E.updaters, 'U', u => u.fn, (a, i, w) => { a[i].fn = w; });
      list(E.preRender, 'P', u => u, (a, i, w) => { a[i] = w; });
      const hk = app.frameHooks.slice(); app.frameHooks.forEach((f, i) => { const w = function (a, b) { const t = performance.now(); try { return f(a, b); } finally { add(cpu, 'H:' + nm(f), performance.now() - t); } }; app.frameHooks[i] = w; }); restore.push(() => { hk.forEach((f, i) => { app.frameHooks[i] = f; }); });
      let last = performance.now();
      for (let i = 0; i < n; i++) { await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); fr.push(now - last); last = now; frames++; collect(); }
      for (let i = restore.length - 1; i >= 0; i--) restore[i]();
      await new Promise(r => setTimeout(r, 250)); collect();
      const per = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r2(v / frames)]).sort((a, b) => b[1] - a[1]));
      const C = per(cpu), top = Object.fromEntries(Object.entries(C).filter(([, v]) => v >= 0.12));
      const K = {}; for (const [k, o] of Object.entries(kinds)) K[k] = Object.fromEntries(Object.entries(per(o)).slice(0, 14));
      this._drawn = drawn; this._lab = lab;
      return { frame: r2(this.med(fr)), frameAvg: r2(this.avg(fr)), cpu: top, gpu: per(gpu), gpuTotal: r2(Object.values(gpu).reduce((a, b) => a + b, 0) / frames), calls: per(calls), shadowFrames: r2(shadowFrames / frames), kinds: K };
    },
    /** vazão: ms por quadro em n quadros seguidos dentro de uma tarefa, terminando com leitura de 1 pixel (espera a placa) */
    tput(n = 30) {
      const E = window.vtt.engine, gl = E.renderer.getContext(), b = new Uint8Array(4);
      E.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
      const t = performance.now(); for (let i = 0; i < n; i++) E._loop();
      const js = performance.now() - t; E.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
      return { ms: (performance.now() - t) / n, js: js / n };
    },
    /** A/B alternado: variants = { nome: { on(), off() } }; devolve a mediana de ms/quadro de cada uma e a da referência intercalada */
    async ab(variants, { n = 24, reps = 4 } = {}) {
      const names = Object.keys(variants), T = { ref: [] }, J = { ref: [] }; for (const k of names) { T[k] = []; J[k] = []; }
      const one = async k => { if (k !== 'ref') await variants[k].on(); this.tput(4); const r = this.tput(n); T[k].push(r.ms); J[k].push(r.js); if (k !== 'ref') await variants[k].off(); await new Promise(r => setTimeout(r, 40)); };
      for (let i = 0; i < reps; i++) { const o = i % 2 ? names.slice().reverse() : names; for (const k of o) { await one('ref'); await one(k); } }
      return Object.fromEntries(['ref', ...names].map(k => [k, { ms: this.r2(this.med(T[k])), js: this.r2(this.med(J[k])), min: this.r2(Math.min(...T[k])) }]));
    },
  };
  {
    const Y = window.__y, app = window.vtt, B = app.store.scene.bounds || globalThis.__m?.scene?.bounds, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
    const big = [...Y.G.values()].sort((a, b) => (b.f.maxX - b.f.minX) * (b.f.maxZ - b.f.minZ) - (a.f.maxX - a.f.minX) * (a.f.maxZ - a.f.minZ))[0];
    // mesmas poses de y9_walls_cost.mjs / y9_walls_pair.mjs
    window.__o.poses = { rua: () => Y.free(cx + B.size * 0.02, Y.groundY(cx + B.size * 0.02, cz + B.size * 0.36) + 1.7, cz + B.size * 0.36, 0), orbita45: () => Y.orbit(cx, 0, cz, 45, 0.35, 0.8), tatica100: () => Y.orbit(cx, 0, cz, 100, 0.75, 0.8),
      perto: () => { const f = big.f; Y.orbit((f.minX + f.maxX) / 2, 1.5, (f.minZ + f.maxZ) / 2, Math.hypot(f.maxX - f.minX, f.maxZ - f.minZ) / 2 + 9, 0.3, 2.2); },
      dentro: () => { const f = big.f, x = f.minX + (f.maxX - f.minX) * 0.25, z = (f.minZ + f.maxZ) / 2 + 0.6; Y.free(x, (f.bottom ?? 0) + 1.7, z, -Math.PI / 2); } };
    window.__o.pose = async k => { window.__o.poses[k](); await Y.settle(8); await new Promise(r => setTimeout(r, 1200)); };
  }
`;
