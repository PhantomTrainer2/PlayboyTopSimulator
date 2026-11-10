// V7-P5: A/B na MESMA sessão (instanciamento desligado × ligado, lote desligado). Conta chamadas medianas e os
// objetos visíveis: malhas próprias, originais escondidas (lotHidden) e InstancedMesh desenhadas.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false }); const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz); await t.sleep(6000); return 1;`, 600000);
  const snap = `const app = window.vtt, S = app.scenes.root; let own = 0, hid = 0, inst = 0, instN = 0;
    S.traverse(o => { if (o.isInstancedMesh) { if (o.visible && o.count > 0) { inst++; instN += o.count; } } else if (o.isMesh && o.visible) own++; else if (o.isMesh && o.userData.lotHidden) hid++; });
    return { ownVisible: own, hiddenOriginals: hid, instancedDrawn: inst, instances: instN };`;
  const run = (on) => mainEval(page, `const t = window.__t, app = window.vtt; app.engine.settings.staticLots = false; app.engine.settings.instancing = ${on};
    for (let i = 0; i < 400; i++) await new Promise(r => requestAnimationFrame(r));
    const P = app.engine.postfx, R = app.engine.renderer; const tot = []; const o0 = P.render; R.info.autoReset = false; P.render = function (...a) { R.info.reset(); try { return o0.apply(this, a); } finally { tot.push(R.info.render.calls); } }; for (let k = 0; k < 500 && tot.length < 60; k++) await new Promise(r => requestAnimationFrame(r)); P.render = o0; R.info.autoReset = true; tot.sort((x, y) => x - y); const m = { calls: tot[tot.length >> 1], frame: 0 }; const s = (() => { ${snap} })(); return { calls: m.calls, frame: m.frame, ...s, groups: app.scenes._inst?.groups.size ?? 0, stats: app.scenes._inst?.stats, on: [...(app.scenes._inst?.groups.values() || [])].filter(G => G.on).length, ready: [...(app.scenes._inst?.groups.values() || [])].filter(G => G.ready).length, hiddenFlag: [...(app.scenes._inst?.groups.values() || [])].reduce((a, G) => a + G.items.filter(I => I.hidden).length, 0), off: app.scenes._inst?.off ?? null, motivo: app.scenes._inst?.offReason ?? null };`, 300000);
  const off = (await run(false)).r;
  const on = (await run(true)).r;
  return { mapa: `${TYPE}/${SIZE}/seed${SEED}`, desligado: off, ligado: on, reducao: off.calls ? +(100 * (1 - on.calls / off.calls)).toFixed(1) : null };
};
