// V8 P-PIPE — folha: criaturas de horror (Enxame de Olhos, Decapitado) em 3 direções + monstros do bestiário com arte doll (paintMonster, o mesmo caminho do token)
// e as medidas do quadro do bestiário (aspecto, escala u/1,25, folga g/1,25). OFF=1 desliga enquadramento e cel-shading ("antes"). Saída: <out>/mons-<NAME>.png
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const FM = await import('/js/characters/framing.js');
    if (${process.env.OFF === '1'}) { FM.PP.frame = false; FM.PP.cel = false; }
    const I = await import('/js/characters/index.js'), HZ = await import('/js/horror/spec.js'), MA = await import('/js/dnd/monsterArt.js'), MO = await import('/js/dnd/monsters.js');
    const U = await import('/js/characters/paint/util.js');
    const H = 360, cells = [], info = [];
    for (const id of ['enxame', 'sem_cabeca', 'mae_aranha']) { const rec = HZ.designToRecipe(HZ.presetById(id).design); for (const d of [0, 2]) { try { cells.push({ cv: I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: H }), n: id + ' d' + d }); } catch (e) { info.push(id + ': ' + e.message); } } }
    const list = (MO.MONSTERS || []).filter(m => m.art && m.art.doll).slice(0, 6);
    for (const m of list) { const asp = MA.artAspect(m); const W = Math.round(H * asp); const cv = document.createElement('canvas'); cv.width = W; cv.height = H; try { MA.paintMonster(cv.getContext('2d'), m, W, H); } catch (e) { info.push(m.id + ': ' + e.message); } cells.push({ cv, n: m.id + ' asp ' + asp.toFixed(3) }); const fr = MA.artFrame(m); info.push(m.id + ' ' + JSON.stringify(fr)); }
    const pad = 6, cw = Math.max(...cells.map(c => c.cv.width)) + pad, per = 7, rows = Math.ceil(cells.length / per);
    const cv = document.createElement('canvas'); cv.width = cw * per; cv.height = (H + 18) * rows; const g = cv.getContext('2d'); g.fillStyle = '#4a4a56'; g.fillRect(0, 0, cv.width, cv.height);
    cells.forEach((c, i) => { const x = (i % per) * cw + (cw - c.cv.width) / 2, y = Math.floor(i / per) * (H + 18) + 18; g.drawImage(c.cv, x, y); g.strokeStyle = 'rgba(255,255,0,.35)'; g.strokeRect(x + .5, y + .5, c.cv.width - 1, H - 1); g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.fillText(c.n, x + 2, y - 5); });
    return { url: cv.toDataURL('image/png'), info, n: cells.length };`, 600000);
  if (!r.ok) throw new Error(r.e);
  const f = `${outDir}/mons-${process.env.NAME || 'x'}.png`;
  writeFileSync(f, Buffer.from(r.r.url.split(',')[1], 'base64'));
  return { pass: r.r.n >= 8, file: f, info: r.r.info };
};
