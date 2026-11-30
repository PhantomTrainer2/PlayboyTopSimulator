// W4 A1 (item 44): avalia o diag.json do w4_diag_anim_ingame — o quadro mostrado no instante do impacto (playFx:impact) é o de contato?
//   node tools/qa/tests/w4_a1_ingame_eval.mjs out/w4_a1/ingame/diag.json
import { readFileSync } from 'node:fs';
const base = new URL('../../../public/js/characters/', import.meta.url).href;
const { ANIMS } = await import(base + 'anims.js');
const o = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let bad = 0;
for (const [k, s] of Object.entries(o.swings)) {
  const imp = s.evs.find(e => e.ev === 'playFx:impact') || s.evs.find(e => e.ev.startsWith('damage:'));
  if (!imp) { console.log(k.padEnd(28), 'sem evento de impacto'); bad++; continue; }
  let row = null; for (const r of s.log) if (r.ms <= imp.ms) row = r; else break;
  const anims = [...new Set(s.log.map(r => r.anim).filter(a => a && a.startsWith('atk') || a?.startsWith('attack')))];
  const an = row?.anim, def = ANIMS[an], cf = def?.contact != null ? Math.round(def.contact * (def.frames - 1)) : null;
  const near = s.log.filter(r => Math.abs(r.ms - imp.ms) <= 25 && r.anim === an).map(r => r.fr);
  const ok = row && cf != null && row.fr === cf && !row.fb;
  if (!ok) bad++;
  console.log(k.padEnd(28), ok ? 'OK ' : 'FALHA', 'impacto ms', imp.ms, 'anim', an, 'quadro', row?.fr, 'contato', cf, 'fb', row?.fb, 'quadros ±25ms', JSON.stringify([...new Set(near)]), 'cat', s.cat);
}
console.log('falhas:', bad, 'de', Object.keys(o.swings).length);
process.exit(bad ? 1 : 0);
