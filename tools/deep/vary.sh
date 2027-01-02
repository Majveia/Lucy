#!/usr/bin/env bash
# The played first look and views, side by side: vary.sh <tag> [size] [acc] [views] ; extra arguments go to every capture
T=$1; Z=${2:-640x360}; A=${3:-3}; V=${4:-whale,rings,eyeClose}; shift 4; cd "$(dirname "$0")/../.." || exit 1; export LUCY_SLOTS=4; O=shots/deep/w6
( timeout 590 node tools/shot.mjs deep --size $Z --acc $A --with rider --input "w:0-9" --t 3 --out $O/$T-play.png "$@" 2>&1 | grep -vE "^waited|->|^stats.*\"glError\":0,\"shaderErrors\":0" | cut -c1-700 ) &
[ -n "$V" ] && [ "$V" != - ] && ( timeout 590 node tools/shot.mjs deep --size $Z --acc $A --with rider --view $V --out $O/$T.png "$@" 2>&1 | grep -vE "^waited|->|^stats.*\"glError\":0,\"shaderErrors\":0" | cut -c1-700 ) &
wait
