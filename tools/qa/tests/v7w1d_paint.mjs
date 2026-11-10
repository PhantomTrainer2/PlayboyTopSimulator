// V7 W1d — grade de retratos dos funcionários novos (avental, gorro de cozinheiro/padeiro, colete, lenço, boné).
// Sem pass/fail de visual: pass = a grade saiu sem erro de página. OLHE o PNG (saída: outDir/service_grid.png).
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const roles = ['cook', 'baker', 'butcher', 'barista', 'cashier', 'waiter'];
  const views = [-0.45, 0.6, 2.6];
  const r = await mainEval(page, `
    const { paintPortrait } = await import('/js/characters/painter.js');
    const { serviceRecipe } = await import('/js/characters/serviceOutfits.js');
    const roles = ${JSON.stringify(roles)}, views = ${JSON.stringify(views)};
    const S = 220;
    const c = document.createElement('canvas'); c.width = S * views.length; c.height = S * roles.length;
    const g = c.getContext('2d'); g.fillStyle = '#3a3646'; g.fillRect(0, 0, c.width, c.height);
    roles.forEach((role, i) => {
      const rec = serviceRecipe(role, 11 + i * 7, role);
      views.forEach((th, j) => {
        const l = document.createElement('canvas'); l.width = l.height = S;
        paintPortrait(l, rec, S, { theta: th });
        g.drawImage(l, j * S, i * S);
      });
      g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(role, 4, i * S + 14);
    });
    return c.toDataURL('image/png');
  `, 120000);
  if (!r.ok) return { pass: false, err: r.e };
  writeFileSync(outDir + '/service_grid.png', Buffer.from(r.r.split(',')[1], 'base64'));
  const errors = msgs.filter(m => /error/i.test(m)).slice(0, 10);
  return { pass: !errors.length, errors, png: outDir + '/service_grid.png' };
};
