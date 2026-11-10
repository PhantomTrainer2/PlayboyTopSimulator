// V7-P5: diagnóstico do agrupamento de props (grupos, instâncias por tipo de primitiva, o que ficou de fora).
// TYPE=city SIZE=medium SEED=3. Só informativo: não tem pass.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  return (await mainEval(page, `const t = window.__t, app = window.vtt; await t.clear(); await t.quality('media');
    await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false }); await t.sleep(2000);
    app.engine.settings.instancing = true; await new Promise(r => { let n = 0; const f = () => { if (++n >= 240) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    const I = app.scenes._inst; const byPrim = {}, groups = [];
    for (const [v, its] of I.items) { const p = (v.e.primitive || v.e.name || '?'); byPrim[p] = (byPrim[p] || 0) + its.length; }
    for (const G of I.groups.values()) groups.push({ n: G.n, on: G.on, ready: G.ready, mat: G.mat.type });
    const sizes = {}; for (const g of groups) sizes[g.n] = (sizes[g.n] || 0) + 1;
    let props = 0, ok = 0; for (const v of app.scenes.viewsOf('prop')) { props++; if (I._ok(v)) ok++; }
    const hid = []; app.scenes.root.traverse(o => { if (o.isMesh && o.userData.lotHidden && hid.length < 0) hid.push(o); });
    const hiddenOrig = (() => { let c = 0; app.scenes.root.traverse(o => { if (o.isMesh && o.userData.lotHidden) c++; }); return c; })();
    const vehOn = Object.entries(byPrim).filter(([k]) => /veh|cart|bike/.test(k));
    return { byPrim: Object.entries(byPrim).sort((a, b) => b[1] - a[1]).slice(0, 25), grupos: groups.length, tamanhos: sizes, props, elegiveis: ok, originaisEscondidas: hiddenOrig, vehOn, off: I.off, motivo: I.offReason, pid: I._pid };`, 300000)).r;
};
