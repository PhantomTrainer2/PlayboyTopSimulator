// V8 G2: distinção das 32 predefinições de rosto a 64 px (frente). Métrica própria (faceDistinctShare não existia no repo):
// para cada par de predefinições, diferença média absoluta de luminância da cabeça (0..1) numa janela 64 px.
// Par "distinto" se diff > LIM. Saída: share = pares distintos / pares totais. Também devolve os pares mais parecidos.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const LIM = +(process.env.LIM || 0.05);
const SEED = +(process.env.SEED || 4242);
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const SEED = ${SEED}; const out = []; const imgs = [];
    for (const P of C.FACE_PRESETS) {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      r.name = P.id; r.seed = SEED; r.base = P.sex === 'fem' ? 'fem' : 'masc';
      r.hair.style = 'buzz'; r.acc.hat = { id: 'none', color: '#1e1f24' }; r.clothes.outer = { id: 'none' };
      C.faceV2(r, SEED, null, { presetId: P.id }); const rec = C.normalize(r);
      const cv = I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: 64 });
      const w = cv.width, h = cv.height; const g = cv.getContext('2d').getImageData(0, 0, w, h).data;
      // janela central (rosto): 25%..75% largura, 10%..80% altura; luminância com alpha
      const x0 = Math.floor(w * 0.25), x1 = Math.ceil(w * 0.75), y0 = Math.floor(h * 0.1), y1 = Math.ceil(h * 0.8);
      const v = [];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; const a = g[i + 3] / 255; v.push(a * (0.299 * g[i] + 0.587 * g[i + 1] + 0.114 * g[i + 2]) / 255 + (1 - a) * 0.2); }
      imgs.push({ id: P.id, v });
    }
    const n = imgs.length; let pairs = 0, far = 0; const close = [];
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      let s = 0; const A = imgs[a].v, B = imgs[b].v; for (let k = 0; k < A.length; k++) s += Math.abs(A[k] - B[k]); const d = s / A.length;
      pairs++; if (d > ${LIM}) far++; else close.push([imgs[a].id, imgs[b].id, +d.toFixed(4)]);
    }
    close.sort((p, q) => p[2] - q[2]);
    const all = []; for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { let s = 0; const A = imgs[a].v, B = imgs[b].v; for (let k = 0; k < A.length; k++) s += Math.abs(A[k] - B[k]); all.push(s / A.length); } all.sort((p, q) => p - q);
    return { n, pairs, far, share: far / pairs, q25: all[Math.floor(all.length * 0.25)], median: all[Math.floor(all.length / 2)], q75: all[Math.floor(all.length * 0.75)], max: all[all.length - 1], closest: close.slice(0, 12) };
  `, 290000);
  if (!r.ok) throw new Error(r.e);
  return { pass: true, lim: LIM, ...r.r };
};
