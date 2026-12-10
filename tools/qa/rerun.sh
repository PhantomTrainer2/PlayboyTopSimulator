#!/bin/bash
# Reexecuta uma lista de testes UM POR VEZ num servidor de teste próprio (para triagem de falhas das baterias).
# Testes de navegador (export default) vão pelo run.mjs com QA_NOLOCK=1; testes Node rodam direto (node-exit=código).
# Uso: bash tools/qa/rerun.sh <porta> <pasta-saida> teste1 teste2 ...
cd "$(dirname "$0")"
PORT=$1; OUT=$2; shift 2
BASE=http://localhost:$PORT
mkdir -p "$OUT"
restart() { powershell -ExecutionPolicy Bypass -File server.ps1 "$PORT" > /dev/null; }
restart
: > "$OUT/RESUMO.txt"
for t in "$@"; do
  [ -f "tests/$t.mjs" ] || { echo "$t AUSENTE" >> "$OUT/RESUMO.txt"; continue; }
  [[ "$t" == *hitch* ]] && restart
  start=$(date +%s)
  if grep -q "export default" "tests/$t.mjs"; then
    QA_NOLOCK=1 timeout 1200 node run.mjs "$BASE" "tests/$t.mjs" "$OUT/$t" > "$OUT/$t.json" 2>&1
    r=$(node classify.mjs "$OUT/$t.json")
  else
    timeout 1200 node "tests/$t.mjs" > "$OUT/$t.json" 2>&1; r="node-exit=$?"
  fi
  secs=$(( $(date +%s) - start ))
  perr=$(grep -c 'pageerror' "$OUT/$t.json")
  echo "$t $r ${secs}s pageerrors=$perr" >> "$OUT/RESUMO.txt"
done
echo FIM >> "$OUT/RESUMO.txt"
