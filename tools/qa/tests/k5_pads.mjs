// K5: estado dos enchimentos de luz (_padLights) no momento do aquecimento e depois dele.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const Q = process.env.Q || 'alta';
  const snap = `
    const app = window.vtt, sc = app.scenes, scn = app.engine.scene; const pads = sc._pads || {};
    let vP = 0, vS = 0, vPsh = 0, vSsh = 0; scn.traverseVisible(o => { if (o.isPointLight) { vP++; if (o.castShadow) vPsh++; } if (o.isSpotLight) { vS++; if (o.castShadow) vSsh++; } });
    return { padKeys: Object.keys(pads).map(k => [k, pads[k].length, pads[k].filter(l => l.visible).length]), visiblePoint: vP, visibleSpot: vS, shadowPoint: vPsh, shadowSpot: vSsh, shadowMapEnabled: app.engine.renderer.shadowMap.enabled, maxLights: app.engine.settings.maxLights, maxShadow: app.engine.settings.maxShadowLights, frames: sc._budgetT };`;
  const out = {};
  out.before = (await mainEval(page, `
    const app = window.vtt; const R = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...R.QUALITY_PRESETS[${JSON.stringify(Q)}], preset: ${JSON.stringify(Q)} });
    await new Promise(r => setTimeout(r, 300));
    return (() => { ${snap} })();`, 60000)).r;
  await new Promise(r => setTimeout(r, 12000));
  out.afterSettle = (await mainEval(page, `(() => { ${snap} })();`, 60000)).r;
  return out;
};
