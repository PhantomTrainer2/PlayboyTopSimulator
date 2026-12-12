// V7-Y (bloco 1, item 40): relevo da CIDADE MEDIEVAL no app de verdade (mesmo caminho do diálogo).
//  1) gera a cidade (relief = hills|soft|plain, SIZE, SEED) e cria as entidades;
//  2) confere: terreno com relevo; castelo num platô acima do anel; prédios com piso no nível do terreno;
//     muralha sem flutuar (base ≤ menor altura do terreno ao longo do lanço + 0,05 m); ameias na altura certa;
//     objetos de rua no chão; rio com a superfície do terreno no leito;
//  3) prints: topo oblíquo, meia altura e rua (câmera em 1,7 m), em OUT_DIR;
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
    const old = Object.keys(st.scene.entities);
    for (let i = 0; i < old.length; i += 400) await st.deleteEntities(old.slice(i, i + 400));
    const t0 = performance.now();
    const m = generateMap('medieval-city', { size: '${SIZE}', seed: ${SEED}, relief: '${RELIEF}' });
    const genMs = performance.now() - t0;
    await st.updateScene(st.viewSceneId, flat(m.scene));
    const t1 = performance.now();
    for (let i = 0; i < m.entities.length; i += 60) await st.createEntities(m.entities.slice(i, i + 60));
    const createMs = performance.now() - t1;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 11, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    await new Promise(r => setTimeout(r, 6000));
    return { genMs, createMs, n: m.entities.length };
  `, 600000);
  out.gen = g.ok ? g.r : g.e;
  ok('gerou e criou a cidade', g.ok && g.r.n > 300, out.gen);
  if (!g.ok) return out;

  // ---------------------------------------------------------------- 2) conferência
  const c = await mainEval(page, `
    const app = window.vtt, st = app.store, E = Object.values(st.scene.entities);
    const tv = app.scenes.viewsOf('terrain')[0];
    if (!tv) return { noTerrain: true };
    const sy = (x, z) => tv.surfaceHeightAt(x, z) ?? 0;
    // V8 D3b: o relevo de 3 níveis chega a ~24-29 m; a altura do terreno é guardada em 8 bits (passo q = maxHeight × 1,25 / 255 ≈ 0,12 m; era ≈ 0,03 m com 6-7 m de relevo).
    // As tolerâncias de "chão" abaixo somam o passo q (e a malha de 0,79 m) aos 0,05 m de antes.
    const q = (tv.e.maxHeight || 3) * 1.25 / 255;
    let lo = 1e9, hi = -1e9;
    for (let x = tv.minX + 1; x < tv.minX + tv.size - 1; x += 2) for (let z = tv.minZ + 1; z < tv.minZ + tv.size - 1; z += 2) { const y = sy(x, z); if (y < lo) lo = y; if (y > hi) hi = y; }
    // castelo: torres de canto (raio ~ch) e o anel (raio ~ch+12)
    const ring = [], castle = [];
    for (const e of E) if (e.primitive === 'pack:castle-tower' && e.position) (Math.abs(e.position[0]) > 15 ? ring : castle).push(e.position[1]);
    const cAvg = ring.length ? 0 : 0;
    const castleY = [], outerY = [];
    for (let a = 0; a < 16; a++) { const x = Math.cos(a * Math.PI / 8) * 12, z = Math.sin(a * Math.PI / 8) * 12; castleY.push(sy(x, z)); }
    for (let a = 0; a < 16; a++) { const x = Math.cos(a * Math.PI / 8) * 36, z = Math.sin(a * Math.PI / 8) * 36; outerY.push(sy(x, z)); }
    const cMin = Math.min(...castleY), cMax = Math.max(...castleY);
    // prédios: piso (menor base de parede nível 0) × terreno sob a pegada
    // V7-Y (2): a casa é medida no retângulo GIRADO (eixo = parede mais longa), não na caixa alinhada aos eixos
    const houses = {};
    for (const w of E) if (w.kind === 'wall' && w.groupId && !/^(muralha|castelo)/.test(w.groupId) && (w.level ?? 0) === 0) {
      const h = houses[w.groupId] ||= { floor: 1e9, pts: [], ang: 0, len2: -1 };
      h.floor = Math.min(h.floor, w.bottom ?? 0);
      h.pts.push(w.a, w.b);
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], l2 = dx * dx + dz * dz;
      if (l2 > h.len2) { h.len2 = l2; h.ang = Math.atan2(dz, dx); }
    }
    let worstHouse = 0, worstId = null, nHouse = 0;
    for (const [id, h] of Object.entries(houses)) {
      if (!h.pts.length) continue;
      nHouse++;
      const phi = ((-h.ang % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2), c = Math.cos(phi), s = Math.sin(phi); // V7-Y8: sinal -ângulo (como em fitMedievalRelief)
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const [x, z] of h.pts) { const lx = x * c - z * s, lz = x * s + z * c; x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz); }
      let dev = 0;
      for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) {
        const lx = x0 + (x1 - x0) * a / 4, lz = z0 + (z1 - z0) * b / 4;
        dev = Math.max(dev, Math.abs(sy(lx * c + lz * s, -lx * s + lz * c) - h.floor));
      }
      if (dev > worstHouse) { worstHouse = dev; worstId = id; }
    }
    // muralha da cidade: base do lanço ≤ menor altura do terreno + 0,05 (não flutua); e quanto afunda (máx)
    let walls = 0, floating = 0, sunk = 0;
    for (const w of E) if (w.kind === 'wall' && /^muralha/.test(w.groupId || '') && w.a && w.b) {
      walls++;
      let mn = 1e9;
      for (let k = 0; k <= 12; k++) { const t = k / 12; mn = Math.min(mn, sy(w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t)); }
      if ((w.bottom ?? 0) > mn + 0.05 + q / 2) floating++; // V8 D3b: + meio passo de quantização do terreno (q/2 ≈ 0,06 m)
      sunk = Math.max(sunk, mn - (w.bottom ?? 0));
    }
    // ameias: y = base do lanço + 7 m (± 0,05)
    let bat = 0, batWorst = 0; const wallHs = new Set();
    for (const e of E) if (e.primitive === 'pack:battlement' && e.position) {
      let best = null, bd = 0.8;
      for (const w of E) if (w.kind === 'wall' && w.a && w.b && typeof w.bottom === 'number') { const d = Math.hypot((w.a[0] + w.b[0]) / 2 - e.position[0], (w.a[1] + w.b[1]) / 2 - e.position[2]); if (d < bd) { bd = d; best = w; } }
      // altura da ameia: muralha da cidade 7 m (gerador antigo) / 11 m (V8 D3b), muralha interna do castelo 6 m; as do torreão (topo do prédio) não entram aqui
      // V8 D3b: a referência é a altura do próprio lanço (best.height): a muralha monumental tem 11 m em vez de 7 m
      const gid = String(best?.groupId || '');
      if (best && /^(muralha|castelo-muralha)/.test(gid)) { bat++; const hgt = best.height ?? (/^castelo-muralha/.test(gid) ? 6 : 7); batWorst = Math.max(batWorst, Math.abs(e.position[1] - best.bottom - hgt)); wallHs.add(gid.replace(/-.*/, '') + (/^castelo-muralha/.test(gid) ? '-castelo' : '') + ':' + hgt); }
    }
    // objetos de rua/quintal (sem grupo de prédio, fora de muralha): no chão
    let worstProp = 0, nProp = 0, below = 0; const worstList = [];
    // V8 D3b (medievalRelief.js:128-131): peças com base deslocada DE PROPÓSITO em relação ao terreno sob o ponto central:
    //  - pack:city-tower (torre maciça de 16 m: base no ponto mais baixo da pegada, enterrada do lado alto da encosta) e pack:city-talus (acompanha a base do lanço da muralha);
    //  - cais, píer, barco e ponte habitada do porto (altura ABSOLUTA, sobre a água/leito do rio: PL 0,9 m / água a 0,15 m).
    const BY_DESIGN = new Set(['pack:city-tower', 'pack:city-talus', 'pack:city-quay', 'pack:city-pier', 'pack:city-boat', 'pack:city-bridge']);
    for (const e of E) {
      // tocha de parede tem origem a 0,15 m do chão de propósito (presa na face da muralha): fica de fora
      // V8 P5 (5.6): a Escada da muralha tem o pé no ponto mais baixo da pegada (nada flutua; o lado alto da encosta fica enterrado ate 0,6 m): fora desta conferencia (x8_p5_city_node mede flutuar/enterrado)
      if (e.name === 'Escada da muralha') continue;
      if (e.kind !== 'prop' || !e.position || e.groupId || e.primitive === 'pack:battlement' || e.primitive === 'pack:castle-tower' || e.primitive === 'pack:torch-wall' || BY_DESIGN.has(e.primitive)) continue;
      const gy = sy(e.position[0], e.position[2]);
      if (Math.hypot(e.position[0], e.position[2]) > 40 && Math.hypot(e.position[0], e.position[2]) < 200) { nProp++; const dv = e.position[1] - gy; worstProp = Math.max(worstProp, Math.abs(dv)); if (e.position[1] < gy - 0.3) below++; worstList.push({ prim: e.primitive, name: e.name, pos: e.position.map(v => Math.round(v * 100) / 100), dev: Math.round(dv * 1000) / 1000 }); }
    }
    worstList.sort((a, b) => Math.abs(b.dev) - Math.abs(a.dev)); worstList.length = Math.min(worstList.length, 10);
    // rio: a superfície do terreno sob os pontos do rio (leito) fica perto de 0 (vale plano)
    const wat = E.find(e => e.kind === 'water' && e.path && e.waterKind === 'river');
    let riverDev = null;
    if (wat) { riverDev = 0; for (const p of wat.path) riverDev = Math.max(riverDev, Math.abs(sy(wat.position[0] + p[0], wat.position[2] + p[1]))); }
    return { terrain: { size: tv.size, res: tv.res, minY: lo, maxY: hi, maxHeight: tv.e.maxHeight }, castle: { min: cMin, max: cMax, ringAvg: outerY.reduce((a, b) => a + b, 0) / outerY.length, castleAvg: castleY.reduce((a, b) => a + b, 0) / castleY.length, towers: castle.length }, houses: { n: nHouse, worstDev: worstHouse, worstId }, walls: { n: walls, floating, sunk }, battlements: { n: bat, worst: batWorst, wallHeights: [...wallHs] }, props: { n: nProp, worstDev: worstProp, below, tol: 0.05 + q, q, worstList }, river: riverDev, nEnts: E.length };
  `, 280000);
  out.result = c.ok ? c.r : c.e;
  if (c.ok && !c.r.noTerrain) {
    const t = c.r;
    ok('terreno com relevo (faixa > 2 m)', RELIEF === 'plain' || t.terrain.maxY - t.terrain.minY > 2, t.terrain);
    ok('castelo num platô (piso plano sob o castelo, ±0,3 m)', t.castle.max - t.castle.min < 0.3, t.castle);
    ok('castelo acima do anel do entorno (≥ 1 m)', RELIEF === 'plain' || t.castle.castleAvg - t.castle.ringAvg >= 1, t.castle);
    ok('prédios com piso no nível do terreno (desvio máx ≤ 0,15 m)', t.houses.n > 0 && t.houses.worstDev <= 0.15, t.houses);
    ok('muralha não flutua (nenhum lanço com base acima do chão)', t.walls.n > 0 && t.walls.floating === 0, t.walls);
    ok('ameias na altura do lanço (muralha 11 m [V8 D3b; era 7 m], castelo 6 m; ±0,05)', t.battlements.n > 0 && t.battlements.worst <= 0.05, t.battlements);
    ok('objetos de rua no chão (desvio máx ≤ 0,05 m + passo q do terreno)', t.props.n > 0 && t.props.worstDev <= t.props.tol, t.props);
    ok('nada abaixo do chão (fora de prédios)', t.props.below === 0, t.props.below);
    ok('rio com o leito no nível do vale (|y| ≤ 0,5 m)', t.river === null || t.river <= 0.5, t.river);
  } else ok('terreno encontrado', false, out.result);

  // ---------------------------------------------------------------- 3) prints
  const view = async (cam, tgt, name) => {
    const r = await mainEval(page, `
      const app = window.vtt; app.cameras.setMode('orbit');
      app.engine.camera.position.set(${cam.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 2500));
      return 1;`, 60000);
    if (r.ok) await page.screenshot({ path: path.join(outDir, name) });
  };
  await view([0, 150, 150], [0, 0, 0], 'c_top.png');
  await view([0, 26, 60], [0, 3, 0], 'c_mid.png');
  const sp = await mainEval(page, `
    const app = window.vtt, E = Object.values(app.store.scene.entities);
    const tv = app.scenes.viewsOf('terrain')[0];
    let best = null;
    for (const w of E) if (w.kind === 'door' && w.groupId && /^(?!muralha|castelo)/.test(w.groupId) && w.a && Math.hypot(w.a[0], w.a[1]) > 40) { const y = tv.surfaceHeightAt(w.a[0], w.a[1]) ?? 0; if (!best || y > best.y) best = { y, a: w.a, b: w.b }; }
    return best ? { x: (best.a[0] + best.b[0]) / 2, z: (best.a[1] + best.b[1]) / 2, y: best.y } : null;`);
  if (sp.ok && sp.r) {
    const d = sp.r;
    await view([d.x + 6, d.y + 1.7, d.z + 9], [d.x, d.y + 1.5, d.z], 'c_street.png');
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
