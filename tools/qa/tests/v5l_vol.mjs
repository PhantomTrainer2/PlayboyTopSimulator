// V5-L (1): luz volumétrica, fachos e profundidade de campo — vila gerada, qualidade Q (ultra/alta).
//  - dia (16 h): feixe de sol entrando pela janela de uma casa (telhados cortados pelo seletor de andar), ligado × desligado;
//  - noite (22 h): lanterna do token (gear.flashlight) e faróis de um carro com o facho no ar; halos de tochas/postes;
//  - DoF em 3ª pessoa (foco no token) e na visão orbital (centro da tela);
//  - baixa: nada disso existe (passes nem criados).
// Mede a luminância do recorte ligado × desligado e confere que nenhum programa de shader compila no meio do jogo.
// Prints: vol-<Q>-*.png
import { joinAsGM } from '../lib.mjs';
import { ev, look, sleep, shot, genMap } from './v5l_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const Q = process.env.Q || 'ultra';
  const out = { Q };
  await joinAsGM(page, base);
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    // em "alta" DoF/volumétrica vêm desligados por padrão: aqui ligados (como quem liga nos Ajustes)
    await app.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}', dof: true, volumetric: true, lightBeams: true });
    const { createEntity } = await import('/js/shared/entities.js');
    ${genMap('village', 7)}
    const m = globalThis.__qaMap;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 16.5, 'environment.timeSpeed': 0 });
    await new Promise(r => setTimeout(r, 6000));
    app.levels.manual = 0; // telhados e andares de cima "só sombra" (vê dentro das casas; o sol continua barrado)
    await new Promise(r => setTimeout(r, 2500));
    return { n: m.entities.length, windows: Object.values(st.scene.entities).filter(e => e.kind === 'window').length, pass: !!app.engine.postfx.volPass, dof: !!app.engine.postfx.dofPass };
  `, 180000);

  // ------------------------------------------------------------------ dia: feixe pela janela
  const sh = await ev(page, `
    const app = window.vtt, V = app.visualFx.vol;
    V.shaftT = 99; await new Promise(r => setTimeout(r, 600));
    const s = V.shafts[0]; if (!s) return null;
    return { n: V.shafts.length, c: s.sphere.center.toArray(), win: s.e.id, o: s.o, u: s.u, w: s.w };`);
  out.shafts = sh && { n: sh.n };
  if (sh) {
    // câmera olhando o feixe de cima, de fora para dentro
    const c = sh.c;
    await ev(page, `const app = window.vtt, c = ${JSON.stringify(c)}, o = ${JSON.stringify(sh.o)}, w = ${JSON.stringify(sh.w)};
      app.cameras.setMode('orbit'); app.cameras.flight = null;
      const sx = -w[0], sz = -w[2], L = Math.hypot(sx, sz) || 1;
      app.engine.camera.position.set(c[0] + sz / L * 5.5 - sx / L * 2, c[1] + 6.5, c[2] - sx / L * 5.5 - sz / L * 2);
      app.cameras.controls.target.set(c[0], c[1] - 0.6, c[2]); app.cameras.controls.update();
      app.cameras.target?.set?.(c[0], 0, c[2]);
      await new Promise(r => setTimeout(r, 2500)); return 1;`);
    out.dayOn = await shot(page, `${outDir}/vol-${Q}-janela-on.png`, { crop: [0.3, 0.25, 0.4, 0.5] });
    out.dayStats = await ev(page, `return { ...window.vtt.visualFx.stats };`);
    await ev(page, `window.vtt.visualFx.vol.mult.point = 0; return 1;`);
    out.dayShaftOnly = await shot(page, `${outDir}/vol-${Q}-janela-so-feixe.png`, { crop: [0.3, 0.25, 0.4, 0.5] });
    await ev(page, `window.vtt.visualFx.vol.mult.point = 1; return 1;`);
    await ev(page, `window.vtt.applyGraphics({ volumetric: false }); await new Promise(r => setTimeout(r, 800)); return 1;`);
    out.dayOff = await shot(page, `${outDir}/vol-${Q}-janela-off.png`, { crop: [0.3, 0.25, 0.4, 0.5] });
    await ev(page, `window.vtt.applyGraphics({ volumetric: true }); await new Promise(r => setTimeout(r, 800)); return 1;`);
  }

  // ------------------------------------------------------------------ noite: lanterna, faróis, tochas
  out.night = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    app.levels.manual = null;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22.5, 'environment.timeSpeed': 0 });
    // lugar aberto perto do centro da vila
    const R = C.DEFAULT_RECIPE, P = [0, 0, -2];
    await st.createEntities([
      createEntity('token', { name: 'Lanterna', position: P, facing: 0, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 },
        gear: { flashlight: { on: true, onAt: Date.now(), battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' } } }),
      createEntity('prop', { name: 'Carro QA', primitive: 'veh:sedan', position: [P[0] - 1, 0, P[2] + 5], rotation: [0, 0, 0] }),
    ]);
    await new Promise(r => setTimeout(r, 4000));
    const car = Object.values(st.scene.entities).find(e => e.name === 'Carro QA');
    await st.updateEntity(car.id, { 'vehicle.lights': true });
    await new Promise(r => setTimeout(r, 2500));
    const tok = Object.values(st.scene.entities).find(e => e.name === 'Lanterna');
    return { tok: tok.id, car: car.id, stats: { ...app.visualFx.stats } };`, 60000);
  // vista lateral: facho da lanterna (para +x) e dos faróis (para +z)
  await look(page, [3, 0, 1], { yaw: -120, dist: 10, height: 4.5, aim: 0.5, wait: 2500 });
  out.nightOn = await shot(page, `${outDir}/vol-${Q}-noite-on.png`, { crop: [0.2, 0.2, 0.6, 0.6] });
  out.nightStats = await ev(page, `return { ...window.vtt.visualFx.stats };`);
  await ev(page, `window.vtt.applyGraphics({ lightBeams: false, volumetric: false }); await new Promise(r => setTimeout(r, 800)); return 1;`);
  out.nightOff = await shot(page, `${outDir}/vol-${Q}-noite-off.png`, { crop: [0.2, 0.2, 0.6, 0.6] });
  await ev(page, `window.vtt.applyGraphics({ lightBeams: true, volumetric: true }); await new Promise(r => setTimeout(r, 800)); return 1;`);
  // 3ª pessoa atrás do token da lanterna
  await ev(page, `const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view(${JSON.stringify(out.night.tok)}) }); await new Promise(r => setTimeout(r, 3000)); return 1;`);
  out.tpOn = await shot(page, `${outDir}/vol-${Q}-3p-noite.png`);

  // ------------------------------------------------------------------ DoF
  await ev(page, `const app = window.vtt; await app.store.updateScene(app.store.viewSceneId, { 'environment.timeOfDay': 10 }); await new Promise(r => setTimeout(r, 3500)); return 1;`);
  out.dofOn = await shot(page, `${outDir}/vol-${Q}-dof-3p-on.png`);
  out.focus = await ev(page, `const app = window.vtt, P = app.engine.postfx.dofPass; if (!P) return null;
    const r = app.engine.renderer, b = new Float32Array(4); r.readRenderTargetPixels(P.focusRT[1 - P.fi], 0, 0, 1, 1, b);
    const v = app.cameras.followTarget; const THREE = await import('three');
    const want = app.engine.camera.position.distanceTo(v.displayPos.clone().add(new THREE.Vector3(0, 1, 0)));
    return { gpu: +b[0].toFixed(2), want: +want.toFixed(2) };`);
  await ev(page, `window.vtt.applyGraphics({ dof: false }); await new Promise(r => setTimeout(r, 600)); return 1;`);
  out.dofOff = await shot(page, `${outDir}/vol-${Q}-dof-3p-off.png`);
  await ev(page, `window.vtt.applyGraphics({ dof: true }); window.vtt.cameras.setMode('orbit'); await new Promise(r => setTimeout(r, 1500)); return 1;`);
  await look(page, [0, 0, -2], { yaw: 30, dist: 9, height: 6, wait: 2500 });
  out.dofOrbit = await shot(page, `${outDir}/vol-${Q}-dof-orbita.png`);

  // ------------------------------------------------------------------ baixa: nada criado
  out.low = await ev(page, `const app = window.vtt; const { QUALITY_PRESETS, FX_KEYS, fillFxDefaults } = await import('/js/engine/renderer.js');
    // trocar o preset inteiro recompila todos os materiais (sombras) — aqui só os efeitos novos do preset baixa
    const low = Object.fromEntries(FX_KEYS.map(k => [k, QUALITY_PRESETS.baixa[k]]));
    app.applyGraphics(low); await new Promise(r => setTimeout(r, 800));
    const P = app.engine.postfx; const r = { vol: !!P.volPass, dof: !!P.dofPass, ink: app.engine.settings.inkTrails, preset: low, saved: fillFxDefaults({ preset: 'baixa' }) };
    app.applyGraphics({ dof: true, volumetric: true, lightBeams: true, inkTrails: true }); await new Promise(r => setTimeout(r, 800)); r.back = !!app.engine.postfx.volPass && !!app.engine.postfx.dofPass; return r;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]|shader|program/i.test(m)).slice(0, 20);
  out.pass = !!out.setup?.pass && (!sh || out.dayOn > out.dayOff) && out.nightOn > out.nightOff && out.nightStats.spots >= 2 && !out.low.vol && !out.low.dof && out.low.ink === false && out.low.back && Object.values(out.low.preset).every(v => v === false) && !out.errors.length;
  return out;
};
