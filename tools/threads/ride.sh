#!/bin/sh
# a played frame on the way: ride.sh <world> <out> "{path:0,s:40}" [size] [acc] [t] [more shot options]
w=$1 o=$2 r=$3 z=${4:-640x360} a=${5:-3} t=${6:-2.4}; shift; shift; shift; [ $# -gt 0 ] && shift; [ $# -gt 0 ] && shift; [ $# -gt 0 ] && shift
node "$(dirname "$0")/../shot.mjs" $w --input "${INPUT:-w:0-9}" --t $t --size $z --acc $a --with rider --out $o --eval "const RIDE=$r; $(cat "$(dirname "$0")/ride.js")" "$@" 2>&1 | grep -vE "^waited" | cut -c1-${CUT:-230} | tail -${TAIL:-3}
