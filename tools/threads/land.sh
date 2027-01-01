#!/bin/sh
# landing: one page load per world, four frames: ridden (2.2 s), 0.3 s and 0.9 s after he sings, and the look back at what he has ridden (4.4 s). land.sh <tag> <size> <acc> world ...
tag=$1 z=$2 a=$3; shift 3
PRE="const CAM=[null,null,null,[1.6,2.6,4.5,-0.8,-0.9,-14,64]]; function AFTER(i){ const s=L.engine.sparks; console.warn('moment-notes '+i+': collected '+s.collected+' of '+s.total+', chain '+s.chain+', song visible '+!!(ctx.fx.song&&ctx.fx.song.mesh.visible)); }" COLS=2 "$(dirname "$0")/moments.sh" "$tag" "$z" "$a" "2.2,2.5,3.1,4.4" "w:0-9 pulse:2.2" "$@"
