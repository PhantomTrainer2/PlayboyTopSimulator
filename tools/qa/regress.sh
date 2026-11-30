#!/bin/bash
# Bateria de regressão (V5 + V6 + V7): roda os testes em sequência, UM POR VEZ, contra um servidor de teste e grava
# out/reg/<teste>.json + out/reg/RESUMO.txt (pass / FALHOU / erro-script / sem-pass por teste).
# A classificação lê só o campo de topo result.pass (tools/qa/classify.mjs).
# Testes da família hitch reiniciam o servidor antes (memória limpa). Testes da cidade medieval ficam por último.
# Uso: bash tools/qa/regress.sh [porta=3350] [filtro-regex]
cd "$(dirname "$0")"
PORT=${1:-3350}
FILTER=${2:-.}
BASE=http://localhost:$PORT
OUT=out/reg
mkdir -p "$OUT"
restart() { powershell -ExecutionPolicy Bypass -File server.ps1 "$PORT" > /dev/null; }
restart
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
v5u_dnd v5u_ui
v5v_creative
v5w_ui v5w_sound
v5x_draw v5x_over v5x_ui
v6_guard v6_deadmove v6_jump v6_d10 v6_dof
v6a_grass v6a_sea v6a_ice
v6b_token2d v6b_sittalk v6b_finish v6b_bath v6b_horse v6b_horror v6b_hitch
v6c_reach v6c_stow v6c_areas v6c_mouse
v6d_dups v6d_school v6d_torches
v6e_themes v6f_geo
v7c1_hairs v7c2_sheet v7c2b_creator v7c2b_sheet v7c3_weap v7c3a2_faces v7c3c_photos
v7e2_creator v7e2_sheet v7e2_table v7p2_npcwater v7p2_toggle v7p4_guard v7p_check v7p_move
v7q_charimg v7q_horror v7q_imgmap v7q_roof v7q_bridge
v7r_banners v7r_inventory v7r_menu v7r_move v7r_shelf
v7s_aim v7s_anims v7s_blood
v7t_city v7t_explore v7t_hang v7t_horror v7t_paint
v7u2_ajustes v7u3_bars v7u3_dist v7u3_look v7u3_sound v7u_atmos v7ub_attr v7ug2_sheet v7ug_sheet
v7v2_act v7v2_count v7v2_look v7v2_outfits v7v3_look v7v4_attr v7v4_look v7v4_lotwhy v7v4_validate
v7w1_food v7w1_gallery v7w1_shops v7w1b_service v7w1c_look v7w1c_shops v7w1d_paint v7w1d_types v7w1e_anim v7w1e_look
v7w2_floors v7w2_hospital v7w2c_statues v7w2d_lod v7w2f_hospital v7w2g_school v7w2h_look v7w2i_club v7w2j_people v7w3e_look
v7x2_engine v7x2_parts v7x2_view v7x2fix_hitch v7x_cargo
v7y_relief v7y_walk
v5t2_puzzle v5t2_ui v5t2_links
v6a_bridge
v7w2_church v7w2_church_back v7w2c_stalls
v5t2_camp v5t2_city
v7y2_city v7y3_tower w4_torres_subida v7y_cave
v6e_feudal v6e_eggs
v6e_lineup"
: > "$OUT/RESUMO.txt"
for t in $TESTS; do
  [[ "$t" =~ $FILTER ]] || continue
  [ -f "tests/$t.mjs" ] || { echo "$t AUSENTE" >> "$OUT/RESUMO.txt"; continue; }
  [[ "$t" == *hitch* ]] && restart
  start=$(date +%s)
  timeout 900 node run.mjs "$BASE" "tests/$t.mjs" "$OUT/$t" > "$OUT/$t.json" 2>&1
  secs=$(( $(date +%s) - start ))
  r=$(node classify.mjs "$OUT/$t.json")
  perr=$(grep -c 'pageerror' "$OUT/$t.json")
  echo "$t $r ${secs}s pageerrors=$perr" >> "$OUT/RESUMO.txt"
done
echo FIM >> "$OUT/RESUMO.txt"
