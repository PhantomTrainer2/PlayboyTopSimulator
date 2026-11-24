// V8 fv 3 (G10): folha de conferência do rosto fv 3 (mesma base do G_sheet, força face.fv = 3 depois do normalize). Env: PRE=ids de rosto (vírgula) | HAIR=estilos de cabelo | HAT=id de chapéu (opcional) | H=altura do boneco (padrão 448; 64 para checar o piso do lábio)
// MODE=face (linhas = presets; base pelo sexo do preset) | hair (linhas = estilos; rosto 'oval_comum').
// Colunas: frente, ¾, perfil, costas. TAG para o nome. Saída: <out>/g-<TAG>-H<H>.png (cabeça e busto, ×2) e contagem de pixels da cor do lábio por célula (lipPixelsPerCell)
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const MODE = process.env.MODE || 'face';
const PRE = (process.env.PRE || 'doce,durao,rude,magro,bruto,olhar_vivo').split(',');
const HAIR = (process.env.HAIR || 'curly_short,cyber_undercut,afro').split(',');
const HAT = process.env.HAT || '';
const SEED = +(process.env.SEED || 4242);
const TAG = process.env.TAG || 'x';
const H = +(process.env.H || 448);
const KZ = +(process.env.KZ || 2); // ampliação da folha (debug de lábio)
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    globalThis.__NOTL = ${process.env.NOTL ? 'true' : 'false'};
    const SKIN = ${JSON.stringify(process.env.SKIN || '')};
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const MODE = ${JSON.stringify(MODE)}, PRE = ${JSON.stringify(PRE)}, HAIR = ${JSON.stringify(HAIR)}, HAT = ${JSON.stringify(HAT)}, SEED = ${SEED}, H = ${H};
    const rows = [];
    const items = MODE === 'face' ? PRE.map(p => ({ label: p, pid: p, hair: 'buzz' })) : HAIR.map(h => ({ label: h, pid: 'oval_comum', hair: h }));
    for (const it of items) {
      const cells = [];
      for (const d of [0, 1, 2, 4]) {
        const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
        const P = C.FACE_PRESETS.find(p => p.id === it.pid);
        r.name = it.label; r.seed = SEED; r.base = P && P.sex === 'fem' ? 'fem' : 'masc';
        r.hair.style = it.hair; r.acc.hat = HAT ? { id: HAT, color: '#2e3038' } : { id: 'none', color: '#1e1f24' }; r.clothes.outer = { id: 'none' };
        if (SKIN) r.body.skin = SKIN;
        C.faceV2(r, SEED, null, { presetId: it.pid }); const rec = C.normalize(r); rec.face.fv = 3;
        cells.push(I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: H }));
      }
      rows.push({ label: it.label, cells });
    }
    const topOf = cv => { const w = cv.width, h = cv.height; const d = cv.getContext('2d').getImageData(0, 0, w, h).data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) return y; return 0; };
    let y0 = Infinity; for (const row of rows) for (const cv of row.cells) y0 = Math.min(y0, topOf(cv));
    const crop = cv => { const w = cv.width, h = cv.height; const c = document.createElement('canvas'); const k = ${KZ}; const sh = h * 0.36; c.width = Math.round(w * 0.4 * k); c.height = Math.round(sh * k); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(cv, w * 0.3, Math.max(0, y0 - 4), w * 0.4, sh, 0, 0, c.width, c.height); return c; };
    const cw = crop(rows[0].cells[0]).width, ch = crop(rows[0].cells[0]).height, pad = 6, lab = 16;
    const sh = document.createElement('canvas'); sh.width = 4 * (cw + pad) + 90; sh.height = rows.length * (ch + pad + lab);
    const g = sh.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, sh.width, sh.height); g.fillStyle = '#fff'; g.font = '12px sans-serif';
    rows.forEach((row, i) => { const y = i * (ch + pad + lab); g.fillText(row.label + '  (frente, ¾, perfil, costas)', 2, y + 12); row.cells.forEach((cv, j) => g.drawImage(crop(cv), j * (cw + pad), y + lab)); });
    const LIPN = cv => { const w = cv.width, h = cv.height; const d = cv.getContext('2d').getImageData(Math.round(w * 0.28), Math.round(h * 0.02), Math.round(w * 0.44), Math.round(h * 0.36)).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && Math.abs(d[i] - 194) + Math.abs(d[i + 1] - 96) + Math.abs(d[i + 2] - 92) < 40) n++; return n; };
    return { png: sh.toDataURL('image/png').split(',')[1], lips: rows.map(row => row.cells.map(LIPN)) };
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const p = outDir + '/g-' + TAG + '-H' + H + '.png';
  writeFileSync(p, Buffer.from(r.r.png, 'base64'));
  return { pass: true, file: p, lipPixelsPerCell: r.r.lips };
};
