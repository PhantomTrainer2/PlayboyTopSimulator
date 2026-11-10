#!/usr/bin/env bash
# V7 pacote E2 — regressão pedida (um teste por vez na porta 3376). Uso: bash tests/v7e2_reg.sh [teste ...]
cd "$(dirname "$0")/.."
BASE=${BASE:-http://localhost:3376}
OUT=out/v7e2_reg
mkdir -p "$OUT"
LIST=${@:-smoke v6b_token2d v6b_sittalk v6e_eggs v6e_lineup v5k_dance v5k_frames v5k_gait v5k_lean v5k_perf v5k_sit v5k_talk v5k_ui tokenhitch spawnhitch}
: > "$OUT/RESUMO.txt"
for t in $LIST; do
  node run.mjs "$BASE" "tests/$t.mjs" "$OUT/$t" > "$OUT/$t.json" 2>&1
  r=$(python -X utf8 -c "import json,sys
try:
  d=json.load(open('$OUT/$t.json',encoding='utf-8'))['result']; print('pass' if d.get('pass') else ('ERRO '+str(d.get('scriptError',''))[:200] if d.get('scriptError') else 'FAIL'))
except Exception as e: print('ERRO json', e)")
  echo "$t: $r" | tee -a "$OUT/RESUMO.txt"
done
