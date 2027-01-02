#!/bin/sh
# the fifteen landing frames, exactly as they are judged, one after the other in two lanes: landing.sh [world ...]   -> shots/threads/r5/land-<world>[-1.9|-1.3].png
d=$(dirname "$0"); [ $# -gt 0 ] || set -- nave sea dunes garden deep
for w in "$@"; do "$d/judge.sh" land 1280x720 6 $w:1.9 $w:1.3; "$d/judge.sh" land 1280x720 6 $w; done
