// Compara duas assinaturas de x6_p4_sig.mjs: node tests/x6_p4_sigcmp.mjs out/x6_p4/sig_before.json out/x6_p4/sig_after.json
import { readFileSync } from 'node:fs';
const [a, b] = process.argv.slice(2).map(f => JSON.parse(readFileSync(f, 'utf8')));
let same = 0; const diff = [];
for (const k of Object.keys(a)) for (const an of Object.keys(a[k])) { if (a[k][an] === (b[k] || {})[an]) same++; else diff.push(k + ' / ' + an); }
console.log(JSON.stringify({ recipes: Object.keys(a).length, same, diff: diff.length, diffList: diff.slice(0, 40) }, null, 1));
process.exit(diff.length ? 1 : 0);
