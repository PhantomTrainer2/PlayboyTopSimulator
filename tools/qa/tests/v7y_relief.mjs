// V7-Y (bloco 1, item 40): relevo das vilas medievais no app de verdade.
//  1) gera a vila (relief = hills|soft|plain, SIZE, SEED) pelo mesmo caminho do diálogo e cria as entidades;
//  2) confere: terreno com altura real (faixa), cada casa com o piso no nível do terreno sob a pegada,
//     objetos (árvores, poço, barracas, carroças) assentados no chão, nada abaixo do chão fora das casas;
//  3) prints: topo oblíquo, meia altura e rua (câmera em 1,7 m), salvos em outDir;
//  4) draw calls e triângulos (quando o renderer expõe `info`).
// Env: RELIEF (hills), SIZE (medium), SEED (3). pass = tudo conferido.
import { mainEval, joinAsGM } from '../lib.mjs';
import path from 'node:path';

const RELIEF = process.env.RELIEF || 'hills', SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 3);

export default async ({ page, base, outDir, msgs }) => {
  const out = { relief: RELIEF, size: SIZE, seed: SEED, checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  await joinAsGM(page, base);
  const g = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const flat = sc => { const o = {}; for (const k of ['environment', 'weather']) if (sc?.[k]) for (const [s, v] of Object.entries(sc[k])) o[k + '.' + s] = v; return o; };
    // cena limpa (a sala nova traz um terreno padrão): só a vila gerada conta
    const old = Object.keys(st.scene.entities);
    for (let i = 0; i < old.length; i += 400) await st.deleteEntities(old.slice(i, i + 400));
    const t0 = performance.now();
    const m = generateMap('village', { size: '${SIZE}', seed: ${SEED}, relief: '${RELIEF}' });
    const genMs = performance.now() - t0;
    await st.updateScene(st.viewSceneId, flat(m.scene));
    const t1 = performance.now();
    for (let i = 0; i < m.entities.length; i += 200) await st.createEntities(m.entities.slice(i, i + 200));
    const createMs = performance.now() - t1;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 11, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    await new Promise(r => setTimeout(r, 6000));
    return { genMs, createMs, n: m.entities.length };
  `, 600000);
  out.gen = g.ok ? g.r : g.e;
  ok('gerou e criou a vila', g.ok && g.r.n > 100, out.gen);
  if (!g.ok) return out;

  // ---------------------------------------------------------------- 2) conferência
  const c = await mainEval(page, `
    const app = window.vtt, st = app.store, E = Object.values(st.scene.entities);
    const tv = app.scenes.viewsOf('terrain')[0];
    if (!tv) return { noTerrain: true };
    const sy = (x, z) => tv.surfaceHeightAt(x, z) ?? 0;
    let lo = 1e9, hi = -1e9;
    for (let x = tv.minX + 1; x < tv.minX + tv.size - 1; x += 1) for (let z = tv.minZ + 1; z < tv.minZ + tv.size - 1; z += 1) { const y = sy(x, z); if (y < lo) lo = y; if (y > hi) hi = y; }
    const houses = {};
    // V8 D3a: as casas da vila nova giram (yaw livre) — o retângulo dos eixos x/z passaria por cantos FORA da pegada
    // (fora do patamar nivelado). Mede-se, então, ao longo das próprias paredes do térreo (5 amostras por parede).
    for (const w of E) if (w.kind === 'wall' && /^casa-/.test(w.groupId || '') && (w.level ?? 0) === 0) {
      const h = houses[w.groupId] ||= { floor: 1e9, pts: [] };
      h.floor = Math.min(h.floor, w.bottom ?? 0);
      for (let k = 0; k <= 4; k++) h.pts.push([w.a[0] + (w.b[0] - w.a[0]) * k / 4, w.a[1] + (w.b[1] - w.a[1]) * k / 4]);
    }
    let worstHouse = 0, worstId = null, nHouse = 0;
    for (const [id, h] of Object.entries(houses)) {
      if (!h.pts.length) continue;
      nHouse++;
      let dev = 0;
      for (const [x, z] of h.pts) dev = Math.max(dev, Math.abs(sy(x, z) - h.floor));
      if (dev > worstHouse) { worstHouse = dev; worstId = id; }
    }
    // objetos de rua e quintal (sem grupo de prédio): têm que estar no chão; dentro de prédio não se mede
    let worstProp = 0, nProp = 0, below = 0, worstDecor = 0, nDecor = 0;
    for (const e of E) {
      if (e.kind !== 'prop' || !e.position || e.groupId) continue;
      // V8 D3a: 'pack:tower-decor' é um CONTÊINER fundido por célula de ~28 m (lenha, hortas, postes, poças, varais): a posição da entidade
      // é o centro da célula (altura = a menor dos itens), não um objeto no chão. Cada item é medido na sua própria posição de mundo
      // (entidade + item; rotação 0, escala 1). Os itens são pequenos (samambaia, poste): tolerância de 0,07 m por causa da
      // quantização de 8 bits da altura do terreno (passo ≈ 0,03 m) — o limite de afundar (0,3 m) continua igual.
      if (e.primitive === 'pack:tower-decor') {
        for (const it of e.params?.items || []) {
          nDecor++;
          const gy = sy(e.position[0] + it.x, e.position[2] + it.z), y = e.position[1] + it.y;
          worstDecor = Math.max(worstDecor, Math.abs(y - gy));
          if (y < gy - 0.3) below++;
        }
        continue;
      }
      nProp++;
      const gy = sy(e.position[0], e.position[2]);
      worstProp = Math.max(worstProp, Math.abs(e.position[1] - gy));
      if (e.position[1] < gy - 0.3) below++;
    }
    return { terrain: { size: tv.size, res: tv.res, minY: lo, maxY: hi, maxHeight: tv.e.maxHeight }, houses: { n: nHouse, worstDev: worstHouse, worstId }, props: { n: nProp, worstDev: worstProp, below, nDecor, worstDecor }, nEnts: E.length };
  `, 120000);
  out.terrain = c.ok ? c.r : c.e;
  if (c.ok && !c.r.noTerrain) {
    const t = c.r;
    ok('terreno com relevo (faixa > 1,5 m)', RELIEF === 'plain' || t.terrain.maxY - t.terrain.minY > 1.5, t.terrain);
    ok('casas com piso no nível do terreno (desvio máx ≤ 0,15 m)', t.houses.n > 0 && t.houses.worstDev <= 0.15, t.houses);
    ok('objetos no chão (desvio máx ≤ 0,05 m)', t.props.n > 0 && t.props.worstDev <= 0.05, t.props);
    ok('objetos fundidos (tower-decor) no chão (desvio máx ≤ 0,07 m)', (t.props.nDecor ?? 0) === 0 || t.props.worstDecor <= 0.07, t.props);
    ok('nada abaixo do chão (fora de casas)', t.props.below === 0, t.props.below);
  } else ok('terreno encontrado', false, out.terrain);

  // ---------------------------------------------------------------- 3) prints
  const view = async (cam, tgt, name) => {
    const r = await mainEval(page, `
      const app = window.vtt; app.cameras.setMode('orbit');
      app.engine.camera.position.set(${cam.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 2500));
      return 1;`, 60000);
    if (r.ok) await page.screenshot({ path: path.join(outDir, name) });
  };
  const ctr = await mainEval(page, `const b = window.vtt.store.scene.bounds || { minX: -40, minZ: -40, size: 80 }; return [b.minX + b.size / 2, b.minZ + b.size / 2, b.size];`);
  const [cx, cz, bs] = ctr.r;
  await view([cx + 0.1 * bs, 46, cz + 0.6 * bs], [cx, 0, cz], 'y_top.png');
  await view([cx + 0.22 * bs, 9, cz + 0.22 * bs], [cx, 2, cz], 'y_mid.png');
  const hp = await mainEval(page, `
    const app = window.vtt, E = Object.values(app.store.scene.entities);
    const tv = app.scenes.viewsOf('terrain')[0];
    let best = null;
    for (const w of E) if (w.kind === 'door' && /^casa-/.test(w.groupId || '') && w.a) { const y = tv.surfaceHeightAt(w.a[0], w.a[1]) ?? 0; if (!best || y > best.y) best = { y, a: w.a, b: w.b }; }
    return best ? { x: (best.a[0] + best.b[0]) / 2, z: (best.a[1] + best.b[1]) / 2, y: best.y } : null;`);
  if (hp.ok && hp.r) {
    const d = hp.r;
    await view([d.x + 6, d.y + 1.7, d.z + 9], [d.x, d.y + 1.5, d.z], 'y_street.png');
    out.street = d;
  }

  // ---------------------------------------------------------------- 4) desempenho (draw calls)
  const dc = await mainEval(page, `
    const app = window.vtt, R = app.engine.renderer, calls = [], tris = [];
    if (!R?.info) return { calls: null };
    R.info.autoReset = false;
    for (let k = 0; k < 6; k++) { R.info.reset(); await new Promise(r => requestAnimationFrame(r)); calls.push(R.info.render.calls); tris.push(R.info.render.triangles); }
    R.info.autoReset = true;
    return { calls, tris };`);
  out.draw = dc.ok ? dc.r : dc.e;
  const errs = msgs.filter(m => /\[(error|pageerror)\]/.test(m) && !/favicon|ERR_NAME/.test(m));
  ok('sem erros de página', errs.length === 0, errs.slice(0, 5));
  out.pass = Object.values(out.checks).every(v => v === true);
  return out;
};
