// Compara dois sigb_*.json (somas por bloco 4x4 por quadro) com tolerância: node tests/x6_p4_sigcmpb.mjs A.json B.json [limiar=0.002]
// Mede, por (receita, animação), a diferença relativa L1 máxima entre quadros; ruído de renderização entre duas execuções do MESMO código também aparece aqui.
import { readFileSync } from 'node:fs';
const [fa, fb, th] = process.argv.slice(2); const A = JSON.parse(readFileSync(fa, 'utf8')), B = JSON.parse(readFileSync(fb, 'utf8')); const T = +(th || 0.002);
let n = 0, over = [], worst = 0;
for (const k of Object.keys(A)) for (const an of Object.keys(A[k])) {
  let mx = 0;
  A[k][an].forEach((fa_, i) => { const fb_ = B[k]?.[an]?.[i]; if (!fb_) { mx = 1; return; } let d = 0, t = 0; for (let j = 0; j < fa_.length; j++) { d += Math.abs(fa_[j] - fb_[j]); t += fa_[j]; } mx = Math.max(mx, d / Math.max(1, t)); });
  n++; worst = Math.max(worst, mx); if (mx > T) over.push(k + '/' + an + ' ' + mx.toFixed(4));
}
console.log(JSON.stringify({ entries: n, worst: +worst.toFixed(5), threshold: T, over: over.length, overList: over.slice(0, 30) }, null, 1));
process.exit(over.length ? 1 : 0);
