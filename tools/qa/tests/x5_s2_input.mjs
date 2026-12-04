// V8 S2 (1.6a/1.6b/1.6e/1.6f) no app de verdade: blur/pointercancel limpam arrasto da câmera e do token, sentado arrastado
// levanta antes de mover, pitch livre sem atravessar o chão, tronco gira além de 65°, laser sem decal no ar e sem feixe preso.
// Uso: cd tools/qa && node run.mjs http://localhost:3902 tests/x5_s2_input.mjs out/x5s2input
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId, checks: {} };
  const ck = (n, v) => { out.checks[n] = !!v; };
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('token', { name: 'Heroi', position: [0, 0, 0] }), createEntity('token', { name: 'Sentado', position: [4, 0, 4] })]);
    await new Promise(r => setTimeout(r, 2500));
    return { ids: r.ids, views: app.scenes.views.size };`)).r;
  const [hid, sid] = out.setup.ids;
  const skip = () => mainEval(page, `document.querySelectorAll('.warm-overlay').forEach(e => e.remove()); return 1;`); // overlay 'Preparando gráficos' cobre o canvas
  await skip();

  // ---- 1.6a: o botão direito (OrbitControls, tática) preso até o Alt+Tab → blur solta
  await skip();
  // arrasto NORMAL (sem blur) continua girando a câmera tática — o reset central não pode matar gestos legítimos
  const n0 = (await mainEval(page, `return window.vtt.engine.camera.position.toArray()`)).r;
  await page.mouse.move(800, 450); await page.mouse.down({ button: 'right' });
  for (let i = 1; i <= 8; i++) await page.mouse.move(800 + i * 25, 450 + i * 5);
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(700);
  const n1 = (await mainEval(page, `return window.vtt.engine.camera.position.toArray()`)).r;
  out.normalDrag = Math.hypot(...n1.map((v, i) => v - n0[i]));
  ck('arrasto_normal_ainda_gira_camera', out.normalDrag > 0.5);
  await page.waitForTimeout(900);
  await page.mouse.move(800, 450);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(830, 470);
  out.orbitDuring = (await mainEval(page, `return { state: window.vtt.cameras.controls.state }`)).r;
  await mainEval(page, `window.dispatchEvent(new Event('blur')); return 1;`);
  out.orbitAfter = (await mainEval(page, `return { state: window.vtt.cameras.controls.state, enabled: window.vtt.cameras.controls.enabled }`)).r;
  await page.waitForTimeout(900); // a inércia (damping) do OrbitControls acaba
  const pos0 = (await mainEval(page, `return window.vtt.engine.camera.position.toArray()`)).r;
  await page.mouse.move(900, 500); await page.mouse.move(1000, 520);
  await page.waitForTimeout(400);
  const pos1 = (await mainEval(page, `return window.vtt.engine.camera.position.toArray()`)).r;
  await page.mouse.up({ button: 'right' });
  out.orbitMoved = Math.hypot(...pos1.map((v, i) => v - pos0[i]));
  ck('orbit_blur_cancela_gesto', out.orbitDuring.state !== -1 && out.orbitAfter.state === -1 && out.orbitMoved < 0.05);

  // ---- 1.6a: 3ª pessoa (arrasto próprio) + visibilitychange + pointercancel
  await mainEval(page, `const app = window.vtt; app.interaction.select(['${hid}']); app.setCameraMode('follow'); return app.cameras.mode;`);
  await page.waitForTimeout(500);
  await skip();
  out.follow = (await mainEval(page, `return { mode: window.vtt.cameras.mode, t: window.vtt.cameras.followTarget?.e?.id }`)).r;
  await page.mouse.move(800, 450);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(840, 450);
  const yawA = (await mainEval(page, `return { yaw: window.vtt.cameras.followYaw, drag: window.vtt.cameras._drag.on }`)).r;
  await mainEval(page, `Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; return 1;`);
  const yawB = (await mainEval(page, `return { yaw: window.vtt.cameras.followYaw, drag: window.vtt.cameras._drag.on }`)).r;
  await page.mouse.move(900, 450); await page.mouse.move(960, 450);
  const yawC = (await mainEval(page, `return { yaw: window.vtt.cameras.followYaw, drag: window.vtt.cameras._drag.on }`)).r;
  await page.mouse.up({ button: 'right' });
  out.followDrag = { yawA, yawB, yawC };
  ck('follow_drag_visibilitychange_zera', yawA.drag === true && yawB.drag === false && Math.abs(yawC.yaw - yawB.yaw) < 1e-6);
  out.pcancel = (await mainEval(page, `
    const c = window.vtt.cameras; c._drag.on = true; c._drag.pid = 1;
    window.dispatchEvent(new Event('pointercancel')); const a = c._drag.on;
    c._drag.on = true; window.vtt.engine.canvas.dispatchEvent(new Event('lostpointercapture')); return { afterCancel: a, afterLost: c._drag.on };`)).r;
  ck('pointercancel_e_lostpointercapture_zeram', out.pcancel.afterCancel === false && out.pcancel.afterLost === false);
  // gatilho/mira do modo ação
  out.act = (await mainEval(page, `
    const act = window.vtt.arms?.action; if (!act) return null; act.firing = true; act.aiming = true; window.dispatchEvent(new Event('blur')); return { firing: act.firing, aiming: act.aiming };`)).r;
  ck('modo_acao_blur_solta_gatilho', !out.act || (out.act.firing === false && out.act.aiming === false));

  // ---- 1.6b: pitch livre, câmera sem atravessar o chão, tronco gira além de 65°
  out.pitch = (await mainEval(page, `
    const app = window.vtt, c = app.cameras;
    const r = {};
    c.look(0, -100000); r.minPitch = c.followPitch;       // arrastar o mouse para cima ao máximo = olhar para o céu
    c.look(0, 100000); r.maxPitch = c.followPitch;
    c.followPitch = -1.5;
    await new Promise(res => setTimeout(res, 1800));
    r.camY = app.engine.camera.position.y; const v = c.followTarget; r.feetY = v.displayPos.y;
    const d = new (await import('three')).Vector3(); app.engine.camera.getWorldDirection(d); r.lookUp = d.y;
    c.followPitch = 1.5; await new Promise(res => setTimeout(res, 1500)); r.camYdown = app.engine.camera.position.y; app.engine.camera.getWorldDirection(d); r.lookDown = d.y;
    c.followPitch = 0.25;
    return r;`)).r;
  ck('pitch_livre_quase_vertical', out.pitch.minPitch <= -1.45 && out.pitch.maxPitch >= 1.45);
  ck('camera_nao_atravessa_chao', out.pitch.camY >= out.pitch.feetY + 0.15 && out.pitch.lookUp > 0.9 && out.pitch.lookDown < -0.9);
  await page.screenshot({ path: `${outDir}/x5s2-pitch.png` });
  out.neck = (await mainEval(page, `
    const app = window.vtt, c = app.cameras; const id = '${hid}';
    const v = app.scenes.view(id); const r = {};
    const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
    c.followPitch = 0.25;
    v.e.facing = 0; c.followYaw = (await import('/js/engine/cameras.js')).yawBehind(0) + 1.2; // câmera ~69° para o lado
    await new Promise(res => setTimeout(res, 1500));
    let s = app.aim.stateOf(id); r.torso69 = s ? s.torso : null; r.facing69 = v.e.facing;
    c.followYaw = (await import('/js/engine/cameras.js')).yawBehind(0) + 3.0; // câmera quase de costas (≈172°)
    await new Promise(res => setTimeout(res, 3500));
    s = app.aim.stateOf(id); r.torso172 = s ? s.torso : null; r.facing172 = v.e.facing;
    const camF = Math.atan2(-Math.cos(c.followYaw), -Math.sin(c.followYaw)); r.camF = camF; r.offFinal = wrap(camF - v.e.facing);
    return r;`)).r;
  ck('cabeca_ate_65_graus', out.neck.torso69 != null && Math.abs(out.neck.torso69) <= 65 * Math.PI / 180 + 0.02 && Math.abs(out.neck.torso172) <= 65 * Math.PI / 180 + 0.02);
  ck('corpo_gira_pelo_excedente', Math.abs(out.neck.offFinal) < 65 * Math.PI / 180 + 0.1 && Math.abs(out.neck.facing172 - 0) > 0.5);

  // ---- 1.6e: sentado arrastado levanta antes de mover
  await mainEval(page, `const app = window.vtt; app.setCameraMode('orbit'); app.interaction.select([]); const c = app.cameras; c.camera.position.set(8, 10, 12); c.controls.target.set(2, 0, 2); c.controls.update(); await new Promise(r => setTimeout(r, 400)); return 1;`);
  await mainEval(page, `await window.vtt.store.updateEntity('${sid}', { pose: 'sit', furniture: { id: 'cadeira-fantasma', stand: [4, 0, 5] } }); return 1;`);
  await page.waitForTimeout(800);
  await skip();
  out.sit0 = (await mainEval(page, `const e = window.vtt.store.entity('${sid}'); return { pose: e.pose || null, furniture: !!e.furniture };`)).r;
  const scr = (await mainEval(page, `
    const app = window.vtt; const v = app.scenes.view('${sid}'); const THREE = await import('three');
    const p = v.displayPos.clone().add(new THREE.Vector3(0, 0.8, 0)).project(app.engine.camera); const r = app.engine.canvas.getBoundingClientRect();
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };`)).r;
  out.scr = scr;
  await page.mouse.move(scr.x, scr.y);
  out.sitPick = (await mainEval(page, `const app = window.vtt; const h = app.scenes.pick(app.interaction._lastNdc || {x:0,y:0}); return { hover: app.interaction.hover, pick: h?.entity?.id || null, tool: app.interaction.tool, susp: app.interaction.suspended, mode: app.cameras.mode };`)).r;
  await page.mouse.down();
  out.sitDown = (await mainEval(page, `const it = window.vtt.interaction; return { drag: !!it.drag, type: it.drag?.type, sel: [...it.selected] };`)).r;
  await page.mouse.move(scr.x + 8, scr.y + 4, { steps: 3 });
  await page.mouse.move(scr.x + 60, scr.y + 30, { steps: 6 });
  out.sitMid = (await mainEval(page, `const e = window.vtt.store.entity('${sid}'); const v = window.vtt.scenes.view('${sid}'); return { pose: e.pose || null, furniture: !!e.furniture, dragging: v.dragging, y: v.displayPos.y };`)).r;
  await page.waitForTimeout(600);
  out.sitMid2 = (await mainEval(page, `const e = window.vtt.store.entity('${sid}'); return { pose: e.pose || null, furniture: !!e.furniture };`)).r;
  await page.mouse.up();
  await page.waitForTimeout(800);
  out.sitEnd = (await mainEval(page, `const e = window.vtt.store.entity('${sid}'); return { pose: e.pose || null, furniture: !!e.furniture, pos: e.position };`)).r;
  ck('sentado_arrastado_levanta_antes_de_mover', out.sit0.pose === 'sit' && out.sitMid2.pose === null && out.sitMid2.furniture === false && out.sitMid.dragging === true && out.sitEnd.pose === null && Math.hypot(out.sitEnd.pos[0] - 4, out.sitEnd.pos[2] - 4) > 0.3);

  // ---- 1.6e com CADEIRA DE VERDADE (actions.sit): arrastar libera o assento no servidor e outro token consegue sentar nele
  out.chair = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('prop', { name: 'Cadeira QA', primitive: 'pack:chair-wood', position: [6, 0, 3], rotation: [0, 0, 0] }),
      createEntity('token', { name: 'SentaA', position: [6, 0, 4.2] }), createEntity('token', { name: 'SentaB', position: [7.5, 0, 4.2] })]);
    await new Promise(r => setTimeout(r, 2500));
    document.querySelectorAll('.warm-overlay').forEach(e => e.remove());
    const [chair, A, B] = r.ids;
    await app.actions.sit(A, chair);
    await new Promise(r => setTimeout(r, 2500));
    const ea = st.entity(A);
    return { chair, A, B, poseA: ea.pose || null, furn: ea.furniture ? { id: ea.furniture.id, slot: ea.furniture.slot } : null };`, 60000)).r;
  ck('cadeira_real_ocupada', out.chair.poseA === 'sit' && out.chair.furn?.id === out.chair.chair);
  if (out.chair.poseA === 'sit') {
    await skip();
    const pt = (await mainEval(page, `
      const app = window.vtt; const v = app.scenes.view('${out.chair.A}'); const THREE = await import('three');
      const p = v.displayPos.clone().add(new THREE.Vector3(0, 0.8, 0)).project(app.engine.camera); const r = app.engine.canvas.getBoundingClientRect();
      return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };`)).r;
    await page.mouse.move(pt.x, pt.y); await page.mouse.down();
    await page.mouse.move(pt.x + 8, pt.y + 4, { steps: 3 }); await page.mouse.move(pt.x + 70, pt.y + 40, { steps: 6 });
    await page.waitForTimeout(700);
    await page.mouse.up(); await page.waitForTimeout(800);
    out.chairAfter = (await mainEval(page, `const e = window.vtt.store.entity('${out.chair.A}'); return { pose: e.pose || null, furniture: !!e.furniture, pos: e.position };`)).r;
    out.chairB = (await mainEval(page, `
      const app = window.vtt; await app.actions.sit('${out.chair.B}', '${out.chair.chair}'); await new Promise(r => setTimeout(r, 2500));
      const e = app.store.entity('${out.chair.B}'); return { pose: e.pose || null, furn: e.furniture ? { id: e.furniture.id, slot: e.furniture.slot } : null };`, 30000)).r;
    ck('cadeira_real_liberada_e_reocupavel', out.chairAfter.pose === null && out.chairAfter.furniture === false && out.chairB.pose === 'sit' && out.chairB.furn?.id === out.chair.chair);
  }

  // ---- 1.6f: laser — decal só no chão; feixe devolvido ao pool com a aba oculta/blur
  out.laser = (await mainEval(page, `
    const app = window.vtt; const spawned = []; const o = app.vfx.spawn.bind(app.vfx); app.vfx.spawn = (k, ...a) => { spawned.push(k); return o(k, ...a); };
    const root = app.engine.scene.getObjectByName('veh-lasers');
    const vis = () => root ? root.children.filter(m => m.visible).length : -1;
    app.playFx({ type: 'veh.laser', id: 'nada', from: [[0, 3, 0]], to: [0, 3, 6], color: '#ff4fd8', hitKind: 'prop', yaw: 0, pitch: 0 });
    app.playFx({ type: 'veh.laser', id: 'nada', from: [[0, 3, 0]], to: [0, 0, 6], color: '#ff4fd8', hitKind: 'ground', yaw: 0, pitch: 0 });
    app.playFx({ type: 'veh.laser', id: 'nada', from: [[0, 3, 0]], to: [3, 1, 3], color: '#ff4fd8', hitKind: 'token', yaw: 0, pitch: 0 });
    const r = { decals: spawned.filter(k => k === 'scorch-decal').length, visBefore: vis() };
    await new Promise(res => setTimeout(res, 60));
    r.visMid = vis();
    window.dispatchEvent(new Event('blur'));
    r.visAfterBlur = vis();
    app.vfx.spawn = o;
    return r;`)).r;
  ck('laser_decal_so_no_chao', out.laser.decals === 1);
  ck('laser_feixe_volta_ao_pool_no_blur', out.laser.visMid > 0 && out.laser.visAfterBlur === 0);

  await page.screenshot({ path: `${outDir}/x5s2-input-end.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
