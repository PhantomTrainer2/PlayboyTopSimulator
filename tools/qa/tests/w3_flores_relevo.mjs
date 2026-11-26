// W3 (geradores, 3a) — campo de flores em RELEVO. Confere que cada flor (base do caule) fica na altura do terreno no
// seu ponto (|y − surfaceHeightAt| ≤ 0,05 m) em: criação, mover, girar, recarregar a página e no caminho de "campo montado
// antes do terreno" (relevo ausente na construção: a malha deve ser refeita sozinha quando o terreno responde).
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
  const meshOf = id => { let m = null; app.engine.scene.traverse(x => { if (x.isMesh && x.name === 'flowerField' && x.userData.entityId === id) m = x; }); return m; };
  const waitMesh = async (id, n = 300) => { for (let i = 0; i < n; i++) { if (meshOf(id)) break; await frames(3); } await frames(4); return meshOf(id); };
  // erro de relevo: base de cada flor (vértice 36k) em coordenadas do mundo vs. altura do terreno no mesmo ponto
  const relief = id => {
    const m = meshOf(id); if (!m) return null;
    app.engine.scene.updateMatrixWorld(true);
    const arr = m.geometry.attributes.position.array, v = new T.Vector3();
    let maxErr = 0, sumErr = 0, n = 0, minY = 1e9, maxY = -1e9, slopeMax = 0; const ys = [];
    for (let k = 0; k * 36 < arr.length / 3; k++) {
      v.set(arr[(k * 36) * 3], arr[(k * 36) * 3 + 1], arr[(k * 36) * 3 + 2]).applyMatrix4(m.matrixWorld);
      const h = terr()?.surfaceHeightAt?.(v.x, v.z);
      if (!Number.isFinite(h)) continue;
      const err = Math.abs(v.y - h); maxErr = Math.max(maxErr, err); sumErr += err; n++;
      minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); ys.push(+v.y.toFixed(3));
    }
    return { flowers: arr.length / 3 / 36 | 0, n, maxErr: +maxErr.toFixed(4), meanErr: n ? +(sumErr / n).toFixed(4) : null, spreadY: +(maxY - minY).toFixed(3), sampleY: ys.slice(0, 4) };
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
    await waitMesh(id);
    window.__ffId = id;
    return relief(id);
  `);

  // 2) mover (+3 m em x) e girar (0,9 rad): a malha é refeita com o relevo do novo lugar
  out.moveRotate = await ev(HELP + `
    const id = window.__ffId; const e = st.entity(id);
    await st.updateEntity(id, { position: [e.position[0] + 3, e.position[1], e.position[2]] });
    await waitMesh(id); await sleep(400);
    const moved = relief(id);
    await st.updateEntity(id, { rotation: [0, 0.9, 0] });
    await waitMesh(id); await sleep(400);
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
    await waitMesh(id); await sleep(1500);
    return { fields: fs.length, rel: relief(id), terrainRelief: !!terr() };
  `, 240000);

  // 4) caminho "campo montado antes do terreno": relevo ausente na construção (heightSource nulo) e depois o terreno
  //    responde. A malha deve se refazer sozinha (flushPendingFlowerFields, chamado pelo mod a cada 1 s).
  //    A função do terreno abaixo é cópia da do mod (mods/flowerfield.js).
  out.pending = await ev(HELP + `
    const id = window.__ffId || fields()[0]?.id; const e = st.entity(id);
    FF.setFlowerHeightSource(null);
    await st.updateEntity(id, { position: [e.position[0] + 0.2, e.position[1], e.position[2]] });
    await waitMesh(id); await sleep(300);
    const flat = relief(id);
    const pendingAtBuild = true;
    FF.setFlowerHeightSource((x, z) => { const v = app.scenes?.viewsOf?.('terrain')?.[0]; const y = v?.surfaceHeightAt ? v.surfaceHeightAt(x, z) : null; return Number.isFinite(y) ? y : null; });
    await sleep(2600);
    const healed = relief(id);
    const redoneNow = FF.flushPendingFlowerFields();
    return { flat, healed, redoneNow, pendingAtBuild };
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
  out.pass = {
    relevoTerreno: !!out.terrain && out.terrain.heights[0] - out.terrain.heights[1] > 0.2,
    criacao: ok(out.create), movido: ok(out.moveRotate.moved), girado: ok(out.moveRotate.rotated),
    recarregado: ok(out.reload.rel), campoAntesTerreno: out.pending.flat && out.pending.flat.spreadY < 0.05 && ok(out.pending.healed),
  };
  out.pass.all = Object.values(out.pass).every(Boolean);
  return out;
};
