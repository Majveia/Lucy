#!/bin/sh
# moments.sh <tag> <size> <acc> <times: 1.6,2.2> <input> world ...   one sheet per world: shots/threads/r5/<tag>-<world>.png
tag=$1 z=$2 a=$3 t=$4 i=$5; shift 5; d=$(dirname "$0"); o=$d/../../shots/threads/r5; mkdir -p "$o"; export LUCY_SLOTS=${LUCY_SLOTS:-3}
js="const TIMES=[$t], INPUT='$i', ACC=$a, COLS=${COLS:-2}; ${PRE:-} $(cat "$d/moments.js")"
for w in "$@"; do ( node "$d/../shot.mjs" $w --t 0 --size $z --acc 1 --with rider --eval "$js" --out "$o/$tag-$w.png" > "$o/$tag-$w.log" 2>&1 ) & done; wait
for w in "$@"; do echo "$w: $(grep -iE 'error|clean|moment|harness' "$o/$tag-$w.log" | cut -c1-600 | head -8 | tr '\n' ' ')"; done
