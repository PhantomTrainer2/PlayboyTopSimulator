// Pacote T2 (V5, 67) — diagnóstico: quais desenhos compilam shader no meio do quadro (renderBufferDirect > 40 ms)
// enquanto a cidade medieval é criada; lista material/objeto/entidade. Informativo.
import { joinGMsys, mainEval, T2 } from './v5t2_lib.mjs';
const SIZE = process.env.SIZE || 'large', SEED = Number(process.env.SEED || 4), LAYOUT = process.env.LAYOUT || 'round';

export default async function run({ page, base }) {
  const out = {};
  await joinGMsys(page, base, 'dnd5e');
  await mainEval(page, T2);
  await mainEval(page, `await __t2.quality('alta'); return 1;`);
  await mainEval(page, `
    const R = window.vtt.engine.renderer, sm = window.vtt.scenes;
    window.__slow = [];
    const orig = R.renderBufferDirect;
    R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      const t = performance.now();
      const r = orig.apply(this, arguments);
      const d = performance.now() - t;
      if (d > 40) {
        let o = object, id = null; while (o && !id) { id = o.userData?.entityId || null; o = o.parent; }
        const e = id ? sm.view(id)?.e : null;
        window.__slow.push({ ms: Math.round(d), mat: material.type + (material.name ? ':' + material.name : ''), defines: Object.keys(material.defines || {}).join(','), vc: !!material.vertexColors, map: !!material.map, obj: object.type + (object.name ? ':' + object.name : ''), scene: scene?.type, depth: material.isMeshDepthMaterial || material.isMeshDistanceMaterial || false, ent: e ? (e.primitive || e.kind) + ' ' + (e.name || '') : (object.parent?.type || '') });
      }
      return r;
    };
    return 1;`);
  const g = await mainEval(page, `const r = await __t2.gen('medieval-city', { size: '${SIZE}', seed: ${SEED}, layout: '${LAYOUT}' }); await __t2.sleep(6000); return { n: r.n, createMs: r.createMs, worst: r.worstFrame };`, 600000);
  out.gen = g.ok ? g.r : g.e;
  const s = await mainEval(page, `return window.__slow.sort((a, b) => b.ms - a.ms).slice(0, 40);`);
  out.slow = s.ok ? s.r : s.e;
  return out;
}
