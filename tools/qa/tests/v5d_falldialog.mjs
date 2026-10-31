// V5-D (51): janela do mestre "🤕 Dano de queda" abre, aplica e grava em settings.falls. Print: falls-dialog.png
import { joinAsGM } from '../lib.mjs';
import { ev, sleep } from './v5d_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await ev(page, `window.vtt.actions.fallDialog(); return true;`);
  await sleep(600);
  await page.screenshot({ path: `${outDir}/falls-dialog.png` });
  const r = await ev(page, `
    const w = [...document.querySelectorAll('.window, .win, [class*=window]')].find(x => /Dano de queda/.test(x.textContent));
    if (!w) return { open: false };
    const nums = w.querySelectorAll('input[type=number]'); nums[0].value = '15'; nums[0].dispatchEvent(new Event('input'));
    [...w.querySelectorAll('button')].find(b => /Aplicar/.test(b.textContent)).click();
    await new Promise(r => setTimeout(r, 800));
    return { open: true, falls: window.vtt.store.state.settings.falls };`);
  return { r, pass: r.open && r.falls?.minFt === 15 && r.falls?.on === true, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)) };
};
