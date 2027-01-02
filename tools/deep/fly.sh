#!/usr/bin/env bash
# played frames after the spawn: fly.sh <prefix> <size> <acc> t t t ...   -> shots/deep/<prefix>-t<t>.png (two at a time)
cd "$(dirname "$0")/../.." || exit 1; export LUCY_SLOTS=${LUCY_SLOTS:-2}; P=$1; S=$2; A=$3; shift 3
one() { timeout 590 node tools/shot.mjs deep --size "$S" --acc "$A" --with rider --input "w:0-20" --t "$1" --out "shots/deep/$P-t$1.png" ${EV:+--eval "$EV"} 2>&1 | grep -E "ms/frame|clean|ERR|rror" | cut -c1-900 | sed "s/^/t$1 /"; }
i=0; for t in "$@"; do one "$t" & i=$((i+1)); [ $((i%2)) = 0 ] && wait; done; wait
