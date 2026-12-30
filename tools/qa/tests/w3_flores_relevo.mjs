// W3 (geradores, 3a) — campo de flores em RELEVO. Confere que cada flor fica na altura do terreno no seu ponto
// (|y − surfaceHeightAt| ≤ 0,05 m) em: criação, mover, girar, recarregar a página e no caminho de "campo montado antes do
// terreno" (relevo ausente na construção: as flores têm de se arrumar sozinhas quando o terreno responde).
// V9 (P2b): com terreno o campo não tem malha própria: as flores são do anel da flora (altura lida do heightmap no shader,
// conferida aqui pela mesma textura). A malha própria ('flowerFieldBare') é exercitada desligando o anel.
// node run.mjs http://localhost:3890 tests/w3_flores_relevo.mjs out/w3_flores_relevo
import { mainEval, joinAsGM } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';

const HELP = `
  const app = window.vtt, st = app.store;
  const T = await import('three');
  const { createEntity } = await import('/js/shared/entities.js');
  const FF = await import('/js/build/flowerField.js');
  const frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(() => r())); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const terr = () => app.scenes.viewsOf('terrain')[0];
  const fields = () => Object.values(st.scene.entities).filter(e => e.primitive === 'flowerfield');
  const A = await import('/js/build/floraArchetypes.js');
  const FLOWER = ['cup', 'spike', 'bouquet', 'jp', 'small'];
  const bareOf = id => { const a = []; app.engine.scene.traverse(x => { if (x.isMesh && x.name === 'flowerFieldBare' && x.userData.entityId === id) a.push(x); }); return a; };
  const settle = async () => { let last = -1, still = 0; for (let i = 0; i < 150 && still < 4; i++) { await sleep(200); const r = terr()?.flora, g = r ? r.stat.gen : -1; still = g === last && (!r || r.qi >= r.queue.length) ? still + 1 : 0; last = g; } await frames(4); };
  const look = e => { app.cameras.setMode('orbit'); app.cameras.controls.target.set(e.position[0], e.position[1], e.position[2]); app.engine.camera.position.set(e.position[0], e.position[1] + 10, e.position[2] + 10); app.cameras.controls.update(); };
  const waitField = async id => { for (let i = 0; i < 300 && !A.FIELD_REG.fields.has(id); i++) await frames(3); look(st.entity(id)); await settle(); };
  const inside = e => { const p = e.params, yaw = e.rotation?.[1] || 0, c = Math.cos(yaw), s = Math.sin(yaw); return (x, z) => { const dx = x - e.position[0], dz = z - e.position[2]; return Math.abs(c * dx - s * dz) <= p.w / 2 + 0.05 && Math.abs(s * dx + c * dz) <= p.d / 2 + 0.05; }; };
  // erro de relevo de uma lista de pontos [x, y, z] contra a altura do terreno no mesmo ponto
  const measure = pts => {
    let maxErr = 0, sumErr = 0, n = 0, minY = 1e9, maxY = -1e9; const ys = [];
    for (const [x, y, z] of pts) {
      const h = terr()?.surfaceHeightAt?.(x, z);
      if (!Number.isFinite(h)) continue;
      const err = Math.abs(y - h); maxErr = Math.max(maxErr, err); sumErr += err; n++;
      minY = Math.min(minY, y); maxY = Math.max(maxY, y); ys.push(+y.toFixed(3));
    }
    return { flowers: pts.length, n, maxErr: +maxErr.toFixed(4), meanErr: n ? +(sumErr / n).toFixed(4) : null, spreadY: +(maxY - minY).toFixed(3), sampleY: ys.slice(0, 4) };
  };
  // flores no anel (o mapa está sem flores próprias: todas são do campo). Altura = a que o shader lê do heightmap
  const relief = id => {
    const v = terr(), r = v?.flora, e = st.entity(id); if (!r) return null;
    const D = v.heightTex.image.data, R = v.res, hm = (x, z) => {
      const fx = Math.max(0, Math.min(R - 1.001, (x - v.minX) / v.step)), fz = Math.max(0, Math.min(R - 1.001, (z - v.minZ) / v.step)), i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * R + i;
      return ((D[k] * (1 - tx) + D[k + 1] * tx) * (1 - tz) + (D[k + R] * (1 - tx) + D[k + R + 1] * tx) * tz) / 255 * v.hRange + v.hOffset;
    };
    const pts = [], isIn = inside(e); let fora = 0, fixas = 0;
    for (const name of FLOWER) {
      const L = r.layers[A.LAYERS.indexOf(name)], O = L.off.array;
      for (let o = 0; o < L.hwm * 32 * 4; o += 4) {
        const x = O[o], z = O[o + 1];
        if (x > 1e6) continue;
        if (!isIn(x, z)) { fora++; continue; }
        if (O[o + 2] > -9000) fixas++;
        pts.push([x, hm(x, z), z]);
      }
    }
    return { ...measure(pts), fora, fixas, noRegistro: A.FIELD_REG.fields.has(id), malhas: bareOf(id).length };
  };
  // flores na malha própria: altura = origem do objeto + aOffset.z
  const reliefBare = id => {
    app.engine.scene.updateMatrixWorld(true);
    const pts = [], v = new T.Vector3();
    for (const m of bareOf(id)) { const O = m.geometry.attributes.aOffset.array, y0 = m.matrixWorld.elements[13]; for (let i = 0; i < m.geometry.instanceCount; i++) { v.set(O[i * 4], 0, O[i * 4 + 1]).applyMatrix4(m.matrixWorld); pts.push([v.x, y0 + O[i * 4 + 2], v.z]); } }
    return measure(pts);
  };
  const rect = (x, z, extra = {}) => ({ shape: 'rect', w: 8, d: 6, density: 2, palette: 'rosa', seed: 21, ...extra });
`;

export default async ({ page, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const ev = async (code, t = 240000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  await mainEval(page, F_HELPERS);

  // 0) terreno: vila pequena (há um terreno sem limite) + um morro pintado com o pincel "elevar" no terreno
  out.terrain = await ev(`
    const f = window.__f, st = f.app.store;
    await f.gen('village', { size: 'small', seed: 5 });
    await f.sleep(5000);
    const v = f.app.scenes.viewsOf('terrain')[0];
    const tool = f.app.terrain.tool;
    const cx = v.minX + v.size / 2, cz = v.minZ + v.size / 2;
    for (let i = 0; i < 60; i++) for (const k of v.applyBrush({ x: cx + 10, z: cz + 4, radius: 7, strength: 1, mode: 'raise' })) tool.dirty.add(k);
    tool.flush();
    await f.sleep(2500);
    await st.updateEntity(v.e.id, { 'grass.flowers': 0, 'grass.flowerPatches': [] }); // só as flores do campo no anel
    await f.sleep(1000);
    const h0 = v.surfaceHeightAt(cx + 10, cz + 4), h1 = v.surfaceHeightAt(cx + 2, cz + 4), h2 = v.surfaceHeightAt(cx + 18, cz + 4);
    return { cx, cz, heights: [h0, h1, h2].map(x => +Number(x).toFixed(3)) };
  `);

  // 1) criação num ponto em aclive (sobre o morro, na encosta)
  await ev(HELP + `
    window.__ffRel = { x: ${out.terrain.cx + 10}, z: ${out.terrain.cz + 4} };
    return null;`);
  out.create = await ev(HELP + `
    const { x, z } = window.__ffRel;
    const h = terr().surfaceHeightAt(x, z);
    const e = createEntity('prop', { name: 'Campo (relevo)', primitive: 'flowerfield', params: rect(), position: [x, h ?? 0, z], rotation: [0, 0, 0], collider: 'none', castShadow: false, receiveShadow: true, surface: 'grass', noCompanions: true });
    await st.createEntities([e]);
    const id = fields()[0]?.id;
    await waitField(id);
    window.__ffId = id;
    return relief(id);
  `);

  // 2) mover (+3 m em x) e girar (0,9 rad): as flores vão junto, no relevo do novo lugar, sem sobra no antigo
  out.moveRotate = await ev(HELP + `
    const id = window.__ffId; const e = st.entity(id);
    await st.updateEntity(id, { position: [e.position[0] + 3, e.position[1], e.position[2]] });
    await sleep(400); await waitField(id);
    const moved = relief(id);
    await st.updateEntity(id, { rotation: [0, 0.9, 0] });
    await sleep(400); await waitField(id);
    const rotated = relief(id);
    return { moved, rotated };
  `);

  // 3) recarregar a página (mesma mesa) e conferir o relevo do campo já salvo
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => { });
  await page.waitForSelector('.scene-canvas', { timeout: 90000 }).catch(async () => {
    await page.goto(base + '/?room=' + roomId, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.join-form', { timeout: 15000 });
    await page.fill('.join-form input[type=text]', 'Mestre QA');
    await page.check('.join-form input[type=checkbox]');
    await page.fill('.join-form input[type=password]:visible', 'gm123');
    await page.click('.join-form button[type=submit]');
    await page.waitForSelector('.scene-canvas', { timeout: 90000 });
  });
  await page.waitForTimeout(3000);
  out.reload = await ev(HELP + `
    await sleep(3000);
    const fs = fields(); const id = fs[0]?.id;
    if (!id) return { fields: 0 };
    await waitField(id); await sleep(1500); await settle();
    return { fields: fs.length, rel: relief(id), terrainRelief: !!terr() };
  `, 240000);

  // 4) caminho "campo montado antes do terreno": sem anel o campo tem malha própria; sem altura nenhuma (heightSource
  //    nulo) ela nasce plana e tem de se refazer sozinha quando o terreno responde (flushPendingFlowerFields, 1×/s); com o
  //    anel de volta, o campo passa para ele. A função do terreno abaixo é cópia da do mod (mods/flowerfield.js).
  out.pending = await ev(HELP + `
    const id = window.__ffId || fields()[0]?.id; const e = st.entity(id);
    const ring = terr().flora;
    A.FIELD_REG.detach(ring); A.FIELD_REG.remove(id); ring.removeField(id);
    FF.setFlowerHeightSource(null);
    await st.updateEntity(id, { position: [e.position[0] + 0.2, e.position[1], e.position[2]] });
    for (let i = 0; i < 300 && !bareOf(id).length; i++) await frames(3);
    await sleep(300);
    const flat = reliefBare(id);
    FF.setFlowerHeightSource((x, z) => { const v = app.scenes?.viewsOf?.('terrain')?.[0]; const y = v?.surfaceHeightAt ? v.surfaceHeightAt(x, z) : null; return Number.isFinite(y) ? y : null; });
    await sleep(2600);
    const healed = reliefBare(id);
    A.FIELD_REG.attach(ring);
    await sleep(2600); await settle();
    return { flat, healed, back: relief(id) };
  `);

  // 5) apagar o campo (limpeza)
  out.cleanup = await ev(HELP + `
    const ids = fields().map(x => x.id);
    if (ids.length) await st.deleteEntities?.(ids);
    await sleep(500);
    return { left: fields().length };
  `);

  // critérios
  const ok = r => r && r.n > 0 && r.maxErr <= 0.05;
  const noAnel = r => ok(r) && r.fora === 0 && r.fixas === 0 && r.noRegistro && r.malhas === 0; // fixas = flor com altura própria (não segue o chão)
  out.pass = {
    relevoTerreno: !!out.terrain && out.terrain.heights[0] - out.terrain.heights[1] > 0.2,
    criacao: noAnel(out.create), movido: noAnel(out.moveRotate.moved), girado: noAnel(out.moveRotate.rotated),
    recarregado: noAnel(out.reload.rel), campoAntesTerreno: out.pending.flat.n > 0 && out.pending.flat.spreadY < 0.05 && ok(out.pending.healed) && noAnel(out.pending.back),
  };
  out.pass.all = Object.values(out.pass).every(Boolean);
  return out;
};
