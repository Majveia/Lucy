#!/bin/sh
# the tunnel at 15, 50 and 85 % for a list of routes, one sheet: tunnel.sh <out.png> <size> <acc> "t15,t50,t85" nave-sea garden-dunes ...
cd "$(dirname "$0")/../.." || exit 1; out=$1 z=$2 a=$3 v=$4; shift 4; export LUCY_SLOTS=${LUCY_SLOTS:-2}; T=$(mktemp -d); for r in "$@"; do node tools/shot.mjs between --size $z --acc $a --with rider --view $v --params "route=$r&open=1" --out $T/$r.png > $T/$r.log 2>&1 & done; wait
c=""; for r in "$@"; do grep -E "rror|ms/frame|stats|clean" $T/$r.log | cut -c1-${CUT:-230} | sed "s/^/$r /"; i=""; for x in $(echo $v | tr ',' ' '); do i="$i $T/$r-$x.png"; [ -n "$KEEP" ] && cp $T/$r-$x.png $KEEP-$r-$x.png; done; convert $i -append $T/$r-c.png; c="$c $T/$r-c.png"; done; convert $c +append $out; rm -r $T
