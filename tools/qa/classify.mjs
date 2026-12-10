// Classifica a saída de um teste (JSON gerado por run.mjs): node classify.mjs <saida.json>
// Imprime uma palavra: pass | FALHOU | erro-script | sem-pass. Lê só o campo de topo result.pass
// (o grep antigo marcava "pass": true aninhado ou no console como aprovado).
import fs from 'node:fs';
const file = process.argv[2];
let txt = '';
try { txt = fs.readFileSync(file, 'utf8'); } catch { console.log('sem-pass'); process.exit(0); }
let obj = null;
try { obj = JSON.parse(txt); }
catch {
  // a saída pode ter linhas de log antes do JSON: pega do primeiro "{" de início de linha até o último "}"
  // (o teste pode imprimir outro JSON antes: tenta cada "{" de início de linha até achar o objeto com "result")
  const j = txt.lastIndexOf('}');
  for (const m of txt.matchAll(/^\{/mg)) {
    try { const o = JSON.parse(txt.slice(m.index, j + 1)); if (o && 'result' in o) { obj = o; break; } } catch { }
  }
}
if (!obj) { console.log('sem-pass'); process.exit(0); }
const r = obj.result;
if (r && typeof r === 'object' && r.scriptError) console.log('erro-script');
else if (r && typeof r === 'object' && r.pass === true) console.log('pass');
else if (r && typeof r === 'object' && r.pass === false) console.log('FALHOU');
else console.log('sem-pass');
