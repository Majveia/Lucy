#!/usr/bin/env bash
# Starts the dev server once; safe to call repeatedly.
cd "$(dirname "$0")/.." || exit 1
if curl -s -o /dev/null http://localhost:5173/; then echo "dev server already running"; exit 0; fi
mkdir -p .render-slots; nohup npx vite > .render-slots/vite.log 2>&1 &
for _ in $(seq 1 60); do curl -s -o /dev/null http://localhost:5173/ && { echo "dev server up"; exit 0; }; sleep 0.25; done
echo "dev server did not start"; tail -20 .render-slots/vite.log; exit 1
