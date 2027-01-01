#!/usr/bin/env bash
# the four judged frames at full size: land.sh <prefix>   -> shots/deep/<prefix>-{play,rings,eyeClose,whale}.png
cd "$(dirname "$0")/../.." || exit 1; export LUCY_SLOTS=4; P=${1:-r6}
( timeout 590 node tools/shot.mjs deep --size 1280x720 --acc 6 --with rider --input "w:0-9" --t 3 --out shots/deep/$P-play.png 2>&1 | grep -E "ms/frame|stats|clean|ERR|rror" | cut -c1-330 ) &
( timeout 590 node tools/shot.mjs deep --size 1280x720 --acc 6 --with rider --view rings,eyeClose,whale --out shots/deep/$P.png 2>&1 | grep -E "ms/frame|stats|clean|ERR|rror" | cut -c1-330 ) & wait
