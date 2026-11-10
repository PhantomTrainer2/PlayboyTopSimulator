#!/usr/bin/env bash
# V7 pacote P: regressão do que o pacote mexeu (névoa, colisão, chão, passos, som, raio-X, sombras, água, myTokens,
# objetos) + os obrigatórios. bash tests/v7p_reg.sh [porta] [filtro]  → out/v7p_reg/<teste>.json + RESUMO.txt
cd "$(dirname "$0")/.."
PORT=${1:-3371}; FILTER=${2:-.}
OUT=out/v7p_reg; mkdir -p "$OUT"
TESTS="smoke voice hitch spawnhitch tokenhitch v7p_check
v5c_tok v5c_village v5c_trav v5d_climb v5d_stairs v5d_vehicles v5d_hands v5e_perms v5g_items v5g_sell
v5h_sounds v5j_doors v5i_shelf v5l_vol v5q2_mud v5q2_tap v5r_ragdoll v5r_spray v5s_swim v5s_platform
v5t_city v5t2_city v5t2_puzzle v5w_sound v5x_draw v6_jump v6a_bridge v6a_sea v6a_ice v6a_grass
v6c_areas v6c_reach v6c_stow v6d_torches v6e_themes"
: > "$OUT/RESUMO.txt"
for t in $TESTS; do
  [[ "$t" =~ $FILTER ]] || continue
  [ -f "tests/$t.mjs" ] || { echo "$t AUSENTE" >> "$OUT/RESUMO.txt"; continue; }
  start=$(date +%s)
  timeout 900 node run.mjs "http://localhost:$PORT" "tests/$t.mjs" "$OUT/$t" > "$OUT/$t.json" 2>&1
  secs=$(( $(date +%s) - start ))
  if grep -q '"pass": true' "$OUT/$t.json"; then r=pass
  elif grep -q '"pass": false\|scriptError' "$OUT/$t.json"; then r=FALHOU
  else r=sem-pass; fi
  perr=$(grep -c 'pageerror' "$OUT/$t.json")
  echo "$t $r ${secs}s pageerrors=$perr" >> "$OUT/RESUMO.txt"
done
echo FIM >> "$OUT/RESUMO.txt"
