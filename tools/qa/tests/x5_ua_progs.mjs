// V8 (U-A) — lista os programas de shader (nome + chave) de dia e de noite, para comparar ORIG=1 x novo (diagnóstico do A/B de programas).
import { boot, genCity, cam, setTime, ev } from './x5_ua_lib.mjs';
import fs from 'node:fs';
export default async ({ page, base, outDir }) => {
  await boot(page, base, process.env.Q || 'high');
  const g = await genCity(page, { size: 'medium', seed: 1 }, { settle: 4000 });
  const b = g.box, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const views = [[[cx, 2.4, cz + 30], [cx, 3, cz]], [[cx + 40, 60, cz + 60], [cx, 0, cz]]];
  const dump = () => ev(page, `return window.vtt.engine.renderer.info.programs.map(p => ({ name: p.name, key: String(p.cacheKey) }));`);
  const out = { orig: !!process.env.ORIG };
  for (const v of views) await cam(page, v[0], v[1], 2500);
  out.day = await dump();
  await setTime(page, 22);
  for (const v of views) await cam(page, v[0], v[1], 2500);
  out.night = await dump();
  fs.writeFileSync(`${outDir}/progs${process.env.ORIG ? '_orig' : '_new'}.json`, JSON.stringify(out));
  out.day = out.day.length; out.night = out.night.length; out.pass = true;
  return out;
};
