// Analisa o dump do k3_origin: agrupa por fase/classe e, para cada programa novo de render/composer, mostra os campos
// da cacheKey que diferem do programa existente mais parecido (mesmo primeiro campo). Uso: node analyze_origin.mjs <json>
import fs from 'node:fs';
const j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const log = j.result.dump.log;
const seen = [];
const out = {};
for (const x of log) {
  const f = x.key.split(',');
  const k = `${x.phase} ${x.cls}`;
  out[k] = (out[k] || 0) + 1;
  // mais parecido entre os já vistos
  let best = null, bestD = 1e9, diff = [];
  for (const s of seen) {
    const g = s.split(',');
    if (g[0] !== f[0]) continue;
    const d = []; const n = Math.max(f.length, g.length);
    for (let i = 0; i < n; i++) if (f[i] !== g[i]) d.push(i + ':' + g[i] + '->' + f[i]);
    if (d.length < bestD) { bestD = d.length; best = s; diff = d; }
  }
  x.nearest = best ? { diffs: diff.length, fields: diff.slice(0, 10) } : null;
  seen.push(x.key);
}
console.log(JSON.stringify(out, null, 1));
const sample = {};
for (const x of log) { const k = `${x.phase} ${x.cls}`; if (!sample[k]) sample[k] = []; if (sample[k].length < 3) sample[k].push({ key: x.key.slice(0, 200), nearest: x.nearest, stack: x.stack.slice(0, 5) }); }
console.log(JSON.stringify(sample, null, 1));
