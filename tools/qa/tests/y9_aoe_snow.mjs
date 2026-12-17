// V9 (1.4c) — indicadores e decals de habilidade ficam ACIMA da neve acumulada (a malha de neve escreve profundidade e sobe).
// Terreno com uma encosta suave + neve acumulada 0,4 m. Mede a altura de: TemplateView (esfera/cilindro, anel no chão), pré-visualização da
// ferramenta de área (TemplateView do interaction), anel/sigilo de classe (ClassFX), zona de classe (disco + sigilo), anel/decal do vfx.
// A altura da neve vem de groundCover.heightAt (espelho do shader) sobre a superfície real (surfaceHeightAt). Também: acompanha a neve
// que acumula, e em encosta o centro e a borda da marca ficam acima. Prints rasantes: y9-aoe-*.png. OLD=1 = versão do último commit.
import { mainEval, joinAsGM } from '../lib.mjs';
import { isOld, routeHead } from './y9_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const old = isOld();
  if (old) {
    // vfx.js tem edições de outros pacotes: desfaz só as minhas (anel e decal); o resto é a versão do último commit
    await routeHead(page, ['classes/fxcore.js', 'classes/persistent.js', 'classes/targeting.js', 'engine/entities/miscViews.js'], {
      'engine/vfx.js': [
        ["    mesh.position.y += snowLift(mesh.position.x, mesh.position.z, mesh.position.y, radius * fx.scale); // V9 (1.4c): acima da neve acumulada\n", ''],
        ['mesh.position.set(p.x, p.y + 0.015 + snowLift(p.x, p.z, p.y, radius * fx.scale), p.z); // V9 (1.4c): acima da neve acumulada', 'mesh.position.set(p.x, p.y + 0.015, p.z);'],
        ["        if (age - liftT > 0.5) { liftT = age; mesh.position.y = p.y + 0.015 + snowLift(p.x, p.z, p.y, r); }\n", ''],
      ],
    });
  }
  await joinAsGM(page, base);
  const out = { old }, checks = [];
  const ck = (n, ok, d) => checks.push({ n, ok: !!ok, d });
  const ev = async (code, t) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store; const wait = ms => new Promise(r => setTimeout(r, ms)); const gc = () => app.groundCover;
    const cam = (px, py, pz, tx, ty, tz) => { app.cameras.setMode('orbit'); app.engine.camera.position.set(px, py, pz); app.cameras.controls.target.set(tx, ty, tz); app.cameras.controls.update(); };
    const top = (x, z) => app.scenes.surfaceHeightAt(x, z, 40) + gc().heightAt(x, z); `;
  const gm = (c, t) => ev(PRE + c, t);
  const shot = async n => { await page.waitForTimeout(600); await page.screenshot({ path: `${outDir}/y9-aoe-${n}.png` }); };

  out.setup = await gm(`
    const G = await import('/js/engine/generators.js');
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    const ops = [{ op: 'fill', layer: 'grass' }];
    for (let i = 0; i < 26; i++) ops.push({ op: 'stroke', layer: 'grass', mode: 'raise', points: [[-16, 12]], radius: 14, strength: 1 });
    const t = G.terrainEntity(60, ops, { biome: 'medieval', density: 6 });
    t.maxHeight = 6;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('terrain', t)]);
    await wait(4500);
    await st.updateScene(st.viewSceneId, { weather: { type: 'snow', intensity: 0.9, snowCover: { enabled: true, maxHeight: 0.4, accumulateMinutes: 1, startedAt: Date.now() - 3600000 } } });
    await wait(6000);
    // acha um ponto de encosta suave (gradiente ~0,10) para a prova de terreno inclinado
    let best = null;
    for (let x = -28; x <= -4; x += 1) for (let z = 0; z <= 24; z += 1) {
      const h = app.scenes.surfaceHeightAt(x, z, 40), gx = (app.scenes.surfaceHeightAt(x + 1, z, 40) - app.scenes.surfaceHeightAt(x - 1, z, 40)) / 2, gz = (app.scenes.surfaceHeightAt(x, z + 1, 40) - app.scenes.surfaceHeightAt(x, z - 1, 40)) / 2;
      const g = Math.hypot(gx, gz); if (g > 0.07 && g < 0.13 && (!best || Math.abs(g - 0.1) < Math.abs(best.g - 0.1))) best = { x, z, g: +g.toFixed(3), h: +h.toFixed(2) };
    }
    return { snow: gc().snowAmount, maxH: gc().snow.maxHeight, best, hFlat: app.scenes.surfaceHeightAt(6, -6, 40), hs: gc().heightAt(0, 0) };`, 120000);
  ck('neve acumulada (≥ 0,95) e encosta suave encontrada', out.setup.snow >= 0.95 && !!out.setup.best, out.setup);
  const SL = out.setup.best || { x: -16, z: 12 };

  // ---- indicadores: pontos de medição (plano e encosta)
  out.made = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const y = (x, z) => app.scenes.surfaceHeightAt(x, z, 40);
    // encontra um ponto plano com neve (altura da neve ≥ 0,2) perto de (4, -6)
    let flat = null; for (let x = 0; x <= 14 && !flat; x += 1) for (let z = -14; z <= -2 && !flat; z += 1) if (gc().heightAt(x, z) > 0.2 && gc().heightAt(x + 4, z) > 0.2 && gc().heightAt(x - 4, z) > 0.2) flat = { x, z };
    flat = flat || { x: 4, z: -6 };
    await st.createEntities([
      createEntity('template', { shape: 'sphere', position: [flat.x, y(flat.x, flat.z), flat.z], length: 3, color: '#ff5050' }),
      createEntity('template', { shape: 'cylinder', position: [flat.x + 8, y(flat.x + 8, flat.z), flat.z], length: 2.5, height: 4, color: '#50a0ff' }),
      createEntity('template', { shape: 'sphere', position: [${SL.x}, y(${SL.x}, ${SL.z}), ${SL.z}], length: 2.5, color: '#ffd24d' }),
    ]);
    await wait(2500);
    const tv = app.scenes.viewsOf('template');
    return { flat, n: tv.length };`, 60000);
  const F = out.made.flat;
  const ringClear = `
    const out = [];
    for (const tv of app.scenes.viewsOf('template')) {
      const ring = tv.holder.children.find(c => c.geometry?.type === 'RingGeometry'); if (!ring) continue;
      const wp = ring.getWorldPosition(new (tv.root.position.constructor)()); const e = tv.e, L = e.length;
      const pts = [[0, 0], [L * 0.7, 0], [-L * 0.7, 0], [0, L * 0.7], [0, -L * 0.7]].map(([dx, dz]) => wp.y - top(e.position[0] + dx, e.position[2] + dz));
      out.push({ shape: e.shape, at: [e.position[0], e.position[2]].map(n => +n.toFixed(1)), clearCenter: +pts[0].toFixed(3), clearMin: +Math.min(...pts).toFixed(3), lift: +(tv._lift || 0).toFixed(3) });
    }
    return out;`;
  out.templates = await gm(ringClear);
  const flatT = out.templates.filter(t => Math.abs(t.at[0] - F.x) < 0.2 || Math.abs(t.at[0] - (F.x + 8)) < 0.2);
  ck('TemplateView (plano): anel acima da neve no centro e na borda (≥ +0,01 m)', flatT.length === 2 && flatT.every(t => t.clearCenter >= 0.01 && t.clearMin >= 0.0), out.templates);
  const slopeT = out.templates.find(t => Math.abs(t.at[0] - SL.x) < 0.2);
  ck('TemplateView (encosta): centro acima da neve e a borda não afunda mais de 3 cm', !!slopeT && slopeT.clearCenter >= 0.01 && slopeT.clearMin >= -0.03, slopeT);
  await gm(`cam(${F.x} - 3, 1.1, ${F.z} + 7, ${F.x}, 0.1, ${F.z}); await wait(1500); return 1;`); await shot('1-template-plano');
  await gm(`cam(${SL.x} + 7, 1.6, ${SL.z} + 6, ${SL.x}, 0.3, ${SL.z}); await wait(1500); return 1;`); await shot('2-template-encosta');

  // ---- pré-visualização da ferramenta de área (TemplateView do interaction, sem tick)
  out.preview = await gm(`
    const { TemplateView } = await import('/js/engine/entities/miscViews.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const x = ${F.x} - 7, z = ${F.z};
    const e = { ...createEntity('template', { shape: 'sphere', position: [x, app.scenes.surfaceHeightAt(x, z, 40), z], length: 3, color: '#40ff80' }), id: '__tpl' };
    const pv = new TemplateView(app.scenes.ctx, e); app.engine.scene.add(pv.root); app.interaction.templatePreview = pv;
    const ring = pv.holder.children.find(c => c.geometry?.type === 'RingGeometry'); const wp = ring.getWorldPosition(pv.root.position.clone());
    return { clear: +(wp.y - top(x, z)).toFixed(3), x, z };`);
  ck('pré-visualização da ferramenta de área: anel acima da neve', out.preview.clear >= 0.01, out.preview);

  // ---- anéis/sigilos/zonas de classe e decals do vfx
  out.fx = await gm(`
    const S = app.classes.fx, { default: THREE } = { default: (await import('three')) };
    const T = await import('three');
    const x = ${F.x}, z = ${F.z} + 6;
    const gy = app.scenes.surfaceHeightAt(x, z, 40);
    const pos = new T.Vector3(x, gy, z);
    const before = new Set(S.root.children), vb = new Set(app.vfx.root.children);
    const color = new T.Color(1, 0.4, 0.2);
    S.ring(pos, color, 3, 4);
    const sig = S.sigil('arcane', pos.clone().add(new T.Vector3(3, 0, 0)), color, 1.5, 5);
    const gy2 = app.scenes.surfaceHeightAt(x - 6, z, 40);
    app.vfx.spawn('scorch-decal', { position: [x - 6, gy2, z], scale: 1.5, duration: 120 });
    app.vfx.spawn('ring', { position: [x - 9, app.scenes.surfaceHeightAt(x - 9, z, 40), z], radius: 3, duration: 4 });
    await wait(300);
    const rows = [];
    const meshes = [...S.root.children].filter(c => !before.has(c) && c.isMesh && c.geometry.type !== 'InstancedBufferGeometry').concat([...app.vfx.root.children].filter(c => !vb.has(c) && c.isMesh && c.geometry.type !== 'InstancedBufferGeometry'));
    for (const m of meshes) { const wp = m.getWorldPosition(new T.Vector3()); rows.push({ type: m.geometry.type, x: +wp.x.toFixed(1), z: +wp.z.toFixed(1), clear: +(wp.y - top(wp.x, wp.z)).toFixed(3) }); }
    window.__fxMeshes = meshes;
    return { rows, n: meshes.length, sig: !!sig };`, 60000);
  ck('anel e sigilo de classe + decal e anel do vfx ficam acima da neve (≥ +0,005 m)', out.fx.n >= 4 && out.fx.rows.every(r => r.clear >= 0.005), out.fx);
  await gm(`cam(${F.x} - 2, 1.2, ${F.z} + 12, ${F.x} - 2, 0.1, ${F.z} + 6); await wait(900); return 1;`); await shot('3-classe-vfx');

  // zona de classe persistente (disco + sigilo) e sigilo de aura
  out.zone = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const zx = ${F.x} + 6, zz = ${F.z} + 8;
    await st.createEntities([createEntity('token', { name: 'Mago QA', position: [zx - 3, app.scenes.surfaceHeightAt(zx - 3, zz, 40), zz], ownerIds: [] })]);
    await wait(1500);
    const tok = Object.values(st.scene.entities).find(e => e.name === 'Mago QA');
    const now = Date.now();
    await st.updateEntity(tok.id, { class: { zones: [{ id: 'zqa', look: 'holy', color: '#ffe066', pos: [zx, app.scenes.surfaceHeightAt(zx, zz, 40), zz], r: 3, since: now, until: now + 600000 }] } });
    await wait(2500);
    const world = app.classes.persist?.world;
    const T = await import('three');
    const rows = [];
    for (const m of app.classes.fx.root.children) {
      if (!m.isMesh || !m.visible) continue;
      const wp = m.getWorldPosition(new T.Vector3());
      if (Math.hypot(wp.x - zx, wp.z - zz) < 0.2) rows.push({ type: m.geometry.type, clear: +(wp.y - top(wp.x, wp.z)).toFixed(3) });
    }
    return { rows, zx, zz };`, 60000);
  ck('zona de classe (disco + sigilo) acima da neve', out.zone.rows.length >= 1 && out.zone.rows.every(r => r.clear >= 0.005), out.zone);
  await gm(`cam(${F.x} + 6, 1.4, ${F.z} + 16, ${F.x} + 6, 0.1, ${F.z} + 8); await wait(900); return 1;`); await shot('4-zona');

  // ---- acompanha a neve que acumula (TemplateView.tick): recomeça do zero e mede duas vezes
  out.accum = await gm(`
    await st.updateScene(st.viewSceneId, { 'weather.snowCover': { enabled: true, maxHeight: 0.4, accumulateMinutes: 0.5, startedAt: Date.now() - 6000 } });
    const tv = app.scenes.viewsOf('template').find(v => Math.abs(v.e.position[0] - ${F.x}) < 0.2 && v.e.shape === 'sphere');
    await wait(1200);
    const a = { amt: gc().snowAmount, lift: tv._lift, clear: tv.holder.children.find(c => c.geometry?.type === 'RingGeometry').getWorldPosition(tv.root.position.clone()).y - top(${F.x}, ${F.z}) };
    await wait(9000);
    const b = { amt: gc().snowAmount, lift: tv._lift, clear: tv.holder.children.find(c => c.geometry?.type === 'RingGeometry').getWorldPosition(tv.root.position.clone()).y - top(${F.x}, ${F.z}) };
    return { a, b };`, 60000);
  ck('acompanha a neve que acumula: a neve subiu, o anel subiu junto e seguiu acima dela', out.accum.b.amt > out.accum.a.amt + 0.15 && out.accum.b.lift > out.accum.a.lift + 0.02 && out.accum.a.clear >= 0.005 && out.accum.b.clear >= 0.005, out.accum);

  // ---- parede continua escondendo: depthTest segue ligado nos indicadores
  out.depth = await gm(`const tv = app.scenes.viewsOf('template')[0]; const mats = []; tv.holder.traverse(o => { if (o.material) mats.push(o.material.depthTest); }); return mats;`);
  ck('depthTest continua ligado (parede segue escondendo o indicador)', out.depth.length > 0 && out.depth.every(Boolean), out.depth);

  const errs = msgs.filter(m => /pageerror|error|erro/i.test(m) && !/favicon|ResizeObserver|WebGL|GPU stall/i.test(m));
  ck('sem erros de página', errs.length === 0, errs.slice(0, 5));
  return { pass: checks.every(c => c.ok), checks, out, msgs: msgs.slice(0, 10) };
};
