// V9 (rostos): custo de pintura do rosto novo (fv 2, expressões fortes) contra o código de antes desta rodada.
// BASE = snapshot de toonFace.js e head.js copiados antes da V9 (scratchpad/face_e2/paint), servido por page.route.
// Mesmas receitas (fv 2, 6 rostos, cada um com as 8 expressões em rodízio) nos dois lados, 448 px, alternando.
// PAIRS (padrão 5) pares A/B; mediana de ms por quadro de cada par e contagem de operações de canvas por quadro.
// Passa se: mediana do lado atual <= base × 1,10 (ms) e a contagem de operações cresce no máximo 25%.
// Sem shader: a contagem de createLinearGradient/createRadialGradient inclui os gradientes novos, sem programas WebGL.
// node run.mjs http://localhost:3501 tests/v7face8_perf.mjs out/v7face8
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mainEval } from '../lib.mjs';

// W2: a linha de base não depende mais do scratchpad da sessão (ele some). Padrão: tools/qa/fixtures/face_base/paint
// (cópia do HEAD de toonFace.js e head.js, git show HEAD:...). BASE_DIR continua aceito para outra base.
const BASE = process.env.BASE_DIR || fileURLToPath(new URL('../fixtures/face_base', import.meta.url));
const FILES = ['characters/paint/toonFace.js', 'characters/paint/head.js'];
const PAIRS = +(process.env.PAIRS || 5);

const PAGE_CODE = `
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const EX = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'scared', 'disgusted', 'smirk'];
  const recs = [];
  for (let i = 0; i < 6; i++) {
    const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
    rec.name = 'p' + i; rec.seed = 300 + i; rec.base = ['masc', 'fem'][i % 2]; rec.body.age = (i % 3) * 0.3;
    rec.face.eyes = ['big', 'almond', 'round', 'narrow', 'hooded', 'tired'][i]; rec.face.brows = ['thick', 'natural', 'arched', 'angled', 'thin', 'straight'][i];
    rec.marks = i % 2 ? ['dimples', 'wrinkles'] : []; rec.face.freckles = i % 3 === 0 ? 0.5 : 0; rec.face.fv = 2;
    recs.push(C.normalize(rec));
  }
  const paint = (rec, ex) => I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: 448, expr: ex });
  for (let k = 0; k < 16; k++) paint(recs[k % recs.length], EX[k % EX.length]); // aquece
  const times = [];
  for (let k = 0; k < 48; k++) { const t0 = performance.now(); paint(recs[k % recs.length], EX[k % EX.length]); times.push(performance.now() - t0); }
  times.sort((a, b) => a - b);
  const P = CanvasRenderingContext2D.prototype, names = ['createLinearGradient', 'createRadialGradient', 'fill', 'stroke', 'beginPath', 'ellipse', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'fillRect', 'drawImage'];
  const orig = {}; const cnt = {}; for (const n of names) { orig[n] = P[n]; cnt[n] = 0; P[n] = function (...a) { cnt[n]++; return orig[n].apply(this, a); }; }
  let n = 0; for (const rec of recs) for (const ex of EX) { paint(rec, ex); n++; }
  for (const k of names) P[k] = orig[k];
  const per = {}; let tot = 0; for (const k of names) { per[k] = +(cnt[k] / n).toFixed(1); tot += per[k]; }
  return { medianMs: +times[Math.floor(times.length / 2)].toFixed(2), p90Ms: +times[Math.floor(times.length * 0.9)].toFixed(2), ops: per, opsTotal: +tot.toFixed(1) };
`;

async function measure(page, base) {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, PAGE_CODE, 280000);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}

export default async ({ page, base, ctx }) => {
  const baseMs = [], nowMs = [];
  let baseOps = null, nowOps = null;
  for (let rep = 0; rep < PAIRS; rep++) {
    for (const f of FILES) await ctx.route(`**/js/${f}`, rt => rt.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: readFileSync(`${BASE}/${f.split('/').pop() === 'toonFace.js' ? 'paint/toonFace.js' : 'paint/head.js'}`, 'utf8') }));
    const a = await measure(page, base); baseMs.push(a.medianMs); baseOps = a;
    for (const f of FILES) await ctx.unroute(`**/js/${f}`);
    const b = await measure(page, base); nowMs.push(b.medianMs); nowOps = b;
  }
  const med = arr => [...arr].sort((x, y) => x - y)[Math.floor(arr.length / 2)];
  const ratio = med(nowMs) / med(baseMs);
  const opsGrowth = nowOps.opsTotal / Math.max(1, baseOps.opsTotal) - 1;
  const shaderNew = Object.keys(nowOps.ops).filter(k => /Program|shader/i.test(k)).length; // só canvas 2D aqui: nenhum shader
  return {
    pass: ratio <= 1.10 && opsGrowth <= 0.25,
    pairs: PAIRS,
    baseMsRounds: baseMs, nowMsRounds: nowMs,
    baseMedianMs: med(baseMs), nowMedianMs: med(nowMs), ratio: +ratio.toFixed(3),
    baseOps: baseOps.ops, nowOps: nowOps.ops, opsGrowthPct: +(opsGrowth * 100).toFixed(1), shaderNew,
  };
};
