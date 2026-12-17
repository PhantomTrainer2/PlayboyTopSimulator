// V9 (1.1b) — quanto custa CADA distância, na mesma cena e sessão (só cityLod.set entre medidas): base = jogo de hoje (phase A em outra carga),
// min = protótipo com as distâncias antigas (só paredes/casca/escada passam a ficar) e depois uma mudança por vez. Env: MAPS PRESETS N VARS=nome,nome
import path from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { ev, openMap, serve, Y_HELPERS } from './y9_walls_lib.mjs';
import { FILES, SWAPS } from './y9_proto_swaps.mjs';
import { load, setPreset, measure } from './y9_walls_cost.mjs';
const OLD = { near: 26, inFar: 24, door: 60, small: 110, veh: 150, inShadow: true };
const VARS = {
  min: OLD, semOtim: { ...OLD, inShadow: false }, porta160: { ...OLD, door: 160 }, pequeno200: { ...OLD, small: 200 }, carro300: { ...OLD, veh: 300 }, recheio32: { ...OLD, near: 32 }, dentro40: { ...OLD, inFar: 40 },
  alta: { near: 30, inFar: 34, door: 160, small: 200, veh: 300, inShadow: true }, ultra: { near: 36, inFar: 44, door: 220, small: 300, veh: 450, inShadow: true }, min2: OLD,
};
// alcance da grama (muda na hora, mesmo material): o 1º valor é o de hoje
const GR = { media: [60, 75, 90], alta: [80, 95, 110, 125], ultra: [100, 115, 130] };
const MAPS = (process.env.MAPS || 'city').split(','), PRESETS = (process.env.PRESETS || 'alta').split(','), N = Number(process.env.N || 60), LIST = process.env.VARS ? process.env.VARS.split(',') : Object.keys(VARS);
export default async ({ page, base, outDir, msgs }) => {
  const res = {}; mkdirSync(path.resolve(outDir), { recursive: true }); const save = () => writeFileSync(path.join(outDir, 'y9_matrix.json'), JSON.stringify(res, null, 1));
  for (const map of MAPS) {
    const R = res[map] = {};
    try {
      await page.unrouteAll?.().catch(() => 0);
      R.open = await openMap(page, base, map, { preset: PRESETS[0], extra: /hospital|mall/.test(map) ? { style: 'modern' } : {} });
      const room = new URL(page.url()).searchParams.get('room'), sid = await ev(page, 'return window.vtt.store.viewSceneId;');
      for (const p of PRESETS) { await setPreset(page, p); (R[p] ||= {}).hoje = await measure(page, N); save(); }
      await serve(page, FILES, SWAPS); R.load = await load(page, base, room, sid, R.open.have, R.open.bounds);
      for (const p of PRESETS) {
        await setPreset(page, p);
        for (const v of LIST) { await ev(page, `window.vtt.cityLod.set(${JSON.stringify(VARS[v])}); await window.__t.sleep(800); return 1;`); R[p][v] = await measure(page, N); save(); }
        for (const r of [...(GR[p] || []), (GR[p] || [])[0]].filter(Boolean)) { await setPreset(page, p, { grassRadius: r }); const k = 'grama' + r; R[p][R[p][k] ? k + 'b' : k] = await measure(page, N); save(); }
      }
      await page.unrouteAll?.().catch(() => 0); await load(page, base, room, sid, R.open.have, R.open.bounds);
      for (const p of PRESETS) { await setPreset(page, p); R[p].hoje2 = await measure(page, N); save(); }
    } catch (e) { R.error = String(e.stack || e).slice(0, 900); }
    save();
  }
  return { ok: Object.values(res).every(r => !r.error), errors: Object.values(res).map(r => r.error).filter(Boolean), msgs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
