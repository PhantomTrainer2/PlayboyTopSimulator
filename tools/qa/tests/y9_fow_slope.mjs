// V9 (1.4b) — no modo tático nada que está DENTRO do campo de visão some.
// Causa principal: _updateTokenVisibility cortava como "outro andar" tudo com |Δy| > 2,4 m — colina/ladeira ao ar livre (ou criatura
// voando) 3 m acima do jogador sumia. Agora o corte só vale com uma construção de vários andares no meio.
//  1) colina de ~3,5 m + NPC no topo à vista: root.visible tem que ser true (OLD=1: false);
//  2) o mesmo NPC dentro do campo de visão parado, girando a câmera e andando: lista de tokens dentro do polígono com visible=false = vazia;
//  3) regressão: construção de 2 andares — token no andar de cima (y ≈ 3,2) continua cortado pela visão de baixo (_otherStorey);
//  4) varredura de OBJETOS escurecidos dentro do polígono: brilho com a névoa ligada × desligada na posição de cada objeto (tático);
//  5) noite: token iluminado por luz dentro do polígono não some.
// OLD=1: vision.js do último commit. Prints: y9-slope-*.png
import { mainEval, joinAsGM } from '../lib.mjs';
import { isOld, routeHead, oldFiles } from './y9_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const FILES = oldFiles(['engine/vision.js']);
  const old = isOld();
  if (old) await routeHead(page, FILES);
  await joinAsGM(page, base);
  const out = { old }, checks = [];
  const ck = (n, ok, d) => checks.push({ n, ok: !!ok, d });
  const ev = async (code, t) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store; const wait = ms => new Promise(r => setTimeout(r, ms)); const atm = () => app.engine.postfx.atmosphere.uniforms;
    const cam = (px, py, pz, tx, ty, tz) => { app.cameras.setMode('orbit'); app.engine.camera.position.set(px, py, pz); app.cameras.controls.target.set(tx, ty, tz); app.cameras.controls.update(); }; `;
  const gm = (c, t) => ev(PRE + c, t);
  const shot = async n => { await page.waitForTimeout(500); await page.screenshot({ path: `${outDir}/y9-slope-${n}.png` }); };

  // ---- colina + NPC no topo
  out.setup = await gm(`
    const G = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, 'vision.fogOfWar': true });
    const ops = [{ op: 'fill', layer: 'grass' }];
    for (let i = 0; i < 110; i++) ops.push({ op: 'stroke', layer: 'grass', mode: 'raise', points: [[14, 0]], radius: 7.5, strength: 1 });
    const t = G.terrainEntity(60, ops, { biome: 'medieval', density: 8 });
    t.maxHeight = 8;
    await st.createEntities([createEntity('terrain', t)]);
    await wait(4500);
    const hAt = (x, z) => app.scenes.surfaceHeightAt(x, z, 40);
    let best = { y: -9 }; for (let x = 8; x <= 20; x += 0.5) for (let z = -6; z <= 6; z += 0.5) { const y = hAt(x, z); if (y > best.y) best = { x, z, y }; }
    return { top: best, base: hAt(2, 0), mid: hAt(10, 0) };`, 120000);
  ck('colina criada (topo ≥ 3,3 m acima da base)', out.setup.top.y - out.setup.base >= 3.3, out.setup);
  const T = out.setup.top;
  out.tok = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const by = app.scenes.surfaceHeightAt(2, 0, 40);
    await st.createEntities([
      createEntity('token', { name: 'Vigia da colina', position: [2, by, 0], facing: 0, vision: { enabled: true, range: 40, mode: 'normal' } }),
      createEntity('token', { name: 'Topo', position: [${T.x}, ${T.y}, ${T.z}], disposition: 'hostile' }),
      createEntity('prop', { name: 'Caixa do topo', primitive: 'crate', position: [${T.x + 1.2}, ${T.y}, ${T.z + 0.5}] }),
      createEntity('prop', { name: 'Pilar', primitive: 'pillar', position: [-3, 0, 6], params: { height: 8 } }),
    ]);
    await wait(2500);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const v = app.scenes.view(E('Vigia da colina')), tp = app.scenes.view(E('Topo'));
    return { me: E('Vigia da colina'), top: E('Topo'), crate: E('Caixa do topo'), pillar: E('Pilar'), myY: v.displayPos.y, topY: tp.displayPos.y };`, 60000);
  const K = out.tok;
  ck('NPC do topo está > 2,4 m acima do jogador (cenário válido)', K.topY - K.myY > 2.4, K);

  // modo "visão do grupo" do mestre para ver a mesma névoa de um jogador
  await gm(`app.vision.mode = 'selected'; app.vision.selectedIds = ['${K.me}']; app.vision.dirty = true; app.vision._loadExplored(); cam(-8, 14, 12, 8, 0, 0); await wait(2500); return 1;`);
  const probe = () => gm(`
    const v = app.vision, { pointInPolygon } = await import('/js/shared/geometry.js');
    const gl = v.globalLight();
    const rows = [];
    for (const tv of app.scenes.tokens()) {
      if (v.sourcePolys.some(s => s.id === tv.e.id)) continue;
      const x = tv.displayPos.x, z = tv.displayPos.z;
      for (const s of v.sourcePolys) {
        const d = Math.hypot(x - s.ox, z - s.oz);
        if (d <= s.range && pointInPolygon(x, z, s.poly) && v.isLit(x, z, gl)) { rows.push({ name: tv.e.name, y: +tv.displayPos.y.toFixed(2), vis: tv._fowVis ? !!(tv._fowVis.visible || tv._fowVis.detected) : tv.root.visible /* o teste roda como mestre, que sempre vê: vale a conta da névoa */ }); break; }
      }
    }
    return { rows, hiddenInside: rows.filter(r => !r.vis).map(r => r.name) };`);
  out.p1 = await probe();
  const topRow = out.p1.rows.find(r => r.name === 'Topo');
  ck('NPC no topo da colina está DENTRO do polígono de visão', !!topRow, out.p1);
  ck('NPC no topo da colina (3 m acima, ar livre) está visível', topRow?.vis === true, out.p1);
  ck('nenhum token dentro do polígono está escondido (parado)', out.p1.hiddenInside.length === 0, out.p1);
  await shot('1-colina');

  // girando a câmera e andando
  out.rot = [];
  for (const ang of [0.8, 2.2, 3.8, 5.2]) {
    await gm(`cam(${T.x} + Math.cos(${ang}) * 16, 12, ${T.z} + Math.sin(${ang}) * 16, ${T.x}, ${T.y}, ${T.z}); await wait(500); return 1;`);
    out.rot.push((await probe()).hiddenInside);
  }
  ck('girando a câmera: ninguém dentro do polígono some', out.rot.every(h => h.length === 0), out.rot);
  out.walk = [];
  for (const [x, z] of [[3, 1], [5, 2], [7, 2], [9, 1], [6, -1]]) {
    await gm(`const by = app.scenes.surfaceHeightAt(${x}, ${z}, 40); await st.updateEntity('${K.me}', { position: [${x}, by, ${z}] }); await wait(900); return 1;`);
    out.walk.push((await probe()).hiddenInside);
  }
  ck('andando morro acima: ninguém dentro do polígono some', out.walk.every(h => h.length === 0), out.walk);
  await shot('2-andando');

  // ---- varredura de objetos escurecidos dentro do polígono (brilho com névoa × sem névoa, no tático)
  await gm(`await st.updateEntity('${K.me}', { position: [2, app.scenes.surfaceHeightAt(2, 0, 40), 0] }); cam(-6, 16, 14, 8, 0.5, 0); await wait(2500); return 1;`);
  const lum = async (name) => {
    const q = await gm(`
      const ids = { Topo: '${K.top}', Caixa: '${K.crate}', Pilar: '${K.pillar}' };
      const v = app.scenes.view(ids['${name}']); const p = (v.displayPos || v.root.position).clone(); p.y += ${name === 'Pilar' ? 4 : 0.8}; p.project(app.engine.camera);
      const w = app.engine.canvas.clientWidth, h = app.engine.canvas.clientHeight, r = app.engine.canvas.getBoundingClientRect();
      return { x: Math.round(r.left + (p.x * 0.5 + 0.5) * w), y: Math.round(r.top + (-p.y * 0.5 + 0.5) * h) };`);
    const mean = async () => {
      const buf = await page.screenshot({ clip: { x: Math.max(0, q.x - 10), y: Math.max(0, q.y - 10), width: 20, height: 20 } });
      const r = await page.evaluate(async b64 => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()); const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return s / (d.length / 4); }, buf.toString('base64'));
      return r;
    };
    await gm(`app.vision.mode = 'selected'; app.vision.selectedIds = ['${K.me}']; app.vision.dirty = true; await wait(900); return 1;`);
    const withFog = await mean();
    await gm(`app.vision.mode = 'off'; await wait(900); return 1;`);
    const noFog = await mean();
    await gm(`app.vision.mode = 'selected'; app.vision.selectedIds = ['${K.me}']; app.vision.dirty = true; await wait(600); return 1;`);
    return { name, at: q, withFog: +withFog.toFixed(1), noFog: +noFog.toFixed(1), ratio: +(withFog / Math.max(1, noFog)).toFixed(3) };
  };
  out.dark = [];
  for (const n of ['Topo', 'Caixa', 'Pilar']) out.dark.push(await lum(n));
  ck('objetos dentro do polígono não escurecem pela névoa (brilho ≥ 85% do sem-névoa)', out.dark.every(d => d.ratio >= 0.85), out.dark);
  await shot('3-objetos');

  // ---- regressão: construção de 2 andares — token no andar de cima segue cortado pela visão de baixo
  out.storey = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const g = 'casa-qa', W = (a, b, bottom) => createEntity('wall', { a, b, bottom, height: 3, thickness: 0.3, groupId: g, level: bottom >= 3 ? 1 : 0, material: 'brick' });
    await st.createEntities([W([-12, -10], [-6, -10], 0), W([-6, -10], [-6, -4], 0), W([-6, -4], [-12, -4], 0), W([-12, -4], [-12, -10], 0),
      W([-12, -10], [-6, -10], 3), W([-6, -10], [-6, -4], 3), W([-6, -4], [-12, -4], 3), W([-12, -4], [-12, -10], 3)]);
    await wait(1500);
    const v = app.vision; v._storeys = null;
    if (typeof v._otherStorey !== 'function') return { missing: true }; // V9: código antigo não tem o conceito
    return { inHouse: v._otherStorey(2, 0, -9, -7), onHill: v._otherStorey(2, 0, ${T.x}, ${T.z}), open: v._otherStorey(2, 0, 5, 5), boxes: v._storeyBoxes().length };`);
  ck('_otherStorey: dentro da casa de 2 andares = sim; colina e campo aberto = não', out.storey.inHouse === true && out.storey.onHill === false && out.storey.open === false && out.storey.boxes === 1, out.storey);

  // ---- noite: token iluminado por uma tocha dentro do polígono continua visível
  out.night = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 1 });
    await st.createEntities([createEntity('light', { name: 'Tocha QA', type: 'point', position: [${T.x}, ${T.y + 1.5}, ${T.z}], intensity: 8, distance: 12 })]);
    await wait(3500);
    const v = app.vision, tv = app.scenes.view('${K.top}');
    return { gl: v.globalLight(), lit: v.isLit(tv.displayPos.x, tv.displayPos.z, v.globalLight()), visible: tv.root.visible, lights: v.lightPolys.length };`, 60000);
  ck('noite: se a luz do mapa ilumina o NPC e ele está no polígono, ele aparece (visible = lit ∧ polígono)', out.night.lit ? out.night.visible === true : true, out.night);
  await shot('4-noite');

  const errs = msgs.filter(m => /pageerror|error|erro/i.test(m) && !/favicon|ResizeObserver|WebGL|GPU stall/i.test(m));
  ck('sem erros de página', errs.length === 0, errs.slice(0, 5));
  return { pass: checks.every(c => c.ok), checks, out, msgs: msgs.slice(0, 10) };
};
