#!/bin/bash
# Bateria final da Fase 2. Uso (em tools/qa): bash v9/f2_final.sh node|nav [porta]. "node" roda tudo em paralelo; "nav" um por vez (trava do run.mjs).
P=${2:-3460}; O=out/y9f2fim; mkdir -p $O
if [ "$1" = node ]; then
  for s in 7 11 23 99 1234; do (node tests/y9_f2a_fuzz_node.mjs $s > $O/fuzz$s.txt 2>&1; echo "fuzz $s: exit $?") & done
  for t in y9_f2_ice_node y9_f2a_posguard_node y9_f2b_falls_node y9_f2b_keys_node ; do (node tests/$t.mjs > $O/$t.txt 2>&1; echo "$t: exit $?") & done
  wait
  for t in y9_f2c_srv_node y9_f2c_lift_node y9_f2c_falldeath_node; do (node tests/$t.mjs $P > $O/$t.txt 2>&1; echo "$t: exit $?") & done
  wait; exit 0
fi
r() { local n=$1 t=$2; shift 2; local a=$(date +%s); env "$@" node run.mjs http://localhost:$P tests/$t.mjs $O/$n > $O/$n.json 2> $O/$n.err; echo "$n exit $? $(( $(date +%s)-a ))s"; }
for t in smoke y9_f2a_repro y9_f2a_edge y9_f2a_sitcorner y9_f2b_climb y9_f2b_fall y9_f2b_roll y9_f2b_rolledge y9_f2b_ontop \
  y9_f2c_death y9_f2c_fish y9_f2c_interact y9_f2c_lift y9_f2c_npcdead y9_f2c_waiter; do r $t $t; done
r ceiling_village y9_f2b_ceiling MAP=village; r ceiling_city y9_f2b_ceiling MAP=city
r water_med y9_f2b_water MAP=medieval-city; r water_jp y9_f2b_water MAP=japan-feudal
r fkey y9_f2b_fkey MAP=village MIN_CLIMB_PCT=95
for t in v6a_ice v7s_aim x5_b2_aim v7s2_aim_perf w4_vis_anim_attacks v5k_sit v6b_sittalk x5_a2_movelimit v5d_climb v5s_swim v6_jump x5_a2_flip v5d_stairs \
  v5l_mounts v5d_vehicles y9_shop_buy v5p_shop tokenhitch v5w_perf y9_otim_move; do r $t $t; done
echo FIM
