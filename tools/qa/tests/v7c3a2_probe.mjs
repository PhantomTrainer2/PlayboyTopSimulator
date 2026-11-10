// diagnostico (sem pass): insere "return" em marcos do codigo do teste de rostos para achar o erro
import { mainEval } from '../lib.mjs';
import { readFileSync } from 'node:fs';
export default async ({ page, base }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const src = readFileSync(new URL('./v7c3a2_faces.mjs', import.meta.url), 'utf8');
  const a = src.indexOf('mainEval(page, `') + 16, b = src.indexOf('`, 300000);');
  const body = src.slice(a, b).replace('${JSON.stringify(SET)}', '"few"').replace('${PS}', '300');
  const out = {};
  for (const mark of ['const avg', 'return { n:', 'window.__c3a2 = cv', 'const url']) {
    const i = body.indexOf(mark);
    out[mark] = (await mainEval(page, body.slice(0, i) + '\nreturn "cut";', 120000));
  }
  return out;
};
