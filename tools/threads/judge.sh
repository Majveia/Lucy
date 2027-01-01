#!/bin/sh
# exactly the judged moments: judge.sh <tag> <size> <acc> world[:pulse] ...   (pulse 1.9 = 0.3 s, 1.3 = 0.9 s after he sings; without: only ridden) -> shots/threads/r5/<tag>-<world>-<pulse>.png
tag=$1 z=$2 a=$3; shift 3; d=$(dirname "$0"); o=$d/../../shots/threads/r5; mkdir -p "$o"; export LUCY_SLOTS=${LUCY_SLOTS:-2}
for x in "$@"; do ( w=${x%%:*}; p=$(echo "$x" | cut -s -d: -f2); f="$o/$tag-$w${p:+-$p}"; node "$d/../shot.mjs" $w --input "w:0-9${p:+ pulse:$p}" --t ${T:-2.2} --size $z --acc $a --with rider ${EV:+--eval "$EV"} --out "$f.png" > "$f.log" 2>&1 ) & done; wait
for x in "$@"; do w=${x%%:*}; p=$(echo "$x" | cut -s -d: -f2); echo "$w $p: $(grep -iE 'error|clean|ms/frame' "$o/$tag-$w${p:+-$p}.log" | cut -c1-260 | tr '\n' ' ')"; done
