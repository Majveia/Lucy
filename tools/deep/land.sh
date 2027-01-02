#!/usr/bin/env bash
# the landing frames at full size: land.sh <prefix>   -> shots/deep/<prefix>-{t3,t6.5,t10,t15,rings,eyeClose,whale}.png   (two renders at a time)
cd "$(dirname "$0")/../.." || exit 1; export LUCY_SLOTS=${LUCY_SLOTS:-2}; P=${1:-r7}
( timeout 1500 node tools/shot.mjs deep --size 1280x720 --acc 6 --with rider --view rings,eyeClose,whale --out shots/deep/$P.png 2>&1 | grep -E "ms/frame|stats|clean|ERR|rror" | cut -c1-330 ) &
( for t in 15 6.5 10 3; do timeout 1500 node tools/shot.mjs deep --size 1280x720 --acc 6 --with rider --input "w:0-20" --t $t --out shots/deep/$P-t$t.png 2>&1 | grep -E "ms/frame|clean|ERR|rror:" | cut -c1-330 | sed "s/^/t$t /"; done ) & wait
