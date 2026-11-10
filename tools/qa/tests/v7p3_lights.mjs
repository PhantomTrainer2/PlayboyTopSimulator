// V7-P3: censo das luzes com sombra numa cena grande (tipo, tamanho do mapa de sombra, quantas marcadas para
// redesenho em cada quadro). TYPE=city SIZE=medium SEED=3. Só leitura: não altera a cena.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  return (await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false });
    const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
    t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz); await t.sleep(6000);
    const E = window.vtt.engine, S = E.scene; const L = [];
    S.traverse(o => { if (o.isLight && o.castShadow && o.visible && o.shadow) L.push({ type: o.type, map: o.shadow.mapSize.x, far: o.shadow.camera.far, auto: o.shadow.autoUpdate, need: o.shadow.needsUpdate, pad: !!o.userData._pad }); });
    const byType = {}; for (const l of L) { const k = l.type + (l.pad ? '/pad' : '') + '/' + l.map; byType[k] = (byType[k] || 0) + 1; }
    const flagged = L.filter(l => l.need).length;
    // Medição: quantos quadros redesenham a sombra (renderer.shadowMap.needsUpdate ativo + alguma luz marcada)
    let frames = 0, shadowFrames = 0; const R = E.renderer; const orig = R.shadowMap.render;
    R.shadowMap.render = function (...a) { shadowFrames++; return orig.apply(this, a); };
    const f0 = window.vtt.engine.postfx.render; let pf = 0;
    const cnt = () => new Promise(r => { let n = 0; const tick = () => { if (++n >= 120) r(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await cnt(); R.shadowMap.render = orig;
    return { castVisibleLights: L.length, byType, flaggedNow: flagged, shadowPassesIn120Frames: shadowFrames };`, 900000)).r;
};
