// V7 W3: campo de flores do mestre (primitiva 'flowerfield' + menu do chão + diálogo). Pass = todos os checks true.
// Cria rect / round / oval e um campo 60×60 (teto de 4000 flores) e confere: 36 vértices por flor, flores só
// dentro da forma, oval ≠ redondo, 1 desenho por campo (delta de renderer.info.render.calls), 0 programas novos,
// material compartilhado com vcol(0.9,0), sem sombra e sem colisor, diálogo do menu, persistência após recarregar,
// jogador não vê o item do menu e o servidor recusa a criação.
// node run.mjs http://localhost:3790 tests/w3_flores.mjs out/w3_flores
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));

// helpers injetados em cada chamada de página (texto fixo, sem interpolação)
const HELP = `
  const app = window.vtt, st = app.store, R = app.engine.renderer, cam = app.engine.camera;
  const T = await import('three');
  const { createEntity } = await import('/js/shared/entities.js');
  const { vcol } = await import('/js/build/kit3d.js');
  const { ffCount } = await import('/js/build/flowerField.js');
  const frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(() => r())); };
  const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  const sampleCalls = async () => { const v = []; R.info.autoReset = false; for (let i = 0; i < 5; i++) { R.info.reset(); await frames(2); v.push(R.info.render.calls / 2); } R.info.autoReset = true; return median(v); }; // soma os desenhos do render normal (composer), sem render direto
  const fields = () => Object.values(st.scene.entities).filter(e => e.primitive === 'flowerfield');
  // a view do prop é montada depois da compilação de shader (warmObject): espera as malhas e os programas assentarem
  const waitFor = async (pred, n = 400) => { for (let i = 0; i < n; i++) { if (pred()) return true; await frames(3); } return pred(); };
  // diagnóstico: meshes visíveis dentro do frustum (aproxima os desenhos) e histograma dos programas
  const visMeshes = () => { app.engine.scene.updateMatrixWorld(true); cam.updateMatrixWorld(true); const fr = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); let n = 0; app.engine.scene.traverse(o => { if (o.isMesh && o.visible && o.geometry) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const s = o.geometry.boundingSphere; const sc = Math.max(o.matrixWorld.getMaxScaleOnAxis(), 1e-6); if (fr.intersectsSphere(new T.Sphere(s.center.clone().applyMatrix4(o.matrixWorld), s.radius * sc))) n++; } }); return n; };
  const progHist = () => { const h = {}; for (const p of R.info.programs) { const k = (p.name || '?') + ' u' + (p.usedTimes ?? '?'); h[k] = (h[k] || 0) + 1; } return h; };
  const progKeys = () => R.info.programs.map(p => String(p.cacheKey || p.name || "?"));
  const settle = async () => { let last = -1, same = 0; for (let i = 0; i < 600 && same < 15; i++) { await frames(1); const p = R.info.programs.length; same = p === last ? same + 1 : 0; last = p; } return last; };
  const meshesOf = () => { const o = []; app.engine.scene.traverse(x => { if (x.isMesh && x.name === 'flowerField') o.push(x); }); return o; };
`;

export default async ({ page, browser, base, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const ev = async (code, t = 180000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};

  // 0) linha de base: sem campos na cena; ponto no chão à frente da câmera
  out.base = await ev(HELP + `
    await frames(3);
    await settle();
    await new Promise(r => setTimeout(r, 8000)); // janela ociosa sem campos: programas que surgem sozinhos entram aqui
    await settle();
    const calls = await sampleCalls(); // antes de contar programas: a 1ª passada direta compila os que faltam
    const before = { programs: R.info.programs.length, calls, fields: fields().length };
    const dir = cam.getWorldDirection(new T.Vector3());
    const t = dir.y < -0.05 ? Math.min(20, -cam.position.y / dir.y) : 18;
    const cx = cam.position.x + dir.x * t, cz = cam.position.z + dir.z * t;
    window.__ff = { cx, cz };
    return { ...before, cx: +cx.toFixed(2), cz: +cz.toFixed(2), hist: progHist(), vis: visMeshes(), keys: progKeys(), geoms: R.info.memory.geometries };
  `);

  // 1) criação: rect, round, oval e um campo grande para o teto
  out.create = await ev(HELP + `
    const { cx, cz } = window.__ff;
    const spec = [
      { shape: 'rect', w: 10, d: 6, density: 3, palette: 'rosa', seed: 11, dx: -14, dz: 0 },
      { shape: 'round', w: 8, d: 8, density: 3, palette: 'amarelo', seed: 12, dx: 0, dz: 0 },
      { shape: 'oval', w: 12, d: 5, density: 3, palette: 'azul', seed: 13, dx: 14, dz: 0 },
      { shape: 'rect', w: 60, d: 60, density: 3, palette: 'mix', seed: 14, dx: 0, dz: 60 },
    ];
    const list = spec.map(s => createEntity('prop', { name: 'Campo de flores (teste)', primitive: 'flowerfield', params: { shape: s.shape, w: s.w, d: s.d, density: s.density, palette: s.palette, seed: s.seed }, position: [cx + s.dx, 0, cz + s.dz], collider: 'none', castShadow: false, receiveShadow: true, surface: 'grass', noCompanions: true }));
    await st.createEntities(list);
    await waitFor(() => fields().every(e => meshesOf().some(m => m.userData.entityId === e.id)));
    await settle();
    return { got: fields().length, meshes: meshesOf().filter(m => m.userData.entityId).length, geoms: R.info.memory.geometries };
  `);
  out.create.pass = out.create.got === 4;

  // 2) medidas com os campos
  out.measure = await ev(HELP + `
    const { cx, cz } = window.__ff;
    await waitFor(() => fields().every(e => meshesOf().some(m => m.userData.entityId === e.id)));
    await settle();
    const callsWith = await sampleCalls();
    const progWith = R.info.programs.length;
    const ms = meshesOf();
    const vcolMat = vcol(0.9, 0);
    app.engine.scene.updateMatrixWorld(true); cam.updateMatrixWorld(true);
    const fr = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const rows = [];
    for (const e of fields()) {
      const m = ms.find(mm => mm.userData.entityId === e.id);
      if (!m) { rows.push({ id: e.id, missing: true }); continue; }
      const p = e.params, arr = m.geometry.attributes.position.array;
      const flowers = ffCount(p);
      const base = []; for (let i = 0; i < arr.length; i += 3) if (arr[i + 1] === 0) base.push([arr[i], arr[i + 2]]);
      const W = p.w, D = p.d, tol = 0.05;
      let inside = 0, maxX = 0, maxZ = 0, maxR = 0; const quad = [0, 0, 0, 0];
      for (const [x, z] of base) {
        maxX = Math.max(maxX, Math.abs(x)); maxZ = Math.max(maxZ, Math.abs(z)); maxR = Math.max(maxR, Math.hypot(x, z));
        const ok = p.shape === 'round' ? Math.hypot(x, z) <= W / 2 + tol
          : p.shape === 'oval' ? (x / (W / 2)) ** 2 + (z / (D / 2)) ** 2 <= (1 + tol / Math.min(W, D)) ** 2
          : Math.abs(x) <= W / 2 + tol && Math.abs(z) <= D / 2 + tol;
        if (ok) inside++;
        quad[(x >= 0 ? 1 : 0) + (z >= 0 ? 2 : 0)]++;
      }
      m.geometry.computeBoundingSphere();
      const bs = m.geometry.boundingSphere;
      const wp = new T.Vector3(); m.getWorldPosition(wp);
      const vis = fr.intersectsSphere(new T.Sphere(wp.clone().add(bs.center), bs.radius));
      rows.push({
        shape: p.shape, w: W, d: D, flowers, verts: m.geometry.attributes.position.count,
        vertsOk: m.geometry.attributes.position.count === 36 * flowers,
        baseN: base.length, insideShare: base.length ? +(inside / base.length).toFixed(4) : 0,
        maxX: +maxX.toFixed(2), maxZ: +maxZ.toFixed(2), maxR: +maxR.toFixed(2), quadrants: quad,
        vcolShared: m.material === vcolMat, castShadow: m.castShadow, inView: vis,
        colliders: m.parent ? m.parent.children.filter(c => c.name.startsWith('COL_')).length : 0,
      });
    }
    const byShape = s => rows.find(r => r.shape === s && r.w !== 60);
    const rect = byShape('rect'), round = byShape('round'), oval = byShape('oval');
    const big = rows.find(r => r.w === 60);
    const shapeOk = {
      rect: !!rect && rect.insideShare === 1 && rect.maxX > 4 && rect.maxZ > 2.5 && rect.quadrants.every(q => q > 0.15 * rect.baseN),
      round: !!round && round.insideShare === 1 && round.maxR > 3.4 && round.maxZ > 3.4,
      oval: !!oval && oval.insideShare === 1 && oval.maxX > 5.4 && oval.maxZ <= 2.55 && oval.maxZ > 2.0,
    };
    const ovalNotRound = !!oval && !!round && oval.maxZ < round.maxZ - 0.8 && oval.maxX > round.maxX;
    const visCount = rows.filter(r => r.inView).length;
    return { callsWith, progWith, keys: progKeys(), hist: progHist(), vis: visMeshes(), rows, shapeOk, ovalNotRound, visCount, bigCapped: !!big && big.flowers === 4000 && big.verts === 144000 };
  `);
  {
    const sh = out.measure.shapeOk;
    out.measure.pass = out.measure.rows.length === 4 && out.measure.rows.every(r => !r.missing && r.vertsOk && r.vcolShared && r.castShadow === false && r.colliders === 0)
      && sh.rect && sh.round && sh.oval && out.measure.ovalNotRound && out.measure.bigCapped;
  }

  // 3) apagar os campos: linha de base de desenhos
  const removed = await ev(HELP + `
    await st.deleteEntities(fields().map(e => e.id));
    await waitFor(() => meshesOf().length === 0);
    await settle();
    return { calls: await sampleCalls(), fields: fields().length, meshes: meshesOf().length, vis: visMeshes(), hist: progHist(), keys: progKeys(), geoms: R.info.memory.geometries };
  `);
  // delta de desenhos = (com campos) - (sem campos): cada campo em vista soma exatamente 1 desenho
  out.draw = {
    visWith: out.measure.vis, visWithout: removed.vis, histWithout: removed.hist, histWith: out.measure.hist, geomsWithout: removed.geoms,
    callsWithout: removed.calls, callsWith: out.measure.callsWith, delta: out.measure.callsWith - removed.calls,
    inView: out.measure.visCount, programsNew: out.measure.progWith - out.base.programs, meshesAfterDelete: removed.meshes,
  };
  out.draw.newKeys = out.measure.keys.filter(k => !out.base.keys.includes(k)).map(k => k.slice(0, 220));
  out.draw.newKeysAfterDelete = removed.keys.filter(k => !out.base.keys.includes(k)).map(k => k.slice(0, 220));
  out.draw.pass = out.draw.delta === out.draw.inView && out.draw.programsNew === 0 && removed.meshes === 0;
  // recria os quatro campos (mesmos parâmetros) para a persistência
  await ev(HELP + `
    const { cx, cz } = window.__ff;
    const spec = [
      { shape: 'rect', w: 10, d: 6, density: 3, palette: 'rosa', seed: 11, dx: -14, dz: 0 },
      { shape: 'round', w: 8, d: 8, density: 3, palette: 'amarelo', seed: 12, dx: 0, dz: 0 },
      { shape: 'oval', w: 12, d: 5, density: 3, palette: 'azul', seed: 13, dx: 14, dz: 0 },
      { shape: 'rect', w: 60, d: 60, density: 3, palette: 'mix', seed: 14, dx: 0, dz: 60 },
    ];
    await st.createEntities(spec.map(s => createEntity('prop', { name: 'Campo de flores (teste)', primitive: 'flowerfield', params: { shape: s.shape, w: s.w, d: s.d, density: s.density, palette: s.palette, seed: s.seed }, position: [cx + s.dx, 0, cz + s.dz], collider: 'none', castShadow: false, receiveShadow: true, surface: 'grass', noCompanions: true })));
    await frames(4);
    return fields().length;
  `);

  // 4) diálogo do mestre: menu do chão → "Campo de flores aqui…" → redondo, largura 6
  out.dialog = await ev(HELP + `
    const { cx, cz } = window.__ff;
    const items = app.contextMenuProviders.flatMap(f => { try { return f({ entity: null, point: new T.Vector3(cx, 0, cz) }) || []; } catch (e) { return []; } });
    const item = items.find(i => i && i.label && i.label.startsWith('Campo de flores'));
    if (!item) return { menu: false, modal: false, made: 0 };
    item.action();
    await frames(4);
    const modal = document.querySelector('.modal');
    const sel = modal && modal.querySelector('select');
    const nums = modal ? [...modal.querySelectorAll('input[type=number]')] : [];
    if (!sel || nums.length < 3) return { menu: true, modal: false, made: 0 };
    sel.value = 'round'; nums[0].value = '6'; nums[0].dispatchEvent(new Event('input'));
    [...modal.querySelectorAll('button')].find(b => b.textContent.includes('Criar aqui')).click();
    await new Promise(r => setTimeout(r, 1200));
    const made = fields().filter(e => e.params.shape === 'round' && e.params.w === 6);
    return { menu: true, modal: true, made: made.length, pos: made[0] ? made[0].position.map(v => +v.toFixed(2)) : null, geoms: R.info.memory.geometries };
  `);
  out.dialog.pass = out.dialog.menu === true && out.dialog.modal === true && out.dialog.made === 1;

  // 4b) edição pelo painel de propriedades: formato e profundidade mudam; malha reconstruída, sem sobra
  out.edit = await ev(HELP + `
    const e0 = fields().find(x => x.params.shape === 'rect' && x.params.w === 10);
    const np = { ...e0.params, shape: 'oval', d: 4 };
    await st.updateEntity(e0.id, { params: np });
    const ok = await waitFor(() => { const ms = meshesOf().filter(m => m.userData.entityId === e0.id); return ms.length === 1 && ms[0].geometry.attributes.position.count === 36 * ffCount(np); });
    const ms = meshesOf().filter(m => m.userData.entityId === e0.id);
    const arr = ms[0] ? ms[0].geometry.attributes.position.array : [];
    let inside = 0, bases = 0;
    for (let i = 0; i < arr.length; i += 3) if (arr[i + 1] === 0) { bases++; const x = arr[i], z = arr[i + 2]; if ((x / 5) ** 2 + (z / 2) ** 2 <= 1.02 ** 2) inside++; }
    return { rebuilt: ok, meshesForId: ms.length, verts: arr.length / 3, expectVerts: 36 * ffCount(np), basesInsideOval: bases > 0 && inside === bases, bases, geoms: R.info.memory.geometries };
  `);
  out.edit.pass = out.edit.rebuilt === true && out.edit.meshesForId === 1 && out.edit.verts === out.edit.expectVerts && out.edit.basesInsideOval === true;

  // 5) persistência: estado antes, recarrega e entra de novo como mestre
  const beforeList = await ev(HELP + `return fields().map(e => JSON.stringify([e.params, e.position])).sort();`);
  await page.goto(base + '/?room=' + roomId, { waitUntil: 'domcontentloaded' });
  // com a sessão salva a mesa abre direto; sem ela, aparece o formulário de entrada
  await page.waitForSelector('.join-form, .scene-canvas', { timeout: 30000 });
  if (await page.$('.join-form')) {
    await page.fill('.join-form input[type=text]', 'Mestre QA');
    await page.check('.join-form input[type=checkbox]');
    await page.fill('.join-form input[type=password]:visible', 'gm123');
    await page.click('.join-form button[type=submit]');
  }
  await page.waitForSelector('.scene-canvas', { timeout: 60000 });
  await sleep(3000);
  const afterRes = await ev(HELP + `
    await waitFor(() => fields().every(e => meshesOf().some(m => m.userData.entityId === e.id)));
    return { list: fields().map(e => JSON.stringify([e.params, e.position])).sort(), meshes: meshesOf().filter(m => m.userData.entityId).length };
  `);
  out.persist = { n: beforeList.length, nAfter: afterRes.list.length, same: JSON.stringify(beforeList) === JSON.stringify(afterRes.list), meshes: afterRes.meshes };
  out.persist.pass = out.persist.n === 5 && out.persist.same && out.persist.meshes === 5;

  // 6) jogador: sem o item do menu e criação recusada pelo servidor
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  await sleep(1500);
  out.player = await mainEval(P.page, HELP + `
    await waitFor(() => fields().length === 5 && meshesOf().filter(m => m.userData.entityId).length === 5, 600);
    const syncFields = fields().length, syncMeshes = meshesOf().filter(m => m.userData.entityId).length;
    const items = app.contextMenuProviders.flatMap(f => { try { return f({ entity: null, point: new T.Vector3(0, 0, 0) }) || []; } catch (e) { return []; } });
    const hasItem = items.some(i => i && i.label && i.label.startsWith('Campo de flores'));
    let denied = false, err = '';
    try { await st.createEntity(createEntity('prop', { name: 'Campo (jogador)', primitive: 'flowerfield', params: { shape: 'rect', w: 5, d: 5, density: 3, palette: 'mix', seed: 9 }, position: [0, 0, 0], collider: 'none', castShadow: false })); }
    catch (e) { denied = true; err = String(e.message || e).slice(0, 120); }
    await frames(2);
    return { isGM: !!st.isGM, hasItem, denied, err, syncFields, syncMeshes };
  `, 120000).then(r => { if (!r.ok) throw new Error(r.e); return r.r; });
  out.player.pass = out.player.isGM === false && out.player.hasItem === false && out.player.denied === true && out.player.syncFields === 5 && out.player.syncMeshes === 5;
  await P.ctx.close();

  out.pageErrors = msgs.filter(m => /pageerror/.test(m)).slice(0, 5).map(m => m.slice(0, 200));
  out.pass = [out.create.pass, out.measure.pass, out.draw.pass, out.dialog.pass, out.edit.pass, out.persist.pass, out.player.pass].every(Boolean) && out.pageErrors.length === 0;
  return out;
};
