#!/bin/sh
# bakes the pictures of all worlds (or of those named) for doors and tunnel: tools/threads/bake.sh [deep nave sea garden dunes night]
cd "$(dirname "$0")/../.." && for w in ${@:-deep nave sea garden dunes night}; do node tools/shot.mjs $w --with rider --t 1.2 --size 1024x1024 --acc 14 --out public/threads/$w.bin --eval "$(cat tools/threads/bake.js)" 2>&1 | grep -E "BAKED|rror|clean" | cut -c1-200; done
