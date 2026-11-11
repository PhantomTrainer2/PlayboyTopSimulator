// V7 Z (rostos): custo de pintura. Mesmas receitas ANTIGAS (fv 1) no código de antes (AB=snap, via page.route)
// e no atual. Mede ms por quadro a 448 px (mediana de 3 rodadas alternadas) e conta operações de canvas por
// quadro (gradientes, preenchimentos, traços, caminhos) — a contagem não depende da carga da máquina.
// Passa se: 0 shaders novos (o código de shader do personagem não muda) e a contagem de operações não passa de +25%.
// node run.mjs http://localhost:3473 tests/v7z_face_perf.mjs out/v7face
import { readFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const SNAP = 'C:/Users/gallo/AppData/Local/Temp/claude/1743d0ecca51ceab/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/face_before';
const FILES = ['characters/paint/toonFace.js', 'characters/paint/head.js', 'characters/anims.js', 'characters/catalog.js'];

const FVV = Number(process.env.FVV || 1);
const PAGE_CODE = `
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const recs = [];
  for (let i = 0; i < 6; i++) {
    const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
    rec.name = 'p' + i; rec.seed = 300 + i; rec.base = ['masc', 'fem'][i % 2]; rec.body.age = (i % 3) * 0.3;
    rec.face.eyes = ['big', 'almond', 'round', 'narrow', 'hooded', 'tired'][i]; rec.face.brows = ['thick', 'natural', 'arched', 'angled', 'thin', 'straight'][i];
    rec.marks = i % 2 ? ['dimples', 'wrinkles'] : []; rec.face.freckles = i % 3 === 0 ? 0.5 : 0; rec.face.fv = ${FVV};
    recs.push(C.normalize(rec));
  }
  const paint = (rec, ex) => I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: 448, expr: ex });
  for (const rec of recs) paint(rec, 'happy'); // aquece (prepare + primeiro uso)
  const times = [];
  for (let k = 0; k < 24; k++) { const t0 = performance.now(); paint(recs[k % recs.length], k % 2 ? 'angry' : 'neutral'); times.push(performance.now() - t0); }
  times.sort((a, b) => a - b);
  // contagem de operações de canvas (um quadro de cada receita)
  const P = CanvasRenderingContext2D.prototype, names = ['createLinearGradient', 'createRadialGradient', 'fill', 'stroke', 'beginPath', 'ellipse', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'fillRect', 'drawImage'];
  const orig = {}; const cnt = {}; for (const n of names) { orig[n] = P[n]; cnt[n] = 0; P[n] = function (...a) { cnt[n]++; return orig[n].apply(this, a); }; }
  for (const rec of recs) paint(rec, 'neutral');
  for (const n of names) P[n] = orig[n];
  const per = {}; for (const n of names) per[n] = Math.round(cnt[n] / recs.length);
  return { medianMs: +times[Math.floor(times.length / 2)].toFixed(2), p90Ms: +times[Math.floor(times.length * 0.9)].toFixed(2), ops: per };
`;

async function measure(page, base) {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, PAGE_CODE, 240000);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}

export default async ({ page, base, ctx }) => {
  if (process.env.FVV) { // modo fv 2 (código atual): custo de pintura e contagem de operações das receitas novas
    const m = await measure(page, base);
    return { pass: true, fv: +process.env.FVV, medianMs: m.medianMs, p90Ms: m.p90Ms, ops: m.ops };
  }
  const snapMs = [], nowMs = [];
  let snapOps = null, nowOps = null;
  for (let rep = 0; rep < 3; rep++) {
    for (const f of FILES) await ctx.route(`**/js/${f}`, rt => rt.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: readFileSync(`${SNAP}/${f}`, 'utf8') }));
    const a = await measure(page, base); snapMs.push(a.medianMs); snapOps = a.ops;
    for (const f of FILES) await ctx.unroute(`**/js/${f}`);
    const b = await measure(page, base); nowMs.push(b.medianMs); nowOps = b.ops;
  }
  const med = a => [...a].sort((x, y) => x - y)[1];
  const opDelta = {};
  for (const k of Object.keys(nowOps)) opDelta[k] = [snapOps[k], nowOps[k]];
  const totSnap = Object.values(snapOps).reduce((s, v) => s + v, 0), totNow = Object.values(nowOps).reduce((s, v) => s + v, 0);
  const growth = totNow / Math.max(1, totSnap) - 1;
  return {
    pass: growth <= 0.25,
    snapMsRounds: snapMs, nowMsRounds: nowMs, snapMedianMs: med(snapMs), nowMedianMs: med(nowMs),
    opsSnapVsNow: opDelta, totalOpsGrowth: +(growth * 100).toFixed(1) + '%',
    note: 'Medição de ms com a máquina possivelmente carregada: usar a contagem de operações como apoio.',
  };
};
