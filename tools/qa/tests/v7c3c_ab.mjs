// V7 pacote C3c (item 46): A/B de custo do boneco. AB=snap serve rig.js e catalog.js do snapshot de antes do C3c
// (scratchpad/c3c_before); AB=cur serve a versão atual. Depois roda tests/v7e2_perf.mjs (pintura 256/448/768 px,
// surgimento de 30 NPCs). Mesma rodada, 3 repetições alternadas (snap/cur) — usar a mediana.
// node run.mjs http://localhost:3433 tests/v7c3c_ab.mjs out/v7c3c_ab   (AB=snap ou AB=cur)
import { readFileSync } from 'node:fs';
import perf from './v7e2_perf.mjs';
const SNAP = 'C:/Users/gallo/AppData/Local/Temp/claude/1743d0ecca51ceab/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/c3c_before';
export default async (args) => {
  const mode = process.env.AB || 'cur';
  if (mode === 'snap') {
    for (const f of ['rig.js', 'catalog.js']) {
      const body = readFileSync(`${SNAP}/characters/${f}`, 'utf8');
      await args.page.context().route(`**/js/characters/${f}`, r => r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
    }
  }
  const out = await perf(args);
  return { ab: mode, ...out, pass: true };
};
