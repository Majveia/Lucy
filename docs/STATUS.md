# LUCY: where the work stands

Read this first when picking the work up on a fresh machine. Vision and rules: `BIBLE.md`. Judging: `CRITIC.md`. One brief per builder: `briefs/`.

## Working rules
- Usage per five hours is limited: at most six builders at a time. Each lands a complete, working version first, then faces a separate harsh critic (fresh sub-agent, blind A/B with `tools/ab.mjs`).
- Builders never commit; the lead commits and pushes to `claude/eloquent-babbage-ixzjnz` (draft PR #1) after `npx tsc --noEmit` and a harness run.
- `tools/serve.sh` starts the dev server, `tools/shot.mjs` renders. Baked assets live in `public/<area>/` and can be rebuilt with `tools/<area>/`.

## Parts
| part | brief | state |
|---|---|---|
| engine, travel, other visitors | – | done |
| narration (33 lines) | – | done |
| The Deep | deep | wave 1, being built |
| First Night, intro, story, epilogue | night-story | wave 1, being built |
| rider | rider | wave 1, being built |
| score and sound | audio | wave 1, being built |
| controls, camera, interface | flow-ui | wave 1, being built |
| render pipeline | pipeline | wave 1, being built |
| The Nave | nave | wave 2 |
| The Mirror Sea | sea | wave 2 |
| The Garden | garden | wave 2 |
| The Dust | dunes | wave 2 |
| Inside the Eye | eye | wave 2 |
| sparks, doors, tunnel, light effects | threads | wave 2 |

## After the waves
Independent critics per world and for the whole journey, integration test of the full arc on desktop, touch and gamepad, performance, README (credits, controls, honest notes on techniques, ElevenLabs free-tier licence and attribution), production build, private artifact for the user (then declare `downloads`, `ui`, `room`), PR text.
