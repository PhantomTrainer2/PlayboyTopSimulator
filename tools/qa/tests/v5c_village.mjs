// V5 pacote C — pedido 20 (vila: "bolas verdes" que piscam). Duas origens verificadas:
//  1) camadas ambientes herdadas: gerar a vila POR CIMA de uma floresta/acampamento mantinha os vaga-lumes
//     (o mapa da vila não diz `weather.layers`) → agora o gerador manda `layers: []`;
//  2) picos no alvo HDR que piscam (folhagem balançando perto de luzes) → o bloom fazia bolas; agora limitado.
// Varre vários quadros da vila à noite com vento e conta pixels acima de HDR (antes do teto) e a cor dominante.
// Env: Q (ultra), HOUR (21), SIZE (small). Saída: pass.
import { mainEval, joinAsGM } from '../lib.mjs';
import { HELPERS, KEEP_SSR, routeOrig } from './v5c_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const orig = await routeOrig(page); // ORIG=fireflies → gerador/partículas de antes
  await joinAsGM(page, base);
  const Q = process.env.Q || 'ultra', HOUR = Number(process.env.HOUR || 21);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    ${KEEP_SSR}
    const { generateMap } = await import('/js/engine/generators.js');
    // mesmo caminho do diálogo do gerador (destino = cena atual, "aplicar céu/clima"): achata environment/weather
    const flat = sc => { const o = {}; for (const k of ['environment', 'weather']) if (sc?.[k]) for (const [s, v] of Object.entries(sc[k])) o[k + '.' + s] = v; return o; };
    const forest = generateMap('forest', { size: 'small', seed: 2 });
    await st.updateScene(st.viewSceneId, flat(forest.scene));
    const before = JSON.stringify(st.scene.weather?.layers || []);
    const m = generateMap('village', { size: '${process.env.SIZE || 'small'}', seed: 5 });
    await st.updateScene(st.viewSceneId, flat(m.scene));
    for (let i = 0; i < m.entities.length; i += 200) await st.createEntities(m.entities.slice(i, i + 200));
    const after = JSON.stringify(st.scene.weather?.layers || []);
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ${HOUR}, 'environment.timeSpeed': 0, 'weather.wind': [1.6, 0.6], 'vision.fogOfWar': false });
    await new Promise(r => setTimeout(r, 12000));
    app.scenes.captureProbes(true);
    await (async () => { ${HELPERS} })();
    // vaga-lumes (se houver camada): brilho de dia × noite pelo uniform uLight
    const ff = [...(app.weather._ambientCache?.values?.() || [])].flatMap(fx => fx.layers || []).filter(l => l.name === 'fireflies');
    const lights = app.scenes.lights?.filter?.(l => l.isPointLight && l.intensity > 0).length ?? null;
    const views = [];
    const b = st.scene.bounds || { minX: -40, minZ: -40, size: 80 };
    const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
    for (const [dx, dz, h] of [[0.0, 0.45, 18], [0.45, 0, 14], [-0.3, -0.35, 10], [0.2, 0.2, 6]]) {
      app.cameras.setMode('orbit');
      app.engine.camera.position.set(cx + dx * b.size, h, cz + dz * b.size);
      app.cameras.controls.target.set(cx, 0, cz); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 1200));
      let hot = 0, maxV = 0, frames = 0, flick = 0, prev = -1; const picks = [];
      for (let k = 0; k < 20; k++) {
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const s = window.__v5c.scan(32); frames++;
        hot += s.hot; if (s.max > maxV) maxV = s.max;
        if (prev >= 0 && (s.hot > 0) !== (prev > 0)) flick++;
        prev = s.hot;
        if (s.hots.length && picks.length < 6) picks.push(...(await window.__v5c.pick(s.hots.slice(0, 2))));
      }
      views.push({ h, hotPerFrame: +(hot / frames).toFixed(1), maxV, flick, picks: picks.slice(0, 6) });
    }
    return { before, after, fireflyLayers: ff.length, lights, views };`, 400000);
  await page.screenshot({ path: `${outDir}/v5c_village_${Q}.png` });
  const o = r.r || {};
  const pass = !!r.ok && (orig.length ? true : o.after === '[]');
  return { pass, Q, orig, r: r.ok ? o : r.e, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
