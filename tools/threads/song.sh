#!/bin/sh
# the song in several worlds: song.sh <tag> <size> <acc> world ...   two frames each, 0.3 s and 0.9 s after he sings, side by side in shots/threads/r5/<tag>-<world>.png
tag=$1 z=$2 a=$3; shift 3; d=$(dirname "$0"); o=$d/../../shots/threads/r5; mkdir -p "$o"; export LUCY_SLOTS=${LUCY_SLOTS:-2}
for w in "$@"; do ( node "$d/../shot.mjs" $w --input "w:0-9 pulse:${PULSE:-1.3}" --t ${T0:-1.6} --seq ${SEQ:-2} --every ${EVERY:-0.6} --size $z --acc $a --with rider --out "$o/$tag-$w.png" > "$o/$tag-$w.log" 2>&1 ) & done; wait
for w in "$@"; do echo "$w: $(grep -iE 'error|clean|ms/frame|warn' "$o/$tag-$w.log" | cut -c1-420 | sort -u | head -6 | tr '\n' ' ')"; done
