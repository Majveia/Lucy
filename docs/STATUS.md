# LUCY: where the work stands

Read this first when picking the work up on a fresh machine. Vision and rules: `BIBLE.md`. Judging: `CRITIC.md`. One brief per builder: `briefs/`.

## Working rules
- Usage per five hours is limited and shared with the user's other chats: at most four or five builders at a time. Each lands a complete, working version first, then faces a separate harsh critic (fresh sub-agent, blind A/B with `tools/ab.mjs`), and writes ten lines in `docs/notes/<part>.md`.
- Builders never commit; the lead scans, runs `npx tsc --noEmit` and a harness smoke test, commits and pushes to `claude/eloquent-babbage-ixzjnz` (draft PR #1).
- `tools/serve.sh` starts the dev server, `tools/shot.mjs` renders one view, `tools/night/film.mjs intro --from 0 --to 66 --every 3 --label --out sheet.png` renders the opening as a contact sheet, `tools/rider/look.mjs <realm> --shots back,front` puts standard cameras on the rider.
- Binary assets are loaded only through `loadBytes()` (`src/core/bytes.ts`); the build turns every `.bin`/`.gz` into json because the host serves those as downloads.
- A surface shader that writes an invalid number is written as black (`lucySafe` in `src/core/gbuffer.ts`). A black object therefore usually means a broken input, not missing light. `lucySky` lets negative numbers through on purpose: mirrors use them.

- Resuming a builder reloads its whole context: better four or five builders that finish than seven that start.
- The user's plan also has a weekly limit (hit on 23 December, 01:24 UTC).

## Parts
| part | brief | state |
|---|---|---|
| engine, travel, other visitors | – | done |
| narration (33 lines) | – | done |
| The Deep | deep | critic round 1: 5.1 (critics/deep-1.md); round 2 running: black hole as the only light, ring as a ribbon of ringlets, nebula whale |
| First Night, intro, story, epilogue | night-story | whole arc plays without errors; critic round 1 of the film: 4.0 (critics/film-1.md); next builder to resume: never leave the first watcher's eyeline |
| rider | rider | landed; round 2 running: must read against black and noon, cloth, wake |
| score and sound | audio | landed; to raise: mixer and limiter, codec delay in the bank, nobody has heard it yet |
| controls, camera, interface | flow-ui | landed; to raise: player and camera rewrite, critic |
| render pipeline | pipeline | steadier ambient light, better reflections and contact shadows merged; to raise: invalid-number guards in composite and history, sharpness, lens, critic |
| The Nave | nave | landed; critic round 1: 6.6 (critics/nave-1.md), round 2 running: the rose window as the only sun |
| The Mirror Sea | sea | landed; critic round 1: 6.0 (critics/sea-1.md); next: something must really wake, the leviathan |
| The Garden | garden | landed, 2.7 M triangles; critic round 1: 6.0 (critics/garden-1.md); next: the tree becomes the sun |
| The Dust | dunes | landed; critic round 1: 5.2 (critics/dunes-1.md), round 2 running: one travelling ring of light |
| Inside the Eye | eye | landed, 0-145 s and into the epilogue without errors; critic round 1: 5.3 (critics/eye-1.md), round 2 running: thread and people as the only light |
| sparks, doors, tunnel, light effects | threads | landed; two critics call the light path a quest marker, redesign running; paths to the doors in the Deep |

## After the waves
Independent critics per world and for the whole journey, integration test of the full arc on desktop, touch and gamepad, performance, README (credits, controls, honest notes on techniques, ElevenLabs free-tier licence and attribution), production build, private artifact for the user (then declare `downloads`, `ui`, `room`), PR text.

## Critics
Fresh agent (`model: sonnet`), the prompt of `CRITIC.md` verbatim, neutral file names, frames at 1280x720. Verdicts live in `docs/critics/<part>-<round>.md`. Every awakening should be ONE event: Dust = a ring of light from the queen's heart, Nave = the rose becomes the sun, Garden = the tree becomes the sun, Sea = a leviathan rises, Eye = the people are the light. Not yet judged: rider, interface. Order of the queue: film, garden, sea, dust, then critics' round 2 with blind comparison (round 1 frames are in shots/critic/a-g, git-ignored; render the same views again).

## Tests worth repeating
- `tools/eye/journey.mjs [--port 5190] --every 8 --after 90 --out sheet.png`: from the Deep into the black hole, through the climax and the whole epilogue (about 15 minutes in software rendering).
- `tools/check/journey.mjs <base url of a production build> sea,nave,garden,dunes`: goes to each world, touches the heart, waits for the song to wake, checks that the last door leads home. Start with `deep,<world>` to take the visitor's way through the tunnel. In software rendering allow several minutes per world.
- `tools/check/doors.js`: `node tools/shot.mjs deep --with rider --t 0.05 --size 96x54 --acc 1 --out x.png --eval "$(cat tools/check/doors.js)"` flies through every door of a world from both sides.

## Preview page
- Private artifact "LUCY", slug `718f2911-7196-418b-9000-029cfa5539e8`: the whole journey since 22 December, 21:16 UTC (opening film, First Night, the Deep, tunnel, four song worlds, inside the Eye, epilogue). Build it with `LUCY_ABOUT="…" tools/preview.sh <out dir> deep night sea nave garden dunes eye`, compare hashes with `list_files`, send only what changed to the same slug and remove stale files.
- `src/core/stats.ts`: frame rate, resolution and GPU in the lower left corner of previews (key left of 1), because this container has no GPU.
