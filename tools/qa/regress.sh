#!/bin/bash
# Bateria de regressão (V5 + V6): roda os testes principais em sequência contra um servidor de teste e grava
# out/reg/<teste>.json + out/reg/RESUMO.txt (pass / FALHOU / sem-pass por teste).
# Uso: bash tools/qa/regress.sh [porta=3350] [filtro-regex]
cd "$(dirname "$0")"
PORT=${1:-3350}
FILTER=${2:-.}
BASE=http://localhost:$PORT
OUT=out/reg
mkdir -p "$OUT"
powershell -ExecutionPolicy Bypass -File server.ps1 "$PORT" > /dev/null
TESTS="smoke voice hitch spawnhitch tokenhitch
v5c_tok v5c_hdr v5c_village v5c_fireflies v5c_time v5c_wind v5c_ui v5c_trav
v5d_climb v5d_hands v5d_stairs v5d_vehicles v5d_falldialog
v5e_perms v5e_signs v5e_ui v5e_combat
v5f_gen v5f_terrain v5f_weather v5f_dialog
v5g_items v5g_sheets v5g_sell
v5h_sounds v5h_extra
v5i_examine v5i_books v5i_shelf v5i_calendar v5i_editor
v5j_doors v5j_mammoth v5j_trees
v5k_dance v5k_lean v5k_talk v5k_sit v5k_gait v5k_ui
v5l_ink v5l_vol v5l_mounts v5l_hitch
v5m_bush v5m_fire
v5n_needs v5n_states v5n_ui
v5o_cold v5o_ac v5o_ui
v5p_validate v5p_places v5p_onsen v5p_shop v5p_show
v5q_bladder v5q_disgust v5q_toilet v5q_ui
v5q2_tap v5q2_fire v5q2_mud
v5r_death v5r_spray v5r_ragdoll v5r_dismember v5r_glory
v5s_body v5s_swim v5s_platform
v5t_city v5t_shapes
v5t2_camp v5t2_puzzle v5t2_city v5t2_ui v5t2_links
v5u_dnd v5u_ui
v5v_creative
v5w_ui v5w_sound
v5x_draw v5x_over v5x_ui
v6_guard v6_deadmove v6_jump v6_d10 v6_dof
v6a_bridge v6a_grass v6a_sea v6a_ice
v6b_token2d v6b_sittalk v6b_finish v6b_bath v6b_horse v6b_horror v6b_hitch
v6c_reach v6c_stow v6c_areas v6c_mouse
v6d_dups v6d_school v6d_torches
v6e_themes v6e_feudal v6e_eggs v6e_lineup"
: > "$OUT/RESUMO.txt"
for t in $TESTS; do
  [[ "$t" =~ $FILTER ]] || continue
  [ -f "tests/$t.mjs" ] || { echo "$t AUSENTE" >> "$OUT/RESUMO.txt"; continue; }
  start=$(date +%s)
  timeout 900 node run.mjs "$BASE" "tests/$t.mjs" "$OUT/$t" > "$OUT/$t.json" 2>&1
  secs=$(( $(date +%s) - start ))
  if grep -q '"pass": true' "$OUT/$t.json"; then r=pass
  elif grep -q '"pass": false\|scriptError' "$OUT/$t.json"; then r=FALHOU
  else r=sem-pass; fi
  perr=$(grep -c 'pageerror' "$OUT/$t.json")
  echo "$t $r ${secs}s pageerrors=$perr" >> "$OUT/RESUMO.txt"
done
echo FIM >> "$OUT/RESUMO.txt"
