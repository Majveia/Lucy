#!/bin/bash
# Build the page from what is committed and serve it on port 5190:  tools/lead/page.sh [<commit>:<file> …]
# LUCY_BASE=<commit> builds from that commit instead of HEAD (while builders have unfinished snapshots in HEAD).
# The optional pairs put an older state of single files in place (a part whose last round lost). Work folder: $LUCY_WORK (default shots/work).
root="$(cd "$(dirname "$0")/../.." && pwd)"; W="${LUCY_WORK:-$root/shots/work}"; mkdir -p "$W"; cd "$root"
LUCY_ABOUT="a playable build of the whole journey: the opening film with its voice, five worlds joined by a tunnel of light, the fall into the black hole and the end of the story: planetary rings, a moonlit ocean, a cathedral of light, a living garden and a desert of colossi" tools/preview.sh "$W/preview" deep night sea nave garden dunes eye | tail -2
for f in "$@"; do git show "${f%%:*}:${f#*:}" > "$W/preview/${f#*:}"; done
[ $# -gt 0 ] && (cd "$W/preview" && npx tsc --noEmit | head -3; npx vite build 2>&1 | tail -1)
[ -f "$W/http.pid" ] && kill "$(cat "$W/http.pid")" 2>/dev/null
setsid nohup python3 -m http.server 5190 --directory "$W/preview/dist" > "$W/http.log" 2>&1 < /dev/null &
echo $! > "$W/http.pid"; sleep 1; curl -s -o /dev/null -w "page %{http_code}\n" http://localhost:5190/
