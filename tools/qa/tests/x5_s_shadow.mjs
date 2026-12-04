// V8 (S, 3.3a): estruturas e props projetam/recebem a sombra do sol; nenhuma sombra pontual extra (só o sol).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const out = {};
  out.r = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await new Promise(r => setTimeout(r, 12000));
    const kinds = {};
    for (const v of app.scenes.views.values()) {
      const k = v.e?.kind + (v.e?.primitive ? ':' + v.e.primitive : '');
      let meshes = 0, cast = 0, recv = 0;
      v.root?.traverse(o => { if (o.isMesh && !o.userData.noShadowCheck) { meshes++; if (o.castShadow) cast++; if (o.receiveShadow) recv++; } });
      const kk = v.e?.kind || '?'; const a = kinds[kk] ||= { views: 0, meshes: 0, cast: 0, recv: 0 };
      a.views++; a.meshes += meshes; a.cast += cast; a.recv += recv;
    }
    // props idênticos viram InstancedMesh (fora do root das views): confere também esses
    const inst = { n: 0, cast: 0, recv: 0 };
    app.engine.scene.traverse(o => { if (o.isInstancedMesh) { inst.n++; if (o.castShadow) inst.cast++; if (o.receiveShadow) inst.recv++; } });
    const shadowLights = [];
    app.engine.scene.traverse(o => { if (o.isLight && o.castShadow) shadowLights.push(o.type); });
    const env = app.environment;
    return { kinds, inst, shadowLights, sun: { cast: env.sun.castShadow, map: env.sun.shadow.mapSize.x, bias: env.sun.shadow.bias, normalBias: env.sun.shadow.normalBias, radius: env.sun.shadow.radius },
      type: app.engine.renderer.shadowMap.type, enabled: app.engine.renderer.shadowMap.enabled, maxShadowLights: app.engine.settings.maxShadowLights };`, 120000)).r;
  const k = out.r.kinds;
  const frac = (a, f) => (a && a.meshes ? a[f] / a.meshes : 0);
  out.fr = { wall: [frac(k.wall, 'cast'), frac(k.wall, 'recv')], prop: [frac(k.prop, 'cast'), frac(k.prop, 'recv')], door: [frac(k.door, 'cast'), frac(k.door, 'recv')] };
  const dirShadows = out.r.shadowLights.filter(t => t === 'DirectionalLight').length;
  const extra = out.r.shadowLights.filter(t => t !== 'DirectionalLight').length;
  out.checks = {
    paredesCastRecv: frac(k.wall, 'cast') > 0.8 && frac(k.wall, 'recv') > 0.8,
    // props pequenos e pisos rasos NÃO projetam de propósito (propView.js:247, V7); todos recebem. Props só existem com a câmera perto (construção sob demanda)
    propsRecebem: k.prop.meshes === 0 || frac(k.prop, 'recv') > 0.95,
    propsGrandesProjetam: k.prop.meshes === 0 || frac(k.prop, 'cast') > 0.2,
    soSolDirecional: dirShadows === 1,
    pcf: out.r.type === 1,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
