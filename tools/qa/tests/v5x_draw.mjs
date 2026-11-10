// V5 pacote X (pedido 7) — prancheta "✏️ Desenhar mapa" com o MOUSE de verdade (mestre) + jogadora.
// Desenha: estrada em curva, rio cruzando, lago, praça, 3 zonas de casa (uma como polígono clique a clique), 1 loja
// (restaurante), 1 floresta (laço à mão) e uma construção de 3 cômodos; pontos e relevo. Desfazer/refazer, salvar,
// prévia, gerar numa cena nova e conferir por código: estrada pintada seguindo o traço (amostras no terreno), rio e lago
// onde foram desenhados (waterInfo), construções dentro das zonas, cômodos → paredes + portas entre vizinhos + mobília,
// relevo. Prints da prancheta e do resultado de cima. Recarrega a página e abre o desenho salvo (igual). Jogadora:
// servidor recusa salvar/listar desenho e a prancheta não abre. Saídas em out/…/x_*.png
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const ok = (k, v, info) => { out.steps[k] = v ? true : (info ?? false); return v; };
  const roomId = await joinAsGM(page, base);
  out.roomId = roomId;
  // ---- abre a aba 🏗️ Construir e clica em "✏️ Desenhar mapa"
  await page.evaluate(() => { const b = [...document.querySelectorAll('.sidebar button')].find(x => x.title === 'Construir' || /Construir/.test(x.textContent)); b?.click(); });
  await page.waitForSelector('[data-act=mapdraw-open]', { timeout: 15000 });
  await page.click('[data-act=mapdraw-open]');
  await page.waitForSelector('.md-overlay canvas', { timeout: 20000 });
  await page.waitForTimeout(600);
  ok('abriu', await page.evaluate(() => !!document.querySelector('.md-overlay')));
  out.paused = (await mainEval(page, 'return window.vtt.engine.paused')).r;
  // terreno 120 m, estilo medieval
  await page.fill('[data-top=size]', '120'); await page.press('[data-top=size]', 'Tab');
  await page.selectOption('[data-top=style]', 'medieval');
  await page.click('.md-top button[title="Ajustar a vista ao mapa"]');
  await page.waitForTimeout(200);
  // transformação mundo → tela (calculada uma vez; a vista não muda durante o desenho)
  const V = (await mainEval(page, `const s = window.vtt.mapDraw.api().state(); const r = document.querySelector('.md-wrap canvas').getBoundingClientRect(); return { ...s.view, left: r.left, top: r.top, w: r.width, h: r.height };`)).r;
  const P = (x, z) => ({ x: V.left + (x - V.cx) * V.k + V.w / 2, y: V.top + (z - V.cz) * V.k + V.h / 2 });
  out.view = V;
  const m = page.mouse;
  const stroke = async (pts, steps = 3) => { const a = P(...pts[0]); await m.move(a.x, a.y); await m.down(); for (const p of pts.slice(1)) { const c = P(...p); await m.move(c.x, c.y, { steps }); } await m.up(); await page.waitForTimeout(80); };
  const drag = async (a, b) => { const p = P(...a), q = P(...b); await m.move(p.x, p.y); await m.down(); await m.move((p.x + q.x) / 2, (p.y + q.y) / 2, { steps: 4 }); await m.move(q.x, q.y, { steps: 4 }); await m.up(); await page.waitForTimeout(80); };
  const click = async (a) => { const p = P(...a); await m.click(p.x, p.y); await page.waitForTimeout(60); };
  const tool = async id => { await page.click(`[data-tool=${id}]`); await page.waitForTimeout(60); };
  const opt = async (k, v) => { await page.selectOption(`[data-opt=${k}]`, v); await page.waitForTimeout(40); };
  const num = async (k, v) => { await page.fill(`[data-opt=${k}]`, String(v)); await page.press(`[data-opt=${k}]`, 'Tab'); await page.waitForTimeout(40); };
  // ---- estrada em curva (terra, 4 m)
  await tool('road'); await opt('roadKind', 'dirt'); await num('roadWidth', 4);
  const curve = []; for (let k = 0; k <= 22; k++) { const x = -56 + k * (112 / 22); curve.push([x, Math.sin(x / 18) * 14]); }
  await stroke(curve);
  // ---- rio (traço vertical ondulado, 7 m) cruzando a estrada
  await tool('water'); await opt('water', 'river'); await num('riverWidth', 7);
  const river = []; for (let k = 0; k <= 20; k++) { const z = -57 + k * (114 / 20); river.push([28 + Math.sin(z / 15) * 6, z]); }
  await stroke(river);
  // ---- lago (arrastar a caixa)
  await opt('water', 'lake');
  await drag([-44, -44], [-26, -32]);
  // ---- praça (retângulo)
  await tool('zone'); await opt('zoneShape', 'rect'); await opt('zoneType', 'plaza');
  await drag([-10, 12], [10, 28]);
  // ---- 3 zonas de casa (2 retângulos + 1 polígono clique a clique)
  await opt('zoneType', 'house');
  await drag([-56, 14], [-34, 34]);
  await drag([-22, -34], [-4, -14]);
  await opt('zoneShape', 'poly');
  await click([0, -34]); await click([18, -36]); await click([20, -16]);
  { const p = P(2, -12); await m.dblclick(p.x, p.y); await page.waitForTimeout(80); }
  // ---- 1 loja: restaurante (retângulo)
  await opt('zoneShape', 'rect'); await opt('zoneType', 'shop'); await opt('est', 'restaurant');
  await drag([-30, 8], [-12, 26]);
  // ---- floresta (laço à mão)
  await opt('zoneShape', 'lasso'); await opt('zoneType', 'forest');
  await stroke([[38, -55], [48, -57], [58, -55], [58, -30], [57, -8], [46, -4], [40, -12], [38, -30], [38.5, -54]], 4);
  // ---- construção desenhando 3 cômodos (sala, cozinha e quarto encostados)
  await tool('room');
  await opt('roomType', 'living'); await drag([41.25, 20.25], [48.75, 26.25]);
  await opt('roomType', 'kitchen'); await drag([48.75, 20.25], [53.25, 26.25]);
  await opt('roomType', 'bedroom'); await drag([41.25, 26.25], [53.25, 30.75]);
  // ---- pontos e relevo
  await tool('point'); await opt('pointType', 'campfire'); await click([-14, 40]);
  await opt('pointType', 'monster'); await opt('monster', 'goblin'); await drag([50, -20], [50, -15]);
  await opt('pointType', 'chest'); await click([52, -24]);
  await tool('relief'); await opt('reliefMode', 'raise'); await num('reliefRadius', 8); await num('reliefHeight', 2);
  await click([-45, 48]);
  const st1 = (await mainEval(page, `const d = window.vtt.mapDraw.api().state().d; return { roads: d.roads.length, waters: d.waters.map(w => w.kind), zones: d.zones.map(z => z.type), buildings: d.buildings.length, rooms: d.buildings[0]?.rooms.map(r => r.type), points: d.points.map(p => p.type), relief: d.relief.length, roadPts: d.roads[0]?.pts.length, zone3: d.zones[3]?.pts.length };`)).r;
  out.drawn = st1;
  ok('desenho', st1.roads === 1 && st1.waters.join() === 'river,lake' && st1.zones.join() === 'plaza,house,house,house,shop,forest' && st1.buildings === 1 && st1.rooms?.join() === 'living,kitchen,bedroom' && st1.points.length === 3 && st1.relief === 1, st1);
  // ---- desfazer / refazer (Ctrl+Z tira o relevo, Ctrl+Y devolve)
  await page.keyboard.press('Control+z');
  const u1 = (await mainEval(page, 'return window.vtt.mapDraw.api().state().d.relief.length')).r;
  await page.keyboard.press('Control+y');
  const u2 = (await mainEval(page, 'return window.vtt.mapDraw.api().state().d.relief.length')).r;
  ok('desfazer', u1 === 0 && u2 === 1, { u1, u2 });
  await page.screenshot({ path: `${outDir}/x_board.png` });
  // ---- salvar na mesa
  await page.fill('[data-top=name]', 'Vila desenhada QA'); await page.press('[data-top=name]', 'Tab');
  await page.click('[data-act=save]'); await page.waitForTimeout(500);
  const saved = (await mainEval(page, `const s = window.vtt.mapDraw.api().state(); const l = await window.vtt.socket.request('mapdraw.list', {}); return { id: s.d.id, list: l.list.map(x => x.name), json: JSON.stringify(s.d) };`)).r;
  ok('salvou', !!saved.id && saved.list.includes('Vila desenhada QA'), saved.list);
  // ---- prévia
  await page.click('[data-act=preview]'); await page.waitForTimeout(800);
  const prev = (await mainEval(page, 'return window.vtt.mapDraw.api().state().report')).r;
  ok('previa', !!prev?.entities, prev && { entities: prev.entities, zones: prev.zones });
  await page.screenshot({ path: `${outDir}/x_board_preview.png` });
  // ---- desempenho do gerador (dados) × vila média, no navegador
  out.perf = (await mainEval(page, `
    const X = await import('/js/build/fromDrawing.js'), G = await import('/js/engine/generators.js');
    const d = window.vtt.mapDraw.api().state().d; const a = [], b = [];
    for (let i = 0; i < 5; i++) { let t = performance.now(); X.generateFromDrawing(d); a.push(performance.now() - t); t = performance.now(); G.generateMap('village', { size: 'medium', seed: i + 3 }); b.push(performance.now() - t); }
    const med = v => Math.round(v.sort((p, q) => p - q)[2]);
    return { desenhoMs: med(a), vilaMediaMs: med(b) };`)).r;
  // ---- gerar numa cena nova
  await page.selectOption('[data-opt=dest]', 'new');
  const t0 = Date.now();
  await page.click('[data-act=generate]');
  await page.waitForFunction(() => !document.querySelector('.md-overlay'), undefined, { timeout: 60000 });
  const gen = (await mainEval(page, `
    const app = window.vtt; for (let i = 0; i < 600 && !app.mapDraw.lastGenerated; i++) await new Promise(r => setTimeout(r, 100));
    const lg = app.mapDraw.lastGenerated; if (!lg) return null;
    for (let i = 0; i < 300 && app.scenes.views.size < lg.ids.length * 0.9; i++) await new Promise(r => setTimeout(r, 100));
    return { ids: lg.ids.length, views: app.scenes.views.size, ms: lg.ms, sceneId: lg.sceneId, viewing: app.store.viewSceneId, paused: app.engine.paused };`, 120000)).r;
  out.gen = { ...gen, totalMs: Date.now() - t0 };
  ok('gerou', gen && gen.ids > 100 && gen.viewing === gen.sceneId && gen.paused === false, gen);
  // ---- conferência por código
  const chk = (await mainEval(page, `
    const app = window.vtt, st = app.store, d = app.mapDraw.current, rep = app.mapDraw.lastGenerated.report;
    const D = await import('/js/build/drawingData.js'), W = await import('/js/engine/water.js');
    const ents = Object.values(st.scene.entities);
    const tv = app.scenes.viewsOf('terrain')[0];
    const LAY = ['grass', 'dirt', 'stone', 'sand'];
    const splat = (x, z) => { const i = Math.round((x - tv.minX) / tv.step), j = Math.round((z - tv.minZ) / tv.step), p = (j * tv.res + i) * 4; return LAY.map((_, k) => tv.splat[p + k]); };
    const along = (pts, step) => { const out = []; for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i]; const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step)); for (let k = 0; k < n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n, (bx - ax) / L, (bz - az) / L]); } return out; };
    // estrada: amostras no traço desenhado são terra; a 12 m para o lado, grama (fora de rio/zonas)
    const road = d.roads[0]; const rs = along(road.pts, 4);
    const onRoad = rs.filter(([x, z]) => { const s = splat(x, z); return s[1] > s[0]; }).length;
    const off = rs.map(([x, z, tx, tz]) => [x - tz * 12, z + tx * 12]).filter(([x, z]) => Math.abs(x) < 55 && Math.abs(z) < 55 && !d.zones.some(q => D.pointInPoly(x, z, q.pts)) && D.polyDist([x, z], d.waters[0].pts) > 9);
    const offGrass = off.filter(([x, z]) => { const s = splat(x, z); return s[0] > s[1]; }).length;
    // rio e lago: water entities nos pontos desenhados
    const waters = ents.filter(e => e.kind === 'water');
    const inWater = (x, z) => waters.some(w => W.waterInfo(w, x, z));
    const rv = along(d.waters[0].pts, 5).filter(([x, z]) => Math.abs(z) < 56);
    const riverIn = rv.filter(([x, z]) => inWater(x, z)).length;
    const riverOut = rv.filter(([x, z]) => inWater(x + d.waters[0].width / 2 + 3, z)).length;
    const lk = d.waters[1]; const lakeIn = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].filter(([u, v]) => inWater(lk.cx + u * lk.rx, lk.cz + v * lk.rz)).length;
    const lakeOut = [[1.4, 0], [-1.4, 0], [0, 1.5], [0, -1.5]].filter(([u, v]) => inWater(lk.cx + u * lk.rx, lk.cz + v * lk.rz)).length;
    const bridges = ents.filter(e => e.primitive === 'water:bridge').length;
    // construções nas zonas (centro das paredes do grupo dentro do polígono desenhado)
    const box = gid => { const b = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; for (const e of ents) if (e.groupId === gid && e.kind === 'wall') for (const p of [e.a, e.b]) { b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]); b.z0 = Math.min(b.z0, p[1]); b.z1 = Math.max(b.z1, p[1]); } return b; };
    const zones = rep.zones.map(z => { const poly = d.zones.find(q => q.id === z.id).pts; const inside = z.groups.filter(g => { const b = box(g); return D.pointInPoly((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, poly); }).length; return { type: z.type, placed: z.placed, wanted: z.wanted, groups: z.groups.length, inside }; });
    const plaza = ents.filter(e => e.primitive === 'pack:well' && D.pointInPoly(e.position[0], e.position[2], d.zones[0].pts)).length;
    const forestPoly = d.zones.find(q => q.type === 'forest').pts;
    const forestTrees = ents.filter(e => e.primitive === 'tree' && D.pointInPoly(e.position[0], e.position[2], forestPoly)).length;
    // cômodos → paredes, portas entre vizinhos, mobília em cada cômodo
    const b = rep.buildings[0]; const g = ents.filter(e => e.groupId === b.groupId); const rooms = d.buildings[0].rooms;
    const inR = (p, r, m = 0) => p[0] > r.x0 + m && p[0] < r.x1 - m && p[2] > r.z0 + m && p[2] < r.z1 - m;
    const furn = rooms.map(r => g.filter(e => e.kind === 'prop' && String(e.primitive).startsWith('pack:') && inR(e.position, r, 0.05)).length);
    const doors = g.filter(e => e.kind === 'door');
    const mid = e => [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
    const onEdge = (p, r1, r2) => { const e = 0.05; if (Math.abs(r1.x1 - r2.x0) < e || Math.abs(r2.x1 - r1.x0) < e) { const x = Math.abs(r1.x1 - r2.x0) < e ? r1.x1 : r1.x0; return Math.abs(p[0] - x) < e && p[1] > Math.max(r1.z0, r2.z0) && p[1] < Math.min(r1.z1, r2.z1); } if (Math.abs(r1.z1 - r2.z0) < e || Math.abs(r2.z1 - r1.z0) < e) { const z = Math.abs(r1.z1 - r2.z0) < e ? r1.z1 : r1.z0; return Math.abs(p[1] - z) < e && p[0] > Math.max(r1.x0, r2.x0) && p[0] < Math.min(r1.x1, r2.x1); } return false; };
    const pairs = [[0, 1], [0, 2], [1, 2]].filter(([i, j]) => doors.some(dd => onEdge(mid(dd), rooms[i], rooms[j])));
    const walls = g.filter(e => e.kind === 'wall').length, floors = g.filter(e => e.primitive === 'floor').length, roofs = g.filter(e => e.roof).length, lights = g.filter(e => e.kind === 'light').length;
    const entrance = doors.find(dd => /entrada/i.test(dd.name || ''));
    // relevo: altura no centro do morro
    const hill = tv.surfaceHeightAt?.(-45, 48) ?? null, flat = tv.surfaceHeightAt?.(-20, 45) ?? null;
    // pontos
    const fire = ents.find(e => e.primitive === 'pack:campfire' && Math.hypot(e.position[0] + 14, e.position[2] - 40) < 0.5);
    const gob = ents.find(e => e.kind === 'token' && e.monster?.id === 'goblin' && Math.hypot(e.position[0] - 50, e.position[2] + 20) < 0.5);
    return { road: { samples: rs.length, onRoad, off: off.length, offGrass }, river: { samples: rv.length, riverIn, riverOut }, lake: { lakeIn, lakeOut }, bridges, zones, plaza, forestTrees,
      rooms: { walls, floors, roofs, lights, doors: doors.length, pairs: pairs.length, entrance: !!entrance, furn, rect: b.rectangular }, hill, flat, fire: !!fire, goblin: !!gob, gobFacing: gob?.facing, entities: ents.length, npcs: ents.filter(e => e.kind === 'token' && e.npc).length, report: { auto: rep.auto, warnings: rep.warnings } };`, 60000)).r;
  out.check = chk;
  ok('estrada_segue', chk.road.onRoad >= chk.road.samples * 0.9 && chk.road.offGrass >= chk.road.off * 0.8, chk.road);
  ok('rio_segue', chk.river.riverIn >= chk.river.samples * 0.9 && chk.river.riverOut <= 1, chk.river);
  ok('lago_segue', chk.lake.lakeIn === 5 && chk.lake.lakeOut === 0, chk.lake);
  ok('ponte', chk.bridges >= 1, chk.bridges);
  ok('zonas', chk.zones.filter(z => z.type === 'house').length === 3 && chk.zones.every(z => z.placed > 0) && chk.zones.filter(z => z.type === 'house' || z.type === 'shop').every(z => z.inside === z.groups && z.groups === z.placed), chk.zones);
  ok('praca_floresta', chk.plaza >= 1 && chk.forestTrees >= 15, { plaza: chk.plaza, forest: chk.forestTrees });
  ok('comodos', chk.rooms.pairs >= 2 && chk.rooms.entrance && chk.rooms.furn.every(n => n > 0) && chk.rooms.floors === 3 && chk.rooms.roofs >= 1 && chk.rooms.walls >= 4, chk.rooms);
  ok('relevo', chk.hill != null && chk.hill > 1.2 && Math.abs(chk.flat) < 0.3, { hill: chk.hill, flat: chk.flat });
  ok('pontos', chk.fire && chk.goblin, { fire: chk.fire, goblin: chk.goblin });
  // ---- vista de cima do resultado (com telhados) e a construção desenhada sem telhado
  await mainEval(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 150, 0.01); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update();`);
  await page.waitForTimeout(9000);
  await page.screenshot({ path: `${outDir}/x_result_top.png` });
  await mainEval(page, `const app = window.vtt, st = app.store, gid = app.mapDraw.lastGenerated.report.buildings[0].groupId;
    const roofs = Object.values(st.scene.entities).filter(e => e.roof && e.groupId === gid); await st.updateEntities(roofs.map(e => ({ id: e.id, changes: { roofHidden: true } })));
    app.engine.camera.position.set(47, 22, 38); app.cameras.controls.target.set(47, 0, 25.5); app.cameras.controls.update();`);
  await page.waitForTimeout(5000);
  await page.screenshot({ path: `${outDir}/x_result_rooms.png` });
  // ---- recarrega a página e abre o desenho salvo
  await page.reload({ waitUntil: 'domcontentloaded' });
  try { await page.waitForSelector('.scene-canvas', { timeout: 60000 }); }
  catch { await page.fill('.join-form input[type=text]', 'Mestre QA'); await page.check('.join-form input[type=checkbox]'); await page.fill('.join-form input[type=password]:visible', 'gm123'); await page.click('.join-form button[type=submit]'); await page.waitForSelector('.scene-canvas', { timeout: 60000 }); }
  await page.waitForTimeout(2500);
  await mainEval(page, `for (let i = 0; i < 100 && !window.vtt.mapDraw; i++) await new Promise(r => setTimeout(r, 100)); await window.vtt.mapDraw.open({}); return true;`);
  await page.waitForSelector('.md-overlay canvas', { timeout: 20000 });
  const fresh = (await mainEval(page, 'const d = window.vtt.mapDraw.api().state().d; return d.roads.length + d.zones.length + d.buildings.length')).r;
  await page.click('[data-act=open]');
  await page.waitForSelector(`[data-open="${saved.id}"]`, { timeout: 10000 });
  await page.click(`[data-open="${saved.id}"]`);
  await page.waitForTimeout(600);
  const reloaded = (await mainEval(page, `return JSON.stringify(window.vtt.mapDraw.api().state().d);`)).r;
  const canon = v => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v);
  const strip = j => { const o = JSON.parse(j); delete o.updatedAt; delete o.updatedBy; return JSON.stringify(canon(o)); };
  ok('recarregou', fresh === 0 && strip(reloaded) === strip(saved.json), { fresh, same: strip(reloaded) === strip(saved.json) });
  await page.screenshot({ path: `${outDir}/x_board_reloaded.png` });
  await page.click('[data-act=close]');
  out.pausedAfter = (await mainEval(page, 'return window.vtt.engine.paused')).r;
  ok('fechou', !(await page.evaluate(() => !!document.querySelector('.md-overlay'))) && out.pausedAfter === false);
  // ---- jogadora: não acessa
  const Pl = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pr = (await mainEval(Pl.page, `
    const app = window.vtt; const tryReq = async (t, m) => { try { await app.socket.request(t, m); return 'aceitou'; } catch (e) { return String(e.message || e); } };
    for (let i = 0; i < 100 && !app.mapDraw; i++) await new Promise(r => setTimeout(r, 100));
    await app.mapDraw.open({}); await new Promise(r => setTimeout(r, 400));
    return { save: await tryReq('mapdraw.save', { drawing: { name: 'hack', roads: [] } }), list: await tryReq('mapdraw.list', {}), get: await tryReq('mapdraw.get', { id: ${JSON.stringify(saved.id)} }), del: await tryReq('mapdraw.delete', { id: ${JSON.stringify(saved.id)} }),
      overlay: !!document.querySelector('.md-overlay'), button: !!document.querySelector('[data-act=mapdraw-open]'), stateKey: 'mapDrawings' in (app.store.state || {}) };`)).r;
  out.player = pr;
  ok('jogadora_recusada', /mestre/i.test(pr.save) && /mestre/i.test(pr.list) && /mestre/i.test(pr.get) && /mestre/i.test(pr.del) && !pr.overlay && !pr.button && !pr.stateKey, pr);
  const still = (await mainEval(page, `const l = await window.vtt.socket.request('mapdraw.list', {}); return l.list.length;`)).r;
  ok('desenho_intacto', still === 1, still);
  await Pl.ctx.close();
  out.errors = msgs.filter(t => /pageerror|\[error\]|P error/i.test(t)).slice(0, 25);
  out.pass = Object.values(out.steps).every(v => v === true) && !out.errors.length;
  return out;
};
