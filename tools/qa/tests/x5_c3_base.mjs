// V8 C3 — linha de base (ANTES): lago fundo sem escavar, FPS e screenshots.
import { joinAsGM } from '../lib.mjs';
import { ev, mkScene, fps, cam, sleep } from './x5_c3_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const out = {};
  out.scene = await mkScene(page);
  await cam(page, [14, 9, 16], [0, -0.5, 0]);
  out.fps = await fps(page, 5000);
  await page.screenshot({ path: `${outDir}/base_top.png` });
  await cam(page, [10, 0.4, 12], [0, -1.5, 0]);
  await page.screenshot({ path: `${outDir}/base_side.png` });
  out.programs = out.fps.programs;
  out.pass = true;
  return out;
};
