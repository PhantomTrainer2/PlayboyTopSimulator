// V5 pacote X (pedido 7) — "🖍️ Desenhar sobre o mapa atual": gera uma vila pequena na cena, abre a prancheta pelo
// botão do diálogo (mouse), confere a detecção (estradas, água, construções e florestas viram elementos "da cena"),
// desenha COM O MOUSE uma zona de casas num espaço livre e uma estrada nova, gera "na cena atual" e confere: as casas
// novas caem na zona, nada detectado foi recriado (mesma água, um só terreno), a estrada nova foi pintada no terreno
// existente (ampliado/pintado por mergeGenerated). Prints: x_over_board.png, x_over_result.png.
import { mainEval, joinAsGM } from '../lib.mjs';

export default async ({ page, outDir, msgs, base }) => {
  const out = { steps: {} };
  const ok = (k, v, info) => { out.steps[k] = v ? true : (info ?? false); return v; };
  await joinAsGM(page, base);
  out.village = (await mainEval(page, `
    const st = window.vtt.store; const { generateMap } = await import('/js/engine/generators.js'); await import('/js/build/city.js');
    const m = generateMap('village', { size: 'small', seed: 11, layout: 'river' });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await new Promise(r => setTimeout(r, 2500));
    const ents = Object.values(st.scene.entities);
    return { n: ents.length, waters: ents.filter(e => e.kind === 'water').length, groups: new Set(ents.filter(e => e.kind === 'wall' && e.groupId).map(e => e.groupId)).size };`, 120000)).r;
  await page.evaluate(() => { const b = [...document.querySelectorAll('.sidebar button')].find(x => x.title === 'Construir' || /Construir/.test(x.textContent)); b?.click(); });
  await page.waitForSelector('[data-act=mapdraw-over]', { timeout: 15000 });
  await page.click('[data-act=mapdraw-over]');
  await page.waitForSelector('.md-overlay canvas', { timeout: 20000 });
  await page.waitForTimeout(900);
  const det = (await mainEval(page, `const s = window.vtt.mapDraw.api().state(); const d = s.d; const sc = e => e.src === 'scene';
    return { mode: s.mode, dest: s.dest, size: d.size, center: d.center, roads: d.roads.filter(sc).length, waters: d.waters.filter(sc).map(w => w.kind), houses: d.zones.filter(z => sc(z) && (z.type === 'house' || z.type === 'shop')).length, forests: d.zones.filter(z => sc(z) && z.type === 'forest').length };`)).r;
  out.detected = det;
  ok('detectou', det.mode === 'over' && det.dest === 'here' && det.roads >= 1 && det.waters.includes('river') && det.houses >= Math.min(5, out.village.groups - 2), det);
  // amplia a área de desenho (o terreno cresce ao gerar) e procura espaço livre para uma zona de casas 22×18 m
  await page.fill('[data-top=size]', '170'); await page.press('[data-top=size]', 'Tab'); await page.waitForTimeout(300);
  const spot = (await mainEval(page, `
    const D = await import('/js/build/drawingData.js'), X = await import('/js/build/fromDrawing.js');
    const s = window.vtt.mapDraw.api().state(), d = s.d, obs = X.sceneObstacles(Object.values(window.vtt.store.scene.entities));
    const half = d.size / 2 - 4, [cx, cz] = d.center;
    for (let k = 0; k < 4000; k++) {
      const x = cx + (Math.random() * 2 - 1) * (half - 14), z = cz + (Math.random() * 2 - 1) * (half - 12);
      const r = { x0: x - 11, x1: x + 11, z0: z - 9, z1: z + 9 };
      if (obs.some(o => o.x0 < r.x1 + 2 && o.x1 > r.x0 - 2 && o.z0 < r.z1 + 2 && o.z1 > r.z0 - 2)) continue;
      if (d.waters.some(w => w.kind === 'river' && D.polyDist([x, z], w.pts) < 16)) continue;
      if (d.roads.some(rd => D.polyDist([x, z], rd.pts) < 12)) continue;
      return r;
    }
    return null;`)).r;
  out.spot = spot;
  if (!ok('espaco_livre', !!spot)) return out;
  const V = (await mainEval(page, `const s = window.vtt.mapDraw.api().state(); const r = document.querySelector('.md-wrap canvas').getBoundingClientRect(); return { ...s.view, left: r.left, top: r.top, w: r.width, h: r.height };`)).r;
  const P = (x, z) => ({ x: V.left + (x - V.cx) * V.k + V.w / 2, y: V.top + (z - V.cz) * V.k + V.h / 2 });
  const m = page.mouse;
  const drag = async (a, b) => { const p = P(...a), q = P(...b); await m.move(p.x, p.y); await m.down(); await m.move(q.x, q.y, { steps: 8 }); await m.up(); await page.waitForTimeout(100); };
  // zona de casas no espaço livre
  await page.click('[data-tool=zone]');
  await page.selectOption('[data-opt=zoneShape]', 'rect'); await page.selectOption('[data-opt=zoneType]', 'house');
  await drag([spot.x0, spot.z0], [spot.x1, spot.z1]);
  // estrada nova (pedra) ao lado da zona, clique a clique + Enter
  await page.click('[data-tool=road]'); await page.selectOption('[data-opt=roadKind]', 'stone');
  const rz = spot.z1 + 4;
  for (const x of [spot.x0 - 2, (spot.x0 + spot.x1) / 2, spot.x1 + 2]) { const p = P(x, rz); await m.click(p.x, p.y); await page.waitForTimeout(80); }
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const drawn = (await mainEval(page, `const d = window.vtt.mapDraw.api().state().d; return { newZones: d.zones.filter(z => z.src !== 'scene').length, newRoads: d.roads.filter(r => r.src !== 'scene').map(r => r.pts.length) };`)).r;
  ok('desenhou', drawn.newZones === 1 && drawn.newRoads.length === 1 && drawn.newRoads[0] === 3, drawn);
  await page.screenshot({ path: `${outDir}/x_over_board.png` });
  // gera na cena atual (só o que é novo)
  const before = out.village.n;
  await page.click('[data-act=generate]');
  await page.waitForFunction(() => !document.querySelector('.md-overlay'), undefined, { timeout: 60000 });
  const resE = (await mainEval(page, `
    const app = window.vtt, st = app.store, D = await import('/js/build/drawingData.js');
    for (let i = 0; i < 300 && !app.mapDraw.lastGenerated; i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 2500));
    const lg = app.mapDraw.lastGenerated, d = app.mapDraw.current, ents = Object.values(st.scene.entities);
    // (depois de gerar, o desenho marca o novo como "da cena": a zona nova é a única do relatório; a estrada é a última)
    const zr = lg.report.zones[0], zone = d.zones.find(z => z.id === zr.id), road = d.roads[d.roads.length - 1];
    const box = gid => { const b = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; for (const e of ents) if (e.groupId === gid && e.kind === 'wall') for (const p of [e.a, e.b]) { b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]); b.z0 = Math.min(b.z0, p[1]); b.z1 = Math.max(b.z1, p[1]); } return b; };
    const inside = zr.groups.filter(g => { const b = box(g); return D.pointInPoly((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, zone.pts); }).length;
    const tv = app.scenes.viewsOf('terrain')[0];
    const lay = (x, z) => { const i = Math.round((x - tv.minX) / tv.step), j = Math.round((z - tv.minZ) / tv.step), p = (j * tv.res + i) * 4; return [tv.splat[p], tv.splat[p + 1], tv.splat[p + 2]]; };
    const samples = []; for (let k = 0; k <= 10; k++) { const t = k / 10; samples.push([road.pts[0][0] + (road.pts[2][0] - road.pts[0][0]) * t, road.pts[0][1]]); }
    const stone = samples.filter(([x, z]) => { const s = lay(x, z); return s[2] > s[0]; }).length;
    return { ids: lg.ids.length, total: ents.length, waters: ents.filter(e => e.kind === 'water').length, terrains: ents.filter(e => e.kind === 'terrain').length, zone: zr, inside, stone, samples: samples.length,
      autoWanted: lg.report.auto.wanted, dupRivers: lg.report.rivers, dupRoads: lg.report.roads };`, 90000));
  const res = resE.r;
  if (!res) { out.resultError = resE.e; return out; }
  out.result = res;
  ok('so_o_novo', res.waters === out.village.waters && res.terrains === 1 && res.dupRivers === 0 && res.dupRoads === 1 && res.total === before + res.ids, res);
  ok('casas_na_zona', res.zone.placed >= 1 && res.inside === res.zone.placed, res.zone);
  ok('estrada_pintada', res.stone >= res.samples - 2, { stone: res.stone, samples: res.samples });
  await mainEval(page, `const app = window.vtt, d = app.mapDraw.current, z = d.zones.find(q => q.src !== 'scene'); const [cx, cz] = [(z.pts[0][0] + z.pts[2][0]) / 2, (z.pts[0][1] + z.pts[2][1]) / 2];
    app.cameras.setMode('orbit'); app.engine.camera.position.set(cx, 45, cz + 18); app.cameras.controls.target.set(cx, 0, cz); app.cameras.controls.update();`);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${outDir}/x_over_result.png` });
  // depois de gerar sobre o mapa, o desenho marca o novo como "da cena" (gerar de novo não duplica)
  const again = (await mainEval(page, `const d = window.vtt.mapDraw.current; return d.zones.concat(d.roads).every(e => e.src === 'scene');`)).r;
  ok('nao_duplica', again === true, again);
  // zona de acampamento "monstros" usa o acampamento do pacote T2 quando ele está registrado
  const camp = (await mainEval(page, `
    const X = await import('/js/build/fromDrawing.js'), D = await import('/js/build/drawingData.js'), E = await import('/js/build/establishments.js');
    const d = D.emptyDrawing({ size: 90, seed: 4, fill: false, trees: 'none' });
    d.zones.push({ type: 'camp', variant: 'monster', pts: [[-30, -30], [30, -30], [30, 30], [-30, 30]] });
    const m = X.generateFromDrawing(d);
    return { registered: E.ESTABLISHMENTS.some(e => e.id === 'monster-camp'), monsters: m.entities.filter(e => e.kind === 'token' && e.monster).length, placed: m.report.zones[0].placed, warnings: m.report.warnings };`)).r;
  out.camp = camp;
  ok('acampamento_monstros', camp.placed === 1 && (!camp.registered || camp.monsters >= 3), camp);
  out.errors = msgs.filter(t => /pageerror|\[error\]/i.test(t)).slice(0, 25);
  out.pass = Object.values(out.steps).every(v => v === true) && !out.errors.length;
  return out;
};
