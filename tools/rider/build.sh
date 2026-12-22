#!/usr/bin/env bash
# Rebuilds public/rider/*.bin. Usage: tools/rider/build.sh [--sim] [--clay] [--lod0]
set -e; here="$(cd "$(dirname "$0")" && pwd)"; root="$(cd "$here/../.." && pwd)"; cache="${RIDER_CACHE:-/tmp/lucy-rider}"; mkdir -p "$cache" "$root/public/rider"
g++ -O3 -march=native -ffast-math -std=c++17 -pthread "$here/sculpt.cpp" -o "$cache/sculpt"
args=(); lods="0 1"; for a in "$@"; do if [ "$a" = "--lod0" ]; then lods="0"; else args+=("$a"); fi; done
for l in $lods; do nice -n 15 "$cache/sculpt" "$cache" "$cache" "${args[@]}" --lod $l; args=("${args[@]/--sim/}"); args=("${args[@]/--clay/}"); done
python3 -I - "$cache" "$root/public/rider" $lods <<'PY'
import sys, zlib, os
c, o = sys.argv[1:3]
for l in sys.argv[3:]:
    d = open(f'{c}/rider{l}.raw', 'rb').read(); z = zlib.compressobj(9, zlib.DEFLATED, -15); b = z.compress(d) + z.flush(); open(f'{o}/rider{l}.bin', 'wb').write(b); print(f'rider{l}.bin', len(d), '->', len(b))
if os.path.exists(f'{c}/clayA.ppm'):
    from PIL import Image
    for n in 'AB': Image.open(f'{c}/clay{n}.ppm').save(f'{c}/clay{n}.png')
PY
