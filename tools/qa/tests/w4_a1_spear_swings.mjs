// W4 A1 (item 44): golpes reais de lança lateral/por cima (combinações que as armas reais não oferecem, mas o critério 5 cita).
// Avalie com: node tools/qa/tests/w4_a1_ingame_eval.mjs out/w4_a1/spear/diag.json
//   node run.mjs http://localhost:3881 tests/w4_a1_spear_swings.mjs out/w4_a1/spear > out/w4_a1/spear.json
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';
const src = readFileSync(new URL('./w4_diag_anim_ingame.mjs', import.meta.url), 'utf8');
const pageSwing = src.slice(src.indexOf('async function pageSwing'), src.indexOf('async function pageFreeze'));
export default async ({ page, base, outDir, msgs }) => {
  mkdirSync(outDir, { recursive: true });
  await joinAsGM(page, base);
  const S = await arena(page, { tokens: [{ name: 'Espadachim', kind: 'doll', at: [-2, 0, 0], facing: 0, hp: 30 }, { name: 'Alvo', kind: 'doll', at: [-0.8, 0, 0], facing: Math.PI, hp: 900 }] });
  const atk = S.ids.Espadachim, tgt = S.ids.Alvo;
  await look(page, [-1.4, 0, 0], { yaw: 0, dist: 3.4, height: 1.0, ty: 0.9, wait: 1500 });
  const out = { swings: {} };
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(atk)}, 'tpl:lanca'); return 1;`);
  await sleep(3500);
  for (const st of ['slash', 'overhead']) for (const pass of ['cold', 'warm']) {
    out.swings[`tpl:lanca|${st}|${pass}`] = await ev(page, 'return (' + pageSwing.replace('async function pageSwing', 'async function') + ')(' + JSON.stringify({ atk, tgt, style: st, ms: 1500 }) + ')', 30000);
    await sleep(700);
  }
  writeFileSync(`${outDir}/diag.json`, JSON.stringify(out, null, 1));
  return { pass: true };
};
