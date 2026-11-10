// V6 pacote D — depuração rápida: roda o código de DBG (arquivo) na página depois de gerar MAP/SIZE/SEED.
import { readFileSync } from 'node:fs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS, D_HELPERS } from './v6d_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const E = process.env;
  const code = readFileSync(E.DBG, 'utf8');
  const r = await mainEval(page, `
    ${T_HELPERS} ${D_HELPERS}
    const T = window.__t, app = T.app, st = app.store;
    ${E.MAP ? `await T.quality('${E.Q || 'high'}'); const g = await T.gen('${E.MAP}', { size: '${E.SIZE || 'small'}', seed: '${E.SEED || 1}' });` : ''}
    ${code}
  `, 600000);
  if (E.SHOT) await page.screenshot({ path: `${outDir}/${E.SHOT}.png` });
  return { pass: !!r.ok, r: r.ok ? r.r : r.e, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
