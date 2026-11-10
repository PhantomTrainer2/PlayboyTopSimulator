// V5 pacote J — itens 16 e 35.
//  16: montado no Mamute Pré-Histórico (mount:psychic-elephant), o laser vai para onde está o CURSOR: chão, token e
//      objeto. O cursor de verdade (page.mouse.move sobre o canvas) e a tecla R de verdade; confere o ponto de impacto
//      (fx 'veh.laser'.to) contra o ponto mirado. Print com o raio no ar: v5j-laser.png.
//  35: montaria morta (cavalo e mamute) tomba de lado, fica deitada, não explode, o zumbido/aura do mamute apagam e
//      aparece uma poça de sangue proporcional ao tamanho (decalques POOL na camada do pacote E); reparada, levanta.
//      Prints: v5j-dead-mounts.png (de cima), v5j-dead-close.png.
import { mainEval, joinAsGM } from '../lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  await joinAsGM(page, base);
  const ev = async (code, t) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  out.ids = await ev(`
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const R = C.DEFAULT_RECIPE;
    await st.createEntities([
      createEntity('prop', { name: 'Mamute', primitive: 'mount:psychic-elephant', position: [0, 0, 0], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'Cavalo', primitive: 'mount:horse', position: [-9, 0, -2], rotation: [0, 0.8, 0] }),
      createEntity('prop', { name: 'Barril', primitive: 'barrel', position: [7, 0, 11] }),
      createEntity('token', { name: 'Cornaca', position: [3, 0, 0], media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } }),
      createEntity('token', { name: 'Alvo', position: [-5, 0, 12], color: '#d04040' }),
    ]);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const ids = { m: E('Mamute'), h: E('Cavalo'), barrel: E('Barril'), rider: E('Cornaca'), alvo: E('Alvo') };
    for (let i = 0; i < 60 && !(app.vehicles.manager.metaOf(ids.m) && app.vehicles.manager.metaOf(ids.h)); i++) await new Promise(r => setTimeout(r, 250));
    // captura os disparos
    window.__lasers = [];
    const pf = app.playFx.bind(app);
    app.playFx = fx => { if (fx?.type === 'veh.laser') window.__lasers.push(JSON.parse(JSON.stringify(fx))); return pf(fx); };
    await app.vehicles.enter(ids.rider, ids.m, 0);
    await new Promise(r => setTimeout(r, 2500));
    app.interaction.select([ids.rider]); app.setCameraMode('follow');
    await new Promise(r => setTimeout(r, 2500));
    return ids;`, 120000);
  const ids = out.ids;
  out.lod = await ev(`const rig = window.vtt.scenes.view('${ids.m}').content.userData.veh.parts.rig; const c = g => ({ verts: g.attributes.position.count, tris: g.index.count / 3 }); return { perto: c(rig.mesh.geometry), longe: rig.lod ? c(rig.lod.geometry) : null, culled: rig.mesh.frustumCulled };`);
  out.riding = await ev(`return window.vtt.store.entity('${ids.rider}').vehicleId === '${ids.m}' && !!window.vtt.vehicles.manager.myDriving();`);

  // ---- 16: três alvos sob o cursor (chão, token, objeto)
  const screenOf = async (p) => ev(`
    const app = window.vtt, THREE = await import('three');
    const s = app.engine.toScreen(new THREE.Vector3(${p.join(',')}));
    const r = app.engine.container.getBoundingClientRect();
    return { x: r.left + s.x, y: r.top + s.y, vis: s.visible };`);
  const targets = [
    { name: 'chão', p: [3, 0, 13], kind: 'ground' },
    { name: 'token', p: null, kind: 'token' },
    { name: 'objeto', p: null, kind: 'prop' },
  ];
  out.shots = [];
  // V7-Q: a câmera do veículo ficava virada de lado de vez em quando (o setCameraMode('follow') do teste somava o salto
  // do followYaw ao desvio da câmera — corrigido em vehicles/manager.js): os alvos caíam fora da tela (x negativo) e
  // o "cursor" mirava fora do mapa — falha intermitente dos 2 tiros. Confere/ajusta a câmera para os alvos antes de atirar.
  const faceCam = async (p) => ev(`const app = window.vtt, mgr = app.vehicles.manager, v = app.scenes.view('${ids.m}'); const q = v.root.position, yaw = v.root.rotation.y, before = +(mgr.camOff || 0).toFixed(3);
    let off = Math.atan2(${p[0]} - q.x, ${p[2]} - q.z) - yaw; off = Math.atan2(Math.sin(off), Math.cos(off));
    mgr.camOff = Math.abs(off) < 0.35 ? 0 : off; mgr._lastFY = app.cameras.followYaw;
    await new Promise(r => setTimeout(r, 1500)); return { yaw: +yaw.toFixed(3), before, camOff: +mgr.camOff.toFixed(3) };`);
  out.camYaw = await faceCam([1.7, 0, 12]);
  for (const T of targets) {
    if (T.kind === 'token') T.p = await ev(`const v = window.vtt.scenes.view('${ids.alvo}'); return [v.displayPos.x, v.displayPos.y + 0.9, v.displayPos.z];`);
    if (T.kind === 'prop') T.p = await ev(`const v = window.vtt.scenes.view('${ids.barrel}'); const THREE = await import('three'); const b = new THREE.Box3().setFromObject(v.root); const c = b.getCenter(new THREE.Vector3()); return [c.x, c.y, c.z];`);
    let sc = await screenOf(T.p);
    const box = await ev(`const r = window.vtt.engine.container.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom];`);
    if (!(sc.vis && sc.x > box[0] + 20 && sc.x < box[2] - 20 && sc.y > box[1] + 20 && sc.y < box[3] - 20)) { await faceCam(T.p); sc = await screenOf(T.p); }
    await page.mouse.move(sc.x, sc.y, { steps: 4 });
    await sleep(250);
    const n0 = await ev(`return window.__lasers.length;`);
    await page.keyboard.down('KeyR'); await sleep(90); await page.keyboard.up('KeyR');
    await sleep(160);
    if (T.kind === 'token') await page.screenshot({ path: `${outDir}/v5j-laser.png` });
    await sleep(700);
    const fx = await ev(`return window.__lasers.length > ${n0} ? window.__lasers[window.__lasers.length - 1] : null;`);
    const aim = await ev(`const p = window.vtt.vehicles.laser.aimPoint(); return p ? p.toArray() : null;`);
    const n1 = await ev(`return window.__lasers.length;`);
    const d = (a, b) => (a && b ? Math.hypot(a[0] - b[0], a[2] - b[2]) : null);
    const r = { name: T.name, screen: sc, target: T.p.map(n => +n.toFixed(2)), fired: n1 > n0, to: fx?.to, hitKind: fx?.hitKind, aim: aim?.map(n => +n.toFixed(2)), errXZ: d(fx?.to, T.p) != null ? +d(fx.to, T.p).toFixed(2) : null, from: fx?.from?.[0], yaw: fx?.yaw, pitch: fx?.pitch };
    out.shots.push(r);
    await sleep(300);
  }

  // ---- 35: mata as duas montarias (o mamute com a cornaca em cima)
  await ev(`
    const app = window.vtt; const mgr = app.vehicles.manager;
    window.__explosions = 0; const ex = mgr._explode.bind(mgr); mgr._explode = (...a) => { window.__explosions++; return ex(...a); };
    const L = Object.values(app.store.scene.entities).find(e => e.kind === 'decals');
    window.__decals0 = L ? (L.n || 0) : 0;
    await app.vehicles.damage('${ids.m}', 9999); await app.vehicles.damage('${ids.h}', 9999);
    return 1;`);
  await sleep(600);
  out.mid = await ev(`const v = window.vtt.scenes.view('${ids.m}').content.userData.veh.parts.rig; return { rotZ: +v.root.rotation.z.toFixed(2), dk: +(v.dk || 0).toFixed(2) };`);
  await sleep(3500);
  out.dead = await ev(`
    const app = window.vtt, st = app.store, mgr = app.vehicles.manager;
    const one = id => {
      const h = app.scenes.view(id).content.userData.veh, rig = h.parts.rig, rt = mgr.rt.get(id);
      return { dead: rt.dead, rotZ: +rig.root.rotation.z.toFixed(2), rootY: +rig.root.position.y.toFixed(2), base: +rig.base.toFixed(2), auraVisible: app.scenes.view(id).content.getObjectByName('psy-aura')?.visible ?? null, size: h.meta.size.map(n => +n.toFixed(2)) };
    };
    const L = Object.values(st.scene.entities).find(e => e.kind === 'decals');
    const list = L ? (L.list || []) : [];
    const pos = id => st.entity(id).position;
    const pools = id => list.filter(d => d && d[5] === 2 && Math.hypot(d[0] - pos(id)[0], d[2] - pos(id)[2]) < 4).map(d => d[3]);
    return { m: one('${ids.m}'), h: one('${ids.h}'), explosions: window.__explosions, poolsM: pools('${ids.m}'), poolsH: pools('${ids.h}'), riderVehicle: st.entity('${ids.rider}').vehicleId || null, decalsAdded: (L?.n || 0) - window.__decals0 };`);
  out.mountDead = await ev(`const r = await window.vtt.vehicles.enter('${ids.rider}', '${ids.h}', 0).catch(e => 'erro ' + e.message); return r == null ? 'recusado' : JSON.stringify(r);`);
  // prints
  await ev(`
    const app = window.vtt; app.interaction.select([]); app.setCameraMode('orbit');
    await new Promise(r => setTimeout(r, 1800));
    app.cameras.focusOn([-4, 0, -1]);
    await new Promise(r => setTimeout(r, 1200));
    const cam = app.engine.camera; cam.position.set(-4, 12, 8); app.cameras.controls.target.set(-4, 0, -1); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 1500)); return [cam.position.toArray().map(n => +n.toFixed(1)), app.cameras.mode];`);
  await page.screenshot({ path: `${outDir}/v5j-dead-mounts.png` });
  out.camTop = await ev(`return window.vtt.engine.camera.position.toArray().map(n => +n.toFixed(1));`);
  await ev(`const app = window.vtt; const cam = app.engine.camera; cam.position.set(4.5, 2.6, 7); app.cameras.controls.target.set(0, 0.8, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  await page.screenshot({ path: `${outDir}/v5j-dead-close.png` });
  // reparado (mestre): levanta
  await ev(`await window.vtt.store.interact('${ids.h}', 'repair'); return 1;`);
  await sleep(2500);
  out.revived = await ev(`const rig = window.vtt.scenes.view('${ids.h}').content.userData.veh.parts.rig; return { rotZ: +rig.root.rotation.z.toFixed(2), dead: window.vtt.vehicles.manager.rt.get('${ids.h}').dead };`);

  const s = out.shots;
  out.checks = {
    montado: out.riding,
    laser_no_chao: !!s[0]?.fired && s[0].errXZ != null && s[0].errXZ < 0.6,
    laser_no_token: !!s[1]?.fired && s[1].hitKind === 'token' && s[1].errXZ < 0.8,
    laser_no_objeto: !!s[2]?.fired && s[2].hitKind === 'prop' && s[2].errXZ < 1.0,
    tomba_de_lado: Math.abs(out.dead.m.rotZ) > 1.3 && Math.abs(out.dead.h.rotZ) > 1.3 && out.dead.m.rootY < out.dead.m.base && out.dead.h.rootY < out.dead.h.base,
    queda_animada: out.mid.dk > 0 && out.mid.dk < 1,
    nao_explode: out.dead.explosions === 0,
    aura_apaga: out.dead.m.auraVisible === false,
    poca_proporcional: out.dead.poolsM.length >= 1 && out.dead.poolsH.length >= 1 && Math.max(...out.dead.poolsM) > Math.max(...out.dead.poolsH),
    cornaca_desceu: out.dead.riderVehicle === null,
    morta_nao_monta: out.mountDead === 'recusado',
    reparada_levanta: Math.abs(out.revived.rotZ) < 0.05 && out.revived.dead === false,
  };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 15);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
