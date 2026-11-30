// W4 (44) B: prints do rastro de aço (perfil e 3/4), enquadramento no atacante. node run.mjs <base> tests/w4_b_steel_shots.mjs out/w4_b_shots
import { mkdirSync } from 'node:fs';
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';
export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  await joinAsGM(page, base);
  const S = await arena(page, { tokens: [
    { name: 'Espadachim', kind: 'doll', at: [-2, 0, 0], facing: 0, hp: 30 },
    { name: 'Alvo', kind: 'doll', at: [-0.8, 0, 0], facing: Math.PI, hp: 900 },
  ] });
  const atk = S.ids.Espadachim, tgt = S.ids.Alvo;
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(atk)}, 'tpl:espada'); return 1;`);
  await sleep(3500);
  const burst = async (tag, style, n) => {
    await ev(page, `window.vtt.arms.attackTarget(${JSON.stringify(atk)}, ${JSON.stringify(tgt)}, { style: ${JSON.stringify(style)}, noDamage: true, approach: false, visibleRoll: false }); return 1;`);
    await sleep(60);
    for (let i = 0; i < n; i++) await page.screenshot({ path: `${outDir}/${tag}-${i}.png`, clip: { x: 250, y: 120, width: 900, height: 600 } });
    await sleep(1800);
  };
  await look(page, [-1.5, 0, 0], { yaw: 0, dist: 3.8, height: 1.0, ty: 0.9, wait: 1500 });
  await burst('p-slash', 'slash', 6);
  await burst('p-slash2', 'slash', 6);
  await burst('p-thrust', 'thrust', 6);
  await look(page, [-1.5, 0, 0], { yaw: 40, dist: 3.6, height: 1.1, ty: 0.9, wait: 1500 });
  await burst('q-slash', 'slash', 6);
  await burst('q-over', 'overhead', 6);
  return { pass: true };
};
