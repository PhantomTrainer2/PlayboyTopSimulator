import { writeFileSync } from 'node:fs';
// V8 face6: no modo expr o recorte passa a ser y 0,10–0,40 (inclui a boca); feat/rand mantêm 0,10–0,30 para comparar com o histórico.
// V7 Z (rostos) e V7 Z2 (rostos distintos de verdade): grades para OLHAR e métricas numéricas do rosto.
// MODE=rand: 30 personagens aleatórios sem capacete/capuz/máscara (rostos visíveis), de frente. Mistura cor/cabelo.
// MODE=feat: 30 rostos com o MESMO corpo, pele, cabelo, roupa e cor de olho; só os traços do rosto mudam (faceV2).
//            É a medida honesta de variedade de traço: cor não entra.
// MODE=expr: um rosto fixo (fv 2, base sorteada com faceV2) nas expressões de EXPRS.
// TAG=antes|depois. H=128|256|448 (tamanho do token). Saída: <out>/face-<MODE>-H<H>-<TAG>-tok.png (1:1) e -zoom.png (cabeça ×3).
// Métricas (JSON): faceMeanPairDiff/faceDistinctShare (RGB, rosto), faceShapeDiff (tons de cinza normalizados: forma sem cor),
// e para expr: exprDiffMean (média entre expressões) e exprNeutralDiff (cada expressão contra a neutra).
// node run.mjs http://localhost:3485 tests/v7z_face_grid.mjs out/v7face2
import { mainEval } from '../lib.mjs';

const MODE = process.env.MODE || 'rand';
const TAG = process.env.TAG || 'x';
const EXPRS = (process.env.EXPRS || 'neutral,happy,sad,angry,surprised,scared,disgusted,smirk').split(',');
const H = +(process.env.H || 256); // LOD do token (128, 256 ou 448)
const N = +(process.env.N || 30);

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const MODE = ${JSON.stringify(MODE)}, EXPRS = ${JSON.stringify(EXPRS)}, H = ${H}, N = ${N};
    const clone = o => JSON.parse(JSON.stringify(o));
    const noHat = r => { r.acc.hat = { id: 'none', color: '#1e1f24' }; r.acc.mask = { id: 'none', color: '#14161c' }; r.acc.glasses = { id: 'none', color: '#14161c' }; r.clothes.outer = { id: 'none' }; r.clothes.top = { id: 'tshirt', color: '#e6e2d8' }; return r; };
    // cabeça: recorte fixo da moldura (o boneco ocupa o centro; a cabeça fica no terço de cima)
    const crop = (cv) => {
      const w = cv.width, h = cv.height;
      const x0 = Math.round(w * 0.30), x1 = Math.round(w * 0.70), y0 = Math.round(h * 0.02), y1 = Math.round(h * 0.36);
      const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0;
      c.getContext('2d').drawImage(cv, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
      return c;
    };
    const faceCrop = cv => { const w = cv.width, h = cv.height; const k = document.createElement('canvas'); k.width = Math.round(w * 0.28); k.height = Math.round(h * (MODE === 'expr' ? 0.30 : 0.20)); k.getContext('2d').drawImage(cv, Math.round(w * 0.36), Math.round(h * 0.10), k.width, k.height, 0, 0, k.width, k.height); return k; };
    const px = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const dist = (a, b) => { const A = px(a), B = px(b); let s = 0; const n = Math.min(A.length, B.length); for (let i = 0; i < n; i += 4) s += Math.abs(A[i] - B[i]) + Math.abs(A[i+1] - B[i+1]) + Math.abs(A[i+2] - B[i+2]); return s / (n / 4 * 3); };
    // forma sem cor: luminância normalizada (média 0, desvio 1) e diferença média absoluta
    const gray = c => { const d = px(c), g = []; for (let i = 0; i < d.length; i += 4) g.push(0.3 * d[i] + 0.59 * d[i+1] + 0.11 * d[i+2]); const m = g.reduce((a, b) => a + b, 0) / g.length; const sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length) || 1; return g.map(v => (v - m) / sd); };
    const shapeDist = (a, b) => { const A = gray(a), B = gray(b); let s = 0; const n = Math.min(A.length, B.length); for (let i = 0; i < n; i++) s += Math.abs(A[i] - B[i]); return s / n; };
    const recs = [];
    if (MODE === 'rand') {
      for (let s = 0; s < N; s++) { const r = noHat(C.normalize(C.randomRecipe(101 + s * 37, { era: 'moderno' }))); r.name = 'R' + s; recs.push([r.name, r, '']); }
    } else if (MODE === 'presets') {
      // V7 face6: os 32 presets, cada um no sexo dele (base fixa por semente), sem chapéu/capuz, com faceWithPreset
      for (const p of C.FACE_PRESETS) { const base = noHat(C.normalize(C.randomRecipe(4242, { era: 'moderno', base: p.sex === 'fem' ? 'fem' : 'masc' }))); const r = C.faceWithPreset(base, p.id, 4242); r.name = p.id; recs.push([p.id, C.normalize(r), '']); }
    } else if (MODE === 'feat') {
      const base = noHat(C.normalize(C.randomRecipe(4242, { era: 'moderno' })));
      base.body.skin = '#d9a77b'; base.hair.style = 'bob'; base.hair.color = '#5a3a22'; base.hair.facial = 'none';
      base.face.eyeColor = '#3a7fb0';
      for (let s = 0; s < N; s++) { const r = C.faceV2(clone(base), 1000 + s * 53, null); r.name = 'F' + s; recs.push([r.name, C.normalize(r), '']); }
    } else {
      const base = noHat(C.normalize(C.randomRecipe(4242, { era: 'moderno' })));
      for (const e of EXPRS) { const r = clone(base); r.face.expression = e; recs.push([e, r, e]); }
    }
    const cells = [];
    for (const [label, rec, ex] of recs) {
      const cv = I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: H, expr: ex || undefined });
      cells.push({ label, cv, crop: crop(cv), face: faceCrop(cv), fv: rec.face.fv });
    }
    const TH = 14;
    const pairs = (arr, fn) => { let s = 0, n = 0, d = 0; for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) { const v = fn(arr[i], arr[j]); s += v; n++; if (v > TH) d++; } return { mean: s / Math.max(1, n), share: d / Math.max(1, n) }; };
    const pf = pairs(cells.map(c => c.face), dist);
    const ps = pairs(cells.map(c => c.face), shapeDist);
    const metrics = { mode: MODE, H, n: cells.length, fv: [...new Set(cells.map(c => c.fv))], faceMeanPairDiff: +pf.mean.toFixed(2), faceDistinctShare: +pf.share.toFixed(3) };
    if (MODE === 'feat' || MODE === 'rand') {
      // forma sem cor: pares com diferença de forma acima de 0,35 (desvio-padrão normalizado)
      const pz = pairs(cells.map(c => c.face), shapeDist);
      metrics.faceShapeMeanDiff = +ps.mean.toFixed(3);
      metrics.faceShapeDistinctShare = +(pairsShare(cells.map(c => c.face), shapeDist, 0.35)).toFixed(3);
      void pz;
    }
    if (MODE === 'expr') {
      const neutral = cells.find(c => c.label === 'neutral') || cells[0];
      const others = cells.filter(c => c !== neutral);
      metrics.exprNeutralDiff = Object.fromEntries(others.map(c => [c.label, +shapeDist(c.face, neutral.face).toFixed(3)]));
      metrics.exprDiffMean = +ps.mean.toFixed(3);
      metrics.exprDiffMin = +Math.min(...cells.flatMap((a, i) => cells.slice(i + 1).map(b => shapeDist(a.face, b.face)))).toFixed(3);
      // V8 face6: pares mais parecidos (os 5 menores), para saber o que separar
      metrics.exprPairsLow = cells.flatMap((a, i) => cells.slice(i + 1).map(b => [a.label + 'x' + b.label, +shapeDist(a.face, b.face).toFixed(3)])).sort((x, y) => x[1] - y[1]).slice(0, 5);
      metrics.exprPairs = Object.fromEntries(cells.flatMap((a, i) => cells.slice(i + 1).map(b => [a.label + 'x' + b.label, +shapeDist(a.face, b.face).toFixed(3)])));
    }
    function pairsShare(arr, fn, th) { let d = 0, n = 0; for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) { n++; if (fn(arr[i], arr[j]) > th) d++; } return d / Math.max(1, n); }
    // grade 1:1 (figura inteira) e grade de cabeça ×3
    const COLS = (MODE === 'expr' || MODE === 'presets') ? 8 : 6;
    const cw = cells[0].cv.width, chh = cells[0].cv.height, pad = 4, lab = 16;
    const rows = Math.ceil(cells.length / COLS);
    const tok = document.createElement('canvas');
    tok.width = COLS * (cw + pad); tok.height = rows * (chh + pad + lab);
    const g = tok.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, tok.width, tok.height); g.font = '12px sans-serif'; g.fillStyle = '#fff';
    cells.forEach((c, i) => { const x = (i % COLS) * (cw + pad), y = Math.floor(i / COLS) * (chh + pad + lab); g.fillText(c.label, x + 2, y + 12); g.drawImage(c.cv, x, y + lab); });
    const cwz = cells[0].crop.width, chz = cells[0].crop.height, Z = 3;
    const zoom = document.createElement('canvas');
    zoom.width = COLS * (cwz * Z + pad); zoom.height = rows * (chz * Z + pad + lab);
    const gz = zoom.getContext('2d'); gz.fillStyle = '#3b3750'; gz.fillRect(0, 0, zoom.width, zoom.height); gz.font = '12px sans-serif'; gz.fillStyle = '#fff';
    cells.forEach((c, i) => { const x = (i % COLS) * (cwz * Z + pad), y = Math.floor(i / COLS) * (chz * Z + pad + lab); gz.fillText(c.label, x + 2, y + 12); gz.imageSmoothingEnabled = false; gz.drawImage(c.crop, x, y + lab, cwz * Z, chz * Z); });
    return { metrics, tok: tok.toDataURL('image/png').split(',')[1], zoom: zoom.toDataURL('image/png').split(',')[1] };
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const { metrics, tok, zoom } = r.r;
  const base0 = `${outDir}/face-${MODE}-H${H}-${TAG}`;
  writeFileSync(`${base0}-tok.png`, Buffer.from(tok, 'base64'));
  writeFileSync(`${base0}-zoom.png`, Buffer.from(zoom, 'base64'));
  writeFileSync(`${base0}.json`, JSON.stringify(metrics, null, 2));
  return { pass: true, metrics, file: `${base0}-tok.png` };
};
