#!/usr/bin/env bash
# clay contact sheet:  look.sh <figure> <out.png> "yaw pitch [dist tx ty tz fov ly lp]" ...
cd "$(dirname "$0")"; B=${DUNES_TMP:-/tmp/claude-0/s/407947632174/scratchpad/dunes}; mkdir -p $B
if [ ! -x $B/preview ] || [ -n "$(find . -newer $B/preview -name '*.h' -o -newer $B/preview -name 'preview.cpp')" ]; then g++ -O3 -march=native -ffast-math -fopenmp preview.cpp -o $B/preview -lz 2>&1 | grep -E "error" ; fi
F=$1; O=$2; shift 2; W=${W:-420}; H=${H:-480}; i=0; L=""; for v in "$@"; do OMP_NUM_THREADS=2 nice -n 15 $B/preview $F $B/_l$i.png $W $H $v & L="$L $B/_l$i.png"; i=$((i+1)); [ $((i%2)) = 0 ] && wait; done; wait
python3 - "$O" $L <<'PY'
import sys
from PIL import Image
ims=[Image.open(f) for f in sys.argv[2:]]; w=sum(i.width for i in ims); o=Image.new('RGB',(w,ims[0].height)); x=0
for i in ims: o.paste(i,(x,0)); x+=i.width
o.save(sys.argv[1])
PY
