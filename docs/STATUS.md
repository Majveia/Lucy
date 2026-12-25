# LUCY: where the work stands

Read this first when picking the work up on a fresh machine. Vision and rules: `BIBLE.md`. Judging: `CRITIC.md`. One brief per builder: `briefs/`.

## Working rules
- Usage per five hours is limited and shared with the user's other chats: at most four or five builders at a time. Each lands a complete, working version first, then faces a separate harsh critic (fresh sub-agent, blind A/B with `tools/ab.mjs`), and writes ten lines in `docs/notes/<part>.md`.
- Builders never commit; the lead scans, runs `npx tsc --noEmit` and a harness smoke test, commits and pushes to `claude/eloquent-babbage-ixzjnz` (draft PR #1).
- `tools/serve.sh` starts the dev server, `tools/shot.mjs` renders one view, `tools/night/film.mjs intro --from 0 --to 66 --every 3 --label --out sheet.png` renders the opening as a contact sheet, `tools/rider/look.mjs <realm> --shots back,front` puts standard cameras on the rider.
- Binary assets are loaded only through `loadBytes()` (`src/core/bytes.ts`); the build turns every `.bin`/`.gz` into json because the host serves those as downloads.
- A surface shader that writes an invalid number is written as black (`lucySafe` in `src/core/gbuffer.ts`). A black object therefore usually means a broken input, not missing light. `lucySky` lets negative numbers through on purpose: mirrors use them.

- **One round = one FRESH builder** (since 24 December, 19:50 UTC): `ROUND.md` is the common handover, the order names brief, notes, last verdict, judged frames and the state of the code. Resumed builders had grown to 600,000-800,000 tokens, and every step re-read all of it. Never resume the old ones; a fresh one that was cut off by the limit may be resumed while its context is small.
- One full round costs a fresh builder about 75 minutes and 400,000 tokens; a five-hour window holds about five full rounds plus critics and the page. Start about five, let them land, judge, start the next five in the next window.
- The user's plan also has a weekly limit (hit on 23 December, 01:24 UTC).

## Parts
| part | brief | state |
|---|---|---|
| engine, travel, other visitors | – | done |
| narration (33 lines) | – | done |
| The Deep | deep | round 4 preferred blind 3 of 4, 7.0 (critics/deep-4.md); round 5 to start: everything pays for the one light, shadows hundreds of metres long |
| First Night, intro, story, epilogue | night-story | round 4 preferred blind 4 of 7, 6.6, title 7.6 (critics/film-4.md); round 5 running: one hand and one light, symmetry only from 58 s |
| rider | rider | round 4 preferred blind 4 of 5, 5.1 (critics/rider-4.md); round 5 to start: the cloak is the character, one species: vestment, crescent, wings, trail; board with weight; three blacks |
| score and sound | audio | landed, nobody has heard it yet, no notes file yet; round 2 to start: sync with the new film beats (hand over the light 55-58 s) and the new awakenings (travelling ring, whale as weather, rose, tree), mixer and limiter, codec delay in the bank, `cue('pause',{on})`. **A guard is needed:** when the audio clock falls behind real time (measured 25 December on the overloaded build machine: main memory of the page grew by gigabytes and frames fell to a quarter, only with sound on), switch HRTF, long reverb and voice count down by themselves |
| controls, camera, interface | flow-ui | round 3 preferred blind 8 of 8, 7.4 (critics/ui-3.md); round 4 running: the ring is the only control object |
| render pipeline | pipeline | steadier ambient light, better reflections and contact shadows merged; to raise: invalid-number guards in composite and history, sharpness, lens, critic |
| The Nave | nave | round 4 preferred blind 3 of 3, 7.0 (critics/nave-4.md); round 5 to start: the rose as an event, hundreds of dancers in rings |
| The Mirror Sea | sea | round 4 was cut off before landing and lost 0 of 4 (critics/sea-4.md); round 5 running: the sea answers the whale. The page keeps round 3 (81b6839) |
| The Garden | garden | round 3 preferred blind 2 of 4, 6.6 (critics/garden-3.md); round 4 running: the world answers the tree |
| The Dust | dunes | round 2 preferred blind 4 of 4, 6.2 (critics/dunes-2.md); round 3 to start: the sand answers the giants |
| Inside the Eye | eye | round 3 preferred blind 5 of 8, 6.6 (critics/eye-3.md); round 4 to start: a cathedral made of people |
| sparks, doors, tunnel, light effects | threads | round 2 landed without a verdict; round 3 running: living paths made of the matter of each world, doors as irises |

## After the waves
Independent critics per world and for the whole journey, integration test of the full arc on desktop, touch and gamepad, performance, README (credits, controls, honest notes on techniques, ElevenLabs free-tier licence and attribution), production build, private artifact for the user (then declare `downloads`, `ui`, `room`), PR text.

## Critics
Fresh agent (`model: sonnet`), the prompt of `CRITIC.md` verbatim, neutral file names, frames at 1280x720. Verdicts live in `docs/critics/<part>-<round>.md`. Every awakening should be ONE event: Dust = a ring of light from the queen's heart, Nave = the rose becomes the sun, Garden = the tree becomes the sun, Sea = a leviathan rises, Eye = the people are the light. Every part has been judged at least once except sound, the threads of light and the render pipeline. Order of the queue: film, garden, sea, dust, then critics' round 2 with blind comparison (round 1 frames are in shots/critic/a-g, git-ignored; render the same views again).

## Tests worth repeating
- `tools/check/visit.mjs <base url> shots/visit/desk [390x844t]`: gate, film, both skips, free flight, surge; waits for states, so it works at one frame per second (three minutes).
- `tools/eye/journey.mjs [--port 5190] --every 8 --after 90 --out sheet.png`: from the Deep into the black hole, through the climax and the whole epilogue (about 15 minutes in software rendering).
- `tools/check/journey.mjs <base url of a production build> sea,nave,garden,dunes`: goes to each world, touches the heart, waits for the song to wake, checks that the last door leads home. Start with `deep,<world>` to take the visitor's way through the tunnel. In software rendering allow several minutes per world.
- `tools/check/doors.js`: `node tools/shot.mjs deep --with rider --t 0.05 --size 96x54 --acc 1 --out x.png --eval "$(cat tools/check/doors.js)"` flies through every door of a world from both sides.

- `tools/check/memory.mjs <base url> start,deep,nave,… --q high`: graphics memory per world (25 December: 150 to 470 MB at 1280x720, high). `tools/check/heap.mjs <base url> 150 1280 720`: main memory while the film runs.

## Preview page
- Private artifact "LUCY", slug `718f2911-7196-418b-9000-029cfa5539e8`: the whole journey, updated 25 December, 06:09 UTC, version `1798178973-d02f` (8fda084, only the Mirror Sea from 81b6839 because its round 4 lost the blind test). Build it with `LUCY_ABOUT="…" tools/preview.sh <out dir> deep night sea nave garden dunes eye`, compare hashes with `list_files`, send only what changed to the same slug and remove stale files.
- `src/core/stats.ts`: frame rate, resolution and GPU stand in the open menu only (values of the last seconds of play; the key left of 1 pins the line), because this container has no GPU.
- Preview from HEAD with older parts: build, then `git show <commit>:<file> > <out>/<file>` for parts whose next round is half done, and `npx vite build` again in the out dir. Everything binary must go through `loadBytes()`: a direct `fetch('….bin')` works in dev and is a 404 on the page (check the server log for 404s in every test).
