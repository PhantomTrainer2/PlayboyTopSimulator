// V8 pacote G5 (easter eggs, 22 personagens de série): folha de conferência do boneco de cada personagem.
// Modelo: v8w2_G_sheet.mjs. Para cada id de npc/eggCatalog.js renderiza (via npc/easterEggs.js eggRecipe):
// frente e ¾ de corpo inteiro + frente e ¾ do retrato (cabeça). Confere 0 células em branco (pixels com alfa > 0).
// Env: TAG=nome (sufixo dos arquivos) | H=altura do corpo em px (padrão 300) | PER=linhas por folha (padrão 8)
//      ONLY=ids separados por vírgula (padrão: todos os 22)
// Saída: <outDir>/g5-<TAG>-<n>.png e o resultado JSON (blank = células vazias, errors = erros de página).
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const TAG = process.env.TAG || 'x', H = +(process.env.H || 300), PER = +(process.env.PER || 8), ONLY = process.env.ONLY || '';
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const { EGG_CHARS, EGG_SERIES } = await import('/js/npc/eggCatalog.js');
    const { eggRecipe } = await import('/js/npc/easterEggs.js');
    const H = ${H}, PER = ${PER}, ONLY = ${JSON.stringify(ONLY)};
    const ids = ONLY ? ONLY.split(',') : Object.keys(EGG_CHARS);
    const W = Math.round(H * 0.72), PS = Math.round(H * 0.8), pad = 6, lab = 16;
    const alphaCount = cv => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; };
    const blank = [], rows = [];
    for (const id of ids) {
      const rec = eggRecipe(id, C);
      const cells = [
        I.renderFrame(rec, { dir: 0, anim: 'idle', height: H }),
        I.renderFrame(rec, { dir: 1, anim: 'idle', height: H }),
        I.renderPortrait(rec, PS),
        I.renderPortrait(rec, PS, { theta: Math.PI / 4 }),
      ];
      cells.forEach((cv, j) => { if (!cv || alphaCount(cv) < 50) blank.push(id + ':' + ['frente', 'tres_quartos', 'retrato', 'retrato_3q'][j]); });
      rows.push({ id, label: (EGG_CHARS[id]?.name || id) + ' [' + id + ']', cells });
    }
    const sheets = [];
    for (let s = 0; s < rows.length; s += PER) {
      const part = rows.slice(s, s + PER);
      const cw = W * 2 + PS * 2 + 24, chh = H + lab + pad;
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = part.length * chh;
      const g = cv.getContext('2d');
      part.forEach((row, j) => {
        const y = j * chh;
        const gr = g.createLinearGradient(0, y, 0, y + chh); gr.addColorStop(0, '#7f9a74'); gr.addColorStop(1, '#5d6f55');
        g.fillStyle = gr; g.fillRect(0, y, cw, chh);
        g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(row.label, 6, y + 13);
        const xs = [0, W, 2 * W + 12, 2 * W + 12 + PS];
        row.cells.forEach((c, i) => { const isP = i >= 2; g.drawImage(c, xs[i], y + lab + (isP ? (H - PS) / 2 : 0), isP ? PS : W, isP ? PS : H); });
      });
      sheets.push(cv.toDataURL('image/png'));
    }
    window.__g5sheets = sheets;
    return { n: rows.length, sheets: sheets.length, blank };`, 300000);
  if (!r.ok) throw new Error(r.e);
  const files = [];
  for (let i = 0; i < r.r.sheets; i++) {
    const url = (await mainEval(page, `return window.__g5sheets[${i}];`, 60000)).r.split(',')[1];
    const f = `${outDir}/g5-${TAG}-${i + 1}.png`;
    writeFileSync(f, Buffer.from(url, 'base64'));
    files.push(f);
  }
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { n: r.r.n, files, blank: r.r.blank, errors, pass: !errors.length && r.r.n > 0 && r.r.blank.length === 0 };
};
