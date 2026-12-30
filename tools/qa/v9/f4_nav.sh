#!/bin/bash
# Bateria de navegador da Fase 4. Uso (em tools/qa): bash v9/f4_nav.sh [nome ...]  (sem nomes roda tudo, um por vez na fila do run.mjs)
# Porta 3692 = código atual; 3691 = "antes" (cópia limpa do último commit). Com jogo do dono aberto o run.mjs espera (código 75).
P=${P:-3692}; B=${B:-3691}; O=out/y9f4fim; SO="$*"; mkdir -p $O
r() { local n=$1 port=$2 t=$3; shift 3; [ -n "$SO" ] && [[ " $SO " != *" $n "* ]] && return 0; local a=$(date +%s) rc=75; while [ $rc = 75 ]; do env GPU=1 "$@" node run.mjs http://localhost:$port tests/$t.mjs $O/$n > $O/$n.json 2> $O/$n.err; rc=$?; done; echo "$n: exit $rc $(grep -o '"pass": *[a-z]*' $O/$n.json | tail -1) $(( $(date +%s)-a ))s"; }
r smoke $P smoke
r painel $P y9_f4_painel
r zonas_chao $P y9_f4_zonas FASE=chao P2B=1 Q=ultra
r zonas_chao_controle $P y9_f4_zonas REF=HEAD FASE=chao P2B=1 Q=ultra
r zonas_sync $P y9_f4_zonas FASE=sync Q=alta
r especies $P y9_f4_especies_folha Q=ultra
r campos $P y9_f4_campos Q=alta
r w3_flores $P w3_flores
r w3_flores_relevo $P w3_flores_relevo
r w3_flores_programas $P w3_flores_programas Q=ultra
r culturas $P y9_f4_culturas
r pecas $P y9_f4_pecas
r custo_antes $B y9_f2_vila_custo Q=alta
r custo_depois $P y9_f2_vila_custo Q=alta
echo FIM
