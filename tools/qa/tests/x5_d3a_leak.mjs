// V8 (D3a) — vazamento de chaves de cena: gera a vila medieval e, na MESMA cena, uma torre/castelo; lê grid.baseOpacity e
// environment.sunKelvin/skyColor/sunElevationMax depois de cada geração (como o diálogo: updateScene achatado).
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';

export default async ({ page, base, msgs }) => {
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  const read = `const s = window.vtt.store.scene; return { baseOpacity: s.grid?.baseOpacity ?? null, sunKelvin: s.environment?.sunKelvin ?? null, skyColor: s.environment?.skyColor ?? null, sunElevationMax: s.environment?.sunElevationMax ?? null, layers: s.weather?.layers ?? null };`;
  const out = { steps: [] };
  for (const [type, opts] of [['village', { size: 'small', seed: 3 }], ['tower', { size: 'small', seed: 3 }], ['castle', { size: 'small', seed: 3 }]]) {
    try { await ev(page, `await __t2.clear(); await __t2.gen(${JSON.stringify(type)}, ${JSON.stringify(opts)}); return 1;`, 300000); } catch (e) { out.steps.push({ type, err: String(e).slice(0, 200) }); continue; }
    out.steps.push({ type, ...(await ev(page, read)) });
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  const after = out.steps.filter(s => s.type !== 'village' && !s.err);
  out.leak = after.some(s => s.baseOpacity === 0 || s.sunKelvin === 3200);
  out.pass = !out.leak && !out.errors.length;
  return out;
};
