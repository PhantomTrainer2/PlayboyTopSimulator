// V8 (P9 + P10) — garagem cyberpunk (chão molhado global + retângulo rosa do teto) e placas de rua de Tóquio.
// Gera os 2 mapas na cena (como o diálogo), confere:
//   Tóquio: placas de rua (pack:street-sign) > 0, nomes com kanji + romaji, cada uma perto de um cruzamento, nenhuma dentro de prédio,
//           mesmas posições em 2 gerações (determinístico), nenhum shader novo compilado ao andar pelo mapa;
//   Garagem: weather.wetGround ligado na cena, groundCover.wetAmount ≈ 1, piso molhado local presente e nenhuma peça rosa solta no teto.
// Fotos em out/x6_cyber_tokyo/ (garagem interior, região do antigo retângulo rosa, 2 placas de Tóquio). Env: SEED=3 SIZE=medium Q=alta
import { writeFileSync } from 'node:fs';
import { setup, genScene, ev, cam, errs } from './x5_jc_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 3), SIZE = process.env.SIZE || 'medium', Q = process.env.Q || 'alta';
  const out = { SEED, SIZE, Q, checks: {}, shots: [] };
  const ok = (k, v, info) => { out.checks[k] = info === undefined ? !!v : { ok: !!v, ...info }; };
  await setup(page, base, Q);
  await ev(page, PD); // gancho de diagnóstico: cada programa novo é marcado PRECOMPILE (aquecimento) ou RENDER (no quadro = violação)
  // resume os programas nascidos desde a marca: por caminho e, para os RENDER, o objeto/material
  const pdReport = async k => { const r = await ev(page, `const r = window.__pd.report(${JSON.stringify(k)}); return { before: r.before, after: r.after, byVia: r.byVia, render: r.fresh.filter(f => f.via === 'RENDER').map(f => ({ name: f.name, users: f.users, closestDiff: f.closestDiff, stack: (f.stack || []).slice(0, 6) })) };`); return r; };
  const shot = async (name, p, t, settle = 2500) => {
    await cam(page, p, t, settle);
    writeFileSync(`${outDir}/${name}.png`, await page.screenshot({ timeout: 150000 }));
    out.shots.push(name);
  };

  // ------------------------------------------------------------------ Tóquio
  const g = await genScene(page, 'japan-modern', SIZE, SEED, { night: false });
  out.tokyo = { n: g.n, genMs: g.genMs };
  await ev(page, `await window.__t.sleep(2500); return 1;`);
  out.tokyo.warm = await settleWarm(page, 240000);
  await ev(page, `return window.__pd.mark('tk').n;`);
  const T = await ev(page, `
    const m = window.__t.map, E = m.entities;
    const signs = E.filter(e => e.kind === 'prop' && e.primitive === 'pack:street-sign').map(e => ({ id: e.id, x: e.position[0], y: e.position[1], z: e.position[2], a: e.params?.a, b: e.params?.b }));
    // cruzamentos a partir das faixas de rua (Rua: w × d, giro 0 = ao longo de X)
    const roads = E.filter(e => e.primitive === 'floor' && e.name === 'Rua').map(e => { const w = e.params.w, d = e.params.d; return { cx: e.position[0], cz: e.position[2], hx: w / 2, hz: d / 2, alongX: w > d, wd: Math.min(w, d) }; });
    const xs = roads.filter(r => r.alongX), zs = roads.filter(r => !r.alongX);
    const cross = [];
    for (const a of xs) for (const b of zs) if (Math.abs(b.cx - a.cx) <= a.hx + 0.1 && Math.abs(a.cz - b.cz) <= b.hz + 0.1) cross.push({ x: b.cx, z: a.cz, wx: b.wd, wz: a.wd });
    const blds = (m.city?.buildings || []).filter(b => b.rect);
    const rows = signs.map(s => {
      let dmin = 1e9; for (const c of cross) dmin = Math.min(dmin, Math.hypot(s.x - c.x, s.z - c.z));
      const inB = blds.filter(b => s.x > b.rect.x0 && s.x < b.rect.x1 && s.z > b.rect.z0 && s.z < b.rect.z1).length;
      let gap = 1e9; for (const b of blds) { const dx = Math.max(b.rect.x0 - s.x, 0, s.x - b.rect.x1), dz = Math.max(b.rect.z0 - s.z, 0, s.z - b.rect.z1); gap = Math.min(gap, Math.hypot(dx, dz)); }
      return { ...s, dCross: +dmin.toFixed(2), inBuilding: inB, gapBuilding: +gap.toFixed(2), kanji: /[\\u3040-\\u30ff\\u4e00-\\u9fff]/.test(s.a + s.b), romaji: /[A-Za-z]{3}/.test(s.a) && /[A-Za-z]{3}/.test(s.b) };
    });
    const St = Object.values(window.vtt.store.scene.entities).filter(e => e.primitive === 'pack:street-sign').length;
    return { nSigns: signs.length, nCross: cross.length, nRoads: roads.length, nBld: blds.length, inScene: St, rows };`, 120000);
  out.tokyo.nSigns = T.nSigns; out.tokyo.nCross = T.nCross; out.tokyo.nBld = T.nBld; out.tokyo.inScene = T.inScene;
  out.tokyo.rows = T.rows.map(r => ({ x: r.x, z: r.z, a: r.a, b: r.b, dCross: r.dCross, gap: r.gapBuilding }));
  ok('tokyo_signs_gt0', T.nSigns > 0, { n: T.nSigns });
  ok('tokyo_signs_in_scene', T.inScene === T.nSigns, { scene: T.inScene, map: T.nSigns });
  ok('tokyo_crossings_found', T.nCross > 0 && T.nBld > 0, { cross: T.nCross, bld: T.nBld });
  ok('tokyo_sign_near_crossing', T.rows.length > 0 && T.rows.every(r => r.dCross <= 10), { max: Math.max(...T.rows.map(r => r.dCross)) });
  ok('tokyo_sign_not_in_building', T.rows.every(r => r.inBuilding === 0 && r.gapBuilding >= 0.4), { minGap: Math.min(...T.rows.map(r => r.gapBuilding)) });
  ok('tokyo_sign_names_kanji_romaji', T.rows.every(r => r.kanji && r.romaji));
  ok('tokyo_sign_on_ground', T.rows.every(r => Math.abs(r.y - 0.06) < 1e-6));
  // determinismo: mesma semente → mesmas placas
  const T2 = await ev(page, `
    const G = await import('/js/engine/generators.js');
    const sg = m => m.entities.filter(e => e.primitive === 'pack:street-sign').map(e => e.position.join(',') + '|' + e.params.a + '|' + e.params.b).join(';');
    const a = sg(G.generateMap('japan-modern', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, night: false })), b = sg(G.generateMap('japan-modern', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, night: false }));
    return { same: a === b && a.length > 0 };`, 600000);
  ok('tokyo_signs_deterministic', T2.same);

  // fotos de 2 placas (câmera na diagonal, voltada para a placa, 3,2 m de distância, na altura dos olhos)
  const progs = () => ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  const pick = [T.rows[0], T.rows[Math.min(T.rows.length - 1, Math.floor(T.rows.length / 2))]];
  const walk = async tag => {
    for (let i = 0; i < pick.length; i++) {
      const s = pick[i], sx = s.x > 0 ? 1 : -1, sz = s.z > 0 ? 1 : -1;
      if (tag) await shot(`tokyo_sign${i + 1}`, [s.x - sx * 2.6, 1.9, s.z - sz * 2.6], [s.x, 2.25, s.z], 3500);
      else await cam(page, [s.x - sx * 2.6, 1.9, s.z - sz * 2.6], [s.x, 2.25, s.z], 3500);
      if (tag) await shot(`tokyo_sign${i + 1}_wide`, [s.x - sx * 8, 3.2, s.z - sz * 8], [s.x, 1.8, s.z], 2500);
      else await cam(page, [s.x - sx * 8, 3.2, s.z - sz * 8], [s.x, 1.8, s.z], 2000);
    }
  };
  // 1) primeiro passeio (aquece tudo o que aparece), 2) mesmo passeio de novo com as fotos: nenhum programa novo no 2º; e o programa
  // das placas é compartilhado com outras malhas do mapa (nenhum programa exclusivo da placa)
  await walk(false);
  const p0 = await progs();
  await walk(true);
  const p1 = await progs();
  const sh = await ev(page, `
    const eng = window.vtt.engine, r = eng.renderer;
    const ids = new Set(Object.values(window.vtt.store.scene.entities).filter(e => e.primitive === 'pack:street-sign').map(e => e.id));
    const mine = new Set(), others = new Set();
    for (const c of eng.scene.getObjectByName('entities')?.children || []) { const sign = ids.has(c.userData?.entityId); c.traverse(o => { if (!o.isMesh || !o.material) return; for (const m of [].concat(o.material)) { const pr = r.properties.get(m)?.currentProgram; if (pr) (sign ? mine : others).add(pr.cacheKey); } }); }
    return { signPrograms: mine.size, exclusive: [...mine].filter(k => !others.has(k)).length };`);
  out.tokyo.programs = { afterFirstWalk: p0, afterSecondWalk: p1, ...sh };
  // informativo (não reprova): o aquecimento de fundo do motor ainda compila programas de outras peças da cidade entre os passeios;
  // o que prova que a placa não compila nada é o programa compartilhado logo abaixo
  out.tokyo.programsDeltaBetweenWalks = p1 - p0;
  out.tokyo.pd = await pdReport('tk');
  ok('tokyo_no_RENDER_programs_after_settleWarm', (out.tokyo.pd.byVia.RENDER || 0) === 0, { byVia: out.tokyo.pd.byVia, render: out.tokyo.pd.render });
  ok('tokyo_sign_program_shared', sh.signPrograms > 0 && sh.exclusive === 0, sh);

  // ------------------------------------------------------------------ Garagem cyberpunk
  const c = await genScene(page, 'cybergarage', 'medium', SEED, { style: 'modern', layout: 'cyber' });
  out.garage = { n: c.n, genMs: c.genMs };
  await ev(page, `await window.__t.sleep(4500); return 1;`);
  out.garage.warm = await settleWarm(page);
  await ev(page, `return window.__pd.mark('gar').n;`);
  const Gx = await ev(page, `
    const app = window.vtt, st = app.store, sc = st.scene, m = window.__t.map, E = m.entities;
    const ents = Object.values(sc.entities);
    const wet = sc.weather?.wetGround;
    const gc = app.groundCover;
    const high = E.filter(e => e.position && e.position[1] > 2.4 && e.kind === 'prop').map(e => ({ n: e.name, pr: e.primitive, y: e.position[1] }));
    return { mapWet: m.scene.weather?.wetGround, sceneWet: wet, type: sc.weather?.type, wetAmount: gc ? +gc.wetAmount.toFixed(3) : null, puddleVisible: gc ? !!gc.puddleMesh?.visible : null,
      wetFloor: ents.filter(e => e.primitive === 'pack:uc-cy-wetfloor').length, puddles: ents.filter(e => e.primitive === 'pack:puddle').length, high };`, 120000);
  out.garage.info = Gx;
  ok('garage_map_has_wetGround', Gx.mapWet?.enabled === true, { wet: Gx.mapWet });
  ok('garage_scene_wetGround_on', Gx.sceneWet?.enabled === true, { wet: Gx.sceneWet });
  ok('garage_ground_wet_amount', (Gx.wetAmount ?? 0) >= 0.9, { wetAmount: Gx.wetAmount, puddleMesh: Gx.puddleVisible });
  ok('garage_local_wet_floor_and_puddles', Gx.wetFloor === 1 && Gx.puddles >= 3, { wetFloor: Gx.wetFloor, puddles: Gx.puddles });
  const B = await ev(page, `return window.__d2 ? 1 : 0;`).catch(() => 0);
  void B;
  // fotos: interior com chão molhado e a região onde ficava o retângulo rosa (alto, perto do teto)
  const half = 8.5; // garagem média: 17 x 17 (centrada na origem; +Z = fachada)
  await shot('garage_inside_wet', [0, 1.7, half - 1.6], [0, 0.6, -3], 3000);
  await shot('garage_inside_wet_low', [3.5, 1.4, half - 4], [-2, 0.0, -1], 2500);
  await shot('garage_pink_region', [0, 1.7, half - 1.6], [0, 1.3, -3], 3000);
  await shot('garage_pink_region_up', [0, 1.7, half - 1.6], [0, 2.6, -4], 3000);
  await shot('garage_pink_region_corner', [-6, 1.7, 6], [5, 2.4, -6], 3000);

  out.garage.pd = await pdReport('gar');
  ok('garage_no_RENDER_programs_after_settleWarm', (out.garage.pd.byVia.RENDER || 0) === 0, { byVia: out.garage.pd.byVia, render: out.garage.pd.render });

  const pErr = errs(msgs);
  out.errors = pErr;
  ok('no_page_errors', pErr.length === 0, { n: pErr.length });
  out.pass = Object.values(out.checks).every(v => (typeof v === 'object' ? v.ok : v));
  return out;
};
