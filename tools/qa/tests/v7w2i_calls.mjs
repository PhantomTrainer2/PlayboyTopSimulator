// V7 pacote W2h (bloco 4) — diagnóstico: desenhos visíveis por tipo DENTRO do shopping (ou cidade, T=city) gerado.
// Usa a mesma contagem do v5t_calls (malhas visíveis na camada da câmera, agrupadas por prop/entidade).
// Env: T=mall|city, SIZE=large|medium|small, SEED, TAG (rótulo na saída), LIM (quantos tipos listar).
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
const T = process.env.T || 'mall', SIZE = process.env.SIZE || 'large', SEED = Number(process.env.SEED || 4);
const DD = { large: 45, medium: 36, small: 27 }[SIZE] || 45;
const TAG = process.env.TAG || 'calls', LIM = Number(process.env.LIM || 40);
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const res = await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    await f.clear();
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    const m = await f.gen(${JSON.stringify(T)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    const ready = await f.ready(60000);
    await new Promise(r => setTimeout(r, 3500));
        f.cam(0, 1.6, ${T === 'city' ? 0 : -DD * 0.2}, 0, 1.4, ${T === 'city' ? 20 : DD * 0.3});
    await f.frames(30); await new Promise(r => setTimeout(r, 2500));
    const cam = app.engine.camera; const by = {};
    let total = 0;
    app.engine.scene.traverseVisible(o => {
      if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine) || !o.layers.test(cam.layers)) return;
      total++;
      let id = null; for (let q = o; q && !id; q = q.parent) id = q.userData?.entityId;
      const e = id && st.entity(id);
      const k = e ? (e.kind === 'prop' ? 'prop:' + String(e.primitive).replace(/^pack:/, '').split(':')[0] : e.kind) : (o.isInstancedMesh ? 'instanced' : (o.name || o.type));
      by[k] = (by[k] || 0) + 1;
    });
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, ${LIM}).map(([k, n]) => k + ' ' + n);
    return { tag: ${JSON.stringify(TAG)}, ready, total, entities: m.entities.length, top };`, 600000);
  const out = res.ok ? res.r : { err: res.e };
  return { pass: res.ok && !!out.total, out, errors: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
