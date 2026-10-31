// Sonda de diagnóstico do pacote S: entra como mestre, (opcional) gera uma vila com água W, roda o código do
// arquivo CODE (corpo de função async com `app`) e tira um print. Uso: CODE=arquivo.js W=island Q=ultra node run.mjs …
import fs from 'node:fs';
import { joinAsGM } from '../lib.mjs';
import { ev, setup, genWithWater, errorsOf } from './v5s_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = {};
  if (process.env.W) out.gen = await genWithWater(page, process.env.MAP || 'village', process.env.W, 7);
  const code = fs.readFileSync(process.env.CODE, 'utf8');
  out.r = await ev(page, `const app = window.vtt; ${code}`, 240000);
  await page.screenshot({ path: `${outDir}/probe.png` });
  out.errors = errorsOf(msgs);
  return out;
};
