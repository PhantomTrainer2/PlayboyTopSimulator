// V7 pacote C3c (item 46, bloco 2): fotos das silhuetas. Linhas = tipos de corpo (valores de BODY_TYPES, com a
// mesma altura da base) e NPCs aleatórios; colunas = direções, parados. Cada boneco é desenhado na altura real
// (altura do corpo / 1,9) com os pés na mesma linha. Os tipos são sem jaqueta (top justo) para ler ombros e cintura.
// AB=snap serve rig.js e catalog.js do snapshot de antes do C3c (scratchpad/c3c_before).
// TAG=antes|depois. Sem pass/fail: é para OLHAR. Saída: <out>/silhuetas-<TAG>.png
// node run.mjs http://localhost:3433 tests/v7c3c_photos.mjs out/v7c3c
import { readFileSync, writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const SNAP = 'C:/Users/gallo/AppData/Local/Temp/claude/1743d0ecca51ceab/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/c3c_before';

export default async ({ page, base, outDir }) => {
  const TAG = process.env.TAG || 'x';
  if (process.env.AB === 'snap') {
    for (const f of ['characters/rig.js', 'characters/catalog.js']) {
      const body = readFileSync(`${SNAP}/${f.replace('characters/', 'characters/')}`, 'utf8');
      await page.context().route(`**/js/${f}`, r => r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
    }
  }
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const HB = { masc: 1.76, andro: 1.7, fem: 1.64 };
    const TYPES = [
      ['Médio', 'masc', 1, { muscle: 0.4, weight: 0.3, shoulders: 0.55, hips: 0.4, waist: 0.4, legs: 0.5, neck: 0.5 }],
      ['Magro', 'masc', 1.03, { muscle: 0.1, weight: 0.05, shoulders: 0.4, hips: 0.35, waist: 0.28, legs: 0.6, neck: 0.42 }],
      ['Atlético', 'masc', 1.03, { muscle: 0.85, weight: 0.12, shoulders: 0.82, hips: 0.32, waist: 0.25, legs: 0.55, neck: 0.65 }],
      ['Robusto', 'masc', 0.98, { muscle: 0.7, weight: 0.75, shoulders: 0.75, hips: 0.62, waist: 0.75, legs: 0.42, neck: 0.72 }],
      ['Curvilíneo', 'fem', 0.95, { muscle: 0.25, weight: 0.45, shoulders: 0.3, hips: 0.85, waist: 0.1, breasts: 0.75, butt: 0.75, legs: 0.5, neck: 0.4 }],
      ['Baixo', 'masc', 0.88, { muscle: 0.4, weight: 0.35, shoulders: 0.5, hips: 0.45, waist: 0.4, legs: 0.35, neck: 0.5 }],
      ['Alto', 'masc', 1.1, { muscle: 0.4, weight: 0.2, shoulders: 0.62, hips: 0.38, waist: 0.4, legs: 0.72, neck: 0.56 }],
    ];
    const recs = [];
    for (const [label, base, hm, b] of TYPES) {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      r.name = label; r.base = base; Object.assign(r.body, b); r.body.height = +(HB[base] * hm).toFixed(2);
      if (base === 'fem') { r.hair.style = 'long'; r.hair.facial = 'none'; }
      r.clothes.outer = { id: 'none' }; r.clothes.top = { id: 'tshirt', color: '#e6e2d8' }; r.clothes.bottom = { id: 'shorts', color: '#2d4f8a' };
      recs.push([label, r]);
    }
    for (const seed of [11, 27, 42, 58]) recs.push(['NPC ' + seed, C.normalize(C.randomRecipe(seed, { era: 'moderno' }))]);
    const DIRS = [0, 1, 2, 4];
    const CW = 190, CH = 360, PAD = 6, LAB = 22, LEFT = 110;
    const out = document.createElement('canvas');
    out.width = LEFT + DIRS.length * (CW + PAD); out.height = recs.length * (CH + PAD + LAB) + 10;
    const g = out.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, out.width, out.height);
    g.font = '14px sans-serif'; g.fillStyle = '#fff';
    recs.forEach(([label, rec], ri) => {
      const y = 10 + ri * (CH + PAD + LAB) + LAB;
      g.fillText(label + ' (' + rec.body.height.toFixed(2) + ' m)', 8, y + 14);
      DIRS.forEach((dir, ci) => {
        const cv = I.renderFrame(rec, { dir, anim: 'idle', frame: 0, height: 900 });
        const dh = CH * rec.body.height / 1.9; // altura real na mesma escala (1,9 m = célula cheia)
        const dw = cv.width * dh / cv.height;
        g.drawImage(cv, LEFT + ci * (CW + PAD) + (CW - dw) / 2, y + CH - dh, dw, dh);
      });
    });
    return out.toDataURL('image/png').split(',')[1];
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  writeFileSync(`${outDir}/silhuetas-${TAG}.png`, Buffer.from(r.r, 'base64'));
  return { pass: true, file: `${outDir}/silhuetas-${TAG}.png` };
};
