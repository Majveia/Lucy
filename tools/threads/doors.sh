#!/bin/sh
# the doors of some worlds, one row each: doors.sh <out.png> <size> <acc> "s0,a0" nave garden sea ...   (KEEP=prefix keeps the single frames)
cd "$(dirname "$0")/../.." || exit 1; out=$1 z=$2 a=$3 v=$4; shift 4; export LUCY_SLOTS=${LUCY_SLOTS:-2}; T=$(mktemp -d); for w in "$@"; do node tools/shot.mjs $w --size $z --acc $a --with rider --view $v --out $T/$w.png --eval "$(cat tools/threads/stage.js)${EVAL:-}" > $T/$w.log 2>&1 & done; wait
c=""; for w in "$@"; do grep -E "rror|stats|clean" $T/$w.log | cut -c1-${CUT:-200} | sed "s/^/$w /"; i=""; for x in $(echo $v | tr ',' ' '); do i="$i $T/$w-$x.png"; [ -n "$KEEP" ] && cp $T/$w-$x.png $KEEP-$w-$x.png; done; convert $i +append $T/$w-c.png; c="$c $T/$w-c.png"; done; convert $c -append $out; rm -r $T
