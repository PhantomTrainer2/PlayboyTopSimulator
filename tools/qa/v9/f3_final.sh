#!/bin/bash
# Bateria final da Fase 3. Uso (em tools/qa): bash v9/f3_final.sh node|srv|nav [porta]. "nav" um por vez (fila do run.mjs).
P=${2:-3692}; O=out/y9f3fim; mkdir -p $O
n() { local t=$1; shift; node tests/$t.mjs "$@" > $O/$t.txt 2>&1; echo "$t: exit $?"; }
if [ "$1" = node ]; then
  L=(y9_f3a_react_cli_node y9_f3a_react_node y9_f3a_route_node y9_f3a_seat_node y9_f3a_spawn_node y9_f3a_walk_node y9_f3b_dynseg_node y9_f3b_grafo_node y9_f3b_semaforo_node
     y9_f3b_transito_node y9_f3b_metro_node y9_f3b_metrocli_node y9_f3c_aranhas_node y9_f3c_arte_node y9_f3c_quadrupedes_node y9_f3c_vivos_node y9_f3c_limpeza_node y9_f3p_los_node y9_f3p_push_node y9_f3p_rolldeath_node)
  for ((i = 0; i < ${#L[@]}; i += 4)); do for t in "${L[@]:i:4}"; do case $t in y9_f3p_*) n $t $P & ;; *) n $t & ;; esac; done; wait; done; echo FIM; exit 0
fi
if [ "$1" = srv ]; then
  n y9_f3a_react_srv 3510
  for t in y9_f3b_explosao_srv y9_f3b_fogo_srv y9_f3b_hidrante_srv y9_f3b_livepos_srv y9_f3b_transito_srv y9_f3b_metro_srv; do n $t $P; done; echo FIM; exit 0
fi
r() { local n=$1 t=$2; shift 2; local a=$(date +%s); local rc=75; while [ $rc = 75 ]; do env GPU=1 "$@" node run.mjs http://localhost:$P tests/$t.mjs $O/$n > $O/$n.json 2> $O/$n.err; rc=$?; done; echo "$n $(( $(date +%s)-a ))s"; }
for t in smoke y9_f3a_react y9_f3a_walk y9_f3a_seat y9_f3a_torre y9_f3b_fogo_segue y9_f3b_hidrante_vis y9_f3b_transito_vis y9_f3b_transito_hitch y9_f3b_carro_cidade y9_f3b_metrocli_e2e \
  y9_f3c_nucleo_cena y9_f3c_vivos_pool y9_f3p_push y9_f3p_walls y9_f3p_rolldeath y9_f2_vila_custo; do r $t $t; done; echo FIM
