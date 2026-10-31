// V5 pacote C — pedido 52 (interface): o slider "Vento aleatório" existe no painel de natureza/vento do mestre e grava
// scene.weather.windRandom (o servidor só aceita do mestre: scene.update tem requireGM). Saída: pass.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const n = await page.evaluate(() => document.querySelectorAll('.sidebar .tab-btn, .sidebar .tabs button, .sidebar [role=tab]').length);
  let found = -1;
  for (let i = 0; i < n && found < 0; i++) {
    await page.evaluate(i => [...document.querySelectorAll('.sidebar .tab-btn, .sidebar .tabs button, .sidebar [role=tab]')][i]?.click(), i);
    await page.waitForTimeout(250);
    if (await page.evaluate(() => [...document.querySelectorAll('.sidebar label, .sidebar .form-row, .sidebar span')].some(e => e.textContent.trim() === 'Vento aleatório'))) found = i;
  }
  let r = null;
  if (found >= 0) {
    r = await mainEval(page, `
      const row = [...document.querySelectorAll('.sidebar *')].find(e => e.children.length && [...e.children].some(c => c.textContent.trim() === 'Vento aleatório') && e.querySelector('input[type=range]'));
      const inp = row.querySelector('input[type=range]');
      inp.value = '0.7'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 1500));
      const W = await import('/js/engine/wind.js');
      return { saved: window.vtt.store.scene.weather?.windRandom, uniform: W.WIND_U.uWindTurb.value };`);
    await page.screenshot({ path: `${outDir}/v5c_ui_vento.png` });
  }
  const o = r?.r || {};
  return { pass: found >= 0 && o.saved === 0.7 && Math.abs(o.uniform - 0.7) < 1e-6, tab: found, r, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
