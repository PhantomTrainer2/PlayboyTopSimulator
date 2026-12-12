// V8 P4: folha de contato das facções — 8 direções × (parado, andando, atacando, morto) por criatura. Saída: <outDir>/x6_p4/sheet_<id>.png
// Env: IDS (lista, padrão enx_zangao,enx_guerreiro,sep_automato), H (altura do quadro, 300), BG (cor de fundo), SUF (sufixo do arquivo), EXTRA=1 (agachado/sentado/subindo), ZOOM=1 (folha ampliada H=620: direções 0-3, parado e andando).
// As animações passam por horrorAnimFor (o mesmo caminho do token em cena).
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { mainEval } from '../lib.mjs';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const ids = (process.env.IDS || 'enx_zangao,enx_guerreiro,sep_automato').split(',');
  const dir = path.join(outDir, 'x6_p4'); mkdirSync(dir, { recursive: true });
  const files = [], errs = [];
  for (const id of ids) {
    const r = await mainEval(page, `
      const I = await import('/js/characters/index.js'), AN = await import('/js/characters/anims.js'), HA = await import('/js/characters/horrorAnims.js'), WC = await import('/js/build/warCreatures.js');
      const rec = WC.warCreatureRecipe(WC.warCreaturePreset(${JSON.stringify(id)}).design);
      const ZOOM = ${process.env.ZOOM === '1'}, H = ZOOM ? 620 : ${+(process.env.H || 300)}, NDIR = ZOOM ? 4 : 8, rows = ZOOM ? [['parado', 'idle', 0], ['andando', 'walk', 0.35]] : [['parado', 'idle', 0], ['andando', 'walk', 0.35], ['correndo', 'run', 0.3], ['atacando', 'attack', 0.45], ['morto', 'death', 1], ...(${process.env.EXTRA === '1'} ? [['agachado', 'crouch', 0.5], ['sentado', 'sit', 0.5], ['subindo', 'climb', 0.4]] : [])];
      const cells = [], errs = [];
      for (const [lab, a0, tt] of rows) {
        const an = HA.horrorAnimFor(rec.horror, a0);
        const D = AN.ANIMS[AN.resolveAnim(an)];
        const fr = tt >= 1 ? D.frames - 1 : Math.floor(D.frames * tt);
        for (let d = 0; d < NDIR; d++) { try { cells.push({ lab, an, d, cv: I.renderFrame(rec, { dir: d, anim: an, frame: fr, height: H }) }); } catch (e) { errs.push(lab + ' d' + d + ': ' + String(e.stack || e).slice(0, 300)); cells.push({ lab, an, d, cv: null }); } }
      }
      const cw = Math.max(...cells.filter(c => c.cv).map(c => c.cv.width)) + 4, ch = H + 16;
      const cv = document.createElement('canvas'); cv.width = cw * NDIR; cv.height = ch * rows.length; const g = cv.getContext('2d');
      g.fillStyle = ${JSON.stringify(process.env.BG || '#6b7078')}; g.fillRect(0, 0, cv.width, cv.height);
      cells.forEach((c, i) => { const col = i % NDIR, row = Math.floor(i / NDIR), x = col * cw + (cw - (c.cv?.width || 0)) / 2, y = row * ch + 14; if (c.cv) g.drawImage(c.cv, x, y); g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.fillText(c.lab + ' (' + c.an + ') d' + c.d, col * cw + 3, row * ch + 11); g.strokeStyle = 'rgba(255,255,0,.25)'; g.strokeRect(col * cw + 0.5, row * ch + 14.5, cw - 1, H - 1); });
      return { url: cv.toDataURL('image/png'), errs };`, 600000);
    if (!r.ok) { errs.push(id + ': ' + r.e); continue; }
    const f = path.join(dir, `sheet_${id}${process.env.SUF || ''}.png`);
    writeFileSync(f, Buffer.from(r.r.url.split(',')[1], 'base64'));
    files.push(f); errs.push(...r.r.errs.map(e => id + ' ' + e));
  }
  return { pass: errs.length === 0, files, errs };
};
