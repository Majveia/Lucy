# LUCY: where the work stands

Read this first when picking the work up on a fresh machine. Vision and rules: `BIBLE.md`. Judging: `CRITIC.md`. One brief per builder: `briefs/`.

## Working rules
- Usage per five hours is limited and shared with the user's other chats: at most four or five builders at a time. Each lands a complete, working version first, then faces a separate harsh critic (fresh sub-agent, blind A/B with `tools/ab.mjs`), and writes ten lines in `docs/notes/<part>.md`.
- Builders never commit; the lead scans, runs `npx tsc --noEmit` and a harness smoke test, commits and pushes to `claude/eloquent-babbage-ixzjnz` (draft PR #1).
- `tools/serve.sh` starts the dev server, `tools/shot.mjs` renders one view, `tools/night/film.mjs intro --from 0 --to 66 --every 3 --label --out sheet.png` renders the opening as a contact sheet, `tools/rider/look.mjs <realm> --shots back,front` puts standard cameras on the rider.
- Binary assets are loaded only through `loadBytes()` (`src/core/bytes.ts`); the build turns every `.bin`/`.gz` into json because the host serves those as downloads.
- A surface shader that writes an invalid number is written as black (`lucySafe` in `src/core/gbuffer.ts`). A black object therefore usually means a broken input, not missing light. `lucySky` lets negative numbers through on purpose: mirrors use them.

## Parts
| part | brief | state |
|---|---|---|
| engine, travel, other visitors | – | done |
| narration (33 lines) | – | done |
| The Deep | deep | landed, all four doors tested from both sides; to raise: scale-like spots on the bright side of the disc, large rocks near the rider, ground detail, critic |
| First Night, intro, story, epilogue | night-story | landed, opening plays from first touch to flight; to raise: critic, epilogue check |
| rider | rider | landed; to raise: six cameras, critic |
| score and sound | audio | landed; to raise: mixer and limiter, codec delay in the bank, nobody has heard it yet |
| controls, camera, interface | flow-ui | landed; to raise: player and camera rewrite, critic |
| render pipeline | pipeline | steadier ambient light, better reflections and contact shadows merged; to raise: invalid-number guards in composite and history, sharpness, lens, critic |
| The Nave | nave | playable; architecture and light rebuilt; awakening and shards being finished; then independent critic |
| The Mirror Sea | sea | playable, song and way home tested (docs/notes/sea.md); to raise: independent critic |
| The Garden | garden | playable at 2.7 M triangles (docs/notes/garden.md); awakening being finished; then independent critic |
| The Dust | dunes | playable; spray near the camera and awakening being finished; then independent critic |
| Inside the Eye | eye | first version in the tree (entrance ring works); all five movements being landed; not yet in the preview |
| sparks, doors, tunnel, light effects | threads | tunnel, doors and sparks work and are in the preview; the rider's own effects being finished |

## After the waves
Independent critics per world and for the whole journey, integration test of the full arc on desktop, touch and gamepad, performance, README (credits, controls, honest notes on techniques, ElevenLabs free-tier licence and attribution), production build, private artifact for the user (then declare `downloads`, `ui`, `room`), PR text.

## Tests worth repeating
- `tools/check/journey.mjs <base url of a production build> sea,nave,garden,dunes`: goes to each world, touches the heart, waits for the song to wake, checks that the last door leads home. Start with `deep,<world>` to take the visitor's way through the tunnel. In software rendering allow several minutes per world.
- `tools/check/doors.js`: `node tools/shot.mjs deep --with rider --t 0.05 --size 96x54 --acc 1 --out x.png --eval "$(cat tools/check/doors.js)"` flies through every door of a world from both sides.

## Preview page
- Private artifact "LUCY", slug `718f2911-7196-418b-9000-029cfa5539e8`: the opening film, First Night, the Deep and the four song worlds and the tunnel between them (22 December, 20:31 UTC). Inside the Eye is not in it yet: leave `eye` out of the build until the climax has landed. Build it with `LUCY_ABOUT="…" tools/preview.sh <out dir> deep night [more finished worlds]`, compare hashes with `list_files`, send only what changed to the same slug and remove stale files.
- `src/core/stats.ts`: frame rate, resolution and GPU in the lower left corner of previews (key left of 1), because this container has no GPU.
