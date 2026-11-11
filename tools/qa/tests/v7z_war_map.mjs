// V7 pacote Z (item 45) — campo de guerra: gera o mapa pelo mesmo caminho do diálogo, conta o que tem (trincheiras
// com muretas, barricadas, torres, veículos, NPCs de guerra, luzes), tira prints de cima e de meia altura e mede draw
// calls e ms na MESMA rodada contra a cidade moderna (TYPES=war,city). Nenhuma luz nova: lights tem que ser 0.
// TYPES=war,city  SIZE=medium  SEED=4  Q=alta  TAG=x
// pass = sem erro de página, mapa de guerra com NPCs de guerra, muretas, zero luzes e medição de draw calls.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const WAR_ROLES = ['soldier', 'sergeant', 'sniper', 'heavy', 'medic', 'officer', 'beast'];
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPES = (process.env.TYPES || 'war,city').split(',');
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', TAG = process.env.TAG || 'x';
  const out = { SIZE, SEED, Q, TAG, maps: {} };
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); await import('/js/build/themeWar.js'); } catch (err) { console.warn('[t] tema', err.message); } return 1;`, 60000);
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
        n: E.length, genMs: g.genMs, createMs: g.createMs, worstFrame: g.worstFrame, bounds: m.scene.bounds.size, kinds: t.count(E),
        npcs: toks.length, warNpcs: warToks.length, warRoles: roles, warRecipes: warToks.filter(e => e.media?.recipe?.acc?.hat?.id?.startsWith('war_') || e.media?.recipe?.clothes?.armor?.id?.startsWith('war_') || e.media?.recipe?.acc?.back?.id === 'power_pack' || e.media?.recipe?.clothes?.armor?.id === 'war_vest').length,
        walls: E.filter(e => e.kind === 'wall').length, props: props.length, lights: E.filter(e => e.kind === 'light').length,
        vehicles: E.filter(e => e.kind === 'vehicle' || /^veh:/.test(e.primitive || '')).length, emitters: E.filter(e => e.kind === 'emitter').length,
        warProps: props.filter(p => /^pack:(spike-barricade|barricade-wood|watchtower-log|chief-tent|hide-tent|fire-pit|road-chasm|battlement|loot-pile)$/.test(p.primitive || '')).length,
        centre: [cx, cz],
      };`, 600000));
    const row = res.r;
    if (!row) { out.maps[type] = { error: String(res.e || 'falhou').slice(0, 600) }; continue; }
    await page.waitForTimeout(+(process.env.WAIT || 25000));
    const S = row.bounds, cx = row.centre[0], cz = row.centre[1];
    const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 9, cz + S * 0.22, cx, 0, cz - 6] };
    row.views = {};
    for (const [k, c] of Object.entries(VIEWS)) {
      row.views[k] = (await mainEval(page, `const t = window.__t; t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(2500); return await t.measure(120);`, 120000)).r;
      await page.screenshot({ path: `${outDir}/z_${TAG}_${type}_${k}.png` });
    }
    out.maps[type] = row;
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  const w = out.maps.war, c = out.maps.city;
  out.compare = w && c && !w.error && !c.error ? { warCalls: w.views?.top?.calls, cityCalls: c.views?.top?.calls, warMid: w.views?.mid?.calls, cityMid: c.views?.mid?.calls, warCreateMs: w.createMs, cityCreateMs: c.createMs } : null;
  out.pass = !out.errors.length && !!w && !w.error && w.views?.top?.frame != null && w.warNpcs >= 6 && w.walls > 0 && w.lights === 0 && w.warRecipes >= 1;
  return out;
};
