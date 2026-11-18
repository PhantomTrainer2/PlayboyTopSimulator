// Cyber 8: sonda de geração (sem caminhada): gera o cyberpunk com SEED/SIZE e mede o tempo. Usada para achar travamentos.
// Uso: SEED=6 SIZE=large node run.mjs http://localhost:3680 tests/c8_gen_probe.mjs out/c8
import { joinAsGM } from '../lib.mjs';
import { ev, setup } from './v5s_lib.mjs';

export default async ({ page, base, msgs }) => {
  const SEED = Number(process.env.SEED || 4), SIZE = process.env.SIZE || 'large';
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const t0 = Date.now();
  const r = await ev(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const t1 = performance.now();
    let m;
    try { m = generateMap('cyberpunk', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, night: true }); }
    catch (e) { return { genError: String(e.stack || e).slice(0, 600) }; }
    const genMs = Math.round(performance.now() - t1);
    if (${process.env.CREATE === "1" ? "true" : "false"}) { const t2 = performance.now(); let k = 0; for (let i = 0; i < m.entities.length; i += 400) { await st.createEntities(m.entities.slice(i, i + 400)); k = i; } return { genMs, createMs: Math.round(performance.now() - t2), n: m.entities.length, ultimo: k }; }
    return { genMs, n: m.entities.length, fire: m.entities.filter(e => e.primitive === 'pack:cy-fire-escape').length, walk: m.entities.filter(e => e.primitive === 'pack:cy-walkway').length, stalls: m.entities.filter(e => e.primitive === 'pack:street-stall').length };`, 600000);
  return { seed: SEED, size: SIZE, wallMs: Date.now() - t0, r, errors: msgs.filter(m => /pageerror/i.test(m)).slice(0, 5) };
};
