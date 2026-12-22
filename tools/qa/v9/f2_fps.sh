#!/bin/bash
# Espera o dono fechar o jogo (2 min seguidos com a GPU < 15%), solta a trava e roda o que falta da Fase 2.
cd "$(dirname "$0")/.." || exit 1; O=out/y9f2fps; mkdir -p $O
gpu() { powershell -NoProfile -Command "[int]((Get-Counter '\GPU Engine(*engtype_3D)\Utilization Percentage' -SampleInterval 3 -EA SilentlyContinue).CounterSamples | Measure-Object CookedValue -Sum).Sum" 2>/dev/null | tr -dc 0-9; }
livre=0; while [ $livre -lt 6 ]; do g=$(gpu); [ -n "$g" ] && [ "$g" -lt 15 ] && livre=$((livre+1)) || livre=0; sleep 17; done
touch out/.soltar; sleep 6; echo "livre $(date +%H:%M)"
ler() { PYTHONIOENCODING=utf-8 python -c "import json,sys;r=json.load(open(sys.argv[1],encoding='utf-8')).get('result') or {};print(json.dumps({k:v for k,v in r.items() if k in ('pass','PASS','base','ab','programas','draws','entidades','scriptError','falhas')},ensure_ascii=False)[:900])" "$1"; }
for x in "3330 velho1" "3460 novo1" "3330 velho2" "3460 novo2"; do set -- $x; a=$(gpu); node run.mjs http://localhost:$1 tests/y9_f2_vila_fps.mjs $O/$2 > $O/$2.json 2> $O/$2.err; echo "$2 GPU antes $a% depois $(gpu)% $(ler $O/$2.json)"; done
for t in y9_f2a_repro y9_f2b_climb y9_f2b_ontop v5k_sit w4_vis_anim_attacks; do node run.mjs http://localhost:3460 tests/$t.mjs $O/$t > $O/$t.json 2> $O/$t.err; echo "$t $(ler $O/$t.json)"; done
