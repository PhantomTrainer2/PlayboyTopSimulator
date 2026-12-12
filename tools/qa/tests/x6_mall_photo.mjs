// X6 (6.2.7) — foto da fonte luminosa no átrio/praça do shopping AVULSO (térreo). Saída: out/x6_estab/shopping-avulso-*.png
import { boot, gen, setTime, cam, sleep, ev } from './x5_ub_lib.mjs';
export default async ({ page, base, outDir }) => {
  const size = process.env.SIZE || 'medium';
  await boot(page, base, process.env.Q || 'high');
  const out = { shots: [] };
  const shot = async name => { const f = `${outDir}/${name}.png`; await page.screenshot({ path: f }); out.shots.push(f); };
  await gen(page, 'mall', { size, seed: 2, night: false, style: 'modern' });
  const f = await ev(page, `const G = await import('/js/engine/generators.js'); const m = G.generateMap('mall', { size: '${size}', seed: 2, night: false, style: 'modern' }); const e = m.entities.find(q => q.primitive === 'pack:mall-fountain' && q.name === 'Fonte'); const l = m.entities.find(q => q.name === 'Luz da fonte'); return { pos: e && e.position, light: !!l };`);
  out.fountain = f;
  if (!f.pos) { out.pass = false; return out; }
  await setTime(page, 14);
  await cam(page, [f.pos[0] + 5.5, 2.0, f.pos[2] + 5.5], [f.pos[0], 0.9, f.pos[2]], 2600); await shot('shopping-avulso-fonte-dia');
  await setTime(page, 22);
  await cam(page, [f.pos[0] + 5.5, 2.0, f.pos[2] + 5.5], [f.pos[0], 0.9, f.pos[2]], 2600); await shot('shopping-avulso-fonte-noite');
  out.pass = out.shots.length === 2 && f.light;
  return out;
};
