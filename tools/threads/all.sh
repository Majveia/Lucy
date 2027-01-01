#!/bin/sh
# played frames of several worlds side by side: all.sh <tag> <size> <acc> world[:t[:pulse]] ...   into shots/threads/r4/<tag>-<world>.png
tag=$1 z=$2 a=$3; shift 3; d=$(dirname "$0"); o=$d/../../shots/threads/r5; mkdir -p "$o"; export LUCY_SLOTS=${LUCY_SLOTS:-2}
for w in "$@"; do ( n=$(echo $w | cut -d: -f1); t=$(echo $w | cut -s -d: -f2); p=$(echo $w | cut -s -d: -f3); INPUT="w:0-9${p:+ pulse:$p}" CUT=700 TAIL=9 "$d/play.sh" $n "$o/$tag-$n${p:+-$t}.png" $z $a ${t:-2.4} > "$o/$tag-$n${p:+-$t}.log" 2>&1 ) & done; wait
for w in "$@"; do n=$(echo $w | cut -d: -f1); t=$(echo $w | cut -s -d: -f2); p=$(echo $w | cut -s -d: -f3); echo "$n: $(grep -hE 'ERROR|rror:|clean|ms/frame' "$o/$tag-$n${p:+-$t}.log" | cut -c1-260 | tr '\n' ' ')"; done
