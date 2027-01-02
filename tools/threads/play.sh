#!/bin/sh
# the played frame of a world with the way in it: play.sh <world> <out> [size] [acc] [t]
case $1 in nave) i="w:0-9"; t=2.4;; sea) i="w:0-9"; t=2.4;; garden) i="w:0-9"; t=2.4;; dunes) i="w:0-9"; t=2.4;; deep) i="w:0-9"; t=2.4;; *) i="w:0-9"; t=2.4;; esac
node "$(dirname "$0")/../shot.mjs" $1 --input "${INPUT:-$i}" --t ${5:-$t} --size ${3:-640x360} --acc ${4:-3} --with rider --out $2 2>&1 | grep -vE "^waited" | cut -c1-${CUT:-240} | tail -${TAIL:-4}
