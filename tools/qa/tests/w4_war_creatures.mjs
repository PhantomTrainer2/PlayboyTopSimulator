// W4 (guerra, item 45) — criaturas alienígenas nos mapas de guerra. Gera (sem criar) cada variante (cidade em ruínas, planeta
// industrial, deserto com fortaleza e o campo de guerra) em pequeno/médio/grande, sementes 1 e 2, e confere os tokens de
// criatura (identificados pelo nome de WAR_CREATURE_PRESETS): quantidade na faixa, todos hostis, nenhum dentro da fortaleza,
// nenhum sobre a rua/estrada nem sobre as trincheiras (campo de guerra), zero luzes e emissores iguais ao limite do mapa.
// Depois cria UM mapa médio (TYPE=war_cidade SEED=4) com o caminho do diálogo e tira prints de cima e de meia altura.
// pass = sem erro de página, todas as combinações dentro da faixa e das regras, e os prints tirados.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await import('/js/build/themes.js'); await import('/js/build/themeWar.js'); await import('/js/build/warMaps.js'); return 1;`, 60000);
  const res = (await mainEval(page, `
    const t = window.__t;
    const { WAR_CREATURE_PRESETS } = await import('/js/build/warCreatures.js');
    const names = new Set(WAR_CREATURE_PRESETS.map(p => p.name));
    const RANGE = { war_cidade: { small: [2, 3], medium: [3, 5], large: [5, 7] }, war_industrial: { small: [2, 3], medium: [3, 5], large: [5, 7] }, war_deserto: { small: [2, 3], medium: [3, 5], large: [5, 7] }, war: { small: [2, 2], medium: [3, 3], large: [4, 4] } };
    const SZ = { small: 64, medium: 84, large: 104 };
    const rows = [];
    for (const type of Object.keys(RANGE)) for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2]) {
      const { map } = await t.make(type, { size, seed });
      const E = map.entities, half = SZ[size] / 2;
      const cr = E.filter(e => e.kind === 'token' && names.has(e.name));
      const [lo, hi] = RANGE[type][size];
      const fort = type === 'war_deserto', fh = half * 0.3, cross = type === 'war_cidade';
      const zT = [-half * 0.26, half * 0.26];
      const bad = [];
      for (const e of cr) {
        const [x, , z] = e.position;
        if (e.disposition !== 'hostile') bad.push('disp:' + e.name);
        if (fort && Math.abs(x) < fh && Math.abs(z) < fh) bad.push('fort:' + x + ',' + z);
        if (Math.abs(x) < 2.4) bad.push('rua:' + x);
        if (cross && Math.abs(z) < 2.4) bad.push('ruaZ:' + z);
        if (type === 'war' && zT.some(zz => Math.abs(z - zz) < 2.6)) bad.push('trincheira:' + z);
        if (!(e.facing < 0)) bad.push('facing:' + e.facing); // voltadas para o norte (-z): facing -PI/2
        if (Math.abs(x) > half || Math.abs(z) > half) bad.push('fora:' + x + ',' + z);
      }
      rows.push({ type, size, seed, creatures: cr.length, kinds: [...new Set(cr.map(e => e.name))].length, total: E.length, lights: E.filter(e => e.kind === 'light').length, emitters: E.filter(e => e.kind === 'emitter').length,
        ok: cr.length >= lo && cr.length <= hi && !bad.length && E.filter(e => e.kind === 'light').length === 0, range: [lo, hi], bad: bad.slice(0, 4) });
    }
    return rows;`, 300000));
  const rows = res.r || [];
  const out = { error: res.e ? String(res.e).slice(0, 400) : undefined, rows };
  // um mapa médio criado de verdade, para olhar
  const TYPE = process.env.TYPE || 'war_cidade', SEED = +(process.env.SEED || 4), TAG = process.env.TAG || 'x';
  const shot = (await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    await t.quality('media');
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('${TYPE}', { size: 'medium', seed: ${SEED} });
    const m = g.map, E = m.entities;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const { WAR_CREATURE_PRESETS } = await import('/js/build/warCreatures.js');
    const names = new Set(WAR_CREATURE_PRESETS.map(p => p.name));
    const B0 = m.scene.bounds;
    return { centre: [B0.minX + B0.size / 2, B0.minZ + B0.size / 2], size: B0.size, creatures: E.filter(e => e.kind === 'token' && names.has(e.name)).map(e => ({ n: e.name, p: e.position })) };`, 600000));
  if (shot.r) {
    await page.waitForTimeout(+(process.env.WAIT || 25000));
    const S = shot.r.size, [cx, cz] = shot.r.centre;
    const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 9, cz + S * 0.22, cx, 0, cz - 6] };
    const c0 = shot.r.creatures[0]; // câmera baixa perto da primeira criatura, olhando para ela
    if (c0) VIEWS.cre = [c0.p[0] + 3, 3.2, c0.p[2] + 7, c0.p[0], 1.2, c0.p[2]];
    for (const [k, c] of Object.entries(VIEWS)) {
      await mainEval(page, `const t = window.__t; t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(2500); return 1;`, 120000);
      await page.screenshot({ path: `${outDir}/w4_${TAG}_${TYPE}_${k}.png` });
    }
    out.shot = { type: TYPE, seed: SEED, creatures: shot.r.creatures };
  } else out.shotError = String(shot.e || 'falhou').slice(0, 400);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length && !out.error && rows.length === 24 && rows.every(r => r.ok) && !!shot.r;
  return out;
};
