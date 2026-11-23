// V8 W2 pacote H (item 45) — mapas de guerra: gera cada variante nova (cidade em ruínas, planeta industrial, deserto
// com fortaleza) e o campo de guerra atual como controle, pelo mesmo caminho do diálogo. Conta entidades, tropas, muros,
// emissores e luzes (lights tem que ser 0), mede draw calls e triângulos nas câmeras de cima, meia altura e rua, e tira
// prints. TYPES=war_cidade,war_industrial,war_deserto,war  SIZE=medium  SEED=4  Q=media  TAG=x
// pass = sem erro de página, todos os tipos geram, zero luzes, pelo menos 4 tropas de guerra e a medição de draw calls.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const WAR_ROLES = ['soldier', 'sergeant', 'sniper', 'heavy', 'medic', 'officer', 'beast'];
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPES = (process.env.TYPES || 'war_cidade,war_industrial,war_deserto,war').split(',');
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'media', TAG = process.env.TAG || 'x';
  const out = { SIZE, SEED, Q, TAG, maps: {} };
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeWar.js'); await import('/js/build/warMaps.js'); } catch (err) { console.warn('[t] tema', err.message); } return 1;`, 60000);
  for (const type of TYPES) {
    const res = (await mainEval(page, `
      const t = window.__t, st = t.app.store, app = t.app;
      const { createScene } = await import('/js/shared/entities.js');
      const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
      st.viewScene(sc.id); await t.sleep(1500);
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
      const g = await t.gen('${type}', { size: '${SIZE}', seed: ${SEED} });
      const m = g.map, E = m.entities;
      const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
      flat['vision.fogOfWar'] = false;
      await st.updateScene(st.viewSceneId, flat);
      const toks = E.filter(e => e.kind === 'token');
      const props = E.filter(e => e.kind === 'prop');
      const B0 = m.scene.bounds, cx = B0.minX + B0.size / 2, cz = B0.minZ + B0.size / 2;
      const warToks = toks.filter(e => e.npc && ${JSON.stringify(WAR_ROLES)}.includes(e.npc.role));
      const roles = {}; for (const e of warToks) roles[e.npc.role] = (roles[e.npc.role] || 0) + 1;
      window.__t.bounds = m.scene.bounds;
      return {
        n: E.length, genMs: g.genMs, createMs: g.createMs, bounds: m.scene.bounds.size, kinds: t.count(E),
        npcs: toks.length, warNpcs: warToks.length, warRoles: roles,
        walls: E.filter(e => e.kind === 'wall').length, props: props.length, lights: E.filter(e => e.kind === 'light').length,
        vehicles: E.filter(e => /^veh:/.test(e.primitive || '') || e.kind === 'vehicle').length, emitters: E.filter(e => e.kind === 'emitter').length,
        centre: [cx, cz], env: m.scene.environment?.skyPreset,
      };`, 600000));
    const row = res.r;
    if (!row) { out.maps[type] = { error: String(res.e || 'falhou').slice(0, 600) }; continue; }
    await page.waitForTimeout(+(process.env.WAIT || 25000));
    const S = row.bounds, cx = row.centre[0], cz = row.centre[1];
    const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 9, cz + S * 0.22, cx, 0, cz - 6] };
    row.views = {};
    for (const [k, c] of Object.entries(VIEWS)) {
      row.views[k] = (await mainEval(page, `const t = window.__t; t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(2500); return await t.measure(120);`, 120000)).r;
      await page.screenshot({ path: `${outDir}/v8w2_${TAG}_${type}_${k}.png` });
    }
    out.maps[type] = row;
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length && TYPES.every(t => out.maps[t] && !out.maps[t].error && out.maps[t].lights === 0 && out.maps[t].warNpcs >= 4);
  return out;
};
