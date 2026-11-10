// V7 pacote C1 (cabelo) — A/B de desempenho contra o cabelo do E2 (snapshot em scratchpad/e2_snapshot/paint/hair.js).
// AB=snap serve o hair.js do E2 nesta rodada; sem AB usa o código atual. Mede o mesmo que v7e2_perf.mjs (paint.frame448 etc.).
import { readFileSync } from 'node:fs';
import perf from './v7e2_perf.mjs';
const SNAP = 'C:/Users/gallo/AppData/Local/Temp/claude/1743d0ecca51ceab/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/e2_snapshot/paint/hair.js';
export default async (ctx) => {
  if (process.env.AB === 'snap') {
    const body = readFileSync(SNAP, 'utf8');
    await ctx.page.context().route('**/js/characters/paint/hair.js', route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
  }
  const r = await perf(ctx);
  return { ab: process.env.AB === 'snap' ? 'E2' : 'C1', ...r };
};
