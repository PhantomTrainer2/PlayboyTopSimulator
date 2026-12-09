// V8 (H2) — vila assombrada e cidade Pripyat no navegador: gera o mapa na cena (como o diálogo), 0 erros de console, capturas pedidas, janelas que
// apagam ao chegar perto (medido, sem trocar programa de shader), caminhada de um token pela estrada até a colina, olho mágico numa porta marcada,
// determinismo, desempenho e carga fria. Um navegador por vez (trava do run.mjs).
// Env: MAP=village|city  SIZE=small|medium|large  SEED=1  Q=media|alta|ultra  LEGACY=1 (mapa antigo, para o A/B)  STEPS=gen,det,shots,glow,walk,peep,perf
// Saídas: out/<pasta>/*.png e o JSON do teste ({ gen, det, shots, glow, walk, peep, perf, errors, pass }).
import { writeFileSync } from 'node:fs';
import { setup, genScene, ev, cam, errs } from './x5_jc_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out0 = {};
  const MAP = process.env.MAP || 'village', SIZE = process.env.SIZE || 'small', SEED = +(process.env.SEED || 1), Q = process.env.Q || 'media', LEGACY = process.env.LEGACY === '1';
  const STEPS = (process.env.STEPS || 'gen,det,shots,glow,walk,peep,perf').split(',');
  const TYPE = MAP === 'village' ? 'horror-village' : 'horror-city';
  const out = { MAP, SIZE, SEED, Q, LEGACY, steps: STEPS, shots: [], checks: [] };
  const ck = (n, ok, d) => { out.checks.push({ n, ok: !!ok, d }); };
  const t0 = Date.now();
  await setup(page, base, Q);
  if (LEGACY && MAP === 'village') await ev(page, `globalThis.__legacyHorrorVillage = true; return 1;`);
  const opts = LEGACY && MAP === 'city' ? { layout: 'silent' } : {};
  out.setupMs = Date.now() - t0;
  const shot = async (name, p, t, settle = 2200) => {
    await cam(page, p, t, settle);
    const buf = await page.screenshot({ timeout: 150000 });
    writeFileSync(`${outDir}/${MAP}_${SIZE}_s${SEED}_${LEGACY ? 'old_' : ''}${name}.png`, buf);
    out.shots.push(name);
  };
  // ---- gera (a primeira geração desta página é a "carga fria": é o que vale para o A/B)
  const g = await genScene(page, TYPE, SIZE, SEED, opts);
  out.gen = { n: g.n, genMs: g.genMs, createMs: g.createMs, viewsMs: g.viewsMs, worstFrame: g.worstFrame, kinds: g.kinds, bounds: g.bounds };
  out.progsAfterGen = await ev(page, `return window.vtt.engine.renderer.info.programs?.length;`);
  ck('mapa gerado com entidades', g.n > 200, g.n);
  const B = g.bounds, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
  const city = await ev(page, `return window.__t.map.city;`);
  out.city = { layout: city.layout, placed: city.placed, wanted: city.wanted, hillKind: city.hillKind, hill: city.hill, cemetery: city.cemetery, glow: city.glow?.length, md: (city.monsterDoors || city.pripyat?.monsterDoors || []).length, pripyat: city.pripyat ? { park: !!city.pripyat.park, gas: !!city.pripyat.gas, lots: city.pripyat.lots, facades: city.pripyat.facades } : null };
  await ev(page, `await window.__t.sleep(2500); return 1;`);

  if (STEPS.includes('det')) {
    out.det = await ev(page, `
      const G = await import('/js/engine/generators.js');
      const sig = m => { let h = 7; const L = m.entities.map(e => [e.kind, e.primitive || '', ...(e.position || []).map(v => Math.round(v * 100)), Math.round((e.rotation?.[1] || 0) * 100)].join(',')).sort(); for (const s of L) for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return { h, n: L.length }; };
      const o = Object.assign({ size: ${JSON.stringify(SIZE)}, seed: ${SEED} }, ${JSON.stringify(opts)});
      const a = sig(G.generateMap(${JSON.stringify(TYPE)}, o)), b = sig(G.generateMap(${JSON.stringify(TYPE)}, o)), c = sig(G.generateMap(${JSON.stringify(TYPE)}, { ...o, seed: ${SEED + 1} }));
      return { same: a.h === b.h && a.n === b.n, a, otherSeedDiffers: a.h !== c.h };`, 300000);
    ck('mesma semente = mesmo mapa', out.det.same, out.det);
  }

  if (STEPS.includes('shots') && !LEGACY) {
    if (MAP === 'village') {
      const w = await ev(page, `const m = window.__t.map, c = m.city, R = c.roads[0].pts; return { road: R, hill: c.hill, cem: c.cemetery, glow: c.glow };`);
      const R = w.road, H = w.hill, n = R.length, at = f => R[Math.min(n - 1, Math.floor(n * f))];
      const y = (x, z) => ev(page, `return window.vtt.scenes.surfaceHeightAt(${x}, ${z}, 60);`);
      const p0 = at(0.12), p1 = at(0.55), p2 = at(0.9);
      await shot('road', [p0[0], (await y(p0[0], p0[1])) + 2.2, p0[1] + 2], [at(0.5)[0], 3, at(0.5)[1]]);
      await shot('road_mid', [p1[0] + 2, (await y(p1[0], p1[1])) + 1.8, p1[1] + 6], [H.x, H.y + 3, H.z]);
      await shot('hill', [p2[0] + 6, (await y(p2[0], p2[1])) + 2.2, p2[1] + 8], [H.x, H.y + 4, H.z]);
      const cm = w.cem; await shot('cemetery', [(cm.x0 + cm.x1) / 2, H.y + 4.5, cm.z1 + 8], [(cm.x0 + cm.x1) / 2, H.y + 0.8, (cm.z0 + cm.z1) / 2]);
      const md = await ev(page, `const E = window.vtt.environment, u = E.sky.uniforms, d = u.moonDir.value; return [d.x, d.y, d.z];`);
      out.moonDir = md; out.moonU = await ev(page, `const u = window.vtt.environment.sky.uniforms; return { vis: u.moonVis.value, scale: u.moonScale.value, stars: u.stars.value, color: u.moonColor.value.toArray(), coverage: u.coverage.value, elevDeg: Math.round(Math.asin(u.moonDir.value.y) * 180 / Math.PI), fov: window.vtt.engine.camera.fov };`);
      await ev(page, `window.vtt.cameras.controls.maxPolarAngle = Math.PI; window.vtt.cameras.controls.minPolarAngle = 0; return 1;`);
      const gy1 = await y(p1[0], p1[1]);
      await ev(page, `const app = window.vtt, c = app.cameras.controls; c.enabled = false; app.cameras.__upd = app.cameras.update; app.cameras.update = () => {}; const cam = app.engine.camera; cam.position.set(${p1[0]}, ${gy1 + 1.7}, ${p1[1]}); cam.up.set(0, 1, 0); cam.lookAt(${p1[0] + md[0] * 60}, ${gy1 + 1.7 + md[1] * 60}, ${p1[1] + md[2] * 60}); await window.__t.sleep(1800); await window.__t.frames(20); return 1;`);
      out.moonCam = await ev(page, `const cam = window.vtt.engine.camera, v = new (cam.position.constructor)(...${JSON.stringify(md)}).multiplyScalar(60).add(cam.position).project(cam); return { ndc: [v.x, v.y, v.z], pos: cam.position.toArray(), fwd: cam.getWorldDirection(new (cam.position.constructor)()).toArray() };`);
      writeFileSync(`${outDir}/${MAP}_${SIZE}_s${SEED}_moon_sky.png`, await page.screenshot({ timeout: 150000 })); out.shots.push('moon_sky');
      await ev(page, `const cs = window.vtt.cameras; if (cs.__upd) { cs.update = cs.__upd; delete cs.__upd; } cs.controls.enabled = true; return 1;`);
      // reflexo da lua numa poça: a câmera olha para a poça com o mesmo ângulo (para baixo) e azimute da lua
      const pd = await ev(page, `const e = Object.values(window.vtt.store.scene.entities).find(q => q.primitive === 'pack:tower-decor' && q.params.items.some(i => i.id === 'pack:vv-puddle')); const it = e.params.items.find(i => i.id === 'pack:vv-puddle'); return [e.position[0] + it.x, e.position[1] + it.y, e.position[2] + it.z];`);
      const hl = Math.hypot(md[0], md[2]) || 1, hh = 1.6, dd = hh * hl / md[1];
      await shot('moon_puddles', [pd[0] - md[0] / hl * dd, pd[1] + hh, pd[2] - md[2] / hl * dd], [pd[0], pd[1], pd[2]], 1800);
      await shot('fog_low', [p0[0], (await y(p0[0], p0[1])) + 1.4, p0[1]], [at(0.3)[0], (await y(p0[0], p0[1])) + 1.2, at(0.3)[1]]);
      await shot('overview', [cx, B.size * 0.45, cz + B.size * 0.5], [cx, 0, cz - B.size * 0.1]);
    } else {
      const w = await ev(page, `const m = window.__t.map, f = id => m.entities.filter(e => e.primitive === 'pack:h3-' + id).map(e => e.position); return { ferris: f('ferris')[0], carousel: f('carousel')[0], gas: f('gas')[0], car: f('car'), cart: f('cart'), wire: f('wire') };`);
      const st = await ev(page, `const f = Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'prop' && e.primitive === 'floor' && /Rua|Avenida/.test(e.name || '')).sort((a, b) => b.params.w * b.params.d - a.params.w * a.params.d)[0];
        const dc0 = Object.values(window.vtt.store.scene.entities).find(e => e.primitive === 'pack:h3-decals' && /Ferrugem/.test(e.name || '')), it = dc0 && dc0.params.list.find(l => !l[7] && l[0] < 4);
        return { street: f ? { p: f.position, w: f.params.w, d: f.params.d, rot: f.rotation?.[1] || 0 } : null, decal: it ? { p: [dc0.position[0] + it[1], it[2], dc0.position[2] + it[3]], n: [Math.sin(it[4]), Math.cos(it[4])] } : null };`);
      if (st.street) { const S0 = st.street, ax = S0.w >= S0.d ? [1, 0] : [0, 1], L = Math.max(S0.w, S0.d); await shot('avenue', [S0.p[0] - ax[0] * L * 0.3, 2.4, S0.p[2] - ax[1] * L * 0.3], [S0.p[0] + ax[0] * L * 0.3, 3.5, S0.p[2] + ax[1] * L * 0.3]); }
      if (st.decal) await shot('facade_decals', [st.decal.p[0] + st.decal.n[0] * 9, 3, st.decal.p[2] + st.decal.n[1] * 9], [st.decal.p[0], st.decal.p[1], st.decal.p[2]]);
      if (w.ferris) await shot('amusement', [w.ferris[0] + 17, 3.5, w.ferris[2] + 20], [w.ferris[0], 6.5, w.ferris[2]]);
      if (w.carousel) await shot('carousel', [w.carousel[0] + 7, 2.4, w.carousel[2] + 7], [w.carousel[0], 1.6, w.carousel[2]]);
      if (w.gas) await shot('gas', [w.gas[0] + 8, 2.8, w.gas[2] + 13], [w.gas[0], 2, w.gas[2]]);
      if (w.car[0]) await shot('car', [w.car[0][0] + 4.5, 2.0, w.car[0][2] + 4.5], [w.car[0][0], 0.9, w.car[0][2]]);
      await shot('facade', [cx + 24, 3, cz + 28], [cx + 4, 9, cz + 4]);
      await shot('overview', [cx, B.size * 0.5, cz + B.size * 0.45], [cx, 0, cz - B.size * 0.05]);
    }
  }

  if (STEPS.includes('glow') && MAP === 'village' && !LEGACY) {
    // janela com brilho: token longe (aceso) → token a 8 m (apagado) → token longe de novo (volta a acender); programas de shader não mudam
    out.glow = await ev(page, `
      const t = window.__t, app = t.app, st = app.store, { createEntity } = await import('/js/shared/entities.js');
      const gl = Object.values(st.scene.entities).filter(e => e.kind === 'prop' && e.primitive === 'pack:h3-gwin').map(e => ({ id: e.id, x: e.position[0], z: e.position[2] }));
      if (!gl.length) return { err: 'sem janelas' };
      const g0 = gl[0], farX = g0.x + 70, farZ = g0.z + 70;
      const tok = createEntity('token', { name: 'QA walker', position: [farX, 0, farZ], ownerIds: [] });
      tok.id = (await st.createEntities([tok])).ids[0]; await t.sleep(900);
      const vis = id => app.scenes.view(id)?.root?.visible;
      const progs = () => app.engine.renderer.info.programs?.length;
      const wait = async () => { for (let i = 0; i < 14; i++) await t.sleep(100); };
      const total = () => gl.filter(q => vis(q.id) !== false).length;
      const move = async (x, z) => { await st.updateEntity(tok.id, { position: [x, 0, z] }); await wait(); };
      app.horrorGlow.rebuild(); await wait();
      const r = { nGlow: gl.length, nearThr: app.horrorGlow.NEAR, id: tok.id, gid: g0.id };
      r.litFar = total(); r.g0Far = vis(g0.id);
      // 1º ciclo aquece (compila o que for preciso); o 2º é o medido: apagar/acender não pode criar programa de shader
      await move(g0.x + 8, g0.z + 1); r.g0Near = vis(g0.id); r.litNear = total();
      await move(g0.x + 16, g0.z + 1); r.g0Hyst16 = vis(g0.id);
      await move(farX, farZ); r.g0Back = vis(g0.id); r.litBack = total();
      for (let k = 0; k < 4; k++) { await move(g0.x + 8, g0.z + 1); await move(farX, farZ); }      // mais ciclos de aquecimento (luzes do interior que o nível de detalhe liga/desliga mudam o número de luzes do shader até estabilizar)
      { let last = -1; for (let i = 0; i < 24; i++) { await t.sleep(1500); const p = progs(); if (p === last) break; last = p; } }   // a compilação preguiçosa de materiais novos termina sozinha; só então medimos o efeito de apagar/acender
      r.progsBefore = progs();
      await move(g0.x + 8, g0.z + 1); r.progsNear = progs();
      await move(farX, farZ); r.progsAfter = progs();
      await move(g0.x + 8, g0.z + 1); r.progsNear2 = progs();
      await move(farX, farZ); r.progsAfter2 = progs();
      // controle: sem nenhuma janela na lista do mod (nada apaga/acende), o mesmo vai-e-vem do token muda o número de programas?
      { const gls = app.horrorGlow.glows, saved = gls.splice(0, gls.length); for (const q of gl) { const v = app.scenes.view(q.id); if (v) v.root.visible = true; }
        await move(g0.x + 8, g0.z + 1); await move(farX, farZ); r.progsCtl0 = progs();
        await move(g0.x + 8, g0.z + 1); await move(farX, farZ); await move(g0.x + 8, g0.z + 1); await move(farX, farZ); r.progsCtl1 = progs(); gls.push(...saved); }
      const a = performance.now(); for (let i = 0; i < 200; i++) app.horrorGlow.tick(); r.tickMs = +((performance.now() - a) / 200).toFixed(4);
      r.g0 = { x: g0.x, z: g0.z }; return r;`, 300000);
    const G0 = out.glow;
    ck('janela acesa com o token longe', G0.g0Far !== false, G0);
    ck('janela apaga com o token a 8 m', G0.g0Near === false && G0.litNear < G0.litFar, G0);
    ck('histerese (16 m continua apagada)', G0.g0Hyst16 === false, G0.g0Hyst16);
    ck('janela volta a acender ao se afastar', G0.g0Back === true, G0.g0Back);
    ck('nenhum programa de shader novo ao apagar/acender', G0.progsBefore === G0.progsNear && G0.progsNear === G0.progsAfter && G0.progsAfter === G0.progsNear2 && G0.progsNear2 === G0.progsAfter2, [G0.progsBefore, G0.progsNear, G0.progsAfter, G0.progsNear2, G0.progsAfter2, 'controle sem janelas', G0.progsCtl0, G0.progsCtl1]);
    if (G0.g0) {      // capturas antes/depois com o token longe e perto
      const gx = G0.g0.x, gz = G0.g0.z;
      await ev(page, `const t = window.__t, st = t.app.store; await st.updateEntity('${G0.id}', { position: [${gx + 60}, 0, ${gz + 60}] }); await t.sleep(1500); return 1;`);
      await shot('glow_before', [gx + 22, 2.6, gz + 14], [gx, 2.4, gz], 1500);
      await ev(page, `const t = window.__t, st = t.app.store; await st.updateEntity('${G0.id}', { position: [${gx + 7}, 0, ${gz + 2}] }); await t.sleep(1800); return 1;`);
      await shot('glow_after', [gx + 22, 2.6, gz + 14], [gx, 2.4, gz], 1000);
      await ev(page, `const t = window.__t, st = t.app.store; await st.deleteEntities(['${G0.id}']); return 1;`);
    }
  }

  if (STEPS.includes('walk') && MAP === 'village' && !LEGACY) {
    // token caminha pela estrada (do portão da vila até a colina): a altura acompanha o relevo e ele chega ao topo sem travar
    out.walk = await ev(page, `
      const t = window.__t, app = t.app, st = app.store, { createEntity } = await import('/js/shared/entities.js');
      const c = t.map.city, R = c.roads[0].pts, H = c.hill;
      const tok = createEntity('token', { name: 'QA caminhante', position: [R[0][0], 0, R[0][1]], ownerIds: [] });
      tok.id = (await st.createEntities([tok])).ids[0]; await t.sleep(800);
      const ent = st.scene.entities[tok.id], sh = (x, z, y) => app.scenes.surfaceHeightAt(x, z, y + 0.6, tok.id);
      let pos = [R[0][0], sh(R[0][0], R[0][1], 5), R[0][1]], blocked = 0, maxStep = 0, maxY = pos[1], dist = 0, minHill = 1e9;
      const ys = [pos[1]];
      for (let i = 1; i < R.length; i++) {
        const dx = R[i][0] - R[i - 1][0], dz = R[i][1] - R[i - 1][1], len = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(len / 0.6));
        for (let k = 1; k <= n; k++) {
          const x = R[i - 1][0] + dx * k / n, z = R[i - 1][1] + dz * k / n, y = sh(x, z, pos[1]);
          const r = app.physics.constrain(ent, pos, [x, y, z]);
          if (r.blocked) blocked++;
          maxStep = Math.max(maxStep, Math.abs(y - pos[1])); dist += Math.hypot(x - pos[0], z - pos[2]);
          pos = [r.pos[0], y, r.pos[2]]; maxY = Math.max(maxY, y); ys.push(y);
          minHill = Math.min(minHill, Math.hypot(pos[0] - H.x, pos[2] - H.z));
        }
      }
      await st.deleteEntities([tok.id]);
      return { samples: ys.length, y0: +ys[0].toFixed(2), yEnd: +pos[1].toFixed(2), maxY: +maxY.toFixed(2), hillY: H.y, rise: +(pos[1] - ys[0]).toFixed(2), blocked, maxStep: +maxStep.toFixed(2), meters: Math.round(dist), endToHillDoor: +Math.hypot(pos[0] - H.x, pos[2] - (H.z + 10)).toFixed(1), minDistToHill: +minHill.toFixed(1) };`, 300000);
    ck('token sobe a estrada até a colina sem bloqueios nem degraus altos', out.walk.rise >= 2 && out.walk.blocked === 0 && out.walk.maxStep <= 0.45 && out.walk.minDistToHill < 14, out.walk);
  }

  if (STEPS.includes('peep') && !LEGACY) {
    out.peep = await ev(page, `
      const t = window.__t, app = t.app, st = app.store, m = t.map;
      const md = (m.city.monsterDoors || m.city.pripyat?.monsterDoors || []);
      const doors = Object.values(st.scene.entities).filter(e => e.kind === 'door' && e.gmNote);
      const mons = Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.gmNote && e.disposition === 'hostile');
      const res = [];
      for (const d of doors) {
        const ok = app.peephole.isPeepDoor(d);
        const mo = mons.find(q => q.groupId === d.groupId);
        const dist = mo ? Math.hypot(mo.position[0] - (d.a[0] + d.b[0]) / 2, mo.position[2] - (d.a[1] + d.b[1]) / 2) : null;
        res.push({ name: d.name, state: d.state, doorType: d.doorType || 'wood', peep: ok, monsterDist: dist && +dist.toFixed(2), hostile: !!mo });
      }
      let started = null;
      if (doors[0]) { started = !!app.peephole.start(doors[0]); await t.sleep(900); app.peephole.stop?.(); await t.sleep(300); }
      return { marked: md.length, doors: res, started };`, 120000);
    ck('1–3 portas marcadas', out.peep.marked >= 1 && out.peep.marked <= 3 && out.peep.doors.length === out.peep.marked, out.peep);
    ck('portas aceitam olho mágico e têm monstro a ≤ 2 m', out.peep.doors.every(d => d.peep && d.hostile && d.monsterDist <= 2 && d.state === 'closed'), out.peep.doors);
    ck('olho mágico inicia na porta marcada', out.peep.started === true, out.peep.started);
  }

  if (STEPS.includes('perf')) {
    const views = MAP === 'village'
      ? { street: [[0, 2.2, B.minZ + B.size * 0.4], [0, 3, cz - B.size * 0.2]], sky: [[cx + B.size * 0.2, 30, cz + B.size * 0.3], [cx, 4, cz - B.size * 0.1]] }
      : { street: [[cx + 4, 2.6, cz + 30], [cx, 5, cz - 10]], sky: [[cx + B.size * 0.18, 30, cz + B.size * 0.22], [cx, 20, cz - B.size * 0.1]] };
    out.perf = {};
    for (const [vn, [p, tg]] of Object.entries(views)) { await cam(page, p, tg, 2500); out.perf[vn] = await ev(page, `return await window.__t.measure(120);`, 300000); }
    out.progsEnd = await ev(page, `return window.vtt.engine.renderer.info.programs?.length;`);
  }
  out.errors = errs(msgs);
  ck('0 erros de console', out.errors.length === 0, out.errors);
  out.pass = out.checks.every(c => c.ok);
  out.totalMs = Date.now() - t0;
  return out;
};
