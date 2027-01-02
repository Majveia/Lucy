#!/bin/bash
# Build a preview that holds only finished worlds:  tools/preview.sh <out dir> <realm> [<realm> …]
# The page starts with the opening film; doors to worlds that are not in it say so.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; out="$1"; shift; keep=" $* between "
mkdir -p "$out"; [ -e "$out/dist" ] && rm -r "$out/dist"; for d in src public tools docs; do [ -e "$out/$d" ] && rm -r "$out/$d"; done
(cd "$root" && git archive "${LUCY_BASE:-HEAD}" src public tools index.html package.json package-lock.json tsconfig.json vite.config.ts) | tar -xf - -C "$out" # what is committed, never somebody's half-finished edit
[ -e "$out/node_modules" ] || ln -s "$root/node_modules" "$out/node_modules"
for r in "$out"/src/realms/*/; do n="$(basename "$r")"; [[ "$keep" == *" $n "* ]] || { rm -r "$r"; [ -d "$out/public/$n" ] && rm -r "$out/public/$n"; }; done
python3 - "$out/index.html" "${LUCY_ABOUT:-an early build with some of its worlds}" <<'PY'
import re,sys
p,about=sys.argv[1:]; s=open(p).read()
s=re.sub(r'<meta name="claude:search" content="[^"]*">','<meta name="claude:search" content="LUCY: a playable cinematic universe in the browser, narrated by the first ancestor who looked up at the stars. This is '+about+'. Third person, desktop and touch controls.">',s)
s=s.replace('<script type="module"','<script>window.LUCY_PREVIEW = {};</script>\n<script type="module"',1); open(p,'w').write(s)
PY
cd "$out" && npx tsc --noEmit && npx vite build | tail -2 && find dist -type f | wc -l && du -sh dist
