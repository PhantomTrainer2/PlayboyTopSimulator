// V7 pacote C3b (item 46, bloco 3): A/B de desempenho do boneco. AB=snap serve SÓ characters/paint/body.js do snapshot
// do E2 (antes do C3b) e deixa o resto como está (mesma rodada, mesmo código dos outros arquivos). Sem AB: versão atual.
// Depois roda tests/v7e2_perf.mjs (pintura 256/448/768 px e surgimento de 30 NPCs).
// node run.mjs http://localhost:3407 tests/v7c3b_ab.mjs out/v7c3b_ab   (AB=snap ou AB=cur)
import { readFileSync } from 'node:fs';
import perf from './v7e2_perf.mjs';
const SNAP = 'C:/Users/gallo/AppData/Local/Temp/claude/1743d0ecca51ceab/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/e2_snapshot/paint/body.js';
export default async (args) => {
  const mode = process.env.AB || 'cur';
  if (mode === 'snap') {
    const body = readFileSync(SNAP, 'utf8');
    await args.page.context().route('**/js/characters/paint/body.js', r => r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
  }
  const out = await perf(args);
  return { ab: mode, ...out, pass: true };
};
