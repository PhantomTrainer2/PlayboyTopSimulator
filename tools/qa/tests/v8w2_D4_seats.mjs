// V8 W2 D4 (assentos por cultura): gera o restaurante com cada cultura (CULTURES) e cada semente (SEEDS) e conta
// clientes sentados (pose 'sit' ligada a cadeira, ou 'sit_floor' na almofada). Só geração, sem criar cena.
// Env: SIZE (padrão medium), SEEDS (ex.: 1,2,3,4,5), CULTURES (ex.: japanese,arab,chinese,italian).
// Ex.: SEEDS=1,2,3,4,5 node run.mjs http://localhost:3710 tests/v8w2_D4_seats.mjs out/d4
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'medium';
  const SEEDS = (process.env.SEEDS || '1,2,3,4,5').split(',').map(Number);
  const CULTURES = (process.env.CULTURES || 'japanese,arab,chinese,italian,mexican,brazilian,modern').split(',');
  const r = await mainEval(page, `
    const t = window.__t; const G = await t.mods();
    const out = {};
    for (const cul of ${JSON.stringify(CULTURES)}) {
      const rows = [];
      for (const seed of ${JSON.stringify(SEEDS)}) {
        try {
          const m = G.generateMap('restaurant', { size: '${SIZE}', seed, style: 'modern', culture: cul });
          const ents = m.entities || [];
          const tok = ents.filter(e => e.kind === 'token' && e.npc);
          const sit = tok.filter(e => e.pose === 'sit').length, floor = tok.filter(e => e.pose === 'sit_floor').length;
          const seatsLinked = tok.filter(e => e.pose === 'sit' && e.furniture?.id && ents.some(x => x.id === e.furniture.id)).length;
          rows.push({ seed, n: ents.length, npc: tok.length, sit, sit_floor: floor, linked: seatsLinked, cushions: ents.filter(e => e.primitive === 'pack:floor-cushion').length });
        } catch (err) { rows.push({ seed, error: String(err.message || err).slice(0, 160) }); }
      }
      out[cul] = rows;
    }
    return out;
  `, 900000);
  const out = r.r || {};
  if (!Object.keys(out).length) return { pass: false, e: String(r.e || '').slice(0, 400) };
  const summary = {};
  for (const [cul, rows] of Object.entries(out)) {
    const ok = rows.filter(x => !x.error);
    const sum = k => ok.reduce((a, x) => a + (x[k] || 0), 0);
    summary[cul] = { seeds: rows.map(x => (x.error ? 'ERR' : (x.sit + x.sit_floor))), seated_total: sum('sit') + sum('sit_floor'), linked: sum('linked'), errors: rows.filter(x => x.error).length };
  }
  return { pass: Object.values(summary).every(s => s.errors === 0), size: SIZE, seeds: SEEDS, summary, detail: out };
};
