// X9: folha de contato do centauro (renderFrame, o mesmo caminho do token) — 8 direções × (parado, andando, correndo, atacando, morto).
// Uso: node run.mjs <base> tests/x9_cent_sheet.mjs out/x9_cent   Env: SUF (sufixo; antes/depois), H (altura do quadro, 300), HAIR (cor do cabelo, opcional).
// Saída: <outDir>/cent_sheet<SUF>.png
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { mainEval } from '../lib.mjs';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  mkdirSync(outDir, { recursive: true });
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'), I = await import('/js/characters/index.js'), AN = await import('/js/characters/anims.js');
    const DR = await import('/js/dnd/races.js'), LK = await import('/js/dnd/look.js');
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    let rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); rec.seed = 4242; rec.name = 'c';
    rec = LK.applyRaceLook(rec, DR.resolveRace('centauro', null), { rnd }); rec.clothes.top = { id: 'tshirt', color: '#7a8fb0' };
    if (${JSON.stringify(process.env.HAIR || '')}) rec.hair.color = ${JSON.stringify(process.env.HAIR || '')};
    rec = C.normalize(rec);
    const H = ${+(process.env.H || 300)}, DIRS = ${JSON.stringify((process.env.DIRS || '0,1,2,3,4,5,6,7'))}.split(',').map(Number), NDIR = DIRS.length, ROWSEL = ${JSON.stringify(process.env.ROWS || '')}, rows = [['parado', 'idle', 0], ['andando', 'walk', 0.2], ['andando2', 'walk', 0.7], ['correndo', 'run', 0.3], ['atacando', 'attack', 0.45], ['morto', 'death', 1]].filter(r => !ROWSEL || ROWSEL.split(',').includes(r[1]));
    const cells = [], errs = [];
    for (const [lab, an, tt] of rows) {
      const D = AN.ANIMS[AN.resolveAnim(an)]; const fr = tt >= 1 ? D.frames - 1 : Math.floor(D.frames * tt);
      for (const d of DIRS) { try { cells.push({ lab, an, d, cv: I.renderFrame(rec, { dir: d, anim: an, frame: fr, height: H }) }); } catch (e) { errs.push(lab + ' d' + d + ': ' + String(e.stack || e).slice(0, 300)); cells.push({ lab, an, d, cv: null }); } }
    }
    const cw = Math.max(...cells.filter(c => c.cv).map(c => c.cv.width)) + 4, ch = H + 16;
    const cv = document.createElement('canvas'); cv.width = cw * NDIR; cv.height = ch * rows.length; const g = cv.getContext('2d');
    g.fillStyle = '#6b7078'; g.fillRect(0, 0, cv.width, cv.height);
    cells.forEach((c, i) => { const col = i % NDIR, row = Math.floor(i / NDIR), x = col * cw + (cw - (c.cv?.width || 0)) / 2, y = row * ch + 14; if (c.cv) g.drawImage(c.cv, x, y); g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.fillText(c.lab + ' (' + c.an + ') d' + c.d, col * cw + 3, row * ch + 11); });
    return { url: cv.toDataURL('image/png'), errs, hair: rec.hair.color };`, 600000);
  if (!r.ok) throw new Error(r.e);
  const f = path.join(outDir, `cent_sheet${process.env.SUF || ''}.png`);
  writeFileSync(f, Buffer.from(r.r.url.split(',')[1], 'base64'));
  return { pass: r.r.errs.length === 0, file: f, hair: r.r.hair, errs: r.r.errs };
};
