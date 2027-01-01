#!/bin/bash
# The whole test of the build on port 5190 (about 13 minutes in software rendering): a visitor from the gate to the first ride, every world with its song and the way home,
# the fall into the Eye with the end of the story, and every file the server did not find.  tools/lead/full.sh
root="$(cd "$(dirname "$0")/../.." && pwd)"; W="${LUCY_WORK:-$root/shots/work}"; mkdir -p "$W" "$root/shots/visit"; cd "$root"; export LUCY_SLOTS=4; U=http://localhost:5190/; one() { [ -n "$SEQ" ] && wait; } # SEQ=1: one after the other, while builders need the memory
(timeout 1500 node tools/check/visit.mjs $U shots/visit/desk > "$W/f-visit.log" 2>&1; timeout 900 node tools/check/journey.mjs $U deep,sea > "$W/f-sea.log" 2>&1) &
one
(for w in nave garden dunes; do timeout 900 node tools/check/journey.mjs $U deep,$w > "$W/f-$w.log" 2>&1; done) &
one
(timeout 1700 node tools/eye/journey.mjs --port 5190 --size 320x180 --every 24 --after 30 --out shots/visit/eye.png > "$W/f-eye.log" 2>&1) &
wait; for w in visit sea nave garden dunes eye; do echo "== $w"; tail -n 3 "$W/f-$w.log" | cut -c1-260; done; echo "== 404"; grep " 404 " "$W/http.log" | sort | uniq -c | cut -c1-160
