// V6 item 14 — d10 mostra "10" (não "0"); o d100 continua 00..90 + 0..9; rolagens 3D de d10 e d100 funcionam.
import { joinAsGM, mainEval } from '../lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const G = await import('/js/engine/dice/diceGeometry.js');
    const M = await import('/js/engine/dice/diceMesh.js');
    const cv = M.drawAtlas('d10', { bg: '#222', fg: '#fff', mode: 'color' });
    cv.style.cssText = 'position:fixed;left:10px;top:60px;width:500px;z-index:99999;border:2px solid red';
    document.body.append(cv);
    const app = window.vtt;
    const before = app.store.state.chat?.length ?? 0;
    await app.rollFormula('1d10', { flavor: 'qa d10' });
    await app.rollFormula('1d100', { flavor: 'qa d100' });
    await new Promise(r => setTimeout(r, 6000));
    return { d10: G.getDieShape('d10').labels, d10u: G.getDieShape('d10u').labels, d10t: G.getDieShape('d10t').labels, kinds100: G.kindsForSides(100) };
  `, 90000);
  await page.screenshot({ path: `${outDir}/d10.png` });
  const ok = r.ok && r.r.d10.includes('10') && !r.r.d10.includes('0') && r.r.d10u.includes('0') && r.r.d10t.includes('00');
  return { r, pass: !!ok };
};
