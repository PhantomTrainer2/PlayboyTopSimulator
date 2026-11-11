// Compara dois hashes-<TAG>.json: lista os estilos com alguma célula diferente. Uso: node tests/diffHashes.mjs A B
import { readFileSync } from 'node:fs';
const [a, b] = process.argv.slice(2).map(f => JSON.parse(readFileSync(f, 'utf8')));
const changed = {};
for (const k of Object.keys(a)) if (a[k] !== b[k]) { const sid = k.split('|')[0]; changed[sid] = (changed[sid] || 0) + 1; }
console.log(JSON.stringify({ total: Object.keys(a).length, changedCells: Object.values(changed).reduce((s, x) => s + x, 0), styles: changed }));
