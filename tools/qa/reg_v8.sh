#!/bin/bash
# Bateria de aceitação da V8 (testes x5_* principais + alguns v8w2_*), UM POR VEZ, contra um servidor de teste próprio.
# Testes de navegador (export default) vão pelo run.mjs; testes Node (sem export default) rodam direto com node.
# Grava out/reg8/<teste>.json + out/reg8/RESUMO.txt. QA_NOLOCK=1 permite rodar em paralelo com o regress.sh (2 navegadores).
# Uso: bash tools/qa/reg_v8.sh [porta=3360] [filtro-regex]
cd "$(dirname "$0")"
PORT=${1:-3360}
FILTER=${2:-.}
BASE=http://localhost:$PORT
OUT=out/reg8
mkdir -p "$OUT"
powershell -ExecutionPolicy Bypass -File server.ps1 "$PORT" > /dev/null
TESTS="x5_s1_perms x5_s1_econ x5_s1_sheets x5_s2_binds_node x5_s2_input x5_s2_keys x5_s2_sidebar x5_s2_vehkeys
x5_s3_camadas x5_s3_mic x5_s3_musica x5_s3_oclusao x5_s3_paredes
x5_a1_rules x5_a2_animals x5_a2_carride x5_a2_carry x5_a2_cars x5_a2_flip x5_a2_movelimit x5_a2_stamina x5_a2_talk
x5_b1_corpse x5_b1_veh x5_b2_aim x5_b2_hose
x5_c1_boxes x5_c1_drag x5_c1_fill x5_c1_ground x5_c2_cook x5_c2_knock x5_c2_leaks x5_c2_peephole
x5_c3_carve x5_c3_chest x5_c3_objects x5_c3_tokens x5_c3_vehicle
x5_f_fow x5_f_grid
x5_pf_presets x5_pf_ratio x5_pb_cent x5_pb_gait x5_pp_lying x5_pp_pick x5_pp_sheet x5_pw_map x5_pw_sheet x5_pw_statues
x5_d1_builder x5_d1_chain x5_d1_escape x5_d1_zones
x5_d2_stalls x5_d2_tavern x5_d2_tower
x5_d3a_village_node x5_d3a_village x5_d3b_medcity_node x5_d3b_medcity x5_d3b_towers x5_d3b_towers_w4
x5_ub_node x5_ub_school_node x5_ub_estab_node x5_ua_node x5_ua_inter x5_uc_node x5_uc_audio
x5_ja_feudal x5_ja_oldsave x5_jb_onsen_node x5_jb_onsen x5_jc_tokyo_cyber
x5_w_fortress_node x5_w_fortress x5_h1_psycho_node x5_h1_psycho x5_h2_horror_node x5_h2_horror
v8w2_war_maps v8w2_C_village_node v8w2_C_drawbridge_node"
: > "$OUT/RESUMO.txt"
for t in $TESTS; do
  [[ "$t" =~ $FILTER ]] || continue
  [ -f "tests/$t.mjs" ] || { echo "$t AUSENTE" >> "$OUT/RESUMO.txt"; continue; }
  start=$(date +%s)
  if grep -q "export default" "tests/$t.mjs"; then
    QA_NOLOCK=1 timeout 1200 node run.mjs "$BASE" "tests/$t.mjs" "$OUT/$t" > "$OUT/$t.json" 2>&1
    r=$(node classify.mjs "$OUT/$t.json")
  else
    timeout 1200 node "tests/$t.mjs" > "$OUT/$t.json" 2>&1; code=$?
    r="node-exit=$code"
  fi
  secs=$(( $(date +%s) - start ))
  perr=$(grep -c 'pageerror' "$OUT/$t.json")
  echo "$t $r ${secs}s pageerrors=$perr" >> "$OUT/RESUMO.txt"
done
echo FIM >> "$OUT/RESUMO.txt"
