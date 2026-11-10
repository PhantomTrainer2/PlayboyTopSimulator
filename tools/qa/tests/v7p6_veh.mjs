// V7-P6 (diagnóstico de veículos parados): por carro, malhas visíveis e de onde vêm; chamadas de desenho com os
// veículos mostrados × escondidos (mesma câmera, mesma sessão). Cidade média, semente 3, qualidade média.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false }); const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz); await t.sleep(6000); return 1;`, 600000);
  const r = await mainEval(page, `const app = window.vtt, sm = app.scenes, R = app.engine.renderer, P = app.engine.postfx, S = app.engine.scene;
    const cars = sm.views.size ? [...sm.views.values()].filter(v => /^veh:/.test(v.e?.primitive || '')) : [];
    const per = cars.slice(0, 3).map(v => { const out = { prim: v.e.primitive, anim: !!v.root.userData.animated, inScene: !!v.root.parent, meshes: [] };
      v.root.traverse(o => { if (!o.visible) return; if (o.isMesh || o.isInstancedMesh) { const m = Array.isArray(o.material) ? o.material[0] : o.material; const bb = o.geometry?.boundingBox || (o.geometry?.computeBoundingBox(), o.geometry.boundingBox); const sz = bb ? Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) : 0; out.meshes.push({ n: o.name || '', type: o.isInstancedMesh ? 'inst' : 'mesh', mat: m?.name || m?.type, tr: !!m?.transparent, sh: o.castShadow, part: !!o.userData.part, nm: !!o.userData.noMerge, sz: +sz.toFixed(3), cnt: o.isInstancedMesh ? o.count : 1, depth: (() => { let d = 0; for (let q = o; q && q !== v.root; q = q.parent) d++; return d; })() }); } });
      out.count = out.meshes.length; return out; });
    // chamadas com veículos vistos × escondidos (principal + sombra): usa a contagem do próprio renderer em 1 quadro
    const calls = async () => { const tot = []; R.info.autoReset = false; const o0 = P.render; P.render = function (...a) { R.info.reset(); try { return o0.apply(this, a); } finally { tot.push(R.info.render.calls); } }; for (let k = 0; k < 500 && tot.length < 30; k++) await new Promise(r => requestAnimationFrame(r)); P.render = o0; R.info.autoReset = true; tot.sort((x, y) => x - y); return tot[tot.length >> 1]; };
    const shown = await calls();
    const hidden = []; for (const v of cars) { if (v.root.parent) { hidden.push(v); v.root.visible = false; } }
    const none = await calls();
    for (const v of hidden) v.root.visible = true;
    return { cars: cars.length, inScene: cars.filter(v => v.root.parent).length, callsShown: shown, callsCarsHidden: none, per };`, 600000);
  return r.r;
};
