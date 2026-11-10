// V7 pacote C2 (item 46) — desempenho do boneco: roda tests/v7e2_perf.mjs (pintura por quadro em 256/448/768 px e
// surgimento de 30 NPCs) com o pintor atual, ou com BEFORE=1 o pintor do snapshot do E2 (characters/paint/** e
// painter.js) servido por page.route — A/B na mesma rodada. O catálogo é o atual nos dois casos (mesmas receitas).
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SNAP = 'C:/Users/gallo/AppData/Local/Temp/claude/1743d0ecca51ceab/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/e2_snapshot';

export default async (args) => {
  const { ctx } = args;
  if (process.env.BEFORE) {
    await ctx.route('**/js/**', async (route) => {
      const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
      let file = null;
      if (rel.startsWith('characters/paint/')) file = path.join(SNAP, 'paint', rel.slice('characters/paint/'.length));
      else if (rel === 'characters/painter.js') file = path.join(SNAP, 'painter.js');
      if (file) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: readFileSync(file, 'utf8') });
      return route.continue();
    });
  }
  const mod = await import('./v7e2_perf.mjs');
  const r = await mod.default(args);
  return { before: !!process.env.BEFORE, ...r };
};
