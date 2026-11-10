#!/usr/bin/env bash
# V7 pacote P: A/B (antes = código anterior à V7 servido pelo routeSwap; depois = atual) em vários mapas pesados.
# bash tests/v7p_batch.sh [porta] [mapas...]   → out/v7p/ab_<mapa>_{before,after}.json
cd "$(dirname "$0")/.."
PORT=${1:-3371}; shift
MAPS=${@:-"city village medieval-city horror-city cyberpunk dungeon"}
for M in $MAPS; do
  for W in after before; do
    if [ "$W" = before ]; then B=1; else B=; fi
    BEFORE=$B MAP=$M SIZE=${SIZE:-medium} DUR=${DUR:-4500} ONLY=${ONLY:-idle,drag,walk,party,selected} timeout 1500 node run.mjs http://localhost:$PORT tests/v7p_move.mjs out/v7p > out/v7p/ab_${M}_${W}.json 2>/dev/null
    echo "== $M $W"; python -X utf8 tests/v7p_sum.py out/v7p/ab_${M}_${W}.json 0 | grep -v "^  ---"
  done
done
