// V8 (D2) — ajudantes dos testes da taverna, da torre redonda e das vendinhas.
import { joinGMsys, joinAsPlayer, mainEval, T2 } from './v5t2_lib.mjs';
export { joinGMsys, joinAsPlayer, mainEval, T2 };

export async function ev(page, code, timeout = 90000) {
  const r = await mainEval(page, code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}

/** Instala window.__d2 (consultas e câmeras). */
export const D2 = `
  window.__THREE = await import('three');
  window.__d2 = {
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    ents() { return Object.values(window.vtt.store.scene.entities); },
    /** caixa XZ/Y das paredes + props de um grupo */
    box(gid) {
      let b = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y1: -1e9 };
      for (const e of this.ents()) {
        if (gid && e.groupId !== gid) continue;
        if (e.kind === 'wall') for (const p of [e.a, e.b]) { b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]); b.z0 = Math.min(b.z0, p[1]); b.z1 = Math.max(b.z1, p[1]); b.y1 = Math.max(b.y1, (e.bottom || 0) + (e.height || 3)); }
      }
      return b;
    },
    async settle(n = 1200, max = 240000) {
      const app = window.vtt, t0 = Date.now();
      const pending = () => [...app.scenes.views.values()].filter(v => (v.e?.kind === 'prop' || v.e?.kind === 'model') && !v.content && !v._shadowOnly).length;
      let last = -1, stable = 0;
      while (Date.now() - t0 < max) { const p = pending(); stable = p === last ? stable + 1 : 0; last = p; if (p === 0 || stable > 15) break; await this.sleep(500); }
      await this.sleep(n);
      return { pending: pending(), ms: Date.now() - t0 };
    },
    info() {
      const R = window.vtt.engine.renderer;
      return { programs: R.info.programs?.length, calls: R.info.render.calls, tris: R.info.render.triangles, geos: R.info.memory.geometries, tex: R.info.memory.textures };
    },
  };
  return 1;`;

/** Gera um mapa na cena atual (como o diálogo) e espera as malhas. */
export async function genMap(page, type, opts = {}, timeout = 240000) {
  return ev(page, `
    const r = await __t2.gen(${JSON.stringify(type)}, ${JSON.stringify(opts)});
    const st = window.vtt.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
    const s = await __d2.settle(1500);
    return { n: r.n, genMs: r.genMs, createMs: r.createMs, viewsMs: r.viewsMs, worstFrame: r.worstFrame, kinds: __t2.count(r.map.entities), pending: s.pending, ids: r.ids.length };`, timeout);
}
