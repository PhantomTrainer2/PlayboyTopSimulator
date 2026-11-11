import { writeFileSync } from 'node:fs';
// V7 face9: folha das miniaturas do criador (aba Rosto) com o MESMO caminho da UI: faceWithPreset(faceThumbRef(sexo), id, 4242)
// desenhado por paintPortrait no tamanho THUMB (96 px). Saídas em <out>/: thumbs-{masc,fem}-96x2.png (ampliada ×2, com nome)
// e thumbs-{masc,fem}-256.png (mesma pose a 256 px, para ver o traço). Sem pass/fail estético: é para OLHAR.
// node run.mjs http://localhost:3502 tests/v7face9_thumbs.mjs out/v7face9
import { mainEval } from '../lib.mjs';

const THUMB = 96;

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const P = await import('/js/characters/painter.js');
    const THUMB = ${THUMB};
    const sheet = (sex, size, scale) => {
      const cols = 8, pad = 4, lab = 14 * scale / 2 + 2, cell = size * scale;
      const rows = Math.ceil(C.FACE_PRESETS.length / cols);
      const cv = document.createElement('canvas');
      cv.width = cols * (cell + pad); cv.height = rows * (cell + pad + lab);
      const g = cv.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, cv.width, cv.height);
      g.font = (11 * scale / 2) + 'px sans-serif'; g.fillStyle = '#fff'; g.imageSmoothingEnabled = true;
      C.FACE_PRESETS.forEach((p, i) => {
        const c = document.createElement('canvas'); c.width = size; c.height = size;
        P.paintPortrait(c, C.faceWithPreset(C.faceThumbRef(sex), p.id, 4242), size, { theta: -0.15 });
        const x = (i % cols) * (cell + pad), y = Math.floor(i / cols) * (cell + pad + lab);
        g.fillText(p.id, x + 2, y + 11 * scale / 2);
        g.drawImage(c, x, y + lab, cell, cell);
      });
      return cv.toDataURL('image/png').split(',')[1];
    };
    return {
      masc96: sheet('masc', THUMB, 2), fem96: sheet('fem', THUMB, 2),
      masc256: sheet('masc', 256, 1), fem256: sheet('fem', 256, 1),
      n: C.FACE_PRESETS.length,
    };
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const files = [];
  for (const [k, v] of Object.entries(r.r)) {
    if (k === 'n') continue;
    const p = `${outDir}/thumbs-${k.replace('96', '-96x2').replace('256', '-256')}.png`;
    writeFileSync(p, Buffer.from(v, 'base64'));
    files.push(p);
  }
  return { pass: r.r.n === 32, n: r.r.n, files };
};
